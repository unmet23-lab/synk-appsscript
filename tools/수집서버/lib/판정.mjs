// 2단계 판정(설계 6-7 5 · 6): AI 한 명(GPT 6.3 Astra, 추론 medium, 웹 검색 없음)이 눈가림한 카드 20장씩을 칸별 조건표와
// 최근 「잘못 거른 예」로 「통과 · 걸러짐」과 까닭 한 줄을 매긴다. 누가 찾았는지는 묶음에 넣지 않는다.
// 선별(synk-collect)이 judge/pending/<묶음>.json을 쓰고, gpt 줄이 읽어 판정한 답을 받은 편지함(inbox/gpt)에 쓴다.
// gpt 줄은 cases/를 읽지 못하므로(단위의 InaccessiblePaths) 조건표와 잘못 거른 예를 묶음에 함께 싣는다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { 코드자리, 원자쓰기, 무작위, 회차표, iso, 한줄, 읽기JSON, 폴더, 서울날, 하루, 마감칸들 } from './바탕.mjs';
import { 가리기 } from './가리기.mjs';
import { 공식근거인가, 전날, 마감인용 } from './거르기.mjs';
import 판단연결 from '../../lib/판단모델연결.js';
import {남은판정,부분이름} from './부분판정.mjs';

const require = createRequire(import.meta.url);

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
export function 묶음쓰기(뿌리, { section, cards, criteria, cases, live, now, 부분=new Map(), checks={}, rubric=null }) {
  const batchId = `${section}-${회차표(now)}${String(new Date(now).getUTCSeconds()).padStart(2, '0')}-${무작위(4)}`;
  const contentSha = Object.fromEntries(cards.map((c) => [c.id, c.contentSha ?? null]));
  const body = { schema: 묶음꼴, batchId, section, createdAt: iso(now), ...(rubric&&{rubric}), criteria, cases, live, ...(Object.keys(checks).length&&{checks}), cards: cards.map(c=>Object.hasOwn(부분이름,부분.get(c.id))?{...눈가림(c),part:부분.get(c.id)}:눈가림(c)), contentSha, ...(cards.some(c=>c.triage) && {triaged:true}) };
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

// 기한은 순서에만 쓴다. 출처 검증 없이 카드를 마감 처리하지 않는다.
export function 임박일(card, now) {
  const d = card.deadline;
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  return d >= 서울날(now) && d <= 서울날(now + 2 * 하루) ? d : '';
}

export function 우선묶음(뿌리, ids, now) {
  let batchId = ids[0] || null, deadline = '';
  for (const id of ids) {
    if (!마감칸들.some((칸) => id.startsWith(`${칸}-`))) continue;
    let batch;
    try { batch = 묶음읽기(뿌리, id); } catch { continue; }
    for (const card of batch.cards) {
      const d = 임박일(card, now);
      if (d && (!deadline || d < deadline)) { deadline = d; batchId = id; }
    }
  }
  return { batchId, deadline };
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
    살아있는카드: JSON.stringify(batch.live || []), 카드: 남은판정(batch.cards,batch.checks).글,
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

// ---------- 트랙 3A: L0 결정론 선필터 + L1 판단모델 적합도 판정(2026-12-12) ----------
// L0은 확정된 것만 거른다: 공식 원문에서 확인한 접수 마감이 지났거나, 같은 주소 · 거의 같은 제목인 중복. 애매하면 남겨 판정에 넘긴다.
// L1은 남은 카드를 판단모델 한 번에 묻고, 못 쓰면(꺼짐 · 키 없음 · 오류 · 민감 꼴) 기존 GPT 판정프롬프트로 넘기게 fallbackNeeded를 돌려준다.
const 엄격날 = /^\d{4}-\d{2}-\d{2}$/;
// 달력에 없는 날('2026-13-01' · '9999-99-99')도 RangeError 없이 거짓으로 끝난다.
const 실제날 = (d) => {
  if (typeof d !== 'string' || !엄격날.test(d)) return false;
  const ms = Date.parse(d + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(d);
};

// 같은 공고를 가리키지 않는 추적 · 유입 꼬리표. 공고 식별 쿼리(id · pbancSn · ix · seq · no …)는 남긴다.
const 추적쿼리 = /^(?:utm_.*|fbclid|gclid|yclid|mc_cid|mc_eid|ref|from|source)$/i;
// 쿼리 없이 이것만 있는 주소는 사이트 첫 화면 · 목록이라 한 공고를 가리키지 않는다(주소 단독 중복에서 뺀다).
const 목록끝 = /^(?:index|list|board|notice|main|default)(?:\.[a-z0-9]+)?$/i;

/**
 * 비교용 주소: 조각 · 끝 슬래시를 떼고 호스트와 경로는 소문자로, 쿼리는 추적 꼬리표만 지운 뒤 나머지를 키 이름순으로 남긴다.
 * 주소 꼴이 아니면 빈 글.
 */
export function 주소정규(url) {
  if (typeof url !== 'string' || !url.trim()) return '';
  let u;
  try { u = new URL(url.trim()); } catch { return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  const 쌍 = [...u.searchParams.entries()].filter(([k]) => !추적쿼리.test(k))
    .sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0));
  const 쿼리 = 쌍.length ? '?' + new URLSearchParams(쌍).toString() : '';
  // r3 GB14: 호스트만 소문자로 맞추고 경로는 대소문자를 그대로 둔다(/apply/AbC와 /apply/aBc는 다른 공고일 수 있다).
  return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}` + 쿼리;
}

// r3 B2 · GB13: 쿼리가 있어도 게시판 목록 꼴이고 개별 게시글 식별 쿼리가 없으면 목록 주소다.
const 게시판목록꼴 = /\/bbs\/board|selectboardlist|\/notice\/list|[?&]bo_table=|[?&]page=/i;
const 게시글쿼리 = new Set(['id', 'pbancsn', 'ix', 'seq', 'no', 'wr_id', 'nttid', 'articleid', 'boardseq']);

/**
 * 정규 주소가 한 공고가 아닌 첫 화면 · 목록인가. 쿼리 없음 + 루트 또는 /list · /board · /notice · /index.html 꼴이거나,
 * 쿼리가 있어도 게시판 목록 꼴(/bbs/board · selectBoardList · /notice/list · bo_table= · page=)이면서 개별 게시글 쿼리
 * (id · pbancSn · ix · seq · no · wr_id · nttId · articleId · boardSeq)가 없는 주소.
 */
export function 목록주소인가(정규) {
  if (!정규) return false;
  const 물음 = 정규.indexOf('?');
  if (물음 >= 0) {
    if (!게시판목록꼴.test(정규)) return false;
    const 키들 = [...new URLSearchParams(정규.slice(물음 + 1)).keys()].map((k) => k.toLowerCase());
    return !키들.some((k) => 게시글쿼리.has(k));
  }
  const 빗금 = 정규.indexOf('/');
  if (빗금 < 0) return true;
  const 끝 = 정규.slice(빗금).split('/').filter(Boolean).pop() || '';
  return !끝 || 목록끝.test(끝);
}

/** 주소의 호스트(www. 뗀 소문자). 주소 꼴이 아니면 빈 글. */
function 호스트(url) {
  const 정규 = 주소정규(url);
  return 정규 ? 정규.split(/[/?]/)[0] : '';
}

/** 제목 낱말 묶음(NFKC · 소문자 · 글자와 숫자만). */
export function 제목낱말(title) {
  return new Set(String(title || '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

export function 자카드(a, b) {
  if (!a.size || !b.size) return 0;
  let 같음 = 0;
  for (const x of a) if (b.has(x)) 같음 += 1;
  return 같음 / (a.size + b.size - 같음);
}

/** 주소 단독 중복에 쓰는 카드 주소들(첫 화면 · 목록 주소는 뺀다). */
const 공고주소들 = (c) => [주소정규(c?.url), 주소정규(c?.officialUrl)].filter((u) => u && !목록주소인가(u));
const 호스트들 = (c) => [...new Set([호스트(c?.url), 호스트(c?.officialUrl)].filter(Boolean))];

/** 확정 마감 경과: 엄격한 날짜이고, 공식 원문에서 확인한 마감 인용이 그 날짜의 접수 마감일 때만 참. */
function 확정마감지남(card, 지금) {
  if (!실제날(card?.deadline)) return false;
  if (!(card.deadline < 전날(서울날(지금)))) return false;
  const 마감들 = (card.facts || []).filter((f) => f?.name === '마감');
  return 마감들.some((f) => f.official === true && typeof f.quote === 'string' && 마감인용(f.quote, card.deadline));
}

/**
 * L0 사전 판정 → { resolved: [{ id, verdict: 'filtered', reason, dupOf, by: 'L0' }], remaining: [카드…] }.
 * 확정 마감 경과와 결정론 중복(같은 정규 주소, 또는 같은 호스트 안에서 낱말 셋 이상인 제목의 자카드 ≥ 0.85)만 거른다.
 * 첫 화면 · 목록 주소는 주소 단독 중복으로 보지 않고, 다른 기관 사이트의 같은 이름 공고는 제목만으로 묶지 않는다.
 */
export function L0사전판정(batch, 지금 = Date.now()) {
  const resolved = [], remaining = [];
  const 기준들 = (batch?.live || []).filter((c) => c && typeof c.id === 'string')
    .map((c) => ({ id: c.id, 주소들: 공고주소들(c), 호스트들: 호스트들(c), 낱말: 제목낱말(c.title) }));
  for (const card of Array.isArray(batch?.cards) ? batch.cards : []) {
    if (!card || typeof card.id !== 'string') continue;
    if (확정마감지남(card, 지금)) {
      resolved.push({ id: card.id, verdict: 'filtered', reason: 'L0: 접수 마감일이 지남', dupOf: null, by: 'L0' });
      continue;
    }
    const 주소들 = 공고주소들(card);
    const 호스트 = 호스트들(card);
    const 낱말 = 제목낱말(card.title);
    const 같은것 = 기준들.find((b) => b.id !== card.id && (
      주소들.some((u) => b.주소들.includes(u)) ||
      (낱말.size >= 3 && b.낱말.size >= 3 && 호스트.some((h) => b.호스트들.includes(h)) && 자카드(낱말, b.낱말) >= 0.85)));
    if (같은것) {
      resolved.push({ id: card.id, verdict: 'filtered', reason: 'L0: 이미 있는 카드와 같은 공고', dupOf: 같은것.id, by: 'L0' });
      continue;
    }
    remaining.push(card);
    기준들.push({ id: card.id, 주소들, 호스트들: 호스트, 낱말 });
  }
  return { resolved, remaining };
}

const L1선택지 = Object.freeze({ pass: '조건표에 맞고 유익함', filtered: '조건표에 맞지 않거나 무관함' });
const L1최소확신 = 0.6;

/**
 * L0 다음 L1 판단모델로 남은 카드를 판정한다. 남은 카드는 카드마다 질문 하나로 한 번에 묻는다(dataClass: public_non_pii).
 * 실패 · 미가용이면 { ok: false, results: L0 확정분, remaining, fallbackNeeded: true, reason } — 부르는 쪽은 remaining만 기존 판정프롬프트로 넘긴다.
 * 확신이 낮거나 없는 답(confidence 누락 · null · NaN · < 0.6)은 판정하지 않고 remaining에 남긴다.
 */
export async function 판정모델로판정(batch, { 지금 = Date.now(), decide, env = process.env, allowPaid } = {}) {
  const { resolved, remaining } = L0사전판정(batch, 지금);
  if (!remaining.length) return { ok: true, results: resolved, l0Count: resolved.length, l1Count: 0, fallbackNeeded: false };
  const 열쇠들 = remaining.map((_, i) => `c${i}`);
  const questions = Object.fromEntries(remaining.map((card, i) => [열쇠들[i], {
    instructions: `이 카드가 칸 「${batch.section || ''}」의 조건표에 맞고 유익한가. 카드: ${JSON.stringify(판단연결.날짜풀어쓰기(card))}`,
    criteria: { ...L1선택지 },
  }]));
  // 날짜는 풀어 써서 보낸다(판단모델의 개인정보 감지가 「2026-12-30」을 계좌번호 꼴로 본다, 판단모델연결.날짜풀어쓰기).
  const state = 판단연결.날짜풀어쓰기({ 칸: batch.section || '', 오늘: 서울날(지금), 조건표: batch.criteria || '(조건표 없음)',
    잘못거른예: (batch.cases || []).map((c) => ({ title: c.title, reason: c.reason, status: c.status })) });
  const 답 = await 판단연결.tryDecideChoice({ dataClass: 'public_non_pii', state, questions, decisionFn: decide, env, allowPaid });
  if (!답?.ok) return { ok: false, results: resolved, remaining, fallbackNeeded: true, reason: 답?.reason || 'decision_unavailable' };
  const results = [...resolved], 남음 = [];
  remaining.forEach((card, i) => {
    const a = 답.answers?.[열쇠들[i]];
    // 확신이 없거나(누락 · null · NaN) 모자라면 확정하지 않고 GPT 판정으로 넘긴다.
    if (!a || !Object.hasOwn(L1선택지, a.choice) || typeof a.confidence !== 'number' || !Number.isFinite(a.confidence) || a.confidence < L1최소확신 || a.confidence > 1) { 남음.push(card); return; }
    results.push({ id: card.id, verdict: a.choice, reason: a.choice === 'pass' ? 'L1: 조건표에 맞음' : 'L1: 조건표에 맞지 않음', dupOf: null, by: 'L1' });
  });
  return { ok: true, results, provider: 답.provider, l0Count: resolved.length, l1Count: results.length - resolved.length,
    fallbackNeeded: 남음.length > 0, ...(남음.length ? { remaining: 남음 } : {}) };
}

/** 운영에서는 원문 맥락이 필요한 판정은 GPT에 남긴다. 같은 주소의 다음 회차도 따로 본다. */
export async function 운영선판정(batch, options) {
  const 원본 = new Map([...(batch.live || []), ...batch.cards].map(c => [c.id, c]));
  const { resolved, remaining } = L0사전판정(batch, options.지금);
  const results = resolved.filter(r => {
    if (!r.dupOf) return true;
    const a = 원본.get(r.id), b = 원본.get(r.dupOf);
    if(!a?.title || !a.url || !b)return false;
    // 분야를 맡겼는지는 공고의 내용이 아니다. 한쪽만 보류됐어도 동일한 원문은 한 번만 판정한다.
    const {part:분야A,...원문A}=a, {part:분야B,...원문B}=b;
    return isDeepStrictEqual({ ...원문A, id: b.id }, 원문B);
  });
  // L0에서 남은 카드는 이후 L1의 결론과 무관하게 review다. 운영 중복 대조에서 보류된 카드는 제외한다.
  const category = 마감칸들.includes(batch.section) ? 'contest' : 'info';
  function 포집(id, verdict, urgent, structured) {
    try {
      require('../../lib/고유학습포집.js').capturePrivateDecision(() => ({
        source: 'collect_l0_judge', businessUnit: 'SHIFT', taskSignature: 'motif.collect_judge.verdict',
        executionLayer: 'L0_CODE', provider: 'internal-collect-l0',
        stateSnapshot: { category, urgent, structured },
        candidateActions: ['filtered', 'review'], chosenAction: { verdict }, seed: 'collect_l0:' + String(id),
      })).catch(() => {});
    } catch { /* 포집 실패는 카드 판정에 영향을 주지 않는다. */ }
  }
  for (const r of results) {
    if (r.by === 'L0' && r.verdict === 'filtered') 포집(r.id, r.verdict, !r.dupOf, Boolean(r.dupOf));
  }
  for (const card of remaining) 포집(card.id, 'review', false, false);
  // 공모 조건, 마감, 이전에 사람이 살린 예나 중복 대조가 걸린 원문은 한 줄 적합도 점수로 걸러내지 않는다.
  let provider, reason;
  // 여러 카드는 서로 다른 주소의 같은 글일 수 있다. L1은 중복을 고를 수 없어 한 장일 때만 쓴다.
  if (!batch.triaged && batch.cards.length === 1 && !마감칸들.includes(batch.section) && !batch.live?.length && !batch.cases?.length && !options.skipL1) {
    const cards = remaining.filter(c => !c.aiClause && !c.deadline && !c.labels?.length && !c.facts?.length && !c.motion);
    if (cards.length) {
      const r = await 판정모델로판정({ ...batch, cards }, { ...options, allowPaid: false });
      results.push(...r.results.filter(x => x.by === 'L1'));
      provider = r.provider;
      reason = r.reason;
    }
  }
  const 완료 = new Set(results.map(r => r.id));
  return { results, remaining: batch.cards.filter(c => !완료.has(c.id)), provider, reason };
}
