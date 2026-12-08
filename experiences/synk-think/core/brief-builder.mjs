// SYNK Think 1장 생각 카드 결정론 조립
// 4칸: coreJudgment, chosenTradeoffs, openAssumptions, aiPromptBrief
// aiPromptBrief에는 앞의 세 칸과 고정 지시문이 반드시 모두 들어간다(verifyBrief로 불변 확인).

import { COPY } from './copy.mjs';
import { stripFillers, splitSentences, clipLine } from './socratic-engine.mjs';

export const BRIEF_DIRECTIVE = '위 판단과 포기한 기준을 임의로 덮어쓰지 말고, 이 기준 위에서 실행안과 내가 놓친 위험 요소만 정리해 주세요.';
export const MAX_ASSUMPTIONS = 3;

const UNCERTAIN_MARKERS = [/아마/u, /것\s*같/u, /모르/u, /혹시/u, /만약/u, /일지/u, /될까/u, /할까/u, /확인/u, /가정/u, /예상/u, /수도\s*있/u, /싶은데/u, /\?$/u];

export class BriefError extends Error {
  constructor(code, missing) {
    super('브리프에 빠진 요소가 있습니다.');
    this.name = 'BriefError';
    this.code = code;
    this.missing = missing;
  }
}

function resolveAnswer(fork, answer) {
  const options = Array.isArray(fork?.options) ? fork.options : [];
  const pick = (id) => options.find((o) => o.id === id);
  const choice = answer?.choice;
  if (choice === 'A' || choice === 'B') {
    const chosen = pick(choice);
    const other = pick(choice === 'A' ? 'B' : 'A');
    return {
      question: String(fork.question ?? ''),
      choice,
      chosen: String(chosen?.detail || chosen?.label || ''),
      gaveUp: String(other?.detail || other?.label || ''),
    };
  }
  if (choice === 'custom') {
    const custom = String(answer?.custom ?? '').trim();
    if (!custom) return null;
    return { question: String(fork.question ?? ''), choice, chosen: custom, gaveUp: '' };
  }
  return null;
}

export function collectAssumptions(text, tradeoffs = []) {
  const sentences = splitSentences(stripFillers(text));
  const found = [];
  for (const s of sentences) {
    if (UNCERTAIN_MARKERS.some((re) => re.test(s))) found.push(clipLine(s));
    if (found.length >= MAX_ASSUMPTIONS) break;
  }
  for (const t of tradeoffs) {
    if (found.length >= MAX_ASSUMPTIONS) break;
    const chosen = String(t.chosen ?? '').trim().replace(/[.?!…]+$/u, '');
    found.push(clipLine(`${chosen}, 이 기준이 지금 상황에서도 맞는지`));
  }
  return [...new Set(found)].slice(0, MAX_ASSUMPTIONS);
}

export function formatTradeoff(t) {
  const gaveUp = t.gaveUp ? t.gaveUp : '직접 적은 기준 밖의 나머지';
  return `${t.question} 고른 기준: ${t.chosen} / 포기한 것: ${gaveUp}`;
}

export function composeBrief({ coreJudgment, chosenTradeoffs, openAssumptions }) {
  const lines = [];
  lines.push(`[${COPY.cardTitles.coreJudgment}]`);
  lines.push(coreJudgment);
  lines.push('');
  lines.push(`[${COPY.cardTitles.chosenTradeoffs}]`);
  for (const t of chosenTradeoffs) lines.push(`- ${formatTradeoff(t)}`);
  lines.push('');
  lines.push(`[${COPY.cardTitles.openAssumptions}]`);
  for (const a of openAssumptions) lines.push(`- ${a}`);
  lines.push('');
  lines.push(BRIEF_DIRECTIVE);
  return lines.join('\n');
}

// aiPromptBrief 4요소 불변 확인. 빠진 요소 목록을 돌려준다.
export function verifyBrief(card) {
  const brief = String(card?.aiPromptBrief ?? '');
  const missing = [];
  if (!card?.coreJudgment || !brief.includes(card.coreJudgment)) missing.push('coreJudgment');
  const trade = Array.isArray(card?.chosenTradeoffs) ? card.chosenTradeoffs : [];
  if (!trade.length || !trade.every((t) => brief.includes(t.chosen) && (!t.gaveUp || brief.includes(t.gaveUp)))) missing.push('chosenTradeoffs');
  const assumptions = Array.isArray(card?.openAssumptions) ? card.openAssumptions : [];
  if (!assumptions.length || !assumptions.every((a) => brief.includes(a))) missing.push('openAssumptions');
  if (!brief.includes(BRIEF_DIRECTIVE)) missing.push('directive');
  return { ok: missing.length === 0, missing };
}

// raw: 말버릇을 지우기 전 원문. 말버릇만 적어 지운 뒤 비면 원문을 핵심 판단으로 남긴다(빈 글만 막는다).
export function buildCard({ text = '', raw = '', propositions = [], forks = [], answers = {} } = {}) {
  const props = (Array.isArray(propositions) ? propositions : []).map((p) => String(p).trim()).filter(Boolean);
  const coreJudgment = props[0] || clipLine(stripFillers(text)) || clipLine(String(text ?? '').replace(/\s+/g, ' ').trim())
    || clipLine(String(raw ?? '').replace(/\s+/g, ' ').trim()) || '';
  if (!coreJudgment) throw new BriefError('EMPTY_JUDGMENT', ['coreJudgment']);

  const chosenTradeoffs = [];
  for (const fork of forks) {
    const resolved = resolveAnswer(fork, answers?.[fork.id]);
    if (!resolved) throw new BriefError('FORK_UNANSWERED', [fork.id]);
    chosenTradeoffs.push(resolved);
  }
  if (!chosenTradeoffs.length) throw new BriefError('FORK_UNANSWERED', ['chosenTradeoffs']);

  const openAssumptions = collectAssumptions(text, chosenTradeoffs);
  const card = { coreJudgment, chosenTradeoffs, openAssumptions };
  card.aiPromptBrief = composeBrief(card);
  const check = verifyBrief(card);
  if (!check.ok) throw new BriefError('BRIEF_INCOMPLETE', check.missing);
  return card;
}
