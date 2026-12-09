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
