// 마감 레일(AE 마스터 → H.264 납품 MP4 → A/B 비교 시트 → 납품 매니페스트) 시험. AE 없이 ffmpeg만으로 돈다.
//   node --test tests/vfx_마감레일.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { samplePlan } from '../tools/vfx/에펙_조립.mjs';
import {
  checkAdobeCacheGuard, probeMedia, encodeDeliveryMp4, buildAbCompareSheet, buildDeliveryManifest, runFinishingRail,
  scrubPaths, parseRailArgs, commitAtomicGroup, withDirLock, MANIFEST_NAME, AB_SHEET_NAME, MANIFEST_SCHEMA, FRAMEIO_CHECKLIST,
} from '../tools/vfx/마감레일.mjs';

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `synk-rail-${name}-`));
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
};
const probeJson = (file, entries) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', entries, '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const PERSONAL = [/[A-Za-z]:\\\\?Users\\\\?/i, /[A-Za-z]:\/Users\//i, /\/home\//];
const assertNoPersonalPath = (text) => {
  for (const re of PERSONAL) assert.ok(!re.test(text), `개인 경로가 남음(${re}): ${text.slice(0, 400)}`);
  const home = os.homedir();
  assert.ok(!text.includes(home) && !text.includes(home.replace(/\\/g, '/')) && !text.includes(JSON.stringify(home).slice(1, -1)), '홈 폴더 경로가 남음');
};

// ── 작은 PNG 작성기 ──
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const px = pixel(x, y); for (let c = 0; c < 4; c++) raw[y * (w * 4 + 1) + 1 + x * 4 + c] = px[c]; }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** 24fps 2초 ProRes 마스터(제목 메타데이터 · 사인파 오디오 포함). */
function makeMaster(file, { W = 64, H = 112, audio = true } = {}) {
  ff(['-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=24:d=2`, ...(audio ? ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2'] : []),
    '-c:v', 'prores_ks', '-profile:v', '1', ...(audio ? ['-c:a', 'pcm_s16le'] : []), '-metadata', 'title=SECRET_TITLE', '-metadata', 'comment=C:/Users/someone/private', '-shortest', file]);
  return file;
}

/** 블렌더 내보내기 꼴 패스 폴더(beauty · camera.json · manifest.json). */
function makePass(dir, { frames = 6, W = 64, H = 112, fps = 24, depthMask = true } = {}) {
  const passes = {};
  for (const name of depthMask ? ['beauty', 'depth', 'mask'] : ['beauty']) {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    const files = [];
    for (let f = 1; f <= frames; f++) {
      const rel = `${name}/frame_${String(f).padStart(4, '0')}.png`;
      const px = name === 'beauty' ? (x, y) => [(x * 4 + f * 30) & 255, (y * 2) & 255, 160, 255] : (x) => [x * 3 & 255, x * 3 & 255, x * 3 & 255, 255];
      fs.writeFileSync(path.join(dir, rel), png(W, H, px));
      files.push(rel);
    }
    passes[name] = { dir: name, files, bitDepth: 8 };
  }
  const camFrames = Array.from({ length: frames }, (_, i) => ({ frame: i + 1, timeSec: i / fps, aePosition: [W / 2, H / 2, -500 - i], aeOrientation: [0, 0, 0], aeZoomPx: 200 }));
  const camera = { version: 1, fps, width: W, height: H, frameStart: 1, frameEnd: frames, frames: camFrames, anchors: [{ name: 'AE_Title', aePos: [W / 2, H / 2, 0], animated: false }, { name: 'AE_Logo', aePos: [W / 2, H / 2 + 10, 0], animated: false }] };
  const manifest = { version: 1, width: W, height: H, fps, frameStart: 1, frameEnd: frames, frameCount: frames, passes, camera: 'camera.json' };
  fs.writeFileSync(path.join(dir, 'camera.json'), JSON.stringify(camera));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
}

const synkAbTemps = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('synk-ab-'));

// ───────────────────────────── 캐시 점검 ─────────────────────────────
test('캐시 점검: 빈 폴더는 ok, 기준을 넘으면 warn이고 결과에 개인 경로가 없다', () => {
  const empty = tmp('cache-empty');
  const ok = checkAdobeCacheGuard({ tempDir: empty, cacheDir: null, warnMb: 1 });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.tempFileCount, 0);
  assert.equal(ok.tempBytes, 0);
  assert.equal(ok.tempLabel, 'LocalTemp/Adobe');
  assert.equal(ok.cacheConfigured, false);

  const big = tmp('cache-big');
  fs.mkdirSync(path.join(big, 'Media Cache', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(big, 'a.bin'), Buffer.alloc(700 * 1024));
  fs.writeFileSync(path.join(big, 'Media Cache', 'sub', 'b.bin'), Buffer.alloc(500 * 1024));
  const warn = checkAdobeCacheGuard({ tempDir: big, cacheDir: empty, warnMb: 1 });
  assert.equal(warn.status, 'warn');
  assert.equal(warn.tempFileCount, 2);
  assert.equal(warn.tempBytes, 1200 * 1024);
  assert.equal(warn.cacheConfigured, true);
  assert.match(warn.message, /기준 1MB 이상/);

  const missing = checkAdobeCacheGuard({ tempDir: path.join(empty, '없음'), cacheDir: null });
  assert.equal(missing.status, 'ok');
  for (const r of [ok, warn, missing]) {
    const text = JSON.stringify(r);
    assertNoPersonalPath(text);
    assert.ok(!text.includes(path.basename(big)) && !text.includes(path.basename(empty)), '임시 폴더 이름도 남기지 않는다');
  }
});

test('경로 가림: 홈 폴더 · Windows 사용자 폴더 · /home 경로를 ~로 바꾼다', () => {
  const s = scrubPaths(`파일 없음: C:\\Users\\someone\\a.png 와 C:/Users/other/b.png 와 /home/kim/c.png 그리고 ${os.homedir()}`);
  const spaced = scrubPaths('경고: D:\\영상 작업\\고객A\\원본.mov 가 없습니다');
  assert.ok(!spaced.includes('영상') && !spaced.includes('고객A') && !spaced.includes('원본.mov') && spaced.includes('[PATH]'), spaced);
  assertNoPersonalPath(s);
  assert.ok(s.includes('a.png') && s.includes('c.png'));
});

test('CLI 인자: 프로필 · 값 누락 · 모르는 옵션을 가려낸다', () => {
  const o = parseRailArgs(['plan.json', '--밖', 'out', '--건너뛰기-AE', '--프로필', 'review', '--원판', 'raw.mp4']);
  assert.deepEqual(o._, ['plan.json']);
  assert.equal(o['--프로필'], 'review');
  assert.equal(o['--건너뛰기-AE'], true);
  assert.throws(() => parseRailArgs(['p', '--프로필', 'ultra']), /delivery 또는 review/);
  assert.throws(() => parseRailArgs(['p', '--밖']), /값이 필요/);
  assert.throws(() => parseRailArgs(['p', '--모름']), /모르는 옵션/);
});

// ───────────────────────────── 납품 인코딩 ─────────────────────────────
test('납품 MP4: ProRes 마스터 → H.264 yuv420p faststart, 메타데이터 제거, 오디오 AAC, 원자적 교체', () => {
  const dir = tmp('enc');
  const master = makeMaster(path.join(dir, 'master.mov'));
  const src = probeMedia(master);
  assert.equal(src.videoCodec, 'prores');
  assert.equal(src.fps, 24);
  assert.equal(src.hasAudio, true);
  assert.ok(Math.abs(src.durationSec - 2) < 0.1);

  const out = path.join(dir, 'deliver.mp4');
  const r = encodeDeliveryMp4(master, out);
  assert.equal(r.profile, 'delivery');
  assert.equal(r.sha256, sha(out));
  assert.equal(r.bytes, fs.statSync(out).size);
  assert.equal(r.probe.videoCodec, 'h264');
  assert.deepEqual([r.probe.width, r.probe.height], [64, 112]);
  const j = probeJson(out, 'stream=codec_type,codec_name,pix_fmt:stream_tags:format_tags');
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  assert.equal(v.pix_fmt, 'yuv420p');
  assert.equal(a.codec_name, 'aac');
  const tags = JSON.stringify(j.format.tags || {});
  assert.ok(!tags.includes('SECRET_TITLE') && !tags.includes('Users'), `메타데이터가 남음: ${tags}`);
  const buf = fs.readFileSync(out);
  assert.ok(buf.indexOf('moov') > 0 && buf.indexOf('moov') < buf.indexOf('mdat'), 'faststart: moov가 mdat 앞');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp')), [], '임시 파일이 남지 않는다');

  const silent = makeMaster(path.join(dir, 'silent.mov'), { audio: false });
  const rv = encodeDeliveryMp4(silent, path.join(dir, 'review.mp4'), { profile: 'review' });
  assert.equal(rv.profile, 'review');
  assert.equal(rv.probe.hasAudio, false);
  assert.throws(() => encodeDeliveryMp4(path.join(dir, '없음.mov'), path.join(dir, 'x.mp4')), /마스터 파일이 없습니다/);
});

test('납품 MP4: ffmpeg가 실패하면 임시 파일을 지우고 결과 파일을 건드리지 않는다', () => {
  const dir = tmp('encfail');
  const master = makeMaster(path.join(dir, 'master.mov'), { audio: false });
  const out = path.join(dir, 'deliver.mp4');
  fs.writeFileSync(out, 'OLD');
  const fake = (cmd, args, opts) => {
    if (/ffprobe/i.test(path.basename(cmd))) return spawnSync(cmd, args, opts);
    fs.writeFileSync(args[args.length - 1], 'half');
    return { status: 1, stdout: '', stderr: 'boom at C:\\Users\\someone\\x' };
  };
  assert.throws(() => encodeDeliveryMp4(master, out, { spawnImpl: fake }), (e) => /종료 코드 1/.test(e.message) && !/Users\\someone/.test(e.message));
  assert.equal(fs.readFileSync(out, 'utf8'), 'OLD');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp')), []);
});

// ───────────────────────────── A/B 비교 시트 ─────────────────────────────
test('A/B 시트: PNG 시퀀스 원판 대 마감 MP4, MP4 원판 대 마감 MP4 둘 다 유효한 JPEG를 만들고 임시 폴더를 지운다', () => {
  const dir = tmp('ab');
  const master = makeMaster(path.join(dir, 'master.mov'), { audio: false });
  const fin = encodeDeliveryMp4(master, path.join(dir, 'fin.mp4')).outPath;
  makePass(path.join(dir, 'pass'), { frames: 6 });
  const before = new Set(synkAbTemps());

  const seqJpg = path.join(dir, AB_SHEET_NAME);
  const s = buildAbCompareSheet(path.join(dir, 'pass', 'beauty'), fin, seqJpg);
  assert.equal(s.rawKind, 'sequence');
  assert.equal(s.frameCount, 4);
  assert.equal(s.sha256, sha(seqJpg));
  const sb = fs.readFileSync(seqJpg);
  assert.deepEqual([sb[0], sb[1], sb[2]], [0xff, 0xd8, 0xff], 'JPEG 머리');
  const info = probeJson(seqJpg, 'stream=width,height').streams[0];
  assert.equal(info.width, 480 * 4);
  assert.equal(info.height, 2 * 40 + 2 * Math.round((480 * 112 / 64) / 2) * 2);

  const rawMp4 = path.join(dir, 'raw.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc=s=64x112:r=24:d=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', rawMp4]);
  const vidJpg = path.join(dir, 'ab_video.jpg');
  const v = buildAbCompareSheet(rawMp4, fin, vidJpg, { frameCount: 3 });
  assert.equal(v.rawKind, 'video');
  assert.equal(probeJson(vidJpg, 'stream=width').streams[0].width, 480 * 3);

  // 폰트가 하나도 없어도 색 띠만으로 깨지지 않는다
  const plain = buildAbCompareSheet(rawMp4, fin, path.join(dir, 'ab_plain.jpg'), { fontCandidates: ['/없는/글꼴.ttf'] });
  assert.equal(plain.labeled, false);
  assert.ok(plain.bytes > 1000);

  assert.deepEqual(synkAbTemps().filter((n) => !before.has(n)), [], '임시 프레임 폴더가 남지 않는다');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp')), []);
  fs.mkdirSync(path.join(dir, 'emptyseq'));
  assert.throws(() => buildAbCompareSheet(path.join(dir, 'emptyseq'), fin, path.join(dir, 'x.jpg')), /PNG가 없습니다/);
  assert.deepEqual(synkAbTemps().filter((n) => !before.has(n)), [], '실패해도 임시 폴더를 지운다');
});

// ───────────────────────────── 매니페스트 · 엔드투엔드 ─────────────────────────────
test('매니페스트: AE 경고나 캐시 경고가 있으면 검토 준비가 아니고, 경고 속 개인 경로를 가린다', () => {
  const m = buildDeliveryManifest({
    plan: { title: 'T' }, comp: { name: 'C', width: 2, height: 2, fps: 24, frameCount: 1, duration: 1 / 24 }, masterPath: null,
    delivery: { outPath: '/x/d.mp4', bytes: 10, sha256: 'a', probe: { width: 2, height: 2, durationSec: 1, videoCodec: 'h264' } }, abSheet: null,
    aeResult: { skipped: false, warnings: ['파일 없음: C:\\Users\\someone\\logo.svg'], rsTemplate: '최고 설정', omTemplate: null },
    cacheReport: { status: 'ok' }, profile: 'delivery', timings: { encodeSec: 1 },
  });
  assert.equal(m.schema, MANIFEST_SCHEMA);
  assert.equal(m.readyForReview, false);
  assert.equal(m.ae.warningsCount, 1);
  assert.equal(m.files.deliveryMp4.file, 'd.mp4');
  assertNoPersonalPath(JSON.stringify(m));
  const m2 = buildDeliveryManifest({ ...m, plan: { title: 'T' }, comp: null, masterPath: null, delivery: { outPath: 'd.mp4', bytes: 10, sha256: 'a', probe: null }, abSheet: null, aeResult: null, cacheReport: { status: 'warn' }, profile: 'review', timings: {} });
  assert.equal(m2.readyForReview, false);
  assert.equal(m2.ae.skipped, true);
});

test('레일 엔드투엔드(--건너뛰기-AE): 매니페스트 해시가 실제 파일과 같고 개인 절대 경로가 0건이다', async () => {
  const dir = tmp('e2e');
  makePass(path.join(dir, 'pass'), { frames: 6 });
  const plan = samplePlan();
  plan.title = 'PULSE 마감 시험';
  plan.texts = [];
  plan.effects.depthBlur.enabled = false;
  plan.output.file = 'PULSE_마스터.mov';
  const planPath = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(plan));
  const out = path.join(dir, '출력');
  fs.mkdirSync(out);
  makeMaster(path.join(out, 'PULSE_마스터.mov'));
  let assembleCalled = false;
  const cache = tmp('e2e-cache');
  const before = new Set(synkAbTemps());
  const r = await runFinishingRail({ planPath, outDir: out, skipAe: true, assembleImpl: async () => { assembleCalled = true; }, cacheGuardOpts: { tempDir: cache } });
  assert.equal(assembleCalled, false, '--건너뛰기-AE면 AE 조립을 부르지 않는다');
  const manifestPath = path.join(out, MANIFEST_NAME);
  assert.equal(r.manifestPath, manifestPath);
  const text = fs.readFileSync(manifestPath, 'utf8');
  assertNoPersonalPath(text);
  assert.ok(!text.includes(path.basename(dir)), '임시 작업 폴더 이름도 남지 않는다');
  const m = JSON.parse(text);
  assert.equal(m.schema, MANIFEST_SCHEMA);
  assert.equal(m.profile, 'delivery');
  assert.equal(m.title, 'PULSE 마감 시험');
  assert.deepEqual(m.comp, { name: 'PULSE_VFX', width: 64, height: 112, fps: 24, frameCount: 6, duration: 6 / 24 });
  assert.equal(m.files.master.file, 'PULSE_마스터.mov');
  assert.equal(m.files.master.sha256, sha(path.join(out, 'PULSE_마스터.mov')));
  assert.equal(m.files.deliveryMp4.file, 'PULSE_마스터_납품.mp4');
  assert.equal(m.files.deliveryMp4.sha256, sha(path.join(out, 'PULSE_마스터_납품.mp4')));
  assert.equal(m.files.deliveryMp4.bytes, fs.statSync(path.join(out, 'PULSE_마스터_납품.mp4')).size);
  assert.equal(m.files.deliveryMp4.videoCodec, 'h264');
  assert.equal(m.files.abSheet.file, AB_SHEET_NAME);
  assert.equal(m.files.abSheet.sha256, sha(path.join(out, AB_SHEET_NAME)));
  assert.equal(m.files.abSheet.frameCount, 4);
  assert.equal(r.abSheet.rawKind, 'sequence', '원판을 안 주면 beauty 패스 폴더를 쓴다');
  assert.equal(m.ae.skipped, true);
  assert.equal(m.cacheGuard.status, 'ok');
  assert.deepEqual(m.frameIoChecklist, FRAMEIO_CHECKLIST);
  assert.equal(m.readyForReview, true);
  for (const k of ['assembleSec', 'renderSec', 'encodeSec', 'abSheetSec', 'totalSec']) assert.equal(typeof m.timings[k], 'number');
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.tmp')), []);
  assert.deepEqual(synkAbTemps().filter((n) => !before.has(n)), []);
});

test('레일: AE를 건너뛰지 않으면 객체 꼴로 조립을 부르고, AE가 준비되지 않으면 분명히 멈춘다', async () => {
  const dir = tmp('e2e-ae');
  makePass(path.join(dir, 'pass'), { frames: 3 });
  const plan = samplePlan(); plan.texts = []; plan.effects.depthBlur.enabled = false;
  const planPath = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(plan));
  let got = null;
  await assert.rejects(
    runFinishingRail({ planPath, outDir: path.join(dir, 'out'), assembleImpl: async (o) => { got = o; return { ok: true, ae: null, warnings: [] }; }, cacheGuardOpts: { tempDir: null } }),
    /After Effects가 준비되지 않아/,
  );
  assert.equal(got.run, true);
  assert.equal(got.render, true);
  assert.equal(got.useQueued, true);
  assert.equal(got.planPath, planPath);
  assert.equal(got.passDir, path.join(dir, 'pass'));

  // AE가 마스터를 만들었다고 치면 경고 수와 템플릿이 매니페스트에 실린다
  const out = path.join(dir, 'out2');
  fs.mkdirSync(out);
  const fakeAe = async (o) => {
    makeMaster(path.join(o.outDir, 'PULSE_VFX.mov'), { audio: false });
    return { ok: true, warnings: [], ae: { output: path.join(o.outDir, 'PULSE_VFX.mov'), warnings: ['템플릿 없음: X'], rsTemplate: '최고 설정', omTemplate: '고품질', buildSec: 1.5, renderSec: 2.5 } };
  };
  const r = await runFinishingRail({ planPath, outDir: out, profile: 'review', assembleImpl: fakeAe, cacheGuardOpts: { tempDir: null } });
  assert.equal(r.manifest.ae.skipped, false);
  assert.equal(r.manifest.ae.warningsCount, 1);
  assert.equal(r.manifest.ae.rsTemplate, '최고 설정');
  assert.equal(r.manifest.timings.assembleSec, 1.5);
  assert.equal(r.manifest.timings.renderSec, 2.5);
  assert.equal(r.manifest.readyForReview, false, 'AE 경고가 있으면 검토 준비가 아니다');
  assert.equal(r.manifest.files.deliveryMp4.file, 'PULSE_VFX_검토.mp4');
});

// ───────────────────────────── 보완: 캐시 합산 · 읽기 불가 ─────────────────────────────
test('캐시 점검: 미디어 캐시 폴더까지 합산하고, 있는 폴더를 못 읽으면 0바이트 ok가 아니라 warn이다', () => {
  const temp = tmp('cache-t'), m1 = tmp('cache-m1'), m2 = tmp('cache-m2');
  fs.writeFileSync(path.join(temp, 'a.bin'), Buffer.alloc(300 * 1024));
  fs.writeFileSync(path.join(m1, 'b.bin'), Buffer.alloc(400 * 1024));
  fs.mkdirSync(path.join(m2, 'deep'));
  fs.writeFileSync(path.join(m2, 'deep', 'c.bin'), Buffer.alloc(500 * 1024));
  const sum = checkAdobeCacheGuard({ tempDir: temp, cacheDir: null, mediaCacheDirs: [m1, m2, path.join(m1, '없음')], warnMb: 1 });
  assert.equal(sum.tempFileCount, 3);
  assert.equal(sum.tempBytes, 1200 * 1024);
  assert.equal(sum.status, 'warn');
  assert.equal(sum.unreadableCount, 0);
  const under = checkAdobeCacheGuard({ tempDir: temp, cacheDir: null, mediaCacheDirs: [m1], warnMb: 10 });
  assert.equal(under.status, 'ok');
  assert.equal(under.tempBytes, 700 * 1024);
  assert.equal(checkAdobeCacheGuard({ tempDir: temp, cacheDir: null, warnMb: 10 }).tempBytes, 300 * 1024, 'tempDir만 주면 미디어 캐시 기본값을 보지 않는다(시험 격리)');

  // 권한 오류: readdirSync가 EACCES를 던지면 삼키지 않고 warn
  const locked = tmp('cache-locked');
  const orig = fs.readdirSync;
  fs.readdirSync = function (p, ...rest) {
    if (path.resolve(String(p)) === path.resolve(locked)) { const e = new Error('EACCES: permission denied'); e.code = 'EACCES'; throw e; }
    return orig.call(this, p, ...rest);
  };
  let r;
  try { r = checkAdobeCacheGuard({ tempDir: locked, cacheDir: null, mediaCacheDirs: [], warnMb: 200 }); } finally { fs.readdirSync = orig; }
  assert.equal(r.status, 'warn');
  assert.equal(r.unreadableCount, 1);
  assert.equal(r.tempBytes, 0);
  assert.match(r.message, /읽지 못해/);
  for (const x of [sum, r]) {
    const text = JSON.stringify(x);
    assertNoPersonalPath(text);
    for (const d of [temp, m1, m2, locked]) assert.ok(!text.includes(path.basename(d)));
  }
});

// ───────────────────────────── 보완: 경로 견고성 ─────────────────────────────
test('경로 견고성: 하이픈으로 시작하는 마스터 이름 · 상대 경로 PNG 폴더 · % 들어간 경로를 다 받는다', () => {
  const dir = tmp('paths');
  const cwd = process.cwd();
  try {
    process.chdir(dir);
    makeMaster(path.join(dir, '-master.mov'), { audio: false });
    const pr = probeMedia('-master.mov');
    assert.equal(pr.videoCodec, 'prores');
    const enc = encodeDeliveryMp4('-master.mov', '-납품.mp4');
    assert.equal(enc.probe.videoCodec, 'h264');
    assert.ok(fs.existsSync(path.join(dir, '-납품.mp4')));

    makePass(path.join(dir, 'pass'), { frames: 6 });
    fs.cpSync(path.join(dir, 'pass', 'beauty'), path.join(dir, 'raw'), { recursive: true });
    const rel = buildAbCompareSheet('./raw', '-납품.mp4', 'ab_rel.jpg', { frameCount: 2 });
    assert.equal(rel.rawKind, 'sequence');
    assert.ok(fs.statSync(path.join(dir, 'ab_rel.jpg')).size > 1000);

    const pct = path.join(dir, 'raw%d 50%');
    fs.mkdirSync(pct);
    for (let i = 1; i <= 3; i++) fs.copyFileSync(path.join(dir, 'raw', `frame_000${i}.png`), path.join(pct, `f%0${i}d_${i}.png`));
    const pd = buildAbCompareSheet(pct, '-납품.mp4', path.join(pct, 'ab%03d.jpg'), { frameCount: 3 });
    assert.ok(fs.statSync(path.join(pct, 'ab%03d.jpg')).size > 1000, '% 폴더 원판 · % 이름 출력');
    assert.equal(pd.frameCount, 3);
    const pa = buildAbCompareSheet(fs.readdirSync(pct).filter((n) => n.endsWith('.png')).map((n) => path.join('raw%d 50%', n)), '-납품.mp4', 'ab_arr.jpg', { frameCount: 2 });
    assert.equal(pa.rawKind, 'sequence');
  } finally { process.chdir(cwd); }
  assert.throws(() => buildAbCompareSheet([], path.join(dir, '-납품.mp4'), path.join(dir, 'x.jpg')), /비어 있습니다/);
  assert.throws(() => buildAbCompareSheet([path.join(dir, '없음.png')], path.join(dir, '-납품.mp4'), path.join(dir, 'x.jpg')), /원판 프레임 1개가 없습니다/);
});

test('A/B 시트: 검증된 프레임 배열을 주면 폴더에 남은 예전 120번 프레임이 섞이지 않고, 레일도 기본으로 배열을 넘긴다', async () => {
  const dir = tmp('stale');
  makePass(path.join(dir, 'pass'), { frames: 6 });
  const stale = path.join(dir, 'pass', 'beauty', 'frame_0120.png');
  fs.writeFileSync(stale, png(64, 112, () => [255, 0, 0, 255]));
  const plan = samplePlan(); plan.texts = []; plan.effects.depthBlur.enabled = false; plan.output.file = 'M.mov';
  const planPath = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(plan));
  const out = path.join(dir, 'out'); fs.mkdirSync(out);
  makeMaster(path.join(out, 'M.mov'), { audio: false });

  const copied = [];
  const orig = fs.copyFileSync;
  fs.copyFileSync = function (src, dst, ...rest) { copied.push(path.resolve(String(src))); return orig.call(this, src, dst, ...rest); };
  try {
    // 폴더를 그대로 주면 잔재가 섞인다(대조군)
    const fin = path.join(dir, 'fin.mp4');
    encodeDeliveryMp4(path.join(out, 'M.mov'), fin);
    copied.length = 0;
    buildAbCompareSheet(path.join(dir, 'pass', 'beauty'), fin, path.join(dir, 'ab_dir.jpg'));
    assert.ok(copied.includes(path.resolve(stale)), '대조군: 폴더 나열은 잔재를 집는다');
    // 레일 기본 경로는 manifest 목록만 쓴다
    copied.length = 0;
    const r = await runFinishingRail({ planPath, outDir: out, skipAe: true, cacheGuardOpts: { tempDir: null, cacheDir: null } });
    assert.equal(r.abSheet.rawKind, 'sequence');
    const raws = copied.filter((p) => p.includes(path.join('pass', 'beauty')));
    assert.equal(raws.length, 4);
    assert.ok(!raws.includes(path.resolve(stale)), '잔재 120번 프레임이 섞이지 않는다');
    assert.equal(path.basename(raws[raws.length - 1]), 'frame_0006.png', '마지막 비교 칸은 이번 렌더의 마지막 프레임');
  } finally { fs.copyFileSync = orig; }
});

// ───────────────────────────── 보완: 재실행 원자성 · 개인 경로 ─────────────────────────────
function railFixture(name, mutatePlan = (p) => p, masterOpts = {}) {
  const dir = tmp(name);
  makePass(path.join(dir, 'pass'), { frames: 6 });
  const plan = samplePlan(); plan.texts = []; plan.effects.depthBlur.enabled = false; plan.output.file = 'PULSE_마스터.mov';
  const planPath = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(mutatePlan(plan) ?? plan));
  const out = path.join(dir, '출력'); fs.mkdirSync(out);
  makeMaster(path.join(out, 'PULSE_마스터.mov'), masterOpts);
  return { dir, planPath, out };
}

test('재실행 원자성: 성공한 납품 폴더에 잘못된 --원판으로 다시 돌려 실패해도 기존 MP4 · 시트 · 매니페스트가 그대로이고 스테이징이 0건이다', async () => {
  const { planPath, out } = railFixture('atomic');
  const cacheGuardOpts = { tempDir: null, cacheDir: null };
  const first = await runFinishingRail({ planPath, outDir: out, skipAe: true, cacheGuardOpts });
  const files = [path.join(out, 'PULSE_마스터_납품.mp4'), path.join(out, AB_SHEET_NAME), path.join(out, MANIFEST_NAME)];
  const before = files.map(sha);
  assert.equal(JSON.parse(fs.readFileSync(files[2], 'utf8')).files.deliveryMp4.sha256, before[0]);
  assert.equal(first.delivery.outPath, files[0]);
  assert.equal(first.abSheet.outPath, files[1]);
  // 원판이 없으면 A/B 단계에서 멈춘다(납품 MP4 인코딩은 이미 스테이징에서 끝난 뒤)
  await assert.rejects(runFinishingRail({ planPath, outDir: out, skipAe: true, rawSource: path.join(out, '없는원판.mp4'), profile: 'delivery', cacheGuardOpts }), /원판이 없습니다/);
  assert.deepEqual(files.map(sha), before, '기존 납품본 · 시트 · 매니페스트 해시가 그대로');
  const leftovers = fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp'));
  assert.deepEqual(leftovers, [], '스테이징 · 임시 파일 0건');

  // 다른 단계(캐시 점검)에서 터져도 마찬가지
  await assert.rejects(runFinishingRail({ planPath, outDir: out, skipAe: true, cacheGuardOpts: { get tempDir() { throw new Error('캐시 점검 폭발'); } } }), /캐시 점검 폭발/);
  assert.deepEqual(files.map(sha), before);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp')), []);

  // 정상 재실행은 셋을 함께 바꾸고 서로 맞는다
  const again = await runFinishingRail({ planPath, outDir: out, skipAe: true, profile: 'delivery', cacheGuardOpts });
  const m = JSON.parse(fs.readFileSync(files[2], 'utf8'));
  assert.equal(m.files.deliveryMp4.sha256, sha(files[0]));
  assert.equal(m.files.abSheet.sha256, sha(files[1]));
  assert.equal(m.files.deliveryMp4.file, 'PULSE_마스터_납품.mp4');
  assert.equal(m.files.abSheet.file, AB_SHEET_NAME);
  assert.equal(again.manifest.readyForReview, true);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp')), []);
});

test('개인 경로 차단: 제목 · 컴프 이름의 개인 경로와 원본 MOV handler_name 표식이 납품 MP4와 매니페스트에 남지 않는다', async () => {
  const MARK = 'HANDLER_MARK_7f3c';
  const { dir, planPath, out } = railFixture('privacy', (p) => { p.title = 'C:\\Users\\someone\\비밀 제목'; p.comp.name = '/home/kim/PULSE'; return p; });
  // 원본 MOV 트랙 handler_name에 표식과 개인 경로를 심는다
  const marked = path.join(dir, 'marked.mov');
  ff(['-i', path.join(out, 'PULSE_마스터.mov'), '-map', '0', '-c', 'copy', '-metadata:s:v:0', `handler_name=${MARK} C:/Users/someone/x`, '-metadata:s:a:0', `handler_name=${MARK}_A /home/kim/y`, marked]);
  assert.ok(JSON.stringify(probeJson(marked, 'stream_tags=handler_name')).includes(MARK), '표식이 원본에 들어갔다');
  fs.copyFileSync(marked, path.join(out, 'PULSE_마스터.mov'));
  const r = await runFinishingRail({ planPath, outDir: out, skipAe: true, cacheGuardOpts: { tempDir: null, cacheDir: null } });
  const mp4 = fs.readFileSync(r.delivery.outPath);
  for (const needle of [MARK, 'someone', '/home/kim', 'SECRET_TITLE']) assert.equal(mp4.indexOf(needle), -1, `납품 MP4에 ${needle}가 남음`);
  const tags = probeJson(r.delivery.outPath, 'stream_tags=handler_name');
  assert.equal(tags.streams.find((x) => x.tags && x.tags.handler_name === 'VideoHandler') !== undefined, true, JSON.stringify(tags));
  const text = fs.readFileSync(r.manifestPath, 'utf8');
  assertNoPersonalPath(text);
  assert.ok(!text.includes(MARK) && !text.includes('someone') && !text.includes('/home/kim'));
  const m = JSON.parse(text);
  assert.equal(m.title, '~\\비밀 제목');
  assert.equal(m.comp.name, '~/PULSE');
});

// ───────────────────────────── 2차 보완 ─────────────────────────────
test('실패 정리: 이번 실행이 만든 스테이징만 지우고, pid가 들어간 기존 cut<pid>.tmp.mov 마스터 · 다른 파일은 지우지 않는다', async () => {
  const { planPath, out } = railFixture('owned');
  const keep = [`cut${process.pid}.tmp.mov`, `.x.${process.pid}.stage.keep`, `메모.tmp-${process.pid}`].map((n) => path.join(out, n));
  for (const k of keep) fs.writeFileSync(k, 'KEEP');
  await assert.rejects(runFinishingRail({ planPath, outDir: out, skipAe: true, rawSource: path.join(out, '없는원판.mp4'), cacheGuardOpts: { tempDir: null, cacheDir: null } }), /원판이 없습니다/);
  for (const k of keep) assert.equal(fs.readFileSync(k, 'utf8'), 'KEEP', `오삭제: ${path.basename(k)}`);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.endsWith('.stage.mp4') || n.endsWith('.stage.jpg') || n.startsWith(`${MANIFEST_NAME}.tmp`)), [], '이번 실행의 스테이징은 0건');
  const src = fs.readFileSync(new URL('../tools/vfx/마감레일.mjs', import.meta.url), 'utf8');
  assert.ok(!/readdirSync\(ctx\.outDir\)/.test(src), '실패 정리에서 출력 폴더를 나열하지 않는다');
});

test('경로 가림: 홈 밖 드라이브 경로(D:\\작업\\고객\\원본.mov)도 [PATH]로 가리고 URL은 그대로 둔다', () => {
  const s = scrubPaths('원본 없음: D:\\작업\\고객\\원본.mov 와 E:/납품/최종.mp4 그리고 C:\\Users\\someone\\a.png · https://frame.io/x');
  assert.ok(!s.includes('작업') && !s.includes('고객') && !s.includes('원본.mov') && !s.includes('납품/최종'), s);
  assert.equal((s.match(/\[PATH\]/g) || []).length, 2, s);
  assert.ok(s.includes('~\\a.png'), '사용자 폴더는 여전히 ~');
  assert.ok(s.includes('https://frame.io/x'), 'URL은 건드리지 않는다');
  const spaced = scrubPaths('경고: D:\\영상 작업\\고객A\\원본.mov 가 없습니다');
  assert.ok(!spaced.includes('영상') && !spaced.includes('고객A') && !spaced.includes('원본.mov') && spaced.includes('[PATH]'), spaced);
  assertNoPersonalPath(s);
  const m = buildDeliveryManifest({ plan: { title: 'D:\\고객사\\비밀.mov' }, comp: null, masterPath: null, delivery: null, abSheet: null, aeResult: { warnings: ['파일 없음: F:\\클라이언트\\logo.svg'] }, cacheReport: { status: 'ok' }, profile: 'delivery', timings: {} });
  const text = JSON.stringify(m);
  assert.ok(!text.includes('고객사') && !text.includes('클라이언트'), text);
});

test('--건너뛰기-AE: depth/mask 누락 같은 계획 경고가 매니페스트에 실려 검토 준비가 아니다', async () => {
  const dir = tmp('skipwarn');
  makePass(path.join(dir, 'pass'), { frames: 4, depthMask: false });
  const plan = samplePlan(); plan.texts = []; plan.effects.depthBlur.enabled = false; plan.output.file = 'M.mov';
  const planPath = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(plan));
  const out = path.join(dir, 'out'); fs.mkdirSync(out);
  makeMaster(path.join(out, 'M.mov'), { audio: false });
  const r = await runFinishingRail({ planPath, outDir: out, skipAe: true, cacheGuardOpts: { tempDir: null, cacheDir: null } });
  assert.equal(r.manifest.ae.skipped, true);
  assert.ok(r.manifest.ae.warnings.some((w) => /depth · mask/.test(w)), JSON.stringify(r.manifest.ae.warnings));
  assert.equal(r.manifest.readyForReview, false);
});

test('캐시 점검: 상위 폴더 권한 오류(EACCES/EPERM)는 없음으로 삼키지 않고 warn, ENOENT만 건너뛴다', () => {
  const ok = tmp('cache-stat-ok');
  const locked = path.join(ok, '잠김');
  const orig = fs.statSync;
  fs.statSync = function (p, ...rest) {
    if (path.resolve(String(p)) === path.resolve(locked)) { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e; }
    return orig.call(this, p, ...rest);
  };
  let r, onlyLocked, gone;
  try {
    r = checkAdobeCacheGuard({ tempDir: ok, cacheDir: null, mediaCacheDirs: [locked, path.join(ok, '없음')], warnMb: 200 });
    onlyLocked = checkAdobeCacheGuard({ tempDir: locked, cacheDir: null, mediaCacheDirs: [], warnMb: 200 });
    gone = checkAdobeCacheGuard({ tempDir: path.join(ok, '없음'), cacheDir: null, mediaCacheDirs: [], warnMb: 200 });
  } finally { fs.statSync = orig; }
  assert.equal(r.status, 'warn');
  assert.equal(r.unreadableCount, 1);
  assert.equal(onlyLocked.status, 'warn', '읽을 수 있는 폴더가 하나도 없어도 권한 오류면 warn');
  assert.equal(onlyLocked.unreadableCount, 1);
  assert.match(onlyLocked.message, /읽지 못해/);
  assert.equal(gone.status, 'ok');
  assert.equal(gone.unreadableCount, 0);
});

test('A/B 시트: 30fps 2프레임 영상도 마감 칸이 0초 · 1프레임(0.033초)에서 뽑혀 원판 PNG 2장과 짝이 맞는다', () => {
  const dir = tmp('short');
  const fin = path.join(dir, 'fin.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=30', '-frames:v', '2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', fin]);
  const pr = probeMedia(fin);
  assert.ok(Math.abs(pr.durationSec - 2 / 30) < 0.01, `길이 ${pr.durationSec}`);
  makePass(path.join(dir, 'pass'), { frames: 2, depthMask: false });
  const raws = ['frame_0001.png', 'frame_0002.png'].map((n) => path.join(dir, 'pass', 'beauty', n));
  const seen = [];
  const spy = (cmd, args, opts) => {
    const i = args.indexOf('-ss');
    if (i >= 0 && args.includes(path.resolve(fin))) seen.push(Number(args[i + 1]));
    return spawnSync(cmd, args, opts);
  };
  const s = buildAbCompareSheet(raws, fin, path.join(dir, 'ab.jpg'), { frameCount: 2, spawnImpl: spy });
  assert.deepEqual(s.finishedTimesSec, [0, 0.033]);
  assert.deepEqual(seen, [0, 0.033], '마감 영상 첫 · 마지막 프레임 시각에서만 뽑는다(폴백 없이)');
  assert.ok(s.bytes > 1000);
});

test('묶음 교체: 가운데 파일 rename이 실패하면 앞서 바꾼 파일까지 원래대로 되돌리고 .bak을 남기지 않는다', () => {
  const dir = tmp('group');
  const names = ['d.mp4', 'ab.jpg', 'm.json'];
  const pairs = names.map((n) => ({ src: path.join(dir, `.${n}.stage`), dst: path.join(dir, n) }));
  pairs.forEach((p, i) => { fs.writeFileSync(p.dst, `OLD${i}`); fs.writeFileSync(p.src, `NEW${i}`); });
  const eio = () => { const e = new Error('EIO: 디스크 오류'); e.code = 'EIO'; return e; };
  const renameImpl = (a, b) => { if (a === pairs[1].src) throw eio(); return fs.renameSync(a, b); };
  assert.throws(() => commitAtomicGroup(pairs, { renameImpl }), /EIO/);
  assert.deepEqual(names.map((n) => fs.readFileSync(path.join(dir, n), 'utf8')), ['OLD0', 'OLD1', 'OLD2'], '모두 원래 파일');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.bak-')), []);
  // 원래 없던 대상은 실패 뒤에 남지 않는다
  const fresh = ['n1', 'n2'].map((n) => ({ src: path.join(dir, `${n}.stage`), dst: path.join(dir, n) }));
  fresh.forEach((p) => fs.writeFileSync(p.src, 'N'));
  assert.throws(() => commitAtomicGroup(fresh, { renameImpl: (a, b) => { if (a === fresh[1].src) throw eio(); return fs.renameSync(a, b); } }), /EIO/);
  assert.equal(fs.existsSync(fresh[0].dst), false);
  // 성공하면 셋 다 새것이고 .bak이 없다
  pairs.forEach((p, i) => fs.writeFileSync(p.src, `NEW${i}`));
  assert.equal(commitAtomicGroup(pairs), 3);
  assert.deepEqual(names.map((n) => fs.readFileSync(path.join(dir, n), 'utf8')), ['NEW0', 'NEW1', 'NEW2']);
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.bak-')), []);
});

test('레일 묶음 교체: 시트 교체가 실패하면 납품 MP4까지 되돌려 매니페스트 해시와 실제 파일이 그대로 맞는다', async () => {
  const { planPath, out } = railFixture('railgroup');
  const cacheGuardOpts = { tempDir: null, cacheDir: null };
  await runFinishingRail({ planPath, outDir: out, skipAe: true, cacheGuardOpts });
  const files = [path.join(out, 'PULSE_마스터_납품.mp4'), path.join(out, AB_SHEET_NAME), path.join(out, MANIFEST_NAME)];
  const before = files.map(sha);
  const renameImpl = (a, b) => {
    if (path.resolve(b) === path.resolve(files[1]) && /\.stage\.jpg$/.test(a)) { const e = new Error('EIO: 시트 교체 실패'); e.code = 'EIO'; throw e; }
    return fs.renameSync(a, b);
  };
  await assert.rejects(runFinishingRail({ planPath, outDir: out, skipAe: true, profile: 'delivery', cacheGuardOpts, renameImpl }), /시트 교체 실패/);
  assert.deepEqual(files.map(sha), before, '납품 MP4 · 시트 · 매니페스트 모두 예전 그대로');
  assert.equal(JSON.parse(fs.readFileSync(files[2], 'utf8')).files.deliveryMp4.sha256, sha(files[0]));
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp') || n.includes('.bak-')), []);
});

test('레일: AE가 기존 마스터를 덮어쓴 뒤 레일이 실패하면 원래 마스터를 되돌린다', async () => {
  const { planPath, out } = railFixture('masterbak');
  const master = path.join(out, 'PULSE_마스터.mov');
  const origSha = sha(master);
  const fakeAe = async () => {
    assert.equal(fs.existsSync(master), false, 'AE 전에 기존 마스터를 비켜 둔다');
    makeMaster(master, { audio: false, W: 32, H: 56 });
    return { ok: true, warnings: [], ae: { output: master, warnings: [], buildSec: 1, renderSec: 1 } };
  };
  await assert.rejects(runFinishingRail({ planPath, outDir: out, rawSource: path.join(out, '없는원판.mp4'), assembleImpl: fakeAe, cacheGuardOpts: { tempDir: null, cacheDir: null } }), /원판이 없습니다/);
  assert.equal(sha(master), origSha, '원래 마스터 복구');
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('orig-master')), []);
  // AE가 마스터 없이 끝나도 복구
  await assert.rejects(runFinishingRail({ planPath, outDir: out, assembleImpl: async () => ({ ok: true, ae: null, warnings: [] }), cacheGuardOpts: { tempDir: null } }), /After Effects가 준비되지 않아/);
  assert.equal(sha(master), origSha);
  // 성공하면 새 마스터가 남고 백업은 지운다
  const r = await runFinishingRail({ planPath, outDir: out, assembleImpl: fakeAe, cacheGuardOpts: { tempDir: null, cacheDir: null } });
  assert.notEqual(sha(master), origSha);
  assert.equal(r.manifest.files.master.sha256, sha(master));
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('orig-master')), []);
});

// 12-07 v2 확인 검수 GC4: 출력 폴더 잠금은 tools/lib/OS잠금.js(SQLite OS 잠금)로 잡는다 — 실제 자식 프로세스가 같은 .lock.sqlite를 쥐게 해 본다.
const OS_LOCK_LIB = fileURLToPath(new URL('../tools/lib/OS잠금.js', import.meta.url));
const holdOsLock = (lockFile, holdMs) => new Promise((resolve, reject) => {
  const code = `const { OS잠금 } = require(${JSON.stringify(OS_LOCK_LIB)});
const h = OS잠금(${JSON.stringify(lockFile)}, { 기다림ms: 2000 });
if (h.busy) { process.stdout.write('busy\\n'); process.exit(3); }
process.stdout.write('held\\n');
setTimeout(() => { h.풀기(); process.exit(0); }, ${Number(holdMs)});`;
  const child = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '', err = '';
  const done = new Promise((res) => child.on('exit', (status) => res(status)));
  child.stderr.on('data', (d) => { err += d; });
  child.stdout.on('data', (d) => {
    out += d;
    if (out.includes('held\n')) resolve({ child, done });
    else if (out.includes('busy')) reject(new Error('자식이 잠금을 잡지 못함'));
  });
  child.on('error', reject);
  child.on('exit', (status) => { if (!out.includes('held\n')) reject(new Error(`자식 종료(${status}): ${err}`)); });
});

test('출력 폴더 잠금(OS잠금): 다른 프로세스가 쥐고 있으면 기다렸다가 놓는 즉시 잡는다', async () => {
  const dir = tmp('oslock-wait');
  const lockFile = path.join(dir, '.synk-commit.lock.sqlite');
  const { done } = await holdOsLock(lockFile, 400);
  const t0 = Date.now();
  let ran = false;
  const out = withDirLock(dir, () => { ran = true; return 7; }, { timeoutMs: 5000 });
  const waited = Date.now() - t0;
  assert.equal(out, 7);
  assert.equal(ran, true);
  assert.ok(waited >= 150, `쥔 쪽이 놓을 때까지 기다려야 한다(${waited}ms)`);
  assert.ok(waited < 4500, `놓은 뒤 바로 잡아야 한다(${waited}ms)`);
  assert.equal(await done, 0);
  // 끝나면 풀려 있다 — 기다림 없이 다시 잡힌다. 예전 .synk-commit.lock 파일은 만들지 않는다
  assert.equal(withDirLock(dir, () => 'again', { timeoutMs: 0 }), 'again');
  assert.equal(fs.existsSync(path.join(dir, '.synk-commit.lock')), false);
});

test('출력 폴더 잠금(OS잠금): timeoutMs보다 오래 쥐고 있으면 잠금 경로와 기다린 ms를 담아 멈춘다', async () => {
  const dir = tmp('oslock-timeout');
  const lockFile = path.join(dir, '.synk-commit.lock.sqlite');
  const { child, done } = await holdOsLock(lockFile, 4000);
  try {
    let ran = false;
    const t0 = Date.now();
    assert.throws(() => withDirLock(dir, () => { ran = true; }, { timeoutMs: 300 }), (e) => {
      assert.match(e.message, /잠금 대기 시간 초과/);
      assert.match(e.message, /\.synk-commit\.lock\.sqlite/);
      assert.match(e.message, /300ms/);
      return true;
    });
    assert.ok(Date.now() - t0 >= 200, '바로 포기하지 않고 timeoutMs만큼 기다린다');
    assert.equal(ran, false);
  } finally {
    child.kill();
    await done;
  }
  // 쥔 프로세스가 죽으면 커널이 잠금을 거둔다 — 낡은 잠금 회수 없이 바로 잡힌다
  assert.equal(withDirLock(dir, () => 'ok', { timeoutMs: 1000 }), 'ok');
});

test('출력 폴더 잠금(OS잠금): fn이 던져도 finally에서 풀고, commitAtomicGroup 결과에 잠금 파일이 섞이지 않는다', () => {
  const dir = tmp('oslock-throw');
  assert.throws(() => withDirLock(dir, () => { throw new Error('일부러'); }), /일부러/);
  assert.equal(withDirLock(dir, () => 'free', { timeoutMs: 0 }), 'free');
  const src = path.join(dir, 'a.stage');
  fs.writeFileSync(src, 'x');
  assert.equal(commitAtomicGroup([{ src, dst: path.join(dir, 'a.mp4') }]), 1);
  assert.deepEqual(fs.readdirSync(dir).filter((n) => !n.startsWith('.synk-commit.lock.sqlite')).sort(), ['a.mp4']);
});

// 12-07 v3 GD6 — 전환 기간: 구판 .synk-commit.lock을 살아 있는 pid가 쥐면 timeoutMs 안에서 기다리다 멈추고, 죽은 pid · 없는 파일이면 바로 들어간다
test('출력 폴더 잠금: 구판 .synk-commit.lock을 살아 있는 pid가 쥐면 기다리고, 죽은 pid · 없는 파일이면 바로 간다', () => {
  const dir = tmp('oslock-legacy');
  const legacy = path.join(dir, '.synk-commit.lock');
  fs.writeFileSync(legacy, `${process.ppid}\n`);
  let ran = false;
  const t0 = Date.now();
  assert.throws(() => withDirLock(dir, () => { ran = true; }, { timeoutMs: 200 }), /구판 실행/);
  assert.ok(Date.now() - t0 >= 150, '바로 포기하지 않고 timeoutMs만큼 기다린다');
  assert.equal(ran, false);
  // 새 잠금은 풀려 있다(구판 대기 실패여도 finally에서 놓는다)
  const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  fs.writeFileSync(legacy, `${Number(dead.stdout)}\n`);
  assert.equal(withDirLock(dir, () => 'dead', { timeoutMs: 0 }), 'dead');
  fs.rmSync(legacy, { force: true });
  assert.equal(withDirLock(dir, () => 'none', { timeoutMs: 0 }), 'none');
});
