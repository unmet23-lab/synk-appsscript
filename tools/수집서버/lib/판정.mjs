// 2단계 판정(설계 6-7 5 · 6): AI 한 명(GPT 6.2 SOL, 추론 medium, 웹 검색 없음)이 눈가림한 카드 20장씩을 칸별 조건표와
// 최근 「잘못 거른 예」로 「통과 · 걸러짐」과 까닭 한 줄을 매긴다. 누가 찾았는지는 묶음에 넣지 않는다.
// 선별(synk-collect)이 judge/pending/<묶음>.json을 쓰고, gpt 줄이 읽어 판정한 답을 받은 편지함(inbox/gpt)에 쓴다.
// gpt 줄은 cases/를 읽지 못하므로(단위의 InaccessiblePaths) 조건표와 잘못 거른 예를 묶음에 함께 싣는다.
import fs from 'node:fs';
import path from 'node:path';
import { 코드자리, 원자쓰기, 무작위, 회차표, iso, 한줄, 읽기JSON, 폴더, 서울날 } from './바탕.mjs';
import { 가리기 } from './가리기.mjs';
import { 공식근거인가, 전날 } from './거르기.mjs';

export const 묶음크기 = 20;
export const 판정스키마파일 = path.join(코드자리, '판정스키마.json');
export const 묶음꼴 = 'synk-collect-judge-batch/v1';
export const 답꼴 = 'synk-collect-judge/v1';
// 묶음 id는 <칸>-<YYYYMMDDTHHmmss>-<무작위 8>뿐이다. 판정 답의 batchId도 이 꼴만 받는다(경로 글자가 든 id로 묶음 폴더 밖을 읽거나 지우지 않게).
const 묶음id꼴 = /^[a-z]{2,20}-\d{8}T\d{4,6}-[0-9a-f]{8}$/;
export const 묶음id인가 = (id) => typeof id === 'string' && 묶음id꼴.test(id);

export const 묶음자리 = (뿌리) => path.join(뿌리, 'judge', 'pending');

/** 묶음 파일 자리. 꼴이 틀린 id이거나 묶음 폴더 밖으로 풀리면 null. */
function 묶음파일(뿌리, batchId) {
  if (!묶음id인가(batchId)) return null;
  const 폴더자리 = path.resolve(묶음자리(뿌리));
  const 파일 = path.resolve(폴더자리, batchId + '.json');
  return path.dirname(파일) === 폴더자리 ? 파일 : null;
}

/**
 * 판정에 보이는 카드: 찾은 쪽(foundBy · 출처 이름)을 빼고, 근거 확인은 「확인됨」 여부(confirmed)만 준다.
 * AI 조항과 마감 사실은 근거 인용(quote)과 공식 원문에서 확인했는지(official)도 싣는다 — 코드는 AI 금지를 거르지 않고 닫힌 낱말 밖의 지난 마감도
 * 지남으로 두지 않으니, 금지의 대상과 범위, 그 날짜가 접수 마감인지를 판정이 인용과 날짜(판정프롬프트)로 가린다(거르기.mjs). 모음 사이트 · 게시글에서
 * 확인한 인용은 official이 거짓이라 그것으로 거르지 않는다.
 */
const 인용싣는사실 = new Set(['AI 조항', '마감']);
export function 눈가림(card) {
  return {
    id: card.id, title: card.title, url: card.url, officialUrl: card.officialUrl, organizer: card.organizer, round: card.round,
    summary: card.summary, deadline: card.deadline, eligibility: card.eligibility, aiClause: card.aiClause, whyUs: card.whyUs,
    facts: (card.facts || []).map((f) => ({
      name: f.name, value: f.value, sourceUrl: f.sourceUrl, confirmed: f.check === '확인됨',
      ...(인용싣는사실.has(f.name) ? { official: 공식근거인가(card, f) } : {}),
      ...(인용싣는사실.has(f.name) && typeof f.quote === 'string' && f.quote ? { quote: f.quote } : {}),
    })),
    ...(card.labels?.length ? { labels: [...card.labels] } : {}),
    // 라디오 소재 카드는 토론 안건 한 줄만 보인다(정당 · 정치인 비난이 중심인 안건을 조건표로 거르게). 근거 목록은 싣지 않는다.
    ...(typeof card.debate?.motion === 'string' && card.debate.motion ? { motion: card.debate.motion } : {}),
  };
}

/** 묶음 하나를 쓴다 → batchId. 보낸 때의 카드 내용 해시(contentSha)를 함께 적는다 — 답이 오기 전에 내용이 바뀐 카드는 그 답을 받지 않고 다시 묶는다. */
export function 묶음쓰기(뿌리, { section, cards, criteria, cases, live, now }) {
  const batchId = `${section}-${회차표(now)}${String(new Date(now).getUTCSeconds()).padStart(2, '0')}-${무작위(4)}`;
  const contentSha = Object.fromEntries(cards.map((c) => [c.id, c.contentSha ?? null]));
  const body = { schema: 묶음꼴, batchId, section, createdAt: iso(now), criteria, cases, live, cards: cards.map(눈가림), contentSha };
  폴더(묶음자리(뿌리));
  원자쓰기(path.join(묶음자리(뿌리), batchId + '.json'), body);
  return batchId;
}

// 묶음 id에 든 만든 시각(초가 없는 옛 id는 0초로 친다) — 칸 이름이 아니라 이것으로 차례를 정한다.
const 만든때 = (id) => /-(\d{8}T\d{4,6})-[0-9a-f]{8}$/.exec(id)[1].padEnd(15, '0');
const 비교 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** 판정을 기다리는 묶음 이름들(만든 시각이 오래된 것부터, 같으면 이름 차례). */
export function 기다리는묶음(뿌리) {
  let names = [];
  try { names = fs.readdirSync(묶음자리(뿌리)); } catch { return []; }
  return names.filter((n) => n.endsWith('.json') && 묶음id인가(n.slice(0, -5))).map((n) => n.slice(0, -5))
    .sort((a, b) => 비교(만든때(a), 만든때(b)) || 비교(a, b));
}

export function 묶음읽기(뿌리, batchId) {
  const 파일 = 묶음파일(뿌리, batchId);
  const v = 파일 ? 읽기JSON(파일) : null;
  if (!v || v.schema !== 묶음꼴 || v.batchId !== batchId || !Array.isArray(v.cards)) throw Error('판정 묶음 꼴이 틀렸다: ' + String(batchId).slice(0, 80));
  return v;
}

export function 묶음지우기(뿌리, batchId) {
  const 파일 = 묶음파일(뿌리, batchId);
  if (!파일) return;
  try { fs.rmSync(파일, { force: true }); } catch { /* 이미 없음 */ }
}

/**
 * 판정 요청문: 요청문/판정.md에 오늘 · 어제 날짜(서울) · 조건표 · 잘못 거른 예 · 살아 있는 카드 · 이번 카드를 넣는다.
 * 오늘은 묶음을 만든 날이 아니라 판정하는 날이다(묶음이 자정을 넘겨 기다릴 수 있어, 부르는 쪽은 계정마다 부르기 바로 앞에서 만든다).
 * 틀의 자리 글을 한 번에 갈아 넣는다 — 넣은 글은 다시 훑지 않고($& · $$ 같은 치환 글도 풀지 않는다), 카드 글에 든 {{카드}} 따위도 그대로 둔다.
 */
export function 판정프롬프트(batch, 지금 = Date.now()) {
  const 틀 = fs.readFileSync(path.join(코드자리, '요청문', '판정.md'), 'utf8');
  const 예 = batch.cases?.length ? batch.cases.map((c) => `- ${c.title}: 걸렀던 까닭 「${c.reason || '까닭 없음'}」 → 사람이 「${c.status}」로 살림${c.note ? `(메모: ${c.note})` : ''}`).join('\n') : '(아직 없음)';
  const 값 = {
    칸: batch.section, 오늘: 서울날(지금), 어제: 전날(서울날(지금)), 조건표: batch.criteria || '(조건표 없음)', 잘못거른예: 예,
    살아있는카드: JSON.stringify(batch.live || []), 카드: JSON.stringify(batch.cards),
  };
  return 틀.replace(/\{\{(칸|오늘|어제|조건표|잘못거른예|살아있는카드|카드)\}\}/g, (_, k) => String(값[k]));
}

/** 판정 답을 묶음에 맞춘다: 묶음의 id만, 한 번씩, 판정 둘 가운데 하나, 까닭은 개인정보 꼴을 가린 한 줄 200자(카드 답과 같은 가리기). */
export function 판정답맞추기(답, batch) {
  const ids = new Set(batch.cards.map((c) => c.id));
  const live = new Set((batch.live || []).map((c) => c.id));
  const seen = new Set();
  const results = [];
  for (const r of Array.isArray(답?.results) ? 답.results : []) {
    if (!r || typeof r.id !== 'string' || !ids.has(r.id) || seen.has(r.id) || !['pass', 'filtered'].includes(r.verdict)) continue;
    seen.add(r.id);
    const dupOf = typeof r.dupOf === 'string' && r.dupOf !== r.id && (live.has(r.dupOf) || ids.has(r.dupOf)) ? r.dupOf : null;
    results.push({ id: r.id, verdict: r.verdict, reason: 한줄(가리기(r.reason).글, 200) || '', dupOf });
  }
  return results;
}
