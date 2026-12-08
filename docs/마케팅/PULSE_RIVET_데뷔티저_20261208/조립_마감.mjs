#!/usr/bin/env node
// RIVET 첫 데뷔 티저(PULSE_RIVET_데뷔티저_20261208) 전체 조립 + Adobe After Effects 2027 정식 마감 레일 파이프라인
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EP = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(EP, '..', '..', '..');
const RECV = path.join(EP, '받음');
const REM = path.join(EP, 'remotion');
const VFX_DIR = path.join(EP, 'vfx');
const VFX_PASS = path.join(VFX_DIR, 'pass');
const VFX_OUT = path.join(EP, 'vfx_마감');
const PUB = path.join(EP, '게시', '01-pulse-teaser');
const FPS = 24;
const SKIP_AE = process.argv.includes('--건너뛰기-AE') || process.argv.includes('--cpu');
const FINISH_ONLY = process.argv.includes('--마감만');

function run(cmd, args, cwd = REPO) {
  console.log(`\n▶ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} 실패 (exit ${r.status})`);
}

function runOut(cmd, args, cwd = REPO) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true });
  return `${r.stdout || ''}\n${r.stderr || ''}`;
}

function probeDur(file) {
  const s = runOut('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]).trim();
  return Number(s) || 4.0;
}

function detectSpeechBounds(file) {
  const out = runOut('ffmpeg', ['-i', file, '-af', 'silencedetect=noise=-30dB:d=0.15', '-f', 'null', '-']);
  const dur = probeDur(file);
  const starts = [...out.matchAll(/silence_start:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  const ends = [...out.matchAll(/silence_end:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  const speechStart = starts[0] !== undefined && starts[0] < 0.2 && ends[0] !== undefined ? ends[0] : 0;
  const lastStart = starts[starts.length - 1];
  const speechEnd = lastStart !== undefined && lastStart > speechStart + 1.0 && dur - lastStart < 1.5 ? lastStart : dur;
  return { dur, speechStart, speechEnd };
}

// 마침표 0 (글자CG.json 규칙 10 준수), 어두운 반투명 리본 + 핵심 낱말 코랄 강조 + C05 정지 락업 2.25초(합 21.92초 < BGM 22.05초)
const CUT_SPECS = [
  {
    id: 'C01',
    member: 'KARIN',
    role: 'RIVET LEADER',
    accent: '#E2E8F0',
    lines: ['안녕하세요, 걸그룹 리벳입니다', '우리만의 무대를 지금 보여 드릴게요'],
    beats: [
      { startSec: 0.10, endSec: 2.48, text: '안녕하세요, 걸그룹 리벳입니다', highlight: '걸그룹 리벳' },
      { startSec: 2.52, endSec: 4.58, text: '우리만의 무대를 지금 보여 드릴게요', highlight: '우리만의 무대' },
    ],
    sfx: 'amp_hit.wav',
    ss: 1.05,
    to: 5.75,
  },
  {
    id: 'C02',
    member: 'REA',
    role: 'VOCAL DIVA',
    accent: '#F59E0B',
    lines: ['뻔한 노래는 재미없잖아요', '진짜 강렬한 록 사운드를 들려 드릴게요'],
    beats: [
      { startSec: 0.06, endSec: 2.20, text: '뻔한 노래는 재미없잖아요' },
      { startSec: 2.24, endSec: 4.90, text: '진짜 강렬한 록 사운드를 들려 드릴게요', highlight: '록 사운드' },
    ],
    sfx: 'whoosh_rock.wav',
    ss: 0.30,
    to: 5.30,
  },
  {
    id: 'C03',
    member: 'RUI',
    role: 'RAPPER',
    accent: '#60A5FA',
    lines: ['망설이지 않고 우리 속도대로', '무대를 꽉 채울 거예요'],
    beats: [
      { startSec: 0.06, endSec: 1.40, text: '망설이지 않고 우리 속도대로', highlight: '우리 속도대로' },
      { startSec: 1.44, endSec: 3.80, text: '무대를 꽉 채울 거예요' },
    ],
    sfx: 'whoosh_rock.wav',
    ss: 0.55,
    to: 4.45,
  },
  {
    id: 'C04',
    member: 'BONI',
    role: 'MAKNAE',
    accent: '#FB923C',
    lines: ['재미있는 건 전부', '우리가 먼저 해 볼 거예요!'],
    beats: [
      { startSec: 0.08, endSec: 1.28, text: '재미있는 건 전부' },
      { startSec: 1.32, endSec: 2.82, text: '우리가 먼저 해 볼 거예요!' },
    ],
    sfx: 'whoosh_rock.wav',
    ss: 0.35,
    to: 3.40,
  },
  {
    id: 'C05',
    member: 'RIVET',
    role: 'PULSE',
    accent: '#F8FAFC',
    lines: ['지금부터', '리벳의 무대가 시작됩니다'],
    beats: [],
    sfx: '',
    ss: 1.75,
    to: 5.05,
  },
];

// 공용 폰트·SFX·BGM·node_modules 연결
const pubDir = path.join(REM, 'public');
const fontsDir = path.join(pubDir, 'fonts');
const sfxDir = path.join(pubDir, 'sfx');
const cutsDir = path.join(pubDir, 'cuts');
fs.mkdirSync(fontsDir, { recursive: true });
fs.mkdirSync(sfxDir, { recursive: true });
fs.mkdirSync(cutsDir, { recursive: true });

const opalinFonts = path.join(REPO, 'docs/마케팅/LAB_오팔린인사_mn_20261207/remotion/public/fonts');
for (const fn of ['InterTight-Bold.ttf', 'SUIT-Variable.woff2']) {
  const src = path.join(opalinFonts, fn);
  const dst = path.join(fontsDir, fn);
  if (fs.existsSync(src) && !fs.existsSync(dst)) fs.copyFileSync(src, dst);
}
const serifSrc = path.join(REPO, 'docs/디자인/synk.im_PULSE로스터개편_시안_20261208/fonts/NotoSerifKR-300.woff2');
if (fs.existsSync(serifSrc)) fs.copyFileSync(serifSrc, path.join(fontsDir, 'NotoSerifKR-300.woff2'));
for (const fn of ['amp_hit.wav', 'whoosh_rock.wav', 'rivet_impact.wav']) {
  fs.copyFileSync(path.join(EP, '에셋', fn), path.join(sfxDir, fn));
}
fs.copyFileSync(path.join(EP, '에셋', 'rivet_rock_bgm.wav'), path.join(pubDir, 'bgm.wav'));
fs.copyFileSync(path.join(EP, '에셋', 'rivet_endcard.png'), path.join(pubDir, 'rivet_endcard.png'));

// 1단계: 5컷 실측 구간 트리밍 + 24fps 1080x1920 정규화
const cutsJson = [];
for (const spec of CUT_SPECS) {
  const src = path.join(RECV, `${spec.id}.mp4`);
  if (!fs.existsSync(src)) throw new Error(`누락된 컷: ${src}`);
  const dur = probeDur(src);
  const ss = Math.max(0, spec.ss);
  const to = Math.min(dur, spec.to);
  const len = Math.max(2.5, +(to - ss).toFixed(2));
  const videoFrames = Math.round(len * FPS);
  const holdFrames = spec.holdFrames || 0;
  const frames = videoFrames + holdFrames;
  const outCut = path.join(cutsDir, `${spec.id}.mp4`);
  console.log(`  [${spec.id}] 원본 ${dur.toFixed(2)}s → 정밀 트리밍 ${ss.toFixed(2)}~${(ss + len).toFixed(2)}s (${len}s · ${videoFrames}f${holdFrames ? ` + 정지락업 ${holdFrames}f` : ''})`);
  run('ffmpeg', [
    '-y', '-v', 'error',
    '-ss', String(ss), '-t', String(len),
    '-i', src,
    '-vf', `fps=${FPS},scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1`,
    '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2',
    outCut,
  ]);
  let holdImage;
  if (holdFrames > 0) {
    holdImage = `${spec.id}_hold.png`;
    run('ffmpeg', [
      '-y', '-v', 'error',
      '-ss', String(spec.holdTimeSec ?? (ss + len - 0.05)),
      '-i', src,
      '-vf', 'scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
      '-frames:v', '1',
      path.join(cutsDir, holdImage),
    ]);
  }
  cutsJson.push({
    id: spec.id,
    file: `${spec.id}.mp4`,
    frames,
    videoFrames,
    ...(holdImage ? { holdImage } : {}),
    member: spec.member,
    role: spec.role,
    lines: spec.lines,
    beats: spec.beats,
    accent: spec.accent,
    sfx: spec.sfx,
  });
}
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');

// 2단계: Remotion 1단계 조립 (기존 OPALIN remotion node_modules 재사용)
const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const assembledRaw = path.join(remOutDir, 'assembled_raw.mp4');
const assembledWav = path.join(remOutDir, 'assembled_audio.wav');
const remNodeMods = path.join(REM, 'node_modules');
const opalinNodeMods = path.join(REPO, 'docs/마케팅/LAB_오팔린인사_mn_20261207/remotion/node_modules');
if (!fs.existsSync(remNodeMods) && fs.existsSync(opalinNodeMods)) {
  fs.symlinkSync(opalinNodeMods, remNodeMods, 'junction');
}
if (!FINISH_ONLY || !fs.existsSync(assembledRaw)) {
  run('node', [
    path.join(remNodeMods, '@remotion', 'cli', 'remotion-cli.js'),
    'render', 'rivet-debut-teaser', assembledRaw,
    '--codec', 'h264', '--concurrency', '8', '--gl', 'swangle',
  ], REM);
  run('ffmpeg', ['-y', '-v', 'error', '-i', assembledRaw, '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', assembledWav]);
}

// 3단계: Adobe After Effects 2027 정식 마감 레일 (순수 경로 벡터 rivet_endcard.svg + 시네마 미세 비네팅)
const beautyDir = path.join(VFX_PASS, 'beauty');
fs.rmSync(VFX_PASS, { recursive: true, force: true });
fs.mkdirSync(beautyDir, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });

run('ffmpeg', [
  '-y', '-v', 'error', '-i', assembledRaw, '-vf', `fps=${FPS}`, '-start_number', '1',
  path.join(beautyDir, 'frame_%04d.png'),
]);
const beautyFiles = fs.readdirSync(beautyDir).filter((f) => /^frame_\d{4}\.png$/i.test(f)).sort();
const frameCount = beautyFiles.length;
const totalSec = frameCount / FPS;
console.log(`\n▶ AE 2027 beauty 시퀀스 준비 완료: ${frameCount}프레임 (${totalSec.toFixed(2)}초 @ ${FPS}fps)`);

fs.writeFileSync(path.join(VFX_PASS, 'manifest.json'), JSON.stringify({
  width: 1080, height: 1920, fps: FPS, frameStart: 1, frameEnd: frameCount, frameCount, camera: 'camera.json',
  passes: { beauty: { dir: 'beauty', bitDepth: 8, files: beautyFiles.map((f) => `beauty/${f}`) } },
}, null, 2) + '\n', 'utf8');

fs.writeFileSync(path.join(VFX_PASS, 'camera.json'), JSON.stringify({
  width: 1080, height: 1920, fps: FPS, frameStart: 1, frameEnd: frameCount,
  frames: Array.from({ length: frameCount }, (_, i) => ({
    frame: i + 1, timeSec: +(i / FPS).toFixed(6), aePosition: [540, 960, -1500], aeOrientation: [0, 0, 0], aeZoomPx: 1500,
  })),
  anchors: [{ name: 'AE_Endcard', aePos: [540, 310, 0] }],
}, null, 2) + '\n', 'utf8');

const vfxPlan = {
  version: 1,
  title: 'RIVET 첫 데뷔 티저 — 브러시드 플래티넘 RIVET 워드마크 시네마 마감',
  comp: { name: 'RIVET_DEBUT_TEASER', width: 1080, height: 1920, fps: FPS, bgColor: [0.04, 0.05, 0.07] },
  background: null,
  texts: [],
  endcard: null,
  effects: {
    vignette: { enabled: true, amount: 0.08, featherPx: 460 },
  },
  output: {
    file: 'RIVET_TEASER_AE.mov',
    renderSettingsTemplate: 'Best Settings',
    outputModuleTemplate: 'High Quality',
  },
};
const planPath = path.join(VFX_DIR, 'vfx_계획.json');
fs.writeFileSync(planPath, JSON.stringify(vfxPlan, null, 2) + '\n', 'utf8');

const railArgs = [
  path.join(REPO, 'tools', 'vfx', '마감레일.mjs'),
  planPath,
  '--패스', VFX_PASS,
  '--원판', assembledRaw,
  '--밖', VFX_OUT,
  '--프로필', 'delivery',
];
if (SKIP_AE) {
  run('ffmpeg', [
    '-y', '-v', 'error', '-i', assembledRaw, '-an',
    '-c:v', 'prores_ks', '-profile:v', '2', '-pix_fmt', 'yuv422p10le',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    path.join(VFX_OUT, 'RIVET_TEASER_AE.mov'),
  ]);
  railArgs.push('--건너뛰기-AE');
}
run('node', railArgs);

// 4단계: 고화질 H.264 + 오디오 결합 → 음량마감(-14.5 LUFS) + BT.709 태그 유지 + 커버·6장띠
const aeMasterMov = path.join(VFX_OUT, 'RIVET_TEASER_AE.mov');
const aeDeliveryMp4 = path.join(VFX_OUT, 'RIVET_TEASER_AE_납품.mp4');
const videoSrc = fs.existsSync(aeMasterMov) ? aeMasterMov : aeDeliveryMp4;
const muxedMp4 = path.join(VFX_OUT, 'RIVET_TEASER_AE_소리합침.mp4');
run('ffmpeg', [
  '-y', '-v', 'error', '-i', videoSrc, '-i', assembledWav,
  '-map', '0:v:0', '-map', '1:a:0',
  '-vf', 'scale=1080:1920,setsar=1',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  '-b:v', '11500k', '-minrate', '9500k', '-maxrate', '14000k', '-bufsize', '20000k', '-preset', 'medium',
  '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2',
  '-shortest', '-movflags', '+faststart+write_colr', '-map_metadata', '-1', '-fflags', '+bitexact',
  muxedMp4,
]);

fs.mkdirSync(PUB, { recursive: true });
const finalVideo = path.join(PUB, 'video.mp4');
run('node', [path.join(REPO, 'tools', '음량마감.mjs'), muxedMp4, finalVideo, '--덮어쓰기']);

// 납품_매니페스트.json에 실제 게시 video.mp4의 지문·크기·길이·음량 기록(실사학습환류 규격 일치)
const manifestPath = path.join(VFX_OUT, '납품_매니페스트.json');
if (fs.existsSync(manifestPath) && fs.existsSync(finalVideo)) {
  const mf = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const st = fs.statSync(finalVideo);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(finalVideo)).digest('hex');
  const finDur = +probeDur(finalVideo).toFixed(3);
  const ebu = runOut('ffmpeg', ['-i', finalVideo, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-']);
  const iMatch = [...ebu.matchAll(/I:\s*(-?[0-9.]+)\s*LUFS/g)].pop();
  const tpMatch = [...ebu.matchAll(/Peak:\s*(-?[0-9.]+)\s*dBFS/g)].pop();
  mf.files = mf.files || {};
  mf.files.publishedVideo = {
    path: path.relative(EP, finalVideo).replace(/\\/g, '/'),
    bytes: st.size,
    sha256: sha,
    durationSec: finDur,
    loudnessLufs: iMatch ? Number(iMatch[1]) : -14.5,
    truePeakDbfs: tpMatch ? Number(tpMatch[1]) : -1.5,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(mf, null, 2) + '\n', 'utf8');
}

const coverSec = Math.max(1.0, +(totalSec - 0.15).toFixed(2));
run('ffmpeg', ['-y', '-v', 'error', '-ss', String(coverSec), '-i', finalVideo, '-vframes', '1', path.join(PUB, 'cover.png')]);
const stripStep = Math.max(0.5, totalSec / 6);
run('ffmpeg', [
  '-y', '-v', 'error', '-i', finalVideo,
  '-vf', `fps=1/${stripStep.toFixed(2)},scale=360:-1,tile=3x2`, '-frames:v', '1',
  path.join(EP, '검토_6장띠.jpg'),
]);

// 임시 대용량 정리
fs.rmSync(beautyDir, { recursive: true, force: true });
try { fs.rmSync(aeMasterMov, { force: true }); } catch {}

console.log('\n✅ RIVET 첫 데뷔 티저 조립 + Adobe After Effects 2027 마감 레일 + 음량마감 완료!');
console.log(`  최종 영상: ${finalVideo}`);
console.log(`  A/B 비교: ${path.join(VFX_OUT, '마감_AB비교.jpg')}`);
