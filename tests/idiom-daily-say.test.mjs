// 하루 세 문제 관용구 「따라 말해 봐요」의 소리 묶음 · 공개 사본 · 재생 차례 시험
//   node --test tests/idiom-daily-say.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { 소리주소이름, 소리폴더읽기, 화면규칙 } from '../tools/사이트방문/공개사본.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const build = require('../tools/build-idiom-daily.js');

function temp(t, prefix) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const item = (say, idiom = say, c = build.SAY_CONFIG) => ({ idiom, example: { say, audio: build.sayAudio(say, c) } });
// 지금 소리 설정에서 한 칸만 바꾼 사본
const cfg = (over) => ({ ...build.SAY_CONFIG, ...over });

// ── 공개 사본: assets/say 폴더 ─────────────────────────────────────────
function sayFolder(t, audio, files) {
  const dir = temp(t, 'idiom-say-copy-');
  mkdirSync(join(dir, 'assets/say'), { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, 'assets/say', name), body);
  const 파일들 = new Map([['data.json', Buffer.from(JSON.stringify({ items: [{ example: { say: '가', audio } }] }))]]);
  return () => { 소리폴더읽기(dir, 'assets/say', 파일들); return 파일들; };
}

test('소리 주소는 폴더 바로 아래 mp3 이름과 글자 그대로 같아야 한다', () => {
  assert.equal(소리주소이름('assets/say/abc_1-x.mp3', 'assets/say'), 'abc_1-x.mp3');
  for (const bad of ['assets/say/sample.mp3/', 'assets/say/./sample.mp3', 'assets/say/../say/sample.mp3', 'assets/say//sample.mp3',
    'assets\\say\\sample.mp3', 'assets/say/sub/sample.mp3', 'assets/sample.mp3', '/assets/say/sample.mp3', 'assets/say/sample.wav',
    'assets/say/.mp3', 'assets/say/..mp3', 'assets/say/샘플.mp3', 'https://x/assets/say/a.mp3', 42, null]) {
    assert.equal(소리주소이름(bad, 'assets/say'), null, JSON.stringify(bad));
  }
});

test('공개 사본은 소리 폴더가 data.json과 정확히 맞을 때만 싣는다', (t) => {
  const ok = sayFolder(t, { normal: 'assets/say/a.mp3', slow: 'assets/say/a-slow.mp3' }, { 'a.mp3': 'x', 'a-slow.mp3': 'y' });
  assert.deepEqual([...ok().keys()].sort(), ['assets/say/a-slow.mp3', 'assets/say/a.mp3', 'data.json']);
  // 끝 슬래시 우회(GA3)
  assert.throws(sayFolder(t, { normal: 'assets/say/a.mp3/' }, { 'a.mp3': 'x' }), /바로 아래 mp3가 아닙니다/);
  assert.throws(sayFolder(t, { normal: 'assets/say/./a.mp3' }, { 'a.mp3': 'x' }), /바로 아래 mp3가 아닙니다/);
  // 폴더 밖 주소
  assert.throws(sayFolder(t, { normal: 'assets/a.mp3' }, { 'a.mp3': 'x' }), /바로 아래 mp3가 아닙니다/);
  assert.throws(sayFolder(t, { normal: 'assets/say/../a.mp3' }, { 'a.mp3': 'x' }), /바로 아래 mp3가 아닙니다/);
  // 빠진 파일 · 남는 파일 · 빈 파일 · mp3가 아닌 파일
  assert.throws(sayFolder(t, { normal: 'assets/say/a.mp3', slow: 'assets/say/a-slow.mp3' }, { 'a.mp3': 'x' }), /가리킨 소리 파일이 assets\/say에 없습니다: a-slow\.mp3/);
  assert.throws(sayFolder(t, { normal: 'assets/say/a.mp3' }, { 'a.mp3': 'x', 'old.mp3': 'x' }), /가리키지 않는 파일이 있습니다: old\.mp3/);
  assert.throws(sayFolder(t, { normal: 'assets/say/a.mp3' }, { 'a.mp3': '' }), /빈 소리 파일입니다/);
  assert.throws(sayFolder(t, { normal: 'assets/say/a.mp3' }, { 'a.mp3': 'x', 'note.txt': 'x' }), /mp3가 아닌 파일이 있습니다: note\.txt/);
});

// ── 소리 굽기와 묶기(tools/build-idiom-daily.js) ─────────────────────────
test('SAY_READ와 SAY_SEED에 은행 문장과 맞지 않는 열쇠가 남으면 문제로 잡는다', (t) => {
  const items = [item('하나 둘'), item('셋 넷')];
  const k = build.sayKey('하나 둘');
  assert.deepEqual(build.sayOrphans(items, cfg({ read: { [k]: '하나 뚤' }, seeds: { normal: { [k]: 7 }, slow: {} } })), []);
  const orphan = build.sayOrphans(items, cfg({ read: { deadbeef00: '옛 글' }, seeds: { normal: {}, slow: { cafebabe00: 5 }, fast: {} } }));
  assert.equal(orphan.length, 3);
  assert.match(orphan.join('\n'), /SAY_READ의 열쇠 deadbeef00/);
  assert.match(orphan.join('\n'), /SAY_SEED\.slow의 열쇠 cafebabe00/);
  assert.match(orphan.join('\n'), /모르는 판 fast/);
  // sayProblems도 같은 걸림을 낸다(소리 파일이 다 맞아도)
  const base = temp(t, 'idiom-say-problems-');
  const dir = join(base, 'assets/say');
  mkdirSync(dir, { recursive: true });
  for (const it of items) for (const rel of Object.values(it.example.audio)) writeFileSync(join(base, rel), 'x');
  assert.deepEqual(build.sayProblems(items, { dir, base, cfg: cfg({ read: {} }) }), []);
  assert.match(build.sayProblems(items, { dir, base, cfg: cfg({ read: { deadbeef00: '옛 글' } }) }).join('\n'), /SAY_READ의 열쇠 deadbeef00/);
  // 지금 저장소의 표는 은행과 맞는다
  const data = JSON.parse(readFileSync(join(root, 'experiences/idiom-daily/data.json'), 'utf8'));
  assert.deepEqual(build.sayOrphans(data.items), []);
});

test('읽을 글이나 seed가 바뀌면 굽기 줄 id가 바뀌어 옛 wav를 묶지 않는다', (t) => {
  const items = [item('수박 겉 핥기였어요')];
  const k = build.sayKey('수박 겉 핥기였어요');
  const none = { normal: {}, slow: {} };
  const plain = build.sayLines(items, 'normal', cfg({ read: {}, seeds: none }))[0];
  const read = build.sayLines(items, 'normal', cfg({ read: { [k]: '수박 겉 할끼였어요' }, seeds: none }))[0];
  const seeded = build.sayLines(items, 'normal', cfg({ read: { [k]: '수박 겉 할끼였어요' }, seeds: { normal: { [k]: 2001 }, slow: {} } }))[0];
  assert.match(plain.id, /^[0-9a-f]{10}$/);
  assert.equal(read.text, '수박 겉 할끼였어요');
  assert.equal(seeded.seed, 2001);
  assert.equal(new Set([plain.id, read.id, seeded.id]).size, 3);
  // 다른 판의 seed는 이 판의 id를 바꾸지 않는다
  assert.equal(build.sayLines(items, 'normal', cfg({ read: {}, seeds: { normal: {}, slow: { [k]: 9 } } }))[0].id, plain.id);
  // 싼 mp3 이름은 굽기 줄 id와 같다
  const now = build.sayLine('수박 겉 핥기였어요', 'normal').id, nowSlow = build.sayLine('수박 겉 핥기였어요', 'slow').id;
  assert.deepEqual(items[0].example.audio, { normal: `assets/say/${now}.mp3`, slow: `assets/say/${nowSlow}-slow.mp3` });
  // 옛 <열쇠>.wav나 설정이 바뀌기 전의 wav만 있으면 아직 굽지 않은 줄로 센다
  const out = temp(t, 'idiom-say-wav-');
  const plans = { normal: { out, lines: [seeded] } };
  writeFileSync(join(out, `${k}.wav`), 'old');
  writeFileSync(join(out, `${read.id}.wav`), 'old');
  assert.deepEqual(build.missingWavs(plans), [`normal/${seeded.id}`]);
  writeFileSync(join(out, `${seeded.id}.wav`), '');
  assert.deepEqual(build.missingWavs(plans), [`normal/${seeded.id}`], '빈 wav도 구운 것으로 치지 않는다');
  writeFileSync(join(out, `${seeded.id}.wav`), 'new');
  assert.deepEqual(build.missingWavs(plans), []);
});

// GA2: 소리 이름에 굽기 설정이 다 들어가야 옛 mp3가 새 설정의 소리인 척 통과하지 못한다
const SAY_CHANGES = {
  'SAY_READ': (c, k) => ({ ...c, read: { ...c.read, [k]: '수박 겉 할키였어요' } }),
  'SAY_SEED(보통)': (c, k) => ({ ...c, seeds: { normal: { [k]: 2001 }, slow: {} } }),
  'SAY_SEED(천천히)': (c, k) => ({ ...c, seeds: { normal: {}, slow: { [k]: 2001 } } }),
  '목소리': (c) => ({ ...c, voice: { id: 'tc_other', name: '다른 목소리' } }),
  '보통 tempo': (c) => ({ ...c, kinds: { ...c.kinds, normal: { ...c.kinds.normal, tempo: 1 } } }),
  '천천히 tempo': (c) => ({ ...c, kinds: { ...c.kinds, slow: { ...c.kinds.slow, tempo: 0.7 } } }),
  '기본 seed': (c) => ({ ...c, base: { ...c.base, seed: 1004 } }),
};

test('SAY_READ · SAY_SEED · 목소리 · tempo · 기본 seed 중 하나만 바꿔도 소리 이름이 바뀌고 옛 mp3를 거절한다(GA2)', (t) => {
  const say = '수박 겉 핥기였어요';
  const k = build.sayKey(say);
  // 이 문장 하나만 있는 은행이라 표의 다른 열쇠는 뺀다(지금 저장소의 읽기 「할끼」는 그대로)
  const now0 = cfg({ read: { [k]: build.SAY_READ[k] } });
  assert.equal(now0.read[k], '수박 겉 할끼였어요');
  const old = item(say, say, now0);
  // 옛 설정으로 싼 mp3가 다 있는 폴더
  const base = temp(t, 'idiom-say-ga2-');
  const dir = join(base, 'assets/say');
  mkdirSync(dir, { recursive: true });
  for (const rel of Object.values(old.example.audio)) writeFileSync(join(base, rel), 'old-bytes');
  assert.deepEqual(build.sayProblems([old], { dir, base, cfg: now0 }), [], '지금 설정에서는 통과한다');
  const 파일들 = () => new Map([['data.json', Buffer.from(JSON.stringify({ items: [old] }))]]);
  assert.doesNotThrow(() => 소리폴더읽기(base, 'assets/say', 파일들(), build.sayAudio));
  for (const [name, make] of Object.entries(SAY_CHANGES)) {
    const changed = make(now0, k);
    const now = build.sayAudio(say, changed);
    const kind = /천천히/.test(name) ? 'slow' : /보통/.test(name) ? 'normal' : null;
    if (kind) {
      assert.notEqual(now[kind], old.example.audio[kind], `${name}: 바꾼 판의 이름이 그대로다`);
      const other = kind === 'slow' ? 'normal' : 'slow';
      assert.equal(now[other], old.example.audio[other], `${name}: 다른 판까지 다시 구울 필요는 없다`);
    } else {
      assert.notEqual(now.normal, old.example.audio.normal, `${name}: 보통 이름이 그대로다`);
      assert.notEqual(now.slow, old.example.audio.slow, `${name}: 천천히 이름이 그대로다`);
    }
    // --check의 sayProblems: data.json을 안 고쳤으면 설정과 안 맞고, 고쳤으면 새 파일이 없고 옛 파일이 남는다
    assert.match(build.sayProblems([old], { dir, base, cfg: changed }).join('\n'), /지금 소리 설정과 맞지 않아요/, name);
    const rebuilt = item(say, say, changed);
    const p = build.sayProblems([rebuilt], { dir, base, cfg: changed }).join('\n');
    assert.match(p, /소리 없음/, name);
    assert.match(p, /옛 소리 또는 남는 파일/, name);
    // 굽기 계획도 새 id의 wav를 기다린다
    assert.equal(build.sayLines([rebuilt], kind || 'normal', changed)[0].id + (kind === 'slow' ? '-slow' : ''), now[kind || 'normal'].replace(/^assets\/say\//, '').replace(/\.mp3$/, ''));
    // 공개 사본: 옛 data.json이든 다시 지은 data.json이든 옛 mp3를 싣지 않는다
    const nowName = (s) => build.sayAudio(s, changed);
    assert.throws(() => 소리폴더읽기(base, 'assets/say', 파일들(), nowName), /지금 굽기 설정과 맞지 않습니다/, name);
    const rebuiltFiles = new Map([['data.json', Buffer.from(JSON.stringify({ items: [rebuilt] }))]]);
    assert.throws(() => 소리폴더읽기(base, 'assets/say', rebuiltFiles, nowName), /가리키지 않는 파일|소리 파일이 assets\/say에 없습니다/, name);
  }
});

test('공개 사본의 관용구 화면은 build-idiom-daily.js의 지금 소리 이름으로 대 본다(GA2)', () => {
  const 규칙 = 화면규칙.get('/korean/idioms/');
  assert.equal(규칙.소리이름, build.sayAudio);
  // 저장소의 data.json과 176개 mp3가 지금 설정과 정확히 맞는다
  const dir = join(root, 'experiences/idiom-daily');
  const 파일들 = new Map([['data.json', readFileSync(join(dir, 'data.json'))]]);
  소리폴더읽기(dir, 'assets/say', 파일들, 규칙.소리이름);
  assert.equal([...파일들.keys()].filter((n) => n.endsWith('.mp3')).length, 176);
});

test('--check와 --say는 은행과 맞지 않는 SAY_READ 열쇠에서 종료 코드 1을 낸다', (t) => {
  const work = temp(t, 'idiom-say-orphan-');
  for (const input of ['tools/build-idiom-daily.js', 'docs/마케팅/LAB_퀴즈은행/은행.json', 'experiences/idiom-daily/data.json']) {
    mkdirSync(dirname(join(work, input)), { recursive: true });
    copyFileSync(join(root, input), join(work, input));
  }
  const data = JSON.parse(readFileSync(join(work, 'experiences/idiom-daily/data.json'), 'utf8'));
  for (const it of data.items) for (const rel of Object.values(it.example.audio)) {
    mkdirSync(dirname(join(work, 'experiences/idiom-daily', rel)), { recursive: true });
    writeFileSync(join(work, 'experiences/idiom-daily', rel), 'x');
  }
  const run = (args) => spawnSync(process.execPath, ['tools/build-idiom-daily.js', ...args], { cwd: work, encoding: 'utf8' });
  assert.equal(run(['--check']).status, 0, '고치기 전에는 통과한다');
  const script = join(work, 'tools/build-idiom-daily.js');
  const src = readFileSync(script, 'utf8');
  const changed = src.replace("const SAY_READ = { ", "const SAY_READ = { '0000000000': '없는 문장', ");
  assert.notEqual(changed, src);
  writeFileSync(script, changed);
  const check = run(['--check']);
  assert.equal(check.status, 1, check.stdout + check.stderr);
  assert.match(check.stderr, /SAY_READ의 열쇠 0000000000/);
  const say = run(['--say']);
  assert.equal(say.status, 1, say.stdout + say.stderr);
  assert.match(say.stderr, /SAY_READ의 열쇠 0000000000/);
});

test('--check는 SAY_READ · SAY_SEED · 목소리 · tempo · 기본 seed 중 하나만 바꿔도 옛 mp3를 종료 코드 1로 거절한다(GA2)', (t) => {
  const src0 = readFileSync(join(root, 'tools/build-idiom-daily.js'), 'utf8');
  const k = build.sayKey('수박 겉 핥기였어요');
  const edits = {
    'SAY_READ': ["'a1e8832049': '수박 겉 할끼였어요'", "'a1e8832049': '수박 겉 할키였어요'"],
    'SAY_SEED': ['const SAY_SEED = { normal: {}, slow: {} };', `const SAY_SEED = { normal: { '${k}': 2001 }, slow: {} };`],
    '목소리': ["id: 'tc_61659cc118732016a95fe7c6'", "id: 'tc_00000000000000000000000'"],
    'tempo': ["slow: { suffix: '-slow', tempo: 0.8 }", "slow: { suffix: '-slow', tempo: 0.75 }"],
    '기본 seed': ['seed: 1003, lufs', 'seed: 1004, lufs'],
  };
  for (const [name, [from, to]] of Object.entries(edits)) {
    assert.ok(src0.includes(from), `${name}: 바꿀 자리를 찾지 못했다`);
    const work = temp(t, 'idiom-say-cli-');
    for (const input of ['tools/build-idiom-daily.js', 'docs/마케팅/LAB_퀴즈은행/은행.json', 'experiences/idiom-daily/data.json']) {
      mkdirSync(dirname(join(work, input)), { recursive: true });
      copyFileSync(join(root, input), join(work, input));
    }
    mkdirSync(join(work, 'experiences/idiom-daily/assets/say'), { recursive: true });
    const data = JSON.parse(readFileSync(join(work, 'experiences/idiom-daily/data.json'), 'utf8'));
    for (const it of data.items) for (const rel of Object.values(it.example.audio)) writeFileSync(join(work, 'experiences/idiom-daily', rel), 'x');
    const run = (args) => spawnSync(process.execPath, ['tools/build-idiom-daily.js', ...args], { cwd: work, encoding: 'utf8' });
    if (name === 'SAY_READ') assert.equal(run(['--check']).status, 0, '고치기 전에는 통과한다');
    writeFileSync(join(work, 'tools/build-idiom-daily.js'), src0.replace(from, to));
    // data.json을 다시 짓지 않았으면 data.json이 은행과 다르다
    const stale = run(['--check']);
    assert.equal(stale.status, 1, `${name}: ${stale.stdout}${stale.stderr}`);
    // 다시 지어도 새 이름의 소리가 없고 옛 mp3는 남는 파일로 잡힌다
    assert.equal(run([]).status, 0);
    const check = run(['--check']);
    assert.equal(check.status, 1, `${name}: ${check.stdout}${check.stderr}`);
    assert.match(check.stderr, /소리 파일이 data\.json과 맞지 않아요/, name);
    assert.match(check.stderr, /소리 없음/, name);
  }
});

// ── 재생 차례(experiences/idiom-daily/app.js의 playList) ─────────────────
const appSource = readFileSync(join(root, 'experiences/idiom-daily/app.js'), 'utf8');
function loadPlayer() {
  const from = appSource.indexOf('// ── 듣기와 내 목소리');
  const to = appSource.indexOf('function recType()');
  assert.ok(from > 0 && to > from, 'app.js의 듣기 묶음을 찾지 못했다');
  const played = [];
  const plan = new Map(); // src → 'ok' | 오류 이름
  plan.calls = []; // play()가 불린 src 차례
  class FakeAudio {
    constructor() { this.src = ''; this.paused = true; }
    pause() { this.paused = true; if (this.onpause) this.onpause(); }
    play() {
      plan.calls.push(this.src);
      const how = plan.get(this.src) || 'ok';
      if (how !== 'ok') return Promise.reject(Object.assign(new Error(how), { name: how }));
      this.paused = false;
      played.push(this.src);
      return Promise.resolve();
    }
  }
  const ctx = vm.createContext({ Audio: FakeAudio, window: {}, navigator: {}, URL, setTimeout, clearTimeout });
  const api = vm.runInContext(`${appSource.slice(from, to)}\n;({ playList, stopPlay, player })`, ctx);
  return { ...api, played, plan };
}
const tick = () => new Promise((ok) => setTimeout(ok, 5));

test('미디어 단추로 잠깐 멈춰도 다음 소리(내 녹음)로 넘어가지 않는다(GA2)', async () => {
  const { playList, player, played } = loadPlayer();
  const run = playList(['native.mp3', 'blob:mine']);
  await tick();
  assert.deepEqual(played, ['native.mp3']);
  player.pause(); // 잠금 화면 · 이어폰 단추
  await tick();
  assert.deepEqual(played, ['native.mp3'], '멈춤을 끝으로 보고 내 녹음을 틀었다');
  player.onended();
  await tick();
  assert.deepEqual(played, ['native.mp3', 'blob:mine']);
  player.onended();
  assert.equal(await run, 'ok');
});

test('다른 단추나 다음 문제(stopPlay)는 기다리던 이어 듣기를 곧바로 끝낸다', async () => {
  const { playList, stopPlay, played } = loadPlayer();
  const run = playList(['native.mp3', 'blob:mine']);
  await tick();
  stopPlay();
  assert.equal(await run, 'stopped');
  const next = playList(['slow.mp3']);
  await tick();
  assert.deepEqual(played, ['native.mp3', 'slow.mp3']);
  stopPlay();
  assert.equal(await next, 'stopped');
});

test('재생이 막히면 blocked, 불러오기 실패는 다음 소리로 잇고 error를 알린다(CA6)', async () => {
  const p1 = loadPlayer();
  p1.plan.set('native.mp3', 'NotAllowedError');
  assert.equal(await p1.playList(['native.mp3', 'blob:mine']), 'blocked');
  assert.deepEqual(p1.played, []);

  const p2 = loadPlayer();
  p2.plan.set('native.mp3', 'NotSupportedError');
  const run = p2.playList(['native.mp3', 'blob:mine']);
  await tick();
  assert.deepEqual(p2.played, ['blob:mine'], '원어민 소리가 실패해도 내 녹음은 나온다');
  p2.player.onended();
  assert.equal(await run, 'error');

  // 재생이 시작된 뒤 끊겨도(onerror) 영원히 기다리지 않는다
  const p3 = loadPlayer();
  const run3 = p3.playList(['native.mp3', 'blob:mine']);
  await tick();
  p3.player.onerror();
  await tick();
  assert.deepEqual(p3.played, ['native.mp3', 'blob:mine']);
  p3.player.onended();
  assert.equal(await run3, 'error');
});

test('첫 소리의 play()가 AbortError로 멈추면 내 녹음으로 넘어가지 않고 끝낸다(GA3)', async () => {
  const { playList, plan, played } = loadPlayer();
  plan.set('native.mp3', 'AbortError');
  // 내 녹음의 play()가 불리기만 해도 잡는다(재생 성공 여부와 상관없이)
  const run = playList(['native.mp3', 'blob:mine']);
  assert.equal(await run, 'stopped');
  await tick();
  assert.deepEqual(played, []);
  assert.ok(!plan.calls.includes('blob:mine'), '멈춘 뒤 내 녹음의 play()를 불렀다');
  assert.deepEqual(plan.calls, ['native.mp3']);
});

// 「따라 말해 봐요」 칸(sayBlock)을 가짜 DOM 위에서 돌린다
function loadSayBlock() {
  const from = appSource.indexOf('// ── 듣기와 내 목소리');
  const to = appSource.indexOf('let items = [];');
  assert.ok(from > 0 && to > from, 'app.js의 sayBlock 묶음을 찾지 못했다');
  const played = [];
  const plan = new Map();
  plan.calls = [];
  const removed = [];
  let loadCount = 0;
  class FakeAudio {
    constructor() { this.src = ''; }
    pause() {}
    removeAttribute(name) { removed.push(name); if (name === 'src') this.src = ''; }
    load() { loadCount += 1; }
    play() {
      plan.calls.push(this.src);
      const how = plan.get(this.src) || 'ok';
      if (how !== 'ok') return Promise.reject(Object.assign(new Error(how), { name: how }));
      played.push(this.src);
      return Promise.resolve();
    }
  }
  const fakeDoc = { activeElement: null };
  class Node {
    constructor(tag, attrs, kids) { this.tag = tag; this.attrs = attrs || {}; this.kids = []; this.isConnected = true; this.replaceChildren(...kids); }
    replaceChildren(...kids) { this.kids = kids.flat().filter((x) => x != null && x !== false); }
    after() {}
    focus() { fakeDoc.activeElement = this; }
    contains(el) { if (el === this) return true; for (const n of this.walk()) if (n === el) return true; return false; }
    get classes() { return String(this.attrs.class || '').split(/\s+/); }
    *walk() { for (const k of this.kids) if (k instanceof Node) { yield k; yield* k.walk(); } }
    querySelector(sel) { const want = sel.split('.').filter(Boolean); for (const n of this.walk()) if (want.every((c) => n.classes.includes(c))) return n; return null; }
    get text() { return this.kids.map((k) => (k instanceof Node ? k.text : String(k))).join(''); }
    button(label) { for (const n of this.walk()) if (n.tag === 'button' && n.text.includes(label)) return n; return null; }
  }
  const h = (tag, attrs, ...kids) => new Node(tag, attrs, kids);
  class FakeRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable({ data: { size: 1 } }); this.onstop(); }
    static isTypeSupported() { return true; }
  }
  const ctx = vm.createContext({
    Audio: FakeAudio, MediaRecorder: FakeRecorder, Blob: class {}, h, en: (text) => h('span', { class: 'en' }, text), icon: () => null,
    document: fakeDoc,
    window: { MediaRecorder: FakeRecorder },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } },
    URL: { createObjectURL: () => 'blob:mine', revokeObjectURL() {} }, setTimeout, clearTimeout,
  });
  const api = vm.runInContext(`${appSource.slice(from, to)}\n;({ sayBlock, resetSay, player })`, ctx);
  return { ...api, played, plan, fakeDoc, removed, getLoadCount: () => loadCount };
}

test('막혔던 견주어 듣기에서 내 녹음을 못 불러와도 「다시 녹음」으로 돌아온다(GA1)', async () => {
  const { sayBlock, player, plan, played } = loadSayBlock();
  const [, , sayNote, slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3', slow: 'slow.mp3' } } });
  // 녹음하고 멈추면 곧바로 견주어 듣기를 트는데, 브라우저가 막는다
  plan.set('native.mp3', 'NotAllowedError');
  slot.button('내 목소리로 말해 보기').attrs.onclick();
  await tick();
  slot.button('멈추기').attrs.onclick();
  await tick();
  assert.ok(slot.querySelector('.rec-again.blocked'), '막힌 화면이 아니다');
  assert.equal(slot.button('다시 녹음'), null);
  // 「견주어 듣기」를 누르니 원어민 소리는 나오고 내 녹음은 불러오지 못한다
  plan.delete('native.mp3');
  plan.set('blob:mine', 'NotSupportedError');
  slot.button('견주어 듣기').attrs.onclick();
  await tick();
  assert.deepEqual(played, ['native.mp3']);
  player.onended();
  await tick();
  assert.equal(slot.querySelector('.rec-again.blocked'), null, '막힌 화면에 그대로 갇혔다');
  assert.ok(slot.button('다시 녹음'), '「다시 녹음」이 없다');
  assert.match(sayNote.text, /소리를 불러오지 못했어요/);
});

test('막혔던 견주어 듣기가 AbortError로 멈추면 내 녹음을 틀지 않고 화면도 그대로 둔다(GA3)', async () => {
  const { sayBlock, plan, played } = loadSayBlock();
  const [, , sayNote, slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3' } } });
  plan.set('native.mp3', 'NotAllowedError');
  slot.button('내 목소리로 말해 보기').attrs.onclick();
  await tick();
  slot.button('멈추기').attrs.onclick();
  await tick();
  plan.set('native.mp3', 'AbortError');
  plan.calls.length = 0;
  slot.button('견주어 듣기').attrs.onclick();
  await tick();
  assert.deepEqual(plan.calls, ['native.mp3'], '멈춘 뒤 내 녹음의 play()를 불렀다');
  assert.deepEqual(played, []);
  assert.equal(sayNote.text, '', '손님이 멈춘 것을 불러오기 실패로 알렸다');
  assert.ok(slot.button('견주어 듣기'), '다시 누를 단추가 사라졌다');
});

test('녹음 시작이 실패하면 멈추기 화면과 6초 타이머 전에 마이크를 닫는다(GA5)', () => {
  const from = appSource.indexOf('async function start()');
  const body = appSource.slice(from, appSource.indexOf('showIdle();\n  return', from));
  const begin = body.indexOf('try { recorder.start(); } catch {');
  assert.ok(begin > 0, 'recorder.start()가 try 안에 없다');
  const fallback = body.slice(begin, body.indexOf('return;', begin));
  assert.match(fallback, /stopStream\(stream\)/);
  assert.match(fallback, /녹음이 안 돼요/);
  assert.ok(begin < body.indexOf("'멈추기'"), '「멈추기」가 녹음 시작보다 먼저 그려진다');
  assert.ok(begin < body.indexOf('setTimeout(stop, REC_MAX)'), '6초 타이머가 녹음 시작보다 먼저 걸린다');
  assert.ok(!/onpause/.test(appSource), 'onpause를 클립 끝으로 쓰면 안 된다');
});

test('다음 문제(resetSay)로 넘어가면 내 녹음의 player.src 연결을 끊고 load()로 비운다(UI-GA1)', async () => {
  const { sayBlock, resetSay, player, removed, getLoadCount } = loadSayBlock();
  const [, , , slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3' } } });
  slot.button('내 목소리로 말해 보기').attrs.onclick();
  await tick();
  slot.button('멈추기').attrs.onclick();
  await tick();
  player.onended();
  await tick();
  assert.equal(player.src, 'blob:mine');
  resetSay();
  assert.equal(player.src, '');
  assert.deepEqual(removed, ['src']);
  assert.ok(getLoadCount() >= 1);
});

test('키보드로 녹음을 시작하면 「멈추기」 단추로 포커스가 이어지고, 멈춘 뒤에도 결과 단추로 이어진다(UI-GA2)', async () => {
  const { sayBlock, fakeDoc } = loadSayBlock();
  const [, , , slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3' } } });
  const recBtn = slot.button('내 목소리로 말해 보기');
  recBtn.focus();
  recBtn.attrs.onclick();
  await tick();
  const stopBtn = slot.button('멈추기');
  assert.equal(fakeDoc.activeElement, stopBtn, '녹음 시작 뒤 멈추기 단추로 포커스가 이어져야 한다');
  stopBtn.attrs.onclick();
  await tick();
  const againBtn = slot.button('둘 다 다시 듣기');
  assert.equal(fakeDoc.activeElement, againBtn, '멈춘 뒤 둘 다 다시 듣기 단추로 포커스가 이어져야 한다');
});

test('마이크 허락을 기다리는 동안 다른 단추로 포커스를 옮겼으면 멈추기로 뺏지 않는다(UI2-GA1)', async () => {
  const { sayBlock, fakeDoc } = loadSayBlock();
  const [, , , slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3' } } });
  const recBtn = slot.button('내 목소리로 말해 보기');
  recBtn.focus();
  recBtn.attrs.onclick();
  const outsideBtn = { tag: 'button', focus() { fakeDoc.activeElement = this; } };
  outsideBtn.focus();
  await tick();
  assert.equal(fakeDoc.activeElement, outsideBtn, '기다리는 동안 옮긴 포커스를 뺏으면 안 된다');
});

test('녹음 중에 「천천히」나 「듣기」를 누르면 녹음을 취소하고 마이크를 닫아 재생이 끊기지 않는다(UI3-GA1)', async () => {
  const { sayBlock, played } = loadSayBlock();
  const [, listen, , slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3', slow: 'slow.mp3' } } });
  slot.button('내 목소리로 말해 보기').attrs.onclick();
  await tick();
  assert.ok(slot.button('멈추기'), '녹음이 시작되어야 한다');
  listen.button('천천히').attrs.onclick();
  await tick();
  assert.equal(slot.button('멈추기'), null, '녹음이 취소되어 멈추기가 사라져야 한다');
  assert.ok(slot.button('내 목소리로 말해 보기'), '녹음 취소 후 원래 녹음 단추로 돌아와야 한다');
  assert.deepEqual(played, ['slow.mp3'], '천천히 음원이 이어 듣기에 덮이지 않고 재생되어야 한다');
});

test('멈추기 직후 onstop 전에 「듣기」를 눌러도 녹음 보관과 결과 단추가 유지된다(r4-GA1)', async () => {
  const from = appSource.indexOf('// ── 듣기와 내 목소리');
  const to = appSource.indexOf('let items = [];');
  const played = [];
  let pendingStop = null;
  class FakeAudio { constructor() { this.src = ''; } pause() {} removeAttribute(n) { if (n === 'src') this.src = ''; } load() {} play() { played.push(this.src); return Promise.resolve(); } }
  class Node {
    constructor(tag, attrs, kids) { this.tag = tag; this.attrs = attrs || {}; this.kids = []; this.isConnected = true; this.replaceChildren(...kids); }
    replaceChildren(...kids) { this.kids = kids.flat().filter((x) => x != null && x !== false); }
    after() {}
    get classes() { return String(this.attrs.class || '').split(/\s+/); }
    *walk() { for (const k of this.kids) if (k instanceof Node) { yield k; yield* k.walk(); } }
    querySelector(sel) { const want = sel.split('.').filter(Boolean); for (const n of this.walk()) if (want.every((c) => n.classes.includes(c))) return n; return null; }
    get text() { return this.kids.map((k) => (k instanceof Node ? k.text : String(k))).join(''); }
    button(label) { for (const n of this.walk()) if (n.tag === 'button' && n.text.includes(label)) return n; return null; }
  }
  class AsyncRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; pendingStop = () => { this.ondataavailable({ data: { size: 1 } }); if (this.onstop) this.onstop(); }; }
    static isTypeSupported() { return true; }
  }
  const h = (tag, attrs, ...kids) => new Node(tag, attrs, kids);
  const ctx = vm.createContext({
    Audio: FakeAudio, MediaRecorder: AsyncRecorder, Blob: class {}, h, en: (t) => h('span', { class: 'en' }, t), icon: () => null,
    window: { MediaRecorder: AsyncRecorder },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } },
    URL: { createObjectURL: () => 'blob:kept', revokeObjectURL() {} }, setTimeout, clearTimeout,
  });
  const { sayBlock } = vm.runInContext(`${appSource.slice(from, to)}\n;({ sayBlock })`, ctx);
  const [, listen, , slot] = sayBlock({ example: { say: '가', audio: { normal: 'native.mp3' } } });
  slot.button('내 목소리로 말해 보기').attrs.onclick();
  await tick();
  slot.button('멈추기').attrs.onclick();
  listen.button('듣기').attrs.onclick();
  await tick();
  assert.deepEqual(played, ['native.mp3']);
  pendingStop();
  await tick();
  assert.ok(slot.button('둘 다 다시 듣기'), 'onstop 완료 뒤 녹음 결과 단추가 유지되어야 한다');
  assert.deepEqual(played, ['native.mp3'], '자동 이어 듣기가 듣기를 덮지 않아야 한다');
});

test('화면 문구에 가운뎃점과 줄표를 쓰지 않는다', () => {
  for (const [, text] of appSource.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)) {
    assert.ok(!/[·—]/.test(text), text);
  }
});
