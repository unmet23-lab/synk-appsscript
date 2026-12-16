'use strict';
/**
 * 현지어 L0 선검사 · L1 문법 1차 점수(트랙 3B #8, 2026-12-12). tools/현지어대조.js와 tools/몽골어대조.js가 함께 쓴다.
 *
 * L0은 LLM을 부르기 전에 1ms 안쪽으로 「기계가 망가뜨린 줄」만 잡는다(빈 번역 · 제어문자 · 미치환 {{…}} · 핵심 숫자 통째 누락 ·
 * 대상 언어 문자 체계 0자 · 길이 극단). 정상 현지어 문장을 막지 않도록 보수적으로 본다: 숫자는 연도 맥락의 4자리 연도와 % 숫자만
 * (천 단위 구분은 붙여서, 140%의 40처럼 다른 숫자의 일부는 인정하지 않고), 문자 체계는 「한 글자도 없다」일 때만(원문에 한글이 없는
 * TOPIK II · K-POP 같은 줄은 면제), 길이는 「원문 10자 이상인데 번역 2자 이하」 또는 「6배 초과」일 때만 걸린다.
 *
 * L1은 L0을 지난 줄을 판단모델연결.tryDecideScore(public_non_pii)로 4단계 채점해 확신 줄(score ≥ 2.5)과
 * System 2(카본 high) 정밀 검수가 필요한 줄을 가른다. 판단모델이 꺼졌거나 실패하면 전 줄을 System 2로 돌린다(가용성은 열린 쪽).
 * L1은 거름망일 뿐이다 — 확신 줄도 기존 역번역 · 뜻 대조 층을 건너뛰게 하는 근거로 쓰지 않는다.
 */

const 제어문자 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
const 미치환 = /\{\{[^{}]*\}\}/;

// 유니코드 범위는 모두 \uXXXX 이스케이프로, 실제 문자가 할당된 블록만 쓴다.
const 키릴 = /[\u0400-\u04FF]/;
const 라틴확장 = /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/;
const 문자체계 = Object.freeze({
  mn: 키릴, ru: 키릴, kk: 키릴, uk: 키릴,
  ja: /[\u3041-\u3096\u30A1-\u30FA\u4E00-\u9FFF]/,
  zh: /[\u4E00-\u9FFF]/,
  th: /[\u0E01-\u0E5B]/,
  ar: /[\u0621-\u064A\u0660-\u0669]/,
  my: /[\u1000-\u109F]/,
  vi: 라틴확장, en: /[A-Za-z]/, es: 라틴확장, fr: 라틴확장,
  de: 라틴확장, id: /[A-Za-z]/, pt: 라틴확장,
});

const 이름코드 = Object.freeze({
  몽골어: 'mn', 러시아어: 'ru', 일본어: 'ja', 중국어: 'zh', 간체: 'zh', 번체: 'zh', 태국어: 'th', 아랍어: 'ar', 버마어: 'my', 미얀마어: 'my',
  베트남어: 'vi', 영어: 'en', 스페인어: 'es', 프랑스어: 'fr', 독일어: 'de', 인도네시아어: 'id', 포르투갈어: 'pt', 카자흐어: 'kk', 우크라이나어: 'uk',
});

/** 'mn' · 'zh-CN' · '몽골어' · '중국어(간체)' → 'mn' · 'zh' … 모르는 값은 null(문자 체계 검사를 건너뛴다). */
function 언어코드정리(값) {
  const s = String(값 ?? '').trim();
  if (!s) return null;
  const 짧음 = s.toLowerCase().split(/[-_]/)[0];
  if (Object.hasOwn(문자체계, 짧음)) return 짧음;
  for (const [이름, 코드] of Object.entries(이름코드)) if (s.includes(이름)) return 코드;
  return null;
}

/** 태국 · 아랍 · 페르시아 · 버마 · 몽골(옛) · 전각 숫자를 ASCII 숫자로 바꾼다. */
function 숫자펴기(글) {
  return String(글 ?? '').replace(/[๐-๙٠-٩۰-۹၀-၉᠐-᠙０-９]/g, (c) => {
    const n = c.codePointAt(0);
    for (const 시작 of [0x0E50, 0x0660, 0x06F0, 0x1040, 0x1810, 0xFF10]) if (n >= 시작 && n <= 시작 + 9) return String(n - 시작);
    return c;
  });
}

/** 공백 · 쉼표 · 좁은 공백으로 끊은 천 단위(2 000 · 2,000 · 1 234 567)를 붙인다. */
function 천단위붙이기(글) {
  return String(글 ?? '').replace(/(?<![\d.,])\d{1,3}(?:[,\u00A0\u202F ]\d{3})+(?![\d])/g, (m) => m.replace(/[,\u00A0\u202F ]/g, ''));
}

/**
 * 원문의 핵심 숫자: 연도 맥락의 4자리 연도(19xx · 20xx, 뒤가 명 · 개 · 원 · $ · %이면 연도가 아니다)와 퍼센트 숫자의 정수 부분.
 * 소수점 아래는 나라마다 쉼표 · 마침표가 달라 정수 부분만 본다.
 */
function 핵심숫자(원문) {
  const 글 = 천단위붙이기(숫자펴기(원문));
  // r3 B1: 뒤에 수량 단위(만 · 억 · 천 · 백 · 점 · 달러 · 엔 · km · kg · 분 · 시간 · 개월 · 세 · 층 · 호 …)가 붙으면 연도가 아니라 수량이다
  // (「2,000만 원」). 한 글자 단위는 붙어 있을 때만, 여러 글자 · 라틴 단위는 띄어 써도 본다(「2026 일정」의 연도는 지킨다).
  const 연도 = [...글.matchAll(/(?<![\d.,])((?:19|20)\d{2})(?![\d.,]|\s*(?:명|개|원|\$|%|퍼센트|프로|달러|유로|위안|시간|개월)|(?:만|억|천|백|점|불|엔|분|초|일|세|살|층|호)|\s*(?:km|kg|m|g)(?![A-Za-z]))/g)].map((m) => m[1]);
  const 퍼센트 = [...글.matchAll(/(?<![\d.,])(\d+)(?:[.,]\d+)?\s*(?:%|퍼센트|프로)/g)].map((m) => m[1]);
  return [...new Set([...연도, ...퍼센트])];
}

/** 번역 글에 숫자 토큰 n이 그대로 있는가(140%의 40처럼 다른 숫자의 일부는 아니다). */
function 숫자있음(번역숫자, n) {
  return new RegExp(`(?<!\\d)${n}(?!\\d)`).test(번역숫자);
}

/**
 * L0 줄 검사 → { 통과, 사유[] }. 원문이 비면(원문없음 모드) 숫자 · 길이 검사는 건너뛴다.
 * 언어코드를 모르면 문자 체계 검사만 건너뛴다.
 */
function L0줄검사(원문, 번역, 언어코드) {
  const 사유 = [];
  const 옮김 = typeof 번역 === 'string' ? 번역 : String(번역 ?? '');
  const 원 = typeof 원문 === 'string' ? 원문 : String(원문 ?? '');
  if (!옮김.trim()) return { 통과: false, 사유: ['빈 번역'] };
  if (제어문자.test(옮김)) 사유.push('제어문자');
  if (미치환.test(옮김)) 사유.push('미치환 템플릿 변수');
  const 코드 = 언어코드정리(언어코드);
  // 원문에 한글 음절이 한 자도 없는 줄(TOPIK II · K-POP · 40%)은 번역도 그대로 둘 수 있어 문자 체계 검사를 면제한다.
  const 한글없는원문 = 원.trim() !== '' && !/[가-힣]/.test(원);
  if (코드 && !한글없는원문 && !문자체계[코드].test(옮김)) 사유.push(`대상 언어(${코드}) 문자 0자`);
  if (원.trim()) {
    const 번역숫자 = 천단위붙이기(숫자펴기(옮김));
    for (const n of 핵심숫자(원)) {
      if (숫자있음(번역숫자, n)) continue;
      // 태국 불기(佛紀)는 서기 + 543으로 적기도 한다.
      if (코드 === 'th' && /^(?:19|20)\d{2}$/.test(n) && 숫자있음(번역숫자, String(Number(n) + 543))) continue;
      사유.push(`핵심 숫자 누락(${n})`);
    }
    const 원길이 = [...원.trim()].length, 번역길이 = [...옮김.trim()].length;
    if (원길이 >= 10 && (번역길이 <= 2 || 번역길이 / 원길이 > 6)) 사유.push(`길이 극단(원문 ${원길이}자 · 번역 ${번역길이}자)`);
  }
  return { 통과: 사유.length === 0, 사유 };
}

const 문법루브릭 = Object.freeze(['파손/오역', '어색함', '대체로 자연스러움', '매우 자연스러움']);
const 확신문턱 = 2.5;
const 한번최대 = 40;

/** 최종 판정은 새로 검사한 묶음당 한 번 남긴다. 항목 지문은 멱등 키를 만들 때만 쓴다. */
async function 포집현지어판정({ 언어코드, 총줄수, 통과수, 불합격수, l0파손수 = 0,
  executionLayer = 'L2_SYSTEM2_LLM', provider = 'system2-locale-check', 항목지문 = [], latencyMs = null, spoolDir } = {}) {
  try {
    // 스크럽 검사는 전화번호가 될 수 있는 8자리 이상 정수도 격리한다.
    if (!Number.isSafeInteger(총줄수) || 총줄수 < 1 || 총줄수 >= 10_000_000 ||
        ![통과수, 불합격수, l0파손수].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 총줄수) ||
        통과수 + 불합격수 !== 총줄수) return null;
    const { sha256Hex } = require('./cortex-common.cjs');
    const lang = 언어코드정리(언어코드) || 'other';
    const batchHash = sha256Hex(JSON.stringify([lang, 총줄수, 통과수, 불합격수, l0파손수, 항목지문]));
    const route = 불합격수 === 0 && l0파손수 === 0 ? 'all_pass' : 통과수 === 0 ? 'needs_review' : 'mixed_verdict';
    // 모델 설정에 경로나 자격이 잘못 들어와도 스풀에 옮기지 않는다.
    if (typeof provider !== 'string' || !/^[a-z][a-z0-9._-]{0,39}$/i.test(provider) ||
        /^(?:sk-|sb_secret_|sbp_|AIza|eyJ)|\d{8}/i.test(provider)) provider = 'system2-locale-check';
    if (!['L0_CODE', 'L1_EXTERNAL_DECISION', 'L1_SOVEREIGN_MODEL', 'L2_SYSTEM2_LLM'].includes(executionLayer)) return null;
    return await require('./고유학습포집.js').captureDecisionTrace({
      spoolDir, source: 'locale_check_verdict', businessUnit: 'CONTENTS', taskSignature: 'fluency.locale_prefilter.verdict',
      executionLayer, provider, latencyMs, seed: `fluency:verdict:${batchHash}`,
      stateSnapshot: { lang, totalLines: 총줄수, l0FailedCount: l0파손수 },
      candidateActions: ['all_pass', 'needs_review', 'mixed_verdict'],
      chosenAction: { route, passCount: 통과수, reviewCount: 불합격수 },
    });
  } catch { return null; }
}

/**
 * L1 문법 1차 점수. 줄들 = [{ id?, 원문?, 글|번역 }]. 원문은 보내지 않는다(현지어대조의 「원문을 안 보는 문법 채점」과 같은 전제).
 * → { ok, fallback, reason?, 확신: [줄…], System2: [줄…], L0불합격: [{ 줄, 사유 }], 점수: { id: score } }
 *   L0에서 걸린 줄은 L0불합격에도, System2에도 넣는다(정밀 검수 대상). 판단모델이 미가용이면 L0을 지난 줄도 전부 System2.
 */
async function L1문법선필터(줄들, { 언어코드, decide, env = process.env, allowPaid = true, 연결 = require('./판단모델연결.js'), spoolDir } = {}) {
  const 목록 = Array.isArray(줄들) ? 줄들 : [];
  const 글 = (z) => (typeof z === 'string' ? z : String(z?.글 ?? z?.번역 ?? ''));
  const 원 = (z) => (typeof z === 'string' ? '' : String(z?.원문 ?? ''));
  const L0불합격 = [], 지남 = [];
  for (const z of 목록) {
    const r = L0줄검사(원(z), 글(z), 언어코드);
    if (r.통과) 지남.push(z); else L0불합격.push({ 줄: z, 사유: r.사유 });
  }
  const 기본 = { L0불합격, 점수: {} };
  const task = 'fluency.locale_prefilter.verdict';
  const stateSnapshot = { lang: 언어코드정리(언어코드) || 'unknown', totalLines: 목록.length, l0FailedCount: L0불합격.length };
  const choices = ['all_confident', 'mixed_route', 'all_system2'];
  const 모두System2 = (reason) => ({ ok: false, fallback: true, reason, ...기본, 확신: [], System2: [...L0불합격.map((x) => x.줄), ...지남] });
  async function 완료(result) {
    if (!목록.length) return result;
    try {
      const { sha256Hex } = require('./cortex-common.cjs');
      const 줄해시 = 목록.map(z => [sha256Hex(원(z)), sha256Hex(글(z))]);
      const confidentCount = result.확신.length;
      const route = confidentCount === 목록.length ? 'all_confident' : confidentCount ? 'mixed_route' : 'all_system2';
      await require('./고유학습포집.js').captureDecisionTrace({
        spoolDir, source: 'locale_grammar_prefilter', businessUnit: 'ACADEMY', taskSignature: task,
        executionLayer: !지남.length ? 'L0_CODE' : !result.ok ? 'L2_SYSTEM2_LLM'
          : result.provider === 'synk-sovereign' ? 'L1_SOVEREIGN_MODEL' : 'L1_EXTERNAL_DECISION',
        provider: !지남.length ? 'l0-locale-rule' : result.provider || 'system2-fallback',
        stateSnapshot, candidateActions: choices,
        chosenAction: { route, confidentCount, system2Count: result.System2.length },
        seed: 'fluency:prefilter:' + sha256Hex(JSON.stringify([언어코드, 줄해시, route, confidentCount, result.System2.length,
          ...(result.reason === 'sovereign_all_system2' ? ['synk-sovereign'] : [])])),
      });
    } catch { /* 포집 실패는 문법 판정에 영향을 주지 않는다. */ }
    return result;
  }
  if (!지남.length) return 완료({ ok: true, fallback: false, ...기본, 확신: [], System2: L0불합격.map((x) => x.줄) });
  // 집계만으로 줄을 통과시키지 않는다. 전부 정밀 검사하는 경우에만 외부 L1을 생략한다.
  try {
    // 호출자가 명시한 채점기는 기존 판단모델 연결과 같이 우선한다.
    const 답 = typeof decide === 'function' ? null : await 연결.tryDecideChoice?.({
      provider: 'synk-sovereign', dataClass: 'public_non_pii', env, choices,
      sovereignState: { task, ...stateSnapshot }, question: '선필터 경로 판정',
    });
    if (답?.ok === true && 답.choice === 'all_system2') {
      return 완료({ ok: true, fallback: false, provider: 'synk-sovereign', reason: 'sovereign_all_system2',
        ...기본, 확신: [], System2: [...목록],
        적용: true, 공급자: 'synk-sovereign', 통과: false, L2전환필요: true, 사유: 'sovereign_all_system2',
        불합격: [], 모호: [...목록] });
    }
  } catch { /* 고유 판정이 없으면 기존 줄별 채점을 계속한다. */ }
  const 코드 = 언어코드정리(언어코드) || String(언어코드 ?? '').slice(0, 20);
  const 확신 = [], System2 = L0불합격.map((x) => x.줄);
  let provider = null;
  for (let i = 0; i < 지남.length; i += 한번최대) {
    const 조각 = 지남.slice(i, i + 한번최대);
    const questions = Object.fromEntries(조각.map((z, j) => [`l${i + j}`, {
      instructions: `언어(${코드}) 문장의 문법과 자연스러움만 채점한다. 원문 · 의도는 모른다고 본다. 문장: ${글(z)}`,
      criteria: [...문법루브릭],
    }]));
    // allowPaid: false(구독 회차)면 브리지가 유료 키를 고르지 않는다(r3 GB4).
    const 답 = await 연결.tryDecideScore({ dataClass: 연결.PUBLIC, state: `현지어 문법 1차 채점(${코드})`, questions, decisionFn: decide, env,
      ...(allowPaid === false ? { allowPaid: false } : {}) });
    if (!답?.ok) return 완료(모두System2(답?.reason || 'decision_unavailable'));
    provider = 답.provider || provider;
    조각.forEach((z, j) => {
      const id = `l${i + j}`;
      const s = 답.answers?.[id]?.score;
      기본.점수[typeof z === 'object' && z?.id != null ? String(z.id) : id] = typeof s === 'number' ? s : null;
      if (typeof s === 'number' && s >= 확신문턱) 확신.push(z); else System2.push(z);
    });
  }
  return 완료({ ok: true, fallback: false, provider, ...기본, 확신, System2 });
}

/**
 * L0 사유 가운데 명백한 기계 파손(빈 번역 · 제어문자 · 미치환 {{…}} 템플릿)만 고른다(r3 GB11). 문자 체계 · 숫자 · 길이 경고는
 * 「케이팝 → K-POP」 · 「50% 할인 → Тал үнээр」 같은 정상 의역일 수 있어 검수를 멈추는 근거로 쓰지 않는다.
 */
const 기계파손사유 = Object.freeze(['빈 번역', '제어문자', '미치환 템플릿 변수']);
function L0기계파손(사유) {
  return (Array.isArray(사유) ? 사유 : []).filter((x) => 기계파손사유.includes(x));
}

/** 몽골어 L0(키릴 부재 · 빈 글 · 미치환 템플릿 · 핵심 연도 누락 등). 원문이 없으면(원문없음 모드) 빈 글로 넘긴다. */
const L0몽골어선검사 = (원문, 몽골어) => L0줄검사(원문 ?? '', 몽골어, 'mn');

/** 몽골어 한 글의 L1 문법 1차 점수 → { ok, fallback, 확신, score, L0, reason? } */
async function L1몽골어문법필터(원문, 몽골어, opts = {}) {
  const 줄 = { id: 'mn', 원문: 원문 ?? '', 글: 몽골어 };
  const r = await L1문법선필터([줄], { ...opts, 언어코드: 'mn' });
  const L0 = L0몽골어선검사(원문, 몽골어);
  return { ok: r.ok, fallback: r.fallback, ...(r.reason ? { reason: r.reason } : {}), provider: r.provider ?? null,
    L0, 확신: r.확신.length === 1, score: r.점수.mn ?? null };
}

module.exports = { 포집현지어판정, L0줄검사, L1문법선필터, L0몽골어선검사, L1몽골어문법필터, L0기계파손, 기계파손사유, 언어코드정리, 핵심숫자, 문법루브릭, 확신문턱 };
