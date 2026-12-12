'use strict';
/**
 * GPT가 검수와 검사로 보는 모든 자리의 모델과 추론을 이 한 곳에서 정한다.
 *
 * 2026-12-07 유호님 확정(이원화), 2026-12-12 유호님 확정(전면 6.3 아스트라 전환 「싹다 6.3 아스트라로 바꿔봐」 — `gpt-6.2-sol`은 더 쓰지 않고,
 * 옛 `gpt-6-astra` · `gpt-6.2-astra`는 정본으로 인정하지 않는다):
 * - 일상 코드·백엔드 검수 및 그림·글 검사 눈 · GPT 조사(`GPT검수`): `gpt-6.3-astra` · `high` (필요 시 `--수준`으로 올린다)
 * - 큰 기능 사전 설계 검토·핵심 아키텍처·Atlas·결제/보안(T2)·대규모 개편 검수(`GPT아스트라검수`, `--아스트라` · `--등급 핵심`): `gpt-6.3-astra` · `xhigh`
 *   (Pro 구독 전용, 봉인은 `xhigh|max|ultra`만 받는다)
 * - 구현 워커(`tools/GPT워커.js`)도 `gpt-6.3-astra` 단일 모델이다.
 *
 * 이 값을 쓰는 곳:
 * - tools/검수묶음.mjs GPT — 일상 백엔드 검수(`GPT검수`) 및 `--아스트라` 설계·핵심 검수(`GPT아스트라검수`)
 * - tools/lib/그림눈.js GPT묻기 — 그림검사 · 미학맹검의 GPT 눈
 * - tools/뜻검사.js — gpt 시험관을 부르는 안내 줄
 * - tools/path자료/GPT조사.js — PATH 자료 조사
 * 모두 codex exec에 -m과 -c model_reasoning_effort로 넘긴다. 넘기지 않으면 계정 폴더의 옛 설정을 탄다.
 * 낯선 사람 이해 시험의 GPT 시험관(tools/GPT시험관.mjs)은 검수자가 아니라 처음 보는 시청자 역할이라 이 값을 쓰지 않는다.
 */
const GPT검수 = Object.freeze({ 모델: 'gpt-6.3-astra', 추론: 'high' });
const GPT아스트라검수 = Object.freeze({ 모델: 'gpt-6.3-astra', 추론: 'xhigh' });

/** 추론 수준 정본(codex-cli 0.177.3 models_cache.json의 공식 순서). 검수묶음의 --수준 검사도 이 목록을 쓴다.
 *  끝의 `persistent`는 추론 깊이가 아니라 실행 방식("Keep working on long-running tasks")이라 순서로 높낮이를 견주지 않는다. */
const 추론수준순 = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
const 추론패턴 = 추론수준순.join('|');
const 추론단어 = new RegExp(`^(${추론패턴})$`, 'i');
/** 아스트라 봉인이 받는 추론 수준. 위치 비교가 아니라 이 명시 집합으로만 정한다. */
const 아스트라허용추론 = Object.freeze(['xhigh', 'max', 'ultra']);
const 아스트라허용추론집합 = new Set(아스트라허용추론);
const 아스트라추론허용인가 = (lvl) => 아스트라허용추론집합.has(String(lvl || '').toLowerCase());
/** 아스트라 봉인에서 하향 · 비허용으로 막는 추론 토큰(허용 집합 밖 전부). */
const 하향추론토큰 = new RegExp(`\\b(${추론수준순.filter((lvl) => !아스트라허용추론집합.has(lvl)).join('|')})\\b`, 'i');
/** 아스트라 정본 모델(`gpt-6.3-astra`)인지 첫 모델 토큰만 떼어 엄격히 판별한다(2026-12-12 기준 옛 `gpt-6-astra` · `gpt-6.2-astra` · 계정명 스푸핑 차단). */
const 아스트라정규식 = new RegExp(`^${GPT아스트라검수.모델.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-(${추론패턴}))?$`, 'i');
/** 봉인 검사 대상 판별용: 첫 모델 토큰이 정본 아스트라인지 본다('gpt-6.3-astra · gpt-6.2-sol' 같은 변조 기록이 봉인 검사 대상에서 빠지지 않게 한다). */
const 아스트라지정인가 = (모델) => {
  const 첫토큰 = String(모델 ?? '').trim().split(/[\s·(（]/)[0];
  return 아스트라정규식.test(첫토큰);
};
/** 판올림과 상관없이 아스트라 계열(`gpt-6-astra` · `gpt-6.2-astra` · `gpt-6.3-astra` …)인지 첫 모델 토큰만 본다. 정본 판별이 아니라 막는 자리
 *  (옛 모델의 환경변수 지정 · 무료 API 크레딧 길)에만 쓴다. 전각 변형도 잡히게 NFKC로 맞춘 뒤 견주고, 뒤 칸의 계정명(`· astra-pro`)은 보지 않는다. */
const 아스트라계열정규식 = new RegExp(`^gpt-[a-z0-9.]+-astra(?:-(?:${추론패턴}))?$`, 'i');
const 아스트라계열인가 = (모델) => {
  const 첫토큰 = String(모델 ?? '').normalize('NFKC').trim().split(/[\s·(（]/)[0];
  return 아스트라계열정규식.test(첫토큰);
};

/**
 * 모델 표시 문자열 단일 파서(계약: 거부되는 미지 형태는 한계, 통과되는 미지 형태는 결함).
 * 허용 문법: `<gpt-6.3-astra[-수준]> [수준] [(설명)] [· <순수 수준 또는 계정 설명> ...]`
 */
/** 옛 아스트라 계열(정본 `gpt-6.3-astra`가 아닌 `gpt-6.2-astra` 따위) 첫 모델 토큰 판별용 — 진행 중 묶음의 옛 응답 보존 판별에만 쓴다(통과 판정에는 쓰지 않는다). */
const 구아스트라정규식 = new RegExp(`^gpt-[a-z0-9.]+-astra(?:-(${추론패턴}))?$`, 'i');
const 아스트라해석 = (모델, 정규식 = 아스트라정규식) => {
  // 위 첨자('²') 등이 치환되지 않도록 NFKC는 쓰지 않고 전각 괄호만 ASCII 괄호로 맞춘다.
  const 원문 = String(모델 ?? '').replace(/（/g, '(').replace(/）/g, ')').trim();
  if (!원문) return null;
  const 원시칸들 = 원문.split('·').map((c) => c.trim());
  if (원시칸들.some((c) => !c)) return null;
  // 원문 첫 위치에서 정본 Astra 모델 토큰과 그 경계를 먼저 검증한다('(' 선행 · 'gpt-6.³-astra' · 'x(a)high' 차단).
  const 첫토큰원문 = 원시칸들[0].split(/[\s(]/)[0] || '';
  const m = 정규식.exec(첫토큰원문);
  if (!m) return null;
  if (정규식 !== 아스트라정규식 && 아스트라정규식.test(첫토큰원문)) return null;
  const 첫칸꼬리 = 원시칸들[0].slice(첫토큰원문.length);
  const 꼬리위험인가 = (s) => {
    const 정규 = s.normalize('NFKC');
    return /\bgpt-\d/i.test(s) || /\bgpt-\d/i.test(정규);
  };
  const 하향위험인가 = (s) => {
    const 정규 = s.normalize('NFKC');
    return 하향추론토큰.test(s) || 하향추론토큰.test(정규);
  };
  if (꼬리위험인가(첫칸꼬리)) return null;
  const 추론들 = [];
  if (m[1]) 추론들.push(m[1].toLowerCase());
  const 괄호풀기 = (칸) => {
    let s = 칸, 전;
    let 하향발견 = false;
    do {
      전 = s;
      s = s.replace(/\(([^()]*)\)/g, (_, 안) => {
        if (하향위험인가(안)) 하향발견 = true;
        return ' ';
      });
    } while (s !== 전);
    if (/[()]/.test(s)) return null;
    return { 정리: s.trim(), 하향발견 };
  };
  const 첫꼬리풀기 = 괄호풀기(첫칸꼬리);
  if (!첫꼬리풀기 || 첫꼬리풀기.하향발견) return null;
  const 첫꼬리토큰 = 첫꼬리풀기.정리 ? 첫꼬리풀기.정리.split(/\s+/).filter(Boolean) : [];
  if (첫꼬리토큰.length > 1) return null;
  if (첫꼬리토큰.length === 1) {
    if (!추론단어.test(첫꼬리토큰[0])) return null;
    추론들.push(첫꼬리토큰[0].toLowerCase());
  } else {
    const 단독괄호 = /^\s*\(([^()]+)\)\s*$/.exec(첫칸꼬리);
    if (단독괄호 && 추론단어.test(단독괄호[1].trim())) 추론들.push(단독괄호[1].trim().toLowerCase());
  }
  for (const 원시칸 of 원시칸들.slice(1)) {
    // 첫 모델 토큰은 원문 그대로 유지하되, 후속 칸에서는 전각 변형('ｌｏｗ' · 'ｇｐｔ－６．２－ｓｏｌ')과 혼합 서술('effort: low')까지 함께 차단한다.
    if (꼬리위험인가(원시칸) || 하향위험인가(원시칸)) return null;
    const 칸풀기 = 괄호풀기(원시칸);
    if (!칸풀기 || 칸풀기.하향발견) return null;
    // 후속 계정 설명 칸의 괄호 안('(max)')이나 'max (본 계정)'은 긍정 추론 증거로 채택하지 않고, 순수 추론 단어 칸('· xhigh' · '· low')만 반영한다.
    if (추론단어.test(원시칸)) 추론들.push(원시칸.toLowerCase());
  }
  return { 추론들 };
};
const 아스트라모델인가 = (모델) => 아스트라해석(모델) !== null;
/** 아스트라 필수 봉인 묶음에서 모델과 추론 수준(`아스트라허용추론`)을 모두 충족하는지 판별한다. */
const 아스트라봉인충족인가 = (모델, 수준 = null) => {
  const 해석 = 아스트라해석(모델);
  if (!해석) return false;
  const 찾은추론들 = [...해석.추론들];
  const 인자추론 = 수준 ? String(수준).trim().toLowerCase() : null;
  if (인자추론) 찾은추론들.push(인자추론);
  if (!찾은추론들.length) return false;
  return 찾은추론들.every((lvl) => 아스트라추론허용인가(lvl));
};

/**
 * 옛 아스트라(`gpt-6.2-astra` 따위, 정본 제외)가 정본과 같은 문법 · 하향 · 괄호 · 후속 모델 검사를 모두 넘고 추론도 허용 집합인지 본다.
 * 6.3 상향 재시도가 실패했을 때 진행 중 묶음의 옛 응답과 지적 처리 이력을 지울지 말지만 가른다 — 통과 판정은 여전히 정본만 받는다(GA3).
 */
const 구아스트라봉인충족인가 = (모델, 수준 = null) => {
  const 해석 = 아스트라해석(모델, 구아스트라정규식);
  if (!해석) return false;
  const 찾은추론들 = [...해석.추론들];
  const 인자추론 = 수준 ? String(수준).trim().toLowerCase() : null;
  if (인자추론) 찾은추론들.push(인자추론);
  if (!찾은추론들.length) return false;
  return 찾은추론들.every((lvl) => 아스트라추론허용인가(lvl));
};

/** codex exec에 붙일 모델 · 추론 인자. */
const codex모델인자 = (설정 = GPT검수) => ['-m', 설정.모델, '-c', `model_reasoning_effort="${설정.추론}"`];

module.exports = { GPT검수, GPT아스트라검수, 추론수준순, 아스트라허용추론, 아스트라추론허용인가, 아스트라지정인가, 아스트라계열인가, 아스트라모델인가, 아스트라봉인충족인가, 구아스트라봉인충족인가, codex모델인자 };
