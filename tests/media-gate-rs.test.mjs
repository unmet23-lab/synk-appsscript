// Track 4: tools/media-gate-rs (synk-media-gate.exe) 통합 · SIMD 패리티 · 안전 폴백 · GA8 검증 테스트.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { analyzeMotionColor, mediaGateBin } = require('../tools/모션색연속성.js');
const 지문 = require('../tools/미디어지문.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-media-gate-test-'));
process.on('exit', () => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 무해 */ }
});

const BIN = mediaGateBin();
const HAS_BIN = Boolean(BIN && fs.existsSync(BIN));
const NEED_BIN = { skip: !HAS_BIN && (Boolean(process.env.CI) || process.platform !== 'win32') && 'CI/비Windows 환경(로컬 빌드 네이티브 바이너리 전용)' };
function ff(args) {
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
}

const hasX264 = /libx264/.test(execFileSync('ffmpeg', ['-v', 'error', '-hide_banner', '-encoders'], { encoding: 'utf8' }));
const ENC = hasX264 ? ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12'] : ['-c:v', 'mpeg4', '-q:v', '2'];

// 텍스처 블록(블록 매칭용 결정론적 무늬)
const tex = path.join(dir, 'tex.png');
ff(['-f', 'lavfi', '-i', 'nullsrc=s=16x16,geq=lum=random(1)*255:cb=128:cr=128', '-frames:v', '1', '-vf', 'scale=96:96:flags=neighbor', tex]);

function moving(name, xExpr, extraVf = '', dur = 3) {
  const out = path.join(dir, name);
  ff([
    '-f', 'lavfi', '-i', `color=c=0x606060:s=320x180:d=${dur}:r=24`,
    '-loop', '1', '-i', tex,
    '-filter_complex', `[0][1]overlay=x='${xExpr}':y=42:shortest=1${extraVf ? `,${extraVf}` : ''},format=yuv420p`,
    '-t', String(dur), ...ENC, out,
  ]);
  return out;
}

const smooth = moving('smooth.mp4', '20+t*60');
const reversal = moving('reversal.mp4', 'if(lt(t,1.5),20+t*90,20+135-(t-1.5)*90)');
const freeze = moving('freeze.mp4', 'if(lt(t,1.0),20+t*80,if(lt(t,2.5),100,100+(t-2.5)*80))', '', 3.5);
const flicker = moving('flicker.mp4', '100', "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='eq(n,36)'");

// 하단(y=130..180, yfrac>=0.72)은 왼쪽, 중앙(y=40..120, 0.2<=yfrac<0.72)은 오른쪽으로 이동하는 문워크 합성
const texStrip = path.join(dir, 'tex_strip.png');
ff(['-f', 'lavfi', '-i', 'nullsrc=s=16x8,geq=lum=random(2)*255:cb=128:cr=128', '-frames:v', '1', '-vf', 'scale=96:48:flags=neighbor', texStrip]);
const moonwalk = path.join(dir, 'moonwalk.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=0x606060:s=320x180:d=3:r=24',
  '-loop', '1', '-i', texStrip,
  '-loop', '1', '-i', texStrip,
  '-filter_complex',
  "[0][1]overlay=x='20+t*65':y=56:shortest=1[m];[m][2]overlay=x='200-t*65':y=132:shortest=1,format=yuv420p",
  '-t', '3', ...ENC, moonwalk,
]);

const colorCut = path.join(dir, 'colorcut.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=0x102040:s=320x180:d=1.5:r=24',
  '-f', 'lavfi', '-i', 'color=c=0xFF9933:s=320x180:d=1.5:r=24',
  '-filter_complex', '[0][1]concat=n=2:v=1:a=0,format=yuv420p', ...ENC, colorCut,
]);

const fpWithAudio = path.join(dir, 'fp_audio.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=2',
  '-f', 'lavfi', '-i', 'color=c=white:s=108x192:r=30:d=2',
  '-f', 'lavfi', '-i', 'testsrc2=s=108x192:r=30:d=2',
  '-f', 'lavfi', '-i', 'sine=frequency=880:duration=0.4:sample_rate=44100',
  '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[3:a]adelay=2000|2000,apad,atrim=0:6[a]',
  '-map', '[v]', '-map', '[a]', '-pix_fmt', 'yuv420p', ...ENC, '-c:a', 'aac', '-t', '6', fpWithAudio,
]);

const fpSilent = path.join(dir, 'fp_silent.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=0x202020:s=108x192:r=24:d=1.5',
  '-f', 'lavfi', '-i', 'color=c=0xE0E0E0:s=108x192:r=24:d=1.5',
  '-filter_complex', '[0][1]concat=n=2:v=1:a=0,format=yuv420p', ...ENC, fpSilent,
]);

test('설치된 synk-media-gate.exe가 존재하고 SIMD(avx2/sse2) 정보를 반환한다', NEED_BIN, () => {
  assert.ok(fs.existsSync(BIN), `설치된 바이너리가 없다: ${BIN}`);
  const r = spawnSync(BIN, ['--simd-info'], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  const info = JSON.parse(r.stdout.trim());
  assert.equal(info.hasSimd, true);
  assert.match(info.simd, /^(avx2|sse2)$/);
});

test('motion-color: 기본 경로가 Rust+SIMD(rust-simd-blockmatch)로 실행되고 Python과 판정이 일치한다', NEED_BIN, async () => {
  for (const [label, file, expectedType] of [
    ['smooth', smooth, null],
    ['reversal', reversal, 'direction_reversal'],
    ['moonwalk', moonwalk, 'foot_body_mismatch'],
    ['freeze', freeze, 'freeze'],
    ['flicker', flicker, 'flicker_spike'],
    ['colorCut', colorCut, 'color_jump'],
  ]) {
    const rs = await analyzeMotionColor(file);
    const py = await analyzeMotionColor(file, { env: { SYNK_MOTION_ENGINE: 'python', SYNK_MOTION_FORCE_NUMPY: '1' } });
    assert.equal(rs.engine, 'rust-simd-blockmatch', `${label}: Rust SIMD 엔진이어야 한다`);
    assert.equal(py.engine, 'numpy-blockmatch', `${label}: Python numpy 폴백이어야 한다`);
    assert.equal(rs.videoSha256, py.videoSha256, `${label}: SHA-256 일치`);
    assert.deepEqual(rs.analysisSize, py.analysisSize, `${label}: 분석 해상도 일치`);
    assert.equal(rs.summary.pass, py.summary.pass, `${label}: 통과 여부 일치`);
    if (expectedType === null) {
      assert.equal(rs.summary.pass, true, `${label}: 통과`);
    } else if (expectedType === 'flicker_spike') {
      assert.equal(rs.suspectFlicker.length, 1, `${label}: 플리커 감지`);
    } else if (expectedType === 'color_jump') {
      assert.equal(rs.suspectColorJumps.length, 1, `${label}: 색 튐 감지`);
    } else {
      assert.ok(rs.suspectMotion.some((m) => m.type === expectedType), `${label}: ${expectedType} 감지 (${JSON.stringify(rs.suspectMotion)})`);
    }
  }
});

test('motion-color: 색경계_비교.jpg 및 결과.json을 원자 교체하고 기존 파일 덮어쓰기도 성공한다', NEED_BIN, async () => {
  const out = path.join(dir, 'overwrite-out');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, '색경계_비교.jpg'), 'STALE');
  fs.writeFileSync(path.join(out, '결과.json'), '{}');

  const r = await analyzeMotionColor(colorCut, { outDir: out });
  assert.equal(r.engine, 'rust-simd-blockmatch');
  assert.equal(r.comparisonImage, '색경계_비교.jpg');
  const jpg = fs.readFileSync(path.join(out, '색경계_비교.jpg'));
  assert.ok(jpg.length > 200 && jpg[0] === 0xff && jpg[1] === 0xd8);
  const saved = JSON.parse(fs.readFileSync(path.join(out, '결과.json'), 'utf8'));
  assert.equal(saved.videoSha256, crypto.createHash('sha256').update(fs.readFileSync(colorCut)).digest('hex'));
  assert.deepEqual(fs.readdirSync(out).sort(), ['결과.json', '색경계_비교.jpg']);
});

test('motion-color: SYNK_MOTION_ENGINE=python 및 바이너리 미설치 시 Python으로 100% 안전 폴백한다', async () => {
  const pyForced = await analyzeMotionColor(smooth, { env: { SYNK_MOTION_ENGINE: 'python' } });
  assert.match(pyForced.engine, /^(cv2-farneback|numpy-blockmatch)$/);
  assert.equal(pyForced.summary.pass, true);

  const missingBin = await analyzeMotionColor(smooth, {
    env: { SYNK_MEDIA_GATE_BIN: path.join(dir, 'nonexistent-synk-media-gate.exe') },
  });
  assert.match(missingBin.engine, /^(cv2-farneback|numpy-blockmatch)$/);
  assert.equal(missingBin.summary.pass, true);
});

test('motion-color: FFmpeg 타임아웃 초과 시 데드락 없이 종료 2로 즉시 종료한다', NEED_BIN, () => {
  const r = spawnSync(BIN, ['motion-color', smooth, '--json'], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, SYNK_MOTION_FFMPEG_TIMEOUT_SEC: '0.001' },
    timeout: 15_000,
  });
  assert.equal(r.status, 2, r.stderr + r.stdout);
  assert.match(r.stderr, /시간 초과/);
});

test('media-fp: Rust+SIMD 출력이 Node 4단계 출력과 수치 100% 일치한다(오디오 있음 + 무성)', NEED_BIN, () => {
  assert.ok(HAS_BIN, `설치된 바이너리가 없다: ${BIN}`);
  const prevEngine = process.env.SYNK_MEDIA_FP_ENGINE;
  try {
    for (const [label, file] of [['오디오있음', fpWithAudio], ['무성', fpSilent]]) {
      const probe = spawnSync(BIN, ['media-fp', file, '--no-lufs'], { encoding: 'utf8', windowsHide: true });
      assert.equal(probe.status, 0, `${label}: Rust media-fp 직접 실행 실패 (${probe.stderr})`);
      assert.ok(JSON.parse(probe.stdout.trim()).파일해시, `${label}: Rust media-fp JSON 출력 확인`);
      delete process.env.SYNK_MEDIA_FP_ENGINE;
      const rs = 지문.지문뽑기(file, { earshot없음: true, 지금: () => 1765065600000 });
      process.env.SYNK_MEDIA_FP_ENGINE = 'node';
      const js = 지문.지문뽑기(file, { earshot없음: true, 지금: () => 1765065600000 });
      assert.deepEqual(rs, js, `${label}: Rust media-fp vs Node 결과 불일치`);
    }
  } finally {
    if (prevEngine === undefined) delete process.env.SYNK_MEDIA_FP_ENGINE;
    else process.env.SYNK_MEDIA_FP_ENGINE = prevEngine;
  }
});

test('media-fp: --no-lufs 직접 실행이 동작한다', NEED_BIN, () => {
  const direct = spawnSync(BIN, ['media-fp', fpWithAudio, '--no-lufs'], { encoding: 'utf8', windowsHide: true });
  assert.equal(direct.status, 0, direct.stderr);
  const j = JSON.parse(direct.stdout.trim());
  assert.match(j.파일해시, /^[0-9a-f]{64}$/);
  assert.equal(j.probe.오디오있음, true);
  assert.deepEqual(j.시각.컷, [0, 2, 4]);
  assert.ok(Number.isFinite(j.음향.음량LUFS), '--no-lufs일 때도 RMS 어림 LUFS를 돌려준다');
  const expectedSha = crypto.createHash('sha256').update(fs.readFileSync(fpWithAudio)).digest('hex');
  assert.equal(j.파일해시, expectedSha);
});

test('media-fp: 바이너리 미설치 시 Node 폴백이 동작한다', () => {
  const expectedSha = crypto.createHash('sha256').update(fs.readFileSync(fpWithAudio)).digest('hex');
  const prevBin = process.env.SYNK_MEDIA_GATE_BIN;
  try {
    process.env.SYNK_MEDIA_GATE_BIN = path.join(dir, 'missing.exe');
    const fallback = 지문.지문뽑기(fpWithAudio, { earshot없음: true });
    assert.deepEqual(fallback.시각.컷, [0, 2, 4]);
    assert.equal(fallback.파일.sha256, expectedSha);
  } finally {
    if (prevBin === undefined) delete process.env.SYNK_MEDIA_GATE_BIN;
    else process.env.SYNK_MEDIA_GATE_BIN = prevBin;
  }
});

// ──────────────────────────────────────────────────────────────────────────
// Wave 4: bg-noise(바탕잡음) · freeze-check(정지구간) · detail-ratio · audio-rms(최종본검사) 패리티 · 폴백 · 경계
// ──────────────────────────────────────────────────────────────────────────
const 바탕 = require('../tools/lib/바탕소리관문.js');
const 정지 = require('../tools/정지구간.js');
const TOOLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools');
const BG_SCRIPT = path.join(TOOLS, '바탕잡음.py');
const FINAL_SCRIPT = path.join(TOOLS, '최종본검사.py');
const STILL_CLI = path.join(TOOLS, '정지구간.js');
const PY = process.env.SYNK_PYTHON || 'python';
const pyHas = (mods) => spawnSync(PY, ['-I', '-X', 'utf8', '-c', `import ${mods}`], { encoding: 'utf8', windowsHide: true }).status === 0;
const HAS_NP = pyHas('numpy');
const HAS_CV = pyHas('numpy, cv2');
const NEED_BIN_NP = { skip: NEED_BIN.skip || (!HAS_NP && 'numpy 없음') };
const NEED_BIN_CV = { skip: NEED_BIN.skip || (!HAS_CV && 'numpy · cv2 없음') };
const NEED_NP = { skip: !HAS_NP && 'numpy 없음' };
const NEED_CV = { skip: !HAS_CV && 'numpy · cv2 없음' };
const MISSING_BIN = path.join(dir, 'missing-synk-media-gate.exe');

/** 환경변수를 잠깐 바꿔 fn을 부르고 되돌린다(값 undefined는 지움). */
function withEnv(vars, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** withEnv의 비동기 판(fn이 끝날 때까지 바꿔 둔다). */
async function withEnvAsync(vars, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** PATH만 바꾼 환경(Windows는 대소문자 구분 없이 하나만 둔다). */
function envWithPath(p) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (k.toUpperCase() !== 'PATH') env[k] = v;
  env.PATH = p;
  return env;
}

/** 수는 tol 안, 나머지는 완전히 같은지 재귀로 본다. */
function closeDeep(a, b, tol, where = '$') {
  if (typeof a === 'number' && typeof b === 'number') {
    assert.ok(Math.abs(a - b) <= tol, `${where}: ${a} vs ${b}`);
    return;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    assert.ok(Array.isArray(a) && Array.isArray(b) && a.length === b.length, `${where}: 배열 길이`);
    a.forEach((x, i) => closeDeep(x, b[i], tol, `${where}[${i}]`));
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${where}: 칸`);
    for (const k of Object.keys(a)) closeDeep(a[k], b[k], tol, `${where}.${k}`);
    return;
  }
  assert.deepEqual(a, b, where);
}

function runPy(code, args, env = {}) {
  const r = spawnSync(PY, ['-I', '-X', 'utf8', '-c', code, ...args], {
    encoding: 'utf8', windowsHide: true, timeout: 300000,
    env: { ...process.env, SYNK_최종본캐시: '끔', SYNK_검사이력: '끔', ...env },
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
}

const LOAD_FINAL = [
  'import importlib.util, json, os, sys',
  'import numpy as np',
  'spec = importlib.util.spec_from_file_location("final_check", sys.argv[1])',
  'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
].join('\n');

// 바탕 잡음 시험 소리(시드 고정이라 매번 같은 표본)
const noiseWav = path.join(dir, 'noise.wav');
ff(['-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.3:duration=3.4:sample_rate=48000:seed=42', noiseWav]);
const toneWav = path.join(dir, 'tone.wav');
ff(['-f', 'lavfi', '-i', 'aevalsrc=0.3*sin(2*PI*440*t)+0.2*sin(2*PI*1320*t)+0.1*sin(2*PI*3300*t):s=44100:d=3', toneWav]);
const shortWav = path.join(dir, 'short.wav');
ff(['-f', 'lavfi', '-i', 'sine=frequency=500:duration=0.5:sample_rate=32000', shortWav]);
const quietWav = path.join(dir, 'quiet.wav');
ff(['-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.0001:duration=2.5:sample_rate=32000:seed=3', quietWav]);
const noiseMp4 = path.join(dir, 'noise_bed.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=0x303030:s=160x90:r=24:d=4',
  '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.2:duration=4:sample_rate=44100:seed=7',
  '-map', '0:v', '-map', '1:a', '-pix_fmt', 'yuv420p', ...ENC, '-c:a', 'aac', '-t', '4', noiseMp4,
]);
fs.copyFileSync(noiseWav, path.join(dir, '-dash bed.wav'));

// 정지구간 시험 영상: VFR(60fps 1초 뒤 20fps) · 전범위(yuvj420p) · 10비트(가능할 때)
const vfr = path.join(dir, 'vfr.mp4');
ff(['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=60:d=2', '-vf', "select='lt(n\\,40)+not(mod(n\\,3))'", '-fps_mode', 'vfr', '-pix_fmt', 'yuv420p', ...ENC, vfr]);
const fullRange = path.join(dir, 'fullrange.mp4');
ff(['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=24:d=1.5', '-pix_fmt', 'yuvj420p', ...ENC, fullRange]);
let tenBit = null;
if (hasX264) {
  try {
    const p = path.join(dir, 'tenbit.mp4');
    ff(['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=24:d=1.5', '-pix_fmt', 'yuv420p10le', '-c:v', 'libx264', '-preset', 'ultrafast', p]);
    // 인코더가 8비트로 내렸으면 10비트 시험이 아니다 — 실제 형식을 확인한 경우에만 쓴다.
    const fmt = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt', '-of', 'default=nw=1:nk=1', p], { encoding: 'utf8' }).trim();
    if (fmt === 'yuv420p10le') tenBit = p;
  } catch { /* 10비트 libx264 없음 */ }
}

// 화소 시험 영상: 또렷한 4초 + 1/4로 줄였다 키운 흐린 4초, 소리는 6초 뒤 조용(끝 · 조용 칸도 재게)
const detailMp4 = path.join(dir, 'detail.mp4');
ff([
  '-f', 'lavfi', '-i', 'testsrc2=s=320x568:r=24:d=4',
  '-f', 'lavfi', '-i', 'testsrc2=s=320x568:r=24:d=4',
  '-f', 'lavfi', '-i', 'aevalsrc=0.3*sin(2*PI*440*t)*lt(t\\,6):s=44100:d=8',
  '-filter_complex', '[1]scale=80:142,scale=320:568:flags=bilinear[b];[0][b]concat=n=2:v=1:a=0,format=yuv420p[v]',
  '-map', '[v]', '-map', '2:a', ...ENC, '-c:a', 'aac', detailMp4,
]);
// 소리가 영상보다 짧은 영상(끝을 −90dB로 채우는 길)
const shortAudioMp4 = path.join(dir, 'short_audio.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=0x404040:s=96x64:r=24:d=4',
  '-f', 'lavfi', '-i', 'sine=frequency=700:duration=2:sample_rate=44100',
  '-map', '0:v', '-map', '1:a', '-pix_fmt', 'yuv420p', ...ENC, '-c:a', 'aac', shortAudioMp4,
]);

test('bg-noise: Rust 출력이 바탕잡음.py measure()와 파일 원문 · 평탄도 · 잡음초비율 · dB까지 완전히 같다', NEED_BIN_NP, () => {
  const missing = path.join(dir, '없는 바탕.wav');
  const files = [noiseWav, toneWav, shortWav, quietWav, noiseMp4, fpWithAudio, missing];
  const rs = spawnSync(BIN, ['bg-noise', '--', ...files], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  assert.equal(rs.status, 0, rs.stderr);
  const py = spawnSync(PY, ['-X', 'utf8', BG_SCRIPT, '--python', ...files], { encoding: 'utf8', windowsHide: true, timeout: 300000 });
  assert.equal(py.status, 0, py.stderr);
  const a = JSON.parse(rs.stdout);
  assert.deepEqual(a, JSON.parse(py.stdout));
  assert.deepEqual(a.map((m) => m.파일), files, '입력 순서 · 원문 그대로');
  assert.ok(a[0].평탄도 > 0.4 && a[0].잡음초비율 === 1, `흰 잡음: ${JSON.stringify(a[0])}`);
  assert.ok(a[1].평탄도 < 0.2 && a[1].잡음초비율 === 0, `음: ${JSON.stringify(a[1])}`);
  assert.equal(a[2].못잼, '1초보다 짧거나 읽지 못했다');
  assert.equal(a[3].못잼, '소리가 거의 없다(1초 칸이 모두 −60dB 아래)');
  assert.ok(a[4].초수 >= 3 && a[4].평탄도 > 0.2, `분홍 잡음 바탕 영상: ${JSON.stringify(a[4])}`);
  assert.deepEqual(a[6], { 파일: missing, 길이: 0, 못잼: '1초보다 짧거나 읽지 못했다' });
});

test('bg-noise: -로 시작하는 상대 경로도 읽고 「파일」은 원문 그대로, ffmpeg가 없으면 종료 2', NEED_BIN, () => {
  const r = spawnSync(BIN, ['bg-noise', '--', '-dash bed.wav', 'noise.wav'], { cwd: dir, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  const [a, b] = JSON.parse(r.stdout);
  assert.equal(a.파일, '-dash bed.wav');
  assert.equal(b.파일, 'noise.wav');
  assert.ok(!a.못잼 && a.평탄도 === b.평탄도 && a.음량dB === b.음량dB);
  const none = spawnSync(BIN, ['bg-noise', '--', noiseWav], { encoding: 'utf8', windowsHide: true, env: envWithPath(dir) });
  assert.equal(none.status, 2);
  assert.match(none.stderr, /ffmpeg 실행 파일을 찾지 못했다/);
  assert.equal(spawnSync(BIN, ['bg-noise'], { encoding: 'utf8', windowsHide: true }).status, 2, '파일 없음');
  const slow = spawnSync(BIN, ['bg-noise', '--', noiseWav], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_MEDIA_GATE_TIMEOUT_SEC: '0.001' } });
  assert.equal(slow.status, 2);
  assert.match(slow.stderr, /시간 초과/);
});

test('바탕소리관문 runTool: 기본은 Rust, SYNK_BG_NOISE_ENGINE=python · 바이너리 없음 · 실행 실패면 바탕잡음.py로 같은 결과', NEED_BIN_NP, () => {
  const files = [noiseWav, toneWav, shortWav];
  const fast = 바탕.runRust(files);
  assert.ok(Array.isArray(fast) && fast.length === 3, 'Rust 경로');
  assert.equal(바탕.runRust(files, { ...process.env, SYNK_BG_NOISE_ENGINE: 'python' }), null);
  assert.equal(바탕.runRust(files, { ...process.env, SYNK_MEDIA_GATE_BIN: MISSING_BIN }), null);
  assert.equal(바탕.runRust(files, { ...process.env, SYNK_MEDIA_GATE_BIN: process.execPath }), null, '종료 코드가 0이 아니면 버린다');
  assert.deepEqual(바탕.runTool(files), fast);
  for (const vars of [{ SYNK_BG_NOISE_ENGINE: 'python' }, { SYNK_MEDIA_GATE_BIN: MISSING_BIN }, { SYNK_MEDIA_GATE_BIN: process.execPath }]) {
    assert.deepEqual(withEnv(vars, () => 바탕.runTool(files)), fast, JSON.stringify(vars));
  }
});

test('바탕잡음.py: 직접 실행은 Rust를 먼저 쓰고 --python · 환경변수 · 바이너리 없음 · 실행 실패 모두 같은 출력', NEED_BIN_NP, () => {
  const run = (args, env = {}) => spawnSync(PY, ['-X', 'utf8', BG_SCRIPT, ...args], { encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, ...env } });
  const files = [noiseWav, quietWav];
  const base = run(files);
  assert.equal(base.status, 0, base.stderr);
  for (const [args, env] of [
    [['--python', ...files], {}],
    [files, { SYNK_BG_NOISE_ENGINE: 'python' }],
    [files, { SYNK_MEDIA_GATE_BIN: MISSING_BIN }],
    [files, { SYNK_MEDIA_GATE_BIN: process.execPath }],
  ]) {
    const r = run(args, env);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, base.stdout, JSON.stringify(env));
  }
  // measure_rust가 실제로 Rust를 쓰고 measure()와 같은 값을 낸다
  const code = [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("bg", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'fs = sys.argv[2:]',
    'r = m.measure_rust(fs)',
    'print(json.dumps({"rust": r is not None, "same": r == [m.measure(f) for f in fs]}))',
  ].join('\n');
  assert.deepEqual(runPy(code, [BG_SCRIPT, ...files]), { rust: true, same: true });
});

test('freeze-check: tblend+signalstats와 시각 · 값이 같고 analyze 결과가 완전히 같다(yuv420p · yuvj420p · VFR · 소리 있음)', NEED_BIN, () => {
  for (const [label, file] of [['smooth', smooth], ['freeze', freeze], ['colorCut', colorCut], ['vfr', vfr], ['fullRange', fullRange], ['fpWithAudio', fpWithAudio]]) {
    const fast = 정지.rustFrameDiffs(file);
    assert.ok(Array.isArray(fast) && fast.length > 10, `${label}: Rust 경로`);
    const slow = withEnv({ SYNK_STILL_ENGINE: 'ffmpeg' }, () => 정지.frameDiffs(file));
    assert.deepEqual(fast, slow, `${label}: 프레임 차이`);
    assert.deepEqual(정지.analyzeFrames(fast), 정지.analyzeFrames(slow), `${label}: analyzeFrames`);
    assert.deepEqual(정지.analyze(file), withEnv({ SYNK_STILL_ENGINE: 'ffmpeg' }, () => 정지.analyze(file)), `${label}: analyze`);
  }
  // 멈춘 구간(1.0~2.5초)은 거의 멈춤 기준(0.15) 아래, 움직이는 구간은 그보다 크다
  const f = 정지.rustFrameDiffs(freeze);
  assert.ok(f.filter(([t]) => t > 1.1 && t < 2.4).every(([, v]) => v < 0.15));
  assert.ok(f.filter(([t]) => t < 0.9).some(([, v]) => v > 0.15));
  // CLI 출력도 같다
  const cli = (env) => spawnSync(process.execPath, [STILL_CLI, freeze, '--json'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  const a = cli({});
  const b = cli({ SYNK_STILL_ENGINE: 'ffmpeg' });
  assert.equal(a.status, b.status);
  assert.equal(a.stdout, b.stdout);
});

test('freeze-check: 10비트처럼 확인하지 않은 화소 형식은 Rust가 거절하고 frameDiffs는 tblend로 같은 값을 낸다', { skip: NEED_BIN.skip || (!tenBit && 'libx264 10비트 없음') }, () => {
  const r = spawnSync(BIN, ['freeze-check', '--', tenBit], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /yuv420p10le/);
  assert.equal(정지.rustFrameDiffs(tenBit), null);
  const viaDefault = 정지.frameDiffs(tenBit);
  assert.ok(viaDefault.length > 10);
  assert.deepEqual(viaDefault, withEnv({ SYNK_STILL_ENGINE: 'ffmpeg' }, () => 정지.frameDiffs(tenBit)));
});

test('freeze-check: 없는 파일 · 인자 오류 · 시간 초과는 종료 2이고 정지구간.js는 tblend로 넘어간다, -로 시작하는 이름도 읽는다', NEED_BIN, () => {
  const run = (args, opts = {}) => spawnSync(BIN, ['freeze-check', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000, ...opts });
  assert.equal(run(['--', path.join(dir, 'none.mp4')]).status, 2);
  assert.equal(run([]).status, 2);
  assert.equal(run([smooth, flicker]).status, 2);
  const slow = run(['--', smooth], { env: { ...process.env, SYNK_MEDIA_GATE_TIMEOUT_SEC: '0.001' } });
  assert.equal(slow.status, 2);
  assert.match(slow.stderr, /시간 초과/);
  const want = 정지.rustFrameDiffs(smooth);
  fs.copyFileSync(smooth, path.join(dir, '-clip.mp4'));
  const dashed = run(['--', '-clip.mp4'], { cwd: dir });
  assert.equal(dashed.status, 0, dashed.stderr);
  assert.deepEqual(JSON.parse(dashed.stdout).frames, want);
  withEnv({ SYNK_MEDIA_GATE_TIMEOUT_SEC: '0.001' }, () => {
    assert.equal(정지.rustFrameDiffs(smooth), null);
    assert.deepEqual(정지.frameDiffs(smooth), want);
  });
  withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => {
    assert.equal(정지.rustFrameDiffs(smooth), null);
    assert.deepEqual(정지.frameDiffs(smooth), want);
  });
});

test('detail-ratio: Rust 가는 결 비가 OpenCV detail_ratio(pick())와 0.001 안에서 같고 못 읽은 장은 빠진다', NEED_BIN_CV, () => {
  const code = `${LOAD_FINAL}
v = sys.argv[2]
w, h, fps, dur = m.probe(v)
idxs = list(range(0, 192, 8)) + [95, 95, 400]
rs = m.rust_detail_ratios(v, (w, h), idxs)
assert rs is not None
full = m.pick(v, (w, h), idxs)
py = {k: m.detail_ratio(g) for k, g in full.items()}
os.environ["SYNK_FINAL_CHECK_ENGINE"] = "python"
off = m.rust_detail_ratios(v, (w, h), idxs)
print(json.dumps({"rs": {str(k): x for k, x in rs.items()}, "py": {str(k): x for k, x in py.items()}, "off": off is None, "empty": m.rust_detail_ratios(v, (w, h), [])}))`;
  const j = runPy(code, [FINAL_SCRIPT, detailMp4]);
  assert.equal(j.off, true, 'SYNK_FINAL_CHECK_ENGINE=python이면 Rust를 부르지 않는다');
  assert.deepEqual(j.empty, {});
  assert.deepEqual(Object.keys(j.rs).sort(), Object.keys(j.py).sort());
  assert.ok(!('400' in j.rs), '영상 밖 장은 빠진다');
  for (const k of Object.keys(j.py)) {
    assert.equal(j.rs[k] === null, j.py[k] === null, `장 ${k} None 여부`);
    if (j.py[k] !== null) assert.ok(Math.abs(j.rs[k] - j.py[k]) <= 0.001 + 1e-12, `장 ${k}: ${j.rs[k]} vs ${j.py[k]}`);
  }
  const sharp = Object.entries(j.rs).filter(([k, v]) => Number(k) < 92 && v !== null).map(([, v]) => v);
  const blur = Object.entries(j.rs).filter(([k, v]) => Number(k) > 100 && v !== null).map(([, v]) => v);
  assert.ok(sharp.length && blur.length && Math.min(...sharp) > Math.max(...blur), `또렷 ${sharp} · 흐림 ${blur}`);
});

test('detail-ratio: 인자 검증(크기 · fps 주입 · 장 번호 · 없는 파일)은 종료 2, 빈 장 목록은 파일을 열지 않고 빈 결과', NEED_BIN, () => {
  const run = (...args) => spawnSync(BIN, ['detail-ratio', ...args], { encoding: 'utf8', windowsHide: true });
  const ok = run('--', path.join(dir, 'none.mp4'), '--size', '8x8', '--fps', '24', '--idxs', '');
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), { ratios: {} });
  for (const bad of [
    ['--', detailMp4, '--size', '0x10', '--fps', '24', '--idxs', '1'],
    ['--', detailMp4, '--size', '9000x9000', '--fps', '24', '--idxs', '1'],
    ['--', detailMp4, '--size', '320x568', '--fps', '24,drawtext=text=x', '--idxs', '1'],
    ['--', detailMp4, '--size', '320x568', '--fps', '24', '--idxs', '1,-3'],
    ['--', detailMp4, '--size', '320x568', '--idxs', '1'],
    ['--', path.join(dir, 'none.mp4'), '--size', '320x568', '--fps', '24', '--idxs', '1'],
  ]) {
    assert.equal(run(...bad).status, 2, bad.join(' '));
  }
  const direct = run('--', detailMp4, '--size', '320x568', '--fps', '24', '--idxs', '60,10,10', '--detail-min', '5.0');
  assert.equal(direct.status, 0, direct.stderr);
  assert.deepEqual(Object.keys(JSON.parse(direct.stdout).ratios), ['10', '60']);
});

test('audio-rms: 독립 CLI의 0.25초 칸 dB가 audio_rms()와 0.01dB 안에서 같고 길이 · −90dB 채움 · 소리 없음까지 같다', NEED_BIN_CV, () => {
  // 최종본검사.py는 audio-rms를 부르지 않는다(Fable 5.2 검토) — 비-Python 호출기용 독립 CLI와 파이썬 셈이 같은지만 본다.
  const code = `${LOAD_FINAL}
out = {}
for name, v in [("audio", sys.argv[2]), ("short", sys.argv[3]), ("silent", sys.argv[4])]:
    w, h, fps, dur = m.probe(v)
    raw = m.audio_rms(v)
    pad = m.audio_rms(v, dur)
    out[name] = {"dur": dur, "raw": None if raw is None else [float(x) for x in raw], "pad": None if pad is None else [float(x) for x in pad]}
print(json.dumps(out))`;
  const j = runPy(code, [FINAL_SCRIPT, fpWithAudio, shortAudioMp4, fpSilent]);
  const run = (...args) => spawnSync(BIN, ['audio-rms', ...args], { encoding: 'utf8', windowsHide: true });
  const near = (a, b, where) => {
    assert.equal(a.length, b.length, `${where}: 칸 수`);
    const diff = Math.max(0, ...a.map((x, i) => Math.abs(x - b[i])));
    assert.ok(diff < 0.01, `${where}: ${diff}dB`);
  };
  for (const [name, v] of [['audio', fpWithAudio], ['short', shortAudioMp4]]) {
    const r = run('--', v);
    assert.equal(r.status, 0, r.stderr);
    near(JSON.parse(r.stdout).db, j[name].raw, `${name} 채움 전`);
    const p = run('--', v, '--dur', String(j[name].dur));
    assert.equal(p.status, 0, p.stderr);
    near(JSON.parse(p.stdout).db, j[name].pad, `${name} --dur 채움`);
  }
  assert.ok(j.short.pad.filter((x) => x === -90).length >= 7, '소리가 2초 먼저 끝나면 끝 칸을 −90dB로 채운다');
  assert.equal(j.silent.raw, null, '소리 줄기가 없으면 audio_rms는 None');
  assert.deepEqual(JSON.parse(run('--', fpSilent).stdout), { db: null });
  assert.equal(run('--', fpWithAudio, '--rate', '16001').status, 2);
  assert.equal(run('--', fpWithAudio, '--dur', 'nan').status, 2);
  const padded = JSON.parse(run('--', shortAudioMp4, '--dur', '4.1').stdout).db;
  assert.equal(padded.length, 16);
  assert.equal(padded[15], -90);
});

test('최종본검사 화소 · 끝 · 조용: 기본(Rust)과 SYNK_FINAL_CHECK_ENGINE=python의 전체 JSON이 같다', NEED_BIN_CV, () => {
  const run = (env) => {
    const r = spawnSync(PY, ['-I', '-X', 'utf8', FINAL_SCRIPT, detailMp4, '--항목', '화소,끝,조용', '--json'], {
      encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, SYNK_최종본캐시: '끔', SYNK_검사이력: '끔', ...env },
    });
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    return { code: r.status, out: JSON.parse(r.stdout.trim().split(/\r?\n/).pop()) };
  };
  const a = run({});
  const b = run({ SYNK_FINAL_CHECK_ENGINE: 'python' });
  assert.equal(a.code, b.code);
  assert.deepEqual(a.out.걸림.map((x) => x.항목), b.out.걸림.map((x) => x.항목));
  closeDeep(a.out, b.out, 0.001);
  assert.ok([...a.out.걸림, ...a.out.알림].some((x) => x.항목 === '끝화소' || x.항목 === '화소'), '화소를 쟀다');
  assert.ok(a.out.알림.some((n) => n.항목 === '끝소리'), '끝 소리를 쟀다');
});

test('최종본검사: 바이너리가 없거나 실행이 실패해도 audio_rms · 화소가 파이썬 경로로 잰다', NEED_CV, () => {
  const code = `${LOAD_FINAL}
v = sys.argv[2]
w, h, fps, dur = m.probe(v)
a = m.audio_rms(v, dur)
r = m.rust_detail_ratios(v, (w, h), [10, 60])
full = m.pick(v, (w, h), [10, 60])
print(json.dumps({"rust": r is None, "len": len(a), "detail": {str(k): m.detail_ratio(g) for k, g in full.items()}}))`;
  for (const bin of [MISSING_BIN, process.execPath]) {
    const j = runPy(code, [FINAL_SCRIPT, shortAudioMp4], { SYNK_MEDIA_GATE_BIN: bin });
    assert.equal(j.rust, true, `${bin}: Rust를 못 쓰면 None`);
    assert.equal(j.len, 16);
  }
});

test('바탕소리관문 · 바탕잡음.py: 바이너리가 없는 PC에서도 파이썬으로 잰다', NEED_NP, () => {
  const r = withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => 바탕.runTool([noiseWav, shortWav]));
  assert.equal(r[0].파일, noiseWav);
  assert.ok(r[0].평탄도 > 0.4 && r[0].잡음초비율 === 1);
  assert.equal(r[1].못잼, '1초보다 짧거나 읽지 못했다');
});

test('정지구간: 바이너리가 없는 PC에서도 tblend 경로로 같은 판정을 낸다', () => {
  withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => {
    assert.equal(정지.rustFrameDiffs(freeze), null);
    const f = 정지.frameDiffs(freeze);
    assert.ok(f.length > 10);
    assert.ok(f.filter(([t]) => t > 1.1 && t < 2.4).every(([, v]) => v < 0.15), '멈춘 구간은 거의 멈춤');
  });
});

// ── GPT 6.2 Sol 교차 검수(GA2 · GA6 · GB2~GB6) 회귀: 형식이 어긋난 결과를 내는 가짜 실행기 ──
// node 실행 파일을 바이너리로 주고 NODE_OPTIONS --require로 미리 읽힌 스텁이 정해 둔 JSON을 찍고 종료 0으로 끝난다.
const STUB = path.join(dir, 'gate-stub.cjs');
fs.writeFileSync(STUB, `'use strict';
const a = process.argv.slice(2);
const files = a.slice(a.indexOf('--') + 1);
const mode = process.env.SYNK_STUB_MODE || '';
let out = process.env.SYNK_STUB_OUT || '{}';
if (mode === 'bg-empty') out = JSON.stringify(files.map((f) => ({ 파일: f, 길이: 3.4, 못잼: '' })));
process.stdout.write(out + '\\n');
process.exit(0);
`);
// NODE_OPTIONS의 큰따옴표 안에서는 역슬래시가 이스케이프로 읽히므로 슬래시로 적는다.
const stubEnv = (vars) => ({ SYNK_MEDIA_GATE_BIN: process.execPath, NODE_OPTIONS: `--require "${STUB.split(path.sep).join('/')}"`, ...vars });
// 띄워지면 SYNK_STUB_MARKER 자리에 표지 파일을 쓰고 종료 99로 끝나는 실행기(한 번도 안 띄웠음을 증명할 때)
const MARKER_STUB = path.join(dir, 'gate-marker.cjs');
fs.writeFileSync(MARKER_STUB, `'use strict';
require('node:fs').writeFileSync(process.env.SYNK_STUB_MARKER, 'ran');
process.exit(99);
`);
const markerEnv = (mark) => ({ SYNK_MEDIA_GATE_BIN: process.execPath, NODE_OPTIONS: `--require "${MARKER_STUB.split(path.sep).join('/')}"`, SYNK_STUB_MARKER: mark });

test('스텁 실행기가 정해 둔 JSON을 종료 0으로 찍는다(아래 회귀 시험의 전제)', () => {
  const r = spawnSync(process.execPath, ['detail-ratio', '--', 'x.mp4'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...stubEnv({ SYNK_STUB_OUT: '{"ratios":{"10":0.2}}' }) } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ratios: { 10: 0.2 } });
});

test('GA2: 빈 「못잼」 행을 내는 실행기는 바탕소리관문 · 바탕잡음.py 모두 파이썬으로 넘어간다', NEED_NP, () => {
  const files = [noiseWav];
  const env = stubEnv({ SYNK_STUB_MODE: 'bg-empty' });
  assert.equal(바탕.runRust(files, { ...process.env, ...env }), null);
  const r = withEnv(env, () => 바탕.runTool(files));
  assert.ok(r[0].평탄도 > 0.4 && !('못잼' in r[0]), '파이썬 measure() 결과');
  const py = spawnSync(PY, ['-I', '-X', 'utf8', BG_SCRIPT, ...files], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(JSON.parse(py.stdout), r);
  // 성공 행에 「못잼」이 같이 있거나 초수가 음수 · 길이(초, 내림)보다 커도 버린다
  for (const bad of [[{ 파일: noiseWav, 길이: 1, 평탄도: 0.5, 잡음초비율: 1, 초수: 2, 흔들림dB: 0.1, 음량dB: -10 }],
    [{ 파일: noiseWav, 길이: 3.4, 못잼: '', 평탄도: 0.5, 잡음초비율: 1, 초수: 3, 흔들림dB: 0.1, 음량dB: -10 }],
    [{ 파일: noiseWav, 길이: 3.4, 평탄도: 0.5, 잡음초비율: 1, 초수: -1, 흔들림dB: 0.1, 음량dB: -10 }]]) {
    assert.equal(바탕.runRust(files, { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify(bad) }) }), null);
  }
});

test('GA6: 초수가 길이(초, 내림)를 넘는 성공 행은 바탕소리관문 · 바탕잡음.py 모두 버리고 파이썬으로 잰다', NEED_NP, () => {
  const files = [noiseWav];
  const bad = [{ 파일: noiseWav, 길이: 1, 평탄도: 0.5, 잡음초비율: 1, 초수: 2, 흔들림dB: 0.1, 음량dB: -10 }];
  const env = stubEnv({ SYNK_STUB_OUT: JSON.stringify(bad) });
  assert.equal(바탕.runRust(files, { ...process.env, ...env }), null);
  const r = withEnv(env, () => 바탕.runTool(files));
  assert.ok(r[0].길이 > 3 && r[0].초수 === 3 && r[0].평탄도 > 0.4, `파이썬 measure() 결과: ${JSON.stringify(r[0])}`);
  const code = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('bg', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps(m.measure_rust(sys.argv[2:])))`;
  const py = spawnSync(PY, ['-I', '-X', 'utf8', '-c', code, BG_SCRIPT, ...files], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  assert.equal(py.status, 0, py.stderr);
  assert.equal(JSON.parse(py.stdout), null);
  const cli = spawnSync(PY, ['-I', '-X', 'utf8', BG_SCRIPT, ...files], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), r);
});

test('GA2 · A1 · GA4: 0으로 채운 성공 행 · 수치가 붙은 못잼 행은 거부하고, runRust는 받은 env를 실행기에 넘긴다', NEED_NP, () => {
  const files = [noiseWav];
  const via = (rows) => {
    const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify(rows) }) };
    // 스텁이 실제로 실행되어 정해 둔 JSON을 종료 0으로 찍는지 먼저 본다
    const r = spawnSync(env.SYNK_MEDIA_GATE_BIN, ['bg-noise', '--', ...files], { encoding: 'utf8', windowsHide: true, env });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rows);
    return 바탕.runRust(files, env);
  };
  const zero = [{ 파일: noiseWav, 길이: 0, 평탄도: 0, 잡음초비율: 0, 초수: 0, 흔들림dB: 0, 음량dB: 0 }];
  const mixed = [{ 파일: noiseWav, 길이: 3.4, 못잼: '오류', 평탄도: 0.5, 잡음초비율: 0.5, 초수: 3, 흔들림dB: 1, 음량dB: -20 }];
  assert.equal(via(zero), null, '0으로 채운 빈 성공 행');
  assert.equal(via(mixed), null, '못잼과 수치가 같이 있는 행');
  // 바른 행은 받는다 — process.env에는 스텁 설정이 없으니 받았다면 env가 실제로 넘어간 것이다
  const good = [{ 파일: noiseWav, 길이: 3.4, 평탄도: 0.5, 잡음초비율: 1, 초수: 3, 흔들림dB: 0.1, 음량dB: -10 }];
  const fail = [{ 파일: noiseWav, 길이: 1.2, 못잼: '소리를 끝까지 읽지 못했다(ffmpeg 종료 1)' }];
  assert.ok(!String(process.env.NODE_OPTIONS || '').includes('gate-stub'), '이 프로세스 env에는 스텁이 없다');
  assert.deepEqual(via(good), good);
  assert.deepEqual(via(fail), fail);
  // 바탕잡음.py measure_rust도 같은 조건으로 본다
  const code = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('bg', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps(m.measure_rust(sys.argv[2:])))`;
  for (const [rows, want] of [[zero, null], [mixed, null], [good, good], [fail, fail]]) {
    const py = spawnSync(PY, ['-I', '-X', 'utf8', '-c', code, BG_SCRIPT, ...files], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify(rows) }) } });
    assert.equal(py.status, 0, py.stderr);
    assert.deepEqual(JSON.parse(py.stdout), want, JSON.stringify(rows));
  }
});

test('GB4: 빈 frames를 내는 실행기는 정지구간.js가 tblend로 넘어간다', () => {
  const want = withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => 정지.frameDiffs(freeze));
  withEnv(stubEnv({ SYNK_STUB_OUT: '{"frames":[]}' }), () => {
    assert.equal(정지.rustFrameDiffs(freeze), null);
    assert.deepEqual(정지.frameDiffs(freeze), want);
  });
});

test('GB1: 한 쌍만 내는 · 장 수가 모자란 실행기는 rustFrameDiffs가 null이고 frameDiffs는 tblend로 전체 장을 낸다, 바른 목록은 env로 받는다', () => {
  const want = withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => 정지.frameDiffs(freeze));
  assert.ok(want.length > 50);
  withEnv(stubEnv({ SYNK_STUB_OUT: '{"frames":[[0.04,2]]}' }), () => {
    assert.equal(정지.rustFrameDiffs(freeze), null);
    assert.deepEqual(정지.frameDiffs(freeze), want);
  });
  assert.equal(정지.rustFrameDiffs(freeze, { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify({ frames: want.slice(0, -1) }) }) }), null, '한 장 모자람');
  assert.equal(정지.rustFrameDiffs(freeze, { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify({ frames: [...want].reverse() }) }) }), null, '시각이 거꾸로');
  // tblend와 같은 목록(nb_frames − 1장, 끝까지)은 받는다 — env 인자로만 스텁을 줬으니 env 전달도 확인된다
  assert.deepEqual(정지.rustFrameDiffs(freeze, { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify({ frames: want, stream: 0 }) }) }), want);
});

test('GA8 · GA1 · GA4: 스트림 번호가 다르거나 없고 · frames가 없고 · 장 수를 모르는 컨테이너면 rustFrameDiffs가 null이고 tblend로 넘어간다', () => {
  const want = withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => 정지.frameDiffs(freeze));
  const via = (file, out) => 정지.rustFrameDiffs(file, { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify(out) }) });
  assert.deepEqual(via(freeze, { frames: want, stream: 0 }), want, '전제: 바른 응답은 받는다');
  assert.equal(via(freeze, { frames: want, stream: 1 }), null, '실제 비디오 스트림(0)과 다른 번호');
  assert.equal(via(freeze, { frames: want }), null, '스트림 번호 없음');
  assert.equal(via(freeze, { frames: want, stream: -1 }), null, '음수 번호');
  assert.equal(via(freeze, { frames: want, stream: '0' }), null, '글자 번호');
  assert.equal(via(freeze, { stream: 0 }), null, 'frames 없음');
  // nb_frames가 없는 컨테이너(Matroska)는 장 수를 대 볼 수 없으니 받지 않는다
  const mkv = path.join(dir, 'freeze_nb.mkv');
  ff(['-i', freeze, '-c', 'copy', mkv]);
  const nb = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames', '-of', 'default=nw=1:nk=1', mkv], { encoding: 'utf8' }).trim();
  assert.ok(!/^\d+$/.test(nb), `전제: mkv에는 nb_frames가 없다(${nb})`);
  assert.equal(via(mkv, { frames: want, stream: 0 }), null, 'nb_frames 없음');
  withEnv(stubEnv({ SYNK_STUB_OUT: JSON.stringify({ frames: want, stream: 1 }) }), () => {
    assert.deepEqual(정지.frameDiffs(freeze), want, '번호가 다르면 tblend 결과');
  });
});

test('GB3 · GB4 · GB7: 0 붙은 중복 장 키 · 309자리 정수는 Rust 결과를 버리고(None) 폴백 사유를 stderr 한 줄로 남긴다', NEED_CV, () => {
  const code = `${LOAD_FINAL}
print(json.dumps(m.rust_detail_ratios(sys.argv[2], (320, 568), [24, 60]) is None))`;
  const huge = '1' + '0'.repeat(309);
  for (const out of ['{"ratios":{"24":0.10,"024":null}}', `{"ratios":{"24": ${huge}}}`]) {
    assert.equal(runPy(code, [FINAL_SCRIPT, detailMp4], stubEnv({ SYNK_STUB_OUT: out })), true, out);
  }
  const r = spawnSync(PY, ['-I', '-X', 'utf8', '-c', code, FINAL_SCRIPT, detailMp4], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...stubEnv({ SYNK_STUB_OUT: '{"ratios":{}}' }) } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /^\[media-gate\] 최종본검사 폴백: detail-ratio/m);
  // 꺼 두었거나 실행기가 없으면 조용하다
  for (const env of [{ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, stubEnv({ SYNK_STUB_OUT: '{"ratios":{}}', SYNK_FINAL_CHECK_ENGINE: 'python' })]) {
    const q = spawnSync(PY, ['-I', '-X', 'utf8', '-c', code, FINAL_SCRIPT, detailMp4], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
    assert.equal(q.status, 0, q.stderr);
    assert.doesNotMatch(q.stderr, /media-gate/);
  }
});

test('audio_rms: 표본이 없을 때 오디오 트랙이 정말 없으면 None, 트랙이 있거나 ffprobe가 실패하면 못잼(오류)', NEED_CV, () => {
  // ffmpeg가 종료 0으로 표본 0개를 내는 경우를 흉내 낸다(ffprobe는 실제로 돈다, 둘째 인자가 "probe-fail"이면 ffprobe도 실패).
  const code = `${LOAD_FINAL}
real = m.subprocess.run
class R:
    def __init__(self, code): self.returncode, self.stdout, self.stderr = code, b"", b""
def fake(cmd, *a, **k):
    if cmd[0] == "ffmpeg": return R(0)
    if cmd[0] == "ffprobe" and sys.argv[3] == "probe-fail": return R(1)
    return real(cmd, *a, **k)
m.subprocess.run = fake
try:
    print(json.dumps({"ok": m.audio_rms(sys.argv[2]) is None}))
except RuntimeError as e:
    print(json.dumps({"error": str(e)}))`;
  assert.deepEqual(runPy(code, [FINAL_SCRIPT, fpSilent, '']), { ok: true }, '오디오 트랙 없음 → 소리 없음');
  assert.deepEqual(runPy(code, [FINAL_SCRIPT, detailMp4, '']), { error: '소리 트랙을 읽지 못했다' }, '트랙이 있는데 표본 0');
  assert.deepEqual(runPy(code, [FINAL_SCRIPT, fpSilent, 'probe-fail']), { error: '소리 트랙을 읽지 못했다' }, '파일은 있는데 ffprobe 실패');
  assert.deepEqual(runPy(code, [FINAL_SCRIPT, path.join(dir, '없는 영상.mp4'), 'probe-fail']), { ok: true }, '없는 파일은 예전처럼 None');
});

test('GA10: 중복 JSON 키를 내는 실행기는 rust_detail_ratios가 None(파이썬으로)', NEED_CV, () => {
  const code = `${LOAD_FINAL}
print(json.dumps(m.rust_detail_ratios(sys.argv[2], (320, 568), [24, 60]) is None))`;
  const out = '{"ratios":{"24":0.10,"24":null}}';
  // 전제: 스텁이 중복 키 글을 그대로 찍는다
  const r = spawnSync(process.execPath, ['detail-ratio', '--', 'x.mp4'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...stubEnv({ SYNK_STUB_OUT: out }) } });
  assert.equal(r.stdout.trim(), out);
  assert.equal(runPy(code, [FINAL_SCRIPT, detailMp4], stubEnv({ SYNK_STUB_OUT: out })), true);
});

test('GB3 · GB5: 빈 ratios · 비ASCII 숫자 키 · 빠진 장은 rust_detail_ratios가 None', NEED_CV, () => {
  const code = `${LOAD_FINAL}
print(json.dumps([m.rust_detail_ratios(sys.argv[2], (320, 568), [10, 60]), m.rust_detail_ratios(sys.argv[2], (320, 568), [10, 60], require_all=True)]))`;
  for (const [out, want] of [['{"ratios":{}}', [null, null]], ['{"ratios":{"²":0.11}}', [null, null]], ['{"ratios":{"10":0.2}}', [{ 10: 0.2 }, null]]]) {
    assert.deepEqual(runPy(code, [FINAL_SCRIPT, detailMp4], stubEnv({ SYNK_STUB_OUT: out })), want, out);
  }
});

test('GA6: 최종본검사 CLI는 실행기 실패 · 빈 ratios에도 SYNK_FINAL_CHECK_ENGINE=python과 종료 코드 · JSON이 같다', NEED_CV, () => {
  const run = (env) => {
    const r = spawnSync(PY, ['-I', '-X', 'utf8', FINAL_SCRIPT, detailMp4, '--항목', '화소,끝,조용', '--json'], {
      encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, SYNK_최종본캐시: '끔', SYNK_검사이력: '끔', ...env },
    });
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    return { code: r.status, out: JSON.parse(r.stdout.trim().split(/\r?\n/).pop()) };
  };
  const base = run({ SYNK_FINAL_CHECK_ENGINE: 'python' });
  for (const env of [
    { SYNK_MEDIA_GATE_BIN: process.execPath },
    stubEnv({ SYNK_STUB_OUT: '{"ratios":{}}' }),
  ]) {
    const got = run(env);
    assert.equal(got.code, base.code);
    assert.deepEqual(got.out, base.out);
  }
  assert.ok([...base.out.걸림, ...base.out.알림].some((x) => x.항목 === '끝화소' || x.항목 === '화소'), '화소를 쟀다');
});

test('GB2: 캐시자리는 엔진 전환 · 실행기 경로가 바뀌면 다른 자리를 낸다', NEED_CV, () => {
  const code = `${LOAD_FINAL}
print(json.dumps(m.캐시자리(sys.argv[2], {"화소"}, "")))`;
  const at = (env) => runPy(code, [FINAL_SCRIPT, detailMp4], { SYNK_최종본캐시: '', SYNK_MEDIA_GATE_BIN: MISSING_BIN, ...env });
  const a = at({});
  assert.ok(a);
  assert.equal(at({}), a, '같은 환경은 같은 자리');
  const others = [at({ SYNK_FINAL_CHECK_ENGINE: 'python' }), at({ SYNK_MEDIA_GATE_BIN: process.execPath })];
  assert.equal(new Set([a, ...others]).size, 3);
  assert.equal(at({ SYNK_FINAL_CHECK_AUDIO_ENGINE: 'rust' }), a, '없앤 소리 엔진 변수는 열쇠에 들지 않는다');
  // GA9 · GB5: 같은 경로 · 같은 길이 · 같은 수정 시각으로 내용만 바꾼 실행기도 다른 자리
  const fakeBin = path.join(dir, 'fake-gate.bin');
  const when = new Date('2026-12-01T00:00:00Z');
  fs.writeFileSync(fakeBin, 'AAAA');
  fs.utimesSync(fakeBin, when, when);
  const before = at({ SYNK_MEDIA_GATE_BIN: fakeBin });
  fs.writeFileSync(fakeBin, 'BBBB');
  fs.utimesSync(fakeBin, when, when);
  const st = fs.statSync(fakeBin);
  assert.equal(st.size, 4);
  assert.equal(st.mtimeMs, when.getTime());
  const after = at({ SYNK_MEDIA_GATE_BIN: fakeBin });
  assert.ok(before && after);
  assert.notEqual(after, before, '내용이 바뀌면 다른 자리');
});

// ── Fable 5.2 Wave 4 검토: 잘린 MP4(faststart 10초 파일을 60% 바이트에서 자름) ──
// moov가 앞에 있어 헤더는 10초 · 전체 장 수를 말하지만 FFmpeg는 종료 0으로 앞 6초 남짓만 푼다.
// 어느 엔진(Rust · tblend · 파이썬)으로 재도 성공 결과로 통과시키면 안 된다.
const fullMp4 = path.join(dir, 'full10.mp4');
ff([
  '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=24:d=10',
  '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.2:duration=10:sample_rate=44100:seed=11',
  '-map', '0:v', '-map', '1:a', '-pix_fmt', 'yuv420p', ...ENC, '-c:a', 'aac', '-movflags', '+faststart', '-t', '10', fullMp4,
]);
const cutMp4 = path.join(dir, 'cut60.mp4');
{
  const buf = fs.readFileSync(fullMp4);
  fs.writeFileSync(cutMp4, buf.subarray(0, Math.floor(buf.length * 0.6)));
}

test('잘린 MP4 전제: 헤더는 10초인데 FFmpeg는 앞부분만 푼다', () => {
  const head = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration', '-of', 'default=nw=1:nk=1', cutMp4], { encoding: 'utf8' }).trim();
  assert.ok(Number(head) > 9, `오디오 스트림 길이 ${head}`);
  const pcm = spawnSync('ffmpeg', ['-v', 'error', '-i', cutMp4, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { maxBuffer: 64 * 1024 * 1024 });
  const sec = pcm.stdout.length / 4 / 8000;
  assert.ok(sec > 1 && sec < 9, `푼 소리 ${sec}초`);
});

test('정지구간 frameDiffs: 잘린 MP4는 tblend 폴백 · Rust 어느 길이든 예외로 막고, 온전한 파일은 통과한다', () => {
  const envs = [{ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, { SYNK_STILL_ENGINE: 'ffmpeg' }, stubEnv({ SYNK_STUB_OUT: '{"frames":[[0.04,2]],"stream":0}' })];
  if (HAS_BIN) envs.push({});
  for (const env of envs) {
    withEnv(env, () => {
      assert.throws(() => 정지.frameDiffs(cutMp4), /끝까지 읽지 못했다/, JSON.stringify(env));
      assert.ok(정지.frameDiffs(fullMp4).length >= 238, `온전한 파일: ${JSON.stringify(env)}`);
    });
  }
  // CLI도 성공 판정(allPass)을 내지 않는다
  const cli = spawnSync(process.execPath, [STILL_CLI, cutMp4, '--json'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_MEDIA_GATE_BIN: MISSING_BIN } });
  assert.notEqual(cli.status, 0, cli.stdout);
  assert.doesNotMatch(cli.stdout, /"allPass":\s*true/);
});

test('정지구간: 실행기가 있는데 못 쓰면 stderr에 폴백 한 줄, 꺼 두었거나 없으면 조용하다', () => {
  const run = (env) => {
    const lines = [];
    const orig = process.stderr.write;
    process.stderr.write = (chunk, ...rest) => { lines.push(String(chunk)); return true; };
    try {
      withEnv(env, () => 정지.frameDiffs(freeze));
    } finally {
      process.stderr.write = orig;
    }
    return lines.join('');
  };
  assert.match(run(stubEnv({ SYNK_STUB_OUT: '{"frames":[]}' })), /^\[media-gate\] 정지구간 폴백: frames 없음$/m);
  for (const env of [{ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, stubEnv({ SYNK_STUB_OUT: '{"frames":[]}', SYNK_STILL_ENGINE: 'ffmpeg' })]) {
    assert.doesNotMatch(run(env), /media-gate/);
  }
});

test('바탕소리관문 runTool · 바탕잡음.py: 잘린 MP4는 엔진과 상관없이 못잼, 온전한 파일과 소리가 짧은 영상은 성공 행', NEED_NP, () => {
  const files = [cutMp4, fullMp4, shortAudioMp4];
  const check = (rows, where) => {
    assert.ok(rows[0].못잼 && !('평탄도' in rows[0]), `${where} 잘린 파일: ${JSON.stringify(rows[0])}`);
    assert.ok(!rows[1].못잼 && rows[1].초수 >= 9, `${where} 온전한 파일: ${JSON.stringify(rows[1])}`);
    assert.ok(!('못잼' in rows[2]) || rows[2].못잼 !== '소리를 끝까지 읽지 못했다(길이 부족)', `${where} 소리 2초 · 영상 4초는 길이 부족이 아니다: ${JSON.stringify(rows[2])}`);
  };
  const envs = [{ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, { SYNK_BG_NOISE_ENGINE: 'python' }];
  if (HAS_BIN) envs.push({});
  for (const env of envs) {
    const rows = withEnv(env, () => 바탕.runTool(files));
    check(rows, `runTool ${JSON.stringify(env)}`);
    const py = spawnSync(PY, ['-I', '-X', 'utf8', BG_SCRIPT, ...files], { encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, ...env } });
    assert.equal(py.status, 0, py.stderr);
    check(JSON.parse(py.stdout), `바탕잡음.py ${JSON.stringify(env)}`);
  }
  // 실행기가 잘린 파일에 성공 행을 내도(종료 0) 파이썬 measure()로 다시 재어 못잼이 된다
  const lie = [{ 파일: cutMp4, 길이: 6, 평탄도: 0.3, 잡음초비율: 0.5, 초수: 6, 흔들림dB: 0.5, 음량dB: -20 }];
  const got = withEnv(stubEnv({ SYNK_STUB_OUT: JSON.stringify(lie) }), () => 바탕.runTool([cutMp4]));
  assert.equal(got.length, 1);
  assert.equal(got[0].못잼, '소리를 끝까지 읽지 못했다(길이 부족)', JSON.stringify(got));
  assert.ok(!('평탄도' in got[0]));
});

// ── Wave 4 r3 잔여(GA1~GA6) 회귀 ──
const BG_LOAD = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('bg', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)`;

test('GA1 · GA6: 잘린 MP4는 audio_rms()가 −90dB로 채우지 않고 오류를 내고, 최종본검사 CLI는 끝 · 조용을 못잼으로 적는다', NEED_CV, () => {
  const code = `${LOAD_FINAL}
out = {}
for key, v in (("cut", sys.argv[2]), ("full", sys.argv[3]), ("short", sys.argv[4])):
    try:
        a = m.audio_rms(v, float(sys.argv[5 if key != "short" else 6]))
        out[key] = {"len": len(a), "pad": int(sum(1 for d in a if d == -90.0))}
    except RuntimeError as e:
        out[key] = {"error": str(e)}
print(json.dumps(out))`;
  const j = runPy(code, [FINAL_SCRIPT, cutMp4, fullMp4, shortAudioMp4, '10.0', '4.0']);
  assert.deepEqual(j.cut, { error: '소리를 끝까지 읽지 못했다(길이 부족)' });
  assert.equal(j.full.len, 40);
  assert.equal(j.short.len, 16, '소리 2초 · 영상 4초는 끝을 −90dB로 채운다');
  assert.ok(j.short.pad >= 7, JSON.stringify(j.short));
  const r = spawnSync(PY, ['-I', '-X', 'utf8', FINAL_SCRIPT, cutMp4, '--항목', '끝,조용', '--json'], {
    encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, SYNK_최종본캐시: '끔', SYNK_검사이력: '끔', SYNK_MEDIA_GATE_BIN: MISSING_BIN },
  });
  const out = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  const failed = (out.못잼 || []).map((x) => x.항목);
  assert.ok(failed.includes('끝') && failed.includes('조용'), `${r.status} ${r.stdout}`);
  // 공개 기록에는 예외 형 이름만 싣는다(error_text) — 문구는 위 audio_rms() 직접 호출에서 확인했다.
  assert.ok((out.못잼 || []).every((x) => x.오류 === 'RuntimeError'), JSON.stringify(out.못잼));
});

test('GA2 · GA5: _probe_audio_stream()은 ffprobe가 {} · {"streams": null}을 내면 트랙 없음([])이 아니라 None', NEED_CV, () => {
  const code = `${LOAD_FINAL}
class R:
    def __init__(self, out): self.returncode, self.stdout, self.stderr = 0, out, b""
res = {}
for body in ("{}", '{"streams": null}', '{"streams": {}}', '{"streams": []}'):
    m.subprocess.run = lambda cmd, *a, _b=body, **k: R(_b.encode())
    res[body] = m._probe_audio_stream("x.mp4")
print(json.dumps(res))`;
  assert.deepEqual(runPy(code, [FINAL_SCRIPT]), { '{}': null, '{"streams": null}': null, '{"streams": {}}': null, '{"streams": []}': [] });
});

// 첫 오디오 트랙 10초 모노, 둘째 4초 스테레오(기본 트랙 표시) — FFmpeg는 둘째 트랙을 기본으로 고른다.
const multiMp4 = path.join(dir, 'multi_audio.mp4');
ff([
  '-f', 'lavfi', '-i', 'color=c=0x404040:s=96x64:r=24:d=10',
  '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.2:duration=10:sample_rate=44100:seed=5',
  '-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.2:duration=4:sample_rate=44100:seed=6',
  '-filter_complex', '[2]aformat=channel_layouts=stereo[st]',
  '-map', '0:v', '-map', '1:a', '-map', '[st]', '-pix_fmt', 'yuv420p', ...ENC, '-c:a', 'aac', '-ac:a:0', '1',
  '-disposition:a:0', '0', '-disposition:a:1', 'default', multiMp4,
]);

test('GA3: 오디오 트랙이 여럿이면 실제로 고른 트랙 길이와 대어 길이 부족 오탐이 없다', NEED_CV, () => {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index,duration,channels', '-of', 'json', multiMp4], { encoding: 'utf8' })).streams;
  assert.equal(probe.length, 2);
  assert.ok(Number(probe[0].duration) > 9 && probe[0].channels === 1 && Number(probe[1].duration) < 5 && probe[1].channels === 2, JSON.stringify(probe));
  const pick = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', multiMp4, '-vn', '-ac', '1', '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true });
  assert.match(pick.stderr, new RegExp(`Stream #0:${probe[1].index}\\s*->\\s*#0:0`), 'FFmpeg가 둘째(4초) 트랙을 고른다');
  const envs = [{ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, { SYNK_BG_NOISE_ENGINE: 'python' }];
  if (HAS_BIN) envs.push({});
  for (const env of envs) {
    const rows = withEnv(env, () => 바탕.runTool([multiMp4]));
    assert.ok(!('못잼' in rows[0]) && rows[0].초수 >= 3 && rows[0].길이 < 5, `runTool ${JSON.stringify(env)}: ${JSON.stringify(rows[0])}`);
  }
  const py = spawnSync(PY, ['-I', '-X', 'utf8', BG_SCRIPT, '--python', multiMp4], { encoding: 'utf8', windowsHide: true, timeout: 300000 });
  assert.equal(py.status, 0, py.stderr);
  const row = JSON.parse(py.stdout)[0];
  assert.ok(!('못잼' in row) && row.초수 >= 3, JSON.stringify(row));
  // 실행기가 고른 트랙을 모른 채 성공 행을 내도 runRust · measure_rust는 받지 않고 파이썬으로 넘긴다
  const fake = [{ 파일: multiMp4, 길이: 4, 평탄도: 0.5, 잡음초비율: 1, 초수: 4, 흔들림dB: 0.1, 음량dB: -10 }];
  const env = stubEnv({ SYNK_STUB_OUT: JSON.stringify(fake) });
  assert.equal(바탕.runRust([multiMp4], { ...process.env, ...env }), null);
  const mr = spawnSync(PY, ['-I', '-X', 'utf8', '-c', `${BG_LOAD}\nprint(json.dumps(m.measure_rust(sys.argv[2:])))`, BG_SCRIPT, multiMp4], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  assert.equal(mr.status, 0, mr.stderr);
  assert.equal(JSON.parse(mr.stdout), null);
  const code = `${LOAD_FINAL}
a = m.audio_rms(sys.argv[2], 10.0)
print(json.dumps({"len": len(a), "pad": int(sum(1 for d in a if d == -90.0))}))`;
  const j = runPy(code, [FINAL_SCRIPT, multiMp4]);
  assert.equal(j.len, 40);
  assert.ok(j.pad >= 20, `고른 4초 트랙 뒤는 −90dB 채움: ${JSON.stringify(j)}`);
});

test('GA4: Rust가 온전한 파일에 길이 부족 성공 행을 내면 못잼 대신 파이썬 measure()로 다시 재어 정상 수치를 낸다', NEED_NP, () => {
  const short = [{ 파일: fullMp4, 길이: 2, 평탄도: 0.5, 잡음초비율: 1, 초수: 2, 흔들림dB: 0.1, 음량dB: -10 }];
  const env = stubEnv({ SYNK_STUB_OUT: JSON.stringify(short) });
  assert.equal(바탕.runRust([fullMp4], { ...process.env, ...env }), null);
  const want = withEnv({ SYNK_MEDIA_GATE_BIN: MISSING_BIN }, () => 바탕.runTool([fullMp4]));
  assert.ok(!('못잼' in want[0]) && want[0].초수 >= 9, JSON.stringify(want));
  const got = withEnv(env, () => 바탕.runTool([fullMp4]));
  assert.deepEqual(got, want);
  const mr = spawnSync(PY, ['-I', '-X', 'utf8', '-c', `${BG_LOAD}\nprint(json.dumps(m.measure_rust(sys.argv[2:])))`, BG_SCRIPT, fullMp4], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  assert.equal(mr.status, 0, mr.stderr);
  assert.equal(JSON.parse(mr.stdout), null);
  assert.match(mr.stderr, /바탕잡음 폴백: 길이 부족/);
  const cli = spawnSync(PY, ['-I', '-X', 'utf8', BG_SCRIPT, fullMp4], { encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, ...env } });
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), want);
});

// ── Wave 4 r4 잔여(GA1~GA3 · audio_rms 길이 경계) 회귀 ──
test('GA1~GA3 r4: audio_rms()는 0.25초 한 칸이라도 덜 읽거나 고른 트랙 길이를 모르면 −90dB로 채우지 않고 오류', NEED_CV, () => {
  // ffmpeg가 종료 0으로 9.25초(16kHz 148,000표본 · 37칸)만 내는 경우와 ffprobe 길이를 흉내 낸다.
  const code = `${LOAD_FINAL}
class R:
    def __init__(self, out): self.returncode, self.stdout, self.stderr = 0, out, b""
samples = (0.1 * np.ones(int(float(sys.argv[3]) * 16000), np.float32)).tobytes()
m.subprocess.run = lambda cmd, *a, **k: R(samples)
streams = {"ten": [{"index": 1, "duration": "10.0"}], "none": None, "nodur": [{"index": 1}], "zero": [{"index": 1, "duration": "0"}], "mkv": [{"index": 1, "start_time": "0.000000", "tags": {"DURATION": "00:00:10.000000000"}}], "mkvnost": [{"index": 1, "tags": {"DURATION": "00:00:10.000000000"}}]}[sys.argv[4]]
m._probe_audio_stream = lambda p: streams
try:
    a = m.audio_rms(sys.argv[2], 10.0)
    print(json.dumps({"len": len(a), "pad": int(sum(1 for d in a if d == -90.0))}))
except RuntimeError as e:
    print(json.dumps({"error": str(e)}))`;
  const run = (secs, kind) => runPy(code, [FINAL_SCRIPT, fullMp4, String(secs), kind]);
  assert.deepEqual(run(9.25, 'ten'), { error: '소리를 끝까지 읽지 못했다(길이 부족)' }, '10초 트랙에서 37칸만 읽음');
  assert.deepEqual(run(9.75, 'ten'), { error: '소리를 끝까지 읽지 못했다(길이 부족)' }, '마지막 한 칸(39칸)만 모자라도 오류');
  assert.deepEqual(run(10.0, 'ten'), { len: 40, pad: 0 }, '40칸 다 읽으면 정상');
  // MKV · WebM은 트랙 길이를 tags.DURATION에만 적는다 — 이 길이로도 같은 경계를 본다.
  assert.deepEqual(run(10.0, 'mkv'), { len: 40, pad: 0 }, 'MKV 꼬리표 길이 10초 · 40칸');
  assert.deepEqual(run(9.25, 'mkv'), { error: '소리를 끝까지 읽지 못했다(길이 부족)' }, 'MKV 꼬리표 길이 10초 · 37칸');
  for (const kind of ['none', 'nodur', 'zero', 'mkvnost']) {
    assert.deepEqual(run(10.0, kind), { error: '소리 트랙 길이를 확인하지 못했다' }, `고른 트랙 길이 모름(${kind})`);
  }
});

// ── Wave 4 r5 잔여(GA1 · MKV tags.DURATION − start_time) 회귀 ──
// 10초 검정 영상 + 2초 늦게 시작하는 8초 사인파(16kHz PCM) — MKV는 tags.DURATION에 끝 시각(10초)을 적는다.
const delayedMkv = path.join(dir, 'delayed.mkv');
ff([
  '-f', 'lavfi', '-i', 'color=c=black:s=96x64:r=24:d=10',
  '-itsoffset', '2.0', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=8',
  '-map', '0:v', '-map', '1:a', '-pix_fmt', 'yuv420p', ...ENC, '-c:a', 'pcm_s16le', delayedMkv,
]);

test('GA1 r5: 늦게 시작하는 MKV 오디오는 tags.DURATION에서 start_time을 빼 길이 부족 오탐이 없고, 앞 6초만 읽으면 차단', NEED_CV, () => {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index,start_time,duration:stream_tags=DURATION', '-of', 'json', delayedMkv], { encoding: 'utf8' })).streams;
  assert.equal(probe.length, 1);
  assert.ok(Math.abs(Number(probe[0].start_time) - 2.0) < 0.05, `start_time ≈ 2.0: ${JSON.stringify(probe)}`);
  assert.match(String(probe[0].tags?.DURATION), /^00:00:10\./, `tags.DURATION = 00:00:10…: ${JSON.stringify(probe)}`);
  assert.ok(!('duration' in probe[0]), 'MKV 트랙에는 duration이 없다');
  const code = `${LOAD_FINAL}
real_run = m.subprocess.run
def cut_run(cmd, *a, **k):
    r = real_run(cmd, *a, **k)
    if cmd[0] == "ffmpeg":
        r.stdout = r.stdout[: 6 * 16000 * 4]
    return r
out = {}
for key in ("full", "cut"):
    m.subprocess.run = real_run if key == "full" else cut_run
    try:
        a = m.audio_rms(sys.argv[2])
        out[key] = {"len": len(a)}
    except RuntimeError as e:
        out[key] = {"error": str(e)}
print(json.dumps(out))`;
  const j = runPy(code, [FINAL_SCRIPT, delayedMkv]);
  assert.deepEqual(j.full, { len: 32 }, '8초 오디오 · 32칸(길이 부족 오탐 없음)');
  assert.deepEqual(j.cut, { error: '소리를 끝까지 읽지 못했다(길이 부족)' }, '앞 6초(24칸)만 읽으면 차단');
});

// ── Wave 4 r6 잔여(GA1 · WebM Opus 초기 패딩 음수 start_time) 회귀 ──
// 6초 사인파를 libopus WebM으로 — Opus는 앞 패딩 때문에 start_time이 −0.007처럼 음수로 잡힌다.
const opusWebm = path.join(dir, 'opus.webm');
ff(['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6', '-c:a', 'libopus', '-b:a', '64k', opusWebm]);

test('GA1 r6: WebM Opus의 음수 start_time(초기 패딩)은 0으로 보아 길이 부족 오탐이 없고, 덜 읽으면 차단', NEED_CV, () => {
  // 1) 실제 libopus WebM: 전체 PCM(24칸)은 통과, 앞 5초(20칸)만 읽으면 차단.
  const real = `${LOAD_FINAL}
real_run = m.subprocess.run
def cut_run(cmd, *a, **k):
    r = real_run(cmd, *a, **k)
    if cmd[0] == "ffmpeg":
        r.stdout = r.stdout[: 5 * 16000 * 4]
    return r
out = {}
for key in ("full", "cut"):
    m.subprocess.run = real_run if key == "full" else cut_run
    try:
        a = m.audio_rms(sys.argv[2])
        out[key] = {"len": len(a)}
    except RuntimeError as e:
        out[key] = {"error": str(e)}
print(json.dumps(out))`;
  const j = runPy(real, [FINAL_SCRIPT, opusWebm]);
  assert.deepEqual(j.full, { len: 24 }, '6초 Opus · 24칸(음수 start_time 오탐 없음)');
  assert.deepEqual(j.cut, { error: '소리를 끝까지 읽지 못했다(길이 부족)' }, '앞 5초(20칸)만 읽으면 차단');

  // 2) 실제 WebM Opus 메타데이터 모양(start_time −0.007, tags.DURATION 15.008초)을 모의로 넣는다.
  const mock = `${LOAD_FINAL}
class R:
    def __init__(self, out): self.returncode, self.stdout, self.stderr = 0, out, b""
samples = (0.1 * np.ones(int(sys.argv[3]), np.float32)).tobytes()
m.subprocess.run = lambda cmd, *a, **k: R(samples)
m._probe_audio_stream = lambda p: [{"index": 1, "start_time": "-0.007000", "tags": {"DURATION": "00:00:15.008000000"}}]
try:
    a = m.audio_rms(sys.argv[2])
    print(json.dumps({"len": len(a)}))
except RuntimeError as e:
    print(json.dumps({"error": str(e)}))`;
  assert.deepEqual(runPy(mock, [FINAL_SCRIPT, opusWebm, '240000']), { len: 60 }, '15.0초 · 60칸 통과');
  assert.deepEqual(runPy(mock, [FINAL_SCRIPT, opusWebm, '232000']), { error: '소리를 끝까지 읽지 못했다(길이 부족)' }, '14.5초 · 58칸 차단');
});

// ──────────────────────────────────────────────────────────────────────────
// Wave 5: voice-check(목소리엉킴.py analyse · top_pitch) 패리티 · 경계 · 폴백
// ──────────────────────────────────────────────────────────────────────────
const 검사 = require('../tools/올리기전검사.js');
const VOICE_SCRIPT = path.join(TOOLS, '목소리엉킴.py');

// 합성 소리: 220Hz 기본음 + 배음(모음 꼴, 떨림 포함) · 700Hz 고음 · 잡음 섞인 엉킨 소리 · 무음
const voicedWav = path.join(dir, 'voiced220.wav');
ff(['-f', 'lavfi', '-i', 'aevalsrc=(0.5*sin(2*PI*220*t)+0.25*sin(2*PI*440*t)+0.12*sin(2*PI*660*t)+0.06*sin(2*PI*880*t))*(0.6+0.4*sin(2*PI*1.5*t)):s=48000:d=2', voicedWav]);
const highWav = path.join(dir, 'high700.wav');
ff(['-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*(700+40*sin(2*PI*2*t))*t)+0.15*sin(2*PI*1400*t):s=44100:d=1.5', highWav]);
const tangleWav = path.join(dir, 'tangle.wav');
ff(['-f', 'lavfi', '-i', 'aevalsrc=0.35*sin(2*PI*250*t)+0.2*sin(2*PI*500*t):s=24000:d=2',
  '-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.6:duration=2:sample_rate=24000:seed=7',
  '-filter_complex', '[0][1]amix=inputs=2:normalize=0', tangleWav]);
const silentWav = path.join(dir, 'silent.wav');
ff(['-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '1', silentWav]);
const VOICE_FILES = [voicedWav, highWav, tangleWav, silentWav];

/** 32비트 float mono WAV(NaN 표본을 일부러 넣는다). */
function floatWav(file, samples, sr = 16000) {
  const data = Buffer.alloc(samples.length * 4);
  samples.forEach((v, i) => data.writeFloatLE(v, i * 4));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
  return file;
}
const nanWav = floatWav(path.join(dir, 'nan.wav'), Array.from({ length: 16000 }, (_, i) => (i === 8000 ? NaN : 0.3 * Math.sin(2 * Math.PI * 220 * i / 16000))));

const voiceRust = (args, env = {}) => spawnSync(BIN, ['voice-check', ...args], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
const voiceCli = (args, env = {}) => spawnSync(PY, ['-X', 'utf8', VOICE_SCRIPT, ...args], { encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, ...env } });

// 파이썬 함수(analyse · top_pitch)를 직접 불러 voice-check JSON과 같은 꼴로 만든다.
const PY_VOICE = `import importlib.util, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
out = []
for f in sys.argv[2:]:
    a = m.analyse(m.load(f))
    if not a:
        out.append({"파일": f, "모음없음": True}); continue
    v = np.array([x[1] for x in a])
    out.append({"파일": f, "프레임": len(v), "엉킨비율": float(100 * (v > 0.35).mean()), "최악3": float(np.sort(v)[-3:].mean()),
                "중앙": float(np.median(v)), "중앙기본음": float(np.median([x[2] for x in a])), "최고음높이": m.top_pitch(f)})
print(json.dumps(out, ensure_ascii=False))`;

test('voice-check: --simd-info에 7개 서브커맨드가 실리고 voice-check가 들어 있다', NEED_BIN, () => {
  const info = JSON.parse(spawnSync(BIN, ['--simd-info'], { encoding: 'utf8', windowsHide: true }).stdout.trim());
  assert.deepEqual(info.subcommands, ['motion-color', 'media-fp', 'bg-noise', 'freeze-check', 'detail-ratio', 'audio-rms', 'voice-check']);
});

test('voice-check: 유성 · 고음 · 엉킴 · 무음 WAV에서 프레임 · 엉킨비율 · 최악3 · 중앙 · 중앙기본음 · 최고음높이가 파이썬과 같다', NEED_BIN_NP, () => {
  const r = voiceRust(['--', ...VOICE_FILES]);
  assert.equal(r.status, 0, r.stderr);
  const rust = JSON.parse(r.stdout);
  const py = runPy(PY_VOICE, [VOICE_SCRIPT, ...VOICE_FILES]);
  assert.equal(rust.length, 4);
  rust.forEach((m, i) => {
    assert.equal(m.파일, VOICE_FILES[i], '입력 원문 · 순서 그대로');
    if (py[i].모음없음) { assert.deepEqual(m, py[i]); return; }
    assert.equal(m.프레임, py[i].프레임, `${i} 프레임`);
    for (const k of ['엉킨비율', '최악3', '중앙', '중앙기본음']) assert.ok(Math.abs(m[k] - py[i][k]) <= 1e-9 * Math.max(1, Math.abs(py[i][k])), `${i} ${k}: ${m[k]} vs ${py[i][k]}`);
    assert.equal(m.최고음높이 === null, py[i].최고음높이 === null, `${i} 최고음높이 있음/없음`);
    if (m.최고음높이 !== null) assert.ok(Math.abs(m.최고음높이 - py[i].최고음높이) <= 1e-6, `${i} 최고음높이 ${m.최고음높이} vs ${py[i].최고음높이}`);
  });
  // 성질: 깨끗한 220Hz 모음은 엉킴 0 · 기본음 16000/73, 고음은 600Hz를 넘고, 잡음 섞인 소리가 더 엉키고, 무음은 모음 없음
  assert.equal(rust[0].엉킨비율, 0);
  assert.ok(Math.abs(rust[0].중앙기본음 - 16000 / 73) < 1e-9, String(rust[0].중앙기본음));
  assert.ok(rust[1].최고음높이 > 600, String(rust[1].최고음높이));
  assert.ok(rust[2].중앙 > rust[0].중앙, `${rust[2].중앙} > ${rust[0].중앙}`);
  assert.deepEqual(rust[3], { 파일: silentWav, 모음없음: true });
});

test('voice-check: --no-pitch는 최고음높이만 null이고 나머지 · 문턱 --limit/--문턱 · 4개 넘는 파일 순서가 같다', NEED_BIN, () => {
  const full = JSON.parse(voiceRust(['--', ...VOICE_FILES]).stdout);
  const fast = JSON.parse(voiceRust(['--no-pitch', '--', ...VOICE_FILES]).stdout);
  assert.deepEqual(fast, full.map((m) => (m.모음없음 ? m : { ...m, 최고음높이: null })));
  const a = JSON.parse(voiceRust(['--문턱', '0.05', '--no-pitch', '--', tangleWav]).stdout)[0];
  const b = JSON.parse(voiceRust(['--limit', '0.05', '--no-pitch', tangleWav]).stdout)[0];
  assert.deepEqual(a, b);
  assert.ok(a.엉킨비율 >= fast[2].엉킨비율);
  const rel = path.relative(process.cwd(), voicedWav);
  const many = [voicedWav, rel, silentWav, tangleWav, voicedWav, highWav];
  const out = JSON.parse(voiceRust(['--no-pitch', '--', ...many]).stdout);
  assert.deepEqual(out.map((m) => m.파일), many, '6개(4스레드 초과)도 입력 순서 · 원문 그대로');
  assert.deepEqual({ ...out[1], 파일: voicedWav }, out[0], '상대 경로도 같은 값');
});

test('voice-check: 빈 목록 · 나쁜 문턱 · 없는 파일 · 손상 파일 · NaN 표본은 종료 2(호출부 폴백)', NEED_BIN, () => {
  const bad = path.join(dir, 'broken.wav');
  fs.writeFileSync(bad, crypto.randomBytes(4096));
  for (const args of [[], ['--no-pitch'], ['--문턱', '1.5', voicedWav], ['--limit', 'nan', voicedWav], ['--문턱'], ['--모름', voicedWav],
    ['--', path.join(dir, '없는.wav')], ['--', dir], ['--', bad], ['--', voicedWav, nanWav]]) {
    const r = voiceRust(args);
    assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stdout}`);
    assert.equal(r.stdout, '', '실패 때는 표준출력이 비어 있다');
    assert.match(r.stderr, /^확인 불가: /);
  }
  assert.match(voiceRust(['--', nanWav]).stderr, /비유한 오디오 표본/);
  assert.match(voiceRust(['--', path.join(dir, '없는.wav')]).stderr, /파일이 없다/);
});

test('목소리엉킴.py: NaN 표본 · ffmpeg 실패는 파이썬 경로에서도 RuntimeError로 막는다', NEED_NP, () => {
  const code = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
out = []
for f in sys.argv[2:]:
    for fn in (m.load, m.top_pitch):
        try:
            fn(f); out.append("ok")
        except RuntimeError as e:
            out.append(str(e)[:12])
print(json.dumps(out, ensure_ascii=False))`;
  const out = runPy(code, [VOICE_SCRIPT, nanWav, path.join(dir, '없는.wav'), voicedWav]);
  assert.match(out[0], /^비유한/); assert.match(out[1], /^비유한/);
  assert.match(out[2], /^ffmpeg 실패/); assert.match(out[3], /^ffmpeg 실패/);
  assert.deepEqual(out.slice(4), ['ok', 'ok']);
});

test('목소리엉킴.py CLI: Rust 우선 출력이 SYNK_VOICE_ENGINE=python · --python 출력과 글자 단위로 같다', NEED_BIN_NP, () => {
  for (const extra of [[], ['--문턱', '0.1']]) {
    const py = voiceCli([...extra, ...VOICE_FILES], { SYNK_VOICE_ENGINE: 'python' });
    const flag = voiceCli(['--python', ...extra, ...VOICE_FILES], { SYNK_MEDIA_GATE_BIN: BIN });
    const rs = voiceCli([...extra, ...VOICE_FILES], { SYNK_MEDIA_GATE_BIN: BIN });
    assert.equal(py.status, 0, py.stderr);
    assert.equal(rs.status, 0, rs.stderr);
    assert.ok(!rs.stderr.includes('[media-gate]'), rs.stderr);
    assert.equal(rs.stdout, py.stdout);
    assert.equal(flag.stdout, py.stdout);
    assert.equal(py.stdout.split(/\r?\n/).filter(Boolean).length, 4);
    assert.match(py.stdout, /\t모음 없음/);
    // GA10: --python · SYNK_VOICE_ENGINE=python이면 실행기를 한 번도 띄우지 않는다(띄우면 표지 파일을 쓰고 종료 99)
    for (const [args, vars] of [[['--python', ...extra, ...VOICE_FILES], {}], [[...extra, ...VOICE_FILES], { SYNK_VOICE_ENGINE: 'python' }]]) {
      const mark = path.join(dir, `marker-${crypto.randomUUID()}`);
      const r = voiceCli(args, { ...markerEnv(mark), ...vars });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, py.stdout);
      assert.ok(!r.stderr.includes('[media-gate]'), r.stderr);
      assert.equal(fs.existsSync(mark), false, `실행기를 띄웠다: ${args.join(' ')}`);
    }
  }
});

test('목소리엉킴.py CLI: 실행기 실패 · 형식 오류 · 중복 키 · 미설치면 파이썬으로 폴백하고 출력은 같다', NEED_NP, () => {
  const files = [voicedWav, silentWav];
  const want = voiceCli(files, { SYNK_VOICE_ENGINE: 'python' });
  assert.equal(want.status, 0, want.stderr);
  const good = { 파일: voicedWav, 프레임: 10, 엉킨비율: 0, 최악3: 0.1, 중앙: 0.1, 중앙기본음: 220, 최고음높이: null };
  const cases = [
    ['not json', 'JSONDecodeError'],
    ['{}', '파일 수 다름'],
    ['[]', '파일 수 다름'],
    [JSON.stringify([good]), '파일 수 다름'],
    [JSON.stringify([{ ...good, 엉킨비율: 100.5 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 프레임: 0 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 프레임: 3.5 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 모음없음: true }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([good, { 파일: silentWav, 모음없음: true, 프레임: 1 }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 파일: 'other.wav' }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 최고음높이: -3 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 중앙기본음: 0 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([good, { 파일: silentWav, 모음없음: true }]).replace('"프레임":10', '"프레임":10,"프레임":11'), '중복 키'],
    // GA3: 행 수치끼리 summarise() 산식으로 나올 수 없는 조합
    [JSON.stringify([{ ...good, 프레임: 1, 엉킨비율: 12.25, 중앙: 0.8, 최악3: 0.8 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 프레임: 1, 엉킨비율: 0, 중앙: 0.8, 최악3: 0.8 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 프레임: 7, 엉킨비율: 12.25, 중앙: 0.2, 최악3: 0.5 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    [JSON.stringify([{ ...good, 프레임: 5, 엉킨비율: 20, 중앙: 0.5, 최악3: 0.2 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    // Fable 지적: 1/8 = 12.5%에서 1e-11 어긋난 엉킨비율은 PCT_EPS(3e-14) 밖이라 거절
    [JSON.stringify([{ ...good, 프레임: 8, 엉킨비율: 12.50000000001, 중앙: 0.1, 최악3: 0.2 }, { 파일: silentWav, 모음없음: true }]), '행 형식 오류'],
    // GA8: float으로 못 바꾸는 거대 정수도 크래시 없이 형식 오류
    [JSON.stringify([good, { 파일: silentWav, 모음없음: true }]).replace('"엉킨비율":0', `"엉킨비율":1${'0'.repeat(400)}`), '행 형식 오류'],
    // 거대 정수 프레임도 산식(pct * n)에서 OverflowError 없이 형식 오류로 폴백
    [JSON.stringify([good, { 파일: silentWav, 모음없음: true }]).replace(/"프레임":\d+/, `"프레임":1${'0'.repeat(400)}`), '행 형식 오류'],
  ];
  for (const [out, why] of cases) {
    const r = voiceCli(files, stubEnv({ SYNK_STUB_OUT: out }));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, want.stdout, `${why}: 파이썬과 같은 출력`);
    assert.match(r.stderr, /\[media-gate\] 목소리엉킴 폴백: /, why);
    assert.ok(r.stderr.includes(why), `${why} ← ${r.stderr}`);
    assert.equal(r.stderr.trim().split(/\r?\n/).length, 1, '폴백 사유는 한 줄');
  }
  // 바른 스텁 행은 그대로 쓴다(Rust 경로가 실제로 켜져 있음)
  const ok = voiceCli(files, stubEnv({ SYNK_STUB_OUT: JSON.stringify([good, { 파일: silentWav, 모음없음: true }]) }));
  assert.equal(ok.stderr, '');
  assert.match(ok.stdout, /프레임 10 · 최고 음높이 - · 중앙 기본음 220Hz/);
  // 미설치는 말없이 파이썬
  const miss = voiceCli(files, { SYNK_MEDIA_GATE_BIN: MISSING_BIN });
  assert.equal(miss.stdout, want.stdout);
  assert.equal(miss.stderr, '');
});

test('목소리엉킴.py CLI: Rust가 거절하는 문턱(1.5)이면 폴백 한 줄 뒤 파이썬과 같은 출력', NEED_BIN_NP, () => {
  const want = voiceCli(['--문턱', '1.5', voicedWav], { SYNK_VOICE_ENGINE: 'python' });
  const r = voiceCli(['--문턱', '1.5', voicedWav], { SYNK_MEDIA_GATE_BIN: BIN });
  assert.equal(r.stdout, want.stdout);
  assert.match(r.stderr, /^\[media-gate\] 목소리엉킴 폴백: 종료 2/);
});

test('올리기전검사 measureTangle: --no-pitch Rust 경로와 SYNK_VOICE_ENGINE=python 경로의 measured가 완전히 같다', NEED_BIN_NP, () => {
  const env = { ...process.env, SYNK_MEDIA_GATE_BIN: BIN };
  const rust = 검사.measureTangleRust(VOICE_FILES, env);
  assert.ok(rust && rust.measured, 'Rust 경로가 쓰였다');
  const viaRust = 검사.measureTangle(VOICE_FILES, env);
  const viaPy = 검사.measureTangle(VOICE_FILES, { ...env, SYNK_VOICE_ENGINE: 'python' });
  assert.deepEqual(viaRust, rust);
  assert.deepEqual(viaRust, viaPy);
  assert.equal(Object.keys(viaRust.measured).length, 3, '무음 줄은 measured에서 빠진다');
  assert.deepEqual(viaRust.measured[path.resolve(voicedWav)], { pct: 0, frames: viaRust.measured[path.resolve(voicedWav)].frames, f0: 219 });
  assert.equal(검사.measureTangleRust(VOICE_FILES, { ...env, SYNK_VOICE_ENGINE: 'python' }), null);
});

test('올리기전검사 measureTangle: 비정상 JSON · 미설치면 파이썬(--python)으로 안전 폴백하고 바른 스텁은 parseTangle과 같은 반올림', NEED_NP, () => {
  const files = [voicedWav, silentWav];
  const want = 검사.measureTangle(files, { ...process.env, SYNK_VOICE_ENGINE: 'python' });
  assert.ok(want.measured && Object.keys(want.measured).length === 1, JSON.stringify(want));
  // 49 / 400 = 12.25% 정확히 — 엉킨비율 · 중앙 · 최악3이 서로 맞물리는 값
  const good = { 파일: voicedWav, 프레임: 400, 엉킨비율: 12.25, 최악3: 0.5, 중앙: 0.2, 중앙기본음: 126.5, 최고음높이: null };
  const none = { 파일: silentWav, 모음없음: true };
  const bads = [
    'not json', 'null', '{}', '[]', JSON.stringify([good]), JSON.stringify([good, none, none]),
    JSON.stringify([{ ...good, 엉킨비율: 100.1 }, none]), JSON.stringify([{ ...good, 엉킨비율: -1 }, none]),
    JSON.stringify([{ ...good, 엉킨비율: '12' }, none]), JSON.stringify([{ ...good, 엉킨비율: null }, none]),
    JSON.stringify([{ ...good, 프레임: 0 }, none]), JSON.stringify([{ ...good, 프레임: 1.5 }, none]),
    JSON.stringify([{ ...good, 모음없음: true }, none]), JSON.stringify([good, { ...none, 프레임: 3 }]), JSON.stringify([good, { ...none, 모음없음: false }]),
    JSON.stringify([{ ...good, 파일: path.resolve(voicedWav) + 'x' }, none]), JSON.stringify([none, good]),
    JSON.stringify([{ ...good, 중앙기본음: 0 }, none]), JSON.stringify([{ ...good, 중앙: 1.2 }, none]), JSON.stringify([{ ...good, 최고음높이: 0 }, none]),
    JSON.stringify([{ ...good, 덤: 1 }, none]), JSON.stringify([(({ 최악3, ...rest }) => rest)(good), none]),
    JSON.stringify([good, none]).replace('"프레임":400', '"프레임":400,"프레임":9'),
    // GA3: 행 수치끼리 모순
    JSON.stringify([{ ...good, 프레임: 1, 엉킨비율: 12.25, 중앙: 0.8, 최악3: 0.8 }, none]),
    JSON.stringify([{ ...good, 프레임: 1, 엉킨비율: 0, 중앙: 0.8, 최악3: 0.8 }, none]),
    JSON.stringify([{ ...good, 프레임: 7 }, none]),
    JSON.stringify([{ ...good, 프레임: 5, 엉킨비율: 20, 중앙: 0.5, 최악3: 0.2 }, none]),
    // Fable 지적: 1/8 = 12.5%에서 1e-11 어긋난 엉킨비율은 PCT_EPS(3e-14) 밖이라 거절
    JSON.stringify([{ ...good, 프레임: 8, 엉킨비율: 12.50000000001, 중앙: 0.1, 최악3: 0.2 }, none]),
  ];
  for (const out of bads) {
    const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: out }) };
    assert.equal(검사.measureTangleRust(files, env), null, out);
    assert.deepEqual(검사.measureTangle(files, env), want, out);
  }
  const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify([good, none]) }) };
  // 파이썬 f'{12.25:5.1f}' = 12.2 · f'{126.5:.0f}' = 126(딱 반은 짝수 쪽) — toFixed · Math.round라면 12.3 · 127
  assert.deepEqual(검사.measureTangle(files, env), { measured: { [path.resolve(voicedWav)]: { pct: 12.2, frames: 400, f0: 126 } } });
  assert.deepEqual(검사.parseTangle(`${voicedWav}\t엉킨 프레임  12.2% · 최악 3프레임 0.50 · 중앙 0.20 · 프레임 400 · 최고 음높이 - · 중앙 기본음 126Hz`), 검사.measureTangle(files, env).measured);
  assert.deepEqual(검사.measureTangle(files, { ...process.env, SYNK_MEDIA_GATE_BIN: MISSING_BIN }), want, '미설치');
  assert.equal(검사.measureTangleRust(files, { ...process.env, SYNK_MEDIA_GATE_BIN: MISSING_BIN }), null);
  // 폴백 사유는 stderr 한 줄(실행기가 있을 때만)
  // 검사 프로세스 자신은 스텁 없이 띄우고, 스텁 옵션은 measureTangleRust에 넘기는 env에만 싣는다.
  const probe = `const m = require(${JSON.stringify(path.join(TOOLS, '올리기전검사.js'))}); m.measureTangleRust(${JSON.stringify(files)}, { ...process.env, NODE_OPTIONS: process.env.STUB_NODE_OPTIONS });`;
  const stub = stubEnv({ SYNK_STUB_OUT: '[]' });
  const r = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...stub, NODE_OPTIONS: '', STUB_NODE_OPTIONS: stub.NODE_OPTIONS } });
  assert.match(r.stderr, /\[media-gate\] 올리기전검사 목소리엉킴 폴백: /);
  const silent = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_MEDIA_GATE_BIN: MISSING_BIN } });
  assert.equal(silent.stderr, '', '미설치는 말없이');
});

// ── Wave 5 핵심 교차 검수 r1(GA1~GA10 · A1~A2) 회귀 ──
// 0표본 WAV(44바이트)와 헤더는 1초인데 4096바이트에서 끊긴 WAV
const emptyWav = floatWav(path.join(dir, 'empty0.wav'), []);
const cutWav = path.join(dir, 'cut4096.wav');
fs.writeFileSync(cutWav, fs.readFileSync(floatWav(path.join(dir, 'cut_src.wav'), Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 220 * i / 16000)))).subarray(0, 4096));
// voiceFindings가 읽는 16비트 판: 엉킨 소리(18% · 250Hz)와 4096바이트에서 끊긴 유성 소리
const tangle16 = path.join(dir, 'tangle16.wav');
ff(['-i', tangleWav, '-c:a', 'pcm_s16le', tangle16]);
const voiced16 = path.join(dir, 'voiced16.wav');
ff(['-i', voicedWav, '-c:a', 'pcm_s16le', voiced16]);
const cut16 = path.join(dir, 'cut16_4096.wav');
fs.writeFileSync(cut16, fs.readFileSync(voiced16).subarray(0, 4096));

const PY_LOAD_ERR = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
out = []
for f in sys.argv[2:]:
    try:
        a = m.analyse(m.load(f)); out.append("모음없음" if not a else "유성")
    except RuntimeError as e:
        out.append("오류:" + str(e))
print(json.dumps(out, ensure_ascii=False))`;

test('GA1: 0표본 WAV · 4096바이트 경계에서 잘린 WAV는 Rust(종료 2) · 파이썬(RuntimeError) 모두 거절하고, 진짜 무음은 모음 없음', NEED_BIN_NP, () => {
  assert.equal(fs.statSync(emptyWav).size, 44);
  assert.equal(fs.statSync(cutWav).size, 4096);
  for (const [f, why] of [[emptyWav, /빈 오디오/], [cutWav, /잘린 오디오/], [cut16, /잘린 오디오/]]) {
    const r = voiceRust(['--no-pitch', '--', f]);
    assert.equal(r.status, 2, `${f}: ${r.stdout}`);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, why);
  }
  const ok = JSON.parse(voiceRust(['--no-pitch', '--', silentWav]).stdout);
  assert.deepEqual(ok, [{ 파일: silentWav, 모음없음: true }]);
  const py = runPy(PY_LOAD_ERR, [VOICE_SCRIPT, emptyWav, cutWav, cut16, silentWav, voicedWav]);
  assert.match(py[0], /^오류:.*빈 오디오/);
  assert.match(py[1], /^오류:.*잘린 오디오/);
  assert.match(py[2], /^오류:.*잘린 오디오/);
  assert.deepEqual(py.slice(3), ['모음없음', '유성']);
  // CLI 텍스트도 무음은 그대로 「모음 없음」
  const cli = voiceCli(['--python', silentWav]);
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /\t모음 없음/);
});

test('GA1: 0표본 · 빈 data 청크는 FFmpeg를 거치는 경로(비WAV 확장자 없이)에서도 빈 오디오로 막는다', NEED_NP, () => {
  // 헤더 검사를 건너뛰는 비RIFF 입력: FFmpeg가 표본 0개로 0 종료해도 _decode()가 막는다
  const code = `import importlib.util, json, subprocess, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.check_wav_header = lambda p: None
class R: returncode = 0; stdout = b''; stderr = b''
m.subprocess.run = lambda *a, **k: R()
try:
    m.load(sys.argv[2]); print(json.dumps("ok"))
except RuntimeError as e:
    print(json.dumps(str(e), ensure_ascii=False))`;
  assert.match(runPy(code, [VOICE_SCRIPT, voicedWav]), /빈 오디오/);
});

test('GA2 · A2: 한 줄이 잘려 묶음 측정이 실패해도 measureTangle은 잰 줄을 살리고, voiceFindings는 voice-tangle(고칠 것)과 voice-tangle-unknown(확인할 것)을 함께 낸다', NEED_BIN_NP, async () => {
  const env = { ...process.env, SYNK_MEDIA_GATE_BIN: BIN };
  delete env.SYNK_VOICE_ENGINE;
  for (const e of [env, { ...env, SYNK_VOICE_ENGINE: 'python' }, { ...env, SYNK_MEDIA_GATE_BIN: MISSING_BIN }]) {
    const r = 검사.measureTangle([tangle16, cut16], e);
    assert.ok(r.measured && r.measured[path.resolve(tangle16)], JSON.stringify(r));
    assert.equal(r.measured[path.resolve(cut16)], undefined);
    assert.ok(r.measured[path.resolve(tangle16)].pct > 15, JSON.stringify(r));
    assert.match(r.error, /cut16_4096\.wav: /);
    assert.ok(r.error.length <= 160);
  }
  // 모두 실패하면 error만
  const all = 검사.measureTangle([cut16, emptyWav], env);
  assert.equal(all.measured, undefined);
  assert.match(all.error, /cut16_4096\.wav: .* · empty0\.wav: /);
  // 한 파일만이면 줄마다 다시 재지 않고 error
  assert.deepEqual(Object.keys(검사.measureTangle([cut16], env)), ['error']);

  const bundleDir = fs.mkdtempSync(path.join(dir, 'bundle-'));
  const files = [{ id: '엉킴', wav: tangle16, declared: '하나' }, { id: '잘림', wav: cut16, declared: '하나' }];
  const { findings } = await withEnvAsync({ SYNK_MEDIA_GATE_BIN: BIN, SYNK_VOICE_ENGINE: undefined }, () => 검사.voiceFindings({ dir: bundleDir, name: 'LAB_시험_20261210', prep: {} }, [], { files }));
  const codes = findings.map((f) => `${f.code}:${f.level}`);
  const tangled = findings.find((f) => f.code === 'voice-tangle');
  const unknown = findings.find((f) => f.code === 'voice-tangle-unknown');
  assert.ok(tangled, codes.join(', '));
  assert.ok(unknown, codes.join(', '));
  assert.equal(tangled.level, '고칠 것');
  assert.equal(unknown.level, '확인할 것');
  assert.match(tangled.message, /하나 줄 1개/);
  assert.match(unknown.message, /cut16_4096\.wav/);
});

test('A2: 빈 목록은 실행기 · 파이썬을 띄우지 않고 경고 없이 { measured: {} }', () => {
  const mark = path.join(dir, `marker-${crypto.randomUUID()}`);
  const env = { ...process.env, ...markerEnv(mark), SYNK_PYTHON: path.join(dir, '없는-python.exe') };
  assert.deepEqual(검사.measureTangle([], env), { measured: {} });
  assert.deepEqual(검사.measureTangleRust([], env), { measured: {} });
  assert.deepEqual(검사.measureTanglePython([], env), { measured: {} });
  assert.equal(검사.measureTangleRust([], { ...env, SYNK_VOICE_ENGINE: 'python' }), null);
  assert.equal(fs.existsSync(mark), false);
  const probe = `const m = require(${JSON.stringify(path.join(TOOLS, '올리기전검사.js'))}); process.stdout.write(JSON.stringify([m.measureTangle([]), m.measureTangleRust([])]));`;
  const r = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_MEDIA_GATE_BIN: BIN } });
  assert.equal(r.stdout, '[{"measured":{}},{"measured":{}}]');
  assert.equal(r.stderr, '', '경고 없음');
});

test('GA10: SYNK_VOICE_ENGINE=python이면 measureTangle이 실행기를 한 번도 띄우지 않고 파이썬 결과와 같다, 꺼 두지 않으면 띄운다', NEED_NP, () => {
  const files = [voicedWav, silentWav];
  const want = 검사.measureTangle(files, { ...process.env, SYNK_VOICE_ENGINE: 'python', SYNK_MEDIA_GATE_BIN: MISSING_BIN });
  const mark = path.join(dir, `marker-${crypto.randomUUID()}`);
  const env = { ...process.env, ...markerEnv(mark), SYNK_VOICE_ENGINE: 'python' };
  assert.deepEqual(검사.measureTangle(files, env), want);
  assert.equal(검사.measureTangleRust(files, env), null);
  assert.equal(fs.existsSync(mark), false, '실행기를 띄우지 않았다');
  // 대조: 엔진을 정하지 않으면 같은 스텁을 띄운다(표지가 생기고 종료 99 → 파이썬 폴백)
  const on = { ...env };
  delete on.SYNK_VOICE_ENGINE;
  const probe = `const m = require(${JSON.stringify(path.join(TOOLS, '올리기전검사.js'))}); process.stdout.write(JSON.stringify(m.measureTangle(${JSON.stringify(files)}, { ...process.env, NODE_OPTIONS: process.env.STUB_NODE_OPTIONS })));`;
  const r = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', windowsHide: true, env: { ...on, NODE_OPTIONS: '', STUB_NODE_OPTIONS: on.NODE_OPTIONS } });
  assert.deepEqual(JSON.parse(r.stdout), want);
  assert.match(r.stderr, /\[media-gate\] 올리기전검사 목소리엉킴 폴백: 종료 99/);
  assert.equal(fs.existsSync(mark), true, '대조: 엔진을 안 정하면 실행기를 띄운다');
});

test('GA4: parseTangle은 마지막 탭에서 갈라 탭이 든 경로를 지키고, --python --no-pitch --json은 voice-check --no-pitch와 같은 JSON', NEED_BIN_NP, () => {
  const line = 'C:/e/vo/대사\t1.wav\t엉킨 프레임  30.0% · 최악 3프레임 0.50 · 중앙 0.20 · 프레임 20 · 최고 음높이 - · 중앙 기본음 220Hz';
  assert.deepEqual(검사.parseTangle(line), { [path.resolve('C:/e/vo/대사\t1.wav')]: { pct: 30, frames: 20, f0: 220 } });
  assert.deepEqual(검사.parseTangle('\t엉킨 프레임  30.0% · 프레임 20 · 중앙 기본음 220Hz\n탭 없음'), {});
  const rs = voiceRust(['--no-pitch', '--', ...VOICE_FILES]);
  const py = voiceCli(['--python', '--no-pitch', '--json', '--', ...VOICE_FILES]);
  assert.equal(py.status, 0, py.stderr);
  assert.equal(py.stdout.trim().split(/\r?\n/).length, 1, 'JSON 한 줄');
  closeDeep(JSON.parse(py.stdout), JSON.parse(rs.stdout), 1e-9);
  // Rust 경로의 --json도 voice-check 원문과 같은 값
  const viaRust = voiceCli(['--no-pitch', '--json', '--', ...VOICE_FILES], { SYNK_MEDIA_GATE_BIN: BIN });
  assert.deepEqual(JSON.parse(viaRust.stdout), JSON.parse(rs.stdout));
  // --no-pitch 텍스트는 최고 음높이가 「-」
  const txt = voiceCli(['--python', '--no-pitch', voicedWav, highWav]);
  assert.match(txt.stdout, /최고 음높이 - · 중앙 기본음/);
  assert.doesNotMatch(txt.stdout, /최고 음높이 \d/);
  // -- 뒤의 「--no-pitch」는 파일 이름
  const sep = voiceCli(['--python', '--json', '--', '--no-pitch']);
  assert.notEqual(sep.status, 0);
  assert.match(sep.stderr, /ffmpeg 실패/);
  // measureTanglePython은 Rust measured와 같다
  assert.deepEqual(검사.measureTanglePython(VOICE_FILES), 검사.measureTangleRust(VOICE_FILES, { ...process.env, SYNK_MEDIA_GATE_BIN: BIN }));
  // POSIX에서는 탭 · 줄바꿈이 든 파일 이름도 두 경로가 같은 자리로 읽는다(Windows는 그런 이름을 못 만든다)
  if (process.platform !== 'win32') {
    const odd = path.join(dir, '대사\t줄\n바꿈.wav');
    fs.copyFileSync(voicedWav, odd);
    const a = 검사.measureTanglePython([odd]);
    const b = 검사.measureTangleRust([odd], { ...process.env, SYNK_MEDIA_GATE_BIN: BIN });
    assert.deepEqual(a, b);
    assert.ok(a.measured[path.resolve(odd)]);
  }
});

test('GA7: 상대 경로 XDG_DATA_HOME은 무시하고 ~/.local/share로(바탕소리관문 · 목소리엉킴.py)', NEED_NP, () => {
  const 원래 = Object.getOwnPropertyDescriptor(process, 'platform');
  const 홈 = os.homedir();
  try {
    Object.defineProperty(process, 'platform', { ...원래, value: 'linux' });
    assert.equal(바탕.mediaGateBin({ XDG_DATA_HOME: 'data' }), path.join(홈, '.local', 'share', 'synk', 'media-gate-rs', 'synk-media-gate'));
    assert.equal(바탕.mediaGateBin({}), path.join(홈, '.local', 'share', 'synk', 'media-gate-rs', 'synk-media-gate'));
    const abs = path.join(dir, 'xdg');
    assert.equal(바탕.mediaGateBin({ XDG_DATA_HOME: abs }), path.join(abs, 'synk', 'media-gate-rs', 'synk-media-gate'));
  } finally {
    Object.defineProperty(process, 'platform', 원래);
  }
  const code = `import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.os.name = 'posix'
os.environ.pop('SYNK_MEDIA_GATE_BIN', None)
out = []
for v in ('data', sys.argv[2]):
    os.environ['XDG_DATA_HOME'] = v
    out.append(m.media_gate_bin())
print(json.dumps(out, ensure_ascii=False))`;
  const abs = path.join(dir, 'xdg');
  const [rel, ok] = runPy(code, [VOICE_SCRIPT, abs]);
  assert.equal(path.normalize(rel), path.join(홈, '.local', 'share', 'synk', 'media-gate-rs', 'synk-media-gate'));
  assert.equal(path.normalize(ok), path.join(abs, 'synk', 'media-gate-rs', 'synk-media-gate'));
});

test('GA9: _decode()는 FFmpeg에 시간 한도(기본 120초 · SYNK_MEDIA_GATE_TIMEOUT_SEC)를 주고 시간 초과는 RuntimeError', NEED_NP, () => {
  const code = `import importlib.util, json, os, subprocess, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
seen = []
def fake(cmd, **k):
    seen.append([k.get('timeout'), '-err_detect' in cmd and '-xerror' in cmd and cmd.index('-xerror') < cmd.index('-i')])
    raise subprocess.TimeoutExpired(cmd, k.get('timeout'))
m.subprocess.run = fake
out = []
for v in (None, '7.5', 'abc', '-1', 'inf'):
    if v is None:
        os.environ.pop('SYNK_MEDIA_GATE_TIMEOUT_SEC', None)
    else:
        os.environ['SYNK_MEDIA_GATE_TIMEOUT_SEC'] = v
    try:
        m.load(sys.argv[2]); out.append('ok')
    except RuntimeError as e:
        out.append(str(e))
print(json.dumps([out, seen], ensure_ascii=False))`;
  const [out, seen] = runPy(code, [VOICE_SCRIPT, voicedWav]);
  assert.deepEqual(out, ['ffmpeg 시간 초과(120초)', 'ffmpeg 시간 초과(7.5초)', 'ffmpeg 시간 초과(120초)', 'ffmpeg 시간 초과(120초)', 'ffmpeg 시간 초과(120초)']);
  assert.deepEqual(seen, [[120, true], [7.5, true], [120, true], [120, true], [120, true]]);
});

test('올리기전검사 pyFixed: 파이썬 형식 반올림(딱 반은 짝수 쪽)과 같다', () => {
  const cases = [[12.25, 1, 12.2], [12.35, 1, 12.3], [0.75, 1, 0.8], [0.05, 1, 0.1], [0.25, 1, 0.2], [100, 1, 100], [0, 1, 0], [33.333, 1, 33.3], [126.5, 0, 126], [127.5, 0, 128], [219.17808219178082, 0, 219], [0.5, 0, 0], [1.5, 0, 2]];
  for (const [x, d, want] of cases) assert.equal(검사.pyFixed(x, d), want, `${x} ${d}`);
});

// ── Wave 5 핵심 교차 검수 r2(GA1~GA12) 회귀 ──
// 수치 행 바탕: n=400, 49/400 = 12.25%, 중앙 0.2 · 최악3 0.5 · 기본음 126.5Hz는 summarise()로 나올 수 있는 값이다
const r2Good = { 프레임: 400, 엉킨비율: 12.25, 최악3: 0.5, 중앙: 0.2, 중앙기본음: 126.5, 최고음높이: null };
const r2Bad = [
  ['GA3 n=4 over=0', { 프레임: 4, 엉킨비율: 0, 중앙: 0.05, 최악3: 0.30, 중앙기본음: 200 }],
  ['GA3 n=5 over=0', { 프레임: 5, 엉킨비율: 0, 중앙: 0.05, 최악3: 0.30, 중앙기본음: 200 }],
  ['GA3 n=6 over=0', { 프레임: 6, 엉킨비율: 0, 중앙: 0.05, 최악3: 0.30, 중앙기본음: 200 }],
  ['GA3 n=2 over=1', { 프레임: 2, 엉킨비율: 50, 중앙: 0.1, 최악3: 0.1, 중앙기본음: 200 }],
  ['GA4 기본음 1Hz', { 중앙기본음: 1 }],
  ['GA4 기본음 700Hz', { 중앙기본음: 700 }],
];
// pitch=false(--no-pitch)에서 최고음높이 700은 거절, pitch=true에서는 받는다
const PY_ROWS = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
rows = json.loads(sys.argv[2])
print(json.dumps([[m.형식맞음(r, r["파일"], 0.35, False), m.형식맞음(r, r["파일"], 0.35, True)] for r in rows]))`;

test('GA3 · GA4 · GA8 r2: 모순 수치 · 불가능한 기본음 · --no-pitch의 최고음높이는 JS(measureTangleRust)와 파이썬(형식맞음) 모두 거절한다', () => {
  const none = { 파일: silentWav, 모음없음: true };
  const rows = r2Bad.map(([, d]) => ({ 파일: voicedWav, ...r2Good, ...d }));
  const goodRow = { 파일: voicedWav, ...r2Good };
  const pitchRow = { ...goodRow, 최고음높이: 700 };
  // 기본음 범위 끝(16000/176 · 16000/26)은 받는다
  const edges = [{ ...goodRow, 중앙기본음: 16000 / 176 }, { ...goodRow, 중앙기본음: 16000 / 26 }];
  const py = runPy(PY_ROWS, [VOICE_SCRIPT, JSON.stringify([...rows, goodRow, pitchRow, ...edges])]);
  rows.forEach((_, i) => assert.deepEqual(py[i], [false, false], r2Bad[i][0]));
  assert.deepEqual(py[rows.length], [true, true], '바른 행');
  assert.deepEqual(py[rows.length + 1], [false, true], 'GA8: --no-pitch에서만 최고음높이 700 거절');
  assert.deepEqual(py.slice(rows.length + 2), [[true, true], [true, true]], '기본음 범위 끝');
  const files = [voicedWav, silentWav];
  for (const [i, row] of [...rows, pitchRow].entries()) {
    const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify([row, none]) }) };
    assert.equal(검사.measureTangleRust(files, env, { quiet: true }), null, r2Bad[i]?.[0] || 'GA8 최고음높이 700');
  }
  for (const row of [goodRow, ...edges]) {
    const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify([row, none]) }) };
    assert.ok(검사.measureTangleRust(files, env, { quiet: true })?.measured, JSON.stringify(row));
  }
});

test('GA3 · GA4 · GA8 r2: 목소리엉킴.py CLI는 모순 행 · --no-pitch 최고음높이 행을 받으면 파이썬으로 폴백한다', NEED_NP, () => {
  const none = { 파일: silentWav, 모음없음: true };
  const files = [voicedWav, silentWav];
  const want = voiceCli(['--no-pitch', '--json', '--', ...files], { SYNK_VOICE_ENGINE: 'python' });
  assert.equal(want.status, 0, want.stderr);
  const rows = [...r2Bad.map(([, d]) => ({ 파일: voicedWav, ...r2Good, ...d })), { 파일: voicedWav, ...r2Good, 최고음높이: 700 }];
  for (const row of rows) {
    const r = voiceCli(['--no-pitch', '--json', '--', ...files], stubEnv({ SYNK_STUB_OUT: JSON.stringify([row, none]) }));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, want.stdout, JSON.stringify(row));
    assert.match(r.stderr, /목소리엉킴 폴백: 행 형식 오류/);
  }
});

test('GA1 r2: 같은 이름 다른 폴더 줄 하나만 못 읽어도 다른 폴더의 엉킨 줄은 voice-tangle(고칠 것)로 판정한다', NEED_BIN, async () => {
  const bundleDir = fs.mkdtempSync(path.join(dir, 'bundle-same-'));
  const A = path.join(bundleDir, 'A'), B = path.join(bundleDir, 'B');
  fs.mkdirSync(A); fs.mkdirSync(B);
  fs.copyFileSync(tangle16, path.join(A, 'a1.wav'));
  fs.copyFileSync(path.join(dir, 'cut_src.wav'), path.join(B, 'a1.wav')); // 32비트 float — readWavMono16이 못 읽는다
  const files = [{ id: 'a1', wav: path.join(A, 'a1.wav'), declared: '하나' }, { id: 'a1', wav: path.join(B, 'a1.wav'), declared: '하나' }];
  const { findings } = await withEnvAsync({ SYNK_MEDIA_GATE_BIN: BIN, SYNK_VOICE_ENGINE: undefined }, () => 검사.voiceFindings({ dir: bundleDir, name: 'LAB_시험_20261210', prep: {} }, [], { files }));
  const codes = findings.map((f) => `${f.code}:${f.level}`);
  const tangled = findings.find((f) => f.code === 'voice-tangle');
  const unread = findings.find((f) => f.code === 'voice-unread');
  assert.ok(tangled, codes.join(', '));
  assert.ok(unread, codes.join(', '));
  assert.equal(tangled.level, '고칠 것');
  assert.equal(unread.level, '확인할 것');
  assert.match(tangled.message, /하나 줄 1개/);
});

test('GA2 r2: Rust는 있고 Python이 없어도(ENOENT) 묶음이 실패하면 줄마다 Rust로 재어 잰 줄을 살리고 error도 낸다', NEED_BIN, () => {
  const env = { ...process.env, SYNK_MEDIA_GATE_BIN: BIN, SYNK_PYTHON: path.join(dir, 'no-such-python') };
  delete env.SYNK_VOICE_ENGINE;
  const r = 검사.measureTangle([tangle16, cut16], env);
  assert.ok(r.measured && r.measured[path.resolve(tangle16)], JSON.stringify(r));
  assert.ok(r.measured[path.resolve(tangle16)].pct > 15, JSON.stringify(r));
  assert.equal(r.measured[path.resolve(cut16)], undefined);
  assert.match(r.error, /cut16_4096\.wav: /);
  // Rust도 없으면 Python 실행 실패 error만
  const none = 검사.measureTangle([tangle16, cut16], { ...env, SYNK_MEDIA_GATE_BIN: MISSING_BIN });
  assert.deepEqual(Object.keys(none), ['error']);
});

test('GA6 · GA7 r2: _decode는 ffmpeg -i에 절대 경로를 넘기고, check_wav_header는 일반 파일이 아니면 open() 전에 거절한다', () => {
  const code = `import builtins, importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
seen = []
class R: returncode = 1; stdout = b''; stderr = b'x'
def fake(cmd, **k):
    seen.append(cmd[cmd.index('-i') + 1]); return R()
m.subprocess.run = fake
os.chdir(sys.argv[2])
# r4: realpath(strict=True)는 없는 파일을 거절하니 실제 파일을 둔다(Windows에서 「:」는 대체 데이터 스트림이라 이름만 바꾼다)
name = 'file:take.wav' if os.name != 'nt' else 'ga6-take.wav'
open(name, 'wb').close()
try:
    m._decode(name, 16000)
except RuntimeError:
    pass
opened = []
real_open = builtins.open
builtins.open = lambda *a, **k: (opened.append(a[0]), real_open(*a, **k))[1]
try:
    m.check_wav_header(sys.argv[2]); err = None
except RuntimeError as e:
    err = str(e)
builtins.open = real_open
print(json.dumps([seen, os.path.realpath(name) if os.name != 'nt' else None, err, opened], ensure_ascii=False))`;
  const [seen, want, err, opened] = runPy(code, [VOICE_SCRIPT, dir]);
  assert.equal(seen.length, 1);
  assert.ok(path.isAbsolute(seen[0]), seen[0]);
  if (want) assert.equal(seen[0], want);
  assert.equal(err, '일반 파일이 아니다');
  assert.deepEqual(opened, [], 'open()을 부르지 않았다');
});

test('GA9 r2: 텍스트 CLI 파이썬 경로는 뒤 파일이 실패해도 앞 파일 줄을 먼저 찍는다', NEED_NP, () => {
  const missing = path.join(dir, '없는-r2.wav');
  const r = voiceCli(['--python', voicedWav, missing]);
  assert.notEqual(r.status, 0);
  const first = r.stdout.split(/\r?\n/)[0];
  assert.ok(first.startsWith(`${voicedWav}\t엉킨 프레임`), r.stdout);
});

test('GA10 r2: numpy를 막아도 Rust 실행기가 있으면 목소리엉킴.py가 종료 0으로 같은 출력을 낸다', NEED_BIN, () => {
  const wrap = `import runpy, sys
sys.modules['numpy'] = None
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name='__main__')`;
  const env = { ...process.env, SYNK_MEDIA_GATE_BIN: BIN };
  delete env.SYNK_VOICE_ENGINE;
  for (const extra of [[], ['--no-pitch', '--json']]) {
    const blocked = spawnSync(PY, ['-X', 'utf8', '-c', wrap, VOICE_SCRIPT, ...extra, '--', ...VOICE_FILES], { encoding: 'utf8', windowsHide: true, timeout: 300000, env });
    const normal = voiceCli([...extra, '--', ...VOICE_FILES], { SYNK_MEDIA_GATE_BIN: BIN });
    assert.equal(blocked.status, 0, blocked.stderr);
    assert.equal(blocked.stderr, '');
    assert.equal(blocked.stdout, normal.stdout);
    assert.ok(blocked.stdout.trim(), '출력이 있다');
  }
});

test('GA11 r2: --json에 파일이 없으면 종료 2 · stderr 오류 · 빈 stdout, 글자 모드는 도움말 종료 0', () => {
  const r = voiceCli(['--json']);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /오류: 검사할 파일이 없다/);
  assert.equal(r.stdout, '');
  const h = voiceCli([]);
  assert.equal(h.status, 0, h.stderr);
  assert.match(h.stdout, /목소리 엉킴 재기/);
});

// ── Wave 5 r3 재검수(GA1 · GA2 · GA4 · GA5) 회귀 ──
const r3Rows = [
  // GA2: 계산된 최댓값 3*0.1500000001 - 2*0.05 = 0.3500000003이 문턱 0.35를 넘는다(1e-9 허용 오차면 통과하던 모순)
  ['GA2 최악3 0.1500000001', { 프레임: 4, 엉킨비율: 0, 중앙: 0.05, 최악3: 0.1500000001, 중앙기본음: 200, 최고음높이: null }],
  // GA4: 홀수 프레임의 중앙기본음은 16000 / k 격자값이어야 한다(164Hz는 격자 밖)
  ['GA4 홀수 프레임 164Hz', { 프레임: 21, 엉킨비율: 100, 중앙: 0.5, 최악3: 0.5, 중앙기본음: 164, 최고음높이: null }],
];
const PY_ROWS_R3 = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
rows = json.loads(sys.argv[2])
print(json.dumps([[m.형식맞음(r, r["파일"], 0.35, False), m.형식맞음(r, r["파일"], 0.35, True)] for r in rows]))`;

test('GA2 · GA4 · GA5 r3: 문턱을 넘는 모순 행 · 격자 밖 중앙기본음 · 범위 밖 최고음높이는 JS와 파이썬 모두 거절하고, 격자 위 값은 받는다', () => {
  const rows = r3Rows.map(([, d]) => ({ 파일: voicedWav, ...d }));
  // 격자 위 값: 홀수 21프레임 200Hz(k=80) · 짝수 400프레임 126.5Hz((125, 128)) · 짝수 10프레임 220Hz((48, 150))
  const okRows = [
    { 파일: voicedWav, 프레임: 21, 엉킨비율: 100, 중앙: 0.5, 최악3: 0.5, 중앙기본음: 200, 최고음높이: null },
    { 파일: voicedWav, ...r2Good },
    { 파일: voicedWav, 프레임: 10, 엉킨비율: 0, 최악3: 0.1, 중앙: 0.1, 중앙기본음: 220, 최고음높이: null },
    // GA2 경계: 정확히 문턱(0.35)에 닿는 최댓값은 받는다
    { 파일: voicedWav, 프레임: 4, 엉킨비율: 0, 중앙: 0.05, 최악3: 0.15, 중앙기본음: 200, 최고음높이: null },
  ];
  // GA5: pitch=true에서 최고음높이는 48000/400.5 ~ 48000/55.5 안만 받는다
  const base = { 파일: voicedWav, ...r2Good };
  const pitchBad = [9000, 48000 / 400.5 - 1e-6, 48000 / 55.5 + 1e-6, 50].map((hz) => ({ ...base, 최고음높이: hz }));
  const pitchOk = [48000 / 400.5, 48000 / 55.5, 220, 700].map((hz) => ({ ...base, 최고음높이: hz }));
  const py = runPy(PY_ROWS_R3, [VOICE_SCRIPT, JSON.stringify([...rows, ...okRows, ...pitchBad, ...pitchOk])]);
  let i = 0;
  for (const [name] of r3Rows) assert.deepEqual(py[i++], [false, false], `파이썬 ${name}`);
  for (const row of okRows) assert.deepEqual(py[i++], [true, true], `파이썬 받음 ${JSON.stringify(row)}`);
  for (const row of pitchBad) assert.deepEqual(py[i++], [false, false], `파이썬 GA5 ${row.최고음높이}`);
  for (const row of pitchOk) assert.deepEqual(py[i++], [false, true], `파이썬 GA5 받음 ${row.최고음높이}`);
  // JS 엉킴행맞음도 같은 판정(pitch 끔 · 켬)
  const js = (row) => [검사.엉킴행맞음(row, row.파일, 0.35), 검사.엉킴행맞음(row, row.파일, 0.35, { pitch: true })];
  for (const [k, row] of rows.entries()) assert.deepEqual(js(row), [false, false], `JS ${r3Rows[k][0]}`);
  for (const row of okRows) assert.deepEqual(js(row), [true, true], `JS 받음 ${JSON.stringify(row)}`);
  for (const row of pitchBad) assert.deepEqual(js(row), [false, false], `JS GA5 ${row.최고음높이}`);
  for (const row of pitchOk) assert.deepEqual(js(row), [false, true], `JS GA5 받음 ${row.최고음높이}`);
  // measureTangleRust(--no-pitch 경로)도 GA2 · GA4 행이면 null(파이썬으로)
  const none = { 파일: silentWav, 모음없음: true };
  const files = [voicedWav, silentWav];
  for (const [k, row] of rows.entries()) {
    const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify([row, none]) }) };
    assert.equal(검사.measureTangleRust(files, env, { quiet: true }), null, r3Rows[k][0]);
  }
  for (const row of okRows) {
    const env = { ...process.env, ...stubEnv({ SYNK_STUB_OUT: JSON.stringify([row, none]) }) };
    assert.ok(검사.measureTangleRust(files, env, { quiet: true })?.measured, JSON.stringify(row));
  }
});

test('GA2 · GA4 · GA5 r3: 목소리엉킴.py CLI는 모순 행 · 격자 밖 기본음 · 최고음높이 9000 행을 받으면 파이썬으로 폴백한다', NEED_NP, () => {
  const none = { 파일: silentWav, 모음없음: true };
  const files = [voicedWav, silentWav];
  // --no-pitch --json 경로: GA2 · GA4
  const wantFast = voiceCli(['--no-pitch', '--json', '--', ...files], { SYNK_VOICE_ENGINE: 'python' });
  assert.equal(wantFast.status, 0, wantFast.stderr);
  for (const [name, d] of r3Rows) {
    const r = voiceCli(['--no-pitch', '--json', '--', ...files], stubEnv({ SYNK_STUB_OUT: JSON.stringify([{ 파일: voicedWav, ...d }, none]) }));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, wantFast.stdout, name);
    assert.match(r.stderr, /목소리엉킴 폴백: 행 형식 오류/, name);
  }
  // 기본 CLI(pitch=True) 경로: GA2 · GA4 · GA5(최고음높이 9000)
  const want = voiceCli(files, { SYNK_VOICE_ENGINE: 'python' });
  assert.equal(want.status, 0, want.stderr);
  const pitchRows = [...r3Rows.map(([, d]) => ({ 파일: voicedWav, ...d })), { 파일: voicedWav, ...r2Good, 최고음높이: 9000 }];
  for (const row of pitchRows) {
    const r = voiceCli(files, stubEnv({ SYNK_STUB_OUT: JSON.stringify([row, none]) }));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, want.stdout, JSON.stringify(row));
    assert.match(r.stderr, /목소리엉킴 폴백: 행 형식 오류/, JSON.stringify(row));
  }
  // 범위 안 최고음높이(700Hz) 행은 그대로 쓴다 — 기본 CLI에서 스텁이 실제로 쓰인다
  const ok = voiceCli(files, stubEnv({ SYNK_STUB_OUT: JSON.stringify([{ 파일: voicedWav, ...r2Good, 최고음높이: 700 }, none]) }));
  assert.equal(ok.stderr, '');
  assert.match(ok.stdout, /프레임 400 · 최고 음높이 700Hz/);
});

test('GA1 r3 · r4: check_wav_header · _decode는 os.path.realpath(strict=True)로 심볼릭 링크를 먼저 풀어 커널이 여는 같은 파일만 검사 · 디코딩하고, 풀 수 없으면 거절한다', () => {
  // (1) 결정적 확인 — realpath를 바꿔 끼워 두 함수가 realpath를 부르고 그 결과만 열고 ffmpeg -i에 넘기는지 본다(모든 OS).
  const code = `import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
empty, good = sys.argv[2], sys.argv[3]
calls = []
strict = []
target = [empty]
def fake_realpath(p, *a, **k):
    calls.append(p); strict.append(k.get('strict') is True); return target[0]
def no_abspath(p):
    raise AssertionError('abspath를 불렀다: ' + str(p))
m.os.path.realpath = fake_realpath
m.os.path.abspath = no_abspath
try:
    m.check_wav_header('link/../take.wav'); header_err = None
except RuntimeError as e:
    header_err = str(e)
header_calls = list(calls)
seen = []
class R: returncode = 1; stdout = b''; stderr = b'x'
def fake_run(cmd, **k):
    seen.append(cmd[cmd.index('-i') + 1]); return R()
m.subprocess.run = fake_run
calls.clear(); target[0] = good
try:
    m._decode('link/../take.wav', 16000)
except RuntimeError:
    pass
print(json.dumps([header_err, header_calls, seen, calls, strict], ensure_ascii=False))`;
  const [headerErr, headerCalls, seen, decodeCalls, strictFlags] = runPy(code, [VOICE_SCRIPT, emptyWav, voicedWav]);
  assert.equal(headerErr, 'WAV 오디오 표본이 없다(빈 오디오)', 'check_wav_header는 realpath가 준 파일을 검사한다');
  assert.deepEqual(headerCalls, ['link/../take.wav']);
  assert.deepEqual(seen, [voicedWav], 'ffmpeg -i에는 realpath 결과가 그대로 간다');
  assert.equal(decodeCalls[0], 'link/../take.wav', '_decode가 받은 경로를 realpath로 푼다');
  assert.ok(strictFlags.length >= 2 && strictFlags.every(Boolean), `realpath는 모두 strict=True로 부른다: ${JSON.stringify(strictFlags)}`);

  // (1b) r4 — realpath(strict=True)가 FileNotFoundError를 내면(링크 대상 디렉터리가 사라진 「link/../take.wav」 등)
  //      다른 경로로 접어 열지 않고, 파일을 열거나 ffmpeg를 부르지 않은 채 「ffmpeg 실패(…)」 RuntimeError로 거절한다(모든 OS).
  const gone = `import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
touched = []
strict = []
def gone_realpath(p, *a, **k):
    strict.append(k.get('strict') is True)
    raise FileNotFoundError(2, 'No such file or directory', p)
def no_open(*a, **k):
    touched.append(['open', str(a[0])]); raise AssertionError('open을 불렀다')
real_stat = m.os.stat
def watch_stat(p, *a, **k):
    touched.append(['stat', str(p)]); return real_stat(p, *a, **k)
def no_run(cmd, **k):
    touched.append(['ffmpeg', cmd]); raise AssertionError('ffmpeg를 불렀다')
m.os.path.realpath = gone_realpath
m.open = no_open
m.os.stat = watch_stat
m.subprocess.run = no_run
errs = []
for f in (lambda: m.check_wav_header('link/../take.wav'), lambda: m._decode('link/../take.wav', 16000)):
    try:
        f(); errs.append(None)
    except RuntimeError as e:
        errs.append(str(e))
print(json.dumps([errs, touched, strict], ensure_ascii=False))`;
  const [goneErrs, goneTouched, goneStrict] = runPy(gone, [VOICE_SCRIPT]);
  assert.equal(goneErrs.length, 2);
  for (const e of goneErrs) assert.match(e ?? '', /^ffmpeg 실패\(경로 확인 불가\)/, `거절 문구: ${e}`);
  assert.deepEqual(goneTouched, [], '경로를 풀지 못하면 stat · open · ffmpeg를 하나도 부르지 않는다');
  assert.deepEqual(goneStrict, [true, true]);

  // (2) POSIX에서는 실제 심볼릭 링크로 「link/../take.wav」가 링크 대상 쪽 파일을 연다(abspath였다면 dir/take.wav를 열었다).
  //     Windows Win32 경로는 ..를 글자로 먼저 접으니 이 차이가 없다 — 위 (1)로 결정적으로 본다.
  if (process.platform === 'win32') return;
  const root = fs.mkdtempSync(path.join(dir, 'ga1-r3-'));
  fs.mkdirSync(path.join(root, 'real', 'sub'), { recursive: true });
  fs.copyFileSync(voicedWav, path.join(root, 'real', 'take.wav'));
  fs.copyFileSync(emptyWav, path.join(root, 'take.wav')); // abspath가 가리켰을 엉뚱한 파일(빈 오디오)
  fs.symlinkSync(path.join(root, 'real', 'sub'), path.join(root, 'link'));
  const real = `import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
os.chdir(sys.argv[2])
m.check_wav_header('link/../take.wav')
seen = []
class R: returncode = 1; stdout = b''; stderr = b'x'
def fake_run(cmd, **k):
    seen.append(cmd[cmd.index('-i') + 1]); return R()
m.subprocess.run = fake_run
try:
    m._decode('link/../take.wav', 16000)
except RuntimeError:
    pass
print(json.dumps(seen))`;
  const realSeen = runPy(real, [VOICE_SCRIPT, root]);
  assert.deepEqual(realSeen, [fs.realpathSync(path.join(root, 'real', 'take.wav'))]);

  // (3) r4 — 링크 대상 디렉터리(/archive/day)를 지운 뒤 「link/../take.wav」는 형제 파일 /archive/take.wav로 접히지 않고 거절한다.
  const archive = fs.mkdtempSync(path.join(dir, 'ga1-r4-archive-'));
  fs.mkdirSync(path.join(archive, 'day'));
  fs.copyFileSync(voicedWav, path.join(archive, 'take.wav')); // strict 없는 realpath라면 이 파일로 접혔다
  fs.symlinkSync(path.join(archive, 'day'), path.join(archive, 'link'));
  fs.rmdirSync(path.join(archive, 'day'));
  const dangling = `import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("vc", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
os.chdir(sys.argv[2])
loose = os.path.realpath('link/../take.wav')
seen = []
def no_run(cmd, **k):
    seen.append(cmd[cmd.index('-i') + 1]); raise AssertionError('ffmpeg를 불렀다')
m.subprocess.run = no_run
errs = []
for f in (lambda: m.check_wav_header('link/../take.wav'), lambda: m._decode('link/../take.wav', 16000)):
    try:
        f(); errs.append(None)
    except RuntimeError as e:
        errs.append(str(e))
print(json.dumps([loose, errs, seen], ensure_ascii=False))`;
  const [loose, danglingErrs, danglingSeen] = runPy(dangling, [VOICE_SCRIPT, archive]);
  assert.equal(loose, fs.realpathSync(path.join(archive, 'take.wav')), '전제: strict 없는 realpath는 형제 파일로 접는다');
  for (const e of danglingErrs) assert.match(e ?? '', /^ffmpeg 실패\(경로 확인 불가\)/, `끊긴 링크 거절: ${e}`);
  assert.deepEqual(danglingSeen, [], 'ffmpeg를 부르지 않는다');
});
