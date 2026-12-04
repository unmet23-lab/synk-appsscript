#!/usr/bin/env node
'use strict';
/**
 * 오리진 매일 동기화. Windows 예약 「SYNK 오리진 반응 장부」(매일 03:50)가 운영 사본에서 부른다. AI를 부르지 않는다.
 *
 *   node tools/오리진매일동기화.js [--상태 <파일>] [--장부 <파일>] [--요약 <파일>] [--하루 <파일>] [--급증 <파일>] [--행동목록 <파일>] [--걸주소 <파일>]
 *                                  [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--최소점수 <0..100>] [--장부미갱신] [--json]
 *
 * 1단계: 반응 판정을 돌려 어제까지 확정된 날을 <공용 작업본>/.tmp/오리진/반응장부.jsonl(git 밖)에 쌓는다(요약은 최근 7일만 남는다).
 * 2단계: 수집 연계를 미리 보기로만 돌린다(늘 실행: false). 한 단계가 실패해도 다른 단계는 돌린다.
 * 결과는 <공용 작업본>/.tmp/오리진/매일동기화_상태.json(git 밖)에 남긴다. 수집함 · 기각색인 · 판 · 요청.md는 고치지 않는다.
 * 자료 자리를 하나라도 따로 주면, --상태를 주지 않은 운영 상태 파일과 --장부를 주지 않은 운영 장부에 쓰지 않는다(운영상태보호 · 운영장부보호).
 * 쓰는 파일(상태 · 장부)과 그 잠금 파일이 읽는 자료나 서로와 겹치거나 판 · 원천 · 수집함 · docs · tools · tests 안이면 아무것도 쓰지 않고 멈춘다.
 * 따로 준 --상태 · --장부 자리에 다른 파일이 있으면 덮지 않는다.
 * 끝 코드: 0 두 단계 모두 정상 · 1 오류 없이 하나 이상 잠김 · 2 오류나 틀린 인자.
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
const 부서들 = ['LAB', 'SHIFT', 'PULSE', 'PATH'];
const 자료칸 = ['판', '요약', '하루', '급증', '행동목록', '걸주소', '원천', '수집함', '장부'];
const 쓰임 = '쓰임: node tools/오리진매일동기화.js [--상태 <파일>] [--장부 <파일>] [--요약 <파일>] [--하루 <파일>] [--급증 <파일>] [--행동목록 <파일>] [--걸주소 <파일>] [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--최소점수 <0..100>] [--장부미갱신] [--json]';

const 기본상태 = () => path.join(공용작업본(저장소), '.tmp', '오리진', '매일동기화_상태.json');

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

/** 같은 파일이거나 한쪽이 다른 쪽의 안인가. */
const 겹침 = (a, b) => 같은파일(a, b) || 안인가(a, b) || 안인가(b, a);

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

/** 쓸 자리를 정하고, 읽는 자료를 덮을 자리면 멈춘다. */
function 자리정하기(o) {
  const 공용 = 공용작업본(저장소);
  const 방문폴더 = process.env.SYNK_SITE_VISITS_LEDGER || path.join(공용, '.tmp', '사이트방문');
  const 파일들 = {
    요약: o.요약 || 요약도구.요약자리(), 하루: o.하루 || path.join(방문폴더, '하루.jsonl'), 급증: o.급증 || path.join(방문폴더, '급증.json'),
    행동목록: o.행동목록 || path.join(__dirname, '사이트방문', '핵심행동목록.json'), 걸주소: o.걸주소 || path.join(저장소, 'docs', '오리진', '지금걸주소.json'),
  };
  const 폴더들 = [
    ['판', 판.판폴더({ 폴더: o.판 })], ['판', 판.판폴더()],
    ...[o.원천, process.env.SYNK_ORIGIN_SERVER_COLLECT_DIR, path.join(공용, '.tmp', '오리진', '수집서버')].filter(Boolean).map((d) => ['원천', d]),
    ...(o.수집함 ? [['수집함', o.수집함]] : []),
    ...[저장소, 공용].flatMap((뿌리) => [path.join('docs', '오리진', '판'), path.join('docs', '오리진', '수집함'), 'docs', 'tools', 'tests'].map((d) => [d, path.join(뿌리, d)])),
  ];
  const 자료줌 = 자료칸.some((k) => o[k]);
  const 운영상태보호 = 자료줌 && !o.상태;
  const 운영장부보호 = 자료줌 && !o.장부;
  const 장부 = path.resolve(o.장부 || path.join(공용, '.tmp', '오리진', '반응장부.jsonl'));
  const 상태 = 운영상태보호 ? null : path.resolve(o.상태 || 기본상태());
  const 쓸것 = (상태 ? [['상태', 상태], ['장부', 장부]] : [['장부', 장부]]).flatMap(([이름, f]) => [[이름, f], [`${이름} 잠금`, `${f}.lock`]]);
  for (const [이름, f] of 쓸것) {
    const 읽는 = Object.entries(파일들).find(([, x]) => 같은파일(path.resolve(x), f));
    if (읽는) throw new RSI.RSI오류(`${이름} 파일이 ${읽는[0]}과 같은 파일이다(읽는 자료를 덮지 않게 멈췄다)`);
    const 든 = 폴더들.find(([, d]) => 겹침(path.resolve(d), f));
    if (든) throw new RSI.RSI오류(`${이름} 파일이 ${든[0]} 폴더와 겹친다(읽는 자료를 덮지 않게 멈췄다)`);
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
  return { 운영상태보호, 운영장부보호, 상태, 요약: path.resolve(파일들.요약) };
}

const 고름 = (o, 칸들) => Object.fromEntries(칸들.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const 실패 = (e) => ({ 상태: e.코드 === 1 ? '잠김' : '오류', 오류: e.message });

function 반응단계(o, 지금ms, 자리) {
  try {
    // 파일이 아직 없는 것(첫 실행)은 정상이고, 있는데 손상되었거나 필수 칸이 빠진 것은 오류다. 한 번만 읽어 판정에 그대로 넘긴다.
    const 요약값 = 요약읽기확인(자리.요약, Boolean(o.요약));
    const r = 반응판정.판정하기({ ...고름(o, ['판', '요약', '하루', '장부', '급증', '행동목록', '걸주소', '장부미갱신']), ...(자리.운영장부보호 ? { 장부미갱신: true } : {}), 요약값, 현재ms: 지금ms, 초안: true });
    const 판정별건수 = {};
    for (const x of r.결과) 판정별건수[x.판정] = (판정별건수[x.판정] || 0) + 1;
    return { 상태: '정상', 날: r.날, 요약읽음: r.요약읽음, 급증: r.급증, 장부줄: r.장부줄, 운영장부보호: 자리.운영장부보호, 깨진줄: r.깨진줄, 판정별건수, 장수: r.결과.length };
  } catch (e) { return 실패(e); }
}

async function 수집단계(o, 지금ms) {
  try {
    for (const k of ['원천', '수집함']) if (o[k] && !fs.existsSync(path.resolve(o[k]))) throw new RSI.RSI오류(`--${k}의 자리가 없다`);
    const 자리 = { ...고름(o, ['원천', '수집함']), 판: 판.판폴더({ 폴더: o.판 }) };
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

async function 동기화하기(o = {}) {
  const 지금ms = 판.지금ms(o);
  const 자리 = 자리정하기(o);
  const 값 = {
    판: 1, 실행때: new Date(지금ms).toISOString(), 날: RSI.한국날(지금ms), 운영상태보호: 자리.운영상태보호, 상태파일: 자리.상태,
    반응: 반응단계(o, 지금ms, 자리), 수집: await 수집단계(o, 지금ms),
  };
  if (자리.상태) {
    RSI.잠그고(자리.상태, 5000, () => {
      상태쓰기(자리.상태, 값);
    });
  }
  return 값;
}

function 끝코드(값) {
  const 상태들 = [값.반응.상태, 값.수집.상태];
  return 상태들.includes('오류') ? 2 : 상태들.includes('잠김') ? 1 : 0;
}

function 글로(값) {
  const { 반응: a, 수집: b } = 값;
  const 줄 = [`[오리진 매일 동기화] ${값.날}`];
  if (a.상태 !== '정상') 줄.push(`반응 판정 ${a.상태}: ${a.오류}`);
  else {
    const 건수 = Object.entries(a.판정별건수).map(([k, n]) => `${k} ${n}`).join(', ');
    줄.push(`반응 판정: 장 ${a.장수}개${건수 ? `(${건수})` : ''}, ${a.장부줄 === null ? '장부에 쓰지 않음' : `장부 ${a.장부줄}줄`}${a.요약읽음 ? '' : ', 방문 요약을 읽지 못함'}${a.급증 ? ', 방문 급증이 풀리지 않음' : ''}${a.깨진줄 ? `, 깨진 줄 ${a.깨진줄}개` : ''}`);
  }
  if (b.상태 !== '정상') 줄.push(`수집 연계 ${b.상태}: ${b.오류}`);
  else {
    줄.push(`수집 연계(미리 보기): 스냅샷 ${b.스냅샷수}개(최신 순번 ${b.최신순번 ?? '없음'})${b.불량스냅샷수 ? `, 쓰지 않은 스냅샷 ${b.불량스냅샷수}개` : ''}, 유입 예정 ${b.유입예정}, 요청 마감 예정 ${b.요청마감예정}`);
    줄.push(`  구현가능/조사필요: ${부서들.map((d) => `${d} ${b.부서별[d].구현가능}/${b.부서별[d].조사필요}`).join(', ')}`);
    for (const x of b.알림) 줄.push(`  ! ${x}`);
  }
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

module.exports = { 기본상태, 인자읽기, 동기화하기, 끝코드, 글로, main };
if (require.main === module) main().then((c) => { process.exitCode = c; });
