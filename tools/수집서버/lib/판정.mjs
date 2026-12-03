// 2단계 판정(설계 6-7 5 · 6): AI 한 명(GPT 6.2 SOL, 추론 medium, 웹 검색 없음)이 눈가림한 카드 20장씩을 칸별 조건표와
// 최근 「잘못 거른 예」로 「통과 · 걸러짐」과 까닭 한 줄을 매긴다. 누가 찾았는지는 묶음에 넣지 않는다.
// 선별(synk-collect)이 judge/pending/<묶음>.json을 쓰고, gpt 줄이 읽어 판정한 답을 받은 편지함(inbox/gpt)에 쓴다.
// gpt 줄은 cases/를 읽지 못하므로(단위의 InaccessiblePaths) 조건표와 잘못 거른 예를 묶음에 함께 싣는다.
import fs from 'node:fs';
import path from 'node:path';
import { 코드자리, 원자쓰기, 무작위, 회차표, iso, 한줄, 읽기JSON, 폴더 } from './바탕.mjs';
import { 가리기 } from './가리기.mjs';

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

/** 판정에 보이는 카드: 찾은 쪽(foundBy · 출처 이름)을 빼고, 근거 확인은 「확인됨」 여부만 준다. */
export function 눈가림(card) {
  return {
    id: card.id, title: card.title, url: card.url, officialUrl: card.officialUrl, organizer: card.organizer, round: card.round,
    summary: card.summary, deadline: card.deadline, eligibility: card.eligibility, aiClause: card.aiClause, whyUs: card.whyUs,
    facts: (card.facts || []).map((f) => ({ name: f.name, value: f.value, sourceUrl: f.sourceUrl, confirmed: f.check === '확인됨' })),
    ...(card.labels?.length ? { labels: [...card.labels] } : {}),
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

/** 판정을 기다리는 묶음 이름들(오래된 것부터). */
export function 기다리는묶음(뿌리) {
  let names = [];
  try { names = fs.readdirSync(묶음자리(뿌리)); } catch { return []; }
  return names.filter((n) => n.endsWith('.json') && 묶음id인가(n.slice(0, -5))).sort().map((n) => n.slice(0, -5));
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

/** 판정 요청문: 요청문/판정.md에 조건표 · 잘못 거른 예 · 살아 있는 카드 · 이번 카드를 넣는다. */
export function 판정프롬프트(batch) {
  const 틀 = fs.readFileSync(path.join(코드자리, '요청문', '판정.md'), 'utf8');
  const 예 = batch.cases?.length ? batch.cases.map((c) => `- ${c.title}: 걸렀던 까닭 「${c.reason || '까닭 없음'}」 → 사람이 「${c.status}」로 살림${c.note ? `(메모: ${c.note})` : ''}`).join('\n') : '(아직 없음)';
  return 틀
    .replaceAll('{{칸}}', batch.section)
    .replaceAll('{{조건표}}', batch.criteria || '(조건표 없음)')
    .replaceAll('{{잘못거른예}}', 예)
    .replaceAll('{{살아있는카드}}', JSON.stringify(batch.live || []))
    .replaceAll('{{카드}}', JSON.stringify(batch.cards));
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
