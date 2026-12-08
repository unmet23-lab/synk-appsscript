#!/usr/bin/env node
// NOCTIN 진짜 4가지 뜻(LAB_녹틴진짜_mn_20261208) 48fps 광학 흐름 + 박스 없는 에디토리얼 전면 업그레이드 파이프라인
// VFR 1:1 무손실 CFR24 프레임 트리밍(12fps 끊김 0%) → AE 2027 32bpc 48fps Optical Flow + 순수 벡터 NOCTIN 워드마크 → Remotion 48fps 에디토리얼 타이포 → BT.709 12Mbps + -14.5 LUFS
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EP = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(EP, '..', '..', '..');
const RECV = path.join(EP, '받음');
const SEP = path.join(EP, '음성', '분리');
const CFR24_DIR = path.join(EP, 'cfr24');
const REM = path.join(EP, 'remotion');
const VFX_DIR = path.join(EP, 'vfx');
const VFX_PASS = path.join(VFX_DIR, 'pass');
const VFX_OUT = path.join(EP, 'vfx_마감');
const PUB = path.join(EP, '게시', '01-ig-fb-mn');

const SRC_FPS = 24;
const OUT_FPS = 48;

function run(cmd, args, cwd = REPO) {
  console.log('\n▶ ' + cmd + ' ' + args.join(' '));
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(cmd + ' 실패 (exit ' + r.status + ')');
}
function runOut(cmd, args, cwd = REPO) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true });
  return (r.stdout || '') + '\n' + (r.stderr || '');
}
function probeVideoMeta(file) {
  const raw = runOut('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_packets',
    '-show_entries', 'stream=nb_read_packets,duration', '-of', 'json', file,
  ]);
  const s = JSON.parse(raw).streams[0];
  return { pkts: Number(s.nb_read_packets), dur: Number(s.duration) };
}
function probeDur(file) {
  const s = runOut('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]).trim();
  return Number(s) || 4.0;
}
function detectSpeechBounds(file) {
  const out = runOut('ffmpeg', ['-i', file, '-af', 'silencedetect=noise=-32dB:d=0.14', '-f', 'null', '-']);
  const dur = probeDur(file);
  const starts = [...out.matchAll(/silence_start:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  const ends = [...out.matchAll(/silence_end:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  const speechStart = starts[0] !== undefined && starts[0] < 0.12 && ends[0] !== undefined ? ends[0] : 0;
  const lastStart = starts[starts.length - 1];
  const speechEnd = lastStart !== undefined && lastStart > speechStart + 0.9 && dur - lastStart < 1.6 ? lastStart : dur;
  return { dur, speechStart, speechEnd };
}

// 공통 원칙 8번(영상이 처음 낸 목소리 그대로 → 입모양 0.000초 일치).
// C04(앞 SFX)·C05(자체 피아노 BGM)는 허깅페이스 비공개 Space로 분리한 순수 보컬 WAV를 그대로 얹어 이중 BGM 0% + 싱크 100%.
const CUT_SPECS = [
  {
    id: 'C01',
    kind: 'hook',
    minSs: 0.22,
    member: 'TAEHYUK',
    role: 'NOCTIN',
    korean: '진짜',
    pron: 'jin-jja',
    accent: '#93C5FD',
    lines: ['Нэг үг, дөрвөн утга!', 'Сайн сонсоорой.'],
    sfx: 'pop.wav',
    leadPad: 0.22,
    tailPad: 0.25,
  },
  {
    id: 'C02',
    kind: 'lesson',
    member: 'DOHA',
    role: 'NOCTIN',
    stepNum: 1,
    korean: '진짜.',
    pron: 'jin-jja',
    accent: '#CBD5E1',
    lines: ['Үнэн шүү.'],
    sfx: 'whoosh.wav',
    leadPad: 0.25,
    tailPad: 0.35,
    // 타이트 클로즈업 입·턱 완전 노출(1.08배 확대 후 위로 70px 이동)
    cropFilter: 'scale=1166:2074:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)/2:147,setsar=1',
  },
  {
    id: 'C03',
    kind: 'lesson',
    member: 'KYLE',
    role: 'NOCTIN',
    stepNum: 2,
    korean: '진짜?',
    pron: 'jin-jja?',
    accent: '#60A5FA',
    lines: ['Үнэн үү?'],
    sfx: 'whoosh.wav',
    leadPad: 0.28,
    tailPad: 0.35,
    // 타이트 클로즈업 입·턱 완전 노출(1.05배 확대 후 위로 40px 이동)
    cropFilter: 'scale=1134:2016:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)/2:88,setsar=1',
  },
  {
    id: 'C04',
    kind: 'lesson',
    cleanVocal: path.join(SEP, 'C04_src_목소리.wav'),
    member: 'JAYDEN',
    role: 'NOCTIN',
    stepNum: 3,
    korean: '진짜?!',
    pron: 'jin-jja?!',
    accent: '#38BDF8',
    lines: ['Нээрээ юу?!'],
    sfx: 'pop.wav',
    leadPad: 0.25,
    tailPad: 0.45,
  },
  {
    id: 'C05',
    kind: 'lesson',
    cleanVocal: path.join(SEP, 'C05_src_목소리.wav'),
    member: 'TAEHYUK',
    role: 'NOCTIN',
    stepNum: 4,
    korean: '진짜…',
    pron: 'jin-jja…',
    subHint: '(сэтгэл хөдлөх үед)',
    accent: '#FDE68A',
    lines: ['Ямар гоё юм бэ…'],
    sfx: 'whoosh.wav',
    leadPad: 0.25,
    tailPad: 0.40,
  },
  {
    id: 'C06',
    kind: 'outro',
    member: 'NOCTIN',
    role: 'SYNK LAB',
    accent: '#7DD3FC',
    lines: ['Аль нь танд хамгийн дотно вэ?', '1-4 сонголтоо хуваалцаарай!'],
    sfx: 'sparkle.wav',
    leadPad: 0.22,
    tailPad: 1.50,
  },
];

fs.mkdirSync(CFR24_DIR, { recursive: true });
const voDir = path.join(REM, 'public', 'vo');
const finalVocalDir = path.join(EP, '음성', '최종보컬');
fs.mkdirSync(voDir, { recursive: true });
fs.mkdirSync(finalVocalDir, { recursive: true });

// ── 1단계: VFR 1:1 무손실 CFR24 프레임 트리밍(12fps 끊김 0%) + 마스터 보컬 동기화 ──
const aeClips = [];
const cutsJson = [];
let cursor48 = 0;

for (const spec of CUT_SPECS) {
  const src = path.join(RECV, spec.id + '.mp4');
  if (!fs.existsSync(src)) throw new Error('누락된 컷: ' + src);
  const audioSrc = spec.cleanVocal && fs.existsSync(spec.cleanVocal) ? spec.cleanVocal : src;
  const meta = probeVideoMeta(src);
  const trueRate = meta.pkts / meta.dur;
  const b = detectSpeechBounds(audioSrc);
  const ss = Math.max(spec.minSs || 0, +(b.speechStart - spec.leadPad).toFixed(2));
  const to = Math.min(meta.dur, +(b.speechEnd + spec.tailPad).toFixed(2));
  const len = Math.max(2.7, +(to - ss).toFixed(2));

  const startF24 = Math.max(0, Math.round(ss * trueRate));
  const endF24 = Math.min(meta.pkts, startF24 + Math.round(len * SRC_FPS));
  const frames24 = endF24 - startF24;
  const exactDurSec = +(frames24 / SRC_FPS).toFixed(6);
  const frames48 = frames24 * (OUT_FPS / SRC_FPS);
  const aStart = (startF24 / trueRate).toFixed(4);

  const cfr24Path = path.join(CFR24_DIR, spec.id + '_cfr24.mp4');
  const outRemVo = path.join(voDir, spec.id + '.wav');
  const outVocalWav = path.join(finalVocalDir, spec.id + '.wav');
  const scaleCrop = spec.cropFilter || 'scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1';

  console.log(`  [${spec.id}] 원본 ${meta.pkts}pkts(${meta.dur.toFixed(2)}s) → 프레임 ${startF24}..${endF24} (${frames24}f@24 = ${frames48}f@48 · ${exactDurSec.toFixed(3)}s · ${audioSrc === src ? '원본보컬' : '분리보컬'})`);

  // VFR-SAFE 1:1 LOSS-FREE DECODE: NO -ss before -i, NO fps=24 filter!
  run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', src,
    '-vf', `trim=start_frame=${startF24}:end_frame=${endF24},setpts=N/(${SRC_FPS}*TB),${scaleCrop}`,
    '-fps_mode', 'cfr', '-r', String(SRC_FPS),
    '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-an', cfr24Path,
  ]);

  // 순수 마스터 보컬 WAV 추출(remotion/public/vo와 음성/최종보컬 바이트 100% 일치)
  run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', audioSrc,
    '-vn',
    '-af', `atrim=start=${aStart}:duration=${exactDurSec.toFixed(4)},asetpts=PTS-STARTPTS,highpass=f=70,loudnorm=I=-16.0:TP=-2.0:LRA=7,alimiter=limit=0.78`,
    '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
    outRemVo,
  ]);
  fs.copyFileSync(outRemVo, outVocalWav);

  aeClips.push({
    id: spec.id,
    file: cfr24Path,
    inSec: 0,
    durationSec: exactDurSec,
    opticalFlow: true,
  });

  cutsJson.push({
    id: spec.id,
    kind: spec.kind,
    startFrame: cursor48,
    frames: frames48,
    member: spec.member,
    role: spec.role,
    ...(spec.stepNum ? { stepNum: spec.stepNum } : {}),
    ...(spec.korean ? { korean: spec.korean } : {}),
    ...(spec.pron ? { pron: spec.pron } : {}),
    ...(spec.subHint ? { subHint: spec.subHint } : {}),
    lines: spec.lines,
    accent: spec.accent,
    voiceFile: spec.id + '.wav',
    sfx: spec.sfx,
  });
  cursor48 += frames48;
}

const totalSec = +(cursor48 / OUT_FPS).toFixed(6);
const outroStartSec = +(cutsJson[cutsJson.length - 1].startFrame / OUT_FPS).toFixed(3);
console.log(`\n▶ 총 길이 확정: ${cursor48}프레임 @ ${OUT_FPS}fps (${totalSec.toFixed(3)}초) · 엔드카드 시작 ${(outroStartSec + 0.25).toFixed(2)}초`);

// ── 2단계: Adobe After Effects 2027 AI 직결 32bpc + Pixel Motion Optical Flow 48fps + 순수 벡터 NOCTIN 워드마크 ──
fs.rmSync(VFX_PASS, { recursive: true, force: true });
fs.mkdirSync(VFX_DIR, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });

const vfxPlan = {
  version: 1,
  mode: 'ai-direct',
  title: 'NOCTIN_JINJJA_MN_48FPS — After Effects 2027 32bpc 48fps Optical Flow + 정본 벡터 로고 엔드카드',
  comp: {
    name: 'NOCTIN_JINJJA_48FPS',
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
    file: 'NOCTIN_JINJJA_AE48.mov',
    renderSettingsTemplate: 'Best Settings',
    outputModuleTemplate: 'High Quality',
  },
};
const planPath = path.join(VFX_DIR, 'vfx_계획.json');
fs.writeFileSync(planPath, JSON.stringify(vfxPlan, null, 2) + '\n', 'utf8');

run('node', [
  path.join(REPO, 'tools', 'vfx', '마감레일.mjs'),
  planPath,
  '--모드', 'ai직결',
  '--밖', VFX_OUT,
  '--프로필', 'delivery',
  '--mfr', '30',
]);

const aeMasterMov = path.join(VFX_OUT, 'NOCTIN_JINJJA_AE48.mov');
const aeDeliveryMp4 = path.join(VFX_OUT, 'NOCTIN_JINJJA_AE48_납품.mp4');
const aeSource = fs.existsSync(aeMasterMov) ? aeMasterMov : aeDeliveryMp4;
if (fs.statSync(aeDeliveryMp4).size < 6_000_000) {
  throw new Error('AE48 납품본 크기가 비정상적으로 작습니다(OOM 중단 의심): ' + fs.statSync(aeDeliveryMp4).size);
}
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

// ── 3단계: Remotion 48fps 박스 없는 에디토리얼 타이포 + 마스터 보컬 + 다크 R&B BGM + SFX 합성 ──
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');
const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const assembledRaw = path.join(remOutDir, 'assembled_raw.mp4');

run('node', [
  path.join(REM, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'),
  'render', 'noctin-jinjja-mn', assembledRaw, '--codec', 'h264', '--crf', '14', '--concurrency', '4',
], REM);

// ── 4단계: 최종 방송/SNS 납품 마스터 인코딩(BT.709 · 12Mbps · 48fps · faststart) + -14.5 LUFS 음량마감 ──
const muxedMp4 = path.join(VFX_OUT, 'NOCTIN_JINJJA_AE_소리합침.mp4');
run('ffmpeg', [
  '-y', '-v', 'error',
  '-i', assembledRaw,
  '-vf', 'scale=1080:1920,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
  '-fps_mode', 'cfr', '-r', String(OUT_FPS),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
  '-b:v', '12000k', '-minrate', '9500k', '-maxrate', '15000k', '-bufsize', '22000k', '-preset', 'medium',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1',
  '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2',
  '-movflags', '+faststart',
  muxedMp4,
]);

fs.mkdirSync(PUB, { recursive: true });
const finalVideo = path.join(PUB, 'video.mp4');
run('node', [path.join(REPO, 'tools', '음량마감.mjs'), muxedMp4, finalVideo, '--덮어쓰기']);

// 표지(C01 태혁 손가락 1 제스처 선명 프레임) + 6컷 각 중간 지점 6장 검토 띠 생성
run('ffmpeg', ['-y', '-v', 'error', '-i', finalVideo, '-vf', "select='eq(n\\,88)'", '-fps_mode', 'vfr', '-frames:v', '1', path.join(PUB, 'cover.png')]);
const selectExpr = cutsJson.map((c) => `eq(n\\,${c.startFrame + Math.floor(c.frames * 0.55)})`).join('+');
run('ffmpeg', [
  '-y', '-v', 'error',
  '-i', finalVideo,
  '-vf', `select='${selectExpr}',scale=450:-1,tile=3x2`,
  '-fps_mode', 'vfr', '-frames:v', '1',
  path.join(EP, '검토_6장띠.jpg'),
]);

try { fs.rmSync(aeMasterMov, { force: true }); } catch {}
console.log('\n✅ NOCTIN_JINJJA_MN 48fps Optical Flow + 에디토리얼 마감 완료:', finalVideo, '총길이:', totalSec.toFixed(2) + 's');
