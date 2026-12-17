/* 솔리오 「커스텀」 축(2026-12-07, 2026-12-08부터 4축: 점검실 | 사무실 | 디자인실 | 커스텀)의 순수 모델. DOM이 없다.
   손님이 고른 방과 도구만 세로 목록 한 장에 모으고, 컨트롤러(orb-face.mjs)가 이미 가진 장면(점검실 콕핏, 사무실 콕핏, 원클릭 허브, 사무실 방 줄, 사업계획서 판)에서
   실시간 한 줄과 상태 낱말을 채운다. 새로 묻지 않는다.
   저장된 열쇠 배열은 손님의 원본이다. 지금 이 계정 · 이 PC에서 잠시 열리지 않는 항목(아직 읽는 중인 사무실 판, 다른 PC의 백업 방 따위)은
   화면(items)에서만 빼고 원본에서는 지우지 않는다. 편집 함수도 보이지 않는 열쇠를 그 자리에 그대로 둔다(모두 해제만 빈 배열이다).
   실행(run)은 원클릭 허브와 같은 꼴이다(solio-oneclick-hub.mjs 머리 주석). 화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */
import { PRODUCT_MENU_ITEMS } from './products/menu.generated.mjs';
import { bizplanStatus, BIZPLAN_JUDGES_FAILED, cleanText, normalizeQuery, ONECLICK_NEED_DEPT, COCKPIT_CTA, OFFICE_CTA } from './solio-oneclick-hub.mjs';

export const CUSTOM_MENU_TITLE = '커스텀 목록';
export const CUSTOM_MENU_LEAD_EMPTY = '자주 쓰는 방과 도구만 골라 한 줄로 모아 둡니다.';
export const customMenuLead = n => (n > 0 ? `원하는 항목 ${n}개만 모아 바로 엽니다.` : CUSTOM_MENU_LEAD_EMPTY);
export const customMenuFanDesc = n => (n > 0 ? `선택한 항목 ${n}개` : '');
export const CUSTOM_MENU_ERROR = '설정을 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
export const CUSTOM_MENU_TEXT = Object.freeze({
  tab: '커스텀', subnavLabel: '커스텀의 방', subnavFirst: '커스텀 목록', title: CUSTOM_MENU_TITLE,
  edit: '목록 편집', done: '편집 완료', clear: '모두 해제', dept: '대상 부서', chosen: '선택한 항목', pick: '항목 고르기',
  emptyHint: '아래에서 원하는 항목을 눌러 추가합니다.', search: '항목 이름으로 찾기', noMatch: '일치하는 항목이 없습니다.',
  up: '위로 이동', down: '아래로 이동', remove: '목록에서 빼기', selected: '선택됨', add: '추가', all: '모든 도구 찾기', kbd: 'Ctrl K', error: CUSTOM_MENU_ERROR,
});

export const CUSTOM_MENU_GROUPS = Object.freeze([
  Object.freeze({ key: 'checkup', label: '점검실' }),
  Object.freeze({ key: 'office', label: '사무실' }),
  Object.freeze({ key: 'design', label: '디자인실' }),
  Object.freeze({ key: 'tools', label: '실무 도구' }),
  Object.freeze({ key: 'rest', label: '휴식' }),
  Object.freeze({ key: 'app', label: '앱과 계정' }),
]);
const item = (group, key, label, desc, run, need, keywords = []) => Object.freeze({ key, group, label, desc, run: Object.freeze(run), need, keywords: Object.freeze(keywords) });
export const CUSTOM_MENU_CATALOG = Object.freeze([
  item('checkup', 'oneclick', '점검실 원클릭', 'PC 점검, 백업, AI 구독과 도구를 한 번에 확인합니다.', { kind: 'room', key: 'oneclick' }, 'member', ['점검실', '원클릭', '점검', 'oneclick', 'checkup']),
  item('checkup', 'pc', '내 PC 진단', '보안 설정, 시작 앱, 비밀키 위생과 저장 공간을 살핍니다.', { kind: 'aside', key: 'pc' }, 'pc', ['pc', '보안', '진단', '시작앱', '비밀키']),
  item('checkup', 'backup', '업무 백업', '보호 폴더의 백업 상태와 공간 정리를 확인합니다.', { kind: 'room', key: 'backup' }, 'backup', ['백업', 'backup', '폴더']),
  item('checkup', 'subs', '구독과 정산', '연결한 AI 구독의 남은 한도와 결제, 영수증을 확인합니다.', { kind: 'room', key: 'subs' }, 'member', ['구독', '정산', '결제', '영수증', 'subs']),
  item('checkup', 'workflows', '협업 흐름', 'AI 도구 연결 상태, 협업 지도와 예약 작업을 관리합니다.', { kind: 'room', key: 'workflows' }, 'workflows', ['협업', '워크플로우', 'workflow', '예약']),
  item('office', 'office-oneclick', '사무실 원클릭', '일감, SNS, 사이트와 사업 조사를 한 번에 최신화합니다.', { kind: 'room', key: 'office-oneclick' }, 'member', ['사무실', '원클릭', '최신화']),
  item('office', 'todo', '일감 확인', '오늘 처리할 일감과 고객 문의를 순서대로 봅니다.', { kind: 'room', key: 'todo' }, 'member', ['일감', '할일', '오늘', 'todo', '문의']),
  item('office', 'office', 'AI 직원', '부서별 AI 직원과 대화하고 업무를 맡깁니다.', { kind: 'room', key: 'office' }, 'office', ['직원', '부서', 'office', 'ai']),
  item('office', 'bizplan', '사업계획서', '사업계획서를 심사하고 개선점을 정리합니다.', { kind: 'room', key: 'bizplan' }, 'member', ['사업계획서', '계획서', '심사', 'bizplan']),
  item('office', 'health', 'SNS 상태', '운영 중인 SNS 계정의 진단 상태를 확인합니다.', { kind: 'room', key: 'health' }, 'health', ['sns', '계정', 'health']),
  item('office', 'visits', '방문자와 사이트', '내 사이트 생존 상태와 방문자 유입을 확인합니다.', { kind: 'room', key: 'visits' }, 'visits', ['방문자', '사이트', 'visits']),
  item('office', 'rsi', '시스템 건강', '자동화 시스템 가동 상태와 승인 대기 제안을 봅니다.', { kind: 'room', key: 'rsi' }, 'rsi', ['시스템', 'rsi']),
  // 솔리오 치프 1단계(2026-12-08): 목표 한 줄로 부서 실무 기능을 묶어 돌리고 결과를 한 장으로 정리한다(orb-face.mjs openTalk('chief')). 치프 다리가 있는 PC에서만 고를 수 있다
  item('office', 'chief', '솔리오 치프', '목표 한 줄로 부서 실무 기능을 조합해 실행하고 결과를 한 장으로 정리합니다.', { kind: 'room', key: 'chief' }, 'chief', ['치프', 'chief', '목표', '요약', '실행']),
  // 가게 숏폼 제작 1단계(2026-12-08): 가게 마스코트와 매장 사진으로 15초 세로 홍보 영상을 만든다(orb-face.mjs openTalk('shortform')). 숏폼 다리가 있는 PC에서만 고를 수 있다
  item('office', 'shortform', '가게 숏폼 제작', '가게 마스코트와 매장 사진으로 15초 세로 홍보 영상을 만들고 글자를 바로 고칩니다.', { kind: 'room', key: 'shortform' }, 'shortform', ['숏폼', '영상', '마스코트', '가게', '홍보', 'shortform']),
  // 디자인실(2026-12-08, docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 3.1절): 설치판 모든 회원에게 열린다
  item('design', 'design-studio', '디자인 스튜디오', '사업계획서 정본으로 랜딩, 웹 앱, 모바일과 슬라이드 시안을 만듭니다.', { kind: 'room', key: 'design-studio' }, 'member', ['디자인', '스튜디오', '시안', 'design', 'studio']),
  item('design', 'design-canon', '사업계획서 정본', '전 기능이 참고하는 사업 본질과 브랜드 취향을 정리합니다.', { kind: 'room', key: 'design-canon' }, 'member', ['정본', '사업계획서', '기준', 'canon']),
  item('design', 'design-brand', '브랜드 키트', '정본을 바탕으로 브랜드 색, 글꼴과 말투를 확정합니다.', { kind: 'room', key: 'design-brand' }, 'member', ['브랜드', '키트', '색', '글꼴', 'brand']),
  item('design', 'design-refs', '참고 디자인', '사업 결에 맞는 참고 사이트와 최신 트렌드를 고릅니다.', { kind: 'room', key: 'design-refs' }, 'member', ['참고', '레퍼런스', '트렌드', 'refs']),
  item('design', 'design-pack', '브랜드 팩', '원클릭 촬영 프리셋, 첫 3초 훅, 전속 보증서, 시그니처 사운드와 QR 앰배서더를 한곳에서 만듭니다.', { kind: 'room', key: 'design-pack' }, 'member', ['브랜드팩', '프리셋', '훅', '보증서', '사운드', '앰배서더', 'qr', 'pack']),
  item('design', 'design-mcp', '외부 도구 연결', '외부 코딩 도구에서 솔리오 디자인실을 바로 불러 씁니다.', { kind: 'room', key: 'design-mcp' }, 'member', ['외부', '도구', '연결', 'mcp', '스킬']),
  item('tools', 'contests', '공모전 조사관', '사업에 맞는 공모전과 지원사업을 마감 순으로 찾습니다.', { kind: 'office-feature', feature: 'contests' }, 'officeTasking', ['공모전', '지원사업', 'contest']),
  item('tools', 'competitors', '경쟁사', '경쟁사의 가격, 조건, 새 글 변화를 확인합니다.', { kind: 'office-feature', feature: 'competitors' }, 'officeTasking', ['경쟁사', '경쟁', 'competitor']),
  item('tools', 'market-demand', '시장 수요 조사', '공개 통계와 검색 흐름으로 시장 크기를 확인합니다.', { kind: 'office-feature', feature: 'market-demand' }, 'officeTasking', ['시장', '수요', 'market']),
  item('tools', 'idea', '아이디어 띵킹', '주제를 적으면 AI 직원들이 답변하고 추천안을 정리합니다.', { kind: 'office-idea' }, 'idea', ['아이디어', '띵킹', 'idea']),
  item('tools', 'branding', '브랜딩 시안', '색, 글꼴, 말투가 다른 브랜드 시안 셋을 만듭니다.', { kind: 'office-feature', feature: 'branding' }, 'officeTasking', ['브랜딩', '브랜드', 'brand']),
  item('tools', 'homepage', '홈페이지 제작', '참고 사이트를 바탕으로 첫 화면 초안 둘을 만듭니다.', { kind: 'office-feature', feature: 'homepage' }, 'officeTasking', ['홈페이지', '사이트', 'homepage']),
  item('tools', 'auto-reply', '자동 답장 비서', '자주 오는 문의에 보낼 답장 초안을 준비합니다.', { kind: 'office-feature', feature: 'auto-reply' }, 'officeTasking', ['답장', '메일', 'reply']),
  item('tools', 'harness-clean', '안 쓰는 코드 정리', '사용하지 않는 파일과 묶음을 찾아 정리합니다.', { kind: 'office-feature', feature: 'harness-clean' }, 'officeTasking', ['코드', '정리', 'clean']),
  item('tools', 'oss', '오픈소스', '프로젝트에 맞는 오픈소스 대안과 구성을 살핍니다.', { kind: 'office-feature', feature: 'oss' }, 'officeTasking', ['오픈소스', 'oss']),
  item('tools', 'motif', '내 모티프', '성격 카테고리, 나 설명서, AI 원클릭 연결을 관리합니다.', { kind: 'room', key: 'motif' }, 'motif', ['모티프', 'motif', '성격']),
  item('tools', 'export', '설정 내보내기', '현재 설정과 작업 지침을 파일 하나로 내보냅니다.', { kind: 'room', key: 'export' }, 'export', ['내보내기', 'export']),
  item('tools', 'books', 'SYNK 서재', '보유한 도서와 읽기 링크를 확인합니다.', { kind: 'room', key: 'books' }, 'books', ['서재', '도서', '책', 'books']),
  item('tools', 'community', '커뮤니티', '다른 사용자의 규칙과 활용 사례를 봅니다.', { kind: 'nav', target: 'community' }, 'community', ['커뮤니티', 'community']),
  // SYNK Calm(2026-12-08): 본체가 띄우는 Calm 전용 창을 연다(orb-face.mjs openCalm). 그 다리가 있는 PC에서만 고를 수 있다
  item('rest', 'calm', 'SYNK Calm', '호흡 리듬과 소리로 과열된 머리를 식힙니다.', { kind: 'calm' }, 'calm', ['calm', '캄', '명상', '호흡', '휴식', '쉼', '소리', '두통', '피로', '집중', '수면']),
  item('app', 'settings', '설정', '화면 테마, 보고 스타일, 업데이트와 앱 환경을 설정합니다.', { kind: 'aside', key: 'settings' }, 'member', ['설정', 'settings', '테마']),
  item('app', 'account', '내 계정', '로그인 정보와 계정 설정을 확인합니다.', { kind: 'aside', key: 'account' }, 'account', ['계정', 'account', '로그인']),
  // 합류한 제품의 항목은 명세에서 만들어 뒤에 붙인다(tools/preload-build.cjs). 손으로 적지 않는다
  ...PRODUCT_MENU_ITEMS.map(m => item(m.group, m.key, m.label, m.desc, { kind: 'product', key: m.product }, 'product:' + m.product, m.keywords || [])),
]);
/* 고를 수 있는 이름과 상한은 이 목록 하나에서 나온다. 본체의 허용 이름(src/solio-custom-menu-keys.generated.cjs)과 preload의 사본도 여기서 만든다.
   목록을 고치면 node desktop/tools/preload-build.cjs로 다시 만든다 */
export const CUSTOM_MENU_MAX = CUSTOM_MENU_CATALOG.length;
/* 「Solio Pick」(2026-12-09, 실무 도구 묶음): 출처를 가린 1:1 비교와 내 취향 기준표 창(orb-face.mjs openTalk('pick')). 본체 다리(can.pick)가 있을 때만 연다.
   저장 목록의 허용 열쇠(solio-user-prefs.cjs · preload SOLIO_CUSTOM_MENU_KEYS)는 이 회차의 소유 범위 밖이라 아직 CUSTOM_MENU_CATALOG에 넣지 않고,
   같은 꼴의 항목 하나로 Ctrl+K 찾기에 선다. 저장 허용 목록을 함께 넓히는 회차에서 CATALOG로 옮긴다 */
export const SOLIO_PICK_MENU_ITEM = item('tools', 'pick', 'Solio Pick', '두 안 이상을 출처를 가리고 비교해 내 취향 기준을 쌓습니다.', { kind: 'room', key: 'pick' }, 'pick', ['pick', '픽', '블라인드', '비교', '고르기', '취향', '기준표', '결단']);
export const CUSTOM_MENU_KEYS = Object.freeze(CUSTOM_MENU_CATALOG.map(c => c.key));
const BY_KEY = new Map(CUSTOM_MENU_CATALOG.map(c => [c.key, c]));
const GROUP_LABEL = Object.fromEntries(CUSTOM_MENU_GROUPS.map(g => [g.key, g.label]));
export const customMenuItem = key => BY_KEY.get(key) || null;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isDept = c => c.run.kind === 'office-feature' || c.run.kind === 'office-idea';

/* 저장값을 읽을 꼴로: 배열이 아니면 null(아직 저장한 적 없음), 배열이면 아는 열쇠만 겹침 없이 카탈로그 개수까지 */
export function normalizeCustomMenu(raw) {
  if (!Array.isArray(raw)) return null;
  return [...new Set(raw.filter(k => typeof k === 'string' && BY_KEY.has(k)))].slice(0, CUSTOM_MENU_MAX);
}
const listOf = list => normalizeCustomMenu(list) || [];

/* 이 계정 · 이 PC에서 지금 열 수 있는 항목인가. can은 컨트롤러가 채운 열림 표다 */
export function customMenuAllowed(need, can = {}) {
  if (need === 'member') return true;
  return isObj(can) && can[need] === true;
}
export function customMenuAvailable(key, can = {}) {
  const c = BY_KEY.get(key);
  return !!c && customMenuAllowed(c.need, can);
}

/* ── 편집(순수). 모두 새 배열을 돌려주고, visible에 없는(지금 보이지 않는) 열쇠는 제자리에 둔다 ── */
/* 누르면 담고, 다시 누르면 뺀다. 모르는 열쇠는 그대로 둔다 */
export function toggleCustomMenuItem(list, key) {
  const cur = listOf(list);
  if (!BY_KEY.has(key)) return cur;
  if (cur.includes(key)) return cur.filter(k => k !== key);
  return cur.length >= CUSTOM_MENU_MAX ? cur : [...cur, key];
}
export function removeCustomMenuItem(list, key) { return listOf(list).filter(k => k !== key); }
/* 보이는 차례 안에서 to번째로 옮긴다. 보이지 않는 열쇠는 원래 자리를 지키고, 보이는 열쇠만 그 자리들 안에서 차례를 바꾼다 */
export function reorderCustomMenuItem(list, key, to, visible = null) {
  const cur = listOf(list);
  const shown = k => (visible ? (visible instanceof Set ? visible.has(k) : visible.includes(k)) : true);
  const order = cur.filter(shown);
  const from = order.indexOf(key);
  if (from < 0 || !Number.isInteger(to)) return cur;
  const at = Math.max(0, Math.min(order.length - 1, to));
  if (at === from) return cur;
  order.splice(from, 1);
  order.splice(at, 0, key);
  let i = 0;
  return cur.map(k => (shown(k) ? order[i++] : k));
}
/* 한 칸 위(-1)나 아래(+1)로 */
export function moveCustomMenuItem(list, key, delta, visible = null) {
  const cur = listOf(list);
  const shown = k => (visible ? (visible instanceof Set ? visible.has(k) : visible.includes(k)) : true);
  const from = cur.filter(shown).indexOf(key);
  if (from < 0 || (delta !== -1 && delta !== 1)) return cur;
  return reorderCustomMenuItem(cur, key, from + delta, visible);
}
/* 모두 해제는 손님이 분명히 고른 일이라 보이지 않는 열쇠까지 비운다 */
export function clearCustomMenu() { return []; }

/* 그룹별 고르기 목록(지금 열 수 있는 항목만). 찾기 낱말이 있으면 이름 · 설명 · 낱말로 거른다 */
export function customMenuPicker(list, can = {}, query = '') {
  const cur = listOf(list), q = normalizeQuery(query);
  const hit = c => !q || normalizeQuery(c.label).includes(q) || normalizeQuery(c.desc).includes(q) || c.keywords.some(k => normalizeQuery(k).includes(q) || (q.length >= 2 && normalizeQuery(k).startsWith(q)));
  const groups = CUSTOM_MENU_GROUPS.map(g => ({
    key: g.key, label: g.label,
    items: CUSTOM_MENU_CATALOG.filter(c => c.group === g.key && customMenuAllowed(c.need, can) && hit(c)).map(c => ({ key: c.key, label: c.label, desc: c.desc, selected: cur.includes(c.key) })),
  })).filter(g => g.items.length > 0);
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  return { query: String(query ?? ''), groups, count, empty: count === 0 };
}

/* ── 실시간 상태 ── */
const TONES = ['ok', 'warn', 'run', 'idle'];
const tone = t => (TONES.includes(t) ? t : 'idle');
const rowOf = (cockpit, key) => (isObj(cockpit) && Array.isArray(cockpit.rows) ? cockpit.rows.find(r => isObj(r) && r.key === key) || null : null);
function fromRow(row, desc) {
  if (!row) return { tone: 'idle', word: '', line: desc, value: '', unit: '' };
  return { tone: tone(row.tone), word: cleanText(row.word || ''), line: cleanText(row.line || '') || desc, value: row.value == null ? '' : String(row.value), unit: cleanText(row.unit || '') };
}
function fromCockpit(cockpit, desc, busy) {
  if (!isObj(cockpit)) return { tone: 'idle', word: '', line: desc, value: '', unit: '' };
  const warns = Number.isSafeInteger(cockpit.warns) ? cockpit.warns : 0;
  if (cockpit.phase === 'running') return { tone: 'run', word: busy, line: cleanText(cockpit.stage || '') || desc, value: '', unit: '' };
  if (warns > 0) return { tone: 'warn', word: '확인 필요', line: `확인이 필요한 영역 ${warns}곳`, value: String(warns), unit: '곳' };
  if (cockpit.phase === 'done') return { tone: 'ok', word: '양호', line: desc, value: '', unit: '' };
  return { tone: 'idle', word: '', line: desc, value: '', unit: '' };
}
function bizplanLive(bizplan, desc) {
  const say = bizplanStatus(bizplan);
  if (say === '심사 완료') return { tone: 'ok', word: '심사 완료', line: desc, value: '', unit: '' };
  if (say === '심사하는 중') return { tone: 'run', word: '심사하는 중', line: desc, value: '', unit: '' };
  if (say === BIZPLAN_JUDGES_FAILED) return { tone: 'warn', word: '확인 필요', line: say, value: '', unit: '' };
  return { tone: 'idle', word: '', line: say || desc, value: '', unit: '' };
}

/* 커스텀 목록 한 장의 장면.
   keys: 저장된 원본 열쇠(null이면 아직 저장한 적 없음). can: 열림 표. cockpit · officeCockpit: 두 콕핏 장면. oneclick: 원클릭 허브(부서 목록과 고른 부서).
   officeOn: 사무실 방 줄(alert). bizplan: 사업계획서 판. departments: 사무실 부서(허브가 없을 때). edit: 목록 편집 중. error: 저장 실패 글 */
export function buildCustomMenuScene({ keys = null, can = {}, cockpit = null, officeCockpit = null, oneclick = null, officeOn = null, bizplan = null, todo = null, departments = null, selectedDeptId = null, edit = false, error = '' } = {}) {
  const saved = listOf(keys);
  const depts = Array.isArray(oneclick?.departments) ? oneclick.departments : Array.isArray(departments) ? departments.filter(d => isObj(d) && typeof d.id === 'string' && d.id).map(d => ({ id: d.id, name: cleanText(d.name) || '이름 없는 부서' })) : [];
  const activeId = typeof oneclick?.activeDeptId === 'string' && oneclick.activeDeptId ? oneclick.activeDeptId : depts.find(d => d.id === selectedDeptId)?.id || depts[0]?.id || null;
  const live = c => {
    const d = c.desc;
    switch (c.key) {
      case 'oneclick': return fromCockpit(cockpit, d, COCKPIT_CTA.busy);
      case 'pc': return fromRow(rowOf(cockpit, 'pc'), d);
      case 'backup': return fromRow(rowOf(cockpit, 'backup'), d);
      case 'subs': return fromRow(rowOf(cockpit, 'ai'), d);
      case 'workflows': return fromRow(rowOf(cockpit, 'runtime'), d);
      case 'office-oneclick': return fromCockpit(officeCockpit, d, OFFICE_CTA.busy);
      case 'todo': {
        const r = rowOf(officeCockpit, 'todo');
        if (r) return fromRow(r, d);
        const n = Number.isSafeInteger(todo?.count) ? todo.count : 0;
        return n > 0 ? { tone: 'warn', word: '할 일', line: d, value: String(n), unit: '건' } : { tone: 'idle', word: '', line: d, value: '', unit: '' };
      }
      case 'office': {
        if (isObj(officeOn) && officeOn.alert) return { tone: 'warn', word: '새 소식', line: d, value: depts.length ? String(depts.length) : '', unit: depts.length ? '개 부서' : '' };
        return { tone: 'idle', word: '', line: d, value: depts.length ? String(depts.length) : '', unit: depts.length ? '개 부서' : '' };
      }
      case 'bizplan': return bizplanLive(bizplan, d);
      case 'health': return fromRow(rowOf(officeCockpit, 'sns'), d);
      case 'visits': return fromRow(rowOf(officeCockpit, 'site'), d);
      case 'rsi': return fromRow(rowOf(officeCockpit, 'rsi'), d);
      default:
        if (isDept(c) && !activeId) return { tone: 'warn', word: '부서 필요', line: ONECLICK_NEED_DEPT, value: '', unit: '' };
        return { tone: 'idle', word: '', line: d, value: '', unit: '' };
    }
  };
  const visible = saved.filter(k => customMenuAvailable(k, can));
  const items = visible.map((key, i) => {
    const c = BY_KEY.get(key), s = live(c);
    const run = isDept(c) ? { ...c.run, deptId: activeId } : { ...c.run };
    return { key, no: String(i + 1).padStart(2, '0'), group: c.group, groupLabel: GROUP_LABEL[c.group], label: c.label, desc: c.desc, run,
      line: cleanText(s.line), word: s.word, tone: s.tone, value: s.value, unit: s.unit, alert: s.tone === 'warn' };
  });
  const count = items.length;
  const usesDept = items.some(it => it.run.kind === 'office-feature' || it.run.kind === 'office-idea');
  return {
    visible: true,
    title: CUSTOM_MENU_TITLE,
    lead: customMenuLead(count),
    saved,
    items,
    count,
    hidden: saved.length - count,
    empty: count === 0,
    // 고른 항목이 하나도 없으면 막다른 길이 없게 늘 고르기 목록을 연다
    edit: edit === true || count === 0,
    editing: edit === true,
    // 고르기 목록이 지금 열 수 있는 항목만 세우도록 열림 표를 함께 넘긴다
    can: isObj(can) ? { ...can } : {},
    departments: usesDept && depts.length >= 2 ? depts : [],
    activeDeptId: activeId,
    error: typeof error === 'string' ? error : '',
  };
}

/* 커스텀 축의 하위 탭 줄. 고른 항목이 없으면 줄을 세우지 않는다 */
export function customSubnavOf(scene, on = null) {
  const items = Array.isArray(scene?.items) ? scene.items : [];
  if (!items.length) return null;
  return { axis: 'custom', items: [{ key: 'custom', label: CUSTOM_MENU_TEXT.subnavFirst, alert: false }, ...items.map(it => ({ key: it.key, label: it.label, alert: !!it.alert }))], on };
}
