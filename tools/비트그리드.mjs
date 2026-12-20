#!/usr/bin/env node
// 비트그리드 — 트랙 A 오디오 선행(소리 먼저 → 그림 나중) 도구. 영상 생성 크레딧을 쓰기 전에 리듬을 확정한다.
//   node tools/비트그리드.mjs 분석 <오디오> [--밖 <beat_grid.json>] [--컷표 <컷표.json>] [--최대이동 0.25] [--json]
//   node tools/비트그리드.mjs 애니매틱 --계획 <애니매틱.json> --밖 <out.mp4> [--json]
// 1. 분석: ffmpeg로 오디오를 모노 16kHz s16le로 읽어 20ms 에너지 포락선 · 온셋(에너지 급상승 피크)을 구하고
//    bpm · beats · strongHits를 beat_grid.json(synk-beat-grid/v1)으로 남긴다. --컷표를 주면 컷 경계를 가장 가까운 비트에 맞추는 제안 표도 낸다.
// 2. 애니매틱: 시작 그림 + 컷 길이 + 가이드 음악/보이스를 묶어 재생 가능한 스틸 애니매틱 MP4(BT.709 태그)를 만든다.
//    애니매틱.json = { "audio": "가이드.wav", "width": 1080, "height": 1920, "fps": 24, "cuts": [{ "image": "c1.png", "durationSec": 2.5 }, ...] }
//    (상대 경로는 애니매틱.json 기준). 두 연출안의 리듬 · 호흡 · 타격감을 귀와 눈으로 먼저 비교한다.
// 외부 npm 패키지 없음. ffmpeg 경로는 FFMPEG_PATH 환경 변수 또는 PATH의 ffmpeg.
import fs from 'node:fs';
import audioKernels from './media-gate-rs/audio.cjs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'synk-beat-grid/v1';
export const SAMPLE_RATE = 16000;
export const FRAME_SEC = 0.02;
const MIN_BPM = 60, MAX_BPM = 200, PRIOR_BPM = 120;

const ffmpegBin = (opts = {}) => opts.ffmpegPath || process.env.FFMPEG_PATH || 'ffmpeg';
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** ffmpeg로 오디오를 모노 16kHz s16le PCM으로 읽어 Int16Array로 돌려준다. */
export function decodePcm(audioPath, opts = {}) {
  if (!audioPath || !fs.existsSync(audioPath)) throw new Error(`오디오가 없습니다: ${audioPath}`);
  const r = spawnSync(ffmpegBin(opts), ['-v', 'error', '-nostdin', '-i', audioPath, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', '-acodec', 'pcm_s16le', '-'],
    { maxBuffer: 1024 * 1024 * 1024, windowsHide: true });
  if (r.error) throw new Error(`ffmpeg를 실행하지 못했습니다: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg 디코드 실패(${r.status}): ${String(r.stderr || '').trim().slice(-400)}`);
  const buf = r.stdout;
  const n = Math.floor(buf.length / 2);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i += 1) out[i] = buf.readInt16LE(i * 2);
  return out;
}

/** 20ms 프레임 RMS 에너지 포락선(0~1). */
export function energyEnvelope(samples, sampleRate = SAMPLE_RATE, frameSec = FRAME_SEC) {
  const hop = Math.max(1, Math.round(sampleRate * frameSec));
  const fast = audioKernels.energy(samples, hop);
  if (fast) return fast;
  const frames = Math.ceil(samples.length / hop);
  const env = new Float64Array(frames);
  for (let f = 0; f < frames; f += 1) {
    let s = 0, n = 0;
    for (let i = f * hop; i < Math.min(samples.length, (f + 1) * hop); i += 1) { const v = samples[i] / 32768; s += v * v; n += 1; }
    env[f] = n ? Math.sqrt(s / n) : 0;
  }
  return env;
}

/** 온셋 세기 = 에너지의 양(+) 증가분(앞 프레임 대비). 첫 프레임은 침묵에서 시작한 것으로 본다. */
export function onsetStrength(env) {
  const out = new Float64Array(env.length);
  for (let i = 0; i < env.length; i += 1) out[i] = Math.max(0, env[i] - (i ? env[i - 1] : 0));
  return out;
}

function meanStd(xs) {
  let s = 0; for (const x of xs) s += x;
  const m = xs.length ? s / xs.length : 0;
  let v = 0; for (const x of xs) v += (x - m) ** 2;
  return { mean: m, std: xs.length ? Math.sqrt(v / xs.length) : 0 };
}

/** 온셋 피크(국소 최대 · 문턱 이상 · 최소 간격). [{ frame, sec, strength }] */
export function pickOnsets(flux, { frameSec = FRAME_SEC, k = 1.5, minGapSec = 0.1, window = 3 } = {}) {
  const { mean, std } = meanStd(flux);
  let max = 0; for (const x of flux) if (x > max) max = x;
  const thr = Math.max(mean + k * std, max * 0.1, 1e-4);
  const peaks = [];
  const minGap = Math.max(1, Math.round(minGapSec / frameSec));
  for (let i = 0; i < flux.length; i += 1) {
    const x = flux[i];
    if (x < thr) continue;
    let isMax = true;
    for (let j = Math.max(0, i - window); j <= Math.min(flux.length - 1, i + window); j += 1) {
      if (flux[j] > x || (flux[j] === x && j < i)) { isMax = false; break; }
    }
    if (!isMax) continue;
    const last = peaks.at(-1);
    if (last && i - last.frame < minGap) { if (x > last.strength) peaks[peaks.length - 1] = { frame: i, sec: i * frameSec, strength: x }; continue; }
    peaks.push({ frame: i, sec: i * frameSec, strength: x });
  }
  return peaks;
}

/** 자기상관으로 박 간격(프레임, 소수)을 찾는다. 120BPM 중심 로그 가우스 사전 확률로 배수 · 절반 박을 가린다. */
export function estimatePeriod(flux, { frameSec = FRAME_SEC, minBpm = MIN_BPM, maxBpm = MAX_BPM, priorBpm = PRIOR_BPM } = {}) {
  const minLag = Math.max(1, Math.floor(60 / maxBpm / frameSec));
  const maxLag = Math.min(flux.length - 2, Math.ceil(60 / minBpm / frameSec));
  if (maxLag <= minLag) return null;
  const { mean } = meanStd(flux);
  const x = Array.from(flux, (v) => v - mean);
  const ac = new Float64Array(maxLag + 2);
  for (let lag = Math.max(1, minLag - 1); lag <= maxLag + 1 && lag < x.length; lag += 1) {
    let s = 0; for (let i = lag; i < x.length; i += 1) s += x[i] * x[i - lag];
    ac[lag] = s / (x.length - lag);
  }
  let best = -1, bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    if (ac[lag] <= 0) continue;
    const bpm = 60 / (lag * frameSec);
    const w = Math.exp(-0.5 * (Math.log2(bpm / priorBpm) / 1.0) ** 2);
    const score = ac[lag] * w;
    if (score > bestScore) { bestScore = score; best = lag; }
  }
  if (best < 0) return null;
  // 포물선 보간으로 소수 간격
  const a = ac[best - 1] ?? ac[best], b = ac[best], c = ac[best + 1] ?? ac[best];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / denom)) : 0;
  let zero = 0; let n = 0; for (const v of x) { zero += v * v; n += 1; }
  const confidence = zero > 0 ? Math.max(0, Math.min(1, b / (zero / n))) : 0;
  return { lag: best + shift, confidence };
}

/**
 * 맞춘 비트 → { bpm, periodSec }. 비트 간격의 중앙값을 쓰되 격자 간격(periodSec)과 10% 넘게 어긋나면 격자 간격을 쓴다.
 * 비트가 1개 이하라 간격이 없으면 격자 간격으로 대신하고, 격자 간격도 쓸 수 없으면 bpm · periodSec 모두 null(NaN을 내지 않는다).
 */
export function bpmFromBeats(beats, periodSec) {
  const grid = Number.isFinite(periodSec) && periodSec > 0 ? periodSec : null;
  const bs = (beats || []).filter(Number.isFinite);
  const gaps = bs.slice(1).map((b, i) => b - bs[i]).filter((g) => g > 0).sort((p, q) => p - q);
  let use = grid;
  if (gaps.length) {
    const med = gaps.length % 2 ? gaps[(gaps.length - 1) / 2] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2;
    use = grid === null || Math.abs(med - grid) <= grid * 0.1 ? med : grid;
  }
  if (!(Number.isFinite(use) && use > 0)) return { bpm: null, periodSec: null };
  return { bpm: round(60 / use, 1), periodSec: round(use, 4) };
}

/** PCM 샘플 → 비트 그리드(순수 계산, ffmpeg 없이 시험할 수 있다). */
export function analyzePcm(samples, { sampleRate = SAMPLE_RATE, frameSec = FRAME_SEC, strongTop = null, source = null } = {}) {
  const env = energyEnvelope(samples, sampleRate, frameSec);
  const flux = onsetStrength(env);
  const onsets = pickOnsets(flux, { frameSec });
  const durationSec = samples.length / sampleRate;
  const period = estimatePeriod(flux, { frameSec });
  let beats = [], bpm = null, periodSec = null;
  if (period && onsets.length >= 2) {
    const P = period.lag;
    periodSec = P * frameSec;
    // 위상: 격자 위 온셋 세기 합이 가장 큰 시작점
    let bestPhase = 0, bestSum = -1;
    for (let ph = 0; ph < Math.ceil(P); ph += 1) {
      let s = 0;
      for (let t = ph; t < flux.length; t += P) { const i = Math.round(t); s += Math.max(flux[i] || 0, (flux[i - 1] || 0) * 0.5, (flux[i + 1] || 0) * 0.5); }
      if (s > bestSum) { bestSum = s; bestPhase = ph; }
    }
    const tol = Math.max(1, Math.round(P * 0.15));
    const raw = [];
    for (let t = bestPhase; t < flux.length; t += P) {
      // 격자 점 근처 온셋이 있으면 그 온셋으로 맞춘다(실제 타격 시각), 없으면 격자 그대로
      const near = onsets.filter((o) => Math.abs(o.frame - t) <= tol).sort((p, q) => Math.abs(p.frame - t) - Math.abs(q.frame - t))[0];
      raw.push((near ? near.frame : t) * frameSec);
    }
    beats = [...new Set(raw.map((s) => round(s)))].filter((s) => s < durationSec).sort((p, q) => p - q);
    ({ bpm, periodSec } = bpmFromBeats(beats, periodSec));
  }
  const top = Number.isInteger(strongTop) && strongTop > 0 ? strongTop : Math.max(1, Math.round(onsets.length * 0.25));
  const strongHits = [...onsets].sort((p, q) => q.strength - p.strength || p.frame - q.frame).slice(0, Math.min(top, onsets.length))
    .map((o) => round(o.sec)).sort((p, q) => p - q);
  return {
    schema: SCHEMA, source, sampleRate, frameSec, durationSec: round(durationSec), bpm, periodSec,
    confidence: period ? round(period.confidence, 3) : 0,
    beats, strongHits, onsets: onsets.map((o) => round(o.sec)),
  };
}

/** 오디오 파일 → 비트 그리드. opts.outJson이 있으면 beat_grid.json으로 쓴다. */
export function extractBeatGrid(audioPath, opts = {}) {
  const samples = decodePcm(audioPath, opts);
  const grid = analyzePcm(samples, { ...opts, source: path.basename(audioPath) });
  if (opts.outJson) {
    fs.mkdirSync(path.dirname(path.resolve(opts.outJson)), { recursive: true });
    fs.writeFileSync(opts.outJson, `${JSON.stringify(grid, null, 2)}\n`, 'utf8');
  }
  return grid;
}

const num = (...vs) => { for (const v of vs) { const n = typeof v === 'string' && v.trim() ? Number(v) : v; if (typeof n === 'number' && Number.isFinite(n)) return n; } return null; };

/** 컷 한 줄 → { id, start, end, dur }. SYNK seq 배열 줄([컷id, 시작초, ...])도 받는다. */
function cutRow(c) {
  if (Array.isArray(c)) return { id: c[0] ?? null, start: num(c[1]), end: null, dur: null };
  if (!c || typeof c !== 'object') return null;
  return { id: c.id ?? c.컷 ?? c.name ?? null, start: num(c.startSec, c.start, c.시작, c.시작초),
    end: num(c.endSec, c.end, c.끝, c.끝초), dur: num(c.durationSec, c.길이초, c.길이, c.duration) };
}

/**
 * 컷 목록 → 컷 경계(초) 목록. 받는 꼴: 숫자 배열(경계 초) · [{ startSec|start|시작, endSec|end|끝, durationSec|길이초|길이|duration }] ·
 * SYNK 컷표 seq 배열([컷id, 시작초, ...]) · { cuts | 컷 | seq: [...] }. 길이만 있으면 앞에서부터 누적한다.
 * 끝도 길이도 없고 시작만 있으면 다음 줄의 시작을 끝으로 보고, 마지막 줄은 totalSec(오디오 길이)을 끝으로 쓴다. 마지막 경계(끝)는 포함한다.
 */
export function cutBoundaries(cuts, { totalSec = null } = {}) {
  const list = Array.isArray(cuts) ? cuts : (cuts && (cuts.cuts || cuts.컷 || cuts.seq)) || [];
  if (list.every((c) => typeof c === 'number')) return list.filter(Number.isFinite).map((s, i) => ({ index: i, id: null, sec: s }));
  const rows = list.map(cutRow);
  const total = num(totalSec);
  const out = [];
  let cursor = 0;
  rows.forEach((c, i) => {
    if (!c) return;
    const s0 = c.start ?? cursor;
    let end = c.end;
    if (end === null && c.dur !== null) end = s0 + c.dur;
    if (end === null && c.start !== null) {
      const next = rows.slice(i + 1).find((r) => r && r.start !== null);
      end = next ? next.start : total;
    }
    if (end === null || !(end > s0)) return;
    out.push({ index: i, id: c.id ?? `컷${i + 1}`, sec: end });
    cursor = end;
  });
  return out;
}

/** 앞뒤 경계와 이 간격(초)보다 가까우면 같은 비트로 겹친 것으로 보고 맞추지 않는다(0초 컷 방지). */
export const MIN_CUT_GAP_SEC = 0.05;

/**
 * 컷 경계를 가장 가까운 비트에 맞추는 제안 표. maxShiftSec보다 멀면 그대로 두고 이유를 적는다.
 * 앞에서부터 차례로 확정하며, 맞출 비트는 앞 확정 경계 + 0.05초보다 엄격히 뒤이고 다음 원래 경계 - 0.05초보다 앞이어야 한다 —
 * 아니면(0.9초 · 1.1초 경계가 모두 1.0초 비트로 몰리는 경우) 원래 경계를 그대로 둔다. totalSec은 seq 컷표 마지막 줄의 끝(오디오 길이).
 */
export function snapCutsToBeats(cuts, beats, { maxShiftSec = 0.25, totalSec = null } = {}) {
  const bs = [...(beats || [])].filter(Number.isFinite).sort((a, b) => a - b);
  const bounds = cutBoundaries(cuts, { totalSec });
  let prev = 0;
  const rows = bounds.map((c, i) => {
    let near = null;
    for (const b of bs) if (near === null || Math.abs(b - c.sec) < Math.abs(near - c.sec)) near = b;
    const shift = near === null ? null : round(near - c.sec);
    const inRange = shift !== null && Math.abs(shift) <= maxShiftSec + 1e-9;
    const nextSec = bounds[i + 1]?.sec;
    const collides = inRange && (!(near > prev + MIN_CUT_GAP_SEC + 1e-9) || (nextSec !== undefined && !(near < nextSec - MIN_CUT_GAP_SEC - 1e-9)));
    const snapped = inRange && !collides;
    const reason = snapped ? null : near === null ? '비트 없음'
      : !inRange ? `가장 가까운 비트가 ${Math.abs(shift)}초 떨어져 ${maxShiftSec}초 상한을 넘음`
        : `가장 가까운 비트 ${round(near)}초가 앞뒤 컷 경계와 겹쳐(0초 컷 방지) 원래 경계를 그대로 둠`;
    const toSec = snapped ? round(near) : round(c.sec);
    prev = Math.max(prev, toSec);
    return { index: c.index, id: c.id, fromSec: round(c.sec), toSec, shiftSec: snapped ? shift : 0,
      nearestBeatSec: near === null ? null : round(near), snapped, ...(reason ? { reason } : {}) };
  });
  return { maxShiftSec, snappedCount: rows.filter((r) => r.snapped).length, total: rows.length, rows };
}

/** ffprobe 대신 ffmpeg 자체로는 길이를 알기 어려워, 계획의 컷 길이 합을 쓴다. */
const totalSec = (cuts) => cuts.reduce((s, c) => s + c.durationSec, 0);

/**
 * 스틸 애니매틱 MP4. cuts: [{ image, durationSec }], audioPath: 가이드 음악/보이스(없으면 무음 트랙).
 * H.264 yuv420p + 명시적 BT.709(색 공간 · 원색 · 전달 특성 · TV 범위) + AAC 오디오. 길이는 컷 합(6~30초 권장).
 */
export function buildStillAnimatic({ cuts, audioPath = null, outMp4, width = 1080, height = 1920, fps = 24, ffmpegPath = null, crf = 23 } = {}) {
  if (!Array.isArray(cuts) || !cuts.length) throw new Error('컷이 없습니다(cuts: [{ image, durationSec }]).');
  if (!outMp4) throw new Error('outMp4가 필요합니다.');
  for (const [i, c] of cuts.entries()) {
    if (!c?.image || !fs.existsSync(c.image)) throw new Error(`컷 ${i + 1}의 시작 그림이 없습니다: ${c?.image}`);
    if (!(Number.isFinite(c.durationSec) && c.durationSec > 0)) throw new Error(`컷 ${i + 1}의 durationSec가 0보다 커야 합니다.`);
  }
  if (audioPath && !fs.existsSync(audioPath)) throw new Error(`가이드 오디오가 없습니다: ${audioPath}`);
  const W = Math.round(width / 2) * 2, H = Math.round(height / 2) * 2;
  const dur = totalSec(cuts);
  const args = ['-v', 'error', '-nostdin', '-y'];
  for (const c of cuts) args.push('-loop', '1', '-framerate', String(fps), '-t', c.durationSec.toFixed(3), '-i', c.image);
  if (audioPath) args.push('-i', audioPath);
  else args.push('-f', 'lavfi', '-t', dur.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
  const chains = cuts.map((_, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${fps},format=yuv420p[v${i}]`);
  const filter = `${chains.join(';')};${cuts.map((_, i) => `[v${i}]`).join('')}concat=n=${cuts.length}:v=1:a=0,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vout]`;
  const a = cuts.length;
  args.push('-filter_complex', filter, '-map', '[vout]', '-map', `${a}:a:0`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709', '-pix_fmt', 'yuv420p', '-r', String(fps),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-af', 'apad', '-t', dur.toFixed(3), '-movflags', '+faststart', outMp4);
  fs.mkdirSync(path.dirname(path.resolve(outMp4)), { recursive: true });
  const started = Date.now();
  const r = spawnSync(ffmpegPath || process.env.FFMPEG_PATH || 'ffmpeg', args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`ffmpeg를 실행하지 못했습니다: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`애니매틱 굽기 실패(${r.status}): ${String(r.stderr || '').trim().slice(-600)}`);
  return { outMp4, durationSec: round(dur), width: W, height: H, fps, cuts: cuts.length, withAudio: Boolean(audioPath), color: 'bt709', elapsedMs: Date.now() - started,
    ...(dur < 6 || dur > 30 ? { warning: `애니매틱 길이 ${round(dur, 2)}초 — 6~30초를 권장합니다` } : {}) };
}

/** 애니매틱.json 읽기(상대 경로는 계획 파일 기준). */
export function loadAnimaticPlan(planFile) {
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const base = path.dirname(path.resolve(planFile));
  const abs = (p) => (p ? path.resolve(base, p) : null);
  const cuts = (plan.cuts || plan.컷 || []).map((c) => ({ image: abs(c.image || c.그림 || c.시작그림), durationSec: num(c.durationSec, c.길이초, c.길이) }));
  return { cuts, audioPath: abs(plan.audio || plan.audioPath || plan.음악 || plan.가이드), width: num(plan.width) ?? 1080, height: num(plan.height) ?? 1920, fps: num(plan.fps) ?? 24 };
}

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--도움' || a === '--help') o.help = true;
    else if (['--밖', '--계획', '--컷표', '--최대이동'].includes(a)) {
      if (argv[i + 1] === undefined) throw new Error(`${a} 뒤에 값이 필요합니다.`);
      o[a.slice(2)] = argv[++i];
    } else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else o._.push(a);
  }
  return o;
}

/** 두 경로가 같은 파일인가(path.resolve 기준, Windows는 대소문자 무시). */
const samePath = (a, b) => {
  const x = path.resolve(a), y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
};

export function main(argv = process.argv.slice(2), { log = console.log, error = console.error } = {}) {
  const o = parseArgs(argv);
  const [cmd, input] = o._;
  if (o.help || !cmd) {
    const out = [];
    for (const l of fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1)) { if (l.startsWith('//')) out.push(l.replace(/^\/\/ ?/, '')); else break; }
    log(out.join('\n'));
    return cmd || o.help ? 0 : 1;
  }
  if (cmd === '분석') {
    if (!input) throw new Error('분석할 오디오 경로가 필요합니다.');
    const outJson = o.밖 || path.join(path.dirname(path.resolve(input)), 'beat_grid.json');
    const snapJson = outJson.replace(/\.json$/i, '') + '.컷맞춤.json';
    // --밖(또는 컷맞춤 표)이 --컷표와 같은 파일이면 원본 컷표를 덮어쓰게 된다 — 분석 전에 막는다(종료 2)
    if (o.컷표 && (samePath(outJson, o.컷표) || samePath(snapJson, o.컷표))) {
      error(`❌ --밖(${outJson})이 --컷표(${o.컷표})를 덮어씁니다 — 다른 파일 이름을 주세요.`);
      return 2;
    }
    const cutTable = o.컷표 ? JSON.parse(fs.readFileSync(o.컷표, 'utf8')) : null;
    const grid = extractBeatGrid(input, { outJson });
    let snap = null;
    if (cutTable) {
      snap = snapCutsToBeats(cutTable, grid.beats, { maxShiftSec: o.최대이동 ? Number(o.최대이동) : 0.25, totalSec: grid.durationSec });
      fs.writeFileSync(snapJson, `${JSON.stringify(snap, null, 2)}\n`, 'utf8');
    }
    if (o.json) log(JSON.stringify({ outJson, ...grid, ...(snap ? { snap } : {}) }, null, 2));
    else {
      log(`비트 그리드: ${grid.bpm ?? '—'} BPM · ${grid.durationSec}초 · 비트 ${grid.beats.length}개 · 강타 ${grid.strongHits.length}개 → ${outJson}`);
      if (snap) log(`컷 맞춤 제안: ${snap.snappedCount}/${snap.total}개 경계를 비트에 맞춤(상한 ${snap.maxShiftSec}초)`);
    }
    return 0;
  }
  if (cmd === '애니매틱') {
    if (!o.계획 || !o.밖) throw new Error('--계획 <애니매틱.json>과 --밖 <out.mp4>가 필요합니다.');
    const plan = loadAnimaticPlan(o.계획);
    const r = buildStillAnimatic({ ...plan, outMp4: path.resolve(o.밖) });
    if (o.json) log(JSON.stringify(r, null, 2));
    else log(`스틸 애니매틱 ${r.durationSec}초 · ${r.width}×${r.height} · ${r.fps}fps · BT.709 → ${r.outMp4}${r.warning ? ` (⚠ ${r.warning})` : ''}`);
    return 0;
  }
  throw new Error(`모르는 명령: ${cmd} (분석 | 애니매틱)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); } catch (e) { console.error(`❌ ${e.message}`); process.exitCode = 1; }
}
