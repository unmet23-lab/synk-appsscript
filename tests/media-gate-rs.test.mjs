// Track 4: tools/media-gate-rs (synk-media-gate.exe) 통합 · SIMD 패리티 · 안전 폴백 · GA8 검증 테스트.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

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
