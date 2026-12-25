'use strict';
/**
 * Gemini 역할별 계정 차례 — 웹(tools/아르곤웹.js, 공용 차례 gemini 줄)과 agy 구독 통로(tools/lib/agy계정.js)가 같은 표를 쓴다.
 *
 * 2026-12-07 유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데, 지금 77yuhbs unmet23 unmet25 yuhobuilds
 * 이렇게 울트라 200달러 결재한 계정이 4개나 있잖아」. 그 전에는 모든 일이 웹은 a 줄(77yuhbs)부터, agy는 기본 로그인부터 몰려 한 계정 ·
 * 한 탭에 며칠씩 쌓였다. 역할마다 처음 쓰는 계정을 다르게 두고, 막히면 같은 표의 다음 계정으로 넘어간다.
 *
 *   맹검        77yuhbs    미학 맹검(웹 — tools/미학맹검.js가 --역할 맹검으로 부른다)
 *   카본검수    unmet25    검수묶음 카본(화면 · 코드 검수, 웹 · AI 스튜디오 · agy). 12-18부터 unmet25는 웹 b 줄 끔과 agy 자동선택.off로 빠져 unmet29부터
 *   현지어대조  unmet23    몽골어 · 현지어 대조(AI 스튜디오 먼저, 막히면 agy — tools/몽골어대조.js · tools/현지어대조.js). 웹 g 줄 몫과 agy 몫은 다른 주머니
 *   기본        yuhobuilds 이미지 확인 · 카본 판 심사 · 그 밖의 묻기(역할을 주지 않은 모든 부름). 해지 계정 다음은 unmet23 — 끝난 뒤 카본검수와 겹치지 않게
 *
 * 표에 없는 계정(웹의 가족 줄 d · e, agy의 기본 로그인)은 표의 계정 뒤에 쓴다. 계정 이름은 메일 앞부분만 적는다(공개 저장소).
 *
 * 12-18 유호님이 Ultra 구독을 77yuhbs(가족 synk.yuh · unmet22) · unmet23 · unmet29 셋으로 줄이고 나머지 셋의 갱신을 껐다. 해지한 계정은 끝나는 날
 * 0시(서울)부터 웹 줄(Gemini 앱 · AI 스튜디오), agy, Flow가 자동으로 고르지 않는다(아래 구독끝 — 12-19 「정리해 줘」). 그날까지는 남은 Ultra를
 * 먼저 쓰도록 표의 앞에 둔다. 끝난 뒤에도 그 계정으로 이미 보낸 대화를 읽는 일과 agy · Flow의 직접 지정(SYNK_AGY_ACCOUNT · --계정)은 막지 않는다.
 */

const 역할표 = Object.freeze({
  맹검: Object.freeze(['77yuhbs', 'yuhobuilds', 'unmet25', 'unmet29', '77unmet', 'unmet23']),
  카본검수: Object.freeze(['unmet25', 'unmet29', 'yuhobuilds', '77unmet', '77yuhbs', 'unmet23']),
  현지어대조: Object.freeze(['unmet23', 'unmet29', 'unmet25', '77unmet', 'yuhobuilds', '77yuhbs']),
  기본: Object.freeze(['yuhobuilds', '77unmet', 'unmet25', 'unmet23', 'unmet29', '77yuhbs']),
});
const 역할들 = Object.freeze(Object.keys(역할표));

/* 이 역할로 부르는 일은 모두 검수다 — 2027-01-03까지 웹 · AI 스튜디오보다 agy가 먼저 받는다(카본웹부르기.js 통로고르기, 12-24). 기본은 묻기 · 초안 · 조사가 섞여 있어 넣지 않는다 */
const 검수역할들 = Object.freeze(['맹검', '카본검수', '현지어대조']);
const 검수역할인가 = (역할) => 검수역할들.includes(String(역할 ?? '').trim());

/* 해지한 Ultra 구독이 끝나는 날(서울 날짜, Google Play에 보인 날). 다시 구독하면 여기서 지운다(docs/AI_계정과_크레딧.md 제미나이 절과 함께). */
const 구독끝 = Object.freeze({ yuhobuilds: '2027-01-04', unmet25: '2027-01-05', '77unmet': '2027-01-09' });

/* 계정의 구독이 끝나는 때(ms, 그날 0시 서울) — 표에 없는 계정이면 null */
function 구독끝시각(계정) {
  const 키 = String(계정 ?? '').trim().toLowerCase();
  const 날 = Object.prototype.hasOwnProperty.call(구독끝, 키) ? 구독끝[키] : null;
  return 날 ? Date.parse(`${날}T00:00:00+09:00`) : null;
}

/* 구독이 끝났나를 볼 때의 지금(ms). SYNK_GEMINI_SUB_NOW(날짜 · 시각 글)가 있으면 그 시각이다. 시험(NODE_TEST_CONTEXT) 안에서 그것이 없으면
 * 2026-12-19 정오로 본다 — 해지 계정을 쓰는 옛 시험(실제 시각 · 아무 고정 시각)이 1월에 날짜 때문에 깨지지 않게. 실제 실행은 Date.now() */
const 시험기본시각 = Date.parse('2026-12-19T12:00:00+09:00');
function 구독시계(env = process.env) {
  const v = Date.parse(String(env.SYNK_GEMINI_SUB_NOW || ''));
  if (Number.isFinite(v)) return v;
  return env.NODE_TEST_CONTEXT ? 시험기본시각 : Date.now();
}

/* 그 계정의 Ultra 구독이 지금(ms · Date, 주지 않으면 구독시계) 끝났나 — 자동으로 고르는 곳(웹 줄 · agy · Flow)이 빼는 데 쓴다. 표에 없는 계정은 false */
function 구독끝남(계정, 지금 = 구독시계()) {
  const 끝 = 구독끝시각(계정);
  return 끝 !== null && Number(지금) >= 끝;
}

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

module.exports = { 역할표, 역할들, 검수역할들, 검수역할인가, 역할정하기, 역할계정, 역할차례로, 구독끝, 구독끝시각, 구독시계, 구독끝남 };
