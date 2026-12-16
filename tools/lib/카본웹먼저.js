'use strict';
/**
 * 글만 주고받는 PC 예약의 카본을 Gemini Ultra 웹 카본이 먼저 받을지 정하는 한 곳(2026-12-16).
 *
 * 유호님 12-16 「이것도 전부 옮겨」 — 주간 AI 레이더 · 오픈소스 조사 · 오리진 원천 수집 · 티스토리 주간 검사 · 그록 콜드메일 초안 ·
 * 영업 메일 다시 쓰기의 카본은 웹(tools/lib/카본웹부르기.js, 종류 「글」)이 먼저 받고, 웹이 던지면 각 자리의 agy 호출로 한 번 넘긴다.
 *
 * 웹으로 가지 않는 때:
 *   - Windows가 아닌 곳(서버) — ego 브라우저는 이 PC에만 있다.
 *   - 가짜 agy(SYNK_AGY_BIN이 .js)로 도는 시험 — 시험이 진짜 웹에 가지 않게.
 *   - 손 스위치 SYNK_CARBON_ROUTE=agy(웹 줄이 모두 막힌 날).
 *
 * 시간: 웹은 짧은 일도 답이 늦어(12-16 16:08 실측, 다섯 줄을 돌려받는 글에 카본이 8분 넘게 생각만 했다) 답분 20(의뢰가 100KB를 넘으면 30)과
 * 제한 35분을 바닥으로 둔다. 카본웹묻기는 줄 기다림을 제한까지 쓰고, 보낸 뒤에는 max(제한, 답분 + 18분)을 더 기다린다 — 그 합이 웹 최대 시간이다.
 * 부르는 예약의 바깥 한도는 「웹 최대 시간 + agy 시간」보다 길어야 한다(tools/수집/목록.json 시간분).
 */

const 웹바닥 = Object.freeze({ 제한ms: 35 * 60_000, 답분: 20 });

/** 웹 최대 시간(ms) — 줄 기다림(제한) + 보낸 뒤 기다림(max(제한, 답분 + 18분)). 바닥 값이면 73분. */
function 웹최대ms({ 제한ms = 웹바닥.제한ms, 답분 = 웹바닥.답분 } = {}) {
  return 제한ms + Math.max(제한ms, (답분 + 18) * 60_000);
}

/** 의뢰 크기로 답분 — 100KB를 넘으면 30, 그 밖은 20. */
function 웹답분(의뢰) {
  return Buffer.byteLength(String(의뢰 ?? ''), 'utf8') > 100_000 ? 30 : 웹바닥.답분;
}

/** 이 PC 예약이 웹으로 먼저 갈까. env · 플랫폼은 시험이 바꿔 끼운다. 상태를 못 읽으면 agy(옛길). */
function 웹먼저인가({ env = process.env, 플랫폼 = process.platform } = {}) {
  if (플랫폼 !== 'win32') return false;
  if (/\.[cm]?js$/i.test(String(env.SYNK_AGY_BIN || ''))) return false;
  try { return require('./카본웹부르기.js').통로고르기({ 종류: '글', env }) === '웹'; } catch { return false; }
}

/** 웹이 던진 까닭 한 줄(부르는 쪽이 stderr나 로그에 남기고 agy로 넘긴다). */
function 막힘줄(e) {
  return `참고: 카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다(${String(e?.message || e).replace(/\s+/g, ' ').trim().slice(0, 200)})`;
}

module.exports = { 웹바닥, 웹최대ms, 웹답분, 웹먼저인가, 막힘줄 };
