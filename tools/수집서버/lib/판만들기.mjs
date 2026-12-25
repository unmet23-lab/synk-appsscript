// 판 만들기(설계 6-8): 칸의 카드를 워크스페이스 줄(버전 2 판)로 바꾸고 300줄 · 1.5MB 안으로 자른다.
// 자르는 순서: 판단 전 · 통과 카드(마감 가까운 순, 없으면 새것) → 판단한 카드 → 걸러짐(7일, 100줄까지) → 지남(30일).
// 통과 카드가 300줄을 넘어도 판단한 카드와, 공모 칸의 걸러진 마흔 줄은 자리를 먼저 떼어 남긴다.
// 줄 칸은 COLLECTED.md 1판 칸(take 다섯 칸 필수, 수집 카드의 whyUs를 gain에) + 2판 칸(summary · foundBy · deadline · screen · group, 사실마다 source · check).
import fs from 'node:fs';
import { sha256, 한줄, 여러줄, 서울날, 서울때, 누가이름, 하루 } from './바탕.mjs';
import { 사이트 } from './근거확인.mjs';

export const 판한도 = Object.freeze({ rows: 300, bytes: 1_450_000, filtered: 100, filteredSeats: 40, decidedSeats: 100, filteredDays: 7, expiredDays: 30 });
// 강사 모집(12-18): 줄 하나의 사실은 16개까지라 견주기가 읽는 지역 · 강의 방식을 앞에 둔다(뒤쪽 사실은 「확인 필요」 딱지에 밀려 빠질 수 있다).
const 앞사실 = { contest: ['마감', 'AI 조항', '응모 자격', '제출물'], info: ['갈래'], content: ['갈래'], benchmark: [], lecturer: ['바뀐 점', '마감', '모집 분야', '지역', '강의 방식', '강사료', '지원 자격'] };
// 카드의 칸 이름을 화면에서 달리 부르는 것(값이 「예 · 아니오」인 「영상」은 무엇이 예인지 보이게).
// 강사 모집의 「제출 서류」는 카드검사가 「제출물」로 맞춰 저장한다 — 화면에는 원래 이름으로 보인다.
const 보이는이름표 = { contest: { 영상: '영상 공모' }, lecturer: { 제출물: '제출 서류' } };
// 칸마다 이름이 있어야 한다 — 빠지면 이름표 없는 사실이 생겨 워크스페이스가 판 올리기를 통째로 400으로 거절한다.
const 주최이름 = { contest: '주최', content: '브랜드', info: '기관', benchmark: '계정 · 회사', lecturer: '기관' };
// 카드의 eligibility를 붙일 사실 이름(같은 이름의 사실이 이미 있으면 붙이지 않는다). 없는 칸은 「대상」으로 붙이고 「응모 자격」 사실이 있으면 거른다(예전 그대로).
const 자격이름 = { contest: '응모 자격', lecturer: '지원 자격' };
const 결과들 = new Set(['확인됨', '인용 없음', '열리지 않음', '확인 못 함']);
const 적합이름 = { strong: '찬반이 뚜렷해요', some: '찬반이 조금 갈려요', weak: '찬반이 약해요' };
const 나라말 = { kr: '한국', us: '미국', cn: '중국', eu: 'EU', jp: '일본', other: '그 밖' };

/**
 * 토론 소재(synkbrief 롱폼 라디오) → 줄 사실들(여섯까지). 갈래마다 한 줄로 모으고 주소는 그 갈래의 첫 주소다.
 * 근거마다의 주소와 발표일은 내보내기 md에 다 있다.
 */
export function 토론줄(d) {
  if (!d || typeof d !== 'object') return [];
  const out = [];
  const 안건 = 한줄(d.motion, 300);
  if (안건) out.push({ label: '토론 안건', value: 안건 });
  const 묶음 = [
    ['핵심 사실', d.keyFacts, (x) => (x.date ? `${x.text} (${x.date} 발표)` : x.text)],
    ['정책 비교', d.policy, (x) => (나라말[x.where] ? `${나라말[x.where]}: ${x.text}` : x.text)],
    ['입장 A(속도와 도입)', d.sideA, (x) => x.text],
    ['입장 B(신중과 보호)', d.sideB, (x) => x.text],
  ];
  for (const [label, list, 글] of 묶음) {
    const 쓸것 = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.text === 'string' && x.text);
    const value = 한줄(쓸것.map(글).join(' / '), 300);
    if (!value) continue;
    const source = 쓸것.map((x) => 링크(x.url)).find(Boolean);
    out.push({ label, value, ...(source ? { source } : {}) });
  }
  if (적합이름[d.fit]) out.push({ label: '토론 적합', value: 한줄(d.fitWhy ? `${적합이름[d.fit]}. ${d.fitWhy}` : 적합이름[d.fit], 300) });
  return out;
}

const 미디어말 = { video: '영상', gif: 'GIF', image: '그림' };
/** 영상 조립용 화면 자료 → 줄 사실 하나(무슨 화면인지와 출처를 모으고, 주소는 첫 자료). 없으면 빈 배열. */
export function 화면자료줄(list) {
  const 쓸것 = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.label === 'string' && m.label);
  const value = 한줄(쓸것.map((m) => `${미디어말[m.type] || '자료'}: ${m.label}${m.sourceName ? ` (${m.sourceName})` : ''}`).join(' / '), 300);
  if (!value) return [];
  const source = 쓸것.map((m) => 링크(m.url)).find(Boolean);
  return [{ label: '화면 자료', value, ...(source ? { source } : {}) }];
}

/**
 * 워크스페이스가 받는 링크만 남긴다(collectedLink: http · https, 1000자, 사용자 이름 · 암호 없음, 제어 문자 없음).
 * 줄 하나의 링크가 틀리면 판 전체가 400으로 거절되므로, 받지 않을 링크는 여기서 뺀다.
 */
export function 링크(u) {
  if (typeof u !== 'string' || !u || u.length > 1000 || /[\u0000-\u001f\u007f]/.test(u) || !u.isWellFormed()) return null;
  try {
    const p = new URL(u);
    return (p.protocol === 'http:' || p.protocol === 'https:') && p.hostname && !p.username && !p.password ? u : null;
  } catch { return null; }
}

/**
 * 합친 카드에 서로 다른 줄의 판단이 엇갈려 있고(선별 판단반영의 decisionConflict) 그 뒤로 사람이 이 줄에서 다시 고르지 않았으면
 * 화면에 띄울 글. 없으면 null.
 */
export function 판단엇갈림글(card) {
  const x = card.decisionConflict;
  if (!x || !Array.isArray(x.others) || !x.others.length) return null;
  if (Date.parse(card.decision?.decidedAt || '') > Date.parse(x.at || '')) return null;
  const 다른 = x.others.map((o) => `「${o.status}」${o.note ? `(메모: ${o.note})` : ''}`).join(', ');
  return 한줄(`같은 공고로 보여 한 줄로 모았는데, 따로 고르신 판단이 서로 달라요. 이 줄에서 맞는 판단을 다시 골라 주세요. 다른 판단: ${다른}`, 300);
}

const 기계시각 = /(?<![\w-])(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?(?![\w:.])/g;
/**
 * 화면에 보일 글에서 기계식 시각(2026-12-04T23:59+09:00)을 사람이 읽는 꼴로 바꾼다. 카드의 값은 바꾸지 않는다.
 * 한국 시각이나 시간대가 없는 것은 「2026-12-04 23:59」, 다른 시간대는 한국 시각으로 옮겨 「한국 시각 2026-12-01 01:10」.
 */
export function 읽는시각(글) {
  if (typeof 글 !== 'string') return 글;
  return 글.replace(기계시각, (다, 날, 때, 대) => {
    if (!대 || /^\+09:?00$/.test(대)) return `${날} ${때}`;
    const t = Date.parse(다);
    return Number.isFinite(t) ? `한국 시각 ${서울날(t)} ${서울때(t)}` : `${날} ${때}`;
  });
}

const 줄주소 = (card) => 링크(card.officialUrl) || 링크(card.url) || (card.facts || []).map((f) => 링크(f.sourceUrl)).find(Boolean) || null;

/** 카드 → 워크스페이스 줄. 주소가 하나도 없으면(줄에 url이 필수라) null. */
export function 줄만들기(card) {
  const url = 줄주소(card);
  if (!url) return null;
  // 토론 줄과 화면 자료 줄은 자리를 먼저 잡아 둔다(줄 사실 16개 한도에서 라디오 카드의 사실이 많아도 잘리지 않게).
  const 토론 = [...토론줄(card.debate), ...화면자료줄(card.mediaRefs)];
  const facts = [];
  const 더하기 = (f) => { if (facts.length < 16 - 토론.length) facts.push(f); };
  if (card.organizer) 더하기({ label: 주최이름[card.section], value: 한줄(card.organizer, 300) });
  if (card.round) 더하기({ label: '회차', value: 한줄(card.round, 300) });
  const 엇갈림 = 판단엇갈림글(card);
  if (엇갈림) 더하기({ label: '확인 필요', value: 엇갈림 });
  for (const l of card.labels || []) 더하기({ label: '확인 필요', value: 한줄(l, 300) });
  const 순서 = 앞사실[card.section] || [];
  const 사실들 = [...(card.facts || [])].sort((a, b) => (순서.includes(a.name) ? 순서.indexOf(a.name) : 99) - (순서.includes(b.name) ? 순서.indexOf(b.name) : 99));
  const 자격 = 자격이름[card.section], 자격칸 = 자격 || '응모 자격';
  let 자격보임 = false; // 값도 근거도 없는 빈 자격 사실은 줄에 실리지 않으므로 eligibility 줄을 대신 싣는다(12-18 GB4)
  for (const f of 사실들) {
    const source = 링크(f.sourceUrl);
    let value = 한줄(읽는시각(f.value), 300) ?? (source ? '' : null), 채움 = false;
    // 근거 주소만 있고 값이 빈 자격 사실은 카드의 eligibility 글로 채운다 — 빈 줄 하나 때문에 지원 자격이 숨지 않게(12-18 수집 서버 검수 b GB9).
    // 채운 글은 그 근거에서 읽은 글이 아니므로 근거 주소와 확인 결과를 붙이지 않는다(수집 서버 c 검수 GC3).
    if (f.name === 자격칸 && !value && card.eligibility) { const 글 = 한줄(읽는시각(card.eligibility), 300); if (글) { value = 글; 채움 = true; } }
    if (value == null) continue;
    const 근거 = 채움 ? null : source;
    더하기({ label: 한줄(보이는이름표[card.section]?.[f.name] || f.name, 40) || '사실', value, ...(근거 ? { source: 근거 } : {}), ...(근거 && 결과들.has(f.check) ? { check: f.check } : {}) });
    if (f.name === 자격칸) 자격보임 = true;
  }
  if (card.eligibility && !자격보임) 더하기({ label: 자격 || '대상', value: 한줄(읽는시각(card.eligibility), 300) });
  facts.push(...토론);
  const screen = card.screen
    ? { status: card.screen.status, reason: 한줄(card.screen.reason, 200) || '', by: 한줄(card.screen.by, 40) || '', at: card.screen.at }
    : { status: 'pending', reason: '', by: '', at: card.changedAt || card.firstSeenAt };
  const 다른곳 = [...new Set((card.sources || []).map((s) => 링크(s.url)).filter((u) => u && u !== url))];
  const row = {
    id: card.id, title: card.title, url, source: 한줄(사이트(url), 80) || '', collectedAt: 서울날(Date.parse(card.lastSeenAt)), firstSeenAt: 서울날(Date.parse(card.firstSeenAt)),
    facts, readme: null, take: { where: '', how: '', gain: 여러줄(card.whyUs, 600) || '', cost: '', risk: '' }, reviewers: [], localPath: '',
    ...(card.summary ? { summary: 여러줄(card.summary, 600) } : {}),
    foundBy: [...new Set((card.foundBy || []).map((w) => 누가이름[w] || w))].slice(0, 4),
    ...(card.deadline ? { deadline: card.deadline } : {}),
    screen,
  };
  if (다른곳.length) row.group = { count: Math.min(다른곳.length, 99), others: 다른곳.slice(0, 5).map((u) => ({ url: u, source: 한줄(사이트(u), 80) || '' })) };
  return row;
}

const 시각 = (v) => Date.parse(v || 0) || 0;

/** 견주는 제목 꼴: 자격 확인(tools/lib/contest-eligibility.cjs의 정규)과 같은 셈이다. 한쪽만 고치면 맞지 않는다(시험이 둘을 견준다). */
export const 견줄제목 = (t) => String(t || '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
export const 못냄꼴 = 'synk-contest-ineligible/v1';
export const 기본못냄자리 = () => process.env.SYNK_CONTEST_INELIGIBLE || '/srv/synk-ops/contest-share/자격안됨.json';
/**
 * 자동화 서버의 자격 확인이 공고 글을 근거로 「신청할 수 없다」고 본 공고를 읽는다(2026-12-25) → { 제목: Map, 조각: [] }.
 * 자격 확인은 원문을 읽고 답하는데 그 결과가 이 화면에 오는 길이 없어, 이미 못 내는 것으로 확인한 공고가 통과로 남아 있었다.
 * 파일이 없거나 꼴이 틀리면 빈 목록이다(자격 확인이 멈춰도 화면은 그대로 나가게).
 */
export function 못냄읽기(file = 기본못냄자리()) {
  const out = { 제목: new Map(), 조각: [] };
  let v;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return out; }
  if (v?.schema !== 못냄꼴 || !Array.isArray(v.items)) return out;
  for (const x of v.items) {
    const [제목, at] = [x?.title, x?.checkedAt].every((v) => typeof v === 'string') ? [견줄제목(x.title), Date.parse(x.checkedAt)] : [];
    if (!제목 || !at) continue;
    if (x.manual === true) {
      if (제목.length >= 4) out.조각.push([제목, { reason: '직접 확인해서 뺀 공고예요.', at: new Date(at).toISOString() }]);
      continue;
    }
    const quote = 한줄(x.quote, 150);
    if (quote) out.제목.set(제목, { reason: `신청할 수 없는 공고예요. 공고 글: 「${quote}」`, at: new Date(at).toISOString() });
  }
  return out;
}

/** 이 제목이 못 내는 공고인가 → { reason, at } | null. 제목 전체가 같을 때만 맞춘다(앞부분만 같은 다른 부문을 숨기지 않게). 사람이 뺀 것은 적어 둔 제목 조각이 들어 있으면 맞는다. */
export function 못냄찾기(못냄, title) {
  if (!못냄) return null;
  const 제목 = 견줄제목(title);
  if (!제목) return null;
  return 못냄.조각.find(([조각]) => 제목.includes(조각))?.[1] || 못냄.제목.get(제목) || null;
}
// 워크스페이스 줄 id 꼴(collected.mjs itemId: 200자 한 줄, 빈칸만은 안 됨, 제어 문자 · 짝 없는 대리 문자 없음).
const 줄id인가 = (v) => typeof v === 'string' && v.length <= 200 && Boolean(v.trim()) && !/[\u0000-\u0008\u000a-\u001f\u007f]/.test(v) && v.isWellFormed();

/**
 * 칸의 카드들 → { rows, contentHash }. 못냄(못냄읽기)에 든 공모는 화면에만 걸러짐으로 보인다. 카드에 적힌 판정은 바꾸지 않아
 * 자격 확인이 답을 바꾸면 저절로 돌아오고, 사람이 고른 카드는 그대로 둔다. 걸러진 때는 자격 확인과 판정 가운데 늦은 쪽으로 적는다.
 * 자격 확인 때만 적으면 한 달 전에 뺀 공고가 오늘 다시 들어왔을 때 걸러짐을 보이는 이레를 넘겨, 까닭도 없이 사라진다.
 */
export function 판만들기(cards, { now, 못냄 = null }) {
  const 오늘 = 서울날(now);
  const 판단전 = [], 판단함 = [], 걸러짐 = [], 지남 = [];
  for (const 원본 of cards.filter(줄주소)) {
    const 막힘 = 못냄 && 원본.section === 'contest' && !원본.decision && !['filtered', 'expired'].includes(원본.screen?.status) ? 못냄찾기(못냄, 원본.title) : null;
    const c = 막힘 ? { ...원본, screen: { status: 'filtered', reason: 막힘.reason, by: '자격 확인',
      at: new Date(Math.max(...[막힘.at, 원본.screen?.at, 원본.firstSeenAt].map(시각))).toISOString() } } : 원본;
    const st = c.screen?.status || 'pending';
    if (c.decision) 판단함.push(c);
    else if (st === 'filtered') { if (now - 시각(c.screen.at) <= 판한도.filteredDays * 하루) 걸러짐.push(c); }
    else if (st === 'expired') { if (now - 시각(c.screen.at) <= 판한도.expiredDays * 하루) 지남.push(c); }
    else 판단전.push(c);
  }
  const 앞뒤 = (c) => (c.deadline && c.deadline >= 오늘 ? 0 : c.deadline ? 2 : 1);
  판단전.sort((a, b) => 앞뒤(a) - 앞뒤(b)
    || (앞뒤(a) === 0 ? a.deadline.localeCompare(b.deadline) : 앞뒤(a) === 2 ? b.deadline.localeCompare(a.deadline) : 시각(b.changedAt) - 시각(a.changedAt))
    || a.id.localeCompare(b.id));
  // 사람이 판단한 카드는 지워지지 않는다. 「안 씀」으로 치운 것과 마감이 지난 것까지 자리를 다 주면 치울수록 새 공고가 줄어 끝내 한 줄도 뜨지 않는다.
  // 그래서 아직 쓸 것을 앞에 두고 자리도 백 줄까지만 먼저 뗀다(12-25 검수).
  const 치운것 = (c) => c.decision.status === '안 씀' || 앞뒤(c) === 2;
  판단함.sort((a, b) => 치운것(a) - 치운것(b) || 시각(b.decision.decidedAt) - 시각(a.decision.decidedAt) || a.id.localeCompare(b.id));
  // 자격 확인이 뺀 것을 앞에 둔다. 통과로 보이던 공고라, 다시 심사가 하루 이백 장씩 거르는 동안에도 왜 빠졌는지 볼 수 있어야 한다.
  걸러짐.sort((a, b) => (b.screen.by === '자격 확인') - (a.screen.by === '자격 확인') || 시각(b.screen.at) - 시각(a.screen.at) || a.id.localeCompare(b.id));
  지남.sort((a, b) => 시각(b.screen.at) - 시각(a.screen.at) || a.id.localeCompare(b.id));
  // 마감이 지난 판단 전 카드는 사람이 판단한 카드 뒤에 둔다: 120일 청소 전까지 쌓이는 지난 줄이 300줄을 채워 사람이 고른 줄을 밀어내지 않게.
  const 지난판단전 = 판단전.filter((c) => 앞뒤(c) === 2), 앞판단전 = 판단전.filter((c) => 앞뒤(c) !== 2);
  // 열린 공모만 육백 장이 넘어(12-25) 고른 공고는 다음 판에서 사라지고, 빠진 공고의 까닭은 한 줄도 보이지 않았다. 그래서 줄 수와 용량을 이 둘이 먼저
  // 얻고, 남은 자리를 보이는 차례대로 채운다.
  const 먼저 = [...판단함.slice(0, 판한도.decidedSeats), ...(못냄 ? 걸러짐.slice(0, 판한도.filteredSeats) : [])];
  const 보일차례 = [...앞판단전, ...판단함, ...지난판단전, ...걸러짐.slice(0, 판한도.filtered), ...지남], 줄들 = new Map();
  const 카드id = new Set(cards.map((c) => c.id)), 빌린id = new Set();
  let bytes = 64;
  for (const c of new Set([...먼저, ...보일차례])) {
    if (줄들.size >= 판한도.rows) break;
    const row = 줄만들기(c);
    // 사람 판단이 합쳐서 사라진 카드의 줄 id로 워크스페이스에 저장돼 있으면 그 id로 줄을 낸다(화면은 줄 id로 판단을 찾는다).
    // 다른 카드의 id이거나 이미 쓴 id면 빌리지 않는다(판 안에 같은 id가 둘이면 워크스페이스가 판을 거절한다).
    const 판단id = c.decision?.id;
    if (판단id !== c.id && 줄id인가(판단id) && !카드id.has(판단id) && !빌린id.has(판단id)) { row.id = 판단id; 빌린id.add(판단id); }
    const size = Buffer.byteLength(JSON.stringify(row), 'utf8') + 1;
    if (bytes + size > 판한도.bytes) break;
    bytes += size;
    줄들.set(c, row);
  }
  const rows = 보일차례.filter((c) => 줄들.has(c)).map((c) => 줄들.get(c));
  return { rows, contentHash: sha256(JSON.stringify(rows)) };
}
