'use strict';
/**
 * 공용 텔레그램 승인 액션 버스(2026-12-06, 설계 정본 docs/설계_자동화_3대파이프라인_20261206.md 2절 — CA4 · CA5 · CA6 · CA8 반영).
 *
 * 릴스 DM 연결 · 서버 대기 패치 · 영업 팔로업처럼 「유호님이 버튼 하나로 승인하면 PC가 나중에 실행하는」 일을 한 상태 파일로 묶는다.
 * 새 폴러 · 데몬은 띄우지 않는다 — getUpdates는 tools/시안승인.js 하나가 30분 운영 사본 갱신에서 부르고, act: 버튼만 콜백수신()으로 넘긴다.
 * 콜백수신은 상태 저장 · 버튼 응답 · 버튼 제거 · 짧은 접수 답장만 한다. 무거운 실행은 각 트랙의 실행기가 실행클레임 뒤에 돌린다.
 *
 *   await 보내기({ kind, refId, fingerprint, text, okLabel, noLabel, filePath, relPath, meta, silent, 대상, fetchImpl, env, 상태파일 })
 *     → { ok, token, status, message_id } · 같은 (kind, refId, fingerprint)가 이미 있으면 { ok: true, duplicate: true, token, status, item }
 *   await 콜백수신(update, cfg, { t, fetchImpl, env, 상태파일, 마감 })   → { 키, token, kind, refId, 결정 } · { 보류 } · { 무시 }
 *   조회(opts) · 승인목록(kind, opts) · 거절목록(kind, opts) · 목록(opts) · 상태조회(token, opts)   — 조회 때 멈춘 실행을 안전 복구한다
 *     opts.읽기전용 = true면 잠금 · 쓰기 없이 파일만 읽고 만료는 메모리에서만 적용한다(--미리보기 · --목록 같은 보기 전용 호출)
 *   실행클레임(token, { kind, refId, fingerprint }) · 거절클레임(...) → { ok, execId, item }
 *   실행재시도(token, { execId, maxRetries, error, retryDelayMs }) · await 실행완료(token, { execId, status, summary, error, replyText, fetchImpl })
 *   실행이어받기(token, { kind, refId, fingerprint }) — 바깥 실행 잠금을 쥔 회차가 끊긴 executing · needs_reconciliation 항목을 이어받는다(12-14 첫 연락)
 *   실패다시열기(token, { kind, refId, fingerprint, 최대 }) — 외부 쓰기 전에 전제가 덜 갖춰져 failed로 닫힌 승인을 같은 승인으로 다시 연다(12-14 릴스 DM, 최대 3번)
 *
 * 상태 전이: sending → pending | superseded | (4xx 삭제 · 24시간 뒤 정리) · pending → approved | rejected | superseded
 *   sending은 5분 유예 동안 클릭을 보류하고, 그 뒤 24시간까지는 대기로 보아 실제 버튼 클릭으로 확정한다(GB4 · GC4)
 * 상태 파일 형식: { version: 1, schema: 'synk-telegram-actions/v1', items, processedKeys, seq } — 다른 형식이면 INVALID_ACTION_STATE_SCHEMA로 거절(GC1)
 *   schema 없는 파일은 구버전({ schemaVersion: 1, … })과 액션 항목만 든 items만 받는다 — { version: 1, items } 꼴(폴더배정.json)은 거절(GB1)
 *   approved → executing → done | failed | needs_reconciliation (실행재시도: executing → approved, 상한이면 failed)
 *   rejected → executing_reject → done_rejected · executing 45분 초과 → needs_reconciliation · executing_reject 15분 초과 → rejected
 * 상태: %LOCALAPPDATA%\synk\telegram-actions\state.json(+ state.lock.sqlite, OS 잠금). SYNK_TELEGRAM_ACTIONS_STATE로 별도 경로(격리)를 준다.
 *   별도 state는 저장소 밖 · 운영 상태 폴더 밖에 둔다(링크 · 정션 별칭도 거절, 코드 2). 잠금은 state 이름에 묶인다(x.json → x.lock.sqlite).
 *   시험(NODE_TEST_CONTEXT) · 격리 모드는 fetchImpl을 주입하거나 운영과 다른 시험 봇 토큰을 줄 때만 텔레그램을 부른다.
 *   토큰 판정(정규화 · 로드 때 운영 토큰 · 환경변수 전용 호스트)은 이 모듈이 내보내고 시안승인도 같은 규칙을 쓴다(GA1 · CA1 · GB3 · CB1).
 *   SYNK_TELEGRAM_ACTIONS_ENABLED=off면 보내기 · 수신을 하지 않는다.
 * 시험: node --test tests/텔레그램액션.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const tg = require('./텔레그램시안.js');
const { 기본대상, 시험봇토큰, 시험토큰환경 } = require('./텔레그램보내기.js');
const { 공용작업본 } = require('./공용작업본.js');
const { OS잠금 } = require('./OS잠금.js');

// 경로 · 비밀값 가리기 · 원자 쓰기는 시안승인과 같은 구현을 쓴다. 시안승인이 이 모듈을 불러오므로 부를 때 늦게 불러온다(순환 require)
let 승인모듈 = null;
const 승인 = () => (승인모듈 ||= require('../시안승인.js'));

const 뿌리 = path.resolve(__dirname, '..', '..');
// inquiry-reply(12-12): 홈페이지 문의 답장 초안(tools/문의답장). 승인하면 그 실행기가 문의 접수의 직접 메일 경로로 보낸다
// sales-outreach(12-14): 영업 원장 첫 연락 · 팔로업 메일(tools/영업자동화/lib/첫연락.mjs). 승인하면 회사 서버의 메일 중계로 보낸다
const 종류들 = Object.freeze(['reels-dm', 'server-patch', 'sales-followup', 'inquiry-reply', 'sales-outreach']);
const 완료상태들 = Object.freeze(['done', 'done_rejected', 'failed', 'needs_reconciliation']);
// 이 상태 중 하나라도 같은 (kind, refId, fingerprint)로 있으면 다시 보내지 않는다(CA4) — superseded만 새로 보낼 수 있다
const 중복상태들 = Object.freeze(['sending', 'pending', 'approved', 'rejected', 'executing', 'executing_reject', ...완료상태들]);
const 보내기잠금ms = 10_000;
const 조회잠금ms = 2_000;
const 받기잠금ms = 200;
const 발송유예ms = 5 * 60_000;
// 발송 응답만 유실된 sending 항목은 24시간 동안 지우지 않고 대기로 본다(GC4 · CB1 · CC1) — 그 사이 실제 버튼 클릭을 받아 확정(GB4)하게.
// 5분 유예가 지나면 같은 fingerprint를 다시 보낼 수 있지만, 옛 예약은 24시간이 지나야 정리한다
const 발송복구창ms = 24 * 3600_000;
const 버튼지우기한도ms = 5_000;
const 상태스키마 = 'synk-telegram-actions/v1';
// 액션 상태 파일에 있을 수 있는 키 — 이 밖의 키(시안 state의 last_update_id · pending, 영업 원장의 entries · contacts 등)가 있으면 남의 파일이다(GC1)
const 상태키들 = Object.freeze(['version', 'schema', 'schemaVersion', 'items', 'processedKeys', 'seq']);
const 실행한도ms = 45 * 60_000;
const 거절정리한도ms = 15 * 60_000;
const 키최대 = 1000;
const 글최대 = 3900;
const 콜백식 = /^act:([0-9a-f]{10}):(ok|no)$/;

class 격리오류 extends Error {
  constructor(message) { super(message); this.코드 = 2; }
}

// ── 경로 · 격리 ──────────────────────────────────────────────────────────────

function 기본상태경로(env = process.env) {
  const 로컬 = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(로컬, 'synk', 'telegram-actions', 'state.json');
}
// ── 봇 토큰 판정(시안승인과 같은 규칙을 이 모듈이 내보낸다 — GA1 · CA1 · GB3 · CB1) ─────────────────────────
// 설정 파일 · 환경변수의 토큰은 UTF-8 BOM · CRLF · 양끝 공백 · 따옴표('…' · "…")를 같은 방식으로 벗겨 대조한다 —
// 같은 운영 토큰이 BOM이나 따옴표 하나 때문에 「다른 시험 토큰」으로 통과하지 않게
function 토큰풀기(값) {
  let s = String(값 ?? '').replace(/^﻿/, '').replace(/\r/g, '').trim();
  for (let 차례 = 0; 차례 < 2; 차례++) {
    const q = /^(['"])([\s\S]*)\1$/.exec(s);
    if (!q) break;
    s = q[2].trim();
  }
  return s;
}
/** 기본 설정 파일 목록(SYNK_TELEGRAM_ENV를 보지 않는다) — %LOCALAPPDATA%\synk\telegram.env · %LOCALAPPDATA%\hermes\.env */
function 기본설정파일들(env = process.env) {
  const 로컬 = env?.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return [path.join(로컬, 'synk', 'telegram.env'), path.join(로컬, 'hermes', '.env')];
}
/**
 * 설정 파일들에서 TELEGRAM_BOT_TOKEN을 읽는다 → { token, 상태: '있음' | '빈' | '없음' | '실패', 파일 }.
 *   없음 = 파일이 하나도 없다 · 빈 = 파일은 있으나 토큰 값이 비었다 · 실패 = 없음 말고 읽기 오류(권한 · 잠김 · 폴더)
 */
function 설정파일토큰(파일들) {
  let 실패 = false; let 빈 = false;
  for (const 파일 of 파일들 || []) {
    if (!파일) continue;
    let 글;
    try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e?.code !== 'ENOENT') 실패 = true; continue; }
    let token = '';
    for (const 줄 of String(글).replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
      const line = 줄.replace(/^﻿/, '').trim();
      if (!line || line.startsWith('#')) continue;
      const m = /^(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (m && m[1] === 'TELEGRAM_BOT_TOKEN') token = 토큰풀기(m[2]);
    }
    if (token) return { token, 상태: '있음', 파일 };
    빈 = true;
  }
  return { token: '', 상태: 실패 ? '실패' : 빈 ? '빈' : '없음', 파일: null };
}
/** 이 환경의 기본 설정 파일(운영 봇) 토큰 — SYNK_TELEGRAM_BOT_TOKEN · SYNK_TELEGRAM_ENV는 운영 판정에 쓰지 않는다 */
const 기본설정토큰 = (env = process.env) => 설정파일토큰(기본설정파일들(env));
/** 이 호출이 실제로 쓸 수 있는 봇 토큰들(정규화, 빈 값 뺌) — 우리 판독과 발송 모듈(텔레그램보내기 설정읽기)의 판독을 함께 본다 */
function 지금토큰들(env = process.env) {
  // 시험 자리에서 SYNK_TELEGRAM_TEST_BOT_TOKEN을 줬으면 발송 모듈처럼 그 시험 봇이 지금 토큰이다
  const e = 시험토큰환경(env || {});
  const 값들 = [];
  if (e.SYNK_TELEGRAM_BOT_TOKEN) 값들.push(토큰풀기(e.SYNK_TELEGRAM_BOT_TOKEN));
  else {
    const 설정 = String(e.SYNK_TELEGRAM_ENV || '').trim();
    값들.push(설정파일토큰(설정 ? [설정] : 기본설정파일들(e)).token);
  }
  try { 값들.push(토큰풀기(tg.설정읽기(e).token)); } catch { /* 발송 모듈 판독 실패는 우리 판독만 본다 */ }
  return [...new Set(값들.filter(Boolean))];
}

// 모듈을 불러온 때의 LOCALAPPDATA와 운영 봇 토큰을 붙잡아 둔다 — 그 뒤 환경을 바꿔도 운영 상태 · 운영 봇을 시험으로 오인하지 않게(시안승인 GA11과 같다)
const 시작로컬앱 = process.env.LOCALAPPDATA || '';
const 시작기본설정 = (() => { try { return 기본설정토큰(process.env); } catch { return { token: '', 상태: '실패', 파일: null }; } })();
const 시작운영토큰 = 시작기본설정.token;
// 로드 때 프로세스 환경의 SYNK_TELEGRAM_ENV는 시험 자리 여부와 상관없이 언제나 운영 설정 파일로 붙잡는다(GB2 · v6 GB2) —
// 운영 봇을 SYNK_TELEGRAM_ENV로만 설정한 호스트에서 node --test가 그 환경을 물려받아도 운영 설정 · 토큰이 보호 목록에 들어가게.
// 시험 봇은 시험 전용 SYNK_TELEGRAM_TEST_BOT_TOKEN, 또는 호출 env 객체로만 넘긴(프로세스 환경이 물려주지 않은) SYNK_TELEGRAM_ENV로 준다
const 시작시험자리 = Boolean(process.env.NODE_TEST_CONTEXT);
const 시작설정경로 = String(process.env.SYNK_TELEGRAM_ENV || '').trim() ? path.resolve(String(process.env.SYNK_TELEGRAM_ENV).trim()) : '';
// 로드 때 프로세스 환경의 SYNK_TELEGRAM_BOT_TOKEN은 시험 자리 여부와 상관없이 언제나 운영 토큰 후보로 붙잡는다(v5 GB1 · CB1).
//   SYNK_TELEGRAM_BOT_TOKEN 하나를 운영 · 시험 겸용으로 두면 부모가 물려준 운영 토큰과 시험자가 넘긴 시험 토큰을 원리상 가를 수 없다 —
//   그래서 물려받은 값은 기본 telegram.env에 옛 토큰이 있든, SYNK_TELEGRAM_ENV로 시험 파일을 따로 줬든 격리 · 시험 실호출에서 코드 2로 막는다.
//   시험 봇 실호출은 시험 전용 SYNK_TELEGRAM_TEST_BOT_TOKEN, 또는 SYNK_TELEGRAM_BOT_TOKEN을 비운 SYNK_TELEGRAM_ENV(호출 env 객체 포함)로만 한다
const 시작환경토큰 = 토큰풀기(process.env.SYNK_TELEGRAM_BOT_TOKEN);
// 로드 때 프로세스 환경에 있던 SYNK_TELEGRAM_BOT_TOKEN(시험 자리 여부와 상관없이) — 환경변수 전용 호스트에서 물려받은 토큰을 가린다(GA1 · CA1)
const 시작상속토큰 = 토큰풀기(process.env.SYNK_TELEGRAM_BOT_TOKEN);
const 시작운영토큰들 = Object.freeze([...new Set([시작운영토큰, 시작환경토큰, (() => {
  if (!시작설정경로) return '';
  try { return 설정파일토큰([시작설정경로]).token; } catch { return ''; }
})()].filter(Boolean))]);
/** 로드 때 붙잡은 토큰 판정 값(시안승인이 같은 값을 쓴다) */
const 시작토큰 = Object.freeze({ 운영: 시작운영토큰, 환경: 시작환경토큰, 상속: 시작상속토큰, 기본설정상태: 시작기본설정.상태, 시험자리: 시작시험자리, 운영들: 시작운영토큰들 });
/** 프로세스 환경(로드 때 · 지금)이 물려준 SYNK_TELEGRAM_BOT_TOKEN들 — 호출 env 객체로만 넘긴 값과 가린다 */
const 프로세스환경토큰들 = () => [...new Set([시작상속토큰, 토큰풀기(process.env.SYNK_TELEGRAM_BOT_TOKEN)].filter(Boolean))];
const 시험자리인가 = (env) => Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT);

/**
 * 운영 기본 상태(비격리) 시험 호출의 토큰 판정(GA1 · CA1 · Fable #1 · #2) — 시안승인과 같은 규칙. → null(허용) 또는 거절.
 *   ① 지금 토큰이 운영 토큰(이 환경의 기본 설정 파일 · 로드 때 붙잡은 토큰)이면 거절
 *   ② 기본 설정 파일에서 운영 토큰을 못 읽는(없음 · 빈 값 · 읽기 실패) 환경변수 전용 호스트에서, 프로세스 환경이 물려준
 *      SYNK_TELEGRAM_BOT_TOKEN으로 부르면 거절 — 그 토큰이 운영 봇이어도 대조할 길이 없다(fail-closed)
 */
function 기본상태토큰검사(env) {
  const e = 시험토큰환경(env || {});
  const 운영 = 기본설정토큰(e).token;
  const 운영들 = new Set([운영, ...시작운영토큰들].filter(Boolean));
  const 지금들 = 지금토큰들(e);
  if (지금들.some((x) => 운영들.has(x))) {
    return { ok: false, 코드: 2, error: '격리 규칙: 시험 자리에서는 운영 기본 상태라도 운영 봇 토큰으로 텔레그램을 부르지 않는다 — fetchImpl을 주입하거나 운영과 다른 시험 봇을 준다' };
  }
  if (!운영 && !시작운영토큰들.length) {
    const 환경 = 토큰풀기(e.SYNK_TELEGRAM_BOT_TOKEN);
    if (환경 && 프로세스환경토큰들().includes(환경)) {
      return { ok: false, 코드: 2, error: '격리 규칙: 운영 봇 토큰을 설정 파일에서 읽지 못하는 호스트에서 물려받은 SYNK_TELEGRAM_BOT_TOKEN으로 운영 기본 상태를 시험하지 않는다 — fetchImpl을 주입하거나 시험용 상태 · 시험 봇 설정을 따로 준다' };
    }
  }
  return null;
}
/** 모듈 로드 때 기준의 운영 기본 상태 경로들 — 로드 때 LOCALAPPDATA · 사용자 기본 폴더 */
function 로드때운영상태경로들() {
  return [기본상태경로({ LOCALAPPDATA: 시작로컬앱 }), 기본상태경로({ LOCALAPPDATA: path.join(os.homedir(), 'AppData', 'Local') })];
}
/** 운영 기본 상태로 볼 경로들 — 지금 환경 · 모듈 로드 때 환경 · 사용자 기본 폴더 기준 */
const 운영기본상태경로들 = (env = process.env) => [기본상태경로(env), ...로드때운영상태경로들()];
const 상태경로 = (env = process.env, 상태파일) => {
  if (상태파일) return path.resolve(상태파일);
  return env.SYNK_TELEGRAM_ACTIONS_STATE ? path.resolve(env.SYNK_TELEGRAM_ACTIONS_STATE) : 기본상태경로(env);
};
const 잠금경로 = (상태파일) => {
  const b = path.basename(상태파일);
  const 줄기 = b.toLowerCase() === 'state.json' ? '' : b.replace(/\.json$/i, '');
  return path.join(path.dirname(상태파일), 줄기 ? `${줄기}.lock.sqlite` : 'state.lock.sqlite');
};
const 경로풀기 = (p) => { const q = path.resolve(p); return process.platform === 'win32' ? q.toLowerCase() : q; };
const 같은경로 = (가, 나) => 경로풀기(가) === 경로풀기(나);
const 꺼짐인가 = (env = process.env) => String(env.SYNK_TELEGRAM_ACTIONS_ENABLED || '').trim().toLowerCase() === 'off';

/**
 * 상태 파일이 쓸 수 있는 곳인가 → { ok, 격리, 상태경로 } 또는 { ok: false, 코드: 2, error }.
 *   ① state · 잠금 파일(어휘 · 실경로 · 부모)이 작업본 · 공용 작업본 안이면 거절 — 공개 저장소에 승인 상태가 생기지 않게
 *   ② 운영 기본 state를 이름이 다른 링크 · 정션 별칭으로 가리키면 거절 — 운영과 다른 잠금으로 같은 state를 쓰게 되므로
 *   ③ 별도 state가 운영 상태 폴더 안(링크로 같은 폴더 포함)이면 거절 — 운영 잠금 · 파일과 섞이지 않게
 */
function 격리판정({ env = process.env, 상태파일, 기본상태, 저장소들 = [뿌리, 공용작업본(뿌리)], 쓰기 = false } = {}) {
  const 도구 = 승인();
  const 상태 = 상태경로(env, 상태파일);
  const 쓸파일 = [상태, 잠금경로(상태)];
  const 품은저장소 = 저장소들.find((r) => r && 쓸파일.some((p) => 도구.저장소안인가(p, r)));
  if (품은저장소) {
    return { ok: false, 코드: 2, error: `격리 규칙: 텔레그램 액션 state(또는 그 잠금 파일)가 저장소 안(${품은저장소})이다 — 저장소 밖 경로를 준다` };
  }
  // ④ 시안 승인 state와 겹치면 거절(GB1) — 시안 state(운영 기본 · 지금 환경의 SYNK_PREVIEW_APPROVAL_STATE)와 같은 파일이거나
  //    시안 운영 상태 폴더(preview-approval) 안쪽이면 두 도구가 같은 파일 · 잠금을 서로 덮어쓴다
  const 시안상태들 = [...new Set([도구.상태경로(env), 도구.기본상태경로(env), ...도구.운영기본상태경로들(env)])];
  if (시안상태들.some((p) => 도구.같은실경로(상태, p) || 도구.같은실경로(잠금경로(상태), 도구.잠금경로(p)))) {
    return { ok: false, 코드: 2, error: '격리 규칙: 텔레그램 액션 state가 시안 승인 state(또는 그 잠금)와 같은 파일이다 — 다른 경로를 준다' };
  }
  const 시안폴더안 = [도구.기본상태경로(env), ...도구.운영기본상태경로들(env)].find((p) => 도구.저장소안인가(상태, path.dirname(p)));
  if (시안폴더안) {
    return { ok: false, 코드: 2, error: `격리 규칙: 텔레그램 액션 state가 시안 승인 상태 폴더(${path.dirname(시안폴더안)}) 안에 있다 — 다른 폴더를 준다` };
  }
  // ⑤ 시험 자리(NODE_TEST_CONTEXT)에서 쓰는 호출이 실제 운영 기본 state(모듈 로드 때 LOCALAPPDATA · 사용자 기본 폴더)를 쓰려 하면 거절(GB3) —
  //    SYNK_TELEGRAM_ACTIONS_STATE · 상태파일을 주거나 시험용 LOCALAPPDATA로 운영 판을 흉내 낸다
  if (쓰기 && 시험자리인가(env) && 로드때운영상태경로들().some((p) => 도구.같은실경로(상태, p))) {
    return { ok: false, 코드: 2, error: '격리 규칙: 시험 자리에서는 실제 운영 텔레그램 액션 state를 쓰지 않는다 — SYNK_TELEGRAM_ACTIONS_STATE 또는 상태파일로 별도 경로를 준다' };
  }
  const 운영들 = [...(기본상태 ? [path.resolve(기본상태)] : []), ...운영기본상태경로들(env)];
  const 별도 = !운영들.some((p) => 도구.같은실경로(상태, p));
  if (!별도 && !운영들.some((p) => 같은경로(상태, p))) {
    return { ok: false, 코드: 2, error: '격리 규칙: SYNK_TELEGRAM_ACTIONS_STATE가 운영 기본 state를 가리키는 별칭 링크다 — 운영 기본 경로를 그대로 쓰거나 운영 상태 폴더 밖의 별도 경로를 준다' };
  }
  if (별도) {
    // 직접 부모뿐 아니라 운영 상태 폴더 아래 임의 하위 폴더(fixture/state.json 등)도 거절한다(GB7)
    const 운영폴더안 = 운영들.find((운) => 도구.저장소안인가(상태, path.dirname(운)));
    if (운영폴더안) return { ok: false, 코드: 2, error: `격리 규칙: 별도 텔레그램 액션 state가 운영 상태 폴더(${path.dirname(운영폴더안)}) 안에 있다 — 다른 폴더를 준다` };
  }
  return { ok: true, 격리: 별도, 상태경로: 상태 };
}

/** 시험(NODE_TEST_CONTEXT) · 격리 모드는 fetchImpl을 주입했거나 지금 봇 토큰이 운영 봇 토큰과 다를 때만 텔레그램을 부른다 → null(허용) 또는 거절 */
function 격리망검사(판, env = process.env, fetchImpl) {
  const 시험 = 시험자리인가(env);
  if ((!판.격리 && !시험) || fetchImpl) return null;
  // 시험 전용 봇(SYNK_TELEGRAM_TEST_BOT_TOKEN)을 줬으면 그 토큰으로 판정한다 — 발송도 같은 토큰을 쓴다(v5 GB1)
  const 시험토큰 = 시험봇토큰(env || {}, { 격리: 판.격리 });
  env = 시험토큰환경(env || {}, { 격리: 판.격리 });
  const { SYNK_TELEGRAM_BOT_TOKEN: _토큰, SYNK_TELEGRAM_ENV: _설정, ...기본env } = env || {};
  // 토큰은 BOM · CRLF · 공백 · 따옴표를 벗겨 대조한다(GA1 · CA1)
  const 운영토큰 = 기본설정토큰(기본env).token;
  const 지금들 = 지금토큰들(env || {});
  const 설정 = String(env?.SYNK_TELEGRAM_ENV || '').trim();
  // 운영 토큰을 설정 파일에서 못 찾으면 대조할 길이 없다 — 시험 봇 설정 파일(SYNK_TELEGRAM_ENV)을 명시하지 않았으면 거절(fail-closed).
  // 시험 자리에서 프로세스 환경이 물려준 SYNK_TELEGRAM_BOT_TOKEN도 격리 state 여부와 상관없이 여기서 막힌다(v4 CB1) —
  // 이 거절은 아래 「운영과 다른 토큰이면 허용」보다 먼저 와야 한다
  if (!운영토큰 && !시작운영토큰들.length && !설정 && !시험토큰) {
    return { ok: false, 코드: 2, error: '격리 규칙: 운영 봇 토큰을 설정 파일에서 찾지 못해 대조할 수 없다 — 시험 · 별도 상태에서는 SYNK_TELEGRAM_ENV로 시험 봇 설정 파일을 따로 준다' };
  }
  // SYNK_TELEGRAM_ENV가 운영 설정 파일(기본 telegram.env · hermes/.env, 운영 프로세스가 로드 때 받은 SYNK_TELEGRAM_ENV) 자체면
  // 별도 시험 봇 토큰(SYNK_TELEGRAM_BOT_TOKEN) 없이 운영 설정을 물려받은 것이다 — 거절(GB2)
  if (설정 && !String(env?.SYNK_TELEGRAM_BOT_TOKEN || '').trim()) {
    const 로컬들 = [기본env.LOCALAPPDATA, 시작로컬앱, path.join(os.homedir(), 'AppData', 'Local')].filter(Boolean);
    const 운영설정들 = [...(시작설정경로 ? [시작설정경로] : []), ...로컬들.flatMap((l) => [path.join(l, 'synk', 'telegram.env'), path.join(l, 'hermes', '.env')])];
    if (운영설정들.some((p) => 승인().같은실경로(설정, p))) {
      return { ok: false, 코드: 2, error: '격리 규칙: SYNK_TELEGRAM_ENV가 운영 텔레그램 설정 파일이다 — 시험 · 별도 상태에서는 운영과 다른 시험 봇 설정을 주거나 fetchImpl을 주입한다' };
    }
  }
  if (지금들.length && !지금들.some((x) => x === 운영토큰 || 시작운영토큰들.includes(x))) {
    // 토큰은 운영과 다르다 — 운영 기본 상태 시험 호출이면 환경변수 전용 호스트에서 물려받은 토큰인지도 본다(시안승인과 같은 규칙)
    return 판.격리 ? null : 기본상태토큰검사(env);
  }
  return { ok: false, 코드: 2, error: '격리 규칙: 시험 · 별도 텔레그램 액션 state에서는 운영 봇 토큰을 쓰지 않는다 — SYNK_TELEGRAM_TEST_BOT_TOKEN 또는 SYNK_TELEGRAM_BOT_TOKEN을 비운 SYNK_TELEGRAM_ENV로 운영과 다른 시험 봇을 주거나 fetchImpl을 주입한다' };
}

/**
 * 격리망검사를 통과한 판에서 실제로 보낼 환경(v6 GB1) — 무음 경보처럼 텔레그램보내기.js CLI 자식으로 보내는 호출자가 그 자식에게 넘긴다.
 *   격리면 시험 전용 봇 토큰을 SYNK_TELEGRAM_BOT_TOKEN 자리에 싣고 SYNK_TELEGRAM_ISOLATED=1 표지를 붙인다 — 자식 CLI는 표지를 보고
 *   시험 전용 봇으로만 보내며(텔레그램보내기 CLI격리판정), 운영 토큰으로 빠져나가지 않는다. 격리가 아니면 시험 자리 규칙만 적용한 환경이다
 */
function 발송환경(판, env = process.env) {
  const 격리 = Boolean(판?.격리);
  const e = 시험토큰환경(env || {}, { 격리 });
  return 격리 ? { ...e, SYNK_TELEGRAM_ISOLATED: '1' } : e;
}

/**
 * 무음 경보(텔레그램보내기.js CLI 자식 발송)를 열어도 되는가(v6 GB1) → { 허용, 까닭, env }.
 *   시험 자리는 늘 막는다. 운영 기본 state(격리 아님)는 연다. 격리면 격리망검사(fetchImpl 없음)를 통과할 때만 열고,
 *   그때 돌려주는 env는 발송환경(시험 전용 봇 토큰 치환 + SYNK_TELEGRAM_ISOLATED=1)이다 — 호출자는 이 env로 자식을 띄워야
 *   부모 판정(시험 봇)과 자식 실제 발송 토큰이 같다. 서버 대기 패치(대기패치처리.cjs)의 같은 이름 함수가 이것으로 옮겨 온다
 */
function 무음경보판정({ env = process.env, 상태파일, 시험자리 = 시험자리인가(env) } = {}) {
  if (시험자리) return { 허용: false, 까닭: '시험 자리' };
  let 판;
  try { 판 = 격리판정({ env, 상태파일 }); } catch (e) { return { 허용: false, 까닭: `격리 판정 실패(${String(e?.message || e).slice(0, 120)})` }; }
  if (!판?.ok) return { 허용: false, 까닭: 판?.error || '격리 규칙 위반' };
  if (!판.격리) return { 허용: true, 까닭: null, env: 발송환경(판, env) };
  // 자식 CLI는 격리 표지가 있으면 시험 전용 봇으로만 보낸다(물려받은 토큰 · 설정 파일을 믿지 않는다) — 부모도 같은 조건으로만 연다
  if (!시험봇토큰(env || {}, { 격리: true })) return { 허용: false, 까닭: '격리 state의 무음 경보는 SYNK_TELEGRAM_TEST_BOT_TOKEN(시험 전용 봇)으로만 보낸다' };
  let 망;
  try { 망 = 격리망검사({ ...판, 격리: true }, env, undefined); } catch (e) { 망 = { error: String(e?.message || e).slice(0, 120) }; }
  return 망 ? { 허용: false, 까닭: 망.error || '운영 봇 토큰' } : { 허용: true, 까닭: null, env: 발송환경(판, env) };
}

function 판얻기({ env, 상태파일, 쓰기 = false }) {
  const 판 = 격리판정({ env, 상태파일, 쓰기 });
  if (!판.ok) throw new 격리오류(판.error);
  return 판;
}

// ── 상태 파일 ────────────────────────────────────────────────────────────────

class 스키마오류 extends Error {
  constructor(message) { super(message); this.code = 'INVALID_ACTION_STATE_SCHEMA'; }
}
const 일반객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
// 액션 항목이 가질 수 있는 상태 — 이 밖의 값이거나 token이 없는 항목(folderId만 있는 폴더배정 등)은 액션 항목이 아니다
const 항목상태들 = Object.freeze([...new Set([...중복상태들, 'superseded'])]);
const 액션항목인가 = (it) => 일반객체인가(it) && typeof it.token === 'string' && Boolean(it.token) && 항목상태들.includes(it.status);

/**
 * 액션 상태 파일을 읽는다. 빈 파일 · 없는 파일만 초기 상태({ version: 1, schema, items: {} })로 보고,
 * 내용이 있으면 액션 상태 형식인지 엄격히 본다(GC1) — 일반 객체 · items가 일반 객체 · 낯선 키 없음 · version/schema가 맞음.
 * 아니면 INVALID_ACTION_STATE_SCHEMA 오류를 던져 저장(덮어쓰기)까지 가지 않게 한다 — 잘못 가리킨 시안 state · 영업 원장을 지우지 않게
 */
function 상태읽기(파일) {
  let 원문;
  try { 원문 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') 원문 = ''; else throw e; }
  return 상태풀기(원문, 파일);
}
/**
 * 엄격 읽기 — 파일을 단 한 번(readFileSync) 읽어 그 결과 하나로만 판정한다(stat · exists와 나눠 읽지 않아 그 사이 바뀌는 틈이 없다).
 *   ENOENT → { ok: false, reason: 'STATE_MISSING' }
 *   빈 파일 · JSON/형식 오류 · 그 밖의 I/O 오류(EBUSY · EPERM …) → { ok: false, reason: 'READ_ERROR', error }
 *   정상 → { ok: true, state }
 * 「항목이 없다(NOT_FOUND)」는 ok: true인 state에서만 확정할 수 있다.
 */
function 상태엄격읽기(파일) {
  let 원문;
  try { 원문 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e?.code === 'ENOENT') return { ok: false, reason: 'STATE_MISSING' };
    return { ok: false, reason: 'READ_ERROR', error: String(e?.message || e).slice(0, 200) };
  }
  if (!String(원문).trim()) return { ok: false, reason: 'READ_ERROR', error: '빈 상태 파일' };
  try { return { ok: true, state: 상태풀기(원문, 파일) }; } catch (e) {
    return { ok: false, reason: 'READ_ERROR', error: String(e?.message || e).slice(0, 200) };
  }
}
function 상태풀기(원문, 파일) {
  if (!String(원문).trim()) return { version: 1, schema: 상태스키마, items: {}, processedKeys: [], seq: 0 };
  const v = JSON.parse(원문);
  const 틀림 = (까닭) => new 스키마오류(`INVALID_ACTION_STATE_SCHEMA: 텔레그램 액션 state 형식이 아니다(${까닭}) — 덮어쓰지 않는다: ${파일}`);
  if (!일반객체인가(v)) throw 틀림('최상위가 일반 객체가 아님');
  const 낯선 = Object.keys(v).filter((k) => !상태키들.includes(k));
  if (낯선.length) throw 틀림(`낯선 키 ${낯선.slice(0, 5).join(', ')}`);
  if (!일반객체인가(v.items)) throw 틀림('items가 일반 객체가 아님');
  const 항목들 = Object.values(v.items);
  if (v.schema !== undefined) {
    // 표준 형식 — schema와 version: 1이 함께 있어야 한다
    if (v.schema !== 상태스키마) throw 틀림(`schema ${String(v.schema).slice(0, 60)}`);
    if (v.version !== 1) throw 틀림(`version ${String(v.version).slice(0, 20)}`);
    if (v.processedKeys !== undefined && !Array.isArray(v.processedKeys)) throw 틀림('processedKeys가 배열이 아님');
    if (항목들.some((it) => it !== null && !일반객체인가(it))) throw 틀림('items 값이 객체가 아님');
  } else {
    // schema 없는 파일(GB1) — { version: 1, items } 꼴은 릴스 DM 폴더배정.json 같은 남의 장부다(빈 items든 채워진 items든 거절).
    // 구버전 액션 형식({ schemaVersion: 1, items, processedKeys, seq })과 실제 액션 항목만 든 { items }만 받는다
    if (v.version !== undefined) throw 틀림(`schema 없이 version ${String(v.version).slice(0, 20)}만 있음(다른 장부)`);
    if (v.schemaVersion !== undefined && v.schemaVersion !== 1) throw 틀림(`schemaVersion ${String(v.schemaVersion).slice(0, 20)}`);
    if (v.processedKeys !== undefined && !Array.isArray(v.processedKeys) && !일반객체인가(v.processedKeys)) throw 틀림('processedKeys 형식이 아님');
    if (v.seq !== undefined && typeof v.seq !== 'number') throw 틀림('seq가 수가 아님');
    if (항목들.some((it) => !액션항목인가(it))) throw 틀림('items에 액션 항목(token · status)이 아닌 값이 있음');
    // 표지(schemaVersion: 1 + seq)가 없으면 내용으로만 알아본다 — 빈 items는 남의 빈 장부일 수 있어 받지 않는다
    if (!항목들.length && !(v.schemaVersion === 1 && typeof v.seq === 'number')) throw 틀림('schema 없는 빈 items(액션 state인지 알 수 없음)');
  }
  return {
    version: 1,
    schema: 상태스키마,
    items: v.items,
    processedKeys: Array.isArray(v.processedKeys) ? v.processedKeys : [],
    seq: Number.isInteger(v.seq) && v.seq >= 0 ? v.seq : 0,
  };
}
/** 저장 — 언제나 version: 1 · schema · items 형식으로 쓴다(GC1) */
const 상태쓰기 = (파일, 상태) => 승인().상태쓰기(파일, {
  version: 1, schema: 상태스키마, items: 상태.items || {}, processedKeys: 상태.processedKeys || [], seq: Number(상태.seq) || 0,
});

const 가리기 = (글, 최대 = 500) => 승인().가리기(글, 최대);

const 발송경과 = (it, 지금) => 지금 - Date.parse(it.sentAt || 0);
/** 발송 확정 전 유예(5분) 안의 sending인가 — 이 동안 클릭은 보류하고 같은 fingerprint는 다시 보내지 않는다 */
const 유예중발송 = (it, 지금 = Date.now()) => Boolean(it) && it.status === 'sending' && 발송경과(it, 지금) < 발송유예ms;
/** 응답 유실 복구 창(24시간) 안의 sending인가 — 대기로 보고 실제 버튼 클릭으로 확정할 수 있다(GC4) */
const 복구창발송 = (it, 지금 = Date.now()) => Boolean(it) && it.status === 'sending' && 발송경과(it, 지금) < 발송복구창ms;

/** 24시간 넘게 sending으로 남은 예약(발송 결과를 모르고 클릭도 오지 않음)을 지운다 → 지운 수 */
function 낡은발송정리(상태, 지금 = Date.now()) {
  let n = 0;
  for (const [k, it] of Object.entries(상태.items)) {
    if (it && it.status === 'sending' && !복구창발송(it, 지금)) { delete 상태.items[k]; n++; }
  }
  return n;
}

/** 멈춘 실행을 안전 복구한다 — executing 45분 초과는 자동 재실행하지 않고 needs_reconciliation, executing_reject 15분 초과는 rejected로 → 바꾼 수 */
function 만료복구(상태, 지금 = Date.now()) {
  let n = 0;
  const 때 = new Date(지금).toISOString();
  for (const it of Object.values(상태.items)) {
    if (!it) continue;
    const 시작 = Date.parse(it.execStartedAt || 0);
    if (it.status === 'executing' && !(지금 - 시작 < 실행한도ms)) {
      it.status = 'needs_reconciliation';
      it.executedAt = 때;
      it.result = { ...(it.result || {}), error: '실행이 45분 넘게 끝나지 않았다 — 결과를 확인하기 전에는 다시 실행하지 않는다' };
      n++;
    } else if (it.status === 'executing_reject' && !(지금 - 시작 < 거절정리한도ms)) {
      it.status = 'rejected';
      delete it.execId; delete it.execStartedAt;
      n++;
    }
  }
  return n;
}

function 키넣기(상태, 키) {
  if (!키 || 상태.processedKeys.includes(키)) return;
  상태.processedKeys.push(키);
  if (상태.processedKeys.length > 키최대) 상태.processedKeys = 상태.processedKeys.slice(-키최대);
}

/** 잠금 안에서 일을 한다 → 일의 결과 또는 { busy: true } */
function 잠금안(상태파일, 기다림ms, 일) {
  const 잠금 = OS잠금(잠금경로(상태파일), { 기다림ms });
  if (잠금.busy) return { busy: true };
  try {
    const 상태 = 상태읽기(상태파일);
    const 저장 = () => { 잠금.지키기(); 상태쓰기(상태파일, 상태); };
    return 일(상태, 저장);
  } finally { 잠금.풀기(); }
}

// ── 대기 ─────────────────────────────────────────────────────────────────────

/** getUpdates로 받을 일이 있는가 — pending과 24시간 복구 창 안의 sending이 있을 때만 true(approved · rejected는 실행기가 로컬에서 읽으므로 네트워크가 필요 없다).
 *  발송 응답만 유실된 sending은 5분 유예가 지나도 24시간 동안 대기로 본다 — 30분 폴러가 실제 클릭을 받아 확정하게(GC4 · CB1 · CC1).
 *  끔 스위치 · 격리 규칙 위반이면 false, state를 못 읽으면 true(수신이 오류를 알린다) */
function 대기있음({ env = process.env, 상태파일, 지금 = Date.now(), 읽기전용: _읽기전용 = true } = {}) {
  // 대기있음은 언제나 읽기 전용이다 — 잠금도 쓰기도 하지 않는다(GA7). 읽기전용 옵션은 다른 조회와 모양을 맞추려고 받기만 한다
  if (꺼짐인가(env)) return false;
  const 판 = 격리판정({ env, 상태파일 });
  if (!판.ok) return false;
  try {
    const s = 상태읽기(판.상태경로);
    // 워크스페이스 채널 항목은 텔레그램 버튼이 없다 — getUpdates로 받을 일이 아니다
    return Object.values(s.items).some((it) => it && it.channel !== 'workspace' && (it.status === 'pending' || 복구창발송(it, 지금)));
  } catch { return true; }
}

// ── 보내기 ───────────────────────────────────────────────────────────────────

const 대상채팅 = (대상) => ((/^(?:telegram:)?([1-9]\d*)$/.exec(String(대상 || '').trim()) || [])[1] || '');
const 짧은글 = (v, 이름) => {
  if (typeof v !== 'string' || !v.trim()) throw new TypeError(`${이름}이 없다`);
  if (v.length > 300) throw new TypeError(`${이름}이 너무 길다(300자 넘음)`);
  return v.trim();
};

function 버튼만들기(토큰, okLabel = '✅ 승인', noLabel = '⏭ 건너뛰기') {
  const 칸 = (text, data) => {
    if (Buffer.byteLength(data, 'utf8') > 64) throw new Error(`callback_data가 64바이트를 넘는다: ${data}`);
    return { text: String(text).slice(0, 40), callback_data: data };
  };
  return { inline_keyboard: [[칸(okLabel, `act:${토큰}:ok`), 칸(noLabel, `act:${토큰}:no`)]] };
}

// ── 승인 전달 채널(2026-12-07, docs/설계_워크스페이스_운영승인함_20261207.md) ─────────────────────────
// 운영 기본은 워크스페이스 운영 승인함이다(텔레그램 API 0회). SYNK_OPS_APPROVAL_CHANNEL=telegram|both로 텔레그램을 다시 켠다.
// 시험 자리이거나 fetchImpl을 주입한 호출은 예전 텔레그램 계약 그대로 둔다(기존 시험 호환).
const 채널들 = Object.freeze(['workspace', 'telegram', 'both']);
const 화면글최대 = 4500;
// 시험 자리 판정 — env에 NODE_TEST_CONTEXT 열쇠를 직접 넣어 넘겼으면 그 값을 먼저 본다(시험이 운영 기본 경로를 밟아 볼 수 있게).
// 운영에서는 env가 process.env라 판정이 같다
const 채널시험자리 = (env) => (env && Object.prototype.hasOwnProperty.call(env, 'NODE_TEST_CONTEXT') ? Boolean(env.NODE_TEST_CONTEXT) : Boolean(process.env.NODE_TEST_CONTEXT));
/** 전달 채널과 그 채널이 명시값(SYNK_OPS_APPROVAL_CHANNEL)에서 왔는지 → { channel, explicit, invalidValue? }.
 *  알 수 없는 값(오타)은 invalidValue로 남기고 명시가 아닌 기본값(운영 workspace · 시험 자리와 fetchImpl 주입은 telegram)으로 처리한다 */
function 전달채널정보(env = process.env, fetchImpl) {
  const 원값 = String(env?.SYNK_OPS_APPROVAL_CHANNEL || '').trim();
  const 값 = 원값.toLowerCase();
  if (채널들.includes(값)) return { channel: 값, explicit: true };
  const channel = typeof fetchImpl === 'function' || 채널시험자리(env) ? 'telegram' : 'workspace';
  return { channel, explicit: false, ...(원값 ? { invalidValue: 원값.slice(0, 40) } : {}) };
}
function 전달채널(env = process.env, fetchImpl) { return 전달채널정보(env, fetchImpl).channel; }
const 첨부거절글 = '첨부 파일(filePath)은 아직 워크스페이스 운영 승인함에 직접 올릴 수 없다 — SYNK_OPS_APPROVAL_CHANNEL=both 또는 telegram으로 보내거나 파일 없이 보낸다';
/** 워크스페이스에 올리는 지문 — 서버 상한(128자 · 한 줄)에 맞으면 원래 지문, 아니면 해시 */
function 워크스페이스지문(it) {
  const f = String(it?.fingerprint ?? '');
  if (f && f.length <= 128 && !/[\u0000-\u001f\u007f-\u009f]/.test(f)) return f;
  return `h:${crypto.createHash('sha256').update(f).digest('hex').slice(0, 40)}`;
}
const 화면칸 = (text, okLabel, noLabel) => ({
  displayText: String(text ?? '').slice(0, 화면글최대),
  ...(okLabel ? { okLabel: String(okLabel).slice(0, 40) } : {}),
  ...(noLabel ? { noLabel: String(noLabel).slice(0, 40) } : {}),
});

/**
 * 워크스페이스 채널 보내기 — 텔레그램을 부르지 않고 OS 잠금 안에서 곧바로 pending으로 원자 저장한다.
 * 중복(같은 kind · refId · fingerprint) · 대체(같은 kind · refId의 앞선 pending → superseded) 규칙은 텔레그램 길과 같다.
 */
function 워크스페이스보내기({ 판, kind, refId, fingerprint, text, okLabel, noLabel, meta }) {
  const 안전meta = meta === null || meta === undefined ? null : JSON.parse(JSON.stringify(meta));
  let 결과 = null;
  const r = 잠금안(판.상태경로, 보내기잠금ms, (s, 저장) => {
    const 지움 = 낡은발송정리(s);
    const 지금 = Date.now();
    const 같은 = Object.values(s.items).find((it) => it && it.kind === kind && it.refId === refId && it.fingerprint === fingerprint
      && 중복상태들.includes(it.status) && (it.status !== 'sending' || 유예중발송(it, 지금)));
    if (같은) { 결과 = { ok: true, duplicate: true, token: 같은.token, status: 같은.status, item: { ...같은 }, channel: 'workspace' }; if (지움) 저장(); return; }
    let 토큰;
    do { 토큰 = crypto.randomBytes(5).toString('hex'); } while (s.items[토큰]);
    s.seq = (s.seq || 0) + 1;
    const 때 = new Date(지금).toISOString();
    const 밀림 = [];
    for (const it of Object.values(s.items)) {
      if (it && it.kind === kind && it.refId === refId && it.status === 'pending') { it.status = 'superseded'; it.closedAt = 때; 밀림.push(it.token); }
    }
    const 항목 = { token: 토큰, seq: s.seq, kind, refId, fingerprint, ...(안전meta ? { meta: 안전meta } : {}), channel: 'workspace', ...화면칸(text, okLabel, noLabel), status: 'pending', sentAt: 때 };
    s.items[토큰] = 항목;
    저장();
    결과 = { ok: true, token: 토큰, kind, refId, status: 'pending', item: { ...항목 }, channel: 'workspace', superseded: 밀림 };
  });
  if (r && r.busy) return { ok: false, 코드: 1, error: `액션 state 잠금을 ${보내기잠금ms / 1000}초 안에 잡지 못해 저장하지 않았다 — 잠시 뒤 다시` };
  return 결과;
}

async function 보내기({ kind, refId, fingerprint, text = '', okLabel, noLabel, filePath = '', relPath = '', meta = null, silent = false, 대상, fetchImpl, env = process.env, 상태파일, uploadTimeout } = {}) {
  if (!종류들.includes(kind)) return { ok: false, 코드: 1, error: `kind는 ${종류들.join(' · ')} 중 하나다(받은 값: ${kind})` };
  try { refId = 짧은글(refId, 'refId'); fingerprint = 짧은글(fingerprint, 'fingerprint'); } catch (e) { return { ok: false, 코드: 1, error: e.message }; }
  if (!String(text).trim() && !filePath) return { ok: false, 코드: 1, error: '보낼 글(text)이 없다' };
  if (꺼짐인가(env)) return { ok: false, skipped: true, error: 'SYNK_TELEGRAM_ACTIONS_ENABLED=off — 액션 승인 요청을 보내지 않는다' };
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  const 채널정보 = 전달채널정보(env, fetchImpl);
  let 채널 = 채널정보.channel;
  // 단일 불변식: 로컬 파일이 붙은 요청은 워크스페이스에 실물을 띄울 수 없으므로 워크스페이스 카드로 올리지 않는다.
  // 명시한 workspace면 조용히 버리지 않고 거절하고, 운영 기본(자동)이면 텔레그램 단독으로 보낸다(파일 없는 요청은 그대로 workspace 단독)
  const 파일있음 = Boolean(String(filePath || '').trim());
  let 자동파일 = false;
  if (채널 === 'workspace' && 파일있음) {
    if (채널정보.explicit) return { ok: false, 코드: 2, error: 첨부거절글 };
    채널 = 'telegram'; 자동파일 = true;
  }
  if (채널 === 'workspace') return 워크스페이스보내기({ 판, kind, refId, fingerprint, text, okLabel, noLabel, meta });
  // both 채널이나 운영 자동 전환으로 파일을 보낼 때는 실제 파일 바이트가 가야 승인 카드가 된다 — 없는 파일은 아무것도 쓰기 전에 거절하고,
  // 발송이 글 대체(fallback)로 끝나면 예약을 회수해 실패로 돌려준다. 명시한 telegram 채널과 시험 주입 fetchImpl의 글 대체는 예전처럼 성공으로 둔다
  const 첨부엄격 = 파일있음 && (채널 === 'both' || 자동파일);
  if (첨부엄격) {
    let 읽힘 = false;
    try { const 실 = path.resolve(String(filePath)); 읽힘 = fs.statSync(실).isFile(); if (읽힘) fs.accessSync(실, fs.constants.R_OK); } catch { 읽힘 = false; }
    if (!읽힘) return { ok: false, 코드: 1, error: '첨부 파일을 찾지 못했다 — 글 대체로 승인 가능 카드를 만들지 않는다' };
  }
  env = 시험토큰환경(env, { 격리: 판.격리 });   // 격리 · 시험이면 시험 전용 봇으로 보낸다(v5 GB1)
  const 망 = 격리망검사(판, env, fetchImpl);
  if (망) return 망;
  const 파일 = 판.상태경로;
  const 받는곳 = 대상 || 기본대상;
  const 안전meta = meta === null || meta === undefined ? null : JSON.parse(JSON.stringify(meta));
  // 화면 글은 보낸 글 그대로만 남긴다(발송 전에 가짜 안내 글을 넣지 않는다). 파일이 붙은 항목은 hasFile로 표시해 워크스페이스 판에서 뺀다
  const 화면 = { channel: 채널, ...화면칸(text, okLabel, noLabel), ...(파일있음 ? { hasFile: true } : {}) };

  // ① 텔레그램을 부르기 전에 OS 잠금 안에서 멱등 검사 뒤 sending으로 예약한다 — 발송 직후 확정 전 클릭은 수신이 보류한다
  let 토큰; let 중복 = null;
  const 예약 = 잠금안(파일, 보내기잠금ms, (s, 저장) => {
    const 지움 = 낡은발송정리(s);
    // 5분 유예가 지난 sending은 중복으로 보지 않는다 — 다시 보낼 수 있고, 옛 예약은 24시간 복구 창 동안 남아 늦은 클릭을 superseded로 닫는다
    const 지금 = Date.now();
    const 같은 = Object.values(s.items).find((it) => it && it.kind === kind && it.refId === refId && it.fingerprint === fingerprint
      && 중복상태들.includes(it.status) && (it.status !== 'sending' || 유예중발송(it, 지금)));
    if (같은) { 중복 = 같은; if (지움) 저장(); return true; }
    do { 토큰 = crypto.randomBytes(5).toString('hex'); } while (s.items[토큰]);
    s.seq = (s.seq || 0) + 1;
    s.items[토큰] = { token: 토큰, seq: s.seq, kind, refId, fingerprint, ...(안전meta ? { meta: 안전meta } : {}), ...화면, chat_id: 대상채팅(받는곳), status: 'sending', sentAt: new Date().toISOString() };
    저장();
    return true;
  });
  if (예약.busy) return { ok: false, 코드: 1, error: `액션 state 잠금을 ${보내기잠금ms / 1000}초 안에 잡지 못해 보내지 않았다 — 잠시 뒤 다시` };
  if (중복) return { ok: true, duplicate: true, token: 중복.token, status: 중복.status, item: 중복 };

  // ② 발송(잠금 밖). 첨부 전용 요청(both · 운영 자동 전환)은 파일 올리기만 허용하고 글 대체(sendMessage)는 망에 나가기 전에 막는다 —
  // 파일이 실패하면 버튼 달린 글 카드가 애초에 텔레그램에 생기지 않아, 응답을 잃어도 나중 클릭으로 승인되는 길이 없다(PC R4 GA6)
  let 글대체막음 = false;
  const 바탕fetch = fetchImpl || globalThis.fetch;
  const 발송fetch = 첨부엄격 ? async (url, init) => {
    if (/\/sendMessage(?:\?|$)/.test(String(url))) {
      글대체막음 = true;
      return { ok: false, status: 400, json: async () => ({ ok: false, description: '첨부 전용 요청이라 글 대체 발송을 막았다' }) };
    }
    return 바탕fetch(url, init);
  } : fetchImpl;
  let 보냄;
  try {
    보냄 = await tg.시안보내기(받는곳, {
      text, filePath: filePath ? path.resolve(filePath) : '', relPath, replyMarkup: 버튼만들기(토큰, okLabel, noLabel), silent: Boolean(silent), fetchImpl: 발송fetch, env,
      ...(uploadTimeout ? { uploadTimeout } : {}),
    });
  } catch (e) { 보냄 = { ok: false, delivery: 'uncertain', error: tg.가림(e?.message || e) }; }

  // ③ 확실히 안 간 발송(not-started · 4xx)만 예약을 지운다. uncertain(5xx · 시간 초과)은 sending으로 두어 24시간 복구 창 동안 클릭을 기다린다
  if (!보냄.ok) {
    if (보냄.delivery !== 'uncertain') {
      잠금안(파일, 보내기잠금ms, (s, 저장) => { if (s.items[토큰]?.status === 'sending') { delete s.items[토큰]; 저장(); } });
    }
    if (글대체막음 && 보냄.delivery !== 'uncertain') return { ok: false, 코드: 1, error: '첨부 파일을 보내지 못했다 — 글 대체로 승인 가능 카드를 만들지 않는다', delivery: 'failed', fallbackBlocked: true };
    return { ok: false, error: 보냄.error, delivery: 보냄.delivery || 'failed', ...(보냄.status ? { status: 보냄.status } : {}), ...(보냄.delivery === 'uncertain' ? { token: 토큰 } : {}) };
  }
  // 파일 대신 글만 갔다 — 첨부 없는 승인 카드를 남기지 않는다. 예약을 회수하고 보낸 메시지의 버튼도 지운다(best-effort)
  if (첨부엄격 && 보냄.fallback) {
    잠금안(파일, 보내기잠금ms, (s, 저장) => { if (s.items[토큰]?.status === 'sending') { delete s.items[토큰]; 저장(); } });
    try { await tg.버튼지우기(보냄.chat_id, 보냄.message_id, { fetchImpl, env, timeout: 버튼지우기한도ms }); } catch { /* 모르는 토큰 버튼은 수신이 무시한다 */ }
    return { ok: false, 코드: 1, error: '첨부 파일을 보내지 못했다 — 글 대체로 승인 가능 카드를 만들지 않는다', fallback: 보냄.fallback };
  }
  const 지울버튼 = [];
  let 내상태 = 'pending';
  const 확정 = 잠금안(파일, 보내기잠금ms, (s, 저장) => {
    const 발송칸 = { chat_id: 보냄.chat_id, message_id: 보냄.message_id, method: 보냄.method, ...(보냄.fallback ? { fallback: 보냄.fallback } : {}) };
    const 지금항목 = s.items[토큰];
    const 늦은다른 = (기준seq) => Object.values(s.items).some((it) => it && it.kind === kind && it.refId === refId && it.token !== 토큰 && (Number(it.seq) || 0) > (Number(기준seq) || 0));
    if (!지금항목 || (지금항목.status === 'sending' && 늦은다른(지금항목.seq))) {
      // 5분 유예가 지나 예약이 정리됐거나, 같은 (kind, refId)에 더 늦게 예약한 요청(진행 중 발송 포함)이 있다 — 늦게 돌아온 옛 발송을
      // pending으로 되살리지 않고 superseded로 두어 자기 버튼만 지운다(GB5)
      내상태 = 'superseded';
      const 앞 = 지금항목 || { token: 토큰, seq: 0, kind, refId, fingerprint, ...(안전meta ? { meta: 안전meta } : {}), sentAt: new Date().toISOString() };
      s.items[토큰] = { ...앞, ...발송칸, status: 'superseded', closedAt: new Date().toISOString() };
      지울버튼.push({ ...발송칸, token: 토큰, 나: true });
    } else if (지금항목.status !== 'sending') {
      // 이미 다른 상태로 끝난 예약 — 되살리지 않고 message_id만 적어 내 버튼을 지운다
      내상태 = 지금항목.status;
      s.items[토큰] = { ...지금항목, ...발송칸 };
      지울버튼.push({ ...발송칸, token: 토큰, 나: true });
    } else {
      const 앞 = 지금항목;
      const 다른 = Object.values(s.items).filter((it) => it && it.kind === kind && it.refId === refId && it.token !== 토큰);
      const 더늦은 = (it) => (Number(it.seq) || 0) > (Number(앞.seq) || 0);
      if (다른.some((it) => 더늦은(it) && !['sending', 'superseded'].includes(it.status))) {
        // 더 늦게 예약한 요청이 먼저 확정됐다 — 늦게 돌아온 옛 발송인 내가 물러난다
        내상태 = 'superseded';
        s.items[토큰] = { ...앞, ...발송칸, status: 'superseded', closedAt: new Date().toISOString() };
        지울버튼.push({ ...발송칸, token: 토큰, 나: true });
      } else {
        for (const it of 다른.filter((x) => x.status === 'pending')) {
          it.status = 'superseded'; it.closedAt = new Date().toISOString();
          지울버튼.push({ chat_id: it.chat_id, message_id: it.message_id, token: it.token });
        }
        s.items[토큰] = { ...앞, ...발송칸, status: 'pending' };
      }
    }
    저장();
    return true;
  });
  if (확정.busy) {
    return { ok: false, error: '보냈지만 액션 state 잠금을 잡지 못해 확정하지 못했다 — 예약은 sending으로 남아 실제 클릭이 오면 확정된다(24시간 뒤 정리)', token: 토큰, message_id: 보냄.message_id };
  }
  // 발송은 이미 확정해 저장했다 — 이전 버튼 제거는 best-effort다. 망 오류 · 시간 초과가 보내기 전체를 reject하지 않게 감싼다(CC2)
  let 내버튼지움 = null;
  for (const x of 지울버튼) {
    if (!x.message_id) continue;
    let r;
    try { r = await tg.버튼지우기(x.chat_id, x.message_id, { fetchImpl, env, timeout: 버튼지우기한도ms }); } catch (e) { r = { ok: false, error: tg.가림(e?.message || e) }; }
    if (x.나) 내버튼지움 = Boolean(r && r.ok);
  }
  return {
    ok: true, token: 토큰, kind, refId, status: 내상태, message_id: 보냄.message_id, method: 보냄.method,
    ...(보냄.fallback ? { fallback: 보냄.fallback } : {}), ...(내버튼지움 === null ? {} : { 내버튼지움 }),
    superseded: 지울버튼.filter((x) => !x.나).map((x) => x.token),
  };
}

// ── 수신(시안승인 단일 폴러가 act: 버튼만 넘긴다) ─────────────────────────────

const 허용인가 = (cfg, chat, from) => Boolean(cfg && cfg.allowed && chat && from && chat.type === 'private'
  && cfg.allowed.has(String(chat.id)) && cfg.allowed.has(String(from.id)));

const 접수글 = Object.freeze({
  ok: { 응답: '승인 접수했어요, 곧 처리할게요', 답장: '승인을 접수했어요. 처리가 끝나면 이 메시지에 결과를 알려 드릴게요.' },
  no: { 응답: '건너뛰기로 기록했어요', 답장: '건너뛰기로 기록했어요. 이 요청은 다시 묻지 않을게요.' },
});

/**
 * act:<토큰>:(ok|no) 콜백 한 건 → { 키, token, kind, refId, 결정 } · { 보류 } · { 무시 }.
 * 보류를 돌려주면 시안승인은 이 건부터 update_id를 전진하지 않는다(발송 확정 전 · 잠금 바쁨).
 * 상태 저장 · 버튼 응답 · 버튼 제거 · 짧은 접수 답장만 한다 — 무거운 실행은 여기서 돌리지 않는다(운영 사본 갱신 15초 하드 마감).
 */
async function 콜백수신(u, cfg, { t, fetchImpl, env = process.env, 상태파일, 마감 } = {}) {
  const cq = u && u.callback_query;
  if (!cq) return { 무시: '버튼 아님' };
  const msg = cq.message;
  const 설정 = cfg || tg.설정읽기(env);
  if (!msg || !허용인가(설정, msg.chat, cq.from)) return { 무시: '허용 밖' };
  const m = 콜백식.exec(String(cq.data || ''));
  if (!m) return { 무시: '모르는 버튼' };
  if (꺼짐인가(env)) return { 무시: 'SYNK_TELEGRAM_ACTIONS_ENABLED=off' };
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { 무시: '격리 규칙', 코드: 2, error: 판.error };
  env = 시험토큰환경(env, { 격리: 판.격리 });
  const 망 = 격리망검사(판, env, fetchImpl);
  if (망) return { 무시: '격리 규칙', 코드: 2, error: 망.error };
  const 끝 = Number(마감) > 0 ? Number(마감) : Date.now() + tg.JSON한도ms;
  const 시간 = typeof t === 'function' ? t : () => { const 남 = 끝 - Date.now(); return 남 < 300 ? null : { timeout: Math.min(tg.JSON한도ms, 남), fetchImpl: fetchImpl || fetch, env }; };
  const 후속 = async (일) => { const o = 시간(); if (!o) return { ok: false, skipped: true }; try { return await 일(o); } catch (e) { return { ok: false, error: tg.가림(e?.message || e) }; } };
  const [, 토큰, 끝말] = m;
  const 키 = `cb:${cq.id}`;
  const 지금 = Date.now();
  let 결과 = null; let 대상항목 = null;
  const 밀린버튼 = [];
  const r = 잠금안(판.상태경로, 받기잠금ms, (s, 저장) => {
    const it = s.items[토큰];
    // 보내기가 발송을 마치고 message_id를 적기 전의 클릭 — 수신 위치를 전진하지 않고 다음 회차로 미룬다
    if (유예중발송(it, 지금)) { 결과 = { 보류: '발송 확정 전' }; return; }
    if (복구창발송(it, 지금) && !it.message_id && (!it.chat_id || it.chat_id === String(msg.chat.id)) && Number.isInteger(Number(msg.message_id)) && Number(msg.message_id) > 0) {
      // 5분 유예가 지났지만 24시간 복구 창 안의 uncertain 발송 — 응답만 유실되고 버튼은 실제로 도착했다. 허용 사용자가 개인 채팅에서
      // 토큰이 맞는 버튼을 눌렀으므로 그 메시지로 발송을 확정한다(GB4). 같은 (kind, refId)에 이미 확정된(pending 이상) 더 늦은 요청이
      // 있을 때만 되살리지 않는다 — 아직 발송 확정 전(sending)인 재발송 예약은 「더 늦은 확정 요청」이 아니다(GB2). 그런 예약은 아래 결정과
      // 같은 저장에서 superseded로 닫고, 그 보내기는 발송 뒤 자기 상태가 superseded임을 보고 pending으로 올리지 않고 버튼을 지운다
      const 더늦은 = Object.values(s.items).some((x) => x && x.kind === it.kind && x.refId === it.refId && x.token !== it.token
        && !['sending', 'superseded'].includes(x.status) && (Number(x.seq) || 0) > (Number(it.seq) || 0));
      Object.assign(it, { chat_id: String(msg.chat.id), message_id: Number(msg.message_id), recoveredAt: new Date().toISOString() });
      if (더늦은) {
        it.status = 'superseded'; it.closedAt = new Date().toISOString();
        키넣기(s, 키); 저장();
        대상항목 = { ...it };
        결과 = { 키, token: 토큰, kind: it.kind, refId: it.refId, 무시: '이미 superseded', 이미: true, 지움: true };
        return;
      }
      it.status = 'pending';
      // 되살린 요청이 같은 (kind, refId)의 최신 확정 요청이다 — 앞선 pending과 아직 발송 확정 전(sending)인 다른 예약은 이 결정과
      // 같은 저장에서 superseded로 닫는다(GC5 · GB2). 같은 일의 승인 버튼 둘이 함께 살아 이중 승인 · 거절이 생기지 않게
      for (const x of Object.values(s.items)) {
        if (!x || x === it || x.kind !== it.kind || x.refId !== it.refId || !['pending', 'sending'].includes(x.status)) continue;
        x.status = 'superseded'; x.closedAt = new Date().toISOString();
        if (x.message_id) 밀린버튼.push({ chat_id: x.chat_id, message_id: x.message_id, token: x.token });
      }
    }
    if (it && it.status === 'superseded' && !it.message_id && it.chat_id === String(msg.chat.id) && Number.isInteger(Number(msg.message_id)) && Number(msg.message_id) > 0
      && !s.processedKeys.includes(키)) {
      // 발송 확정 전에 복구 결정으로 닫힌 예약의 버튼이 실제로 도착해 눌렸다 — 승인하지 않고 그 메시지를 적어 버튼만 지운다(GB2)
      it.message_id = Number(msg.message_id);
      키넣기(s, 키); 저장();
      대상항목 = { ...it };
      결과 = { 키, token: 토큰, kind: it.kind, refId: it.refId, 무시: '이미 superseded', 이미: true, 지움: true };
      return;
    }
    if (!it || it.chat_id !== String(msg.chat.id) || it.message_id !== Number(msg.message_id)) { 결과 = { 무시: '등록 안 된 메시지' }; return; }
    if (s.processedKeys.includes(키) || it.callbackKey === 키) { 결과 = { 키, token: 토큰, 무시: '처리함' }; return; }
    대상항목 = { ...it };
    if (it.status !== 'pending') { 결과 = { 키, token: 토큰, kind: it.kind, refId: it.refId, 무시: `이미 ${it.status}`, 이미: true }; return; }
    it.status = 끝말 === 'ok' ? 'approved' : 'rejected';
    it.decidedAt = new Date().toISOString();
    it.callbackKey = 키;
    키넣기(s, 키);
    저장();
    대상항목 = { ...it };
    결과 = { 키, token: 토큰, kind: it.kind, refId: it.refId, 결정: it.status };
  });
  if (r && r.busy) return { 보류: '액션 state 잠금 바쁨' };
  // 여기부터는 결정이 이미 state에 영구 기록됐다 — 후속 텔레그램 호출(만료 400 · 망 오류 · 마감 부족 포함)이 어떤 식으로 실패해도
  // 예외를 밖으로 내지 않는다(GB4). 그래야 시안승인 폴러가 이 update_id를 처리한 것으로 보고 last_update_id를 전진한다
  if (밀린버튼.length) 결과.superseded = 밀린버튼.map((x) => x.token);
  const 밀린버튼지우기 = async () => { for (const x of 밀린버튼) await 후속((o) => tg.버튼지우기(x.chat_id, x.message_id, o)); };
  try {
    if (결과.이미) {
      const { 이미: _이미, 지움, ...밖 } = 결과;
      await 후속((o) => tg.콜백응답(cq.id, '이미 처리된 요청이에요', o));
      if (지움) await 후속((o) => tg.버튼지우기(대상항목.chat_id, 대상항목.message_id, o));
      await 밀린버튼지우기();
      return 밖;
    }
    if (!결과.결정) { await 밀린버튼지우기(); return 결과; }
    // 순서(GB4 · Fable #7): ① 버튼 응답(로딩 표시를 먼저 끈다) → 이 메시지 버튼 제거 → ② 접수 답장 → ③ 복구로 닫은 이전 버튼 제거
    const 글 = 접수글[끝말];
    await 후속((o) => tg.콜백응답(cq.id, 글.응답, o));
    await 후속((o) => tg.버튼지우기(대상항목.chat_id, 대상항목.message_id, o));
    await 후속((o) => tg.답장보내기(대상항목.chat_id, 대상항목.message_id, 글.답장, o));
    await 밀린버튼지우기();
  } catch { /* 후속 호출은 best-effort — 결정은 이미 저장했다 */ }
  if (결과.이미) { const { 이미: _이미, 지움: _지움, ...밖 } = 결과; return 밖; }
  return 결과;
}

// ── 조회 ─────────────────────────────────────────────────────────────────────

/** 조회 — 잠금을 잡으면 멈춘 실행을 복구해 저장하고, 못 잡으면 읽은 판에만 복구를 적용해 보여 준다 */
function 조회상태({ env = process.env, 상태파일, 지금 = Date.now(), 읽기전용 = false } = {}) {
  if (읽기전용) {
    // 읽기 전용(GA7) — 잠금 · 만료 복구 저장 없이 파일만 읽고 만료 계산은 메모리에만 적용한다(파일이 없으면 빈 결과)
    const 판 = 판얻기({ env, 상태파일 });
    const 본 = 상태읽기(판.상태경로);
    만료복구(본, 지금);
    return 본;
  }
  const 판 = 판얻기({ env, 상태파일, 쓰기: true });
  let 본 = null;
  const r = 잠금안(판.상태경로, 조회잠금ms, (s, 저장) => { if (만료복구(s, 지금)) 저장(); 본 = s; });
  if (r && r.busy) { 본 = 상태읽기(판.상태경로); 만료복구(본, 지금); }
  return 본;
}

/** 조회 — 조회상태의 짧은 이름. { 읽기전용: true }면 잠금 · 쓰기 없이 읽기만 한다(GA7) */
const 조회 = (opts = {}) => 조회상태(opts);

function 목록(opts = {}) {
  const s = 조회상태(opts);
  return Object.values(s.items).filter(Boolean).sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
}

function 승인목록(kind, opts = {}) {
  const 지금 = opts.지금 || Date.now();
  return 목록({ ...opts, 지금 }).filter((it) => it.status === 'approved' && (!kind || it.kind === kind)
    && (!it.nextRetryAt || Date.parse(it.nextRetryAt) <= 지금));
}

function 거절목록(kind, opts = {}) {
  return 목록(opts).filter((it) => it.status === 'rejected' && (!kind || it.kind === kind));
}

function 상태조회(token, opts = {}) {
  return 조회상태(opts).items[String(token)] || null;
}

// ── 실행 클레임 · 재시도 · 완료 ───────────────────────────────────────────────

function 클레임(token, { kind, refId, fingerprint, env = process.env, 상태파일, 지금 = Date.now() } = {}, 앞상태, 새상태) {
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  let 결과;
  const r = 잠금안(판.상태경로, 보내기잠금ms, (s, 저장) => {
    const 복구 = 만료복구(s, 지금);
    const it = s.items[String(token)];
    if (!it) { 결과 = { ok: false, error: '없는 토큰이다' }; if (복구) 저장(); return; }
    if (it.kind !== kind || it.refId !== refId || it.fingerprint !== fingerprint) { 결과 = { ok: false, status: it.status, error: '(kind, refId, fingerprint)가 맞지 않는다' }; if (복구) 저장(); return; }
    if (it.status !== 앞상태) { 결과 = { ok: false, status: it.status, error: `${앞상태}가 아니라 ${it.status}다 — 클레임하지 않는다` }; if (복구) 저장(); return; }
    // 실행재시도가 정한 다음 시도 시각 전에는 클레임하지 않는다(GB6) — 승인목록을 거치지 않고 바로 클레임해도 재시도 간격을 지킨다
    if (it.nextRetryAt && 지금 < Date.parse(it.nextRetryAt)) {
      결과 = { ok: false, status: it.status, 이유: '재시도 대기 중', nextRetryAt: it.nextRetryAt, error: `재시도 대기 중이다(${it.nextRetryAt} 뒤에 다시)` }; if (복구) 저장(); return;
    }
    it.status = 새상태;
    it.execId = crypto.randomUUID();
    it.execStartedAt = new Date(지금).toISOString();
    저장();
    결과 = { ok: true, execId: it.execId, item: { ...it } };
  });
  if (r && r.busy) return { ok: false, busy: true, error: '액션 state 잠금을 잡지 못했다 — 잠시 뒤 다시' };
  return 결과;
}

/** 승인된 항목의 실행 권리를 한 회차만 갖는다(approved → executing) */
const 실행클레임 = (token, opts = {}) => 클레임(token, opts, 'approved', 'executing');
/** 거절된 항목의 정리 권리를 한 회차만 갖는다(rejected → executing_reject) */
const 거절클레임 = (token, opts = {}) => 클레임(token, opts, 'rejected', 'executing_reject');

/** 외부 쓰기가 일어나지 않은 일시 실패 — 상한 전이면 approved로 돌려 nextRetryAt 뒤에 다시, 상한이면 failed로 마감한다 */
function 실행재시도(token, { execId, maxRetries = 3, error = '', retryDelayMs = 60_000, env = process.env, 상태파일, 지금 = Date.now() } = {}) {
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  let 결과;
  const r = 잠금안(판.상태경로, 보내기잠금ms, (s, 저장) => {
    const it = s.items[String(token)];
    if (!it || it.status !== 'executing' || !execId || it.execId !== execId) { 결과 = { ok: false, status: it?.status || null, error: '진행 중인 내 실행이 아니다(execId 불일치)' }; return; }
    const 횟수 = (Number(it.retryCount) || 0) + 1;
    it.retryCount = 횟수;
    it.lastError = 가리기(error);
    if (횟수 < Math.max(1, Number(maxRetries) || 1)) {
      it.status = 'approved';
      it.nextRetryAt = new Date(지금 + Math.max(0, Number(retryDelayMs) || 0)).toISOString();
      delete it.execId; delete it.execStartedAt;
    } else {
      it.status = 'failed';
      it.executedAt = new Date(지금).toISOString();
      it.result = { error: it.lastError, retryCount: 횟수 };
      delete it.nextRetryAt;
    }
    저장();
    결과 = { ok: true, status: it.status, retryCount: 횟수, ...(it.nextRetryAt ? { nextRetryAt: it.nextRetryAt } : {}), item: { ...it } };
  });
  if (r && r.busy) return { ok: false, busy: true, error: '액션 state 잠금을 잡지 못했다 — 잠시 뒤 다시' };
  return 결과;
}

/** 실행을 마감한다 — execId가 맞고 진행 중(executing · executing_reject)일 때만. replyText가 있으면 원래 메시지에 답장한다(best-effort) */
async function 실행완료(token, { execId, status, summary = '', error = '', replyText = '', fetchImpl, env = process.env, 상태파일 } = {}) {
  if (!완료상태들.includes(status)) return { ok: false, 코드: 1, error: `status는 ${완료상태들.join(' · ')} 중 하나다(받은 값: ${status})` };
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  env = 시험토큰환경(env, { 격리: 판.격리 });
  let 결과; let 항목 = null;
  const r = 잠금안(판.상태경로, 보내기잠금ms, (s, 저장) => {
    const it = s.items[String(token)];
    if (!it || !execId || it.execId !== execId || !['executing', 'executing_reject'].includes(it.status)) {
      결과 = { ok: false, status: it?.status || null, error: '진행 중인 내 실행이 아니다(execId 불일치 또는 이미 마감)' }; return;
    }
    // 승인 실행은 done으로, 거절 정리는 done_rejected로만 끝난다 — failed · needs_reconciliation은 둘 다 쓸 수 있다
    if ((status === 'done' && it.status !== 'executing') || (status === 'done_rejected' && it.status !== 'executing_reject')) {
      결과 = { ok: false, status: it.status, error: `${it.status}는 ${status}로 마감할 수 없다` }; return;
    }
    it.status = status;
    it.executedAt = new Date().toISOString();
    it.result = { ...(summary ? { summary: 가리기(summary) } : {}), ...(error ? { error: 가리기(error) } : {}) };
    // 워크스페이스 항목은 텔레그램 답장 대신 결과 요약을 항목에 남긴다 — 운영 승인함이 이력으로 보인다
    if (it.channel === 'workspace' || it.channel === 'both') {
      if (replyText) it.resultSummary = 가리기(replyText, 300);
      if (error) it.errorSummary = 가리기(error, 300);
    }
    저장();
    항목 = { ...it };
    결과 = { ok: true, status, item: 항목 };
  });
  if (r && r.busy) return { ok: false, busy: true, error: '액션 state 잠금을 잡지 못했다 — 잠시 뒤 다시' };
  if (결과.ok && 항목.channel === 'workspace') return 결과;
  if (!결과.ok || !replyText || !항목.message_id) return 결과;
  const 망 = 격리망검사(판, env, fetchImpl);
  if (망) return { ...결과, 답장: { ok: false, error: 망.error } };
  try {
    결과.답장 = await tg.답장보내기(항목.chat_id, 항목.message_id, 가리기(replyText, 글최대), { fetchImpl: fetchImpl || fetch, env });
  } catch (e) { 결과.답장 = { ok: false, error: tg.가림(e?.message || e) }; }
  return 결과;
}

/**
 * 끊긴 실행을 이어받는다(12-14 첫 연락) — 같은 (kind, refId, fingerprint)의 executing(앞 회차가 호출 중에 끊김)이나
 * needs_reconciliation(45분 초과) 항목에만 새 execId를 주고 executing으로 둔다. 실행기 바깥의 실행 잠금을 쥔 회차만 부른다
 * (그 잠금이 「지금 다른 실행이 없다」를 보장한다). 이어받은 실행도 실행완료 · 실행재시도로 끝낸다.
 */
function 실행이어받기(token, { kind, refId, fingerprint, env = process.env, 상태파일, 지금 = Date.now() } = {}) {
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  let 결과;
  const r = 잠금안(판.상태경로, 보내기잠금ms, (s, 저장) => {
    const it = s.items[String(token)];
    if (!it) { 결과 = { ok: false, error: '없는 토큰이다' }; return; }
    if (it.kind !== kind || it.refId !== refId || it.fingerprint !== fingerprint) { 결과 = { ok: false, status: it.status, error: '(kind, refId, fingerprint)가 맞지 않는다' }; return; }
    if (!['executing', 'needs_reconciliation'].includes(it.status)) { 결과 = { ok: false, status: it.status, error: `${it.status}는 이어받지 않는다` }; return; }
    it.status = 'executing';
    it.execId = crypto.randomUUID();
    it.execStartedAt = new Date(지금).toISOString();
    it.resumedAt = it.execStartedAt;
    delete it.executedAt; delete it.nextRetryAt;
    저장();
    결과 = { ok: true, execId: it.execId, item: { ...it } };
  });
  if (r && r.busy) return { ok: false, busy: true, error: '액션 state 잠금을 잡지 못했다 — 잠시 뒤 다시' };
  return 결과;
}

/**
 * 실패로 닫힌 승인을 같은 승인으로 다시 연다(12-14 릴스 DM) — 외부에 아무것도 쓰기 전에 전제(전용 자료 폴더 등)가 덜 갖춰져
 * failed로 닫힌 항목을, 부르는 쪽이 「지금은 같은 계획 지문의 실행 전 상태이고 전제도 갖춰졌다」를 확인한 뒤에만 부른다.
 * 같은 (kind, refId, fingerprint)의 failed만 approved로 돌리고 reopenCount를 센다. 상한(기본 3번)에 닿으면 열지 않는다.
 * 다시 연 승인도 보통 승인처럼 실행클레임 · 검증부터 거친다.
 */
function 실패다시열기(token, { kind, refId, fingerprint, 최대 = 3, env = process.env, 상태파일, 지금 = Date.now() } = {}) {
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  let 결과;
  const r = 잠금안(판.상태경로, 보내기잠금ms, (s, 저장) => {
    const it = s.items[String(token)];
    if (!it) { 결과 = { ok: false, error: '없는 토큰이다' }; return; }
    if (it.kind !== kind || it.refId !== refId || it.fingerprint !== fingerprint) { 결과 = { ok: false, status: it.status, error: '(kind, refId, fingerprint)가 맞지 않는다' }; return; }
    if (it.status !== 'failed') { 결과 = { ok: false, status: it.status, error: `${it.status}는 다시 열지 않는다` }; return; }
    const 횟수 = Number(it.reopenCount) || 0;
    if (횟수 >= 최대) { 결과 = { ok: false, status: it.status, error: `다시 연 횟수 상한(${최대}번)에 닿았다` }; return; }
    it.status = 'approved';
    it.reopenCount = 횟수 + 1;
    it.reopenedAt = new Date(지금).toISOString();
    delete it.execId; delete it.execStartedAt; delete it.executedAt; delete it.nextRetryAt;
    저장();
    결과 = { ok: true, status: it.status, reopenCount: it.reopenCount, item: { ...it } };
  });
  if (r && r.busy) return { ok: false, busy: true, error: '액션 state 잠금을 잡지 못했다 — 잠시 뒤 다시' };
  return 결과;
}

// ── 워크스페이스 결정 반영(2026-12-07) ───────────────────────────────────────

const 결정값 = Object.freeze({ approve: 'approved', reject: 'rejected' });
const 외부잠금ms = 3_000;

/**
 * 워크스페이스 운영 승인함에서 내린 결정을 로컬 state에 멱등 반영한다(OS 잠금 안).
 *   같은 decisionId면 alreadyApplied · 지문이 다르면 FINGERPRINT_MISMATCH · pending이 아니면 NOT_PENDING(덮어쓰지 않는다)
 *   → { ok: true, status } · { ok: true, alreadyApplied: true, status } · { ok: false, skipped: true, reason } · { ok: false, busy: true }
 */
function 외부결정적용({ token, decision, fingerprint, decidedAt, decidedBy, decisionId, source = 'workspace', feedback } = {}, { env = process.env, 상태파일 } = {}) {
  if (!Object.hasOwn(결정값, String(decision))) return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  if (typeof token !== 'string' || !/^[0-9a-f]{10}$/.test(token)) return { ok: false, skipped: true, reason: 'NOT_FOUND' };
  if (typeof decisionId !== 'string' || !decisionId.trim()) return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  const 판 = 격리판정({ env, 상태파일, 쓰기: true });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  let 결과;
  // 잠금 파일을 열지 못하는 오류(EPERM · 잘못된 경로 등)도 예외로 던지지 않고 { ok: false, error }로 돌려준다(다음 동기화에 다시)
  let 잠금 = null;
  try {
    잠금 = OS잠금(잠금경로(판.상태경로), { 기다림ms: 외부잠금ms });
    if (잠금.busy) { 잠금 = null; return { ok: false, busy: true, error: '액션 state 잠금을 잡지 못했다 — 다음 동기화에 다시' }; }
    // 잠금 안에서 상태 파일을 단 한 번 읽고 그 결과만 쓴다 — 없거나(옮기는 중 · 일시 삭제) 못 읽으면 NOT_FOUND를 확정하지 않고 보류한다
    const 읽음 = 상태엄격읽기(판.상태경로);
    if (!읽음.ok) return 읽음.reason === 'STATE_MISSING' ? { ok: false, skipped: true, reason: 'STATE_MISSING' } : { ok: false, reason: 'READ_ERROR', error: 읽음.error };
    const s = 읽음.state;
    const 저장 = () => { 잠금.지키기(); 상태쓰기(판.상태경로, s); };
    (() => {
    const it = s.items[token];
    if (!it) { 결과 = { ok: false, skipped: true, reason: 'NOT_FOUND' }; return; }
    if (it.decisionId && it.decisionId === decisionId) { 결과 = { ok: true, alreadyApplied: true, status: it.status }; return; }
    if (it.fingerprint !== fingerprint && 워크스페이스지문(it) !== fingerprint) { 결과 = { ok: false, skipped: true, reason: 'FINGERPRINT_MISMATCH' }; return; }
    if (it.status !== 'pending') { 결과 = { ok: false, skipped: true, reason: 'NOT_PENDING', status: it.status }; return; }
    it.status = 결정값[decision];
    const 때 = Number.isFinite(Date.parse(decidedAt || '')) ? new Date(Date.parse(decidedAt)).toISOString() : new Date().toISOString();
    it.decidedAt = 때;
    it.decidedBy = String(decidedBy ?? '').slice(0, 80);
    it.decidedSource = String(source || 'workspace').slice(0, 40);
    it.decisionId = decisionId;
    // 12-14: 거절에 붙은 고칠 점 한 줄(승인함 「고칠 점」). 실행기가 다시 쓰기에 쓴다
    const 고칠점 = typeof feedback === 'string' ? 가리기(feedback.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim(), 600) : '';
    if (고칠점) it.feedback = 고칠점; else delete it.feedback;
    저장();
    결과 = { ok: true, status: it.status, kind: it.kind, refId: it.refId };
    })();
  } catch (e) {
    // 잠금 열기 · 저장 중 오류(EBUSY · EPERM) — 무엇도 확정하지 않고 보류한다
    let 글; try { 글 = 가리기(String(e?.message || e), 200); } catch { 글 = String(e?.code || '잠금 · 저장 오류'); }
    return { ok: false, error: String(글).slice(0, 200) };
  } finally { if (잠금) 잠금.풀기(); }
  return 결과;
}

module.exports = {
  채널들, 전달채널, 전달채널정보, 워크스페이스지문, 외부결정적용, 화면글최대,
  종류들, 중복상태들, 완료상태들, 콜백식, 발송유예ms, 발송복구창ms, 실행한도ms, 거절정리한도ms, 격리오류, 스키마오류, 상태스키마,
  기본상태경로, 로드때운영상태경로들, 운영기본상태경로들, 상태경로, 잠금경로, 꺼짐인가, 격리판정, 격리망검사, 발송환경, 무음경보판정,
  토큰풀기, 설정파일토큰, 기본설정파일들, 기본설정토큰, 지금토큰들, 시작토큰, 프로세스환경토큰들, 기본상태토큰검사, 액션항목인가,
  상태읽기, 상태엄격읽기, 상태쓰기, 가리기, 낡은발송정리, 만료복구, 대기있음, 버튼만들기, 보내기, 콜백수신,
  조회, 조회상태, 목록, 승인목록, 거절목록, 상태조회, 실행클레임, 거절클레임, 실행재시도, 실행완료, 실행이어받기, 실패다시열기,
};
