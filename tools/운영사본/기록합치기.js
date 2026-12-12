'use strict';
/**
 * 기록 합치기 — 운영 사본 따라가기가 줄 단위 3방향으로 못 합친 기록 파일을 그 기록의 모양대로 합친다(2026-11-29).
 *
 * 운영 사본은 예약 작업이 쓴 기록(게시결과 · 게시 성과 판정)을 바로 올리는데, 올리지 못한 사이 다른 작업본이 같은 파일을 올리면
 * 따라가기가 「작업본에서 아직 고치는 파일이 origin의 변경과 겹친다」로 통째로 멈췄다. 11-27 23시 게시결과 세 파일이 그렇게 걸린 뒤
 * 11-28 00:13 다른 사본이 운영 사본의 판정 파일을 대신 올려 겹침이 72개로 늘었고, 운영 사본은 47시간 동안 138커밋 뒤에서 옛 코드로 돌았다.
 * 그래서 tools/운영사본.js 갱신이 따라가기에 이 함수를 넘긴다. 따라가기는 줄 단위 합치기가 실패한 경로에서만 부른다.
 *
 *   합치기(경로, { 바탕, 내, 원격 }, { 형제 }) → null(규칙 없음 — 지금처럼 멈춘다) | { 버퍼, 방법 } | { 문제 }
 *   바탕 = 운영 사본 HEAD 판(없으면 null) · 내 = 운영 사본 작업본 · 원격 = 따라갈 origin 판. 모두 Buffer.
 *   형제(같은 편의 다른 경로) → { 바탕, 내, 원격 } | null — 기획.md 판정 묶음이 성과.json과 같은 쪽을 고르게 한다.
 *
 * 규칙(두 판이 같은 칸을 다르게 고쳤을 때만 고른다. 한쪽만 고친 칸은 그쪽, 나머지는 「문제」로 멈춘다):
 * - 편의 게시/게시결과.json — 판 줄을 「계정 · 시각」으로 맞대어 칸마다 3방향. 상태는 더 나아간 쪽(게시됨 > 예약됨 > 승인 대기 > 거는 중).
 *   두 값 가운데 하나라도 이 넷 밖(취소됨 · 보류 · 실패 · 지움 …)이면 고르지 않고 멈춘다. 바탕이 없으면(양쪽이 새로 만든 파일) 빈 판을 바탕으로 본다.
 *   줄 차례는 origin 판을 뼈대로, 운영 사본에만 생긴 줄은 운영 사본에서 바로 앞 줄 뒤에 둔다. 한쪽이 지운 줄을 다른 쪽이 고쳤으면 문제.
 * - 편의 게시/성과.json의 「자동판정」, 기획.md의 판정 묶음, docs/마케팅/게시성과.md — tools/게시성과.js가 장부(docs/_ops/게시성과.jsonl)로
 *   다시 만드는 파생물이다. 장부 줄은 따라가기의 장부 덧붙임이 둘 다 지킨다. 자동판정은 다른 판의 게시물 · 시점을 모두 담고 관측이 같거나
 *   늦은 판을, 그런 판이 없으면 origin 판을 고른다. 판정 묶음은 같은 편 성과.json이 고른 쪽, 요약은 origin 판이다. 다음 판정 회차(3시간)가
 *   합친 장부로 다시 만든다.
 * 줄끝은 origin 판을 따른다. 시험: node --test tests/기록합치기.test.js tests/운영사본.test.js
 */
const path = require('node:path');

const 결과경로 = /^docs\/마케팅\/[^/]+\/게시\/게시결과\.json$/;
const 성과경로 = /^docs\/마케팅\/[^/]+\/게시\/성과\.json$/;
const 기획경로 = /^docs\/마케팅\/[^/]+\/기획\.md$/;
const 요약경로 = 'docs/마케팅/게시성과.md';
// tools/lib/게시성과편.js의 BLOCK_START · BLOCK_END와 같은 글(머리 글이 바뀌어도 잡게 앞부분만 본다)
const 묶음시작 = '<!-- 게시성과:시작';
const 묶음끝 = '<!-- 게시성과:끝 -->';

const 같은값 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const 글 = (buf) => (buf === null || buf === undefined ? null : buf.toString('utf8').replace(/^﻿/, ''));
const 줄끝 = (buf) => (buf && buf.includes('\r\n') ? '\r\n' : '\n');
const 줄끝으로 = (s, eol) => Buffer.from(eol === '\r\n' ? s.replace(/\r?\n/g, '\r\n') : s.replace(/\r\n/g, '\n'), 'utf8');
const JSON글 = (값, eol) => 줄끝으로(`${JSON.stringify(값, null, 2)}\n`, eol);

function 읽기JSON(buf, 이름) {
  if (buf === null || buf === undefined) return { 값: null };
  try { return { 값: JSON.parse(글(buf)) }; } catch (e) { return { 문제: `${이름} 판이 JSON이 아니다 — ${e.message}` }; }
}

/** 세 값의 3방향 — 한쪽만 바꿨으면 그쪽. 둘 다 다르게 바꿨으면 {겹침: true} */
function 셋중(b, w, t) {
  if (같은값(w, t)) return { 값: w };
  if (같은값(t, b)) return { 값: w };
  if (같은값(w, b)) return { 값: t };
  return { 겹침: true };
}

// ── 게시결과 ────────────────────────────────────────────────────────────────

// 앞으로만 나아가는 상태. 이 밖의 값(취소됨 · 보류 · 실패 · 지움 · 공개 확인 필요 …)은 사람이 정한 것이라 고르지 않고 멈춘다(Fable 설계 검토 P1-2)
const 상태순위 = { 게시됨: 50, 예약됨: 40, '승인 대기': 30, '거는 중': 20 };
const 순위 = (s) => (Object.prototype.hasOwnProperty.call(상태순위, s) ? 상태순위[s] : null);

// 같은 사실을 두 사본이 따로 적으며 남긴 기록 시각 칸(12-12). 운영 사본 갱신이 게시결과 일곱 파일에서 다른 칸은 같고 「기록시각」만
// 26~48ms 다르다는 까닭으로 멈춰 48커밋 뒤에서 옛 코드로 돌았다. 두 값이 모두 시각으로 읽히면 상태를 고른 쪽의 값을, 상태가 겹치지 않았으면
// 늦은 값을 고른다. 시각으로 읽히지 않으면 지금처럼 멈춘다.
const 기록시각칸 = '기록시각';
const 시각값 = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? Date.parse(v) : NaN);

function 줄합치기(b, w, t, 열쇠) {
  if (같은값(w, t)) return { 줄: w };
  if (!w) return { 줄: t };
  if (!t) return { 줄: w };
  const 기 = b || {};
  const 줄 = {};
  const 고름 = [];
  let 시각겹침 = false, 상태고름 = null;
  // 칸 차례: origin 판 칸 차례 뒤에 운영 사본에만 있는 칸
  for (const k of [...new Set([...Object.keys(t), ...Object.keys(w)])]) {
    const r = 셋중(기[k], w[k], t[k]);
    let v = r.값;
    if (r.겹침 && k === 기록시각칸 && Number.isFinite(시각값(w[k])) && Number.isFinite(시각값(t[k]))) {
      시각겹침 = true;
      v = t[k]; // 자리만 잡아 두고 아래에서 고른다(칸 차례 유지)
    } else if (r.겹침) {
      if (k !== '상태' || 순위(w[k]) === null || 순위(t[k]) === null || 순위(w[k]) === 순위(t[k])) return { 문제: `${열쇠} 줄의 「${k}」 칸을 두 판이 다르게 고쳤다` };
      v = 순위(w[k]) > 순위(t[k]) ? w[k] : t[k];
      상태고름 = v === w[k] ? w : t;
      고름.push(`${열쇠} 상태 ${t[k]}·${w[k]} → ${v}`);
    }
    if (v !== undefined) 줄[k] = v;
  }
  if (시각겹침) {
    const 쪽 = 상태고름 || (시각값(w[기록시각칸]) >= 시각값(t[기록시각칸]) ? w : t);
    줄[기록시각칸] = 쪽[기록시각칸];
    고름.push(`${열쇠} 기록시각 ${t[기록시각칸]}·${w[기록시각칸]} → ${쪽[기록시각칸]}`);
  }
  return { 줄, 고름 };
}

function 게시결과합치기(바탕, 내, 원격) {
  const 판들 = {};
  for (const [이름, buf] of [['바탕', 바탕], ['운영 사본', 내], ['origin', 원격]]) {
    const r = 읽기JSON(buf, 이름);
    if (r.문제) return { 문제: r.문제 };
    // 빈 판으로 보는 것은 파일이 없을 때(바탕 없음)뿐이다. 내용이 JSON null이면 모양이 틀린 판이다(GPT 검수 GA5)
    const v = buf === null || buf === undefined ? { 판: [] } : r.값;
    if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.판)) return { 문제: `${이름} 판에 판 배열이 없다` };
    판들[이름] = v;
  }
  const B = 판들.바탕, W = 판들['운영 사본'], T = 판들.origin;
  const 결과 = {};
  for (const k of [...new Set([...Object.keys(T), ...Object.keys(W)])]) {
    if (k === '판') { 결과.판 = null; continue; }
    const r = 셋중(B[k], W[k], T[k]);
    if (r.겹침) return { 문제: `「${k}」 칸을 두 판이 다르게 고쳤다` };
    if (r.값 !== undefined) 결과[k] = r.값;
  }
  const 열쇠 = (줄) => `${줄 && 줄.계정}|${줄 && 줄.시각}`;
  const 맵들 = {};
  for (const [이름, v] of Object.entries(판들)) {
    const m = new Map();
    for (const 줄 of v.판) {
      if (!줄 || typeof 줄 !== 'object' || !줄.계정 || !줄.시각) return { 문제: `${이름} 판에 계정 · 시각이 없는 줄이 있다` };
      if (m.has(열쇠(줄))) return { 문제: `${이름} 판에 같은 계정 · 시각 줄이 둘 있다 — ${열쇠(줄)}` };
      m.set(열쇠(줄), 줄);
    }
    맵들[이름] = m;
  }
  const Bm = 맵들.바탕, Wm = 맵들['운영 사본'], Tm = 맵들.origin;
  for (const [k, 앞] of Bm) {
    const W없음 = !Wm.has(k), T없음 = !Tm.has(k);
    if (W없음 === T없음) continue;
    if (!같은값(W없음 ? Tm.get(k) : Wm.get(k), 앞)) return { 문제: `${k} 줄을 한 판은 지우고 다른 판은 고쳤다` };
  }
  const 차례 = [];
  for (const 줄 of T.판) { const k = 열쇠(줄); if (!Bm.has(k) || Wm.has(k)) 차례.push(k); }
  for (let i = 0; i < W.판.length; i++) {
    const k = 열쇠(W.판[i]);
    if (차례.includes(k) || (Bm.has(k) && !Tm.has(k))) continue;
    let 앞 = -1;
    for (let j = i - 1; j >= 0; j--) { const q = 차례.indexOf(열쇠(W.판[j])); if (q >= 0) { 앞 = q; break; } }
    차례.splice(앞 + 1, 0, k);
  }
  const 판 = [], 고름 = [];
  for (const k of 차례) {
    const r = 줄합치기(Bm.get(k), Wm.get(k), Tm.get(k), k);
    if (r.문제) return { 문제: r.문제 };
    if (r.고름) 고름.push(...r.고름);
    판.push(r.줄);
  }
  결과.판 = 판;
  return { 버퍼: JSON글(결과, 줄끝(원격)), 방법: `게시결과 줄마다 합침 · ${판.length}줄${고름.length ? ` · ${고름.join(' / ')}` : ''}` };
}

// ── 판정 파생물 ─────────────────────────────────────────────────────────────

/** 판 a의 자동판정이 판 b의 것을 모두 담는가 — 게시물(계정 · 주소)마다 b의 시점이 a에도 있고 관측 · 화면 읽은때가 같거나 늦다 */
function 판정담음(a, b) {
  if (!b) return true;
  if (!a) return false;
  const 열쇠 = (e) => `${e && e.계정}|${e && e.주소}`;
  const am = new Map((Array.isArray(a.판) ? a.판 : []).map((e) => [열쇠(e), e]));
  for (const be of Array.isArray(b.판) ? b.판 : []) {
    const ae = am.get(열쇠(be));
    if (!ae) return false;
    for (const [시점, bv] of Object.entries(be.시점 || {})) {
      const av = ae.시점 && ae.시점[시점];
      if (!av || String(av.관측 || '') < String(bv && bv.관측 || '')) return false;
    }
    if (be.화면 && String(ae.화면 && ae.화면.읽은때 || '') < String(be.화면.읽은때 || '')) return false;
  }
  return true;
}

/** 성과.json 합치기 → {값, 고른쪽('내'|'원격'|null)} | {문제} */
function 성과값(바탕, 내, 원격) {
  const 판들 = {};
  for (const [이름, buf] of [['바탕', 바탕], ['운영 사본', 내], ['origin', 원격]]) {
    const r = 읽기JSON(buf, 이름);
    if (r.문제) return { 문제: r.문제 };
    // 빈 묶음으로 보는 것은 파일이 없을 때뿐이다(GPT 검수 GA5)
    const 없음 = buf === null || buf === undefined;
    if (!없음 && (!r.값 || typeof r.값 !== 'object' || Array.isArray(r.값))) return { 문제: `${이름} 판이 칸 묶음이 아니다` };
    판들[이름] = 없음 ? {} : r.값;
  }
  const B = 판들.바탕, W = 판들['운영 사본'], T = 판들.origin;
  const 값 = {};
  let 고른쪽 = null;
  for (const k of [...new Set([...Object.keys(T), ...Object.keys(W)])]) {
    const r = 셋중(B[k], W[k], T[k]);
    let v = r.값;
    if (r.겹침) {
      if (k !== '자동판정') return { 문제: `「${k}」 칸을 두 판이 다르게 고쳤다` };
      고른쪽 = 판정담음(W[k], T[k]) ? '내' : '원격';
      v = 고른쪽 === '내' ? W[k] : T[k];
    }
    if (v !== undefined) 값[k] = v;
  }
  return { 값, 고른쪽 };
}

function 성과합치기(바탕, 내, 원격) {
  const r = 성과값(바탕, 내, 원격);
  if (r.문제) return { 문제: r.문제 };
  const 쪽 = r.고른쪽 === '내' ? '운영 사본 판(origin 판을 모두 담고 같거나 늦음)' : r.고른쪽 === '원격' ? 'origin 판' : '한쪽만 고친 판';
  return { 버퍼: JSON글(r.값, 줄끝(원격)), 방법: `성과.json 칸마다 합침 · 자동판정은 ${쪽}` };
}

/** 판정 묶음을 자리표로 바꾼 밖 글과 묶음. 묶음이 없으면 묶음 null */
function 나누기(buf) {
  const s = 글(buf).replace(/\r\n/g, '\n');
  const i = s.indexOf(묶음시작), j = s.indexOf(묶음끝);
  if (i < 0 || j < i) return { 밖: s, 묶음: null };
  return { 밖: `${s.slice(0, i)}\u0000묶음\u0000${s.slice(j + 묶음끝.length)}`, 묶음: s.slice(i, j + 묶음끝.length) };
}

function 기획합치기(경로, 바탕, 내, 원격, 형제) {
  const B = 바탕 ? 나누기(바탕) : { 밖: null, 묶음: null }, W = 나누기(내), T = 나누기(원격);
  const 밖 = 셋중(B.밖, W.밖, T.밖);
  if (밖.겹침) return { 문제: '판정 묶음 밖의 글을 두 판이 다르게 고쳤다' };
  let 묶음 = 셋중(B.묶음, W.묶음, T.묶음), 쪽 = null;
  if (묶음.겹침) {
    const 성과 = 형제 && 형제(path.posix.join(path.posix.dirname(경로), '게시', '성과.json'));
    const r = 성과 && 성과.내 && 성과.원격 ? 성과값(성과.바탕, 성과.내, 성과.원격) : null;
    쪽 = r && !r.문제 && r.고른쪽 === '내' ? '내' : '원격';
    묶음 = { 값: 쪽 === '내' ? W.묶음 : T.묶음 };
  }
  const 자리 = 밖.값.includes('\u0000묶음\u0000');
  if (!자리 && 묶음.값) return { 문제: '판정 묶음을 둘 자리가 없다(한 판이 묶음을 지웠다)' };
  // 넣을 글을 함수로 준다 — 글 안의 $' · $& · $` 를 replace가 풀어 쓰지 않게(Fable 설계 검토 P2-1)
  const 결과 = 자리 ? 밖.값.replace('\u0000묶음\u0000', () => 묶음.값 || '') : 밖.값;
  return { 버퍼: 줄끝으로(결과, 줄끝(원격)), 방법: `기획.md 묶음 밖은 3방향 · 판정 묶음은 ${쪽 === '내' ? '운영 사본 판(같은 편 성과.json이 고름)' : 쪽 === '원격' ? 'origin 판' : '한쪽만 고침'}` };
}

function 요약합치기(바탕, 내, 원격) {
  const r = 셋중(글(바탕), 글(내), 글(원격));
  if (!r.겹침) return { 버퍼: 줄끝으로(r.값, 줄끝(원격)), 방법: '게시성과 요약 한쪽만 고침' };
  return { 버퍼: 원격, 방법: '게시성과 요약은 origin 판(다음 판정 회차가 장부로 다시 만든다)' };
}

/** 규칙이 없는 경로는 null. 던지지 않는다 */
function 합치기(경로, { 바탕 = null, 내, 원격 } = {}, { 형제 = null } = {}) {
  if (!내 || !원격) return null;
  try {
    if (결과경로.test(경로)) return 게시결과합치기(바탕, 내, 원격);
    if (성과경로.test(경로)) return 성과합치기(바탕, 내, 원격);
    if (기획경로.test(경로)) return 기획합치기(경로, 바탕, 내, 원격, 형제);
    if (경로 === 요약경로) return 요약합치기(바탕, 내, 원격);
  } catch (e) {
    return { 문제: `기록 합치기 오류 — ${e.message}` };
  }
  return null;
}

module.exports = { 합치기, 판정담음, 게시결과합치기, 성과합치기, 기획합치기 };
