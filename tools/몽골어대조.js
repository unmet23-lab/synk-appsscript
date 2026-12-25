#!/usr/bin/env node
// 몽골어 사전 검문기. 막는 것은 뜻 틀림, 철자, 오해나 비속어 세 칸뿐이고 말맛은 고칠 곳 안내로만 낸다(2026-12-24).
//
// 왜 칸을 나눴나: 한 번에 「정상, 어색, 파손」을 매기던 판은 진짜 오역도 취향 차이도 「어색」 한 낱말로 냈다. 10월 3일 뒤로 통과가 하나도
//   없었고, 똑같은 글을 다시 넣으면 열에 하나 넘게 다른 판정이 나왔다. 틀렸다고 말할 수 있는 것만 막고, 더 나은 말이 있다는 의견은 안내한다.
//
// 어떻게 보나: 강한 모델은 역번역에서 깨진 문장도 뜻을 짐작해 고쳐 읽는다(2026-08-05). 그래서 서로 다른 것을 보는 눈 셋을 둔다.
//   원문을 숨긴 채 몽골어만 읽는 눈 — 철자, 오해나 비속어, 말맛
//   맞춤법 사전(spellcheck.mn, lib/몽골어맞춤법.js) — 의심 낱말을 위 눈에 건네 진짜 오타만 철자 칸에 넣게 한다.
//     모델은 `бүрт`(→`бүрд`)를 고쳐 읽고 지나쳤고 사전만 집었다. 그 낱말은 synk.im에 이미 나가 있었다(09-01).
//   원문과 「다듬지 않은 직역」을 나란히 보는 눈 — 뜻 틀림
//     낱말 하나를 바꿔치기한 문장(시험장 → 결혼식장)은 다른 눈이 모두 지나쳤다(09-02).
// 눈 하나라도 답을 못 내면 그 칸은 빈 칸이 아니라 「못 쟀다」이고, 통과를 내지 않는다.
// 이 도구는 거름망이다. 현지어 확인의 기준은 Opus, Fable, 카본의 세 겹 역번역 그대로다(유호님 11-02, 12-04).
// 문체 검사는 2026-09-17 유호님 요청으로 없앴다.
//
// 쓰는 법:  node tools/몽골어대조.js "<한국어 원문>" "<몽골어 번역문>"
//          node tools/몽골어대조.js --파일 <경로>   ← 실제 카피(여러 줄·따옴표)는 이쪽
//          --구독 을 붙이면 같은 픽을 Google AI 구독 통로(lib/제미나이구독호출.js · agy 로그인 계정)로 부른다.
//          무료 문이 몫 상한(429)에 막히면 같은 픽으로 그 구독 통로에 저절로 넘긴다(10-17) — --대체없음 이면 넘기지 않는다.
//          파일 형식 = 한국어 원문 블록 / 단독 줄 `---` / 몽골어 번역 블록
// 종료코드: 0=막는 세 칸이 비었다 · 2=고칠 곳이 있거나 못 잰 칸이 있다 · 1=실행 오류
// 키:      무료 문 = C:\Users\q1212\SYNK_보안\제미나이_무료.txt (git 밖 · env GEMINI_KEY_PATH_FREE 로 대체)
// 장부:    docs/_ops/몽골어검문.jsonl — 매 실행이 한 줄(통과·불통과 **둘 다**). `--파일` 모드면
//          대상 파일 지문으로 검사 당시 문안과 현재 원문을 대조할 수 있다.
//          공용 작업본에서 돌면 줄을 적은 뒤 그 장부만 곧바로 origin에 올린다(lib/장부올리기.js · 10-21). 워크트리는 그 세션 커밋에
//          같이 올리고, 자식으로 여러 번 부르는 묶음 실행기(몽골어출구 --태우기 등)는 SYNK_장부올리기=나중 으로 끝에 한 번 올린다.
// ⚠ 무료 티어는 입력이 구글 학습에 쓰일 수 있다 — 학생 개인정보 금지, 공개 카피 전용.
// ⚠ 신뢰 경계: 우리가 쓴 카피 검문용이다. 남이 보낸 몽골어(DM 등)를 넣는 용도가 아니다 —
//    본문이 프롬프트에 실리므로 외부 텍스트는 지시 주입 표면이 된다.

'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
// 모델·사고 수준은 모델정책이 정본이다(유호님 확정 "flash high" · 2026-08-05) — 여기 하드코딩하지 않는다.
// 이 파일의 「2.5-flash 는 신규 키에 404」 실측이 그 정본의 근거 중 하나로 들어가 있다.
const 정책 = require('./모델정책.js');
const { 맞춤법검사 } = require('./lib/몽골어맞춤법.js');
const { 마지막JSON } = require('./lib/그록호출.js');

/* HTTP 호출은 `tools/lib/제미나이호출.js` **한 통로**다(09-02) — 검수 러너의 gemini 레인과 같은 함수를 쓴다.
 * 재시도·타임아웃·스키마 처리를 여기 다시 적지 않는다(두 곳이 알면 갈린다). */
const { 제미나이, 재시도가능 } = require('./lib/제미나이호출.js');
const { 장부올리기, 장부올리기글 } = require('./lib/장부올리기.js');
// 트랙 3B #8 선검사는 늦게 읽는다 — 이 도구의 기존 의존(시험이 가짜로 바꾸는 모듈들)에 새 모듈을 끼우지 않는다.
const 선검사 = () => require('./lib/현지어선검사.js');
const L0몽골어선검사 = (...a) => 선검사().L0몽골어선검사(...a);
const L1몽골어문법필터 = (...a) => 선검사().L1몽골어문법필터(...a);

async function 포집몽골어판정(ko, mn, 통과, executionLayer, provider) {
  try {
    await 선검사().포집현지어판정({
      언어코드: 'mn', 총줄수: 1, 통과수: 통과 ? 1 : 0, 불합격수: 통과 ? 0 : 1,
      l0파손수: executionLayer === 'L0_CODE' ? 1 : 0, executionLayer, provider,
      항목지문: [지문(Buffer.from(`${ko}\0${mn}`, 'utf8'))],
    });
  } catch { /* 포집 모듈을 읽지 못해도 장부와 종료 코드는 유지한다. */ }
}

/* 🔄 09-10 — 검문의 API 기본 문은 정책 `기본용도()`(= 무료 「글」)다.
 * Vertex는 `--돈 --유료-api`를 함께 준 실행만 탄다. 아래 09-03·09-04 사연은 이전 판의 근거다.
 * (09-03 판) 검문은 기본이 **「글」 열쇠**(공짜 몫)다 — 유호 확정 09-03 「글은 공짜, 그림은 유료」.
 * 경로는 여기서 안 정한다(정본 = 모델정책.js `제미나이키경로(용도)` · 09-03 전엔 이 파일이 따로 알고 있었다).
 *
 * 🆕 09-04 — `--돈` 손잡이를 붙였다. 왜:
 *   공짜 몫으로는 검문 한 판(80요청)이 원리상 안 돈다(§2-감수 · 09-03 실측).
 *   🔑 [09-05] 그 판정의 정본은 `모델정책.js` 의 `돈열쇠판정()` 하나다 — 한도 숫자를 여기 다시
 *     적지 않는다. 09-04 까지 두 파일이 이 사실을 **반대로** 알고 있었다(저기선 「여유가 크다」).
 *   그래서 검문 ①②가 09-02 저녁부터 멈춰 있었다. 09-04 에 무료 크레딧 $300 이 Vertex 문에
 *   실제로 붙으면서(프로브 초록) **그 벽 없이 대량으로 돌릴 자리**가 생겼다.
 * 대량 유료 실행도 기본으로 승격하지 않고 손잡이로만 남긴다. */
const 열쇠용도 = process.argv.includes('--글') ? '글' : (process.argv.includes('--돈') ? '돈' : 정책.기본용도());
/* 🆕 10-14 — `--구독`: 같은 픽을 **Google AI Pro 구독 통로**(`lib/제미나이구독호출.js`)로 부른다.
 *   왜: 무료 API 몫(하루 20발)이 10-14 아침 9시에 풀리자마자 다시 차서 LAB 몽골어판 검문이 두 번 막혔다.
 *   API 키·Vertex·결제를 쓰지 않고, 그 통로가 서빙 모델이 요청과 같은지 확인한다(다르면 멈춘다 · 자동 대체 없음).
 *   기본 문은 그대로 무료 API다 — 이 손잡이를 준 실행만 구독으로 간다. */
const 구독문 = process.argv.includes('--구독');
/* 🆕 10-17 — 무료 문이 몫 상한(429)에 막히면 같은 픽으로 구독 통로에 저절로 넘긴다(lib/제미나이호출.js 의 구독대체).
 *   왜: 하루 20발이 아침에 다시 차서 검문이 멈추던 일을 손으로 --구독 붙여 다시 돌리지 않게(유호 「무료 다 쓰면 울트라로」).
 *   --대체없음 이면 넘기지 않고 지금처럼 실패한다. 대량 실행 도구는 이 손잡이를 기본으로 준다(구독 몫 보호). */
const 대체없음 = process.argv.includes('--대체없음');
const 제미나이픽 = 정책.제미나이설정(); // 기본 = gemini-3.8-flash / thinking_level=high (유호 지시 09-03)
const 기본모델 = 제미나이픽.model;

/* 구독 통로는 그 파일의 비동기 「부르기」가 **자식 프로세스로** 부른다(agy 를 동기로 기다리는 동안 먼저 띄운
 * 맞춤법 요청이 멈추지 않게). 이 길에서만 가져온다(검문 판정 시험은 정해 둔 의존만 허용한다). */
async function 구독으로부르기(model, prompt, { schema, thinking } = {}) {
  // 12-07 역할 차례 — 현지어 대조는 unmet23 계정부터 쓰고, 막히면 다음 계정으로 넘긴다(tools/lib/제미나이역할.js)
  // 12-18 유호님 「옮겨 줘」 — 공개 카피 전용 도구라 같은 Ultra 계정의 AI 스튜디오 놀이터(같은 카본 · 하이드로젠 high)가 먼저 받고, 막히면 agy로 한 번 넘긴다
  const 기록 = await require('./lib/제미나이구독호출.js').부르기({ model, prompt, schema, thinking: thinking || 'high', 역할: '현지어대조', 스튜디오먼저: true });
  // 답한 계정(계정 폴더면 기록.account, 없으면 이 PC의 기본 로그인) — 화면의 구독 문 줄에 적는다
  return { text: String((기록 && 기록.text) || ''), model: 실제구독모델(기록), 계정: 기록 ? (기록.account || '기본 로그인') : null };
}

/* 구독 통로 기록에서 실제로 부른 모델 이름(12-03 GA8 · CA3) — 기록 꼴(selectedModel · modelVersion)과 다른 꼴(servedModel · model)을 다 읽는다.
 * 화면의 「구독 통로에서는 …」 · 「같은 모델」은 요청 이름으로 짐작하지 않고 실제로 부른 호출의 이 값으로 적는다. */
function 실제구독모델(기록) {
  if (!기록 || typeof 기록 !== 'object') return null;
  for (const 칸 of ['selectedModel', 'servedModel', 'model', 'modelVersion']) {
    if (typeof 기록[칸] === 'string' && 기록[칸].trim()) return 기록[칸].trim();
  }
  return null;
}
/* 실제 구독 모델이 요청과 같은 모델인가 — 구독 이름은 수준을 붙인 slug(gemini-4-carbon-high)라 「요청-」으로 시작하면 같다. */
const 같은모델 = (요청, 실제) => !!실제 && (실제 === 요청 || 실제.startsWith(`${요청}-`));
/* 기록에 모델 칸이 없을 때만 — 실제로 넘긴 호출의 요청 모델 · 사고 수준으로 구독 통로가 고르는 모델을 계산한다. 못 고르면 null(「확인 못 함」). */
function 구독모델계산(요청, thinking) {
  try { return require('./lib/제미나이구독호출.js').구독모델(요청, thinking || 'high'); } catch { return null; }
}

// 키 파일에서 키만 뽑는다. 아는 접두어(AIza·AQ.·sk-)를 우선하고,
// 못 알아보는데 토큰이 여럿이면 — 아무거나 집어 조용히 401을 만드느니 — 크게 실패한다.
function 키추출(raw) {
  const tokens = String(raw).replace(/^\uFEFF/, '').trim().split(/\s+/).filter(Boolean);
  const known = tokens.find((t) => /^(AIza|AQ\.|sk-)/.test(t));
  if (known) return known;
  if (tokens.length === 1) return tokens[0]; // 새 형식 대비 — 단일 토큰이면 그것이 키다
  return null;
}

/* 검사 이력은 참고 자료이며 현재 번역의 검토를 대신하지 않는다. */
function 실물에서뽑기(text) {
  /* 🔴 09-06 — HTML 주석(`<!-- 몽골어검문: 대상 -->`)이 그대로 실려 나갔다. 다섯 층이 전부 그걸
     «본문»으로 읽는다: 맞춤법 자는 모르는 낱말로 세고, 뜻 대조는 「원문에 없는 문장」으로 센다. */
  const 줄들 = String(text)
    .replace(/^﻿/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/);
  const 뽑음 = [];
  for (const raw of 줄들) {
    let l = raw.trim();
    if (!l) continue;
    if (/^-{3,}$/.test(l)) continue;                 // 장 구분
    if (/^[가-힣]+:\s/.test(l)) continue;             // 머리말 (훅: · 언어: · 마무리:)
    l = l.replace(/^#+\s*/, '')                       // 제목 표식
         .replace(/^>\s*/, '')                        // 인용
         .replace(/^[🔑🔴⚠✅⚪✖·]+\s*/u, '')          // 표식 글머리
         .replace(/\*\*(.+?)\*\*/g, '$1')             // 굵게
         .replace(/`([^`]+)`/g, '$1');                // 코드
    if (l) 뽑음.push(l);
  }
  /* 🔴 09-06 — 여기서 줄을 **빈칸으로** 이어 붙이고 있었다. 캐러셀 원고는 「제목 줄 + 본문 줄」이
     장마다 서는 슬라이드 묶음이고 제목 줄엔 마침표가 없다. 빈칸으로 이으면 제목이 다음 문장에
     한 문장으로 붙어(`…төлөвшдөг Хичээлээр…`) 문법 층이 **없는 파손**을 본다 — 09-06 검문에서
     캐러셀 넷이 「전건 탈락」한 까닭의 절반이 이것이다.
     ⇒ 줄바꿈으로 잇는다. 그러면 자가 «슬라이드 묶음»을 슬라이드 묶음으로 읽는다.
        (자를 먼저 의심한다 — [[zero-is-a-success-face-taxonomy]]) */
  return 뽑음.join('\n').trim();
}

/* --파일 모드: 한국어 블록 / 단독 줄 --- / 몽골어 블록. 형식이 어긋나면 null(크게 실패).
 * 🔴 09-06 — 몽골어«만» 든 원고에 `--원문` 없이 이 길로 들어오면 **조용히 엉뚱하게 갈렸다.**
 *   캐러셀 원고는 `---` 를 슬라이드 구분으로 쓰므로 첫 `---` 에서 잘리고, 앞의 머리말 네 줄이
 *   「한국어 원문」, 나머지 전부가 「몽골어 번역」이 된다. 그러면 뜻 대조 층이 «머리말 vs 본문»을
 *   재서 「원문에 없음 → …추가」를 여덟 줄씩 낸다 — 통째로 헛것이고, 그게 그대로 장부에 도장으로
 *   남았다(09-06 캐러셀 넷 「전건 탈락」의 나머지 절반).
 *   ⇒ 앞 토막에 한글이 한 자도 없으면 **짝 파일이 아니다.** 거절하고 `--원문` 을 가리킨다. */
function 파일분해(text) {
  const s = String(text).replace(/^\uFEFF/, '');
  const sep = /^[ \t]*---[ \t]*\r?$/m.exec(s);
  if (!sep) return null;
  const 원문 = s.slice(0, sep.index).trim();
  const 번역 = s.slice(sep.index + sep[0].length).trim(); // 번역 블록 안의 --- 는 번역에 남는다
  if (!원문 || !번역) return null;
  /* 🔑 «한글이 있나»를 날글로 물으면 안 된다 — 캐러셀 원고의 머리말이 `훅:`·`언어:` 라 한글이 있다.
     머리말·표식을 걷고 나서 몸통에 한글이 남는지 본다(그 걷는 자는 `실물에서뽑기` 하나다). */
  if (!/[가-힣]/.test(실물에서뽑기(원문))) return null;
  return { 원문, 번역 };
}

/* 모델은 글에 있는 말을 옮기며 따옴표, 문장부호, 대소문자를 바꾸고 「бүрт(사전 제안 бүрд)」처럼 고칠 말까지 붙인다. 그래서 글자와 숫자만 견준다.
 * 글자 그대로 견주던 때에는 이런 지적이 조용히 버려져, 틀린 철자와 비속어를 짚고도 통과가 됐다(2026-12-25 깨 보기). */
const 견줄꼴 = (t) => String(t ?? '').normalize('NFC').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function 글에있나(문제, 글) {
  const 온 = 견줄꼴(문제);
  if (!온 || 글.includes(온)) return !!온;
  // 고칠 말이나 다른 낱말을 잇는 기호는 모델마다 다르다(→ : – · [ ] 줄바꿈). 기호를 고르지 않고 모두 가른 뒤, 한국어 이름표를 뗀 맨 앞 조각이 글의 낱말이면 찾은 것이다
  const 첫조각 = 문제.split(/[^\p{L}\p{M}\p{N} ]+/u).map((t) => 견줄꼴(t.replace(/^[\p{Script=Hangul} ]+/u, ''))).find(Boolean);
  return !!첫조각 && ` ${글}`.includes(` ${첫조각}`);
}

/** 원문을 숨기고 몽골어만 읽는 눈의 답 → { 철자, 오해, 말맛, 못찾음 }. 못 읽으면 null.
 *  글에 없는 말을 짚은 지적은 「못찾음」에 두고, 그것이 막는 칸(철자, 오해)의 전부면 그 칸은 비었다고 하지 않고 못 쟀다(null)고 한다. */
function 글답읽기(답, mn) {
  const 지적 = 마지막JSON(답)?.지적;
  if (!Array.isArray(지적)) return null;
  const 고른글 = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const 글 = 견줄꼴(mn), 결과 = { 철자: [], 오해: [], 말맛: [], 못찾음: [] }, 못잰칸 = new Set();
  for (const x of 지적) {
    const 문제 = 고른글(x?.문제), 이름 = 고른글(x?.칸);
    const 칸 = /철자|맞춤법/.test(이름) ? '철자' : /오해|비속/.test(이름) ? '오해' : /말맛/.test(이름) ? '말맛' : null;
    if (칸 && 글에있나(String(x?.문제 ?? ''), 글)) { 결과[칸].push(`${문제} → ${고른글(x.고칠말)}: ${고른글(x.까닭)}`); continue; }
    결과.못찾음.push(`${이름 || '칸 없음'}: ${문제 || '(빈 인용)'}`);
    for (const k of 칸 ? [칸] : ['철자', '오해']) if (k !== '말맛') 못잰칸.add(k); // 칸 이름을 모르면 어느 막는 칸인지 알 수 없다
  }
  for (const k of 못잰칸) if (!결과[k].length) 결과[k] = null;
  return 결과;
}

/** 원문과 직역을 나란히 보는 눈의 답 → 뜻이 틀린 곳. 못 읽으면 null */
function 뜻답읽기(답) {
  const 틀림 = 마지막JSON(답)?.틀림;
  return Array.isArray(틀림) ? 틀림.map((x) => `${x.원문} → ${x.번역}: ${x.까닭}`) : null;
}

/** 네 칸을 보고 마지막 말을 정한다. 칸이 null이면 못 잰 것이고, 말맛은 무엇이 들었든 막지 않는다 */
function 마지막말(칸, { 원문없음 = false } = {}) {
  const 막는칸 = { '뜻 틀림': 칸.뜻, 철자: 칸.철자, '오해나 비속어': 칸.오해 };
  if (원문없음) delete 막는칸['뜻 틀림'];
  const 걸림 = Object.entries(막는칸).filter(([, v]) => v?.length).map(([k, v]) => `${k} ${v.length}`);
  const 못잼 = Object.entries(막는칸).filter(([, v]) => !v).map(([k]) => k);
  if (걸림.length) return { 통과: false, 얼굴: '🔴 고칠 곳이 있다', 사유: 걸림.join(', ') };
  if (못잼.length) return { 통과: false, 얼굴: '🟠 못 쟀다', 사유: `층 미실행: ${못잼.join(', ')}` };
  if (원문없음) return { 통과: false, 얼굴: '🟡 반쪽', 사유: '철자와 오해나 비속어는 비었다. 한국어 원문이 없어 뜻은 안 쟀다' };
  return { 통과: true, 얼굴: '✅ 기계 검문 통과', 사유: '막는 세 칸이 비었다' };
}

// 원문↔역번역을 공백 토큰 LCS 로 대조해 다른 곳만 표식한다. 3초 눈검사용 — 의미 판정이 아니다.
// 기본 표식은 ⟦⟧ — «» 는 몽골어 표준 인용부호라 본문과 충돌한다.
function 토큰대조(원문, 역번역, 표식) {
  const mark = 표식 || ((t) => `⟦${t}⟧`);
  const A = String(원문).split(/\s+/).filter(Boolean);
  const B = String(역번역).split(/\s+/).filter(Boolean);
  const dp = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keepA = new Set(), keepB = new Set();
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { keepA.add(i); keepB.add(j); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return {
    원문표시: A.map((t, k) => (keepA.has(k) ? t : mark(t))).join(' '),
    역번역표시: B.map((t, k) => (keepB.has(k) ? t : mark(t))).join(' '),
    다른토큰: (A.length - keepA.size) + (B.length - keepB.size),
    전체토큰: A.length + B.length,
  };
}

/* 검사 이력은 참고 자료이며 현재 번역의 검토를 대신하지 않는다. */
const ROOT = path.resolve(__dirname, '..');
const 장부경로 = () => process.env.SYNK_MN_LEDGER || path.join(ROOT, 'docs', '_ops', '몽골어검문.jsonl');

function 지문(buf) {
  /* 이 장부는 텍스트 원고의 내용 드리프트를 잰다. Git checkout의 LF↔CRLF 변환은
   * 내용 변경이 아니므로 줄끝을 고른 뒤 지문을 낸다. 그렇지 않으면 Windows에서 찍은
   * 도장이 Linux CI에서 네 벌 모두 무효가 된다(2026-09-10 재현). */
  const text = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf);
  return crypto.createHash('sha256').update(text.replace(/\r\n?/g, '\n'), 'utf8').digest('hex').slice(0, 12);
}

/** @returns {string|null} 실패 사유(없으면 null) — 부르는 쪽이 «말할» 재료다. */
function 장부쓰기(줄) {
  try {
    const p = 장부경로();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, JSON.stringify(줄) + '\n', 'utf8');
    return null;
  } catch (e) {
    return e.message;
  }
}

const 글자 = { type: 'string' };
const 목록 = (properties) => ({ type: 'array', items: { type: 'object', properties, required: Object.keys(properties) } });
const 글스키마 = { type: 'object', properties: { 지적: 목록({ 칸: { ...글자, enum: ['철자', '오해', '말맛'] }, 문제: 글자, 고칠말: 글자, 까닭: 글자 }) }, required: ['지적'] };
const 뜻스키마 = { type: 'object', properties: { 틀림: 목록({ 원문: 글자, 번역: 글자, 까닭: 글자 }) }, required: ['틀림'] };

const 글물음 = (mn, 의심 = []) => [
  '몽골어 글이다. 몽골 사람이 읽는다고 보고 고칠 곳만 찾아라. 원문과 의도는 모른다고 가정한다.',
  '철자: 철자, 어미, 격, 일치가 틀려 누가 봐도 잘못 쓴 곳.',
  '오해: 몽골 사람이 욕이나 성적인 말, 놀림으로 듣거나 전혀 다른 뜻으로 알아들을 곳.',
  '말맛: 틀리지는 않았지만 더 자연스러운 말이 있는 곳. 많아야 셋.',
  '짧은 조각, 구어체, 말줄임, 이름, 외래어, 일부러 넣은 한국어, {이름} 같은 자리표시는 틀린 것이 아니다. 틀렸다고 확신하지 못하면 말맛에 넣고, 고칠 곳이 없으면 빈 배열을 낸다.',
  '문제에는 글에 있는 글자를 그대로 옮기고, 까닭은 한국어로 짧게 적는다.',
  ...(의심.length ? [`맞춤법 사전이 모르는 낱말이다. 이름이나 외래어면 넘기고 잘못 쓴 것이면 철자에 넣는다: ${의심.join(', ')}`] : []),
  '', mn,
].join('\n');

const 뜻물음 = (ko, mn, 역번역) => [
  '한국어 원문, 몽골어 번역, 그 번역을 다듬지 않고 되옮긴 직역이다. 번역만 읽은 몽골 사람이 원문과 다르게 알게 되는 곳만 찾아라.',
  '누가, 무엇을, 얼마나, 언제, 어디서, 하라는지 말라는지가 바뀌었거나 빠졌거나 없던 말이 더해진 곳이다.',
  '어순, 말투, 높임, 비슷한 낱말, 의역, 직역이라 어색한 한국어는 틀린 것이 아니다. 순서 번호나 그림 글자가 빠진 것, 누구에게 다는 답글인지 적어 둔 괄호를 옮기지 않은 것, 짧은 제목이나 단추 이름을 줄여 옮긴 것도 아니다.',
  '없으면 빈 배열을 낸다. 까닭은 한국어로 짧게 적는다.',
  '', '[원문]', ko, '', '[번역]', mn, '', '[직역]', 역번역,
].join('\n');

/** 맞춤법 사전에 묻는다. 순간 장애면 3초 쉬고 한 번만 다시 묻고, 시간당 몫이 찼으면 다시 묻지 않는다(벽에 대고 던지면 벽이 길어진다). 못 물었으면 null */
async function 사전묻기(mn) {
  const 첫답 = await 맞춤법검사(mn).catch(() => null);
  if (첫답 || /몫 초과|429/.test(맞춤법검사.마지막사유 || '')) return 첫답;
  await new Promise((r) => setTimeout(r, 3000));
  return 맞춤법검사(mn).catch(() => null);
}

async function main() {
  const argv = process.argv.slice(2);
  let ko, mn, 대상 = '(인자)', 대상지문 = null;
  if (argv[0] === '--파일') {
    if (!argv[1] || !fs.existsSync(argv[1])) {
      console.error('실행 오류: --파일 뒤에 실재하는 경로가 필요하다');
      process.exit(1);
    }
    /* `--원문 <경로>` 를 주면 대상 파일은 «몽골어만» 든 실물(캐러셀 원고 등)로 읽는다.
     * 그래야 도장이 «짝 파일»이 아니라 실제로 고쳐지는 원고에 찍혀 드리프트를 잰다. */
    const 원문칸 = argv.indexOf('--원문');
    if (원문칸 > 0) {
      const 원문경로 = argv[원문칸 + 1];
      if (!원문경로 || !fs.existsSync(원문경로)) {
        console.error('실행 오류: --원문 뒤에 실재하는 한국어 파일 경로가 필요하다');
        process.exit(1);
      }
      ko = 실물에서뽑기(fs.readFileSync(원문경로, 'utf8'));
      mn = 실물에서뽑기(fs.readFileSync(argv[1], 'utf8'));
      if (!ko || !mn) {
        console.error('실행 오류: 뽑고 나니 한쪽이 비었다 — 파일이 머리말·기호뿐인가');
        process.exit(1);
      }
      대상 = path.relative(ROOT, path.resolve(argv[1])).replace(/\\/g, '/');
      대상지문 = 지문(fs.readFileSync(argv[1]));
    } else {
    const 쪼갬 = 파일분해(fs.readFileSync(argv[1], 'utf8'));
    if (!쪼갬) {
      console.error('실행 오류: 파일 형식이 아니다 — 한국어 원문 / 단독 줄 --- / 몽골어 번역 순이어야 한다');
      console.error('        (또는 `--원문 <한국어파일>` 을 주면 대상 파일을 몽골어 실물로 읽는다)');
      process.exit(1);
    }
      ko = 쪼갬.원문; mn = 쪼갬.번역;
      // 드리프트를 재는 자는 **파일 지문**이다 — 검문한 그 바이트가 그대로인지만 이게 안다.
      대상 = path.relative(ROOT, path.resolve(argv[1])).replace(/\\/g, '/');
      대상지문 = 지문(fs.readFileSync(argv[1]));
    }
  } else {
    // 플래그는 원문이 아니다 — 안 걸러내면 `--한증인` 이 한국어 원문 자리로 들어간다.
    [ko, mn] = argv.filter((a) => !a.startsWith('--'));
  }
  /* 🔑 **`--원문없음` — 한국어 짝이 없는 몽골어도 «잴 수 있는 만큼» 잰다**
   *   (2026-09-07 · 유호 확정 「몽골어가 들어가는 모든 번역은 노출 전에 1차 검수를 지난다」).
   *   실측이 이 갈래를 부른다: 학생 화면 코드의 몽골어 조각 880개 중 한국어 짝을 자동으로 뽑을 수
   *   있는 것은 열셋뿐이었다. 나머지를 «못 잰다»로 두면 877개가 영영 아무 겹도 안 지난다.
   *   🔴 **이건 반쪽이다.** 뜻 틀림은 원문이 있어야 서는 칸이라 여기서는 «안 쟀다»로 남는다.
   *   ⇒ 못 잡는 것 = **뜻이 딴 데로 간 번역**(가장 위험한 갈래). */
  const 원문없음 = argv.includes('--원문없음');
  /* 🔑 인자가 «하나»뿐이면 그것이 몽골어다 — 위의 구조분해가 첫 자리(ko)에 넣어 두므로 옮긴다.
   *   안 옮기면 몽골어가 「한국어 원문」 자리에 앉아 아무 층도 안 돈다(09-07 에 그 자리를 밟았다). */
  if (원문없음) {
    if (ko && !mn) { mn = ko; }
    ko = '';
  }
  if (!mn || (!ko && !원문없음)) {
    console.error('쓰는 법: node tools/몽골어대조.js "<한국어 원문>" "<몽골어 번역문>"');
    console.error('        node tools/몽골어대조.js --파일 <경로>   (한국어 / --- / 몽골어)');
    console.error('        node tools/몽골어대조.js --원문없음 "<몽골어>"   (짝이 없을 때 · 뜻은 안 재는 반쪽)');
    console.error('        뒤에 --돈 --유료-api 를 붙인 실행만 Vertex 종량제 문으로 간다.');
    console.error('        뒤에 --구독 을 붙이면 Google AI 구독 통로(agy 로그인 계정)로 간다(API 키·결제 없음).');
    console.error('        무료 몫이 차면 구독 통로로 저절로 넘긴다. 넘기지 않으려면 --대체없음.');
    process.exit(1);
  }
  if (구독문 && (argv.includes('--돈') || argv.includes('--글'))) {
    console.error('실행 오류: --구독 은 --돈·--글 과 함께 줄 수 없다 — 문은 하나만 고른다');
    process.exit(1);
  }
  if (!구독문 && 열쇠용도 === '돈') 정책.유료API요구('몽골어 검문의 Gemini Vertex AI');
  /* 트랙 3B #8(12-12): SYNK_ENABLE_L1_LOCALCHECK=1이면 LLM 앞에 L0 기계 파손 선검사를 돌린다(키릴 0자 · 빈 글 · 미치환 {{…}} · 핵심 연도 누락 등).
   *   인자 충돌(--구독 · --돈 · --글)과 유료 API 요구 검사를 먼저 지난 뒤에만 돈다(잘못된 인자로 장부에 검수 필요가 남지 않게).
   *   L0에 걸리면 Gemini를 부르지 않고 고칠 곳으로 장부에 남긴다. L0을 지나면 L1 문법 1차 점수를 참고로 찍고 아래 세 눈은 그대로 돈다
   *   (L1 점수는 통과 근거가 아니다). */
  if (process.env.SYNK_ENABLE_L1_LOCALCHECK === '1') {
    const L0 = L0몽골어선검사(ko, mn);
    // r3 GB11: 명백한 기계 파손(빈 번역 · 제어문자 · 미치환 {{…}})만 바로 멈춘다. 문자 체계 · 숫자 · 길이 경고는 정상 의역일 수 있어
    // (케이팝 → K-POP, 50% 할인 → Тал үнээр) 경고만 남기고 아래 LLM 정밀 검수를 그대로 돈다.
    const 파손 = 선검사().L0기계파손(L0.사유);
    if (파손.length) {
      const 사유 = `L0 기계 파손: ${파손.join(' · ')}`;
      console.log(`\n■ 종합: 🔴 고칠 곳이 있다 (${사유}). 모델은 부르지 않았다`);
      const 실패 = 장부쓰기({ 시각: new Date().toISOString(), 대상, 대상지문, 번역지문: 지문(Buffer.from(String(mn), 'utf8')),
        통과: false, 사유, 칸: { 뜻: null, 철자: 파손.length, 오해: null, 말맛: null } });
      if (실패) console.log(`⚠ 장부에 못 남겼다(${실패}) — 이 검문은 «셈에 안 잡힌다»: ${장부경로()}`);
      await 포집몽골어판정(ko, mn, false, 'L0_CODE', 'l0-locale-rule');
      process.exitCode = 실패 ? 1 : 2;
      return;
    }
    if (!L0.통과) console.log(`   ⚠ L0 경고(멈추지 않음): ${L0.사유.join(' · ')} — 정상 의역일 수 있어 아래 정밀 검수가 판단한다`);
    // r3 GB4: --구독 회차는 유료 API 키를 쓰지 않는다.
    const L1 = await L1몽골어문법필터(ko, mn, 구독문 ? { allowPaid: false } : {}).catch(() => null);
    if (L1?.ok && typeof L1.score === 'number') console.log(`   L1 문법 1차 점수: ${L1.score}/3${L1.확신 ? ' (확신)' : ' (정밀 검수 대상)'} — 참고값, 아래 층은 그대로 돈다`);
    else console.log(`   L1 문법 1차 점수: 건너뜀(${L1?.reason || (L1?.ok ? 'L0 경고 줄은 정밀 검수로 바로 간다' : 'decision_unavailable')})`);
  }
  let key = null;
  if (!구독문 && 열쇠용도 === '글') {
    const keyPath = 정책.제미나이키경로('글');
    if (!fs.existsSync(keyPath)) {
      console.error('실행 오류: ' + 정책.제미나이키안내('글'));
      process.exit(1);
    }
    key = 키추출(fs.readFileSync(keyPath, 'utf8'));
    if (!key) {
      console.error(`실행 오류: 키 파일에서 키를 못 골랐다(토큰 여러 개·아는 접두어 없음) → ${keyPath}`);
      process.exit(1);
    }
  }
  const model = process.env.GEMINI_MODEL || 기본모델;
  const thinking = model === 제미나이픽.model ? 제미나이픽.thinking_level : undefined;
  /* 10-18 유호님 「그게 낫겠다」: 문법 채점은 아르곤, 직역 역번역은 flash. 같은 초안에서 문법 층은 flash 1개·아르곤 3개를 잡았고,
   * 역번역은 아르곤이 의도를 짐작해 고쳐 읽었다(хүй → 「배꼽」, flash는 「탯줄」 — 현장 노트 AI_CLI). 아르곤은 Ultra 계정 agy(구독 문)에만 있어
   * 구독 문일 때만 쓴다. GEMINI_GRAMMAR_MODEL로 바꿀 수 있고, GEMINI_MODEL만 주면 두 층 모두 그 모델이다(비교 시험용).
   * 11-11 유호님 「제미나이 검수는 전부 카본(max)」 — 판정인 문법 층은 gemini-4-carbon high(agy의 가장 높은 수준). 역번역은 판정이 아니라
   * 일부러 곧이곧대로 옮기는 층이라(똑똑한 모델은 틀린 줄을 고쳐 읽는다 — 위 хүй 실측) flash 그대로 둔다. */
  const 문법모델 = process.env.GEMINI_GRAMMAR_MODEL || (process.env.GEMINI_MODEL ? model : (구독문 ? 'gemini-4-carbon' : model));
  const 문법사고 = 문법모델 === model ? thinking : 'high';
  const 색 = process.stdout.isTTY ? (t) => `\x1b[31m${t}\x1b[0m` : undefined;

  // 무료 티어 분당 상한을 나란히 때리지 않게 하나씩 부른다. 구독 통로는 부름마다 차례 줄을 따로 잡아 앞의 둘을 함께 부른다.
  // 프롬프트는 문과 상관없이 같다 — 문을 바꿔도 «같은 시험»이어야 장부의 결과끼리 견줄 수 있다.
  // 실제로 어느 문이 답했나를 호출마다 모은다 — 무료 문에서 시작해 구독으로 넘긴 호출은 「글→구독」이다.
  // 구독 통로로 간 호출(--구독 · 무료 몫 대체)은 층마다 요청 모델과 실제로 부른 구독 모델을 남긴다 — 화면 모델 줄은 실제로 부른 층만 적는다(GA8 · CA3).
  const 넘김들 = [];
  const 구독호출 = {};
  const 부르기 = async (층, prompt, 옵션, 쓸모델 = model) => {
    if (구독문) {
      const r = await 구독으로부르기(쓸모델, prompt, 옵션);
      구독호출[층] = { 요청: 쓸모델, 모델: r.model || 구독모델계산(쓸모델, 옵션.thinking), 계정: r.계정 };
      return r.text;
    }
    const r = await 제미나이(key, 쓸모델, prompt, { ...옵션, 용도: 열쇠용도, 상세: true, 구독대체: 열쇠용도 === '글' && !대체없음, 구독스튜디오먼저: true, 구독검수: true });
    if (r && typeof r === 'object') {
      if (r.대체) 넘김들.push({ ...r.대체, 층, 요청: 쓸모델, 모델: 실제구독모델(r) || 구독모델계산(쓸모델, 옵션.thinking) });
      return r.text;
    }
    return r;
  };
  /* 12-03 스키마를 붙인 호출이 빈 답으로 끝나면 같은 모델 · 같은 지시를 스키마 없이 한 번만 더 부른다(현지어대조.js와 같은 처리,
   * 현장 노트 AI_CLI 「몽골어대조.js --구독이 같은 묶음에서 agy가 빈 답을 냈다」). 다른 오류는 그대로 낸다. */
  const 눈부르기 = async (층, 물음, schema, 꼴) => {
    const 옵션 = { schema, thinking: 문법사고 };
    try { return await 부르기(층, 물음, 옵션, 문법모델); }
    catch (e) {
      if (!/빈 답/.test(String((e && e.message) || e))) throw e;
      return 부르기(층, `${물음}\n\n답은 아래 꼴의 JSON 한 덩어리만 낸다(설명 · 코드 울타리 없이): ${꼴}`, { thinking: 문법사고 }, 문법모델);
    }
  };
  const 맞춤법 = await 사전묻기(mn);
  const 의심 = (맞춤법?.의심 || []).map((w) => `${w}${맞춤법.제안[w]?.length ? `(사전 제안 ${맞춤법.제안[w].slice(0, 3).join(' · ')})` : ''}`);
  const 글눈 = () => 눈부르기('문법', 글물음(mn, 의심), 글스키마, '{"지적":[{"칸":"철자|오해|말맛","문제":"…","고칠말":"…","까닭":"…"}]}');
  /* 원문이 없으면 역번역을 «부르지 않는다» — 되돌려 놓고 견줄 원문이 없으니 한 발이 통째로 낭비다. */
  const 직역눈 = () => (원문없음 ? '' : 부르기('역번역',
    `다음 몽골어를 한국어로 "직역"해라. 자연스럽게 다듬지 말고 어색하면 어색한 채로, 문장 수와 순서를 그대로 유지해 옮겨라. 번역문만 출력.\n\n${mn}`,
    { thinking }));
  const [글답, 역번역] = 구독문 ? await Promise.all([글눈(), 직역눈()]) : [await 글눈(), await 직역눈()];
  const 뜻답 = 역번역 ? await 눈부르기('뜻', 뜻물음(ko, mn, 역번역), 뜻스키마, '{"틀림":[{"원문":"…","번역":"…","까닭":"…"}]}') : null;

  let 글칸 = 글답읽기(글답, mn) || { 철자: null, 오해: null, 말맛: null, 못찾음: [] };
  // 글에 없는 말을 짚은 답은 눈이 글을 잘못 옮긴 것이다. 막을 것이 달리 없으면 한 번만 다시 묻고, 그래도 그러면 못 잰 칸으로 둔다
  if (글칸.못찾음.length && !글칸.철자?.length && !글칸.오해?.length && (!글칸.철자 || !글칸.오해)) {
    console.log(`글에 없는 말을 짚어 한 번 더 묻는다: ${글칸.못찾음.join(', ')}`);
    글칸 = 글답읽기(await 글눈(), mn) || 글칸;
  }
  // 사전이 답을 못 냈으면 철자 칸은 못 잰 것이다. 모델이 이미 틀린 철자를 찾았으면 그것만으로 막는다
  const 칸 = { 뜻: 뜻답 ? 뜻답읽기(뜻답) : null, 철자: 맞춤법 || 글칸.철자?.length ? 글칸.철자 : null, 오해: 글칸.오해, 말맛: 글칸.말맛 };
  const { 통과, 얼굴, 사유 } = 마지막말(칸, { 원문없음 });

  /* 「어느 문으로 갔나」를 화면이 말한다 — 안 적으면 대량으로 돌린 뒤 「공짜로 돈 줄 알았다」가 된다.
   * 구독 문은 agy에서 빠진 gemini-3.8-flash를 같은 수준의 gemini-4-hydrogen으로 부른다(12-03) — 실제로 부른 이름을 같이 적는다.
   * 12-03 GA8 · CA3: 요청 이름으로 짐작하지 않고 실제로 부른 층의 구독 모델만 적는다. --구독 --원문없음은 역번역을 부르지 않으니
   * 역번역 모델(hydrogen)을 적지 않고, 무료 몫 대체가 다른 모델로 갔으면 「같은 모델」 대신 그 모델을 적는다. */
  const 다른구독 = (호출) => (호출 && 호출.모델 && !같은모델(호출.요청, 호출.모델) ? 호출.모델 : null);
  // 「모델:」 칸(model)을 실제로 쓴 층 — 역번역이 돌았으면 역번역, 아니면 model로 부른 문법 층
  const 본층 = 구독호출.역번역 || (문법모델 === model ? 구독호출.문법 : null);
  const 본구독 = 다른구독(본층);
  const 문법구독 = 문법모델 !== model ? 다른구독(구독호출.문법) : null;
  const 넘김모델 = (넘김) => (!넘김.모델 ? '구독 통로 모델 확인 못 함' : 같은모델(넘김.요청, 넘김.모델) ? '같은 모델' : `구독 통로 ${넘김.모델}`);
  const 넘김글 = [...new Set(넘김들.map(넘김모델))].length <= 1
    ? (넘김들.length ? 넘김모델(넘김들[0]) : '')
    : 넘김들.map((넘김) => `${넘김.층} ${넘김모델(넘김)}`).join(' · ');
  const 쓴계정 = [...new Set(Object.values(구독호출).map((h) => h.계정).filter(Boolean))];
  console.log(`모델: ${model}${thinking ? ' · thinking=' + thinking : ''}${본구독 ? ` (구독 통로에서는 ${본구독})` : ''}${문법모델 !== model ? ` (문법 채점은 ${문법모델} · thinking=${문법사고}${문법구독 ? ` · 구독 통로에서는 ${문법구독}` : ''})` : ''} · ${구독문
    ? `구독 문(Google AI 구독 · agy ${쓴계정.length ? `${쓴계정.join(' · ')} 계정` : '로그인 계정'} · API 키·결제 없음 · 서빙 모델 확인 · 학생 개인정보 금지)`
    : 넘김들.length
      ? `무료 몫 상한(${넘김들[0].사유}) → 구독 문으로 넘김(${넘김글} · agy 로그인 계정 · API 키·결제 없음)`
    : 열쇠용도 === '돈'
      ? '유료 문(Vertex · 무료 크레딧이 낸다 · 하루 몫 벽 없음)'
      : '무료 몫(하루 20발 · 학생 개인정보 금지)'}`);
  const 칸쓰기 = (이름, 줄들) => console.log(`  ${이름}: ${!줄들 ? '못 쟀다' : 줄들.length ? 줄들.map((t) => `\n    ${t}`).join('') : '없음'}`);
  console.log('\n■ 막는 칸');
  칸쓰기('뜻 틀림', 칸.뜻);
  칸쓰기('철자', 칸.철자);
  칸쓰기('오해나 비속어', 칸.오해);
  if (글칸.못찾음.length) console.log(`  글에서 못 찾은 지적(눈으로 본다): ${글칸.못찾음.join(', ')}`);
  if (!맞춤법) console.log(`  맞춤법 사전이 답하지 않았다: ${맞춤법검사.마지막사유 || '서비스에 못 닿았거나 응답 형식이 바뀌었다'}. 몫이 찼으면 한 시간 뒤에 한 번만 다시 돌린다.`);
  console.log('\n■ 말맛 (안내만, 막지 않는다)');
  칸쓰기('더 자연스러운 말', 칸.말맛);
  if (역번역) {
    const 대조 = 토큰대조(ko, 역번역, 색);
    console.log(`\n■ 원문과 다듬지 않은 직역\n  원문: ${대조.원문표시}\n  직역: ${대조.역번역표시}`);
  }
  console.log(`\n■ 종합: ${얼굴} (${사유})`);

  /* 장부 — 「이 문안이 검문을 지났나」를 세는 유일한 자리. 통과·불통과를 **둘 다** 남긴다:
   * 통과만 남기면 「검문했는데 걸렸다」와 「아예 안 했다」가 같은 모양이 된다. */
  const 실패 = 장부쓰기({
    시각: new Date().toISOString(),
    대상, 대상지문,
    번역지문: 지문(Buffer.from(String(mn), 'utf8')),
    모델: model, 사고: thinking || null, ...(문법모델 !== model ? { 문법모델 } : {}),
    문: 구독문 ? '구독' : (넘김들.length ? `${열쇠용도}→구독` : 열쇠용도),
    통과, 사유,
    칸: Object.fromEntries(Object.entries(칸).map(([k, v]) => [k, v ? v.length : null])), // null은 0이 아니라 못 쟀다는 뜻이다
  });
  if (process.env.SYNK_ENABLE_L1_LOCALCHECK !== '1') {
    await 포집몽골어판정(ko, mn, 통과, 'L2_SYSTEM2_LLM', String(문법모델 || model || 'gemini').slice(0, 40));
  }
  if (실패) console.log(`⚠ 장부에 못 남겼다(${실패}) — 이 검문은 «셈에 안 잡힌다»: ${장부경로()}`);
  else {
    console.log(`   장부: ${path.relative(ROOT, 장부경로()).replace(/\\/g, '/')}${대상지문 ? ` · 대상지문 ${대상지문}` : ' · (인자 모드 — 드리프트는 못 잰다)'}`);
    /* 공용 작업본이면 그 장부만 곧바로 origin에 올린다(10-21). 커밋 안 된 장부 줄이 공용 작업본에 쌓여 따라가기를 막고,
     *   장부를 읽는 CI(몽골어출구 시험)·다른 작업본은 그 줄을 못 봤다. 못 올려도 검문 결과·종료코드는 그대로다. */
    if (!process.env.SYNK_MN_LEDGER) {
      const 글대상 = /^(\.\.|[A-Za-z]:|\/)/.test(대상) ? '저장소 밖 글' : 대상;
      const 올림 = await 장부올리기([path.relative(ROOT, 장부경로()).replace(/\\/g, '/')], `chore(장부): 몽골어 검문 — ${글대상} ${통과 ? '통과' : 얼굴.replace(/^\S+ /, '')}`);
      const 줄 = 장부올리기글(올림, '검문 장부');
      if (줄) console.log(줄);
    }
  }

  /* 🔴 장부에 못 남긴 검문은 «셈에 안 잡힌다» — 통과였어도 종료코드 1(실행 오류)로 낸다(09-06 · 철학 4회차 G1 = 5회차 G3).
   *   0 을 내면 CI·배포 게이트가 「검문했다」로 읽는데 드리프트를 잴 장부 행이 없다 — 안 잰 것이 통과로 읽히는 병.
   *   0 = 검문 통과 + 장부에 남음 · 1 = 실행 오류(장부 실패 포함) · 2 = 검문 불통과. */
  /* 🔴 **`process.exit()` 를 부르면 안 된다**(09-08 실측 · 이 자리에서 100% 재현).
   *   제미나이(Vertex)를 부른 뒤 `process.exit()` 로 끊으면 노드가 종료 도중 죽는다:
   *     `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c, line 94`
   *   죽으면 우리가 정한 0·1·2 대신 **크래시 코드**(bash 127 · spawnSync 3221226505)가 나가고,
   *   이 도구를 자식으로 부르는 쪽은 판정을 「확인 불가」로 읽는다. 실제 피해:
   *   `tools/몽골어출구.js --태우기` 가 정상 판정 셋을 «막힘»으로 세고 세 개 만에 멈췄다(855개 대청소가 안 돌던 까닭).
   *   ⇒ 종료코드는 **`process.exitCode` 로 «적어 두고» 자연 종료**한다(같은 자리 실측: 크래시 0 · 코드 그대로 나간다).
   *   ⚠ 그러니 이 아래에 「끝나고 도는 것」을 붙이지 마라 — 여기서 끊지 않는다. */
  process.exitCode = 실패 ? 1 : (통과 ? 0 : 2);
}

module.exports = { L0몽골어선검사, L1몽골어문법필터, 키추출, 글스키마, 뜻스키마, 글물음, 뜻물음, 글답읽기, 뜻답읽기, 마지막말, 파일분해, 실물에서뽑기, 재시도가능, 토큰대조, 지문, 장부쓰기, 장부경로 };

if (require.main === module) {
  // 무료 몫이 차 구독으로 넘어가는 호출(lib/제미나이호출.js 구독대체)도 현지어 대조 차례로 고르게 역할을 물려준다(12-07)
  process.env.SYNK_AGY_ROLE ||= '현지어대조';
  main().catch((e) => {
    console.error('실행 오류:', e.message);
    process.exitCode = 1; // 위 §종료코드와 같은 까닭 — 호출 뒤 exit() 는 노드를 죽인다(09-08)
  });
}
