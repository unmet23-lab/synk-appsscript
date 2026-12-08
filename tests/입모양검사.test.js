'use strict';
// 입 모양 검사(tools/입모양검사.py) — 계산과 판정만 본다. 얼굴 모델과 Demucs가 드는 영상 재기는 이 PC에서만 돌아 여기서는 부르지 않는다.
// 자체시험: 입을 0.3초 늦게 민 값에서 밀림을 정확히 찾고, 걸릴 컷(첫 음절 뒤 굳음 · 다른 말 · 0.17초 이름)은 걸고,
// 지나갈 컷(잘 맞는 컷 · 값이 흔들린 짧은 컷 · 소리만 어긋난 후렴 되풀이)은 걸지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const tool = path.join(__dirname, '..', 'tools', '입모양검사.py');
const py = process.env.SYNK_PYTHON || 'python';
const 없음 = spawnSync(py, ['-I', '-X', 'utf8', '-c', 'import numpy'], { encoding: 'utf8' }).status !== 0 && 'numpy 없음';

test('계산과 판정 자체시험을 지난다', { skip: 없음 }, () => {
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, '--자체시험'], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /자체시험 통과/);
});

test('영상이 없으면 통과로 끝나지 않는다', { skip: 없음 }, () => {
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, '없는영상.mp4'], { encoding: 'utf8', timeout: 60000 });
  assert.notEqual(r.status, 0);
});

// 12-07 교차 검수 GC6 · CC7 — 결과 폴더 밖 영상은 ../../Users/<이름>/… 상대 경로가 아니라 파일 이름만 적는다(numpy 없이 함수만 부른다)
const 파이썬없음 = spawnSync(py, ['-I', '-c', 'pass'], { encoding: 'utf8' }).status !== 0 && 'python 없음';
test('영상 칸은 결과 폴더 밖 · 다른 드라이브 · 절대경로면 파일 이름만', { skip: 파이썬없음 }, () => {
  const 코드 = [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("lip", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'print(json.dumps([m.영상자리(a, b) for a, b in [("/home/hong/Users/hong/clip.mp4", "/tmp/x/out"), ("/w/ep/video.mp4", "/w/ep/video_입모양"), ("/w/out/sub/v.mp4", "/w/out"), ("C:\\\\Users\\\\Hong Gildong\\\\v.mp4", "/tmp/o")]], ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', 코드, tool], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const 값 = JSON.parse(r.stdout);
  assert.deepEqual(값.slice(0, 3), ['clip.mp4', 'video.mp4', 'sub/v.mp4']);
  assert.ok(!/\.\.|Users|hong/i.test(값.join(' ')), 값.join(' '));
  assert.equal(값[3], 'v.mp4');
});

// 12-07 v2 확인 검수 GD10 · GD11 — 입모양.json 맨 위 영상sha256(입력 영상 64자 소문자) · 컷마다 구조화 원인코드(걸림 · 확인 컷만)
test('결과 JSON에 영상sha256과 컷마다 원인코드를 적는다', { skip: 파이썬없음 }, () => {
  const 코드 = [
    'import importlib.util, json, sys, os, tempfile',
    'spec = importlib.util.spec_from_file_location("lip", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = tempfile.mkdtemp(); f = os.path.join(d, "clip.mp4"); open(f, "wb").write(b"sample-video")',
    '줄 = [{"시각": 0, "길이": 2, "판정": "걸림", "까닭": ["입이 목소리보다 0.30초 늦다(또는 다른 말을 한다)", "목소리가 나오는데 입이 1.2초 굳어 있다"]},',
    '      {"시각": 2, "길이": 2, "판정": "걸림", "까닭": ["입을 거의 움직이지 않는다"]},',
    '      {"시각": 4, "길이": 2, "판정": "확인", "까닭": ["목소리가 없는 동안 입이 반복해서 움직인다"]},',
    '      {"시각": 6, "길이": 2, "판정": "입 안 움직임", "까닭": ["입을 거의 움직이지 않는다"]},',
    '      {"시각": 8, "길이": 2, "판정": "통과", "까닭": []}]',
    'print(json.dumps(m.결과(f, os.path.join(d, "clip_입모양"), "말", 줄), ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', 코드, tool], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const 값 = JSON.parse(r.stdout);
  assert.equal(값.영상sha256, require('node:crypto').createHash('sha256').update('sample-video').digest('hex'));
  assert.match(값.영상sha256, /^[0-9a-f]{64}$/);
  assert.equal(값.영상, 'clip.mp4');
  assert.deepEqual(값.컷.map((c) => c.원인코드), [['밀림', '굳음'], ['멈춤'], ['무음입'], [], []]);
  assert.deepEqual([값.걸림, 값.확인], [2, 1]);
});

// 12-07 검수 GF1 — 입.npz · 소리_목소리.wav 캐시는 옆 meta의 입력 해시가 지금 입력과 같을 때만 다시 쓴다(mtime이 아니라 내용으로)
test('캐시는 meta의 입력 해시가 같을 때만 쓰고, 없거나 다르면 다시 만든다', { skip: 파이썬없음 }, () => {
  const 코드 = [
    'import importlib.util, json, sys, os, tempfile',
    'spec = importlib.util.spec_from_file_location("lip", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = tempfile.mkdtemp(); v = os.path.join(d, "clip.mp4"); open(v, "wb").write(b"video-A")',
    'c = os.path.join(d, "입.npz"); a = m.파일sha256(v); r = {}',
    'r["캐시 없음"] = m.캐시맞음(c, "영상sha256", a)',
    'open(c, "wb").write(b"npz")',
    'r["meta 없음"] = m.캐시맞음(c, "영상sha256", a)',
    'm.캐시적기(c, "영상sha256", a)',
    'r["같음"] = m.캐시맞음(c, "영상sha256", a)',
    'r["meta 파일"] = os.path.basename(m.캐시표(c))',
    'open(v, "wb").write(b"video-B")',
    'r["영상 바뀜"] = m.캐시맞음(c, "영상sha256", m.파일sha256(v))',
    'r["다른 열쇠"] = m.캐시맞음(c, "입력sha256", a)',
    'open(m.캐시표(c), "w").write("{broken")',
    'r["깨진 meta"] = m.캐시맞음(c, "영상sha256", a)',
    'm.캐시적기(c, "영상sha256", a); m.캐시지우기(c); m.캐시지우기(c)',
    'r["지운 뒤"] = m.캐시맞음(c, "영상sha256", a)',
    'w = os.path.join(d, "소리_목소리.wav"); open(w, "wb").write(b"wav"); m.캐시적기(w, "입력sha256", a)',
    'r["목소리 같음"] = m.캐시맞음(w, "입력sha256", a)',
    'r["목소리 입력 바뀜"] = m.캐시맞음(w, "입력sha256", m.파일sha256(v))',
    'print(json.dumps(r, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', 코드, tool], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), {
    '캐시 없음': false, 'meta 없음': false, '같음': true, 'meta 파일': '입.npz.meta.json', '영상 바뀜': false,
    '다른 열쇠': false, '깨진 meta': false, '지운 뒤': false, '목소리 같음': true, '목소리 입력 바뀜': false,
  });
});

// 12-07 검수 GF2 — 시작에 고정한 해시와 끝 해시가 다르면 결과를 쓰지 않고 멈추고, 같으면 결과 JSON의 영상sha256은 고정한 그 값이다
test('검사 도중 영상이 바뀌면 멈추고, 결과 영상sha256은 시작에 고정한 해시다', { skip: 파이썬없음 }, () => {
  const 코드 = [
    'import importlib.util, json, sys, os, tempfile',
    'spec = importlib.util.spec_from_file_location("lip", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = tempfile.mkdtemp(); v = os.path.join(d, "clip.mp4"); open(v, "wb").write(b"video-A")',
    '처음 = m.파일sha256(v); r = {"처음": 처음}',
    'r["결과"] = m.결과(v, os.path.join(d, "clip_입모양"), "말", [], m.해시확인(v, 처음))["영상sha256"]',
    'open(v, "wb").write(b"video-B")',
    'try:',
    '    m.해시확인(v, 처음); r["바뀜"] = "멈추지 않음"',
    'except ValueError as e:',
    '    r["바뀜"] = "멈춤" if "바뀌었다" in str(e) else str(e)',
    'r["고정값 우선"] = m.결과(v, d, "말", [], 처음)["영상sha256"]',
    'print(json.dumps(r, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', 코드, tool], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const 값 = JSON.parse(r.stdout);
  const A = require('node:crypto').createHash('sha256').update('video-A').digest('hex');
  assert.equal(값.처음, A);
  assert.equal(값.결과, A);
  assert.equal(값.바뀜, '멈춤');
  assert.equal(값['고정값 우선'], A);
});

// 검사() 안에서 캐시 · 해시 고정이 실제로 이 도우미를 거치는지(mtime 비교로 되돌아가지 않게) 소스로 본다
test('검사는 mtime이 아니라 해시 meta로 캐시를 고르고, 끝에 해시를 다시 맞춘다', () => {
  const 소스 = require('node:fs').readFileSync(tool, 'utf8');
  const 본문 = 소스.slice(소스.indexOf('def 검사('), 소스.indexOf('def 배움('));
  assert.ok(!/getmtime/.test(본문), 'mtime 비교가 남아 있다');
  assert.match(본문, /캐시맞음\(npz, "영상sha256", 영상sha\)/);
  assert.match(본문, /캐시맞음\(목소리, "입력sha256", 입력sha\)/);
  assert.match(본문, /결과\([^)]*해시확인\(o\.영상, 영상sha\)\)/);
});
