'use strict';
/*
 * 솔리오 「사업계획서 원클릭」(시안 가 한 장, 결정 12-01 「첫 화면 가 · 사업계획서 원클릭 가 · 무료 심사 3번」).
 * 개발판이 아니어도 돈다. 첫 심사는 솔리오 자체 키로 열고, 계획서는 이 PC → SYNK 서버 → Claude를 만든 회사(Anthropic)로 간다.
 * - 놓기(파일 고르기 · 끌어 놓기) → 처음 한 번 동의 → 심사(서버) → 결과 한 장 → 추천대로 고친 새 파일 받기(AI를 다시 부르지 않음, 원본은 그대로)
 * - 읽기 · 심사 · 저장은 기획부 사업계획서 본체(office-feature-bizplan.cjs)를 그대로 쓴다. 차례(tools.turn)만 회사 서버로 간다.
 *   다른 회사 심사위원(Sol)은 이 길에서 앉지 않는다(차례를 부를 회사가 Claude 하나다).
 * - 파일을 PC에서 먼저 확인한다. 읽을 수 없거나 5만 자를 넘으면 심사를 열기 전에 사유를 돌려준다.
 * - 저장: userData/Solio/Office/<계정>/features/bizplan/oneclick/ (list.json · reads · scores · state.json은 본체 꼴) + consent.json(동의한 때와 그때 보낸 회사 자료 목록 지문)
 * - 동의는 함께 보내는 회사 자료 목록에 묶인다(사람 멘토 설계 2.2 1번 구현 선행 조건). 목록이 지난 동의 때와 다르면 목록 전부를 다시 보이고 다시 묻는다
 */
const fs=require('./write-guard.cjs').fsp;
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {createFeatureStore}=require('./office-features.cjs');
const bizplan=require('./office-feature-bizplan.cjs');
const {createBizplanServer}=require('./solio-bizplan-server.cjs');

const DEPT=Object.freeze({id:'oneclick',folder:null,name:'사업계획서'});
const DATA_EXT=new Set(['.txt','.md','.csv','.docx','.xlsx']);
const LOCKED_EXT=new Set(['.doc','.docm']);
const MAX_FREE_CHARS=50000,MAX_DROP=20,FREE_TTL=60_000;
// 늦은 닫기(finish): 서버는 닫힌 표 8개까지 늦은 finish를 받는다(회사 solio-bizplan-review.mjs). 다시 보내기는 30초에 한 번까지
// 회사 서버는 계정마다 최근에 닫힌 표 8개를 시간 제한 없이 남긴다(solio-bizplan-review.mjs KEEP_SHUT). 장부가 영영 막히지 않게 한 달 넘은 표만 버린다
const KEEP_LATE=8,LATE_RETRY=30_000,LATE_MAX_AGE=30*24*60*60*1000;
// 계정 폴더 안의 장부 파일(늦은 닫기, 목록 되돌리기)은 로그아웃 뒤에도 그 계정 칸에 쓴다. 다른 계정의 파일을 건드리지 않는다
const always=()=>true;
const fail=code=>Object.assign(new Error(code),{code});
// 서버 길의 실패 → 본체가 아는 차례 실패. 표 · 무료 · 키 문제는 그 심사 전체를 멈춘다(LIMIT)
const TURN_CODE={CANCELLED:'CANCELLED',LOGIN:'LOGIN',TICKET:'LIMIT',FREE_USED_UP:'LIMIT',NOT_CONFIGURED:'LIMIT',DAILY_LIMIT:'LIMIT'};

/* 한 번에 계획서 한 개를 심사한다. 회사 자료에 쓸 수 있는 파일만 함께 보낸다. */
function classify(paths){
  const list=[...new Set((Array.isArray(paths)?paths:[]).filter(p=>typeof p==='string'&&path.isAbsolute(p)))].slice(0,MAX_DROP);
  const ext=p=>path.extname(p).toLowerCase();
  let plan=null;
  for(const e of bizplan.PLAN_EXTENSIONS){plan=list.find(p=>ext(p)===e)||null;if(plan)break;}
  const data=list.filter(p=>p!==plan&&DATA_EXT.has(ext(p)));
  const locked=list.filter(p=>LOCKED_EXT.has(ext(p)));
  const other=list.filter(p=>p!==plan&&!DATA_EXT.has(ext(p))&&!LOCKED_EXT.has(ext(p)));
  return {plan,data,locked,other};
}
const planChars=plan=>plan.paragraphs.reduce((n,p)=>n+p.text.length,0);
/* 함께 보내는 회사 자료 목록의 지문. 자료가 없으면 'none', 있으면 [이름, 크기, 내용 SHA-256]을 이름 · 크기 · 내용 차례로 정렬한 JSON의 SHA-256이다.
   내용 해시가 들어가므로 다른 폴더의 이름 · 크기가 같은 다른 장부로 바꿔도 지문이 달라진다(검수 GC1).
   지난 동의의 지문과 다르면(자료를 더하거나 바꾸거나, 지문이 없는 옛 동의에 자료를 붙이면) 동의 창을 다시 띄운다 */
function dataSignature(data){
  const rows=(Array.isArray(data)?data:[]).map(d=>({name:String(d?.name??''),size:Number.isFinite(d?.size)?d.size:null,
    contentSha256:typeof d?.contentSha256==='string'&&/^[0-9a-f]{64}$/.test(d.contentSha256)?d.contentSha256:null}));
  if(!rows.length)return 'none';
  const key=r=>r.contentSha256||'';
  rows.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:(a.size??-1)-(b.size??-1)||(key(a)<key(b)?-1:key(a)>key(b)?1:0));
  return createHash('sha256').update(JSON.stringify(rows.map(r=>[r.name,r.size,r.contentSha256])),'utf8').digest('hex');
}
/* 동의 창에 띄운 것의 지문. 계획서와 함께 보내는 자료를 한데 묶는다. 자료 목록의 지문만 보면, 새로 놓은 다른 계획서가 창에 뜨기 전에 누르신 동의가 그 계획서에 걸린다(2026-12-26) */
const shownSignature=pending=>createHash('sha256').update(JSON.stringify([pending.sha256,pending.dataSignature]),'utf8').digest('hex');
/* 지난 동의가 이번 목록을 덮는지. 계획서 본문만 보내는 놓기(자료 없음, 'none')는 어느 동의든 덮는다(새로 나가는 회사 자료가 없다).
   회사 자료가 붙으면 지난 동의 때와 목록 지문이 같아야 한다. 지문이 없는 옛 동의는 회사 자료가 붙은 놓기를 덮지 않는다 */
function consentCovers(consent,signature){
  if(!consent)return false;
  if(signature==='none')return true;
  return typeof consent.dataSignature==='string'&&consent.dataSignature===signature;
}

function createSolioBizplan({userData,getAccessToken,fetcher,pick=null,reveal=null,openPath=null,changed=()=>{},current=()=>null,io=fs,server=null,now=()=>Date.now()}={}){
  const files=createFeatureStore(path.join(userData,'Solio'),io);
  const api=server||createBizplanServer({getAccessToken,fetcher});
  const live=new Map();   // 계정 → {busy, pending, notice, free:{at,value}, ac}
  const slot=member=>{if(!live.has(member))live.set(member,{busy:null,pending:null,notice:null,free:null,freeLoading:null,freeSeq:0,ac:null,diskRevision:0});return live.get(member);};
  // 원클릭과 심사 본체의 파일 쓰기는 같은 계정별 대기열을 쓴다. 홀수는 쓰는 중이다.
  const store={...files,line:(member,work)=>files.line(member,async()=>{
    const s=slot(member);
    s.diskRevision++;
    try{return await work();}finally{s.diskRevision++;}
  })};
  const dirOf=member=>store.dir(member,'bizplan',DEPT.id);
  const same=member=>()=>current()?.synk_user_id===member;
  const ping=()=>{try{changed();}catch{}};

  async function readConsent(member){
    // 그만두셨는데 기록을 지우지 못했다. 남은 기록을 동의로 보지 않고 다시 여쭌다
    if(slot(member).withdrawn)return null;
    try{const v=await store.readJson(path.join(dirOf(member),'consent.json'));if(!v||!Number.isFinite(v.at))return null;return typeof v.dataSignature==='string'&&/^(none|[0-9a-f]{64})$/.test(v.dataSignature)?{at:v.at,dataSignature:v.dataSignature}:{at:v.at};}catch{return null;}
  }
  /* 무료 횟수는 서버가 센다. 1분 안에 읽은 값은 다시 묻지 않는다 */
  function refreshFree(member,{force=false}={}){
    const s=slot(member);
    if(!force&&s.free&&now()-s.free.at<FREE_TTL)return s.freeLoading||Promise.resolve(s.free.value);
    if(s.freeLoading)return s.freeLoading;
    // 묻는 사이 표를 열거나 닫아 더 새 남은 수가 섰으면 늦게 온 조회 답으로 덮지 않는다(심사 뒤 판이 옛 「3번 남음」으로 돌아가지 않게)
    const seq=s.freeSeq;
    // 묻는 사이 계정이 바뀌었으면 답(성공이든 실패든)을 그 계정 칸에 남기지 않는다. 남기면 다시 로그인해도 1분 동안 옛 실패를 보인다(검수 C3)
    s.freeLoading=api.status().then(v=>{if(same(member)()&&s.freeSeq===seq){s.free={at:now(),value:v};ping();}return v;},e=>{if(same(member)()&&s.freeSeq===seq){s.free={at:now(),value:{error:e.code||'NETWORK'}};ping();}return null;})
      .finally(()=>{s.freeLoading=null;});
    return s.freeLoading;
  }
  async function stats(p){try{const st=await io.stat(p);return st.isFile()?st.size:null;}catch{return null;}}
  /* 함께 보내는 회사 자료 한 개: 이름 · 크기 · 실제 내용의 SHA-256. 바이트는 심사 본체의 readData로 읽는다(크기 상한 · 일반 파일만 · 링크 거부 같은 안전장치를 그대로 쓴다).
     읽지 못하는 파일은 내용 해시가 null이다(그런 파일은 심사에서도 읽지 못해 보내지 않는다) */
  /* 5차 GA17: 읽은 결과(글 · 해시)나 읽기 실패 코드를 함께 돌려준다(snap). 심사는 이 스냅샷을 그대로 써서 디스크를 다시 읽지 않는다 */
  async function dataRead(p){
    const [size,snap]=await Promise.all([stats(p),bizplan.readData(io,p).then(value=>({ok:true,value}),e=>({ok:false,code:e?.code||'DATA_MISSING'}))]);
    return {item:{name:path.basename(p),size,contentSha256:snap.ok&&typeof snap.value?.sha256==='string'?snap.value.sha256:null},snap};
  }
  async function readItems(paths){
    const got=await Promise.all(paths.map(dataRead));
    return {items:got.map(x=>x.item),snaps:new Map(paths.map((p,i)=>[p,got[i].snap]))};
  }
  async function savedInfo(member){
    try{
      const st=await store.readJson(path.join(dirOf(member),'state.json'));
      if(!st?.saved?.path)return null;
      return {name:path.basename(st.saved.path),size:await stats(st.saved.path),at:st.saved.at||0,skipped:st.saved.skipped||0,readId:st.readId||null};
    }catch{return null;}
  }

  async function snapshot(a){
    const member=a?.synk_user_id;
    if(!member)return {ok:false,code:'SIGN_IN_REQUIRED'};
    const s=slot(member);
    void refreshFree(member);
    // 심사 도중 로그아웃하거나 앱을 꺼서 끝맺지 못한 표가 있으면 목록을 앞 판으로 맞춘다. 닫기를 못 보낸 표는 다시 보낸다
    if(!s.busy)await store.line(member,()=>settleRun(member)).catch(()=>{});
    void sendLate(member);
    const read=()=>Promise.all([bizplan.snapshot({store,member,dept:DEPT,io}),readConsent(member),savedInfo(member)]);
    let view,consent,saved;
    try{
      // 대부분은 쓰기를 막지 않고 읽는다. 같은 계정의 쓰기가 겹쳤으면 대기열에서 딱 한 번 읽는다.
      const before=s.diskRevision;
      let result=before%2===0?await read():null;
      if(!result||before!==s.diskRevision)result=await files.line(member,read);
      [view,consent,saved]=result;
    }catch(e){return {ok:false,code:e.code||'STORAGE'};}
    // 남은 수 · 심사 중 · 알림은 기다림이 다 끝난 뒤 한꺼번에 읽는다. 사이에 심사가 끝나면 옛 남은 수와 새 「심사 끝」이 섞인 판이 나갔다
    const free=s.free?.value&&!s.free.value.error?s.free.value:null;
    return {ok:true,consent,free:free?.free||null,ready:free?free.ready:null,freeError:s.free?.value?.error||null,maxChars:MAX_FREE_CHARS,
      busy:s.busy?{...s.busy}:null,pending:s.pending?{plan:s.pending.plan,data:s.pending.data,dataSignature:shownSignature(s.pending),reconsent:!!consent&&!consentCovers(consent,s.pending.dataSignature),agreed:s.pending.agreed===true}:null,notice:s.notice,saved,view};
  }

  /* 놓은 파일을 목록에 올린다. 동의가 있으면 바로 심사하고, 없으면 동의를 기다린다 */
  async function place(a,paths){
    const member=a.synk_user_id,s=slot(member);
    if(s.busy)return {ok:false,code:'BUSY'};
    const placement=Symbol();
    s.placement=placement;
    s.pending=null;s.asked=null;
    const active=()=>same(member)()&&s.placement===placement;
    const c=classify(paths);
    if(!c.plan){
      s.notice=c.locked.length?{code:'PLAN_LOCKED',names:c.locked.map(p=>path.basename(p)).slice(0,4)}:{code:'PLAN_FORMAT'};
      ping();return {ok:false,code:s.notice.code};
    }
    let plan;
    try{plan=await bizplan.readPlan(io,c.plan);}catch(e){
      if(!active())return {ok:false,code:'CANCELLED'};
      // 기존 형식의 오류 계약을 유지하고 새 파서의 실패 원인은 화면에 그대로 전한다.
      const local=bizplan.localFormat(path.extname(c.plan).toLowerCase());
      // 읽는 쪽은 20만 자(bizplan.LIMIT.planChars)에서 세기를 멈춘다. 정확한 글자 수 대신 넘은 선을 알려 화면이 「0자」라고 말하지 않게 한다
      const code=e.code==='PLAN_TOO_LONG'?'FREE_TOO_LONG':local?(e.code||'PLAN_READ'):
        ['PLAN_FORMAT','PLAN_LOCKED'].includes(e.code)?e.code:'PLAN_READ';
      s.notice=code==='FREE_TOO_LONG'?{code,names:[path.basename(c.plan)],over:bizplan.LIMIT.planChars}:{code,names:[path.basename(c.plan)]};ping();return {ok:false,code};
    }
    if(!active())return {ok:false,code:'CANCELLED'};
    const chars=planChars(plan);
    if(!plan.paragraphs.some(p=>String(p.text||'').trim())){s.notice={code:'PLAN_EMPTY',names:[path.basename(c.plan)]};ping();return {ok:false,code:'PLAN_EMPTY'};}
    if(chars>MAX_FREE_CHARS){s.notice={code:'FREE_TOO_LONG',names:[path.basename(c.plan)],chars};ping();return {ok:false,code:'FREE_TOO_LONG'};}
    const data=c.data.slice(0,bizplan.LIMIT.dataFiles);
    const warnings=plan.warnings||[];
    const list={plan:{path:c.plan,outline:bizplan.outlineOf(plan),...(warnings.length?{warnings}:{})},data:data.map(p=>({path:p})),criteria:{mode:'default',text:''},settings:{others:false}};
    // 목록(list.json)은 서버가 표를 연 뒤에 쓴다. 놓기만 하고 심사가 시작되지 못하면(무료 다 씀, 동의 그만두기, 끊김, 멈춤)
    // 지난 결과와 목록이 어긋나 「추천대로 고친 새 파일 받기」가 막히기 때문이다(검수 F2)
    const read=await readItems(data);
    const pending={list,sha256:plan.sha256,plan:{name:path.basename(c.plan),size:plan.stat.size,chars,canSaveCopy:!bizplan.isReadOnly(plan),warnings},data:read.items,dataSnapshots:read.snaps,
      skipped:[...c.locked,...c.other].map(p=>path.basename(p)).slice(0,4)};
    pending.dataSignature=dataSignature(pending.data);
    if(!active())return {ok:false,code:'CANCELLED'};
    s.pending=pending;
    s.notice=null;
    // 막 그만두어 거두는 중인 동의를 아직 있는 것으로 읽지 않는다
    await s.undo;
    const consent=await readConsent(member);
    if(!active())return {ok:false,code:'CANCELLED'};
    // 지난 동의가 이번에 함께 보내는 회사 자료 목록을 덮을 때만 바로 심사한다. 자료가 바뀌었으면 목록 전부를 다시 보이고 다시 묻는다
    if(consentCovers(consent,pending.dataSignature))return start(a);
    ping();
    return consent?{ok:true,ask:'consent',reconsent:true}:{ok:true,ask:'consent'};
  }

  /* 심사 시작. 서버가 표를 열어야 돈다(무료가 남았는지, 5만 자 안인지 서버가 다시 본다) */
  /* expected: 동의 길이 디스크에서 확인한 스냅샷. 주면 지금 기다리는 목록이 바로 그것일 때만 그대로 심사한다(r4 GA19) */
  async function start(a,expected=null){
    const member=a.synk_user_id,s=slot(member);
    if(s.busy)return {ok:false,code:'BUSY'};
    if(expected&&s.pending!==expected)return {ok:false,code:'STALE_CONSENT'};
    const pending=expected||s.pending;
    if(!pending)return {ok:false,code:'PLAN_MISSING'};
    // 멈추기는 표를 여는 동안에도 듣는다. 화면은 심사 중 장면(멈추기 단추)을 바로 보이므로, 표를 연 뒤에야 멈출 수 있으면 누른 멈춤이 버려지고 심사가 돈다(검수 C1)
    const ac=new AbortController();s.ac=ac;
    s.busy={at:now(),stage:'open',part:0,total:0,title:'',plan:pending.plan,data:pending.data};s.notice=null;ping();
    // 남은 닫기를 먼저 보낸다. 되돌려 받을 표(마지막 무료가 공급자 실패로 끝난 표 따위)가 있으면 서버의 남은 수가 맞은 뒤 표를 연다(카본 A1).
    // 서버가 늦으면 8초까지만 기다린다
    let lateWait;
    // 그동안 누른 멈춤도 바로 듣는다(검수 F2)
    await Promise.race([sendLate(member,{force:true}),new Promise(r=>{lateWait=setTimeout(r,8000);}),new Promise(r=>ac.signal.addEventListener('abort',r,{once:true}))]);clearTimeout(lateWait);
    let opened;
    try{if(ac.signal.aborted)throw fail('CANCELLED');opened=await api.start(pending.plan.chars,{signal:ac.signal});}
    catch(e){
      if(s.ac===ac)s.ac=null;
      s.busy=null;
      const code=ac.signal.aborted?'CANCELLED':e.code||'NETWORK';
      // 표를 열기 전에 멈췄으면 서버는 아직 답을 돌려주지 않았다. 무료 심사는 그대로다
      s.notice=code==='CANCELLED'?{code,counted:false}:{code};
      // 다시 누를 것이 없는 때다(사장님이 멈추셨다, 무료를 다 썼다). 동의한 목록을 더 기다리게 두지 않는다
      if(['CANCELLED','FREE_USED_UP'].includes(code))s.pending=null;
      if(code==='FREE_USED_UP')void refreshFree(member,{force:true});ping();return {ok:false,code};
    }
    if(ac.signal.aborted||!same(member)()){
      if(s.ac===ac)s.ac=null;
      s.busy=null;void api.finish(opened.ticket,false).catch(()=>{});
      if(!same(member)())return {ok:false,code:'AUTH_CHANGED'};
      s.pending=null;s.notice={code:'CANCELLED',counted:false};ping();return {ok:false,code:'CANCELLED'};
    }
    s.pending=null;
    if(opened.free){s.free={at:now(),value:{free:opened.free,ready:true,maxChars:MAX_FREE_CHARS}};s.freeSeq++;}
    s.busy={...s.busy,stage:'reading'};ping();
    const spec={id:randomUUID(),member,departmentId:DEPT.id,provider:'claude',kind:'read',feature:'bizplan',expectedPlanSha256:pending.sha256};
    // 서버는 이 표가 첫 답을 돌려준 때 무료 1번으로 센다(회사 서버 ee2a860f58). 그 뒤의 멈춤 · 끊김은 횟수를 쓴다. 화면이 멈추기 단추 옆에 알리도록 판에 싣는다
    let answered=false;
    // 차례가 서버와의 연결 끊김(NETWORK)이나 사라진 표(TICKET)로 실패했으면 그 까닭을 남긴다. 본체는 이를 공급자 실패 · 한도로만 알아서, 끝의 알림이 「연결이 끊겨」를 말하지 못했다(검수 C2)
    let cut=null;
    const turn=async(prompt,schema,options={})=>{
      if(options.provider&&options.provider!=='claude')throw fail('OFF');
      if(typeof options.allow==='function'&&!options.allow())throw fail('OFF');
      try{
        const r=await api.turn(opened.ticket,prompt,schema,{signal:ac.signal});
        if(!answered){answered=true;if(s.ac===ac&&s.busy){s.busy={...s.busy,answered:true};ping();}}
        try{options.onInit?.({model:r.model});}catch{}
        return r.value;
      }catch(e){if(!ac.signal.aborted&&(e.code==='NETWORK'||e.code==='TICKET'))cut=e.code;throw fail(ac.signal.aborted?'CANCELLED':TURN_CODE[e.code]||'PROVIDER');}
    };
    const hooks={signal:ac.signal,checkpoint:async()=>!ac.signal.aborted&&same(member)(),changed:ping,
      progress:p=>{if(s.ac===ac&&s.busy){s.busy={...s.busy,part:p.part,total:p.total,title:String(p.title||'')};ping();}}};
    // 5차 GA17: 회사 자료는 동의(또는 놓기) 때 읽고 지문을 확인한 스냅샷을 그대로 쓴다. 그 뒤 같은 경로의 파일이 바뀌어도 동의하지 않은 내용이 나가지 않는다
    const snaps=pending.dataSnapshots instanceof Map?pending.dataSnapshots:null;
    const readData=async(io2,p)=>{
      const snap=snaps?.get(p);
      if(!snap)return bizplan.readData(io2,p);
      if(!snap.ok)throw fail(snap.code);
      return snap.value;
    };
    const tools={store,io,turn,readData,asked:['claude'],providers:['claude'],gpuMemMb:async()=>null};
    void (async()=>{
      let ok=false,code=null;
      try{
        // 앞 목록을 run.json에 남긴 뒤 바꾼다. 이번 표가 읽은 기록을 남기지 못하고 끝나면 되돌린다. 그래야 지난 결과의 받기가 막히지 않는다.
        // 끝맺기 전에 로그아웃하거나 앱을 껐으면 다음 판 읽기가 되돌린다(다시 검수 P1, -c P2)
        await store.line(member,async()=>{
          let prev=null;try{prev=await store.readJson(path.join(dirOf(member),'list.json'));}catch{prev=null;}
          await store.writeJson(dirOf(member),'run.json',{id:spec.id,prev},always);
          await store.writeJson(dirOf(member),'list.json',pending.list,same(member));
        });
        await bizplan.run(spec,hooks,tools);
        const v=await bizplan.snapshot({store,member,dept:DEPT,io});
        ok=!!v.read&&['ok','partial'].includes(v.read.status)&&(v.scores?.judges||[]).some(j=>j.status==='ok');
        if(!ok)code=v.read?.status==='failed'?(v.read.reason||'READ_FAILED'):'JUDGES_FAILED';
      }catch(e){code=ac.signal.aborted?'CANCELLED':e.code||'READ_FAILED';}
      if(!ok&&cut&&code!=='CANCELLED')code=cut;
      await store.line(member,()=>settleRun(member)).catch(()=>{});
      // 실패로 닫아도 서버가 첫 답을 돌려준 뒤였으면 횟수를 쓴다(되돌림은 서버가 겪은 공급자 쪽 실패뿐). 쓴 것인지는 서버의 답(counted)을 따르고,
      // 닫기가 닿지 못했으면 첫 답을 받았는지로 짐작한다(받았으면 이미 세었다). 화면은 이 값으로 「썼습니다 · 남은 수」나 「그대로」를 고른다
      // 닫기가 떨어지면(회사 판 교체, 끊김) 표와 ok를 남겨 두었다가 서버가 돌아오면 다시 보낸다. 로그인이 바뀌었으면 다른 계정의 토큰으로 보내지 않고 남긴다
      let counted=answered;
      if(same(member)()){
        try{const r=await api.finish(opened.ticket,ok);counted=r.counted===true;if(r.free){s.free={at:now(),value:{free:r.free,ready:true,maxChars:MAX_FREE_CHARS}};s.freeSeq++;}}
        catch(e){if(e.code!=='TICKET')await keepLate(member,{ticket:opened.ticket,ok,at:now()});void refreshFree(member,{force:true});}
      }else await keepLate(member,{ticket:opened.ticket,ok,at:now()},{soon:true});
      if(s.ac===ac){s.ac=null;s.busy=null;s.notice=ok?null:{code,counted};s.noticeTicket=s.notice?{ticket:opened.ticket,notice:s.notice}:null;}
      ping();
    })();
    return {ok:true};
  }

  /* 끝맺지 못한 표(run.json) 정리: 이번 표가 읽은 기록을 남기지 못했으면 앞 목록으로 되돌리고 표를 지운다. store.line 안에서 부른다 */
  async function settleRun(member){
    const file=path.join(dirOf(member),'run.json');
    // 깨진 장부(BROKEN)만 지운다. 잠깐 읽지 못한 때는 되돌릴 앞 목록을 잃지 않게 다음 판 읽기로 미룬다(검수 F4)
    let run=null;try{run=await store.readJson(file);}catch(e){if(e.code!=='BROKEN')return;run={};}
    if(!run||typeof run.id!=='string'){if(run)await io.rm(file,{force:true});return;}
    if(run.prev&&!(await wroteRead(member,run.id)))await store.writeJson(dirOf(member),'list.json',run.prev,always);
    await io.rm(file,{force:true});
  }

  /* 늦은 닫기 장부(finish.json): 닫기가 서버에 닿지 못한 표와 ok. 앱을 다시 켜도 이 파일로 잇는다 */
  // 읽지 못하면 null(다음에 다시), 깨진 장부는 빈 장부다(검수 F4)
  async function readLate(member){
    try{const v=await store.readJson(path.join(dirOf(member),'finish.json'));return Array.isArray(v?.list)?v.list.filter(x=>x&&typeof x.ticket==='string'&&x.ticket&&x.ticket.length<=200&&typeof x.ok==='boolean'):[];}
    catch(e){return e.code==='BROKEN'?[]:null;}
  }
  async function keepLate(member,item,{soon=false}={}){
    const s=slot(member);
    // 로그인이 바뀌어 남긴 표는 서버 탓이 아니라 그 계정이 돌아오면 바로 보낸다(30초 기다림 없이)
    if(soon)s.lateAt=0;
    s.lateMem=[...(s.lateMem||[]).filter(x=>x.ticket!==item.ticket),item].slice(-KEEP_LATE);
    s.late=true;
    await store.line(member,()=>flushLateMem(member)).catch(()=>{});
  }
  /* 들고 있는 닫기(lateMem)를 장부에 합쳐 쓴다. 장부를 읽지 못하면 덮어쓰지 않고 다음에 다시 한다. store.line 안에서 부른다 */
  async function flushLateMem(member,{drop=null}={}){
    const s=slot(member),file=await readLate(member);
    if(!file)return false;
    const mem=s.lateMem||[],seen=new Set();
    const list=[...file,...mem].reverse().filter(x=>!seen.has(x.ticket)&&seen.add(x.ticket)).reverse().filter(x=>!drop||!drop.has(x.ticket)).slice(-KEEP_LATE);
    if(list.length)await store.writeJson(dirOf(member),'finish.json',{list},always);
    else await io.rm(path.join(dirOf(member),'finish.json'),{force:true});
    // 쓰는 사이 keepLate가 새로 넣은 표는 지우지 않는다. 이번에 장부에 합친 표(같은 객체)만 뺀다(카본 r2 A1)
    s.lateMem=(s.lateMem||[]).filter(x=>!mem.includes(x));s.late=list.length>0||s.lateMem.length>0;
    return true;
  }
  /* 남은 닫기를 차례로 다시 보낸다. 받은 counted와 남은 수로 그 표의 알림과 판을 맞춘다. 서버가 그 표를 모르면(TICKET) 버린다 */
  function sendLate(member,{force=false}={}){
    const s=slot(member);
    if(s.lateRun)return s.lateRun;
    if(s.late===false||!same(member)()||(!force&&now()-(s.lateAt||0)<LATE_RETRY))return Promise.resolve();
    s.lateAt=now();
    s.lateRun=(async()=>{
      const file=await readLate(member);
      if(!file)return;
      const mem=s.lateMem||[],list=[...file,...mem.filter(x=>!file.some(y=>y.ticket===x.ticket))];
      if(!list.length){s.late=false;return;}
      const sent=new Set();let changed=false;
      for(const x of list){
        if(!same(member)())break;
        // 한 달 넘게 못 보낸 표는 버린다. 맨 앞에 남아 뒤 표를 영영 막지 않게 한다(검수 F3, -b P3)
        if(!Number.isFinite(x.at)||now()-x.at>LATE_MAX_AGE){sent.add(x.ticket);continue;}
        try{
          const r=await api.finish(x.ticket,x.ok);sent.add(x.ticket);changed=true;
          if(r.free){s.free={at:now(),value:{free:r.free,ready:true,maxChars:MAX_FREE_CHARS}};s.freeSeq++;}
          if(s.noticeTicket?.ticket===x.ticket&&s.notice===s.noticeTicket.notice){s.notice={...s.notice,counted:r.counted===true};s.noticeTicket={ticket:x.ticket,notice:s.notice};}
        }catch(e){if(e.code==='TICKET'){sent.add(x.ticket);continue;}break;}
      }
      if(!sent.size&&!mem.length)return;
      // 보낸 표만 빼고 장부에 다시 쓴다. 장부를 읽지 못하면 아무것도 지우지 않는다(-b 검수 P2)
      await store.line(member,()=>flushLateMem(member,{drop:sent})).catch(()=>{});
      if(changed)ping();
    })().finally(()=>{s.lateRun=null;});
    return s.lateRun;
  }

  /* 이번 표(spec.id)가 읽은 기록을 남겼는지. 기록 이름은 <시각>-<spec.id>.json이다 */
  async function wroteRead(member,id){
    try{return (await io.readdir(path.join(dirOf(member),'reads'))).some(n=>n.endsWith('-'+id+'.json'));}catch{return false;}
  }

  /* 추천대로 고친 새 파일 받기: 고친 문장이 있는 메모 가운데 손님이 아직 고르지 않은 것을 모두 「고친 문장으로」 두고 새 파일로 저장한다.
     AI를 부르지 않는다. 원본은 그대로이고 새 파일은 원본 옆(쓸 수 없으면 실패)에 새 이름으로 선다 */
  async function save(a){
    const member=a.synk_user_id;
    const f={state:path.join(dirOf(member),'state.json')};
    const ctx={store,member,dept:DEPT,io,current:same(member),reveal};
    const done=await store.line(member,async()=>{
      const reads=path.join(dirOf(member),'reads');
      let names=[];try{names=(await io.readdir(reads)).filter(n=>/^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/.test(n)).sort();}catch{}
      let read=null;
      for(let i=names.length-1;i>=0&&!read;i--){try{const r=await store.readJson(path.join(reads,names[i]));if(r&&r.id===names[i].slice(0,-5))read=r;}catch{}}
      if(!read||!['ok','partial'].includes(read.status))return {ok:false,code:'NOT_FOUND'};
      if(read.plan&&bizplan.isReadOnly(read.plan))return {ok:false,code:'PLAN_READ_ONLY'};
      let state={};try{state=await store.readJson(f.state)||{};}catch{state={};}
      if(state.readId!==read.id)state={readId:read.id,choices:{},drafts:{},saved:null};
      state.choices??={};
      read.notes.forEach((n,i)=>{const key='n'+i;if(n.fix&&n.canReplace&&!state.choices[key])state.choices[key]={kind:'fix'};});
      state.saved=null;
      await store.writeJson(dirOf(member),'state.json',state,same(member));
      return {ok:true};
    });
    if(!done.ok)return done;
    const r=await bizplan.act({...ctx,action:'save',args:{}});
    ping();
    return r;
  }

  async function act(a,action,args={}){
    const member=a?.synk_user_id;
    if(!member)return {ok:false,code:'SIGN_IN_REQUIRED'};
    const s=slot(member),ctx={store,member,dept:DEPT,io,current:same(member),reveal};
    try{
      switch(action){
        case 'pick':{
          if(typeof pick!=='function')return {ok:false,code:'NOT_AVAILABLE'};
          const picked=await pick({multi:true,filters:[{name:'사업계획서와 회사 자료',extensions:['docx','md','txt','csv','xlsx','hwp','hwpx','pdf','doc']}]});
          if(!Array.isArray(picked)||!picked.length)return {ok:false,code:'CANCELLED'};
          if(!same(member)())return {ok:false,code:'AUTH_CHANGED'};
          return place(a,picked);
        }
        case 'drop':return place(a,Array.isArray(args?.paths)?args.paths:[]);
        case 'consent':{
          if(!s.pending)return {ok:false,code:'PLAN_MISSING'};
          const signature=s.pending.dataSignature;
          // 화면에 띄워 둔 목록의 지문과 지금 기다리는 목록의 지문이 달라야 할 까닭이 없다. 그사이 다른 놓기로 목록이 바뀌었으면
          // 사람이 보지 못한 목록에 동의를 남기지 않고, 방이 새 목록을 다시 보이게 한다(2차 검수 GB1)
          if(args?.dataSignature!==shownSignature(s.pending))return {ok:false,code:'STALE_CONSENT'};
          // 동의를 남기기 전에 기다리는 목록을 붙잡아 두고 디스크의 실제 파일을 다시 읽는다. 동의 창을 띄운 뒤 같은 경로의 회사 자료 내용이 바뀌었으면
          // 사람이 보지 못한 내용에 동의를 남기지 않고 새 지문으로 목록을 다시 보이며(3차 검수 GB1), 계획서 본문이 바뀌었으면 PLAN_CHANGED로 멈춘다(GD1)
          // 장부 다시 읽기 → 지문 확인 → consent.json 쓰기 → 디스크 최종 재확인을 계정 대기열 한 줄에서 끝낸다(r4 GA18).
          // 겹친 다른 동의는 이 줄이 끝난 뒤에야 돌고, 기다리는 목록은 제자리에서 고치지 않고 새 객체로 바꿔 끼운다(붙잡아 둔 쪽이 바뀐 줄 알게)
          const lockedPending=s.pending;
          // 그만두기(cancel)가 이 누름을 알아본다. off는 그만두셨다, wrote는 동의를 적었다, before는 이 창에서 처음 누르시기 전에 있던 동의다
          const asked=s.asked||={off:false,wrote:false,before:undefined},gone=()=>({ok:false,code:asked.off?'CANCELLED':'STALE_CONSENT'});
          const readLive=()=>Promise.all([
            readItems((lockedPending.list?.data||[]).map(d=>d.path)),
            lockedPending.list?.plan?.path?bizplan.readPlan(io,lockedPending.list.plan.path).then(p=>p?.sha256||null,()=>null):Promise.resolve(lockedPending.sha256)])
            .then(([r,plan])=>[r.items,plan,r.snaps]);
          const planGone=()=>{s.placement=null;s.pending=null;s.notice={code:'PLAN_CHANGED',names:[lockedPending.plan?.name].filter(Boolean)};ping();return {ok:false,code:'PLAN_CHANGED'};};
          const out=await store.line(member,async()=>{
            if(s.pending!==lockedPending||!same(member)())return gone();
            const [live,planNow,liveSnaps]=await readLive();
            if(asked.before===undefined)asked.before=await readConsent(member);
            if(s.pending!==lockedPending||!same(member)())return gone();
            if(planNow!==lockedPending.sha256)return planGone();
            const liveSignature=dataSignature(live);
            if(liveSignature!==signature){
              s.pending=Object.freeze({...lockedPending,data:live,dataSnapshots:liveSnaps,dataSignature:liveSignature});ping();
              return {ok:false,code:'STALE_CONSENT'};
            }
            // 쓰기 직전에 확정한 스냅샷(이름 · 크기 · 내용 해시)이다. 이것으로 심사를 시작한다
            let confirmed=Object.freeze({...lockedPending,data:live,dataSnapshots:liveSnaps,dataSignature:signature});
            // 이 PC에 적지 못했으면(자리가 없다, 쓸 수 없다) 시작하지 않고 그 까닭을 말한다
            try{await store.writeJson(dirOf(member),'consent.json',{at:now(),dataSignature:signature},same(member));}
            catch(e){return {ok:false,code:e.code==='AUTH_CHANGED'?e.code:'CONSENT_SAVE'};}
            asked.wrote=true;s.withdrawn=false;
            // 동의를 쓰는 사이 다른 놓기 · 취소가 기다리는 목록을 바꿨으면 그 새 목록으로 심사를 시작하지 않는다(3차 검수 GB2 · CB1)
            if(s.pending!==lockedPending||s.pending.dataSignature!==signature)return gone();
            // 쓰는 사이 디스크의 회사 자료 · 계획서가 바뀌었으면 동의한 것과 다른 내용이 나간다. 멈추고 새 목록으로 다시 묻는다(r4 GA19)
            const [after,planAfter,afterSnaps]=await readLive();
            if(s.pending!==lockedPending||!same(member)())return gone();
            if(planAfter!==lockedPending.sha256)return planGone();
            const afterSignature=dataSignature(after);
            if(afterSignature!==signature){
              s.pending=Object.freeze({...lockedPending,data:after,dataSnapshots:afterSnaps,dataSignature:afterSignature});ping();
              return {ok:false,code:'CONSENT_CHANGED'};
            }
            // 5차 GA17: 마지막으로 읽어 지문이 같음을 확인한 바이트(글)를 심사에 넘긴다. 시작하지 못하면 이 목록은 동의 창에 남아 까닭을 말한다(agreed)
            confirmed=Object.freeze({...confirmed,dataSnapshots:afterSnaps,agreed:true});
            s.pending=confirmed;
            return {ok:true,confirmed};
          });
          if(!out.ok)return out;
          return asked.off?gone():start(a,out.confirmed);
        }
        // 그만두기는 동의 창에만 있다. 동의를 누른 바로 뒤에 눌려도(원본을 다시 읽는 중, 막 시작한 심사) 보내지 않고, 방금 적은 동의를 거둔다(2026-12-26)
        case 'cancel':{
          const asked=s.asked;
          if(asked){
            asked.off=true;
            s.undo=store.line(member,()=>!asked.wrote?null:asked.before?store.writeJson(dirOf(member),'consent.json',asked.before,same(member)):io.rm(path.join(dirOf(member),'consent.json'),{force:true})).catch(()=>{s.withdrawn=true;}).then(ping);
          }
          s.asked=null;s.placement=null;s.pending=null;s.notice=null;s.ac?.abort();ping();return {ok:true};
        }
        case 'dismiss':s.notice=null;ping();return {ok:true};
        case 'stop':{if(!s.ac)return {ok:false,code:'NOT_FOUND'};s.ac.abort();ping();return {ok:true};}
        case 'revoke':
          await store.line(member,()=>io.rm(path.join(dirOf(member),'consent.json'),{force:true}));
          ping();return {ok:true};
        case 'save':return save(a);
        case 'choose':{
          if(!['keep','undo','fix'].includes(args?.kind)||typeof args?.key!=='string')return {ok:false,code:'VALUE'};
          const r=await bizplan.act({...ctx,action:'choose',args:{key:args.key,kind:args.kind}});ping();return r;
        }
        case 'reveal':return bizplan.act({...ctx,action:'reveal',args:{}});
        case 'open':{
          const st=await store.readJson(path.join(dirOf(member),'state.json')).catch(()=>null);
          if(!st?.saved?.path)return {ok:false,code:'NOT_FOUND'};
          if(typeof openPath!=='function')return {ok:false,code:'NOT_AVAILABLE'};
          const err=await openPath(st.saved.path);
          return err?{ok:false,code:'OPEN'}:{ok:true};
        }
        case 'rescore':{
          // 고친 판으로 다시 심사받기: 받은 새 파일을 같은 길로 한 번 더 보낸다(무료 1번을 쓴다)
          const st=await store.readJson(path.join(dirOf(member),'state.json')).catch(()=>null);
          if(!st?.saved?.path)return {ok:false,code:'NOT_FOUND'};
          const list=await store.readJson(path.join(dirOf(member),'list.json')).catch(()=>null);
          return place(a,[st.saved.path,...(Array.isArray(list?.data)?list.data.map(d=>d.path):[])]);
        }
        case 'refresh':await refreshFree(member,{force:true});return {ok:true};
        default:return {ok:false,code:'VALUE'};
      }
    }catch(e){return {ok:false,code:e.code||'STORAGE'};}
  }
  /* 로그인이 바뀌면 그 계정의 심사를 멈춘다 */
  function accountChanged(login){
    for(const [member,s] of live)if(login?.synk_user_id!==member){s.ac?.abort();s.placement=null;s.pending=null;s.asked=null;}
    // 새로 들어온 계정의 옛 조회 실패(로그인 풀림 따위)는 버리고 다시 묻는다(검수 C3)
    const back=login?.synk_user_id?live.get(login.synk_user_id):null;
    if(back?.free?.value?.error)back.free=null;
  }
  // isBusy는 심사가 도는 동안 앱을 저절로 끄지 않게 본체가 묻는다(main.cjs officeAtWork)
  return {snapshot,act,accountChanged,classify,isBusy:()=>[...live.values()].some(s=>!!s.busy),dispose:()=>{for(const s of live.values())s.ac?.abort();}};
}
module.exports={createSolioBizplan,classify,dataSignature,consentCovers,DEPT,MAX_FREE_CHARS};
