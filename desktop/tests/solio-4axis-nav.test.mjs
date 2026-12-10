// 솔리오 2축 메뉴(점검실 | 사무실, 오른쪽 위 찾기 · 커뮤니티 · 알림 · 설정)와 두 원클릭 콕핏 · 한 번에 점검 · Ctrl+K 팔레트의 컨트롤러 흐름.
// 2026-12-06 유호님 최종 지시(시안 A 2축 통합 구조 + 기존 솔리오 순흑 톤), 2026-12-07 점검실 | 사무실 재편(docs/디자인/솔리오_점검실사무실원클릭_20261207/설계.md).
// 파일 이름은 앞 4축 판의 것을 그대로 쓴다.
// 컨트롤러를 기록용 가짜 화면으로 돌린다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createOrbFaceController, SWEEP_TIMING } from '../renderer/orb-face.mjs';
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
    openCommunity(id) { view.log.push('community:' + (id || '')); view.cmOpen = true; return true; },
    closeCommunity() { view.cmClosed = (view.cmClosed || 0) + 1; const was = !!view.cmOpen; view.cmOpen = false; return was; },
    communityOpen: () => !!view.cmOpen,
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
function harness(t, options = {}, envOver = {}) {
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
  const env = { storage: memoryStorage(), setTimeout: (fn) => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {}, ...envOver };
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
/* 끝 시간(5초 넘는 타이머)은 60초로 미루고 나머지는 바로 부른다. 시험이 끝나면 남은 타이머를 지워 프로세스가 1분 붙잡히지 않게 한다(GPT 4차 검수 GC7) */
function slowTimeout(t) {
  const ids = [];
  t.after(() => ids.forEach(clearTimeout));
  return (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); ids.push(id); return id; };
}
async function enter(t, options = {}, envOver = {}) {
  const h = harness(t, options, envOver);
  await settle();
  h.face.setState(signedIn());
  await settle(24);
  return h;
}
const keysOf = hub => hub.groups.flatMap(g => g.items.map(i => i.key));
const SUB_KEYS = r => r.officeSubnav?.items.map(i => i.key) || [];

test('2축: every member gets 점검실 · 사무실, Solio opens on 점검실 원클릭, and 사무실 opens 사무실 원클릭 first with its sub tabs standing', async t => {
  const h = await enter(t, { office: officeApi(board()).api });
  let r = h.room();
  assert.deepEqual([r.seg.tabs, r.seg.on, r.prog, r.todo.open], [['oneclick', 'office', 'design', 'custom'], 'oneclick', 'oneclick', false], '점검실 원클릭이 첫 화면이다');
  assert.ok(r.cockpit?.visible, '콕핏 장면');
  assert.deepEqual(r.cockpit.rows.map(x => [x.no, x.key]), [['01', 'pc'], ['02', 'backup'], ['03', 'ai'], ['04', 'runtime'], ['05', 'update']]);
  assert.deepEqual(SUB_KEYS(r), ['office-oneclick', 'todo', 'office', 'bizplan']);
  assert.deepEqual(r.officeSubnav.items.map(i => i.label), ['사무실 원클릭', '일감 확인', 'AI 직원', '사업계획서']);
  assert.equal(r.officeSubnav.on, null, '점검실에서는 사무실 하위 탭 줄이 서지 않는다');
  assert.deepEqual([r.subnav.axis, r.subnav.on, r.subnav.items.map(i => i.key)], ['oneclick', 'oneclick', ['oneclick', 'subs']], '점검실 하위 탭 줄이 선다(진단 · 백업 · 협업 흐름 다리가 없는 회원)');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.map(x => [x.key, x.label]), [['oneclick', '점검실'], ['office', '사무실'], ['design', '디자인실'], ['custom', '커스텀']]);
  h.face.handle('close-switch');
  // 사무실: 처음에는 사무실 원클릭이다(설계 0절 P1-1). 그 아래 하위 탭으로 일감 확인 · AI 직원 · 사업계획서를 오간다
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.todo.open, r.seg.on, r.officeSubnav.on, r.subnav.axis], ['office-oneclick', false, 'office', 'office-oneclick', 'office']);
  assert.ok(r.officeCockpit?.visible, '사무실 원클릭 장면');
  assert.deepEqual(r.officeCockpit.rows.map(x => x.key), ['todo', 'site', 'biz'], 'SNS 상태와 시스템 건강은 열린 운영 계정에만, AI 직원은 콕핏 줄이 아니다');
  assert.equal(h.face.handle('room-go', 'todo'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.todo.open, r.seg.on, r.officeSubnav.on], [true, 'office', 'todo']);
  // 일감 확인 → 사업계획서 → AI 직원을 한 번에 오간다
  assert.equal(h.face.handle('room-go', 'bizplan'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.todo.open, r.seg.on, r.officeSubnav.on], ['bizplan', false, 'office', 'bizplan']);
  assert.equal(h.face.handle('room-go', 'office'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.seg.on, r.officeSubnav.on], ['office', 'office', 'office']);
  assert.equal(h.face.handle('room-go', 'todo'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.todo.open, r.seg.on, r.officeSubnav.on], [true, 'office', 'todo']);
  // 점검실에 다녀와도 사무실은 직전 하위 탭으로 돌아간다
  h.face.handle('room-go', 'office');
  await settle();
  assert.equal(h.face.handle('seg', 'oneclick'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on], ['oneclick', 'oneclick']);
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().officeSubnav.on], ['office', 'office'], '직전에 보던 AI 직원으로 간다');
  // 옛 「오늘」(work)은 일감 확인이다
  assert.equal(h.face.handle('seg', 'work'), true);
  await settle();
  assert.deepEqual([h.room().todo.open, h.room().officeSubnav.on], [true, 'todo']);
});

test('2축: a plain member gets both tabs too, and every old room-go key still answers', async t => {
  const h = await enter(t);
  const r = h.room();
  assert.deepEqual(r.seg.tabs, ['oneclick', 'office', 'design', 'custom']);
  assert.deepEqual(SUB_KEYS(r), ['office-oneclick', 'todo', 'bizplan'], '사무실 원클릭, 일감 확인, 사업계획서는 모든 회원이 쓴다');
  assert.equal(h.face.handle('seg', 'office'), true, '사무실 칸은 모든 회원에게 열린다');
  await settle();
  assert.deepEqual([h.room().prog, h.room().todo.open, h.room().officeSubnav.on], ['office-oneclick', false, 'office-oneclick']);
  for (const [key, ok, prog] of [['oneclick', true, 'oneclick'], ['office-oneclick', true, 'office-oneclick'], ['subs', true, 'subs'], ['bizplan', true, 'bizplan'], ['office', true, null], ['backup', false, null], ['workflows', false, null], ['visits', false, null], ['health', false, null], ['rsi', false, null], ['pc', false, null], ['community', false, null], ['todo', true, null]]) {
    assert.equal(h.face.handle('room-go', key), ok, key);
    await settle();
    if (prog) assert.equal(h.room().prog, prog, key);
  }
  assert.equal(h.room().todo.open, true);
  assert.equal(h.face.handle('room-go', 'settings'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
});

test('2축: settings and account rooms select no tab, the head 설정 opens and closes settings, and a tab click comes straight back (Fable 검수 F4)', async t => {
  const h = await enter(t);
  assert.equal(h.face.handle('room-go', 'subs'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on, h.room().subnav.on], ['subs', 'oneclick', 'subs'], '구독과 정산은 점검실 하위 탭이다');
  // 머리 오른쪽 위 「설정」: 열고, 다시 누르면 닫아 원래 방으로 돌아간다
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  let last = h.view.last();
  assert.deepEqual([last.aside, last.room.seg.on, last.room.officeSubnav.on, last.room.checkupSubnav.on, last.room.subnav], ['settings', null, null, null, null], '설정 곁방에서는 탭 선택과 하위 탭 줄이 꺼진다');
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  last = h.view.last();
  assert.deepEqual([last.aside, last.room.prog], [null, 'subs'], '닫으면 원래 방(구독)이다');
  assert.equal(h.face.handle('oneclick-run', { kind: 'aside', key: 'settings' }), true);
  await settle();
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  last = h.view.last();
  assert.deepEqual([last.aside, last.room.prog, last.room.todo.open, last.room.seg.on], [null, 'office-oneclick', false, 'office'], '사무실을 누르면 곁방을 닫고 사무실 원클릭');
  // 콕핏 04 줄: 설정을 열고 업데이트 줄까지 내린다
  assert.equal(h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' }), true);
  await settle();
  last = h.view.last();
  assert.equal(last.aside, 'settings');
  assert.equal(last.room.inbox.look?.key, 'update');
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
  assert.deepEqual(keysOf(hub), ['bizplan', 'contests', 'competitors', 'market-demand', 'design-studio', 'design-canon', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss'], '아이디어 띵킹 다리가 없는 PC에는 아이디어 정리가 없다');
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

test('Ctrl+K and command-menu: the main process opens the palette, and palette runs reach rooms, asides, axes, the palette and the theme', async t => {
  const community = { readFeed: async () => ({ ok: true, posts: [] }), createPost: async () => ({ ok: true }) };
  const h = await enter(t, { office: officeApi(board()).api, solioCommunity: community });
  h.desktop({ type: 'command-menu' });
  assert.deepEqual(h.view.log, ['palette'], '본체의 command-menu가 팔레트를 연다');
  assert.equal(h.room().communityOn, true);
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.map(x => x.key), ['oneclick', 'office', 'design', 'custom', 'community'], '커뮤니티 길이 있으면 끝에 선다');
  h.face.handle('close-switch');
  await settle();
  assert.equal(h.face.handle('oneclick-run', { kind: 'theme-toggle' }), true);
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'community' }), true);
  assert.equal(h.face.handle('oneclick-run', { kind: 'palette' }), true, '콕핏 아래 「모든 도구 찾기」');
  assert.deepEqual(h.view.log.slice(1), ['theme', 'community:', 'palette']);
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'office' }), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().todo.open, h.room().seg.on], ['office-oneclick', false, 'office']);
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'office-oneclick' }), true, '팔레트의 「사무실 원클릭」');
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'oneclick' }), true);
  await settle();
  assert.equal(h.room().prog, 'oneclick');
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'workflows' }), false, '없는 방은 열지 않는다');
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'todo' }), true, '팔레트의 「일감 확인」');
  await settle();
  assert.equal(h.room().todo.open, true);
  assert.equal(h.face.handle('oneclick-run', { kind: 'aside', key: 'settings' }), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'work' }), true, '옛 nav work도 일감 확인으로 간다');
  await settle();
  assert.equal(h.room().todo.open, true);
  assert.equal(h.face.handle('oneclick-run', { kind: 'unknown' }), false);
  assert.equal(h.face.handle('oneclick-run', null), false);
});

test('the view wires the two-tab jelly, the always-on 설정, the palette button, the cockpit room, the office sub tabs and Ctrl+K', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /data-orb-arg="oneclick">점검실<\/button>/);
  assert.match(src, /data-orb-arg="office">사무실<i class="seg-dot"/);
  assert.ok(!/data-orb-arg="work">오늘<\/button>/.test(src), '3탭의 「오늘」은 사무실의 일감 확인으로 옮겼다');
  assert.match(src, /data-orb-act="settings-toggle" data-settings-btn aria-expanded="false"/);
  assert.match(src, /<span>설정<\/span><\/button>/);
  assert.match(src, /data-orb-act="palette-open" data-palette-btn/);
  assert.match(src, /data-room="solio-oneclick"/);
  assert.match(src, /createOneclickCockpitView\(ocEl/);
  assert.match(src, /data-office-subnav/);
  assert.match(src, /data-command-palette/);
  assert.match(src, /\(event\.ctrlKey \|\| event\.metaKey\) && !event\.altKey && !event\.shiftKey && String\(event\.key \|\| ''\)\.toLowerCase\(\) === 'k'/);
  assert.match(src, /band: \[app\.here, app\.seg, app\.rail, subnavEl\]/, '계기판 자리는 하위 탭 줄 아래다(GPT 검수 GB2)');
  assert.match(src, /const show = tabs\.includes\(b\.dataset\.orbArg\); if \(b\.hidden !== !show\) b\.hidden = !show;/);
  // 일감 확인(카드)이 서 있어도 하위 탭 줄은 그대로 선다
  assert.ok(src.includes("renderSubnav(solio && s.layer === 'app' && s.mode === 'app' && (!asideName || asideName === 'pc') ? room.subnav || null : null);"));
  // 두 콕핏이 같은 자리를 쓰고, 주 단추는 누른 콕핏을 함께 보낸다
  assert.ok(src.includes("onAction('oneclick-sweep', p.kind === 'office' ? 'office' : 'checkup')"));
  assert.ok(src.includes("(prog === 'oneclick' || prog === 'office-oneclick')"));
  // 설정 폭(--set-w)은 알림 · 커뮤니티 · 찾기처럼 잰다. 머리의 테마 아이콘은 늘 숨는다
  assert.ok(src.includes("const sw = sc && setBtn.offsetWidth ? setBtn.offsetWidth + 6 + 'px' : '';"));
  assert.ok(src.includes("if (sw !== setWidth) { setWidth = sw; if (sw) stageEl.style.setProperty('--set-w', sw); else stageEl.style.removeProperty('--set-w'); }"));
  assert.ok(src.includes('if (!app.themeBtn.hidden) app.themeBtn.hidden = true;'));
  assert.match(src, /openPalette,/);
});

/* ── 실제 화면(orb-face-view.mjs)을 시험용 작은 DOM(fixtures/mini-dom.mjs)에 제품과 같은 길(mountOrbFace)로 붙여 본다 ── */
async function until(check, what, tries = 600) {
  for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await new Promise(r => setTimeout(r, 2)); }
  assert.fail(`기다린 모습이 오지 않았습니다: ${what}`);
}
const shown = el => { if (!el?.isConnected) return false; for (let n = el; n?.nodeType === 1; n = n.parentNode) if (n.hidden || n.inert) return false; return true; };

test('the real view: two jelly tabs, the cockpit on the Solio black (no lobby cover in dark), office sub tabs over 일감 확인, the head 설정 and Ctrl+K', async t => {
  const { createMiniWindow, MiniKeyboardEvent } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  globalThis.document = document;
  globalThis.window = window;
  // 테마를 시험이 정하지 않는다. 실제 시작 HTML(renderer/index.html)이 적은 값 그대로 두고, 앱 기본값이 다크인지 본다(GPT 3차 검수 GC4)
  const startHtml = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  const startTheme = startHtml.match(/<html[^>]*\sdata-theme="([^"]*)"/)?.[1];
  if (startTheme !== undefined) document.documentElement.dataset.theme = startTheme; else delete document.documentElement.dataset.theme;
  const { readTheme } = await import('../renderer/solio-theme.mjs');
  assert.equal(readTheme({ doc: { documentElement: { dataset: {} } }, storage: null }), 'night', '아무 값도 없을 때의 앱 기본값은 다크(night)다');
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
  await until(() => shown(tab('office')), 'the 사무실 tab');
  assert.deepEqual([...root.querySelectorAll('[data-orb-seg] [role="tab"]')].map(b => b.textContent.replace(/\s+/g, '')), ['점검실', '사무실', '디자인실', '커스텀']);
  // 첫 화면: 콕핏. 다크에서는 로비 덮개를 쓰지 않는다
  const ck = await until(() => { const r = root.querySelector('[data-room="solio-oneclick"]'); return shown(r) && r.querySelector('[data-ck-open]') ? r : null; }, 'the one-click cockpit');
  assert.ok(!('lobby' in stage.dataset), '순흑 솔리오 무대 위에 바로 선다');
  assert.equal(stage.dataset.lobbyTheme, 'dark', '기본 테마는 다크다');
  assert.equal(tab('oneclick').getAttribute('aria-selected'), 'true');
  assert.deepEqual([...ck.querySelectorAll('[data-ck-open]')].map(b => b.dataset.ckOpen), ['pc', 'backup', 'ai', 'runtime', 'update']);
  // 점검실 하위 탭 줄이 콕핏 위에 선다
  const checkSub = await until(() => { const n = root.querySelector('[data-office-subnav]'); return shown(n) && n.querySelector('[data-orb-arg="oneclick"]') ? n : null; }, 'the checkup sub tabs');
  assert.deepEqual([checkSub.getAttribute('aria-label'), [...checkSub.querySelectorAll('[data-orb-arg]')].map(b => b.textContent)], ['점검실의 방', ['점검실 원클릭', '구독과 정산']]);
  assert.equal(checkSub.querySelector('[data-orb-arg="oneclick"]').getAttribute('aria-current'), 'page');
  assert.ok(ck.querySelector('[data-oc-title]').textContent.length > 0);
  // 백업이 준비되지 않은 계정은 점검만 약속한다(GPT 검수 GB8 · GC1)
  assert.equal(ck.querySelector('[data-ck-run]').textContent, '한 번에 점검하기');
  assert.ok(ck.querySelector('.ck-arc'), '원형 계기판');
  for (const b of ck.querySelectorAll('button')) assert.ok(!/[·—]|Claude Code/.test(b.textContent + (b.getAttribute('aria-label') || '')), b.textContent);
  // 머리 오른쪽 단추 넷(찾기 · 커뮤니티 · 알림 · 설정)은 Tab으로 닿는다: tabindex -1도, disabled도 아니다(GPT 3차 검수 GC2)
  for (const sel of ['[data-palette-btn]', '.community-btn', '[data-inbox-btn]', '[data-settings-btn]']) {
    const b = root.querySelector(sel);
    assert.ok(b, sel);
    assert.notEqual(b.getAttribute('tabindex'), '-1', sel + ' tabindex');
    assert.ok(b.disabled !== true && !b.hasAttribute('disabled'), sel + ' disabled');
  }
  // 머리의 설정: 서 있고, 누르면 설정 곁방이 열리며 눌린 채로 보인다. 다시 누르면 닫힌다
  const setBtn = root.querySelector('[data-settings-btn]');
  assert.ok(shown(setBtn));
  assert.ok(root.querySelector('[data-theme-toggle]').hidden, '머리의 테마 아이콘은 숨는다');
  setBtn.click();
  await until(() => shown(root.querySelector('[data-room="settings"]')), 'the settings room');
  assert.equal(setBtn.getAttribute('aria-expanded'), 'true');
  setBtn.click();
  await until(() => !shown(root.querySelector('[data-room="settings"]')) && shown(root.querySelector('[data-room="solio-oneclick"]')), 'back to the cockpit');
  assert.equal(setBtn.getAttribute('aria-expanded'), 'false');
  // 알림함이 열려 있어도 머리의 「설정」과 「찾기」는 잠기지 않는다. 설정을 누르면 알림함이 닫히고 설정이 열린다(GPT 검수 GA4)
  const ibBtn = root.querySelector('[data-inbox-btn]');
  await until(() => shown(ibBtn), 'the inbox button');
  ibBtn.click();
  await until(() => 'inbox' in stage.dataset, 'the inbox open');
  assert.ok(root.querySelector('[data-room="solio-oneclick"]').inert, '알림함 밑의 본문은 잠긴다');
  assert.ok(shown(setBtn) && !setBtn.inert, '설정은 잠기지 않는다');
  assert.ok(shown(root.querySelector('[data-palette-btn]')) && !root.querySelector('[data-palette-btn]').inert, '찾기도 잠기지 않는다');
  setBtn.click();
  await until(() => shown(root.querySelector('[data-room="settings"]')) && !('inbox' in stage.dataset), 'settings over a closed inbox');
  setBtn.click();
  await until(() => !shown(root.querySelector('[data-room="settings"]')) && shown(root.querySelector('[data-room="solio-oneclick"]')), 'back to the cockpit again');
  // 사무실: 사무실 원클릭이 먼저고(같은 콕핏 자리에 사무실 장면), 하위 탭의 일감 확인으로 카드가 선다. 카드 위에도 하위 탭 줄이 선다
  tab('office').click();
  const sub = await until(() => { const n = root.querySelector('[data-office-subnav]'); return shown(n) && n.querySelector('[data-orb-arg="todo"]') ? n : null; }, 'the office sub tabs');
  assert.deepEqual([sub.getAttribute('aria-label'), [...sub.querySelectorAll('[data-orb-arg]')].map(b => b.textContent)], ['사무실의 방', ['사무실 원클릭', '일감 확인', 'AI 직원', '사업계획서']]);
  const ock = await until(() => { const r = root.querySelector('[data-room="solio-oneclick"]'); return shown(r) && r.querySelector('[data-ck-open="biz"]') ? r : null; }, 'the office cockpit');
  assert.equal(ock.getAttribute('aria-label'), '사무실 원클릭');
  assert.deepEqual([...ock.querySelectorAll('[data-ck-open]')].map(b => b.dataset.ckOpen), ['todo', 'site', 'biz']);
  assert.equal(ock.querySelector('[data-ck-run]').textContent, '사무실 한 번에 최신화');
  sub.querySelector('[data-orb-arg="todo"]').click();
  await until(() => root.querySelector('[data-office-subnav] [data-orb-arg="todo"]')?.getAttribute('aria-current') === 'page', '일감 확인 tab current');
  assert.equal(stage.dataset.lobby, 'todo', '일감 확인은 로비(다크는 순흑) 카드다');
  assert.ok('subnav' in stage.dataset, '카드가 하위 탭 줄 아래에서 시작하게 무대에 적는다');
  sub.querySelector('[data-orb-arg="office"]').click();
  await until(() => root.querySelector('[data-office-subnav] [data-orb-arg="office"]')?.getAttribute('aria-current') === 'page', 'AI 직원 tab current');
  assert.ok(!('lobby' in stage.dataset), 'AI 직원은 검정 방 그대로다');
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
  assert.ok(opts.some(o => o.textContent.startsWith('일감 확인')), '팔레트에서 일감 확인을 찾는다');
  // 연 직후에는 첫 항목이 골라져 있다(GPT 3차 검수 GC3)
  assert.equal(opts[0].getAttribute('aria-selected'), 'true', '첫 항목이 골라져 있다');
  assert.ok(opts.slice(1).every(o => o.getAttribute('aria-selected') !== 'true'), '다른 항목은 골라져 있지 않다');
  input.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(pal.querySelectorAll('[role="option"]')[1].getAttribute('aria-selected'), 'true');
  input.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(pal.hidden, true);
  assert.equal(document.activeElement, from, '연 자리로 초점이 돌아간다');
  assert.deepEqual(window.__errors || [], [], '화면 오류 0');
});

test('2축: a plain member finds 「구독과 정산」 under 점검실 and an empty-subscription link in the right rail (GPT 검수 GA4 · GC1)', async t => {
  const h = await enter(t);
  h.face.handle('open-switch');
  await settle();
  const rooms = h.view.last().fan.rooms;
  assert.deepEqual(rooms.map(x => [x.key, x.label]), [['oneclick', '점검실'], ['office', '사무실'], ['design', '디자인실'], ['custom', '커스텀']]);
  assert.ok(h.room().checkupSubnav.items.some(i => i.key === 'subs' && i.label === '구독과 정산'), '구독과 정산은 점검실의 하위 탭이다');
  assert.ok(rooms.every(x => !/[·—]/.test(x.label + x.desc)));
  h.face.handle('close-switch');
  await settle();
  const side = h.room().side;
  assert.deepEqual(side.team.go, { key: 'subs', label: '구독 연결' });
  assert.equal(side.team.lines[0].text, '연결한 AI 구독이 아직 없습니다');
  assert.equal(h.face.handle('room-go', 'subs'), true);
  await settle();
  assert.equal(h.room().prog, 'subs');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.filter(x => x.current).map(x => x.key), ['oneclick'], '구독과 정산에서는 점검실이 지금 자리다');
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("subsOn: ocRoom?.subsOn === true }),"));
  assert.equal(h.room().subsOn, true);
  const hubView = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  assert.ok(hubView.includes('subsOn: !!m.subsOn'));
});

/* ── 원클릭 「한 번에 점검」(runOneclickSweep) ──
   단계 사이 간격은 컨트롤러의 타이머로 돈다. 시험의 타이머는 0ms로 돌고, 가짜 다리는 바로 답한다 */
const NOW = Date.now();
const GB = 1024 ** 3;
const STEP_TIMEOUTS = [SWEEP_TIMING.pc, SWEEP_TIMING.backup, SWEEP_TIMING.ai, SWEEP_TIMING.runtime, SWEEP_TIMING.update];
/* 점검실 본체 점검(oneclickInspect)의 가짜. run이 오기 전에는 확인한 적 없는 판(idle)이다 */
const TOOLS_OK = [['claude', 'Claude', '2.1.3'], ['codex', 'Codex', '0.60.1'], ['gemini', 'Gemini', '0.18.0'], ['node', 'Node.js', '22.11.0'], ['git', 'Git', '2.47.1']].map(([id, label, version]) => ({ id, label, version, status: 'ok' }));
function inspectFake(calls = [], { tools = TOOLS_OK, secrets = { status: 'ok', reposChecked: 1, failedRepos: 0, riskCount: 0, items: [] } } = {}) {
  const listeners = new Set();
  const state = { ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: null, pcHygiene: null }, running: [] };
  return {
    state, emit: () => { for (const fn of [...listeners]) fn(); },
    api: {
      snapshot: async () => structuredClone(state),
      run: async ({ scope = 'all' } = {}) => {
        calls.push('inspect.run:' + scope);
        const at = Date.now();
        if (scope !== 'pc-hygiene') { state.aiRuntime = { status: tools.every(x => x.status === 'ok') ? 'ok' : 'warn', tools }; state.checkedAt.aiRuntime = at; }
        if (scope !== 'ai-runtime') { state.pcHygiene = { secrets, aiCaches: { totalBytes: 0, capped: false, items: [] } }; state.checkedAt.pcHygiene = at; }
        return structuredClone(state);
      },
      refreshOffice: async ({ target } = {}) => { calls.push('inspect.refresh:' + target); return { ok: true, skipped: true, reason: 'NOT_ALLOWED' }; },
      onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    },
  };
}
const WEEKLY = (left, service = 'claude', id = 'c1') => ({ id, service, source: 'auto', kind: 'weekly', email: 'qa@example.com', live: { readAt: NOW - 60000, weekly: { usedPercent: 100 - left, resetsAt: NOW + 3 * 86400e3 } } });
const BACKUP_SNAP = {
  safe: { ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, spaceFree: 'on', lastBackupAt: new Date(NOW - 3600e3).toISOString() }, space: { createdAt: new Date(NOW - 3600e3).toISOString(), drives: [{ letter: 'C', size: 512 * GB, free: 128 * GB }], groups: [{ grade: 'auto', group: 'cache', bytes: 2 * GB }] }, engine: { version: '1.4.0' }, feed: { version: '1.4.0' } },
  none: { ok: true, available: true, view: 'no-engine', status: null, engine: { installed: false }, install: { phase: 'idle' }, feed: {} },
  paused: { ok: true, available: true, view: 'status', status: { state: 'paused', writer: true, folders: 2 } },
};
function sweepBridges({ audit = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } }, backup = 'safe', subsRows = [WEEKLY(72)], update = { state: 'current', currentVersion: '0.6.2' } } = {}) {
  const calls = [];
  let snap = BACKUP_SNAP[backup];
  return {
    calls,
    options: {
      pcAudit: { snapshot: async () => audit, run: async arg => { calls.push('audit.run:' + arg?.scope); return audit; }, onChanged: () => () => {} },
      // 실제 IPC처럼 요청을 받으면 추적 상태를 적고, 같은 계정의 다음 조회에 그 답을 돌려준다(desktop/src/solio-backup.cjs, GPT 3차 검수 GC1)
      solioBackup: { snapshot: async () => { calls.push('backup.snapshot'); return snap; },
        oneClick: async () => {
          calls.push('backup.oneClick');
          const at = new Date().toISOString();
          snap = { ...snap, oneclick: { stage: 'answered', result: 'done', at, answeredAt: at }, status: { ...snap.status, lastBackupAt: at } };
          return { ok: true };
        }, onChanged: () => () => {} },
      subscriptions: { snapshot: async () => ({ ok: true, rows: subsRows, check: { at: NOW } }), check: async () => { calls.push('subs.check'); return { ok: true, rows: subsRows, check: { at: NOW } }; }, onChanged: () => () => {} },
      oneclickInspect: inspectFake(calls).api,
      rooms: {
        updates: { status: async () => update, check: async () => { calls.push('updates.check'); return update; }, download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
        pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => { calls.push('pc.again'); return { ok: true, profile: null }; }, seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
      },
    },
  };
}
async function sweepDone(h, tries = 400) {
  for (let i = 0; i < tries; i++) { if (h.room()?.cockpit?.phase === 'done') return h.room().cockpit; await tick(); await new Promise(r => setTimeout(r, 2)); }
  assert.fail('한 번에 점검이 끝나지 않았습니다: ' + JSON.stringify(h.room()?.cockpit?.phase));
}

test('한 번에 점검: the five steps run in order, the gauge fills 0 → 20 → 40 → 60 → 80 → 100, and a healthy PC ends on 모두 최신', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  let c = h.room().cockpit;
  assert.deepEqual([c.phase, c.percent, c.stage, c.cta.label, c.foot], ['idle', 0, '점검 전', '한 번에 점검하고 백업', '아직 한 번도 점검하지 않았습니다']);
  // 들어오자마자 읽어 둔 판으로 줄이 실제 상태를 말한다
  assert.deepEqual(c.rows.map(r => [r.key, r.tone, r.word]), [['pc', 'ok', '양호'], ['backup', 'ok', '지키는 중'], ['ai', 'ok', '양호'], ['runtime', 'idle', '점검 전'], ['update', 'ok', '최신']], 'AI 도구는 누르기 전에 재지 않아 점검 전이다');
  assert.deepEqual([c.rows[0].value, c.rows[0].unit, c.rows[1].value, c.rows[2].value, c.rows[4].value], ['128', 'GB 여유', '3', '72', '0.6.2']);
  const before = h.view.scenes.length;
  assert.equal(h.face.handle('oneclick-sweep'), true);
  c = await sweepDone(h);
  const seen = [];
  for (const s of h.view.scenes.slice(before)) { const k = s.room?.cockpit; if (k && !seen.includes(k.percent)) seen.push(k.percent); }
  assert.deepEqual(seen, [0, 20, 40, 60, 80, 100], '게이지가 튀지 않고 다섯 번에 나눠 차오른다');
  const stages = [...new Set(h.view.scenes.slice(before).map(s => s.room?.cockpit?.stage).filter(Boolean))];
  assert.deepEqual(stages, ['01 PC 점검', '02 파일 백업', '03 구독 확인', '04 도구 확인', '05 최신 확인', '모두 최신']);
  assert.deepEqual([c.phase, c.percent, c.headline, c.cta.label, c.foot], ['done', 100, '모든 영역을 최신으로 확인했습니다', '다시 점검하고 백업', '마지막 확인 방금'], '다시 누르면 백업도 다시 부탁하므로 그렇게 말한다(GPT 2차 검수 GB1)');
  assert.ok(c.rows.every(r => r.checked && r.tone === 'ok'));
  assert.deepEqual(b.calls.filter(x => x !== 'backup.snapshot' && !x.startsWith('inspect.')), ['audit.run:all', 'pc.again', 'backup.oneClick', 'subs.check', 'updates.check'], '지키는 중인 백업만 지금 백업을 부탁한다');
  assert.deepEqual(b.calls.filter(x => x.startsWith('inspect.')), ['inspect.run:pc-hygiene', 'inspect.run:ai-runtime'], '01은 비밀키 위생과 캐시를, 04는 AI 도구를 잰다');
  assert.deepEqual([c.rows[3].tone, c.rows[3].word, c.rows[3].value], ['ok', '정상', '5/5']);
  // 요청 뒤 다시 읽은 판에는 이번 요청의 답(했음)이 들어 있다. 그 판으로 지키는 중이다(GPT 3차 검수 GC1)
  assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['ok', '지키는 중']);
  const i = b.calls.indexOf('backup.oneClick');
  assert.ok(b.calls.slice(i + 1).includes('backup.snapshot'), '요청 뒤 백업 판을 다시 읽었다');
  assert.match(c.rows[1].line, /마지막 백업 방금/, '요청의 결과가 판에 들어갔다');
});

test('한 번에 점검: warnings end on 점검 완료 with each row in 확인 필요, 한도 적음 or 업데이트 필요, and no banned marks in any row', async t => {
  const b = sweepBridges({
    audit: { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'warn' }, { id: 'updates', status: 'ok' }] }, startup: { items: [{ name: 'Helper', status: 'ok', impact: 'high', enabled: true, signature: 'valid' }] } },
    subsRows: [WEEKLY(5), { id: 'g1', service: 'gpt', source: 'auto', kind: 'weekly', state: 'needs-login' }],
    update: { state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' },
  });
  const h = await enter(t, b.options);
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.equal(c.stage, '점검 완료');
  assert.deepEqual(c.rows.map(r => [r.key, r.tone, r.word]), [['pc', 'warn', '확인 필요'], ['backup', 'ok', '지키는 중'], ['ai', 'warn', '재로그인'], ['runtime', 'ok', '정상'], ['update', 'warn', '업데이트 필요']]);
  assert.equal(c.headline, '확인이 필요한 영역이 3곳 남아 있습니다');
  assert.match(c.rows[0].line, /보안 항목 1건 확인 필요, 무거운 시작 앱 1개/);
  assert.deepEqual(c.rows[2].gauge.items.map(i => [i.name, i.pct, i.relogin, i.low]), [['Claude', 5, false, true], ['Codex', null, true, false]]);
  assert.equal(c.rows[4].line, '새 업데이트가 있습니다 (솔리오 0.6.3, 설정에서 업데이트)', 'PC 앱과 자동 백업을 한 업데이트로 말한다');
  for (const r of c.rows) assert.ok(!/[·—]|Claude Code/.test(r.line + r.word + r.title + r.aria), r.aria);
});

test('한 번에 점검: a backup engine that is not installed or paused is never asked to back up (no admin prompt), and the step honestly asks for a look', async t => {
  const b = sweepBridges({ backup: 'none' });
  const h = await enter(t, b.options);
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(!b.calls.includes('backup.oneClick'), '설치 전 엔진에는 지금 백업을 부탁하지 않는다');
  assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['warn', '설치 필요']);
  const paused = sweepBridges({ backup: 'paused' });
  const p = await enter(t, paused.options);
  p.face.handle('oneclick-sweep');
  const pc = await sweepDone(p);
  assert.ok(!paused.calls.includes('backup.oneClick'), '멈춘 엔진도 깨우지 않는다');
  assert.deepEqual([pc.rows[1].tone, pc.rows[1].word], ['warn', '멈춤']);
});

test('한 번에 점검: a second press while it runs is refused, and an account change or sign-out drops the run and its late answers', async t => {
  const b = sweepBridges();
  const audit = await b.options.pcAudit.snapshot();
  let release = null;
  b.options.pcAudit.run = () => new Promise(r => { release = () => r(audit); });
  // 기다림 끝(12초)은 시험에서도 길게 두어, 붙잡힌 단계가 저절로 넘어가지 않게 한다
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await settle();
  let c = h.room().cockpit;
  assert.deepEqual([c.phase, c.rows[0].tone, c.rows[0].word, c.cta.disabled, c.cta.label], ['running', 'run', '점검 중', true, '점검하는 중']);
  assert.equal(h.face.handle('oneclick-sweep'), false, '도는 동안 다시 누르면 받지 않는다');
  h.face.setState({ status: 'signed-in', accountKey: '70000000-0000-4000-8000-000000000007', generation: 2 });
  await settle(30);
  release?.();
  await settle(30);
  c = h.room()?.cockpit;
  assert.ok(c, 'the other account sees a cockpit');
  assert.deepEqual([c.phase, c.percent, c.lastRunAt], ['idle', 0, null], '앞 계정의 점검은 버린다');
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 3 });
  await settle(30);
  assert.equal(h.face.handle('oneclick-sweep'), false, '로그아웃한 뒤에는 돌지 않는다');
});

test('한 번에 점검: steps keep at least 550ms apart when motion is on, and follow each other at once with reduced motion', async t => {
  const waits = [];
  const spy = { setTimeout: (fn, ms) => { waits.push(ms); return setTimeout(fn, 0); } };
  const m = await enter(t, sweepBridges().options, spy);
  waits.length = 0;
  m.face.handle('oneclick-sweep');
  await sweepDone(m);
  // 단계 사이 간격은 단계마다 하나, 모두 500ms 이상이다(GPT 검수 GC6: [1]을 넣어도 통과하던 것을 막는다)
  const gaps = waits.filter(ms => !STEP_TIMEOUTS.includes(ms));
  assert.equal(gaps.length, 5, '움직임이 켜져 있으면 단계마다 간격을 둔다: ' + waits.join(','));
  assert.ok(gaps.every(ms => ms >= 500 && ms <= SWEEP_TIMING.gap), '간격은 500ms 이상이다: ' + waits.join(','));
  const r = await enter(t, { ...sweepBridges().options, initialState: { status: 'restoring', reducedMotion: true } }, spy);
  waits.length = 0;
  r.face.handle('oneclick-sweep');
  await sweepDone(r);
  // 움직임 줄이기면 단계의 끝 시간 말고는 어떤 기다림도 없다(GPT 검수 GC6: [551]을 넣어도 통과하던 것을 막는다)
  assert.ok(waits.length > 0 && waits.every(ms => STEP_TIMEOUTS.includes(ms)), '움직임 줄이기면 단계 사이 간격이 없다: ' + waits.join(','));
});

test('한 번에 점검: signing out mid-run stops it at once, and no later step is called (GPT 검수 GC7)', async t => {
  const b = sweepBridges();
  const audit = await b.options.pcAudit.snapshot();
  let release = null;
  b.options.pcAudit.run = () => new Promise(r => { release = () => r(audit); });
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await settle();
  assert.equal(h.room().cockpit.phase, 'running');
  const before = b.calls.length;
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 2 });
  await settle(30);
  release?.();
  await settle(60);
  const after = b.calls.slice(before);
  // PC 사양 다시 읽기(pc.again)도 로그아웃 뒤에 새로 부르지 않는다(GPT 2차 검수 GC3)
  for (const k of ['pc.again', 'backup.oneClick', 'subs.check', 'updates.check']) assert.ok(!after.includes(k), `로그아웃 뒤 ${k}를 부르지 않는다: ${after.join(',')}`);
  assert.equal(h.face.handle('oneclick-sweep'), false, '로그아웃한 뒤에는 돌지 않는다');
});

test('한 번에 점검: an account change while the backup state is pending never sends the backup request (GPT 검수 GA1)', async t => {
  const b = sweepBridges();
  const snap = await b.options.solioBackup.snapshot();
  let hold = false, release = null;
  b.options.solioBackup.snapshot = () => {
    b.calls.push('backup.snapshot');
    if (!hold || release) return Promise.resolve(snap);
    return new Promise(r => { release = () => r(snap); });
  };
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  hold = true;
  h.face.handle('oneclick-sweep');
  await until(() => release && h.room()?.cockpit?.stepKey === 'backup', 'the backup step waiting for its state');
  h.face.setState({ status: 'signed-in', accountKey: '70000000-0000-4000-8000-000000000007', generation: 2 });
  await settle(30);
  release();
  await settle(60);
  assert.ok(!b.calls.includes('backup.oneClick'), 'B 계정으로 바뀐 뒤 A의 지금 백업을 부탁하지 않는다');
  assert.ok(!b.calls.includes('subs.check') && !b.calls.includes('updates.check'), '남은 단계도 돌지 않는다');
});

test('한 번에 점검: an update check that answers 확인 중 first waits for the late notice, and a check that never ends is not 최신 (GPT 검수 GA2)', async t => {
  const make = () => {
    const b = sweepBridges();
    const listeners = new Set();
    let cur = { state: 'current', currentVersion: '0.6.2' };
    b.options.rooms.updates = {
      status: async () => cur,
      check: async () => { b.calls.push('updates.check'); cur = { state: 'checking', currentVersion: '0.6.2' }; return cur; },
      onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
      download: async () => ({ ok: true }), install: async () => ({ ok: true }),
    };
    const emit = v => { cur = v; for (const fn of [...listeners]) fn(v); };
    return { b, emit, listeners };
  };
  const late = make();
  const h = await enter(t, late.b.options, { setTimeout: slowTimeout(t) });
  h.face.handle('oneclick-sweep');
  await until(() => late.b.calls.includes('updates.check') && h.room()?.cockpit?.stepKey === 'update', 'the update step');
  await settle(30);
  assert.equal(h.room().cockpit.phase, 'running', '확인 중인 채로 끝내지 않는다');
  late.emit({ state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' });
  const c = await sweepDone(h);
  assert.deepEqual([c.rows[4].tone, c.rows[4].word], ['warn', '업데이트 필요'], '늦게 온 새 판이 그 회차의 판정에 들어간다');
  assert.notEqual(c.stage, '모두 최신');
  // 끝 시간까지 알림이 오지 않으면 04는 확인 필요다
  const never = make();
  const n = await enter(t, never.b.options, { setTimeout: (fn, ms) => setTimeout(fn, ms === 8000 ? 0 : ms > 5000 ? 60000 : 0) });
  n.face.handle('oneclick-sweep');
  const nc = await sweepDone(n);
  assert.deepEqual([nc.rows[4].tone, nc.rows[4].word], ['warn', '확인 필요'], '확인 중인 채로 끝 시간을 넘긴 04');
  assert.notEqual(nc.stage, '모두 최신');
  // 확인 실패도 최신이 아니다(GPT 검수 GB6)
  const fail = sweepBridges({ update: { state: 'error', currentVersion: '0.6.2' } });
  const f = await enter(t, fail.options);
  f.face.handle('oneclick-sweep');
  const fc = await sweepDone(f);
  assert.deepEqual([fc.rows[4].tone, fc.rows[4].word, fc.stage], ['warn', '확인 실패', '점검 완료']);
});

test('한 번에 점검: a subscription check already running is awaited before step 03 decides (GPT 검수 GA5)', async t => {
  const b = sweepBridges();
  let release = null, checks = 0;
  b.options.subscriptions.check = () => { checks += 1; b.calls.push('subs.check'); return new Promise(r => { release = () => r({ ok: true, rows: [WEEKLY(5)], check: { at: NOW } }); }); };
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('reread'), true);
  await settle();
  h.face.handle('oneclick-sweep');
  await until(() => h.room()?.cockpit?.stepKey === 'ai', 'step 03');
  await settle(30);
  assert.equal(h.room().cockpit.phase, 'running', '진행 중인 조회를 건너뛰지 않는다');
  assert.equal(h.room().cockpit.rows[2].word, '점검 중');
  release();
  const c = await sweepDone(h);
  assert.equal(checks, 1, '같은 확인을 두 번 보내지 않는다');
  assert.deepEqual([c.rows[2].tone, c.rows[2].word, c.rows[2].value], ['warn', '한도 적음', '5'], '새 응답의 한도로 판정한다');
});

test('한 번에 점검: a backup request that times out or a PC profile that fails is a 확인 필요, not 완료 (GPT 검수 GA6 · GA7)', async t => {
  const slow = sweepBridges();
  slow.options.solioBackup.oneClick = () => { slow.calls.push('backup.oneClick'); return new Promise(() => {}); };
  const h = await enter(t, slow.options);
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(slow.calls.includes('backup.oneClick'));
  assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['warn', '확인 필요'], '끝 시간을 넘긴 백업 요청');
  assert.notEqual(c.stage, '모두 최신');
  for (const answer of [null, { ok: false }]) {
    const pc = sweepBridges();
    pc.options.rooms.pcProfile.again = async () => { pc.calls.push('pc.again'); return answer; };
    const p = await enter(t, pc.options);
    p.face.handle('oneclick-sweep');
    const pcc = await sweepDone(p);
    assert.ok(pc.calls.includes('pc.again'));
    assert.deepEqual([pcc.rows[0].tone, pcc.rows[0].word], ['warn', '확인 필요'], 'PC 사양 다시 읽기 ' + JSON.stringify(answer));
  }
});

test('한 번에 점검: a fresh space report with space freeing on promises 비우고 백업까지, and the request is re-read at once (GPT 검수 GB7 · GC2)', async t => {
  const b = sweepBridges();
  const big = { ...BACKUP_SNAP.safe, space: { ...BACKUP_SNAP.safe.space, groups: [{ grade: 'auto', group: 'build', bytes: 12 * GB }] } };
  let snap = big;
  b.options.solioBackup.snapshot = async () => { b.calls.push('backup.snapshot'); return snap; };
  b.options.solioBackup.oneClick = async () => { b.calls.push('backup.oneClick'); snap = { ...big, oneclick: { stage: 'sent' } }; return { ok: true }; };
  const h = await enter(t, b.options);
  assert.equal(h.room().cockpit.headline, '12.0GB 비우고 백업까지 한 번에');
  const reads = () => b.calls.filter(x => x === 'backup.snapshot').length;
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  const i = b.calls.indexOf('backup.oneClick');
  assert.ok(i >= 0 && b.calls.slice(i + 1).includes('backup.snapshot'), '부탁한 뒤 백업 판을 다시 읽는다');
  assert.ok(reads() >= 2);
  assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['run', '기다리는 중'], '엔진 답을 기다리는 판이 콕핏에 바로 선다');
  assert.deepEqual([c.stage, c.headline], ['점검 완료', '확인을 마쳤습니다'], '기다리는 중이면 모두 최신이라 하지 않는다');
});

/* ── GPT 6.2 2차 교차 검수(solio-oneclick-cockpit-20261206-r2) 회귀 시험: 컨트롤러와 화면 ── */
test('GA1: the head 설정 closes an open community room so settings stands in front', async t => {
  const community = { readFeed: async () => ({ ok: true, posts: [] }), createPost: async () => ({ ok: true }) };
  const h = await enter(t, { solioCommunity: community });
  assert.equal(h.face.handle('room-go', 'community'), true);
  assert.ok(h.view.log.includes('community:'), '커뮤니티를 열었다');
  const before = h.view.cmClosed || 0;
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
  assert.ok((h.view.cmClosed || 0) > before, '설정을 열 때 커뮤니티를 닫는다');
  // 다른 곁방(계정 관리 따위)을 여는 길도 같은 openAside를 지난다
  const src = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  const open = src.slice(src.indexOf('function openAside('), src.indexOf('function openAside(') + 1200);
  assert.ok(open.includes('view?.closeCommunity?.();'), 'openAside가 커뮤니티를 닫는다');
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes('closeCommunity: () => closeCommunity(),'), '화면이 커뮤니티 닫기를 내놓는다');
});

test('GA2: a subscription check that answers ok:false (SIGN_IN_REQUIRED) keeps step 03 at 확인 필요 even with an old good snapshot', async t => {
  const b = sweepBridges();
  b.options.subscriptions.check = async () => { b.calls.push('subs.check'); return { ok: false, code: 'SIGN_IN_REQUIRED' }; };
  const h = await enter(t, b.options);
  assert.deepEqual([h.room().cockpit.rows[2].tone, h.room().cockpit.rows[2].word], ['ok', '양호'], '앞 판은 양호');
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(b.calls.includes('subs.check'));
  assert.deepEqual([c.rows[2].tone, c.rows[2].word], ['warn', '확인 필요'], '실패한 확인을 앞 판으로 덮지 않는다');
  assert.notEqual(c.stage, '모두 최신');
  assert.ok(c.warns >= 1);
});

test('GA5: a PC audit run that answers ok:false keeps step 01 at 확인 필요 even after a good earlier audit', async t => {
  const b = sweepBridges();
  b.options.pcAudit.run = async arg => { b.calls.push('audit.run:' + arg?.scope); return { ok: false, code: 'AUDIT_FAILED' }; };
  const h = await enter(t, b.options);
  assert.deepEqual([h.room().cockpit.rows[0].tone, h.room().cockpit.rows[0].word], ['ok', '양호'], '앞 진단은 양호');
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(b.calls.includes('audit.run:all'));
  assert.deepEqual([c.rows[0].tone, c.rows[0].word], ['warn', '확인 필요']);
  assert.notEqual(c.stage, '모두 최신');
});

test('GA9: the SOLIO fan 「사무실」 opens 사무실 원클릭 directly, while the head 사무실 tab still returns to the last office sub tab', async t => {
  const h = await enter(t);
  assert.equal(h.face.handle('room-go', 'bizplan'), true);
  await settle();
  assert.equal(h.room().prog, 'bizplan');
  assert.equal(h.face.handle('room-go', 'oneclick'), true);
  await settle();
  h.face.handle('open-switch');
  await settle();
  const office = h.view.last().fan.rooms.find(r => r.key === 'office');
  assert.equal(office.go, 'office-axis', '펼침의 사무실은 축의 길로 보낸다');
  assert.equal(h.face.handle('room-go', office.go), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on, h.room().officeSubnav.on], ['office-oneclick', 'office', 'office-oneclick'], '펼침의 사무실은 사무실 원클릭으로 바로 간다(설계 1절, GPT 검수 GA9)');
  // 머리 탭은 마지막으로 본 하위 탭으로 돌아간다
  h.face.handle('room-go', 'bizplan');
  await settle();
  h.face.handle('room-go', 'oneclick');
  await settle();
  h.face.handle('seg', 'office');
  await settle();
  assert.deepEqual([h.room().prog, h.room().officeSubnav.on], ['bizplan', 'bizplan'], '머리 탭은 마지막으로 본 사업계획서로 간다');
  // 하위 탭 줄의 일감 확인을 골랐어도 펼침의 사무실은 사무실 원클릭이다
  h.face.handle('room-go', 'todo');
  await settle();
  h.face.handle('room-go', 'oneclick');
  await settle();
  h.face.handle('room-go', 'office-axis');
  await settle();
  assert.deepEqual([h.room().prog, h.room().todo.open, h.room().officeSubnav.on], ['office-oneclick', false, 'office-oneclick']);
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("'data-orb-act': 'room-go', 'data-orb-arg': r.go || r.key"), '화면의 펼침 단추가 go를 보낸다');
});

test('GA7: the last office sub tab belongs to the account, so a sign-out or another account starts 사무실 on 사무실 원클릭', async t => {
  const h = await enter(t);
  h.face.handle('room-go', 'bizplan');
  await settle();
  h.face.handle('room-go', 'oneclick');
  await settle();
  // 다른 계정으로 바로 바뀜
  h.face.setState({ status: 'signed-in', accountKey: '70000000-0000-4000-8000-000000000007', generation: 2 });
  await settle(30);
  if (h.room()?.space !== 'solio') { h.face.handle('go', 'solio'); await settle(24); }
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.deepEqual([h.room().todo.open, h.room().officeSubnav.on, h.room().prog], [false, 'office-oneclick', 'office-oneclick'], '다른 계정의 첫 사무실은 사무실 원클릭');
  // 로그아웃 뒤 다시 들어온 계정도 같다
  h.face.handle('room-go', 'bizplan');
  await settle();
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 3 });
  await settle(30);
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 4 });
  await settle(30);
  if (h.room()?.space !== 'solio') { h.face.handle('go', 'solio'); await settle(24); }
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().officeSubnav.on], ['office-oneclick', 'office-oneclick'], '로그아웃 뒤 첫 사무실도 사무실 원클릭');
});

test('GA8: the head right-hand buttons are written in the order they are seen, so Tab moves 찾기 → 커뮤니티 → 알림 → 설정', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  const at = k => view.indexOf(k);
  const order = ['class="palette-btn"', 'class="community-btn"', 'class="inbox-btn"', 'class="settings-btn"'].map(at);
  assert.ok(order.every(i => i > 0), order.join(','));
  assert.deepEqual([...order].sort((a, b) => a - b), order, '찾기, 커뮤니티, 알림, 설정 차례다');
  // 자리는 CSS의 절대 위치가 정하므로 화면 배치는 그대로다
  for (const [file, cls] of [['solio-oneclick-hub.css', 'palette-btn'], ['solio-community.css', 'community-btn'], ['solio-inbox.css', 'inbox-btn'], ['solio-oneclick-hub.css', 'settings-btn']]) {
    const css = fs.readFileSync(new URL('../renderer/' + file, import.meta.url), 'utf8');
    assert.ok(new RegExp(`#portal-entry \\.${cls}\\{appearance:none;position:absolute;`).test(css), cls + ' is absolutely placed');
  }
});

test('GA9: the 심사 설정 drawer of the business plan room carries the same name as its button', async () => {
  const room = fs.readFileSync(new URL('../renderer/solio-bizplan-room.mjs', import.meta.url), 'utf8');
  const view = fs.readFileSync(new URL('../renderer/solio-bizplan-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("link(doc, '심사 설정', 'settings')"), '여는 단추 이름');
  assert.ok(room.includes("title: '심사 설정', sub: '처음부터 추천대로 정해 두었습니다.'"), '서랍 제목');
  assert.ok(view.includes("'aria-label': s.title"), '서랍의 접근성 이름은 제목을 따른다');
});

/* ── GPT 6.2 3차 교차 검수(solio-oneclick-cockpit-20261206-r3) 회귀 시험: 컨트롤러와 방 ── */
test('r3 GA1: 설정 → 알림 → 설정 keeps settings open in front instead of closing it, and so does 설정 → 커뮤니티 → 설정', async t => {
  const community = { readFeed: async () => ({ ok: true, posts: [] }), createPost: async () => ({ ok: true }) };
  const h = await enter(t, { solioCommunity: community });
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
  assert.equal(h.face.handle('inbox', 'toggle'), true);
  await settle();
  assert.equal(h.view.last().room.inbox?.open, true, '알림함이 설정 위에 떴다');
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings', '설정이 닫히지 않고 앞으로 나온다');
  assert.notEqual(h.view.last().room.inbox?.open, true, '알림함은 닫힌다');
  assert.notEqual(h.room().prog === 'oneclick' && !h.view.last().aside, true, '원클릭으로 돌아가지 않는다');
  // 커뮤니티도 같다
  assert.equal(h.face.handle('room-go', 'community'), true);
  assert.equal(h.view.communityOpen(), true);
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
  assert.equal(h.view.communityOpen(), false, '커뮤니티는 닫히고 설정이 앞에 선다');
  // 아무것도 위에 없으면 예전처럼 닫는다
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, null);
});

test('r3 GA3: a late entry audit snapshot does not overwrite the fresh run, and step 01 judges the run it just made', async t => {
  const good = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } };
  const bad = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'risk' }] }, startup: { items: [] } };
  const b = sweepBridges({ audit: bad });
  let release = null;
  b.options.pcAudit.snapshot = () => new Promise(r => { release = () => r(good); });
  const h = await enter(t, b.options);
  assert.ok(release, '진입 때 상태 조회가 걸려 있다');
  let releasedAt = -1;
  b.options.rooms.pcProfile.again = async () => { b.calls.push('pc.again'); await settle(4); release(); releasedAt = b.calls.length; await settle(6); return { ok: true, profile: null }; };
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(releasedAt > 0, '진단 뒤 사양을 기다리는 동안 앞 조회가 답했다');
  assert.deepEqual([c.rows[0].tone, c.rows[0].word], ['warn', '확인 필요'], '늦게 온 이전 진단(양호)이 새 진단을 덮지 않는다');
  assert.match(c.rows[0].line, /보안 항목 1건 확인 필요/);
  assert.notEqual(c.stage, '모두 최신');
});

test('r3 GA4: a late first PC profile read never rolls the profile back over a newer re-read', async t => {
  const drive = free => ({ ok: true, profile: { drives: { shown: [{ letter: 'C', size: 400 * GB, free: free * GB }] } } });
  const b = sweepBridges({ backup: 'paused' });
  let release = null;
  b.options.rooms.pcProfile.snapshot = () => new Promise(r => { release = () => r(drive(100)); });
  b.options.rooms.pcProfile.again = async () => { b.calls.push('pc.again'); return drive(50); };
  const h = await enter(t, b.options);
  assert.ok(release, '첫 사양 조회가 걸려 있다');
  h.face.handle('oneclick-sweep');
  await until(() => b.calls.includes('pc.again') && h.room()?.cockpit?.rows[0].value === '50', 'the re-read profile');
  release();
  const c = await sweepDone(h);
  await settle();
  assert.equal(h.room().cockpit.rows[0].value, '50', '늦게 온 첫 조회(100GB)로 되돌아가지 않는다');
  assert.equal(c.rows[0].value, '50');
});

test('r3 GA5: a check that answers ok but carries no check time, or one older than six hours, keeps step 03 at 확인 필요', async t => {
  for (const check of [{ at: NOW - 7 * 3600e3 }, null]) {
    const b = sweepBridges();
    b.options.subscriptions.check = async () => { b.calls.push('subs.check'); return { ok: true, rows: [WEEKLY(72)], ...(check ? { check } : {}) }; };
    const h = await enter(t, b.options);
    h.face.handle('oneclick-sweep');
    const c = await sweepDone(h);
    assert.ok(b.calls.includes('subs.check'));
    assert.deepEqual([c.rows[2].tone, c.rows[2].word], ['warn', '확인 필요'], JSON.stringify(check));
    assert.notEqual(c.stage, '모두 최신');
  }
});

test('r3 GA6: step 04 judges the backup state it just read, not the older stored one', async t => {
  const b = sweepBridges();
  const newer = { ...BACKUP_SNAP.safe, feed: { version: '1.5.0' } };
  let served = false;
  b.options.solioBackup.snapshot = async () => {
    b.calls.push('backup.snapshot');
    // 04 단계의 조회(업데이트 확인과 함께 보낸 것)에만 새 판이 실린다. 그 뒤 다시 읽기는 예전 판을 돌려준다
    if (b.calls.includes('updates.check') && !served) { served = true; return newer; }
    return BACKUP_SNAP.safe;
  };
  const h = await enter(t, b.options);
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(served, '04 단계가 백업 판을 읽었다');
  assert.equal(c.rows[4].tone, 'warn', '이번에 읽은 자동 백업 새 판(1.5.0)으로 판정한다');
  assert.notEqual(c.stage, '모두 최신');
});

test('r3 GA7: choosing 사무실 from the SOLIO fan by keyboard hands focus to the opened 사무실 원클릭 head, not the body', async t => {
  const h = await enter(t);
  h.face.handle('open-switch');
  await settle();
  assert.equal(h.face.handle('room-go', 'office-axis'), true);
  await settle();
  assert.equal(h.room().prog, 'office-oneclick');
  assert.equal(h.view.last().focus, 'oneclick', '펼침에서 고르면 사무실 원클릭 제목으로 초점이 간다');
  // 마지막 하위 방이 일감 확인이어도 펼침은 사무실 원클릭으로 가고 그 제목에 초점을 둔다(GPT 검수 GA9)
  h.face.handle('subnav', 'todo');
  await settle();
  h.face.handle('room-go', 'oneclick');
  await settle();
  h.face.handle('room-go', 'office-axis');
  await settle();
  assert.equal(h.room().prog, 'office-oneclick');
  assert.equal(h.view.last().focus, 'oneclick', '펼침에서 고르면 사무실 원클릭 제목으로 초점이 간다');
  // 머리 탭은 초점을 옮기지 않는다(누른 탭에 그대로)
  h.face.handle('room-go', 'oneclick');
  await settle();
  const before = h.view.last().focus;
  h.face.handle('seg', 'office');
  await settle();
  assert.equal(h.view.last().focus, before);
  // 마지막 하위 방이 사업계획서여도 펼침은 사무실 원클릭이다
  h.face.handle('room-go', 'bizplan');
  await settle();
  h.face.handle('room-go', 'oneclick');
  await settle();
  h.face.handle('room-go', 'office-axis');
  await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['office-oneclick', 'oneclick']);
});

test('사무실 하위 탭(subnav)은 일감 확인 · 사업계획서 · AI 직원을 오가도 초점을 옮기지 않는다(자판으로 옆 탭을 이어 누른다)', async t => {
  const h = await enter(t, { office: officeApi(board()).api });
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.deepEqual(SUB_KEYS(h.room()), ['office-oneclick', 'todo', 'office', 'bizplan']);
  const focusNow = () => [h.view.last().focus, h.view.last().focusSeq];
  const before = focusNow();
  for (const [key, check] of [['bizplan', r => r.prog === 'bizplan'], ['office', r => r.prog === 'office' && !r.todo?.open], ['todo', r => !!r.todo?.open], ['office', r => r.prog === 'office'], ['bizplan', r => r.prog === 'bizplan']]) {
    assert.equal(h.face.handle('subnav', key), true, key);
    await settle();
    assert.ok(check(h.room()), key + ' 방이 열린다');
    assert.equal(h.room().officeSubnav.on, key, key + ' 탭이 현재 탭이다');
    assert.deepEqual(focusNow(), before, key + ' 탭을 눌러도 초점 요청이 없다');
  }
  // 두 축의 하위 탭 열쇠가 아니면 받지 않는다(설정 · 내 계정은 이 길로 열리지 않는다)
  for (const key of ['settings', 'account', 'export', '', null, 'nope']) assert.equal(h.face.handle('subnav', key), false, String(key));
  // 점검실의 하위 탭 열쇠도 같은 길로 받는다
  assert.equal(h.face.handle('subnav', 'subs'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on, h.room().subnav.on], ['subs', 'oneclick', 'subs']);
  assert.equal(h.face.handle('subnav', 'office-oneclick'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on], ['office-oneclick', 'office']);
  // 「SOLIO ⌄」 펼침의 room-go는 예전처럼 연 방의 머리로 초점을 넘긴다
  h.face.handle('room-go', 'office');
  await settle();
  assert.equal(h.view.last().focus, 'office-head');
  // r2 GA1: 사업계획서를 본 뒤 원클릭으로 갔다가 찾기(seg office)로 돌아오면 사업계획서 제목으로 초점을 넘긴다
  assert.equal(h.face.handle('subnav', 'bizplan'), true); await settle();
  assert.equal(h.face.handle('seg', 'oneclick'), true); await settle();
  const seqBefore = h.view.last().focusSeq;
  assert.equal(h.face.handle('seg', 'office'), true); await settle();
  assert.equal(h.room().prog, 'bizplan');
  assert.equal(h.view.last().focus, 'bizplan');
  assert.ok(h.view.last().focusSeq > seqBefore, '사업계획서 복귀 시 초점 요청이 새로 선다');
  // 화면의 하위 탭 단추는 subnav 동작을 쓴다
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /button\('subnav-tab' \+ \(i\.alert \? ' alert' : ''\), i\.label, \{ 'data-orb-act': 'subnav', 'data-orb-arg': i\.key \}\)/);
});

test('r3 GA8: after a failed first subscription read, step 03 waits for the recovery read and judges its result', async t => {
  const b = sweepBridges();
  let reads = 0;
  b.options.subscriptions.snapshot = async () => {
    reads += 1;
    if (reads === 1) return { ok: false, code: 'READ_FAILED' };
    await new Promise(r => setTimeout(r, 30));
    return { ok: true, rows: [WEEKLY(72)], check: { at: Date.now() } };
  };
  // 단계의 끝 시간(12초)은 길게 두어, 복구 조회(30ms)를 기다리지 않으면 바로 드러나게 한다
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.deepEqual([h.room().cockpit.rows[2].tone, h.room().cockpit.rows[2].word], ['warn', '확인 필요'], '첫 조회 실패는 불러오는 중에 머물지 않는다(GB5)');
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(reads >= 2, '복구 조회를 보냈다');
  assert.deepEqual([c.rows[2].tone, c.rows[2].word], ['ok', '양호'], '복구 조회의 끝을 기다려 판정한다');
  assert.equal(c.stage, '모두 최신');
});

test('r3 GB8: a sweep warning on 04 is lifted once a fresh check in settings answers 최신, and stays while nothing new came', async t => {
  const b = sweepBridges({ update: { state: 'error', currentVersion: '0.6.2' } });
  const listeners = new Set();
  let cur = { state: 'error', currentVersion: '0.6.2' };
  b.options.rooms.updates = {
    status: async () => cur, check: async () => { b.calls.push('updates.check'); return cur; },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); }, download: async () => ({ ok: true }), install: async () => ({ ok: true }),
  };
  const h = await enter(t, b.options);
  h.face.handle('oneclick-sweep');
  let c = await sweepDone(h);
  assert.deepEqual([c.rows[4].tone, c.rows[4].word], ['warn', '확인 실패']);
  await settle();
  assert.equal(h.room().cockpit.rows[4].tone, 'warn', '새 자료가 오기 전에는 경고 그대로');
  // 설정에서 다시 확인해 최신을 받았다
  cur = { state: 'current', currentVersion: '0.6.2' };
  for (const fn of [...listeners]) fn(cur);
  await settle();
  c = h.room().cockpit;
  assert.deepEqual([c.rows[4].tone, c.rows[4].word, c.rows[4].line], ['ok', '최신', '솔리오 0.6.2 최신 (자동 백업 1.4.0 포함)'], '지난 점검의 경고가 새 최신 판을 덮지 않는다');
  assert.equal(c.stage, '모두 최신');
  assert.equal(c.warns, 0);
});

/* ── Claude Fable 5.2 설계 검토(.tmp/solio-cockpit-fable-design-review.md) 회귀 시험: 컨트롤러 ── */
test('Fable P1-1: a run cut off by a brief sign-in error on the same account closes itself, so the main button is not locked', async t => {
  const b = sweepBridges();
  const audit = await b.options.pcAudit.snapshot();
  let release = null;
  b.options.pcAudit.run = () => new Promise(r => { release = () => r(audit); });
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await settle();
  assert.equal(h.room().cockpit.phase, 'running');
  // 다시 시도할 수 없는 로그인 오류: 회원 판정만 잠깐 꺼지고 같은 계정으로 돌아온다(portal-host.mjs status error, accountKey null)
  h.face.setState({ status: 'error', accountKey: null, generation: 1 });
  await settle(30);
  release();
  await settle(30);
  h.face.setState(signedIn());
  await settle(30);
  const c = h.room().cockpit;
  assert.notEqual(c.phase, 'running', '끊긴 회차가 「점검하는 중」을 쥐고 있지 않다');
  assert.equal(c.cta.disabled, false);
  assert.equal(h.face.handle('oneclick-sweep'), true, '같은 계정으로 돌아오면 다시 누를 수 있다');
});

test('Fable P1-2: on the cockpit a backup waiting for the engine is polled quickly, and 02 settles to 지키는 중 by itself', async t => {
  const b = sweepBridges();
  let snap = BACKUP_SNAP.safe;
  b.options.solioBackup.snapshot = async () => { b.calls.push('backup.snapshot'); return snap; };
  b.options.solioBackup.oneClick = async () => { b.calls.push('backup.oneClick'); snap = { ...BACKUP_SNAP.safe, oneclick: { stage: 'sent', at: new Date().toISOString() } }; return { ok: true }; };
  const ticks = [];
  const h = await enter(t, b.options, { setInterval: (fn, ms) => { ticks.push({ fn, ms, on: true }); return ticks.length; }, clearInterval: id => { if (ticks[id - 1]) ticks[id - 1].on = false; } });
  h.face.handle('oneclick-sweep');
  let c = await sweepDone(h);
  await settle();
  assert.deepEqual([h.room().prog, c.rows[1].word], ['oneclick', '기다리는 중']);
  const poll = ticks.find(x => x.on && x.ms === 2000);
  assert.ok(poll, '콕핏에서 02가 기다리는 동안 백업을 빠르게(2초) 다시 읽는다: ' + JSON.stringify(ticks.map(x => [x.ms, x.on])));
  // 엔진이 백업을 마쳤다
  const at = new Date().toISOString();
  snap = { ...BACKUP_SNAP.safe, oneclick: { stage: 'answered', result: 'done', at, answeredAt: at }, status: { ...BACKUP_SNAP.safe.status, lastBackupAt: at } };
  poll.fn();
  await settle(30);
  c = h.room().cockpit;
  assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['ok', '지키는 중'], '콕핏에 머문 채로 기다리는 중이 풀린다');
  assert.ok(!ticks.some(x => x.on && x.ms === 2000), '기다림이 끝나면 빠른 읽기를 끈다');
});

test('Fable P1-3 (가): freeing switched on in the engine window after the button said 점검하고 백업 is not run by that press', async t => {
  const b = sweepBridges();
  const big = { ...BACKUP_SNAP.safe, status: { ...BACKUP_SNAP.safe.status, spaceFree: 'off' }, space: { ...BACKUP_SNAP.safe.space, groups: [{ grade: 'auto', group: 'build', bytes: 12 * GB }] } };
  let snap = big;
  b.options.solioBackup.snapshot = async () => { b.calls.push('backup.snapshot'); return snap; };
  const h = await enter(t, b.options);
  assert.equal(h.room().cockpit.cta.label, '한 번에 점검하고 백업', '세기만 하는 PC');
  // 화면을 켜 둔 채 엔진 창에서 비우기를 켰다(콕핏 판은 아직 옛 판)
  snap = { ...big, status: { ...big.status, spaceFree: 'on' } };
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(!b.calls.includes('backup.oneClick'), '약속하지 않은 비우기를 부탁하지 않는다');
  assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['warn', '확인 필요']);
  assert.equal(c.cta.label, '다시 비우고 백업', '새 판에 맞춰 단추가 실제로 할 일을 말한다');
  // 사람이 보고 다시 누르면 그때 부탁한다
  h.face.handle('oneclick-sweep');
  await sweepDone(h);
  assert.ok(b.calls.includes('backup.oneClick'));
});

test('Fable P1-3 (나): a press before the first backup read (button 「한 번에 점검하기」) never sends the backup request', async t => {
  const b = sweepBridges();
  const snap = BACKUP_SNAP.safe;
  let first = true;
  b.options.solioBackup.snapshot = () => { b.calls.push('backup.snapshot'); if (first) { first = false; return new Promise(() => {}); } return Promise.resolve(snap); };
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.room().cockpit.cta.label, '한 번에 점검하기', '첫 읽기 전이라 백업을 약속하지 않는다');
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(b.calls.filter(x => x === 'backup.snapshot').length >= 2, '02는 새 판을 읽었다');
  assert.ok(!b.calls.includes('backup.oneClick'), '「한 번에 점검하기」로 누른 회차는 백업을 부탁하지 않는다');
  assert.equal(c.cta.label, '다시 점검하고 백업', '새 판을 읽은 뒤에는 단추가 백업까지 한다고 정직하게 말한다');
});

test('Fable P2-1: after a failed check, opening and closing settings neither heals 04 with the old status nor flips it back', async t => {
  const b = sweepBridges();
  const listeners = new Set();
  b.options.rooms.updates = {
    status: async () => ({ state: 'current', currentVersion: '0.6.2' }),
    check: async () => { b.calls.push('updates.check'); throw new Error('ipc gone'); },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); }, download: async () => ({ ok: true }), install: async () => ({ ok: true }),
  };
  const h = await enter(t, b.options);
  h.face.handle('oneclick-sweep');
  let c = await sweepDone(h);
  assert.deepEqual([c.rows[4].tone, c.rows[4].word], ['warn', '확인 실패']);
  const seen = [];
  h.face.handle('settings-toggle');
  await settle(30);
  seen.push(h.room().cockpit.rows[4].tone);
  h.face.handle('settings-toggle');
  await settle(30);
  seen.push(h.room().cockpit.rows[4].tone);
  assert.deepEqual(seen, ['warn', 'warn'], '설정을 열 때 읽은 본체의 옛 판으로 치유되지 않고, 닫아도 그대로다');
  // 본체가 실제로 확인을 마친 최신을 알리면 그때 걷는다
  for (const fn of [...listeners]) fn({ state: 'current', currentVersion: '0.6.2' });
  await settle();
  c = h.room().cockpit;
  assert.deepEqual([c.rows[4].tone, c.rows[4].word], ['ok', '최신']);
});

test('Fable P2-3: a 01 warning from a failed PC profile read is lifted by a new profile, not by a new audit', async t => {
  const b = sweepBridges();
  const audit = await b.options.pcAudit.snapshot();
  let auditChanged = null;
  b.options.pcAudit.snapshot = async () => ({ ...audit });
  b.options.pcAudit.onChanged = fn => { auditChanged = fn; return () => {}; };
  b.options.rooms.pcProfile.again = async () => { b.calls.push('pc.again'); return { ok: false }; };
  const h = await enter(t, b.options);
  h.face.handle('oneclick-sweep');
  let c = await sweepDone(h);
  assert.deepEqual([c.rows[0].tone, c.rows[0].word], ['warn', '확인 필요'], 'PC 사양 읽기 실패');
  assert.ok(auditChanged);
  auditChanged();
  await settle(30);
  assert.deepEqual([h.room().cockpit.rows[0].tone, h.room().cockpit.rows[0].word], ['warn', '확인 필요'], '새 진단 판으로는 사양 실패를 걷지 않는다');
  // 설정을 열면 사양을 새로 읽는다(정상)
  h.face.handle('settings-toggle');
  await settle(30);
  c = h.room().cockpit;
  assert.notEqual(c.rows[0].tone, 'warn', '새로 읽은 사양이 정상이면 경고를 걷는다');
});

/* ── GPT 6.2 4차 교차 검수 회귀 시험: 컨트롤러 ── */
test('r4 GA1: after switching accounts, step 03 checks the new account instead of waiting on the old account\'s check', async t => {
  const b = sweepBridges();
  let first = true;
  b.options.subscriptions.check = () => {
    b.calls.push('subs.check');
    // 앞 계정의 확인은 끝나지 않는다
    if (first) { first = false; return new Promise(() => {}); }
    return Promise.resolve({ ok: true, rows: [WEEKLY(72)], check: { at: Date.now() } });
  };
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('reread'), true);
  await settle();
  h.face.setState({ status: 'signed-in', accountKey: '20000000-0000-4000-8000-000000000003', generation: 2 });
  await settle(24);
  const before = b.calls.filter(x => x === 'subs.check').length;
  h.face.handle('oneclick-sweep');
  const c = await sweepDone(h);
  assert.ok(b.calls.filter(x => x === 'subs.check').length > before, '새 계정의 구독을 다시 확인한다');
  assert.deepEqual([c.rows[2].tone, c.rows[2].word], ['ok', '양호'], '앞 계정의 끝나지 않는 확인으로 경고하지 않는다');
});

test('r4 GA4: 알림함 → 설정 → 커뮤니티 → 머리 설정 keeps the way back to 알림함 when settings is closed', async t => {
  const community = { readFeed: async () => ({ ok: true, posts: [] }), createPost: async () => ({ ok: true }) };
  const h = await enter(t, { solioCommunity: community });
  assert.equal(h.face.handle('inbox', 'toggle'), true);
  await settle();
  assert.equal(h.face.handle('inbox', 'settings'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings');
  // 머리의 「커뮤니티」 단추는 화면이 바로 연다
  h.view.openCommunity();
  assert.equal(h.view.communityOpen(), true);
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, 'settings', '설정이 앞에 선다');
  assert.equal(h.view.communityOpen(), false, '커뮤니티만 닫는다');
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.view.last().aside, null);
  assert.equal(h.view.last().room.inbox?.open, true, '설정을 닫으면 알림함으로 돌아온다');
});

test('r4 CA1: the subscription manage room keeps the 원클릭 tab selected, like the PC audit room', async t => {
  const h = await enter(t);
  assert.equal(h.face.handle('subs-manage'), true);
  await settle();
  const last = h.view.last();
  assert.deepEqual([last.aside, last.room.seg.on], ['manage', 'oneclick']);
});

test('the real view: the cockpit 「최신 유지」 line opens settings → 업데이트 with the backup engine button, and pressing it calls solioBackup.update()', async t => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  globalThis.document = document;
  globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div');
  root.id = 'portal-entry';
  document.body.append(root);
  const calls = [];
  const snap = { ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, engine: '0.9.0' }, engine: { installed: true, version: '0.9.0', host: true }, install: { phase: 'idle' }, feed: { state: 'available', version: '0.9.1' },
    update: { available: '0.9.1', current: '0.9.0', phase: 'idle', code: null } };
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    office: officeApi(board()).api, getReducedMotion: () => true,
    solioBackup: { snapshot: async options => { calls.push(['snapshot', options]); return snap; }, update: async () => { calls.push(['update']); return { ok: true }; }, onChanged: () => () => {} },
    rooms: { updates: { status: async () => ({ state: 'current', currentVersion: '0.5.37' }), check: async () => ({ state: 'current', currentVersion: '0.5.37' }), download: async () => ({ ok: true }), install: async () => ({ ok: true }) } },
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState(signedIn());
  const stage = root.querySelector('.orb-stage');
  await until(() => face.clientMode() === 'app' && stage.dataset.ui === 'app', 'the signed-in app layer');
  const open = await until(() => { const b = root.querySelector('[data-room="solio-oneclick"] [data-ck-open="update"]'); return shown(b) ? b : null; }, 'the cockpit update line');
  open.click();
  const set = await until(() => { const r = root.querySelector('[data-room="settings"]'); return shown(r) ? r : null; }, 'the settings room');
  const btn = await until(() => { const b = set.querySelector('[data-room-act="update-all"]'); return shown(b) ? b : null; }, 'the single update button inside the open update row');
  assert.equal(btn.textContent.trim(), '지금 업데이트');
  assert.equal(set.querySelectorAll('[data-room-act="update-all"]').length, 1, '업데이트 단추는 하나뿐이다');
  assert.equal(set.querySelectorAll('[data-room-act="backup-engine-update"]').length, 0, '따로 선 자동 백업 단추가 없다');
  assert.ok(/새 판\(자동 백업 v0\.9\.1\)이 나왔습니다\./.test(set.textContent), 'the room says the backup has a new version');
  btn.click();
  await until(() => calls.some(c => c[0] === 'update'), 'solioBackup.update()');
  assert.deepEqual(window.__errors || [], [], '화면 오류 0');
});

/* ── 2026-12-07 점검실 | 사무실: 곁방 복귀, 일반 회원의 방문자와 사이트, 두 회차의 격리와 사무실 최신화 ── */
const ISO = t => new Date(t).toISOString();
const snsHealthOk = rows => ({ snapshot: async () => ({ ok: true, available: true, summary: { 만든때: ISO(Date.now() - 3600e3), 방: { rows } } }) });
function rsiFake({ refresh } = {}) {
  const calls = [];
  const snap = () => ({ ok: true, available: true, summary: { version: 1, latest: { at: ISO(Date.now() - 3600e3), day: '2026-12-06' }, trend: [], runs: [] } });
  return { calls, api: { snapshot: async () => snap(), refresh: refresh || (async () => { calls.push('rsi.refresh'); return { ok: true, snapshot: snap() }; }) } };
}
function siteProbeFake(calls = []) {
  const items = [{ id: 'ushop0001', url: 'https://shop.example.com/', label: '쇼핑몰' }];
  let result = null, checkedAt = null;
  return {
    api: {
      snapshot: async () => ({ ok: true, limit: 10, checkedAt, running: false, items: items.map(i => ({ ...i, result })) }),
      run: async () => { calls.push('site.run'); checkedAt = Date.now(); result = { id: 'ushop0001', status: 'ok', http: 200, ms: 120, sslDaysLeft: 60, reason: null }; return { ok: true, checkedAt, items: [{ ...result, url: items[0].url, label: items[0].label }] }; },
      add: async () => ({ ok: false, code: 'LIMIT' }), remove: async () => ({ ok: false, code: 'NOT_FOUND' }), onChanged: () => () => {},
    },
  };
}
async function officeSweepDone(h, tries = 600) {
  for (let i = 0; i < tries; i++) { if (h.room()?.officeCockpit?.phase === 'done') return h.room().officeCockpit; await tick(); await new Promise(r => setTimeout(r, 2)); }
  assert.fail('사무실 최신화가 끝나지 않았습니다: ' + JSON.stringify(h.room()?.officeCockpit?.phase));
}

test('내 PC 진단: 점검실 하위 탭이나 콕핏 01에서 연 곁방은 하위 탭 줄을 남기고, 닫거나 Esc면 점검실 원클릭으로 돌아온다(설계 0절 P1-3)', async t => {
  const h = await enter(t, sweepBridges().options);
  assert.deepEqual(h.room().subnav.items.map(i => [i.key, i.label]), [['oneclick', '점검실 원클릭'], ['pc', '내 PC 진단'], ['backup', '업무 백업'], ['subs', '구독과 정산']]);
  // 업무 백업 탭에서 내 PC 진단 탭으로
  assert.equal(h.face.handle('subnav', 'backup'), true); await settle();
  assert.equal(h.room().prog, 'backup');
  assert.equal(h.face.handle('subnav', 'pc'), true); await settle();
  let last = h.view.last();
  assert.deepEqual([last.aside, last.room.seg.on, last.room.subnav?.axis, last.room.subnav?.on], ['pc', 'oneclick', 'oneclick', 'pc'], '곁방에서도 점검실 하위 탭이 선다');
  assert.equal(h.face.handle('aside-back'), true); await settle();
  last = h.view.last();
  assert.deepEqual([last.aside, last.room.prog, last.room.subnav.on], [null, 'oneclick', 'oneclick'], '닫으면 점검실 원클릭으로 돌아온다');
  // 콕핏 01 줄에서 열고 Esc로 닫는다
  const row = h.room().cockpit.rows[0];
  assert.deepEqual(row.open, { kind: 'aside', key: 'pc' });
  assert.equal(h.face.handle('oneclick-run', row.open), true); await settle();
  assert.equal(h.view.last().aside, 'pc');
  assert.equal(h.face.handle('escape'), true); await settle();
  assert.deepEqual([h.view.last().aside, h.room().prog], [null, 'oneclick']);
  // 곁방에서 다른 점검실 탭을 누르면 곁방을 닫고 그 방으로 간다
  h.face.handle('subnav', 'pc'); await settle();
  assert.equal(h.face.handle('subnav', 'subs'), true); await settle();
  assert.deepEqual([h.view.last().aside, h.room().prog, h.room().subnav.on], [null, 'subs', 'subs']);
  // 설정 곁방에서는 하위 탭 줄이 없다
  h.face.handle('settings-toggle'); await settle();
  assert.equal(h.room().subnav, null);
});

test('방문자와 사이트: 사이트 생존 점검 다리가 있으면 방문자 분석을 볼 수 없는 회원도 열고, 사무실 원클릭 03이 그 판을 말한다(설계 0절 P1-11)', async t => {
  const calls = [];
  const site = siteProbeFake(calls);
  const h = await enter(t, { siteProbe: site.api });
  assert.deepEqual(SUB_KEYS(h.room()), ['office-oneclick', 'todo', 'bizplan', 'status']);
  // 12-10부터 방문자와 사이트는 「현황」 안의 칸이다. 예전 열쇠(visits)로 열어도 같은 방이 선다
  assert.deepEqual(h.room().officeSubnav.items.filter(i => i.cells).map(i => [i.label, i.cells]), [['현황', ['visits']]]);
  assert.equal(h.face.handle('subnav', 'visits'), true); await settle();
  let r = h.room();
  assert.deepEqual([r.prog, r.seg.on, r.officeSubnav.on, r.visits.visible], ['visits', 'office', 'status', false], '방문자 분석은 숨고 방만 열린다');
  assert.deepEqual(r.siteProbe, { account: ACCOUNT, visitsOn: false }, '화면이 그 계정의 생존 점검 패널을 세운다');
  assert.equal(h.face.handle('seg', 'office'), true, '마지막 하위 탭(방문자와 사이트)으로 간다'); await settle();
  assert.equal(h.room().prog, 'visits');
  assert.equal(h.face.handle('subnav', 'office-oneclick'), true); await settle();
  r = h.room();
  const siteRow = r.officeCockpit.rows.find(x => x.key === 'site');
  assert.deepEqual([siteRow.title, siteRow.tone, siteRow.word, siteRow.value], ['내 사이트와 공개 링크', 'idle', '확인 전', '0/1'], '등록만 하고 아직 확인하지 않은 주소는 확인 전이다');
  assert.deepEqual(siteRow.open, { kind: 'room', key: 'visits' });
  // 다리가 없으면 예전처럼 열리지 않는다
  const plain = await enter(t);
  assert.equal(plain.face.handle('room-go', 'visits'), false);
  assert.ok(!SUB_KEYS(plain.room()).includes('status'));
});

test('두 회차의 격리: 점검실이 도는 동안 사무실 최신화는 받지 않고(반대도 같다), 사무실은 보이는 줄만 돌며 3분의 1씩 차오른다(설계 0절 P1-2)', async t => {
  const b = sweepBridges();
  const audit = await b.options.pcAudit.snapshot();
  let release = null;
  b.options.pcAudit.run = () => new Promise(r => { release = () => r(audit); });
  const site = siteProbeFake(b.calls);
  const h = await enter(t, { ...b.options, siteProbe: site.api }, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep', 'checkup'), true);
  await settle();
  assert.equal(h.room().cockpit.phase, 'running');
  assert.equal(h.face.handle('oneclick-sweep', 'office'), false, '점검실이 도는 동안 사무실 최신화는 시작하지 않는다');
  assert.equal(h.room().officeCockpit.phase, 'idle');
  release();
  await sweepDone(h);
  // 사무실 최신화: 일반 회원은 일감, 사이트, 조사 세 줄이다
  h.face.handle('seg', 'office'); await settle();
  assert.equal(h.room().prog, 'office-oneclick');
  // 사이트 확인을 잠시 붙잡아 사무실 회차가 도는 동안을 만든다
  const run = site.api.run;
  let let_go = null;
  site.api.run = () => new Promise(r => { let_go = () => r(run()); });
  const before = h.view.scenes.length;
  assert.equal(h.face.handle('oneclick-sweep'), true, '인자가 없으면 지금 선 콕핏(사무실)이다');
  for (let i = 0; i < 200 && !let_go; i++) { await tick(); await new Promise(r => setTimeout(r, 2)); }
  assert.equal(h.room().officeCockpit.stepKey, 'site');
  assert.equal(h.face.handle('oneclick-sweep', 'checkup'), false, '사무실이 도는 동안 점검실도 시작하지 않는다');
  let_go();
  const c = await officeSweepDone(h);
  const seen = [];
  for (const s of h.view.scenes.slice(before)) { const k = s.room?.officeCockpit; if (k && !seen.includes(k.percent)) seen.push(k.percent); }
  assert.deepEqual(seen, [0, 33, 67, 100]);
  const stages = [...new Set(h.view.scenes.slice(before).map(s => s.room?.officeCockpit?.stage).filter(Boolean))];
  assert.deepEqual(stages.slice(0, 3), ['01 일감 확인', '02 사이트 확인', '03 조사 확인']);
  assert.ok(b.calls.includes('site.run'), '03은 등록 주소를 실제로 확인한다');
  assert.deepEqual([c.rows[1].tone, c.rows[1].word, c.rows[1].value], ['ok', '정상', '1/1']);
  assert.equal(c.cta.label, '다시 최신화하기');
  // 점검실 회차의 결과는 그대로 남는다(두 회차는 서로를 지우지 않는다)
  assert.equal(h.room().cockpit.phase, 'done');
});

test('사무실 최신화: SNS 진단과 시스템 건강이 끝 시간 안에 끝나지 않으면 최신화 중으로 남고, 실제로 끝나면 경고를 걷는다(설계 0절 P1-10)', async t => {
  const calls = [];
  let finish = null;
  const rsi = rsiFake({ refresh: () => new Promise(r => { calls.push('rsi.refresh'); finish = () => r({ ok: true }); }) });
  const inspect = inspectFake(calls);
  const h = await enter(t, { snsHealth: snsHealthOk([{ key: 'ig', nm: '인스타', val: '건강함', unread: 0, now: 0 }]), rsiHealth: rsi.api, oneclickInspect: inspect.api },
    { setTimeout: (fn, ms) => setTimeout(fn, ms === SWEEP_TIMING.rsi ? 0 : ms > 5000 ? 60000 : 0) });
  t.after(() => finish?.());
  h.face.handle('seg', 'office'); await settle();
  let c = h.room().officeCockpit;
  assert.deepEqual(c.rows.map(r => r.key), ['todo', 'sns', 'site', 'biz', 'rsi'], '열린 운영 계정은 다섯 줄이다');
  h.face.handle('oneclick-sweep', 'office');
  c = await officeSweepDone(h);
  assert.ok(calls.includes('inspect.refresh:sns'), 'SNS 상태는 이 PC의 진단 도구로 새로 잰다');
  assert.ok(calls.includes('rsi.refresh'), '시스템 건강도 다시 잰다');
  const rsiRow = c.rows.find(r => r.key === 'rsi');
  assert.deepEqual([rsiRow.tone, rsiRow.word], ['run', '최신화 중'], '끝 시간 안에 끝나지 않은 재기는 경고 대신 최신화 중');
  assert.notEqual(c.stage, '모두 최신');
  finish();
  for (let i = 0; i < 200 && h.room().officeCockpit.rows.find(r => r.key === 'rsi').tone === 'run'; i++) { await tick(); await new Promise(r => setTimeout(r, 2)); }
  const after = h.room().officeCockpit.rows.find(r => r.key === 'rsi');
  assert.notEqual(after.tone, 'run', '끝나면 최신화 중을 내린다');
  assert.notEqual(after.word, '확인 필요', '새로 읽은 판이 정상이면 그 회차의 경고를 걷는다');
});

test('사무실 최신화: 끝 시간을 넘긴 SNS 진단이 실패로 끝나면 같은 옛 요약을 다시 읽어도 경고를 걷지 않는다(GPT 검수 GA3)', async t => {
  const calls = [];
  let finish = null;
  const inspect = inspectFake(calls);
  inspect.api.refreshOffice = ({ target } = {}) => new Promise(r => { calls.push('inspect.refresh:' + target); finish = r; });
  // 요약 파일은 그대로다(만든때가 바뀌지 않는다). 읽을 때마다 새 객체만 돌아온다
  const made = ISO(Date.now() - 3600e3);
  const sns = { snapshot: async () => ({ ok: true, available: true, summary: { 만든때: made, 방: { rows: [{ key: 'ig', nm: '인스타', val: '건강함', unread: 0, now: 0 }] } } }) };
  const h = await enter(t, { snsHealth: sns, oneclickInspect: inspect.api },
    { setTimeout: (fn, ms) => setTimeout(fn, ms === SWEEP_TIMING.sns ? 0 : ms > 5000 ? 60000 : 0) });
  t.after(() => finish?.({ ok: false }));
  h.face.handle('seg', 'office'); await settle();
  h.face.handle('oneclick-sweep', 'office');
  let c = await officeSweepDone(h);
  assert.deepEqual([c.rows.find(r => r.key === 'sns').tone, c.rows.find(r => r.key === 'sns').word], ['run', '최신화 중']);
  finish({ ok: false, code: 'TOOL_FAILED' });
  for (let i = 0; i < 200 && h.room().officeCockpit.rows.find(r => r.key === 'sns').tone === 'run'; i++) { await tick(); await new Promise(r => setTimeout(r, 2)); }
  await settle(20);
  c = h.room().officeCockpit;
  const row = c.rows.find(r => r.key === 'sns');
  assert.deepEqual([row.tone, row.word], ['warn', '확인 필요'], '실패한 진단 뒤 옛 요약으로는 건강이라 하지 않는다');
  assert.notEqual(c.stage, '모두 최신');
});

test('사무실 최신화 03: 사이트 생존 점검이 정상이어도 방문자 분석 다시 읽기가 실패하면 확인 필요다(GPT 검수 GA5)', async t => {
  const calls = [];
  const site = siteProbeFake(calls);
  let reads = 0, failNow = false;
  const visits = { snapshot: async () => { reads += 1; return failNow ? { ok: false, code: 'READ_FAILED' } : { ok: true, available: true, summary: { 만든때: ISO(Date.now() - 3600e3), 방: { rows: [] } } }; } };
  const h = await enter(t, { siteProbe: site.api, siteVisits: visits });
  await settle(20);
  h.face.handle('seg', 'office'); await settle(20);
  assert.equal(h.room().officeCockpit.rows.find(r => r.key === 'site').title, '방문자와 내 사이트 생존', '방문자 분석을 보는 계정이다');
  const before = reads;
  failNow = true;
  h.face.handle('oneclick-sweep', 'office');
  const c = await officeSweepDone(h);
  assert.ok(calls.includes('site.run'), '생존 점검은 돌았다');
  assert.ok(reads > before, '방문자 분석도 다시 읽었다');
  assert.equal(c.rows.find(r => r.key === 'site').tone, 'warn', '방문자 분석을 읽지 못했으면 03을 완료로 세지 않는다');
});

test('점검실 04와 AI 도구 연결 상태: 구독과 정산에 처음 들어오면 한 번만 AI 도구를 재고, 다시 확인은 runtime-check로 잰다(설계 0절 P1-11)', async t => {
  const calls = [];
  const inspect = inspectFake(calls);
  const h = await enter(t, { oneclickInspect: inspect.api });
  assert.deepEqual(h.room().runtimeBar, { account: ACCOUNT });
  assert.deepEqual(calls, [], '들어오기만 해서는 재지 않는다');
  assert.equal(h.face.handle('room-go', 'subs'), true); await settle(20);
  assert.deepEqual(calls, ['inspect.run:ai-runtime'], '구독과 정산에 처음 들어오면 한 번 잰다');
  const rt = h.room().cockpit.rows.find(r => r.key === 'runtime');
  assert.deepEqual([rt.tone, rt.word, rt.value], ['ok', '정상', '5/5']);
  assert.deepEqual(rt.open, { kind: 'room', key: 'subs' }, '협업 흐름을 열 수 없는 회원은 구독과 정산으로 간다');
  h.face.handle('room-go', 'oneclick'); await settle();
  h.face.handle('room-go', 'subs'); await settle(20);
  assert.deepEqual(calls, ['inspect.run:ai-runtime'], '이미 잰 판이 있으면 다시 묻지 않는다');
  assert.equal(h.face.handle('runtime-check'), true); await settle(20);
  assert.deepEqual(calls, ['inspect.run:ai-runtime', 'inspect.run:ai-runtime']);
});

test('「SOLIO ⌄」 펼침의 사무실 설명은 숫자 하나: 확인할 영역이 있으면 그 수, 없으면 할 일 수(설계 0절 P2-2)', async t => {
  const site = siteProbeFake();
  site.api.snapshot = async () => ({ ok: true, limit: 10, checkedAt: Date.now(), running: false, items: [{ id: 'udown0001', url: 'https://down.example.com/', label: '옛 페이지', result: { id: 'udown0001', status: 'error', reason: 'SSL_EXPIRED', reasonText: '인증서 만료' } }] });
  const h = await enter(t, { siteProbe: site.api });
  await settle(20);
  h.face.handle('open-switch'); await settle();
  const office = h.view.last().fan.rooms.find(r => r.key === 'office');
  assert.equal(office.desc, '확인할 영역 1곳');
  assert.ok(!/할 일/.test(office.desc), '두 숫자를 함께 쓰지 않는다');
  assert.equal(h.view.last().fan.rooms.find(r => r.key === 'oneclick').label, '점검실');
});

test('사무실 최신화: 시스템 건강을 재는 도중 계정이 바뀌어도, 본체 답이 오면 「재는 중」이 풀려 그 방의 단추가 다시 듣는다', async t => {
  let finish = null;
  const rsi = rsiFake({ refresh: () => new Promise(r => { finish = () => r({ ok: true }); }) });
  const h = await enter(t, { rsiHealth: rsi.api }, { setTimeout: (fn, ms) => setTimeout(fn, ms === SWEEP_TIMING.rsi ? 0 : ms > 5000 ? 60000 : 0) });
  t.after(() => finish?.());
  h.face.handle('seg', 'office'); await settle();
  h.face.handle('oneclick-sweep', 'office');
  await officeSweepDone(h);
  assert.equal(h.room().officeCockpit.rows.find(r => r.key === 'rsi').word, '최신화 중');
  // 다른 계정으로 바뀌었다가 돌아온다. 그사이 본체의 답이 온다
  h.face.setState({ status: 'signed-in', accountKey: '70000000-0000-4000-8000-000000000007', generation: 2 });
  await settle(30);
  finish();
  await settle(20);
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 3 });
  await settle(30);
  if (h.room()?.space !== 'solio') { h.face.handle('go', 'solio'); await settle(24); }
  assert.equal(h.face.handle('room-go', 'rsi'), true); await settle(20);
  assert.equal(h.face.handle('rsi-refresh'), true, '앞 회차의 「재는 중」이 남아 단추를 막지 않는다');
});

/* UI 교차 검수 컨트롤러 수정(GA4, GA5, GA6) 회귀 시험(F3) */
test('F3 GA4: 점검실 04가 도는 동안 변경 알림으로 겹친 조회가 앞 정상 판을 들고 있어도, 04는 이번 ai-runtime 실행의 답(확인 못함)으로 판정한다', async t => {
  const b = sweepBridges();
  const listeners = new Set(), held = [];
  const tools = TOOLS_OK;
  const hyOk = { secrets: { status: 'ok', reposChecked: 1, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 0, capped: false, items: [] } };
  // 앞 판은 한 시간 전에 다섯 도구가 모두 정상이던 판이다
  let state = { ok: true, aiRuntime: { status: 'ok', tools }, pcHygiene: hyOk, checkedAt: { aiRuntime: NOW - 3600e3, pcHygiene: NOW - 3600e3 }, running: [] };
  let hold = false;
  b.options.oneclickInspect = {
    snapshot: () => {
      b.calls.push('inspect.snapshot');
      const s = structuredClone(state);
      // ai-runtime 실행이 시작된 뒤의 조회는 붙잡아 둔다(겹친 조회가 늦게 오는 판)
      return hold ? new Promise(r => held.push(() => r(s))) : Promise.resolve(s);
    },
    run: async ({ scope = 'all' } = {}) => {
      b.calls.push('inspect.run:' + scope);
      if (scope !== 'ai-runtime') { state = { ...state, checkedAt: { ...state.checkedAt, pcHygiene: Date.now() } }; return structuredClone(state); }
      hold = true;
      for (const fn of [...listeners]) fn();
      await tick();
      state = { ...state, aiRuntime: { status: 'warn', tools: tools.map((x, i) => (i === 0 ? { ...x, status: 'unknown' } : x)) }, checkedAt: { ...state.checkedAt, aiRuntime: Date.now() } };
      return structuredClone(state);
    },
    refreshOffice: async () => ({ ok: true, skipped: true, reason: 'NOT_ALLOWED' }),
    onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const h = await enter(t, b.options);
  let rt = h.room().cockpit.rows.find(r => r.key === 'runtime');
  assert.deepEqual([rt.tone, rt.word], ['ok', '정상'], '들어올 때는 앞 정상 판이다');
  assert.ok(listeners.size > 0, '변경 알림을 듣고 있다');
  assert.equal(h.face.handle('oneclick-sweep', 'checkup'), true);
  const c = await sweepDone(h);
  const i = b.calls.indexOf('inspect.run:ai-runtime');
  assert.ok(i >= 0 && b.calls.slice(i + 1).includes('inspect.snapshot'), '04가 도는 동안 변경 알림으로 겹친 조회가 나갔다');
  assert.ok(held.length > 0, '겹친 조회는 아직 답하지 않았다');
  rt = c.rows.find(r => r.key === 'runtime');
  assert.deepEqual([rt.tone, rt.word, rt.checked], ['warn', '확인 못함', true], '앞 정상 판이 아니라 이번 실행의 답으로 경고다');
  // 붙잡힌 늦은 조회가 와도 이번 답을 덮어 정상으로 되돌리지 않는다
  hold = false;
  for (const give of held.splice(0)) give();
  await settle();
  rt = h.room().cockpit.rows.find(r => r.key === 'runtime');
  assert.equal(rt.tone, 'warn');
});

/* 사무실 조사관(경쟁사, 공모전) 판을 읽는 부서 하나짜리 사무실과 사업계획서 다리 */
function deskBridges({ contests = () => ({ ok: true, departmentId: 'ddev', read: { picks: [] } }), changes = 2, holdOffice = false } = {}) {
  const calls = [], heldOffice = [];
  const office = { ...board([{ id: 'ddev', name: '개발부', folder: 'C:\qa\dev' }]), tasking: { tasks: [], used: ['competitors/ddev', 'contests/ddev'] } };
  const box = { contests, hold: holdOffice };
  const api = officeApi(() => {
    calls.push('office.snapshot');
    return box.hold ? new Promise(r => heldOffice.push(() => r(office))) : office;
  }, {
    featureSnapshot: (feature, deptId) => {
      calls.push(`feature:${feature}/${deptId}`);
      if (feature === 'competitors') return Promise.resolve({ ok: true, departmentId: deptId, read: { changes: Array.from({ length: changes }, () => ({})) }, state: { unseen: changes ? ['x'] : [] } });
      if (feature === 'contests') return Promise.resolve().then(() => box.contests());
      return Promise.resolve({ ok: true, departmentId: deptId });
    },
  }).api;
  return {
    calls, box, heldOffice,
    options: { office: api, solioBizplan: { snapshot: async () => { calls.push('bizplan.snapshot'); return { ok: true, free: { left: 2 } }; }, act: async () => ({ ok: true }), onChanged: () => () => {} } },
  };
}

test('F3 GA5: 사무실 최신화 03(사업 조사)은 사업계획서를 읽었어도 부서 조사관 판이 실패하면 완료가 아니라 확인 필요다', async t => {
  const d = deskBridges({ changes: 0 });
  const h = await enter(t, d.options);
  h.face.handle('seg', 'office'); await settle(24);
  assert.equal(h.room().prog, 'office-oneclick');
  // 모두 읽히면 03은 경고가 아니다(기준선)
  assert.equal(h.face.handle('oneclick-sweep', 'office'), true);
  let c = await officeSweepDone(h);
  let biz = c.rows.find(r => r.key === 'biz');
  assert.ok(d.calls.includes('bizplan.snapshot') && d.calls.includes('feature:contests/ddev'), '사업계획서와 조사관을 모두 읽었다');
  assert.notEqual(biz.tone, 'warn', '모두 읽은 판은 확인 필요가 아니다: ' + biz.word);
  // 공모전 조사관이 실패로 답하면, 앞에 읽은 판이 남아 있어도 이번 회차의 03은 확인 필요다
  d.box.contests = () => ({ ok: false, code: 'READ_FAILED' });
  const before = d.calls.length;
  assert.equal(h.face.handle('oneclick-sweep', 'office'), true);
  await settle();
  c = await officeSweepDone(h);
  biz = c.rows.find(r => r.key === 'biz');
  assert.ok(d.calls.slice(before).includes('bizplan.snapshot'), '사업계획서 조회는 성공했다');
  assert.deepEqual([biz.tone, biz.checked], ['warn', true], '조사관 하나가 실패하면 03은 완료가 아니다');
});

test('F3 GA5: 부서 조사관 판이 끝 시간 안에 오지 않아도 사무실 최신화 03은 확인 필요로 끝난다', async t => {
  const d = deskBridges({ changes: 0 });
  const h = await enter(t, d.options);
  h.face.handle('seg', 'office'); await settle(24);
  // 공모전 조사관이 답하지 않는다. 끝 시간(SWEEP_TIMING.biz)이 지나면 기다리지 않는다
  d.box.contests = () => new Promise(() => {});
  assert.equal(h.face.handle('oneclick-sweep', 'office'), true);
  const c = await officeSweepDone(h);
  const biz = c.rows.find(r => r.key === 'biz');
  assert.ok(d.calls.includes('bizplan.snapshot'));
  assert.deepEqual([biz.tone, biz.checked], ['warn', true], '시간 초과한 조사관이 있으면 03은 완료가 아니다');
});

test('F3 GA6: 앱을 켠 직후의 사무실 읽기가 도는 중에 사무실 원클릭을 먼저 열어도, 그 읽기가 끝나면 바로 부서 조사관 판을 읽어 채운다', async t => {
  const d = deskBridges({ holdOffice: true });
  const h = await enter(t, d.options);
  assert.ok(d.calls.includes('office.snapshot'), '앱을 켠 직후 사무실 판 읽기가 나갔다');
  assert.ok(d.heldOffice.length > 0, '그 읽기는 아직 끝나지 않았다');
  h.face.handle('seg', 'office'); await settle(24);
  assert.equal(h.room().prog, 'office-oneclick');
  assert.ok(!d.calls.some(x => x.startsWith('feature:')), '부서 목록이 아직 없어 조사관 판을 읽지 못했다');
  // 진행 중이던 사무실 읽기가 끝나는 즉시 조사관 판을 읽는다
  d.box.hold = false;
  for (const give of d.heldOffice.splice(0)) give();
  await settle(24);
  assert.ok(d.calls.includes('feature:competitors/ddev') && d.calls.includes('feature:contests/ddev'), '조사관 판을 이어서 읽었다');
  const biz = h.room().officeCockpit.rows.find(r => r.key === 'biz');
  assert.match(biz.line, /경쟁사 변동 2건/, '조사관 자료가 03 줄에 채워졌다');
});
