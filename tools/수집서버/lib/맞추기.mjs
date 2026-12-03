// 맞추기(설계 6-6 · 6-7 1): 원문의 카드를 칸별 카드 파일에 합친다. id는 처음 본 카드의 것을 남기고,
// 사라지는 id와 열쇠는 aliases.json에 적어 같은 공고가 다시 들어와도 처음 카드에 붙는다(「안 씀」이 끊기지 않는다).
// 다만 사람 판단이 사라질 쪽에만 붙어 있으면 그쪽 id를 남긴다 — 워크스페이스는 줄 id로 판단을 맞추기 때문이다(3판).
// 사람 판단이 둘 다 붙은 카드끼리는 합치지 않는다(합치면 한쪽 판단이 화면에서 떨어진다).
// 공모의 합침은 같은 공식 주소와 회차 열쇠, 또는 grok-contests.cjs의 동일공고로 코드가 한다. 제목이 비슷한 것은 AI 판정에만 보인다.
// 회차 번호(제N회)가 서로 다르게 적힌 공모는 같은 주소 · 같은 해라도 합치지 않는다. 한쪽만 번호를 적었으면 합친다.
import { createRequire } from 'node:module';
import { sha256, iso } from './바탕.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

const 출처한도 = 20;
const 사실한도 = 16;

const 서수 = /제\s*(\d{1,3})\s*(?:회|기|차)|(\d{1,3})(?:st|nd|rd|th)\b/i;

/** 회차 바탕: 회차 글의 연도 → 마감 연도 → 회차 글의 「제N회」 → 회차 글 그대로(비교 꼴). 없으면 ''. 동일공고가 견주는 회차다. */
function 회차바탕(card) {
  const round = card.round || '';
  const 연도 = /(?<!\d)(20\d{2})(?!\d)/.exec(round)?.[1] || /^(20\d{2})-/.exec(card.deadline || '')?.[1];
  if (연도) return 'y' + 연도;
  const 차 = 서수.exec(round);
  if (차) return 'n' + Number(차[1] || 차[2]);
  const 글 = 그록.비교글(round, 80);
  return 글 ? 't' + 글 : '';
}

/** 회차 번호(「제N회 · 제N기 · 제N차」, 영문 서수): 회차 글, 없으면 제목에서. 없으면 ''. */
export function 회차번호(card) {
  const 차 = 서수.exec(card.round || '') || 서수.exec(card.title || '');
  return 차 ? String(Number(차[1] || 차[2])) : '';
}

/** 회차 열쇠: 회차 바탕에 회차 번호를 붙인다(같은 주소를 해 안에서 다시 쓰는 「2026 제1회 · 제2회」를 가른다). 없으면 ''. */
export function 회차열쇠(card) {
  const 바탕 = 회차바탕(card), n = 회차번호(card);
  return !n || 바탕 === 'n' + n ? 바탕 : 바탕 + 'n' + n;
}

const 열쇠번호 = /\|(?:y\d{4})?n(\d{1,3})$/;
/** 번호를 뗀 공모 열쇠(…|y2026n1 → …|y2026). 번호가 없으면 그대로. */
const 번호뺀열쇠 = (k) => k.replace(/(\|(?:y\d{4})?)n\d{1,3}$/, '$1');
/** 카드에 적힌 회차 번호들(열쇠 · 회차 글 · 제목). 합친 카드는 열쇠에 번호가 남는다. */
function 번호들(card) {
  const s = new Set();
  for (const k of card.keys || 열쇠들(card)) { const m = 열쇠번호.exec(k); if (m) s.add(m[1]); }
  const n = 회차번호(card);
  if (n) s.add(n);
  return s;
}
/** 두 쪽 모두 번호가 있는데 겹치는 번호가 없으면 다른 회차다. */
const 번호다름 = (a, b) => a.size > 0 && b.size > 0 && ![...a].some((n) => b.has(n));

/** 카드의 합침 열쇠들(앞이 주 열쇠). */
export function 열쇠들(card) {
  const 칸 = card.section;
  const 주소들 = [...new Set((칸 === 'contest' ? [card.officialUrl, card.url] : [card.url, card.officialUrl]).filter(Boolean))];
  if (칸 === 'contest') {
    const rk = 회차열쇠(card);
    if (주소들.length) return 주소들.map((u) => `contest|${u}|${rk}`);
    return [`contest|t:${그록.비교글(card.title, 200)}|${그록.비교글(card.organizer || '', 80)}|${rk}`];
  }
  if (칸 === 'content') return [`content|${그록.비교글(card.organizer || '', 80)}|${그록.비교글(card.title, 200)}`];
  if (주소들.length) return 주소들.map((u) => `${칸}|${u}`);
  return [`${칸}|t:${그록.비교글(card.title, 200)}`];
}

export const 아이디 = (칸, 열쇠) => `${칸}:${sha256(열쇠).slice(0, 24)}`;

/** 별칭을 끝까지 따라간다(없으면 그대로). */
export function 따라가기(aliases, x) {
  let cur = x;
  const seen = new Set();
  while (Object.hasOwn(aliases, cur) && aliases[cur] !== cur && !seen.has(cur)) { seen.add(cur); cur = aliases[cur]; }
  return cur;
}

/** 「마감이나 내용이 바뀌었으면 새로 보인다」를 재는 해시(요약 · 문장은 도구마다 달라서 넣지 않는다). */
export function 내용해시(card) {
  const facts = (card.facts || []).map((f) => [f.name, f.value]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return sha256(JSON.stringify([card.deadline, card.aiClause, card.officialUrl, card.eligibility, facts])).slice(0, 16);
}

const 사실값 = (card, 이름) => card.facts?.find((f) => f.name === 이름)?.value || '';

/** 동일공고가 읽는 꼴(grok-contests 기존공고와 같은 칸). edition에는 회차 바탕을 넣는다(연도 표기가 달라도 같은 회차면 같게, 회차 번호는 합치기가 따로 견준다). */
export function 동일공고꼴(card) {
  return {
    title: card.title, organizer: card.organizer || '', edition: 회차바탕(card), noticeId: 사실값(card, '공고번호'),
    officialUrl: card.officialUrl || '', discoveryUrl: card.url || '', urls: (card.sources || []).map((s) => s.url),
  };
}

function 출처들(c, who) {
  return [...new Set([c.url, c.officialUrl].filter(Boolean))].map((url) => ({ url, who }));
}
const 새사실 = (f) => ({ name: f.name, value: f.value, sourceUrl: f.sourceUrl, quote: f.quote, check: null, checkedAt: null, checkedUrl: null, tries: 0 });

function 새카드(c, { id, keys, who, at }) {
  const card = {
    id, section: c.section, keys: [...keys], title: c.title, url: c.url, officialUrl: c.officialUrl, organizer: c.organizer, round: c.round,
    summary: c.summary, facts: c.facts.slice(0, 사실한도).map(새사실), deadline: c.deadline, eligibility: c.eligibility, aiClause: c.aiClause, whyUs: c.whyUs,
    foundBy: [who], sources: 출처들(c, who), firstSeenAt: at, lastSeenAt: at, changedAt: at, contentSha: null,
    screen: null, judgedSha: null, batch: null, decision: null, labels: [], seen: 1,
  };
  card.contentSha = 내용해시(card);
  return card;
}

function 출처더하기(card, list) {
  for (const s of list) if (card.sources.length < 출처한도 && !card.sources.some((x) => x.url === s.url)) card.sources.push(s);
}

/** 들어온 카드를 있는 카드에 붙인다 → 내용이 바뀌었나. 빈칸만 채우고, 마감 · AI 조항 · 사실 값은 새것을 따른다. */
function 들어온것붙이기(kept, c, { who, at }) {
  for (const k of ['url', 'officialUrl', 'organizer', 'round', 'summary', 'eligibility', 'whyUs']) if (kept[k] == null && c[k] != null) kept[k] = c[k];
  if (c.deadline) kept.deadline = c.deadline;
  if (c.aiClause && (c.aiClause !== 'unconfirmed' || !kept.aiClause)) kept.aiClause = c.aiClause;
  for (const f of c.facts) {
    const i = kept.facts.findIndex((x) => x.name === f.name);
    if (i < 0) { if (kept.facts.length < 사실한도) kept.facts.push(새사실(f)); continue; }
    const old = kept.facts[i];
    if (f.value != null && f.value !== old.value) kept.facts[i] = 새사실(f);
    // 값이 같아도 앞 근거가 확인되지 않았고 새 주소나 인용이 오면 새 근거로 바꿔 다시 확인한다(확인된 근거는 그대로 둔다).
    else if (f.sourceUrl && old.check !== '확인됨' && (f.sourceUrl !== old.sourceUrl || (f.quote ?? null) !== (old.quote ?? null))) kept.facts[i] = 새사실({ ...f, value: f.value ?? old.value });
  }
  if (!kept.foundBy.includes(who)) kept.foundBy.push(who);
  출처더하기(kept, 출처들(c, who));
  kept.lastSeenAt = at;
  kept.seen = (kept.seen || 1) + 1;
  const sha = 내용해시(kept);
  if (sha === kept.contentSha) return false;
  kept.contentSha = sha;
  kept.changedAt = at;
  return true;
}

/** 있는 카드 둘을 합친다(gone → kept). */
function 카드붙이기(kept, gone) {
  for (const k of ['url', 'officialUrl', 'organizer', 'round', 'summary', 'deadline', 'eligibility', 'aiClause', 'whyUs']) if (kept[k] == null && gone[k] != null) kept[k] = gone[k];
  for (const f of gone.facts) if (!kept.facts.some((x) => x.name === f.name) && kept.facts.length < 사실한도) kept.facts.push(f);
  for (const w of gone.foundBy) if (!kept.foundBy.includes(w)) kept.foundBy.push(w);
  출처더하기(kept, gone.sources);
  for (const k of gone.keys) if (!kept.keys.includes(k)) kept.keys.push(k);
  if (gone.firstSeenAt < kept.firstSeenAt) kept.firstSeenAt = gone.firstSeenAt;
  if (gone.lastSeenAt > kept.lastSeenAt) kept.lastSeenAt = gone.lastSeenAt;
  if (!kept.decision && gone.decision) kept.decision = gone.decision;
  kept.seen = (kept.seen || 1) + (gone.seen || 1);
  kept.contentSha = 내용해시(kept);
}

/**
 * 카드 하나를 합친다 → { id, 새카드, 바뀜 }.
 * 묶음 = { cards: {id: card}(그 칸), aliases: {열쇠|옛 id: id}(모든 칸) }. 판단있음(id)는 사람 판단 사본에 그 id가 있는지다
 * (카드에 붙은 decision도 판단으로 본다).
 */
export function 합치기(묶음, c, { who, now, 판단있음 = () => false }) {
  const { cards, aliases } = 묶음;
  const keys = 열쇠들(c);
  const 공모 = c.section === 'contest';
  const 후보 = new Set(), 열쇠후보 = new Set();
  const 찾기 = (k) => { const id = Object.hasOwn(aliases, k) ? 따라가기(aliases, k) : 아이디(c.section, k); return cards[id] ? id : null; };
  for (const k of keys) { const id = 찾기(k); if (id) { 후보.add(id); 열쇠후보.add(id); } }
  if (공모) {
    // 번호를 뗀 열쇠로도 찾는다 — 한쪽만 회차 번호를 적은 같은 공고를 잇는다(번호가 다르면 아래에서 뺀다).
    for (const k of keys) { const id = 찾기(번호뺀열쇠(k)); if (id) 후보.add(id); }
    const 꼴 = 동일공고꼴(c);
    for (const card of Object.values(cards)) if (!후보.has(card.id) && 그록.동일공고(꼴, 동일공고꼴(card))) 후보.add(card.id);
    const 번호 = 번호들(c);
    for (const id of 후보) if (번호다름(번호, 번호들(cards[id]))) 후보.delete(id);
    // 번호 없는 카드가 회차 번호가 서로 다른 카드 여럿과 맞으면 어느 회차인지 모른다 — 같은 열쇠로 찾은 카드에만 붙인다.
    if (!번호.size && new Set([...후보].flatMap((id) => [...번호들(cards[id])])).size > 1) for (const id of 후보) if (!열쇠후보.has(id)) 후보.delete(id);
  }
  const at = iso(now);
  if (!후보.size) {
    let id = 아이디(c.section, keys[0]);
    if (Object.hasOwn(aliases, id) || cards[id]) id = 아이디(c.section, keys[0] + '#' + at); // 지운 카드 · 남은 카드의 id를 다시 쓰지 않는다
    cards[id] = 새카드(c, { id, keys, who, at });
    for (const k of keys) aliases[k] = id;
    return { id, 새카드: true, 바뀜: true };
  }
  const 판단됨 = (card) => Boolean(card.decision) || 판단있음(card.id);
  const 줄 = [...후보].map((id) => cards[id]).sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt) || a.id.localeCompare(b.id));
  let kept = 줄[0];
  if (!판단됨(kept)) kept = 줄.find(판단됨) || kept;
  const 쌓인번호 = 공모 ? new Set([...번호들(kept), ...번호들(c)]) : new Set();
  let 바뀜 = false;
  for (const card of 줄) {
    if (card === kept) continue;
    if (판단됨(kept) && 판단됨(card)) continue; // 사람 판단이 둘 다 붙었으면 합치지 않는다(어느 판단도 화면에서 떨어지지 않게)
    const 그번호 = 공모 ? 번호들(card) : new Set();
    if (번호다름(쌓인번호, 그번호)) continue; // 서로 다른 회차를 한 카드로 묶지 않는다
    for (const n of 그번호) 쌓인번호.add(n);
    카드붙이기(kept, card);
    delete cards[card.id];
    aliases[card.id] = kept.id;
    for (const k of card.keys) aliases[k] = kept.id;
    바뀜 = true;
  }
  if (들어온것붙이기(kept, c, { who, at })) 바뀜 = true;
  for (const k of [...keys, ...열쇠들(kept)]) { if (!kept.keys.includes(k)) kept.keys.push(k); aliases[k] = kept.id; }
  return { id: kept.id, 새카드: false, 바뀜 };
}
