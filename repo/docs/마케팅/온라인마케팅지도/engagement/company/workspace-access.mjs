// Company membership selects tools; existing record-level ACLs still apply.
// 회사 id는 지난 기록과 접근 권한을 잇는 키라 그대로 두고, name은 그 권한이 여는 일을 두 사업부 일곱 부서 이름으로 적는다
// (2026-12-15 유호님 「응, 바꿔줘」, docs/오리진/조직과_홈페이지_20261213.md). 화면 public/workspace-access.js의 WA_ORG_LABELS와 같은 글이다.
export const WORKSPACE_COMPANIES = Object.freeze([
  {id:'PATH',name:'LIFE (유학 상담)',roles:[['counselor','상담 담당'],['operations','운영 담당'],['manager','정착·상담 책임자']],features:['path']},
  {id:'SHIFT',name:'ACADEMY (AI 강의)',roles:[['instructor','강사'],['automation','자동화 담당'],['manager','강의·사업 책임자']],features:['lectures']},
  {id:'PULSE',name:'PULSE (광고 제작)',roles:[['producer','제작 담당'],['casting','캐스팅 담당'],['manager','제작 책임자']],features:['production','clients']}
]);
export const WORKSPACE_DUTIES = Object.freeze([
  {id:'social',label:'SNS·마케팅',features:['social','production','pages']},
  {id:'production',label:'콘텐츠 제작',features:['production']},
  {id:'clients',label:'제작 고객 관리',features:['clients']},
  {id:'pages',label:'페이지·채널 관리',features:['pages']},
  {id:'feedback',label:'체험 의견 확인',features:['feedback']}
]);
const featureIds=['path','lectures','production','clients','social','pages','feedback'];
// 오프라인 한국어 학원(LAB 한국어 수업)은 2026-12-16에 워크스페이스에서 걷어 냈다(유호님 「지금 workspace에 오프라인 학원 관련 기능이나
// 프론트 남아있으면 전부 없애줘야해」). 새로 저장하거나 초대할 때는 고를 수 없다. 지난 프로필과 초대에 남은 LAB 줄은 읽을 때만
// 걸러 내 그 직원의 다른 소속과 담당 업무를 지킨다. 그때도 걷기 전 검사를 통과하던 줄(옛 역할로 한 줄)만 걸러 내고, 그때도 틀렸던
// 줄이 있으면 예전처럼 프로필 전체를 무효로 둬, 걸러 내는 것 때문에 권한이 새로 열리지 않게 한다.
const RETIRED_COMPANIES=Object.freeze([{id:'LAB',roles:['teacher','operations','principal']}]);
const fail=(message,status=400)=>Object.assign(new Error(message),{status,code:'WORKSPACE_ACCESS'});
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
/** 화면에 보일 소속만(지금 고를 수 있는 회사의 줄). 지난 초대 목록처럼 저장한 그대로를 보여 줄 때 쓴다. */
export const liveMemberships=rows=>(Array.isArray(rows)?rows:[]).filter(row=>plain(row)&&WORKSPACE_COMPANIES.some(item=>item.id===row.company));

// stored: 이미 저장된 프로필이나 초대를 읽을 때만 true다. 새 저장 · 초대 발급은 false라 물러난 회사가 섞이면 거절한다.
export function normalizeWorkspaceProfile(input,{allowEmpty=false,stored=false}={}){
  if(!plain(input)||!Array.isArray(input.memberships)||input.memberships.length>4||!Array.isArray(input.duties)||input.duties.length>WORKSPACE_DUTIES.length)throw fail('소속 회사와 담당 업무를 확인해 주세요.');
  const seen=new Set();
  const memberships=input.memberships.filter(row=>{
    const retired=plain(row)?RETIRED_COMPANIES.find(item=>item.id===row.company):null;
    if(!retired)return true;
    if(!stored)throw fail('더 이상 운영하지 않는 회사는 고를 수 없어요. 다른 회사를 골라 주세요.');
    if(seen.has(retired.id)||!retired.roles.includes(row.role))throw fail('회사는 중복 없이 고르고, 회사에 맞는 역할을 정해 주세요.');
    seen.add(retired.id);return false;
  }).map(row=>{
    if(!plain(row))throw fail('회사별 역할을 골라 주세요.');
    const company=WORKSPACE_COMPANIES.find(item=>item.id===row.company);
    if(!company||seen.has(company.id)||!company.roles.some(([id])=>id===row.role))throw fail('회사는 중복 없이 고르고, 회사에 맞는 역할을 정해 주세요.');
    seen.add(company.id);return {company:company.id,role:row.role};
  }).sort((a,b)=>WORKSPACE_COMPANIES.findIndex(x=>x.id===a.company)-WORKSPACE_COMPANIES.findIndex(x=>x.id===b.company));
  if(!allowEmpty&&!memberships.length)throw fail('소속 회사를 하나 이상 골라 주세요. 겸임이면 여러 회사를 고를 수 있어요.');
  if(input.duties.some(id=>!WORKSPACE_DUTIES.some(row=>row.id===id))||new Set(input.duties).size!==input.duties.length)throw fail('담당 업무를 확인해 주세요.');
  return {version:1,memberships,duties:WORKSPACE_DUTIES.filter(row=>input.duties.includes(row.id)).map(row=>row.id)};
}

// Stored assignment metadata remains editable after an account is stopped.
// It must not be used as proof of effective access.
export function workspaceProfileState(user){
  const raw=user?.workspaceProfile,configured=!!user&&Object.hasOwn(user,'workspaceProfile');
  let profile;
  try{profile=configured?normalizeWorkspaceProfile(raw,{allowEmpty:true,stored:true}):null;}catch{profile={memberships:[],duties:[]};}
  const memberships=profile?.memberships||[],duties=profile?.duties||[];
  return {configured,revision:Number.isSafeInteger(raw?.revision)?raw.revision:0,memberships,duties};
}
export function workspaceAccess(user){
  if(!user||user.active===false)return {configured:false,revision:0,memberships:[],duties:[],features:[],companies:[],admin:false,legacy:false};
  const admin=user.role==='admin',{configured,revision,memberships,duties}=workspaceProfileState(user);
  const features=new Set(admin?featureIds:[]);
  for(const member of memberships){
    const company=WORKSPACE_COMPANIES.find(row=>row.id===member.company);
    for(const feature of company.features){
      if(feature==='lectures'&&member.role==='automation')continue;
      features.add(feature);
    }
  }
  for(const duty of duties)for(const feature of WORKSPACE_DUTIES.find(row=>row.id===duty).features)features.add(feature);
  return {configured,legacy:!configured,revision,admin,memberships,duties,features:[...features],companies:admin?WORKSPACE_COMPANIES.map(row=>row.id):memberships.map(row=>row.company)};
}
export function hasWorkspaceFeature(user,feature){
  const access=workspaceAccess(user);
  // Old accounts retain their existing permissions until the owner assigns them.
  // New invitations always have a validated profile, so this cannot be opted into.
  return Boolean(user&&user.active!==false&&(access.admin||access.legacy&&featureIds.includes(feature)&&!['path','lectures'].includes(feature)||access.features.includes(feature)));
}
export function requireWorkspaceFeature(user,feature){
  if(!user||user.active===false)throw fail('먼저 회사 계정으로 로그인해 주세요.',401);
  if(!hasWorkspaceFeature(user,feature))throw fail('현재 소속과 담당 업무에서는 이 기능을 사용할 수 없어요. 관리자에게 확인해 주세요.',403);
}
export function workspaceRouteFeature(path){
  if(/^\/api\/(?:channels(?:\/|$)|oauth\/)/.test(path))return 'pages';
  if(/^\/api\/(?:social(?:\/|$)|collect$|analytics$|day$|export\.csv$|hype$|team-overview$|team-trends$|post-performance(?:\/|$)|publication-|weekly-summary$)/.test(path))return 'social';
  if(/^\/api\/(?:client-|customer-workspaces(?:\/|$)|personas(?:\/|$)|pulse-|settings\/pulse-)/.test(path))return 'clients';
  if(/^\/api\/(?:content-|creative-research(?:\/|$)|daily-trends(?:\/|$)|studio-|creator-|brand-quality(?:\/|$)|research-production(?:\/|$)|automation-health$|workroom-guide$|workroom-source\/|workroom-practice\/)/.test(path))return 'production';
  if(path.startsWith('/api/trial-feedback/'))return 'feedback';
  return null;
}
// 12-16에 걷어 낸 회사 안내와 오프라인 학원(한국어 수업, 원장과 교사)은 메뉴 분류에도 두지 않는다(12-16 검수 GA2, F2). WORKSPACE_ACCESS.md 「메뉴 분류」와 같다.
export const WORKSPACE_MENU_CLASSIFICATION=Object.freeze([
  {group:'common',label:'전사 공통',menus:['오늘 할 일','메신저·통화·공유 파일','내 업무 카드','사람·조직']},
  {group:'company',label:'회사별',menus:['LIFE 유학 상담과 정착 업무','ACADEMY AI 강의, 책임자와 강사','PULSE 제작실과 고객 관리']},
  {group:'duty',label:'담당자 전용',menus:['SNS·마케팅','콘텐츠 제작','제작 고객 관리','페이지 관리','체험 의견 확인','팀·크루 관리 — 관리자·팀장','회사 설정·문의 접수 — 관리자']}
]);
