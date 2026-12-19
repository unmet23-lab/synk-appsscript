'use strict';
// ACADEMY 강사(12-18): 강사 명부와 강사 모집 공고를 한 화면의 두 탭으로 본다.
// 설계: docs/SHIFT/강사관리와_모집공고_설계_20261218.md 3~5절. 관리자만, 체험 화면 밖에서만 연다(서버 shift-trainers-routes.mjs, workspace-access.js와 같은 관문).
// 짜임은 사무실(marin-home.js)의 목록, 자세히, 맥락 칸 클래스를 쓰고, 아이디(tr-)와 단추 동작(data-tr-action), 단축키 처리는 이 화면 것으로 따로 둔다.
// 공고와 강사를 견주는 일은 이 브라우저 안에서만 한다. 강사 정보는 수집 서버나 외부 AI로 보내지 않는다.

const TR_STAGES=[['lead','대표 강사'],['active','활동 중'],['assignable','배정 후보'],['training','양성 중'],['candidate','후보'],['resting','쉬는 중'],['ended','끝남']];
const TR_STAGE_TONE={lead:'ink',active:'green',assignable:'green',training:'amber',candidate:'amber',resting:'faint',ended:'faint'};
const TR_KINDS=[['staff','SYNK 소속'],['freelance','외부 강사'],['trainee','양성생']];
const TR_SUBJECTS=[['ai-basics','AI 특강'],['docs','AI 문서와 보고서'],['automation','AI 업무 자동화'],['nocode','바이브코딩'],['video','AI 영상'],['marketing','가게 홍보물과 SNS'],['literacy','AI 리터러시와 진로'],['startup','창업과 사업계획서'],['digital','디지털 기초와 스마트폰']];
const TR_LEVELS=[['can','가르칠 수 있음'],['assignable','배정 후보'],['certified','인정 강사']];
const TR_AUDIENCES=[['office','직장인'],['public','공공기관'],['owner','소상공인'],['senior','어르신'],['youth','청소년'],['college','대학생']];
const TR_REGIONS=[['seoul','서울'],['busan','부산'],['daegu','대구'],['incheon','인천'],['gwangju','광주'],['daejeon','대전'],['ulsan','울산'],['sejong','세종'],['gyeonggi','경기'],['gangwon','강원'],['chungbuk','충북'],['chungnam','충남'],['jeonbuk','전북'],['jeonnam','전남'],['gyeongbuk','경북'],['gyeongnam','경남'],['jeju','제주'],['online','온라인']];
const TR_EVAL_KINDS=[['demo','시범 수업'],['class','실제 수업'],['review','검토']];
const TR_CONSENTS=[['unknown','아직 안 물어봄'],['agreed','받음'],['withdrawn','거둠']];
// 「할 일」은 다음 할 일이 있는 강사를 날짜 차례로 모아 본다(늦은 것부터). 아침에 오늘 연락할 강사를 한 번에 챙기는 보기다(12-19)
const TR_FILTERS=[['all','전체'],['todo','할 일'],['active','활동'],['growing','양성'],['paused','멈춤'],['archived','보관']];
const TR_FILTER_STAGES={active:['lead','active','assignable'],growing:['training','candidate'],paused:['resting','ended']};
const TR_PVIEWS=[['new','새로 들어옴'],['decided','판단함'],['filtered','걸러짐'],['expired','지남']];
// 저장하는 판단은 수집함과 같은 네 낱말이고, 강사 모집 공고에서는 공고에 맞는 말로 보인다(수집함의 강사 모집 칸도 같은 말, 12-19)
const TR_DECISIONS=['써 볼 것','써 봄','보류','안 씀'];
const TR_DECISION_LABELS={'써 볼 것':'지원할 것','써 봄':'지원함','보류':'보류','안 씀':'넘김'};
const TR_STATUS_TO={'써 볼 것':'「지원할 것」으로','써 봄':'「지원함」으로','보류':'「보류」로','안 씀':'「넘김」으로'};
const TR_TAKE=[['gain','맡을 수 있는 강의'],['how','지원하는 법'],['cost','준비할 것'],['where','쓸 곳'],['risk','걸리는 점']];
const TR_POST_EMPTY={new:'새로 들어온 공고가 없어요. 하루 네 번 새 공고를 찾아 여기에 올려요.',decided:'아직 고른 공고가 없어요. 공고를 열어 지원할 것, 지원함, 보류, 넘김 가운데 하나를 고르면 여기에 모여요.',filtered:'걸러진 공고가 없어요.',expired:'마감이 지난 공고가 없어요.'};
const TR_COUNTED=['lead','active','assignable'],TR_GROWING=['training','candidate'];
const TR_ROW_LIMITS={links:6,history:200,evaluations:100};
const TR_STALE_MS=60000;
const TR_FIELD_LABELS={name:'이름',stage:'단계',kind:'소속',cohort:'기수',phone:'전화',email:'이메일',homeRegion:'사는 지역',regions:'출강 지역',subjects:'과목',audiences:'가르쳐 본 대상',feeWish:'희망 강사료',feeNote:'강사료 메모',availability:'가능한 시간',career:'경력',credentials:'자격과 인증',links:'링크',history:'강의 이력',evaluations:'평가',nextAction:'다음 할 일',consent:'동의 상태',consentAt:'동의 확인한 날',note:'메모'};
const TR_EDIT_FIELDS=Object.keys(TR_FIELD_LABELS);
// 그 자리에서 고치기(12-19 유호님 「조금 더 신경써서 기능적이나 직관적이게 고객입장에서 더 편리해야해」): 자세히의 한 칸만 입력칸으로 바꾸고,
// 저장할 때는 그 칸의 값만 지금 가진 최신 판 위에 얹어 보낸다. 다른 칸을 다른 곳에서 고쳤어도 덮지 않고, 같은 칸을 고쳤으면 충돌로 보인다.
const TR_SECTIONS={
  contact:{label:'연락처',fields:['phone','email'],single:true},
  home:{label:'사는 지역',fields:['homeRegion'],single:true},
  cohort:{label:'양성 기수',fields:['cohort'],single:true},
  regions:{label:'출강 지역',fields:['regions']},
  audiences:{label:'가르쳐 본 대상',fields:['audiences']},
  fee:{label:'강사료',fields:['feeWish','feeNote'],single:true},
  availability:{label:'가능한 시간',fields:['availability']},
  subjects:{label:'과목',fields:['subjects']},
  career:{label:'경력과 자격',fields:['career','credentials']},
  links:{label:'링크',fields:['links'],rows:true},
  history:{label:'강의 이력',fields:['history'],rows:true},
  evaluations:{label:'평가',fields:['evaluations'],rows:true},
  next:{label:'다음 할 일',fields:['nextAction'],single:true},
  note:{label:'메모',fields:['note']},
};
// 찾기와 붙여 넣기에서 대상으로 읽는 낱말(낱말 그대로 견준다). 「대학교」는 먼저 「대학」으로 줄여 「학교」로 읽히지 않게 한다
const TR_AUDIENCE_WORDS={office:['직장인','회사원','임직원','사무직','직원'],public:['공공기관','공무원','관공서','구청','시청','공단'],owner:['소상공인','자영업','자영업자','사장님','가게'],senior:['어르신','시니어','노인','실버','중장년'],youth:['청소년','학생','중학생','고등학생','초등학생','초등','중학교','고등학교','초등학교','학교'],college:['대학생','대학','청년']};
const TR_LINK_NAMES=[[/(^|\.)instagram\.com$/i,'인스타그램'],[/(^|\.)(youtube\.com|youtu\.be)$/i,'유튜브'],[/(^|\.)blog\.naver\.com$/i,'네이버 블로그'],[/(^|\.)brunch\.co\.kr$/i,'브런치'],[/(^|\.)facebook\.com$/i,'페이스북'],[/(^|\.)linkedin\.com$/i,'링크드인'],[/(^|\.)notion\.(so|site)$/i,'노션'],[/(^|\.)github\.com$/i,'깃허브'],[/(^|\.)tistory\.com$/i,'티스토리'],[/(^|\.)threads\.net$/i,'스레드']];

// 견주기(설계 4절 견주기 표): 공고의 제목, 모집 분야, 요약에 이 낱말이 하나라도 있으면 그 과목이다. 빈칸을 지우고 소문자로 본다.
const TR_SUBJECT_WORDS={
  'ai-basics':['생성형','챗gpt','chatgpt','챗지피티','인공지능','ai활용','ai기초','ai특강','ai교육','ai입문','ai·sw','aisw','sw·ai','프롬프트'],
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
  busy:new Set(),detail:false,mainTop:null,scroll:{},request:0,menu:null,menuFor:null,menuFrom:'',menuReturn:'',menuSkip:'',menuAt:0,focus:'',pending:null,
  // undo: 지금 떠 있는 「보관했어요, 되돌리기」 알림이 가리키는 강사({id, run})
  undo:null};

function trDecisionLabel(status){return TR_DECISION_LABELS[status]||String(status||'');}
function trLabel(list,key){return (list.find(([id])=>id===key)||[])[1]||String(key??'');}
// 표준 전역 escape(주소 인코딩)에 기대지 않고 다섯 글자를 직접 바꾼다(12-18 화면 검수 B13)
function trEsc(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);}
// 더하기 그림은 화면 틀의 그림 묶음에 없어 같은 결로 여기에 둔다(없는 이름은 서류함 그림으로 나온다)
function trGlyph(name){if(name==='plus')return '<svg class="ws-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5.5v13M5.5 12h13"/></svg>';return typeof workspaceShellGlyph==='function'?workspaceShellGlyph(name):'';}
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
function trMonthDay(day,today=trToday()){if(!trIsDay(day))return '';const [y,m,d]=day.split('-').map(Number);return y===Number(String(today).slice(0,4))?`${m}월 ${d}일`:`${y}년 ${m}월 ${d}일`;}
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
function trSubjectsIn(...parts){
  const text=trNorm(parts.map(value=>String(value??'')).join(' '));
  return TR_SUBJECTS.map(([key])=>key).filter(key=>(TR_SUBJECT_WORDS[key]||[]).some(word=>text.includes(word)));
}
function trPostingSaid(row){return trSubjectsIn(row?.title,trFact(row,'모집 분야'),row?.summary);}
// 공고 글에 과목이 뚜렷하지 않으면(「IT 분야 강사 인력풀」) 모으며 적은 「맡을 수 있는 강의」에서 짐작하고, 화면에 짐작이라고 밝힌다(12-19)
function trPostingSubjects(row){const said=trPostingSaid(row);return said.length?said:trSubjectsIn(row?.take?.gain);}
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
// 출강 지역을 아직 적지 않은 강사는 지역이 안 맞는 것이 아니라 모르는 것이라, 과목이 맞으면 unplaced(「출강 지역을 적으면 맞는 강사」)로 모아 놓치지 않게 한다(12-19)
function trMatchPosting(row,items,today=trToday()){
  const keys=trPostingSubjects(row),place=trPostingPlace(row),out={keys,place,counted:[],growing:[],expired:[],unplaced:[]};
  for(const trainer of Array.isArray(items)?items:[]){
    if(!trainer||trainer.archived)continue;
    const counted=TR_COUNTED.includes(trainer.stage),growing=TR_GROWING.includes(trainer.stage);
    if(!counted&&!growing)continue;
    const subject=trSubjectState(trainer,keys,today);
    if(!trRegionPass(trainer,place)){
      if(counted&&subject==='ok'&&!(Array.isArray(trainer.regions)&&trainer.regions.length))out.unplaced.push(trainer);
      continue;
    }
    if(subject==='ok')(counted?out.counted:out.growing).push(trainer);
    else if(subject==='expired')out.expired.push(trainer);
  }
  return out;
}
function trPostView(row){if(row?.decision)return 'decided';const status=row?.screen?.status;return status==='filtered'?'filtered':status==='expired'?'expired':'new';}
// 강사 한 사람에게 어울리는 공고: 걸러지거나 지난 공고, 「안 씀」, 과목을 알아보지 못한 공고, 마감 없는 정정 공지는 빼고 마감이 가까운 순(상시 모집은 뒤)
function trPostingOpen(row,today=trToday()){
  const view=trPostView(row);
  return view!=='filtered'&&view!=='expired'&&row.decision?.status!=='안 씀'&&!trIsNotice(row)&&!(trIsDay(row.deadline)&&row.deadline<today);
}
function trTrainerPostings(trainer,rows,today=trToday()){
  if(!trainer||trainer.archived)return [];
  const key=row=>trIsDay(row.deadline)?row.deadline:'9999-12-31';
  return (Array.isArray(rows)?rows:[]).filter(row=>{
    if(!trPostingOpen(row,today))return false;
    const keys=trPostingSubjects(row);
    return keys.length>0&&trRegionPass(trainer,trPostingPlace(row))&&trSubjectState(trainer,keys,today)==='ok';
  }).sort((a,b)=>key(a).localeCompare(key(b))||String(b.firstSeenAt||'').localeCompare(String(a.firstSeenAt||'')));
}
// 출강 지역을 아직 안 적은 강사가 지역을 적으면 견줄 수 있는 공고 수(과목은 맞고 지역이 정해진 열린 공고)
function trRegionGain(trainer,rows,today=trToday()){
  if(!trainer||trainer.archived||Array.isArray(trainer.regions)&&trainer.regions.length)return 0;
  return (Array.isArray(rows)?rows:[]).filter(row=>{
    if(!trPostingOpen(row,today)||trPostingPlace(row).any)return false;
    const keys=trPostingSubjects(row);
    return keys.length>0&&trSubjectState(trainer,keys,today)==='ok';
  }).length;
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
  return [t.name,t.cohort,t.homeRegion,t.phone,t.email,t.feeNote,t.note,t.career,t.credentials,t.availability,trLabel(TR_STAGES,t.stage),trLabel(TR_KINDS,t.kind),
    ...(t.regions||[]).map(key=>trLabel(TR_REGIONS,key)),...(t.audiences||[]).map(key=>trLabel(TR_AUDIENCES,key)),...(t.subjects||[]).map(subject=>trLabel(TR_SUBJECTS,subject.key)),
    ...(t.history||[]).map(row=>`${row.org||''} ${row.subject||''}`)].join(' ');
}
// 찾기 낱말 하나를 읽는다. 「경기도」는 경기, 「중학생」은 청소년, 「유튜브」는 AI 영상처럼 화면의 이름으로도 견주고, 낱말이 모두 맞는 강사만 남긴다.
// 그래서 학교 의뢰가 오면 「영상 경기 청소년」처럼 쳐서 바로 고를 수 있다(12-19)
// 낱말이 통째로 지역 이름일 때만 그 지역으로 읽는다. 「서울시」, 「경기도」, 「충청북도」, 「광주광역시」는 읽고 「서울대」, 「세종대」, 「강원우」는 글자 그대로 찾는다(12-19 검수 B4)
const TR_REGION_TAIL=/^(?:특별시|광역시|특별자치시|특별자치도|시|도|지역|권)?$/;
function trRegionOf(norm){
  for(const [key,pattern] of TR_SIDO){const hit=norm.match(pattern);if(hit&&hit.index===0&&TR_REGION_TAIL.test(norm.slice(hit[0].length)))return key;}
  if(norm.startsWith('광주')&&TR_REGION_TAIL.test(norm.slice(2)))return 'gwangju';
  return /^(온라인|비대면|화상|줌|zoom)$/i.test(norm)?'online':'';
}
function trTokenInfo(token){
  const norm=trNorm(token),alts=new Set([norm]),info={alts:[],subject:'',region:'',audience:''};
  if(!norm)return info;
  const region=trRegionOf(norm);
  if(region){info.region=region;alts.add(trNorm(trLabel(TR_REGIONS,region)));}
  const audience=Object.keys(TR_AUDIENCE_WORDS).find(key=>norm===trNorm(trLabel(TR_AUDIENCES,key))||TR_AUDIENCE_WORDS[key].includes(norm==='대학교'?'대학':norm));
  if(audience&&!info.region){info.audience=audience;alts.add(trNorm(trLabel(TR_AUDIENCES,audience)));}
  if(!info.region&&!info.audience&&norm.length>=2&&!/^[a-z0-9]{1,2}$/.test(norm)){
    const subject=TR_SUBJECTS.find(([key,label])=>trNorm(label).includes(norm)||(TR_SUBJECT_WORDS[key]||[]).some(word=>word===norm||norm.length>=3&&word.includes(norm)));
    if(subject){info.subject=subject[0];alts.add(trNorm(subject[1]));}
  }
  info.alts=[...alts];
  return info;
}
function trTokens(query){return String(query??'').split(/[\s,，、·ㆍ・/]+/).filter(Boolean).slice(0,8).map(trTokenInfo).filter(info=>info.alts.length);}
// 강사가 이 거르기에 드는지(보관함은 보관한 강사만, 할 일은 다음 할 일이 있는 강사만, 나머지는 단계로)
function trInFilter(t,filter=trainers.filter){
  if(!t)return false;
  if(filter==='archived')return Boolean(t.archived);
  if(t.archived)return false;
  if(filter==='todo')return Boolean(t.nextAction);
  const stages=TR_FILTER_STAGES[filter];return !stages||stages.includes(t.stage);
}
function trTodoKey(t){return trIsDay(t?.nextAction?.date)?t.nextAction.date:'9999-12-31';}
function trRosterShown(){
  const tokens=trTokens(trainers.query),filter=trainers.filter;
  const base=filter==='archived'?trainers.archived.items:trainers.roster.items;
  const list=base.filter(t=>{
    if(filter!=='archived'&&!trInFilter(t,filter))return false;
    if(!tokens.length)return true;
    const text=trNorm(trSearchText(t));
    return tokens.every(info=>info.alts.some(alt=>text.includes(alt)));
  });
  if(filter==='todo')return list.sort((a,b)=>trTodoKey(a).localeCompare(trTodoKey(b))||String(a.name).localeCompare(String(b.name),'ko')||String(a.id).localeCompare(String(b.id)));
  const split=trQuerySplit(list,tokens);return split?[...split.direct,...split.other]:list;
}
// 과목, 출강 지역, 대상으로 알아본 낱말이 있으면 그 칸에 정말 적힌 강사(direct)와, 사는 곳이나 경력 같은 다른 칸에 그 낱말이 있는 강사(other)로 나눈다.
// 「서울」을 쳤을 때 서울에 살지만 부산만 다니는 강사가 「서울 출강」으로 읽히지 않게 한다(12-19 검수 F3). 알아본 낱말이 없으면 null
function trQuerySplit(list,tokens=trTokens(trainers.query)){
  const known=tokens.filter(info=>info.region||info.subject||info.audience);if(!known.length)return null;
  const hit=t=>known.every(info=>info.region?(t.regions||[]).includes(info.region):info.subject?(t.subjects||[]).some(subject=>subject.key===info.subject):(t.audiences||[]).includes(info.audience));
  const direct=[],other=[];for(const t of list)(hit(t)?direct:other).push(t);
  return {direct,other};
}
// 찾기 낱말 가운데 과목, 지역, 대상으로 알아본 것을 목록 위에 한 줄로 알린다. 다른 칸에서 찾은 강사가 섞였으면 그렇다고 적는다
function trQueryHintText(query,shown=null){
  const parts=[],split=shown?trQuerySplit(shown,trTokens(query)):null;
  for(const info of trTokens(query)){
    if(info.subject)parts.push(`「${trLabel(TR_SUBJECTS,info.subject)}」 과목`);
    else if(info.region)parts.push(info.region==='online'?'「온라인」 출강':`「${trLabel(TR_REGIONS,info.region)}」 출강`);
    else if(info.audience)parts.push(`「${trLabel(TR_AUDIENCES,info.audience)}」 대상`);
  }
  if(!parts.length)return '';
  const what=[...new Set(parts)].join(', ');
  if(!split?.other.length)return `${what}으로 찾았어요.`;
  if(!split.direct.length)return `${what}으로 적힌 강사는 없어요. 경력이나 사는 곳 같은 다른 칸에 그 낱말이 있는 강사예요.`;
  return `${what}으로 찾았어요. 다른 칸에 그 낱말이 있는 강사도 ${trainers.filter==='todo'?'함께 보여요.':'아래에 따로 모았어요.'}`;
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
function trDirty(){const ed=trainers.edit;return Boolean(ed)&&trSnap(ed.draft)!==ed.snapshot;}
function trIsPhone(){return typeof wsClientMode==='function'?wsClientMode()==='phone':typeof window!=='undefined'&&Number(window.innerWidth)<=760;}
function trLayerOpen(){return typeof wsLayerOpen==='function'?wsLayerOpen():Boolean(typeof document!=='undefined'&&document.getElementById?.('overlay')?.children?.length);}
function trToast(text,options){if(typeof wsOfficeToast==='function')wsOfficeToast(text,options||{});else if(typeof notify==='function')notify(text);}
// 단추 없는 알림도 되돌리기 알림과 같은 자리 하나에 띄운다. 새 알림이 앞 알림을 바꿔, 둘이 위아래로 겹치지 않는다(12-19 검수 A1)
function trSay(text){if(!text)return;trToast(text);}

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
  const stateText=trainers.tab==='roster'?trRosterStateText():trBoardStateText(),late=trainers.tab==='roster'&&roster.loaded&&!roster.error&&trLateCount()>0;
  // 늦은 할 일이 있으면 그 글을 누르면 「할 일」 보기로 간다
  const stateHtml=late?`<p class="tr-state"><button type="button" class="tr-state-go" id="tr-state-late" data-tr-action="filter" data-tr-filter="todo">${trEsc(stateText)}</button></p>`:`<p class="tr-state">${trEsc(stateText)}</p>`;
  return `<div class="tr-tabs" role="tablist" aria-label="ACADEMY 강사">${tabs.map(([id,label,n])=>`<button type="button" role="tab" class="tr-tab" id="tr-tab-${id}" aria-selected="${trainers.tab===id}" tabindex="${trainers.tab===id?0:-1}" data-tr-action="tab" data-tr-tab="${id}">${label}${n!==''?`<span class="ws-n">${n}</span>`:''}</button>`).join('')}</div>${stateHtml}<div class="tr-top-acts"><button type="button" class="ws-btn ws-btn-text" id="tr-refresh" data-tr-action="refresh">새로 받기</button>${trainers.tab==='roster'?`<button type="button" class="ws-btn ws-btn-primary" id="tr-new" data-tr-action="new" aria-keyshortcuts="N">새 강사<kbd class="ws-kbd" aria-hidden="true">N</kbd></button>`:''}</div>`;
}
function trRosterStateText(){
  const part=trainers.roster;
  if(part.loading&&!part.loaded)return '불러오는 중이에요';
  if(part.error)return part.error;
  if(!part.loaded)return '';
  // 강사 수는 탭과 거르기 줄에 이미 있으니 되풀이하지 않고, 손을 대야 할 것만 적는다
  const late=trLateCount(),near=part.total>=part.limit-20?`한도 ${part.limit}명 가운데 ${part.total}명`:'';
  return [late?`다음 할 일이 늦은 강사 ${late}명`:'',near].filter(Boolean).join(', ');
}
function trLateCount(today=trToday()){return trainers.roster.items.filter(t=>trIsDay(t.nextAction?.date)&&t.nextAction.date<today).length;}
function trBoardStateText(){
  const part=trainers.board,data=part.data;
  if(part.loading&&!part.loaded)return '불러오는 중이에요';
  if(part.error)return part.error;
  if(!part.loaded)return '';
  if(!data?.ready)return '아직 받은 공고가 없어요';
  const ago=trAgo(data.receivedAt||data.generatedAt);
  return ago?`${ago} 새로 받음`:'';
}
function trListHeadHtml(){
  const roster=trainers.tab==='roster',id=roster?'tr-q':'tr-pq',value=roster?trainers.query:trainers.pquery;
  return `<label class="tr-search"><span class="tr-search-g" aria-hidden="true">${trGlyph('search')}</span><input type="search" id="${id}" class="tr-search-in" value="${trEsc(value)}" placeholder="${roster?'과목, 지역, 대상, 이름으로 찾기':'제목, 기관, 지역 찾기'}" title="${roster?'낱말을 띄어 여럿 적으면 모두 맞는 강사만 남아요. 예: 영상 경기 청소년':''}" aria-label="${roster?'강사 찾기':'모집 공고 찾기'}" aria-keyshortcuts="/" autocomplete="off" spellcheck="false"><kbd class="ws-kbd" aria-hidden="true">/</kbd></label><div class="ws-seg tr-seg" id="tr-seg" role="group" aria-label="${roster?'강사 거르기':'공고 보기'}">${trSegHtml()}</div>`;
}
function trSegHtml(){
  if(trainers.tab==='roster'){
    const items=trainers.roster.items,count=id=>id==='all'?items.length:id==='archived'?trainers.roster.archivedCount:items.filter(t=>trInFilter(t,id)).length;
    return TR_FILTERS.map(([id,label])=>`<button type="button" id="tr-seg-${id}" aria-pressed="${trainers.filter===id}" data-tr-action="filter" data-tr-filter="${id}">${label}<span class="ws-n">${trainers.roster.loaded?count(id)||'':''}</span></button>`).join('');
  }
  const rows=trBoardRows();
  return TR_PVIEWS.map(([id,label])=>`<button type="button" id="tr-pseg-${id}" aria-pressed="${trainers.pview===id}" data-tr-action="pview" data-tr-view="${id}">${label}<span class="ws-n">${trainers.board.loaded?rows.filter(row=>trPostView(row)===id).length||'':''}</span></button>`).join('');
}
function trEmptyHtml(text,{retry=false}={}){return `<div class="tr-empty"><p>${trEsc(text)}</p>${retry?'<button type="button" class="ws-btn ws-btn-line" data-tr-action="retry">다시 받기</button>':''}</div>`;}
function trListBodyHtml(){return trainers.tab==='roster'?trRosterListHtml():trPostListHtml();}
function trRosterListHtml(){
  const archivedView=trainers.filter==='archived',part=archivedView?trainers.archived:trainers.roster;
  if(!part.loaded)return part.error?trEmptyHtml(part.error,{retry:true}):trEmptyHtml('불러오는 중이에요.');
  const shown=trRosterShown(),today=trToday(),selected=shown.some(item=>item.id===trainers.sel)?trainers.sel:'';
  const hint=trainers.query?trQueryHintText(trainers.query,shown):'',hintHtml=hint?`<p class="tr-qhint">${trEsc(hint)}</p>`:'';
  if(!shown.length){
    if(trainers.query)return hintHtml+trEmptyHtml(hint?'이 조건에 맞는 강사가 없어요. 낱말을 하나씩 지워 보세요.':'찾는 강사가 없어요.');
    if(archivedView)return trEmptyHtml('보관한 강사가 없어요.');
    if(trainers.filter==='todo')return trEmptyHtml('다음 할 일이 잡힌 강사가 없어요. 강사를 열어 할 일 정하기를 누르면 여기에 모여요.');
    return trEmptyHtml(trainers.filter==='all'?'아직 적은 강사가 없어요. 새 강사로 첫 강사를 적어 보세요.':'이 단계의 강사가 없어요.');
  }
  const row=(t,extra={})=>trRowHtml(t,{selected:t.id===selected,tab:t.id===selected||!selected&&t===shown[0],today,...extra});
  if(trainers.filter==='todo'){
    const date=t=>t.nextAction?.date||'';
    return hintHtml+[['late','늦음',t=>trIsDay(date(t))&&date(t)<today],['today','오늘',t=>date(t)===today],['soon','앞으로',t=>trIsDay(date(t))&&date(t)>today],['none','날짜 없음',t=>!trIsDay(date(t))]].map(([id,label,test])=>{
      const list=shown.filter(test);
      return list.length?`<h3 class="ws-grp${id==='late'?' is-late':''}">${label}<span class="ws-n">${list.length}</span></h3>${list.map(t=>row(t,{todo:true})).join('')}`:'';
    }).join('');
  }
  const split=trainers.query?trQuerySplit(shown):null;
  if(split?.other.length)return hintHtml+[['찾은 조건에 맞는 강사',split.direct],['다른 칸에 적힌 강사',split.other]].map(([label,list])=>list.length?`<h3 class="ws-grp">${label}<span class="ws-n">${list.length}</span></h3>${list.map(t=>row(t)).join('')}`:'').join('');
  if(trainers.filter!=='all')return hintHtml+shown.map(row).join('');
  return hintHtml+[['active','활동'],['growing','양성'],['paused','멈춤']].map(([id,label])=>{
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
function trRowHtml(t,{selected=false,tab=false,today=trToday(),todo=false}={}){
  const next=t.nextAction?.date||'',late=trIsDay(next)&&next<today,expired=(t.subjects||[]).some(subject=>trCertExpired(subject,today));
  const regions=trRegionsText(t.regions),subjects=trSubjectsText(t.subjects)||trLabel(TR_KINDS,t.kind);
  return `<div class="ws-rw"><button type="button" class="ws-row tr-row" id="tr-row-${trEsc(t.id)}" data-tr-action="select" data-tr-id="${trEsc(t.id)}" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="tr-detail"><span class="v6-kind" aria-hidden="true"><i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}"></i></span><span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${trEsc(t.name)}<span class="tr-sr">, ${trEsc(trLabel(TR_STAGES,t.stage))}</span></span></span><span class="ws-r2"><span class="ws-rp">${todo&&t.nextAction?.text?trEsc(t.nextAction.text):`${regions?`<b>${trEsc(regions)}</b>`:''}${trEsc(subjects)}`}</span>${next?`<span class="ws-rtime${late?' is-late':''}">${trEsc(trDayText(next,today))}</span>`:''}${expired?'<span class="tr-rn is-warn">인정 만료</span>':''}</span></span></button></div>`;
}
function trPostListHtml(){
  const part=trainers.board;
  if(!part.loaded)return part.error?trEmptyHtml(part.error,{retry:true}):trEmptyHtml('불러오는 중이에요.');
  if(!part.data?.ready||!trBoardRows().length)return trEmptyHtml('아직 들어온 공고가 없어요. 하루 네 번 전국의 강사 모집 공고를 찾아, 우리 과목에 맞는 것만 골라 여기에 올려요.');
  const shown=trPostShown(),today=trToday(),selected=shown.some(row=>row.id===trainers.psel)?trainers.psel:'';
  if(!shown.length)return trEmptyHtml(trainers.pquery?'찾는 공고가 없어요.':TR_POST_EMPTY[trainers.pview]||TR_POST_EMPTY.new);
  const items=trainers.roster.items,groups=[['soon','다가오는 마감',row=>trIsDay(row.deadline)&&row.deadline>=today],['open','상시 모집',row=>!trIsDay(row.deadline)&&!trIsNotice(row)],['note','정정 공지',row=>trIsNotice(row)],['past','지난 마감',row=>trIsDay(row.deadline)&&row.deadline<today]];
  return groups.map(([id,label,test])=>{
    const list=shown.filter(test);
    return list.length?`<h3 class="ws-grp">${label}<span class="ws-n">${list.length}</span></h3>${list.map(row=>trPostRowHtml(row,{selected:row.id===selected,tab:row.id===selected||!selected&&row===shown[0],today,items})).join('')}`:'';
  }).join('');
}
// 줄 오른쪽 아래: 맞는 강사 수. 맞는 강사는 없지만 출강 지역만 적으면 맞을 강사가 있으면 그 수를 알린다. 정정 공지와 지난 공고에는 쓰지 않는다
function trPostFitText(row,items,today,due){
  if(!trainers.roster.loaded||due.kind==='note'||due.kind==='past')return '';
  const match=trMatchPosting(row,items,today);
  if(!match.keys.length)return '과목 확인 필요';
  return match.counted.length?`맞는 강사 ${match.counted.length}명`:match.unplaced.length?`지역 빈 강사 ${match.unplaced.length}명`:'맞는 강사 없음';
}
function trPostRowHtml(row,{selected=false,tab=false,today=trToday(),items=trainers.roster.items}={}){
  const due=trDue(row.deadline,today,trIsNotice(row)),org=trFact(row,'기관')||row.source||'',region=trFact(row,'지역');
  const fit=trPostFitText(row,items,today,due);
  return `<div class="ws-rw"><button type="button" class="ws-row tr-row tr-prow" id="tr-prow-${trEsc(row.id)}" data-tr-action="pselect" data-tr-id="${trEsc(row.id)}" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="tr-detail"><span class="v6-kind" aria-hidden="true"><i class="tr-dot" data-tone="${due.kind==='soon'?'red':due.kind==='past'||due.kind==='note'?'faint':'ink'}"></i></span><span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${trEsc(row.title)}</span><span class="ws-rtime${due.kind==='soon'?' is-late':''}">${trEsc(due.text)}</span></span><span class="ws-r2"><span class="ws-rp">${org?`<b>${trEsc(org)}</b>`:''}${trEsc(region)}</span>${fit?`<span class="tr-rn">${fit}</span>`:''}</span></span></button></div>`;
}

function trDetailKey(){
  if(trainers.tab==='postings')return `p:${trainers.psel}`;
  const ed=trainers.edit;
  // 한 칸만 고칠 때는 보던 자세히 그대로라 같은 열쇠를 써서 밀어 둔 자리를 지킨다
  return ed&&ed.section==='all'&&(ed.id==='new'||ed.id===trainers.sel)?`e:${ed.id}`:`r:${trainers.sel}`;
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
  if(ed&&ed.section==='all'&&(ed.id==='new'||ed.id===trainers.sel))return trFormHtml(ed);
  const part=trainers.filter==='archived'?trainers.archived:trainers.roster;
  const t=trCurrentTrainer();
  if(!t){
    const text=!part.loaded?(part.error||'불러오는 중이에요.'):trainers.filter==='archived'?'보관한 강사를 고르면 여기에 보여요.':'강사를 고르거나 새 강사를 적어 보세요.';
    return `${trBarHtml('<b>강사 명부</b>')}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${trEmptyHtml(text)}</div>`;
  }
  const today=trToday(),archived=Boolean(t.archived),shown=trRosterShown();
  const sec=!archived&&ed&&ed.section!=='all'&&ed.id===t.id?ed.section:'';
  const actions=archived
    ?`<button type="button" class="ws-btn ws-btn-line" id="tr-btn-restore" data-tr-action="restore">${trGlyph('undo')}되살리기</button><button type="button" class="ws-btn ws-btn-text tr-danger" id="tr-btn-delete" data-tr-action="delete">아주 지우기</button>`
    :`<button type="button" class="ws-btn ws-btn-text" id="tr-btn-archive" data-tr-action="archive">보관</button><button type="button" class="ws-btn ws-btn-line" id="tr-btn-edit" data-tr-action="edit" aria-keyshortcuts="E" title="모든 칸을 한 번에 고쳐요">전체 편집<kbd class="ws-kbd" aria-hidden="true">E</kbd></button>`;
  const crumb=`<b>${archived?'보관한 강사':'강사 명부'}</b><span>${trEsc(trLabel(TR_STAGES,t.stage))}</span>`;
  const head=`<h2 class="ws-d-title" id="tr-d-title" tabindex="-1">${trEsc(t.name)}</h2>`;
  const top=archived?'<p class="tr-note">보관한 강사예요. 견주기에서 세지 않아요. 되살리면 다시 명부로 돌아가요.</p>':`${trQuickHtml(t)}${trNextHtml(t,sec,ed,today)}`;
  const body=`<div class="ws-dpad tr-pad">${head}${top}${trPropGridHtml(t,{sec,ed,archived})}${trBlocksHtml(t,{sec,ed,archived,today})}<div class="tr-ctx-inline">${trTrainerContextHtml(t,{inline:true})}</div></div>`;
  return `${trBarHtml(crumb,{pos:trPosText(shown,t.id),actions})}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${body}</div>`;
}
// 자세히 머리 아래 바로 하기: 전화 걸기와 메일 쓰기는 적어 둔 것이 있을 때만 서고, 소개 글 복사는 늘 있다
function trTelHref(phone){return String(phone||'').replace(/[^0-9+]/g,'');}
function trQuickHtml(t){
  const tel=trTelHref(t.phone),mail=String(t.email||'').trim();
  const items=[
    tel?`<a class="ws-btn ws-btn-line" id="tr-qa-call" href="tel:${trEsc(tel)}">전화 걸기</a>`:'',
    mail?`<a class="ws-btn ws-btn-line" id="tr-qa-mail" href="mailto:${trEsc(encodeURIComponent(mail).replace(/%40/g,'@'))}">메일 쓰기</a>`:'',
    tel||mail?'<button type="button" class="ws-btn ws-btn-line" id="tr-qa-copy" data-tr-action="copy-contact">연락처 복사</button>':'',
    '<button type="button" class="ws-btn ws-btn-line" id="tr-qa-intro" data-tr-action="intro" title="과목, 대상, 출강 지역, 경력, 강의 이력, 링크로 소개 글을 만들어 복사해요. 전화, 이메일, 강사료, 메모, 평가는 넣지 않아요.">소개 글 복사</button>',
    t.nextAction?'':'<button type="button" class="ws-btn ws-btn-line" id="tr-qa-next" data-tr-action="sec" data-tr-sec="next">할 일 정하기</button>',
  ].filter(Boolean);
  return `<div class="tr-qa" role="group" aria-label="바로 하기">${items.join('')}</div>`;
}
function trNextFields(d){
  const quick=[[0,'오늘'],[1,'내일'],[7,'일주일 뒤']].map(([days,label])=>`<button type="button" class="tr-bact" data-tr-action="quick-date" data-tr-days="${days}">${label}</button>`).join('');
  return `<div class="tr-grid">${trInput('nextAction.text',d.nextAction.text,{label:'할 일',max:120,wide:true,placeholder:'1월 출강 일정 묻기'})}${trInput('nextAction.date',d.nextAction.date,{label:'날짜',type:'date'})}</div><div class="tr-quick" role="group" aria-label="날짜 빠르게 고르기">${quick}</div>`;
}
function trNextHtml(t,sec,ed,today=trToday()){
  if(sec==='next')return `<div class="tr-nextedit">${trSectionEditorHtml(ed)}</div>`;
  const next=t.nextAction;if(!next)return '';
  const late=trIsDay(next.date)&&next.date<today,due=trIsDay(next.date)&&next.date===today;
  return `<div class="tr-nextbar${late?' is-late':due?' is-due':''}"><span class="tr-nb-k">다음 할 일</span>${next.date?`<span class="tr-nb-d">${trEsc(trDayText(next.date,today))}${late?', 늦음':''}</span>`:''}<span class="tr-nb-t">${trEsc(next.text||'')}</span><span class="tr-nb-acts"><button type="button" class="tr-bact" id="tr-next-done" data-tr-action="next-done">완료</button><button type="button" class="tr-bact" id="tr-next-edit" data-tr-action="sec" data-tr-sec="next">고치기</button></span></div>`;
}
// 비어 있는 칸의 단추 차례와 이름. 전화와 이메일이 둘 다 비었으면 「연락처」 하나로 둔다
const TR_EMPTY_ORDER=['contact','regions','audiences','fee','availability','home','cohort'];
function trEmptyCells(t){
  const out=[],add=(section,label,focus='')=>out.push({section,label,focus}),none=list=>!(Array.isArray(list)&&list.length);
  if(!t.phone&&!t.email)add('contact','연락처','phone');else if(!t.phone)add('contact','전화','phone');else if(!t.email)add('contact','이메일','email');
  if(none(t.regions))add('regions','출강 지역');
  if(none(t.audiences))add('audiences','가르쳐 본 대상');
  if(t.feeWish==null&&!t.feeNote)add('fee','강사료');
  if(!t.availability)add('availability','가능한 시간');
  if(!t.homeRegion)add('home','사는 지역');
  if(t.kind==='trainee'&&!t.cohort)add('cohort','양성 기수');
  return out;
}
// 빈 칸 단추로 열어 채웠으면 그다음 빈 칸 단추로 초점을 옮겨 Enter, 쓰기, Enter로 이어서 채운다. 뒤에 빈 칸이 없으면 방금 채운 줄로 간다
function trAfterSaveId(ed,item){
  if(!/^tr-em-/.test(ed.back||''))return ed.back;
  const at=TR_EMPTY_ORDER.indexOf(ed.section),next=trEmptyCells(item).find(cell=>TR_EMPTY_ORDER.indexOf(cell.section)>at);
  return next?`tr-em-${next.section}`:'';
}
// 속성 표: 적힌 칸만 줄로 보이고, 한 줄을 누르면 그 칸만 그 자리에서 고친다. 단계, 소속, 정보 동의는 고르는 메뉴로 바로 바꾼다.
// 빈 칸은 「비어 있음」을 되풀이하지 않고 맨 아래 한 줄에 적는 단추로 모은다(12-19)
function trPropGridHtml(t,{sec='',ed=null,archived=false}={}){
  const names=(keys,labels)=>(Array.isArray(keys)?keys:[]).map(key=>trLabel(labels,key)).join(', ');
  const consent=`${trLabel(TR_CONSENTS,t.consent)}${t.consentAt?`, ${trFullDay(t.consentAt)} 확인`:''}`;
  const fee=[t.feeWish!=null?`시간당 ${trMoney(t.feeWish)}`:'',t.feeNote||''].filter(Boolean).join(', ');
  const rows=[
    {id:'stage',label:'단계',pick:'stage',html:`<i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}" aria-hidden="true"></i><span class="tr-pv-t">${trEsc(trLabel(TR_STAGES,t.stage))}</span>`},
    {id:'kind',label:'소속',pick:'kind',text:trLabel(TR_KINDS,t.kind)},
    {id:'phone',label:'전화',sec:'contact',text:t.phone,num:true},
    {id:'email',label:'이메일',sec:'contact',text:t.email},
    {id:'regions',label:'출강 지역',sec:'regions',text:names(t.regions,TR_REGIONS)},
    {id:'audiences',label:'가르쳐 본 대상',sec:'audiences',text:names(t.audiences,TR_AUDIENCES)},
    {id:'fee',label:'강사료',sec:'fee',text:fee},
    {id:'availability',label:'가능한 시간',sec:'availability',text:t.availability},
    {id:'homeRegion',label:'사는 지역',sec:'home',text:t.homeRegion},
    {id:'cohort',label:'양성 기수',sec:'cohort',text:t.cohort},
    {id:'consent',label:'정보 동의',pick:'consent',text:consent},
  ].filter(row=>row.html||row.text);
  const chev=`<span class="tr-pchev" aria-hidden="true">${trGlyph('chev')}</span>`;
  const lastOf=section=>rows.map(row=>row.sec||'').lastIndexOf(section);
  const out=rows.map((row,at)=>{
    const editing=Boolean(row.sec)&&row.sec===sec;
    const value=row.html||`<span class="tr-pv-t${row.num?' tr-num':''}">${trEsc(row.text)}</span>`;
    const inner=`<span class="tr-pk">${row.label}</span><span class="tr-pv">${value}</span>`;
    const cell=archived
      ?`<div class="tr-pr is-static" id="tr-pr-${row.id}">${inner}</div>`
      :row.pick
        ?`<button type="button" class="tr-pr" id="tr-pr-${row.id}" data-tr-action="pick" data-tr-pick="${row.pick}" aria-haspopup="menu">${inner}${chev}</button>`
        :`<button type="button" class="tr-pr${editing?' is-editing':''}" id="tr-pr-${row.id}" data-tr-action="sec" data-tr-sec="${row.sec}"${row.id==='phone'||row.id==='email'?` data-tr-focus="${row.id}"`:''} aria-expanded="${editing}">${inner}</button>`;
    // 고치는 칸의 입력 상자는 그 칸 마지막 줄 바로 아래에 온 폭으로 연다(두 칸 짜임에서는 짝 줄이 빈자리를 먼저 채운다)
    return cell+(editing&&at===lastOf(row.sec)?`<div class="tr-pg-edit">${trSectionEditorHtml(ed)}</div>`:'');
  }).join('');
  // 줄이 없는 칸(빈 칸)을 고치는 중이면 입력 상자를 단추 줄 바로 아래에 연다
  const cells=archived?[]:trEmptyCells(t),below=!archived&&TR_EMPTY_ORDER.includes(sec)&&lastOf(sec)<0;
  const empty=cells.length?`<div class="tr-em" role="group" aria-label="비어 있는 칸 적기"><span class="tr-pk">비어 있는 칸</span><span class="tr-em-b">${cells.map(cell=>`<button type="button" class="tr-em-x" id="tr-em-${cell.section}" data-tr-action="sec" data-tr-sec="${cell.section}"${cell.focus?` data-tr-focus="${cell.focus}"`:''} aria-expanded="${sec===cell.section}">${trGlyph('plus')}${cell.label}</button>`).join('')}</span></div>`:'';
  return `<div class="tr-pg" role="group" aria-label="속성">${out}${empty}${below?`<div class="tr-pg-edit">${trSectionEditorHtml(ed)}</div>`:''}</div>`;
}
function trRowBlank(key,row){
  if(!row)return true;
  const fields=key==='links'?['label','url']:key==='history'?['date','org','subject','hours','learners','note']:['date','score','note'];
  return !fields.some(field=>String(row[field]??'').trim());
}
function trByDateDesc(rows){return rows.map((row,i)=>[row,i]).sort(([a,ai],[b,bi])=>String(b.date||'').localeCompare(String(a.date||''))||ai-bi).map(([,i])=>i);}
function trHistRowView(row,i,{button=true}={}){
  const meta=[row.hours!=null&&row.hours!==''?`${row.hours}시간`:'',row.learners!=null&&row.learners!==''?`${row.learners}명`:''].filter(Boolean).join(', ');
  const inner=`<span class="tr-hd">${trEsc(trFullDay(row.date))}</span><span class="tr-ht">${row.org?`<b>${trEsc(row.org)}</b>`:''}${row.subject?`${row.org?' ':''}${trEsc(row.subject)}`:''}</span><span class="tr-hm">${trEsc(meta)}</span>${row.note?`<span class="tr-hn">${trEsc(row.note)}</span>`:''}`;
  return button?`<li><button type="button" class="tr-hrow" id="tr-hrow-history-${i}" data-tr-action="row" data-tr-sec="history" data-tr-index="${i}" title="눌러서 고치기">${inner}</button></li>`:`<li><div class="tr-hrow is-static">${inner}</div></li>`;
}
function trEvalRowView(row,i,{button=true}={}){
  const inner=`<span class="tr-hd">${trEsc(trFullDay(row.date))}</span><span class="tr-ht"><b>${trEsc(trLabel(TR_EVAL_KINDS,row.kind))}</b></span><span class="tr-hm">${row.score!=null&&row.score!==''?`${trEsc(row.score)}점`:''}</span>${row.note?`<span class="tr-hn is-pre">${trEsc(row.note)}</span>`:''}`;
  return button?`<li><button type="button" class="tr-hrow" id="tr-hrow-evaluations-${i}" data-tr-action="row" data-tr-sec="evaluations" data-tr-index="${i}" title="눌러서 고치기">${inner}</button></li>`:`<li><div class="tr-hrow is-static">${inner}</div></li>`;
}
function trLinksViewHtml(links){
  return links.length?`<ul class="tr-links">${links.map(link=>/^https?:\/\//i.test(String(link.url||''))?`<li><a href="${trEsc(link.url)}" target="_blank" rel="noopener noreferrer">${trGlyph('external')}<span>${trEsc(link.label||link.url)}</span></a></li>`:`<li><span class="tr-link-text">${trEsc([link.label,link.url].filter(Boolean).join(' '))}</span></li>`).join('')}</ul>`:'';
}
// 강의 이력과 평가 목록(날짜가 늦은 줄부터). 고치는 중이면 고치는 줄은 입력 상자 안에 두고 나머지는 그 아래 그대로 보인다
function trRowsListHtml(key,rows,{skip=null,button=true}={}){
  const order=trByDateDesc(rows).filter(i=>!(skip&&skip.has(i))&&!trRowBlank(key,rows[i]));
  if(!order.length)return '';
  const dated=order.some(i=>trIsDay(rows[i].date));
  return `<ol class="tr-hl${dated?'':' is-undated'}">${order.map(i=>key==='history'?trHistRowView(rows[i],i,{button}):trEvalRowView(rows[i],i,{button})).join('')}</ol>`;
}
function trSubjectsViewHtml(t,today=trToday()){
  return (t.subjects||[]).length?`<ul class="tr-subjects">${t.subjects.map(subject=>{const expired=trCertExpired(subject,today);return `<li><b>${trEsc(trLabel(TR_SUBJECTS,subject.key))}</b><span>${trEsc(trLabel(TR_LEVELS,subject.level))}</span>${subject.level==='certified'&&trCertSpan(subject)?`<span class="tr-num">${trEsc(trCertSpan(subject))}</span>`:''}${expired?'<span class="ws-tag is-warn">인정 만료</span>':''}</li>`;}).join('')}</ul>`:'';
}
function trRowsRoom(rows,key){return (Array.isArray(rows)?rows:[]).filter(row=>!trRowBlank(key,row)).length<TR_ROW_LIMITS[key];}
// 덩이: 머리에 이름과 개수, 고치기나 더하기 단추만 두고, 빈 덩이에 「아직 없어요」 글을 되풀이하지 않는다
function trBlocksHtml(t,{sec='',ed=null,archived=false,today=trToday()}={}){
  const history=Array.isArray(t.history)?t.history:[],evaluations=Array.isArray(t.evaluations)?t.evaluations:[],links=Array.isArray(t.links)?t.links:[];
  const btn=(action,section,label,id)=>archived?'':`<button type="button" class="tr-bact" id="${id}" data-tr-action="${action}" data-tr-sec="${section}">${label}</button>`;
  const block=(key,label,{count=0,acts='',body='',sum=''})=>{
    const editing=sec===key,rows=Boolean(TR_SECTIONS[key]?.rows);
    let content=body,headActs=acts;
    if(editing){
      content=trSectionEditorHtml(ed)+(rows&&key!=='links'?trRowsListHtml(key,ed.draft[key],{skip:new Set(ed.only||[])}):'');
      headActs=rows&&key!=='links'&&trRowsRoom(ed.draft[key],key)?`<button type="button" class="tr-bact" id="tr-add-${key}-v" data-tr-action="add" data-tr-sec="${key}">더하기</button>`:'';
    }
    return `<section class="tr-blk${content?'':' is-empty'}" id="tr-blk-${key}"><header class="tr-bh"><h3>${label}${count?`<span class="ws-n">${count}</span>`:''}${sum&&!editing?`<span class="tr-bsum">${trEsc(sum)}</span>`:''}</h3><span class="tr-bh-acts">${headActs}</span></header>${content}</section>`;
  };
  const career=[t.career?`<p class="tr-p is-pre">${trEsc(t.career)}</p>`:'',t.credentials?`<p class="tr-sub">자격과 인증</p><p class="tr-p is-pre">${trEsc(t.credentials)}</p>`:''].join('');
  const hours=Math.round(history.reduce((sum,row)=>sum+(Number(row.hours)||0),0)*10)/10;
  const subjectCount=(t.subjects||[]).length;
  return [
    block('subjects','과목',{count:subjectCount,acts:btn('sec','subjects',subjectCount?'고치기':'적기','tr-b-subjects'),body:trSubjectsViewHtml(t,today)}),
    block('history','강의 이력',{count:history.length,sum:hours?`모두 ${hours}시간`:'',acts:history.length<TR_ROW_LIMITS.history?btn('add','history','더하기','tr-add-history-v'):'',body:trRowsListHtml('history',history,{button:!archived})}),
    block('career','경력과 자격',{acts:btn('sec','career',t.career||t.credentials?'고치기':'적기','tr-b-career'),body:career}),
    block('evaluations','평가',{count:evaluations.length,acts:evaluations.length<TR_ROW_LIMITS.evaluations?btn('add','evaluations','더하기','tr-add-evaluations-v'):'',body:trRowsListHtml('evaluations',evaluations,{button:!archived})}),
    block('links','링크',{count:links.length,acts:(links.length?btn('sec','links','고치기','tr-b-links'):'')+(links.length<TR_ROW_LIMITS.links?btn('add','links','더하기','tr-add-links-v'):''),body:trLinksViewHtml(links)}),
    block('note','메모',{acts:btn('sec','note',t.note?'고치기':'적기','tr-b-note'),body:t.note?`<p class="tr-p is-pre">${trEsc(t.note)}</p>`:''}),
  ].join('');
}
// 고치기를 연 때 서버에 있던 줄 수(그 뒤에 더한 줄은 아직 저장 전)
function trSavedRows(ed,key){return Array.isArray(ed?.base?.[key])?ed.base[key].length:0;}
// 한 칸 고치기 상자. 폼과 단추의 아이디는 전체 편집과 같아서 입력, 저장, 오류 표시가 같은 길을 쓴다.
// 한 줄 입력, 체크박스, 날짜 칸에서 Enter는 저장(폼 안의 저장 단추)이고, 여러 줄 글과 고르기 칸이 든 상자(과목)에서는 Ctrl Enter가 저장이다
function trSectionEditorHtml(ed){
  const key=ed?.section,spec=TR_SECTIONS[key];if(!spec)return '';
  const d=ed.draft,multi=['availability','career','note','evaluations','subjects'].includes(key);
  let fields='';
  if(key==='contact')fields=`<div class="tr-grid">${trInput('phone',d.phone,{label:'전화',type:'tel',max:40,inputmode:'tel',placeholder:'010-1234-5678'})}${trInput('email',d.email,{label:'이메일',type:'email',max:120})}</div>`;
  else if(key==='home')fields=trInput('homeRegion',d.homeRegion,{label:'사는 지역',max:40,placeholder:'서울 마포구'});
  else if(key==='cohort')fields=trInput('cohort',d.cohort,{label:'양성 기수',max:20,placeholder:'1기'});
  else if(key==='regions')fields=trChecks('regions',d.regions,TR_REGIONS,{label:'출강할 수 있는 지역'});
  else if(key==='audiences')fields=trChecks('audiences',d.audiences,TR_AUDIENCES,{label:'가르쳐 본 대상'});
  else if(key==='fee')fields=`<div class="tr-grid">${trInput('feeWish',d.feeWish,{label:'희망 강사료(시간당)',max:14,placeholder:'15만 원'})}${trInput('feeNote',d.feeNote,{label:'강사료 메모',max:200,wide:true,placeholder:'교통비 별도'})}</div>`;
  else if(key==='availability')fields=trArea('availability',d.availability,{label:'가능한 요일과 시간',max:300,rows:2});
  else if(key==='subjects')fields=`<p class="tr-quiet">인정 강사로 고르면 인정 받은 날과 여섯 달 뒤 끝나는 날을 먼저 채워요.</p><div class="tr-subjs">${trSubjectRowsHtml(d)}</div>`;
  else if(key==='career')fields=`${trArea('career',d.career,{label:'경력',max:3000,rows:5})}${trArea('credentials',d.credentials,{label:'자격과 인증',max:1000,rows:3})}`;
  else if(key==='links')fields=`${d.links.map((link,i)=>trLinkRowHtml(link,i)).join('')}${d.links.length<TR_ROW_LIMITS.links?'<button type="button" class="tr-bact tr-add" id="tr-add-links" data-tr-action="add-row" data-tr-list="links">링크 더하기</button>':''}`;
  else if(key==='history'||key==='evaluations'){
    const open=(ed.only||[]).filter(i=>d[key][i]),saved=trSavedRows(ed,key),many=open.length>1;
    fields=open.map(i=>(key==='history'?trHistRowFormHtml:trEvalRowFormHtml)(d[key][i],i,{remove:many&&i>=saved})).join('');
  }
  else if(key==='next')fields=trNextFields(d);
  else if(key==='note')fields=trArea('note',d.note,{label:'메모',max:3000,rows:4});
  const conflict=ed.conflict?trSectionConflictHtml(ed):'';
  const error=`<p class="tr-form-error" id="tr-form-error" role="alert" tabindex="-1"${ed.error?'':' hidden'}>${trEsc(ed.error)}</p>`;
  const one=(ed.only||[]).filter(i=>d[key]?.[i]),drop=(key==='history'||key==='evaluations')&&one.length===1&&one[0]<trSavedRows(ed,key)?`<button type="button" class="tr-x tr-sdel" id="tr-row-delete" data-tr-action="row-delete" data-tr-sec="${key}" data-tr-index="${one[0]}">이 줄 지우기</button>`:'';
  const bar=`<div class="tr-sbar">${drop}<button type="button" class="ws-btn ws-btn-text" id="tr-btn-cancel" data-tr-action="cancel" aria-keyshortcuts="Escape">취소<kbd class="ws-kbd" aria-hidden="true">Esc</kbd></button><button type="submit" class="ws-btn ws-btn-primary" id="tr-btn-save" data-tr-action="save" aria-keyshortcuts="${multi?'Control+Enter':'Enter'}"${ed.saving?' disabled':''}>${ed.saving?'저장하는 중':'저장'}<kbd class="ws-kbd" aria-hidden="true">${multi?'Ctrl Enter':'Enter'}</kbd></button></div>`;
  return `<form class="tr-form tr-sform" id="tr-form" data-tr-sec="${key}" novalidate aria-label="${trEsc(spec.label)} 고치기">${conflict}${error}${fields}${bar}</form>`;
}
function trSectionConflictHtml(ed){
  const spec=TR_SECTIONS[ed.section],current=ed.conflict||{};
  const rows=spec.fields.map(field=>`<div class="tr-kv-r"><dt>${trEsc(TR_FIELD_LABELS[field])}</dt><dd class="is-pre">${trEsc(trConflictText(ed,field))}</dd></div>`).join('');
  return `<div class="tr-conflict" id="tr-conflict" role="alert" tabindex="-1"><p><b>다른 곳에서 이 칸을 먼저 고쳤어요.</b> 쓰던 글은 그대로 두었어요. 지금 저장된 값은 아래와 같아요.</p><dl class="tr-kv">${rows}</dl><p class="tr-quiet">${trEsc(`${trWhen(current.updatedAt)}에 고친 값이에요.`)}</p><p class="tr-mine" id="tr-mine-note">${trEsc(trMineNote(ed))}</p><div class="tr-row-acts"><button type="button" class="ws-btn ws-btn-primary" data-tr-action="conflict-mine">내 글로 저장</button><button type="button" class="ws-btn ws-btn-line" data-tr-action="conflict-theirs">저장된 값 불러오기</button></div></div>`;
}
// 오른쪽 맥락 칸: 숫자 셋, 어울리는 모집 공고(할 일로 바로 잡기), 적은 때. 가운데와 같은 글은 되풀이하지 않는다
function trTrainerContextHtml(t,{inline=false}={}){
  if(!t||t.archived)return '';
  const today=trToday(),part=trainers.board;
  const history=Array.isArray(t.history)?t.history:[],hours=Math.round(history.reduce((sum,row)=>sum+(Number(row.hours)||0),0)*10)/10;
  const scored=(Array.isArray(t.evaluations)?t.evaluations:[]).filter(row=>Number.isFinite(row?.score));
  const average=scored.length?Math.round(scored.reduce((sum,row)=>sum+row.score,0)/scored.length*10)/10:0;
  const nums=[['강의',history.length,'번'],['강의 시간',hours,'시간'],['평가 평균',average,'점']].filter(([,value])=>value>0);
  const numsHtml=nums.length?`<section class="tr-ctx tr-ctx-nums"><dl class="v6-nums">${nums.map(([label,value,unit])=>`<div><dt>${label}</dt><dd><span class="v6-n">${trEsc(value)}</span><span class="v6-u">${unit}</span></dd></div>`).join('')}</dl></section>`:'';
  let posts;
  if(!part.loaded)posts=trQuiet(part.error||'모집 공고를 불러오는 중이에요.');
  else{
    const list=trTrainerPostings(t,trBoardRows(),today);
    posts=list.length?`<ul class="tr-ctx-list">${list.slice(0,5).map(row=>{const due=trDue(row.deadline,today,trIsNotice(row));return `<li class="tr-ctx-li"><button type="button" class="tr-ctx-item" data-tr-action="go-posting" data-tr-id="${trEsc(row.id)}"><span class="tr-ctx-t">${trEsc(row.title)}</span><span class="tr-ctx-s"><span class="${due.kind==='soon'?'is-late':''}">${trEsc(due.text)}</span>${trEsc(trFact(row,'기관')||row.source||'')}</span></button>${trPrepHtml(t,row)}</li>`;}).join('')}</ul>${list.length>5?`<p class="tr-quiet">이 밖에 ${list.length-5}건 더 있어요.</p>`:''}`:trQuiet('지금 맞는 모집 공고가 없어요.');
    const gain=trRegionGain(t,trBoardRows(),today);
    if(gain)posts+=`<div class="tr-gain"><p class="tr-quiet">출강 지역을 적으면 지역이 정해진 공고 ${gain}건도 맞춰 볼 수 있어요.</p><button type="button" class="tr-ctx-act" data-tr-action="sec" data-tr-sec="regions">출강 지역 적기</button></div>`;
  }
  const record=`<section class="tr-ctx tr-ctx-rec"><h3>적은 때</h3><p class="tr-quiet">${trEsc(`처음 ${trWhen(t.createdAt)}`)}</p><p class="tr-quiet">${trEsc(`마지막으로 고침 ${trWhen(t.updatedAt)}`)}</p></section>`;
  return `${inline?'':'<header class="v6-ph"><h3 class="v6-h">강사</h3></header>'}${numsHtml}<section class="tr-ctx"><h3>어울리는 모집 공고</h3>${posts}</section>${record}`;
}
// 공고를 강사의 다음 할 일로 잡는 단추. 이미 이 공고를 할 일로 잡았으면 단추 대신 표시만 둔다
function trPrepText(row,today=trToday()){
  const title=String(row?.title||'').trim().replace(/\s+/g,' ');
  const tail=trIsDay(row?.deadline)&&row.deadline>=today?` 지원 준비, ${trMonthDay(row.deadline,today)} 마감`:' 지원 준비';
  return (title.length+tail.length>120?title.slice(0,119-tail.length)+'…':title)+tail;
}
// 제목 끝까지 맞아야 같은 공고로 본다. 앞부분만 같은 다른 공고에 「할 일로 잡음」이 붙고 단추가 사라지지 않게 한다(12-19 검수 B2).
// 긴 제목은 trPrepText가 95자 넘게 남기고 자르므로 잘린 글은 그 앞부분으로 맞춘다
function trPrepped(t,row){
  const text=String(t?.nextAction?.text||''),title=String(row?.title||'').trim().replace(/\s+/g,' ');
  if(!title)return false;
  if(text.startsWith(title+' 지원 준비'))return true;
  const cut=/^(.{90,})… 지원 준비/.exec(text);return Boolean(cut)&&title.length>cut[1].length&&title.startsWith(cut[1]);
}
function trPrepHtml(t,row){
  if(!t||t.archived||!row)return '';
  if(trPrepped(t,row))return '<span class="tr-ctx-tag">할 일로 잡음</span>';
  return `<button type="button" class="tr-ctx-act" data-tr-action="prep" data-tr-id="${trEsc(t.id)}" data-tr-post="${trEsc(row.id)}" title="${trEsc(`「${t.name}」 강사의 다음 할 일을 이 공고 지원 준비로 잡아요`)}">할 일로 잡기</button>`;
}
// 사실마다 붙는 원문 대조 결과: 「인용 없음」만 그 줄에 「원문에 없음」을 붙이고, 아직 맞춰 보지 못한 칸은 표 아래 한 줄로 모은다.
// 대조가 끝난 칸(확인됨)에는 아무것도 붙이지 않는다(전에는 값이 있기만 하면 모두 「확인 필요」로 보였다, 12-19)
function trFactText(value){const m=/^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d))?$/.exec(String(value??'').trim());return m&&trIsDay(m[1])?[trFullDay(m[1]),m[2]].filter(Boolean).join(' '):String(value??'');}
function trFactLabel(label){return label==='제출물'?'제출 서류':String(label||'');}
function trFactsNote(facts){
  const checked=facts.filter(fact=>fact.check),unread=checked.filter(fact=>fact.check==='확인 못 함'||fact.check==='열리지 않음'),missing=checked.filter(fact=>fact.check==='인용 없음');
  if(!checked.length)return '';
  const read=checked.filter(fact=>fact.check==='확인됨');
  if(!unread.length)return missing.length||!read.length?'':`${trTopic(read.map(fact=>trFactLabel(fact.label)).join(', '))} 공고 원문과 맞춰 봤어요.`;
  const which=unread.length===checked.length?'아직 공고 원문과 맞춰 보지 못한 내용이에요.':`${unread.map(fact=>trFactLabel(fact.label)).join(', ')} 칸은 아직 공고 원문과 맞춰 보지 못했어요.`;
  return `${which} 지원하기 전에 원문을 확인하세요.`;
}
// 고른 까닭에서 「지역 확인 필요」처럼 사람이 확인할 것은 따로 떼어 보인다. 조각은 괄호 밖의 가운뎃점으로 나뉜다
function trPickedRows(reason){
  const parts=String(reason||'').split(/ · (?![^(]*\))/).map(part=>part.trim()).filter(Boolean),todo=parts.filter(part=>/확인 필요/.test(part)),why=parts.filter(part=>!/확인 필요/.test(part));
  return [['확인할 것',trEsc(todo.map(part=>part.replace(/\s*확인 필요/,'').replace(/ · /g,', ').trim()).filter(Boolean).join(', '))],['고른 까닭',trEsc(why.join(', '))]];
}
function trPostingDetailHtml(){
  const part=trainers.board,row=trCurrentPosting(),today=trToday();
  if(!row){
    const text=!part.loaded?(part.error||'불러오는 중이에요.'):!trBoardRows().length?'공고가 들어오면 마감, 강사료, 지원 자격과 우리 강사 가운데 누가 맞는지를 여기에서 볼 수 있어요.':'공고를 고르면 여기에 보여요.';
    return `${trBarHtml('<b>모집 공고</b>')}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${trEmptyHtml(text)}</div>`;
  }
  const due=trDue(row.deadline,today,trIsNotice(row)),view=trPostView(row),url=/^https?:\/\//i.test(String(row.url||''))?row.url:'';
  const crumb=`<b>모집 공고</b><span>${trEsc(trLabel(TR_PVIEWS,view))}</span>`;
  const actions=url?`<a class="ws-btn ws-btn-line" id="tr-btn-open" href="${trEsc(url)}" target="_blank" rel="noopener noreferrer" aria-keyshortcuts="Enter">${trGlyph('external')}원문 열기</a>`:'';
  const facts=(row.facts||[]).filter(fact=>fact&&fact.value);
  const factsHtml=facts.length?`<dl class="tr-kv tr-facts">${facts.map(fact=>`<div class="tr-kv-r"><dt>${trEsc(trFactLabel(fact.label))}</dt><dd><span class="is-pre">${trEsc(trFactText(fact.value))}</span>${fact.check==='인용 없음'?'<span class="tr-nosrc">원문에 없음</span>':''}</dd></div>`).join('')}</dl>${trFactsNote(facts)?`<p class="tr-quiet tr-fnote">${trEsc(trFactsNote(facts))}</p>`:''}`:'';
  const take=TR_TAKE.filter(([key])=>row.take?.[key]);
  // 추천 이유: 공고에 적힌 사실이 아니라 모으고 고르면서 붙인 글이라 사실 표와 나눈다. 걸러지거나 지난 공고의 까닭은 제목 아래에 따로 보인다
  const picked=view!=='filtered'&&view!=='expired'&&row.screen?.status==='pass'?String(row.screen?.reason||''):'';
  const takeHtml=take.length||picked?`${trKv([...take.map(([key,label])=>[label,`<span class="is-pre">${trEsc(row.take[key])}</span>`]),...trPickedRows(picked)])}`:'';
  const busy=trainers.busy.has('p:'+row.id),status=row.decision?.status||'',canDecide=trainers.board.data?.canDecide!==false;
  const decide=canDecide?`<div class="tr-decide" role="group" aria-label="판단">${TR_DECISIONS.map((label,i)=>`<button type="button" class="ws-btn ${status===label?'ws-btn-primary':'ws-btn-line'}" id="tr-dec-${i+1}" data-tr-action="decide" data-tr-status="${trEsc(label)}" aria-pressed="${status===label}" aria-keyshortcuts="${i+1}"${busy?' disabled':''}>${trEsc(trDecisionLabel(label))}<kbd class="ws-kbd" aria-hidden="true">${i+1}</kbd></button>`).join('')}${status?`<button type="button" class="ws-btn ws-btn-text" data-tr-action="decide" data-tr-status=""${busy?' disabled':''}>판단 지우기</button>`:''}</div>${row.decision?`<p class="tr-quiet">${trEsc(`${trWhen(row.decision.decidedAt)}에 ${TR_STATUS_TO[status]||`「${status}」(으)로`} 골랐어요.`)}${row.decision.note?` ${trEsc(row.decision.note)}`:''}</p>`:''}`:trQuiet('판단은 수집 자료 담당만 남길 수 있어요.');
  const screen=row.screen?.reason&&(view==='filtered'||view==='expired')?`<p class="tr-note">${trEsc(row.screen.reason)}</p>`:'';
  const src=[row.source,row.collectedAt?`${trWhen(row.collectedAt)}에 모음`:''].filter(Boolean).join(', ');
  const body=`<div class="ws-dpad tr-pad"><p class="ws-src"><span>${trEsc(src)}</span></p><h2 class="ws-d-title" id="tr-d-title" tabindex="-1">${trEsc(row.title)}</h2><p class="tr-due" data-kind="${due.kind}">${trEsc(due.kind==='open'?'상시 모집이에요. 마감 날짜가 없어요.':due.kind==='note'?'마감 날짜가 없는 정정 공지예요. 무엇이 바뀌었는지는 바뀐 점에 있어요.':`${due.text}, ${trFullDay(row.deadline)} 마감`)}</p>${screen}<div class="tr-dec">${decide}</div>${row.summary?`<p class="ws-d-lead">${trEsc(row.summary)}</p>`:''}${factsHtml}${trSec('추천 이유',takeHtml)}<div class="tr-ctx-inline">${trPostingContextHtml(row)}</div></div>`;
  return `${trBarHtml(crumb,{pos:trPosText(trPostShown(),row.id),actions})}<div class="ws-dscroll tr-dscroll" id="tr-dscroll">${body}</div>`;
}
function trPostingContextHtml(row){
  if(!row)return '';
  if(trIsNotice(row))return `<section class="tr-ctx"><h3>어울리는 강사</h3>${trQuiet('정정 공지라 강사를 견주지 않아요. 처음 공고에서 어울리는 강사를 보세요.')}</section>`;
  if(!trainers.roster.loaded)return `<section class="tr-ctx"><h3>어울리는 강사</h3>${trQuiet(trainers.roster.error||'강사 명부를 불러오는 중이에요.')}</section>`;
  const today=trToday(),match=trMatchPosting(row,trainers.roster.items,today);
  const notes=[];
  if(!match.keys.length)notes.push('과목을 알아보지 못해 지역만 봤어요.');
  else notes.push(`과목: ${match.keys.map(key=>trLabel(TR_SUBJECTS,key)).join(', ')}${trPostingSaid(row).length?'':' (공고에 과목이 뚜렷하지 않아 추천 이유를 보고 짐작했어요)'}`);
  if(match.place.unknown)notes.push('지역을 알아보지 못해 지역 조건 없이 봤어요.');
  else if(match.place.any)notes.push('지역 조건 없이 봤어요.');
  else notes.push(`지역: ${match.place.sidos.map(key=>trLabel(TR_REGIONS,key)).join(', ')||'온라인'}${match.place.online&&match.place.sidos.length?', 온라인 강사도 함께 셌어요':''}`);
  // 강사마다 단계, 출강 지역, 희망 강사료를 함께 보이고, 이 공고를 그 강사의 다음 할 일로 바로 잡는다(12-19)
  const person=(t,{badge=''}={})=>`<li class="tr-ctx-li"><button type="button" class="tr-ctx-item" data-tr-action="go-trainer" data-tr-id="${trEsc(t.id)}"><span class="tr-ctx-t"><i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}" aria-hidden="true"></i>${trEsc(t.name)}${badge?`<span class="ws-tag is-warn">${badge}</span>`:''}</span><span class="tr-ctx-s">${trEsc([trLabel(TR_STAGES,t.stage),trRegionsText(t.regions,2),t.feeWish!=null?`시간당 ${trMoney(t.feeWish)}`:''].filter(Boolean).join(', '))}</span></button>${badge?'':trPrepHtml(t,row)}</li>`;
  // 과목을 알아보지 못한 공고에서는 어울린다고 말하지 않는다
  const fitTitle=match.keys.length?'어울리는 강사':'과목을 확인할 강사',emptyTitle=match.keys.length?'출강 지역을 적으면 맞는 강사':'과목과 출강 지역을 확인할 강사';
  const group=(title,list,options)=>`<section class="tr-ctx"><h3>${title}<span class="ws-n">${list.length}</span></h3>${list.length?`<ul class="tr-ctx-list">${list.map(t=>person(t,options)).join('')}</ul>`:trQuiet(title===fitTitle?'맞는 강사가 없어요.':'없어요.')}</section>`;
  const unplaced=match.unplaced.length?`<section class="tr-ctx"><h3>${emptyTitle}<span class="ws-n">${match.unplaced.length}</span></h3><ul class="tr-ctx-list">${match.unplaced.map(t=>`<li class="tr-ctx-li"><button type="button" class="tr-ctx-item" data-tr-action="go-trainer" data-tr-id="${trEsc(t.id)}"><span class="tr-ctx-t"><i class="tr-dot" data-tone="${TR_STAGE_TONE[t.stage]||'faint'}" aria-hidden="true"></i>${trEsc(t.name)}</span><span class="tr-ctx-s">${trEsc([trLabel(TR_STAGES,t.stage),t.homeRegion?`${t.homeRegion} 거주`:''].filter(Boolean).join(', '))}</span></button><button type="button" class="tr-ctx-act" data-tr-action="go-regions" data-tr-id="${trEsc(t.id)}">지역 적기</button></li>`).join('')}</ul></section>`:'';
  return `${match.counted.length||!match.unplaced.length?group(fitTitle,match.counted):''}${unplaced}${match.growing.length?group('양성 중',match.growing):''}${match.expired.length?group('인정 만료',match.expired,{badge:'인정 만료'}):''}<p class="tr-quiet tr-why">${notes.map(note=>`<span>${trEsc(note)}</span>`).join('')}</p>`;
}
function trPropsHtml(){
  if(trainers.tab==='postings')return trPostingContextHtml(trCurrentPosting());
  const ed=trainers.edit;
  if(ed?.conflict&&ed.section==='all'&&ed.id===trainers.sel)return `<section class="tr-ctx"><h3>지금 저장된 내용</h3>${trConflictListHtml(ed)}</section>`;
  if(ed&&ed.id==='new')return `<section class="tr-ctx"><h3>새 강사</h3>${trQuiet('이름만 적어도 저장할 수 있어요. 나머지는 나중에 채워도 돼요.')}${trQuiet('강사가 보낸 소개 글이나 이력 글이 있으면 맨 위 칸에 붙여 넣어 보세요. 이름, 연락처, 링크, 출강 지역, 과목을 찾아 빈칸을 채워요.')}</section>`;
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
// 끝 글자 받침: 0이면 받침 없음, 8이면 ㄹ, 한글이 아니면 -1(숫자는 읽는 소리로 본다)
function trBatchim(word){
  const text=String(word??'').trim(),last=text.slice(-1);
  if(/[0-9]/.test(last))return {'0':21,'1':8,'2':0,'3':16,'4':0,'5':0,'6':1,'7':8,'8':8,'9':0}[last];
  const code=text.charCodeAt(text.length-1)-0xAC00;return code>=0&&code<=11171?code%28:-1;
}
function trObj(word){const b=trBatchim(word);return b>0?'을':'를';}
function trTo(word){const b=trBatchim(word);return b>0&&b!==8?'으로':'로';}
// 「15만 원」, 「15만5천원」, 「150,000원」처럼 적은 돈을 숫자 글로 바꾼다. 알아보지 못하면 그대로 둔다
function trMoneyNorm(text){
  const raw=String(text??'').replace(/[\s,]/g,'').replace(/원$/,'');
  const man=raw.match(/^(\d+(?:\.\d+)?)만(?:(\d+)천)?$/);if(man)return String(Math.round(Number(man[1])*10000+(man[2]?Number(man[2])*1000:0)));
  const chun=raw.match(/^(\d+)천$/);if(chun)return String(Number(chun[1])*1000);
  return String(text??'');
}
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
    feeWish:num(trMoneyNorm(draft.feeWish),'희망 강사료',{max:10000000,unit:'원'},'feeWish'),feeNote:trim(draft.feeNote),availability:trim(draft.availability),career:trim(draft.career),credentials:trim(draft.credentials),
    links:draft.links.map(link=>({label:trim(link.label),url:trim(link.url)})).filter(link=>link.label||link.url),
    history:draft.history.map((row,i)=>[row,i]).filter(([row])=>[row.date,row.org,row.subject,row.hours,row.learners,row.note].some(value=>trim(value))).map(([row,i])=>({date:row.date,org:trim(row.org),subject:trim(row.subject),hours:num(row.hours,'강의 시간',{integer:false,max:1000,unit:'시간'},`history.${i}.hours`),learners:num(row.learners,'수강 인원',{max:100000,unit:'명'},`history.${i}.learners`),note:trim(row.note)})),
    evaluations:draft.evaluations.map((row,i)=>[row,i]).filter(([row])=>[row.date,row.score,row.note].some(value=>trim(value))).map(([row,i])=>({date:row.date,kind:row.kind,score:num(row.score,'점수',{integer:false,max:10,unit:'점'},`evaluations.${i}.score`),note:trim(row.note)})),
    nextAction:trim(draft.nextAction.date)||trim(draft.nextAction.text)?{date:draft.nextAction.date,text:trim(draft.nextAction.text)}:null,
    consent:draft.consent,consentAt:draft.consentAt,note:trim(draft.note)};
  return trainer;
}
// section: 'all'은 모든 칸을 한 번에 고치는 편집, 그 밖은 TR_SECTIONS의 한 칸. only: 강의 이력과 평가에서 입력 상자로 연 줄 번호들. back: 닫은 뒤 초점을 돌려줄 단추
function trStartEditState(id,section='all'){
  const item=id==='new'?null:trFind(id);
  if(id!=='new'&&!item)return false;
  const draft=item?trDraftFrom(item):trBlankDraft();
  trainers.edit={id,section:id==='new'||!TR_SECTIONS[section]?'all':section,only:null,back:'',paste:'',draft,snapshot:trSnap(draft),base:item,revision:item?.revision||0,requestId:id==='new'?trUuid():'',saving:false,error:'',conflict:null};
  return true;
}
// 고치던 글이 있는지 견줄 때 빈 줄(더하기만 누르고 쓰지 않은 줄)은 세지 않는다. 저장할 때도 빈 줄은 빠진다
function trSnap(draft){
  const keep=key=>(Array.isArray(draft[key])?draft[key]:[]).filter(row=>!trRowBlank(key,row));
  return JSON.stringify({...draft,links:keep('links'),history:keep('history'),evaluations:keep('evaluations')});
}
// 서버가 받는 편집 칸 스물둘만 깊이 베낀다(한 칸만 바꿔 보낼 때 나머지는 지금 판 그대로)
function trEditable(item){
  const fallback={stage:'candidate',kind:'freelance',consent:'unknown',feeWish:null,nextAction:null};
  const out={};
  for(const field of TR_EDIT_FIELDS){
    const value=item?.[field];
    out[field]=value===undefined||value===null?(Object.hasOwn(fallback,field)?fallback[field]:['regions','subjects','audiences','links','history','evaluations'].includes(field)?[]:''):JSON.parse(JSON.stringify(value));
  }
  return out;
}
function trCanon(value){
  if(Array.isArray(value))return value.map(trCanon);
  if(value&&typeof value==='object'){const out={};for(const key of Object.keys(value).sort())out[key]=trCanon(value[key]);return out;}
  return value===undefined?null:value;
}
function trSame(a,b){return JSON.stringify(trCanon(a))===JSON.stringify(trCanon(b));}
function trAddDays(day,days){return new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);}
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
// 한 칸 고치기를 전체 편집으로 넓힌다. 고치던 칸의 글만 들고 나머지 칸은 지금 판으로 새로 채운다.
// 한 칸을 고치는 사이 단계나 다음 할 일을 바로 바꿨거나 다른 창에서 다른 칸을 고쳤을 수 있어서다(12-19 검수 B1). 고치던 칸까지 바뀌었으면 그 칸만 충돌로 보인다
function trWidenEdit(ed,item){
  const old=ed.base||item,was=trEditable(old),now=trEditable(item),first=trDraftFrom(old);
  const fields=TR_SECTIONS[ed.section].fields.filter(field=>!trSame(ed.draft[field],first[field])),draft=trDraftFrom(item),base={...item};
  // 내가 고친 칸만 들고 간다. 그 칸이 다른 곳에서도 바뀌었으면 충돌로 보이고, 손대지 않은 칸은 지금 값을 그대로 받는다
  // 줄 칸(강의 이력, 평가)은 내가 연 줄만 지금 목록 위에 얹어, 다른 창에서 더한 줄을 잃지 않는다. 충돌이면 여기서 얹지 않고 내 목록을 그대로 들고 가
  // 「내 글로 저장」에서 한 번만 얹는다. 두 번 얹으면 남이 고친 줄을 내 줄로 잘못 짝짓는다(12-19 재검수)
  const merged=trRowed(ed.section)?trRowsMerge(ed,item):null;
  const moved=fields.some(field=>!trSame(now[field],was[field])),clash=moved&&trDirty()&&(!merged||merged.clash);
  if(merged)draft[ed.section]=clash?ed.draft[ed.section]:merged.rows;
  else for(const field of fields)draft[field]=ed.draft[field];
  if(clash)for(const field of fields)base[field]=old[field];
  Object.assign(ed,{section:'all',only:null,draft,base,revision:clash?old.revision:item.revision,snapshot:trSnap(trDraftFrom(base)),error:'',conflict:clash?item:null});
}
function trStartEdit(id){
  if(!id||trainers.tab!=='roster')return;
  const item=trFind(id);if(!item||item.archived)return;
  const ed=trainers.edit;
  // 한 칸을 고치던 중이면 쓰던 글을 그대로 들고 전체 편집으로 넓힌다
  if(ed?.id===id&&ed.section!=='all'){
    if(ed.saving)return;
    trWidenEdit(ed,item);trainers.detail=true;trPaint({top:false,lhead:false,list:false});
    if(ed.conflict)trRevealError();else trFocusForm();
    return;
  }
  if(ed?.id===id){trFocusForm();return;}
  trGuard(()=>{trainers.sel=id;trStartEditState(id);trainers.detail=true;trPaint();trFocusForm();});
}
// ── 그 자리에서 한 칸 고치기 ──
// 속성 줄이나 덩이의 고치기를 누르면 그 칸만 입력 상자로 연다. 같은 칸을 다시 누르면 그 칸의 입력으로 초점만 옮긴다.
// add: 강의 이력, 평가, 링크에 빈 줄을 하나 더한다. index: 강의 이력이나 평가의 그 줄을 입력 상자로 연다
function trStartSection(id,section,{back='',focus='',add=false,index=null}={}){
  if(trainers.tab!=='roster'||!TR_SECTIONS[section])return;
  const item=trFind(id);if(!item||item.archived)return;
  const ed=trainers.edit;
  if(ed&&ed.id===id&&ed.section===section){
    const grew=trSectionGrow(ed,{add,index});
    if(grew)trPaintDetail({keepScroll:true});
    trFocusSection(ed,{focus,add:add&&grew,index});
    return;
  }
  if(ed&&ed.id===id&&ed.section==='all'){trFocusForm();return;}
  trGuard(()=>{
    trainers.sel=id;trStartEditState(id,section);
    const next=trainers.edit;next.back=back;
    const grew=trSectionGrow(next,{add,index});
    next.snapshot=trSnap(next.draft);
    trainers.detail=true;
    trPaint({top:false,lhead:false,list:false});
    trFocusSection(next,{focus,add:add&&grew,index});
  });
}
// 줄 칸(강의 이력, 평가, 링크)을 넓힌다. 바꾼 것이 있으면 true
function trSectionGrow(ed,{add=false,index=null}={}){
  const key=ed.section;if(!TR_SECTIONS[key]?.rows)return false;
  const rows=ed.draft[key];
  if(key==='links'){
    if(!add)return false;
    if(rows.length>=TR_ROW_LIMITS.links){trSay(`링크는 ${TR_ROW_LIMITS.links}개까지 적을 수 있어요.`);return false;}
    rows.push({label:'',url:''});return true;
  }
  ed.only=ed.only||[];
  let grew=false;
  if(Number.isInteger(index)&&rows[index]&&!ed.only.includes(index)){ed.only.push(index);grew=true;}
  if(add){
    if(!trRowsRoom(rows,key)){trSay(`${trTopic(TR_FIELD_LABELS[key])} ${TR_ROW_LIMITS[key]}개까지 적을 수 있어요.`);return grew;}
    rows.push(key==='history'?{date:'',org:'',subject:'',hours:'',learners:'',note:''}:{date:'',kind:'demo',score:'',note:''});
    ed.only.push(rows.length-1);grew=true;
  }
  return grew;
}
function trFocusSection(ed,{focus='',add=false,index=null}={}){
  if(typeof document==='undefined')return;
  const run=()=>{
    const form=document.getElementById('tr-form');if(!form)return;
    const key=ed.section;let target=focus?document.getElementById(`tr-f-${focus}`):null;
    if(!target&&(add||Number.isInteger(index))){
      const i=add?(key==='links'?ed.draft.links.length-1:ed.only?.[ed.only.length-1]):index;
      target=document.getElementById(`tr-f-${key}-${i}-${key==='links'?'label':'date'}`);
    }
    if(!target)target=form.querySelector?.('[data-tr-f]');
    target?.focus?.({preventScroll:true});
    form.scrollIntoView?.({block:'nearest'});
  };
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else run();
}
// 강의 이력과 평가: 내가 연 줄만 지금 저장된 목록 위에 얹는다. 다른 창에서 더하거나 고친 다른 줄은 그대로 남는다(12-19 검수 F4).
// 내가 연 줄 자체가 그사이 바뀌었거나 지워졌으면 clash이고, 그때 rows는 바뀐 그 줄 자리(없으면 끝)에 내 줄을 둔 목록이다
function trRowed(section){return section==='history'||section==='evaluations';}
const TR_ROW_KEYS={history:['date','org','subject'],evaluations:['date','kind','note'],links:['label','url']};
function trRowAlike(list,a,b){return TR_ROW_KEYS[list].filter(key=>String(a?.[key]??'').trim()&&String(a[key])===String(b?.[key]??'')).length;}
// 사라진 옛 줄 was[i]가 바뀌어 생긴 새 줄의 자리. 날짜, 기관, 주제(평가는 날짜, 종류, 글) 가운데 둘 이상이 같고, 함께 사라진 다른 옛 줄보다 더 닮은 줄 하나만 받는다.
// 가릴 수 없으면 -1이다. 그때 내 줄은 끝에 더해져 남의 줄을 덮지 않는다(12-19 재검수 FA1)
function trRowTwin(list,was,i,now,rows){
  const others=was.filter((row,j)=>j!==i&&!now.some(item=>trSame(item,row)));
  let at=-1,top=1;
  rows.forEach((entry,index)=>{
    const score=entry.fresh?trRowAlike(list,was[i],entry.row):0;
    if(score<2||others.some(row=>trRowAlike(list,row,entry.row)>=score))return;
    if(score>top){top=score;at=index;}else if(score===top)at=-1;
  });
  return at;
}
// 옛 목록의 줄마다 새 목록에서 그대로 남은 자리(없으면 -1)와, 옛 목록에 없던 새 줄의 자리
function trRowsDiff(was,next){
  const left=next.map((_,i)=>i),kept=was.map(old=>{const at=left.findIndex(i=>trSame(next[i],old));return at<0?-1:left.splice(at,1)[0];});
  return {kept,added:left};
}
// 전체 편집에서 고친 줄 목록을 최신 목록 위에 얹는다. 내가 더하거나 고치거나 지운 줄만 바꾸고 다른 곳에서 바꾼 줄은 남긴다. 가릴 수 없으면 더하는 쪽으로 간다
function trRowsRebase(list,was,draft,now){
  const mine=draft.filter(row=>!trRowBlank(list,row)),my=trRowsDiff(was,mine),their=trRowsDiff(was,now),same=their.added.map(i=>now[i]);
  const rows=now.map((row,i)=>({row,fresh:their.added.includes(i)})),drop=new Set();
  const added=my.added.map(i=>mine[i]).filter(row=>{const at=same.findIndex(item=>trSame(item,row));if(at<0)return true;same.splice(at,1);return false;});
  was.forEach((old,i)=>{
    if(my.kept[i]>=0)return;
    // 내가 고친 줄의 짝도 함께 바꾼 다른 줄보다 더 닮은 하나만 받는다(가릴 수 없으면 더하고 뺀 것으로 본다)
    const next=trRowTwin(list,was,i,mine,added.map(row=>({row,fresh:true}))),at=their.kept[i]>=0?their.kept[i]:next<0?-1:trRowTwin(list,was,i,now,rows);
    if(at<0)return;
    if(next>=0)rows[at]={row:added.splice(next,1)[0],fresh:false};else drop.add(at);
  });
  return [...rows.filter((_,i)=>!drop.has(i)).map(entry=>entry.row),...added];
}
// 칸 하나: 내가 손대지 않았으면 최신 값, 나만 고쳤으면 내 값, 둘 다 고쳤으면 목록은 내가 바꾼 것만 얹고 글은 내 글
function trRebaseField(field,was,mine,now){
  const flat=value=>typeof value==='string'?value.trim():value;
  if(trSame(flat(mine),flat(was)))return now;
  if(trSame(now,was))return mine;
  if(TR_ROW_KEYS[field])return trRowsRebase(field,was,mine,now);
  if(field==='regions'||field==='audiences')return [...now.filter(key=>mine.includes(key)||!was.includes(key)),...mine.filter(key=>!was.includes(key)&&!now.includes(key))];
  if(field==='subjects'){
    const pick=(rows,key)=>rows.find(row=>row.key===key)||null;
    return [...new Set([...now,...mine].map(row=>row.key))].map(key=>trSame(pick(mine,key),pick(was,key))?pick(now,key):pick(mine,key)).filter(Boolean);
  }
  return mine;
}
// 충돌에서 「내 글로 저장」을 골랐을 때의 초안. 고치던 칸이 아닌 칸과 손대지 않은 칸은 모두 최신 값이다(12-19 설계 검토)
function trRebaseDraft(ed,item){
  const was=trDraftFrom(ed.base),now=trDraftFrom(item),fields=ed.section==='all'?TR_EDIT_FIELDS:TR_SECTIONS[ed.section].fields,draft={...now};
  for(const field of fields)draft[field]=trRebaseField(field,was[field],ed.draft[field],now[field]);
  // 동의 상태와 확인한 날은 한 벌이라 하나라도 내가 고쳤으면 둘 다 내 값이다
  if(fields.includes('consent')&&['consent','consentAt'].some(field=>!trSame(ed.draft[field],was[field])))for(const field of ['consent','consentAt'])draft[field]=ed.draft[field];
  return draft;
}
// 충돌 상자에 「내 글로 저장」을 누르면 무엇이 바뀌고 무엇이 남는지 적는다
function trMineNote(ed){
  const item=ed.conflict;if(!item)return '';
  const press='「내 글로 저장」을 누르면';
  if(trRowed(ed.section)){
    const name=row=>[trFullDay(row.date),ed.section==='history'?row.org||row.subject:trLabel(TR_EVAL_KINDS,row.kind)].filter(Boolean).join(', ');
    return [...trRowsMerge(ed,item).notes.map(({how,row})=>how==='swap'?`${press} 「${name(row)}」 줄이 내 글로 바뀌어요.`:how==='drop'?`${press} 「${name(row)}」 줄을 지워요.`:how==='add'?`${press} 내 줄이 새 줄로 더해져요.`:'내가 지우려던 줄은 이미 바뀌었거나 없어요.'),'다른 줄은 그대로 남아요.'].join(' ');
  }
  const now=trDraftFrom(item),next=trRebaseDraft(ed,item),changed=trConflictChanged(ed).filter(field=>ed.section==='all'||TR_SECTIONS[ed.section].fields.includes(field)),swap=changed.filter(field=>!trSame(next[field],now[field]));
  if(!swap.length)return `${press} 내가 고친 칸만 바뀌고, 위에 보이는 값은 그대로 남아요.`;
  const isList=field=>Boolean(TR_ROW_KEYS[field])||['regions','audiences','subjects'].includes(field),names=list=>list.map(field=>TR_FIELD_LABELS[field]).join(', '),plain=swap.filter(field=>!isList(field)),lists=swap.filter(isList);
  return [plain.length?`${press} ${names(plain)}${trObj(names(plain))} 내 글로 바꿔요.`:'',lists.length?`${plain.length?'':press+' '}${names(lists)}에는 내가 고친 것만 얹어요.`:'',changed.length>swap.length?'나머지는 위에 보이는 값 그대로 남아요.':''].filter(Boolean).join(' ');
}
function trRowsMerge(ed,item){
  const list=ed.section,was=trDraftFrom(ed.base)[list],now=trDraftFrom(item)[list],rows=now.map(row=>({row,fresh:!was.some(old=>trSame(old,row))}));
  const notes=[];let clash=false;
  for(const i of [...new Set(ed.only||[])].sort((a,b)=>a-b)){
    const mine=ed.draft[list][i],blank=trRowBlank(list,mine),old=was[i];
    if(!old){if(!blank)rows.push({row:{...mine},fresh:false});continue;}
    if(!blank&&trSame(mine,old))continue;
    let at=rows.findIndex(entry=>trSame(entry.row,old));
    if(at<0){clash=true;at=trRowTwin(list,was,i,now,rows);notes.push({how:blank?at<0?'gone':'drop':at<0?'add':'swap',row:at<0?mine:rows[at].row});}
    if(blank){if(at>=0)rows.splice(at,1);}
    else if(at>=0)rows[at]={row:{...mine},fresh:false};
    else rows.push({row:{...mine},fresh:false});
  }
  return {rows:rows.map(entry=>entry.row),clash,notes};
}
// 한 칸을 닫은 뒤 초점은 연 단추로, 그 단추가 사라졌으면 그 칸의 속성 줄이나 덩이 단추로 돌린다
const TR_SECTION_HOME={contact:['tr-pr-phone','tr-pr-email','tr-em-contact'],home:['tr-pr-homeRegion','tr-em-home'],cohort:['tr-pr-cohort','tr-em-cohort'],regions:['tr-pr-regions','tr-em-regions'],audiences:['tr-pr-audiences','tr-em-audiences'],fee:['tr-pr-fee','tr-em-fee'],availability:['tr-pr-availability','tr-em-availability'],subjects:['tr-b-subjects'],career:['tr-b-career'],links:['tr-b-links','tr-add-links-v'],history:['tr-add-history-v'],evaluations:['tr-add-evaluations-v'],next:['tr-next-edit','tr-qa-next'],note:['tr-b-note']};
function trSectionFocusBack(back,section){
  if(typeof document==='undefined')return;
  for(const id of [back,...(TR_SECTION_HOME[section]||[]),'tr-d-title']){if(!id)continue;const el=document.getElementById(id);if(el&&el.isConnected!==false){el.focus?.({preventScroll:true});return;}}
}
function trSectionClose(ed){
  if(trainers.edit===ed)trainers.edit=null;
  trPaint({top:false,lhead:false,list:false});trSectionFocusBack(ed.back,ed.section);
}
// 한 칸 저장: 그 칸의 값만 지금 가진 최신 판 위에 얹어 보낸다. 고치기 시작한 뒤 다른 곳에서 같은 칸을 바꿨으면 충돌로 보이고, 다른 칸만 바뀌었으면 그대로 얹는다
async function trSectionSave(){
  const ed=trainers.edit;if(!ed||ed.saving||ed.section==='all')return false;
  const spec=TR_SECTIONS[ed.section];
  let shaped;
  try{shaped=trDraftToTrainer(ed.draft);}catch(error){ed.error=error.message;trPaintDetail({keepScroll:true});trRevealError(error.path);return false;}
  // 전화만 고쳤으면 이메일은 보내지 않는다. 다른 곳에서 고친 이메일이 옛 값으로 돌아가지 않게 한다
  const base=trEditable(ed.base),changes={},fields=spec.fields.filter(field=>!trSame(base[field],shaped[field]));
  if(!fields.length){trSectionClose(ed);return true;}
  for(const field of fields)changes[field]=shaped[field];
  // 같은 칸을 다른 곳에서 바꿨는지. 줄 칸은 내가 연 줄이 바뀌었을 때만 걸리고, 「내 글로 저장」을 고른 판(mineOver)과 같은 목록이면 지나간다
  const rowed=trRowed(ed.section),list=ed.section;
  const clashes=item=>{
    if(!rowed)return fields.some(field=>!trSame(trEditable(item)[field],base[field]));
    return trRowsMerge(ed,item).clash&&!(ed.mineOver&&trSame(trEditable(item)[list],trEditable(ed.mineOver)[list]));
  };
  const shape=item=>{if(rowed)changes[list]=trDraftToTrainer({...ed.draft,[list]:trRowsMerge(ed,item).rows})[list];return changes;};
  const gone=text=>{if(trainers.edit===ed)trainers.edit=null;trPaint();trSay(text);return false;};
  const latest=trFind(ed.id);
  if(!latest)return gone('다른 곳에서 이 강사를 지워서 저장하지 않았어요.');
  if(latest.archived)return gone('다른 곳에서 이 강사를 보관해서 저장하지 않았어요. 되살린 뒤 고쳐 주세요.');
  const now=trEditable(latest);
  if(clashes(latest)){ed.conflict=latest;ed.error='';trPaintDetail({keepScroll:true});trRevealError();return false;}
  ed.saving=true;ed.error='';
  const button=document.getElementById('tr-btn-save');if(button){button.disabled=true;button.firstChild&&(button.firstChild.textContent='저장하는 중');}
  const user=trainers.userId,request=trainers.request,id=ed.id;
  const send=item=>api('/api/shift-trainers/'+encodeURIComponent(id),{revision:item.revision,trainer:{...trEditable(item),...shape(item)}},'PUT');
  let before=now;
  try{
    let result;
    try{result=await send(latest);}
    catch(error){
      const current=error?.details?.current;
      // 그사이 다른 칸(줄 칸은 다른 줄)만 바뀌었으면 받은 최신 판 위에 한 번 더 얹는다
      if(error?.status===409&&current&&!current.archived&&!clashes(current)){trPlace(current);before=trEditable(current);result=await send(current);}
      else throw error;
    }
    if(user!==trainers.userId||request!==trainers.request)return false;
    const item=result?.item;if(!item)throw new Error('저장한 강사를 받지 못했어요.');
    // 저장하는 사이 닫았어도 저장된 판은 받아 두고 알린다(화면과 서버가 어긋나지 않게)
    const open=trainers.edit===ed;
    trPlace(item);if(open){trainers.edit=null;trRevealTrainer(item);}
    const after=trEditable(item),prev={},saved={};for(const field of fields){prev[field]=before[field];saved[field]=after[field];}
    if(open){trPaint();trSectionFocusBack(trAfterSaveId(ed,item),ed.section);}else{trKeepSelection();trPaintLoaded();}
    trToast(`「${item.name}」 강사의 ${spec.label}${trObj(spec.label)} 저장했어요.`,{label:'되돌리기',run:()=>void trUndoFields(id,prev,saved,`${spec.label}${trObj(spec.label)} 되돌렸어요.`)});
    return true;
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request||trainers.edit!==ed)return false;
    ed.saving=false;
    const current=error?.details?.current;
    if(error?.status===409&&error.code==='SYNK_TRAINERS_CONFLICT'&&current){trPlace(current);if(current.archived)return gone('다른 곳에서 이 강사를 보관해서 저장하지 않았어요. 되살린 뒤 고쳐 주세요.');ed.conflict=current;ed.error='';}
    else if(error?.status===404)return gone('다른 곳에서 이 강사를 지워서 저장하지 않았어요.');
    else ed.error=String(error?.message||'저장하지 못했어요.');
    trPaint({top:false,lhead:false});trRevealError();
    return false;
  }
}
// 고치던 칸에 손대지 않은 편집이 열려 있으면 닫고 true를 돌려주지 않는다. 같은 칸을 쓰던 중이면 막는다(쓴 글을 말없이 덮지 않게)
function trEditBlocks(id,fields){
  const ed=trainers.edit;if(!ed||ed.id!==id)return false;
  const mine=ed.section==='all'?TR_EDIT_FIELDS:TR_SECTIONS[ed.section]?.fields||[];
  if(!fields.some(field=>mine.includes(field)))return false;
  if(trDirty())return true;
  trainers.edit=null;return false;
}
// 몇 칸만 바로 바꾼다(단계, 소속, 정보 동의, 다음 할 일 완료, 공고를 할 일로 잡기). 지금 판 위에 바뀐 칸만 얹어 보내고, 알림의 되돌리기는 그 칸만 앞 값으로 돌린다.
// reveal: 바꾼 강사가 지금 거르기에서 빠지면 거르기를 풀어 그대로 보인다(자세히에서 바꿀 때). 아니면 고른 줄을 이웃으로 옮긴다(목록의 오른쪽 클릭 메뉴).
// 다만 이 강사의 다른 칸을 고치는 중이면 늘 그대로 보인다(쓰던 입력 상자가 화면에서 사라지지 않게, 12-19 검수 B2)
async function trPatch(id,changes,{done='',undone='',conflict='다른 곳에서 먼저 바꿔서 저장하지 않았어요. 지금 저장된 내용을 보여 드려요.',reveal=false}={}){
  const latest=trainers.roster.items.find(item=>item.id===id);
  if(!latest||trainers.busy.has(id))return null;
  const fields=Object.keys(changes);
  if(trEditBlocks(id,fields)){trSay('이 칸을 고치는 중이에요. 저장하거나 취소한 뒤 다시 해 주세요.');return null;}
  const now=trEditable(latest);
  if(fields.every(field=>trSame(now[field],changes[field])))return null;
  const user=trainers.userId,request=trainers.request,listed=trRosterShown(),at=listed.findIndex(item=>item.id===id);
  const send=item=>api('/api/shift-trainers/'+encodeURIComponent(id),{revision:item.revision,trainer:{...trEditable(item),...changes}},'PUT');
  let before=now;
  trainers.busy.add(id);
  try{
    let result;
    try{result=await send(latest);}
    catch(error){
      const current=error?.details?.current;
      if(error?.status===409&&current&&!current.archived&&fields.every(field=>trSame(trEditable(current)[field],now[field]))){trPlace(current);before=trEditable(current);result=await send(current);}
      else throw error;
    }
    if(user!==trainers.userId||request!==trainers.request)return null;
    const item=result?.item;if(!item)throw new Error('저장한 강사를 받지 못했어요.');
    trPlace(item);
    let moved=false;
    if(reveal||trainers.edit?.id===id)trRevealTrainer(item);
    else if(trainers.tab==='roster'&&trainers.sel===id){const after=trRosterShown();if(!after.some(row=>row.id===id)){trainers.sel=(after[at]||after[at-1]||after[0])?.id||'';moved=true;}}
    trPaint();if(moved){trainers.focus='row';trApplyFocus();}
    const after=trEditable(item),prev={},saved={};for(const field of fields){prev[field]=before[field];saved[field]=after[field];}
    if(done)trToast(done,{label:'되돌리기',run:()=>void trUndoFields(id,prev,saved,undone)});
    return item;
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request)return null;
    if(error?.status===409&&error?.details?.current){trPlace(error.details.current);trKeepSelection();trPaint();trSay(conflict);}
    else trSay(String(error?.message||'저장하지 못했어요.'));
    return null;
  }finally{trainers.busy.delete(id);}
}
// 알림의 되돌리기: 그 칸이 저장한 뒤 그대로일 때만 앞 값으로 돌린다
async function trUndoFields(id,prev,saved,undone='되돌렸어요.'){
  const latest=trainers.roster.items.find(item=>item.id===id),fields=Object.keys(prev);
  if(!latest){trSay('이 강사를 명부에서 찾지 못해 되돌리지 않았어요.');return;}
  if(trainers.busy.has(id))return;
  const now=trEditable(latest);
  if(fields.some(field=>!trSame(now[field],saved[field]))){trSay('그사이 이 칸을 다시 바꿔서 되돌리지 않았어요.');return;}
  if(trEditBlocks(id,fields)){trSay('이 칸을 고치는 중이에요. 저장하거나 취소한 뒤 다시 해 주세요.');return;}
  const user=trainers.userId,request=trainers.request;
  trainers.busy.add(id);
  try{
    const result=await api('/api/shift-trainers/'+encodeURIComponent(id),{revision:latest.revision,trainer:{...now,...prev}},'PUT');
    if(user!==trainers.userId||request!==trainers.request)return;
    if(result?.item)trPlace(result.item);
    trKeepSelection();trPaint();trSay(undone);
  }catch(error){
    if(user!==trainers.userId||request!==trainers.request)return;
    if(error?.status===409){trSay('그사이 다른 곳에서 이 강사를 바꿔서 되돌리지 않았어요.');if(error?.details?.current){trPlace(error.details.current);trPaint();}else void trLoadRoster();}
    else trSay(String(error?.message||'되돌리지 못했어요.'));
  }finally{trainers.busy.delete(id);}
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
// 한 칸 고치기에서 새로 쓴 글이 서른 글자를 넘는지. 앞뒤로 같은 글은 빼고 바뀐 가운데만 잰다
const TR_LONG_TEXT=30;
function trWroteLong(ed){
  const was=trDraftFrom(ed.base),fields=TR_SECTIONS[ed.section]?.fields||[];
  const written=(now,old)=>{
    now=String(now??'');old=String(old??'');let a=0,b=0;
    while(a<now.length&&a<old.length&&now[a]===old[a])a++;
    while(b<now.length-a&&b<old.length-a&&now[now.length-1-b]===old[old.length-1-b])b++;
    return now.slice(a,now.length-b).trim().length>=TR_LONG_TEXT;
  };
  return fields.some(field=>Array.isArray(ed.draft[field])?ed.draft[field].some((row,i)=>row&&typeof row==='object'&&['org','subject','note'].some(key=>written(row[key],was[field]?.[i]?.[key]))):typeof ed.draft[field]==='string'&&written(ed.draft[field],was[field]));
}
function trCancelEdit(){
  const ed=trainers.edit;if(!ed)return;
  const id=ed.id;
  // 한 칸 고치기는 묻지 않고 닫고, 쓰던 글이 있으면 알림의 되돌리기로 다시 연다. 길게 쓴 글은 알림이 사라지면 되살릴 길이 없어 먼저 묻는다(12-19 검수 F5)
  if(ed.section!=='all'){
    const dirty=trDirty();
    if(dirty&&trWroteLong(ed)){trGuard(()=>{trPaint({top:false,lhead:false,list:false});trSectionFocusBack(ed.back,ed.section);});return;}
    trainers.edit=null;trPaint({top:false,lhead:false,list:false});trSectionFocusBack(ed.back,ed.section);
    if(dirty)trToast('쓰던 글을 닫았어요.',{label:'되돌리기',run:()=>trReopenSection(ed)});
    return;
  }
  trGuard(()=>{trainers.edit=null;if(id==='new'&&trIsPhone())trainers.detail=false;trPaint();trainers.focus=id==='new'?'row':'detail';trApplyFocus();});
}
// 알림은 탭이나 화면을 옮긴 뒤에도 떠 있어, 어디에서 눌러도 그 강사의 쓰던 칸으로 돌아온다(12-19 검수 B1)
function trReopenSection(ed){
  if(trainers.edit){if(trDirty()){trSay('다른 칸을 고치는 중이라 다시 열지 않았어요.');return;}trainers.edit=null;}
  const item=trainers.roster.items.find(row=>row.id===ed.id);if(!item){trSay('이 강사를 명부에서 찾지 못했어요.');return;}
  const away=typeof state!=='undefined'&&state.tab!=='trainers',crossing=away||trainers.tab!=='roster';
  if(away&&typeof selectWorkspaceView==='function')selectWorkspaceView('trainers','roster');
  trainers.tab='roster';trainers.sel=ed.id;trRevealTrainer(item);
  if(crossing){trainers.detail=true;trJumpTop();}else trBackSaveMain(true);
  trainers.edit={...ed,saving:false,error:''};trainers.focus='';
  if(crossing&&typeof render==='function')render();else trPaint();
  trFocusSection(trainers.edit);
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
  if(ed.section!=='all'&&list!=='links'){ed.only=ed.only||[];ed.only.push(rows.length-1);}
  trPaintDetail({keepScroll:true});
  document.getElementById(`tr-f-${list}-${rows.length-1}-${list==='links'?'label':'date'}`)?.focus?.();
}
function trRowsRemove(list,index){
  const ed=trainers.edit;if(!ed)return;
  ed.draft[list].splice(index,1);
  // 한 칸 고치기에서 연 줄 번호를 지운 줄 뒤로 하나씩 당긴다
  if(Array.isArray(ed.only))ed.only=ed.only.filter(i=>i!==index).map(i=>i>index?i-1:i);
  trPaintDetail({keepScroll:true});
  const next=[`tr-add-${list}`,`tr-add-${list}-v`,'tr-btn-save'].map(id=>document.getElementById(id)).find(Boolean);
  next?.focus?.({preventScroll:true});
}
// 줄 입력(전체 편집과 한 칸 고치기가 함께 쓴다)
function trRowRemoveHtml(list,i,label){return `<button type="button" class="tr-x" data-tr-action="del-row" data-tr-list="${list}" data-tr-index="${i}" aria-label="${label} 지우기">지우기</button>`;}
function trLinkRowHtml(link,i){return `<div class="tr-rowf">${trInput(`links.${i}.label`,link.label,{label:'이름',max:30,placeholder:'포트폴리오'})}${trInput(`links.${i}.url`,link.url,{label:'주소',type:'url',max:500,placeholder:'https://',wide:true})}${trRowRemoveHtml('links',i,`링크 ${i+1}`)}</div>`;}
function trHistRowFormHtml(row,i,{remove=true}={}){return `<div class="tr-rowf">${trInput(`history.${i}.date`,row.date,{label:'날짜',type:'date'})}${trInput(`history.${i}.org`,row.org,{label:'기관',max:80,placeholder:'합성 구청'})}${trInput(`history.${i}.subject`,row.subject,{label:'주제',max:80,placeholder:'생성형 AI 기초'})}${trInput(`history.${i}.hours`,row.hours,{label:'시간',inputmode:'decimal',max:7})}${trInput(`history.${i}.learners`,row.learners,{label:'인원',inputmode:'numeric',max:7})}${trInput(`history.${i}.note`,row.note,{label:'메모',max:300,wide:true})}${remove?trRowRemoveHtml('history',i,`강의 이력 ${i+1}`):''}</div>`;}
function trEvalRowFormHtml(row,i,{remove=true}={}){return `<div class="tr-rowf">${trInput(`evaluations.${i}.date`,row.date,{label:'날짜',type:'date'})}${trSelect(`evaluations.${i}.kind`,row.kind,TR_EVAL_KINDS,{label:'갈래'})}${trInput(`evaluations.${i}.score`,row.score,{label:'점수(10점)',inputmode:'decimal',max:4})}${trArea(`evaluations.${i}.note`,row.note,{label:'메모',max:500,rows:2})}${remove?trRowRemoveHtml('evaluations',i,`평가 ${i+1}`):''}</div>`;}
function trSubjectRowsHtml(d,today=trToday()){
  return TR_SUBJECTS.map(([key,label])=>{
    const subject=d.subjects.find(item=>item.key===key),on=Boolean(subject),expired=on&&trCertExpired(subject,today);
    return `<div class="tr-subj${on?' is-on':''}"><label class="tr-chk"><input type="checkbox" id="tr-f-subject-on-${key}" data-tr-f="subject.on" data-tr-key="${key}"${on?' checked':''}><span>${trEsc(label)}</span></label>${on?`<select id="tr-f-subject-level-${key}" data-tr-f="subject.level" data-tr-key="${key}" aria-label="${trEsc(label)} 단계">${TR_LEVELS.map(([id,text])=>`<option value="${id}"${subject.level===id?' selected':''}>${text}</option>`).join('')}</select>${subject.level==='certified'?`<input type="date" id="tr-f-subject-certifiedAt-${key}" data-tr-f="subject.certifiedAt" data-tr-key="${key}" value="${trEsc(subject.certifiedAt)}" aria-label="${trEsc(label)} 인정 받은 날"><input type="date" id="tr-f-subject-expiresAt-${key}" data-tr-f="subject.expiresAt" data-tr-key="${key}" value="${trEsc(subject.expiresAt)}" aria-label="${trEsc(label)} 인정 끝나는 날">${expired?'<span class="ws-tag is-warn tr-expired">인정 만료</span>':''}`:''}`:''}</div>`;
  }).join('');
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
function trRowLine(field,row){
  const parts=field==='links'?[row.label||row.url]:field==='history'?[trFullDay(row.date),row.org,row.subject,row.hours!=null&&row.hours!==''?`${row.hours}시간`:'',row.learners!=null&&row.learners!==''?`${row.learners}명`:'',row.note]:[trFullDay(row.date),trLabel(TR_EVAL_KINDS,row.kind),row.score!=null&&row.score!==''?`${row.score}점`:'',row.note];
  const line=parts.filter(Boolean).join(', ');return line.length>80?`${line.slice(0,80)}…`:line;
}
// 충돌 상자의 값. 줄이 든 칸은 고치기 시작한 뒤 바뀌거나 새로 생긴 줄을 먼저 보이고, 지워진 줄과 그대로인 줄 수를 덧붙인다(12-19 재검수 FA4)
function trConflictText(ed,field){
  const now=ed.conflict?.[field],was=ed.base?.[field];
  if(!TR_ROW_KEYS[field]||!Array.isArray(now)||!Array.isArray(was))return trValueText(field,now);
  const unit=field==='links'?'개':'건',fresh=now.filter(row=>!was.some(old=>trSame(old,row)));
  const gone=was.filter(old=>!now.some(row=>trSame(old,row))&&!fresh.some(row=>trRowAlike(field,old,row)>=(field==='links'?1:2)));
  const cut=(rows,head='')=>[...rows.slice(0,5).map(row=>head+trRowLine(field,row)),rows.length>5?`${head}이 밖에 ${rows.length-5}${unit} 더`:''];
  const same=now.length-fresh.length,lines=[...cut(fresh),...cut(gone,'지워짐: '),same?`그대로인 줄 ${same}${unit}`:''].filter(Boolean);
  return lines.join('\n')||trValueText(field,now);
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
  if(TR_ROW_KEYS[field])return [...value.slice(0,5).map(row=>trRowLine(field,row)),value.length>5?`이 밖에 ${value.length-5}${field==='links'?'개':'건'} 더`:''].filter(Boolean).join('\n');
  if(field==='nextAction')return [trFullDay(value.date),value.text].filter(Boolean).join(', ');
  const text=String(value);return text.length>80?`${text.slice(0,80)}…`:text;
}
function trConflictListHtml(ed){
  const changed=trConflictChanged(ed),current=ed.conflict;
  const list=changed.length?`<dl class="tr-kv">${changed.map(field=>`<div class="tr-kv-r"><dt>${trEsc(TR_FIELD_LABELS[field])}</dt><dd class="is-pre">${trEsc(trConflictText(ed,field))}</dd></div>`).join('')}</dl>`:trQuiet('적은 내용은 그대로예요.');
  return `${list}<p class="tr-quiet">${trEsc(`${trWhen(current.updatedAt)}에 고친 내용이에요.`)}</p>`;
}
function trFormHtml(ed){
  const d=ed.draft,isNew=ed.id==='new',today=trToday();
  const crumb=`<b>${isNew?'새 강사':'고치는 중'}</b>${isNew?'':`<span>${trEsc(ed.base?.name||'')}</span>`}`;
  const actions=`<button type="button" class="ws-btn ws-btn-text" id="tr-btn-cancel" data-tr-action="cancel" aria-keyshortcuts="Escape">취소<kbd class="ws-kbd" aria-hidden="true">Esc</kbd></button><button type="button" class="ws-btn ws-btn-primary" id="tr-btn-save" data-tr-action="save" aria-keyshortcuts="Control+Enter"${ed.saving?' disabled':''}>${ed.saving?'저장하는 중':'저장'}<kbd class="ws-kbd" aria-hidden="true">Ctrl Enter</kbd></button>`;
  const conflict=ed.conflict?`<div class="tr-conflict" id="tr-conflict" role="alert" tabindex="-1"><p><b>다른 곳에서 먼저 고쳤어요.</b> 쓰던 글은 그대로 두었어요. 그사이 바뀐 칸을 보고 고르세요.</p>${trConflictListHtml(ed)}<p class="tr-mine" id="tr-mine-note">${trEsc(trMineNote(ed))}</p><div class="tr-row-acts"><button type="button" class="ws-btn ws-btn-primary" data-tr-action="conflict-mine">내 글로 저장</button><button type="button" class="ws-btn ws-btn-line" data-tr-action="conflict-theirs">저장된 내용 불러오기</button></div></div>`:'';
  const error=`<p class="tr-form-error" id="tr-form-error" role="alert" tabindex="-1"${ed.error?'':' hidden'}>${trEsc(ed.error)}</p>`;
  const subjectRows=trSubjectRowsHtml(d,today);
  const links=d.links.map((link,i)=>trLinkRowHtml(link,i)).join('');
  const history=d.history.map((row,i)=>trHistRowFormHtml(row,i)).join('');
  const evaluations=d.evaluations.map((row,i)=>trEvalRowFormHtml(row,i)).join('');
  const add=(list,label)=>`<button type="button" class="ws-btn ws-btn-line tr-add" id="tr-add-${list}" data-tr-action="add-row" data-tr-list="${list}"${d[list].length>=TR_ROW_LIMITS[list]?' disabled':''}>${label}</button>`;
  // 붙여 넣어 채우기: 강사가 보낸 소개 글에서 이름, 연락처, 링크, 지역, 과목을 이 브라우저 안에서만 찾아 빈칸을 채운다(새 강사는 맨 위, 고칠 때는 맨 아래)
  const paste=`<section class="tr-fsec tr-paste-sec"><h3>붙여 넣어 채우기</h3><p class="tr-quiet">강사가 보낸 소개 글이나 이력 글을 붙여 넣으면 비어 있는 칸만 채워요. 글은 이 브라우저 밖으로 보내지 않아요.</p><label class="tr-field is-wide" for="tr-paste"><span class="tr-sr">소개 글</span><textarea id="tr-paste" class="tr-ta tr-paste" rows="3" placeholder="여기에 붙여 넣기">${trEsc(ed.paste||'')}</textarea></label><div class="tr-row-acts"><button type="button" class="ws-btn ws-btn-line" id="tr-paste-fill" data-tr-action="paste-fill">채우기</button></div></section>`;
  const form=`<form class="tr-form" id="tr-form" novalidate>${conflict}${error}${isNew?paste:''}
<section class="tr-fsec"><h3>기본</h3><div class="tr-grid">${trInput('name',d.name,{label:'이름',max:40})}${trSelect('stage',d.stage,TR_STAGES,{label:'단계'})}${trSelect('kind',d.kind,TR_KINDS,{label:'소속'})}${trInput('cohort',d.cohort,{label:'양성 기수',max:20,placeholder:'1기'})}${trInput('homeRegion',d.homeRegion,{label:'사는 지역',max:40})}</div></section>
<section class="tr-fsec"><h3>연락처</h3><div class="tr-grid">${trInput('phone',d.phone,{label:'전화',type:'tel',max:40,inputmode:'tel'})}${trInput('email',d.email,{label:'이메일',type:'email',max:120})}</div></section>
<section class="tr-fsec"><h3>과목과 인정</h3><p class="tr-quiet">인정 강사로 고르면 인정 받은 날과 여섯 달 뒤 끝나는 날을 먼저 채워요.</p><div class="tr-subjs">${subjectRows}</div></section>
<section class="tr-fsec"><h3>출강 지역과 대상</h3>${trChecks('regions',d.regions,TR_REGIONS,{label:'출강할 수 있는 지역'})}${trChecks('audiences',d.audiences,TR_AUDIENCES,{label:'가르쳐 본 대상'})}</section>
<section class="tr-fsec"><h3>강사료와 시간</h3><div class="tr-grid">${trInput('feeWish',d.feeWish,{label:'희망 강사료(시간당)',max:14,placeholder:'15만 원'})}${trInput('feeNote',d.feeNote,{label:'강사료 메모',max:200,wide:true})}${trArea('availability',d.availability,{label:'가능한 요일과 시간',max:300,rows:2})}</div></section>
<section class="tr-fsec"><h3>경력과 자격</h3>${trArea('career',d.career,{label:'경력',max:3000,rows:5})}${trArea('credentials',d.credentials,{label:'자격과 인증',max:1000,rows:3})}</section>
<section class="tr-fsec"><h3>링크<span class="ws-n">${d.links.length}</span></h3>${links}${add('links','링크 더하기')}</section>
<section class="tr-fsec"><h3>강의 이력<span class="ws-n">${d.history.length}</span></h3>${history}${add('history','강의 이력 더하기')}</section>
<section class="tr-fsec"><h3>평가<span class="ws-n">${d.evaluations.length}</span></h3>${evaluations}${add('evaluations','평가 더하기')}</section>
<section class="tr-fsec"><h3>다음 할 일</h3>${trNextFields(d)}</section>
<section class="tr-fsec"><h3>동의와 메모</h3><div class="tr-grid">${trSelect('consent',d.consent,TR_CONSENTS,{label:'정보를 적어 두는 데 동의'})}${trInput('consentAt',d.consentAt,{label:'확인한 날',type:'date'})}</div>${trArea('note',d.note,{label:'메모',max:3000,rows:4})}</section>${isNew?'':paste}
</form>`;
  return `${trBarHtml(crumb,{actions})}<div class="ws-dscroll tr-dscroll" id="tr-dscroll"><div class="ws-dpad tr-pad">${form}</div></div>`;
}
async function trSave({revision}={}){
  const ed=trainers.edit;if(!ed||ed.saving)return false;
  if(ed.section!=='all')return trSectionSave();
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
  if(!trInFilter(item,trainers.filter))trainers.filter='all';
  if(trainers.query&&!trRosterShown().some(row=>row.id===item.id))trClearQuery();
}
function trConflictTheirs(){
  const ed=trainers.edit;if(!ed?.conflict)return;
  const current=ed.conflict,section=ed.section||'all';
  trainers.edit=null;
  // 강의 이력과 평가는 줄 번호가 바뀌었을 수 있어 한 칸 고치기를 닫고 저장된 값을 보인다
  if(section!=='all'&&TR_SECTIONS[section]?.rows&&section!=='links'){
    trainers.sel=current.id;trRevealTrainer(current);trPaint();trSectionFocusBack(ed.back,section);
    trSay(current.archived?'다른 곳에서 이 강사를 보관했어요. 되살린 뒤 고쳐 주세요.':'저장된 값을 불러왔어요. 고칠 줄을 다시 눌러 주세요.');
    return;
  }
  if(current.archived||!trStartEditState(current.id,section)){
    trainers.sel=current.id;trRevealTrainer(current);trPaint();
    trSay(current.archived?'다른 곳에서 이 강사를 보관했어요. 되살린 뒤 고쳐 주세요.':'저장된 내용을 찾지 못했어요.');
    return;
  }
  trainers.edit.base=current;trainers.edit.revision=current.revision;trainers.edit.back=ed.back;
  trPaint({top:false,lhead:false});
  if(section!=='all')trFocusSection(trainers.edit);
  trSay(section==='all'?'저장된 내용을 불러왔어요.':'저장된 값을 불러왔어요.');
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
      if(error?.status===409&&error?.details?.current){trPlace(error.details.current);trKeepSelection();trPaint();trSay('다른 곳에서 먼저 바꿔서 보관하지 않았어요. 지금 저장된 내용을 보여 드려요.');}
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
      else{trainers.sel=item.id;if(!trInFilter(item,trainers.filter))trainers.filter='all';}
    }
    trPaint();
    trSay(undo?`「${item.name}」 강사의 보관을 되돌렸어요.`:`「${item.name}」 강사를 되살렸어요.`);
  }catch(error){
    if(error?.status===409){trSay(undo?'그사이 다른 곳에서 이 강사를 바꿔서 되돌리지 않았어요.':'다른 곳에서 먼저 바꿨어요. 지금 저장된 내용으로 다시 받았어요.');trainers.archived.loadedAt=0;void trLoadArchived();void trLoadRoster();}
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
    const text=error?.status===409?'다른 곳에서 먼저 바꿨어요. 새로 받은 뒤 다시 해 주세요.':String(error?.message||'지우지 못했어요.');
    if(box)box.textContent=text;else trSay(text);
    if(button)button.disabled=false;
    if(error?.status===409){trainers.archived.loadedAt=0;void trLoadArchived();}
  }finally{trainers.busy.delete(id);}
}
// 지금 거르기에서 빠지면 고른 줄을 이웃으로 옮기고 초점도 그 줄에 둔다(12-18 화면 검수 B5). 자세히의 단계 줄에서 바꾸면(reveal) 거르기를 풀어 그 강사를 그대로 보인다
async function trChangeStage(id,stage,{reveal=false}={}){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t||t.stage===stage||trainers.busy.has(id))return;
  if(trainers.edit?.id===id&&trainers.edit.section==='all'){trainers.edit.draft.stage=stage;trPaintDetail({keepScroll:true});trSay('단계를 바꿨어요. 저장하면 반영돼요.');return;}
  const label=trLabel(TR_STAGES,stage);
  await trPatch(id,{stage},{reveal,done:`「${t.name}」 강사를 「${label}」 단계로 옮겼어요.`,undone:'단계를 되돌렸어요.',conflict:'다른 곳에서 먼저 바꿔서 단계를 옮기지 않았어요. 지금 저장된 단계를 보여 드려요.'});
}
function trSetKind(id,kind){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t||t.kind===kind)return;
  const label=trLabel(TR_KINDS,kind);
  return trPatch(id,{kind},{reveal:true,done:`「${t.name}」 강사의 소속을 「${label}」${trTo(label)} 바꿨어요.`,undone:'소속을 되돌렸어요.'});
}
// 정보 동의를 받음이나 거둠으로 바꾸면 확인한 날을 오늘로, 「아직 안 물어봄」으로 바꾸면 비운다
function trSetConsent(id,consent){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t||t.consent===consent)return;
  const label=trLabel(TR_CONSENTS,consent);
  return trPatch(id,{consent,consentAt:consent==='unknown'?'':trToday()},{reveal:true,done:`「${t.name}」 강사의 정보 동의를 「${label}」${trTo(label)} 바꿨어요.`,undone:'정보 동의를 되돌렸어요.'});
}
// 열어 둔 저장된 줄 하나를 바로 지운다. 고치던 글은 버리고, 알림의 되돌리기로 되살린다
function trRowDelete(list,index){
  const ed=trainers.edit;if(!ed||ed.section!==list||ed.id==='new')return;
  const row=ed.base?.[list]?.[index],t=trFind(ed.id);if(!row||!t)return;
  const rows=Array.isArray(t[list])?t[list]:[],at=rows.findIndex(item=>trSame(item,row));
  if(at<0){trSay('그사이 이 줄이 바뀌어서 지우지 않았어요. 다시 열어 확인해 주세요.');return;}
  trSectionClose(ed);
  const label=TR_FIELD_LABELS[list];
  return trPatch(ed.id,{[list]:rows.filter((_,i)=>i!==at)},{done:`「${t.name}」 강사의 ${label} 한 줄을 지웠어요.`,undone:`${label} 줄을 되살렸어요.`});
}
function trFinishNext(id){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t?.nextAction)return;
  return trPatch(id,{nextAction:null},{done:`「${t.name}」 강사의 다음 할 일을 마쳤어요.`,undone:'다음 할 일을 되살렸어요.'});
}
// 공고를 강사의 다음 할 일로 잡는다. 날짜는 마감 이틀 전(오늘보다 앞이면 오늘), 마감이 없으면 오늘이다
// 다음 할 일은 한 사람에 하나라서, 이미 적은 할 일이 있으면 무엇이 무엇으로 바뀌는지 보이고 묻는다(12-19 검수 F1). over: 물어보며 보여 준 앞 할 일
function trPrepNext(row,today=trToday()){
  let date=today;
  if(trIsDay(row.deadline)&&row.deadline>today){const before=trAddDays(row.deadline,-2);date=before>today?before:today;}
  return {date,text:trPrepText(row,today)};
}
function trPrep(id,postId,{over=null}={}){
  const t=trainers.roster.items.find(item=>item.id===id),row=trPostFind(postId);if(!t||!row)return;
  const next=trPrepNext(row),had=Boolean(t.nextAction&&(t.nextAction.text||t.nextAction.date));
  if(had&&!trSame(over,t.nextAction)){trAskPrep(t,row,next);return;}
  return trPatch(id,{nextAction:next},{done:`「${t.name}」 강사의 다음 할 일을 이 공고 지원 준비로 ${had?'바꿨어요':'잡았어요'}.`,undone:'다음 할 일을 되돌렸어요.'});
}
function trAskPrep(t,row,next){
  if(typeof modal!=='function')return;
  trainers.prepAsk={id:t.id,post:row.id,over:JSON.parse(JSON.stringify(t.nextAction))};
  const line=(label,value)=>`<div><dt>${label}</dt><dd>${trEsc([trDayText(value.date),value.text].filter(Boolean).join(', '))}</dd></div>`;
  modal('다음 할 일을 바꿀까요?','',`<p class="notice">「${trEsc(t.name)}」 강사에게 이미 적어 둔 할 일이 있어요. 이 공고로 잡으면 지금 할 일은 사라져요.</p><dl class="tr-ask">${line('지금 할 일',t.nextAction)}${line('바꿀 할 일',next)}</dl><div class="modal-actions"><button type="button" class="btn" data-action="close-modal">그대로 두기</button><button type="button" class="btn primary" id="tr-prep-confirm" data-tr-action="prep-go">이 공고로 바꾸기</button></div>`);
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>document.getElementById('tr-prep-confirm')?.focus());
}
// 다음 할 일 날짜를 오늘, 내일, 일주일 뒤로 바로 채운다(다시 그리지 않고 그 칸만)
function trQuickDate(days){
  const ed=trainers.edit;if(!ed||!Number.isFinite(days)||typeof document==='undefined')return;
  const day=trAddDays(trToday(),days);ed.draft.nextAction.date=day;
  const input=document.getElementById('tr-f-nextAction-date');if(input)input.value=day;
  if(ed.error){ed.error='';const box=document.getElementById('tr-form-error');if(box){box.textContent='';box.hidden=true;}}
  const text=document.getElementById('tr-f-nextAction-text');(text&&!text.value?text:document.getElementById('tr-btn-save'))?.focus?.({preventScroll:true});
}
async function trCopy(text,done){
  try{await navigator.clipboard.writeText(text);trSay(done);}catch{trSay('복사하지 못했어요. 글을 골라 직접 복사해 주세요.');}
}
function trCopyContact(t){
  const text=[t.name,t.phone,t.email].filter(Boolean).join('\n');
  if(!t.phone&&!t.email){trSay('적어 둔 연락처가 없어요.');return;}
  void trCopy(text,'연락처를 복사했어요.');
}
// 글 속의 전화번호, 이메일, 카카오톡 아이디를 뺀다. 연락처만 알리는 마디(「문의는 010-… 로 주세요」)는 마디째 빼고, 다른 말이 든 마디는 연락처만 뺀다.
// known을 주면 그 연락처(숫자만 남긴 전화, 소문자 이메일)만 뺀다(12-19 검수 F2). 「제 02-…호」는 자격 번호라 전화로 보지 않는다
const TR_PHONE_IN_TEXT=/(?<!\d)(?:\+?82[\s.\-)]{0,2}\(?0?\)?|\(?0)(?:1[016789]|2|[3-6]\d|70|50\d?)[\s.\-–_/·)]{0,3}\d{3,4}[\s.\-–_/·]{0,3}\d{4}(?!\d|\s?호(?![가-힣]))/g;
const TR_MAIL_IN_TEXT=/[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const TR_KAKAO_IN_TEXT=/카(?:카오)?톡\s*(아이디|id)?(?:는|은)?\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9._-]{2,})|(?:https?:\/\/)?open\.kakao\.com\/[^\s,)]+/gi;
// 「아이디」가 붙지 않은 「카톡 minji_ai」는 영문이 아이디 꼴이고 뒤에 다른 말이 이어지지 않을 때만 뺀다(「카카오톡 API 연동」, 「카카오톡 chatbot 만들기」는 강의 이름이다)
function trKakaoId(named,id,after){
  if(named||!id)return true;
  return (/_/.test(id)||/^(?=.*[a-z])[a-z0-9.-]{4,}$/.test(id))&&/^\s*(?:$|[,，)\]|/·]|\.(?:\s|$)|으?로(?![가-힣])|입니다|이에요|예요|이며|이고|연락|문의|추가|검색|주세요)/.test(after);
}
// 연락처 바로 앞의 이름표와 여는 괄호, 바로 뒤의 조사와 「연락 주세요」 같은 말
const TR_LATIN_LABEL=/(?<![A-Za-z])(?:h\.?\s?p|c\.?\s?p|tel|mobile|phone|e-?mail|[tme])\.?\s*[:：]?\s*\u0000/gi;
const TR_LABEL_TAIL=/(?:[\s([,:：]|(?:문의(?:처|\s*사항)?|연락처?|전화(?:번호)?|번호|휴대폰|핸드폰|직통|이메일(?:\s*주소)?|메일(?:\s*주소)?|카(?:카오)?톡|오픈\s*(?:채팅(?:방)?|톡)|e-?mail|tel|phone|mobile)(?:은|는)?)+$/i;
const TR_CALL_ME=/^\s*(?:(?:으로|로|에게|에|번으로|번|은|는|이나|나)(?![가-힣])\s*)?(?:(?:편하게|편히|언제든지?|바로|먼저)\s*)*(?:연락|문의|(?:전화|문자|메일|카톡)(?:으?로)?\s*(?:$|주|부탁|환영|가능|바랍|보내|연락|문의|드리|드려)|주세요|주시|주십|부탁|보내)/;
const TR_AFTER_WORD=/^\s*(?:으로|로|에게|에|번으로|번|은|는|이|가|을|를|이나|나|또는|혹은|이며|이고|입니다|이에요|예요)(?![가-힣])/;
// 연락처를 뺀 줄에 짝 없는 괄호가 남지 않게 한다
function trBalance(text){
  const drop=new Set(),open=[];
  [...text].forEach((ch,i)=>{if(ch==='(')open.push(i);else if(ch===')'&&open.pop()===undefined)drop.add(i);});
  for(const i of open)drop.add(i);
  return [...text].filter((_,i)=>!drop.has(i)).join('').replace(/\(\s*\)/g,'').replace(/\s{2,}/g,' ').trim();
}
const TR_PIECE=/((?<=[.!?。])\s+|\s*(?:(?<!\d),|,(?!\d)|[，|·])\s*|\s+\/\s+)/;
function trJoinPieces(line,pick){
  const parts=line.split(TR_PIECE),keep=[];
  for(let i=0;i<parts.length;i+=2){const piece=pick(parts[i]);if(piece&&piece.trim())keep.push([keep.length?parts[i-1]||' ':'',piece]);}
  return keep.map(([gap,piece])=>gap+piece).join('').trim();
}
function trDropContact(text,{known=null}={}){
  const mask=raw=>!known||known.has(/@/.test(raw)?raw.replace(/\s/g,'').toLowerCase():raw.replace(/\D/g,''))?'\u0000':raw;
  const filler=/강의|출강|교육|특강|대표|사무실|직통|개인|문의|연락처?|전화(?:번호)?|번호|휴대폰|핸드폰|이메일|메일|e-?mail|tel|phone|mobile|hp|카(?:카오)?톡|주세요|주시면|주십시오|부탁|드립니다|드려요|바랍니다|됩니다|돼요|언제든지?|편하게|아래|또는|혹은|이나|및|으로|로|은|는|이|가|을|를|에|[:：()\[\]\s.,~!\-–/|·]/gi;
  return String(text??'').split('\n').map(line=>{
    const masked=line.replace(TR_MAIL_IN_TEXT,mask).replace(TR_PHONE_IN_TEXT,mask).replace(TR_KAKAO_IN_TEXT,(raw,named,id,at,whole)=>known||!trKakaoId(named,id,whole.slice(at+raw.length))?raw:'\u0000').replace(TR_LATIN_LABEL,'\u0000');
    if(!masked.includes('\u0000'))return line;
    return trBalance(trJoinPieces(masked,piece=>{
      if(!piece.includes('\u0000'))return piece;
      const [head,...tails]=piece.split('\u0000');
      let out=head.replace(TR_LABEL_TAIL,'');
      for(const tail of tails){
        let rest=tail.replace(/^\s*[)\]]/,'').replace(/^\s*\([^()]{0,12}\)/,'');
        rest=TR_CALL_ME.test(rest)?'':rest.replace(TR_AFTER_WORD,'');
        out+=` ${rest.replace(TR_LABEL_TAIL,'')}`;
      }
      return out.replace(filler,'').length<=1?'':out.replace(/\s{2,}/g,' ').trim();
    }));
  }).filter((line,i,all)=>line||i>0&&all[i-1]).join('\n').trim();
}
// 강사료가 적힌 마디도 소개 글에서 뺀다(「강사료 시간당 15만 원」, 「회당 30만 원」). 같은 줄의 다른 경력은 남긴다
const TR_FEE_WORD=/(?:강사|강의|강연|출강|특강|수업)(?:료|비(?!대면|전|율|중|즈|교))|사례[비금]|희망\s*(?:금액|단가|비용)|시간당|시급|페이(?!지|스|퍼)/,TR_FEE_WEAK=/1시간|한\s*시간|회당/;
function trFeeLine(line){return TR_FEE_WORD.test(line)&&trMoneyValue(line)!==null||TR_FEE_WEAK.test(line)&&trMoneyValue(line,{unit:true})!==null;}
function trIntroPart(text){
  // 괄호 안에만 강사료가 있으면 괄호만 뺀다(「합성 구청 (강사료 30만 원)」)
  const lines=String(text??'').split('\n').map(line=>line.replace(/\s*\(([^()]*)\)/g,(whole,inner)=>trFeeLine(inner)?'':whole)).map(line=>trFeeLine(line)?trJoinPieces(line,piece=>TR_FEE_WORD.test(piece)||TR_FEE_WEAK.test(piece)||trMoneyValue(piece,{unit:true})!==null?'':piece):line);
  return trDropContact(lines.join('\n'));
}
// 기관에 강사를 소개할 때 붙여 넣는 글. 명부의 전화, 이메일, 강사료 칸과 메모, 정보 동의, 평가, 다음 할 일, 강의 이력 메모는 넣지 않는다.
// 강사가 쓴 글(경력, 자격, 이력의 기관과 주제, 링크 이름)에 적힌 연락처와 강사료는 빼고 넣는다. 사람이 쓰는 꼴은 끝이 없어 다 빼지는 못하므로,
// 빼고 남은 글에 흔적이 있으면(trIntroDoubt) 복사하기 전에 보인다. 알림은 명부의 칸에 대해서만 말한다(12-19 설계 검토)
const TR_INTRO_DONE='소개 글을 복사했어요. 명부의 전화, 이메일, 강사료 칸과 메모, 평가는 넣지 않았어요.';
const TR_KOR_DIGIT={공:0,영:0,일:1,이:2,삼:3,사:4,오:5,육:6,륙:6,칠:7,팔:8,구:9};
// 날짜, 기간, 「제 …호」 번호는 전화번호나 금액으로 의심하지 않게 먼저 지운다
const TR_DATE_IN_TEXT=/(?<!\d|(?:^|\D)0\d{1,2}[\s.\-–)]{1,3})(?:19|20)\d\d(?:\s?[.\-/년]\s?(?:1[0-2]|0?[1-9])(?:\s?[.\-/월]\s?(?:3[01]|[12]\d|0?[1-9]))?)?(?!\d)|제\s?[\d\s-]+호(?![가-힣])/g;
// 아이디 꼴은 소문자 영문이 든 네 자 이상이다. 사이에 「계정」이 끼거나 뒤에 「입니다」가 붙어도 걸리게 넓게 보고, 흔한 영어 낱말만 놓아 준다(「페이스북 Korea with …」)
const TR_ID_TOKEN=/(?<![A-Za-z0-9._-])(?=[0-9._-]*[a-z])[a-z0-9._-]{4,}(?![A-Za-z0-9])|[A-Za-z0-9]+_[A-Za-z0-9]+|(?<!\d)\d{4,}/;
const TR_ID_NEXT=/^\s*(?:(?:계정|채널|아이디|주소|ID)(?:은|는)?)?\s*[:：]?\s*(?=[A-Za-z]*[a-z])[A-Za-z]{4,}\s*(?:$|[,，)\]|/·]|입니다|이에요|예요|으?로(?![가-힣]))/;
const TR_PLAIN_WORD=/(?<![A-Za-z0-9._@-])(?:with|from|about|your|shorts?|reels?|story|stories|live|feed|vlog|podcast|studio|premiere|canva|chatgpt|gemini|claude)(?![A-Za-z0-9._@-])/gi;
const TR_DOUBT_CONTACT=/@|골뱅이|[([]\s*at\s*[)\]]|[a-z0-9._-]+\s+at\s+[a-z0-9-]+\.[a-z]{2,}|(?<!blog\.)(?:naver|gmail|daum|hanmail|kakao|nate|icloud|outlook|hotmail)\s?\.\s?(?:com|net)|연락(?!망|사무소)|문의(?!\s*(?:응대|대응|답변|처리|게시|자동|챗봇|분류|관리))|(?<![A-Za-z])(?:dm|id)(?![A-Za-z])|디엠|아이디(?!어)|플러스\s?친구|플친|오픈\s?(?:채팅|톡)/i;
const TR_DOUBT_CHANNEL=/전화|휴대폰|핸드폰|메일|문자|톡|인스타(?:그램)?|텔레그램|(?<!온|오프|가이드|타임|아웃|헤드|스카이|파이프|데드|베이스|핫)라인|위챗|왓츠앱|디스코드|유튜브|네이버|스레드|페이스북|페북|트위터|(?<![A-Za-z-])(?:sns|instagram|insta|ig|telegram|kakao(?:\s?talk)?|line|wechat|whatsapp|discord|youtube|threads|facebook|fb|twitter|naver|gmail|e-?mail)(?![A-Za-z])/gi;
function trChannelId(line){
  const at=[...line.matchAll(TR_DOUBT_CHANNEL)],plain=text=>text.replace(TR_DOUBT_CHANNEL,' ').replace(TR_PLAIN_WORD,' ');
  return at.length>0&&(TR_ID_TOKEN.test(plain(line))||at.some(match=>TR_ID_NEXT.test(plain(line.slice(match.index+match[0].length)))));
}
const TR_DOUBT_FEE=/(?:강사|강의|강연|출강|특강|수업)\s?(?:료|비(?!대면|전|율|중|즈|교))|(?:원고|자문|상담|출연|심사|컨설팅)\s?료|사례[비금]|페이(?!지|스|퍼)|수당|일당|단가|견적|협의(?!회|체)|시간당|시급|회당|건당|받습니다|받아요|계좌|입금|희망\s*금액/;
const TR_DOUBT_MONEY=/\d\s*[만천](?!\s*(?:명|회|부|권|시간|뷰|구독|팔로|조회|건|개|자|번|여|안|장))|\d[\d,]{2,}\s*원|[일이삼사오육칠팔구십백천]\s*만\s*원/;
function trKorNumber(n){const digit=' 일이삼사오육칠팔구',unit=['','십','백','천'];return [...String(n)].map((ch,i,all)=>{const u=all.length-1-i;return ch==='0'?'':(ch==='1'&&u>0?'':digit[ch])+(unit[u]||'');}).join('');}
function trIntroDoubt(t,lines){
  const phone=String(t?.phone||'').replace(/\D/g,''),email=String(t?.email||'').trim().toLowerCase(),fee=Number(t?.feeWish)||0;
  const spoken=text=>text.replace(/[공영일이삼사오육륙칠팔구](?=[\s\-.]*[공영일이삼사오육륙칠팔구\d])|(?<=[공영일이삼사오육륙칠팔구\d][\s\-.]*)[공영일이삼사오육륙칠팔구]/g,ch=>TR_KOR_DIGIT[ch]);
  const [box,host]=email.split('@'),man=fee>=10000&&fee%10000===0?fee/10000:0;
  return lines.filter(part=>{
    const raw=part.normalize('NFKC'),line=raw.replace(TR_DATE_IN_TEXT,' △ '),read=spoken(line),low=raw.toLowerCase();
    // 명부에 적힌 그 강사의 값은 꼴과 상관없이 본다
    if(phone.length>=7&&spoken(raw).replace(/\D/g,'').includes(phone.length>=10?phone.slice(-8):phone))return true;
    if(email&&(low.replace(/\s/g,'').includes(email)||box.length>=3&&(host&&low.includes(box)&&low.includes(host)||low.split(/[^a-z0-9._+-]+/).some(word=>word.replace(/^[.-]+|[.-]+$/g,'')===box))))return true;
    if(fee&&(trMoneyValue(line)===fee||line.replace(/[,\s]/g,'').includes(String(fee))))return true;
    if(man&&(line.replace(/\s/g,'').includes(trKorNumber(man)+'만')||new RegExp(`(?<![\\d.,])${man}(?![\\d.,]|\\s*(?:분|명|회|년|개|일|월|시|번|%))`).test(line)&&/시간|만|원|회당|건당/.test(line)))return true;
    // 이어지거나 띄어 쓴 숫자 일곱 자리 넘게(전화, 계좌)
    if(/\d(?:[\s.\-–_/·()]{0,3}\d){6,}|01[016789][\s,.\-–_/·()]{0,3}\d{3,4}[\s,.\-–_/·()]{0,3}\d{3}/.test(read))return true;
    if(TR_DOUBT_CONTACT.test(line)||trChannelId(line))return true;
    return TR_DOUBT_MONEY.test(line)||TR_DOUBT_FEE.test(line)&&/\d|[일이삼사오육칠팔구십백]\s*만/.test(line);
  });
}
// 흔적이 없으면 바로 복사하고, 있으면 고칠 수 있는 창으로 먼저 보인다. 창에서 고친 글은 복사에만 쓰고 명부는 바꾸지 않는다
function trCopyIntro(t){
  const {text,free}=trIntroParts(t),doubt=trIntroDoubt(t,free);
  if(!doubt.length||typeof modal!=='function'){void trCopy(text,TR_INTRO_DONE);return;}
  const cut=line=>line.length>90?`${line.slice(0,90)}…`:line;
  modal('복사하기 전에 확인해 주세요','',`<p class="notice">연락처나 금액으로 보이는 글이 ${doubt.length}줄 있어요. 빼야 할 글은 여기서 지우고 복사해 주세요. 명부에 적힌 글은 바뀌지 않아요.</p><ul class="tr-doubt">${doubt.slice(0,5).map(line=>`<li>${trEsc(cut(line))}</li>`).join('')}${doubt.length>5?`<li>이 밖에 ${doubt.length-5}줄 더</li>`:''}</ul><textarea id="tr-intro-text" class="tr-intro-text" rows="11" aria-label="복사할 소개 글">${trEsc(text)}</textarea><div class="modal-actions"><button type="button" class="btn" data-action="close-modal">닫기</button><button type="button" class="btn primary" id="tr-intro-go" data-tr-action="intro-go">복사</button></div>`);
  // 첫 줄을 골라 두어 바로 지우거나 고칠 수 있게 한다
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
    const box=document.getElementById('tr-intro-text');if(!box)return;
    const from=String(box.value||'').indexOf(doubt[0]);box.focus?.({preventScroll:true});if(from<0)return;
    box.setSelectionRange?.(from,from+doubt[0].length);
    const all=box.value.split('\n').length,at=box.value.slice(0,from).split('\n').length;box.scrollTop=Math.max(0,box.scrollHeight*(at-1)/all-box.clientHeight/3);
  });
}
async function trIntroGo(){
  const box=document.getElementById('tr-intro-text');if(!box)return;
  try{await navigator.clipboard.writeText(box.value);}
  catch{box.focus?.();box.select?.();trSay('복사하지 못했어요. 골라 둔 글을 직접 복사해 주세요.');return;}
  if(typeof closeModal==='function')closeModal();
  trSay('확인한 소개 글을 복사했어요.');
}
function trIntroText(t,today=trToday()){return trIntroParts(t,today).text;}
// text: 복사할 글. free: 그 글 가운데 강사가 쓴 말이 든 줄(연락처나 금액이 남았는지 볼 줄)
function trIntroParts(t,today=trToday()){
  const name=String(t?.name||'').trim(),lines=[/강사$/.test(name)?name:`${name} 강사`];
  const subjects=(t.subjects||[]).filter(subject=>!trCertExpired(subject,today)).map(subject=>trLabel(TR_SUBJECTS,subject.key));
  const facts=[subjects.length?`강의 과목: ${subjects.join(', ')}`:'',(t.audiences||[]).length?`가르쳐 본 대상: ${t.audiences.map(key=>trLabel(TR_AUDIENCES,key)).join(', ')}`:'',(t.regions||[]).length?`출강 지역: ${t.regions.map(key=>trLabel(TR_REGIONS,key)).join(', ')}`:''].filter(Boolean);
  if(facts.length)lines.push('',...facts);
  const career=trIntroPart(t.career),credentials=trIntroPart(t.credentials);
  if(career)lines.push('','경력',career);
  if(credentials)lines.push('','자격과 인증',credentials);
  const free=[career,credentials].flatMap(part=>part.split('\n'));
  const history=Array.isArray(t.history)?t.history:[];
  if(history.length){
    const rows=trByDateDesc(history).slice(0,10).map(i=>({...history[i],org:trIntroPart(history[i].org),subject:trIntroPart(history[i].subject)}));
    free.push(...rows.map(row=>[row.org,row.subject].filter(Boolean).join(', ')));
    lines.push('','강의 이력',...rows.map(row=>[trFullDay(row.date),row.org,row.subject,row.hours!=null&&row.hours!==''?`${row.hours}시간`:'',row.learners!=null&&row.learners!==''?`${row.learners}명`:''].filter(Boolean).join(', ')));
    if(history.length>10)lines.push(`이 밖에 ${history.length-10}번 더`);
  }
  const links=(t.links||[]).filter(link=>/^https?:\/\//i.test(String(link?.url||''))&&!/\/\/open\.kakao\.com\//i.test(link.url)).map(link=>({label:trIntroPart(link.label),url:link.url}));
  // 링크 주소에 이미 있는 계정 이름(「인스타그램 @계정」)은 보이려고 적은 것이라 연락처로 의심하지 않는다
  free.push(...links.map(link=>{const path=String(link.url).replace(/^https?:\/\/[^/]+/i,'').toLowerCase();return String(link.label).replace(/@?(?=[0-9._-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9._-]{2,}/g,word=>path.includes(word.replace('@','').toLowerCase())?'':word);}));
  if(links.length)lines.push('','링크',...links.map(link=>`${link.label?`${link.label} `:''}${link.url}`));
  return {text:lines.join('\n'),free:free.filter(line=>line.trim())};
}

// ── 붙여 넣어 채우기(이 브라우저 안에서만 읽는다) ──
// 대상은 줄에 들어 있는 낱말로 본다. 「학교」, 「대학」처럼 다른 낱말 속에 흔히 든 것은 빼고 「중학교」, 「대학교」처럼 긴 꼴만 본다
const TR_AUDIENCE_PASTE={office:['직장인','회사원','임직원','사무직'],public:['공공기관','공무원','관공서','구청','시청','군청','도청'],owner:['소상공인','자영업','사장님'],senior:['어르신','시니어','노인','중장년'],youth:['청소년','중학생','고등학생','초등학생','중학교','고등학교','초등학교'],college:['대학생','대학교','청년']};
// 과목을 붙여 넣은 글에서 찾을 때는 대상이나 너무 넓은 낱말(소상공인, 디지털)을 빼고 본다
const TR_SUBJECT_PASTE_SKIP=['소상공인','디지털'];
// 「만」이나 「원」이 붙은 값을 먼저 보고, 단위 없는 숫자는 만 이상일 때만 금액으로 본다. 「2025년」, 「1만 명」, 전화번호는 금액이 아니다(12-19 검수 C1)
function trMoneyValue(line,{unit=false}={}){
  const man=line.match(/(\d+(?:\.\d+)?)\s*만(?!\s*(?:명|회|부|권|시간|뷰|구독|팔로|조회))\s*(?:(\d+)\s*천)?/);if(man)return Math.round(Number(man[1])*10000+(man[2]?Number(man[2])*1000:0));
  const won=line.match(/(?<![\d,])(\d{1,3}(?:,\d{3})+|\d{4,8})\s*원/);if(won)return Number(won[1].replace(/,/g,''));
  const bare=unit?null:line.match(/(?<![\d,.-])(\d{1,3}(?:,\d{3})+|\d{5,8})(?![\d,-])(?!\s*(?:년|월|일|명|회|부|권|시간|뷰))/);
  const value=bare?Number(bare[1].replace(/,/g,'')):0;return value>=10000?value:null;
}
// 이름 자리에 흔히 오는 보통 낱말. 「강사 프로필입니다」, 「저는 프리랜서입니다」를 이름으로 읽지 않는다(12-19 검수 C3)
const TR_NOT_NAME=/^(?:프로필|이력서|소개|소개서|자기소개|강사소개|경력|약력|안녕|안녕하세요|강의|강사|연락처|지원|지원자|지원서|제안서|모집|출신|활동|경험|분야|대표|전문가|프리랜서|직장인|대학생|교사|선생님)$/;
function trPhoneFormat(raw){
  const digits=String(raw||'').replace(/\D/g,'');
  if(digits.length===11)return `${digits.slice(0,3)}-${digits.slice(3,7)}-${digits.slice(7)}`;
  if(digits.length===10)return digits.startsWith('02')?`02-${digits.slice(2,6)}-${digits.slice(6)}`:`${digits.slice(0,3)}-${digits.slice(3,6)}-${digits.slice(6)}`;
  if(digits.length===9&&digits.startsWith('02'))return `02-${digits.slice(2,5)}-${digits.slice(5)}`;
  return String(raw||'').trim();
}
function trParseProfile(text){
  const out={name:'',phone:'',email:'',homeRegion:'',feeWish:null,feeNote:'',career:'',regions:[],audiences:[],subjects:[],links:[]};
  const src=String(text??'').replace(/\r/g,'').slice(0,20000);
  const lines=src.split('\n').map(line=>line.trim()).filter(Boolean),used=new Set();
  // 「- 이름: 김민지」처럼 글머리 기호가 붙은 줄도 이름표로 읽는다
  const heads=lines.map(line=>line.replace(/^[-–·•*▶■□○●◦▪※\s]+/,''));
  // 이름: 글 전체에서 「이름: 김강사」 꼴이 먼저, 없으면 「강사 김민지입니다」, 그것도 없으면 짧은 첫 줄
  for(const [i,line] of heads.entries()){
    const named=line.match(/^(?:이름|성명|강사명|강사\s*이름)\s*[:：]?\s*([가-힣]{2,5})(?![가-힣])/);
    if(named){out.name=named[1];used.add(i);break;}
  }
  if(!out.name)for(const line of lines){
    const intro=line.match(/(?:저는|강사)\s*([가-힣]{2,4})(?:입니다|이에요|예요|라고)/);
    if(intro&&!TR_NOT_NAME.test(intro[1])){out.name=intro[1];break;}
  }
  if(!out.name&&lines.length){const first=lines[0].match(/^([가-힣]{2,4})(?:\s*(?:강사|선생님|님))?$/);if(first&&!TR_NOT_NAME.test(first[1])){out.name=first[1];used.add(0);}}
  // 전화(휴대폰 먼저), 이메일, 링크
  const mobile=src.match(/(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/),landline=mobile?null:src.match(/(?<!\d)0\d{1,2}[-.)\s]\d{3,4}[-.\s]\d{4}(?!\d)/);
  if(mobile||landline)out.phone=trPhoneFormat((mobile||landline)[0]);
  const email=src.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/);if(email)out.email=email[0].slice(0,120);
  const found=[...src.matchAll(/(?:https?:\/\/|www\.)[^\s<>"'`]+|(?<![@\w.\/])(?:instagram\.com|youtube\.com|youtu\.be|blog\.naver\.com|brunch\.co\.kr|linkedin\.com|github\.com|threads\.net|facebook\.com)\/[^\s<>"'`]+/gi)].map(match=>match[0].replace(/[.,;:!?)\]}>」』]+$/,''));
  for(const raw of found){
    const url=/^https?:\/\//i.test(raw)?raw:`https://${raw}`;
    let host='';try{host=new URL(url).hostname.replace(/^www\./,'');}catch{continue;}
    if(!host||out.links.some(link=>link.url===url)||out.links.length>=TR_ROW_LIMITS.links)continue;
    const name=(TR_LINK_NAMES.find(([pattern])=>pattern.test(host))||[])[1]||host;
    out.links.push({label:name.slice(0,30),url:url.slice(0,500)});
  }
  // 사는 지역: 「거주지: 서울 마포구」나 「서울 마포구 거주」에서 앞 두 낱말만(번지까지 옮기지 않는다).
  // 「이메일 주소:」, 「블로그 주소:」는 사는 곳이 아니므로 이름표가 줄 맨 앞에 있을 때만 본다(12-19 검수 C2)
  for(const [i,line] of heads.entries()){
    const m=line.match(/^(?:(?:현|현재|자택|집)\s*)?(?:거주지역?|거주|사는\s*곳|사는\s*지역|주소)\s*[:：]\s*(.+)/)||line.match(/^(?:현재\s+)?([^:：]{2,24}?)\s*거주/);
    if(!m||/@|:\/\/|www\.|\.(?:com|net|kr|io)(?![a-z])/i.test(m[1]))continue;
    const words=m[1].replace(/[()]/g,' ').trim().split(/\s+/).slice(0,2).join(' ');
    if(words){out.homeRegion=words.slice(0,40);used.add(i);break;}
  }
  const labeled=(line,word)=>{const m=line.match(/^([^:：]{1,14})[:：]/);return Boolean(m)&&word.test(m[1]);};
  // 출강 지역: 출강, 지역, 방문, 이동, 활동이 든 줄(짧은 「서울, 경기 가능」도)에서만 읽는다
  for(const [i,line] of lines.entries()){
    if(used.has(i))continue;
    if(!(/출강|지역|방문|이동|활동/.test(line)||/가능/.test(line)&&line.length<=30))continue;
    const before=out.regions.length;
    if(/전국\s*(?:어디|출강|가능|모두|다)/.test(line))for(const [key] of TR_REGIONS)if(key!=='online'&&!out.regions.includes(key))out.regions.push(key);
    for(const piece of line.split(/[,，、·ㆍ・/]|및/)){
      for(const [key,pattern] of TR_SIDO)if(pattern.test(piece)&&!out.regions.includes(key))out.regions.push(key);
      if(/광주/.test(piece)){const key=/경기/.test(piece)?'gyeonggi':'gwangju';if(!out.regions.includes(key))out.regions.push(key);}
    }
    if(/온라인|비대면|화상|줌|zoom/i.test(line)&&!out.regions.includes('online'))out.regions.push('online');
    if(out.regions.length>before&&(labeled(line,/출강|지역/)||line.length<=30&&!/[.。]$/.test(line)))used.add(i);
  }
  // 대상: 대상, 강의, 교육, 수업, 강사, 출강, 특강, 강연이 든 줄에서
  for(const [i,line] of lines.entries()){
    if(!/대상|강의|교육|수업|강사|출강|특강|강연|코칭/.test(line))continue;
    const before=out.audiences.length;
    for(const [key,words] of Object.entries(TR_AUDIENCE_PASTE))if(words.some(word=>line.includes(word))&&!out.audiences.includes(key))out.audiences.push(key);
    if(out.audiences.length>before&&labeled(line,/대상/))used.add(i);
  }
  // 연락처와 링크만 든 줄(「인스타그램 instagram.com/…」)은 과목과 경력으로 읽지 않는다
  const contactOnly=line=>!line.replace(/(?<!\d)0\d{1,2}[-.)\s]?\d{3,4}[-.\s]?\d{4}(?!\d)|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:https?:\/\/|www\.)\S+|(?:instagram\.com|youtube\.com|youtu\.be|blog\.naver\.com|brunch\.co\.kr|linkedin\.com|github\.com|threads\.net|facebook\.com)\/\S+|전화(?:번호)?|연락처|휴대폰|핸드폰|이메일|메일|e-?mail|링크|인스타그램|인스타|블로그|유튜브|홈페이지|포트폴리오|주소|[:：·\-\s|,/()]/gi,'').trim();
  // 과목: 연락처 줄을 뺀 글 전체에서(넓은 낱말은 빼고)
  const norm=trNorm(lines.filter(line=>!contactOnly(line)).join('\n'));
  for(const [key] of TR_SUBJECTS)if((TR_SUBJECT_WORDS[key]||[]).some(word=>!TR_SUBJECT_PASTE_SKIP.includes(word)&&norm.includes(word)))out.subjects.push(key);
  // 강사료: 시간당이 아니라 회당, 하루 같은 값이나 「10~15만 원」처럼 폭이 있는 값이면 메모로만 둔다.
  // 「강사료」나 「시간당」이 적힌 줄을 먼저 찾고, 「1시간」이나 「회당」만 있는 줄은 만이나 원이 함께 있을 때만 본다(「2025년 1시간 특강」은 경력이다)
  // 「20만 원 (2시간 기준)」처럼 여러 시간이나 반나절 값도 시간당이라고 적혀 있지 않으면 메모로만 둔다(12-19 검수 F6)
  const feeRows=lines.map((line,i)=>TR_FEE_WORD.test(line)&&trMoneyValue(line)!==null?i:-1).filter(i=>i>=0);
  const feeAt=feeRows.length?feeRows[0]:lines.findIndex(line=>TR_FEE_WEAK.test(line)&&trMoneyValue(line,{unit:true})!==null);
  if(feeAt>=0){
    const line=lines[feeAt],value=trMoneyValue(line);
    used.add(feeAt);
    const many=!/시간당|시급/.test(line)&&/(?<![\d.])(?:[2-9]|[1-9]\d)(?:\.\d)?\s*시간|(?:두|세|네|서너)\s*시간|반일|반나절|종일|차시|과정당|강좌당/.test(line);
    const other=many||/출강[료비]|사례[비금]|회당|1회|일당|하루|1일|건당|(?<!\d\s*)월\s*\d|한\s*달|\d\s*(?:만\s*)?(?:원\s*)?[~∼〜]\s*\d/.test(line.replace(/\d+\s*월\s*\d+\s*일/g,''));
    if(!other&&value>0&&value<=10000000)out.feeWish=value;
    if(other||line.replace(/[0-9,.\s]|만|천|원|(?:강사|강의|강연|특강|수업)[료비]|시간당|시급|희망|1시간|한\s*시간|[:：/]/g,'').length>1)out.feeNote=line;
    for(const i of feeRows.slice(1)){used.add(i);out.feeNote=[out.feeNote,lines[i]].filter(Boolean).join(' / ');}
    out.feeNote=out.feeNote.slice(0,200);
  }
  // 경력: 연락처와 링크만 든 줄, 이름 줄, 사는 지역 줄, 강사료 줄을 뺀 나머지. 제 칸에 옮긴 전화와 이메일은 문장 속에서도 뺀다
  const known=new Set([mobile||landline?(mobile||landline)[0].replace(/\D/g,''):'',out.email.toLowerCase()].filter(Boolean));
  out.career=trDropContact(lines.filter((line,i)=>!used.has(i)&&!contactOnly(line)).join('\n'),{known}).slice(0,3000);
  return out;
}
// 읽은 것으로 빈칸만 채우고 목록은 더한다. 채운 칸 이름을 돌려준다
function trFillDraft(d,p){
  const done=[];
  const fill=(field,label,value=p[field])=>{if(value!==null&&value!==undefined&&String(value).trim()&&!String(d[field]??'').trim()){d[field]=String(value);done.push(label);}};
  fill('name','이름');fill('phone','전화');fill('email','이메일');fill('homeRegion','사는 지역');
  fill('feeWish','희망 강사료',p.feeWish===null?'':String(p.feeWish));fill('feeNote','강사료 메모');
  const merge=(field,keys,label)=>{const before=d[field].length;for(const key of keys)if(!d[field].includes(key))d[field].push(key);if(d[field].length>before)done.push(label);};
  merge('regions',p.regions,'출강 지역');merge('audiences',p.audiences,'가르쳐 본 대상');
  let subjects=0;for(const key of p.subjects)if(!d.subjects.some(subject=>subject.key===key)){d.subjects.push({key,level:'can',certifiedAt:'',expiresAt:''});subjects++;}
  if(subjects){d.subjects.sort((a,b)=>TR_SUBJECTS.findIndex(([id])=>id===a.key)-TR_SUBJECTS.findIndex(([id])=>id===b.key));done.push('과목');}
  d.links=d.links.filter(link=>!trRowBlank('links',link));
  let links=0;for(const link of p.links){if(d.links.length>=TR_ROW_LIMITS.links)break;if(d.links.some(item=>item.url===link.url))continue;d.links.push({...link});links++;}
  if(links)done.push(`링크 ${links}개`);
  fill('career','경력');
  return done;
}
function trPasteFill({auto=false}={}){
  const ed=trainers.edit;if(!ed||ed.section!=='all')return;
  const box=typeof document!=='undefined'?document.getElementById('tr-paste'):null;
  const text=box?box.value:ed.paste;ed.paste=String(text||'');
  if(!ed.paste.trim()){if(!auto)trSay('강사가 보낸 소개 글을 먼저 붙여 넣어 주세요.');return;}
  const done=trFillDraft(ed.draft,trParseProfile(ed.paste));
  if(!done.length){trSay('비어 있는 칸에 채울 만한 것을 찾지 못했어요. 칸에 직접 적어 주세요.');return;}
  trPaintDetail({keepScroll:true});
  trSay(`${done.join(', ')}${trObj(done[done.length-1])} 채웠어요. 맞는지 보고 저장해 주세요.`);
  if(!String(ed.draft.name||'').trim())document.getElementById('tr-f-name')?.focus?.({preventScroll:true});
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
    if(error?.status===409){trSay(undo?'그사이 다른 곳에서 판단을 바꿔서 되돌리지 않았어요.':'다른 곳에서 먼저 판단을 바꿨어요. 지금 판단으로 다시 받았어요.');trainers.board.loadedAt=0;void trLoadBoard();}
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
// section을 주면 그 강사를 연 뒤 그 칸을 바로 고치게 연다(공고의 「지역 적기」)
function trGoTrainer(id,section=''){
  const t=trainers.roster.items.find(item=>item.id===id);if(!t)return;
  // 고치던 글이 있으면 먼저 묻는다. 새 강사 폼이 열린 채 다른 강사를 고르면 고른 강사 대신 폼이 보였다(12-18 화면 검수 B1)
  trGuard(()=>{
    const crossing=trainers.tab!=='roster';
    trainers.tab='roster';trainers.sel=id;
    if(crossing){trainers.detail=trIsPhone();trJumpTop();}else trBackSaveMain(trIsPhone());
    if(!trInFilter(t,trainers.filter))trainers.filter='all';
    if(trainers.query&&!trRosterShown().some(item=>item.id===id))trainers.query='';
    trainers.focus=section?'':'detail';if(typeof render==='function')render();
    if(section)trStartSection(id,section,{back:`tr-em-${section}`});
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
    return [['open','원문 열기','external','Enter',!url],null,...TR_DECISIONS.map((value,i)=>[`decide:${value}`,trDecisionLabel(value),status===value?'check':'',String(i+1),!canDecide]),...(status?[['decide:','판단 지우기','','',!canDecide]]:[]),null,['copy-url','주소 복사','copy','',!url]];
  }
  const t=trCurrentTrainer();if(!t)return [];
  if(t.archived)return [['restore','되살리기','undo',''],['delete','아주 지우기','warn','']];
  return [['edit','전체 편집','','E'],null,...TR_STAGES.map(([key,label])=>[`stage:${key}`,label,`dot:${TR_STAGE_TONE[key]}`,'',t.stage===key]),null,['copy-contact','연락처 복사','copy','',!t.phone&&!t.email],['intro','소개 글 복사','copy',''],['archive','보관','','']];
}
// 메뉴 칸을 채운다. radio면 고르는 메뉴(단계, 소속, 정보 동의)라 지금 값에 표시를 둔다
function trMenuPaint(items,{label='강사 메뉴',radio=false}={}){
  const menu=trMenuEl();if(!menu)return null;
  menu.setAttribute?.('aria-label',label);
  menu.innerHTML=items.map(item=>{
    if(!item)return '<div class="ws-msep" role="separator"></div>';
    const [key,text,glyph,shortcut,disabled,checked]=item;
    const lead=glyph.startsWith('dot:')?`<i class="tr-dot" data-tone="${glyph.slice(4)}" aria-hidden="true"></i>`:glyph?trGlyph(glyph):'<i class="tr-mi-blank" aria-hidden="true"></i>';
    return `<button type="button" class="ws-mi" role="${radio?'menuitemradio':'menuitem'}" tabindex="-1" data-tr-mi="${trEsc(key)}" data-tr-key="${trEsc(shortcut)}"${radio?` aria-checked="${Boolean(checked)}"`:''}${disabled?' disabled':''}>${lead}<span>${trEsc(text)}</span>${shortcut?`<span class="ws-mk" aria-hidden="true">${trEsc(shortcut)}</span>`:''}</button>`;
  }).join('');
  return menu;
}
function trMenuPlace(menu,x,y,count){
  const rect=menu.getBoundingClientRect?.()||{width:228,height:count*31+10},vw=Number(window.innerWidth)||1280,vh=Number(window.innerHeight)||800;
  menu.style.left=`${Math.round(Math.max(8,Math.min(x,vw-rect.width-8)))}px`;menu.style.top=`${Math.round(Math.max(8,Math.min(y,vh-rect.height-8)))}px`;
}
function trMenuOpen(row,x,y){
  const id=row?.dataset?.trId;if(!id)return;
  const prow=row.classList.contains('tr-prow');
  if(prow){trainers.psel=id;trPaint();}
  else if(trainers.sel!==id){if(trDirty()){trSelectRow(id);return;}trainers.edit=null;trainers.sel=id;trPaint();}
  const items=trMenuItems();if(!items.length)return;
  const menu=trMenuPaint(items,{label:prow?'공고 메뉴':'강사 메뉴'});if(!menu)return;
  trainers.menuFor=prow?`p:${id}`:`r:${id}`;trainers.menuFrom='row';trainers.menuReturn='';trainers.menuAt=Date.now();menu.hidden=false;
  const box=row.getBoundingClientRect?.()||{left:0,bottom:0};
  if(!x&&!y){x=box.left+24;y=box.bottom;}
  trMenuPlace(menu,x,y,items.length);
  menu.querySelector('.ws-mi:not(:disabled)')?.focus?.({preventScroll:true});
}
// 자세히의 단계, 소속, 정보 동의 줄에서 여는 고르는 메뉴. 고르면 바로 저장하고 알림에 되돌리기가 붙는다
function trPickOpen(button,pick){
  const t=trCurrentTrainer();if(!t||t.archived||!button)return;
  const list=pick==='stage'?TR_STAGES:pick==='kind'?TR_KINDS:pick==='consent'?TR_CONSENTS:null;if(!list)return;
  // 열린 메뉴의 줄을 다시 누르면 닫기만 한다(누르기 전 pointerdown에서 이미 닫혔다)
  if(trainers.menuSkip&&trainers.menuSkip===button.id){trainers.menuSkip='';return;}
  trainers.menuSkip='';
  const items=list.map(([key,label])=>[`${pick}:${key}`,label,pick==='stage'?`dot:${TR_STAGE_TONE[key]}`:t[pick]===key?'check':'','',false,t[pick]===key]);
  const menu=trMenuPaint(items,{label:`${pick==='stage'?'단계':pick==='kind'?'소속':'정보 동의'} 고르기`,radio:true});if(!menu)return;
  trainers.menuFor=`r:${t.id}`;trainers.menuFrom='pick';trainers.menuReturn=button.id||'';trainers.menuAt=Date.now();menu.hidden=false;
  button.setAttribute?.('aria-expanded','true');
  const box=button.getBoundingClientRect?.()||{left:0,bottom:0};
  trMenuPlace(menu,box.left+96,box.bottom+2,items.length);
  (menu.querySelector('.ws-mi[aria-checked="true"]')||menu.querySelector('.ws-mi:not(:disabled)'))?.focus?.({preventScroll:true});
}
function trMenuClose({focus=false}={}){
  const menu=trainers.menu;if(!menu||menu.hidden)return;
  menu.hidden=true;trainers.menuFor=null;
  const back=trainers.menuReturn;trainers.menuReturn='';trainers.menuFrom='';
  const opener=back&&typeof document!=='undefined'?document.getElementById(back):null;
  opener?.setAttribute?.('aria-expanded','false');
  if(!focus)return;
  if(opener){opener.focus?.({preventScroll:true});return;}
  trainers.focus='row';trApplyFocus();
}
function trMenuRun(key){
  const target=trainers.menuFor,from=trainers.menuFrom;trMenuClose({focus:true});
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
  else if(key.startsWith('stage:'))void trChangeStage(id,key.slice(6),{reveal:from==='pick'});
  else if(key.startsWith('kind:'))void trSetKind(id,key.slice(5));
  else if(key.startsWith('consent:'))void trSetConsent(id,key.slice(8));
  else if(key==='copy-contact')trCopyContact(t);
  else if(key==='intro')trCopyIntro(t);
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
    // 여기서 연 확인창을 같은 Esc가 app.js의 창 닫기로 이어져 바로 닫지 않게 이 누름을 여기서 끝낸다
    if(trainers.tab==='roster'&&trainers.edit){event.preventDefault();event.stopImmediatePropagation?.();trCancelEdit();return;}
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
    if(code==='KeyE'){const t=trCurrentTrainer(),ed=trainers.edit;if(t&&!t.archived&&(ed?.id!==t.id||ed.section!=='all')){event.preventDefault();trStartEdit(t.id);}return;}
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
  // 그 자리에서 고치기와 바로 하기
  if(action==='sec')return trStartSection(trainers.sel,button.dataset.trSec,{back:button.id||'',focus:button.dataset.trFocus||''});
  if(action==='add')return trStartSection(trainers.sel,button.dataset.trSec,{back:button.id||'',add:true});
  if(action==='row')return trStartSection(trainers.sel,button.dataset.trSec,{back:button.id||'',index:Number(button.dataset.trIndex)});
  if(action==='pick')return trPickOpen(button,button.dataset.trPick);
  if(action==='intro'){const t=trCurrentTrainer();if(t)trCopyIntro(t);return;}
  if(action==='copy-contact'){const t=trCurrentTrainer();if(t)trCopyContact(t);return;}
  if(action==='next-done')return void trFinishNext(trainers.sel);
  if(action==='quick-date')return trQuickDate(Number(button.dataset.trDays));
  if(action==='prep')return void trPrep(id,button.dataset.trPost);
  if(action==='intro-go')return void trIntroGo();
  if(action==='prep-go'){const ask=trainers.prepAsk;trainers.prepAsk=null;if(typeof closeModal==='function')closeModal();if(ask)void trPrep(ask.id,ask.post,{over:ask.over});return;}
  if(action==='paste-fill')return trPasteFill();
  if(action==='add-row')return trRowsAdd(button.dataset.trList);
  if(action==='del-row')return trRowsRemove(button.dataset.trList,Number(button.dataset.trIndex));
  if(action==='row-delete')return trRowDelete(button.dataset.trSec,Number(button.dataset.trIndex));
  if(action==='conflict-mine'){
    const ed=trainers.edit,item=ed?.conflict;if(!item)return;
    if(trRowed(ed.section))ed.mineOver=item;
    else Object.assign(ed,{draft:trRebaseDraft(ed,item),base:item,snapshot:trSnap(trDraftFrom(item))});
    ed.conflict=null;return void trSave({revision:item.revision});
  }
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
  if(action==='go-regions')return trGoTrainer(id,'regions');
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
  // 열린 메뉴의 줄을 다시 누르면 닫기만 한다는 표시(menuSkip)는 바로 이어지는 그 누름에만 쓴다.
  // 밀거나 오른쪽을 눌러 누름이 끝나지 않았으면 다음 누름이나 키에서 지운다(12-19 검수 C4)
  document.addEventListener('pointerdown',event=>{
    trainers.menuSkip='';
    if(!trMenuIsOpen()||trainers.menu.contains(event.target))return;
    const back=trainers.menuReturn;if(back&&!event.button&&event.target?.closest?.('#'+back))trainers.menuSkip=back;
    trMenuClose();
  },true);
  for(const type of ['pointercancel','keydown'])document.addEventListener(type,()=>{trainers.menuSkip='';},true);
  document.addEventListener('scroll',event=>{
    if(trMenuIsOpen()&&!trainers.menu.contains(event.target)){
      const opener=trainers.menuReturn?document.getElementById(trainers.menuReturn):null;
      if(Date.now()-(trainers.menuAt||0)>250)trMenuClose();
      else if(opener){const box=opener.getBoundingClientRect();trMenuPlace(trainers.menu,box.left+96,box.bottom+2,trainers.menu.querySelectorAll('.ws-mi').length);}
    }
    const id=event.target?.id;
    if(id==='tr-list-body'||id==='tr-dscroll'||id==='tr-props')trainers.scroll[id]={key:trScrollKey(id),top:event.target.scrollTop};
  },true);
  document.addEventListener('input',event=>{
    const target=event.target;
    if(target?.id==='tr-q'||target?.id==='tr-pq'){
      if(target.id==='tr-q')trainers.query=target.value;else trainers.pquery=target.value;
      trKeepSelection();trPaint({top:false,lhead:false});return;
    }
    if(target?.id==='tr-paste'){if(trainers.edit)trainers.edit.paste=target.value;return;}
    if(target?.dataset?.trF&&target.closest?.('#tr-form'))trFieldEvent(target);
  });
  // 소개 글 칸에 붙여 넣으면 바로 채운다(붙여 넣은 글이 칸에 들어간 뒤)
  document.addEventListener('paste',event=>{
    if(event.target?.id!=='tr-paste'||!trainers.edit)return;
    setTimeout(()=>trPasteFill({auto:true}),0);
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
