// 솔리오 표준과 화면 조정기의 이음(2026-12-24). 조정기, 화면 다리, 본체의 한 길과 카드, 저장이 모두 진짜이고(tools/solio-std-desk.cjs) 화면만 기록용 가짜다.
// 점검 봇의 켬과 시각이 본체의 시계에 맞는지, 오늘 목록에서 누르신 것이 본체에 가고 되돌아오는지, 로그인을 갈아 끼우는 사이와 계정이 바뀔 때 무엇이 보이는지 본다.
// 사이트의 답과 시각은 지어낸 것이고 바깥으로 나가는 연결은 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { createStdBridge } from '../renderer/solio-std-bridge.mjs';
import { FIRSTRUN_KEY } from '../renderer/solio-firstrun.mjs';
import { TODAY_SCHEDULE_KEY } from '../renderer/solio-today-schedule.mjs';

const { createStdDesk, OK } = createRequire(import.meta.url)('../tools/solio-std-desk.cjs');
const A = '40000000-0000-4000-8000-000000000071', B = '40000000-0000-4000-8000-000000000072';
const MIN = 60e3, D = 864e5, OLD = 'check:site-watch:u-old00002', HOURS = 'synk.solio.std.hours.';
const at = (h, m = 0) => new Date(2026, 11, 24, h, m).getTime();
const tick = () => new Promise(resolve => setTimeout(resolve, 2));
/* 바쁜 PC에서는 한 걸음이 몇 초씩 걸린다. 되면 바로 지나가고, 안 되는 것만 오래 기다린다 */
async function until(check, what, ms = 40000) { for (const end = Date.now() + ms; Date.now() < end; await tick()) { const got = await check(); if (got) return got; } assert.fail(typeof what === 'function' ? what() : what); }
const still = async (n = 60) => { for (let i = 0; i < n; i++) await tick(); };

function memoryStorage(seed = {}) { const m = new Map(Object.entries(seed)); return { map: m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
/* 처음 안내를 마치고 사흘째 쓰는 PC. sched를 주면 그 계정의 매일 점검이다 */
const used = (sched = {}, who = [A, B]) => Object.fromEntries(who.flatMap(a => [[FIRSTRUN_KEY + a, JSON.stringify({ v: 1, at: at(9) - 3 * D, plan: 'skip' })],
  [TODAY_SCHEDULE_KEY + a, JSON.stringify({ v: 2, on: true, time: '23:00', picked: true, since: at(9) - 3 * D, last: { startedAt: at(1), doneAt: at(1) + 9e3, auto: true }, ...sched })]]));

/* 앱의 창 하나. desk는 본체, storage는 이 PC의 화면 저장소다. 둘을 물려주면 껐다 켠 앱이다 */
function windowOf(t, { desk, storage, clock }) {
  const calls = [], hears = new Set(), w = { calls, refuse: null, scenes: [], desk, storage, clock };
  w.tell = value => { if (!w.deaf) for (const hear of [...hears]) hear(value); };
  const ask = key => (door, input) => { calls.push([door, input.id, ...(door === 'edit' ? [input.input] : door === 'answer' ? [input.what] : [])]); const no = w.refuse?.(door, input); return no ? Promise.resolve(no) : desk.call(key, door, input); };
  const std = createStdBridge({ bind(key) { const go = ask(key); return {
    look: id => go('look', { id }), turn: (id, bot) => go('turn', { id, bot }), press: (id, seen) => go('press', { id, seen }), undo: (id, seen) => go('undo', { id, seen }),
    edit: (id, name, input, seen) => go('edit', { id, name, input, seen }), answer: (id, what, seen) => go('answer', { id, what, seen }), onChanged: hear => { hears.add(hear); return () => hears.delete(hear); } }; } });
  const view = {
    root: { dataset: {} }, render(scene) { w.scenes.push(scene); if (w.scenes.length > 400) w.scenes.splice(0, 200); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(), getInviteValue: () => '', setInviteValue() {}, isHidden: () => false,
    prefersReducedMotion: () => true, emitState() {}, dispose() {}, openPalette: () => true, toggleTheme: () => true, openCommunity: () => true, closeCommunity: () => false, communityOpen: () => false, closeFeedback() {},
  };
  const intervals = [], timers = [], none = () => {};
  const env = {
    storage, now: () => clock.t, setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].fn = none; },
    setTimeout: (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); timers.push(id); return id; }, clearTimeout: id => clearTimeout(id),
  };
  const options = {
    initialState: { status: 'restoring' }, std, onSignIn: none, onSignUp: none, onCancelSignIn: none, onRetry: none, onSwitchAccount: none, onEnterDefault: none, onSelectWorkspace: none, onRetryWorkspace: none,
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onInvite: none, onCancelInvite: none,
    onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy: none, onSignOut: none,
  };
  const face = createOrbFaceController({ view, options, env });
  let shut = false;
  w.close = () => { if (!shut) { shut = true; timers.forEach(clearTimeout); face.dispose(); } };
  t.after(w.close);
  w.face = face;
  w.key = (generation, member) => face.setState({ authKey: { generation, member } });
  w.enter = async (who = A, generation = 1) => { await still(6); w.key(generation, who); face.setState({ status: 'signed-in', accountKey: who, generation }); await until(() => w.today(), '오늘이 서지 않았습니다'); };
  w.minute = () => intervals.filter(x => x.ms === MIN).forEach(x => x.fn());
  w.today = () => w.scenes.at(-1)?.room?.today || null;
  w.rows = () => Object.values(w.today()?.bands || {}).flatMap(b => b.rows).map(r => r.id);
  w.tap = id => face.handle('today-list', { act: 'c', id });
  w.count = (door, id) => calls.filter(c => c[0] === door && c[1] === id).length;
  w.sched = who => JSON.parse(storage.getItem(TODAY_SCHEDULE_KEY + (who || A)) || 'null');
  w.saveTime = time => { face.handle('settings-toggle'); const ok = face.handle('room', { room: 'settings', key: 'today', act: 'today-save', arg: '', fields: { todayTime: time } }); face.handle('settings-toggle'); return ok; };
  return w;
}
/* 본체와 창 하나. 사이트의 날은 solio-std-desk.cjs의 것이다 */
function shop(t, { day = 'busy', seen = true, seed = used(), from = null } = {}) {
  const clock = from?.clock || { t: at(10) }, storage = from?.storage || memoryStorage(seed);
  let w = null;
  const desk = createStdDesk({ now: () => clock.t, changed: value => w?.tell(value) });
  desk.reset({ day, seen });
  t.after(() => desk.close());
  w = windowOf(t, { desk, storage, clock });
  return w;
}
const guard = async (w, who = A, generation = 1) => (await w.desk.call({ generation, member: who }, 'look', { id: 'bot-hours' })).mine?.bots?.guard || null;

test('점검 봇의 켬과 시각은 본체의 시계에 한 번 적히고, 바꾸실 때마다 따라간다', async t => {
  const w = shop(t, { seed: used({ time: '21:30' }) });
  await w.enter();
  const first = await until(() => guard(w), '본체의 시계에 적히지 않았습니다');
  assert.deepEqual([first.on, first.time], [true, '21:30']); assert.ok([0, 1, 2].includes(first.lv));
  await until(() => w.storage.getItem(HOURS + A) === '1', '맞췄다는 표시가 남지 않았습니다');
  const n = w.count('edit', 'bot-hours');
  w.minute(); await still(); assert.equal(w.count('edit', 'bot-hours'), n, '같으면 시계가 돌아도 다시 적지 않는다');
  assert.equal(w.saveTime('18:00'), true); await until(async () => (await guard(w))?.time === '18:00', '바꾸신 시각이 본체에 가지 않았습니다');
  w.face.handle('settings-toggle'); assert.equal(w.face.handle('room', { room: 'settings', key: 'today', act: 'today', arg: '' }), true); await until(async () => (await guard(w))?.on === false, '끄신 것이 본체에 가지 않았습니다');
  assert.equal(w.count('edit', 'bot-hours'), n + 2, '바꾸실 때마다 한 번씩만 적는다');
  // 껐다 켠 앱. 본체가 이미 알고 있는 시각을 또 적지 않는다(적으면 사이트를 한 번 더 확인하게 된다)
  w.close(); const again = windowOf(t, w); await again.enter(); again.minute(); await until(() => again.today(), '다시 켠 앱이 서지 않았습니다'); await still(150); assert.equal(again.count('edit', 'bot-hours'), 0);
});

test('계정 열쇠가 화면보다 늦게 와도, 다음 시계를 기다리지 않고 맞춘다', async t => {
  const w = shop(t, { seed: used({ time: '06:30' }) }); await still(6);
  w.face.setState({ status: 'signed-in', accountKey: A, generation: 1 }); await still(); assert.equal(w.count('edit', 'bot-hours'), 0, '열쇠가 없으면 적지 않는다');
  w.key(1, A); assert.equal((await until(() => guard(w), '열쇠가 온 뒤에도 적지 않았습니다')).time, '06:30'); await until(() => w.rows().includes(OLD), '열쇠가 온 뒤에도 줄이 서지 않았습니다');
});

test('바뀌었다는 알림이 오지 않아도 누르신 것은 바로 보인다', async t => {
  const w = shop(t); await w.enter(); await until(() => w.rows().includes(OLD), '줄이 서지 않았습니다'); w.deaf = true;
  w.tap('row:' + OLD); w.tap(`act:${OLD}:skip`); await until(() => w.today().toast, '답이 없습니다'); assert.equal(w.rows().includes(OLD), false);
});

test('적지 못했으면 표시를 남기지 않고 다음 시계에 다시 적는다', async t => {
  const w = shop(t); let full = true;
  w.refuse = door => (door === 'edit' && full ? { ok: false, code: 'DATA_DELETING' } : null);
  await w.enter(); await until(() => w.count('edit', 'bot-hours') > 0, '적어 보지 않았습니다'); await still();
  assert.deepEqual([await guard(w), w.storage.getItem(HOURS + A)], [null, null]);
  full = false; w.minute(); assert.equal((await until(() => guard(w), '다시 적지 않았습니다')).time, '23:00');
});

test('이 PC의 내 자료를 지우시면 화면의 일정도 처음 값으로 돌아가고, 처음 쓰는 PC의 일정은 그대로 간다', async t => {
  const w = shop(t, { seed: used({ time: '07:00' }) });
  await w.enter(); await until(async () => (await guard(w))?.time === '07:00' && w.storage.getItem(HOURS + A) === '1', '맞추지 못했습니다'); w.close();
  const again = shop(t, { from: { storage: w.storage, clock: w.clock } }); // 본체의 자료만 비었다
  await again.enter(); await until(async () => (await guard(again))?.time === '23:00', '처음 값으로 돌아가지 않았습니다'); assert.equal(again.sched().time, '23:00');
  const fresh = shop(t, { seed: used({ time: '07:00' }) });
  await fresh.enter(); await until(async () => (await guard(fresh))?.time === '07:00', '적어 두신 시각이 사라졌습니다'); assert.equal(fresh.sched().time, '07:00');
});

test('켜 둔 채 본체의 시각 파일이 두 벌 모두 깨져도, 쓰시던 시각을 화면이 다시 적는다', async t => {
  const w = shop(t, { seed: used({ time: '07:00' }) });
  await w.enter(); await until(async () => (await guard(w))?.time === '07:00' && w.storage.getItem(HOURS + A) === '1', '맞추지 못했습니다'); await still(80);
  w.desk.spoil(A, 'bot-hours'); await w.desk.round('clock');
  assert.equal((await until(() => guard(w), '다시 적지 않았습니다')).time, '07:00'); assert.equal(w.sched().time, '07:00', '화면의 일정을 처음 값으로 돌리지 않는다');
});

test('오늘 목록에서 열고, 넘기고, 되돌린다. 고쳐진 사이트는 줄에서 내려간다', async t => {
  const w = shop(t); await w.enter(); await until(() => w.rows().includes(OLD), () => '고장 난 사이트의 줄이 서지 않았습니다: ' + w.rows());
  w.tap('row:' + OLD); w.tap(`act:${OLD}:press`); await until(() => w.desk.opened.length, '사이트를 열지 않았습니다'); assert.deepEqual(w.desk.opened, ['https://old.example.com/']);
  await still(); assert.ok(w.rows().includes(OLD), '열어 드린 것은 고치실 때까지 서 있다');
  w.tap(`act:${OLD}:skip`); await until(() => !w.rows().includes(OLD) && w.today().toast, '넘긴 줄이 그대로 있습니다');
  assert.deepEqual([w.today().toast.text, w.today().toast.undo], ['넘겼습니다. 다시 생기거나 더 나빠지면 그때 알려 드립니다.', true]);
  assert.equal(w.tap('undo'), true); await until(() => w.rows().includes(OLD), '되돌린 줄이 돌아오지 않았습니다');
  w.desk.see({ 'old.example.com': OK }); w.clock.t += MIN; w.tap('sweep'); await until(() => w.count('turn', '*') === 1 && !w.rows().includes(OLD), () => '고쳐진 사이트의 줄이 남아 있습니다: ' + JSON.stringify([w.calls.filter(c => c[0] === 'turn'), w.rows()]));
});

test('한 장씩 보기는 점검의 첫 답이 온 뒤에 인사한다. 모르는 채로 다 괜찮다고 하지 않는다', async t => {
  const w = shop(t), first = Promise.withResolvers(), deck = () => w.scenes.at(-1)?.room?.deck; w.refuse = (door, input) => (door === 'look' && input.id === '*' ? first.promise.then(() => w.desk.call({ generation: 1, member: A }, 'look', input)) : null);
  await w.enter(); await still(20); assert.deepEqual([deck()?.phase, w.rows().includes(OLD)], ['loading', false]);
  w.refuse = null; first.resolve(); await until(() => deck()?.phase === 'hello', () => '인사가 서지 않았습니다: ' + deck()?.phase); assert.ok(w.rows().includes(OLD)); assert.match(deck().head.l2, /준비해 뒀습니다/);
});

test('로그인을 갈아 끼우는 사이에는 보던 판이 그대로 서 있고, 누르신 것은 한 문장으로 말씀드린다', async t => {
  const w = shop(t); await w.enter(); await until(() => w.rows().includes(OLD), '줄이 서지 않았습니다');
  w.key(2, null); w.tell({ ids: ['site-watch'] }); await still(); assert.ok(w.rows().includes(OLD), '열쇠가 없는 잠깐에도 보던 줄이 사라지지 않는다');
  w.tap('row:' + OLD); w.tap(`act:${OLD}:press`); await until(() => JSON.stringify(w.today()).includes('로그인을 확인하는 중이라 아직 하지 않았습니다'), '왜 되지 않았는지 말하지 않았습니다'); assert.deepEqual(w.desk.opened, []);
  w.key(3, A); w.desk.see({ 'old.example.com': OK }); await w.desk.call({ generation: 3, member: A }, 'turn', { id: 'site-watch' }); await until(() => !w.rows().includes(OLD), '새 열쇠로 다시 읽지 않았습니다');
});

test('계정이 바뀌면 앞 회원의 줄은 바로 걷히고, 그 회원의 일정만 적힌다', async t => {
  const w = shop(t, { seed: { ...used({ time: '08:00' }, [A]), ...used({ time: '20:00' }, [B]) } }); await w.enter(); await until(() => w.rows().includes(OLD), '줄이 서지 않았습니다'); await until(async () => (await guard(w))?.time === '08:00', '적히지 않았습니다');
  w.face.setState({ status: 'signed-out', accountKey: null, generation: 2 }); w.key(2, null); await until(() => !w.today(), '로그아웃했는데 오늘이 남아 있습니다');
  w.refuse = (door, input) => (door === 'look' && input.id === '*' ? { ok: false } : null); await w.enter(B, 3); await still(); assert.equal(w.rows().some(id => id.startsWith('check:site-watch:u-')), false, '새 회원의 판을 읽지 못한 동안 앞 회원의 줄을 보이지 않는다');
  w.refuse = null; await until(async () => (await guard(w, B, 3))?.time === '20:00', '새 회원의 시각이 적히지 않았습니다'); assert.equal(w.storage.getItem(HOURS + B), '1');
});

test('아직 주소가 없는 분께는 멈춤이 아니라 적을 자리를 말한다', async t => {
  const w = shop(t, { day: 'none' }); await w.enter();
  const fine = () => { if (w.today().detail?.kind !== 'fine') w.tap('fine'); return (w.today().detail?.groups || []).flatMap(g => g.rows).find(r => r.key === 'site-watch') || {}; };
  await until(() => fine().say === '주소 적기 전', () => '내 사이트 줄의 말이 다릅니다: ' + JSON.stringify(fine()));
  assert.deepEqual([fine().name, fine().state, fine().open], ['내 사이트', 'unset', true]); assert.equal(w.rows().some(id => id.startsWith('check:site-watch')), false);
});
