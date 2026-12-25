'use strict';
// 긴 글에서 첫 문장만 뽑거나 글자 수로 줄인다. 영상 기준과 LAB 교훈이 함께 쓴다.

const 줄임 = (글, n) => { const s = String(글 || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// 할 것 글의 첫 문장 — 괄호 깊이 밖의 마침표나 한국어 서술어(「…다」) 뒤 줄표 · 구분표에서만 끊어
// 보조사(-마다 · -보다 · -에다)나 괄호 조건을 문장 끝으로 잘못 자르지 않는다.
// 첫 문장이 40자 아래로 짧고 줄표(—) 풀이가 이어지면 그 풀이 문장 하나를 붙인다(한도 안일 때만).
function 종결어미(조각) {
  let t = 조각.trimEnd();
  while (t.endsWith(')')) {
    let d = 0, idx = -1;
    for (let j = t.length - 1; j >= 0; j--) {
      if (t[j] === ')') d++;
      else if (t[j] === '(') { d--; if (d === 0) { idx = j; break; } }
    }
    if (idx < 0) break;
    t = t.slice(0, idx).trimEnd();
  }
  if (t.length < 2 || !t.endsWith('다')) return false;
  const 앞 = t.charCodeAt(t.length - 2);
  if (앞 < 0xAC00 || 앞 > 0xD7A3) return false;
  const 종성 = (앞 - 0xAC00) % 28;
  return 종성 === 4 || 종성 === 20 || '없같많적크작좋맞높낮짧길쉽렵싶'.includes(t[t.length - 2]);
}
function 첫문장찾기(s) {
  let 깊이 = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') { 깊이++; continue; }
    if (ch === ')') { if (깊이 > 0) 깊이--; continue; }
    if (깊이 > 0) continue;
    if ((ch === '.' || ch === '?' || ch === '!') && (i === s.length - 1 || /\s/.test(s[i + 1]))) {
      if (i > 0 && /[가-힣)』」"'”’]/.test(s[i - 1])) return { 글: s.slice(0, i + 1).trimEnd(), 끝: i + 1, 줄표: false };
    }
    if (/\s/.test(ch)) {
      const 앞 = s.slice(0, i);
      const 뒤 = s.slice(i);
      const m줄표 = /^\s+—\s+/.exec(뒤);
      if (m줄표 && 종결어미(앞)) return { 글: 앞.trimEnd(), 끝: i + m줄표[0].length, 줄표: true };
      const m구분 = /^\s+(?:·|✓|❌)\s+/.exec(뒤);
      if (m구분 && 종결어미(앞)) return { 글: 앞.trimEnd(), 끝: i + m구분[0].length, 줄표: false };
    }
  }
  return { 글: s, 끝: s.length, 줄표: false };
}
function 첫문장정리(글, n) {
  const s = String(글 || '').replace(/\s+/g, ' ').trim();
  const 한도 = Math.round(n * 1.3);
  const m = 첫문장찾기(s);
  let 첫 = m.글;
  if (m.줄표 && 첫.length < 40) {
    const 둘 = 첫문장찾기(s.slice(m.끝));
    if (둘.글 && 첫.length + 3 + 둘.글.length <= 한도) 첫 = `${첫} — ${둘.글}`;
  }
  return 첫.length <= 한도 ? 첫 : 줄임(첫, n);
}

module.exports = { 줄임, 첫문장정리 };
