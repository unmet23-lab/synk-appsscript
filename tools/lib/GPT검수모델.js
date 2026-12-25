'use strict';
/**
 * GPT가 그림, 글, 자료를 볼 때 쓰는 모델과 추론을 이 한 곳에서 정한다.
 *
 * 2026-12-12 유호님 확정(「싹다 6.3 아스트라로 바꿔봐」): 모두 `gpt-6.3-astra`에 추론 `high`다. `gpt-6.2-sol`과 옛 `gpt-6-astra`, `gpt-6.2-astra`는 쓰지 않는다.
 *
 * 이 값을 쓰는 곳:
 * - tools/lib/그림눈.js GPT묻기 — 그림검사 · 미학맹검의 GPT 눈
 * - tools/뜻검사.js — gpt 시험관을 부르는 안내 줄
 * - tools/path자료/GPT조사.js — PATH 자료 조사
 * 모두 codex exec에 -m과 -c model_reasoning_effort로 넘긴다. 넘기지 않으면 계정 폴더의 옛 설정을 탄다.
 * 코드와 화면을 깨 보는 검수(tools/검수.mjs)의 모델은 tools/lib/검수눈.mjs에 있다.
 * 낯선 사람 이해 시험의 GPT 시험관(tools/GPT시험관.mjs)은 검수자가 아니라 처음 보는 시청자 역할이라 이 값을 쓰지 않는다.
 */
const GPT검수 = Object.freeze({ 모델: 'gpt-6.3-astra', 추론: 'high' });

/** 추론 수준 정본(codex-cli 0.177.3 models_cache.json의 공식 순서). 끝의 `persistent`는 추론 깊이가 아니라 실행 방식이라 높낮이를 견주지 않는다. */
const 추론수준순 = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
const 추론패턴 = 추론수준순.join('|');
/** 지금 쓰는 아스트라 모델 이름인가. 뒤에 `-high` 같은 추론 수준이 붙어도 된다. */
const 아스트라정규식 = new RegExp(`^${GPT검수.모델.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-(?:${추론패턴}))?$`, 'i');
const 아스트라모델인가 = (모델) => 아스트라정규식.test(String(모델 ?? '').trim());
/** 판올림과 상관없이 아스트라 계열(`gpt-6-astra` · `gpt-6.2-astra` · `gpt-6.3-astra` …)인지 첫 모델 토큰만 본다. 정본 판별이 아니라 막는 자리
 *  (옛 모델의 환경변수 지정 · 무료 API 크레딧 길)에만 쓴다. 전각 변형도 잡히게 NFKC로 맞춘 뒤 견주고, 뒤 칸의 계정명(`· astra-pro`)은 보지 않는다. */
const 아스트라계열정규식 = new RegExp(`^gpt-[a-z0-9.]+-astra(?:-(?:${추론패턴}))?$`, 'i');
const 아스트라계열인가 = (모델) => {
  const 첫토큰 = String(모델 ?? '').normalize('NFKC').trim().split(/[\s·(（]/)[0];
  return 아스트라계열정규식.test(첫토큰);
};

/** codex exec에 붙일 모델 · 추론 인자. */
const codex모델인자 = (설정 = GPT검수) => ['-m', 설정.모델, '-c', `model_reasoning_effort="${설정.추론}"`];

module.exports = { GPT검수, 추론수준순, 아스트라계열인가, 아스트라모델인가, codex모델인자 };
