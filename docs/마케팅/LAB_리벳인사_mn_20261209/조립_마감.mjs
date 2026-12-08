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
  return Number(s) || 5.0;
}
function probeVideoMeta(file) {
  const raw = runOut('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_packets',
    '-show_entries', 'stream=nb_read_packets,duration', '-of', 'json', file,
  ]);
  const s = JSON.parse(raw).streams[0];
  return { pkts: Number(s.nb_read_packets), dur: Number(s.duration) };
}

const CUT_SPECS = [
  {
    id: 'C01',
    srcId: 'C01',
    vocalId: 'C01',
    forceStart: 0.88,
    forceEnd: 4.76,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FB7185',
    lightPlate: true,
    lines: ['Сайн уу! Бид RIVET!', 'Анхны мэнд · Урам өгөх 4 үг!'],
    sfx: 'amp_hit.wav',
  },
  {
    id: 'C02',
    srcId: 'C02',
    vocalId: 'C02',
    forceStart: 0.50,
    forceEnd: 4.30,
    member: 'REA',
    role: 'RIVET',
    stepNum: 1,
    korean: '할 수 있어!',
    pron: 'hal su isseo!',
    accent: '#FB7185',
    lines: ['Чи чадна аа!'],
    sfx: 'whoosh_rock.wav',
  },
  {
    id: 'C03a',
    srcId: 'C03',
    vocalId: 'C03',
    forceStart: 0.65,
    forceEnd: 2.58,
    member: 'RUI',
    role: 'RIVET',
    stepNum: 2,
    korean: '괜찮아, 잘 될 거야.',
    pron: 'gwaenchana, jal doel geoya',
    accent: '#38BDF8',
    lines: ['Зүгээр ээ, бүх юм сайхан болно.'],
    sfx: 'whoosh_rock.wav',
  },
  {
    id: 'C03b',
    srcId: 'C03',
    forceStart: 3.86,
    forceEnd: 5.65,
    zoomScale: 1.08,
    member: 'RUI',
    role: 'RIVET',
    stepNum: 2,
    korean: '괜찮아, 잘 될 거야.',
    pron: 'gwaenchana, jal doel geoya',
    accent: '#38BDF8',
    lines: ['Зүгээр ээ, бүх юм сайхан болно.'],
  },
  {
    id: 'C04a',
    srcId: 'C04',
    vocalId: 'C04',
    forceStart: 0.38,
    forceEnd: 2.65,
    member: 'BONI',
    role: 'RIVET',
    stepNum: 3,
    korean: '오늘도 파이팅!',
    pron: 'oneuldo paiting!',
    accent: '#A78BFA',
    lines: ['Өнөөдөр ч бас амжилт!'],
    sfx: 'whoosh_rock.wav',
  },
  {
    id: 'C04b',
    srcId: 'C04',
    forceStart: 2.95,
    forceEnd: 4.78,
    zoomScale: 1.05,
    member: 'BONI',
    role: 'RIVET',
    stepNum: 3,
    korean: '오늘도 파이팅!',
    pron: 'oneuldo paiting!',
    accent: '#A78BFA',
    lines: ['Өнөөдөр ч бас амжилт!'],
  },
  {
    id: 'C05',
    srcId: 'C05',
    vocalId: 'C05',
    forceStart: 0.96,
    forceEnd: 4.68,
    member: 'KARIN',
    role: 'RIVET',
    stepNum: 4,
    korean: '네 편이야.',
    pron: 'ni pyeoniya',
    accent: '#E2E8F0',
    lines: ['Би чиний талд шүү.'],
    sfx: 'whoosh_rock.wav',
  },
  {
    id: 'C06a',
    srcId: 'C06',
    vocalId: 'C06',
    forceStart: 0.68,
    forceEnd: 4.58,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#E2E8F0',
    isCta: true,
    lines: ['Өнөөдөр аль үг нь хэрэгтэй вэ?', '1-4 дугаараа бичээрэй!'],
    sfx: 'whoosh_rock.wav',
  },
  {
    id: 'C06b',
    srcId: 'C06',
    forceStart: 4.58,
    forceEnd: 6.00,
    zoomScale: 1.10,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#E2E8F0',
    isCta: true,
    isHeroWave: true,
    lines: ['Өнөөдөр аль үг нь хэрэгтэй вэ?', '1-4 дугаараа бичээрэй!'],
  },
];

const cutsDir = path.join(REM, 'public', 'cuts');
const finalVocalDir = path.join(EP, '음성', '최종보컬');
fs.rmSync(cutsDir, { recursive: true, force: true });
fs.mkdirSync(cutsDir, { recursive: true });
fs.mkdirSync(finalVocalDir, { recursive: true });
const cutsJson = [];

for (const spec of CUT_SPECS) {
  const src = path.join(RECV, spec.srcId + '.mp4');
  if (!fs.existsSync(src)) throw new Error('누락된 컷: ' + src);
  const sepPath = path.join(SEP, `${spec.srcId}_src_목소리.wav`);
  const audioSrc = fs.existsSync(sepPath) ? sepPath : src;
  const meta = probeVideoMeta(src);
  const vidDur = meta.dur || probeDur(src);
  const trueRate = meta.pkts / vidDur;
  const ssSec = spec.forceStart;
  const toSec = Math.min(vidDur, spec.forceEnd);
  const startF = Math.max(0, Math.round(ssSec * trueRate));
  const endF = Math.min(meta.pkts, Math.max(startF + Math.round(1.0 * FPS), Math.round(toSec * trueRate)));
  const frames = endF - startF;
  const len = +(frames / FPS).toFixed(6);
  const aStart = +(startF / trueRate).toFixed(4);
  const outCut = path.join(cutsDir, spec.id + '.mp4');

  console.log('  [' + spec.id + '] 원본 ' + meta.pkts + 'pkts(' + vidDur.toFixed(2) + 's) → VFR 1:1 프레임 ' + startF + '..' + endF + ' (' + len.toFixed(2) + 's · ' + frames + 'f)');
  if (spec.vocalId) {
    const outVocalWav = path.join(finalVocalDir, spec.vocalId + '.wav');
    run('ffmpeg', [
      '-y', '-v', 'error', '-i', audioSrc,
      '-vn', '-af', `atrim=start=${aStart}:duration=${len.toFixed(4)},asetpts=PTS-STARTPTS,highpass=f=70,loudnorm=I=-16.5:TP=-3.5:LRA=7,alimiter=limit=0.72`,
      '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '1', outVocalWav,
    ]);
  }
  const vfStr = `trim=start_frame=${startF}:end_frame=${endF},setpts=N/(${FPS}*TB),scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1`;
  const afStr = `atrim=start=${aStart}:duration=${len.toFixed(4)},asetpts=PTS-STARTPTS,highpass=f=70,loudnorm=I=-15.5:TP=-2.0:LRA=7`;
  if (audioSrc === src) {
    run('ffmpeg', [
      '-y', '-v', 'error', '-i', src,
      '-vf', vfStr, '-fps_mode', 'cfr', '-r', String(FPS),
      '-af', afStr,
      '-c:v', 'libx264', '-crf', '13', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', outCut,
    ]);
  } else {
    run('ffmpeg', [
      '-y', '-v', 'error', '-i', src, '-i', audioSrc,
      '-map', '0:v:0', '-map', '1:a:0',
      '-vf', vfStr, '-fps_mode', 'cfr', '-r', String(FPS),
      '-af', afStr,
      '-c:v', 'libx264', '-crf', '13', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', outCut,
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
    ...(spec.zoomScale ? { zoomScale: spec.zoomScale } : {}),
    ...(spec.lightPlate ? { lightPlate: true } : {}),
    ...(spec.isCta ? { isCta: true } : {}),
    ...(spec.isHeroWave ? { isHeroWave: true } : {}),
    lines: spec.lines,
    accent: spec.accent,
    ...(spec.sfx ? { sfx: spec.sfx } : {}),
  });
}
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');

const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const assembledRaw = path.join(remOutDir, 'assembled_raw.mp4');
const assembledWav = path.join(remOutDir, 'assembled_audio.wav');
run('node', [
  path.join(REM, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'),
  'render', 'rivet-intro-mn', assembledRaw, '--codec', 'h264', '--concurrency', '4',
], REM);
run('ffmpeg', ['-y', '-v', 'error', '-i', assembledRaw, '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', assembledWav]);

const totalSec = probeDur(assembledRaw);
const exactFrames = Math.max(24, Math.floor(totalSec * FPS) - 2);
const clipDurSec = +(exactFrames / FPS).toFixed(6);
fs.rmSync(VFX_PASS, { recursive: true, force: true });
fs.mkdirSync(VFX_DIR, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });

const c06Idx = cutsJson.findIndex((c) => c.id === 'C06a');
const c06Sec = +(cutsJson.slice(0, c06Idx >= 0 ? c06Idx : cutsJson.length - 1).reduce((s, c) => s + c.frames, 0) / FPS).toFixed(2);
const endcardStart = Math.max(0.5, +(c06Sec + 0.15).toFixed(2));
const vfxPlan = {
  version: 1,
  mode: 'ai-direct',
  title: 'RIVET_INTRO_MN — After Effects 2027 AI 직결 32bpc 마감 + 정본 벡터 로고 엔드카드',
  comp: { name: 'RIVET_INTRO_MN', width: 1080, height: 1920, fps: FPS, bgColor: [0.03, 0.04, 0.06] },
  clips: [
    { id: 'MAIN', file: '../remotion/out/assembled_raw.mp4', inSec: 0, durationSec: clipDurSec },
  ],
  background: null,
  texts: [],
  endcard: {
    file: '../에셋/rivet_endcard.svg',
    startSec: endcardStart,
    fadeInSec: 0.45,
    scalePct: 100,
    threeD: false,
    collapseTransformation: true,
    glow: { threshold: 86, radius: 8, intensity: 0.05 },
  },
  effects: { glow: { enabled: true, threshold: 95, radius: 14, intensity: 0.03 }, vignette: { enabled: true, amount: 0.08, featherPx: 460 } },
  output: { file: 'RIVET_INTRO_AE.mov', renderSettingsTemplate: 'Best Settings', outputModuleTemplate: 'High Quality' },
};
const planPath = path.join(VFX_DIR, 'vfx_계획.json');
fs.writeFileSync(planPath, JSON.stringify(vfxPlan, null, 2) + '\n', 'utf8');

run('node', [path.join(REPO, 'tools', 'vfx', '마감레일.mjs'), planPath, '--모드', 'ai직결', '--오디오', assembledWav, '--원판', assembledRaw, '--밖', VFX_OUT, '--프로필', 'delivery', '--mfr', '1']);

const aeMasterMov = path.join(VFX_OUT, 'RIVET_INTRO_AE.mov');
const aeDeliveryMp4 = path.join(VFX_OUT, 'RIVET_INTRO_AE_납품.mp4');
const videoSrc = fs.existsSync(aeMasterMov) ? aeMasterMov : aeDeliveryMp4;
const aeDur = probeDur(videoSrc);
if (Math.abs(aeDur - clipDurSec) > 0.5) {
  throw new Error(`AE 렌더 길이 불일치: 기대 ${clipDurSec.toFixed(2)}s, 실제 ${aeDur.toFixed(2)}s (중단 의심)`);
}
const bd = runOut('ffmpeg', ['-i', aeDeliveryMp4, '-vf', 'blackdetect=d=0.4:pix_th=0.10', '-an', '-f', 'null', '-']);
if (/black_start:/.test(bd)) {
  throw new Error('AE 납품 영상에 검은 구간 검출됨:\n' + bd.split('\n').filter((l) => /black_/.test(l)).join('\n'));
}
const muxedMp4 = path.join(VFX_OUT, 'RIVET_INTRO_AE_소리합침.mp4');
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
run('ffmpeg', ['-y', '-v', 'error', '-ss', '1.20', '-i', finalVideo, '-vframes', '1', path.join(PUB, 'cover.png')]);
const stripStep = Math.max(0.5, totalSec / 6);
run('ffmpeg', ['-y', '-v', 'error', '-i', finalVideo, '-vf', 'fps=1/' + stripStep.toFixed(2) + ',scale=360:-1,tile=3x2', '-frames:v', '1', path.join(EP, '검토_6장띠.jpg')]);
try { fs.rmSync(path.join(VFX_OUT, 'RIVET_INTRO_AE.mov'), { force: true }); } catch {}
console.log('\n✅ RIVET_INTRO_MN 완료:', finalVideo, '총길이:', totalSec.toFixed(2) + 's');
