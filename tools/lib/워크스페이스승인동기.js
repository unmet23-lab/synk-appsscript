'use strict';
/**
 * 워크스페이스 운영 승인함 PC 동기화(2026-12-07, 설계 docs/설계_워크스페이스_운영승인함_20261207.md 2절).
 *
 * PC의 승인 상태(텔레그램액션 state · 시안승인 state)를 민감정보를 걷어 낸 판(snapshot)으로 만들어
 * 회사 서버 POST /api/ops-approvals/sync에 올리고, 같은 응답의 pendingDecisions(워크스페이스에서 내린 결정)를
 * 로컬 state에 멱등 반영한 뒤 그 decisionId를 ackIds로 돌려준다(2단계 확정). 회사 서버는 PC 실행기에 직접 닿지 않는다.
 *
 *   마스킹글(s) → 로컬 경로 · 이메일 · 전화번호 · 봇 토큰 · API 키 · vaultId를 [가림]으로
 *   스냅샷짓기({ env, repoRoot, 액션상태파일, 시안상태파일, 전환점검포함, clock, ackIds }) → 서버 스키마(ops-approvals.mjs)에 맞는 판
 *   await 동기화실행({ env, repoRoot, connect, dryRun = true, 액션상태파일, 시안상태파일, ack파일, 트리거, clock, … })
 *     실제로 반영한 결정은 ackIds로, 로컬에서 이미 끝났거나 없거나 지문이 달라 무효로 확정한 결정(고아 결정 포함)은 invalidAckIds로 돌려준다
 *   await 비차단동기화(옵션) — 실행기 앞뒤에서 부른다. 시험 자리 · 별도(격리) state · 실패 · 10초 초과는 건너뛰고 예외를 내지 않는다
 *
 * 안전: 시험 자리(NODE_TEST_CONTEXT)에서는 connect를 주입하거나 SYNK_OPS_APPROVAL_SYNC_ALLOW_TEST=1일 때만 네트워크를 쓴다.
 *       메일을 보내지 않는다. 올리는 칸은 화이트리스트로만 고르고, 글은 모두 마스킹한 뒤 서버 상한에 맞춰 자른다.
 * 시험: node --test tests/워크스페이스승인동기.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');

const 뿌리 = path.resolve(__dirname, '..', '..');
const 액션 = () => require('./텔레그램액션.js');
const 시안 = () => require('../시안승인.js');

const 경로들 = Object.freeze({ sync: '/api/ops-approvals/sync', logout: '/api/logout', media: '/api/ops-approvals/media' });
const 한도 = Object.freeze({ items: 200, bytes: 850 * 1024, title: 200, summary: 500, detail: 4500, label: 40, url: 1000, metaText: 200,
  patchFiles: 30, patchFile: 300, choices: 6, choiceName: 120, choiceDescription: 500, result: 300, ackIds: 200, handoff: 20, fingerprint: 128 });
const 최근ms = 14 * 24 * 3600_000;
const 종류바꿈 = Object.freeze({ 'reels-dm': 'reels-dm', 'server-patch': 'auto-patch', 'sales-followup': 'sales-followup', 'inquiry-reply': 'inquiry-reply', 'sales-outreach': 'sales-outreach' });
const 서버상태들 = Object.freeze(['pending', 'approved', 'rejected', 'executing', 'executing_reject', 'done', 'done_rejected', 'failed', 'needs_reconciliation', 'superseded']);
const 진행상태들 = Object.freeze(['pending', 'approved', 'rejected', 'executing', 'executing_reject']);
// 다시 보내도 결과가 같은(영구) 건너뜀 — 로컬에서 무효를 확정한 결정이라 invalidAckIds로 돌려줘 서버 대기에서만 지운다(「PC가 받음」으로 기록하지 않는다).
// busy · 오류 · 상태 파일 없음(STATE_MISSING)은 확정이 아니므로 돌려주지 않고 다음 동기화에 다시 받는다
// NOT_FOUND는 넣지 않는다 — 결정을 받은 직후 로컬 상태 파일에서 항목이 한 회차 빠진 것일 수 있어, 무효로 회신하면 서버 결정이 지워진다.
// 항목이 실제로 있으면서 끝났거나(NOT_PENDING) 지문이 달라졌을 때처럼 무효가 확인된 경우만 invalidAckIds로 돌려준다
const 영구건너뜀 = Object.freeze(['NOT_PENDING', 'FINGERPRINT_MISMATCH', 'INVALID_DECISION', 'INVALID_CHOICE', 'CHOICE_REQUIRED', 'UNKNOWN_KIND']);
const UUID꼴 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO꼴 = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/;
// 서버가 받지 않는 제어 문자 · 글 방향 뒤집기 문자(줄바꿈 · 탭은 여러 줄 칸에서만 남긴다)
const 제어 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// env에 NODE_TEST_CONTEXT 열쇠를 직접 넣어 넘겼으면 그 값을 먼저 본다 — 시험이 { ...env, NODE_TEST_CONTEXT: '' }로 운영 경로(격리 가드 · 끔 스위치 ·
// 시간제한)를 실제로 밟아 볼 수 있게. 운영에서는 env가 process.env라 판정이 그대로다
const 시험자리인가 = (env) => (env && Object.prototype.hasOwnProperty.call(env, 'NODE_TEST_CONTEXT') ? Boolean(env.NODE_TEST_CONTEXT) : Boolean(process.env.NODE_TEST_CONTEXT));

// ── 마스킹 ───────────────────────────────────────────────────────────────────

const 가림 = '[가림]';
const 가림식들 = [
  // 비밀값(앞에 둔다 — 경로 · 메일보다 길고 구체적인 꼴)
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bbot\d{6,}:[A-Za-z0-9_-]{20,}/g,
  /\b\d{6,}:[A-Za-z0-9_-]{20,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:sk|pk|rk)-(?:[A-Za-z0-9]+-)*[A-Za-z0-9_-]{8,}/g,
  /\bGOCSPX-[A-Za-z0-9_-]{8,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{8,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{8,}/g,
  /\bAIza[0-9A-Za-z_-]{10,}/g,
  /\bhf_[A-Za-z0-9]{10,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bya29\.[A-Za-z0-9._-]{10,}/g,
  // 보관함 id · 비밀 이름이 붙은 값
  /(["']?)vault[_-]?id\1\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/gi,
  /(["']?)(?:[A-Za-z0-9_-]*(?:api[_-]?key|secret|password|passwd|token|credential)s?)\1\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/gi,
  // 이메일 · 전화번호
  /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,
  /(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g,
  /(?<!\d)0(?:2|[3-6][1-5]|70|50\d?)[-.\s]\d{3,4}[-.\s]\d{4}(?!\d)/g,
  /\+82[-.\s]?1[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g,
  // 해외 전화번호 — 국제(+국가번호), 괄호 국번, 북미 10자리. 날짜 · ISO 시각 · 버전 번호 · 일반 정수는 걸리지 않는 꼴만
  /(?<![\w+])\+\d{1,3}[-.\s]?(?:\(\d{1,4}\)|\d{1,4})(?:[-.\s]?\d{2,4}){2,3}(?!\d)/g,
  /(?<!\d)\(\d{3}\)[-.\s]?\d{3}[-.\s]?\d{4}(?!\d)/g,
  // 국가번호 1을 붙인 북미 번호(1-415-555-0199 · 1.415.555.0199 · 1 415 555 0199) — 10자리 꼴보다 먼저 지나야 「1-」이 남지 않는다
  /(?<![\d-])1[-.\s][2-9]\d{2}[-.\s][2-9]\d{2}[-.\s]\d{4}(?!\d)/g,
  /(?<![\d-])[2-9]\d{2}[-.\s][2-9]\d{2}[-.\s]\d{4}(?!\d)/g,
  // 구분자 없는 북미 10자리([2-9]XX[2-9]XXXXXX)와 1을 붙인 11자리. 날짜(8자리) · 유닉스 초(1로 시작하는 10자리) ·
  // 유닉스 밀리초(13자리) · 영문자가 섞인 해시 · 점으로 이은 버전(1.2.3)은 자릿수 때문에 걸리지 않는다
  // 마침표는 경계로 본다 — 「연락처 2025550146.」 · 「2025550146.2025550147」도 가린다
  /(?<![A-Za-z0-9_-])1?[2-9]\d{2}[2-9]\d{6}(?![A-Za-z0-9_-])/g,
  // 로컬 경로(Windows 드라이브 · UNC · 환경변수 · 홈 · POSIX 절대 경로)
  /(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s"'<>|`]*/g,
  /\\\\[^\s\\"'<>|`]+\\[^\s"'<>|`]*/g,
  /%[A-Za-z_][A-Za-z0-9_]*%[\\/]?[^\s"'<>|`]*/g,
  /(?<![\w.~])~[\\/][^\s"'<>|`]*/g,
  /(?<![\w.:/\\-])\/(?:home|Users|tmp|var|opt|mnt|root|etc|private|srv|usr|Volumes|media|run|proc|dev|workspace|data|app)(?:\/[^\s"'<>|`]*)?/g,
  /file:\/\/[^\s"'<>|`]*/gi,
];

// 주소 바깥으로 남겨도 되는 꼬리: 닫는 「]」 뒤의 문장부호나 짧은 조사뿐이다(그 밖의 글은 주소의 일부일 수 있어 남기지 않는다)
const 주소꼬리 = /^\](?:에서는|에서|에게|에는|으로|이나|이랑|까지|부터|처럼|보다|하고|참고|에|의|을|를|은|는|이|가|과|와|로|도|만|나|랑)?[.,;:!?)]*$/;
// 「[」 바로 뒤에서 시작한 주소의 짝 맞는 「]」 위치(앞의 「[」를 깊이 1로 센다). 시작 위치부터 본다. 없으면 -1
function 닫는괄호(주소, 시작 = 0) {
  let 깊이 = 1;
  for (let i = 시작; i < 주소.length; i++) {
    if (주소[i] === '[') 깊이++;
    else if (주소[i] === ']' && --깊이 === 0) return i;
  }
  return -1;
}
// 영업 첫 연락 메일(12-14)의 길 표시(?from=out-shift-a3 · out-list-fb049b3c, 팔로업은 -f1 · -f2)는 개인정보도 토큰도 아니라 남긴다.
// https · 정확히 synk.im · 포트와 조각 없이 쿼리가 from 하나뿐이고 그 값이 정해진 꼴일 때만이다(카드에 보이는 글 = 나갈 글).
const 첫연락길꼴 = /^\?from=out-(?:shift|list)-[a-z0-9]{1,12}(?:-f[12])?$/;
const 첫연락길표시 = (u, 주소) => u.protocol === 'https:' && u.hostname === 'synk.im' && !u.port && !u.hash && 첫연락길꼴.test(u.search)
  && 주소 === `https://synk.im${u.pathname}${u.search}`;
/**
 * 본문 속 링크를 가린다. 덩어리는 공백 · 큰따옴표 · <, > · |로만 끊는다(작은따옴표와 대괄호는 덩어리 안에 둔다 —
 * https://operator:review'sample@example.test/a 전체를 한 주소로 본다).
 *   ① 인증정보 주소(첫 / 앞에 @): 통째로 [가림]이다. 「[」 바로 뒤에서 시작했고 쿼리(?) · 조각(#)이 전혀 없으며
 *      호스트 뒤에서 짝 맞는 「]」로 닫힐 때만 그 「]」와 뒤 조사를 남긴다([https://u:p@192.0.2.1]에서 → [[가림]]에서).
 *      그 밖에는 꼬리를 붙이지 않는다. ?나 #가 없을 때만 끝의 ASCII 문장부호(.,;:!?))를 덩어리 밖으로 돌려준다.
 *   ② 일반 주소: 「[」 바로 뒤에서 시작해 짝 맞는 「]」로 닫히면 그 앞까지만 주소다(쿼리 뒤에서 닫히면 꼬리가 조사일 때만).
 *      쿼리 · 조각이 있으면 공백 전까지 통째로 주소로 잡아 프로토콜 · 호스트 · 경로만 남긴다(쿼리 · 조각은 남기지 않는다).
 *      쿼리 · 조각이 없으면 ) } ' ` 앞에서 끊고 끝의 문장부호를 뗀다. tiktok.com/@계정처럼 / 뒤의 @는 인증정보가 아니다.
 *   주소 밖으로 돌려준 나머지 글도 다시 같은 규칙으로 본다(그 안의 다른 주소를 놓치지 않게).
 */
function 주소가림(입력) {
  return String(입력).replace(/https?:\/\/[^\s\u3000"<>|]+/gi, (전체, 자리, 원문) => {
    const 괄호시작 = 자리 > 0 && 원문[자리 - 1] === '[';
    const 질의 = /[?#]/.test(전체);
    const 인증 = /^https?:\/\/[^/\s@]+@/i.exec(전체);
    if (인증) {
      if (괄호시작 && !질의) {
        // 호스트는 첫 / 앞의 마지막 @ 뒤부터다(비밀번호 안의 「]」를 닫는 괄호로 보지 않는다)
        const 첫빗금 = 전체.indexOf('/', 전체.indexOf('//') + 2);
        const 앞부분 = 첫빗금 < 0 ? 전체 : 전체.slice(0, 첫빗금);
        const 닫힘 = 닫는괄호(전체, 앞부분.lastIndexOf('@') + 1);
        if (닫힘 > 0 && 주소꼬리.test(전체.slice(닫힘))) return 가림 + 전체.slice(닫힘);
      }
      if (질의) return 가림;
      const 끝 = /[.,;:!?)]+$/.exec(전체);
      return 가림 + (끝 ? 끝[0] : '');
    }
    let 주소 = 전체; let 나머지 = '';
    const 닫힘 = 괄호시작 ? 닫는괄호(전체) : -1;
    const 첫질의 = 전체.search(/[?#]/);
    if (닫힘 > 0 && (첫질의 < 0 || 닫힘 < 첫질의)) {
      주소 = 전체.slice(0, 닫힘); 나머지 = 전체.slice(닫힘);
      // 「]」 밖에 쿼리 · 인증정보처럼 보이는 글이 붙어 있으면 「]」만 남긴다
      if (/[?#@=&]/.test(나머지)) 나머지 = ']';
    } else if (닫힘 > 0 && 주소꼬리.test(전체.slice(닫힘))) {
      주소 = 전체.slice(0, 닫힘); 나머지 = 전체.slice(닫힘);
    } else if (첫질의 >= 0) {
      const 끝 = /[.,;:!)]+$/.exec(전체);
      if (끝) { 주소 = 전체.slice(0, 끝.index); 나머지 = 끝[0]; }
    } else {
      const 끊음 = 전체.search(/[)}'`]/);
      if (끊음 >= 0) { 주소 = 전체.slice(0, 끊음); 나머지 = 전체.slice(끊음); }
      while (주소.length && '.,;:!?'.includes(주소.at(-1))) { 나머지 = 주소.at(-1) + 나머지; 주소 = 주소.slice(0, -1); }
    }
    let u = null; try { u = new URL(주소); } catch { u = null; }
    let 남길;
    if (u && (u.username || u.password)) return 가림;
    if (u && 첫연락길표시(u, 주소)) 남길 = 주소;
    else if (u) 남길 = /[?#]/.test(주소) ? `${u.protocol}//${u.host}${u.pathname}` : 주소;
    else {
      // 풀리지 않는 주소는 ?나 # 앞까지만 남긴다. 그 앞에 @가 있으면 인증정보일 수 있어 가린다
      const 앞 = 주소.split(/[?#]/)[0];
      if (앞.includes('@')) return 가림;
      남길 = 앞;
    }
    return 남길 + (나머지 ? 주소가림(나머지) : '');
  });
}

/** 로컬 경로 · 이메일 · 전화번호 · 봇 토큰 · API 키 · vaultId를 [가림]으로 바꾼다 */
function 마스킹글(s) {
  // 본문 속 링크부터 — 아이디 · 비밀번호가 붙은 주소는 통째로 가리고, 쿼리(?…) · 조각(#…)은 떼어 낸다(토큰 · 추적값이 실려 오기 쉽다)
  let 글 = 주소가림(String(s ?? ''));
  for (const 식 of 가림식들) 글 = 글.replace(식, 가림);
  // 시안승인의 공용 비밀값 가리기도 한 번 더 지난다(같은 규칙 — 문구만 [가림]으로 맞춘다)
  try { 글 = 시안().가리기(글, Number.MAX_SAFE_INTEGER).replace(/\[비밀값\]/g, 가림); } catch { /* 모듈을 못 불러도 위 규칙으로 충분하다 */ }
  return 글;
}
const 한줄 = (s, 최대) => 마스킹글(s).replace(제어, ' ').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 최대).trim();
const 여러줄 = (s, 최대) => 마스킹글(s).replace(/\r\n?/g, '\n').replace(제어, '').slice(0, 최대);
/** 카드 상세에 보일 모습(가림 · 줄바꿈 맞춤 · 제어 문자 뺌, 길이는 자르지 않는다). 밖으로 나갈 글은 이 모습과 같아야 한다(tools/문의답장 초안검사) */
const 상세모습 = (s) => 여러줄(s, Number.MAX_SAFE_INTEGER);
/** 운영 승인함 카드 상세로 실제 올라가는 모습(상세모습에 4,500자 한도까지). 문의 답장은 보내기 직전에 승인한 카드의 글이 이 모습에 다 들어 있는지 본다 */
const 상세보임 = (s) => 여러줄(s || '', 한도.detail);
// 상세를 자르지 않는 종류 — 승인하면 카드에 보인 본문이 그대로 밖으로 나간다
const 전문종류들 = Object.freeze(['inquiry-reply', 'sales-outreach']);
const 시각 = (...후보) => {
  for (const v of 후보) {
    if (typeof v !== 'string' || !ISO꼴.test(v)) continue;
    const ms = Date.parse(v);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return '';
};
/** http · https만, 아이디 · 비밀번호 · 쿼리 · 조각을 떼고, 마스킹에 걸리는 주소는 버린다 */
function 안전링크(값) {
  if (typeof 값 !== 'string' || !값.trim()) return '';
  let u; try { u = new URL(값.trim()); } catch { return ''; }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) return '';
  const 깨끗 = `${u.protocol}//${u.host}${u.pathname}`;
  if (깨끗.length > 한도.url || 마스킹글(깨끗) !== 깨끗 || 제어.test(깨끗)) return '';
  return 깨끗;
}
/** 저장소 상대 경로(앞 / · 드라이브 · .. 없음)만 — 마스킹에 걸리면 뺀다 */
function 상대경로(값) {
  const p = String(값 ?? '').replace(/\\/g, '/').trim();
  if (!p || p.length > 한도.patchFile || /^[A-Za-z]:|^\/|^~|(^|\/)\.\.(\/|$)|[\r\n\t]/.test(p) || 마스킹글(p) !== p) return '';
  return p;
}
const 빈칸뺌 = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null && !(Array.isArray(v) && !v.length)));

// ── 스냅샷 ───────────────────────────────────────────────────────────────────

function 결과칸(it) {
  const 결과 = it.result && typeof it.result === 'object' ? it.result : {};
  return 빈칸뺌({
    resultSummary: 여러줄(it.resultSummary || (typeof 결과.summary === 'string' && !/^\s*[{[]/.test(결과.summary) ? 결과.summary : ''), 한도.result).trim(),
    // 다시 시도 끝에 성공한 항목에는 앞 시도의 오류(lastError)를 지금 오류로 보이지 않는다(12-13 GPT GA2)
    errorSummary: 여러줄(it.errorSummary || 결과.error || (['done', 'done_rejected'].includes(it.status) ? '' : it.lastError) || '', 한도.result).trim(),
  });
}

/** 텔레그램액션 항목 한 줄 → 서버 항목(또는 null: 올리지 않음) */
function 액션항목(it) {
  const kind = 종류바꿈[it?.kind];
  if (!kind || !서버상태들.includes(it.status) || !/^[0-9a-f]{10}$/.test(String(it.token || ''))) return null;
  // 실물 파일이 텔레그램에만 있는 첨부 액션(hasFile)과 텔레그램 단독 카드는 워크스페이스 껍데기 카드로 올리지 않는다.
  // channel이 없는 전환 전 카드(릴스 · 패치 · 영업)는 파일이 없으므로 아래 규칙(본문 복원 · 확인 필요)대로 다룬다
  if (it.hasFile === true || it.channel === 'telegram') return null;
  const m = it.meta && typeof it.meta === 'object' ? it.meta : {};
  let title; let summary; let meta = {}; let url = '';
  if (kind === 'reels-dm') {
    title = `릴스 댓글 DM 연결 승인${m.episode ? ` (${m.episode})` : ''}`;
    summary = `릴스 댓글에 「${m.keyword || '키워드'}」를 남긴 분께 자동 DM을 보내도록 연결할까요?`;
    meta = { account: 한줄(m.account, 한도.metaText), episode: 한줄(m.episode, 한도.metaText), keyword: 한줄(m.keyword, 한도.metaText) };
    url = 안전링크(m.url);
  } else if (kind === 'auto-patch') {
    title = `서버 변경 반영 승인${m.jobId ? ` (${m.jobId})` : ''}`;
    summary = '24시간 서버가 만든 변경이 미리 검사를 통과했어요. 시험한 뒤 반영할까요?';
    const 파일들 = (Array.isArray(m.files) ? m.files : []).map((f) => 상대경로(typeof f === 'string' ? f : f?.path || f?.경로)).filter(Boolean).slice(0, 한도.patchFiles);
    meta = { patchFiles: 파일들, checksPassed: true, stage: 한줄(m.jobId, 한도.metaText) };
  } else if (kind === 'inquiry-reply') {
    // 홈페이지 문의 답장(12-12, tools/문의답장). 카드 제목 · 요약은 그 실행기가 이름 · 주소 · 연락처 없이 만들어 meta에 싣는다.
    // 메일 주소 · 전화번호는 아래 한줄 · 여러줄의 마스킹이 한 번 더 가린다. 답을 기다린 날수는 「보낸 지」 칸(daysSinceSent)으로 보인다
    title = typeof m.cardTitle === 'string' && m.cardTitle.trim() ? m.cardTitle : '홈페이지 문의 답장 초안';
    // 요약이 비면 기본 문장을 쓰되, 시험 카드는 메일이 나가지 않는다고 말한다(화면 안내와 같은 말, 12-13 GPT GA3)
    summary = typeof m.cardSummary === 'string' && m.cardSummary.trim() ? m.cardSummary
      : m.test === true ? '기능 점검 문의로 만든 시험 카드예요. 승인해도 메일은 나가지 않아요.' : '찾은 맥락과 답장 초안을 읽고 보낼지 정해 주세요. 승인하면 회사 메일로 바로 나가요.';
    // 시험 카드(기능 점검 문의)는 test 표시를 실어 화면이 「메일이 나가요」 대신 「시험이라 나가지 않아요」를 보이게 한다(12-12 GPT GA16)
    meta = { ...(Number.isSafeInteger(m.waitingDays) && m.waitingDays >= 0 ? { daysSinceSent: m.waitingDays } : {}), ...(m.test === true ? { test: true } : {}), ...(m.quote ? {quote:m.quote} : {}) };
  } else if (kind === 'sales-outreach') {
    // 영업 첫 연락 · 팔로업 메일(12-14, tools/영업자동화/lib/첫연락.mjs). 제목 · 요약은 실행기가 기관 이름으로만 만든다(받는 분 이름 · 주소 없음).
    // 서버는 승인할 때 단계 코드 · 받는 주소 해시 · 글 해시를 승인 기록으로 남기고, 보내기 요청을 그 기록과 맞춰 본다
    const 단계이름 = { initial: '첫 연락', followup1: '첫 팔로업', followup2: '마지막 팔로업' };
    const 단계 = Object.hasOwn(단계이름, m.stage) ? m.stage : '';
    title = typeof m.cardTitle === 'string' && m.cardTitle.trim() ? m.cardTitle : `영업 ${단계이름[단계] || '첫 연락'} 메일`;
    summary = typeof m.cardSummary === 'string' && m.cardSummary.trim() ? m.cardSummary : '아래 메일을 그대로 보낼지 정해 주세요. 승인하면 회사 메일로 나가요.';
    const 날 = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
    meta = {
      stage: 단계이름[단계] || '', ...(단계 ? { outreachStage: 단계 } : {}), batch: 날(m.batch), nextOn: 날(m.nextOn),
      toHash: typeof m.toHash === 'string' && /^[0-9a-f]{16}$/.test(m.toHash) ? m.toHash : '',
      mailHash: typeof m.mailHash === 'string' && /^[0-9a-f]{64}$/.test(m.mailHash) ? m.mailHash : '',
    };
  } else {
    const 단계이름 = { initial: '첫 연락', followup1: '첫 팔로업', followup2: '마지막 팔로업' };
    title = `영업 팔로업 초안${m.org ? ` (${m.org})` : ''}`;
    summary = '답이 없는 곳에 보낼 팔로업 초안을 Gmail 임시보관함에 넣을까요? 보내기는 직접 하세요.';
    const 지난날 = Number.isFinite(Date.parse(m.lastSentAt || '')) ? Math.max(0, Math.floor((Date.parse(it.sentAt || '') - Date.parse(m.lastSentAt)) / 86_400_000)) : undefined;
    meta = { stage: 한줄(단계이름[m.stage] || m.stage, 한도.metaText), ...(Number.isSafeInteger(지난날) ? { daysSinceSent: 지난날 } : {}) };
  }
  meta = 빈칸뺌({ ...meta, ...결과칸(it), decidedSource: 한줄(it.decidedSource, 한도.metaText) });
  // 전환 전(텔레그램 시절)에 만든 대기 카드는 화면 글(displayText)이 없다. 릴스 DM은 계획 파일에서 본문을 되살리고,
  // 그래도 본문이 없으면 내용을 못 본 채 승인하지 않게 「확인 필요」로 올린다(서버 decide와 화면이 승인 단추를 막는다)
  let detail = 여러줄(it.displayText || '', 한도.detail);
  let status = it.status;
  if (status === 'pending' && !detail.trim()) {
    if (kind === 'reels-dm') detail = 여러줄(계획본문복원(it), 한도.detail);
    if (!detail.trim()) {
      status = 'needs_reconciliation';
      // 서버 패치는 다음 실행이 새 요청을 저절로 만들지 않는다 — 실제로 정리할 수 있는 길을 알려 준다
      meta = { ...meta, errorSummary: kind === 'auto-patch'
        ? '전환 전에 만들어진 요청이라 본문을 확인할 수 없어요. PC에서 대기 패치 CLI(--거절)로 정리하거나 새 패치로 다시 올려 주세요.'
        : '전환 전에 만들어진 요청이라 본문을 확인할 수 없어요. 다음 실행에서 새 요청으로 다시 올라와요.' };
    }
  }
  return 빈칸뺌({
    id: `act:${it.token}`, kind, title: 한줄(title, 한도.title) || '승인 요청', summary: 한줄(summary, 한도.summary),
    detail, status, fingerprint: 액션().워크스페이스지문(it),
    createdAt: 시각(it.sentAt), updatedAt: 시각(it.executedAt, it.decidedAt, it.closedAt, it.sentAt),
    okLabel: 한줄(it.okLabel, 한도.label), noLabel: 한줄(it.noLabel, 한도.label), url, meta,
  });
}

/** 구형 릴스 DM 카드의 계획 파일(meta.planPath · planFile → 계획.json)에서 DM 문구와 공개 답글을 읽는다. 못 읽으면 빈 글.
 *  계획 파일의 SHA-256이 카드의 계획 지문(meta.planHash, 없으면 64자 해시 꼴의 카드 지문)과 같을 때만 읽는다 — 승인 뒤 바뀐 계획을
 *  옛 카드 본문으로 보여 주지 않게. 항목은 itemId가 있으면 정확히 같은 것만, 없으면 항목이 하나뿐일 때만 고른다(첫 항목으로 넘겨짚지 않는다) */
function 계획본문(m, 카드지문) {
  const 파일 = typeof m?.planPath === 'string' ? m.planPath : typeof m?.planFile === 'string' ? m.planFile : '';
  const 기대 = typeof m?.planHash === 'string' && /^[a-f0-9]{64}$/i.test(m.planHash) ? m.planHash.toLowerCase()
    : typeof 카드지문 === 'string' && /^[a-f0-9]{64}$/i.test(카드지문) ? 카드지문.toLowerCase() : '';
  try {
    if (!기대 || !파일 || !path.isAbsolute(파일) || !/\.json$/i.test(파일)) return '';
    const st = fs.lstatSync(파일);
    if (!st.isFile() || st.size > 1024 * 1024) return '';   // 심볼릭 링크 · 폴더 · 큰 파일은 읽지 않는다
    const 바이트 = fs.readFileSync(파일);
    if (crypto.createHash('sha256').update(바이트).digest('hex') !== 기대) return '';
    const v = JSON.parse(바이트.toString('utf8'));
    const 줄들 = Array.isArray(v?.items) ? v.items.filter((x) => x && typeof x === 'object') : [];
    const 원하는 = typeof m.itemId === 'string' && m.itemId ? m.itemId : '';
    const 항목 = 원하는 ? 줄들.find((x) => x.id === 원하는 || x.itemId === 원하는) : 줄들.length === 1 ? 줄들[0] : null;
    if (!항목) return '';
    const dm = 항목?.dm && typeof 항목.dm === 'object' ? 항목.dm : {};
    const 글 = [typeof dm.message === 'string' && dm.message.trim() ? `DM 문구: ${dm.message}` : '',
      typeof dm.public_reply_text === 'string' && dm.public_reply_text.trim() ? `공개 답글: ${dm.public_reply_text}` : ''].filter(Boolean);
    return 글.join('\n');
  } catch { return ''; }
}
/** 액션 항목(it) 하나로 구형 릴스 카드 본문을 되살린다 — 계획 지문과 itemId를 엄격하게 본다 */
const 계획본문복원 = (it) => 계획본문(it?.meta && typeof it.meta === 'object' ? it.meta : {}, it?.fingerprint);

/** 시안 상태 → 서버 상태(closed는 판정으로 마감 여부를 가린다).
 *  워크스페이스 결정이 원격 정본(origin)에 오르기 전(remotePublished: false)에는 「처리 중」으로 둔다 — 끝났다고 미리 말하지 않게 */
function 시안상태(it) {
  if (it.status === 'pending' || it.status === 'superseded') return it.status;
  if (it.status === 'approved') return it.remotePublished === false ? 'executing' : 'done';
  if (it.status === 'rejected') return it.remotePublished === false ? 'executing_reject' : 'done_rejected';
  if (it.status === 'closed') return it.판정 === '승인' ? 'done' : it.판정 === '반려' ? 'done_rejected' : 'superseded';
  return null;
}

/** 시안 카드 본문 — 텔레그램으로 보낸 첨부가 있으면 그 사실만 끝 줄에 붙인다(로컬 원본 파일 이름 · 경로는 서버에 올리지 않는다, CA8) */
function 시안본문(it) {
  const 첨부 = typeof it.첨부이름 === 'string' && it.첨부이름.trim() ? '첨부 시안: 텔레그램으로 전달됨' : '';
  const 본문 = 여러줄(it.displayText || '', 한도.detail);
  if (!첨부) return 본문;
  const 앞 = 본문.slice(0, Math.max(0, 한도.detail - 첨부.length - 1)).replace(/\s+$/, '');
  return 앞 ? `${앞}\n${첨부}` : 첨부;
}

// ── 시안 실물 미디어(기능 1) ─────────────────────────────────────────────────

/** 임시 파일에 쓰고 rename으로 바꿔 끼운다(쓰다 끊겨도 반쪽 파일이 남지 않는다) */
function 원자쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 글, 'utf8');
  try { fs.renameSync(임시, 파일); } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } throw e; }
}

const 미디어 = Object.freeze({
  최대바이트: 25 * 1024 * 1024,
  생존확인ms: 7 * 24 * 3600_000,
  최대개수: 4,
  형식: Object.freeze({
    '.png': Object.freeze({ mimeType: 'image/png', kind: 'image' }),
    '.jpg': Object.freeze({ mimeType: 'image/jpeg', kind: 'image' }),
    '.jpeg': Object.freeze({ mimeType: 'image/jpeg', kind: 'image' }),
    '.mp4': Object.freeze({ mimeType: 'video/mp4', kind: 'video' }),
    '.webm': Object.freeze({ mimeType: 'video/webm', kind: 'video' }),
  }),
});

/** 시안 항목에 적힌 로컬 첨부 경로들(첨부목록 우선, 없으면 첨부경로 하나). 로컬 전용 칸이라 서버에 올리지 않는다 */
function 시안첨부들(it) {
  const 목록 = Array.isArray(it?.첨부목록) ? it.첨부목록 : (typeof it?.첨부경로 === 'string' ? [it.첨부경로] : []);
  return 목록.filter((p) => typeof p === 'string' && p.trim()).slice(0, 미디어.최대개수);
}

// 워크스페이스에 직접 올릴 수 없는 시안 파일의 안내(시안승인 --파일이 workspace 채널에서 그대로 보여 준다, GD11)
const 미디어검사이유 = Object.freeze({
  NO_PATH: '시안 파일 경로가 없어요.',
  MISSING: '시안 파일을 찾지 못해 워크스페이스에 올릴 수 없어요. 경로를 확인해 주세요.',
  SYMLINK: '심볼릭 링크라 워크스페이스에 직접 올릴 수 없어요. 원본 파일 경로로 보내 주세요.',
  NOT_FILE: '일반 파일이 아니라 워크스페이스에 직접 올릴 수 없어요.',
  UNSUPPORTED_TYPE: 'png · jpg · jpeg · mp4 · webm만 워크스페이스에 직접 올릴 수 있어요. 형식을 바꾸거나 SYNK_OPS_APPROVAL_CHANNEL=both/telegram으로 보내 주세요.',
  EMPTY: '빈 파일이라 워크스페이스에 올릴 수 없어요.',
  TOO_LARGE: '25 MiB를 넘어 워크스페이스에 직접 올릴 수 없어요. 파일 크기를 줄이거나 SYNK_OPS_APPROVAL_CHANNEL=both/telegram으로 보내 주세요.',
});

/**
 * 올릴 수 있는 시안 파일인가 — 심볼릭 링크가 아닌 일반 파일, 0 < 크기 <= 25 MiB, png · jpg · jpeg · mp4 · webm.
 *   → { ok: true, 경로, size, mimeType, kind, ext } | { ok: false, reason: 'NO_PATH'|'MISSING'|'SYMLINK'|'NOT_FILE'|'UNSUPPORTED_TYPE'|'EMPTY'|'TOO_LARGE', 이유 }
 */
function 미디어파일검사(filePath) {
  const 거절 = (reason) => ({ ok: false, reason, 이유: 미디어검사이유[reason] });
  if (typeof filePath !== 'string' || !filePath.trim()) return 거절('NO_PATH');
  const 경로 = path.resolve(filePath);
  const ext = path.extname(경로).toLowerCase();
  const 형식 = Object.hasOwn(미디어.형식, ext) ? 미디어.형식[ext] : null;
  let st;
  try { st = fs.lstatSync(경로); } catch { return 거절('MISSING'); }
  if (st.isSymbolicLink()) return 거절('SYMLINK');
  if (!st.isFile()) return 거절('NOT_FILE');
  if (!형식) return 거절('UNSUPPORTED_TYPE');
  if (!(st.size > 0)) return 거절('EMPTY');
  if (st.size > 미디어.최대바이트) return 거절('TOO_LARGE');
  return { ok: true, 경로, size: st.size, ext, ...형식 };
}

/** 워크스페이스(또는 both)로 보낸 시안인가 — 텔레그램 단독 · 채널 칸이 없는 전환 전 시안 · 텔레그램으로 실물을 보낸 시안(hasFile · 첨부이름)은 아니다 */
const 워크스페이스채널시안 = (it) => ['workspace', 'both'].includes(it?.channel) && it.hasFile !== true && !it.첨부이름;

/** 미디어표에 그 시안의 첨부 수만큼 올린 미디어가 있는가 */
function 미디어준비됨(it, 미디어표) {
  const 첨부 = 시안첨부들(it);
  const 표 = 미디어표 instanceof Map ? 미디어표.get(it?.token) : 미디어표?.[it?.token];
  return 첨부.length > 0 && Array.isArray(표) && 표.filter((m) => m && UUID꼴.test(String(m.id || ''))).length >= 첨부.length;
}

/** 워크스페이스에서 실물을 볼 수 있는 시안인가 — 워크스페이스(또는 both)로 보낸 시안 중
 *  ① 첨부가 없는 시안, ② 로컬 첨부(첨부경로 · 첨부목록)가 모두 올릴 수 있는 파일(25 MiB 이하 png · jpg · jpeg · mp4 · webm)인 시안,
 *  ③ 이미 올린 시안 — 로컬 원본이 지워지거나 옮겨졌어도 미디어표(올린 media) 또는 경로 기준 업로드 기록(캐시판.paths)이 남아 있으면
 *     카드를 판에서 빼지 않는다(서버가 missingMediaIds로 지웠다고 알리기 전까지, GC9).
 *  텔레그램 단독 · 채널 칸이 없는 전환 전 시안 · 텔레그램으로 실물을 보낸 시안(hasFile · 첨부이름)은 판에 올리지 않는다 */
const 워크스페이스시안인가 = (it, { 미디어표, 캐시판 } = {}) => {
  if (!워크스페이스채널시안(it)) return false;
  const 첨부 = 시안첨부들(it);
  const 적힘 = it.첨부경로 !== undefined || it.첨부목록 !== undefined;
  if (!적힘) return true;
  if (!첨부.length) return false;
  if (미디어표 && 미디어준비됨(it, 미디어표)) return true;
  const 등록 = 등록해시들(it);
  return 첨부.every((p, 자리) => { const 검사 = 미디어파일검사(p); return 검사.ok || (검사.reason === 'MISSING' && Boolean(사라진첨부기록(캐시판, p, { token: it.token, 자리, 등록 }))); });
};

/** 미디어표(토큰 → 올린 media 목록)에서 그 시안의 meta.media를 만든다. 라벨은 중립 「시안 N」뿐이다(CA8).
 *  같은 내용(SHA-256)의 첨부 두 개는 같은 media id라 한 번만 싣는다 — 서버 검증기가 중복 id로 판 전체를 거절하지 않게(GC13) */
function 시안미디어칸(it, 미디어표) {
  const 첨부 = 시안첨부들(it);
  if (!첨부.length) return { 필요: false, media: [] };
  const 표 = 미디어표 instanceof Map ? 미디어표.get(it.token) : 미디어표?.[it.token];
  const 목록 = (Array.isArray(표) ? 표 : []).filter((m) => m && UUID꼴.test(String(m.id || '')) && ['image', 'video'].includes(m.kind));
  if (목록.length < 첨부.length) return { 필요: true, 준비됨: false, media: [] };
  // 첨부 순서(원래 index) 그대로의 media id — 후보 i의 choices[i].mediaId가 그 자리 파일의 media를 가리킨다(GPT GC5).
  // 라벨은 그 media가 처음 나온 원래 자리 번호다 — [A, A, B]면 A는 「시안 1」, B는 「시안 3」(후보 순서와 어긋나지 않게)
  const 순서 = 목록.slice(0, 첨부.length).map((m) => String(m.id).toLowerCase());
  const 첫자리 = new Map();
  순서.forEach((id, i) => { if (!첫자리.has(id)) 첫자리.set(id, i); });
  const 본 = new Set();
  const 고유 = [];
  목록.slice(0, 첨부.length).forEach((m) => { const id = String(m.id).toLowerCase(); if (!본.has(id)) { 본.add(id); 고유.push(m); } });
  return { 필요: true, 준비됨: true, 순서, media: 고유.slice(0, 미디어.최대개수).map((m) => { const id = String(m.id).toLowerCase(); return 빈칸뺌({ id, kind: m.kind,
    mimeType: String(m.mimeType || ''), byteSize: Number.isSafeInteger(m.byteSize) && m.byteSize > 0 ? m.byteSize : undefined, label: `시안 ${첫자리.get(id) + 1}` }); }) };
}

function 시안항목(it, { 미디어표, 캐시판, 지문, 미디어불일치 } = {}) {
  const status = 시안상태(it || {});
  if (!status || !/^[0-9a-f]{10}$/.test(String(it.token || ''))) return null;
  if (!워크스페이스시안인가(it, { 미디어표, 캐시판 })) return null;
  // 로컬 첨부가 있는 시안은 실물(meta.media)을 올린 뒤에만 판에 싣는다 — 보지 못한 시안을 승인하지 않게
  const 미디어칸 = 시안미디어칸(it, 미디어표);
  if (미디어칸.필요 && !미디어칸.준비됨) return null;
  // 올린 미디어(미리보기)와 지문이 같은 바이트를 가리키는지 판을 짓기 직전에 대조한다(GPT GC1 · 카본 C2).
  // 업로드 뒤 파일이 A → B로 바뀌었으면 옛 A 미리보기에 새 B 지문을 섞어 보내지 않고 이 판에서 빼 B를 다시 올릴 대상으로 알린다
  let 확정해시 = null;
  if (미디어칸.필요) {
    const 첨부수 = 시안첨부들(it).length;
    const 표 = 미디어표 instanceof Map ? 미디어표.get(it.token) : 미디어표?.[it.token];
    const 올린 = (Array.isArray(표) ? 표 : []).slice(0, 첨부수).map((m) => String(m?.sha256 || ''));
    if (올린.length === 첨부수 && 올린.every((h) => /^[0-9a-f]{64}$/.test(h))) {
      // 첨부 순서 그대로 대조한다 — [A, B]가 [B, A]로 맞바뀌어도 잡는다(GPT GC4).
      // 닫힌 시안은 동결된 올린 미디어 · 해시를 그대로 믿는다 — 같은 경로를 새 시안이 덮어써도 카드를 버리지 않는다(GE4 · E1)
      const 해시들 = 진행상태들.includes(status) ? 시안첨부해시들(it, { 캐시판: 캐시판 || { entries: {}, paths: {}, tokens: {} } }) : 올린;
      if (올린.join('\u0001') !== 해시들.join('\u0001')) {
        // 닫힌 시안은 다시 올리지 않으므로(GD2) 재업로드 대상으로 세지 않는다
        if (Array.isArray(미디어불일치) && 진행상태들.includes(status)) 미디어불일치.push(it.token);
        return null;
      }
      // 첨부 순서 그대로(정렬하지 않는다) — [A, B]와 [B, A]는 다른 지문이다(GD1 · GE1 · D1)
      확정해시 = [...해시들];
    }
  }
  const 후보 = (Array.isArray(it.후보) ? it.후보 : []).slice(0, 한도.choices);
  const 설명 = Array.isArray(it.후보설명) ? it.후보설명 : [];
  const 첫예측 = Array.isArray(it.predictionEvents) ? it.predictionEvents.find((e) => e && (e.편 || e.단계)) || {} : {};
  const 편 = it.편 || 첫예측.편 || '';
  const 단계 = it.단계 || 첫예측.단계 || '';
  // 첨부 수와 후보 수가 같으면 후보 i는 i번째 첨부 파일이다 — 그 자리 파일의 media id를 잇는다(GPT GC5)
  const 후보미디어 = 미디어칸.준비됨 && Array.isArray(미디어칸.순서) && 미디어칸.순서.length === 후보.length ? 미디어칸.순서 : null;
  const choices = 후보.map((n, i) => ({ index: i, name: 한줄(n, 한도.choiceName), description: 여러줄(설명[i] || '', 한도.choiceDescription).trim() }))
    .filter((c) => c.name).map((c) => ({ index: c.index, name: c.name, ...(c.description ? { description: c.description } : {}),
      ...(후보미디어 ? { mediaId: 후보미디어[c.index] } : {}) }));
  const 여럿 = choices.length > 1;
  const 결과 = it.status === 'closed' || it.status === 'approved' || it.status === 'rejected'
    ? (it.판정 === '승인' ? '좋아로 기록했어요' : it.판정 === '반려' ? '다시로 기록했어요' : it.닫은까닭 ? '다른 곳에서 먼저 정해져 닫았어요' : '') : '';
  const meta = 빈칸뺌({ episode: 한줄(편, 한도.metaText), stage: 한줄(단계, 한도.metaText), choices, resultSummary: 결과, decidedSource: 한줄(it.decidedSource, 한도.metaText),
    media: 미디어칸.media });
  return 빈칸뺌({
    id: `pv:${it.token}`, kind: 'preview-approval', title: 한줄(`시안 고르기 (${편 || it.묶음 || '시안'})`, 한도.title),
    summary: 한줄(여럿 ? `후보 ${choices.length}개 중 마음에 드는 시안을 골라 주세요. 모두 아니면 다시를 눌러 주세요.` : '좋으면 좋아, 고칠 게 있으면 다시를 눌러 주세요.', 한도.summary),
    // 첨부가 있는 시안은 첨부 내용(SHA-256)까지 섞은 지문 — 같은 경로의 파일을 바꾸면 옛 승인이 새 카드에 적용되지 않는다(GC1)
    //   지문 · 캐시판을 주지 않고 직접 부르면 캐시 파일을 찾아 읽지 않는다(빈 캐시 — 운영 AppData를 건드리지 않게)
    detail: 시안본문(it), status,
    fingerprint: 확정해시 ? 시안().시안지문(it, 확정해시) : typeof 지문 === 'function' ? 지문(it) : 시안카드지문(it, { 캐시판: 캐시판 || { entries: {}, paths: {} } }),
    createdAt: 시각(it.sentAt), updatedAt: 시각(it.closedAt, it.decidedAt, it.sentAt),
    okLabel: 여럿 ? '' : '좋아', noLabel: 여럿 ? '모두 다시' : '다시', meta,
  });
}

// ── 시안 미디어 업로드 · SHA-256 캐시(GA4 · CA6) ──────────────────────────────

/** 경로가 OS 임시 폴더 안인가(실경로로 맞춘다) */
function 임시폴더안(p) {
  try {
    const 임시 = 실경로(os.tmpdir()) || path.resolve(os.tmpdir());
    const 대상 = 실경로(p) || path.resolve(String(p));
    const r = path.relative(임시, 대상);
    return r === '' || !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r));
  } catch { return false; }
}
/**
 * 쓸 LOCALAPPDATA 뿌리(없으면 null). 시험 자리(카본 C4)에서는 시험이 임시 폴더나 호스트와 다른 값으로 덮어쓴 LOCALAPPDATA만 쓰고,
 * 호스트 값 그대로(Windows node --test의 기본 process.env.LOCALAPPDATA)면 프로세스 전용 임시 폴더로 보낸다 — 호스트 AppData를 건드리지 않게
 */
function 로컬앱데이터(env = process.env) {
  const L = typeof env?.LOCALAPPDATA === 'string' && env.LOCALAPPDATA ? env.LOCALAPPDATA : '';
  if (!시험자리인가(env)) return L || null;
  if (!L) return null;
  if (임시폴더안(L) || L !== process.env.LOCALAPPDATA) return L;
  return path.join(os.tmpdir(), `synk-test-localappdata-${process.pid}`);
}

/** 운영 상태 폴더(%LOCALAPPDATA%\synk\ops). SYNK_OPS_STATE_DIR가 먼저이고, 시험 자리는 로컬앱데이터의 격리 규칙을 따른다(카본 C4).
 *  시험 자리에서 둘 다 없으면 실제 AppData로 떨어지지 않게 멈춘다 */
function 운영상태경로(env = process.env) {
  if (env?.SYNK_OPS_STATE_DIR) return path.resolve(env.SYNK_OPS_STATE_DIR);
  const L = 로컬앱데이터(env);
  if (L) return path.join(L, 'synk', 'ops');
  if (시험자리인가(env)) throw new Error('TEST_NO_STATE_DIR: 시험 자리에서는 LOCALAPPDATA나 SYNK_OPS_STATE_DIR를 주어야 해요.');
  return path.join(os.homedir(), 'AppData', 'Local', 'synk', 'ops');
}
const 미디어캐시경로 = (env = process.env) => path.join(운영상태경로(env), 'ws-media-cache.json');

/** 경로 기록의 열쇠 — 절대 경로(Windows는 대소문자 무시). 로컬 전용 캐시 칸이라 서버에 올리지 않는다 */
const 경로키 = (p) => { const q = path.resolve(String(p)); return process.platform === 'win32' ? q.toLowerCase() : q; };

/**
 * 미디어 캐시 — entries: SHA-256 → 올린 media, paths: 로컬 경로 → 그 경로에서 마지막으로 올린 내용(sha256 · 크기 · 수정 시각 · media).
 * paths는 ① 같은 파일을 다시 해시하지 않고(크기 · 수정 시각이 같을 때) ② 원본이 지워지거나 옮겨져도 그 시안의 카드와 지문을 지키는 데 쓴다(GC1 · GC9)
 */
function 미디어캐시읽기(파일) {
  try {
    const v = JSON.parse(fs.readFileSync(파일, 'utf8'));
    const 미디어칸 = (x) => ({ id: String(x.id).toLowerCase(), kind: x.kind, mimeType: String(x.mimeType || ''), byteSize: Number(x.byteSize) || 0 });
    const 맞음 = (x) => x && UUID꼴.test(String(x.id || '')) && ['image', 'video'].includes(x.kind);
    const entries = {};
    for (const [sha, x] of Object.entries(v?.entries || {})) {
      if (!/^[0-9a-f]{64}$/.test(sha) || !맞음(x)) continue;
      entries[sha] = { ...미디어칸(x), uploadedAt: String(x.uploadedAt || ''), checkedAt: String(x.checkedAt || x.uploadedAt || '') };
    }
    const paths = {};
    for (const [p, x] of Object.entries(v?.paths || {})) {
      if (!p || !x || !/^[0-9a-f]{64}$/.test(String(x.sha256 || '')) || !맞음(x.media)) continue;
      paths[p] = { sha256: x.sha256, size: Number(x.size) || 0, mtimeMs: Number(x.mtimeMs) || 0, ctimeMs: Number(x.ctimeMs) || 0, ino: String(x.ino ?? ''),
        media: 미디어칸(x.media), at: String(x.at || '') };
    }
    // tokens: 시안 토큰 → 자리(첨부 index) → 이 토큰이 그 자리로 실제로 올린(또는 캐시로 확인한) 내용(GD2 · GD3 · D3 · B4).
    //   「이 시안이 이 자리를 이미 올렸는가」를 경로 기록의 시각 비교 없이 정확히 가린다
    const tokens = {};
    for (const [t, 자리들] of Object.entries(v?.tokens || {})) {
      if (!/^[0-9a-f]{10}$/.test(t) || !자리들 || typeof 자리들 !== 'object') continue;
      for (const [자리, x] of Object.entries(자리들)) {
        // posted: 실제 /sync로 게시했는가(GE2 · GE3). 게시한 뒤 미디어만 빠진 { posted: true, at } 항목도 남긴다
        if (!/^\d{1,2}$/.test(자리) || !x) continue;
        // 미디어만 빠진 게시 항목은 sha256을 지킨다(r6 GA1). posted 칸이 없는 구판 온전 항목은 undefined로 둔다 — 게시 여부는 시안미디어준비가
        //   등록 해시와 대조해 가린다(업로드만 한 A와 게시한 B를 나눈다, r7 GA3 · GA10)
        const 해시 = /^[0-9a-f]{64}$/.test(String(x.sha256 || '')) ? x.sha256 : '';
        const 온전 = Boolean(해시) && 맞음(x.media);
        if (!온전 && x.posted !== true) continue;
        (tokens[t] ||= {})[자리] = 온전 ? { sha256: 해시, media: 미디어칸(x.media), at: String(x.at || ''), posted: x.posted === true ? true : x.posted === false ? false : undefined }
          : { ...(해시 ? { sha256: 해시 } : {}), posted: true, at: String(x.at || '') };
      }
    }
    return { version: 1, entries, paths, tokens };
  } catch { return { version: 1, entries: {}, paths: {}, tokens: {} }; }
}
/** 토큰 기록의 가장 늦은 at(토큰 상한 정리용) */
const 토큰때 = (자리들) => Object.values(자리들 || {}).reduce((m, x) => (String(x?.at || '') > m ? String(x.at || '') : m), '');
/**
 * 미디어 캐시를 쓴다 — 쓰기 바로 전에 디스크의 최신 캐시를 다시 읽어 합친 뒤 원자 저장한다(GPT GC7 · 카본 C2).
 *   내용 기록(entries)은 checkedAt이, 경로 기록(paths)은 at이 더 늦은 쪽이 이긴다 — 다른 프로세스가 그 사이 적은 기록을 옛 사본으로 덮지 않게.
 *   지움: { entries: [sha256…], paths: [경로키…] } — 이번에 일부러 뺀 기록(합칠 때 되살리지 않는다)
 */
function 미디어캐시쓰기(파일, 판, 지움 = {}) {
  const 최신 = 미디어캐시읽기(파일);
  const 늦은쪽 = (가, 나, 칸) => (!가 ? 나 : !나 ? 가 : String(나[칸] || '') >= String(가[칸] || '') ? 나 : 가);
  const entries = { ...최신.entries };
  for (const [k, v] of Object.entries(판.entries || {})) entries[k] = 늦은쪽(entries[k], v, 'checkedAt');
  const 합친paths = { ...최신.paths };
  for (const [k, v] of Object.entries(판.paths || {})) 합친paths[k] = 늦은쪽(합친paths[k], v, 'at');
  const 합친tokens = {};
  for (const 원 of [최신.tokens || {}, 판.tokens || {}]) {
    for (const [t, 자리들] of Object.entries(원)) {
      for (const [자리, x] of Object.entries(자리들 || {})) {
        if (!x) continue;
        const 칸 = (합친tokens[t] ||= {});
        // 게시 표시(posted)는 한 번 true면 내려가지 않는다(GE2). 구판 undefined는 그대로 둔다(r7 GA3)
        const 늦은 = 늦은쪽(칸[자리], x, 'at');
        칸[자리] = { ...늦은, posted: 칸[자리]?.posted === true || x.posted === true ? true : 늦은.posted };
      }
    }
  }
  for (const k of 지움.entries || []) delete entries[k];
  for (const k of 지움.paths || []) delete 합친paths[k];
  for (const [t, 자리] of 지움.tokens || []) {
    if (!합친tokens[t]) continue;
    delete 합친tokens[t][String(자리)];
    if (!Object.keys(합친tokens[t]).length) delete 합친tokens[t];
  }
  // 경로 기록은 최근 500개만 남긴다
  const paths = Object.fromEntries(Object.entries(합친paths).sort((a, b) => String(b[1]?.at || '').localeCompare(String(a[1]?.at || ''))).slice(0, 500));
  // 토큰 기록도 최근 500토큰만 남긴다
  const tokens = Object.fromEntries(Object.entries(합친tokens).filter(([, x]) => x && Object.keys(x).length)
    .sort((a, b) => 토큰때(b[1]).localeCompare(토큰때(a[1]))).slice(0, 500));
  원자쓰기(파일, `${JSON.stringify({ version: 1, entries, paths, tokens, updatedAt: new Date().toISOString() }, null, 2)}\n`);
}
/**
 * 서버가 없다고 알린(missingMediaIds) 미디어를 캐시(내용 · 경로 · 토큰 기록 모두)에서 지운다 → 지운 수.
 *   잠금경로(동기화실행은 ws-media-upload.lock.sqlite)를 주면 백그라운드 업로드와 같은 OS 잠금을 쥔 채로만 지운다 —
 *   잠금이 바쁘면(업로드가 방금 새 id를 저장하는 중일 수 있다) 지우지 않고 0을 돌려 다음 회차에 정리한다(GD4)
 */
function 미디어캐시빼기(파일, ids, { 잠금경로, 게시토큰맵 } = {}) {
  const 뺄 = new Set(uuid목록(ids));
  if (!뺄.size || !파일) return 0;
  let 잠금 = null;
  if (잠금경로) {
    try { 잠금 = require('./OS잠금.js').OS잠금(잠금경로, { 기다림ms: 0 }); } catch { 잠금 = { busy: true }; }
    if (잠금.busy) return 0;
  }
  try {
    const 판 = 미디어캐시읽기(파일);
    const 지움 = { entries: [], paths: [], tokens: [] }; let 남김 = 0;
    for (const [sha, x] of Object.entries(판.entries)) if (뺄.has(x.id)) { delete 판.entries[sha]; 지움.entries.push(sha); }
    for (const [p, x] of Object.entries(판.paths)) if (뺄.has(x.media.id)) { delete 판.paths[p]; 지움.paths.push(p); }
    for (const [t, 자리들] of Object.entries(판.tokens || {})) {
      for (const [자리, x] of Object.entries(자리들)) {
        if (!x.media || !뺄.has(x.media.id)) continue;
        // 이미 게시한 자리는 게시 표시만 남긴다 — 다시 올릴 때 등록 해시와 대조해 막지 않게(GE2)
        if (x.posted === true || 게시토큰맵?.[t]?.[자리]) { 자리들[자리] = { ...(x.sha256 ? { sha256: x.sha256 } : {}), posted: true, at: x.at }; 남김++; } else { delete 자리들[자리]; 지움.tokens.push([t, 자리]); }
      }
    }
    const 수 = 지움.entries.length + 지움.paths.length + 지움.tokens.length + 남김;
    if (수) 미디어캐시쓰기(파일, 판, 지움);
    return 수;
  } finally { 잠금?.풀기?.(); }
}
/** 캐시판의 경로 기록(없으면 null) */
const 경로기록 = (캐시판, p) => (캐시판?.paths && typeof p === 'string' && p ? 캐시판.paths[경로키(p)] || null : null);
/** 시안에 등록 때 적은 첨부 해시(첨부 수와 같을 때만, 시안승인 --파일, GPT GD1) */
const 등록해시들 = (it) => (Array.isArray(it?.첨부해시) && it.첨부해시.length === 시안첨부들(it).length ? it.첨부해시.map((h) => String(h ?? '')) : null);
/** 이 시안 토큰이 그 자리로 올린 기록(없으면 null) */
const 토큰기록 = (캐시판, token, 자리) => (캐시판?.tokens && token ? 캐시판.tokens[token]?.[String(자리)] || null : null);
/**
 * 로컬 파일이 사라졌을(MISSING) 때 쓸 기록(GD3 · D2): ① 이 시안 토큰이 그 자리로 올린 기록 ② 없으면 경로 기록 —
 *   단, 등록 해시가 없는 구형 시안이거나 경로 기록의 해시가 이 시안의 등록 해시와 같을 때만. 같은 경로로 앞선 다른 시안이 올린
 *   옛 내용(H_A · M_A)을 새 시안(H_B)에 붙이지 않는다
 */
function 사라진첨부기록(캐시판, p, { token, 자리, 등록 } = {}) {
  const 토큰 = Number.isInteger(자리) ? 토큰기록(캐시판, token, 자리) : null;
  if (토큰?.media && 토큰?.sha256) return 토큰;
  // 게시한 뒤 미디어만 빠진(missingMediaIds) 기록은 그 해시의 캐시만 본다 — 등록 해시 A의 경로 기록으로 되돌아가지 않는다(r6 GA1)
  if (토큰?.posted && 토큰?.sha256) { const x = 캐시판?.entries?.[토큰.sha256]; return x ? { sha256: 토큰.sha256, media: 미디어꼴(x) } : null; }
  const 기록 = 경로기록(캐시판, p);
  if (!기록) return null;
  const 기대 = Array.isArray(등록) && Number.isInteger(자리) ? 등록[자리] : '';
  return !기대 || 기록.sha256 === 기대 ? 기록 : null;
}
/** 이 시안 토큰이 그 자리로 올린(또는 캐시로 확인한) 내용을 기록한다(GD2 · D3 · B4) */
function 토큰기록쓰기(캐시파일, token, 자리, { sha256, media } = {}) {
  if (!캐시파일 || !/^[0-9a-f]{10}$/.test(String(token || '')) || !/^[0-9a-f]{64}$/.test(String(sha256 || '')) || !media) return;
  try {
    const 판 = 미디어캐시읽기(캐시파일);
    const 앞 = 판.tokens[token]?.[String(자리)];
    if (앞 && 앞.sha256 === sha256 && 앞.media?.id === String(media.id).toLowerCase()) return;
    // 올리기만으로는 게시가 아니다 — posted는 /sync 게시(토큰게시표시)만 true로 바꾼다(병합이 디스크의 true를 지킨다, GE3)
    (판.tokens[token] ||= {})[String(자리)] = { sha256, media: 미디어꼴(media), at: new Date().toISOString(), posted: false };
    미디어캐시쓰기(캐시파일, 판);
  } catch { /* 토큰 기록은 보조 칸이다 */ }
}
/** /sync가 받은 판에 meta.media로 실은 시안(게시맵: 토큰 → 자리 순 미디어)의 토큰 기록을 posted: true로 확정한다(GE3 · E4) */
// 정본 게시 기록은 ack 상태의 postedTokens다 — 이 캐시 표시는 미디어 잠금을 기다리지 않는 최선 미러다(r6 GA3 · GA11 · GA13)
function 토큰게시표시(캐시파일, 게시맵, { 잠금경로, 기다림ms = 0 } = {}) {
  if (!캐시파일 || !게시맵?.size) return 0;
  let 잠금 = null;
  if (잠금경로) {
    try { 잠금 = require('./OS잠금.js').OS잠금(잠금경로, { 기다림ms }); } catch { 잠금 = { busy: true }; }
    if (잠금.busy) return 0;
  }
  try {
    const 판 = 미디어캐시읽기(캐시파일); const at = new Date().toISOString(); let 수 = 0;
    for (const [t, 목록] of 게시맵) {
      목록.forEach((m, 자리) => {
        if (!/^[0-9a-f]{64}$/.test(String(m?.sha256 || '')) || !UUID꼴.test(String(m?.id || ''))) return;
        const media = 미디어꼴({ ...m, id: String(m.id).toLowerCase() }); const 앞 = 판.tokens[t]?.[String(자리)];
        if (앞?.posted && 앞.sha256 === m.sha256 && 앞.media?.id === media.id) return;
        (판.tokens[t] ||= {})[String(자리)] = { sha256: m.sha256, media, at, posted: true }; 수++;
      });
    }
    if (수) 미디어캐시쓰기(캐시파일, 판);
    return 수;
  } catch { return 0; } finally { 잠금?.풀기?.(); }
}
/** 경로 기록을 남긴다(올렸거나 캐시로 확인한 직후). size · mtimeMs · ctimeMs · ino는 해시를 계산한 바로 그 읽기(fstat)의 값이다(GPT GC1) */
function 경로기록쓰기(캐시파일, 경로, { sha256, size, mtimeMs, ctimeMs = 0, ino = '', media }) {
  if (!캐시파일) return;
  try {
    const 판 = 미디어캐시읽기(캐시파일);
    const 앞 = 판.paths[경로키(경로)];
    if (앞 && 앞.sha256 === sha256 && 앞.size === size && 앞.mtimeMs === mtimeMs && 앞.ctimeMs === ctimeMs && 앞.ino === String(ino) && 앞.media.id === media.id) return;
    판.paths[경로키(경로)] = { sha256, size, mtimeMs, ctimeMs, ino: String(ino), media: 미디어꼴(media), at: new Date().toISOString() };
    미디어캐시쓰기(캐시파일, 판);
  } catch { /* 경로 기록은 보조 칸이다 */ }
}
function 캐시파일찾기({ env = process.env, cacheFile } = {}) {
  try { return path.resolve(cacheFile || 미디어캐시경로(env)); } catch { return null; }
}

// 같은 프로세스 안의 해시 기억 — 경로 · 크기 · 수정 시각 · 변경 시각(ctime) · inode가 모두 같을 때만 다시 읽지 않는다.
// 수정 시각은 utimes로 되돌릴 수 있어 같은 크기 · 같은 mtime으로 내용만 바꾼 파일을 옛 해시로 볼 수 있다 — ctime은 되돌릴 수 없다(GPT GB8)
const 해시기억 = new Map();
const 같은판 = (기록, st) => Boolean(기록) && 기록.size === st.size && 기록.mtimeMs === st.mtimeMs && Number(기록.ctimeMs) > 0
  && 기록.ctimeMs === st.ctimeMs && String(기록.ino ?? '') === String(st.ino ?? '');
/** 로컬 첨부 파일의 SHA-256(심볼릭 링크는 따라가지 않는다). 못 읽거나 읽는 사이 바뀌었으면 null */
function 파일해시(경로, 캐시판) {
  let st;
  try { st = fs.lstatSync(경로); } catch { return null; }
  if (!st.isFile()) return null;
  const 기록 = 경로기록(캐시판, 경로);
  if (같은판(기록, st)) return 기록.sha256;
  const 열쇠 = `${경로키(경로)}\u0001${st.size}\u0001${st.mtimeMs}\u0001${st.ctimeMs}\u0001${st.ino}`;
  if (해시기억.has(열쇠)) return 해시기억.get(열쇠);
  let sha = null;
  try {
    const { 버퍼, 판: 읽은판 } = 미디어읽기판(경로);
    // 경로로 본 판과 실제로 읽은 판(fstat)이 다르면 읽는 사이 바뀐 것이다 — 어느 쪽 해시로도 확정하지 않는다
    if (읽은판.size === st.size && 읽은판.mtimeMs === st.mtimeMs && 읽은판.ctimeMs === st.ctimeMs) sha = crypto.createHash('sha256').update(버퍼).digest('hex');
  } catch { sha = null; }
  if (sha) { if (해시기억.size > 500) 해시기억.clear(); 해시기억.set(열쇠, sha); }
  return sha;
}

/** 경로로 만든 표식 값(해시 대신 지문에 섞는다) */
const 경로표식 = (종류, p, 덧 = '') => `${종류}:${crypto.createHash('sha256').update(경로키(p)).digest('hex').slice(0, 32)}${덧 ? `:${덧}` : ''}`;

/**
 * 시안 첨부 하나의 내용 해시(GPT GC1 · 카본 C2).
 *   파일이 디스크에 없을 때(MISSING)만 그 경로에서 마지막으로 올린 내용의 해시(경로 기록)를 쓰고, 그것도 없으면 「missing:」 표식이다.
 *   파일이 있는데 읽을 수 없으면 옛 해시로 절대 폴백하지 않는다 — 0바이트(덮어쓰는 중) · 읽는 사이 바뀜 · 읽기 오류는 「unreadable:」(다음 회차에 다시),
 *   심볼릭 링크 · 일반 파일 아님 · 25 MiB 초과는 「invalid:」 표식이라 옛 승인 지문과 맞지 않는다
 */
function 첨부해시하나(p, 판, { token, 자리, 등록 } = {}) {
  const 경로 = path.resolve(p);
  let st;
  try { st = fs.lstatSync(경로); } catch (e) {
    // 토큰 기록 → (등록 해시와 맞을 때만) 경로 기록 순으로 본다(GD3 · D2)
    if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return 사라진첨부기록(판, p, { token, 자리, 등록 })?.sha256 || 경로표식('missing', p);
    return 경로표식('unreadable', p, String(e?.code || 'READ_ERROR'));
  }
  if (st.isSymbolicLink()) return 경로표식('invalid', p, 'SYMLINK');
  if (!st.isFile()) return 경로표식('invalid', p, 'NOT_FILE');
  if (st.size > 미디어.최대바이트) return 경로표식('invalid', p, 'TOO_LARGE');
  if (!(st.size > 0)) return 경로표식('unreadable', p, 'EMPTY');
  return 파일해시(경로, 판) || 경로표식('unreadable', p, 'CHANGED');
}

/**
 * 시안 첨부들의 내용 해시(첨부 순서 그대로 — 정렬하지 않는다, GD1 · GE1 · D1). 첨부가 없으면 빈 배열(GC1 · GC9). 규칙은 첨부해시하나를 따른다
 *   캐시판: 미리 읽은 미디어 캐시(없으면 env · cacheFile로 찾아 읽는다)
 */
function 시안첨부해시들(it, { env = process.env, cacheFile, 캐시판 } = {}) {
  const 첨부 = 시안첨부들(it);
  if (!첨부.length) return [];
  let 판 = 캐시판 || null;
  if (!판) { const 파일 = 캐시파일찾기({ env, cacheFile }); 판 = 파일 ? 미디어캐시읽기(파일) : { entries: {}, paths: {}, tokens: {} }; }
  const 등록 = 등록해시들(it);
  return 첨부.map((p, 자리) => 첨부해시하나(p, 판, { token: it?.token, 자리, 등록 }));
}
/** 해시 목록에 지금 읽을 수 없는 첨부(unreadable:)가 있는가 — 승인 대조 · 무효 확정을 미룬다 */
const 읽을수없는첨부 = (해시들) => Array.isArray(해시들) && 해시들.some((h) => String(h).startsWith('unreadable:'));

/** 워크스페이스에 올리는 시안 카드 지문 — 첨부가 없으면 기존 시안지문 그대로, 있으면 첨부 내용 해시까지 섞는다(GC1) */
function 시안카드지문(it, 옵션 = {}) {
  const 해시들 = 시안첨부해시들(it, 옵션);
  return 해시들.length ? 시안().시안지문(it, 해시들) : 시안().시안지문(it);
}

/** 연결에 미디어 요청을 보낸다. 시험 연결은 request(method, 경로, { headers, body })로, 실제 작업실 연결은 fetch · headers로 보낸다 → { status, data } */
async function 미디어요청(ws, method, 경로, { headers = {}, body, signal } = {}) {
  if (typeof ws?.request === 'function') return ws.request(method, 경로, { headers, body, ...(signal ? { signal } : {}) });
  if (typeof ws?.fetch !== 'function' || typeof ws?.headers !== 'function') throw new Error('미디어를 올릴 연결이 없어요.');
  const 마감 = AbortSignal.timeout(method === 'POST' ? 5 * 60_000 : 30_000);
  const r = await ws.fetch(`${ws.base || ws.origin}${경로}`, { method, redirect: 'error', headers: ws.headers(headers), ...(body ? { body } : {}),
    signal: signal ? AbortSignal.any([마감, signal]) : 마감 });
  let data = {};
  if (method !== 'HEAD') { const 글 = await r.text().catch(() => ''); try { data = 글 ? JSON.parse(글) : {}; } catch { data = {}; } }
  return { status: r.status, data };
}

/** 파일을 심볼릭 링크를 따라가지 않고 한 번에 읽는다(검사 뒤 링크로 바꿔치기해도 따라가지 않는다) */
function 미디어읽기(경로) { return 미디어읽기판(경로).버퍼; }
/** 미디어읽기 + 읽은 바로 그 파일의 판(fstat: size · mtimeMs · ctimeMs · ino) — 업로드 바이트 · 해시 · 경로 기록을 한 번의 읽기로 확정한다(GPT GC1) */
//   Windows에는 O_NOFOLLOW가 없다 — 열기 전 lstat로 링크를 거절하고, 연 파일(fstat)이 그 lstat와 같은 파일(size · mtimeMs · dev · ino)인지 보고,
//   다 읽은 바로 뒤 lstat를 다시 봐 그 사이 경로를 링크나 다른 파일로 바꿔치기(TOCTOU)했으면 거절한다(GPT GC6)
const 바뀜오류 = () => Object.assign(new Error('읽는 사이 파일이 바뀌었어요.'), { reason: 'CHANGED' });
const 같은파일 = (가, 나) => 가.size === 나.size && 가.mtimeMs === 나.mtimeMs && String(가.dev) === String(나.dev) && String(가.ino) === String(나.ino);
function 미디어읽기판(경로) {
  const 앞 = fs.lstatSync(경로);
  if (앞.isSymbolicLink()) throw Object.assign(new Error('심볼릭 링크는 읽지 않아요.'), { reason: 'SYMLINK' });
  if (!앞.isFile()) throw Object.assign(new Error('일반 파일이 아니에요.'), { reason: 'NOT_FILE' });
  const 깃발 = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(경로, 깃발);
  try {
    const st = fs.fstatSync(fd);
    if (!같은파일(앞, st)) throw 바뀜오류();
    if (!st.isFile()) throw Object.assign(new Error('일반 파일이 아니에요.'), { reason: 'NOT_FILE' });
    if (!(st.size > 0) || st.size > 미디어.최대바이트) throw Object.assign(new Error('크기가 맞지 않아요.'), { reason: st.size > 0 ? 'TOO_LARGE' : 'EMPTY' });
    const 버퍼 = Buffer.alloc(st.size);
    let 읽은 = 0;
    while (읽은 < st.size) { const n = fs.readSync(fd, 버퍼, 읽은, st.size - 읽은, 읽은); if (!n) break; 읽은 += n; }
    if (읽은 !== st.size) throw Object.assign(new Error('읽는 사이 파일이 바뀌었어요.'), { reason: 'CHANGED' });
    const 뒤 = fs.fstatSync(fd);
    if (뒤.size !== st.size || 뒤.mtimeMs !== st.mtimeMs) throw 바뀜오류();
    let 경로뒤;
    try { 경로뒤 = fs.lstatSync(경로); } catch { throw 바뀜오류(); }
    if (경로뒤.isSymbolicLink() || !같은파일(경로뒤, st)) throw 바뀜오류();
    return { 버퍼, 판: { size: st.size, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, ino: String(st.ino ?? '') } };
  } finally { fs.closeSync(fd); }
}

const 미디어꼴 = (m) => ({ id: m.id, kind: m.kind, mimeType: m.mimeType, byteSize: m.byteSize });

/**
 * 시안 파일 하나를 회사 서버 POST /api/ops-approvals/media에 올린다(같은 내용은 SHA-256 캐시로 다시 올리지 않는다).
 *   캐시가 7일 안이면 그대로 쓰고, 7일이 지났으면 HEAD /api/ops-approvals/media/:id로 살아 있는지 보고 404 · 410이면 다시 올린다.
 *   보내는 파일 이름은 중립 「preview.<확장자>」뿐이다(원본 파일 이름 · 경로는 서버에 가지 않는다, CA8).
 *   connect: 열린 연결 객체 또는 연결을 여는 함수. 없으면 캐시만 본다(미리보기).
 * → { ok: true, media: { id, kind, mimeType, byteSize }, cached?, uploaded?, sha256 } | { ok: false, reason, error }
 */
async function 시안미디어올리기(filePath, { connect, cacheFile, env = process.env, now = () => Date.now(), forceUpload = false, signal, 쓰기안함 = false, 기대sha256 } = {}) {
  const 검사 = 미디어파일검사(filePath);
  if (!검사.ok) return { ok: false, reason: 검사.reason, error: 미디어거절글[검사.reason] || '올릴 수 없는 시안 파일이에요.' };
  // 파일을 한 번만 읽어 그 바이트로 해시 · 업로드 · 경로 기록(fstat 판)을 모두 확정한다 — 읽은 뒤 파일이 바뀌어도 서로 다른 내용을 섞지 않는다(GPT GC1)
  let 버퍼; let 읽은판;
  try { ({ 버퍼, 판: 읽은판 } = 미디어읽기판(검사.경로)); } catch (e) { return { ok: false, reason: e?.reason || (e?.code === 'ELOOP' ? 'SYMLINK' : 'READ_ERROR'), error: 한줄(e?.message || e, 200) }; }
  const sha256 = crypto.createHash('sha256').update(버퍼).digest('hex');
  // 등록 때 적은 해시와 다르면 등록 뒤 바뀐 파일이다 — 캐시로도, 새로도 올리지 않는다(GPT GD1)
  if (typeof 기대sha256 === 'string' && 기대sha256 && 기대sha256 !== sha256) return { ok: false, reason: 'HASH_MISMATCH', error: 미디어거절글.HASH_MISMATCH, sha256 };
  const 판정보 = { sha256, stat: 읽은판 };
  const 지금 = Number(typeof now === 'function' ? now() : now) || Date.now();
  let 캐시파일 = null;
  try { 캐시파일 = path.resolve(cacheFile || 미디어캐시경로(env)); } catch (e) { 캐시파일 = null; }
  const 판 = 캐시파일 ? 미디어캐시읽기(캐시파일) : { entries: {} };
  const 있음 = forceUpload ? null : 판.entries[sha256];
  let ws = null;
  const 연결 = async () => {
    if (ws) return ws;
    if (typeof connect === 'function') ws = await connect(signal ? { signal } : {});
    else if (connect && typeof connect === 'object') ws = connect;
    return ws;
  };
  if (있음) {
    const 확인때 = Date.parse(있음.checkedAt || 있음.uploadedAt || '') || 0;
    if (지금 - 확인때 <= 미디어.생존확인ms) return { ok: true, media: 미디어꼴(있음), cached: true, ...판정보 };
    const 열림 = await 연결().catch(() => null);
    if (!열림) return { ok: true, media: 미디어꼴(있음), cached: true, checked: false, ...판정보 };
    let 상태 = 0;
    try { 상태 = Number((await 미디어요청(열림, 'HEAD', `${경로들.media}/${있음.id}`, { signal }))?.status) || 0; } catch { 상태 = 0; }
    if (상태 >= 200 && 상태 < 300) {
      if (!쓰기안함) {
        const 새 = 미디어캐시읽기(캐시파일);
        if (새.entries[sha256]) { 새.entries[sha256].checkedAt = new Date(지금).toISOString(); 미디어캐시쓰기(캐시파일, 새); }
      }
      return { ok: true, media: 미디어꼴(있음), cached: true, checked: true, ...판정보 };
    }
    if (상태 !== 404 && 상태 !== 410) return { ok: true, media: 미디어꼴(있음), cached: true, checked: false, ...판정보 };
    // 서버에서 지워졌다 — 캐시를 비우고 다시 올린다(GA4 · CA6)
    if (!쓰기안함) { const 새 = 미디어캐시읽기(캐시파일); delete 새.entries[sha256]; 미디어캐시쓰기(캐시파일, 새, { entries: [sha256] }); }
  }
  const 열림 = await 연결();
  if (!열림) return { ok: false, reason: 'NO_CONNECTION', error: '연결이 없어 시안 파일을 올리지 않았어요.' };
  const r = await 미디어요청(열림, 'POST', 경로들.media, {
    headers: { 'content-type': 검사.mimeType, 'x-file-name': `preview${검사.ext}` }, body: 버퍼, signal });
  const m = r?.data?.media;
  if (!(Number(r?.status) >= 200 && Number(r.status) < 300) || r?.data?.ok === false || !m || !UUID꼴.test(String(m.id || '')) || !['image', 'video'].includes(m.kind)) {
    return { ok: false, reason: 'UPLOAD_FAILED', error: 한줄(r?.data?.error || `시안 파일을 올리지 못했어요(${r?.status ?? '응답 없음'}).`, 200) };
  }
  const media = { id: String(m.id).toLowerCase(), kind: m.kind, mimeType: String(m.mimeType || 검사.mimeType), byteSize: Number.isSafeInteger(m.byteSize) ? m.byteSize : 버퍼.length };
  if (캐시파일 && !쓰기안함) {
    const 새 = 미디어캐시읽기(캐시파일);
    const 때 = new Date(지금).toISOString();
    새.entries[sha256] = { ...media, uploadedAt: 때, checkedAt: 때 };
    미디어캐시쓰기(캐시파일, 새);
  }
  return { ok: true, media, uploaded: true, ...판정보 };
}
const 미디어거절글 = Object.freeze({
  NO_PATH: '시안 파일 경로가 없어요.', MISSING: '시안 파일을 찾지 못했어요.', SYMLINK: '심볼릭 링크 시안 파일은 올리지 않아요.',
  NOT_FILE: '일반 파일이 아니에요.', UNSUPPORTED_TYPE: 'png · jpg · mp4 · webm 시안만 올릴 수 있어요.', EMPTY: '빈 파일이에요.',
  TOO_LARGE: '25 MiB를 넘는 시안 파일은 올리지 않아요.',
  HASH_MISMATCH: '시안을 보낸 뒤 파일이 바뀌어 올리지 않았어요. 바뀐 시안은 새로 보내 주세요.',
});

/**
 * 판에 실을 시안들의 로컬 첨부를 올려 미디어표(토큰 → media 목록)를 만든다. 연결이 없으면(캐시만) 캐시에 있는 것만 쓴다.
 *   진행 중이거나 최근 14일 안의 워크스페이스 시안만 본다. 실패한 시안은 표에 넣지 않는다(그 시안은 이번 판에서 빠진다).
 *   로컬 원본이 지워졌거나 옮겨졌으면(MISSING) 그 경로에서 마지막으로 올린 media를 그대로 쓴다 — 이미 내린 승인이 판 밖으로 밀리지 않게(GC9)
 *   → { 표, 실패, 올림: 이번에 새로 올린 파일 수 }
 */
async function 시안미디어준비({ env = process.env, 시안상태파일, connect, cacheFile, now = () => Date.now(), 중단됨: 바깥중단 = () => false, signal, 쓰기안함 = false,
  잠금경로, 잠금기다림ms = 0, 사전예산ms, ack파일, 게시토큰맵 } = {}) {
  // 연결 없는 사전 조회(첫 /sync 전)에는 자체 시간 예산을 둔다 — 캐시에 없는 큰 파일이 많아도 예산이 끝나면 멈추고
  // 첫 /sync로 넘어간다(GD5). 예산 시계는 무읽기 1단계가 끝난 뒤 시작한다(r7 A2). 업로드 회차(connect 있음)는 부르는 쪽 마감만 따른다
  const 사전 = !connect && Number(사전예산ms) > 0;
  let 사전마감 = null;
  const 중단됨 = () => 바깥중단() || (사전마감 !== null && Date.now() >= 사전마감);
  // 미디어만올리기(백그라운드 자식)와 같은 OS 잠금(ws-media-upload.lock.sqlite)을 쥔 채로만 올리고 캐시를 쓴다 — 두 업로드가 겹치거나
  // 캐시를 서로 덮지 않게(GPT GC7 · 카본 C2). 잠금경로 null은 부르는 쪽이 이미 쥐었다는 뜻이다. 다른 쪽이 쥐고 있으면 기다리지 않고
  // 연결 없이 캐시만 읽는(쓰지 않는) 회차로 지어 busy로 알린다
  if (!쓰기안함 && 잠금경로 !== null) {
    let 잠금 = null;
    try {
      const { OS잠금 } = require('./OS잠금.js');
      잠금 = OS잠금(잠금경로 || 미디어잠금경로(기본ack경로(env)), { 기다림ms: 잠금기다림ms });
    } catch { 잠금 = { busy: true }; }
    if (잠금.busy) {
      const r = await 시안미디어준비({ env, 시안상태파일, cacheFile, now, 중단됨: 바깥중단, signal, 쓰기안함: true, 잠금경로: null, 사전예산ms, ack파일, 게시토큰맵 });
      return { ...r, busy: true };
    }
    try { return await 시안미디어준비({ env, 시안상태파일, connect, cacheFile, now, 중단됨: 바깥중단, signal, 쓰기안함, 잠금경로: null, 사전예산ms, ack파일, 게시토큰맵 }); } finally { 잠금.풀기(); }
  }
  const 표 = new Map(); const 실패 = []; let 올림 = 0; let 남음 = 0;
  let 상태;
  try {
    const 파일 = 시안상태파일 ? path.resolve(시안상태파일) : 시안().상태경로(env);
    const 읽음 = 시안().상태엄격읽기(파일);
    if (!읽음.ok) return { 표, 실패, 올림, 남음 };
    상태 = 읽음.state;
  } catch { return { 표, 실패, 올림, 남음 }; }
  const 캐시파일 = 캐시파일찾기({ env, cacheFile });
  const 지금 = Number(typeof now === 'function' ? now() : now) || Date.now();
  const 대상목록 = Object.values(상태?.items || {}).filter((it) => {
    if (!it || !/^[0-9a-f]{10}$/.test(String(it.token || '')) || !시안첨부들(it).length || !워크스페이스채널시안(it)) return false;
    const st = 시안상태(it);
    const 때 = Date.parse(it.closedAt || it.decidedAt || it.sentAt || '') || 0;
    return Boolean(st) && (진행상태들.includes(st) || 지금 - 때 <= 최근ms);
  });
  // 게시 기록 — 캐시의 posted와 ack 상태의 postedTokens(첫 /sync 직후 ack 잠금 아래 확정한 정본) 양쪽을 본다(r6 GA3)
  let 게시표 = 게시토큰맵;
  if (!게시표 && ack파일) { try { 게시표 = ack판읽기(path.resolve(ack파일)).postedTokens; } catch { 게시표 = {}; } }
  const 게시토큰 = (token, 자리) => 게시표?.[token]?.[String(자리)] || null;
  const 캐시항목 = (캐시판, sha) => { const x = sha ? 캐시판?.entries?.[sha] : null; return x ? { ...미디어꼴(x), sha256: sha } : null; };
  // 첨부 하나 → { m } | { 끊음 } | { 실패 } | { 읽기필요 }. 무읽기만이면 파일 내용을 한 바이트도 읽지 않는다(r6 GA4 · GA7 · GA12)
  const 첨부처리 = async (it, 자리, 파일, { 캐시판, 등록, 진행중, 무읽기만 }) => {
    const 이토큰 = 토큰기록(캐시판, it.token, 자리); const 게시 = 게시토큰(it.token, 자리);
    // 실제로 /sync에 게시한(posted) 자리만 등록 해시 대조 없이 다시 올린다 — 올리기만 한 자리는 대조한다(GE3).
    //   posted 칸이 없는 구판 기록은 등록 해시와 다른 내용을 올렸을 때만 게시로 본다 — 구판 --미디어만이 올린 A는 게시가 아니다(r7 GA3 · GA10)
    const 구판변경게시 = 이토큰?.posted === undefined && Boolean(이토큰?.media && 이토큰?.sha256) && Boolean(등록?.[자리]) && 이토큰.sha256 !== 등록[자리];
    const 이토큰게시됨 = Boolean(이토큰?.posted === true || 게시 || 구판변경게시);
    const 기대 = !이토큰게시됨 && 등록?.[자리] ? 등록[자리] : undefined;
    if (!진행중) {
      // ack 게시 기록(/sync 저장 정본)이 있으면 시각과 상관없이 항상 그것을 쓴다 — --미디어만이 더 늦은 시각으로 캐시에 적은
      //   옛 A가 B를 덮지 않고, B 미디어가 빠지면 B 해시의 캐시만 본다(r7 GA2 · GA7 · r8 GA11 · GA15)
      if (게시?.sha256) {
        if (게시.media) return { m: { ...게시.media, sha256: 게시.sha256 } };
        const m = 캐시항목(캐시판, 게시.sha256); return m ? { m } : { 끊음: true };
      }
      const 고른 = 이토큰;
      // 이미 반려 · 승인 · 닫힘된 시안은 새 파일을 올리지도, 경로 · 토큰 기록을 덮지도 않는다(GD2)
      if (고른?.media && 고른?.sha256) return { m: { ...고른.media, sha256: 고른.sha256 } };
      // 게시 뒤 미디어만 빠진 수정본 B는 그 해시의 캐시만 본다 — 등록 해시 A로 되돌아가지 않는다(r6 GA1)
      if (이토큰게시됨 && 고른?.sha256) { const m = 캐시항목(캐시판, 고른.sha256); return m ? { m } : { 끊음: true }; }
      // 등록 해시가 있으면 그 내용만 본다 — 지금 디스크 파일(같은 경로의 새 시안일 수 있다)은 읽지 않는다(E2)
      if (등록?.[자리]) { const m = 캐시항목(캐시판, 등록[자리]); return m ? { m } : { 끊음: true }; }
    }
    const 검사 = 미디어파일검사(파일);
    if (!검사.ok && 검사.reason === 'MISSING') {
      // 원본이 사라졌다 — 이 토큰의 기록, 없으면 (등록 해시와 맞는) 경로 기록의 서버 media를 그대로 쓴다(GD3 · D2)
      const 기록 = 사라진첨부기록(캐시판, 파일, { token: it.token, 자리, 등록 });
      if (기록) return { m: { ...기록.media, sha256: 기록.sha256 } };
      if (!진행중) return { 끊음: true };
    }
    if (!진행중) {
      // 토큰 · 등록 해시가 모두 없는 구형 닫힌 시안 — 지금 파일을 해시해 같은 내용의 캐시만 쓴다(옛 경로 기록 A를 B에 붙이지 않는다, r6 GA5)
      if (!검사.ok) return { 끊음: true };
      if (무읽기만) return { 읽기필요: true };
      let sha = '';
      try { sha = crypto.createHash('sha256').update(미디어읽기판(검사.경로).버퍼).digest('hex'); } catch { return { 끊음: true }; }
      const m = 캐시항목(캐시판, sha);
      return m ? { m } : { 끊음: true };
    }
    // 연결 없는 조회는 크기와 상관없이 경로 기록이 같은 판(size · mtimeMs · ctimeMs · ino)이고 그 내용이 7일 안에 확인된 캐시 항목이면
    // 파일을 다시 읽지 않는다(GD5 · r7 GA5 · GA6 · GA8 · GA11). 업로드 회차 · 결정 적용은 바이트를 직접 해시한다
    if (!connect && 검사.ok) {
      let lst = null;
      try { lst = fs.lstatSync(검사.경로); } catch { lst = null; }
      const 기록 = lst && lst.isFile() && !lst.isSymbolicLink() ? 경로기록(캐시판, 검사.경로) : null;
      const 항목 = 기록 && 같은판(기록, lst) ? 캐시판?.entries?.[기록.sha256] : null;
      const 확인때 = 항목 ? Date.parse(항목.checkedAt || 항목.uploadedAt || '') || 0 : 0;
      if (항목 && 지금 - 확인때 <= 미디어.생존확인ms && (!기대 || 기록.sha256 === 기대)) return { m: { ...미디어꼴(항목), sha256: 기록.sha256 } };
    }
    if (무읽기만) return { 읽기필요: true };
    let r;
    try { r = await 시안미디어올리기(파일, { connect, cacheFile, env, now, signal, 쓰기안함, ...(기대 ? { 기대sha256: 기대 } : {}) }); } catch (e) { r = { ok: false, reason: 'UPLOAD_FAILED', error: 한줄(e?.message || e, 200) }; }
    if (!r.ok) return { 실패: { token: it.token, reason: r.reason, error: r.error } };
    if (r.uploaded) 올림++;
    if (r.sha256 && !쓰기안함) {
      // 새 업로드든 캐시 히트든 이 토큰이 이 자리를 확정했다고 적는다(D3 · B4)
      토큰기록쓰기(캐시파일, it.token, 자리, { sha256: r.sha256, media: r.media });
      if (검사.ok && r.stat) 경로기록쓰기(캐시파일, 검사.경로, { sha256: r.sha256, size: r.stat.size, mtimeMs: r.stat.mtimeMs, ctimeMs: r.stat.ctimeMs, ino: r.stat.ino, media: r.media });
    }
    // 미디어표의 각 media는 올린(또는 캐시로 확인한) 바로 그 바이트의 sha256을 함께 지닌다 — 판을 지을 때 지금 파일과 대조한다(GPT GC1)
    return { m: { ...r.media, sha256: r.sha256 } };
  };
  // 시안 하나 → 무읽기만에서 파일을 읽어야 하면 '나중'(아무것도 쓰지 않았다)
  const 시안처리 = async (it, 멈춤, 무읽기만, 캐시판 = 캐시파일 ? 미디어캐시읽기(캐시파일) : null) => {
    const 목록 = [];
    const 옵션 = { 캐시판, 등록: 등록해시들(it), 진행중: 진행상태들.includes(시안상태(it)), 무읽기만 };
    for (const [자리, 파일] of 시안첨부들(it).entries()) {
      if (멈춤()) break;
      const r = await 첨부처리(it, 자리, 파일, 옵션);
      if (r.읽기필요) return '나중';
      if (r.m) { 목록.push(r.m); continue; }
      if (r.실패) 실패.push(r.실패);
      break;
    }
    if (목록.length === 시안첨부들(it).length) 표.set(it.token, 목록);
    // 마감으로 손대지 못한 시안은 「남음」으로 센다 — 부르는 쪽이 백그라운드 업로드를 띄울지 정한다(GPT GC2)
    else if (멈춤() || 실패.some((x) => x.token === it.token && 일시미디어실패.includes(x.reason))) 남음++;
    return '';
  };
  // 사전 조회(첫 /sync 전)에서 사전 예산을 면제하는 것은 파일 내용을 읽지 않는 1단계뿐이다(닫힌 시안의 캐시 조회 · MISSING ·
  // 같은 판 파일). 파일을 읽어야 하는 시안은 옛 paths · 부분 tokens가 있어도 2단계에서 사전 예산을 지킨다(r6 GA4 · GA7 · GA12 · A1 · A3 · A5)
  //   캐시 파일은 1단계 전체에서 한 번만 읽는다(r7 GA4)
  const 판0 = 캐시파일 ? 미디어캐시읽기(캐시파일) : null;
  let 나중 = 대상목록;
  if (사전) {
    나중 = [];
    for (const it of 대상목록) {
      if (바깥중단()) { 남음++; continue; }
      if ((await 시안처리(it, 바깥중단, true, 판0)) === '나중') 나중.push(it);
    }
    사전마감 = Date.now() + Number(사전예산ms);
  }
  // 2단계는 기게시(0) → 올리기만 한(1) → 신규 미캐시(2) 시안 순으로 본다 — 올리기만 한 큰 수정본이 기게시 시안보다 먼저
  //   사전 예산을 쓰지 않는다(GE5 · E3 · r7 A2 · r8 GA4)
  const 순위 = (it) => {
    const 자리들 = 시안첨부들(it).map((_, 자리) => [토큰기록(판0, it.token, 자리), 게시토큰(it.token, 자리)]);
    if (자리들.some(([t, g]) => g || t?.posted === true)) return 0;
    return 자리들.some(([t]) => t?.media) ? 1 : 2;
  };
  for (const it of 나중.map((it) => [순위(it), it]).sort((a, b) => a[0] - b[0]).map(([, it]) => it)) {
    if (중단됨()) { 남음++; continue; }
    await 시안처리(it, 중단됨, false);
  }
  return { 표, 실패, 올림, 남음 };
}
// 다시 하면 올라갈 수 있는(일시) 미디어 실패 — 연결 없음(캐시만 본 회차) · 업로드 실패 · 읽기 오류 · 읽는 사이 바뀜
const 일시미디어실패 = Object.freeze(['NO_CONNECTION', 'UPLOAD_FAILED', 'READ_ERROR', 'CHANGED']);

/** 정규화한 실경로(없거나 못 풀면 null) */
function 실경로(p) {
  if (!p || typeof p !== 'string') return null;
  try { const q = fs.realpathSync.native(path.resolve(p)).normalize('NFC'); return process.platform === 'win32' ? q.replace(/[\\/]+$/, '').toLowerCase() : q.replace(/\/+$/, '') || '/'; } catch { return null; }
}
/** 운영 정본 저장소들 — 공용 작업본과 등록된 운영 사본(있으면) */
function 운영저장소들() {
  const 목록 = [];
  try { 목록.push(require('./공용작업본.js').공용작업본(뿌리)); } catch { /* 없음 */ }
  try { const f = require('../운영사본.js').찾기(뿌리); if (f.운영사본 && fs.existsSync(f.운영사본)) 목록.push(f.운영사본); } catch { /* 없음 */ }
  return 목록;
}
/** 넘김 점검으로 볼 저장소 — 지정한 repoRoot와 공용 작업본 · 운영 사본(실경로로 겹침 제거) */
function 점검저장소들(repoRoot) {
  const 본 = new Set(); const 목록 = [];
  for (const p of [repoRoot, ...운영저장소들()]) {
    const 실 = 실경로(p);
    if (!실 || 본.has(실)) continue;
    본.add(실); 목록.push(path.resolve(p));
  }
  return 목록;
}

/**
 * 서버 넘김 점검(대기패치처리 --전환점검) 표 → serverHandoff. 실패하면 빈 배열.
 *   공용 작업본과 운영 사본이 함께 있으면 두 큐를 모두 보고 작업별로 합친다 — 수는 더하고, 어느 한쪽이라도 대기가 있거나
 *   끄기준비가 아니면 canDisableApp은 false다(보수 판정). 저장소들: 볼 저장소 목록(빈 배열이면 기본 한 번)
 */
function 넘김점검(점검함수, { repoRoot, 저장소들 } = {}) {
  try {
    const 점검 = 점검함수 || require('../자동화서버/대기패치처리.cjs').전환점검;
    const 목록 = Array.isArray(저장소들) ? 저장소들 : 점검저장소들(repoRoot);
    const 표들 = (목록.length ? 목록 : [null]).map((p) => 점검(p ? { 작업본: p } : {}));
    const 수 = (v) => (Number.isSafeInteger(v) && v >= 0 ? Math.min(v, 1_000_000) : 0);
    const 합 = new Map();
    for (const r of 표들) {
      for (const x of Array.isArray(r?.표) ? r.표 : []) {
        const job = 한줄(x?.작업, 80) || 'job';
        const 줄 = { job, applied24h: 수(x.적용24시간), applied7d: 수(x.적용7일), already7d: 수(x.이미7일), conflict7d: 수(x.충돌7일),
          rejected7d: 수(x.거절7일), pending: 수(x.대기), verdict: 한줄(x.판단, 한도.metaText), canDisableApp: x.끄기준비 === true };
        const 앞 = 합.get(job);
        if (!앞) { 합.set(job, 줄); continue; }
        for (const k of ['applied24h', 'applied7d', 'already7d', 'conflict7d', 'rejected7d', 'pending']) 앞[k] = Math.min(앞[k] + 줄[k], 1_000_000);
        // 아직 끌 수 없는 쪽의 판단을 남긴다
        if (앞.canDisableApp && !줄.canDisableApp) 앞.verdict = 줄.verdict;
        앞.canDisableApp = 앞.canDisableApp && 줄.canDisableApp;
      }
    }
    return [...합.values()].map((x) => ({ ...x, canDisableApp: x.canDisableApp && x.pending === 0 }))
      .filter((x) => /\S/.test(x.job)).slice(0, 한도.handoff);
  } catch { return []; }
}

const 바이트 = (v) => Buffer.byteLength(JSON.stringify(v), 'utf8');
const uuid목록 = (목록) => [...new Set((Array.isArray(목록) ? 목록 : []).filter((x) => typeof x === 'string' && UUID꼴.test(x)).map((x) => x.toLowerCase()))].slice(-한도.ackIds);

/**
 * 로컬 state 둘을 읽어 서버 스키마에 맞는 판을 만든다 → { snapshot, bytes, counts, warnings }.
 *   진행 중(pending · approved · rejected · executing*) 항목은 언제나, 끝난 항목은 최근 14일만 넣는다. 진행 중이 먼저, 그다음 최신순 · 최대 200건 ·
 *   850KB를 넘으면 끝난 항목부터 덜고, 그래도 넘으면 상세 글을 줄인다.
 */
function 스냅샷짓기({ env = process.env, repoRoot, 액션상태파일, 시안상태파일, 전환점검포함 = true, 전환점검, 점검저장소, clock = () => new Date(), ackIds = [], invalidAckIds = [], 생성ms, 본적있음 = {},
  미디어표, 미디어캐시파일 } = {}) {
  const 지금 = new Date(clock()).getTime();
  const 미디어불일치 = [];
  // generatedAt은 직전에 보낸 판보다 언제나 늦어야 한다(서버는 같거나 이른 판을 받지 않는다) — 동기화실행이 생성ms로 맞춰 준다
  const 생성 = Number.isFinite(생성ms) ? Math.max(지금, 생성ms) : 지금;
  const warnings = [];
  let partialRead = false;
  const 읽기실패 = (source, e) => { warnings.push({ source, error: 한줄(e?.message || e, 200) }); partialRead = true; };
  // 상태 파일은 출처마다 상태엄격읽기 한 번(readFileSync 한 번)으로만 읽는다. 있는지 먼저 보고 다시 읽는 틈(TOCTOU)이 없다.
  //   ok → 그 state에서 항목을 모은다
  //   STATE_MISSING(그 한 번의 읽기가 ENOENT) → 처음 실행이라 본 적이 없을 때만 빈 상태다. 전에 항목을 본 파일이면 부분 읽기로 막는다
  //     (빈 판을 올리면 서버의 결정이 「판에서 빠진 줄」이 된다)
  //   READ_ERROR(빈 파일 · 깨진 JSON · EBUSY · EPERM 등) → 언제나 부분 읽기다. 부분 판은 동기화실행이 올리지 않는다
  const 본 = { actions: 본적있음?.actions === true, preview: 본적있음?.preview === true };
  const 모음 = [];
  const 판정 = (source, 열쇠, 읽음) => {
    if (읽음.ok) return 읽음.state;
    if (읽음.reason === 'STATE_MISSING') {
      if (본[열쇠]) { warnings.push({ source, error: '전에 있던 승인 상태 파일이 보이지 않는다(일시적으로 사라졌을 수 있다)' }); partialRead = true; }
      return null;
    }
    warnings.push({ source, error: 한줄(읽음.error || '승인 상태 파일을 읽지 못했다', 200) }); partialRead = true;
    return null;
  };
  try {
    const 격리 = 액션().격리판정({ env, 상태파일: 액션상태파일 });
    if (!격리.ok) throw new Error(격리.error);
    const 액션파일 = 격리.상태경로 || 액션().상태경로(env, 액션상태파일);
    const s = 판정('telegram-actions', 'actions', 액션().상태엄격읽기(액션파일));
    if (s) {
      // 읽기 전용 조회와 같게 만료 계산은 메모리에만 적용한다(파일에 쓰지 않는다)
      액션().만료복구(s, 지금);
      const 줄 = Object.values(s.items || {});
      if (줄.length) 본.actions = true;
      for (const it of 줄) { const x = it && 액션항목(it); if (x) 모음.push(x); }
    }
  } catch (e) { 읽기실패('telegram-actions', e); }
  try {
    const 시안파일 = 시안상태파일 ? path.resolve(시안상태파일) : 시안().상태경로(env);
    const s = 판정('preview-approval', 'preview', 시안().상태엄격읽기(시안파일));
    if (s) {
      const 줄 = Object.values(s.items || {});
      if (줄.length) 본.preview = true;
      // 첨부 시안의 지문(첨부 내용 해시)과 원본이 사라진 시안의 카드 유지(경로 기록)는 같은 미디어 캐시를 본다
      const 캐시파일 = 줄.some((it) => it && 시안첨부들(it).length) ? 캐시파일찾기({ env, cacheFile: 미디어캐시파일 }) : null;
      const 캐시판 = 캐시파일 ? 미디어캐시읽기(캐시파일) : { entries: {}, paths: {} };
      const 지문 = (it) => 시안카드지문(it, { 캐시판 });
      for (const it of 줄) { const x = it && 시안항목(it, { 미디어표, 캐시판, 지문, 미디어불일치 }); if (x) 모음.push(x); }
    }
  } catch (e) { 읽기실패('preview-approval', e); }
  const 진행 = (x) => 진행상태들.includes(x.status);
  const 때 = (x) => Date.parse(x.updatedAt || x.createdAt || '') || 0;
  let items = 모음.filter((x) => 진행(x) || 지금 - 때(x) <= 최근ms)
    .sort((a, b) => Number(진행(b)) - Number(진행(a)) || 때(b) - 때(a) || a.id.localeCompare(b.id))
    .slice(0, 한도.items);
  const 판 = {
    version: 1, generatedAt: new Date(생성).toISOString(), channel: 액션().전달채널(env),
    ackIds: uuid목록(ackIds),
    // 무효 확정 결정은 있을 때만 싣는다
    ...(uuid목록(invalidAckIds).length ? { invalidAckIds: uuid목록(invalidAckIds) } : {}),
    serverHandoff: 전환점검포함 ? 넘김점검(전환점검, { repoRoot, ...(Array.isArray(점검저장소) ? { 저장소들: 점검저장소 } : {}) }) : [],
    items,
  };
  while (바이트(판) > 한도.bytes && items.some((x) => !진행(x))) {
    const i = items.map(진행).lastIndexOf(false);
    items.splice(i, 1);
  }
  // 승인하면 본문이 그대로 밖으로 나가는 카드(문의 답장)는 상세를 자르지 않는다. 다 실을 수 없으면 아래에서 통째로 빼서
  // 이번 판에는 보이지 않게 한다(잘린 글을 보고 승인한 뒤 PC가 다 보내는 일이 없게, 12-12 GPT GA9).
  // 다른 종류의 상세를 1,500자 아래로 줄이기 전에 문의 답장 카드부터 뺀다(새 종류 때문에 원래 카드의 상세가 더 줄지 않게, 12-12 GPT GA8)
  for (const 줄임 of [1500, 500, 0]) {
    if (바이트(판) <= 한도.bytes) break;
    if (줄임 < 1500) {
      while (바이트(판) > 한도.bytes && items.some((x) => 전문종류들.includes(x.kind))) {
        items.splice(items.map((x) => 전문종류들.includes(x.kind)).lastIndexOf(true), 1);
        판.items = items;
      }
      if (바이트(판) <= 한도.bytes) break;
    }
    items = items.map((x) => (!전문종류들.includes(x.kind) && x.detail && x.detail.length > 줄임 ? { ...x, detail: x.detail.slice(0, 줄임) } : x)).map((x) => (x.detail === '' ? (({ detail: _d, ...남 }) => 남)(x) : x));
    판.items = items;
  }
  while (바이트(판) > 한도.bytes && items.length) items.pop();
  판.items = items;
  const counts = { total: items.length, pending: items.filter((x) => x.status === 'pending').length, byKind: {} };
  for (const x of items) counts.byKind[x.kind] = (counts.byKind[x.kind] || 0) + 1;
  return { snapshot: 판, bytes: 바이트(판), counts, warnings, partialRead, seenSources: 본, mediaStale: 미디어불일치 };
}

// ── ack 파일 ─────────────────────────────────────────────────────────────────

function 기본ack경로(env = process.env, 액션상태파일) {
  const 액션파일 = 액션상태파일 || env.SYNK_TELEGRAM_ACTIONS_STATE;
  if (액션파일) {
    const p = path.resolve(액션파일);
    return path.join(path.dirname(p), `${path.basename(p).replace(/\.json$/i, '')}.ws-ack.json`);
  }
  // 시험 자리에서는 호스트 AppData · 홈 폴더로 떨어지지 않는다(카본 C4)
  const 로컬 = 로컬앱데이터(env) || (시험자리인가(env) ? path.join(os.tmpdir(), `synk-test-localappdata-${process.pid}`) : path.join(os.homedir(), 'AppData', 'Local'));
  return path.join(로컬, 'synk', 'telegram-actions', 'workspace-sync-ack.json');
}
const 기동종류들 = Object.freeze(['reels-dm', 'auto-patch', 'sales-followup', 'inquiry-reply', 'sales-outreach']);
/** 기동 대기 한 줄을 고른다 — 아는 종류와(있으면) 절대 경로 저장소 · 실행뿌리(결정을 반영한 도구 저장소)만 */
function 기동줄(x) {
  const kind = typeof x === 'string' ? x : x?.kind;
  if (!기동종류들.includes(kind)) return null;
  const 절대 = (v) => (typeof v === 'string' && path.isAbsolute(v) ? v : '');
  const 저장소 = typeof x === 'object' ? 절대(x?.저장소) : '';
  const 실행뿌리 = typeof x === 'object' ? 절대(x?.실행뿌리) : '';
  return { kind, ...(저장소 ? { 저장소 } : {}), ...(실행뿌리 ? { 실행뿌리 } : {}) };
}
// 기동 대기의 같은 줄 판정 — 저장소 · 실행뿌리를 실경로(Windows는 대소문자까지)로 맞춘 열쇠를 쓴다. 합치기(중복 제거)와
// 띄운 뒤 지우기가 같은 열쇠를 써서, 대소문자 · 링크만 다른 같은 저장소의 대기가 한 번 띄운 뒤 함께 지워진다(PC R4 GA5)
const 열쇠경로 = (p) => {
  if (!p) return '';
  const 실 = 실경로(p);
  if (실) return 실;
  const q = path.resolve(p).normalize('NFC');
  return process.platform === 'win32' ? q.replace(/[\\/]+$/, '').toLowerCase() : q.replace(/\/+$/, '') || '/';
};
const 기동열쇠 = (x) => `${x.kind}\u0001${열쇠경로(x.저장소)}\u0001${열쇠경로(x.실행뿌리)}`;
function 기동합치기(...목록들) {
  const 본 = new Map();
  for (const x of 목록들.flat()) { const 줄 = 기동줄(x); if (줄 && !본.has(기동열쇠(줄))) 본.set(기동열쇠(줄), 줄); }
  return [...본.values()];
}
/** ack 파일 전체 → { ackIds, invalidAckIds, lastGeneratedAt, seenSources, pendingTriggers }.
 *  invalidAckIds: 로컬에서 무효를 확정해 서버에 돌려줄 결정(전송이 확인되면 덜어 낸다) ·
 *  lastGeneratedAt: 마지막으로 서버에 보낸 판의 generatedAt(다음 판은 이보다 늦게 만든다) · seenSources: 상태 파일별로 항목을 본 적 있는가 ·
 *  pendingTriggers: 결정을 반영했지만 아직 띄우지 못한 실행기(다음 트리거 동기화가 이어서 띄운다) */
/** 게시 기록 { [token]: { [자리]: { at, sha256?, media? } } } — 구형 문자열 at도 읽는다. 꼴이 맞는 칸만, 가장 늦은 at 기준 최근 500토큰(r6 GA3 · r7 GA2 · GA7) */
function 게시토큰정리(v) {
  const 표 = {};
  for (const [t, 자리들] of Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})) {
    if (!/^[0-9a-f]{10}$/.test(t) || !자리들 || typeof 자리들 !== 'object') continue;
    for (const [자리, x] of Object.entries(자리들)) {
      const at = typeof x === 'string' ? x : typeof x?.at === 'string' ? x.at : '';
      if (!/^\d{1,2}$/.test(자리) || !at) continue;
      const sha256 = /^[0-9a-f]{64}$/.test(String(x?.sha256 || '')) ? x.sha256 : '';
      const m = x?.media; const 온전 = sha256 && m && UUID꼴.test(String(m.id || '')) && ['image', 'video'].includes(m.kind);
      (표[t] ||= {})[자리] = { at, ...(sha256 ? { sha256 } : {}),
        ...(온전 ? { media: { id: String(m.id).toLowerCase(), kind: m.kind, mimeType: String(m.mimeType || ''), byteSize: Number(m.byteSize) || 0 } } : {}) };
    }
  }
  const 늦은 = (x) => Object.values(x).reduce((m, a) => (a.at > m ? a.at : m), '');
  return Object.fromEntries(Object.entries(표).sort((a, b) => 늦은(b[1]).localeCompare(늦은(a[1]))).slice(0, 500));
}
function ack판읽기(파일) {
  try {
    const v = JSON.parse(fs.readFileSync(파일, 'utf8'));
    const ackIds = Array.isArray(v?.ackIds) ? v.ackIds.filter((x) => typeof x === 'string' && UUID꼴.test(x)).map((x) => x.toLowerCase()) : [];
    const invalidAckIds = uuid목록(v?.invalidAckIds);
    const lastGeneratedAt = typeof v?.lastGeneratedAt === 'string' && Number.isFinite(Date.parse(v.lastGeneratedAt)) ? v.lastGeneratedAt : '';
    const seenSources = { actions: v?.seenSources?.actions === true, preview: v?.seenSources?.preview === true };
    const pendingTriggers = 기동합치기(Array.isArray(v?.pendingTriggers) ? v.pendingTriggers : []);
    return { ackIds, invalidAckIds, lastGeneratedAt, seenSources, pendingTriggers, postedTokens: 게시토큰정리(v?.postedTokens) };
  } catch { return { ackIds: [], invalidAckIds: [], lastGeneratedAt: '', seenSources: { actions: false, preview: false }, pendingTriggers: [], postedTokens: {} }; }
}
function ack읽기(파일) { return ack판읽기(파일).ackIds; }
/** lastGeneratedAt을 주지 않으면 파일에 있던 값을 그대로 둔다. 더: { seenSources, pendingTriggers, invalidAckIds, postedTokens } 중 준 칸만 바꾸고 나머지는 그대로 둔다 */
function ack쓰기(파일, ids, 때 = new Date(), lastGeneratedAt, 더 = {}) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 앞 = ack판읽기(파일);
  const 마지막 = lastGeneratedAt === undefined ? 앞.lastGeneratedAt : lastGeneratedAt;
  const 본 = 더.seenSources ? { actions: 더.seenSources.actions === true, preview: 더.seenSources.preview === true } : 앞.seenSources;
  const 기동 = Array.isArray(더.pendingTriggers) ? 기동합치기(더.pendingTriggers) : 앞.pendingTriggers;
  const 무효 = Array.isArray(더.invalidAckIds) ? uuid목록(더.invalidAckIds) : 앞.invalidAckIds;
  const 게시 = 더.postedTokens ? 게시토큰정리(더.postedTokens) : 앞.postedTokens;
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify({ version: 1, ackIds: [...new Set(ids)].slice(-한도.ackIds), invalidAckIds: 무효, updatedAt: new Date(때).toISOString(), ...(마지막 ? { lastGeneratedAt: 마지막 } : {}),
    seenSources: 본, pendingTriggers: 기동, ...(Object.keys(게시).length ? { postedTokens: 게시 } : {}) }, null, 1)}\n`);
  fs.renameSync(임시, 파일);
}

// ── 결정 반영 · 트랙 기동 ─────────────────────────────────────────────────────

/** 결정이 기록될 로컬 상태 파일 경로(act: → 액션 state, pv: → 시안 state). 모르면 '' */
function 결정상태파일(id, { env, 액션상태파일, 시안상태파일 }) {
  try {
    if (String(id).startsWith('act:')) return 액션().상태경로(env, 액션상태파일);
    if (String(id).startsWith('pv:')) return 시안상태파일 ? path.resolve(시안상태파일) : 시안().상태경로(env);
  } catch { /* 모름 */ }
  return '';
}

/**
 * 서버가 알려 준 고아 결정(판 밖에 남은 결정)이 로컬에서 무효로 확정되는가 — 읽기 전용으로 본다.
 *   상태 파일을 단 한 번(상태엄격읽기) 읽어, 없거나 비었거나 읽기 · 파싱에 실패하면 false(아무것도 확정하지 않고 보류)다.
 *   정상으로 읽었어도 항목이 단순히 없으면(일시 누락일 수 있다) false로 보존한다 — 서버도 복원된 줄의 결정을 지키는 규칙과 같다.
 *   항목이 실제로 있고 pending이 아니거나 지문이 달라졌을 때(명시적 종결 · 무효화 확정)만 true다
 */
function 고아무효인가(d, { env, 액션상태파일, 시안상태파일, 미디어캐시파일 }) {
  const id = String(d?.id || '');
  const 파일 = 결정상태파일(id, { env, 액션상태파일, 시안상태파일 });
  if (!파일) return false;
  try {
    if (id.startsWith('act:')) {
      const 읽음 = 액션().상태엄격읽기(파일);
      if (!읽음.ok) return false;
      const it = 읽음.state.items?.[id.slice(4)];
      if (!it || typeof it !== 'object') return false;
      if (it.status !== 'pending') return true;
      return it.fingerprint !== d.fingerprint && 액션().워크스페이스지문(it) !== d.fingerprint;
    }
    if (id.startsWith('pv:')) {
      const 읽음 = 시안().상태엄격읽기(파일);
      if (!읽음.ok) return false;
      const it = 읽음.state.items?.[id.slice(3)];
      if (!it || typeof it !== 'object') return false;
      if (it.status !== 'pending') return true;
      const 해시들 = 시안첨부해시들(it, { env, cacheFile: 미디어캐시파일 });
      // 첨부를 지금 읽을 수 없으면(덮어쓰는 중 등) 지문이 달라졌다고 확정하지 않는다(GPT GC1)
      if (읽을수없는첨부(해시들)) return false;
      // 파일이 옮겨졌거나 캐시가 비워져 「missing:」 표식만 남았으면 바꿔치기 증거가 아니다 — 무효로 확정하지 않는다(GPT GC9)
      if (해시들.some((h) => String(h).startsWith('missing:'))) return false;
      return (해시들.length ? 시안().시안지문(it, 해시들) : 시안().시안지문(it)) !== d.fingerprint;
    }
  } catch { return false; }
  return false;
}

// ── 상위 25% 후속 3편(기능 4, hit:<entryId>) ──────────────────────────────────

const 후속id꼴 = /^[A-Za-z0-9._:/-]{1,76}$/;
const 후속장부상대 = path.join('docs', '마케팅', '기획장부', '후속3편대기.jsonl');

/** 후속3편대기.jsonl 경로. 시험 자리에서는 후속장부나 repoRoot를 명시해야 한다(공용 저장소 보호) */
function 후속장부경로({ env = process.env, 후속장부, repoRoot } = {}) {
  if (후속장부) return path.resolve(후속장부);
  if (!repoRoot && 시험자리인가(env)) throw new Error('TEST_NO_REPO: 시험 자리에서는 후속장부나 repoRoot를 주어야 해요.');
  return path.join(path.resolve(repoRoot || 뿌리), 후속장부상대);
}

function 후속장부줄들(파일) {
  let 글 = '';
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { 글: '', 줄들: [] }; throw e; }
  const 줄들 = [];
  for (const 줄 of 글.split(/\r?\n/)) {
    if (!줄.trim()) continue;
    try { const v = JSON.parse(줄); if (v && typeof v === 'object') 줄들.push(v); } catch { /* 깨진 줄은 건너뛴다(지우지 않는다) */ }
  }
  return { 글, 줄들 };
}

/** 서버 followup(원본 게시물 · 비교 지표 · 3편 기획안)을 마스킹한 구조로 옮긴다. 모르는 칸은 버린다(GC3) */
function 후속구조(f) {
  const o = f && typeof f === 'object' && !Array.isArray(f) ? f : {};
  const 수 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const 지표 = (Array.isArray(o.topMetrics) ? o.topMetrics : []).slice(0, 20).filter((m) => m && typeof m === 'object').map((m) => 빈칸뺌({
    id: 한줄(m.id, 80), label: 한줄(m.label, 한도.metaText), value: 수(m.value), unit: 한줄(m.unit, 20), median: 수(m.median),
    deltaPercent: 수(m.deltaPercent), sampleCount: Number.isSafeInteger(m.sampleCount) && m.sampleCount >= 0 ? m.sampleCount : null, ...(m.window === true ? { window: true } : {}),
  }));
  const slots = (Array.isArray(o.slots) ? o.slots : []).slice(0, 10).filter((x) => x && typeof x === 'object').map((x, i) => 빈칸뺌({
    slot: Number.isSafeInteger(x.slot) && x.slot > 0 ? x.slot : i + 1, label: 한줄(x.label, 한도.metaText), guide: 한줄(x.guide, 한도.summary),
    title: 한줄(x.title, 한도.title), hook: 한줄(x.hook, 한도.summary), angle: 한줄(x.angle, 한도.summary),
  }));
  const 형식 = o.format && typeof o.format === 'object' ? 빈칸뺌({ id: 한줄(o.format.id, 80), label: 한줄(o.format.label, 한도.metaText) }) : null;
  return {
    source: 빈칸뺌({ title: 한줄(o.title, 한도.title), url: 안전링크(o.url), format: 형식 && Object.keys(형식).length ? 형식 : null,
      platform: 한줄(o.platform, 40), channelName: 한줄(o.channelName, 80), observedAt: 시각(o.observedAt) || null, topMetrics: 지표 }),
    slots,
  };
}
const 후속장부상대글 = 'docs/마케팅/기획장부/후속3편대기.jsonl';
/**
 * 후속 3편 기획안이 완전한가(GD7) — 서버가 보낸 slots가 정확히 3개이고, 슬롯 번호(원본 값)가 1 · 2 · 3을 모두 가지며,
 * 마스킹한 각 슬롯에 비어 있지 않은 기획 본문(title · hook · angle, 서버 기본 꼴의 label · guide 중 하나 이상)이 있을 때만 true
 */
/** 슬롯 3개 · 번호 1 · 2 · 3 중복 없음 · 각 슬롯에 기획 본문 — 새 결정과 기존 queued 줄 판정이 함께 쓴다(r6 GA10) */
function 슬롯배열유효(slots) {
  if (!Array.isArray(slots) || slots.length !== 3) return false;
  const 번호 = slots.map((x) => (x && typeof x === 'object' && Number.isSafeInteger(x.slot) ? x.slot : null));
  if (new Set(번호).size !== 3 || ![1, 2, 3].every((n) => 번호.includes(n))) return false;
  return slots.every((x) => ['title', 'hook', 'angle', 'label', 'guide'].some((k) => typeof x?.[k] === 'string' && x[k].trim()));
}
function 후속슬롯완전(원본슬롯, 구조슬롯) {
  return 슬롯배열유효(원본슬롯) && 슬롯배열유효(구조슬롯);
}

/**
 * 워크스페이스에서 내린 상위 25% 후속 3편 결정을 로컬에 멱등 반영한다.
 *   approve → 후속3편대기.jsonl에 { entryId, hitId, decisionId, approvedAt, feedback, status: 'queued', source, slots } 한 줄
 *     entryId는 서버가 준 원본 entryId(d.entryId)를 먼저 쓴다 — 긴 entryId는 hit:h-<해시>로 줄어 id에서 되살릴 수 없다(GC3).
 *     source(원본 제목 · 링크 · 형식 · 비교 지표)와 slots(3편 기획안)는 서버 followup을 마스킹해 옮긴다. 같은 entryId(또는 hitId)가 있으면 쓰지 않는다
 *   reject  → 파일을 건드리지 않고 확정한다
 *   운영상태폴더를 주면(운영 사본) 쓰기 전 · 후에 운영사본.남은장부적기에 그 장부를 적어 같은 갱신 회차가 origin/master로 올리게 한다(GC4)
 *   OS 잠금 안에서 읽고 원자 쓰기로 바꿔 끼우므로 두 동기화가 겹쳐도 같은 entryId가 두 줄이 되지 않는다
 */
function 후속결정반영(d, { env = process.env, 후속장부, repoRoot, 운영상태폴더, _남은장부적기 } = {}) {
  const hitId = String(d?.id || '');
  const 꼬리 = hitId.slice(4);
  if (!hitId.startsWith('hit:') || !후속id꼴.test(꼬리)) return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  const entryId = typeof d.entryId === 'string' && d.entryId.trim() ? 한줄(d.entryId, 300) : 꼬리;
  if (!entryId) return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  if (d.decision === 'reject') return { ok: true, applied: true, status: 'rejected' };
  if (d.decision !== 'approve') return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  const 파일 = 후속장부경로({ env, 후속장부, repoRoot });
  const 적기 = 운영상태폴더 ? (typeof _남은장부적기 === 'function' ? _남은장부적기
    : (경로들, 결과) => require('../운영사본.js').남은장부적기(경로들, 결과, 운영상태폴더)) : null;
  const 남은장부 = () => 적기([후속장부상대글], { 결과: '미게시', 이유: '워크스페이스 후속 3편 승인' });
  const { OS잠금 } = require('./OS잠금.js');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 잠금 = OS잠금(`${파일}.lock.sqlite`, { 기다림ms: 2000 });
  if (잠금.busy) return { ok: false, busy: true, error: '후속 3편 대기열 잠금을 잡지 못했어요.' };
  try {
    const { 글, 줄들 } = 후속장부줄들(파일);
    const 같은줄 = (x) => x.entryId === entryId || (x.hitId && x.hitId === hitId);
    const 앞줄 = 줄들.find(같은줄);
    const 앞슬롯 = 앞줄 ? (Array.isArray(앞줄.slots) ? 앞줄.slots : 앞줄.followup?.slots) : null;
    // 처리 끝났거나 슬롯 3개가 온전한 줄은 멱등. queued인데 슬롯이 비거나 모자란 줄은 이번 완전한 결정으로 복구한다(GE1)
    const 앞온전 = 슬롯배열유효(앞슬롯);
    if (앞줄 && (앞줄.status !== 'queued' || 앞온전)) {
      // 이미 적힌 줄도 남은장부에 다시 적는다 — 앞 회차가 쓰고 올리기 전에 끊겼어도 이번 갱신이 올린다(이미 올라갔으면 갱신이 지운다)
      if (적기) { try { 남은장부(); } catch { /* 줄은 이미 있다 */ } }
      return { ok: true, applied: true, alreadyApplied: true, status: 'queued' };
    }
    const 때 = Date.parse(d.decidedAt || '');
    const 구조 = 후속구조(d.followup);
    // 서버가 3편 기획안(followup.slots)을 실어 보낸 완전한 응답일 때만 대기열에 적고 ACK한다. 빈 slots면 적지도 ACK하지도 않고
    // 보류해 다음 동기화에 다시 받는다(GPT GC7)
    if (!후속슬롯완전(d?.followup?.slots, 구조.slots)) {
      return { ok: false, deferred: true, reason: 'FOLLOWUP_INCOMPLETE', error: '후속 3편 기획안(slots)이 비어 있어 기록하지 않고 다음 동기화로 미뤘어요.' };
    }
    const 줄 = {
      entryId,
      hitId,
      decisionId: UUID꼴.test(String(d.decisionId || '')) ? String(d.decisionId).toLowerCase() : '',
      approvedAt: Number.isFinite(때) ? new Date(때).toISOString() : new Date().toISOString(),
      feedback: 한줄(d.feedback || '', 600),
      status: 'queued',
      source: 구조.source,
      slots: 구조.slots,
    };
    // 쓰기 전에 남은장부에 먼저 적는다 — 적지 못하면 쓰지 않고(ack하지 않고) 다음 동기화에 다시 받는다
    if (적기) { try { 남은장부(); } catch (e) { return { ok: false, error: 한줄(`남은장부에 적지 못해 후속 3편을 기록하지 않았어요: ${e?.message || e}`, 200) }; } }
    let 바꿈 = false;
    const 고친글 = 앞줄 ? 글.split(/\r?\n/).map((l) => {
      if (바꿈 || !l.trim()) return l;
      try { if (같은줄(JSON.parse(l) || {})) { 바꿈 = true; return JSON.stringify(줄); } } catch { /* 깨진 줄은 그대로 */ }
      return l;
    }).join('\n') : '';
    원자쓰기(파일, 바꿈 ? `${고친글.replace(/\n*$/, '')}\n` : `${글}${글 && !글.endsWith('\n') ? '\n' : ''}${JSON.stringify(줄)}\n`);
    if (적기) { try { 남은장부(); } catch { /* 앞에서 이미 적었다 */ } }
    return { ok: true, applied: true, status: 'queued', ...(바꿈 ? { repaired: true } : {}) };
  } finally { 잠금.풀기(); }
}

async function 결정반영(d, { env, 액션상태파일, 시안상태파일, 시안장부, 시안저장소, 운영상태폴더, 후속장부, repoRoot, 미디어캐시파일 }) {
  const id = String(d?.id || '');
  if (id.startsWith('hit:')) return 후속결정반영(d, { env, 후속장부, repoRoot, 운영상태폴더 });
  const 공통 = { decision: d.decision, fingerprint: d.fingerprint, decidedAt: d.decidedAt, decidedBy: d.decidedBy, decisionId: d.decisionId, source: 'workspace' };
  // 거절에 붙은 고칠 점 한 줄도 넘긴다(12-14 영업 첫 연락 「고칠 점」 — 실행기가 다시 쓰기에 쓴다)
  if (id.startsWith('act:')) return 액션().외부결정적용({ ...공통, token: id.slice(4), ...(d.decision === 'reject' && d.feedback ? { feedback: String(d.feedback) } : {}) }, { env, ...(액션상태파일 ? { 상태파일: 액션상태파일 } : {}) });
  if (id.startsWith('pv:')) {
    return 시안().외부결정적용({ ...공통, token: id.slice(3), choiceIndex: d.choiceIndex, feedback: d.feedback },
      { env, ...(시안상태파일 ? { 상태파일: 시안상태파일 } : {}), ...(시안장부 ? { 장부: 시안장부 } : {}), ...(시안저장소 ? { 저장소: 시안저장소 } : {}), ...(운영상태폴더 ? { 운영상태폴더 } : {}),
        // 첨부 시안은 판에 올린 지문과 같은 규칙(첨부 내용 해시)으로 대조한다(GC1)
        _첨부해시들: (it) => 시안첨부해시들(it, { env, cacheFile: 미디어캐시파일 }) });
  }
  return { ok: false, skipped: true, reason: 'UNKNOWN_KIND' };
}

/** 트랙 실행기 명령(도구 저장소 기준) — 새 결정을 받은 트랙만 한 번 띄운다. 대상: 그 실행기가 볼 작업본(--저장소, 검증한 경로만) */
function 트랙명령(kind, repoRoot = 뿌리, 대상) {
  const t = (p) => path.join(repoRoot, 'tools', ...p.split('/'));
  const 곳 = 대상 ? ['--저장소', 대상] : [];
  return {
    'reels-dm': [t('릴스DM자동연결.js'), '--실행', ...곳],
    'auto-patch': [t('자동화서버/대기패치처리.cjs'), '--승인반영', ...곳],
    'sales-followup': [t('영업자동화/cli.mjs'), '동기화', '--실행'],
    // 문의 답장은 결정 처리만 한다(새 초안 쓰기와 카본 호출은 30분 예약 「SYNK 문의 답장」이 맡는다)
    'inquiry-reply': [t('문의답장/cli.mjs'), '결정처리', '--실행'],
    // 영업 첫 연락도 결정 처리만 한다(묶음 만들기와 카본 고쳐 쓰기는 30분 예약 「SYNK 첫 연락 묶음」이 맡는다)
    'sales-outreach': [t('영업자동화/cli.mjs'), '첫연락결정', '--실행'],
  }[kind] || null;
}
/** 띄운 자식이 실제로 시작됐는지(spawn) 실패했는지(error) 먼저 오는 이벤트로 가린다. EventEmitter가 아닌 단순 가짜 자식은
 *  예전처럼 곧바로 성공으로 본다. 실제 child_process 자식은 반드시 둘 중 하나를 낸다(오지 않으면 기다림ms 뒤 성공으로 본다) */
function 기동판정(자식, 기다림ms = 3000) {
  if (!(자식 instanceof EventEmitter) || typeof 자식.once !== 'function' || typeof 자식.emit !== 'function') return Promise.resolve({ ok: true });
  return new Promise((res) => {
    let 끝남 = false;
    const 끝 = (v) => { if (끝남) return; 끝남 = true; clearTimeout(타이머); 자식.removeListener('spawn', 시작); 자식.removeListener('error', 실패); res(v); };
    const 시작 = () => 끝({ ok: true });
    const 실패 = (e) => 끝({ ok: false, error: 한줄(e?.code ? `${e.code} ${e.message || ''}` : e?.message || e, 160) });
    자식.once('spawn', 시작);
    자식.once('error', 실패);
    const 타이머 = setTimeout(() => 끝({ ok: true }), 기다림ms);
    타이머.unref?.();
  });
}
/** 작업들: kind 문자열 또는 { kind, 저장소?, 실행뿌리? } — 같은 (kind, 저장소, 실행뿌리)는 한 번만 띄운다.
 *  실행뿌리(결정을 반영한 도구 저장소, 없으면 지금 repoRoot)와 저장소는 허용 목록(지금 repoRoot · 공용 작업본 · 등록된 운영 사본)과
 *  실경로로 맞을 때만 쓴다. 실행기는 실행뿌리의 tools에서 process.execPath로 직접(shell 없이) 띄운다.
 *  실제로 시작(spawn 이벤트)했을 때만 ok: true다 — 비동기 error(EACCES 등)면 ok: false라 기동 대기에서 지우지 않는다 */
async function 트랙기동(작업들, { repoRoot = 뿌리, env = process.env, spawnImpl = spawn, _운영저장소들 } = {}) {
  const 띄움 = []; const 본 = new Set();
  for (const 일 of 작업들) {
    const kind = typeof 일 === 'string' ? 일 : 일?.kind;
    const 적힌뿌리 = typeof 일 === 'object' && 일?.실행뿌리 ? 일.실행뿌리 : repoRoot;
    const 실행곳 = 허용저장소(적힌뿌리, repoRoot, _운영저장소들);
    if (!실행곳) { 띄움.push({ kind, ok: false, error: '허용되지 않은 실행 저장소', 원래: 일 }); continue; }
    let 대상 = '';
    if (typeof 일 === 'object' && 일?.저장소) {
      대상 = 허용저장소(일.저장소, repoRoot, _운영저장소들) || '';
      if (!대상) { 띄움.push({ kind, ok: false, error: '허용되지 않은 대상 저장소', 원래: 일 }); continue; }
    }
    // 릴스 DM 실행기가 들어 있는 저장소가 곧 작업 대상이면 --저장소를 넘기지 않는다 — 그래야 실행기가 운영 사본을 스스로 알아보고
    // 공용 작업본의 영상 · 미디어를 보조 저장소로 읽는다(--저장소를 주면 보조 저장소를 끈다)
    if (kind === 'reels-dm' && 대상 && 실경로(대상) === 실경로(실행곳)) 대상 = '';
    const 열쇠 = `${kind}\u0001${열쇠경로(대상)}\u0001${열쇠경로(실행곳)}`;
    if (본.has(열쇠)) continue;
    본.add(열쇠);
    const 인자 = 트랙명령(kind, 실행곳, 대상);
    if (!인자 || !fs.existsSync(인자[0])) { 띄움.push({ kind, ok: false, error: '실행기를 찾지 못했다', 원래: 일 }); continue; }
    let 자식;
    try {
      자식 = spawnImpl(process.execPath, 인자, { cwd: 실행곳, detached: true, stdio: 'ignore', windowsHide: true, shell: false, env: { ...env, SYNK_OPS_APPROVAL_TRIGGERED: '1' } });
      자식?.on?.('error', () => {});
    } catch (e) { 띄움.push({ kind, ok: false, error: 한줄(e?.message || e, 160), 원래: 일 }); continue; }
    const 판정 = await 기동판정(자식);
    if (!판정.ok) { 띄움.push({ kind, ok: false, error: 판정.error || '실행기를 띄우지 못했다', 원래: 일 }); continue; }
    try { 자식?.unref?.(); } catch { /* 무시 */ }
    띄움.push({ kind, ok: true, ...(대상 ? { 저장소: 대상 } : {}), 실행뿌리: 실행곳, 원래: 일 });
  }
  return 띄움;
}
/** 패치 카드의 meta.repoRoot를 검증한다 — 실존 폴더이고 실경로가 repoRoot · 공용 작업본 · 운영 사본 중 하나와 같을 때만 그 경로 */
function 허용저장소(후보, repoRoot, _운영저장소들) {
  const 실 = 실경로(후보);
  if (!실) return null;
  try { if (!fs.statSync(실).isDirectory()) return null; } catch { return null; }
  const 허용 = [repoRoot, ...(typeof _운영저장소들 === 'function' ? _운영저장소들() : 운영저장소들())].map(실경로).filter(Boolean);
  return 허용.includes(실) ? path.resolve(후보) : null;
}

// ── 동기화 ───────────────────────────────────────────────────────────────────

const 응답요약 = (r) => (r && typeof r === 'object' ? { ok: r.ok === true, stored: r.stored === true, reason: r.reason || '', revision: r.revision ?? null, counts: r.counts || null } : null);

// ── 대용량 시안 백그라운드 업로드(GPT GC2) ─────────────────────────────────────

const 미디어잠금경로 = (ack경로) => path.join(path.dirname(ack경로), 'ws-media-upload.lock.sqlite');
const 미디어만시간ms = 120_000;

/**
 * 미디어만 올리는 detached 자식을 띄운다 — 이미 다른 자식이 미디어 잠금을 쥐고 있으면 띄우지 않는다.
 *   기동: 시험용 주입(인자 배열, 옵션) → 자식. 없으면 spawn(process.execPath, [이 모듈, '--실행', '--미디어만', …], detached)
 *   → { ok, started?, reason?, error? }
 */
function 미디어뒤로기동({ env = process.env, ack경로, 시안상태파일, 미디어캐시파일, 기동 } = {}) {
  try {
    const { OS잠금 } = require('./OS잠금.js');
    const 잠금 = OS잠금(미디어잠금경로(ack경로), { 기다림ms: 0 });
    if (잠금.busy) return { ok: true, started: false, reason: 'ALREADY_RUNNING' };
    잠금.풀기();
    const 인자 = [__filename, '--실행', '--미디어만', '--ack파일', ack경로,
      ...(시안상태파일 ? ['--시안상태', path.resolve(시안상태파일)] : []), ...(미디어캐시파일 ? ['--미디어캐시', path.resolve(미디어캐시파일)] : [])];
    const 옵션 = { cwd: 뿌리, detached: true, stdio: 'ignore', windowsHide: true, shell: false, env: { ...env, SYNK_OPS_APPROVAL_MEDIA_ONLY: '1' } };
    const 자식 = typeof 기동 === 'function' ? 기동(인자, 옵션) : spawn(process.execPath, 인자, 옵션);
    자식?.on?.('error', () => {});
    try { 자식?.unref?.(); } catch { /* 무시 */ }
    return { ok: true, started: true };
  } catch (e) { return { ok: false, started: false, error: 한줄(e?.message || e, 160) }; }
}

/** 미디어만 올린다(백그라운드 자식) — 미디어 잠금 안에서 로그인 → 시안 첨부 업로드 · 캐시 기록 → 로그아웃. 판 · 결정은 주고받지 않는다 */
async function 미디어만올리기({ env, connect, dryRun, signal, 시간제한ms, 미디어옵션, ack경로, logout }) {
  if (dryRun) return { ok: true, sent: false, mediaOnly: true, skipped: true, reason: 'DRY_RUN' };
  if (시험자리인가(env) && typeof connect !== 'function') return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT', mediaOnly: true };
  const { OS잠금 } = require('./OS잠금.js');
  const 잠금 = OS잠금(미디어잠금경로(ack경로), { 기다림ms: 0 });
  if (잠금.busy) return { ok: true, skipped: true, reason: 'BUSY', mediaOnly: true };
  const 제한 = Number(시간제한ms) > 0 ? Number(시간제한ms) : 미디어만시간ms;
  const 마감 = Date.now() + 제한;
  const 중단됨 = () => Boolean(signal?.aborted || Date.now() >= 마감);
  let ws = null;
  try {
    const open = connect || ((o) => require('../작업실예약.js').connect({ ...(signal ? { fetchImpl: (u, i = {}) => fetch(u, { ...i, signal }) } : {}), ...o }));
    ws = await open(signal ? { signal } : {});
    const r = await 시안미디어준비({ ...미디어옵션, connect: ws, 중단됨, signal, 잠금경로: null });
    return { ok: true, mediaOnly: true, uploaded: r.올림, ready: r.표.size, remaining: Number(r.남음) || 0,
      failed: r.실패.map((x) => ({ token: x.token || '', reason: x.reason || '', error: x.error || '' })) };
  } catch (e) {
    return { ok: false, mediaOnly: true, error: 한줄(e?.message || e, 300) };
  } finally {
    if (ws && logout) { try { await ws.post(경로들.logout, {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
    잠금.풀기();
  }
}

/**
 * 한 번 동기화한다. dryRun(기본)은 판만 만들고 로그인 · 네트워크 0회.
 *   실행: 로그인 → sync(밀린 ackIds 포함) → pendingDecisions 반영 → 반영 · 영구 건너뜀 decisionId를 ack 파일에 원자 저장 →
 *   새 ack가 있으면 곧바로 두 번째 sync(ack 확정 + 바뀐 상태) → finally 로그아웃. 트리거면 두 번째 sync 뒤에 새로 반영한 트랙 실행기를 한 번 띄운다.
 *   상태 파일을 제대로 읽지 못한 판(partialRead)은 올리지 않는다(PARTIAL_READ) — 서버의 승인 카드를 부분 판으로 지우지 않게.
 *   generatedAt은 ack 파일의 lastGeneratedAt보다 최소 1ms 늦게 만든다(서버는 같거나 이른 판을 받지 않는다).
 *   signal · 시간제한ms: 중단되면 결정 반영 · 파일 쓰기 · 실행기 기동을 하지 않고 { ok: false, timeout: true }로 돌아온다
 */
async function 동기화실행({ env = process.env, repoRoot, connect, dryRun = true, 액션상태파일, 시안상태파일, 시안장부, 시안저장소, 운영상태폴더,
  ack파일, 트리거 = false, clock = () => new Date(), 전환점검포함 = true, 전환점검, 점검저장소, spawnImpl, signal, 시간제한ms,
  logout = !(env || process.env).SYNK_WORKSPACE_SESSION, 게시확정, _운영저장소들, 미디어캐시파일, 후속장부, 미디어만 = false, 기동 } = {}) {
  const 실행뿌리 = repoRoot ? path.resolve(repoRoot) : 뿌리;
  const ack경로 = ack파일 ? path.resolve(ack파일) : 기본ack경로(env, 액션상태파일);
  // 운영 사본(운영상태폴더)에서는 미디어 캐시도 그 폴더에 둔다 — 백그라운드 자식(미디어뒤로기동)에도 같은 경로를 넘긴다(카본 C3)
  if (!미디어캐시파일 && 운영상태폴더) 미디어캐시파일 = path.join(path.resolve(운영상태폴더), 'ws-media-cache.json');
  const 마감 = Number(시간제한ms) > 0 ? Date.now() + Number(시간제한ms) : null;
  const 중단됨 = () => Boolean(signal?.aborted || (마감 !== null && Date.now() >= 마감));
  let 직전ms = 0;
  const 다음생성ms = () => {
    const 지금 = new Date(clock()).getTime();
    // 앞 판이 지나치게 미래면(시계 되돌림 등) 서버의 미래 한도(5분) 안에서만 따라간다
    const ms = 직전ms && 직전ms - 지금 < 4 * 60_000 ? Math.max(지금, 직전ms + 1) : 지금;
    직전ms = ms;
    return ms;
  };
  // 시안 실물 미디어(토큰 → media 목록). 미리보기는 캐시만 보고, 실제 동기화는 로그인 뒤 올려서 채운다
  let 미디어표 = new Map(); let 미디어실패 = [];
  const 미디어옵션 = { env, 시안상태파일, cacheFile: 미디어캐시파일, now: () => new Date(clock()).getTime(), 잠금경로: 미디어잠금경로(ack경로), ack파일: ack경로 };
  const 짓기 = (ackIds, 생성ms, invalidAckIds = []) => 스냅샷짓기({ env, repoRoot, 액션상태파일, 시안상태파일, 전환점검포함, 전환점검, 점검저장소, clock, ackIds, invalidAckIds, 생성ms,
    본적있음: ack판읽기(ack경로).seenSources, 미디어표, 미디어캐시파일 });
  const 무효읽기 = () => ack판읽기(ack경로).invalidAckIds;
  // 미디어만: 결정 · 판은 주고받지 않고 남은 시안 첨부만 끝까지 올려 캐시에 기록한다(백그라운드 자식, GPT GC2)
  if (미디어만) return 미디어만올리기({ env, connect, dryRun, signal, 시간제한ms, 미디어옵션, ack경로, logout });
  // 미리보기는 미디어 캐시 · 경로 기록을 한 글자도 고치지 않는다(GPT GC6)
  if (dryRun) { try { 미디어표 = (await 시안미디어준비({ ...미디어옵션, 쓰기안함: true })).표; } catch { /* 미리보기는 미디어 없이 */ } }
  const 첫판 = 짓기(ack읽기(ack경로));
  const 기본 = { bytes: 첫판.bytes, counts: 첫판.counts, warnings: 첫판.warnings };
  if (dryRun) return { ok: true, sent: false, ...기본, partialRead: 첫판.partialRead, snapshot: 첫판.snapshot };
  if (시험자리인가(env) && typeof connect !== 'function' && String(env?.SYNK_OPS_APPROVAL_SYNC_ALLOW_TEST || process.env.SYNK_OPS_APPROVAL_SYNC_ALLOW_TEST || '') !== '1') {
    return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT', ...기본 };
  }
  // 동기화는 한 번에 하나만 — ack 파일을 두 동기화가 엇갈려 쓰지 않게
  const { OS잠금 } = require('./OS잠금.js');
  fs.mkdirSync(path.dirname(ack경로), { recursive: true });
  const 잠금 = OS잠금(ack경로.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 2000 });
  if (잠금.busy) return { ok: false, skipped: true, reason: 'BUSY', ...기본 };
  let ws = null;
  // 마지막 미디어 준비에서 끝내지 못한 첨부 수 · 판에서 뺀(올린 미디어와 지금 파일이 다른) 시안 수
  let 미디어남음 = 0; let 미디어불일치 = 0; let 뒤로올림 = null;
  // 10초 비차단 회차(운영사본.js — 실행 · 트리거 · 운영 자리)에서 못 올린 첨부가 남으면 큰 시안이 마감에 잘리지 않게
  // 미디어만 올리는 detached 자식을 한 번 띄운다(중복 기동은 미디어 잠금으로 막는다, GPT GC2)
  const 뒤로올리기 = () => {
    if (뒤로올림 || !(미디어남음 > 0 || 미디어불일치 > 0)) return 뒤로올림;
    if (dryRun !== false || 트리거 !== true || (시험자리인가(env) && typeof 기동 !== 'function')) return 뒤로올림;
    뒤로올림 = 미디어뒤로기동({ env, ack경로, 시안상태파일, 미디어캐시파일, 기동 });
    return 뒤로올림;
  };
  const 시간끝 = (단계) => {
    if (ws) 뒤로올리기();
    return { ok: false, timeout: true, sent: Boolean(ws), ...기본, 단계, error: '운영 승인함 동기화 시간제한에 걸려 멈췄다(다음 동기화에 이어서)',
      ...(뒤로올림 ? { backgroundMedia: 뒤로올림 } : {}) };
  };
  // 보낼 판에 generatedAt을 붙이고, 보내기 전에 ack 파일에 그 시각을 남긴다(응답을 잃어도 다음 판이 더 늦다)
  //   ACK 확인 전용(끌기 false)이면 pullDecisions:false로 보내 그 사이 관리자가 내린 새 결정을 이번 응답에서 받아 잠그지 않는다
  const 보내기 = async (ackIds, { 끌기 = true, 무효 = [] } = {}) => {
    const 판 = 짓기(ackIds, 다음생성ms(), 무효);
    if (판.partialRead) return { 판, 막힘: true };
    if (!끌기) 판.snapshot.pullDecisions = false;
    ack쓰기(ack경로, ack읽기(ack경로), clock(), 판.snapshot.generatedAt);
    // 이 판에 meta.media로 실어 보내는 시안의 자리별 미디어(게시 확정용, GE3 · E4)
    const 게시맵 = new Map((판.snapshot.items || []).filter((x) => String(x?.id || '').startsWith('pv:') && x.meta?.media?.length)
      .map((x) => [x.id.slice(3), 미디어표.get(x.id.slice(3))]).filter(([, l]) => Array.isArray(l)));
    const r = await ws.post(경로들.sync, 판.snapshot, ...(signal ? [{ signal }] : []));
    // 판을 서버가 받았으면 이번에 항목을 본 상태 파일을 기록해 둔다(다음 회차에 그 파일이 갑자기 사라지면 부분 판으로 막는다)
    // 서버가 저장한 판에 실은 시안 미디어만 게시로 확정한다 — 올리기만으로는 게시가 아니다(GE3 · E4). 정본은 이미 쥔 ack 잠금 아래의
    // postedTokens라 미디어 잠금을 기다리지 않고, 캐시 표시는 기다리지 않는 최선 미러다(r6 GA3 · GA11 · GA13)
    const 게시함 = !dryRun && r?.ok === true && r?.stored !== false && 게시맵.size > 0;
    let 게시 = null;
    if (게시함) {
      게시 = ack판읽기(ack경로).postedTokens; const at = new Date(clock()).toISOString();
      for (const [t, 목록] of 게시맵) 목록.forEach((m, 자리) => { if (/^[0-9a-f]{64}$/.test(String(m?.sha256 || '')) && UUID꼴.test(String(m?.id || ''))) (게시[t] ||= {})[String(자리)] = { at, sha256: m.sha256, media: 미디어꼴({ ...m, id: String(m.id).toLowerCase() }) }; });
    }
    if (r && r.ok === true) ack쓰기(ack경로, ack읽기(ack경로), clock(), undefined, { seenSources: 판.seenSources, ...(게시 ? { postedTokens: 게시 } : {}) });
    if (게시함) 토큰게시표시(캐시파일찾기({ env, cacheFile: 미디어캐시파일 }), 게시맵, { 잠금경로: 미디어잠금경로(ack경로), 기다림ms: 0 });
    return { 판, r };
  };
  try {
    // 잠금 안에서 ack를 다시 읽어 판을 짓는다(잠금 전 판은 크기 미리 보기용)
    const ack판 = ack판읽기(ack경로);
    직전ms = Date.parse(ack판.lastGeneratedAt) || 0;
    const 보낸ack = ack판.ackIds;
    const 보낸무효 = ack판.invalidAckIds;
    // 원격 확인만 남은 워크스페이스 시안 결정(remotePublished: false)이 있으면 판을 짓기 직전에 다시 확인해 done으로 올린다(PC R3 GA6).
    // 비격리 정본(운영 기본 시안 state)에서만 — 격리 판은 결정 즉시 닫힌다
    if (!시안상태파일 && !env?.SYNK_PREVIEW_APPROVAL_STATE) {
      try {
        const 시안파일 = 시안().상태경로(env);
        const 남음 = fs.existsSync(시안파일) && Object.values(시안().상태읽기(시안파일).items || {})
          .some((it) => it && it.decidedSource === 'workspace' && it.remotePublished === false && it.decisionId);
        const 시간 = 마감 === null ? 3000 : Math.min(3000, 마감 - Date.now() - 1000);
        if (남음 && 시간 >= 300) {
          const 확정 = typeof 게시확정 === 'function' ? 게시확정 : (o) => 시안().워크스페이스게시확정(o);
          확정({ env, ...(시안저장소 ? { 저장소: 시안저장소 } : {}), ...(운영상태폴더 ? { 운영상태폴더 } : {}), 시간ms: 시간 });
        }
      } catch { /* 다음 회차가 다시 본다 */ }
    }
    const 미리 = 짓기(보낸ack, undefined, 보낸무효);
    if (미리.partialRead) {
      return { ok: false, sent: false, reason: 'PARTIAL_READ', ...기본, warnings: 미리.warnings,
        error: '승인 상태 파일을 읽지 못해 이번 동기화는 올리지 않았다(기존 승인 카드를 지키려고)' };
    }
    if (중단됨()) return 시간끝('로그인 전');
    const open = connect || ((o) => require('../작업실예약.js').connect({ ...(signal ? { fetchImpl: (u, i = {}) => fetch(u, { ...i, signal }) } : {}), ...o }));
    ws = await open(signal ? { signal } : {});
    if (중단됨()) return 시간끝('로그인 뒤');
    // 시안 미디어표를 짓는다. 올리기: false면 캐시(이미 올린 미디어 · 경로 기록)만 보고, true면 새 첨부를 올린다(SHA-256 캐시로 같은 내용은 한 번만)
    const 미디어준비 = async (올리기, { 사전예산ms } = {}) => {
      try {
        const r = await 시안미디어준비({ ...미디어옵션, ...(올리기 ? { connect: ws } : {}), 중단됨, signal, ...(사전예산ms > 0 ? { 사전예산ms } : {}) });
        미디어표 = r.표; 미디어실패 = r.실패; 미디어남음 = Number(r.남음) || 0;
        return r;
      } catch (e) { 미디어실패 = [{ error: 한줄(e?.message || e, 200) }]; return { 올림: 0 }; }
    };
    // 첫 /sync는 캐시에 있는 미디어로만 짓고 곧바로 보낸다 — 25 MiB 신규 업로드가 10초를 넘겨도 다른 결재(릴스 DM · 서버 패치 · 영업 팔로업 ·
    // 기존 시안 결정)를 주고받는 일이 밀리지 않게 한다. 새 첨부는 결정을 반영한 뒤 남은 시간에 올리고 두 번째 sync로 붙인다(GC10)
    // 사전 조회는 자체 예산(남은 시간의 1/3, 최대 2초) 안에서만 — 미캐시 대용량 파일이 많아도 반드시 첫 /sync에 닿는다(GD5)
    await 미디어준비(false, { 사전예산ms: 마감 === null ? 0 : Math.max(1, Math.min(2000, Math.floor((마감 - Date.now()) / 3))) });
    if (중단됨()) return 시간끝('시안 미디어 캐시 본 뒤');
    const 첫 = await 보내기(보낸ack, { 무효: 보낸무효 });
    if (첫.막힘) return { ok: false, sent: false, reason: 'PARTIAL_READ', ...기본, warnings: 첫.판.warnings, error: '승인 상태 파일을 읽지 못해 이번 동기화는 올리지 않았다' };
    const 판1 = 첫.판; const r1 = 첫.r;
    미디어불일치 = (판1.mediaStale || []).length;
    // 첫 판에 실은 미디어표 요약(토큰별 media id) — 뒤에서 표가 바뀌면(캐시 히트 · 백그라운드 완료 · 빠진 미디어 정리) 새 업로드가 없어도 다시 보낸다(D4)
    const 미디어요약 = () => JSON.stringify([...미디어표.entries()].map(([t, l]) => [t, (l || []).map((m) => String(m?.id || ''))]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
    const 보낸미디어요약 = 미디어요약(); const 보낸불일치 = 미디어불일치;
    if (!r1 || r1.ok !== true) throw new Error('운영 승인함 동기화 응답을 확인하지 못했다');
    if (중단됨()) return 시간끝('첫 응답 뒤');
    // 서버가 이번 ackIds · invalidAckIds를 받았다 — 파일에서 덜어 낸다(그 사이 더해진 것은 남는다)
    if (보낸ack.length || 보낸무효.length) {
      const 보냄 = new Set(보낸ack); const 무효보냄 = new Set(보낸무효);
      ack쓰기(ack경로, ack읽기(ack경로).filter((x) => !보냄.has(x)), clock(), undefined, { invalidAckIds: 무효읽기().filter((x) => !무효보냄.has(x)) });
    }
    const 빠진미디어 = uuid목록(r1.missingMediaIds);
    let 미디어다시 = false; let 빠진뺌 = false;
    const 결정들 = Array.isArray(r1.pendingDecisions) ? r1.pendingDecisions : [];
    const 반영 = []; const 건너뜀 = []; const 보류 = []; const 새ack = []; const 새무효ack = []; const 고아정리 = [];
    const 작업만들기 = () => 트랙작업들(반영, { env, 액션상태파일, repoRoot: 실행뿌리, 지정됨: Boolean(repoRoot), _운영저장소들 });
    const 반영저장 = () => ack쓰기(ack경로, [...ack읽기(ack경로), ...새ack], clock(), undefined,
      { pendingTriggers: 기동합치기(ack판읽기(ack경로).pendingTriggers, 작업만들기()), invalidAckIds: [...무효읽기(), ...새무효ack] });
    for (const d of 결정들) {
      if (중단됨()) {
        if (새ack.length || 새무효ack.length) 반영저장();
        return 시간끝('결정 반영 중');
      }
      if (!d || typeof d.decisionId !== 'string' || !UUID꼴.test(d.decisionId)) continue;
      let r;
      try { r = await 결정반영(d, { env, 액션상태파일, 시안상태파일, 시안장부, 시안저장소, 운영상태폴더, 후속장부, repoRoot, 미디어캐시파일 }); } catch (e) { r = { ok: false, error: 한줄(e?.message || e, 200) }; }
      const 줄 = { id: String(d.id), kind: String(d.kind || ''), decision: d.decision, decisionId: d.decisionId.toLowerCase() };
      // 실제 적용(또는 이미 적용)만 ackIds다. 무효가 확인된 영구 건너뜀(NOT_PENDING · FINGERPRINT_MISMATCH 등)만 invalidAckIds로 돌려준다.
      // 항목 없음(NOT_FOUND, 한 회차 빠졌을 수 있다) · 상태 파일 없음(STATE_MISSING) · 읽기 오류 · 잠금 바쁨은 아무것도 돌려주지 않고
      // 다음 동기화로 미룬다 — 서버 결정이 그대로 남아 항목이 돌아오면 다시 전해진다
      if (r?.ok) { 새ack.push(줄.decisionId); if (!r.alreadyApplied) 반영.push({ ...줄, status: r.status }); }
      else if (r?.skipped && (r.reason === 'STATE_MISSING' || r.reason === 'NOT_FOUND')) 보류.push({ ...줄, reason: r.reason, error: r.reason === 'NOT_FOUND' ? '로컬 승인 상태에 항목이 보이지 않아 다음 동기화로 미뤘다' : '승인 상태 파일이 보이지 않아 다음 동기화로 미뤘다' });
      else if (r?.skipped && 영구건너뜀.includes(r.reason)) { 새무효ack.push(줄.decisionId); 건너뜀.push({ ...줄, reason: r.reason }); }
      else 보류.push({ ...줄, error: 한줄(r?.error || r?.reason || (r?.busy ? '잠금 바쁨' : '알 수 없음'), 200) });
    }
    // 서버가 판 밖에 남았다고 알려 준 고아 결정 — 로컬 상태 파일을 정상으로 읽었고 그 토큰이 없거나 끝났거나 지문이 달라졌을 때만
    // invalidAckIds로 돌려줘 서버 대기에서 정리한다(파일이 없거나 못 읽으면 보류)
    const 이미 = new Set([...새ack, ...새무효ack]);
    for (const d of Array.isArray(r1.orphanedDecisions) ? r1.orphanedDecisions : []) {
      if (!d || typeof d.decisionId !== 'string' || !UUID꼴.test(d.decisionId)) continue;
      const decisionId = d.decisionId.toLowerCase();
      if (이미.has(decisionId)) continue;
      if (고아무효인가(d, { env, 액션상태파일, 시안상태파일, 미디어캐시파일 })) { 새무효ack.push(decisionId); 이미.add(decisionId); 고아정리.push({ id: String(d.id || ''), kind: String(d.kind || ''), decisionId }); }
    }
    // 새로 반영한 결정이 띄울 실행기는 ack와 함께 기동 대기(pendingTriggers)에 원자 저장한다 — 마감 초과 · 기동 실패로 이번에 못 띄워도
    // 다음 트리거 동기화가 이어서 띄운다
    const 새작업 = 작업만들기();
    if (새ack.length || 새무효ack.length || 새작업.length) 반영저장();
    // ACK 확인 전용 sync(pullDecisions:false). 보낸 ack · 무효 ack는 서버가 받았을 때만 덜어 낸다
    const 확인보내기 = async () => {
      const 둘째ack = ack읽기(ack경로); const 둘째무효 = 무효읽기();
      try {
        const 둘 = await 보내기(둘째ack, { 끌기: false, 무효: 둘째무효 });
        if (둘.막힘) return { ok: false, reason: 'PARTIAL_READ', error: '승인 상태 파일을 읽지 못해 두 번째 동기화는 올리지 않았다' };
        const r = 둘.r;
        if (r?.ok === true) {
          const 보냄 = new Set(둘째ack); const 무효보냄 = new Set(둘째무효);
          ack쓰기(ack경로, ack읽기(ack경로).filter((x) => !보냄.has(x)), clock(), undefined, { invalidAckIds: 무효읽기().filter((x) => !무효보냄.has(x)) });
        }
        return r;
      } catch (e) { return { ok: false, error: 한줄(e?.message || e, 200) }; }
    };
    let r2 = null; let r3 = null;
    // 이번 회차에 반영한 결정의 ACK가 있으면 새 미디어 업로드를 기다리기 전에 먼저 보낸다 — 릴스 DM 등 결재 ACK가
    // 대용량 영상 업로드에 밀려 늦지 않게(GD6)
    const ack먼저 = 새ack.length > 0 || 새무효ack.length > 0;
    if (ack먼저) {
      if (중단됨()) return 시간끝('두 번째 동기화 전');
      r2 = await 확인보내기();
    }
    // 서버가 판의 meta.media 중 없거나 지운 미디어를 알려 주면(missingMediaIds) 캐시에서 빼고 아래 업로드 단계에서 다시 올린다(GA4 · CA6).
    // 결재 반영과 ACK 뒤에 한다 — 대용량 재조회가 결재를 밀지 않게(GE6)
    if (빠진미디어.length && !중단됨()) {
      const 캐시파일 = 캐시파일찾기({ env, cacheFile: 미디어캐시파일 });
      // 백그라운드 업로드와 같은 미디어 잠금을 쥔 채로만 지운다 — 바쁘면 다음 회차에 정리한다(GD4)
      // ack 상태 postedTokens(이미 쥔 ack 잠금 아래)에서도 그 media만 빼고 { at, sha256 }은 남긴다 — 미디어 잠금이 바빠도 B 해시를 지킨다(r7 GA2 · GA7)
      const 게시 = ack판읽기(ack경로).postedTokens; const 뺄 = new Set(빠진미디어); let 게시뺌 = 0;
      for (const 자리들 of Object.values(게시)) for (const x of Object.values(자리들)) if (x.media && 뺄.has(x.media.id)) { delete x.media; 게시뺌++; }
      if (게시뺌) ack쓰기(ack경로, ack읽기(ack경로), clock(), undefined, { postedTokens: 게시 });
      if ((캐시파일 && 미디어캐시빼기(캐시파일, 빠진미디어, { 잠금경로: 미디어잠금경로(ack경로), 게시토큰맵: 게시 })) || 게시뺌) { 빠진뺌 = true; await 미디어준비(false); }
    }
    // 그 뒤 마감까지 2초 이상 남았을 때만 새 첨부(와 서버가 지운 미디어)를 올린다(시간이 모자라면 백그라운드 미디어 자식, GC10)
    const 남은시간 = 마감 === null ? Infinity : 마감 - Date.now();
    let 새로올림 = 0; let 미디어돌림 = false;
    if (!중단됨() && 남은시간 >= 2000) {
      새로올림 = Number((await 미디어준비(true))?.올림) || 0;
      미디어돌림 = true;
      // 판에서 뺐던 시안(불일치)이 지금 미디어표로 풀렸는지 다시 대조한다
      if (보낸불일치 > 0) { try { 미디어불일치 = (짓기(ack읽기(ack경로), undefined, 무효읽기()).mediaStale || []).length; } catch { /* 그대로 */ } }
    }
    미디어다시 = 새로올림 > 0;
    뒤로올리기();
    // 새로 올린 미디어가 있거나, 업로드가 없어도 미디어표가 첫 판과 달라졌거나(캐시 히트 · 백그라운드 완료 · 빠진 미디어 정리)
    // 판에서 뺐던 불일치 시안이 풀렸으면 바뀐 판을 한 번 더 보낸다(D4)
    const 표바뀜 = 미디어요약() !== 보낸미디어요약;
    const 불일치풀림 = 미디어돌림 && 보낸불일치 > 0 && 미디어불일치 < 보낸불일치;
    const 미디어보냄필요 = 미디어다시 || 표바뀜 || 불일치풀림;
    if (미디어보냄필요) {
      if (중단됨()) return 시간끝(ack먼저 ? '미디어 동기화 전' : '두 번째 동기화 전');
      const r = await 확인보내기();
      if (ack먼저) r3 = r; else r2 = r;
    }
    let 기동 = [];
    const 작업들 = ack판읽기(ack경로).pendingTriggers;
    if (트리거 && 작업들.length && (!시험자리인가(env) || spawnImpl)) {
      if (중단됨()) return 시간끝('실행기 기동 전');
      const 띄움 = await 트랙기동(작업들, { repoRoot: 실행뿌리, env, ...(spawnImpl ? { spawnImpl } : {}), ...(_운영저장소들 ? { _운영저장소들 } : {}) });
      // 실제로 띄운 것만 기동 대기에서 지운다(실행기를 못 찾았거나 띄우다 실패한 것은 남겨 다음에 다시)
      const 띄운 = new Set(띄움.filter((x) => x.ok).map((x) => 기동열쇠(기동줄(x.원래) || { kind: x.kind })));
      if (띄운.size) ack쓰기(ack경로, ack읽기(ack경로), clock(), undefined, { pendingTriggers: ack판읽기(ack경로).pendingTriggers.filter((x) => !띄운.has(기동열쇠(x))) });
      기동 = 띄움.map(({ 원래: _원래, ...x }) => x);
    }
    // 첫 판에 실린 전문 카드(문의 답장)의 항목 id. 판이 넘쳐 빠진 카드를 부른 쪽이 반영된 것으로 보지 않게 한다(12-13 GPT GC5)
    const fullItems = (판1.snapshot?.items || []).filter((x) => 전문종류들.includes(x.kind)).map((x) => x.id);
    return { ok: true, sent: true, ...기본, bytes: 판1.bytes, counts: 판1.counts, fullItems, first: 응답요약(r1), second: r2?.error ? r2 : 응답요약(r2),
      ...(r3 ? { third: r3?.error ? r3 : 응답요약(r3) } : {}),
      applied: 반영, skippedDecisions: 건너뜀, deferred: 보류, acked: 새ack, invalidAcked: 새무효ack, orphansCleared: 고아정리, triggered: 기동,
      media: { ready: 미디어표.size, uploaded: 새로올림, failed: 미디어실패.map((x) => ({ token: x.token || '', reason: x.reason || '', error: x.error || '' })), missing: 빠진미디어,
        reuploaded: 빠진뺌 && 미디어다시, remaining: 미디어남음, ...(뒤로올림 ? { background: 뒤로올림 } : {}) } };
  } catch (e) {
    if (중단됨()) return 시간끝('응답 대기');
    return { ok: false, sent: Boolean(ws), ...기본, error: 한줄(e?.message || e, 300) };
  } finally {
    if (ws && logout) { try { await ws.post(경로들.logout, {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
    잠금.풀기();
  }
}

/** 새로 반영한 결정 → 띄울 트랙 작업들. 서버 패치는 카드의 meta.repoRoot(검증한 경로)를 --저장소로 넘기고,
 *  허용 밖 경로를 적은 카드는 띄우지 않는다. 릴스 DM은 지정한 repoRoot가 공용 작업본과 다르면 그 저장소를 넘긴다 */
function 트랙작업들(반영, { env, 액션상태파일, repoRoot, 지정됨, _운영저장소들 }) {
  const 작업들 = [];
  // 결정을 반영한 이 도구 저장소를 함께 적어 둔다 — 다른 작업본에서 기동 대기를 이어 띄워도 그 저장소의 실행기를 쓴다(PC R3 GA3)
  const 실행뿌리 = path.resolve(repoRoot || 뿌리);
  const 넣기 = (x) => 작업들.push({ ...x, 실행뿌리 });
  let 항목들 = null;
  const 항목 = (id) => {
    if (!항목들) { try { 항목들 = 액션().조회({ env, 상태파일: 액션상태파일, 읽기전용: true }).items || {}; } catch { 항목들 = {}; } }
    return String(id).startsWith('act:') ? 항목들[String(id).slice(4)] : null;
  };
  let 공용 = null;
  try { 공용 = require('./공용작업본.js').공용작업본(뿌리); } catch { 공용 = null; }
  for (const x of 반영) {
    if (!['reels-dm', 'auto-patch', 'sales-followup', 'inquiry-reply', 'sales-outreach'].includes(x.kind)) continue;
    if (x.kind === 'auto-patch') {
      const 적힌 = 항목(x.id)?.meta?.repoRoot;
      if (typeof 적힌 === 'string' && 적힌) {
        const 검증 = 허용저장소(적힌, repoRoot, _운영저장소들);
        if (검증) 넣기({ kind: x.kind, 저장소: 검증 });
        continue;   // 허용 밖 경로는 띄우지 않는다
      }
      넣기({ kind: x.kind });
      continue;
    }
    if (x.kind === 'reels-dm' && 지정됨 && 실경로(repoRoot) && 실경로(repoRoot) !== 실경로(공용)) { 넣기({ kind: x.kind, 저장소: repoRoot }); continue; }
    넣기({ kind: x.kind });
  }
  return 작업들;
}

/** 시간 초과로 멈춤 신호를 보낸 뒤 안쪽 실행이 잠금을 풀 때까지 기다리는 최대 시간 */
const 정리대기ms = 2500;
/**
 * 실행기 앞뒤에서 부르는 동기화 — 예외를 내지 않고 시간제한ms(기본 10초) 안에 돌아온다.
 *   시험 자리(connect 주입 · ALLOW_TEST 없음) · 별도(격리) state · SYNK_OPS_APPROVAL_SYNC=off면 건너뛴다(네트워크 0회).
 *   시간이 넘으면 AbortController로 연결을 끊고, 끊기를 무시하는 연결이라도 뒤늦게 깨어난 동기화가 결정 반영 · 파일 쓰기 · 실행기 기동을 하지 않는다
 */
async function 비차단동기화({ env = process.env, 시간제한ms = 10_000, ...옵션 } = {}) {
  try {
    if (String(env?.SYNK_OPS_APPROVAL_SYNC || '').trim().toLowerCase() === 'off') return { ok: true, skipped: true, reason: 'OFF' };
    if (시험자리인가(env) && typeof 옵션.connect !== 'function' && String(env?.SYNK_OPS_APPROVAL_SYNC_ALLOW_TEST || '') !== '1') return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
    const 격리 = Boolean(옵션.액션상태파일 || 옵션.시안상태파일 || env?.SYNK_TELEGRAM_ACTIONS_STATE || env?.SYNK_PREVIEW_APPROVAL_STATE);
    if (격리 && typeof 옵션.connect !== 'function' && String(env?.SYNK_OPS_APPROVAL_SYNC_ALLOW_ISOLATED || '') !== '1') return { ok: true, skipped: true, reason: 'ISOLATED_STATE' };
    const ac = new AbortController();
    let 타이머; let 늦었음 = false;
    const 늦음 = new Promise((res) => {
      타이머 = setTimeout(() => { 늦었음 = true; ac.abort(); res({ ok: false, timeout: true, error: `운영 승인함 동기화가 ${Math.round(시간제한ms / 1000)}초 안에 끝나지 않았다` }); }, 시간제한ms);
      타이머.unref?.();
    });
    // 늦었음 표식은 늦음 약속 안에서 세운다(다른 두 동기화와 같은 꼴)
    const 실행 = 동기화실행({ env, dryRun: false, ...옵션, signal: ac.signal, 시간제한ms }).catch((e) => ({ ok: false, error: 한줄(e?.message || e, 300) }));
    try {
      const 먼저 = await Promise.race([실행, 늦음]);
      if (!늦었음) return 먼저;
      // 멈춤 신호를 보낸 뒤 곧바로 돌아가지 않고 안쪽 실행이 finally에서 OS 잠금을 풀 때까지 잠깐(정리대기ms) 기다린다.
      // 그래야 다음 호출이 BUSY로 막히지 않고, Windows에서 잠금 파일이 열린 채 상태 폴더를 지우다 EPERM이 나지 않는다.
      // 그 안에 끝나면 안쪽 결과를, 아니면 시간 초과 결과를 돌려준다.
      let 정리타이머;
      const 정리끝 = new Promise((res) => { 정리타이머 = setTimeout(() => res(null), 정리대기ms); 정리타이머.unref?.(); });
      try {
        const 안쪽 = await Promise.race([실행, 정리끝]);
        return 안쪽 ?? 먼저;
      } finally { clearTimeout(정리타이머); }
    } finally { clearTimeout(타이머); }
  } catch (e) { return { ok: false, error: 한줄(e?.message || e, 300) }; }
}

/** 실행기가 남길 동기화 경고 한 줄(없으면 빈 글) — 건너뜀(skipped)은 경고가 아니다 */
function 동기화경고(이름, r) {
  if (!r || r.skipped) return '';
  if (r.ok === false) return `운영 승인함 동기화(${이름}) 실패: ${한줄(r.error || r.reason || (r.timeout ? '시간제한' : '까닭 모름'), 160)}`;
  // 등록 뒤 바뀐 시안 파일(HASH_MISMATCH)은 다시 시도해도 풀리지 않는다 — 다시 등록하라고 한 줄 남긴다(R4-P2-4)
  const 미디어실패 = Array.isArray(r.media?.failed) ? r.media.failed : (r.mediaOnly && Array.isArray(r.failed) ? r.failed : []);
  const 바뀜수 = 미디어실패.filter((x) => x?.reason === 'HASH_MISMATCH').length;
  const 바뀜경고 = 바뀜수 ? `시안 파일이 등록 뒤 바뀌어 올리지 않았어요(${바뀜수}건). 새 시안으로 다시 등록해 주세요.` : '';
  const 붙임 = (글) => [글, 바뀜경고].filter(Boolean).join(' / ');
  if (r.first && r.first.stored === false) return 붙임(`운영 승인함 동기화(${이름}): 서버가 판을 저장하지 않았다(${r.first.reason || '까닭 모름'})`);
  // 결정을 반영한 뒤의 두 번째(ACK 확정) 동기화가 실패하거나 저장되지 않으면 ack가 다음 동기화로 밀린다 — 조용히 넘기지 않는다
  if (r.second && (r.second.ok === false || r.second.error)) return 붙임(`운영 승인함 동기화(${이름}) 두 번째 확인 실패: ${한줄(r.second.error || r.second.reason || '까닭 모름', 160)}`);
  if (r.second && r.second.stored === false) return 붙임(`운영 승인함 동기화(${이름}): 두 번째 확인 판을 서버가 저장하지 않았다(${r.second.reason || '까닭 모름'})`);
  // ACK를 먼저 보낸 뒤 미디어를 붙인 세 번째 판이 실패해도 알린다(GD6)
  if (r.third && (r.third.ok === false || r.third.error)) return 붙임(`운영 승인함 동기화(${이름}) 미디어 판 실패: ${한줄(r.third.error || r.third.reason || '까닭 모름', 160)}`);
  if (r.third && r.third.stored === false) return 붙임(`운영 승인함 동기화(${이름}): 미디어 판을 서버가 저장하지 않았다(${r.third.reason || '까닭 모름'})`);
  return 바뀜경고;
}

module.exports = {
  마스킹글, 안전링크, 상대경로, 액션항목, 시안항목, 넘김점검, 점검저장소들, 스냅샷짓기, 기본ack경로, ack읽기, ack판읽기, ack쓰기, 결정반영, 트랙명령, 트랙기동,
  트랙작업들, 허용저장소, 계획본문, 계획본문복원, 시안본문, 결정상태파일, 기동합치기, 기동판정, 고아무효인가, 워크스페이스시안인가, 동기화실행, 비차단동기화, 동기화경고, 시험자리인가, 한도, 영구건너뜀, 종류바꿈,
  미디어, 미디어검사이유, 시안첨부들, 미디어파일검사, 시안미디어올리기, 시안미디어준비, 미디어캐시경로, 미디어캐시읽기, 미디어캐시쓰기, 미디어캐시빼기, 토큰게시표시, 후속결정반영, 후속장부경로, 운영상태경로,
  시안첨부해시들, 시안카드지문, 시안미디어칸, 워크스페이스채널시안, 후속구조, 후속장부상대글,
  로컬앱데이터, 임시폴더안, 미디어읽기판, 첨부해시하나, 읽을수없는첨부, 미디어뒤로기동, 미디어만올리기, 일시미디어실패,
  토큰기록쓰기, 사라진첨부기록, 후속슬롯완전, 등록해시들, 미디어잠금경로, 상세모습, 상세보임, 전문종류들,
};

/**
 * 미디어만 올리는 백그라운드 자식의 입구(GPT GC2) — 미디어뒤로기동이 띄운다.
 *   node tools/lib/워크스페이스승인동기.js --실행 --미디어만 [--ack파일 <p>] [--시안상태 <p>] [--미디어캐시 <p>]
 */
async function 미디어만입구(argv = process.argv.slice(2)) {
  const o = { 실행: false, 미디어만: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행') o.실행 = true;
    else if (a === '--미디어만') o.미디어만 = true;
    else if (['--ack파일', '--시안상태', '--미디어캐시'].includes(a)) {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} 뒤에 경로를 주세요.`);
      o[a.slice(2)] = path.resolve(v);
    } else throw new Error(`모르는 옵션: ${a}`);
  }
  if (!o.미디어만) throw new Error('이 입구는 --미디어만 백그라운드 업로드 전용이에요(동기화는 tools/워크스페이스승인동기.js).');
  return 동기화실행({ dryRun: !o.실행, 미디어만: true, 시간제한ms: 미디어만시간ms, ...(o.ack파일 ? { ack파일: o.ack파일 } : {}),
    ...(o.시안상태 ? { 시안상태파일: o.시안상태 } : {}), ...(o.미디어캐시 ? { 미디어캐시파일: o.미디어캐시 } : {}) });
}
module.exports.미디어만입구 = 미디어만입구;

if (require.main === module) {
  미디어만입구().then((r) => { console.log(JSON.stringify(r)); process.exitCode = r.ok || r.skipped ? 0 : 1; },
    (e) => { console.error(마스킹글(e?.message || e)); process.exitCode = 2; });
}
