// 몽글의 하루 — 튜터가 권한 것과 그 뒤 (2026-12-09)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「데이터와 파일의 짜임」의
//     「튜터가 권한 것과 그 뒤」, 완료 조건 3의 마지막 문장
//
// 엔진의 판 응답(feedback.given)은 열었는지를 담지 못하니 제품이 따로 적는다.
//   - 권함 하나: 권함 번호(id), 까닭의 종류(reason, tutor/lines.json의 reasons 이름), 보인 때(shownAt),
//     그리고 그 권함을 보인 하루가 끝나는 새벽 4시(until).
//   - 그 권함으로 연 판의 번호(setId)를 같은 권함 번호에 잇는다. until을 지나 이으려 하면 잇지 않는다.
//   - until까지 이어진 판이 없으면 그때 「안 연 것」이다. 그 전에는 「아직 모름」.
//   - 저장은 progress.mjs의 저장 칸 하나(record.recs)에 함께 두고, 「연습 기록 비우기」가 함께 지운다.
// 브라우저에서도 돌도록 node: 모듈을 가져오지 않는다(까닭 이름은 lines.json과 같은지 시험이 지킨다).
import { dayKey, nextDayStart, loadRecord, saveRecord } from './progress.mjs';

export const RECOMMEND_REASONS = Object.freeze([
  'unit.retry', 'unit.shaky', 'unit.due', 'unit.new', 'pace.breather', 'idle',
  'day.open', 'day.close', 'day.return', 'week.card',
]);
export const OUTCOMES = Object.freeze(['opened', 'not_opened', 'pending']);
const SET_ID_MAX = 200;

export class RecommendError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RecommendError';
  }
}

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const toMs = (now) => {
  const ms = now instanceof Date ? now.getTime() : now;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new RecommendError(`시각이 아니다: ${String(now)}`);
  return ms;
};
const okSetId = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= SET_ID_MAX;

// 저장된 권함에서 꼴이 맞는 것만 남긴다. 던지지 않는다.
export function cleanRecs(recs) {
  if (!isObj(recs) || !Number.isInteger(recs.seq) || recs.seq < 0 || !Array.isArray(recs.list)) return { seq: 0, list: [] };
  const ids = new Set();
  const list = [];
  for (const r of recs.list) {
    if (!isObj(r) || typeof r.id !== 'string' || ids.has(r.id)) continue;
    if (!RECOMMEND_REASONS.includes(r.reason)) continue;
    if (!Number.isFinite(r.shownAt) || !Number.isFinite(r.until) || r.until <= r.shownAt) continue;
    if (r.setId != null && !(okSetId(r.setId) && Number.isFinite(r.openedAt) && r.openedAt < r.until)) continue;
    ids.add(r.id);
    list.push({ id: r.id, reason: r.reason, shownAt: r.shownAt, until: r.until, setId: r.setId ?? null, openedAt: r.setId != null ? r.openedAt : null });
  }
  return { seq: Math.max(recs.seq, list.length), list };
}

// 권함 하나를 남긴다 → { recs, id }
export function addRecommendation(recs, { reason }, now, opts = {}) {
  if (!RECOMMEND_REASONS.includes(reason)) throw new RecommendError(`없는 까닭: ${String(reason)}`);
  const ms = toMs(now);
  const base = cleanRecs(recs);
  const key = dayKey(ms, opts);
  const taken = new Set(base.list.map((r) => r.id));
  let seq = base.seq + 1;
  while (taken.has(`rec-${key}-${seq}`)) seq += 1; // 깨졌다 살아난 기록과도 번호가 겹치지 않게
  const id = `rec-${key}-${seq}`;
  const rec = { id, reason, shownAt: ms, until: nextDayStart(ms, opts), setId: null, openedAt: null };
  return { recs: { seq, list: [...base.list, rec] }, id };
}

// 그 권함으로 연 판의 번호를 잇는다 → { recs, linked }
//   until(권한 날의 새벽 4시)을 지났으면 잇지 않는다(linked:false, 그 권함은 안 연 것으로 남는다).
//   이미 이어진 권함에 다른 판을 이으려 하면 처음 판을 그대로 둔다(같은 판이면 linked:true).
export function linkSet(recs, { recId, setId }, now) {
  if (!okSetId(setId)) throw new RecommendError(`판 번호가 아니다: ${String(setId)}`);
  const ms = toMs(now);
  const base = cleanRecs(recs);
  const at = base.list.findIndex((r) => r.id === recId);
  if (at < 0) throw new RecommendError(`없는 권함 번호: ${String(recId)}`);
  const rec = base.list[at];
  if (rec.setId != null) return { recs: base, linked: rec.setId === setId };
  if (ms >= rec.until || ms < rec.shownAt) return { recs: base, linked: false };
  const list = base.list.slice();
  list[at] = { ...rec, setId, openedAt: ms };
  return { recs: { ...base, list }, linked: true };
}

// 한 권함의 그 뒤: 'opened' | 'not_opened'(새벽 4시를 지나도록 이어진 판이 없다) | 'pending'(아직 모름)
export function outcomeOf(rec, now) {
  const ms = toMs(now);
  if (rec.setId != null) return 'opened';
  return ms >= rec.until ? 'not_opened' : 'pending';
}

export function summarizeRecs(recs, now) {
  const out = { opened: 0, not_opened: 0, pending: 0 };
  for (const r of cleanRecs(recs).list) out[outcomeOf(r, now)] += 1;
  return out;
}

// 저장소와 함께 쓰는 길(진도와 같은 저장 칸)
export function recordRecommendation(storage, input, now, opts) {
  const record = loadRecord(storage);
  const { recs, id } = addRecommendation(record.recs, input, now, opts);
  saveRecord(storage, { ...record, recs });
  return id;
}

export function recordOpenedSet(storage, input, now) {
  const record = loadRecord(storage);
  const { recs, linked } = linkSet(record.recs, input, now);
  if (linked) saveRecord(storage, { ...record, recs });
  return linked;
}

export function readRecommendations(storage, now) {
  return cleanRecs(loadRecord(storage).recs).list.map((r) => ({ ...r, outcome: outcomeOf(r, now) }));
}
