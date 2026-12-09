// SYNK Filter 거르기 한 번 (WaveC v0.6 2.0절 흐름)
// 항목 → dedupe → score → select → 카드 · 대본. 화면과 시험이 같은 함수를 쓴다. DOM · Node 의존 없음.

import { dedupe, titleHash } from './dedupe.mjs';
import { score } from './relevance-scorer.mjs';
import { select } from './cap3-selector.mjs';
import { buildCard, buildScript } from './brief-script.mjs';
import { dayKeyOf } from './budget.mjs';

/**
 * runFilter({ items, goals, profile, seen, prevDecisions, now, goalsChanged })
 * → { error?, result, cards, script, model }
 */
export function runFilter({ items = [], goals = [], profile = {}, seen = [], prevDecisions = {}, now = Date.now(), goalsChanged = false } = {}) {
  if (!goals.length) return { error: 'NO_GOALS' };
  const today = dayKeyOf(now);
  const blocked = items.filter((it) => it.fetchState === 'blocked');
  const unreadable = items.filter((it) => it.fetchState === 'unreadable');
  const pending = items.filter((it) => it.fetchState === 'pending');
  const readable = items.filter((it) => !['blocked', 'unreadable', 'pending'].includes(it.fetchState));
  const d = dedupe(readable, { seen, profile, prevDecisions, now, today });
  const s = score(d.keep, { goals, profile, seen, now, penalties: d.penalties });
  if (s.error) return { error: s.error };
  const result = select(s.scored, d.drops, { today, now, prevDecisions, unreadable, blocked, pending, goalsChanged, allItemIds: items.map((it) => it.itemId) });
  const cards = result.main.map((dec) => buildCard(dec, { goals }));
  const script = cards.length ? buildScript({ cards, N: result.stats.N, D: result.stats.D, dayKey: today }) : null;
  return { result, cards, script, model: s.model, clusters: d.clusters };
}

/** 오늘 메인으로 노출된 항목의 제목 SimHash를 고리에 더한다(글은 없이 해시와 날짜만). */
export function seenEntriesOf(result, dayKey) {
  return result.main.map((d) => ({ hash: titleHash(d.title, d), dayKey })).filter((x) => x.hash);
}

/** 저장용 결정 표(원문 문장 0바이트: scoreTerms · cardPreview만, lede · features 없음) */
export function storableDecisions(result) {
  const out = {};
  for (const [id, d] of Object.entries(result.decisions)) {
    // n(같은 소식 묶음 수 · 본 소식 며칠 전)은 새로고침 뒤 이유 문구에 그대로 쓰이므로 숫자일 때만 남긴다.
    const n = Number.isFinite(d.n) ? d.n : null;
    if (d.decision === 'pending') { out[id] = { ...d, decision: 'unreadable', reasonCode: 'fetch_timeout', n: null }; continue; }
    out[id] = { ...d, n };
  }
  return out;
}
