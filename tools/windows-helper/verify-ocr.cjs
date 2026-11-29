'use strict';

// node tools/windows-helper/verify-ocr.cjs [media checkout]
// Uses the same 100 published covers for each implementation. Images stay local.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { execFileSync } = require('node:child_process');
const { ocrFolder, powershellOcr } = require('../lib/글자인식.js');
const { runWindowsHelper } = require('../lib/windows-helper.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const episodes = ['LAB_물고기_mn_20261102', 'LAB_미안죄송합니다_mn_20261029', 'LAB_지마_mn_20261031', 'LAB_화날때_mn_20261031'];
const options = { timeout: 600000, maxBuffer: 256 * 1024 * 1024 };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ocr-compare-'));

function benchmark(dir, count) {
  const times = { powershell: [], rust: [] };
  const readers = {
    powershell: () => powershellOcr(dir, 'ko', options),
    rust: () => ocrFolder(dir, options, { legacy: () => assert.fail('Rust timing entered the PowerShell fallback') }),
  };
  let reference;
  for (let i = 0; i < 4; i++) {
    // Alternate the first reader so both see a warm file cache.
    for (const name of i % 2 ? ['rust', 'powershell'] : ['powershell', 'rust']) {
      const start = performance.now();
      const result = readers[name]();
      times[name].push(Math.round(performance.now() - start));
      assert.equal(result.length, count);
      if (reference === undefined) reference = result;
      else assert.deepStrictEqual(result, reference, name + ' OCR differs');
    }
  }
  return times;
}

function verifyFiles(source) {
  const dir = path.join(tmp, '한글 이름과 공백');
  fs.mkdirSync(dir);
  const names = ['.PnG', 'a-1.PNG', 'a1.jpeg', 'A 2.JPG', '가.png', '힣.png', '一.png', 'hidden.png'];
  for (const name of names) fs.copyFileSync(source, path.join(dir, name));
  execFileSync('attrib.exe', ['+h', path.join(dir, 'hidden.png')], { windowsHide: true });
  fs.writeFileSync(path.join(dir, '무시.txt'), '');
  fs.mkdirSync(path.join(dir, 'folder.png'));
  const reference = powershellOcr(dir, 'ko', options);
  assert.equal(reference.length, names.length - 1);
  assert.deepStrictEqual(runWindowsHelper('ocr', { dir, lang: 'ko' }, options), reference);

  // Simulate the user's empty installation directory. Rust and Cargo are not needed.
  const fallback = execFileSync(process.execPath, ['-e',
    "process.stdout.write(JSON.stringify(require(process.argv[1]).ocrFolder(process.argv[2])))",
    require.resolve('../lib/글자인식.js'), dir], {
    encoding: 'utf8', windowsHide: true, ...options,
    env: { ...process.env, LOCALAPPDATA: tmp },
  });
  assert.deepStrictEqual(JSON.parse(fallback), reference);
  fs.writeFileSync(path.join(dir, '깨진.png'), 'invalid PNG');
  assert.throws(() => runWindowsHelper('ocr', { dir, lang: 'ko' }, options));
  let legacyError;
  try { powershellOcr(dir, 'ko', options); } catch (error) { legacyError = error; }
  assert.ok(legacyError);
  assert.throws(() => ocrFolder(dir), { message: legacyError.message });
}

try {
  const many = path.join(tmp, '100');
  const one = path.join(tmp, '1');
  fs.mkdirSync(many);
  fs.mkdirSync(one);
  for (const [index, episode] of episodes.entries()) {
    const variants = path.join(root, 'docs', '마케팅', episode, '게시', '판본');
    const languages = fs.readdirSync(variants).sort().filter(name => fs.existsSync(path.join(variants, name, 'cover.png'))).slice(0, 25);
    assert.equal(languages.length, 25, '게시 표지 25장이 필요한 편: ' + episode);
    for (const lang of languages) {
      fs.copyFileSync(path.join(variants, lang, 'cover.png'), path.join(many, (index + 1) + '-' + lang + '.png'));
    }
  }
  fs.copyFileSync(path.join(many, '1-MN.png'), path.join(one, '1-MN.png'));
  verifyFiles(path.join(one, '1-MN.png'));
  const single = benchmark(one, 1);
  const batch = benchmark(many, 100);
  console.log(JSON.stringify({ unit: 'ms', single, batch }, null, 2));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
