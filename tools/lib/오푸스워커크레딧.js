'use strict';
/**
 * 오푸스 워커의 무료 API 크레딧 3단계 정책(2026-12-06) — tools/오푸스워커.js(이 PC)와 tools/원격오푸스워커.js(일꾼 서버)가 함께 쓴다.
 *
 * 1단계  결제 수단 없음이 확인된 무료 키를 모두(만료 · 갱신이 이른 차례) 구독보다 먼저 쓴다(2026-12-09 유호님 지시 — 일수 제한 없이 남은 크레딧 전체 우선).
 *        --크레딧임박일 <0..31> 또는 SYNK_OPUS_CREDIT_EXPIRY_DAYS를 명시했을 때만 만료 · 갱신까지 그 일수 이하로 남은 키로 좁힌다(호환 필터).
 *        목록.워커임박일수는 더 이상 기본 정책을 좁히지 않는다.
 * 2단계  1단계 키가 없거나 다 쓰면 기존 구독 계정 고정 · 순환 흐름을 그대로 쓴다.
 * 3단계  구독 계정이 모두 막히면 나머지 무료 키(호환 필터로 1단계에서 빠진 키)로 이어서 끝낸다.
 *
 * 안전 경계(fail-closed)
 * - ~/SYNK_보안/클로드_키목록.json의 「키」 배열만 읽는다. 「한도키」(카드가 붙은 조직)와 한도USD가 있는 항목은 어떤 경우에도 쓰지 않는다.
 * - 항목마다 결제수단없음확인(YYYY-MM-DD · 확인유효일수(7~90, 기본 40) 안 · 미래 1일 초과 거부)과 키지문(키 값 SHA-256 앞 16자)이 맞아야 하고,
 *   결제수단있음: true · 워커제외: true면 뺀다. 키 값은 실행 직전에 파일에서 다시 읽고 지문을 다시 본다(후보 객체에 키 값을 담지 않는다).
 * - 선택 배열 「프로모소진키」(2026-12-09)는 카드가 붙어 있어도 Console에서 자동 충전 꺼짐 · 구매 잔액 $0을 확인한 조직의 만료 예정 프로모션 크레딧만 쓴다.
 *   자동충전꺼짐확인 · 구매잔액0확인(결제수단없음확인과 같은 날짜 규칙) · 만료일 · 한도USD · 한도시작이 모두 있어야 하고,
 *   사용 기록의 한도시작 뒤 누적 추정USD를 뺀 남은한도USD가 $1.00(최소 잔액 $0.50 + CLI 초과 여유 $0.50) 이상일 때만 쓰며, 실행마다 claude -p --max-budget-usd로 전달상한(남은한도 - $0.50)을 넘지 않게 한다.
 * - claude-fable-* 모델은 API 크레딧으로 돌리지 않는다.
 * - 실행은 initialize에서 apiProvider firstParty · apiKeySource ANTHROPIC_API_KEY · 권한 auto를 확인한 뒤에만 지시문을 보내고,
 *   system/init의 apiKeySource · permissionMode가 어긋나거나 rate_limit_event가 종량제(isUsingOverage)면 곧바로 끊는다.
 * - node --test 안이나 SYNK_CLAUDE_BIN이 있을 때는 SYNK_CLAUDE_KEYS를 주지 않으면 빈 목록이다(실제 ~/SYNK_보안을 읽지 않는다).
 *   node --test 안에서는 SYNK_CLAUDE_KEYS · SYNK_CLAUDE_KEY_STATE · SYNK_CLAUDE_KEY_LEDGER 세 경로가 모두 있어야 연다.
 * - 키 값은 어디에도 내지 않는다 — 오류 · 로그에는 가리기를 거친 글만 쓴다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const 클로드키 = require('./클로드키.js');

const 하루ms = 24 * 3600 * 1000;
// 기본 임박일수 — null은 제한 없음(유효한 무료 키 전체를 1단계로 먼저 쓴다, 2026-12-09).
const 기본임박일 = null;
const 기본확인유효일수 = 40;
// 「프로모소진키」의 남은 안전상한이 이보다 적으면 쓰지 않는다(장부 누락 · 반올림 여유).
const 프로모최소잔액USD = 0.5;
// CLI의 --max-budget-usd는 마지막 요청이 끝난 뒤에야 멈추므로 조금 넘길 수 있다 — 남은한도에서 이만큼 빼고 넘긴다(GA4).
// 그래서 진입 조건은 남은한도USD >= 프로모최소잔액USD + 프로모예산여유USD($1.00)다.
const 프로모예산여유USD = 0.5;
/** 「프로모소진키」 후보의 CLI 전달 상한 — 후보.전달상한USD, 없으면 남은한도USD에서 여유를 뺀 값. */
const 전달상한 = 후보 => (typeof 후보?.전달상한USD === 'number' && Number.isFinite(후보.전달상한USD)
  ? 후보.전달상한USD : Number((후보.남은한도USD - 프로모예산여유USD).toFixed(4)));
const 확인주소 = 'https://api.anthropic.com/v1/messages';
const 확인본문 = Object.freeze({ model: 'claude-haiku-5-5', max_tokens: 1, messages: [{ role: 'user', content: '.' }] });
const 크레딧모드들 = new Set(['auto', 'only', 'fallback', 'off']);
// Claude가 켜져 답할 때까지 기다리는 한도. 정말 멈춘 것만 끊는다 — 붐비는 이 PC에서는 켜지는 데만 8초에서 90초 넘게 걸려(12-25 실측),
// 옛 20초는 멀쩡한 계정을 「확인 못 함」으로 버리고 예약을 실패로 끝냈다. 로그인 확인, 로그인 갱신, 원격 일꾼도 이 값을 쓴다.
const 제어대기ms = 180_000;
// fable · FABLE · fable[1m] · fable-… · claude-fable-5-2 같은 별칭을 모두 Fable로 본다(사전 인자 검사에서 막는다).
const 페이블인가 = model => { const s = String(model || '').trim(); return /^(?:claude-fable-|fable(?:$|\[|:|-))/i.test(s); };
// 키 목록 항목 이름에 키 원문이 들어간 꼴 — 후보에서 빼고 어디에도 그대로 내지 않는다.
const 키원문꼴 = /sk-ant-/i;
const 표식파일이름 = '.synk-opus-credit-dir';
const 넘길플래그맞음 = (a, f) => a === f || a.startsWith(`${f}=`);

/**
 * -- 뒤 인자 가운데 크레딧 실행에서 Fable로 새어 나갈 수 있는 것 — { 예비모델: 값 | null, 예비모델있음, 에이전트 }.
 * --fallback-model은 본 모델이 과부하일 때 다른 모델로 넘어가고, --agents는 하위 에이전트 정의(model: fable 포함)를 통째로 넘기며,
 * --agent는 프로젝트 · 사용자 에이전트 정의(model: fable일 수 있다)로 본 세션을 돌린다.
 */
function 크레딧넘길걸림(넘길 = []) {
  let 예비모델 = null, 예비모델있음 = false, 에이전트 = false, 예산틀림 = false;
  for (let i = 0; i < 넘길.length; i++) {
    const a = String(넘길[i]);
    // bare --에서 멈추지 않는다(r2 GA1 · GA8) — 앞 옵션의 값으로 `--`가 쓰인 뒤(예: --append-system-prompt -- --max-budget-usd 50)
    // 따라오는 플래그까지 놓치지 않고 끝까지 검사한다. 프로모 예산은 크레딧인자가 부른 쪽 인자 앞에 건다.
    if (넘길플래그맞음(a, '--max-budget-usd')) {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : 넘길[i + 1];
      if (!a.includes('=')) i++;
      if (예산센트(v) == null) 예산틀림 = true;
    } else if (넘길플래그맞음(a, '--fallback-model')) {
      예비모델있음 = true;
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : 넘길[i + 1];
      if (!a.includes('=')) i++;
      if (예비모델 == null || 페이블인가(v)) 예비모델 = v == null ? '' : String(v);
    } else if (넘길플래그맞음(a, '--agents') || 넘길플래그맞음(a, '--agent')) 에이전트 = true;
  }
  return { 예비모델, 예비모델있음, 에이전트, 예산틀림 };
}

/**
 * 양수 달러 값(글 또는 유한한 수)을 센트 정수(내림)로 바꾼다 — 부동소수점 곱셈 반올림과 +1e-9 올림을 없앤다(r2 GA2 · GA11).
 * 0.01 USD(1센트) 미만이거나 형식이 틀리거나 안전 정수 범위 밖이면 null.
 */
function 예산센트(v) {
  let s;
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 0.01 || v > 9e13) return null;
    s = String(v);
  } else {
    s = v == null ? '' : String(v).trim();
  }
  if (!/^\d+(?:\.\d+)?$|^\.\d+$/.test(s)) return null;
  const [정수글 = '0', 소수글 = ''] = s.split('.');
  const 정수 = Number(정수글 || '0');
  const 소수 = Number((소수글 + '00').slice(0, 2));
  const 센트 = 정수 * 100 + 소수;
  return Number.isSafeInteger(센트) && 센트 >= 1 ? 센트 : null;
}

const 센트글 = 센트 => `${Math.floor(센트 / 100)}.${String(센트 % 100).padStart(2, '0')}`;

/** --max-budget-usd 값 — 0.01 이상의 유한한 수면 그 수, 아니면 null(0.01 밑을 받으면 소수 둘째 자리로 올려 호출자 예산을 키우게 된다 · GA7 · r2 GA2/GA11). */
function 예산값(v) {
  if (예산센트(v) == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0.01 ? n : null;
}

/** 크레딧 실행이 거부할 -- 뒤 인자 까닭(없으면 null) — --fallback-model(모델과 상관없이) · --agents · --agent · 0 이하이거나 수가 아닌 --max-budget-usd. */
function 크레딧넘길까닭(넘길 = []) {
  const g = 크레딧넘길걸림(넘길);
  if (g.에이전트) return '--agents · --agent(에이전트 정의)는 API 크레딧 실행에 넘기지 않는다';
  if (g.예산틀림) return '--max-budget-usd 값은 0.01 이상이어야 한다';
  if (g.예비모델있음) return `--fallback-model${페이블인가(g.예비모델) ? '(Fable)' : ''}은 API 크레딧 실행에 넘기지 않는다`;
  return null;
}

/** 시험 안인가 — 부른 쪽이 넘긴 env와 이 프로세스의 env를 모두 본다(원격 시험은 env를 따로 만들어 넘긴다). */
const 시험안 = env => Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT);

/** 키 목록 · 상태 · 사용 기록 경로 — 크레딧 풀을 열 수 없으면 null(시험 격리 · fail-closed). */
function 크레딧경로(env = process.env) {
  const 목록 = env.SYNK_CLAUDE_KEYS, 상태 = env.SYNK_CLAUDE_KEY_STATE, 기록 = env.SYNK_CLAUDE_KEY_LEDGER;
  if (시험안(env)) return 목록 && 상태 && 기록 ? { 목록경로: path.resolve(목록), 상태경로: path.resolve(상태), 기록경로: path.resolve(기록) } : null;
  if (env.SYNK_CLAUDE_BIN && !목록) return null;
  const 폴더 = path.join(os.homedir(), 'SYNK_보안');
  return {
    목록경로: path.resolve(목록 || path.join(폴더, '클로드_키목록.json')),
    상태경로: path.resolve(상태 || path.join(폴더, '클로드_키상태.json')),
    기록경로: path.resolve(기록 || path.join(폴더, '클로드_사용기록.jsonl')),
  };
}

/** sk-ant-… 원문과 넘긴 값을 모두 [REDACTED]로 바꾼다. */
function 가리기(글, 값들 = []) {
  let s = String(글 ?? '');
  for (const v of 값들) if (v) s = s.split(v).join('[REDACTED]');
  return s.replace(/sk-ant-[A-Za-z0-9_-]+/g, '[REDACTED]');
}

/** 키 값의 SHA-256 앞 16자(소문자 hex). */
const 키지문계산 = 값 => crypto.createHash('sha256').update(String(값)).digest('hex').slice(0, 16);

const 날짜꼴 = 값 => {
  if (typeof 값 !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(값)) return false;
  const t = Date.parse(`${값}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === 값;
};
const kst오늘 = 지금 => new Date(new Date(지금).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const 날차 = (뒤, 앞) => Math.round((Date.parse(`${뒤}T00:00:00Z`) - Date.parse(`${앞}T00:00:00Z`)) / 하루ms);

/** 목록의 확인유효일수 — 7~90 정수면 그 값, 아니면 40(tools/lib/만료계정점검.js · 오픈AI키.mjs와 같은 규칙). */
function 확인유효일수읽기(목록) {
  const v = 목록?.확인유효일수;
  return Number.isInteger(v) && v >= 7 && v <= 90 ? v : 기본확인유효일수;
}

/**
 * 목록의 워커임박일수 — 2026-12-09부터 기본 정책을 좁히지 않는다. 필드가 남아 있어도 늘 기본임박일(null · 제한 없음)을 돌려준다.
 * (옛 호출자 호환을 위해 이름만 남긴다. 좁히려면 --크레딧임박일 또는 SYNK_OPUS_CREDIT_EXPIRY_DAYS를 명시한다.)
 */
function 목록임박일수읽기() {
  return 기본임박일;
}

/** 만료일(YYYY-MM-DD)은 그날까지 쓰고 다음 날 0시(이 PC 시간대)부터 뺀다 — 클로드키.js와 같다. 틀린 꼴이면 undefined. */
function 만료시각(만료일) {
  if (만료일 == null) return null;
  const 맞음 = typeof 만료일 === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(만료일);
  const 날 = 맞음 && new Date(+맞음[1], +맞음[2] - 1, +맞음[3]);
  if (!날 || 날.getMonth() !== +맞음[2] - 1 || 날.getDate() !== +맞음[3]) return undefined;
  return new Date(날.getFullYear(), 날.getMonth(), 날.getDate() + 1);
}

function JSON읽기(파일, 없을때) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); }
  catch (e) { if (e.code === 'ENOENT') return 없을때; throw e; }
}

function JSON쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(임시, `${JSON.stringify(값, null, 2)}\n`, { mode: 0o600 });
    클로드키.바꿔넣기(임시, 파일); // Windows의 잠깐 EPERM · EACCES · EBUSY는 1초 안에서 다시 한다
  } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없다 */ } throw e; }
}

/** 키 파일에서 값을 읽어 지문까지 맞을 때만 준다(아니면 null). 값은 부른 프로세스 안에서만 쓴다. */
function 키값읽기(후보) {
  let 값;
  try { 값 = fs.readFileSync(후보.키파일, 'utf8').replace(/^﻿/, '').trim(); } catch { return null; }
  if (!/^sk-ant-[A-Za-z0-9_-]+$/.test(값)) return null;
  return 키지문계산(값) === 후보.지문 ? 값 : null;
}

/**
 * 사용 기록(JSONL)을 읽는다 — { 줄들 } 또는 { 까닭 }. 파일이 없으면 빈 기록, 읽지 못하거나 비지 않은 줄이 깨졌으면 까닭(fail-closed).
 */
function 사용기록읽기(기록경로) {
  let 글;
  try { 글 = fs.readFileSync(기록경로, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { 줄들: [] } : { 까닭: '사용 기록을 읽지 못했다' }; }
  const 줄들 = [];
  for (const l of 글.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    let o;
    try { o = JSON.parse(l); } catch { return { 까닭: '사용 기록 형식이 깨졌다' }; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { 까닭: '사용 기록 형식이 깨졌다' };
    줄들.push(o);
  }
  return { 줄들 };
}

/**
 * 그 키의 한도시작 뒤 누적 추정USD — { 합USD, 미확인비용 }.
 * 행에 키지문이 적혀 있으면 지문이 일치하는 줄만 센다(같은 이름으로 새 키를 교체했을 때 옛 키 지문 이력이 새 키를 막지 않게 · r2 GA4).
 * 키지문이 없는 옛 장부 줄은 키이름이 같은 줄을 센다(이름을 바꿔도 키지문이 있는 새 줄은 놓치지 않는다 · GA1).
 * 유한한 0 이상 수만 더하고, claude -p 실행 줄(출처 claude-p)에 미정산 예약(진행중: true · 실행ID)이나 비용 없음(null)이 남으면 미확인비용(GA5 · r2 GA10).
 */
function 프로모누적USD(줄들, 이름, 지문, 시작Ms) {
  let 합USD = 0, 미확인비용 = false;
  const 찾을지문 = typeof 지문 === 'string' && 지문 ? 지문.toLowerCase() : null;
  const 미정산 = new Set();
  const 정산됨 = new Set();
  for (const o of 줄들) {
    const 줄지문 = typeof o.키지문 === 'string' && o.키지문.trim() ? o.키지문.trim().toLowerCase() : null;
    if (줄지문) {
      if (!찾을지문 || 줄지문 !== 찾을지문) continue;
    } else if (o.키이름 !== 이름) continue;
    const t = Date.parse(o.시각);
    if (!(Number.isFinite(t) && t >= 시작Ms)) continue;
    const id = typeof o.실행ID === 'string' && o.실행ID.trim() ? o.실행ID.trim() : null;
    const v = o.추정USD;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      if (v > 0) 합USD += v;
      if (id && o.출처 === 'claude-p' && o.진행중 !== true) { 정산됨.add(id); 미정산.delete(id); }
    } else if (o.출처 === 'claude-p') {
      if (id && o.진행중 === true) {
        if (!정산됨.has(id)) 미정산.add(id);
      } else {
        미확인비용 = true;
      }
    }
  }
  if (미정산.size > 0) 미확인비용 = true;
  return { 합USD, 미확인비용 };
}

/**
 * 소진 · 키오류 표시로 지금 쓰지 않는 까닭(쓸 수 있으면 null) — 클로드키.js 뺄까닭과 같은 표시를 읽는다.
 * 표시에 키지문이 적혀 있는데 지금 키의 지문(현재지문)과 다르면 교체 전 옛 키의 낡은 표시다 — 새 키를 막지 않는다.
 */
function 표시까닭(표시, 지금, 현재지문 = null) {
  if (!표시 || typeof 표시 !== 'object') return null;
  if (typeof 표시.키지문 === 'string' && 표시.키지문 && 현재지문 && 표시.키지문.toLowerCase() !== String(현재지문).toLowerCase()) return null;
  if (표시.상태 === '키오류') return '키오류 표시';
  if (!(표시.풀림 && new Date(표시.풀림) <= 지금)) return '소진 표시';
  return null;
}

/**
 * 「한도키」(카드가 붙은 조직) 묶음을 엄격히 읽는다 — { 틀림: 까닭 | null, 이름들, 파일들, 지문들 }.
 * 원소마다 비어 있지 않은 글 이름 · 키파일이 있어야 하고, 키지문이 적혀 있으면 16자리 16진수, 없으면 키파일에서 sk-ant-… 키를 읽어 지문을 셀 수 있어야 한다.
 * 하나라도 어긋나면 어느 키가 카드 조직 키인지 확신할 수 없다 — 틀림을 채워 부르는 쪽이 풀 전체를 닫게 한다(fail-closed).
 * 경로열쇠는 Windows에서 대소문자를 접은 절대 경로다. tools/lib/만료계정점검.js도 같은 함수를 쓴다.
 */
function 한도키묶음읽기(목록, 목록폴더) {
  const 이름들 = new Set(), 파일들 = new Set(), 지문들 = new Set();
  const 틀림 = 까닭 => ({ 틀림: 까닭, 이름들: new Set(), 파일들: new Set(), 지문들: new Set() });
  const 경로열쇠 = 파일 => { const p = path.resolve(목록폴더, 파일); return process.platform === 'win32' ? p.toLowerCase() : p; };
  if (목록?.한도키 == null) return { 틀림: null, 이름들, 파일들, 지문들 };
  if (!Array.isArray(목록.한도키)) return 틀림('키 목록의 「한도키」 형식이 틀렸다');
  for (const x of 목록.한도키) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return 틀림('키 목록의 「한도키」 형식이 틀렸다');
    if (typeof x.이름 !== 'string' || !x.이름.trim()) return 틀림('키 목록의 「한도키」 항목에 이름이 없다');
    if (typeof x.키파일 !== 'string' || !x.키파일.trim()) return 틀림('키 목록의 「한도키」 항목에 키파일이 없다');
    const 적힌 = x.키지문 == null ? null : x.키지문;
    if (적힌 !== null && !(typeof 적힌 === 'string' && /^[0-9a-f]{16}$/i.test(적힌.trim()))) return 틀림('키 목록의 「한도키」 키지문 꼴이 틀렸다');
    let 파일지문 = null;
    try {
      const 값 = fs.readFileSync(path.resolve(목록폴더, x.키파일), 'utf8').replace(/^\uFEFF/, '').trim();
      if (/^sk-ant-[A-Za-z0-9_-]+$/.test(값)) 파일지문 = 키지문계산(값);
    } catch { /* 아래에서 적힌 지문으로만 막는다 */ }
    if (적힌 === null && !파일지문) return 틀림('키 목록의 「한도키」 키파일을 읽지 못해 카드 키를 알아볼 수 없다');
    이름들.add(x.이름);
    파일들.add(경로열쇠(x.키파일));
    if (적힌 !== null) 지문들.add(적힌.trim().toLowerCase());
    if (파일지문) 지문들.add(파일지문);
  }
  return { 틀림: null, 이름들, 파일들, 지문들 };
}

/**
 * 무료 키 후보 — { 사용, 경로, 임박: [후보], 나머지: [후보], 건너뜀: [{ 이름, 까닭 }], 확인유효일수, 임박일수, 까닭 }.
 * 후보: { 이름, 키파일, 지문, 갱신일, 만료일, 끝(Date|null), 남은일(수|null), 결제수단없음확인 } — 키 값은 담지 않는다.
 * 「프로모소진키」 후보는 { 프로모소진: true, 한도USD, 남은한도USD }를 더 담는다(장부의 한도시작 뒤 누적 추정USD를 뺀 값).
 * 끝은 다음 갱신일과 만료 가운데 이른 쪽이다. 임박일수가 null(기본 · 제한 없음)이면 유효한 키 전체가 임박이고 나머지는 []다.
 * 임박일수를 명시하면(0~31) 남은일 ≤ 임박일수면 임박, 아니면(모르면 포함) 나머지. 각 묶음은 끝이 이른 차례(모르면 뒤, 같으면 목록 차례).
 */
function 무료키후보조회(env = process.env, { 지금 = new Date(), 임박일수 = undefined, 경로 = undefined } = {}) {
  // 명시한 0~31 정수만 호환 필터로 쓴다. 그 밖(undefined · null)은 제한 없음(null)이다 — 목록.워커임박일수는 보지 않는다.
  const 기준임박일 = 임박일수 == null ? 기본임박일 : 임박일수;
  const 빈 = 까닭 => ({ 사용: false, 경로: null, 임박: [], 나머지: [], 건너뜀: [], 확인유효일수: 기본확인유효일수, 임박일수: 기준임박일, 까닭 });
  const 자리 = 경로 === undefined ? 크레딧경로(env) : 경로;
  if (!자리) return 빈(시험안(env) ? '시험 중이라 키 목록 경로(세 개)를 받지 못했다' : '시험용 claude라 키 목록을 읽지 않는다');
  let 목록, 상태;
  try { 목록 = JSON읽기(자리.목록경로, null); } catch { return { ...빈('키 목록을 읽지 못했다'), 경로: 자리 }; }
  if (!목록 || !Array.isArray(목록.키)) return { ...빈(목록 ? '키 목록에 「키」 배열이 없다' : '키 목록이 없다'), 경로: 자리 };
  const 유효일수 = 확인유효일수읽기(목록);
  try { 상태 = JSON읽기(자리.상태경로, {}) || {}; } catch { return { ...빈('키 상태 파일을 읽지 못했다'), 경로: 자리, 확인유효일수: 유효일수, 임박일수: 기준임박일 }; }
  const 오늘 = kst오늘(지금);
  const 목록폴더 = path.dirname(자리.목록경로);
  const 경로열쇠 = 파일 => { const p = path.resolve(목록폴더, 파일); return process.platform === 'win32' ? p.toLowerCase() : p; };
  // 「한도키」 꼴이 하나라도 틀렸거나(이름 · 키파일 없음 · 키지문 꼴 틀림 · 지문 없이 키파일을 읽지 못함) 무엇이 카드 조직 키인지 확신할 수 없으면 풀 전체를 쓰지 않는다(fail-closed).
  // 한도키(카드가 붙은 조직)와 같은 키 파일이나 같은 키 값을 다른 이름으로 「키」에 넣어도 쓰지 않는다 — 파일 경로와 지문(적힌 값과 실제 파일에서 계산한 값)을 함께 모은다.
  const 한도 = 한도키묶음읽기(목록, 목록폴더);
  if (한도.틀림) return { ...빈(한도.틀림), 경로: 자리, 확인유효일수: 유효일수, 임박일수: 기준임박일 };
  const { 이름들: 한도키이름, 파일들: 한도키파일, 지문들: 한도키지문 } = 한도;
  if (목록.프로모소진키 != null && !Array.isArray(목록.프로모소진키)) return { ...빈('키 목록의 「프로모소진키」 형식이 틀렸다'), 경로: 자리, 확인유효일수: 유효일수, 임박일수: 기준임박일 };
  const 건너뜀 = [], 좋은 = [];
  // 이름이 겹치는 항목은 첫째까지 모두 뺀다 — 같은키항목(표시 · 재확인)이 어느 쪽인지 모르는 이름을 쓰지 않게 한다.
  const 항목이름 = (항목, 순번) => (typeof 항목?.이름 === 'string' && 항목.이름.trim() ? 항목.이름 : `${순번 + 1}번`);
  const 이름수 = new Map();
  목록.키.forEach((항목, 순번) => { if (항목 && typeof 항목 === 'object') { const n = 항목이름(항목, 순번); 이름수.set(n, (이름수.get(n) || 0) + 1); } });
  // 「프로모소진키」도 같은 이름 칸에서 센다 — 「키」와 이름이 겹치면 양쪽 다 뺀다.
  const 프로모들 = 목록.프로모소진키 ?? [];
  프로모들.forEach(항목 => { if (항목 && typeof 항목 === 'object' && typeof 항목.이름 === 'string' && 항목.이름.trim()) 이름수.set(항목.이름, (이름수.get(항목.이름) || 0) + 1); });
  // 「프로모소진키」의 키 파일과 키지문(적힌 값 + 실제 파일에서 계산한 값)을 미리 센다(GA1) — 같은 키를 「키」에 다른 이름으로 넣어
  // 프로모 장부 누적 상한을 비껴가지 못하게 그 「키」 항목을 빼고, 프로모소진키끼리 같은 파일 · 지문이 겹치면 양쪽 다 뺀다.
  const 프로모파일 = new Map(), 프로모지문 = new Map();
  const 프로모키들 = 프로모들.map(항목 => {
    const 파일 = 항목 && typeof 항목 === 'object' && typeof 항목.키파일 === 'string' && 항목.키파일.trim() ? 경로열쇠(항목.키파일) : null;
    const 지문들 = new Set();
    if (항목 && typeof 항목 === 'object' && typeof 항목.키지문 === 'string' && 항목.키지문.trim()) 지문들.add(항목.키지문.trim().toLowerCase());
    if (파일) {
      try {
        const 값 = fs.readFileSync(path.resolve(목록폴더, 항목.키파일), 'utf8').replace(/^\uFEFF/, '').trim();
        if (/^sk-ant-[A-Za-z0-9_-]+$/.test(값)) 지문들.add(키지문계산(값));
      } catch { /* 읽지 못하면 적힌 지문만 센다 */ }
      프로모파일.set(파일, (프로모파일.get(파일) || 0) + 1);
    }
    for (const x of 지문들) 프로모지문.set(x, (프로모지문.get(x) || 0) + 1);
    return { 파일, 지문들 };
  });
  목록.키.forEach((항목, 순번) => {
    const 이름 = 항목이름(항목, 순번);
    const 뺌 = 까닭 => 건너뜀.push({ 이름: 가리기(이름), 까닭 });
    if (!항목 || typeof 항목 !== 'object') return 뺌('항목 꼴이 틀렸다');
    if (키원문꼴.test(이름)) return 뺌('이름에 API 키 원문이 들어 있다');
    if ((이름수.get(이름) || 0) > 1) return 뺌('이름이 겹친다');
    if (한도키이름.has(이름)) return 뺌('한도키와 이름이 겹친다');
    if (typeof 항목.키파일 === 'string' && 항목.키파일 && 한도키파일.has(경로열쇠(항목.키파일))) return 뺌('한도키와 키 파일이 겹친다');
    if (typeof 항목.키지문 === 'string' && 한도키지문.has(항목.키지문.trim().toLowerCase())) return 뺌('한도키와 키 값(지문)이 겹친다');
    if ((typeof 항목.키파일 === 'string' && 항목.키파일 && 프로모파일.has(경로열쇠(항목.키파일)))
      || (typeof 항목.키지문 === 'string' && 프로모지문.has(항목.키지문.trim().toLowerCase()))) return 뺌('프로모소진키와 키 파일/지문이 겹친다');
    if (항목.한도USD != null) return 뺌('한도USD가 있는 키(카드가 붙은 조직)');
    if (항목.결제수단있음 === true) return 뺌('결제수단있음');
    if (항목.워커제외 === true) return 뺌('워커제외');
    if (typeof 항목.키파일 !== 'string' || !항목.키파일) return 뺌('키파일 없음');
    if (!날짜꼴(항목.결제수단없음확인)) return 뺌('결제수단없음확인 날짜 없음');
    const 경과 = 날차(오늘, 항목.결제수단없음확인);
    if (경과 < -1) return 뺌('결제수단없음확인이 미래 날짜');
    if (경과 >= 유효일수) return 뺌(`결제수단없음확인 ${유효일수}일 지남`);
    if (typeof 항목.키지문 !== 'string' || !/^[0-9a-f]{16}$/i.test(항목.키지문)) return 뺌('키지문 없음');
    const 갱신일 = 항목.갱신일 ?? null;
    if (갱신일 !== null && !(Number.isInteger(갱신일) && 갱신일 >= 1 && 갱신일 <= 31)) return 뺌('갱신일 꼴이 틀렸다');
    const 만료 = 만료시각(항목.만료일 ?? null);
    if (만료 === undefined) return 뺌('만료일 꼴이 틀렸다');
    if (만료 && 지금 >= 만료) return 뺌('만료');
    const 까닭 = 표시까닭(상태[이름], 지금, 항목.키지문);
    if (까닭) return 뺌(까닭);
    const 후보 = { 이름, 키파일: path.resolve(목록폴더, 항목.키파일), 지문: 항목.키지문.toLowerCase(), 갱신일,
      만료일: 항목.만료일 ?? null, 결제수단없음확인: 항목.결제수단없음확인, 순번 };
    const 읽은값 = 키값읽기(후보);
    if (!읽은값) return 뺌('키 파일이 없거나 키지문이 맞지 않는다');
    if (한도키지문.has(키지문계산(읽은값))) return 뺌('한도키와 키 값(지문)이 겹친다');
    if (프로모지문.has(키지문계산(읽은값))) return 뺌('프로모소진키와 키 파일/지문이 겹친다');
    const 다음 = 클로드키.다음갱신(갱신일, 지금);
    const 끝값 = Math.min(다음?.getTime() ?? Infinity, 만료?.getTime() ?? Infinity);
    후보.끝 = Number.isFinite(끝값) ? new Date(끝값) : null;
    후보.남은일 = 후보.끝 ? (후보.끝.getTime() - 지금.getTime()) / 하루ms : null;
    좋은.push(후보);
  });
  // 「프로모소진키」 — 카드는 붙어 있지만 Console에서 자동 충전 꺼짐 · 구매 잔액 0을 확인한 조직의 만료 예정 프로모션 크레딧.
  // Console 확인 · 로컬 장부 누적 상한 · claude -p --max-budget-usd 세 겹으로 막는다. 하나라도 어긋나면 그 항목만 뺀다(fail-closed).
  let 기록 = null;
  프로모들.forEach((항목, i) => {
    const 이름 = 항목 && typeof 항목 === 'object' && typeof 항목.이름 === 'string' && 항목.이름.trim() ? 항목.이름 : `프로모 ${i + 1}번`;
    const 뺌 = 까닭 => 건너뜀.push({ 이름: 가리기(이름), 까닭: `프로모소진키 ${까닭}` });
    if (!항목 || typeof 항목 !== 'object' || Array.isArray(항목)) return 뺌('항목 꼴이 틀렸다');
    if (typeof 항목.이름 !== 'string' || !항목.이름.trim()) return 뺌('이름 없음');
    if (키원문꼴.test(이름)) return 뺌('이름에 API 키 원문이 들어 있다');
    if ((이름수.get(이름) || 0) > 1) return 뺌('이름이 겹친다');
    if (한도키이름.has(이름)) return 뺌('한도키와 이름이 겹친다');
    if (typeof 항목.키파일 === 'string' && 항목.키파일 && 한도키파일.has(경로열쇠(항목.키파일))) return 뺌('한도키와 키 파일이 겹친다');
    if (typeof 항목.키지문 === 'string' && 한도키지문.has(항목.키지문.trim().toLowerCase())) return 뺌('한도키와 키 값(지문)이 겹친다');
    const 내것 = 프로모키들[i];
    if ((내것.파일 && 프로모파일.get(내것.파일) > 1) || [...내것.지문들].some(x => 프로모지문.get(x) > 1)) return 뺌('서로 키 파일/지문이 겹친다');
    if (항목.워커제외 === true) return 뺌('워커제외');
    if (typeof 항목.키파일 !== 'string' || !항목.키파일.trim()) return 뺌('키파일 없음');
    if (typeof 항목.키지문 !== 'string' || !/^[0-9a-f]{16}$/i.test(항목.키지문)) return 뺌('키지문 없음');
    for (const 칸 of ['자동충전꺼짐확인', '구매잔액0확인']) {
      if (!날짜꼴(항목[칸])) return 뺌(`${칸} 날짜 없음`);
      const 경과 = 날차(오늘, 항목[칸]);
      if (경과 < -1) return 뺌(`${칸}이 미래 날짜`);
      if (경과 >= 유효일수) return 뺌(`${칸} ${유효일수}일 지남`);
    }
    if (!날짜꼴(항목.만료일)) return 뺌('만료일 없음');
    const 만료 = 만료시각(항목.만료일);
    if (!만료) return 뺌('만료일 꼴이 틀렸다');
    if (지금 >= 만료) return 뺌('만료');
    const 한도USD = 항목.한도USD;
    if (!(typeof 한도USD === 'number' && Number.isFinite(한도USD) && 한도USD > 0)) return 뺌('한도USD 없음');
    const 시작Ms = typeof 항목.한도시작 === 'string' ? Date.parse(항목.한도시작) : NaN;
    if (!Number.isFinite(시작Ms)) return 뺌('한도시작 없음');
    // 미래 한도시작은 그 사이의 사용을 장부 누적에서 빼 버린다(GA6).
    if (시작Ms > 지금.getTime()) return 뺌('한도시작이 미래 시각');
    const 까닭 = 표시까닭(상태[이름], 지금, 항목.키지문);
    if (까닭) return 뺌(까닭);
    const 후보 = { 이름, 키파일: path.resolve(목록폴더, 항목.키파일), 지문: 항목.키지문.toLowerCase(), 갱신일: null, 만료일: 항목.만료일,
      결제수단없음확인: null, 자동충전꺼짐확인: 항목.자동충전꺼짐확인, 구매잔액0확인: 항목.구매잔액0확인, 순번: 목록.키.length + i };
    const 읽은값 = 키값읽기(후보);
    if (!읽은값) return 뺌('키 파일이 없거나 키지문이 맞지 않는다');
    if (한도키지문.has(키지문계산(읽은값))) return 뺌('한도키와 키 값(지문)이 겹친다');
    if (!기록) 기록 = 사용기록읽기(자리.기록경로);
    if (기록.까닭) return 뺌(기록.까닭);
    const 누적 = 프로모누적USD(기록.줄들, 이름, 후보.지문, 시작Ms);
    if (누적.미확인비용) return 뺌('비용 미확인 실행 이력이 있어 안전상한을 알 수 없다');
    const 남은한도USD = Number((한도USD - 누적.합USD).toFixed(4));
    if (!(남은한도USD >= 프로모최소잔액USD + 프로모예산여유USD)) return 뺌(`안전상한 도달(남은 $${Math.max(0, 남은한도USD).toFixed(2)})`);
    후보.끝 = 만료;
    후보.남은일 = (만료.getTime() - 지금.getTime()) / 하루ms;
    // 남은한도USD는 실제 남은 한도, 전달상한USD는 CLI 초과분 여유를 뺀 --max-budget-usd 값이다(GA4).
    Object.assign(후보, { 프로모소진: true, 한도USD, 남은한도USD, 전달상한USD: Number((남은한도USD - 프로모예산여유USD).toFixed(4)) });
    좋은.push(후보);
  });
  좋은.sort((a, b) => ((a.끝?.getTime() ?? Infinity) - (b.끝?.getTime() ?? Infinity)) || (a.순번 - b.순번));
  const 임박 = 기준임박일 == null ? 좋은.slice() : 좋은.filter(k => k.남은일 != null && k.남은일 <= 기준임박일);
  const 나머지 = 좋은.filter(k => !임박.includes(k));
  return { 사용: true, 경로: 자리, 임박, 나머지, 건너뜀, 확인유효일수: 유효일수, 임박일수: 기준임박일, 까닭: null };
}

/**
 * 목록의 그 이름 항목이 지금도 후보와 같은 키인가 — 등록 키지문과 키 파일의 실제 지문이 모두 후보.지문과 같을 때만 그 항목을 준다(아니면 null).
 * 이름이 없는 항목은 무료키후보조회와 같이 「n번」으로 부른다. 이름이 겹치면 어느 쪽인지 모르니 null이다.
 */
function 같은키항목(목록, 후보, 목록경로) {
  if (!목록 || !Array.isArray(목록.키) || !후보?.이름 || !후보.지문) return null;
  if (목록.프로모소진키 != null && !Array.isArray(목록.프로모소진키)) return null;
  const 맞는 = [
    ...목록.키.filter((x, i) => x && typeof x === 'object'
      && (typeof x.이름 === 'string' && x.이름.trim() ? x.이름 : `${i + 1}번`) === 후보.이름),
    ...(목록.프로모소진키 || []).filter(x => x && typeof x === 'object' && typeof x.이름 === 'string' && x.이름.trim() && x.이름 === 후보.이름),
  ];
  if (맞는.length !== 1) return null;
  const 항목 = 맞는[0];
  if (typeof 항목.키지문 !== 'string' || 항목.키지문.trim().toLowerCase() !== 후보.지문) return null;
  if (typeof 항목.키파일 !== 'string' || !항목.키파일) return null;
  const 키파일 = path.resolve(path.dirname(목록경로), 항목.키파일);
  return 키값읽기({ 키파일, 지문: 후보.지문 }) ? 항목 : null;
}

/**
 * 표시를 남긴다 — 소진은 갱신일까지(모르면 하루), 키오류는 http 401. 클로드키.js와 같은 꼴이다.
 * 상태 파일 옆의 OS 잠금(<상태>.lock.sqlite)을 쥔 채 읽고-고치고-쓴다(다른 워커가 같은 때 남긴 표시를 덮지 않는다 · 바쁘면 쓰지 않고 false).
 * 잠금 안에서 목록을 다시 읽어, 그 이름의 등록 키지문과 키 파일의 실제 지문이 모두 후보.지문과 같을 때만 적는다
 * — 그 사이 새 키로 바꿨으면 옛 키의 늦은 401 · 소진을 새 키에 적지 않는다.
 */
function 키표시(후보, 종류, 경로, { 지금 = new Date() } = {}) {
  if (!경로 || !후보?.이름) return false;
  let 잠금;
  // 클로드키.js와 같은 잠금 함수(<상태>.lock.sqlite · 5초 기한 안 다시 시도)를 쓴다 — 소진표시 · 풀기 · 보내기의 표시와 서로 덮지 않는다.
  try { 잠금 = 클로드키.상태잠금(경로.상태경로); } catch { return false; }
  if (!잠금) return false;
  try {
    const 목록 = JSON읽기(경로.목록경로, null);
    const 항목 = 같은키항목(목록, 후보, 경로.목록경로);
    if (!항목) return false;
    const 상태 = JSON읽기(경로.상태경로, {}) || {};
    if (typeof 상태 !== 'object' || Array.isArray(상태)) return false;
    // 「프로모소진키」는 갱신이 없다 — 갱신일이 적혀 있어도 무시하고 소진이면 만료일까지(적어도 내일까지) 다시 시도하지 않는다(GA8).
    const 프로모임 = Array.isArray(목록.프로모소진키) && 목록.프로모소진키.includes(항목);
    let 다음;
    if (프로모임) {
      const 프로모만료 = 만료시각(항목.만료일 ?? null);
      다음 = new Date(Math.max(프로모만료 ? 프로모만료.getTime() : 0, 지금.getTime() + 하루ms));
    } else {
      // 풀림은 잠금 안에서 다시 읽은 목록의 지금 갱신일로 센다(후보를 뽑은 뒤 갱신일을 고쳤을 수 있다).
      const 갱신일 = Number.isInteger(항목.갱신일) && 항목.갱신일 >= 1 && 항목.갱신일 <= 31 ? 항목.갱신일 : null;
      다음 = 클로드키.다음갱신(갱신일, 지금);
    }
    // 키지문을 함께 적는다 — 키를 바꾼 뒤에는 표시까닭 · 클로드키.js 뺄까닭이 이 표시를 옛 키의 것으로 보고 무시한다.
    상태[후보.이름] = 종류 === '키오류'
      ? { 상태: '키오류', 표시: 지금.toISOString(), http: 401, 키지문: 후보.지문 }
      : { 상태: '소진', 표시: 지금.toISOString(), 풀림: (다음 || new Date(지금.getTime() + 하루ms)).toISOString(), 키지문: 후보.지문 };
    JSON쓰기(경로.상태경로, 상태);
    return true;
  } catch { return false; } finally { 잠금.풀기(); }
}

/**
 * 후보가 지금도 쓸 수 있는 무료 키인가 — 목록 · 상태를 지금 다시 읽어 같은 이름 · 같은 지문의 후보를 준다(아니면 { 까닭 }).
 * 실행 도중 결제수단있음 · 워커제외 · 한도키 이동 · 만료 · 확인 기한 경과 · 소진/키오류 표시 · 키 교체가 생겼으면 쓰지 않는다.
 */
function 단일후보재확인(후보, 경로, { 지금 = new Date(), 허용USD = 0, 상한감소허용 = false } = {}) {
  if (!경로) return { 까닭: '키 목록 경로가 없다' };
  const 풀 = 무료키후보조회(process.env, { 지금, 경로 });
  if (!풀.사용) return { 까닭: `키 목록을 다시 확인하지 못했다(${풀.까닭})` };
  const 지금후보 = [...풀.임박, ...풀.나머지].find(k => k.이름 === 후보.이름);
  if (!지금후보) {
    const 뺀 = 풀.건너뜀.find(x => x.이름 === 가리기(후보.이름));
    return { 까닭: `지금은 쓸 수 있는 무료 키 목록에 없다${뺀 ? `(${뺀.까닭})` : ''}` };
  }
  if (지금후보.지문 !== 후보.지문) return { 까닭: '키 목록의 키지문이 바뀌었다' };
  // 스폰 당시 후보와 대조한다(GA2) — 그 사이 「프로모소진키」로 옮겨졌으면 예산 인자 없이 띄운 실행이고,
  // 스폰 뒤(상한감소허용 false)에 남은 상한이 줄었으면 걸어 둔 --max-budget-usd가 낡았다.
  // 스폰 전 사전 확인(상한감소허용 true)에서는 아직 claude를 띄우기 전이라 줄어든 새 상한을 채택할 수 있다(r2 GA3).
  if (!후보.프로모소진 && 지금후보.프로모소진) return { 까닭: '키가 프로모소진키로 바뀌어 예산 인자 없이 보낼 수 없다' };
  if (!상한감소허용 && 지금후보.프로모소진 && (후보.남은한도USD == null || 지금후보.남은한도USD < 후보.남은한도USD - 허용USD)) return { 까닭: '프로모소진키 남은 안전상한이 줄어들어 다시 준비해야 한다' };
  return { 후보: 지금후보 };
}
const 후보재확인 = 단일후보재확인;

/**
 * error_max_budget_usd(예산초과) 뒤 이 프로모 키를 만료일까지 소진 표시해도 되는가(r2 GA7).
 * 실행 도중 한도USD를 올려 지금 남은 안전상한이 여전히 진입 기준 이상이면 옛 상한에 닿은 실행 하나로 영구 소진 표시하지 않는다.
 */
function 예산초과소진표시인가(후보, 경로, { 지금 = new Date() } = {}) {
  if (!후보?.프로모소진 || !경로) return true;
  const 다시 = 단일후보재확인(후보, 경로, { 지금, 상한감소허용: true });
  if (!다시.후보) return true;
  if (typeof 후보.한도USD === 'number' && typeof 다시.후보.한도USD === 'number' && 다시.후보.한도USD > 후보.한도USD) return false;
  if (typeof 후보.남은한도USD === 'number' && typeof 다시.후보.남은한도USD === 'number' && 다시.후보.남은한도USD > 후보.남은한도USD) return false;
  return true;
}

/** 지시문 보내기 직전 확인 — 한번돌리기크레딧의 지시문보내기직전에 넘긴다. 그 키를 지금도 쓸 수 있으면 null, 아니면 { 종류: '확인실패', 사유 }(그 키만 건너뛴다). */
function 지시문직전키확인(후보, 경로, 덧 = {}) {
  const 다시 = 단일후보재확인(후보, 경로, 덧);
  return 다시.후보 ? null : { 종류: '확인실패', 사유: `지시문을 보내기 직전 다시 본 키 목록에서 쓸 수 없다(${다시.까닭})` };
}

/**
 * 3단계에 들어가기 직전의 최신 후보 — { 사용, 후보들, 까닭 }. 목록을 지금 다시 읽어 [임박, 나머지] 차례로, 이번 실행에서 이미 시도한 이름은 뺀다.
 * 처음 계획 뒤 제외 · 만료 · 표시된 키를 3단계에서 시도하지 않게 한다. 목록을 다시 읽지 못했으면(깨진 JSON · 한도키 꼴 틀림 등) 사용: false와 까닭을 준다
 * — 부르는 쪽은 「모두 막힘」(종료 3)이 아니라 확인실패(종료 1)로 남긴다.
 */
function 삼단계후보조회(계획, { 지금 = new Date(), 뺄이름 = new Set() } = {}) {
  if (!계획?.경로) return { 사용: false, 후보들: [], 까닭: '키 목록 경로가 없다' };
  const 풀 = 무료키후보조회(process.env, { 지금, 경로: 계획.경로, 임박일수: 계획.임박일수 });
  if (!풀.사용) return { 사용: false, 후보들: [], 까닭: `3단계 직전 키 목록을 다시 확인하지 못했다(${풀.까닭})` };
  return { 사용: true, 후보들: [...풀.임박, ...풀.나머지].filter(k => !뺄이름.has(k.이름)), 까닭: null };
}

/**
 * 1토큰 Haiku 사전 확인 — { 됨: true, 값 } 또는 { 됨: false, 종류, 사유 }.
 * 크레딧 부족(4xx · credit balance is too low)은 소진 표시, 401은 키오류 표시를 남기고, 429 · 5xx · 연결 실패는 표시 없이 건너뛴다.
 */
async function 키사전확인(후보, 경로, { fetch: 보낼것 = globalThis.fetch, 지금 = new Date(), 시간제한 = 30000 } = {}) {
  // 1토큰 요청 직전에 목록 · 상태를 다시 본다 — 계획 뒤 결제수단이 붙었거나 한도키로 옮겼거나 키가 바뀌었으면 요청을 보내지 않는다.
  // 아직 claude를 띄우기 전이라 다른 워커가 잔액을 조금 줄였어도 진입 기준 이상이면 최신 상한으로 이어 간다(r2 GA3).
  const 다시 = 후보재확인(후보, 경로, { 지금, 상한감소허용: true });
  if (!다시.후보) return { 됨: false, 종류: '확인실패', 사유: 다시.까닭 };
  const 값 = 키값읽기(다시.후보);
  if (!값) return { 됨: false, 종류: '확인실패', 사유: '키 파일이 없거나 키지문이 맞지 않는다' };
  let 응답, body = null;
  try {
    응답 = await 보낼것(확인주소, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(시간제한),
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': 값 },
      body: JSON.stringify(확인본문),
    });
    try { body = JSON.parse(await 응답.text()); } catch { body = null; }
  } catch (e) {
    return { 됨: false, 종류: '확인실패', 사유: `사전 확인 연결 실패(${가리기(e?.message || e, [값]).slice(0, 120)})` };
  }
  if (응답.ok) {
    const 확인비용 = 클로드키.추정USD(확인본문.model, body?.usage);
    try {
      클로드키.기록남기기({ 키이름: 가리기(후보.이름), 키지문: 다시.후보.지문, 용도: '키확인:opus-worker', model: 확인본문.model, http: 응답.status,
        usage: body?.usage ?? null, 추정USD: 확인비용 }, { ...경로, 지금 });
    } catch { /* 기록 실패로 실행을 막지 않는다 */ }
    // 응답을 기다리는 사이 결제수단있음 · 한도키 이동 · 워커제외 · 만료 · 키 교체가 생겼을 수 있다 — 키를 넘기기 전에 한 번 더 본다.
    // 「프로모소진키」의 남은 상한은 이 1토큰 확인 비용만큼은 줄어도 된다(그 밖에 줄었으면 다른 실행이 쓴 것이다).
    const 비용 = typeof 확인비용 === 'number' && Number.isFinite(확인비용) && 확인비용 > 0 ? 확인비용 : 0;
    const 기준 = 다시.후보.남은한도USD == null ? 다시.후보 : { ...다시.후보, 남은한도USD: 다시.후보.남은한도USD - 비용 };
    const 뒤 = 단일후보재확인(기준, 경로, { 지금, 허용USD: 0.0002, 상한감소허용: true });
    if (!뒤.후보) return { 됨: false, 종류: '확인실패', 사유: `사전 확인 응답 뒤 다시 본 키 목록에서 쓸 수 없다(${뒤.까닭})` };
    if (키값읽기(뒤.후보) !== 값) return { 됨: false, 종류: '확인실패', 사유: '사전 확인 응답 뒤 키 파일이 바뀌었다' };
    // 후보는 응답 뒤 다시 읽은 것이다(「프로모소진키」면 1토큰 확인 비용까지 뺀 남은한도USD).
    return { 됨: true, 값, 후보: 뒤.후보 };
  }
  if (클로드키.크레딧부족(응답.status, body)) { 키표시(후보, '소진', 경로, { 지금 }); return { 됨: false, 종류: '소진', 사유: '크레딧 부족(credit balance is too low)' }; }
  if (응답.status === 401) { 키표시(후보, '키오류', 경로, { 지금 }); return { 됨: false, 종류: '키오류', 사유: '인증 실패(401)' }; }
  if (응답.status === 429) return { 됨: false, 종류: '속도', 사유: '속도 제한(429)' };
  return { 됨: false, 종류: '확인실패', 사유: `사전 확인 HTTP ${응답.status}` };
}

/**
 * 이 PC의 크레딧 실행용 격리 설정 폴더(기본 ~/.claude-synk-credit-v2 — 앞 판이 쓴 ~/.claude-synk-credit은 건드리지 않는다) — 구독 로그인이 없는 곳이어야 한다. 폴더(700)를 만들고 settings.json을 빈 설정으로 둔다.
 * 링크이거나 폴더가 아니거나 .credentials.json이 있으면 던진다(구독 오청구 · 로그인 섞임을 막는다).
 * 워커 표식(.synk-opus-credit-dir)이 없는 기존 폴더는 비었거나 빈 settings.json만 있을 때만 쓴다(남의 설정을 덮지 않는다).
 */
function 크레딧설정폴더준비(env = process.env, 경로 = null) {
  const 폴더 = path.resolve(env.SYNK_OPUS_CREDIT_CONFIG_DIR
    || (시험안(env) && 경로 ? path.join(path.dirname(경로.상태경로), 'opus-credit-claude') : path.join(os.homedir(), '.claude-synk-credit-v2')));
  let 있던 = null;
  try { 있던 = fs.lstatSync(폴더); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (있던 && (있던.isSymbolicLink() || !있던.isDirectory())) throw new Error('크레딧 설정 폴더가 링크이거나 폴더가 아니다');
  fs.mkdirSync(폴더, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(폴더);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('크레딧 설정 폴더가 링크이거나 폴더가 아니다');
  let 로그인있음 = false;
  try { fs.lstatSync(path.join(폴더, '.credentials.json')); 로그인있음 = true; } catch { /* 없어야 한다 */ }
  if (로그인있음) throw new Error('크레딧 설정 폴더에 구독 로그인(.credentials.json)이 있어 거부한다');
  const 설정 = path.join(폴더, 'settings.json');
  let 설정st = null;
  try { 설정st = fs.lstatSync(설정); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (설정st?.isSymbolicLink()) throw new Error('크레딧 설정 폴더의 settings.json이 링크라 거부한다');
  // 워커가 만든 폴더라는 표식이 없으면 남의 설정 폴더일 수 있다 — 비었거나 빈 settings.json({})만 있을 때(옛 기본 폴더)만 표식을 남기고 쓰며,
  // 그 밖의 파일(훅 · 권한 설정이 든 settings.json · .claude.json 등)이 하나라도 있으면 아무것도 덮지 않고 거부한다.
  const 표식 = path.join(폴더, 표식파일이름);
  let 표식st = null;
  try { 표식st = fs.lstatSync(표식); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (표식st && !표식st.isFile()) throw new Error(`크레딧 설정 폴더의 ${표식파일이름}가 일반 파일이 아니라 거부한다`);
  if (!표식st) {
    // 다른 워커가 그 사이 같은 폴더를 먼저 준비해 표식을 남겼으면 표식 하나는 외부 파일로 세지 않는다.
    const 읽은 = fs.readdirSync(폴더);
    let 남이준비 = false;
    if (읽은.includes(표식파일이름)) {
      try { 남이준비 = fs.lstatSync(표식).isFile(); } catch { 남이준비 = false; }
    }
    const 들 = 남이준비 ? [] : 읽은;
    let 빈설정만 = false;
    if (들.length === 1 && 들[0] === 'settings.json' && 설정st?.isFile()) {
      try { 빈설정만 = fs.readFileSync(설정, 'utf8').replace(/^﻿/, '').trim() === '{}'; } catch { 빈설정만 = false; }
    }
    if (들.length && !빈설정만) throw new Error(`크레딧 설정 폴더에 워커가 만들지 않은 파일이 있어 거부한다(${표식파일이름} 표식 없음 · 파일 ${들.length}개)`);
    try { fs.writeFileSync(표식, 'SYNK opus worker credit config dir\n', { mode: 0o600, flag: 'wx' }); }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  // 이미 빈 설정인 일반 파일이면 그대로 둔다 — 동시에 여러 워커가 같은 폴더를 준비해도 서로의 파일을 덮지 않는다.
  if (설정st?.isFile()) {
    let 지금 = null;
    try { 지금 = fs.readFileSync(설정, 'utf8').trim(); } catch { /* 아래에서 새로 쓴다 */ }
    if (지금 === '{}') return 폴더;
  }
  const 임시 = `${설정}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(임시, '{}\n', { mode: 0o600, flag: 'wx' });
    fs.renameSync(임시, 설정);
  } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없다 */ } throw e; }
  return 폴더;
}

/** initialize 응답 점검(크레딧) — 막을 까닭 { 종류, 사유 } 또는 null. */
function 크레딧초기화점검(m) {
  const res = m?.response?.response;
  const account = res?.account;
  if (m?.response?.subtype !== 'success' || !account || typeof account !== 'object') return { 종류: '확인실패', 사유: 'initialize 응답에 계정이 없다' };
  if (account.apiProvider !== 'firstParty') return { 종류: '인증', 사유: `Anthropic 직접 연결이 아님(apiProvider ${account.apiProvider ?? '없음'})` };
  if (account.apiKeySource !== 'ANTHROPIC_API_KEY') return { 종류: '인증', 사유: `넘긴 API 키로 돌지 않는다(apiKeySource ${account.apiKeySource ?? '없음'})` };
  // 권한 모드를 알려 주지 않아도(null · 없음) 지시문을 보내기 전에 막는다 — auto라고 확인된 때만 보낸다.
  const 모드 = res.current_permission_mode;
  if (모드 !== 'auto') return { 종류: '권한', 사유: `권한 모드가 auto가 아니다(${모드 ?? '없음'})` };
  return null;
}

/**
 * 실행 뒤 크레딧 막힘 — '소진' | '키오류' | '속도' | null(그 밖의 실패 또는 성공). 워커 자신의 글(마지막글)은 보지 않는다.
 * 숫자 401 · 429만으로는 세지 않는다 — 도구 출력(「HTTP 401 Unauthorized」 · 「line 401」)이 섞인 실패로 멀쩡한 키를 키오류로 영구 표시하지 않게
 * claude가 내는 API 오류 꼴(API Error: 401 · authentication_error · rate_limit_error …)만 본다.
 */
function 크레딧막힘종류(r) {
  if (!(r.is_error || r.code !== 0)) return null;
  // 「프로모소진키」의 남은 안전상한(--max-budget-usd)에 닿아 끝났다 — 비용을 기록하고 소진으로 보아 다음 후보 · 구독으로 잇는다.
  if (r.예산초과 === true) return '소진';
  const 글 = [r.결과 || '', r.오류배열 || '', r.남은글 || ''].join('\n');
  if (/credit balance is too low/i.test(글)) return '소진';
  if (/(?:API Error:\s*401\b|invalid x-api-key|authentication_error|invalid api key)/i.test(글)) return '키오류';
  if (/(?:API Error:\s*429\b|rate_limit_error|exceed the rate limit.*tokens per minute)/i.test(글)) return '속도';
  return null;
}

// 구독 사용량이 다했다는 문구 — 이것이 있으면 429여도 계정 한도다(일시적 속도 제한이 아니다).
const 구독소진문구 = /(?:weekly limit|5-hour limit|hit your (?:[\w-]+ )?limit|usage limit|out of (?:usage|extra usage)|Fable limit|^Claude quota — )/im;
const 속도제한문구 = /(?:API Error:\s*429\b|rate_limit_error|tokens per minute)/i;
// 서비스 일시 제한 안내(「This is not your usage limit」 · 「temporarily limiting requests」) — 구독 소진 문구를 보기 전에 지운다.
const 서비스제한구 = /(?:not your usage limit|temporarily limiting requests)/gi;

/**
 * 구독 계정 실행의 실패가 일시적 요청 속도 제한(429 · rate_limit_error · tokens per minute)이고 구독 사용량 소진 문구는 없는가.
 * 그렇다면 그 계정은 한도로 막혔다고 말할 수 없다 — 구독 회전은 그대로 하되 걸림은 「속도」로 남겨 3단계 무료 키로 넘어가지 않는다.
 */
function 구독속도제한인가(r) {
  if (!r || !(r.is_error || r.code !== 0)) return false;
  const 글 = [r.결과 || '', r.오류배열 || '', r.남은글 || ''].join('\n');
  return 속도제한문구.test(글) && !구독소진문구.test(글.replace(서비스제한구, ' '));
}

/**
 * 「프로모소진키」에 지시문을 보내기 직전 장부에 미정산 예약 줄(진행중: true · 추정USD: null)을 먼저 남긴다(r2 GA10).
 * 사후 비용 기록이 실패하거나 프로세스가 강제 종료 · 시간 초과로 끊겨도 이 줄이 남아 다음 실행이 안전상한을 알 수 없음(fail-closed)으로 막힌다.
 * 쓰지 못하면 false — 부르는 쪽은 지시문을 보내지 않는다.
 */
function 프로모실행예약(경로, { 키이름, 키지문 = null, model, 어디 = 'local', 실행ID, 지금 = new Date() }) {
  if (!경로 || typeof 실행ID !== 'string' || !실행ID.trim()) return false;
  try {
    클로드키.기록남기기({
      키이름: 가리기(키이름),
      ...(typeof 키지문 === 'string' && /^[0-9a-f]{16}$/i.test(키지문) ? { 키지문: 키지문.toLowerCase() } : {}),
      용도: `opus-worker:${어디}:pending`, model, http: null, usage: null, 추정USD: null,
      출처: 'claude-p', 실행ID: 실행ID.trim(), 진행중: true,
    }, { ...경로, 지금 });
    return true;
  } catch { return false; }
}

/** 지시문을 보낸 크레딧 실행의 비용(result.total_cost_usd)을 사용 기록에 남긴다. 키 값은 받지 않는다. */
function 크레딧비용기록(경로, { 키이름, 키지문 = null, model, 비용USD, 어디 = 'local', 실행ID = null, 지금 = new Date() }) {
  if (!경로) return false;
  try {
    // 키지문을 함께 적는다 — 이름을 바꿔도 프로모 누적 상한이 같은 키의 사용액을 센다(GA1). 실행ID가 있으면 앞의 진행중 예약을 정산한다(r2 GA10).
    클로드키.기록남기기({ 키이름: 가리기(키이름), ...(typeof 키지문 === 'string' && /^[0-9a-f]{16}$/i.test(키지문) ? { 키지문: 키지문.toLowerCase() } : {}), 용도: `opus-worker:${어디}`, model, http: null, usage: null,
      추정USD: typeof 비용USD === 'number' && Number.isFinite(비용USD) && 비용USD >= 0 ? 비용USD : null, 출처: 'claude-p',
      ...(typeof 실행ID === 'string' && 실행ID.trim() ? { 실행ID: 실행ID.trim() } : {}) }, { ...경로, 지금 });
    return true;
  } catch { return false; }
}

/**
 * 크레딧 실행의 claude 자식(이 PC spawn · 서버 /bin/sh 모두)에 늘 두는 환경변수.
 * - CLAUDE_CODE_SUBAGENT_MODEL · _FORCE=1: 하위 에이전트가 에이전트 정의의 model(fable 등)보다 본 모델을 따른다(v2.1.251+).
 * CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1은 두지 않는다(2026-12-07 Claude Code 2.1.336 실기) — Windows에서는 --permission-mode auto를 default로 낮춰
 * 모든 크레딧 실행이 권한 검사에서 떨어지고, Linux 서버에서는 bubblewrap이 없어 종료 1로 실패한다. 대신 원격 회수가 되받은 파일에 보낸 키가 들었는지 본다.
 */
const 크레딧자식환경 = model => ({ CLAUDE_CODE_SUBAGENT_MODEL: String(model), CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1' });

/** 크레딧 모드 — 'auto' | 'only' | 'fallback' | 'off'. 플래그 > SYNK_OPUS_NO_CREDIT=1 > SYNK_OPUS_CREDIT_MODE > auto. */
function 크레딧모드(옵션 = {}, env = process.env) {
  if (옵션.크레딧) return 'only';
  if (옵션.구독만) return 'off';
  if (String(env.SYNK_OPUS_NO_CREDIT || '').trim() === '1') return 'off';
  const v = String(env.SYNK_OPUS_CREDIT_MODE || '').trim().toLowerCase();
  return 크레딧모드들.has(v) ? v : 'auto';
}

/** CLI 플래그나 환경변수로 명시한 임박일수(0~31 정수) — 없으면 undefined. */
function 명시임박일수(옵션 = {}, env = process.env) {
  if (옵션.크레딧임박일 != null) return 옵션.크레딧임박일;
  const s = String(env.SYNK_OPUS_CREDIT_EXPIRY_DAYS ?? '').trim();
  const v = /^\d+$/.test(s) ? Number(s) : NaN;
  return Number.isInteger(v) && v >= 0 && v <= 31 ? v : undefined;
}

/** 임박일수 — --크레딧임박일 > SYNK_OPUS_CREDIT_EXPIRY_DAYS(0~31 정수) > null(제한 없음). 목록.워커임박일수는 보지 않는다. */
function 임박일수읽기(옵션 = {}, env = process.env) {
  const 명시 = 명시임박일수(옵션, env);
  return 명시 !== undefined ? 명시 : 기본임박일;
}

/** --크레딧임박일 값 검사 — 0~31 정수가 아니면 던진다. */
function 임박일값(s) {
  const v = /^\d+$/.test(String(s)) ? Number(s) : NaN;
  if (!Number.isInteger(v) || v < 0 || v > 31) throw new Error('--크레딧임박일은 0~31 사이의 정수여야 한다');
  return v;
}

/**
 * 이번 실행의 크레딧 계획 — { 모드, 임박, 나머지, 건너뜀, 경로, 쓰기, 까닭 }.
 * 모드 only에서 Fable 모델 · --resume · --fallback-model · --agents면 던진다(인자 오류). auto · fallback에서는 그 조합이면 크레딧을 쓰지 않는다(off처럼).
 */
/** 크레딧만 쓰는 모드(플래그나 SYNK_OPUS_CREDIT_MODE=only)와 맞지 않는 조합이면 던진다(종료 2). 모드를 돌려준다. */
function 크레딧모드검사(옵션, env = process.env) {
  const 모드 = 크레딧모드(옵션, env);
  if (모드 === 'only' && 페이블인가(옵션.model)) throw Object.assign(new Error('Fable 모델은 API 크레딧으로 돌리지 않는다(--크레딧과 함께 쓸 수 없다)'), { 종료: 2 });
  if (모드 === 'only' && 옵션.세션) throw Object.assign(new Error('--크레딧은 --resume과 함께 쓸 수 없다'), { 종료: 2 });
  const 넘길까닭 = 모드 === 'only' ? 크레딧넘길까닭(옵션.넘길 || []) : null;
  if (넘길까닭) throw Object.assign(new Error(`${넘길까닭}(--크레딧과 함께 쓸 수 없다)`), { 종료: 2 });
  return 모드;
}

function 크레딧계획(옵션, env = process.env, { 지금 = new Date() } = {}) {
  const 모드 = 크레딧모드검사(옵션, env);
  // auto · fallback에서 --fallback-model(Fable이든 아니든) · --agents가 있으면 크레딧을 쓰지 않는다 — 한번돌리기크레딧도 같은 인자를 거부한다.
  const 끔 = 모드 === 'off' || 페이블인가(옵션.model) || Boolean(옵션.세션) || Boolean(크레딧넘길까닭(옵션.넘길 || []));
  if (끔) return { 모드: 모드 === 'only' ? 'only' : 'off', 임박: [], 나머지: [], 건너뜀: [], 경로: null, 까닭: null };
  const 풀 = 무료키후보조회(env, { 지금, 임박일수: 명시임박일수(옵션, env) });
  return { 모드, 임박: 모드 === 'fallback' ? [] : 풀.임박, 나머지: 모드 === 'fallback' ? [...풀.임박, ...풀.나머지] : 풀.나머지,
    건너뜀: 풀.건너뜀, 경로: 풀.경로, 까닭: 풀.까닭, 임박일수: 풀.임박일수 };
}

// 3단계(나머지 무료 키)로 넘어가도 되는 구독 쪽 걸림 — 반대 증거가 있는 막힘만 센다(확인실패 · 권한 · 속도가 섞이면 넘어가지 않는다).
const 구독막힌종류 = new Set(['한도', '종량제', '인증', '로그인']);

/**
 * 구독 시도에서 모은 걸림만 보고 3단계 무료 키로 넘어가도 되는지 — 까닭 글(넘어가지 않는다) 또는 null(넘어간다).
 * 구독 계정이 하나도 없었으면(검사 실패 · 0개) 막혔다고 말할 수 없으니 넘어가지 않는다.
 */
function 삼단계막는까닭(구독걸림) {
  if (!구독걸림.length) return '돌려 본 구독 계정이 없어 구독이 모두 막혔다고 말할 수 없다';
  const 모름 = 구독걸림.filter(x => !구독막힌종류.has(x.종류));
  if (모름.length) return `구독 계정 ${모름.map(x => `${x.이름} ${x.종류}`).join(', ')}을 확인하지 못했다`;
  return null;
}

/** --점검용 요약 — 키 이름 · 남은 날 · 건너뛴 까닭만 낸다(키 값 · 파일 경로 없음). */
function 크레딧점검요약(env = process.env, { 지금 = new Date(), 옵션 = {} } = {}) {
  const 풀 = 무료키후보조회(env, { 지금, 임박일수: 명시임박일수(옵션, env) });
  const 줄 = k => ({ 이름: 가리기(k.이름), 남은일: k.남은일 == null ? null : Math.ceil(k.남은일), 끝: k.끝 ? k.끝.toISOString().slice(0, 10) : null,
    ...(k.프로모소진 ? { 프로모소진: true, 남은한도USD: Number(k.남은한도USD.toFixed(2)) } : {}) });
  return { 사용: 풀.사용, 모드: 크레딧모드(옵션, env), 임박일수: 풀.임박일수, 확인유효일수: 풀.확인유효일수,
    임박: 풀.임박.map(줄), 나머지: 풀.나머지.map(줄), 건너뜀: 풀.건너뜀.map(x => ({ 이름: 가리기(x.이름), 까닭: x.까닭 })), ...(풀.까닭 ? { 까닭: 풀.까닭 } : {}) };
}

/** 후보 표시 — 「API 이름(D-n)」, 「프로모소진키」는 「API 이름(D-n · 상한$x.xx)」. */
const 크레딧표시 = k => {
  const 칸 = [];
  if (k.남은일 != null) 칸.push(`D-${Math.max(0, Math.ceil(k.남은일))}`);
  if (k.남은한도USD != null) 칸.push(`상한$${Number(k.남은한도USD).toFixed(2)}`);
  return `API ${가리기(k.이름)}${칸.length ? `(${칸.join(' · ')})` : ''}`;
};

const 짧게 = (s, n = 160) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

function 자식끄기(child) {
  if (!child || child.exitCode != null) return;
  const 그냥 = () => { try { child.kill(); } catch { /* 이미 끝남 */ } };
  if (process.platform === 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
    try {
      const k = require('node:child_process').spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      k.on('error', 그냥); k.on('close', 그냥);
      return;
    } catch { /* 아래 */ }
  }
  그냥();
}

/**
 * 구독 워커의 사고 수준 — Opus면 xhigh로 고정한다(docs/AI_계정과_크레딧.md 「현재 모델과 생성 도구」).
 * 적지 않으면 그 계정의 settings.json 값을 타서, 평소 대화를 high로 낮춘 날(유호님 12-25) 워커와 검수까지 함께 낮아진다.
 * 부른 쪽이 -- 뒤에 --effort를 적었으면 그 값을 둔다. Opus가 아닌 모델은 손대지 않는다.
 */
const 워커노력 = (모델, 넘길 = []) => (/^(?:claude-)?opus(?:$|[-[])/.test(String(모델)) && !넘길.some(a => a === '--effort' || String(a).startsWith('--effort=')) ? ['--effort', 'xhigh'] : []);

/**
 * 크레딧 실행의 claude 인자. --setting-sources user — 격리된 CLAUDE_CONFIG_DIR의 빈 settings.json만 읽는다.
 * 작업 폴더의 .claude/settings.json · settings.local.json · .claude/agents/*.md를 읽지 않아
 * ANTHROPIC_API_KEY · ANTHROPIC_BASE_URL · apiKeyHelper 덮어쓰기와 프로젝트 model: fable 에이전트를 막는다.
 */
const 크레딧인자 = (옵션, 후보 = null) => {
  const 앞 = ['-p', '--model', 옵션.model, '--permission-mode', 'auto', '--setting-sources', 'user',
    '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose'];
  if (후보 == null || 후보.남은한도USD == null) return [...앞, ...(옵션.넘길 || [])];
  const 예산 = 예산나누기(옵션.넘길 || [], 전달상한(후보));
  // 부른 쪽 인자 앞에 건다(GA3) — 넘길에 bare --가 있어도 그 뒤로 밀려 위치 인자가 되지 않는다.
  return [...앞, '--max-budget-usd', 예산.상한글, ...예산.넘길];
};

/**
 * 「프로모소진키」 실행의 예산 — 부른 쪽 --max-budget-usd(분리형 · =형)를 모두 떼고, 그 가운데 양수 값과 남은한도USD 가운데 작은 값을 상한으로 쓴다.
 * { 넘길(뗀 나머지), 상한글(소수 둘째 자리 내림), 후보묶음(남은한도가 상한을 정했나) }.
 */
function 예산나누기(넘길, 남은한도USD) {
  const 남은 = [], 값센트들 = [];
  for (let i = 0; i < 넘길.length; i++) {
    const a = String(넘길[i]);
    // bare --에서 멈추지 않는다(r2 GA1 · GA8) — 앞 옵션의 값으로 `--`가 쓰인 뒤 따라오는 --max-budget-usd도 모두 떼어 워커 상한을 덮지 못하게 한다.
    if (넘길플래그맞음(a, '--max-budget-usd')) {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : 넘길[i + 1];
      if (!a.includes('=')) i++;
      const c = 예산센트(v);
      if (c != null) 값센트들.push(c);
    } else 남은.push(넘길[i]);
  }
  // 문자열 기반 센트 정수 내림만 써서 0.289999999999 · 0.19999999999999998이 +1e-9로 올림되지 않게 한다(r2 GA2 · GA11).
  const 후보센트 = 예산센트(남은한도USD) ?? 1;
  const 상한센트 = Math.min(...값센트들, 후보센트);
  return { 넘길: 남은, 상한글: 센트글(상한센트), 후보묶음: 값센트들.every(c => c >= 후보센트) };
}

/**
 * 키 값이 섞였을 수 있는 오류를 가려 같은 오류 객체로 돌려준다 — 클래스(원격차단오류 등)와 붙은 속성을 그대로 둔다.
 * message를 바꿀 수 없으면 같은 원형 · 같은 속성의 새 객체를 만든다. 오류가 아니면 가린 글의 Error를 준다.
 */
function 오류가리기(e, 값들 = []) {
  if (!e || typeof e !== 'object') return new Error(가리기(e, 값들));
  const 글 = 가리기(e.message, 값들);
  const 바꾸기 = (o, 열쇠, 값) => {
    try { o[열쇠] = 값; } catch { /* 아래 */ }
    if (o[열쇠] !== 값) { try { Object.defineProperty(o, 열쇠, { value: 값, writable: true, configurable: true, enumerable: false }); } catch { /* 아래 */ } }
    return o[열쇠] === 값;
  };
  let 대상 = e;
  if (!바꾸기(대상, 'message', 글)) {
    대상 = Object.create(Object.getPrototypeOf(e));
    for (const 열쇠 of Reflect.ownKeys(e)) {
      if (열쇠 === 'message' || 열쇠 === 'stack') continue;
      const d = Object.getOwnPropertyDescriptor(e, 열쇠);
      try { Object.defineProperty(대상, 열쇠, d); } catch { /* 옮기지 못한 속성은 둔다 */ }
    }
    Object.defineProperty(대상, 'message', { value: 글, writable: true, configurable: true, enumerable: false });
  }
  if (typeof e.stack === 'string') 바꾸기(대상, 'stack', 가리기(e.stack, 값들));
  return 대상;
}

/**
 * 크레딧 키로 한 번 돌린다 — { code, 결과, is_error, 오류배열, 도구수, 마지막글, session_id, 남은글, 막힘, 막힘사유, 지시문시도, 지시문보냄, 비용USD }.
 * 띄우기(args, stdio)가 claude 자식(이 PC는 spawn, 서버는 SSH)을 준다. initialize만 확인하고(구독 한도 get_usage · auth status는 보지 않는다)
 * 지시문보내기직전()이 까닭 글을 돌려주거나 던지면 지시문을 보내지 않고 '차단'으로, { 종류, 사유 }를 돌려주면 그 종류(예: 그 키만 건너뛸 '확인실패')로 끝낸다. 진행 글과 남은글은 가리기를 거친다.
 */
function 한번돌리기크레딧({ 띄우기, 지시문, 옵션, 후보 = null, 지시문보내기직전 = () => null, 지시문보냄직후 = () => {}, 비밀들 = [] }) {
  return new Promise(resolve => {
    const 상태 = { 결과: null, is_error: false, 오류배열: '', 도구수: 0, 마지막글: '', session_id: null, 남은글: '', 막힘: null, 막힘사유: null,
      지시문시도: false, 지시문보냄: false, 비용USD: null, 예산초과: false };
    if (페이블인가(옵션.model)) { resolve({ ...상태, code: 2, 막힘: '확인실패', 막힘사유: 'Fable 모델은 API 크레딧으로 돌리지 않는다' }); return; }
    const 넘길까닭 = 크레딧넘길까닭(옵션.넘길 || []);
    if (넘길까닭) { resolve({ ...상태, code: 2, 막힘: '확인실패', 막힘사유: 넘길까닭 }); return; }
    const 프로모 = 후보?.프로모소진 === true;
    if (프로모 && !(typeof 후보.남은한도USD === 'number' && Number.isFinite(후보.남은한도USD) && 후보.남은한도USD >= 프로모최소잔액USD + 프로모예산여유USD
      && 전달상한(후보) >= 프로모최소잔액USD)) {
      resolve({ ...상태, code: 1, 막힘: '확인실패', 막힘사유: '프로모소진키 남은 안전상한 부족' }); return;
    }
    const args = 크레딧인자(옵션, 후보);
    // 남은한도가 상한을 정했을 때만 예산 초과를 그 키의 소진으로 본다 — 부른 쪽이 더 작은 --max-budget-usd를 줬으면 부른 쪽 예산이 다한 것이라 다음 후보로 잇지 않는다.
    const 후보예산묶음 = 후보?.남은한도USD != null && 예산나누기(옵션.넘길 || [], 전달상한(후보)).후보묶음;
    let child;
    try { child = 띄우기(args, ['pipe', 'pipe', 'pipe']); } catch (e) { resolve({ ...상태, code: 1, 남은글: 가리기(e?.message || e, 비밀들) }); return; }
    const initId = `init-${process.pid}-${Date.now()}`;
    let 기다림 = initId;
    let 시계 = null;
    const 막기 = (종류, 사유) => {
      if (상태.막힘) return;
      상태.막힘 = 종류; 상태.막힘사유 = 사유; 기다림 = null; clearTimeout(시계);
      자식끄기(child);
    };
    let 버퍼 = '', 오류글 = '';
    let 지시문쓰기시작 = false, 지시문쓰기오류 = false;
    const 지시문확정 = () => {
      if (상태.지시문보냄 || 지시문쓰기오류 || 상태.막힘) return;
      상태.지시문보냄 = true;
      try { 지시문보냄직후(); } catch { /* 실행을 막지 않는다 */ }
    };
    const 지시문보내기 = () => {
      if (child.exitCode != null || child.signalCode != null) { 막기('확인실패', '지시문을 보내기 전에 자식이 끝났다'); return; }
      if (child.stdin.destroyed || child.stdin.writableEnded) { 막기('확인실패', '지시문을 보내기 전에 stdin이 닫혔다'); return; }
      let 차단 = null;
      try {
        const v = 지시문보내기직전();
        if (typeof v === 'string' && v) 차단 = { 종류: '차단', 사유: v };
        else if (v && typeof v === 'object' && v.사유) 차단 = { 종류: v.종류 || '차단', 사유: String(v.사유) };
      } catch (e) { 차단 = { 종류: '차단', 사유: `지시문을 보내기 직전 확인이 실패했다(${e?.message || e})` }; }
      if (차단) { 막기(차단.종류, 가리기(차단.사유, 비밀들)); return; }
      기다림 = null;
      지시문쓰기시작 = true;
      상태.지시문시도 = true;
      try {
        child.stdin.write(`${JSON.stringify({ type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content: 지시문 } })}\n`, 'utf8', err => {
          if (err) { 지시문쓰기오류 = true; 막기('확인실패', 'stdin에 지시문을 쓰지 못했다'); return; }
          지시문확정();
        });
        child.stdin.end();
      } catch { 지시문쓰기오류 = true; 막기('확인실패', 'stdin에 지시문을 쓰지 못했다'); }
    };
    const 줄처리 = line => {
      if (!line.trim()) return;
      let m;
      try { m = JSON.parse(line); } catch { 상태.남은글 += `${가리기(line, 비밀들)}\n`; return; }
      if (상태.막힘) return;
      if (m.session_id && !상태.session_id) 상태.session_id = m.session_id;
      // 하위 에이전트 · 예비 모델 · 설정 어디로든 Fable이 돌면 곧바로 끊는다(Fable은 API 크레딧으로 돌리지 않는다).
      const 본모델들 = [
        m.type === 'system' && m.subtype === 'init' ? m.model : null,
        m.type === 'assistant' ? m.message?.model : null,
        ...(m.type === 'result' && m.modelUsage && typeof m.modelUsage === 'object' ? Object.keys(m.modelUsage) : []),
      ];
      if (본모델들.some(페이블인가)) { 막기('권한', 'API 크레딧 실행 중 Fable 모델이 감지됐다'); return; }
      if (m.type === 'rate_limit_event' && m.rate_limit_info?.isUsingOverage === true) { 막기('종량제', '실행 중 종량제(overage)로 넘어갔다'); return; }
      if (m.type === 'system' && m.subtype === 'init' && m.apiKeySource !== 'ANTHROPIC_API_KEY') { 막기('인증', `넘긴 API 키로 돌지 않는다(apiKeySource ${m.apiKeySource ?? '없음'})`); return; }
      if (m.type === 'system' && m.subtype === 'init' && m.permissionMode !== 'auto') { 막기('권한', `권한 모드가 auto가 아니다(${m.permissionMode ?? '없음'})`); return; }
      if (기다림) {
        if (m.type === 'system' || m.type === 'rate_limit_event') return;
        if (m.type !== 'control_response' || m.response?.request_id !== 기다림) { 막기('확인실패', `제어 응답 대신 ${m.type || '알 수 없는'} 줄이 왔다`); return; }
        const 걸림 = 크레딧초기화점검(m);
        if (걸림) { 막기(걸림.종류, 걸림.사유); return; }
        clearTimeout(시계);
        // 이미 도착한 줄과 종료를 한 바퀴 먼저 처리한 뒤 보낸다.
        기다림 = '보내기';
        setImmediate(() => { if (!상태.막힘 && 기다림 === '보내기') 지시문보내기(); });
        return;
      }
      if (m.type === 'assistant' && Array.isArray(m.message?.content)) {
        const 글들 = [];
        for (const b of m.message.content) {
          if (b?.type === 'text' && b.text) { 글들.push(b.text); process.stderr.write(`  ┊ ${가리기(짧게(b.text), 비밀들)}\n`); }
          else if (b?.type === 'tool_use') { 상태.도구수++; process.stderr.write(`  ┊ [도구] ${b.name}\n`); }
        }
        if (글들.length) 상태.마지막글 = 가리기(글들.join('\n'), 비밀들);
      } else if (m.type === 'result') {
        상태.결과 = 가리기(typeof m.result === 'string' ? m.result : (m.result == null ? '' : JSON.stringify(m.result)), 비밀들);
        if (Array.isArray(m.errors)) 상태.오류배열 = 가리기(m.errors.map(e => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n'), 비밀들);
        상태.is_error = Boolean(m.is_error) || Boolean(m.subtype && m.subtype !== 'success');
        if (typeof m.total_cost_usd === 'number' && Number.isFinite(m.total_cost_usd)) 상태.비용USD = m.total_cost_usd;
        상태.예산초과 = m.subtype === 'error_max_budget_usd' && 후보예산묶음;
        if (m.session_id) 상태.session_id = m.session_id;
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { 버퍼 += d; let i; while ((i = 버퍼.indexOf('\n')) >= 0) { 줄처리(버퍼.slice(0, i)); 버퍼 = 버퍼.slice(i + 1); } });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { 오류글 += d; if (오류글.length > 20000) 오류글 = 오류글.slice(-20000); });
    child.stdin.on('error', () => { if (지시문쓰기시작 && !상태.지시문보냄) { 지시문쓰기오류 = true; 막기('확인실패', 'stdin에 지시문을 쓰지 못했다'); } });
    child.on('error', e => { 오류글 += `\n${e?.message || e}`; });
    child.on('close', code => {
      clearTimeout(시계);
      if (버퍼) 줄처리(버퍼);
      if (기다림) 막기('확인실패', '지시문을 보내기 전에 자식이 끝났다');
      resolve({ ...상태, code: code == null ? 1 : code, 남은글: 가리기(`${상태.남은글}${오류글}`, 비밀들) });
    });
    시계 = setTimeout(() => 막기('확인실패', `제어 응답이 ${제어대기ms / 1000}초 안에 오지 않았다`), 제어대기ms);
    try { child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: initId, request: { subtype: 'initialize' } })}\n`); }
    catch { 막기('확인실패', 'stdin에 쓰지 못했다'); }
  });
}

module.exports = {
  기본임박일, 기본확인유효일수, 크레딧경로, 가리기, 키지문계산, 무료키후보조회, 키값읽기, 키표시, 키사전확인, 크레딧설정폴더준비,
  크레딧초기화점검, 크레딧막힘종류, 크레딧비용기록, 프로모실행예약, 크레딧모드, 크레딧모드검사, 임박일수읽기, 목록임박일수읽기, 임박일값, 크레딧계획, 크레딧점검요약, 크레딧표시,
  한번돌리기크레딧, 페이블인가, 크레딧넘길걸림, 크레딧넘길까닭, 구독막힌종류, 삼단계막는까닭,
  후보재확인, 단일후보재확인, 지시문직전키확인, 예산초과소진표시인가, 한도키묶음읽기, 표시까닭, 삼단계후보조회, 구독속도제한인가, 크레딧자식환경, 표식파일이름, 크레딧인자, 워커노력, 오류가리기,
  프로모최소잔액USD, 프로모예산여유USD, 제어대기ms,
};
