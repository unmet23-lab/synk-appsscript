'use strict';
/**
 * 수집에 쓰는 모델 — 한 곳(2026-12-01 유호님 「앞으로 모든 수집관련 시스템은 6.2 SOL MAX 랑 제미나이 딥 리서치 또는 AGY 수집을 이용하자.
 * 만약 고정적으로 수집이 필요한거는 6.2 SOL MAX + 네온 EXTRAHIGH로 딥리서치하자」).
 *
 * - SOL: GPT 6.2 SOL · 추론 max. Codex CLI 구독으로 부른다(`tools/codex계정.js exec`, 웹 검색 live).
 * - 카본: Gemini 4 Carbon high. agy 구독으로 부른다(`agy -p`, search_web). 계정 고르기는 tools/lib/agy계정.js.
 * - 네온: Gemini 웹의 「심층 분석 4 Neon」 딥리서치. 고정 수집(정해진 주기로 같은 주제를 모으는 일)에 쓴다.
 *   사고 수준 메뉴는 「낮음 · 보통 · 높음」뿐이라 「Extra high」는 없다(12-01 17:12 실측). 가장 높은 「높음」 시험은 「Something went wrong」으로,
 *   「보통」도 오류로 끝났다(12-01). 그래서 사고 수준은 건드리지 않는다. 지금 값은 tools/수요스캔/카본조사.js 기본설정의 `수준`(「기본」)이 정본이다.
 * 그록은 X 읽기만 맡는다(12-01 유호님 「X만 그록에 남기기」). Claude(Opus)는 수집을 맡지 않는다.
 */
const SOL = Object.freeze({ 이름: 'SOL', 모델: 'gpt-6.2-sol', 추론: 'max' });
const 카본 = Object.freeze({ 이름: '카본', 모델: 'gemini-4-carbon-high' });
const 네온 = Object.freeze({ 이름: '네온', 웹모델: 'Neon', 수준: '기본' });

module.exports = { SOL, 카본, 네온 };
