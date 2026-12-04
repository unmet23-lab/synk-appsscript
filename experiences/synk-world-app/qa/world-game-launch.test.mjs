import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { sourceStatements } from '../../../tests/lib/source-statements.cjs';

const statements = sourceStatements(fs.readFileSync(new URL('../app-shell.mjs', import.meta.url), 'utf8'));
const launch = statements.function('launchGame');
// 새 길을 열지 못한 안내(셸 pcWindow · learningClosed · showGameClosed)도 셸 원문 그대로 돈다.
const closedNotice = `${statements.declaration('pcWindow')}\n${statements.declaration('learningClosed')}\n${statements.function('showGameClosed')}`;
// ready: 입구의 gameReady 답. entry: 생활 기록이 준 입구(null이면 기록을 세우지 못했다). supportsSpeaking: 거짓이면 PC 앱 창이다.
function fixture({ ready = { ok: true }, entry = {}, supportsSpeaking = true } = {}) {
  const screens = [], disposed = [], resources = [], asked = [], misses = new Set();
  const session = { status: () => ({ play: { phase: 'ready' } }), dispose: () => disposed.push('session'), closeGame() {} };
  const door = { api: { tag: 'door' }, dispose: () => disposed.push('door') };
  const atlasNext = entry && {
    gameReady: async name => (asked.push(name), ready),
    gameDoor: async () => door,
    gameUnavailable: fn => (misses.add(fn), () => misses.delete(fn)),
    failure: () => null,
    ...entry,
  };
  const context = vm.createContext({
    games: { runner: { title: '바람길', path: 'korean-runner/' } },
    client: { snapshot: { accountId: 'account-a' } }, gameLaunch: 0, activeGameSession: null,
    home: { attachPanelResource: resource => resources.push(resource) },
    operating: true, GUEST_GAMES: new Set(), guestTrials: { open: () => [] },
    life: { education: { applyPreferences: () => true }, atlasNext, closed: false, reloads: 0, ensure: async () => {}, async reload() { this.reloads += 1; } },
    account: { prepareGame: async () => session, supportsSpeaking }, worldPanel: { open: true },
    window: {}, document: { querySelector: () => ({}) },
    t: key => key, notice: (...parts) => parts.join(' '), escape: String, errorText: () => '다시 해 주세요.',
    worldUrl: path => path, queueMicrotask, refreshLife() {},
    front: null, // 첫날 끝 · 맞춤 앞면 다리가 없는 지금 길
  });
  context.show = (title, html, type) => { context.gameLaunch++; screens.push({ title, html, type }); };
  vm.runInContext(closedNotice, context);
  vm.runInContext(launch, context);
  return { context, session, screens, disposed, resources, asked, door, miss: detail => [...misses].forEach(fn => fn(detail)) };
}

test('a launch failure after preparation disposes its session and offers retry', async () => {
  const f = fixture();
  f.context.life.education.applyPreferences = () => { throw Error('storage is unavailable'); };
  await f.context.launchGame('runner');
  assert.deepEqual(f.disposed, ['door', 'session']);
  assert.equal(f.screens.at(-1).type, 'world-game-error');
  assert.match(f.screens.at(-1).html, /data-world-game="runner"/);
});

test('a rejected tutor preparation is handled by the launch boundary', async () => {
  const f = fixture();
  f.context.home.ensureTutor = async () => { throw Error('not ready'); };
  await f.context.launchGame('runner');
  assert.equal(f.screens.at(-1).type, 'world-game-error');
});

test('a late rejected preparation cannot replace another account screen', async () => {
  const f = fixture();
  let reject;
  f.context.account.prepareGame = () => new Promise((_, fail) => { reject = fail; });
  const running = f.context.launchGame('runner');
  f.context.client.snapshot = { accountId: 'account-b' };
  reject(Error('old request'));
  await running;
  assert.equal(f.screens.length, 1);
});

test('normal preparation still opens the game and registers its owner cleanup', async () => {
  const f = fixture();
  await f.context.launchGame('runner');
  assert.equal(f.screens.at(-1).type, 'game');
  assert.equal(f.context.activeGameSession, f.session);
  assert.equal(f.resources.length, 1);
  assert.equal(f.disposed.length, 0);
  assert.deepEqual(f.asked, ['korean-runner'], '게임 이름(주소의 폴더)으로 새 길을 묻는다');
  assert.equal(f.context.window.SYNKAtlasGame, f.door.api, '게임 문을 둔다');
});

test('새 길을 열 수 없으면 놀이를 열지 않고 세션을 닫은 뒤 다시 불러오기를 준다(신판 한 길)', async () => {
  const f = fixture({ ready: { ok: false, code: 'NETWORK_UNAVAILABLE' } });
  await f.context.launchGame('runner');
  const last = f.screens.at(-1);
  assert.equal(last.type, 'world-game-error');
  assert.match(last.html, /msg\.hostOpenFailed/);
  assert.match(last.html, /data-world-game="runner"/, '다시 불러오기');
  assert.ok(!f.screens.some(screen => screen.type === 'game'), '게임 틀을 열지 않는다');
  assert.deepEqual(f.disposed, ['session']);
  assert.equal(f.context.window.SYNKAtlasGame, undefined);
});

test('학습 기록 다리가 없는 PC 앱 창은 휴대폰 · 브라우저로 이끌고 다시 불러오기를 두지 않는다 — 브라우저의 같은 코드는 보통 안내다', async () => {
  const closed = { ready: { ok: false, code: 'TRAIL_NOT_READY' } };
  const pc = fixture({ ...closed, supportsSpeaking: false });
  await pc.context.launchGame('runner');
  assert.match(pc.screens.at(-1).html, /learning\.pc\.title[\s\S]*learning\.pc\.body/);
  assert.doesNotMatch(pc.screens.at(-1).html, /data-world-game=/);
  assert.match(pc.screens.at(-1).html, /data-world="home"/);
  const browser = fixture(closed);
  await browser.context.launchGame('runner');
  assert.match(browser.screens.at(-1).html, /msg\.hostOpenFailed/);
  assert.doesNotMatch(browser.screens.at(-1).html, /learning\.pc/);
  assert.match(browser.screens.at(-1).html, /data-world-game="runner"/);
});

test('생활 기록을 세우지 못해 입구가 없으면 한 번 다시 세우고, 그래도 없으면 놀이를 열지 않고 알린다', async () => {
  const f = fixture({ entry: null });
  await f.context.launchGame('runner');
  assert.equal(f.context.life.reloads, 1);
  assert.equal(f.screens.at(-1).type, 'world-game-error');
  assert.ok(!f.screens.some(screen => screen.type === 'game'));
});

test('새 길을 묻는 사이 생활 기록이 다시 서면 닫힌 입구의 문으로 열지 않는다', async () => {
  const f = fixture();
  const first = f.context.life.atlasNext;
  first.gameDoor = async () => ((f.context.life.atlasNext = { ...first }), f.door);
  await f.context.launchGame('runner');
  assert.equal(f.screens.at(-1).type, 'world-game-error');
  assert.deepEqual(f.disposed, ['door', 'session']);
});

test('연 놀이가 코치를 받지 못했다는 알림이 오면 그 자리를 안내로 바꾼다 — 다른 놀이의 알림은 보지 않는다', async () => {
  const f = fixture();
  await f.context.launchGame('runner');
  f.miss({ gameId: 'korean-rhythm', code: 'ENGINE' });
  assert.equal(f.screens.at(-1).type, 'game');
  f.miss({ gameId: 'korean-runner', code: 'ENGINE' });
  assert.equal(f.screens.at(-1).type, 'world-game-error');
  f.resources[0].dispose();
  const count = f.screens.length;
  f.miss({ gameId: 'korean-runner', code: 'ENGINE' });
  assert.equal(f.screens.length, count, '놀이를 닫은 뒤의 알림은 듣지 않는다');
});
