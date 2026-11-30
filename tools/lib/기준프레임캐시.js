'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const v8 = require('node:v8');
const { execFileSync } = require('node:child_process');
const { verifiedHelper } = require('./windows-helper.cjs');

// 빈 자리가 없으면 같은 번호의 오래된 기준 하나만 교체한다. 두 열쇠의 번호가
// 겹쳐도 저장한 열쇠 전체를 대조하므로 재계산만 일어난다. 최대 64 × 32 MiB.
const 칸수 = 64, 압축한도 = 32 * 1024 * 1024, 풀린한도 = 192 * 1024 * 1024;
const 해시 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function 열린파일지문(fd) {
  const hash = crypto.createHash('sha256');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let offset = 0, n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, offset)) > 0) {
    hash.update(buf.subarray(0, n));
    offset += n;
  }
  return hash.digest('hex');
}

function 파일지문(file) {
  const fd = fs.openSync(file, 'r');
  try { return 열린파일지문(fd); } finally { fs.closeSync(fd); }
}

// 재생목록·그림 수열은 이 파일 밖에도 프레임 원천이 있다.
function 단일영상(fd) {
  const head = Buffer.alloc(12);
  if (fs.readSync(fd, head, 0, head.length, 0) !== head.length) return false;
  return head.toString('ascii', 4, 8) === 'ftyp' || head.readUInt32BE(0) === 0x1a45dfa3 ||
    (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'AVI ');
}

function 명령파일(name) {
  for (const dir of [process.cwd(), ...(process.env.PATH || '').split(path.delimiter)]) {
    const file = path.resolve(dir.replace(/^"|"$/g, ''), name);
    if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file;
  }
  throw new Error(name);
}

function 모듈지문() {
  try {
    return 해시(JSON.stringify([__filename, ...['글자검사.js', '글자인식.js', 'windows-helper.cjs']
      .map(f => path.join(__dirname, f))].map(f => 해시(fs.readFileSync(f)))));
  } catch { return null; }
}
const 시작모듈 = 모듈지문();

function 도구지문() {
  // 운영체제의 OCR 엔진과 한국어 자료까지 식별할 수 있는 이 환경에서만 다시 쓴다.
  if (process.platform !== 'win32' || !시작모듈 || 모듈지문() !== 시작모듈) return null;
  try {
    const windows = process.env.SystemRoot;
    const sys = path.join(windows, 'System32');
    const ffmpeg = 명령파일('ffmpeg.exe');
    const 판 = execFileSync(ffmpeg, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const 도구 = [path.join(__dirname, '글자인식.ps1'),
      ffmpeg, 명령파일('powershell.exe'), path.join(sys, 'Windows.Media.Ocr.dll'),
      path.join(sys, 'WindowsCodecs.dll'), path.join(windows, 'OCR', 'ko-kr', 'MsOcrRes.orp')];
    let 경로 = 'PowerShell';
    try { 경로 = path.basename(verifiedHelper()); } catch { /* OCR도 이때 PowerShell을 쓴다. */ }
    return 해시(JSON.stringify([시작모듈, process.versions.node, os.release(), os.version(), 판, 경로, ...도구.map(파일지문)]));
  } catch {
    return null;
  }
}

function 읽기(file, key, frameBytes) {
  try {
    if (fs.statSync(file).size > 압축한도) return null;
    const raw = zlib.inflateSync(fs.readFileSync(file), { maxOutputLength: 풀린한도 });
    const row = v8.deserialize(raw);
    if (row.key !== key || !Buffer.isBuffer(row.gray) || !row.gray.length || row.gray.length % frameBytes ||
        !Array.isArray(row.ocr) || row.ocr.length !== row.gray.length / frameBytes || !row.ocr.every(Array.isArray)) return null;
    return row;
  } catch {
    return null;
  }
}

const 상태값 = s => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join('/');
const 열린상태 = fd => 상태값(fs.fstatSync(fd, { bigint: true }));
const 변경오류 = file => Object.assign(new Error(`검사 중 기준 영상이 바뀌었다(${path.basename(file)}). 렌더가 끝난 영상으로 다시 검사한다.`), { code: 'SYNK_REFERENCE_CHANGED' });
const 핸들부족 = e => e.code === 'EMFILE' || e.code === 'ENFILE';
const 핸들오류 = (file, code) => Object.assign(new Error(`파일 핸들이 부족해 기준 영상 ‘${path.basename(file)}’의 내용을 확인할 수 없습니다 (${code}).`), { code: 'SYNK_REFERENCE_HANDLES' });

function 경로상태(file) {
  try { return { 상태: fs.statSync(file, { bigint: true }) }; }
  catch (e) { return { 상태: null, 핸들코드: 핸들부족(e) ? e.code : null }; }
}

// 캐시 사용 여부와 별개로 한 회차에서 비교할 원본을 고정한다. 일반 파일이
// 아니거나 내용을 읽지 못하면 경로 상태만 남기고 원래 ffmpeg 처리를 따른다.
function 원본기록(파일, 이전) {
  const { 상태: s, 핸들코드 } = 경로상태(파일);
  const 원본 = { 입력: 파일, 처음상태: s ? 상태값(s) : null, 영상지문: null, 핸들코드 };
  if (!s?.isFile()) return 원본;
  let fd;
  try {
    fd = fs.openSync(파일, 'r');
    if (열린상태(fd) !== 원본.처음상태) throw 변경오류(파일);
    원본.영상지문 = 열린파일지문(fd);
    if (열린상태(fd) !== 원본.처음상태) throw 변경오류(파일);
  } catch (e) {
    if (e.code === 'SYNK_REFERENCE_CHANGED') throw e;
    if (핸들부족(e)) 원본.핸들코드 = e.code;
  } finally { if (fd !== undefined) fs.closeSync(fd); }
  const 끝 = 경로상태(파일);
  if (끝.핸들코드) {
    // 마지막 상태를 못 읽었어도 그 전에 실제로 확인한 교체는 구별한다.
    const 바뀐값 = 이전 && ['처음상태', '영상지문'].some(항목 =>
      이전[항목] != null && 원본[항목] != null && 이전[항목] !== 원본[항목]);
    if (바뀐값) throw 변경오류(파일);
    throw 핸들오류(파일, 끝.핸들코드);
  }
  if (!끝.상태 || 상태값(끝.상태) !== 원본.처음상태) throw 변경오류(파일);
  return 원본;
}

function 닫기(대상) {
  for (const fd of [대상.grayFd, 대상.ocrFd]) if (fd !== undefined) fs.closeSync(fd);
}

function 준비(파일, 필터, 지문, 프레임크기, 방 = path.join(os.tmpdir(), 'synk-text-reference-v1'), 원본 = 원본기록(파일)) {
  if (!지문 || !원본.영상지문) return {};
  const 대상 = {};
  try {
    대상.grayFd = fs.openSync(파일, 'r');
    if (열린상태(대상.grayFd) !== 원본.처음상태) throw 변경오류(파일);
    if (!단일영상(대상.grayFd)) return {};
    const key = 해시(JSON.stringify([원본.영상지문, 필터, 지문, 프레임크기]));
    const 칸 = Number.parseInt(key.slice(0, 2), 16) % 칸수;
    const file = path.join(방, 칸 + '.deflate');
    const 기록 = 읽기(file, key, 프레임크기);
    if (기록) return { 기록 };
    // 두 입력의 읽기 위치는 독립적이다. 원본이 교체되어도 같은 파일을 끝까지 읽는다.
    대상.ocrFd = fs.openSync(파일, 'r');
    if (열린상태(대상.ocrFd) !== 원본.처음상태) throw 변경오류(파일);
    Object.assign(대상, 원본, { file, key });
    return 대상;
  } catch (e) {
    if (e.code === 'SYNK_REFERENCE_CHANGED') throw e;
    return {};
  }
  finally { if (!대상.file) 닫기(대상); }
}

function 원본대조오류(원본, 캐시 = {}) {
  const 파일 = 원본.입력;
  try {
    const 끝 = 원본기록(파일, 원본);
    for (const 항목 of ['처음상태', '영상지문']) {
      if (끝[항목] === 원본[항목]) continue;
      const 확인못함 = [원본, 끝].find(기록 => 기록[항목] === null && 기록.핸들코드);
      return 확인못함 ? 핸들오류(파일, 확인못함.핸들코드) : 변경오류(파일);
    }
    if (캐시.grayFd !== undefined && (열린상태(캐시.grayFd) !== 원본.처음상태 || 열린상태(캐시.ocrFd) !== 원본.처음상태)) return 변경오류(파일);
    return null;
  } catch (e) {
    if (핸들부족(e)) return 핸들오류(파일, e.code);
    if (e.code === 'SYNK_REFERENCE_HANDLES') return e;
    return 변경오류(파일);
  }
}

const 같은원본 = (원본, 캐시) => 원본대조오류(원본, 캐시) === null;

function 저장(대상, gray, ocr, 프레임크기) {
  if (!gray.length || gray.length >= 풀린한도 || ocr.length !== gray.length / 프레임크기) return;
  const tmp = 대상.file + '.' + crypto.randomUUID() + '.tmp';
  try {
    const raw = v8.serialize({ key: 대상.key, gray, ocr });
    if (raw.length > 풀린한도) return;
    const bytes = zlib.deflateSync(raw, { level: 1 });
    if (bytes.length > 압축한도) return;
    fs.mkdirSync(path.dirname(대상.file), { recursive: true });
    fs.writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, 대상.file);
  } catch { /* 공간 부족, 쓰기 권한, 동시 쓰기 실패는 이미 측정한 판정을 바꾸지 않는다. */ }
  finally { try { fs.rmSync(tmp, { force: true }); } catch { /* 닫히기 전인 파일 */ } }
}

module.exports = { 도구지문, 원본기록, 변경오류, 준비, 같은원본, 원본대조오류, 닫기, 저장 };
