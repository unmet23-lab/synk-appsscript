'use strict';
/**
 * GPT가 검수와 검사로 보는 모든 자리의 모델과 추론을 이 한 곳에서 정한다.
 *
 * 2026-12-07 유호님 확정(이원화):
 * - 일상 코드·백엔드 검수 및 그림·글 검사 눈(`GPT검수`): `gpt-6.2-sol` · `max` (필요 시 재검수 `--수준 xhigh`)
 * - 큰 기능 사전 설계 검토·핵심 아키텍처·결제/보안(T2)·대규모 개편 검수(`GPT아스트라검수`, `--아스트라`): `gpt-6.2-astra` · `xhigh` (Pro 구독 전용)
 *
 * 이 값을 쓰는 곳:
 * - tools/검수묶음.mjs GPT — 일상 백엔드 검수(`GPT검수`) 및 `--아스트라` 설계·핵심 검수(`GPT아스트라검수`)
 * - tools/lib/그림눈.js GPT묻기 — 그림검사 · 미학맹검의 GPT 눈
 * - tools/뜻검사.js — gpt 시험관을 부르는 안내 줄
 * - tools/path자료/GPT조사.js — PATH 자료 조사
 * 모두 codex exec에 -m과 -c model_reasoning_effort로 넘긴다. 넘기지 않으면 계정 폴더의 옛 설정을 탄다.
 * 낯선 사람 이해 시험의 GPT 시험관(tools/GPT시험관.mjs)은 검수자가 아니라 처음 보는 시청자 역할이라 이 값을 쓰지 않는다.
 */
const GPT검수 = Object.freeze({ 모델: 'gpt-6.2-sol', 추론: 'max' });
const GPT아스트라검수 = Object.freeze({ 모델: 'gpt-6.2-astra', 추론: 'xhigh' });

/** 아스트라 정본 모델(`gpt-6.2-astra`)인지 첫 모델 토큰만 떼어 엄격히 판별한다(옛 `gpt-6-astra` · 계정명 스푸핑 차단). */
const 추론수준순 = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'ultra', 'max']);
const 추론패턴 = 추론수준순.join('|');
const 추론단어 = new RegExp(`^(${추론패턴})$`, 'i');
const 하향추론토큰 = /\b(minimal|low|medium|high)\b/i;
const 아스트라최소인덱스 = 추론수준순.indexOf('xhigh');
const 아스트라추론허용인가 = (lvl) => 추론수준순.indexOf(String(lvl || '').toLowerCase()) >= 아스트라최소인덱스;
const 아스트라정규식 = new RegExp(`^${GPT아스트라검수.모델.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-(${추론패턴}))?$`, 'i');
/** 봉인 검사 대상 판별용: 첫 모델 토큰이 정본 아스트라인지 본다('gpt-6.2-astra · gpt-6.2-sol' 같은 변조 기록이 봉인 검사 대상에서 빠지지 않게 한다). */
const 아스트라지정인가 = (모델) => {
  const 첫토큰 = String(모델 ?? '').trim().split(/[\s·(（]/)[0];
  return 아스트라정규식.test(첫토큰);
};

/**
 * 모델 표시 문자열 단일 파서(계약: 거부되는 미지 형태는 한계, 통과되는 미지 형태는 결함).
 * 허용 문법: `<gpt-6.2-astra[-수준]> [수준] [(설명)] [· <순수 수준 또는 계정 설명> ...]`
 */
const 아스트라해석 = (모델) => {
  // 위 첨자('²') 등이 치환되지 않도록 NFKC는 쓰지 않고 전각 괄호만 ASCII 괄호로 맞춘다.
  const 원문 = String(모델 ?? '').replace(/（/g, '(').replace(/）/g, ')').trim();
  if (!원문) return null;
  const 원시칸들 = 원문.split('·').map((c) => c.trim());
  if (원시칸들.some((c) => !c)) return null;
  // 원문 첫 위치에서 정본 Astra 모델 토큰과 그 경계를 먼저 검증한다('(' 선행 · 'gpt-6.²-astra' · 'x(a)high' 차단).
  const 첫토큰원문 = 원시칸들[0].split(/[\s(]/)[0] || '';
  const m = 아스트라정규식.exec(첫토큰원문);
  if (!m) return null;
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
/** 아스트라 필수 봉인 묶음에서 모델과 추론 수준(`xhigh` 이상)을 모두 충족하는지 판별한다. */
const 아스트라봉인충족인가 = (모델, 수준 = null) => {
  const 해석 = 아스트라해석(모델);
  if (!해석) return false;
  const 찾은추론들 = [...해석.추론들];
  const 인자추론 = 수준 ? String(수준).trim().toLowerCase() : null;
  if (인자추론) 찾은추론들.push(인자추론);
  if (!찾은추론들.length) return false;
  return 찾은추론들.every((lvl) => 아스트라추론허용인가(lvl));
};

/** codex exec에 붙일 모델 · 추론 인자. */
const codex모델인자 = (설정 = GPT검수) => ['-m', 설정.모델, '-c', `model_reasoning_effort="${설정.추론}"`];

module.exports = { GPT검수, GPT아스트라검수, 아스트라지정인가, 아스트라모델인가, 아스트라봉인충족인가, codex모델인자 };
