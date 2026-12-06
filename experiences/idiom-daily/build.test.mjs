import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

// 시험 자리에 data.json이 가리키는 소리를 빈 mp3 대신 1바이트 파일로 채운다(실제 소리는 --say가 싼다)
function fakeSay(work) {
  const dir = join(work, 'experiences/idiom-daily');
  const data = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));
  for (const it of data.items) for (const rel of Object.values(it.example.audio)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), 'x');
  }
  return data;
}
function setup(t) {
  const work = mkdtempSync(join(tmpdir(), 'idiom-daily-build-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  for (const input of ['tools/build-idiom-daily.js', 'docs/마케팅/LAB_퀴즈은행/은행.json']) {
    const target = join(work, input);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(root, input), target);
  }
  const run = (expected, ...args) => {
    const result = spawnSync(process.execPath, ['tools/build-idiom-daily.js', ...args], { cwd: work, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stdout + result.stderr);
    return result;
  };
  return { work, run };
}

test('빌드는 줄바꿈만 다른 파일을 보존하고 변경된 보기를 복구한다', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'idiom-daily-build-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));

  const script = 'tools/build-idiom-daily.js';
  for (const input of [script, 'docs/마케팅/LAB_퀴즈은행/은행.json']) {
    const target = join(work, input);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(root, input), target);
  }
  function run(expected, ...args) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: work, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stdout + result.stderr);
  }

  const output = join(work, 'experiences/idiom-daily/data.json');
  run(1, '--check');
  run(0);
  fakeSay(work);
  const original = readFileSync(output, 'utf8');
  const windows = original.replace(/\r?\n/g, '\r\n');
  writeFileSync(output, windows);
  utimesSync(output, 1_000_000_000, 1_000_000_000);
  const stamp = statSync(output).mtimeMs;
  run(0, '--check');
  run(0);
  assert.equal(statSync(output).mtimeMs, stamp);
  assert.equal(readFileSync(output, 'utf8'), windows);

  const changed = original.replace(/"wrong"\s*:\s*\[\s*"/, '$&!');
  assert.equal(JSON.parse(changed).items[0].wrong[0], '!' + JSON.parse(original).items[0].wrong[0]);
  writeFileSync(output, changed);
  run(1, '--check');
  assert.equal(readFileSync(output, 'utf8'), changed);
  run(0);
  assert.equal(readFileSync(output, 'utf8'), original);
  run(0, '--check');
});

test('소리 이름은 따라 말할 글과 굽기 설정에서 정해지고 --check는 빠진 소리와 옛 소리를 잡는다', (t) => {
  const { work, run } = setup(t);
  run(0);
  const dir = join(work, 'experiences/idiom-daily');
  const data = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));
  const build = createRequire(import.meta.url)('../../tools/build-idiom-daily.js');
  for (const it of data.items) {
    const normal = build.sayLine(it.example.say, 'normal').id, slow = build.sayLine(it.example.say, 'slow').id;
    assert.match(normal, /^[0-9a-f]{10}$/);
    assert.notEqual(normal, slow, it.idiom);
    assert.deepEqual(it.example.audio, { normal: `assets/say/${normal}.mp3`, slow: `assets/say/${slow}-slow.mp3` }, it.idiom);
  }
  // 소리가 하나도 없으면 막는다
  assert.match(run(1, '--check').stderr, /소리 없음/);
  fakeSay(work);
  run(0, '--check');
  // 하나가 빠지면 막는다
  const gone = join(dir, data.items[5].example.audio.slow);
  rmSync(gone);
  assert.match(run(1, '--check').stderr, /소리 없음/);
  writeFileSync(gone, 'x');
  run(0, '--check');
  // 따라 말할 글이 바뀌면 열쇠가 바뀌어 옛 소리가 남고 새 소리가 없다
  const bankFile = join(work, 'docs/마케팅/LAB_퀴즈은행/은행.json');
  const bank = JSON.parse(readFileSync(bankFile, 'utf8'));
  const q = bank['문제'].find((x) => x.id === data.items[0].id);
  q['예문']['따라말'] += '!';
  writeFileSync(bankFile, JSON.stringify(bank));
  run(1, '--check');
  run(0);
  const res = run(1, '--check');
  assert.match(res.stderr, /소리 없음/);
  assert.match(res.stderr, /옛 소리 또는 남는 파일/);
  // --say는 굽기 계획 둘(보통 tempo 0.9 · 천천히 tempo 0.8, 승인 seed 1003)을 쓴다
  run(0, '--say');
  const normal = JSON.parse(readFileSync(join(dir, 'qa/say/plan-normal.json'), 'utf8'));
  const slow = JSON.parse(readFileSync(join(dir, 'qa/say/plan-slow.json'), 'utf8'));
  assert.equal(normal.defaults.tempo, 0.9);
  assert.equal(slow.defaults.tempo, 0.8);
  assert.equal(normal.defaults.seed, 1003);
  assert.equal(normal.voice.name, '하나');
  assert.ok(!normal.versions && normal.take && slow.take);
  assert.ok(normal.lines.every((l) => l.speed === undefined));
  assert.equal(normal.lines.length, new Set(data.items.map((x) => x.example.say)).size);
});
