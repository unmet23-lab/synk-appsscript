#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EP = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(EP, '..', '..', '..');
const RECV = path.join(EP, '받음');
const SEP = path.join(EP, '음성', '분리');
const REM = path.join(EP, 'remotion');
const VFX_DIR = path.join(EP, 'vfx');
const VFX_PASS = path.join(VFX_DIR, 'pass');
const VFX_OUT = path.join(EP, 'vfx_마감');
const PUB = path.join(EP, '게시', '01-ig-fb-mn');
const FPS = 24;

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
    minSs: 0.22,
    member: 'TAEHYUK',
    role: 'NOCTIN',
    korean: '진짜',
    pron: 'jin-jja',
    accent: '#E2E8F0',
    lines: ['Нэг үг, дөрвөн утга!', 'Сайн сонсоорой.'],
    sfx: 'pop.wav',
    leadPad: 0.22,
    tailPad: 0.25,
  },
  {
    id: 'C02',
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
  },
  {
    id: 'C03',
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
  },
  {
    id: 'C04',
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
    member: 'NOCTIN',
    role: 'SYNK LAB',
    accent: '#60A5FA',
    lines: ['Аль нь танд хамгийн дотно вэ?', '1-4 сонголтоо хуваалцаарай!'],
    sfx: 'sparkle.wav',
    leadPad: 0.22,
    tailPad: 1.50,
  },
];

const cutsDir = path.join(REM, 'public', 'cuts');
const finalVocalDir = path.join(EP, '음성', '최종보컬');
fs.mkdirSync(cutsDir, { recursive: true });
fs.mkdirSync(finalVocalDir, { recursive: true });
const cutsJson = [];

for (const spec of CUT_SPECS) {
  const src = path.join(RECV, spec.id + '.mp4');
  if (!fs.existsSync(src)) throw new Error('누락된 컷: ' + src);
  const audioSrc = spec.cleanVocal && fs.existsSync(spec.cleanVocal) ? spec.cleanVocal : src;
  const b = detectSpeechBounds(audioSrc);
  const vidDur = probeDur(src);
  const ss = Math.max(spec.minSs || 0, +(b.speechStart - spec.leadPad).toFixed(2));
  const to = Math.min(vidDur, +(b.speechEnd + spec.tailPad).toFixed(2));
  const len = Math.max(2.7, +(to - ss).toFixed(2));
  const frames = Math.round(len * FPS);
  const outCut = path.join(cutsDir, spec.id + '.mp4');
  const outVocalWav = path.join(finalVocalDir, spec.id + '.wav');

  console.log('  [' + spec.id + '] 원본 ' + vidDur.toFixed(2) + 's · 발화 ' + b.speechStart.toFixed(2) + '~' + b.speechEnd.toFixed(2) + 's → 트리밍 ' + ss + '~' + (ss + len).toFixed(2) + 's (' + len + 's · ' + frames + 'f · ' + (audioSrc === src ? '원본보컬' : '분리보컬') + ')');
  run('ffmpeg', [
    '-y', '-v', 'error', '-ss', String(ss), '-t', String(len), '-i', audioSrc,
    '-vn', '-af', 'highpass=f=70,loudnorm=I=-16.5:TP=-3.5:LRA=7,alimiter=limit=0.72',
    '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '1', outVocalWav,
  ]);
  if (audioSrc === src) {
    run('ffmpeg', [
      '-y', '-v', 'error', '-ss', String(ss), '-t', String(len), '-i', src,
      '-vf', 'fps=' + FPS + ',scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
      '-af', 'highpass=f=70,loudnorm=I=-15.5:TP=-2.0:LRA=7',
      '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', outCut,
    ]);
  } else {
    run('ffmpeg', [
      '-y', '-v', 'error',
      '-ss', String(ss), '-t', String(len), '-i', src,
      '-ss', String(ss), '-t', String(len), '-i', audioSrc,
      '-map', '0:v:0', '-map', '1:a:0',
      '-vf', 'fps=' + FPS + ',scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
      '-af', 'highpass=f=70,loudnorm=I=-15.5:TP=-2.0:LRA=7',
      '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2',
      '-t', String(len), outCut,
    ]);
  }

  cutsJson.push({
    id: spec.id,
    file: spec.id + '.mp4',
    frames,
    member: spec.member,
    role: spec.role,
    ...(spec.stepNum ? { stepNum: spec.stepNum } : {}),
    ...(spec.korean ? { korean: spec.korean } : {}),
    ...(spec.pron ? { pron: spec.pron } : {}),
    ...(spec.subHint ? { subHint: spec.subHint } : {}),
    lines: spec.lines,
    accent: spec.accent,
    sfx: spec.sfx,
  });
}
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');

const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const assembledRaw = path.join(remOutDir, 'assembled_raw.mp4');
const assembledWav = path.join(remOutDir, 'assembled_audio.wav');
run('node', [
  path.join(REM, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'),
  'render', 'noctin-jinjja-mn', assembledRaw, '--codec', 'h264', '--concurrency', '8',
], REM);
run('ffmpeg', ['-y', '-v', 'error', '-i', assembledRaw, '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', assembledWav]);

const totalSec = probeDur(assembledRaw);
const exactFrames = Math.max(24, Math.floor(totalSec * FPS) - 2);
const clipDurSec = +(exactFrames / FPS).toFixed(6);
fs.rmSync(VFX_PASS, { recursive: true, force: true });
fs.mkdirSync(VFX_DIR, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });

const endcardStart = Math.max(0.5, +(clipDurSec - 3.3).toFixed(2));
const vfxPlan = {
  version: 1,
  mode: 'ai-direct',
  title: 'NOCTIN_JINJJA_MN — After Effects 2027 AI 직결 32bpc 마감 + 정본 벡터 로고 엔드카드',
  comp: { name: 'NOCTIN_JINJJA_MN', width: 1080, height: 1920, fps: FPS, bgColor: [0.03, 0.04, 0.07] },
  clips: [
    { id: 'MAIN', file: '../remotion/out/assembled_raw.mp4', inSec: 0, durationSec: clipDurSec },
  ],
  background: null,
  texts: [],
  endcard: {
    file: '../에셋/noctin_endcard.svg',
    startSec: endcardStart,
    fadeInSec: 0.45,
    scalePct: 100,
    threeD: false,
    collapseTransformation: true,
    glow: { threshold: 84, radius: 9, intensity: 0.06 },
  },
  effects: { glow: { enabled: true, threshold: 95, radius: 14, intensity: 0.04 }, vignette: { enabled: true, amount: 0.09, featherPx: 460 } },
  output: { file: 'NOCTIN_JINJJA_AE.mov', renderSettingsTemplate: 'Best Settings', outputModuleTemplate: 'High Quality' },
};
const planPath = path.join(VFX_DIR, 'vfx_계획.json');
fs.writeFileSync(planPath, JSON.stringify(vfxPlan, null, 2) + '\n', 'utf8');

run('node', [path.join(REPO, 'tools', 'vfx', '마감레일.mjs'), planPath, '--모드', 'ai직결', '--오디오', assembledWav, '--원판', assembledRaw, '--밖', VFX_OUT, '--프로필', 'delivery']);

const aeMasterMov = path.join(VFX_OUT, 'NOCTIN_JINJJA_AE.mov');
const aeDeliveryMp4 = path.join(VFX_OUT, 'NOCTIN_JINJJA_AE_납품.mp4');
const videoSrc = fs.existsSync(aeMasterMov) ? aeMasterMov : aeDeliveryMp4;
const muxedMp4 = path.join(VFX_OUT, 'NOCTIN_JINJJA_AE_소리합침.mp4');
const trimDur = Math.max(1, +(probeDur(videoSrc) - 0.06).toFixed(3));
run('ffmpeg', [
  '-y', '-v', 'error', '-i', videoSrc, '-i', assembledWav,
  '-map', '0:v:0', '-map', '1:a:0', '-t', String(trimDur), '-vf', 'scale=1080:1920,setsar=1',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', '11500k', '-minrate', '9500k', '-maxrate', '14000k', '-bufsize', '20000k', '-preset', 'medium',
  '-af', 'loudnorm=I=-14.5:TP=-2.2:LRA=7',
  '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', muxedMp4,
]);

fs.mkdirSync(PUB, { recursive: true });
const finalVideo = path.join(PUB, 'video.mp4');
run('node', [path.join(REPO, 'tools', '음량마감.mjs'), muxedMp4, finalVideo, '--덮어쓰기']);
run('ffmpeg', ['-y', '-v', 'error', '-ss', '1.85', '-i', finalVideo, '-vframes', '1', path.join(PUB, 'cover.png')]);
const stripStep = Math.max(0.5, totalSec / 6);
run('ffmpeg', ['-y', '-v', 'error', '-i', finalVideo, '-vf', 'fps=1/' + stripStep.toFixed(2) + ',scale=360:-1,tile=3x2', '-frames:v', '1', path.join(EP, '검토_6장띠.jpg')]);
try { fs.rmSync(path.join(VFX_OUT, 'NOCTIN_JINJJA_AE.mov'), { force: true }); } catch {}
console.log('\n✅ NOCTIN_JINJJA_MN 완료:', finalVideo, '총길이:', totalSec.toFixed(2) + 's');
