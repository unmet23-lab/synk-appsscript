// 코너별 화자 분리 받아쓰기(일레븐랩스 Scribe v2) · 예산 게이트 · 설정 포함 캐시 · F0 화자 정렬 · 발음 교정 vs 사실 불일치 분리 ·
// .srt · 유튜브 챕터 · 하이라이트(설계 v4 §5-2 · §5-4). 키는 ~/SYNK_보안/elevenlabs.txt(또는 ELEVENLABS_KEY_FILE)만 읽는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SAMPLE_RATE, sha256, sha256File, withFileLock, readJson, writeJsonAtomic, writeFileAtomic, renameWithRetry, readWavInfo, readWavMono, srtTime, chapterTime } from './공용.mjs';
import { extractNumbers, extractRanges, extractLaws, extractOrgs, bindKind, renormNumber } from './사실.mjs';
import { HF_FALLBACK_SETTINGS, evaluateEnglishSubtitles, maskSecrets } from './허깅페이스연동.mjs';

const require = createRequire(import.meta.url);
export const SCRIBE_URL = 'https://api.elevenlabs.io/v1/speech-to-text';
export const SUBSCRIPTION_URL = 'https://api.elevenlabs.io/v1/user/subscription';
export const SCRIBE_SETTINGS = Object.freeze({ model_id: 'scribe_v2', language_code: 'kor', diarize: true, num_speakers: 2, timestamps_granularity: 'word' });
/** 예산 · 월간 장부는 회차마다 새로 시작하지 않게 PC에 하나만 둔다. */
export const defaultBudgetFile = ({ env = process.env, home = os.homedir() } = {}) => env.SYNK_RADIO_BUDGET_FILE || path.join(home, 'SYNK_보안', 'radio_scribe_budget.json');
export const DEFAULT_BUDGET = Object.freeze({ schema: 'synkbrief-radio-scribe-budget/v1', creditsPerMin: 500, safetyFactor: 1.2, calibrated: false, mode: 'subscription' });

// ── 키 · 예산 ─────────────────────────────────────────────────────────
export function elevenKeyPath({ env = process.env, home = os.homedir() } = {}) {
  return env.ELEVENLABS_KEY_FILE || path.join(home, 'SYNK_보안', 'elevenlabs.txt');
}
export function readElevenKey(opts) {
  const file = elevenKeyPath(opts);
  const missing = (message) => Object.assign(new Error(message), { code: 'ELEVEN_KEY_MISSING' });
  if (!fs.existsSync(file)) throw missing(`일레븐랩스 키 파일이 없습니다: ${file}`);
  const key = fs.readFileSync(file, 'utf8').trim();
  if (!key) throw missing(`일레븐랩스 키 파일이 비었습니다: ${file}`);
  return key;
}

export const loadBudget = (file) => ({ ...DEFAULT_BUDGET, ...(file && fs.existsSync(file) ? readJson(file) : {}) });

export async function fetchSubscription({ key, fetchImpl = fetch }) {
  const response = await fetchImpl(SUBSCRIPTION_URL, { headers: { 'xi-api-key': key } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(`일레븐랩스 구독 조회 실패 ${response.status}: ${body?.detail?.message || body?.detail || ''}`), { status: response.status, detail: body?.detail ?? null });
  return { ...body, remaining: Number(body.character_limit) - Number(body.character_count) };
}

/** 전송 전 예산 게이트: 미캐시 분량(분) × creditsPerMin × safetyFactor가 남은 한도를 넘으면 보내지 않는다. */
export async function checkScribeBudget({ minutes, budget = DEFAULT_BUDGET, key, fetchImpl = fetch, month = new Date().toISOString().slice(0, 7) }) {
  // 셀 수 없는 값(예: "300분")이 하나라도 있으면 보내지 않는다.
  const unreadable = (what) => Object.assign(new Error(`받아쓰기 예산 값을 읽을 수 없습니다(${what}) — 보내지 않습니다.`), { code: 'SCRIBE_BUDGET', reason: 'unreadable' });
  const finite = (x) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '')) && Number.isFinite(Number(x));
  if (!finite(minutes) || minutes < 0) throw unreadable('분량');
  if (!finite(budget.safetyFactor) || !(Number(budget.safetyFactor) > 0)) throw unreadable('safetyFactor');
  if (budget.mode === 'local_ledger') {
    if (!finite(budget.monthlyMinutesLimit) || !(Number(budget.monthlyMinutesLimit) > 0)) throw unreadable('monthlyMinutesLimit');
    const usedRaw = budget.ledger?.month === month ? budget.ledger.usedMinutes : 0;
    if (!finite(usedRaw) || Number(usedRaw) < 0) throw unreadable('usedMinutes');
    const used = Number(usedRaw);
    const remaining = Number(budget.monthlyMinutesLimit) - used;
    const needed = minutes * budget.safetyFactor;
    if (needed > remaining) throw Object.assign(new Error(`받아쓰기 월간 분량 장부 초과: 필요 ${needed.toFixed(1)}분 > 남음 ${remaining.toFixed(1)}분 — 보내지 않습니다.`), { code: 'SCRIBE_BUDGET', reason: 'insufficient' });
    return { mode: 'local_ledger', needed, remaining };
  }
  if (!finite(budget.creditsPerMin) || !(Number(budget.creditsPerMin) > 0)) throw unreadable('creditsPerMin');
  const subscription = await fetchSubscription({ key, fetchImpl });
  // 다른 실행이 보내는 중인 몫과, 방금 보냈지만 사용량 조회에 아직 안 보이는 몫을 뺀다.
  subscription.remaining -= activeReservations(budget).reduce((s, r) => s + Number(r.credits || 0), 0) + unreflectedCredits(budget, Number(subscription.character_count));
  const needed = minutes * budget.creditsPerMin * budget.safetyFactor;
  if (!(needed <= subscription.remaining)) {
    throw Object.assign(new Error(`일레븐랩스 크레딧 부족: 필요 ${Math.ceil(needed)} > 남음 ${subscription.remaining} — 받아쓰기를 보내지 않습니다.`), { code: 'SCRIBE_BUDGET', reason: Number.isFinite(subscription.remaining) ? 'insufficient' : 'unreadable' });
  }
  return { mode: 'subscription', needed, remaining: subscription.remaining, subscription };
}

/** 첫 파일럿 코너 앞뒤 구독 값으로 실측: 차감이 character_count에 보이면 분당 단가를, 안 보이면 로컬 월간 분량 장부로 바꾼다. */
export function recordCalibration(budgetFile, { before, after, minutes, monthlyMinutesLimit = 300 }) {
  const budget = loadBudget(budgetFile);
  const delta = Number(after.character_count) - Number(before.character_count);
  const out = delta > 0
    ? { ...budget, mode: 'subscription', calibrated: true, reflected: true, creditsPerMin: delta / minutes, measuredAt: new Date().toISOString(), measuredMinutes: minutes, measuredDelta: delta }
    : { ...budget, mode: 'local_ledger', calibrated: true, reflected: false, monthlyMinutesLimit: budget.monthlyMinutesLimit || monthlyMinutesLimit, measuredAt: new Date().toISOString(), measuredMinutes: minutes, measuredDelta: delta };
  writeJsonAtomic(budgetFile, out);
  return out;
}

// ── 받아쓰기 · 캐시 ───────────────────────────────────────────────────
/** 설정 포함 캐시 키: sha256(wavSha256 + model_id + language_code + diarize + num_speakers + timestamps_granularity). */
export function scribeCacheKey(wavSha256, s = SCRIBE_SETTINGS) {
  return sha256(`${wavSha256}${s.model_id}${s.language_code}${s.diarize}${s.num_speakers}${s.timestamps_granularity}`);
}
export const transcriptPath = (cacheDir, index, key) => path.join(cacheDir, `transcript_${String(index).padStart(2, '0')}_${key}.json`);

/** 받아쓰기 응답이 쓸 만한 꼴인지(실제 발화 낱말이 하나 이상 — 웃음 같은 audio_event만 있으면 실패). 빈 응답을 캐시하면 사실 검사가 조용히 통과해 버린다. */
const finiteTime = (x) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '')) && Number.isFinite(Number(x));
/** 발화 낱말은 모두 시작 · 끝 시각이 있어야 한다(하나라도 깨졌으면 자막 시각이 NaN이 된다). */
function usableTranscript(data) {
  if (!Array.isArray(data?.words)) return false;
  const spoken = data.words.filter((w) => (w?.type || 'word') === 'word' && String(w?.text || '').trim().length > 0);
  return spoken.length > 0 && spoken.every((w) => finiteTime(w.start) && finiteTime(w.end) && Number(w.end) >= Number(w.start));
}
function readCachedTranscript(file) {
  if (!fs.existsSync(file)) return null;
  try { const data = readJson(file); return usableTranscript(data) ? data : null; } catch { return null; }
}

/** reserve: 유료 전송 직전에 분량을 먼저 차감하고 { settle(응답 상태 · 전송 실패면 null) }를 돌려준다. 같은 캐시 키는 한 번에 하나만 보낸다. */
export async function transcribeCorner({ corner, cacheDir, key, fetchImpl = fetch, settings = SCRIBE_SETTINGS, reserve = async () => null, lockOptions = {} }) {
  const cacheKey = scribeCacheKey(corner.wavSha256, settings);
  const file = transcriptPath(cacheDir, corner.index, cacheKey);
  const hit = readCachedTranscript(file);
  if (hit) return { cached: true, cacheKey, file, data: hit };
  return withFileLock(path.join(cacheDir, `${cacheKey}.lock`), `scribe-${process.pid}`, async () => {
    // 잠금을 기다리는 사이 다른 실행이 받아 두었을 수 있다.
    const ready = readCachedTranscript(file);
    if (ready) return { cached: true, cacheKey, file, data: ready };
    const form = new FormData();
    for (const [k, v] of Object.entries(settings)) form.append(k, String(v));
    const blob = typeof fs.openAsBlob === 'function' ? await fs.openAsBlob(corner.wavPath, { type: 'audio/wav' }) : new Blob([fs.readFileSync(corner.wavPath)], { type: 'audio/wav' });
    form.append('file', blob, path.basename(corner.wavPath));
    const held = await reserve();
    const settle = async (status) => { try { await held?.settle(status); } catch { /* 되돌리지 못하면 차감된 채 둔다(넘치게 보내지 않는 쪽) */ } };
    let response;
    try { response = await fetchImpl(SCRIBE_URL, { method: 'POST', headers: { 'xi-api-key': key }, body: form }); } catch (error) { await settle(null); throw error; }
    await settle(response.status);
    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* 아래에서 오류로 낸다 */ }
    if (!response.ok) throw Object.assign(new Error(`Scribe 받아쓰기 실패(코너 ${corner.index}) ${response.status}: ${(data ? JSON.stringify(data.detail || data) : text).slice(0, 300)}`), { code: 'SCRIBE_HTTP', status: response.status });
    if (!usableTranscript(data)) throw new Error(`Scribe 응답이 깨졌거나 낱말이 없습니다(코너 ${corner.index}) — 캐시에 남기지 않습니다.`);
    writeJsonAtomic(file, { cacheKey, settings, wavSha256: corner.wavSha256, receivedAt: new Date().toISOString(), ...data });
    return { cached: false, cacheKey, file, data: readJson(file) };
  }, { retryMs: 200, maxWaitMs: 30 * 60 * 1000, staleMs: 5 * 60 * 1000, heartbeatMs: 30000, checkPid: true, ...lockOptions });
}

/**
 * 허깅페이스 안전망으로 넘겨도 되는 오류인가: 크레딧 · 월간 분량 부족, 키 없음, Scribe 402 · 429.
 * 일레븐랩스는 크레딧 소진을 401 quota_exceeded로도 준다. 예산 값을 못 읽은 것, 400 입력 오류, 손상된 응답은 넘기지 않는다.
 */
export function isFallbackEligibleError(err) {
  if (err?.code === 'ELEVEN_KEY_MISSING') return true;
  if (err?.code === 'SCRIBE_BUDGET') return err.reason ? err.reason === 'insufficient' : !/읽을 수 없/.test(String(err.message));
  return err?.status === 402 || err?.status === 429 || (err?.status === 401 && /quota_exceeded/.test(`${err.message} ${JSON.stringify(err.detail ?? null)}`));
}
/** 안전망이 Space 대신 로컬로 받아 화자를 나누지 못한 결과인가. */
const isLocalUnsplit = (data) => data?.speakerMode === 'local_single' || /로컬/.test(String(data?.engine ?? ''));

/** 안전망 받아쓰기 한 코너. Scribe와 다른 캐시 키로 잠그고 저장한다. 화자를 못 나눈 로컬 결과는 저장하지 않아, 다음 실행이 Space에 다시 묻는다. */
async function fallbackCorner({ corner, cacheDir, fallbackTranscriber, reason }) {
  const cacheKey = scribeCacheKey(corner.wavSha256, HF_FALLBACK_SETTINGS);
  const file = transcriptPath(cacheDir, corner.index, cacheKey);
  fs.mkdirSync(cacheDir, { recursive: true });
  return withFileLock(path.join(cacheDir, `${cacheKey}.lock`), `hf-${process.pid}`, async () => {
    const hit = readCachedTranscript(file);
    if (hit && !isLocalUnsplit(hit)) return { cached: true, cacheKey, file, data: hit, source: 'hf_fallback' };
    let data;
    try {
      data = await fallbackTranscriber({ corner, reason });
      if (!usableTranscript(data)) throw new Error('응답이 깨졌거나 낱말이 없습니다');
    } catch (error) {
      throw Object.assign(new Error(maskSecrets(`허깅페이스 안전망도 실패(코너 ${corner.index}): ${error.message} — 안전망으로 넘어온 까닭: ${reason}`)), { code: 'HF_FALLBACK_FAILED', cause: error });
    }
    if (isLocalUnsplit(data)) return { cached: false, cacheKey, file: null, data, source: 'hf_fallback' };
    writeJsonAtomic(file, { ...data, cacheKey, settings: HF_FALLBACK_SETTINGS, wavSha256: corner.wavSha256, receivedAt: new Date().toISOString() });
    return { cached: false, cacheKey, file, data: readJson(file), source: 'hf_fallback' };
  }, { retryMs: 200, maxWaitMs: 30 * 60 * 1000, staleMs: 5 * 60 * 1000, heartbeatMs: 30000, checkPid: true });
}

const withBudgetLock = (budgetFile, fn) => withFileLock(`${budgetFile}.lock`, `budget-${process.pid}`, fn, { retryMs: 50, maxWaitMs: 2 * 60000, staleMs: 60000, checkPid: true });
const RESERVATION_MS = 60 * 60 * 1000;
const activeReservations = (budget) => (Array.isArray(budget.reservations) ? budget.reservations : []).filter((r) => Date.now() - Date.parse(r.at) < RESERVATION_MS);
// 2xx를 받은 뒤에도 구독 사용량 조회는 늦게 오른다 → 이만큼은 보낸 몫을 남은 크레딧에서 계속 뺀다(budget.recentDebitMs로 바꿀 수 있다).
export const RECENT_DEBIT_MS = 120 * 1000;
const activeDebits = (budget) => (Array.isArray(budget.recentDebits) ? budget.recentDebits : [])
  .filter((d) => Date.now() - Date.parse(d.at) < (Number(budget.recentDebitMs) > 0 ? Number(budget.recentDebitMs) : RECENT_DEBIT_MS));
/** 보낸 순서대로, 그 전송 때보다 사용량 조회가 오른 만큼은 이미 반영된 것으로 본다. */
export function unreflectedCredits(budget, characterCount) {
  let pending = 0, matched = 0, matchedFrom = null;
  for (const d of activeDebits(budget).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const used = Number(d.expected ?? d.credits) || 0, base = Number(d.baseCount);
    // 먼저 보낸 것이 가져간 증가분은 다시 세지 않는다. 다만 그 증가가 이 전송의 기준값에 이미 들어 있으면 뺄 것이 없다.
    const taken = matchedFrom === null ? 0 : Math.max(0, matchedFrom + matched - base);
    const rise = Number.isFinite(base) && Number.isFinite(characterCount) ? Math.max(0, characterCount - base - taken) : 0;
    const seen = Math.min(used, rise);
    if (Number.isFinite(base)) { matchedFrom = base + taken; matched = seen; }
    if (used > 0) pending += Number(d.credits || 0) * (1 - seen / used);
  }
  return pending;
}
/**
 * 유료 요청 직전: 장부 잠금 안에서 남은 한도를 다시 보고 이 분량을 먼저 차감해, 동시에 도는 실행들이 한도를 함께 넘지 못하게 한다.
 * settle(status): 전송 실패(null)나 4xx면 되돌린다. 2xx면 확정하되 구독은 사용량 조회에 보일 때까지 잠시 더 빼 두고, 과금됐는지 모르는 5xx는 되돌리지 않는다.
 */
export async function reserveScribe({ budgetFile, minutes, key, fetchImpl = fetch, month = new Date().toISOString().slice(0, 7) }) {
  const id = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const usedIn = (b) => (b.ledger?.month === month ? Number(b.ledger.usedMinutes || 0) : 0);
  const gate = await withBudgetLock(budgetFile, async () => {
    const b = loadBudget(budgetFile);
    const g = await checkScribeBudget({ minutes, budget: b, key, fetchImpl, month });
    writeJsonAtomic(budgetFile, g.mode === 'local_ledger' ? { ...b, ledger: { month, usedMinutes: usedIn(b) + minutes } }
      : { ...b, reservations: [...activeReservations(b), { id, credits: g.needed, at: new Date().toISOString() }] });
    return g;
  });
  return { gate, async settle(status) {
    const rejected = status === null || (status >= 400 && status < 500);
    if (gate.mode === 'local_ledger' ? !rejected : status >= 500) return;
    await withBudgetLock(budgetFile, async () => {
      const b = loadBudget(budgetFile);
      if (gate.mode !== 'local_ledger') {
        const debit = rejected ? [] : [{ id, at: new Date().toISOString(), credits: gate.needed, expected: minutes * Number(b.creditsPerMin), baseCount: Number(gate.subscription.character_count) }];
        writeJsonAtomic(budgetFile, { ...b, reservations: activeReservations(b).filter((r) => r.id !== id), recentDebits: [...activeDebits(b), ...debit] });
      }
      else if (b.ledger?.month === month) writeJsonAtomic(budgetFile, { ...b, ledger: { month, usedMinutes: Math.max(0, usedIn(b) - minutes) } });
    });
  } };
}

/**
 * 회차 받아쓰기: 미캐시 코너가 있으면 먼저 예산 게이트, 그다음 코너별 전송. 코너 하나를 보내기 직전에 그 분량을 먼저 차감한다.
 * fallbackTranscriber가 있으면 크레딧 부족 · 키 없음 · 402 · 429일 때 그 코너부터 남은 미캐시 코너를 안전망으로 받는다.
 */
export async function transcribeEpisode({ corners, cacheDir, key, fetchImpl = fetch, budgetFile = defaultBudgetFile(), settings = SCRIBE_SETTINGS, fallbackTranscriber = null, onFallback = null }) {
  const uncached = corners.filter((c) => !readCachedTranscript(transcriptPath(cacheDir, c.index, scribeCacheKey(c.wavSha256, settings))));
  const minutesOf = (c) => c.samples / SAMPLE_RATE / 60;
  const minutes = uncached.reduce((s, c) => s + minutesOf(c), 0);
  let gate = null;
  let fallbackReason = null;
  const switchOver = (error, corner) => {
    if (!fallbackTranscriber || !isFallbackEligibleError(error)) throw error;
    fallbackReason = maskSecrets(error.message);
    onFallback?.({ reason: fallbackReason, corner: corner.index });
  };
  if (uncached.length) {
    try {
      if (fallbackTranscriber && !key) throw Object.assign(new Error('일레븐랩스 키가 없습니다.'), { code: 'ELEVEN_KEY_MISSING' });
      gate = await checkScribeBudget({ minutes, budget: loadBudget(budgetFile), key, fetchImpl });
    } catch (error) { switchOver(error, uncached[0]); }
  }
  const results = [];
  for (const c of corners) {
    const hit = fallbackReason === null ? null : readCachedTranscript(transcriptPath(cacheDir, c.index, scribeCacheKey(c.wavSha256, settings)));
    let done = hit ? { cached: true, cacheKey: scribeCacheKey(c.wavSha256, settings), file: transcriptPath(cacheDir, c.index, scribeCacheKey(c.wavSha256, settings)), data: hit, source: 'scribe_v2' } : null;
    if (!done && fallbackReason === null) {
      try {
        done = { ...(await transcribeCorner({ corner: c, cacheDir, key, fetchImpl, settings, reserve: () => reserveScribe({ budgetFile, minutes: minutesOf(c), key, fetchImpl }) })), source: 'scribe_v2' };
      } catch (error) { switchOver(error, c); }
    }
    if (!done) done = await fallbackCorner({ corner: c, cacheDir, fallbackTranscriber, reason: fallbackReason });
    results.push({ index: c.index, ...done });
  }
  const sources = new Set(results.map((r) => r.source));
  const transcriptionSource = sources.size > 1 ? 'mixed' : sources.has('hf_fallback') ? 'hf_fallback' : 'scribe_v2';
  return { gate, uncachedMinutes: minutes, results, transcriptionSource, fallbackReason: sources.has('hf_fallback') ? fallbackReason : null };
}

/** Scribe 응답 → 낱말 [{ text, startMs, endMs, speaker }](낱말 꼴만). */
export function normalizeScribeWords(data) {
  return (data?.words || []).filter((w) => (w.type || 'word') === 'word' && String(w.text || '').trim())
    .map((w) => ({ text: String(w.text).trim(), startMs: Math.round(Number(w.start) * 1000), endMs: Math.round(Number(w.end) * 1000), speaker: w.speaker_id || 'speaker_0' }));
}

// ── F0 화자 정렬 ──────────────────────────────────────────────────────
function decimate(x, factor) {
  const out = new Float32Array(Math.floor(x.length / factor));
  for (let i = 0; i < out.length; i += 1) { let s = 0; for (let j = 0; j < factor; j += 1) s += x[i * factor + j]; out[i] = s / factor; }
  return out;
}
/** 자기상관 기본 주파수(65~380Hz). 프레임마다 유성음이면 F0(Hz)를 돌려준다. */
export function frameF0s(mono, sampleRate = SAMPLE_RATE, { minHz = 65, maxHz = 380, threshold = 0.6, minRms = 0.01 } = {}) {
  const factor = sampleRate >= 32000 ? 4 : 1;
  const y = decimate(mono, factor);
  const sr = sampleRate / factor;
  const frame = Math.round(0.04 * sr), hop = Math.round(frame / 2);
  const minLag = Math.max(2, Math.floor(sr / maxHz)), maxLag = Math.ceil(sr / minHz);
  const out = [];
  const r = new Float64Array(maxLag + 2);
  for (let s = 0; s + frame + maxLag + 1 <= y.length; s += hop) {
    let e0 = 0;
    for (let n = 0; n < frame; n += 1) e0 += y[s + n] * y[s + n];
    if (Math.sqrt(e0 / frame) < minRms) continue;
    let best = 0;
    for (let lag = minLag - 1; lag <= maxLag + 1; lag += 1) {
      let num = 0, e1 = 0;
      for (let n = 0; n < frame; n += 1) { const b = y[s + n + lag]; num += y[s + n] * b; e1 += b * b; }
      r[lag] = e1 > 0 ? num / Math.sqrt(e0 * e1) : 0;
      if (lag >= minLag && lag <= maxLag && r[lag] > best) best = r[lag];
    }
    if (best < threshold) continue;
    // 옥타브 아래 오류를 피하려고 최댓값의 90%를 넘는 가장 짧은 지연의 봉우리를 고른다
    let pick = -1;
    for (let lag = minLag; lag <= maxLag; lag += 1) if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) { pick = lag; break; }
    if (pick < 0) continue;
    const a = r[pick - 1], b = r[pick], c = r[pick + 1];
    const denom = a - 2 * b + c;
    const refined = denom ? pick + 0.5 * (a - c) / denom : pick;
    out.push(sr / refined);
  }
  return out;
}
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** 낱말을 화자별 연속 구간으로 묶는다(틈 0.5초 안은 한 구간). */
export function speakerTurns(words, { gapMs = 500 } = {}) {
  const turns = [];
  for (const w of words) {
    const last = turns[turns.length - 1];
    if (last && last.speaker === w.speaker && w.startMs - last.endMs <= gapMs) last.endMs = Math.max(last.endMs, w.endMs);
    else turns.push({ speaker: w.speaker, startMs: w.startMs, endMs: w.endMs });
  }
  return turns;
}

/**
 * 전처리 WAV에서 speaker_0 · speaker_1 구간의 F0 중앙값을 재서 저음 → host_left, 고음 → host_right로 통일한다.
 * 두 화자 차이가 15Hz 미만이거나 1인 발화면 host_shared로 안전 폴백한다.
 */
export function alignCornerSpeakers({ wavPath, words, minDiffHz = 15, maxAnalyzeSec = 60, minVoicedFrames = 10 }) {
  const info = readWavInfo(wavPath);
  const turns = speakerTurns(words);
  const ids = [...new Set(turns.map((t) => t.speaker))];
  const f0 = {}, voiced = {};
  for (const id of ids) {
    const values = [];
    let analyzed = 0;
    for (const t of turns.filter((x) => x.speaker === id)) {
      if (analyzed >= maxAnalyzeSec) break;
      const sec = Math.min((t.endMs - t.startMs) / 1000, maxAnalyzeSec - analyzed);
      const start = Math.round(t.startMs / 1000 * info.sampleRate);
      values.push(...frameF0s(readWavMono(wavPath, start, start + Math.round(sec * info.sampleRate), info), info.sampleRate));
      analyzed += sec;
    }
    f0[id] = median(values);
    voiced[id] = values.length;
  }
  const shared = (reason) => ({ mode: 'shared', reason, f0, voiced, mapping: Object.fromEntries(ids.map((id) => [id, 'host_shared'])) });
  const usable = ids.filter((id) => voiced[id] >= minVoicedFrames && f0[id] !== null);
  if (ids.length < 2 || usable.length < 2) return shared(ids.length < 2 ? 'single_speaker' : 'insufficient_voicing');
  const [low, high] = [...usable].sort((a, b) => f0[a] - f0[b]);
  if (f0[high] - f0[low] < minDiffHz) return shared('close_pitch');
  const mapping = Object.fromEntries(ids.map((id) => [id, 'host_shared']));
  mapping[low] = 'host_left';
  mapping[high] = 'host_right';
  return { mode: 'split', reason: null, f0, voiced, mapping };
}

// ── 발음 교정(치환) vs 사실 불일치(경고만) ──────────────────────────────
const SUFFIX = /^(?:은|는|이|가|을|를|의|에|에서|에게|와|과|도|만|로|으로|부터|까지|처럼|보다|라고|이라고|이나|나|랑|이랑|조차|마저|뿐|야|이야|께|께서|하고)?[.,!?…]*$/;
const isFactWord = (x) => /\d/.test(x) || extractOrgs(x).length > 0 || extractLaws(x).length > 0;
/**
 * 발음 변형 사전에 있는 것만 치환한다. 여러 낱말이 하나로 합쳐지거나 갈라질 때는 묶음의 [첫 낱말 startMs, 마지막 낱말 endMs]를 그대로 쓴다.
 * 숫자 · 기관명 · 법안명이 든 항목은 사전에 있어도 쓰지 않는다(사실은 절대 자동 치환 금지).
 */
export function correctPronunciation(words, pronunciationMap = {}) {
  const entries = Object.entries(pronunciationMap).filter(([from, to]) => !isFactWord(from) && !isFactWord(to))
    .map(([from, to]) => ({ tokens: from.trim().split(/\s+/), to })).sort((a, b) => b.tokens.length - a.tokens.length);
  const out = [], changes = [];
  for (let i = 0; i < words.length;) {
    let hit = null;
    for (const e of entries) {
      const k = e.tokens.length;
      if (i + k > words.length) continue;
      if (words.slice(i, i + k).some((w) => w.speaker !== words[i].speaker)) continue; // 두 사람이 나눠 한 말은 합치지 않는다
      let ok = true, suffix = '';
      for (let j = 0; j < k && ok; j += 1) {
        const t = words[i + j].text;
        if (j < k - 1) ok = t === e.tokens[j];
        else { suffix = t.slice(e.tokens[j].length); ok = t.startsWith(e.tokens[j]) && SUFFIX.test(suffix); }
      }
      if (ok) { hit = { e, k, suffix }; break; }
    }
    if (!hit) { out.push(words[i]); i += 1; continue; }
    const group = words.slice(i, i + hit.k);
    const word = { ...group[0], text: hit.e.to + hit.suffix, startMs: group[0].startMs, endMs: group[group.length - 1].endMs, corrected: { from: group.map((w) => w.text).join(' ') } };
    changes.push({ from: word.corrected.from, to: word.text, startMs: word.startMs, endMs: word.endMs });
    out.push(word);
    i += hit.k;
  }
  return { words: out, changes };
}

/** 낱말 → 문장(코너 경계 · 화자 경계 · 문장 끝 · 1.5초 넘는 틈에서 끊는다). */
export function buildSentences(words, { gapMs = 1500, maxChars = 160 } = {}) {
  const out = [];
  let cur = null;
  for (const w of words) {
    if (cur && (cur.corner !== w.corner || cur.speaker !== w.speaker || w.startMs - cur.endMs > gapMs || cur.text.length + w.text.length > maxChars || /[.?!。]$/.test(cur.text))) { out.push(cur); cur = null; }
    if (!cur) cur = { speaker: w.speaker, startMs: w.startMs, endMs: w.endMs, text: w.text, ...(w.corner !== undefined ? { corner: w.corner } : {}) };
    else { cur.text += ` ${w.text}`; cur.endMs = w.endMs; }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * 받아쓰기 문장에서 브리프 기준표(factAnchors)와 다른 수치 · 금액 · 날짜 · 퍼센트 · 법안명 · 기관명을 찾는다.
 * 원문에 있는 값이라도 (바로 앞 명사, 단위)에 묶인 값이 아니면 number_context_mismatch, 두 끝값을 다른 범위에서 섞으면 range_mismatch로 남긴다.
 * 고치지 않고 fact_mismatch 목록만 만든다. 1건 이상이면 hasFactMismatch(발행 보류).
 */
export function detectFactMismatches(segments, factAnchors = {}) {
  // 옛 회차 용어집도 지금 셈으로 다시 편다.
  const nums = new Set((factAnchors.numbers || []).map((n) => renormNumber(n.norm, n.kind)));
  const ranges = Array.isArray(factAnchors.ranges) ? new Set(factAnchors.ranges.map((r) => r.norm)) : null;
  const laws = new Set((factAnchors.laws || []).map((l) => l.norm));
  const orgs = new Set((factAnchors.orgs || []).map((o) => o.norm));
  const bindings = {};
  for (const [key, norms] of Object.entries(factAnchors.numberBindings || {})) for (const old of norms) {
    const norm = renormNumber(old), n = extractNumbers(norm)[0];
    (bindings[key.includes('|') || !n ? key : `${key}|${bindKind(n)}`] ||= []).push(norm);
  }
  const mismatches = [];
  segments.forEach((seg, i) => {
    const at = { segmentIndex: i, startMs: seg.startMs, endMs: seg.endMs, speaker: seg.speaker, text: seg.text };
    for (const n of extractNumbers(seg.text)) {
      const key = `${n.noun}|${bindKind(n)}`;
      const bound = n.noun && Object.hasOwn(bindings, key) ? bindings[key] : null;
      if (!nums.has(n.norm)) mismatches.push({ type: n.kind === 'count' ? 'number' : n.kind, heard: n.raw, norm: n.norm, ...at });
      else if (bound && !bound.includes(n.norm)) mismatches.push({ type: 'number_context_mismatch', noun: n.noun, expected: bound, heard: n.raw, norm: n.norm, ...at });
    }
    // 끝값 하나하나가 원문에 있어도 그 둘을 한 범위로 말한 적이 없으면 불일치다(범위를 적지 않던 옛 용어집은 보지 않는다).
    for (const r of ranges ? extractRanges(seg.text) : []) {
      if (!r.loose && !ranges.has(r.norm) && r.norm.split('~').every((x) => nums.has(x))) mismatches.push({ type: 'range_mismatch', heard: r.raw, norm: r.norm, ...at });
    }
    for (const l of extractLaws(seg.text)) if (!laws.has(l.norm)) mismatches.push({ type: 'law', heard: l.raw, norm: l.norm, ...at });
    for (const o of extractOrgs(seg.text)) if (!orgs.has(o.norm)) mismatches.push({ type: 'org', heard: o.raw, norm: o.norm, ...at });
  });
  return { schema: 'synkbrief-radio-fact-mismatch/v1', hasFactMismatch: mismatches.length > 0, count: mismatches.length, mismatches };
}

// ── 타임라인 병합 · 자막 ───────────────────────────────────────────────
/** 코너별 낱말에 chapters.json의 audioStartSample(= audioStartSec × 48000)만 더해 전체 타임라인으로 합친다. */
export function mergeTimeline(perCorner, chapters) {
  const out = [];
  for (const { index, words, mapping } of perCorner) {
    const ch = chapters.corners.find((c) => c.index === index);
    if (!ch) throw new Error(`chapters.json에 코너 ${index}가 없습니다.`);
    const offsetMs = ch.audioStartSample * 1000 / (chapters.sampleRate || SAMPLE_RATE);
    for (const w of words) out.push({ ...w, corner: index, speaker: mapping?.[w.speaker] || w.speaker, startMs: Math.round(w.startMs + offsetMs), endMs: Math.round(w.endMs + offsetMs) });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

export function isOrphanLine(lines) {
  return lines.length === 2 && /^\S+$/u.test(lines[1].trim());
}

export function wrapLines(text, maxLineChars = 22) {
  const t = String(text).trim();
  if (t.length <= maxLineChars) return [t];
  const words = t.split(/\s+/u);
  if (words.length < 2) return [t];
  const length = words.join(' ').length;
  let left = 0, best = 1, distance = Infinity, fitting = 0, fittingDistance = Infinity;
  for (let i = 1; i < words.length; i++) {
    left += words[i - 1].length + (i > 1 ? 1 : 0);
    const right = length - left - 1;
    const difference = Math.abs(left - right);
    if (difference < distance) { best = i; distance = difference; }
    if (i < words.length - 1 && Math.max(left, right) <= maxLineChars && difference < fittingDistance) {
      fitting = i;
      fittingDistance = difference;
    }
  }
  // 두 줄 모두 폭 안에 들고 둘째 줄에도 두 낱말 이상 남는 자리부터 쓴다.
  const cut = fitting || best;
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
}

/** 1~2줄 가독성 자막 꾸러미(화자 바뀜 · 틈 · 글자 수 · 길이 · 문장 끝에서 끊는다). */
export function buildCues(words, { maxChars = 40, maxLineChars = 22, maxDurMs = 7000, gapMs = 800 } = {}) {
  const cues = [];
  let cur = null;
  const flush = () => { if (cur) { cur.lines = wrapLines(cur.text, maxLineChars); cues.push(cur); cur = null; } };
  for (const w of words) {
    if (cur && (cur.speaker !== w.speaker || w.startMs - cur.endMs > gapMs || cur.text.length + 1 + w.text.length > maxChars || w.endMs - cur.startMs > maxDurMs || (/[.?!]$/.test(cur.text) && cur.text.length >= 10))) flush();
    if (!cur) cur = { startMs: w.startMs, endMs: w.endMs, text: w.text, speaker: w.speaker };
    else { cur.text += ` ${w.text}`; cur.endMs = w.endMs; }
  }
  flush();
  return cues;
}
export const toSrt = (cues) => cues.map((c, i) => `${i + 1}\n${srtTime(c.startMs)} --> ${srtTime(c.endMs)}\n${(c.lines || [c.text]).join('\n')}\n`).join('\n');

/** 번역기 주입(translator(texts, lang) → texts). 같은 타이밍으로 다국어 자막을 만든다. */
export async function translateCues(cues, translator, lang = 'en', { maxLineChars = 42 } = {}) {
  if (typeof translator !== 'function') throw new Error('번역기(translator)가 필요합니다.');
  const texts = await translator(cues.map((c) => c.text), lang);
  if (!Array.isArray(texts) || texts.length !== cues.length) throw new Error(`번역 결과 줄 수가 자막(${cues.length})과 다릅니다.`);
  texts.forEach((t, i) => { if (typeof t !== 'string' || !t.trim()) throw new Error(`번역이 빈 줄입니다(${i + 1}번째): ${cues[i].text}`); });
  return cues.map((c, i) => ({ ...c, text: texts[i].trim(), lines: wrapLines(texts[i], maxLineChars) }));
}

/** chapters.json의 전체 길이(초). 합계 칸이 없으면 마지막 코너 끝. */
export function chaptersDurationSec(chapters) {
  if (Number.isFinite(chapters.totalSamples)) return chapters.totalSamples / (chapters.sampleRate || SAMPLE_RATE);
  if (Number.isFinite(chapters.totalSec)) return chapters.totalSec;
  const last = chapters.corners[chapters.corners.length - 1];
  return last && Number.isFinite(last.durationSec) ? last.audioStartSec + last.durationSec : null;
}
/** 유튜브 챕터: 1부 00:00, 2~N부 audioStartSec. 00:00 · 3개 이상 · 오름차순 · 마지막 장을 포함한 구간 10초 이상을 검사(발행기와 같은 셈). */
export function buildYoutubeChapters(chapters, titles = {}, { totalDurationSec = chaptersDurationSec(chapters) } = {}) {
  const lines = chapters.corners.map((c, i) => `${chapterTime(i === 0 ? 0 : c.audioStartSec)} ${titles[c.index] || c.title}`);
  const text = lines.join('\n');
  const errors = require('../../lib/sns-publisher.js').chapterErrors(text, '챕터', { required: true, totalDurationSec });
  if (errors.length) throw Object.assign(new Error(`유튜브 챕터 형식 오류: ${errors.join(', ')}`), { errors });
  return text;
}

// ── 하이라이트 ────────────────────────────────────────────────────────
// 쇼츠 첫 문장이 앞말을 받는 맞장구나 이음말, 어미 조각이면 혼자 떼어 봤을 때 맥락이 끊긴다.
export const WEAK_HOOK_START = /^(?:네[,.]\s|예[,.]\s|그렇죠|맞아요|그니까|그러니까|근데|그런데|어[,.]?\s|음[,.]?\s|그래서|그럼(?!에도)|하지만|아니\s|딱\s*맞는)/;
const FRAGMENT_END = /(?:거요|셈이잖아요|거든요)[.?!]?$/;
const COMPLETE_END = /[.?!。]$/;
// 「…건요.」 「…거요.」로 끝나면 다음 말을 예고하다 끊긴 끝이다.
const TEASER_END = /(?:건요|거요)[.?!]?$/;

/** 쇼츠 첫 문장의 훅 점수: 약한 시작은 깎고, 완결된 질문이나 선언은 더한다. */
export function hookStartScore(text) {
  const t = String(text || '').trim();
  if (!t) return -4;
  if (WEAK_HOOK_START.test(t) || t.length < 16 || FRAGMENT_END.test(t)) return -4; // 「…거요.」는 길어도 앞말에 기댄 조각이다
  if (COMPLETE_END.test(t) && (/[?？]$/.test(t) || t.length >= 18)) return 2;
  return 0;
}

/**
 * 화자 교차 빈도 + 쟁점 낱말 밀도로 점수를 매기고, 문장 · 화자 경계에 붙여 35~55초 창 가운데 겹치지 않는 상위 2~3곳을 고른다.
* 첫 문장의 훅(hookStartScore)과 완결된 끝을 더하고, 서로 다른 코너에서 먼저 고른다. 항목마다 corner를 싣는다.
 */
export function selectHighlights(sentences, { keywords = [], count = 3, minSec = 35, maxSec = 55, targetSec = 45 } = {}) {
  const kw = keywords.map((k) => String(k).toLowerCase()).filter(Boolean);
  const candidates = [];
  for (let i = 0; i < sentences.length; i += 1) {
    let best = null;
    const startBonus = hookStartScore(sentences[i].text);
    for (let j = i; j < sentences.length; j += 1) {
      if (sentences[j].corner !== sentences[i].corner) break; // 코너 · 징글 경계를 넘지 않는다
      const dur = (sentences[j].endMs - sentences[i].startMs) / 1000;
      if (dur > maxSec) break;
      if (dur < minSec) continue;
      const span = sentences.slice(i, j + 1);
      let switches = 0;
      for (let k = 1; k < span.length; k += 1) if (span[k].speaker !== span[k - 1].speaker) switches += 1;
      const text = span.map((s) => s.text).join(' ');
      const lower = text.toLowerCase();
      const keywordHits = kw.reduce((n, k) => n + (lower.split(k).length - 1), 0);
      const endText = String(sentences[j].text || '').trim();
      const endBonus = TEASER_END.test(endText) ? -2 : COMPLETE_END.test(endText) ? 1 : 0;
      const score = (switches * 2 + keywordHits) / (dur / 45) - Math.abs(dur - targetSec) / 100 + startBonus + endBonus;
      const c = { startMs: sentences[i].startMs, endMs: sentences[j].endMs, durationSec: dur, switches, keywordHits, score, text, corner: sentences[i].corner ?? null };
      if (!best || c.score > best.score) best = c;
    }
    if (best) candidates.push(best);
  }
  candidates.sort((a, b) => b.score - a.score);
  // 코너마다 핵심 쟁점 하나씩: 아직 고르지 않은 코너의 후보가 있으면 먼저, 없으면 같은 코너의 차순위.
  const picked = [];
  const free = (c) => !picked.some((p) => c.startMs < p.endMs && p.startMs < c.endMs);
  while (picked.length < count) {
    const used = new Set(picked.map((p) => p.corner));
    const next = candidates.find((c) => free(c) && !used.has(c.corner)) || candidates.find(free);
    if (!next) break;
    picked.push(next);
  }
  return picked.sort((a, b) => a.startMs - b.startMs).map((c, i) => ({ id: `hl_${i + 1}`, ...c, startSec: c.startMs / 1000, endSec: c.endMs / 1000 }));
}

// ── 자막 파일 잠금 · 영어 자막 쓰기 ────────────────────────────────────
/** 한국어 · 영어 자막 파일을 치우고 쓰는 동안 쥐는 회차 잠금. 번역을 기다리는 동안에는 쥐지 않는다. */
export const withSubtitlesLock = (episodeDir, fn) => withFileLock(path.join(episodeDir, 'subtitles.lock'), `subtitles-${process.pid}`, fn, { retryMs: 50, checkPid: true });
function archiveEnglish(episodeDir) {
  for (const name of ['subtitles-en.srt', 'subtitles-en.meta.json', 'subtitles-en.qa.json']) {
    const old = path.join(episodeDir, name);
    if (fs.existsSync(old)) renameWithRetry(old, path.join(episodeDir, `이전_${name}`));
  }
}
/** 번역 출처를 적지 않던 옛 메타는 사람이 만든 것으로 본다(자동 번역은 늘 출처를 적는다). */
const isManualMeta = (meta) => !!meta && (meta.translationSource === 'manual' || !meta.translationSource);
/** 같은 한국어 자막에 붙은(또는 sinceMs 뒤에 쓰인) 수동 영어 자막이 있는가. 한국어 지문이 없는 옛 메타는 소리와 파일 지문으로 본다. */
export function hasManualEnglish(episodeDir, koSrtSha256, sinceMs = Infinity, episodeWavSha256 = null) {
  const srt = path.join(episodeDir, 'subtitles-en.srt');
  const meta = readJson(path.join(episodeDir, 'subtitles-en.meta.json'), null);
  if (!isManualMeta(meta) || !fs.existsSync(srt)) return false;
  const sameSource = !meta.koSrtSha256 && !meta.translationSource
    ? episodeWavSha256 !== null && meta.episodeWavSha256 === episodeWavSha256 && meta.enSrtSha256 === sha256File(srt)
    : meta.koSrtSha256 === koSrtSha256;
  return sameSource || fs.statSync(srt).mtimeMs >= sinceMs;
}
/** 그대로 쓸 수 있는 수동 영어 자막인가(한국어 · 소리 · 파일 지문이 모두 같다). */
function keepsManualEnglish(episodeDir, koSrtSha256, episodeWavSha256) {
  if (!hasManualEnglish(episodeDir, koSrtSha256, Infinity, episodeWavSha256)) return false;
  const meta = readJson(path.join(episodeDir, 'subtitles-en.meta.json'));
  // 한국어 지문을 적지 않던 옛 메타는 지금 한국어 자막 파일도 그대로일 때만 남긴다.
  const koSrt = path.join(episodeDir, 'subtitles-ko.srt');
  if (!meta.koSrtSha256 && fs.existsSync(koSrt) && sha256File(koSrt) !== koSrtSha256) return false;
  return meta.episodeWavSha256 === episodeWavSha256 && meta.enSrtSha256 === sha256File(path.join(episodeDir, 'subtitles-en.srt'));
}
/** 같은 영어 자막이 자동 번역 때 점검에 걸렸던 기록(지금 파일과 치워 둔 이전_ 파일). 없으면 null. */
function priorReview(episodeDir, enSrtSha256) {
  const load = (name) => ['', '이전_'].map((p) => readJson(path.join(episodeDir, p + name), null)).filter((x) => x?.enSrtSha256 === enSrtSha256);
  const qa = load('subtitles-en.qa.json').find((x) => x.verdict === 'review_needed');
  if (qa) return qa;
  const meta = load('subtitles-en.meta.json').find((x) => x.qaVerdict === 'review_needed');
  return meta ? { verdict: 'review_needed', issueCount: meta.qaIssueCount ?? null, enSrtSha256 } : null;
}
/**
 * 영어 자막 세트를 잠금 안에서 쓴다. 번역하는 사이 한국어 자막이나 소리가 바뀌었으면 ko_changed,
 * 자동 번역인데 수동 번역이 먼저 있으면 manual_kept로 쓰지 않고 돌아온다.
 */
export async function writeEnglishSubtitles({ episodeDir, cues, en, episodeWavSha256 = null, transcriptionSource = null, translationSource, startedAt }) {
  const koSrtSha256 = sha256(toSrt(cues)), enSrt = toSrt(en), enSrtSha256 = sha256(enSrt);
  const at = (name) => path.join(episodeDir, name);
  const autoQa = translationSource === 'manual' ? null
    : { ...evaluateEnglishSubtitles(cues.map((c) => c.text), en.map((c) => c.text)), koSrtSha256, enSrtSha256, transcriptionSource };
  return withSubtitlesLock(episodeDir, () => {
    const koMeta = readJson(at('subtitles-ko.meta.json'), {});
    if (koMeta.koSrtSha256 !== koSrtSha256 || (koMeta.episodeWavSha256 ?? null) !== episodeWavSha256) return { status: 'ko_changed' };
    if (translationSource !== 'manual' && hasManualEnglish(episodeDir, koSrtSha256, startedAt, episodeWavSha256)) return { status: 'manual_kept' };
    // 점검에 걸린 자동 번역을 고치지 않고 번역 파일로 넘겼으면 보류를 풀지 않는다(runSubtitles가 먼저 치운 이전_ 파일도 본다).
    const qa = autoQa || priorReview(episodeDir, enSrtSha256);
    archiveEnglish(episodeDir);
    writeFileAtomic(at('subtitles-en.srt'), enSrt);
    if (qa) writeJsonAtomic(at('subtitles-en.qa.json'), qa);
    writeJsonAtomic(at('subtitles-en.meta.json'), { episodeWavSha256, enSrtSha256, koSrtSha256, transcriptionSource, translationSource, ...(qa ? { qaVerdict: qa.verdict, qaIssueCount: qa.issueCount } : {}) });
    return { status: 'ok', qa };
  });
}

// ── 회차 자막 한 번에 ─────────────────────────────────────────────────
/**
 * 전처리 corner_0N.wav → Scribe(캐시) → 발음 교정 → F0 화자 정렬 → audioStartSec 병합 → fact_mismatch · subtitles-ko/en.srt · 챕터 · 하이라이트.
 * translationSource: translator가 사람이 채운 번역 파일이면 manual, 자동 번역이면 hf_auto.
 */
export async function runSubtitles({ episodeDir, corners, chapters, glossary, translator, translationSource = 'manual', key, fetchImpl = fetch, budgetFile = defaultBudgetFile(), keywords = [], titles = {}, fallbackTranscriber = null, onFallback = null }) {
  const cacheDir = path.join(episodeDir, 'transcripts');
  // 상대 경로는 회차 폴더 기준. 받아쓰기 캐시 키와 분량은 상태 기록이 아니라 지금 WAV에서 잰다.
  const abs = corners.map((c) => {
    const wavPath = path.resolve(episodeDir, c.wavPath);
    const wavSha256 = sha256File(wavPath);
    const inEpisode = chapters.corners.find((x) => x.index === c.index);
    if (inEpisode?.wavSha256 && inEpisode.wavSha256 !== wavSha256) throw new Error(`코너 ${c.index} WAV가 합본할 때와 다릅니다 — 합본을 다시 하세요.`);
    return { ...c, wavPath, wavSha256, samples: readWavInfo(wavPath).totalSamples };
  });
  const tx = await transcribeEpisode({ corners: abs, cacheDir, key, fetchImpl, budgetFile, fallbackTranscriber, onFallback });
  const perCorner = [], rawPerCorner = [], speakers = {}, corrections = [];
  for (const c of abs) {
    const data = tx.results.find((r) => r.index === c.index).data;
    const heard = normalizeScribeWords(data);
    const { words, changes } = correctPronunciation(heard, glossary?.pronunciationMap || {});
    const align = alignCornerSpeakers({ wavPath: c.wavPath, words });
    speakers[c.index] = align;
    corrections.push(...changes.map((x) => ({ corner: c.index, ...x })));
    perCorner.push({ index: c.index, words, mapping: align.mapping });
    rawPerCorner.push({ index: c.index, words: heard, mapping: align.mapping });
  }
  const words = mergeTimeline(perCorner, chapters);
  const sentences = buildSentences(words);
  // 발음 교정이 불일치를 가리지 못하게 교정 전 발화도 같이 본다(교정 뒤 목록에 이미 있는 것은 겹쳐 적지 않는다).
  const anchors = glossary?.factAnchors || {};
  const cues = buildCues(words);
  const koSrt = toSrt(cues), koSrtSha256 = sha256(koSrt), episodeWavSha256 = chapters.episodeWavSha256 ?? null;
  const facts = detectFactMismatches(sentences, anchors);
  const seenFacts = new Set(facts.mismatches.map((m) => `${m.type} ${m.norm}`));
  const hidden = detectFactMismatches(buildSentences(mergeTimeline(rawPerCorner, chapters)), anchors).mismatches.filter((m) => !seenFacts.has(`${m.type} ${m.norm}`));
  facts.mismatches.push(...hidden.map((m) => ({ ...m, beforeCorrection: true })));
  Object.assign(facts, { count: facts.mismatches.length, hasFactMismatch: facts.mismatches.length > 0, episodeWavSha256, koSrtSha256 });
  const highlights = selectHighlights(sentences, { keywords });
  const manualRun = !!translator && translationSource === 'manual';
  const save = (name, value) => writeJsonAtomic(path.join(episodeDir, name), value);
  // 겹쳐 돈 두 실행의 판정과 자막이 섞이지 않게 한 잠금 안에서 모두 쓴다.
  // 옛 영어 자막이 새 한국어 자막과 섞이지 않게 먼저 치운다. 한국어 자막이 그대로면 사람이 만든 영어 자막은 남긴다.
  const manualKept = await withSubtitlesLock(episodeDir, () => {
    const keep = !manualRun && keepsManualEnglish(episodeDir, koSrtSha256, episodeWavSha256);
    if (!keep) archiveEnglish(episodeDir);
    save('speakers.json', { schema: 'synkbrief-radio-speakers/v1', corners: speakers, corrections, transcriptionSource: tx.transcriptionSource, fallbackReason: tx.fallbackReason || null });
    save('sentences.json', sentences);
    save('speaker_segments.json', speakerTurns(words, { gapMs: 300 }).map((t) => ({ startSec: t.startMs / 1000, endSec: t.endMs / 1000, speaker: t.speaker })));
    save('fact_mismatch.json', facts);
    save('cues_ko.json', cues);
    save('highlights.json', highlights);
    writeFileAtomic(path.join(episodeDir, 'subtitles-ko.srt'), koSrt);
    save('subtitles-ko.meta.json', { episodeWavSha256, koSrtSha256 });
    return keep;
  });
  let en = null, english = { status: manualKept ? 'manual_kept' : 'none' };
  if (translator && !manualKept) {
    const startedAt = Date.now();
    const translated = await translateCues(cues, translator, 'en');
    english = await writeEnglishSubtitles({ episodeDir, cues, en: translated, episodeWavSha256, transcriptionSource: tx.transcriptionSource, translationSource, startedAt });
    if (english.status === 'ko_changed') throw new Error('번역하는 사이 한국어 자막이 바뀌어 영어 자막을 만들지 않았습니다 — 자막 단계를 다시 하세요.');
    if (english.status === 'ok') en = translated;
  }
  const chaptersText = buildYoutubeChapters(chapters, titles);
  writeFileAtomic(path.join(episodeDir, 'youtube_chapters.txt'), `${chaptersText}\n`);
  return { facts, cues, en, english, chaptersText, highlights, speakers, gate: tx.gate, transcriptionSource: tx.transcriptionSource, fallbackReason: tx.fallbackReason, fallbackEngines: [...new Set(tx.results.filter((r) => r.source === 'hf_fallback').map((r) => r.data.engine).filter(Boolean))] };
}
