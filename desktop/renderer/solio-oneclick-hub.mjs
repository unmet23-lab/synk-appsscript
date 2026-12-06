/* 솔리오 「원클릭」 통합 허브와 전역 명령 팔레트(Ctrl+K)의 순수 모델(docs/디자인/솔리오_로비리디자인_20261206/설계.md 3절 · 4절). DOM이 없다.
   흩어져 있던 실행 · 진단 · 제작 도구 13개를 세 묶음으로 모으고, 지금 이 계정이 열 수 있는 것만 실시간 상태 한 줄과 함께 세운다.
   자료는 컨트롤러(orb-face.mjs)가 이미 가진 장면과 판에서만 읽고, 새로 묻지 않는다.
   실행(run)은 컨트롤러의 oneclick-run이 받는 꼴이다:
     { kind: 'room', key }                       솔리오 방(사업계획서 · 업무 백업 · 설정 내보내기 · 사무실 하위 방)
     { kind: 'aside', key }                      곁방(내 PC 진단 · 설정 · 내 계정)
     { kind: 'office-feature', feature, deptId } 사무실 부서의 기능 화면을 바로 연다
     { kind: 'office-idea', deptId }             사무실의 아이디어 띵킹을 연다
     { kind: 'nav', target }                     4축 이동(work · oneclick · office · community)
     { kind: 'theme-toggle' }                    라이트와 다크를 바꾼다
   화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */

export const ONECLICK_TITLE = '한 번 누르면 솔리오가 끝까지 해 둡니다.';
export const ONECLICK_EMPTY = '맞는 원클릭이 없습니다. 다른 낱말로 찾아 보세요.';
export const ONECLICK_NEED_DEPT = '부서를 먼저 만듭니다';

/* 4축(머리의 젤리 탭 셋과 오른쪽 위 커뮤니티) */
export const AXIS = Object.freeze([
  Object.freeze({ key: 'work', label: '오늘', keywords: ['오늘', '일감', '할일', 'today', 'todo', 'home', '홈'] }),
  Object.freeze({ key: 'oneclick', label: '원클릭', keywords: ['원클릭', 'oneclick', '도구', 'tools'] }),
  Object.freeze({ key: 'office', label: '사무실', keywords: ['사무실', 'office', '직원', '부서'] }),
  Object.freeze({ key: 'community', label: '커뮤니티', keywords: ['커뮤니티', 'community', '게시판', '글'] }),
]);

/* 사무실 축의 하위 방. 화면의 하위 탭 줄(data-office-subnav)과 팔레트가 같은 이름을 쓴다 */
export const OFFICE_AXIS_PROGS = Object.freeze(['office', 'subs', 'workflows', 'visits', 'health', 'rsi']);
export const OFFICE_SUBNAV_LABEL = Object.freeze({ office: 'AI 직원', subs: '구독', workflows: '워크플로우', visits: '방문자', health: 'SNS 상태', rsi: '시스템 건강' });
const SUBNAV_KEYWORDS = Object.freeze({
  office: ['ai직원', '직원', '사무실', 'office', 'staff', 'agent'],
  subs: ['구독', 'subscription', 'subs', '한도', '남은양'],
  workflows: ['워크플로우', 'workflow', '흐름', '예약'],
  visits: ['방문자', 'visits', '방문', 'analytics'],
  health: ['sns', 'sns상태', '계정건강', 'health'],
  rsi: ['시스템건강', '시스템', 'system', 'rsi'],
});

/* 세 묶음과 13개 도구. need는 열 수 있는 조건의 이름이다(oneclickAllowed가 푼다) */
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
  tool('plan', 'idea', '아이디어 띵킹', '주제를 적으면 AI 직원 둘이 답하고 팀장이 견줘 추천합니다.', { kind: 'office-idea' }, 'idea', ['아이디어 정리', '아이디어', '메모', '기획', '띵킹', 'idea', 'ideas', 'brainstorm']),
  tool('brand', 'branding', '브랜딩 시안', '색과 글꼴, 말투가 다른 브랜드 시안 셋을 만들어 고르게 합니다.', { kind: 'office-feature', feature: 'branding' }, 'office', ['브랜딩 스튜디오', '브랜딩', '브랜드', '로고', '이름', 'brand', 'branding', 'logo']),
  tool('brand', 'homepage', '홈페이지 제작', '참고 사이트를 읽고 첫 화면 초안 둘을 짓습니다.', { kind: 'office-feature', feature: 'homepage' }, 'office', ['홈페이지 초안', '홈페이지', '사이트', '웹사이트', 'homepage', 'website', 'site', 'web']),
  tool('brand', 'auto-reply', '자동 답장 비서', '자주 오는 문의에 보낼 답장을 미리 써 둡니다.', { kind: 'office-feature', feature: 'auto-reply' }, 'office', ['메일 자동 답장', '자동 답장', '자동답장', '답장', '메일', '문의', 'mail', 'email', 'reply']),
  tool('pc', 'backup', '업무 폴더 백업', '바뀐 파일만 골라 드라이브와 클라우드에 둡니다.', { kind: 'room', key: 'backup' }, 'backup', ['백업', '폴더', '드라이브', '클라우드', 'backup', 'drive', 'cloud']),
  // 이름은 오른쪽 레일(solio-side-rail.mjs SIDE_QUICK)과 같은 「PC 보안 진단」이다. 찾기 낱말에는 시작 앱을 그대로 둔다(GPT 검수 GC7)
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

/* 전역 명령 팔레트(Ctrl+K)의 장면.
   hub: buildOneclickHub의 결과(거르지 않은 것). seg: 머리 젤리 탭({ tabs, on }). officeSubnav: 사무실 하위 탭({ items }).
   theme: 지금 테마(light · dark). communityOn: 커뮤니티를 열 수 있다.
   subsOn: 이 계정이 구독 방을 열 수 있다. 사무실 하위 탭이 없는 일반 회원에게도 「구독」으로 가는 길을 둔다(GPT 검수 GA4) */
export function buildCommandPalette({ query = '', hub = null, seg = null, officeSubnav = null, theme = 'light', communityOn = false, subsOn = false } = {}) {
  const items = [];
  const add = (it, order) => items.push({ ...it, label: cleanText(it.label), hint: cleanText(it.hint || ''), order });
  let order = 0;
  // 원클릭 도구
  for (const g of Array.isArray(hub?.groups) ? hub.groups : []) {
    for (const it of g.items) add({ id: 'tool:' + it.key, section: '원클릭', label: it.name, hint: it.status || it.desc, desc: it.desc, run: { ...it.run }, keywords: it.keywords }, order++);
  }
  // 4축 이동
  const tabs = Array.isArray(seg?.tabs) ? seg.tabs : ['work', 'oneclick'];
  for (const a of AXIS) {
    if (a.key === 'community' ? !communityOn : !tabs.includes(a.key)) continue;
    add({ id: 'nav:' + a.key, section: '이동', label: a.label, hint: seg?.on === a.key ? '지금 여기' : '', run: { kind: 'nav', target: a.key }, keywords: a.keywords }, order++);
  }
  // 사무실 하위 방
  for (const s of Array.isArray(officeSubnav?.items) ? officeSubnav.items : []) {
    if (!OFFICE_SUBNAV_LABEL[s.key]) continue;
    add({ id: 'sub:' + s.key, section: '사무실', label: OFFICE_SUBNAV_LABEL[s.key], hint: '사무실', run: { kind: 'room', key: s.key }, keywords: SUBNAV_KEYWORDS[s.key] || [] }, order++);
  }
  if (subsOn && !items.some(it => it.id === 'sub:subs')) add({ id: 'sub:subs', section: '이동', label: OFFICE_SUBNAV_LABEL.subs, hint: '연결한 AI 구독', run: { kind: 'room', key: 'subs' }, keywords: SUBNAV_KEYWORDS.subs }, order++);
  // 화면과 계정
  add({ id: 'theme', section: '화면', label: '화면 테마 바꾸기 (라이트/다크)', hint: theme === 'dark' ? '라이트로 바꿉니다' : '다크로 바꿉니다', run: { kind: 'theme-toggle' }, keywords: ['테마', '다크', '라이트', '어둡게', '밝게', 'theme', 'dark', 'light', 'mode'] }, order++);
  add({ id: 'settings', section: '계정', label: '설정', hint: '', run: { kind: 'aside', key: 'settings' }, keywords: ['설정', '환경설정', 'settings', 'preferences', 'config'] }, order++);
  add({ id: 'account', section: '계정', label: '내 계정', hint: '', run: { kind: 'aside', key: 'account' }, keywords: ['계정', '내계정', '프로필', 'account', 'profile'] }, order++);
  const q = normalizeQuery(query);
  const scored = items.map(it => ({ it, s: toolScore(it, q) })).filter(x => x.s > 0);
  scored.sort((a, b) => b.s - a.s || a.it.order - b.it.order);
  const list = scored.map(({ it }) => { const { order: _o, ...rest } = it; return rest; });
  return { query: String(query ?? ''), items: list, empty: list.length === 0, emptyText: ONECLICK_EMPTY };
}
