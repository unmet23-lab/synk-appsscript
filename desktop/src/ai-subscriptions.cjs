'use strict';
const {createSubscriptionStore}=require('./subscription-store.cjs');
const {storedCheck,checkForSave,localDay}=require('./subscription-credit-checks.cjs');
const {readCreditPortal}=require('./subscription-credit-portal.cjs');
const {createSubscriptionRuntime}=require('./subscription-runtime.cjs');
const {createSubscriptionProviders}=require('./subscription-providers.cjs');
const {createSubscriptionLogin}=require('./subscription-login.cjs');
const {providerPolicy}=require('./subscription-catalog.cjs');
const {createSharedAccounts,groupSubscriptionReads}=require('./subscription-shared-accounts.cjs');
// AI 구독 계정판(회원 혜택). 회원 PC에 설치된 공식 프로그램의 출력만 읽는다.
// - Claude: Claude Code `claude -p /usage` · `claude auth status --json`
// - GPT: Codex app-server `account/read` · `account/rateLimits/read`(한도와 초기화권 개수·만료일. 초기화권을 쓰는 요청은 보내지 않는다)
// - Higgsfield: `higgsfield account status --json` (계정마다 홈 폴더를 나눠 여러 계정)
// - Gemini: Antigravity CLI `agy -p /usage --output-format json --log-file <임시>`(모델 호출 없음, 토큰 0). 지금 로그인된 계정 메일은
//   그 실행이 남긴 CLI 기록의 `OAuth: authenticated successfully as <메일>` 줄에서 읽고 기록은 바로 지운다
// - Typecast: 공식 API `GET /v1/users/me/subscription` — 회원이 넣은 API 키로만, 키는 이 PC에 암호화해 둔다
// 토큰·자격 파일은 열지 않는다. 실행 대상과 인자는 고정이며, 화면에서 받은 값은 검증한 이메일과
// 로그인 코드(표준입력)·회원이 붙여 넣은 API 키뿐이다. 기록은 이 PC의 앱 데이터 폴더에만 둔다.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn:nodeSpawn}=require('node:child_process');
const {usageSummary}=require('./ai-usage.cjs');
const {createTokenUsageWorker}=require('./ai-tokens.cjs');
const {PRICES_URL,DEFAULT_PRICES,validatePrices,mergePrices,readCapped}=require('./ai-prices.cjs');

const {
  AGY_LOG, AGY_LOG_STALE, SERVICES, serviceSpec, API_KEY, KINDS, INSTALLERS, MAC_INSTALLERS, HELP_LINKS, AUTO_EVERY, PRE_RESET, BILL_HOUR, DAY_MS, TIP_KEY, PRICE_EVERY, PRICE_TIMEOUT, GOALS, FOLDER, EMAIL, clampNumber, cleanText, randomId, parseResetText, parseClaudeUsage, claudeNeedsLogin, codexWindows, codexResets, parseAgyUsage, loginUrl, candidatePaths, commandFor,
}=require('./subscription-common.cjs');
const ERROR_KINDS=['parse-format','busy','timeout','transient'];

// secrets: {available(),encrypt(text)->Buffer,decrypt(Buffer)->text} — 데스크톱 본체가 safeStorage로 넘긴다. 없으면 키를 받지 않는다.
// retryDelay: 「로그인 필요」로 읽힌 줄을 다시 읽기 전에 기다리는 시간(ms).
// priceFetch: 요금표 갱신본을 받는 fetch(3차). 데스크톱 본체만 넘긴다 — 없으면 앱 기본 사본만 쓰고 밖으로 아무것도 묻지 않는다(시험이 인터넷에 닿지 않게).
function createAiSubscriptions({root,platform=process.platform,env=process.env,home,spawn=nodeSpawn,fetch:fetchImpl=globalThis.fetch,priceFetch=null,secrets=null,openExternal=async()=>{},now=()=>Date.now(),onChange=()=>{},onTokens=()=>{},retryDelay=3000,creditPortal=readCreditPortal,getByokContext=()=>null,authLockOptions=null}){
  if(!root)throw new TypeError('root is required');
  const accountsDir=path.join(root,'accounts'),pricesFile=path.join(root,'prices.json');
  // checkQuiet: 자동 읽기처럼 회원이 누르지 않은 확인. 화면에는 「확인 중」·진행 수를 보이지 않고, 알림에 quiet를 달아 숫자를 굴리지 않게 한다.
  // prices: 지금 쓰는 요금표(앱 기본 사본 + 지난 갱신본), pricesTried: 마지막으로 갱신본을 물은 때(이 실행 안에서만), pricesBusy: 받는 중인 약속.
  let checking=null,checkingIds=null,checkProgress=null,seq=0,checkQuiet=false,prices=null,pricesTried=-Infinity,pricesBusy=null;
  home=home||env.USERPROFILE||env.HOME||'';

  /* 요금표(3차) — 앱 기본 사본과 이 PC에 받아 둔 갱신본(prices.json) 가운데 서비스마다 더 최근에 확인한 쪽 */
  function loadPrices(){
    if(prices)return prices;
    let stored=null;
    try{stored=validatePrices(JSON.parse(fs.readFileSync(pricesFile,'utf8')),now());}catch{}
    prices=mergePrices(validatePrices(DEFAULT_PRICES,now(),{trusted:true}),stored);
    return prices;
  }
  // 고정 주소에서 요금표 갱신본을 받는다(하루 한 번까지, 로그인 정보·기록은 보내지 않는다). 받은 것은 검사한 뒤에만 이 PC에 두고, 바뀌었을 때만 화면에 알린다.
  function refreshPrices({force=false}={}){
    if(typeof priceFetch!=='function')return Promise.resolve(false);
    if(pricesBusy)return pricesBusy;
    if(!force&&now()-pricesTried<PRICE_EVERY)return Promise.resolve(false);
    pricesTried=now();
    pricesBusy=(async()=>{
      try{
        const res=await priceFetch(PRICES_URL,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(PRICE_TIMEOUT)});
        if(!res||res.status!==200)return false;
        const text=await readCapped(res);if(text===null)return false;
        const fresh=validatePrices(JSON.parse(text),now());if(!fresh)return false;
        try{fs.mkdirSync(root,{recursive:true});const tmp=pricesFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify({schemaVersion:1,kind:'synk-ai-prices',...fresh,fetchedAt:now()}));fs.renameSync(tmp,pricesFile);}catch{}
        const before=JSON.stringify(loadPrices());
        prices=mergePrices(validatePrices(DEFAULT_PRICES,now(),{trusted:true}),fresh);
        const changed=JSON.stringify(prices)!==before;
        if(changed)emit();
        return changed;
      }catch{return false;}
      finally{pricesBusy=null;}
    })();
    return pricesBusy;
  }
  function normalizeRow(row){
    if(!row||typeof row!=='object'||typeof row.id!=='string')return null;
    const service=cleanText(row.service,40).toLowerCase()||'custom',known=SERVICES[service];
    const source=row.source==='auto'&&known?'auto':'manual';
    // elsewhere: 지금 PC의 agy에 다른 계정이 로그인돼 있거나(awayReason 없음) 아무도 로그인돼 있지 않아(awayReason 'none') 마지막으로 읽은 값만 있는 Gemini 줄.
    const state=['ok','needs-login','error','unknown'].includes(row.state)||row.state==='elsewhere'&&source==='auto'&&providerPolicy(service)?.sharedAccount?row.state:'unknown';
    return {
      id:cleanText(row.id,40),service,source,
      label:cleanText(row.label,40)||known?.label||service,
      kind:KINDS.has(row.kind)?row.kind:known?.kind||'plan',
      folder:source==='auto'&&FOLDER.test(row.folder||'')?row.folder:null,
      email:cleanText(row.email,254)||null,plan:cleanText(row.plan,40)||null,
      price:clampNumber(row.price,0,1e8),currency:row.currency==='USD'?'USD':'KRW',
      billDay:clampNumber(row.billDay,1,31),credits:clampNumber(row.credits,-1e9,1e12),creditsAt:clampNumber(row.creditsAt,0,9e15),lowAt:clampNumber(row.lowAt,-1e9,1e12),
      resetDay:clampNumber(row.resetDay,0,6),resetHour:clampNumber(row.resetHour,0,23),resetMinute:clampNumber(row.resetMinute,0,59),
      usedUpAt:clampNumber(row.usedUpAt,0,9e15),note:cleanText(row.note,120),
      // Claude 주간 초기화권(회원이 넣음): Claude Code가 알려 주지 않아 claude.ai 설정 › 사용량을 보고 개수·만료 때를 넣는다.
      passCount:(n=>n===null?null:Math.round(n))(clampNumber(row.passCount,0,20)),passUntil:clampNumber(row.passUntil,0,9e15),
      // API 크레딧(회원이 넣음, Claude 10-28 · GPT 10-29): Claude Max는 Console 조직, GPT Pro는 OpenAI API 조직에 들어오는 크레딧. 잔액을 읽는 공식 경로가 없어
      // 그 결제 화면(Console 결제 · OpenAI Credit grants)의 남은 금액(달러, 센트까지)과 만료 날짜를 넣는다. apiCreditAt은 넣은 때(본체가 찍는다). 받는 줄은 어댑터 editable이 정한다.
      apiCredit:(n=>n===null?null:Math.round(n*100)/100)(clampNumber(row.apiCredit,0,1e5)),apiCreditUntil:clampNumber(row.apiCreditUntil,0,9e15),apiCreditAt:clampNumber(row.apiCreditAt,0,9e15),
      apiBenefit:storedCheck(row,'api',row.apiBenefit),
      flowUsage:storedCheck(row,'flow',row.flowUsage),
      // Flow 크레딧(회원이 넣음, Gemini 11-02): 요금제에 매달 딸려 오는 Google Flow 크레딧의 남은 개수와 다시 차는 때(Flow 프로필의 「… 초기화」).
      // 읽는 공식 경로가 없어 회원이 넣고, flowCreditAt은 넣은 때(본체가 찍는다). 받는 줄은 어댑터 editable이 정한다.
      flowCredit:(n=>n===null?null:Math.round(n))(clampNumber(row.flowCredit,0,1e7)),flowCreditUntil:clampNumber(row.flowCreditUntil,0,9e15),flowCreditAt:clampNumber(row.flowCreditAt,0,9e15),
      // 결제 주기(3차): 회원이 「이미 연간이에요」로 연간 결제라고 알려 준 줄만 'annual'. 모르면 비운다(월 결제로 단정하지 않는다).
      cycle:row.cycle==='annual'?'annual':null,
      // API 키로 연결한 줄: 같은 키를 두 번 넣었는지 가리는 지문(화면에는 안 보냄)과 끝 네 글자.
      keyId:source==='auto'&&known?.apiKey&&/^[0-9a-f]{16}$/.test(row.keyId||'')?row.keyId:null,
      keyHint:source==='auto'&&known?.apiKey?cleanText(row.keyHint,8)||null:null,
      live:row.live&&typeof row.live==='object'?row.live:null,
      // 로그인 기한(Claude 11-16): 공식 프로그램이 알려 준 이 로그인의 끝 시각. 지나면 다시 로그인해야 한다. 화면은 7일 전부터 알린다.
      loginUntil:source==='auto'?clampNumber(row.loginUntil,0,9e15):null,
      state,awayReason:state==='elsewhere'&&row.awayReason==='none'?'none':null,stateMessage:cleanText(row.stateMessage,200),stateAt:clampNumber(row.stateAt,0,9e15),
      // 못 읽은 갈래(12-12 설계 A3): 형식 변경 · 다른 작업 중 · 시간 초과 · 일시 오류. 오류 줄에만 두고 저장 뒤 다시 읽어도 지킨다.
      errorKind:state==='error'&&ERROR_KINDS.includes(row.errorKind)?row.errorKind:null,
    };
  }
  // seq: 화면은 알림(send)과 응답(invoke)을 따로 받아 도착 순서가 바뀔 수 있다. 번호가 작은 옛 스냅숏은 버리게 한다.
  function publicSnapshot(){
    const b=load();
    return {ok:true,seq:++seq,platform,tools:runtime.tools?Object.fromEntries(Object.entries(runtime.tools).map(([k,v])=>[k,{installed:!!v.path||!!v.api,version:v.version||null,npm:providerPolicy(k)?.requiresNpm?!!v.npm:undefined,api:v.api?true:undefined}])):null,
      rows:b.rows.map(({keyId,...row})=>({...row,folder:row.folder?true:false})),settings:b.settings,check:b.check,
      usage:usageSummary({rows:b.rows,history:loadHistory(),now:now()}),prices:loadPrices(),
      login:loginCoordinator.state?{id:loginCoordinator.state.id,service:loginCoordinator.state.service,stage:loginCoordinator.state.stage,url:loginCoordinator.state.url,needsCode:loginCoordinator.state.needsCode,message:loginCoordinator.state.message,console:!!loginCoordinator.state.console}:null,
      checking:!!checking&&!checkQuiet,progress:checking&&!checkQuiet&&checkProgress?{...checkProgress}:null,quiet:checkQuiet};
  }
  const emit=()=>{try{onChange(publicSnapshot());}catch{}};

  // agy는 실행 폴더를 작업 공간으로 본다. 회원 파일이 있는 곳이 아니라 이 혜택의 데이터 폴더에서 돌린다.
  const agyCwd=()=>{try{fs.mkdirSync(root,{recursive:true});return root;}catch{return undefined;}};
  // 남은 양을 읽으려고 앱이 스스로 돌리는 Claude Code는 이 폴더에서 돈다. 솔리오 사무실은 작업 폴더 끝이 AiSubscriptions\run인 세션을 직원으로 세우지 않는다(사무실 구현설계 4.4).
  const claudeRunCwd=()=>{const dir=path.join(root,'run');try{fs.mkdirSync(dir,{recursive:true});return dir;}catch{return undefined;}};
  const homeEnv=(service,folder)=>{
    const spec=SERVICES[service];if(!folder||!spec)return {};
    const dir=path.join(accountsDir,folder);
    if(spec.profileHome)return {USERPROFILE:dir,HOME:dir};
    return spec.home?{[spec.home]:dir}:{};
  };


  const {load,persist,loadHistory,compactHistory,remember}=createSubscriptionStore({root,now,normalizeRow});
  const runtime=createSubscriptionRuntime({platform,env,spawn,now,home});
  const {refreshPath,detectTools,childEnv,openWindowsConsole,psEncoded}=runtime;
  const rows=()=>load().rows;
  // authLockOptions: 공용 Claude 인증 락(claude-auth-lock.cjs)에 덧붙일 설정. 시험이 프로세스 조회 같은 것을 바꿔 넣을 때만 쓴다.
  const system={platform,env,spawn,fetch:fetchImpl,...(authLockOptions?{authLockOptions}:{})};
  const accounts={accountsDir,home,homeEnv,rows,root,agyCwd,claudeRunCwd,secrets};
  // 모델별 토큰(11-15): 이 PC의 AI 도구 기록에서 모델별 토큰을 센다(ai-tokens.cjs). 계정판이 연결한 Claude 계정 폴더의 기록도 함께 본다.
  // 세기는 일꾼 스레드에서 돈다(첫 세기에 주 프로세스가 1초 넘게 서던 것 — ai-tokens.cjs 「일꾼 스레드」). 처음 부를 때 띄운다.
  const tokenUsage=createTokenUsageWorker({root,home,env,claudeDirs:()=>rows().filter(row=>row.service==='claude'&&typeof row.folder==='string'&&row.folder).map(row=>path.join(accountsDir,row.folder)),onChange:state=>{try{onTokens(state);}catch{}}});
  const providers=createSubscriptionProviders({runtime,accounts,system,now,retryDelay});
  const {readConfirmed,verifyLogin}=providers;
  const textModule=require('./byok-fallback-subscription-text.cjs');
  const textEnv=textModule.subscriptionTextEnv(env);
  const textRuntime=createSubscriptionRuntime({platform,env:textEnv,spawn,now,home});
  const textProviders=createSubscriptionProviders({runtime:textRuntime,accounts,system:{...system,env:textEnv},now,retryDelay});
  const text=textModule.createSubscriptionText({rows,readConfirmed:textProviders.readConfirmed,detectTools:textRuntime.detectTools,
    runtime:textRuntime,root,homeEnv,platform,env:textEnv,spawn,now});
  const sharedAccounts=Object.assign(Object.create(null),Object.fromEntries(Object.keys(SERVICES).filter(service=>providerPolicy(service)?.sharedAccount).map(service=>[service,createSharedAccounts({service,policy:providerPolicy(service).sharedAccount,load,now,applyRead,addRow})])));
  const loginCoordinator=createSubscriptionLogin({runtime,providers,accounts:{...accounts,add:addRow,refresh:check,removeFolder},system,now,onChange:emit,openExternal});
  const {startLogin,submitCode,cancelLogin,openLoginUrl}=loginCoordinator;
  function applyRead(row,result){
    if(!result)return;
    // 읽은 결과가 들어오면 그 줄은 더는 「지금 로그인 안 됨」이 아니다(awayReason은 elsewhere 줄에만 둔다).
    row.state=result.state;row.awayReason=null;row.stateMessage=result.state==='ok'?'':cleanText(result.message,200);row.stateAt=now();
    // 갈래는 읽을 때마다 덮어쓴다. 갈래 없이 온 오류(연결 끊김 등)는 일시 오류라 지난 「형식 변경」이 남지 않는다.
    row.errorKind=result.state==='error'?(ERROR_KINDS.includes(result.errorKind)?result.errorKind:'transient'):null;
    if(result.email){
      const email=cleanText(result.email,254);
      // 같은 줄에 다른 계정이 로그인됐으면(이 PC의 기본 로그인을 바꾼 경우 등) 앞 계정을 보고 넣은 초기화권·API 크레딧은 비운다(10-28 설계 검토 P3-9).
      // Flow 크레딧과 회원이 고른 요금제(Gemini, 11-02)도 그 계정의 것이라 같이 비운다.
      // 앞 계정에서 읽은 사용량(live · 다 쓴 때 · 주간 초기화 일정 · 크레딧)도 비운다. 이번 읽기가 실패하면 그 값이 새 계정의
      // 「읽지 못함 · 마지막 값」으로 보였다(12-16 GPT 6.3 검수 P1-1). 정상 읽기는 아래에서 새 값으로 다시 채운다
      if(row.email&&row.email.toLowerCase()!==email.toLowerCase())Object.assign(row,{passCount:null,passUntil:null,apiCredit:null,apiCreditUntil:null,apiCreditAt:null,apiBenefit:null,flowUsage:null,flowCredit:null,flowCreditUntil:null,flowCreditAt:null,
        live:null,usedUpAt:null,resetDay:null,resetHour:null,resetMinute:null,credits:null,creditsAt:null},providerPolicy(row.service)?.planChoices?{plan:null}:{});
      row.email=email;
    }
    // Claude Max 등급(max_5x·max_20x)을 알던 줄에 이번 읽기만 등급 없이 「max」가 오면(설정 파일을 그 순간 못 읽음) 알던 등급을 지킨다.
    // 덮으면 기록에 무게가 다른 읽기가 섞여 사용량 막대가 부푼다(2차 검수 P1-4). 다른 요금제로 바뀐 것은 그대로 따른다.
    if(result.plan){const plan=cleanText(result.plan,40);if(!(providerPolicy(row.service)?.preservePlan?.(row.plan,plan)))row.plan=plan;}
    if(row.apiBenefit)row.apiBenefit=storedCheck(row,'api',row.apiBenefit);
    // 로그인 기한은 공식 프로그램이 알려 준 읽기에서만 바꾼다(결과에 칸이 없으면 알던 기한을 그대로 둔다).
    if(Object.hasOwn(result,'loginUntil'))row.loginUntil=clampNumber(result.loginUntil,0,9e15);
    if(result.state!=='ok'||!result.live)return;
    // live에는 그 값을 읽은 계정의 메일을 적는다. 화면의 「읽지 못함 · 마지막 값」은 이 메일이 지금 줄의 메일과 같을 때만 보인다.
    // 메일 없이 읽힌 값이나 옛 판에서 저장된 값은 어느 계정 것인지 몰라 보이지 않는다(12-16 GPT 6.3 재검수 P1-1).
    // 같은 물건에 적는다. 공유 로그인 확인이 row.live===result.live로 이 줄이 이번 결과를 받았는지 가린다
    if(result.email)result.live.email=cleanText(result.email,254).toLowerCase();else delete result.live.email;
    row.live=result.live;
    const weekly=result.live.weekly;
    if(weekly?.resetsAt){const d=new Date(Math.round(weekly.resetsAt/60000)*60000);row.resetDay=d.getDay();row.resetHour=d.getHours();row.resetMinute=d.getMinutes();}
    else if(weekly&&weekly.usedPercent===0){row.resetDay=null;row.resetHour=null;row.resetMinute=null;}
    if(weekly&&Number.isFinite(weekly.usedPercent))row.usedUpAt=weekly.usedPercent>=100?now():null;
    if(result.live.credits!==undefined&&result.live.credits!==null){row.credits=result.live.credits;row.creditsAt=now();}
    remember(row);
  }
  // 앱이 agy를 읽는 사이에 꺼져 남은 임시 기록(계정 메일 줄이 든다)을 지운다. 내용은 읽지 않고, 이 혜택 데이터 폴더 바로 아래의 앱 이름 꼴 파일만 본다.
  // 읽기(gemini 어댑터의 sweepAgyLogs)만으로는 Gemini 줄을 지우거나 agy를 지운 PC에 기록이 남았다(GPT solio-subs-agy-be-20261126 A7). 계정판을 열 때와 자동 확인 때도 지운다
  let nextLegacyLogCheck=0;
  function removeExpiredUsageLogs(){
    const at=now();
    if(at<nextLegacyLogCheck)return;
    // 다음 확인은 늦어도 10분 뒤다. 지울 기록이 없거나 폴더가 아직 없을 때도 그렇다. 그 뒤 생긴 기록(읽는 사이 agy가 죽어 남은 것)을
    // 놓치지 않게(GPT solio-subs-agy-be-20261126-b GA3 · -c GA7)
    nextLegacyLogCheck=at+AGY_LOG_STALE;
    try{
      if(!fs.lstatSync(root).isDirectory())return;
      for(const name of fs.readdirSync(root)){
        if(!AGY_LOG.test(name))continue;
        const file=path.join(root,name);
        try{
          const stat=fs.lstatSync(file);
          if(!stat.isFile())continue;
          const expires=stat.mtimeMs+AGY_LOG_STALE+1;
          if(at>=expires)fs.unlinkSync(file);
          else nextLegacyLogCheck=Math.min(nextLegacyLogCheck,expires);
        }catch(error){
          if(error.code!=='ENOENT')nextLegacyLogCheck=Math.min(nextLegacyLogCheck,at+AGY_LOG_STALE);
        }
      }
    }catch(error){
      if(error.code!=='ENOENT')nextLegacyLogCheck=at+AGY_LOG_STALE;
    }
  }
  // 돌려주는 스냅숏은 `checking`을 비운 뒤에 만든다. 안에서 만들면 「확인 중」인 채로 마지막 알림보다 늦게 도착해 화면이 멈춘다.
  // 확인 중에 들어온 확인은 끝나기를 기다린 뒤, 그 확인이 읽지 않은 줄(도는 사이 새로 연결한 계정 등)만 이어서 읽는다.
  // fresh: 막 연결한 줄. 도는 확인이 그 줄을 덮었어도 연결 앞의 로그인으로 읽은 값일 수 있어(Gemini는 계정을 바꾸는 사이 앞 계정의 답이 늦게 온다) 끝난 뒤 다시 읽는다(GPT A4)
  // 앱 밖에서 만든 계정 폴더(Gemini 파일 로그인 — tools/lib/agy계정.js, 12-01)를 같은 메일의 줄에 붙일 후보.
  // 폴더 안 synk-account.json의 메일과 같은 메일을 가진, 폴더 없는 자동 줄만 후보다. 줄을 새로 만들지는 않는다.
  // 로그인 파일이 없는 폴더는 후보가 아니다 — 붙이면 공유 로그인으로 잘 읽히던 줄이 「다시 로그인」이 된다(GPT GA7).
  function ownFolderCandidates(b){
    const found=[];
    for(const service of Object.keys(SERVICES).filter(id=>SERVICES[id].ownFolders)){
      let names=[];try{names=fs.readdirSync(accountsDir).filter(name=>name.startsWith(service+'-')&&FOLDER.test(name));}catch{}
      for(const folder of names){
        if(b.rows.some(row=>row.folder===folder))continue;
        if(!providerPolicy(service)?.ownFolderReady?.(path.join(accountsDir,folder)))continue;
        const email=String(providerPolicy(service)?.ownFolderEmail?.(path.join(accountsDir,folder))||'');
        if(!EMAIL.test(email))continue;
        const row=b.rows.find(r=>r.source==='auto'&&r.service===service&&!r.folder&&String(r.email||'').toLowerCase()===email.toLowerCase());
        // 같은 줄의 폴더가 여럿이면 모두 후보로 둔다 — 앞 폴더가 실제 로그인 확인에서 떨어져도 뒤 폴더를 읽어 본다(GPT agy-unmet23-e GA9)
        if(row)found.push({row,folder});
      }
    }
    return found;
  }
  async function check({ids,quiet=false,fresh=false}={}){
    const wanted=()=>load().rows.filter(row=>row.source==='auto'&&(!Array.isArray(ids)||ids.includes(row.id))).map(row=>row.id);
    // 읽을 줄이 없으면 확인 알림 · 저장 없이 돌려준다. 계정을 아직 잇지 않은 PC에 빈 판 파일이 생겨 자동 확인이 돌기 시작하지 않게
    // (0b8d8be6bc에 있던 가드, 되살리며 빠졌던 것 — 카본 pc-0513-publish-20261126 B2)
    if(!wanted().length)return publicSnapshot();
    if(checking){
      // 자동 읽기 중에 회원이 「지금 확인」을 누르면 그때부터 진행이 보이게 한다.
      if(!quiet&&checkQuiet){checkQuiet=false;emit();}
      const covered=checkingIds;await checking.catch(()=>{});
      const missing=fresh?wanted():wanted().filter(id=>!covered.has(id));
      return missing.length?check({ids:missing,quiet}):publicSnapshot();
    }
    checkQuiet=!!quiet;
    const full=!Array.isArray(ids),b=load(),targets=b.rows.filter(row=>row.source==='auto'&&(full||ids.includes(row.id)));
    const textContext=getByokContext();
    const beforeText=new Map(textContext?b.rows.map(row=>[row.id,{...row}]):[]);
    const readForBoard=row=>textModule.tracksService(textContext,row.service)
      ?textRuntime.detectTools().then(()=>textProviders.readConfirmed({...row,byokRead:true})):readConfirmed(row);
    const report=(row,result)=>{
      if(!textContext)return;
      textModule.publishBoardRead(textContext,beforeText.get(row.id)||row,b.rows.includes(row)?result:{state:'unknown'},now);
    };
    const sharedReady=service=>providerPolicy(service)?.sharedLoginReady?.()!==false;
    const {groups,covered}=groupSubscriptionReads(targets,b.rows,sharedAccounts,{full,sharedReady});
    checkingIds=covered;checkProgress={done:0,total:targets.length};
    checking=(async()=>{
      // checking을 배정한 뒤 첫 알림을 보낸다.
      await null;emit();
      await detectTools(true);
      // 앱 밖 계정 폴더는 그 폴더로 실제로 읽어 그 줄의 메일이 읽혔을 때만 붙인다(GPT 다시 GA6 — 이름표만 보고 붙이지 않는다).
      // 전체 확인과 그 줄을 고른 확인에서 본다(GPT 3차 GA1). 붙인 줄은 공유 로그인 묶음에서 빠지고(rows()가 폴더 줄을 빼므로) 이 읽기 값을 그대로 받는다.
      const adopted=new Set();
      for(const {row,folder} of ownFolderCandidates(b)){
        if(row.folder||!full&&!targets.includes(row))continue;
        const result=await readForBoard({...row,folder});
        if(result?.state==='ok'&&String(result.email||'').toLowerCase()===String(row.email||'').toLowerCase()&&!row.folder){
          Object.assign(row,{folder,awayReason:null,stateMessage:''});applyRead(row,result);report(row,result);adopted.add(row);
        }
      }
      // 붙인 줄은 이 읽기로 끝났다. 붙이기 전에 짠 묶음(그 줄 때문에 공유 로그인을 읽던 묶음)은 남은 줄로 다시 짠다 —
      // 그 줄만 고른 확인이 공유 로그인의 다른 계정 줄을 새로 쓰지 않게(GPT agy-unmet23-e GA6)
      if(adopted.size){
        // 전체 확인이면 붙인 줄도 대상으로 넘겨, 줄이 모두 폴더 줄이 되어도 공유 로그인 읽기(새 계정 줄 더하기)가 남게 한다(GPT agy-unmet23-f GA1).
        // 붙인 줄 자신의 읽기 묶음은 뺀다 — 방금 그 폴더로 읽었다.
        const rest=groupSubscriptionReads(full?targets:targets.filter(row=>!adopted.has(row)),b.rows,sharedAccounts,{full,sharedReady});
        groups.splice(0,groups.length,...rest.groups.filter(group=>!(group.row&&adopted.has(group.row))));checkProgress.done+=adopted.size;emit();
      }
      const worker=async()=>{for(let group=groups.shift();group;group=groups.shift()){
        if(group.owner){
          // 공유 로그인은 계정 폴더가 없는 줄로 읽는다(폴더 줄로 읽으면 그 폴더의 로그인이 읽힌다 — Gemini 파일 로그인 12-01).
          const live=b.rows.find(row=>row.source==='auto'&&row.service===group.service&&!row.folder)
            ||{id:null,service:group.service,source:'auto',folder:null,email:null};
          const result=await readForBoard(live);
          group.owner.apply(result);
          for(const row of group.owner.rows())report(row,row.state==='ok'&&row.live===result?.live?result:{state:row.state});
        }else{
          if(!b.rows.includes(group.row))continue;
          // 읽는 사이에 다시 로그인으로 폴더가 바뀌었으면 옛 폴더의 결과(옛 기한 · 읽기 실패)를 새 줄에 덮지 않는다(검수 F3).
          const folder=group.row.folder,result=await readForBoard(group.row);
          if(group.row.folder===folder){applyRead(group.row,result);report(group.row,result);}
        }
        checkProgress.done+=group.count;emit();
      }};
      await Promise.all([worker(),worker()]);
      // 요약은 지금 판 전체로 센다. 한 줄만 다시 읽었을 때는 「마지막 확인」 시각을 전체 확인 때 것으로 둔다.
      // 지금 로그인되지 않은 Gemini 계정(elsewhere)은 읽을 수 없는 게 맞아 「못 읽음」으로 세지 않는다.
      const autos=b.rows.filter(row=>row.source==='auto'&&row.state!=='elsewhere');
      b.check={at:full||!b.check?.at?now():b.check.at,total:autos.length,ok:autos.filter(row=>row.state==='ok').length};
      persist();
    })();
    // 마지막 알림까지 quiet를 단 뒤에 푼다(그래야 화면이 새 값을 굴리지 않고 그린다).
    try{await checking;}finally{checking=null;checkingIds=null;checkProgress=null;emit();checkQuiet=false;}
    return publicSnapshot();
  }

  /* 연결 */
  // 같은 계정(이메일은 대소문자 무시)이면 줄을 새로 만들지 않는다. 새 계정 폴더로 다시 로그인했으면 그 폴더로 옮기고 옛 폴더를 지운다.
  // 「기존 로그인 가져오기」(folder 없음)는 이미 자기 폴더로 읽던 줄을 기본 로그인으로 옮기지 않는다(옮기면 로그인 파일이 든 폴더가 주인 없이 남는다).
  // 계정 폴더가 없는 Gemini(agy는 한 번에 한 계정)는 메일이 빈 옛 줄이 처음 읽힌 계정의 메일을 받고, 처음 보는 메일이면 줄을 새로 만든다.
  // 메일을 못 읽었을 때는 메일 없는 줄(없으면 첫 Gemini 줄)을 그대로 쓴다.
  function addRow(service,folder,info){
    const b=load(),spec=SERVICES[service],email=info.email?String(info.email).toLowerCase():null;
    // 지운 뒤 다시 연결한 Gemini 계정은 「지운 계정」 목록에서 뺀다(그다음부터는 자동 확인이 그 줄에 넣는다).
    sharedAccounts[service]?.reconnect(email);
    const mine=row=>row.source==='auto'&&row.service===service;
    // 메일이 빈 옛 줄에 회원이 넣은 요금제 · 크레딧 · 확인이 있으면 처음 읽힌 계정이 그 줄을 가져가지 않는다. 넣은 값이 그 계정 것인지 모른다.
    // 새 줄을 만들고 옛 줄은 그 값을 지닌 채 「다른 계정」으로 남아 회원이 고르게 한다(GPT solio-subs-agy-be-20261126 A3)
    const entered=row=>['plan','apiCredit','flowCredit','apiBenefit','flowUsage'].some(key=>row[key]!==null&&row[key]!==undefined);
    const same=b.rows.find(row=>mine(row)&&(email&&String(row.email||'').toLowerCase()===email||!email&&row.folder===folder&&(spec.folders||!row.email)))
      ||(!spec.folders?b.rows.find(row=>mine(row)&&!row.email&&!(email&&entered(row)))||(!email?b.rows.find(mine):null):null);
    if(same){
      // 폴더를 옮긴 줄이 지금 도는 확인에 들어 있으면 그 확인의 몫에서 뺀다 — 옛 폴더로 읽은 결과는 버리고(check), 연결 뒤의 읽기가 새 폴더로 다시 읽는다(검수 F3).
      if(folder&&same.folder!==folder){removeFolder(same.folder);same.folder=folder;checkingIds?.delete(same.id);}
      if(email&&!same.email)same.email=cleanText(info.email,254);same.state='unknown';
      if(info.plan&&!providerPolicy(service)?.preservePlan?.(same.plan,info.plan)){
        same.plan=info.plan;
        if(same.apiBenefit)same.apiBenefit=storedCheck(same,'api',same.apiBenefit);
      }
      // 로그인 기한은 그 기한을 준 로그인이 이 줄의 로그인일 때만 넣는다(자기 폴더로 읽던 줄에 기본 로그인의 기한을 적지 않는다 — 검수 F4).
      if(Object.hasOwn(info,'loginUntil')&&(same.folder||null)===(folder||null))same.loginUntil=clampNumber(info.loginUntil,0,9e15);
      persist();return same;
    }
    const row=normalizeRow({id:'r-'+randomId(),service,source:'auto',label:spec.label,kind:spec.kind,folder,email:info.email,plan:info.plan,loginUntil:info.loginUntil});
    b.rows.push(row);persist();return row;
  }
  // 계정 폴더를 지운다. Higgsfield는 홈을 이 폴더로 바꿔 브라우저를 열어 Windows가 INetCache(숨김·시스템, Content.IE5 junction)를 만든다.
  // fs.rmSync(recursive)는 쓰지 않는다: 앱이 쓰는 Electron 44.5(Node 24.21)에서는 junction을 따라 들어가 폴더 밖 파일까지 지운다
  // (10-18 실측, 시스템 Node 24.20은 안 그럼). 링크는 따라가지 않고 링크만 지우며, 아래부터 하나씩 지운다.
  // 10-17 개발 창 실측: 로그인 실패 직후에는 무언가 캐시 폴더를 잡고 있어 EPERM이 났다. 그래서 잠시 뒤 몇 번 더 지운다.
  function removeTree(target){
    let stat;
    try{stat=fs.lstatSync(target);}catch(error){if(error.code==='ENOENT')return;throw error;}
    if(stat.isSymbolicLink()){try{fs.unlinkSync(target);}catch{fs.rmdirSync(target);}return;}
    if(!stat.isDirectory()){try{fs.unlinkSync(target);}catch(error){if(error.code!=='EPERM')throw error;fs.chmodSync(target,0o666);fs.unlinkSync(target);}return;}
    for(const name of fs.readdirSync(target))removeTree(path.join(target,name));
    try{fs.rmdirSync(target);}catch(error){if(error.code!=='EPERM')throw error;fs.chmodSync(target,0o777);fs.rmdirSync(target);}
  }
  function removeFolder(folder){
    if(!folder||!FOLDER.test(folder))return;
    const dir=path.join(accountsDir,folder);
    const attempt=()=>{try{removeTree(dir);}catch{}return !fs.existsSync(dir);};
    if(attempt())return;
    let tries=0;
    const again=()=>{if(attempt()||++tries>=10)return;setTimeout(again,1000).unref?.();};
    setTimeout(again,1000).unref?.();
  }
  async function useExisting(service){
    const spec=serviceSpec(service);if(!spec||spec.apiKey)return {ok:false,code:'UNKNOWN_SERVICE'};
    await detectTools();if(!runtime.tools[service].path)return {ok:false,code:'TOOL_MISSING'};
    const v=await verifyLogin(service,null);
    if(!v.ok)return {ok:false,code:v.code||'NOT_LOGGED_IN'};
    const row=addRow(service,null,v);
    await check({ids:[row.id],fresh:true});
    return {ok:true,id:row.id,snapshot:publicSnapshot()};
  }
  /* API 키 연결 — 키는 확인한 뒤에만 이 PC에 암호화해 두고, 화면·기록·로그에는 끝 네 글자만 남긴다 */
  // replace: 「다시 연결」을 누른 줄의 id. 키를 새로 만들어 넣으면 지문이 달라도 그 줄의 키를 바꾼다(옛 줄이 남아 한 계정이 두 줄이 되지 않게).
  async function connectKey(service,key,{replace=null}={}){
    const spec=serviceSpec(service);if(!spec?.apiKey)return {ok:false,code:'UNKNOWN_SERVICE'};
    const value=String(key??'').trim();
    if(!API_KEY.test(value))return {ok:false,code:'INVALID_KEY_FORMAT'};
    const keyStore=providers.get(service).key;
    if(!keyStore.ready())return {ok:false,code:'SECURE_STORAGE_UNAVAILABLE'};
    const sub=await keyStore.validate(value);
    if(!sub.ok)return sub;
    const b=load(),keyId=crypto.createHash('sha256').update(value).digest('hex').slice(0,16);
    let row=b.rows.find(r=>r.source==='auto'&&r.service===service&&r.keyId===keyId)
      ||(typeof replace==='string'?b.rows.find(r=>r.id===replace&&r.source==='auto'&&r.service===service)||null:null);
    const folder=row?.folder||service+'-'+randomId(),fresh=!row;
    try{fs.mkdirSync(path.join(accountsDir,folder),{recursive:true});fs.writeFileSync(keyStore.file(folder),secrets.encrypt(value));}
    catch{if(fresh)removeFolder(folder);return {ok:false,code:'SECURE_STORAGE_UNAVAILABLE'};}
    if(fresh){row=normalizeRow({id:'r-'+randomId(),service,source:'auto',label:spec.label,kind:spec.kind,folder,keyId,keyHint:'…'+value.slice(-4)});b.rows.push(row);}
    else{row.folder=folder;row.keyId=keyId;row.keyHint='…'+value.slice(-4);}
    applyRead(row,{state:'ok',plan:sub.plan,live:{readAt:now(),credits:sub.credits,planCredits:sub.planCredits}});
    persist();emit();
    return {ok:true,id:row.id,snapshot:publicSnapshot()};
  }

  /* 설치 도움 */
  async function openInstaller(service){
    if(!serviceSpec(service)||!Object.hasOwn(INSTALLERS,service))return {ok:false,code:'UNKNOWN_SERVICE'};
    if(providerPolicy(service)?.requiresNpm){await detectTools(true);if(platform==='win32'&&!runtime.tools[service].npm)return {ok:false,code:'NODE_REQUIRED'};}
    else await refreshPath(true);
    try{
      if(platform==='win32'){
        // 스크립트는 -EncodedCommand(UTF-16LE)로 넘겨 따옴표·한글이 깨지지 않게 한다.
        const script=INSTALLERS[service]+"; Write-Host ''; Write-Host '설치가 끝나면 이 창을 닫고 SYNK로 돌아가 「다시 확인」을 눌러 주세요.'";
        const opened=await openWindowsConsole('powershell.exe',['-NoExit','-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand',psEncoded(script)]);
        if(!opened.ok)return {ok:false,code:'INSTALLER_FAILED'};
      }else if(platform==='darwin'){
        const child=spawn('osascript',['-e',`tell application "Terminal" to do script "${MAC_INSTALLERS[service]}"`,'-e','tell application "Terminal" to activate'],{env:childEnv(),shell:false,detached:true,stdio:'ignore'});
        child.unref?.();
      }else return {ok:false,code:'UNSUPPORTED_PLATFORM'};
      runtime.invalidateTools();
      return {ok:true};
    }catch{return {ok:false,code:'INSTALLER_FAILED'};}
  }
  async function openHelp(key){if(!Object.hasOwn(HELP_LINKS,key))return {ok:false,code:'UNKNOWN_LINK'};try{await openExternal(HELP_LINKS[key]);return {ok:true};}catch{return {ok:false,code:'OPEN_FAILED'};}}

  let portalBusy=false;
  function storeCredit(row,result){
    if(!result.ok)return result;
    const previous=row[result.field];
    row[result.field]=result.value;
    try{persist();}catch(error){row[result.field]=previous;throw error;}
    emit();
    return publicSnapshot();
  }
  async function readPortal(row,input){
    // 공식 화면의 「이번 달 Flow 사용량」 읽기는 실패한 생성의 환급(+)을 빼지 않아 사용량을 부풀리고, 쪽이 바뀌는 사이의 섞인 줄을 받는다(GPT solio-subs-agy-be-20261126 A5 · A9).
    // 고칠 때까지 켜지 않는다. Flow 크레딧은 회원이 기입한 값을 쓴다. 혜택 연결 확인(api)만 읽는다
    if(input?.kind!=='api')return {ok:false,code:'INVALID_CREDIT_CHECK'};
    const today=localDay(new Date(now()));
    const query={id:row.id,kind:input.kind,email:input.email,plan:input.plan,from:today.slice(0,8)+'01',to:today};
    const check=checkForSave(row,{...query,status:'linked',used:0},now());
    if(!check.ok)return check;
    if(portalBusy)return {ok:false,code:'CREDIT_CHECK_BUSY'};
    const previous=JSON.stringify(row[check.field]);
    portalBusy=true;
    try{
      const receipt=await creditPortal({runtime,home,platform},row,query);
      if(!receipt?.ok)return receipt||{ok:false,code:'CREDIT_SOURCE_UNKNOWN'};
      const current=load().rows.find(r=>r.id===query.id);
      if(current!==row||receipt.account!==check.value.account||JSON.stringify(current[check.field])!==previous)return {ok:false,code:'CREDIT_ACCOUNT_CHANGED'};
      const checkedAt=now();
      if(query.kind==='flow'&&(localDay(new Date(checkedAt))!==query.to||receipt.from!==query.from||receipt.to!==query.to||!Number.isSafeInteger(receipt.wallet)||receipt.wallet<0||receipt.wallet>10000000))return {ok:false,code:'CREDIT_SOURCE_UNKNOWN'};
      const previousFlow=current.flowUsage;
      if(query.kind==='flow'&&previousFlow?.source==='official'&&previousFlow.from===query.from&&previousFlow.to<=query.to&&receipt.used<previousFlow.used)return {ok:false,code:'CREDIT_SOURCE_UNKNOWN'};
      const result=checkForSave(current,{...query,status:receipt.status,used:receipt.used,wallet:receipt.wallet},checkedAt,true);
      return storeCredit(current,result);
    }finally{portalBusy=false;}
  }
  /* 직접 넣는 값 */
  function save(patch){
    const b=load();
    if(!patch||typeof patch!=='object')return {ok:false,code:'INVALID_REQUEST'};
    if(Object.hasOwn(patch,'creditCheck')||Object.hasOwn(patch,'creditRead')){
      const read=Object.hasOwn(patch,'creditRead');
      const input=read?patch.creditRead:patch.creditCheck;
      if(!input||typeof input!=='object'||Object.keys(patch).length!==1)return {ok:false,code:'INVALID_CREDIT_CHECK'};
      const row=b.rows.find(r=>r.id===input.id);
      if(!row)return {ok:false,code:'UNKNOWN_ROW'};
      return read?readPortal(row,input):storeCredit(row,checkForSave(row,input,now()));
    }
    if(patch.settings&&typeof patch.settings==='object'){
      // 목표(아끼기·막힘 없이 쓰기·아직 몰라요)와 「팁 전부 끄기」, 3차 「한 달 요약 끄기」. 모르는 값이면 아무것도 바꾸지 않고 거절한다.
      // 요약을 꺼도 사용 기록은 지우지 않는다(끄는 것과 기록 지우기를 나눈다 — 스크린타임 불만 원문).
      const s=patch.settings,hasGoal=Object.hasOwn(s,'goal'),hasOff=Object.hasOwn(s,'tipsOff'),hasSummary=Object.hasOwn(s,'summaryOff');
      if((hasGoal&&s.goal!==null&&!GOALS.has(s.goal))||(hasOff&&typeof s.tipsOff!=='boolean')||(hasSummary&&typeof s.summaryOff!=='boolean'))return {ok:false,code:'INVALID_REQUEST'};
      const rate=clampNumber(s.usdKrw,1,100000);if(rate)b.settings.usdKrw=Math.round(rate);
      if(hasGoal)b.settings={...b.settings,goal:s.goal};
      if(hasOff)b.settings={...b.settings,tipsOff:s.tipsOff};
      if(hasSummary)b.settings={...b.settings,summaryOff:s.summaryOff};
    }
    if(patch.add&&typeof patch.add==='object'){
      if(b.rows.length>=200)return {ok:false,code:'TOO_MANY_ROWS'};
      const label=cleanText(patch.add.label,40);if(!label)return {ok:false,code:'LABEL_REQUIRED'};
      const service=label.toLowerCase().replace(/\s+/g,'').slice(0,40)||'custom';
      const row=normalizeRow({...patch.add,id:'m-'+randomId(),service:SERVICES[service]?service+'-manual':service,source:'manual',label});
      b.rows.push(row);
    }
    if(patch.row&&typeof patch.row==='object'){
      const row=b.rows.find(r=>r.id===patch.row.id);if(!row)return {ok:false,code:'UNKNOWN_ROW'};
      const policy=providerPolicy(row.service);
      const editable=['price','currency','billDay','credits','lowAt','note','resetDay','resetHour','resetMinute','usedUpAt','cycle',...(row.source==='manual'?['label','kind']:[]),...(policy?.editable||[])];
      // 회원이 고르는 요금제(Gemini 11-02 — agy는 등급을 알려 주지 않는다): 정해진 이름이나 비우기(null)만 받는다. 모르는 값이면 아무것도 바꾸지 않고 거절한다.
      if(editable.includes('plan')&&Object.hasOwn(patch.row,'plan')&&patch.row.plan!==null&&!(policy?.planChoices||[]).includes(patch.row.plan))return {ok:false,code:'INVALID_REQUEST'};
      const next={...row};for(const key of editable)if(Object.hasOwn(patch.row,key))next[key]=patch.row[key];
      if(Object.hasOwn(patch.row,'credits'))next.creditsAt=now();
      // 금액(개수)을 비우면 만료(다시 차는) 날짜도 같이 비운다(넣은 값이 없는데 「사라졌어요」 흔적이 남지 않게).
      if(editable.includes('apiCredit')&&Object.hasOwn(patch.row,'apiCredit')){const kept=clampNumber(patch.row.apiCredit,0,1e5)!==null;next.apiCreditAt=kept?now():null;if(!kept)next.apiCreditUntil=null;}
      if(editable.includes('flowCredit')&&Object.hasOwn(patch.row,'flowCredit')){const kept=clampNumber(patch.row.flowCredit,0,1e7)!==null;next.flowCreditAt=kept?now():null;if(!kept)next.flowCreditUntil=null;}
      Object.assign(row,normalizeRow({...next,id:row.id,service:row.service,source:row.source,folder:row.folder,live:row.live,email:row.email}));
    }
    if(typeof patch.remove==='string'){
      const index=b.rows.findIndex(r=>r.id===patch.remove);if(index<0)return {ok:false,code:'UNKNOWN_ROW'};
      // 앱이 만든 계정 폴더(folders 공급자)만 지운다. 앱 밖에서 만든 파일 로그인 폴더(ownFolders — Gemini)는 줄에서 떼기만 한다 —
      // 검수 도구가 같은 로그인을 쓴다(Fable 1)
      const [row]=b.rows.splice(index,1);textModule.publishBoardRead(getByokContext(),row,{state:'unknown'},now);
      if(row.folder&&SERVICES[row.service]?.folders&&!b.rows.some(r=>r.folder===row.folder))removeFolder(row.folder);
      // 지운 Gemini 계정은 agy에 로그인돼 있어도 자동 확인이 줄을 다시 만들지 않게 적어 둔다(「이 PC의 기존 로그인 쓰기」·로그인으로 다시 더하면 풀린다).
      sharedAccounts[row.service]?.remove(row);
      // 지운 계정의 사용 기록도 이 PC에서 지운다.
      compactHistory();
    }
    if(patch.tip&&typeof patch.tip==='object'){
      // 「다시 보기」: 쉬고 있는 팁을 모두 다시 보이게 한다(잘못 누른 「그만」을 되돌리는 길).
      if(patch.tip.action==='reset')b.settings={...b.settings,tips:{}};
      else{
        const key=typeof patch.tip.key==='string'?patch.tip.key:'';
        if(!TIP_KEY.test(key)||!['helpful','stop'].includes(patch.tip.action))return {ok:false,code:'INVALID_REQUEST'};
        const tips=b.settings.tips&&typeof b.settings.tips==='object'&&!Array.isArray(b.settings.tips)?b.settings.tips:{};
        const cur=tips[key]&&typeof tips[key]==='object'?tips[key]:{};
        if(patch.tip.action==='helpful')tips[key]={...cur,helpful:(Number(cur.helpful)||0)+1,until:now()+7*DAY_MS};
        else{const stops=(Number(cur.stops)||0)+1;tips[key]={...cur,stops,until:now()+(stops>1?84:28)*DAY_MS};}
        b.settings={...b.settings,tips};
      }
    }
    persist();emit();
    return publicSnapshot();
  }

  /* 자동 읽기 */
  // 지금 읽을 때인지: 마지막 전체 확인에서 6시간 · 결제일 아침 9시 뒤 첫 확인 · 자정 10분 전 · 날짜가 바뀐 뒤 첫 때 → 전체, 주간 초기화 10분 전에 그 뒤로 안 읽은 계정 → 그 계정만.
  // 앱이 꺼져 있던 동안은 읽지 않는다(그 구간은 기록에서 「모르는 구간」으로 남는다).
  function autoDue(at=now()){
    const b=load(),autos=b.rows.filter(row=>row.source==='auto');
    if(!autos.length)return null;
    const last=b.check?.at||0;
    // 확인 때가 지금보다 1분 넘게 뒤면(PC 시계를 뒤로 돌린 경우) 시계가 따라잡을 때까지 기다리지 않고 바로 전체를 읽는다.
    // 전체 읽기가 확인 때를 지금으로 다시 적으니 한 번으로 풀린다(0.6.5 검수 후속, 화면의 readAhead와 같은 1분).
    if(last>at+60e3||at-last>=AUTO_EVERY)return {};
    const morning=new Date(at);morning.setHours(BILL_HOUR,0,0,0);
    const billToday=day=>{const d=new Date(at),lastDay=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return d.getDate()===Math.min(Number(day),lastDay);};
    if(at>=morning.getTime()&&last<morning.getTime()&&b.rows.some(row=>row.billDay&&billToday(row.billDay)))return {};
    // 하루 막대(11-02 검수 F1): 자정 10분 전에 한 번, 날짜가 바뀐 뒤 첫 때에 한 번 전체를 읽는다 —
    // 6시간마다만 읽으면 자정 앞 마지막 읽기 뒤의 저녁 소비가 다음 날 막대에 실린다(경계 오차를 2분 tick + 10분 안으로).
    const today=new Date(at);today.setHours(0,0,0,0);
    const nextDay=new Date(today);nextDay.setDate(nextDay.getDate()+1);
    if(at>=nextDay.getTime()-PRE_RESET&&last<nextDay.getTime()-PRE_RESET)return {};
    if(last<today.getTime())return {};
    // 지금 로그인되지 않은 Gemini 계정(elsewhere)은 읽어도 다른 계정이 읽히므로 초기화 전 읽기를 하지 않는다.
    const pre=autos.filter(row=>{const reset=row.live?.weekly?.resetsAt;return row.state!=='elsewhere'&&reset&&at>=reset-PRE_RESET&&at<reset&&(row.stateAt||0)<reset-PRE_RESET;}).map(row=>row.id);
    return pre.length?{ids:pre}:null;
  }
  async function autoTick(){
    removeExpiredUsageLogs();
    void refreshPrices();
    if(checking||(loginCoordinator.state&&!['done','error','cancelled'].includes(loginCoordinator.state.stage)))return null;
    let due=null;try{due=autoDue();}catch{return null;}
    return due?check({...due,quiet:true}):null;
  }

  // 판 파일을 잠깐 못 읽으면(BOARD_BUSY) 화면에 「다시 시도」로 알린다. 다음 호출이 다시 읽는다.
  const guard=fn=>async(...args)=>{try{return await fn(...args);}catch(error){if(error?.code==='BOARD_BUSY')return {ok:false,code:'BOARD_BUSY'};throw error;}};
  return {
    askText:text.askText,
    // 계정판을 열 때 요금표 갱신본을 뒤에서 물어본다(하루 한 번까지). 화면은 기다리지 않고, 바뀌면 알림으로 다시 그린다.
    snapshot:guard(async({refreshTools=false}={})=>{removeExpiredUsageLogs();await detectTools(refreshTools);void refreshPrices();return publicSnapshot();}),
    // The office scheduler reads only the last observation. It does not start a quota check or a price refresh.
    // A board that cannot be read right now (BOARD_BUSY) is "unknown" ({}), so the caller defers instead of failing.
    officeQuota:(provider,at)=>{
      try{return require('./office-features-due.cjs').defaultQuota({rows:rows(),tools:runtime.tools?
        Object.fromEntries(Object.entries(runtime.tools).map(([k,v])=>[k,{installed:!!v.path}])):null},provider,at);}
      catch{return {};}
    },
    refreshPrices:guard(refreshPrices),
    check:guard(check),useExisting:guard(useExisting),startLogin,submitCode,cancelLogin,openLoginUrl,openInstaller,openHelp,save:guard(save),connectKey:guard(connectKey),
    autoTick:guard(autoTick),autoDue:guard(async at=>autoDue(at)),
    // 모델별 토큰: 판 보기 · 다시 세기 · 켜기와 끄기(끄면 모은 숫자를 지운다).
    // 다시 세기는 시작만 하고 바로 돌려준다(첫 세기는 몇 분 — 화면은 진행을 onTokens 알림으로 받는다. 설계 검토 6).
    // force가 아니면 마지막으로 센 지 5분이 지났을 때만 센다. tokensAuto: 본체의 2분 틱이 부른다(켜져 있고 3시간이 지났을 때만).
    tokens:async()=>tokenUsage.state(),
    tokensScan:async({force=false}={})=>{void tokenUsage.scan({force:force===true});return tokenUsage.state();},
    tokensAuto:()=>tokenUsage.auto(),
    tokensEnable:async on=>tokenUsage.setEnabled(on===true),
    // 실시간(11-16): 화면이 열려 있는 동안 1분마다 true로 부탁하고 떠나면 false. 일꾼이 기록 폴더를 지켜보다 바뀐 파일만 읽어 알린다.
    tokensLive:async on=>tokenUsage.live(on===true),
    dispose(){loginCoordinator.dispose();tokenUsage.dispose();},
  };
}

module.exports={createAiSubscriptions,parseClaudeUsage,parseResetText,codexWindows,codexResets,parseAgyUsage,loginUrl,claudeNeedsLogin,candidatePaths,commandFor,SERVICES,INSTALLERS,HELP_LINKS};
