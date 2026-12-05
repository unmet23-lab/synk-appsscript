#!/usr/bin/env node
'use strict';
// 관문 본보기 창고(2026-12-05) — 영상 관문(굽기 전 · 마감)이 유호님이 좋다고 하신 판과 지적하신 판에 견주어 보고, 마감의 귀가 답을 아는 본보기를
// 섞어 듣게 하려고, 그 그림과 소리를 저장소 밖 한 곳에 모으고 꺼내 쓴다. 장: docs/오리진/판/261205-전체-video-gate-hear-and-compare.md(1부와 3부의 뽑기).
//
// 왜: 관문의 감정 자리 물음과 겉의 결 물음은 좋은 판과 나쁜 판을 보이지 않고 「좋은가」로만 물어, 견줄 것이 없어 놓친 흠이 굽기 전 쪽에서 가장 많았다.
//   답을 아는 본보기를 이름을 가려 섞으면 믿을 만했던 매일 판 오디오 청취 관문(tools/lib/오디오청취관문.js)의 방식을 그림과 마감의 귀에 옮긴다.
//
// 자리: 기본은 %LOCALAPPDATA%\synk\관문본보기\. 모든 명령이 --창고 <폴더>로, 그다음 환경 변수 SYNK_관문본보기로 자리를 바꾼다(인자가 먼저).
//   발표 전 공모작의 장면과 지적받은 소리가 들어가므로 저장소에 올리지 않는다.
//   색인.json      줄마다 번호 · 칸 · 컨셉 · 쪽 · 단계 · 파일 · 지문 · 출처 · 편표식 · 뽑은자리 · 짝 · 바뀐것 · 등급 · 만든것 · 흠갈래 · 시험용 · 올린날
//                  (번호는 1부터, 뺀 번호도 다시 쓰지 않는다. 임시 파일에 쓰고 이름을 바꿔 한 번에 갈아 끼운다. 꼴이 깨진 색인은 덮지 않고 멈춘다)
//   <번호>.<확장자>  매체 사본(이름에 출처가 드러나지 않게). 그림은 받은 그대로, 영상에서 뜬 장은 png, 소리는 원본 표본율 그대로 wav(pcm_s16le)
//   열쇠\<견줌실림.json 내용의 sha256>.json   뽑기가 쓴 열쇠(차림마다 좋은 쪽이 ㄱ인지 ㄴ인지, 장 이름마다 컷이나 숨은 장의 번호와 답, 쓴 본보기 번호)
//   되돌려\        되돌려 재는 길(「견줌만」)의 출력 자리.   뺀것\   빼기가 옮긴 매체와 그 줄(<번호>.json). 지우지 않는다.
//
// 명령(끝 코드: 0 됨 · 1 입력 오류나 흠 · 2 일부만 됨이나 아직 짓지 않은 명령):
//   node tools/관문본보기.js 더하기 --칸 <칸> --쪽 좋음|나쁨 --단계 <단계> --컨셉 <컨셉|공통> --출처 <만족 사례 번호나 지적 열쇠> --편 <편 폴더 경로나 이름>
//        (--그림 <파일> | --영상 <파일> --초 <초> | --소리 <파일> [--시작 <초>] [--끝 <초>] | --영상 <파일> --시작 <초> --끝 <초>)
//        [--짝 <번호>] [--바뀐것 "<두 판 사이에 달라진 것 한 줄>"] [--등급 "다시 굽기"|"그대로 마감"] [--만든것] [--흠 <갈래>] [--시험용]
//      칸: 말소리 · 감정 자리 · 겉의 결 · 글자의 결.  단계: 시작 그림 · 영상에서 뜬 장(그림 칸) · 섞기 전 목소리 · 최종본에서 자른 소리(말소리 칸).
//      흠(말소리 칸의 나쁜 줄만): 빠르기 · 잘림 · 묻힘 · 먹먹함 · 억양 · 깨짐.  같은 지문 · 칸 · 단계의 줄이 있으면 더하지 않고 그 번호를 알린다.
//      영상에서 뜨는 장과 소리 구간은 ffmpeg로, -ss를 입력 뒤에 둬 프레임과 AAC 소리 시각이 밀리지 않게 한다.
//   node tools/관문본보기.js 고치기 <번호> [--짝 <번호>|없음] [--바뀐것 <글>|없음] [--등급 <등급>|없음] [--흠 <갈래>|없음] [--시험용 참|거짓] [--컨셉 <컨셉>] [--출처 <글>]
//   node tools/관문본보기.js 빼기 <번호>          색인에서 빼고 매체는 뺀것\으로 옮긴다. 그 줄을 짝으로 가리키던 줄의 짝은 비운다.
//   node tools/관문본보기.js 점검                 파일 · 지문 · 값 · 짝 · 열쇠 속 시험용 번호를 보고, 칸과 단계마다 수와 「물을 수 있음」을 찍는다. 흠이 있으면 1.
//   node tools/관문본보기.js 수 [--json]          칸 · 단계 · 컨셉마다 좋음 · 나쁨 수와 물을 수 있는지만 낸다(경로 · 출처 · 바뀐것은 내지 않는다. 장 기록에 옮겨 적는 출력이다).
//   node tools/관문본보기.js 뽑기 --요청 <요청.json> [--json]
//        요청: { 창고?, 편, 컨셉, 소금, 판폴더, 실림, 칸: [{ 칸, 단계, 잴장: [{ 컷, 경로, 지문 }] }] }
//        칸마다 본보기 한 쌍과 숨은 장 한 쌍을 고르고(시험용 · 지금 편 빼기, 같은 단계끼리, 같은 컨셉 먼저 모자라면 공통, 짝 먼저), 차림 둘(ㄱ · ㄴ 자리와 장 순서를
//        바꾼 것)과 잴 장 넷까지의 묶음으로 <판폴더>/<칸>/<차림>/<묶음>/ㄱ.png · ㄴ.png · 장01.png …를 뜬다. 모든 장을 같은 길로 다시 뜬다(ffmpeg가 긴 변을
//        1568에 맞춰 풀고 이 도구가 IHDR · IDAT · IEND만 든 png로 쓴다 — 크기 · 형식 · 메타데이터로 숨은 장이 가려지지 않게). 쓰기 전에 판폴더 아래 파일과
//        메모 답 파일(<실림 폴더>/메모/견줌_<칸>_<차림>_<묶음>.txt)의 경로가 저장소 밖이거나 git 무시 규칙에 걸리는지 파일 경로로 묻고, 아니면 아무것도 쓰지 않는다.
//        열쇠는 창고의 열쇠\에만 쓰고 돌려주지 않는다. 견줌실림.json에는 칸 · 단계 · 잴 컷과 지문 · 컷마다 묶음 · 차림과 묶음 수 · 쓴 본보기 번호 · 답 파일만 있다.
//        끝 코드: 0 모든 칸을 떴다 · 2 뜨지 못한 칸이 있다(까닭을 찍는다) · 1 요청 오류.
//   채점 · 정하기 · 열린줄은 견줌 덩이에서 짓는다(지금은 「아직 짓지 않았다」와 끝 코드 2).
//
// 모듈: 고르기 · 편표식 · 창고자리는 마감귀(tools/마감귀.js)가 쓰는 약속이다. 고르기는 읽기만 하고 던지지 않는다.
//   고르기({ 창고?, 칸, 단계, 컨셉?, 편표식?, 소금?, 좋음 = 2, 나쁨 = 1, 나쁨조건? }) → { ok: true, 좋음, 나쁨, 묶음지문, 공통씀 } | { ok: false, 까닭 }
//   편표식(편 폴더 경로나 이름) → 편 폴더 이름(마지막 마디)을 NFC로 고른 글의 sha256 앞 12자(사본마다 경로가 달라도 같다)
// 시험: node --test tests/관문본보기.test.js(임시 폴더 창고만 쓴다. 뽑기 · 영상 · 소리 시험은 ffmpeg가 있어야 돈다)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const 색인판 = 1;
const 칸목록 = Object.freeze(['말소리', '감정 자리', '겉의 결', '글자의 결']);
const 견줌칸 = new Set(['감정 자리', '겉의 결']);
const 단계목록 = Object.freeze(['시작 그림', '영상에서 뜬 장', '섞기 전 목소리', '최종본에서 자른 소리']);
const 그림단계 = new Set(['시작 그림', '영상에서 뜬 장']);
const 소리단계 = new Set(['섞기 전 목소리', '최종본에서 자른 소리']);
const 쪽목록 = Object.freeze(['좋음', '나쁨']);
// 「깨짐」은 장의 목록(빠르기 · 잘림 · 묻힘 · 먹먹함 · 억양)에 없지만 실제 지적본에 늘여서 깨진 목소리가 있어 더한다(오리진 지시)
const 흠목록 = Object.freeze(['빠르기', '잘림', '묻힘', '먹먹함', '억양', '깨짐']);
const 등급목록 = Object.freeze(['다시 굽기', '그대로 마감']);
const 공통 = '공통';
const 긴변 = 1568;
const 묶음상한 = 4;
const 차림들 = Object.freeze(['1', '2']);
const 그림확장자 = new Set(['png', 'jpg', 'jpeg', 'webp']);
const 자물쇠오래됨Ms = 10 * 60_000;
const 출처상한 = 120;
const 바뀐것상한 = 200;

class 사용오류 extends Error {}

/* ── 작은 도우미 ── */

const 붙임 = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, '');
const 값맞춤 = (목록, 값) => { const k = 붙임(값); return k ? (목록.find((x) => 붙임(x) === k) || null) : null; };
const 컨셉맞춤 = (c) => String(c ?? '').normalize('NFC').trim() || 공통;
/** 경로와 파일 이름에 쓰는 칸 이름(띄어쓰기를 뺀다 — 감정자리 · 겉의결) */
const 칸이름 = (칸) => 붙임(칸);
const sha256글 = (글) => crypto.createHash('sha256').update(글).digest('hex');
const 글비교 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 이단 = (n) => String(n).padStart(2, '0');

function sha256파일(파일) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(파일, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function 오늘KST(ms = Date.now()) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function 잠깐(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/** 이름 바꾸기 — 윈도우에서 다른 프로그램이 잠깐 쥔 파일은 몇 번 다시 해 본다 */
function 이름바꾸기(가, 나) {
  for (let i = 0; ; i += 1) {
    try { fs.renameSync(가, 나); return; } catch (e) {
      if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      잠깐(100 * (i + 1));
    }
  }
}

/** 글을 임시 파일에 쓰고 이름을 바꿔 한 번에 갈아 끼운다 */
function 통째쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 글, { flag: 'wx' });
  try { 이름바꾸기(임시, 파일); } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없음 */ } throw e; }
}

function 불(값, 이름) {
  if (값 === true || 값 === false) return 값;
  const s = 붙임(값).toLowerCase();
  if (['참', 'true', '예', '1'].includes(s)) return true;
  if (['거짓', 'false', '아니오', '0'].includes(s)) return false;
  throw new 사용오류(`--${이름}은(는) 참이나 거짓이다(받은 값: ${값})`);
}

/** 초 — 12.5 · 1:02.5 · 0:01:02 */
function 초읽기(값, 이름) {
  const s = String(값 ?? '').trim();
  let 초 = NaN;
  if (/^\d+(?:\.\d+)?$/.test(s)) 초 = Number(s);
  else if (/^\d+(?::\d{1,2}){1,2}(?:\.\d+)?$/.test(s)) 초 = s.split(':').reduce((합, 마디) => 합 * 60 + Number(마디), 0);
  if (!Number.isFinite(초) || 초 < 0) throw new 사용오류(`--${이름}은(는) 0 이상의 초다(12.5나 1:02.5 꼴, 받은 값: ${값})`);
  return 초;
}

function 한줄(값, 이름, 상한) {
  const s = String(값 ?? '').normalize('NFC').trim();
  if (/[\r\n]/.test(s)) throw new 사용오류(`--${이름}은(는) 한 줄이다`);
  if (s.length > 상한) throw new 사용오류(`--${이름}이(가) ${상한}자를 넘는다(${s.length}자). 말씀은 옮기지 않고 ${이름 === '출처' ? '만족 사례 번호나 지적 열쇠만' : '일반화한 한 줄만'} 적는다`);
  return s;
}

/* ── 자리 ── */

function 창고자리({ 창고 } = {}) {
  if (창고) return path.resolve(String(창고));
  if (process.env.SYNK_관문본보기) return path.resolve(process.env.SYNK_관문본보기);
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'synk', '관문본보기');
}

/** 편 폴더 이름(경로의 마지막 마디)을 NFC로 고른 글의 sha256 앞 12자 — 같은 편이 사본마다 경로가 달라도 같은 값이다 */
function 편표식(편) {
  let 글 = String(편 ?? '').normalize('NFC').trim().replace(/[\\/]+$/, '');
  let 이름 = 글.split(/[\\/]/).pop();
  if (이름 === '.' || 이름 === '..') 이름 = path.basename(path.resolve(글)).normalize('NFC');
  if (!이름 || /^[A-Za-z]:$/.test(이름)) throw new TypeError(`편표식: 편 폴더 이름이나 경로를 준다(받은 값: ${편})`);
  return sha256글(이름).slice(0, 12);
}

/* ── 색인 ── */

const 색인파일 = (창고) => path.join(창고, '색인.json');
const 매체이름꼴 = /^\d+\.[a-z0-9]+$/;

function 색인꼴흠(색인) {
  if (!색인 || typeof 색인 !== 'object' || Array.isArray(색인)) return '맨 위가 객체가 아니다';
  if (색인.판 !== 색인판) return `판이 ${색인판}이 아니다`;
  if (!Number.isInteger(색인.다음번호) || 색인.다음번호 < 1) return '다음번호가 1 이상의 정수가 아니다';
  if (!Array.isArray(색인.줄)) return '줄이 배열이 아니다';
  const 본 = new Set();
  for (const [i, 줄] of 색인.줄.entries()) {
    if (!줄 || typeof 줄 !== 'object' || Array.isArray(줄)) return `${i + 1}째 줄이 객체가 아니다`;
    if (!Number.isInteger(줄.번호) || 줄.번호 < 1) return `${i + 1}째 줄의 번호가 1 이상의 정수가 아니다`;
    if (본.has(줄.번호)) return `번호 ${줄.번호}이(가) 두 번 있다`;
    if (줄.번호 >= 색인.다음번호) return `번호 ${줄.번호}이(가) 다음번호 ${색인.다음번호}보다 작지 않다`;
    본.add(줄.번호);
    if (typeof 줄.파일 !== 'string' || !매체이름꼴.test(줄.파일)) return `${줄.번호}번의 파일 이름 꼴이 다르다(<번호>.<확장자>)`;
    if (typeof 줄.지문 !== 'string' || !줄.지문) return `${줄.번호}번에 지문이 없다`;
  }
  return null;
}

/** → { 색인 } | { 없음: true, 까닭 } | { 깨짐: true, 까닭 } (던지지 않는다) */
function 색인읽기(창고) {
  const 파일 = 색인파일(창고);
  if (!fs.existsSync(파일)) return { 없음: true, 까닭: `창고가 없다(${창고}에 색인.json이 없다). 수확하는 세션이 더하기로 먼저 올린다` };
  let 색인;
  try { 색인 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); } catch (e) {
    return { 깨짐: true, 까닭: `색인.json을 읽지 못했다(${e.message}). 덮지 않고 멈춘다 — 뺀것\\의 줄과 매체로 색인을 되살린다` };
  }
  const 흠 = 색인꼴흠(색인);
  if (흠) return { 깨짐: true, 까닭: `색인.json의 꼴이 깨졌다: ${흠}. 덮지 않고 멈춘다` };
  return { 색인 };
}

function 색인쓰기(창고, 색인) {
  const 흠 = 색인꼴흠(색인);
  if (흠) throw new Error(`쓰려는 색인의 꼴이 틀렸다: ${흠}`);
  통째쓰기(색인파일(창고), `${JSON.stringify(색인, null, 2)}\n`);
}

/** 고치는 명령(더하기 · 고치기 · 빼기)이 색인을 쥔다. 10분 넘은 자물쇠는 끊긴 것이라 넘겨받는다. → 푸는 함수 */
function 잠그기(창고) {
  const 자물쇠 = path.join(창고, '색인.lock');
  for (let i = 0; i < 2; i += 1) {
    try {
      const fd = fs.openSync(자물쇠, 'wx');
      fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
      fs.closeSync(fd);
      return () => { try { fs.rmSync(자물쇠, { force: true }); } catch { /* 이미 없음 */ } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let 오래됨 = false;
      try { 오래됨 = Date.now() - fs.statSync(자물쇠).mtimeMs > 자물쇠오래됨Ms; } catch { 오래됨 = true; }
      if (!오래됨 || i) throw new 사용오류(`다른 고침이 창고 색인을 쥐고 있다(${자물쇠}). 그 일이 끝난 뒤 다시 돌린다. 10분 넘게 남으면 끊긴 것이라 다시 돌리면 넘겨받는다`);
      try { fs.rmSync(자물쇠, { force: true }); } catch { /* 이미 없음 */ }
    }
  }
  throw new 사용오류('창고 색인을 쥐지 못했다');
}

/** 더하기가 쓸 창고 — 없으면 폴더와 빈 색인을 만든다. 색인 없이 매체만 있으면 번호가 겹치니 멈춘다 */
function 창고준비(창고) {
  const 있던색인 = fs.existsSync(색인파일(창고));
  if (있던색인) {
    const 읽음 = 색인읽기(창고);
    if (!읽음.색인) throw new 사용오류(읽음.까닭);   // 깨진 색인이면 폴더 하나 만들지 않고 멈춘다
  } else if (fs.existsSync(창고)) {
    const 남은매체 = fs.readdirSync(창고).filter((n) => 매체이름꼴.test(n));
    if (남은매체.length) throw new 사용오류(`${창고}에 색인.json 없이 매체가 ${남은매체.length}개 있다. 새 색인을 만들면 번호가 겹쳐 멈춘다 — 색인을 되살린 뒤 다시 돌린다`);
  }
  for (const 폴더 of [창고, path.join(창고, '열쇠'), path.join(창고, '되돌려'), path.join(창고, '뺀것')]) fs.mkdirSync(폴더, { recursive: true });
  if (!있던색인) 색인쓰기(창고, { 판: 색인판, 다음번호: 1, 줄: [] });
}

function 열기(옵션) {
  const 창고 = 창고자리(옵션);
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) throw new 사용오류(읽음.까닭);
  return { 창고, 색인: 읽음.색인 };
}

/* ── ffmpeg와 그림 ── */

function ffmpeg있음() {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-version'], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
  return !r.error && r.status === 0;
}

function ffmpeg부르기(인자) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-nostdin', ...인자], { maxBuffer: 512 * 1024 * 1024, windowsHide: true });
  if (r.error) throw new Error(r.error.code === 'ENOENT' ? 'ffmpeg가 없다(PATH에서 찾지 못했다)' : `ffmpeg를 띄우지 못했다(${r.error.message})`);
  if (r.status !== 0) throw new Error(`ffmpeg가 실패했다: ${String(r.stderr || '').trim().split(/\r?\n/).slice(-2).join(' / ') || `끝 코드 ${r.status}`}`);
  return r.stdout;
}

/** ffmpeg가 낸 P6 ppm → { 너비, 높이, rgb } */
function ppm읽기(바이트) {
  const 낱 = [];
  let i = 0;
  while (낱.length < 4 && i < 바이트.length && i < 64) {
    while (i < 바이트.length && /\s/.test(String.fromCharCode(바이트[i]))) i += 1;
    let s = '';
    while (i < 바이트.length && !/\s/.test(String.fromCharCode(바이트[i]))) s += String.fromCharCode(바이트[i++]);
    낱.push(s);
  }
  i += 1; // 최댓값 뒤 빈칸 하나
  const [마법, w, h, 최대] = 낱;
  const 너비 = Number(w), 높이 = Number(h);
  if (마법 !== 'P6' || !(너비 > 0) || !(높이 > 0) || 최대 !== '255') throw new Error('ffmpeg가 낸 장을 읽지 못했다(ppm 머리)');
  const rgb = 바이트.subarray(i, i + 너비 * 높이 * 3);
  if (rgb.length !== 너비 * 높이 * 3) throw new Error('ffmpeg가 낸 장이 잘렸다');
  return { 너비, 높이, rgb };
}

const PNG머리 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const crc표 = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (const b of buf) c = crc표[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function 덩이(종류, 몸) {
  const 길이 = Buffer.alloc(4); 길이.writeUInt32BE(몸.length);
  const 종 = Buffer.from(종류, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([종, 몸])));
  return Buffer.concat([길이, 종, 몸, crc]);
}

/** rgb24 화소 → IHDR · IDAT · IEND만 든 png(8비트 RGB, 줄마다 Paeth 거름). 메타데이터 덩이를 하나도 쓰지 않는다 */
function png글(너비, 높이, rgb) {
  const bpp = 3, 줄 = 너비 * bpp;
  const 걸러 = Buffer.alloc((줄 + 1) * 높이);
  for (let y = 0; y < 높이; y += 1) {
    const o = y * (줄 + 1), 지금 = y * 줄, 앞 = (y - 1) * 줄;
    걸러[o] = 4;
    for (let x = 0; x < 줄; x += 1) {
      const a = x >= bpp ? rgb[지금 + x - bpp] : 0;
      const b = y > 0 ? rgb[앞 + x] : 0;
      const c = y > 0 && x >= bpp ? rgb[앞 + x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      걸러[o + 1 + x] = (rgb[지금 + x] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
    }
  }
  const IHDR = Buffer.alloc(13);
  IHDR.writeUInt32BE(너비, 0); IHDR.writeUInt32BE(높이, 4); IHDR[8] = 8; IHDR[9] = 2;
  return Buffer.concat([PNG머리, 덩이('IHDR', IHDR), 덩이('IDAT', zlib.deflateSync(걸러, { level: 6 })), 덩이('IEND', Buffer.alloc(0))]);
}

/** 영상의 한 장(원래 크기) → png 바이트. -ss를 입력 뒤에 둬 그 초의 장을 정확히 뜬다 */
function 장뜨기(영상, 초) {
  const 바이트 = ffmpeg부르기(['-i', 영상, '-ss', String(초), '-frames:v', '1', '-an', '-sn', '-vf', 'format=rgb24', '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1']);
  if (!바이트.length) throw new 사용오류(`${초}초에 뜰 장이 없다(영상 길이를 넘었을 수 있다)`);
  const { 너비, 높이, rgb } = ppm읽기(바이트);
  return png글(너비, 높이, rgb);
}

/** 견줌 판의 모든 장(본보기 · 숨은 장 · 잴 장)을 같은 길로 다시 뜬다 — 긴 변을 1568에 맞춰(크면 줄이고 작으면 키운다) 메타데이터 없는 png로 */
function 다시뜨기(그림) {
  const vf = `scale=w='if(gte(iw,ih),${긴변},-1)':h='if(gte(iw,ih),-1,${긴변})':flags=lanczos,format=rgb24`;
  const 바이트 = ffmpeg부르기(['-i', 그림, '-frames:v', '1', '-an', '-sn', '-vf', vf, '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1']);
  if (!바이트.length) throw new Error(`장을 뜨지 못했다(${path.basename(그림)})`);
  const { 너비, 높이, rgb } = ppm읽기(바이트);
  return png글(너비, 높이, rgb);
}

/** 소리(또는 영상의 소리) 구간 → wav(pcm_s16le, 원본 표본율 · 채널 그대로, 메타데이터 없음). 구간은 -ss · -t를 입력 뒤에 둬 풀어서 자른다 */
function 소리자르기(원천, 시작, 끝, 출력) {
  const 인자 = ['-y', '-i', 원천];
  if (시작 != null && 시작 > 0) 인자.push('-ss', String(시작));
  if (끝 != null) 인자.push('-t', String(끝 - (시작 || 0)));
  인자.push('-map', '0:a:0', '-vn', '-sn', '-dn', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'wav', 출력);
  try { ffmpeg부르기(인자); } catch (e) {
    if (/matches no streams|Stream map/i.test(e.message)) throw new 사용오류(`${path.basename(원천)}에 소리 줄기가 없다`);
    throw e;
  }
  const 크기 = fs.existsSync(출력) ? fs.statSync(출력).size : 0;
  if (크기 <= 44) throw new 사용오류('자른 구간에 소리가 없다(시작과 끝이 소리 길이를 넘었을 수 있다)');
}

/* ── 고르기(뽑기와 마감귀가 같이 쓰는 규칙) ── */

/**
 * 칸 · 단계에 맞는 후보 줄. 시험용 줄과 지금 편에서 나온 줄(편표식이 같은 줄)은 빼고, 같은 단계끼리만, 컨셉은 요청 컨셉과 공통만 쓴다.
 * 파일이 없거나 지문이 색인과 다른 줄도 뺀다(점검이 흠으로 알린다). → { 후보: [줄], 뺀: { 시험용, 지금편, 다른컨셉, 파일 } }
 */
function 후보고르기(창고, 색인, { 칸, 단계, 컨셉, 편표식: 표식 }) {
  const 요청컨셉 = 컨셉맞춤(컨셉);
  const 뺀 = { 시험용: 0, 지금편: 0, 다른컨셉: 0, 파일: 0 };
  const 후보 = [];
  for (const 줄 of 색인.줄) {
    if (값맞춤(칸목록, 줄.칸) !== 칸 || 값맞춤(단계목록, 줄.단계) !== 단계) continue;
    if (!값맞춤(쪽목록, 줄.쪽)) continue;
    if (줄.시험용 !== false && 줄.시험용 != null) { 뺀.시험용 += 1; continue; }   // 참이 아닌 이상한 값도 시험용으로 친다(새는 쪽을 막는다)
    if (표식 && 줄.편표식 === 표식) { 뺀.지금편 += 1; continue; }
    const 줄컨셉 = 컨셉맞춤(줄.컨셉);
    if (줄컨셉 !== 요청컨셉 && 줄컨셉 !== 공통) { 뺀.다른컨셉 += 1; continue; }
    const 파일 = path.join(창고, 줄.파일);
    let 맞음 = false;
    try { 맞음 = fs.statSync(파일).isFile() && sha256파일(파일) === 줄.지문; } catch { 맞음 = false; }
    if (!맞음) { 뺀.파일 += 1; continue; }
    후보.push(줄);
  }
  return { 후보, 뺀, 요청컨셉 };
}

/** 후보를 순위로 줄 세운다: 같은 컨셉 먼저(공통은 뒤), 짝이 쓸 수 있는 후보(번호들 — 좋음 · 나쁨 모두) 안에 있는 줄 먼저, 그다음 소금으로 섞은 차례(소금이 같으면 같은 답) */
function 순위매기기(후보, 요청컨셉, 소금, 번호들) {
  const 층 = (x) => (컨셉맞춤(x.컨셉) === 요청컨셉 ? 0 : 1);
  const 짝있음 = (x) => Number.isInteger(x.짝) && 번호들.has(x.짝);
  const 열쇠 = (x) => sha256글(`${소금 ?? ''}\u0000${x.번호}\u0000${x.지문}`);
  const 줄선 = [...후보].sort((a, b) => (층(a) - 층(b)) || ((짝있음(a) ? 0 : 1) - (짝있음(b) ? 0 : 1)) || 글비교(열쇠(a), 열쇠(b)) || (a.번호 - b.번호));
  return { 줄선, 층, 열쇠 };
}

/** 좋음 하나 · 나쁨 하나. 같은 층(컨셉) 안에서 서로 짝인 둘이 있으면 그 둘을 쓴다(같은 컷의 지적본과 고쳐서 받아들이신 판이 가장 깨끗한 견줌이다) */
function 쌍고르기(좋음들, 나쁨들, 층, 열쇠) {
  const g0 = 좋음들[0], b0 = 나쁨들[0];
  const 나쁨번호 = new Map(나쁨들.map((x) => [x.번호, x]));
  const 쌍들 = [];
  for (const g of 좋음들) {
    if (층(g) !== 층(g0) || !Number.isInteger(g.짝)) continue;
    const b = 나쁨번호.get(g.짝);
    if (b && 층(b) === 층(b0)) 쌍들.push([g, b]);
  }
  for (const b of 나쁨들) {
    if (층(b) !== 층(b0) || !Number.isInteger(b.짝)) continue;
    const g = 좋음들.find((x) => x.번호 === b.짝);
    if (g && 층(g) === 층(g0) && !쌍들.some(([x, y]) => x === g && y === b)) 쌍들.push([g, b]);
  }
  쌍들.sort((p, q) => 글비교(열쇠(p[0]) + 열쇠(p[1]), 열쇠(q[0]) + 열쇠(q[1])));
  return 쌍들[0] || [g0, b0];
}

function 뺀글(뺀) {
  const 말 = [];
  if (뺀.시험용) 말.push(`시험용 ${뺀.시험용}`);
  if (뺀.지금편) 말.push(`지금 편 ${뺀.지금편}`);
  if (뺀.다른컨셉) 말.push(`다른 컨셉 ${뺀.다른컨셉}`);
  if (뺀.파일) 말.push(`파일 없음이나 지문 다름 ${뺀.파일}`);
  return 말.length ? `(뺀 줄: ${말.join(' · ')})` : '';
}

/**
 * 마감귀가 쓰는 본보기 고르기. 읽기만 하고 던지지 않는다.
 * → { ok: true, 좋음: [{ 번호, 파일, 지문 }], 나쁨: [{ 번호, 파일, 지문, 흠갈래, 만든것 }], 묶음지문, 공통씀 } | { ok: false, 까닭 }
 * 묶음지문은 고른 줄의 쪽 · 번호 · 지문을 정렬해 이은 글의 sha256(64자)이다(섞는 차례와 상관없이 같은 본보기면 같은 값).
 * 공통씀은 고른 줄 가운데 컨셉이 공통인 줄이 있다는 뜻이다.
 */
function 고르기(옵션 = {}) {
  try {
    const { 창고: 창고인자, 칸: 칸값, 단계: 단계값, 컨셉, 편표식: 표식, 소금, 좋음 = 2, 나쁨 = 1, 나쁨조건 } = 옵션 || {};
    const 칸 = 값맞춤(칸목록, 칸값);
    if (!칸) return { ok: false, 까닭: `모르는 칸이다(${칸값}). 칸: ${칸목록.join(' · ')}` };
    const 단계 = 값맞춤(단계목록, 단계값);
    if (!단계) return { ok: false, 까닭: `모르는 단계다(${단계값}). 단계: ${단계목록.join(' · ')}` };
    if ((칸 === '말소리') !== 소리단계.has(단계)) return { ok: false, 까닭: `${칸} 칸에는 ${단계} 단계가 없다` };
    if (표식 != null && 표식 !== '' && !/^[0-9a-f]{12}$/.test(String(표식))) return { ok: false, 까닭: '편표식은 12자 지문이다 — 편표식(편 폴더)로 만들어 준다' };
    if (!Number.isInteger(좋음) || 좋음 < 0 || !Number.isInteger(나쁨) || 나쁨 < 0) return { ok: false, 까닭: '좋음 · 나쁨은 0 이상의 정수다' };
    const 창고 = 창고자리({ 창고: 창고인자 });
    const 읽음 = 색인읽기(창고);
    if (!읽음.색인) return { ok: false, 까닭: 읽음.까닭 };
    const { 후보, 뺀, 요청컨셉 } = 후보고르기(창고, 읽음.색인, { 칸, 단계, 컨셉, 편표식: 표식 });
    const 흠조건 = 나쁨조건 && Array.isArray(나쁨조건.흠갈래) ? new Set(나쁨조건.흠갈래.map((x) => 값맞춤(흠목록, x) || String(x))) : null;
    const 만든조건 = 나쁨조건 && typeof 나쁨조건.만든것 === 'boolean' ? 나쁨조건.만든것 : null;
    const 좋음후보 = 후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '좋음');
    const 나쁨후보 = 후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '나쁨'
      && (!흠조건 || 흠조건.has(값맞춤(흠목록, x.흠갈래)))
      && (만든조건 == null || (x.만든것 === true) === 만든조건));
    const 전체번호 = new Set(후보.map((x) => x.번호));
    const 좋음줄 = 순위매기기(좋음후보, 요청컨셉, 소금, 전체번호).줄선.slice(0, 좋음);
    const 나쁨줄 = 순위매기기(나쁨후보, 요청컨셉, 소금, 전체번호).줄선.slice(0, 나쁨);
    if (좋음줄.length < 좋음 || 나쁨줄.length < 나쁨) {
      return { ok: false, 까닭: `본보기가 모자라다: ${칸} · ${단계} · 컨셉 ${요청컨셉}에서 좋음 ${좋음후보.length}/${좋음} · 나쁨 ${나쁨후보.length}/${나쁨}${뺀글(뺀)}` };
    }
    const 고른 = [...좋음줄.map((x) => ['좋음', x]), ...나쁨줄.map((x) => ['나쁨', x])];
    const 묶음지문 = sha256글(고른.map(([쪽, x]) => `${쪽}:${x.번호}:${x.지문}`).sort().join('\n'));
    return {
      ok: true,
      좋음: 좋음줄.map((x) => ({ 번호: x.번호, 파일: path.join(창고, x.파일), 지문: x.지문 })),
      나쁨: 나쁨줄.map((x) => ({ 번호: x.번호, 파일: path.join(창고, x.파일), 지문: x.지문, 흠갈래: x.흠갈래 ?? null, 만든것: x.만든것 === true })),
      묶음지문,
      공통씀: 고른.some(([, x]) => 컨셉맞춤(x.컨셉) === 공통),
    };
  } catch (e) {
    return { ok: false, 까닭: `고르기가 멈췄다: ${e.message}` };
  }
}

/* ── 올라가는 자리인지 ── */

const git깃발 = ['--no-optional-locks', '-c', 'core.quotepath=off'];

/** 그 폴더를 품은 git 작업 폴더의 뿌리 | null(저장소 밖) | { 모름 }(git을 못 불렀는데 위에 .git이 있다) */
function 깃뿌리(폴더) {
  const r = spawnSync('git', ['-C', 폴더, ...git깃발, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true });
  if (r.error) {
    for (let d = 폴더; ; d = path.dirname(d)) {
      if (fs.existsSync(path.join(d, '.git'))) return { 모름: `git을 부르지 못했다(${r.error.code || r.error.message})` };
      if (path.dirname(d) === d) return null;
    }
  }
  if (r.status !== 0) return null;
  const 뿌리 = String(r.stdout || '').trim();
  return 뿌리 ? path.resolve(뿌리) : null;
}

/**
 * 쓸 파일들이 모두 저장소 밖이거나 git 무시 규칙에 걸리는지 본다. 아직 없는 폴더는 무시 규칙(「판/」처럼 폴더 꼴)에 걸리지 않으니 파일 경로로 묻는다.
 * → { ok: true } | { ok: false, 까닭 }
 */
function 안올라가는지(파일들) {
  const 뿌리별 = new Map();
  const 뿌리기억 = new Map();
  for (const 원래 of 파일들) {
    const 절대 = path.resolve(원래);
    let 조상 = path.dirname(절대);
    const 나머지 = [path.basename(절대)];
    while (!fs.existsSync(조상)) {
      const 위 = path.dirname(조상);
      if (위 === 조상) break;
      나머지.unshift(path.basename(조상));
      조상 = 위;
    }
    let 실제조상 = 조상;
    try { 실제조상 = fs.realpathSync.native(조상); } catch { /* 그대로 */ }
    if (!뿌리기억.has(실제조상)) 뿌리기억.set(실제조상, 깃뿌리(실제조상));
    const 뿌리 = 뿌리기억.get(실제조상);
    if (!뿌리) continue;
    if (뿌리.모름) return { ok: false, 까닭: `${원래}이(가) 저장소에 올라가는 자리인지 확인하지 못했다(${뿌리.모름}). 아무것도 쓰지 않았다` };
    const 상대 = path.relative(뿌리, path.join(실제조상, ...나머지));
    if (!상대 || 상대.startsWith('..') || path.isAbsolute(상대)) continue;
    if (!뿌리별.has(뿌리)) 뿌리별.set(뿌리, []);
    뿌리별.get(뿌리).push({ 원래, 상대: 상대.split(path.sep).join('/') });
  }
  for (const [뿌리, 목록] of 뿌리별) {
    const r = spawnSync('git', ['-C', 뿌리, ...git깃발, 'check-ignore', '--stdin', '-z'], { input: `${목록.map((x) => x.상대).join('\0')}\0`, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (r.error || (r.status !== 0 && r.status !== 1)) {
      return { ok: false, 까닭: `git이 무시 규칙을 답하지 못했다(${r.error ? r.error.message : String(r.stderr || '').trim() || `끝 코드 ${r.status}`}). 올라가는 자리일 수 있어 아무것도 쓰지 않았다` };
    }
    const 무시됨 = new Set(String(r.stdout || '').split('\0').filter(Boolean));
    const 걸림 = 목록.filter((x) => !무시됨.has(x.상대));
    if (걸림.length) {
      return { ok: false, 까닭: `${걸림[0].원래}은(는) git 작업 폴더 ${뿌리} 안인데 무시 규칙에 걸리지 않아 공개 저장소에 올라갈 수 있다(이런 파일 ${걸림.length}개). 판 폴더와 메모는 무시되는 자리(편의 검수/<회차>/판/ · 메모/)나 저장소 밖에 둔다. 아무것도 쓰지 않았다` };
    }
  }
  return { ok: true };
}

/* ── 뽑기 ── */

/** 소금으로 섞은 차례(같은 소금이면 같은 차례). 피할 차례와 같아지면 한 칸 돌려 둘 이상이면 반드시 다른 차례가 되게 한다 */
function 섞기(목록, 씨, 피할 = null) {
  const 섞인 = 목록
    .map((x, i) => ({ x, i, 열쇠: sha256글(`${씨}\u0000${x.id}`) }))
    .sort((a, b) => 글비교(a.열쇠, b.열쇠) || (a.i - b.i))
    .map((y) => y.x);
  if (피할 && 섞인.length > 1 && 섞인.every((x, i) => x === 피할[i])) return [...섞인.slice(1), 섞인[0]];
  return 섞인;
}

/** 잴 장을 넷까지의 묶음으로 고르게 나눈다(다섯이면 셋 · 둘) */
function 묶음나누기(잴장) {
  const n = Math.ceil(잴장.length / 묶음상한);
  const 바탕 = Math.floor(잴장.length / n), 남음 = 잴장.length % n;
  const 묶음 = [];
  let k = 0;
  for (let b = 0; b < n; b += 1) {
    const 크기 = 바탕 + (b < 남음 ? 1 : 0);
    묶음.push(잴장.slice(k, k + 크기));
    k += 크기;
  }
  return 묶음;
}

const 답파일이름 = (칸, 차림, 묶음) => `메모/견줌_${칸이름(칸)}_${차림}_${묶음}.txt`;
const 장이름 = (i) => `장${이단(i + 1)}.png`;

function 칸계획(창고, 색인, 항목, { 표식, 컨셉, 소금 }) {
  const 칸 = 값맞춤(칸목록, 항목 && 항목.칸);
  const 단계 = 값맞춤(단계목록, 항목 && 항목.단계);
  const 이름 = { 칸: 칸 || String((항목 && 항목.칸) ?? ''), 단계: 단계 || String((항목 && 항목.단계) ?? '') };
  const 못 = (까닭) => ({ 못뜸: { ...이름, 까닭 } });
  if (!칸) return 못(`모르는 칸이다. 견줌 칸: ${[...견줌칸].join(' · ')}`);
  if (!견줌칸.has(칸)) return 못(`${칸} 칸은 견주어 묻지 않는다(장 3부 — 감정 자리와 겉의 결만 묻는다)`);
  if (!단계 || !그림단계.has(단계)) return 못(`견줌의 단계는 ${[...그림단계].join(' · ')}다`);
  const 잴장 = Array.isArray(항목.잴장) ? 항목.잴장 : [];
  if (!잴장.length) return 못('잴 장이 없다');
  const 본컷 = new Set();
  for (const [i, j] of 잴장.entries()) {
    const 컷 = j && typeof j.컷 === 'string' ? j.컷.trim() : '';
    if (!컷) return 못(`잴 장 ${i + 1}째에 컷 이름이 없다`);
    if (본컷.has(컷)) return 못(`잴 장에 컷 ${컷}이(가) 두 번 있다`);
    본컷.add(컷);
    if (!j.지문 || typeof j.지문 !== 'string') return 못(`잴 장 ${컷}에 지문이 없다`);
    let 있음 = false;
    try { 있음 = fs.statSync(path.resolve(String(j.경로 || ''))).isFile(); } catch { 있음 = false; }
    if (!j.경로 || !있음) return 못(`잴 장 ${컷}의 그림 파일이 없다`);
  }
  const { 후보, 뺀, 요청컨셉 } = 후보고르기(창고, 색인, { 칸, 단계, 컨셉, 편표식: 표식 });
  const 전체번호 = new Set(후보.map((x) => x.번호));
  const { 줄선: 좋음들, 층, 열쇠 } = 순위매기기(후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '좋음'), 요청컨셉, 소금, 전체번호);
  const { 줄선: 나쁨들 } = 순위매기기(후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '나쁨'), 요청컨셉, 소금, 전체번호);
  if (좋음들.length < 2 || 나쁨들.length < 2) {
    // 이 글은 판목록 「못함」으로 다른 검수자 눈에 들 수 있어 숨은 장을 말하지 않는다
    return 못(`본보기가 모자라다: 같은 단계에서 쓸 수 있는 좋음 ${좋음들.length} · 나쁨 ${나쁨들.length}(좋음 둘 · 나쁨 둘이 있어야 뜬다)${뺀글(뺀)}`);
  }
  const 본보기 = 쌍고르기(좋음들, 나쁨들, 층, 열쇠);
  const 남은좋음 = 좋음들.filter((x) => x !== 본보기[0]);
  const 남은나쁨 = 나쁨들.filter((x) => x !== 본보기[1]);
  const 숨은 = 쌍고르기(남은좋음, 남은나쁨, 층, 열쇠);
  const 정리잴장 = 잴장.map((j) => ({ 컷: j.컷.trim(), 경로: path.resolve(String(j.경로)), 지문: String(j.지문) }));
  const 묶음들 = 묶음나누기(정리잴장);
  const 첫좋은쪽 = parseInt(sha256글(`${소금}\u0000${칸}\u0000ㄱㄴ`).slice(0, 8), 16) % 2 ? 'ㄴ' : 'ㄱ';
  const 차림 = 차림들.map((c, ci) => ({ 차림: c, 좋은쪽: ci === 0 ? 첫좋은쪽 : (첫좋은쪽 === 'ㄱ' ? 'ㄴ' : 'ㄱ'), 묶음: [] }));
  묶음들.forEach((묶음잴장, bi) => {
    const 장들 = [
      ...묶음잴장.map((j) => ({ id: `잴:${j.컷}`, 컷: j.컷, 경로: j.경로 })),
      { id: `숨:${숨은[0].번호}`, 숨은장: '좋음', 줄: 숨은[0] },
      { id: `숨:${숨은[1].번호}`, 숨은장: '나쁨', 줄: 숨은[1] },
    ];
    let 앞 = null;
    for (const c of 차림) {
      const 차례 = 섞기(장들, `${소금}\u0000${칸}\u0000${c.차림}\u0000${bi + 1}`, 앞);
      c.묶음.push({ 묶음: bi + 1, 장: 차례 });
      앞 = 차례;
    }
  });
  return { 계획: { 칸, 단계, 본보기, 숨은, 잴장: 정리잴장, 묶음들, 차림 } };
}

/** 뽑기 — 견줌 판을 뜬다. 던지지 않는다. → { ok: true, 실림, 견줌, 못뜬칸 } | { ok: false, 까닭 } (열쇠는 돌려주지 않는다) */
function 뽑기(요청 = {}) {
  try { return 뽑기안(요청); } catch (e) { return { ok: false, 까닭: `뽑기가 멈췄다: ${e.message}` }; }
}

function 뽑기안(요청) {
  const 실패 = (까닭) => ({ ok: false, 까닭 });
  if (!요청 || typeof 요청 !== 'object' || Array.isArray(요청)) return 실패('요청이 객체가 아니다');
  if (!요청.편) return 실패('요청에 편(편 폴더 이름이나 경로)이 없다');
  let 표식;
  try { 표식 = 편표식(요청.편); } catch (e) { return 실패(e.message); }
  if (요청.소금 == null || String(요청.소금) === '') return 실패('요청에 소금이 없다(같은 소금이면 같은 차림이 나온다)');
  const 소금 = String(요청.소금);
  if (!요청.판폴더) return 실패('요청에 판폴더(이름 가린 사본을 놓을 자리)가 없다');
  if (!요청.실림) return 실패('요청에 실림(견줌실림.json을 쓸 경로)이 없다');
  if (!Array.isArray(요청.칸) || !요청.칸.length) return 실패('요청에 칸 목록이 없다');
  const 판폴더 = path.resolve(String(요청.판폴더));
  const 실림 = path.resolve(String(요청.실림));
  const 창고 = 창고자리({ 창고: 요청.창고 });
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) return 실패(읽음.까닭);

  const 계획들 = [], 못뜬칸 = [], 본칸 = new Set();
  for (const 항목 of 요청.칸) {
    const 칸 = 값맞춤(칸목록, 항목 && 항목.칸);
    if (칸 && 본칸.has(칸)) { 못뜬칸.push({ 칸, 단계: String((항목 && 항목.단계) ?? ''), 까닭: '같은 칸이 요청에 두 번 있다' }); continue; }
    if (칸) 본칸.add(칸);
    const r = 칸계획(창고, 읽음.색인, 항목, { 표식, 컨셉: 요청.컨셉, 소금 });
    if (r.못뜸) 못뜬칸.push(r.못뜸); else 계획들.push(r.계획);
  }
  if (!계획들.length) return { ok: true, 실림: null, 견줌: [], 못뜬칸 };
  if (!ffmpeg있음()) return 실패('ffmpeg가 없다(PATH). 견줌 판의 장을 다시 뜨지 못한다');

  // 쓰기 전에: 판폴더 아래 놓일 모든 파일과 메모 답 파일이 올라가지 않는 자리인지, 칸 폴더가 비었는지
  const 메모뿌리 = path.dirname(실림);
  const 쓸파일 = [];
  for (const p of 계획들) {
    const 칸폴더 = path.join(판폴더, 칸이름(p.칸));
    if (fs.existsSync(칸폴더) && fs.readdirSync(칸폴더).length) return 실패(`${칸폴더}이(가) 이미 있다. 판 폴더는 회차마다 새로 준다 — 아무것도 쓰지 않았다`);
    for (const c of p.차림) {
      for (const b of c.묶음) {
        const 폴더 = path.join(칸폴더, c.차림, String(b.묶음));
        쓸파일.push(path.join(폴더, 'ㄱ.png'), path.join(폴더, 'ㄴ.png'), ...b.장.map((_, i) => path.join(폴더, 장이름(i))));
        쓸파일.push(path.join(메모뿌리, ...답파일이름(p.칸, c.차림, b.묶음).split('/')));
      }
    }
  }
  const 자리 = 안올라가는지(쓸파일);
  if (!자리.ok) return 실패(자리.까닭);

  // 칸마다 장을 같은 길로 다시 뜨고 놓는다. 한 칸이 실패하면 그 칸 폴더만 걷고 다른 칸은 뜬다
  const 뜬 = [];
  for (const p of 계획들) {
    const 칸폴더 = path.join(판폴더, 칸이름(p.칸));
    try {
      const 뜬장 = new Map();
      const 떠 = (열쇠, 원천) => { if (!뜬장.has(열쇠)) 뜬장.set(열쇠, 다시뜨기(원천)); return 뜬장.get(열쇠); };
      const 창고장 = (줄) => 떠(`창고:${줄.번호}`, path.join(창고, 줄.파일));
      const 돌림 = { 칸: p.칸, 단계: p.단계, 차림: [] };
      for (const c of p.차림) {
        const 쪽장 = c.좋은쪽 === 'ㄱ' ? { ㄱ: p.본보기[0], ㄴ: p.본보기[1] } : { ㄱ: p.본보기[1], ㄴ: p.본보기[0] };
        const 차림돌림 = { 차림: c.차림, 묶음: [] };
        for (const b of c.묶음) {
          const 폴더 = path.join(칸폴더, c.차림, String(b.묶음));
          fs.mkdirSync(폴더, { recursive: true });
          const ㄱ = path.join(폴더, 'ㄱ.png'), ㄴ = path.join(폴더, 'ㄴ.png');
          fs.writeFileSync(ㄱ, 창고장(쪽장.ㄱ), { flag: 'wx' });
          fs.writeFileSync(ㄴ, 창고장(쪽장.ㄴ), { flag: 'wx' });
          const 장경로 = b.장.map((x, i) => {
            const 파일 = path.join(폴더, 장이름(i));
            fs.writeFileSync(파일, x.줄 ? 창고장(x.줄) : 떠(`잴:${x.컷}`, x.경로), { flag: 'wx' });
            return 파일;
          });
          차림돌림.묶음.push({ 묶음: b.묶음, ㄱ, ㄴ, 장: 장경로, 답파일: 답파일이름(p.칸, c.차림, b.묶음) });
        }
        돌림.차림.push(차림돌림);
      }
      뜬.push({ 계획: p, 돌림 });
    } catch (e) {
      try { fs.rmSync(칸폴더, { recursive: true, force: true }); } catch { /* 걷지 못함 */ }
      못뜬칸.push({ 칸: p.칸, 단계: p.단계, 까닭: `장을 뜨지 못했다: ${e.message}` });
    }
  }
  if (!뜬.length) return { ok: true, 실림: null, 견줌: [], 못뜬칸 };

  // 실림 — 본보기의 경로 · 출처 · 좋은 쪽 · 숨은 장은 없다. 회차는 차림이 다른 두 뽑기의 실림이 같은 글이 되어 열쇠가 덮이지 않게 하는 임의 값이다
  const 실림글 = `${JSON.stringify({
    판: 색인판,
    회차: crypto.randomBytes(6).toString('hex'),
    칸: 뜬.map(({ 계획: p }) => ({
      칸: p.칸,
      단계: p.단계,
      차림수: p.차림.length,
      묶음수: p.묶음들.length,
      잴장: p.묶음들.flatMap((묶음잴장, bi) => 묶음잴장.map((j) => ({ 컷: j.컷, 지문: j.지문, 묶음: bi + 1 }))),
      쓴번호: [...p.본보기, ...p.숨은].map((x) => x.번호).sort((a, b) => a - b),
      답파일: p.차림.flatMap((c) => c.묶음.map((b) => ({ 차림: c.차림, 묶음: b.묶음, 파일: 답파일이름(p.칸, c.차림, b.묶음) }))),
    })),
  }, null, 2)}\n`;
  const 실림지문 = sha256글(실림글);
  const 열쇠 = {
    판: 색인판,
    실림지문,
    편표식: 표식,
    소금,
    만든때: new Date().toISOString(),
    쓴번호: [...new Set(뜬.flatMap(({ 계획: p }) => [...p.본보기, ...p.숨은].map((x) => x.번호)))].sort((a, b) => a - b),
    칸: 뜬.map(({ 계획: p }) => ({
      칸: p.칸,
      단계: p.단계,
      본보기: { 좋음: p.본보기[0].번호, 나쁨: p.본보기[1].번호 },
      숨은장: { 좋음: p.숨은[0].번호, 나쁨: p.숨은[1].번호 },
      차림: p.차림.map((c) => ({
        차림: c.차림,
        좋은쪽: c.좋은쪽,
        묶음: c.묶음.map((b) => ({
          묶음: b.묶음,
          답파일: 답파일이름(p.칸, c.차림, b.묶음),
          장: b.장.map((x, i) => (x.줄 ? { 이름: 장이름(i), 숨은장: x.숨은장, 번호: x.줄.번호 } : { 이름: 장이름(i), 컷: x.컷 })),
        })),
      })),
    })),
  };
  통째쓰기(path.join(창고, '열쇠', `${실림지문}.json`), `${JSON.stringify(열쇠, null, 2)}\n`);
  통째쓰기(실림, 실림글);
  return { ok: true, 실림, 견줌: 뜬.map((x) => x.돌림), 못뜬칸 };
}

/* ── 더하기 · 고치기 · 빼기 ── */

function 짝확인(색인, 줄, 짝번호) {
  const 상대 = 색인.줄.find((x) => x.번호 === 짝번호);
  if (!상대) throw new 사용오류(`짝 ${짝번호}번이 색인에 없다`);
  if (상대.번호 === 줄.번호) throw new 사용오류('짝은 자기 자신이 아니다');
  if (값맞춤(칸목록, 상대.칸) !== 줄.칸) throw new 사용오류(`짝 ${짝번호}번은 칸이 다르다(${상대.칸})`);
  if (값맞춤(쪽목록, 상대.쪽) === 줄.쪽) throw new 사용오류(`짝 ${짝번호}번도 ${줄.쪽}이다. 짝은 같은 컷의 지적본과 고쳐서 받아들이신 판을 잇는다`);
  if (Number.isInteger(상대.짝) && 상대.짝 !== 줄.번호 && 색인.줄.some((x) => x.번호 === 상대.짝)) {
    throw new 사용오류(`${짝번호}번은 이미 ${상대.짝}번과 짝이다. 먼저 고치기 ${짝번호} --짝 없음`);
  }
  return 상대;
}

function 번호읽기(값, 이름 = '번호') {
  const s = String(값 ?? '').trim();
  if (!/^\d+$/.test(s) || Number(s) < 1) throw new 사용오류(`${이름}은(는) 1 이상의 정수다(받은 값: ${값})`);
  return Number(s);
}

const 비움 = (값) => 붙임(값) === '없음';

/** 더하기. 같은 지문 · 칸 · 단계의 줄이 있으면 더하지 않는다. → { ok: true, 번호, 있음? } (입력 오류는 던진다) */
function 더하기(옵션 = {}) {
  const 칸 = 값맞춤(칸목록, 옵션.칸);
  if (!칸) throw new 사용오류(`모르는 칸이다(${옵션.칸}). 칸: ${칸목록.join(' · ')}`);
  const 쪽 = 값맞춤(쪽목록, 옵션.쪽);
  if (!쪽) throw new 사용오류(`모르는 쪽이다(${옵션.쪽}). 쪽: 좋음 · 나쁨`);
  const 단계 = 값맞춤(단계목록, 옵션.단계);
  if (!단계) throw new 사용오류(`모르는 단계다(${옵션.단계}). 단계: ${단계목록.join(' · ')}`);
  if ((칸 === '말소리') !== 소리단계.has(단계)) throw new 사용오류(`${칸} 칸에는 ${단계} 단계가 없다(말소리는 소리 단계, 그림 칸은 그림 단계)`);
  if (옵션.컨셉 == null || 옵션.컨셉 === true || !String(옵션.컨셉).trim()) throw new 사용오류('--컨셉을 준다(컨셉이 없으면 공통)');
  const 컨셉 = 컨셉맞춤(옵션.컨셉);
  if (옵션.출처 == null || 옵션.출처 === true || !String(옵션.출처).trim()) throw new 사용오류('--출처를 준다(만족 사례 번호나 지적 열쇠. 말씀은 옮기지 않는다)');
  const 출처 = 한줄(옵션.출처, '출처', 출처상한);
  if (옵션.편 == null || 옵션.편 === true) throw new 사용오류('--편을 준다(편 폴더 경로나 이름)');
  const 표식 = 편표식(옵션.편);
  const 흠갈래 = 옵션.흠 == null ? null : 값맞춤(흠목록, 옵션.흠);
  if (옵션.흠 != null && !흠갈래) throw new 사용오류(`모르는 흠이다(${옵션.흠}). 흠: ${흠목록.join(' · ')}`);
  if (흠갈래 && !(칸 === '말소리' && 쪽 === '나쁨')) throw new 사용오류('흠은 말소리 칸의 나쁜 줄에만 적는다');
  const 등급 = 옵션.등급 == null ? null : 값맞춤(등급목록, 옵션.등급);
  if (옵션.등급 != null && !등급) throw new 사용오류(`모르는 등급이다(${옵션.등급}). 등급: ${등급목록.join(' · ')}`);
  const 만든것 = 옵션.만든것 == null ? false : 불(옵션.만든것, '만든것');
  const 시험용 = 옵션.시험용 == null ? false : 불(옵션.시험용, '시험용');
  const 바뀐것 = 옵션.바뀐것 == null ? null : 한줄(옵션.바뀐것, '바뀐것', 바뀐것상한) || null;
  const 짝번호 = 옵션.짝 == null ? null : 번호읽기(옵션.짝, '--짝');

  // 원천
  const 원천들 = ['그림', '영상', '소리'].filter((k) => 옵션[k] != null && 옵션[k] !== true);
  if (원천들.length !== 1) throw new 사용오류('원천은 --그림 · --영상 · --소리 가운데 하나만 준다');
  const 원천 = path.resolve(String(옵션[원천들[0]]));
  if (!fs.existsSync(원천) || !fs.statSync(원천).isFile()) throw new 사용오류(`원천 파일이 없다(${원천})`);
  let 종류, 확장자, 뽑은자리;
  const 초 = 옵션.초 == null ? null : 초읽기(옵션.초, '초');
  const 시작 = 옵션.시작 == null ? null : 초읽기(옵션.시작, '시작');
  const 끝 = 옵션.끝 == null ? null : 초읽기(옵션.끝, '끝');
  if (시작 != null && 끝 != null && 끝 <= 시작) throw new 사용오류('--끝은 --시작보다 뒤다');
  if (원천들[0] === '그림') {
    if (초 != null || 시작 != null || 끝 != null) throw new 사용오류('--그림에는 --초 · --시작 · --끝을 주지 않는다');
    확장자 = path.extname(원천).slice(1).toLowerCase();
    if (!그림확장자.has(확장자)) throw new 사용오류(`그림은 ${[...그림확장자].join(' · ')} 파일이다`);
    if (확장자 === 'jpeg') 확장자 = 'jpg';
    종류 = '그림'; 뽑은자리 = { 경로: 원천 };
  } else if (원천들[0] === '영상' && 초 != null) {
    if (시작 != null || 끝 != null) throw new 사용오류('영상에서는 --초(한 장)와 --시작 · --끝(소리 구간) 가운데 하나만 준다');
    종류 = '장'; 확장자 = 'png'; 뽑은자리 = { 경로: 원천, 초 };
  } else if (원천들[0] === '영상') {
    if (시작 == null || 끝 == null) throw new 사용오류('영상에서는 --초 <초>(한 장)나 --시작 <초> --끝 <초>(소리 구간)를 준다');
    종류 = '소리'; 확장자 = 'wav'; 뽑은자리 = { 경로: 원천, 시작, 끝 };
  } else {
    if (초 != null) throw new 사용오류('--소리에는 --초 대신 --시작 · --끝을 준다');
    종류 = '소리'; 확장자 = 'wav'; 뽑은자리 = { 경로: 원천, ...(시작 != null ? { 시작 } : {}), ...(끝 != null ? { 끝 } : {}) };
  }
  if ((종류 === '소리') !== (칸 === '말소리')) throw new 사용오류(종류 === '소리' ? `소리는 말소리 칸에 올린다(받은 칸: ${칸})` : '말소리 칸에는 소리를 올린다(--소리, 또는 --영상 --시작 --끝)');
  if (종류 === '장' && 단계 !== '영상에서 뜬 장') throw new 사용오류('영상에서 뜬 장은 「영상에서 뜬 장」 단계다');

  const 창고 = 창고자리(옵션);
  창고준비(창고);
  const 풀기 = 잠그기(창고);
  const 임시 = path.join(창고, `.더하기-${process.pid}-${crypto.randomBytes(4).toString('hex')}.${확장자}`);
  try {
    const 읽음 = 색인읽기(창고);
    if (!읽음.색인) throw new 사용오류(읽음.까닭);
    const 색인 = 읽음.색인;
    if (종류 === '그림') fs.copyFileSync(원천, 임시, fs.constants.COPYFILE_EXCL);
    else if (종류 === '장') fs.writeFileSync(임시, 장뜨기(원천, 초), { flag: 'wx' });
    else 소리자르기(원천, 시작, 끝, 임시);
    const 지문 = sha256파일(임시);
    const 같은 = 색인.줄.find((x) => x.지문 === 지문 && 값맞춤(칸목록, x.칸) === 칸 && 값맞춤(단계목록, x.단계) === 단계);
    if (같은) return { ok: true, 번호: 같은.번호, 있음: true };
    const 번호 = 색인.다음번호;
    const 파일 = `${번호}.${확장자}`;
    const 줄 = {
      번호, 칸, 컨셉, 쪽, 단계, 파일, 지문, 출처, 편표식: 표식, 뽑은자리,
      짝: null, 바뀐것, 등급, 만든것, 흠갈래, 시험용, 올린날: 오늘KST(),
    };
    if (짝번호 != null) {
      const 상대 = 짝확인(색인, 줄, 짝번호);
      줄.짝 = 짝번호;
      상대.짝 = 번호;
    }
    const 놓을 = path.join(창고, 파일);
    if (fs.existsSync(놓을)) throw new 사용오류(`${파일}이(가) 이미 창고에 있다. 색인과 매체가 어긋났다 — 점검을 돌린다`);
    이름바꾸기(임시, 놓을);
    try {
      색인쓰기(창고, { ...색인, 다음번호: 번호 + 1, 줄: [...색인.줄, 줄] });
    } catch (e) {
      try { fs.rmSync(놓을, { force: true }); } catch { /* 걷지 못함 */ }
      throw e;
    }
    return { ok: true, 번호 };
  } finally {
    try { fs.rmSync(임시, { force: true }); } catch { /* 이미 옮김 */ }
    풀기();
  }
}

const 고칠칸 = new Set(['짝', '바뀐것', '등급', '흠', '시험용', '컨셉', '출처']);

/** 고치기 — 짝 · 바뀐것 · 등급 · 흠 · 시험용 · 컨셉 · 출처만 고친다. 「없음」은 짝 · 바뀐것 · 등급 · 흠을 비운다 */
function 고치기(번호값, 옵션 = {}) {
  const 번호 = 번호읽기(번호값);
  const 바꿀 = Object.keys(옵션).filter((k) => k !== '창고');
  const 모름 = 바꿀.filter((k) => !고칠칸.has(k));
  if (모름.length) throw new 사용오류(`고칠 수 없는 칸이다(${모름.join(' · ')}). 고치기는 ${[...고칠칸].join(' · ')}만 고친다`);
  if (!바꿀.length) throw new 사용오류(`고칠 칸을 준다(${[...고칠칸].map((k) => `--${k}`).join(' ')})`);
  const 창고 = 창고자리(옵션);
  if (!fs.existsSync(색인파일(창고))) throw new 사용오류(색인읽기(창고).까닭);
  const 풀기 = 잠그기(창고);
  try {
    const { 색인 } = 열기(옵션);
    const 새줄 = 색인.줄.map((x) => ({ ...x }));
    const 줄 = 새줄.find((x) => x.번호 === 번호);
    if (!줄) throw new 사용오류(`${번호}번이 색인에 없다`);
    const 칸 = 값맞춤(칸목록, 줄.칸), 쪽 = 값맞춤(쪽목록, 줄.쪽);
    const 작업색인 = { ...색인, 줄: 새줄 };
    if ('짝' in 옵션) {
      const 옛짝 = 새줄.find((x) => x.번호 === 줄.짝);
      if (비움(옵션.짝)) {
        if (옛짝 && 옛짝.짝 === 번호) 옛짝.짝 = null;
        줄.짝 = null;
      } else {
        const 짝번호 = 번호읽기(옵션.짝, '--짝');
        const 상대 = 짝확인(작업색인, { 번호, 칸, 쪽 }, 짝번호);
        if (옛짝 && 옛짝 !== 상대 && 옛짝.짝 === 번호) 옛짝.짝 = null;
        줄.짝 = 짝번호;
        상대.짝 = 번호;
      }
    }
    if ('바뀐것' in 옵션) 줄.바뀐것 = 비움(옵션.바뀐것) ? null : (한줄(옵션.바뀐것, '바뀐것', 바뀐것상한) || null);
    if ('등급' in 옵션) {
      if (비움(옵션.등급)) 줄.등급 = null;
      else { const 등급 = 값맞춤(등급목록, 옵션.등급); if (!등급) throw new 사용오류(`모르는 등급이다(${옵션.등급})`); 줄.등급 = 등급; }
    }
    if ('흠' in 옵션) {
      if (비움(옵션.흠)) 줄.흠갈래 = null;
      else {
        const 흠 = 값맞춤(흠목록, 옵션.흠);
        if (!흠) throw new 사용오류(`모르는 흠이다(${옵션.흠}). 흠: ${흠목록.join(' · ')}`);
        if (!(칸 === '말소리' && 쪽 === '나쁨')) throw new 사용오류('흠은 말소리 칸의 나쁜 줄에만 적는다');
        줄.흠갈래 = 흠;
      }
    }
    if ('시험용' in 옵션) 줄.시험용 = 불(옵션.시험용, '시험용');
    if ('컨셉' in 옵션) {
      if (옵션.컨셉 === true || !String(옵션.컨셉 ?? '').trim()) throw new 사용오류('--컨셉에 값을 준다(없으면 공통)');
      줄.컨셉 = 컨셉맞춤(옵션.컨셉);
    }
    if ('출처' in 옵션) {
      if (옵션.출처 === true || !String(옵션.출처 ?? '').trim()) throw new 사용오류('--출처에 값을 준다');
      줄.출처 = 한줄(옵션.출처, '출처', 출처상한);
    }
    색인쓰기(창고, 작업색인);
    return { ok: true, 번호 };
  } finally { 풀기(); }
}

/** 빼기 — 색인에서 빼고 매체와 그 줄(<번호>.json)을 뺀것\으로 옮긴다(지우지 않는다). 그 줄을 가리키던 짝은 비운다 */
function 빼기(번호값, 옵션 = {}) {
  const 번호 = 번호읽기(번호값);
  const 창고 = 창고자리(옵션);
  if (!fs.existsSync(색인파일(창고))) throw new 사용오류(색인읽기(창고).까닭);
  const 풀기 = 잠그기(창고);
  try {
    const { 색인 } = 열기(옵션);
    const 줄 = 색인.줄.find((x) => x.번호 === 번호);
    if (!줄) throw new 사용오류(`${번호}번이 색인에 없다`);
    const 뺀것 = path.join(창고, '뺀것');
    fs.mkdirSync(뺀것, { recursive: true });
    const 빈이름 = (이름) => {
      const 확 = path.extname(이름), 몸 = path.basename(이름, 확);
      for (let k = 1; ; k += 1) { const 후보 = path.join(뺀것, k === 1 ? 이름 : `${몸}_${k}${확}`); if (!fs.existsSync(후보)) return 후보; }
    };
    const 줄파일 = 빈이름(`${번호}.json`);
    fs.writeFileSync(줄파일, `${JSON.stringify({ ...줄, 뺀날: 오늘KST() }, null, 2)}\n`, { flag: 'wx' });
    const 매체 = path.join(창고, 줄.파일);
    const 옮긴곳 = fs.existsSync(매체) ? 빈이름(줄.파일) : null;
    if (옮긴곳) 이름바꾸기(매체, 옮긴곳);
    const 풀린짝 = [];
    const 새줄 = 색인.줄.filter((x) => x.번호 !== 번호).map((x) => {
      if (x.짝 !== 번호) return x;
      풀린짝.push(x.번호);
      return { ...x, 짝: null };
    });
    try { 색인쓰기(창고, { ...색인, 줄: 새줄 }); } catch (e) {
      if (옮긴곳) { try { 이름바꾸기(옮긴곳, 매체); } catch { /* 되돌리지 못함 */ } }
      try { fs.rmSync(줄파일, { force: true }); } catch { /* 걷지 못함 */ }
      throw e;
    }
    return { ok: true, 번호, 매체옮김: Boolean(옮긴곳), 풀린짝 };
  } finally { 풀기(); }
}

/* ── 점검 · 수 ── */

/** 칸 · 단계 · 컨셉마다 수(시험용 뺌). 물을 수 있음 = 그 컨셉과 공통을 합쳐 좋음 셋 · 나쁨 셋 이상 */
function 수세기(색인) {
  const 칸단계 = [];
  for (const 칸 of 칸목록) for (const 단계 of 단계목록) if ((칸 === '말소리') === 소리단계.has(단계)) 칸단계.push({ 칸, 단계 });
  const 빈수 = () => ({ 좋음: 0, 나쁨: { 실제: 0, 만든: 0 } });
  let 꼴틀린줄 = 0;
  const 표 = 칸단계.map((x) => ({ ...x, ...빈수(), 시험용: 0, 컨셉별: new Map() }));
  for (const 줄 of 색인.줄) {
    const 칸 = 값맞춤(칸목록, 줄.칸), 단계 = 값맞춤(단계목록, 줄.단계), 쪽 = 값맞춤(쪽목록, 줄.쪽);
    const 칸줄 = 표.find((x) => x.칸 === 칸 && x.단계 === 단계);
    if (!칸줄 || !쪽) { 꼴틀린줄 += 1; continue; }
    if (줄.시험용 !== false && 줄.시험용 != null) { 칸줄.시험용 += 1; continue; }
    const 컨셉 = 컨셉맞춤(줄.컨셉);
    if (!칸줄.컨셉별.has(컨셉)) 칸줄.컨셉별.set(컨셉, 빈수());
    for (const 셈 of [칸줄, 칸줄.컨셉별.get(컨셉)]) {
      if (쪽 === '좋음') 셈.좋음 += 1; else if (줄.만든것 === true) 셈.나쁨.만든 += 1; else 셈.나쁨.실제 += 1;
    }
  }
  const 나쁨합 = (x) => x.나쁨.실제 + x.나쁨.만든;
  const 칸들 = 표.map((x) => {
    const 공 = x.컨셉별.get(공통) || 빈수();
    const 컨셉 = [...x.컨셉별.entries()].sort(([a], [b]) => (a === 공통 ? -1 : b === 공통 ? 1 : 글비교(a, b))).map(([이름, 셈]) => {
      const 좋 = 셈.좋음 + (이름 === 공통 ? 0 : 공.좋음);
      const 나 = 나쁨합(셈) + (이름 === 공통 ? 0 : 나쁨합(공));
      return { 컨셉: 이름, 좋음: 셈.좋음, 나쁨: { ...셈.나쁨 }, 물을수있음: 좋 >= 3 && 나 >= 3 };
    });
    return { 칸: x.칸, 단계: x.단계, 좋음: x.좋음, 나쁨: { ...x.나쁨 }, 시험용: x.시험용, 물을수있음: 컨셉.some((c) => c.물을수있음), 물을수있는컨셉: 컨셉.filter((c) => c.물을수있음).map((c) => c.컨셉), 컨셉 };
  });
  return { 칸: 칸들, 꼴틀린줄 };
}

/** 점검 → { ok, 창고, 줄수, 열쇠수, 흠: [글], 알림: [글], 칸: 수세기().칸 } (창고가 없거나 깨졌으면 ok: false와 흠 한 줄) */
function 점검(옵션 = {}) {
  const 창고 = 창고자리(옵션);
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) return { ok: false, 창고, 줄수: 0, 열쇠수: 0, 흠: [읽음.까닭], 알림: [], 칸: [] };
  const 색인 = 읽음.색인;
  const 흠 = [], 알림 = [];
  const 번호들 = new Map(색인.줄.map((x) => [x.번호, x]));
  for (const 줄 of 색인.줄) {
    const 머리 = `${줄.번호}번`;
    const 칸 = 값맞춤(칸목록, 줄.칸), 단계 = 값맞춤(단계목록, 줄.단계), 쪽 = 값맞춤(쪽목록, 줄.쪽);
    if (!칸 || 칸 !== 줄.칸) 흠.push(`${머리}: 모르는 칸이다(${줄.칸})`);
    if (!단계 || 단계 !== 줄.단계) 흠.push(`${머리}: 모르는 단계다(${줄.단계})`);
    if (!쪽 || 쪽 !== 줄.쪽) 흠.push(`${머리}: 모르는 쪽이다(${줄.쪽})`);
    if (칸 && 단계 && (칸 === '말소리') !== 소리단계.has(단계)) 흠.push(`${머리}: ${칸} 칸에 ${단계} 단계가 맞지 않는다`);
    if (줄.흠갈래 != null && 값맞춤(흠목록, 줄.흠갈래) !== 줄.흠갈래) 흠.push(`${머리}: 모르는 흠이다(${줄.흠갈래})`);
    if (줄.등급 != null && 값맞춤(등급목록, 줄.등급) !== 줄.등급) 흠.push(`${머리}: 모르는 등급이다(${줄.등급})`);
    if (typeof 줄.시험용 !== 'boolean') 흠.push(`${머리}: 시험용이 참 · 거짓이 아니다(뽑기는 시험용으로 치고 뺀다)`);
    if (typeof 줄.만든것 !== 'boolean') 흠.push(`${머리}: 만든것이 참 · 거짓이 아니다`);
    if (typeof 줄.편표식 !== 'string' || !/^[0-9a-f]{12}$/.test(줄.편표식)) 흠.push(`${머리}: 편표식이 12자 지문이 아니다(지금 편 빼기가 듣지 않는다)`);
    if (!String(줄.출처 ?? '').trim()) 흠.push(`${머리}: 출처가 없다`);
    if (줄.짝 != null && (!Number.isInteger(줄.짝) || !번호들.has(줄.짝))) 흠.push(`${머리}: 짝 ${줄.짝}번이 색인에 없다`);
    const 파일 = path.join(창고, 줄.파일);
    if (!fs.existsSync(파일)) 흠.push(`${머리}: 파일이 없다(${줄.파일})`);
    else if (sha256파일(파일) !== 줄.지문) 흠.push(`${머리}: 파일의 지문이 색인과 다르다(${줄.파일})`);
  }
  // 열쇠 속에 시험용 줄의 번호가 없어야 한다
  const 시험용번호 = new Set(색인.줄.filter((x) => x.시험용 !== false && x.시험용 != null).map((x) => x.번호));
  const 열쇠폴더 = path.join(창고, '열쇠');
  const 열쇠들 = fs.existsSync(열쇠폴더) ? fs.readdirSync(열쇠폴더).filter((n) => n.endsWith('.json')) : [];
  for (const 이름 of 열쇠들) {
    let 열쇠;
    try { 열쇠 = JSON.parse(fs.readFileSync(path.join(열쇠폴더, 이름), 'utf8')); } catch { 흠.push(`열쇠 ${이름}을(를) 읽지 못했다`); continue; }
    const 쓴 = new Set(Array.isArray(열쇠.쓴번호) ? 열쇠.쓴번호 : []);
    for (const 칸 of Array.isArray(열쇠.칸) ? 열쇠.칸 : []) {
      for (const 묶 of [칸.본보기, 칸.숨은장]) for (const v of Object.values(묶 || {})) 쓴.add(v);
    }
    const 걸린 = [...쓴].filter((n) => 시험용번호.has(n));
    if (걸린.length) 흠.push(`열쇠 ${이름}에 시험용 줄 ${걸린.join(', ')}번이 있다`);
  }
  // 색인에 없는 파일(끊긴 더하기의 찌꺼기 들)
  const 아는 = new Set(['색인.json', '색인.lock', '열쇠', '되돌려', '뺀것', ...색인.줄.map((x) => x.파일)]);
  const 낯선 = fs.readdirSync(창고).filter((n) => !아는.has(n));
  if (낯선.length) 알림.push(`색인에 없는 파일 ${낯선.length}개: ${낯선.slice(0, 5).join(', ')}${낯선.length > 5 ? ' …' : ''}`);
  const { 칸: 칸들, 꼴틀린줄 } = 수세기(색인);
  if (꼴틀린줄) 알림.push(`칸 · 단계 · 쪽이 맞지 않아 수에서 뺀 줄 ${꼴틀린줄}개`);
  return { ok: !흠.length, 창고, 줄수: 색인.줄.length, 열쇠수: 열쇠들.length, 흠, 알림, 칸: 칸들 };
}

/** 수 → { ok, 칸: [{ 칸, 단계, 좋음, 나쁨: { 실제, 만든 }, 시험용, 물을수있음, 물을수있는컨셉, 컨셉: [...] }] } — 경로 · 출처 · 바뀐것은 담지 않는다 */
function 수(옵션 = {}) {
  const 창고 = 창고자리(옵션);
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) return { ok: false, 까닭: 읽음.없음 ? '창고가 없다(색인.json이 없다)' : '색인.json이 깨졌다 — 점검을 돌린다' };
  const { 칸 } = 수세기(읽음.색인);
  return { ok: true, 칸 };
}

const 나쁨글 = (n) => `나쁨 ${n.실제 + n.만든}(실제 ${n.실제} · 만든 ${n.만든})`;

/* ── 명령 줄 ── */

function 인자풀기(argv) {
  const 위치 = [], 깃발 = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const 이름 = a.slice(2);
      const 다음 = argv[i + 1];
      if (다음 !== undefined && !다음.startsWith('--')) { 깃발[이름] = 다음; i += 1; } else 깃발[이름] = true;
    } else 위치.push(a);
  }
  return { 위치, 깃발 };
}

const 받는깃발 = {
  더하기: ['창고', '칸', '쪽', '단계', '컨셉', '출처', '편', '그림', '영상', '초', '소리', '시작', '끝', '짝', '바뀐것', '등급', '만든것', '흠', '시험용'],
  고치기: ['창고', ...고칠칸],
  빼기: ['창고'],
  점검: ['창고'],
  수: ['창고', 'json'],
  뽑기: ['창고', '요청', 'json'],
};

const 값없이받는깃발 = new Set(['json', '만든것', '시험용']);

function 깃발거르기(명령, 깃발) {
  const 받음 = new Set(받는깃발[명령]);
  const 모름 = Object.keys(깃발).filter((k) => !받음.has(k));
  if (모름.length) throw new 사용오류(`${명령}은(는) ${모름.map((k) => `--${k}`).join(' ')}을(를) 받지 않는다`);
  const 빈 = Object.keys(깃발).filter((k) => 깃발[k] === true && !값없이받는깃발.has(k));
  if (빈.length) throw new 사용오류(`${빈.map((k) => `--${k}`).join(' ')}에 값을 준다`);
}

function 쓰는법() {
  return [
    '쓰는 법(자세히는 이 파일 머리말):',
    '  node tools/관문본보기.js 더하기 --칸 <칸> --쪽 좋음|나쁨 --단계 <단계> --컨셉 <컨셉|공통> --출처 <열쇠> --편 <편 폴더> (--그림 <파일> | --영상 <파일> --초 <초> | --소리 <파일> [--시작 --끝] | --영상 <파일> --시작 <초> --끝 <초>)',
    '  node tools/관문본보기.js 고치기 <번호> [--짝 · --바뀐것 · --등급 · --흠 · --시험용 · --컨셉 · --출처]',
    '  node tools/관문본보기.js 빼기 <번호>',
    '  node tools/관문본보기.js 점검',
    '  node tools/관문본보기.js 수 [--json]',
    '  node tools/관문본보기.js 뽑기 --요청 <요청.json> [--json]',
    '  모든 명령: --창고 <폴더>(없으면 환경 변수 SYNK_관문본보기, 그것도 없으면 %LOCALAPPDATA%\\synk\\관문본보기)',
  ].join('\n');
}

function 주(argv = process.argv.slice(2), 출력 = (s) => console.log(s), 오류 = (s) => console.error(s)) {
  const [명령, ...나머지] = argv;
  if (['채점', '정하기', '열린줄'].includes(명령)) { 오류(`${명령}: 아직 짓지 않았다(견줌 덩이)`); return 2; }
  if (!명령 || !받는깃발[명령]) { 오류(명령 ? `모르는 명령이다: ${명령}\n${쓰는법()}` : 쓰는법()); return 1; }
  try {
    const { 위치, 깃발 } = 인자풀기(나머지);
    깃발거르기(명령, 깃발);
    if (명령 === '더하기') {
      if (위치.length) throw new 사용오류(`더하기는 위치 인자를 받지 않는다(${위치.join(' ')})`);
      const r = 더하기(깃발);
      출력(r.있음 ? `이미 있다: ${r.번호}번(같은 지문 · 칸 · 단계). 더하지 않았다` : `더했다: ${r.번호}번`);
      return 0;
    }
    if (명령 === '고치기' || 명령 === '빼기') {
      if (위치.length !== 1) throw new 사용오류(`${명령} <번호>`);
      const { 창고, ...고칠 } = 깃발;
      if (명령 === '고치기') { const r = 고치기(위치[0], { ...고칠, ...(창고 ? { 창고 } : {}) }); 출력(`고쳤다: ${r.번호}번`); return 0; }
      const r = 빼기(위치[0], { 창고 });
      출력(`뺐다: ${r.번호}번${r.매체옮김 ? '(매체는 뺀것\\으로 옮겼다)' : '(매체 파일은 이미 없었다)'}${r.풀린짝.length ? ` · 짝을 비운 줄: ${r.풀린짝.join(', ')}번` : ''}`);
      return 0;
    }
    if (위치.length) throw new 사용오류(`${명령}은(는) 위치 인자를 받지 않는다(${위치.join(' ')})`);
    if (명령 === '점검') {
      const r = 점검(깃발);
      const 줄 = [`창고: ${r.창고}`, `줄 ${r.줄수}개 · 열쇠 ${r.열쇠수}개`];
      if (r.흠.length) 줄.push(`흠 ${r.흠.length}:`, ...r.흠.map((x) => `  - ${x}`)); else 줄.push('흠 없음');
      if (r.칸.length) {
        줄.push('칸과 단계마다(시험용 뺌):');
        for (const x of r.칸) 줄.push(`  ${x.칸} · ${x.단계}: 좋음 ${x.좋음} · ${나쁨글(x.나쁨)} · 시험용 ${x.시험용} — 물을 수 있음: ${x.물을수있음 ? `예(컨셉: ${x.물을수있는컨셉.join(', ')})` : '아니오'}`);
      }
      for (const a of r.알림) 줄.push(`알림: ${a}`);
      if (r.흠.length) 줄.push('흠을 고친 뒤(고치기 · 빼기, 또는 매체를 되살림) 다시 점검한다.');
      출력(줄.join('\n'));
      return r.ok ? 0 : 1;
    }
    if (명령 === '수') {
      const r = 수(깃발);
      if (!r.ok) { 오류(r.까닭); return 1; }
      if (깃발.json) { 출력(JSON.stringify({ 칸: r.칸 }, null, 2)); return 0; }
      const 줄 = ['본보기 창고 수(시험용 뺌. 물을 수 있음 = 그 컨셉과 공통을 합쳐 같은 단계의 좋음 셋 · 나쁨 셋):'];
      for (const x of r.칸) {
        줄.push(`${x.칸} · ${x.단계}: 좋음 ${x.좋음} · ${나쁨글(x.나쁨)} · 시험용 ${x.시험용} — 물을 수 있음: ${x.물을수있음 ? '예' : '아니오'}`);
        for (const c of x.컨셉) 줄.push(`  컨셉 ${c.컨셉}: 좋음 ${c.좋음} · ${나쁨글(c.나쁨)} — 물을 수 있음: ${c.물을수있음 ? '예' : '아니오'}`);
      }
      출력(줄.join('\n'));
      return 0;
    }
    // 뽑기
    if (!깃발.요청 || 깃발.요청 === true) throw new 사용오류('뽑기 --요청 <요청.json>');
    let 요청;
    try { 요청 = JSON.parse(fs.readFileSync(path.resolve(깃발.요청), 'utf8').replace(/^﻿/, '')); } catch (e) { throw new 사용오류(`요청 파일을 읽지 못했다(${e.message})`); }
    if (깃발.창고) 요청 = { ...요청, 창고: 깃발.창고 };
    const r = 뽑기(요청);
    if (깃발.json) 출력(JSON.stringify(r, null, 2));
    if (!r.ok) { if (!깃발.json) 오류(`뽑지 못했다: ${r.까닭}`); return 1; }
    if (!깃발.json) {
      const 줄 = [];
      for (const x of r.견줌) {
        const 묶음수 = x.차림[0].묶음.length;
        const 장수 = x.차림[0].묶음.reduce((합, b) => 합 + b.장.length - 2, 0);
        줄.push(`떴다: ${x.칸} · ${x.단계} — 차림 ${x.차림.length} · 묶음 ${묶음수} · 잴 장 ${장수}`);
      }
      for (const x of r.못뜬칸) 줄.push(`못 떴다: ${x.칸} · ${x.단계} — ${x.까닭}`);
      if (r.실림) 줄.push(`실림: ${r.실림}`);
      출력(줄.join('\n'));
    }
    return r.못뜬칸.length ? 2 : 0;
  } catch (e) {
    if (e instanceof 사용오류) { 오류(e.message); return 1; }
    오류(`멈췄다: ${e.stack || e.message}`);
    return 1;
  }
}

module.exports = {
  고르기, 편표식, 창고자리, 뽑기, 더하기, 고치기, 빼기, 점검, 수, 주,
  색인읽기, png글, 칸목록, 단계목록, 흠목록, 등급목록, 긴변, 묶음상한, 사용오류,
};

if (require.main === module) process.exitCode = 주();
