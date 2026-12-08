#!/usr/bin/env node
// RIVET 첫 인사 + 응원 4마디(LAB_리벳인사_mn_20261209) 48fps 광학 흐름 + 박스 없는 에디토리얼 전면 업그레이드 파이프라인
// 1단계: VFR 1:1 무손실 프레임 트림 → 컷별 독립 양방향 광학 흐름 48fps(aobmc+bidir+vsbmc, scd=none) + Lanczos 1080x1920 + 보컬 동기화
// 2단계: AE 2027 32bpc Linear 정식 마감(글로우·비네트·순백 무광 벡터 RIVET 워드마크, OOM 0%)
// 3단계: Remotion 48fps 박스 없는 에디토리얼 타이포 + 마스터 보컬/록 BGM/SFX 합성
// 4단계: BT.709 12Mbps 48fps 마스터 + -14.5 LUFS 음량마감 + cover.png + 6장 띠
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EP = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(EP, '..', '..', '..');
const RECV = path.join(EP, '받음');
const SEP = path.join(EP, '음성', '분리');
const CFR48_DIR = path.join(EP, 'cfr48');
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
    kind: 'hook',
    srcId: 'C01',
    vocalId: 'C01',
    forceStart: 0.88,
    forceEnd: 4.76,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FB7185',
    lines: ['Сайн уу! Бид RIVET!', 'Анхны мэнд · Урам өгөх 4 үг!'],
    sfx: 'amp_hit.wav',
  },
  {
    id: 'C02',
    kind: 'lesson',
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
    kind: 'lesson',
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
    noFadeOut: true,
  },
  {
    id: 'C03b',
    kind: 'lesson',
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
    noFadeIn: true,
  },
  {
    id: 'C04a',
    kind: 'lesson',
    srcId: 'C04',
    vocalId: 'C04',
    forceStart: 0.38,
    forceEnd: 2.65,
    member: 'BONI',
    role: 'RIVET',
    stepNum: 3,
    korean: '오늘도 파이팅!',
    pron: 'oneuldo paiting!',
    accent: '#C4B5FD',
    lines: ['Өнөөдөр ч бас амжилт!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C04b',
    kind: 'lesson',
    srcId: 'C04',
    forceStart: 2.95,
    forceEnd: 4.78,
    zoomScale: 1.05,
    member: 'BONI',
    role: 'RIVET',
    stepNum: 3,
    korean: '오늘도 파이팅!',
    pron: 'oneuldo paiting!',
    accent: '#C4B5FD',
    lines: ['Өнөөдөр ч бас амжилт!'],
    noFadeIn: true,
  },
  {
    id: 'C05',
    kind: 'lesson',
    srcId: 'C05',
    vocalId: 'C05',
    forceStart: 0.96,
    forceEnd: 4.68,
    member: 'KARIN',
    role: 'RIVET',
    stepNum: 4,
    korean: '네 편이야.',
    pron: 'ni pyeoniya',
    accent: '#FDA4AF',
    lines: ['Би чиний талд шүү.'],
    sfx: 'whoosh_rock.wav',
  },
  {
    id: 'C06a',
    kind: 'outro',
    srcId: 'C06',
    vocalId: 'C06',
    forceStart: 0.68,
    forceEnd: 4.58,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FDA4AF',
    lines: ['Өнөөдөр аль үг нь хэрэгтэй вэ?', '1-4 дугаараа бичээрэй!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C06b',
    kind: 'outro',
    srcId: 'C06',
    forceStart: 4.58,
    forceEnd: 6.00,
    zoomScale: 1.10,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FDA4AF',
    lines: ['Өнөөдөр аль үг нь хэрэгтэй вэ?', '1-4 дугаараа бичээрэй!'],
    noFadeIn: true,
  },
];

fs.mkdirSync(CFR48_DIR, { recursive: true });
const voDir = path.join(REM, 'public', 'vo');
const finalVocalDir = path.join(EP, '음성', '최종보컬');
fs.mkdirSync(voDir, { recursive: true });
fs.mkdirSync(finalVocalDir, { recursive: true });

// ── 1단계: VFR 1:1 무손실 프레임 트림 → 컷별 독립 48fps 광학 흐름(aobmc+bidir+vsbmc) + 마스터 보컬 동기화 ──
const aeClips = [];
const cutsJson = [];
let cursor48 = 0;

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
  const startF24 = Math.max(0, Math.round(ssSec * trueRate));
  const endF24 = Math.min(meta.pkts, Math.max(startF24 + Math.round(1.0 * SRC_FPS), Math.round(toSec * trueRate)));
  const frames24 = endF24 - startF24;
  const exactDurSec = +(frames24 / SRC_FPS).toFixed(6);
  const frames48 = frames24 * (OUT_FPS / SRC_FPS);
  const aStart = (startF24 / trueRate).toFixed(4);

  const cfr48Path = path.join(CFR48_DIR, spec.id + '_cfr48.mp4');
  const outRemVo = path.join(voDir, spec.id + '.wav');

  const zoom = spec.zoomScale || 1.0;
  const zW = Math.round(1080 * zoom);
  const zH = Math.round(1920 * zoom);
  const cropY = Math.round((zH - 1920) * 0.35);
  const scaleCrop = zoom > 1.001
    ? `scale=${zW}:${zH}:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)/2:${cropY},setsar=1`
    : 'scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1';

  const grade = spec.kind === 'hook'
    ? 'eq=brightness=0.03:contrast=1.03:saturation=1.10'
    : 'eq=brightness=0.02:contrast=1.02:saturation=1.08';

  console.log(`  [${spec.id}] 원본 ${meta.pkts}pkts(${vidDur.toFixed(2)}s) → 프레임 ${startF24}..${endF24} (${frames24}f@24 → 광학흐름 ${frames48}f@48 · ${exactDurSec.toFixed(3)}s · zoom=${zoom})`);

  // 이미 생성된 cfr48이 있으면 재사용, 없으면 원본에서 독립 양방향 광학 흐름 48fps 보간
  if (!fs.existsSync(cfr48Path) || fs.statSync(cfr48Path).size < 200_000) {
    const optFlow = `minterpolate=fps=${OUT_FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none`;
    run('ffmpeg', [
      '-y', '-v', 'error',
      '-i', src,
      '-vf', `trim=start_frame=${startF24}:end_frame=${endF24},setpts=N/(${SRC_FPS}*TB),${optFlow},${scaleCrop},${grade},trim=start_frame=0:end_frame=${frames48},setpts=N/(${OUT_FPS}*TB)`,
      '-fps_mode', 'cfr', '-r', String(OUT_FPS),
      '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-an', cfr48Path,
    ]);
  }
  const actual48 = probeVideoMeta(cfr48Path);
  const finalFrames48 = Math.max(24, actual48.pkts - 1);
  const finalDurSec = +(finalFrames48 / OUT_FPS).toFixed(6);
  console.log(`  [${spec.id}] 실제 cfr48=${actual48.pkts}f(${actual48.dur.toFixed(4)}s) → 사용=${finalFrames48}f(${finalDurSec.toFixed(6)}s)`);

  run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', audioSrc,
    '-vn',
    '-af', `atrim=start=${aStart}:duration=${finalDurSec.toFixed(4)},asetpts=PTS-STARTPTS,highpass=f=70,loudnorm=I=-15.8:TP=-2.0:LRA=7,alimiter=limit=0.78`,
    '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
    outRemVo,
  ]);

  if (spec.vocalId) {
    const outVocalWav = path.join(finalVocalDir, spec.vocalId + '.wav');
    fs.copyFileSync(outRemVo, outVocalWav);
  }

  aeClips.push({
    id: spec.id,
    file: cfr48Path,
    inSec: 0,
    durationSec: finalDurSec,
    opticalFlow: false,
  });

  cutsJson.push({
    id: spec.id,
    kind: spec.kind,
    startFrame: cursor48,
    frames: finalFrames48,
    member: spec.member,
    role: spec.role,
    ...(spec.stepNum ? { stepNum: spec.stepNum } : {}),
    ...(spec.korean ? { korean: spec.korean } : {}),
    ...(spec.pron ? { pron: spec.pron } : {}),
    ...(spec.noFadeIn ? { noFadeIn: true } : {}),
    ...(spec.noFadeOut ? { noFadeOut: true } : {}),
    lines: spec.lines,
    accent: spec.accent,
    voiceFile: spec.id + '.wav',
    ...(spec.sfx ? { sfx: spec.sfx } : {}),
  });
  cursor48 += finalFrames48;
}

const totalSec = +(cursor48 / OUT_FPS).toFixed(6);
const c06a = cutsJson.find((c) => c.id === 'C06a') || cutsJson[cutsJson.length - 1];
const outroStartSec = +(c06a.startFrame / OUT_FPS).toFixed(3);
console.log(`\n▶ 총 길이 확정: ${cursor48}프레임 @ ${OUT_FPS}fps (${totalSec.toFixed(3)}초) · 엔드카드 시작 ${(outroStartSec + 0.20).toFixed(2)}초`);

// 9개 독립 48fps 컷을 단일 48fps 마스터(merged_48fps.mp4)로 합쳐 AE H.264 디코더 1개만 사용(OOM 0%)
const merged48 = path.join(CFR48_DIR, 'merged_48fps.mp4');
const concatInputs = [];
const filterParts = [];
aeClips.forEach((c, i) => {
  concatInputs.push('-i', c.file);
  const fCount = cutsJson[i].frames;
  filterParts.push(`[${i}:v]trim=start_frame=0:end_frame=${fCount},setpts=PTS-STARTPTS[v${i}]`);
});
const vConcat = aeClips.map((_, i) => `[v${i}]`).join('') + `concat=n=${aeClips.length}:v=1:a=0,setpts=N/(${OUT_FPS}*TB)[vout]`;
run('ffmpeg', [
  '-y', '-v', 'error',
  ...concatInputs,
  '-filter_complex', filterParts.join(';') + ';' + vConcat,
  '-map', '[vout]',
  '-fps_mode', 'cfr', '-r', String(OUT_FPS),
  '-c:v', 'libx264', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p',
  '-an', merged48,
]);
const mergedMeta = probeVideoMeta(merged48);
const mergedSec = +((mergedMeta.pkts - 1) / OUT_FPS).toFixed(6);
console.log(`▶ 단일 48fps 합본 완료: ${mergedMeta.pkts}f (${mergedMeta.dur.toFixed(4)}s · AE사용=${mergedSec}s)`);

// ── 2단계: 6씬 분할 Adobe After Effects 2027 AI 직결 32bpc Linear 48fps 마감 (씬당 170~250프레임 → OOM 0%) ──
fs.rmSync(VFX_PASS, { recursive: true, force: true });
fs.mkdirSync(VFX_DIR, { recursive: true });
fs.mkdirSync(VFX_OUT, { recursive: true });

const sceneGroups = [
  { id: 'S01', cutIds: ['C01'], endcardMode: 'none', bpc: 32 },
  { id: 'S02', cutIds: ['C02'], endcardMode: 'none', bpc: 32 },
  { id: 'S03a', cutIds: ['C03a'], endcardMode: 'none', bpc: 16 },
  { id: 'S03b', cutIds: ['C03b'], endcardMode: 'none', bpc: 16 },
  { id: 'S04a', cutIds: ['C04a'], endcardMode: 'none', bpc: 16 },
  { id: 'S04b', cutIds: ['C04b'], endcardMode: 'none', bpc: 16 },
  { id: 'S05', cutIds: ['C05'], endcardMode: 'none', bpc: 16 },
  { id: 'S06a', cutIds: ['C06a'], endcardMode: 'fadeIn', bpc: 16 },
  { id: 'S06b', cutIds: ['C06b'], endcardMode: 'hold', bpc: 16 },
];

const aeSceneOutputs = [];
for (const sg of sceneGroups) {
  const sgCuts = sg.cutIds.map((id) => {
    const idx = cutsJson.findIndex((c) => c.id === id);
    return { clip: aeClips[idx], cut: cutsJson[idx] };
  });
  const sgFrames = sgCuts.reduce((s, x) => s + x.cut.frames, 0);
  const sgSec = +(sgFrames / OUT_FPS).toFixed(6);
  const sgMerged = path.join(CFR48_DIR, `${sg.id}_merged48.mp4`);
  const sgOutDir = path.join(VFX_OUT, sg.id);
  const sgOutMp4 = path.join(sgOutDir, `RIVET_${sg.id}_AE48_납품.mp4`);
  const sgNormalized = path.join(sgOutDir, `RIVET_${sg.id}_norm48.mp4`);

  if (fs.existsSync(sgNormalized) && fs.statSync(sgNormalized).size > 1_000_000) {
    const existingMeta = probeVideoMeta(sgNormalized);
    if (Math.abs(existingMeta.pkts - sgFrames) <= 2) {
      console.log(`▶ [${sg.id}] 이미 완료된 AE48 씬 재사용 (${existingMeta.pkts}f)`);
      aeSceneOutputs.push({ id: sg.id, file: sgNormalized, frames: sgFrames });
      continue;
    }
  }

  if (sgCuts.length === 1) {
    fs.copyFileSync(sgCuts[0].clip.file, sgMerged);
  } else {
    const ci = [];
    const fp = [];
    sgCuts.forEach((x, i) => {
      ci.push('-i', x.clip.file);
      fp.push(`[${i}:v]trim=start_frame=0:end_frame=${x.cut.frames},setpts=PTS-STARTPTS[v${i}]`);
    });
    const vc = sgCuts.map((_, i) => `[v${i}]`).join('') + `concat=n=${sgCuts.length}:v=1:a=0,setpts=N/(${OUT_FPS}*TB)[vout]`;
    run('ffmpeg', [
      '-y', '-v', 'error', ...ci,
      '-filter_complex', fp.join(';') + ';' + vc,
      '-map', '[vout]', '-fps_mode', 'cfr', '-r', String(OUT_FPS),
      '-c:v', 'libx264', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-an', sgMerged,
    ]);
  }

  const sgMeta = probeVideoMeta(sgMerged);
  const sgUseSec = Math.min(sgSec, +((sgMeta.pkts - 1) / OUT_FPS).toFixed(6));
  fs.mkdirSync(sgOutDir, { recursive: true });

  const endcardCfg = sg.endcardMode === 'fadeIn'
    ? { file: '../에셋/rivet_endcard.svg', startSec: 0.20, fadeInSec: 0.45, scalePct: 100, threeD: false, collapseTransformation: true }
    : sg.endcardMode === 'hold'
    ? { file: '../에셋/rivet_endcard.svg', startSec: 0, fadeInSec: 0, scalePct: 100, threeD: false, collapseTransformation: true }
    : undefined;

  const sgPlan = {
    version: 1,
    mode: 'ai-direct',
    title: `RIVET_INTRO_${sg.id}_48FPS — AE 2027 ${sg.bpc}bpc Linear 48fps`,
    comp: {
      name: `RIVET_${sg.id}_48FPS`,
      width: 1080,
      height: 1920,
      fps: OUT_FPS,
      bitsPerChannel: sg.bpc,
      bgColor: [0.03, 0.04, 0.06],
    },
    clips: [
      { id: 'MAIN', file: sgMerged, inSec: 0, durationSec: sgUseSec, opticalFlow: false },
    ],
    ...(endcardCfg ? { endcard: endcardCfg } : {}),
    effects: {
      glow: { enabled: true, threshold: 95, radius: 14, intensity: 0.03 },
      vignette: { enabled: true, amount: 0.07, featherPx: 460 },
    },
    output: {
      file: `RIVET_${sg.id}_AE48.mov`,
      renderSettingsTemplate: 'Best Settings',
      outputModuleTemplate: 'High Quality',
    },
  };
  const sgPlanPath = path.join(VFX_DIR, `vfx_계획_${sg.id}.json`);
  fs.writeFileSync(sgPlanPath, JSON.stringify(sgPlan, null, 2) + '\n', 'utf8');

  console.log(`\n▶ [${sg.id}] AE 2027 ${sg.bpc}bpc 48fps 렌더 시작 (${sgFrames}f · ${sgUseSec.toFixed(3)}s · endcard=${sg.endcardMode})`);
  run('node', [
    path.join(REPO, 'tools', 'vfx', '마감레일.mjs'),
    sgPlanPath, '--모드', 'ai직결', '--밖', sgOutDir, '--프로필', 'delivery', '--mfr', '1',
  ]);

  const sgMov = path.join(sgOutDir, `RIVET_${sg.id}_AE48.mov`);
  const sgSrc = fs.existsSync(sgMov) ? sgMov : sgOutMp4;
  const sgDur = probeDur(sgSrc);
  if (Math.abs(sgDur - sgUseSec) > 0.35) {
    throw new Error(`[${sg.id}] AE48 렌더 길이 불일치: 기대 ${sgUseSec.toFixed(2)}s, 실제 ${sgDur.toFixed(2)}s`);
  }
  run('ffmpeg', [
    '-y', '-v', 'error', '-i', sgSrc,
    '-vf', `scale=1080:1920,setsar=1,trim=start_frame=0:end_frame=${sgFrames},tpad=stop_mode=clone:stop_duration=0.1,trim=start_frame=0:end_frame=${sgFrames},setpts=N/(${OUT_FPS}*TB),setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
    '-fps_mode', 'cfr', '-r', String(OUT_FPS),
    '-c:v', 'libx264', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-an', sgNormalized,
  ]);
  try { fs.rmSync(sgMov, { force: true }); } catch {}
  aeSceneOutputs.push({ id: sg.id, file: sgNormalized, frames: sgFrames });
}

// 대표 vfx_계획.json 기록 및 9개 AE 48fps 씬을 단일 ae48_master.mp4로 무손실 합본
function writeSafe(filePath, content) {
  const tmp = filePath + '.tmp.' + process.pid;
  fs.writeFileSync(tmp, content, 'utf8');
  try { fs.rmSync(filePath, { force: true }); } catch {}
  try { fs.renameSync(tmp, filePath); } catch {
    fs.copyFileSync(tmp, filePath);
    try { fs.rmSync(tmp, { force: true }); } catch {}
  }
}
const planPath = path.join(VFX_DIR, 'vfx_계획.json');
writeSafe(planPath, JSON.stringify({
  version: 1,
  mode: 'ai-direct',
  title: 'RIVET_INTRO_MN_48FPS — AE 2027 Linear 9씬 분할 48fps 마감 + 순백 무광 벡터 RIVET 워드마크',
  comp: { name: 'RIVET_INTRO_48FPS', width: 1080, height: 1920, fps: OUT_FPS, bitsPerChannel: 32, bgColor: [0.03, 0.04, 0.06] },
  clips: aeClips,
  endcard: { file: '../에셋/rivet_endcard.svg', startSec: +(outroStartSec + 0.20).toFixed(2), fadeInSec: 0.45, scalePct: 100, threeD: false, collapseTransformation: true },
  effects: { glow: { enabled: true, threshold: 95, radius: 14, intensity: 0.03 }, vignette: { enabled: true, amount: 0.07, featherPx: 460 } },
}, null, 2) + '\n');

const ae48ForRemotion = path.join(REM, 'public', 'ae48_master.mp4');
const scInputs = [];
const scFilters = [];
aeSceneOutputs.forEach((s, i) => {
  scInputs.push('-i', s.file);
  scFilters.push(`[${i}:v]trim=start_frame=0:end_frame=${s.frames},setpts=PTS-STARTPTS[sv${i}]`);
});
const scConcat = aeSceneOutputs.map((_, i) => `[sv${i}]`).join('') + `concat=n=${aeSceneOutputs.length}:v=1:a=0,setpts=N/(${OUT_FPS}*TB),setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[svout]`;
run('ffmpeg', [
  '-y', '-v', 'error', ...scInputs,
  '-filter_complex', scFilters.join(';') + ';' + scConcat,
  '-map', '[svout]', '-fps_mode', 'cfr', '-r', String(OUT_FPS),
  '-c:v', 'libx264', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  '-an', ae48ForRemotion,
]);
const aeMasterMov = path.join(VFX_OUT, 'RIVET_INTRO_AE48.mov');
const bd = runOut('ffmpeg', ['-i', ae48ForRemotion, '-vf', 'blackdetect=d=0.4:pix_th=0.10', '-an', '-f', 'null', '-']);
if (/black_start:/.test(bd)) {
  throw new Error('AE48 최종 합본에 검은 구간 검출됨:\n' + bd.split('\n').filter((l) => /black_/.test(l)).join('\n'));
}
console.log('▶ 6씬 AE 32bpc 48fps 마스터 합본 완료:', ae48ForRemotion, '크기:', fs.statSync(ae48ForRemotion).size);

// ── 3단계: Remotion 48fps 박스 없는 에디토리얼 타이포 + 마스터 보컬 + 록 BGM + SFX 합성 ──
writeSafe(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n');
const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const assembledRaw = path.join(remOutDir, 'assembled_raw.mp4');

run('node', [
  path.join(REM, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'),
  'render', 'rivet-intro-mn', assembledRaw, '--codec', 'h264', '--crf', '14', '--concurrency', '4',
], REM);

// ── 4단계: 최종 방송/SNS 납품 마스터 인코딩(BT.709 · 12Mbps · 48fps · faststart) + -14.5 LUFS 음량마감 ──
const muxedMp4 = path.join(VFX_OUT, 'RIVET_INTRO_AE_소리합침.mp4');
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

// 표지(C01 골든아워 루프탑 RIVET 4인 단체 선명 프레임) + 주요 6장 검토 띠 생성
run('ffmpeg', ['-y', '-v', 'error', '-i', finalVideo, '-vf', "select='eq(n\\,58)'", '-fps_mode', 'vfr', '-frames:v', '1', path.join(PUB, 'cover.png')]);
const keyIds = ['C01', 'C02', 'C03a', 'C04a', 'C05', 'C06a'];
const selectExpr = keyIds
  .map((id) => cutsJson.find((c) => c.id === id))
  .filter(Boolean)
  .map((c) => `eq(n\\,${c.startFrame + Math.floor(c.frames * 0.55)})`)
  .join('+');
run('ffmpeg', [
  '-y', '-v', 'error',
  '-i', finalVideo,
  '-vf', `select='${selectExpr}',scale=450:-1,tile=3x2`,
  '-fps_mode', 'vfr', '-frames:v', '1',
  path.join(EP, '검토_6장띠.jpg'),
]);

try { fs.rmSync(aeMasterMov, { force: true }); } catch {}
console.log('\n✅ RIVET_INTRO_MN 48fps Optical Flow + 박스 없는 에디토리얼 마감 완료:', finalVideo, '총길이:', totalSec.toFixed(2) + 's');
