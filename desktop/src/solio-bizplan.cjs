'use strict';
/*
 * 솔리오 「사업계획서 원클릭」(시안 가 한 장, 결정 12-01 「첫 화면 가 · 사업계획서 원클릭 가 · 무료 심사 3번」).
 * 개발판이 아니어도 돈다. 첫 심사는 솔리오 자체 키로 열고, 계획서는 이 PC → SYNK 서버 → Claude를 만든 회사(Anthropic)로 간다.
 * - 놓기(파일 고르기 · 끌어 놓기) → 처음 한 번 동의 → 심사(서버) → 결과 한 장 → 추천대로 고친 새 파일 받기(AI를 다시 부르지 않음, 원본은 그대로)
 * - 읽기 · 심사 · 저장은 기획부 사업계획서 본체(office-feature-bizplan.cjs)를 그대로 쓴다. 차례(tools.turn)만 회사 서버로 간다.
 *   다른 회사 심사위원(Sol)은 이 길에서 앉지 않는다(차례를 부를 회사가 Claude 하나다).
 * - 파일을 PC에서 먼저 확인한다. 읽을 수 없거나 5만 자를 넘으면 심사를 열기 전에 사유를 돌려준다.
 * - 저장: userData/Solio/Office/<계정>/features/bizplan/oneclick/ (list.json · reads · scores · state.json은 본체 꼴) + consent.json(동의한 때)
 */
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createFeatureStore}=require('./office-features.cjs');
const bizplan=require('./office-feature-bizplan.cjs');
const {createBizplanServer}=require('./solio-bizplan-server.cjs');

const DEPT=Object.freeze({id:'oneclick',folder:null,name:'사업계획서'});
const DATA_EXT=new Set(['.txt','.md','.csv','.docx','.xlsx']);
const LOCKED_EXT=new Set(['.doc','.docm']);
const MAX_FREE_CHARS=50000,MAX_DROP=20,FREE_TTL=60_000;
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

function createSolioBizplan({userData,getAccessToken,fetcher,pick=null,reveal=null,openPath=null,changed=()=>{},current=()=>null,io=fs,server=null,now=()=>Date.now()}={}){
  const store=createFeatureStore(path.join(userData,'Solio'),io);
  const api=server||createBizplanServer({getAccessToken,fetcher});
  const live=new Map();   // 계정 → {busy, pending, notice, free:{at,value}, ac}
  const slot=member=>{if(!live.has(member))live.set(member,{busy:null,pending:null,notice:null,free:null,freeLoading:null,freeSeq:0,ac:null});return live.get(member);};
  const dirOf=member=>store.dir(member,'bizplan',DEPT.id);
  const same=member=>()=>current()?.synk_user_id===member;
  const ping=()=>{try{changed();}catch{}};

  async function readConsent(member){
    try{const v=await store.readJson(path.join(dirOf(member),'consent.json'));return v&&Number.isFinite(v.at)?{at:v.at}:null;}catch{return null;}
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
    let view=null;
    try{view=await bizplan.snapshot({store,member,dept:DEPT,io});}catch(e){return {ok:false,code:e.code||'STORAGE'};}
    const free=s.free?.value&&!s.free.value.error?s.free.value:null;
    return {ok:true,consent:await readConsent(member),free:free?.free||null,ready:free?free.ready:null,freeError:s.free?.value?.error||null,maxChars:MAX_FREE_CHARS,
      busy:s.busy?{...s.busy}:null,pending:s.pending?{plan:s.pending.plan,data:s.pending.data}:null,notice:s.notice,saved:await savedInfo(member),view};
  }

  /* 놓은 파일을 목록에 올린다. 동의가 있으면 바로 심사하고, 없으면 동의를 기다린다 */
  async function place(a,paths){
    const member=a.synk_user_id,s=slot(member);
    if(s.busy)return {ok:false,code:'BUSY'};
    const placement=Symbol();
    s.placement=placement;
    s.pending=null;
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
      const code=local?(e.code==='PLAN_TOO_LONG'?'FREE_TOO_LONG':e.code||'PLAN_READ'):
        ['PLAN_FORMAT','PLAN_LOCKED'].includes(e.code)?e.code:'PLAN_READ';
      s.notice={code,names:[path.basename(c.plan)]};ping();return {ok:false,code};
    }
    if(!active())return {ok:false,code:'CANCELLED'};
    const chars=planChars(plan);
    if(!plan.paragraphs.some(p=>String(p.text||'').trim())){s.notice={code:'PLAN_EMPTY',names:[path.basename(c.plan)]};ping();return {ok:false,code:'PLAN_EMPTY'};}
    if(chars>MAX_FREE_CHARS){s.notice={code:'FREE_TOO_LONG',names:[path.basename(c.plan)],chars};ping();return {ok:false,code:'FREE_TOO_LONG'};}
    const data=c.data.slice(0,bizplan.LIMIT.dataFiles);
    const outline=plan.paragraphs.filter(x=>x.level!=null&&!x.toc&&String(x.text||'').trim()).slice(0,12).map(x=>x.text.trim().slice(0,80));
    const list={plan:{path:c.plan,outline},data:data.map(p=>({path:p})),criteria:{mode:'default',text:''},settings:{others:false}};
    // 목록(list.json)은 서버가 표를 연 뒤에 쓴다. 놓기만 하고 심사가 시작되지 못하면(무료 다 씀, 동의 그만두기, 끊김, 멈춤)
    // 지난 결과와 목록이 어긋나 「추천대로 고친 새 파일 받기」가 막히기 때문이다(검수 F2)
    const pending={list,sha256:plan.sha256,plan:{name:path.basename(c.plan),size:plan.stat.size,chars,canSaveCopy:!bizplan.isReadOnly(plan)},data:await Promise.all(data.map(async p=>({name:path.basename(p),size:await stats(p)}))),
      skipped:[...c.locked,...c.other].map(p=>path.basename(p)).slice(0,4)};
    if(!active())return {ok:false,code:'CANCELLED'};
    s.pending=pending;
    s.notice=null;
    const consent=await readConsent(member);
    if(!active())return {ok:false,code:'CANCELLED'};
    if(consent)return start(a);
    ping();
    return {ok:true,ask:'consent'};
  }

  /* 심사 시작. 서버가 표를 열어야 돈다(무료가 남았는지, 5만 자 안인지 서버가 다시 본다) */
  async function start(a){
    const member=a.synk_user_id,s=slot(member);
    if(s.busy)return {ok:false,code:'BUSY'};
    const pending=s.pending;
    if(!pending)return {ok:false,code:'PLAN_MISSING'};
    // 멈추기는 표를 여는 동안에도 듣는다. 화면은 심사 중 장면(멈추기 단추)을 바로 보이므로, 표를 연 뒤에야 멈출 수 있으면 누른 멈춤이 버려지고 심사가 돈다(검수 C1)
    const ac=new AbortController();s.ac=ac;
    s.busy={at:now(),stage:'open',part:0,total:0,title:'',plan:pending.plan,data:pending.data};s.notice=null;ping();
    let opened;
    try{opened=await api.start(pending.plan.chars,{signal:ac.signal});}
    catch(e){
      if(s.ac===ac)s.ac=null;
      s.busy=null;
      const code=ac.signal.aborted?'CANCELLED':e.code||'NETWORK';
      // 표를 열기 전에 멈췄으면 서버는 아직 답을 돌려주지 않았다. 무료 심사는 그대로다
      s.notice=code==='CANCELLED'?{code,counted:false}:{code};
      if(code==='FREE_USED_UP')void refreshFree(member,{force:true});ping();return {ok:false,code};
    }
    if(ac.signal.aborted||!same(member)()){
      if(s.ac===ac)s.ac=null;
      s.busy=null;void api.finish(opened.ticket,false).catch(()=>{});
      if(!same(member)())return {ok:false,code:'AUTH_CHANGED'};
      s.notice={code:'CANCELLED',counted:false};ping();return {ok:false,code:'CANCELLED'};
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
    const tools={store,io,turn,asked:['claude'],providers:['claude'],gpuMemMb:async()=>null};
    void (async()=>{
      let ok=false,code=null,prevList;
      try{
        // 앞 목록을 들고 있다가, 이번 표가 읽은 기록을 남기지 못하고 끝나면 되돌린다. 그래야 지난 결과의 받기가 막히지 않는다(다시 검수 P1)
        try{prevList=await store.readJson(path.join(dirOf(member),'list.json'));}catch{prevList=null;}
        await store.line(member,()=>store.writeJson(dirOf(member),'list.json',pending.list,same(member)));
        await bizplan.run(spec,hooks,tools);
        const v=await bizplan.snapshot({store,member,dept:DEPT,io});
        ok=!!v.read&&['ok','partial'].includes(v.read.status)&&(v.scores?.judges||[]).some(j=>j.status==='ok');
        if(!ok)code=v.read?.status==='failed'?(v.read.reason||'READ_FAILED'):'JUDGES_FAILED';
      }catch(e){code=ac.signal.aborted?'CANCELLED':e.code||'READ_FAILED';}
      if(!ok&&cut&&code!=='CANCELLED')code=cut;
      if(!ok&&prevList&&!(await wroteRead(member,spec.id)))await store.line(member,()=>store.writeJson(dirOf(member),'list.json',prevList,same(member))).catch(()=>{});
      // 실패로 닫아도 서버가 첫 답을 돌려준 뒤였으면 횟수를 쓴다(되돌림은 서버가 겪은 공급자 쪽 실패뿐). 쓴 것인지는 서버의 답(counted)을 따르고,
      // 닫기가 닿지 못했으면 첫 답을 받았는지로 짐작한다(받았으면 이미 세었다). 화면은 이 값으로 「썼습니다 · 남은 수」나 「그대로」를 고른다
      let counted=answered;
      try{const r=await api.finish(opened.ticket,ok);counted=r.counted===true;if(r.free){s.free={at:now(),value:{free:r.free,ready:true,maxChars:MAX_FREE_CHARS}};s.freeSeq++;}}catch{void refreshFree(member,{force:true});}
      if(s.ac===ac){s.ac=null;s.busy=null;s.notice=ok?null:{code,counted};}
      ping();
    })();
    return {ok:true};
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
          await store.line(member,()=>store.writeJson(dirOf(member),'consent.json',{at:now()},same(member)));
          return start(a);
        }
        case 'cancel':s.placement=null;s.pending=null;s.notice=null;ping();return {ok:true};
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
    for(const [member,s] of live)if(login?.synk_user_id!==member){s.ac?.abort();s.placement=null;s.pending=null;}
    // 새로 들어온 계정의 옛 조회 실패(로그인 풀림 따위)는 버리고 다시 묻는다(검수 C3)
    const back=login?.synk_user_id?live.get(login.synk_user_id):null;
    if(back?.free?.value?.error)back.free=null;
  }
  return {snapshot,act,accountChanged,classify,dispose:()=>{for(const s of live.values())s.ac?.abort();}};
}
module.exports={createSolioBizplan,classify,DEPT,MAX_FREE_CHARS};
