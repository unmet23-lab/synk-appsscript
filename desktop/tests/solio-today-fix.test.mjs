// 솔리오 「오늘」의 그 자리에서 끝내는 단추와 처음 할 일(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 4-1절, 4-2절, 7절).
// 허브가 처음 설정과 다시 할 수 있음을 줄에 붙이는지,
// 컨트롤러가 다리가 있을 때만 오늘 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md)에 줄을 세우고 그 자리에서 끝내는지 본다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOneclickCockpit, buildOfficeCockpit } from '../renderer/solio-oneclick-hub.mjs';
import { collectSetup, collectConsent, COLLECT_TEXT } from '../renderer/solio-collect-model.mjs';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';

const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);
const BANNED = /[·—]|Claude Code/;
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object'
  ? Object.entries(v).filter(([k]) => !['open', 'run', 'failOpen', 'rowOpen'].includes(k)).flatMap(([, x]) => strings(x)) : []);
const collectSnap = (over = {}) => ({ ok: true, on: true, consent: { needed: false, fields: ['oneLiner', 'industry'] }, provider: { last: null, reason: null }, engines: [], ...over });
const officeOf = (extra = {}) => buildOfficeCockpit({ todo: { queue: [], load: { office: 'ok' } }, now: NOW, ...extra });
const rowOf = (cockpit, key) => cockpit.rows.find(r => r.key === key);

/* ── 허브: 줄에 붙는 처음 설정과 다시 할 수 있음 ── */

test('허브: 사업 줄의 처음 설정은 내 가게 정보 비어 있음, 자료 모으기 꺼짐, 나라 없음, 조사 전 차례로 하나만 붙는다(4-2절)', () => {
  const setup = extra => { const s = rowOf(officeOf(extra), 'biz').setup; return s ? [s.word, s.title, s.label, s.open, s.fixable ?? null] : null; };
  const off = collectSetup(collectSnap({ on: false }));
  // 본체 실제 꼴: 처음 켜는 계정도 consent.needed가 참이고 까닭은 OFF다. 「다시」는 CONSENT_CHANGED일 때만
  const offRows = reason => ['contests', 'market-demand', 'competitors', 'oss'].map(feature => ({ feature, state: 'off', reason, lastDoneAt: null, nextAt: null, note: null }));
  const fresh = collectSetup(collectSnap({ on: false, consent: { needed: true, fields: ['한 줄 소개'] }, engines: offRows('OFF') }));
  const again = collectSetup(collectSnap({ on: false, consent: { needed: true, fields: ['한 줄 소개'] }, engines: offRows('CONSENT_CHANGED') }));
  assert.deepEqual([fresh.off, fresh.needed, again.off, again.needed], [true, false, true, true]);
  const noCountry = collectSetup(collectSnap({ engines: [{ feature: 'market-demand', state: 'blocked', reason: 'NO_COUNTRY' }] }));
  assert.deepEqual(setup({}), ['조사 전', '사업계획서 심사받기', '', { kind: 'room', key: 'bizplan' }, null]);
  assert.deepEqual(setup({ canonEmpty: true }), ['내 가게 정보 비어 있음', '내 가게 정보 채우기', '내 가게 정보 채우기', { kind: 'nav', target: 'design' }, null]);
  assert.deepEqual(setup({ collect: off }), ['자료 모으기 꺼짐', '자료 모으기 켜기', '모은 자료 보기', { kind: 'collect' }, 'collect-on']);
  assert.deepEqual(setup({ collect: fresh }), ['자료 모으기 꺼짐', '자료 모으기 켜기', '모은 자료 보기', { kind: 'collect' }, 'collect-on']);
  assert.deepEqual(setup({ collect: again }), ['다시 켜야 함', '자료 모으기 다시 켜기', '모은 자료 보기', { kind: 'collect' }, 'collect-on']);
  assert.deepEqual(setup({ collect: noCountry }), ['나라 고르기 전', '시장 수요를 볼 나라 고르기', '나라 고르기', { kind: 'collect' }, null]);
  // 한 줄에 여럿이 붙으면 위에 적은 차례로 하나만
  assert.equal(setup({ canonEmpty: true, collect: off })[0], '내 가게 정보 비어 있음');
  assert.equal(setup({ collect: { ...off, noCountry: true } })[0], '자료 모으기 꺼짐');
  // 심사하는 중이거나 받은 계획서가 확인을 기다리면 다시 올리라고 하지 않는다(그 확인은 처음 안내의 일감이 말한다)
  const plan = over => ({ ok: true, consent: null, busy: null, pending: null, notice: null, view: null, ...over });
  assert.equal(setup({ bizplan: plan() })[1], '사업계획서 심사받기');
  assert.deepEqual([setup({ bizplan: plan({ pending: { plan: { name: 'plan.docx' } } }) }), setup({ bizplan: plan({ busy: { at: NOW } }) })], [null, null]);
  assert.equal(rowOf(officeOf({ bizplan: plan({ busy: { at: NOW } }) }), 'biz').word, '심사 중');
  // 수집 판을 읽지 못했으면 수집의 처음 설정은 붙지 않는다
  assert.equal(collectSetup(null), null);
  assert.equal(collectSetup({ ok: false }), null);
  assert.equal(setup({ collect: null })[0], '조사 전');
  for (const extra of [{}, { canonEmpty: true }, { collect: off }, { collect: again }, { collect: noCountry }]) {
    const s = rowOf(officeOf(extra), 'biz').setup;
    for (const x of strings(s)) assert.doesNotMatch(x, BANNED, x);
    assert.ok(s.short && s.short.length <= 24, '목록의 둘째 줄에 설 짧은 글이 따로 있다: ' + s.short);
  }
});

test('허브: 사이트 방문자 줄은 볼 계정에만 서고, 읽지 못함과 오래됨을 경고로 말한다. 사이트가 열리는지는 솔리오 표준의 「내 사이트」가 따로 말한다', () => {
  const site = (visits, on = true) => rowOf(officeOf({ visitsOn: on, visits }), 'site'), says = r => [r.tone, r.word, r.line, r.unread];
  assert.equal(site({ visible: true }, false), undefined, '볼 수 없는 계정에는 줄이 없다');
  assert.deepEqual(says(site(null)), ['idle', '확인 전', '방문자 숫자를 아직 읽지 않았습니다', true]);
  assert.deepEqual(says(site({ visible: true })), ['ok', '최신', '방문자 숫자 최신', false]);
  assert.deepEqual(says(site({ visible: true, stale: true })), ['warn', '오래됨', '방문자 숫자를 새로 모으지 못했습니다', false]);
  assert.deepEqual(says(site({ visible: true, stale: true, problem: 'UNREADABLE' })), ['warn', '읽지 못함', '방문자 숫자를 읽지 못했습니다', false]);
  for (const v of [{ visible: true, stale: true }, { visible: true, problem: 'X' }]) assert.deepEqual([site(v).open, site(v).fixable, site(v).setup], [{ kind: 'room', key: 'visits' }, undefined, undefined]);
});

test('허브: 멈췄거나 꺼진 백업 줄의 단추는 「백업 상태 보기」다(다시 켜는 단추는 그 화면에 둔다)', () => {
  const backup = state => rowOf(buildOneclickCockpit({ backupOn: true, backupRaw: { ok: true, view: 'status', status: { state, writer: true, folders: 3 } }, now: NOW }), 'backup');
  assert.deepEqual([backup('paused').word, backup('paused').openLabel], ['멈춤', '백업 상태 보기']);
  assert.deepEqual([backup('off').word, backup('off').openLabel], ['꺼짐', '백업 상태 보기']);
  assert.equal(backup('safe').openLabel, undefined);
  assert.equal(backup('attention').openLabel, undefined);
});

test('허브: 조사가 한 번 돌았어도 처음 한 번이 남았으면 사업 줄은 「최신」이 아니고 그 일을 말한다(카본 화면 검수 E1)', () => {
  // 솔리오 자리가 한 번 모았고(돌았음) 새 소식은 없다
  const ranSeat = [{ feature: 'contests', deptId: 'solio', snap: { ok: true, read: { id: 'r1', picks: [] } } }];
  const bizOf = extra => rowOf(officeOf({ research: ranSeat, ...extra }), 'biz');
  const biz = extra => { const r = bizOf(extra); return [r.tone, r.word, r.setup?.word ?? null]; };
  const offRows = reason => ['contests', 'market-demand', 'competitors', 'oss'].map(feature => ({ feature, state: 'off', reason, lastDoneAt: null, nextAt: null, note: null }));
  const again = collectSetup(collectSnap({ on: false, consent: { needed: true, fields: ['한 줄 소개'] }, engines: offRows('CONSENT_CHANGED') }));
  const noCountry = collectSetup(collectSnap({ engines: [{ feature: 'market-demand', state: 'blocked', reason: 'NO_COUNTRY' }] }));
  assert.deepEqual(biz({}), ['ok', '최신', null], '남은 처음 설정이 없으면 최신이다');
  assert.deepEqual(biz({ collect: collectSetup(collectSnap()) }), ['ok', '최신', null], '켜져 있고 나라도 골랐으면 최신이다');
  assert.deepEqual(biz({ collect: again }), ['idle', '다시 켜야 함', '다시 켜야 함']);
  assert.deepEqual(biz({ collect: noCountry }), ['idle', '나라 고르기 전', '나라 고르기 전']);
  assert.deepEqual(biz({ collect: collectSetup(collectSnap({ on: false })) }), ['idle', '자료 모으기 꺼짐', '자료 모으기 꺼짐']);
  assert.deepEqual(biz({ canonEmpty: true, collect: again }), ['idle', '내 가게 정보 비어 있음', '내 가게 정보 비어 있음'], '여럿이면 내 가게 정보부터');
  // 경고가 있으면 경고로만 선다(멈춘 부서 조사관 하나)
  const broken = [...ranSeat, { feature: 'oss', deptId: 'd1', snap: { ok: true, broken: true } }];
  assert.deepEqual(biz({ research: broken, collect: again }).slice(0, 2), ['warn', '확인 필요']);
});

/* ── 컨트롤러: 다리가 있을 때만 단추를 세우고, 누르면 그 일을 한다 ── */

const ACCOUNT = '40000000-0000-4000-8000-000000000071';
const T0 = Date.now();
const D = 864e5, GB = 1024 ** 3;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
async function until(check, what, tries = 600) { for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(what); }

function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], copied: [], copyOk: true,
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {},
    openPalette() { return true; }, toggleTheme() { return true; }, openCommunity() { return true; }, closeCommunity() { return false; }, communityOpen: () => false,
    openMotif() { return true; }, closeMotif() {}, openExport() { return true; }, closeExport() {}, openBooks() { return true; }, closeBooks() {}, closeFeedback() {},
    copyText: async text => { view.copied.push(text); return view.copyOk; },
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
const draftTask = () => ({ id: 'q1', provider: 'codex', status: 'completed', reason: '', prompt: '견적 답장', departmentName: '견적부',
  createdAt: new Date(T0 - 3 * 3600e3).toISOString(), updatedAt: new Date(T0 - 3600e3).toISOString(),
  quoteSource: { parentId: 'p1', subject: '촬영 견적', from: '한가람 <gaeram@example.com>', date: new Date(T0 - 26 * 3600e3).toISOString() }, quoteOutcome: 'draft', answer: '견적을 보내 드립니다.' });
const board = box => ({
  ok: true, available: true, state: officeState(), departments: [], assignments: {}, settings: { view: 'tilted', manualCap: null },
  roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(),
  tasking: { tasks: box.tasks || [] },
});
const BACKUP_SAFE = { ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, spaceFree: 'on', lastBackupAt: new Date(T0 - 3600e3).toISOString() },
  space: { createdAt: new Date(T0 - 3600e3).toISOString(), drives: [{ letter: 'C', size: 512 * GB, free: 128 * GB }], groups: [] }, engine: { version: '1.4.0' }, feed: { version: '1.4.0' } };
const WEEKLY = { id: 'c1', service: 'claude', source: 'auto', kind: 'weekly', email: 'qa@example.com', live: { readAt: T0 - 60000, weekly: { usedPercent: 28, resetsAt: T0 + 3 * D } } };
/* box: 시험이 바꾸는 판. collect가 undefined면 수집 다리가 없는 판, canon이 undefined면 정본 다리가 없는 판이다. greeted면 처음 안내를 마친 계정이다 */
async function enter(t, box) {
  const calls = [];
  const view = fakeView();
  const ids = [];
  t.after(() => ids.forEach(clearTimeout));
  const office = {
    snapshot: async () => board(box), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
    featureSnapshot: async (feature, deptId) => ({ ok: true, departmentId: deptId }), featureAction: async () => ({ ok: true }),
    taskAction: async (id, kind) => { calls.push(`task:${id}:${kind}`); return { ok: true }; },
    ...(box.collect !== undefined ? {
      collectSnapshot: async () => { calls.push('collect.snapshot'); return structuredClone(box.collect); },
      ...(box.noAct ? {} : { collectAct: async (action, args) => { calls.push(`collect.${action}:${args?.accountKey || ''}`); return box.act ? box.act(action, args) : { ok: true }; } }),
    } : {}),
  };
  const audit = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } };
  const inspect = { ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: null, pcHygiene: null }, running: [] };
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    pcAudit: { snapshot: async () => audit, run: async () => audit, onChanged: () => () => {} },
    solioBackup: { snapshot: async () => BACKUP_SAFE, oneClick: async () => ({ ok: true }), onChanged: () => () => {} },
    subscriptions: { snapshot: async () => ({ ok: true, rows: [WEEKLY], check: { at: Date.now() } }), check: async () => { if (box.subsDown) throw new Error('offline'); return { ok: true, rows: [WEEKLY], check: { at: Date.now() } }; }, onChanged: () => () => {} },
    oneclickInspect: { snapshot: async () => structuredClone(inspect), run: async () => ({ ok: true }), refreshOffice: async () => ({ ok: true, skipped: true, reason: 'NOT_ALLOWED' }), onChanged: () => () => {} },
    rooms: {
      updates: { status: async () => ({ state: 'current', currentVersion: '0.6.2' }), check: async () => ({ state: 'current', currentVersion: '0.6.2' }), download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
      pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => ({ ok: true, profile: null }), seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
    },
    office,
    ...(box.ops ? { productBridges: { solioOps: box.ops } } : {}),
    ...(box.desktop ? { onDesktopAction: cb => { box.desktop = cb; return () => {}; } } : {}),
    ...(box.canon !== undefined ? { solioCanon: { snapshot: async () => structuredClone(box.canon), save: async p => { (box.saved ||= []).push(structuredClone(p)); return box.save ? box.save(p) : { ok: true }; }, onChanged: () => () => {} } } : {}),
  };
  const storage = memoryStorage();
  if (box.greeted) storage.setItem('synk.solio.firstrun.' + ACCOUNT, JSON.stringify({ v: 1, at: T0 - 10 * D, plan: 'skip', team: null, backup: null }));
  const env = { storage, now: () => Date.now() + (box.late || 0), setTimeout: (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); ids.push(id); return id; }, clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  await settle();
  box.before?.();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  return { face, view, calls, box, room: () => view.last().room };
}
/* 오늘 목록(한 목록 설계 3절). 누름은 모두 지금 장면의 단추 열쇠 하나로 간다 */
const list = h => h.room().today;
const press = (h, id) => h.face.handle('today-list', { act: 'c', id });
const rowsOf = h => Object.values(list(h).bands).flatMap(b => b.rows);
const rowIn = (h, id) => rowsOf(h).find(r => r.id === id) || null;
const actsOf = h => list(h).detail.acts.map(a => [a.label, a.kind, a.go]);
const pass = ms => new Promise(resolve => setTimeout(resolve, ms));
/* 그 줄이 설 때까지 기다려 고르고 자세히를 준다 */
async function choose(h, id) {
  await until(() => rowIn(h, id), `${id} 줄이 서지 않았습니다`);
  assert.equal(press(h, 'row:' + id), true);
  assert.equal(list(h).detail.id, id);
  return list(h).detail;
}
/* 점검을 누르고 두 회차가 모두 끝날 때까지 기다린다 */
async function swept(h) {
  const from = h.view.scenes.length;
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await until(() => h.view.scenes.slice(from).some(s => s.room?.today?.phase === 'running'), '점검이 시작되지 않았습니다');
  return until(() => { const r = h.room(); return r?.today?.phase === 'idle' && r.cockpit?.phase !== 'running' && r.officeCockpit?.phase !== 'running' ? r.today : null; }, '오늘 회차가 끝나지 않았습니다', 900);
}

test('컨트롤러: 자료 모으기가 꺼져 있으면 처음 할 일에 그 줄이 서고, 「켜기」는 보내는 내용을 펼치며 「이대로 켜기」로만 켠다. 켜면 줄이 빠지고 알림이 말한다', async t => {
  const h = await enter(t, { collect: collectSnap({ on: false }) });
  const d = await choose(h, 'setup:collect');
  assert.deepEqual([d.k, d.head, actsOf(h)], ['처음 할 일', '자료 모으기 켜기', [['켜기', 'do', true], ['모은 자료 보기', 'open', false], ['나중에 하기', 'skip', false]]]);
  const consent = () => list(h).detail.acts.find(a => a.id === 'setup:collect:fix').consent;
  // 안내를 펼치지 않은 확인과 닫기는 목록도 본체도 받지 않는다
  assert.deepEqual([press(h, 'ok:setup:collect:fix'), press(h, 'no:setup:collect:fix')], [false, false]);
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on', step: 'confirm' }), false);
  assert.ok(!h.calls.some(c => c.startsWith('collect.on')), '안내 없이 켜지 않는다');
  assert.equal(press(h, 'act:setup:collect:fix'), true);
  await settle(4);
  assert.deepEqual([consent().points[0], consent().confirm, consent().cancel], ['보내는 내용: 한 줄 소개, 업종', '이대로 켜기', '닫기'], '보내는 내용을 모두 보인다');
  assert.equal(press(h, 'act:setup:collect:fix'), false, '안내가 펼쳐진 동안 켜기 단추는 없다');
  assert.equal(press(h, 'no:setup:collect:fix'), true);
  await settle(4);
  assert.equal(consent(), null, '닫으면 접힌다');
  assert.equal(press(h, 'act:setup:collect:fix'), true);
  await settle(4);
  assert.ok(!h.calls.some(c => c.startsWith('collect.on')), '펼치고 닫고 다시 펼치는 동안에는 켜기를 보내지 않는다(GPT 화면 검수 GH3)');
  // 가짜 수집 상태는 켜기 요청을 받았을 때만 켜진다. 시험이 미리 켜 두면 요청이 언제 나갔는지 가리지 못한다
  h.box.act = action => { if (action === 'on') h.box.collect = collectSnap({ on: true }); return { ok: true }; };
  assert.equal(press(h, 'ok:setup:collect:fix'), true);
  assert.equal(rowIn(h, 'setup:collect').meta, '하는 중');
  await until(() => list(h).toast, '켠 결과가 오지 않았습니다');
  assert.deepEqual([list(h).toast, rowIn(h, 'setup:collect')], [{ text: COLLECT_TEXT.turnedOnToday, undo: false }, null], '줄은 빠지고 무엇을 켰는지 알림이 말한다');
  assert.equal(h.calls.filter(c => c === `collect.on:${ACCOUNT}`).length, 1);
  // 다른 곳에서 다시 껐으면 줄이 다시 서고, 지난 결과는 붙어 있지 않다
  h.box.collect = collectSnap({ on: false });
  assert.equal(h.face.handle('place', 'more'), true); await settle(4);
  assert.equal(h.face.handle('place', 'oneclick'), true);
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'sweep' }), true);
  await until(() => list(h).phase === 'idle' && rowIn(h, 'setup:collect'), '끈 뒤 줄이 다시 서지 않았습니다', 900);
  press(h, 'row:setup:collect');
  assert.equal(list(h).detail.note, '');
});

test('컨트롤러: 켜기가 계정이 바뀌어 거절되면 그 까닭이 자세히에 남고 다시 누를 수 있다. 엉뚱한 단추 누름은 받지 않는다', async t => {
  const h = await enter(t, { collect: collectSnap({ on: false }), act: () => ({ ok: false, code: 'AUTH_CHANGED' }) });
  await choose(h, 'setup:collect');
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'reread' }), false, '세우지 않은 단추는 받지 않는다');
  assert.equal(h.face.handle('today-fix', { key: 'todo', id: 'copy' }), false);
  assert.equal(press(h, 'act:setup:collect:fix'), true);
  await settle(4);
  assert.equal(press(h, 'ok:setup:collect:fix'), true);
  const d = await until(() => (list(h).detail?.note ? list(h).detail : null), '실패 결과가 오지 않았습니다');
  assert.deepEqual([d.id, d.note, d.fail, list(h).toast], ['setup:collect', COLLECT_TEXT.accountChanged, true, null]);
  assert.deepEqual(actsOf(h), [['켜기', 'do', true], ['모은 자료 보기', 'open', false], ['나중에 하기', 'skip', false]], '다시 켤 수 있고, 모은 자료로 가는 단추가 곁에 있다');
});

test('컨트롤러: 수집 다리가 없는 판에서는 자료 모으기 줄이 서지 않고(7절), 사업계획서 심사는 처음 안내를 마친 뒤에만 선다', async t => {
  const titles = h => rowsOf(h).map(r => r.title);
  const h = await enter(t, {});
  assert.deepEqual(titles(h), ['처음 안내 시작하기'], '처음 안내가 물을 일을 두 줄로 세우지 않는다');
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on' }), false);
  assert.ok(!h.calls.some(c => c.startsWith('collect.')));
  // 수집 판은 읽히는데 켜는 다리가 없는 판도 같다(켤 수 없는 「꺼짐」을 할 일로 세우지 않는다)
  assert.deepEqual(titles(await enter(t, { collect: collectSnap({ on: false }), noAct: true })), ['처음 안내 시작하기']);
  const done = await enter(t, { greeted: true });
  assert.deepEqual(titles(done), ['사업계획서 심사받기']);
  assert.deepEqual(actsOf(done), [['AI 심사 열기', 'open', true], ['나중에 하기', 'skip', false]]);
  assert.equal(press(done, list(done).controls.find(c => c.go).id), true);
  await settle(8);
  assert.deepEqual([done.room().prog, done.room().place], ['bizplan', { place: 'setup', room: 'bizplan' }]);
});

test('컨트롤러: 내 가게 정보가 비어 있으면 네 칸을 그 자리에서 적어 저장하고, 본체가 받으면 줄이 빠진다. 채운 칸이 있으면 서지 않는다', async t => {
  const empty = { ok: true, canon: { version: 2 }, expectedVersion: 2, sessionStamp: 's1', readiness: { percent: 0 }, bizplanAvailable: false };
  const h = await enter(t, { collect: collectSnap({ on: false }), canon: empty });
  const d = await choose(h, 'setup:canon');
  assert.deepEqual([d.kind, d.head, d.fields.map(f => f.label)], ['form', '내 가게 정보 채우기', ['하는 일', '손님', '상품', '가격']]);
  assert.equal(rowIn(h, 'setup:collect'), null, '자료 모으기는 내 가게 정보를 채운 다음 차례다');
  assert.equal(press(h, 'act:setup:canon:save'), false, '한 칸도 적지 않았으면 저장하지 않는다');
  assert.equal(h.face.handle('today-list', { act: 'field', key: 'oneLiner', value: '도자기 구독' }), true);
  h.box.save = () => { h.box.canon = { ...empty, canon: { version: 3, identity: { oneLiner: '도자기 구독' } }, expectedVersion: 3, readiness: { percent: 20 } }; return { ok: true, canon: h.box.canon.canon }; };
  assert.equal(press(h, 'act:setup:canon:save'), true);
  assert.equal(rowIn(h, 'setup:canon').meta, '하는 중');
  await until(() => list(h).toast, '저장한 결과가 오지 않았습니다');
  assert.deepEqual(h.box.saved, [{ canon: { identity: { oneLiner: '도자기 구독' } }, expectedVersion: 2, sessionStamp: 's1' }], '고친 칸만, 읽을 때의 판과 도장으로 보낸다');
  assert.deepEqual([list(h).toast.text, rowIn(h, 'setup:canon'), !!rowIn(h, 'setup:collect')], ['내 가게 정보를 저장했습니다.', null, true], '저장하면 빠지고 다음 할 일이 선다');
  const filled = await enter(t, { collect: collectSnap({ on: false }), canon: { ...empty, canon: { version: 2, identity: { oneLiner: '도자기 구독' } }, readiness: { percent: 20 } } });
  await until(() => rowIn(filled, 'setup:collect'), '자료 모으기 줄이 서지 않았습니다');
  assert.equal(rowIn(filled, 'setup:canon'), null);
});

test('컨트롤러: 웹에서 넣은 견적은 로그인 전에 와도 들어온 뒤 첫 할 일에 적히고, 다른 방이나 다른 공간에 있으면 오늘로 옮긴다', async t => {
  const quote = { industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 1, option: '', extra: 0 };
  const empty = { ok: true, canon: { version: 2 }, expectedVersion: 2, sessionStamp: 's1', readiness: { percent: 0 }, bizplanAvailable: false };
  const values = h => list(h).detail.fields.map(f => f.value);
  const box = { collect: collectSnap({ on: false }), canon: empty, greeted: true, desktop: true };
  box.before = () => box.desktop({ type: 'fill-store', quote });
  const h = await enter(t, box);
  await until(() => list(h)?.detail?.fields?.[0].value, '로그인 전에 온 값이 적히지 않았습니다');
  assert.deepEqual([h.room().prog, list(h).sel, values(h)], ['oneclick', 'setup:canon', ['케이크 공방', '', '딸기 케이크', '딸기 케이크 1호 42,000원']]);
  assert.equal(box.saved, undefined, '저장은 사람이 누른다');
  // 설정 방에 있으면 오늘로 옮겨 새 값을 적는다
  assert.equal(h.face.handle('prog', 'subs'), true);
  await settle();
  assert.equal(h.room().prog, 'subs');
  box.desktop({ type: 'fill-store', quote: { ...quote, product: '치즈 케이크 2호', price: 52000 } });
  await until(() => h.room()?.prog === 'oneclick' && values(h)[2] === '치즈 케이크', '오늘로 옮겨 적지 않았습니다');
  assert.equal(values(h)[3], '치즈 케이크 2호 52,000원');
  // 모양이 다른 행동은 받지 않는다
  box.desktop({ type: 'fill-store', quote: { industry: 'x' } });
  await settle();
  assert.equal(values(h)[2], '치즈 케이크');
});

test('컨트롤러: 견적 비서에서 「오늘에서 보내기」를 누르면 다른 방에 있어도 오늘로 옮겨 그 문의의 답장을 펼친다', async t => {
  const hex = n => String(n).repeat(24), names = ['', '김서연', '이민준', '박지우'];
  const reply = n => ({ mark: hex(n), title: '케이크 문의', kind: 'price', state: 'ready', to: { address: `guest${n}@example.com`, name: names[n] }, from: 'shop@example.com', provider: 'naver', said: '얼마인가요?', at: NOW - n * 60000, files: false,
    text: `안녕하세요. ${names[n]}님께 드리는 답장입니다.`, edited: false, late: false, quote: null, first: false, why: [], open: [], need: '', item: '', can: 'send', where: '네이버 메일', reason: null });
  const data = { source: '', shop: 's', revision: 'r1', asOf: '2026-12-24', orders: 0, recipes: [], cards: [1, 2, 3].map(n => ({ id: 'inbox-' + hex(n), kind: 'lead', title: '메일 문의', detail: '', draft: '', reply: reply(n) })), marks: { got: 0, firsts: {}, did: {} }, mail: { reading: false, on: true } };
  const ops = { snapshot: async () => ({ ok: true, data }), run: async () => ({ ok: true, data }) };
  const h = await enter(t, { collect: collectSnap(), greeted: true, desktop: true, ops }), at = () => [h.room().prog, h.room().deck.phase, list(h)?.sel, list(h)?.detail?.cur];
  await until(() => h.room().deck?.phase === 'hello', '첫 화면의 인사가 서지 않았습니다');
  // 첫인사를 보는 중이어도 그 카드를 바로 내민다
  h.box.desktop({ type: 'open-reply', card: 'inbox-' + hex(3) });
  await until(() => at()[1] === 'card', '그 답장의 카드가 서지 않았습니다');
  assert.deepEqual(at(), ['oneclick', 'card', 'queue:replies', 'ops:inbox-' + hex(3)]);
  // 다른 방에 있으면 오늘로 옮긴다
  assert.equal(h.face.handle('prog', 'subs'), true);
  await settle();
  h.box.desktop({ type: 'open-reply', card: 'inbox-' + hex(2) });
  await until(() => at()[0] === 'oneclick' && at()[3] === 'ops:inbox-' + hex(2), '오늘로 옮겨 펼치지 않았습니다');
  // 꼴이 다른 부탁은 듣지 않는다
  assert.equal(h.face.handle('prog', 'subs'), true);
  await settle();
  for (const card of ['inbox-1', 7, undefined]) h.box.desktop({ type: 'open-reply', card });
  await settle();
  assert.equal(h.room().prog, 'subs');
});

test('컨트롤러: 한 장씩 보기에서 첫인사나 첫 문의, 다른 카드를 보는 중에 웹에서 견적이 오면 값이 적힌 가게 정보 카드를 바로 내민다', async t => {
  const quote = { industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 1, option: '', extra: 0 };
  const empty = { ok: true, canon: { version: 2 }, expectedVersion: 2, sessionStamp: 's1', readiness: { percent: 0 }, bizplanAvailable: false };
  const shop = { source: '', shop: 's', revision: 'r1', asOf: '2026-12-24', orders: 0, recipes: [], cards: [], marks: { got: 0, firsts: {}, did: {} } };
  const ops = { snapshot: async () => ({ ok: true, data: shop }), run: async () => ({ ok: true, data: shop }) };
  const deck = h => h.room().deck;
  const go = (h, act) => h.face.handle('today-list', { act: 'deck', do: act });
  const write = (h, value) => h.face.handle('today-list', { act: 'ask', do: 'text', value });
  const shown = h => [deck(h).look, deck(h).phase, list(h).detail?.id, list(h).detail?.fields?.map(f => f.value)];
  const right = ['deck', 'card', 'setup:canon', ['케이크 공방', '', '딸기 케이크', '딸기 케이크 1호 42,000원']];
  const open = async over => {
    const h = await enter(t, { collect: collectSnap({ on: false }), canon: empty, desktop: true, ...over });
    await until(() => deck(h)?.phase === 'hello', '첫 화면의 인사가 서지 않았습니다');
    return h;
  };
  const webFill = async h => { h.box.desktop({ type: 'fill-store', quote }); await until(() => list(h).detail?.fields?.[0].value, '넣은 값이 보이지 않습니다'); };
  // 첫인사: 앱을 먼저 깔아 켜 둔 채 웹으로 돌아가 단추를 누른 새 회원
  const first = await open({ ops });
  assert.equal(deck(first).hello.go, '첫 문의 넣어 보기');
  await webFill(first);
  assert.deepEqual(shown(first), right);
  // 첫 문의 카드에 받은 글을 적던 중. 카드가 바뀌어도 적던 글은 그 카드에 남아 있다
  const ask = await open({ ops });
  go(ask, 'skip'); go(ask, 'start');
  assert.equal(deck(ask).phase, 'ask');
  write(ask, '토요일에 케이크 세 개 될까요?');
  await webFill(ask);
  assert.deepEqual(shown(ask), right);
  assert.equal(go(ask, 'ask'), true);
  assert.deepEqual([deck(ask).phase, deck(ask).ask.step, deck(ask).ask.text], ['ask', 'paste', '토요일에 케이크 세 개 될까요?']);
  // 다른 카드를 보는 중
  const other = await open({});
  go(other, 'skip'); go(other, 'start'); go(other, 'next');
  assert.deepEqual([deck(other).phase, list(other).detail.id], ['card', 'setup:firstrun']);
  await webFill(other);
  assert.deepEqual(shown(other), right);
  assert.equal(other.box.saved, undefined, '저장은 사람이 누른다');
});

test('컨트롤러: 웹에서 넣은 견적은 30분이 지나면 나중에 들어온 계정에 적지 않는다', async t => {
  const box = { collect: collectSnap({ on: false }), canon: { ok: true, canon: { version: 2 }, expectedVersion: 2, sessionStamp: 's1', readiness: { percent: 0 }, bizplanAvailable: false }, greeted: true, desktop: true };
  box.before = () => { box.desktop({ type: 'fill-store', quote: { industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 1, option: '', extra: 0 } }); box.late = 31 * 60e3; };
  const h = await enter(t, box);
  assert.deepEqual((await choose(h, 'setup:canon')).fields.map(f => f.value), ['', '', '', '']);
});

test('컨트롤러: 보낼 답장 초안은 문의 줄에서 복사하고 결과 한 줄이 남으며, 보냈어요로 끝내고 되돌릴 수 있다', async t => {
  const h = await enter(t, { tasks: [draftTask()] });
  const d = await choose(h, 'queue:replies');
  assert.deepEqual([d.kind, d.asks.map(a => a.who), d.draft.text], ['reply', ['한가람님 견적 문의'], '견적을 보내 드립니다.']);
  assert.deepEqual(actsOf(h), [['메일에 넣어 열기', 'open', true], ['초안 복사', 'copy', false], ['보냈어요', 'mark', false], ['AI 직원에서 보기', 'open', false], ['오늘은 넘기기', 'skip', false]]);
  const note = () => [list(h).detail.note, list(h).detail.fail];
  assert.equal(press(h, 'act:queue:quote:q1:copy'), true);
  await until(() => h.view.copied.length && !list(h).detail.acts.some(a => a.busy), '복사 결과가 오지 않았습니다');
  assert.deepEqual([h.view.copied, ...note()], [['견적을 보내 드립니다.'], '복사했습니다. 메일에서 보낸 뒤 「보냈어요」를 눌러 주세요.', false]);
  // 복사하지 못하면 까닭 한 줄이 남고, 그 초안이 있는 방을 여는 단추가 곁에 있다
  h.view.copyOk = false;
  assert.equal(press(h, 'act:queue:quote:q1:copy'), true);
  await until(() => list(h).detail.fail, '실패 결과가 오지 않았습니다');
  assert.deepEqual(note(), ['복사하지 못했습니다. AI 직원에서 답을 열어 복사해 주세요.', true]);
  // 복사한 지 0.6초 안의 보냈어요는 받지 않는다. 이 시험의 타이머는 곧바로 불려 화면이 저절로 풀리지 않으니 줄을 다시 눌러 새로 그린다
  assert.equal(press(h, 'act:queue:quote:q1:sent'), false);
  await pass(700);
  press(h, 'row:queue:replies');
  assert.equal(press(h, 'act:queue:quote:q1:sent'), true);
  assert.deepEqual([rowIn(h, 'queue:replies'), list(h).toast], [null, { text: '한가람님께 견적 답장을 보냈습니다.', undo: true }]);
  assert.equal(press(h, 'undo'), true);
  assert.deepEqual([!!rowIn(h, 'queue:replies'), list(h).sel, list(h).toast], [true, 'queue:replies', null]);
});

test('컨트롤러: 구독 사용량을 읽지 못한 점검 뒤에는 「다시 읽기」가 서고, 읽으면 줄이 빠지며 알림이 말한다', async t => {
  const h = await enter(t, { greeted: true, subsDown: true });
  await swept(h);
  const d = await choose(h, 'check:ai');
  assert.deepEqual([d.head, actsOf(h)[0]], ['AI 구독 사용량 다시 읽기', ['다시 읽기', 'do', true]]);
  h.box.subsDown = false;
  assert.equal(press(h, 'act:check:ai:fix'), true);
  await until(() => list(h).toast, '다시 읽은 결과가 오지 않았습니다');
  assert.deepEqual([list(h).toast.text, rowIn(h, 'check:ai')], ['다시 읽었습니다.', null]);
});
