'use strict';
/**
 * Gemini 역할별 계정 차례 — 웹(tools/아르곤웹.js, 공용 차례 gemini 줄)과 agy 구독 통로(tools/lib/agy계정.js)가 같은 표를 쓴다.
 *
 * 2026-12-07 유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데, 지금 77yuhbs unmet23 unmet25 yuhobuilds
 * 이렇게 울트라 200달러 결재한 계정이 4개나 있잖아」. 그 전에는 모든 일이 웹은 a 줄(77yuhbs)부터, agy는 기본 로그인부터 몰려 한 계정 ·
 * 한 탭에 며칠씩 쌓였다. 역할마다 처음 쓰는 계정을 다르게 두고, 막히면 같은 표의 다음 계정으로 넘어간다.
 *
 *   맹검        77yuhbs    미학 맹검(웹 — tools/미학맹검.js가 --역할 맹검으로 부른다)
 *   카본검수    unmet25    검수묶음 카본(화면 · 코드 검수, agy — tools/검수묶음.mjs 아르곤)
 *   현지어대조  unmet23    몽골어 · 현지어 대조(agy — tools/몽골어대조.js · tools/현지어대조.js). 12-17부터 웹 g 줄도 있다(웹 몫과 agy 몫은 다른 주머니)
 *   기본        yuhobuilds 이미지 확인 · 카본 판 심사 · 그 밖의 묻기(역할을 주지 않은 모든 부름)
 *
 * 표에 없는 계정(웹의 가족 줄 d · e, agy의 기본 로그인)은 표의 계정 뒤에 쓴다. 계정 이름은 메일 앞부분만 적는다(공개 저장소).
 */

const 역할표 = Object.freeze({
  맹검: Object.freeze(['77yuhbs', 'yuhobuilds', 'unmet25', 'unmet29', '77unmet', 'unmet23']),
  카본검수: Object.freeze(['unmet25', 'unmet29', 'yuhobuilds', '77unmet', '77yuhbs', 'unmet23']),
  현지어대조: Object.freeze(['unmet23', 'unmet29', 'unmet25', '77unmet', 'yuhobuilds', '77yuhbs']),
  기본: Object.freeze(['yuhobuilds', '77unmet', 'unmet25', 'unmet29', '77yuhbs', 'unmet23']),
});
const 역할들 = Object.freeze(Object.keys(역할표));

/* 역할 이름을 확인한다. 비었으면 기본, 모르는 이름이면 멈춘다 — 오타가 조용히 기본 계정으로 가지 않게. */
function 역할정하기(값) {
  const v = String(값 ?? '').trim();
  if (!v) return '기본';
  if (!Object.prototype.hasOwnProperty.call(역할표, v)) throw new Error(`모르는 Gemini 역할 「${v}」 — ${역할들.join(' · ')} 가운데 하나를 쓴다`);
  return v;
}

const 역할계정 = (역할) => 역할표[역할정하기(역할)];

/* 계정 목록을 역할 차례로 줄 세운다 — 표의 계정(표 차례) 다음에 표에 없는 계정(받은 차례). 이름(계정)은 이름꺼내기로 읽는다. */
function 역할차례로(목록, 역할, 이름꺼내기 = (x) => x) {
  const 표 = 역할계정(역할);
  const 순위 = (x) => { const i = 표.indexOf(String(이름꺼내기(x) || '').toLowerCase()); return i < 0 ? 표.length : i; };
  return 목록.map((x, i) => ({ x, i, r: 순위(x) })).sort((a, b) => a.r - b.r || a.i - b.i).map((v) => v.x);
}

module.exports = { 역할표, 역할들, 역할정하기, 역할계정, 역할차례로 };
