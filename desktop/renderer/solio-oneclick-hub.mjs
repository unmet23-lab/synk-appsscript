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
export const ONECLICK_EMPTY = '맞는 원클릭이 없습니다. 다른 낱말로 찾아 보세요.';
export const ONECLICK_NEED_DEPT = '부서를 먼저 만듭니다';

/* 2축(머리의 젤리 탭 둘)과 오른쪽 위 커뮤니티(2026-12-06 유호님 최종: 시안 A 2축 통합 구조).
   원클릭은 솔리오에 들어오면 서는 첫 화면이고, 사무실은 일감 확인 · 사업계획서 · AI 직원 · 운영 방을 하위 탭으로 묶는다.
   옛 「오늘」(work)은 사무실의 「일감 확인」으로 옮겼다. 팔레트와 옛 단축은 nav work를 그대로 보내도 되고, 컨트롤러가 일감 확인으로 연다 */
export const AXIS = Object.freeze([
  Object.freeze({ key: 'oneclick', label: '원클릭', keywords: ['원클릭', 'oneclick', '점검', '한번에', '홈', 'home', '도구', 'tools'] }),
  Object.freeze({ key: 'office', label: '사무실', keywords: ['사무실', 'office', '직원', '부서', '팀'] }),
  Object.freeze({ key: 'community', label: '커뮤니티', keywords: ['커뮤니티', 'community', '게시판', '글'] }),
]);
export const AXIS_TABS = Object.freeze(['oneclick', 'office']);

/* 사무실 축의 하위 방. 화면의 하위 탭 줄(data-office-subnav)과 팔레트가 같은 이름을 쓴다.
   일감 확인(todo)과 사업계획서(bizplan)는 모든 회원에게 열리고, 나머지는 그 방을 볼 계정에만 선다 */
export const OFFICE_ROOM_PROGS = Object.freeze(['office', 'workflows', 'visits', 'health', 'rsi']);
export const OFFICE_AXIS_PROGS = Object.freeze(['todo', 'bizplan', ...OFFICE_ROOM_PROGS]);
export const OFFICE_SUBNAV_LABEL = Object.freeze({ todo: '일감 확인', bizplan: '사업계획서', office: 'AI 직원', subs: '구독', workflows: '워크플로우', visits: '방문자', health: 'SNS 상태', rsi: '시스템 건강' });
const SUBNAV_KEYWORDS = Object.freeze({
  todo: ['일감확인', '일감', '할일', '오늘', 'todo', 'today', '처리'],
  bizplan: ['사업계획서', '계획서', 'bizplan', 'plan'],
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
export function buildCommandPalette({ query = '', hub = null, seg = null, officeSubnav = null, theme = 'light', communityOn = false, subsOn = false, motifable = false } = {}) {
  const items = [];
  const add = (it, order) => items.push({ ...it, label: cleanText(it.label), hint: cleanText(it.hint || ''), order });
  let order = 0;
  // 원클릭 도구
  for (const g of Array.isArray(hub?.groups) ? hub.groups : []) {
    for (const it of g.items) add({ id: 'tool:' + it.key, section: '원클릭', label: it.name, hint: it.status || it.desc, desc: it.desc, run: { ...it.run }, keywords: it.keywords }, order++);
  }
  // 축 이동
  const tabs = Array.isArray(seg?.tabs) ? seg.tabs : [...AXIS_TABS];
  for (const a of AXIS) {
    if (a.key === 'community' ? !communityOn : !tabs.includes(a.key)) continue;
    add({ id: 'nav:' + a.key, section: '이동', label: a.label, hint: seg?.on === a.key ? '지금 여기' : '', run: { kind: 'nav', target: a.key }, keywords: a.keywords }, order++);
  }
  // 사무실 하위 방
  for (const s of Array.isArray(officeSubnav?.items) ? officeSubnav.items : []) {
    // 사업계획서는 원클릭 묶음의 「사업계획서 심사」가 이미 같은 방을 연다
    if (!OFFICE_SUBNAV_LABEL[s.key] || s.key === 'bizplan') continue;
    add({ id: 'sub:' + s.key, section: '사무실', label: OFFICE_SUBNAV_LABEL[s.key], hint: '사무실', run: { kind: 'room', key: s.key }, keywords: SUBNAV_KEYWORDS[s.key] || [] }, order++);
  }
  if (subsOn && !items.some(it => it.id === 'sub:subs')) add({ id: 'sub:subs', section: '이동', label: OFFICE_SUBNAV_LABEL.subs, hint: '연결한 AI 구독', run: { kind: 'room', key: 'subs' }, keywords: SUBNAV_KEYWORDS.subs }, order++);
  if (motifable) {
    add({ id: 'tool:motif', section: '원클릭', label: '내 모티프', hint: '성격 카테고리, 나 설명서, AI 원클릭 연결', desc: '성격 카테고리, 나 설명서, AI 원클릭 연결을 관리합니다.', run: { kind: 'room', key: 'motif' }, keywords: ['모티프', '내모티프', '성격', '나설명서', 'mcp', 'ai연결', 'motif', 'persona'] }, order++);
  }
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

/* ── 원클릭 콕핏(2026-12-06 유호님 최종 지시, 시안 A 2열 콕핏) ──
   왼쪽은 원형 계기판과 단 하나의 주 실행 단추, 오른쪽은 함께 점검하는 네 영역(01 PC · 02 백업 · 03 AI 구독 · 04 최신 유지)이다.
   이 함수는 DOM 없이 지금 판(PC 진단 · PC 사양 · 백업 · 구독 · 업데이트)과 한 번에 점검(sweep)의 상태로 장면 하나를 짓는다.
   읽지 못한 판은 「점검 전」으로 두고 양호로 세지 않는다. 화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */
import { startupGroup } from './pc-audit-model.mjs';
import { ORDER as SUB_ORDER, accountState, balance } from './subscriptions-model.mjs';
import { SOLIO_TODAY_NAMES } from './solio-today.mjs';

export const SWEEP_STEPS = Object.freeze(['pc', 'backup', 'ai', 'update']);
export const COCKPIT_TITLE = Object.freeze({ pc: '내 PC 점검과 정리', backup: '업무 파일 자동 백업', ai: 'AI 구독과 남은 한도', update: '앱과 설정 최신 유지' });
export const SWEEP_STAGE = Object.freeze({ idle: '점검 전', pc: '01 PC 점검', backup: '02 파일 백업', ai: '03 구독 확인', update: '04 최신 확인', done: '모두 최신', doneWarn: '점검 완료' });
const SWEEP_DOING = Object.freeze({
  pc: '보안 설정과 시작 앱, 저장 공간을 살피고 있습니다',
  backup: '업무 파일 백업을 확인하고 있습니다',
  ai: '연결한 AI 구독의 남은 한도를 다시 읽고 있습니다',
  update: 'PC 앱과 자동 백업의 새 판을 확인하고 있습니다',
});
// 주 단추가 실제로 하는 일만 약속한다. PC 앱 새 판은 확인만 하고 내려받거나 설치하지 않는다(GPT 검수 GB8 · GC1).
// 안내는 이 PC에서 누르면 실제로 도는 일에 맞춘다: 비우기가 켜졌는지, 백업을 부탁할 수 있는지, 백업이 열렸는지(GPT 2차 검수 GC1)
export const COCKPIT_LEADS = Object.freeze({
  free: 'PC 점검, 공간 정리와 파일 백업, 구독 한도, 새 판 확인을 한 번에 합니다.',
  backup: 'PC 점검, 파일 백업, 구독 한도, 새 판 확인을 한 번에 합니다.',
  status: 'PC 점검, 백업 상태, 구독 한도, 새 판 확인을 한 번에 합니다.',
  plain: 'PC 점검, 구독 한도, 새 판 확인을 한 번에 합니다.',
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
/* 구독 한도가 적다고 보는 남은 %. 구독 모델(subscriptions-model.mjs gaugeLevel low)과 오른쪽 팀 카드(solio-side-rail.mjs LOW_LEFT)와 같다(GPT 2차 검수 GB10) */
export const SUB_LOW_LEFT = 10;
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
   이름은 오른쪽 팀 카드(solio-side-rail.mjs sideSubs)와 같은 SOLIO_TODAY_NAMES다(GPT는 Codex, GPT 검수 GC5).
   막대는 지금 쓸 수 있는 계정 가운데 가장 넉넉한 것을 보인다. 다른 기기에 로그인한 계정(away), 본체가 쓸 수 없다고 한 계정,
   초기화가 지나 어림만 남은 값(projected · guess)은 고르지 않는다(GPT 검수 GB4).
   쓸 수 있는 계정 가운데 하나라도 한도가 적으면 low와 그 남은 %(lowPct)를 남긴다(GPT 검수 GC4).
   크레딧 구독은 구독 모델의 잔액 부족(state low)을 따르고 남은 크레딧(credits)을 남긴다(GPT 검수 GB5) */
export function cockpitSubs(snapshot, now = Date.now()) {
  const rows = Array.isArray(snapshot?.rows) ? snapshot.rows.filter(isObj) : [];
  const checkAt = num0(snapshot?.check?.at);
  const out = [];
  for (const svc of SUB_ORDER) {
    const mine = rows.filter(r => r.service === svc);
    if (!mine.length) continue;
    let best = null, lowPct = null, relogin = false, error = false, credit = false, credits = null, lowCredit = false, pctAccounts = 0;
    for (const r of mine) {
      let a = null;
      try { a = accountState(r, now, checkAt); } catch { a = null; }
      if (!a) continue;
      if (a.state === 'login') relogin = true;
      if (a.state === 'error') error = true;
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
      barPct: lowPct !== null ? lowPct : best, accounts: pctAccounts, multiLow });
  }
  return out;
}
/* 서비스 하나를 말로: 막대가 낭독기에서 숨으므로 03 줄의 이름에 모두 싣는다(GPT 검수 GB10) */
function subWords(s) {
  if (s.relogin) return s.pct !== null ? `${s.name} ${Math.round(s.pct)}%, 다른 계정 다시 로그인 필요` : `${s.name} 다시 로그인 필요`;
  if (s.credit) return s.lowCredit ? `${s.name} 크레딧 ${Math.round(s.credits ?? 0)} 남음, 부족` : `${s.name} 크레딧 ${Math.round(s.credits ?? 0)} 남음`;
  if (s.pct === null) return s.error ? `${s.name} 확인 필요` : `${s.name} 확인 전`;
  if (s.multiLow) return `${s.name} ${Math.round(s.lowPct)}%, 계정 ${s.accounts}개 중 최저, 가장 넉넉한 계정 ${Math.round(s.pct)}%`;
  return `${s.name} ${Math.round(s.barPct ?? s.pct)}%`;
}

/* 한 번에 점검의 진행. sweep: { phase: idle · running · done, step(지금 도는 칸 0~3), results({ pc: done · warn · skip … }), lastRunAt } */
export function sweepProgress(sweep) {
  const s = isObj(sweep) ? sweep : {};
  if (s.phase === 'done') return 1;
  if (s.phase !== 'running') return 0;
  const done = SWEEP_STEPS.filter(k => isObj(s.results) && typeof s.results[k] === 'string').length;
  return Math.max(0, Math.min(1, done / SWEEP_STEPS.length));
}

/* 원클릭 콕핏의 장면.
   pcAudit: PC 보안과 시작 앱 진단 판. pcProfile: 이 PC 사양 판(rooms.pcSnapshot). pcOn: 진단 곁방을 열 수 있다. backupOn: 백업 방을 열 수 있다.
   backup · backupRaw: 백업 방 장면과 원클릭 판. subs: 구독 판(sol.snapshot). subsOn: 구독 방을 열 수 있다.
   update: PC 앱 업데이트 판(rooms.updateSnapshot). version: 지금 앱 판(rooms.envSnapshot().version). exportable: 설정 내보내기를 열 수 있다.
   sweep: 한 번에 점검의 상태. reduced: 움직임 줄이기 */
export function buildOneclickCockpit({ pcAudit = null, pcProfile = null, pcOn = false, backupOn = false, backup = null, backupRaw = null, subs = null, subsOn = false,
  update = null, version = '', exportable = false, motifable = false, sweep = null, paletteOn = true, subsError = false, subsLive = true, firstrunDue = false, now = Date.now() } = {}) {
  const sw = isObj(sweep) ? sweep : { phase: 'idle' };
  const phase = ['running', 'done'].includes(sw.phase) ? sw.phase : 'idle';
  const results = isObj(sw.results) ? sw.results : {};
  const stepKey = phase === 'running' ? SWEEP_STEPS[Math.max(0, Math.min(3, Number(sw.step) || 0))] : null;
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

  // 01 내 PC 점검과 정리
  {
    const audit = cockpitAudit(pcAudit), drive = cockpitDrive({ backupRaw: raw, pcProfile, now });
    const warn = !!audit && (audit.bad > 0 || audit.caution > 0);
    // 확인하지 못한 항목이 있으면 양호라 하지 않는다(GPT 검수 GB1). 보안과 시작 앱 가운데 한쪽만 왔으면 「일부 확인」이다(GPT 2차 검수 GB7)
    const blind = !!audit && audit.blind > 0;
    const partial = !!audit && !audit.complete;
    const parts = [];
    if (audit?.security) {
      parts.push(audit.bad ? `보안 항목 ${audit.bad}건 확인 필요` : audit.secBlind ? '일부 보안 항목 미확인' : '보안 항목 양호');
      if (audit.bad && audit.secBlind) parts.push('일부 보안 항목 미확인');
    }
    if (audit?.startup) {
      parts.push(audit.caution ? `주의할 시작 앱 ${audit.caution}개` : audit.heavy ? `무거운 시작 앱 ${audit.heavy}개` : audit.stBlind ? '시작 앱 일부 미확인' : '시작 앱 정상');
      if ((audit.caution || audit.heavy) && audit.stBlind) parts.push('시작 앱 일부 미확인');
    }
    // 「비울 수 있음」은 누르면 실제로 비우는 PC에서만 쓴다. 세기만 하는 PC(off)나 아직 백업을 부탁할 수 없는 PC는 후보만 알린다(GPT 2차 검수 GB1)
    if (reclaim >= GBYTE / 10) parts.push(freesOnPress ? (capped ? `정리 후보 ${freeInfo.count}곳, 한 번에 100곳까지 정리 가능` : `${gbWords(reclaim)} 비울 수 있음`) : `정리 후보 ${gbWords(reclaim)} 확인`);
    const line = parts.length ? parts.join(', ') : pcOn || backupOn ? '보안 설정과 시작 앱, 저장 공간을 살핍니다' : '이 PC에서는 아직 진단을 열 수 없습니다';
    // 비운 뒤 눈금은 드라이브가 하나뿐이고 지금 비울 수 있을 때만 그린다. 후보 합계는 PC 전체라 드라이브별로 나눌 수 없다(GPT 2차 검수 GB5)
    const gauge = drive ? { kind: 'line', pct: Math.round((drive.free / drive.size) * 1000) / 10,
      mark: canFreeNow && !capped && drive.count === 1 ? Math.round((Math.min(drive.size, drive.free + reclaim) / drive.size) * 1000) / 10 : null,
      label: `${drive.letter} 드라이브 전체 ${gbWords(drive.size)}` } : null;
    rows.push({ key: 'pc', tone: warn || blind ? 'warn' : partial ? 'idle' : audit ? 'ok' : 'idle', word: warn ? '확인 필요' : blind ? '일부 미확인' : partial ? '일부 확인' : audit ? '양호' : '점검 전',
      value: drive ? String(Math.round(drive.free / GBYTE)) : '', unit: drive ? 'GB 여유' : '', line, gauge, partial,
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
    rows.push({ key: 'backup', tone, word, value: backupOn && folders ? String(folders) : '', unit: backupOn && folders ? '개 폴더' : '', line: cleanText(parts.join(', ')), gauge: null,
      open: backupOn ? { kind: 'room', key: 'backup' } : null, installed, ready, waiting, lastFailed });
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
    const tone = empty ? (empty === 'error' ? 'warn' : 'idle') : relogin.length || low.length || err.length ? 'warn' : unchecked.length ? 'idle' : 'ok';
    const word = empty ? EMPTY_WORD[empty] : relogin.length ? '재로그인' : low.length ? '한도 적음' : err.length ? '확인 필요' : unchecked.length ? '확인 전' : '양호';
    // 막대는 셋만 보이되 문제 있는 서비스를 앞에 세워 넷째 서비스의 문제도 눈에 띄게 한다(GPT 2차 검수 GB3)
    const sore = s => s.relogin || s.error || s.low;
    const shown = [...list.filter(sore), ...list.filter(s => !sore(s))].slice(0, 3);
    let value = '', unit = '';
    if (lowPctItem) { value = String(Math.round(lowPctItem.lowPct)); unit = `% ${lowPctItem.name} 남음`; }
    else if (lowCreditItem) { value = String(Math.max(0, Math.round(lowCreditItem.credits ?? 0))); unit = `${lowCreditItem.name} 크레딧`; }
    else if (lowestItem) { value = String(Math.round(lowestItem.pct)); unit = `% ${lowestItem.name} 남음`; }
    else if (list.length) { value = String(list.length); unit = '개 연결'; }
    const checked = agoWords(subs?.check?.at, now);
    const multi = list.filter(s => s.multiLow);
    const line = empty === 'none' ? (subsOn ? '연결한 AI 구독이 없습니다. 눌러서 연결합니다' : '구독 자료를 아직 읽지 못했습니다')
      : empty === 'loading' ? '연결한 AI 구독을 불러오고 있습니다'
        : empty === 'error' ? '구독 자료를 읽지 못했습니다. 눌러서 다시 확인합니다'
          : empty ? '구독 자료를 아직 읽지 못했습니다'
            : [`${list.map(s => s.name).join(', ')} 연결`, relogin.length ? `${relogin.map(s => s.name).join(', ')} 다시 로그인 필요` : '',
              ...multi.map(s => `${s.name} 계정 ${s.accounts}개 중 최저 ${Math.round(s.lowPct)}%`), checked ? `확인 ${checked}` : ''].filter(Boolean).join(', ');
    rows.push({ key: 'ai', tone, word, value, unit,
      line: cleanText(line), gauge: list.length ? { kind: 'bars', items: shown.map(s => ({ key: s.key, name: s.name, pct: s.barPct ?? s.pct, relogin: s.relogin, low: s.low, credit: s.credit, credits: s.credits, ...(s.multiLow ? { multiLow: true, accounts: s.accounts } : {}) })) } : null,
      spoken: list.map(subWords).join(', '),
      open: subsOn ? { kind: 'room', key: 'subs' } : null, unchecked: unchecked.length });
  }
  // 04 앱과 설정 최신 유지
  {
    const u = isObj(update) ? update : null, ust = u?.state || '';
    const cur = verText(u?.currentVersion) || verText(version), latest = verText(u?.latestVersion);
    const appNew = ['available', 'downloading', 'ready'].includes(ust);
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
    const tone = appNew || partNew ? 'warn' : failed ? 'warn' : checking ? 'run' : ust === 'current' && !feedUnknown ? 'ok' : 'idle';
    const word = appNew || partNew ? '업데이트 필요' : failed ? '확인 실패' : checking ? '확인 중' : ust === 'current' && !feedUnknown ? '최신' : ust === 'disabled' ? '직접 관리' : '확인 전';
    const parts = [appNew ? `PC 앱 새 판${latest ? ` ${latest}` : ''} 있음` : ust === 'error' ? '업데이트 확인 실패' : cur ? `PC 앱 ${cur}${ust === 'current' ? ' 최신' : ''}` : '',
      partNew ? `자동 백업 새 판 ${feedVer} 있음` : feedFailed ? `자동 백업 ${engineVer}, 새 판 확인 실패` : feedUnknown ? `자동 백업 ${engineVer}, 새 판 확인 전` : engineWatch ? `자동 백업 ${engineVer}` : ''].filter(Boolean);
    rows.push({ key: 'update', tone, word, value: cur, unit: cur ? '현재 판' : '', line: cleanText(parts.join(', ') || '솔리오와 자동 백업의 새 판을 확인합니다'), gauge: null,
      open: { kind: 'aside', key: 'settings', focus: 'update' } });
  }

  // 한 번에 점검의 결과를 줄에 얹는다. 지금 도는 줄은 「점검 중」, 끝낸 줄은 결과(경고면 확인 필요).
  // 「완료」로 올리는 것은 진단을 마친 01 PC뿐이다. 연결 전 구독, 시작 전 · 기다리는 백업, 확인 전 업데이트는 그대로 둔다(GPT 검수 GB3 · GC3)
  for (const [i, r] of rows.entries()) {
    r.no = String(i + 1).padStart(2, '0');
    r.title = COCKPIT_TITLE[r.key];
    const res = results[r.key];
    if (stepKey === r.key) { r.tone = 'run'; r.word = '점검 중'; }
    // 점검이 확인하지 못한 칸은 예전 판이 양호여도 확인 필요로 둔다(GPT 2차 검수 GA2 · GA5 · GA6).
    // 점검 뒤에 그 칸의 자료가 새로 와서 정상이 되면 컨트롤러(orb-face.mjs sweepShown)가 그 경고를 걷어 이 판에 넘기지 않는다(GPT 3차 검수 GB8)
    else if (res === 'warn' && r.tone !== 'warn' && r.tone !== 'off') { r.tone = 'warn'; r.word = '확인 필요'; }
    // 01도 보안과 시작 앱이 다 오지 않았으면(일부 확인) 완료로 올리지 않는다(GPT 2차 검수 GB7)
    else if (res === 'done' && r.tone === 'idle' && r.key === 'pc' && !r.partial) { r.tone = 'ok'; r.word = '완료'; }
    r.checked = typeof res === 'string';
    r.line = cleanText(r.line);
    r.aria = cleanText([`${r.no} ${r.title}`, r.word, r.value ? `${r.value}${r.unit ? ' ' + r.unit : ''}` : '', r.spoken || '', r.line, r.open ? '눌러서 자세히 보기' : ''].filter(Boolean).join(', '));
    delete r.spoken; delete r.partial;
  }

  const warns = rows.filter(r => r.tone === 'warn').length;
  // 「모두 최신」은 네 영역이 모두 실제로 양호일 때만이다(GPT 검수 GB3 · GC3)
  const allOk = rows.every(r => r.tone === 'ok');
  const progress = sweepProgress(sw);
  const percent = Math.round(progress * 100);
  // 머리글은 네 영역 가운데 경고인 곳의 수를 세고, 누르면 실제로 하는 일만 약속한다. 백업이 열리지 않은 계정에는 백업을 말하지 않는다(GPT 3차 검수 GD1 · GD2)
  const headline = phase === 'running' ? '한 번에 점검하고 있습니다'
    : phase === 'done' ? (warns ? `확인이 필요한 영역이 ${warns}곳 남아 있습니다` : allOk ? '모든 영역을 최신으로 확인했습니다' : '확인을 마쳤습니다')
      : warns ? `확인이 필요한 영역이 ${warns}곳 있습니다`
        : canFreeNow ? (capped ? '임시 파일 정리와 백업까지 한 번에' : `${gbWords(reclaim)} 비우고 백업까지 한 번에`)
          : allOk ? '모든 항목이 최신 상태입니다'
            : !backupOn ? 'PC 점검과 AI 구독을 한 번에 확인합니다'
              : !ready ? 'PC 점검, 백업 상태, 구독을 한 번에 확인합니다'
                : 'PC 점검부터 백업, 구독까지 한 번에';
  const stage = phase === 'running' ? SWEEP_STAGE[stepKey] : phase === 'done' ? (allOk && !warns ? SWEEP_STAGE.done : SWEEP_STAGE.doneWarn) : SWEEP_STAGE.idle;
  const last = agoWords(sw.lastRunAt, now);
  const foot = phase === 'running' ? SWEEP_DOING[stepKey] : last ? `마지막 확인 ${last}` : '아직 한 번도 점검하지 않았습니다';
  // 단추는 누르면 실제로 도는 일을 말한다. 완료 뒤에도 같은 일이 다시 돈다(GPT 2차 검수 GB1)
  const again = phase === 'done';
  const cta = phase === 'running' ? { label: COCKPIT_CTA.busy, busy: true, disabled: true }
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
    visible: true, phase, step: stepKey ? SWEEP_STEPS.indexOf(stepKey) : -1, stepKey, progress, percent, stage,
    headline: cleanText(headline), lead, foot: cleanText(foot), cta, rows, warns, links,
    // 지금 누르면 실제로 부탁하는 일. 한 번에 점검이 누른 순간의 약속으로 담아 둔다(Fable 설계 검토 P1-3)
    actions: { backup: ready, free: freesOnPress },
    lastRunAt: num0(sw.lastRunAt),
  };
}
