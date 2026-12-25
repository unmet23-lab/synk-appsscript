// 솔리오 「오늘」의 입구는 하나다: 새 기능은 오늘 목록에 줄 하나로만 들어온다.
// docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 6-2절의 지키는 시험. 실패하면 그 문서 6절을 읽고, 원천에서 줄 계약을 지키는 줄을 내는 것으로 고친다.
// 오늘 뷰나 목록 모듈에 기능 전용 단추, 칸, 문장을 더해 이 시험을 통과시키지 않는다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TODAY_SOURCES, CONTROL_SLOTS, LIST_FIXED, LIST_MENU, LIST_SCENE_KEYS, validateItem,
  fromCheck, fromQueue, fromOps, fromCollect, fromSetup, buildTodayList,
} from '../renderer/solio-today-list.mjs';
import { createTodayListView } from '../renderer/solio-today-list-view.mjs';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { PLACES } from '../renderer/solio-places.mjs';
import { TODAY_CTA } from '../renderer/solio-today-oneclick.mjs';
import { collectConsent } from '../renderer/solio-collect-model.mjs';
import { createMiniWindow, MiniKeyboardEvent } from './fixtures/mini-dom.mjs';

const RULE = '새 기능은 오늘 목록에 줄 하나로만 들어옵니다. docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 6절을 읽고 원천에서 줄 계약을 지키는 줄을 내세요';
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const LIST_SRC = read('../renderer/solio-today-list.mjs');
const VIEW_SRC = read('../renderer/solio-today-list-view.mjs');
const CSS_SRC = read('../renderer/solio-today-list.css');
const NOW = Date.parse('2026-12-15T10:00:00+09:00');
const day = n => new Date(NOW + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

/* ── 정확값 ── */
const PINNED_SOURCES = ['check', 'queue', 'ops', 'collect', 'setup'];
const PINNED_SLOTS = ['row', 'act', 'open', 'fixed', 'menu'];
const PINNED_KEYS = ['visible', 'phase', 'date', 'head', 'note', 'bands', 'fine', 'sel', 'detail', 'run', 'foot', 'toast', 'menu', 'open', 'narrow', 'count', 'controls'];
const PINNED_FIXED = [
  { id: 'week', when: 'week', text: '이번 주 안에 할 일 {w}' },
  { id: 'fine', when: 'fine', text: '괜찮은 것 {ok}가지{unsure}' },
  { id: 'reread', when: 'failed', text: '다시 읽기' },
  { id: 'time', when: 'time', text: '시각 바꾸기' },
  { id: 'ask-move', when: 'ask', text: '밤 11시로 옮기기' },
  { id: 'ask-keep', when: 'ask', text: '9시 그대로' },
  { id: 'sweep', when: 'sweep', text: '{cta}' },
  { id: 'undo', when: 'undo', text: '되돌리기' },
  { id: 'back', when: 'sheet', text: '목록' },
  { id: 'prev', when: 'sheet', text: '앞 일' },
  { id: 'next', when: 'sheet', text: '다음 일' },
];
const PINNED_MENU = [
  { id: 'menu-open', when: 'any', text: '자세히 열기' },
  { id: 'menu-orig', when: 'open', text: '원래 화면에서 보기' },
  { id: 'menu-copy', when: 'draft', text: '초안 복사' },
  { id: 'menu-skip', when: 'skip', text: '넘기기' },
];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tableProblems = (table, pinned) => (same(table.map(r => ({ id: r.id, when: r.when, text: r.text })), pinned) && table.every(r => Object.keys(r).length === 3) ? [] : ['표가 정확값과 다르다']);
const keyProblems = scene => (same(Object.keys(scene), PINNED_KEYS) ? [] : ['장면 칸이 정한 목록과 다르다: ' + Object.keys(scene).join(', ')]);

/* ── 거친 합성 자료(가운뎃점 든 공고 이름, 80자 제목, 한글 열쇠, 고르기 다섯) ── */
const LONG = '가족사진 촬영과 돌잔치 스냅을 함께 문의드립니다 다음 달 둘째 주 토요일 오후에 가능한지 알고 싶습니다 '.repeat(2).trim();
const FIVE = ['오늘 보내기', '내일 보내기', '이번 주 안에', '다음 주에', '보내지 않기'].map((label, i) => ({ id: 'pick-' + i, label }));
const r = (key, tone, extra = {}) => ({ key, tone, word: { ok: '정상', warn: '확인 필요', idle: '확인 전' }[tone], value: '', unit: '', line: `${key} 줄`, title: key, open: { kind: 'room', key }, checked: false, result: null, ...extra });
const CHECK = () => ({
  checkup: { visible: true, actions: { backup: true }, rows: [
    r('pc', 'ok', { open: { kind: 'aside', key: 'pc' } }), r('backup', 'warn', { word: '백업 필요', line: '7일 넘게 백업하지 않았습니다' }),
    r('ai', 'warn', { word: '다시 로그인', why: [{ c: 'relogin', svc: 'claude', text: 'Claude 다시 로그인 필요', word: '다시 로그인' }, { c: 'low', text: 'Codex 사용량 적음', word: '사용량 적음' }] }),
    r('rsi', 'off'),
  ] },
  office: { visible: true, rows: [
    r('todo', 'warn', { word: '일감 3건' }), r('sns', 'ok', { result: 'done' }),
    r('site', 'idle', { word: '등록 전', setup: { word: '등록 전', title: '내 사이트 주소 등록', line: '자주 확인할 주소를 등록하면 늘 확인합니다', open: { kind: 'room', key: 'visits' }, label: '주소 등록하기' } }),
    r('biz', 'warn', { word: '마감 임박', why: [{ c: 'first', info: true, text: '' }, { c: 'contests', from: 'solio', n: 1 }, { c: 'competitors', from: 'dept', n: 2, word: '변동 있음' }],
      setup: { title: '사업계획서 정본 채우기', line: '정본을 채우면 맞는 자료를 모읍니다', open: { kind: 'nav', target: 'design' } } }),
  ] },
  fixes: { backup: { id: 'start', label: '백업 시작' } },
});
const QUEUE = { queue: [
  { key: 'quote:김민지', say: LONG, then: '돌잔치 촬영 문의', tier: 1, acts: [{ id: '복사', label: '초안 복사', kind: 'copy', run: { copy: '안녕하세요' } }, { id: 'mail', label: '메일에 넣어 열기', kind: 'mail' }, { id: 'done', label: '보냈어요', kind: 'mark' }] },
  { key: 'login:x', svc: 'claude', say: 'Claude에 다시 로그인해야 합니다.', then: '로그인하면 사용량을 다시 읽습니다', tier: 2, acts: [{ id: 'go', label: '로그인 열기', kind: 'go' }, { id: 'done', label: '했어요', kind: 'mark' }] },
], later: [{ key: 'backup:later' }] };
const OPS = { data: { cards: [
  { id: 'inbox-견적 1', kind: 'lead', title: '이수진님 문의', detail: '가족사진 문의\n다음 주 토요일 가능한가요', draft: '안녕하세요 이수진님' },
  { id: 'inbox-l2', kind: 'lead', title: '박하늘님 문의', detail: '연락처가 없습니다', draft: '초안', blocked: true },
  { id: 'b1', kind: 'balance', title: '박서준님 잔금 안내', detail: '잔금 15만 원', draft: '잔금 안내 초안', choices: FIVE },
  { id: 't1', kind: 'tax', title: '부가세 자료 정리', detail: `${day(4)}까지\n영수증 모으기`, choices: FIVE },
] } };
const SNAP = { read: { picks: [
  { id: 'c1', title: '2027 소상공인·청년 창업 지원사업', url: 'https://example.org/c1', fit: 80, deadline: day(2), organizer: '중소벤처기업부' },
  { id: '공고/2', title: '2027년 지역 소상공인 온라인 판로 개척과 디지털 전환을 함께 돕는 통합 지원 사업 2차 공모 안내', url: 'https://example.org/c2', fit: 70, deadline: day(5) },
] } };
const SCHED = { ask: false, line: '매일 밤 11시에 저절로 점검합니다.', lineKind: 'wait', ranOnce: true, next: { kind: 'at', words: '오늘 밤 11시에' } };
const world = (more = {}) => ({ check: CHECK(), queue: QUEUE, ops: OPS, collect: { snap: SNAP }, setup: { canon: { ok: true, canon: {} }, opsNoFolder: true, firstrunDue: true }, sched: SCHED, now: NOW, ...more });
const CONSENT = { backup: { id: 'start', label: '백업 시작', consent: { ...collectConsent(['oneLiner', 'industry']), confirm: '복사하고 시작', cancel: '닫기' } } };

/* 장면들: 이름, 자료, 그 장면에서 고정 표의 조건이 서는 칸 */
const BASE = ['week', 'fine', 'time', 'sweep'];
const SCENES = [
  ['넓은 창 기본', {}, BASE],
  ['정본 폼', { ui: { sel: 'setup:canon' } }, BASE],
  ['문의 묶음', { ui: { sel: 'queue:replies' } }, BASE],
  ['다른 문의를 펼침', { ui: { sel: 'queue:replies', ask: 'ops:h' } }, BASE],
  ['AI 계정 묶음', { ui: { sel: 'queue:accounts' } }, BASE],
  ['묶음 안의 점검 줄', { ui: { sel: 'queue:accounts', ask: 'check:ai' } }, BASE],
  ['괜찮은 것과 펼친 이번 주', { ui: { sel: 'fine', week: true } }, BASE],
  ['메뉴', { ui: { week: true, menu: 'collect:c1' } }, BASE],
  ['문의 묶음 메뉴', { ui: { menu: 'queue:replies' } }, BASE],
  ['알림', { ui: { toast: { text: '끝냈습니다', undo: true } } }, [...BASE, 'undo']],
  ['시각 묻기', { sched: { ...SCHED, ask: true } }, ['week', 'fine', 'ask-move', 'ask-keep', 'sweep']],
  ['읽기 실패', { ops: { state: 'failed' } }, ['week', 'fine', 'reread', 'time', 'sweep']],
  ['도는 중', { check: { ...CHECK(), run: { stage: 'office', officeStarted: true } }, ui: { sel: 'queue:replies' } }, ['week', 'fine']],
  ['좁은 판 목록', { ui: { narrow: true } }, BASE],
  ['좁은 판에서 연 줄', { ui: { narrow: true, open: true, sel: 'ops:b1' } }, ['back', 'prev', 'next']],
  ['동의 글', { check: { ...CHECK(), fixes: CONSENT }, ui: { sel: 'check:backup' } }, BASE],
  ['도는 중 고른 줄 없음', { check: { checkup: { visible: true, actions: {}, rows: [r('pc', 'idle')] }, office: { visible: true, rows: [] }, run: { stage: 'checkup' } }, queue: null, ops: null, collect: null, setup: null }, ['fine']],
];
const sceneOf = more => {
  const w = world(more);
  // 다른 문의를 펼친 장면: 한글 열쇠 문의의 실제 열쇠로 바꾼다
  if (w.ui?.ask === 'ops:h') w.ui = { ...w.ui, ask: buildTodayList(world({ ui: { sel: 'queue:replies' } })).detail.asks.find(a => a.key.startsWith('ops:')).key };
  return buildTodayList(w);
};

/* 출처 대조: 장면에서 서야 할 단추를 장면의 다른 칸에서 따로 세어 controls와 견준다 */
function controlProblems(scene, fixedWant) {
  const bad = [];
  const ctl = scene.controls;
  for (const c of ctl) {
    if (!same(Object.keys(c).sort(), ['go', 'id', 'label', 'off', 'slot'])) bad.push('칸 꼴 ' + c.id);
    if (!PINNED_SLOTS.includes(c.slot)) bad.push('출처 없음 ' + c.id);
  }
  const ids = ctl.map(c => c.id);
  if (new Set(ids).size !== ids.length) bad.push('같은 열쇠가 두 번');
  const want = [];
  if (!scene.open) for (const x of [...scene.bands.setup.rows, ...scene.bands.now.rows, ...scene.bands.week.rows]) want.push(['row', 'row:' + x.id, x.title]);
  const d = scene.detail;
  if (d && d.kind !== 'fine') {
    for (const a of d.acts) if (a.consent) want.push(['act', 'ok:' + a.id, a.consent.confirm], ['act', 'no:' + a.id, a.consent.cancel]); else want.push(['act', 'act:' + a.id, a.label]);
    if (d.kind === 'reply') for (const a of d.asks) if (a.key !== d.cur) want.push(['act', 'ask:' + a.key, a.who]);
  }
  if (d?.kind === 'fine') for (const g of d.groups) for (const x of g.rows) if (x.open) want.push(['open', 'open:' + x.key, '열기']);
  const fixedText = f => f.text.replace('{w}', String(scene.bands.week.n)).replace('{ok}', String(scene.fine.ok)).replace('{unsure}', scene.fine.unsure ? `, ${scene.fine.label.includes(', 점검 전 ') ? '점검 전' : '확인하지 못한 것'} ${scene.fine.unsure}가지` : '');
  for (const id of fixedWant) {
    const f = PINNED_FIXED.find(x => x.id === id);
    const got = ctl.find(c => c.id === id);
    // 점검 단추의 글은 지금의 점검 단추 글 가운데 하나다
    want.push(['fixed', id, id === 'sweep' && got && Object.values(TODAY_CTA).includes(got.label) ? got.label : fixedText(f)]);
  }
  if (scene.menu) for (const id of scene.menu.items) want.push(['menu', id, PINNED_MENU.find(m => m.id === id)?.text]);
  const key = x => x.join('|');
  const got = ctl.map(c => key([c.slot, c.id, c.label])).sort(), exp = want.map(key).sort();
  for (const x of exp) if (!got.includes(x)) bad.push('빠짐 ' + x);
  for (const x of got) if (!exp.includes(x)) bad.push('출처 밖 ' + x);
  if (ctl.filter(c => c.go).length > 1) bad.push('노란 단추가 둘 이상');
  return bad;
}

/* 그림 대조: 숨지 않은 단추와 누를 수 있는 역할의 요소가 controls와 수, 열쇠, 글까지 같은가 */
const PRESS = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="checkbox"], [role="switch"], [role="option"], input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"], select, summary';
const visibleIn = (n, host) => { for (let x = n; x && x !== host; x = x.parentNode) if (x.hidden) return false; return !host.hidden; };
const labelOf = n => (n.getAttribute('aria-label') || n.querySelector('[data-cl]')?.textContent || n.textContent || '').replace(/\s+/g, ' ').trim();
function drawnProblems(host, scene) {
  const drawn = [...host.querySelectorAll(PRESS)].filter(n => visibleIn(n, host)).map(n => `${n.getAttribute('data-c')}|${labelOf(n)}`).sort();
  const want = scene.controls.map(c => `${c.id}|${c.label}`).sort();
  if (same(drawn, want)) return [];
  const bad = [`그린 단추 ${drawn.length}개, 장면의 단추 ${want.length}개`];
  for (const x of drawn) if (!want.includes(x) || drawn.filter(y => y === x).length > want.filter(y => y === x).length) bad.push('더 그림 ' + x);
  for (const x of want) if (!drawn.includes(x)) bad.push('안 그림 ' + x);
  return bad;
}
function mount(create = createTodayListView) {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 });
  const host = document.createElement('section');
  host.className = 'room room-oneclick room-today';
  document.body.append(host);
  const sent = [];
  const view = create(host, m => sent.push(m), document, { reduced: () => true });
  return { window, document, host, view, sent };
}

/* 뷰 원문 검사: 가져오기, 장면 읽기, 단추를 만드는 곳 */
const code = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
function viewSourceProblems(src) {
  const c = code(src), bad = [];
  for (const m of c.matchAll(/\bimport\b[^'"()]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)) {
    const spec = m[1] || m[2] || m[3];
    if (spec !== './solio-today-list.mjs') bad.push('가져오기 ' + spec);
  }
  const reads = [...c.matchAll(/const\s*\{([^}]*)\}\s*=\s*scene\s*;/g)];
  if (reads.length !== 1) bad.push('장면 구조 분해가 한 줄이 아니다 ' + reads.length);
  else if (!same(reads[0][1].split(',').map(x => x.split(':')[0].trim()).filter(Boolean), PINNED_KEYS)) bad.push('장면 구조 분해의 이름이 정한 목록과 다르다');
  if (/\bscene\s*(\?\.|\.|\[)/.test(c)) bad.push('장면을 구조 분해 밖에서 읽는다');
  const rest = c.replace(/function render\(scene\)/g, '').replace(/\brender\(scene\)/g, '').replace(/if \(!scene\)/g, '').replace(/\}\s*=\s*scene\s*;/g, '}');
  if (/\bscene\b/.test(rest)) bad.push('장면을 그리기 밖으로 넘긴다');
  const makes = (c.match(/\bmk\(\s*doc\s*,\s*['"]button['"]/g) || []).length + (c.match(/createElement(NS)?\([^)]*['"](button|a|summary|select)['"]/g) || []).length;
  if (makes !== 1) bad.push('단추를 만드는 곳이 하나가 아니다 ' + makes);
  if (/\b(innerHTML|outerHTML|insertAdjacentHTML)\b/.test(c)) bad.push('HTML 글로 요소를 넣는다');
  if (/setAttribute\(\s*['"]role['"]\s*,\s*['"](button|link|tab|checkbox|switch|option|menuitemradio)['"]/.test(c)) bad.push('누를 수 있는 역할을 붙인다');
  return bad;
}
const FEATURE = /사업 점검|가게 업무|견적|백업|공모전|경쟁사|숏폼|구독|예약|재고|발주/;

test('6-2 1번: 원천은 다섯이고, 단추 출처와 장면 칸과 두 고정 표는 정확값이다', () => {
  assert.deepEqual([...TODAY_SOURCES], PINNED_SOURCES, RULE);
  assert.deepEqual([...CONTROL_SLOTS], PINNED_SLOTS, RULE);
  assert.deepEqual([...LIST_SCENE_KEYS], PINNED_KEYS, RULE);
  assert.deepEqual(tableProblems(LIST_FIXED, PINNED_FIXED), [], RULE);
  assert.deepEqual(tableProblems(LIST_MENU, PINNED_MENU), [], RULE);
  assert.ok(Object.isFrozen(LIST_FIXED) && LIST_FIXED.every(Object.isFrozen) && Object.isFrozen(LIST_MENU) && LIST_MENU.every(Object.isFrozen));
});

test('6-2 2번: 거친 자료를 넣어도 원천마다 모든 줄이 계약을 지키고, 고정 글에는 가운뎃점과 줄표가 없다', () => {
  const w = world();
  const check = fromCheck({ ...w.check, queue: w.queue });
  const { items: opsItems, asks } = fromOps(w.ops.data);
  const all = [...check.items, ...fromQueue(w.queue), ...opsItems, ...fromCollect(w.collect.snap, NOW), ...fromSetup({ ...w.setup, setups: check.setups, fixes: w.check.fixes })];
  assert.ok(all.length >= 10);
  for (const it of all) assert.deepEqual(validateItem(it), [], `${it.id} ${RULE}`);
  assert.ok(asks.length === 1 && /^ops:h[0-9a-z]+$/.test(asks[0].id), '한글 열쇠는 짧은 해시다');
  assert.ok(all.some(i => i.title.includes('·')), '바깥 이름의 가운뎃점은 고치지 않는다');
  for (const [name, src] of [['목록 모듈', LIST_SRC], ['뷰', VIEW_SRC], ['CSS', CSS_SRC]]) assert.doesNotMatch(src, /[·—]|Claude Code/, name);
  for (const s of SCENES.map(([, more]) => sceneOf(more))) {
    for (const c of s.controls) if (!/^(row|act|ask|ok|no):/.test(c.id)) assert.doesNotMatch(c.label, /[·—]/, c.id);
    assert.doesNotMatch(JSON.stringify([s.head, s.foot, s.detail?.k, s.detail?.lead]), /[·—]/);
  }
});

test('6-2 3번: 뷰는 목록 모듈 말고 가져오지 않고, 장면을 한 줄로만 읽고, 단추는 한 곳에서만 짓는다', () => {
  assert.deepEqual(viewSourceProblems(VIEW_SRC), [], RULE);
  assert.doesNotMatch(VIEW_SRC, FEATURE, '뷰에 기능 이름이 없다');
  assert.doesNotMatch(CSS_SRC, FEATURE, 'CSS에 기능 이름이 없다');
});

test('6-2 3번 출처: 장면마다 서야 할 단추가 모두 있고, 그 밖의 단추가 없고, 같은 열쇠가 두 번 없다', () => {
  for (const [name, more, fixed] of SCENES) {
    const s = sceneOf(more);
    assert.deepEqual(controlProblems(s, fixed), [], `${name}: ${RULE}`);
    assert.deepEqual(keyProblems(s), [], name);
  }
});

test('6-2 3번 대조: 장면마다 그린 단추가 controls와 수, 열쇠, 글까지 같다(새로 그릴 때와 이어 그릴 때)', () => {
  const one = mount();
  for (const [name, more] of SCENES) {
    const s = sceneOf(more);
    const fresh = mount();
    fresh.view.render(s);
    assert.deepEqual(drawnProblems(fresh.host, s), [], `${name} 새로 그림: ${RULE}`);
    assert.equal(fresh.window.__errors.length, 0);
    fresh.view.dispose();
    one.view.render(s);
    assert.deepEqual(drawnProblems(one.host, s), [], `${name} 이어 그림: ${RULE}`);
  }
  assert.equal(one.window.__errors.length, 0);
  one.view.dispose();
});

/* 본체(orb-face.mjs)를 합성 다리로 띄워 오늘 장면을 받는다 */
async function liveToday(t) {
  const scenes = [], m = new Map(), wait = async n => { for (let i = 0; i < n; i++) { await new Promise(r => setImmediate(r)); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  const view = { root: { dataset: {} }, render: s => { scenes.push(s); }, intro: async () => {}, hurryIntro() {}, move: async () => {}, dive: async () => {}, arrive: async () => {},
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {} };
  const face = createOrbFaceController({ view,
    options: { initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: destination => ({ ok: true, destination }) },
    env: { storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await wait(20);
  face.setState({ status: 'signed-in', accountKey: '20000000-0000-4000-8000-000000000002', generation: 1 });
  await wait(30);
  return { face, wait, today: () => scenes.at(-1).room?.today, all: () => scenes.map(s => s.room?.today).filter(Boolean) };
}

test('6-2 4번: 본체가 지은 오늘 장면의 칸이 정한 목록과 같다(처음, 괜찮은 것, 점검하는 중, 점검한 뒤)', async t => {
  const h = await liveToday(t);
  assert.ok(h.today()?.visible, '오늘 장면이 선다');
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'fine' }), true);
  assert.equal(h.today().detail.kind, 'fine');
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'sweep' }), true);
  for (let i = 0; i < 200 && (h.today().phase === 'running' || i < 3); i++) await h.wait(3);
  const scenes = h.all();
  assert.ok(scenes.some(s => s.phase === 'running') && h.today().phase === 'idle', '도는 중과 끝난 뒤의 장면이 모두 있다');
  for (const s of scenes) assert.deepEqual(keyProblems(s), [], RULE);
});

test('6-2 5번: 머리의 자리는 셋이다', () => {
  assert.deepEqual(PLACES.map(p => [p.key, p.label]), [['oneclick', '오늘'], ['more', '사무실'], ['setup', '내 가게']], '새 기능은 자리를 늘리지 않습니다. ' + RULE);
});

test('지키는 시험이 실제로 막는다: 몰래 더한 단추, 빌린 열쇠, 출처 없는 칸, 고정 표의 새 칸, 장면의 새 칸', async () => {
  const s = sceneOf({});
  // 뷰에 단추 하나를 몰래 더한 판
  const sneak = VIEW_SRC.replace("    const sw = ctl('sweep', 'f-go');", "    right.append(mk(doc, 'button', 'f-go', '몰래 더한 단추'));\n    const sw = ctl('sweep', 'f-go');");
  assert.notEqual(sneak, VIEW_SRC, '몰래 더할 자리를 찾지 못했다');
  assert.ok(viewSourceProblems(sneak).length > 0, '원문 검사가 둘째 단추 만드는 곳을 잡는다');
  const m1 = mount((await import('data:text/javascript;base64,' + Buffer.from(sneak).toString('base64'))).createTodayListView);
  m1.view.render(s);
  assert.ok(drawnProblems(m1.host, s).length > 0, '그림 대조가 몰래 더한 단추를 잡는다');
  m1.view.dispose();
  // 있는 열쇠를 빌려 한 번 더 그린 판(만드는 곳은 하나 그대로)
  const borrow = VIEW_SRC.replace("    if (sw) right.append(sw);", "    if (sw) right.append(sw);\n    const again = ctl('sweep', 'f-go');\n    if (again) right.append(again);");
  assert.notEqual(borrow, VIEW_SRC);
  assert.deepEqual(viewSourceProblems(borrow), [], '빌린 판은 원문 검사를 지난다');
  const m2 = mount((await import('data:text/javascript;base64,' + Buffer.from(borrow).toString('base64'))).createTodayListView);
  m2.view.render(s);
  assert.ok(drawnProblems(m2.host, s).length > 0, '그림 대조가 빌린 열쇠를 잡는다');
  m2.view.dispose();
  // 장면을 구조 분해 밖에서 읽는 판
  assert.ok(viewSourceProblems(VIEW_SRC.replace('    root.hidden = !visible;', '    root.hidden = !scene.visible;')).length > 0);
  // controls에 출처 없는 칸을 더한 판
  assert.ok(controlProblems({ ...s, controls: [...s.controls, { id: 'extra', label: '몰래', slot: 'fixed', go: false, off: false }] }, BASE).length > 0);
  assert.ok(controlProblems({ ...s, controls: [...s.controls, { id: 'shop', label: '가게', slot: 'shop', go: false, off: false }] }, BASE).length > 0);
  // 고정 표에 한 칸을 더한 판, 글을 바꾼 판
  assert.ok(tableProblems([...LIST_FIXED, { id: 'new', when: 'any', text: '새 기능 열기' }], PINNED_FIXED).length > 0);
  assert.ok(tableProblems(LIST_MENU.map(m => (m.id === 'menu-skip' ? { ...m, text: '새 기능으로 보내기' } : m)), PINNED_MENU).length > 0);
  // 장면에 칸 하나를 더한 판
  assert.ok(keyProblems({ ...s, shop: { on: true } }).length > 0);
});

test('좁은 판에서는 위아래 키를 가로채지 않고 스크롤에 맡기며, 넓은 판에서는 고른 줄을 옮긴다(카본 화면 검수 D2)', () => {
  const m = mount();
  const down = () => { const e = new MiniKeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }); m.document.body.dispatchEvent(e); return e.defaultPrevented; };
  const keys = () => m.sent.filter(x => x.act === 'key');
  m.view.render(sceneOf({ ui: { narrow: true } }));
  assert.equal(m.host.querySelector('[data-tl]').hasAttribute('data-narrow'), true);
  assert.deepEqual([down(), keys()], [false, []], '좁은 판');
  m.view.render(sceneOf({}));
  assert.deepEqual([down(), keys()], [true, [{ act: 'key', key: 'down' }]], '넓은 판');
  m.view.dispose();
});

test('오늘이 덮개 뒤로 물러났거나 대화 상자가 떠 있으면 목록이 키를 받지 않는다(Fable 화면 검수 F1)', () => {
  const m = mount();
  const press = (key, more = {}) => { const e = new MiniKeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }); m.document.body.dispatchEvent(e); return e.defaultPrevented; };
  const keys = () => m.sent.filter(x => x.act === 'key').map(x => x.key);
  m.view.render(sceneOf({}));
  m.host.setAttribute('inert', '');
  assert.deepEqual([press('ArrowDown'), press('j'), press('Enter', { ctrlKey: true }), keys()], [false, false, false, []], '덮개 뒤');
  m.host.removeAttribute('inert');
  const shut = m.document.createElement('div'); shut.setAttribute('aria-modal', 'true'); m.document.body.append(shut);
  assert.deepEqual([press('ArrowDown'), keys()], [true, ['down']], '그려지지 않은 대화 상자는 세지 않는다');
  shut.getClientRects = () => [{ width: 10, height: 10 }];
  assert.deepEqual([press('ArrowDown'), keys()], [false, ['down']], '떠 있는 대화 상자');
  shut.remove();
  assert.deepEqual([press('ArrowDown'), keys()], [true, ['down', 'down']]);
  m.view.dispose();
});

test('메뉴로 줄을 넘겨 그 줄이 빠지면 초점은 새로 고른 줄로 간다(Fable 화면 검수 F5)', () => {
  const m = mount();
  m.view.render(sceneOf({ ui: { week: true, sel: 'collect:c1', menu: 'collect:c1' } }));
  assert.equal(m.host.querySelector('.tl-menu')?.contains(m.document.activeElement), true, '메뉴가 열리면 첫 줄');
  const next = sceneOf({ ui: { week: true, sel: 'collect:c1' }, collect: { snap: null } });
  m.view.render(next);
  assert.notEqual(next.sel, 'collect:c1');
  assert.equal(m.document.activeElement.dataset?.c, next.sel === 'fine' ? 'fine' : 'row:' + next.sel);
  m.view.dispose();
});

test('좁은 판의 되돌리기 알림은 두 줄까지 선다(Fable 화면 검수 F2)', () => {
  const narrow = /@container tl \(max-width:860px\)\{([\s\S]*?)\n\}/.exec(CSS_SRC)?.[1] || '';
  assert.match(narrow, /\.tl-toast \.tt\{[^}]*-webkit-line-clamp:2[^}]*white-space:normal/);
});

test('낮은 창에서는 알림이 상태줄 자리에 서고 그동안 점검 글은 쉰다. 글이 알림 양옆으로 잘려 남지 않는다', () => {
  const low = /@media \(max-height:620px\)\{([\s\S]*?)\n\}/.exec(CSS_SRC)?.[1] || '';
  assert.match(low, /\.tl-toast\{bottom:4px;min-height:36px\}/);
  assert.match(low, /\.tl:not\(\[data-look="deck"\]\) \.tl-foot:has\(~\.tl-toast:not\(\[hidden\]\)\) \.f-l:not\(:focus-within\)\{visibility:hidden\}/);
});

test('점검이 끝난 한 번만 전환 표시가 서고, 그사이 목록을 다시 지으면 거두며, 오늘을 떠났거나 움직임을 줄였으면 서지 않는다(2026-12-15 안쪽 전환)', async () => {
  const run = { stage: 'office', officeStarted: true };
  const going = (ui = {}) => sceneOf({ check: { ...CHECK(), run }, ui }), idle = (ui = {}) => sceneOf({ ui });
  assert.deepEqual([going().phase, idle().phase], ['running', 'idle']);
  const on = m => m.host.querySelector('[data-tl]').dataset.justDone;
  const m = mount((host, send, doc) => createTodayListView(host, send, doc, { reduced: () => false }));
  m.view.render(idle());
  assert.equal(on(m), undefined, '처음 그릴 때는 끝난 것이 아니다');
  m.view.render(going()); m.view.render(idle());
  assert.equal(on(m), '1');
  m.view.render(idle());
  assert.equal(on(m), '1', '같은 장면을 다시 그려도 그대로 간다');
  m.view.render(idle({ sel: 'fine' }));
  assert.equal(on(m), undefined, '줄을 다시 지으면 거둔다');
  m.view.render(going()); m.view.render(idle());
  await new Promise(r => setTimeout(r, 800));
  assert.equal(on(m), undefined, '0.72초 뒤에는 남는 표시가 없다');
  m.view.render(going()); m.view.render(null); m.view.render(idle());
  assert.equal(on(m), undefined, '도는 동안 오늘을 떠났다 오면 세지 않는다');
  m.view.dispose();
  const still = mount();
  still.view.render(going()); still.view.render(idle());
  assert.equal(on(still), undefined, '움직임을 줄인 설정');
  still.view.dispose();
  // 겉: 표시가 선 동안에만 움직이고, 그 움직임은 transform과 흐림을 쓰지 않는다
  for (const name of ['tlSay', 'tlRow', 'tlSheen']) {
    const body = new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})+)\\}`).exec(CSS_SRC)?.[1] || '';
    assert.ok(body && !/transform|filter|shadow|rotate/.test(body), name);
    for (const rule of CSS_SRC.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g).filter(x => x.includes('animation:' + name))) assert.ok(rule.includes('.tl[data-just-done="1"]'), rule);
  }
});

test('「이번 주 안에 할 일」을 펼치면 펼친 줄과 그 아래까지 보일 만큼만 목록이 내려가고, 다 들지 않으면 누른 단추가 맨 위에 온다', () => {
  const m = mount(), list = () => m.host.querySelector('.tl-list'), rect = (top, bottom) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top });
  // 자리를 재는 값만 흉내 낸다: 목록 칸은 100~800, 펼침 단추는 at, 그 아래 묶음의 끝은 end
  let at = 0, end = 0;
  const proto = Object.getPrototypeOf(Object.getPrototypeOf(m.document.createElement('ul')));
  const holder = [proto, Object.getPrototypeOf(m.document.createElement('ul'))].find(p => Object.prototype.hasOwnProperty.call(p, 'getBoundingClientRect')) || proto, before = holder.getBoundingClientRect;
  holder.getBoundingClientRect = function () { return this === list() ? rect(100, 800) : this.dataset?.c === 'week' ? rect(at, at + 48) : this.querySelector?.(':scope > [data-c="week"]') ? rect(at, end) : rect(0, 0); };
  const went = [];
  try {
    const draw = open => m.view.render(sceneOf({ ui: { week: open } }));
    const run = (a, e) => { at = a; end = e; went.length = 0; draw(false); list().scrollTop = 300; list().scrollTo = o => went.push(o); draw(true); return went.slice(); };
    assert.ok(sceneOf({ ui: { week: true } }).bands.week.open && sceneOf({ ui: { week: false } }).bands.week.n > 0, '이번 주 줄이 있는 날이다');
    assert.deepEqual(run(740, 1100), [{ top: 612, behavior: 'auto' }], '묶음의 끝이 칸 아래 12px 위에 온다');
    assert.deepEqual(run(740, 2400), [{ top: 928, behavior: 'auto' }], '넘치면 단추가 맨 위에서 멈춘다');
    assert.deepEqual(run(200, 500), [], '이미 다 보이면 움직이지 않는다');
    at = 740; end = 1100; went.length = 0;
    draw(true);
    assert.deepEqual(went, [], '펼쳐 둔 채 다시 그릴 때는 움직이지 않는다');
    draw(false);
    assert.deepEqual(went, [], '접을 때도 움직이지 않는다');
  } finally { holder.getBoundingClientRect = before; m.view.dispose(); }
});

test('일을 하는 단추는 같은 자리를 이어 누르신 것을 받지 않는다. 첫 누름에 화면이 바뀌면 둘째 누름은 다음 줄을 넘기거나 읽지 않으신 물음에 답한다', () => {
  const m = mount(), hit = (c, detail) => { const n = m.sent.length; m.host.querySelector(`[data-c="${c}"]`).dispatchEvent(new m.window.MouseEvent('click', { bubbles: true, cancelable: true, detail })); return m.sent.length - n; };
  for (const [scene, does, picks] of [[sceneOf({ check: { ...CHECK(), fixes: CONSENT }, queue: { ...QUEUE, later: [] }, ui: { sel: 'check:backup' } }), 'ok:', ['row:', 'week', 'no:']], [sceneOf({ ui: { sel: 'queue:replies' } }), 'act:', ['row:', 'fine', 'ask:']]]) {
    const one = head => scene.controls.find(c => !c.off && c.id.startsWith(head)).id; m.view.render(scene);
    assert.deepEqual([1, 2, 3, 0].map(d => hit(one(does), d)), [1, 0, 0, 1], does); // 0은 키보드다
    for (const c of picks) assert.deepEqual([1, 2].map(d => hit(one(c), d)), [1, 1], c + ' 고르기와 닫기는 몇 번이든 받는다');
  }
});

test('뷰의 누름은 열쇠만 보낸다: 단추는 c, 칸은 field, 키는 key', () => {
  const m = mount();
  const s = sceneOf({ ui: { sel: 'setup:canon' } });
  m.view.render(s);
  const save = m.host.querySelector('[data-c="act:setup:canon:save"]');
  assert.ok(save && save.disabled, '네 칸이 비면 저장이 막혀 있다');
  const row = m.host.querySelector('[data-c^="row:"]');
  row.click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: row.getAttribute('data-c') });
  const input = m.host.querySelector('[data-field="oneLiner"]');
  input.value = '망원동 사진관';
  input.dispatchEvent(new m.window.Event('input', { bubbles: true }));
  assert.deepEqual(m.sent.at(-1), { act: 'field', key: 'oneLiner', value: '망원동 사진관' });
  // 한글을 조합하는 동안의 낱자는 보내지 않고, 조합이 끝나면 그 값을 보낸다(1단계 화면 검수 F3)
  const sentBefore = m.sent.length;
  input.value = '망원동 사진ㄱ';
  input.dispatchEvent(new m.window.Event('input', { bubbles: true, isComposing: true }));
  assert.equal(m.sent.length, sentBefore, '조합 중의 값은 보내지 않는다');
  input.value = '망원동 사진관 본점';
  input.dispatchEvent(new m.window.Event('compositionend', { bubbles: true }));
  assert.deepEqual(m.sent.at(-1), { act: 'field', key: 'oneLiner', value: '망원동 사진관 본점' });
  // 아무 데도 초점이 없을 때 키는 body로 온다
  m.document.body.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }));
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'down' });
  m.document.body.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'go' });
  input.focus();
  input.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'go' }, '적는 칸에서도 Ctrl Enter는 노란 단추');
  const n = m.sent.length;
  input.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }));
  assert.equal(m.sent.length, n, '적는 칸의 J는 글자다');
  row.dispatchEvent(new m.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'menu', id: row.getAttribute('data-c') });
  assert.equal(m.window.__errors.length, 0);
  m.view.dispose();
});
