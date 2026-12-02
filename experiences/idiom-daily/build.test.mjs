import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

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
