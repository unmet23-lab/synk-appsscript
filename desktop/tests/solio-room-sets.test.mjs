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
  for (const bad of [{ room: 'spring' }, { wear: null }, { room: ['walnut'] }]) assert.deepEqual(await prefs.update(bad), { ok: false, code: 'VALUE' }, JSON.stringify(bad));
  assert.deepEqual(await now(prefs), ['walnut', 'oak']);
  a.as(OTHER);
  assert.deepEqual(await now(prefs), ['oak', 'oak'], '다른 회원은 자기 방을 본다');
  a.as(null);
  assert.deepEqual(await prefs.update({ room: 'walnut' }), { ok: false, code: 'SIGN_IN_REQUIRED' });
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
  sets.close();
  assert.equal(listen, null);
});

test('화면: 늦은 답이 새로 고른 것을 덮지 않고, 로그인이 끝나면 기본 방으로 돌아간다', async () => {
  let release, res = { ok: true, preferences: { room: 'walnut', wear: 'walnut', rooms } }, first = true;
  const api = {
    snapshot: () => { if (!first) return Promise.resolve(res); first = false; return new Promise(resolve => { release = () => resolve({ ok: true, preferences: { room: 'oak', wear: 'oak', rooms } }); }); },
    update: async patch => ({ ok: true, preferences: { room: 'oak', wear: 'oak', rooms, ...patch } }),
  };
  const sets = createRoomSets({ api });
  await sets.pick('walnut');
  release(); await tick();
  assert.equal(sets.room, 'walnut');
  res = { ok: false, code: 'STORAGE' }; await sets.read();
  assert.equal(sets.room, 'walnut', '잠깐 읽지 못했다고 방이 바뀌지 않는다');
  res = { ok: false, code: 'SIGN_IN_REQUIRED' }; await sets.read();
  assert.deepEqual([sets.room, sets.wear, sets.rooms.length], ['oak', 'oak', 0]);
  const none = createRoomSets({});
  assert.deepEqual([none.room, await none.pick('walnut')], ['oak', { ok: false, code: 'NOT_AVAILABLE' }]);
});

test('화면: 저장됐다는 알림이 답보다 먼저 와도 고르기가 끝나면 새 방이고, 고르는 사이에 회원이 바뀌면 앞 회원의 방이 남지 않는다', async () => {
  let member = 'a', listen = null, release = null, reads = 0;
  const saved = { a: { room: 'oak', wear: 'oak', rooms }, b: { room: 'oak', wear: 'walnut', rooms } };
  const api = {
    snapshot: async () => { reads++; return !member ? { ok: false, code: 'SIGN_IN_REQUIRED' } : member === 'broken' ? { ok: false, code: 'STORAGE' } : { ok: true, preferences: saved[member] }; },
    update: patch => new Promise(resolve => { release = res => resolve(res || { ok: true, preferences: saved.a = { ...saved.a, ...patch } }); }),
    onChanged: fn => { listen = fn; return () => {}; },
  };
  const sets = createRoomSets({ api });
  await tick();
  let done = sets.pick('walnut');
  member = 'broken'; listen(); await tick();                  // 알림이 먼저 왔고 그때의 읽기는 실패했다
  release();
  assert.deepEqual([await done, sets.room], [{ ok: true, code: null }, 'walnut']);
  member = 'a'; done = sets.pick('oak');
  member = 'b'; listen(); await tick();                        // 고르는 사이에 다른 회원이 들어왔다
  assert.deepEqual([sets.room, sets.wear], ['walnut', 'walnut'], '끝나기 전에는 그대로다');
  release({ ok: false, code: 'AUTH_CHANGED' });
  assert.deepEqual([await done, sets.room, sets.wear], [{ ok: false, code: 'AUTH_CHANGED' }, 'oak', 'walnut']);
  done = sets.pick('walnut'); member = null; release({ ok: false, code: 'SIGN_IN_REQUIRED' }); await done;
  assert.deepEqual([sets.room, sets.wear, sets.rooms.length], ['oak', 'oak', 0], '로그아웃한 뒤 고르면 기본 방이다');
  member = 'a'; const before = reads, one = sets.pick('oak'), first = release, two = sets.pick('walnut'), second = release;
  second(); await tick(); first({ ok: false, code: 'STORAGE' });
  assert.deepEqual([(await one).ok, (await two).ok, sets.room, reads - before], [false, true, 'walnut', 1], '늦게 끝난 앞 고르기가 뒤 고르기를 되돌리지 않는다');
});

test('그림 이름: 기본 옷에는 이름을 붙이지 않고, 이상한 이름은 기본 방으로 읽는다', () => {
  assert.deepEqual([roomFile('oak'), roomFile('walnut', true), roomFile('../../x'), roomFile(undefined), roomFile(['walnut'])], ['room_oak.webp', 'room_walnut_eve.webp', 'room_oak.webp', 'room_oak.webp', 'room_oak.webp']);
  assert.deepEqual([friendFile('noya', 'work'), friendFile('noya', 'work', null), friendFile('noya', 'work', 'bakery'), friendFile('noya', 'sleep', 'walnut', true)], ['noya_work.webm', 'noya_work.webm', 'noya_work.bakery.webm', 'noya_sleep.walnut.webp']);
});
