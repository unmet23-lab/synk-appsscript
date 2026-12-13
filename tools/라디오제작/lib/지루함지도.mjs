// 지루함 지도 — 회차 문장(sentences.json)과 선택한 episode_full.wav로 1분마다 늘어짐을 점수로 매기고, 다음 회차 진행 안내로 되먹인다.
// 진행 안내 문장(pacingRules)에는 아라비아 숫자를 넣지 않는다(브리프의 사실 기준표 숫자와 섞이지 않게). 숫자는 stats 같은 JSON 칸에만 둔다.
import fs from 'node:fs';
import dsp from '../../synkbrief-radio-render/native.cjs';
import path from 'node:path';
import { readWavInfo } from './공용.mjs';

export const BOREDOM_SCHEMA = 'synkbrief-radio-boredom/v1';
export const FEEDBACK_SCHEMA = 'synkbrief-radio-next-brief-feedback/v1';
export const FEEDBACK_FILE = 'next_brief_feedback.json';
export const HOTSPOT_SCORE = 55;
const HOTSPOT_MAX = 5;
const MIN_TAIL_SEC = 10;
const WAV_SILENCE_DB = -50;
const WAV_FRAME_SEC = 0.1;
/** 디지털 완전 무음(-Infinity dB)인 구간에 매기는 바닥값. */
export const SILENT_FLOOR_DB = -96;

const round = (x, n = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);
const toDb = (power) => (power > 0 ? 10 * Math.log10(power) : -Infinity);
const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function normalizeSentences(sentences) {
  if (!Array.isArray(sentences)) throw new Error('sentences는 배열이어야 합니다.');
  return sentences
    .map((s) => ({ startSec: Number(s?.startMs) / 1000, endSec: Number(s?.endMs) / 1000, text: String(s?.text ?? ''), speaker: s?.speaker == null ? '' : String(s.speaker) }))
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec >= s.startSec)
    .sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
}

/** 문장 사이 빈 구간([시작, 끝] 초): 처음부터 첫 문장, 문장과 문장 사이, 마지막 문장부터 끝까지. */
function transcriptGaps(sents, totalSec) {
  const gaps = [];
  let reach = 0;
  for (const s of sents) {
    if (s.startSec > reach) gaps.push([reach, s.startSec]);
    reach = Math.max(reach, s.endSec);
  }
  if (totalSec > reach) gaps.push([reach, totalSec]);
  return gaps;
}

/** WAV를 0.1초 프레임으로 훑어 프레임별 전력과 -50 dBFS 아래 무음 구간을 얻는다(16-bit PCM). */
export function scanWav(wavPath) {
  const info = readWavInfo(wavPath);
  if (info.audioFormat !== 1 || info.bitsPerSample !== 16) throw new Error(`16-bit PCM WAV만 읽습니다: ${path.basename(wavPath)}`);
  const frameLen = Math.max(1, Math.round(info.sampleRate * WAV_FRAME_SEC));
  const frames = Math.ceil(info.totalSamples / frameLen);
  const native = dsp('wav-boredom-map', wavPath, info);
  const power = new Float64Array(native?.power ?? frames);
  if (!native) {
    const chunkFrames = frameLen * 600;
    const buf = Buffer.allocUnsafe(chunkFrames * info.blockAlign);
    const fd = fs.openSync(wavPath, 'r');
    try {
      for (let start = 0; start < info.totalSamples; start += chunkFrames) {
        const n = Math.min(chunkFrames, info.totalSamples - start);
        const bytes = n * info.blockAlign;
        let got = 0;
        while (got < bytes) {
          const r = fs.readSync(fd, buf, got, bytes - got, info.dataOffset + start * info.blockAlign + got);
          if (!r) throw new Error(`PCM 읽기가 일찍 끝났습니다: ${path.basename(wavPath)}`);
          got += r;
        }
        for (let f = 0; f < n; f += frameLen) {
          const m = Math.min(frameLen, n - f);
          let sum = 0;
          for (let k = 0; k < m; k += 1) {
            for (let c = 0; c < info.channels; c += 1) { const v = buf.readInt16LE(((f + k) * info.channels + c) * 2) / 32768; sum += v * v; }
          }
          power[(start + f) / frameLen] = sum / (m * info.channels);
        }
      }
    } finally { fs.closeSync(fd); }
  }
  // 시간축은 실제 프레임 길이(샘플 수 / 샘플레이트)로 잡는다. 11,025 Hz처럼 0.1초가 정수 샘플이 아니면
  // 명목값 0.1초를 곱할 때 35분 동안 누적 드리프트가 생기므로 쓰지 않는다.
  const stepSec = frameLen / info.sampleRate;
  const silences = [];
  let runStart = -1;
  for (let i = 0; i <= frames; i += 1) {
    const quiet = i < frames && toDb(power[i]) < WAV_SILENCE_DB;
    if (quiet && runStart < 0) runStart = i;
    if (!quiet && runStart >= 0) { silences.push([(runStart * frameLen) / info.sampleRate, Math.min(info.durationSec, (i * frameLen) / info.sampleRate)]); runStart = -1; }
  }
  return { engine: native?.engine ?? 'js', durationSec: info.durationSec, frameSec: stepSec, power, silences };
}

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** 버킷 [startSec, endSec)를 만든다. 마지막 버킷이 열 초 미만이면 바로 앞 버킷에 붙인다. */
function makeBuckets(totalSec, windowSec) {
  const out = [];
  for (let s = 0; s < totalSec; s += windowSec) out.push([s, Math.min(totalSec, s + windowSec)]);
  if (out.length >= 2 && out.at(-1)[1] - out.at(-1)[0] < MIN_TAIL_SEC) { const tail = out.pop(); out.at(-1)[1] = tail[1]; }
  return out;
}

/** 한 버킷의 지표로 0~100 지루함 점수를 매긴다. 완전 무음 구간은 적어도 늘어진 구간 기준점(HOTSPOT_SCORE)이다. */
export function scoreBoredom(m, { silenceThresholdSec = 5.0 } = {}) {
  let score = 0;
  if (m.sentenceCount >= 1 && m.dominantSpeakerShare > 0.7) score += 35 * Math.min(1, (m.dominantSpeakerShare - 0.7) / 0.3);
  score += m.speakerTurns === 0 ? 25 : m.speakerTurns === 1 ? 14 : m.speakerTurns === 2 ? 5 : 0;
  if (m.maxGapSec >= silenceThresholdSec) score += Math.min(25, 20 + (m.maxGapSec - silenceThresholdSec));
  else if (m.maxGapSec >= 3) score += 8;
  let low = 0;
  if (m.flags.includes('slow_pace')) low += 5 + 10 * (180 - m.charsPerMin) / 180;
  if (m.flags.includes('energy_dip')) low += 8;
  score += Math.min(15, low);
  if (m.isSilent) score = Math.max(score, HOTSPOT_SCORE);
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * 1분(windowSec) 단위 지루함 지도.
 * @returns {{ schema, windowSec, silenceThresholdSec, totalSec, wavFile, overallRmsDb, minutes: object[], summary: object }}
 */
export function analyzeBoredomMap({ sentences, wavPath = null, windowSec = 60, silenceThresholdSec = 5.0 } = {}) {
  if (!(windowSec > 0)) throw new Error(`windowSec는 0보다 커야 합니다: ${windowSec}`);
  const sents = normalizeSentences(sentences);
  const wav = wavPath ? scanWav(wavPath) : null;
  const totalSec = Math.max(sents.reduce((m, s) => Math.max(m, s.endSec), 0), wav?.durationSec || 0);
  const gaps = transcriptGaps(sents, totalSec);
  // 기준 이상 긴 침묵은 전체 타임라인에서 먼저 뽑고, 걸치는 모든 버킷에 침묵 전체 길이로 반영한다(분 경계를 걸친 침묵도 놓치지 않게).
  const longOnly = (list) => list.filter(([a, b]) => b - a >= silenceThresholdSec);
  const longTextGaps = longOnly(gaps), longWavGaps = wav ? longOnly(wav.silences) : [];
  let overallPower = null;
  if (wav && wav.power.length) overallPower = wav.power.reduce((a, b) => a + b, 0) / wav.power.length;
  const overallRmsDb = overallPower == null ? null : toDb(overallPower);

  const minutes = makeBuckets(totalSec, windowSec).map(([startSec, endSec], minuteIndex) => {
    const dur = endSec - startSec;
    const inBucket = sents.filter((s) => s.startSec >= startSec && (s.startSec < endSec || (endSec === totalSec && s.startSec <= endSec)));
    const chars = inBucket.reduce((n, s) => n + s.text.replace(/\s/g, '').length, 0);
    let speakerTurns = 0;
    for (let i = 1; i < inBucket.length; i += 1) if (inBucket[i].speaker !== inBucket[i - 1].speaker) speakerTurns += 1;
    const talk = new Map();
    for (const s of sents) {
      const t = overlap(s.startSec, s.endSec, startSec, endSec);
      if (t > 0) talk.set(s.speaker, (talk.get(s.speaker) || 0) + t);
    }
    const totalTalk = [...talk.values()].reduce((a, b) => a + b, 0);
    const [dominantSpeaker, dominantTime] = [...talk.entries()].sort((a, b) => b[1] - a[1])[0] || [null, 0];
    // 원고 공백과 실제 파형 무음을 따로 재고 큰 쪽을 쓴다(같은 침묵을 두 번 세지 않게).
    const clip = (list) => list.map(([a, b]) => overlap(a, b, startSec, endSec));
    const textGaps = clip(gaps), wavGaps = wav ? clip(wav.silences) : [];
    const touching = (list) => list.filter(([a, b]) => overlap(a, b, startSec, endSec) > 0);
    const longText = touching(longTextGaps), longWav = touching(longWavGaps);
    const maxGapSec = Math.max(0, ...textGaps, ...wavGaps, ...[...longText, ...longWav].map(([a, b]) => b - a));
    const longSilenceCount = Math.max(longText.length, longWav.length);
    let rmsDb = null, isSilent = false;
    if (wav) {
      const f0 = Math.floor(startSec / wav.frameSec), f1 = Math.min(wav.power.length, Math.ceil(endSec / wav.frameSec));
      let sum = 0;
      for (let i = f0; i < f1; i += 1) sum += wav.power[i];
      if (f1 > f0) {
        const db = toDb(sum / (f1 - f0));
        isSilent = db === -Infinity;
        rmsDb = isSilent ? SILENT_FLOOR_DB : round(db);
      }
    }
    const charsPerMin = dur > 0 ? round(chars / (dur / 60), 1) : 0;
    const dominantSpeakerShare = totalTalk > 0 ? round(dominantTime / totalTalk, 3) : 0;
    const flags = [];
    if (dominantSpeakerShare >= 0.85 && inBucket.length >= 2) flags.push('monologue_long');
    if (speakerTurns <= 1 && dur >= 45) flags.push('low_handoff');
    if (maxGapSec >= silenceThresholdSec) flags.push('long_silence_5s');
    if (charsPerMin > 0 && charsPerMin < 180) flags.push('slow_pace');
    if (rmsDb != null && overallRmsDb != null && Number.isFinite(overallRmsDb) && (isSilent || rmsDb <= overallRmsDb - 6)) flags.push('energy_dip');
    const m = {
      minuteIndex, startSec: round(startSec, 3), endSec: round(endSec, 3), label: `${mmss(startSec)}-${mmss(endSec)}`,
      sentenceCount: inBucket.length, chars, charsPerMin, speakerTurns, dominantSpeaker, dominantSpeakerShare,
      maxGapSec: round(maxGapSec, 2), longSilenceCount, rmsDb, flags,
    };
    if (isSilent) m.isSilent = true;
    m.boredomScore = scoreBoredom(m, { silenceThresholdSec });
    return m;
  });

  const flagCounts = {};
  for (const m of minutes) for (const f of m.flags) flagCounts[f] = (flagCounts[f] || 0) + 1;
  const scores = minutes.map((m) => m.boredomScore);
  return {
    schema: BOREDOM_SCHEMA, engine: wav?.engine ?? 'js', windowSec, silenceThresholdSec, totalSec: round(totalSec, 3), wavFile: wavPath ? path.basename(wavPath) : null,
    overallRmsDb: overallRmsDb == null || !Number.isFinite(overallRmsDb) ? null : round(overallRmsDb), minutes,
    summary: {
      minutes: minutes.length, meanScore: scores.length ? round(scores.reduce((a, b) => a + b, 0) / scores.length, 1) : 0, maxScore: scores.length ? Math.max(...scores) : 0,
      hotspotCount: minutes.filter((m) => m.boredomScore >= HOTSPOT_SCORE).length, flagCounts,
    },
  };
}

// 문제 유형별 진행 지침(아라비아 숫자 금지). 순서가 곧 안내 순서다.
const RULES = {
  monologue_long: '한 진행자가 길게 혼자 설명하지 말고, 서너 문장마다 상대 진행자가 질문이나 감탄, 일상 비유로 자연스럽게 치고 들어옵니다.',
  low_handoff: '핵심 개념을 꺼낸 직후 바로 반론이나 생활 예시를 주고받아 대화 박자를 촘촘히 유지합니다.',
  long_silence_5s: '문장 사이 공백이 길어지지 않게 자연스러운 추임새와 전환 질문으로 흐름을 잇습니다.',
  slow_pace: '설명이 늘어지는 대목에서는 문장을 짧게 끊고 핵심부터 말해 말의 밀도를 살립니다.',
  energy_dip: '목소리 힘이 빠지기 쉬운 중반에는 놀라운 사례나 가벼운 농담으로 분위기를 다시 끌어올립니다.',
};
export const KEEP_RULE = '직전 회차의 활기찬 티키타카 박자와 짧은 문답 호흡을 이번 회차에도 그대로 유지합니다.';

/** 지루함 지도에서 다음 회차 브리프(00 진행 안내)에 넣을 진행 템포 보정을 만든다. */
export function buildNextBriefFeedback(map, { sourceEpisode = null } = {}) {
  const minutes = Array.isArray(map?.minutes) ? map.minutes : [];
  const hotspots = minutes.filter((m) => m.boredomScore >= HOTSPOT_SCORE).sort((a, b) => b.boredomScore - a.boredomScore || a.minuteIndex - b.minuteIndex).slice(0, HOTSPOT_MAX);
  const hotFlags = new Set(hotspots.flatMap((m) => m.flags || []));
  const pacingRules = hotspots.length ? Object.keys(RULES).filter((f) => hotFlags.has(f)).map((f) => RULES[f]) : [KEEP_RULE];
  if (!pacingRules.length) pacingRules.push(RULES.low_handoff);
  const flagCounts = {};
  for (const m of minutes) for (const f of m.flags || []) flagCounts[f] = (flagCounts[f] || 0) + 1;
  const scores = minutes.map((m) => m.boredomScore);
  return {
    schema: FEEDBACK_SCHEMA, sourceEpisode,
    hotspotMinutes: hotspots.map((m) => ({ minuteIndex: m.minuteIndex, label: m.label, boredomScore: m.boredomScore, flags: [...(m.flags || [])] })),
    pacingRules,
    stats: {
      minutes: minutes.length, meanScore: scores.length ? round(scores.reduce((a, b) => a + b, 0) / scores.length, 1) : 0, maxScore: scores.length ? Math.max(...scores) : 0,
      hotspotCount: minutes.filter((m) => m.boredomScore >= HOTSPOT_SCORE).length, flagCounts,
    },
  };
}

export const FEEDBACK_FLAGS = Object.freeze(Object.keys(RULES));
const allowedFlags = (list) => (Array.isArray(list) ? list : []).filter((f) => typeof f === 'string' && Object.hasOwn(RULES, f));

/**
 * 00 진행 안내 끝에 붙일 마크다운 절. 검증된 되먹임(스키마 일치)이 아니면 빈 문자열.
 * 외부 JSON의 자유 문장(pacingRules)은 쓰지 않고, 허용된 플래그만 읽어 코드에 고정된 RULES 표에서 문장을 다시 짓는다(프롬프트 주입 · 숫자 오염 차단).
 */
export function formatFeedbackSection(feedback) {
  if (!feedback || typeof feedback !== 'object' || feedback.schema !== FEEDBACK_SCHEMA) return '';
  const hotspots = Array.isArray(feedback.hotspotMinutes) ? feedback.hotspotMinutes : [];
  const hotFlags = new Set(hotspots.flatMap((h) => allowedFlags(h?.flags)));
  // 늘어진 분의 플래그가 비어 있어도(또는 늘어진 분이 없어도) 통계에 잡힌 허용 플래그가 있으면 그 보정 지침을 반드시 싣는다
  const counts = feedback.stats?.flagCounts && typeof feedback.stats.flagCounts === 'object' ? feedback.stats.flagCounts : {};
  const statFlags = new Set(allowedFlags(Object.keys(counts)).filter((f) => Number(counts[f]) > 0));
  const flags = hotFlags.size ? hotFlags : statFlags.size ? statFlags : null;
  let rules;
  if (flags) rules = FEEDBACK_FLAGS.filter((f) => flags.has(f)).map((f) => RULES[f]);
  else rules = hotspots.length ? [RULES.low_handoff] : [KEEP_RULE];
  return ['## 5. 이전 회차 리듬 되먹임(진행 템포 보정)', ...rules.map((r) => `- ${r}`)].join('\n');
}

/** 되먹임 JSON을 허용된 칸만 남긴 깨끗한 객체로 고친다. 스키마가 다르면 오류. */
function sanitizeFeedback(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('되먹임이 JSON 객체가 아닙니다.');
  if (data.schema !== FEEDBACK_SCHEMA) throw new Error(`되먹임 스키마가 ${FEEDBACK_SCHEMA}가 아닙니다: ${String(data.schema).slice(0, 60)}`);
  if (data.hotspotMinutes != null && !Array.isArray(data.hotspotMinutes)) throw new Error('되먹임 hotspotMinutes가 배열이 아닙니다.');
  const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);
  const hotspotMinutes = (data.hotspotMinutes || []).filter((h) => h && typeof h === 'object')
    .map((h) => ({ minuteIndex: num(h.minuteIndex), label: typeof h.label === 'string' && /^\d{2,}:\d{2}-\d{2,}:\d{2}$/.test(h.label) ? h.label : null, boredomScore: num(h.boredomScore), flags: allowedFlags(h.flags) }));
  const counts = data.stats?.flagCounts && typeof data.stats.flagCounts === 'object' ? data.stats.flagCounts : {};
  const flagCounts = Object.fromEntries(allowedFlags(Object.keys(counts)).map((f) => [f, num(counts[f]) ?? 0]));
  return {
    schema: FEEDBACK_SCHEMA, sourceEpisode: typeof data.sourceEpisode === 'string' ? data.sourceEpisode : null, hotspotMinutes,
    stats: { minutes: num(data.stats?.minutes), meanScore: num(data.stats?.meanScore), maxScore: num(data.stats?.maxScore), hotspotCount: num(data.stats?.hotspotCount), flagCounts },
  };
}

/**
 * 회차 폴더면 그 안의 next_brief_feedback.json, .json 파일이면 그 파일을 읽어 검증된 되먹임을 돌려준다.
 * strict=false면 없거나 깨졌거나 스키마가 다를 때 null, strict=true(사용자가 --피드백을 명시)면 오류로 멈춘다.
 */
export function loadLatestBoredomFeedback(pathOrDir, { strict = false } = {}) {
  const fail = (msg) => { if (strict) throw new Error(msg); return null; };
  if (!pathOrDir) return fail('--피드백 경로가 비었습니다.');
  let file = pathOrDir;
  try { if (fs.statSync(pathOrDir).isDirectory()) file = path.join(pathOrDir, FEEDBACK_FILE); } catch { return fail(`--피드백 자리를 찾을 수 없습니다: ${path.basename(String(pathOrDir))}`); }
  if (!fs.existsSync(file)) return fail(`--피드백 자리에 ${FEEDBACK_FILE}이 없습니다: ${path.basename(String(pathOrDir))}`);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { return fail(`--피드백 JSON을 읽지 못했습니다(${path.basename(file)}): ${e.message}`); }
  try { return sanitizeFeedback(data); } catch (e) { return fail(`--피드백 검증 실패(${path.basename(file)}): ${e.message}`); }
}
