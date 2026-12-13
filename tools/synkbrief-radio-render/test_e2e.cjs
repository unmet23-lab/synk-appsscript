'use strict';
/**
 * synk-radio-render 종단 시험.
 * - 60초 16:9(챕터 2개, 좌/우/공용 화자 전환, single_card 이미지, split_vs 길이 불일치 동영상, 2순위 누적 클램핑, 출처 배지)
 * - 15초 9:16 쇼츠(한국어 하드섭, 동영상 B-roll)
 * - `한글 경로 #1 %20` 폴더의 WAV + MP4 + WebP로 혼합 split_vs(1순위 WebP + 2순위 MP4) 렌더, 출력 MP4 픽셀 · ffprobe 동기 확인
 * - 2순위 권리 미확인 차단, 손상 · 0프레임 B-roll의 경로 · stderr 원인 보고
 * 를 실제로 렌더링하고 ffprobe로 해상도 · 30fps · 프레임 수 · AV 드리프트(±34ms)를 확인한다.
 * 대표 프레임 PNG는 .tmp/검수/rust-go-migration-plan-20261204/radio_frames/ 에 남긴다.
 *
 * 사용: node tools/synkbrief-radio-render/test_e2e.cjs [--encoder auto|nvenc|x264]
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const crateDir = __dirname;
const repoRoot = path.resolve(crateDir, '..', '..');
const work = path.join(os.tmpdir(), 'synk-radio-e2e');
const framesOut = path.join(repoRoot, '.tmp', '검수', 'rust-go-migration-plan-20261204', 'radio_frames');
const encoder = (process.argv.includes('--encoder') && process.argv[process.argv.indexOf('--encoder') + 1]) || 'auto';
const { cargoBuildEnv, releasePath } = require('../lib/cargo-artifact.cjs');
const radioExecutable = () => releasePath(crateDir, process.platform === 'win32' ? 'synk-radio-render.exe' : 'synk-radio-render');

function run(cmd, args, opts = {}) {
  // 실제 행이 나도 시험이 멈추지 않게 시간 제한을 건다(기본 120초).
  const r = spawnSync(cmd, args, { env: cmd === 'cargo' ? cargoBuildEnv() : process.env, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26, timeout: 120_000, ...opts });
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Error(`${cmd} ${args.slice(0, 6).join(' ')} … 시간 초과(${opts.timeout || 120_000}ms)`);
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${args.slice(0, 6).join(' ')} … 실패(${r.status}):\n${(r.stderr || '').slice(-2000)}\n${(r.stdout || '').slice(-2000)}`);
  }
  return r;
}
const ff = (args) => run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', ...args]);

function debateWav(sec, out) {
  // 0~4초 저음(140Hz) · 4~8초 고음(260Hz) 교대, 말소리처럼 음절 단위 변조
  ff(['-f', 'lavfi', '-i',
    `aevalsrc=0.3*sin(2*PI*140*t)*lt(mod(t\\,8)\\,3.8)*(0.35+0.65*abs(sin(2*PI*2.3*t)))+0.3*sin(2*PI*260*t)*gte(mod(t\\,8)\\,4)*lt(mod(t\\,8)\\,7.8)*(0.35+0.65*abs(sin(2*PI*3.1*t))):s=48000:d=${sec}:c=stereo`,
    '-c:a', 'pcm_s16le', out]);
}

function prepareAssets() {
  fs.mkdirSync(work, { recursive: true });
  const a = {
    wav60: path.join(work, 'debate_60s.wav'),
    wav15: path.join(work, 'debate_15s.wav'),
    still: path.join(work, 'chart_still.png'),
    clipShort: path.join(work, 'demo_short_3s.mp4'),
    clipLong: path.join(work, 'demo_long_8s.mp4'),
  };
  if (!fs.existsSync(a.wav60)) debateWav(60, a.wav60);
  if (!fs.existsSync(a.wav15)) debateWav(15, a.wav15);
  if (!fs.existsSync(a.still)) ff(['-f', 'lavfi', '-i', 'smptehdbars=s=1280x720', '-frames:v', '1', a.still]);
  if (!fs.existsSync(a.clipShort)) ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', a.clipShort]);
  if (!fs.existsSync(a.clipLong)) ff(['-f', 'lavfi', '-i', 'mandelbrot=s=1280x720:r=30', '-t', '8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', a.clipLong]);
  return a;
}

// 한글 · 공백 · # · % 가 든 폴더와 파일 이름. FFmpeg에는 렌더러가 `file:` + 글자 그대로의 경로로 넘긴다.
const KR_DIR = path.join(work, '한글 경로 #1 %20');
const WEBP_RGB = [224, 30, 200];
const MP4_RGB = [16, 192, 64];
function prepareKoreanAssets() {
  fs.mkdirSync(KR_DIR, { recursive: true });
  const k = {
    wav: path.join(KR_DIR, '토론 #1 %20.wav'),
    mp4: path.join(KR_DIR, '시연 #1 %20.mp4'),
    webp: path.join(KR_DIR, '차트 #1 %20.webp'),
    audioOnly: path.join(KR_DIR, '음성만 #1 %20.mp4'),
  };
  // 생성도 file: 출력으로 해 본다(접두사가 # · % 를 해석하면 이름이 달라져 아래 existsSync가 실패한다).
  if (!fs.existsSync(k.wav)) debateWav(30, 'file:' + k.wav);
  if (!fs.existsSync(k.mp4)) ff(['-f', 'lavfi', '-i', 'color=c=0x10C040:s=1280x720:r=30:d=4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', '-f', 'mp4', 'file:' + k.mp4]);
  if (!fs.existsSync(k.webp)) ff(['-f', 'lavfi', '-i', 'color=c=0xE01EC8:s=1280x720', '-frames:v', '1', '-c:v', 'libwebp', '-f', 'webp', 'file:' + k.webp]);
  if (!fs.existsSync(k.audioOnly)) ff(['-f', 'lavfi', '-i', 'sine=d=2', '-c:a', 'aac', '-f', 'mp4', 'file:' + k.audioOnly]);
  for (const p of Object.values(k)) if (!fs.existsSync(p)) throw new Error(`file: 출력이 글자 그대로의 이름으로 생기지 않음: ${p}`);
  return k;
}

function manifestKorean(k) {
  return {
    mode: '16x9',
    audioWavPath: k.wav,
    title: '한글 경로 #1 %20 시험',
    chapters: [{ cornerIndex: 1, title: '경로와 WebP, 혼합 비교 화면', subtitle: '1순위 WebP와 2순위 MP4를 한 화면에', sideALabel: '1순위', sideBLabel: '2순위', audioStartSec: 0 }],
    speakerSegments: speakerSegments(30, 99, 99),
    cueSheet: [
      // 혼합 split_vs: 왼쪽 1순위 WebP, 오른쪽 2순위 MP4(권리 확인). 큐는 2순위라 12초 → 10초.
      { id: 'kr-vs-mixed', startSec: 1, durationSec: 12, tier: 2, layout: 'split_vs', sourceBadge: '출처: SYNK 실측 / 출처: 공식 데모 · 제한 인용', rightsVerified: true,
        assets: [
          { path: path.basename(k.webp), kind: 'image', tier: 1, rightsVerified: true, label: '1순위 WebP' },
          { path: k.mp4, kind: 'video', tier: 2, rightsVerified: true, shortClipPolicy: 'loop', label: '2순위 MP4' }] },
      // 같은 2순위 MP4는 혼합 큐에서 누적 10초를 다 썼으니 제외된다.
      { id: 'kr-mp4-again', startSec: 14, durationSec: 4, tier: 2, layout: 'single_card', sourceBadge: '출처: 공식 데모',
        assets: [{ path: k.mp4, kind: 'video', tier: 2, rightsVerified: true }] },
      // 혼합 큐의 1순위 WebP는 2순위 누적에 묶이지 않아 1순위 단독 큐로 다시 써도 8초를 다 받는다.
      { id: 'kr-webp-t1', startSec: 19, durationSec: 8, tier: 1, layout: 'single_card', sourceBadge: '출처: SYNK 실측',
        assets: [{ path: k.webp, kind: 'image', tier: 1, rightsVerified: true }] },
    ],
    hardsubs: [],
    previewAtSec: [0.5, 6, 22],
  };
}

function speakerSegments(sec, sharedFrom, sharedTo) {
  const segs = [];
  for (let t = 0; t < sec; t += 8) {
    if (t >= sharedFrom && t < sharedTo) {
      segs.push({ startSec: t, endSec: Math.min(t + 8, sec), speaker: 'host_shared' });
      continue;
    }
    segs.push({ startSec: t, endSec: Math.min(t + 3.8, sec), speaker: 'host_left' });
    if (t + 4 < sec) segs.push({ startSec: t + 4, endSec: Math.min(t + 7.8, sec), speaker: 'host_right' });
  }
  return segs;
}

function manifest16x9(a) {
  return {
    mode: '16x9',
    audioWavPath: a.wav60,
    title: 'AI 에이전트 전쟁, 누가 이기나',
    brandLabel: 'SYNK 브리핑',
    chapters: [
      { cornerIndex: 1, title: 'AI 에이전트 속도전인가, 빅테크 종속인가', subtitle: '국내 기업은 오픈소스 에이전트로 독자 생태계를 만들 수 있을까', sideALabel: '속도전이 먼저다', sideBLabel: '독자 생태계가 먼저다', audioStartSec: 0 },
      { cornerIndex: 2, title: '공공 데이터 개방, 어디까지 풀어야 하나', subtitle: '공공누리 제1유형 확대와 개인정보 보호의 균형', sideALabel: '전면 개방', sideBLabel: '단계적 개방', audioStartSec: 30, jingleStartSec: 29 },
    ],
    speakerSegments: speakerSegments(60, 40, 48),
    cueSheet: [
      { id: 'still-chart', startSec: 10, durationSec: 8, tier: 1, layout: 'single_card', sourceBadge: '출처: 과학기술정보통신부 · 공공누리 제1유형',
        caption: '2026년 국내 AI 에이전트 도입률 비교', assets: [{ path: a.still, kind: 'image', label: '도입률 차트' }] },
      { id: 'vs-demo', startSec: 34, durationSec: 12, tier: 2, layout: 'split_vs', sourceBadge: '출처: 각 사 공식 데모 · 제한 인용',
        caption: '같은 과제, 두 에이전트의 처리 방식', assets: [
          { path: a.clipShort, kind: 'video', tier: 2, rightsVerified: true, shortClipPolicy: 'hold_last_frame', label: '에이전트 A (3초 클립)' },
          { path: a.clipLong, kind: 'video', tier: 2, rightsVerified: true, shortClipPolicy: 'loop', label: '에이전트 B (8초 클립)' }] },
      { id: 'vs-demo-repeat', startSec: 50, durationSec: 6, tier: 2, layout: 'single_card', sourceBadge: '출처: 각 사 공식 데모 · 제한 인용',
        assets: [{ path: a.clipLong, kind: 'video', tier: 2, rightsVerified: true, shortClipPolicy: 'loop' }] },
    ],
    hardsubs: [{ startSec: 0, endSec: 60, text: '16:9 본편에는 이 자막이 절대 구워지면 안 됩니다' }],
    previewAtSec: [2, 6, 14, 35, 41, 43, 47],
  };
}

function manifest9x16(a) {
  return {
    mode: '9x16',
    audioWavPath: a.wav15,
    title: 'SYNK 브리핑 쇼츠',
    chapters: [{ cornerIndex: 1, title: 'AI 에이전트 속도전인가, 빅테크 종속인가', subtitle: '오픈소스 에이전트로 독자 생태계가 가능할까', sideALabel: '속도전', sideBLabel: '독자 생태계', audioStartSec: 0 }],
    speakerSegments: speakerSegments(15, 99, 99),
    cueSheet: [
      { id: 'short-demo', startSec: 5, durationSec: 6, tier: 2, layout: 'single_card', sourceBadge: '출처: 공식 데모 · 제한 인용',
        assets: [{ path: a.clipShort, kind: 'video', tier: 2, rightsVerified: true, shortClipPolicy: 'hold_last_frame', label: '실제 시연 화면' }] },
    ],
    hardsubs: [
      { startSec: 0, endSec: 3.8, text: '지금 속도를 못 내면 시장은 이미 끝나 있어요.', speaker: 'host_left' },
      { startSec: 4, endSec: 7.8, text: '그런데 남의 플랫폼 위에서 달리면 결국 종속이잖아요.', speaker: 'host_right' },
      { startSec: 8, endSec: 11.8, text: '그래서 오픈소스 에이전트가 중간 해법이 될 수 있습니다.', speaker: 'host_left' },
      { startSec: 12, endSec: 15, text: '핵심은 데이터 주권을 누가 쥐느냐예요.', speaker: 'host_right' },
    ],
    previewAtSec: [8.5],
  };
}

function render(name, man, dir = work) {
  const mPath = path.join(dir, `${name}.json`);
  fs.writeFileSync(mPath, JSON.stringify(man, null, 2));
  const out = path.join(dir, `${name}.mp4`);
  const prev = path.join(dir, `${name}_frames`);
  fs.rmSync(prev, { recursive: true, force: true });
  const r = run(radioExecutable(), ['--manifest', mPath, '--out', out, '--encoder', encoder, '--preview-frames', prev]);
  const rep = JSON.parse(r.stdout);
  return { rep, out, prev, stderr: r.stderr };
}

// 렌더러가 실패해야 하는 명세: 0이 아닌 종료 코드와 stderr를 돌려준다.
function renderExpectFail(name, man, out) {
  const mPath = path.join(work, `${name}.json`);
  fs.writeFileSync(mPath, JSON.stringify(man, null, 2));
  return run(radioExecutable(), ['--manifest', mPath, '--out', out, '--encoder', 'x264', '--skip-ffprobe'], { allowFail: true });
}

// IHDR은 정상(헤더 확인 통과), IDAT은 zlib이 아닌 쓰레기 바이트인 PNG.
function pngHeaderOnlyCorrupt(w, h) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 2; // RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 97 + 13) % 251))), chunk('IEND', Buffer.alloc(0))]);
}

function previewPath(res, sec) {
  const f = Math.round(sec * 30);
  const n = fs.readdirSync(res.prev).find((x) => x.startsWith(`frame_${String(f).padStart(6, '0')}_`));
  return n ? path.join(res.prev, n) : null;
}

// PNG의 한 영역을 원시 바이트로 잘라 온다(gray면 밝기만).
function cropRaw(png, x, y, w, h, pixFmt = 'rgb24') {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-i', png,
    '-vf', `crop=${w}:${h}:${x}:${y},format=${pixFmt}`, '-f', 'rawvideo', 'pipe:1'], { windowsHide: true, maxBuffer: 1 << 26, timeout: 120_000 });
  if (r.status !== 0) throw new Error(`crop 실패: ${String(r.stderr).slice(-500)}`);
  return r.stdout;
}
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');

// 출력 MP4의 sec초 프레임에서 (x,y) 둘레 w×h 평균 RGB(입력은 file: 접두사로 연다).
function mp4AvgRgb(mp4, sec, x, y, w = 40, h = 40) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-ss', String(sec), '-i', 'file:' + mp4,
    '-frames:v', '1', '-vf', `crop=${w}:${h}:${x - w / 2}:${y - h / 2},format=rgb24`, '-f', 'rawvideo', 'pipe:1'], { windowsHide: true, maxBuffer: 1 << 26, timeout: 120_000 });
  if (r.status !== 0 || r.stdout.length !== w * h * 3) throw new Error(`출력 프레임 추출 실패: ${String(r.stderr).slice(-500)}`);
  const s = [0, 0, 0];
  for (let i = 0; i < r.stdout.length; i += 3) for (let k = 0; k < 3; k++) s[k] += r.stdout[i + k];
  return s.map((v) => Math.round(v / (w * h)));
}
const nearRgb = (c, want, tol = 40) => c.every((v, i) => Math.abs(v - want[i]) <= tol);

function probe(out) {
  const r = run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,duration,nb_frames', '-of', 'json', out]);
  const s = JSON.parse(r.stdout).streams;
  return { v: s.find((x) => x.codec_type === 'video'), a: s.find((x) => x.codec_type === 'audio') };
}

let failures = 0;
function check(cond, msg) {
  console.log(`${cond ? '  통과' : '  실패'} · ${msg}`);
  if (!cond) failures++;
}

function verify(label, res, w, h, expFrames) {
  const { v, a } = probe(res.out);
  const drift = (Number(v.duration) - Number(a.duration)) * 1000;
  console.log(`\n[${label}] ${res.out}`);
  check(v.width === w && v.height === h, `해상도 ${v.width}x${v.height}`);
  check(v.r_frame_rate === '30/1', `프레임레이트 ${v.r_frame_rate}`);
  check(Number(v.nb_frames) === expFrames && res.rep.frames === expFrames, `프레임 수 ${v.nb_frames} (기대 ${expFrames})`);
  check(Math.abs(drift) <= 34, `AV 드리프트 ${drift.toFixed(2)}ms (영상 ${v.duration}s · 음성 ${a.duration}s)`);
  check(res.rep.ok === true && Math.abs(res.rep.driftMs) <= 34, `렌더러 자체 드리프트 보고 ${res.rep.driftMs}ms`);
  console.log(`  렌더 ${res.rep.elapsedSec}s · ${res.rep.fps}fps · 45분 환산 ${res.rep.projected45MinSec}s · ${res.rep.encoder} · 베이스 재생성 ${res.rep.baseBuilds}회 · 최대 RSS ${res.rep.peakRssMb}MB`);
}

function main() {
  console.log('빌드: cargo build --release --locked');
  run('cargo', ['build', '--release', '--locked', '--manifest-path', path.join(crateDir, 'Cargo.toml')], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 900_000 });
  const a = prepareAssets();

  const land = render('e2e_16x9_60s', manifest16x9(a));
  verify('16:9 60초', land, 1920, 1080, 1800);
  const cues = Object.fromEntries(land.rep.cues.map((c) => [c.id, c.durationSec]));
  check(cues['still-chart'] === 8, `1순위 이미지 큐 8초 유지 (${cues['still-chart']})`);
  check(cues['vs-demo'] === 10, `2순위 split_vs 12초 → 10초 클램핑 (${cues['vs-demo']})`);
  check(!('vs-demo-repeat' in cues), `같은 2순위 자산 재등장은 누적 10초 소진으로 제외 (${JSON.stringify(cues)})`);
  check(land.rep.warnings.some((w) => w.includes('hardsubs')), '16:9 하드섭 무시 경고');
  check(land.rep.fonts[0].includes('SUIT-ExtraBold'), `SUIT 폰트 사용 (${land.rep.fonts[0]})`);

  // split_vs: 오른쪽(8초, loop)은 42초에 처음 되감기므로 43초 화면은 35초 화면과 같아야 하고, 41초와는 달라야 한다.
  // 왼쪽(3초, hold_last_frame)은 37초부터 마지막 프레임을 유지한다.
  const [p35, p41, p43] = [35, 41, 43].map((t) => previewPath(land, t));
  check(p35 && p41 && p43, 'split_vs 미리보기 35 · 41 · 43초');
  if (p35 && p41 && p43) {
    const right = (p) => md5(cropRaw(p, 980, 220, 840, 460));
    const left = (p) => md5(cropRaw(p, 100, 220, 840, 460));
    check(right(p43) === right(p35), 'split_vs 오른쪽 loop: 43초 화면 = 35초 화면(42초에 되감김)');
    check(right(p43) !== right(p41), 'split_vs 오른쪽: 41초와 43초는 다른 프레임');
    check(left(p41) === left(p43), 'split_vs 왼쪽 hold_last_frame: 41초 = 43초');
  }

  const port = render('e2e_9x16_15s', manifest9x16(a));
  verify('9:16 15초', port, 1080, 1920, 450);
  // 9:16 자막 상자(60,1280 960x390) 안에 실제 밝은 글자 픽셀이 있어야 한다(상자 배경은 #0A0D12).
  const subPng = previewPath(port, 8.5);
  if (subPng) {
    const g = cropRaw(subPng, 60, 1280, 960, 390, 'gray');
    let bright = 0;
    for (const v of g) if (v >= 200) bright++;
    check(bright >= 3000, `9:16 자막 상자 밝은 글자 픽셀 ${bright}개(기준 3000 이상)`);
  }

  // 한글 · 공백 · # · % 경로: WAV + MP4 + WebP, 혼합 split_vs, 출력 MP4 픽셀과 ffprobe 동기.
  const k = prepareKoreanAssets();
  for (const p of [k.wav, k.mp4, k.webp]) {
    const r = run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', 'file:' + p], { allowFail: true });
    check(r.status === 0 && r.stdout.trim().length > 0, `ffprobe file: 접두사로 글자 그대로 열림: ${path.basename(p)} (${r.stdout.trim().replace(/\s+/g, ',')})`);
  }
  const kr = render('출력 #1 %20', manifestKorean(k), KR_DIR);
  check(fs.existsSync(path.join(KR_DIR, '출력 #1 %20.mp4')), `출력 MP4가 한글 · # · % 이름 그대로 생김 (${kr.out})`);
  verify('한글 경로 #1 %20 · 16:9 30초', kr, 1920, 1080, 900);
  const kcues = Object.fromEntries(kr.rep.cues.map((c) => [c.id, c]));
  check(kcues['kr-vs-mixed']?.tier === 2 && kcues['kr-vs-mixed']?.durationSec === 10, `혼합 split_vs는 2순위 10초 (${JSON.stringify(kcues['kr-vs-mixed'])})`);
  check(!('kr-mp4-again' in kcues), '혼합 큐에서 2순위 MP4 누적 10초 소진 → 재등장 제외');
  check(kcues['kr-webp-t1']?.tier === 1 && kcues['kr-webp-t1']?.durationSec === 8, `혼합 큐의 1순위 WebP는 2순위 누적에 묶이지 않음 → 8초 유지 (${JSON.stringify(kcues['kr-webp-t1'])})`);
  const [l6, r6, l05, w22] = [mp4AvgRgb(kr.out, 6, 520, 450), mp4AvgRgb(kr.out, 6, 1400, 450), mp4AvgRgb(kr.out, 0.5, 520, 450), mp4AvgRgb(kr.out, 22, 960, 450)];
  check(nearRgb(l6, WEBP_RGB), `출력 MP4 6초 왼쪽 = WebP 색 ${l6} (기대 ${WEBP_RGB})`);
  check(nearRgb(r6, MP4_RGB), `출력 MP4 6초 오른쪽 = MP4 B-roll 색 ${r6} (기대 ${MP4_RGB})`);
  check(!nearRgb(l05, WEBP_RGB), `출력 MP4 0.5초(큐 전)에는 WebP 없음 ${l05}`);
  check(nearRgb(w22, WEBP_RGB), `출력 MP4 22초 single_card = WebP 색 ${w22}`);

  // 같은 파일을 1순위와 2순위로 섞어 적으면 렌더 전에 막는다.
  const tierConflict = manifestKorean(k);
  tierConflict.cueSheet[0].assets[0].path = k.webp;
  tierConflict.cueSheet[2].tier = 2;
  tierConflict.cueSheet[2].assets[0].tier = 2;
  const conflictOut = path.join(KR_DIR, 'tier_conflict_blocked.mp4');
  fs.rmSync(conflictOut, { force: true });
  const conflictRes = renderExpectFail('e2e_tier_conflict', tierConflict, conflictOut);
  check(conflictRes.status !== 0 && /중복 지정/.test(conflictRes.stderr) && !fs.existsSync(conflictOut),
    `동일 파일 1·2순위 중복 지정 → 종료 코드 ${conflictRes.status}`);

  // 2순위 권리 미확인(자산 · 큐 모두 rightsVerified 없음 또는 false)은 렌더 전에 막는다.
  for (const [label, mut] of [['명시 없음', (a) => { delete a.rightsVerified; }], ['false', (a) => { a.rightsVerified = false; }]]) {
    const man = manifestKorean(k);
    delete man.cueSheet[0].rightsVerified;
    man.cueSheet[0].assets[0].path = k.webp; // 명세가 work 폴더에 놓이므로 절대 경로로(권리 검사까지 닿게)
    mut(man.cueSheet[0].assets[1]);
    const rightsOut = path.join(KR_DIR, `rights_blocked_${label === 'false' ? 'false' : 'missing'}.mp4`);
    fs.rmSync(rightsOut, { force: true });
    const res = renderExpectFail(`e2e_rights_${label === 'false' ? 'false' : 'missing'}`, man, rightsOut);
    check(res.status !== 0 && /rightsVerified/.test(res.stderr) && res.stderr.includes('시연 #1 %20.mp4') && !fs.existsSync(rightsOut),
      `2순위 권리 ${label} → 종료 코드 ${res.status}, ${(res.stderr.match(/[^\n]*rightsVerified[^\n]*/) || ['문구 없음'])[0].slice(0, 120)}`);
  }

  // 0프레임 B-roll(영상 스트림 없는 MP4, 한글 경로): 경로와 FFmpeg stderr 원인이 오류에 남는다.
  const zeroMan = manifest9x16(a);
  zeroMan.cueSheet[0].assets[0].path = k.audioOnly;
  const zero = renderExpectFail('e2e_zero_frame_broll', zeroMan, path.join(work, 'e2e_zero_frame_broll.mp4'));
  const zeroLine = (zero.stderr.match(/B-roll 디코더 실패[^\n]*/) || [''])[0];
  check(zero.status !== 0 && zeroLine.includes(k.audioOnly) && !zeroLine.includes('(stderr 없음)') && zeroLine.split(k.audioOnly + ':')[1]?.trim().length > 0,
    `0프레임 B-roll → 종료 코드 ${zero.status}, ${zeroLine.slice(0, 200)}`);

  // 음성 시험 1: 손상된 B-roll MP4는 대체 화면으로 넘기지 않고 렌더 전체가 실패해야 한다.
  const corrupt = path.join(work, 'corrupt_broll.mp4');
  fs.writeFileSync(corrupt, Buffer.concat([Buffer.from('\x00\x00\x00ftypmp42\x00\x00\x00\x00mp42isom', 'latin1'), crypto.randomBytes(8192)]));
  const badMan = manifest9x16(a);
  badMan.cueSheet[0].assets[0].path = corrupt;
  const bad = renderExpectFail('e2e_corrupt_broll', badMan, path.join(work, 'e2e_corrupt_broll.mp4'));
  const badLine = (bad.stderr.match(/B-roll 디코더 실패[^\n]*/) || [''])[0];
  check(bad.status !== 0 && badLine.includes(corrupt) && !badLine.includes('(stderr 없음)'), `손상된 B-roll → 종료 코드 ${bad.status}, 경로 · stderr 원인 포함: ${badLine.slice(0, 200) || '오류 문구 없음'}`);

  // 음성 시험 2: --out 이 B-roll 원본과 같으면 인코더를 띄우기 전에 거절하고 원본을 지킨다.
  const before = md5(fs.readFileSync(a.clipShort));
  const clash = renderExpectFail('e2e_out_clash', manifest9x16(a), a.clipShort);
  check(clash.status !== 0 && /덮어쓰기 방지/.test(clash.stderr) && md5(fs.readFileSync(a.clipShort)) === before, `--out = B-roll 원본 → 종료 코드 ${clash.status}, 원본 보존`);

  // 음성 시험 3: 기존 유효 out.mp4가 있을 때, 헤더만 정상이고 픽셀이 깨진 PNG를 3초 큐에 넣어 재렌더하면
  // 종료 코드 2로 실패하고 기존 out.mp4는 1바이트도 바뀌지 않으며 임시 파일도 남지 않는다.
  const badPng = path.join(work, 'header_ok_pixels_broken.png');
  fs.writeFileSync(badPng, pngHeaderOnlyCorrupt(320, 180));
  const keepOut = path.join(work, 'e2e_keep_existing.mp4');
  fs.copyFileSync(land.out, keepOut);
  const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  const keepSha = sha(keepOut);
  const keepMan = manifest16x9(a);
  keepMan.cueSheet[0] = { id: 'broken-still', startSec: 3, durationSec: 4, tier: 1, layout: 'single_card', sourceBadge: '출처: 시험',
    assets: [{ path: badPng, kind: 'image' }] };
  const kmPath = path.join(work, 'e2e_keep_existing.json');
  fs.writeFileSync(kmPath, JSON.stringify(keepMan, null, 2));
  const keep = run(radioExecutable(), ['--manifest', kmPath, '--out', keepOut, '--encoder', encoder], { allowFail: true });
  const leftovers = fs.readdirSync(work).filter((n) => n.includes('.synk-tmp-'));
  check(keep.status === 2 && /이미지 디코딩 실패/.test(keep.stderr) && sha(keepOut) === keepSha && leftovers.length === 0,
    `깨진 PNG 재렌더 → 종료 코드 ${keep.status}, 기존 out.mp4 SHA-256 ${sha(keepOut) === keepSha ? '보존' : '바뀜'}, 임시 파일 ${leftovers.length}개`);

  fs.mkdirSync(framesOut, { recursive: true });
  const pick = [
    [land, 2, '16x9_1_dual_wave_left.png'],
    [land, 6, '16x9_2_dual_wave_right.png'],
    [land, 14, '16x9_3_single_card_broll.png'],
    [land, 41, '16x9_4_split_vs.png'],
    [land, 43, '16x9_4b_split_vs_loop.png'],
    [land, 47, '16x9_5_shared_wave_chapter2.png'],
    [port, 8.5, '9x16_1_shorts_hardsub.png'],
  ];
  const saved = [];
  for (const [res, sec, name] of pick) {
    const f = Math.round(sec * 30);
    const src = fs.readdirSync(res.prev).find((n) => n.startsWith(`frame_${String(f).padStart(6, '0')}_`));
    check(!!src, `미리보기 프레임 ${name} (frame ${f})`);
    if (src) {
      const dst = path.join(framesOut, name);
      fs.copyFileSync(path.join(res.prev, src), dst);
      saved.push(dst);
    }
  }
  console.log('\n대표 프레임:');
  for (const s of saved) console.log('  ' + s);
  if (failures) {
    console.error(`\n실패 ${failures}건`);
    process.exit(1);
  }
  console.log('\n종단 시험 통과');
}

main();
