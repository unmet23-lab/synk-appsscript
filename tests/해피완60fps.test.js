'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const TOOL = path.join(__dirname, '..', 'tools', '해피완60fps.py');
const PYTHON = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const HAS_FFMPEG =
  spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0 &&
  spawnSync('ffprobe', ['-version'], { encoding: 'utf8' }).status === 0;
const HAS_LIBX264 = HAS_FFMPEG && /libx264/.test(
  spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || ''
);
const TEST_VCODEC_ARGS = HAS_LIBX264 ? ['-c:v', 'libx264', '-crf', '10'] : ['-c:v', 'mpeg4', '-q:v', '2'];

function runPy(code) {
  const out = execFileSync(PYTHON, ['-c', code], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  const lines = out.trim().split(/\r?\n/);
  return JSON.parse(lines[lines.length - 1]);
}

test('해피완60fps.py --help가 정상 종료하고 4개 부명령을 안내한다', () => {
  const res = spawnSync(PYTHON, [TOOL, '--help'], { encoding: 'utf8' });
  assert.equal(res.error, undefined);
  assert.equal(res.status, 0);
  for (const sub of ['plan', 'render', 'smooth', 'verify']) {
    assert.match(res.stdout, new RegExp(`\\b${sub}\\b`));
  }
});

test('존재하지 않는 입력 파일은 명확한 FileNotFoundError로 0이 아닌 종료 코드를 반환한다', () => {
  const res = spawnSync(PYTHON, [TOOL, 'plan', 'nonexistent_ep_file.mp4', 'out.json'], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  assert.equal(res.error, undefined);
  assert.equal(typeof res.status, 'number');
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /입력 영상이 없습니다|FileNotFoundError/);
});

test('--청크 0이나 음수 인자는 실행 전에 즉시 거부된다', () => {
  const res = spawnSync(PYTHON, [TOOL, 'smooth', 'a.mp4', 'b.mp4', '--청크', '0'], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  assert.equal(res.error, undefined);
  assert.equal(typeof res.status, 'number');
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /--청크는 1 이상|ValueError/);
});

test('3:0:1:1 편중 블록과 꼬리 부분 블록의 아크 길이 앵커가 단조 등속 매핑된다', () => {
  const data = runPy(`
import json, importlib.util
spec = importlib.util.spec_from_file_location('hw60', r'${TOOL.replace(/\\/g, '\\\\')}')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

offsets, pos = m.compute_block_anchors([6.0, 2.0, 2.0], [3.0, 1.0, 1.0], True)
slots = [m.map_slot_to_segment(pos, j / 10.0) for j in range(10)]
u_offsets, u_pos = m.compute_block_anchors([2.5, 2.5, 2.5, 2.5], [1.0, 1.0, 1.0, 1.0], False)
t_offsets, t_pos = m.compute_block_anchors([4.0, 2.0], [2.0, 1.0], True, span_in=3)
print(json.dumps({
  'offsets': offsets,
  'pos': pos,
  'slots': slots,
  'u_offsets': u_offsets,
  'u_pos': u_pos,
  't_offsets': t_offsets,
  't_pos': t_pos,
  'portrait': list(m.analysis_dims(720, 1280)),
  'landscape': list(m.analysis_dims(1280, 720)),
}))
  `);

  assert.deepEqual(data.offsets, [0, 2, 3, 4]);
  assert.deepEqual(data.pos, [0.0, 0.6, 0.8, 1.0]);
  assert.equal(data.slots[0][0], 0);
  assert.equal(data.slots[3][0], 0);
  assert.ok(Math.abs(data.slots[3][1] - 0.5) < 1e-4);
  assert.equal(data.slots[6][0], 1);
  assert.equal(data.slots[8][0], 2);
  assert.deepEqual(data.u_offsets, [0, 1, 2, 3, 4]);
  assert.deepEqual(data.u_pos, [0.0, 0.25, 0.5, 0.75, 1.0]);
  assert.deepEqual(data.t_offsets, [0, 2, 3]);
  assert.ok(Math.abs(data.t_pos[1] - 0.66667) < 1e-4);
  assert.deepEqual(data.portrait, [360, 640]);
  assert.deepEqual(data.landscape, [640, 360]);
});

test('measure_2d_shift가 일반 이동, 균일 밝기 변화, 2px 고주파 줄무늬 +1px 이동을 모두 정확히 측정한다', () => {
  const res = runPy(`
import json, importlib.util, numpy as np
spec = importlib.util.spec_from_file_location('hw60', r'${TOOL.replace(/\\/g, '\\\\')}')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

rng = np.random.default_rng(42)
base = rng.integers(0, 255, size=(120, 120), dtype=np.uint8).astype(np.float32)
shifted = np.roll(np.roll(base, 4, axis=1), -2, axis=0)
sx, sy, mag, l1 = m.measure_2d_shift(base, shifted, max_sx=10, max_sy=6)

# GA6: 화면 전체 균일 밝기 변화(20 -> 26)는 (0, 0)을 반환해야 한다.
flat_a = np.full((120, 120), 20.0, dtype=np.float32)
flat_b = np.full((120, 120), 26.0, dtype=np.float32)
fx, fy, fmag, fl1 = m.measure_2d_shift(flat_a, flat_b, max_sx=28, max_sy=14)

# GA11: 2px 고주파 줄무늬 +1px 이동도 에일리어싱 없이 +1.0px로 복원해야 한다.
xs = np.arange(360, dtype=np.float32)
row = 100.0 * ((xs % 2) == 0) + np.floor(xs / 8.0)
stripe_a = np.tile(row, (160, 1))
stripe_b = np.roll(stripe_a, 1, axis=1)
stx, sty, stmag, _ = m.measure_2d_shift(stripe_a, stripe_b, max_sx=28, max_sy=14)

print(json.dumps({
  'sx': sx, 'sy': sy,
  'fx': fx, 'fy': fy, 'fmag': fmag, 'fl1': fl1,
  'stx': stx, 'sty': sty,
}))
  `);
  assert.ok(Math.abs(res.sx - 4.0) < 0.25, `expected sx~4, got ${res.sx}`);
  assert.ok(Math.abs(res.sy - (-2.0)) < 0.25, `expected sy~-2, got ${res.sy}`);
  assert.equal(res.fx, 0.0);
  assert.equal(res.fy, 0.0);
  assert.equal(res.fmag, 0.0);
  assert.ok(Math.abs(res.fl1 - 6.0) < 1e-3);
  assert.ok(Math.abs(res.stx - 1.0) < 0.25, `expected stripe sx~1, got ${res.stx}`);
  assert.ok(Math.abs(res.sty) < 0.25, `expected stripe sy~0, got ${res.sty}`);
});

test('동일 경로 덮어쓰기 차단, 회전 메타 파싱, 2px 줄무늬 정지 판정, 24->60fps 총 프레임과 잘린 RGB 거부가 정확하다', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw60_pure_'));
  try {
    const dummy = path.join(tmpDir, 'clip.mp4');
    fs.writeFileSync(dummy, Buffer.alloc(16));

    const samePlan = spawnSync(PYTHON, [TOOL, 'plan', dummy, dummy], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(samePlan.error, undefined);
    assert.notEqual(samePlan.status, 0);
    assert.match(samePlan.stderr, /같을 수 없습니다|ValueError/);

    const sameSmooth = spawnSync(PYTHON, [TOOL, 'smooth', dummy, dummy], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(sameSmooth.error, undefined);
    assert.notEqual(sameSmooth.status, 0);
    assert.match(sameSmooth.stderr, /같을 수 없습니다|ValueError/);

    // 잘린 .in.rgb 입력은 pass2_render가 오류 종료해야 함 (A4/GA10)
    const fakePlan = path.join(tmpDir, 'plan.json');
    fs.writeFileSync(fakePlan, JSON.stringify({
      w: 160, h: 120, fps: 24, nf: 9, n_blks: 2, final_hold: 3, total_out_frames: 23,
      blocks: [
        { b: 0, src_start: 0, span_in: 4, n_out: 10, frozen: false, offsets: [0, 1, 2, 3, 4], pos: [0, 0.25, 0.5, 0.75, 1] },
        { b: 1, src_start: 4, span_in: 4, n_out: 10, frozen: false, offsets: [0, 1, 2, 3, 4], pos: [0, 0.25, 0.5, 0.75, 1] },
      ],
    }));
    const truncPrefix = path.join(tmpDir, 'trunc');
    fs.writeFileSync(truncPrefix + '.in.rgb', Buffer.alloc(160 * 120 * 3 * 2));
    const rRes = spawnSync(PYTHON, [TOOL, 'render', fakePlan, truncPrefix, '0', '2', '1'], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(rRes.error, undefined);
    assert.notEqual(rRes.status, 0);
    assert.match(rRes.stderr, /입력 RGB 크기가 부족|RuntimeError/);

    const pure = runPy(`
import json, importlib.util, numpy as np
spec = importlib.util.spec_from_file_location('hw60', r'${TOOL.replace(/\\/g, '\\\\')}')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

rot_tag = m._extract_rotation_deg({'tags': {'rotate': '90'}})
rot_sd = m._extract_rotation_deg({'side_data_list': [{'rotation': -90}]})

# GA4 결정적 단위 검증: ffprobe가 90도 회전 메타를 주면 probe_video가 표시 크기(h, w)로 뒤바꿔 반환해야 함
orig_co = m.subprocess.check_output
try:
  m.subprocess.check_output = lambda *a, **kw: json.dumps({'streams': [{
    'width': 160, 'height': 120, 'r_frame_rate': '24/1', 'duration': '0.75', 'nb_frames': '18',
    'side_data_list': [{'rotation': -90}],
  }]})
  pw, ph, _, _, pnf = m.probe_video(r'${dummy.replace(/\\/g, '\\\\')}')
finally:
  m.subprocess.check_output = orig_co

# GA4: 2px 고주파 줄무늬 +1px 이동(오프셋 8,10,11,12,13)은 정지로 오판하면 안 됨
xs = np.arange(420, dtype=np.float32)
row = 100.0 * ((xs % 2) == 0) + np.floor(xs / 8.0)
full = np.tile(row, (120, 1))
frames = [full[:, o:o+360] for o in (8, 10, 11, 12, 13)]
bk = m._analyze_span_block(0, 0, frames)

# GA6/r3: 24fps->60fps 총 프레임이 nf % 4 == 0,1,2,3 모두 int(nf*2.5+0.5)와 정확히 일치해야 함 (144->360, 145->363)
totals = {}
for nf_case in (142, 143, 144, 145):
  full_n = (nf_case - 1) // 4
  rem = (nf_case - 1) % 4
  s_out = full_n * 10
  if rem > 0:
    s_out += m._analyze_span_block(full_n, full_n * 4, [full[:, 0:360] for _ in range(rem + 1)])['n_out']
  f_hold = max(1, int(nf_case * 2.5 + 0.5) - s_out)
  totals[str(nf_case)] = s_out + f_hold

print(json.dumps({'rot_tag': rot_tag, 'rot_sd': rot_sd, 'pw': pw, 'ph': ph, 'pnf': pnf, 'frozen': bk['frozen'], 'totals': totals}))
    `);
    assert.equal(pure.rot_tag, 90);
    assert.equal(pure.rot_sd, -90);
    assert.equal(pure.pw, 120);
    assert.equal(pure.ph, 160);
    assert.equal(pure.pnf, 18);
    assert.equal(pure.frozen, false);
    assert.deepEqual(pure.totals, { '142': 355, '143': 358, '144': 360, '145': 363 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('nf % 4 != 1 영상(18프레임) plan이 파이프 오류 없이 꼬리 블록까지 보존하고, 회전 메타와 세로·2주기 verify도 정확하다', { skip: !HAS_FFMPEG && 'ffmpeg/ffprobe 없음' }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw60_test_'));
  try {
    const clip18 = path.join(tmpDir, 'clip18.mp4');
    const plan18 = path.join(tmpDir, 'plan18.json');
    const rot90 = path.join(tmpDir, 'rot90.mp4');
    const vert60 = path.join(tmpDir, 'vert60.mp4');

    // 1) 18프레임(4*4 + 1 + 꼬리 1프레임) 영상 생성 -> A1/GA2 검증
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=24:duration=0.75',
      '-frames:v', '18', ...TEST_VCODEC_ARGS, '-pix_fmt', 'yuv420p', clip18,
    ]);
    const pRes = spawnSync(PYTHON, [TOOL, 'plan', clip18, plan18], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(pRes.status, 0, pRes.stderr);
    const planObj = JSON.parse(fs.readFileSync(plan18, 'utf8'));
    assert.equal(planObj.nf, 18);
    assert.equal(planObj.blocks.length, 5);
    assert.equal(planObj.blocks[4].span_in, 1);
    const totalSpan = planObj.blocks.reduce((a, b) => a + b.span_in, 0);
    assert.equal(totalSpan + 1, 18);

    // 2) 90도 회전 메타데이터가 붙은 160x120 영상 -> FFmpeg가 회전 메타를 기록한 경우 probe_video가 표시 크기 120x160 반환 (GA4)
    const rotTry = spawnSync('ffmpeg', [
      '-v', 'error', '-y', '-display_rotation', '90', '-i', clip18, '-c', 'copy', rot90,
    ], { encoding: 'utf8' });
    if (rotTry.status !== 0) {
      execFileSync('ffmpeg', [
        '-v', 'error', '-y', '-i', clip18, '-c', 'copy', '-metadata:s:v:0', 'rotate=90', rot90,
      ]);
    }
    const rotDims = runPy(`
import json, importlib.util, subprocess
spec = importlib.util.spec_from_file_location('hw60', r'${TOOL.replace(/\\/g, '\\\\')}')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
raw = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', r'${rot90.replace(/\\/g, '\\\\')}'], text=True))
rot_deg = m._extract_rotation_deg(raw['streams'][0])
w, h, fps, dur, nf = m.probe_video(r'${rot90.replace(/\\/g, '\\\\')}')
a_silent = m.probe_audio_codec(r'${clip18.replace(/\\/g, '\\\\')}')
print(json.dumps({'rot_deg': rot_deg, 'w': w, 'h': h, 'nf': nf, 'a_silent': a_silent}))
    `);
    if (Math.abs(rotDims.rot_deg) % 180 === 90) {
      assert.equal(rotDims.w, 120);
      assert.equal(rotDims.h, 160);
    } else {
      assert.equal(rotDims.w, 160);
      assert.equal(rotDims.h, 120);
    }
    assert.equal(rotDims.a_silent, null);

    // 3) 세로 이동 60fps 영상(전반 5프레임 4px, 후반 5프레임 2px) 및 21프레임 2주기 기본 verify 정렬 (A3/GA7/GA3)
    const vcodecJson = JSON.stringify(TEST_VCODEC_ARGS);
    const verData = runPy(`
import json, importlib.util, subprocess, numpy as np
spec = importlib.util.spec_from_file_location('hw60', r'${TOOL.replace(/\\/g, '\\\\')}')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

vcodec = ${vcodecJson}
rng = np.random.default_rng(7)
H, W = 128, 128
canvas = rng.integers(0, 255, size=(420, W, 3), dtype=np.uint8)
p = subprocess.Popen([
  'ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
  '-s', f'{W}x{H}', '-r', '60', '-i', 'pipe:0',
  *vcodec, '-pix_fmt', 'yuv420p', r'${vert60.replace(/\\/g, '\\\\')}',
], stdin=subprocess.PIPE)
y = 200
for i in range(42):
  p.stdin.write(canvas[y:y+H].tobytes())
  step = 4 if (i % 10) < 5 else 2
  y -= step
p.stdin.close()
assert p.wait() == 0
res = m.verify_flatness(r'${vert60.replace(/\\/g, '\\\\')}', start_f=7)

v21 = r'${path.join(tmpDir, 'v21.mp4').replace(/\\/g, '\\\\')}'
rng2 = np.random.default_rng(11)
canvas2 = rng2.integers(0, 255, size=(H, 420, 3), dtype=np.uint8)
p2 = subprocess.Popen([
  'ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
  '-s', f'{W}x{H}', '-r', '60', '-i', 'pipe:0',
  *vcodec, '-pix_fmt', 'yuv420p', v21,
], stdin=subprocess.PIPE)
x = 200
for i in range(21):
  p2.stdin.write(canvas2[:, x:x+W].tobytes())
  step = 4 if i < 5 else 2
  x -= step
p2.stdin.close()
assert p2.wait() == 0
v21_res = m.verify_flatness(v21, start_f=120)
print(json.dumps({'vert': res, 'v21': v21_res}))
    `);
    assert.equal(verData.vert.start_f % 10, 0);
    assert.ok(verData.vert.ratio > 1.7 && verData.vert.ratio < 2.3, `expected vertical ratio~2.0, got ${verData.vert.ratio}`);
    assert.equal(verData.v21.start_f, 0);
    assert.ok(verData.v21.ratio > 1.35 && verData.v21.ratio < 1.65, `expected v21 ratio~1.5, got ${verData.v21.ratio}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

function loadTool() {
  return `
import json, importlib.util, subprocess, numpy as np
spec = importlib.util.spec_from_file_location('hw60', r'${TOOL.replace(/\\/g, '\\\\')}')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
`;
}

function spawnTool(args) {
  return spawnSync(PYTHON, [TOOL, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONUTF8: '1' },
  });
}

test('normalize_mode 별칭·기본값이 맞고, 잘못된 --모드/--셔터각/--셔터샘플/--그레인은 실행 전에 거부된다', () => {
  const data = runPy(`${loadTool()}
names = ['실사', 'shutter180', '24fps-shutter', 'CINEMA24', '순수24', 'pure24', '숏폼30', '3d60', '3d', '60fps', '30fps', '24fps']
out = {n: m.normalize_mode(n) for n in names}
bad = []
for fn in (lambda: m.normalize_mode('48fps'),
           lambda: m.resolve_mode_settings('cinema24', shutter_angle=400),
           lambda: m.resolve_mode_settings('cinema24', shutter_taps=0),
           lambda: m.resolve_mode_settings('cinema24', shutter_taps=18),
           lambda: m.resolve_mode_settings('cinema24', grain=21),
           lambda: m.resolve_mode_settings('cinema24', grain=-1)):
  try:
    fn(); bad.append(False)
  except ValueError:
    bad.append(True)
print(json.dumps({
  'aliases': out,
  'default': m.normalize_mode(None),
  'cinema': m.resolve_mode_settings(None),
  'pure24': m.resolve_mode_settings('24fps'),
  'short30': m.resolve_mode_settings('30fps'),
  'd3': m.resolve_mode_settings('3d'),
  'angle_only': m.resolve_mode_settings('24fps', shutter_angle=180),
  'grain_override': m.resolve_mode_settings('cinema24', grain=0)['grain'],
  'bad': bad,
}))
  `);
  assert.deepEqual(data.aliases, {
    '실사': 'cinema24', shutter180: 'cinema24', '24fps-shutter': 'cinema24', CINEMA24: 'cinema24',
    '순수24': '24fps', pure24: '24fps', '숏폼30': '30fps', '3d60': '60fps', '3d': '60fps',
    '60fps': '60fps', '30fps': '30fps', '24fps': '24fps',
  });
  assert.equal(data.default, 'cinema24');
  assert.deepEqual(data.cinema, { target_fps: 24, shutter_angle: 180.0, shutter_taps: 9, grain: 3, mode: 'cinema24' });
  assert.deepEqual(data.pure24, { target_fps: 24, shutter_angle: 0.0, shutter_taps: 1, grain: 0, mode: '24fps' });
  assert.deepEqual(data.short30, { target_fps: 30, shutter_angle: 0.0, shutter_taps: 1, grain: 2, mode: '30fps' });
  assert.deepEqual(data.d3, { target_fps: 60, shutter_angle: 0.0, shutter_taps: 1, grain: 0, mode: '60fps' });
  assert.equal(data.angle_only.shutter_taps, 9);
  assert.equal(data.grain_override, 0);
  assert.deepEqual(data.bad, [true, true, true, true, true, true]);

  const cases = [
    [['smooth', 'a.mp4', 'b.mp4', '--모드', 'bogus'], /지원하지 않는 모드|ValueError/],
    [['plan', 'a.mp4', 'p.json', '--모드', 'bogus'], /지원하지 않는 모드|ValueError/],
    [['smooth', 'a.mp4', 'b.mp4', '--셔터각', '400'], /--셔터각은 0~360|ValueError/],
    [['plan', 'a.mp4', 'p.json', '--셔터각', '-1'], /--셔터각은 0~360|ValueError/],
    [['smooth', 'a.mp4', 'b.mp4', '--셔터샘플', '0'], /--셔터샘플은 1~17|ValueError/],
    [['plan', 'a.mp4', 'p.json', '--셔터샘플', '18'], /--셔터샘플은 1~17|ValueError/],
    [['smooth', 'a.mp4', 'b.mp4', '--그레인', '99'], /--그레인은 0~20|ValueError/],
  ];
  for (const [args, re] of cases) {
    const res = spawnTool(args);
    assert.equal(res.error, undefined);
    assert.notEqual(res.status, 0, args.join(' '));
    assert.match(res.stderr, re, args.join(' '));
    assert.doesNotMatch(res.stderr, /입력 영상이 없습니다/, `인자 검증이 파일 확인보다 먼저여야 함: ${args.join(' ')}`);
  }
});

test('build_shutter_kernel 9탭 180도 가중치는 합 1.0·대칭·[0, 0.5] 범위이고, 0도/1탭은 항등이다', () => {
  const k = runPy(`${loadTool()}
du9, w9 = m.build_shutter_kernel(180.0, 9)
du2, w2 = m.build_shutter_kernel(180.0, 2)
bad = []
for a, t in ((-1, 9), (361, 9), (180, 0), (180, 18)):
  try:
    m.build_shutter_kernel(a, t); bad.append(False)
  except ValueError:
    bad.append(True)
print(json.dumps({
  'du9': du9, 'w9': w9, 'w2': w2, 'du2': du2,
  'zero': m.build_shutter_kernel(0.0, 9), 'one': m.build_shutter_kernel(180.0, 1),
  'full': m.build_shutter_kernel(360.0, 5)[0], 'bad': bad,
}))
  `);
  assert.equal(k.du9.length, 9);
  assert.equal(k.w9.length, 9);
  assert.ok(Math.abs(k.w9.reduce((a, b) => a + b, 0) - 1.0) < 1e-12);
  for (let i = 0; i < 9; i += 1) {
    assert.ok(Math.abs(k.w9[i] - k.w9[8 - i]) < 1e-12, 'weights symmetric');
    assert.ok(k.du9[i] >= 0 && k.du9[i] <= 0.5 + 1e-12);
  }
  assert.equal(k.du9[0], 0.0);
  assert.ok(Math.abs(k.du9[8] - 0.5) < 1e-12);
  assert.ok(Math.abs(k.w9[0] - 0.0625) < 1e-12);
  assert.ok(Math.abs(k.w9[4] - 0.125) < 1e-12);
  assert.deepEqual(k.w2, [0.5, 0.5]);
  assert.deepEqual(k.du2, [0.0, 0.5]);
  assert.deepEqual(k.zero, [[0.0], [1.0]]);
  assert.deepEqual(k.one, [[0.0], [1.0]]);
  assert.ok(Math.abs(k.full[4] - 1.0) < 1e-12);
  assert.deepEqual(k.bad, [true, true, true, true]);
});

test('합성 2샷 영상(오프그리드 f12->f13 하드컷, f13==f14 정지)의 plan이 컷을 넘지 않고 4k 격자와 총 프레임을 지킨다', { skip: !HAS_FFMPEG && 'ffmpeg/ffprobe 없음' }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw60_cut_'));
  try {
    const clip = path.join(tmpDir, 'two_shot.mp4');
    const vcodecJson = JSON.stringify(TEST_VCODEC_ARGS);
    runPy(`${loadTool()}
vcodec = ${vcodecJson}
H, W = 120, 160
yy, xx = np.mgrid[0:H, 0:W + 400].astype(np.float32)
texA = 65 + 40 * (np.sin(xx / 7.0) * 0.5 + np.sin(yy / 11.0) * 0.3 + np.sin((xx + yy) / 13.0) * 0.2)
texB = 190 + 40 * (np.sin(xx / 9.0 + 1) * 0.5 + np.sin(yy / 5.0) * 0.3 + np.sin((xx - yy) / 17.0) * 0.2)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24',
  '-i', 'pipe:0', *vcodec, '-pix_fmt', 'yuv420p', r'${clip.replace(/\\/g, '\\\\')}'], stdin=subprocess.PIPE)
x = 0
for i in range(30):
  tex = texA if i < 13 else texB
  if i == 13:
    x = 0
  elif i > 0 and i % 4 != 2:
    x += 3   # 글로벌 (4k+1)->(4k+2)는 HappyWan 정지 쌍이라 이동 없음(f13==f14 포함)
  fr = tex[:, x:x + W]
  p.stdin.write(np.repeat(fr[:, :, None], 3, axis=2).clip(0, 255).astype(np.uint8).tobytes())
p.stdin.close()
assert p.wait() == 0
print(json.dumps({'ok': True}))
    `);

    const plans = {};
    for (const [key, extra] of [['cinema24', ['--모드', 'cinema24']], ['60fps', ['--모드', '60fps']], ['30fps', ['--모드', '30fps']], ['nocut', ['--컷분할안함']]]) {
      const pj = path.join(tmpDir, `plan_${key}.json`);
      const res = spawnTool(['plan', clip, pj, ...extra]);
      assert.equal(res.status, 0, res.stderr);
      plans[key] = JSON.parse(fs.readFileSync(pj, 'utf8'));
    }
    const nf = plans.cinema24.nf;
    assert.equal(nf, 30);

    for (const key of ['cinema24', '60fps', '30fps']) {
      const pl = plans[key];
      assert.deepEqual(pl.cuts, [13], key);
      assert.equal(pl.n_shots, 2, key);
      assert.equal(pl.n_blks, pl.blocks.length, key);
      for (const bk of pl.blocks) {
        assert.ok(!(bk.src_start <= 12 && bk.src_start + bk.span_in >= 13), `${key} 블록 ${bk.b}가 12->13 컷을 가로지름`);
        assert.ok(bk.span_in <= 4, key);
      }
      const shotB = pl.blocks.find((bk) => bk.src_start === 13);
      assert.ok(shotB, key);
      assert.equal(shotB.span_in, 3, key);
      assert.equal(shotB.frozen, true, `${key} f13==f14 정지 판정`);
      assert.deepEqual(shotB.offsets, [0, 2, 3], key);
      const after = pl.blocks.filter((bk) => bk.src_start > 13);
      assert.ok(after.length > 0 && after.every((bk) => bk.src_start % 4 === 0), `${key} 샷 B 이후 블록은 4k 정렬`);
      assert.equal(after[0].src_start, 16, key);
      // 샷 A 끝(f12)과 전체 끝에만 end_hold가 있고 합계가 total_out_frames와 같다.
      const holds = pl.blocks.filter((bk) => bk.end_hold > 0).map((bk) => bk.src_start + bk.span_in);
      assert.deepEqual(holds, [12, 29], key);
      const total = pl.blocks.reduce((a, bk) => a + bk.n_out + bk.end_hold, 0);
      assert.equal(total, pl.total_out_frames, key);
      assert.equal(pl.final_hold, pl.blocks[pl.blocks.length - 1].end_hold, key);
    }
    assert.equal(plans.cinema24.mode, 'cinema24');
    assert.equal(plans.cinema24.target_fps, 24);
    assert.equal(plans.cinema24.shutter_angle, 180);
    assert.equal(plans.cinema24.shutter_taps, 9);
    assert.equal(plans.cinema24.total_out_frames, nf);
    // 컷은 원본과 같은 출력 프레임 번호(13)에서 시작한다.
    const shotAOut = plans.cinema24.blocks.filter((bk) => bk.shot === 0).reduce((a, bk) => a + bk.n_out + bk.end_hold, 0);
    assert.equal(shotAOut, 13);
    assert.equal(plans['60fps'].target_fps, 60);
    assert.equal(plans['60fps'].shutter_taps, 1);
    assert.equal(plans['60fps'].total_out_frames, Math.floor(nf * 2.5 + 0.5));
    assert.equal(plans['30fps'].total_out_frames, Math.floor(nf * 1.25 + 0.5));

    assert.deepEqual(plans.nocut.cuts, []);
    assert.equal(plans.nocut.n_shots, 1);
    assert.ok(plans.nocut.blocks.every((bk) => bk.src_start % 4 === 0));
    assert.equal(plans.nocut.total_out_frames, nf);

    // 순수 함수: is_hard_cut과 1프레임 샷(span_in=0) 블록
    const pure = runPy(`${loadTool()}
rng = np.random.default_rng(3)
yy, xx = np.mgrid[0:90, 0:120].astype(np.float32)
dark = 60 + 30 * np.sin(xx / 6.0)
bright = 190 + 30 * np.sin(yy / 5.0)
moved = 60 + 30 * np.sin((xx + 3) / 6.0)
z = m._analyze_span_block(5, 13, [dark])
print(json.dumps({
  'cut': m.is_hard_cut(dark, bright),
  'motion': m.is_hard_cut(dark, moved),
  'zero': {k: z[k] for k in ('span_in', 'n_out', 'frozen', 'offsets', 'pos', 'dx', 'dy', 'tot_cam')},
  'n_out24': [m.block_n_out(s, 24) for s in range(5)],
  'n_out30': [m.block_n_out(s, 30) for s in range(5)],
  'n_out60': [m.block_n_out(s, 60) for s in range(5)],
}))
    `);
    assert.equal(pure.cut, true);
    assert.equal(pure.motion, false);
    assert.deepEqual(pure.zero, { span_in: 0, n_out: 0, frozen: false, offsets: [0], pos: [0.0, 1.0], dx: [], dy: [], tot_cam: 0.0 });
    assert.deepEqual(pure.n_out24, [0, 1, 2, 3, 4]);
    assert.deepEqual(pure.n_out30, [0, 1, 2, 4, 5]);
    assert.deepEqual(pure.n_out60, [0, 3, 5, 8, 10]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('verify_flatness가 24fps 출력을 주기 4로 재고, 등속 영상은 정지 0·4프레임 정지 영상은 정지를 잡는다', { skip: !HAS_FFMPEG && 'ffmpeg/ffprobe 없음' }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw60_v24_'));
  try {
    const even = path.join(tmpDir, 'even24.mp4');
    const stut = path.join(tmpDir, 'stutter24.mp4');
    const vcodecJson = JSON.stringify(TEST_VCODEC_ARGS);
    const res = runPy(`${loadTool()}
vcodec = ${vcodecJson}
H, W = 128, 128
rng = np.random.default_rng(5)
canvas = rng.integers(0, 255, size=(H, 600, 3), dtype=np.uint8)
def write(path, frozen):
  p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24',
    '-i', 'pipe:0', *vcodec, '-pix_fmt', 'yuv420p', path], stdin=subprocess.PIPE)
  x = 0
  for i in range(48):
    if i > 0 and not (frozen and i % 4 == 2):
      x += 3
    p.stdin.write(canvas[:, x:x + W].tobytes())
  p.stdin.close()
  assert p.wait() == 0
write(r'${even.replace(/\\/g, '\\\\')}', False)
write(r'${stut.replace(/\\/g, '\\\\')}', True)
a = m.verify_flatness(r'${even.replace(/\\/g, '\\\\')}', start_f=6)
b = m.verify_flatness(r'${stut.replace(/\\/g, '\\\\')}', start_f=6)
for r in (a, b):
  r.pop('mags')
print(json.dumps({'even': a, 'stut': b}))
    `);
    for (const r of [res.even, res.stut]) {
      assert.equal(r.cycle, 4);
      assert.equal(r.start_f % 4, 0);
      for (const k of ['min_l1', 'med_l1', 'stutter_cnt', 'l1_cv', 'phase_ratio', 'std']) assert.equal(typeof r[k], 'number', k);
    }
    assert.equal(res.even.start_f, 4);
    assert.equal(res.even.stutter_cnt, 0);
    assert.ok(res.even.min_l1 > 0.35);
    assert.ok(Math.abs(res.even.mean - 3.0) < 0.3, `expected ~3px/frame, got ${res.even.mean}`);
    assert.ok(res.even.phase_ratio < 1.2, `even phase_ratio ${res.even.phase_ratio}`);
    assert.ok(res.stut.stutter_cnt >= 5, `stutter_cnt ${res.stut.stutter_cnt}`);
    assert.ok(res.stut.phase_ratio > 5, `stutter phase_ratio ${res.stut.phase_ratio}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('드리미나 판의 ffprobe 값(r_frame_rate 60/1)을 실제 초당 24장으로 읽고, avg_frame_rate가 없거나 0/0이면 r_frame_rate를 쓴다', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw60_rate_'));
  try {
    const dummy = path.join(tmpDir, 'dummy.mp4');
    fs.writeFileSync(dummy, 'x');
    const got = runPy(`${loadTool()}
base = {'width': 720, 'height': 1280}
cases = {
  'dreamina': {'r_frame_rate': '60/1', 'avg_frame_rate': '7260/301', 'duration': '5.016667', 'nb_frames': '121'},
  'dreamina_no_nb': {'r_frame_rate': '60/1', 'avg_frame_rate': '7260/301', 'duration': '5.016667'},
  'cfr24': {'r_frame_rate': '24/1', 'avg_frame_rate': '24/1', 'duration': '5.041667', 'nb_frames': '121'},
  'cfr30': {'r_frame_rate': '30/1', 'avg_frame_rate': '30/1', 'duration': '5', 'nb_frames': '150'},
  'cfr60': {'r_frame_rate': '60/1', 'avg_frame_rate': '60/1', 'duration': '5', 'nb_frames': '300'},
  'avg_zero': {'r_frame_rate': '24/1', 'avg_frame_rate': '0/0', 'duration': '5', 'nb_frames': '120'},
  'avg_missing': {'r_frame_rate': '30000/1001', 'duration': '5', 'nb_frames': '150'},
}
out = {}
orig_co = m.subprocess.check_output
try:
  for name, st in cases.items():
    m.subprocess.check_output = lambda *a, _st=st, **kw: json.dumps({'streams': [{**base, **_st}]})
    _, _, fps, _, nf = m.probe_video(r'${dummy.replace(/\\/g, '\\\\')}')
    out[name] = [round(fps, 2), nf, m.verify_cycle(fps)]
finally:
  m.subprocess.check_output = orig_co
print(json.dumps(out))
    `);
    assert.deepEqual(got, {
      dreamina: [24.12, 121, 4],
      dreamina_no_nb: [24.12, 121, 4],
      cfr24: [24, 121, 4],
      cfr30: [30, 150, 5],
      cfr60: [60, 300, 10],
      avg_zero: [24, 120, 4],
      avg_missing: [29.97, 150, 5],
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('24장을 60Hz 눈금에 적은 판을 plan과 verify가 장을 겹치지 않고 읽어 등속은 정지 0, 4프레임 정지는 정지로 잡는다', { skip: !HAS_FFMPEG && 'ffmpeg/ffprobe 없음' }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hw60_grid60_'));
  try {
    const even = path.join(tmpDir, 'even_grid60.mp4');
    const stut = path.join(tmpDir, 'stutter_grid60.mp4');
    const res = runPy(`${loadTool()}
vcodec = ${JSON.stringify(TEST_VCODEC_ARGS)}
H, W = 128, 128
rng = np.random.default_rng(5)
canvas = rng.integers(0, 255, size=(H, 600, 3), dtype=np.uint8)
def write(path, frozen):
  # 드리미나 판처럼 장 간격이 50ms와 33ms를 오가도록 시각만 1/60초 눈금에 반올림한다.
  p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24',
    '-i', 'pipe:0', '-vf', 'settb=1/60,setpts=round(N*2.5)', '-fps_mode', 'passthrough', '-enc_time_base', '1/60',
    '-video_track_timescale', '15360', *vcodec, '-pix_fmt', 'yuv420p', path], stdin=subprocess.PIPE)
  x = 0
  for i in range(48):
    if i > 0 and not (frozen and i % 4 == 2):
      x += 3
    p.stdin.write(canvas[:, x:x + W].tobytes())
  p.stdin.close()
  assert p.wait() == 0
out = {}
for name, path, frozen in (('even', r'${even.replace(/\\/g, '\\\\')}', False), ('stut', r'${stut.replace(/\\/g, '\\\\')}', True)):
  write(path, frozen)
  raw = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', path], text=True))['streams'][0]
  plan = m.pass1_plan(path, path + '.plan.json', split_cuts=False)   # 잡음 무늬라 컷 나누기는 끈다(그 판정은 위 2샷 시험이 본다)
  ver = m.verify_flatness(path, start_f=6)
  ver.pop('mags')
  out[name] = {'r': raw['r_frame_rate'], 'nf': plan['nf'], 'total': plan['total_out_frames'], 'spans': sum(b['span_in'] for b in plan['blocks']),
               'frozen': sum(1 for b in plan['blocks'] if b['frozen']), 'blks': plan['n_blks'], 'ver': ver}
print(json.dumps(out))
    `);
    for (const r of [res.even, res.stut]) {
      assert.equal(r.r, '60/1', '시험 영상이 드리미나 판처럼 60fps로 적혀 있어야 한다');
      assert.equal(r.nf, 48);
      assert.equal(r.total, 48);
      assert.equal(r.spans + 1, 48);
      assert.equal(r.ver.cycle, 4);
      assert.equal(r.ver.start_f, 4);
    }
    assert.equal(res.even.frozen, 0);
    assert.equal(res.even.ver.stutter_cnt, 0);
    assert.ok(Math.abs(res.even.ver.mean - 3.0) < 0.3, `장마다 3px이어야 함: ${res.even.ver.mean}`);
    assert.ok(res.even.ver.phase_ratio < 1.2, `등속 위상비 ${res.even.ver.phase_ratio}`);
    assert.ok(res.stut.frozen >= res.stut.blks - 1, `정지 블록 ${res.stut.frozen}/${res.stut.blks}`);
    assert.ok(res.stut.ver.stutter_cnt >= 5, `정지 ${res.stut.ver.stutter_cnt}`);
    assert.ok(res.stut.ver.phase_ratio > 5, `정지 위상비 ${res.stut.ver.phase_ratio}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
