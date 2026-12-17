#!/usr/bin/env node
'use strict';
/* 판본 쉬기(2026-12-17, 오리진 판 261214-ALL-lab-version-prune — 유호님 12-14 직접 지시).
 * 28일 동안 8편 넘게 올렸는데도 조회 가운데값이 10회에 못 미치고 가장 많이 본 편도 200회에 못 닿은 LAB 나라 계정은 판본을 그만 만들게
 * 쉬게 한다. 계정을 지우지 않고 매일 줄만 멈추며, 옛 값을 옆 칸에 남겨 한 줄로 되살린다(12-03 LAB 매일 줄 정리와 같은 꼴 —
 * docs/마케팅/LAB_5개국보강_20261203/README.md 1절 · 6절).
 *
 *   node tools/판본쉬기.js [--json]                 판정 표만 낸다(읽기만 한다)
 *   node tools/판본쉬기.js --적용                   「쉼」 계정을 원장에서 쉬게 한다
 *   node tools/판본쉬기.js --되살리기 <계정>        이 도구가 쉬게 한 계정을 되돌린다
 *   시험용: --원장 <sns-계정.json> · --성과 <게시성과.jsonl> · --지금 <ISO>
 *
 * 판정(매일 줄이 있는 LAB 나라 계정마다, 최근 28일에 올린 게시물마다 가장 늦은 관측 하나):
 *   게시 확인  28일 관측 0편 — 반응이 없는 것인지 게시나 수집이 빠진 것인지부터 가린다
 *   시험 중    12-09 결정 ②의 8채널(베트남 · 일본 · 우즈베키스탄 유튜브와 인스타그램, 브라질 · 미국 유튜브)은 12-29까지(한국 날짜) 판정하지 않는다
 *   관측 부족  8편 미만
 *   쉼         8편 이상이고 조회 가운데값 10회 미만이고 가장 많이 본 편 200회 미만
 *   유지       그 밖
 *   몽골 본 계정(LAB 몽골 줄 · MN)과 텔레그램은 판정에서 뺀다.
 *
 * 쉬게 하는 꼴(--적용): dailyLine 자리에 previousDailyLine을 두고 그 뒤에 dailyOff와 dailyBlocked(날짜 · 28일 숫자 · 되살리는 법 한 줄)를
 *   적는다. 돌림표 · 판본할일은 매일 줄이 없는 계정을 셈하지 않고, 예약큐는 dailyOff를 매일 판 밖 까닭으로 보이며, 게시 장부와 올리기 전 검사는
 *   dailyBlocked로 아직 안 건 판을 막는다. 이미 막혔거나(dailyBlocked · dailyOff) 옛 줄(previousDailyLine)이 있는 계정은 건드리지 않는다
 *   — 되살릴 때 옛 까닭을 잃지 않게.
 * 되살리기: previousDailyLine을 dailyLine으로 제자리에 되돌리고 dailyOff · dailyBlocked를 지운다. 이 도구가 쓴 표식이 있는 계정만 받는다
 *   (12-03에 손으로 멈춘 계정은 까닭이 다르니 따로 정한다). 되살린 계정도 기준에 걸리면 다음 --적용 때 다시 쉰다.
 * 원장 파일은 읽은 줄끝(CRLF · LF) · BOM을 그대로 두고 그 계정의 칸만 바꾼다. 새 예약은 만들지 않는다.
 * 종료 코드: 0 = 셈함 · 2 = 사용법 · 실행 오류.  시험: node --test tests/판본쉬기.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { OS잠금 } = require('./lib/OS잠금');

const REPO = path.resolve(__dirname, '..');
const DAY_MS = 86400000;

const 기준 = Object.freeze({ 일수: 28, 최소편: 8, 가운데값: 10, 최고: 200 });
// 12-09 결정 ②(docs/_ops/결정.md 「해외 5개국 8채널 확장(12-15 시작)」) — 12-15부터 2주 시험, 12-29까지 판정하지 않는다
const 시험채널 = Object.freeze(['lab-vn-youtube', 'lab-vn-instagram', 'lab-jp-youtube', 'lab-jp-instagram', 'lab-uz-youtube', 'lab-uz-instagram', 'lab-br-youtube', 'lab-us-youtube']);
const 시험끝 = '2026-12-29';
const 표식 = '판본 쉼(tools/판본쉬기.js';
const 판정들 = Object.freeze({ 유지: '유지', 쉼: '쉼', 시험: '시험 중', 부족: '관측 부족', 확인: '게시 확인' });

const 한국날 = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
const 몽골본 = (a) => a.dailyLine === 'LAB 몽골' || a.previousDailyLine === 'LAB 몽골' || a.countryCode === 'MN';
const 대상인가 = (a) => Boolean(a) && a.brand === 'LAB' && !몽골본(a) && a.platform !== 'telegram';

/** 가운데값 — 짝수 개면 가운데 둘의 평균(문턱은 반올림하지 않고 견준다: 9.5회는 10회 미만) */
function 가운데(values) {
  const v = values.slice().sort((x, y) => x - y);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** 게시성과 줄(kind 「판정」) 가운데 조회가 있는 줄을 게시물마다 가장 늦은 관측 하나로 — observedAt, 같으면 at이 늦은 것.
 *  시각은 글자가 아니라 순간으로 견준다(검수 GA5: 「…+09:00」과 「…Z」가 섞이면 글자 차례가 틀린다). 못 읽는 시각은 가장 이른 것으로 본다. */
function 게시물별최신(rows) {
  const out = new Map();
  const 순간 = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : -Infinity; };
  const 늦거나같음 = (x, y) => 순간(x.observedAt) > 순간(y.observedAt) || (순간(x.observedAt) === 순간(y.observedAt) && 순간(x.at) >= 순간(y.at));
  for (const r of rows) {
    if (!r || r.kind !== '판정' || !r.post || !r.account || typeof r.metrics?.views !== 'number') continue;
    const prev = out.get(r.post);
    if (!prev || 늦거나같음(r, prev)) out.set(r.post, r);
  }
  return out;
}

/** 숫자 하나로 판정 — 시험 중이 아닐 때의 판정(기준대로)도 함께 낸다 */
function 판정({ 계정, 편수, 가운데값, 최고, 오늘 }) {
  let 기준대로;
  if (편수 === 0) 기준대로 = 판정들.확인;
  else if (편수 < 기준.최소편) 기준대로 = 판정들.부족;
  else if (가운데값 < 기준.가운데값 && 최고 < 기준.최고) 기준대로 = 판정들.쉼;
  else 기준대로 = 판정들.유지;
  const 시험 = 시험채널.includes(계정) && 오늘 <= 시험끝;
  return { 판정: 시험 && 기준대로 !== 판정들.확인 ? 판정들.시험 : 기준대로, 기준대로 };
}

function 숫자들(rows, account, cut, now) {
  const mine = rows.filter((r) => r.account === account);
  const 창 = mine.filter((r) => { const t = Date.parse(r.publishedAt || ''); return t >= cut && t <= now; });
  const views = 창.map((r) => r.metrics.views);
  const 마지막 = mine.map((r) => String(r.publishedAt || '')).filter(Boolean).sort().pop() || null;
  return { 편수: views.length, 가운데값: 가운데(views), 최고: views.length ? Math.max(...views) : null, 마지막게시: 마지막 };
}

/**
 * @param {{ accounts: object, ledgerRows: object[], now?: number }} 입력
 * @returns {{ 오늘: string, 표: object[], 쉬는중: object[], 뺀계정: string[] }}
 */
function 판정표({ accounts = {}, ledgerRows = [], now = Date.now() } = {}) {
  const 오늘 = 한국날(now);
  const cut = now - 기준.일수 * DAY_MS;
  const 최신 = [...게시물별최신(ledgerRows).values()];
  const 표 = [];
  const 쉬는중 = [];
  const 뺀계정 = [];
  for (const [key, a] of Object.entries(accounts)) {
    if (!a || a.brand !== 'LAB') continue;
    if (a.dailyLine && !대상인가(a)) { 뺀계정.push(key); continue; }
    if (a.dailyLine) {
      const n = 숫자들(최신, key, cut, now);
      표.push({ 계정: key, 나라: a.countryCode || '—', 플랫폼: a.platform || '—', 줄: a.dailyLine, ...n, ...판정({ 계정: key, ...n, 오늘 }) });
    } else if (String(a.dailyBlocked || '').includes(표식)) {
      쉬는중.push({ 계정: key, 나라: a.countryCode || '—', 플랫폼: a.platform || '—', 줄: a.previousDailyLine || '—', ...숫자들(최신, key, cut, now), 까닭: a.dailyBlocked });
    }
  }
  const 차례 = [판정들.쉼, 판정들.확인, 판정들.부족, 판정들.시험, 판정들.유지];
  표.sort((x, y) => 차례.indexOf(x.판정) - 차례.indexOf(y.판정) || x.계정.localeCompare(y.계정));
  return { 오늘, 표, 쉬는중, 뺀계정 };
}

const 수 = (v) => (v === null || v === undefined ? '—' : Number.isInteger(v) ? v.toLocaleString('en-US') : v.toFixed(1));

const 기준글 = `(기준: ${기준.최소편}편 이상이고 가운데값 ${기준.가운데값}회 미만이고 최고 ${기준.최고}회 미만)`;
function 쉼글(key, row, 오늘) {
  return `${오늘} ${표식} · 유호님 12-14 지시) — 28일 ${row.편수}편 · 조회 가운데값 ${수(row.가운데값)}회 · 최고 ${수(row.최고)}회`
    + `${기준글}. 되살리기: node tools/판본쉬기.js --되살리기 ${key}`;
}

/** 계정 객체의 한 칸을 제자리에서 다른 이름으로 바꾸고, 그 뒤에 칸들을 끼운다(나머지 칸 차례는 그대로) */
function 칸바꾸기(obj, from, to, value, after = {}) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === from) { out[to] = value; Object.assign(out, after); } else if (!(k in after) && k !== to) out[k] = v;
  }
  return out;
}

// 칸이 있는가는 값의 참 · 거짓이 아니라 칸 자체로 본다(검수 GA7 — 빈 글자 dailyOff · null previousDailyLine도 있는 칸이다)
const 칸있음 = (a, k) => Object.prototype.hasOwnProperty.call(a, k);
const 글자그대로 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 이 도구가 쓴 그대로의 쉼 글인가(검수 GA3, 다시 검수 GA3) — 앞뒤나 기준 괄호 안에 플랫폼 경고 같은 다른 까닭을 덧붙였거나 고친 글이면
// 되살리지 않는다(새 까닭이 사라지지 않게). 바뀌는 곳은 날짜와 세 숫자뿐이고 나머지는 쉼글과 한 글자도 다르지 않아야 한다.
const 쉼글꼴 = (key) => new RegExp(`^\\d{4}-\\d{2}-\\d{2} ${글자그대로(표식)} · 유호님 12-14 지시\\) — 28일 \\d+편 · 조회 가운데값 (?:—|[0-9][0-9,]*(?:\\.[0-9])?)회 · 최고 (?:—|[0-9][0-9,]*)회`
  + `${글자그대로(기준글)}\\. 되살리기: node tools/판본쉬기\\.js --되살리기 ${글자그대로(key)}$`);

/** 쉼 판정 계정을 원장(파싱한 객체)에서 쉬게 한다 — 바꾼 계정과 건드리지 않은 까닭을 돌려준다 */
function 쉬기적용(ledger, 표, 오늘) {
  const accounts = ledger.accounts || {};
  const 바꿈 = [];
  const 건너뜀 = [];
  for (const row of 표) {
    if (row.판정 !== 판정들.쉼) continue;
    const a = accounts[row.계정];
    // 판정 밖 계정은 표에 들 수 없지만, 원장이 판정 뒤에 바뀌었을 때를 위해 한 번 더 막는다
    if (!a || !a.dailyLine || !대상인가(a) || (시험채널.includes(row.계정) && 오늘 <= 시험끝)) { 건너뜀.push({ 계정: row.계정, 까닭: '판정 밖 계정이거나 원장이 바뀌었다' }); continue; }
    if (칸있음(a, 'dailyBlocked') || 칸있음(a, 'dailyOff')) { 건너뜀.push({ 계정: row.계정, 까닭: `이미 막힘 칸이 있다 — ${String(a.dailyBlocked ?? a.dailyOff).slice(0, 80)}` }); continue; }
    if (칸있음(a, 'previousDailyLine')) { 건너뜀.push({ 계정: row.계정, 까닭: `옛 줄 칸(previousDailyLine ${a.previousDailyLine})이 이미 있다` }); continue; }
    const 글 = 쉼글(row.계정, row, 오늘);
    accounts[row.계정] = 칸바꾸기(a, 'dailyLine', 'previousDailyLine', a.dailyLine, { dailyOff: 글, dailyBlocked: 글 });
    바꿈.push({ 계정: row.계정, 글 });
  }
  return { 바꿈, 건너뜀 };
}

/** 이 도구가 쉬게 한 계정 하나를 되돌린다 — 못 받으면 Error */
function 되살리기(ledger, key) {
  const accounts = ledger.accounts || {};
  const a = Object.prototype.hasOwnProperty.call(accounts, key) ? accounts[key] : null;
  if (!a) throw new Error(`원장에 없는 계정이다: ${key}`);
  if (칸있음(a, 'dailyLine')) throw new Error(`${key}는 이미 매일 줄(${a.dailyLine})에 있다`);
  if (!String(a.dailyBlocked || '').includes(표식) || typeof a.previousDailyLine !== 'string' || !a.previousDailyLine) {
    throw new Error(`${key}는 이 도구가 쉬게 한 계정이 아니다(dailyBlocked에 「${표식}」 표식과 previousDailyLine이 있어야 한다) — 다른 까닭으로 멈춘 계정은 손으로 정한다`);
  }
  if (a.dailyOff !== a.dailyBlocked || !쉼글꼴(key).test(a.dailyBlocked)) {
    throw new Error(`${key}의 dailyBlocked · dailyOff가 이 도구가 쓴 글 그대로가 아니다(다른 까닭이 덧붙었거나 고쳐졌다) — 그 까닭을 먼저 보고 손으로 정한다`);
  }
  const out = {};
  for (const [k, v] of Object.entries(a)) {
    if (k === 'previousDailyLine') out.dailyLine = v;
    else if (k !== 'dailyOff' && k !== 'dailyBlocked') out[k] = v;
  }
  accounts[key] = out;
  return out;
}

// 원장 파일 — 읽은 줄끝 · BOM 그대로 쓴다(작업본은 CRLF, git은 LF로 둔다)
function 원장읽기(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const bom = raw.charCodeAt(0) === 0xfeff;
  const body = bom ? raw.slice(1) : raw;
  return { ledger: JSON.parse(body), bom, crlf: body.includes('\r\n'), raw };
}
function 원장글(ledger, { bom, crlf }) {
  let text = `${JSON.stringify(ledger, null, 2)}\n`;
  if (crlf) text = text.replace(/\n/g, '\r\n');
  return (bom ? '﻿' : '') + text;
}
function 원장쓰기(file, read) {
  const tmp = `${file}.${process.pid}.${Date.now()}.판본쉬기.tmp`; // 프로세스마다 다른 임시 이름(검수 GA2)
  fs.writeFileSync(tmp, 원장글(read.ledger, read), 'utf8');
  fs.renameSync(tmp, file);
}
/** 원장을 막 읽은 판에 고침을 얹어 쓴다 — 고치는 동안 다른 쓰기가 파일을 바꿨으면 새 판을 다시 읽어 얹는다(검수 GA2 — 남의 저장을 덮지 않게).
 *  고침(ledger) → { 바뀜, … }. 바뀜이 거짓이면 쓰지 않는다. 고침이 던지면 쓰지 않고 그대로 던진다. */
// 같은 원장을 고치는 판본쉬기끼리는 OS 잠금으로 한 줄로 세운다(다시 검수 GA2 — 둘 다 비교를 넘긴 뒤 차례로 바꿔 끼우면 앞 저장이 사라진다).
// 잠금 파일은 저장소 밖 임시 폴더에 원장 경로별로 둔다. 프로세스가 끝나면 커널이 잠금을 거둔다.
const 잠금파일 = (file) => path.join(os.tmpdir(), `synk-판본쉬기-${crypto.createHash('sha1').update(path.resolve(file).toLowerCase()).digest('hex').slice(0, 16)}.lock.sqlite`);
function 원장고치기(file, 고침, { 시도 = 3, 기다림ms = 30000 } = {}) {
  const 잠금 = OS잠금(잠금파일(file), { 기다림ms });
  if (잠금.busy) throw new Error(`다른 판본쉬기가 ${Math.round(기다림ms / 1000)}초 넘게 같은 원장을 고치고 있다 — 끝난 뒤 다시 돌린다`);
  try {
    for (let i = 0; i < 시도; i += 1) {
      const read = 원장읽기(file);
      const 결과 = 고침(read.ledger);
      if (!결과 || !결과.바뀜) return 결과;
      if (fs.readFileSync(file, 'utf8') !== read.raw) continue; // 잠금 밖 다른 도구가 그사이 바꿈 — 다시 읽어 얹는다
      잠금.지키기();
      원장쓰기(file, read);
      return 결과;
    }
    throw new Error(`원장이 고치는 동안 ${시도}번 연달아 바뀌었다 — 다른 쓰기가 끝난 뒤 다시 돌린다`);
  } finally {
    잠금.풀기();
  }
}

/** 게시 성과 줄 — 못 읽는 줄이 하나라도 있으면 멈춘다(검수 GA6: 빠진 줄로 판정하면 최고 조회가 빠져 반응 있는 계정을 쉬게 할 수 있다) */
function 성과읽기(file) {
  const text = path.basename(file) === '게시성과.jsonl' ? require('./서버자동화/lib/게시장부.cjs').text(file) : fs.readFileSync(file, 'utf8');
  const out = [];
  const 깨짐 = [];
  text.replace(/^﻿/, '').split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    try { out.push(JSON.parse(l)); } catch { 깨짐.push(i + 1); }
  });
  if (깨짐.length) throw new Error(`${file}에서 JSON으로 못 읽는 줄 ${깨짐.length}개(${깨짐.slice(0, 5).join(', ')}번째 줄…) — 고친 뒤 다시 돌린다`);
  return out;
}

function 표글(out) {
  const lines = [`LAB 나라 판본 쉬기 판정 · ${out.오늘}(한국) 기준 최근 ${기준.일수}일 · 쉼 = ${기준.최소편}편 이상이고 조회 가운데값 ${기준.가운데값}회 미만이고 최고 ${기준.최고}회 미만`, '',
    '| 계정 | 나라 | 플랫폼 | 28일 편 | 가운데값 | 최고 | 판정 | 덧붙임 |', '|---|---|---|---|---|---|---|---|'];
  for (const r of out.표) {
    let 덧 = '';
    if (r.판정 === 판정들.시험) 덧 = `${시험끝}까지 시험(기준대로면 ${r.기준대로})`;
    else if (r.판정 === 판정들.확인) 덧 = `마지막 관측 게시 ${r.마지막게시 ? r.마지막게시.slice(0, 10) : '없음'} — 게시결과와 수집부터 본다`;
    lines.push(`| ${r.계정} | ${r.나라} | ${r.플랫폼} | ${r.편수} | ${수(r.가운데값)} | ${수(r.최고)} | ${r.판정} | ${덧} |`);
  }
  if (out.쉬는중.length) {
    lines.push('', `쉬는 계정 ${out.쉬는중.length}(이 도구가 쉬게 함 — 최근 숫자가 오르면 되살리기 후보):`);
    for (const r of out.쉬는중) lines.push(`- ${r.계정}: 28일 ${r.편수}편 · 가운데값 ${수(r.가운데값)} · 최고 ${수(r.최고)} → node tools/판본쉬기.js --되살리기 ${r.계정}`);
  }
  if (out.뺀계정.length) lines.push('', `판정 밖(몽골 본 계정 · 텔레그램): ${out.뺀계정.join(' · ')}`);
  return lines.join('\n');
}

const 쓰는법 = '쓰는 법: node tools/판본쉬기.js [--json] | --적용 | --되살리기 <계정>   (시험용 --원장 <파일> · --성과 <파일> · --지금 <ISO>)';
const 값옵션 = ['--원장', '--성과', '--지금', '--되살리기'];
const 홀옵션 = ['--json', '--적용'];

function main(argv) {
  // 모르는 옵션 · 값 없는 옵션은 멈춘다(검수 GA4 — 「--원장」 값을 빠뜨리면 시험 자료로 실제 원장을 바꿀 수 있었다)
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (값옵션.includes(a)) {
      if (argv[i + 1] === undefined || !String(argv[i + 1]).trim() || String(argv[i + 1]).startsWith('--') || argv.indexOf(a, i + 1) > -1) { console.error(`${a}에 값이 없거나(빈 글 포함) 두 번 왔다\n${쓰는법}`); return 2; }
      i += 1;
    } else if (!홀옵션.includes(a)) { console.error(`모르는 인자: ${a}\n${쓰는법}`); return 2; }
  }
  const value = (name) => { const i = argv.indexOf(name); return i > -1 ? argv[i + 1] : null; };
  const 원장파일 = path.resolve(value('--원장') || path.join(REPO, 'docs', '마케팅', 'sns-계정.json'));
  const 성과파일 = path.resolve(value('--성과') || path.join(REPO, 'docs', '_ops', '게시성과.jsonl'));
  const now = value('--지금') ? Date.parse(value('--지금')) : Date.now();
  const 살릴 = value('--되살리기');
  // 값 검사와 따로, 옵션이 왔다는 것만으로 다른 모드와 섞이지 않게 한다(다시 검수 GA1 — 빈 값이 거짓이라 적용으로 넘어갔다)
  if (!Number.isFinite(now) || (argv.includes('--되살리기') && (argv.includes('--적용') || argv.includes('--json')))) { console.error(쓰는법); return 2; }

  if (살릴) {
    let 줄;
    try {
      원장고치기(원장파일, (ledger) => { 줄 = 되살리기(ledger, 살릴).dailyLine; return { 바뀜: true }; });
    } catch (e) { console.error(e.message); return 2; }
    console.log(`되살림: ${살릴} — 매일 줄 ${줄}로 돌아갔다(dailyOff · dailyBlocked 지움). 다음 돌림표 · 판본할일부터 다시 셈한다.`);
    return 0;
  }

  let file;
  let rows;
  try { file = 원장읽기(원장파일); } catch (e) { console.error(`원장을 읽지 못했다 — ${e.message}`); return 2; }
  try { rows = 성과읽기(성과파일); } catch (e) { console.error(`게시 성과를 읽지 못했다 — ${e.message}`); return 2; }
  const out = 판정표({ accounts: file.ledger.accounts, ledgerRows: rows, now });
  if (argv.includes('--json')) console.log(JSON.stringify({ 기준, 시험채널, 시험끝, ...out }, null, 2));
  else console.log(표글(out));
  if (!argv.includes('--적용')) return 0;

  // 판정은 처음 읽은 원장으로, 쓰기는 막 다시 읽은 원장에 얹는다(쉬기적용이 그 판의 계정 칸을 다시 본다)
  let r;
  try {
    r = 원장고치기(원장파일, (ledger) => { const x = 쉬기적용(ledger, out.표, out.오늘); return { ...x, 바뀜: x.바꿈.length > 0 }; });
  } catch (e) { console.error(e.message); return 2; }
  console.log('');
  console.log(r.바꿈.length ? `쉬게 함 ${r.바꿈.length}: ${r.바꿈.map((x) => x.계정).join(' · ')}` : '쉬게 할 계정 없음');
  for (const x of r.건너뜀) console.log(`건드리지 않음: ${x.계정} — ${x.까닭}`);
  if (r.바꿈.length) console.log('아직 플랫폼에 안 건 그 계정의 돌림 판은 다음 node tools/돌림표.js --다시 --쓰기가 뺀다(이미 걸린 판은 그대로 나간다).');
  return 0;
}

module.exports = { 판정표, 판정, 쉬기적용, 되살리기, 가운데, 게시물별최신, 원장읽기, 원장쓰기, 원장고치기, 잠금파일, 성과읽기, 기준, 시험채널, 시험끝, 표식, 판정들 };
if (require.main === module) process.exit(main(process.argv.slice(2)));
