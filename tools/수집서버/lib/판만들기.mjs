// 판 만들기(설계 6-8): 칸의 카드를 워크스페이스 줄(버전 2 판)로 바꾸고 300줄 · 1.5MB 안으로 자른다.
// 자르는 순서: 판단 전 · 통과 카드(마감 가까운 순, 없으면 새것) → 판단한 카드 → 걸러짐(7일, 100줄까지) → 지남(30일).
// 줄 칸은 COLLECTED.md 1판 칸(take 다섯 칸 필수, 수집 카드의 whyUs를 gain에) + 2판 칸(summary · foundBy · deadline · screen · group, 사실마다 source · check).
import { sha256, 한줄, 여러줄, 서울날, 누가이름, 하루 } from './바탕.mjs';
import { 사이트 } from './근거확인.mjs';

export const 판한도 = Object.freeze({ rows: 300, bytes: 1_450_000, filtered: 100, filteredDays: 7, expiredDays: 30 });
const 앞사실 = { contest: ['마감', 'AI 조항', '응모 자격', '제출물'], info: ['갈래'], content: [], benchmark: [] };
const 주최이름 = { contest: '주최', content: '브랜드', info: '기관', benchmark: '계정 · 회사' };
const 결과들 = new Set(['확인됨', '인용 없음', '열리지 않음', '확인 못 함']);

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

/** 카드 → 워크스페이스 줄. 주소가 하나도 없으면(줄에 url이 필수라) null. */
export function 줄만들기(card) {
  const url = 링크(card.officialUrl) || 링크(card.url) || (card.facts || []).map((f) => 링크(f.sourceUrl)).find(Boolean) || null;
  if (!url) return null;
  const facts = [];
  const 더하기 = (f) => { if (facts.length < 16) facts.push(f); };
  if (card.organizer) 더하기({ label: 주최이름[card.section], value: 한줄(card.organizer, 300) });
  if (card.round) 더하기({ label: '회차', value: 한줄(card.round, 300) });
  for (const l of card.labels || []) 더하기({ label: '확인 필요', value: 한줄(l, 300) });
  const 순서 = 앞사실[card.section] || [];
  const 사실들 = [...(card.facts || [])].sort((a, b) => (순서.includes(a.name) ? 순서.indexOf(a.name) : 99) - (순서.includes(b.name) ? 순서.indexOf(b.name) : 99));
  for (const f of 사실들) {
    const source = 링크(f.sourceUrl);
    const value = 한줄(f.value, 300) ?? (source ? '' : null);
    if (value == null) continue;
    더하기({ label: 한줄(f.name, 40) || '사실', value, ...(source ? { source } : {}), ...(source && 결과들.has(f.check) ? { check: f.check } : {}) });
  }
  if (card.eligibility && !card.facts?.some((f) => f.name === '응모 자격')) 더하기({ label: card.section === 'contest' ? '응모 자격' : '대상', value: 한줄(card.eligibility, 300) });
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
// 워크스페이스 줄 id 꼴(collected.mjs itemId: 200자 한 줄, 빈칸만은 안 됨, 제어 문자 · 짝 없는 대리 문자 없음).
const 줄id인가 = (v) => typeof v === 'string' && v.length <= 200 && Boolean(v.trim()) && !/[\u0000-\u0008\u000a-\u001f\u007f]/.test(v) && v.isWellFormed();

/** 칸의 카드들 → { rows, contentHash }. */
export function 판만들기(cards, { now }) {
  const 오늘 = 서울날(now);
  const 판단전 = [], 판단함 = [], 걸러짐 = [], 지남 = [];
  for (const c of cards) {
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
  판단함.sort((a, b) => 시각(b.decision.decidedAt) - 시각(a.decision.decidedAt) || a.id.localeCompare(b.id));
  걸러짐.sort((a, b) => 시각(b.screen.at) - 시각(a.screen.at) || a.id.localeCompare(b.id));
  지남.sort((a, b) => 시각(b.screen.at) - 시각(a.screen.at) || a.id.localeCompare(b.id));
  const rows = [];
  const 카드id = new Set(cards.map((c) => c.id)), 빌린id = new Set();
  let bytes = 64;
  for (const c of [...판단전, ...판단함, ...걸러짐.slice(0, 판한도.filtered), ...지남]) {
    if (rows.length >= 판한도.rows) break;
    const row = 줄만들기(c);
    if (!row) continue;
    // 사람 판단이 합쳐서 사라진 카드의 줄 id로 워크스페이스에 저장돼 있으면 그 id로 줄을 낸다(화면은 줄 id로 판단을 찾는다).
    // 다른 카드의 id이거나 이미 쓴 id면 빌리지 않는다(판 안에 같은 id가 둘이면 워크스페이스가 판을 거절한다).
    const 판단id = c.decision?.id;
    if (판단id !== c.id && 줄id인가(판단id) && !카드id.has(판단id) && !빌린id.has(판단id)) { row.id = 판단id; 빌린id.add(판단id); }
    const size = Buffer.byteLength(JSON.stringify(row), 'utf8') + 1;
    if (bytes + size > 판한도.bytes) break;
    bytes += size;
    rows.push(row);
  }
  return { rows, contentHash: sha256(JSON.stringify(rows)) };
}
