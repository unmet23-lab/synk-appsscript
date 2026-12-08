'use strict';
// ego차례(축 3-C, docs/설계_PC부하분산_3축_무중단_20261209.md 3-3-3) — 단일 상태 파일 + OS 잠금 세마포어 · LoRA 축소 · 재진입 · Fail-Open.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const 차례 = require('../tools/lib/ego차례.js');

function 임시(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ego차례-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
const 상태 = (d) => JSON.parse(fs.readFileSync(path.join(d, 'state.json'), 'utf8'));
const 빠름 = { maxWaitMs: 300, pollMs: 20 };

test('평시 동시 2 — 셋째는 기다리고, 하나가 풀리면 들어간다 · 넷을 함께 돌려도 한때 둘을 넘지 않는다', async (t) => {
  const stateDir = 임시(t);
  const 글 = [];
  // 실제 PC에서 LoRA 학습 중이어도 평시 상한 2로 결정적으로 돈다(GA16)
  const o = { stateDir, env: { SYNK_LORA_ACTIVE: '0' }, maxWaitMs: 5000, log: (m) => 글.push(m) };
  const a = await 차례.ego슬롯잡기({ ...o, tag: 'a' });
  const b = await 차례.ego슬롯잡기({ ...o, tag: 'b' });
  assert.ok(a.acquired && b.acquired && !a.reentrant && !a.bypassed);
  assert.deepEqual(상태(stateDir).active.map((x) => [x.tag, x.pid]), [['a', process.pid], ['b', process.pid]]);
  const c = await 차례.ego슬롯잡기({ ...o, ...빠름, tag: 'c' });
  assert.equal(c.acquired, false);
  assert.equal(c.timedOut, true);
  a.release();
  a.release(); // 두 번 풀어도 남의 자리를 지우지 않는다
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['b']);
  const d = await 차례.ego슬롯잡기({ ...o, ...빠름, tag: 'd' });
  assert.ok(d.acquired);
  b.release(); d.release();
  assert.deepEqual(상태(stateDir).active, []);

  let 함께 = 0, 최대 = 0;
  const 일 = (i) => 차례.ego실행감싸기({ ...o, pollMs: 10, tag: `w${i}` }, async () => {
    함께++; 최대 = Math.max(최대, 함께);
    await new Promise((r) => setTimeout(r, 40));
    함께--;
    return i;
  });
  assert.deepEqual(await Promise.all([0, 1, 2, 3].map(일)), [0, 1, 2, 3]);
  assert.equal(최대, 2);
  assert.deepEqual(상태(stateDir).active, []);
});

test('LoRA 학습 중이면 동시 1 — SYNK_LORA_ACTIVE=1, 그리고 살아 있는 pid의 training 메타 · 이미 하나 쥔 뒤 LoRA가 켜져도 새 입장은 막힌다(A7)', async (t) => {
  const stateDir = 임시(t);
  const a = await 차례.ego슬롯잡기({ stateDir, env: { SYNK_LORA_ACTIVE: '1' }, tag: 'a' });
  assert.ok(a.acquired);
  const b = await 차례.ego슬롯잡기({ stateDir, env: { SYNK_LORA_ACTIVE: '1' }, ...빠름, log() {}, tag: 'b' });
  assert.ok(b.timedOut, 'LoRA 중 둘째는 못 들어간다');
  a.release();

  const 메타 = path.join(stateDir, 'gpu_train.meta.json');
  const 쓰기 = (j) => fs.writeFileSync(메타, typeof j === 'string' ? j : JSON.stringify(j));
  const 살아 = (pid) => pid === 4242;
  쓰기({ pid: 4242, jobName: 'm07', state: 'training', startedAt: new Date().toISOString() });
  assert.equal(차례.로라활성인가({ env: {}, metaPath: 메타, pidAlive: 살아 }), true);
  assert.equal(차례.상한({ env: {}, metaPath: 메타, pidAlive: 살아 }), 1);
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ACTIVE: '0' }, metaPath: 메타, pidAlive: 살아 }), false, '수동 0이 앞선다');
  assert.equal(차례.로라활성인가({ env: { SYNK_LOAD_GUARD: 'off' }, metaPath: 메타, pidAlive: 살아 }), false);
  assert.equal(차례.상한({ env: { SYNK_EGO_MAX_SLOTS: '3' }, metaPath: 메타, pidAlive: 살아 }), 3, 'SYNK_EGO_MAX_SLOTS가 가장 앞선다');
  쓰기({ pid: 4243, state: 'training' });
  assert.equal(차례.로라활성인가({ env: {}, metaPath: 메타, pidAlive: 살아 }), false, '죽은 pid');
  쓰기({ pid: 4242, state: 'waiting' });
  assert.equal(차례.로라활성인가({ env: {}, metaPath: 메타, pidAlive: 살아 }), false, '대기 중은 학습 아님');
  for (const 깨짐 of ['{', '[]', 'null', JSON.stringify({ pid: '4242', state: 'training' }), JSON.stringify({ pid: -1, state: 'training' })]) {
    쓰기(깨짐);
    assert.equal(차례.로라활성인가({ env: {}, metaPath: 메타, pidAlive: 살아 }), false, 깨짐);
  }
  assert.equal(차례.로라활성인가({ env: {}, metaPath: path.join(stateDir, '없음.json'), pidAlive: 살아 }), false);
  if (process.platform !== 'win32') assert.equal(차례.로라활성인가({ env: {} }), false, '비Windows 기본 경로는 false');

  // A7: 평시에 하나를 쥔 뒤 LoRA 학습이 시작되면 상한이 1로 줄어 둘째가 못 들어간다
  쓰기({ pid: 4242, state: 'waiting' });
  const 공통 = { stateDir, env: {}, metaPath: 메타, pidAlive: (pid) => pid === process.pid || 살아(pid), log() {} };
  const 첫 = await 차례.ego슬롯잡기({ ...공통, tag: '첫' });
  assert.ok(첫.acquired);
  쓰기({ pid: 4242, state: 'training' });
  const 둘 = await 차례.ego슬롯잡기({ ...공통, ...빠름, tag: '둘' });
  assert.ok(둘.timedOut);
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['첫']);
  첫.release();
});

test('죽은 PID와 6시간 넘은 항목은 입장 때 치운다', async (t) => {
  const stateDir = 임시(t);
  const 옛 = new Date(Date.now() - 7 * 60 * 60_000).toISOString();
  fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify({ active: [
    { id: 'dead', pid: 999991, tag: '죽음', startedAt: new Date().toISOString() },
    { id: 'old', pid: process.pid, tag: '묵음', startedAt: 옛 },
  ] }));
  const pidAlive = (pid) => pid === process.pid;
  const a = await 차례.ego슬롯잡기({ stateDir, env: {}, pidAlive, ...빠름, tag: 'a' });
  const b = await 차례.ego슬롯잡기({ stateDir, env: {}, pidAlive, ...빠름, tag: 'b' });
  assert.ok(a.acquired && b.acquired);
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['a', 'b']);
  a.release(); b.release();
  fs.writeFileSync(path.join(stateDir, 'state.json'), '{깨짐');
  const c = await 차례.ego슬롯잡기({ stateDir, env: {}, tag: 'c' });
  assert.ok(c.acquired, '깨진 상태 파일은 빈 판으로 다시 쓴다');
  c.release();
});

test('다른 프로세스가 쥔 자리도 세고, 그 프로세스가 죽으면 회수한다(실제 OS 잠금 · 실제 pid)', async (t) => {
  const stateDir = 임시(t);
  const 아이 = spawn(process.execPath, ['-e', `
    const 차례 = require(${JSON.stringify(require.resolve('../tools/lib/ego차례.js'))});
    차례.ego슬롯잡기({ stateDir: ${JSON.stringify(stateDir)}, env: { SYNK_EGO_MAX_SLOTS: '1' }, tag: '아이' }).then((h) => { console.log(h.acquired ? '쥠' : '못쥠'); setInterval(() => {}, 1000); });
  `], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => { try { 아이.kill('SIGKILL'); } catch { /* 끝남 */ } });
  await new Promise((r, j) => { 아이.stdout.on('data', (d) => (String(d).includes('쥠') ? r() : j(Error(String(d))))); 아이.once('exit', () => j(Error('아이가 먼저 끝남'))); });
  const env = { SYNK_EGO_MAX_SLOTS: '1' };
  const 막힘 = await 차례.ego슬롯잡기({ stateDir, env, ...빠름, log() {}, tag: '부모' });
  assert.ok(막힘.timedOut, '아이가 쥔 자리를 센다');
  const 끝 = new Promise((r) => 아이.once('exit', r));
  아이.kill('SIGKILL');
  await 끝;
  const 들어감 = await 차례.ego슬롯잡기({ stateDir, env, maxWaitMs: 2000, pollMs: 20, tag: '부모' });
  assert.ok(들어감.acquired, '죽은 아이의 자리를 회수한다');
  assert.deepEqual(상태(stateDir).active.map((x) => x.pid), [process.pid]);
  들어감.release();
});

test('재진입은 교착 없이 바로 통과한다 — 감싸기 안의 중첩 · SYNK_EGO_SLOT_HELD를 받은 자식', async (t) => {
  const stateDir = 임시(t);
  const env = { SYNK_EGO_MAX_SLOTS: '1' };
  const 결과 = await 차례.ego실행감싸기({ stateDir, env, maxWaitMs: 60_000, tag: '밖' }, async (밖) => {
    assert.ok(밖.acquired && !밖.reentrant);
    assert.equal(밖.env.SYNK_EGO_SLOT_HELD, 밖.id, '자식에게 넘길 환경에 재진입 표시');
    const 시작 = Date.now();
    const 안 = await 차례.ego실행감싸기({ stateDir, env, maxWaitMs: 60_000, tag: '안' }, async (h) => {
      assert.ok(h.acquired && h.reentrant);
      const 더안 = await 차례.ego슬롯잡기({ stateDir, env, maxWaitMs: 60_000, tag: '더안' });
      assert.ok(더안.reentrant);
      return '안쪽';
    });
    assert.ok(Date.now() - 시작 < 2000, '기다리지 않는다');
    assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['밖'], '중첩은 자리를 더 쓰지 않는다');
    return 안;
  });
  assert.equal(결과, '안쪽');
  assert.deepEqual(상태(stateDir).active, []);
  // 자식의 토큰은 살아 있는 자리와 맞아야 재진입이다(GA12) — 이미 돌려놓은 '1234-x'는 일반 입장이다
  const 자식 = await 차례.ego슬롯잡기({ stateDir, env: { ...env, SYNK_EGO_SLOT_HELD: '1234-x' }, tag: '자식' });
  assert.ok(자식.acquired && !자식.reentrant);
  자식.release();
  // fn이 던져도 자리를 돌려놓는다
  await assert.rejects(차례.ego실행감싸기({ stateDir, env, tag: '던짐' }, async () => { throw Error('펑'); }), /펑/);
  assert.deepEqual(상태(stateDir).active, []);
});

test('Fail-Open — 대기 상한을 넘기면 던지지 않고 경고 한 줄 뒤 진행 · 상태 파일 오류도 진행', async (t) => {
  const stateDir = 임시(t);
  const env = { SYNK_EGO_MAX_SLOTS: '1' };
  const a = await 차례.ego슬롯잡기({ stateDir, env, tag: 'a' });
  const 글 = [];
  let 돌았나 = false;
  const r = await 차례.ego실행감싸기({ stateDir, env, maxWaitMs: 150, pollMs: 20, log: (m) => 글.push(m), tag: 'b' }, async (h) => { 돌았나 = true; return h; });
  assert.ok(돌았나, '예약 회차를 날리지 않고 실행한다');
  assert.equal(r.acquired, false);
  assert.equal(r.timedOut, true);
  assert.ok(글.includes('[ego차례] 대기 상한 초과 — 예약 유실 방지를 위해 진행'), 글.join('\n'));
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['a'], '진행한 쪽은 자리를 적지 않는다');
  a.release();

  const 파일자리 = path.join(stateDir, '파일');
  fs.writeFileSync(파일자리, 'x');
  const 오류글 = [];
  const e = await 차례.ego슬롯잡기({ stateDir: path.join(파일자리, '안'), env: {}, log: (m) => 오류글.push(m) });
  assert.equal(e.acquired, false);
  assert.equal(e.failOpen, true);
  assert.match(오류글[0], /^\[ego차례\] .*예약 유실 방지를 위해 진행$/);
  e.release();
});

test('SYNK_LOAD_GUARD=off · SYNK_EGO_QUEUE=off면 다 찬 자리도 바로 우회한다', async (t) => {
  const stateDir = 임시(t);
  const a = await 차례.ego슬롯잡기({ stateDir, env: { SYNK_EGO_MAX_SLOTS: '1' }, tag: 'a' });
  for (const env of [{ SYNK_LOAD_GUARD: 'off' }, { SYNK_LOAD_GUARD: '0' }, { SYNK_LOAD_GUARD: '끔' }, { SYNK_EGO_QUEUE: 'off' }, { SYNK_EGO_QUEUE: 'false' }]) {
    const h = await 차례.ego슬롯잡기({ stateDir, env: { SYNK_EGO_MAX_SLOTS: '1', ...env }, maxWaitMs: 60_000, tag: 'x' });
    assert.ok(h.acquired && h.bypassed, JSON.stringify(env));
  }
  assert.equal(차례.가드꺼짐({ SYNK_LOAD_GUARD: 'OFF' }), true);
  assert.equal(차례.가드꺼짐({ SYNK_LOAD_GUARD: 'on' }), false);
  assert.equal(차례.가드꺼짐({}), false);
  assert.equal(차례.차례꺼짐({ SYNK_EGO_QUEUE: 'off' }), true);
  assert.equal(차례.가드꺼짐({ SYNK_EGO_QUEUE: 'off' }), false, 'ego 스위치는 가드 전체를 끄지 않는다');
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['a']);
  a.release();
});

test('시험 맥락(NODE_TEST_CONTEXT)에서 stateDir을 안 주면 실제 %LOCALAPPDATA% 상태를 건드리지 않고 지난다', async (t) => {
  const 가짜로컬 = 임시(t);
  const h = await 차례.ego슬롯잡기({ env: { NODE_TEST_CONTEXT: 'child-v8', LOCALAPPDATA: 가짜로컬, SYNK_EGO_MAX_SLOTS: '1' }, maxWaitMs: 60_000 });
  assert.ok(h.acquired && h.bypassed);
  assert.deepEqual(fs.readdirSync(가짜로컬), []);
  assert.equal(차례.기본상태폴더({ LOCALAPPDATA: 'C:\\Users\\x\\AppData\\Local' }), path.join('C:\\Users\\x\\AppData\\Local', 'synk', 'ego-slots'));
  // 이 시험 프로세스 자체도 시험 맥락 — 기본 env로 불러도 실제 상태 파일을 만들지 않는다
  assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test 아래에서 돈다');
  const 기본 = await 차례.ego슬롯잡기({});
  assert.ok(기본.bypassed);
});

test('호출처 — 아르곤웹 · 카본조사 · 틱톡소통이 ego실행감싸기를 지난다(시험 실행기 · 시험 맥락은 우회)', () => {
  const 웹 = fs.readFileSync(path.join(__dirname, '..', 'tools', '아르곤웹.js'), 'utf8');
  assert.match(웹, /ego실행감싸기\(\{ tag: 'argonweb' \}/);
  assert.match(웹, /if \(설정\.에고 !== 기본에고 \|\| process\.env\.NODE_TEST_CONTEXT\) return 페이지한번\(/);
  const 카 = fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '카본조사.js'), 'utf8');
  assert.match(카, /function ego돌리기\([^)]*\) \{\r?\n {2}return require\('\.\.\/lib\/ego차례\.js'\)\.ego실행감싸기\(\{ tag: 'carbon-research' \}/);
  const 틱톡 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'sns댓글소통', '틱톡소통.js'), 'utf8');
  assert.match(틱톡, /ego실행감싸기\(\{ tag: 'tiktok-comment'/);
  const 맹검 = path.join(__dirname, '..', 'tools', '미학맹검.js');
  if (fs.existsSync(맹검)) assert.doesNotMatch(fs.readFileSync(맹검, 'utf8'), /ego차례/, '미학맹검은 아르곤웹을 부르므로 따로 잡지 않는다');
});

test('GA8 · CA2 — SYNK_LORA_ROOT의 메타를 먼저 보고, 메타로 확인되지 않으면 processCheck로 무락 run.py를 본다', (t) => {
  const 뿌리 = 임시(t);
  const 메타 = path.join(뿌리, '.gpu_train.meta.json');
  const 살아 = (pid) => pid === 4242;
  fs.writeFileSync(메타, JSON.stringify({ pid: 4242, state: 'training' }));
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ROOT: 뿌리 }, pidAlive: 살아, processCheck: () => false }), true, 'SYNK_LORA_ROOT 메타');
  assert.equal(차례.상한({ env: { SYNK_LORA_ROOT: 뿌리 }, pidAlive: 살아, processCheck: () => false }), 1);
  fs.writeFileSync(메타, JSON.stringify({ pid: 4242, state: 'waiting' }));
  const 불림 = [];
  const 무락 = (o) => { 불림.push(o.env); return true; };
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ROOT: 뿌리 }, pidAlive: 살아, processCheck: 무락 }), true, '메타가 학습이 아니어도 무락 run.py를 잡는다');
  assert.equal(불림[0].SYNK_LORA_ROOT, 뿌리);
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ROOT: 뿌리 }, pidAlive: 살아, processCheck: () => false }), false);
  const 없는뿌리 = path.join(뿌리, 'none');
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ROOT: 없는뿌리 }, processCheck: 무락 }), true, '메타가 없어도 보조 감지');
  assert.equal(차례.상한({ env: { SYNK_LORA_ROOT: 없는뿌리 }, processCheck: 무락 }), 1);
  assert.equal(차례.로라활성인가({ env: {}, metaPath: 메타, pidAlive: 살아, processCheck: 무락 }), false, 'metaPath를 주면 보조 감지를 하지 않는다');
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ACTIVE: '0' }, processCheck: 무락 }), false, '수동 0이 앞선다');
  assert.equal(차례.로라활성인가({ env: { SYNK_LOAD_GUARD: 'off' }, processCheck: 무락 }), false, '비상 원복');
  assert.equal(차례.로라활성인가({ env: { SYNK_LORA_ROOT: 없는뿌리 }, processCheck: () => { throw Error('펑'); } }), false, '보조 감지 오류는 fail-open');
});

test('GA11 · CA3 — release가 잠금 경합이면 풀림을 고정하지 않고 다시 시도하며, 끝내 못 지운 자리는 다음 임계 구간이 함께 비운다', async (t) => {
  const stateDir = 임시(t);
  const 글 = [];
  let 막기 = 0;
  const lockImpl = (폴더, 고치기) => { if (막기 > 0) { 막기--; return null; } return 차례.잠그고(폴더, 고치기); };
  const o = { stateDir, env: { SYNK_EGO_MAX_SLOTS: '2' }, lockImpl, log: (m) => 글.push(m) };
  // 두 번 경합 뒤 세 번째에 지운다
  const a = await 차례.ego슬롯잡기({ ...o, tag: 'a' });
  막기 = 2;
  a.release();
  assert.equal(막기, 0);
  assert.deepEqual(상태(stateDir).active, []);
  assert.equal(차례.미해제목록.has(a.id), false);
  assert.deepEqual(글, []);
  // 세 번 모두 경합 — 경고 한 줄 · 미해제목록 보관 · 풀림 미고정
  const b = await 차례.ego슬롯잡기({ ...o, tag: 'b' });
  막기 = 3;
  b.release();
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['b'], '아직 못 지웠다');
  assert.equal(차례.미해제목록.has(b.id), true);
  assert.equal(글.length, 1);
  assert.match(글[0], /^\[ego차례\] 자리를 못 돌려놓았다\(잠금 경합\) — 다음 임계 구간에서 함께 비운다$/);
  // 다음 입장의 임계 구간에서 상태 쓰기가 예외를 던지면 미해제목록이 비워지지 않고 유지된다(r2 GA10)
  const 쓰기실패 = (폴더, 고치기) => { 고치기({ active: [] }); throw Object.assign(Error('디스크 쓰기 실패'), { code: 'EIO' }); };
  const 실패입장 = await 차례.ego슬롯잡기({ ...o, lockImpl: 쓰기실패, tag: 'fail-write' });
  assert.ok(실패입장.failOpen);
  assert.equal(차례.미해제목록.has(b.id), true, '상태 쓰기 실패 시 미해제목록 유지(r2 GA10)');
  // 다음 정상 입장의 임계 구간이 b를 함께 지운다
  const c = await 차례.ego슬롯잡기({ ...o, tag: 'c' });
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['c']);
  assert.equal(차례.미해제목록.has(b.id), false);
  // 예외로 못 지운 자리는 다른 release의 임계 구간이 함께 지운다 · 풀림이 고정되지 않아 다시 부르면 지운다
  const d = await 차례.ego슬롯잡기({ ...o, tag: 'd' });
  let 던짐 = 0;
  const 던지는 = (폴더, 고치기) => { if (던짐 > 0) { 던짐--; throw Object.assign(Error('잠김'), { code: 'EBUSY' }); } return 차례.잠그고(폴더, 고치기); };
  const e = await 차례.ego슬롯잡기({ ...o, env: { SYNK_EGO_MAX_SLOTS: '3' }, lockImpl: 던지는, tag: 'e' });
  assert.ok(e.acquired);
  던짐 = 3;
  e.release();
  assert.equal(던짐, 0, '세 번 시도했다');
  assert.equal(차례.미해제목록.has(e.id), true);
  assert.match(글.at(-1), /EBUSY/);
  d.release();
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['c'], 'd의 release가 e도 함께 비운다');
  assert.equal(차례.미해제목록.has(e.id), false);
  e.release(); // 다시 불러도 남의 자리를 건드리지 않는다
  c.release();
  assert.deepEqual(상태(stateDir).active, []);
});

test('GA12 — 자식의 SYNK_EGO_SLOT_HELD는 살아 있는 자리와 맞을 때만 재진입, 만료 · 없는 토큰은 일반 대기로 간다', async (t) => {
  const stateDir = 임시(t);
  const env = { SYNK_EGO_MAX_SLOTS: '1' };
  const 부모 = await 차례.ego슬롯잡기({ stateDir, env, tag: '부모' });
  assert.ok(부모.acquired);
  const 자식 = await 차례.ego슬롯잡기({ stateDir, env: 부모.env, maxWaitMs: 60_000, tag: '자식' });
  assert.ok(자식.acquired && 자식.reentrant, '살아 있는 부모 자리의 토큰');
  assert.deepEqual(상태(stateDir).active.map((x) => x.tag), ['부모']);
  const 글 = [];
  const 없음 = await 차례.ego슬롯잡기({ stateDir, env: { ...env, SYNK_EGO_SLOT_HELD: 'nope' }, ...빠름, log: (m) => 글.push(m), tag: '없음' });
  assert.ok(없음.timedOut && !없음.reentrant, '없는 토큰은 줄을 선다');
  // 6시간 넘은 자리의 토큰은 만료 — 죽은 pid의 토큰도 마찬가지
  const 옛 = new Date(Date.now() - 7 * 60 * 60_000).toISOString();
  fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify({ active: [
    { id: 'old', pid: process.pid, tag: '묵음', startedAt: 옛 },
    { id: 'dead', pid: 999991, tag: '죽음', startedAt: new Date().toISOString() },
  ] }));
  const pidAlive = (pid) => pid === process.pid;
  for (const 토큰 of ['old', 'dead']) {
    const h = await 차례.ego슬롯잡기({ stateDir, env: { ...env, SYNK_EGO_SLOT_HELD: 토큰 }, pidAlive, ...빠름, tag: 토큰 });
    assert.ok(h.acquired && !h.reentrant, `${토큰}은 일반 입장(묵은 자리를 치우고 들어간다)`);
    assert.deepEqual(상태(stateDir).active.map((x) => x.tag), [토큰]);
    h.release();
    fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify({ active: [
      { id: 'old', pid: process.pid, tag: '묵음', startedAt: 옛 },
      { id: 'dead', pid: 999991, tag: '죽음', startedAt: new Date().toISOString() },
    ] }));
  }
  부모.release();
});

test('GA6 — 아르곤웹은 ego 자리를 기다린 뒤 보내기 중단(선택.그만)을 다시 보고 페이지를 돌리지 않는다', () => {
  const 웹 = fs.readFileSync(path.join(__dirname, '..', 'tools', '아르곤웹.js'), 'utf8');
  const 감싸기 = 웹.slice(웹.indexOf("ego실행감싸기({ tag: 'argonweb' }"));
  const 앞부분 = 감싸기.slice(0, 감싸기.indexOf('페이지한번('));
  assert.match(앞부분, /mode === '보내기' && typeof 선택\.그만 === 'function' && 선택\.그만\(\)/);
  assert.match(앞부분, /기록\.끝\(\{ code: null, 그만: true \}\);\s*return \{ code: null, 출력: '', 기록: 기록\.기록, 그만: true \};/);
});
