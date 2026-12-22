#!/usr/bin/env node
'use strict';
/**
 * Claude API 키 여러 개를 크레딧 순서대로 쓰는 공용 통로.
 *
 * Max·Team 플랜마다 Console 조직 하나에 매달 API 크레딧이 들어오고 결제일에 사라진다(이월 없음).
 * 그래서 갱신일이 가장 가까운(곧 사라질) 키부터 쓰고, 「credit balance is too low」로 거절되면
 * 그 키를 다음 갱신일까지 소진으로 표시한 뒤 다음 키로 같은 요청을 보낸다.
 * 크레딧 부족·인증 실패는 처리 전에 거절되므로 다시 보내도 두 번 청구되지 않는다.
 * 그 밖의 오류(429·5xx·시간 초과·연결 끊김)는 다른 키로 넘기지 않고 멈춘다. 429를 다른 키로
 * 돌리면 속도 제한을 우회하게 되고, 시간 초과는 이미 청구됐을 수 있기 때문이다.
 *
 * 키 값은 출력·기록하지 않는다. 키 목록·상태·사용 기록은 저장소 밖 `~/SYNK_보안/`에 둔다.
 *   클로드_키목록.json  {"키":[{"이름":"유호","키파일":"클로드_API.txt","갱신일":17}]}
 *                       키파일은 목록 파일 기준 상대 경로, 갱신일은 결제일(1~31, 모르면 null)
 *                       한 번만 들어온 크레딧(프로모션)이나 카드가 붙은 조직의 키에는 선택 칸을 더 둔다:
 *                       한도USD(그 키로 쓸 추정 비용 합의 상한) · 한도시작(합을 셀 때부터, ISO 날짜) ·
 *                       만료일(YYYY-MM-DD — 그날까지 쓰고 다음 날 0시부터 뺀다). 한도는 이 도구의 사용 기록으로 세므로,
 *                       한도를 건 키는 기록이 남는 보내기·일괄에만 쓰고 키 값을 다른 프로그램에 넘기는 키고르기에는 내주지 않는다.
 *                       한도를 건 키는 「키」가 아니라 「한도키」 배열에 둔다 — 한도 칸을 모르는 옛 판(10-22 e57d4126b 앞)은
 *                       「키」만 읽어 그 키를 아예 보지 못한다(한도 없이 쓰지 않는다).
 *                       {"키":[…],"한도키":[{"이름":"프로모","키파일":"…","갱신일":null,"한도USD":140,"한도시작":"…","만료일":"2026-11-20"}]}
 *   클로드_키상태.json  소진·키오류 표시(이 도구가 씀)
 *   클로드_사용기록.jsonl  호출마다 키 이름·모델·토큰·추정 비용(이 도구가 씀)
 *
 * 사용:
 *   const 클로드 = require('./tools/lib/클로드키.js');
 *   const { 응답, 키이름 } = await 클로드.보내기({ model: 'claude-opus-5-6', max_tokens: 1024,
 *     messages: [{ role: 'user', content: '…' }] }, { 용도: 'learning-blind' });
 *   const { 배치id, 키이름 } = await 클로드.배치보내기([{ custom_id, params }], { 용도 });   반값 일괄(Message Batches)
 *   await 클로드.배치보기(배치id, 키이름) · await 클로드.배치결과(배치id, 키이름)  — 결과는 만든 키의 조직에서만 받는다
 *   node tools/lib/클로드키.js --상태          키별 갱신일·상태·이번 주기 추정 사용액
 *   node tools/lib/클로드키.js --풀기 <이름>   소진·키오류 표시를 지운다
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const 주소 = 'https://api.anthropic.com/v1/messages';
const 버전 = '2023-06-01';
const 하루 = 24 * 60 * 60 * 1000;
// 갱신일을 모르는 키는 하루 뒤 다시 시도한다. 크레딧 부족 거절은 청구되지 않는다.
const 모름재시도 = 하루;

// 일반 단가(USD / 100만 토큰). 추정용이며 청구서가 아니다. 캐시 단가는 따로 셈하지 않는다.
const 단가 = Object.freeze({
  'claude-fable-5-2': [8, 40],
  'claude-fable-5-1': [10, 50], // 지난 기록의 어림에만 쓴다 — 새 요청은 아래 막은모델이 거절한다
  'claude-opus-5-6': [4, 20],
  'claude-opus-5-5': [4, 20], // 지난 사용 기록의 정산에 쓴다
  'claude-sonnet-5-6': [2, 10],
  'claude-sonnet-5-5': [2, 10], // 지난 사용 기록의 정산에 쓴다
  'claude-haiku-5-5': [0.1, 0.5],
});

function 기본경로() {
  const 폴더 = path.join(os.homedir(), 'SYNK_보안');
  return {
    목록경로: process.env.SYNK_CLAUDE_KEYS || path.join(폴더, '클로드_키목록.json'),
    상태경로: process.env.SYNK_CLAUDE_KEY_STATE || path.join(폴더, '클로드_키상태.json'),
    기록경로: process.env.SYNK_CLAUDE_KEY_LEDGER || path.join(폴더, '클로드_사용기록.jsonl'),
  };
}

function 경로들(옵션 = {}) {
  const 기본 = 기본경로();
  const 고름 = {
    목록경로: 옵션.목록경로 || 기본.목록경로,
    상태경로: 옵션.상태경로 || 기본.상태경로,
    기록경로: 옵션.기록경로 || 기본.기록경로,
  };
  // node --test 안에서 실제 보안 폴더를 읽지 않는다(현장 노트: 시험이 실제 키를 보낸 사고).
  if (process.env.NODE_TEST_CONTEXT && !(옵션.목록경로 && 옵션.상태경로 && 옵션.기록경로)) {
    throw new Error('시험 중에는 목록·상태·기록 경로를 모두 직접 넘겨야 한다(실제 키 폴더 차단)');
  }
  return 고름;
}

function JSON읽기(파일, 없을때) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); }
  catch (e) { if (e.code === 'ENOENT') return 없을때; throw new Error(`${path.basename(파일)}을 읽지 못했다: ${e.message}`); }
}

// 덮어쓰다 실패해도 원본이 남도록 임시 파일에 쓴 뒤 바꾼다.
function JSON쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(임시, JSON.stringify(값, null, 2) + '\n');
    바꿔넣기(임시, 파일);
  } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없다 */ } throw e; }
}

// Windows는 남이 막 바꿔 넣었거나 잠깐 열어 둔 파일 위로 rename하면 EPERM · EACCES · EBUSY를 잠깐 낸다 — 1초 안에서 조금 쉬고 다시 한다.
function 바꿔넣기(임시, 파일) {
  const 끝 = Date.now() + 1000;
  for (;;) {
    try { fs.renameSync(임시, 파일); return; } catch (e) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || Date.now() >= 끝) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 + Math.floor(Math.random() * 20));
    }
  }
}

// 키 값의 SHA-256 앞 16자 — 상태 표시에 함께 적어, 키를 바꾼 뒤에는 옛 키의 표시가 새 키를 막지 않게 한다(오푸스워커크레딧.js 키지문과 같다).
const 지문계산 = (값) => crypto.createHash('sha256').update(String(값)).digest('hex').slice(0, 16);

/*
 * 클로드_키상태.json의 한 항목만 고친다 — 오푸스 워커(tools/lib/오푸스워커크레딧.js 키표시)와 같은 OS 잠금(<상태>.lock.sqlite)을 쥔 채
 * 지금 파일을 다시 읽어 그 이름 하나만 바꾸고 원자 저장한다. 요청 전에 읽어 둔 스냅샷 전체로 덮지 않아, 같은 때 남이 남긴 다른 키의 표시를 잃지 않는다.
 * 새값이 undefined면 지운다(지웠으면 true). 5초 안에 잠금을 얻지 못하면 던진다.
 */
/*
 * 클로드_키상태.json의 OS 잠금(<상태>.lock.sqlite)을 5초 기한 안에서 쥔다 — 손잡이 또는 null(바쁨).
 * SQLite는 잠금 DB를 여는 단계(PRAGMA)에서 바쁨을 기다리지 않고 바로 돌려줄 때가 있어, 남은 기한 안에서 잠깐 쉬고 다시 시도한다.
 * 오푸스 워커의 키표시(tools/lib/오푸스워커크레딧.js)도 이 함수를 쓴다 — 두 쪽이 늘 같은 잠금을 쥔다.
 */
function 상태잠금(상태경로, { 기다림ms = 5000 } = {}) {
  const { OS잠금 } = require('./OS잠금.js');
  const 끝 = Date.now() + 기다림ms;
  for (;;) {
    const 잠금 = OS잠금(`${상태경로}.lock.sqlite`, { 기다림ms: Math.max(0, 끝 - Date.now()) });
    if (잠금 && !잠금.busy) return 잠금;
    if (Date.now() >= 끝) return null;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 + Math.floor(Math.random() * 30));
  }
}

/*
 * 옵션 목록경로 · 기대지문을 함께 주면 잠금 안에서 목록을 다시 읽어, 그 이름의 등록 키 파일의 실제 지문이 기대지문과 같을 때만 고친다
 * (아니면 고치지 않고 false) — 키 A로 보낸 요청이 도는 사이 키 B로 바꿨으면 늦게 온 A의 400 · 401이 B의 상태를 덮지 않는다.
 */
function 상태고치기(상태경로, 이름, 새값, { 목록경로 = null, 기대지문 = null } = {}) {
  const 잠금 = 상태잠금(상태경로);
  if (!잠금) throw 오류('클로드키_상태잠금', `${path.basename(상태경로)} 잠금을 5초 안에 얻지 못했다`);
  try {
    if (목록경로 && 기대지문) {
      let 지금지문 = null;
      try {
        const 키 = 목록읽기(목록경로).find((k) => k.이름 === 이름);
        const v = 키 ? 키값(키) : null;
        if (v) 지금지문 = 지문계산(v);
      } catch { 지금지문 = null; }
      if (지금지문 !== String(기대지문).toLowerCase()) return false;
    }
    const 상태 = JSON읽기(상태경로, {}) || {};
    if (typeof 상태 !== 'object' || Array.isArray(상태)) throw new Error(`${path.basename(상태경로)}의 꼴이 틀렸다`);
    if (새값 === undefined) {
      if (!Object.hasOwn(상태, 이름)) return false;
      delete 상태[이름];
    } else 상태[이름] = 새값;
    JSON쓰기(상태경로, 상태);
    return true;
  } finally { 잠금.풀기(); }
}

function 목록읽기(목록경로, 요청 = null, 목록 = JSON읽기(목록경로, null)) {
  if (!목록) throw new Error(`키 목록이 없다: ${목록경로}`);
  // 빈 배열은 오류가 아니라 「지금 쓸 크레딧 키 없음」이다(새 조직 키를 넣기 전) — 고르기는 null, 보내기는 키 없음으로 멈춘다.
  if (!Array.isArray(목록.키)) throw new Error('키 목록에 「키」 배열이 없다');
  // 운영 전용 목록은 등록한 작업만 사용한다. 상태 조회와 이미 보낸 배치의 회수는 유지한다.
  if (요청 && Object.hasOwn(목록, '허용용도') &&
      (!Array.isArray(목록.허용용도) || typeof 요청.용도 !== 'string' ||
       !목록.허용용도.includes(요청.용도) || 요청.검수전용키 !== undefined)) {
    return Object.assign([], { 용도제한: true });
  }
  if (목록.한도키 != null && !Array.isArray(목록.한도키)) throw new Error('키 목록의 「한도키」는 배열이어야 한다');
  const 이름들 = new Set();
  return [...목록.키.map((항목) => [항목, false]), ...(목록.한도키 || []).map((항목) => [항목, true])].map(([항목, 한도칸], i) => {
    if (!항목 || typeof 항목.이름 !== 'string' || !항목.이름.trim()) throw new Error(`키 ${i + 1}번에 이름이 없다`);
    if (이름들.has(항목.이름)) throw new Error(`키 이름이 겹친다: ${항목.이름}`);
    이름들.add(항목.이름);
    if (typeof 항목.키파일 !== 'string' || !항목.키파일) throw new Error(`${항목.이름}: 키파일이 없다`);
    const 갱신일 = 항목.갱신일 ?? null;
    if (갱신일 !== null && !(Number.isInteger(갱신일) && 갱신일 >= 1 && 갱신일 <= 31)) throw new Error(`${항목.이름}: 갱신일은 1~31 또는 null`);
    const 한도USD = 항목.한도USD ?? null;
    if (한도USD !== null && !(typeof 한도USD === 'number' && Number.isFinite(한도USD) && 한도USD > 0)) throw new Error(`${항목.이름}: 한도USD는 0보다 큰 수 또는 null`);
    if (한도칸 && 한도USD === null) throw new Error(`${항목.이름}: 「한도키」 배열의 키에는 한도USD가 있어야 한다`);
    if (!한도칸 && 한도USD !== null) throw new Error(`${항목.이름}: 한도를 건 키는 「한도키」 배열에 둔다(옛 판이 한도 없이 쓰지 않게)`);
    const 한도시작 = 항목.한도시작 == null ? null : new Date(항목.한도시작);
    if (한도시작 !== null && Number.isNaN(+한도시작)) throw new Error(`${항목.이름}: 한도시작은 날짜(ISO) 또는 null`);
    return { 순번: i, 이름: 항목.이름, 키파일: path.resolve(path.dirname(목록경로), 항목.키파일), 갱신일,
      한도USD, 한도시작, 만료일: 항목.만료일 ?? null, 만료: 만료시각(항목) };
  });
}

// 만료일(YYYY-MM-DD)은 그날 하루까지 쓰고, 다음 날 0시(이 PC 시간대)부터 뺀다.
function 만료시각(항목) {
  const 만료일 = 항목.만료일 ?? null;
  if (만료일 === null) return null;
  const 맞음 = typeof 만료일 === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(만료일);
  const 날 = 맞음 && new Date(+맞음[1], +맞음[2] - 1, +맞음[3]);
  if (!날 || 날.getMonth() !== +맞음[2] - 1 || 날.getDate() !== +맞음[3]) throw new Error(`${항목.이름}: 만료일은 YYYY-MM-DD 또는 null`);
  return new Date(날.getFullYear(), 날.getMonth(), 날.getDate() + 1);
}

// 기준 시각 뒤에 오는 첫 갱신일 0시(이 PC 시간대). 짧은 달은 말일로 당긴다.
function 다음갱신(갱신일, 기준) {
  if (갱신일 === null) return null;
  const 날 = (y, m) => new Date(y, m, Math.min(갱신일, new Date(y, m + 1, 0).getDate()));
  let 후보 = 날(기준.getFullYear(), 기준.getMonth());
  if (후보 <= 기준) 후보 = 날(기준.getFullYear(), 기준.getMonth() + 1);
  return 후보;
}

function 이전갱신(갱신일, 기준) {
  const 다음 = 다음갱신(갱신일, 기준);
  if (!다음) return null;
  const 날 = (y, m) => new Date(y, m, Math.min(갱신일, new Date(y, m + 1, 0).getDate()));
  return 날(다음.getFullYear(), 다음.getMonth() - 1);
}

function 키값(키) {
  let 값;
  try { 값 = fs.readFileSync(키.키파일, 'utf8').replace(/^﻿/, '').trim(); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return /^sk-ant-\S+$/.test(값) ? 값 : null;
}

// 줄바꿈으로 끝나지 않은 마지막 조각(남이 아직 쓰는 중)과 깨진 줄(쓰다 죽은 실행)은 건너뛴다. 예약은 보내기 전에 쓰므로, 건너뛴 줄이
// 끝·취소·결과 줄이면 그 예약이 어림으로 남아 넉넉히 세지고, 예약 줄이면 그 요청은 보내지 않았다 — 돈을 덜 세는 쪽으로는 틀리지 않는다.
// 셈에 쓰는 칸의 꼴이 어긋난 줄(글 칸에 글이 아닌 값, 금액·개수 칸에 0 이상의 수가 아닌 값)도 깨진 줄로 본다.
const 글칸 = ['시각', '키이름', '단계', '예약', '배치'], 수칸 = ['어림USD', '추정USD', '결과수', '요청수'];
const 온전한줄 = (r) => r !== null && typeof r === 'object' && !Array.isArray(r)
  && 글칸.every((k) => r[k] == null || typeof r[k] === 'string')
  && 수칸.every((k) => r[k] == null || (typeof r[k] === 'number' && Number.isFinite(r[k]) && r[k] >= 0));
function 기록읽기(기록경로) {
  let 글;
  try { 글 = fs.readFileSync(기록경로, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const 줄들 = 글.split('\n');
  줄들.pop();
  return 줄들.flatMap((줄) => { try { const r = 줄.trim() ? JSON.parse(줄) : null; return 온전한줄(r) ? [r] : []; } catch { return []; } });
}

/*
 * 한도를 건 키의 누적 = 한도시작 뒤 그 키의 사용 기록 합. 줄마다 이렇게 센다.
 *   예약 줄(단계: '예약')        보내기 전에 남긴 위 어림. 같은 예약 번호의 끝·취소 줄이 오면 세지 않는다 —
 *                                응답을 못 받은 요청(청구됐을 수 있다)은 끝 줄이 없어 어림이 그대로 남는다.
 *   일괄을 만든 줄(배치, 결과수 없음)  결과를 받기 전까지 만들 때 적은 위 어림(어림USD).
 *   일괄 결과 줄(배치, 결과수)   일괄마다 마지막 한 줄만(결과를 두 번 받아도 한 번).
 *   그 밖의 줄                   추정USD.
 */
function 누적USD(키, 기록) {
  const 내것 = 기록.filter((r) => r.키이름 === 키.이름 && (!키.한도시작 || new Date(r.시각) >= 키.한도시작));
  const 끝난예약 = new Set(내것.filter((r) => r.예약 && r.단계 !== '예약').map((r) => r.예약));
  const 수 = (v) => (Number.isFinite(Number(v)) && v !== null ? Number(v) : null);
  const 만든 = new Map(), 결과 = new Map();
  for (const r of 내것) {
    if (!r.배치) continue;
    if (r.결과수 == null) { 만든.set(r.배치, { 어림: 수(r.어림USD) ?? 0, 요청수: Number(r.요청수) || 0 }); continue; }
    // 같은 일괄을 여러 번 받았으면 가장 큰 값 하나만(뒤에 받은 빈 결과·일부 결과가 앞서 센 비용을 지우지 않게).
    const 앞 = 결과.get(r.배치);
    결과.set(r.배치, { 추정: Math.max(앞?.추정 ?? 0, 수(r.추정USD) ?? 0), 결과수: Math.max(앞?.결과수 ?? 0, Number(r.결과수) || 0),
      모름: Boolean(앞?.모름 || r.추정모름) });
  }
  let 합 = 0;
  for (const r of 내것) {
    if (r.단계 === '예약') { if (!끝난예약.has(r.예약)) 합 += 수(r.어림USD) ?? 0; continue; }
    if (r.배치) continue;
    // 비용을 모르는 응답(usage 없음)은 0이 아니라 보내기 전 위 어림으로 센다.
    합 += 수(r.추정USD) ?? 수(r.어림USD) ?? 0;
  }
  for (const [배치, m] of 만든) {
    const r = 결과.get(배치);
    // 결과를 받으면 실제 추정으로 바꾸되, 비용을 모르는 결과가 섞였거나 결과 수가 요청 수보다 적으면 만든 때의 어림보다 작게 세지 않는다.
    합 += !r ? m.어림 : (r.모름 || r.결과수 < m.요청수) ? Math.max(r.추정, m.어림) : r.추정;
  }
  for (const [배치, r] of 결과) if (!만든.has(배치)) 합 += r.추정;
  return 합;
}

// 2026-11-10 공식 Vision: 28px patch, 고해상도 장당 최대 4,784 visual tokens.
// https://platform.claude.com/docs/en/build-with-claude/vision
// https://platform.claude.com/docs/en/models/fable-5-2/overview (입력 $8/MTok, 출력 $40/MTok · 5.1과 같은 토크나이저)
// Fable 5.2의 정적 PNG base64만 8,192토큰/장으로 더 넉넉히 예약한다(11-13부터 — 11-10엔 5.1). 다른 모델·입력은 기존대로 닫는다.
// API보다 좁은 자체 입력 경계: 20장, 각 base64 5MiB, 합 20MiB, 한 변 1..8000px, 비인터레이스 PNG.
const PNG상한 = Object.freeze({ 장수: 20, base64: 5 * 1024 * 1024, 합: 20 * 1024 * 1024, 변: 8000, 토큰: 8192 });
const CRC표 = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n & 1) ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function PNG맞음(data) {
  if (typeof data !== 'string' || !data.length || data.length > PNG상한.base64 || data.length % 4
    || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return false;
  const bytes = Buffer.from(data, 'base64');
  if (bytes.toString('base64') !== data || bytes.length < 57 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;
  const 허용청크 = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'bKGD', 'hIST', 'tRNS', 'pHYs', 'tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf']);
  let offset = 8, idat = false, idat끝 = false, palette = false, color;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset), end = offset + 12 + length;
    if (end > bytes.length) return false;
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    if (!허용청크.has(type)) return false; // APNG acTL/fcTL/fdAT·미확인 청크도 거절.
    let crc = 0xffffffff;
    for (let i = offset + 4; i < end - 4; i++) crc = CRC표[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    if (((crc ^ 0xffffffff) >>> 0) !== bytes.readUInt32BE(end - 4)) return false;
    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) return false;
      const width = bytes.readUInt32BE(offset + 8), height = bytes.readUInt32BE(offset + 12), depth = bytes[offset + 16];
      color = bytes[offset + 17];
      const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!width || !height || width > PNG상한.변 || height > PNG상한.변 || !depths[color]?.includes(depth)
        || bytes[offset + 18] !== 0 || bytes[offset + 19] !== 0 || bytes[offset + 20] !== 0) return false;
    } else if (type === 'IHDR') return false;
    if (type === 'PLTE') {
      if (palette || idat || !length || length > 768 || length % 3) return false;
      palette = true;
    }
    if (type === 'IDAT') { if (idat끝 || !length) return false; idat = true; }
    else if (idat) idat끝 = true;
    if (type === 'IEND') return length === 0 && idat && (color !== 3 || palette) && end === bytes.length;
    offset = end;
  }
  return false;
}

function PNG입력어림(params, 글) {
  const 허용요청 = new Set(['model', 'max_tokens', 'messages', 'system', 'thinking', 'output_config', 'temperature', 'top_k', 'top_p', 'metadata', 'stop_sequences', 'stream', 'cache_control']);
  if (params.model !== 'claude-fable-5-2' || !Number.isInteger(params.max_tokens) || params.max_tokens > 128000
    || Object.keys(params).some(key => !허용요청.has(key))) return null;
  const 복사 = JSON.parse(글);
  let 장수 = 0, 합 = 0;
  for (const message of 복사.messages || []) {
    if (message?.role !== 'user' || !Array.isArray(message.content)) continue;
    for (const block of message.content) {
      if (block?.type !== 'image') continue;
      const source = block.source;
      if (Object.keys(block).some(key => !['type', 'source', 'cache_control'].includes(key)) || !source
        || Object.keys(source).some(key => !['type', 'media_type', 'data'].includes(key))
        || source.type !== 'base64' || source.media_type !== 'image/png' || !PNG맞음(source.data)) return null;
      if (++장수 > PNG상한.장수 || (합 += source.data.length) > PNG상한.합) return null;
      // 비용 어림 사본에서 검증된 픽셀 운반 문자열만 뺀다. 원문·추가 필드·cache_control은 그대로 바이트로 센다.
      // 보내기()는 원래 본문을 보내므로 이미지 변형·도구 우회가 아니다.
      block.type = 'validated_static_png'; source.type = 'validated_png_base64'; source.data = '';
    }
  }
  return 장수 ? { 글: JSON.stringify(복사), 토큰: 장수 * PNG상한.토큰 } : null;
}

// 보내기 전의 위 어림. 토큰은 1바이트 이상이므로 요청 JSON의 UTF-8 바이트 수를 입력 토큰의 위 한계로 삼고(도구 정의가 있으면
// API가 덧붙이는 지시 몫 1,000토큰을 더한다), 캐시 쓰기 할증(1시간 2배·5분 1.25배)을 모두 쓰기로 보고, 출력은 max_tokens까지다.
// 단가를 모르는 모델, max_tokens가 수가 아닌 요청, 바이트로 가늠할 수 없는 요청 — 위 PNG 예외 밖 그림·문서·
// 서버 도구(검색·코드 실행 결과가 다시 입력이 된다)·MCP·컨테이너 — 은 Infinity라 한도 키로 보내지 않는다.
function 요청어림USD(params) {
  const 표 = 단가[params?.model];
  const 출력 = params?.max_tokens;
  if (!표 || typeof 출력 !== 'number' || !Number.isFinite(출력) || 출력 < 0) return Infinity;
  let 글 = JSON.stringify(params), 그림토큰 = 0;
  if (params.mcp_servers != null || params.container != null
    || (Array.isArray(params.tools) && params.tools.some((도구) => 도구?.type != null && 도구.type !== 'custom'))) return Infinity;
  if (/"type"\s*:\s*"image"/.test(글)) {
    let 그림;
    try { 그림 = PNG입력어림(params, 글); } catch { return Infinity; }
    if (!그림) return Infinity;
    글 = 그림.글; 그림토큰 = 그림.토큰;
  }
  if (/"type"\s*:\s*"(url|file|image|document|base64)"/.test(글)) return Infinity;
  const 배수 = /"ttl"\s*:\s*"1h"/.test(글) ? 2 : /"cache_control"/.test(글) ? 1.25 : 1;
  const 입력 = (Buffer.byteLength(글, 'utf8') + 그림토큰) * 배수 + (Array.isArray(params.tools) && params.tools.length ? 1000 : 0);
  return (입력 * 표[0] + 출력 * 표[1]) / 1e6;
}

// 이 키를 지금 쓰지 않는 까닭(쓸 수 있으면 null). 바깥: 키 값을 다른 프로그램에 넘기는 쓰임. 어림USD: 이번에 쓸 위 어림.
// 그 키의 표시 — 표시에 키지문이 있는데 지금 키 파일의 지문과 다르면 교체 전 옛 키의 낡은 표시라 없는 것으로 본다(파일을 읽지 못하면 표시를 그대로 둔다).
function 유효표시(키, 상태) {
  const 표시 = 상태?.[키.이름];
  if (!표시 || typeof 표시.키지문 !== 'string' || !표시.키지문) return 표시;
  let 지금값 = null;
  try { 지금값 = 키값(키); } catch { 지금값 = null; }
  return 지금값 && 지문계산(지금값) !== 표시.키지문.toLowerCase() ? undefined : 표시;
}

function 뺄까닭(키, 상태, 지금, 기록 = [], { 바깥 = false, 어림USD = 0 } = {}) {
  const 표시 = 유효표시(키, 상태);
  if (표시?.상태 === '키오류') return '키오류';
  if (표시 && !(표시.풀림 && new Date(표시.풀림) <= 지금)) return '소진';
  if (키.만료 && 지금 >= 키.만료) return '만료';
  if (키.한도USD != null) {
    if (바깥) return '한도키(다른 프로그램에는 안 넘김)';
    const 쓴양 = 누적USD(키, 기록);
    if (!(쓴양 < 키.한도USD && 쓴양 + 어림USD <= 키.한도USD)) return '한도';
  }
  return null;
}

/*
 * 한도 키로 보내기 직전의 예약 — 잠금 없이 「먼저 쓰고 앞만 본다」.
 *   1) 만료·소진 표시와 어림만으로 한도를 넘는지 먼저 본다(이때는 아무것도 쓰지 않는다).
 *   2) 예약 줄을 덧붙인다. 줄 하나를 한 번에 덧붙이면(Node의 'a' 열기) 여러 프로세스가 함께 써도 파일 끝에 줄이 하나씩
 *      차례로 쌓이고 서로 섞이지 않는다 — 시험(프로세스 넷이 수백 줄씩 함께 덧붙이기)이 이 PC에서 확인한다.
 *   3) 기록을 다시 읽어 「내 예약 줄 앞에 쌓인 줄들만」으로 누적을 세고, 거기에 내 어림을 더해 한도를 본다.
 *      내 줄이 내가 쓴 글 그대로 보이지 않거나(남의 조각이 끼었다) 넘으면 취소 줄을 남기고 null.
 * 그래서 동시에 덧붙인 둘 가운데 뒤에 쌓인 쪽이 앞의 예약을 보고 물러선다. 받아들인 예약마다 「앞의 누적 + 제 어림 ≤ 한도」가
 * 성립하고, 받아들인 마지막 예약의 앞에는 받아들인 다른 예약이 모두 들어 있으므로 받아들인 예약의 합은 한도를 넘지 않는다.
 * 앞의 예약이 아직 끝나지 않았거나 그 끝 줄이 내 줄 뒤에 쌓였으면 어림으로 넉넉히 센다. 물러선 예약이 취소 줄을 쓰기 전에
 * 남이 읽으면 그 예약도 세어 같이 물러설 수 있다 — 돈이 나가는 쪽이 아니라 덜 쓰는 쪽으로만 틀린다.
 */
function 예약하기(키, 어림, { 기록경로, 상태, 시각, 용도, model }) {
  const 지금 = 시각();
  if (뺄까닭(키, 상태, 지금, [], { 어림USD: 어림 })) return null;
  const 예약 = `${지금.getTime().toString(36)}-${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  fs.mkdirSync(path.dirname(기록경로), { recursive: true });
  const 내줄 = JSON.stringify({ 시각: 지금.toISOString(), 키이름: 키.이름, 용도: 용도 ?? null, model, 단계: '예약', 예약, 어림USD: 어림 });
  // PC 전용 한도는 순번 부여부터 승인까지 같은 잠금 안에서 끝낸다.
  if (키.대조장부) {
    if (댓글장부대조(키.대조장부, 기록경로, {내줄, 키})) return 예약;
    if (기록읽기(기록경로).some(r=>r.예약===예약 && r.단계==='예약'))
      예약취소(키, 예약, {기록경로, 지금});
    return null;
  }
  fs.appendFileSync(기록경로, 내줄 + '\n');
  const 기록 = 기록읽기(기록경로);
  const 내자리 = 기록.findIndex((r) => r.단계 === '예약' && r.예약 === 예약 && JSON.stringify(r) === 내줄);
  const 앞 = 내자리 < 0 ? Infinity : 누적USD(키, 기록.slice(0, 내자리));
  if (앞 < 키.한도USD && 앞 + 어림 <= 키.한도USD) return 예약;
  예약취소(키, 예약, { 기록경로, 지금 });
  return null;
}

function 예약취소(키, 예약, { 기록경로, 지금 }) {
  fs.appendFileSync(기록경로, JSON.stringify({ 시각: 지금.toISOString(), 키이름: 키.이름, 단계: '취소', 예약, 추정USD: 0 }) + '\n');
}

// 쓸 수 있는 키를 곧 사라질 크레딧부터(다음 갱신일과 만료 가운데 이른 쪽). 둘 다 모르는 키는 뒤로, 같으면 목록 순서.
function 순서(키들, 상태, 지금, 기록 = [], 옵션 = {}) {
  const 무한 = 8.64e15;
  const 끝 = (키) => Math.min(다음갱신(키.갱신일, 지금)?.getTime() ?? 무한, 키.만료?.getTime() ?? 무한);
  return 키들.filter((키) => !뺄까닭(키, 상태, 지금, 기록, 옵션)).sort((a, b) => (끝(a) - 끝(b)) || (a.순번 - b.순번));
}

const 한도키있음 = (키들) => 키들.some((키) => 키.한도USD != null);

function 가리기(글, 키들값) {
  let s = String(글 ?? '');
  for (const v of 키들값) if (v) s = s.split(v).join('[REDACTED]');
  return s.replace(/sk-ant-[A-Za-z0-9_-]+/g, '[REDACTED]');
}

function 크레딧부족(http, body) {
  return http >= 400 && http < 500 && /credit balance is too low/i.test(String(body?.error?.message ?? ''));
}

// 캐시 읽기 단가는 입력 단가의 배수다(공식 가격, 10-20 · 11-13 claude-api 참고: Opus 5.6 · 5.5 $0.20/MTok = 0.05배, Fable 5.2 $0.20 · 5.1 $0.25 = 0.025배, 그 밖 0.1배).
// 캐시 쓰기는 5분 1.25배·1시간 2배, 배치(Message Batches)는 모든 토큰이 반값이다.
const 캐시읽기배수 = Object.freeze({ 'claude-opus-5-6': 0.05, 'claude-opus-5-5': 0.05, 'claude-fable-5-2': 0.025, 'claude-fable-5-1': 0.025 });
// Fable은 5.2로만 보낸다(유호님 11-11 「앞으로 필요한 모든 페이블 검수는 5.1에서 5.2로」 · 11-13 「5.1이 아닌 5.2가 쓰여야」).
const 막은모델 = Object.freeze({ 'claude-fable-5-1': 'Fable은 5.2(claude-fable-5-2)로만 보낸다 — claude-fable-5-1 요청은 거절한다' });
function 추정USD(model, usage, { 배치 = false } = {}) {
  const 표 = 단가[model];
  if (!표 || !usage || !Number.isFinite(usage.input_tokens) || !Number.isFinite(usage.output_tokens)) return null;
  const 쓰기 = usage.cache_creation || {};
  const 쓰기전체 = Number(usage.cache_creation_input_tokens) || 0;
  const 쓰기1h = Number(쓰기.ephemeral_1h_input_tokens) || 0;
  const 쓰기5m = Number.isFinite(쓰기.ephemeral_5m_input_tokens) ? 쓰기.ephemeral_5m_input_tokens : Math.max(0, 쓰기전체 - 쓰기1h);
  const 읽기 = Number(usage.cache_read_input_tokens) || 0;
  const 입력 = usage.input_tokens + 쓰기5m * 1.25 + 쓰기1h * 2 + 읽기 * (캐시읽기배수[model] ?? 0.1);
  const 값 = (입력 * 표[0] + usage.output_tokens * 표[1]) / 1e6;
  return 배치 ? 값 / 2 : 값;
}

function 오류(code, 메시지, 덧붙임 = {}) {
  return Object.assign(new Error(메시지), { code }, 덧붙임);
}

// systemd가 이 두 서비스에만 읽기 전용으로 제공하는 별도 목록이다.
// 일반 키 목록, 검수, CLI, 배치에는 넣지 않는다. 두 서비스의 장부와 배정액은 서로 분리한다.
const 운영단위 = new Map([
  ['sns-comment-reply', 'sns-comment'], ['sns-comment-translate', 'sns-comment'],
  ['sns-reply-backtranslate', 'sns-comment'], ['mail-sweep', 'mail-sweep'], ['mail-draft', 'mail-sweep'],
]);
function 운영자격경로(단위, {기록경로, 상태경로, 지금}) {
  if (!['mail-sweep', 'sns-comment'].includes(단위) || 지금 !== undefined) return null;
  const 장부 = 단위 === 'mail-sweep' ? '/srv/synk-auto/state/mail' : '/srv/synk-auto/state';
  if (기록경로 !== 장부 + '/claude-key-ledger.jsonl' || 상태경로 !== 장부 + '/claude-key-state.json') return null;
  return `/run/credentials/synk-auto-${단위}.service`;
}
// PC 댓글만 서버에서 떼어 둔 한도를 쓴다. 경로를 지정한 실행과 시험용 전송은 받지 않는다.
function 댓글전용경로(단위, 자리, 옵션) {
  if (단위 !== 'sns-comment' || 옵션.한도키제외 !== true ||
      옵션.지금 !== undefined || 옵션.fetch !== undefined || 옵션.검수전용키 !== undefined) return null;
  const dir = path.join(os.homedir(), 'SYNK_보안');
  if (자리.목록경로 !== path.join(dir, '클로드_키목록.json') ||
      자리.기록경로 !== path.join(dir, '클로드_사용기록.jsonl') ||
      자리.상태경로 !== path.join(dir, '클로드_키상태.json')) return null;
  return path.join(dir, 'sns-comment-promo');
}
// PC에서 대조 기록만 직렬화한다. 잠금이 남거나 정산 확인이 실패하면 점검 전까지 예비 키만 쓴다.
function 댓글장부대조(파일, 기록경로, {내줄, 키, 정산줄} = {}) {
  const 잠금 = 파일+'.lock';
  let 획득 = false, 완료 = false;
  try {
    for (let i=0; i<50; i++) {
      try { fs.mkdirSync(잠금); 획득 = true; break; }
      catch (e) {
        // Windows에서 앞 잠금이 삭제 대기 중일 때 접근 거부로 보이기도 한다.
        if (!['EEXIST','EBUSY','EPERM','EACCES'].includes(e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);
      }
    }
    if (!획득) return false;
    if (내줄) fs.appendFileSync(기록경로, 내줄+'\n',{flush:true});
    if (정산줄) fs.appendFileSync(기록경로, 정산줄+'\n',{flush:true});
    const 차단 = () => fs.existsSync(파일+'.blocked') || fs.existsSync(파일+'.hold') || !fs.existsSync(파일);
    if (차단()) return false;
    const 기록 = fs.readFileSync(파일,'utf8');
    const 원장 = fs.readFileSync(기록경로);
    if (!기록.endsWith('\n') || 원장.at(-1) !== 10) return false;
    const 줄들 = 원장.toString('utf8').split('\n').filter(s=>s.trim());
    const 행 = 줄들.map(s=>JSON.parse(s));
    if (!행.every(온전한줄) || (정산줄 && !줄들.includes(정산줄))) return false;
    let n = 0, hash;
    for (const row of 기록.trimEnd().split(/\r?\n/)) {
      const m = /^([1-9]\d*) ([a-f0-9]{64})$/.exec(row);
      if (!m || Number(m[1]) > 원장.length || Number(m[1]) < n ||
          (Number(m[1]) === n && hash !== m[2])) return false;
      if (Number(m[1]) > n) { n = Number(m[1]); hash = m[2]; }
    }
    const 지문 = b => crypto.createHash('sha256').update(b).digest('hex');
    if (지문(원장.subarray(0,n)) !== hash) return false;
    if (내줄) {
      const pos = 줄들.indexOf(내줄);
      if (pos < 0 || pos !== 줄들.lastIndexOf(내줄)) return false;
      // 뒤늦은 정산도 포함한다. 다음 PC 예약은 잠금을 돌려준 뒤에만 추가될 수 있다.
      if (행.some((r,i)=>i!==pos && r.예약===행[pos].예약) ||
          !(누적USD(키,행) <= 키.한도USD)) return false;
    }
    // 한도 때문에 다음 요청이 거절되는 경우에도 마지막 정산까지 보존한다.
    if (원장.length > n) {
      // 정산 실패로 이름을 바꿔 둔 지문을 다시 만들지 않는다.
      fs.appendFileSync(파일, 원장.length+' '+지문(원장)+'\n', {
        flag:fs.constants.O_WRONLY | fs.constants.O_APPEND, flush:true
      });
    }
    완료 = fs.readFileSync(기록경로).subarray(0,원장.length).equals(원장) && !차단();
  } catch { 완료 = false; }
  finally {
    let 유지 = false;
    if (정산줄 && !완료) {
      // 잠금을 못 잡았으면 아직 쓰기를 시도하지 않았다. 일반 장부와 같은 방식으로 한 번만 남긴다.
      if (!획득) {
        try { fs.appendFileSync(기록경로, 정산줄+'\n',{flush:true}); }
        catch { console.error('PC 댓글 정산 저장 실패. 사용 내역 수동 대조 필요'); }
      }
      try { fs.writeFileSync(파일+'.blocked',new Date().toISOString(),{flush:true}); }
      catch {
        유지 = true;
        // 새 파일이나 잠금조차 만들 수 없을 때는 기존 지문을 보존한 채 경로를 닫는다.
        if (!획득) {
          try { fs.renameSync(파일,파일+'.hold'); }
          catch { console.error('PC 댓글 장부 접근 불가. 예약 상한을 유지하고 수동 대조 필요'); }
        }
      }
    }
    if (획득 && !유지) {
      try { fs.rmdirSync(잠금); } catch { 완료 = false; }
    }
  }
  return 완료;
}
function 운영프로모션(옵션, 지금) {
  const 단위 = 운영단위.get(옵션.용도);
  if (!단위 || 옵션.운영전용 !== true || 옵션.검수전용키 !== undefined) return [];
  const 자리 = 경로들(옵션);
  const 시험 = !!process.env.NODE_TEST_CONTEXT;
  const pc = 시험 ? 옵션.시험PC댓글 === true : process.platform === 'win32';
  const 폴더 = 시험 ? 옵션.시험운영폴더 : pc ? 댓글전용경로(단위, 자리, 옵션) :
    process.platform === 'linux' && 운영자격경로(단위, {...자리, 지금:옵션.지금});
  if (!폴더) return [];
  const 목록경로 = path.join(폴더, 'automation-promo.json');
  try {
    const 목록 = JSON읽기(목록경로, null);
    if (!목록 || 목록.단위 !== 단위 || !Array.isArray(목록.키) || 목록.키.length || !Array.isArray(목록.한도키)) return [];
    if (pc && (단위 !== 'sns-comment' || 목록.한도키.length !== 1 ||
        목록.한도키[0].이름 !== 'promo-pc' || !Number.isFinite(목록.한도키[0].한도USD) ||
        목록.한도키[0].한도USD > 25 || !Array.isArray(목록.허용용도) ||
        !목록.허용용도.includes(옵션.용도))) return [];
    // 자동충전과 구매 잔액을 확인한 회차만 한시 허용한다. 다음 결제 주기로 자동 연장하지 않는다.
    const 확인 = Date.parse(목록.확인시각), 종료 = Date.parse(목록.종료시각);
    if (목록.자동충전꺼짐 !== true || 목록.구매잔액0 !== true ||
        !(확인 <= +지금 && +지금 < 종료 && 종료 - 확인 <= 31 * 하루)) return [];
    if (목록.한도키.some(k => !/^promo-[a-z0-9-]+$/.test(k.이름) ||
        k.키파일 !== k.이름 + '.txt' || k.한도시작 !== 목록.확인시각 ||
        !(k.한도USD > 0 && k.한도USD <= 200) || k.갱신일 != null)) return [];
    // 기존 운영 장부가 사라지거나 잘렸으면 잔액을 원래 한도로 돌리지 않는다.
    const 원장 = fs.readFileSync(자리.기록경로, 'utf8');
    if (!원장.endsWith('\n') || 원장.split('\n').some(s=>s.trim() && !온전한줄(JSON.parse(s)))) return [];
    const 대조장부 = pc ? path.join(폴더, 'ledger.checkpoints') : null;
    if (pc && !댓글장부대조(대조장부, 자리.기록경로)) return [];
    return 목록읽기(목록경로, 옵션, 목록).map(k => ({
      ...k, 대조장부, 운영전용: 목록경로, 만료: new Date(Math.min(종료, k.만료?.getTime() ?? 종료)),
    }));
  } catch {
    // 잘못된 보조 설정은 원문이나 비밀값을 출력하지 않고 제외한다.
    return [];
  }
}

/**
 * 요청 본문을 크레딧이 남은 키로 보낸다. 성공하면 { 응답, 키이름, http, 건너뛴키 }.
 * 옵션: 용도(기록용 이름), 목록경로·상태경로·기록경로, fetch(시험용), 지금(Date, 시험용), 시간제한(ms)
 */
async function 보내기(본문, 옵션 = {}) {
  if (!본문 || typeof 본문 !== 'object' || typeof 본문.model !== 'string') throw new Error('요청 본문에 model이 없다');
  if (Object.hasOwn(막은모델, 본문.model)) throw 오류('클로드키_막은모델', 막은모델[본문.model], { model: 본문.model });
  const { 목록경로, 상태경로, 기록경로 } = 경로들(옵션);
  const 보낼것 = 옵션.fetch || globalThis.fetch;
  const 지금 = 옵션.지금 || new Date();
  const 목록키 = 목록읽기(목록경로, 옵션);
  const 고른키 = 옵션.검수전용키 === undefined ? 목록키
    : 목록키.filter(키 => 키.한도USD == null && 옵션.검수전용키.includes(키.이름));
  // 한도키제외: 카드가 붙은 「한도키」를 빼고 결제 수단 없는 무료 키만 돈다(자동 검수의 무료 API 대체).
  const 일반키 = 옵션.한도키제외 === true ? 고른키.filter(키 => 키.한도USD == null) : 고른키;
  const 키들 = [...운영프로모션(옵션, 지금), ...일반키];
  const 상태 = JSON읽기(상태경로, {});
  const 건너뛴키 = 목록키.용도제한 ? [{ 이름:'일반목록', 이유:'허용용도 밖' }] : [];
  const 본문글 = JSON.stringify(본문);
  const 기록 = 한도키있음(키들) ? 기록읽기(기록경로) : [];
  const 어림 = 요청어림USD(본문);

  // 다른 작업에 쓸 수 없는 단기 프로모션을 먼저 쓰고, 일반 키는 기존 순서대로 둔다.
  const 후보 = 순서(키들, 상태, 지금, 기록, { 어림USD: 어림 });
  for (const 키 of 후보.sort((a, b) => Number(!!b.운영전용) - Number(!!a.운영전용))) {
    const 값 = 키값(키);
    if (!값) { 건너뛴키.push({ 이름: 키.이름, 이유: '키파일없음' }); continue; }
    // 앞 키의 응답을 기다리는 사이 날이 바뀌었을 수 있다 — 보내기 직전 만료를 다시 본다.
    if (키.만료 && (옵션.지금 || new Date()) >= 키.만료) { 건너뛴키.push({ 이름: 키.이름, 이유: '만료' }); continue; }
    // 한도 키는 예약 줄을 먼저 덧붙이고 앞의 줄만으로 다시 확인한다 — 동시에 도는 다른 요청과 응답을 못 받은 요청까지 한도에 든다.
    const 예약 = 키.한도USD != null ? 예약하기(키, 어림, { 기록경로, 상태, 시각: () => 옵션.지금 || new Date(), 용도: 옵션.용도, model: 본문.model }) : null;
    if (키.한도USD != null && !예약) { 건너뛴키.push({ 이름: 키.이름, 이유: '한도' }); continue; }
    try { 옵션.보내기전?.(); } catch (e) {
      if (예약) 예약취소(키, 예약, { 기록경로, 지금 });
      throw 오류('클로드키_전송전중단', e.message);
    }
    let 응답, body, 글;
    try {
      응답 = await 보낼것(주소, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(옵션.시간제한 || 600000),
        headers: { 'content-type': 'application/json', 'anthropic-version': 버전, 'x-api-key': 값 },
        body: 본문글,
      });
      글 = await 응답.text();
    } catch (e) {
      throw 오류('클로드키_결과모름', `${키.이름}: 응답을 받지 못했다(청구됐을 수 있어 다른 키로 넘기지 않음) — ${가리기(e.message, [값])}`, { 키이름: 키.이름, 청구모름: true });
    }
    try { body = JSON.parse(글); } catch { body = null; }

    if (크레딧부족(응답.status, body) || 응답.status === 401) {
      if (예약) 예약취소(키, 예약, { 기록경로, 지금 });
      const 키오류 = 응답.status === 401;
      표시하기(키, 키오류 ? '키오류' : '소진', { 상태경로, 지금, 상태, 값, 목록경로: 키.운영전용 || 목록경로 });
      건너뛴키.push({ 이름: 키.이름, 이유: 키오류 ? '키오류' : '크레딧소진' });
      continue;
    }

    const usage = body?.usage ?? null;
    // 처리 전에 거절된 것이 분명한 4xx(시간 초과 408 제외)에 usage가 없으면 청구가 없다 — 0으로 적어 예약을 끝낸다.
    // 그 밖에 usage가 없으면(5xx 등) 추정을 비워 두고, 한도 키는 누적에서 보내기 전 위 어림으로 센다.
    const 거절됨 = !응답.ok && 응답.status >= 400 && 응답.status < 500 && 응답.status !== 408;
    const 추정 = 추정USD(본문.model, usage) ?? (거절됨 && !usage ? 0 : null);
    if (!키.대조장부) fs.mkdirSync(path.dirname(기록경로), { recursive: true });
    const 정산줄 = JSON.stringify({
      시각: 지금.toISOString(), 키이름: 키.이름, 용도: 옵션.용도 ?? null, model: 본문.model,
      http: 응답.status, usage, 추정USD: 추정, ...(예약 ? { 예약, 어림USD: 어림 } : {}),
    });
    if (!키.대조장부) fs.appendFileSync(기록경로, 정산줄+'\n');
    else if (!댓글장부대조(키.대조장부, 기록경로, {정산줄})) {
      // 이미 받은 결과는 그대로 돌려주고 재청구를 피한다.
      console.error('PC 댓글 정산 대조 실패. 무료 한도 사용 중지 후 기록 점검 필요');
    }

    if (!응답.ok) {
      if (키.운영전용 && !usage && [403, 429].includes(응답.status)) {
        건너뛴키.push({ 이름: 키.이름, 이유: 'HTTP ' + 응답.status });
        continue;
      }
      throw 오류('클로드키_요청실패', `${키.이름}: HTTP ${응답.status} ${가리기(body?.error?.type ?? '', [값])} ${가리기(body?.error?.message ?? 글.slice(0, 300), [값])}`.trim(),
        { 키이름: 키.이름, http: 응답.status, 응답: body });
    }
    return { 응답: body, 키이름: 키.이름, http: 응답.status, 건너뛴키 };
  }
  const 뺀키 = 뺀키들(키들, 건너뛴키, 상태, 지금, 기록, { 어림USD: 어림 });
  throw 오류('클로드키_모두소진', `쓸 수 있는 키가 없다 — ${[...건너뛴키, ...뺀키].map((k) => `${k.이름}:${k.이유}`).join(', ') || (키들.length ? '모두 소진 표시 중' : '목록에 키 없음')}. --상태로 확인`, { 건너뛴키, 뺀키 });
}

// 시도하기 전에 순서에서 빠진 키와 그 까닭(만료·한도·소진 표시 등) — 「쓸 키가 없다」 오류에 함께 싣는다.
function 뺀키들(키들, 건너뛴키, 상태, 지금, 기록, 옵션) {
  return 키들.filter((키) => !건너뛴키.some((k) => k.이름 === 키.이름))
    .map((키) => ({ 이름: 키.이름, 이유: 뺄까닭(키, 상태, 지금, 기록, 옵션) })).filter((k) => k.이유);
}

function 상태보기(옵션 = {}) {
  const { 목록경로, 상태경로, 기록경로 } = 경로들(옵션);
  const 지금 = 옵션.지금 || new Date();
  const 목록 = JSON읽기(목록경로, null);
  const 키들 = 목록읽기(목록경로, null, 목록);
  const 상태 = JSON읽기(상태경로, {});
  const 기록 = 기록읽기(기록경로);
  const 순번 = new Map(순서(키들, 상태, 지금, 기록).map((키, i) => [키.이름, i + 1]));
  return 키들.map((키) => {
    const 표시 = 유효표시(키, 상태);
    const 시작 = 이전갱신(키.갱신일, 지금);
    const 이번 = 기록.filter((r) => r.키이름 === 키.이름 && (!시작 || new Date(r.시각) >= 시작));
    const 까닭 = 뺄까닭(키, 상태, 지금, 기록);
    return {
      이름: 키.이름,
      ...(Object.hasOwn(목록,'허용용도') ? {허용용도:목록.허용용도} : {}),
      키파일: 키값(키) ? '있음' : '없음/형식다름',
      갱신일: 키.갱신일,
      다음갱신: 다음갱신(키.갱신일, 지금)?.toISOString().slice(0, 10) ?? null,
      상태: 키.만료 && 지금 >= 키.만료 ? '만료' : 까닭 === '한도' ? '한도도달'
        : !표시 ? '사용가능' : 표시.상태 === '키오류' ? '키오류' : new Date(표시.풀림) <= 지금 ? '사용가능(재확인)' : `소진~${표시.풀림.slice(0, 10)}`,
      쓰는순서: 순번.get(키.이름) ?? null,
      이번주기호출: 이번.filter((r) => r.단계 !== '예약' && r.단계 !== '취소').length,   // 한도 키의 예약·취소 줄은 호출이 아니다
      이번주기추정USD: Number(이번.reduce((s, r) => s + (r.추정USD ?? 0), 0).toFixed(6)),
      한도USD: 키.한도USD,
      한도쓴양USD: 키.한도USD != null ? Number(누적USD(키, 기록).toFixed(4)) : null,
      만료일: 키.만료일,
    };
  });
}

function 풀기(이름, 옵션 = {}) {
  const { 상태경로 } = 경로들(옵션);
  return 상태고치기(상태경로, 이름, undefined);
}

/**
 * 크레딧이 남은 키 하나를 고른다 — `claude -p`·Managed Agents처럼 키를 다른 프로그램에 넘겨야 할 때 쓴다.
 * 곧 사라질 크레딧부터 1토큰 확인 요청(Haiku 5.5 · 1센트의 만분의 일 수준)을 보내 200이면 그 키다.
 * 크레딧 부족·401은 보내기()와 같은 표시를 남기고 다음 키로, 그 밖의 실패(429·5xx·연결)는 표시 없이 다음 키로 간다.
 * 돌려주는 `값`은 부른 프로세스 안에서만 쓴다(출력·기록 금지). 고를 키가 없으면 { 이름: null, 건너뛴키 }.
 * 한도를 건 키는 내주지 않는다 — 다른 프로그램이 쓴 양은 이 도구가 미리 세지 못한다. 이 파일의 일괄처럼 쓴 양을
 * 기록에 남기는 쪽만 옵션 기록되는쓰임: true와 이번 위 어림(어림USD)을 넘겨 한도 안에서 받는다.
 */
async function 키고르기(옵션 = {}) {
  const { 목록경로, 상태경로, 기록경로 } = 경로들(옵션);
  const 보낼것 = 옵션.fetch || globalThis.fetch;
  const 지금 = 옵션.지금 || new Date();
  const 키들 = 목록읽기(목록경로, 옵션);
  const 상태 = JSON읽기(상태경로, {});
  const 건너뛴키 = 키들.용도제한 ? [{ 이름:'일반목록', 이유:'허용용도 밖' }] : [];
  const 기록 = 한도키있음(키들) ? 기록읽기(기록경로) : [];
  // 확인 요청도 그 키로 돈이 나가므로 한도 판정에 그 위 어림을 더한다. 빼고: 부르는 쪽이 이미 해 본 키 이름들.
  const 판정어림 = (옵션.어림USD ?? 0) + (옵션.한도키는확인없이 ? 0 : 요청어림USD(확인본문));
  const 빼고 = new Set(옵션.빼고 || []);
  for (const 키 of 순서(키들, 상태, 지금, 기록, { 바깥: !옵션.기록되는쓰임, 어림USD: 판정어림 }).filter((k) => !빼고.has(k.이름))) {
    const 값 = 키값(키);
    if (!값) { 건너뛴키.push({ 이름: 키.이름, 이유: '키파일없음' }); continue; }
    // 일괄은 한도 키에 확인 요청을 보내지 않는다 — 예약 없이 나가는 돈이 생기지 않게, 크레딧 확인은 일괄 만들기가 맡는다.
    if (옵션.한도키는확인없이 && 키.한도USD != null) return { 이름: 키.이름, 값, 건너뛴키 };
    let 응답, body = null;
    try {
      응답 = await 보낼것(주소, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(옵션.시간제한 || 30000),
        headers: { 'content-type': 'application/json', 'anthropic-version': 버전, 'x-api-key': 값 },
        body: JSON.stringify(확인본문),
      });
      try { body = JSON.parse(await 응답.text()); } catch { body = null; }
    } catch (e) {
      건너뛴키.push({ 이름: 키.이름, 이유: `확인실패(${가리기(e.message, [값]).slice(0, 80)})` });
      continue;
    }
    if (응답.ok) {
      fs.mkdirSync(path.dirname(기록경로), { recursive: true });
      fs.appendFileSync(기록경로, JSON.stringify({ 시각: 지금.toISOString(), 키이름: 키.이름, 용도: `키확인:${옵션.용도 ?? ''}`,
        model: 'claude-haiku-5-5', http: 응답.status, usage: body?.usage ?? null, 추정USD: 추정USD('claude-haiku-5-5', body?.usage) }) + '\n');
      return { 이름: 키.이름, 값, 건너뛴키 };
    }
    if (크레딧부족(응답.status, body) || 응답.status === 401) {
      표시하기(키, 응답.status === 401 ? '키오류' : '소진', { 상태경로, 지금, 상태, 값, 목록경로 });
      건너뛴키.push({ 이름: 키.이름, 이유: 응답.status === 401 ? '키오류' : '크레딧소진' });
      continue;
    }
    건너뛴키.push({ 이름: 키.이름, 이유: `HTTP ${응답.status}` });
  }
  return { 이름: null, 값: null, 건너뛴키,
    뺀키: 뺀키들(키들, 건너뛴키, 상태, 지금, 기록, { 바깥: !옵션.기록되는쓰임, 어림USD: 판정어림 }) };
}
const 확인본문 = Object.freeze({ model: 'claude-haiku-5-5', max_tokens: 1, messages: [{ role: 'user', content: '.' }] });

/*
 * 소진 · 키오류 표시를 남긴다 — 상태고치기로 그 키 한 항목만 잠금 안에서 고친다. 상태(부른 쪽의 스냅샷)를 주면 같은 값을 거기에도 적어
 * 이번 호출 안의 보고(뺀키들)가 맞게 한다. 값(보낸 키)이 없으면 키 파일에서 읽어 키지문을 센다(읽지 못하면 지문 없이 적는다).
 */
function 표시하기(키, 종류, { 상태경로, 지금, 상태 = null, 값 = undefined, 목록경로 = null }) {
  const 다음 = 다음갱신(키.갱신일, 지금);
  let 키지문 = null;
  try { const v = 값 === undefined ? 키값(키) : 값; if (v) 키지문 = 지문계산(v); } catch { 키지문 = null; }
  const 새값 = 종류 === '키오류'
    ? { 상태: '키오류', 표시: 지금.toISOString(), http: 401 }
    : { 상태: '소진', 표시: 지금.toISOString(), 풀림: (다음 || new Date(+지금 + 모름재시도)).toISOString() };
  if (키지문) 새값.키지문 = 키지문;
  // 요청에 쓴 키 값(값)이 있으면 그 지문이 지금 등록 키와 같을 때만 적는다 — 그 사이 바뀐 새 키의 상태를 옛 키의 늦은 응답으로 덮지 않는다.
  const 고침 = 상태고치기(상태경로, 키.이름, 새값, 값 && 키지문 && 목록경로 ? { 목록경로, 기대지문: 키지문 } : {});
  if (고침 && 상태 && typeof 상태 === 'object') 상태[키.이름] = 새값;
}

/** 다른 프로그램이 그 키로 돌다가 「credit balance is too low」를 받았을 때 표시한다. */
function 소진표시(이름, 옵션 = {}) {
  const { 목록경로, 상태경로 } = 경로들(옵션);
  const 키 = 목록읽기(목록경로).find((k) => k.이름 === 이름);
  if (!키) return false;
  표시하기(키, '소진', { 상태경로, 지금: 옵션.지금 || new Date() });
  return true;
}

/** 다른 프로그램(claude -p·Managed Agents)이 쓴 비용을 같은 사용 기록에 남긴다. 키 값은 받지 않는다. */
function 기록남기기(행, 옵션 = {}) {
  const { 기록경로 } = 경로들(옵션);
  fs.mkdirSync(path.dirname(기록경로), { recursive: true });
  fs.appendFileSync(기록경로, JSON.stringify({ 시각: (옵션.지금 || new Date()).toISOString(), ...행 }) + '\n');
}

/** 이름으로 키 값만 읽는다(크레딧 확인 없이) — 이미 만든 클라우드 세션을 그 키의 조직에서 다시 볼 때 쓴다. */
function 키읽기(이름, 옵션 = {}) {
  const { 목록경로 } = 경로들(옵션);
  const 키 = 목록읽기(목록경로).find((k) => k.이름 === 이름);
  return 키 ? { 이름: 키.이름, 값: 키값(키) } : { 이름: null, 값: null };
}

/*
 * Message Batches(반값·비동기, 10-20 TOPIK 문항 AI 검수). 같은 키 목록에서 크레딧이 남은 키를 1토큰으로 골라
 * 일괄을 만들고, 그 키 이름을 돌려준다 — 결과는 같은 조직의 키로만 받을 수 있어서 부르는 쪽이 이름을 보관한다.
 * 일괄을 만든 뒤의 실패·소진은 다른 키로 넘기지 않는다(이미 처리 중일 수 있다). 사용 기록은 결과를 받을 때
 * 일괄 하나에 한 줄(토큰 합계·반값 추정)로 남긴다.
 */
const 배치주소 = 'https://api.anthropic.com/v1/messages/batches';

function 키값읽기(이름, 옵션) {
  const 키 = 키읽기(이름, 옵션);
  if (!키.값) throw 오류('클로드키_키없음', `${이름}: 키 목록이나 키 파일에 없다`);
  return 키.값;
}

async function 배치보내기(요청들, 옵션 = {}) {
  if (!Array.isArray(요청들) || !요청들.length) throw new Error('보낼 요청이 없다');
  const 아이디 = new Set();
  for (const r of 요청들) {
    if (!r || typeof r.custom_id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(r.custom_id) || 아이디.has(r.custom_id)) throw new Error(`custom_id 꼴·중복: ${r?.custom_id}`);
    if (!r.params || typeof r.params.model !== 'string') throw new Error(`${r.custom_id}: params.model이 없다`);
    if (Object.hasOwn(막은모델, r.params.model)) throw 오류('클로드키_막은모델', `${r.custom_id}: ${막은모델[r.params.model]}`, { model: r.params.model });
    아이디.add(r.custom_id);
  }
  const { 기록경로 } = 경로들(옵션);
  // 일괄은 결과를 받을 때에야 비용을 안다 — 그때까지 한도에는 반값으로 잡은 위 어림을 센다.
  const 어림 = 요청들.reduce((합, r) => 합 + 요청어림USD(r.params), 0) / 2;
  // 한도 키는 확인 요청 없이 고르고, 일괄을 만들기 직전 시각을 새로 읽어 예약 줄을 덧붙인 뒤 앞의 줄만으로 다시 확인한다(만든 줄이
  // 그 예약을 끝낸다 — 응답을 못 받으면 예약이 남아 한도에 든다). 그사이 다른 요청이 한도를 먼저 썼거나 만료됐거나, 일괄 만들기가
  // 크레딧 부족·401로 거절되면 그 키를 빼고 다음 키를 다시 고른다.
  const 시각 = () => 옵션.지금 || new Date();
  const 해본키 = [], 밀린키 = [], 건너뛴것 = [];
  const 보낼것 = 옵션.fetch || globalThis.fetch;
  let 고른, 키, 예약, 지금, 응답, 글, body;
  for (;;) {
    고른 = await 키고르기({ ...옵션, 기록되는쓰임: true, 어림USD: 어림, 빼고: 해본키, 한도키는확인없이: true });
    건너뛴것.push(...고른.건너뛴키);
    if (!고른.이름) {
      // 같은 키를 두 번 적지 않는다(이 고리에서 밀린 키 > 확인에서 건너뛴 키 > 처음부터 뺀 키).
      const 본 = new Set(), 까닭들 = [...밀린키, ...건너뛴것, ...(고른.뺀키 || [])].filter((k) => !본.has(k.이름) && 본.add(k.이름));
      const 뺀 = 까닭들.filter((k) => !건너뛴것.includes(k));
      throw 오류('클로드키_모두소진', `쓸 수 있는 키가 없다 — ${까닭들.map((k) => `${k.이름}:${k.이유}`).join(', ') || '목록에 키 없음'}`, { 건너뛴키: 건너뛴것, 뺀키: 뺀 });
    }
    키 = 목록읽기(경로들(옵션).목록경로).find((k) => k.이름 === 고른.이름);
    예약 = null;
    if (키?.만료 && 시각() >= 키.만료) { 해본키.push(고른.이름); 밀린키.push({ 이름: 고른.이름, 이유: '만료' }); continue; }
    if (키?.한도USD != null) {
      예약 = 예약하기(키, 어림, { 기록경로, 상태: JSON읽기(경로들(옵션).상태경로, {}), 시각, 용도: 옵션.용도, model: 요청들[0].params.model });
      if (!예약) { 해본키.push(고른.이름); 밀린키.push({ 이름: 고른.이름, 이유: '한도' }); continue; }
    }
    try {
      응답 = await 보낼것(배치주소, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(옵션.시간제한 || 120000),
        headers: { 'content-type': 'application/json', 'anthropic-version': 버전, 'x-api-key': 고른.값 }, body: JSON.stringify({ requests: 요청들 }) });
      글 = await 응답.text();
    } catch (e) {
      throw 오류('클로드키_결과모름', `${고른.이름}: 일괄을 만들었는지 모른다(목록 조회로 확인) — ${가리기(e.message, [고른.값])}`, { 키이름: 고른.이름, 청구모름: true });
    }
    지금 = 시각();
    body = null; try { body = JSON.parse(글); } catch { /* 아래에서 실패로 */ }
    if (응답.ok && body?.id) break;
    // 처리 전에 거절된 것이 분명한 4xx(시간 초과 408 제외)만 예약을 푼다. 5xx·잘린 본문은 만들어졌을 수 있어 예약을 남긴다.
    if (예약 && 응답.status >= 400 && 응답.status < 500 && 응답.status !== 408) 예약취소(키, 예약, { 기록경로, 지금 });
    if (크레딧부족(응답.status, body) || 응답.status === 401) {
      표시하기(키, 응답.status === 401 ? '키오류' : '소진', { 상태경로: 경로들(옵션).상태경로, 지금, 값: 고른.값, 목록경로: 경로들(옵션).목록경로 });
      해본키.push(고른.이름); 밀린키.push({ 이름: 고른.이름, 이유: 응답.status === 401 ? '키오류' : '크레딧소진' });
      continue;
    }
    throw 오류('클로드키_요청실패', `${고른.이름}: 일괄 만들기 HTTP ${응답.status} ${가리기(body?.error?.message ?? 글.slice(0, 300), [고른.값])}`, { 키이름: 고른.이름, http: 응답.status });
  }
  fs.mkdirSync(path.dirname(기록경로), { recursive: true });
  fs.appendFileSync(기록경로, JSON.stringify({ 시각: 지금.toISOString(), 키이름: 고른.이름, 용도: 옵션.용도 ?? null,
    model: 요청들[0].params.model, 배치: body.id, 요청수: 요청들.length, http: 응답.status, usage: null, 추정USD: 0,
    ...(Number.isFinite(어림) ? { 어림USD: 어림 } : {}), ...(예약 ? { 예약 } : {}) }) + '\n');
  return { 배치id: body.id, 키이름: 고른.이름, 상태: body.processing_status, 건너뛴키: [...건너뛴것, ...밀린키] };
}

async function 배치가져오기(주소, 값, 옵션) {
  const 보낼것 = 옵션.fetch || globalThis.fetch;
  const 응답 = await 보낼것(주소, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(옵션.시간제한 || 120000),
    headers: { 'anthropic-version': 버전, 'x-api-key': 값 } });
  const 글 = await 응답.text();
  if (!응답.ok) throw 오류('클로드키_요청실패', `HTTP ${응답.status} ${가리기(글.slice(0, 300), [값])}`, { http: 응답.status });
  return 글;
}

/** 일괄 상태(processing_status·request_counts·results_url). */
async function 배치보기(배치id, 키이름, 옵션 = {}) {
  const 값 = 키값읽기(키이름, 옵션);
  return JSON.parse(await 배치가져오기(`${배치주소}/${encodeURIComponent(배치id)}`, 값, 옵션));
}

/**
 * 끝난 일괄의 결과(순서는 보장되지 않는다 — custom_id로 찾는다). 성공 결과의 토큰을 합쳐 사용 기록 한 줄을 남긴다.
 * 돌려주는 값: { 결과: [{custom_id, result}], 합계: {요청, 성공, usage, 추정USD} }
 */
async function 배치결과(배치id, 키이름, 옵션 = {}) {
  const 값 = 키값읽기(키이름, 옵션);
  const 일괄 = JSON.parse(await 배치가져오기(`${배치주소}/${encodeURIComponent(배치id)}`, 값, 옵션));
  if (일괄.processing_status !== 'ended') throw 오류('클로드키_배치진행중', `${배치id}: 아직 끝나지 않았다(${일괄.processing_status})`, { 일괄 });
  const 글 = await 배치가져오기(일괄.results_url || `${배치주소}/${encodeURIComponent(배치id)}/results`, 값, 옵션);
  const 결과 = 글.split('\n').filter((줄) => 줄.trim()).map((줄) => JSON.parse(줄));
  const 합 = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } };
  let 추정 = 0, 모델 = null, 성공 = 0, 모름 = false;
  for (const r of 결과) {
    const m = r.result?.type === 'succeeded' ? r.result.message : null;
    if (m && !m.usage) 모름 = true;
    if (!m?.usage) continue;
    성공 += 1; 모델 = 모델 || m.model;
    const u = m.usage;
    for (const k of ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']) 합[k] += Number(u[k]) || 0;
    const 쓰기 = u.cache_creation || {};
    const 쓰기1h = Number(쓰기.ephemeral_1h_input_tokens) || 0;
    합.cache_creation.ephemeral_1h_input_tokens += 쓰기1h;
    합.cache_creation.ephemeral_5m_input_tokens += Number.isFinite(쓰기.ephemeral_5m_input_tokens) ? 쓰기.ephemeral_5m_input_tokens : Math.max(0, (Number(u.cache_creation_input_tokens) || 0) - 쓰기1h);
    const 값 = 추정USD(m.model, u, { 배치: true });
    if (값 === null) 모름 = true; else 추정 += 값;
  }
  const 합계 = { 요청: 결과.length, 성공, usage: 합, 추정USD: Number(추정.toFixed(6)) };
  if (!옵션.기록안함) {
    const { 기록경로 } = 경로들(옵션);
    fs.mkdirSync(path.dirname(기록경로), { recursive: true });
    // 기록에는 반올림하지 않은 값을 남긴다 — 내려 적으면 한도 셈이 쓴 것보다 작아진다(합계의 6자리는 보기용).
    fs.appendFileSync(기록경로, JSON.stringify({ 시각: (옵션.지금 || new Date()).toISOString(), 키이름, 용도: 옵션.용도 ?? null,
      model: 모델, 배치: 배치id, 결과수: 결과.length, 성공, http: 200, usage: 합, 추정USD: 추정, ...(모름 ? { 추정모름: true } : {}) }) + '\n');
  }
  return { 결과, 합계 };
}

module.exports = { 운영자격경로, 댓글전용경로, 보내기, 상태보기, 풀기, 상태잠금, 바꿔넣기, 키고르기, 키읽기, 소진표시, 기록남기기, 다음갱신, 순서, 크레딧부족, 추정USD, 단가,
  배치보내기, 배치보기, 배치결과, 누적USD, 요청어림USD, 상태고치기 };

if (require.main === module) {
  const argv = process.argv.slice(2);
  try {
    if (argv[0] === '--풀기' && argv[1]) {
      console.log(풀기(argv[1]) ? `${argv[1]} 표시를 지웠다` : `${argv[1]}에는 표시가 없다`);
    } else if (argv[0] === '--상태' || argv.length === 0) {
      console.table(상태보기());
    } else {
      console.error('사용: node tools/lib/클로드키.js --상태 | --풀기 <이름>');
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
