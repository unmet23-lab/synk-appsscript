// VFX 파이프라인(블렌더 패스 → 애프터이펙트 조립) 시험. 실제 AE · 블렌더 없이 전부 통과해야 한다.
//   node --test tests/vfx_파이프라인.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  blenderToAeVec, blenderToAePosition, blenderCameraToAeOrientation, aeOrientationFromAxes, aeRotationMatrix,
  horizontalFilmMm, aeZoomPx, projectAe, projectBlender, jsLiteral, buildJsx, validateJsx, loadContext,
  samplePlan, detectAfterEffects, aerenderArgs, buildJsxData, anchorTrack, VfxError, parseArgs,
  ADOBE_FONT_RE, normalizeAssembleOpts, assemble,
} from '../tools/vfx/에펙_조립.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(REPO, 'tools', 'vfx', '에펙_조립.mjs');
const PY = path.join(REPO, 'tools', 'vfx', '블렌더_패스내보내기.py');
const near = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} ≠ ${b}`);
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `synk-vfx-${name}-`));
const hasFfmpeg = spawnSync('ffmpeg', ['-hide_banner', '-version'], { windowsHide: true }).status === 0;
const python = ['python', 'python3', 'py'].find((p) => spawnSync(p, ['--version'], { windowsHide: true }).status === 0) || null;

// ── 작은 PNG 작성기(시험용 프레임) ──
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, channels, pixel) {
  const colorType = channels === 4 ? 6 : 0;
  const raw = Buffer.alloc((w * channels + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const px = pixel(x, y); for (let c = 0; c < channels; c++) raw[y * (w * channels + 1) + 1 + x * channels + c] = px[c]; }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = colorType;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ── 블렌더 카메라 흉내: 표적을 보는 회전 행렬(열 = 로컬 X · Y · Z) ──
const sub = (a, b) => a.map((x, i) => x - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
function lookAt(loc, target, roll = 0) {
  const f = norm(sub(target, loc));
  let x = norm(cross(f, [0, 0, 1]));
  let z = f.map((v) => -v);
  let y = cross(z, x);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll); [x, y] = [x.map((v, i) => c * v + s * y[i]), y.map((v, i) => -s * x[i] + c * v)]; }
  return [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];
}
function eulerXYZ(rx, ry, rz) { // 블렌더 XYZ 오일러 → 회전 행렬 Rz·Ry·Rx
  const [a, b, c] = [rx, ry, rz];
  const Rx = [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const Ry = [[Math.cos(b), 0, Math.sin(b)], [0, 1, 0], [-Math.sin(b), 0, Math.cos(b)]];
  const Rz = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  const mm = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s, _x, k) => s + A[i][k] * B[k][j], 0)));
  return mm(mm(Rz, Ry), Rx);
}

/** 패스 폴더 가짜: 블렌더 내보내기와 같은 꼴의 manifest · camera.json · PNG를 만든다. */
function makeFixture(dir, { frames = 4, W = 64, H = 112, fps = 24, depth = true, mask = true, pxPerM = 100 } = {}) {
  const passes = {};
  const listing = (name, channels, pixel) => {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    const files = [];
    for (let f = 1; f <= frames; f++) {
      const rel = `${name}/frame_${String(f).padStart(4, '0')}.png`;
      fs.writeFileSync(path.join(dir, rel), png(W, H, channels, (x, y) => pixel(x, y, f)));
      files.push(rel);
    }
    passes[name] = { dir: name, pattern: 'frame_####.png', firstFile: files[0], files, bitDepth: 8 };
  };
  listing('beauty', 4, (x, y, f) => { const d = Math.hypot(x - W / 2, y - H / 2); return d < W / 4 + f ? [255, 200, 120, 255] : [0, 0, 0, 0]; });
  if (depth) listing('depth', 1, (x, y) => [Math.round((255 * y) / H)]);
  if (mask) listing('mask', 1, (x, y) => [Math.hypot(x - W / 2, y - H / 2) < W / 4 ? 255 : 0]);
  const target = [0, 0, 1.15];
  const anchors = { AE_Title: [0, 0, 2.35], AE_Logo: [0, 0, 0.12] };
  const film = horizontalFilmMm(36, 24, 'AUTO', W, H);
  const camFrames = [];
  for (let f = 1; f <= frames; f++) {
    const t = (f - 1) / Math.max(1, frames - 1);
    const ang = (-90 + 180 * t) * Math.PI / 180;
    const loc = [5 * Math.sin(ang), -5 * Math.cos(ang), 0.35 + 3 * t];
    const rot3 = lookAt(loc, target);
    const lens = 35 + 35 * t;
    const fr = { frame: f, timeSec: (f - 1) / fps, location: loc, rotationDeg: [0, 0, 0], aePosition: blenderToAePosition(loc, W, H, pxPerM), aeOrientation: blenderCameraToAeOrientation(rot3), focalLengthMm: lens, aeZoomPx: aeZoomPx(lens, film, W), fovDeg: 0, anchorsScreenPx: {}, anchorsAePos: {} };
    for (const [n, p] of Object.entries(anchors)) {
      const s = projectBlender({ location: loc, rot3, focalMm: lens, filmWmm: film }, p, W, H);
      fr.anchorsScreenPx[n] = [s.x, s.y];
      fr.anchorsAePos[n] = blenderToAePosition(p, W, H, pxPerM);
    }
    camFrames.push(fr);
  }
  const camera = { version: 1, fps, width: W, height: H, frameStart: 1, frameEnd: frames, sensorWidthMm: 36, sensorFit: 'AUTO', unitScalePxPerM: pxPerM, frames: camFrames, anchors: Object.entries(anchors).map(([name, p]) => ({ name, worldPos: p, aePos: blenderToAePosition(p, W, H, pxPerM), animated: false })) };
  const manifest = { version: 1, width: W, height: H, fps, frameStart: 1, frameEnd: frames, frameCount: frames, passes, camera: 'camera.json', renderSeconds: { total: 0 } };
  fs.writeFileSync(path.join(dir, 'camera.json'), JSON.stringify(camera));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  return { camera, manifest };
}

function writePlan(dir, mutate = (p) => p) {
  const plan = samplePlan();
  const file = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(file, JSON.stringify(mutate(plan) ?? plan));
  return file;
}

function runCli(args, env = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_AE_ROOT: tmp('noae'), SYNK_AE_DIR: '', ...env }, timeout: 120000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// ───────────────────────────── 좌표 변환 ─────────────────────────────
test('좌표: 블렌더 원점은 컴프 가운데, 위(+Z)는 AE −Y, 앞(+Y)은 AE +Z', () => {
  assert.deepEqual(blenderToAePosition([0, 0, 0], 1080, 1920), [540, 960, 0]);
  assert.deepEqual(blenderToAePosition([1, 0, 0], 1080, 1920), [640, 960, 0]);
  assert.deepEqual(blenderToAePosition([0, 0, 1], 1080, 1920), [540, 860, 0]);
  assert.deepEqual(blenderToAePosition([0, 2, 0], 1080, 1920, 50), [540, 960, 100]);
});

test('좌표: 축 바꿈은 행렬식 +1인 회전이라 모양이 거울처럼 뒤집히지 않는다', () => {
  const M = [blenderToAeVec([1, 0, 0]), blenderToAeVec([0, 1, 0]), blenderToAeVec([0, 0, 1])];
  const det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  assert.equal(det, 1);
});

test('좌표: 대표 카메라 방향이 AE Orientation 값으로 정확히 바뀐다', () => {
  // 블렌더 정면 카메라(X 90°)는 +Y를 본다 → AE 기본 카메라(+Z를 봄) = [0, 0, 0]
  assert.deepEqual(blenderCameraToAeOrientation(eulerXYZ(Math.PI / 2, 0, 0)).map((v) => Math.round(v * 1e4) / 1e4 + 0), [0, 0, 0]);
  // 회전 없는 블렌더 카메라는 아래(−Z)를 본다 → AE에서 +Y(아래)를 보려면 X −90°
  const down = blenderCameraToAeOrientation(eulerXYZ(0, 0, 0));
  near(down[0], -90, 1e-6, 'down X'); near(down[1], 0, 1e-6); near(down[2], 0, 1e-6);
  // 정면에서 Z로 90° 돌면(왼쪽 +X에서 −X를 봄) AE에서는 Y축 −90°
  const side = blenderCameraToAeOrientation(eulerXYZ(Math.PI / 2, 0, Math.PI / 2));
  near(side[0], 0, 1e-6); near(side[1], -90, 1e-6, 'side Y'); near(side[2], 0, 1e-6);
});

test('좌표: 오리엔테이션 분해 → 다시 조립하면 같은 회전 행렬(짐벌락 포함)', () => {
  const cases = [[10, 20, 30], [-75, 40, -120], [33, 90, 0], [-20, -90, 0], [179, 1, -179]];
  for (const o of cases) {
    const R = aeRotationMatrix(o);
    const col = (j) => [R[0][j], R[1][j], R[2][j]];
    const back = aeRotationMatrix(aeOrientationFromAxes(col(0), col(1), col(2)));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) near(back[i][j], R[i][j], 1e-6, `${o}`);
  }
});

test('좌표: 무작위 카메라 300개에서 블렌더 투영과 AE 카메라 투영이 같은 픽셀에 떨어진다', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let checked = 0;
  for (let i = 0; i < 300; i++) {
    const [W, H] = rnd() < 0.5 ? [1080, 1920] : [1920, 1080];
    const loc = [rnd() * 16 - 8, rnd() * 16 - 8, rnd() * 6];
    const target = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2];
    const rot3 = lookAt(loc, target, (rnd() - 0.5) * 1.2);
    const lens = 18 + rnd() * 100, fit = ['AUTO', 'HORIZONTAL', 'VERTICAL'][i % 3];
    const film = horizontalFilmMm(36, 24, fit, W, H);
    const point = target.map((v) => v + (rnd() - 0.5) * 1.5);
    const b = projectBlender({ location: loc, rot3, focalMm: lens, filmWmm: film }, point, W, H);
    const a = projectAe({ aePosition: blenderToAePosition(loc, W, H), aeOrientation: blenderCameraToAeOrientation(rot3), aeZoomPx: aeZoomPx(lens, film, W) }, blenderToAePosition(point, W, H), W, H);
    if (!b) { assert.equal(a, null); continue; }
    near(a.x, b.x, 1e-3, `x #${i}`); near(a.y, b.y, 1e-3, `y #${i}`);
    checked++;
  }
  assert.ok(checked > 250);
});

test('좌표: AUTO 센서는 세로 영상에서 sensor_width를 세로에 쓴다(AE Zoom 계산)', () => {
  near(horizontalFilmMm(36, 24, 'AUTO', 1920, 1080), 36);
  near(horizontalFilmMm(36, 24, 'AUTO', 1080, 1920), 20.25);
  near(horizontalFilmMm(36, 24, 'VERTICAL', 1080, 1920), 13.5);
  near(aeZoomPx(35, 20.25, 1080), 1866.666667, 1e-5);
});

test('좌표: 파이썬 내보내기 모듈의 변환이 JS와 같은 값을 낸다', { skip: !python && 'python 없음' }, () => {
  const mats = [eulerXYZ(1.2, -0.3, 2.1), lookAt([3, -4, 1], [0, 0, 1.2], 0.4), eulerXYZ(0, 0, 0), eulerXYZ(Math.PI / 2, Math.PI / 2, 0)];
  const code = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("vfxpass", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
mats = json.loads(sys.argv[2])
print(json.dumps({"ori": [m.blender_camera_to_ae_orientation(r) for r in mats], "pos": m.blender_to_ae_position([1.5, -2, 0.7], 1080, 1920, 100),
  "film": m.horizontal_film_mm(36, 24, "AUTO", 1080, 1920), "zoom": m.ae_zoom_px(50, 20.25, 1080), "res": m.parse_resolution("540x960"), "inBlender": m.IN_BLENDER}))`;
  const r = spawnSync(python, ['-c', code, PY, JSON.stringify(mats)], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  const py = JSON.parse(r.stdout);
  assert.equal(py.inBlender, false);
  mats.forEach((m, i) => blenderCameraToAeOrientation(m).forEach((v, k) => near(py.ori[i][k], v, 1e-5, `ori ${i}`)));
  blenderToAePosition([1.5, -2, 0.7], 1080, 1920, 100).forEach((v, k) => near(py.pos[k], v, 1e-9));
  near(py.film, 20.25); near(py.zoom, aeZoomPx(50, 20.25, 1080), 1e-6);
  assert.deepEqual(py.res, [540, 960]);
});

test('파이썬: 컴파일되고, --명령만은 블렌더를 띄우지 않고 백그라운드 명령을 보여 준다', { skip: !python && 'python 없음' }, () => {
  const c = spawnSync(python, ['-m', 'py_compile', PY], { encoding: 'utf8', windowsHide: true });
  assert.equal(c.status, 0, c.stderr);
  const out = tmp('pycmd');
  const r = spawnSync(python, [PY, '--샘플', '--밖', out, '--해상도', '540x960', '--프레임수', '24', '--명령만', '--블렌더', 'C:/없는/blender.exe'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.command.slice(1, 3), ['-b', '--factory-startup']);
  assert.ok(j.command.includes('--python-exit-code'));
  const tail = j.command.slice(j.command.indexOf('--') + 1);
  assert.ok(tail.includes('--샘플') && tail.includes('540x960'));
  assert.equal(tail[tail.indexOf('--밖') + 1], path.resolve(out));
  assert.ok(!tail.includes('--명령만') && !tail.includes('--블렌더'));
  const both = spawnSync(python, [PY, '--샘플', '--장면', 'a.blend', '--밖', out, '--명령만'], { encoding: 'utf8', windowsHide: true });
  assert.notEqual(both.status, 0, '--샘플과 --장면은 함께 못 쓴다');
});

// ───────────────────────────── JSX 생성 ─────────────────────────────
test('이스케이프: 따옴표 · 역슬래시 · 줄바꿈 · </script> · 한글 · U+2028이 ES3 리터럴로 안전하게 왕복한다', () => {
  const v = { t: 'He said "hi" \\ path C:\\x\n둘째 줄 </script> \u2028 끝 */ /*', n: [1.5, -0], k: null };
  const lit = jsLiteral(v);
  assert.ok(!/[^\x00-\x7e]/.test(lit), '비ASCII 없음');
  assert.ok(!lit.includes('<') && !lit.includes('*/'), '< 와 */ 없음');
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext(`(${lit})`))), JSON.parse(JSON.stringify(v)));
});

test('JSX: 필수 단계(대화상자 막기 · 시퀀스 임포트 · 카메라 키 · Glow · Lens Blur · 저장 · 대기열 · 닫기)가 다 들어간다', () => {
  const dir = tmp('jsx');
  makeFixture(path.join(dir, 'pass'), { frames: 5 });
  const ctx = loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  const jsx = buildJsx(ctx);
  for (const needle of ['app.beginSuppressDialogs()', 'app.endSuppressDialogs(false)', 'io.sequence = true', 'AlphaMode.STRAIGHT', '"ADBE Glo2"', '"ADBE Camera Lens Blur"', 'depthLayer.index', 'addCamera(', 'AutoOrientType.NO_AUTO_ORIENT', 'cPos.setValuesAtTimes(DATA.cam.times, DATA.cam.pos)', 'cOri.setValuesAtTimes(', 'cZoom.setValuesAtTimes(', 'addNull(', 'addText(', 'tl.parent = parentNull', 'BlendingMode.ADD', 'MaskMode.SUBTRACT', 'motionBlur = true', 'proj.renderQueue.items.add(main)', 'proj.save(', 'CloseOptions.DO_NOT_SAVE_CHANGES', 'app.quit()']) {
    assert.ok(jsx.includes(needle), `없음: ${needle}`);
  }
  assert.ok(jsx.indexOf('app.beginSuppressDialogs()') < jsx.indexOf('app.newProject()'), '대화상자를 먼저 막는다');
  assert.ok(jsx.indexOf('proj.save(') < jsx.indexOf('CloseOptions.DO_NOT_SAVE_CHANGES'), '저장 뒤에 닫는다');
  const v = validateJsx(jsx);
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.equal(v.data.cam.times.length, 5);
  assert.deepEqual(v.data.cam.pos[2], ctx.camera.frames[2].aePosition.map((x) => Math.round(x * 1e6) / 1e6));
  assert.deepEqual(v.data.cam.ori[4], ctx.camera.frames[4].aeOrientation);
  assert.equal(v.data.paths.beauty, path.join(dir, 'pass', 'beauty', 'frame_0001.png').replace(/\\/g, '/'));
  assert.equal(v.data.comp.duration, 5 / 24);
});

test('JSX: 자막에 위험한 글자가 있어도 구문이 깨지지 않고 원문 그대로 전달된다', () => {
  const dir = tmp('jsxesc');
  makeFixture(path.join(dir, 'pass'));
  const evil = 'PULSE "펄스"\n\\ end */ </script> \');app.quit();(\'';
  const planPath = writePlan(dir, (p) => { p.texts = [{ anchor: 'AE_Title', text: evil }]; p.comp.name = 'PULSE "따옴표" 컴프'; return p; });
  const ctx = loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, '출력 폴더') });
  const v = validateJsx(buildJsx(ctx));
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.equal(v.data.texts[0].text, evil);
  assert.equal(v.data.comp.name, 'PULSE "따옴표" 컴프');
  assert.ok(v.data.paths.aep.endsWith('/출력 폴더/PULSE "따옴표" 컴프.aep'));
});

test('JSX: 효과를 끄면 그 효과 코드가 실행되지 않고, depth가 없으면 Lens Blur를 요구하지 않는다', () => {
  const dir = tmp('jsxoff');
  makeFixture(path.join(dir, 'pass'), { depth: false, mask: false });
  const planPath = writePlan(dir, (p) => { for (const k of Object.keys(p.effects)) p.effects[k].enabled = false; return p; });
  const ctx = loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.deepEqual(ctx.effects, {});
  const d = buildJsxData(ctx);
  assert.equal(d.paths.depth, null);
  assert.equal(d.paths.mask, null);
  assert.ok(ctx.warnings.some((w) => w.includes('depth')));
  assert.equal(validateJsx(buildJsx(ctx)).ok, true);
});

test('JSX: 속도 램프 비율 키가 초로 바뀌고 컴프 길이 안에 든다', () => {
  const dir = tmp('ramp');
  makeFixture(path.join(dir, 'pass'), { frames: 48 });
  const planPath = writePlan(dir, (p) => { p.effects.speedRamp.enabled = true; return p; });
  const ctx = loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  const last = 47 / 24;
  assert.deepEqual(ctx.effects.speedRamp.keys.map((k) => k.atSec), [0, 0.35 * last, 0.75 * last, last].map((x) => Math.round(x * 1e6) / 1e6));
  assert.ok(buildJsx(ctx).includes('innerLayer.timeRemapEnabled = true'));
});

test('정적 검사: 필수 단계 누락 · ES3 밖 문법 · 구문 오류를 잡는다', () => {
  const dir = tmp('val');
  makeFixture(path.join(dir, 'pass'));
  const jsx = buildJsx(loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') }));
  assert.ok(validateJsx(jsx.replace('app.beginSuppressDialogs();', '')).errors.some((e) => e.includes('대화상자 막기')));
  assert.ok(validateJsx(jsx.replace('var warnings = [];', 'let warnings = [];')).errors.some((e) => e.includes('let')));
  assert.ok(validateJsx(jsx.replace('var warnings = [];', 'var warnings = [].map(x => x);')).errors.some((e) => e.includes('화살표')));
  assert.ok(validateJsx(jsx.replace('var warnings = [];', 'var warnings = [;')).errors.some((e) => e.includes('구문')));
  // 문자열 안의 => 나 let 은 문법 위반이 아니다
  assert.equal(validateJsx(jsx.replace('var warnings = [];', 'var warnings = ["a => b", "let it"];')).ok, true);
});

// ───────────────────────────── 검증 오류 ─────────────────────────────
test('검증: manifest.json이 없으면 무엇이 없는지 말하고 멈춘다', () => {
  const dir = tmp('nomani');
  fs.mkdirSync(path.join(dir, 'pass'));
  assert.throws(() => loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: dir }), (e) => e instanceof VfxError && /manifest\.json 파일이 없습니다/.test(e.message));
});

test('검증: 잘못된 계획의 문제를 한꺼번에 모아 알려 준다', () => {
  const dir = tmp('badplan');
  makeFixture(path.join(dir, 'pass'), { depth: false });
  const planPath = writePlan(dir, (p) => {
    p.version = 2; p.comp.width = 999; p.effects.bloom = { enabled: true }; p.effects.glow.threshold = 300;
    p.texts.push({ anchor: 'AE_없는앵커', text: '' }); p.output.file = 'out.gif';
    return p;
  });
  try { loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: dir }); assert.fail('통과하면 안 됨'); }
  catch (e) {
    assert.ok(e instanceof VfxError);
    const msg = e.problems.join('\n');
    for (const want of ['version은 1', 'comp.width(999)', '모르는 효과 "bloom"', 'glow.threshold', 'AE_없는앵커', '.text가 비어', 'depthBlur를 켰는데', '.mov · .mp4 · .avi']) assert.ok(msg.includes(want), `빠짐: ${want}\n${msg}`);
  }
});

test('검증: 해상도 · fps 불일치, 빠진 프레임 파일, 깨진 JSON을 잡는다', () => {
  const dir = tmp('mismatch');
  const pass = path.join(dir, 'pass');
  makeFixture(pass, { frames: 3 });
  const cam = JSON.parse(fs.readFileSync(path.join(pass, 'camera.json'), 'utf8'));
  cam.fps = 30; cam.width = 100;
  fs.writeFileSync(path.join(pass, 'camera.json'), JSON.stringify(cam));
  fs.rmSync(path.join(pass, 'mask', 'frame_0002.png'));
  const planPath = writePlan(dir);
  try { loadContext({ planPath, passDir: pass, outDir: dir }); assert.fail('통과하면 안 됨'); }
  catch (e) {
    const msg = e.problems.join('\n');
    assert.ok(msg.includes('camera.json fps(30)'), msg);
    assert.ok(msg.includes('camera.json width(100)'), msg);
    assert.ok(msg.includes('mask 패스 파일 1개가 없습니다'), msg);
  }
  fs.writeFileSync(planPath, '{ 깨진');
  assert.throws(() => loadContext({ planPath, passDir: pass, outDir: dir }), /JSON으로 읽지 못했습니다/);
});

// ───────────────────────────── 설치 점검 · CLI ─────────────────────────────
test('점검: 가짜 설치 폴더에서 최신 버전의 AfterFX.exe · aerender.exe를 고른다', () => {
  const root = tmp('aeroot');
  for (const v of ['Adobe After Effects 2025', 'Adobe After Effects 2026', 'Adobe After Effects (Beta)']) {
    const sf = path.join(root, v, 'Support Files');
    fs.mkdirSync(sf, { recursive: true });
    fs.writeFileSync(path.join(sf, 'AfterFX.exe'), '');
    fs.writeFileSync(path.join(sf, 'aerender.exe'), '');
  }
  const r = detectAfterEffects({ platform: 'win32', env: {}, roots: [root] });
  assert.equal(r.installed, true);
  assert.equal(r.ready, true);
  assert.equal(r.version, '2026');
  assert.ok(r.afterfx.endsWith(path.join('Adobe After Effects 2026', 'Support Files', 'AfterFX.exe')));
  const half = tmp('aehalf');
  fs.mkdirSync(path.join(half, 'Adobe After Effects 2026', 'Support Files'), { recursive: true });
  fs.writeFileSync(path.join(half, 'Adobe After Effects 2026', 'Support Files', 'aerender.exe'), '');
  const h = detectAfterEffects({ platform: 'win32', env: {}, roots: [half] });
  assert.equal(h.installed, true);
  assert.equal(h.ready, false);
  assert.equal(detectAfterEffects({ platform: 'win32', env: {}, roots: [tmp('empty')] }).installed, false);
});

test('CLI --점검: AE가 없어도 깔끔하게 끝나고 JSON · 표 둘 다 낸다', () => {
  const j = runCli(['--점검', '--json']);
  assert.equal(j.code, 0, j.err);
  const rep = JSON.parse(j.out);
  assert.equal(rep.afterEffects.installed, false);
  assert.match(rep.summary, /설치되어 있지 않습니다/);
  const t = runCli(['--점검']);
  assert.equal(t.code, 0, t.err);
  assert.match(t.out, /VFX 파이프라인 점검/);
  assert.match(t.out, /백그라운드 실행\s+불가/);
});

test('CLI --샘플계획: 템플릿을 만들고, 이미 있으면 덮지 않는다', () => {
  const dir = tmp('sample');
  const f = path.join(dir, '계획', 'vfx_계획.json');
  assert.equal(runCli(['--샘플계획', f]).code, 0);
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(p.version, 1);
  assert.ok(p.effects.glow && p.effects.depthBlur && p.effects.speedRamp);
  const again = runCli(['--샘플계획', f]);
  assert.equal(again.code, 2);
  assert.match(again.err, /덮어쓰기/);
  assert.equal(runCli(['--샘플계획', f, '--덮어쓰기']).code, 0);
});

test('CLI --드라이런: AE 없이 JSX 생성 · 검증과 보고서를 남기고, ffmpeg가 있으면 대체 프리뷰까지 만든다', () => {
  const dir = tmp('dry');
  makeFixture(path.join(dir, 'pass'), { frames: 6 });
  const planPath = writePlan(dir, (p) => { p.effects.speedRamp.enabled = true; return p; });
  const out = path.join(dir, '결과');
  const r = runCli(['--계획', planPath, '--패스', path.join(dir, 'pass'), '--밖', out, '--드라이런', '--json']);
  assert.equal(r.code, 0, r.err + r.out);
  const rep = JSON.parse(r.out);
  assert.equal(rep.ok, true);
  assert.equal(rep.aeInstalled, false);
  assert.ok(fs.existsSync(path.join(out, '조립.jsx')));
  assert.ok(fs.existsSync(path.join(out, '조립_보고.json')));
  assert.equal(validateJsx(fs.readFileSync(path.join(out, '조립.jsx'), 'utf8')).ok, true);
  if (hasFfmpeg) {
    const mp4 = path.join(out, 'preview_fallback.mp4');
    assert.ok(fs.existsSync(mp4) && fs.statSync(mp4).size > 1000, '프리뷰 mp4');
    assert.ok(rep.notes[0].includes('AE 미설치로 JSX 생성 · 검증 및 ffmpeg 프리뷰까지 완료'));
    const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'json', mp4], { encoding: 'utf8', windowsHide: true });
    if (probe.status === 0) {
      const s = JSON.parse(probe.stdout).streams[0];
      assert.deepEqual([s.width, s.height, Number(s.nb_read_frames)], [64, 112, 6]);
    }
  } else {
    assert.ok(rep.notes.some((n) => n.includes('ffmpeg를 찾지 못해')));
  }
});

test('CLI: AE가 “설치”되어 있어도 --드라이런이면 실행하지 않고, --프리뷰없음이면 프리뷰도 건너뛴다', () => {
  const dir = tmp('dryae');
  makeFixture(path.join(dir, 'pass'));
  const root = tmp('aefake');
  const aeFolder = path.join(root, 'Adobe After Effects 2026');
  if (process.platform === 'win32') {
    const sf = path.join(aeFolder, 'Support Files');
    fs.mkdirSync(sf, { recursive: true });
    fs.writeFileSync(path.join(sf, 'AfterFX.exe'), 'not a program');
    fs.writeFileSync(path.join(sf, 'aerender.exe'), 'not a program');
  } else {
    fs.mkdirSync(path.join(aeFolder, 'Adobe After Effects 2026.app'), { recursive: true });
    fs.writeFileSync(path.join(aeFolder, 'aerender'), '#!/bin/sh\nexit 0\n');
  }
  const out = path.join(dir, 'out');
  const r = runCli(['--계획', writePlan(dir), '--패스', path.join(dir, 'pass'), '--밖', out, '--드라이런', '--프리뷰없음', '--json'], { SYNK_AE_ROOT: root });
  assert.equal(r.code, 0, r.err + r.out);
  const rep = JSON.parse(r.out);
  assert.equal(rep.aeReady, true);
  assert.equal(rep.ae, null);
  assert.equal(rep.preview, null);
  assert.ok(!fs.existsSync(path.join(out, 'preview_fallback.mp4')));
});

test('CLI: 잘못된 계획 · 빠진 manifest · 모르는 옵션은 종료 코드 2와 한국어 안내로 멈춘다', () => {
  const dir = tmp('clibad');
  fs.mkdirSync(path.join(dir, 'pass'));
  const r = runCli(['--계획', writePlan(dir), '--패스', path.join(dir, 'pass'), '--밖', path.join(dir, 'out'), '--드라이런']);
  assert.equal(r.code, 2);
  assert.match(r.err, /manifest\.json 파일이 없습니다/);
  makeFixture(path.join(dir, 'pass'));
  const bad = runCli(['--계획', writePlan(dir, (p) => { p.effects.glow.radius = -1; return p; }), '--패스', path.join(dir, 'pass'), '--밖', path.join(dir, 'out'), '--json']);
  assert.equal(bad.code, 2);
  assert.equal(JSON.parse(bad.out).ok, false);
  assert.equal(runCli(['--모르는옵션']).code, 2);
  assert.equal(runCli(['--계획']).code, 2);
  assert.throws(() => parseArgs(['--밖']), /값이 필요/);
});

test('aerender 인자와 자막 추적: 컴프 · 출력 · 템플릿을 넘기고, 자막 위치는 AE 투영과 같다', () => {
  const dir = tmp('aer');
  const { camera } = makeFixture(path.join(dir, 'pass'), { frames: 8 });
  const ctx = loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  const data = buildJsxData(ctx);
  assert.deepEqual(aerenderArgs(data), ['-project', data.paths.aep, '-comp', 'PULSE_VFX', '-output', data.paths.output, '-RStemplate', 'Best Settings', '-OMtemplate', 'High Quality']);
  const tr = anchorTrack(ctx, 'AE_Title', 46);
  camera.frames.forEach((f, i) => {
    near(tr.points[i].x, f.anchorsScreenPx.AE_Title[0], 1e-3, `x ${i}`);
    near(tr.points[i].y, f.anchorsScreenPx.AE_Title[1], 1e-3, `y ${i}`);
  });
  // ffmpeg 식을 n=0과 마지막 프레임에서 계산해 본다(if · lt만 쓰는 식)
  const evalExpr = (e, n) => vm.runInNewContext(e.replace(/if\(/g, 'iff(').replace(/lt\(/g, 'lt('), { n, iff: (c, a, b) => (c ? a : b), lt: (a, b) => a < b });
  near(evalExpr(tr.x, 0), tr.points[0].x, 0.01);
  near(evalExpr(tr.y, 7), tr.points[7].y, 0.01);
});

test('JSX: 한국어 AE 2027 대응(Lens Blur matchName 우선 · 템플릿 별칭 해석 · 대기열 출력 기록)이 ES3 검사를 통과한다', () => {
  const dir = tmp('ko');
  makeFixture(path.join(dir, 'pass'), { frames: 3 });
  const ctx = loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  const jsx = buildJsx(ctx);
  const v = validateJsx(jsx);
  assert.equal(v.ok, true, v.errors.join('\n'));
  for (const needle of ['["ADBE Camera Lens Blur-0013", "Blur Focal Distance", "흐려진 피사체 거리", "흐림 초점 거리"]', '"ADBE Camera Lens Blur-0010"', '"ADBE Camera Lens Blur-0014"', 'function resolveTemplate(target, wanted, aliasTable)', '"_HIDDEN"', 'om.file.fsName', '"queued":true', '"outputPath":', '"rsTemplate":', '"omTemplate":']) {
    assert.ok(jsx.includes(needle), `없음: ${needle}`);
  }
  assert.deepEqual(v.data.templateAliases.renderSettings['Best Settings'], ['최고 설정', '최상 설정']);
  assert.deepEqual(v.data.templateAliases.outputModule['High Quality'], ['고품질']);

  // resolveTemplate를 떼어 내 가짜 대상에서 돌린다: 정확 일치 → 별칭 → 못 찾으면 경고와 목록
  const src = /function resolveTemplate[\s\S]*?\n}\n/.exec(jsx)[0];
  const logs = [], warns = [];
  const run = vm.runInNewContext(`${src}; resolveTemplate`, { say: (m) => logs.push(m), warn: (m) => warns.push(m), String });
  const target = (templates) => ({ templates, applied: [], applyTemplate(n) { if (!templates.includes(n)) throw new Error('없음'); this.applied.push(n); } });
  const ko = target(['_HIDDEN X', '최고 설정', '초안 설정', '현재 설정']);
  assert.equal(run(ko, 'Best Settings', v.data.templateAliases.renderSettings), '최고 설정');
  assert.deepEqual(ko.applied, ['최고 설정']);
  const om = target(['고품질', '고품질(알파 포함)', '손실 없음', 'H.264 - 렌더링 일치 설정 - 15Mbps']);
  assert.equal(run(om, 'High Quality', v.data.templateAliases.outputModule), '고품질');
  assert.equal(run(om, 'H.264 - Match Render Settings - 15 Mbps', v.data.templateAliases.outputModule), 'H.264 - 렌더링 일치 설정 - 15Mbps');
  const en = target(['Best Settings', '최고 설정']);
  assert.equal(run(en, 'Best Settings', v.data.templateAliases.renderSettings), 'Best Settings', '영문 이름이 있으면 그대로 쓴다');
  assert.equal(warns.length, 0);
  assert.equal(run(target(['_HIDDEN Best Settings', '기타']), 'Best Settings', v.data.templateAliases.renderSettings), null);
  assert.equal(warns.length, 1);
  assert.ok(logs.some((m) => m.includes('기타') && !m.includes('_HIDDEN')), '숨김을 뺀 목록을 남긴다');
});

test('aerender 인자: useQueued면 .aep 렌더 대기열을 그대로 렌더하도록 프로젝트만 넘긴다', () => {
  const dir = tmp('aerq');
  makeFixture(path.join(dir, 'pass'), { frames: 2 });
  const data = buildJsxData(loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') }));
  assert.deepEqual(aerenderArgs(data, { useQueued: true }), ['-project', data.paths.aep]);
  assert.deepEqual(aerenderArgs(data, { useQueued: false }), aerenderArgs(data));
  assert.ok(aerenderArgs(data).includes('-RStemplate'));
});

// ───────────────────────────── 엔드카드 · 2.5D 패럴랙스 ─────────────────────────────
const same = (actual, expected, msg) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#2b5cff"/></svg>';

test('엔드카드: .svg · .ai 벡터를 받아 기본값을 채우고, 없으면 기존과 똑같다', () => {
  const dir = tmp('ec');
  makeFixture(path.join(dir, 'pass'), { frames: 24 });
  fs.writeFileSync(path.join(dir, 'logo.svg'), SVG);
  fs.writeFileSync(path.join(dir, 'Logo.AI'), '%PDF-1.4 fake ai');
  const base = loadContext({ planPath: writePlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.equal(base.endcard, null);
  assert.deepEqual(base.parallaxLayers, []);
  assert.equal(buildJsxData(base).endcard, null);
  assert.equal(buildJsxData(base).paths.endcard, null);
  const nul = loadContext({ planPath: writePlan(dir, (p) => { p.endcard = null; return p; }), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.equal(nul.endcard, null);

  const ctx = loadContext({ planPath: writePlan(dir, (p) => { p.endcard = { file: 'logo.svg' }; return p; }), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.deepEqual({ ...ctx.endcard, file: path.basename(ctx.endcard.file) }, { file: 'logo.svg', startSec: 0, fadeInSec: 0.3, scalePct: 100, threeD: true, collapseTransformation: true, anchor: null, offsetPx: [0, 0, 0], glow: null, subtitle: null, subtitleSize: 40, subtitleColor: [1, 1, 1], subtitleFont: null });
  const ai = loadContext({ planPath: writePlan(dir, (p) => { p.endcard = { file: 'Logo.AI', offsetPx: [5, -3], threeD: false }; return p; }), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.deepEqual(ai.endcard.offsetPx, [5, -3, 0], '숫자 두 개면 z=0을 채운다');
  assert.equal(ai.endcard.threeD, false);
});

test('엔드카드: 확장자 · 빠진 파일 · 시간 · 크기 · 앵커 · 글로우 · 부제 오류를 한꺼번에 알린다', () => {
  const dir = tmp('ecbad');
  makeFixture(path.join(dir, 'pass'), { frames: 24 });
  fs.writeFileSync(path.join(dir, 'logo.png'), 'x');
  const pass = path.join(dir, 'pass');
  const problemsOf = (endcard) => {
    try { loadContext({ planPath: writePlan(dir, (p) => { p.endcard = endcard; return p; }), passDir: pass, outDir: dir }); return ''; }
    catch (e) { assert.ok(e instanceof VfxError); return e.problems.join('\n'); }
  };
  assert.match(problemsOf({ file: 'logo.png' }), /\.svg 또는 \.ai/);
  assert.match(problemsOf({ file: '없음.svg' }), /엔드카드 파일이 없습니다/);
  assert.match(problemsOf({}), /endcard\.file/);
  assert.match(problemsOf('logo.svg'), /endcard는 객체/);
  fs.writeFileSync(path.join(dir, 'ok.svg'), SVG);
  const msg = problemsOf({ file: 'ok.svg', startSec: 1, fadeInSec: 5, scalePct: 0, anchor: 'AE_없음', offsetPx: [1], glow: { threshold: 300 }, subtitle: '', subtitleSize: 0, subtitleColor: [2, 0, 0], threeD: 'yes' });
  for (const want of ['startSec', 'fadeInSec', 'scalePct', 'AE_없음', 'offsetPx', 'glow.threshold', 'subtitle은', 'subtitleSize', 'subtitleColor', 'threeD']) assert.ok(msg.includes(want), `빠짐: ${want}\n${msg}`);
  assert.match(problemsOf({ file: 'ok.svg', startSec: -0.1 }), /startSec/);
  assert.match(problemsOf({ file: 'ok.svg', scalePct: 1001 }), /scalePct/);
  assert.equal(problemsOf({ file: 'ok.svg', startSec: 0.5, fadeInSec: 0.5, scalePct: 1000 }), '');
});

test('엔드카드 JSX: 연속 래스터화 · 3D 레이어 · 앵커 부모 · 페이드인 · 글로우 · 부제가 ES3 검사를 통과한다', () => {
  const dir = tmp('ecjsx');
  makeFixture(path.join(dir, 'pass'), { frames: 48 });
  fs.writeFileSync(path.join(dir, 'logo.svg'), SVG);
  const planPath = writePlan(dir, (p) => { p.endcard = { file: 'logo.svg', startSec: 1.2, fadeInSec: 0.35, scalePct: 65, anchor: 'AE_Logo', offsetPx: [0, 0, 0], glow: { threshold: 70, radius: 24, intensity: 0.6 }, subtitle: 'SYNK "PULSE" </script>', subtitleSize: 42, subtitleColor: [0.95, 0.96, 1], subtitleFont: 'SUIT-Bold' }; return p; });
  const ctx = loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  const jsx = buildJsx(ctx);
  const v = validateJsx(jsx);
  assert.equal(v.ok, true, v.errors.join('\n'));
  for (const needle of ['importFootage(DATA.paths.endcard, "ENDCARD_벡터", false, AlphaMode.STRAIGHT)', 'ecItem.parentFolder = folder', 'var ecComp = EC.anchor ? inner : main', 'ecLayer.name = "ENDCARD_로고"', 'if (EC.collapseTransformation) { try { ecLayer.collapseTransformation = true; }', 'if (EC.threeD) { ecLayer.threeDLayer = true; }', 'ecLayer.parent = ecParent', 'tr(ecLayer, "ADBE Scale").setValue(EC.threeD ? [EC.scalePct, EC.scalePct, EC.scalePct] : [EC.scalePct, EC.scalePct])', 'ecLayer.inPoint = EC.startSec', 'Math.min(C.duration, EC.startSec + EC.fadeInSec)', 'ecOp.setValuesAtTimes([EC.startSec, ecFadeEnd], [0, 100])', 'addEffect(ecLayer, ["ADBE Glo2"])', 'stl.name = "ENDCARD_부제"', 'stl.inPoint = EC.startSec']) {
    assert.ok(jsx.includes(needle), `없음: ${needle}`);
  }
  assert.ok(jsx.indexOf('ecLayer.collapseTransformation = true') < jsx.indexOf('proj.save('), '저장 전에 엔드카드를 만든다');
  assert.ok(jsx.indexOf('var nulls = {}') < jsx.indexOf('nulls[EC.anchor]'), '앵커 널이 먼저 생긴다');
  assert.equal(v.data.paths.endcard, path.join(dir, 'logo.svg').replace(/\\/g, '/'));
  assert.equal(v.data.endcard.file, undefined, 'DATA.endcard에는 경로를 겹쳐 싣지 않는다');
  assert.deepEqual([v.data.endcard.startSec, v.data.endcard.fadeInSec, v.data.endcard.scalePct, v.data.endcard.anchor], [1.2, 0.35, 65, 'AE_Logo']);
  assert.equal(v.data.endcard.subtitle, 'SYNK "PULSE" </script>');
  assert.deepEqual(v.data.endcard.glow, { threshold: 70, radius: 24, intensity: 0.6 });

  // 엔드카드 블록을 가짜 AE 객체로 돌려 실제 위치 · 크기 · 키를 확인한다(앵커 없음 → 최종 컴프 중앙, 2D)
  const run = (ec) => {
    const src = /\/\/ ── 엔드카드:[\s\S]*?\n  }\n/.exec(jsx)[0];
    const props = {};
    const mkLayer = (name) => {
      const L = { name, props: {}, effects: [] };
      L.property = (n) => {
        if (n === 'ADBE Transform Group') return { property: (k) => (L.props[k] ||= { keys: null, value: [0, 0, 0], setValue(v) { this.value = v; }, setValuesAtTimes(t, v) { this.keys = [t, v]; }, numKeys: 0, expression: '' }) };
        if (n === 'ADBE Text Properties') return { property: () => ({ value: {}, setValue(d) { L.doc = d; } }) };
        if (n === 'ADBE Effect Parade') return { canAddProperty: () => true, addProperty: (m) => { const fx = { matchName: m, name: m, numProperties: 0, property: () => null }; L.effects.push(m); return fx; } };
        return null;
      };
      return L;
    };
    const comps = { inner: { layers: [], name: 'inner' }, main: { layers: [], name: 'main' } };
    for (const c of Object.values(comps)) { c.layers.add = (item, d) => { const L = mkLayer(item.name); L.dur = d; c.layers.push(L); return L; }; c.layers.addText = (t) => { const L = mkLayer('text'); L.text = t; c.layers.push(L); return L; }; }
    const nullL = mkLayer('널'); nullL.props['ADBE Anchor Point'] = { value: [0, 0, 0] };
    const env = { DATA: { endcard: ec, paths: { endcard: 'x.svg' } }, C: { width: 1000, height: 500, duration: 2 }, inner: comps.inner, main: comps.main, folder: {}, nulls: { AE_Logo: nullL }, AlphaMode: { STRAIGHT: 1 }, ParagraphJustification: { CENTER_JUSTIFY: 1 }, Math, String,
      importFootage: (p, label) => ({ name: label, height: 80 }), tr: (l, n) => l.property('ADBE Transform Group').property(n), keysLinear: () => {}, addEffect: (l, n) => l.property('ADBE Effect Parade').addProperty(n[0]), setParam: () => true, say: () => {}, warn: () => {} };
    vm.runInNewContext(src, env);
    return { comps, props };
  };
  const flat = run({ ...v.data.endcard, anchor: null, threeD: false, offsetPx: [10, -20, 0], subtitle: null, glow: null });
  const L = flat.comps.main.layers[0];
  assert.equal(flat.comps.inner.layers.length, 0);
  assert.equal(L.name, 'ENDCARD_로고');
  assert.equal(L.collapseTransformation, true);
  assert.equal(L.threeDLayer, undefined);
  same(L.props['ADBE Position'].value, [510, 230]);
  same(L.props['ADBE Scale'].value, [65, 65]);
  assert.equal(L.inPoint, 1.2);
  same(L.props['ADBE Opacity'].keys, [[1.2, 1.2 + 0.35], [0, 100]]);
  const deep = run(v.data.endcard);
  const [sub, logo] = [deep.comps.inner.layers[1], deep.comps.inner.layers[0]];
  assert.equal(logo.threeDLayer, true);
  assert.ok(logo.parent, '앵커 널에 붙는다');
  same(logo.props['ADBE Scale'].value, [65, 65, 65]);
  same(logo.props['ADBE Position'].value, [0, 0, 0]);
  assert.deepEqual(logo.effects, ['ADBE Glo2']);
  assert.equal(sub.name, 'ENDCARD_부제');
  assert.equal(sub.inPoint, 1.2);
  same(sub.props['ADBE Position'].value, [0, 80 * 0.65 / 2 + 42 * 1.2, 0]);
});

test('패럴랙스: 투명 PNG 층을 기본값과 함께 받고, 확장자 · 개수 · 범위 · 앵커 오류를 잡는다', () => {
  const dir = tmp('pl');
  makeFixture(path.join(dir, 'pass'), { frames: 4 });
  const pass = path.join(dir, 'pass');
  fs.writeFileSync(path.join(dir, 'cutout_fg.png'), png(8, 8, 4, () => [255, 0, 0, 128]));
  fs.writeFileSync(path.join(dir, 'bg.webp'), 'RIFF');
  fs.writeFileSync(path.join(dir, 'bad.jpg'), 'x');
  const ctx = loadContext({ planPath: writePlan(dir, (p) => { p.parallaxLayers = [{ name: '앞소품', file: 'cutout_fg.png', zOffsetPx: -180, scalePct: 85, offsetPx: [120, 40], opacity: 100, anchor: null, motionBlur: true }, { file: 'bg.webp', anchor: 'AE_Title' }]; return p; }), passDir: pass, outDir: dir });
  assert.equal(ctx.parallaxLayers.length, 2);
  assert.deepEqual({ ...ctx.parallaxLayers[1], file: path.basename(ctx.parallaxLayers[1].file) }, { name: 'parallax_2', file: 'bg.webp', zOffsetPx: 0, scalePct: 100, opacity: 100, offsetPx: [0, 0], anchor: 'AE_Title', motionBlur: true });
  const problemsOf = (layers) => {
    try { loadContext({ planPath: writePlan(dir, (p) => { p.parallaxLayers = layers; return p; }), passDir: pass, outDir: dir }); return ''; }
    catch (e) { return e.problems.join('\n'); }
  };
  assert.match(problemsOf({ file: 'cutout_fg.png' }), /배열이어야/);
  assert.match(problemsOf(Array.from({ length: 21 }, () => ({ file: 'cutout_fg.png' }))), /최대 20개/);
  assert.equal(problemsOf(Array.from({ length: 20 }, () => ({ file: 'cutout_fg.png' }))), '');
  const msg = problemsOf([{ file: 'bad.jpg' }, { file: '없음.png' }, { file: 'cutout_fg.png', zOffsetPx: 60000, scalePct: 0, opacity: 150, offsetPx: [1, 2, 3], anchor: 'AE_없음' }, 'x']);
  for (const want of ['.png 또는 .webp', '패럴랙스 파일이 없습니다', 'zOffsetPx', 'scalePct', 'opacity', 'offsetPx', 'AE_없음', 'parallaxLayers[3]: 객체']) assert.ok(msg.includes(want), `빠짐: ${want}\n${msg}`);
});

test('패럴랙스 JSX: 3D 컴프에 깊이별 3D 레이어로 놓고, 앵커가 있으면 널 기준 z를 더한다', () => {
  const dir = tmp('pljsx');
  makeFixture(path.join(dir, 'pass'), { frames: 4, W: 64, H: 112 });
  fs.writeFileSync(path.join(dir, 'fg.png'), png(8, 8, 4, () => [0, 255, 0, 255]));
  const planPath = writePlan(dir, (p) => { p.parallaxLayers = [{ name: '앞', file: 'fg.png', zOffsetPx: -180, scalePct: 85, offsetPx: [12, 4], opacity: 70, motionBlur: false }, { name: '뒤', file: 'fg.png', zOffsetPx: 400, anchor: 'AE_Title' }]; return p; });
  const ctx = loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  const jsx = buildJsx(ctx);
  const v = validateJsx(jsx);
  assert.equal(v.ok, true, v.errors.join('\n'));
  for (const needle of ['importFootage(PL.file, "parallax_" + (pi + 1), false, AlphaMode.STRAIGHT)', 'if (PL.zOffsetPx > 0) { plLayer.moveAfter(beauty); }', 'inner.layers.add(plItem, C.duration)', 'plLayer.threeDLayer = true', '[plBase[0] + pox, plBase[1] + poy, plBase[2] + PL.zOffsetPx]', '[C.width / 2 + pox, C.height / 2 + poy, PL.zOffsetPx]', '[PL.scalePct, PL.scalePct, PL.scalePct]', 'tr(plLayer, "ADBE Opacity").setValue(PL.opacity)', 'plLayer.motionBlur = true']) {
    assert.ok(jsx.includes(needle), `없음: ${needle}`);
  }
  assert.equal(v.data.parallax.length, 2);
  assert.equal(v.data.parallax[0].file, path.join(dir, 'fg.png').replace(/\\/g, '/'));
  assert.equal(v.data.parallax[0].motionBlur, false);

  const src = /\/\/ ── 2\.5D 패럴랙스:[\s\S]*?\n  }\n/.exec(jsx)[0];
  const layers = [];
  const mk = (name) => { const L = { name, props: {} }; L.property = () => ({ property: (k) => (L.props[k] ||= { value: [0, 0, 0], setValue(x) { this.value = x; } }) }); L.moveAfter = (t) => { L.movedAfter = t.name; }; return L; };
  const nullL = mk('널'); nullL.props['ADBE Anchor Point'] = { value: [1, 2, 3] };
  vm.runInNewContext(src, { DATA: v.data, C: { width: 64, height: 112 }, folder: {}, AlphaMode: { STRAIGHT: 1 }, nulls: { AE_Title: nullL }, beauty: { name: 'BEAUTY' },
    inner: { layers: { add: (item) => { const L = mk(item.name); layers.push(L); return L; } } },
    importFootage: (f, label) => ({ name: label }), tr: (l, n) => l.property('ADBE Transform Group').property(n) });
  same(layers.map((l) => [l.name, l.threeDLayer, !!l.parent]), [['PARALLAX_앞', true, false], ['PARALLAX_뒤', true, true]]);
  same(layers[0].props['ADBE Position'].value, [32 + 12, 56 + 4, -180]);
  same(layers[0].props['ADBE Scale'].value, [85, 85, 85]);
  assert.equal(layers[0].props['ADBE Opacity'].value, 70);
  assert.equal(layers[0].motionBlur, undefined);
  same(layers[1].props['ADBE Position'].value, [1, 2, 403]);
  assert.equal(layers[1].motionBlur, true);
  assert.equal(layers[0].movedAfter, undefined, '피사체 앞(z <= 0) 층은 beauty 위에 남는다');
  assert.equal(layers[1].movedAfter, 'BEAUTY', '피사체 뒤(z > 0) 층은 beauty 아래로 내린다');
  assert.ok(!/for \(var p = 0/.test(jsx), '패럴랙스 루프 변수는 pi로 다른 변수와 겹치지 않는다');
  assert.deepEqual(Object.keys(v.data.parallax[0]).sort(), ['anchor', 'file', 'motionBlur', 'name', 'offsetPx', 'opacity', 'scalePct', 'zOffsetPx']);
});

test('패럴랙스: zOffsetPx가 0이면 beauty 위, 0.5처럼 조금이라도 뒤면 beauty 아래로 간다', () => {
  const dir = tmp('plz');
  makeFixture(path.join(dir, 'pass'), { frames: 4 });
  fs.writeFileSync(path.join(dir, 'fg.png'), png(8, 8, 4, () => [0, 255, 0, 255]));
  const planPath = writePlan(dir, (p) => { p.parallaxLayers = [{ name: '영', file: 'fg.png', zOffsetPx: 0 }, { name: '뒤', file: 'fg.png', zOffsetPx: 0.5 }, { name: '앞', file: 'fg.png', zOffsetPx: -1 }]; return p; });
  const v = validateJsx(buildJsx(loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') })));
  assert.equal(v.ok, true, v.errors.join('\n'));
  const src = /\/\/ ── 2\.5D 패럴랙스:[\s\S]*?\n  }\n/.exec(buildJsx(loadContext({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') })))[0];
  const layers = [];
  const mk = (name) => { const L = { name, props: {} }; L.property = () => ({ property: (k) => (L.props[k] ||= { value: [0, 0, 0], setValue(x) { this.value = x; } }) }); L.moveAfter = (t) => { L.movedAfter = t.name; }; return L; };
  vm.runInNewContext(src, { DATA: v.data, C: { width: 64, height: 112 }, folder: {}, AlphaMode: { STRAIGHT: 1 }, nulls: {}, beauty: { name: 'BEAUTY' },
    inner: { layers: { add: (item) => { const L = mk(item.name); layers.push(L); return L; } } },
    importFootage: (f, label) => ({ name: label }), tr: (l, n) => l.property('ADBE Transform Group').property(n) });
  same(layers.map((l) => [l.name, l.movedAfter || null]), [['PARALLAX_영', null], ['PARALLAX_뒤', 'BEAUTY'], ['PARALLAX_앞', null]]);
});

test('엔드카드: Adobe Fonts 계열 부제 글꼴을 막고, 저장소 글꼴은 통과시킨다', () => {
  const dir = tmp('ecfont');
  makeFixture(path.join(dir, 'pass'), { frames: 24 });
  fs.writeFileSync(path.join(dir, 'ok.svg'), SVG);
  const problemsOf = (endcard) => {
    try { loadContext({ planPath: writePlan(dir, (p) => { p.endcard = endcard; return p; }), passDir: path.join(dir, 'pass'), outDir: dir }); return ''; }
    catch (e) { assert.ok(e instanceof VfxError); return e.problems.join('\n'); }
  };
  for (const font of ['MyriadPro-Regular', 'AdobeClean-Bold', 'Source Han Sans KR', 'Proxima Nova', 'Acumin Pro']) {
    assert.match(problemsOf({ file: 'ok.svg', subtitle: 'SYNK', subtitleFont: font }), /Adobe Fonts/, font);
  }
  for (const font of ['SUIT-Bold', 'Pretendard-SemiBold', 'Malgun Gothic']) {
    assert.equal(ADOBE_FONT_RE.test(font), false, font);
    assert.equal(problemsOf({ file: 'ok.svg', subtitle: 'SYNK', subtitleFont: font }), '', font);
  }
});

test('엔드카드: anchor와 threeD:false 조합 · 마지막 프레임 뒤 startSec를 막고, anchor와 speedRamp는 경고한다', () => {
  const dir = tmp('eccombo');
  makeFixture(path.join(dir, 'pass'), { frames: 24 }); // 24fps 24프레임: 길이 1초, 마지막 프레임 23/24초
  fs.writeFileSync(path.join(dir, 'ok.svg'), SVG);
  const pass = path.join(dir, 'pass');
  const load = (mutate) => loadContext({ planPath: writePlan(dir, mutate), passDir: pass, outDir: path.join(dir, 'out') });
  const problemsOf = (endcard) => {
    try { load((p) => { p.endcard = endcard; return p; }); return ''; }
    catch (e) { assert.ok(e instanceof VfxError); return e.problems.join('\n'); }
  };
  assert.ok(problemsOf({ file: 'ok.svg', anchor: 'AE_Logo', threeD: false }).includes('endcard.anchor를 쓸 때는 threeD가 true여야 합니다.'));
  assert.equal(problemsOf({ file: 'ok.svg', anchor: 'AE_Logo', threeD: true }), '');
  assert.equal(problemsOf({ file: 'ok.svg', threeD: false }), '');
  assert.match(problemsOf({ file: 'ok.svg', startSec: 0.97 }), /마지막 프레임/);
  assert.equal(problemsOf({ file: 'ok.svg', startSec: 23 / 24, fadeInSec: 0 }), '', '마지막 프레임 시각 그 자체는 페이드 없이 한 프레임 나온다');
  // 마지막 프레임에서 페이드인을 시작하면 그 프레임 불투명도가 0이라 한 프레임도 안 보인다
  assert.match(problemsOf({ file: 'ok.svg', startSec: 23 / 24 }), /endcard\.fadeInSec을 쓰려면 startSec이 마지막 프레임보다 앞이어야 합니다/, '기본 페이드 0.3초');
  assert.match(problemsOf({ file: 'ok.svg', startSec: 23 / 24, fadeInSec: 0.1 }), /fadeInSec을 쓰려면/);
  assert.equal(problemsOf({ file: 'ok.svg', startSec: 22 / 24, fadeInSec: 0.1 }), '', '마지막 프레임보다 한 프레임 앞이면 페이드가 보인다');

  const ramp = load((p) => { p.effects.speedRamp.enabled = true; p.endcard = { file: 'ok.svg', anchor: 'AE_Logo' }; return p; });
  assert.ok(ramp.warnings.some((w) => /속도 램프/.test(w) && /엔드카드/.test(w)), ramp.warnings.join('\n'));
  const rampFlat = load((p) => { p.effects.speedRamp.enabled = true; p.endcard = { file: 'ok.svg' }; return p; });
  assert.ok(!rampFlat.warnings.some((w) => /엔드카드/.test(w)), '앵커가 없으면 최종 컴프라 램프를 받지 않는다');
});

test('엔드카드: .svg는 정상 포맷이라 경고 없이 조립 로그에만 남고, DATA에는 필요한 칸만 싣는다', () => {
  const dir = tmp('ecsvg');
  makeFixture(path.join(dir, 'pass'), { frames: 24 });
  fs.writeFileSync(path.join(dir, 'logo.svg'), SVG);
  fs.writeFileSync(path.join(dir, 'logo.ai'), '%PDF-1.4 fake ai');
  const ctx = loadContext({ planPath: writePlan(dir, (p) => { p.endcard = { file: 'logo.svg' }; return p; }), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.ok(!ctx.warnings.some((w) => /svg|엔드카드/i.test(w)), ctx.warnings.join('\n'));
  const jsx = buildJsx(ctx);
  assert.ok(jsx.includes('if (EC.kind === "svg") { say('), 'SVG는 say로만 기록한다');
  const v = validateJsx(jsx);
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.equal(v.data.endcard.kind, 'svg');
  assert.ok(!('file' in buildJsxData(ctx).endcard), 'endcard에 file 칸 자체가 없다');
  assert.deepEqual(Object.keys(buildJsxData(ctx).endcard).sort(), ['anchor', 'collapseTransformation', 'fadeInSec', 'glow', 'kind', 'offsetPx', 'scalePct', 'startSec', 'subtitle', 'subtitleColor', 'subtitleFont', 'subtitleSize', 'threeD']);
  const ai = loadContext({ planPath: writePlan(dir, (p) => { p.endcard = { file: 'logo.ai' }; return p; }), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.equal(buildJsxData(ai).endcard.kind, 'ai');
});

test('조립 계약: 객체 호출의 useQueued를 버리지 않고, 반환값이 마감 레일이 읽는 칸과 맞는다', async () => {
  const keep = normalizeAssembleOpts({ planPath: 'p.json', passDir: 'pass', outDir: 'out', run: true, render: true, useQueued: true }, {}, null);
  assert.equal(keep.opts.useQueued, true);
  assert.equal(keep.opts['--계획'], 'p.json');
  assert.equal(normalizeAssembleOpts({ planPath: 'p', passDir: 'q', outDir: 'r', useQueued: false }, {}, null).opts.useQueued, false);
  assert.equal('useQueued' in normalizeAssembleOpts({ planPath: 'p', passDir: 'q', outDir: 'r' }, {}, null).opts, false);

  // 레일이 rep.ae에서 읽는 칸이 runAfterEffects 반환에 모두 있다
  const src = fs.readFileSync(CLI, 'utf8');
  const ret = /return \{ aep: data\.paths\.aep, output,[^\n]*\};/.exec(src);
  assert.ok(ret, 'runAfterEffects 반환문을 찾지 못함');
  for (const k of ['output', 'warnings', 'rsTemplate', 'omTemplate', 'buildSec', 'renderSec']) assert.match(ret[0], new RegExp(`\\b${k}\\b`), k);
  const rail = fs.readFileSync(path.join(REPO, 'tools', 'vfx', '마감레일.mjs'), 'utf8');
  for (const k of ['ae.output', 'ae.warnings', 'ae.rsTemplate', 'ae.omTemplate', 'ae.buildSec', 'ae.renderSec', 'rep.warnings']) assert.ok(rail.includes(k), `레일이 ${k}를 읽는다`);
  assert.match(src, /runAfterEffects\(ae, jsxPath, check\.data, timeoutSec, !!opts\['--json'\], \{ useQueued: opts\.useQueued !== false \}\)/);

  // 실제 assemble을 레일 꼴 객체로 부르면(AE 없음 · 드라이런) 레일이 기대하는 꼴의 보고를 낸다
  const dir = tmp('contract');
  makeFixture(path.join(dir, 'pass'), { frames: 4 });
  const planPath = writePlan(dir, (p) => { p.texts = []; return p; });
  const rep = await assemble({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out'), run: false, render: false, useQueued: true }, { env: { SYNK_AE_ROOT: tmp('noae2') }, log: () => {} });
  assert.equal(rep.ok, true);
  assert.equal(rep.ae, null);
  assert.ok(Array.isArray(rep.warnings));
  assert.equal(rep.dryRun, true);
  assert.equal(rep.preview, null, '레일 호출은 프리뷰를 만들지 않는다');
  const { runFinishingRail } = await import('../tools/vfx/마감레일.mjs');
  await assert.rejects(
    runFinishingRail({ planPath, passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out2'), cacheGuardOpts: { tempDir: null }, assembleImpl: (o) => assemble({ ...o, run: false }, { env: { SYNK_AE_ROOT: tmp('noae3') }, log: () => {} }) }),
    /After Effects가 준비되지 않아/,
  );
});
