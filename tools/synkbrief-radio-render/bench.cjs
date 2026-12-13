'use strict';
/**
 * Wave 1-B FFmpeg 필터그래프 기준선 vs Wave 2 Rust 파이프 렌더러 실측 비교.
 * - 60초(x264 · nvenc)와 15분(900초, 27,000프레임, nvenc)을 실제로 끝까지 렌더링한다.
 * - elapsedSec, fps, 45분(81,000프레임) 환산 소요 시간, AV 드리프트(ms), 최대 RSS를 출력한다.
 * - 측정 구간: 기준선은 FFmpeg 프로세스 전체 시간, Rust의 elapsedSec는 WAV 파형 · 계획 · 폰트 준비 뒤 렌더 구간,
 *   totalSec은 준비를 포함한 프로세스 안 전체 시간이다. 두 경로는 화면 구성(B-roll 수 · 인코더 설정)도 달라 작업량이 같지 않다.
 * - 프레임 수가 기대(초 × 30)와 다르거나 AV 드리프트가 ±34ms를 넘으면 기준선 · Rust 모두 실패로 끝난다.
 *
 * 사용: node tools/synkbrief-radio-render/bench.cjs [--skip-baseline] [--only-60]
 * 결과 JSON: .tmp/검수/rust-go-migration-plan-20261204/radio_bench.json
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { performance } = require('perf_hooks');

const crateDir = __dirname;
const repoRoot = path.resolve(crateDir, '..', '..');
const work = path.join(os.tmpdir(), 'synk-radio-bench');
const { cargoBuildEnv, releasePath } = require('../lib/cargo-artifact.cjs');
const radioExecutable = () => releasePath(crateDir, process.platform === 'win32' ? 'synk-radio-render.exe' : 'synk-radio-render');
const skipBaseline = process.argv.includes('--skip-baseline');
const only60 = process.argv.includes('--only-60');
// --only-60은 900초 기록이 든 radio_bench.json을 덮지 않게 따로 쓴다.
const outJson = path.join(repoRoot, '.tmp', '검수', 'rust-go-migration-plan-20261204', only60 ? 'radio_bench_only60.json' : 'radio_bench.json');
const FRAMES_45MIN = 45 * 60 * 30;

// 렌더 한 번의 시간 제한(900초 회차도 1~2분이면 끝나므로 넉넉히 30분).
const RUN_TIMEOUT_MS = 30 * 60 * 1000;
function run(cmd, args, timeout = RUN_TIMEOUT_MS) {
  const t0 = performance.now();
  const r = spawnSync(cmd, args, { env: cmd === 'cargo' ? cargoBuildEnv() : process.env, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26, timeout });
  const ms = performance.now() - t0;
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Error(`${cmd} 시간 초과(${timeout}ms)`);
  if (r.status !== 0) throw new Error(`${cmd} 실패(${r.status}): ${(r.stderr || '').slice(-1500)}`);
  return { ms, stdout: r.stdout, stderr: r.stderr };
}
const ff = (args) => run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', ...args]);

// 캐시된 WAV가 실제로 기대 길이인지 ffprobe로 확인한다(다르면 다시 만든다).
function wavSec(p) {
  try {
    const r = run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_entries', 'format=duration', '-of', 'json', p], 60_000);
    return Number(JSON.parse(r.stdout).format.duration);
  } catch {
    return NaN;
  }
}

function probe(mp4) {
  const r = run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_entries', 'stream=codec_type,duration,nb_frames', '-of', 'json', mp4]);
  const s = JSON.parse(r.stdout).streams;
  const v = s.find((x) => x.codec_type === 'video');
  const a = s.find((x) => x.codec_type === 'audio');
  return {
    videoSec: Number(v.duration),
    audioSec: Number(a.duration),
    videoFrames: Number(v.nb_frames),
    driftMs: +((Number(v.duration) - Number(a.duration)) * 1000).toFixed(2),
    // 판정은 반올림 전 원시값으로 한다(34.004ms가 34.00으로 통과하지 않게).
    rawDriftMs: (Number(v.duration) - Number(a.duration)) * 1000,
  };
}

// ---------- 공통 시험 자료(기준선과 같은 토론 음원) ----------
function assets() {
  fs.mkdirSync(work, { recursive: true });
  const a = {
    wav60: path.join(work, 'debate_60s.wav'),
    wav900: path.join(work, 'debate_900s.wav'),
    broll10: path.join(work, 'broll_10s.mp4'),
    clipShort: path.join(work, 'clip_4s.mp4'),
    clipLong: path.join(work, 'clip_9s.mp4'),
    still: path.join(work, 'still.png'),
  };
  const wav = (sec, out) => ff(['-f', 'lavfi', '-i',
    `aevalsrc=0.25*sin(2*PI*140*t)*lt(mod(t\\,8)\\,4)*(0.5+0.5*sin(2*PI*3*t))+0.25*sin(2*PI*260*t)*gte(mod(t\\,8)\\,4)*(0.5+0.5*sin(2*PI*4*t)):s=48000:d=${sec}:c=stereo`,
    '-c:a', 'pcm_s16le', out]);
  const ensureWav = (sec, out) => {
    if (fs.existsSync(out)) {
      const got = wavSec(out);
      if (Number.isFinite(got) && Math.abs(got - sec) < 0.001) return;
      console.log(`캐시 WAV ${path.basename(out)} 길이 ${got}s ≠ ${sec}s → 다시 만듭니다`);
    }
    wav(sec, out);
    const got = wavSec(out);
    if (!Number.isFinite(got) || Math.abs(got - sec) >= 0.001) throw new Error(`WAV 생성 길이 불일치 ${out}: ${got}s`);
  };
  ensureWav(60, a.wav60);
  if (!only60) ensureWav(900, a.wav900);
  if (!fs.existsSync(a.broll10)) ff(['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', a.broll10]);
  if (!fs.existsSync(a.clipShort)) ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', a.clipShort]);
  if (!fs.existsSync(a.clipLong)) ff(['-f', 'lavfi', '-i', 'mandelbrot=s=1280x720:r=30', '-t', '9', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', a.clipLong]);
  if (!fs.existsSync(a.still)) ff(['-f', 'lavfi', '-i', 'smptehdbars=s=1280x720', '-frames:v', '1', a.still]);
  return a;
}

// ---------- Wave 1-B 기준선: FFmpeg 필터그래프(showwaves + drawtext + overlay) ----------
const fontCandidates = ['C:/Windows/Fonts/malgunbd.ttf', 'C:/Windows/Fonts/malgun.ttf', '/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf'];
function baseline(a, sec, codec) {
  const fontPath = fontCandidates.find((p) => fs.existsSync(p));
  const fontEsc = fontPath.replace(/\\/g, '/').replace(/:/g, '\\:');
  const wav = sec === 60 ? a.wav60 : a.wav900;
  const out = path.join(work, `baseline_${sec}s_${codec}.mp4`);
  const fg = [
    `color=c=#0E1117:s=1920x1080:r=30:d=${sec}[bg]`,
    `[0:a]showwaves=s=1680x220:mode=cline:rate=30:colors=#F5C445[wave]`,
    `[bg][wave]overlay=(W-w)/2:430[v1]`,
    `[v1]drawtext=fontfile='${fontEsc}':text='SYNK 브리핑 · 2부 산업 충격 빅매치 토론':fontcolor=#F5C445:fontsize=40:x=96:y=72,` +
      `drawtext=fontfile='${fontEsc}':text='AI 에이전트 속도전인가, 빅테크 종속인가':fontcolor=#FFFFFF:fontsize=54:x=96:y=136,` +
      `drawtext=fontfile='${fontEsc}':text='진행자 1 (속도전) vs 진행자 2 (독자 생태계) · 출처\\: 과기정통부·SPRi':fontcolor=#A0AEC0:fontsize=30:x=96:y=968[v2]`,
    `[1:v]setpts=PTS-STARTPTS+15/TB[br]`,
    `[v2][br]overlay=320:240:enable='between(t,15,25)':eof_action=pass[vout]`,
  ].join(';');
  const enc = codec === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-b:v', '4M'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22'];
  const r = ff(['-protocol_whitelist', 'file,pipe', '-i', wav, '-protocol_whitelist', 'file,pipe', '-i', a.broll10, '-filter_complex', fg,
    '-map', '[vout]', '-map', '0:a', ...enc, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', out]);
  const p = probe(out);
  // fps는 실측 출력 프레임 수로 계산한다(기대와 다르면 main에서 실패 처리).
  const frames = p.videoFrames;
  const fps = frames / (r.ms / 1000);
  return { engine: 'wave1b-ffmpeg-filtergraph', label: `${sec}s-${codec}`, sec, frames, expectedFrames: sec * 30, encoder: codec, elapsedSec: +(r.ms / 1000).toFixed(2),
    totalSec: +(r.ms / 1000).toFixed(2), fps: +fps.toFixed(1), projected45MinSec: +(FRAMES_45MIN / fps).toFixed(1), driftMs: p.driftMs, rawDriftMs: p.rawDriftMs, videoFrames: p.videoFrames };
}

// ---------- Wave 2: Rust 파이프 렌더러 ----------
function rustManifest(a, sec) {
  const wav = sec === 60 ? a.wav60 : a.wav900;
  const corners = sec === 60 ? 2 : 6;
  const chapters = Array.from({ length: corners }, (_, i) => ({
    cornerIndex: i + 1,
    title: ['AI 에이전트 속도전인가, 빅테크 종속인가', '공공 데이터 개방, 어디까지 풀어야 하나', '오픈소스 모델과 국내 생태계', 'AI 기본법 시행 1년, 무엇이 달라졌나', '반도체 보조금 경쟁의 승자', '정리와 다음 주 예고'][i % 6],
    subtitle: '국내 기업은 오픈소스 에이전트로 독자 생태계를 만들 수 있을까',
    sideALabel: '속도전이 먼저다', sideBLabel: '독자 생태계가 먼저다',
    audioStartSec: Math.round((sec / corners) * i),
  }));
  const speakerSegments = [];
  for (let t = 0; t < sec; t += 8) {
    speakerSegments.push({ startSec: t, endSec: Math.min(t + 3.9, sec), speaker: 'host_left' });
    if (t + 4 < sec) speakerSegments.push({ startSec: t + 4, endSec: Math.min(t + 7.9, sec), speaker: (t / 8) % 7 === 6 ? 'host_shared' : 'host_right' });
  }
  const cueSheet = [];
  const step = sec === 60 ? 30 : 45;
  for (let t = 15, i = 0; t + 12 < sec; t += step, i++) {
    if (i % 2 === 0) {
      cueSheet.push({ id: `img-${i}`, startSec: t, durationSec: 10, tier: 1, layout: 'single_card', sourceBadge: '출처: 과학기술정보통신부 · 공공누리 제1유형',
        caption: '국내 AI 에이전트 도입률 비교', assets: [{ path: a.still, kind: 'image', label: '도입률 차트' }] });
    } else {
      cueSheet.push({ id: `vs-${i}`, startSec: t, durationSec: 12, tier: 1, layout: 'split_vs', sourceBadge: 'SYNK 실측 화면',
        caption: '같은 과제, 두 에이전트의 처리 방식', assets: [
          { path: a.clipShort, kind: 'video', shortClipPolicy: 'hold_last_frame', label: '에이전트 A' },
          { path: a.clipLong, kind: 'video', shortClipPolicy: 'loop', label: '에이전트 B' }] });
    }
  }
  // 2순위 인용 1건(10초 상한 확인용)
  cueSheet.push({ id: 'tier2-quote', startSec: sec === 60 ? 2 : 100, durationSec: 12, tier: 2, layout: 'single_card', sourceBadge: '출처: 공식 데모 · 제한 인용',
    assets: [{ path: a.broll10, kind: 'video', shortClipPolicy: 'hold_last_frame' }] });
  return { mode: '16x9', audioWavPath: wav, title: 'SYNK 브리핑 벤치마크 회차', chapters, speakerSegments, cueSheet };
}

function rust(a, sec, encoder, pipeFormat = 'yuv420p') {
  const m = path.join(work, `rust_${sec}s.json`);
  fs.writeFileSync(m, JSON.stringify(rustManifest(a, sec), null, 1));
  const out = path.join(work, `rust_${sec}s_${encoder}_${pipeFormat}.mp4`);
  const r = run(radioExecutable(), ['--manifest', m, '--out', out, '--encoder', encoder, '--pipe-format', pipeFormat]);
  const rep = JSON.parse(r.stdout);
  if (!rep.ok) throw new Error(`Rust 렌더 실패: ${rep.error}`);
  const p = probe(out);
  return { engine: 'wave2-rust-pipe', label: `${sec}s-${encoder}${pipeFormat === 'yuv420p' ? '' : '-' + pipeFormat}`, sec, frames: rep.frames, expectedFrames: sec * 30, encoder: rep.encoder,
    pipeFormat, elapsedSec: rep.elapsedSec, totalSec: rep.totalSec, fps: rep.fps, projected45MinSec: rep.projected45MinSec, driftMs: p.driftMs, rawDriftMs: p.rawDriftMs, rendererDriftMs: rep.driftMs,
    videoFrames: p.videoFrames, peakRssMb: rep.peakRssMb, baseBuilds: rep.baseBuilds, produceSec: rep.produceSec, backpressureWaitSec: rep.backpressureWaitSec };
}

function cpuBusyPercent() {
  const snap = () => os.cpus().map((c) => c.times);
  const a = snap();
  const until = Date.now() + 1000;
  while (Date.now() < until) { /* 1초 표본 */ }
  const b = snap();
  let busy = 0, total = 0;
  b.forEach((t, i) => {
    const d = (k) => t[k] - a[i][k];
    const tt = d('user') + d('nice') + d('sys') + d('idle') + d('irq');
    total += tt;
    busy += tt - d('idle');
  });
  return +((busy / total) * 100).toFixed(1);
}

function main() {
  run('cargo', ['build', '--release', '--locked', '--manifest-path', path.join(crateDir, 'Cargo.toml')], 15 * 60 * 1000);
  const a = assets();
  const env = { cpus: os.cpus().length, cpuModel: os.cpus()[0].model, cpuBusyBeforePercent: cpuBusyPercent() };
  console.log(`CPU ${env.cpuModel} × ${env.cpus} · 시작 전 다른 작업 점유 ${env.cpuBusyBeforePercent}%`);
  const plan = [
    ['rust', 60, 'x264'], ['rust', 60, 'nvenc'], ['rust', 60, 'nvenc', 'rgb24'],
    ['baseline', 60, 'x264'], ['baseline', 60, 'nvenc'],
  ];
  if (!only60) plan.push(['rust', 900, 'nvenc'], ['baseline', 900, 'nvenc']);
  const results = [];
  for (const [engine, sec, codec, pix] of plan) {
    if (engine === 'baseline' && skipBaseline) continue;
    process.stdout.write(`… ${engine} ${sec}s ${codec}${pix ? ' ' + pix : ''} `);
    const r = engine === 'rust' ? rust(a, sec, codec, pix) : baseline(a, sec, codec);
    results.push(r);
    console.log(`${r.fps}fps · ${r.elapsedSec}s${r.engine === 'wave2-rust-pipe' ? ' (준비 포함 ' + r.totalSec + 's)' : ''} · 45분 환산 ${r.projected45MinSec}s · 드리프트 ${r.driftMs}ms${r.peakRssMb ? ' · RSS ' + r.peakRssMb + 'MB' : ''}`);
  }
  env.cpuBusyAfterPercent = cpuBusyPercent();
  console.log('\n| 엔진 | 구간 | 인코더 | 렌더 구간(초) | 준비 포함 전체(초) | fps | 45분 환산(초) | 프레임 | AV 드리프트(ms) | 최대 RSS(MB) |');
  console.log('|---|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of results) {
    console.log(`| ${r.engine} | ${r.sec}s | ${r.encoder}${r.pipeFormat && r.pipeFormat !== 'yuv420p' ? ' (' + r.pipeFormat + ')' : ''} | ${r.elapsedSec} | ${r.totalSec ?? '-'} | ${r.fps} | ${r.projected45MinSec} | ${r.videoFrames}/${r.expectedFrames} | ${r.driftMs} | ${r.peakRssMb ?? '-'} |`);
  }
  // 기준선 · Rust 모두: 드리프트 ±34ms 초과 또는 프레임 수 불일치면 실패.
  const bad = results.filter((r) => !Number.isFinite(r.rawDriftMs) || Math.abs(r.rawDriftMs) > 34 || r.videoFrames !== r.expectedFrames || r.frames !== r.expectedFrames);
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify({ measuredAt: new Date().toISOString(), env, results }, null, 2));
  console.log(`\n결과 JSON: ${outJson}`);
  if (bad.length) {
    console.error(`AV 드리프트 ±34ms 초과 또는 프레임 수 불일치: ${bad.map((r) => `${r.engine}:${r.label}`).join(', ')}`);
    process.exit(1);
  }
}

main();
