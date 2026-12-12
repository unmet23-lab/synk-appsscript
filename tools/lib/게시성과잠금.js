'use strict';
/**
 * 게시 성과 장부 잠금(<작업본>/output/게시성과/잠금) — tools/게시성과.js와 서버자동화 받기(tools/서버자동화/받기.cjs)가 함께 쓰고,
 * tools/예약결과.js도 제 이력 잠금으로 쓴다(2026-12-12, 12-13 OS 잠금으로 다시 지음).
 *
 * 잠금은 OS가 쥐고 OS가 푼다. 잠금 파일에는 아무것도 쓰지 않고, 적힌 글도 보지 않는다.
 *   · Windows: 공유 모드 0으로 연다(libuv UV_FS_O_EXLOCK). 쥔 동안 다른 열기는 EBUSY이고, 쥔 프로세스가 끝나거나 죽으면 OS가 손잡이를 닫아 풀린다.
 *   · 리눅스(서버 판정 작업 · GitHub Actions 시험): 연 fd를 flock(1)에 stdio 3으로 넘겨 `flock -n -x 3`을 건다. flock 잠금은 열린 파일 설명에
 *     붙으므로 flock이 끝나도 우리 fd가 열려 있는 동안 남고, 우리 프로세스가 죽으면 풀린다. fcntl 잠금으로 바꾸지 않는다(같은 프로세스가
 *     그 파일의 다른 fd를 닫기만 해도 풀린다).
 *   · 그 밖의 플랫폼은 던진다.
 * 그래서 주인이 죽은 잠금을 치우는 「회수」가 없다. 12-12에는 파일 글 잠금(만들기 wx + 주인 pid · 낡음)을 썼는데 회수(옮겼다 되돌리기, 회수 열쇠)가
 * r1 ~ r3 세 회차 연달아 경쟁을 냈다(GPT 아스트라) — 파일 시스템에는 「글이 X일 때만 지우기」가 원자적으로 없어 회수를 묶는 열쇠에도 같은
 * 회수가 필요했다. 12-13 설계 관문에서 Fable 설계 검토를 받아 OS 잠금으로 바꿨다(옛 글 잠금을 알아보는 pid 판정은 다시 넣지 않는다).
 * 잡은 직후 경로를 한 번 더 열어 그 한 번으로 두 가지를 함께 본다(따로 열면 그 사이 파일이 바뀌고 남이 새 파일을 잡았을 때 남의 잠금을 제
 * 잠금으로 본다 — r4). ① 경로가 쥔 손잡이와 같은 파일(dev · ino, bigint — Windows ino는 2^53을 넘는다)인가 — 잡는 사이 파일이 지워지고 다시
 * 만들어졌으면(리눅스) 닫고 다시 잡는다. ② 잠금이 정말 걸렸나 — 리눅스는 새로 연 fd의 flock -n이 막혀야 하고, Windows는 보통 열기가 EBUSY여야
 * 한다. 아니면 던진다(배타 열기 숫자를 Node가 무시하게 되거나 flock이 일을 안 하면 모든 실행이 함께 잡는다). 끝으로 경로가 아직 쥔 파일인지
 * 다시 본다(r5).
 * EBUSY(리눅스는 flock 종료 1)만 「남이 쥠」이다. 잠깐 다시 해 보고(백신 · 색인이 잠깐 열 수 있다) 그래도 막히면 null이고, 부르는 쪽은 종료 75로
 * 끝낸다. EPERM · EACCES는 잠깐 다시 해 본 뒤 던지고(0도 75도 아니다), 그 밖의 오류는 바로 던진다.
 * 풀기는 닫기만 한다(파일을 지우거나 쓰거나 자르지 않는다). 옛 판의 낡은 잠금 글이 남은 파일도 열리면 잡은 것이다.
 *
 *   const 잠금 = 잡기(파일, { 누가: '받기' }) → { token, fd, 물려받음, 열림, 풀기() } | null
 * 자식에게 물려줄 때는 부모가 spawnSync의 설정에 물려줄설정(잠금)을 펼친다(stdio[3]에 잠금 fd, 환경 변수 SYNK_POST_PERF_LOCK=3). 비동기 spawn은
 * 쓰지 않는다 — 그 순간 뜨는 다른 자식에게 샐 수 있다. 자식은 환경 변수를 지운 뒤 잡기(파일, { 물려받음: 그 값 })로 받는다. 자식은 먼저 보통으로
 * 잡아 보고, 막혔을 때만 fd 3이 그 잠금 파일(같은 dev · ino)의 잠금 손잡이인지 본다(리눅스는 fd 3에 flock -n을 다시 건다 — 같은 열린 파일
 * 설명이면 바로 된다). fd 3이 없거나 다른 파일이면 null(75)이다. 넘겨받은 손잡이가 자식이 끝날 때까지 잠금을 지키므로 부모가 먼저 죽어도 남이
 * 끼어들 틈이 없다. 이어 쓴 잠금은 부모가 푼다. Node는 시작할 때 물려받은 fd를 손자에게 넘기지 않게 표시하므로(uv_disable_stdio_inheritance)
 * 손자는 잠금을 쥐지 않는다.
 * 시험: node --test tests/게시성과잠금.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 물려받음환경 = 'SYNK_POST_PERF_LOCK';
const 물려받는fd = 3;
const 배타열기 = 0x10000000; // libuv UV_FS_O_EXLOCK — Windows에서 공유 모드 0(리눅스에서는 뜻이 없어 쓰지 않는다)
const 기본다시 = 5;
const 쉼ms = 200;

const 잠깐 = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

function 플랫폼() {
  if (process.platform === 'win32' || process.platform === 'linux') return process.platform;
  throw new Error(`게시 성과 잠금은 Windows와 리눅스에서만 잡는다(지금 ${process.platform})`);
}

/** 리눅스: 그 fd(열린 파일 설명)에 flock -n -x를 건다 → true(잡음) | false(남이 쥠). 종료 1만 남이 쥔 것이고 그 밖은 던진다 */
function flock걸기(fd) {
  const r = spawnSync('flock', ['-n', '-x', String(물려받는fd)], { stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8', windowsHide: true, timeout: 30_000 });
  if (r.error) {
    const 없음 = r.error.code === 'ENOENT';
    throw Object.assign(new Error(`flock을 부르지 못했다(${r.error.code || r.error.message})${없음 ? ' — 리눅스 잠금에는 util-linux의 flock이 있어야 한다' : ''}`), { code: 없음 ? 'NO_FLOCK' : r.error.code });
  }
  if (r.status === 0) return true;
  if (r.status === 1) return false;
  throw new Error(`flock이 ${r.status === null ? `신호 ${r.signal}` : `종료 ${r.status}`}로 끝났다: ${String(r.stderr || '').trim().slice(0, 200)}`);
}

const 안걸림 = (파일, 플) => Object.assign(new Error(`게시 성과 잠금이 걸리지 않는다 — 같은 경로를 남이 함께 잡을 수 있다(${플 === 'win32' ? '배타 열기가 무시됐다' : 'flock이 잠그지 않는다'}): ${파일}`), { code: 'LOCK_NOT_ENFORCED' });

/**
 * 쥔 손잡이가 지금 그 경로의 파일이고 그 파일에 잠금이 정말 걸렸나 → '잡음' | '바뀜'(경로가 없거나 다른 파일 — 닫고 다시 잡는다). 안 걸렸으면 던진다.
 * 같은 파일 보기와 걸렸나 보기를 경로의 한 번 열기로 함께 본다. 따로 열면 그 사이 파일이 바뀌고 남이 새 파일을 잡았을 때 남의 잠금을 제 잠금으로
 * 보고 둘이 함께 쥔다(r4 GPT 아스트라).
 *   · 리눅스: 경로를 새로 연 fd가 쥔 손잡이와 같은 dev · ino이고, 그 fd의 flock -n이 막혀야 한다.
 *   · Windows: 경로를 보통으로 열면 EBUSY여야 한다. 공유 모드 0으로 쥔 파일은 지우거나 바꿔 끼울 수 없다.
 * 끝으로 경로가 아직 쥔 파일인지 한 번 더 본다. 걸렸나를 보는 사이 경로가 바뀌고 남이 새 파일을 잡았으면(그래도 옛 파일의 걸렸나는 제 잠금으로
 * 막힌다) 「바뀜」이다(r5 GPT 아스트라). 그래서 돌려준 잠금은 돌려주기 직전에 경로가 가리킨 파일의 잠금이다. 돌려준 뒤에 모듈 밖에서 파일을
 * 지우거나 바꿔 끼우는 것은 막지 못한다(한계 — 이 모듈은 잠금 파일을 지우거나 바꾸지 않는다).
 */
function 내잠금인가(fd, 파일, 플) {
  const 쥔것 = fs.fstatSync(fd, { bigint: true });
  const 같다 = (b) => 쥔것.isFile() && 쥔것.dev === b.dev && 쥔것.ino === b.ino;
  if (플 === 'win32') {
    let 본fd = null;
    try { 본fd = fs.openSync(파일, 'r'); } catch (e) {
      if (e.code === 'ENOENT') return '바뀜';
      if (e.code !== 'EBUSY') throw e;
    }
    if (본fd !== null) { fs.closeSync(본fd); throw 안걸림(파일, 플); }
  } else {
    let 본fd;
    try { 본fd = fs.openSync(파일, fs.constants.O_RDONLY); } catch (e) { if (e.code === 'ENOENT') return '바뀜'; throw e; }
    try {
      if (!같다(fs.fstatSync(본fd, { bigint: true }))) return '바뀜';
      if (flock걸기(본fd)) throw 안걸림(파일, 플);
    } finally { fs.closeSync(본fd); }
  }
  let 지금;
  try { 지금 = fs.statSync(파일, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return '바뀜'; throw e; }
  return 같다(지금) ? '잡음' : '바뀜';
}

/** 한 번 잡아 본다 → { fd } | { 바쁨: true } | { 바뀜: true } | { 오류 } — 그 밖의 오류는 던진다 */
function 한번잡기(파일, 플, 시험) {
  let fd;
  if (플 === 'win32') {
    try { fd = fs.openSync(파일, fs.constants.O_RDWR | fs.constants.O_CREAT | (시험.잠금안걸림 ? 0 : 배타열기)); } catch (e) {
      if (e.code === 'EBUSY') return { 바쁨: true };
      if (e.code === 'EPERM' || e.code === 'EACCES') return { 오류: e };
      throw e;
    }
  } else {
    try { fd = fs.openSync(파일, fs.constants.O_RDWR | fs.constants.O_CREAT); } catch (e) {
      if (e.code === 'EPERM' || e.code === 'EACCES') return { 오류: e };
      throw e;
    }
    let 잡힘 = false;
    try { 잡힘 = 시험.잠금안걸림 ? true : flock걸기(fd); } finally { if (!잡힘) fs.closeSync(fd); }
    if (!잡힘) return { 바쁨: true };
  }
  try {
    if (typeof 시험.잡은뒤 === 'function') 시험.잡은뒤(fd);
    if (내잠금인가(fd, 파일, 플) === '바뀜') { fs.closeSync(fd); return { 바뀜: true }; }
    return { fd };
  } catch (e) {
    try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
    throw e;
  }
}

/** 부모가 stdio[3]으로 넘긴 잠금 손잡이를 이어 쓴다 → 잠금 | null(fd 3이 없거나 그 잠금 파일이 아니거나, 남이 쥔 잠금) */
function 이어받기(파일, 플, 누가) {
  // fd 3이 없거나 다른 파일이면 손대지 않는다(남의 파일에 flock을 걸지 않게 먼저 거른다). 판정은 아래 내잠금인가의 한 번 열기다.
  try {
    const a = fs.fstatSync(물려받는fd, { bigint: true });
    const b = fs.statSync(파일, { bigint: true });
    if (!(a.isFile() && a.dev === b.dev && a.ino === b.ino)) return null;
  } catch { return null; }
  if (플 === 'linux' && !flock걸기(물려받는fd)) return null;
  if (내잠금인가(물려받는fd, 파일, 플) !== '잡음') return null;
  return {
    token: `${process.pid}:${Date.now()}:물려받음${누가 ? `:${누가}` : ''}`,
    fd: 물려받는fd,
    물려받음: true,
    열림: true,
    풀기() { /* 부모가 푼다 — 넘겨받은 손잡이는 이 프로세스가 끝날 때 닫힌다 */ },
  };
}

function 새잠금(fd, 누가) {
  let 열림 = true;
  return {
    token: `${process.pid}:${Date.now()}${누가 ? `:${누가}` : ''}`,
    fd,
    물려받음: false,
    get 열림() { return 열림; },
    풀기() {
      if (!열림) return;
      열림 = false;
      try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
    },
  };
}

/**
 * 잡기(파일, { 누가, 물려받음, 다시 }) → 잠금 | null(남이 쥠)
 * 물려받음: 부모가 준 SYNK_POST_PERF_LOCK 값('3'일 때만 fd 3을 본다). 다시: 막혔을 때 몇 번까지 해 보나(쉼 200ms, 기본 5번 — 약 1초).
 * 시험(시험만 쓴다): 잠금안걸림 — 실제 잠금을 빼고 「걸렸나」 점검이 던지는지 본다. 잡은뒤(fd) — 잡은 직후 · 내 잠금인지 보기 전에 부른다.
 */
function 잡기(파일, { 누가 = '', 물려받음 = null, 다시 = 기본다시, 시험 = {} } = {}) {
  const 플 = 플랫폼();
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 이어볼 = 물려받음 !== null && 물려받음 !== undefined && String(물려받음).trim() === String(물려받는fd);
  const 번 = Math.max(1, Math.floor(Number(다시)) || 1);
  for (let i = 1; ; i += 1) {
    const r = 한번잡기(파일, 플, 시험 || {});
    if (r.fd !== undefined) return 새잠금(r.fd, 누가);
    if (r.바쁨 && 이어볼) {
      const 이음 = 이어받기(파일, 플, 누가);
      if (이음) return 이음;
    }
    if (i >= 번) {
      if (r.오류) throw r.오류;
      return null;
    }
    잠깐(쉼ms);
  }
}

/** 자식 spawnSync에 펼칠 설정 — 쥔 잠금이 없으면 물려주지 않는다(환경 변수도 지운다) → { env, stdio } */
function 물려줄설정(잠금, env = process.env) {
  const 새env = { ...env };
  delete 새env[물려받음환경];
  if (!잠금 || 잠금.열림 === false || !Number.isInteger(잠금.fd)) return { env: 새env, stdio: ['pipe', 'pipe', 'pipe'] };
  새env[물려받음환경] = String(물려받는fd);
  return { env: 새env, stdio: ['pipe', 'pipe', 'pipe', 잠금.fd] };
}

module.exports = { 잡기, 물려줄설정, 물려받음환경, 물려받는fd };
