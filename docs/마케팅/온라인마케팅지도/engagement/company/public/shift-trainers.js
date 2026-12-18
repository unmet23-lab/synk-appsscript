'use strict';
// ACADEMY 강사(12-18): 강사 명부와 강사 모집 공고를 한 화면의 두 탭으로 본다.
// 설계: docs/SHIFT/강사관리와_모집공고_설계_20261218.md 3~5절. 관리자만, 체험 화면 밖에서만 연다(서버 shift-trainers-routes.mjs, workspace-access.js와 같은 관문).
// 짜임은 사무실(marin-home.js)의 목록, 자세히, 맥락 칸 클래스를 쓰고, 아이디(tr-)와 단추 동작(data-tr-action), 단축키 처리는 이 화면 것으로 따로 둔다.
// 공고와 강사를 견주는 일은 이 브라우저 안에서만 한다. 강사 정보는 수집 서버나 외부 AI로 보내지 않는다.

const TR_STAGES=[['lead','대표 강사'],['active','활동 중'],['assignable','배정 후보'],['training','양성 중'],['candidate','후보'],['resting','쉬는 중'],['ended','끝남']];
const TR_STAGE_TONE={lead:'ink',active:'green',assignable:'green',training:'amber',candidate:'amber',resting:'faint',ended:'faint'};
const TR_KINDS=[['staff','소속'],['freelance','외부 강사'],['trainee','양성생']];
const TR_SUBJECTS=[['ai-basics','AI 특강'],['docs','AI 문서와 보고서'],['automation','AI 업무 자동화'],['nocode','바이브코딩'],['video','AI 영상'],['marketing','가게 홍보물과 SNS'],['literacy','AI 리터러시와 진로'],['startup','창업과 사업계획서'],['digital','디지털 기초와 스마트폰']];
const TR_LEVELS=[['can','가르칠 수 있음'],['assignable','배정 후보'],['certified','인정 강사']];
const TR_AUDIENCES=[['office','직장인'],['public','공공기관'],['owner','소상공인'],['senior','어르신'],['youth','청소년'],['college','대학생']];
const TR_REGIONS=[['seoul','서울'],['busan','부산'],['daegu','대구'],['incheon','인천'],['gwangju','광주'],['daejeon','대전'],['ulsan','울산'],['sejong','세종'],['gyeonggi','경기'],['gangwon','강원'],['chungbuk','충북'],['chungnam','충남'],['jeonbuk','전북'],['jeonnam','전남'],['gyeongbuk','경북'],['gyeongnam','경남'],['jeju','제주'],['online','온라인']];
const TR_EVAL_KINDS=[['demo','시범 수업'],['class','실제 수업'],['review','검토']];
const TR_CONSENTS=[['unknown','모름'],['agreed','받음'],['withdrawn','거둠']];
const TR_FILTERS=[['all','전체'],['active','활동'],['growing','양성'],['paused','멈춤'],['archived','보관']];
const TR_FILTER_STAGES={active:['lead','active','assignable'],growing:['training','candidate'],paused:['resting','ended']};
const TR_PVIEWS=[['new','새로 들어옴'],['decided','판단함'],['filtered','걸러짐'],['expired','지남']];
const TR_DECISIONS=['써 볼 것','써 봄','보류','안 씀'];
const TR_STATUS_TO={'써 볼 것':'「써 볼 것」으로','써 봄':'「써 봄」으로','보류':'「보류」로','안 씀':'「안 씀」으로'};
const TR_TAKE=[['where','어디에'],['how','어떻게'],['gain','얻는 것'],['cost','드는 일'],['risk','걸리는 것']];
const TR_WHO={gpt:'GPT',grok:'그록',gemini:'Gemini',muse:'Muse',claude:'Claude'};
const TR_COUNTED=['lead','active','assignable'],TR_GROWING=['training','candidate'];
const TR_ROW_LIMITS={links:6,history:200,evaluations:100};
const TR_STALE_MS=60000;
const TR_FIELD_LABELS={name:'이름',stage:'단계',kind:'소속',cohort:'기수',phone:'전화',email:'이메일',homeRegion:'사는 지역',regions:'출강 지역',subjects:'과목',audiences:'가르쳐 본 대상',feeWish:'희망 강사료',feeNote:'강사료 메모',availability:'가능한 시간',career:'경력',credentials:'자격과 인증',links:'링크',history:'강의 이력',evaluations:'평가',nextAction:'다음 할 일',consent:'동의 상태',consentAt:'동의 확인한 날',note:'메모'};
const TR_EDIT_FIELDS=Object.keys(TR_FIELD_LABELS);

// 견주기(설계 4절 견주기 표): 공고의 제목, 모집 분야, 요약에 이 낱말이 하나라도 있으면 그 과목이다. 빈칸을 지우고 소문자로 본다.
const TR_SUBJECT_WORDS={
  'ai-basics':['생성형','챗gpt','chatgpt','챗지피티','인공지능','ai활용','ai기초','ai특강','ai교육','ai입문','프롬프트'],
  docs:['문서','보고서','엑셀','파워포인트','ppt','오피스','업무효율'],
  automation:['자동화','rpa','노션','워크플로'],
  nocode:['바이브코딩','노코드','코딩','앱만들기','프로그래밍'],
  video:['영상','유튜브','숏폼','릴스'],
  marketing:['홍보','마케팅','sns','인스타그램','블로그','상세페이지'],
  literacy:['리터러시','진로','ai윤리','디지털시민'],
  startup:['창업','사업계획서','소상공인','스타트업'],
  digital:['디지털','스마트폰','키오스크','컴퓨터기초','정보화'],
};
// 시도 열일곱의 별칭(광주는 조각 안의 「경기」 여부로 따로 가른다)
const TR_SIDO=[['seoul',/서울/],['busan',/부산/],['daegu',/대구/],['incheon',/인천/],['daejeon',/대전/],['ulsan',/울산/],['sejong',/세종/],['gyeonggi',/경기/],['gangwon',/강원/],['chungbuk',/충북|충청북/],['chungnam',/충남|충청남/],['jeonbuk',/전북|전라북/],['jeonnam',/전남|전라남/],['gyeongbuk',/경북|경상북/],['gyeongnam',/경남|경상남/],['jeju',/제주/]];

const trainers={userId:null,tab:'roster',
  // epoch: 화면에서 바꿀 때마다 오른다. 받는 사이에 오르면 받은 옛 목록을 버리고 다시 받는다. again: 받는 중에 다시 받기를 부탁받음
  roster:{items:[],archivedCount:0,total:0,limit:300,loaded:false,loading:false,error:'',loadedAt:0,epoch:0,again:false},
  archived:{items:[],loaded:false,loading:false,error:'',loadedAt:0,epoch:0,again:false},
  board:{data:null,loaded:false,loading:false,error:'',loadedAt:0,epoch:0,again:false},
  filter:'all',query:'',sel:'',edit:null,pview:'new',pquery:'',psel:'',
  busy:new Set(),detail:false,mainTop:null,scroll:{},request:0,menu:null,menuFor:null,focus:'',pending:null,
  // undo: 지금 떠 있는 「보관했어요, 되돌리기」 알림이 가리키는 강사({id, run})
  undo:null};

function trLabel(list,key){return (list.find(([id])=>id===key)||[])[1]||String(key??'');}
// 표준 전역 escape(주소 인코딩)에 기대지 않고 다섯 글자를 직접 바꾼다(12-18 화면 검수 B13)
function trEsc(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);}
function trGlyph(name){return typeof workspaceShellGlyph==='function'?workspaceShellGlyph(name):'';}
function trNorm(text){return String(text??'').toLowerCase().replace(/\s+/g,'');}
function trIsDay(value){return /^\d{4}-\d\d-\d\d$/.test(String(value??''));}
function trToday(now=Date.now()){return new Date(now+9*3600000).toISOString().slice(0,10);}
function trDaysBetween(from,to){return Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);}
function trAddMonths(day,months){
  const [y,m,d]=day.split('-').map(Number),first=new Date(Date.UTC(y,m-1+months,1));
  const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  first.setUTCDate(Math.min(d,last));return first.toISOString().slice(0,10);
}
function trDayText(day,today=trToday()){
  if(!trIsDay(day))return '';
  const diff=trDaysBetween(today,day);
  if(diff===0)return '오늘';if(diff===1)return '내일';if(diff===-1)return '어제';
  const [y,m,d]=day.split('-').map(Number);
  return y===Number(today.slice(0,4))?`${m}월 ${d}일`:`${y}년 ${m}월 ${d}일`;
}
function trFullDay(day){if(!trIsDay(day))return '';const [y,m,d]=day.split('-').map(Number);return `${y}년 ${m}월 ${d}일`;}
function trAgo(iso,now=Date.now()){
  const at=Date.parse(iso||'');if(!Number.isFinite(at))return '';
  const minutes=Math.max(0,Math.round((now-at)/60000));
  if(minutes<1)return '방금';if(minutes<60)return `${minutes}분 전에`;
  const hours=Math.round(minutes/60);return hours<48?`${hours}시간 전에`:`${Math.round(hours/24)}일 전에`;
}
// 날짜만 있는 글(2026-12-18)은 UTC 0시로 읽혀 없는 9시가 붙으므로 날짜만 보인다(12-18 화면 검수 B7)
function trWhen(iso){if(trIsDay(iso))return trFullDay(iso);const at=Date.parse(iso||'');if(!Number.isFinite(at))return '';const kst=new Date(at+9*3600000).toISOString();return `${trFullDay(kst.slice(0,10))} ${kst.slice(11,16)}`;}
function trMoney(value){return Number.isFinite(value)?`${Number(value).toLocaleString('ko-KR')}원`:'';}
function trUuid(){
  if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const bytes=new Uint8Array(16);
  if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function')crypto.getRandomValues(bytes);else for(let i=0;i<16;i++)bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=bytes[6]&15|64;bytes[8]=bytes[8]&63|128;
  const hex=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

// ── 견주기(브라우저 안에서만) ──
function trFact(row,label){const fact=(Array.isArray(row?.facts)?row.facts:[]).find(item=>item&&item.label===label);return fact?String(fact.value??'').trim():'';}
function trPostingSubjects(row){
  const text=trNorm([row?.title,trFact(row,'모집 분야'),row?.summary].map(value=>String(value??'')).join(' '));
  return TR_SUBJECTS.map(([key])=>key).filter(key=>(TR_SUBJECT_WORDS[key]||[]).some(word=>text.includes(word)));
}
// 지역 글은 쉼표, 가운뎃점, 빗금, 「및」으로 나눈 조각마다 읽는다. 「광주」는 그 조각에 「경기」가 있으면 경기, 없으면 광주광역시다.
// 강의 방식에 온라인, 비대면, 화상이 있거나 지역이 「온라인」이면 출강 지역에 online이 있는 강사도 맞는다.
// 「혼합」은 온라인 수업과 대면 수업이 섞인 것이라 지역이 맞는 강사와 online 강사를 모두 센다(셋째 회차 검수).
function trPostingPlace(row){
  const raw=trFact(row,'지역'),mode=trFact(row,'강의 방식'),onlineMode=/온라인|비대면|화상|혼합/.test(mode);
  const pieces=raw.split(/[,\uff0c\u3001\u00b7\u318d\u30fb/]|및/).map(piece=>piece.trim()).filter(Boolean);
  if(!pieces.length||pieces.some(piece=>/전국/.test(piece)))return {any:true,unknown:false,sidos:[],online:onlineMode,mode};
  const sidos=new Set();let onlineRegion=false;
  for(const piece of pieces){
    if(/온라인|비대면/.test(piece))onlineRegion=true;
    for(const [key,pattern] of TR_SIDO)if(pattern.test(piece))sidos.add(key);
    if(/광주/.test(piece))sidos.add(/경기/.test(piece)?'gyeonggi':'gwangju');
  }
  if(!sidos.size&&!onlineRegion)return {any:true,unknown:true,sidos:[],online:onlineMode,mode};
  return {any:false,unknown:false,sidos:TR_REGIONS.map(([key])=>key).filter(key=>sidos.has(key)),online:onlineMode||onlineRegion,mode};
}
function trRegionPass(trainer,place){
  if(place.any)return true;
  const regions=Array.isArray(trainer?.regions)?trainer.regions:[];
  if(place.sidos.some(key=>regions.includes(key)))return true;
  return Boolean(place.online)&&regions.includes('online');
}
// 인정 기간 글: 받은 날과 끝나는 날 가운데 적힌 것만으로 쓴다(한쪽이 비어도 「부터 까지」가 되지 않게, 12-18 화면 검수 B9)
function trCertSpan(subject){const from=trFullDay(subject?.certifiedAt),to=trFullDay(subject?.expiresAt);return from&&to?`${from}부터 ${to}까지`:from?`${from}부터`:to?`${to}까지`:'';}
function trCertExpired(subject,today=trToday()){return subject?.level==='certified'&&trIsDay(subject.expiresAt)&&subject.expiresAt<today;}
// 'ok' 맞음 · 'expired' 인정이 끝난 과목으로만 맞음 · '' 안 맞음. 공고의 과목을 알아보지 못하면 과목 조건을 걸지 않는다.
function trSubjectState(trainer,keys,today=trToday()){
  if(!keys.length)return 'ok';
  let expired=false;
  for(const subject of Array.isArray(trainer?.subjects)?trainer.subjects:[]){
    if(!keys.includes(subject?.key))continue;
    if(trCertExpired(subject,today)){expired=true;continue;}
    return 'ok';
  }
  return expired?'expired':'';
}
// 세는 강사는 보관하지 않은 lead, active, assignable. training과 candidate는 「양성 중」, 인정이 끝난 과목으로만 맞는 강사는 「인정 만료」로 따로 둔다.
function trMatchPosting(row,items,today=trToday()){
  const keys=trPostingSubjects(row),place=trPostingPlace(row),out={keys,place,counted:[],growing:[],expired:[]};
  for(const trainer of Array.isArray(items)?items:[]){
    if(!trainer||trainer.archived)continue;
    const counted=TR_COUNTED.includes(trainer.stage),growing=TR_GROWING.includes(trainer.stage);
    if(!counted&&!growing||!trRegionPass(trainer,place))continue;
    const subject=trSubjectState(trainer,keys,today);
    if(subject==='ok')(counted?out.counted:out.growing).push(trainer);
    else if(subject==='expired')out.expired.push(trainer);
  }
  return out;
}
function trPostView(row){if(row?.decision)return 'decided';const status=row?.screen?.status;return status==='filtered'?'filtered':status==='expired'?'expired':'new';}
// 강사 한 사람에게 어울리는 공고: 걸러지거나 지난 공고, 「안 씀」, 과목을 알아보지 못한 공고, 마감 없는 정정 공지는 빼고 마감이 가까운 순(상시 모집은 뒤)
function trTrainerPostings(trainer,rows,today=trToday()){
  if(!trainer||trainer.archived)return [];
  const key=row=>trIsDay(row.deadline)?row.deadline:'9999-12-31';
  return (Array.isArray(rows)?rows:[]).filter(row=>{
    const view=trPostView(row);
    if(view==='filtered'||view==='expired'||row.decision?.status==='안 씀'||trIsNotice(row))return false;
    if(trIsDay(row.deadline)&&row.deadline<today)return false;
    const keys=trPostingSubjects(row);
    return keys.length>0&&trRegionPass(trainer,trPostingPlace(row))&&trSubjectState(trainer,keys,today)==='ok';
  }).sort((a,b)=>key(a).localeCompare(key(b))||String(b.firstSeenAt||'').localeCompare(String(a.firstSeenAt||'')));
}
// 마감이 없는데 「바뀐 점」이 있는 공고(따로 올라온 취소 · 조기 마감 · 분야 추가 공지)는 열린 모집인지 닫힌 모집인지 가를 수 없어 「정정 공지」로 보이고
// 강사 견주기에서 뺀다(12-18 수집 서버 c 검수 GA2). 마감이 있으면 바뀐 점이 있어도 마감대로 보인다.
function trIsNotice(row){return !trIsDay(row?.deadline)&&Boolean(trFact(row,'바뀐 점'));}
function trDue(deadline,today=trToday(),notice=false){
  if(!trIsDay(deadline))return notice?{text:'정정 공지',kind:'note'}:{text:'상시 모집',kind:'open'};
  const left=trDaysBetween(today,deadline);
  if(left<0)return {text:'마감 지남',kind:'past'};
  if(left===0)return {text:'오늘 마감',kind:'soon'};
  return {text:`D-${left}`,kind:left<=3?'soon':'later'};
}

// ── 상태와 관문 ──
function trainersAllowed(){
  if(typeof state==='undefined'||!state.user)return false;
  if(typeof isAdmin!=='function'||!isAdmin())return false;
  if(typeof isDemoMode==='function'&&isDemoMode())return false;
  return typeof waViewAllowed!=='function'||waViewAllowed('trainers');
}
function trainersSync(){
  const id=typeof state!=='undefined'?state.user?.id||null:null;
  if(trainers.userId===id)return;
  trainers.userId=id;trainers.request++;
  Object.assign(trainers.roster,{items:[],archivedCount:0,total:0,limit:300,loaded:false,loading:false,error:'',loadedAt:0,again:false});
  Object.assign(trainers.archived,{items:[],loaded:false,loading:false,error:'',loadedAt:0,again:false});
  Object.assign(trainers.board,{data:null,loaded:false,loading:false,error:'',loadedAt:0,again:false});
  Object.assign(trainers,{filter:'all',query:'',sel:'',edit:null,pview:'new',pquery:'',psel:'',detail:false,mainTop:null,scroll:{},focus:'',pending:null,undo:null});
  trainers.busy.clear();trMenuClose();
}
function trainersSelectTab(section){
  trainersSync();
  if(section!=='roster'&&section!=='postings'||trainers.tab===section)return;
  const go=()=>{trainers.tab=section;trainers.detail=false;trJumpTop();trKeepSelection();};
  if(!trDirty()){trainers.edit=null;go();return;}
  // 명령창이나 주소로 탭을 바꿔도 고치던 글이 있으면 먼저 묻고, 답할 때까지 명부의 편집 칸에 머문다(12-18 화면 검수 B1)
  trGuard(()=>{go();if(typeof render==='function')render();});
}
function trErrorText(error,fallback){
  if(error?.status===401)return '다시 로그인해 주세요.';
  if(error?.status===403)return '회사 관리자만 볼 수 있어요.';
  return String(error?.message||fallback);
}
function trBoardRows(){return Array.isArray(trainers.board.data?.rows)?trainers.board.data.rows:[];}
function trFind(id){return trainers.roster.items.find(item=>item.id===id)||trainers.archived.items.find(item=>item.id===id)||null;}
function trPostFind(id){return trBoardRows().find(row=>row.id===id)||null;}
function trSortItems(items){
  const order=key=>TR_STAGES.findIndex(([id])=>id===key);
  return items.sort((a,b)=>order(a.stage)-order(b.stage)||String(a.name).localeCompare(String(b.name),'ko')||String(a.id).localeCompare(String(b.id)));
}
function trTouch(list){for(const part of [trainers.roster,trainers.archived])if(part.items===list)part.epoch++;}
function trUpsert(list,item){const at=list.findIndex(row=>row.id===item.id);if(at<0)list.push(item);else list[at]=item;trSortItems(list);trTouch(list);}
function trRemove(list,id){const at=list.findIndex(row=>row.id===id);if(at>=0)list.splice(at,1);trTouch(list);}
function trSearchText(t){
  return [t.name,t.cohort,t.homeRegion,t.phone,t.email,t.feeNote,t.note,trLabel(TR_STAGES,t.stage),trLabel(TR_KINDS,t.kind),
    ...(t.regions||[]).map(key=>trLabel(TR_REGIONS,key)),...(t.subjects||[]).map(subject=>trLabel(TR_SUBJECTS,subject.key))].join(' ');
}
function trRosterShown(){
  const q=trNorm(trainers.query),stages=TR_FILTER_STAGES[trainers.filter];
  const base=trainers.filter==='archived'?trainers.archived.items:trainers.roster.items;
  return base.filter(t=>(!stages||stages.includes(t.stage))&&(!q||trNorm(trSearchText(t)).includes(q)));
}
function trPostSearchText(row){return [row.title,row.source,row.summary,...(row.facts||[]).map(fact=>`${fact.label} ${fact.value}`)].join(' ');}
function trPostShown(){
  const q=trNorm(trainers.pquery),today=trToday();
  const rows=trBoardRows().filter(row=>trPostView(row)===trainers.pview&&(!q||trNorm(trPostSearchText(row)).includes(q)));
  const rank=row=>!trIsDay(row.deadline)?1:row.deadline>=today?0:2;
  const newest=(a,b)=>String(b.firstSeenAt||'').localeCompare(String(a.firstSeenAt||''))||String(b.collectedAt||'').localeCompare(String(a.collectedAt||''));
  return rows.sort((a,b)=>rank(a)-rank(b)||(rank(a)===0?a.deadline.localeCompare(b.deadline):rank(a)===2?b.deadline.localeCompare(a.deadline):0)||newest(a,b));
}
function trCurrentTrainer(){return trainers.sel?trFind(trainers.sel):null;}
function trCurrentPosting(){return trainers.psel?trPostFind(trainers.psel):null;}
function trKeepSelection(){
  if(trainers.tab==='roster'||trainers.roster.loaded){
    const shown=trRosterShown();
    if(!trainers.edit&&!shown.some(item=>item.id===trainers.sel))trainers.sel=shown[0]?.id||'';
  }
  const posts=trPostShown();
  if(!posts.some(row=>row.id===trainers.psel))trainers.psel=posts[0]?.id||'';
}
function trDirty(){const ed=trainers.edit;return Boolean(ed)&&JSON.stringify(ed.draft)!==ed.snapshot;}
function trIsPhone(){return typeof wsClientMode==='function'?wsClientMode()==='phone':typeof window!=='undefined'&&Number(window.innerWidth)<=760;}
function trLayerOpen(){return typeof wsLayerOpen==='function'?wsLayerOpen():Boolean(typeof document!=='undefined'&&document.getElementById?.('overlay')?.children?.length);}
function trToast(text,options){if(typeof wsOfficeToast==='function')wsOfficeToast(text,options||{});else if(typeof notify==='function')notify(text);}
function trSay(text){if(typeof notify==='function')notify(text);}

// ── 받기 ──
function trEnsure(){
  const now=Date.now(),stale=part=>!part.loading&&(!part.loaded&&!part.error||now-part.loadedAt>TR_STALE_MS);
  if(stale(trainers.roster))Promise.resolve().then(()=>trLoadRoster());
  if(stale(trainers.board))Promise.resolve().then(()=>trLoadBoard());
  if(trainers.filter==='archived'&&stale(trainers.archived))Promise.resolve().then(()=>trLoadArchived());
}
async function trLoadRoster(){
  const part=trainers.roster,user=trainers.userId,request=trainers.request,epoch=part.epoch;
  if(part.loading){part.again=true;return;}
  if(!trainersAllowed())return;
  part.loading=true;let outdated=false;
  try{
    const data=await api('/api/shift-trainers');
    if(user!==trainers.userId||request!==trainers.request)return;
    if(part.epoch!==epoch){outdated=true;return;}
    part.items=trSortItems(Array.isArray(data?.items)?data.items:[]);part.archivedCount=Number(data?.archivedCount)||0;
    part.total=Number(data?.total)||part.items.length+part.archivedCount;part.limit=Number(data?.limit)||300;part.loaded=true;part.error='';
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request)return;
    part.error=trErrorText(error,'강사 명부를 불러오지 못했어요.');
  }finally{
    if(user===trainers.userId&&request===trainers.request){const again=outdated||part.again;part.again=false;part.loading=false;part.loadedAt=again?0:Date.now();trKeepSelection();trPaintLoaded();if(again)Promise.resolve().then(()=>trLoadRoster());}
  }
}
async function trLoadArchived(){
  const part=trainers.archived,user=trainers.userId,request=trainers.request,epoch=part.epoch;
  if(part.loading){part.again=true;return;}
  if(!trainersAllowed())return;
  part.loading=true;let outdated=false;
  try{
    const data=await api('/api/shift-trainers?archived=1');
    if(user!==trainers.userId||request!==trainers.request)return;
    if(part.epoch!==epoch){outdated=true;return;}
    part.items=trSortItems(Array.isArray(data?.items)?data.items:[]);part.loaded=true;part.error='';
    trainers.roster.archivedCount=part.items.length;
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request)return;
    part.error=trErrorText(error,'보관한 강사를 불러오지 못했어요.');
  }finally{
    if(user===trainers.userId&&request===trainers.request){const again=outdated||part.again;part.again=false;part.loading=false;part.loadedAt=again?0:Date.now();trKeepSelection();trPaintLoaded();if(again)Promise.resolve().then(()=>trLoadArchived());}
  }
}
async function trLoadBoard(){
  const part=trainers.board,user=trainers.userId,request=trainers.request,epoch=part.epoch;
  if(part.loading){part.again=true;return;}
  if(!trainersAllowed())return;
  part.loading=true;let outdated=false;
  try{
    const data=await api('/api/collected/lecturer');
    if(user!==trainers.userId||request!==trainers.request)return;
    if(part.epoch!==epoch){outdated=true;return;}
    part.data=data&&typeof data==='object'?data:null;part.loaded=true;part.error='';
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request)return;
    part.error=trErrorText(error,'강사 모집 공고를 불러오지 못했어요.');
  }finally{
    if(user===trainers.userId&&request===trainers.request){const again=outdated||part.again;part.again=false;part.loading=false;part.loadedAt=again?0:Date.now();trKeepSelection();trPaintLoaded();if(again)Promise.resolve().then(()=>trLoadBoard());}
  }
}
// 받기가 끝났을 때: 고치는 중이면 편집 칸(#tr-form)은 그대로 두고 나머지만 그린다(쓰던 한글 조합과 날짜 고르개가 끊기지 않게, 12-18 화면 검수 B3)
function trPaintLoaded(){trPaint(trainers.edit&&trainers.tab==='roster'?{detail:false}:{});}
function trRefresh(){
  for(const part of [trainers.roster,trainers.board,trainers.archived])part.loadedAt=0;
  void trLoadRoster();void trLoadBoard();if(trainers.filter==='archived'||trainers.archived.loaded)void trLoadArchived();
  trPaint({lhead:false,list:false,detail:false,props:false});
}

// ── 그리기 ──
function trainersPage(){
  trainersSync();
  if(!trainersAllowed())return '';
  trEnsure();trKeepSelection();
  return `<div class="tr-app" id="tr-app" data-tr-tab="${trainers.tab}"><header class="tr-top" id="tr-top">${trTopHtml()}</header><div class="ws-inbox tr-inbox" id="tr-inbox" data-detail="${trainers.detail?'open':'closed'}"><section class="ws-inbox-list tr-list" id="tr-list" aria-label="${trainers.tab==='roster'?'강사 목록':'모집 공고 목록'}"><div class="tr-lh" id="tr-lh">${trListHeadHtml()}</div><div class="ws-o-scroll tr-scroll" id="tr-list-body">${trListBodyHtml()}</div></section><section class="ws-inbox-detail tr-detail" id="tr-detail" aria-label="자세히" data-tr-key="${trEsc(trDetailKey())}">${trDetailHtml()}</section><aside class="ws-inbox-props tr-props" id="tr-props" aria-label="맥락">${trPropsHtml()}</aside></div></div>`;
}
function trTopHtml(){
  const roster=trainers.roster,board=trainers.board,newCount=trBoardRows().filter(row=>trPostView(row)==='new').length;
  const tabs=[['roster','강사 명부',roster.loaded?roster.items.length:''],['postings','모집 공고',board.loaded?newCount:'']];
  const stateText=trainers.tab==='roster'?trRosterStateText():trBoardStateText();
  return `<div class="tr-tabs" role="tablist" aria-label="ACADEMY 강사">${tabs.map(([id,label,n])=>`<button type="button" role="tab" class="tr-tab" id="tr-tab-${id}" aria-selected="${trainers.tab===id}" tabindex="${trainers.tab===id?0:-1}" data-tr-action="tab" data-tr-tab="${id}">${label}${n!==''?`<span class="ws-n">${n}</span>`:''}</button>`).join('')}</div><p class="tr-state">${trEsc(stateText)}</p><div class="tr-top-acts"><button type="button" class="ws-btn ws-btn-text" id="tr-refresh" data-tr-action="refresh">새로 받기</button>${trainers.tab==='roster'?`<button type="button" class="ws-btn ws-btn-primary" id="tr-new" data-tr-action="new" aria-keyshortcuts="N">새 강사<kbd class="ws-kbd" aria-hidden="true">N</kbd></button>`:''}</div>`;
}
function trRosterStateText(){
  const part=trainers.roster;
  if(part.loading&&!part.loaded)return '불러오는 중이에요';
  if(part.error)return part.error;
  if(!part.loaded)return '';
  const near=part.total>=part.limit-20?`, 한도 ${part.limit}명 가운데 ${part.total}명`:'';
  return `강사 ${part.items.length}명${part.archivedCount?`, 보관 ${part.archivedCount}명`:''}${near}`;
}
function trBoardStateText(){
  const part=trainers.board,data=part.data;
  if(part.loading&&!part.loaded)return '불러오는 중이에요';
  if(part.error)return part.error;
  if(!part.loaded)return '';
  if(!data?.ready)return '아직 받은 판이 없어요';
  const ago=trAgo(data.receivedAt||data.generatedAt);
  return ago?`${ago} 받은 판`:'받은 판';
}
function trListHeadHtml(){
  const roster=trainers.tab==='roster',id=roster?'tr-q':'tr-pq',value=roster?trainers.query:trainers.pquery;
  return `<label class="tr-search"><span class="tr-search-g" aria-hidden="true">${trGlyph('search')}</span><input type="search" id="${id}" class="tr-search-in" value="${trEsc(value)}" placeholder="${roster?'이름, 과목, 지역 찾기':'제목, 기관, 지역 찾기'}" aria-label="${roster?'강사 찾기':'모집 공고 찾기'}" aria-keyshortcuts="/" autocomplete="off" spellcheck="false"><kbd class="ws-kbd" aria-hidden="true">/</kbd></label><div class="ws-seg tr-seg" id="tr-seg" role="group" aria-label="${roster?'강사 거르기':'공고 보기'}">${trSegHtml()}</div>`;
}
function trSegHtml(){
  if(trainers.tab==='roster'){
    const items=trainers.roster.items,count=id=>id==='all'?items.length:id==='archived'?trainers.roster.archivedCount:items.filter(t=>TR_FILTER_STAGES[id].includes(t.stage)).length;
    return TR_FILTERS.map(([id,label])=>`<button type="button" id="tr-seg-${id}" aria-pressed="${trainers.filter===id}" data-tr-action="filter" data-tr-filter="${id}">${label}<span class="ws-n">${trainers.roster.loaded?count(id):''}</span></button>`).join('');
  }
  const rows=trBoardRows();
  return TR_PVIEWS.map(([id,label])=>`<button type="button" id="tr-pseg-${id}" aria-pressed="${trainers.pview===id}" data-tr-action="pview" data-tr-view="${id}">${label}<span class="ws-n">${trainers.board.loaded?rows.filter(row=>trPostView(row)===id).length:''}</span></button>`).join('');
}
function trEmptyHtml(text,{retry=false}={}){return `<div class="tr-empty"><p>${trEsc(text)}</p>${retry?'<button type="button" class="ws-btn ws-btn-line" data-tr-action="retry">다시 받기</button>':''}</div>`;}
function trListBodyHtml(){return trainers.tab==='roster'?trRosterListHtml():trPostListHtml();}
function trRosterListHtml(){
  const archivedView=trainers.filter==='archived',part=archivedView?trainers.archived:trainers.roster;
  if(!part.loaded)return part.error?trEmptyHtml(part.error,{retry:true}):trEmptyHtml('불러오는 중이에요.');
  const shown=trRosterShown(),today=trToday(),selected=shown.some(item=>item.id===trainers.sel)?trainers.sel:'';
  if(!shown.length){
    if(trainers.query)return trEmptyHtml('찾는 강사가 없어요.');
    if(archivedView)return trEmptyHtml('보관한 강사가 없어요.');
    return trEmptyHtml(trainers.filter==='all'?'아직 적은 강사가 없어요. 새 강사로 첫 강사를 적어 보세요.':'이 단계의 강사가 없어요.');
  }
  const row=t=>trRowHtml(t,{selected:t.id===selected,tab:t.id===selected||!selected&&t===shown[0],today});
  if(trainers.filter!=='all')return shown.map(row).join('');
  return [['active','활동'],['growing','양성'],['paused','멈춤']].map(([id,label])=>{
    const list=shown.filter(t=>TR_FILTER_STAGES[id].includes(t.stage));
    return list.length?`<h3 class="ws-grp">${label}<span class="ws-n">${list.length}</span></h3>${list.map(row).join('')}`:'';
  }).join('');
}
function trRegionsText(regions,max=3){
  const names=(Array.isArray(regions)?regions:[]).map(key=>trLabel(TR_REGIONS,key));
  return names.length>max?`${names.slice(0,max).join(', ')} 외 ${names.length-max}`:names.join(', ');
}
function trSubjectsText(subjects,max=3){
  const names=(Array.isArray(subjects)?subjects:[]).map(subject=>trLabel(TR_SUBJECTS,subject.key));
  return names.length>max?`${names.slice(0,max).join(', ')} 외 ${names.length-max}`:names.join(', ');
}
function trRowHtml(t,{selected=false,tab=false,today=trToday()}={}){
  const next=t.nextAction?.date||'',late=trIsDay(next)&&next<today,expired=(t.subjects||[]).some(subject=>trCertExpired(subject,today));
  const regions=trRegionsText(t.regions),subjects=trSubjectsText(t.subjects)||trLabel(TR_KINDS,t.kind);
  return `<div class="ws-rw"><button type="button" class="ws-row tr-row" id="tr-row-${trEsc(t.id)}" data-tr-action="select" data-tr-id="${trEsc(t.id)}" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="tr-detail"><span class="v6-kind" aria-hidden="true"><i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}"></i></span><span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${trEsc(t.name)}<span class="tr-sr">, ${trEsc(trLabel(TR_STAGES,t.stage))}</span></span></span><span class="ws-r2"><span class="ws-rp">${regions?`<b>${trEsc(regions)}</b>`:''}${trEsc(subjects)}</span>${next?`<span class="ws-rtime${late?' is-late':''}">${trEsc(trDayText(next,today))}</span>`:''}${expired?'<span class="tr-rn is-warn">인정 만료</span>':''}</span></span></button></div>`;
}
function trPostListHtml(){
  const part=trainers.board;
  if(!part.loaded)return part.error?trEmptyHtml(part.error,{retry:true}):trEmptyHtml('불러오는 중이에요.');
  if(!part.data?.ready)return trEmptyHtml('아직 받은 판이 없어요. 수집 서버가 첫 판을 올리면 여기에 보여요.');
  const shown=trPostShown(),today=trToday(),selected=shown.some(row=>row.id===trainers.psel)?trainers.psel:'';
  if(!shown.length)return trEmptyHtml(trainers.pquery?'찾는 공고가 없어요.':'이 보기에 공고가 없어요.');
  const items=trainers.roster.items,groups=[['soon','다가오는 마감',row=>trIsDay(row.deadline)&&row.deadline>=today],['open','상시 모집',row=>!trIsDay(row.deadline)&&!trIsNotice(row)],['note','정정 공지',row=>trIsNotice(row)],['past','지난 마감',row=>trIsDay(row.deadline)&&row.deadline<today]];
  return groups.map(([id,label,test])=>{
    const list=shown.filter(test);
    return list.length?`<h3 class="ws-grp">${label}<span class="ws-n">${list.length}</span></h3>${list.map(row=>trPostRowHtml(row,{selected:row.id===selected,tab:row.id===selected||!selected&&row===shown[0],today,items})).join('')}`:'';
  }).join('');
}
function trPostRowHtml(row,{selected=false,tab=false,today=trToday(),items=trainers.roster.items}={}){
  const due=trDue(row.deadline,today,trIsNotice(row)),org=trFact(row,'기관')||row.source||'',region=trFact(row,'지역');
  const n=trainers.roster.loaded&&due.kind!=='note'?trMatchPosting(row,items,today).counted.length:null;
  return `<div class="ws-rw"><button type="button" class="ws-row tr-row tr-prow" id="tr-prow-${trEsc(row.id)}" data-tr-action="pselect" data-tr-id="${trEsc(row.id)}" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="tr-detail"><span class="v6-kind" aria-hidden="true"><i class="tr-dot" data-tone="${due.kind==='soon'?'red':due.kind==='past'||due.kind==='note'?'faint':'ink'}"></i></span><span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${trEsc(row.title)}</span></span><span class="ws-r2"><span class="ws-rp">${org?`<b>${trEsc(org)}</b>`:''}${trEsc(region)}</span><span class="ws-rtime${due.kind==='soon'?' is-late':''}">${trEsc(due.text)}</span>${n===null?'':`<span class="tr-rn">강사 ${n}</span>`}</span></span></button></div>`;
}

function trDetailKey(){
  if(trainers.tab==='postings')return `p:${trainers.psel}`;
  const ed=trainers.edit;
  return ed&&(ed.id==='new'||ed.id===trainers.sel)?`e:${ed.id}`:`r:${trainers.sel}`;
}
function trDetailHtml(){return trainers.tab==='roster'?trTrainerDetailHtml():trPostingDetailHtml();}
function trBarHtml(crumb,{pos='',actions=''}={}){
  return `<div class="ws-mback"><button type="button" data-tr-action="back">${trGlyph('left')}목록</button></div><div class="ws-dbar tr-dbar" id="tr-dbar"><div class="ws-crumb">${crumb}${pos?`<span class="ws-pos">${trEsc(pos)}</span>`:''}</div><div class="tr-dacts">${actions}</div></div>`;
}
function trPosText(list,id){const at=list.findIndex(item=>item.id===id);return at<0?'':`${at+1} / ${list.length}`;}
function trSec(title,body,{wide=false}={}){return body?`<section class="tr-sec${wide?' is-wide':''}"><h3>${title}</h3>${body}</section>`:'';}
function trKv(rows){const list=rows.filter(([,value])=>value);return list.length?`<dl class="tr-kv">${list.map(([label,value])=>`<div class="tr-kv-r"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`:'';}
function trQuiet(text){return `<p class="tr-quiet">${trEsc(text)}</p>`;}
function trText(text){return text?`<p class="tr-p">${trEsc(text)}</p>`:'';}
function trTrainerDetailHtml(){
  const ed=trainers.edit;
  if(ed&&(ed.id==='new'||ed.id===trainers.sel))return trFormHtml(ed);
  const part=trainers.filter==='archived'?trainers.archived:trainers.roster;
  const t=trCurrentTrainer();
  if(!t){
    const text=!part.loaded?(part.error||'불러오는 중이에요.'):trainers.filter==='archived'?'보관한 강사를 고르면 여기에 보여요.':'강사를 고르거나 새 강사를 적어 보세요.';
    return `${trBarHtml('<b>강사 명부</b>')}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${trEmptyHtml(text)}</div>`;
  }
  const today=trToday(),archived=Boolean(t.archived),shown=trRosterShown();
  const actions=archived
    ?`<button type="button" class="ws-btn ws-btn-line" id="tr-btn-restore" data-tr-action="restore">${trGlyph('undo')}되살리기</button><button type="button" class="ws-btn ws-btn-text tr-danger" id="tr-btn-delete" data-tr-action="delete">아주 지우기</button>`
    :`<button type="button" class="ws-btn ws-btn-text" id="tr-btn-archive" data-tr-action="archive">보관</button><button type="button" class="ws-btn ws-btn-line" id="tr-btn-edit" data-tr-action="edit" aria-keyshortcuts="E">편집<kbd class="ws-kbd" aria-hidden="true">E</kbd></button>`;
  const crumb=`<b>${archived?'보관한 강사':'강사 명부'}</b><span>${trEsc(trLabel(TR_STAGES,t.stage))}</span>`;
  const copy=(field,label)=>`<button type="button" class="tr-copy" data-tr-action="copy" data-tr-copy="${field}" aria-label="${label} 복사">${trGlyph('copy')}</button>`;
  const contact=trKv([['전화',t.phone?`<span class="tr-num">${trEsc(t.phone)}</span>${copy('phone','전화번호')}`:''],['이메일',t.email?`<span>${trEsc(t.email)}</span>${copy('email','이메일')}`:''],['사는 지역',trEsc(t.homeRegion)]])||trQuiet('연락처를 아직 적지 않았어요.');
  const subjects=(t.subjects||[]).length?`<ul class="tr-subjects">${t.subjects.map(subject=>{const expired=trCertExpired(subject,today);return `<li><b>${trEsc(trLabel(TR_SUBJECTS,subject.key))}</b><span>${trEsc(trLabel(TR_LEVELS,subject.level))}</span>${subject.level==='certified'&&trCertSpan(subject)?`<span class="tr-num">${trEsc(trCertSpan(subject))}</span>`:''}${expired?'<span class="ws-tag is-warn">인정 만료</span>':''}</li>`;}).join('')}</ul>`:trQuiet('과목을 아직 적지 않았어요.');
  const where=trKv([['출강 지역',trEsc((t.regions||[]).map(key=>trLabel(TR_REGIONS,key)).join(', '))],['대상',trEsc((t.audiences||[]).map(key=>trLabel(TR_AUDIENCES,key)).join(', '))]])||trQuiet('출강 지역을 아직 적지 않았어요.');
  const fee=trKv([['희망',t.feeWish!=null?`<span class="tr-num">시간당 ${trEsc(trMoney(t.feeWish))}</span>`:''],['메모',trEsc(t.feeNote)]])||trQuiet('강사료를 아직 적지 않았어요.');
  const history=Array.isArray(t.history)?t.history:[],hours=history.reduce((sum,row)=>sum+(Number(row.hours)||0),0);
  const historyHtml=history.length?`<p class="tr-sum">강의 ${history.length}번${hours?`, 모두 ${Math.round(hours*10)/10}시간`:''}</p><ol class="tr-hist">${[...history].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map(row=>`<li><p class="tr-hist-1"><span class="tr-num">${trEsc(trFullDay(row.date)||'날짜 없음')}</span><b>${trEsc(row.org||'')}</b>${row.subject?`<span>${trEsc(row.subject)}</span>`:''}</p>${row.hours!=null||row.learners!=null||row.note?`<p class="tr-hist-2">${[row.hours!=null?`${row.hours}시간`:'',row.learners!=null?`${row.learners}명`:'',row.note||''].filter(Boolean).map(trEsc).join(', ')}</p>`:''}</li>`).join('')}</ol>`:'';
  const evaluations=Array.isArray(t.evaluations)?t.evaluations:[];
  const evalHtml=evaluations.length?`<ol class="tr-hist">${[...evaluations].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map(row=>`<li><p class="tr-hist-1"><span class="tr-num">${trEsc(trFullDay(row.date)||'날짜 없음')}</span><b>${trEsc(trLabel(TR_EVAL_KINDS,row.kind))}</b>${row.score!=null?`<span class="tr-num">${trEsc(row.score)}점</span>`:''}</p>${row.note?`<p class="tr-hist-2 is-pre">${trEsc(row.note)}</p>`:''}</li>`).join('')}</ol>`:'';
  const next=t.nextAction?`<p class="tr-next${trIsDay(t.nextAction.date)&&t.nextAction.date<today?' is-late':''}">${t.nextAction.date?`<span class="tr-num">${trEsc(trDayText(t.nextAction.date,today))}</span>`:''}${trEsc(t.nextAction.text||'')}</p>`:trQuiet('다음 할 일이 없어요.');
  const links=(t.links||[]).length?`<ul class="tr-links">${t.links.map(link=>/^https?:\/\//i.test(String(link.url||''))?`<li><a href="${trEsc(link.url)}" target="_blank" rel="noopener noreferrer">${trGlyph('external')}<span>${trEsc(link.label||link.url)}</span></a></li>`:`<li><span class="tr-link-text">${trEsc([link.label,link.url].filter(Boolean).join(' '))}</span></li>`).join('')}</ul>`:'';
  const consent=`<p class="tr-p">${trEsc(`동의 ${trLabel(TR_CONSENTS,t.consent)}`)}${t.consentAt?`<span class="tr-num">, ${trEsc(trFullDay(t.consentAt))} 확인</span>`:''}</p>`;
  const lead=[trLabel(TR_KINDS,t.kind),t.cohort?`${t.cohort}`:''].filter(Boolean).join(', ');
  const body=`<div class="ws-dpad tr-pad"><p class="ws-src"><i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}" aria-hidden="true"></i><span>${trEsc([trLabel(TR_STAGES,t.stage),lead].filter(Boolean).join(', '))}</span></p><h2 class="ws-d-title" id="tr-d-title" tabindex="-1">${trEsc(t.name)}</h2>${archived?'<p class="tr-note">보관한 강사예요. 견주기에서 세지 않아요. 되살리면 다시 명부로 돌아가요.</p>':''}${trSec('연락처',contact)}${trSec('과목',subjects)}${trSec('출강 지역과 대상',where)}${trSec('강사료',fee)}${trSec('다음 할 일',next)}${trSec('가능한 시간',t.availability?`<p class="tr-p is-pre">${trEsc(t.availability)}</p>`:'')}${trSec('경력',t.career?`<p class="tr-p is-pre">${trEsc(t.career)}</p>`:'')}${trSec('자격과 인증',t.credentials?`<p class="tr-p is-pre">${trEsc(t.credentials)}</p>`:'')}${trSec('링크',links)}${trSec('강의 이력',historyHtml,{wide:true})}${trSec('평가',evalHtml,{wide:true})}${trSec('동의 상태',consent)}${trSec('메모',t.note?`<p class="tr-p is-pre">${trEsc(t.note)}</p>`:'')}${trSec('기록',`<p class="tr-quiet">${trEsc(`처음 적은 때 ${trWhen(t.createdAt)}, 마지막으로 고친 때 ${trWhen(t.updatedAt)}, 판 ${t.revision}`)}</p>`)}<div class="tr-ctx-inline">${trTrainerContextHtml(t)}</div></div>`;
  return `${trBarHtml(crumb,{pos:trPosText(shown,t.id),actions})}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${body}</div>`;
}
function trTrainerContextHtml(t){
  if(!t)return '';
  if(t.archived)return '';
  const today=trToday(),part=trainers.board;
  let posts;
  if(!part.loaded)posts=trQuiet(part.error||'모집 공고를 불러오는 중이에요.');
  else{
    const list=trTrainerPostings(t,trBoardRows(),today);
    posts=list.length?`<ul class="tr-ctx-list">${list.slice(0,5).map(row=>{const due=trDue(row.deadline,today,trIsNotice(row));return `<li><button type="button" class="tr-ctx-item" data-tr-action="go-posting" data-tr-id="${trEsc(row.id)}"><span class="tr-ctx-t">${trEsc(row.title)}</span><span class="tr-ctx-s"><span class="${due.kind==='soon'?'is-late':''}">${trEsc(due.text)}</span>${trEsc(trFact(row,'기관')||row.source||'')}</span></button></li>`;}).join('')}</ul>${list.length>5?`<p class="tr-quiet">이 밖에 ${list.length-5}건 더 있어요.</p>`:''}`:trQuiet('지금 맞는 모집 공고가 없어요.');
  }
  const recent=[...(t.history||[])].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,3);
  const recentHtml=recent.length?`<ul class="tr-ctx-list">${recent.map(row=>`<li><p class="tr-ctx-item is-static"><span class="tr-ctx-t">${trEsc(row.org||row.subject||'')}</span><span class="tr-ctx-s"><span class="tr-num">${trEsc(trDayText(row.date,today)||'날짜 없음')}</span>${trEsc(row.subject&&row.org?row.subject:'')}</span></p></li>`).join('')}</ul>`:trQuiet('적은 강의 이력이 없어요.');
  const next=t.nextAction?`<p class="tr-next${trIsDay(t.nextAction.date)&&t.nextAction.date<today?' is-late':''}">${t.nextAction.date?`<span class="tr-num">${trEsc(trDayText(t.nextAction.date,today))}</span>`:''}${trEsc(t.nextAction.text||'')}</p>`:trQuiet('다음 할 일이 없어요.');
  return `<section class="tr-ctx"><h3>어울리는 모집 공고</h3>${posts}</section><section class="tr-ctx"><h3>다음 할 일</h3>${next}</section><section class="tr-ctx"><h3>최근 강의</h3>${recentHtml}</section>`;
}
function trPostingDetailHtml(){
  const part=trainers.board,row=trCurrentPosting(),today=trToday();
  if(!row){
    const text=!part.loaded?(part.error||'불러오는 중이에요.'):!part.data?.ready?'아직 받은 판이 없어요.':'공고를 고르면 여기에 보여요.';
    return `${trBarHtml('<b>모집 공고</b>')}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${trEmptyHtml(text)}</div>`;
  }
  const due=trDue(row.deadline,today,trIsNotice(row)),view=trPostView(row),url=/^https?:\/\//i.test(String(row.url||''))?row.url:'';
  const crumb=`<b>모집 공고</b><span>${trEsc(trLabel(TR_PVIEWS,view))}</span>`;
  const actions=url?`<a class="ws-btn ws-btn-line" id="tr-btn-open" href="${trEsc(url)}" target="_blank" rel="noopener noreferrer" aria-keyshortcuts="Enter">${trGlyph('external')}원문 열기</a>`:'';
  const facts=(row.facts||[]).filter(fact=>fact&&fact.value);
  const factsHtml=facts.length?`<dl class="tr-kv tr-facts">${facts.map(fact=>`<div class="tr-kv-r"><dt>${trEsc(fact.label==='제출물'?'제출 서류':fact.label)}</dt><dd><span class="is-pre">${trEsc(fact.value)}</span>${fact.check?'<span class="ws-tag is-warn">확인 필요</span>':''}</dd></div>`).join('')}</dl>`:'';
  const take=TR_TAKE.filter(([key])=>row.take?.[key]);
  const takeHtml=take.length?`${trKv(take.map(([key,label])=>[label,trEsc(row.take[key])]))}${row.reviewers?.length?`<p class="tr-quiet">${trEsc(row.reviewers.map(who=>TR_WHO[String(who).toLowerCase()]||who).join(', '))}${row.reviewers.length>1?' 함께 고름':' 혼자 고름'}</p>`:''}`:'';
  const busy=trainers.busy.has('p:'+row.id),status=row.decision?.status||'',canDecide=trainers.board.data?.canDecide!==false;
  const decide=canDecide?`<div class="tr-decide" role="group" aria-label="판단">${TR_DECISIONS.map((label,i)=>`<button type="button" class="ws-btn ${status===label?'ws-btn-primary':'ws-btn-line'}" id="tr-dec-${i+1}" data-tr-action="decide" data-tr-status="${trEsc(label)}" aria-pressed="${status===label}" aria-keyshortcuts="${i+1}"${busy?' disabled':''}>${trEsc(label)}<kbd class="ws-kbd" aria-hidden="true">${i+1}</kbd></button>`).join('')}${status?`<button type="button" class="ws-btn ws-btn-text" data-tr-action="decide" data-tr-status=""${busy?' disabled':''}>판단 지우기</button>`:''}</div>${row.decision?`<p class="tr-quiet">${trEsc(`${trWhen(row.decision.decidedAt)}에 ${TR_STATUS_TO[status]||`「${status}」(으)로`} 골랐어요.`)}${row.decision.note?` ${trEsc(row.decision.note)}`:''}</p>`:''}`:trQuiet('판단은 수집 자료 담당만 남길 수 있어요.');
  const screen=row.screen?.reason&&view!=='new'?`<p class="tr-note">${trEsc(row.screen.reason)}</p>`:'';
  const src=[row.source,row.collectedAt?`${trWhen(row.collectedAt)}에 모음`:''].filter(Boolean).join(', ');
  const body=`<div class="ws-dpad tr-pad"><p class="ws-src"><span>${trEsc(src)}</span></p><h2 class="ws-d-title" id="tr-d-title" tabindex="-1">${trEsc(row.title)}</h2><p class="tr-due" data-kind="${due.kind}">${trEsc(due.kind==='open'?'상시 모집이에요. 마감 날짜가 없어요.':due.kind==='note'?'마감 날짜가 없는 정정 공지예요. 무엇이 바뀌었는지는 바뀐 점에 있어요.':`${due.text}, ${trFullDay(row.deadline)} 마감`)}</p>${screen}${factsHtml}${row.summary?`<p class="ws-d-lead">${trEsc(row.summary)}</p>`:''}${trSec('판단',decide)}${trSec('한 줄 평',takeHtml)}<div class="tr-ctx-inline">${trPostingContextHtml(row)}</div></div>`;
  return `${trBarHtml(crumb,{pos:trPosText(trPostShown(),row.id),actions})}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${body}</div>`;
}
function trPostingContextHtml(row){
  if(!row)return '';
  if(trIsNotice(row))return `<section class="tr-ctx"><h3>어울리는 강사</h3>${trQuiet('정정 공지라 강사를 견주지 않아요. 처음 공고에서 어울리는 강사를 보세요.')}</section>`;
  if(!trainers.roster.loaded)return `<section class="tr-ctx"><h3>어울리는 강사</h3>${trQuiet(trainers.roster.error||'강사 명부를 불러오는 중이에요.')}</section>`;
  const today=trToday(),match=trMatchPosting(row,trainers.roster.items,today);
  const notes=[];
  if(!match.keys.length)notes.push('과목을 알아보지 못해 지역만 봤어요.');
  else notes.push(`과목: ${match.keys.map(key=>trLabel(TR_SUBJECTS,key)).join(', ')}`);
  if(match.place.unknown)notes.push('지역을 알아보지 못해 지역 조건 없이 봤어요.');
  else if(match.place.any)notes.push('지역 조건 없이 봤어요.');
  else notes.push(`지역: ${match.place.sidos.map(key=>trLabel(TR_REGIONS,key)).join(', ')||'온라인'}${match.place.online&&match.place.sidos.length?', 온라인 강사도 함께 셌어요':''}`);
  const person=(t,{badge=''}={})=>`<li><button type="button" class="tr-ctx-item" data-tr-action="go-trainer" data-tr-id="${trEsc(t.id)}"><span class="tr-ctx-t"><i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}" aria-hidden="true"></i>${trEsc(t.name)}${badge?`<span class="ws-tag is-warn">${badge}</span>`:''}</span><span class="tr-ctx-s">${trEsc([trLabel(TR_STAGES,t.stage),trRegionsText(t.regions,2)].filter(Boolean).join(', '))}</span></button></li>`;
  const group=(title,list,options)=>`<section class="tr-ctx"><h3>${title}<span class="ws-n">${list.length}</span></h3>${list.length?`<ul class="tr-ctx-list">${list.map(t=>person(t,options)).join('')}</ul>`:trQuiet(title==='어울리는 강사'?'맞는 강사가 없어요.':'없어요.')}</section>`;
  return `${group('어울리는 강사',match.counted)}${match.growing.length?group('양성 중',match.growing):''}${match.expired.length?group('인정 만료',match.expired,{badge:'인정 만료'}):''}<p class="tr-quiet tr-why">${notes.map(note=>`<span>${trEsc(note)}</span>`).join('')}</p>`;
}
function trPropsHtml(){
  if(trainers.tab==='postings')return trPostingContextHtml(trCurrentPosting());
  const ed=trainers.edit;
  if(ed?.conflict&&(ed.id===trainers.sel))return `<section class="tr-ctx"><h3>최신 판</h3>${trConflictListHtml(ed)}</section>`;
  if(ed&&ed.id==='new')return `<section class="tr-ctx"><h3>새 강사</h3>${trQuiet('이름만 적어도 저장할 수 있어요. 나머지는 나중에 채워도 돼요.')}</section>`;
  return trTrainerContextHtml(trCurrentTrainer());
}

// ── 편집 ──
function trBlankDraft(){return {name:'',stage:'candidate',kind:'freelance',cohort:'',phone:'',email:'',homeRegion:'',regions:[],subjects:[],audiences:[],feeWish:'',feeNote:'',availability:'',career:'',credentials:'',links:[],history:[],evaluations:[],nextAction:{date:'',text:''},consent:'unknown',consentAt:'',note:''};}
function trNumText(value){return value===null||value===undefined?'':String(value);}
function trDraftFrom(item){
  const draft=trBlankDraft();
  for(const field of ['name','stage','kind','cohort','phone','email','homeRegion','feeNote','availability','career','credentials','consent','consentAt','note'])if(item?.[field]!==undefined&&item[field]!==null)draft[field]=String(item[field]);
  draft.regions=[...(item?.regions||[])];draft.audiences=[...(item?.audiences||[])];
  draft.subjects=(item?.subjects||[]).map(subject=>({key:subject.key,level:subject.level||'can',certifiedAt:subject.certifiedAt||'',expiresAt:subject.expiresAt||''}));
  draft.feeWish=trNumText(item?.feeWish);
  draft.links=(item?.links||[]).map(link=>({label:link.label||'',url:link.url||''}));
  draft.history=(item?.history||[]).map(row=>({date:row.date||'',org:row.org||'',subject:row.subject||'',hours:trNumText(row.hours),learners:trNumText(row.learners),note:row.note||''}));
  draft.evaluations=(item?.evaluations||[]).map(row=>({date:row.date||'',kind:row.kind||'demo',score:trNumText(row.score),note:row.note||''}));
  draft.nextAction={date:item?.nextAction?.date||'',text:item?.nextAction?.text||''};
  return draft;
}
// 숫자 칸은 쓰는 동안 글로 두었다가 보낼 때만 숫자로 바꾼다. 빈칸은 null.
// 낱말 끝 글자의 받침에 맞춰 「은 · 는」을 붙인다(12-18 화면 Fable P2: 「희망 강사료은(는)」 같은 글을 내지 않는다)
function trTopic(word){const text=String(word??''),code=text.charCodeAt(text.length-1)-0xAC00;return text+(code>=0&&code<=11171&&code%28!==0?'은':'는');}
function trParseNumber(text,what,{integer=true,max=Infinity,unit=''}={}){
  const raw=String(text??'').replace(/[,\s원]/g,'');
  if(!raw)return null;
  if(!integer&&/^\d+\.\d{2,}$/.test(raw)){const error=new Error(`${trTopic(what)} 소수 한 자리까지 적어 주세요.`);error.field=what;throw error;}
  if(!(integer?/^\d+$/:/^\d+(?:\.\d)?$/).test(raw)){const error=new Error(`${trTopic(what)} 숫자로 적어 주세요.`);error.field=what;throw error;}
  const value=Number(raw);
  if(value>max){const error=new Error(`${trTopic(what)} ${max.toLocaleString('ko-KR')}${unit}까지 적을 수 있어요.`);error.field=what;throw error;}
  return value;
}
function trDraftToTrainer(draft){
  const trim=value=>String(value??'').trim();
  // 숫자 칸 오류에는 그 칸의 경로를 붙여 저장이 막힐 때 그 칸으로 옮긴다(12-18 화면 검수 B4)
  const num=(text,what,options,at)=>{try{return trParseNumber(text,what,options);}catch(error){error.path=at;throw error;}};
  const trainer={name:trim(draft.name),stage:draft.stage,kind:draft.kind,cohort:trim(draft.cohort),phone:trim(draft.phone),email:trim(draft.email),homeRegion:trim(draft.homeRegion),
    regions:[...draft.regions],audiences:[...draft.audiences],
    subjects:draft.subjects.map(subject=>({key:subject.key,level:subject.level,certifiedAt:subject.level==='certified'?subject.certifiedAt:'',expiresAt:subject.level==='certified'?subject.expiresAt:''})),
    feeWish:num(draft.feeWish,'희망 강사료',{max:10000000,unit:'원'},'feeWish'),feeNote:trim(draft.feeNote),availability:trim(draft.availability),career:trim(draft.career),credentials:trim(draft.credentials),
    links:draft.links.map(link=>({label:trim(link.label),url:trim(link.url)})).filter(link=>link.label||link.url),
    history:draft.history.map((row,i)=>[row,i]).filter(([row])=>[row.date,row.org,row.subject,row.hours,row.learners,row.note].some(value=>trim(value))).map(([row,i])=>({date:row.date,org:trim(row.org),subject:trim(row.subject),hours:num(row.hours,'강의 시간',{integer:false,max:1000,unit:'시간'},`history.${i}.hours`),learners:num(row.learners,'수강 인원',{max:100000,unit:'명'},`history.${i}.learners`),note:trim(row.note)})),
    evaluations:draft.evaluations.map((row,i)=>[row,i]).filter(([row])=>[row.date,row.score,row.note].some(value=>trim(value))).map(([row,i])=>({date:row.date,kind:row.kind,score:num(row.score,'점수',{integer:false,max:10,unit:'점'},`evaluations.${i}.score`),note:trim(row.note)})),
    nextAction:trim(draft.nextAction.date)||trim(draft.nextAction.text)?{date:draft.nextAction.date,text:trim(draft.nextAction.text)}:null,
    consent:draft.consent,consentAt:draft.consentAt,note:trim(draft.note)};
  return trainer;
}
function trStartEditState(id){
  const item=id==='new'?null:trFind(id);
  if(id!=='new'&&!item)return false;
  const draft=item?trDraftFrom(item):trBlankDraft();
  trainers.edit={id,draft,snapshot:JSON.stringify(draft),base:item,revision:item?.revision||0,requestId:id==='new'?trUuid():'',saving:false,error:'',conflict:null};
  return true;
}
// 고치던 글이 있으면 「저장 · 버리기 · 계속 쓰기」를 묻고, 없으면 편집을 닫고 바로 한다
function trGuard(next){
  trainers.pending=null;
  if(!trDirty()){if(trainers.edit)trainers.edit=null;next?.();return;}
  trainers.pending=next||null;
  const ed=trainers.edit,name=ed.id==='new'?'새 강사':`「${ed.draft.name||ed.base?.name||''}」 강사`;
  if(typeof modal!=='function')return;
  modal('고치던 글이 있어요','',`<p class="notice">${trEsc(name)} 정보를 고치던 중이에요. 저장하지 않으면 쓴 내용이 사라져요.</p><div class="modal-actions"><button type="button" class="btn" data-tr-action="leave-keep">계속 쓰기</button><button type="button" class="btn" data-tr-action="leave-drop">버리기</button><button type="button" class="btn primary" id="tr-leave-save" data-tr-action="leave-save">저장</button></div>`);
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>document.getElementById('tr-leave-save')?.focus());
}
function trStartEdit(id){
  if(!id||trainers.tab!=='roster')return;
  const item=trFind(id);if(!item||item.archived)return;
  if(trainers.edit?.id===id){trFocusForm();return;}
  trGuard(()=>{trainers.sel=id;trStartEditState(id);trainers.detail=true;trPaint();trFocusForm();});
}
function trRequestNew(){
  if(!trainersAllowed())return;
  if(trainers.edit?.id==='new'){trFocusForm();return;}
  trGuard(()=>{
    if(trainers.tab!=='roster'){trainers.tab='roster';trainers.filter=trainers.filter==='archived'?'all':trainers.filter;trStartEditState('new');trainers.detail=true;trainers.focus='form';if(typeof render==='function')render();else trPaint();return;}
    if(trainers.filter==='archived')trainers.filter='all';
    trStartEditState('new');trainers.detail=true;trPaint();trFocusForm();
  });
}
function trainersNew(){
  if(!trainersAllowed())return;
  if(typeof state!=='undefined'&&state.tab!=='trainers'&&typeof selectWorkspaceView==='function'){selectWorkspaceView('trainers','roster');if(typeof render==='function')render();}
  trRequestNew();
}
function trCancelEdit(){
  if(!trainers.edit)return;
  const id=trainers.edit.id;
  trGuard(()=>{trainers.edit=null;if(id==='new'&&trIsPhone())trainers.detail=false;trPaint();trainers.focus=id==='new'?'row':'detail';trApplyFocus();});
}
function trFocusForm(){
  if(typeof requestAnimationFrame!=='function')return;
  requestAnimationFrame(()=>{const field=document.querySelector('#tr-form [data-tr-f]');field?.focus?.({preventScroll:true});});
}
function trSetPath(draft,path,value,input){
  const parts=path.split('.');
  if(parts[0]==='regions'||parts[0]==='audiences'){
    const list=draft[parts[0]],key=input.value;
    if(input.checked){if(!list.includes(key))list.push(key);}else draft[parts[0]]=list.filter(item=>item!==key);
    return false;
  }
  if(parts[0]==='subject'){
    const key=input.dataset.trKey,at=draft.subjects.findIndex(subject=>subject.key===key);
    if(parts[1]==='on'){
      if(input.checked&&at<0)draft.subjects.push({key,level:'can',certifiedAt:'',expiresAt:''});
      if(!input.checked&&at>=0)draft.subjects.splice(at,1);
      draft.subjects.sort((a,b)=>TR_SUBJECTS.findIndex(([id])=>id===a.key)-TR_SUBJECTS.findIndex(([id])=>id===b.key));
      return true;
    }
    if(at<0)return false;
    const subject=draft.subjects[at];
    subject[parts[1]]=value;
    // 인정 강사로 바꾸면 받은 날은 오늘, 끝나는 날은 여섯 달 뒤를 먼저 채운다(인정은 6개월)
    if(parts[1]==='level'&&value==='certified'){if(!subject.certifiedAt)subject.certifiedAt=trToday();if(!subject.expiresAt)subject.expiresAt=trAddMonths(subject.certifiedAt,6);return true;}
    // 받은 날을 고르면 끝나는 날을 여섯 달 뒤로 채운다. 날짜 칸은 다시 그리지 않고 trSyncSubjectRow가 그 줄만 맞춘다(12-18 화면 검수 B2)
    if(parts[1]==='certifiedAt'&&trIsDay(value)&&subject.level==='certified'&&(!subject.expiresAt||subject.expiresAt<value))subject.expiresAt=trAddMonths(value,6);
    return parts[1]==='level';
  }
  if(parts[0]==='links'||parts[0]==='history'||parts[0]==='evaluations'){const row=draft[parts[0]][Number(parts[1])];if(row)row[parts[2]]=value;return false;}
  if(parts[0]==='nextAction'){draft.nextAction[parts[1]]=value;return false;}
  draft[parts[0]]=value;
  return false;
}
// 과목 줄의 날짜를 고치면(input이 먼저, change가 뒤에 온다) 그 줄의 끝나는 날 칸과 「인정 만료」 표시만 맞춘다.
// 다시 그리면 날짜 칸의 고르던 자리(연 · 월 · 일)가 처음으로 돌아가므로 다시 그리지 않는다(12-18 화면 검수 B2)
function trSyncSubjectRow(key){
  const ed=trainers.edit;if(!ed||typeof document==='undefined')return;
  const subject=ed.draft.subjects.find(item=>item.key===key);if(!subject||subject.level!=='certified')return;
  const end=document.getElementById(`tr-f-subject-expiresAt-${key}`);if(!end)return;
  if(end.value!==subject.expiresAt)end.value=subject.expiresAt;
  const row=end.closest?.('.tr-subj');if(!row)return;
  const expired=trCertExpired(subject),tag=row.querySelector?.('.tr-expired');
  if(expired&&!tag)row.insertAdjacentHTML?.('beforeend','<span class="ws-tag is-warn tr-expired">인정 만료</span>');
  if(!expired&&tag)tag.remove?.();
}
function trFieldEvent(input,{structural=false}={}){
  const ed=trainers.edit;if(!ed||!input?.dataset?.trF)return;
  const repaint=trSetPath(ed.draft,input.dataset.trF,input.value,input);
  if(input.dataset.trF==='subject.certifiedAt'||input.dataset.trF==='subject.expiresAt')trSyncSubjectRow(input.dataset.trKey);
  if(ed.error){ed.error='';const box=document.getElementById('tr-form-error');if(box){box.textContent='';box.hidden=true;}}
  if(repaint&&structural){const id=input.id;trPaintDetail({keepScroll:true});if(id)document.getElementById(id)?.focus?.({preventScroll:true});}
}
function trRowsAdd(list){
  const ed=trainers.edit;if(!ed)return;
  const rows=ed.draft[list];if(rows.length>=TR_ROW_LIMITS[list]){trSay(`${trTopic(TR_FIELD_LABELS[list])} ${TR_ROW_LIMITS[list]}개까지 적을 수 있어요.`);return;}
  rows.push(list==='links'?{label:'',url:''}:list==='history'?{date:'',org:'',subject:'',hours:'',learners:'',note:''}:{date:'',kind:'demo',score:'',note:''});
  trPaintDetail({keepScroll:true});
  document.getElementById(`tr-f-${list}-${rows.length-1}-${list==='links'?'label':'date'}`)?.focus?.();
}
function trRowsRemove(list,index){
  const ed=trainers.edit;if(!ed)return;
  ed.draft[list].splice(index,1);trPaintDetail({keepScroll:true});
  document.getElementById(`tr-add-${list}`)?.focus?.({preventScroll:true});
}
function trInput(path,value,{type='text',max=0,label='',inputmode='',placeholder='',wide=false,list=''}={}){
  const id=`tr-f-${path.replace(/\./g,'-')}`;
  return `<label class="tr-field${wide?' is-wide':''}" for="${id}"><span>${label}</span><input id="${id}" type="${type}" data-tr-f="${path}" value="${trEsc(value)}"${max?` maxlength="${max}"`:''}${inputmode?` inputmode="${inputmode}"`:''}${placeholder?` placeholder="${trEsc(placeholder)}"`:''}${list?` list="${list}"`:''} autocomplete="off"></label>`;
}
function trArea(path,value,{max=0,label='',rows=3}={}){
  const id=`tr-f-${path.replace(/\./g,'-')}`;
  return `<label class="tr-field is-wide" for="${id}"><span>${label}</span><textarea id="${id}" class="tr-ta" data-tr-f="${path}" rows="${rows}"${max?` maxlength="${max}"`:''}>${trEsc(value)}</textarea></label>`;
}
function trSelect(path,value,options,{label=''}={}){
  const id=`tr-f-${path.replace(/\./g,'-')}`;
  return `<label class="tr-field" for="${id}"><span>${label}</span><select id="${id}" data-tr-f="${path}">${options.map(([key,text])=>`<option value="${trEsc(key)}"${key===value?' selected':''}>${trEsc(text)}</option>`).join('')}</select></label>`;
}
function trChecks(path,values,options,{label=''}={}){
  return `<fieldset class="tr-checks"><legend>${label}</legend>${options.map(([key,text])=>`<label class="tr-chk"><input type="checkbox" id="tr-f-${path}-${key}" data-tr-f="${path}" value="${key}"${values.includes(key)?' checked':''}><span>${trEsc(text)}</span></label>`).join('')}</fieldset>`;
}
function trConflictChanged(ed){
  const base=ed.base||{},current=ed.conflict||{};
  return TR_EDIT_FIELDS.filter(field=>JSON.stringify(base[field]??null)!==JSON.stringify(current[field]??null));
}
function trValueText(field,value){
  if(value===null||value===undefined||value===''||Array.isArray(value)&&!value.length)return '비어 있음';
  if(field==='stage')return trLabel(TR_STAGES,value);
  if(field==='kind')return trLabel(TR_KINDS,value);
  if(field==='consent')return trLabel(TR_CONSENTS,value);
  if(field==='regions')return value.map(key=>trLabel(TR_REGIONS,key)).join(', ');
  if(field==='audiences')return value.map(key=>trLabel(TR_AUDIENCES,key)).join(', ');
  if(field==='subjects')return value.map(subject=>`${trLabel(TR_SUBJECTS,subject.key)}(${trLabel(TR_LEVELS,subject.level)})`).join(', ');
  if(field==='feeWish')return `시간당 ${trMoney(value)}`;
  if(field==='links')return `${value.length}개`;
  if(field==='history'||field==='evaluations')return `${value.length}건`;
  if(field==='nextAction')return [trFullDay(value.date),value.text].filter(Boolean).join(', ');
  const text=String(value);return text.length>80?`${text.slice(0,80)}…`:text;
}
function trConflictListHtml(ed){
  const changed=trConflictChanged(ed),current=ed.conflict;
  const list=changed.length?`<dl class="tr-kv">${changed.map(field=>`<div class="tr-kv-r"><dt>${trEsc(TR_FIELD_LABELS[field])}</dt><dd class="is-pre">${trEsc(trValueText(field,current[field]))}</dd></div>`).join('')}</dl>`:trQuiet('편집 칸은 그대로고 보관 상태나 판만 바뀌었어요.');
  return `${list}<p class="tr-quiet">${trEsc(`${trWhen(current.updatedAt)}에 고친 판 ${current.revision}`)}</p>`;
}
function trFormHtml(ed){
  const d=ed.draft,isNew=ed.id==='new',today=trToday();
  const crumb=`<b>${isNew?'새 강사':'고치는 중'}</b>${isNew?'':`<span>${trEsc(ed.base?.name||'')}</span>`}`;
  const actions=`<button type="button" class="ws-btn ws-btn-text" id="tr-btn-cancel" data-tr-action="cancel" aria-keyshortcuts="Escape">취소<kbd class="ws-kbd" aria-hidden="true">Esc</kbd></button><button type="button" class="ws-btn ws-btn-primary" id="tr-btn-save" data-tr-action="save" aria-keyshortcuts="Control+Enter"${ed.saving?' disabled':''}>${ed.saving?'저장하는 중':'저장'}<kbd class="ws-kbd" aria-hidden="true">Ctrl Enter</kbd></button>`;
  const conflict=ed.conflict?`<div class="tr-conflict" id="tr-conflict" role="alert" tabindex="-1"><p><b>다른 곳에서 먼저 고쳤어요.</b> 쓰던 글은 그대로 두었어요. 최신 판에서 바뀐 칸을 보고 고르세요.</p>${trConflictListHtml(ed)}<div class="tr-row-acts"><button type="button" class="ws-btn ws-btn-primary" data-tr-action="conflict-mine">내 글로 저장</button><button type="button" class="ws-btn ws-btn-line" data-tr-action="conflict-theirs">최신 판 불러오기</button></div></div>`:'';
  const error=`<p class="tr-form-error" id="tr-form-error" role="alert" tabindex="-1"${ed.error?'':' hidden'}>${trEsc(ed.error)}</p>`;
  const subjectRows=TR_SUBJECTS.map(([key,label])=>{
    const subject=d.subjects.find(item=>item.key===key),on=Boolean(subject),expired=on&&trCertExpired(subject,today);
    return `<div class="tr-subj${on?' is-on':''}"><label class="tr-chk"><input type="checkbox" id="tr-f-subject-on-${key}" data-tr-f="subject.on" data-tr-key="${key}"${on?' checked':''}><span>${trEsc(label)}</span></label>${on?`<select id="tr-f-subject-level-${key}" data-tr-f="subject.level" data-tr-key="${key}" aria-label="${trEsc(label)} 단계">${TR_LEVELS.map(([id,text])=>`<option value="${id}"${subject.level===id?' selected':''}>${text}</option>`).join('')}</select>${subject.level==='certified'?`<input type="date" id="tr-f-subject-certifiedAt-${key}" data-tr-f="subject.certifiedAt" data-tr-key="${key}" value="${trEsc(subject.certifiedAt)}" aria-label="${trEsc(label)} 인정 받은 날"><input type="date" id="tr-f-subject-expiresAt-${key}" data-tr-f="subject.expiresAt" data-tr-key="${key}" value="${trEsc(subject.expiresAt)}" aria-label="${trEsc(label)} 인정 끝나는 날">${expired?'<span class="ws-tag is-warn tr-expired">인정 만료</span>':''}`:''}`:''}</div>`;
  }).join('');
  const rowRemove=(list,i,label)=>`<button type="button" class="tr-x" data-tr-action="del-row" data-tr-list="${list}" data-tr-index="${i}" aria-label="${label} 지우기">지우기</button>`;
  const links=d.links.map((link,i)=>`<div class="tr-rowf">${trInput(`links.${i}.label`,link.label,{label:'이름',max:30,placeholder:'포트폴리오'})}${trInput(`links.${i}.url`,link.url,{label:'주소',type:'url',max:500,placeholder:'https://',wide:true})}${rowRemove('links',i,`링크 ${i+1}`)}</div>`).join('');
  const history=d.history.map((row,i)=>`<div class="tr-rowf">${trInput(`history.${i}.date`,row.date,{label:'날짜',type:'date'})}${trInput(`history.${i}.org`,row.org,{label:'기관',max:80})}${trInput(`history.${i}.subject`,row.subject,{label:'주제',max:80})}${trInput(`history.${i}.hours`,row.hours,{label:'시간',inputmode:'decimal',max:7})}${trInput(`history.${i}.learners`,row.learners,{label:'인원',inputmode:'numeric',max:7})}${trInput(`history.${i}.note`,row.note,{label:'메모',max:300,wide:true})}${rowRemove('history',i,`강의 이력 ${i+1}`)}</div>`).join('');
  const evaluations=d.evaluations.map((row,i)=>`<div class="tr-rowf">${trInput(`evaluations.${i}.date`,row.date,{label:'날짜',type:'date'})}${trSelect(`evaluations.${i}.kind`,row.kind,TR_EVAL_KINDS,{label:'갈래'})}${trInput(`evaluations.${i}.score`,row.score,{label:'점수(10점)',inputmode:'decimal',max:4})}${trArea(`evaluations.${i}.note`,row.note,{label:'메모',max:500,rows:2})}${rowRemove('evaluations',i,`평가 ${i+1}`)}</div>`).join('');
  const add=(list,label)=>`<button type="button" class="ws-btn ws-btn-line tr-add" id="tr-add-${list}" data-tr-action="add-row" data-tr-list="${list}"${d[list].length>=TR_ROW_LIMITS[list]?' disabled':''}>${label}</button>`;
  const form=`<form class="tr-form" id="tr-form" novalidate>${conflict}${error}
<section class="tr-fsec"><h3>기본</h3><div class="tr-grid">${trInput('name',d.name,{label:'이름',max:40})}${trSelect('stage',d.stage,TR_STAGES,{label:'단계'})}${trSelect('kind',d.kind,TR_KINDS,{label:'소속'})}${trInput('cohort',d.cohort,{label:'양성 기수',max:20,placeholder:'1기'})}${trInput('homeRegion',d.homeRegion,{label:'사는 지역',max:40})}</div></section>
<section class="tr-fsec"><h3>연락처</h3><div class="tr-grid">${trInput('phone',d.phone,{label:'전화',type:'tel',max:40,inputmode:'tel'})}${trInput('email',d.email,{label:'이메일',type:'email',max:120})}</div></section>
<section class="tr-fsec"><h3>과목과 인정</h3><p class="tr-quiet">인정 강사로 고르면 인정 받은 날과 여섯 달 뒤 끝나는 날을 먼저 채워요.</p><div class="tr-subjs">${subjectRows}</div></section>
<section class="tr-fsec"><h3>출강 지역과 대상</h3>${trChecks('regions',d.regions,TR_REGIONS,{label:'출강할 수 있는 지역'})}${trChecks('audiences',d.audiences,TR_AUDIENCES,{label:'가르쳐 본 대상'})}</section>
<section class="tr-fsec"><h3>강사료와 시간</h3><div class="tr-grid">${trInput('feeWish',d.feeWish,{label:'희망 강사료(시간당 원)',inputmode:'numeric',max:12,placeholder:'150000'})}${trInput('feeNote',d.feeNote,{label:'강사료 메모',max:200,wide:true})}${trArea('availability',d.availability,{label:'가능한 요일과 시간',max:300,rows:2})}</div></section>
<section class="tr-fsec"><h3>경력과 자격</h3>${trArea('career',d.career,{label:'경력',max:3000,rows:5})}${trArea('credentials',d.credentials,{label:'자격과 인증',max:1000,rows:3})}</section>
<section class="tr-fsec"><h3>링크<span class="ws-n">${d.links.length}</span></h3>${links}${add('links','링크 더하기')}</section>
<section class="tr-fsec"><h3>강의 이력<span class="ws-n">${d.history.length}</span></h3>${history}${add('history','강의 이력 더하기')}</section>
<section class="tr-fsec"><h3>평가<span class="ws-n">${d.evaluations.length}</span></h3>${evaluations}${add('evaluations','평가 더하기')}</section>
<section class="tr-fsec"><h3>다음 할 일</h3><div class="tr-grid">${trInput('nextAction.date',d.nextAction.date,{label:'날짜',type:'date'})}${trInput('nextAction.text',d.nextAction.text,{label:'할 일',max:120,wide:true})}</div></section>
<section class="tr-fsec"><h3>동의와 메모</h3><div class="tr-grid">${trSelect('consent',d.consent,TR_CONSENTS,{label:'정보를 적어 두는 데 동의'})}${trInput('consentAt',d.consentAt,{label:'확인한 날',type:'date'})}</div>${trArea('note',d.note,{label:'메모',max:3000,rows:4})}</section>
</form>`;
  return `${trBarHtml(crumb,{actions})}<div class="ws-dscroll tr-dscroll" id="tr-dscroll"><div class="ws-dpad tr-pad">${form}</div></div>`;
}
async function trSave({revision}={}){
  const ed=trainers.edit;if(!ed||ed.saving)return false;
  let trainer;
  try{trainer=trDraftToTrainer(ed.draft);}catch(error){ed.error=error.message;trPaintDetail({keepScroll:true});trRevealError(error.path);return false;}
  if(!trainer.name){ed.error='이름을 적어 주세요.';trPaintDetail({keepScroll:true});document.getElementById('tr-f-name')?.focus?.();return false;}
  if(revision)ed.revision=revision;
  ed.saving=true;ed.error='';
  const button=document.getElementById('tr-btn-save');if(button){button.disabled=true;button.firstChild&&(button.firstChild.textContent='저장하는 중');}
  const user=trainers.userId,request=trainers.request,id=ed.id;
  try{
    const result=id==='new'
      ?await api('/api/shift-trainers',{requestId:ed.requestId,trainer})
      :await api('/api/shift-trainers/'+encodeURIComponent(id),{revision:ed.revision,trainer},'PUT');
    if(user!==trainers.userId||request!==trainers.request||trainers.edit!==ed)return false;
    const item=result?.item;if(!item)throw new Error('저장한 강사를 받지 못했어요.');
    trPlace(item);
    if(id==='new')trainers.roster.total=Math.max(trainers.roster.total,trainers.roster.items.length+trainers.roster.archivedCount);
    trainers.edit=null;trainers.sel=item.id;
    trRevealTrainer(item);
    trPaint();trainers.focus='row';trApplyFocus();
    trSay(item.archived?`「${item.name}」 강사 정보를 저장했어요. 다른 곳에서 먼저 보관해서 보관함에 있어요.`:id==='new'?`「${item.name}」 강사를 명부에 적었어요.`:`「${item.name}」 강사 정보를 저장했어요.`);
    return true;
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request||trainers.edit!==ed)return false;
    ed.saving=false;
    const current=error?.details?.current;
    if(error?.status===409&&error.code==='SYNK_TRAINERS_CONFLICT'&&current){ed.conflict=current;ed.error='';trPlace(current);}
    else if(error?.code==='SYNK_TRAINERS_GONE'){ed.error='이 요청으로 만든 강사는 이미 아주 지웠어요. 취소한 뒤 새 강사로 다시 적어 주세요.';}
    else if(error?.status===404){ed.error='다른 곳에서 이 강사를 지웠어요. 쓴 글을 따로 옮겨 두세요.';}
    else ed.error=String(error?.message||'저장하지 못했어요.');
    trPaint({top:false,lhead:false});trRevealError();
    return false;
  }
}
// 저장이 막히면 걸린 칸이나 폼 꼭대기의 알림이 보이게 옮긴다(긴 폼 아래쪽에서 저장해도 왜 막혔는지 보이게, 12-18 화면 검수 B4)
function trRevealError(at=''){
  if(typeof document==='undefined')return;
  const field=at?document.getElementById(`tr-f-${String(at).replace(/\./g,'-')}`):null;
  if(field){field.focus?.();return;}
  const box=document.getElementById('tr-conflict')||document.getElementById('tr-form-error');
  if(!box||box.hidden)return;
  box.scrollIntoView?.({block:'nearest'});box.focus?.({preventScroll:true});
}
// 서버가 돌려준 강사를 보관 여부에 맞는 목록에 둔다. 다른 곳에서 먼저 보관한 강사가 명부와 인원수에 섞이지 않게 한다(12-18 화면 검수 B6)
function trPlace(item){
  if(!item?.id)return;
  if(item.archived){
    if(trainers.roster.items.some(row=>row.id===item.id)){trRemove(trainers.roster.items,item.id);trainers.roster.archivedCount++;}
    if(trainers.archived.loaded)trUpsert(trainers.archived.items,item);
    return;
  }
  if(trainers.archived.items.some(row=>row.id===item.id)){trRemove(trainers.archived.items,item.id);trainers.roster.archivedCount=Math.max(0,trainers.roster.archivedCount-1);}
  trUpsert(trainers.roster.items,item);
}
function trClearQuery(){trainers.query='';const box=typeof document!=='undefined'?document.getElementById('tr-q'):null;if(box)box.value='';}
// 저장한 강사가 지금 거르기나 찾기에서 빠지면 거르기를 풀어 목록에 보이게 한다(12-18 화면 검수 B5). 다른 곳에서 보관한 강사는 보관함을 연다
function trRevealTrainer(item){
  if(item.archived){trainers.filter='archived';if(!trainers.archived.loaded&&!trainers.archived.loading)void trLoadArchived();return;}
  if(trainers.filter==='archived'||TR_FILTER_STAGES[trainers.filter]&&!TR_FILTER_STAGES[trainers.filter].includes(item.stage))trainers.filter='all';
  if(trainers.query&&!trRosterShown().some(row=>row.id===item.id))trClearQuery();
}
function trConflictTheirs(){
  const ed=trainers.edit;if(!ed?.conflict)return;
  const current=ed.conflict;
  trainers.edit=null;
  if(current.archived||!trStartEditState(current.id)){
    trainers.sel=current.id;trRevealTrainer(current);trPaint();
    trSay(current.archived?'다른 곳에서 이 강사를 보관했어요. 되살린 뒤 고쳐 주세요.':'최신 판을 찾지 못했어요.');
    return;
  }
  trainers.edit.base=current;trainers.edit.revision=current.revision;
  trPaint({top:false,lhead:false});trSay('최신 판을 불러왔어요.');
}

// ── 보관 · 되살리기 · 지우기 · 단계 ──
function trArchive(id){
  if(!trainers.roster.items.some(item=>item.id===id)||trainers.busy.has(id))return;
  // 고치던 글을 저장한 뒤라면 판이 올랐으니 보관할 때 다시 찾는다
  trGuard(()=>void trArchiveNow(id));
}
async function trArchiveNow(id){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t||trainers.busy.has(id))return;
  {
    const before=trRosterShown(),at=before.findIndex(item=>item.id===id);
    trainers.busy.add(id);
    try{
      const result=await api(`/api/shift-trainers/${encodeURIComponent(id)}/archive`,{revision:t.revision});
      const item=result.item;
      trRemove(trainers.roster.items,id);trainers.roster.archivedCount++;
      if(trainers.archived.loaded)trUpsert(trainers.archived.items,item);
      const after=trRosterShown();trainers.sel=(after[at]||after[at-1]||after[0])?.id||'';
      trPaint();trainers.focus='row';trApplyFocus();
      const run=()=>{if(trainers.undo?.run===run)trainers.undo=null;void trRestore(id,{revision:item.revision,undo:true});};
      trainers.undo={id,run};
      trToast(`「${item.name}」 강사를 보관했어요.`,{label:'되돌리기',run});
    }catch(error){
      if(error?.status===409&&error?.details?.current){trPlace(error.details.current);trKeepSelection();trPaint();trSay('다른 곳에서 먼저 바꿔서 보관하지 않았어요. 최신 판을 보여 드려요.');}
      else trSay(String(error?.message||'보관하지 못했어요.'));
    }finally{trainers.busy.delete(id);}
  }
}
async function trRestore(id,{revision,undo=false}={}){
  const t=trainers.archived.items.find(item=>item.id===id);
  const rev=revision??t?.revision;if(!rev||trainers.busy.has(id))return;
  trainers.busy.add(id);
  try{
    const result=await api(`/api/shift-trainers/${encodeURIComponent(id)}/restore`,{revision:rev});
    const item=result.item;
    trDropUndo(id);
    trRemove(trainers.archived.items,id);trainers.roster.archivedCount=Math.max(0,trainers.roster.archivedCount-1);trUpsert(trainers.roster.items,item);
    // 고치던 글이 있으면 고른 줄과 거르기를 그대로 둔다. 바꾸면 편집 칸이 화면에서 사라진 채 남는다(12-18 화면 Fable P2)
    if(trainers.tab==='roster'&&!trainers.edit){
      if(trainers.filter==='archived'){const shown=trRosterShown();trainers.sel=shown[0]?.id||'';}
      else{trainers.sel=item.id;if(TR_FILTER_STAGES[trainers.filter]&&!TR_FILTER_STAGES[trainers.filter].includes(item.stage))trainers.filter='all';}
    }
    trPaint();
    trSay(undo?`「${item.name}」 강사의 보관을 되돌렸어요.`:`「${item.name}」 강사를 되살렸어요.`);
  }catch(error){
    if(error?.status===409){trSay(undo?'그사이 다른 곳에서 이 강사를 바꿔서 되돌리지 않았어요.':'다른 곳에서 먼저 바꿨어요. 최신 판을 다시 받았어요.');trainers.archived.loadedAt=0;void trLoadArchived();void trLoadRoster();}
    else trSay(String(error?.message||'되살리지 못했어요.'));
  }finally{trainers.busy.delete(id);}
}
// 떠 있는 「보관했어요, 되돌리기」 알림이 이 강사를 가리키면 닫는다. 아주 지웠거나 되살린 강사의 되돌리기가 남지 않게 한다(12-18 화면 검수 A4 · C1)
function trDropUndo(id){
  const undo=trainers.undo;if(!undo||undo.id!==id)return;
  trainers.undo=null;
  if(typeof wsO!=='undefined'&&wsO?.toastRun===undo.run&&typeof wsOfficeToastHide==='function')wsOfficeToastHide();
}
function trAskDelete(id){
  const t=trainers.archived.items.find(item=>item.id===id);if(!t||typeof modal!=='function')return;
  modal('강사를 아주 지울까요?','',`<p class="notice">「${trEsc(t.name)}」 강사의 연락처, 과목, 강의 이력, 평가, 메모가 모두 지워져요. 되돌릴 수 없어요.</p><p class="form-error" id="tr-del-error" role="alert"></p><div class="modal-actions"><button type="button" class="btn" data-action="close-modal">취소</button><button type="button" class="btn primary" id="tr-del-confirm" data-tr-action="delete-confirm" data-tr-id="${trEsc(id)}">아주 지우기</button></div>`);
}
async function trDelete(id){
  const t=trainers.archived.items.find(item=>item.id===id);if(!t||trainers.busy.has(id))return;
  trainers.busy.add(id);
  const button=document.getElementById('tr-del-confirm');if(button)button.disabled=true;
  try{
    await api(`/api/shift-trainers/${encodeURIComponent(id)}?revision=${encodeURIComponent(t.revision)}`,undefined,'DELETE');
    const shown=trRosterShown(),at=shown.findIndex(item=>item.id===id);
    trDropUndo(id);
    trRemove(trainers.archived.items,id);trainers.roster.archivedCount=Math.max(0,trainers.roster.archivedCount-1);trainers.roster.total=Math.max(0,trainers.roster.total-1);
    const after=trRosterShown();trainers.sel=(after[at]||after[at-1]||after[0])?.id||'';
    if(typeof closeModal==='function')closeModal();
    trPaint();trSay(`「${t.name}」 강사를 아주 지웠어요.`);
  }catch(error){
    const box=document.getElementById('tr-del-error');
    const text=error?.status===409?'다른 곳에서 먼저 바꿨어요. 최신 판을 다시 받은 뒤 다시 해 주세요.':String(error?.message||'지우지 못했어요.');
    if(box)box.textContent=text;else trSay(text);
    if(button)button.disabled=false;
    if(error?.status===409){trainers.archived.loadedAt=0;void trLoadArchived();}
  }finally{trainers.busy.delete(id);}
}
async function trChangeStage(id,stage){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t||t.stage===stage||trainers.busy.has(id))return;
  if(trainers.edit?.id===id){trainers.edit.draft.stage=stage;trPaintDetail({keepScroll:true});trSay('단계를 바꿨어요. 저장하면 반영돼요.');return;}
  const before=t.stage;
  const send=async(item,next)=>api('/api/shift-trainers/'+encodeURIComponent(item.id),{revision:item.revision,trainer:{...item,stage:next}},'PUT');
  trainers.busy.add(id);
  try{
    const listed=trRosterShown(),at=listed.findIndex(item=>item.id===id);
    const result=await send(t,stage);
    trPlace(result.item);
    // 지금 거르기에서 빠지면 고른 줄을 이웃으로 옮기고 초점도 그 줄에 둔다(12-18 화면 검수 B5)
    const after=trRosterShown(),gone=!after.some(item=>item.id===id);
    if(gone&&trainers.sel===id)trainers.sel=(after[at]||after[at-1]||after[0])?.id||'';
    trPaint();if(gone){trainers.focus='row';trApplyFocus();}
    trToast(`「${t.name}」 강사를 「${trLabel(TR_STAGES,stage)}」 단계로 옮겼어요.`,{label:'되돌리기',run:async()=>{
      const latest=trainers.roster.items.find(item=>item.id===id);if(!latest)return;
      try{const back=await send(latest,before);trUpsert(trainers.roster.items,back.item);trPaint();trSay('단계를 되돌렸어요.');}
      catch(error){if(error?.status===409){trSay('그사이 다른 곳에서 이 강사를 바꿔서 되돌리지 않았어요.');void trLoadRoster();}else trSay(String(error?.message||'되돌리지 못했어요.'));}
    }});
  }catch(error){
    if(error?.status===409&&error?.details?.current){trPlace(error.details.current);trKeepSelection();trPaint();trSay('다른 곳에서 먼저 바꿔서 단계를 옮기지 않았어요. 최신 판을 보여 드려요.');}
    else trSay(String(error?.message||'단계를 옮기지 못했어요.'));
  }finally{trainers.busy.delete(id);}
}
async function trCopy(text,done){
  try{await navigator.clipboard.writeText(text);trSay(done);}catch{trSay('복사하지 못했어요. 글을 골라 직접 복사해 주세요.');}
}
function trCopyContact(t){
  const text=[t.name,t.phone,t.email].filter(Boolean).join('\n');
  if(!t.phone&&!t.email){trSay('적어 둔 연락처가 없어요.');return;}
  void trCopy(text,'연락처를 복사했어요.');
}

// ── 판단(수집 자료의 같은 판단 길) ──
// 수집 자료 화면(collectedCarriedNote)과 같은 규칙: 판단을 바꿔도 사람이 적은 메모는 옮기고, 「안 씀」의 까닭 단추 글은 옮기지 않는다.
// 서버는 note가 없으면 빈 글로 저장하므로, 옮기지 않으면 수집 자료 화면에서 적어 둔 메모가 이 화면의 글쇠 하나로 지워진다(12-18 화면 Fable P1).
const TR_SKIP_REASONS=['자격 안 됨','이 출처 빼기','이 주제 빼기'];
function trCarriedNote(decision){
  const note=String(decision?.note||''),reasons=typeof COLLECTED_SKIP_REASONS!=='undefined'&&Array.isArray(COLLECTED_SKIP_REASONS)?COLLECTED_SKIP_REASONS:TR_SKIP_REASONS;
  return !note||decision.status==='안 씀'&&reasons.includes(note)?'':note;
}
async function trDecide(row,status,{undo=false,expected,note}={}){
  if(!row||trainers.busy.has('p:'+row.id))return;
  const before=row.decision||null;
  // 이미 고른 판단을 다시 누르면 보낼 것이 없다(보내면 메모만 지워진다)
  if(!undo&&(before?.status||'')===status)return;
  const shown=trPostShown(),at=shown.findIndex(item=>item.id===row.id),user=trainers.userId,request=trainers.request;
  // 되돌리기는 앞 판단의 메모(「안 씀」 까닭 포함)를 그대로 되돌린다
  const carried=status?(note!==undefined?String(note||''):trCarriedNote(before)):'';
  const body={id:row.id,status,...(carried?{note:carried}:{}),expectedDecidedAt:expected!==undefined?expected:before?.decidedAt||null};
  trainers.busy.add('p:'+row.id);trPaint({top:false,lhead:false,list:false,props:false});
  try{
    const view=await api('/api/collected/lecturer/decision',body);
    if(user!==trainers.userId||request!==trainers.request)return;
    trainers.board.epoch++;trainers.board.data=view;trainers.board.loaded=true;trainers.board.error='';trainers.board.loadedAt=Date.now();
    // 수집 자료 화면이 들고 있는 같은 칸 판도 새 판으로 바꿔 둔다
    if(typeof collected!=='undefined'&&collected?.views&&collected.userId===trainers.userId)collected.views.lecturer=view;
    const after=(view?.rows||[]).find(item=>item.id===row.id);
    if(!trPostShown().some(item=>item.id===trainers.psel)){const next=trPostShown();trainers.psel=(next[at]||next[at-1]||next[0])?.id||'';}
    if(undo)trSay('판단을 되돌렸어요.');
    else{
      const previous=before?.status||'',previousNote=before?.note||'';
      trToast(status?`${TR_STATUS_TO[status]||status} 골랐어요.`:'판단을 지웠어요.',{label:'되돌리기',run:()=>{const latest=trPostFind(row.id);if(latest)void trDecide(latest,previous,{undo:true,expected:after?.decision?.decidedAt||null,note:previousNote});}});
    }
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request)return;
    if(error?.status===409){trSay(undo?'그사이 다른 곳에서 판단을 바꿔서 되돌리지 않았어요.':'다른 곳에서 먼저 판단을 바꿨어요. 최신 판을 다시 받았어요.');trainers.board.loadedAt=0;void trLoadBoard();}
    else trSay(String(error?.message||'판단을 남기지 못했어요.'));
  }finally{
    trainers.busy.delete('p:'+row.id);
    if(user===trainers.userId&&request===trainers.request){trPaint();if(trainers.tab==='postings'){trainers.focus='row';trApplyFocus();}}
  }
}
function trOpenPosting(row){
  const url=String(row?.url||'');if(!/^https?:\/\//i.test(url))return;
  window.open(url,'_blank','noopener,noreferrer');
}

// ── 칠하기 ──
function trPaint({top=true,lhead=true,list=true,detail=true,props=true}={}){
  if(typeof document==='undefined'||typeof state==='undefined'||state.tab!=='trainers')return;
  const appEl=document.getElementById('tr-app');if(!appEl)return;
  if(appEl.dataset.trTab!==trainers.tab){if(typeof render==='function')render();return;}
  const active=document.activeElement,activeId=active&&active!==document.body?active.id:'';
  if(top){const el=document.getElementById('tr-top');if(el)el.innerHTML=trTopHtml();}
  const inbox=document.getElementById('tr-inbox');if(inbox)inbox.dataset.detail=trainers.detail?'open':'closed';
  if(lhead){const el=document.getElementById('tr-seg');if(el)el.innerHTML=trSegHtml();}
  if(list){const el=document.getElementById('tr-list-body');if(el)el.innerHTML=trListBodyHtml();}
  if(detail)trPaintDetail({keepScroll:true,restoreFocus:false});
  if(props){const el=document.getElementById('tr-props');if(el)el.innerHTML=trPropsHtml();}
  if(activeId&&(!document.activeElement||document.activeElement===document.body)){const again=document.getElementById(activeId);if(again)again.focus({preventScroll:true});}
}
function trPaintDetail({keepScroll=true,restoreFocus=true}={}){
  const el=document.getElementById('tr-detail');if(!el)return;
  const key=trDetailKey(),same=el.dataset.trKey===key,top=same&&keepScroll?document.getElementById('tr-dscroll')?.scrollTop||0:0;
  const active=document.activeElement,activeId=restoreFocus&&active&&el.contains(active)?active.id:'';
  el.innerHTML=trDetailHtml();el.dataset.trKey=key;
  const scroller=document.getElementById('tr-dscroll');if(scroller&&top)scroller.scrollTop=top;
  if(activeId)document.getElementById(activeId)?.focus?.({preventScroll:true});
  if(trainers.tab==='roster'&&trainers.edit){const props=document.getElementById('tr-props');if(props)props.innerHTML=trPropsHtml();}
}
function trApplyFocus(){
  const want=trainers.focus;trainers.focus='';
  if(!want||typeof document==='undefined')return;
  if(want.startsWith('tab:')){document.getElementById(`tr-tab-${want.slice(4)}`)?.focus?.({preventScroll:true});return;}
  if(want==='form'){trFocusForm();return;}
  if(want==='detail'){document.getElementById('tr-d-title')?.focus?.({preventScroll:true});return;}
  if(want==='row'){
    const id=trainers.tab==='roster'?`tr-row-${trainers.sel}`:`tr-prow-${trainers.psel}`;
    const row=document.getElementById(id);
    if(row){row.focus({preventScroll:true});row.scrollIntoView?.({block:'nearest'});}
  }
}
function trScrollKey(id){
  if(id==='tr-list-body')return `${trainers.tab}|${trainers.tab==='roster'?trainers.filter:trainers.pview}|${trainers.tab==='roster'?trainers.query:trainers.pquery}`;
  return trDetailKey();
}
// 화면 틀이 다시 그린 뒤(wsAfterRender): 칸마다 밀어 둔 자리와 부탁받은 초점을 되살린다
function trainersAfterRender(){
  if(typeof document==='undefined'||typeof state==='undefined'||state.tab!=='trainers')return;
  if(!document.getElementById('tr-app'))return;
  for(const id of ['tr-list-body','tr-dscroll','tr-props']){
    const saved=trainers.scroll[id],el=document.getElementById(id);
    if(saved&&el&&!el.scrollTop&&saved.key===trScrollKey(id))el.scrollTop=saved.top;
  }
  trApplyFocus();
}

// ── 고르기와 옮기기 ──
function trSelectRow(id,{open=false,focus=false}={}){
  if(trainers.tab==='roster'){
    if(trainers.sel===id&&trainers.edit?.id===id){if(open)trBackSaveMain(true);return;}
    trGuard(()=>{trainers.sel=id;if(open)trBackSaveMain(true);trPaint();if(focus){trainers.focus='row';trApplyFocus();}});
  }else{
    trainers.psel=id;if(open)trBackSaveMain(true);trPaint();if(focus){trainers.focus='row';trApplyFocus();}
  }
}
function trMainEl(){return document.querySelector('.synk-workspace .workspace-main.main');}
// 휴대폰은 목록과 자세히를 한 칸씩 오간다. 자세히를 열 때 목록이 밀려 있던 자리를 적어 두고, 돌아올 때 되살린다.
// 760px 이하에서는 #main이 아니라 창이 스크롤하므로 둘을 함께 잰다(12-18 화면 Fable P2)
function trListY(){const main=trMainEl();return {main:Number(main?.scrollTop)||0,win:typeof window!=='undefined'?Number(window.scrollY)||0:0};}
function trBackSaveMain(open){
  if(!trIsPhone()){trainers.detail=open;return;}
  if(open&&!trainers.detail)trainers.mainTop=trListY();
  trainers.detail=open;
  if(open&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{const main=trMainEl();if(main)main.scrollTop=0;if(typeof window!=='undefined')window.scrollTo?.(0,0);});
}
function trBack(){
  const close=()=>{
    trainers.detail=false;trPaint();
    const y=trainers.mainTop||{main:0,win:0},main=trMainEl();trainers.mainTop=null;
    if(main)main.scrollTop=y.main||0;if(typeof window!=='undefined')window.scrollTo?.(0,y.win||0);
    trainers.focus='row';trApplyFocus();
  };
  if(trainers.tab==='roster'&&trainers.edit)trGuard(close);else close();
}
// 탭을 바꾸거나 다른 탭의 자세히로 건너가면 앞 탭 목록의 자리는 버린다. 그 자리로 돌아가면 한 번도 밀지 않은 목록이 엉뚱한 곳에서 열린다.
// 휴대폰이면 새 화면을 맨 위에서 연다(12-18 화면 Fable r2 FA1)
function trJumpTop(){
  trainers.mainTop=null;
  if(trIsPhone()&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{const main=trMainEl();if(main)main.scrollTop=0;if(typeof window!=='undefined')window.scrollTo?.(0,0);});
}
function trMove(delta){
  const list=trainers.tab==='roster'?trRosterShown():trPostShown();if(!list.length)return;
  const current=trainers.tab==='roster'?trainers.sel:trainers.psel;
  const at=list.findIndex(item=>item.id===current),next=list[at<0?0:Math.max(0,Math.min(list.length-1,at+delta))];
  if(next&&next.id!==current)trSelectRow(next.id,{focus:true,open:trainers.detail});
  else if(next){trainers.focus='row';trApplyFocus();}
}
function trSwitchTab(tab){
  if(tab!=='roster'&&tab!=='postings'||tab===trainers.tab)return;
  trGuard(()=>{trainers.tab=tab;trainers.detail=false;trJumpTop();trainers.focus='tab:'+tab;trKeepSelection();if(typeof render==='function')render();});
}
function trSetFilter(filter){
  if(!TR_FILTERS.some(([id])=>id===filter)||filter===trainers.filter)return;
  trGuard(()=>{
    trainers.filter=filter;
    if(filter==='archived'&&!trainers.archived.loaded&&!trainers.archived.loading)void trLoadArchived();
    const shown=trRosterShown();if(!shown.some(item=>item.id===trainers.sel))trainers.sel=shown[0]?.id||'';
    trPaint();
  });
}
function trSetPView(view){
  if(!TR_PVIEWS.some(([id])=>id===view)||view===trainers.pview)return;
  trainers.pview=view;const shown=trPostShown();if(!shown.some(row=>row.id===trainers.psel))trainers.psel=shown[0]?.id||'';
  trPaint();
}
function trGoTrainer(id){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t)return;
  // 고치던 글이 있으면 먼저 묻는다. 새 강사 폼이 열린 채 다른 강사를 고르면 고른 강사 대신 폼이 보였다(12-18 화면 검수 B1)
  trGuard(()=>{
    const crossing=trainers.tab!=='roster';
    trainers.tab='roster';trainers.sel=id;
    if(crossing){trainers.detail=trIsPhone();trJumpTop();}else trBackSaveMain(trIsPhone());
    if(trainers.filter==='archived'||TR_FILTER_STAGES[trainers.filter]&&!TR_FILTER_STAGES[trainers.filter].includes(t.stage))trainers.filter='all';
    if(trainers.query&&!trRosterShown().some(item=>item.id===id))trainers.query='';
    trainers.focus='detail';if(typeof render==='function')render();
  });
}
function trGoPosting(id){
  const row=trPostFind(id);if(!row)return;
  trGuard(()=>{
    const crossing=trainers.tab!=='postings';
    trainers.tab='postings';trainers.pview=trPostView(row);trainers.psel=id;
    if(crossing){trainers.detail=trIsPhone();trJumpTop();}else trBackSaveMain(trIsPhone());
    if(trainers.pquery&&!trPostShown().some(item=>item.id===id))trainers.pquery='';
    trainers.focus='detail';if(typeof render==='function')render();
  });
}

// ── 오른쪽 클릭 메뉴 ──
function trMenuIsOpen(){return Boolean(trainers.menu&&!trainers.menu.hidden);}
function trMenuEl(){
  if(trainers.menu?.isConnected)return trainers.menu;
  if(typeof document==='undefined'||!document.body||typeof document.createElement!=='function')return null;
  const menu=document.createElement('div');menu.className='ws-menu tr-menu';menu.id='tr-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','강사 메뉴');menu.hidden=true;
  menu.addEventListener('click',event=>{const item=event.target?.closest?.('.ws-mi');if(item&&!item.disabled)trMenuRun(item.dataset.trMi);});
  document.body.append(menu);trainers.menu=menu;return menu;
}
function trMenuItems(){
  if(trainers.tab==='postings'){
    const row=trCurrentPosting();if(!row)return [];
    const status=row.decision?.status||'',canDecide=trainers.board.data?.canDecide!==false,url=/^https?:\/\//i.test(String(row.url||''));
    return [['open','원문 열기','external','Enter',!url],null,...TR_DECISIONS.map((label,i)=>[`decide:${label}`,label,status===label?'check':'',String(i+1),!canDecide]),...(status?[['decide:','판단 지우기','','',!canDecide]]:[]),null,['copy-url','주소 복사','copy','',!url]];
  }
  const t=trCurrentTrainer();if(!t)return [];
  if(t.archived)return [['restore','되살리기','undo',''],['delete','아주 지우기','warn','']];
  return [['edit','편집','','E'],null,...TR_STAGES.map(([key,label])=>[`stage:${key}`,label,`dot:${TR_STAGE_TONE[key]}`,'',t.stage===key]),null,['copy-contact','연락처 복사','copy',''],['archive','보관','','']];
}
function trMenuOpen(row,x,y){
  const id=row?.dataset?.trId;if(!id)return;
  const prow=row.classList.contains('tr-prow');
  if(prow){trainers.psel=id;trPaint();}
  else if(trainers.sel!==id){if(trDirty()){trSelectRow(id);return;}trainers.edit=null;trainers.sel=id;trPaint();}
  const menu=trMenuEl();if(!menu)return;
  const items=trMenuItems();if(!items.length)return;
  menu.innerHTML=items.map(item=>{
    if(!item)return '<div class="ws-msep" role="separator"></div>';
    const [key,label,glyph,shortcut,disabled]=item;
    const lead=glyph.startsWith('dot:')?`<i class="tr-dot" data-tone="${glyph.slice(4)}" aria-hidden="true"></i>`:glyph?trGlyph(glyph):'<i class="tr-mi-blank" aria-hidden="true"></i>';
    return `<button type="button" class="ws-mi" role="menuitem" tabindex="-1" data-tr-mi="${trEsc(key)}" data-tr-key="${trEsc(shortcut)}"${disabled?' disabled':''}>${lead}<span>${trEsc(label)}</span>${shortcut?`<span class="ws-mk" aria-hidden="true">${trEsc(shortcut)}</span>`:''}</button>`;
  }).join('');
  trainers.menuFor=prow?`p:${id}`:`r:${id}`;menu.hidden=false;
  const box=row.getBoundingClientRect?.()||{left:0,bottom:0};
  if(!x&&!y){x=box.left+24;y=box.bottom;}
  const rect=menu.getBoundingClientRect?.()||{width:228,height:items.length*31+10},vw=Number(window.innerWidth)||1280,vh=Number(window.innerHeight)||800;
  menu.style.left=`${Math.round(Math.max(8,Math.min(x,vw-rect.width-8)))}px`;menu.style.top=`${Math.round(Math.max(8,Math.min(y,vh-rect.height-8)))}px`;
  menu.querySelector('.ws-mi:not(:disabled)')?.focus?.({preventScroll:true});
}
function trMenuClose({focus=false}={}){
  const menu=trainers.menu;if(!menu||menu.hidden)return;
  menu.hidden=true;trainers.menuFor=null;
  if(focus){trainers.focus='row';trApplyFocus();}
}
function trMenuRun(key){
  const target=trainers.menuFor;trMenuClose({focus:true});
  if(!target||!key)return;
  const [kind,id]=[target.slice(0,1),target.slice(2)];
  if(kind==='p'){
    const row=trPostFind(id);if(!row)return;
    if(key==='open')trOpenPosting(row);
    else if(key==='copy-url')void trCopy(String(row.url||''),'주소를 복사했어요.');
    else if(key.startsWith('decide:'))void trDecide(row,key.slice(7));
    return;
  }
  const t=trFind(id);if(!t)return;
  if(key==='edit')trStartEdit(id);
  else if(key.startsWith('stage:'))void trChangeStage(id,key.slice(6));
  else if(key==='copy-contact')trCopyContact(t);
  else if(key==='archive')void trArchive(id);
  else if(key==='restore')void trRestore(id);
  else if(key==='delete')trAskDelete(id);
}
function trMenuKey(event){
  if(!trMenuIsOpen())return;
  if(event.ctrlKey||event.metaKey||event.altKey){if(!['Control','Meta','Alt','Shift'].includes(event.key))trMenuClose();return;}
  event.preventDefault();
  if(event.isComposing||event.repeat)return;
  const menu=trainers.menu,items=[...menu.querySelectorAll('.ws-mi:not(:disabled)')],at=items.indexOf(document.activeElement),n=items.length;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){if(n)items[((at<0?(event.key==='ArrowDown'?-1:0):at)+(event.key==='ArrowDown'?1:-1)+n)%n]?.focus();}
  else if(event.key==='Home')items[0]?.focus();
  else if(event.key==='End')items[n-1]?.focus();
  else if(event.key==='Enter'||event.key===' '){const item=items[at]||items[0];if(item)trMenuRun(item.dataset.trMi);}
  else if(event.key==='Escape'||event.key==='Tab')trMenuClose({focus:true});
  else{
    const name={KeyE:'E',Digit1:'1',Digit2:'2',Digit3:'3',Digit4:'4',Numpad1:'1',Numpad2:'2',Numpad3:'3',Numpad4:'4'}[event.code];
    const pick=name&&items.find(item=>item.dataset.trKey===name);if(pick)trMenuRun(pick.dataset.trMi);
  }
}

// ── 글쇠 ──
function trKey(event){
  if(typeof state==='undefined'||state.tab!=='trainers'||typeof document==='undefined'||!document.getElementById('tr-app'))return;
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||trMenuIsOpen())return;
  const target=event.target,editable=typeof wsIsEditable==='function'?wsIsEditable(target):/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName||'')||Boolean(target?.isContentEditable);
  const layer=trLayerOpen(),ctrl=event.ctrlKey||event.metaKey;
  if(ctrl&&!event.altKey&&!event.shiftKey&&event.key==='Enter'){
    if(!layer&&trainers.tab==='roster'&&trainers.edit){event.preventDefault();void trSave();}
    return;
  }
  if(event.key==='Escape'&&!ctrl&&!event.altKey){
    if(layer)return;
    if(target?.id==='tr-q'||target?.id==='tr-pq'){
      event.preventDefault();
      if(target.value){target.value='';if(target.id==='tr-q')trainers.query='';else trainers.pquery='';trKeepSelection();trPaint({top:false,lhead:false});}
      else target.blur();
      return;
    }
    if(trainers.tab==='roster'&&trainers.edit){event.preventDefault();trCancelEdit();return;}
    if(trainers.detail&&trIsPhone()){event.preventDefault();trBack();}
    return;
  }
  if(target?.classList?.contains('tr-tab')&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();trSwitchTab(trainers.tab==='roster'?'postings':'roster');return;}
  if(ctrl||event.altKey||layer||editable)return;
  const code=event.code,inList=Boolean(target?.closest?.('#tr-list-body'));
  if(code==='KeyJ'&&!event.shiftKey||code==='ArrowDown'&&inList){event.preventDefault();trMove(1);return;}
  if(code==='KeyK'&&!event.shiftKey||code==='ArrowUp'&&inList){event.preventDefault();trMove(-1);return;}
  if(code==='Slash'&&!event.shiftKey){event.preventDefault();const box=document.getElementById(trainers.tab==='roster'?'tr-q':'tr-pq');box?.focus();box?.select?.();return;}
  if(event.shiftKey)return;
  if(trainers.tab==='roster'){
    if(code==='KeyN'){event.preventDefault();trRequestNew();return;}
    if(code==='KeyE'){const t=trCurrentTrainer();if(t&&!t.archived&&trainers.edit?.id!==t.id){event.preventDefault();trStartEdit(t.id);}return;}
    if(event.key==='Enter'&&target?.classList?.contains('tr-row')&&trIsPhone()){event.preventDefault();trSelectRow(target.dataset.trId,{open:true});}
    return;
  }
  if(event.key==='Enter'&&(target===document.body||target?.classList?.contains('tr-prow'))){const row=trCurrentPosting();if(row){event.preventDefault();trOpenPosting(row);}return;}
  const pick={Digit1:0,Digit2:1,Digit3:2,Digit4:3,Numpad1:0,Numpad2:1,Numpad3:2,Numpad4:3}[code];
  if(pick!==undefined){const row=trCurrentPosting();if(row&&trainers.board.data?.canDecide!==false){event.preventDefault();void trDecide(row,TR_DECISIONS[pick]);}}
}

// ── 누름 ──
function trClick(event){
  const button=event.target?.closest?.('[data-tr-action]');if(!button||button.disabled)return;
  const inApp=document.getElementById('tr-app')?.contains(button),inOverlay=document.getElementById('overlay')?.contains(button);
  if(!inApp&&!inOverlay)return;
  const action=button.dataset.trAction,id=button.dataset.trId||'';
  if(action==='tab')return trSwitchTab(button.dataset.trTab);
  if(action==='refresh'||action==='retry')return trRefresh();
  if(action==='new')return trRequestNew();
  if(action==='filter')return trSetFilter(button.dataset.trFilter);
  if(action==='pview')return trSetPView(button.dataset.trView);
  if(action==='select'||action==='pselect')return trSelectRow(id,{open:trIsPhone()});
  if(action==='back')return trBack();
  if(action==='edit')return trStartEdit(trainers.sel);
  if(action==='cancel')return trCancelEdit();
  if(action==='save'){event.preventDefault();return void trSave();}
  if(action==='archive')return void trArchive(trainers.sel);
  if(action==='restore')return void trRestore(trainers.sel);
  if(action==='delete')return trAskDelete(trainers.sel);
  if(action==='delete-confirm')return void trDelete(id);
  if(action==='copy'){const t=trCurrentTrainer();if(!t)return;const field=button.dataset.trCopy;return void trCopy(String(t[field]||''),field==='phone'?'전화번호를 복사했어요.':'이메일을 복사했어요.');}
  if(action==='add-row')return trRowsAdd(button.dataset.trList);
  if(action==='del-row')return trRowsRemove(button.dataset.trList,Number(button.dataset.trIndex));
  if(action==='conflict-mine'){const ed=trainers.edit;if(!ed?.conflict)return;const revision=ed.conflict.revision;ed.base=ed.conflict;ed.conflict=null;return void trSave({revision});}
  if(action==='conflict-theirs')return trConflictTheirs();
  // 계속 쓰기: 편집 칸이 다른 탭에 가려 있으면 명부로 돌아와 편집 칸을 보인다(12-18 화면 검수 B1)
  if(action==='leave-keep'){
    trainers.pending=null;if(typeof closeModal==='function')closeModal();
    const ed=trainers.edit;
    if(ed&&trainers.tab!=='roster'){trainers.tab='roster';trainers.detail=true;if(ed.id!=='new')trainers.sel=ed.id;if(typeof render==='function')render();}
    else if(ed&&ed.id!=='new'&&trainers.sel!==ed.id){trainers.sel=ed.id;trainers.detail=true;trPaint();}
    return trFocusForm();
  }
  if(action==='leave-drop'){const next=trainers.pending;trainers.pending=null;if(typeof closeModal==='function')closeModal();trainers.edit=null;if(next)next();else trPaint();return;}
  if(action==='leave-save'){const next=trainers.pending;trainers.pending=null;if(typeof closeModal==='function')closeModal();return void trSave().then(ok=>{if(ok&&next)next();});}
  if(action==='decide'){const row=trCurrentPosting();if(row)void trDecide(row,button.dataset.trStatus||'');return;}
  if(action==='go-trainer')return trGoTrainer(id);
  if(action==='go-posting')return trGoPosting(id);
}

if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('click',trClick);
  document.addEventListener('keydown',trMenuKey,true);
  document.addEventListener('keydown',trKey);
  document.addEventListener('contextmenu',event=>{
    if(typeof state==='undefined'||state.tab!=='trainers')return;
    const row=event.target?.closest?.('#tr-list-body .tr-row');if(!row)return;
    event.preventDefault();trMenuOpen(row,event.clientX,event.clientY);
  });
  document.addEventListener('pointerdown',event=>{if(trMenuIsOpen()&&!trainers.menu.contains(event.target))trMenuClose();},true);
  document.addEventListener('scroll',event=>{
    if(trMenuIsOpen()&&!trainers.menu.contains(event.target))trMenuClose();
    const id=event.target?.id;
    if(id==='tr-list-body'||id==='tr-dscroll'||id==='tr-props')trainers.scroll[id]={key:trScrollKey(id),top:event.target.scrollTop};
  },true);
  document.addEventListener('input',event=>{
    const target=event.target;
    if(target?.id==='tr-q'||target?.id==='tr-pq'){
      if(target.id==='tr-q')trainers.query=target.value;else trainers.pquery=target.value;
      trKeepSelection();trPaint({top:false,lhead:false});return;
    }
    if(target?.dataset?.trF&&target.closest?.('#tr-form'))trFieldEvent(target);
  });
  document.addEventListener('change',event=>{
    const target=event.target;
    if(target?.dataset?.trF&&target.closest?.('#tr-form'))trFieldEvent(target,{structural:true});
  });
  document.addEventListener('submit',event=>{if(event.target?.id==='tr-form'){event.preventDefault();void trSave();}});
}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
  window.addEventListener('resize',()=>trMenuClose());
  // 고치던 글이 있으면 창을 닫거나 새로 고치기 전에 브라우저가 한 번 묻는다
  window.addEventListener('beforeunload',event=>{if(trDirty()){event.preventDefault();event.returnValue='';}});
}
