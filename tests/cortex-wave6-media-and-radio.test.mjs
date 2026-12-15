import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectMedia } from '../tools/영상사전검사.mjs';
import { wavHeader } from '../tools/라디오제작/lib/공용.mjs';
import { spatializeRadioAudio } from '../tools/라디오제작/lib/음향입체화.mjs';
import { scanWav, analyzeBoredomMap } from '../tools/라디오제작/lib/지루함지도.mjs';

const require = createRequire(import.meta.url);
const gate = require('../tools/media-gate-rs/native.cjs');
const gateBin = process.env.SYNK_MEDIA_GATE_BIN || require('../tools/media-gate-rs/install.cjs').defaultInstallPath();
const radioBin = process.env.SYNK_RADIO_RENDER_BIN || require('../tools/synkbrief-radio-render/install.cjs').defaultInstallPath();
const auto = value => !value?.trim() || value.trim().toLowerCase() === 'auto';
const gateAuto = auto(process.env.SYNK_CORTEX_NATIVE) && auto(process.env.SYNK_MEDIA_GATE_ENGINE);
const gateNative = { skip: gateAuto && !fs.existsSync(gateBin) && 'Install synk-media-gate' };
// 라디오의 출력 해시도 미디어 게이트로 직접 대조한다.
const radioNative = { skip: gateAuto && auto(process.env.SYNK_RADIO_RENDER_ENGINE) &&
  (gateNative.skip || (!fs.existsSync(radioBin) && 'Install synk-radio-render')) };
const gaps = require('../tools/소리빈자리.js');
const composition = require('../tools/한구성.js');
const homage = require('../tools/오마주.js');
const still = require('../tools/정지구간.js');
const { plainWhite, checkVideo } = require('../tools/올리기전검사.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wave6 공백-'));
const original = process.env.SYNK_CORTEX_NATIVE;
after(() => {
  if (original === undefined) delete process.env.SYNK_CORTEX_NATIVE;
  else process.env.SYNK_CORTEX_NATIVE = original;
  fs.rmSync(tmp, { recursive: true, force: true });
});
const mode = v => { process.env.SYNK_CORTEX_NATIVE = v; };
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ff = args => execFileSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-v', 'error', '-nostdin', ...args], { windowsHide: true, maxBuffer: 16 << 20 });
const withoutEngine = ({ engine, ...data }) => data;
function wav(name, rate, channels, n, sample) {
  const buf = Buffer.alloc(n * channels * 2);
  for (let i = 0; i < n; ++i) for (let c = 0; c < channels; ++c) buf.writeInt16LE(sample(i, c), (i * channels + c) * 2);
  const file = path.join(tmp, name + '.wav');
  fs.writeFileSync(file, Buffer.concat([wavHeader(buf.length, { channels, sampleRate: rate }), buf]));
  return file;
}

test('−62 dB 경계에서 부호와 채널에 관계없이 ±26만 무음이다', gateNative, () => {
  for (const amplitude of [26, 27]) {
    const file = wav('경계' + amplitude, 16000, 2, 96000, (i, c) => (i + c) % 2 ? amplitude : -amplitude);
    mode('off');
    const js = gaps.analyze(file);
    mode('require');
    const rust = gaps.analyze(file);
    assert.equal(rust.engine, 'rust');
    assert.equal(js.engine, 'js');
    assert.deepEqual(withoutEngine(rust), withoutEngine(js));
    assert.equal(rust.pass, amplitude === 27);
    assert.equal(rust.fix, amplitude === 26);
    assert.deepEqual(rust.gaps.map(g => [g.start, g.end]), amplitude === 26 ? [[0.4, 5.6]] : []);
  }
  const mixed = wav('표본', 8000, 1, 32000, i => i >= 8001 && i < 24001 ? 26 : 27);
  mode('off');
  const reference = gaps.analyze(mixed);
  mode('require');
  assert.deepEqual(gaps.analyze(mixed).gaps, reference.gaps);
  assert.equal(reference.gaps.length, 1);
  assert.equal(Math.round(reference.gaps[0].start * 8000), 8001);
  assert.equal(Math.round(reference.gaps[0].end * 8000), 24001);
});

test('한 번의 디코드로 구성, 컷, 박자, 정지, 음량, 프레임 시각, 회색 장면과 해시 일치', gateNative, async () => {
  const video = path.join(tmp, '장면.mp4');
  ff(['-f', 'lavfi', '-i', 'color=black:s=160x240:r=25:d=5', '-f', 'lavfi', '-i', 'testsrc2=s=160x240:r=25:d=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono:d=7', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-c:a', 'aac', video]);
  mode('off');
  const ref = await inspectMedia({ video, out: path.join(tmp, 'js') });
  const js = [composition.analyze(video), homage.measure(video), gaps.analyze(video)];
  const diffs = still.frameDiffs(video);
  const gray = ff(['-i', video, '-vf', 'fps=2,scale=540:960,format=gray', '-f', 'rawvideo', '-']);
  mode('require');
  const ocrDir = fs.mkdtempSync(path.join(tmp, 'ocr-'));
  let pass;
  const actual = await inspectMedia({ video, ocrDir, out: path.join(tmp, 'rust'), onPass: data => { pass = data; } });
  assert.equal(actual.engine, 'rust');
  assert.equal(pass.engine, 'rust');
  assert.equal(pass.times.length, 175);
  assert.deepEqual(actual.frames, ref.frames);
  assert.deepEqual(actual.issues, ref.issues);
  assert.deepEqual(actual.media, ref.media);
  assert.equal(pass.sha256, digest(video));
  assert.deepEqual(pass.diffs, diffs);
  assert.deepEqual(still.frameDiffs(video), diffs);
  assert.deepEqual(fs.readFileSync(path.join(ocrDir, 'frames.gray')), gray);
  const native = [composition.analyze(video, { passData: pass }), homage.measure(video, pass), gaps.analyze(video, { passData: pass })];
  assert.ok(native.every(x => x.engine === 'rust'));
  assert.deepEqual(native.map(withoutEngine), js.map(withoutEngine));
  assert.equal(native[0].pass, false);
  assert.equal(native[2].fix, true);
  assert.ok(native[1].컷.includes(5));
  assert.deepEqual(composition.analyze(video), native[0]);
  assert.deepEqual(homage.measure(video), native[1]);
  for (const orig of [{ 길이: 7, ...js[1] }, { 길이: 30, 컷: [0, 1, 2] }]) {
    const compare = data => homage.compare(orig, { 길이: 7, ...data });
    assert.deepEqual(compare(native[1]), compare(js[1]));
  }
});

test('분수 프레임률과 소리 트랙이 없는 영상은 원래 시각으로 정지를 잰다', gateNative, async () => {
  const video = path.join(tmp, '분수.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=160x240:d=1:r=30000/1001', '-c:v', 'libx264', video]);
  mode('off');
  const diffs = still.frameDiffs(video);
  mode('require');
  const pass = gate.prepublish(video);
  assert.equal(pass.audio, null);
  assert.deepEqual(pass.diffs, diffs);
  assert.equal(pass.times[1], 0.033367);
  assert.equal(pass.times.length, 30);
  // An FFmpeg graph restart would truncate both measurement files. A count
  // comparison alone cannot distinguish the last five frames from all ten.
  const mixed = path.join(tmp, '해상도변경.mjpg');
  fs.writeFileSync(mixed, Buffer.concat(['160x120', '320x240'].map(size => ff([
    '-f', 'lavfi', '-i', `color=blue:s=${size}:r=25`, '-frames:v', '5',
    '-c:v', 'mjpeg', '-threads:v', '1', '-f', 'mjpeg', 'pipe:1',
  ]))));
  const changed = gate.prepublish(mixed, { audio: false });
  assert.deepEqual(changed.times, Array.from({ length: 10 }, (_, i) => i / 25));
  assert.equal(changed.diffs.length, 9);
  assert.equal(composition.analyze(video, { passData: pass }).pass, true);
  const inspect = async v => {
    mode(v);
    const result = await checkVideo(video, tmp, {
      skipOcr: true, repo: tmp,
      compareHomage(data) {
        if (v === 'require') assert.equal(data.engine, 'rust');
        else assert.equal(data, null);
        return null;
      },
    });
    delete result.summary.사전검사;
    return { summary: result.summary, codes: result.findings.map(f => [f.level, f.code]) };
  };
  assert.deepEqual(await inspect('require'), await inspect('off'));
});

test('plainWhite의 배경 표준편차, 둘레, 밝은 패널과 작은 상자', gateNative, () => {
  const file = path.join(tmp, 'white.gray');
  const queries = [], expected = [];
  for (const delta of [0, 24, 25, 35, 59, 60, 61]) {
    const frame = Buffer.alloc(540 * 960, 100);
    for (let y = 10; y < 110; ++y) for (let x = 10; x < 110; ++x) {
      frame[y * 540 + x] = x >= 50 && x < 70 ? 255 : 135 + (y % 2 ? delta : -delta);
    }
    const q = { x0: 20, y0: 20, x1: 220, y1: 220, frame: queries.length };
    queries.push(q);
    expected.push(plainWhite(frame, 540, 960, q));
    fs.appendFileSync(file, frame);
  }
  const panel = Buffer.alloc(540 * 960, 255);
  for (let y = 10; y < 110; ++y) panel.fill(95, y * 540 + 10, y * 540 + 90);
  const box = { ...queries[0], frame: queries.length };
  queries.push(box);
  expected.push(plainWhite(panel, 540, 960, box));
  assert.equal(expected.at(-1).panel, 1);
  fs.appendFileSync(file, panel);
  queries.push({ ...queries[0], x1: 22 });
  expected.push(null);
  mode('require');
  const rust = gate.invoke('plain-white', file, { input: JSON.stringify(queries) });
  assert.equal(rust.engine, 'rust');
  assert.deepEqual(rust.results, expected);
  assert.deepEqual(expected.slice(0, -2).map(r => r.plain), [false, false, true, true, false, false, false]);
});

test('받은뒤검사 잔상과 둘레의 모든 창을 NumPy 및 OpenCV 기준과 비교', gateNative, () => {
  const video = path.join(tmp, '잔상.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc=s=320x180:r=12:d=3,fade=t=out:st=0:d=0.6,drawgrid=w=16:h=16:t=2:c=gray',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', video]);
  const tools = fileURLToPath(new URL('../tools/', import.meta.url));
  const program = `import sys,json
sys.path.insert(0,sys.argv[1])
import 받은뒤검사 as g
p=sys.argv[2]
print(json.dumps([g.잔상재기(p,[(0,1,None),(1,2,None)],{"초":3}),g.둘레재기(p,[("C1",0,3,None)],3)]))`;
  const run = v => {
    mode(v);
    return JSON.parse(execFileSync(process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
      ['-B', '-X', 'utf8', '-c', program, tools, video], { windowsHide: true }));
  };
  const js = run('off'), rust = run('require');
  assert.ok(rust.every(r => r.engine === 'rust'));
  assert.deepEqual(rust.map(withoutEngine), js.map(withoutEngine));
  assert.ok(rust[1].걸린.length);
  assert.equal(rust[0].구간.length, 2);
  assert.equal(rust[0].걸림.length, 1);
  assert.equal(rust[0].걸림[0].구간시작, 0);
});

test('화자 겹침, 역상, 페이드, 리미터, 청크 경계와 11025 Hz 지루함 지도', radioNative, () => {
  for (const [rate, channels] of [[48000, 2], [11025, 1]]) {
    const file = wav('라디오' + rate, rate, channels, rate * 24 + 17, (i, c) => {
      if (i > rate * 10 && i < rate * 21) return 0;
      const x = Math.round(Math.sin(i / 9) * (i < rate * 3 ? 32767 : 8000));
      return c && i < rate * 4 ? -x : c && i < rate * 6 ? 0 : x;
    });
    const segments = [[0, 3.1, 'B'], [3, 4.4, 'A'], [4.6, 7, 'A'], [7, 8, 'C'], [8, 24, 'B']]
      .map(([startSec, endSec, speaker]) => ({ startSec, endSec, speaker }));
    const render = v => {
      mode(v);
      const outPath = path.join(tmp, v + rate + '.wav');
      const result = spatializeRadioAudio({ wavPath: file, segments, outPath, workDir: tmp });
      assert.equal(result.outSha256, digest(outPath));
      const scan = scanWav(file);
      const map = analyzeBoredomMap({ sentences: [], windowSec: 10, wavPath: file });
      return { result, scan, map, bytes: fs.readFileSync(outPath), hash: gate.hash(file) };
    };
    const js = render('off'), rust = render('require');
    assert.ok([rust.result, rust.result.before, rust.result.after, rust.scan, rust.map].every(r => r.engine === 'rust'));
    assert.deepEqual(withoutEngine(rust.result.before), withoutEngine(js.result.before));
    assert.deepEqual(withoutEngine(rust.scan), withoutEngine(js.scan));
    assert.deepEqual(withoutEngine(rust.map), withoutEngine(js.map));
    assert.equal(rust.hash, js.hash);
    assert.equal(rust.hash, digest(file));
    assert.equal(rust.bytes.length, js.bytes.length);
    assert.deepEqual(rust.bytes.subarray(0, 44), js.bytes.subarray(0, 44));
    let max = 0;
    for (let i = 44; i < js.bytes.length; i += 2) max = Math.max(max, Math.abs(js.bytes.readInt16LE(i) - rust.bytes.readInt16LE(i)));
    assert.ok(max <= 1, '최대 오차 ' + max);
  }
});

test('미설치 auto 폴백과 require 실패', () => {
  const file = wav('switch', 8000, 1, 8000, () => 0);
  const vars = ['SYNK_MEDIA_GATE_BIN', 'SYNK_RADIO_RENDER_BIN'];
  const old = vars.map(k => process.env[k]);
  try {
    for (const k of vars) process.env[k] = path.join(tmp, 'missing');
    mode('auto');
    assert.equal(gaps.analyze(file).engine, 'js');
    assert.equal(scanWav(file).engine, 'js');
    mode('require');
    assert.throws(() => gaps.analyze(file));
    assert.throws(() => scanWav(file));
  } finally {
    vars.forEach((k, i) => { if (old[i] === undefined) delete process.env[k]; else process.env[k] = old[i]; });
  }
});
