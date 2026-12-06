// 솔리오 4축 메뉴(오늘 · 원클릭 · 사무실 · 커뮤니티)와 원클릭 허브 · Ctrl+K 팔레트의 컨트롤러 흐름(docs/디자인/솔리오_로비리디자인_20261206/설계.md 3절 · 4절).
// 컨트롤러를 기록용 가짜 화면으로 돌린다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';

const ACCOUNT = '20000000-0000-4000-8000-000000000002';
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }

function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], log: [],
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    openPalette() { view.log.push('palette'); return true; },
    toggleTheme() { view.log.push('theme'); return true; },
    openCommunity(id) { view.log.push('community:' + (id || '')); return true; },
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
function harness(t, options = {}) {
  const view = fakeView();
  const desk = new Set();
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    onDesktopAction: fn => { desk.add(fn); return () => desk.delete(fn); },
    ...options,
  };
  const env = { storage: memoryStorage(), setTimeout: (fn) => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  return { face, view, desktop: action => { for (const fn of desk) fn(action); }, room: () => view.last().room };
}
const signedIn = () => ({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
const board = (departments = [{ id: 'ddev', name: '개발부', folder: 'C:\\qa\\dev' }, { id: 'dplan', name: '기획부', folder: 'C:\\qa\\plan' }]) => ({
  ok: true, available: true, state: officeState(), departments, assignments: {}, settings: { view: 'tilted', manualCap: null },
  roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] },
});
function officeApi(answer, extra = {}) {
  let current = answer;
  return {
    set: next => { current = next; },
    api: {
      snapshot: async () => (typeof current === 'function' ? current() : current),
      watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
      ...extra,
    },
  };
}
const ideaBridge = { ideaSnapshot: async () => ({ ok: true, phase: 'idle', active: false }), ideaStart: async () => ({ ok: true }), ideaCancel: async () => ({ ok: true }), ideaResume: async () => ({ ok: true }) };
async function enter(t, options = {}) {
  const h = harness(t, options);
  await settle();
  h.face.setState(signedIn());
  await settle(24);
  return h;
}
const keysOf = hub => hub.groups.flatMap(g => g.items.map(i => i.key));

test('4축: an office account gets 오늘 · 원클릭 · 사무실 tabs, the fan lists the same axes, and the jelly follows the room', async t => {
  const h = await enter(t, { office: officeApi(board()).api });
  let r = h.room();
  assert.deepEqual(r.seg, { tabs: ['work', 'oneclick', 'office'], on: 'work', alert: false });
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.map(x => [x.key, x.label]), [['todo', '오늘'], ['oneclick', '원클릭'], ['office', '사무실']]);
  h.face.handle('close-switch');
  assert.equal(h.face.handle('seg', 'oneclick'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.todo.open, r.seg.on], ['oneclick', false, 'oneclick']);
  assert.equal(r.officeSubnav.on, null, '원클릭 허브에서는 하위 탭 줄이 서지 않는다');
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.seg.on, r.officeSubnav.on], ['office', 'office', 'office']);
  assert.deepEqual(r.officeSubnav.items.map(i => [i.key, i.label]), [['office', 'AI 직원'], ['subs', '구독']]);
  // 하위 탭 줄의 「구독」은 같은 사무실 축이다
  assert.equal(h.face.handle('room-go', 'subs'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.seg.on, r.officeSubnav.on], ['subs', 'office', 'subs']);
  assert.equal(h.face.handle('seg', 'work'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.todo.open, r.seg.on, r.officeSubnav.on], [true, 'work', null]);
});

test('4축: a plain member has two tabs, no office axis, and every old room-go key still answers', async t => {
  const h = await enter(t);
  let r = h.room();
  assert.deepEqual(r.seg.tabs, ['work', 'oneclick']);
  assert.equal(r.officeSubnav, null);
  assert.equal(h.face.handle('seg', 'office'), false, '사무실 축이 없으면 가지 않는다');
  for (const [key, ok, prog] of [['oneclick', true, 'oneclick'], ['subs', true, 'subs'], ['bizplan', true, 'bizplan'], ['office', false, null], ['todo', true, null]]) {
    assert.equal(h.face.handle('room-go', key), ok, key);
    await settle();
    if (prog) assert.equal(h.room().prog, prog, key);
  }
  assert.equal(h.room().todo.open, true);
});

test('4축: rooms that belong to no tab (settings, account, a plain member\'s 구독) select no tab, and a tab click comes straight back (Fable 검수 F4)', async t => {
  const h = await enter(t);
  // 사무실 축이 없는 회원의 구독은 오늘도 원클릭도 아니다
  assert.equal(h.face.handle('room-go', 'subs'), true);
  await settle();
  let r = h.room();
  assert.deepEqual([r.prog, r.todo.open, r.seg.on], ['subs', false, null]);
  assert.equal(r.officeSubnav, null);
  assert.equal(h.face.handle('seg', 'oneclick'), true);
  await settle();
  assert.equal(h.room().seg.on, 'oneclick', '원클릭을 누르면 바로 원클릭 칸');
  // 설정 곁방도 어느 칸도 아니다
  assert.equal(h.face.handle('oneclick-run', { kind: 'aside', key: 'settings' }), true);
  await settle();
  r = h.room();
  assert.equal(r.seg.on, null, '설정 곁방에서는 탭 선택이 꺼진다');
  assert.equal(h.face.handle('seg', 'work'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.todo.open, r.seg.on], [true, 'work'], '오늘을 누르면 곁방을 닫고 오늘 칸');
  // 사무실 축이 있는 계정의 구독은 그대로 사무실 칸이다
  const o = await enter(t, { office: officeApi(board()).api });
  assert.equal(o.face.handle('room-go', 'subs'), true);
  await settle();
  assert.equal(o.room().seg.on, 'office');
  assert.equal(o.face.handle('oneclick-run', { kind: 'aside', key: 'settings' }), true);
  await settle();
  assert.equal(o.room().seg.on, null);
  assert.equal(o.room().officeSubnav.on, null);
  assert.equal(o.face.handle('seg', 'office'), true);
  await settle();
  assert.equal(o.room().seg.on, 'office');
  // 화면: on이 null이면 모든 칸의 aria-selected가 false이고 젤리 알약이 숨는다
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("const none = g.on == null, first = none ? app.segBtns.find(b => !b.hidden) : null;"));
  assert.ok(view.includes("const on = !none && b.dataset.orbArg === g.on;"));
  assert.ok(view.includes("if (app.segJelly.hidden !== none) app.segJelly.hidden = none;"));
});

test('원클릭 허브: department features open straight in the chosen department, and the picker changes the target', async t => {
  const h = await enter(t, { office: officeApi(board()).api });
  assert.equal(h.face.handle('room-go', 'oneclick'), true);
  await settle();
  let hub = h.room().oneclick;
  assert.deepEqual(hub.departments, [{ id: 'ddev', name: '개발부' }, { id: 'dplan', name: '기획부' }]);
  assert.equal(hub.activeDeptId, 'ddev', '처음에는 첫 부서');
  assert.deepEqual(keysOf(hub), ['bizplan', 'contests', 'competitors', 'market-demand', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss'], '아이디어 띵킹 다리가 없는 PC에는 아이디어 정리가 없다');
  // 부서가 골라져 있으면 부서 기능마다 같은 「개발부에서 엽니다」를 되풀이하지 않는다. 읽는 이름에만 부서가 들어간다(카본 맹검 V2-c)
  assert.equal(hub.groups[0].items.find(i => i.key === 'competitors').status, '');
  assert.equal(hub.groups[0].items.find(i => i.key === 'competitors').deptName, '개발부');
  assert.equal(h.face.handle('oneclick-dept', 'dplan'), true);
  await settle();
  hub = h.room().oneclick;
  assert.equal(hub.activeDeptId, 'dplan');
  const cmp = hub.groups[0].items.find(i => i.key === 'competitors');
  assert.deepEqual(cmp.run, { kind: 'office-feature', feature: 'competitors', deptId: 'dplan' });
  assert.equal(h.face.handle('oneclick-run', cmp.run), true);
  await settle();
  const r = h.room();
  assert.equal(r.prog, 'office');
  assert.equal(r.seg.on, 'office');
  assert.equal(r.office.feature?.kind, 'competitors', '경쟁사 화면이 바로 열린다');
  assert.equal(r.office.feature?.departmentId, 'dplan', '고른 부서에서');
});

test('원클릭 허브: without a department the office opens with the add-department field, and idea thinking opens under 「사무실」', async t => {
  const off = officeApi(board([]), ideaBridge);
  const h = await enter(t, { office: off.api });
  h.face.handle('room-go', 'oneclick');
  await settle();
  let hub = h.room().oneclick;
  assert.equal(hub.deptNeeded, true, '부서가 없으면 「부서 만들기」');
  assert.ok(keysOf(hub).includes('idea'), '아이디어 띵킹 다리가 있으면 아이디어 띵킹이 선다');
  assert.equal(hub.groups[0].items.find(i => i.key === 'contests').status, '부서를 먼저 만듭니다');
  assert.equal(h.face.handle('oneclick-run', { kind: 'office-feature', feature: 'contests', deptId: null }), true);
  await settle();
  let r = h.room();
  assert.equal(r.prog, 'office');
  assert.equal(r.office.chat?.addOpen, true, '부서 더하기 칸이 열린다');
  assert.equal(r.office.feature, undefined);
  // 아이디어 띵킹: 부서가 생긴 판에서 「사무실」 대화를 고르고 화면에 펼치라고 한 번 알린다
  off.set(board());
  h.face.handle('room-go', 'oneclick');
  await settle(20);
  hub = h.room().oneclick;
  const idea = hub.groups[0].items.find(i => i.key === 'idea');
  assert.deepEqual(idea.run, { kind: 'office-idea', deptId: 'ddev' });
  assert.equal(h.face.handle('oneclick-run', idea.run), true);
  await settle();
  r = h.room();
  assert.equal(r.prog, 'office');
  assert.equal(r.office.chat?.sel, 'all');
  assert.equal(r.office.idea?.idea, true);
  assert.ok(Number.isInteger(r.office.idea?.seq));
});

test('Ctrl+K and command-menu: the main process opens the palette, and palette runs reach rooms, asides, axes and the theme', async t => {
  const community = { readFeed: async () => ({ ok: true, posts: [] }), createPost: async () => ({ ok: true }) };
  const h = await enter(t, { office: officeApi(board()).api, solioCommunity: community });
  h.desktop({ type: 'command-menu' });
  assert.deepEqual(h.view.log, ['palette'], '본체의 command-menu가 팔레트를 연다');
  assert.equal(h.room().communityOn, true);
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.map(x => x.key), ['todo', 'oneclick', 'office', 'community'], '커뮤니티 길이 있으면 넷째 축이 선다');
  h.face.handle('close-switch');
  await settle();
  assert.equal(h.face.handle('oneclick-run', { kind: 'theme-toggle' }), true);
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'community' }), true);
  assert.deepEqual(h.view.log.slice(1), ['theme', 'community:']);
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'oneclick' }), true);
  await settle();
  assert.equal(h.room().prog, 'oneclick');
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'workflows' }), false, '없는 방은 열지 않는다');
  assert.equal(h.face.handle('oneclick-run', { kind: 'aside', key: 'settings' }), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'work' }), true);
  await settle();
  assert.equal(h.room().todo.open, true);
  assert.equal(h.face.handle('oneclick-run', { kind: 'unknown' }), false);
  assert.equal(h.face.handle('oneclick-run', null), false);
});

test('the view wires the three-tab jelly, the palette button, the hub room, the office sub tabs and Ctrl+K', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /data-orb-arg="work">오늘<\/button>/);
  assert.match(src, /data-orb-arg="oneclick">원클릭<\/button>/);
  assert.match(src, /data-orb-arg="office" hidden>사무실/);
  assert.match(src, /data-orb-act="palette-open" data-palette-btn/);
  assert.match(src, /data-room="solio-oneclick"/);
  assert.match(src, /data-office-subnav/);
  assert.match(src, /data-command-palette/);
  assert.match(src, /\(event\.ctrlKey \|\| event\.metaKey\) && !event\.altKey && !event\.shiftKey && String\(event\.key \|\| ''\)\.toLowerCase\(\) === 'k'/);
  assert.match(src, /band: \[app\.here, app\.seg, app\.rail, subnavEl\]/, '계기판 자리는 하위 탭 줄 아래다. 좁은 창에서 둘째 줄로 내려간 젤리 홈도 잰다(GPT 검수 GB2)');
  assert.match(src, /const show = tabs\.includes\(b\.dataset\.orbArg\); if \(b\.hidden !== !show\) b\.hidden = !show;/, '권한 없는 탭은 숨는다');
  assert.match(src, /openPalette,/);
  const rail = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(rail, /원클릭 전체 보기/);
});

/* ── 실제 화면(orb-face-view.mjs)을 시험용 작은 DOM(fixtures/mini-dom.mjs)에 제품과 같은 길(mountOrbFace)로 붙여 본다 ── */
async function until(check, what, tries = 600) {
  for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await new Promise(r => setTimeout(r, 2)); }
  assert.fail(`기다린 모습이 오지 않았습니다: ${what}`);
}
const shown = el => { if (!el?.isConnected) return false; for (let n = el; n?.nodeType === 1; n = n.parentNode) if (n.hidden || n.inert) return false; return true; };

test('the real view: three jelly tabs, the hub on the lobby ground, office sub tabs, and Ctrl+K opens and closes the palette', async t => {
  const { createMiniWindow, MiniKeyboardEvent } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  globalThis.document = document;
  globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div');
  root.id = 'portal-entry';
  document.body.append(root);
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    office: officeApi(board()).api, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState(signedIn());
  const stage = root.querySelector('.orb-stage');
  const appLayer = root.querySelector('[data-layer="app"]');
  await until(() => face.clientMode() === 'app' && stage.dataset.ui === 'app' && !appLayer.inert, 'the signed-in app layer');
  const tab = arg => root.querySelector(`[data-orb-seg] [data-orb-arg="${arg}"]`);
  await until(() => shown(tab('office')), 'the 사무실 tab for an office account');
  assert.deepEqual(['work', 'oneclick', 'office'].map(a => tab(a).textContent.replace(/\s+/g, '')), ['오늘', '원클릭', '사무실']);
  // 원클릭 탭: 허브가 로비 바탕 위에 선다
  tab('oneclick').click();
  const hub = await until(() => { const r = root.querySelector('[data-room="solio-oneclick"]'); return shown(r) && r.querySelector('[data-oc-run]') ? r : null; }, 'the one-click hub');
  assert.equal(stage.dataset.lobby, 'oneclick');
  assert.equal(hub.querySelector('[data-oc-title]').textContent, '한 번 누르면 솔리오가 끝까지 해 둡니다.');
  assert.ok(hub.querySelector('[data-oc-run="competitors"]'));
  assert.ok(shown(hub.querySelector('[data-oc-dept]')), '부서가 있으면 대상 부서 고르기가 선다');
  assert.equal(tab('oneclick').getAttribute('aria-selected'), 'true');
  // 사무실 탭: 하위 탭 줄이 머리 아래에 선다
  tab('office').click();
  const sub = await until(() => { const n = root.querySelector('[data-office-subnav]'); return shown(n) && n.querySelector('[data-orb-arg="subs"]') ? n : null; }, 'the office sub tabs');
  assert.deepEqual([...sub.querySelectorAll('[data-orb-arg]')].map(b => b.textContent), ['AI 직원', '구독']);
  assert.equal(sub.querySelector('[data-orb-arg="office"]').getAttribute('aria-current'), 'page');
  assert.ok(!('lobby' in stage.dataset), '사무실은 검정 방 그대로다');
  // Ctrl+K: 팔레트가 열리고 입력칸에 초점, 화살표로 고르고 Esc로 닫으면 연 자리로 돌아간다
  const btn = root.querySelector('[data-palette-btn]');
  assert.ok(shown(btn), '「찾기」 단추가 선다');
  const from = tab('office');
  from.focus();
  from.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  const pal = root.querySelector('[data-command-palette]');
  await until(() => shown(pal), 'the palette');
  const input = pal.querySelector('[data-cmdk-input]');
  assert.equal(document.activeElement, input);
  const opts = [...pal.querySelectorAll('[role="option"]')];
  assert.ok(opts.length > 10);
  assert.equal(opts[0].getAttribute('aria-selected'), 'true');
  input.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(pal.querySelectorAll('[role="option"]')[1].getAttribute('aria-selected'), 'true');
  input.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(pal.hidden, true);
  assert.equal(document.activeElement, from, '연 자리로 초점이 돌아간다');
});

test('4축: a plain member without the office axis finds 「구독」 in the SOLIO fan and an empty-subscription link in the right rail (GPT 검수 GA4 · GC1)', async t => {
  const h = await enter(t);
  h.face.handle('open-switch');
  await settle();
  const rooms = h.view.last().fan.rooms;
  assert.deepEqual(rooms.map(x => [x.key, x.label]), [['todo', '오늘'], ['oneclick', '원클릭'], ['subs', '구독']]);
  assert.ok(rooms.every(x => !/[·—]/.test(x.label + x.desc)));
  h.face.handle('close-switch');
  await settle();
  // 구독이 하나도 없어도 오른쪽 레일의 팀 카드가 구독 방으로 이끈다
  const side = h.room().side;
  assert.deepEqual(side.team.go, { key: 'subs', label: '구독 연결' });
  assert.equal(side.team.lines[0].text, '연결한 AI 구독이 아직 없습니다');
  assert.equal(h.face.handle('room-go', 'subs'), true);
  await settle();
  assert.equal(h.room().prog, 'subs');
  h.face.handle('open-switch');
  await settle();
  const cur = h.view.last().fan.rooms.filter(x => x.current).map(x => x.key);
  assert.deepEqual(cur, ['subs'], 'only the subscriptions entry is marked current');
  // 사무실 축이 있는 계정은 펼침에 따로 「구독」을 두지 않는다(하위 탭 줄에 있다)
  const o = await enter(t, { office: officeApi(board()).api });
  o.face.handle('open-switch');
  await settle();
  assert.ok(!o.view.last().fan.rooms.some(x => x.key === 'subs'));
  // 팔레트도 같은 길을 낸다(화면이 구독 방을 열 수 있는지 넘긴다)
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("subsOn: ocRoom?.subsOn === true }),"));
  assert.equal(h.room().subsOn, true);
  const hubView = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  assert.ok(hubView.includes('subsOn: !!m.subsOn'));
});

test('좁은 사무실(390px): 「부서 만들기」는 목록 쪽을, 「아이디어 띵킹」는 대화 쪽을 먼저 보이고 연다(GPT 검수 GA1 · GA2)', async t => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  // 부서 더하기 칸(목록 안)으로 가는 새 요청이면 목록을 보인다. 초점은 같은 그리기의 applyRequests가 그 칸에 둔다
  const add = view.indexOf("else if (on && v.focus?.key === 'add' && applied.focus['solio-office'] !== v.focus.seq) inRoom = false;");
  assert.ok(add > 0);
  assert.ok(add < view.indexOf("app.ofc.classList.toggle('in-room', inRoom);", add), 'decided before the class is applied');
  // 아이디어 요청은 대화 쪽을 보인 뒤에 펼치고, 기능 화면이 덮고 있으면 요청을 쓰지 않고 남긴다
  assert.ok(view.includes("if (shown && v?.idea?.seq && v.idea.seq !== ideaSeq && !v.feature) { ideaSeq = v.idea.seq; inRoom = true; app.ofc.classList.add('in-room'); ideaView?.open?.(); }"));
  // 컨트롤러 쪽: 부서 만들기는 add 요청을, 아이디어 띵킹은 idea 요청을 싣는다
  const off = officeApi(board([]), ideaBridge);
  const h = await enter(t, { office: off.api });
  assert.equal(h.face.handle('oneclick-run', { kind: 'office-add' }), true);
  await settle();
  assert.equal(h.room().office.focus?.key, 'add');
  off.set(board());
  h.desktop?.({ type: 'noop' });
  const o2 = await enter(t, { office: officeApi(board(), ideaBridge).api });
  assert.equal(o2.face.handle('oneclick-run', { kind: 'office-idea', deptId: 'ddev' }), true);
  await settle();
  assert.ok(o2.room().office.idea?.seq > 0, 'the idea request carries a fresh seq');
});
