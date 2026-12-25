#!/usr/bin/env node
'use strict';
/**
 * 오리진 매일 동기화. Windows 예약 「SYNK 오리진 반응 장부」(매일 03:50)가 운영 사본에서 부른다. AI를 부르지 않는다.
 *
 *   node tools/오리진매일동기화.js [--상태 <파일>] [--장부 <파일>] [--요약 <파일>] [--하루 <파일>] [--급증 <파일>] [--행동목록 <파일>] [--걸주소 <파일>]
 *                                  [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--최소점수 <0..100>] [--장부미갱신] [--json]
 *                                  [--SHIFT원천 <폴더>] [--SHIFT상태 <폴더>]
 *
 * 1단계: 반응 판정을 돌려 어제까지 확정된 날을 <공용 작업본>/.tmp/오리진/반응장부.jsonl(git 밖)에 쌓는다(요약은 최근 7일만 남는다).
 * 2단계: 수집 연계를 미리 보기로만 돌린다(늘 실행: false). 한 단계가 실패해도 다른 단계는 돌린다.
 * 3단계(shift점검, 검수 r2 P2-5 · r3 P2-5 · r3 P1-A): <공용 작업본>/.tmp/수집/오리진/<어제 · 오늘>/SHIFT_줄.jsonl을 SHIFT적재분류.js로 적재하고(파일 · sha256마다
 *   한 번만, shift_state.sqlite의 ingested_files를 적재 트랜잭션 안에서 확인 · 기록), SHIFT 원장이 있으면 SHIFT만기추적.js 점검을 --실행으로 돌린다
 *   (관측 자료가 없는 만기는 확정하지 않고 관측대기로만 센다 · 재개 대조 · TTL · 자동 RSI).
 *   원천 파일이나 원장이 없으면 오류 없이 「건너뜀」 0건이다. 원장 자리는 --SHIFT상태 > SHIFT적재분류.js 기본상태폴더(SYNK_SHIFT_STATE_DIR → 원장 있는 자리 → 공용 작업본).
 *   자료 자리를 하나라도 따로 주고 --SHIFT상태를 주지 않으면 운영 SHIFT 원장을 건드리지 않고 건너뛴다(운영SHIFT보호).
 * 4단계(전환, 2026-12-25): tools/SNS전환/매일.cjs로 채널별 전환을 다시 세어 영상 편성이 읽는 자료를 새로 쓴다. 자료를 따로 받았거나 --상태를 준 실행은 건너뛴다.
 * 결과는 <공용 작업본>/.tmp/오리진/매일동기화_상태.json(git 밖)에 남긴다. 수집함 · 기각색인 · 판 · 요청.md는 고치지 않는다.
 * 자료 자리를 하나라도 따로 주면, --상태를 주지 않은 운영 상태 파일과 --장부를 주지 않은 운영 장부에 쓰지 않는다(운영상태보호 · 운영장부보호).
 * 자료를 따로 주면서 --상태 · --장부 · --SHIFT상태를 운영 상태 파일 · 반응 장부 · SHIFT 원장(또는 그것을 가리키는 링크)으로 주면 쓰기 전에 멈춘다.
 * SYNK_ORIGIN_SERVER_COLLECT_DIR가 운영 기본 원천 자리와 다른 자리면 자료를 따로 준 것으로 본다.
 * 쓰는 파일(상태 · 장부)과 그 잠금 파일이 읽는 자료나 서로와 겹치거나 판 · 원천 · 수집함 · docs · tools · tests 안이면 아무것도 쓰지 않고 멈춘다.
 * 따로 준 --상태 · --장부 자리에 다른 파일이 있으면 덮지 않는다.
 * 끝 코드: 0 모든 단계 정상(SHIFT 건너뜀 포함) · 1 오류 없이 하나 이상 잠김 · 2 오류나 틀린 인자.
 * 시험: node --test tests/오리진매일동기화.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { replaceFile } = require('./lib/backup-primitives.cjs');
const { 공용작업본 } = require('./lib/공용작업본.js');
const RSI = require('./lib/오리진RSI.js');
const 판 = require('./오리진판.js');
const 반응판정 = require('./오리진반응판정.js');
const 수집연계 = require('./오리진수집연계.js');
const 요약도구 = require('./사이트방문/요약.js');

const 저장소 = path.resolve(__dirname, '..');
const { 부서들 } = require('./lib/부서정의.cjs'); // 6영문 키 정본(2026-12-07 Wave 2A)
const 자료칸 = ['판', '요약', '하루', '급증', '행동목록', '걸주소', '원천', '수집함', '장부', 'SHIFT원천', 'SHIFT상태'];
const 쓰임 = '쓰임: node tools/오리진매일동기화.js [--상태 <파일>] [--장부 <파일>] [--요약 <파일>] [--하루 <파일>] [--급증 <파일>] [--행동목록 <파일>] [--걸주소 <파일>] [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--최소점수 <0..100>] [--장부미갱신] [--SHIFT원천 <폴더>] [--SHIFT상태 <폴더>] [--json]';

/** 운영 공용 작업본 뿌리. 시험은 SYNK_ORIGIN_SHARED_ROOT(SHIFT적재분류.js · 오리진판.js와 같은 환경 변수)로 모의 운영 뿌리를 준다. */
const 공용뿌리 = () => (process.env.SYNK_ORIGIN_SHARED_ROOT?.trim() ? path.resolve(process.env.SYNK_ORIGIN_SHARED_ROOT.trim()) : 공용작업본(저장소));
const 기본상태 = () => path.join(공용뿌리(), '.tmp', '오리진', '매일동기화_상태.json');
const 기본장부 = () => path.join(공용뿌리(), '.tmp', '오리진', '반응장부.jsonl');
const 기본원천 = () => path.join(공용뿌리(), '.tmp', '오리진', '수집서버');
const 상태상대 = ['docs', '오리진', '수집함', 'shift_state'];

function 인자읽기(argv) {
  const 켬 = ['장부미갱신', 'json'], 값칸 = ['상태', '최소점수', ...자료칸];
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const 이름 = argv[i].startsWith('--') ? argv[i].slice(2) : '';
    if (Object.hasOwn(o, 이름) || !(켬.includes(이름) || 값칸.includes(이름))) throw new RSI.RSI오류(`모르는 인자: ${argv[i]}\n${쓰임}`);
    if (켬.includes(이름)) { o[이름] = true; continue; }
    const v = argv[i += 1];
    if (!v || v.startsWith('--')) throw new RSI.RSI오류(`--${이름}의 값이 없다\n${쓰임}`);
    o[이름] = v;
  }
  if (o.최소점수 !== undefined) {
    if (!/^\d{1,3}$/.test(o.최소점수) || Number(o.최소점수) > 100) throw new RSI.RSI오류('--최소점수는 0~100 정수다');
    o.최소점수 = Number(o.최소점수);
  }
  return o;
}

/** 같은 파일인가(대소문자 · 링크 · 하드 링크를 푼다). */
function 같은파일(a, b) {
  if (RSI.정규경로(a) === RSI.정규경로(b)) return true;
  try { const [x, y] = [fs.statSync(a, { bigint: true }), fs.statSync(b, { bigint: true })]; return x.ino !== 0n && x.ino === y.ino && x.dev === y.dev; } catch { return false; }
}
/** 폴더 자체이거나 그 안인가. */
function 안인가(폴더, file) {
  const [뿌리, 것] = [RSI.정규경로(폴더), RSI.정규경로(file)];
  return 것 === 뿌리 || 것.startsWith(뿌리.endsWith(path.sep) ? 뿌리 : 뿌리 + path.sep);
}

/** 같은 파일이거나 한쪽이 다른 쪽의 안인가. 경로로 먼저 가려 불필요한 stat을 하지 않는다. */
const 겹침 = (a, b) => 안인가(a, b) || 안인가(b, a) || 같은파일(a, b);

const 객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function 상태파일확인(상태) {
  const st = fs.statSync(상태, { throwIfNoEntry: false });
  if (st?.isDirectory()) throw new RSI.RSI오류('상태 파일 자리가 폴더다');
  if (st) {
    let v = null;
    try { v = JSON.parse(fs.readFileSync(상태, 'utf8')); } catch { /* 상태 파일이 아니다 */ }
    if (!객체인가(v) || v.판 !== 1 || typeof v.실행때 !== 'string' || !Object.hasOwn(v, '운영상태보호')) throw new RSI.RSI오류(`상태 파일이 아닌 파일이라 덮지 않았다: ${path.basename(상태)}`);
  }
  return Boolean(st);
}

function 요약읽기확인(요약파일, 필수인가) {
  const 글 = RSI.읽기(요약파일);
  if (글 === null) {
    if (필수인가) throw new RSI.RSI오류('--요약의 자리가 없다');
    return null;
  }
  let s = null;
  try { s = JSON.parse(글.replace(/^\uFEFF/, '')); } catch { /* 손상 */ }
  const 완전 = Boolean(객체인가(s) && s.판 === 1 && typeof s.만든때 === 'string' && Number.isFinite(Date.parse(s.만든때))
    && 객체인가(s.방문) && typeof s.방문.상태 === 'string'
    && 객체인가(s.행동) && typeof s.행동.상태 === 'string');
  if (!완전) throw new RSI.RSI오류('방문 요약 파일이 손상되었거나 읽을 수 없다');
  return s;
}

function 상태쓰기(상태, 값) {
  fs.mkdirSync(path.dirname(상태), { recursive: true });
  const 본문 = `${JSON.stringify(값, null, 2)}\n`;
  const 임시 = `${상태}.${process.pid}.${Date.now()}.tmp`;
  const 있음 = 상태파일확인(상태);
  try {
    fs.writeFileSync(임시, 본문, 'utf8');
    if (!있음) {
      try { fs.linkSync(임시, 상태); return; }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    상태파일확인(상태);
    replaceFile(임시, 상태, { beforeRetry: () => { 상태파일확인(상태); return true; } });
  } finally { try { fs.unlinkSync(임시); } catch { /* 이미 옮겨졌다 */ } }
}

const 환경값 = (k) => String(process.env[k] || '').trim();
/**
 * 임시 판(SYNK_ORIGIN_BOARD_DIR) · 임시 수집함(SYNK_ORIGIN_INBOX_DIR)을 환경으로만 줘도 자료를 따로 받은 것으로 본다(검수 GB2).
 * 서버 스냅샷 자리(SYNK_ORIGIN_SERVER_COLLECT_DIR)도 실제 경로가 운영 기본 원천 자리와 다르면 따로 받은 자료다(검수 GA3).
 */
const 환경자료줌 = () => Boolean(환경값('SYNK_ORIGIN_INBOX_DIR')) || Boolean(환경값('SYNK_ORIGIN_BOARD_DIR'))
  || (Boolean(환경값('SYNK_ORIGIN_SERVER_COLLECT_DIR')) && RSI.정규경로(환경값('SYNK_ORIGIN_SERVER_COLLECT_DIR')) !== RSI.정규경로(기본원천()));
/** SHIFT 단계 기준으로 SHIFT 원장 밖 자료(판 · 원천 · 수집함 등 · SHIFT원천)를 따로 받았는가. */
const SHIFT밖자료줌 = (o) => Object.keys(o).some((k) => 자료칸.includes(k) && k !== 'SHIFT상태') || 환경자료줌();

/**
 * 보호할 운영 뿌리들: 공용뿌리()(SYNK_ORIGIN_SHARED_ROOT)와 실제 공용 작업본 둘 다(검수 GA1 · GA10).
 * SYNK_ORIGIN_SHARED_ROOT를 모의 폴더로 줘도 실제 공용 작업본의 운영 상태 · 장부 · SHIFT 원장은 계속 막는다.
 */
const 중복없이 = (경로들) => [...new Map(경로들.map((p) => [RSI.정규경로(path.resolve(p)), path.resolve(p)])).values()];
function 운영뿌리들() {
  const 뿌리들 = [공용뿌리()];
  try { 뿌리들.push(공용작업본(저장소)); } catch { /* 실제 공용 작업본을 못 정해도 공용뿌리는 본다 */ }
  return 중복없이(뿌리들);
}
const 운영상태들 = () => 운영뿌리들().map((r) => path.join(r, '.tmp', '오리진', '매일동기화_상태.json'));
const 운영장부들 = () => 운영뿌리들().map((r) => path.join(r, '.tmp', '오리진', '반응장부.jsonl'));

/** 운영 SHIFT 원장 자리들: 운영 뿌리들 · 이 작업본의 shift_state, 뿌리마다 명시 없이 고른 기본 원장 자리(SYNK_SHIFT_STATE_DIR → 원장 있는 자리). */
function 운영SHIFT폴더들() {
  const 자리 = [...운영뿌리들().map((r) => path.join(r, ...상태상대)), path.join(저장소, ...상태상대)];
  for (const r of 운영뿌리들()) {
    try { 자리.push(require('./SHIFT적재분류.js').기본상태폴더(process.env, { 공용작업본: r })); } catch { /* 기본 자리를 못 정해도 위 자리는 본다 */ }
  }
  return 중복없이(자리);
}

/**
 * 자료를 따로 받은 실행이 명시한 출력(--상태 · --장부 · --SHIFT상태)이 운영 파일 · 원장과 같거나 겹치면 쓰기 전에 멈춘다(검수 GA2).
 * 임시 자료로 만든 결과가 운영 상태 · 반응 장부 · SHIFT 원장을 덮지 않게 한다.
 */
function 운영출력막기(o, 자료줌) {
  const 장부밖자료줌 = 자료칸.some((k) => k !== '장부' && o[k]) || 환경자료줌();
  if (자료줌 && o.상태 && 운영상태들().some((f) => 겹침(path.resolve(o.상태), f))) throw new RSI.RSI오류('자료를 따로 받았는데 --상태가 운영 상태 파일과 겹친다(운영 상태를 임시 자료로 덮지 않게 멈췄다)');
  if (장부밖자료줌 && o.장부 && 운영장부들().some((f) => 겹침(path.resolve(o.장부), f))) throw new RSI.RSI오류('자료를 따로 받았는데 --장부가 운영 반응 장부와 겹친다(운영 장부를 임시 자료로 덮지 않게 멈췄다)');
  if (SHIFT밖자료줌(o) && o.SHIFT상태) {
    const 든 = 운영SHIFT폴더들().find((d) => 겹침(path.resolve(o.SHIFT상태), path.resolve(d)));
    if (든) throw new RSI.RSI오류('자료를 따로 받았는데 --SHIFT상태가 운영 SHIFT 원장 자리와 겹친다(운영 SHIFT 원장을 임시 자료로 덮지 않게 멈췄다)');
  }
}

/** 쓸 자리를 정하고, 읽는 자료를 덮을 자리면 멈춘다. */
function 자리정하기(o) {
  const 공용 = 공용뿌리();
  const 방문폴더 = process.env.SYNK_SITE_VISITS_LEDGER || path.join(공용, '.tmp', '사이트방문');
  const 파일들 = {
    요약: o.요약 || 요약도구.요약자리(), 하루: o.하루 || path.join(방문폴더, '하루.jsonl'), 급증: o.급증 || path.join(방문폴더, '급증.json'),
    행동목록: o.행동목록 || path.join(__dirname, '사이트방문', '핵심행동목록.json'), 걸주소: o.걸주소 || path.join(저장소, 'docs', '오리진', '지금걸주소.json'),
  };
  const 폴더들 = [
    ['판', 판.판폴더({ 폴더: o.판 })], ['판', 판.판폴더()],
    ...[o.원천, process.env.SYNK_ORIGIN_SERVER_COLLECT_DIR, path.join(공용, '.tmp', '오리진', '수집서버')].filter(Boolean).map((d) => ['원천', d]),
    ...[o.수집함, process.env.SYNK_ORIGIN_INBOX_DIR].filter(Boolean).map((d) => ['수집함', d]),
    ...[저장소, 공용].flatMap((뿌리) => [path.join('docs', '오리진', '판'), path.join('docs', '오리진', '수집함'), 'docs', 'tools', 'tests'].map((d) => [d, path.join(뿌리, d)])),
  ];
  const 자료줌 = 자료칸.some((k) => o[k]) || 환경자료줌();
  운영출력막기(o, 자료줌);
  const 운영상태보호 = 자료줌 && !o.상태;
  const 운영장부보호 = 자료줌 && !o.장부;
  const 장부 = path.resolve(o.장부 || 기본장부());
  const 상태 = 운영상태보호 ? null : path.resolve(o.상태 || 기본상태());
  const 쓸것 = (상태 ? [['상태', 상태], ['장부', 장부]] : [['장부', 장부]]).flatMap(([이름, f]) => [[이름, f], [`${이름} 잠금`, `${f}.lock`]]);
  for (const [이름, f] of 쓸것) {
    const 든 = 폴더들.find(([, d]) => 겹침(path.resolve(d), f));
    if (든) throw new RSI.RSI오류(`${이름} 파일이 ${든[0]} 폴더와 겹친다(읽는 자료를 덮지 않게 멈췄다)`);
    const 읽는 = Object.entries(파일들).find(([, x]) => 같은파일(path.resolve(x), f));
    if (읽는) throw new RSI.RSI오류(`${이름} 파일이 ${읽는[0]}과 같은 파일이다(읽는 자료를 덮지 않게 멈췄다)`);
    if (fs.statSync(f, { throwIfNoEntry: false })?.isDirectory()) throw new RSI.RSI오류(`${이름} 파일 자리가 폴더다`);
  }
  const 상태것 = 쓸것.filter(([이름]) => 이름.startsWith('상태')), 장부것 = 쓸것.filter(([이름]) => 이름.startsWith('장부'));
  for (const [이름1, a] of 상태것) {
    const 맞섬 = 장부것.find(([, b]) => 겹침(a, b));
    if (맞섬) throw new RSI.RSI오류(`${이름1} 파일과 ${맞섬[0]} 파일의 자리가 겹친다(서로 덮지 않게 멈췄다)`);
  }
  const 장부st = fs.statSync(장부, { throwIfNoEntry: false });
  if (장부st && o.장부 && !반응판정.줄읽기(장부).줄들.some(반응판정.장부줄인가)) throw new RSI.RSI오류(`반응 장부가 아닌 파일이라 덮지 않았다: ${path.basename(장부)}`);
  if (상태) 상태파일확인(상태);
  return { 운영상태보호, 운영장부보호, 상태, 장부, 요약: path.resolve(파일들.요약), 자료줌 };
}

const 고름 = (o, 칸들) => Object.fromEntries(칸들.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const 실패 = (e) => ({ 상태: e.코드 === 1 ? '잠김' : '오류', 오류: e.message });

async function 반응단계(o, 지금ms, 자리) {
  try {
    // 파일이 아직 없는 것(첫 실행)은 정상이고, 있는데 손상되었거나 필수 칸이 빠진 것은 오류다. 한 번만 읽어 판정에 그대로 넘긴다.
    const 요약값 = 요약읽기확인(자리.요약, Boolean(o.요약));
    // 장부는 자리정하기가 검사한 바로 그 자리를 넘긴다(검사한 자리와 쓰는 자리가 갈라지지 않게).
    const r = 반응판정.판정하기({ ...고름(o, ['판', '요약', '하루', '급증', '행동목록', '걸주소', '장부미갱신']), ...(자리.장부 ? { 장부: 자리.장부 } : {}), ...(자리.운영장부보호 ? { 장부미갱신: true } : {}), 요약값, 현재ms: 지금ms, 성과: true, 보고근거: true });
    const 판정별건수 = {};
    for (const x of r.결과) 판정별건수[x.판정] = (판정별건수[x.판정] || 0) + 1;
    const 기본 = { 날: r.날, 요약읽음: r.요약읽음, 급증: r.급증, 장부줄: r.장부줄, 운영장부보호: 자리.운영장부보호, 깨진줄: r.깨진줄, 판정별건수, 장수: r.결과.length };
    let 단계 = '도구 불러오기';
    try {
      const { 운영보고, 담당표, 운영뿌리 } = await import('./오리진성과보고.mjs');
      단계 = '본질의 담당 표 읽기';
      const 표 = 담당표();
      단계 = '후속 판정과 보고 계산';
      return { ...기본, 상태: '정상', 성과: await 운영보고(r, 지금ms, 표, 자리.자료줌 || o.상태 ? null : 운영뿌리()) };
    } catch (e) {
      // 장부 반영은 이미 끝났다. 재실행으로 덮지 않고 갱신 건수와 원래 판정을 남긴다.
      const 종류 = ['ENOENT', 'EACCES', 'ERR_MODULE_NOT_FOUND'].includes(e?.code) ? e.code
        : e instanceof TypeError ? '자료 형식 오류' : e instanceof SyntaxError ? '구문 오류' : '확인 필요';
      return { ...기본, 상태: '오류', 오류: '성과 보고 중 ' + 단계 + ' 단계에서 실패했습니다 (' + 종류 + ')', 성과: null };
    }
  } catch (e) { return 실패(e); }
}

async function 수집단계(o, 지금ms) {
  try {
    for (const k of ['원천', '수집함']) if (o[k] && !fs.existsSync(path.resolve(o[k]))) throw new RSI.RSI오류(`--${k}의 자리가 없다`);
    // 환경으로 준 수집함 자리가 없으면 빈 자료로 오판하지 않고 멈춘다(검수 GB8).
    if (!o.수집함 && process.env.SYNK_ORIGIN_INBOX_DIR && !fs.existsSync(path.resolve(process.env.SYNK_ORIGIN_INBOX_DIR))) throw new RSI.RSI오류('SYNK_ORIGIN_INBOX_DIR의 자리가 없다');
    const 자리 = { ...(process.env.SYNK_ORIGIN_INBOX_DIR ? { 수집함: process.env.SYNK_ORIGIN_INBOX_DIR } : {}), ...고름(o, ['원천', '수집함']), 판: 판.판폴더({ 폴더: o.판 }) };
    let r, s;
    // 두 번 읽는 사이에 새 스냅샷이 들어오면 한 번 더 읽고, 그래도 다르면 다른 시점을 섞지 않는다.
    for (let i = 0; i < 2; i += 1) {
      r = await 수집연계.동기화({ ...자리, ...고름(o, ['최소점수']), 지금: 지금ms, 실행: false });
      s = await 수집연계.요약({ ...자리, 상위: Number.MAX_SAFE_INTEGER });
      if (r.스냅샷.최신순번 === s.최신순번) break;
    }
    if (r.스냅샷.최신순번 !== s.최신순번) return { 상태: '오류', 오류: '스냅샷을 읽는 도중 원천이 바뀌었다' };
    const 셈 = (목록, d) => 목록.filter((x) => x.부서 === d).length;
    return {
      상태: '정상', 스냅샷수: r.스냅샷.정상, 불량스냅샷수: r.스냅샷.불량.length, 최신순번: r.스냅샷.최신순번, 유입예정: r.유입.length, 요청마감예정: r.마감.length,
      부서별: Object.fromEntries(부서들.map((d) => [d, { 구현가능: 셈(s.구현가능, d), 조사필요: 셈(s.조사필요, d) }])), 알림: r.알림,
    };
  } catch (e) { return 실패(e); }
}

/**
 * SHIFT 일일 적재 · 만기 점검(shift점검). 실패해도 다른 단계는 이미 돌았고, 결과에는 건수와 짧은 오류 글만 남긴다(원문 · 주소 없음).
 * 적재(검수 r3 P2-5): 어제 · 오늘 두 날의 <원천>/<YYYY-MM-DD>/SHIFT_줄.jsonl을 훑고, 파일마다 shift_state.sqlite의 ingested_files
 *   (file_key = <날>/SHIFT_줄.jsonl, sha256)를 적재와 같은 BEGIN IMMEDIATE 안에서 확인 · 기록한다. 같은 파일을 동시에 두 번 불러도 한 번만 들고,
 *   실행 뒤에 생긴 당일 파일(다음 날 「어제」로 다시 본다)이나 내용이 바뀐 파일은 빠짐없이 한 번만 들인다. 옛 적재기록.json(날 → 해시 16자)도 존중한다.
 * 점검(검수 r3 신규 P1-A): 관측 자료가 없으면 D10 · D30을 「관측 불가」로 확정(고유 키 소진)하지 않고 만기 도래 관측대기 건수만 보고한다.
 *   오늘 원천 폴더에 SHIFT_관측.jsonl(한 줄 JSON 관측)이 있으면 그 신호들만 판정을 확정한다.
 */
async function SHIFT단계(o, 지금ms) {
  const 날 = RSI.한국날(지금ms);
  try {
    const 적재 = require('./SHIFT적재분류.js');
    const 만기 = require('./SHIFT만기추적.js');
    // 최종 자리를 먼저 정한다. 원장 자리: --SHIFT상태 > SHIFT적재분류.js의 단일 정본 기본상태폴더(SYNK_SHIFT_STATE_DIR → 원장 있는 자리 → 공용 작업본)
    const 상태폴더 = 적재.기본상태폴더(process.env, { 상태폴더: o.SHIFT상태 || null });
    const 원천뿌리 = o.SHIFT원천 ? path.resolve(o.SHIFT원천) : path.join(공용뿌리(), '.tmp', '수집', '오리진');
    // 운영과 다른 자료를 쓰는 실행인가(검수 Fable P1-1 · P1-2): 인자 유무가 아니라 최종 원천 자리로 판정한다.
    // --SHIFT원천만 줬거나 SYNK_ORIGIN_SHARED_ROOT만 모의 뿌리로 줘도 원천이 실제 운영 원천 뿌리와 다르면 다른 자료다.
    let 실제운영SHIFT원천뿌리 = null;
    try { 실제운영SHIFT원천뿌리 = path.join(공용작업본(저장소), '.tmp', '수집', '오리진'); } catch { /* 못 정하면 다른 자료로 본다 */ }
    // --SHIFT원천은 인자 유무가 아니라 바로 뒤의 실제 경로 비교로 판정한다(검수 GA1: 운영 원천을 명시해도 정상 적재).
    const 다른자료 = 자료칸.some((k) => k !== 'SHIFT상태' && k !== 'SHIFT원천' && o[k]) || 환경자료줌() || !실제운영SHIFT원천뿌리 || !같은파일(원천뿌리, 실제운영SHIFT원천뿌리);
    if (다른자료 && 운영SHIFT폴더들().some((d) => 겹침(상태폴더, path.resolve(d)))) {
      // --SHIFT상태를 명시했으면 오류로 멈추고, 기본값으로 골라진 자리면 운영 원장을 열지도 쓰지도 않고 건너뛴다.
      if (o.SHIFT상태) throw new RSI.RSI오류('자료를 따로 받았는데 --SHIFT상태가 운영 SHIFT 원장 자리와 겹친다(운영 SHIFT 원장을 임시 자료로 덮지 않게 멈췄다)');
      return { 상태: '건너뜀', 까닭: '운영과 다른 자료를 쓰는 실행이라 운영 SHIFT 원장을 건드리지 않았다(--SHIFT상태로 임시 원장 자리를 주라)', 적재: 0, 점검: 0 };
    }
    const 결과 = { 상태: '정상', 날, 적재: 0, 적재요약: null, 적재파일: [], 점검: 0, 관측대기: 0, 재개후보: 0, TTL만료: 0, 재심: 0, rsi: false, 까닭: [] };
    const 옛기록 = 적재.json읽기(path.join(상태폴더, '적재기록.json'), {}) || {};
    const 합 = (a, b) => Object.fromEntries(Object.keys(b).map((k) => [k, (a?.[k] || 0) + (b[k] || 0)]));
    let 원천있음 = false;
    for (const 그날 of [적재.날더하기(날, -1), 날]) {
      const 원천파일 = path.join(원천뿌리, 그날, 'SHIFT_줄.jsonl');
      if (!fs.existsSync(원천파일)) continue;
      원천있음 = true;
      // 한 번만 읽은 같은 버퍼로 sha256과 JSONL 파싱을 함께 한다(검수 r4 P2-4): 해시와 파싱 사이에 파일이 바뀌어도 어긋나지 않는다.
      const buf = fs.readFileSync(원천파일);
      const sha = require('node:crypto').createHash('sha256').update(buf).digest('hex');
      const file_key = `${그날}/SHIFT_줄.jsonl`;
      const 앞 = 적재.적재기록보기(상태폴더, file_key);
      if ((앞 && 앞.sha256 === sha) || (!앞 && 옛기록[그날] === sha.slice(0, 16))) { 결과.까닭.push(`${그날} 원천은 이미 적재했다`); continue; }
      const 줄들 = 적재.줄풀기(buf.toString('utf8'));
      // 구버전(ingested_files만 있고 ingested_lines 없음) · 옛 적재기록.json으로 이미 처리한 파일이면 알려, 다시 읽힌 기존 줄을 전재로 세지 않게 한다(검수 Astra r2 P1 #14).
      // 검수 Astra r4 P1-9: 정책 경보 날짜는 원천 파일 날(그날)이 아니라 실제 처리일(날)이다(전날 파일에서 뒤늦게 공식 확인된 경보가 오늘 브리핑에 든다).
      const r = await 적재.적재(줄들, { 상태폴더, 날짜: 그날, 경보날짜: 날, 파일기록: { file_key, sha256: sha }, 이전적재있음: Boolean(앞 || 옛기록[그날]) });
      if (r.건너뜀) { 결과.까닭.push(`${그날} 원천은 이미 적재했다(동시 실행)`); continue; }
      // 같은 날 파일에 줄이 덧붙으면 sha256이 바뀌어 다시 적재하지만, 이미 든 줄은 ingested_lines로 건너뛴다(새 줄만 센다, 검수 Astra P1).
      결과.적재 += r.요약.입력 - (r.요약.기적재건너뜀 || 0); // 수집 전용 줄을 제외한 SHIFT 입력만 센다.
      결과.적재파일.push(그날);
      결과.적재요약 = 합(결과.적재요약, { 신호새로: r.요약.신호새로, 전재묶음: r.요약.전재묶음, 동결: r.요약.동결, 병목새로: r.요약.병목새로, 증거새로: r.요약.증거새로, 정책경보: r.요약.정책경보, 급행실험: r.요약.급행실험, 거절: r.요약.거절.length });
    }
    if (!원천있음) 결과.까닭.push('어제 · 오늘 SHIFT 원천 파일이 없다');
    const 원장있음 = ['shift_state.sqlite', 'opportunities.jsonl', 'signals.jsonl'].some((f) => fs.existsSync(path.join(상태폴더, f)));
    if (원장있음) {
      // 밀린 관측(검수 Astra P1): 하루 이틀 멈췄다 돌아와도 D10 당일 폴더의 SHIFT_관측.jsonl을 놓치지 않게 최근 폴더를 날짜 오름차순으로 모두 읽어
      // 하나의 표로 합친다. 검수 Astra r4 P1-6: 공개 당일 발견 신호는 D10과 D30 사이가 20일이라, D30에 처음 동기화해도 D10 폴더가 들도록 35일을 본다.
      const 관측맵 = new Map();
      const 시작날 = 적재.날더하기(날, -35);
      let 날폴더들 = [];
      try { 날폴더들 = fs.readdirSync(원천뿌리).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= 시작날 && d <= 날).sort(); } catch { /* 원천 뿌리가 없다 */ }
      for (const d of 날폴더들) {
        const 관측파일 = path.join(원천뿌리, d, 'SHIFT_관측.jsonl');
        if (!fs.existsSync(관측파일)) continue;
        // 각 관측에 관측일(줄의 관측일 · 날짜 → 원래 폴더 날)을 붙여(검수 Astra r2 P1 #13) 관측읽기와 같은 공용 관측합치기로 쌓는다(검수 Astra r4 P1-5):
        // 명시 회차 키와 회차 없는 키 모두 날짜별 배열(같은 관측일이면 최신 줄, 관측일 오름차순)이라 한 파일 · 여러 폴더의 다른 날 관측이 사라지지 않는다.
        // 점검은 회차 창에 맞고 실행일 이전인 관측을 고른다(11-13 D10 · 11-27 D30, 미래 관측일 무시).
        만기.관측합치기(관측맵, 적재.줄읽기(관측파일), { 기본관측일: d });
      }
      const p = await 만기.점검({ 상태폴더, 오늘: 날, 실행: true, 관측: 관측맵.size ? 관측맵 : null });
      Object.assign(결과, { 점검: p.처리.length, 관측대기: p.관측대기.length, 재개후보: p.재개후보.length, TTL만료: p.TTL만료.length, 재심: p.재심.length, rsi: Boolean(p.rsi?.적용) });
      if (p.관측대기.length) 결과.까닭.push(`관측 자료가 없어 만기 ${p.관측대기.length}건은 판정을 확정하지 않고 관측대기로 두었다`);
    } else 결과.까닭.push('SHIFT 원장이 아직 없다');
    if (!결과.적재 && !원장있음) 결과.상태 = '건너뜀';
    결과.까닭 = 결과.까닭.join(', ') || null;
    return 결과;
  } catch (e) {
    // 원장오류의 종료 4(다른 실행이 원장을 쥠)는 잠김, 나머지는 오류. 글은 짧게 잘라 남긴다.
    return { 상태: e?.종료 === 4 ? '잠김' : '오류', 날, 오류: String(e?.message || e).slice(0, 300), 적재: 0, 점검: 0 };
  }
}

async function 동기화하기(o = {}) {
  const 지금ms = 판.지금ms(o);
  const 자리 = 자리정하기(o);
  const 값 = {
    판: 1, 실행때: new Date(지금ms).toISOString(), 날: RSI.한국날(지금ms), 운영상태보호: 자리.운영상태보호, 상태파일: 자리.상태,
    반응: await 반응단계(o, 지금ms, 자리), 수집: await 수집단계(o, 지금ms), shift: await SHIFT단계(o, 지금ms),
    전환: 자리.자료줌 || o.상태 || 운영뿌리들().length > 1 ? { 상태: '건너뜀' } : require('./SNS전환/매일.cjs').daily(),
  };
  if (자리.상태) {
    RSI.잠그고(자리.상태, 5000, () => {
      상태쓰기(자리.상태, 값);
    });
  }
  return 값;
}

function 끝코드(값) {
  const 상태들 = [값.반응.상태, 값.수집.상태, 값.shift?.상태, 값.전환?.상태];
  return 상태들.includes('오류') ? 2 : 상태들.includes('잠김') ? 1 : 0;
}

function 글로(값) {
  const { 반응: a, 수집: b } = 값;
  const 줄 = [`[오리진 매일 동기화] ${값.날}`];
  if (a.상태 !== '정상') 줄.push(`반응 판정 ${a.상태}: ${a.오류}`);
  else {
    if (a.성과) 줄.push(...a.성과.요점, '후속 제안 ' + a.성과.후속수 + '건');
    const 건수 = Object.entries(a.판정별건수).map(([k, n]) => `${k} ${n}`).join(', ');
    줄.push(`반응 판정: 장 ${a.장수}개${건수 ? `(${건수})` : ''}, ${a.장부줄 === null ? '장부에 쓰지 않음' : `장부 ${a.장부줄}줄`}${a.요약읽음 ? '' : ', 방문 요약을 읽지 못함'}${a.급증 ? ', 방문 급증이 풀리지 않음' : ''}${a.깨진줄 ? `, 깨진 줄 ${a.깨진줄}개` : ''}`);
  }
  if (b.상태 !== '정상') 줄.push(`수집 연계 ${b.상태}: ${b.오류}`);
  else {
    줄.push(`수집 연계(미리 보기): 스냅샷 ${b.스냅샷수}개(최신 순번 ${b.최신순번 ?? '없음'})${b.불량스냅샷수 ? `, 쓰지 않은 스냅샷 ${b.불량스냅샷수}개` : ''}, 유입 예정 ${b.유입예정}, 요청 마감 예정 ${b.요청마감예정}`);
    줄.push(`  구현가능/조사필요: ${부서들.map((d) => `${d} ${b.부서별[d].구현가능}/${b.부서별[d].조사필요}`).join(', ')}`);
    for (const x of b.알림) 줄.push(`  ! ${x}`);
  }
  const c = 값.shift;
  if (c) {
    if (c.상태 === '오류' || c.상태 === '잠김') 줄.push(`SHIFT 점검 ${c.상태}: ${c.오류}`);
    else if (c.상태 === '건너뜀') 줄.push(`SHIFT 점검 건너뜀(0건): ${c.까닭}`);
    else 줄.push(`SHIFT 점검: 적재 ${c.적재}줄, 만기 처리 ${c.점검}건, 관측대기 ${c.관측대기 ?? 0}건, 재개 후보 ${c.재개후보}, 실험 TTL 만료 ${c.TTL만료}, 의무 재심 ${c.재심}${c.rsi ? ', RSI 실행' : ''}${c.까닭 ? ` (${c.까닭})` : ''}`);
  }
  if (값.전환) 줄.push(`채널별 전환 집계 ${값.전환.상태}${값.전환.오류 ? `: ${값.전환.오류}` : ''}`);
  줄.push(값.운영상태보호 ? '자료를 따로 받았고 --상태가 없어 운영 상태 파일에 쓰지 않았다' : `상태 파일: ${값.상태파일}`);
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2)) {
  try {
    const o = 인자읽기(argv);
    const 값 = await 동기화하기(o);
    console.log(o.json ? JSON.stringify(값, null, 2) : 글로(값));
    return 끝코드(값);
  } catch (e) {
    console.error(e.코드 ? e.message : `오리진 매일 동기화 실패: ${e.message}`);
    return 2;
  }
}

module.exports = { 기본상태, 인자읽기, 동기화하기, SHIFT단계, 끝코드, 글로, main };
if (require.main === module) main().then((c) => { process.exitCode = c; });
