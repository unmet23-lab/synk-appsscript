/* 솔리오 「원클릭」 통합 허브와 전역 명령 팔레트(Ctrl+K)의 순수 모델(docs/디자인/솔리오_로비리디자인_20261206/설계.md 3절 · 4절). DOM이 없다.
   흩어져 있던 실행 · 진단 · 제작 도구 13개를 세 묶음으로 모으고, 지금 이 계정이 열 수 있는 것만 실시간 상태 한 줄과 함께 세운다.
   자료는 컨트롤러(orb-face.mjs)가 이미 가진 장면과 판에서만 읽고, 새로 묻지 않는다.
   실행(run)은 컨트롤러의 oneclick-run이 받는 꼴이다:
     { kind: 'room', key }                       솔리오 방(사업계획서 · 업무 백업 · 설정 내보내기 · 사무실 하위 방)
     { kind: 'aside', key }                      곁방(내 PC 진단 · 설정 · 내 계정)
     { kind: 'office-feature', feature, deptId } 사무실 부서의 기능 화면을 바로 연다
     { kind: 'office-idea', deptId }             사무실의 아이디어 띵킹을 연다
     { kind: 'nav', target }                     축 이동(oneclick · office · community, 옛 work는 일감 확인)
     { kind: 'palette' }                         전역 찾기(Ctrl+K)를 연다
     { kind: 'theme-toggle' }                    라이트와 다크를 바꾼다
   화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */

export const ONECLICK_TITLE = '한 번 누르면 솔리오가 끝까지 해 둡니다.';
export const ONECLICK_EMPTY = '맞는 곳이 없습니다. 다른 낱말로 찾아 보세요.';
export const ONECLICK_NEED_DEPT = '부서를 먼저 만듭니다';

/* 2축(머리의 젤리 탭 둘)과 오른쪽 위 커뮤니티(2026-12-07 유호님 확정: 점검실 | 사무실, docs/디자인/솔리오_점검실사무실원클릭_20261207/설계.md 1절).
   점검실은 솔리오에 들어오면 서는 첫 화면(점검실 원클릭)과 내 PC 진단, 업무 백업, 구독과 정산, 협업 흐름을 하위 탭으로 묶고,
   사무실은 사무실 원클릭과 일감 확인, AI 직원, 사업계획서, 운영 방을 하위 탭으로 묶는다. 축 열쇠(oneclick, office)는 예전 그대로다.
   옛 「오늘」(work)은 사무실의 「일감 확인」이다. 팔레트와 옛 단축은 nav work를 그대로 보내도 되고, 컨트롤러가 일감 확인으로 연다 */
export const AXIS = Object.freeze([
  Object.freeze({ key: 'oneclick', label: '점검실', keywords: ['점검실', '점검', '원클릭', 'oneclick', 'pc', 'ai세팅', '세팅', '최적화', '한번에', '홈', 'home', '도구', 'tools', 'checkup'] }),
  Object.freeze({ key: 'office', label: 'AI 직원', keywords: ['사무실', 'office', '직원', '부서', '팀'] }),
  // 셋째 칸 「디자인실」(2026-12-08, docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 2.2절): 사업계획서 정본과 화면 시안. 설치판 모든 회원에게 열린다
  Object.freeze({ key: 'design', label: '디자인실', keywords: ['디자인실', '디자인', '스튜디오', '브랜드', '시안', '정본', 'design', 'studio', 'brand', 'mcp'] }),
  // 넷째 칸 「커스텀」(2026-12-07): 손님이 고른 방과 도구만 모은 목록(solio-custom-menu.mjs)
  Object.freeze({ key: 'custom', label: '커스텀', keywords: ['커스텀', '커스텀목록', '내목록', '즐겨찾기', '바로가기', 'custom', 'favorites'] }),
  Object.freeze({ key: 'community', label: '커뮤니티', keywords: ['커뮤니티', 'community', '게시판', '글'] }),
]);
export const AXIS_TABS = Object.freeze(['oneclick', 'office', 'design', 'custom']);

/* 두 축의 하위 방(설계 0절 P1-4). 축마다 목록을 따로 두어 협업 흐름(workflows)이 사무실 길에 섞이지 않게 한다.
   OFFICE_ROOM_PROGS는 사무실 축 가운데 그 방을 열 수 있는 계정에만 서는 운영 방이다. 화면의 하위 탭 줄과 팔레트가 같은 이름을 쓴다 */
export const CHECKUP_AXIS_PROGS = Object.freeze(['oneclick', 'pc', 'backup', 'subs', 'workflows']);
export const OFFICE_ROOM_PROGS = Object.freeze(['office', 'health', 'visits', 'rsi']);
/* 「현황」은 SNS 상태, 방문자와 사이트, 시스템 건강을 한 방에 모은 사무실 방이다(솔리오 통합 합류 설계 2-5절). 세 칸의 열쇠 health, visits, rsi는 그대로 살아 있어
   저장된 커스텀 목록과 알림함, 찾기가 그 칸을 바로 연다 */
export const STATUS_ROOM = 'status';
export const STATUS_CELLS = Object.freeze(['health', 'visits', 'rsi']);
export const axisRoomOf = key => (STATUS_CELLS.includes(key) ? STATUS_ROOM : key);
export const OFFICE_AXIS_PROGS = Object.freeze(['office-oneclick', 'todo', 'office', 'chief', 'shortform', 'bizplan', STATUS_ROOM]);
// 디자인실의 여섯 방(설계 2.2절). 모두 회원이면 열리고 부서나 개발판에 기대지 않는다
export const DESIGN_AXIS_PROGS = Object.freeze(['design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp']);
export const SUBNAV_LABEL = Object.freeze({
  oneclick: '점검실 원클릭', pc: '내 PC 진단', backup: '업무 백업', subs: '구독과 정산', workflows: '협업 흐름',
  'office-oneclick': 'AI 직원 원클릭', todo: '일감 확인', office: 'AI 직원', bizplan: SETUP_LABEL.bizplan, health: 'SNS 상태', visits: '방문자와 사이트', rsi: '시스템 건강', status: '현황', chief: '솔리오 치프', shortform: '가게 숏폼 제작',
  'design-studio': '디자인 스튜디오', 'design-canon': SETUP_LABEL['design-canon'], 'design-brand': '브랜드 키트', 'design-refs': '참고 디자인', 'design-pack': '브랜드 팩', 'design-mcp': '외부 도구 연결',
  custom: '커스텀 목록',
  // 내 가게의 창 둘(2026-12-13 메뉴 정리 1단계 3-5절). 지금 방 위에 뜨는 덮개라 하위 탭 줄에서 고른 표시가 없다
  motif: '내 모티프', export: '설정 내보내기',
});
// 예전 이름. 하위 호환으로 같은 표를 내보낸다
export const OFFICE_SUBNAV_LABEL = SUBNAV_LABEL;
const SUBNAV_KEYWORDS = Object.freeze({
  oneclick: ['점검실원클릭', '점검실', '원클릭', '한번에점검', 'oneclick', 'checkup'],
  pc: ['내pc진단', 'pc진단', '보안', '시작앱', '비밀키', '캐시', 'pc'],
  backup: ['업무백업', '백업', 'backup'],
  subs: ['구독과정산', '구독', '정산', '결제', '영수증', 'subscription', 'subs', '한도', '남은양'],
  workflows: ['협업흐름', '워크플로우', 'workflow', '흐름', '예약', 'ai도구'],
  'office-oneclick': ['사무실원클릭', '사무실최신화', '한번에최신화', 'officeoneclick'],
  bizplan: ['ai심사', '사업계획서', '계획서', '심사', 'bizplan', 'plan'],
  office: ['ai직원', '직원', '사무실', 'office', 'staff', 'agent'],
  visits: ['방문자와사이트', '방문자', '사이트', '링크', '생존', 'visits', 'site', 'analytics'],
  health: ['sns', 'sns상태', '계정건강', 'health'],
  rsi: ['시스템건강', '시스템', 'system', 'rsi'],
  status: ['현황', '운영현황', 'status'],
  chief: ['솔리오치프', '치프', 'chief', '목표', '요약', '실행'],
  shortform: ['가게숏폼제작', '숏폼', '영상', '마스코트', '가게', '홍보', 'shortform'],
  'design-studio': ['디자인스튜디오', '스튜디오', '시안', '화면시안', '랜딩페이지', '웹앱', '슬라이드', 'design', 'studio'],
  'design-canon': ['내가게정보', '가게정보', '사업계획서정본', '정본', '기준문서', '사업본질', '모은자료', '지원사업', '공모전', '경쟁사', '시장수요', '오픈소스', 'canon'],
  'design-brand': ['브랜드키트', '브랜드', '색', '글꼴', '말투', 'brand', 'kit'],
  'design-refs': ['참고디자인', '참고', '레퍼런스', '트렌드', 'reference', 'refs'],
  'design-pack': ['브랜드팩', '전속팩', '프리셋', '촬영프리셋', '훅', '보증서', '사운드', '징글', '앰배서더', 'qr', 'lora', 'pack'],
  'design-mcp': ['외부도구연결', '외부도구', '연결', '스킬', 'mcp', 'skill'],
  custom: ['커스텀목록', '커스텀', '내목록', 'custom'],
  motif: ['내모티프', '모티프', '나설명서', '성격', '말투', 'motif'],
  export: ['설정내보내기', '내보내기', '작업지침', '다른pc', '옮기기', 'export'],
});
/* 하위 탭 하나가 여는 곳. 내 PC 진단은 곁방이고 나머지는 솔리오 방이다 */
export const subnavRun = key => (key === 'pc' ? { kind: 'aside', key: 'pc' } : { kind: 'room', key });

/* 세 묶음과 15개 도구(2026-12-08 디자인실의 디자인 스튜디오와 사업계획서 정본을 「브랜드와 고객」에 더했다). need는 열 수 있는 조건의 이름이다(oneclickAllowed가 푼다) */
export const ONECLICK_GROUPS = Object.freeze([
  Object.freeze({ key: 'plan', label: '사업 기획' }),
  Object.freeze({ key: 'brand', label: '브랜드와 고객' }),
  Object.freeze({ key: 'pc', label: '내 PC와 안전' }),
]);
const tool = (group, key, name, desc, run, need, keywords) => Object.freeze({ group, key, name, desc, run: Object.freeze(run), need, keywords: Object.freeze(keywords) });
export const ONECLICK_TOOLS = Object.freeze([
  tool('plan', 'bizplan', '사업계획서 심사', '심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.', { kind: 'room', key: 'bizplan' }, 'member', ['사업계획서', '계획서', '심사', 'bizplan', 'plan', 'review']),
  tool('plan', 'contests', '공모전 조사관', '내 사업에 맞는 공모전을 점수와 마감 순으로 찾습니다.', { kind: 'office-feature', feature: 'contests' }, 'office', ['공모전 조사', '공모전', '지원사업', '대회', 'contest', 'contests', 'grant']),
  tool('plan', 'competitors', '경쟁사', '경쟁 가게의 값과 배송 조건, 새 글을 다시 읽고 바뀐 것만 알려 드립니다.', { kind: 'office-feature', feature: 'competitors' }, 'office', ['경쟁사 분석', '경쟁사 조사관', '경쟁사', '경쟁', '비교', 'competitor', 'competitors']),
  tool('plan', 'market-demand', '시장 수요 조사', '공개 통계와 검색 흐름으로 시장 크기를 확인합니다.', { kind: 'office-feature', feature: 'market-demand' }, 'office', ['시장', '수요', '통계', 'market', 'demand']),
  tool('plan', 'idea', '아이디어 띵킹', '주제를 적으면 AI 직원 둘이 답하고 팀장이 비교해 추천합니다.', { kind: 'office-idea' }, 'idea', ['아이디어 정리', '아이디어', '메모', '기획', '띵킹', 'idea', 'ideas', 'brainstorm']),
  tool('brand', 'design-studio', '디자인 스튜디오', '사업계획서 정본을 바탕으로 화면 시안 둘을 짓습니다.', { kind: 'room', key: 'design-studio' }, 'member', ['디자인 스튜디오', '디자인실', '디자인', '시안', '화면 시안', '랜딩 페이지', '슬라이드', 'design', 'studio']),
  tool('brand', 'design-canon', '사업계획서 정본', '모든 솔리오 기능이 함께 보는 기준 문서를 채우고 보강합니다.', { kind: 'room', key: 'design-canon' }, 'member', ['사업계획서 정본', '정본', '기준 문서', '사업 본질', 'canon']),
  tool('brand', 'branding', '브랜딩 시안', '색과 글꼴, 말투가 다른 브랜드 시안 셋을 만들어 고르게 합니다.', { kind: 'office-feature', feature: 'branding' }, 'office', ['브랜딩 스튜디오', '브랜딩', '브랜드', '로고', '이름', 'brand', 'branding', 'logo']),
  tool('brand', 'homepage', '홈페이지 제작', '참고 사이트를 읽고 첫 화면 초안 둘을 짓습니다.', { kind: 'office-feature', feature: 'homepage' }, 'office', ['홈페이지 초안', '홈페이지', '사이트', '웹사이트', 'homepage', 'website', 'site', 'web']),
  tool('brand', 'auto-reply', '자동 답장 비서', '자주 오는 문의에 보낼 답장을 미리 써 둡니다.', { kind: 'office-feature', feature: 'auto-reply' }, 'office', ['메일 자동 답장', '자동 답장', '자동답장', '답장', '메일', '문의', 'mail', 'email', 'reply']),
  tool('pc', 'backup', '업무 폴더 백업', '바뀐 파일만 골라 드라이브와 클라우드에 둡니다.', { kind: 'room', key: 'backup' }, 'backup', ['백업', '폴더', '드라이브', '클라우드', 'backup', 'drive', 'cloud']),
  // 이름은 「PC 보안 진단」이다. 찾기 낱말에는 시작 앱을 그대로 둔다(GPT 검수 GC7)
  tool('pc', 'pc', 'PC 보안 진단', '시작 프로그램과 보안 상태를 살펴 판정 한 줄을 냅니다.', { kind: 'aside', key: 'pc' }, 'pc', ['보안', '진단', '시작앱', '시작프로그램', '시작앱진단', '내pc진단', 'pc진단', 'pc', 'security', 'startup']),
  tool('pc', 'harness-clean', '안 쓰는 코드 정리', '아무도 부르지 않는 파일과 묶음을 찾아 정리합니다.', { kind: 'office-feature', feature: 'harness-clean' }, 'office', ['코드', '정리', '안쓰는', 'code', 'clean', 'cleanup']),
  tool('pc', 'oss', '오픈소스', '내 프로젝트에 맞춘 오픈소스 대안과 구성을 훑습니다.', { kind: 'office-feature', feature: 'oss' }, 'office', ['오픈소스 점검', '오픈소스', '라이브러리', 'oss', 'opensource', 'open source']),
  tool('pc', 'export', '설정 내보내기', '지금 설정과 작업 지침을 파일 하나로 묶어 옮깁니다.', { kind: 'room', key: 'export' }, 'export', ['내보내기', '설정', '작업지침', '옮기기', 'export', 'settings']),
]);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = v => (typeof v === 'string' ? v.trim() : '');
/* 찾기 낱말을 견줄 꼴로: 소문자, 빈칸 없이 */
export const normalizeQuery = q => String(q ?? '').toLowerCase().replace(/\s+/g, '');
/* 화면 글 규칙: 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다. 들어온 이름(부서 이름 따위)에 섞여 와도 지운다 */
export const cleanText = s => String(s ?? '').replace(/Claude\s*Code/gi, 'AI').replace(/\s*[·—]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();

/* 사무실 장면에서 부서 목록. 부서 이름은 사람이 지은 이름이라 고치지 않는다.
   「Claude Code 운영」과 「AI 운영」이 같은 이름으로 뭉개지면 어느 부서에서 열지 고를 수 없다(GPT 검수 GB6) */
export function oneclickDepartments(office) {
  if (!isObj(office) || office.visible !== true) return [];
  const list = Array.isArray(office.departments) ? office.departments : [];
  return list.filter(d => isObj(d) && typeof d.id === 'string' && d.id).map(d => ({ id: d.id, name: text(d.name) || '이름 없는 부서' }));
}

/* 이 계정이 열 수 있는 도구인가 */
export function oneclickAllowed(need, can) {
  switch (need) {
    case 'member': return true;
    case 'office': return !!can.office;
    case 'idea': return !!can.idea;
    case 'backup': return !!can.backup;
    case 'pc': return !!can.pc;
    case 'export': return !!can.export;
    default: return false;
  }
}

/* 사업계획서 판(main의 solioBizplan.snapshot)에서 상태 한 줄.
   「심사 완료」는 본체(solio-bizplan.cjs)가 심사를 성공으로 닫는 기준과 같다: 문서를 읽었고(ok 또는 일부만 읽은 partial)
   심사위원 가운데 하나라도 점수를 냈을 때다. 읽기만 하고 심사위원이 모두 실패했으면(JUDGES_FAILED) 완료라 하지 않는다(GPT 검수 GB5) */
export const BIZPLAN_JUDGES_FAILED = '심사 결과를 내지 못했습니다';
export function bizplanStatus(bizplan) {
  if (!isObj(bizplan) || bizplan.ok === false) return '계획서를 놓으면 시작합니다';
  if (bizplan.busy) return '심사하는 중';
  const v = isObj(bizplan.view) ? bizplan.view : null;
  const read = ['ok', 'partial'].includes(v?.read?.status);
  const judges = Array.isArray(v?.scores?.judges) ? v.scores.judges.filter(isObj) : null;
  if (read && judges && judges.some(j => j.status === 'ok')) return '심사 완료';
  if (bizplan.notice?.code === 'JUDGES_FAILED' || (read && judges && judges.length > 0)) return BIZPLAN_JUDGES_FAILED;
  const left = bizplan.free?.left;
  if (Number.isInteger(left)) return left > 0 ? `무료 심사 ${left}번 남음` : '무료 심사를 다 썼습니다';
  return '계획서를 놓으면 시작합니다';
}
/* 업무 백업: 원클릭 판(backupRaw)의 지키는 폴더 수, 없으면 방 장면(backup)의 짧은 상태.
   폴더 수는 엔진이 정상으로 지키는 중(status.state === 'safe', 방의 짧은 상태도 「지키는 중」)일 때만 말한다.
   멈춤 · 꺼짐 · 확인 필요 · 옮겨 감이면 폴더가 있어도 그 상태를 먼저 말한다(GPT 검수 GB1, solio-backup-model.mjs roomScene) */
const BACKUP_STATE_WORD = Object.freeze({ paused: '멈춤', off: '꺼짐', attention: '확인 필요', moved: '옮겨 감', starting: '첫 백업 전', 'restore-only': '시작 전' });
export function backupStatus(backup, backupRaw) {
  const n = backupRaw?.status?.folders, state = backupRaw?.status?.state;
  const note = text(isObj(backup) ? backup.note : '');
  if (note === '업데이트 필요') return '업데이트 필요';
  const viewOk = !isObj(backupRaw) || backupRaw.view === undefined || backupRaw.view === 'status';
  const healthy = state === 'safe' && viewOk && (!note || note === '지키는 중');
  if (healthy && Number.isSafeInteger(n) && n > 0) return `폴더 ${n}개를 지키는 중`;
  if (note) return cleanText(note);
  if (typeof state === 'string' && BACKUP_STATE_WORD[state]) return BACKUP_STATE_WORD[state];
  if (typeof state === 'string' && state && state !== 'safe') return '확인 필요';
  return '정해 둔 폴더를 한 번에 챙깁니다';
}
function pcStatus(pc) {
  const verdict = isObj(pc) ? text(pc.verdict || pc.say) : '';
  return verdict ? cleanText(verdict) : '누르면 바로 살펴봅니다';
}

/* 허브의 묶음을 찾기 낱말로 거른다. 묶음 안이 비면 그 묶음을 숨긴다 */
export function filterOneclickHub(hub, query = '') {
  if (!isObj(hub) || !Array.isArray(hub.groups)) return hub;
  const q = normalizeQuery(query);
  if (!q) return { ...hub, query: '', empty: hub.count === 0 };
  const groups = hub.groups.map(g => ({ ...g, items: g.items.filter(it => toolScore(it, q) > 0).sort((a, b) => toolScore(b, q) - toolScore(a, q)) })).filter(g => g.items.length > 0);
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  return { ...hub, groups, count, query: String(query), empty: count === 0 };
}

/* 원클릭 허브의 장면.
   programs: 이 계정의 솔리오 방 줄(orb-face programsFor). office: 사무실 장면({ visible, departments, tasking, idea }).
   backup · backupRaw: 업무 백업 방 장면과 원클릭 판. bizplan: 사업계획서 판. pc: 내 PC 진단의 짧은 판정(있으면). pcOn: 진단 다리가 있다.
   exportable: 설정 내보내기 창을 열 수 있다. selectedDeptId: 사람이 고른 부서. query: 찾기 낱말. next: 오늘 1순위 일감의 한 줄 */
export function buildOneclickHub({ programs = [], office = null, backup = null, backupRaw = null, bizplan = null, pc = null, pcOn = false, exportable = false, selectedDeptId = null, query = '', next = '' } = {}) {
  const progs = Array.isArray(programs) ? programs : [];
  const officeOn = isObj(office) && office.visible === true && office.tasking !== false;
  const departments = officeOn ? oneclickDepartments(office) : [];
  const active = departments.find(d => d.id === selectedDeptId) || departments[0] || null;
  const can = {
    office: officeOn,
    idea: officeOn && office.idea === true,
    backup: progs.some(p => p?.key === 'backup') || (isObj(backup) && backup.visible === true),
    pc: !!pcOn,
    export: !!exportable,
  };
  const statusOf = t => {
    if (t.key === 'bizplan') return bizplanStatus(bizplan);
    if (t.key === 'backup') return backupStatus(backup, backupRaw);
    if (t.key === 'pc') return pcStatus(pc);
    if (t.key === 'export') return '파일 하나로 묶어 둡니다';
    // 부서가 골라져 있으면 부서 기능의 상태 줄은 비운다. 카드 머리의 「대상 부서」가 이미 말하고, 같은 줄이 여덟 번 서지 않게 한다(카본 맹검 V2-c)
    if (t.run.kind === 'office-feature' || t.run.kind === 'office-idea') return active ? '' : ONECLICK_NEED_DEPT;
    return '';
  };
  const runOf = t => (t.run.kind === 'office-feature' || t.run.kind === 'office-idea') ? { ...t.run, deptId: active ? active.id : null } : { ...t.run };
  const groups = ONECLICK_GROUPS.map(g => ({
    key: g.key, label: g.label,
    items: ONECLICK_TOOLS.filter(t => t.group === g.key && oneclickAllowed(t.need, can))
      .map(t => { const dept = t.run.kind === 'office-feature' || t.run.kind === 'office-idea'; return { key: t.key, name: t.name, desc: t.desc, status: cleanText(statusOf(t)), run: runOf(t), keywords: [...t.keywords], needsDept: dept && !active, ...(dept && active ? { deptName: active.name } : {}) }; }),
  })).filter(g => g.items.length > 0);
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const hub = {
    visible: true,
    title: ONECLICK_TITLE,
    lead: count ? `${count}가지를 한 곳에 모았습니다` : '',
    departments,
    activeDeptId: active ? active.id : null,
    activeDeptName: active ? active.name : '',
    // 부서 기능이 보이는데 부서가 없으면 「부서 만들기」 단추가 선다
    deptNeeded: officeOn && departments.length === 0,
    officeOn,
    groups,
    count,
    total: count,
    next: cleanText(text(next)),
    query: '',
    empty: count === 0,
  };
  return query ? filterOneclickHub(hub, query) : hub;
}

/* 낱말 점수. 0이면 맞지 않는다 */
function toolScore(item, q) {
  if (!q) return 1;
  const name = normalizeQuery(item.name || item.label), desc = normalizeQuery(item.desc || item.hint || '');
  const keys = (item.keywords || []).map(normalizeQuery).filter(Boolean);
  if (name === q) return 120;
  if (name.startsWith(q)) return 100;
  if (keys.some(k => k === q)) return 90;
  if (name.includes(q)) return 80;
  if (keys.some(k => k.startsWith(q))) return 70;
  if (keys.some(k => k.includes(q) || (k.length >= 2 && q.includes(k)))) return 50;
  if (desc.includes(q)) return 20;
  return 0;
}

/* 전역 명령 팔레트(Ctrl+K)의 장면(2026-12-15 한 목록 판 1, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4-4절).
   구역은 「자리」(머리의 탭 셋), 「가게 일」(가게 업무와 새 견적, 장부), 「내 가게」(그 안의 방), 「안쪽 방」(이 계정에 열린 방), 「사무실」(사무실 발치의 줄), 「봇」(사무실의 봇 여섯), 「화면과 계정」(테마)이다.
   낱말 없이 열면 날마다 여는 줄(quick)만 한 화면에 서고 나머지는 「모두 보기」로 편다(every, 2026-12-23). 서른 줄이 한꺼번에 서면 자주 여는 것이 묻힌다.
   자리와 방, 발치 줄의 이름은 solio-places.mjs 한 곳에서 온다. 옛 낱말(점검실, 일감, 커스텀, 디자인실, 내 AI 세팅, 사업계획서, 더 보기)로 찾아도 새 자리가 나온다.
   「사무실」은 2026-12-17부터 사무실 자리의 이름이다(옛 사무실 원클릭은 오늘에 있다). officeBots: 회원이면 봇 여섯이 찾힌다.
   devCaps: 개발판에서만 본체가 넘기는 봇 기능 목록. 낱말을 친 때만 「기능」 구역에 이름을 세우고, 자리와 방보다 뒤에 둔다(사무실 설계 7절).
   hub: 화면이 끼워 넣은 Solio Pick(pick)과 붙은 제품(products) 묶음만 「도구」로 읽는다.
   checkupSubnav · officeSubnav: 조정기가 지은 두 갈래의 하위 방 목록({ items }). 현황은 세 칸의 이름으로 찾힌다.
   revenueOn, estimateOn: 방이 아니라 그 자리에서 여는 창 둘(매출 관리, 견적 비서). 이름으로 치거나 모두 볼 때 선다.
   place: 지금 자리({ place, room }). 「지금 여기」 표시에 쓴다. subsOn: 하위 방 판이 아직 없어도 「구독과 정산」으로 가는 길을 둔다(GPT 검수 GA4) */
const PALETTE_INNER = Object.freeze(['pc', 'backup', 'subs', 'workflows', 'health', 'visits', 'rsi', 'office', 'chief']);
const PALETTE_PLACE_WORDS = Object.freeze({
  oneclick: ['오늘', '첫화면', '홈', '점검', '지금점검', '한번에점검', '원클릭', '점검실', '점검실원클릭', '사무실원클릭', '커스텀', '커스텀목록', '일감', '일감확인', '할일', '처리', '견적', '문의', 'todo', 'today', 'home', 'oneclick'],
  setup: ['내가게', '가게', '내ai세팅', 'ai세팅', '세팅', '디자인실', '디자인스튜디오', '브랜드팩', '브랜드', 'setup', 'design', 'shop'],
  more: ['사무실', '봇', '봇여섯', '업무강도', '더보기', '메뉴', '전체메뉴', 'office', 'bots', 'more', 'menu'],
});
const PALETTE_PLACE_HINT = Object.freeze({ oneclick: '직접 하실 일과 점검', setup: '가게 일과 내 가게 정보', more: '봇 여섯과 업무 강도, 알림과 설정' });
const SHOP_JOBS = '가게 일', OFTEN = '자주 여는 것';
const PALETTE_PLACE_NAV = Object.freeze({ oneclick: 'oneclick', setup: 'design', more: 'more' });
const PALETTE_MORE_WORDS = Object.freeze({
  shortform: ['가게숏폼', '숏폼', '영상', '릴스', '쇼츠', '홍보', 'shortform'],
  work: ['가게업무', '사업점검', '업무', '주문', '거래', '잔금', '입금', '납품', '배송', '픽업', '예약', '증빙', '재고', '원가', '반복업무', '주문자료', '정산자료', '업무폴더', '일하는순서', '취소', '환불', '재료', '발주', 'ops', 'work', 'order'],
  quote: ['새견적', '견적', '견적서', '견적만들기', '새주문', '주문적기', '문의', '받은문의', '카톡', '문자', '답장', '답변', '회신', 'quote', 'estimate'],
  prices: ['가격표', '단가', '단가표', '메뉴판', '가격', 'price'],
  hours: ['영업시간', '운영시간', '여는시간', '닫는시간', '휴무', '휴무일', '쉬는날', '쉬는요일', '준비시간', 'hours'],
  people: ['손님', '고객', '단골', 'customer'],
  revenue: ['매출관리', '매출', '미수', '미수금', '받을돈', '지출', '월매출', '고정비', 'revenue', 'sales'],
  estimate: ['견적비서', '메일', '메일문의', '문의메일', '지메일', '답장', '답변', '회신', '메일답장', 'gmail', 'mail'],
  ledger: ['장부', '거래내역', '매출', '지출', '손익', '부가세', '세금', '홈택스', '간편장부', '세무', '회계', 'ledger', 'tax', 'vat'],
  inbox: ['알림', '알림함', '소식', '새소식', 'inbox', 'notification'],
  books: ['synk서재', '서재', '책', '매뉴얼', 'books'],
  community: ['커뮤니티', '질문', '사장님', 'community'],
  calm: ['calm', '캄', '명상', '호흡', '휴식', '쉼', '수면', '머리식히기'],
  settings: ['설정', '환경설정', '알림설정', '업데이트', '점검시각', '테마설정', 'settings', 'preferences', 'config'],
  account: ['내계정', '계정', '프로필', '로그인', 'account', 'profile'],
});
export function buildCommandPalette({ query = '', hub = null, checkupSubnav = null, officeSubnav = null, place = null, theme = 'light', communityOn = false, subsOn = false,
  motifable = false, exportable = false, shortformOn = false, workOn = false, every = false, calmOn = false, booksOn = false, ledgerOn = false, revenueOn = false, estimateOn = false, accountOn = true, inboxCount = 0, officeBots = false, devCaps = null } = {}) {
  const items = [];
  const add = (it, order) => items.push({ ...it, label: cleanText(it.label), hint: cleanText(it.hint || ''), order });
  let order = 0;
  const here = (p, room = null) => !!place && place.place === p && (place.room || null) === room;
  // 자리: 머리의 탭 셋. 가게 업무가 있는 PC에서는 견적과 문의를 오늘이 아니라 그 방이 받는다
  const shopRooms = [...SETUP_ROOMS, ...(motifable ? ['motif'] : []), ...(exportable ? ['export'] : [])];
  for (const { key, label } of PLACES) add({ id: 'place:' + key, section: '자리', label, hint: here(key) ? '지금 여기' : PALETTE_PLACE_HINT[key],
    run: { kind: 'nav', target: PALETTE_PLACE_NAV[key] }, keywords: workOn && key === 'oneclick' ? PALETTE_PLACE_WORDS[key].filter(w => w !== '견적' && w !== '문의') : PALETTE_PLACE_WORDS[key], quick: '자리' }, order++);
  // 날마다 하는 가게 일이 방 이름들보다 앞이다. 「새 견적」, 「가격표」, 「손님」은 가게 업무의 그 자리를 바로 연다
  if (workOn) {
    add({ id: 'sub:work', section: SHOP_JOBS, label: ROOM_LABEL[WORK], hint: place?.room === WORK ? '지금 여기' : '주문과 견적, 돈, 자주 하는 일', run: { kind: 'room', key: WORK }, keywords: PALETTE_MORE_WORDS.work, quick: SHOP_JOBS }, order++);
    add({ id: 'work:new', section: SHOP_JOBS, label: '새 견적', hint: '받은 문의로 답장과 견적 만들기', run: { kind: 'work', target: { tab: 'orders', id: 'new' } }, keywords: PALETTE_MORE_WORDS.quote, quick: SHOP_JOBS }, order++);
    if (normalizeQuery(query)) for (const [id, label] of [['prices', '가격표'], ['hours', '영업시간'], ['people', '손님']]) add({ id: 'work:' + id, section: SHOP_JOBS, label, hint: ROOM_LABEL[WORK], run: { kind: 'work', target: { tab: 'data', id } }, keywords: PALETTE_MORE_WORDS[id] }, order++);
  }
  if (ledgerOn) add({ id: 'sub:ledger', section: SHOP_JOBS, label: ROOM_LABEL[LEDGER], hint: place?.room === LEDGER ? '지금 여기' : '거래와 손익, 부가세', run: { kind: 'room', key: LEDGER }, keywords: PALETTE_MORE_WORDS.ledger, quick: SHOP_JOBS }, order++);
  if (revenueOn) add({ id: 'revenue', section: SHOP_JOBS, label: '매출 관리', hint: '이번 달 매출과 받을 돈, 지출', run: { kind: 'revenue' }, keywords: PALETTE_MORE_WORDS.revenue }, order++);
  if (estimateOn) add({ id: 'estimate', section: SHOP_JOBS, label: '메일로 온 문의', hint: '견적 비서가 답장 초안을 만듭니다', run: { kind: 'estimate' }, keywords: PALETTE_MORE_WORDS.estimate }, order++);
  for (const key of shopRooms) add({ id: 'sub:' + key, section: PLACE_LABEL.setup, label: SETUP_LABEL[key], hint: here('setup', key) ? '지금 여기' : '', run: { kind: 'room', key }, keywords: SUBNAV_KEYWORDS[key] || [] }, order++);
  // 안쪽 방: 두 갈래의 하위 방 가운데 이 계정에 열린 것만. 현황은 세 칸으로 풀어 세운다
  const inner = [];
  for (const nav of [checkupSubnav, officeSubnav]) {
    for (const i of Array.isArray(nav?.items) ? nav.items : []) {
      const keys = i.key === STATUS_ROOM ? (Array.isArray(i.cells) ? i.cells : []) : [i.key];
      for (const key of keys) if (PALETTE_INNER.includes(key) && !inner.includes(key)) inner.push(key);
    }
  }
  if (subsOn && !inner.includes('subs')) inner.push('subs');
  inner.sort((a, b) => PALETTE_INNER.indexOf(a) - PALETTE_INNER.indexOf(b));
  for (const key of inner) add({ id: 'sub:' + key, section: '안쪽 방', label: SUBNAV_LABEL[key], hint: place?.room === key && place.place !== 'setup' ? '지금 여기' : key === 'subs' ? 'AI 구독의 남은 양과 결제 영수증' : '', run: subnavRun(key), keywords: SUBNAV_KEYWORDS[key] || [], quick: key === 'subs' ? OFTEN : '' }, order++);
  // 도구: 화면이 끼워 넣은 Solio Pick과 붙은 제품만
  for (const g of Array.isArray(hub?.groups) ? hub.groups : []) {
    if (g?.key !== 'pick' && g?.key !== 'products') continue;
    for (const it of Array.isArray(g.items) ? g.items : []) add({ id: 'tool:' + it.key, section: '도구', label: it.name, hint: it.status || it.desc, desc: it.desc, run: { ...it.run }, keywords: it.keywords }, order++);
  }
  // 더 보기: 더 보기 자리의 줄과 같은 이름, 같은 설명이다. AI 직원은 안쪽 방에 이미 있다
  for (const m of moreItems({ shortform: shortformOn, books: booksOn, community: communityOn, calm: calmOn, account: accountOn !== false, inboxCount })) {
    const run = m.key === 'settings' || m.key === 'account' ? { kind: 'aside', key: m.key } : m.key === 'calm' ? { kind: 'calm' } : { kind: 'more', key: m.key };
    add({ id: m.key === 'settings' || m.key === 'account' || m.key === 'calm' ? m.key : 'more:' + m.key, section: PLACE_LABEL.more, label: m.label, hint: place?.room === m.key ? '지금 여기' : m.line, run, keywords: PALETTE_MORE_WORDS[m.key], quick: m.key === 'inbox' || m.key === 'settings' ? OFTEN : '' }, order++);
  }
  // 봇: 사무실의 봇 여섯. 출시판에서도 이름과 넓은 한 줄로 찾힌다. 기능 이름은 개발판에서만, 낱말을 친 때만 선다
  if (officeBots) {
    for (const b of BOT_ORDER) add({ id: 'bot:' + b, section: '봇', label: fullName(b), hint: BOTS[b].pub, run: { kind: 'office-bot', bot: b }, keywords: [BOTS[b].name, PAL[b].nick, b], low: true }, order++);
    const dev = devCaps && typeof devCaps === 'object' && devCaps.bots && typeof devCaps.bots === 'object' ? devCaps.bots : null;
    if (dev && normalizeQuery(query)) {
      for (const b of BOT_ORDER) {
        const caps = Array.isArray(dev[b]?.caps) ? dev[b].caps : [];
        caps.forEach((c, i) => { if (c && typeof c.name === 'string' && c.name.trim()) add({ id: `cap:${b}:${i}`, section: '기능', label: c.name, hint: fullName(b), run: { kind: 'office-bot', bot: b }, keywords: [], low: true }, order++); });
      }
    }
  }
  // 화면과 계정
  add({ id: 'theme', section: '화면과 계정', label: '화면 테마 바꾸기 (라이트/다크)', hint: theme === 'dark' ? '라이트로 바꿉니다' : '다크로 바꿉니다', run: { kind: 'theme-toggle' }, keywords: ['테마', '다크', '라이트', '어둡게', '밝게', 'theme', 'dark', 'light'] }, order++);
  const q = normalizeQuery(query);
  const bare = ({ order: _o, low: _l, quick: _q, ...rest }) => rest;
  if (!q) {
    // 자주 여는 줄이 먼저다. 모두 펴도 그 차례는 그대로라, 보던 줄 바로 아래로 나머지가 이어진다
    const quick = items.filter(it => it.quick), rest = items.filter(it => !it.quick);
    const list = [...quick.map(it => ({ ...bare(it), section: it.quick })), ...(every ? rest.map(bare) : [])];
    if (!every && rest.length) list.push({ id: 'every', section: '', label: '모두 보기', hint: `방과 봇, 설정 ${rest.length}가지`, run: { kind: 'every' }, keywords: [] });
    return { query: String(query ?? ''), items: list, empty: false, emptyText: ONECLICK_EMPTY };
  }
  // 봇과 기능 이름은 같은 낱말의 자리와 방보다 뒤에 선다(「점검」은 오늘이 먼저다). 봇 이름이나 친구 이름으로 찾으면 그 봇이 먼저다
  // 반으로 낮춘 점수에 1을 더해, 같은 약한 낱말로 맞을 때는 봇이 앞선다(「점검 봇」은 점검 봇이 먼저다). 낱말이 없으면 모두 같은 점수라 넣은 차례대로 선다
  const scored = items.map(it => { const s = toolScore(it, q); return { it, s: it.low && q && s > 0 ? s / 2 + 1 : s }; }).filter(x => x.s > 0);
  scored.sort((a, b) => b.s - a.s || a.it.order - b.it.order);
  const list = scored.map(({ it }) => bare(it));
  return { query: String(query ?? ''), items: list, empty: list.length === 0, emptyText: ONECLICK_EMPTY };
}

/* ── 원클릭 콕핏(2026-12-06 유호님 최종 지시, 시안 A 2열 콕핏) ──
   왼쪽은 원형 계기판과 단 하나의 주 실행 단추, 오른쪽은 함께 점검하는 다섯 영역(01 PC, 02 백업, 03 구독과 정산, 04 AI 도구, 05 최신 유지)이다.
   이 함수는 DOM 없이 지금 판(PC 진단 · PC 사양 · 백업 · 구독 · 업데이트)과 한 번에 점검(sweep)의 상태로 장면 하나를 짓는다.
   읽지 못한 판은 「점검 전」으로 두고 양호로 세지 않는다. 화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */
import { SOLIO_SEAT, PLACES, PLACE_LABEL, SETUP_ROOMS, SETUP_LABEL, ROOM_LABEL, LEDGER, WORK, moreItems } from './solio-places.mjs';
import { BOT_ORDER, BOTS, PAL, fullName } from './solio-office-model.mjs';
import { startupGroup } from './pc-audit-model.mjs';
import { ORDER as SUB_ORDER, DAY_MS, accountState, balance, apiCredits, flowCredits, costOf, nextMonthlyBill, serviceGroups as groupServices, poolRunout, readAhead } from './subscriptions-model.mjs';
import { SOLIO_TODAY_NAMES, josa } from './solio-today.mjs';
import { wfWarnings } from './solio-workflow-map-model.mjs';
import { contestItems } from './office-contests-model.mjs';
import { replyPending } from './office-auto-reply-model.mjs';
import { bizplanTodoItems } from './office-bizplan-model.mjs';

/* 점검실 원클릭의 다섯 영역(설계 2.1절). 줄은 늘 다섯이다 */
export const SWEEP_STEPS = Object.freeze(['pc', 'backup', 'ai', 'runtime', 'update']);
export const COCKPIT_TITLE = Object.freeze({ pc: '내 PC 보안과 공간 정리', backup: '업무 파일 자동 백업', ai: 'AI 구독, 비용과 정산', runtime: 'AI 도구와 협업 흐름', update: '앱과 설정 최신 유지' });
export const SWEEP_STAGE = Object.freeze({ idle: '점검 전', pc: '01 PC 점검', backup: '02 파일 백업', ai: '03 구독 확인', runtime: '04 도구 확인', update: '05 최신 확인', done: '모두 최신', doneWarn: '점검 완료' });
const SWEEP_DOING = Object.freeze({
  pc: '보안 설정과 시작 앱, 비밀키 파일과 저장 공간을 살피고 있습니다',
  backup: '업무 파일 백업을 확인하고 있습니다',
  ai: '연결한 AI 구독의 남은 한도와 결제를 다시 읽고 있습니다',
  runtime: 'AI 도구의 설치와 로그인, 협업 흐름을 확인하고 있습니다',
  update: 'PC 앱과 자동 백업의 새 판을 확인하고 있습니다',
});
// 주 단추가 실제로 하는 일만 약속한다. PC 앱 새 판은 확인만 하고 내려받거나 설치하지 않는다(GPT 검수 GB8 · GC1).
// 안내는 이 PC에서 누르면 실제로 도는 일에 맞춘다: 비우기가 켜졌는지, 백업을 부탁할 수 있는지, 백업이 열렸는지(GPT 2차 검수 GC1)
export const COCKPIT_LEADS = Object.freeze({
  free: 'PC 점검, 공간 정리와 파일 백업, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.',
  backup: 'PC 점검, 파일 백업, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.',
  status: 'PC 점검, 백업 상태, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.',
  plain: 'PC 점검, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.',
});
// 완료 뒤 다시 눌러도 같은 일(비우기 · 백업 부탁)이 다시 돌므로 「다시」 문구도 그 일을 말한다(GPT 2차 검수 GB1)
export const COCKPIT_CTA = Object.freeze({
  free: '한 번에 비우고 백업', freeAgain: '다시 비우고 백업',
  backup: '한 번에 점검하고 백업', backupAgain: '다시 점검하고 백업',
  plain: '한 번에 점검하기', again: '다시 점검하기', busy: '점검하는 중',
});
/* 공간 보고서의 유효 기간. 본체의 비우기 요청(solio-oneclick.cjs readFreePick)과 같다 */
export const SPACE_REPORT_MAX_AGE = 24 * 3600000;
const SPACE_REPORT_SKEW = 5 * 60000;
/* 구독 한도가 적다고 보는 남은 %. 구독 모델(subscriptions-model.mjs gaugeLevel low)과 같다(GPT 2차 검수 GB10) */
export const SUB_LOW_LEFT = 10;
const DEPLETE_SOON_MS = 48 * 3600000;
/* 2판 비우기가 실제로 비우는 묶음(solio-backup-model.mjs FREE2_GROUPS, solio-oneclick.cjs FREE_KINDS). 캐시 · 프로젝트 임시 폴더는 가 등급이어도 비우지 않는다(GPT 2차 검수 GB5) */
export const FREE2_GROUPS = Object.freeze(['temp', 'temp-profile', 'build']);
/* 비우기 요청 한 번에 담는 후보 수의 상한. 본체(solio-oneclick.cjs FREE_ITEMS_MAX)가 앞의 100곳만 보낸다(GPT 3차 검수 GB3) */
export const FREE_ITEMS_MAX = 100;
/* 비우기 요청의 거절 가운데 실패가 아닌 답(solio-backup-model.mjs FREE_ANSWER의 낱말) */
/* 지난 누름의 답을 맨 위에 두는 시간(solio-backup-model.mjs ONECLICK_FRESH와 같다) */
const ONECLICK_FRESH_MS = 30 * 60000;
const FREE_FINE = Object.freeze(['old-report', 'no-report', 'expired', 'not-available', 'not-set-up', 'restore-only', 'moved']);
const GBYTE = 1024 ** 3;
const num0 = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const gbWords = bytes => { const g = bytes / GBYTE; return g >= 100 ? `${Math.round(g)}GB` : `${g.toFixed(1)}GB`; };
/* 지난 때를 짧게: 방금, 12분 전, 3시간 전, 2일 전 */
export function agoWords(at, now = Date.now()) {
  const t = typeof at === 'number' ? at : Date.parse(at || '');
  if (!Number.isFinite(t) || t <= 0) return '';
  const d = Math.max(0, now - t);
  if (d < 60000) return '방금';
  if (d < 3600e3) return `${Math.floor(d / 60000)}분 전`;
  if (d < 86400e3) return `${Math.floor(d / 3600e3)}시간 전`;
  return `${Math.floor(d / 86400e3)}일 전`;
}
/* 판 번호 견주기(1.2.10 > 1.2.9). 숫자가 아닌 꼬리는 무시한다 */
export function cmpVer(a, b) {
  const pa = String(a || '').split(/[.+-]/).map(n => parseInt(n, 10) || 0), pb = String(b || '').split(/[.+-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}
const verText = v => (typeof v === 'string' && /^[0-9][0-9A-Za-z.+-]{0,47}$/.test(v) ? v : '');

/* C 드라이브(없으면 가장 빠듯한 첫 드라이브): 백업 엔진의 공간 보고서, PC 앱이 잰 값, PC 사양 판 차례로 본다 */
export function cockpitDrive({ backupRaw = null, pcProfile = null, now = Date.now() } = {}) {
  const sp = isObj(backupRaw?.space) ? backupRaw.space : null;
  const valid = list => list.filter(d => isObj(d) && num0(d.size) > 0 && num0(d.free) !== null);
  const pcList = Array.isArray(pcProfile?.profile?.drives?.shown) ? pcProfile.profile.drives.shown : [];
  const lists = [Array.isArray(sp?.drives) ? sp.drives : sp?.drive ? [sp.drive] : [], Array.isArray(sp?.pc?.drives) ? sp.pc.drives : [], pcList];
  // 공간 보고서가 하루를 넘었거나 PC 사양이 그 뒤에 쟀으면 방금 잰 PC 사양을 먼저 쓴다(GPT 4차 검수 GB1)
  const spTime = Date.parse(typeof sp?.createdAt === 'string' ? sp.createdAt : '');
  const pcTime = Date.parse(pcProfile?.profile?.readAt || pcProfile?.profile?.measuredAt || pcProfile?.measuredAt || '');
  const pcFirst = valid(pcList).length > 0 && Number.isFinite(spTime) && (now - spTime > 24 * 3600000 || (Number.isFinite(pcTime) && pcTime > spTime));
  if (pcFirst) lists.unshift(lists.pop());
  // count: 두 판 어디에서든 본 드라이브 문자 수. 정리 후보는 PC 전체 합계라 드라이브가 둘 이상이면 이 드라이브 눈금에 더하지 않는다(GPT 2차 검수 GB5, 4차 검수 GB2)
  const letters = new Set(lists.flatMap(list => valid(list).map(x => String(x.letter || 'C').toUpperCase().slice(0, 1))));
  for (const list of lists) {
    const ok = valid(list);
    const d = ok.find(x => String(x.letter || '').toUpperCase() === 'C') || ok[0];
    if (d) return { letter: String(d.letter || 'C').toUpperCase().slice(0, 1), size: d.size, free: Math.max(0, Math.min(d.size, d.free)), count: letters.size };
  }
  return null;
}
/* 엔진이 다시 만들 수 있다고 본 것(grade auto) 가운데 2판 비우기가 실제로 비우는 묶음(FREE2_GROUPS)의 합과 후보 수. 없으면 0.
   캐시처럼 2판이 비우지 않는 묶음은 세지 않는다(GPT 2차 검수 GB5). 묶음 이름이 없는 항목은 비우는 묶음인지 알 수 없어 세지 않는다(GPT 3차 검수 GD4).
   보고서가 24시간을 넘었거나 만든 때를 모르면 본체가 비우기 요청을 만들지 않으므로 0이다(GPT 검수 GB7, solio-oneclick.cjs readFreePick).
   count는 후보 수의 합이다. 묶음에 수가 없으면 null이고, 100곳을 넘으면 본체가 앞의 100곳만 비운다(capped, GPT 3차 검수 GB3) */
export function cockpitReclaimInfo(backupRaw, now = Date.now()) {
  const none = { bytes: 0, count: 0, capped: false };
  const made = Date.parse(typeof backupRaw?.space?.createdAt === 'string' ? backupRaw.space.createdAt : '');
  if (!Number.isFinite(made) || now - made > SPACE_REPORT_MAX_AGE || made - now > SPACE_REPORT_SKEW) return none;
  const groups = (Array.isArray(backupRaw?.space?.groups) ? backupRaw.space.groups : [])
    .filter(g => isObj(g) && g.grade === 'auto' && num0(g.bytes) > 0 && typeof g.group === 'string' && FREE2_GROUPS.includes(g.group));
  if (!groups.length) return none;
  const bytes = groups.reduce((t, g) => t + g.bytes, 0);
  const count = groups.every(g => Number.isSafeInteger(g.count) && g.count >= 0) ? groups.reduce((t, g) => t + g.count, 0) : null;
  return { bytes, count, capped: count !== null && count > FREE_ITEMS_MAX };
}
export function cockpitReclaim(backupRaw, now = Date.now()) { return cockpitReclaimInfo(backupRaw, now).bytes; }
/* PC 진단 판(pcAudit.snapshot)의 셈: 확인할 보안 항목, 주의 시작 앱, 무거운 시작 앱, 확인하지 못한 것.
   확인하지 못한 것은 상세 진단(pc-audit-model.mjs auditScene)과 같은 기준이다: 권한 부족 따위로 읽지 못한 보안 항목,
   읽지 못한 시작 앱 출처, 상태를 모르는 시작 앱(GPT 검수 GB1) */
export function cockpitAudit(pcAudit) {
  if (!isObj(pcAudit) || pcAudit.ok === false) return null;
  const sec = isObj(pcAudit.security) ? pcAudit.security : null, st = isObj(pcAudit.startup) ? pcAudit.startup : null;
  if (!sec && !st) return null;
  const checks = Array.isArray(sec?.checks) ? sec.checks.filter(isObj) : [];
  const items = Array.isArray(st?.items) ? st.items.filter(isObj) : [];
  const groups = items.map(i => { try { return startupGroup(i); } catch { return 'normal'; } });
  const secBlind = checks.filter(c => c.status !== 'ok' && c.status !== 'risk' && c.status !== 'warn').length;
  const stBlind = (Array.isArray(st?.sources) ? st.sources.filter(isObj) : []).filter(x => x.status !== 'ok').length + items.filter(i => i.status === 'unknown').length;
  return {
    // complete: 보안과 시작 앱 두 영역이 모두 왔다. 전체 진단 도중의 판은 한쪽이 null일 수 있다(GPT 2차 검수 GB7)
    security: !!sec, startup: !!st, complete: !!sec && !!st,
    bad: checks.filter(c => c.status === 'risk' || c.status === 'warn').length,
    caution: groups.filter(g => g === 'caution').length,
    heavy: groups.filter(g => g === 'heavy').length,
    secBlind, stBlind, blind: secBlind + stBlind,
  };
}
/* 구독 판에서 서비스마다 하나. 연결한 서비스를 모두 낸다(넷째 · 다섯째 서비스도 판정에 든다, GPT 2차 검수 GB3). 막대는 장면에서 셋만 고른다.
   이름은 SOLIO_TODAY_NAMES다(GPT는 Codex, GPT 검수 GC5).
   막대는 지금 쓸 수 있는 계정 가운데 가장 넉넉한 것을 보인다. 다른 기기에 로그인한 계정(away), 본체가 쓸 수 없다고 한 계정,
   초기화가 지나 어림만 남은 값(projected · guess)은 고르지 않는다(GPT 검수 GB4).
   쓸 수 있는 계정 가운데 하나라도 한도가 적으면 low와 그 남은 %(lowPct)를 남긴다(GPT 검수 GC4).
   크레딧 구독은 구독 모델의 잔액 부족(state low)을 따르고 남은 크레딧(credits)을 남긴다(GPT 검수 GB5).
   loginIds와 errorIds: 다시 로그인할 계정과 읽지 못한 계정의 구독 줄 열쇠(r.id). 03 줄의 조건 표(why)가 계정마다 한 칸씩 세운다 */
export function cockpitSubs(snapshot, now = Date.now()) {
  const rows = Array.isArray(snapshot?.rows) ? snapshot.rows.filter(isObj) : [];
  const checkAt = num0(snapshot?.check?.at);
  const out = [];
  // 사용 속도 이력(usage)이 있으면 구독과 정산 방과 같은 예측(poolRunout)으로 48시간 안에 바닥나는 서비스를 가린다(F4). 이력이 없으면 남은 %만 본다
  const depleting = new Set();
  if (snapshot?.usage) {
    let groups = [];
    try { groups = groupServices(rows, now, checkAt); } catch { groups = []; }
    for (const g of groups) {
      if (!g?.service) continue;
      let runout = null;
      try { runout = poolRunout(snapshot, g, now); } catch { runout = null; }
      if (runout && !runout.beyond && runout.at > now && runout.at - now <= DEPLETE_SOON_MS) depleting.add(g.service);
    }
  }
  for (const svc of SUB_ORDER) {
    const mine = rows.filter(r => r.service === svc);
    if (!mine.length) continue;
    let best = null, lowPct = null, relogin = false, error = false, credit = false, credits = null, lowCredit = false, pctAccounts = 0;
    const loginIds = [], errorIds = [];
    for (const r of mine) {
      let a = null;
      try { a = accountState(r, now, checkAt); } catch { a = null; }
      if (!a) continue;
      if (a.state === 'login') { relogin = true; loginIds.push(String(r.id)); }
      if (a.state === 'error') { error = true; errorIds.push(String(r.id)); }
      if ((typeof r.state === 'string' && r.state && r.state !== 'ok') || a.away || a.state === 'login' || a.state === 'error') continue;
      if (r.kind === 'credit') {
        if (a.state !== 'low' && a.state !== 'ok') continue;
        let b = null;
        try { b = balance(r); } catch { b = null; }
        const value = b && Number.isFinite(b.value) ? Math.max(0, b.value) : 0;
        credit = true;
        if (a.state === 'low') {
          if (!lowCredit || value < credits) credits = value;
          lowCredit = true;
        } else if (!lowCredit && (credits === null || value < credits)) credits = value;
        continue;
      }
      const left = num0(a.left);
      if (left === null || a.projected || a.g?.[a.focus]?.guess) continue;
      const v = Math.max(0, Math.min(100, left));
      pctAccounts += 1;
      if (best === null || v > best) best = v;
      if (v <= SUB_LOW_LEFT && (lowPct === null || v < lowPct)) lowPct = v;
    }
    const usable = best !== null || credit;
    // 쓸 수 있는 계정이 모두 0%면 다시 로그인할 계정이 남은 길이다. 그 안내를 숨기지 않는다(GPT 3차 검수 GB6)
    const spent = best !== null && best <= 0 && !credit;
    // 계정이 둘 이상이고 그 가운데 한도가 적은 계정이 있으면 막대와 대표 수치를 그 계정의 %로 맞추고 「계정 N개 중 최저」라고 밝힌다(GPT 3차 검수 GB7 · GD3)
    const multiLow = lowPct !== null && pctAccounts > 1 && best !== null && lowPct < best;
    out.push({ key: svc, name: SOLIO_TODAY_NAMES[svc] || svc, pct: best, relogin: relogin && (!usable || spent), error: error && !usable,
      low: lowPct !== null || lowCredit, lowPct, credit: credit && best === null, credits: credit ? credits : null, lowCredit,
      barPct: lowPct !== null ? lowPct : best, accounts: pctAccounts, multiLow, loginIds, errorIds, ...(depleting.has(svc) ? { depleting: true } : {}) });
  }
  return out;
}
/* 서비스 하나를 말로: 막대가 낭독기에서 숨으므로 03 줄의 이름에 모두 싣는다(GPT 검수 GB10) */
function subWords(s) {
  if (s.relogin) return s.pct !== null ? `${s.name} ${Math.round(s.pct)}%, 다른 계정 다시 로그인 필요` : `${s.name} 다시 로그인 필요`;
  if (s.credit) return s.lowCredit ? `${s.name} 크레딧 ${Math.round(s.credits ?? 0)} 남음, 부족` : `${s.name} 크레딧 ${Math.round(s.credits ?? 0)} 남음`;
  if (s.pct === null) return s.error ? `${s.name} 확인 필요` : `${s.name} 확인 전`;
  if (s.multiLow) return `${s.name} ${Math.round(s.lowPct)}%, 계정 ${s.accounts}개 중 최저, 가장 넉넉한 계정 ${Math.round(s.pct)}%`;
  return `${s.name} ${Math.round(s.barPct ?? s.pct)}%${s.depleting ? ', 곧 바닥남' : ''}`;
}

/* 한 번에 점검의 진행. sweep: { phase: idle · running · done, step, stepKey(지금 도는 칸의 열쇠), steps(누른 순간 화면에 보인 줄의 열쇠), results({ pc: done · warn · skip … }), lastRunAt }.
   분모는 고정 다섯이 아니라 그 회차의 steps(없으면 넘긴 steps)다. 사무실 원클릭은 계정마다 줄 수가 3~5개다(설계 0절 P1-2) */
export function sweepProgress(sweep, steps = SWEEP_STEPS) {
  const s = isObj(sweep) ? sweep : {};
  if (s.phase === 'done') return 1;
  if (s.phase !== 'running') return 0;
  const list = Array.isArray(s.steps) && s.steps.length ? s.steps : Array.isArray(steps) && steps.length ? steps : SWEEP_STEPS;
  const done = list.filter(k => isObj(s.results) && typeof s.results[k] === 'string').length;
  return Math.max(0, Math.min(1, done / list.length));
}
/* 지금 도는 칸. 회차가 적어 둔 stepKey가 먼저고, 없을 때만 순번으로 찾는다(줄 수가 바뀌어도 어긋나지 않게, 설계 0절 P1-2) */
export function sweepStepKey(sweep, steps = SWEEP_STEPS) {
  const s = isObj(sweep) ? sweep : {};
  if (s.phase !== 'running') return null;
  const list = Array.isArray(s.steps) && s.steps.length ? s.steps : steps;
  if (typeof s.stepKey === 'string' && list.includes(s.stepKey)) return s.stepKey;
  const i = Number(s.step);
  return Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : list[0] || null;
}
/* 크기를 GB로. 상한에 닿아 다 세지 못했으면 「이상」을 붙인다(설계 0절 P1-12) */
export const gbAtLeast = (bytes, capped) => `${gbWords(bytes)}${capped ? ' 이상' : ''}`;
/* 비밀키 위생과 AI 캐시(oneclickInspect.pcHygiene). 등록 폴더가 없으면(idle) 양호로 세지 않고 그대로 말한다 */
export function cockpitHygiene(inspect) {
  const h = isObj(inspect?.pcHygiene) ? inspect.pcHygiene : null;
  const checked = Number.isFinite(inspect?.checkedAt?.pcHygiene);
  const s = isObj(h?.secrets) ? h.secrets : null, c = isObj(h?.aiCaches) ? h.aiCaches : null;
  const risk = Number.isSafeInteger(s?.riskCount) && s.riskCount > 0 ? s.riskCount : 0;
  const status = !checked || !s ? 'unread' : risk > 0 ? 'risk' : s.status === 'unknown' ? 'unknown' : s.status === 'idle' ? 'none' : s.status === 'ok' ? 'ok' : 'unknown';
  const cacheBytes = c && num0(c.totalBytes) !== null ? Math.max(0, c.totalBytes) : null;
  return { checked, status, risk, repos: Number.isSafeInteger(s?.reposChecked) ? s.reposChecked : 0, cacheBytes, cacheCapped: !!c?.capped };
}

/* 서울이 아니라 이 PC의 날짜(YYYY-MM-DD). 결제 비서가 쓰는 nextBillingDate와 같은 꼴이다 */
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const countOf = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);
/* 03 줄의 결제와 정산(설계 2.1절 3). 구독 판(subs)의 7일 안 결제와 7일 안에 사라지는 크레딧, 결제 비서(billing)의 결제 실패와 체험 종료,
   명세와 영수증 대조(card)의 아직 맞추지 못한 영수증 줄. warn이면 03을 확인 필요로 올린다. 결제 예정과 사라질 크레딧은 알림이지 경고가 아니다.
   cells: parts와 같은 차례의 조건 칸. 경고 조각은 money(word는 그 조각이 줄의 낱말이 될 때), 알림 조각은 bill(info)이다 */
export function cockpitMoney({ subs = null, billing = null, card = null, now = Date.now() } = {}) {
  const rows = Array.isArray(subs?.rows) ? subs.rows.filter(isObj) : [];
  const cells = [];
  const put = (text, word = '') => cells.push(word ? { c: 'money', text, word } : { c: 'bill', text, info: true });
  let soon = 0, nearest = null;
  const fading = [];
  if (rows.length) {
    try { soon = countOf(costOf(subs, rows, now)?.soon); } catch { soon = 0; }
    try { nearest = nextMonthlyBill(rows, now); } catch { nearest = null; }
    const within = t => Number.isFinite(t) && t > now && t - now <= 7 * DAY_MS;
    // GPT API 크레딧은 OpenAI가 판다. 표시명은 OpenAI API다(GPT 검수 GB4)
    const API_NAME = { claude: 'Claude API', gpt: 'OpenAI API', gemini: 'Gemini API' };
    for (const svc of ['claude', 'gpt']) {
      let a = null;
      try { a = apiCredits(subs.prices, rows, now, svc); } catch { a = null; }
      if (a?.first && a.first.left > 0 && within(a.first.until)) fading.push(API_NAME[svc] || `${svc} API`);
    }
    let f = null;
    try { f = flowCredits(subs.prices, rows, now); } catch { f = null; }
    // 가장 이른 계정 하나만 보지 않고 Gemini 계정 전부를 본다(GPT 검수 GB3)
    const flowAny = rows.some(r => r.service === 'gemini' && Number(r.flowCredit) > 0 && within(typeof r.flowCreditUntil === 'number' ? r.flowCreditUntil : Date.parse(r.flowCreditUntil)));
    if (flowAny || (f?.next && f.next.left > 0 && within(f.next.until))) fading.push('Gemini Flow');
  }
  const list = isObj(billing) && billing.ok !== false && Array.isArray(billing.subscriptions) ? billing.subscriptions.filter(isObj) : [];
  const today = dayOf(now), weekEnd = dayOf(now + 7 * DAY_MS);
  const dated = s => typeof s.nextBillingDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.nextBillingDate) && s.nextBillingDate >= today && s.nextBillingDate <= weekEnd;
  const pastDue = list.filter(s => s.status === 'past_due').length;
  const trialEnded = list.filter(s => s.status === 'trial_expired').length;
  const trialSoon = list.filter(s => s.status === 'trial' && dated(s)).length;
  // 결제 비서가 아는 이용 중 구독의 7일 안 결제도 센다. 구독 판(costOf)과 같은 결제를 두 번 세지 않게 큰 쪽을 쓴다(GPT 검수 GB2)
  const BILL_SKIP = ['trial', 'trial_expired', 'past_due', 'canceled', 'cancelled', 'expired', 'paused'];
  const billSoon = list.filter(s => (s.status === 'active' || (typeof s.status === 'string' && !BILL_SKIP.includes(s.status))) && dated(s)).length;
  soon = Math.max(soon, billSoon);
  if (soon) put(`7일 안 결제 ${soon}건${nearest && nearest.days === 0 ? ', 오늘 결제 있음' : ''}`);
  if (fading.length) put(`7일 안에 사라지는 크레딧 ${fading.join(', ')}`);
  if (pastDue) put(`결제 실패 ${pastDue}건`, '결제 실패');
  if (trialEnded) put(`체험이 끝난 구독 ${trialEnded}건`, '체험 종료');
  if (trialSoon) put(`7일 안에 끝나는 체험 ${trialSoon}건`, '체험 종료');
  const c = isObj(card) && card.ok !== false ? card : null;
  // 대조 결과를 갈래마다 따로 센다(GPT 검수 GB1)
  const unReceipts = countOf(c?.report?.unmatchedReceipts), unStatements = countOf(c?.report?.unmatchedStatements);
  const pending = countOf(c?.pending), invalid = countOf(c?.invalid);
  if (unReceipts) put(`카드 명세에 없는 영수증 ${unReceipts}건`);
  if (unStatements) put(`영수증이 없는 카드 결제 ${unStatements}건`);
  if (pending) put(`보류 거래 ${pending}건`);
  if (invalid) put(`명세와 영수증 오류 ${invalid}건`, '영수증 확인');
  const warn = pastDue > 0 || trialEnded > 0 || trialSoon > 0 || invalid > 0;
  return { parts: cells.map(x => x.text), cells, soon, fading, pastDue, trialEnded, trialSoon, receipts: unReceipts + unStatements + pending + invalid, invalid, warn,
    word: pastDue ? '결제 실패' : trialEnded || trialSoon ? '체험 종료' : invalid ? '영수증 확인' : '' };
}

/* AI 도구 다섯(Claude, Codex, Gemini, Node.js, Git)의 한 줄 판. 점검실 04 줄과 「AI 도구 연결 상태」 줄이 같은 판을 쓴다.
   한 번도 확인하지 않았으면(checkedAt 없음) 도구를 세지 않는다. 찾았지만 답하지 않은 도구는 미설치가 아니라 확인 못함이다(설계 0절 P1-5) */
export const RUNTIME_WORD = Object.freeze({ ok: '정상', missing: '미설치', warn: '재로그인 필요', unknown: '확인 못함' });
export function aiRuntimeBar(inspect) {
  const rt = isObj(inspect?.aiRuntime) ? inspect.aiRuntime : null;
  const checked = Number.isFinite(inspect?.checkedAt?.aiRuntime);
  const running = Array.isArray(inspect?.running) && (inspect.running.includes('aiRuntime') || inspect.running.includes('ai-runtime'));
  const items = checked && Array.isArray(rt?.tools) ? rt.tools.filter(t => isObj(t) && typeof t.id === 'string').slice(0, 8).map(t => {
    const status = Object.hasOwn(RUNTIME_WORD, t.status) ? t.status : 'unknown';
    const version = typeof t.version === 'string' && /^[0-9][0-9A-Za-z.+-]{0,39}$/.test(t.version) ? t.version : '';
    return { id: t.id, label: cleanText(t.label || t.id).slice(0, 24), version, status, word: RUNTIME_WORD[status] };
  }) : [];
  const bad = items.filter(i => i.status !== 'ok');
  const say = running ? 'AI 도구를 확인하고 있습니다' : !checked ? 'AI 도구를 아직 확인하지 않았습니다' : !items.length ? 'AI 도구를 확인하지 못했습니다'
    : bad.length ? `AI 도구 ${items.length}개 가운데 ${bad.length}개를 확인해 주세요` : `AI 도구 ${items.length}개가 모두 정상입니다`;
  return { checked, running, items, bad: bad.length, say, when: checked ? inspect.checkedAt.aiRuntime : null };
}
/* 04 줄: AI 도구 + 협업 흐름 경고(같은 회사 검수, 구독 미연결 단계) + 예약 작업 계기판의 가동 수 */
export function cockpitRuntime({ inspect = null, workflowMap = null, workflowBoard = null } = {}) {
  const bar = aiRuntimeBar(inspect), tools = bar.items;
  const of = s => tools.filter(t => t.status === s);
  const ok = of('ok'), missing = of('missing'), relogin = of('warn'), unknown = of('unknown');
  const mapOk = isObj(workflowMap) && workflowMap.ok !== false && (Array.isArray(workflowMap.nodes) || Array.isArray(workflowMap.warnings) || isObj(workflowMap.assignments));
  let warns = [];
  if (mapOk) { try { warns = wfWarnings(workflowMap); } catch { warns = []; } }
  const same = warns.filter(w => w.code === 'SAME_VENDOR_REVIEW').length, off = warns.filter(w => w.code === 'UNCONNECTED_VENDOR').length;
  const board = isObj(workflowBoard) && workflowBoard.ok === true && workflowBoard.available === true && isObj(workflowBoard.summary) ? workflowBoard.summary : null;
  const total = Number.isSafeInteger(board?.totalWorkflows) && board.totalWorkflows >= 0 ? board.totalWorkflows : null;
  const active = Number.isSafeInteger(board?.activeWorkflows) && board.activeWorkflows >= 0 ? board.activeWorkflows : 0;
  const names = list => list.map(t => t.label).join(', ');
  const bits = [], put = (text, bad = false) => bits.push({ text, bad });
  if (!tools.length) put(bar.checked ? 'AI 도구를 확인하지 못했습니다' : 'AI 도구의 설치와 로그인 확인 전');
  else if (ok.length === tools.length) put(`${names(ok)} 정상`);
  else {
    if (missing.length) put(`${names(missing)} 미설치`, true);
    if (relogin.length) put(`${names(relogin)} 재로그인 필요`, true);
    if (unknown.length) put(`${names(unknown)} 확인 못함`, true);
    if (ok.length) put(`나머지 ${ok.length}개 정상`);
  }
  if (same) put('작성과 1차 검수가 같은 회사 모델', true);
  if (off) put(`구독을 연결하지 않은 단계 ${off}곳`, true);
  if (total !== null) put(`예약 작업 ${total}개 가운데 ${active}개 가동`);
  const flowWarn = same + off;
  const warn = missing.length + relogin.length + unknown.length + flowWarn;
  const tone = warn ? 'warn' : tools.length ? 'ok' : 'idle';
  const word = missing.length ? '설치 필요' : relogin.length ? '재로그인' : unknown.length ? '확인 못함' : flowWarn ? '확인 필요' : tools.length ? '정상' : '점검 전';
  const [value, unit] = missing.length ? [String(missing.length), '개 미설치'] : warn ? [String(warn), '건 경고']
    : tools.length ? [`${ok.length}/${tools.length}`, '정상'] : ['', ''];
  const spoken = tools.map(t => `${t.label}${t.version ? ' ' + t.version : ''} ${t.word}`).join(', ');
  return { tone, word, value, unit, line: cleanText(bits.map(b => b.text).join(', ')), bits, spoken, tools, flowWarn, unread: !bar.checked };
}

/* ── 점검 줄의 조건 표(why, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-3절 ①과 2절 14번) ──
   점검실 03(ai)과 사무실 04(biz) 줄은 여러 조건을 한 줄 글로 말한다. 두 줄은 그 글을 이루는 조각을 조건 칸의 배열 why로 함께 싣고,
   줄 글(line)과 경고의 낱말(word)을 이 칸에서 짓는다. 오늘 목록은 다른 원천이 이미 줄로 세운 조건 칸만 빼고 남은 칸으로 whyLine, whyWord를 다시 부른다.
   칸 { c, text, svc?, from?, n?, word?, info?, name?, left? }
     c: 조건 이름. text: 그 조건이 줄 글에서 차지하는 조각이다. 줄 글에 따로 말하지 않는 조건은 빈 글이다.
     svc: 구독 줄 하나의 열쇠(r.id). 재로그인과 못 읽음은 계정마다 한 칸이고, 그 계정의 일감(solio-queue.mjs의 login:, read:)이 같은 svc를 단다.
     from: 조사 소식의 자리. solio는 솔리오가 정본으로 모은 자리, dept는 실제 부서다. 한 조건에 두 자리가 섞이면 자리마다 칸을 나누고, 실제 부서는 조사관마다 한 칸이다. n: 그 칸의 수.
     card: 같은 소식을 말하는 일감 카드의 열쇠 앞머리(researchCard). 오늘 목록이 그 카드가 서 있는 칸만 뺀다.
     name, left: 사용량이 적거나 곧 바닥나는 서비스의 이름과 남은 양(「12%」, 「40 크레딧」). 오늘 목록이 줄 오른쪽에 세운다.
     word: 이 조건이 줄의 낱말이 될 때의 낱말. info: 그 자체로는 경고가 아닌 조각(연결한 서비스, 결제 알림, 확인 시각, 심사 결과, 새 오픈소스 후보, 돌리지 않은 조사관, 처음 설정).
   경고가 아닌 줄의 why는 빈 배열이다. 같은 이름의 칸이 여럿이면 한 조각으로 합쳐 말한다(「Claude, Codex 다시 로그인 필요」, 「경쟁사 변동 3건」) */
const WHY_GROUP = Object.freeze({
  relogin: Object.freeze({ tail: ' 다시 로그인 필요' }),
  depleting: Object.freeze({ tail: ' 곧 바닥남' }),
  competitors: Object.freeze({ say: n => `경쟁사 변동 ${n}건` }),
  contests: Object.freeze({ say: n => `마감 7일 안 공모전 ${n}건` }),
  oss: Object.freeze({ say: n => `새 오픈소스 후보 ${n}개` }),
  failed: Object.freeze({ say: n => `멈춘 조사 ${n}곳` }),
  notRan: Object.freeze({ say: n => `아직 돌리지 않은 조사관 ${n}곳` }),
});
/* 경고의 낱말을 고르는 차례. 앞선 조건의 낱말이 줄의 낱말이다(03과 04 줄이 낱말을 고르던 차례 그대로다) */
const WHY_RANK = Object.freeze({
  ai: Object.freeze(['subs', 'relogin', 'low', 'error', 'depleting', 'money', 'unread', 'sweep']),
  biz: Object.freeze(['contests', 'competitors', 'judges', 'failed', 'sweep']),
});
/* 회차가 확인하지 못해 경고로 올린 줄의 칸. 줄 글에는 따로 말하지 않는다 */
const WHY_SWEPT = Object.freeze({ c: 'sweep', text: '', word: '확인 필요' });
/* 사무실 04 줄에 말할 조각이 하나도 없을 때의 글 */
const BIZ_QUIET_LINE = '사업계획서를 심사받거나 AI 직원에서 조사관을 돌리면 여기에 새 소식이 모입니다';
/* 오늘의 「다시 읽기」가 서는 사용량의 묵은 정도(orb-face.mjs SIX_HOURS와 같다) */
const SUBS_REREAD_MS = 6 * 3600e3;
const whyCells = why => (Array.isArray(why) ? why.filter(w => isObj(w) && typeof w.c === 'string' && w.c) : []);
/* 칸을 차례로 줄 글의 조각으로. bad는 그 조각이 경고의 까닭일 때다(알림 조각은 false) */
export function whyBits(why) {
  const list = whyCells(why), parts = [], done = new Set();
  for (const w of list) {
    const g = WHY_GROUP[w.c], put = text => parts.push({ text: cleanText(text), bad: w.info !== true });
    if (!g) { if (typeof w.text === 'string' && w.text) put(w.text); continue; }
    if (done.has(w.c)) continue;
    done.add(w.c);
    const same = list.filter(x => x.c === w.c);
    if (g.tail) {
      // 서비스 이름만 모아 한 번씩 말한다. 같은 서비스의 두 계정은 이름 하나다
      const names = [...new Set(same.map(x => { const t = typeof x.text === 'string' ? x.text : ''; return t.endsWith(g.tail) ? t.slice(0, -g.tail.length) : t; }).filter(Boolean))];
      if (names.length) put(names.join(', ') + g.tail);
    } else {
      const n = same.reduce((t, x) => t + countOf(x.n), 0);
      if (n) put(g.say(n));
    }
  }
  return parts;
}
/* 조각을 이어 줄 글로. 경고 조건이 없어도 잇는다(콕핏 줄이 이것으로 줄 글을 짓는다) */
const whyText = (key, why) => cleanText(whyBits(why).map(b => b.text).join(', ') || (key === 'biz' ? BIZ_QUIET_LINE : ''));
/* 남은 칸으로 다시 지은 줄 글. 허브가 같은 조건만 있을 때 내는 글과 같다. 경고 조건(info가 아닌 칸)이 하나도 남지 않으면 빈 글이다 */
export function whyLine(key, why) {
  const list = whyCells(why);
  return list.some(w => w.info !== true) ? whyText(key, list) : '';
}
/* 남은 칸으로 다시 고른 경고의 낱말. 경고 조건이 하나도 남지 않으면 빈 글이다 */
export function whyWord(key, why) {
  const list = whyCells(why).filter(w => w.info !== true);
  if (!list.length) return '';
  const rank = WHY_RANK[key] || [];
  const at = w => { const i = rank.indexOf(w.c); return i < 0 ? rank.length : i; };
  const top = list.reduce((a, w) => (at(w) < at(a) ? w : a));
  return cleanText(typeof top.word === 'string' && top.word ? top.word : '확인 필요');
}
/* 콕핏 줄의 마지막 조건 표: 경고가 아닌 줄은 빈 배열, 회차가 확인하지 못해 경고로 올린 줄(swept)은 그 칸을 끝에 더한다 */
const whyFinal = (r, swept) => (r.tone !== 'warn' ? [] : swept ? [...r.why, { ...WHY_SWEPT }] : r.why);

/* 원클릭 콕핏의 장면.
   pcAudit: PC 보안과 시작 앱 진단 판. pcProfile: 이 PC 사양 판(rooms.pcSnapshot). pcOn: 진단 곁방을 열 수 있다. backupOn: 백업 방을 열 수 있다.
   backup · backupRaw: 백업 방 장면과 원클릭 판. subs: 구독 판(sol.snapshot). subsOn: 구독 방을 열 수 있다.
   update: PC 앱 업데이트 판(rooms.updateSnapshot). version: 지금 앱 판(rooms.envSnapshot().version). exportable: 설정 내보내기를 열 수 있다.
   inspect: 점검실 본체 점검 판(oneclickInspect.snapshot: aiRuntime · pcHygiene · checkedAt · running).
   billing: 결제 비서 판(billingAssistant.snapshot). card: 명세와 영수증 대조 판(cardReconciliation.status).
   workflowMap: 협업 흐름 지도 판(solioWorkflow.snapshot). workflowBoard: 예약 작업 계기판 판(workflowBoard.snapshot). workflowsOn: 협업 흐름 방을 열 수 있다.
   sweep: 한 번에 점검의 상태. reduced: 움직임 줄이기 */
export function buildOneclickCockpit({ pcAudit = null, pcProfile = null, pcOn = false, backupOn = false, backup = null, backupRaw = null, subs = null, subsOn = false,
  update = null, version = '', exportable = false, motifable = false, sweep = null, paletteOn = true, subsError = false, subsLive = true, firstrunDue = false,
  inspect = null, billing = null, card = null, workflowMap = null, workflowBoard = null, workflowsOn = false, workflowsMapOn = false, otherRunning = null, unifiedUpdating = false, unifiedMode = null,
  rereadFailed = false, now = Date.now() } = {}) {
  const sw = isObj(sweep) ? sweep : { phase: 'idle' };
  const phase = ['running', 'done'].includes(sw.phase) ? sw.phase : 'idle';
  const results = isObj(sw.results) ? sw.results : {};
  const stepKey = sweepStepKey({ ...sw, phase }, SWEEP_STEPS);
  const raw = isObj(backupRaw) ? backupRaw : null;
  const rows = [];

  // 02의 판을 먼저 푼다: 01의 「비울 수 있음」과 머리글이 실제로 비우기를 부탁할 수 있는지(준비된 백업, 비우기를 여는 엔진)에 달렸다
  const st = isObj(raw?.status) ? raw.status : {}, state = typeof st.state === 'string' ? st.state : '';
  const view = typeof raw?.view === 'string' ? raw.view : undefined;
  const engineIn = raw?.engine?.installed;
  const installed = !!raw && raw.ok !== false && (view === undefined || ['status', 'checking'].includes(view)) && !!state;
  const ready = backupOn && installed && ['safe', 'starting', 'attention'].includes(state) && st.writer === true;
  // 비우기 요청은 엔진이 연 PC(spaceFree off · on)에서 백업과 함께 가지만, 실제로 비우는 것은 엔진 창에서 켠 PC(on)뿐이다. off는 세기만 한다
  // (solio-backup-model.mjs ONECLICK_FREE_LABEL · AUTO_MID). 24시간 지난 보고서는 0이다(GPT 검수 GB7 · GC2, GPT 2차 검수 GB1)
  const freeOn = backupOn && st.spaceFree === 'on';
  const countOnly = backupOn && st.spaceFree === 'off';
  const freeInfo = freeOn || countOnly ? cockpitReclaimInfo(raw, now) : { bytes: 0, count: 0, capped: false };
  const reclaim = freeInfo.bytes;
  // 본체가 앞의 100곳만 비우면 정확한 양을 약속하지 않는다(GPT 3차 검수 GB3)
  const capped = freeInfo.capped;
  // 화면이 아직 공간 보고서를 읽지 못했어도 켠 PC에서 누르면 본체가 최신 보고서로 비우기까지 부탁한다. 단추 글을 그 일에 맞춘다(GPT 3차 검수 GB1)
  // 엔진에 공간 보고서가 아예 없는 PC(space.missing)는 본체(readFreePick)도 비우지 않으므로 읽지 못함에 넣지 않는다(Fable 설계 검토 P2-2)
  const spaceUnread = !isObj(raw?.space);
  // freesOnPress: 지금 누르면 정말 비운다(작은 후보라도 본체는 비울 번호를 보낸다). canFreeNow: 그 양이 1GB를 넘어 머리글로 내세울 만하다
  const freesOnPress = ready && freeOn && (reclaim > 0 || spaceUnread);
  const canFreeNow = ready && freeOn && reclaim >= GBYTE;

  // 01 내 PC 보안과 공간 정리: OS 보안과 시작 앱, 비밀키 유출 위생, 드라이브 여유와 2판 정리 후보, AI 캐시 실측
  {
    const audit = cockpitAudit(pcAudit), drive = cockpitDrive({ backupRaw: raw, pcProfile, now });
    const hy = cockpitHygiene(inspect);
    // 비밀키처럼 보이는 파일이 저장소에 있거나 위생을 확인하지 못했으면 OS 진단이 양호여도 확인 필요다
    const hyWarn = hy.status === 'risk' || hy.status === 'unknown';
    const warn = (!!audit && (audit.bad > 0 || audit.caution > 0)) || hyWarn;
    // 확인하지 못한 항목이 있으면 양호라 하지 않는다(GPT 검수 GB1). 보안과 시작 앱 가운데 한쪽만 왔으면 「일부 확인」이다(GPT 2차 검수 GB7)
    const blind = !!audit && audit.blind > 0;
    const partial = !!audit && !audit.complete;
    // bits: 줄 글의 조각. bad는 경고의 까닭이다. 오늘 목록이 까닭만 줄에 말하고 나머지는 자세히의 「확인한 내용」에 둔다(solio-today-list.mjs)
    const bits = [], say = (text, bad = false) => { if (text) bits.push({ text, bad }); };
    if (audit?.security) {
      say(audit.bad ? `보안 항목 ${audit.bad}건 확인 필요` : audit.secBlind ? '일부 보안 항목 미확인' : '보안 항목 양호', !!(audit.bad || audit.secBlind));
      if (audit.bad && audit.secBlind) say('일부 보안 항목 미확인', true);
    }
    if (audit?.startup) {
      say(audit.caution ? `주의할 시작 앱 ${audit.caution}개` : audit.heavy ? `무거운 시작 앱 ${audit.heavy}개` : audit.stBlind ? '시작 앱 일부 미확인' : '시작 앱 정상', !!(audit.caution || (!audit.heavy && audit.stBlind)));
      if ((audit.caution || audit.heavy) && audit.stBlind) say('시작 앱 일부 미확인', true);
    }
    // 등록 폴더가 없으면 「점검할 폴더 없음」이라 그대로 말하고 양호로 세지 않는다(설계 0절 P1-12)
    if (hy.status === 'risk') say(`비밀키 노출 위험 ${hy.risk}건`, true);
    else if (hy.status === 'unknown') say('비밀키 위생 확인 못함', true);
    else if (hy.status === 'none') say('비밀키 점검할 폴더 없음');
    else if (hy.status === 'ok') say(`비밀키 위생 양호, 저장소 ${hy.repos}곳`);
    if (hy.cacheBytes !== null && hy.cacheBytes >= GBYTE / 10) say(`AI 캐시 ${gbAtLeast(hy.cacheBytes, hy.cacheCapped)} 확인`);
    // 「비울 수 있음」은 누르면 실제로 비우는 PC에서만 쓴다. 세기만 하는 PC(off)나 아직 백업을 부탁할 수 없는 PC는 후보만 알린다(GPT 2차 검수 GB1)
    if (reclaim >= GBYTE / 10) say(freesOnPress ? (capped ? `정리 후보 ${freeInfo.count}곳, 한 번에 100곳까지 정리 가능` : `${gbWords(reclaim)} 비울 수 있음`) : `정리 후보 ${gbWords(reclaim)} 확인`);
    const line = bits.length ? bits.map(b => b.text).join(', ') : pcOn || backupOn ? '보안 설정과 시작 앱, 저장 공간을 살핍니다' : '이 PC에서는 아직 진단을 열 수 없습니다';
    // 비운 뒤 눈금은 드라이브가 하나뿐이고 지금 비울 수 있을 때만 그린다. 후보 합계는 PC 전체라 드라이브별로 나눌 수 없다(GPT 2차 검수 GB5)
    const gauge = drive ? { kind: 'line', pct: Math.round((drive.free / drive.size) * 1000) / 10,
      mark: canFreeNow && !capped && drive.count === 1 ? Math.round((Math.min(drive.size, drive.free + reclaim) / drive.size) * 1000) / 10 : null,
      label: `${drive.letter} 드라이브 전체 ${gbWords(drive.size)}` } : null;
    // 비밀키를 점검할 등록 폴더가 없으면(위생 idle) OS 진단이 양호여도 양호로 세지 않는다. 「모두 최신」에도 넣지 않는다(설계 P1-12, GPT 검수 GB5)
    const noFolder = !!audit && !warn && !blind && !partial && hy.checked && hy.status === 'none';
    rows.push({ key: 'pc', tone: warn || blind ? 'warn' : partial || noFolder ? 'idle' : audit ? 'ok' : 'idle', word: warn ? '확인 필요' : blind ? '일부 미확인' : partial ? '일부 확인' : noFolder ? '폴더 없음' : audit ? '양호' : '점검 전',
      value: drive ? String(Math.round(drive.free / GBYTE)) : '', unit: drive ? 'GB 여유' : '', line, bits, gauge, partial, noFolder,
      // unread: 본체는 이 줄의 결과를 메모리에만 둔다. 앱을 막 켜서 결과가 비었거나 일부만 왔다(오늘 목록이 저장해 둔 판정을 쓸지 이것으로 정한다)
      unread: !audit?.complete || (isObj(inspect) && !hy.checked),
      // 계기는 낭독기에서 숨으므로 어느 드라이브의 여유인지 이름에 싣는다(GPT 2차 검수 GB8)
      spoken: gauge?.label || '',
      open: pcOn ? { kind: 'aside', key: 'pc' } : backupOn ? { kind: 'room', key: 'backup' } : null, reclaim });
  }
  // 02 업무 파일 자동 백업
  {
    const folders = Number.isSafeInteger(st.folders) && st.folders > 0 ? st.folders : 0;
    const note = text(isObj(backup) ? backup.note : '');
    // 부탁한 백업이 엔진의 답을 기다리는 중이면 완료라 하지 않는다(GPT 검수 GB3)
    const waiting = ['sent', 'claimed'].includes(raw?.oneclick?.stage) || (isObj(backup) && backup.busy === true) || note.includes('기다리는 중');
    // 방금 부탁한 백업 · 비우기가 실패 · 거절 · 만료되었으면 예전 「보호 중」보다 먼저 알린다(GPT 2차 검수 GB2).
    // 판정은 백업 방(solio-backup-model.mjs ANSWER · 03 공간 줄)과 같다: 백업 거절 · 실패와 답 없이 사라진 요청, 비우기 실패와 모르는 거절,
    // 켠 PC에서 답을 잃은 비우기. 비울 것이 없었다 · 보고서가 오래됐다 같은 비우기 답은 실패가 아니다
    const oc = isObj(raw?.oneclick) ? raw.oneclick : null, fr = isObj(oc?.free) ? oc.free : null;
    // 지난 누름의 답은 백업 방처럼 30분만 맨 위에 둔다. 그 뒤에 정기 백업이 성공했으면 그 실패는 지난 일이다(GPT 3차 검수 GB4, solio-backup-model.mjs ONECLICK_FRESH)
    const ocTime = oc ? Date.parse(oc.answeredAt || oc.at || '') : NaN, lastBakTime = Date.parse(st.lastBackupAt || '');
    const ocExpired = Number.isFinite(ocTime) && now - ocTime > ONECLICK_FRESH_MS;
    const superseded = Number.isFinite(lastBakTime) && Number.isFinite(ocTime) && lastBakTime > ocTime;
    // 뒤에 온 정기 백업 성공은 백업 요청의 실패만 지운다. 공간 비우기 실패는 그 답의 30분만 본다(GPT 4차 검수 GB3)
    const bakFailed = !!oc && !ocExpired && !superseded && (['failed', 'rejected'].includes(oc.result) || (!oc.result && ['expired', 'gone'].includes(oc.stage)));
    const freeTime = fr ? Date.parse(fr.answeredAt || oc.answeredAt || oc.at || '') : NaN;
    const freeExpired = Number.isFinite(freeTime) && now - freeTime > 30 * 60000;
    const freeFailed = !!fr && !freeExpired && (fr.result === 'failed' || (fr.result === 'rejected' && !FREE_FINE.includes(fr.reason))
      || (!fr.result && st.spaceFree === 'on' && ['expired', 'gone'].includes(fr.stage)));
    const lastFailed = bakFailed || freeFailed;
    // 엔진은 있는데 보호를 아직 시작하지 않은 PC는 백업 방(solio-backup-model.mjs)처럼 「시작 전」이다. 설치 필요는 엔진이 정말 없을 때만(GPT 검수 GB2)
    const notInstalled = engineIn === false || ['install', 'no-engine', 'engine-removed'].includes(view);
    const notStarted = engineIn === true && (view === 'needs-setup' || !state);
    let tone = 'idle', word = '점검 전';
    if (!backupOn) { tone = 'off'; word = '열리지 않음'; }
    else if (note === '업데이트 필요') { tone = 'warn'; word = '업데이트 필요'; }
    else if (!raw) { tone = 'idle'; word = '확인 전'; }
    // 백업 부품을 확인하지 못한 PC와 Windows가 아닌 PC는 설치 필요가 아니다. 백업 방과 같은 말을 쓴다(GPT 3차 검수 GB9)
    else if (view === 'engine-unknown') { tone = 'idle'; word = '확인 중'; }
    else if (view === 'windows-only') { tone = 'off'; word = 'Windows 전용'; }
    else if (installed && waiting) { tone = 'run'; word = '기다리는 중'; }
    else if (!installed && notStarted) { tone = 'warn'; word = '시작 전'; }
    else if (!installed && notInstalled) { tone = 'warn'; word = '설치 필요'; }
    else if (!installed) { tone = 'warn'; word = '확인 필요'; }
    else if (lastFailed) { tone = 'warn'; word = '확인 필요'; }
    // 예정된 백업 소식이 2시간 넘게 없으면(view checking) 지키는 중이라 하지 않는다. 되살리기 증명 실패처럼 백업 방이 확인 필요로 본 것도 따른다(GPT 3차 검수 GB2)
    else if (view === 'checking') { tone = 'idle'; word = '확인 중'; }
    else if (note === '확인 필요') { tone = 'warn'; word = '확인 필요'; }
    else if (state === 'safe') { tone = 'ok'; word = '지키는 중'; }
    else if (state === 'starting' || state === 'restore-only') { tone = 'idle'; word = '첫 백업 전'; }
    else { tone = 'warn'; word = ({ paused: '멈춤', off: '꺼짐', attention: '확인 필요', moved: '옮겨 감' })[state] || '확인 필요'; }
    const last = agoWords(st.lastBackupAt, now);
    const bytes = num0(st.bytes) ?? num0(st.protectedBytes) ?? num0(st.totalBytes);
    const parts = !backupOn ? ['이 계정에는 업무 백업이 아직 열리지 않았습니다'] : [freeFailed && backupStatus(backup, raw) === '끝남' ? '공간 비우기 확인 필요' : backupStatus(backup, raw), bytes ? `${gbWords(bytes)} 보관` : '', last ? `마지막 백업 ${last}` : ''].filter(Boolean);
    const bits = parts.map((text, i) => ({ text, bad: i === 0 }));
    rows.push({ key: 'backup', tone, word, value: backupOn && folders ? String(folders) : '', unit: backupOn && folders ? '개 폴더' : '', line: cleanText(parts.join(', ')), bits, gauge: null,
      open: backupOn ? { kind: 'room', key: 'backup' } : null, installed, ready, waiting, lastFailed,
      ...(backupOn && tone === 'warn' && (state === 'paused' || state === 'off') && installed ? { openLabel: '백업 상태 보기' } : {}) });
  }
  // 03 AI 구독과 남은 한도
  {
    const list = cockpitSubs(subs, now);
    const relogin = list.filter(s => s.relogin), low = list.filter(s => s.low), err = list.filter(s => s.error);
    const known = list.filter(s => s.pct !== null);
    const lowestItem = known.reduce((a, s) => (!a || s.pct < a.pct ? s : a), null);
    // 한도가 적은 계정이 있으면 그 가장 낮은 % 를, 없으면 크레딧 부족을 대표 수치로 보인다(GPT 검수 GC4 · GB5)
    const lowPctItem = low.filter(s => s.lowPct !== null).reduce((a, s) => (!a || s.lowPct < a.lowPct ? s : a), null);
    const lowCreditItem = low.filter(s => s.lowCredit).reduce((a, s) => (!a || (s.credits ?? 0) < (a.credits ?? 0) ? s : a), null);
    // 막대에 「확인 전」으로 나오는 서비스(초기화 직후라 어림을 뺀 값 따위)가 하나라도 있으면 양호라 하지 않는다(GPT 2차 검수 GB4)
    const unchecked = list.filter(s => s.pct === null && !s.relogin && !s.error && !s.low && s.credits === null);
    // 첫 조회가 아직 오지 않은 판(null)과 정말 연결한 구독이 없는 판(rows: [])을 가른다(GPT 3차 검수 GB5)
    const loaded = isObj(subs) && Array.isArray(subs.rows);
    const empty = !list.length ? (loaded ? 'none' : subsError ? 'error' : subsLive ? 'loading' : 'unread') : '';
    const EMPTY_WORD = { none: '연결 전', error: '확인 필요', loading: '불러오는 중', unread: '확인 전' };
    let tone = empty ? (empty === 'error' ? 'warn' : 'idle') : relogin.length || low.length || err.length ? 'warn' : unchecked.length ? 'idle' : 'ok';
    let word = empty ? EMPTY_WORD[empty] : relogin.length ? '재로그인' : low.length ? '한도 적음' : err.length ? '확인 필요' : unchecked.length ? '확인 전' : '양호';
    // 남은 %가 넉넉해 보여도 지금 속도면 48시간 안에 바닥나는 서비스가 있으면 곧 소진으로 올린다(F4)
    const depleting = list.filter(s => s.depleting);
    if (!empty && depleting.length && !relogin.length && !low.length && !err.length) { tone = 'warn'; word = '곧 소진'; }
    // 막대는 셋만 보이되 문제 있는 서비스를 앞에 세워 넷째 서비스의 문제도 눈에 띄게 한다(GPT 2차 검수 GB3)
    const sore = s => s.relogin || s.error || s.low || s.depleting;
    const shown = [...list.filter(sore), ...list.filter(s => !sore(s))].slice(0, 3);
    let value = '', unit = '';
    if (lowPctItem) { value = String(Math.round(lowPctItem.lowPct)); unit = `% ${lowPctItem.name} 남음`; }
    else if (lowCreditItem) { value = String(Math.max(0, Math.round(lowCreditItem.credits ?? 0))); unit = `${lowCreditItem.name} 크레딧`; }
    else if (lowestItem) { value = String(Math.round(lowestItem.pct)); unit = `% ${lowestItem.name} 남음`; }
    else if (list.length) { value = String(list.length); unit = '개 연결'; }
    // 확인 때가 지금보다 뒤면(PC 시계를 뒤로 돌린 경우) 「확인 방금」이라 하지 않는다. 판정은 계정 줄과 같은 readAhead다(0.6.5 검수 후속)
    const checked = readAhead(subs?.check?.at, now) ? '' : agoWords(subs?.check?.at, now);
    // 결제와 정산: 7일 안 결제, 7일 안 사라지는 크레딧, 결제 비서의 결제 실패와 체험 종료, 명세와 영수증 대조
    const money = cockpitMoney({ subs, billing, card, now });
    // 오늘의 「다시 읽기」(orb-face.mjs todayFixesOf)가 서는 조건: 구독 다리가 있고, 다시 읽기가 실패했거나 사용량을 읽은 적이 없거나 6시간 넘게 지났다
    const checkAt = subs?.check?.at;
    const stale = subsLive !== false && (rereadFailed === true || typeof checkAt !== 'number' || now - checkAt > SUBS_REREAD_MS);
    // 줄 글은 조건 칸(why)에서 짓는다. 칸의 차례가 글의 차례다(점검 줄의 조건 표). 재로그인과 못 읽음은 계정(구독 줄)마다 한 칸이다
    const cells = [];
    const cell = (c, text, more = {}) => cells.push({ c, text: cleanText(text), ...more });
    if (empty === 'error') cell('subs', '구독 자료를 읽지 못했습니다', { word: EMPTY_WORD.error });
    else if (empty) cell('empty', empty === 'none' && subsOn ? '연결한 AI 구독이 없습니다. 눌러서 연결합니다' : empty === 'loading' ? '연결한 AI 구독을 불러오고 있습니다' : '구독 자료를 아직 읽지 못했습니다', { info: true });
    else {
      cell('linked', `${list.map(s => s.name).join(', ')} 연결`, { info: true });
      for (const s of relogin) for (const id of s.loginIds) cell('relogin', `${s.name} 다시 로그인 필요`, { svc: id, word: '재로그인' });
      // 계정이 둘 이상인 서비스의 최저 %만 줄에 말한다. 다른 한도 부족은 수치와 막대가 말한다
      for (const s of low) cell('low', s.multiLow ? `${s.name} 계정 ${s.accounts}개 중 최저 ${Math.round(s.lowPct)}%` : '', { word: '한도 적음', name: s.name, left: s.lowPct !== null ? `${Math.round(s.lowPct)}%` : s.lowCredit ? `${Math.max(0, Math.round(s.credits ?? 0))} 크레딧` : '' });
      for (const s of err) for (const id of s.errorIds) cell('error', '', { svc: id, word: '확인 필요' });
      for (const s of depleting) cell('depleting', `${s.name} 곧 바닥남`, { word: '곧 소진', name: s.name, left: s.pct !== null ? `${Math.round(s.pct)}%` : '' });
    }
    for (const m of money.cells) cell(m.c, m.text, m.info ? { info: true } : { word: m.word });
    if (checked && !empty) cell(stale ? 'unread' : 'checked', `확인 ${checked}`, stale ? { word: '확인 필요' } : { info: true });
    else if (stale) cell('unread', '', { word: '확인 필요' });
    const line = whyText('ai', cells);
    // 결제 실패, 끝났거나 7일 안에 끝나는 체험, 읽지 못한 영수증 줄은 한도가 넉넉해도 확인 필요다
    if (money.warn && tone !== 'warn') { tone = 'warn'; word = money.word; }
    rows.push({ key: 'ai', tone, word, value, unit,
      line, why: cells, gauge: list.length ? { kind: 'bars', items: shown.map(s => ({ key: s.key, name: s.name, pct: s.barPct ?? s.pct, relogin: s.relogin, low: s.low, credit: s.credit, credits: s.credits, ...(s.multiLow ? { multiLow: true, accounts: s.accounts } : {}) })) } : null,
      spoken: list.map(subWords).join(', '),
      open: subsOn ? { kind: 'room', key: 'subs' } : null, unchecked: unchecked.length });
  }
  // 04 AI 도구와 협업 흐름: Claude, Codex, Gemini, Node.js, Git의 설치와 판, 로그인 + 협업 흐름 경고 + 예약 작업 가동 수
  {
    const rt = cockpitRuntime({ inspect, workflowMap, workflowBoard });
    rows.push({ key: 'runtime', tone: rt.tone, word: rt.word, value: rt.value, unit: rt.unit, line: rt.line, bits: rt.bits, gauge: null, spoken: rt.spoken, unread: rt.unread,
      // 누르면 늘 「AI 도구 연결 상태」 줄이 바로 보이는 곳으로 간다. 협업 흐름 지도가 서는 계정은 그 지도 탭, 계기판만 있는 계정과
      // 일반 회원은 구독과 정산 방 맨 위의 같은 줄이다(설계 0절 P1-11, GPT 검수 GA8 · GB13)
      open: workflowsOn && workflowsMapOn ? { kind: 'room', key: 'workflows', tab: 'map' } : subsOn ? { kind: 'room', key: 'subs' } : null });
  }
  // 04 앱과 설정 최신 유지
  {
    const u = isObj(update) ? update : null, ust = u?.state || '';
    const cur = verText(u?.currentVersion) || verText(version), latest = verText(u?.latestVersion);
    // 받아 두고 저절로 바꿀 때를 기다리는 판은 사장님이 할 일이 아니다. 경고로 세우지 않고 받아 두었다고만 말한다(2026-12-25)
    const kept = ust === 'ready' && u.waiting === true;
    const appNew = !kept && ['available', 'downloading', 'ready'].includes(ust);
    const engineVer = verText(raw?.engine?.version) || verText(raw?.status?.engine);
    const feedVer = [raw?.feed?.version, raw?.update?.available].map(verText).filter(Boolean).sort((a, b) => cmpVer(b, a))[0] || '';
    const partNew = !!(backupOn && engineVer && feedVer && cmpVer(feedVer, engineVer) > 0);
    const checking = ust === 'checking';
    // 확인이 실패했으면 최신이라 하지 않는다(GPT 검수 GB6)
    // 자동 백업이 깔린 PC는 그 새 판 목록도 읽어야 최신이라 한다. 목록을 못 읽었으면 실패, 아직 모르면 확인 전이다(GPT 2차 검수 GB6)
    const engineWatch = !!(backupOn && engineVer);
    const feedFailed = engineWatch && ['error', 'missing', 'invalid'].includes(raw?.feed?.state);
    const feedUnknown = engineWatch && (!feedVer || raw?.feed?.state === 'unknown');
    const failed = ust === 'error' || feedFailed;
    // 한 번에 업데이트(설정 → 업데이트)가 돌거나 솔리오 · 자동 백업이 올라가는 중이면 실제로 올리는 대상만 한 줄로 말한다(카본 A3)
    const bkRunning = ['running', 'installing'].includes(raw?.update?.phase);
    const appRunning = ['downloading', 'opening'].includes(ust);
    const uMode = unifiedMode === 'both' || unifiedMode === 'app' || unifiedMode === 'backup' ? unifiedMode : null;
    const updatingNow = uMode !== null || unifiedUpdating === true || bkRunning || appRunning;
    const tone = updatingNow ? 'run' : appNew || partNew ? 'warn' : failed ? 'warn' : checking ? 'run' : (ust === 'current' || kept) && !feedUnknown ? 'ok' : 'idle';
    const word = updatingNow ? '업데이트 중' : appNew || partNew ? '업데이트 필요' : failed ? '확인 실패' : checking ? '확인 중' : ust === 'current' && !feedUnknown ? '최신' : kept && !feedUnknown ? '기다리는 중' : ust === 'disabled' ? '직접 관리' : '확인 전';
    const parts = [ust === 'error' ? '업데이트 확인 실패' : cur ? `솔리오 ${cur}${ust === 'current' ? ' 최신' : ''}` : '',
      feedFailed ? `자동 백업 ${engineVer}, 새 판 확인 실패` : feedUnknown ? `자동 백업 ${engineVer}, 새 판 확인 전` : engineWatch ? `자동 백업 ${engineVer}` : ''].filter(Boolean);
    const appBusy = appRunning || uMode === 'app' || uMode === 'both';
    const bkBusy = bkRunning || uMode === 'backup' || uMode === 'both';
    const updateLine = (appBusy && bkBusy) || (unifiedUpdating === true && !uMode && engineWatch) ? '솔리오와 자동 백업을 업데이트하고 있습니다'
      : bkBusy && !appBusy ? '자동 백업을 업데이트하고 있습니다'
        : '솔리오를 업데이트하고 있습니다';
    // 솔리오와 자동 백업을 따로 말하지 않고 한 업데이트로 말한다. 원클릭 판 04 줄과 같은 글이다(Fable solio-unified-update-v4-20261207 F4)
    const line = updatingNow ? updateLine
      : appNew && partNew ? '새 업데이트가 있습니다 (솔리오 ' + (latest || '새 판') + ', 자동 백업 ' + feedVer + ', 설정에서 한 번에 설치)'
        : appNew ? '새 업데이트가 있습니다 (솔리오 ' + (latest || '새 판') + ', 설정에서 업데이트)'
          : partNew ? '새 업데이트가 있습니다 (자동 백업 ' + feedVer + ', 설정에서 업데이트)'
            : ust === 'current' && !feedUnknown && !failed ? (engineWatch ? '솔리오 ' + cur + ' 최신 (자동 백업 ' + engineVer + ' 포함)' : cur ? '솔리오 ' + cur + ' 최신' : '솔리오와 자동 백업의 새 판을 확인합니다')
              : kept && !feedUnknown && !failed ? '솔리오 새 판' + (latest ? '(' + latest + ')' : '') + '을 받아 두었습니다. 앱을 쓰지 않을 때 저절로 바뀝니다'
              : parts.join(', ') || '솔리오와 자동 백업의 새 판을 확인합니다';
    const bits = appNew && partNew ? [{ text: `솔리오${latest ? `(${latest})` : ''}와 자동 백업(${feedVer})의 새 판이 나왔습니다`, bad: true }]
      : appNew ? [{ text: `솔리오 새 판${latest ? `(${latest})` : ''}이 나왔습니다`, bad: true }]
        : partNew ? [{ text: `자동 백업 새 판(${feedVer})이 나왔습니다`, bad: true }]
          : failed ? [{ text: '새 판이 있는지 확인하지 못했습니다', bad: true }] : [];
    // 오늘 목록의 제목과 표. 자동 백업만 새 판이면 그 이름으로 부르고, 지금 판과 새 판을 나란히 보인다
    const fresh = [appNew ? ['솔리오', cur, latest] : null, partNew ? ['자동 백업', engineVer, feedVer] : null].filter(Boolean);
    rows.push({ key: 'update', tone, word, value: cur, unit: cur ? '현재 판' : '', line: cleanText(line), bits, gauge: null, ...(fresh.length ? { fresh } : {}), ...(partNew && !appNew ? { todo: '자동 백업 새 판 설치하기' } : {}),
      open: { kind: 'aside', key: 'settings', focus: 'update' } });
  }

  // 한 번에 점검의 결과를 줄에 얹는다. 지금 도는 줄은 「점검 중」, 끝낸 줄은 결과(경고면 확인 필요).
  // 「완료」로 올리는 것은 진단을 마친 01 PC뿐이다. 연결 전 구독, 시작 전 · 기다리는 백업, 확인 전 업데이트는 그대로 둔다(GPT 검수 GB3 · GC3)
  for (const [i, r] of rows.entries()) {
    r.no = String(i + 1).padStart(2, '0');
    r.title = COCKPIT_TITLE[r.key];
    const res = results[r.key];
    let swept = false;
    if (stepKey === r.key) { r.tone = 'run'; r.word = '점검 중'; }
    // 점검이 확인하지 못한 칸은 예전 판이 양호여도 확인 필요로 둔다(GPT 2차 검수 GA2 · GA5 · GA6).
    // 점검 뒤에 그 칸의 자료가 새로 와서 정상이 되면 컨트롤러(orb-face.mjs sweepShown)가 그 경고를 걷어 이 판에 넘기지 않는다(GPT 3차 검수 GB8)
    else if (res === 'warn' && r.tone !== 'warn' && r.tone !== 'off') { r.tone = 'warn'; r.word = '확인 필요'; swept = true; }
    // 01도 보안과 시작 앱이 다 오지 않았으면(일부 확인) 완료로 올리지 않는다(GPT 2차 검수 GB7)
    else if (res === 'done' && r.tone === 'idle' && r.key === 'pc' && !r.partial && !r.noFolder) { r.tone = 'ok'; r.word = '완료'; }
    r.checked = typeof res === 'string';
    // 회차가 그 줄에 남긴 답(done · warn · skip). 오늘 화면(solio-today-oneclick.mjs)이 건너뛴 줄을 점검한 것으로 세지 않게 넘긴다
    r.result = typeof res === 'string' ? res : null;
    r.line = cleanText(r.line);
    if (Array.isArray(r.why)) r.why = whyFinal(r, swept);
    r.aria = cleanText([`${r.no} ${r.title}`, r.word, r.value ? `${r.value}${r.unit ? ' ' + r.unit : ''}` : '', r.spoken || '', r.line, r.open ? '눌러서 자세히 보기' : ''].filter(Boolean).join(', '));
    delete r.spoken; delete r.partial; delete r.noFolder;
  }

  const warns = rows.filter(r => r.tone === 'warn').length;
  // 「모두 최신」은 다섯 영역이 모두 실제로 양호일 때만이다(GPT 검수 GB3 · GC3)
  const allOk = rows.every(r => r.tone === 'ok');
  const progress = sweepProgress(sw);
  const percent = Math.round(progress * 100);
  // 머리글은 다섯 영역 가운데 경고인 곳의 수를 세고, 누르면 실제로 하는 일만 약속한다. 백업이 열리지 않은 계정에는 백업을 말하지 않는다(GPT 3차 검수 GD1 · GD2)
  const headline = phase === 'running' ? '한 번에 점검하고 있습니다'
    : phase === 'done' ? (warns ? `확인이 필요한 영역이 ${warns}곳 남아 있습니다` : allOk ? '모든 영역을 최신으로 확인했습니다' : '확인을 마쳤습니다')
      : warns ? `확인이 필요한 영역이 ${warns}곳 있습니다`
        : canFreeNow ? (capped ? '임시 파일 정리와 백업까지 한 번에' : `${gbWords(reclaim)} 비우고 백업까지 한 번에`)
          : allOk ? '모든 항목이 최신 상태입니다'
            : !backupOn ? 'PC 점검과 AI 구독, AI 도구를 한 번에 확인합니다'
              : !ready ? 'PC 점검, 백업 상태, 구독을 한 번에 확인합니다'
                : 'PC 점검부터 백업, 구독까지 한 번에';
  const stage = phase === 'running' ? SWEEP_STAGE[stepKey] : phase === 'done' ? (allOk && !warns ? SWEEP_STAGE.done : SWEEP_STAGE.doneWarn) : SWEEP_STAGE.idle;
  const last = agoWords(sw.lastRunAt, now);
  const foot = phase === 'running' ? SWEEP_DOING[stepKey] : last ? `마지막 확인 ${last}` : '아직 한 번도 점검하지 않았습니다';
  // 단추는 누르면 실제로 도는 일을 말한다. 완료 뒤에도 같은 일이 다시 돈다(GPT 2차 검수 GB1)
  const again = phase === 'done';
  // 사무실 최신화가 도는 동안에는 이 단추를 막고 그 사실을 말한다. 눌러도 아무 일이 없는 단추로 두지 않는다(GPT 검수 GA10)
  const cta = phase === 'running' ? { label: COCKPIT_CTA.busy, busy: true, disabled: true }
    : otherRunning === 'office' ? { label: 'AI 직원 최신화 중', busy: false, disabled: true }
    : { label: freesOnPress ? (again ? COCKPIT_CTA.freeAgain : COCKPIT_CTA.free) : ready ? (again ? COCKPIT_CTA.backupAgain : COCKPIT_CTA.backup) : again ? COCKPIT_CTA.again : COCKPIT_CTA.plain, busy: false, disabled: false };
  const lead = freesOnPress ? COCKPIT_LEADS.free : ready ? COCKPIT_LEADS.backup : backupOn ? COCKPIT_LEADS.status : COCKPIT_LEADS.plain;
  const links = [
    // 처음 안내를 아직 마치지 않은 회원에게만 맨 앞에 선다(Fable 최종 F1)
    ...(firstrunDue === true ? [{ key: 'firstrun', label: '처음 안내 시작하기', run: { kind: 'room', key: 'todo' } }] : []),
    ...(motifable ? [{ key: 'motif', label: '내 모티프', run: { kind: 'room', key: 'motif' } }] : []),
    ...(exportable ? [{ key: 'export', label: '설정 내보내기', run: { kind: 'room', key: 'export' } }] : []),
    ...(paletteOn ? [{ key: 'palette', label: '모든 도구 찾기', kbd: 'Ctrl K', run: { kind: 'palette' } }] : []),
  ];
  return {
    visible: true, kind: 'checkup', steps: [...SWEEP_STEPS], phase, step: stepKey ? SWEEP_STEPS.indexOf(stepKey) : -1, stepKey, progress, percent, stage,
    headline: cleanText(headline), lead, foot: cleanText(foot), cta, rows, warns, links,
    // 지금 누르면 실제로 부탁하는 일. 한 번에 점검이 누른 순간의 약속으로 담아 둔다(Fable 설계 검토 P1-3)
    actions: { backup: ready, free: freesOnPress },
    lastRunAt: num0(sw.lastRunAt),
  };
}

/* ── 사무실 원클릭 콕핏(2026-12-07 설계 2.2절) ──
   점검실 원클릭과 같은 2열 콕핏이다. 오른쪽에는 그 계정이 볼 수 있는 영역만 3~5줄로 선다(SNS 상태와 시스템 건강은 열린 운영 계정에만).
   AI 직원 대화방은 줄에 넣지 않고 사무실의 독립 하위 탭으로 둔다. 읽지 못했거나 아직 한 번도 하지 않은 일은 「확인 전」 · 「등록 전」 · 「조사 전」이고
   양호로 세지 않는다(설계 0절 P1-12). 화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */
export const OFFICE_SWEEP_STEPS = Object.freeze(['todo', 'sns', 'site', 'biz', 'rsi']);
export const OFFICE_COCKPIT_TITLE = Object.freeze({ todo: '오늘 처리할 일감과 고객 문의', sns: 'SNS 상태', site: '방문자와 내 사이트 생존', biz: '사업과 실무 조사 최신화', rsi: '시스템 건강' });
export const OFFICE_SITE_TITLE_PLAIN = '내 사이트와 공개 링크';
const OFFICE_STAGE_WORD = Object.freeze({ todo: '일감 확인', sns: 'SNS 최신화', site: '사이트 확인', biz: '조사 확인', rsi: '건강 재기' });
const OFFICE_DOING = Object.freeze({
  todo: '오늘 처리할 일감과 고객 문의를 다시 읽고 있습니다',
  sns: 'SNS 계정 상태를 이 PC에서 새로 진단하고 있습니다',
  site: '내 사이트와 공개 링크가 살아 있는지 확인하고 있습니다',
  biz: '사업계획서와 조사관 결과를 다시 읽고 있습니다',
  rsi: '시스템 건강 계기판을 다시 재고 있습니다',
});
export const OFFICE_CTA = Object.freeze({ run: 'AI 직원 일 한 번에 최신화', again: '다시 최신화하기', busy: '최신화하는 중' });
/* SNS 진단 도구(tools/lib/계정건강.js)가 계정 줄의 val에 쓰는 판정 */
const SNS_BAD = '건강하지 않음', SNS_WATCH = '지켜볼 것';
/* 시스템 건강의 마지막 무인 실행이 확인을 부르는 상태(rsi-health-model.mjs RUN_ATTENTION과 같다) */
const RSI_ATTENTION = Object.freeze(['끊김', '되돌림중단', '되돌리기실패']);
/* 공모전 마감 임박(contestDday의 block과 같은 7일) */
const CONTEST_SOON_DAYS = 7;

/* 부서 조사관 판(경쟁사, 공모전, 오픈소스)의 셈. research: [{ feature, deptId, snap }].
   ran: 한 번이라도 조사 결과가 있다. 변동과 마감 임박과 새 후보는 그 부서를 함께 돌려 줄을 누르면 그 화면으로 간다 */
export function officeResearch(research, now = Date.now()) {
  const list = Array.isArray(research) ? research.filter(r => isObj(r) && isObj(r.snap) && r.snap.ok !== false && typeof r.deptId === 'string') : [];
  // notRan: 부서에 붙어 있지만 한 번도 돌리지 않은 조사관 수(GPT 검수 GB7)
  const out = { ran: false, notRan: 0, competitors: 0, competitorsDept: null, contests: 0, contestsDept: null, oss: 0, ossDept: null, failed: 0 };
  for (const r of list) {
    // 솔리오가 정본으로 모은 자리(solio)는 새 소식만 센다. 돌리지 않음과 실패는 수집기가 스스로 다시 하고 모은 자료가 말한다(메뉴 정리 2단계 3-8절)
    const s = r.snap, seat = r.deptId === SOLIO_SEAT;
    if (s.broken) { if (!seat) out.failed += 1; continue; }
    if (!seat && ['competitors', 'contests', 'oss'].includes(r.feature) && !s.read) out.notRan += 1;
    if (r.feature === 'competitors') {
      if (s.read) out.ran = true;
      const unseen = Array.isArray(s.state?.unseen) && s.state.unseen.length > 0;
      const n = unseen && Array.isArray(s.read?.changes) ? s.read.changes.length : 0;
      if (n > 0) { out.competitors += n; out.competitorsDept ||= r.deptId; }
    } else if (r.feature === 'contests') {
      if (s.read) out.ran = true;
      let items = [];
      try { items = contestItems(s, 'fit', now); } catch { items = []; }
      const n = items.filter(i => Number.isInteger(i.dday?.days) && i.dday.days >= 0 && i.dday.days <= CONTEST_SOON_DAYS).length;
      if (n > 0) { out.contests += n; out.contestsDept ||= r.deptId; }
    } else if (r.feature === 'oss') {
      if (s.read) out.ran = true;
      const hidden = new Set(Array.isArray(s.list?.hidden) ? s.list.hidden : []);
      const n = s.unseen && Array.isArray(s.read?.fit) ? s.read.fit.filter(c => isObj(c) && !hidden.has(c.id)).length : 0;
      if (n > 0) { out.oss += n; out.ossDept ||= r.deptId; }
    }
    // 다시 조사하는 동안은 앞 실패를 멈춘 조사로 세지 않는다
    if (!seat && s.last?.status === 'failed' && !s.progress) out.failed += 1;
  }
  return out;
}
/* 실제 부서의 조사 소식 가운데 일감 카드가 같은 일을 말하는 것의 열쇠 앞머리(office-competitors-model.mjs, office-oss-model.mjs의 카드 열쇠). 카드가 없는 소식은 빈 글이다 */
function researchCard(c, x) {
  const base = `${x.feature}:${x.deptId}:`;
  if (c === 'competitors') return base + 'read:';
  if (c !== 'failed' || (x.feature !== 'oss' && x.feature !== 'competitors')) return '';
  if (x.snap.broken) return base + 'broken';
  return x.feature === 'oss' ? base + (x.snap.last?.reason === 'ABOUT_EMPTY' ? 'about' : 'fail:') : '';
}

/* 사무실 원클릭의 장면.
   todo: 일감 판({ queue: [{ key, src }], load: { office, backup, bizplan, subs, … } }, 컨트롤러 todoLive). autoReply: 자동 답장 판 목록(부서마다).
   healthOn · health: SNS 상태 방을 볼 수 있고 그 장면(snsHealthView). siteProbe: 사이트 생존 점검 판(siteProbe.snapshot).
   visitsOn · visits: 방문자 분석을 볼 수 있고 그 장면(siteVisitsView). bizplan: 사업계획서 판. research: 부서 조사관 판(officeResearch).
   rsiOn · rsi · rsiRaw: 시스템 건강을 볼 수 있고 그 장면(rsiHealthView)과 본체 판. refreshing: { sns, rsi } 시간 안에 끝나지 않아 아직 최신화 중인 것.
   features: 부서가 열린 조사관의 부서 id({ competitors, contests, oss }). sweep: 사무실 최신화 회차 */
export function buildOfficeCockpit({ todo = null, autoReply = [], replyDept = null, healthOn = false, health = null, siteProbe = null, visitsOn = false, visits = null,
  bizplan = null, research = [], rsiOn = false, rsi = null, rsiRaw = null, refreshing = {}, features = {}, sweep = null, paletteOn = true, firstrunDue = false, otherRunning = null,
  canonEmpty = false, collect = null, now = Date.now() } = {}) {
  const sw = isObj(sweep) ? sweep : { phase: 'idle' };
  const phase = ['running', 'done'].includes(sw.phase) ? sw.phase : 'idle';
  const results = isObj(sw.results) ? sw.results : {};
  const busy = isObj(refreshing) ? refreshing : {};
  const rows = [];

  // 01 오늘 처리할 일감과 고객 문의
  {
    const queue = Array.isArray(todo?.queue) ? todo.queue.filter(i => isObj(i) && typeof i.key === 'string') : [];
    const load = isObj(todo?.load) ? Object.values(todo.load) : [];
    const failed = load.includes('failed'), checking = !todo || load.includes('checking');
    const quote = queue.filter(i => /^quote/.test(i.key)).length, ask = queue.filter(i => i.key.startsWith('ask:')).length;
    const drafts = (Array.isArray(autoReply) ? autoReply : []).reduce((n, s) => { try { return n + (isObj(s) && s.ok !== false ? replyPending(s) : 0); } catch { return n; } }, 0);
    const total = queue.length + drafts;
    const parts = [];
    if (queue.length) parts.push(`대기 일감 ${queue.length}건`);
    if (quote) parts.push(`고객 견적 문의 ${quote}건`);
    if (ask) parts.push(`승인 대기 ${ask}건`);
    if (drafts) parts.push(`보내기 전 답장 초안 ${drafts}건`);
    if (failed) parts.push('일부 일감을 불러오지 못했습니다');
    let tone, word;
    if (total > 0) { tone = 'warn'; word = '확인 필요'; }
    else if (failed) { tone = 'warn'; word = '확인 필요'; }
    else if (checking) { tone = 'idle'; word = '확인 중'; }
    else { tone = 'ok'; word = '모두 처리'; }
    const line = parts.length ? parts.join(', ') : checking ? '일감과 고객 문의를 불러오고 있습니다' : '오늘 손이 갈 일은 다 끝냈습니다';
    // 일감은 없고 보내기 전 답장 초안만 남았으면 일감 카드(답장 초안을 싣지 않는다)가 아니라 초안이 있는 부서의 자동 답장 화면을 연다(아스트라 설계 검토)
    const replyOnly = !queue.length && drafts > 0 && typeof replyDept === 'string' && !!replyDept;
    rows.push({ key: 'todo', tone, word, value: total ? String(total) : '', unit: total ? '건' : '', line,
      open: replyOnly ? { kind: 'office-feature', feature: 'auto-reply', deptId: replyDept } : { kind: 'room', key: 'todo' },
      // 자동 답장 비서가 써 둔 초안은 일감 대기열에 없다. 오늘 목록이 제 줄로 세우게 수와 부서를 함께 준다(한 목록 설계 3-3 ①)
      ...(drafts > 0 && typeof replyDept === 'string' && replyDept ? { replies: { n: drafts, deptId: replyDept } } : {}) });
  }
  // 02 SNS 상태(열린 운영 계정만)
  if (healthOn === true) {
    const h = isObj(health) && health.visible ? health : null;
    const list = Array.isArray(h?.rows) ? h.rows.filter(isObj) : [];
    const judged = list.filter(r => !r.unread), bad = judged.filter(r => r.val === SNS_BAD).length, watch = judged.filter(r => r.val === SNS_WATCH).length;
    let tone = 'idle', word = '확인 전', line = 'SNS 계정 진단을 아직 읽지 못했습니다', bits = [];
    if (h?.problem) { tone = 'warn'; word = '읽지 못함'; line = cleanText(h.say || '진단을 읽지 못했습니다'); bits = [{ text: line, bad: true }]; }
    else if (h) {
      bits = [{ text: judged.length ? `진단한 계정 ${judged.length}개` : '아직 진단할 만큼 숫자가 쌓인 계정이 없습니다', bad: false }, { text: bad ? `건강하지 않은 계정 ${bad}개` : '', bad: true },
        { text: watch ? `지켜볼 계정 ${watch}개` : '', bad: true }, { text: h.stale ? '2일 넘게 새로 진단하지 못했습니다' : '', bad: true }].filter(b => b.text);
      line = bits.map(b => b.text).join(', ');
      if (h.stale) { tone = 'warn'; word = '오래됨'; }
      else if (bad) { tone = 'warn'; word = '확인 필요'; }
      // 지켜볼 계정이 있으면 건강이라 하지 않는다(GPT 검수 GB6)
      else if (watch) { tone = 'warn'; word = '지켜볼 것'; }
      else if (judged.length) { tone = 'ok'; word = '건강'; }
      else { tone = 'idle'; word = '진단 전'; }
    }
    if (busy.sns) { tone = 'run'; word = '최신화 중'; }
    rows.push({ key: 'sns', tone, word, value: judged.length ? String(judged.length) : '', unit: judged.length ? '개 계정' : '', line, bits, open: { kind: 'room', key: 'health' } });
  }
  // 03 방문자와 내 사이트 생존(모든 회원)
  {
    const siteBroken = isObj(siteProbe) && (siteProbe.broken === true || siteProbe.code === 'BROKEN');
    const p = isObj(siteProbe) && siteProbe.ok !== false && !siteBroken ? siteProbe : null;
    const items = Array.isArray(p?.items) ? p.items.filter(isObj) : [];
    const res = items.map(i => (isObj(i.result) ? i.result : null));
    const err = res.filter(r => r?.status === 'error'), soon = res.filter(r => r?.status === 'warn'), unk = res.filter(r => r?.status === 'unknown'), good = res.filter(r => r?.status === 'ok');
    const unchecked = res.filter(r => !r).length;
    // SSL 오류 주소를 접속 오류와 인증서 문제에 함께 세지 않는다. 오류를 일반 접속, 비밀 포함 주소, 인증서 셋으로 가른다
    const isSsl = r => typeof r.reason === 'string' && r.reason.startsWith('SSL_');
    const sslErr = err.filter(isSsl), secretErr = err.filter(r => r.reason === 'SECRET_IN_URL');
    const connErr = err.filter(r => !isSsl(r) && r.reason !== 'SECRET_IN_URL');
    const tls = sslErr.length + soon.filter(isSsl).length;
    const otherSoon = soon.filter(r => !isSsl(r)).length;
    const times = good.map(r => r.ms).filter(ms => Number.isFinite(ms) && ms >= 0);
    const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
    const v = visitsOn === true && isObj(visits) && visits.visible ? visits : null;
    const vBad = !!v && (!!v.problem || !!v.stale);
    const bits = [], put = (text, bad = false) => bits.push({ text, bad });
    if (siteBroken) put('저장한 주소 목록이 손상되어 불러오지 못했습니다', true);
    if (items.length) put(`등록 주소 ${items.length}곳`);
    if (connErr.length) put(`접속 오류 ${connErr.length}곳`, true);
    if (secretErr.length) put(`비밀 포함 주소 ${secretErr.length}곳`, true);
    if (tls) put(`인증서 문제 ${tls}곳`, true);
    if (otherSoon) put(`확인할 곳 ${otherSoon}곳`, true);
    if (unk.length) put(`확인 못함 ${unk.length}곳`);
    if (avg !== null) put(`평균 응답 ${avg.toLocaleString('ko-KR')}ms`);
    if (v) put(v.problem ? '방문자 숫자를 읽지 못했습니다' : v.stale ? '방문자 숫자를 새로 모으지 못했습니다' : '방문자 숫자 최신', vBad);
    const checkedAgo = items.length && Number.isFinite(p?.checkedAt) ? agoWords(p.checkedAt, now) : '';
    if (checkedAgo) put(`확인 ${checkedAgo}`);
    let tone, word;
    if (siteBroken) { tone = 'warn'; word = '목록 손상'; }
    else if (p?.running) { tone = 'run'; word = '확인 중'; }
    else if (!items.length && !v) { tone = 'idle'; word = '등록 전'; }
    else if (err.length || soon.length || vBad) { tone = 'warn'; word = connErr.length ? '접속 오류' : secretErr.length ? '비밀 주소 확인' : sslErr.length ? (sslErr.some(r => r.reason === 'SSL_EXPIRED') ? '인증서 만료' : '인증서 오류') : tls ? '인증서 확인' : '확인 필요'; }
    else if (unk.length) { tone = 'idle'; word = '일부 확인 못함'; }
    else if (unchecked || !items.length) { tone = 'idle'; word = items.length ? '확인 전' : '사이트 등록 전'; }
    else { tone = 'ok'; word = '정상'; }
    const line = bits.length ? bits.map(b => b.text).join(', ') : '자주 확인할 내 사이트 주소를 등록하면 살아 있는지 늘 확인합니다';
    // 처음 한 번 해 두면 되는 일(메뉴 정리 2단계 4-2절): 생존 점검 판을 읽었는데 등록한 주소가 없을 때. 읽지 못한 판은 처음 설정이라 하지 않는다
    const setup = p && !p.running && !items.length
      ? { word: '등록 전', title: '내 사이트 주소 등록하기', short: '잘 열리는지 점검할 때마다 봅니다', line: '주소를 적어 두면 사이트가 잘 열리는지 점검할 때마다 확인합니다', open: { kind: 'room', key: 'visits' }, label: '주소 등록하기' } : null;
    rows.push({ key: 'site', title: v || visitsOn === true ? OFFICE_COCKPIT_TITLE.site : OFFICE_SITE_TITLE_PLAIN, tone, word,
      value: items.length ? `${good.length}/${items.length}` : '', unit: items.length ? '곳 정상' : '', line, bits, unread: !siteBroken && (!p || (items.length > 0 && !Number.isFinite(p.checkedAt))), open: { kind: 'room', key: 'visits' },
      // 응답 없는 주소가 있으면 그 자리에서 다시 확인할 수 있다(4-1절). 단추를 세울지는 생존 점검 다리가 있는 컨트롤러가 정한다
      ...(setup ? { setup } : {}), ...(connErr.length && !p?.running ? { fixable: 'recheck' } : {}) });
  }
  // 04 사업과 실무 조사 최신화
  {
    const r = officeResearch(research, now);
    const b = isObj(bizplan) && bizplan.ok !== false ? bizplan : null;
    const bStatus = b ? bizplanStatus(b) : '';
    const judged = bStatus === '심사 완료', judgesFailed = bStatus === BIZPLAN_JUDGES_FAILED;
    let weak = 0;
    try { weak = b ? bizplanTodoItems(b, now).length : 0; } catch { weak = 0; }
    const ran = r.ran || judged || judgesFailed;
    // 줄 글은 조건 칸(why)에서 짓는다(점검 줄의 조건 표). 조사 소식은 자리마다 칸을 나눈다:
    // 솔리오가 정본으로 모은 자리(solio)와 실제 부서(dept, 조사관마다 한 칸). 칸의 수를 더하면 위 셈(r)과 같다
    const all = Array.isArray(research) ? research : [];
    const atSeat = x => isObj(x) && x.deptId === SOLIO_SEAT;
    const places = [{ from: 'solio', sum: officeResearch(all.filter(atSeat), now) }, ...all.filter(x => isObj(x) && !atSeat(x)).map(x => ({ from: 'dept', x, sum: officeResearch([x], now) }))];
    const cells = [];
    const cell = (c, text, more = {}) => cells.push({ c, text: cleanText(text), ...more });
    if (b?.busy) cell('plan', '사업계획서 심사하는 중', { info: true });
    else if (judged) cell('plan', weak ? `사업계획서 남은 약점 ${weak}곳` : '사업계획서 심사 완료', { info: true });
    else if (judgesFailed) cell('judges', '사업계획서 심사 결과를 내지 못했습니다', { word: '확인 필요' });
    const placed = (c, more) => { for (const p of places) { const n = p.sum[c], card = n && p.x ? researchCard(c, p.x) : ''; if (n) cell(c, WHY_GROUP[c].say(n), { from: p.from, n, ...(card ? { card } : {}), ...more }); } };
    placed('competitors', { word: '변동 있음' });
    placed('contests', { word: '마감 임박' });
    placed('oss', { info: true });
    placed('failed', { word: '확인 필요' });
    placed('notRan', { info: true });
    const news = r.competitors + r.contests + r.oss;
    // 처음 한 번 해 두면 되는 일(메뉴 정리 2단계 4-2절). 한 줄에 여럿이면 이 차례로 하나만 고른다. 자료 모으기와 나라는 수집기 판이 있을 때만 붙는다
    const c = isObj(collect) ? collect : null;
    const first = [
      canonEmpty === true ? { word: '내 가게 정보 비어 있음', title: '내 가게 정보 채우기', short: '네 칸만 적으면 됩니다', line: '내 가게 정보를 채우면 솔리오와 내 AI가 같은 가게 설명을 읽습니다', open: { kind: 'nav', target: 'design' }, label: '내 가게 정보 채우기' } : null,
      c && c.off ? { word: c.needed ? '다시 켜야 함' : '자료 모으기 꺼짐', title: c.needed ? '자료 모으기 다시 켜기' : '자료 모으기 켜기', short: c.needed ? '보내는 내용이 바뀌었습니다' : '지원사업과 경쟁사 소식을 모읍니다',
        line: c.needed ? '보내는 내용이 바뀌어 다시 켜야 합니다' : '켜면 솔리오가 내 가게에 맞는 지원사업과 공모전, 경쟁사 소식, 쓸 만한 오픈소스를 저절로 모읍니다',
        open: { kind: 'collect' }, label: '모은 자료 보기', fixable: 'collect-on' } : null,
      c && c.noCountry ? { word: '나라 고르기 전', title: '시장 수요를 볼 나라 고르기', short: '그 나라의 공개 통계를 모읍니다', line: '나라를 고르면 세계은행 공개 통계로 그 나라의 시장 수요를 모읍니다', open: { kind: 'collect' }, label: '나라 고르기' } : null,
    ].find(Boolean) || null;
    // 처음 한 번 해 둘 일은 줄 글에 따로 말하지 않는다(오늘 목록은 처음 설정 칸에서 줄마다 세운다)
    if (first) cell('first', '', { info: true });
    let tone, word;
    if (!ran && !r.failed) { tone = 'idle'; word = b?.busy ? '심사 중' : '조사 전'; }
    else if (r.competitors || r.contests || judgesFailed || r.failed) { tone = 'warn'; word = r.contests ? '마감 임박' : r.competitors ? '변동 있음' : '확인 필요'; }
    // 열린 조사관 가운데 한 번도 돌리지 않은 곳이 남았으면 사업계획서 심사가 끝났어도 최신이라 하지 않는다(GPT 검수 GB7)
    else if (r.notRan) { tone = 'idle'; word = '조사 전'; }
    // 조사가 한 번 돌았어도 처음 한 번이 남았으면(정본이 비었거나, 자료 모으기가 꺼졌거나 다시 켜야 하거나, 나라를 고르지 않았으면) 최신이라 하지 않고 그 일을 말한다(카본 화면 검수 E1)
    else if (first) { tone = 'idle'; word = first.word; }
    else { tone = 'ok'; word = '최신'; }
    const line = whyText('biz', cells);
    // 솔리오 자리의 소식이면 정본 방의 「모은 자료」를 연다. 실제 부서의 소식은 지금처럼 그 부서를 연다(메뉴 정리 2단계 3-8절)
    const go = (feature, deptId) => (deptId === SOLIO_SEAT ? { kind: 'collect' } : { kind: 'office-feature', feature, deptId });
    const open = r.competitors ? go('competitors', r.competitorsDept)
      : r.contests ? go('contests', r.contestsDept)
        : r.oss ? go('oss', r.ossDept) : { kind: 'room', key: 'bizplan' };
    // 사업계획서를 심사받은 적도 조사한 적도 없을 때만 그 일을 권한다. 안 돌린 조사관이 남은 것은 처음 할 일이 아니다.
    // 심사하는 중이거나 받은 계획서가 확인을 기다리면 다시 올리라고 하지 않는다(확인은 처음 안내의 일감이 말한다, solio-firstrun.mjs)
    const setup = first || (!ran && !r.failed && !b?.busy && !b?.pending ? { word: '조사 전', title: '사업계획서 심사받기', short: 'AI가 읽고 고칠 곳을 짚어 줍니다', line: '계획서를 올리면 AI 심사위원이 읽고 고칠 곳을 짚어 줍니다', open: { kind: 'room', key: 'bizplan' }, label: '' } : null);
    rows.push({ key: 'biz', tone, word, value: news ? String(news) : '', unit: news ? '건 새 소식' : '', line, why: cells, open, ...(setup ? { setup } : {}) });
  }
  // 05 시스템 건강(열린 운영 계정만)
  if (rsiOn === true) {
    const h = isObj(rsi) && rsi.visible ? rsi : null;
    const s = isObj(rsiRaw?.summary) ? rsiRaw.summary : null;
    const first = Array.isArray(h?.rows) ? h.rows[0] : null;
    const waiting = first?.key === 'proposals' && !first.unread && Array.isArray(first.more) ? first.more.filter(m => Array.isArray(m) && m[0] === 'acts' && m[2] === '결정').length : 0;
    const stopped = s?.off === true || s?.paused === true;
    const runs = Array.isArray(s?.runs) ? s.runs.filter(isObj) : [];
    const broken = runs.length && RSI_ATTENTION.includes(runs[0].상태);
    const parts = [];
    let tone = 'idle', word = '확인 전';
    if (!h) parts.push('시스템 건강 기록을 아직 읽지 못했습니다');
    else if (h.problem) { tone = 'warn'; word = '읽지 못함'; parts.push(cleanText(h.say || '시스템 건강 기록을 읽지 못했습니다')); }
    else {
      if (stopped) parts.push('자동 개선이 멈춰 있습니다');
      if (broken) parts.push('마지막 무인 실행이 끊겼습니다');
      if (h.stale) parts.push('계기판을 새로 재지 못했습니다');
      if (h.unchecked) parts.push('원격 기준을 확인하지 못했습니다');
      if (waiting) parts.push(`결정을 기다리는 제안 ${waiting}건`);
      if (!parts.length) parts.push(cleanText(h.say || '자동 개선이 정상으로 돌고 있습니다'));
      if (stopped) { tone = 'warn'; word = '멈춤'; }
      else if (broken) { tone = 'warn'; word = '끊김'; }
      else if (h.stale || h.unchecked) { tone = 'warn'; word = '확인 필요'; }
      else if (waiting) { tone = 'warn'; word = '결정 대기'; }
      else if (s?.latest) { tone = 'ok'; word = '건강'; }
      else { tone = 'idle'; word = '잰 적 없음'; }
    }
    if (busy.rsi) { tone = 'run'; word = '최신화 중'; }
    rows.push({ key: 'rsi', tone, word, value: waiting ? String(waiting) : '', unit: waiting ? '건 결정 대기' : '', line: parts.join(', '), bits: parts.map(text => ({ text, bad: tone === 'warn' })), open: { kind: 'room', key: 'rsi' } });
  }

  const steps = rows.map(r => r.key);
  const stepKey = sweepStepKey({ ...sw, phase }, steps);
  for (const [i, r] of rows.entries()) {
    r.no = String(i + 1).padStart(2, '0');
    r.title = r.title || OFFICE_COCKPIT_TITLE[r.key];
    r.gauge = null;
    const res = results[r.key];
    let swept = false;
    if (stepKey === r.key) { r.tone = 'run'; r.word = '최신화 중'; }
    // 최신화하지 못한 칸은 예전 판이 양호여도 확인 필요다. 시간 안에 끝나지 않아 아직 도는 칸(refreshing)은 「최신화 중」으로 남는다
    else if (res === 'warn' && r.tone !== 'warn' && r.tone !== 'run') { r.tone = 'warn'; r.word = '확인 필요'; swept = true; }
    r.checked = typeof res === 'string';
    r.result = typeof res === 'string' ? res : null;
    r.line = cleanText(r.line);
    if (Array.isArray(r.why)) r.why = whyFinal(r, swept);
    r.aria = cleanText([`${r.no} ${r.title}`, r.word, r.value ? `${r.value}${r.unit ? ' ' + r.unit : ''}` : '', r.line, r.open ? '눌러서 자세히 보기' : ''].filter(Boolean).join(', '));
  }

  const warns = rows.filter(r => r.tone === 'warn').length;
  // 「모두 최신」은 보이는 모든 줄이 실제로 양호일 때만이다(설계 0절 P1-12)
  const allOk = rows.length > 0 && rows.every(r => r.tone === 'ok');
  // 회차는 끝났어도 끝 시간을 넘겨 아직 최신화 중인 줄이 있으면 완료라 하지 않는다(GPT 검수 GB8)
  const stillRunning = phase === 'done' && rows.some(r => r.tone === 'run');
  const progress = sweepProgress(sw, steps);
  const percent = Math.round(progress * 100);
  const now0 = rows.find(r => r.key === stepKey);
  const headline = phase === 'running' ? 'AI 직원 일을 한 번에 최신화하고 있습니다'
    : stillRunning ? '일부 영역을 아직 최신화하고 있습니다'
    : phase === 'done' ? (warns ? `확인이 필요한 영역이 ${warns}곳 남아 있습니다` : allOk ? '모든 영역을 최신으로 확인했습니다' : '최신화를 마쳤습니다')
      : warns ? `확인이 필요한 영역이 ${warns}곳 있습니다`
        : allOk ? '모든 영역이 최신 상태입니다'
          : '오늘 AI 직원 일을 한 번에 최신화합니다';
  const names = { todo: '일감과 고객 문의', sns: 'SNS 상태', site: rows.find(r => r.key === 'site')?.title === OFFICE_SITE_TITLE_PLAIN ? '내 사이트' : '방문자와 내 사이트', biz: '사업 조사', rsi: '시스템 건강' };
  const lead = `${josa(rows.map(r => names[r.key]).join(', '), ['을', '를'])} 한 번에 다시 읽습니다.`;
  const stage = phase === 'running' ? (now0 ? `${now0.no} ${OFFICE_STAGE_WORD[now0.key]}` : '최신화 중') : stillRunning ? '최신화 중' : phase === 'done' ? (allOk && !warns ? SWEEP_STAGE.done : '최신화 완료') : '최신화 전';
  const last = agoWords(sw.lastRunAt, now);
  const foot = phase === 'running' ? OFFICE_DOING[stepKey] || 'AI 직원 일을 최신화하고 있습니다' : last ? `마지막 최신화 ${last}` : '아직 한 번도 최신화하지 않았습니다';
  // 점검실 점검이 도는 동안에는 이 단추를 막고 그 사실을 말한다(GPT 검수 GA10)
  const cta = phase === 'running' ? { label: OFFICE_CTA.busy, busy: true, disabled: true }
    : otherRunning === 'checkup' ? { label: '점검실 점검 중', busy: false, disabled: true }
      : { label: phase === 'done' ? OFFICE_CTA.again : OFFICE_CTA.run, busy: false, disabled: false };
  const f = isObj(features) ? features : {};
  const links = [
    ...(firstrunDue === true ? [{ key: 'firstrun', label: '처음 안내 시작하기', run: { kind: 'room', key: 'todo' } }] : []),
    ...(typeof f.competitors === 'string' && f.competitors ? [{ key: 'competitors', label: '경쟁사', run: { kind: 'office-feature', feature: 'competitors', deptId: f.competitors } }] : []),
    ...(typeof f.contests === 'string' && f.contests ? [{ key: 'contests', label: '공모전 조사관', run: { kind: 'office-feature', feature: 'contests', deptId: f.contests } }] : []),
    ...(typeof f.oss === 'string' && f.oss ? [{ key: 'oss', label: '오픈소스', run: { kind: 'office-feature', feature: 'oss', deptId: f.oss } }] : []),
    // 사업계획서는 모든 회원의 방이다. 04가 조사관으로 가도 콕핏에서 바로 갈 수 있다(설계 2.2절 4, GPT 검수 GB20)
    { key: 'bizplan', label: '사업계획서', run: { kind: 'room', key: 'bizplan' } },
    ...(paletteOn ? [{ key: 'palette', label: '모든 도구 찾기', kbd: 'Ctrl K', run: { kind: 'palette' } }] : []),
  ];
  return {
    visible: true, kind: 'office', steps, phase, step: stepKey ? steps.indexOf(stepKey) : -1, stepKey, progress, percent, stage,
    headline: cleanText(headline), lead: cleanText(lead), foot: cleanText(foot), cta, rows, warns, links, lastRunAt: num0(sw.lastRunAt),
  };
}
