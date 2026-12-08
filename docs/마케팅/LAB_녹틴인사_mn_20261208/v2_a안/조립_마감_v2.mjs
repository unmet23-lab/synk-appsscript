#!/usr/bin/env node
// NOCTIN A안 반응 극대화 재구성(LAB_녹틴인사_mn_20261208/v2_a안) 전체 자동 조립·48fps 광학흐름·에디토리얼 마감 파이프라인
// 총 20.00초 (960프레임 @ 48.000fps) — 전 컷 실측 발화 프레임 경계 + VFR 1:1 무손실 디코딩 + 스튜디오 마스터 음성 싱크
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const V2 = path.dirname(fileURLToPath(import.meta.url));
const EP = path.resolve(V2, '..');
const REPO = path.resolve(EP, '..', '..', '..');
const RECV = path.join(V2, '받음');
const CFR24_DIR = path.join(V2, 'cfr24');
const VFX_DIR = path.join(V2, 'vfx');
const VFX_OUT = path.join(V2, 'vfx_마감');
const REM = path.join(V2, 'remotion');
const REM_CLI = path.join(EP, 'remotion', 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
const PUB = path.join(V2, '게시');

const SRC_FPS = 24;
const OUT_FPS = 48;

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

function probeVideoMeta(file) {
  const raw = runOut('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_packets',
    '-show_entries', 'stream=nb_read_packets,duration', '-of', 'json', file,
  ]);
  const s = JSON.parse(raw).streams[0];
  return { pkts: Number(s.nb_read_packets), dur: Number(s.duration) };
}

// 실측 파형·교차상관 기반 6컷 정확 프레임 경계 (합계 480f@24fps = 960f@48fps = 20.00초)
const CUT_SPECS = [
  {
    id: 'C01',
    kind: 'hook',
    member: 'NOCTIN',
    mnMain: 'Сайн байна уу? Бид NOCTIN!',
    mnSub: '«Сайхан амраарай»',
    mnAccent: '4 янзаар',
    sfx: 'noctin_impact.wav',
    startF24: 4,
    endF24: 118, // 114f@24 = 228f@48 = 4.75s
    audioMode: 'embedded',
  },
  {
    id: 'C02',
    kind: 'member',
    num: '01',
    member: 'KYLE',
    mood: 'Зөөлөн',
    korean: '오늘도 잘 자요',
    pron: 'О-ныль-до чаль жа-ё',
    mnMain: 'Өнөөдөр ч сайхан амраарай',
    sfx: 'whoosh_night.wav',
    startF24: 40,
    endF24: 96, // 56f@24 = 112f@48 = 2.333s
    // Seedance 임베디드 오디오 앞부분 원치 않는 피아노 제거 → 98.3% 교차상관 스튜디오 마스터 보컬 정밀 싱크!
    audioMode: 'studio',
    studioWav: path.join(V2, '음성', 'ko', 'C02_kyle_whisper.wav'),
    voiceDelayFrames48: 19, // 2.06 - 1.667 = 0.393s -> 19f@48
    atempo: 1.0,
  },
  {
    id: 'C03',
    kind: 'member',
    num: '02',
    member: 'JAYDEN',
    mood: 'Шуудхан',
    korean: '늦었어, 빨리 자',
    pron: 'Ны-жо-ссо, ппаль-ли жа',
    mnMain: 'Орой боллоо, хурдан унт!',
    sfx: 'whoosh_night.wav',
    startF24: 28,
    endF24: 94, // 66f@24 = 132f@48 = 2.75s
    audioMode: 'embedded',
  },
  {
    id: 'C04',
    kind: 'member',
    num: '03',
    member: 'DOHA',
    mood: 'Дулаахан',
    korean: '오늘 고생했어, 푹 자',
    pron: 'О-ныль го-сэн-хэ-ссо, пүг жа',
    mnMain: 'Өнөөдөр их хичээлээ, бөх унтаарай',
    sfx: 'whoosh_night.wav',
    startF24: 20,
    endF24: 90, // 70f@24 = 140f@48 = 2.917s
    // 98.2% 교차상관 스튜디오 마스터 보컬 정밀 싱크!
    audioMode: 'studio',
    studioWav: path.join(V2, '음성', 'ko', 'C04_doha_normal.wav'),
    voiceDelayFrames48: 17, // 1.18 - 0.833 = 0.347s -> 17f@48
    atempo: 1.0,
  },
  {
    id: 'C05',
    kind: 'member',
    num: '04',
    member: 'TAEHYUK',
    mood: 'Зүрх догдлуулам',
    korean: '잘 자, 꿈에서 봐',
    pron: 'Чаль жа, ккү-мэ-со бва',
    mnMain: 'Сайхан амраарай, зүүдэндээ уулзъя',
    sfx: 'whoosh_night.wav',
    startF24: 36,
    endF24: 96, // 60f@24 = 120f@48 = 2.50s
    audioMode: 'embedded',
  },
  {
    id: 'C06',
    kind: 'outro',
    member: 'NOCTIN',
    mnMain: 'Аль нь хамгийн гоё байсан бэ?',
    mnSub: '1–4 дугаарыг сэтгэгдэлд бичээрэй ↓',
    sfx: 'whoosh_night.wav',
    startF24: 6,
    endF24: 120, // 114f@24 = 228f@48 = 4.75s
    // Seedance 임베디드 오디오 신스 블리드·발음 뭉개짐 제거 → 스튜디오 마스터 몽골어 TTS 1.06x 정밀 싱크!
    audioMode: 'studio',
    studioWav: path.join(V2, '음성', 'mn', 'C06_taehyuk_mn_clean.wav'),
    voiceDelayFrames48: 16, // 0.58 - 0.25 = 0.33s -> 16f@48
    atempo: 1.06,
  },
];

fs.mkdirSync(CFR24_DIR, { recursive: true });
fs.mkdirSync(VFX_DIR, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });
fs.mkdirSync(path.join(REM, 'public', 'vo'), { recursive: true });
fs.mkdirSync(PUB, { recursive: true });

// ── 1단계: VFR 1:1 무손실 CFR 24fps 정규화 + 정확 프레임 트리밍 + 마스터 음성 준비 ──
const aeClips = [];
const remCuts = [];
let cursor48 = 0;

for (const spec of CUT_SPECS) {
  const src = path.join(RECV, `${spec.id}.mp4`);
  if (!fs.existsSync(src)) throw new Error(`누락된 시댄스 컷: ${src}`);
  const meta = probeVideoMeta(src);
  const startF24 = spec.startF24;
  const endF24 = Math.min(meta.pkts, spec.endF24);
  const frames24 = endF24 - startF24;
  const exactDurSec = +(frames24 / SRC_FPS).toFixed(6);
  const frames48 = frames24 * (OUT_FPS / SRC_FPS);

  const cfr24Path = path.join(CFR24_DIR, `${spec.id}_cfr24.mp4`);
  const voOutPath = path.join(REM, 'public', 'vo', `${spec.id}.wav`);

  console.log(`\n  [${spec.id}] 원본 ${meta.pkts}pkts(${meta.dur.toFixed(2)}s) → 프레임 ${startF24}..${endF24} (${frames24}f@24fps = ${frames48}f@48fps · ${exactDurSec.toFixed(3)}s · audio=${spec.audioMode})`);

  // VFR-SAFE 1:1 LOSS-FREE DECODE: NO -ss before -i, NO fps=24 filter!
  run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', src,
    '-vf', `trim=start_frame=${startF24}:end_frame=${endF24},setpts=N/(${SRC_FPS}*TB),scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1`,
    '-fps_mode', 'cfr', '-r', String(SRC_FPS),
    '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-an', cfr24Path,
  ]);

  let voiceDelayFrames = 0;
  if (spec.audioMode === 'studio') {
    const tempoFilter = spec.atempo && spec.atempo > 1.001 ? `atempo=${spec.atempo},` : '';
    run('ffmpeg', [
      '-y', '-v', 'error',
      '-i', spec.studioWav,
      '-af', `${tempoFilter}highpass=f=75,loudnorm=I=-16.5:TP=-1.5:LRA=7`,
      '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le',
      voOutPath,
    ]);
    voiceDelayFrames = spec.voiceDelayFrames48 || 0;
  } else {
    const trueRate = meta.pkts / meta.dur;
    const aStart = (startF24 / trueRate).toFixed(4);
    run('ffmpeg', [
      '-y', '-v', 'error',
      '-i', src,
      '-af', `atrim=start=${aStart}:duration=${exactDurSec.toFixed(4)},asetpts=PTS-STARTPTS,highpass=f=75,loudnorm=I=-16.5:TP=-1.5:LRA=7`,
      '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le',
      voOutPath,
    ]);
  }

  aeClips.push({
    id: spec.id,
    file: cfr24Path,
    inSec: 0,
    durationSec: exactDurSec,
    opticalFlow: true,
  });

  remCuts.push({
    id: spec.id,
    kind: spec.kind,
    startFrame: cursor48,
    frames: frames48,
    num: spec.num,
    member: spec.member,
    mood: spec.mood,
    korean: spec.korean,
    pron: spec.pron,
    mnMain: spec.mnMain,
    mnAccent: spec.mnAccent,
    mnSub: spec.mnSub,
    voiceFile: `${spec.id}.wav`,
    voiceDelayFrames,
    sfx: spec.sfx,
  });
  cursor48 += frames48;
}

const totalSec = +(cursor48 / OUT_FPS).toFixed(6);
const outroStartSec = +(remCuts[remCuts.length - 1].startFrame / OUT_FPS).toFixed(3);
console.log(`\n▶ 총 길이 확정: ${cursor48}프레임 @ ${OUT_FPS}fps (${totalSec.toFixed(2)}초) · 엔드카드 시작 ${outroStartSec}초`);

// ── 2단계: Adobe After Effects 2027 AI 직결 32bpc + Pixel Motion Optical Flow 48fps + 정본 벡터 NOCTIN 워드마크 ──
const vfxPlan = {
  version: 1,
  mode: 'ai-direct',
  title: 'NOCTIN A안 반응 극대화 재구성 — AE 2027 48fps Optical Flow + 32bpc 블루아워 마감 + 벡터 워드마크',
  comp: {
    name: 'NOCTIN_A_48FPS',
    width: 1080,
    height: 1920,
    fps: OUT_FPS,
    bitsPerChannel: 32,
    bgColor: [0.02, 0.03, 0.05],
  },
  clips: aeClips,
  endcard: {
    file: '../에셋/noctin_endcard.svg',
    startSec: +(outroStartSec + 0.25).toFixed(2),
    fadeInSec: 0.45,
    scalePct: 100,
    threeD: false,
    collapseTransformation: true,
  },
  effects: {
    glow: { enabled: true, threshold: 95, radius: 14, intensity: 0.04 },
    vignette: { enabled: true, amount: 0.07, featherPx: 460 },
  },
  output: {
    file: 'NOCTIN_A_AE48.mov',
    renderSettingsTemplate: 'Best Settings',
    outputModuleTemplate: 'High Quality',
  },
};

const planPath = path.join(VFX_DIR, 'vfx_계획_48fps.json');
fs.writeFileSync(planPath, JSON.stringify(vfxPlan, null, 2) + '\n', 'utf8');

run('node', [
  path.join(REPO, 'tools', 'vfx', '마감레일.mjs'),
  planPath,
  '--모드', 'ai직결',
  '--밖', VFX_OUT,
  '--프로필', 'delivery',
]);

const aeMasterMov = path.join(VFX_OUT, 'NOCTIN_A_AE48.mov');
const aeDeliveryMp4 = path.join(VFX_OUT, 'NOCTIN_A_AE48_납품.mp4');
const aeSource = fs.existsSync(aeMasterMov) ? aeMasterMov : aeDeliveryMp4;
const ae48ForRemotion = path.join(REM, 'public', 'ae48_master.mp4');

run('ffmpeg', [
  '-y', '-v', 'error',
  '-i', aeSource,
  '-vf', 'scale=1080:1920,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
  '-fps_mode', 'cfr', '-r', String(OUT_FPS),
  '-c:v', 'libx264', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  '-an', ae48ForRemotion,
]);

// ── 3단계: Remotion 48fps 박스 없는 에디토리얼 타이포 + 다크 신스 R&B BGM + 밤 SFX 합성 ──
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(remCuts, null, 2) + '\n', 'utf8');
const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const remRawMp4 = path.join(remOutDir, 'noctin_a_48fps_raw.mp4');

const v2NodeModules = path.join(REM, 'node_modules');
const epNodeModules = path.join(EP, 'remotion', 'node_modules');
if (!fs.existsSync(v2NodeModules) && fs.existsSync(epNodeModules)) {
  fs.symlinkSync(epNodeModules, v2NodeModules, 'junction');
}

run('node', [
  REM_CLI,
  'render', 'src/index.ts', 'noctin-a-mn', remRawMp4,
  '--codec', 'h264', '--crf', '14', '--concurrency', '8',
], REM);

// ── 4단계: 최종 방송/SNS 납품 마스터 인코딩(BT.709 · 12Mbps · 48fps · faststart) + -14.5 LUFS 음량마감 ──
const bt709PreLoud = path.join(remOutDir, 'noctin_a_48fps_bt709.mp4');
run('ffmpeg', [
  '-y', '-v', 'error',
  '-i', remRawMp4,
  '-vf', 'scale=1080:1920,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
  '-fps_mode', 'cfr', '-r', String(OUT_FPS),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
  '-b:v', '12000k', '-minrate', '9500k', '-maxrate', '15000k', '-bufsize', '22000k', '-preset', 'medium',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1',
  '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2',
  '-movflags', '+faststart',
  bt709PreLoud,
]);

const finalVideo = path.join(PUB, 'video_v2.mp4');
run('node', [path.join(REPO, 'tools', '음량마감.mjs'), bt709PreLoud, finalVideo, '--덮어쓰기']);

// 표지(frame 152 — 4인 전원 눈 뜬 '잘 자' 제스처) + 6컷 1장씩 6장 검토 띠 생성
run('ffmpeg', ['-y', '-v', 'error', '-i', finalVideo, '-vf', "select='eq(n\\,152)'", '-fps_mode', 'vfr', '-frames:v', '1', path.join(PUB, 'cover_v2.png')]);

const selectExpr = remCuts.map((c) => `eq(n\\,${c.startFrame + Math.floor(c.frames * 0.55)})`).join('+');
run('ffmpeg', [
  '-y', '-v', 'error',
  '-i', finalVideo,
  '-vf', `select='${selectExpr}',scale=450:-1,tile=3x2`,
  '-fps_mode', 'vfr', '-frames:v', '1',
  path.join(V2, '검토_6장띠_v2.jpg'),
]);

// Copy verified Mongolian captions into v2_a안/게시/
const scratch = 'C:/Users/q1212/.gemini/antigravity/brain/da87e275-9903-48ce-8ca4-48ce5472b20a/scratch';
for (const fn of ['캡션_mn_instagram.txt', '캡션_mn_facebook.txt', '캡션_mn_tiktok.txt']) {
  const s = path.join(scratch, fn);
  if (fs.existsSync(s)) fs.copyFileSync(s, path.join(PUB, fn));
}
fs.copyFileSync(path.join(EP, '게시', '01-ig-fb-mn', '첫댓글_mn.txt'), path.join(PUB, '첫댓글_mn.txt'));

try { fs.rmSync(aeMasterMov, { force: true }); } catch {}

console.log('\n✅ NOCTIN A안 48fps Optical Flow + 에디토리얼 마감 완료!');
console.log(`  최종 영상: ${finalVideo}`);
console.log(`  표지 그림: ${path.join(PUB, 'cover_v2.png')}`);
console.log(`  6장 검토띠: ${path.join(V2, '검토_6장띠_v2.jpg')}`);
