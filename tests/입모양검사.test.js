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

// 12-08 점검표 67 — --컷표 자동 노래컷 추출 + 경계 0패딩 + 진짜 완만 포락선 0.20초 밀림 + BOM 실제 로드 + 영상시각=True + 판표 완전성 + 무음/짧은판/겹침/모두 방어
test('--컷표로 립싱크 컷을 자동 승격하고, 곡 경계 패딩·완만 밀림·파일 누락·BOM·영상시각·판표·무한대 방어를 검증한다', { skip: 없음 }, () => {
  const 코드 = [
    'import importlib.util, json, os, shutil, sys, tempfile, numpy as np',
    'spec = importlib.util.spec_from_file_location("lip", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = tempfile.mkdtemp()',
    'try:',
    '  표 = {"detail": [',
    '    {"cut": "M01", "t": 0.0, "dur": 2.0, "in": "0.0", "인물": ["윤슬"], "목소리견본": ["v/M01.wav"]},',
    '    {"cut": "M02", "t": 4.0, "dur": 1.2, "in": "0.4", "인물": ["윤슬"], "판": "M02__2", "연기": [{"t": 0.2, "무엇": "대사를 말한다"}]},',
    '    {"cut": "M03", "t": 8.0, "dur": 2.0, "in": 0.0, "인물": ["윤슬"], "line": "가수가 노래한다"},',
    '    {"cut": "M04", "t": 2.0, "dur": 1.5, "in": 0.0, "인물": ["윤슬"], "소리": "내레이션이 끝나면 인물이 말한다"},',
    '    {"cut": "P01", "t": 2.0, "dur": 1.5, "in": 0.0, "인물": [], "소리": "배경 노래 이어짐"},',
    '    {"cut": "P02", "t": 3.5, "dur": 1.5, "in": 0.0, "인물": ["윤슬"], "line": "노래를 부르지 않는다", "소리": "대사가 없다"},',
    '    {"cut": "INF", "t": 0.0, "dur": float("inf"), "in": 0.0, "목소리견본": ["x.wav"]},',
    '    {"cut": "NO_T", "dur": 2.0, "인물": ["윤슬"], "목소리견본": ["x.wav"]},',
    '    {"cut": "BAD_IN", "t": 1.0, "dur": 2.0, "in": -0.5, "목소리견본": ["x.wav"]},',
    '    {"cut": "CLASH", "t": 4.0, "dur": 2.0, "화면밖소리": True, "직접발성": True},',
    '    {"cut": "M05", "t": 10.0, "dur": 2.0, "in": 0.0, "인물": ["윤슬"], "소리": "내레이션이 이어지는 동안 배우가 대사를 말한다"},',
    '    {"cut": "P03", "t": 12.0, "dur": 2.0, "in": 0.0, "인물": ["윤슬"], "line": "상대의 대사를 듣는다"},',
    '    {"cut": "P04", "t": 14.0, "dur": 2.0, "in": 0.0, "인물": ["윤슬"], "line": "대사 · 노래 없이 눈빛만", "소리": "대사: 없음"},',
    '    {"cut": "M09", "t": 6.0, "dur": 2.0, "in": 0.0, "인물": ["윤슬"], "line": "내레이션", "화면밖소리": True}',
    '  ]}',
    '  bom_p = os.path.join(d, "컷표_bom.json")',
    '  open(bom_p, "w", encoding="utf-8-sig").write(json.dumps(표, ensure_ascii=False))',
    '  읽은표 = m.컷표불러오기(bom_p)',
    '  빠진 = []',
    '  립 = m.컷표립싱크컷(읽은표, 컷표경로=bom_p, 빠진=빠진)',
    '  구간들 = m.노래컷구간(립)',
    '  edge_hit = m.노래컷인가(3.60, 4.20, [], 구간들)',
    '  recv_d = os.path.join(d, "recv"); os.makedirs(recv_d)',
    '  open(os.path.join(recv_d, "M01.mp4"), "wb").write(b"x")',
    '  open(os.path.join(recv_d, "M02.mp4"), "wb").write(b"x")',
    '  open(os.path.join(recv_d, "003_M03.mp4"), "wb").write(b"x")',
    '  open(os.path.join(recv_d, "M04.mp4"), "wb").write(b"x")',
    '  open(os.path.join(recv_d, "M05.mp4"), "wb").write(b"x")',
    '  open(os.path.join(d, "escape.mp4"), "wb").write(b"x")',
    '  open(os.path.join(d, "full.mp4"), "wb").write(b"x")',
    '  open(os.path.join(d, "vox.wav"), "wb").write(b"x")',
    '  m02_fallback = m._받음파일찾기(recv_d, 립[1])',
    '  open(os.path.join(recv_d, "002_M02__2.mp4"), "wb").write(b"x")',
    '  m02_prefixed = os.path.basename(m._받음파일찾기(recv_d, 립[1]) or "")',
    '  os.remove(os.path.join(recv_d, "002_M02__2.mp4"))',
    '  rng = np.random.default_rng(11); sr = 8000',
    '  t_len = 10.0; n_s = int(t_len * sr)',
    '  tt = np.arange(n_s) / sr',
    '  smooth_env = 0.08 + 0.46 * (1.0 + np.sin(2.0 * np.pi * 0.65 * tt)) * (0.5 + 0.5 * np.cos(2.0 * np.pi * 0.23 * tt))',
    '  song = (rng.standard_normal(n_s) * smooth_env * 0.30).astype(np.float32)',
    '  bgm = (rng.standard_normal(n_s) * 0.25).astype(np.float32)',
    '  full_mix = (song + bgm).astype(np.float32)',
    '  smooth_lag = song[int(4.20 * sr):int(7.20 * sr)]',
    '  seg_mid = song[int((4.0 - m.ENV_LAG) * sr):int((7.0 + m.ENV_LAG) * sr)]',
    '  v_smooth = m.판오디오밀림(smooth_lag, seg_mid, sr)',
    '  v_nan = m.판오디오밀림(smooth_lag, np.zeros_like(seg_mid), sr)',
    '  v_border_rms = m.판오디오밀림(np.full(int(2.0 * sr), 0.00499, np.float32), seg_mid, sr)',
    '  far_seg = m._곡조각(song, 60.0, 4.0, sr)',
    '  v_empty_ref_mute = m._최선포락선판정(np.zeros(int(2.0 * sr), np.float32), [], 0.0, 2.0, sr)',
    '  vox_pass_bgm_shift = m._최선포락선판정(song[int(4.0*sr):int(6.0*sr)], [song, np.roll(song, int(0.40*sr))], 4.0, 2.0, sr)',
    '  stem_lag_veto = m._최선포락선판정(song[int(4.30*sr):int(6.30*sr)], [song, np.roll(song, int(-0.30*sr))], 4.0, 2.0, sr)',
    '  tail_mute_clip = np.r_[song[int(4.0*sr):int(5.2*sr)], np.zeros(int(1.8*sr), np.float32)]',
    '  tail_mute_res = m._최선포락선판정(tail_mute_clip, [song], 4.0, 3.0, sr)',
    '  # GB6: 분리 보컬 무상관(최고 0.199) 시차가 원곡 정위치 상관 1.00을 덮지 못한다',
    '  uncorr_stem = (rng.standard_normal(n_s) * 0.20).astype(np.float32)',
    '  gb6_pass = m._최선포락선판정(song[int(4.0*sr):int(8.0*sr)], [uncorr_stem, song], 4.0, 4.0, sr)',
    '  # GB7: 0.2초 교대 저음량(0.004/0.05) vs 4배 기준은 연속 0.6초 끊김이 없어 부분무음 False',
    '  alt = np.concatenate([np.full(int(0.2*sr), 0.004 if k % 2 == 0 else 0.05, np.float32) for k in range(20)])',
    '  alt_ref = np.pad(alt * 4.0, (int(m.ENV_LAG*sr), int(m.ENV_LAG*sr)))',
    '  gb7_partial = m.판오디오밀림(alt, alt_ref, sr)["부분무음"]',
    '  # GB5: 잘못된 컷표([], detail 없음) 즉시 ValueError',
    '  gb5_errs = []',
    '  for bad_seq in ([], {"seq": [["C1", 4, "기"]]}):',
    '    try:',
    '      m.컷표립싱크컷(bad_seq); gb5_errs.append(False)',
    '    except ValueError:',
    '      gb5_errs.append(True)',
    '  호출시각 = []',
    '  orig_소리 = m.소리',
    '  def 가짜소리(경로, sr=8000, 영상시각=False):',
    '    호출시각.append((os.path.basename(경로), 영상시각))',
    '    bn = os.path.basename(경로)',
    '    if bn == "full.mp4": return full_mix',
    '    if bn == "vox.wav": return song',
    '    if bn == "M01.mp4": return song[0:int(2.0 * sr)]',
    '    if bn == "003_M03.mp4": return song[int(7.55 * sr):int(9.55 * sr)]',
    '    if bn == "M04.mp4": return song[int(2.0 * sr):int(2.8 * sr)]',
    '    return np.zeros(int(2.0 * sr), dtype=np.float32)',
    '  m.소리 = 가짜소리',
    '  try:',
    '    res = m.받음판소리(립, recv_d, os.path.join(d, "full.mp4"), sr=sr, 목소리곡=os.path.join(d, "vox.wav"))',
    '    표누락 = m.판표판소리([립[1]], [], os.path.join(d, "full.mp4"), sr=sr)',
    '    표옛판 = m.판표판소리([립[1]], [[4.0, 1.2, os.path.join(recv_d, "M02.mp4"), 0.0]], os.path.join(d, "full.mp4"), sr=sr)',
    '    표부분덮임 = m.판표판소리([{"cut": "C1", "t": 4.0, "dur": 4.0, "in": 0.0, "판": "C1", "명시판": False}], [[0.0, 4.5, os.path.join(recv_d, "M01.mp4"), 0.0]], os.path.join(d, "full.mp4"), sr=sr)',
    '    표음수인 = m.판표판소리([{"cut": "C1", "t": 0.0, "dur": 1.0, "in": 0.0, "판": "C1", "명시판": False}], [[0.0, 1.0, os.path.join(recv_d, "M01.mp4"), -3.0]], os.path.join(d, "full.mp4"), sr=sr)',
    '    trav_res = m.받음판소리([{"cut": "X1", "t": 0.0, "dur": 2.0, "in": 0.0, "판": "../escape", "명시판": True}], recv_d, os.path.join(d, "full.mp4"), sr=sr)',
    '    try:',
    '      m.받음판소리([], recv_d, os.path.join(d, "missing_ref.mp4"), sr=sr); missing_ref_err = False',
    '    except FileNotFoundError:',
    '      missing_ref_err = True',
    '  finally:',
    '    m.소리 = orig_소리',
    '  줄 = [{"시각": 0.0, "길이": 8.0, "판정": "못 잼", "까닭": ["얼굴이 없거나 작다"]}]',
    '  m.판소리적용(줄, [(립[0], ("걸림", "판에 딸린 소리 포락선이 원곡과 0.45초 어긋난다")), (립[1], ("확인", "둘째 컷 확인"))])',
    '  print(json.dumps({"cuts": [c["cut"] for c in 립], "in_m02": 립[1]["in"], "빠진": 빠진, "edge_hit": edge_hit,',
    '    "m02_fallback": m02_fallback, "m02_prefixed": m02_prefixed, "영상시각모두참": all(v for _, v in 호출시각),',
    '    "smooth": m.판소리판정(v_smooth), "nan": m.판소리판정(v_nan), "border_rms": m.판소리판정(v_border_rms),',
    '    "far_len": len(far_seg), "empty_mute": v_empty_ref_mute, "vox_pass": vox_pass_bgm_shift,',
    '    "stem_lag_veto": stem_lag_veto, "tail_mute": tail_mute_res, "gb6_pass": gb6_pass, "gb7_partial": gb7_partial, "gb5_errs": gb5_errs,',
    '    "trav": trav_res[0][1], "missing_ref_err": missing_ref_err,',
    '    "res": [(c["cut"], x[0] if isinstance(x, tuple) else x, x[1] if isinstance(x, tuple) else "") for c, x in res],',
    '    "표누락": 표누락[0][1][0], "표옛판": 표옛판[0][1][0], "표부분": [x[1] for x in 표부분덮임], "표음수": 표음수인[0][1], "row": 줄[0], "code": m.원인코드(줄[0]),',
    '    "절대경로없음": d not in res[1][1][1]}, ensure_ascii=False))',
    'finally:',
    '  shutil.rmtree(d, ignore_errors=True)',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', 코드, tool], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.cuts, ['M01', 'M02', 'M03', 'M04', 'M05'], 'GA6/B3/B6/GB13/GB14/GB20: 노래한다·혼합내레이션 포함, 듣기만·부정·무한대·t누락 제외');
  assert.equal(o.in_m02, 0.4, 'GB5: 숫자 문자열 "0.4" in 시각 보존');
  assert.deepEqual(o.빠진.map((x) => x.cut), ['INF', 'NO_T', 'BAD_IN', 'CLASH'], 'B8/CB5/CB6/GB26: 빠진 립싱크 컷 구조화 기록');
  assert.equal(o.빠진.find((x) => x.cut === 'CLASH').t, 4.0, 'GB26 모순 컷의 실제 시각 보존');
  assert.equal(o.빠진.find((x) => x.cut === 'CLASH').코드, '표모순', 'B8/CB6 모순 컷 원인코드 기록');
  assert.match(o.빠진.find((x) => x.cut === 'BAD_IN').사유, /in/, 'GB26 in 오류 전용 사유');
  assert.equal(o.edge_hit, true, 'GA16: 컷 중심이 밖(3.90)이어도 0.20초 겹치면 노래컷 인식');
  assert.equal(o.m02_fallback, null, 'GA1: 명시 판 M02__2 누락 시 옛 판 M02.mp4 폴백 금지');
  assert.equal(o.m02_prefixed, '002_M02__2.mp4', 'B9: 접두사 붙은 명시 판 002_M02__2.mp4 인식');
  assert.equal(o.영상시각모두참, true, 'GA5/GA15: 모든 소리() 디코딩이 영상시각=True');
  assert.equal(o.smooth && o.smooth[0], '걸림', `CA5/GA17: 연속 완만 사인 포락선 0.20초 밀림 걸림: ${JSON.stringify(o.smooth)}`);
  assert.equal(o.nan && o.nan[0], '확인', 'GA4: 무음 기준 비교 불가(NaN)는 확인');
  assert.equal(o.border_rms && o.border_rms[0], '걸림', 'B10/GB8: RMS 0.00499 반올림 경계도 무음 걸림');
  assert.equal(o.far_len, 56000, 'GB30: 60초 위치 4초 컷도 O(dur) 고정 버퍼만 할당');
  assert.equal(o.empty_mute && o.empty_mute[0], '걸림', 'GB7: 기준 오디오 없어도 무음 판 자체는 걸림');
  assert.equal(o.vox_pass, null, 'B4/GB6: 보컬 스템이 정박 통과하면 다른 기준 시차 피크에 덮이지 않는다');
  assert.equal(o.stem_lag_veto && o.stem_lag_veto[0], '걸림', 'Fable P1 #1: 보컬 스템 밀림을 반복 반주 원곡이 덮지 못한다');
  assert.equal(o.tail_mute && o.tail_mute[0], '걸림', 'Fable P1 #2: 앞 절반만 맞고 뒤 절반 무음 패딩인 판을 꼬리무음으로 걸림 차단');
  assert.equal(o.gb6_pass, null, 'GB6: 무상관 보컬 스템 잡음이 원곡 1.00 정위치 일치를 덮지 않는다');
  assert.equal(o.gb7_partial, false, 'GB7: 0.2초 교대 저음량은 연속 끊김이 아니므로 부분무음 오탐 없음');
  assert.deepEqual(o.gb5_errs, [true, true], 'GB5: detail 없는 잘못된 컷표 JSON은 즉시 ValueError');
  assert.equal(o.trav && o.trav[0], '걸림', 'Fable P1 #3: ../escape 경로 이탈 판 이름 즉시 차단');
  assert.match(o.trav[1], /폴더 밖 경로/, 'GA13: 실제 escape.mp4가 존재해도 미존재가 아닌 경로 이탈로 차단');
  assert.equal(o.missing_ref_err, true, 'Fable P1 #5: 없는 --곡 기준 파일 조용히 무시 금지');
  assert.equal(o.res[0][1], null, 'M01 시작 경계 패딩 정상 통과');
  assert.equal(o.res[1][1], '걸림', 'M02__2 파일 누락 걸림');
  assert.equal(o.절대경로없음, true, 'GB4: 판정 사유에 절대 경로 노출 금지');
  assert.equal(o.res[2][1], '걸림', 'M03 끝 경계 0패딩 밀림 걸림');
  assert.equal(o.res[3][1], '걸림', 'GB3: M04 1.5초 구간에 0.8초 오디오 조기 종료 걸림');
  assert.equal(o.표누락, '걸림', 'B7/GB1: 판표에 립싱크 컷 누락 걸림');
  assert.equal(o.표옛판, '걸림', 'GB2: 판표에 명시 판 대신 옛 판 파일 걸림');
  assert.ok(o.표부분.some((x) => x && x[0] === '걸림' && x[1].includes('덮지 못한다')), `B4/GB2 판표 부분 덮임 누락: ${JSON.stringify(o.표부분)}`);
  assert.equal(o.표음수 && o.표음수[0], '걸림', `GB3 음수 시작초 차단 누락: ${JSON.stringify(o.표음수)}`);
  assert.equal(o.row.판정, '걸림');
  assert.equal(o.row.컷, 'M01', 'GB9: 앞 컷 걸림 이름이 뒤 컷 확인에 덮이지 않는다');
  assert.deepEqual(o.code, ['판어긋남']);
});
