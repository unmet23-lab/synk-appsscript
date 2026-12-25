// 솔리오 사무실의 방과 친구 옷 고르기(유호님 12-24 「이대로 준비해」): 무료와 판매 가르기, 회원마다의 저장, 다리의 검사, 화면 쪽 고르기.
// 임시 폴더와 가짜 계정만 쓴다. 결제는 이어지지 않았고, 가진 것은 ownedSets로만 들어온다.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRoomSets, roomFile, friendFile } from '../renderer/solio-room-sets.mjs';

const require = createRequire(import.meta.url);
const { ROOM_SETS, BASE_SET, savedSet, ownedList, pickProblem, roomView } = require('../src/solio-room-sets.cjs');
const { createSolioUserPrefs, normalise } = require('../src/solio-user-prefs.cjs');
const YUHO = { synk_user_id: 'owner-1234567890' }, OTHER = { synk_user_id: 'tester-1234567890' };
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
const temp = () => { const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'solio-room-sets-')); made.push(dir); return dir; };
const auth = (account = YUHO) => { const s = { value: { signedIn: true, sessionGeneration: 1, account } }; return { get: () => s.value, as: (a, g = 1) => { s.value = { signedIn: !!a, sessionGeneration: g, account: a }; } }; };
const fileOf = (root, id) => path.join(root, 'm-' + crypto.createHash('sha256').update(id).digest('hex') + '.json');
const disk = (prefs, id = YUHO.synk_user_id) => JSON.parse(fs.readFileSync(fileOf(prefs.root, id), 'utf8'));

test('목록: 참나무와 호두나무 서재는 무료, 동네 빵집은 파는 것이고 아직 값이 없다', () => {
  assert.deepEqual(ROOM_SETS.map(s => [s.id, s.name, s.free]), [['oak', '참나무 사무실', true], ['walnut', '호두나무 서재', true], ['bakery', '동네 빵집', false]]);
  assert.equal(ROOM_SETS.find(s => s.id === 'bakery').price, null, '유호님이 값을 정하시기 전에는 팔지 않는다');
  assert.equal(BASE_SET, 'oak');
  assert.ok(Object.isFrozen(ROOM_SETS) && ROOM_SETS.every(Object.isFrozen));
});

test('가지지 않은 것은 잠기고, 팔지 않는 것은 가지지 않은 사람에게 보이지 않는다', () => {
  assert.deepEqual([pickProblem('walnut'), pickProblem('bakery'), pickProblem('bakery', ['bakery'])], [null, 'LOCKED', null]);
  for (const bad of ['spring', '', null, 3, ['oak'], '__proto__']) assert.equal(pickProblem(bad, ['spring']), 'VALUE', String(bad));
  assert.deepEqual(roomView({}).rooms.map(r => r.id), ['oak', 'walnut']);
  assert.deepEqual(roomView({}, ['bakery']).rooms.at(-1), { id: 'bakery', name: '동네 빵집', owned: true, price: null });
  assert.deepEqual([roomView({ room: 'bakery', wear: 'walnut' }).room, roomView({ room: 'bakery', wear: 'walnut' }).wear], ['oak', 'walnut'], '가지지 않은 방이 저장돼 있으면 기본 방을 보인다');
  assert.deepEqual(ownedList(() => { throw new Error('offline'); }), [], '산 기록을 읽지 못하면 무료만 준다');
  assert.deepEqual([ownedList(null), ownedList('bakery'), ownedList(['bakery', 7])], [[], [], ['bakery']]);
  assert.deepEqual([savedSet('spring'), savedSet('../x'), savedSet('A'), savedSet(3)], ['spring', null, null, null]);
});

test('저장: 한 벌이나 하나만 고르고, 다시 켜도 남고, 다른 회원에게 보이지 않는다', async () => {
  const userData = temp(), a = auth(); let changes = 0, owned = [];
  const make = () => createSolioUserPrefs({ userData, getAuthState: a.get, now: () => 5000, onChanged: () => { changes++; }, ownedSets: () => owned });
  const prefs = make(), now = async p => { const v = (await p.snapshot()).preferences; return [v.room, v.wear]; };
  assert.deepEqual(await now(prefs), ['oak', 'oak']);
  assert.equal((await prefs.update({ room: 'walnut', wear: 'walnut' })).ok, true);
  assert.equal(changes, 1, '바뀐 것을 화면에 알린다');
  assert.equal((await prefs.update({ wear: 'oak' })).preferences.room, 'walnut', '옷만 바꾸면 방은 그대로다');
  assert.deepEqual(await now(make()), ['walnut', 'oak'], '앱을 다시 켜도 남는다');
  assert.equal(disk(prefs).prefsChosenAt, null, '방을 고른 것이 보고 방식과 실행 권한을 고른 것으로 남지 않는다');
  assert.equal(await prefs.executionPolicy({ ...YUHO, sessionGeneration: 1 }), null);
  assert.deepEqual(await prefs.update({ room: 'bakery', wear: 'bakery' }), { ok: false, code: 'LOCKED' });
  assert.deepEqual(await prefs.update({ room: 'oak', wear: 'bakery' }), { ok: false, code: 'LOCKED' });
  assert.deepEqual(await now(prefs), ['walnut', 'oak'], '하나라도 잠겼으면 아무것도 바꾸지 않는다');
  let asked = 0;
  await prefs.update({ get room() { return ++asked > 1 ? 'bakery' : 'oak'; } });
  assert.equal(asked, 1, '검사한 값과 저장하는 값이 같다');
  await prefs.update({ room: 'walnut' });
  const before = changes;
  for (const bad of [{ room: 'spring' }, { wear: null }, { room: ['walnut'] }, { room: undefined, wear: undefined }]) assert.deepEqual(await prefs.update(bad), { ok: false, code: 'VALUE' }, JSON.stringify(bad));
  assert.deepEqual([await now(prefs), changes], [['walnut', 'oak'], before], '틀린 것은 쓰지도 알리지도 않는다');
  a.as(OTHER);
  assert.deepEqual(await now(prefs), ['oak', 'oak'], '다른 회원은 자기 방을 본다');
  a.as(null);
  for (const room of ['walnut', 'bakery']) assert.deepEqual(await prefs.update({ room }), { ok: false, code: 'SIGN_IN_REQUIRED' });
});

test('저장: 가진 것인지는 저장하는 순간에 그 회원의 것으로 본다', async () => {
  const a = auth(), bought = { [YUHO.synk_user_id]: ['bakery'], [OTHER.synk_user_id]: [] };
  const prefs = createSolioUserPrefs({ userData: temp(), getAuthState: a.get, ownedSets: id => bought[id] });
  a.as(OTHER);
  assert.deepEqual(await prefs.update({ room: 'bakery' }), { ok: false, code: 'LOCKED' }, '다른 회원이 산 것은 고를 수 없다');
  assert.deepEqual((await prefs.snapshot()).preferences.rooms.map(r => r.id), ['oak', 'walnut']);
  a.as(YUHO);
  assert.equal((await prefs.update({ room: 'bakery' })).preferences.room, 'bakery');
  const first = prefs.update({ room: 'walnut' }), second = prefs.update({ room: 'bakery' });
  bought[YUHO.synk_user_id] = [];                              // 앞의 저장을 기다리는 사이에 산 것이 거두어졌다
  assert.deepEqual([(await first).ok, await second, disk(prefs).room], [true, { ok: false, code: 'LOCKED' }, 'walnut']);
  const late = prefs.update({ room: 'oak' });
  a.as(OTHER, 2);
  assert.deepEqual([await late, disk(prefs).room, fs.existsSync(fileOf(prefs.root, OTHER.synk_user_id))], [{ ok: false, code: 'AUTH_CHANGED' }, 'walnut', false], '기다리는 사이에 사람이 바뀌면 누구의 것에도 쓰지 않는다');
});

test('저장: 산 것을 잃거나 옛 판이 모르는 방을 만나도 고른 이름은 지워지지 않는다', async () => {
  const userData = temp(), a = auth(); let owned = ['bakery'];
  const prefs = createSolioUserPrefs({ userData, getAuthState: a.get, ownedSets: () => owned });
  await prefs.update({ room: 'bakery', wear: 'bakery' });
  owned = [];
  assert.equal((await prefs.snapshot()).preferences.room, 'oak');
  await prefs.update({ reportStyle: 'brief' });
  assert.equal(disk(prefs).room, 'bakery', '다른 설정을 저장해도 남는다');
  owned = ['bakery'];
  assert.equal((await prefs.snapshot()).preferences.room, 'bakery', '산 기록이 돌아오면 그 방으로 돌아온다');
  assert.equal(normalise({ permissionMode: 'confirm', room: 'spring' }).room, 'spring', '새 판에서 고른 방을 옛 판이 지우지 않는다');
  assert.deepEqual([normalise({ permissionMode: 'confirm' }).room, normalise({ permissionMode: 'confirm', room: '../x', wear: 4 }).wear], [null, null], '이 칸이 없던 파일도 그대로 읽는다');
});

test('다리: 아는 이름만 건너가고, 이름 목록이 본체와 같다', async () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../src/preload.cjs', import.meta.url)), 'utf8'), sent = [];
  let api = null;
  const ipcRenderer = { invoke: async (ch, v) => { sent.push([ch, v]); return { ok: true }; }, send() {}, on() {}, removeListener() {} };
  vm.runInNewContext(src, { require: () => ({ contextBridge: { exposeInMainWorld: (_n, v) => { api = v; } }, ipcRenderer, webUtils: { getPathForFile: () => '' } }), process: { argv: [] } });
  const listed = /const SOLIO_ROOM_SETS=(\[[^\]]*\])/.exec(src);
  assert.deepEqual(JSON.parse(listed[1].replaceAll("'", '"')), ROOM_SETS.map(s => s.id));
  sent.length = 0;
  for (const id of ROOM_SETS.map(s => s.id)) await api.solioPrefs.update({ room: id, wear: id });
  await api.solioPrefs.update({ wear: 'walnut' });
  assert.deepEqual(JSON.parse(JSON.stringify(sent.map(s => s[1]))), [{ room: 'oak', wear: 'oak' }, { room: 'walnut', wear: 'walnut' }, { room: 'bakery', wear: 'bakery' }, { wear: 'walnut' }]);
  sent.length = 0;
  for (const bad of [{ room: 'spring' }, { wear: 1 }, { room: 'oak', owned: true }]) assert.equal((await api.solioPrefs.update(bad)).ok, false, JSON.stringify(bad));
  assert.equal(sent.length, 0);
});

const rooms = [{ id: 'oak', name: '참나무 사무실', owned: true, price: null }, { id: 'walnut', name: '호두나무 서재', owned: true, price: null }];
const tick = () => new Promise(resolve => setImmediate(resolve));

test('화면: 고르면 바뀐 때만 알리고, 잠긴 것과 실패는 까닭을 돌려준다', async () => {
  let saved = { room: 'oak', wear: 'oak', rooms }, told = 0, listen = null;
  const api = {
    snapshot: async () => ({ ok: true, preferences: saved }),
    update: async patch => { if (Object.values(patch).includes('bakery')) return { ok: false, code: 'LOCKED' }; saved = { ...saved, ...patch }; return { ok: true, preferences: saved }; },
    onChanged: fn => { listen = fn; return () => { listen = null; }; },
  };
  const sets = createRoomSets({ api, onChange: () => { told++; } });
  assert.deepEqual([sets.room, sets.wear, sets.rooms.length], ['oak', 'oak', 0], '읽기 전에는 기본 방이다');
  await tick();
  assert.deepEqual([sets.rooms.map(r => r.id), told], [['oak', 'walnut'], 1]);
  assert.deepEqual(await sets.pick('walnut'), { ok: true, code: null });
  assert.deepEqual([sets.room, sets.wear, told], ['walnut', 'walnut', 2]);
  await sets.pick('oak', 'wear');
  assert.deepEqual([sets.room, sets.wear, told], ['walnut', 'oak', 3]);
  assert.deepEqual(await sets.pick('bakery'), { ok: false, code: 'LOCKED' });
  assert.deepEqual([sets.room, told], ['walnut', 3]);
  listen(); await tick();
  assert.equal(told, 3, '바뀐 것이 없으면 다시 그리지 않는다');
  let after = 0;
  api.snapshot = api.update = async () => { after++; return { ok: true, preferences: saved }; };
  sets.close(); await sets.read();
  assert.deepEqual([listen, await sets.pick('oak'), after, sets.room, told], [null, { ok: false, code: 'CLOSED' }, 0, 'walnut', 3], '닫힌 것은 묻지도 저장하지도 않는다');
});

test('화면: 가장 나중에 읽은 것만 보이고, 읽지 못하거나 로그인이 끝나면 기본 방이다', async () => {
  let saved = { room: 'oak', wear: 'oak', rooms }, fail = null, hold = true, save = null;
  const waiting = [];
  const api = {
    snapshot: () => { const res = fail ? { ok: false, code: fail } : { ok: true, preferences: saved }; return hold ? new Promise(done => waiting.push(() => done(res))) : Promise.resolve(res); },
    update: patch => new Promise(done => { save = () => { saved = { ...saved, ...patch }; done({ ok: true, preferences: saved }); }; }),
  };
  const sets = createRoomSets({ api });                        // 고르기 전에 물은 읽기
  const picked = sets.pick('walnut'), during = sets.read();    // 저장되기 전에 물은 읽기. 둘 다 옛 방을 들고 늦게 온다
  hold = false; save(); await picked;
  assert.equal(sets.room, 'walnut');
  waiting.forEach(go => go()); await during; await tick();
  assert.deepEqual([waiting.length, sets.room], [2, 'walnut'], '늦게 온 옛 답이 새로 고른 것을 덮지 않는다');
  fail = 'STORAGE'; await sets.read();
  assert.deepEqual([sets.room, sets.wear, sets.rooms.length], ['oak', 'oak', 0], '읽지 못하면 기본 방이다');
  fail = null; await sets.read();
  assert.deepEqual([sets.room, sets.rooms.length], ['walnut', 2]);
  fail = 'SIGN_IN_REQUIRED'; await sets.read();
  assert.deepEqual([sets.room, sets.wear, sets.rooms.length], ['oak', 'oak', 0]);
  fail = null; await sets.read();
  const one = sets.pick('oak'), saveOne = save, two = sets.pick('walnut');
  saveOne(); save(); await Promise.all([one, two]);
  assert.deepEqual([sets.room, sets.wear], ['walnut', 'walnut'], '연달아 고르면 마지막에 고른 것이 보인다');
  const last = sets.pick('oak'); fail = 'STORAGE'; save();
  assert.deepEqual([await last, saved.room, sets.rooms.length], [{ ok: true, code: null }, 'oak', 0], '저장된 것은 저장됐다고 답하고, 다시 읽지 못했으니 기본 방이다');
  const none = createRoomSets({});
  assert.deepEqual([none.room, await none.pick('walnut')], ['oak', { ok: false, code: 'NOT_AVAILABLE' }]);
});

test('화면: 사람이 바뀌면 닫고 새로 만든다. 새것은 기본 방에서 시작하고, 닫힌 것은 늦은 답에 움직이지 않는다', async () => {
  let member = 'a', fail = null, hold = null, go = null, answer = null, listen = null, told = 0;
  const saved = { a: { room: 'walnut', wear: 'walnut', rooms }, b: { room: 'oak', wear: 'walnut', rooms } };
  const api = {
    snapshot: async () => { const res = fail ? { ok: false, code: fail } : { ok: true, preferences: saved[member] }; await hold; return res; },
    update: patch => { const who = member; return new Promise(done => { answer = code => { if (!code) saved[who] = { ...saved[who], ...patch }; done(code ? { ok: false, code } : { ok: true, preferences: saved[who] }); }; }); },
    onChanged: fn => { listen = fn; return () => { if (listen === fn) listen = null; }; },
  };
  const make = () => createRoomSets({ api, onChange: () => { told++; } }), shown = s => [s.room, s.wear, s.rooms.length];
  const keep = () => { hold = new Promise(resolve => { go = resolve; }); }, free = () => { hold = null; go(); };
  const old = make(); await tick();
  assert.deepEqual(shown(old), ['walnut', 'walnut', 2]);
  keep();
  const reading = old.read(), picking = old.pick('oak');       // 둘 다 답이 오기 전에 사람이 바뀐다
  member = 'b'; old.close(); told = 0;
  let sets = make();
  assert.deepEqual(shown(sets), ['oak', 'oak', 0], '새것은 읽기 전까지 기본 방이다');
  answer('AUTH_CHANGED'); free(); await Promise.all([reading, picking]); await tick();
  assert.deepEqual([shown(old), shown(sets), told], [['walnut', 'walnut', 2], ['oak', 'walnut', 2], 1], '늦은 답에 닫힌 것은 그대로고, 새것은 새 사람의 방만 보인다');
  sets.close(); told = 0; fail = 'STORAGE'; sets = make(); await tick();
  assert.deepEqual([shown(sets), told], [['oak', 'oak', 0], 0], '새 사람의 것을 읽지 못하면 기본 방 그대로고 알리지도 않으니, 화면이 만들고 곧바로 한 번 그린다');
  sets.close(); fail = null; member = 'a'; sets = make(); await tick();
  for (const code of ['AUTH_CHANGED', 'SIGN_IN_REQUIRED']) {
    assert.deepEqual(shown(sets), ['walnut', 'walnut', 2]);
    keep();
    const late = sets.pick('oak'); answer(code); await tick();
    assert.deepEqual(shown(sets), ['oak', 'oak', 0], '화면보다 먼저 알면 새로 읽기 전에도 앞 사람의 방을 치운다');
    free(); assert.deepEqual(await late, { ok: false, code });
  }
  const done = sets.pick('oak'); saved.a = { room: 'oak', wear: 'oak', rooms };
  listen(); await tick();                                      // 저장됐다는 알림이 답보다 먼저 온다
  assert.deepEqual(shown(sets), ['oak', 'oak', 2]);
  answer(); await done;
  assert.deepEqual(shown(sets), ['oak', 'oak', 2]);
});

test('그림 이름: 기본 옷에는 이름을 붙이지 않고, 이상한 이름은 기본 방으로 읽는다', () => {
  assert.deepEqual([roomFile('oak'), roomFile('walnut', true), roomFile('../../x'), roomFile(undefined), roomFile(['walnut'])], ['room_oak.webp', 'room_walnut_eve.webp', 'room_oak.webp', 'room_oak.webp', 'room_oak.webp']);
  assert.deepEqual([friendFile('noya', 'work'), friendFile('noya', 'work', null), friendFile('noya', 'work', 'bakery'), friendFile('noya', 'sleep', 'walnut', true)], ['noya_work.webm', 'noya_work.webm', 'noya_work.bakery.webm', 'noya_sleep.walnut.webp']);
});

test('그림: 무료인 벌은 방과 여섯 친구의 모든 몸짓이 앱에 있고, 파는 벌의 그림은 저장소에 없다', () => {
  // CI는 그림과 영상을 받지 않으므로 git이 아는 목록도 함께 본다. 설치 파일은 assets를 통째로 담으므로 파는 그림은 여기에 두지 않는다
  const git = (...args) => String(spawnSync('git', args, { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', windowsHide: true }).stdout || '').split(/\r?\n/).filter(Boolean).map(f => f.split('/').pop());
  const dir = fileURLToPath(new URL('../assets/office-mini/', import.meta.url)), tracked = git('ls-files', '--', 'assets/office-mini'), have = new Set([...(fs.existsSync(dir) ? fs.readdirSync(dir) : []), ...tracked]);
  for (const { id, free } of ROOM_SETS.filter(s => s.id !== BASE_SET)) {
    if (!free) {
      assert.deepEqual(tracked.filter(f => f.includes(id)), [], id);
      // 입혀 보려고 앱 폴더에 잠깐 가져다 둔 것도 git add에 딸려 가지 않는다
      const mine = [roomFile(id), `set_${id}.webp`, friendFile('noya', 'work', id), friendFile('noya', 'work', id, true)];
      assert.deepEqual(git('check-ignore', '--no-index', ...mine.map(f => 'assets/office-mini/' + f)), mine, id);
      continue;
    }
    const need = [roomFile(id), `set_${id}.webp`, ...['mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio'].flatMap(c => ['work', 'idle', 'alert', 'joy', 'sleep', 'read'].flatMap(p => [friendFile(c, p, id), friendFile(c, p, id, true)]))];
    assert.deepEqual(need.filter(f => !have.has(f)), [], id);
  }
});
