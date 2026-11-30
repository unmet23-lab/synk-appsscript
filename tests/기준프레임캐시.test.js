'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const 캐시 = require('../tools/lib/기준프레임캐시.js');

function 시험방(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-reference-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('파일 이름이 달라도 같은 바이트를 재사용하고 밀림·도구·내용이 바뀌거나 캐시가 잘리면 다시 읽는다', t => {
  const dir = 시험방(t);
  const video = path.join(dir, 'a.mp4'), copy = path.join(dir, 'b.mp4');
  const header = Buffer.from('000000106674797069736f6d', 'hex');
  const firstBytes = Buffer.concat([header, Buffer.from('판1')]);
  fs.writeFileSync(video, firstBytes);
  fs.copyFileSync(video, copy);
  const get = (file, filter = 'fps=2', tool = 'A') => {
    const r = 캐시.준비(file, filter, tool, 2, dir);
    캐시.닫기(r);
    return r;
  };
  const first = 캐시.준비(video, 'fps=2', 'A', 2, dir);
  const gray = Buffer.from([0, 1, 2, 3]), boxes = [[], [{ x0: 2, y0: 3, x1: 9, y1: 13, text: '시험' }]];
  try {
    assert(캐시.같은원본(first));
    fs.writeFileSync(video, Buffer.concat([header, Buffer.from('판2')]));
    assert.equal(캐시.같은원본(first), false);
  } finally { 캐시.닫기(first); }
  캐시.저장(first, gray, boxes, 2);
  assert.deepEqual(get(copy).기록, { key: first.key, gray, ocr: boxes });
  assert.equal(get(copy, 'fps=2:start_time=0').기록, undefined);
  assert.equal(get(copy, 'fps=2', 'B').기록, undefined);
  assert.equal(get(video).기록, undefined);
  assert.deepEqual(get(copy, 'fps=2', null), {});
  const playlist = path.join(dir, 'playlist.mp4');
  fs.writeFileSync(playlist, 'ffconcat version 1.0\nfile child.mp4\n');
  assert.deepEqual(get(playlist), {});
  fs.truncateSync(first.file, 8);
  assert.equal(get(copy).기록, undefined);
  캐시.저장(first, gray, [], 2);
  assert.equal(get(copy).기록, undefined);
  캐시.저장(first, gray, boxes, 2);
  assert.deepEqual(get(copy).기록.ocr, boxes);
});

test('동시에 같은 보관 칸에 쓴 두 기준의 회색 프레임과 OCR이 섞이지 않는다', async t => {
  const dir = 시험방(t), video = path.join(dir, 'clip.mp4');
  fs.writeFileSync(video, Buffer.from('000000106674797069736f6d', 'hex'));
  const get = filter => {
    const item = 캐시.준비(video, filter, '도구', 1, dir);
    캐시.닫기(item);
    return item;
  };
  const slots = new Map();
  let pair;
  for (let i = 0; i <= 64; i++) {
    const filter = String(i), item = get(filter);
    if (slots.has(item.file)) { pair = [slots.get(item.file), { filter, item }]; break; }
    slots.set(item.file, { filter, item });
  }
  assert(pair);
  const js = "const c = require(process.argv[1]), i = Number(process.argv[3]); c.저장(JSON.parse(process.argv[2]), Buffer.from([i]), [[i]], 1)";
  await Promise.all(pair.map(({ item }, i) => promisify(execFile)(process.execPath,
    ['-e', js, require.resolve('../tools/lib/기준프레임캐시.js'), JSON.stringify(item), String(i)], { windowsHide: true })));
  const hits = pair.map(({ filter }) => get(filter).기록);
  assert.equal(hits.filter(Boolean).length, 1);
  const i = hits.findIndex(Boolean);
  assert.deepEqual(hits[i].gray, Buffer.from([i]));
  assert.deepEqual(hits[i].ocr, [[i]]);
});

test('원본을 식별하거나 두 번째 입력을 여는 도중의 교체는 캐시 비활성으로 넘어가지 않는다', t => {
  const dir = 시험방(t), file = path.join(dir, 'ref.mp4');
  const bytes = Buffer.from('000000106674797069736f6d', 'hex');
  fs.writeFileSync(file, bytes);
  const read = fs.readSync;
  let swap = true;
  const reader = t.mock.method(fs, 'readSync', (...args) => {
    const n = read(...args);
    if (swap && n) { swap = false; fs.writeFileSync(file, Buffer.concat([bytes, Buffer.from('2')])); }
    return n;
  });
  assert.throws(() => 캐시.원본기록(file), { code: 'SYNK_REFERENCE_CHANGED' });
  reader.mock.restore();
  const 원본 = 캐시.원본기록(file), open = fs.openSync;
  let opens = 0;
  t.mock.method(fs, 'openSync', (p, ...args) => {
    if (p === file && ++opens === 2) fs.writeFileSync(file, bytes);
    return open(p, ...args);
  });
  assert.throws(() => 캐시.준비(file, 'fps=2', '시험', 1, dir, 원본), { code: 'SYNK_REFERENCE_CHANGED' });
  assert.equal(캐시.같은원본(원본), false);
});

test('한국어 OCR이 설치된 Windows의 실제 도구 지문으로 저장하고, 실행 중 소스 교체를 감지한다', t => {
  const model = path.join(process.env.SystemRoot || '', 'OCR', 'ko-kr', 'MsOcrRes.orp');
  if (process.platform !== 'win32' || !fs.existsSync(model) ||
      spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status !== 0) return t.skip('Windows 한국어 OCR·ffmpeg 없음');
  const key = 캐시.도구지문();
  assert.match(key, /^[a-f0-9]{64}$/);
  const dir = 시험방(t), video = path.join(dir, 'clip.mp4');
  fs.writeFileSync(video, Buffer.from('000000106674797069736f6d', 'hex'));
  const item = 캐시.준비(video, 'fps=2', key, 1, dir);
  try {
    assert(캐시.같은원본(item));
    캐시.저장(item, Buffer.from([7]), [[]], 1);
  } finally { 캐시.닫기(item); }
  assert.equal(캐시.준비(video, 'fps=2', key, 1, dir).기록.gray[0], 7);
  const checker = require.resolve('../tools/lib/글자검사.js'), read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (f, ...opts) => f === checker ? Buffer.from('새 판') : read(f, ...opts));
  assert.equal(캐시.도구지문(), null);
});

test('기준 OCR 실패·부분·중복은 다시 읽고, fd 입력을 받지 않는 ffmpeg도 경로로 검사한다', t => {
  const protocols = spawnSync('ffmpeg', ['-protocols'], { encoding: 'utf8', windowsHide: true });
  if (protocols.status !== 0) return t.skip('ffmpeg 없음');
  const fd지원 = /^\s+fd\s*$/m.test(protocols.stdout);
  const dir = 시험방(t), video = path.join(dir, 'clip.mp4');
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'color=black:s=64x64:r=6:d=1', '-c:v', 'mpeg4', video], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stderr);
  const ref = path.join(dir, 'reference.mp4');
  fs.copyFileSync(video, ref);
  const white = path.join(dir, 'white.mp4');
  const other = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'color=white:s=64x64:r=6:d=1', '-c:v', 'mpeg4', white], { encoding: 'utf8', windowsHide: true });
  assert.equal(other.status, 0, other.stderr);
  const 새판 = fs.readFileSync(white);
  t.mock.method(os, 'tmpdir', () => dir);
  let finger = '통합시험', fdFailures = 0, 덮어쓸횟수 = 0, 적중뒤교체 = false;
  const prepare = 캐시.준비;
  t.mock.method(캐시, '준비', (...args) => {
    const entry = prepare(...args);
    if (적중뒤교체 && entry.기록) { 적중뒤교체 = false; fs.writeFileSync(ref, 새판); }
    return entry;
  });
  t.mock.method(캐시, '도구지문', () => finger);
  t.mock.method(require('node:child_process'), 'spawnSync', (file, args, opts) => {
    if (finger === 'fd 실패' && args.includes('fd:')) { fdFailures++; return { status: 1, stderr: 'fd error' }; }
    const result = spawnSync(file, args, opts);
    if (덮어쓸횟수 > 0 && args.includes('rawvideo') && (args.includes('fd:') || args.includes(ref)) && result.status === 0) {
      fs.writeFileSync(ref, fs.readFileSync(ref).equals(새판) ? fs.readFileSync(video) : 새판);
      덮어쓸횟수--;
    }
    return result;
  });
  const ocr = require('../tools/lib/글자인식.js');
  let calls = 0;
  t.mock.method(ocr, 'ocrFolder', folder => {
    calls++;
    if (calls === 1) throw new Error('일시 실패');
    const names = fs.readdirSync(folder).filter(f => f.endsWith('.jpg')).sort();
    if (calls === 2) names.shift();
    if (calls === 3) names[1] = names[0];
    return names.map(name => ({ name, width: 64, height: 64, lines: [] }));
  });
  const modulePath = require.resolve('../tools/lib/글자검사.js');
  const previous = require.cache[modulePath];
  delete require.cache[modulePath];
  t.after(() => { if (previous) require.cache[modulePath] = previous; else delete require.cache[modulePath]; });
  const { 프레임검사 } = require(modulePath);
  const opts = { 영상: video, 기준: [ref], 언어p: { 글자인식: { 쓸만함: false } }, 밖: path.join(dir, 'out') };
  const failed = 프레임검사(opts);
  assert.equal(failed.OCR.기준, false);
  assert(failed.찾음.some(x => x.코드 === '글자인식실패'));
  const partial = 프레임검사(opts);
  assert.equal(partial.OCR.기준, true); // 예전 결과 형식은 그대로 돌려준다.
  const duplicate = 프레임검사(opts);
  assert.equal(duplicate.OCR.기준, true);
  const success = 프레임검사(opts);
  assert.equal(success.OCR.기준, true);
  assert.deepEqual(프레임검사(opts), success);
  assert.equal(calls, fd지원 ? 4 : 5);
  const afterSuccess = calls;
  finger = 'fd 실패';
  assert.deepEqual(프레임검사(opts), success);
  assert.deepEqual(프레임검사(opts), success);
  assert.equal(calls, afterSuccess + 2);
  assert.equal(fdFailures, 2);
  finger = '한 번 덮음';
  덮어쓸횟수 = 1;
  const 재시도 = 프레임검사(opts);
  assert.equal(calls, afterSuccess + 4, '바뀐 회차의 OCR을 버리고 새 판을 다시 읽는다');
  finger = '새 판 단독';
  assert.deepEqual(재시도, 프레임검사(opts));
  finger = '두 번 덮음';
  덮어쓸횟수 = 2;
  assert.throws(() => 프레임검사(opts), { code: 'SYNK_REFERENCE_CHANGED' });
  finger = null;
  const disabledCalls = calls;
  덮어쓸횟수 = 1;
  const 비활성 = 프레임검사(opts);
  assert.equal(calls, disabledCalls + 2);
  assert.deepEqual(비활성, 프레임검사(opts));
  if (fd지원) {
    fs.writeFileSync(ref, fs.readFileSync(video));
    finger = '적중뒤교체';
    프레임검사(opts);
    const beforeHit = calls;
    적중뒤교체 = true;
    const hit = 프레임검사(opts);
    assert.equal(적중뒤교체, false);
    assert.equal(calls, beforeHit + 1, '이전 판의 캐시 적중을 버리고 새 판의 OCR을 읽는다');
    assert.deepEqual(hit, 프레임검사(opts));
  }
});

test('기준 파일 핸들 부족을 알리고 한 번만 다시 검사한다', async t => {
  if (spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status !== 0) return t.skip('ffmpeg 없음');
  const dir = 시험방(t), video = path.join(dir, 'video.mp4'), ref = path.join(dir, 'reference.mp4');
  const run = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x64:r=6:d=1', '-c:v', 'mpeg4', video], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stderr);
  fs.copyFileSync(video, ref);
  t.mock.method(os, 'tmpdir', () => dir);
  let 회차, 실패할끝대조, 끝대조, 양쪽부족, 원본변경, 운영체제코드;
  const 진단 = [];
  t.mock.method(process.stderr, 'write', chunk => { 진단.push(String(chunk)); return true; });
  const open = fs.openSync;
  t.mock.method(fs, 'openSync', (file, ...args) => {
    if (file === ref && (양쪽부족 || 끝대조)) {
      끝대조 = false;
      throw Object.assign(new Error(운영체제코드), { code: 운영체제코드 });
    }
    return open(file, ...args);
  });
  t.mock.method(require('../tools/lib/글자인식.js'), 'ocrFolder', folder => {
    회차++;
    if (회차 <= 실패할끝대조) 끝대조 = true;
    if (원본변경) fs.appendFileSync(ref, 'x');
    return fs.readdirSync(folder).filter(f => f.endsWith('.jpg')).map(name => ({ name, width: 64, height: 64, lines: [] }));
  });
  const modulePath = require.resolve('../tools/lib/글자검사.js'), previous = require.cache[modulePath];
  delete require.cache[modulePath];
  t.after(() => { if (previous) require.cache[modulePath] = previous; else delete require.cache[modulePath]; });
  const { 프레임검사 } = require(modulePath);
  const opts = { 영상: video, 기준: [ref], 언어p: { 글자인식: { 쓸만함: false } }, 밖: path.join(dir, 'out') };
  let 번호 = 0;
  t.mock.method(캐시, '도구지문', () => '핸들 시험 ' + 번호);
  function 검사(code, 부족횟수 = 0, { 양쪽 = false, 변경 = false } = {}) {
    번호++; // 각 사례의 첫 회차에서 실제 기준 OCR과 끝 대조가 일어나게 한다.
    회차 = 0;
    진단.length = 0;
    끝대조 = false;
    운영체제코드 = code;
    실패할끝대조 = 부족횟수;
    양쪽부족 = 양쪽;
    원본변경 = 변경;
    return 프레임검사(opts);
  }
  const 정상 = 검사();
  function 재시도진단확인(code) {
    const 줄 = 진단.join('').trim().split(/\r?\n/);
    assert.equal(줄.length, 1);
    assert(줄[0].includes(path.basename(ref)));
    assert(줄[0].includes(code));
    assert.match(줄[0], /파일\s*핸들/);
    assert.match(줄[0], /다시|재검사|재시도/);
    assert.equal(회차, 2);
  }
  for (const code of ['EMFILE', 'ENFILE']) {
    await t.test(code + ' 회복 뒤의 판정이 같다', () => {
      assert.deepEqual(검사(code, 1), 정상);
      재시도진단확인(code);
    });
    await t.test(code + ' 두 번이면 파일 핸들 오류로 마친다', () => {
      assert.throws(() => 검사(code, 2), { code: 'SYNK_REFERENCE_HANDLES', message: /파일\s*핸들/ });
      재시도진단확인(code);
    });
  }
  await t.test('처음과 끝 모두 해시를 읽을 수 없던 파일은 기존 경로 검사로 끝난다', () => {
    assert.deepEqual(검사('EMFILE', 0, { 양쪽: true }), 정상);
    assert.equal(회차, 1);
    assert.deepEqual(진단, []);
  });
  await t.test('실제 원본 변경과 핸들 부족이 겹쳐도 확인한 변경으로 처리한다', () => {
    assert.throws(() => 검사('EMFILE', 2, { 변경: true }), { code: 'SYNK_REFERENCE_CHANGED' });
    assert.equal(회차, 2);
    assert.deepEqual(진단, []);
  });
});

test('기준 파일의 처음·마지막 stat에서 핸들이 부족하면 운영체제 오류를 보존한다', t => {
  const file = path.join(시험방(t), 'ref.mp4');
  fs.writeFileSync(file, '원본');
  const 정상 = 캐시.원본기록(file), stat = fs.statSync;
  let 실패까지 = 0, 부족코드;
  t.mock.method(fs, 'statSync', (p, ...args) => {
    if (p === file && 실패까지 > 0 && --실패까지 === 0) {
      throw Object.assign(new Error(부족코드), { code: 부족코드 });
    }
    return stat(p, ...args);
  });
  function 핸들오류확인(오류) {
    assert.equal(오류?.code, 'SYNK_REFERENCE_HANDLES');
    assert(오류.message.includes(path.basename(file)));
    assert(오류.message.includes(부족코드));
  }
  for (const code of ['EMFILE', 'ENFILE']) {
    부족코드 = code;
    실패까지 = 1;
    const 첫상태를못읽음 = 캐시.원본기록(file);
    핸들오류확인(캐시.원본대조오류(첫상태를못읽음));
    실패까지 = 1;
    핸들오류확인(캐시.원본대조오류(정상));
    실패까지 = 2; // 끝 기록의 해시를 읽은 뒤 stat에서 던진 오류도 그대로 전해진다.
    핸들오류확인(캐시.원본대조오류(정상));
  }
  fs.appendFileSync(file, '바뀜');
  assert.equal(캐시.원본대조오류(정상).code, 'SYNK_REFERENCE_CHANGED');
  const 교체전 = 캐시.원본기록(file);
  fs.renameSync(file, file + '.old');
  fs.copyFileSync(file + '.old', file); // 내용이 같아도 새 파일이다.
  const 교체결과 = {};
  for (const code of ['EMFILE', 'ENFILE']) {
    부족코드 = code;
    실패까지 = 2;
    교체결과[code] = 캐시.원본대조오류(교체전)?.code;
  }
  assert.deepEqual(교체결과, { EMFILE: 'SYNK_REFERENCE_CHANGED', ENFILE: 'SYNK_REFERENCE_CHANGED' });
});

test('기준 상태값이 같아도 내용 지문이 다르면 마지막 stat의 핸들 부족보다 원본 변경이 우선한다', t => {
  const file = path.join(시험방(t), 'ref.mp4');
  fs.writeFileSync(file, Buffer.from([1, 2]));
  const 처음 = 캐시.원본기록(file), stat = fs.statSync, fstat = fs.fstatSync;
  const 처음상태 = stat(file, { bigint: true });
  fs.writeFileSync(file, Buffer.from([3, 4]));
  let 부족코드, 실패까지 = 0;
  // 같은 파일·길이를 유지한 실제 덮어쓰기다. 수정·변경 시각만 같게 보이게 한다.
  const 시각고정 = s => s.dev === 처음상태.dev && s.ino === 처음상태.ino
    ? Object.assign(s, { mtimeNs: 처음상태.mtimeNs, ctimeNs: 처음상태.ctimeNs }) : s;
  t.mock.method(fs, 'fstatSync', (...args) => 시각고정(fstat(...args)));
  t.mock.method(fs, 'statSync', (p, ...args) => {
    if (p !== file) return stat(p, ...args);
    if (실패까지 > 0 && --실패까지 === 0) throw Object.assign(new Error(부족코드), { code: 부족코드 });
    return 시각고정(stat(p, ...args));
  });
  const 끝 = 캐시.원본기록(file);
  assert.equal(처음.처음상태, 끝.처음상태);
  assert.match(처음.영상지문, /^[a-f0-9]{64}$/);
  assert.match(끝.영상지문, /^[a-f0-9]{64}$/);
  assert.notEqual(처음.영상지문, 끝.영상지문);
  for (const code of ['EMFILE', 'ENFILE']) {
    부족코드 = code;
    실패까지 = 2;
    assert.equal(캐시.원본대조오류(처음)?.code, 'SYNK_REFERENCE_CHANGED', code);
    assert.equal(실패까지, 0);
  }
});
