'use strict';
// 게시 성과 장부(JSONL) 시간순 병합 — 서버(작업.mjs post-perf)와 PC(받기.cjs)가 같이 쓴다.
// 게시성과.js는 (게시물, 판정 시점)마다 「장부의 마지막 줄」을 채택하므로, 더 오래된 줄이 뒤에 붙으면 최신 판정을 덮는다(GPT GA5).
// 그래서 기존 줄의 순서는 그대로 두고, 새 줄은 자기 시각보다 늦은 기존 줄들 앞에 끼워 넣는다(같은 줄은 한 번만).

const 시각칸 = ['at', 'recordedAt', 'checkedAt'];

/** JSONL 한 줄의 시각(ms). 읽을 수 없으면 null. */
function 줄시각(line) {
  let v;
  try { v = JSON.parse(line); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  for (const k of 시각칸) {
    const t = Date.parse(v[k] || '');
    if (Number.isFinite(t)) return t;
  }
  return null;
}

/**
 * 같은 판정을 가리키는 열쇠. 게시성과.js는 판정 줄을 `post|point`마다, 다른 줄(화면 · 게시연결)은 게시물마다 마지막 줄을 쓴다.
 * 열쇠를 못 만들면 null.
 */
function 줄열쇠(line) {
  let v;
  try { v = JSON.parse(line); } catch { return null; }
  if (!v || typeof v !== 'object' || typeof v.kind !== 'string' || typeof v.post !== 'string') return null;
  return v.kind === '판정' ? `판정|${v.post}|${v.point ?? ''}` : `${v.kind}|${v.post}`;
}

const 줄들 = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/**
 * 기존 줄(배열) + 더할 줄(배열) → { 줄, 더함 }. 기존 순서는 바꾸지 않는다.
 * 더할 줄은 시각순으로, 각 줄을 「그 줄보다 늦은 시각의 기존 줄」 앞에 둔다. 시각이 없는 줄은 끝에 붙는다.
 */
function 시간순병합(기존, 더할) {
  const 본 = new Set();
  const out = [];
  let carry = -Infinity;
  // 기존 줄의 완전 중복은 「마지막 출현」을 남긴다(GPT GA8): [A, B, A]의 승자는 끝의 A이므로, 앞의 A를 걷어야 판정이 B로 바뀌지 않는다.
  const 남길 = [];
  for (let i = 기존.length - 1; i >= 0; i -= 1) {
    if (본.has(기존[i])) continue;
    본.add(기존[i]);
    남길.push(기존[i]);
  }
  남길.reverse();
  for (const l of 남길) {
    const t = 줄시각(l);
    if (t !== null) carry = t;
    out.push({ l, t: t === null ? carry : t, k: 줄열쇠(l) });
  }
  const adds = [];
  for (const l of 더할) {
    if (본.has(l)) continue;
    본.add(l);
    const t = 줄시각(l);
    adds.push({ l, t: t === null ? Infinity : t, i: adds.length, k: 줄열쇠(l) });
  }
  adds.sort((a, b) => (a.t === b.t ? a.i - b.i : a.t < b.t ? -1 : 1));
  for (const a of adds) {
    let i = out.length;
    while (i > 0 && out[i - 1].t > a.t) i -= 1;
    // 기존 장부가 시각순이 아니어도(예: [A 10:00, B 08:00] + A 09:00) 같은 열쇠의 더 늦은 줄 가운데 가장 앞선 줄 앞에 둔다(GPT GB9).
    // 그래서 같은 판정의 마지막 줄은 늘 가장 늦은 시각의 줄이다(기존 순서가 그랬다면).
    if (a.k) {
      const j = out.findIndex((r) => r.k === a.k && r.t > a.t);
      if (j >= 0 && j < i) i = j;
    }
    out.splice(i, 0, { l: a.l, t: a.t, k: a.k });
  }
  return { 줄: out.map((r) => r.l), 더함: adds.length };
}

/** 글(JSONL) 둘을 합친다 → { 글, 더함 } */
function 글병합(기존글, 더할글) {
  const r = 시간순병합(줄들(기존글), 줄들(더할글));
  return { 글: r.줄.length ? r.줄.join('\n') + '\n' : '', 더함: r.더함 };
}

module.exports = { 줄시각, 줄열쇠, 시간순병합, 글병합, 줄들 };
