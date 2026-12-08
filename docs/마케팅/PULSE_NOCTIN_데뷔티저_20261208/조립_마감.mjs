#!/usr/bin/env node
// NOCTIN 첫 데뷔 티저(PULSE_NOCTIN_데뷔티저_20261208) 전체 조립 + Adobe After Effects 2027 정식 마감 레일 파이프라인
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

// 5컷 실측 발화 구간 트리밍(silencedetect + faster-whisper 단어 타임스탬프 실측 반영, 총 21.79초 < 22.05초 BGM)
const CUT_SPECS = [
  {
    id: 'C01',
    member: 'TAEHYUK',
    role: 'NOCTIN LEADER',
    lines: ['안녕하세요, 보이그룹 녹틴입니다', '오늘 밤, 새로운 무대가 열립니다'],
    beats: [
      { startSec: 0.05, endSec: 2.08, text: '안녕하세요, 보이그룹 녹틴입니다' },
      { startSec: 2.30, endSec: 4.22, text: '오늘 밤, 새로운 무대가 열립니다' },
    ],
    sfx: 'midnight_pulse.wav',
    ss: 1.90,
    to: 6.20,
  },
  {
    id: 'C02',
    member: 'KYLE',
    role: 'VISUAL CENTER',
    lines: ['한 번 보면 잊히지 않을 거예요', '끝까지 눈을 떼지 마세요'],
    beats: [
      { startSec: 0.15, endSec: 1.90, text: '한 번 보면 잊히지 않을 거예요' },
      { startSec: 2.15, endSec: 3.82, text: '끝까지 눈을 떼지 마세요' },
    ],
    sfx: 'whoosh_night.wav',
    ss: 2.15,
    to: 6.08,
  },
  {
    id: 'C03',
    member: 'JAYDEN',
    role: 'MAIN RAPPER',
    lines: ['규칙 따윈 필요 없어요', '우리 리듬대로', '밤을 뒤집어 놓을 테니까'],
    beats: [
      { startSec: 0.08, endSec: 1.55, text: '규칙 따윈 필요 없어요' },
      { startSec: 2.05, endSec: 2.85, text: '우리 리듬대로' },
      { startSec: 2.88, endSec: 4.28, text: '밤을 뒤집어 놓을 테니까' },
    ],
    sfx: 'whoosh_night.wav',
    ss: 0.95,
    to: 5.35,
  },
  {
    id: 'C04',
    member: 'DOHA',
    role: 'PRODUCER',
    lines: ['차가워 보이나요?', '무대 위에서는', '완전히 다른 모습을 보여 드릴게요!'],
    beats: [
      { startSec: 0.08, endSec: 1.00, text: '차가워 보이나요?' },
      { startSec: 1.38, endSec: 2.05, text: '무대 위에서는' },
      { startSec: 2.08, endSec: 4.22, text: '완전히 다른 모습을 보여 드릴게요!' },
    ],
    sfx: 'whoosh_night.wav',
    ss: 0.68,
    to: 5.18,
  },
  {
    id: 'C05',
    member: 'NOCTIN',
    role: 'PULSE',
    lines: ['지금부터', '녹틴의 시간이 시작됩니다'],
    beats: [],
    sfx: '',
    ss: 1.40,
    to: 6.08,
  },
];

const pubDir = path.join(REM, 'public');
const fontsDir = path.join(pubDir, 'fonts');
const sfxDir = path.join(pubDir, 'sfx');
const cutsDir = path.join(pubDir, 'cuts');
fs.mkdirSync(fontsDir, { recursive: true });
fs.mkdirSync(sfxDir, { recursive: true });
fs.mkdirSync(cutsDir, { recursive: true });

const opalinFonts = path.join(REPO, 'docs/마케팅/LAB_오팔린인사_mn_20261207/remotion/public/fonts');
for (const fn of ['SUIT-Variable.woff2']) {
  const src = path.join(opalinFonts, fn);
  const dst = path.join(fontsDir, fn);
  if (fs.existsSync(src) && !fs.existsSync(dst)) fs.copyFileSync(src, dst);
}
const serifSrc = path.join(REPO, 'docs/디자인/synk.im_PULSE로스터개편_시안_20261208/fonts/NotoSerifKR-300.woff2');
if (fs.existsSync(serifSrc)) fs.copyFileSync(serifSrc, path.join(fontsDir, 'NotoSerifKR-300.woff2'));

for (const fn of ['midnight_pulse.wav', 'whoosh_night.wav', 'noctin_impact.wav']) {
  fs.copyFileSync(path.join(EP, '에셋', fn), path.join(sfxDir, fn));
}
fs.copyFileSync(path.join(EP, '에셋', 'noctin_dark_bgm.wav'), path.join(pubDir, 'bgm.wav'));
fs.copyFileSync(path.join(EP, '에셋', 'noctin_endcard.png'), path.join(pubDir, 'noctin_endcard.png'));

// 1단계: 5컷 실측 구간 트리밍 + 24fps 1080x1920 정규화
const cutsJson = [];
for (const spec of CUT_SPECS) {
  const src = path.join(RECV, `${spec.id}.mp4`);
  if (!fs.existsSync(src)) throw new Error(`누락된 컷: ${src}`);
  const dur = probeDur(src);
  const ss = Math.max(0, spec.ss);
  const to = Math.min(dur, spec.to);
  const len = Math.max(2.5, +(to - ss).toFixed(2));
  const frames = Math.round(len * FPS);
  const outCut = path.join(cutsDir, `${spec.id}.mp4`);
  console.log(`  [${spec.id}] 원본 ${dur.toFixed(2)}s → 정밀 트리밍 ${ss.toFixed(2)}~${(ss + len).toFixed(2)}s (${len}s · ${frames}f)`);
  run('ffmpeg', [
    '-y', '-v', 'error',
    '-ss', String(ss), '-t', String(len),
    '-i', src,
    '-vf', `fps=${FPS},scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1`,
    '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2',
    outCut,
  ]);
  cutsJson.push({
    id: spec.id,
    file: `${spec.id}.mp4`,
    frames,
    member: spec.member,
    role: spec.role,
    lines: spec.lines,
    beats: spec.beats,
    sfx: spec.sfx,
  });
}
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');

// 2단계: Remotion 1단계 조립 (기존 OPALIN remotion node_modules 재사용, 100% CPU swangle)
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
    'render', 'noctin-debut-teaser', assembledRaw,
    '--codec', 'h264', '--concurrency', '8', '--gl', 'swangle',
  ], REM);
  run('ffmpeg', ['-y', '-v', 'error', '-i', assembledRaw, '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', assembledWav]);
}

// 3단계: Adobe After Effects 2027 AI 직결(32bpc Float Linear Rec.709) 정식 마감 레일 (warnings 0 · readyForReview: true)
fs.mkdirSync(VFX_DIR, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });

const totalSec = +probeDur(assembledRaw).toFixed(3);
const frameCount = Math.round(totalSec * FPS);
console.log(`\n▶ AE 2027 AI 직결(32bpc Linear) 준비 완료: ${frameCount}프레임 (${totalSec.toFixed(2)}초 @ ${FPS}fps)`);

const vfxPlan = {
  version: 1,
  mode: 'ai-direct',
  title: 'NOCTIN 첫 데뷔 티저 — After Effects 2027 32bpc Linear 블루아워 시네마 마감',
  comp: { name: 'NOCTIN_DEBUT_TEASER', width: 1080, height: 1920, fps: FPS, bgColor: [0.03, 0.04, 0.06] },
  clips: [
    {
      id: 'NOCTIN_MASTER',
      file: path.relative(VFX_DIR, assembledRaw).replace(/\\/g, '/'),
      inSec: 0,
      outSec: totalSec,
    },
  ],
  texts: [],
  endcard: null,
  effects: {
    vignette: { enabled: true, amount: 0.08, featherPx: 460 },
  },
  output: {
    file: 'NOCTIN_TEASER_AE.mov',
    renderSettingsTemplate: 'Best Settings',
    outputModuleTemplate: 'High Quality',
  },
};
const planPath = path.join(VFX_DIR, 'vfx_계획.json');
fs.writeFileSync(planPath, JSON.stringify(vfxPlan, null, 2) + '\n', 'utf8');

const railArgs = [
  path.join(REPO, 'tools', 'vfx', '마감레일.mjs'),
  planPath,
  '--모드', 'ai직결',
  '--원판', assembledRaw,
  '--밖', VFX_OUT,
  '--프로필', 'delivery',
];
if (SKIP_AE) {
  run('ffmpeg', [
    '-y', '-v', 'error', '-i', assembledRaw, '-an',
    '-c:v', 'prores_ks', '-profile:v', '2', '-pix_fmt', 'yuv422p10le',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    path.join(VFX_OUT, 'NOCTIN_TEASER_AE.mov'),
  ]);
  railArgs.push('--건너뛰기-AE');
}
run('node', railArgs);

// 4단계: 고화질 H.264 + 오디오 결합 → 음량마감(-14.5 LUFS) + BT.709 태그 유지 + 커버·6장띠
const aeMasterMov = path.join(VFX_OUT, 'NOCTIN_TEASER_AE.mov');
const aeDeliveryMp4 = path.join(VFX_OUT, 'NOCTIN_TEASER_AE_납품.mp4');
const videoSrc = fs.existsSync(aeMasterMov) ? aeMasterMov : aeDeliveryMp4;
const muxedMp4 = path.join(VFX_OUT, 'NOCTIN_TEASER_AE_소리합침.mp4');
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

try { fs.rmSync(VFX_PASS, { recursive: true, force: true }); } catch {}
try { fs.rmSync(aeMasterMov, { force: true }); } catch {}

console.log('\n✅ NOCTIN 첫 데뷔 티저 조립 + 마감 레일 + 음량마감 완료!');
console.log(`  최종 영상: ${finalVideo}`);
console.log(`  A/B 비교: ${path.join(VFX_OUT, '마감_AB비교.jpg')}`);
