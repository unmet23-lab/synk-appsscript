#!/usr/bin/env node
// RIVET 한국어 수업 2편 — 교과서 한국어 vs 진짜 한국인 말투 4연발(LAB_리벳교과서_mn_20261209)
// 1단계: VFR 1:1 무손실 프레임 트림 → 컷별 독립 양방향 광학 흐름 48fps(aobmc+bidir+vsbmc, scd=none) + Lanczos 1080x1920 + 보컬 동기화
// 2단계: AE 2027 16bpc Linear 정식 마감(성수 바이닐 스튜디오 웜 글로우·미세 비네트·순백 무광 벡터 RIVET 워드마크, --mfr 1 OOM 방지)
// 3단계: Remotion 48fps 박스 없는 에디토리얼 타이포(우측 x <= 884px 안전선) + 마스터 보컬/록 BGM/SFX 합성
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
    id: 'C01a',
    kind: 'hook',
    srcId: 'C01',
    forceStart: 0.45,
    forceEnd: 2.30,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FBBF24',
    lines: ['Сурах бичиг биш, жинхэнэ солонгос!', 'Өдөр тутмын 4 ялгааг RIVET-тэй суръя!'],
    sfx: 'amp_hit.wav',
    noFadeOut: true,
  },
  {
    id: 'C01b',
    kind: 'hook',
    srcId: 'C01',
    forceStart: 2.30,
    forceEnd: 4.95,
    zoomScale: 1.12,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FBBF24',
    lines: ['Сурах бичиг биш, жинхэнэ солонгос!', 'Өдөр тутмын 4 ялгааг RIVET-тэй суръя!'],
    noFadeIn: true,
  },
  {
    id: 'C02a',
    kind: 'lesson',
    srcId: 'C02',
    vocalId: 'C02',
    forceStart: 1.25,
    forceEnd: 3.60,
    member: 'REA',
    role: 'RIVET',
    stepNum: 1,
    textbook: '어떻게 지내세요?',
    korean: '요즘 어때?',
    pron: 'ёжым өттэ?',
    accent: '#FBBF24',
    lines: ['Ойрд яаж байна гэж асуудаг!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C02b',
    kind: 'lesson',
    srcId: 'C02',
    forceStart: 3.90,
    forceEnd: 5.65,
    zoomScale: 1.06,
    member: 'REA',
    role: 'RIVET',
    stepNum: 1,
    textbook: '어떻게 지내세요?',
    korean: '요즘 어때?',
    pron: 'ёжым өттэ?',
    accent: '#FBBF24',
    lines: ['Ойрд яаж байна гэж асуудаг!'],
    noFadeIn: true,
  },
  {
    id: 'C03a',
    kind: 'lesson',
    srcId: 'C03',
    vocalId: 'C03',
    forceStart: 0.78,
    forceEnd: 3.45,
    member: 'BONI',
    role: 'RIVET',
    stepNum: 2,
    textbook: '감사합니다?',
    korean: '진짜 고마워!',
    pron: 'жинжжа комавө!',
    accent: '#38BDF8',
    lines: ['Найздаа үнэхээр баярлалаа гэхдээ!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C03b',
    kind: 'lesson',
    srcId: 'C03',
    forceStart: 4.10,
    forceEnd: 6.00,
    zoomScale: 1.06,
    member: 'BONI',
    role: 'RIVET',
    stepNum: 2,
    textbook: '감사합니다?',
    korean: '진짜 고마워!',
    pron: 'жинжжа комавө!',
    accent: '#38BDF8',
    lines: ['Найздаа үнэхээр баярлалаа гэхдээ!'],
    noFadeIn: true,
  },
  {
    id: 'C04a',
    kind: 'lesson',
    srcId: 'C04',
    vocalId: 'C04',
    forceStart: 0.75,
    forceEnd: 3.92,
    member: 'RUI',
    role: 'RIVET',
    stepNum: 3,
    textbook: '정말 그렇습니까?',
    korean: '어, 맞아 맞아!',
    pron: 'ө, мажа мажа!',
    accent: '#C4B5FD',
    lines: ['Яг тийм шүү гэж дэмжихдээ!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C04b',
    kind: 'lesson',
    srcId: 'C04',
    forceStart: 4.42,
    forceEnd: 6.00,
    zoomScale: 1.07,
    member: 'RUI',
    role: 'RIVET',
    stepNum: 3,
    textbook: '정말 그렇습니까?',
    korean: '어, 맞아 맞아!',
    pron: 'ө, мажа мажа!',
    accent: '#C4B5FD',
    lines: ['Яг тийм шүү гэж дэмжихдээ!'],
    noFadeIn: true,
  },
  {
    id: 'C05a',
    kind: 'lesson',
    srcId: 'C05',
    vocalId: 'C05',
    forceStart: 0.80,
    forceEnd: 3.46,
    member: 'KARIN',
    role: 'RIVET',
    stepNum: 4,
    textbook: '안녕히 가세요?',
    korean: '조심해서 가!',
    pron: 'жошимхэсө га!',
    accent: '#FDA4AF',
    lines: ['Болгоомжтой яваарай гэж үдэхдээ!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C05b',
    kind: 'lesson',
    srcId: 'C05',
    forceStart: 4.00,
    forceEnd: 5.95,
    zoomScale: 1.06,
    member: 'KARIN',
    role: 'RIVET',
    stepNum: 4,
    textbook: '안녕히 가세요?',
    korean: '조심해서 가!',
    pron: 'жошимхэсө га!',
    accent: '#FDA4AF',
    lines: ['Болгоомжтой яваарай гэж үдэхдээ!'],
    noFadeIn: true,
  },
  {
    id: 'C06a',
    kind: 'outro',
    srcId: 'C06',
    vocalId: 'C06',
    forceStart: 0.45,
    forceEnd: 3.85,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FDE68A',
    lines: ['Аль ялгаа нь хамгийн хэрэгтэй байсан бэ?', 'Нэгээс дөрөв хүртэл бичээрэй!'],
    sfx: 'whoosh_rock.wav',
    noFadeOut: true,
  },
  {
    id: 'C06b',
    kind: 'outro',
    srcId: 'C06',
    forceStart: 3.85,
    forceEnd: 5.02,
    zoomScale: 1.06,
    member: 'RIVET',
    role: 'SYNK LAB',
    accent: '#FDE68A',
    lines: ['Аль ялгаа нь хамгийн хэрэгтэй байсан бэ?', 'Нэгээс дөрөв хүртэл бичээрэй!'],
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
    ? 'eq=brightness=0.01:contrast=1.03:saturation=1.06'
    : 'eq=brightness=0.01:contrast=1.02:saturation=1.05';

  console.log(`  [${spec.id}] 원본 ${meta.pkts}pkts(${vidDur.toFixed(2)}s) → 프레임 ${startF24}..${endF24} (${frames24}f@24 → 광학흐름 ${frames48}f@48 · ${exactDurSec.toFixed(3)}s · zoom=${zoom})`);

  const optFlow = `minterpolate=fps=${OUT_FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none`;
  if (!fs.existsSync(cfr48Path) || fs.statSync(cfr48Path).size < 100000) {
    run('ffmpeg', [
      '-y', '-v', 'error', '-threads', '2',
      '-i', src,
      '-vf', `trim=start_frame=${startF24}:end_frame=${endF24},setpts=N/(${SRC_FPS}*TB),${optFlow},${scaleCrop},${grade},trim=start_frame=0:end_frame=${frames48},setpts=N/(${OUT_FPS}*TB)`,
      '-fps_mode', 'cfr', '-r', String(OUT_FPS),
      '-c:v', 'libx264', '-threads', '2', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-an', cfr48Path,
    ]);
  }
  const actualMeta = probeVideoMeta(cfr48Path);
  const actualFrames48 = actualMeta.pkts;
  const actualDurSec = +(Math.min(actualMeta.dur, actualFrames48 / OUT_FPS) - 0.001).toFixed(6);

  run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', audioSrc,
    '-vn',
    '-af', `atrim=start=${aStart}:duration=${(actualFrames48 / OUT_FPS).toFixed(4)},asetpts=PTS-STARTPTS,highpass=f=70,loudnorm=I=-15.8:TP=-2.0:LRA=7,alimiter=limit=0.78`,
    '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
    outRemVo,
  ]);

  if (spec.vocalId) {
    const outVocalWav = path.join(finalVocalDir, spec.vocalId + '.wav');
    if (!fs.existsSync(outVocalWav)) fs.copyFileSync(outRemVo, outVocalWav);
  }

  aeClips.push({
    id: spec.id,
    file: cfr48Path,
    inSec: 0,
    durationSec: actualDurSec,
    opticalFlow: false,
  });

  cutsJson.push({
    id: spec.id,
    kind: spec.kind,
    startFrame: cursor48,
    frames: actualFrames48,
    member: spec.member,
    role: spec.role,
    ...(spec.stepNum ? { stepNum: spec.stepNum } : {}),
    ...(spec.textbook ? { textbook: spec.textbook } : {}),
    ...(spec.korean ? { korean: spec.korean } : {}),
    ...(spec.pron ? { pron: spec.pron } : {}),
    ...(spec.noFadeIn ? { noFadeIn: true } : {}),
    ...(spec.noFadeOut ? { noFadeOut: true } : {}),
    lines: spec.lines,
    accent: spec.accent,
    voiceFile: spec.id + '.wav',
    ...(spec.sfx ? { sfx: spec.sfx } : {}),
  });
  cursor48 += actualFrames48;
}

const totalSec = +(cursor48 / OUT_FPS).toFixed(6);
const c06a = cutsJson.find((c) => c.id === 'C06a') || cutsJson[cutsJson.length - 1];
const outroStartSec = +(c06a.startFrame / OUT_FPS).toFixed(3);
console.log(`\n▶ 총 길이 확정: ${cursor48}프레임 @ ${OUT_FPS}fps (${totalSec.toFixed(3)}초) · 엔드카드 시작 ${(outroStartSec + 0.20).toFixed(2)}초`);
if (process.argv.includes('--1단계만')) {
  fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');
  console.log('✅ 1단계(48fps 광학흐름 + 보컬) 완료');
  process.exit(0);
}

// ── 2단계: 7구간 분할 Adobe After Effects 2027 16bpc ai직결 정식 마감(OOM 0% · 순백 RIVET 워드마크) ──
const ae48ForRemotion = path.join(REM, 'public', 'ae48_master.mp4');
if (process.argv.includes('--리모션만') && fs.existsSync(ae48ForRemotion) && fs.statSync(ae48ForRemotion).size > 1000000) {
  console.log('\n▶ --리모션만: 기존 AE 2027 16bpc 마스터 재사용 → 3~4단계 직행');
} else {
  const segGroups = [
    { name: 'S1_C01', ids: ['C01a', 'C01b'], endcard: null },
    { name: 'S2_C02', ids: ['C02a', 'C02b'], endcard: null },
    { name: 'S3_C03', ids: ['C03a', 'C03b'], endcard: null },
    { name: 'S4_C04', ids: ['C04a', 'C04b'], endcard: null },
    { name: 'S5_C05', ids: ['C05a', 'C05b'], endcard: null },
    { name: 'S6_C06a', ids: ['C06a'], endcard: { startSec: 0.20, fadeInSec: 0.45 } },
    { name: 'S7_C06b', ids: ['C06b'], endcard: { startSec: 0.00, fadeInSec: 0.00 } },
  ];
  const onlyS1 = process.argv.includes('--S1만');
  fs.rmSync(VFX_PASS, { recursive: true, force: true });
  fs.mkdirSync(VFX_DIR, { recursive: true });
  fs.mkdirSync(VFX_OUT, { recursive: true });

  const aeSegFiles = [];
  for (const grp of segGroups) {
    const segNorm = path.join(VFX_OUT, `${grp.name}_norm48.mp4`);
    if (onlyS1 && grp.name !== 'S1_C01' && fs.existsSync(segNorm) && fs.statSync(segNorm).size > 200000) {
      console.log(`  [${grp.name}] --S1만: 기존 AE 16bpc 구간 재사용 (${segNorm})`);
      aeSegFiles.push(segNorm);
      continue;
    }
    const segClips = aeClips.filter((c) => grp.ids.includes(c.id));
    const segList = path.join(CFR48_DIR, `${grp.name}_list.txt`);
    const segInMp4 = path.join(CFR48_DIR, `${grp.name}_in48.mp4`);
    fs.writeFileSync(segList, segClips.map((c) => `file '${c.file.replace(/\\/g, '/')}'`).join('\n') + '\n', 'utf8');
    run('ffmpeg', [
      '-y', '-v', 'error', '-threads', '2',
      '-f', 'concat', '-safe', '0', '-i', segList,
      '-vf', `setpts=N/(${OUT_FPS}*TB),setsar=1`,
      '-fps_mode', 'cfr', '-r', String(OUT_FPS),
      '-c:v', 'libx264', '-threads', '2', '-crf', '11', '-g', '24', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-an', segInMp4,
    ]);
    const sMeta = probeVideoMeta(segInMp4);
    const sDur = +(Math.min(sMeta.dur, sMeta.pkts / OUT_FPS) - 0.002).toFixed(6);
    const segOutDir = path.join(VFX_OUT, grp.name);
    fs.mkdirSync(segOutDir, { recursive: true });

    const segPlan = {
      version: 1,
      mode: 'ai-direct',
      title: `RIVET_TEXTBOOK_${grp.name} — After Effects 2027 16bpc 48fps`,
      comp: {
        name: `RIVET_TEXTBOOK_${grp.name}`,
        width: 1080,
        height: 1920,
        fps: OUT_FPS,
        bitsPerChannel: 16,
        bgColor: [0.06, 0.09, 0.11],
      },
      clips: [{ id: grp.name, file: segInMp4, inSec: 0, durationSec: sDur, opticalFlow: false }],
      ...(grp.endcard ? {
        endcard: {
          file: '../에셋/rivet_endcard.svg',
          startSec: grp.endcard.startSec,
          fadeInSec: grp.endcard.fadeInSec,
          scalePct: 100,
          threeD: false,
          collapseTransformation: true,
        },
      } : {}),
      effects: {
        glow: { enabled: true, threshold: 96, radius: 14, intensity: 0.025 },
        vignette: { enabled: true, amount: 0.05, featherPx: 480 },
      },
      output: {
        file: `RIVET_TEXTBOOK_${grp.name}.mov`,
        renderSettingsTemplate: 'Best Settings',
        outputModuleTemplate: 'High Quality',
      },
    };
    const segPlanPath = path.join(VFX_DIR, `vfx_${grp.name}.json`);
    fs.writeFileSync(segPlanPath, JSON.stringify(segPlan, null, 2) + '\n', 'utf8');

    run('node', [
      path.join(REPO, 'tools', 'vfx', '마감레일.mjs'),
      segPlanPath,
      '--모드', 'ai직결',
      '--밖', segOutDir,
      '--프로필', 'delivery',
      '--mfr', '1',
    ]);

    const segMov = path.join(segOutDir, `RIVET_TEXTBOOK_${grp.name}.mov`);
    const segMp4 = path.join(segOutDir, `RIVET_TEXTBOOK_${grp.name}_납품.mp4`);
    const bdSeg = runOut('ffmpeg', ['-i', segMp4, '-vf', 'blackdetect=d=0.4:pix_th=0.10', '-an', '-f', 'null', '-']);
    if (/black_start:/.test(bdSeg)) {
      throw new Error(`AE ${grp.name} 납품 영상에 검은 구간 검출됨:\n` + bdSeg.split('\n').filter((l) => /black_/.test(l)).join('\n'));
    }
    const segTargetFrames = cutsJson.filter((c) => grp.ids.includes(c.id)).reduce((a, b) => a + b.frames, 0);
    run('ffmpeg', [
      '-y', '-v', 'error', '-threads', '2',
      '-i', fs.existsSync(segMov) ? segMov : segMp4,
      '-vf', `scale=1080:1920,setsar=1,trim=start_frame=0:end_frame=${segTargetFrames},setpts=N/(${OUT_FPS}*TB),setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
      '-fps_mode', 'cfr', '-r', String(OUT_FPS),
      '-c:v', 'libx264', '-threads', '2', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-an', segNorm,
    ]);
    try { fs.rmSync(segMov, { force: true }); } catch {}
    aeSegFiles.push(segNorm);
  }

  const aeJoinList = path.join(VFX_OUT, 'ae_join_list.txt');
  fs.writeFileSync(aeJoinList, aeSegFiles.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n') + '\n', 'utf8');
  run('ffmpeg', [
    '-y', '-v', 'error', '-threads', '2',
    '-f', 'concat', '-safe', '0', '-i', aeJoinList,
    '-vf', `setpts=N/(${OUT_FPS}*TB),setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
    '-fps_mode', 'cfr', '-r', String(OUT_FPS),
    '-c:v', 'libx264', '-threads', '2', '-crf', '11', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-an', ae48ForRemotion,
  ]);
  const bdAll = runOut('ffmpeg', ['-i', ae48ForRemotion, '-vf', 'blackdetect=d=0.4:pix_th=0.10', '-an', '-f', 'null', '-']);
  if (/black_start:/.test(bdAll)) {
    throw new Error('최종 합본 AE48 마스터에 검은 구간 검출됨:\n' + bdAll);
  }
}

// ── 3단계: Remotion 48fps 박스 없는 에디토리얼 타이포 + 마스터 보컬 + 록 BGM + SFX 합성 ──
fs.writeFileSync(path.join(REM, 'src', 'cuts.json'), JSON.stringify(cutsJson, null, 2) + '\n', 'utf8');
const remOutDir = path.join(REM, 'out');
fs.mkdirSync(remOutDir, { recursive: true });
const assembledRaw = path.join(remOutDir, 'assembled_raw.mp4');

run('node', [
  path.join(REM, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'),
  'render', 'rivet-textbook-mn', assembledRaw, '--codec', 'h264', '--crf', '14', '--concurrency', '2',
], REM);

// ── 4단계: 최종 방송/SNS 납품 마스터 인코딩(BT.709 · 12Mbps · 48fps · faststart) + -14.5 LUFS 음량마감 ──
const muxedMp4 = path.join(VFX_OUT, 'RIVET_TEXTBOOK_AE_소리합침.mp4');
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

// 표지(C01 성수 바이닐 스튜디오 RIVET 4인 단체 선명 프레임) + 주요 6장 검토 띠 생성
run('ffmpeg', ['-y', '-v', 'error', '-i', finalVideo, '-vf', "select='eq(n\\,196)'", '-fps_mode', 'vfr', '-frames:v', '1', path.join(PUB, 'cover.png')]);
const keyIds = ['C01a', 'C02a', 'C03a', 'C04a', 'C05a', 'C06b'];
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

console.log('\n✅ RIVET_TEXTBOOK_MN 48fps Optical Flow + AE 2027 16bpc + 박스 없는 에디토리얼 마감 완료:', finalVideo, '총길이:', totalSec.toFixed(2) + 's');
