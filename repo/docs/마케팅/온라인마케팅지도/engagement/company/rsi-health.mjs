// 시스템 건강(2026-12-02) — PC의 무인 자기 개선(RSI) 계기판을 관리자에게 보이고, 재설계 제안에 사람의 판단(승인 · 보류 · 안 함)을 받는다.
// 계약은 RSI-HEALTH.md. PC 동기화 도구(tools/크레딧작업/자기개선동기.js)가 최신 판 하나를 통째로 올리고(snapshot), 서버는 최신 판만 둔다.
// 서버에 쌓이는 것은 사람의 판단뿐이다. 판과 판단은 documents 표의 두 종류, 업로드 토큰은 tokens 표의 한 목적이라 스키마가 바뀌지 않는다.
// 자격은 둘로 나뉜다. 판 올리기는 관리자가 화면에서 발급한 업로드 전용 토큰(Bearer)만 받고, 보기 · 판단 · 토큰 관리는 사람의 로그인 세션만 받는다.
// 업로드 토큰은 평문을 저장하지 않고 SHA-256만 둔다. 활성 토큰은 하나이고, 새로 발급하면 앞 토큰은 바로 못 쓴다.
// PC 절대 경로 · 이메일 · 토큰처럼 보이는 글은 판 어디에도 받지 않는다(PC가 먼저 가리고, 서버는 남은 것을 거절한다).
import {createHash,randomBytes} from 'node:crypto';

export const RSI_KINDS=Object.freeze({snapshot:'rsiHealth',decision:'rsiHealthDecisions'});
export const RSI_STATUSES=Object.freeze(['승인','보류','안 함']);
export const RSI_STATES=Object.freeze(['정상','주의','멈춤','꺼둠']);
export const RSI_SOURCES=Object.freeze(['계기판','실행']);
export const RSI_LIMITS=Object.freeze({bytes:512*1024,decisionBytes:4000,trend:30,candidates:12,proposals:30,runs:30,lessons:20,files:5,
  id:64,area:20,title:160,text:300,path:200,state:20,reason:300,note:300,count:1000000,decisions:2000,
  futureSkewMs:5*60000});
// 업로드 전용 토큰: tokens 표의 목적 이름, 수명(분), 받는 꼴(공백 · 제어 문자 없는 ASCII 32~200자). 발급하는 토큰은 32바이트 base64url(43자)이다.
export const RSI_UPLOAD_TOKEN_PURPOSE='rsi-health-upload';
export const RSI_UPLOAD_TOKEN_MINUTES=365*24*60;
export const RSI_UPLOAD_TOKEN_SHAPE=/^[!-~]{32,200}$/;
const UPLOAD_SCOPE='rsi-health:snapshot';
const SNAPSHOT_KEYS=['version','generatedAt','status','pauseReason','latestDate','metrics','trend','candidates','proposals','runs','lessons'];
const METRIC_KEYS={finish:['bloatedDocs','staleSpots'],quality:['firstPassRate','slipAfterBlock'],picks:['hitRate','collectIssues'],speed:['gateMisses','reviewChains']};
const PERCENT_KEYS=new Set(['firstPassRate','hitRate']);
const TREND_KEYS=['date','staleSpots','bloatedDocs','firstPassRate','hitRate'];
const CANDIDATE_KEYS=['path','expired','stale','broken','duplicate'];
const PROPOSAL_KEYS=['id','area','title','gain','evidence','question','source','seenAt'];
const RUN_KEYS=['id','date','state','files','commit','summary','lesson'];
const LESSON_KEYS=['date','files','reason','commit'];
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// 제안 id는 공식 해시(16자리) 또는 실행 기록이 붙인 이름(영문 · 숫자 · 콜론 · 밑줄 · 붙임표 4~64자)이다. 마침표는 받지 않는다.
// 실행 id는 자기개선.js가 짓는 꼴(YYYYMMDDHHmm-6자리 16진수) 하나다.
export const RSI_PROPOSAL_ID=/^(?:[0-9a-f]{16}|[A-Za-z0-9:_-]{4,64})$/;
export const RSI_RUN_ID=/^\d{12}-[0-9a-f]{6}$/;
const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);
const COMMIT=/^[0-9a-f]{8}$/;
// PC 절대 경로(드라이브 글자 · UNC · 홈 폴더 · 환경 변수 꼴). https:// 같은 주소의 「s:/」는 앞 글자가 영문이라 걸리지 않는다.
export const RSI_PC_PATH=/(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]|\\\\[A-Za-z0-9.$_-]+\\|(?:^|[\s"'(=])\/(?:Users|home|root)\/|(?:^|\s)~[\\/]|%(?:LOCALAPPDATA|APPDATA|USERPROFILE|HOMEPATH|TEMP)%|\bAppData[\\/]/i;
// 이메일 · API 키 · 토큰처럼 보이는 글. 이메일은 끝 마디가 영문 두 글자 이상일 때만 본다(eslint@9.15.0 같은 꾸러미@판 표기는 이메일이 아니다).
// 이메일의 사용자 이름은 한글 같은 유니코드 글자와 숫자도 받는다(홍길동@example.com). 인증 머리말의 Bearer 토큰도 본다(공백 · 따옴표 · 괄호 앞까지, !#$%@가 섞여도).
export const RSI_SECRET=/[\p{L}\p{N}._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b|\bBearer\s+[^\s"'<>()[\]{}]{8,}|\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAIza[0-9A-Za-z_-]{30,}|\b(?:password|passwd|secret|token)\s*[:=]|비밀번호\s*[:=]/iu;
const SNAPSHOT_ID='snapshot';

export const rsiHealthError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw rsiHealthError(`시스템 건강의 ${field} 값을 확인해 주세요.`,400,'SYNK_RSI_HEALTH_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function exactKeys(value,keys,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
// 짝 없는 대리 문자 · 제어 문자 · PC 절대 경로 · 비밀값처럼 보이는 글은 받지 않는다.
function text(value,max,field,{lines=false,required=false}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!value.isWellFormed()||!lines&&/[\r\n]/.test(value))invalid(field);
  if(RSI_PC_PATH.test(value)||RSI_SECRET.test(value))invalid(field);
  const trimmed=value.trim();
  if(required&&!trimmed)invalid(field);
  return trimmed;
}
// 저장소 안의 상대 경로만 받는다(앞 빗금 · 역빗금 · 콜론 · 「..」 마디 없음).
function repoPath(value,field){
  const value2=text(value,RSI_LIMITS.path,field,{required:true});
  if(!/^[^/\\:][^\\:]*$/.test(value2)||value2.split('/').some(part=>part==='..'||part==='.'||part===''))invalid(field);
  return value2;
}
const realDay=value=>{const ms=Date.parse(value+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;};
function day(value,field){if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value)||!realDay(value))invalid(field);return value;}
function isoTime(value,field){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)||!Number.isFinite(Date.parse(value))||!realDay(value.slice(0,10)))invalid(field);
  return Date.parse(value);
}
function count(value,field,{percent=false}={}){
  if(value===null)return null;
  if(!Number.isSafeInteger(value)||value<0||value>(percent?100:RSI_LIMITS.count))invalid(field);
  return value;
}
// id는 꼴만이 아니라 비밀값 · PC 경로 꼴도 본다(sk-ant-… 같은 키가 id 칸으로 새지 않게).
function idOf(value,field,pattern=RSI_PROPOSAL_ID){
  if(typeof value!=='string'||!pattern.test(value)||FORBIDDEN_KEYS.has(value)||RSI_SECRET.test(value)||RSI_PC_PATH.test(value))invalid(field);
  return value;
}
function commitOf(value,field){if(value==='')return '';if(typeof value!=='string'||!COMMIT.test(value))invalid(field);return value;}
function list(value,max,field){if(!Array.isArray(value)||value.length>max)invalid(field);return value;}
function files(value,field){return list(value,RSI_LIMITS.files,field).map((item,i)=>repoPath(item,`${field}[${i}]`));}

function metrics(raw){
  exactKeys(raw,Object.keys(METRIC_KEYS),'metrics');
  return Object.fromEntries(Object.entries(METRIC_KEYS).map(([group,keys])=>{
    exactKeys(raw[group],keys,`metrics.${group}`);
    return [group,Object.fromEntries(keys.map(key=>[key,count(raw[group][key],`metrics.${group}.${key}`,{percent:PERCENT_KEYS.has(key)})]))];
  }));
}
function trend(raw){
  const seen=new Set();
  const rows=list(raw,RSI_LIMITS.trend,'trend').map((item,i)=>{
    const field=`trend[${i}]`;exactKeys(item,TREND_KEYS,field);
    const date=day(item.date,field+'.date');
    if(seen.has(date))invalid(field+'.date');seen.add(date);
    return {date,...Object.fromEntries(TREND_KEYS.slice(1).map(key=>[key,count(item[key],`${field}.${key}`,{percent:PERCENT_KEYS.has(key)})]))};
  });
  return rows.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
function candidates(raw){
  const seen=new Set();
  return list(raw,RSI_LIMITS.candidates,'candidates').map((item,i)=>{
    const field=`candidates[${i}]`;exactKeys(item,CANDIDATE_KEYS,field);
    const path=repoPath(item.path,field+'.path');
    if(seen.has(path))invalid(field+'.path');seen.add(path);
    return {path,...Object.fromEntries(CANDIDATE_KEYS.slice(1).map(key=>[key,count(item[key],`${field}.${key}`)??0]))};
  });
}
function proposals(raw){
  const seen=new Set();
  return list(raw,RSI_LIMITS.proposals,'proposals').map((item,i)=>{
    const field=`proposals[${i}]`;exactKeys(item,PROPOSAL_KEYS,field);
    const id=idOf(item.id,field+'.id');
    if(seen.has(id))invalid(field+'.id');seen.add(id);
    if(!RSI_SOURCES.includes(item.source))invalid(field+'.source');
    return {id,area:text(item.area,RSI_LIMITS.area,field+'.area'),title:text(item.title,RSI_LIMITS.title,field+'.title',{required:true}),
      gain:text(item.gain,RSI_LIMITS.text,field+'.gain'),evidence:text(item.evidence,RSI_LIMITS.text,field+'.evidence'),
      question:text(item.question,RSI_LIMITS.text,field+'.question'),source:item.source,seenAt:day(item.seenAt,field+'.seenAt')};
  });
}
function runs(raw){
  const seen=new Set();
  return list(raw,RSI_LIMITS.runs,'runs').map((item,i)=>{
    const field=`runs[${i}]`;exactKeys(item,RUN_KEYS,field);
    const id=idOf(item.id,field+'.id',RSI_RUN_ID);
    if(seen.has(id))invalid(field+'.id');seen.add(id);
    return {id,date:day(item.date,field+'.date'),state:text(item.state,RSI_LIMITS.state,field+'.state',{required:true}),files:files(item.files,field+'.files'),
      commit:commitOf(item.commit,field+'.commit'),summary:text(item.summary,RSI_LIMITS.text,field+'.summary'),lesson:text(item.lesson,RSI_LIMITS.text,field+'.lesson')};
  });
}
function lessons(raw){
  return list(raw,RSI_LIMITS.lessons,'lessons').map((item,i)=>{
    const field=`lessons[${i}]`;exactKeys(item,LESSON_KEYS,field);
    return {date:day(item.date,field+'.date'),files:files(item.files,field+'.files'),reason:text(item.reason,RSI_LIMITS.reason,field+'.reason'),commit:commitOf(item.commit,field+'.commit')};
  });
}

// 올라온 판 하나를 검사해 저장할 꼴로 돌려준다. PC 도구가 보내기 전에 같은 검사를 돌린다(자기개선동기.js).
export function rsiHealthSnapshotInput(input){
  exactKeys(input,SNAPSHOT_KEYS,'body');
  if(input.version!==1)invalid('version');
  const generated=isoTime(input.generatedAt,'generatedAt');
  if(!RSI_STATES.includes(input.status))invalid('status');
  return {generated,body:{
    status:input.status,pauseReason:text(input.pauseReason,RSI_LIMITS.reason,'pauseReason'),
    latestDate:input.latestDate===null?null:day(input.latestDate,'latestDate'),
    metrics:metrics(input.metrics),trend:trend(input.trend),candidates:candidates(input.candidates),
    proposals:proposals(input.proposals),runs:runs(input.runs),lessons:lessons(input.lessons),
  }};
}

const canonical=value=>JSON.stringify(value,(_,entry)=>plain(entry)?Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])):entry);
const hashBody=body=>createHash('sha256').update(canonical(body)).digest('hex');
// 판단 문서의 열쇠: 제안 id의 해시 40자.
export const rsiDecisionKey=id=>createHash('sha256').update(String(id)).digest('hex').slice(0,40);

const tokenHash=value=>createHash('sha256').update(value,'utf8').digest('hex');
const uploadTokenRefused=()=>rsiHealthError('시스템 건강 업로드 토큰을 확인해 주세요. 워크스페이스 「시스템 건강」에서 새 토큰을 발급해 PC에 저장해 주세요.',401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN');

export function createRsiHealthService({store,clock=()=>Date.now()}){
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw rsiHealthError('서버 시각을 읽지 못했어요.',500,'SYNK_RSI_HEALTH_CLOCK');return ms;};
  const iso=ms=>new Date(ms).toISOString();
  function admin(user){
    if(!user)throw rsiHealthError('먼저 로그인해 주세요.',401,'SYNK_RSI_HEALTH_LOGIN');
    if(user.role!=='admin')throw rsiHealthError('관리자만 볼 수 있어요.',403,'SYNK_RSI_HEALTH_ADMIN');
  }
  // 업로드 토큰을 발급한 관리자가 아직 켜진 관리자인가. 끄거나 관리자가 아니게 바꾸면 그 토큰은 바로 못 쓴다.
  const ownerOf=row=>{const owner=row?.userId?store.get('users',row.userId):null;return owner?.active&&owner.role==='admin'?owner:null;};
  // 지금 쓸 수 있는 업로드 토큰 행(평문은 없다). 발급이 하나만 남기므로 많아야 한 줄이고, 가장 늦게 끝나는 줄을 본다.
  const activeUploadRow=()=>store.db.prepare('SELECT hash,userId,body,expiresAt FROM tokens WHERE purpose=? AND expiresAt>? ORDER BY expiresAt DESC LIMIT 1').get(RSI_UPLOAD_TOKEN_PURPOSE,iso(nowMs()));
  function uploadTokenView(){
    const row=activeUploadRow();
    if(!row||!ownerOf(row))return {configured:false,issuedAt:null,expiresAt:null};
    let body={};try{body=JSON.parse(row.body)||{};}catch{body={};}
    return {configured:true,issuedAt:typeof body.issuedAt==='string'?body.issuedAt:null,expiresAt:row.expiresAt};
  }
  const removeUploadTokens=()=>store.db.prepare('DELETE FROM tokens WHERE purpose=?').run(RSI_UPLOAD_TOKEN_PURPOSE);
  const current=()=>{const value=store.get(RSI_KINDS.snapshot,SNAPSHOT_ID);return value?.version===1?value:null;};
  // 판단으로 읽는 것은 지금 상태 값이 있는 문서뿐이다
  const decisionsAll=()=>store.all(RSI_KINDS.decision).filter(item=>typeof item?.id==='string'&&RSI_STATUSES.includes(item.status));
  // noteUpdatedAt은 메모를 마지막으로 고친 때다. 이 칸이 생기기 전의 문서는 판단한 때를 그대로 쓴다.
  const noteAtOf=item=>item.noteUpdatedAt||item.decidedAt;
  const decisionView=item=>item?{status:item.status,note:item.note||'',decidedAt:item.decidedAt,noteUpdatedAt:noteAtOf(item)}:null;

  // 사람 관리자 세션만 부른다(경로가 Bearer 요청을 막는다). 업로드 토큰은 있는지와 발급 · 만료 때만 싣고 평문과 해시는 싣지 않는다.
  function view(user){
    admin(user);
    const board=current(),all=decisionsAll(),byId=new Map(all.map(item=>[item.id,item]));
    const proposals=(board?.proposals||[]).map(item=>({...item,decision:decisionView(byId.get(item.id))}));
    return {ready:Boolean(board),generatedAt:board?.generatedAt||null,receivedAt:board?.receivedAt||null,
      status:board?.status||null,pauseReason:board?.pauseReason||'',latestDate:board?.latestDate||null,metrics:board?.metrics||null,
      trend:board?.trend||[],candidates:board?.candidates||[],proposals,runs:board?.runs||[],lessons:board?.lessons||[],
      undecided:proposals.filter(item=>!item.decision).length,canDecide:Boolean(board),
      decisions:Object.fromEntries(all.map(item=>[item.id,decisionView(item)])),uploadToken:uploadTokenView()};
  }

  // 업로드 전용 토큰을 새로 발급한다. 앞 토큰은 같은 트랜잭션에서 지워 바로 못 쓴다(활성 토큰은 하나).
  // 평문은 이 답에서 한 번만 돌려주고 서버에는 SHA-256만 둔다.
  function issueUploadToken(user){
    admin(user);
    const token=randomBytes(32).toString('base64url');
    const now=nowMs(),issuedAt=iso(now),expiresAt=iso(now+RSI_UPLOAD_TOKEN_MINUTES*60000);
    store.transaction(()=>{
      removeUploadTokens();
      store.db.prepare('INSERT INTO tokens (hash, purpose, userId, body, expiresAt) VALUES (?,?,?,?,?)')
        .run(tokenHash(token),RSI_UPLOAD_TOKEN_PURPOSE,user.id,JSON.stringify({issuedAt,issuedBy:user.id,scope:UPLOAD_SCOPE}),expiresAt);
    });
    return {token,issuedAt,expiresAt,view:view(user)};
  }

  // 업로드 토큰을 모두 지운다. PC의 다음 올리기부터 401이다.
  function revokeUploadToken(user){
    admin(user);
    store.transaction(()=>{removeUploadTokens();});
    return {revoked:true,view:view(user)};
  }

  // Bearer로 온 업로드 토큰을 확인한다. 꼴이 맞고, 끝나지 않았고, 발급한 관리자가 아직 켜진 관리자일 때만 그 관리자를 돌려준다.
  // 어느 까닭으로 막혀도 같은 401이다(토큰이 있었는지 알려 주지 않는다).
  function authenticateUploadToken(rawToken){
    if(typeof rawToken!=='string'||!RSI_UPLOAD_TOKEN_SHAPE.test(rawToken))throw uploadTokenRefused();
    const row=store.db.prepare('SELECT hash,userId,expiresAt FROM tokens WHERE hash=? AND purpose=? AND expiresAt>?').get(tokenHash(rawToken),RSI_UPLOAD_TOKEN_PURPOSE,iso(nowMs()));
    const owner=ownerOf(row);
    if(!owner)throw uploadTokenRefused();
    return {user:owner,hash:row.hash,expiresAt:row.expiresAt};
  }

  // 사람의 판단. status ''는 판단을 지운다. 새 판단은 지금 판에 있는 제안만, 지우기는 저장된 판단이나 지금 판의 제안만 된다.
  // status 없이 note만 오면 메모만 고친다. 상태는 서버에 저장된 지금 값을 그대로 두므로, 다른 화면이 그사이 바꾼 상태를 되돌리지 않는다.
  // expectedDecidedAt(화면이 본 판단 시각, 판단 전이면 null)이 오면 지금 저장된 시각과 같을 때만 바꾼다(두 화면이 엇갈려 덮지 않게).
  // expectedNoteAt(화면이 본 메모 시각)이 오면 지금 저장된 메모 시각과 같을 때만 바꾼다. 다른 화면이 상태만 바꾸면 메모 시각은 그대로라
  // 메모 저장이 막히지 않고, 다른 화면이 메모를 고쳤으면 늦게 저장한 쪽이 그 메모를 덮지 않는다.
  // 지난 판단은 제안이 판 밖으로 나가도 남는다. 그래야 PC가 「안 함」을 다시 제안하지 않는다.
  // 이 길은 사람 관리자 세션만 부른다. 업로드 토큰은 경로에서 막히므로 세션을 갈라 둘 필요가 없다.
  function decide(user,input){
    admin(user);
    if(!plain(input)||Object.keys(input).some(key=>!['id','status','note','expectedDecidedAt','expectedNoteAt'].includes(key))||!Object.hasOwn(input,'id'))invalid('body');
    const noteOnly=!Object.hasOwn(input,'status');
    if(noteOnly&&!Object.hasOwn(input,'note'))invalid('body');
    const id=idOf(input.id,'id');
    if(!noteOnly&&input.status!==''&&!RSI_STATUSES.includes(input.status))invalid('status');
    const note=Object.hasOwn(input,'note')?text(input.note,RSI_LIMITS.note,'note'):'';
    const checkExpected=Object.hasOwn(input,'expectedDecidedAt');
    const expected=!checkExpected||input.expectedDecidedAt===null?null:isoTime(input.expectedDecidedAt,'expectedDecidedAt');
    const checkNote=Object.hasOwn(input,'expectedNoteAt');
    const expectedNote=!checkNote||input.expectedNoteAt===null?null:isoTime(input.expectedNoteAt,'expectedNoteAt');
    store.transaction(()=>{
      const key=rsiDecisionKey(id),prev=store.get(RSI_KINDS.decision,key),onBoard=(current()?.proposals||[]).some(item=>item.id===id);
      const stored=Boolean(prev)&&RSI_STATUSES.includes(prev.status);
      // 화면이 본 시각(판단 전이면 null)과 지금 저장된 시각이 같은 때인지. 밀리초를 생략한 같은 시각도 같은 때로 본다.
      const sameAs=(want,storedIso)=>{const at=stored?Date.parse(storedIso):null;return want===null?!stored:stored&&Number.isFinite(at)&&at===want;};
      if(checkExpected&&!sameAs(expected,prev?.decidedAt))throw rsiHealthError('다른 화면에서 판단이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_RSI_HEALTH_CHANGED');
      if(noteOnly&&!stored)throw rsiHealthError('판단이 지워졌어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_RSI_HEALTH_CHANGED');
      if(checkNote&&!sameAs(expectedNote,stored?noteAtOf(prev):null))throw rsiHealthError('다른 화면에서 메모가 바뀌었어요. 새로 고침한 뒤 다시 저장해 주세요.',409,'SYNK_RSI_HEALTH_CHANGED');
      if(!noteOnly&&(input.status!==''&&!onBoard||input.status===''&&!onBoard&&!stored))throw rsiHealthError('제안 목록이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_RSI_HEALTH_CHANGED');
      if(!noteOnly&&input.status!==''&&!stored&&decisionsAll().length>=RSI_LIMITS.decisions)throw rsiHealthError('판단이 너무 많이 쌓였어요. 서버 담당에게 알려 주세요.',409,'SYNK_RSI_HEALTH_DECISIONS_FULL');
      if(!noteOnly&&input.status==='')store.remove(RSI_KINDS.decision,key);
      else{
        // 메모 글이 그대로면(상태만 바뀌면) 메모 시각을 그대로 둔다. 그래야 메모 칸을 열어 둔 다른 화면의 저장이 막히지 않는다.
        const at=iso(nowMs()),noteAt=stored&&(prev.note||'')===note?noteAtOf(prev):at;
        store.put(RSI_KINDS.decision,key,{id,status:noteOnly?prev.status:input.status,note,decidedAt:at,noteUpdatedAt:noteAt,decidedBy:user.id});
      }
    });
    return view(user);
  }

  // PC 동기화 도구가 업로드 토큰으로 부른다(user는 그 토큰을 발급한 관리자). 판을 통째로 갈아 끼우고, 모든 판단을 돌려준다(PC가 「안 함」을 다시 제안하지 않게).
  function snapshot(user,input){
    admin(user);
    const {generated,body}=rsiHealthSnapshotInput(input),now=nowMs();
    if(generated>now+RSI_LIMITS.futureSkewMs)invalid('generatedAt');
    return store.transaction(()=>{
      const board=current(),at=iso(now),contentHash=hashBody(body);
      // 겹친 두 실행에서 늦게 읽은 쪽이 먼저 온 판을 덮지 않게, 더 오래된 판과 같은 시각의 다른 판은 받지 않는다.
      const storedAt=board?Date.parse(board.generatedAt):-Infinity;
      const stale=storedAt>generated||storedAt===generated&&contentHash!==board.contentHash;
      let changed=false,receivedAt=board?.receivedAt||null;
      if(!stale){
        changed=contentHash!==board?.contentHash;receivedAt=at;
        store.put(RSI_KINDS.snapshot,SNAPSHOT_ID,{version:1,generatedAt:iso(generated),receivedAt:at,receivedBy:user.id,contentHash,...(changed?body:{
          status:board.status,pauseReason:board.pauseReason,latestDate:board.latestDate,metrics:board.metrics,trend:board.trend,
          candidates:board.candidates,proposals:board.proposals,runs:board.runs,lessons:board.lessons})});
      }
      return {stored:!stale,changed,receivedAt,decisions:decisionsAll().map(item=>({id:item.id,status:item.status,decidedAt:item.decidedAt}))};
    });
  }

  function badgeCount(user){
    admin(user);
    const board=current();
    if(!board)return {undecided:0};
    const decided=new Set(decisionsAll().map(item=>item.id));
    return {undecided:(board.proposals||[]).filter(item=>!decided.has(item.id)).length};
  }

  return {view,badgeCount,decide,snapshot,issueUploadToken,revokeUploadToken,authenticateUploadToken};
}
