import {marked} from '/vendor/marked.mjs';

/* SYNK 운영 홈 화면.
   서버(tools/운영홈.js)가 주는 읽기 전용 자료를 업무 클라이언트 틀로 보인다.
   틀: 제목줄 40, 사이드바 216(접으면 52), 목록 360(끌어서 바꿈), 자세히, 속성 296(1360 이상), 상태줄 24.
   겉 기준은 docs/디자인/워크스페이스_클라이언트_20261212/README.md 여섯째 판 다듬기다.
   순흑 한 면, 선 #222, 모서리 4px, 굵기 700과 400, 큰 숫자만 300, 노랑은 확인을 기다리는 일에만, 빨강은 오류에만 쓴다. */

// ── 1. 도구 ──
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k,d){try{const v=localStorage.getItem('ops-home.'+k);return v===null?d:JSON.parse(v);}catch{return d;}},set(k,v){try{localStorage.setItem('ops-home.'+k,JSON.stringify(v));}catch{}}};
const nf=new Intl.NumberFormat('ko-KR');
const n=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?'—':nf.format(Number(v));
const plain=s=>String(s??'').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/<[^>]+>/g,'').replace(/\*\*|__|`/g,'').replace(/\s+/g,' ').trim();
// 화면 문구에는 기록용 가운뎃점과 줄표를 옮기지 않는다(AGENTS.md 글쓰기 4).
const calm=s=>String(s??'').replace(/\s*·\s*/g,', ').replace(/\s+—\s+/g,', ');
const clip=(s,k)=>s.length>k?s.slice(0,k-1).trimEnd()+'…':s;
const safeDecode=s=>{try{return decodeURIComponent(s);}catch{return s;}};
const validTime=t=>Boolean(t)&&Number.isFinite(Date.parse(t));
const seoulFmt=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit',hourCycle:'h23'});
const parts=t=>Object.fromEntries(seoulFmt.formatToParts(new Date(t)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
const sameDay=(a,b)=>a.year===b.year&&a.month===b.month&&a.day===b.day;
const hm=p=>p.hour.padStart(2,'0')+':'+p.minute.padStart(2,'0');
function fmt(t){if(!validTime(t))return '확인 기록 없음';const p=parts(t),q=parts(Date.now());return sameDay(p,q)?'오늘 '+hm(p):(p.year===q.year?'':p.year+'년 ')+p.month+'월 '+p.day+'일 '+hm(p);}
function when(t){if(!validTime(t))return '';const p=parts(t),q=parts(Date.now());return sameDay(p,q)?hm(p):(p.year===q.year?'':p.year+'년 ')+p.month+'월 '+p.day+'일';}
const anchorKey=text=>String(text||'').normalize('NFC').toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu,'').replace(/\s/g,'-');
// 한글 초성으로도 찾는다(ㅂㄹㄷ → 브랜드).
const CHO='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const chosung=s=>[...s].map(c=>{const k=c.charCodeAt(0)-0xAC00;return k>=0&&k<11172?CHO[Math.floor(k/588)]:c;}).join('');
const onlyCho=q=>/^[ㄱ-ㅎ]+$/.test(q.replace(/\s/g,''));
const choHit=(t,q)=>onlyCho(q)&&chosung(t).replace(/\s/g,'').includes(q.replace(/\s/g,''));
function score(text,q){if(!q)return 1;const t=text.toLowerCase();if(t.startsWith(q))return 4;if(t.split(/[\s/,()「」]+/).some(w=>w.startsWith(q)))return 3;if(t.includes(q))return 2;return choHit(t,q)?1:0;}

// ── 2. 그림(16px, 획 2.25) ──
const ICON={
  grid:'<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  inbox:'<path d="M4 13.5h4.25l1.5 2.5h4.5l1.5-2.5H20"/><path d="M6.2 5.5h11.6L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18v-4.5z"/>',
  list:'<path d="M10 6.5h10M10 12h10M10 17.5h10M4.5 6.5h1.5M4.5 12h1.5M4.5 17.5h1.5"/>',
  resume:'<path d="M5 4.5v7a3.5 3.5 0 0 0 3.5 3.5H19"/><path d="m15 11 4 4-4 4"/>',
  brand:'<circle cx="8.5" cy="8.5" r="4.5"/><rect x="12.5" y="12.5" width="7.5" height="7.5" rx="1.5"/>',
  compass:'<circle cx="12" cy="12" r="8.5"/><path d="m15.2 8.8-1.9 4.5-4.5 1.9 1.9-4.5z"/>',
  cpu:'<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M10 3v3.5M14 3v3.5M10 17.5V21M14 17.5V21M3 10h3.5M3 14h3.5M17.5 10H21M17.5 14H21"/>',
  blob:'<path d="M12 4c4.6 0 8 3.2 8 7.6 0 4.6-3.6 8.4-8 8.4s-8-3.8-8-8.4C4 7.2 7.4 4 12 4z"/><path d="M9.5 11v1.6M14.5 11v1.6"/>',
  megaphone:'<path d="M4.5 10.2v3.6c0 .6.4 1 1 1H8l6 4.2V5L8 9.2H5.5c-.6 0-1 .4-1 1z"/><path d="M17.5 9a4 4 0 0 1 0 6"/>',
  briefcase:'<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 12.5h17"/>',
  flow:'<rect x="3.5" y="4" width="6" height="5" rx="1.2"/><rect x="14.5" y="15" width="6" height="5" rx="1.2"/><path d="M6.5 9v6a2.5 2.5 0 0 0 2.5 2.5h5.5"/>',
  film:'<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M3.5 9.5h17M8 5.5 6.5 9.5M13 5.5l-1.5 4M18 5.5l-1.5 4"/>',
  layers:'<path d="M12 4 20.5 8.5 12 13 3.5 8.5z"/><path d="M3.5 13.2 12 17.7l8.5-4.5"/>',
  doc:'<path d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z"/><path d="M13.5 3.5V9H19"/>',
  pin:'<path d="M9.5 4h5l-.8 5.2 3.3 3v1.8H7v-1.8l3.3-3z"/><path d="M12 14v6"/>',
  terminal:'<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m7.5 10 2.5 2-2.5 2M12.5 14.5h4"/>',
  db:'<ellipse cx="12" cy="6.5" rx="7" ry="2.5"/><path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  folder:'<path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2.5h7.2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  refresh:'<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
  sun:'<circle cx="12" cy="12" r="3.75"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  moon:'<path d="M19.5 14.2A7.5 7.5 0 1 1 9.8 4.5a6 6 0 0 0 9.7 9.7z"/>',
  sidebar:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  back:'<path d="m14.5 6-6 6 6 6"/>',
  fwd:'<path d="m9.5 6 6 6-6 6"/>',
  open:'<path d="M14 4.5h5.5V10M19.5 4.5l-8 8"/><path d="M18 13.5v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 18V8a1.5 1.5 0 0 1 1.5-1.5H11"/>',
  copy:'<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  book:'<path d="M4 5.5h4.5A3.5 3.5 0 0 1 12 9v10.5a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 5.5h-4.5A3.5 3.5 0 0 0 12 9v10.5a2.5 2.5 0 0 1 2.5-2.5H20z"/>',
  info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.2"/>',
  columns:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 4.5v15"/>',
  chev:'<path d="m7 10 5 5 5-5"/>',
  keys:'<rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
};
const ic=(name,cls='ic')=>`<svg class="${cls}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]||''}</svg>`;
const PANEL_ICON={brand:'brand',philosophy:'compass',engines:'cpu',mascots:'blob',marketing:'megaphone',business:'briefcase',workflow:'flow',entertainment:'film',shift:'layers'};
// 분야는 사이드바에서 글자만 쓴다. 아이콘 줄로 접었을 때만 짧은 영문 열쇠를 보인다(팀 열쇠처럼).
const PANEL_KEY={brand:'BRD',philosophy:'PHI',engines:'ENG',mascots:'MSC',marketing:'MKT',business:'BIZ',workflow:'OPS',entertainment:'ENT',shift:'SFT'};
const GROUPS=['기준과 자산','두 사업부','사업과 실행'];

// ── 3. 자료 ──
let data=null,stamp=0,online=true,initial=true,requestNumber=0,work=new Map();
const documentCache=new Map(),resumeCache=new Map(),filters=new Map();
let pins=store.get('pins',[]),pinsVersion=0,mobileList=false,keepList=false;
let folded=new Set(store.get('folded',[]));
const current={listKey:'',detailKey:'',list:null,spec:null};
async function json(url){const r=await fetch(url,{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'연결 확인이 필요합니다');return d;}
function getDoc(id,full=false){const key=id+(full?':full':'');if(!documentCache.has(key))documentCache.set(key,json('/api/document?id='+encodeURIComponent(id)+(full?'&full=1':'')).catch(e=>{documentCache.delete(key);throw e;}));return documentCache.get(key);}
function reindex(){work=new Map((data.operations?.items||[]).map(w=>[w.source.ref,w]));}
const panelById=id=>data.panels.find(p=>p.id===id);
const panelsUsing=id=>data.panels.filter(p=>p.sources.some(s=>s.id===id));
const docMeta=id=>data.documents.find(d=>d.id===id)||data.panels.flatMap(p=>p.sources).find(s=>s.id===id);
const isMine=item=>String(item.owner||'').includes('유호');
const feeds=()=>[data.runtime,...(data.otherRuntimes||[])].filter(Boolean);
const TASK_LABEL={active:'작업 중',running:'작업 중',busy:'작업 중',needs_attention:'확인 요청',idle:'대기',response_complete:'응답 종료',error:'오류 확인 필요',interrupted:'중단',unknown:'상태 미확인'};
const RUNNING=new Set(['active','running','busy']);
const MAINT_OK=new Set(['healthy','ready','success','verified','ok']),MAINT_BAD=new Set(['failed','failure','partial_failure','error','broken']);
const EV={present:'파일 있음',directory:'폴더 있음',missing:'파일 미발견',not_checked:'외부 내용 미확인',verified:'대조 확인',unverified:'대조 미확인',passed:'검증 통과',no_changes:'변경 없음',needs_attention:'확인 필요'};
const NOTES={business:'상품과 가격의 설계를 실제 판매와 나눠 봅니다. 매출과 결제 내역은 아직 연결하지 않았습니다.',engines:'설계와 구현 기록을 보여 줍니다. 배포, 실제 사용, 학습 효과는 따로 확인한 근거가 있어야 합니다.',marketing:'계정, 제작, 게시 기록을 보여 줍니다. 공개 상태와 채널 성과를 지금 실시간으로 조회한 화면은 아닙니다.',workflow:'작업은 공식 하네스에서 하고, 이 화면은 기준과 상태만 읽습니다. 새 모델 호출이나 결제를 실행하지 않습니다.'};

function taskEntries(){return feeds().flatMap((feed,fi)=>(feed.tasks||[]).map((task,ti)=>{const checkedAt=task.checkedAt||feed.checkedAt,fresh=Boolean(feed.connected&&!feed.stale&&!task.stale&&validTime(checkedAt));return {task,feed,fi,key:'task:'+fi+':'+(task.id||ti),checkedAt,fresh};}));}
const taskRank=e=>e.fresh&&e.task.status==='needs_attention'?0:e.fresh&&RUNNING.has(e.task.status)?1:2;
const byTask=(a,b)=>taskRank(a)-taskRank(b)||(Date.parse(b.checkedAt)||0)-(Date.parse(a.checkedAt)||0);
const activeTasks=()=>taskEntries().filter(e=>e.fresh&&(RUNNING.has(e.task.status)||e.task.status==='needs_attention')).sort(byTask);
function taskState(e){
  const label=TASK_LABEL[e.task.status]||TASK_LABEL.unknown;
  if(['exited','pid_reused'].includes(e.task.processState))return {word:'작업 창 종료',sub:'완료 여부 미확인',cls:'is-unknown'};
  if(e.fresh)return {word:label,sub:'',cls:e.task.status==='needs_attention'?'is-mine':e.task.status==='error'?'is-bad':RUNNING.has(e.task.status)?'is-run':'is-idle'};
  return {word:validTime(e.checkedAt)?label:'상태 미확인',sub:validTime(e.checkedAt)?'갱신 지연':'',cls:'is-unknown'};
}
function feedWords(feed){
  const checked=validTime(feed.checkedAt),src=feed.source||'AI 실행 환경';
  if(feed.configured===false)return {src,word:'연결 설정 안 됨',sub:'',waiting:true};
  if(!feed.connected&&!checked)return {src,word:feed.configured===true?'연결 설정됨':'연결 대기',sub:'아직 상태 수신 없음',waiting:true};
  if(feed.source==='Antigravity'&&feed.tasks?.length&&feed.tasks.every(t=>['exited','pid_reused'].includes(t.processState)))return {src,word:'열린 작업 창 없음',sub:checked?'마지막 수신 '+fmt(feed.checkedAt):'수신 시각 미확인'};
  if(feed.stale)return {src,word:'갱신 지연',sub:checked?'마지막 확인 '+fmt(feed.checkedAt):'아직 상태 수신 없음',late:true};
  if(feed.connected)return {src,word:'연결됨',sub:checked?'마지막 확인 '+fmt(feed.checkedAt):'상태 수신 시각 미확인'};
  return {src,word:'상태 수신 중단',sub:'마지막 확인 '+fmt(feed.checkedAt),late:true};
}
// 제목 끝의 날짜만 든 괄호는 시간 열로 옮긴다. 「(11월 17일 판매 목표)」처럼 뜻이 붙은 괄호는 제목에 둔다.
const DATE_TAIL=/\s*[(（]\s*\d{1,2}월\s?\d{1,2}일\s*[)）]\s*$/;
const itemTitle=item=>clip(plain(item.title||String(item.heading||'').replace(/^\S+\.\s*/,''))||'제목 없는 기록',200).replace(DATE_TAIL,'')||'제목 없는 기록';
function itemDate(item){
  const head=/^(?:20\d\d-)?(\d\d)-(\d\d)(?=[\s~])/.exec(String(item.text||''));if(head)return (+head[1])+'월 '+(+head[2])+'일';
  const s=plain(String(item.title||'')+' '+String(item.text||'').slice(0,400));
  let m=/(\d{1,2})월\s?(\d{1,2})일/.exec(s);if(m)return m[1]+'월 '+m[2]+'일';
  m=/[(（]\s*(\d{1,2})-(\d{1,2})(?=[\s,)~·])/.exec(s);
  return m&&+m[1]>=1&&+m[1]<=12&&+m[2]>=1&&+m[2]<=31?(+m[1])+'월 '+(+m[2])+'일':'';
}
// 「없음」이나 서버의 일반 안내문은 내용이 아니므로 보이지 않는다.
// 「없음(참고: …)」처럼 남은 일이 없다고 적고 덧붙인 말만 있으면 그 덧붙인 말을 돌려준다(없으면 빈 글, 해당 없으면 null).
const NONE_HEAD=/^없음(?=$|[\s.,:;(（])/;
function noneNote(s){
  const t=String(s||'').trim();if(!NONE_HEAD.test(t))return null;
  return plain(t.replace(NONE_HEAD,'').trim().replace(/^[.,:;]\s*/,'').replace(/^[(（]\s*(?:참고\s*[:：]?\s*)?/,'').replace(/[)）]\s*$/,'').trim());
}
const realText=s=>s&&noneNote(s)===null&&!/^트랙 원문에서 요청한/.test(String(s).trim())?plain(s):'';
const realNext=w=>realText(w?.nextAction);
// 원문 첫머리의 날짜와 제목(굵은 글씨나 링크)을 떼고 본문 첫 부분을 쓴다.
const bodyLead=item=>plain(String(item.text||'').replace(/^\s*(?:(?:20\d\d-)?\d\d-\d\d(?:~[\d-]+)?\s+|\d{1,2}월\s*\d{1,2}일\s+)?(?:\*\*[\s\S]*?\*\*\s*:?|\[[^\]]+\]\([^)]*\))\s*/,''));
const itemNext=item=>realNext(work.get(item.ref))||clip(bodyLead(item),160)||plain(item.heading||'');
// 단계는 네 갈래다. 이 순서가 막대와 목록 묶음의 순서이고, 한 갈래는 막대와 목록 표시에서 늘 같은 색이다.
const STAGES=[{key:'mine',word:'확인 대기',cls:'is-mine'},{key:'work',word:'후속 작업',cls:'is-work'},{key:'unknown',word:'단계 미확인',cls:'is-unknown'},{key:'done',word:'남은 일 없음',cls:'is-idle'}];
const STAGE=Object.fromEntries(STAGES.map(s=>[s.key,s]));
const STAGE_NOTE={mine:'확인이나 선택을 기다리는 기록입니다. 검토할 결정에서 하나씩 봅니다.',work:'다음 일이 적혀 있고 아직 끝나지 않은 기록입니다.',unknown:'원문에 지금 단계가 적혀 있지 않은 기록입니다. 단계를 적으면 맞는 묶음으로 옮겨 갑니다.',done:'남은 일이 없다고 적힌 기록입니다. 트랙 원문에서 정리하면 목록에서 빠집니다.'};
function stageOf(item){
  const w=work.get(item.ref),s=w?.stage||'';
  if(isMine(item))return STAGE.mine;
  if(w&&noneNote(w.nextAction)!==null)return STAGE.done;
  if(s==='후속 작업 기록')return STAGE.work;
  if(!s||s==='현재 단계 미확인')return STAGE.unknown;
  return {...STAGE.work,word:calm(s)};
}
function stageCounts(items){const c={mine:0,work:0,unknown:0,done:0};for(const i of items)c[stageOf(i).key]++;return c;}
const pct=(n,t)=>t?Math.round(n/t*100):0;
function anomalies(){
  const out=[];
  for(const m of data.maintenance||[])if(!MAINT_OK.has(m.status))out.push({href:'#home/'+m.kind,icon:'db',title:m.kind==='backup'?'통합 백업':'만족사례 원본',word:calm(m.label||'확인 기록 없음'),sev:MAINT_BAD.has(m.status)?'bad':'',time:when(m.checkedAt)});
  for(const d of data.documents)if(!d.available)out.push({href:'#home/doc:'+encodeURIComponent(d.id),icon:'doc',title:d.title,word:'원문을 읽지 못했습니다',sev:'bad',time:''});
  for(const e of taskEntries()){
    if(!e.fresh)continue;
    if(e.task.status==='needs_attention')out.push({href:'#home/'+encodeURIComponent(e.key),icon:'terminal',title:e.task.title||'제목 없는 작업',word:'확인 요청',sev:'mine',time:when(e.checkedAt)});
    else if(e.task.status==='error')out.push({href:'#home/'+encodeURIComponent(e.key),icon:'terminal',title:e.task.title||'제목 없는 작업',word:'오류 확인 필요',sev:'bad',time:when(e.checkedAt)});
  }
  feeds().forEach((f,fi)=>{const w=feedWords(f);if(w.late)out.push({href:'#home/feed:'+fi,icon:'terminal',title:w.src+' 작업 상태',word:w.word,sev:'',time:when(f.checkedAt)});});
  const rank={bad:0,mine:1,'':2};return out.sort((a,b)=>rank[a.sev]-rank[b.sev]);
}
function overall(){
  if(!online)return {word:'연결 끊김',cls:'bad',sentence:'서버에 닿지 않습니다. 마지막으로 읽은 내용을 보여 줍니다.'};
  const an=anomalies(),bad=an.filter(a=>a.sev==='bad').length,mine=an.filter(a=>a.sev==='mine').length;
  if(bad)return {word:'오류 '+bad,cls:'bad',sentence:`오류가 ${bad}건, 확인할 것이 모두 ${an.length}건 있습니다. 왼쪽 목록의 먼저 볼 것부터 확인하세요.`};
  if(an.length)return {word:'확인할 것 '+an.length,cls:'',sentence:`확인할 것이 ${an.length}건 있습니다.`+(mine?` 그중 ${mine}건은 확인을 기다립니다.`:'')};
  return {word:'이상 없음',cls:'',sentence:'원문과 감시 기록에서 이상을 찾지 못했습니다.'};
}
const recentDocs=k=>[...new Map(data.documents.filter(d=>d.available&&!d.id.startsWith('track')).map(d=>[d.file,d])).values()].sort((a,b)=>String(b.modifiedAt).localeCompare(String(a.modifiedAt))).slice(0,k);

// ── 4. 원문 그리기(허용한 태그만 남기고 저장소 안 링크는 이 화면의 원문으로 잇는다) ──
function markup(text,source){
  const dom=new DOMParser().parseFromString(marked.parse(text||'',{gfm:true,breaks:false}),'text/html');
  const allowed=new Set(['P','H1','H2','H3','H4','H5','H6','UL','OL','LI','STRONG','EM','DEL','CODE','PRE','BLOCKQUOTE','TABLE','THEAD','TBODY','TR','TH','TD','HR','BR','A','DETAILS','SUMMARY']);
  // 이 화면에 잇지 않은 원문은 본문에 표시를 끼우지 않고 평문으로 두며, 끝의 「연결 안 된 원문」 목록에 모은다.
  const headingCounts=new Map(),unlinked=new Map();
  for(const el of [...dom.body.querySelectorAll('*')]){
    if(!allowed.has(el.tagName)){if(['SCRIPT','STYLE','IFRAME','OBJECT','IMG','SVG','FORM','INPUT'].includes(el.tagName))el.remove();else el.replaceWith(...el.childNodes);continue;}
    const href=el.getAttribute('href'),namedAnchor=el.getAttribute('id');for(const a of [...el.attributes])el.removeAttribute(a.name);
    if(/^H[1-6]$/.test(el.tagName)){const key=anchorKey(el.textContent)||'section',count=headingCounts.get(key)||0;headingCounts.set(key,count+1);el.id='source-heading-'+key+(count?'-'+count:'');}
    else if(el.tagName==='A'&&namedAnchor)el.id='source-heading-'+anchorKey(namedAnchor);
    if(el.tagName==='A'&&href){
      if(/^https?:\/\//i.test(href)){el.href=href;el.target='_blank';el.rel='noopener noreferrer';el.className='ext';}
      else try{
        const target=new URL(href,'http://local/'+(source?.file||'')),file=decodeURIComponent(target.pathname.slice(1));
        const match=data.documents.find(d=>d.file===file);
        if(match){const anchor=target.hash?anchorKey(decodeURIComponent(target.hash.slice(1))):'';el.href='#doc/'+encodeURIComponent(match.id)+(anchor?'/'+encodeURIComponent(anchor):'');}
        else{unlinked.set(file+target.hash,el.textContent||file);el.className='unlinked';el.title='이 화면에 아직 잇지 않은 원문: '+file;}
      }catch{el.className='unlinked';el.title='이 화면에 아직 잇지 않은 원문';unlinked.set(href,el.textContent);}
    }
  }
  // 잇지 않은 원문은 접힌 목록 하나에 이름과 경로로 모은다.
  if(unlinked.size){
    const details=dom.createElement('details'),summary=dom.createElement('summary'),ul=dom.createElement('ul');
    details.className='unlinked-reference';summary.textContent=`이 화면에 아직 잇지 않은 원문 ${unlinked.size}개`;
    for(const [file,title] of unlinked){const li=dom.createElement('li'),b=dom.createElement('b'),code=dom.createElement('code');b.textContent=title;code.textContent=file;li.append(b,code);ul.append(li);}
    details.append(summary,ul);dom.body.append(details);
  }
  for(const table of dom.body.querySelectorAll('table')){const wrap=dom.createElement('div');wrap.className='table-scroll';table.replaceWith(wrap);wrap.append(table);}
  return dom.body.innerHTML;
}
// 앞부분만 보이고 원문 전체는 한 번에 열게 한다. 첫 제목이 분야 이름과 같으면 뺀다.
function excerpt(html,limit,dropTitle=''){
  const dom=new DOMParser().parseFromString('<div>'+html+'</div>','text/html'),root=dom.body.firstChild;
  const first=root.firstElementChild;if(first&&/^H[1-3]$/.test(first.tagName)&&dropTitle&&first.textContent.trim()===dropTitle)first.remove();
  let used=0,cut=false;for(const el of [...root.children]){if(cut){el.remove();continue;}used+=el.textContent.length;if(limit&&used>limit&&el!==root.firstElementChild)cut=true;}
  return {html:root.innerHTML,cut};
}
const headingsOf=html=>{const dom=new DOMParser().parseFromString(html,'text/html');return [...dom.querySelectorAll('h1,h2,h3,h4')].filter(h=>!h.closest('details')).map(h=>({level:+h.tagName[1],text:h.textContent.replace(/\s*연결 안 됨$/,'').trim(),key:h.id.replace(/^source-heading-/,'')}));};

// ── 5. 길 ──
function route(){let h='';try{h=decodeURIComponent(location.hash.slice(1));}catch{h='';}h=h||'home';const i=h.indexOf('/');return {raw:h,view:i<0?h:h.slice(0,i),sel:i<0?'':h.slice(i+1)};}
const hereHref=()=>safeDecode(location.hash||'#home');
function crumbsFor(view){
  const base={home:[{label:'한눈에 보기',href:'#home'}],pending:[{label:'검토할 결정',href:'#pending'}],activity:[{label:'업무 단계와 근거',href:'#activity'}],resume:[{label:'작업 이어가기',href:'#resume'}]}[view];
  if(base)return base;const p=panelById(view);return p?[{label:p.group},{label:p.title,href:'#'+p.id}]:[];
}

// ── 6. 목록 ──
function rowHtml(o){
  const at=[`class="row${o.cls?' '+o.cls:''}"`,`href="${o.href}"`,`data-k="${o.k}"`,`data-title="${esc(o.title)}"`];
  if(o.id)at.push(`data-id="${esc(o.id)}"`);if(o.path)at.push(`data-path="${esc(o.path)}"`);if(o.ref)at.push(`data-ref="${o.ref}"`);if(o.key)at.push(`data-key="${esc(o.key)}"`);
  // 둘째 줄은 왼쪽에 설명, 오른쪽 열에 단계 이름(tag)을 둔다. 굵은 글자는 줄마다 제목 하나만 남긴다.
  const sub=o.sub!==undefined?`<span class="rs${o.subCls?' '+o.subCls:''}${o.tag?' ht':''}">${o.subLead?`<b${o.subLeadCls?` class="${o.subLeadCls}"`:''}>${o.subMark?`<i class="mark ${o.subMark}"></i>`:''}${esc(o.subLead)}</b>`:''}${esc(o.sub)}</span>${o.tag?`<span class="rtag${o.tagCls?' '+o.tagCls:''}">${esc(o.tag)}</span>`:''}`:'';
  return `<a ${at.join(' ')}>${o.lead===null?'':`<span class="lead${o.leadCls?' '+o.leadCls:''}">${o.lead||''}</span>`}<span class="rm"><span class="rt">${esc(o.title)}</span>${o.time!==undefined?`<span class="rtime${o.timeCls?' '+o.timeCls:''}">${esc(o.time)}</span>`:''}${sub}</span></a>`;
}
// 단계로 묶은 목록에서는 줄마다 단계 이름을 되풀이하지 않는다(tag:false). 표시 색은 그대로 둔다.
function itemRow(view,item,{tag=true}={}){
  const st=stageOf(item),t=itemTitle(item),date=itemDate(item),next=itemNext(item);
  return {html:rowHtml({href:`#${view}/${item.ref}`,k:'item',ref:item.ref,title:t,cls:'pending-row',lead:`<i class="mark ${st.cls}"></i>`,time:date||item.line+'행',subCls:'work-meta',tag:tag?st.word:'',tagCls:st.cls==='is-mine'?'mine':'',sub:clip(next,160)}),q:(t+' '+next+' '+plain(item.heading||'')+' '+st.word).toLowerCase()};
}
function docRow(href,d){
  const m=docMeta(d.id)||d,bad=!m.available,sub=m.file+(m.section?' 「'+m.section+'」':'');
  return {html:rowHtml({href,k:'doc',id:d.id,path:m.file,title:m.title,lead:'',time:bad?'못 읽음':when(m.modifiedAt),timeCls:bad?'bad':'',sub}),q:(m.title+' '+sub).toLowerCase()};
}
function taskRow(view,e){
  const st=taskState(e),t=e.task.title||'제목 없는 작업',src=e.task.source||e.feed.source||'AI 실행 환경';
  return {html:rowHtml({href:`#${view}/${encodeURIComponent(e.key)}`,k:'task',title:t,lead:`<i class="mark ${st.cls}"></i>`,time:when(e.checkedAt),tag:st.word,tagCls:st.cls==='is-mine'?'mine':'',sub:src+(e.task.model?', '+e.task.model:'')}),q:(t+' '+st.word+' '+src).toLowerCase()};
}
const SEV_MARK={bad:'is-bad',mine:'is-mine','':'is-unknown'};
const anomalyRow=a=>({html:rowHtml({href:a.href,k:'anomaly',title:a.title,lead:`<i class="mark ${SEV_MARK[a.sev]||'is-unknown'}"></i>`,time:a.time,subLead:a.word,subLeadCls:a.sev==='bad'?'bad':'',sub:''}),q:(a.title+' '+a.word).toLowerCase()});
function homeList(){
  const st=overall(),an=anomalies(),dec=data.pending.filter(isMine),act=activeTasks();
  return {key:'home',title:'한눈에 보기',groups:[
    {rows:[{html:rowHtml({href:'#home',k:'board',title:'운영 현황',lead:`<i class="mark ${st.cls}"></i>`,time:when(data.readAt),subLead:st.word,subLeadCls:st.cls,sub:`남은 일 ${nf.format(data.pending.length)}, 원문 ${nf.format(data.documents.length)}`}),q:'운영 현황'}]},
    {name:'먼저 볼 것',count:an.length,rows:an.map(anomalyRow),empty:'원문과 감시 기록에서 이상을 찾지 못했습니다.'},
    {name:'검토할 결정',count:dec.length,rows:dec.slice(0,6).map(i=>itemRow('home',i,{tag:false})),empty:'확인을 기다리는 기록이 없습니다.',more:dec.length>6?{href:'#pending',label:`검토할 결정 ${nf.format(dec.length)}건 모두 보기`}:null},
    {name:'진행 중인 AI 작업',count:act.length,rows:act.slice(0,8).map(e=>taskRow('home',e)),empty:'최근 확인된 실행 중이거나 확인을 기다리는 작업이 없습니다.',more:act.length>8?{href:'#workflow',label:'워크플로우에서 모두 보기'}:null},
    {name:'최근 원문 변경',rows:recentDocs(6).map(d=>docRow('#home/doc:'+encodeURIComponent(d.id),d))},
  ]};
}
function panelList(p){
  return {key:p.id,title:p.title,filter:true,act:pinBtn('panel',p.id,p.title),groups:[
    {rows:[{html:rowHtml({href:'#'+p.id,k:'panel',id:p.id,title:'개요',lead:'',time:'',sub:calm(p.subtitle)}),q:'개요 '+p.title.toLowerCase()}]},
    {name:'원문',count:p.sources.length,rows:p.sources.map(s=>docRow(`#${p.id}/${encodeURIComponent(s.id)}`,s))},
    {name:'남은 일',count:p.pending.length,rows:p.pending.map(i=>itemRow(p.id,i)),empty:'이 분야로 연결된 남은 일 기록이 없습니다.'},
  ]};
}
// 업무 단계 목록은 단계마다 묶는다. 묶음 머리를 누르면 그 단계의 모음 화면이 열리고, 왼쪽 단추로 묶음을 접는다.
function activityList(){
  const by=new Map(STAGES.map(s=>[s.key,[]]));for(const i of data.pending)by.get(stageOf(i).key).push(i);
  return {key:'activity',title:'업무 단계와 근거',count:data.pending.length,filter:true,groups:STAGES.map(s=>({id:s.key,name:s.word,mark:s.cls,href:'#activity/stage:'+s.key,fold:true,count:by.get(s.key).length,rows:by.get(s.key).map(i=>itemRow('activity',i,{tag:false})),empty:'이 단계의 기록이 없습니다.'}))};
}
function pendingList(){const dec=data.pending.filter(isMine);return {key:'pending',title:'검토할 결정',count:dec.length,filter:true,groups:[{rows:dec.map(i=>itemRow('pending',i,{tag:false})),empty:'확인을 기다리는 기록이 없습니다.'}]};}
const resumeList=()=>({key:'resume',title:'작업 이어가기',count:(data.resumeTargets||[]).length,groups:[{rows:(data.resumeTargets||[]).map(t=>({html:rowHtml({href:'#resume/'+t.id,k:'target',id:t.id,title:t.label,cls:'one',lead:''}),q:t.label.toLowerCase()}))}]});
function tocList(spec){
  const id=spec.docId||'',hs=spec.toc||[];
  return {key:'toc:'+id,title:'목차',count:hs.length,filter:hs.length>24,groups:[{rows:hs.map(h=>({html:rowHtml({href:`#doc/${encodeURIComponent(id)}/${encodeURIComponent(h.key)}`,k:'toc',key:h.key,title:h.text,cls:'one toc lv'+h.level,lead:null}),q:h.text.toLowerCase()})),empty:'이 원문에는 제목이 없습니다.'}]};
}
function buildList(r,spec){
  if(r.view==='home')return homeList();if(r.view==='pending')return pendingList();if(r.view==='activity')return activityList();
  if(r.view==='resume')return resumeList();if(r.view==='doc')return tocList(spec);
  const p=panelById(r.view);return p?panelList(p):homeList();
}
const listKeyFor=(r,spec)=>(r.view==='doc'?'toc:'+(spec.docId||''):panelById(r.view)||['home','pending','activity','resume'].includes(r.view)?r.view:'home')+'|'+stamp+'|'+pinsVersion;

// ── 7. 자세히 ──
// 자세히 칸과 목록 머리의 동작은 아이콘만 두지 않고 이름을 적은 글자 단추로 둔다.
const actBtn=(icon,label,o={})=>o.href?`<a class="tbtn" href="${o.href}">${esc(label)}</a>`:`<button class="tbtn" type="button" data-act="${o.act}"${o.arg!==undefined?` data-arg="${esc(o.arg)}"`:''}${o.msg?` data-msg="${esc(o.msg)}"`:''}>${esc(label)}</button>`;
const pinned=(k,id)=>pins.some(p=>p.k===k&&p.id===id);
const pinLabel=on=>on?'고정 풀기':'고정';
const pinBtn=(k,id,title)=>{const on=pinned(k,id);return `<button class="tbtn pin${on?' on':''}" type="button" data-act="pin" data-k="${k}" data-id="${esc(id)}" data-title="${esc(title)}" aria-pressed="${on}" title="${on?'사이드바 고정 풀기':'사이드바에 고정'}">${pinLabel(on)}</button>`;};
const prop=(k,v,raw)=>`<dt>${esc(k)}</dt><dd>${raw?v:esc(v)}</dd>`;
const group=(name,rows)=>`<section class="apg"><h3>${esc(name)}</h3><dl class="props">${rows.map(([k,v,raw])=>prop(k,v,raw)).join('')}</dl></section>`;
const head=(title,{kicker='',lede='',meta=''}={})=>`<header class="d-head">${kicker?`<p class="d-kicker">${esc(kicker)}</p>`:''}<h1 class="d-title">${esc(title)}</h1>${lede?`<p class="d-lede">${esc(lede)}</p>`:''}${meta?`<p class="d-meta">${meta}</p>`:''}</header>`;
function notFoundSpec(msg){return {key:'nf:'+hereHref(),title:'찾지 못했습니다',html:head('찾지 못했습니다',{lede:msg||'이 주소에 맞는 화면이 없습니다.'})+`<p class="d-more"><a class="btn" href="#home">${ic('grid')}한눈에 보기로</a></p>`,selection:true,crumbs:[]};}
function errorSpec(e){return {key:'error:'+hereHref(),title:'원문 연결을 확인해 주세요',html:head('원문 연결을 확인해 주세요',{lede:e?.message||String(e)})+`<p class="d-more"><a class="btn" href="#home">${ic('grid')}한눈에 보기로</a></p>`,selection:true,crumbs:[]};}

function feedLine(){const on=feeds().map(feedWords).filter(w=>w.word==='연결됨').map(w=>w.src);return on.length?on.join(', ')+' 연결됨':'연결된 실행 환경 없음';}
function maintCard(s,open=false,link=false){
  const ok=MAINT_OK.has(s.status),bad=MAINT_BAD.has(s.status);
  const comps=s.components?.length?`<details class="components"${open?' open':''}><summary>구성요소 ${s.components.length}개의 성공 시각과 근거</summary>${s.components.map(c=>`<div class="backup-component"><p class="bc-h"><b>${esc(c.label)}</b><span>${esc(c.statusLabel)}</span></p><small>최근 성공 ${esc(fmt(c.lastSuccessAt))}, 확인 ${esc(fmt(c.checkedAt))}</small>${c.repair?`<p class="bc-r">${c.repair.status==='verified'?'실패 단계 보완 확인 <span class="num">'+esc(fmt(c.repair.finishedAt))+'</span>':'보완 근거 대조 필요'}</p><code>${esc(c.repair.source)}</code>`:''}<code>${esc(c.receiptPath)}</code></div>`).join('')}</details>`:'';
  // 현황판에서는 상태 한 줄과 확인 시각만 펼치고, 읽기 전용 진단 줄은 접어 둔다. 하나만 열어 볼 때는 모두 펼친다.
  const issueList=list=>`<ul class="issues">${list.map(i=>`<li>${esc(i.caseId?i.caseId+', ':'')}${esc(calm(i.label))}</li>`).join('')}</ul>`;
  const issues=!s.issues?.length?'':open?issueList(s.issues.slice(0,4)):`<details class="issues-d"><summary>확인할 사항 ${s.issues.length}건</summary>${issueList(s.issues.slice(0,4))}</details>`;
  return `<article class="maint"><h3>${link?`<a href="#home/${s.kind}">${s.kind==='backup'?'통합 백업':'만족사례 원본'}</a>`:s.kind==='backup'?'통합 백업 상태':'만족사례 원본'}</h3><p class="state"><i class="mark ${bad?'is-bad':ok?'is-run':'is-unknown'}"></i><span class="${bad?'bad':''}">${esc(calm(s.label||'확인 기록 없음'))}</span></p><dl class="props">${prop('확인',fmt(s.checkedAt)+(s.source?.stale?', 갱신 필요':''))}${s.lastSuccessAt?prop('최근 성공',fmt(s.lastSuccessAt)):''}${s.nextExpectedAt?prop('다음 확인 기준',fmt(s.nextExpectedAt)):''}</dl>${issues}${comps}${open&&s.scope?`<p class="scope">${esc(calm(s.scope))}</p>`:''}</article>`;
}
// ── 현황판 막대 ──
// 막대 길이는 화면 규칙(CSP) 때문에 HTML에 적지 않는다. data-grow(몫)와 data-ratio(같은 잣대의 길이)로 두었다가 그린 뒤 CSS 변수로 넣는다(sizeBars).
function segbar(c,t){
  const parts=STAGES.filter(s=>c[s.key]>0);
  return `<div class="segbar" role="img" aria-label="${esc(parts.map(s=>`${s.word} ${nf.format(c[s.key])}건`).join(', '))}">${parts.map(s=>`<span class="seg ${s.cls}" data-grow="${c[s.key]}" data-tip="${esc(`${s.word} ${nf.format(c[s.key])}건, ${pct(c[s.key],t)}%`)}"></span>`).join('')}</div>`;
}
function stageBlock(items,{label='트랙에 남은 기록',link=true,hero=true}={}){
  const c=stageCounts(items),t=items.length;
  const cell=s=>{const inner=`<span class="sl-h"><i class="mark ${s.cls}"></i>${esc(s.word)}</span><span class="sl-v"><span class="sl-n">${nf.format(c[s.key])}</span><span class="sl-p">${pct(c[s.key],t)}%</span></span>`;return link?`<a class="sl k-${s.key}" href="#activity/stage:${s.key}">${inner}</a>`:`<div class="sl k-${s.key}">${inner}</div>`;};
  return `${hero?`<div class="st-hero"><span class="st-n">${nf.format(t)}</span><span class="st-l">${esc(label)}</span></div>`:''}${segbar(c,t)}<div class="seglegend${hero?'':' small'}">${STAGES.map(cell).join('')}</div>`;
}
const legendLine=()=>`<span class="lg" aria-hidden="true">${STAGES.map(s=>`<span><i class="mark ${s.cls}"></i>${esc(s.word)}</span>`).join('')}</span>`;
const stageWords=c=>STAGES.filter(s=>c[s.key]).map(s=>`${s.word} ${nf.format(c[s.key])}건`).join(', ');
// 쌓은 막대: 줄마다 길이는 가장 많은 줄에 맞춘 같은 잣대이고, 안의 조각은 단계별 몫이다. 막대 끝에 합계를 적는다.
function stackBar(c,t,max,tipHead){
  const parts=STAGES.filter(s=>c[s.key]>0);
  return `<span class="fb"><span class="fb-bar" data-ratio="${(t/max).toFixed(4)}">${parts.map(s=>`<span class="seg ${s.cls}" data-grow="${c[s.key]}" data-tip="${esc(`${tipHead}${s.word} ${nf.format(c[s.key])}건`)}"></span>`).join('')}</span><span class="fb-n">${nf.format(t)}</span></span>`;
}
// 운영 상태: AI 작업, 원문 연결, 통합 백업, 만족사례 원본을 같은 꼴의 네 칸에 둔다. 칸 이름을 누르면 그 자세히로 간다.
function statusSection(){
  const act=activeTasks(),need=act.filter(e=>e.task.status==='needs_attention').length,run=act.length-need;
  const lastFeed=feeds().map(f=>f.checkedAt).filter(validTime).sort().pop(),bad=data.documents.filter(d=>!d.available);
  const cell=(label,href,mark,word,props,wordCls='')=>`<article class="maint"><h3>${href?`<a href="${href}">${esc(label)}</a>`:esc(label)}</h3><p class="state"><i class="mark ${mark}"></i><span class="${wordCls}">${esc(word)}</span></p><dl class="props">${props.map(([k,v])=>prop(k,v)).join('')}</dl></article>`;
  const ai=cell('AI 작업','#workflow',need?'is-mine':run?'is-run':'is-idle',need?`확인 요청 ${need}개, 진행 중 ${run}개`:run?`진행 중 ${run}개`:'진행 중인 작업 없음',[['연결',feedLine()],['확인',fmt(lastFeed)]]);
  const docs=cell('원문 연결',bad.length?'#home/doc:'+encodeURIComponent(bad[0].id):'',bad.length?'is-bad':'is-run',bad.length?`${nf.format(data.documents.length)}개 가운데 ${bad.length}개 못 읽음`:`${nf.format(data.documents.length)}개 모두 읽음`,[...(bad.length?[['못 읽은 원문',bad.map(d=>d.title).join(', ')]]:[]),['읽은 때',fmt(data.readAt)]],bad.length?'bad':'');
  return `<section class="d-sec maintenance" id="maintenance"><div class="sec-h"><h2>운영 상태</h2><span class="sec-note">실행 환경과 감시 기록</span></div><div class="maint-grid">${ai}${docs}${(data.maintenance||[]).map(s=>maintCard(s,false,true)).join('')}</div></section>`;
}
// 분야 표: 사이드바와 같은 묶음 순서로 두고, 남은 일은 단계별로 쌓은 막대로 본다.
function fieldTable(){
  const rows=data.panels.map(p=>({p,c:stageCounts(p.pending),t:p.pending.length})),max=Math.max(1,...rows.map(r=>r.t));
  let body='';
  for(const g of GROUPS){
    const rs=rows.filter(r=>r.p.group===g);if(!rs.length)continue;
    body+=`<div class="fgrp">${esc(g)}</div>`+rs.map(({p,c,t})=>{
      const latest=p.sources.filter(s=>s.available&&validTime(s.modifiedAt)).map(s=>s.modifiedAt).sort().pop(),miss=p.sources.filter(s=>!s.available).length;
      return `<a class="frow" href="#${p.id}" data-k="panel" data-id="${p.id}" data-title="${esc(p.title)}" aria-label="${esc(`${p.title}, 남은 일 ${nf.format(t)}건, ${stageWords(c)}`)}"><b>${esc(p.title)}</b>${stackBar(c,t,max,p.title+', ')}<span class="num${c.mine?'':' z'}">${nf.format(c.mine)}</span><span class="num fs">${miss?`<i class="mark is-bad" title="연결 확인 필요 ${miss}개"></i>`:''}${p.sources.length}</span><span class="num fw">${esc(when(latest))}</span></a>`;
    }).join('');
  }
  return `<section class="d-sec"><div class="sec-h"><h2>분야</h2>${legendLine()}</div><div class="ftable"><div class="frow fh"><span>분야</span><span>남은 일, 단계별</span><span class="num">확인 대기</span><span class="num fs">원문</span><span class="num fw">최근 수정</span></div>${body}</div></section>`;
}
// 절 이름은 트랙 세 장에 되풀이되므로 장마다 묶고, 그 안에서는 많은 절부터 둔다.
function byHeading(items){
  const docs=new Map();
  for(const i of items){
    if(!docs.has(i.doc))docs.set(i.doc,new Map());
    const rows=docs.get(i.doc),h=plain(i.heading||'');
    if(!rows.has(h))rows.set(h,{name:h||'절 없이 적힌 기록',href:'#doc/'+i.doc+(h?'/'+encodeURIComponent(anchorKey(h)):''),list:[]});
    rows.get(h).list.push(i);
  }
  return [...docs].map(([id,rows])=>({title:docMeta(id).title,rows:[...rows.values()].sort((a,b)=>b.list.length-a.list.length)}));
}
// 트랙 원문의 절마다 쌓은 막대를 하나씩 둔다.
function headTable(items){
  const docs=byHeading(items),max=Math.max(1,...docs.flatMap(d=>d.rows.map(r=>r.list.length)));
  return `<section class="d-sec"><div class="sec-h"><h2>트랙 절별</h2>${legendLine()}</div><div class="stable">${docs.map(d=>`<div class="fgrp">${esc(d.title)}</div>`+d.rows.map(({name,href,list})=>{const c=stageCounts(list);return `<a class="srow" href="${href}" aria-label="${esc(`${name}, ${nf.format(list.length)}건, ${stageWords(c)}`)}"><span class="sr-l" title="${esc(name)}">${esc(name)}</span>${stackBar(c,list.length,max,name+', ')}</a>`;}).join('')).join('')}</div></section>`;
}
// 한 단계 안의 몫: 한 가지 색의 가로 막대를 많은 순서로 둔다.
function rankBars(entries,cls,max=Math.max(1,...entries.map(e=>e.n))){
  if(!entries.length)return '<p class="empty-inline">해당하는 기록이 없습니다.</p>';
  return `<div class="rbars">${entries.map(e=>`<a class="rb" href="${e.href}"><span class="rb-l" title="${esc(e.label)}">${esc(e.label)}</span><span class="rb-t"><span class="rb-bar seg ${cls}" data-ratio="${(e.n/max).toFixed(4)}"></span></span><span class="rb-n">${nf.format(e.n)}</span></a>`).join('')}</div>`;
}
function panelStages(p){
  if(!p.pending.length)return '';
  return `<section class="d-sec stages"><div class="sec-h"><h2>남은 일</h2><span class="sec-note">${nf.format(p.pending.length)}건, 이 분야에 걸린 트랙 기록</span></div>${stageBlock(p.pending,{link:false,hero:false})}</section>`;
}
function boardSpec(){
  const st=overall(),bad=data.documents.filter(d=>!d.available);
  // 현황판은 세 칸이다. 단계(남은 기록이 어디에 쌓였나), 운영 상태(실행 환경과 감시), 분야(어느 분야에 일이 몰렸나).
  const html=head('운영 현황',{lede:st.sentence})
    +`<section class="d-sec stages" id="stages"><div class="sec-h"><h2>업무 단계와 근거</h2><a class="go" href="#activity">전체 목록</a></div>${stageBlock(data.pending)}</section>`
    +statusSection()+fieldTable();
  const aside=group('이 화면',[['원문 읽음',fmt(data.readAt)],['원문',nf.format(data.documents.length)+'개'],['연결 확인 필요',bad.length+'개'],['남은 일',nf.format(data.pending.length)+'건'],['새로 확인','30초마다'],['열리는 곳','이 PC에서만']])
    +group('AI 실행 환경',feeds().map(f=>{const w=feedWords(f);return [w.src,esc(w.word)+(w.sub?`<small>${esc(w.sub)}</small>`:''),true];}));
  return {key:'board',title:'운영 현황',html,defaultDetail:true,wide:true,crumbs:[],aside:{label:'이 화면',html:aside},icon:'grid'};
}
function trail(ev,runs){
  const li=e=>`<li><span class="tr-x">${esc(e.label)}<em class="${['missing','needs_attention'].includes(e.state)?'bad':''}">${esc(EV[e.state]||e.state)}</em><code>${esc(e.reference)}</code></span></li>`;
  const items=[...ev.map(li),...runs.map(r=>`<li class="run"><span class="tr-x"><b>${esc(r.owner)}</b> ${esc(calm(r.stage))}${r.evidence?.length?`<span class="tr-sub">${r.evidence.map(e=>`${esc(e.label)} <em>${esc(EV[e.state]||e.state)}</em>`).join(', ')}</span>`:''}</span><time class="tr-t">${esc(fmt(r.at))}</time></li>`)];
  return items.length?`<ol class="trail">${items.join('')}</ol>`:'<p class="empty-inline">연결된 완료 근거가 없습니다.</p>';
}
function itemSpec(view,ref){
  const item=data.pending.find(i=>i.ref===ref);
  if(!item)return notFoundSpec('이 기록을 찾지 못했습니다. 트랙 원문이 바뀌어 줄 번호가 옮겨졌을 수 있습니다.');
  const w=work.get(ref),where=docMeta(item.doc).title,st=stageOf(item),t=itemTitle(item),date=itemDate(item),next=realNext(w);
  const decision=realText(w?.decision)&&plain(w.decision)!==next?plain(w.decision):'',note=w?noneNote(w.nextAction):null;
  const ev=w?.evidence||[],runs=w?.runs||[],count=ev.length+runs.reduce((k,r)=>k+(r.evidence?.length||0),0);
  const ps=data.panels.filter(p=>(item.panelIds||[]).includes(p.id));
  const meta=`<span class="st"><i class="mark ${st.cls}"></i>${esc(st.word)}</span>${date?`<span>${esc(date)}</span>`:''}<span>${esc(where)} <span class="num">${item.line}</span>행</span>${item.heading?`<span>${esc(plain(item.heading))}</span>`:''}`;
  const html=head(t,{meta})
    +(next?`<section class="d-sec"><h2>다음 일</h2><p class="d-next">${esc(next)}</p></section>`:'')
    +(note?`<section class="d-sec"><h2>남은 일 없음, 참고</h2><p class="d-next">${esc(note)}</p></section>`:'')
    +(decision?`<section class="d-sec"><h2>남은 결정</h2><p class="d-next">${esc(decision)}</p></section>`:'')
    +`<section class="d-sec"><h2>원문</h2><div class="md">${markup(item.text,item)}</div></section>`
    +`<section class="d-sec"><div class="sec-h"><h2>완료 근거와 실행 기록</h2><span class="sec-note">${count}개</span></div><p class="note">${esc(calm(w?.note||'링크가 있다는 것과 실제 작업 완료는 다릅니다.'))}</p>${trail(ev,runs)}</section>`;
  const aside=group('기록',[['담당',item.owner],['단계',st.word],...(date?[['날짜',date]]:[]),['원문',where],['위치',item.line+'행'],['원문 수정',fmt(item.modifiedAt)],['근거',ev.length+'개'],['실행 기록',runs.length+'개']])
    +(ps.length?group('분야',ps.map(p=>[p.group,`<a href="#${p.id}/${ref}">${esc(p.title)}</a>`,true])):'');
  return {key:'item:'+view+':'+ref,title:t,html,read:true,selection:true,crumbs:crumbsFor(view),icon:'list',
    actions:actBtn('book','트랙 원문 열기',{href:'#doc/'+item.doc})+actBtn('copy','트랙 위치 복사',{act:'copy',arg:item.file+':'+item.line,msg:'트랙 위치를 복사했습니다'}),aside:{label:'기록',html:aside}};
}
function taskSpec(view,key){
  const e=taskEntries().find(x=>x.key===key);
  if(!e)return notFoundSpec('이 작업은 지금 받은 상태 목록에 없습니다. 작업 창이 닫혔거나 상태가 바뀌었을 수 있습니다.');
  const st=taskState(e),t=e.task.title||'제목 없는 작업',src=e.task.source||e.feed.source||'AI 실행 환경';
  const codex=src==='Codex'&&e.task.id?'codex://threads/'+encodeURIComponent(e.task.id):'';
  const html=head(t,{meta:`<span class="st"><i class="mark ${st.cls}"></i>${esc(st.word)}</span>${st.sub?`<span>${esc(st.sub)}</span>`:''}<span>${esc(src)}</span><span>마지막 확인 ${esc(fmt(e.checkedAt))}</span>`})
    +(codex?`<p class="d-more"><a class="btn" href="${codex}">${ic('open')}Codex에서 열기</a></p>`:'')
    +`<p class="note">이 화면은 실행 환경이 알려 준 상태만 보여 줍니다. 대기와 응답 종료는 사업 완료를 뜻하지 않습니다.</p>`;
  const aside=group('작업',[['실행 환경',src],['상태',st.word],['모델',e.task.model||'미확인'],['마지막 확인',fmt(e.checkedAt)],...(e.task.cwd?[['작업 폴더',`<code>${esc(e.task.cwd)}</code>`,true]]:[]),...(e.task.processState?[['작업 창',e.task.processState]]:[])]);
  return {key:'task:'+key,title:t,html,selection:true,crumbs:crumbsFor(view),icon:'terminal',aside:{label:'작업',html:aside}};
}
function feedSpec(fi){
  const f=feeds()[fi];if(!f)return notFoundSpec('이 실행 환경의 상태를 받지 못했습니다.');
  const w=feedWords(f),es=taskEntries().filter(e=>e.fi===fi).sort(byTask);
  const html=head(w.src+' 작업 상태',{meta:`<span class="st">${esc(w.word)}</span>${w.sub?`<span>${esc(w.sub)}</span>`:''}`})
    +`<section class="d-sec"><div class="sec-h"><h2>받은 작업</h2><span class="sec-note">${es.length}개</span></div><div class="rows-inline">${es.map(e=>taskRow('home',e).html).join('')||'<p class="empty-inline">받은 작업 상태가 없습니다.</p>'}</div></section>`;
  return {key:'feed:'+fi,title:w.src+' 작업 상태',html,selection:true,crumbs:crumbsFor('home'),icon:'terminal',aside:{label:'실행 환경',html:group('실행 환경',[['이름',w.src],['상태',w.word],['마지막 확인',fmt(f.checkedAt)],['받은 작업',es.length+'개']])}};
}
function maintSpec(kind){
  const s=(data.maintenance||[]).find(m=>m.kind===kind);if(!s)return notFoundSpec('이 감시 기록을 읽지 못했습니다.');
  const counts=Object.entries(s.counts||{}).filter(([,v])=>Number.isFinite(v));
  return {key:'maint:'+kind,title:kind==='backup'?'통합 백업 상태':'만족사례 원본',html:head(kind==='backup'?'통합 백업 상태':'만족사례 원본')+`<div class="maint-one">${maintCard(s,true)}</div>`+(s.issues?.length>4?`<section class="d-sec"><h2>모든 확인 사항</h2><ul class="issues">${s.issues.map(i=>`<li>${esc(i.caseId?i.caseId+', ':'')}${esc(calm(i.label))}</li>`).join('')}</ul></section>`:''),
    selection:true,crumbs:crumbsFor('home'),icon:'db',aside:{label:'감시 기록',html:group('감시 기록',[['상태',calm(s.label||'확인 기록 없음')],['확인',fmt(s.checkedAt)],['최근 성공',fmt(s.lastSuccessAt)]])+(counts.length?group('수',counts.slice(0,14).map(([k,v])=>[k,nf.format(v)])):'')}};
}
function listSummarySpec(view){
  if(view==='pending')return stageSpec('mine',{view:'pending',title:'확인을 기다리는 기록',lede:'트랙 원문에 적힌 요청입니다. 새 승인 요구를 만든 목록은 아닙니다.'});
  const html=head('단계별로 본 기록',{lede:'끝나지 않은 기록마다 지금 단계와 다음 일, 완료 근거를 모았습니다. 단계를 누르면 그 단계만 모아 봅니다.'})
    +`<section class="d-sec stages">${stageBlock(data.pending)}</section>`+headTable(data.pending)
    +`<p class="hint">왼쪽 목록에서 기록을 고르면 원문과 근거를 이 자리에서 봅니다. <kbd>J</kbd><kbd>K</kbd>로 오르내리고, 목록 위 칸에 낱말을 적으면 거릅니다.</p>`;
  return {key:'summary:activity',title:'단계별로 본 기록',html,wide:true,crumbs:[],icon:'list'};
}
// 단계 하나의 모음: 몇 건인지, 어느 분야와 원문의 어느 절에 쌓였는지 많은 순서로 본다.
function stageSpec(key,{view='activity',title='',lede=''}={}){
  const s=STAGE[key];if(!s)return notFoundSpec('이런 단계는 없습니다.');
  const all=data.pending.length,items=data.pending.filter(i=>stageOf(i).key===key);
  const byPanel=data.panels.map(p=>({label:p.title,n:p.pending.filter(i=>stageOf(i).key===key).length,href:'#'+p.id})).filter(e=>e.n).sort((a,b)=>b.n-a.n);
  const heads=byHeading(items),headRows=heads.flatMap(d=>d.rows),headMax=Math.max(1,...headRows.map(r=>r.list.length));
  const html=head(title||s.word,{lede:lede||STAGE_NOTE[key]})
    +`<div class="st-hero"><span class="st-n">${nf.format(items.length)}</span><span class="st-l">트랙에 남은 기록 ${nf.format(all)}건 가운데 ${pct(items.length,all)}%</span></div>`
    +(key==='mine'&&view==='activity'?`<p class="d-more"><a class="btn" href="#pending">${ic('inbox')}검토할 결정에서 하나씩 보기</a></p>`:'')
    +`<section class="d-sec"><div class="sec-h"><h2>분야별</h2><span class="sec-note">한 기록이 여러 분야에 걸리면 분야마다 셉니다</span></div>${rankBars(byPanel,s.cls)}</section>`
    +(headRows.length===1?`<section class="d-sec"><div class="sec-h"><h2>트랙 절</h2></div><p class="one-src">모두 ${esc(heads[0].title)}의 <a href="${headRows[0].href}">${esc(headRows[0].name)}</a> 절에 적혀 있습니다.</p></section>`:`<section class="d-sec"><div class="sec-h"><h2>트랙 절별</h2><span class="sec-note">장마다 많은 순서</span></div>${heads.map(d=>`<div class="fgrp">${esc(d.title)}</div>`+rankBars(d.rows.map(r=>({label:r.name,n:r.list.length,href:r.href})),s.cls,headMax)).join('')||rankBars([],s.cls)}</section>`)
    +`<p class="hint">${view==='activity'?`왼쪽 목록의 「${esc(s.word)}」 묶음에서`:'왼쪽 목록에서'} 기록을 고르면 원문과 근거를 이 자리에서 봅니다. <kbd>J</kbd><kbd>K</kbd>로 오르내립니다.</p>`;
  return {key:'stage:'+view+':'+key,title:title||s.word,html,wide:true,selection:view==='activity',crumbs:view==='activity'?crumbsFor('activity'):[],icon:view==='pending'?'inbox':'list'};
}
async function docSpec(id,{full=false,anchor='',ctx=''}={}){
  const m=docMeta(id);if(!m)return notFoundSpec('연결된 원문이 아닙니다.');
  const d=await getDoc(id,full),body=markup(d.content,d),ps=panelsUsing(id);
  const extra=full&&id==='channel-results'?performanceCards()+'<p class="note">아래 문서는 채널 성과 장부의 날짜별 기록입니다. 회사 서버 값은 잰 날과 함께 옮겨 적은 것이고, 위의 관측 카드와 더하지 않습니다.</p>':'';
  // 문서는 속성 칸을 열지 않는다. 파일과 수정 시각, 쓰는 분야는 머리 한 줄에 두고 그 너비를 읽기에 쓴다.
  const meta=`<code>${esc(d.file)}</code>${!full&&d.section?`<span>「${esc(d.section)}」 절</span>`:''}<span>원문 수정 ${esc(fmt(d.modifiedAt))}</span>${ps.length?`<span>쓰는 분야 ${ps.map(p=>`<a href="#${p.id}/${encodeURIComponent(id)}">${esc(p.title)}</a>`).join(', ')}</span>`:''}`;
  const html=head(d.title,{meta})+extra+`<article class="md">${body}</article>`+(!full?`<p class="d-more"><a class="btn" href="#doc/${encodeURIComponent(id)}">${ic('book')}원문 전체 읽기</a></p>`:'');
  const crumbs=full?(ps[0]?crumbsFor(ps[0].id):[{label:'원문'}]):crumbsFor(ctx);
  const actions=(!full?actBtn('book','원문 전체 읽기',{href:'#doc/'+encodeURIComponent(id)}):'')+actBtn('copy','경로 복사',{act:'copy',arg:d.file,msg:'경로를 복사했습니다'})+pinBtn('doc',id,d.title);
  return {key:'doc:'+id+(full?':full':':'+ctx),docId:id,title:d.title,html,read:true,selection:!full,defaultDetail:full,crumbs,actions,icon:'doc',toc:full?headingsOf(body):[],aside:null,after:full?()=>{if(anchor)scrollToAnchor(anchor);spy();}:null};
}
function gallery(p){
  if(p.id==='brand'){
    const L=[['synk','SYNK'],['synk-entertainment','SYNK 엔터테인먼트'],['synk-shift','SYNK SHIFT'],['synk-pulse','SYNK PULSE']];
    const tile=(id,name,on)=>{const a='/asset/'+id+'-logo'+(on==='ink'?'-white':'');return `<a class="logo-tile on-${on}" href="${a}?original=1" target="_blank" rel="noopener" title="${esc(name)} 원본 SVG 열기"><img src="${a}" alt="${esc(name)} 로고, ${on==='ink'?'어두운':'밝은'} 바탕용"><span class="cap">${esc(name)}</span></a>`;};
    // 바닥선 값의 원문은 DESIGN.md 2절(순수 흑과 백, 1px 헤어라인, 핵심에만 쓰는 노랑)이다.
    const SW=[['ink','흑','#0A0A0A'],['paper','백','#FFFFFF'],['line-l','밝은 바탕의 선','rgba(10,10,10,.14)'],['line-d','어두운 바탕의 선','rgba(255,255,255,.14)'],['yel','노랑, 핵심에만','#FED027']];
    return `<section class="d-sec"><div class="sec-h"><h2>승인 로고</h2><span class="sec-note">12월 9일 통합 로고, 누르면 원본 SVG</span></div><div class="logos">${L.map(([id,name])=>tile(id,name,'ink')).join('')}${L.map(([id,name])=>tile(id,name,'paper')).join('')}</div></section>`
      +`<section class="d-sec"><div class="sec-h"><h2>바닥선 색</h2><span class="sec-note">누르면 값을 복사합니다</span></div><div class="swatches">${SW.map(([c,name,v])=>`<button class="sw sw-${c}" type="button" data-act="copy" data-arg="${esc(v)}" data-msg="${esc(name)} 값을 복사했습니다"><i></i><b>${esc(name)}</b><code>${esc(v)}</code></button>`).join('')}</div></section>`
      +`<section class="d-sec"><div class="sec-h"><h2>서체</h2><span class="sec-note">가는 300과 굵은 700, 800을 맞세웁니다</span></div><div class="type"><div><span class="tl">SUIT</span><p class="t-a">두 줄기, 일곱 부서</p><p class="t-b">두 줄기, 일곱 부서</p></div><div><span class="tl">Inter Tight</span><p class="t-c">0123456789</p><p class="t-d">SYNK SHIFT</p></div></div></section>`;
  }
  return '';
}
function workflowTasks(){
  const es=taskEntries().sort(byTask).slice(0,20);
  return `<section class="d-sec"><div class="sec-h"><h2>현재 작업 상태</h2><span class="sec-note">${es.length}개</span></div><div class="rows-inline">${es.map(e=>taskRow('workflow',e).html).join('')||'<p class="empty-inline">아직 받은 작업 상태가 없습니다.</p>'}</div><p class="feeds">${feeds().map(f=>{const w=feedWords(f);return `<span><b>${esc(w.src)}</b> ${esc(w.word)}${w.sub?', '+esc(w.sub):''}</span>`;}).join('')}</p><p class="note">Codex는 앱의 예약 조회 시각 기준입니다. Claude는 공식 명령으로 직접 조회합니다. Antigravity CLI 상태를 받습니다. Gemini 웹대화는 포함하지 않습니다. 대기와 응답 종료는 사업 완료를 뜻하지 않습니다.</p></section>`;
}
async function overviewSpec(p){
  const visionSrc=p.sources.find(s=>s.id===p.id+'-vision');
  const vision=visionSrc?.available?await getDoc(visionSrc.id).catch(()=>null):null;
  const primary=p.sources.find(s=>s.id===({engines:'engine-map',business:'business-offers'}[p.id]))||p.sources.find(s=>s!==visionSrc&&s.available)||p.sources[0];
  let doc=null,err='';try{doc=primary?await getDoc(primary.id):null;}catch(e){err=e.message;}
  const v=vision?excerpt(markup(vision.content,vision),0,p.title):null,x=doc?excerpt(markup(doc.content,doc),2600):null;
  const html=head(p.title,{lede:calm(p.subtitle)})
    +(NOTES[p.id]?`<p class="d-note">${ic('info')}<span>${esc(NOTES[p.id])}</span></p>`:'')
    +(v?`<section class="d-sec vision"><div class="sec-h"><h2>비전</h2><a class="go" href="#${p.id}/${encodeURIComponent(visionSrc.id)}">따로 보기</a></div><div class="md">${v.html}</div></section>`:'')
    +panelStages(p)+gallery(p)+(p.id==='workflow'?workflowTasks():'')+(p.id==='marketing'?performanceCards():'')
    +(x?`<section class="d-sec"><div class="sec-h"><h2>${esc(doc.title)}</h2><a class="go" href="#${p.id}/${encodeURIComponent(primary.id)}">따로 보기</a></div><div class="md">${x.html}</div><p class="d-more"><a class="btn" href="#doc/${encodeURIComponent(primary.id)}">${ic('book')}${x.cut?'이어서 원문 전체 읽기':'원문 전체 읽기'}</a></p></section>`:err?`<p class="d-note">${ic('info')}<span class="bad">${esc(err)}</span></p>`:'');
  const latest=p.sources.filter(s=>s.available&&validTime(s.modifiedAt)).map(s=>s.modifiedAt).sort().pop();
  const aside=group('분야',[['묶음',p.group],['원문',p.sources.length+'개'],['연결 확인 필요',p.sources.filter(s=>!s.available).length+'개'],['남은 일',nf.format(p.pending.length)+'건'],['확인 대기',nf.format(p.pending.filter(isMine).length)+'건'],['최근 원문 수정',fmt(latest)]]);
  return {key:'overview:'+p.id,title:p.title,html,defaultDetail:true,wide:true,crumbs:[{label:p.group}],icon:PANEL_ICON[p.id],aside:{label:'분야',html:aside}};
}
function performanceCards(){
  const p=data.performance;if(!p)return '';
  const statusLabel=v=>({recorded:'관측 기록 있음',pending:'관측 대기',missed:'관측 기한 지남',collecting:'수집 중','manual-required':'직접 확인 필요',retry:'재시도 대기',unavailable:'수집할 수 없음',unknown:'상태 미확인'}[v]||'상태 미확인');
  if(!p.available)return `<section class="d-sec performance-summary"><h2>기존 수집 성과</h2><p class="d-next">성과 사본이 아직 연결되지 않았습니다. 기존 SNS 상태 수집이 다음에 남긴 사본을 읽습니다.</p><p class="note">미연결은 성과 0이 아닙니다.</p></section>`;
  const channels=new Map(p.channels.map(c=>[c.id,c])),safe=u=>/^https?:\/\//i.test(String(u||''))?u:'#';
  return `<section class="d-sec performance-summary"><div class="sec-h"><h2>기존 수집 성과</h2><span class="sec-note">서버에서 읽은 때 ${esc(fmt(p.checkedAt))}${p.stale?', 갱신 지연':''}${!p.appRunning?', 서버 실행 미확인':''}</span></div><p class="note">${esc(calm(p.scope))}</p>
  <h3>계정별 최근 값</h3><div class="table-scroll"><table class="tbl"><thead><tr><th>계정</th><th class="r">팔로워</th><th class="r">게시물</th><th class="r">계정 조회</th><th>측정 시각</th></tr></thead><tbody>${p.channels.map(c=>`<tr><th>${esc(c.label)}<small>${esc(c.platform)}</small></th><td class="r num">${n(c.snapshot?.followers)}</td><td class="r num">${n(c.snapshot?.posts)}</td><td class="r num">${n(c.snapshot?.views)}</td><td>${c.expired?'보관 기한 지남':esc(fmt(c.snapshot?.checkedAt))}<small>${esc(c.snapshot?.source||'출처 미확인')}</small></td></tr>`).join('')}</tbody></table></div>
  <h3>게시물별 관측</h3><p class="note">관측 ${p.observations.length}개 가운데 최근 ${Math.min(12,p.observations.length)}개입니다. 빈칸은 미확인입니다.${p.coverage?.limited?' 수집 사본에 일부 항목만 들어 있습니다.':''}</p>
  ${p.observations.slice(0,12).map(o=>`<details class="performance-observation"><summary><span class="po-ch">${esc(channels.get(o.channelId)?.label||'계정')}</span><span class="po-t">${esc(o.title)}</span><span class="po-h num">${esc(o.hours)}시간</span><small>${esc(statusLabel(o.status))}${o.expired?', 보관 기한 지남':''}</small></summary><p class="po-link"><a class="go" href="${esc(safe(o.url))}" target="_blank" rel="noopener">게시 원문 열기</a><span>게시 ${esc(fmt(o.publishedAt))}</span></p><div class="table-scroll"><table class="tbl"><thead><tr><th>지표</th><th class="r">값</th><th>기준 기간</th><th>측정과 출처</th></tr></thead><tbody>${o.metrics.map(m=>`<tr><th>${esc(m.label)}</th><td class="r num">${n(m.value)}${m.value===null?'':m.unit==='percent'?'%':m.unit==='seconds'?'초':''}${m.estimated?' (추정)':''}</td><td>${esc(m.period)}${m.measurementWindowMissed?'<small>관측 기한 지남</small>':['late','early'].includes(m.timing)?`<small>${m.timing==='late'?'늦은 관측':'이른 관측'}</small>`:''}</td><td>${esc(fmt(m.observedAt))}<small>${esc(m.source||'출처 미확인')}</small></td></tr>`).join('')}</tbody></table></div></details>`).join('')||'<p class="empty-inline">등록된 게시 관측 기록이 없습니다.</p>'}</section>`;
}
async function resumeSpec(sel,{force=false}={}){
  if(!sel)return {key:'resume',title:'작업 이어가기',html:head('이어 갈 대상을 고르세요',{lede:'대상을 고르면 그 일의 원문, 아직 적용하지 않은 참고카드, 작업본의 변경, 최근 검증을 한 화면에서 함께 읽습니다.'})+`<p class="hint">왼쪽 목록에서 고르거나 <kbd>J</kbd><kbd>K</kbd>로 오르내립니다.</p>`,crumbs:[],icon:'resume'};
  const target=(data.resumeTargets||[]).find(t=>t.id===sel);if(!target)return notFoundSpec('목록에 없는 작업 대상입니다.');
  const cached=resumeCache.get(sel),now=Date.now(),revision=data.revision;
  const fresh=cached&&cached.revision===revision&&now-cached.readAt>=0&&now-cached.readAt<60_000;
  const r=!force&&fresh?cached.value:await json('/api/resume?target='+encodeURIComponent(sel));
  if(force||!fresh)resumeCache.set(sel,{revision,readAt:Date.now(),value:r});
  const qastate={fresh:'현재 소스와 일치',stale:'소스가 바뀌어 다시 확인 필요',unavailable:'대조할 수 없음'},result={passed:'시험 통과',failed:'시험 실패',running:'실행 중'};
  const docs=r.documents.map(d=>docRow('#doc/'+encodeURIComponent(d.id),d).html).join('');
  const cards=r.cards.map(c=>`<article class="card-row"><p class="cr-h"><a href="#doc/${encodeURIComponent(c.id)}">${esc(c.title)}</a><small>${esc(c.when)}</small></p><p>${esc(c.summary)}</p>${c.request?`<details><summary>적용 요청문 읽기</summary><div class="md">${markup(c.request,c)}</div></details>`:''}</article>`).join('')||'<p class="empty-inline">이 대상의 미적용 카드가 없습니다.</p>';
  const pend=r.pending.map(i=>itemRow('activity',i).html),first=pend.slice(0,24).join(''),rest=pend.slice(24).join('');
  const g=r.git;
  const git=g.available?`<dl class="props">${prop('가지',g.branch)}${prop('기준',`<code>${esc(String(g.head||'').slice(0,12))}</code>`,true)}${g.upstream?prop(g.upstream.ref+' 대비',`앞섬 ${g.upstream.ahead}, 뒤처짐 ${g.upstream.behind}`):''}</dl><details><summary>변경 파일 ${g.changeCount}개${g.changeCount>g.changes.length?' 가운데 '+g.changes.length+'개':''}</summary><ul class="change-list">${g.changes.map(c=>`<li><code>${esc(c.status)}</code><span>${esc(c.file)}</span>${Number.isFinite(c.added)?`<small>추가 ${c.added}줄, 삭제 ${c.removed}줄</small>`:''}</li>`).join('')}</ul></details><h3 class="sub-h">최근 관련 커밋</h3><ul class="commits">${g.commits.map(c=>`<li><code>${esc(c.id)}</code><span>${esc(c.title)}</span><small>${esc(when(c.at))}</small></li>`).join('')}</ul>`:'<p class="empty-inline">Git 상태를 읽지 못했습니다.</p>';
  const qa=r.qa.map(q=>`<article class="qa"><p class="cr-h"><b>${esc(q.label)}</b><small>${esc(fmt(q.finishedAt||q.startedAt))}</small></p><p>${esc(result[q.status]||q.status)}, ${esc(qastate[q.freshness?.state]||'대조 미확인')}</p><small>${q.syntheticAccount?'합성 계정':'계정 종류는 해당 기록 확인'}, ${q.liveProviderCalls===false?'실제 공급자 호출 없음':'외부 호출 범위는 해당 기록 확인'}</small><details><summary>검증 근거 위치</summary><code class="evidence-path">${esc(q.manifest)}</code></details></article>`).join('')||'<p class="empty-inline">이 작업의 새 형식 검증 기록이 없습니다. 기존 QA 문서의 기록은 원문에서 확인하세요.</p>';
  const html=head(target.label,{lede:calm(r.coverage),meta:`<span>확인 ${esc(fmt(r.checkedAt))}</span><span>1분 안에는 같은 결과를 다시 쓰고, 새로 확인하면 바로 다시 읽습니다</span>`})
    +`<div class="resume-grid"><section class="d-sec"><div class="sec-h"><h2>이번 작업의 원문</h2><span class="sec-note">${r.documents.length}개</span></div><div class="rows-inline">${docs}</div></section><section class="d-sec"><div class="sec-h"><h2>아직 적용하지 않은 참고카드</h2><span class="sec-note">${r.cards.length}개</span></div>${cards}</section></div>`
    +`<section class="d-sec"><div class="sec-h"><h2>원문에 남은 일</h2><span class="sec-note">${r.pending.length}개, 원문 순서</span></div><div class="rows-inline">${first||'<p class="empty-inline">이 대상의 남은 일 기록이 없습니다.</p>'}</div>${rest?`<details class="more-rows"><summary>나머지 ${pend.length-24}개 보기</summary><div class="rows-inline">${rest}</div></details>`:''}</section>`
    +`<div class="resume-grid"><section class="d-sec"><h2>현재 작업본의 변경</h2><p class="note">${esc(calm(g.scope||''))}</p>${git}</section><section class="d-sec"><h2>최근 검증과 현재성</h2><p class="note">시험 통과와 현재 소스의 일치는 따로 확인합니다.</p>${qa}</section></div>`;
  const aside=group('이어가기',[['대상',target.label],['확인',fmt(r.checkedAt)],['원문',r.documents.length+'개'],['참고카드',r.cards.length+'개'],['남은 일',nf.format(r.pending.length)+'건'],...(g.available?[['변경 파일',g.changeCount+'개'],['가지',g.branch]]:[])]);
  return {key:'resume:'+sel,title:target.label,html,selection:true,crumbs:crumbsFor('resume'),icon:'folder',aside:{label:'이어가기',html:aside}};
}
// 줄 번호만 든 주소는 트랙이 한 장이던 때의 것이다. 그 기록을 찾지 못했다고 알린다.
const isItem=s=>/^(?:track[\w-]*:)?\d+$/.test(s);
async function buildDetail(r,{force=false}={}){
  const v=r.view,s=r.sel;
  if(v==='home'){if(!s)return boardSpec();if(isItem(s))return itemSpec('home',s);if(s.startsWith('task:'))return taskSpec('home',s);if(s.startsWith('feed:'))return feedSpec(+s.slice(5));if(s==='backup'||s==='preservation')return maintSpec(s);if(s.startsWith('doc:'))return docSpec(s.slice(4),{ctx:'home'});return notFoundSpec();}
  if(v==='pending'||v==='activity'){if(!s)return listSummarySpec(v);if(isItem(s))return itemSpec(v,s);if(v==='activity'&&s.startsWith('stage:'))return stageSpec(s.slice(6));return notFoundSpec();}
  if(v==='resume')return resumeSpec(s,{force});
  if(v==='doc'){const [id,...a]=s.split('/');return id?docSpec(id,{full:true,anchor:a.join('/')}):notFoundSpec();}
  const p=panelById(v);
  if(p){if(!s)return overviewSpec(p);if(isItem(s))return itemSpec(p.id,s);if(s.startsWith('task:'))return taskSpec(p.id,s);return docSpec(s,{ctx:p.id});}
  return notFoundSpec();
}

// ── 8. 틀 그리기 ──
function paintNav(r){
  const docPanel=r.view==='doc'?panelsUsing(r.sel.split('/')[0])[0]?.id:'';
  // 펼친 사이드바는 글자만 한 축에 둔다. 아이콘 줄로 접으면 네 보기는 아이콘, 분야와 고정은 짧은 영문 열쇠를 보인다.
  // 건수는 일이 쌓이는 두 보기에만 단다. 분야별 건수는 현황판의 분야 표에서 본다.
  const link=(href,lead,title,count,on,k,id)=>`<a class="side-link" href="${href}" title="${esc(title)}" data-k="${k}" data-id="${esc(id)}" data-title="${esc(title)}"${on?' aria-current="page"':''}>${lead}<span class="t">${esc(title)}</span>${count!==null&&count!==undefined?`<span class="n">${nf.format(count)}</span>`:''}</a>`;
  const key=k=>`<span class="key" aria-hidden="true">${esc(k)}</span>`;
  let h=link('#home',ic('grid'),'한눈에 보기',null,r.view==='home','nav','home')+link('#pending',ic('inbox'),'검토할 결정',data.pending.filter(isMine).length,r.view==='pending','nav','pending')+link('#activity',ic('list'),'업무 단계와 근거',data.pending.length,r.view==='activity','nav','activity')+link('#resume',ic('resume'),'작업 이어가기',null,r.view==='resume','nav','resume');
  const pinRows=pins.map(p=>{if(p.k==='panel'){const x=panelById(p.id);return x?link('#'+x.id,key(PANEL_KEY[x.id]||'DOC'),x.title,null,false,'panel',x.id):'';}const d=docMeta(p.id);return d?link('#doc/'+encodeURIComponent(d.id),key('DOC'),d.title,null,r.view==='doc'&&r.sel.split('/')[0]===d.id,'doc',d.id):'';}).join('');
  if(pinRows)h+=`<div class="side-head">고정</div>${pinRows}`;
  for(const g of GROUPS){const ps=data.panels.filter(p=>p.group===g);if(ps.length)h+=`<div class="side-head">${esc(g)}</div>`+ps.map(p=>link('#'+p.id,key(PANEL_KEY[p.id]||'DOC'),p.title,null,r.view===p.id||docPanel===p.id,'panel',p.id)).join('');}
  $('#nav').innerHTML=h;
}
function paintStatus(){
  const el=$('#status');if(!data){el.innerHTML=`<span class="${online?'sb-wait':'sb-off'}">${online?'원문 읽는 중':'연결 끊김'}</span>`;return;}
  const bad=data.documents.filter(d=>!d.available).length;
  el.innerHTML=`<span class="${stale&&online?'sb-wait':online?'sb-on':'sb-off'}">${!online?'연결 끊김':stale?'지난번에 읽은 내용, 새로 읽는 중':'원문 연결됨'}</span><span title="화면을 여는 동안 30초마다 새로 확인합니다">원문 읽음 <span class="num">${esc(fmt(data.readAt))}</span></span><span>원문 <span class="num">${nf.format(data.documents.length)}</span>개${bad?`, <span class="bad">연결 확인 필요 <span class="num">${bad}</span></span>`:''}</span><span>남은 일 <span class="num">${nf.format(data.pending.length)}</span></span><span class="sb-r"><span><kbd>Ctrl</kbd><kbd>K</kbd> 찾기</span><span><kbd>J</kbd><kbd>K</kbd> 고르기</span><span><kbd>Enter</kbd> 열기</span><span><kbd>[</kbd> 메뉴</span><span><kbd>?</kbd> 단축키</span></span>`;
}
function paintHistoryButtons(){const nav=window.navigation;if(!nav||!('canGoBack' in nav))return;$('#back').disabled=!nav.canGoBack;$('#fwd').disabled=!nav.canGoForward;}
function paintList(list){
  current.list=list;
  $('#lh-title').textContent=list.title;$('#lh-n').textContent=list.count!==undefined&&list.count!==null?nf.format(list.count):'';
  $('#lh-act').innerHTML=list.act||'';
  $('#lfilter').hidden=!list.filter;$('#lf-input').value=filters.get(list.key)||'';
  paintRows();
}
const rowHit=(x,q)=>x.q&&(x.q.includes(q)||choHit(x.q,q));
function paintRows(){
  const list=current.list;if(!list)return;const q=(filters.get(list.key)||'').trim().toLowerCase();let h='';
  for(const g of list.groups){
    const rows=q?g.rows.filter(x=>rowHit(x,q)):g.rows;
    if(q&&!rows.length)continue;
    // 접는 묶음의 머리에는 접기 단추와, 그 묶음의 모음 화면으로 가는 이름을 나란히 둔다. 거르는 중에는 모두 펼친다.
    const fk=list.key+'|'+(g.id||g.name||''),shut=Boolean(g.fold&&!q&&folded.has(fk));
    if(g.name){
      const inner=`${g.mark?`<i class="mark ${g.mark}"></i>`:''}<span class="gn">${esc(g.name)}</span>${g.count!==undefined||q?`<span class="n">${nf.format(q?rows.length:g.count)}</span>`:''}`;
      h+=g.fold?`<div class="grp g-fold${shut?' shut':''}" data-fold="${esc(fk)}"><button class="g-tog" type="button" aria-expanded="${!shut}" aria-label="${esc(g.name)} 묶음 ${shut?'펼치기':'접기'}" title="${shut?'펼치기':'접기'}">${ic('chev')}</button>${g.href?`<a class="g-a" href="${g.href}">${inner}</a>`:`<span class="g-a">${inner}</span>`}</div>`:`<div class="grp">${inner}</div>`;
    }
    if(shut)continue;
    h+=rows.map(x=>x.html).join('');
    if(!rows.length&&g.empty)h+=`<p class="empty">${esc(g.empty)}</p>`;
    if(g.more&&!q)h+=rowHtml({href:g.more.href,k:'more',title:g.more.label,cls:'one more',lead:ic('fwd')});
  }
  $('#rows').innerHTML=h||(q?`<p class="empty">「${esc(q)}」에 맞는 줄이 없습니다.</p>`:'');markCurrent();
}
function markCurrent(){const here=hereHref();for(const a of $$('#rows .row,#rows .g-a[href]')){if(safeDecode(a.getAttribute('href'))===here)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');}}
// 단계 모음을 열면 목록을 그 묶음 머리까지 내린다. 머리는 위에 붙어 있으므로 앞 형제들의 높이를 더해 제자리를 구한다.
function revealGroup(){const g=$('#rows .g-a[aria-current="true"]')?.closest('.grp');if(!g)return;let top=0;for(let el=g.previousElementSibling;el;el=el.previousElementSibling)top+=el.offsetHeight;$('#rows').scrollTop=top;}
function toggleFold(k){
  if(!k)return;folded.has(k)?folded.delete(k):folded.add(k);store.set('folded',[...folded]);
  const box=$('#rows'),top=box.scrollTop;paintRows();box.scrollTop=top;
  for(const g of $$('#rows .grp[data-fold]'))if(g.dataset.fold===k)g.querySelector('.g-tog')?.focus({preventScroll:true});
}
// 막대 길이와 몫은 화면 규칙(CSP) 때문에 HTML에 적지 않고, 그린 뒤 CSS 변수로 넣는다.
function sizeBars(root){for(const el of root.querySelectorAll('[data-grow]'))el.style.setProperty('--g',el.dataset.grow);for(const el of root.querySelectorAll('[data-ratio]'))el.style.setProperty('--r',el.dataset.ratio);}
let titleObs=null;
function paintDetail(spec){
  const crumbs=spec.crumbs||[];
  $('#dbar').className='dbar';
  $('#dbar').innerHTML=`<button class="ib db-back" type="button" data-act="mobile-back" aria-label="목록으로">${ic('back')}</button><span class="db-path">${crumbs.map(c=>c.href?`<a href="${c.href}">${esc(c.label)}</a>`:`<span>${esc(c.label)}</span>`).join('<span class="sep">/</span>')}${crumbs.length?'<span class="sep db-tsep">/</span>':''}<span class="db-t">${esc(spec.title||'')}</span></span><span class="db-act">${spec.actions||''}</span>`;
  const sc=$('#dscroll');sc.onscroll=null;sc.innerHTML=`<div class="dpad${spec.read?' read':''}">${spec.html}</div>`;sc.scrollTop=0;sizeBars(sc);
  titleObs?.disconnect();const t=$('#dscroll .d-title'),bar=$('#dbar');
  if(t){titleObs=new IntersectionObserver(([en])=>{bar.classList.toggle('show-title',!en.isIntersecting&&Boolean(en.rootBounds)&&en.boundingClientRect.top<en.rootBounds.top);},{root:sc,threshold:0});titleObs.observe(t);}
}
function paintLoading(r){
  if(r.view==='doc'){if(current.listKey!=='loading'){paintList({key:'toc-loading',title:'목차',groups:[{rows:[],empty:'목차를 읽고 있습니다.'}]});current.listKey='loading';}}
  else{const lk=listKeyFor(r,{});if(lk!==current.listKey){paintList(buildList(r,{}));current.listKey=lk;}else markCurrent();}
  paintDetail({title:'',crumbs:crumbsFor(r.view),html:'<div class="sk" aria-hidden="true"><i class="sk-t"></i><i class="sk-m"></i><i class="sk-s"></i><i></i><i></i><i class="sk-e"></i></div><p class="loading vh" role="status">원문을 읽고 있습니다.</p>'});current.detailKey='loading';
  if(r.sel)document.body.classList.add('m-detail');
}
function paintAside(spec){$('#aside').innerHTML=spec.aside?`<div class="ahead">속성</div><div class="abody">${spec.aside.html}</div>`:'';}
function scrollToAnchor(anchor){const t=document.getElementById('source-heading-'+anchorKey(safeDecode(anchor)));if(!t)return;for(let p=t.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;t.scrollIntoView({block:'start'});}
function spy(){
  const sc=$('#dscroll'),hs=$$('#dscroll .md h1,#dscroll .md h2,#dscroll .md h3,#dscroll .md h4');if(!hs.length)return;let raf=0;
  const mark=()=>{const top=sc.getBoundingClientRect().top+32;let cur=hs[0];for(const h of hs){if(h.getBoundingClientRect().top<=top)cur=h;else break;}const key=cur.id.replace(/^source-heading-/,'');let hit=null;for(const a of $$('#rows .row.toc')){if(a.dataset.key===key){a.setAttribute('aria-current','true');hit=a;}else a.removeAttribute('aria-current');}hit?.scrollIntoView({block:'nearest'});};
  sc.onscroll=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(mark);};mark();
}
function saveState(){return {hash:location.hash,rows:$('#rows').scrollTop,detail:$('#dscroll').scrollTop,aside:$('#aside').scrollTop,details:$$('#dscroll details').map(d=>[d.querySelector('summary')?.textContent||'',d.open]),inner:$$('#dscroll .table-scroll,#dscroll pre').map(el=>[el.scrollTop,el.scrollLeft])};}
function restoreState(s){
  if(s.hash!==location.hash)return;const ds=$$('#dscroll details'),used=new Set();
  for(const [sum,open] of s.details){const i=ds.findIndex((d,k)=>!used.has(k)&&(d.querySelector('summary')?.textContent||'')===sum);if(i>=0){used.add(i);ds[i].open=open;}}
  $$('#dscroll .table-scroll,#dscroll pre').forEach((el,i)=>{if(s.inner[i]){el.scrollTop=s.inner[i][0];el.scrollLeft=s.inner[i][1];}});
  $('#rows').scrollTop=s.rows;$('#dscroll').scrollTop=s.detail;$('#aside').scrollTop=s.aside;
}
const isMobile=()=>matchMedia('(max-width:760px)').matches;
function remember(spec){
  if(!spec.title||/^(nf|error):/.test(spec.key))return;const href=location.hash||'#home';
  const rec=store.get('recent',[]).filter(x=>x.href!==href);rec.unshift({href,title:spec.title,sub:(spec.crumbs||[]).map(c=>c.label).join(' / '),icon:spec.icon||'doc'});store.set('recent',rec.slice(0,8));
}

// ── 9. 그리기 ──
async function render({preserve=false,force=false}={}){
  if(!data)return;
  const number=++requestNumber,r=route(),saved=preserve?saveState():null;
  paintNav(r);paintStatus();paintHistoryButtons();
  // 0.14초 안에 못 그리면 목록과 읽는 중 표시를 먼저 바꾼다. 새로 확인하며 다시 그릴 때는 보던 내용을 그대로 둔다.
  const built=buildDetail(r,{force}).catch(errorSpec);
  let spec=await Promise.race([built,new Promise(res=>setTimeout(res,140,null))]);
  if(number!==requestNumber)return;
  if(!spec){if(!saved)paintLoading(r);spec=await built;if(number!==requestNumber)return;}
  const listKey=listKeyFor(r,spec);
  if(force||saved||listKey!==current.listKey){paintList(buildList(r,spec));current.listKey=listKey;}else markCurrent();
  if(!saved&&r.sel.startsWith('stage:'))revealGroup();
  const detailKey=spec.key+'|'+stamp,fresh=force||saved||detailKey!==current.detailKey;
  if(fresh){paintDetail(spec);current.detailKey=detailKey;}
  paintAside(spec);current.spec=spec;
  // 속성 칸은 하나를 골라 읽을 때만 연다. 현황판과 개요는 그 너비를 본문에 쓴다.
  document.body.classList.toggle('has-aside',Boolean(spec.aside&&!spec.wide));
  document.body.classList.toggle('m-detail',Boolean(spec.selection||(spec.defaultDetail&&!mobileList)));
  $('#tb-title').textContent=document.body.classList.contains('m-detail')?spec.title:'SYNK 운영 홈';
  document.title=(spec.title&&spec.key!=='board'?spec.title+' - ':'')+'SYNK 운영 홈';
  if(saved)restoreState(saved);
  spec.after?.();
  if(fresh&&!saved)remember(spec);
}

// ── 10. 손: 명령창, 단축키, 오른쪽 클릭, 되돌리기 알림, 고정, 너비, 바탕, 메뉴 ──
let lastUndo=null;
function toast(msg,{undo,ms=5000}={}){
  const el=document.createElement('div');el.className='toast';el.innerHTML=`<span>${esc(msg)}</span>${undo?'<button type="button" class="t-undo">되돌리기 <kbd>Ctrl</kbd><kbd>Z</kbd></button>':''}`;
  const box=$('#toasts');box.append(el);while(box.children.length>3)box.firstChild.remove();
  const done=()=>{el.remove();if(lastUndo===run)lastUndo=null;};
  const run=undo?()=>{undo();done();toast('되돌렸습니다.',{ms:2000});}:null;
  if(run){lastUndo=run;el.querySelector('.t-undo').onclick=run;}
  setTimeout(done,ms);
}
async function copyText(text,msg){
  try{await navigator.clipboard.writeText(text);}
  catch{const ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.className='offscreen';document.body.append(ta);ta.select();try{document.execCommand('copy');}catch{}ta.remove();}
  toast(msg||'복사했습니다.');
}
function setPins(next){pins=next;store.set('pins',pins);pinsVersion++;}
function togglePin(k,id,title){
  const before=pins.slice(),was=pinned(k,id);
  setPins(was?pins.filter(p=>!(p.k===k&&p.id===id)):[...pins,{k,id}]);
  const refreshPins=()=>{paintNav(route());for(const b of $$(`[data-act="pin"][data-k="${k}"]`))if(b.dataset.id===id){const on=pinned(k,id);b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));b.title=on?'사이드바 고정 풀기':'사이드바에 고정';b.textContent=pinLabel(on);}};
  refreshPins();
  toast(was?`${title}, 사이드바 고정을 풀었습니다.`:`${title}, 사이드바에 고정했습니다.`,{undo:()=>{setPins(before);refreshPins();}});
}
function setListWidth(w,save){const v=Math.round(Math.max(260,Math.min(560,w)));document.documentElement.style.setProperty('--list-w',v+'px');if(save)store.set('listW',v);return v;}
function resetListWidth(){const before=store.get('listW',360);setListWidth(360,true);toast('목록 너비를 처음대로 돌렸습니다.',{undo:()=>setListWidth(before,true)});}
const skin=()=>document.documentElement.dataset.skin==='light'?'light':'dark';
function applySkin(s){
  document.documentElement.dataset.skin=s;$('meta[name="color-scheme"]').setAttribute('content',s);
  const label=s==='dark'?'낮 화면으로':'밤 화면으로',b=$('#skin');b.innerHTML=ic(s==='dark'?'sun':'moon');b.title=label;b.setAttribute('aria-label',label);
  $('#logo').src=s==='dark'?'/asset/synk-logo-white':'/asset/synk-logo';
}
function toggleSkin(){const next=skin()==='dark'?'light':'dark';applySkin(next);store.set('skin',next);}
const effectiveSide=()=>store.get('side',null)||(innerWidth<=1080?'rail':'full');
function applySide(){
  const s=effectiveSide(),b=$('#menu');document.documentElement.dataset.side=s;
  if(isMobile()){b.innerHTML=ic('menu');b.setAttribute('aria-label','메뉴 열기');b.setAttribute('aria-expanded',String(document.body.classList.contains('side-open')));}
  else{b.innerHTML=ic('sidebar');b.setAttribute('aria-label',s==='full'?'메뉴 접기':'메뉴 펴기');b.setAttribute('aria-expanded',String(s==='full'));}
}
function openSide(){document.body.classList.add('side-open');$('#scrim').hidden=false;$('#menu').setAttribute('aria-expanded','true');}
function closeSide(){if(!document.body.classList.contains('side-open'))return;document.body.classList.remove('side-open');if(!pal.open)$('#scrim').hidden=true;$('#menu').setAttribute('aria-expanded','false');}
function toggleSide(){if(isMobile()){document.body.classList.contains('side-open')?closeSide():openSide();return;}store.set('side',effectiveSide()==='full'?'rail':'full');applySide();}
function mobileBack(){const r=route();mobileList=true;if(r.sel&&r.view!=='doc'){keepList=true;location.hash='#'+r.view;}else render();}

// 명령창(Ctrl K): 갈 곳, 원문, 명령, 본문에서 찾기. 고른 줄에만 설명을 붙인다.
const pal={open:false,items:[],sel:0,hits:[],hitQ:'',waiting:'',timer:0,back:null};
function paletteSources(){
  const sc=stageCounts(data.pending),navs=[{g:'이동',title:'한눈에 보기',href:'#home',icon:'grid'},{g:'이동',title:'검토할 결정',sub:nf.format(data.pending.filter(isMine).length)+'건',href:'#pending',icon:'inbox'},{g:'이동',title:'업무 단계와 근거',sub:nf.format(data.pending.length)+'건',href:'#activity',icon:'list'},{g:'이동',title:'작업 이어가기',href:'#resume',icon:'resume'},
    ...STAGES.map(s=>({g:'이동',title:s.word,sub:'업무 단계, '+nf.format(sc[s.key])+'건',href:'#activity/stage:'+s.key,icon:'list'})),
    ...data.panels.map(p=>({g:'이동',title:p.title,sub:calm(p.subtitle),href:'#'+p.id,icon:PANEL_ICON[p.id]||'doc'})),
    ...(data.resumeTargets||[]).map(t=>({g:'이동',title:t.label+' 이어가기',sub:'작업 이어가기',href:'#resume/'+t.id,icon:'folder'}))];
  const docs=[...new Map(data.documents.map(d=>[d.id,d])).values()].map(d=>({g:'원문',title:d.title,sub:d.file+(d.section?' 「'+d.section+'」':''),href:'#doc/'+encodeURIComponent(d.id),icon:'doc'}));
  const cmds=[{g:'명령',title:'새로 확인',sub:'원문과 감시 기록을 지금 다시 읽습니다',icon:'refresh',run:()=>refresh(true)},{g:'명령',title:skin()==='dark'?'낮 화면으로 바꾸기':'밤 화면으로 바꾸기',sub:'고른 바탕은 이 PC에 기억합니다',icon:skin()==='dark'?'sun':'moon',run:toggleSkin},{g:'명령',title:'메뉴 접기와 펴기',icon:'sidebar',key:'[',run:toggleSide},{g:'명령',title:'목록 너비 처음대로',icon:'columns',run:resetListWidth},{g:'명령',title:'단축키 보기',icon:'keys',key:'?',run:openKeys}];
  return {navs,docs,cmds};
}
function buildPalette(){
  if(!data)return;const q=$('#p-input').value.trim().toLowerCase(),{navs,docs,cmds}=paletteSources();let items;
  if(!q){const rec=store.get('recent',[]).filter(x=>x.href!==(location.hash||'#home')).slice(0,5).map(x=>({g:'최근 본 곳',title:x.title,sub:x.sub,href:x.href,icon:x.icon||'doc'}));items=[...rec,...navs.slice(0,4),...cmds];}
  else{
    const rank=arr=>arr.map(x=>({x,s:score(x.title,q)*2+score(x.sub||'',q)})).filter(o=>o.s>0).sort((a,b)=>b.s-a.s).map(o=>o.x);
    items=[...rank(navs).slice(0,8),...rank(docs).slice(0,8),...rank(cmds).slice(0,4)];
    if(pal.hitQ===q)items.push(...pal.hits.slice(0,12).map(h=>({g:'본문에서 찾기',title:h.title,sub:clip(String(h.snippet||''),140),href:'#doc/'+encodeURIComponent(h.id),icon:'search'})));
  }
  pal.items=items;pal.sel=Math.max(0,Math.min(pal.sel,items.length-1));
  let h='',last='';const counts=items.reduce((m,x)=>(m[x.g]=(m[x.g]||0)+1,m),{});
  items.forEach((x,i)=>{if(x.g!==last){h+=`<div class="p-grp" role="presentation">${esc(x.g)}<span class="n">${counts[x.g]}</span></div>`;last=x.g;}h+=`<div class="p-item" role="option" id="po-${i}" data-i="${i}" aria-selected="${i===pal.sel}">${ic(x.icon)}<span class="p-t">${esc(x.title)}</span><span class="p-d">${esc(x.sub||'')}</span>${x.key?`<kbd>${esc(x.key)}</kbd>`:''}</div>`;});
  if(q.length>=2&&pal.hitQ!==q)h+=`<div class="p-grp" role="presentation">본문에서 찾기<span class="n">찾는 중</span></div>`;
  if(!items.length&&!(q.length>=2&&pal.hitQ!==q))h=`<p class="p-empty">「${esc(q)}」에 맞는 것이 없습니다.</p>`;
  $('#p-list').innerHTML=h;$('#p-input').setAttribute('aria-activedescendant',items.length?'po-'+pal.sel:'');
  $('#po-'+pal.sel)?.scrollIntoView({block:'nearest'});
}
function selectPalette(i){pal.sel=i;for(const el of $$('#p-list .p-item'))el.setAttribute('aria-selected',String(+el.dataset.i===i));$('#p-input').setAttribute('aria-activedescendant','po-'+i);$('#po-'+i)?.scrollIntoView({block:'nearest'});}
function openPalette(){if(!data||pal.open)return;pal.open=true;pal.back=document.activeElement;pal.sel=0;$('#p-input').value='';$('#scrim').hidden=false;$('#palette').hidden=false;buildPalette();$('#p-input').focus();}
function closePalette(){if(!pal.open)return;pal.open=false;$('#palette').hidden=true;if(!document.body.classList.contains('side-open'))$('#scrim').hidden=true;clearTimeout(pal.timer);pal.back?.focus?.({preventScroll:true});}
function runPalette(i){const it=pal.items[i];if(!it)return;closePalette();if(it.run)it.run();else if(it.href){if(safeDecode(it.href)===hereHref()){mobileList=false;render();}else location.hash=it.href;}}
$('#p-input').addEventListener('input',()=>{
  pal.sel=0;buildPalette();clearTimeout(pal.timer);const q=$('#p-input').value.trim().toLowerCase();
  if(q.length<2||pal.hitQ===q)return;
  pal.timer=setTimeout(async()=>{pal.waiting=q;try{const hits=await json('/api/search?q='+encodeURIComponent(q));if(pal.waiting!==q||!pal.open)return;pal.hits=hits;pal.hitQ=q;const keep=pal.sel;buildPalette();selectPalette(Math.min(keep,pal.items.length-1));}catch{}},180);
});
$('#p-input').addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='ArrowDown'||(e.ctrlKey&&e.key==='n')){e.preventDefault();if(pal.items.length)selectPalette((pal.sel+1)%pal.items.length);}
  else if(e.key==='ArrowUp'||(e.ctrlKey&&e.key==='p')){e.preventDefault();if(pal.items.length)selectPalette((pal.sel-1+pal.items.length)%pal.items.length);}
  else if(e.key==='Enter'){e.preventDefault();runPalette(pal.sel);}
  else if(e.key==='Escape'){e.preventDefault();closePalette();}
  else if(e.key==='Tab')e.preventDefault();
});
$('#p-list').addEventListener('mousemove',e=>{const it=e.target.closest('.p-item');if(it&&+it.dataset.i!==pal.sel)selectPalette(+it.dataset.i);});
$('#p-list').addEventListener('click',e=>{const it=e.target.closest('.p-item');if(it)runPalette(+it.dataset.i);});

// 오른쪽 클릭(휴대폰은 길게 누르기) 메뉴
let menuFor=null;
function menuItems(el){
  const k=el.dataset.k,href=el.getAttribute('href'),title=el.dataset.title||el.textContent.trim(),id=el.dataset.id;
  const go=h=>()=>{if(safeDecode(h)===hereHref()){mobileList=false;render();}else location.hash=h;};
  const items=[{label:'열기',icon:'fwd',run:go(href)}];
  if(href?.startsWith('#'))items.push({label:'새 창에서 열기',icon:'open',run:()=>window.open(location.pathname+href,'_blank','noopener')});
  if(k==='doc')items.push({label:'원문 전체 읽기',icon:'book',run:go('#doc/'+encodeURIComponent(id))},{sep:true},{label:'경로 복사',icon:'copy',run:()=>copyText(el.dataset.path,'경로를 복사했습니다.')},{label:pinned('doc',id)?'고정 풀기':'사이드바에 고정',icon:'pin',run:()=>togglePin('doc',id,title)});
  if(k==='panel')items.push({sep:true},{label:pinned('panel',id)?'고정 풀기':'사이드바에 고정',icon:'pin',run:()=>togglePin('panel',id,title)});
  if(k==='item'){const item=data.pending.find(i=>i.ref===el.dataset.ref);items.push({label:'트랙 원문 열기',icon:'book',run:go('#doc/'+item.doc)},{sep:true},{label:'트랙 위치 복사',icon:'copy',run:()=>copyText(item.file+':'+item.line,'트랙 위치를 복사했습니다.')},{label:'제목 복사',icon:'copy',run:()=>copyText(title,'제목을 복사했습니다.')});}
  if(k==='task'||k==='toc')items.push({sep:true},{label:'제목 복사',icon:'copy',run:()=>copyText(title,'제목을 복사했습니다.')});
  return items;
}
function openMenu(el,x,y){
  const items=menuItems(el),m=$('#ctxmenu');menuFor={el,items};
  m.innerHTML=items.map((it,i)=>it.sep?'<hr>':`<button type="button" role="menuitem" data-i="${i}">${ic(it.icon)}<span>${esc(it.label)}</span></button>`).join('');
  m.hidden=false;const w=m.offsetWidth,h=m.offsetHeight;m.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';m.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
  m.querySelector('button')?.focus();
}
function closeMenu(refocus){if(!menuFor)return;const el=menuFor.el;menuFor=null;$('#ctxmenu').hidden=true;if(refocus)el?.focus?.({preventScroll:true});}
document.addEventListener('contextmenu',e=>{const el=e.target.closest('#rows .row,#nav .side-link,.frow');if(!el||el.dataset.k==='more'||el.dataset.k==='board')return;e.preventDefault();if(e.button===2)openMenu(el,e.clientX,e.clientY);else{const r=el.getBoundingClientRect();openMenu(el,r.left+24,r.bottom-6);}});
$('#ctxmenu').addEventListener('click',e=>{const b=e.target.closest('button[data-i]');if(!b||!menuFor)return;const it=menuFor.items[+b.dataset.i];closeMenu(false);it.run();});
$('#ctxmenu').addEventListener('keydown',e=>{const bs=$$('#ctxmenu button'),i=bs.indexOf(document.activeElement);if(e.key==='ArrowDown'){e.preventDefault();bs[(i+1)%bs.length]?.focus();}else if(e.key==='ArrowUp'){e.preventDefault();bs[(i-1+bs.length)%bs.length]?.focus();}else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();closeMenu(true);}});
document.addEventListener('pointerdown',e=>{if(menuFor&&!e.target.closest('#ctxmenu'))closeMenu(false);},true);
window.addEventListener('resize',()=>closeMenu(false));
// 길게 누르기: 손가락으로 0.5초 누르면 같은 메뉴를 연다.
let press=null;
document.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')return;const el=e.target.closest('#rows .row,#nav .side-link');if(!el||el.dataset.k==='more'||el.dataset.k==='board')return;press={el,x:e.clientX,y:e.clientY,fired:false,t:setTimeout(()=>{press.fired=true;openMenu(el,press.x,press.y);},520)};});
document.addEventListener('pointermove',e=>{if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>8){clearTimeout(press.t);if(!press.fired)press=null;}});
document.addEventListener('pointerup',()=>{if(press&&!press.fired){clearTimeout(press.t);press=null;}});
document.addEventListener('click',e=>{if(press?.fired){e.preventDefault();e.stopPropagation();press=null;}},true);

// 줄 고르기: J K 또는 위아래 글쇠. 고른 줄은 바로 자세히에 그려진다.
function move(d){
  const rows=$$('#rows .row:not(.more)');if(!rows.length)return;
  let i=rows.findIndex(a=>a.getAttribute('aria-current')==='true');
  // 단계 묶음 머리를 고른 상태라면 아래로는 그 묶음의 첫 줄, 위로는 앞 묶음의 끝 줄로 간다.
  if(i<0){const g=$('#rows .g-a[aria-current="true"]');if(g){const n=rows.findIndex(r=>g.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING);if(n>=0)i=d>0?n-1:n;}}
  i=i<0?(d>0?0:rows.length-1):Math.max(0,Math.min(rows.length-1,i+d));
  const row=rows[i],href=row.getAttribute('href');
  if(safeDecode(href)!==hereHref()){history.replaceState(null,'',href);mobileList=false;render();}
  else markCurrent();
  row.setAttribute('aria-current','true');row.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});
}
const inList=t=>t===document.body||Boolean(t.closest?.('#list,#sidebar'));
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  const k=e.key,mod=e.ctrlKey||e.metaKey;
  if(!$('#keys').hidden){if(k==='Escape'||k==='?'){e.preventDefault();closeKeys();}else if(k==='Tab')e.preventDefault();return;}
  if(mod&&!e.altKey&&!e.shiftKey&&k.toLowerCase()==='k'){e.preventDefault();pal.open?closePalette():openPalette();return;}
  if(pal.open||menuFor)return;
  const t=e.target,field=t.closest?.('input,textarea,select,[contenteditable="true"]');
  if(mod&&!e.altKey&&k.toLowerCase()==='z'&&lastUndo&&!field){e.preventDefault();lastUndo();return;}
  if(field){
    if(t.id!=='lf-input')return;
    if(k==='Escape'){e.preventDefault();if(t.value){t.value='';filters.delete(current.list?.key);paintRows();}else t.blur();}
    else if(k==='ArrowDown'){e.preventDefault();move(1);}
    else if(k==='Enter'){e.preventDefault();($('#rows .row[aria-current="true"]')||$('#rows .row'))?.click();}
    return;
  }
  if(mod||e.altKey)return;
  if(k==='/'){e.preventDefault();openPalette();}
  else if(k==='?'){e.preventDefault();openKeys();}
  else if(k==='j'||k==='J'||(k==='ArrowDown'&&inList(t))){e.preventDefault();move(1);}
  else if(k==='k'||k==='K'||(k==='ArrowUp'&&inList(t))){e.preventDefault();move(-1);}
  else if(k==='['){e.preventDefault();toggleSide();}
  else if(k==='Enter'&&t.matches?.('#rows .row[aria-current="true"]')){
    e.preventDefault();const id=t.dataset.id;
    if(t.dataset.k==='doc'&&id&&route().view!=='doc')location.hash='#doc/'+encodeURIComponent(id);else{mobileList=false;render();$('#dscroll').focus({preventScroll:true});}
  }
  else if(k==='Escape'){if(document.body.classList.contains('side-open'))closeSide();else if(isMobile()&&document.body.classList.contains('m-detail'))mobileBack();}
});

// 그 밖의 손
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const act=b.dataset.act;
  if(act==='copy'){e.preventDefault();copyText(b.dataset.arg,b.dataset.msg);}
  else if(act==='pin'){e.preventDefault();togglePin(b.dataset.k,b.dataset.id,b.dataset.title);}
  else if(act==='mobile-back'){e.preventDefault();mobileBack();}
});
$('#rows').addEventListener('click',e=>{
  const t=e.target.closest('.g-tog');if(t){e.preventDefault();toggleFold(t.parentElement.dataset.fold);return;}
  const a=e.target.closest('a.row,a.g-a');if(a&&safeDecode(a.getAttribute('href'))===hereHref()){e.preventDefault();mobileList=false;render();}
});
$('#nav').addEventListener('click',e=>{const a=e.target.closest('a');if(a&&safeDecode(a.getAttribute('href'))===hereHref()){e.preventDefault();closeSide();mobileList=false;render();}});
let filterTimer=0;
$('#lf-input').addEventListener('input',e=>{const k=current.list?.key;if(!k)return;if(e.target.value)filters.set(k,e.target.value);else filters.delete(k);clearTimeout(filterTimer);filterTimer=setTimeout(paintRows,90);});
$('#find').addEventListener('click',openPalette);
$('#menu').addEventListener('click',toggleSide);
$('#skin').addEventListener('click',toggleSkin);
$('#back').addEventListener('click',()=>history.back());
$('#fwd').addEventListener('click',()=>history.forward());
$('#scrim').addEventListener('click',()=>{closePalette();closeSide();closeKeys();});
$('#keys-x').addEventListener('click',closeKeys);
$('#skip').addEventListener('click',()=>$('#dscroll').focus());
$('#refresh').addEventListener('click',()=>refresh(true));
const grip=$('#grip');
grip.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;e.preventDefault();grip.setPointerCapture(e.pointerId);const x0=e.clientX,w0=$('#list').getBoundingClientRect().width;
  grip.classList.add('is-drag');document.body.classList.add('resizing');
  const mv=ev=>setListWidth(w0+ev.clientX-x0,false),up=ev=>{setListWidth(w0+ev.clientX-x0,true);grip.classList.remove('is-drag');document.body.classList.remove('resizing');grip.removeEventListener('pointermove',mv);grip.removeEventListener('pointerup',up);};
  grip.addEventListener('pointermove',mv);grip.addEventListener('pointerup',up);
});
grip.addEventListener('dblclick',resetListWidth);
grip.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setListWidth($('#list').getBoundingClientRect().width+(e.key==='ArrowLeft'?-16:16),true);}});
window.addEventListener('hashchange',()=>{closeMenu(false);closeSide();mobileList=keepList;keepList=false;render();});

// 막대 조각에 손을 올리면 그 조각의 이름과 건수를 띄운다. 손가락으로 누를 때는 띄우지 않는다.
const tip=$('#tip');let tipFor=null;
function hideTip(){tipFor=null;tip.hidden=true;}
document.addEventListener('pointerover',e=>{
  if(e.pointerType==='touch')return;const el=e.target.closest?.('[data-tip]');if(el===tipFor)return;if(!el){hideTip();return;}
  tipFor=el;tip.textContent=el.dataset.tip;tip.hidden=false;
  const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.round(Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2)))+'px';
  tip.style.top=Math.round(r.top-h-8<8?r.bottom+8:r.top-h-8)+'px';
});
document.documentElement.addEventListener('pointerleave',hideTip);
document.addEventListener('scroll',hideTip,true);

// 단축키 안내(?): 이 화면에서 쓰는 글쇠를 한곳에 모은다.
const KEYS=[['고르기와 열기',[['J','다음 줄'],['K','이전 줄'],['Enter','고른 줄 열기'],['Shift F10','고른 줄의 바로 할 일']]],['찾기와 이동',[['Ctrl K|/','명령창'],['Alt ←','뒤로'],['Alt →','앞으로'],['Esc','거르기 지우기, 창 닫기']]],['보기',[['[','메뉴 접기와 펴기'],['?','이 안내']]],['되돌리기',[['Ctrl Z','알림에 뜬 일 되돌리기']]]];
const keyChips=k=>k.split('|').map(alt=>alt.split(' ').map(x=>`<kbd>${esc(x)}</kbd>`).join('')).join('<span class="or">또는</span>');
let keysBack=null;
function openKeys(){
  if(!$('#keys').hidden)return;if(pal.open)closePalette();closeMenu(false);keysBack=document.activeElement;
  $('#keys-body').innerHTML=KEYS.map(([g,rows])=>`<section><h3>${esc(g)}</h3><dl>${rows.map(([k,v])=>`<dt>${keyChips(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>`).join('');
  $('#scrim').hidden=false;$('#keys').hidden=false;$('#keys-x').focus();
}
function closeKeys(){if($('#keys').hidden)return;$('#keys').hidden=true;if(!document.body.classList.contains('side-open')&&!pal.open)$('#scrim').hidden=true;keysBack?.focus?.({preventScroll:true});}

// ── 11. 갱신 ──
// 서버가 원문 전체를 읽는 데 몇 초가 걸린다. 마지막으로 읽은 내용을 이 PC의 브라우저 저장소에 두었다가 화면을 열자마자 보이고, 새 내용이 오면 바꾼다.
const SNAP='ops-home-state-v2';let stale=false,snapRevision='',snapAt=0;
async function loadSnapshot(){try{if(!('caches' in window))return null;const r=await (await caches.open(SNAP)).match('/api/state');return r?await r.json():null;}catch{return null;}}
async function saveSnapshot(text,revision){try{if(!('caches' in window)||(revision===snapRevision&&Date.now()-snapAt<300_000))return;await (await caches.open(SNAP)).put('/api/state',new Response(text,{headers:{'content-type':'application/json; charset=utf-8'}}));snapRevision=revision;snapAt=Date.now();}catch{}}
let busy=0;
async function refresh(force=false){
  busy++;$('#refresh').classList.add('is-busy');
  try{
    const res=await fetch('/api/state',{cache:'no-store'}),text=await res.text(),next=JSON.parse(text);
    if(!res.ok)throw new Error(next.error||'연결 확인이 필요합니다');
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const changed={source:!data||data.revision!==next.revision,runtime:!data||!same(data.runtime,next.runtime)||!same(data.otherRuntimes,next.otherRuntimes),maintenance:!data||!same(data.maintenance,next.maintenance),operations:!data||!same(data.operations,next.operations),performance:!data||!same(data.performance,next.performance)};
    const wasOffline=!online,wasStale=stale;data=next;online=true;stale=false;reindex();if(wasOffline)toast('다시 연결했습니다.');
    const r=route(),pane=r.view==='doc'?r.sel.split('/')[0]:r.view;
    if(changed.source)documentCache.clear();
    if(wasStale||changed.source||changed.operations||force||(r.view==='resume'&&r.sel)||(changed.maintenance&&r.view==='home')||(changed.performance&&['marketing','channel-results'].includes(pane))||(changed.runtime&&['home','workflow'].includes(r.view))){stamp++;await render({preserve:!initial,force});initial=false;}
    else{paintNav(r);paintStatus();}
    saveSnapshot(text,next.revision);
  }catch{
    const was=online;online=false;paintStatus();if(!data)$('#dscroll').innerHTML='<div class="dpad">'+head('원문 연결을 확인해 주세요',{lede:'서버에 닿지 않습니다. 바탕화면의 SYNK 운영 홈을 다시 열어 주세요.'})+'</div>';
    if(was)toast('갱신하지 못했습니다. 마지막으로 읽은 내용입니다. 바탕화면의 SYNK 운영 홈을 다시 열어 주세요.',{ms:8000});
  }finally{if(--busy<=0){busy=0;$('#refresh').classList.remove('is-busy');}}
}

applySkin(store.get('skin','dark')==='light'?'light':'dark');applySide();
{const w=store.get('listW',null);if(Number.isFinite(w))setListWidth(w,false);}
paintStatus();
matchMedia('(max-width:1080px)').addEventListener('change',applySide);
matchMedia('(max-width:760px)').addEventListener('change',()=>{closeSide();applySide();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden&&!pal.open)refresh();},30000);
loadSnapshot().then(async snap=>{if(!snap||data||!Array.isArray(snap.panels))return;data=snap;stale=true;reindex();stamp++;await render();initial=false;});
refresh();
