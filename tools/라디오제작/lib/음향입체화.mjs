// 음향 입체화 — 화자 구간(speaker_segments.json)을 따라 두 진행자를 좌우로 살짝(L8 · R8) 벌리고 화자별 음량을 고르게 맞춘다.
// 16-bit PCM WAV(모노 · 스테레오)를 48,000샘플 조각으로 두 번 훑는다(1차: 화자별 RMS 측정, 2차: 패닝 · 게인 적용 + tanh 리미터).
// 35분 넘는 큰 WAV는 resolveRadioWorkDir() 아래 고유 실행 폴더에서 만들고, 끝나면 finally에서 그 폴더를 지운다.
import fs from 'node:fs';
import dsp from '../../synkbrief-radio-render/native.cjs';

function bounds(segs, rate) {
  return segs.map(s => ({ start: Math.round(s.startSec * rate), end: Math.round(s.endSec * rate) }));
}
import os from 'node:os';
import path from 'node:path';
import { readWavInfo, wavHeader, writeFully, sha256File, renameWithRetry } from './공용.mjs';

export const DEFAULT_PAN_AMOUNT = 0.08;
export const MAX_PAN_AMOUNT = 0.25;
export const DEFAULT_MAX_GAIN_DB = 4.0;
export const DEFAULT_FADE_MS = 45;
export const SILENCE_GATE_DB = -55;
export const LIMIT_LINEAR = 0.89125; // -1.0 dBFS
const LIMIT_KNEE = 0.7;
const CHUNK_FRAMES = 48000;
const MEASURE_FRAME_SEC = 0.02;

const toDb = (power) => (power > 0 ? 10 * Math.log10(power) : -Infinity);
const round = (x, n = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);

export const WORK_MARKER = '.synk-radio-work';

const pidAlive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
};

/** 작업 자리 아래에서 이 도구가 만든(마커가 있는) run-<pid>-* 폴더 중 주인 프로세스가 죽은 찌꺼기를 지운다. 지운 폴더 이름 목록을 돌려준다. */
export function cleanStaleRunDirs(baseWorkDir) {
  const removed = [];
  let names = [];
  try { names = fs.readdirSync(baseWorkDir); } catch { return removed; }
  for (const name of names) {
    const m = /^run-(\d+)-/.exec(name);
    if (!m) continue;
    const pid = Number(m[1]);
    const full = path.join(baseWorkDir, name);
    try {
      if (!fs.statSync(full).isDirectory() || !fs.existsSync(path.join(full, WORK_MARKER))) continue;
      if (pid === process.pid || pidAlive(pid)) continue;
      fs.rmSync(full, { recursive: true, force: true });
      removed.push(name);
    } catch { /* 잠긴 찌꺼기는 다음 실행에서 다시 본다 */ }
  }
  return removed;
}

/** 큰 WAV 임시 작업 자리: 주어진 폴더 → Windows이고 D:가 있으면 D:\tmp\radio_work → OS 임시 폴더. */
export function resolveRadioWorkDir(overrideDir) {
  if (overrideDir) return overrideDir;
  return process.platform === 'win32' && fs.existsSync('D:\\') ? 'D:\\tmp\\radio_work' : path.join(os.tmpdir(), 'synk-radio-work');
}

const segTime = (s, sec, ms) => (s?.[sec] != null ? Number(s[sec]) : s?.[ms] != null ? Number(s[ms]) / 1000 : NaN);

/** 화자 구간을 숫자로 고르고 시작 순으로 늘어놓는다. 배열이나 { segments: [...] }를 받고, 초(startSec · endSec)가 없으면 밀리초(startMs · endMs)를 쓴다. */
export function normalizeSegments(segments) {
  const list = Array.isArray(segments) ? segments : Array.isArray(segments?.segments) ? segments.segments : null;
  if (!list) throw new Error('화자 구간(segments)은 배열이거나 { segments: [...] }여야 합니다.');
  return list
    .map((s) => ({ startSec: segTime(s, 'startSec', 'startMs'), endSec: segTime(s, 'endSec', 'endMs'), speaker: s?.speaker == null ? '' : String(s.speaker) }))
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec > s.startSec && s.speaker)
    .sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
}

/** 등장 화자를 이름 순(숫자는 자연 순)으로 정렬해 첫째는 왼쪽, 둘째는 오른쪽, 나머지는 가운데에 둔다. */
export function speakerPanMap(segments, panAmount = DEFAULT_PAN_AMOUNT) {
  const ids = [...new Set(normalizeSegments(segments).map((s) => s.speaker))]
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
  return Object.fromEntries(ids.map((id, i) => [id, i === 0 ? -panAmount : i === 1 ? panAmount : 0]));
}

/** 정전력 패닝: pan=0이면 L=R=1, 좌우 출력 전력의 합은 늘 2(가운데와 같은 크기). */
export function panGains(pan) {
  const angle = (pan + 1) * Math.PI / 4;
  return [Math.cos(angle) * Math.SQRT2, Math.sin(angle) * Math.SQRT2];
}

/** -1 dBFS 아래로 부드럽게 누르는 tanh 리미터(무릎 아래는 그대로). */
export function softLimit(x) {
  const a = Math.abs(x);
  if (a <= LIMIT_KNEE) return x;
  const span = LIMIT_LINEAR - LIMIT_KNEE;
  return Math.sign(x) * (LIMIT_KNEE + span * Math.tanh((a - LIMIT_KNEE) / span));
}

function assertPcm16(info, file) {
  if (info.audioFormat !== 1 || info.bitsPerSample !== 16 || ![1, 2].includes(info.channels)) {
    throw new Error(`16-bit PCM 모노 · 스테레오 WAV만 다룹니다(${path.basename(file)}: ${info.channels}ch ${info.bitsPerSample}bit fmt=${info.audioFormat}).`);
  }
  return info;
}

/** 시간이 앞으로만 가는 훑기에서 지금 샘플의 구간({ index, speaker })을 찾는 커서(겹치면 먼저 시작한 구간). */
function speakerCursor(segs, sampleRate) {
  const bounds = segs.map((s, index) => ({ index, start: Math.round(s.startSec * sampleRate), end: Math.round(s.endSec * sampleRate), speaker: s.speaker }));
  let i = 0;
  return (frame) => {
    while (i < bounds.length && bounds[i].end <= frame) i += 1;
    for (let j = i; j < bounds.length && bounds[j].start <= frame; j += 1) if (frame < bounds[j].end) return bounds[j];
    return null;
  };
}

/** WAV를 48,000샘플 조각으로 읽으며 조각마다 cb(Int16 버퍼, 첫 프레임, 프레임 수)를 부른다. */
function forEachChunk(file, info, cb) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(CHUNK_FRAMES * info.blockAlign);
    for (let frame = 0; frame < info.totalSamples; frame += CHUNK_FRAMES) {
      const frames = Math.min(CHUNK_FRAMES, info.totalSamples - frame);
      const bytes = frames * info.blockAlign;
      let got = 0;
      while (got < bytes) {
        const n = fs.readSync(fd, buf, got, bytes - got, info.dataOffset + frame * info.blockAlign + got);
        if (!n) throw new Error(`PCM 읽기가 일찍 끝났습니다: ${path.basename(file)}`);
        got += n;
      }
      cb(buf, frame, frames);
    }
  } finally { fs.closeSync(fd); }
}

/** 모노 합 에너지가 큰 채널 에너지의 이 비율보다 작으면 강한 역상(R ≈ -L)으로 보고 한 채널만 패닝 소스로 쓴다. */
export const ANTI_PHASE_RATIO = 0.2;

/** 패닝 소스 모드에 따른 한 샘플의 소스 값. mono=(L+R)/2 · left=L · right=R. */
const panSourceSample = (mode, l, r) => (mode === 'left' ? l : mode === 'right' ? r : (l + r) * 0.5);

/**
 * 패닝될 화자의 소스를 고른다: 모노 합 Σ((L+R)/2)² 가 큰 채널 에너지 max(ΣL², ΣR²)의 ANTI_PHASE_RATIO보다 작으면(강한 역상)
 * 모노 합이 상쇄돼 무음이 되므로 에너지가 큰 채널 하나를, 아니면 모노 합을 쓴다.
 */
export function choosePanSource({ sl, sr, sm }) {
  const maxCh = Math.max(sl, sr);
  if (maxCh > 0 && sm < ANTI_PHASE_RATIO * maxCh) return sl >= sr ? 'left' : 'right';
  return 'mono';
}

/**
 * 화자 구간별 RMS(무음 -55 dBFS 미만 20ms 프레임 제외)와 좌우 차이를 잰다.
 * pans(화자 → pan)를 주면 pan≠0인 화자의 rmsDb는 2차 패스가 실제로 좌우에 나눠 담을 소스 신호(모노 합, 역상이면 큰 채널)로 잰다.
 * 그래야 한쪽 채널만 녹음된 화자(R=0)나 역상 화자도 출력 기준으로 게인이 맞아 두 화자 출력 RMS가 고르게 된다.
 * @returns {{ sampleRate, channels, totalSamples, durationSec, speakers: Record<string,{activeSec,rmsDb,leftRmsDb,rightRmsDb,lrDiffDb,panSource}>, imbalanceDb }}
 */
export function measureSpeakerBalance(wavPath, segments, { pans = null } = {}) {
  const info = assertPcm16(readWavInfo(wavPath), wavPath);
  const segs = normalizeSegments(segments);
  const at = speakerCursor(segs, info.sampleRate);
  const frameLen = Math.max(1, Math.round(info.sampleRate * MEASURE_FRAME_SEC));
  const native = dsp('wav-balance', wavPath, { ...info, segments: bounds(segs, info.sampleRate) });
  const segAcc = native?.acc ?? segs.map(() => ({ n: 0, sl: 0, sr: 0, sm: 0 }));
  const ch = info.channels;
  if (!native) forEachChunk(wavPath, info, (buf, first, frames) => {
    for (let f0 = 0; f0 < frames; f0 += frameLen) {
      const n = Math.min(frameLen, frames - f0);
      const hit = at(first + f0 + (n >> 1));
      if (!hit) continue;
      let sl = 0, sr = 0, sm = 0;
      for (let k = 0; k < n; k += 1) {
        const o = (f0 + k) * ch * 2;
        const l = buf.readInt16LE(o) / 32768;
        const r = ch === 2 ? buf.readInt16LE(o + 2) / 32768 : l;
        const m = (l + r) * 0.5;
        sl += l * l; sr += r * r; sm += m * m;
      }
      if (toDb((sl + sr) / (2 * n)) < SILENCE_GATE_DB) continue;
      const a = segAcc[hit.index];
      a.n += n; a.sl += sl; a.sr += sr; a.sm += sm;
    }
  });
  // 구간별로 패닝 소스를 고른다(앞 구간이 역상이어도 뒤쪽 오른쪽 단독 녹음 구간이 무음으로 깎이지 않는다).
  const segmentPanSources = segs.map((s, idx) => {
    const panned = !!(pans && Number(pans[s.speaker]) !== 0 && pans[s.speaker] !== undefined);
    return panned ? choosePanSource(segAcc[idx]) : 'stereo';
  });
  const acc = new Map();
  segs.forEach((s, idx) => {
    const a = segAcc[idx];
    if (!a.n) return;
    const src = segmentPanSources[idx];
    const pwr = src === 'mono' ? a.sm : src === 'left' ? a.sl : src === 'right' ? a.sr : (a.sl + a.sr) / 2;
    const cur = acc.get(s.speaker) || { n: 0, sl: 0, sr: 0, spwr: 0, srcs: new Set() };
    cur.n += a.n; cur.sl += a.sl; cur.sr += a.sr; cur.spwr += pwr; cur.srcs.add(src);
    acc.set(s.speaker, cur);
  });
  const speakers = {};
  for (const id of Object.keys(speakerPanMap(segs))) {
    const a = acc.get(id);
    const panned = !!(pans && Number(pans[id]) !== 0 && pans[id] !== undefined);
    if (!a || !a.n) { speakers[id] = { activeSec: 0, rmsDb: null, leftRmsDb: null, rightRmsDb: null, lrDiffDb: null, panSource: panned ? 'mono' : 'stereo' }; continue; }
    const l = toDb(a.sl / a.n), r = toDb(a.sr / a.n);
    const panSource = a.srcs.size === 1 ? [...a.srcs][0] : 'mixed';
    speakers[id] = { activeSec: round(a.n / info.sampleRate, 3), rmsDb: round(toDb(a.spwr / a.n)), leftRmsDb: round(l), rightRmsDb: round(r), lrDiffDb: round(l - r), panSource };
  }
  const levels = Object.values(speakers).map((s) => s.rmsDb).filter((x) => x != null);
  return {
    sampleRate: info.sampleRate, channels: info.channels, totalSamples: info.totalSamples, durationSec: round(info.durationSec, 3), speakers,
    engine: native?.engine ?? 'js', segmentPanSources,
    imbalanceDb: levels.length >= 2 ? round(Math.max(...levels) - Math.min(...levels)) : 0,
  };
}

/** 화자별 보정 게인: 화자 평균 RMS의 중간값에 맞추되 ±maxGainDb로 묶는다. */
export function speakerGains(balance, maxGainDb = DEFAULT_MAX_GAIN_DB) {
  const levels = Object.values(balance.speakers).map((s) => s.rmsDb).filter((x) => x != null).sort((a, b) => a - b);
  const mid = levels.length ? (levels.length % 2 ? levels[(levels.length - 1) / 2] : (levels[levels.length / 2 - 1] + levels[levels.length / 2]) / 2) : 0;
  return Object.fromEntries(Object.entries(balance.speakers).map(([id, s]) => [id, s.rmsDb == null ? 0 : Math.max(-maxGainDb, Math.min(maxGainDb, mid - s.rmsDb))]));
}

/**
 * 화자 기반 미세 스테레오 패닝 + 음량 균형을 입힌 새 WAV(언제나 스테레오 16-bit)를 만든다.
 * 화자가 바뀌는 곳에서는 fadeMs 동안 (pan, gain)을 코사인 곡선으로 옮겨 틱 · 팝 잡음을 막는다.
 */
export function spatializeRadioAudio({ wavPath, segments, outPath, panAmount = DEFAULT_PAN_AMOUNT, maxGainDb = DEFAULT_MAX_GAIN_DB, fadeMs = DEFAULT_FADE_MS, workDir = null } = {}) {
  if (!wavPath || !fs.existsSync(wavPath)) throw new Error(`입력 WAV가 없습니다: ${wavPath ? path.basename(wavPath) : '(없음)'}`);
  if (!outPath) throw new Error('outPath가 필요합니다.');
  if (!(Number.isFinite(panAmount) && panAmount >= 0 && panAmount <= MAX_PAN_AMOUNT)) throw new Error(`panAmount는 0 이상 ${MAX_PAN_AMOUNT} 이하입니다(모노 호환): ${panAmount}`);
  if (!(Number.isFinite(maxGainDb) && maxGainDb >= 0)) throw new Error(`maxGainDb는 0 이상이어야 합니다: ${maxGainDb}`);
  if (!(Number.isFinite(fadeMs) && fadeMs >= 0)) throw new Error(`fadeMs는 0 이상이어야 합니다: ${fadeMs}`);
  const info = assertPcm16(readWavInfo(wavPath), wavPath);
  const segs = normalizeSegments(segments);
  if (!segs.length) throw new Error('화자 구간이 비어 있습니다(speaker_segments.json).');

  const pans = speakerPanMap(segs, panAmount);
  // 1차 측정은 2차에서 실제로 좌우에 나눠 담을 소스(모노 합 · 역상이면 큰 채널)로 재서 게인을 정한다
  const before = measureSpeakerBalance(wavPath, segs, { pans });
  const gainsDb = speakerGains(before, maxGainDb);
  const segSources = before.segmentPanSources || [];
  const sources = Object.fromEntries(Object.keys(pans).map((id) => [id, before.speakers[id]?.panSource || 'mono']));
  const speakerMap = Object.fromEntries(Object.keys(pans).map((id) => [id, { pan: round(pans[id], 4), gainDb: round(gainsDb[id] ?? 0), panSource: sources[id] }]));
  // pan=0 목표(가운데 · 화자 없음)는 소스를 쓰지 않으므로 지금 소스를 물려받아 램프 도중 소스가 튀지 않게 한다
  const target = (hit, prevSrc = 'mono') => {
    const id = hit?.speaker || null;
    const src = hit != null && segSources[hit.index] ? segSources[hit.index] : prevSrc;
    return id && pans[id] !== undefined && pans[id] !== 0
      ? { pan: pans[id], gain: 10 ** ((gainsDb[id] ?? 0) / 20), src }
      : { pan: 0, gain: id && pans[id] !== undefined ? 10 ** ((gainsDb[id] ?? 0) / 20) : 1, src: prevSrc };
  };

  function createRunDir(base) {
    fs.mkdirSync(base, { recursive: true });
    const run = fs.mkdtempSync(path.join(base, `run-${process.pid}-${Date.now()}-`));
    cleanStaleRunDirs(base);
    return run;
  }
  let runDir;
  try { runDir = createRunDir(resolveRadioWorkDir(workDir)); }
  catch (error) {
    if (workDir || !['EPERM', 'EACCES', 'EROFS'].includes(error.code)) throw error;
    runDir = createRunDir(path.join(os.tmpdir(), 'synk-radio-work'));
  }
  fs.writeFileSync(path.join(runDir, WORK_MARKER), `${process.pid}\n`);
  const out = path.resolve(outPath);
  let workDirCleaned = false, result = null;
  try {
    const stage = path.join(runDir, 'spatial_stage.wav');
    const at = speakerCursor(segs, info.sampleRate);
    const fadeSamples = Math.max(1, Math.round(info.sampleRate * fadeMs / 1000));
    const header = wavHeader(info.totalSamples * 4, { sampleRate: info.sampleRate, channels: 2, bits: 16 });
    const native = dsp('wav-spatialize', wavPath, {
      ...info, stage, header: [...header], fade: fadeSamples, amount: panAmount,
      segments: bounds(segs, info.sampleRate).map((s, index) => ({ ...s, target: target({ index, speaker: segs[index].speaker }) })),
    });
    const peak = native ? native.peak : renderJs();
    function renderJs() {
      const ch = info.channels;
      // 램프 상태: from → to로 fadeSamples 동안 옮긴다(구간마다 소스가 바뀔 때도 부드럽게 이어진다).
      const firstHit = at(0);
      let cur = target(firstHit), from = cur, to = cur, pos = fadeSamples, curKey = firstHit ? `${firstHit.index}:${firstHit.speaker}` : '';
      let [gl, gr] = panGains(cur.pan);
      let peak = 0;
      const fd = fs.openSync(stage, 'w');
      try {
        writeFully(fd, header);
        const outBuf = Buffer.allocUnsafe(CHUNK_FRAMES * 4);
        forEachChunk(wavPath, info, (buf, first, frames) => {
          for (let k = 0; k < frames; k += 1) {
            const hit = at(first + k);
            const key = hit ? `${hit.index}:${hit.speaker}` : '';
            if (key !== curKey) {
              curKey = key;
              const next = target(hit, cur.src);
              if (next.pan !== to.pan || next.gain !== to.gain || next.src !== to.src) { from = cur; to = next; pos = 0; }
            }
            if (pos < fadeSamples) {
              pos += 1;
              const w = 0.5 - 0.5 * Math.cos(Math.PI * pos / fadeSamples);
              // 소스는 램프 한가운데서 바꾼다(좌↔우 전환이면 그때 pan≈0이라 소스 비중이 0에 가깝다)
              cur = { pan: from.pan + (to.pan - from.pan) * w, gain: from.gain + (to.gain - from.gain) * w, src: w < 0.5 ? from.src : to.src };
              [gl, gr] = panGains(cur.pan);
            }
            const o = k * ch * 2;
            const l = buf.readInt16LE(o) / 32768;
            const r = ch === 2 ? buf.readInt16LE(o + 2) / 32768 : l;
            // 패닝이 걸린 구간은 모노 합 m=(L+R)/2(강한 역상이면 큰 채널 하나)를 좌우로 나눠 한쪽 채널에만 담긴 목소리도 자리를 옮긴다.
            // pan=0이면 원래 스테레오(징글 · 배경감)를 지키고, 전환 램프 동안에는 |pan| 비율로 이어 붙여 튐이 없게 한다.
            let yl, yr;
            if (cur.pan === 0) { yl = softLimit(l * cur.gain); yr = softLimit(r * cur.gain); } else {
              const mono = panSourceSample(cur.src, l, r);
              const k = panAmount > 0 ? Math.min(1, Math.abs(cur.pan) / panAmount) : 1;
              const sl = l + (mono - l) * k, sr = r + (mono - r) * k;
              yl = softLimit(sl * gl * cur.gain); yr = softLimit(sr * gr * cur.gain);
            }
            const al = Math.abs(yl), ar = Math.abs(yr);
            if (al > peak) peak = al;
            if (ar > peak) peak = ar;
            outBuf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(yl * 32768))), k * 4);
            outBuf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(yr * 32768))), k * 4 + 2);
          }
          writeFully(fd, outBuf, frames * 4);
        });
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      return peak;
    }
    const after = measureSpeakerBalance(stage, segs);
    // 작업 폴더(D: 등)에서 최종 자리로: 같은 폴더 .tmp에 복사한 뒤 rename(드라이브가 달라도 EXDEV 없음).
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const tmp = `${out}.${process.pid}.tmp`;
    try { fs.copyFileSync(stage, tmp); renameWithRetry(tmp, out); } finally { fs.rmSync(tmp, { force: true }); }
    result = {
      schema: 'synkbrief-radio-spatial/v1', outFile: path.basename(out), engine: native?.engine ?? 'js', outSha256: native?.sha256 ?? sha256File(out), durationSec: round(info.durationSec, 3),
      panAmount, maxGainDb, fadeMs, speakerMap, before, after, peakDbfs: round(peak > 0 ? 20 * Math.log10(peak) : -Infinity), workDirCleaned: false,
    };
  } finally {
    // Windows 파일 잠금(EBUSY · EPERM)으로 못 지워도 원래 오류를 덮거나 끝난 결과를 실패로 뒤집지 않는다.
    try { fs.rmSync(runDir, { recursive: true, force: true }); } catch { /* 아래에서 남았는지 보고한다 */ }
    try { workDirCleaned = !fs.existsSync(runDir); } catch { workDirCleaned = false; }
    if (!workDirCleaned) console.warn(`⚠ 임시 작업 폴더를 지우지 못했습니다: ${path.basename(runDir)}`);
  }
  result.workDirCleaned = workDirCleaned;
  return result;
}
