'use strict';
/* Solio Pick 1단계(WaveA_정밀계약_20261209.md 1절 v3.1)의 순수 알고리즘과 회원 · 칸 · 스코프별 저장 호스트.
   - 스코프: { scopeKind: 'self' } → Office/<member>/pick/<compartmentId>/self/, { scopeKind: 'client', projectId } → .../client_<projectId>/
   - 원자 쓰기: mkdir(0o700) → open(temp,'wx',0o600) → writeFile → sync → close → current() 재확인(AUTH_CHANGED) → renameSync
   - matches.json에는 원문을 두지 않고 { id, ts, domain, left, right, outcome, reasonChip }만 최근 500건 둔다
   - 완결 토너먼트(N=2 단판, N=3..4 전체 쌍대 + BTL 공동 1위 결승, N=5..16 단일 제거 + 동적 남은 비교 + 0승 부전승 차단)
   - 기준표: 롤링 창 안의 단일 점수 wins / appearances(>= 3)로 adopt(>= 0.70) · avoid(<= 0.30), 각 방향 8개, pinned 보호, dismissedKeys 차단
   출처 마스킹은 idea-thinking-blind.cjs의 createRedactor를 그대로 쓴다 */
const fs = require('./write-guard.cjs').fs;
const path = require('node:path');
const crypto = require('node:crypto');
const { createRedactor } = require('./idea-thinking-blind.cjs');

const fail = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

const PICK_DOMAINS = Object.freeze(['design_visual', 'copy_tone', 'biz_strategy', 'reply_voice', 'shortform_hook']);
const PICK_COMPARTMENTS = Object.freeze(['personal', 'company']);
const PICK_ATTR_WHITELIST = Object.freeze({
  surfaceTone: Object.freeze(['dark', 'light', 'warm', 'cool']),
  layoutStyle: Object.freeze(['minimal', 'editorial', 'dense', 'split']),
  copyTone: Object.freeze(['concise', 'warm', 'direct', 'formal']),
  contrastGrade: Object.freeze(['AAA', 'AA', 'warn']),
  charBucket: Object.freeze(['short', 'medium', 'long']),
  bulletBucket: Object.freeze(['none', 'few', 'many']),
  hasLeadingNumber: Object.freeze(['true', 'false']),
});
const PICK_ATTR_KEYS = Object.freeze(Object.keys(PICK_ATTR_WHITELIST));
const REASON_CHIPS = Object.freeze(['clean', 'impact', 'trust', 'voice']);
const OUTCOMES = Object.freeze(['left', 'right', 'both_bad']);
const RESERVED_PROJECT_IDS = Object.freeze(['self', 'default', 'global']);
const PROJECT_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MEMBER = /^[A-Za-z0-9_-]{1,80}$/;
const CANDIDATE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const SESSION_ID = /^[a-f0-9]{24}$/;
const MATCH_ID = /^m[0-9]{1,3}$/;
const RULE_KEY = /^[a-z_]{1,20}\|[A-Za-z]{1,20}\|[A-Za-z]{1,10}\|(?:adopt|avoid)$/;
const MAX_MATCHES = 500;
const MAX_RULES_PER_SIDE = 8;
const MIN_APPEARANCES = 3;
const ADOPT_AT = 0.70;
const AVOID_AT = 0.30;
const LENGTH_BIAS_AT = 0.80;
const BTL_SMOOTHING = 0.1;
const BTL_MAX_ITER = 50;
const BTL_EPS = 1e-6;
const TIE_EPS = 1e-6;
const MIN_CANDIDATES = 2;
const MAX_CANDIDATES = 16;
const MAX_CONTENT_CHARS = 200000;
const MAX_LABEL_CHARS = 120;
const MAX_TOTAL_CHARS = 1600000;
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const CANDIDATE_KINDS = Object.freeze(['text', 'html', 'palette']);

/* 모티프 공용 슬롯 정본표(1.1절). scopeKind === 'self'에서만 쓴다 */
const MOTIF_SLOTS = Object.freeze({
  design_visual: Object.freeze({ guideDomain: 'creative_leisure', slotKey: 'reference_tone' }),
  copy_tone: Object.freeze({ guideDomain: 'creative_leisure', slotKey: 'draft_format' }),
  biz_strategy: Object.freeze({ guideDomain: 'work_finance', slotKey: 'priority_rule' }),
  reply_voice: Object.freeze({ guideDomain: 'work_finance', slotKey: 'deliverable_style' }),
  shortform_hook: Object.freeze({ guideDomain: 'creative_leisure', slotKey: 'hook_preference' }),
});

/* 속성 값의 사람 말(기준표와 모티프 요약에 쓴다) */
const ATTR_LABELS = Object.freeze({
  surfaceTone: Object.freeze({ dark: '어두운 바탕', light: '밝은 바탕', warm: '따뜻한 색감', cool: '차가운 색감' }),
  layoutStyle: Object.freeze({ minimal: '여백 많은 배치', editorial: '잡지형 배치', dense: '촘촘한 배치', split: '나눈 화면 배치' }),
  copyTone: Object.freeze({ concise: '간결한 말투', warm: '다정한 말투', direct: '단도직입 말투', formal: '격식 있는 말투' }),
  contrastGrade: Object.freeze({ AAA: '아주 잘 읽히는 대비', AA: '잘 읽히는 대비', warn: '약한 대비' }),
  charBucket: Object.freeze({ short: '짧은 분량', medium: '중간 분량', long: '긴 분량' }),
  bulletBucket: Object.freeze({ none: '목록 없는 글', few: '목록 조금', many: '목록 많은 글' }),
  hasLeadingNumber: Object.freeze({ true: '숫자로 여는 글', false: '숫자 없이 여는 글' }),
});

/* ── 정밀 시크릿 정규식(1.3절) ── */
const SECRET_PATTERNS = Object.freeze([
  /(?<![A-Za-z0-9_-])sk-(?:proj-|live-|ant-)?[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/,
  /(?<![A-Za-z0-9_-])gh[pousr]_[A-Za-z0-9]{20,}/,
  /(?<![A-Za-z0-9_-])github_pat_[A-Za-z0-9_]{22,}/,
  /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}/,
  /(?<![A-Za-z0-9_-])AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}/i,
]);
const PERSIST_SECRET_PATTERN = /\b(?:password|passwd|api_?key|secret_?key)\s*[:=]\s*\S{8,}/i;
const hasSecret = text => typeof text === 'string' && SECRET_PATTERNS.some(re => re.test(text));
const hasPersistSecret = text => typeof text === 'string' && (hasSecret(text) || PERSIST_SECRET_PATTERN.test(text));

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const only = (o, keys) => plain(o) && Object.keys(o).every(k => keys.includes(k));
const sha256 = text => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

/* ── 스코프 ── */
function normalizeScope(input) {
  if (!plain(input)) throw fail('VALUE');
  const { compartmentId, scopeKind, projectId } = input;
  if (!PICK_COMPARTMENTS.includes(compartmentId)) throw fail('VALUE');
  if (scopeKind === 'self') {
    if (projectId !== undefined && projectId !== null) throw fail('VALUE');
    return Object.freeze({ compartmentId, scopeKind: 'self', key: `${compartmentId}/self`, folder: 'self' });
  }
  if (scopeKind === 'client') {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId) || RESERVED_PROJECT_IDS.includes(projectId)) throw fail('VALUE');
    if (hasPersistSecret(projectId)) throw fail('SECRET_DETECTED');
    return Object.freeze({ compartmentId, scopeKind: 'client', projectId, key: `${compartmentId}/client_${projectId}`, folder: `client_${projectId}` });
  }
  throw fail('VALUE');
}
function scopeDir(userData, member, scope) {
  if (typeof member !== 'string' || !MEMBER.test(member)) throw fail('ACCOUNT');
  return path.join(userData, 'Office', member, 'pick', scope.compartmentId, scope.folder);
}

/* ── 닫힌 속성 ── */
function sanitizeAttrs(attrs) {
  if (attrs === undefined || attrs === null) return {};
  if (!plain(attrs)) throw fail('VALUE');
  const out = {};
  for (const [k, v] of Object.entries(attrs)) {
    const allowed = Object.prototype.hasOwnProperty.call(PICK_ATTR_WHITELIST, k) ? PICK_ATTR_WHITELIST[k] : null;
    const value = typeof v === 'boolean' ? String(v) : v;
    if (!allowed || typeof value !== 'string' || !allowed.includes(value)) throw fail('VALUE');
    out[k] = value;
  }
  return out;
}
const attrLabel = (k, v) => ATTR_LABELS[k]?.[v] || '';
/* attrKey는 문자열이면서 화이트리스트의 직접 소유 키여야 한다(['surfaceTone'] 같은 배열 강제 변환, toString 같은 상속 키 차단) */
const validAttr = (k, v) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(PICK_ATTR_WHITELIST, k) && typeof v === 'string' && PICK_ATTR_WHITELIST[k].includes(v);

/* ── 무작위 ── */
function shuffle(list, randomInt) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ── BTL(Bradley-Terry-Luce) 단일 점수 ──
   matches: [{ a, b, outcome: 'a'|'b'|'both_bad' }]. both_bad는 행렬에 넣지 않는다. 라플라스 스무딩 0.1, MM 반복 최대 50회(수렴 1e-6).
   돌려주는 strength는 합이 1, score는 1000점 정규화(합 1000)다 */
function btlScores(ids, matches) {
  const n = ids.length, at = new Map(ids.map((id, i) => [id, i]));
  const w = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) w[i][j] = BTL_SMOOTHING;
  for (const m of matches) {
    if (m.outcome === 'both_bad') continue;
    const win = m.outcome === 'a' ? m.a : m.b, lose = m.outcome === 'a' ? m.b : m.a;
    if (!at.has(win) || !at.has(lose)) continue;
    w[at.get(win)][at.get(lose)] += 1;
  }
  let p = new Array(n).fill(1 / n);
  for (let iter = 0; iter < BTL_MAX_ITER; iter++) {
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      let wins = 0, denom = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        wins += w[i][j];
        denom += (w[i][j] + w[j][i]) / (p[i] + p[j]);
      }
      next[i] = denom > 0 ? wins / denom : p[i];
    }
    const sum = next.reduce((s, v) => s + v, 0) || 1;
    for (let i = 0; i < n; i++) next[i] /= sum;
    const delta = Math.max(...next.map((v, i) => Math.abs(v - p[i])));
    p = next;
    if (delta < BTL_EPS) break;
  }
  const out = {};
  ids.forEach((id, i) => { out[id] = { strength: p[i], score: p[i] * 1000 }; });
  return out;
}

/* ── 완결 토너먼트(순수 상태 기계) ──
   상태는 평범한 객체다. 매 매치의 좌우는 randomInt(2)로, 라운드 짝은 무작위 섞기로 정한다 */
function createTournament(ids, { randomInt = crypto.randomInt } = {}) {
  if (!Array.isArray(ids) || ids.length < MIN_CANDIDATES) throw fail('TOO_FEW');
  if (ids.length > MAX_CANDIDATES) throw fail('TOO_MANY');
  if (new Set(ids).size !== ids.length) throw fail('VALUE');
  const n = ids.length;
  const t = {
    n, ids: [...ids], mode: n === 2 ? 'single' : n <= 4 ? 'allpairs' : 'bracket', phase: 'main', status: 'running',
    wins: Object.fromEntries(ids.map(id => [id, 0])), losses: Object.fromEntries(ids.map(id => [id, 0])), bothBad: Object.fromEntries(ids.map(id => [id, 0])),
    played: [], queue: [], advanced: [], bye: null, current: null, seq: 0,
    winnerId: null, unplayedCandidateId: null, tiebreak: false, tieIds: [], tieWins: {}, btl: null, commonBothBad: false,
  };
  if (t.mode === 'single') t.queue = [[ids[0], ids[1]]];
  else if (t.mode === 'allpairs') {
    const pairs = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([ids[i], ids[j]]);
    t.queue = shuffle(pairs, randomInt);
  } else startRound(t, shuffle(ids, randomInt));
  nextMatch(t, randomInt);
  return t;
}
function startRound(t, alive) {
  t.queue = [];
  t.advanced = [];
  t.bye = null;
  for (let i = 0; i + 1 < alive.length; i += 2) t.queue.push([alive[i], alive[i + 1]]);
  if (alive.length % 2 === 1) t.bye = alive[alive.length - 1];
}
function nextMatch(t, randomInt) {
  if (t.status !== 'running') { t.current = null; return; }
  const pair = t.queue.shift();
  if (!pair) { t.current = null; return; }
  const swap = randomInt(2) === 1;
  t.seq += 1;
  t.current = { matchId: 'm' + t.seq, leftId: swap ? pair[1] : pair[0], rightId: swap ? pair[0] : pair[1] };
}
/* 지금 단계(본선 단일 제거 또는 결승 타이브레이크)의 남은 비교 수: 이번 라운드 남은 짝 + (이번 라운드 뒤 생존 추정 - 1) */
function bracketRemaining(t) {
  const pendingPairs = t.queue.length + (t.current ? 1 : 0);
  const survivors = t.advanced.length + pendingPairs + (t.bye ? 1 : 0);
  return pendingPairs + Math.max(0, survivors - 1);
}
function tournamentProgress(t) {
  const current = t.played.length + (t.current ? 1 : 0);
  let remaining = 0;
  if (t.status === 'running') {
    if (t.mode === 'single') remaining = t.current ? 1 : 0;
    else if (t.mode === 'allpairs' && t.phase === 'main') remaining = t.queue.length + (t.current ? 1 : 0);
    else remaining = bracketRemaining(t);
  }
  return { current, remainingEstimate: remaining, tiebreak: t.tiebreak === true };
}
function finish(t, status, winnerId = null, extra = {}) {
  t.status = status;
  t.winnerId = status === 'completed' ? winnerId : null;
  t.current = null;
  t.queue = [];
  Object.assign(t, extra);
}
/* 단일 제거 라운드가 끝났을 때. 홀로 남은 생존자가 1승도 없으면(wins === 0) 부전승으로 우승시키지 않는다 */
function closeBracketRound(t, randomInt) {
  const next = [...t.advanced, ...(t.bye ? [t.bye] : [])];
  if (next.length === 0) return finish(t, 'no_winner');
  if (next.length === 1) {
    const only1 = next[0];
    if (t.phase === 'tiebreak') {
      // 결승 타이브레이크는 결승에서 1승 이상 거둔 후보만 유일한 1위가 된다(전원 both_bad면 승자 없음)
      return (t.tieWins[only1] || 0) > 0 ? finish(t, 'completed', only1) : finish(t, 'no_winner');
    }
    if (t.wins[only1] === 0) return finish(t, 'no_winner', null, { unplayedCandidateId: only1 });
    return finish(t, 'completed', only1);
  }
  startRound(t, shuffle(next, randomInt));
}
function allPairsResult(t, randomInt) {
  const totalWins = Object.values(t.wins).reduce((s, v) => s + v, 0);
  if (totalWins === 0) return finish(t, 'no_winner');
  const scores = btlScores(t.ids, t.played.map(m => ({ a: m.leftId, b: m.rightId, outcome: m.outcome === 'left' ? 'a' : m.outcome === 'right' ? 'b' : 'both_bad' })));
  t.btl = scores;
  const top = Math.max(...t.ids.map(id => scores[id].strength));
  const leaders = t.ids.filter(id => Math.abs(scores[id].strength - top) <= TIE_EPS);
  if (leaders.length === 1) return finish(t, 'completed', leaders[0]);
  // 공동 1위 결승: 2명이면 1매치, 3~4명이면 단일 제거(최대 3매치)
  t.phase = 'tiebreak';
  t.tiebreak = true;
  t.tieIds = [...leaders];
  t.tieWins = Object.fromEntries(leaders.map(id => [id, 0]));
  startRound(t, shuffle(leaders, randomInt));
}
function applyVote(t, { matchId, outcome, common = false }, { randomInt = crypto.randomInt } = {}) {
  if (t.status !== 'running' || !t.current) throw fail('SESSION_DONE');
  if (matchId !== t.current.matchId) throw fail('STALE_MATCH');
  if (!OUTCOMES.includes(outcome)) throw fail('VALUE');
  const m = { ...t.current, outcome, phase: t.phase };
  t.played.push(m);
  t.current = null;
  if (outcome === 'both_bad') {
    t.bothBad[m.leftId] += 1; t.bothBad[m.rightId] += 1;
    if (common) t.commonBothBad = true;
  } else {
    const win = outcome === 'left' ? m.leftId : m.rightId, lose = outcome === 'left' ? m.rightId : m.leftId;
    t.wins[win] += 1; t.losses[lose] += 1;
    if (t.phase === 'tiebreak') t.tieWins[win] = (t.tieWins[win] || 0) + 1;
    if (t.mode === 'bracket' || t.phase === 'tiebreak') t.advanced.push(win);
  }
  if (t.mode === 'single') {
    if (outcome === 'both_bad') finish(t, 'no_winner');
    else finish(t, 'completed', outcome === 'left' ? m.leftId : m.rightId);
    return t;
  }
  if (t.queue.length === 0) {
    if (t.mode === 'allpairs' && t.phase === 'main') allPairsResult(t, randomInt);
    else closeBracketRound(t, randomInt);
  }
  nextMatch(t, randomInt);
  return t;
}

/* ── 기준표 합성 ── */
const ruleKey = (domain, attrKey, attrValue, polarity) => `${domain}|${attrKey}|${attrValue}|${polarity}`;
function attrStats(matches, domain) {
  const stats = new Map();
  const at = (k, v) => { const key = k + '|' + v; if (!stats.has(key)) stats.set(key, { attrKey: k, attrValue: v, wins: 0, losses: 0, bothBad: 0 }); return stats.get(key); };
  for (const m of matches) {
    if (m.domain !== domain) continue;
    const L = m.left?.attrs || {}, R = m.right?.attrs || {};
    if (m.outcome === 'both_bad') {
      // 두 후보의 공통 속성에만 1회 가산한다
      for (const [k, v] of Object.entries(L)) if (R[k] === v) at(k, v).bothBad += 1;
      continue;
    }
    const W = m.outcome === 'left' ? L : R, Lo = m.outcome === 'left' ? R : L;
    for (const [k, v] of Object.entries(W)) at(k, v).wins += 1;
    for (const [k, v] of Object.entries(Lo)) at(k, v).losses += 1;
  }
  return stats;
}
function synthesizeRubric(matches, domain, { dismissedKeys = [], limit = MAX_RULES_PER_SIDE } = {}) {
  const window = matches.slice(-MAX_MATCHES);
  const dismissed = new Set(dismissedKeys);
  const adopt = [], avoid = [];
  for (const s of attrStats(window, domain).values()) {
    const appearances = s.wins + s.losses + s.bothBad;
    if (appearances < MIN_APPEARANCES) continue;
    const score = s.wins / appearances;
    const polarity = score >= ADOPT_AT ? 'adopt' : score <= AVOID_AT ? 'avoid' : null;
    if (!polarity) continue;
    const key = ruleKey(domain, s.attrKey, s.attrValue, polarity);
    if (dismissed.has(key)) continue;
    (polarity === 'adopt' ? adopt : avoid).push({ key, domain, attrKey: s.attrKey, attrValue: s.attrValue, polarity, score: Math.round(score * 1000) / 1000, appearances, wins: s.wins, losses: s.losses, bothBad: s.bothBad, label: attrLabel(s.attrKey, s.attrValue) });
  }
  adopt.sort((a, b) => b.score - a.score || b.appearances - a.appearances || a.key.localeCompare(b.key));
  avoid.sort((a, b) => a.score - b.score || b.appearances - a.appearances || a.key.localeCompare(b.key));
  // 승패가 난 비교 전체(분량 속성이 없는 승자도 분모에 넣는다)의 80% 이상에서 긴 분량이 이겼으면 분량 편향 참고 표식을 따로 붙인다
  const decided = window.filter(m => m.domain === domain && m.outcome !== 'both_bad');
  const longCount = decided.filter(m => (m.outcome === 'left' ? m.left : m.right)?.attrs?.charBucket === 'long').length;
  return { domain, adopt: adopt.slice(0, limit), avoid: avoid.slice(0, limit), lengthBias: decided.length >= MIN_APPEARANCES && longCount / decided.length >= LENGTH_BIAS_AT };
}
/* 연동한 규칙들의 모티프 요약 한 줄(가운뎃점과 줄표를 쓰지 않는다).
   maxUtf16을 주면 라벨 단위로만 채운다: 「선호 …」 다음 「피함 …」 차례로, 라벨 하나를 온전히 넣을 수 있을 때만 붙이고
   처음 넣지 못하는 라벨에서 멈춘다. 첫 라벨조차 못 넣으면 null(글자 단위로 자른 조각은 만들지 않는다) */
function pickSummaryOf(rules, maxUtf16 = Infinity) {
  const list = Array.isArray(rules) ? rules : [];
  const adopt = list.filter(r => r?.polarity === 'adopt').map(r => attrLabel(r.attrKey, r.attrValue)).filter(Boolean);
  const avoid = list.filter(r => r?.polarity === 'avoid').map(r => attrLabel(r.attrKey, r.attrValue)).filter(Boolean);
  const limit = Number.isFinite(maxUtf16) ? Math.max(0, Math.floor(maxUtf16)) : Infinity;
  const groups = [];
  let out = '';
  for (const [head, labels] of [['선호 ', adopt], ['피함 ', avoid]]) {
    for (const label of labels) {
      const group = groups.length && groups[groups.length - 1].head === head ? groups[groups.length - 1] : null;
      const next = group ? out + ', ' + label : (out ? out + '. ' : '') + head + label;
      if (next.length > limit) return out || null;
      if (!group) groups.push({ head });
      out = next;
    }
  }
  return out || (limit === Infinity ? '' : null);
}

/* ── 저장 ── */
function emptyMatches() { return { v: 1, matches: [] }; }
/* lastMotifWipeSeq: 모티프 local_wipe_seq(이 기기의 실제 파기 확정 순번) 기준값. null이면 아직 모른다(다음 읽기에서 그대로 기준으로 삼는다).
   lastMotifWipeEpoch는 옛 기준표와 맞추려고 같은 값을 따라 적는 호환 칸이다 */
const seqOrNull = v => (Number.isSafeInteger(v) && v >= 0 ? v : null);
function emptyRubric(seq = null) { const s = seqOrNull(seq); return { v: 1, rules: [], dismissedKeys: [], pendingMotifOps: [], lastMotifWipeEpoch: s ?? 0, lastMotifWipeSeq: s, motifMeta: {} }; }
function validMatchRecord(m) {
  const side = s => only(s, ['candidateHash', 'attrs']) && /^[a-f0-9]{64}$/.test(s.candidateHash) && (() => { try { sanitizeAttrs(s.attrs); return true; } catch { return false; } })();
  return only(m, ['id', 'ts', 'domain', 'left', 'right', 'outcome', 'reasonChip']) && typeof m.id === 'string' && Number.isSafeInteger(m.ts)
    && PICK_DOMAINS.includes(m.domain) && side(m.left) && side(m.right) && OUTCOMES.includes(m.outcome) && (m.reasonChip === null || REASON_CHIPS.includes(m.reasonChip));
}
/* GA5: 원소 단위까지 본다. rules: [null] 같은 손상 파일은 BROKEN으로 돌려 표 저장 전에 멈추게 한다 */
const optBool = v => v === undefined || typeof v === 'boolean';
function validRule(x) {
  return plain(x) && typeof x.key === 'string' && RULE_KEY.test(x.key) && PICK_DOMAINS.includes(x.domain) && validAttr(x.attrKey, x.attrValue)
    && (x.polarity === 'adopt' || x.polarity === 'avoid') && x.key === ruleKey(x.domain, x.attrKey, x.attrValue, x.polarity)
    && optBool(x.pinned) && optBool(x.motifLinked) && optBool(x.motifSynced) && (x.addedAt === undefined || Number.isFinite(x.addedAt));
}
function validMotifOp(o) {
  return plain(o) && typeof o.opId === 'string' && o.opId.length > 0 && o.opId.length <= 64 && PICK_DOMAINS.includes(o.domain);
}
const optHash = v => v === undefined || v === null || (typeof v === 'string' && /^[a-f0-9]{64}$/.test(v));
function validMotifMeta(m) {
  return m === undefined || (plain(m) && Object.entries(m).every(([d, v]) => PICK_DOMAINS.includes(d) && plain(v) && optHash(v.lastWrittenPickBlockHash) && optHash(v.pendingBlockHash)
    && optBool(v.leadingSpace) && optBool(v.pendingLeadingSpace) && optHash(v.leadingSpacePrefixHash) && optHash(v.pendingPrefixHash)));
}
function validRubric(r) {
  return plain(r) && r.v === 1 && Array.isArray(r.rules) && r.rules.every(validRule)
    && Array.isArray(r.dismissedKeys) && r.dismissedKeys.every(k => typeof k === 'string' && RULE_KEY.test(k))
    && Array.isArray(r.pendingMotifOps) && r.pendingMotifOps.every(validMotifOp)
    && Number.isSafeInteger(r.lastMotifWipeEpoch) && r.lastMotifWipeEpoch >= 0
    && (r.lastMotifWipeSeq === undefined || r.lastMotifWipeSeq === null || seqOrNull(r.lastMotifWipeSeq) !== null) && validMotifMeta(r.motifMeta);
}

function createStore({ userData, io = fs, current }) {
  async function readJson(file, fallback, valid) {
    let text;
    try {
      const st = await io.promises.stat(file);
      if (st.size > MAX_JSON_BYTES) throw fail('BROKEN');
      text = await io.promises.readFile(file, 'utf8');
    } catch (e) {
      if (e?.code === 'ENOENT') return { value: fallback(), exists: false };
      if (e?.code === 'BROKEN') throw e;
      throw fail('STORAGE');
    }
    let value;
    try { value = JSON.parse(text); } catch { throw fail('BROKEN'); }
    if (!valid(value)) throw fail('BROKEN');
    return { value, exists: true };
  }
  /* 원자 쓰기. renameSync 직전에 계정을 다시 확인하고, 바뀌었으면 임시 파일만 지운다 */
  async function writeJson(dir, name, data) {
    await io.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    const target = path.join(dir, name);
    const temp = path.join(dir, `.${name}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    const handle = await io.promises.open(temp, 'wx', 0o600);
    let renamed = false;
    try {
      try {
        await handle.writeFile(JSON.stringify(data), 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (!current()) throw fail('AUTH_CHANGED');
      io.renameSync(temp, target);
      renamed = true;
    } finally {
      if (!renamed) { try { await io.promises.unlink(temp); } catch { /* 임시 파일만 지운다 */ } }
    }
  }
  return {
    readMatches: dir => readJson(path.join(dir, 'matches.json'), emptyMatches, v => plain(v) && v.v === 1 && Array.isArray(v.matches) && v.matches.every(validMatchRecord)),
    readRubric: dir => readJson(path.join(dir, 'rubric.json'), () => null, validRubric),
    writeMatches: (dir, data) => writeJson(dir, 'matches.json', data),
    writeRubric: (dir, data) => writeJson(dir, 'rubric.json', data),
  };
}

/* ── 회원 ── */
function loginOf(getAuthState) {
  let s;
  try { s = getAuthState(); } catch { return null; }
  const id = s?.signedIn === true ? s.account?.synk_user_id : null;
  if (typeof id !== 'string' || !MEMBER.test(id)) return null;
  if (!Number.isSafeInteger(s.sessionGeneration) || s.sessionGeneration < 0) return null;
  return { id, generation: s.sessionGeneration };
}

/* ── 입력 거르기(본체 쪽. preload가 한 번 더 거른다) ── */
const SCOPE_KEYS = ['compartmentId', 'scopeKind', 'projectId'];
const scopeOf = input => normalizeScope({ compartmentId: input?.compartmentId, scopeKind: input?.scopeKind, ...(input?.projectId !== undefined ? { projectId: input.projectId } : {}) });
const str = (v, max) => typeof v === 'string' && v.length <= max;
function readCandidates(list) {
  if (!Array.isArray(list)) throw fail('VALUE');
  if (list.length < MIN_CANDIDATES) throw fail('TOO_FEW');
  if (list.length > MAX_CANDIDATES) throw fail('TOO_MANY');
  let total = 0;
  const seen = new Set();
  const out = list.map(c => {
    if (!only(c, ['id', 'title', 'revealLabel', 'kind', 'content', 'attrs'])) throw fail('VALUE');
    if (typeof c.id !== 'string' || !CANDIDATE_ID.test(c.id) || seen.has(c.id)) throw fail('VALUE');
    seen.add(c.id);
    if (!CANDIDATE_KINDS.includes(c.kind) || !str(c.content, MAX_CONTENT_CHARS) || !c.content.trim()) throw fail('VALUE');
    if (!str(c.title ?? '', MAX_LABEL_CHARS) || !str(c.revealLabel ?? '', MAX_LABEL_CHARS)) throw fail('VALUE');
    total += c.content.length;
    for (const text of [c.title, c.revealLabel, c.content]) if (hasSecret(text)) throw fail('SECRET_DETECTED');
    if (hasPersistSecret(c.title) || hasPersistSecret(c.revealLabel)) throw fail('SECRET_DETECTED');
    return { id: c.id, title: c.title ?? '', revealLabel: c.revealLabel ?? '', kind: c.kind, content: c.content, attrs: sanitizeAttrs(c.attrs) };
  });
  if (total > MAX_TOTAL_CHARS) throw fail('VALUE');
  return out;
}
/* 출처 가림: 회사 · 모델 이름을 이번 비교 안에서 번호 붙은 표시로 바꾼다(idea-thinking-blind.cjs 재사용) */
function maskSources(candidates) {
  const redact = createRedactor([]);
  const tags = new Map(), counts = { company: 0, model: 0 };
  const tag = (kind, key) => {
    if (!tags.has(key)) { counts[kind] = (counts[kind] || 0) + 1; tags.set(key, `[${kind === 'company' ? '회사' : '모델'}${counts[kind]}]`); }
    return tags.get(key);
  };
  // 색 카드(palette)의 제목 · 슬로건 글에도 이름이 들 수 있어 모든 종류를 가린다. 표시는 JSON 문자열 안에서도 안전한 글자뿐이다
  return candidates.map(c => ({ ...c, blind: redact(c.content, tag) }));
}

/* ── 본체 호스트 ── */
function createSolioPickHost({ userData, getAuthState, motif = null, io = fs, randomInt = crypto.randomInt, now = () => Date.now(), bridgeFactory = null } = {}) {
  if (typeof userData !== 'string' || !userData) throw fail('VALUE');
  const sessions = new Map();
  const chains = new Map();
  const cuts = new Map(); // `${회원}/${칸}` -> 앱의 삭제 차례가 비운 횟수
  let bridge = null;
  const bridgeOf = () => {
    if (!motif) return null;
    if (!bridge) bridge = (bridgeFactory || require('./solio-pick-motif-bridge.cjs').createPickMotifBridge)({ motif, randomId: () => crypto.randomBytes(8).toString('hex'), now });
    return bridge;
  };
  /* 한 스코프 폴더의 읽고 쓰기는 한 줄로 */
  function line(key, work) {
    const prev = chains.get(key) || Promise.resolve();
    const next = prev.then(work, work);
    const tail = next.catch(() => {});
    chains.set(key, tail);
    tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
    return next;
  }
  async function run(input, keys, work) {
    const who = loginOf(getAuthState);
    if (!who) return { ok: false, code: 'SIGN_IN_REQUIRED' };
    const current = () => { const now1 = loginOf(getAuthState); return !!now1 && now1.id === who.id && now1.generation === who.generation; };
    try {
      if (!only(input, [...SCOPE_KEYS, ...keys])) throw fail('VALUE');
      const scope = scopeOf(input);
      const dir = scopeDir(userData, who.id, scope);
      // 삭제 차례가 이 칸을 비웠으면 그 전에 시작한 호출은 비교를 다시 올리거나 저장하지 못한다
      const cutKey = who.id + '/' + scope.compartmentId, cut = cuts.get(cutKey) ?? 0, whole = () => (cuts.get(cutKey) ?? 0) === cut;
      const store = createStore({ userData, io, current: () => current() && whole() });
      // 호출을 시작한 회원 · 세대가 그대로인지 본다. 모티프 브리지에도 같은 확인을 건넨다
      const assertAuth = () => { if (!current()) throw fail('AUTH_CHANGED'); if (!whole()) throw fail('DATA_DELETING'); return true; };
      return await line(dir, async () => {
        assertAuth();
        const res = await work({ who, scope, dir, store, current, assertAuth });
        assertAuth();
        return res;
      });
    } catch (e) {
      const code = typeof e?.code === 'string' && /^[A-Z_]{2,40}$/.test(e.code) ? e.code : 'NOT_AVAILABLE';
      return { ok: false, code };
    }
  }
  /* rubric.json을 읽고, 없으면 만든다. 읽은 직후 계정 세대를 다시 본 뒤에만 모티프를 부른다.
     처음 만들 때 lastMotifWipeSeq는 모티프의 지금 local_wipe_seq(못 읽으면 null, 다음 읽기에서 기준으로 삼는다)다 */
  async function rubricOf(ctx, { create = true } = {}) {
    const read = await ctx.store.readRubric(ctx.dir);
    ctx.assertAuth();
    if (read.exists) return { ...emptyRubric(), ...read.value, motifMeta: plain(read.value.motifMeta) ? read.value.motifMeta : {} };
    if (!create) return emptyRubric();
    const seq = motifOn(ctx) ? await bridgeOf().observedEpoch(ctx.scope, { assertAuth: ctx.assertAuth }) : null;
    const fresh = emptyRubric(seq);
    await ctx.store.writeRubric(ctx.dir, fresh);
    return fresh;
  }
  const saver = ctx => async next => { await ctx.store.writeRubric(ctx.dir, next); return next; };
  const motifOn = ctx => ctx.scope.scopeKind === 'self' && !!bridgeOf();
  /* 규칙 변경과 그 도메인들의 모티프 재조정 대기 항목을 한 번의 원자 쓰기로 함께 남기기 위해 큐를 얹는다 */
  const withQueue = (ctx, rubric, domains) => (domains.length && motifOn(ctx) ? bridgeOf().queue(rubric, domains) : rubric);
  async function sync(ctx, rubric) {
    if (!motifOn(ctx)) return rubric;
    return (await bridgeOf().sync({ scope: ctx.scope, rubric, save: saver(ctx), assertAuth: ctx.assertAuth })).rubric;
  }
  async function reconcile(ctx, rubric, domain) {
    if (ctx.scope.scopeKind !== 'self') return { rubric, code: 'PROJECT_SCOPE_ISOLATED' };
    if (!bridgeOf()) return { rubric, code: 'MOTIF_UNAVAILABLE' };
    return bridgeOf().reconcile({ scope: ctx.scope, rubric, domain, save: saver(ctx), assertAuth: ctx.assertAuth });
  }
  async function reconcileAll(ctx, rubric, domains) {
    let cur = { rubric, code: null };
    for (const d of [...new Set(domains)]) cur = await reconcile(ctx, cur.rubric, d);
    return cur;
  }
  function view(scope, matches, rubric) {
    const suggestions = {}, counts = {};
    for (const d of PICK_DOMAINS) {
      counts[d] = matches.filter(m => m.domain === d).length;
      const s = synthesizeRubric(matches, d, { dismissedKeys: rubric.dismissedKeys, limit: Infinity });
      const have = new Set(rubric.rules.map(r => r.key));
      suggestions[d] = { adopt: s.adopt.filter(x => !have.has(x.key)).slice(0, MAX_RULES_PER_SIDE), avoid: s.avoid.filter(x => !have.has(x.key)).slice(0, MAX_RULES_PER_SIDE), lengthBias: s.lengthBias };
    }
    return {
      ok: true,
      scope: { compartmentId: scope.compartmentId, scopeKind: scope.scopeKind, ...(scope.projectId ? { projectId: scope.projectId } : {}) },
      motifAvailable: scope.scopeKind === 'self' && !!motif,
      matchCount: matches.length, counts,
      rules: rubric.rules.map(r => ({ ...r, label: attrLabel(r.attrKey, r.attrValue) })),
      suggestions,
      pendingMotif: rubric.pendingMotifOps.length,
    };
  }
  /* 롤링 창이 바뀌어 더는 기준을 넘지 못하는 고정 안 한 규칙은 뺀다(pinned는 남긴다). 뺀 규칙이 모티프와 이어졌으면 그 도메인을 다시 맞춘다 */
  function pruneRules(rubric, matches) {
    const keep = [], dropped = new Set();
    const qualified = new Set();
    for (const d of PICK_DOMAINS) { const s = synthesizeRubric(matches, d, { limit: Infinity }); for (const x of [...s.adopt, ...s.avoid]) qualified.add(x.key); }
    for (const r of rubric.rules) {
      if (r.pinned || qualified.has(r.key)) keep.push(r);
      else if (r.motifLinked) dropped.add(r.domain);
    }
    return { rubric: { ...rubric, rules: keep }, domains: [...dropped], changed: keep.length !== rubric.rules.length };
  }

  const api = {
    async snapshot(input = {}) {
      return run(input, [], async ctx => {
        const matches = (await ctx.store.readMatches(ctx.dir)).value.matches;
        let rubric = ctx.scope.scopeKind === 'self' ? await rubricOf(ctx) : await rubricOf(ctx, { create: false });
        // GA4: 조회 때도 고정 안 한 규칙의 자격을 롤링 창으로 다시 본다. 앞선 표 저장 뒤의 정리 쓰기가 한 번 실패했어도
        // 여기서 뺀 규칙과 모티프 재조정 대기 항목을 한 번에 원자 저장하고, 아래 sync가 큐를 처리해 스스로 복구한다
        const pruned = pruneRules(rubric, matches);
        if (pruned.changed) {
          try {
            rubric = await saver(ctx)(withQueue(ctx, pruned.rubric, pruned.domains));
          } catch (e) {
            if (e?.code === 'AUTH_CHANGED') throw e;
          }
        }
        rubric = await sync(ctx, rubric);
        return view(ctx.scope, matches, rubric);
      });
    },
    async startSession(input = {}) {
      return run(input, ['domain', 'candidates'], async ctx => {
        if (!PICK_DOMAINS.includes(input.domain)) throw fail('VALUE');
        const list = maskSources(readCandidates(input.candidates));
        const tour = createTournament(list.map(c => c.id), { randomInt });
        const sessionId = crypto.randomBytes(12).toString('hex');
        // 같은 회원 · 같은 스코프의 앞 비교는 닫는다
        for (const [id, s] of sessions) if (s.owner === ctx.who.id && s.scopeKey === ctx.scope.key) sessions.delete(id);
        sessions.set(sessionId, { owner: ctx.who.id, generation: ctx.who.generation, scopeKey: ctx.scope.key, domain: input.domain, tour,
          candidates: new Map(list.map(c => [c.id, { hash: sha256(c.kind + '\u0000' + c.content), attrs: c.attrs, title: c.title, revealLabel: c.revealLabel }])) });
        return { ok: true, sessionId, domain: input.domain, status: tour.status, candidates: list.map(c => ({ id: c.id, kind: c.kind, blind: c.blind })), match: tour.current, progress: tournamentProgress(tour) };
      });
    },
    async recordVote(input = {}) {
      return run(input, ['sessionId', 'matchId', 'outcome', 'reasonChip'], async ctx => {
        if (typeof input.sessionId !== 'string' || !SESSION_ID.test(input.sessionId) || typeof input.matchId !== 'string' || !MATCH_ID.test(input.matchId)) throw fail('VALUE');
        if (!OUTCOMES.includes(input.outcome)) throw fail('VALUE');
        const chip = input.reasonChip === undefined || input.reasonChip === null ? null : input.reasonChip;
        if (chip !== null && !REASON_CHIPS.includes(chip)) throw fail('VALUE');
        const s = sessions.get(input.sessionId);
        if (!s || s.owner !== ctx.who.id || s.scopeKey !== ctx.scope.key) throw fail('SESSION_NOT_FOUND');
        if (s.generation !== ctx.who.generation) { sessions.delete(input.sessionId); throw fail('AUTH_CHANGED'); }
        const t = s.tour;
        if (!t.current || t.current.matchId !== input.matchId) throw fail('STALE_MATCH');
        // rubric.json을 먼저 읽어 검증한다. 깨졌으면(BROKEN) 표를 저장하지 않고 대진과 세션도 그대로 둬 복구 뒤 다시 낼 수 있게 한다
        const rubricRead = await ctx.store.readRubric(ctx.dir);
        ctx.assertAuth();
        const L = s.candidates.get(t.current.leftId), R = s.candidates.get(t.current.rightId);
        const common = input.outcome === 'both_bad' && Object.entries(L.attrs).some(([k, v]) => R.attrs[k] === v);
        const record = { id: crypto.randomBytes(8).toString('hex'), ts: now(), domain: s.domain, left: { candidateHash: L.hash, attrs: { ...L.attrs } }, right: { candidateHash: R.hash, attrs: { ...R.attrs } }, outcome: input.outcome, reasonChip: chip };
        // 기록을 먼저 원자 저장하고, 저장된 뒤에만 대진을 넘긴다
        const prev = (await ctx.store.readMatches(ctx.dir)).value.matches;
        const matches = [...prev, record].slice(-MAX_MATCHES);
        await ctx.store.writeMatches(ctx.dir, { v: 1, matches });
        applyVote(t, { matchId: input.matchId, outcome: input.outcome, common }, { randomInt });
        // 표가 저장될 때마다(대결 도중 포함) 고정 안 한 규칙의 자격을 새 롤링 창으로 다시 본다.
        // 뺀 규칙 + 모티프 재조정 대기 항목은 한 번에 원자 저장한다. 표는 이미 저장됐으니 일시 저장 실패는 다음 표에서 다시 맞춘다
        if (rubricRead.exists) {
          const pruned = pruneRules({ ...emptyRubric(), ...rubricRead.value, motifMeta: plain(rubricRead.value.motifMeta) ? rubricRead.value.motifMeta : {} }, matches);
          if (pruned.changed) {
            try {
              const rubric = await saver(ctx)(withQueue(ctx, pruned.rubric, pruned.domains));
              if (motifOn(ctx) && pruned.domains.length) await reconcileAll(ctx, rubric, pruned.domains);
            } catch (e) {
              if (e?.code === 'AUTH_CHANGED') throw e;
            }
          }
        }
        const out = { ok: true, sessionId: input.sessionId, status: t.status, match: t.current, progress: tournamentProgress(t) };
        if (t.status === 'running') return out;
        sessions.delete(input.sessionId);
        const scores = btlScores(t.ids, t.played.map(m => ({ a: m.leftId, b: m.rightId, outcome: m.outcome === 'left' ? 'a' : m.outcome === 'right' ? 'b' : 'both_bad' })));
        const rubricInfo = synthesizeRubric(matches, s.domain, { dismissedKeys: rubricRead.exists ? rubricRead.value.dismissedKeys : [] });
        return { ...out, winnerId: t.winnerId, unplayedCandidateId: t.unplayedCandidateId || null, tiebreak: t.tiebreak, commonBothBad: t.commonBothBad,
          reveal: t.ids.map(id => { const c = s.candidates.get(id); return { id, title: c.title, revealLabel: c.revealLabel, wins: t.wins[id], btlScore: Math.round(scores[id].score * 10) / 10 }; }),
          suggestions: { adopt: rubricInfo.adopt, avoid: rubricInfo.avoid, lengthBias: rubricInfo.lengthBias } };
      });
    },
    async applyRubricRule(input = {}) {
      return run(input, ['domain', 'attrKey', 'attrValue', 'polarity', 'motif'], async ctx => {
        const { domain, attrKey, attrValue, polarity } = input;
        if (!PICK_DOMAINS.includes(domain) || !validAttr(attrKey, attrValue) || !['adopt', 'avoid'].includes(polarity)) throw fail('VALUE');
        if (input.motif !== undefined && typeof input.motif !== 'boolean') throw fail('VALUE');
        if (input.motif === true && ctx.scope.scopeKind !== 'self') throw fail('PROJECT_SCOPE_ISOLATED');
        const matches = (await ctx.store.readMatches(ctx.dir)).value.matches;
        let rubric = await sync(ctx, await rubricOf(ctx));
        const key = ruleKey(domain, attrKey, attrValue, polarity);
        let rules = rubric.rules;
        const reconcileDomains = new Set();
        if (!rules.some(r => r.key === key)) {
          const s = synthesizeRubric(matches, domain, { dismissedKeys: rubric.dismissedKeys, limit: Infinity });
          const hit = [...s.adopt, ...s.avoid].find(x => x.key === key);
          if (!hit) throw fail('NOT_QUALIFIED');
          // 상호 배타: 같은 속성의 반대 극성 규칙은 남기지 않는다
          const removed = rules.filter(r => r.domain === domain && r.attrKey === attrKey && r.attrValue === attrValue);
          rules = rules.filter(r => !removed.includes(r));
          const side = rules.filter(r => r.domain === domain && r.polarity === polarity);
          if (side.length >= MAX_RULES_PER_SIDE) {
            const evict = side.filter(r => !r.pinned).sort((a, b) => a.addedAt - b.addedAt)[0];
            if (!evict) throw fail('RUBRIC_FULL');
            removed.push(evict);
            rules = rules.filter(r => r !== evict);
          }
          // 빠지는 규칙이 모티프와 이어져 있었으면 새 규칙의 연동 여부와 무관하게 그 도메인을 다시 맞춘다
          for (const r of removed) if (r.motifLinked === true) reconcileDomains.add(r.domain);
          rules = [...rules, { key, domain, attrKey, attrValue, polarity, pinned: false, motifLinked: false, motifSynced: false, addedAt: now() }];
        }
        let pendingUninit = false;
        if (input.motif === true) {
          if (motifOn(ctx) && (rubric.lastMotifWipeSeq === null || rubric.lastMotifWipeSeq === undefined)) {
            // 모티프 조회 일시 실패로 파기 기준 순번(lastMotifWipeSeq)을 확정하지 못한 상태에서는
            // 새 연동 표시와 대기 작업을 큐에 넣지 않는다(복구 뒤 기존 순번을 파기로 오인해 새 연동을 지우는 r5 GA1 방지)
            pendingUninit = true;
          } else {
            rules = rules.map(r => (r.key === key ? { ...r, motifLinked: true } : r));
            reconcileDomains.add(domain);
          }
        }
        let motifCode = null;
        if (rules !== rubric.rules) rubric = await saver(ctx)(withQueue(ctx, { ...rubric, rules }, [...reconcileDomains]));
        if (reconcileDomains.size) {
          const res = await reconcileAll(ctx, rubric, [...reconcileDomains]);
          rubric = res.rubric; motifCode = res.code;
        }
        // 새 연동을 건너뛴 호출은 기존 블록 정리 결과(OK · PENDING)와 무관하게 MOTIF_UNAVAILABLE로 알린다(r6 GA1)
        if (pendingUninit) motifCode = 'MOTIF_UNAVAILABLE';
        return { ...view(ctx.scope, matches, rubric), motifResult: motifCode };
      });
    },
    async unlinkMotifRule(input = {}) {
      return run(input, ['key'], async ctx => {
        if (typeof input.key !== 'string' || !RULE_KEY.test(input.key)) throw fail('VALUE');
        if (ctx.scope.scopeKind !== 'self') throw fail('PROJECT_SCOPE_ISOLATED');
        const matches = (await ctx.store.readMatches(ctx.dir)).value.matches;
        let rubric = await sync(ctx, await rubricOf(ctx));
        const rule = rubric.rules.find(r => r.key === input.key);
        if (!rule) throw fail('VALUE');
        // 로컬 규칙과 pinned는 그대로 두고 연동만 푼다. 연동 해제와 재조정 대기 항목은 한 번에 원자 저장한다
        const unlinked = { ...rubric, rules: rubric.rules.map(r => (r.key === input.key ? { ...r, motifLinked: false, motifSynced: false } : r)) };
        rubric = await saver(ctx)(withQueue(ctx, unlinked, [rule.domain]));
        const res = await reconcile(ctx, rubric, rule.domain);
        return { ...view(ctx.scope, matches, res.rubric), motifResult: res.code };
      });
    },
    async toggleRubricPin(input = {}) {
      return run(input, ['key', 'pinned'], async ctx => {
        if (typeof input.key !== 'string' || !RULE_KEY.test(input.key) || typeof input.pinned !== 'boolean') throw fail('VALUE');
        const matches = (await ctx.store.readMatches(ctx.dir)).value.matches;
        // 고정을 바꾸기 전에 모티프 wipe_epoch와 남은 대기 작업을 먼저 반영한 최신 기준표를 쓴다
        let rubric = await sync(ctx, await rubricOf(ctx));
        if (!rubric.rules.some(r => r.key === input.key)) throw fail('VALUE');
        rubric = await saver(ctx)({ ...rubric, rules: rubric.rules.map(r => (r.key === input.key ? { ...r, pinned: input.pinned } : r)) });
        return view(ctx.scope, matches, rubric);
      });
    },
    async deleteRubricRule(input = {}) {
      return run(input, ['key'], async ctx => {
        if (typeof input.key !== 'string' || !RULE_KEY.test(input.key)) throw fail('VALUE');
        const matches = (await ctx.store.readMatches(ctx.dir)).value.matches;
        let rubric = await sync(ctx, await rubricOf(ctx));
        const rule = rubric.rules.find(r => r.key === input.key);
        if (!rule) throw fail('VALUE');
        const dismissedKeys = [...new Set([...rubric.dismissedKeys, rule.key])].slice(-400);
        // 규칙 제거 + dismissedKeys + (연동 규칙이면) 재조정 대기 항목을 한 번의 원자 쓰기로 남긴 뒤 모티프를 맞춘다
        const domains = ctx.scope.scopeKind === 'self' && rule.motifLinked ? [rule.domain] : [];
        rubric = await saver(ctx)(withQueue(ctx, { ...rubric, rules: rubric.rules.filter(r => r.key !== input.key), dismissedKeys }, domains));
        let motifCode = null;
        if (domains.length) {
          const res = await reconcile(ctx, rubric, rule.domain);
          rubric = res.rubric; motifCode = res.code;
        }
        return { ...view(ctx.scope, matches, rubric), motifResult: motifCode };
      });
    },
    async clearHistory(input = {}) {
      return run(input, [], async ctx => {
        // rubric.json을 먼저 읽어 검증하고 응답을 준비한다. 깨졌으면(BROKEN) 기록과 진행 중인 비교를 건드리지 않는다
        const rubric = await rubricOf(ctx, { create: false });
        const res = view(ctx.scope, [], rubric);
        await ctx.store.writeMatches(ctx.dir, emptyMatches());
        for (const [id, s] of sessions) if (s.owner === ctx.who.id && s.scopeKey === ctx.scope.key) sessions.delete(id);
        return res;
      });
    },
    /* 계정이 바뀌면 메모리의 비교를 모두 버린다 */
    accountChanged() { sessions.clear(); },
    /* 앱의 삭제 차례(data-wipe.cjs)가 부른다. 그 회원과 칸의 비교만 버리고 다른 칸의 비교는 이어진다 */
    wipeVolatile(scope = {}) {
      if (typeof scope.member !== 'string' || !scope.member || (scope.product != null && scope.product !== 'pick')) return;
      for (const comp of scope.compartment ? [scope.compartment] : PICK_COMPARTMENTS) {
        const key = scope.member + '/' + comp;
        cuts.set(key, (cuts.get(key) ?? 0) + 1);
        for (const [id, s] of sessions) if (s.owner === scope.member && s.scopeKey.startsWith(comp + '/')) sessions.delete(id);
      }
    },
  };
  return api;
}

const PICK_IPC_ACTIONS = Object.freeze(['snapshot', 'startSession', 'recordVote', 'applyRubricRule', 'unlinkMotifRule', 'toggleRubricPin', 'deleteRubricRule', 'clearHistory']);

module.exports = {
  PICK_DOMAINS, PICK_COMPARTMENTS, PICK_ATTR_WHITELIST, PICK_ATTR_KEYS, REASON_CHIPS, OUTCOMES, RESERVED_PROJECT_IDS, MOTIF_SLOTS, ATTR_LABELS,
  SECRET_PATTERNS, PERSIST_SECRET_PATTERN, MAX_MATCHES, MAX_RULES_PER_SIDE, PICK_IPC_ACTIONS,
  hasSecret, hasPersistSecret, normalizeScope, scopeDir, sanitizeAttrs, attrLabel, btlScores,
  createTournament, applyVote, tournamentProgress, synthesizeRubric, pickSummaryOf, ruleKey, sha256,
  emptyRubric, createStore, maskSources, readCandidates, createSolioPickHost, loginOf,
};
