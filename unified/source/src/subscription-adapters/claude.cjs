'use strict';
const fs=require('node:fs'),path=require('node:path');
const {acquireAuthLock,readClaudeCredentials,createEphemeralClaudeDir,sweepEphemeralClaudeDirs}=require('../claude-auth-lock.cjs');
const spec=Object.freeze({label:'Claude',kind:'weekly',bin:'claude',home:'CLAUDE_CONFIG_DIR',folders:true});
const policy=Object.freeze({installer:"irm https://claude.ai/install.ps1 | iex",macInstaller:"curl -fsSL https://claude.ai/install.sh | bash",reachable:"https://api.anthropic.com/",login:{domains:["claude.com","claude.ai","anthropic.com"],args:email=>['auth','login',...(email?['--email',String(email)]:[])],acceptsEmail:true,needsCode:true,browserMessage:'브라우저에서 승인하면 대부분 바로 연결됩니다. 브라우저에 긴 코드가 보일 때만 아래 칸에 붙여 넣어 주세요.'},editable:['passCount','passUntil','apiCredit','apiCreditUntil'],preservePlan:(old,next)=>/^max$/i.test(next)&&/^max_\d{1,2}x$/i.test(String(old||''))});
// 로그인 기한(11-16): Claude Code 로그인은 정해진 기한(이 PC의 10계정에서 4주쯤)이 지나면 서버가 「Refresh token expired」로 끝내고,
// 토큰을 갱신해도 기한은 늘지 않는다(새로 로그인해야 새 기한을 받는다). 공식 `claude auth status --json`의 `loginExpiresAt`으로 기한을 읽고,
// 기한이 끝난 로그인은 `-p /usage`가 「this login reached its time limit」이라고 답한다(Claude Code 2.1.323 실측).
const LOGIN_TIME_LIMIT=/reached its time limit/i;
// 기한이 지난 로그인은 Claude Code 2.1.323이 오류 대신 「this sign-in may have ended between …」 경고만 앞에 붙이고 사용량 숫자를 비운다
// (12-02 이 PC unmet22, auth status는 loggedIn:true인데 loginExpiresAt이 지났다). 숫자가 없을 때 이 경고가 있으면 기한이 끝난 로그인으로 본다.
const LOGIN_MAY_HAVE_ENDED=/sign-in may have ended/i;
const LOGIN_ENDED_MESSAGE='Claude 로그인 기한이 끝났습니다. Claude는 한 번 로그인하면 4주쯤 쓸 수 있습니다. 다시 로그인해 주세요.';
// 오류 갈래(12-12 설계 A3, 네온 확정 문구): 정확히 'parse-format' · 'busy' · 'timeout' · 'transient' 넷만 쓴다.
const PARSE_FORMAT_MESSAGE='로그인은 유지되어 있으나 Claude Code 사용량 형식을 읽지 못했습니다. 앱 업데이트 후 다시 확인해 주세요.';
const BUSY_MESSAGE='다른 작업이 이 계정을 사용 중이라 잠시 뒤 다시 확인합니다.';
// 형식 변경 표지는 사용량 줄 머리(Current session · Current week)만 본다. 「using your subscription」 첫 줄만 있고 조회가 실패한 응답을 형식 변경으로 오탐하지 않는다.
const USAGE_MARKER=/current\s+(?:session|week)/i;
// 사용량 조회 자체가 실패했다는 명시적 안내(형식 변경이 아니라 일시 실패다).
const USAGE_LOAD_FAILED=/could not load usage|failed to load usage|unable to load usage|temporarily unavailable/i;
const FRESH_MS=5*60_000,EPHEMERAL_MAX_AGE=10*60_000;
const loginUntilOf=value=>{const t=typeof value==='string'?Date.parse(value):NaN;return Number.isFinite(t)&&t>0?t:null;};
const isDir=dir=>{try{return fs.statSync(dir).isDirectory();}catch{return false;}};
// 공급자 명령·출력·로그인 방식은 이 어댑터가 함께 소유한다.
function create({runtime,accounts,system,now,helpers}){
 const {accountsDir,home,homeEnv,rows,claudeRunCwd}=accounts;

 const {runTool}=runtime;
 const {parseJson,claudeNeedsLogin,parseClaudeUsage,stripAnsi,cleanText}=helpers;
 // 12-12 설계 A1: 읽기는 refreshToken을 비운 격리 폴더에서 하고(원본 무접촉), 원본을 써야 할 때만 공용 SQLite 락 안에서 한 번 읽는다.
 const accountDirOf=folder=>folder?path.join(accountsDir,folder):path.join(home,'.claude');
 const ephemeralRoot=path.join(path.dirname(accountsDir),'.ephemeral-read');
 const fresh=creds=>!!(creds&&creds.hasFile&&creds.accessToken&&Number.isFinite(creds.expiresAt)&&creds.expiresAt>now()+FRESH_MS);
 // 계정 폴더가 아직 없으면(기본 로그인 등) 락 자리는 이 혜택 데이터 폴더의 .locks로 둔다. 사용자 홈에 락 파일을 만들지 않는다.
 const lockOptions=(dir,purpose,extra={})=>({purpose,now,...(isDir(dir)?{}:{dbPath:path.join(path.dirname(accountsDir),'.locks','claude-auth-state.sqlite')}),...extra,...(system?.authLockOptions||{})});
 const lockable=dir=>isDir(dir)||isDir(accountsDir);
 const busy=()=>({state:'error',errorKind:'busy',message:BUSY_MESSAGE});
function claudeTier(folder){
    try{
      const account=JSON.parse(fs.readFileSync(folder?path.join(accountsDir,folder,'.claude.json'):path.join(home,'.claude.json'),'utf8'))?.oauthAccount||{};
      const match=/max_(\d{1,2})x\b/i.exec(String(account.userRateLimitTier||account.organizationRateLimitTier||''));
      return match?`${match[1]}x`:null;
    }catch{return null;}
  }

// env: 읽을 CLAUDE_CONFIG_DIR(격리 폴더). 없으면 그 줄의 원본 폴더다. 등급은 언제나 원본의 .claude.json(토큰 없음)에서 읽는다.
async function claudeAccount(folder,env=homeEnv('claude',folder)){
    const r=await runTool(runtime.tools.claude.path,['auth','status','--json'],{extraEnv:env,timeout:30000});
    const data=parseJson(r.out);
    const plan=typeof data?.subscriptionType==='string'?data.subscriptionType:null,tier=plan&&/^max$/i.test(plan)?claudeTier(folder):null;
    // known: 공식 출력이 로그인 여부를 분명히 알려 줬는지. 못 읽었을 때를 「로그인 풀림」으로 착각하지 않게 나눈다.
    return data&&typeof data==='object'&&typeof data.loggedIn==='boolean'?{known:true,ok:r.code===0,loggedIn:data.loggedIn,email:typeof data.email==='string'?data.email:null,plan:tier?`${plan}_${tier}`:plan,loginUntil:data.loggedIn?loginUntilOf(data.loginExpiresAt):null,
      orgId:typeof data.orgId==='string'?data.orgId:null,
      subscriptionVerified:r.code===0&&require('../office-task-claude-hook.cjs').claudeSubscriber(data),
      processTag:require('../office-schema-turn.cjs').processAccountTag(data.email,data.orgName),timedOut:r.code===-2}:{known:false,ok:false,loggedIn:false,timedOut:r.code===-2};
  }

// 격리 폴더의 auth status는 refreshToken이 없어 loginExpiresAt을 비운다. 원본 자료끼리, 그리고 격리 응답과 모순이 없을 때만 원본의 refreshTokenExpiresAt으로 채운다.
// 채울 수 없으면 undefined를 돌려 loginUntil 칸을 빼고, 알던 row.loginUntil을 지킨다.
function isolatedLoginUntil(account,creds){
    if(account.loginUntil!=null)return account.loginUntil;
    const until=creds.refreshTokenExpiresAt;
    if(!Number.isFinite(until)||until<=0)return undefined;
    const lower=value=>String(value||'').toLowerCase();
    const oauth=creds.oauthAccount||{};
    if(creds.accountUuid&&oauth.accountUuid&&creds.accountUuid!==oauth.accountUuid)return undefined;
    if(account.email&&oauth.emailAddress&&lower(account.email)!==lower(oauth.emailAddress))return undefined;
    if(account.orgId&&creds.organizationUuid&&account.orgId!==creds.organizationUuid)return undefined;
    return until;
  }

// 한 번 읽기. iso: 격리 읽기일 때 {env,creds}(원본 폴더를 쓰지 않는다).
async function readOnce(row,iso=null){
    const env=iso?iso.env:homeEnv('claude',row.folder);
    const before=row.byokRead===true?await claudeAccount(row.folder,env):null;
    // 사전 확인이 시간 초과로 끝났으면 출력에 loggedIn:false가 섞여 있어도 로그인 풀림으로 단정하지 않는다(아스트라 v2-r2 GA2).
    // 종료 코드 0은 요구하지 않는다: 실제 CLI(2.1.x)는 로그인이 없을 때 loggedIn:false와 함께 종료 코드 1을 낸다(12-13 실측).
    if(row.byokRead===true&&!before?.subscriptionVerified){
      if(before?.timedOut)return {state:'error',errorKind:'timeout',message:'Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.'};
      if(before?.known&&!before.loggedIn)return {state:'needs-login',message:'구독 로그인 여부를 확인하지 못했습니다.'};
      return {state:'error',errorKind:'transient',message:'구독 로그인 여부를 확인하지 못했습니다.'};
    }
    const flags=row.byokRead===true?['--safe-mode','--tools','','--setting-sources','project','--no-session-persistence']:[];
    const r=await runTool(runtime.tools.claude.path,[...flags,'-p','/usage'],{extraEnv:env,cwd:claudeRunCwd?.()});
    const text=r.out+'\n'+r.err;
    const first=stripAnsi(text).split(/\r?\n/).map(l=>l.trim()).find(Boolean)||'';
    // 시간 초과는 로그인 문구·숫자보다 먼저 가른다. 끊긴 부분 출력의 「OAuth token has expired」를 로그인 풀림으로 보지 않고(격리 읽기도 원본 갱신으로 넘어가지 않는다),
    // 부분 숫자를 정상 값으로 싣지 않는다.
    if(r.code===-2)return {state:'error',errorKind:'timeout',message:'Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.',detail:cleanText(first,160)};
    if(LOGIN_TIME_LIMIT.test(stripAnsi(text)))return {state:'needs-login',message:LOGIN_ENDED_MESSAGE};
    if(claudeNeedsLogin(text))return {state:'needs-login',message:'Claude 로그인이 풀렸습니다. 다시 연결해 주세요.'};
    // 명시적 조회 실패는 부분 숫자보다 먼저 가른다(세션 숫자만 있고 주간이 「Could not load usage data」인 응답을 정상으로 싣지 않는다).
    if(USAGE_LOAD_FAILED.test(stripAnsi(text)))return {state:'error',errorKind:'transient',message:'Claude Code의 사용량 화면을 읽지 못했습니다.',detail:cleanText(first,160)};
    const usage=parseClaudeUsage(r.out,new Date(now()));
    if(!usage.session&&!usage.weekly){
      if(LOGIN_MAY_HAVE_ENDED.test(stripAnsi(text)))return {state:'needs-login',message:LOGIN_ENDED_MESSAGE};
      // 파이프로 부르면 로그인이 없어도 「Not logged in」 대신 비용 요약(Total cost …)이 나온다(10-18 실측, Claude Code 2.1.302).
      // 그래서 로그인 여부는 auth status로 본다. 로그인돼 있는데 숫자가 없으면 구독 한도가 없는 로그인(API 키 등)이다.
      const account=await claudeAccount(row.folder,env);
      // 로그인 풀림은 auth status가 제때 분명히 답했을 때만이다. 시간 초과는 로그인 풀림으로 단정하지 않는다(로그인 없음의 종료 코드 1은 정상 답이다).
      if(account.timedOut)return {state:'error',errorKind:'timeout',message:'Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.'};
      if(account.known&&!account.loggedIn)return {state:'needs-login',message:'Claude 로그인이 풀렸습니다. 다시 연결해 주세요.'};
      // 「구독 한도가 없어요」는 auth status가 요금제 없음이라고 할 때만 — 구독 계정의 사용량 첫 줄 「You are currently using your subscription …」의
      // 낱말에 걸려, 숫자만 못 읽은 구독 계정(연결이 잠깐 끊긴 때 등)을 구독이 없다고 잘못 말했다(10-29 이 PC의 Max 계정 셋). 첫 줄 낱말은 auth status를 못 읽었을 때만 본다.
      const noPlan=account.known?!account.plan:/subscription|plan/i.test(first)&&!/using your subscription/i.test(first);
      const detail=cleanText(first,160);
      if(noPlan)return {state:'error',errorKind:'transient',message:'이 계정은 Claude Pro·Max 구독 한도가 없습니다.',detail};
      // 형식 변경은 정상 종료 · 구독 사용량 응답 표지 · 로그인 유지와 요금제 확인이 모두 맞을 때만이다(오프라인·5xx·429·빈 출력은 transient).
      // 「Could not load usage」 같은 명시적 조회 실패는 형식 변경이 아니라 일시 실패다.
      if(r.code===0&&USAGE_MARKER.test(stripAnsi(text))&&account.known&&account.loggedIn&&!!account.plan)return {state:'error',errorKind:'parse-format',message:PARSE_FORMAT_MESSAGE,detail};
      return {state:'error',errorKind:'transient',message:'Claude Code의 사용량 화면을 읽지 못했습니다.',detail};
    }
    const account=await claudeAccount(row.folder,env);
    const email=account.loggedIn?account.email:null,lower=email?email.toLowerCase():null;
    // 바뀐 계정이 이미 다른 줄로 연결돼 있으면 같은 숫자를 두 줄에 세지 않고 알린다.
    if(lower&&String(row.email||'').toLowerCase()!==lower&&rows().some(other=>other!==row&&other.source==='auto'&&other.service==='claude'&&String(other.email||'').toLowerCase()===lower))
      return {state:'error',errorKind:'transient',message:`이 줄의 로그인이 ${email} 계정으로 바뀌었는데, 그 계정은 이미 다른 줄에 있습니다. 이 줄을 지우거나 원래 계정으로 다시 연결해 주세요.`};
    // 로그인 기한은 auth status를 읽었을 때만 넣는다(못 읽었으면 알던 기한을 지운다고 단정하지 않는다). 읽었는데 비어 있으면 기한을 모르는 것이라 비운다.
    // 격리 읽기는 원본의 refreshTokenExpiresAt으로만 채우고, 채울 수 없으면 칸을 빼서 알던 기한을 지킨다.
    let login={};
    if(account.known&&!account.timedOut){
      if(!account.loggedIn)login={loginUntil:null};
      else if(!iso)login={loginUntil:account.loginUntil};
      else{const until=isolatedLoginUntil(account,iso.creds);if(until!==undefined)login={loginUntil:until};}
    }
    return {state:'ok',email,plan:account.loggedIn?account.plan:null,...login,
      byok:{transportOk:r.code===0&&account.subscriptionVerified===true&&before?.subscriptionVerified===true&&
        !!account.processTag&&before.processTag===account.processTag,processTag:account.processTag},
      live:{readAt:now(),session:usage.session,weekly:usage.weekly,models:usage.models}};
  }

// 격리 폴더를 만들어 한 번 읽는다. 만들 수 없으면 null.
async function readIsolated(row,accountDir){
    const eph=createEphemeralClaudeDir(accountDir,{ephemeralRoot,now,home});
    if(!eph.ok)return null;
    try{
      const creds=readClaudeCredentials(accountDir,{home});
      return await readOnce(row,{env:{CLAUDE_CONFIG_DIR:eph.dir},creds});
    }finally{eph.cleanup();}
  }

async function readClaude(row){
    try{sweepEphemeralClaudeDirs(ephemeralRoot,{maxAgeMs:EPHEMERAL_MAX_AGE,now});}catch{}
    const accountDir=accountDirOf(row.folder);
    const creds=readClaudeCredentials(accountDir,{home});
    // 경로 1: 유효한 accessToken이 5분 넘게 남았으면 refreshToken을 비운 격리 폴더에서 읽는다(원본 무접촉).
    let fallback=false,beforeAccessHash=null;
    if(fresh(creds)){
      beforeAccessHash=creds.accessHash;
      const first=await readIsolated(row,accountDir);
      if(first&&first.state!=='needs-login')return first;
      // 조기 철회·만료로 격리 읽기가 로그인 필요로 끝났으면 배타 락 안에서 원본으로 한 번 갱신한다.
      fallback=!!first;
    }
    // 경로 2: 파일이 없는 macOS Keychain · 만료 임박 · 격리 읽기 실패. 원본은 배타 락 안에서만 읽는다.
    if(!lockable(accountDir))return readOnce(row);
    const lock=await acquireAuthLock(accountDir,lockOptions(accountDir,fallback?'usage-refresh':'usage-read',{waitForSessions:false}));
    // 활성 세션이 있거나 다른 갱신이 끝나지 않았으면(busy · timeout 모두) 원본을 건드리지 않고 양보한다. 마지막 정상값은 화면이 지킨다.
    if(!lock.ok)return busy();
    let retryEphemeral=false;
    try{
      if(fallback){
        // 이중 확인: 락을 기다리는 사이 다른 프로세스가 새 토큰으로 바꿔 두었으면 원본을 다시 갱신하지 않고, 락을 한 번만 놓은 뒤 락 밖에서 그 토큰으로 격리 읽기를 한 번 더 한다.
        const after=readClaudeCredentials(accountDir,{home});
        if(after.hasFile&&after.accessToken&&after.accessHash!==beforeAccessHash&&Number.isFinite(after.expiresAt)&&after.expiresAt>now()+FRESH_MS)retryEphemeral=true;
      }
      if(!retryEphemeral)return await readOnce(row);
    }finally{await lock.release();}
    return (await readIsolated(row,accountDir))||{state:'error',errorKind:'transient',message:'Claude Code의 사용량 화면을 읽지 못했습니다.'};
  }

// 로그인 확인: 유효한 accessToken이 있으면 격리 폴더로, 없으면 로그인 확인용 배타 락 안에서 원본으로 본다.
async function verify(folder){
    const accountDir=accountDirOf(folder);
    const creds=readClaudeCredentials(accountDir,{home});
    let a=null,iso=false;
    if(fresh(creds)){
      const eph=createEphemeralClaudeDir(accountDir,{ephemeralRoot,now,home});
      if(eph.ok){try{a=await claudeAccount(folder,{CLAUDE_CONFIG_DIR:eph.dir});iso=true;}finally{eph.cleanup();}}
    }
    // 격리 확인이 로그인 없음으로 끝나면(조기 철회 · 만료) 원본 폴더를 락 안에서 다시 본다. 그때는 원본 응답의 기한을 쓴다.
    // 정상 종료(code 0)로 로그인을 확인한 응답만 믿는다. 시간 초과·비정상 종료에 남은 {"loggedIn":true}는 성공이 아니다.
    const confirmed=x=>!!x&&x.ok===true&&x.loggedIn===true;
    if(!confirmed(a)){
      iso=false;
      if(lockable(accountDir)){
        const lock=await acquireAuthLock(accountDir,lockOptions(accountDir,'login-verify',{waitForSessions:true}));
        if(!lock.ok)return {ok:false,busy:true};
        try{a=await claudeAccount(folder);}finally{await lock.release();}
      }
      else a=await claudeAccount(folder);
    }
    if(!confirmed(a))return {ok:false};
    const loginUntil=iso?isolatedLoginUntil(a,readClaudeCredentials(accountDir,{home})):a.loginUntil;
    // 격리 확인에서 기한을 채울 수 없으면 칸을 빼서, 줄에 알던 기한을 지운다고 단정하지 않는다.
    return {ok:true,email:a.email,plan:a.plan,...(loginUntil===undefined?{}:{loginUntil})};
  }
 return {read:readClaude,verify};
}
module.exports={spec,policy,create,PARSE_FORMAT_MESSAGE,BUSY_MESSAGE};
