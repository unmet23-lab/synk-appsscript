// 코너 정규화 · 1.800초 징글 · PCM 샘플 단위 무손실 합본 · chapters.json 이중 타임스탬프 · 35~60분 단일 판정(설계 v4 §2 · §5-1).
import fs from 'node:fs';
import path from 'node:path';
import { SAMPLE_RATE, CHANNELS, JINGLE_SAMPLES, inputArgs, runFfmpeg, readWavInfo, assertStandardWav, sha256File, wavHeader, writeFully, copyPcm, writeWav, writeJsonAtomic, withFileLockSync, renameWithRetry } from './공용.mjs';

export const DURATION_LIMITS = { minSec: 35 * 60, maxSec: 60 * 60, maxCorners: 5 };
export const LOUDNORM = 'loudnorm=I=-16:TP=-1.5:LRA=11';

/** 원본 코너 오디오 → 48kHz 스테레오 16-bit PCM WAV + loudnorm. 받아쓰기와 합본이 같은 이 파일을 쓴다. */
export function normalizeCorner(src, dst, { ffmpeg } = {}) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const tmp = `${dst}.${process.pid}.tmp.wav`;
  runFfmpeg([...inputArgs(src), '-vn', '-map_metadata', '-1', '-af', LOUDNORM, '-ar', String(SAMPLE_RATE), '-ac', String(CHANNELS), '-c:a', 'pcm_s16le', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'wav', tmp], { bin: ffmpeg });
  renameWithRetry(tmp, dst);
  const info = assertStandardWav(readWavInfo(dst), dst);
  return { wavPath: dst, wavSha256: sha256File(dst), samples: info.totalSamples };
}

/** 정확히 86,400샘플(1.800초) 48kHz 스테레오 PCM 징글을 직접 합성한다(사인 2화음 + 코사인 페이드 인/아웃). */
export function synthesizeJingle(file, { samples = JINGLE_SAMPLES, tones = [523.25, 659.25], amplitude = 0.22, fadeInSec = 0.12, fadeOutSec = 0.6 } = {}) {
  const pcm = new Int16Array(samples * CHANNELS);
  const fi = Math.round(fadeInSec * SAMPLE_RATE), fo = Math.round(fadeOutSec * SAMPLE_RATE);
  for (let i = 0; i < samples; i += 1) {
    const t = i / SAMPLE_RATE;
    let v = 0;
    for (const f of tones) v += Math.sin(2 * Math.PI * f * t) * amplitude;
    let env = 1;
    if (i < fi) env = 0.5 - 0.5 * Math.cos(Math.PI * i / fi);
    else if (i >= samples - fo) env = 0.5 - 0.5 * Math.cos(Math.PI * (samples - 1 - i) / fo);
    const s = Math.max(-32768, Math.min(32767, Math.round(v * env * 32767)));
    pcm[i * 2] = s; pcm[i * 2 + 1] = s;
  }
  writeWav(file, pcm);
  const info = assertStandardWav(readWavInfo(file), file);
  if (info.totalSamples !== samples) throw new Error(`징글 샘플 수가 ${info.totalSamples}입니다(기대 ${samples}).`);
  return { path: file, samples, sha256: sha256File(file) };
}

/** 35~60분 단일 기준. 35분 미만이면 5코너 전까지 needs_reserve, 그 뒤엔 held_duration. 60분 초과는 held_duration. */
export function judgeDuration(totalSamples, cornerCount, limits = DURATION_LIMITS) {
  const { minSec, maxSec, maxCorners } = { ...DURATION_LIMITS, ...limits };
  const totalSec = totalSamples / SAMPLE_RATE;
  if (totalSec > maxSec) return { status: 'held_duration', reason: 'over_max', totalSec };
  if (totalSec < minSec) return cornerCount < maxCorners ? { status: 'needs_reserve', reason: 'under_min', totalSec } : { status: 'held_duration', reason: 'under_min_after_reserve', totalSec };
  return { status: 'ok', totalSec };
}

/** 코너 N개 + 징글 N-1개의 샘플 위치(chapters.json 본문)를 계산한다. 1부의 징글 칸은 null. */
export function planChapters(corners, jingleSamples = JINGLE_SAMPLES) {
  let cursor = 0;
  const out = corners.map((c, i) => {
    const jingleStartSample = i === 0 ? null : cursor;
    if (i > 0) cursor += jingleSamples;
    const audioStartSample = cursor;
    cursor += c.samples;
    return {
      index: c.index ?? i + 1, title: c.title || `${i + 1}부`,
      jingleStartSample, jingleStartSec: jingleStartSample === null ? null : jingleStartSample / SAMPLE_RATE,
      audioStartSample, audioStartSec: audioStartSample / SAMPLE_RATE,
      samples: c.samples, durationSec: c.samples / SAMPLE_RATE, ...(c.wavSha256 ? { wavSha256: c.wavSha256 } : {}),
    };
  });
  return { corners: out, totalSamples: cursor, totalSec: cursor / SAMPLE_RATE };
}

/**
 * 정규화된 corner_0N.wav들과 징글을 PCM 샘플 단위로 이어 episode_full.wav를 만들고, 최종 1회 AAC(episode_full.m4a)로 굽는다.
 * 분량이 35~60분 밖이면 소리를 만들지 않고 지난 chapters.json을 치운 뒤 needs_reserve / held_duration을 돌려준다(assembly_verdict.json에 기록).
 * 회차 하나는 한 번에 한 합본만 한다(assemble.lock).
 */
export function assembleEpisode(options) {
  fs.mkdirSync(options.outDir, { recursive: true });
  return withFileLockSync(path.join(options.outDir, 'assemble.lock'), 'assemble', () => assemble(options));
}
function assemble({ corners, outDir, jinglePath = path.join(outDir, 'jingle.wav'), limits, encodeAac = true, ffmpeg, aacBitrate = '192k' }) {
  if (!corners.length) throw new Error('합칠 코너가 없습니다.');
  const infos = corners.map((c) => {
    const info = assertStandardWav(readWavInfo(c.wavPath), c.wavPath);
    if (c.samples !== undefined && c.samples !== info.totalSamples) throw new Error(`${c.wavPath}: 기록된 샘플 수 ${c.samples}와 실제 ${info.totalSamples}가 다릅니다.`);
    return info;
  });
  // 해시와 길이는 입력 기록을 믿지 않고 지금 디스크의 WAV에서 다시 잰다.
  const enriched = corners.map((c, i) => ({ ...c, samples: infos[i].totalSamples, wavSha256: sha256File(c.wavPath) }));
  const plan = planChapters(enriched);
  const verdict = judgeDuration(plan.totalSamples, corners.length, limits);
  // 실제 적용한 하한. 기본(35분)과 다를 때만 chapters · assembly_verdict에 봉인해 패키지 단계가 같은 기준으로 검사하게 한다.
  const appliedMinSec = limits?.minSec ?? DURATION_LIMITS.minSec;
  const minSecSeal = appliedMinSec !== DURATION_LIMITS.minSec ? { minSec: appliedMinSec } : {};
  const chaptersPath = path.join(outDir, 'chapters.json');
  const verdictPath = path.join(outDir, 'assembly_verdict.json');
  if (verdict.status !== 'ok') {
    // 옛 챕터를 먼저 치운다: 여기서 멈춰도 지난 통과 기록으로 발행되지 않는다.
    if (fs.existsSync(chaptersPath)) renameWithRetry(chaptersPath, path.join(outDir, '이전_chapters.json'));
    writeJsonAtomic(verdictPath, { status: verdict.status, totalSec: verdict.totalSec, ...minSecSeal, checkedAt: new Date().toISOString() });
    return { ...verdict, plan };
  }

  if (!fs.existsSync(jinglePath)) synthesizeJingle(jinglePath);
  const jingle = assertStandardWav(readWavInfo(jinglePath), jinglePath);
  if (jingle.totalSamples !== JINGLE_SAMPLES) throw new Error(`징글이 ${jingle.totalSamples}샘플입니다(정확히 ${JINGLE_SAMPLES} 필요).`);

  const wavPath = path.join(outDir, 'episode_full.wav');
  const m4aFinal = path.join(outDir, 'episode_full.m4a');
  const wavTmp = path.join(outDir, `episode_full.${process.pid}.tmp.wav`);
  const m4aTmp = path.join(outDir, `episode_full.${process.pid}.tmp.m4a`);
  const chaptersTmp = `${chaptersPath}.${process.pid}.tmp`, verdictTmp = `${verdictPath}.${process.pid}.tmp`;
  const briefFile = path.join(outDir, 'brief.json');
  const dataBytes = plan.totalSamples * 4;
  if (dataBytes > 0xFFFFFFFF - 36) throw new Error('WAV 4GB 상한을 넘습니다.');
  try {
    const fd = fs.openSync(wavTmp, 'w');
    let written = 0;
    try {
      writeFully(fd, wavHeader(dataBytes));
      enriched.forEach((c, i) => {
        if (i > 0) written += copyPcm(jinglePath, jingle, fd);
        written += copyPcm(c.wavPath, infos[i], fd);
      });
    } finally { fs.closeSync(fd); }
    if (written !== plan.totalSamples) throw new Error(`합본 샘플 수 ${written} ≠ 계획 ${plan.totalSamples}`);
    if (readWavInfo(wavTmp).totalSamples !== plan.totalSamples) throw new Error('합본 WAV 헤더 샘플 수가 계획과 다릅니다.');
    if (encodeAac) runFfmpeg([...inputArgs(wavTmp), '-c:a', 'aac', '-b:a', aacBitrate, '-movflags', '+faststart', m4aTmp], { bin: ffmpeg });
    const episodeWavSha256 = sha256File(wavTmp);
    const chapters = {
      schema: 'synkbrief-radio-chapters/v1', sampleRate: SAMPLE_RATE, channels: CHANNELS, jingleSamples: JINGLE_SAMPLES,
      totalSamples: plan.totalSamples, totalSec: plan.totalSec, wavSha256: episodeWavSha256, episodeWavSha256,
      ...(fs.existsSync(briefFile) ? { briefSha256: sha256File(briefFile) } : {}), verdict: { status: 'ok', totalSec: plan.totalSec, ...minSecSeal }, corners: plan.corners,
    };
    fs.writeFileSync(verdictTmp, `${JSON.stringify({ status: 'ok', totalSec: plan.totalSec, ...minSecSeal, episodeWavSha256, checkedAt: new Date().toISOString() }, null, 2)}\n`);
    fs.writeFileSync(chaptersTmp, `${JSON.stringify(chapters, null, 2)}\n`);
    // WAV · AAC · 챕터가 모두 준비된 뒤에만 한 묶음으로 바꾼다. AAC를 굽지 않으면 옛 m4a도 남기지 않는다.
    commitTogether([[wavTmp, wavPath], [encodeAac ? m4aTmp : null, m4aFinal], [chaptersTmp, chaptersPath], [verdictTmp, verdictPath]]);
    return { status: 'ok', totalSec: plan.totalSec, wavPath, m4aPath: encodeAac ? m4aFinal : null, chapters };
  } finally {
    for (const f of [wavTmp, m4aTmp, chaptersTmp, verdictTmp]) fs.rmSync(f, { force: true });
  }
}

/** [임시, 최종] 파일들을 차례로 바꾸다가 하나라도 실패하면 먼저 바꾼 것까지 옛 파일로 되돌린다. */
export function commitTogether(pairs, { rename = renameWithRetry } = {}) {
  const done = [];
  try {
    for (const [tmp, final] of pairs) {
      const backup = fs.existsSync(final) ? `${final}.${process.pid}.bak` : null;
      const step = { final, backup, placed: false };
      if (backup) rename(final, backup);
      done.push(step);
      if (tmp) { rename(tmp, final); step.placed = true; }
    }
  } catch (error) {
    for (const { final, backup, placed } of done.reverse()) {
      if (placed) fs.rmSync(final, { force: true });
      if (backup) renameWithRetry(backup, final);
    }
    throw error;
  }
  for (const { backup } of done) if (backup) { try { fs.rmSync(backup, { force: true }); } catch { /* 남아도 최종 세트에는 영향 없음 */ } }
}
