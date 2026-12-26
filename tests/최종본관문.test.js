'use strict';
// ⑳ 최종본 관문(tools/lib/최종본관문.js) — 최종본검사.py가 낸 걸림을 고칠 것 · 확인할 것으로 매기는지, 「최종본판단」 까닭이 고칠 것을 내리는지,
// 같은 영상이면 다시 재지 않는지, 관문 밖 편(LAB · 슬롯이 11-14 전)은 묻지 않는지, 새 항목 조용구간이 어디서나 확인할 것인지(11-15 흠 장부 3단계).
// 파이썬 도구는 가짜로 바꿔 끼운다(실제 잼은 tests/최종본검사.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { finalCutFindings, applies, FINAL_FROM } = require('../tools/lib/최종본관문.js');
const { FIX, LOOK } = require('../tools/lib/게시글규칙.js');

const 걸림 = [
  { 항목: '굳음', 초: 21.42, 끝초: 23.42, 글: '21.42~23.42초 컷의 사람이 굳어 있다' },
  { 항목: '같은판', 초: 5.5, 글: '5.5초 컷 경계가 앞 컷과 같은 그림이다' },
  { 항목: '되풀이', 초: 21.42, 앞초: 4.42, 글: '같은 그림의 컷이 3번 나온다' },
  { 항목: '끝소리', 초: 57.2, 글: '끝 2.5초가 방 소리뿐이다' },
];

// 이 PC 관측 캐시(말입력-*.json)는 시험마다 임시 폴더에 둔다 — 저장소 .tmp/최종본검사캐시에 하나도 남기지 않는다(GB7 · CB1).
// 자식 node 프로세스도 같은 폴더를 쓰도록 환경 변수로 넘긴다.
const REPO_CACHE = path.join(__dirname, '..', '.tmp', '최종본검사캐시');
const observationName = (file) => '말입력-' + require('node:crypto').createHash('sha256').update(JSON.stringify(path.resolve(file))).digest('hex') + '.json';

function fixture(t, prep) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '최종본관문-'));
  const previousCache = process.env.SYNK_최종본관문캐시;
  process.env.SYNK_최종본관문캐시 = path.join(dir, '관문캐시');
  t.after(() => {
    if (previousCache === undefined) delete process.env.SYNK_최종본관문캐시;
    else process.env.SYNK_최종본관문캐시 = previousCache;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(dir, '게시'));
  const video = path.join(dir, '게시', 'a_master.mp4');
  fs.writeFileSync(video, 'video');
  return { bundle: { dir, name: 'synkbrief_시험_20261113', repo: dir, prep: { 브랜드: 'synkbrief', 슬롯: FINAL_FROM, ...prep } }, video };
}

test('굳음 · 같은판은 고칠 것, 나머지는 확인할 것 — 「최종본판단」 까닭이 있으면 고칠 것이 확인할 것으로', (t) => {
  const { bundle, video } = fixture(t);
  let runs = 0;
  const run = () => { runs++; return { 걸림 }; };
  const out = finalCutFindings(bundle, [video], { run });
  assert.deepEqual(out.map((f) => [f.code, f.level]), [
    ['final-cut-굳음', FIX], ['final-cut-같은판', FIX], ['final-cut-되풀이', LOOK], ['final-cut-끝소리', LOOK]]);
  assert.match(out[1].message, /「최종본판단」 \{"같은판@5\.5": "까닭"\}/);
  // 같은 영상이면 기록(게시/최종본검사.json)에서 읽고 다시 재지 않는다
  finalCutFindings(bundle, [video], { run });
  assert.equal(runs, 1);
  // 까닭: 자리 하나(항목@초) · 항목 전체
  bundle.prep.최종본판단 = { '같은판@5.5': '말 박자에 맞춘 펀치인 — 진행자 편', 굳음: '숨 고르는 멈춤' };
  const eased = finalCutFindings(bundle, [video], { run });
  assert.deepEqual(eased.map((f) => f.level), [LOOK, LOOK, LOOK, LOOK]);
  assert.match(eased[1].message, /「최종본판단」: 말 박자에 맞춘 펀치인/);
  // 영상이 바뀌면 다시 잰다
  fs.appendFileSync(video, 'x');
  finalCutFindings(bundle, [video], { run });
  assert.equal(runs, 2);
});

test('새 관문 프로세스도 같은 입력은 Python 없이 읽고, 전사 후보나 VAD 환경이 달라지면 실제 지문을 확인한다', (t) => {
  const { bundle } = fixture(t);
  const out = path.join(bundle.dir, 'out');
  fs.mkdirSync(out);
  const video = path.join(out, 'clip.mp4');
  const model = path.join(bundle.dir, 'model.onnx');
  fs.writeFileSync(video, 'video');
  fs.writeFileSync(model, 'model');
  const previousSpeech = process.env.SYNK_말시각;
  t.after(() => {
    if (previousSpeech === undefined) delete process.env.SYNK_말시각;
    else process.env.SYNK_말시각 = previousSpeech;
  });
  let resultStamp;
  let changeModelDuringMeasurement = false;
  const calls = [];
  t.mock.method(require('node:child_process'), 'spawnSync', (_py, args) => {
    const mode = args.at(-1);
    calls.push(mode);
    const stdout = mode === '--말입력지문' ? resultStamp : JSON.stringify({ 걸림: [], 말입력지문: resultStamp });
    const stat = fs.statSync(model, { bigint: true });
    const observed = [[model, String(stat.size), String(stat.mtimeNs)]];
    if (changeModelDuringMeasurement && mode === '--json') fs.appendFileSync(model, '3');
    return { status: 0, stdout, stderr: 'SYNK_VAD_CACHE_INPUTS=' + JSON.stringify(observed) };
  });
  const run = (nextStamp, speech = '') => {
    process.env.SYNK_말시각 = speech;
    resultStamp = nextStamp;
    calls.length = 0;
    assert.deepEqual(finalCutFindings(bundle, [video]), []);
    return [...calls];
  };
  const measure = ['--json'];
  const check = ['--말입력지문'];
  const remeasure = [...check, ...measure];
  assert.deepEqual(run('a'), measure);
  const freshProcess = `
    const [entry, bundle, video] = process.argv.slice(1);
    let calls = 0;
    require('node:child_process').spawnSync = () => { calls++; throw Error('예상 밖 Python 호출'); };
    const findings = require(entry).finalCutFindings(JSON.parse(bundle), [video]);
    require('node:assert/strict').deepEqual([findings, calls], [[], 0]);
  `;
  execFileSync(process.execPath, ['-e', freshProcess, require.resolve('../tools/lib/최종본관문.js'), JSON.stringify(bundle), video]);
  assert.deepEqual(run('a'), []);
  let stamp = 'a';
  for (const candidate of [path.join(out, 'clip.words.json'), video + '.words.json',
    path.join(out, 'final-asr.json'), path.join(bundle.dir, 'final-asr.json')]) {
    fs.writeFileSync(candidate, '[]');
    assert.deepEqual(run(stamp), check, '사용하지 않는 후보의 추가는 정밀 지문만 확인한다');
    assert.deepEqual(run(stamp), []);
    fs.writeFileSync(candidate, '{}');
    fs.utimesSync(candidate, 1700000000, 1700000000);
    stamp += 'x';
    assert.deepEqual(run(stamp), remeasure, '크기가 같아도 수정 시각이 달라지면 지문을 대조한다');
    fs.unlinkSync(candidate);
    stamp += 'x';
    assert.deepEqual(run(stamp), remeasure, '후보를 지우면 남은 전사로 다시 판정한다');
  }
  fs.appendFileSync(model, '2');
  assert.deepEqual(run('new-model'), remeasure);
  fs.appendFileSync(video, '2');
  changeModelDuringMeasurement = true;
  assert.deepEqual(run('in-flight'), measure);
  changeModelDuringMeasurement = false;
  assert.deepEqual(run('in-flight'), check, '측정 중 모델이 바뀐 기록은 한 번 더 정밀 대조한다');
  assert.deepEqual(run('in-flight'), []);
  assert.deepEqual(run('off', '끔'), remeasure);
  assert.deepEqual(run('off', '끔'), []);
  fs.appendFileSync(video, '2');
  assert.deepEqual(run('off', '끔'), measure);
  assert.ok(!fs.readFileSync(path.join(bundle.dir, '게시', '최종본검사.json'), 'utf8').includes('model.onnx'));
  // 관측 캐시는 주입한 임시 폴더에만 있고 저장소 .tmp/최종본검사캐시에는 이 영상의 파일이 없다(GB7 · CB1)
  assert.ok(fs.existsSync(path.join(process.env.SYNK_최종본관문캐시, observationName(video))), '주입한 폴더에 관측 파일을 쓴다');
  assert.equal(fs.existsSync(path.join(REPO_CACHE, observationName(video))), false, '저장소 캐시 폴더에는 쓰지 않는다');
  // options.cacheDir가 환경 변수보다 앞선다
  const custom = path.join(bundle.dir, '옵션캐시');
  fs.appendFileSync(video, '3');
  resultStamp = 'option';
  process.env.SYNK_말시각 = '';
  assert.deepEqual(finalCutFindings(bundle, [video], { cacheDir: custom }), []);
  assert.ok(fs.existsSync(path.join(custom, observationName(video))));
});

test('측정 도중 영상이 바뀌면 바뀌기 전 빈 결과를 내지 않고 다시 재서 새 영상의 굳음을 잡는다(GB3)', (t) => {
  const { bundle, video } = fixture(t);
  const 굳음 = 걸림[0];
  let runs = 0;
  const run = () => {
    runs++;
    if (runs === 1) { fs.writeFileSync(video, 'new render with frozen person'); return { 걸림: [] }; }   // 옛 렌더를 잰 결과
    return { 걸림: [굳음] };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.equal(runs, 2, '입력이 바뀌면 한 번 더 잰다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]]);
  const saved = JSON.parse(fs.readFileSync(path.join(bundle.dir, '게시', '최종본검사.json'), 'utf8'));
  assert.deepEqual(Object.values(saved)[0].결과.걸림.map((h) => h.항목), ['굳음'], '새 영상으로 잰 결과만 기록한다');
  assert.equal(Object.values(saved)[0].바이트, fs.statSync(video).size);
});

test('다시 재는 동안에도 영상이나 전사가 계속 바뀌면 옛 결과로 통과시키지 않고 확인할 것 한 줄만 내며 기록하지 않는다(GB3)', (t) => {
  const { bundle, video } = fixture(t);
  const words = path.join(path.dirname(video), 'a_master.words.json');
  let runs = 0;
  const run = () => {
    runs++;
    if (runs === 1) fs.appendFileSync(video, 'x');                       // 영상이 바뀐다
    else fs.writeFileSync(words, JSON.stringify({ words: [runs] }));    // 다시 잴 때는 전사가 바뀐다
    return { 걸림: [] };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.equal(runs, 2, '최대 한 번만 다시 잰다');
  // 실사 재연(synkbrief)은 굳음 · 같은판이 고칠 것이라, 계속 바뀌는 입력으로 그 판정을 비켜 가지 못하게 고칠 것이다(Fable P1)
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-changed', FIX]]);
  assert.match(out[0].message, /측정 중 영상이나 전사 입력이 바뀌어 다시 확인이 필요하다/);
  assert.equal(fs.existsSync(path.join(bundle.dir, '게시', '최종본검사.json')), false, '바뀐 입력의 결과는 기록하지 않는다');
  // 입력이 멈추면 다음 검사가 정상으로 잰다
  const again = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [걸림[1]] }) });
  assert.deepEqual(again.map((f) => f.code), ['final-cut-같은판']);
});

test('측정이 끝난 뒤 기록을 읽고 쓰는 사이 영상이 새 렌더로 바뀌면 옛 빈 결과를 새 파일 상태로 기록하지 않고 이번 · 다음 호출 모두 새 렌더의 굳음을 잡는다(GA4)', (t) => {
  const { bundle, video } = fixture(t);
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  const 굳음 = 걸림[0];
  const realRead = fs.readFileSync;
  let armed = false;
  let swaps = 0;
  t.mock.method(fs, 'readFileSync', function (file, ...rest) {
    // remember가 기록 파일을 읽는 순간(마지막 입력 대조 뒤 · 쓰기 직전)에 새 렌더로 바꾼다
    if (armed && path.resolve(String(file)) === path.resolve(cacheFile)) {
      armed = false;
      swaps++;
      fs.writeFileSync(video, 'new render with frozen person');
    }
    return realRead.call(this, file, ...rest);
  });
  let runs = 0;
  const run = () => {
    runs++;
    const old = realRead(video, 'utf8') === 'video';
    if (old) { armed = true; return { 걸림: [] }; }   // 옛 렌더를 잰 빈 결과
    return { 걸림: [굳음] };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.equal(swaps, 1, '기록 직전에 한 번 바뀌었다');
  assert.equal(runs, 2, '옛 결과는 버리고 새 렌더를 다시 잰다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]]);
  const saved = JSON.parse(realRead(cacheFile, 'utf8'));
  const row = Object.values(saved)[0];
  assert.deepEqual(row.결과.걸림.map((h) => h.항목), ['굳음'], '빈 결과는 어떤 파일 상태로도 기록되지 않는다');
  assert.equal(row.바이트, fs.statSync(video).size);
  assert.equal(row.sha256, require('node:crypto').createHash('sha256').update(realRead(video)).digest('hex'));
  const next = finalCutFindings(bundle, [video], { run: () => { throw Error('기록이 맞으면 다시 재지 않는다'); } });
  assert.deepEqual(next.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]], '다음 호출도 새 렌더의 굳음');
});

test('기록 직전 바뀜이 다시 재는 동안에도 이어지면 빈 결과를 기록하지 않고 확인할 것만 내며 다음 호출이 새 렌더를 잰다(GA4)', (t) => {
  const { bundle, video } = fixture(t);
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  const realRead = fs.readFileSync;
  let armed = false;
  t.mock.method(fs, 'readFileSync', function (file, ...rest) {
    if (armed && path.resolve(String(file)) === path.resolve(cacheFile)) { armed = false; fs.appendFileSync(video, 'x'); }
    return realRead.call(this, file, ...rest);
  });
  let runs = 0;
  const out = finalCutFindings(bundle, [video], { run: () => { runs++; armed = true; return { 걸림: [] }; } });
  assert.equal(runs, 2);
  assert.deepEqual(out.map((f) => f.code), ['final-cut-changed']);
  assert.equal(fs.existsSync(cacheFile), false, '바뀐 영상에 옛 빈 결과를 묶어 두지 않는다');
  const again = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [걸림[0]] }) });
  assert.deepEqual(again.map((f) => f.code), ['final-cut-굳음']);
});

test('기록의 크기 · 수정 시각이 같아도 바이트가 다른 렌더면 옛 결과를 읽지 않고 다시 잰다(GA4)', (t) => {
  const { bundle, video } = fixture(t);
  assert.deepEqual(finalCutFindings(bundle, [video], { run: () => ({ 걸림: [] }) }), []);
  const { atime, mtime } = fs.statSync(video);
  fs.writeFileSync(video, 'VIDEO');   // 같은 크기
  fs.utimesSync(video, atime, mtime);
  const out = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [걸림[0]] }) });
  assert.deepEqual(out.map((f) => f.code), ['final-cut-굳음']);
});

test('입력이 두 번 연속 바뀐 final-cut-changed는 실사 재연에서 고칠 것, 원래 모두 확인할 것인 yuhobuilds 비실사 편은 확인할 것(Fable P1)', (t) => {
  const keepChanging = (video) => () => { fs.appendFileSync(video, 'x'); return { 걸림: [] }; };
  const live = fixture(t, { 사람편: true, 브랜드: 'yuhobuilds' });
  assert.deepEqual(finalCutFindings(live.bundle, [live.video], { run: keepChanging(live.video) }).map((f) => [f.code, f.level]), [['final-cut-changed', FIX]]);
  const soft = fixture(t, { 브랜드: 'yuhobuilds' });
  assert.deepEqual(finalCutFindings(soft.bundle, [soft.video], { run: keepChanging(soft.video) }).map((f) => [f.code, f.level]), [['final-cut-changed', LOOK]]);
});

test('remember가 쓰기 직전 렌더 교체를 「changed」로 돌려주면 구판 빈 결과를 내지 않고 다시 재며, 다시 잴 때도 바뀌면 고칠 것만 낸다(GA7)', (t) => {
  const { bundle, video } = fixture(t);
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  const realRead = fs.readFileSync;
  let swaps = 0;
  let armed = false;
  t.mock.method(fs, 'readFileSync', function (file, ...rest) {
    if (armed && path.resolve(String(file)) === path.resolve(cacheFile)) { armed = false; swaps++; fs.appendFileSync(video, 'R'); }
    return realRead.call(this, file, ...rest);
  });
  // 첫 측정: 기록 직전 교체 → 다시 잼. 둘째 측정: 새 렌더의 굳음 — 이것만 기록 · 판정
  let runs = 0;
  const out = finalCutFindings(bundle, [video], { run: () => { runs++; if (runs === 1) { armed = true; return { 걸림: [] }; } return { 걸림: [걸림[0]] }; } });
  assert.equal(swaps, 1);
  assert.equal(runs, 2, '구판 결과를 버리고 다시 쟀다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]]);
  assert.deepEqual(Object.values(JSON.parse(realRead(cacheFile, 'utf8')))[0].결과.걸림.map((h) => h.항목), ['굳음']);
});

test('기록을 못 쓰면(write-error) 판정은 버리지 않고 확인할 것 한 줄만 덧붙인다(GA7)', (t) => {
  const { bundle, video } = fixture(t);
  t.mock.method(fs, 'renameSync', () => { const e = new Error('EACCES: permission denied, rename C:\\Users\\Sample Person\\a.tmp'); e.code = 'EACCES'; throw e; });
  const out = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [걸림[0]] }) });
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-unsaved', LOOK], ['final-cut-굳음', FIX]]);
  assert.doesNotMatch(out[0].message, /Sample Person/);
  assert.deepEqual(fs.readdirSync(path.join(bundle.dir, '게시')).filter((n) => n.endsWith('.tmp')), [], '임시 파일을 남기지 않는다');
});

test('잘린 최종본검사.json은 .corrupt-*로 옆에 보존하고 조용히 덮어 처음 증거를 날리지 않으며, 새 기록은 온전한 JSON이다(Fable P1)', (t) => {
  const { bundle, video } = fixture(t);
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  const broken = '{\n  "게시/b_master.mp4": { "바이트": 5, "처음": { "잰때": "2026-11-20T00:00:00.000Z", "걸림항목": ["굳음"] }';
  fs.writeFileSync(cacheFile, broken);
  const out = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [] }) });
  assert.deepEqual(out, []);
  const backups = fs.readdirSync(path.join(bundle.dir, '게시')).filter((n) => n.startsWith('최종본검사.json.corrupt-'));
  assert.equal(backups.length, 1, '깨진 원본을 한 벌 남긴다');
  assert.equal(fs.readFileSync(path.join(bundle.dir, '게시', backups[0]), 'utf8'), broken, '바이트 그대로');
  const saved = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  assert.deepEqual(Object.keys(saved), ['게시/a_master.mp4']);
  assert.deepEqual(fs.readdirSync(path.join(bundle.dir, '게시')).filter((n) => n.endsWith('.tmp')), []);
});

test('크기 · 수정 시각이 같고 sha256만 다른 렌더는 옛 렌더의 「처음」을 물려받지 않는다 — sha256 없는 옛 줄은 크기 · 수정 시각으로 이어 받는다(GA1 · CA2)', (t) => {
  const { bundle, video } = fixture(t);
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  finalCutFindings(bundle, [video], { run: () => ({ 걸림: [걸림[0]] }) });
  const key = '게시/a_master.mp4';
  const { atime, mtime } = fs.statSync(video);
  // 옛 렌더 줄을 도구 판만 바뀐 것처럼 두고, 같은 크기 · 같은 수정 시각의 다른 렌더로 바꾼다
  const first = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  fs.writeFileSync(cacheFile, JSON.stringify({ [key]: { ...first[key], 도구: '옛도구' } }));
  fs.writeFileSync(video, 'VIDEO');
  fs.utimesSync(video, atime, mtime);
  finalCutFindings(bundle, [video], { run: () => ({ 걸림: [] }) });
  assert.equal(JSON.parse(fs.readFileSync(cacheFile, 'utf8'))[key].처음, undefined, '다른 렌더는 처음부터');
  // sha256이 없던 옛 줄은 크기 · 수정 시각이 같으면 같은 영상으로 본다(호환)
  const row = JSON.parse(fs.readFileSync(cacheFile, 'utf8'))[key];
  const { sha256: _gone, ...old } = { ...row, 도구: '옛도구', 결과: { 걸림: [{ 항목: '같은판' }] } };
  fs.writeFileSync(cacheFile, JSON.stringify({ [key]: old }));
  finalCutFindings(bundle, [video], { run: () => ({ 걸림: [] }) });
  assert.deepEqual(JSON.parse(fs.readFileSync(cacheFile, 'utf8'))[key].처음.걸림항목, ['같은판']);
});

test('전사 후보 상태(speechInputs)를 못 읽어도 실제 굳음 판정을 버리지 않고 기록만 건너뛴다(CA3)', (t) => {
  const { bundle, video } = fixture(t);
  const realStat = fs.statSync;
  t.mock.method(fs, 'statSync', function (file, ...rest) {
    if (String(file).endsWith('.words.json')) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
    return realStat.call(this, file, ...rest);
  });
  let runs = 0;
  const out = finalCutFindings(bundle, [video], { run: () => { runs++; return { 걸림: [걸림[0]], 말입력지문: 'same' }; } });
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]], '바뀐 것으로 오판해 final-cut-changed로 버리지 않는다');
  assert.equal(runs, 2, '말 입력 지문은 한 번 더 받아 대조했다');
  assert.equal(fs.existsSync(path.join(bundle.dir, '게시', '최종본검사.json')), false, '입력을 모르면 기록하지 않는다');
  // 영상이 실제로 바뀌면 그때는 다시 잰다
  let n = 0;
  const changed = finalCutFindings(bundle, [video], { run: () => { n++; if (n === 1) fs.appendFileSync(video, 'x'); return { 걸림: [] }; } });
  assert.equal(n, 2);
  assert.deepEqual(changed, []);
});

test('기록 임시 파일을 쓰다가 일부만 쓰고 ENOSPC가 나면 write-error로 판정은 그대로 쓰고 게시/에 .tmp를 하나도 남기지 않는다(GA5 · CA3)', (t) => {
  const { bundle, video } = fixture(t);
  const realWrite = fs.writeFileSync;
  let partial = 0;
  t.mock.method(fs, 'writeFileSync', function (file, data, ...rest) {
    if (String(file).endsWith('.tmp')) {
      partial++;
      realWrite.call(this, file, String(data).slice(0, 10), ...rest);   // 일부 바이트만 쓰고 디스크가 찬다
      throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    }
    return realWrite.call(this, file, data, ...rest);
  });
  const out = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [걸림[0]] }) });
  assert.equal(partial, 1, '잘린 임시 파일이 실제로 생겼다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-unsaved', LOOK], ['final-cut-굳음', FIX]]);
  assert.match(out[0].message, /ENOSPC/);
  assert.deepEqual(fs.readdirSync(path.join(bundle.dir, '게시')).filter((n) => n.endsWith('.tmp')), [], '잘린 .tmp를 남기지 않는다');
  assert.equal(fs.existsSync(path.join(bundle.dir, '게시', '최종본검사.json')), false);
});

test('기록 임시 파일을 쓰는 도중 영상이 굳음 있는 새 렌더로 바뀌면 remember가 changed를 돌려 다시 재고, 이번 · 다음 호출 모두 새 렌더의 굳음을 잡는다(GA7 · CA4)', (t) => {
  const { bundle, video } = fixture(t);
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  const realWrite = fs.writeFileSync;
  const realRead = fs.readFileSync;
  let armed = false;
  let swaps = 0;
  t.mock.method(fs, 'writeFileSync', function (file, ...rest) {
    // 기록 임시 파일 쓰기가 시작되는 순간 새 렌더로 바꾼다 — remember의 쓰기 직전 대조는 이미 지나갔다
    if (armed && String(file).endsWith('.tmp')) { armed = false; swaps++; realWrite.call(this, video, 'new render with frozen person'); }
    return realWrite.call(this, file, ...rest);
  });
  let runs = 0;
  const run = () => {
    runs++;
    if (realRead(video, 'utf8') === 'video') { armed = true; return { 걸림: [] }; }   // 옛 렌더를 잰 빈 결과
    return { 걸림: [걸림[0]] };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.equal(swaps, 1, '쓰는 도중 한 번 바뀌었다');
  assert.equal(runs, 2, '구판 빈 결과를 버리고 새 렌더를 다시 잰다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]]);
  const row = Object.values(JSON.parse(realRead(cacheFile, 'utf8')))[0];
  assert.deepEqual(row.결과.걸림.map((h) => h.항목), ['굳음'], '구판 빈 결과는 기록에 남지 않는다');
  assert.equal(row.처음, undefined, '구판 기록이 「처음」으로 이어지지 않는다');
  assert.equal(row.sha256, require('node:crypto').createHash('sha256').update(realRead(video)).digest('hex'));
  const next = finalCutFindings(bundle, [video], { run: () => { throw Error('기록이 맞으면 다시 재지 않는다'); } });
  assert.deepEqual(next.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]], '다음 호출도 새 렌더의 굳음');
});

test('기록 임시 파일을 쓰는 도중 영상이 굳음 있는 새 렌더로 바뀌고 ENOSPC가 나도 구판 빈 결과를 write-error로 내지 않고 다시 재 새 렌더의 굳음을 잡는다(GA4 · GA6)', (t) => {
  const { bundle, video } = fixture(t);
  const realWrite = fs.writeFileSync;
  const realRead = fs.readFileSync;
  let armed = false;
  let swaps = 0;
  t.mock.method(fs, 'writeFileSync', function (file, ...rest) {
    if (armed && String(file).endsWith('.tmp')) {
      armed = false;
      swaps++;
      realWrite.call(this, video, 'new render with frozen person');   // 쓰는 도중 새 렌더로 바뀌고
      throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });   // 쓰기도 실패한다
    }
    return realWrite.call(this, file, ...rest);
  });
  let runs = 0;
  const run = () => {
    runs++;
    if (realRead(video, 'utf8') === 'video') { armed = true; return { 걸림: [] }; }   // 옛 렌더를 잰 빈 결과
    return { 걸림: [걸림[0]] };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.equal(swaps, 1, '쓰는 도중 한 번 바뀌고 쓰기가 실패했다');
  assert.equal(runs, 2, '구판 빈 결과를 버리고 새 렌더를 다시 잰다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]], '구판 빈 결과(write-error 한 줄만)를 내지 않는다');
  const row = Object.values(JSON.parse(realRead(path.join(bundle.dir, '게시', '최종본검사.json'), 'utf8')))[0];
  assert.deepEqual(row.결과.걸림.map((h) => h.항목), ['굳음']);
  assert.deepEqual(fs.readdirSync(path.join(bundle.dir, '게시')).filter((n) => n.endsWith('.tmp')), []);
});

test('A가 쓰기 도중 전사만 바뀌어도 같은 OS 잠금 안에서 되돌린 뒤 잠금을 풀어, 대기하던 프로세스(C)가 A의 구판 경고를 「처음」으로 물려받지 않는다(GA1)', async (t) => {
  const { spawn } = require('node:child_process');
  const { bundle, video } = fixture(t);
  const 게시 = path.join(bundle.dir, '게시');
  const cacheFile = path.join(게시, '최종본검사.json');
  const lockDb = path.join(게시, '.최종본검사.json.lock.sqlite');
  const words = path.join(게시, 'a_master.words.json');
  const keyA = '게시/a_master.mp4';
  const marker = path.join(bundle.dir, 'c-busy');
  // C는 A가 잠금을 쥐고 있는 동안 실제로 SQLITE_BUSY를 확인한 뒤 기록을 시도한다 — 잠금을 풀기 전에 A가 구판 줄을 되돌렸으므로 C는 「처음」을 물려받지 않는다
  const childCode = `
    const [entry, bundle, video, lockDb, marker] = process.argv.slice(1);
    const fs = require('node:fs');
    const { DatabaseSync } = require('node:sqlite');
    const { finalCutFindings } = require(entry);
    let busy = false;
    try {
      const probe = new DatabaseSync(lockDb);
      try { probe.exec('PRAGMA busy_timeout = 0'); probe.exec('BEGIN EXCLUSIVE'); probe.exec('ROLLBACK'); }
      catch (e) { busy = e?.errcode === 5 || e?.errcode === 6 || /locked|busy/i.test(e?.message ?? ''); }
      finally { probe.close(); }
    } catch (e) { busy = /locked|busy/i.test(e?.message ?? ''); }
    fs.writeFileSync(marker, String(busy));
    process.stdout.write(JSON.stringify(finalCutFindings(JSON.parse(bundle), [video], { run: () => ({ 걸림: [] }) })));
  `;
  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const realWrite = fs.writeFileSync;
  const realRead = fs.readFileSync;
  let armed = false;
  let childDone = null;
  t.mock.method(fs, 'writeFileSync', function (file, ...rest) {
    if (armed && String(file).endsWith('.tmp')) {
      armed = false;
      // A가 OS 잠금을 쥐고 임시 파일을 쓰는 도중: 전사 파일이 바뀌고, 이미 재기를 시작한 C가 진입해 SQLITE_BUSY로 대기한다
      realWrite.call(this, words, JSON.stringify({ words: ['새 전사'] }));
      const child = spawn(process.execPath,
        ['-e', childCode, require.resolve('../tools/lib/최종본관문.js'), JSON.stringify(bundle), video, lockDb, marker],
        { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      childDone = new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout, stderr })));
      const until = Date.now() + 15000;
      while (!fs.existsSync(marker) && Date.now() < until) sleep(20);
      sleep(100);   // C가 재기를 마치고 A의 OS 잠금에 걸려 대기하는 동안 A는 쓰기 → 직후 대조 → 같은 잠금 안 되돌리기를 끝낸다
    }
    return realWrite.call(this, file, ...rest);
  });
  let runs = 0;
  const out = finalCutFindings(bundle, [video], { run: () => {
    runs++;
    if (runs === 1) { armed = true; return { 걸림: [{ 항목: '말넘김', 초: 1.0, 글: '구판 말넘김' }] }; }
    return { 걸림: [] };
  } });
  assert.ok(childDone, 'A가 잠금을 쥔 동안 C가 진입했다');
  const done = await childDone;
  assert.equal(done.code, 0, done.stderr);
  assert.equal(realRead(marker, 'utf8'), 'true', 'A가 되돌리기 전까지 OS 배타 잠금을 실제로 쥐고 있어 C가 SQLITE_BUSY를 받았다');
  assert.deepEqual(JSON.parse(done.stdout), []);
  assert.deepEqual(out, []);
  const saved = JSON.parse(realRead(cacheFile, 'utf8'));
  assert.deepEqual(saved[keyA].처음?.걸림항목 || [], [], 'A가 잠금 해제 전에 구판 「말넘김」을 되돌려 C와 재측정 기록에 최초 경고로 남지 않는다');
  assert.deepEqual(saved[keyA].결과.걸림, []);
  assert.deepEqual(fs.readdirSync(게시).filter((n) => /\.(lock|tmp)$/.test(n)), []);
});

test('OS 커널 잠금(SQLite BEGIN EXCLUSIVE)은 되돌리기 중 다른 프로세스를 실제로 SQLITE_BUSY로 직렬화하고, B의 기록과 「처음」을 보존하며, SIGKILL 뒤 곧바로 풀리고, 열 수 없는 잠금 경로는 즉시 실패한다(GA1 · GA3 · GA4 · GA5 · CA1)', async (t) => {
  const { spawn } = require('node:child_process');
  const { bundle, video } = fixture(t);
  const 게시 = path.join(bundle.dir, '게시');
  const cacheFile = path.join(게시, '최종본검사.json');
  const lockDb = path.join(게시, '.최종본검사.json.lock.sqlite');
  const videoB = path.join(게시, 'b_master.mp4');
  fs.writeFileSync(videoB, 'video B');
  const keyA = '게시/a_master.mp4';
  const keyB = '게시/b_master.mp4';
  // B를 먼저 굳음으로 기록하고 도구 판을 옛 판으로 바꿔 둔다 — A가 잠금을 푼 뒤 B가 기록할 때 「처음」이 붙는다
  finalCutFindings(bundle, [videoB], { run: () => ({ 걸림: [걸림[0]] }) });
  const seeded = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  fs.writeFileSync(cacheFile, JSON.stringify({ [keyB]: { ...seeded[keyB], 도구: '옛도구' } }));
  const marker = path.join(bundle.dir, 'child-busy');
  // B는 먼저 BEGIN EXCLUSIVE가 실제로 SQLITE_BUSY로 막히는지 확인한 뒤 기록한다 — 잠금이 듣지 않으면 marker가 false라 시험이 실패한다(GA3 · CA1)
  const childCode = `
    const [entry, bundle, video, marker, lockDb] = process.argv.slice(1);
    const fs = require('node:fs');
    const { DatabaseSync } = require('node:sqlite');
    const { finalCutFindings } = require(entry);
    let busy = false;
    try {
      const probe = new DatabaseSync(lockDb);
      try { probe.exec('PRAGMA busy_timeout = 0'); probe.exec('BEGIN EXCLUSIVE'); probe.exec('ROLLBACK'); }
      catch (e) { busy = e?.errcode === 5 || e?.errcode === 6 || /locked|busy/i.test(e?.message ?? ''); }
      finally { probe.close(); }
    } catch (e) { busy = /locked|busy/i.test(e?.message ?? ''); }
    fs.writeFileSync(marker, String(busy));
    process.stdout.write(JSON.stringify(finalCutFindings(JSON.parse(bundle), [video], { run: () => ({ 걸림: [] }) })));
  `;
  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const realRename = fs.renameSync;
  const realRead = fs.readFileSync;
  let phase = 'idle';
  let childDone = null;
  t.mock.method(fs, 'renameSync', function (from, to, ...rest) {
    const out = realRename.call(this, from, to, ...rest);
    if (phase === 'armed' && path.resolve(String(to)) === path.resolve(cacheFile)) {
      // A가 첫 쓰기를 마친 순간(잠금 보유 중) 렌더가 바뀌고 B가 진입한다 — A는 같은 잠금 안에서 되돌린 뒤 풀고, B는 그 뒤에 기록한다
      phase = 'done';
      fs.writeFileSync(video, 'new render with frozen person');
      const child = spawn(process.execPath,
        ['-e', childCode, require.resolve('../tools/lib/최종본관문.js'), JSON.stringify(bundle), videoB, marker, lockDb],
        { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      childDone = new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout, stderr })));
      const until = Date.now() + 15000;
      while (!fs.existsSync(marker) && Date.now() < until) sleep(20);
      sleep(100);   // B가 실제로 SQLITE_BUSY를 확인하고 대기에 들어간 뒤 A가 되돌리기를 마저 끝낸다
    }
    return out;
  });
  let runs = 0;
  const run = () => {
    runs++;
    if (realRead(video, 'utf8') === 'video') { phase = 'armed'; return { 걸림: [] }; }
    return { 걸림: [걸림[0]] };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.ok(childDone, '되돌리기 도중 다른 프로세스가 들어왔다');
  const done = await childDone;
  assert.equal(done.code, 0, done.stderr);
  assert.deepEqual(JSON.parse(done.stdout), [], 'B는 OS 잠금을 기다렸다 기록했다(ELOCK · write-error 없음)');
  assert.equal(realRead(marker, 'utf8'), 'true', 'B의 배타 잠금 시도가 실제로 SQLITE_BUSY로 막혔다(GA3 · CA1)');
  assert.equal(runs, 2);
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]]);
  const saved = JSON.parse(realRead(cacheFile, 'utf8'));
  assert.ok(saved[keyB], '되돌리기와 겹친 B 줄이 유실되지 않는다');
  assert.deepEqual(saved[keyB].결과.걸림, []);
  assert.deepEqual(saved[keyB].처음.걸림항목, ['굳음'], 'B의 「처음」 경고가 그대로 남는다');
  assert.deepEqual(saved[keyA].결과.걸림.map((h) => h.항목), ['굳음']);
  assert.equal(saved[keyA].처음, undefined);
  assert.equal(fs.statSync(lockDb).size, 0, 'ROLLBACK이라 잠금 파일은 0바이트를 유지한다');
  assert.deepEqual(fs.readdirSync(게시).filter((n) => /\.(lock|tmp)$/.test(n)), [], '정상 종료 뒤 .lock · .tmp가 남지 않는다');
  t.mock.restoreAll();

  // 기록 임시 파일 ENOSPC 뒤에도 OS 잠금은 풀리고 .tmp가 남지 않는다
  const tmpFail = fixture(t);
  const tmpDir = path.join(tmpFail.bundle.dir, '게시');
  const realWrite = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', function (file, data, ...rest) {
    if (String(file).endsWith('.tmp')) {
      realWrite.call(this, file, String(data).slice(0, 10), ...rest);
      throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    }
    return realWrite.call(this, file, data, ...rest);
  });
  const tmpOut = finalCutFindings(tmpFail.bundle, [tmpFail.video], { run: () => ({ 걸림: [걸림[0]] }) });
  assert.deepEqual(tmpOut.map((f) => f.code), ['final-cut-unsaved', 'final-cut-굳음']);
  assert.deepEqual(fs.readdirSync(tmpDir).filter((n) => /\.(lock|tmp)$/.test(n)), [], '임시 파일 ENOSPC 뒤 .lock · .tmp가 남지 않는다');
  t.mock.restoreAll();

  // 잠금을 쥔 프로세스가 SIGKILL로 비정상 종료하면 파일 삭제 없이도 OS가 잠금을 곧바로 풀어 다음 호출이 바로 기록한다(GA1 · GA5)
  const crash = fixture(t);
  const crashLock = path.join(crash.bundle.dir, '게시', '.최종본검사.json.lock.sqlite');
  fs.mkdirSync(path.dirname(crashLock), { recursive: true });
  const holder = spawn(process.execPath, ['-e', `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    db.exec('BEGIN EXCLUSIVE');
    db.exec('PRAGMA user_version = 0');
    process.stdout.write('LOCKED\\n');
    setInterval(() => {}, 10000);
  `, crashLock], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    holder.stdout.once('data', resolve);
    holder.once('error', reject);
  });
  holder.kill('SIGKILL');
  await new Promise((resolve) => holder.once('close', resolve));
  const crashStart = Date.now();
  assert.deepEqual(finalCutFindings(crash.bundle, [crash.video], { run: () => ({ 걸림: [] }) }), []);
  assert.ok(Date.now() - crashStart < 3000, 'SIGKILL 뒤 30초 대기 없이 OS가 잠금을 곧바로 푼다');
  assert.ok(JSON.parse(fs.readFileSync(path.join(crash.bundle.dir, '게시', '최종본검사.json'), 'utf8'))['게시/a_master.mp4']);

  // 열 수 없는 잠금 경로(디렉터리 충돌 — Linux root에서도 SQLite가 쓰기용으로 열 수 없다)는 무한 대기 없이 즉시 write-error로 반환한다(GA4)
  const badLock = fixture(t);
  const badLockDir = path.join(badLock.bundle.dir, '게시', '.최종본검사.json.lock.sqlite');
  fs.mkdirSync(badLockDir, { recursive: true });
  const badStart = Date.now();
  const badOut = finalCutFindings(badLock.bundle, [badLock.video], { run: () => ({ 걸림: [걸림[0]] }) });
  assert.ok(Date.now() - badStart < 2000, '잠금 오류에서 무한 대기하지 않는다');
  assert.deepEqual(badOut.map((f) => [f.code, f.level]), [['final-cut-unsaved', LOOK], ['final-cut-굳음', FIX]]);
});

test('측정 뒤 마지막 대조와 저장 사이에 전사 후보가 바뀌면 저장만 건너뛰고 구판 결과를 내지 않고 다시 잰다(GA7)', (t) => {
  const { bundle, video } = fixture(t);
  const words = path.join(path.dirname(video), 'a_master.words.json');
  const realOpen = fs.openSync;
  let armed = false;
  let swaps = 0;
  t.mock.method(fs, 'openSync', function (file, ...rest) {
    // 측정 뒤 inputFingerprint가 전사 상태를 읽은 다음 영상 바이트를 해시하려고 여는 순간 전사가 바뀐다 — 그 대조는 통과한다
    if (armed && path.resolve(String(file)) === path.resolve(video)) { armed = false; swaps++; fs.writeFileSync(words, JSON.stringify({ words: ['새 전사'] })); }
    return realOpen.call(this, file, ...rest);
  });
  let runs = 0;
  const out = finalCutFindings(bundle, [video], { run: () => {
    runs++;
    if (runs === 1) { armed = true; return { 걸림: [], 말입력지문: 'old-words' }; }   // 옛 전사로 잰 빈 결과
    return { 걸림: [걸림[0]], 말입력지문: 'new-words' };
  } });
  assert.equal(swaps, 1);
  assert.equal(runs, 2, '저장만 건너뛰지 않고 다시 잰다');
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]], '구판 빈 결과를 내지 않는다');
  const row = Object.values(JSON.parse(fs.readFileSync(path.join(bundle.dir, '게시', '최종본검사.json'), 'utf8')))[0];
  assert.equal(row.결과.말입력지문, 'new-words');
});

test('전사 상태를 못 읽고(EPERM) 말 측정이 꺼진 채 정밀 지문을 다시 받는 도중 영상이 새 렌더로 바뀌면 구판 빈 결과를 내지 않고 다시 재 새 굳음을 잡는다(GA2)', (t) => {
  const { bundle, video } = fixture(t);
  const realStat = fs.statSync;
  t.mock.method(fs, 'statSync', function (file, ...rest) {
    if (String(file).endsWith('.words.json')) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
    return realStat.call(this, file, ...rest);
  });
  let runs = 0;
  let stamps = 0;
  const run = (file, stampOnly) => {
    if (stampOnly) {
      stamps++;
      if (stamps === 1) fs.writeFileSync(video, 'new render with frozen person');   // 두 번째 run(file, true) 도중 바뀐다
      return { 말입력지문: 'off' };   // 말 측정이 꺼져 지문은 같다
    }
    runs++;
    return fs.readFileSync(video, 'utf8') === 'video' ? { 걸림: [], 말입력지문: 'off' } : { 걸림: [걸림[0]], 말입력지문: 'off' };
  };
  const out = finalCutFindings(bundle, [video], { run });
  assert.equal(runs, 2, '정밀 지문 도중 바뀐 영상을 잡아 다시 잰다');
  assert.equal(stamps, 2);
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-굳음', FIX]], '구판 빈 결과를 내지 않는다');
  assert.equal(fs.existsSync(path.join(bundle.dir, '게시', '최종본검사.json')), false, '전사 상태를 모르면 기록하지 않는다');
});

test('파이썬 실행 파일을 못 찾거나 도구가 stderr로 죽어도 final-cut-failed 글에 공백 든 사용자 폴더 경로를 남기지 않는다(GA8 · CA1 · Fable P1)', (t) => {
  const { bundle, video } = fixture(t);
  const previous = process.env.SYNK_PYTHON;
  t.after(() => { if (previous === undefined) delete process.env.SYNK_PYTHON; else process.env.SYNK_PYTHON = previous; });
  const folder = path.join(bundle.dir, 'Sample Person', '홍 길동');
  process.env.SYNK_PYTHON = path.join(folder, 'python.exe');
  const out = finalCutFindings(bundle, [video], { save: false });
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-failed', LOOK]]);
  assert.match(out[0].message, /ENOENT/);
  for (const secret of ['Sample Person', '홍 길동', bundle.dir, path.basename(bundle.dir)]) assert.ok(!out[0].message.includes(secret), `${secret} — ${out[0].message}`);
  assert.match(out[0].message, /<경로>\/python\.exe/);
  // stderr 끝줄 · 도구가 던진 글도 같은 가림을 거친다
  const { maskPaths } = require('../tools/lib/최종본관문.js');
  const cases = {
    'spawnSync C:\\Users\\홍 길동\\python.exe ENOENT': 'spawnSync <경로>/python.exe ENOENT',
    'Load model from C:\\Users\\Sample Person\\AppData\\Local\\silero_vad_v6.onnx failed': 'Load model from <경로>/silero_vad_v6.onnx failed',
    'FileNotFoundError: C:\\Users\\홍 길동\\a.onnx and /home/kim lee/b.onnx, \\\\pc\\share name\\c.onnx': 'FileNotFoundError: <경로>/a.onnx and <경로>/b.onnx, <경로>/c.onnx',
    'open "C:\\Users\\O\'Connor\\x y.onnx" failed': 'open "<경로>/x y.onnx" failed',
    'ffprobe 실패 · 1/8초 · https://example.com/a': 'ffprobe 실패 · 1/8초 · https://example.com/a',
  };
  for (const [text, want] of Object.entries(cases)) assert.equal(maskPaths(text), want, text);
  const thrown = finalCutFindings(bundle, [video], { save: false, run: () => { throw Error('Traceback: C:\\Users\\Sample Person\\tools\\x.py line 3'); } });
  assert.ok(!thrown[0].message.includes('Sample Person'), thrown[0].message);
});

test('yuhobuilds는 캡처 · 캐릭터를 일부러 멈추는 편이 많아 모두 확인할 것 — 「사람편」: true면 실사로 보고 고칠 것', (t) => {
  const { bundle, video } = fixture(t, { 브랜드: 'yuhobuilds' });
  const run = () => ({ 걸림 });
  assert.deepEqual(finalCutFindings(bundle, [video], { run, save: false }).map((f) => f.level), [LOOK, LOOK, LOOK, LOOK]);
  bundle.prep.사람편 = true;
  assert.deepEqual(finalCutFindings(bundle, [video], { run, save: false }).map((f) => f.level), [FIX, FIX, LOOK, LOOK]);
});

test('조용구간(가운데 10초 넘게 조용함, 흠 장부 3단계)은 어느 브랜드 · 「사람편」에서도 확인할 것 — 있던 항목의 등급은 그대로다', (t) => {
  const 조용 = { 항목: '조용구간', 초: 28, 끝초: 40.75, 값: { 길이초: 12.75, 평균dB: -25.5, 기준dB: -11.4 }, 글: '28~40.75초 12.75초 동안 소리가 작다' };
  const run = () => ({ 걸림: [...걸림, 조용] });
  const levels = (prep) => {
    const { bundle, video } = fixture(t, prep);
    return finalCutFindings(bundle, [video], { run, save: false }).map((f) => [f.code, f.level]);
  };
  // synkbrief(실사 재연) · 「사람편」: 있던 넷은 고칠 · 고칠 · 확인 · 확인 그대로, 조용구간만 확인할 것
  const want = (hard) => [['final-cut-굳음', hard], ['final-cut-같은판', hard], ['final-cut-되풀이', LOOK], ['final-cut-끝소리', LOOK], ['final-cut-조용구간', LOOK]];
  assert.deepEqual(levels({}), want(FIX));
  assert.deepEqual(levels({ 브랜드: 'shift', 사람편: true }), want(FIX));
  assert.deepEqual(levels({ 브랜드: 'yuhobuilds' }), want(LOOK));
  assert.deepEqual(levels({ 브랜드: 'yuhobuilds', 사람편: true }), want(FIX));
  // 「최종본판단」 까닭이 없어도 확인할 것이고, 고칠 법 안내가 붙는다
  const { bundle, video } = fixture(t);
  const f = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [조용] }), save: false });
  assert.deepEqual(f.map((x) => x.level), [LOOK]);
  assert.match(f[0].message, /말\(해설 · 대사\)이나 사건 소리/);
  assert.doesNotMatch(f[0].message, /「최종본판단」 \{/, '확인할 것 항목에는 「최종본판단」 안내를 붙이지 않는다');
});

test('화면멈춤(화면 전체가 2초 넘게 그대로, 11-16 흠 장부 「멈춘 화면」)도 어느 브랜드 · 「사람편」에서나 확인할 것이다', (t) => {
  const 멈춤 = { 항목: '화면멈춤', 초: 5.29, 끝초: 7.42, 값: { 길이초: 2.13, 문턱: 0.08 }, 글: '5.29~7.42초 2.13초 동안 화면 전체가 그대로다' };
  for (const prep of [{}, { 브랜드: 'yuhobuilds' }, { 브랜드: 'shift', 사람편: true }]) {
    const { bundle, video } = fixture(t, prep);
    const f = finalCutFindings(bundle, [video], { run: () => ({ 걸림: [...걸림, 멈춤] }), save: false });
    assert.deepEqual(f.slice(-1).map((x) => [x.code, x.level]), [['final-cut-화면멈춤', LOOK]], JSON.stringify(prep));
    assert.match(f[f.length - 1].message, /박마다 바뀌는 것/);
  }
});

test('「최종본」 영상과, 판이 쓰는 다른 렌더를 잰다 — 올리기판(같은 그림을 다시 누른 것) · 그림 파일은 재지 않는다', (t) => {
  const { bundle, video } = fixture(t, {});
  const upload = path.join(bundle.dir, '게시', 'a_upload.mp4');
  const tiktok = path.join(bundle.dir, '게시', 'a_tiktok_끝말.mp4');
  fs.writeFileSync(upload, 'small');
  fs.writeFileSync(tiktok, 'other render');
  fs.writeFileSync(path.join(bundle.dir, '게시', '표지.jpg'), 'jpg');
  bundle.prep.최종본 = ['게시/a_master.mp4', '게시/표지.jpg'];
  const seen = [];
  finalCutFindings(bundle, [video, upload, tiktok], { run: (f) => { seen.push(path.basename(f)); return { 걸림: [] }; }, save: false });
  assert.deepEqual(seen, ['a_master.mp4', 'a_tiktok_끝말.mp4']);
});

test('못 잰 항목은 확인할 것 줄로 보이고 기록하지 않아 다음에 다시 잰다 · 기록에는 이 PC 경로 없이 도구 판과 함께 · --저장안함은 기록하지 않는다', (t) => {
  const { bundle, video } = fixture(t);
  let runs = 0;
  const partial = () => { runs++; return { 파일: video, 걸림: [걸림[1]], 못잼: [{ 항목: '굳음', 오류: 'FileNotFoundError: 사람움직임.py' }] }; };
  const out = finalCutFindings(bundle, [video], { run: partial });
  assert.deepEqual(out.map((f) => [f.code, f.level]), [['final-cut-같은판', FIX], ['final-cut-unmeasured', LOOK]]);
  assert.match(out[1].message, /굳음을 못 쟀다.*실사 재연의 고칠 것 항목/);
  finalCutFindings(bundle, [video], { run: partial });
  assert.equal(runs, 2, '못 잰 결과는 기록하지 않는다');
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  assert.equal(fs.existsSync(cacheFile), false);
  finalCutFindings(bundle, [video], { run: () => ({ 파일: video, 걸림: [] }), save: false });
  assert.equal(fs.existsSync(cacheFile), false, '--저장안함');
  finalCutFindings(bundle, [video], { run: () => ({ 파일: video, 걸림: [] }) });
  const saved = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  const row = Object.values(saved)[0];
  assert.equal(Object.keys(saved)[0], '게시/a_master.mp4', '열쇠는 저장소 기준 경로');
  assert.equal(row.결과.파일, undefined, '절대 경로는 남기지 않는다');
  assert.match(row.도구, /^[0-9a-f]{12}$/);
  assert.ok(Math.abs(Date.parse(row.잰때) - Date.now()) < 60000, '잰때 — 흠 장부가 판정 뒤에 잰 기록을 앞선 경고로 세지 않게(GPT 검수 GA1)');
  assert.equal(row.처음, undefined, '처음 잰 영상에는 「처음」이 없다');
  // 같은 영상을 도구 판이 바뀌어 다시 재면(여기서는 기록의 도구 칸을 옛 값으로 바꿔 흉내) 처음 잰 때와 걸린 항목 이름을 넘겨 둔다
  saved[Object.keys(saved)[0]] = { ...row, 도구: '옛도구', 잰때: undefined, 결과: { 걸림: [{ 항목: '구간굳음' }, { 항목: '같은판' }] } };
  fs.writeFileSync(cacheFile, JSON.stringify(saved));
  finalCutFindings(bundle, [video], { run: () => ({ 걸림: [{ 항목: '조용구간', 초: 28, 글: '조용' }] }) });
  const again = Object.values(JSON.parse(fs.readFileSync(cacheFile, 'utf8')))[0];
  assert.deepEqual(again.처음, { 잰때: row.수정, 걸림항목: ['구간굳음', '같은판'] }, '잰때가 없는 옛 줄은 영상 수정 시각');
  assert.deepEqual(again.결과.걸림.map((h) => h.항목), ['조용구간']);
  // 영상이 바뀌면 「처음」을 새로 시작한다
  fs.appendFileSync(video, 'x');
  finalCutFindings(bundle, [video], { run: () => ({ 걸림: [] }) });
  assert.equal(Object.values(JSON.parse(fs.readFileSync(cacheFile, 'utf8')))[0].처음, undefined);
});

test('도구가 실패하면 막지 않고 확인할 것 한 줄', (t) => {
  const { bundle, video } = fixture(t);
  const out = finalCutFindings(bundle, [video], { run: () => { throw new Error('ffprobe 실패'); }, save: false });
  assert.equal(out.length, 1);
  assert.equal(out[0].level, LOOK);
  assert.match(out[0].message, /ffprobe 실패/);
});

test('관문 밖 편은 재지 않는다 — LAB · 「사람편」 아닌 브랜드 · 슬롯이 11-14 전', () => {
  assert.equal(applies({ 브랜드: 'synkbrief', 슬롯: '2026-11-14' }), true);
  assert.equal(applies({ 브랜드: 'yuhobuilds', 슬롯: '2026-11-20' }), true);
  assert.equal(applies({ 브랜드: 'LAB', 슬롯: '2026-11-20' }), false);
  assert.equal(applies({ 브랜드: 'shift', 슬롯: '2026-11-20', 사람편: true }), true);
  assert.equal(applies({ 브랜드: 'synkbrief', 슬롯: '2026-11-13' }), false);
  assert.equal(applies({ 브랜드: 'synkbrief' }), false);
  // 슬롯은 그대로 두고 판 시각만 뒤로 옮긴 편도 관문에 든다
  assert.equal(applies({ 브랜드: 'synkbrief', 슬롯: '2026-11-13', 판: [{ 시각: '2026-11-15T21:00:00+09:00' }] }), true);
});

// ── 까닭 관문(11-23 넘김 막기 — .tmp/검수/설계검토_넘김막기_20261123.md) ──
const 관문들 = require('../tools/lib/최종본관문.js');
const 켬 = (미흡 = []) => ({ 켬: true, 미흡: new Set(미흡), 같은영상: () => true });
const 끔 = { 켬: false, 미흡: new Set(), 같은영상: () => false };

test('까닭 관문 — 최종 확인 전 편의 되풀이 · 같은구도 · 끝소리 확인할 것은 「최종본판단」 까닭이 없으면 고칠 것, 굳음 · 화면멈춤 · 조용구간(yuhobuilds)은 그대로', (t) => {
  const { bundle, video } = fixture(t, { 브랜드: 'yuhobuilds' });
  const 더 = [...걸림, { 항목: '같은구도', 초: 7.92, 글: '7.92초 점프 컷' }, { 항목: '화면멈춤', 초: 5.3, 글: '2초 넘게 그대로' }, { 항목: '조용구간', 초: 12, 글: '조용' }];
  const run = () => ({ 걸림: 더 });
  const 등급 = (관문) => Object.fromEntries(finalCutFindings(bundle, [video], { run, save: false, 관문 }).map((f) => [f.code.replace('final-cut-', ''), f.level]));
  assert.deepEqual(등급(끔), { 굳음: LOOK, 같은판: LOOK, 되풀이: LOOK, 끝소리: LOOK, 같은구도: LOOK, 화면멈춤: LOOK, 조용구간: LOOK }, '관문이 꺼지면(열림 · 이미 걸림 · LAB) 지금과 같다');
  assert.deepEqual(등급(켬()), { 굳음: LOOK, 같은판: LOOK, 되풀이: FIX, 끝소리: FIX, 같은구도: FIX, 화면멈춤: LOOK, 조용구간: LOOK });
  const 글 = finalCutFindings(bundle, [video], { run, save: false, 관문: 켬() }).find((f) => f.code === 'final-cut-같은구도').message;
  assert.match(글, /「최종본판단」 \{"같은구도@7\.92": "까닭"\}에 적는다\(점검표 50/);
  bundle.prep.최종본판단 = { 되풀이: '교차 편집 — 듣는 사람과 화면을 번갈아', '같은구도@7.92': '숫자가 바뀌는 순간을 같은 자리에서 보인다', 끝소리: '끝 말이 마지막 한 방' };
  assert.deepEqual(등급(켬()), { 굳음: LOOK, 같은판: LOOK, 되풀이: LOOK, 끝소리: LOOK, 같은구도: LOOK, 화면멈춤: LOOK, 조용구간: LOOK });
  // 최종 확인이 그 번호로 미흡이면 까닭이 있어도 고칠 것 — 영상을 다시 렌더할 때까지
  const 미흡 = 등급(켬([50]));
  assert.deepEqual([미흡.되풀이, 미흡.같은구도, 미흡.끝소리], [FIX, FIX, LOOK]);
});

test('까닭 관문 — 미흡을 받은 영상은 내용이 그대로인 동안 까닭이 있어도 고칠 것으로 남고, 그 영상을 다시 렌더하면 풀린다', (t) => {
  const 확인 = require('../tools/lib/최종확인.js'), 묶음 = require('../tools/lib/게시묶음.js'), { mergeAcrossFiles } = require('../tools/올리기전검사.js');
  const 본편 = '게시/최종.mp4', 쇼츠 = '게시/쇼츠.mp4';
  const 표 = [   // [무엇을 고쳤나, 새로 쓴 파일, 본편 자리, 본편 되풀이, 본편 글자 자리, 쇼츠 글자 자리]
    ['그대로', {}, 본편, FIX, FIX, FIX],
    ['게시글만', { '게시글.md': '맞춤법만 고침\n' }, 본편, FIX, FIX, FIX],
    ['자료 주소만', { '게시/자료.json': '{"주소":"https://b.example"}' }, 본편, FIX, FIX, FIX],
    ['표지만', { '게시/표지.jpg': '새 표지' }, 본편, FIX, FIX, FIX],
    ['이름만', { '게시/최종 2.mp4': '첫 렌더' }, '게시/최종 2.mp4', FIX, FIX, FIX],
    ['폴더만', { '게시/자막 없이/최종.mp4': '첫 렌더' }, '게시/자막 없이/최종.mp4', FIX, FIX, FIX],
    ['다른 판만 다시 렌더', { [쇼츠]: '둘째 쇼츠' }, 본편, FIX, FIX, LOOK],
    ['이름을 바꾸고 다른 판을 다시 렌더', { '게시/v2.mp4': '첫 렌더', [쇼츠]: '둘째 쇼츠' }, '게시/v2.mp4', FIX, FIX, LOOK],
    ['본편만 다시 렌더', { [본편]: '둘째 렌더' }, 본편, LOOK, LOOK, FIX],
    ['둘 다 다시 렌더', { [본편]: '둘째 렌더', [쇼츠]: '둘째 쇼츠', '게시글.md': '새 글\n' }, 본편, LOOK, LOOK, LOOK],
  ];
  const 결과 = 표.map(([이름, 고침, 자리]) => {
    const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-')), dir = path.join(뿌리, 'docs', '마케팅', 'synkbrief_시험_20261226');
    t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
    const 쓰기 = (것) => { for (const [rel, 글] of Object.entries(것)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), 글); } };
    const 묶기 = (영상) => {
      쓰기({ '게시/준비.json': JSON.stringify({ 브랜드: 'synkbrief', 슬롯: '2026-12-27', 상태: '완성', 최종본: 영상, 검사: { 결과: '통과' },
        최종본판단: { 되풀이: '교차 편집이라 일부러 되풀이했다', 'text-right@1': '화면 캡처 속 이름표다' },
        판: [{ 계정: 'synkbrief-instagram', 파일: 영상, 표지: '게시/표지.jpg', 시각: '2026-12-27T19:00:00+09:00' }, { 계정: 'synkbrief-youtube', 파일: 쇼츠, 시각: '2026-12-27T19:00:00+09:00' }] }) });
      return 묶음.load(dir);
    };
    쓰기({ [본편]: '첫 렌더', [쇼츠]: '첫 쇼츠', '게시/표지.jpg': '첫 표지', '게시/자료.json': '{"주소":"https://a.example"}', '게시글.md': '첫 게시글\n' });
    확인.write(묶기(본편), '미흡', '본편 3초에 같은 구도가 되풀이되고 글자가 단추에 가린다', { 갈래: ['50', '5'] });
    쓰기(고침);
    const b = 묶기(자리), 관문 = 관문들.까닭관문(b), 영상들 = [...확인.videos(b).values()];
    const 되풀이 = finalCutFindings(b, 영상들, { run: (f) => ({ 걸림: path.basename(f) === '쇼츠.mp4' ? [] : [{ 항목: '되풀이', 초: 3, 글: '같은 그림이 3번 나온다' }] }), save: false, 관문 }).find((f) => f.code === 'final-cut-되풀이').level;
    const 글자 = (rel) => 관문들.글자까닭올림(mergeAcrossFiles([{ level: LOOK, code: 'text-right', kind: 'right', where: rel, count: 1, examples: ['0.0초'], sheet: null, file: path.join(dir, rel) }], 관문.같은영상), b.prep, 관문)[0].level;
    return [이름, 되풀이, 글자(자리), 글자(쇼츠)];
  });
  assert.deepEqual(결과, 표.map(([이름, , , ...기대]) => [이름, ...기대]));
});

test('까닭 관문 — 글자 자리(⑤ text-* · cover-safe-area)는 「<code>@<군데 수>」 까닭이 없으면 고칠 것, 군데가 늘면 다시 고칠 것, 번호 없는 확인할 것은 그대로', () => {
  const f = (code, message) => ({ level: LOOK, code, where: '최종.mp4', message });
  const 목록 = [f('text-right', '오른쪽 단추 자리 3군데 — 0.0초 「48,000,000원」'), f('cover-safe-area', '표지 아래 앱 글자 자리 2군데'), f('time-slot', '시각이 슬롯 날이 아니다'),
    f('homage-길이', '원본과 길이가 다르다'), { level: FIX, code: 'still', where: '최종.mp4', message: '정지 30%' }];
  const 등급 = (prep, 관문) => 관문들.글자까닭올림(목록, prep, 관문).map((x) => `${x.code}:${x.level}`);
  assert.deepEqual(등급({}, 끔), ['text-right:확인할 것', 'cover-safe-area:확인할 것', 'time-slot:확인할 것', 'homage-길이:확인할 것', 'still:고칠 것'].map((x) => x.replace('확인할 것', LOOK).replace('고칠 것', FIX)));
  assert.deepEqual(등급({}, 켬()), [`text-right:${FIX}`, `cover-safe-area:${FIX}`, `time-slot:${LOOK}`, `homage-길이:${LOOK}`, `still:${FIX}`]);
  assert.match(관문들.글자까닭올림(목록, {}, 켬())[0].message, /\{"text-right@3": "까닭"\}에 적는다\(점검표 5/);
  const prep = { 최종본판단: { 'text-right@3': '화면 캡처 속 이름표 — 앱 단추가 덮어도 뜻이 남는다', 'cover-safe-area@2': '표지 아래 글은 날짜 줄이다' } };
  assert.deepEqual(등급(prep, 켬()), [`text-right:${LOOK}`, `cover-safe-area:${LOOK}`, `time-slot:${LOOK}`, `homage-길이:${LOOK}`, `still:${FIX}`]);
  assert.match(관문들.글자까닭올림(목록, prep, 켬())[0].message, /「최종본판단」: 화면 캡처 속 이름표/);
  const 늘어남 = [f('text-right', '오른쪽 단추 자리 5군데 — 다시 렌더')];
  assert.equal(관문들.글자까닭올림(늘어남, prep, 켬())[0].level, FIX, '까닭을 적은 뒤 군데가 늘면 옛 까닭이 덮지 않는다');
  const 미흡 = (덧) => 관문들.글자까닭올림(목록.map((x) => ({ ...x, ...덧 })), prep, 켬([5])).slice(0, 2).map((x) => x.level);
  assert.deepEqual(미흡({ 미흡받은영상: true }), [FIX, FIX], '글자 가림으로 미흡을 받은 그 영상이면 까닭이 있어도 고칠 것');
  assert.deepEqual(미흡({}), [LOOK, FIX], '다시 렌더한 영상의 글자 자리는 세지 않고, 표지는 미흡을 받은 영상이 편에 남아 있으면 센다');
});

test('까닭 관문 — 끝 화면 길이(end-card)는 12-02부터 시작한 편만 까닭이 없으면 고칠 것, 앞서 시작한 편은 확인할 것 그대로 알림만(12-01)', () => {
  const f = (code, message, level = LOOK) => ({ level, code, where: '최종.mp4', message });
  const 끝 = (초) => f('end-card', `끝 화면 ${초}초(47.4초 컷부터) — v2 §2-4 「4초 안팎」`);
  const 새편 = (미흡 = []) => ({ ...켬(미흡), 끝화면: true });
  const 올림 = (목록, prep, 관문) => 관문들.글자까닭올림(목록, prep, 관문);
  // 새 편: 까닭이 없으면 고칠 것 — 글에 적을 열쇠가 나온다
  const 막힘 = 올림([끝('0.9'), f('end-card-unknown', '끝 화면을 재지 못했다'), f('time-slot', '시각이 슬롯 날이 아니다')], {}, 새편());
  assert.deepEqual(막힘.map((x) => x.level), [FIX, LOOK, LOOK], '못 잰 끝 화면과 운영 항목은 그대로');
  assert.match(막힘[0].message, /\{"end-card@0\.9": "까닭"\}에 적는다\(점검표 2/);
  // 까닭을 적으면 확인할 것 — 흠 장부가 「까닭 있음」으로 읽는 꼴(「…판단」: 까닭)이 붙는다
  const prep = { 최종본판단: { 'end-card@2.2': '고정 엔딩(lib/Ending.tsx 2.2초)이다' } };
  const 내림 = 올림([끝('2.2')], prep, 새편())[0];
  assert.equal(내림.level, LOOK);
  assert.match(내림.message, /「최종본판단」: 고정 엔딩/);
  assert.equal(올림([끝('0.9')], prep, 새편())[0].level, FIX, '길이가 바뀌면 옛 까닭이 덮지 않는다');
  assert.equal(올림([끝('2.2')], prep, 새편([2]))[0].level, LOOK, '최종 확인이 끝약함으로 미흡이어도 까닭이 있으면 확인할 것 — 고정 엔딩 편이 대기열에 못 드는 일을 막는다');
  // 앞서 시작한 편(관문은 켜졌지만 폴더 날짜가 문턱 앞): 등급은 그대로, 알림 글만 — 고칠 것이 늘지 않아 예약큐 · 14시 게시가 편을 빼지 않는다
  const 알림 = 올림([끝('0.9')], {}, 켬())[0];
  assert.equal(알림.level, LOOK);
  assert.match(알림.message, /12-02부터 시작한 편은 준비\.json 「최종본판단」 \{"end-card@0\.9": "까닭"\}이 없으면 고칠 것이다\(이 편은 폴더 날짜가 그 앞이거나 없어 알림만\)/);
  assert.doesNotMatch(알림.message, /「[^」]*판단」\s*:/, '알림 글을 흠 장부가 까닭으로 읽지 않는다');
  assert.equal(올림([끝('2.2')], prep, 켬())[0].message.includes('「최종본판단」: 고정 엔딩'), true, '앞서 시작한 편도 적은 까닭은 붙는다');
  // 최종 확인을 받은 영상 · 이미 걸린 편 · LAB(관문 꺼짐)은 글도 그대로
  assert.deepEqual(올림([끝('0.9')], {}, 끔), [끝('0.9')]);
  // 이미 고칠 것인 줄은 건드리지 않는다
  assert.equal(올림([f('end-card', '끝 화면 0.9초', FIX)], {}, 켬())[0].message, '끝 화면 0.9초');
});

test('까닭 관문 — 끝 화면 길이를 받는 편은 편 폴더 날짜로 가른다(12-02부터 · 날짜 없는 폴더는 알림만)', () => {
  const 두브랜드 = new Set(['synkbrief', 'yuhobuilds']);
  const 가짜 = (name, 브랜드 = String(name || 'synkbrief').split('_')[0]) => 관문들.까닭관문({ name, prep: { 브랜드, 슬롯: FINAL_FROM } },
    { required: (p) => 두브랜드.has(p.브랜드), stage: () => ({ 차례: '제작 중' }), read: () => null });
  assert.equal(관문들.끝화면까닭.부터, '20261202');
  assert.deepEqual([가짜('synkbrief_목도리색_20261201').끝화면, 가짜('synkbrief_새편_20261202').끝화면, 가짜('yuhobuilds_새편_20270105').끝화면, 가짜('synkbrief_날짜없음').끝화면, 가짜(undefined).끝화면],
    [false, true, true, false, false]);
  assert.deepEqual([가짜('synkbrief_새편_20261202').켬, 가짜('yuhobuilds_새편_20270105').켬], [true, true], '두 브랜드 모두 켜진다');
  // 달력 날짜가 아닌 여덟 자리로 끝나는 폴더는 날짜 없는 폴더와 같다 — 새 편으로 읽혀 막히지 않는다(GPT 검수 GA1)
  for (const name of ['synkbrief_예산_25000000', 'synkbrief_번호_20261300', 'synkbrief_번호_20261232', 'synkbrief_번호_99991231', 'yuhobuilds_전화_01012345678',
    'synkbrief_번호_20270229', 'synkbrief_번호_20261131', 'synkbrief_번호_20270431', 'synkbrief_번호_20270100']) assert.equal(가짜(name).끝화면, false, name);
  assert.deepEqual([가짜('synkbrief_윤날_20280229').끝화면, 가짜('synkbrief_말일_20261231').끝화면], [true, true], '달력에 있는 날은 받는다');
  assert.equal(가짜('LAB_새편_20261202').끝화면, undefined, '관문 밖 브랜드는 켜지지 않아 끝 화면 칸도 없다');
});

test('까닭 관문의 항목은 코드 목록이다 — 흠갈래.json 「올린검사」가 그 code를 같은 점검표 번호에 잇는다(장부 표가 관문을 조용히 넓히지 않게)', () => {
  const 갈래 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '흠갈래.json'), 'utf8'));
  const 번호of = (검사, 규칙) => 갈래.줄.find((x) => [].concat(x.올린검사 || []).some((o) => o.검사 === 검사 && [].concat(o.규칙 || []).includes(규칙)))?.번호;
  for (const [항목, n] of Object.entries(관문들.까닭항목)) assert.equal(번호of('최종본검사', 항목), n, `최종본검사:${항목}`);
  for (const [code, n] of Object.entries(관문들.까닭코드)) assert.equal(번호of('올리기전검사', code), n, `올리기전검사:${code}`);
  assert.equal(번호of('올리기전검사', 관문들.끝화면까닭.code), 관문들.끝화면까닭.번호, '올리기전검사:end-card');
});

test('까닭 관문은 LAB 새 편이 최종 확인 관문에 들어도 켜지 않고, 두 브랜드에는 편 폴더를 넘겨 가른다(12-04 설계, 12-17 되살림)', () => {
  const 받은 = [];
  const 확인 = { required: (p, dir) => { 받은.push(dir); return true; }, stage: () => ({ 차례: '제작 중' }), read: () => null };
  assert.equal(관문들.까닭관문({ name: 'LAB_새편_20261204', dir: '/x/LAB_새편_20261204', prep: { 브랜드: 'LAB', 슬롯: '2026-12-04' } }, 확인).켬, false, 'LAB 새 편의 끝 힘은 ㉖ 이야기 관문이 본다');
  assert.equal(관문들.까닭관문({ name: 'synkbrief_시험_20261204', dir: '/x/synkbrief_시험_20261204', prep: { 브랜드: 'synkbrief', 슬롯: FINAL_FROM } }, 확인).켬, true);
  assert.equal(관문들.까닭관문({ name: 'yuhobuilds_시험_20261204', dir: '/x/yuhobuilds_시험_20261204', prep: { 브랜드: 'yuhobuilds', 슬롯: FINAL_FROM } }, 확인).켬, true);
  assert.deepEqual(받은, ['/x/synkbrief_시험_20261204', '/x/yuhobuilds_시험_20261204'], 'LAB은 판정 전에 빠지고, 두 브랜드는 편 폴더를 함께 넘긴다');
  assert.equal(require('../tools/lib/최종확인.js').required({ 브랜드: 'LAB', 슬롯: '2026-12-04' }, '/x/LAB_새편_20261204'), true, '실제 판정은 LAB 새 편을 최종 확인 관문에 넣는다 — 그래서 까닭 관문이 LAB을 따로 빼야 한다');
});

test('까닭 관문을 켜는 편 — 두 브랜드에서 최종 확인을 아직 받지 않은 차례(제작 중 · 검사 고칠 것 · 다시 볼 차례 · 고칠 차례)만, 미흡 갈래는 번호로', () => {
  // 가짜 영상은 파일 이름이 곧 내용 지문이다
  const 가짜 = (차례, 기록 = null, prep = { 브랜드: 'synkbrief', 슬롯: FINAL_FROM }, 지금 = ['첫판']) => 관문들.까닭관문({ prep },
    { required: (p) => p.브랜드 === 'synkbrief', stage: () => ({ 차례 }), read: () => 기록 && { 파일: [{ 경로: '게시/최종.mp4', sha256: '첫판' }], ...기록 }, videos: () => new Map(지금.map((f) => [f, f])), sha256: (f) => f });
  for (const 차례 of ['제작 중', '검사 고칠 것', '다시 볼 차례', '고칠 차례']) assert.equal(가짜(차례).켬, true, 차례);
  for (const 차례 of ['열림', '이미 걸림', '이미 나감', '등록 기다림', '판정 끝']) assert.equal(가짜(차례).켬, false, 차례);
  assert.equal(가짜('제작 중', null, { 브랜드: 'LAB' }).켬, false, 'LAB은 최종 확인 관문 밖');
  assert.deepEqual([...가짜('고칠 차례', { 결과: '미흡', 갈래: ['글자표', '끝약함', '50', '점프컷'] }).미흡].sort((a, b) => a - b), [2, 50]);
  for (const 차례 of ['제작 중', '검사 고칠 것', '다시 볼 차례']) {
    const 기록 = { 결과: '미흡', 갈래: ['글자표', '끝약함', '50'] };
    assert.equal(가짜(차례, 기록, undefined, ['둘째판']).미흡.size, 0, `${차례}: 다시 렌더한 편은 지난 미흡 번호를 세지 않는다`);
    assert.equal(가짜(차례, 기록).미흡.size, 2, `${차례}: 영상이 그대로면 센다`);
    const 섞임 = 가짜(차례, 기록, undefined, ['첫판', '둘째판']);
    assert.deepEqual([섞임.미흡.size, 섞임.같은영상('첫판'), 섞임.같은영상('둘째판')], [2, true, false], `${차례}: 미흡을 받은 그 영상만 가른다`);
  }
  assert.equal(가짜('다시 볼 차례', { 결과: '통과', 갈래: ['50'] }).미흡.size, 0);
  assert.equal(관문들.까닭관문({ prep: { 브랜드: 'synkbrief' } }, { required: () => true, stage: () => { throw Error('못 읽음'); } }).켬, false, '차례를 못 읽으면 켜지 않는다');
});
