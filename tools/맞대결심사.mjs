#!/usr/bin/env node
// 맞대결심사 — 천장 돌파용 쌍대 비교(Pairwise Forced Choice) 블라인드 토너먼트.
//   node tools/맞대결심사.mjs 준비 --후보 <후보.json> --밖 <폴더> [--시드 <문자열>] [--덮어쓰기] [--json]
//      (이미 정답열쇠나 투표가 있는 폴더는 --덮어쓰기가 있어야 다시 준비하고, 지난 표는 투표_이전_<대진>.jsonl로 옮겨 새 대진에 섞지 않는다)
//   node tools/맞대결심사.mjs 투표 --밖 <폴더> --매치 <m01> --심사자 <이름> --승자 A|B --축 scrollStop=A,opticalRealism=B,impactRecall=A
//        --약점 "<가장 약한 장면>" --보존 "<지우면 안 되는 강점>" --다음 "<다음 수정 1가지>" [--json]
//      (또는 --파일 <투표.json> — { matchId, judge, winnerSymbol, axisWinners, weakestMoment, preserveStrength, singleNextUpgrade })
//   node tools/맞대결심사.mjs 집계 --밖 <폴더> [--json]
// 원칙(페이블 5.2 · 아스트라 · 카본 합의):
//   1. 숫자 등급표는 쓰지 않는다 — 후보끼리, 그리고 업계 최상급 레퍼런스와 둘 중 하나를 고르는 강제 선택으로만 겨룬다.
//   2. 블라인드 — 매치마다 후보를 시드로 섞어 「안 A」 · 「안 B」로만 보이고, 정답열쇠.json은 심사자용/ 밖에 따로 둔다.
//      심사자에게는 <밖>/심사자용/ 폴더만 준다(프롬프트 · 익명 매체 사본 · 대진표).
//   3. 세 축 고정 — scrollStop(첫 2초 시선 장악) · opticalRealism(광학 · 실사 질감) · impactRecall(소리 · 컷 타격감과 여운).
//   4. 보호 3줄 — 매치마다 weakestMoment · preserveStrength · singleNextUpgrade를 반드시 남긴다(수정이 강점을 지우지 않게).
//   5. 집계 — Elo · 승률 · 최상급 레퍼런스 대비 승패 · 보호 3줄 요약 · 유호님 투표와 AI 심사자의 일치율.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'synk-pairwise-tournament/v1';
export const AXES = Object.freeze({
  scrollStop: '첫 2초 시선 장악력 — 피드를 넘기다 어느 쪽에서 손가락을 멈추겠는가',
  opticalRealism: '광학 완성도와 실사 · 필름 질감 — 어느 쪽이 AI 플라스틱 티가 덜 나고 비싸 보이는가',
  impactRecall: '사운드 · 컷 타격감과 브랜드 여운 — 어느 쪽이 끝난 뒤 기억에 남는가',
});
export const GUARD_FIELDS = Object.freeze(['weakestMoment', 'preserveStrength', 'singleNextUpgrade']);
export const OWNER_JUDGES = Object.freeze(['유호님', '유호']);
/** 유호님 표의 정규화 키. 「유호님」 · 「유호」 어느 쪽으로 내도 같은 심사자로 센다. */
export const OWNER_KEY = '유호';
export const KEY_FILE = '정답열쇠.json';
export const JUDGE_DIR = '심사자용';
export const VOTES_FILE = '투표.jsonl';
const ELO_START = 1500, ELO_K = 32;
const SCORE_KEYS = /^(score|scores|rating|rate|points?|점수|점|평점|등급)$/i;

/** 심사자 이름 정규화: 앞뒤 공백 · 겹친 공백을 정리하고, 유호님 별칭(유호님 · 유호)은 「유호」 하나로 모은다. */
export function normalizeJudge(judge) {
  const s = String(judge ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  return OWNER_JUDGES.includes(s) || OWNER_JUDGES.includes(s.replace(/\s+/g, '')) ? OWNER_KEY : s;
}
const isOwner = (judge) => normalizeJudge(judge) === OWNER_KEY;

/** 대진 지문: 시드 · 후보 · 매치 배치 · 만든 시각을 묶은 sha256 앞 16자. 투표마다 남겨 다른 대진의 표가 섞이지 않게 한다. */
export function bracketIdOf({ seed, candidates, matches, createdAt }) {
  return crypto.createHash('sha256').update(JSON.stringify({ seed, candidates: candidates.map((c) => c.id), matches, createdAt })).digest('hex').slice(0, 16);
}

const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
};
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** 시드 문자열 → 결정론적 난수(mulberry32). */
export function seededRandom(seed) {
  let a = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(xs, rnd) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** '안 A' · 'A' · 'a' · '안A' → 'A'. 아니면 null. */
export function normalizeSymbol(s) {
  const m = String(s ?? '').trim().match(/^(?:안\s*)?([AB])$/i);
  return m ? m[1].toUpperCase() : null;
}

function judgePrompt(match) {
  const axisLines = Object.entries(AXES).map(([k, v]) => `- ${k}: ${v}`);
  return [
    `# 블라인드 맞대결 ${match.matchId}`,
    '',
    '두 안을 끝까지 보고 들은 뒤, 둘 중 하나만 고르세요. 숫자 등급이나 척도는 쓰지 말고 「안 A」 또는 「안 B」로만 답합니다.',
    '어느 안이 누구의 것인지, 레퍼런스인지 아닌지는 알려 주지 않습니다. 추측하지 말고 보이는 것과 들리는 것으로만 고르세요.',
    '',
    `- 안 A: ${match.A.media}`,
    `- 안 B: ${match.B.media}`,
    '',
    '## 세 축(축마다 A 또는 B)',
    ...axisLines,
    '',
    '## 보호 3줄(빠지면 투표가 받아들여지지 않습니다)',
    '- weakestMoment: 이긴 안에서 가장 약한 장면 1곳(타임코드 또는 컷)',
    '- preserveStrength: 다음 수정에서 절대 지우면 안 되는 강점 장면 1곳',
    '- singleNextUpgrade: 다음 수정으로 체감 퀄리티를 가장 크게 올릴 1가지',
    '',
    '## 답 꼴(JSON)',
    '```json',
    JSON.stringify({ matchId: match.matchId, winnerSymbol: 'A', axisWinners: { scrollStop: 'A', opticalRealism: 'B', impactRecall: 'A' },
      weakestMoment: '0:04 둘째 컷', preserveStrength: '0:00 첫 프레임 역광', singleNextUpgrade: '0:06 타격음을 컷 경계에 맞추기' }, null, 2),
    '```',
    '',
  ].join('\n');
}

/**
 * 토너먼트 준비. candidates: [{ id, label, file, isReference? }] (2개 이상, 레퍼런스끼리는 붙이지 않는다).
 * 매치마다 시드로 A/B 자리를 섞고, 매체가 있으면 심사자용/매체/<매치>_안A.<확장자>로 익명 사본을 둔다.
 * 정답열쇠.json은 <outDir>/에, 심사자에게 줄 것은 <outDir>/심사자용/에만 쓴다.
 */
export function createTournament({ candidates, seed = null, outDir, copyMedia = true, overwrite = false } = {}) {
  if (!outDir) throw new Error('outDir가 필요합니다.');
  if (!Array.isArray(candidates) || candidates.length < 2) throw new Error('후보가 2개 이상 필요합니다.');
  const ids = new Set();
  for (const c of candidates) {
    if (!c || typeof c.id !== 'string' || !c.id.trim()) throw new Error('후보마다 id가 필요합니다.');
    if (ids.has(c.id)) throw new Error(`후보 id가 겹칩니다: ${c.id}`);
    ids.add(c.id);
  }
  if (candidates.every((c) => c.isReference)) throw new Error('레퍼런스가 아닌 후보가 하나 이상 필요합니다.');
  // 이미 준비했거나 표가 들어온 폴더에 새 대진을 덮으면 지난 대진의 표(m01 · m02 …)가 새 대진에 붙는다 — --덮어쓰기 없이는 막는다
  const keyPath = path.join(outDir, KEY_FILE), votesPath = path.join(outDir, VOTES_FILE);
  const hasVotes = fs.existsSync(votesPath) && fs.readFileSync(votesPath, 'utf8').trim() !== '';
  if ((hasVotes || fs.existsSync(keyPath)) && !overwrite) {
    throw new Error(`이미 ${hasVotes ? '투표 기록이' : '정답열쇠가'} 있는 폴더입니다: ${outDir} — 지난 대진의 표가 새 대진에 섞이지 않게, 새로 준비하려면 --덮어쓰기를 붙이세요(지난 표는 따로 보관합니다).`);
  }
  if (overwrite) {
    // 지난 표는 지우지 않고 「투표_이전_<대진 지문>.jsonl」로 옮겨 보관하고, 지난 심사자용 · 집계는 치운다
    if (fs.existsSync(votesPath)) {
      let old = 'unknown';
      try { old = readJson(keyPath).bracketId || 'legacy'; } catch { /* 열쇠가 없거나 깨짐 */ }
      const archive = path.join(outDir, `투표_이전_${old}_${Date.now()}.jsonl`);
      fs.renameSync(votesPath, archive);
    }
    fs.rmSync(path.join(outDir, JUDGE_DIR), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, '집계.json'), { force: true });
  }
  const usedSeed = seed === null || seed === undefined || seed === '' ? crypto.randomBytes(8).toString('hex') : String(seed);
  const rnd = seededRandom(usedSeed);
  const pairs = [];
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) {
      if (candidates[i].isReference && candidates[j].isReference) continue;
      pairs.push([candidates[i], candidates[j]]);
    }
  }
  const judgeDir = path.join(outDir, JUDGE_DIR);
  fs.mkdirSync(path.join(judgeDir, '프롬프트'), { recursive: true });
  const keyMatches = [];
  const publicMatches = [];
  shuffle(pairs, rnd).forEach(([x, y], n) => {
    const matchId = `m${String(n + 1).padStart(2, '0')}`;
    const [A, B] = rnd() < 0.5 ? [x, y] : [y, x];
    const side = (c, sym) => {
      const ext = c.file ? path.extname(c.file) : '';
      let media = `(매체 없음 — 진행자가 「안 ${sym}」으로 보여 줍니다)`;
      if (c.file && fs.existsSync(c.file) && copyMedia) {
        const rel = path.posix.join('매체', `${matchId}_안${sym}${ext}`);
        const dst = path.join(judgeDir, rel);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        try { fs.rmSync(dst, { force: true }); fs.linkSync(c.file, dst); } catch { fs.copyFileSync(c.file, dst); }
        media = rel;
      }
      return { symbol: sym, media };
    };
    const pub = { matchId, A: side(A, 'A'), B: side(B, 'B') };
    publicMatches.push(pub);
    keyMatches.push({ matchId, A: A.id, B: B.id });
    fs.writeFileSync(path.join(judgeDir, '프롬프트', `${matchId}.md`), judgePrompt(pub), 'utf8');
  });
  const createdAt = new Date().toISOString();
  const bracketId = bracketIdOf({ seed: usedSeed, candidates, matches: keyMatches, createdAt });
  const key = { schema: `${SCHEMA}#key`, bracketId, seed: usedSeed, createdAt,
    candidates: candidates.map((c) => ({ id: c.id, label: c.label ?? c.id, file: c.file ?? null, isReference: Boolean(c.isReference) })), matches: keyMatches };
  writeJson(path.join(outDir, KEY_FILE), key);
  const bracket = { schema: SCHEMA, bracketId, forcedChoice: true, axes: AXES, guardFields: GUARD_FIELDS, matches: publicMatches };
  writeJson(path.join(judgeDir, '대진.json'), bracket);
  return { outDir, judgeDir, keyFile: path.join(outDir, KEY_FILE), bracketId, seed: usedSeed, matches: publicMatches };
}

function loadKey(outDir) {
  const file = path.join(outDir, KEY_FILE);
  if (!fs.existsSync(file)) throw new Error(`정답열쇠가 없습니다(먼저 「준비」): ${file}`);
  return readJson(file);
}
function readVotes(outDir) {
  const file = path.join(outDir, VOTES_FILE);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
}

/** 보호 칸: 문자열이면 이긴 안에 대한 기록, { symbol|안, at|시점, note|내용 }이면 그 안에 대한 기록. */
function normalizeGuard(field, v, winnerSymbol) {
  if (typeof v === 'string') {
    if (!v.trim()) throw new Error(`${field}가 비어 있습니다(보호 3줄은 모두 필요합니다).`);
    return { symbol: winnerSymbol, text: v.trim() };
  }
  if (v && typeof v === 'object') {
    const sym = normalizeSymbol(v.symbol ?? v.안 ?? winnerSymbol);
    const text = [v.at ?? v.시점, v.note ?? v.내용 ?? v.text].filter((x) => typeof x === 'string' && x.trim()).join(' ').trim();
    if (!sym || !text) throw new Error(`${field}는 { symbol: A|B, at, note } 꼴이어야 하고 내용이 있어야 합니다.`);
    return { symbol: sym, text };
  }
  throw new Error(`${field}가 없습니다(보호 3줄은 모두 필요합니다).`);
}

/**
 * 투표 한 건을 받는다. 정답열쇠로 매치가 있는지만 확인하고, 기록에는 기호(A/B)만 남긴다(익명 해제는 집계 때만).
 * 숫자 등급(score · 점수 등)이 섞이면 거절한다. 같은 심사자가 같은 매치에 다시 내면 집계 때 마지막 표만 센다.
 */
export function recordVote({ outDir, matchId, judge, winnerSymbol, axisWinners, weakestMoment, preserveStrength, singleNextUpgrade, bracketId = null, ...rest } = {}) {
  if (!outDir) throw new Error('outDir가 필요합니다.');
  const scoreKey = Object.keys(rest).find((k) => SCORE_KEYS.test(k));
  if (scoreKey) throw new Error(`숫자 등급(${scoreKey})은 받지 않습니다 — 둘 중 하나를 고르는 강제 선택만 씁니다.`);
  for (const [k, v] of Object.entries(axisWinners || {})) if (typeof v === 'number') throw new Error(`축 ${k}에 숫자를 넣을 수 없습니다 — A 또는 B만.`);
  const key = loadKey(outDir);
  // 심사자가 받은 대진.json의 지문을 함께 내면 지금 대진과 같은지 본다(지난 대진을 보고 낸 표를 받지 않는다)
  if (bracketId && bracketId !== (key.bracketId ?? null)) throw new Error(`다른 대진의 표입니다(표 ${bracketId} · 지금 ${key.bracketId ?? '없음'}) — 지금 심사자용/대진.json으로 다시 심사하세요.`);
  const match = key.matches.find((m) => m.matchId === matchId);
  if (!match) throw new Error(`모르는 매치: ${matchId}`);
  if (typeof judge !== 'string' || !normalizeJudge(judge)) throw new Error('심사자 이름(judge)이 필요합니다.');
  const winner = normalizeSymbol(winnerSymbol);
  if (!winner) throw new Error(`승자는 「안 A」 또는 「안 B」만 됩니다: ${winnerSymbol}`);
  const axes = {};
  for (const axis of Object.keys(AXES)) {
    const s = normalizeSymbol(axisWinners?.[axis]);
    if (!s) throw new Error(`축 ${axis}의 승자(A|B)가 필요합니다.`);
    axes[axis] = s;
  }
  const extra = Object.keys(axisWinners || {}).filter((k) => !(k in AXES));
  if (extra.length) throw new Error(`고정 세 축 밖의 축은 받지 않습니다: ${extra.join(', ')}`);
  const guards = {
    weakestMoment: normalizeGuard('weakestMoment', weakestMoment, winner),
    preserveStrength: normalizeGuard('preserveStrength', preserveStrength, winner),
    singleNextUpgrade: normalizeGuard('singleNextUpgrade', singleNextUpgrade, winner),
  };
  const vote = { ...(key.bracketId ? { bracketId: key.bracketId } : {}), matchId, judge: normalizeJudge(judge), winnerSymbol: winner, axisWinners: axes, ...guards, at: new Date().toISOString() };
  fs.mkdirSync(outDir, { recursive: true });
  fs.appendFileSync(path.join(outDir, VOTES_FILE), `${JSON.stringify(vote)}\n`, 'utf8');
  // 사람(오너) 투표만 human_diff로 남긴다 — AI 심사자 투표는 L3_HUMAN 학습원이 아니다
  if (isOwner(vote.judge)) tasteCapture(key, match, vote);
  return vote;
}

/** 고유 엔진 학습 스풀(2026-12-12 트랙 4) — 이긴 안 · 진 안과 보호 3줄을 남긴다. 실패해도 투표 기록에는 영향이 없다(Fail-Open) */
function tasteCapture(key, match, vote) {
  try {
    const winnerId = match[vote.winnerSymbol];
    const loserId = match[vote.winnerSymbol === 'A' ? 'B' : 'A'];
    const bracketId = key.bracketId ?? null;
    createRequire(import.meta.url)('./lib/고유학습포집.js').captureTasteDiff({
      source: 'pairwise_tournament', businessUnit: 'CONTENTS', taskSignature: 'taste.pairwise.vote',
      stateSnapshot: { bracketId, matchId: vote.matchId, candidates: [match.A, match.B] },
      aiDraftPayload: { candidateId: loserId, bracketId, matchId: vote.matchId, judge: vote.judge },
      humanFinalPayload: { candidateId: winnerId, axisWinners: vote.axisWinners, weakestMoment: vote.weakestMoment,
        preserveStrength: vote.preserveStrength, singleNextUpgrade: vote.singleNextUpgrade },
      rejectedAlternatives: [loserId],
      // 결정 당시 대결한 두 후보 식별자(심사평 제외)
      candidateActions: [match.A, match.B],
      tags: [isOwner(vote.judge) ? 'owner_vote' : 'ai_judge_vote', ...Object.keys(vote.axisWinners)],
      // 대결 후보 쌍 · 투표 시각까지 넣는다 — bracketId 없는 두 토너먼트의 같은 matchId도 후보가 다르면 다른 id.
      // 투표 시각까지 넣는다 — 같은 오너가 나중에 선택을 바꿔 다시 투표하면 새 trace_id · diff_id(같은 투표 객체 재처리는 멱등)
      seed: `pairwise:${bracketId}:${vote.matchId}:${match?.A ?? ''}:${match?.B ?? ''}:${vote.judge}:${vote.at || ''}`,
    });
  } catch { /* Fail-Open */ }
}

const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 1000 : null);
function mode(texts) {
  const count = new Map();
  for (const t of texts) count.set(t, (count.get(t) || 0) + 1);
  let best = null, n = 0;
  for (const [t, c] of count) if (c > n) { best = t; n = c; }
  return best;
}

/**
 * 집계: Elo(시작 1500, K 32, 표가 들어온 순서) · 승률 · 축별 승수 · 최상급 레퍼런스 대비 승패 · 보호 3줄 요약 ·
 * 유호님 일치율(유호님이 낸 매치에서 각 AI 심사자의 승자가 같은 비율, 축별 일치율 포함). <outDir>/집계.json으로도 쓴다.
 */
export function rankTournament(outDir) {
  const key = loadKey(outDir);
  const byMatch = new Map(key.matches.map((m) => [m.matchId, m]));
  const cand = new Map(key.candidates.map((c) => [c.id, c]));
  // 지금 대진(bracketId)의 표만, 같은 심사자(정규화 이름) · 같은 매치는 마지막 표만
  const current = key.bracketId ?? null;
  const last = new Map();
  for (const raw of readVotes(outDir)) {
    if (!byMatch.has(raw.matchId) || (raw.bracketId ?? null) !== current) continue;
    const v = { ...raw, judge: normalizeJudge(raw.judge) };
    if (!v.judge) continue;
    const k = `${v.matchId}|${v.judge}`;
    last.delete(k); last.set(k, v);
  }
  const votes = [...last.values()];
  const stat = new Map(key.candidates.map((c) => [c.id, { id: c.id, label: c.label, isReference: c.isReference, elo: ELO_START, games: 0, wins: 0, losses: 0,
    axisWins: Object.fromEntries(Object.keys(AXES).map((a) => [a, 0])), vsReference: { wins: 0, losses: 0 },
    guards: { weakestMoment: [], preserveStrength: [], singleNextUpgrade: [] } }]));
  const idOf = (m, sym) => (sym === 'A' ? m.A : m.B);
  for (const v of votes) {
    const m = byMatch.get(v.matchId);
    const w = stat.get(idOf(m, v.winnerSymbol)), l = stat.get(idOf(m, v.winnerSymbol === 'A' ? 'B' : 'A'));
    const ew = expected(w.elo, l.elo);
    w.elo += ELO_K * (1 - ew);
    l.elo -= ELO_K * (1 - ew);
    w.games += 1; l.games += 1; w.wins += 1; l.losses += 1;
    if (l.isReference && !w.isReference) w.vsReference.wins += 1;
    if (w.isReference && !l.isReference) l.vsReference.losses += 1;
    for (const [axis, sym] of Object.entries(v.axisWinners)) stat.get(idOf(m, sym)).axisWins[axis] += 1;
    for (const f of GUARD_FIELDS) if (v[f]) stat.get(idOf(m, v[f].symbol)).guards[f].push({ matchId: v.matchId, judge: v.judge, text: v[f].text });
  }
  const ranking = [...stat.values()].map((s) => ({
    id: s.id, label: s.label, isReference: s.isReference, elo: Math.round(s.elo * 10) / 10, games: s.games, wins: s.wins, losses: s.losses,
    winRate: pct(s.wins, s.games), axisWins: s.axisWins,
    ...(s.isReference ? {} : { vsReference: { ...s.vsReference, beatsReference: s.vsReference.wins > s.vsReference.losses } }),
    guards: Object.fromEntries(GUARD_FIELDS.map((f) => [f, mode(s.guards[f].map((g) => g.text))])),
    guardNotes: s.guards,
  })).sort((a, b) => b.elo - a.elo || (b.winRate ?? 0) - (a.winRate ?? 0) || a.id.localeCompare(b.id));
  ranking.forEach((r, i) => { r.rank = i + 1; });
  const champion = ranking.find((r) => !r.isReference && r.games > 0) || null;
  const guardSummary = champion ? { candidate: champion.id, ...Object.fromEntries(GUARD_FIELDS.map((f) => [f, champion.guards[f]])) } : null;

  // 유호님 일치율
  const ownerVotes = new Map(votes.filter((v) => isOwner(v.judge)).map((v) => [v.matchId, v]));
  const judges = [...new Set(votes.map((v) => v.judge))].filter((j) => !isOwner(j)).sort();
  const ownerAgreement = ownerVotes.size ? Object.fromEntries(judges.map((j) => {
    const mine = votes.filter((v) => v.judge === j && ownerVotes.has(v.matchId));
    const agree = mine.filter((v) => v.winnerSymbol === ownerVotes.get(v.matchId).winnerSymbol).length;
    const axisAgreement = Object.fromEntries(Object.keys(AXES).map((a) => [a, pct(mine.filter((v) => v.axisWinners[a] === ownerVotes.get(v.matchId).axisWinners[a]).length, mine.length)]));
    return [j, { overlap: mine.length, agree, rate: pct(agree, mine.length), axisAgreement }];
  })) : null;

  const references = ranking.filter((r) => r.isReference);
  const result = {
    schema: `${SCHEMA}#ranking`, bracketId: current, forcedChoice: true, votes: votes.length, matches: key.matches.length,
    judges: [...new Set(votes.map((v) => v.judge))].sort(),
    ranking, champion: champion ? champion.id : null,
    referenceCeiling: references.length ? { references: references.map((r) => r.id), beaten: ranking.filter((r) => !r.isReference && r.vsReference?.beatsReference).map((r) => r.id) } : null,
    guardSummary, ownerAgreement,
  };
  writeJson(path.join(outDir, '집계.json'), result);
  return result;
}

function parseArgs(argv) {
  const o = { _: [] };
  const VALUES = ['--후보', '--밖', '--시드', '--매치', '--심사자', '--승자', '--축', '--약점', '--보존', '--다음', '--파일'];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--덮어쓰기') o.덮어쓰기 = true;
    else if (a === '--도움' || a === '--help') o.help = true;
    else if (VALUES.includes(a)) { if (argv[i + 1] === undefined) throw new Error(`${a} 뒤에 값이 필요합니다.`); o[a.slice(2)] = argv[++i]; }
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else o._.push(a);
  }
  return o;
}

export function main(argv = process.argv.slice(2), { log = console.log } = {}) {
  const o = parseArgs(argv);
  const cmd = o._[0];
  if (o.help || !cmd) {
    const out = [];
    for (const l of fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1)) { if (l.startsWith('//')) out.push(l.replace(/^\/\/ ?/, '')); else break; }
    log(out.join('\n'));
    return cmd || o.help ? 0 : 1;
  }
  if (!o.밖) throw new Error('--밖 <폴더>가 필요합니다.');
  if (cmd === '준비') {
    if (!o.후보) throw new Error('--후보 <후보.json>이 필요합니다.');
    const raw = readJson(o.후보);
    const base = path.dirname(path.resolve(o.후보));
    const candidates = (Array.isArray(raw) ? raw : raw.candidates || []).map((c) => ({ ...c, file: c.file ? path.resolve(base, c.file) : null }));
    const r = createTournament({ candidates, seed: o.시드 ?? null, outDir: path.resolve(o.밖), overwrite: o.덮어쓰기 === true });
    if (o.json) log(JSON.stringify({ judgeDir: r.judgeDir, bracketId: r.bracketId, matches: r.matches }, null, 2));
    else log(`맞대결 ${r.matches.length}판 준비 → 심사자에게는 ${r.judgeDir}만 주세요(정답열쇠는 주지 않습니다).`);
    return 0;
  }
  if (cmd === '투표') {
    let vote;
    if (o.파일) vote = readJson(o.파일);
    else {
      const axisWinners = Object.fromEntries(String(o.축 || '').split(',').filter(Boolean).map((kv) => kv.split('=').map((s) => s.trim())));
      vote = { matchId: o.매치, judge: o.심사자, winnerSymbol: o.승자, axisWinners, weakestMoment: o.약점, preserveStrength: o.보존, singleNextUpgrade: o.다음 };
    }
    const v = recordVote({ ...vote, ...(o.심사자 ? { judge: o.심사자 } : {}), outDir: path.resolve(o.밖) });
    if (o.json) log(JSON.stringify(v, null, 2));
    else log(`투표 받음: ${v.matchId} · ${v.judge} → 안 ${v.winnerSymbol}`);
    return 0;
  }
  if (cmd === '집계') {
    const r = rankTournament(path.resolve(o.밖));
    if (o.json) { log(JSON.stringify(r, null, 2)); return 0; }
    log(`맞대결 집계 — 표 ${r.votes}개 · 심사자 ${r.judges.join(', ') || '없음'}`);
    for (const x of r.ranking) log(`${x.rank}. ${x.label}${x.isReference ? ' [레퍼런스]' : ''} · Elo ${x.elo} · ${x.wins}승 ${x.losses}패${x.vsReference ? ` · 레퍼런스 대비 ${x.vsReference.wins}승 ${x.vsReference.losses}패` : ''}`);
    if (r.guardSummary) log(`보호 3줄(${r.guardSummary.candidate}): 약점 ${r.guardSummary.weakestMoment ?? '—'} / 보존 ${r.guardSummary.preserveStrength ?? '—'} / 다음 ${r.guardSummary.singleNextUpgrade ?? '—'}`);
    if (r.ownerAgreement) for (const [j, a] of Object.entries(r.ownerAgreement)) log(`유호님 일치율 · ${j}: ${a.agree}/${a.overlap}${a.rate === null ? '' : ` (${Math.round(a.rate * 100)}%)`}`);
    return 0;
  }
  throw new Error(`모르는 명령: ${cmd} (준비 | 투표 | 집계)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); } catch (e) { console.error(`❌ ${e.message}`); process.exitCode = 1; }
}
