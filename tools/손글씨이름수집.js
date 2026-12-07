#!/usr/bin/env node
'use strict';
/**
 * 손글씨이름 수집 — 09시 「손글씨이름」 편의 몽골어 댓글 이름을 한글 답글로 바꾸고, 요청 많은 이름을 다음 편 소재 장부에 쌓는다.
 *
 *   node tools/손글씨이름수집.js 변환 <몽골이름> [--json]
 *   node tools/손글씨이름수집.js 수집 --입력 <댓글JSON> [--후보파일 <경로>] [--답글출력 <임시JSON>] [--답글기록 <편/게시/답글기록.json>]
 *                                   [--기록확정] [--이력파일 <.tmp/이력.json>] [--마케팅폴더 <경로>] [--날짜 YYYY-MM-DD] [--json]
 *   node tools/손글씨이름수집.js 다음후보 [--수 3] [--후보파일 <경로>] [--마케팅폴더 <경로>] [--json]
 *
 * 개인정보: 입력 댓글에서 text(또는 댓글) 칸만 읽는다. 작성자 · 핸들 · 프로필 · 사용자 ID는 읽지도 쓰지도 않는다.
 *   답글 출력에는 호출자가 준 불투명 commentId만 남기고, 그 파일은 공개 저장소 밖(OS 임시 폴더 등)이나 저장소의 .tmp/ 안에만 쓴다.
 *   후보 장부에는 { 이름, 한글, 음절, 요청수, 첫요청일, 최근요청일, 제작됨 }(초기 시드만 출처)만 남는다.
 *   답글기록.json에는 날짜별 답글 건수만 더한다(LAB.md 43줄 — 이름은 적지 않는다). 건수는 --답글출력(답글 초안)을 함께 쓰거나
 *   --기록확정을 줄 때만 더한다(초안 없이 운영 답글 건수를 부풀리지 않는다). 같은 묶음 안의 같은 commentId는 한 번만 센다.
 *   --이력파일(선택, 저장소 .tmp/ 또는 저장소 밖만)에는 처리한 commentId의 SHA-256 앞 16자리만 남겨, 다음 실행의 재시도에서 같은 댓글을 다시 세지 않는다.
 *   입력 · 후보파일 · 답글출력 · 답글기록 · 이력파일은 서로 같은 실경로일 수 없다.
 *   후보 장부를 쓰기 전에 --답글출력 경로와 기존 --답글기록 형식(plain object · 날짜별건수 plain object)을 먼저 확인하고, 틀리면 아무것도 쓰지 않고 멈춘다.
 * 동시 실행: 장부 · 답글기록은 OS 임시 폴더의 synk-name-locks/<경로 해시>.lock.sqlite OS 잠금(tools/lib/OS잠금.js) 안에서
 *   읽고 → 합치고 → 임시 파일 → renameSync로 바꿔 끼운다(잠금 파일은 공개 저장소에 생기지 않는다).
 */
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const path = require('node:path');
const { OS잠금 } = require('./lib/OS잠금.js');
const { 변환하기, 답글문구, 이름꼴 } = require('./lib/몽골이름한글.js');

const 저장소 = path.resolve(__dirname, '..');
const 기본후보파일 = path.join(저장소, 'docs', '마케팅', '기획장부', '손글씨이름_후보.json');
const 기본마케팅폴더 = path.join(저장소, 'docs', '마케팅');
const 장부스키마 = 'synk-handwriting-name-queue/v1';
const 잠금기다림ms = 20_000;
const 편폴더꼴 = /^LAB_(몽골이름|손글씨이름)/;

const 코드포인트 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function 오늘KST() {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

function 장부정렬(후보) {
  return [...후보].sort((a, b) => (b.요청수 - a.요청수) || 코드포인트(a.이름, b.이름));
}

function 빈장부() {
  return { schema: 장부스키마, 설명: '손글씨이름(09시) 다음 편 소재 후보 — node tools/손글씨이름수집.js 수집이 댓글 이름 요청 수를 더한다. 이름 · 한글 · 음절 · 요청 수 · 날짜만 남긴다(댓글 작성자 정보 없음).', 갱신: null, 후보: [] };
}

/** 장부를 읽는다(없으면 빈 장부). 스키마가 다르면 멈춘다. */
function 장부읽기(파일 = 기본후보파일) {
  let 원;
  try { 원 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 빈장부(); throw e; }
  const j = JSON.parse(원);
  if (!j || j.schema !== 장부스키마 || !Array.isArray(j.후보)) throw new Error(`후보 장부 스키마가 ${장부스키마}가 아니다: ${path.basename(파일)}`);
  return j;
}

/** 장부 항목을 허용 칸만 남겨 다듬는다(PII가 끼어들 칸이 없다) */
function 항목다듬기(x) {
  const o = { 이름: String(x.이름), 한글: String(x.한글), 음절: Array.isArray(x.음절) ? x.음절.map(String) : Array.from(String(x.한글)), 요청수: Math.max(0, Math.floor(Number(x.요청수) || 0)), 첫요청일: x.첫요청일 || null, 최근요청일: x.최근요청일 || null, 제작됨: !!x.제작됨 };
  if (x.출처 === '초기시드') o.출처 = '초기시드';
  return o;
}

function 잠시쉼(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function 원자쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const tmp = `${파일}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(값, null, 2) + '\n', 'utf8');
    // Windows NTFS/Defender 동시 rename 일시 EPERM/EBUSY 재시도
    let err = null;
    for (let i = 0; i < 6; i++) {
      try { fs.renameSync(tmp, 파일); err = null; break; } catch (e) {
        if (process.platform === 'win32' && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES') && i < 5) {
          err = e; 잠시쉼(25 * (i + 1)); continue;
        }
        throw e;
      }
    }
    if (err) throw err;
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 무시 */ }
    throw e;
  }
}

/** 대상 파일의 잠금 DB 경로 — 공개 저장소 밖(OS 임시 폴더)에 경로 해시 이름으로 둔다 */
function 잠금경로(파일) {
  let 정규 = 실경로(path.resolve(파일));   // GD21 — 정션 · 링크 경로와 실제 경로가 같은 잠금을 쓴다
  if (process.platform === 'win32') 정규 = 정규.toLowerCase();
  const 해시 = crypto.createHash('sha256').update(정규).digest('hex').slice(0, 24);
  return path.join(os.tmpdir(), 'synk-name-locks', `${해시}.lock.sqlite`);
}

function 잠근채(파일, 일) {
  const 잠금 = OS잠금(잠금경로(파일), { 기다림ms: 잠금기다림ms });
  if (잠금.busy) throw new Error(`${path.basename(파일)} 잠금을 ${잠금기다림ms / 1000}초 안에 잡지 못했다 — 다른 수집이 끝난 뒤 다시`);
  try { return 일(잠금); } finally { 잠금.풀기(); }
}

// ─────────────────────────────── 제작된 이름 ───────────────────────────────
const 키릴이름 = '[А-ЯЁӨҮ][а-яёөү]+(?:-[А-ЯЁӨҮ][а-яёөү]+)?';
/** 편 폴더들(LAB_몽골이름* · LAB_손글씨이름*)의 기획.md · 게시/준비.json · remotion/src/name/config.ts에서 이미 만든 이름을 모은다 */
function 제작된이름들(마케팅폴더 = 기본마케팅폴더) {
  const 이름들 = new Set();
  let 폴더들 = [];
  try { 폴더들 = fs.readdirSync(마케팅폴더, { withFileTypes: true }).filter((d) => d.isDirectory() && 편폴더꼴.test(d.name)).map((d) => d.name).sort(코드포인트); } catch { return 이름들; }
  const 더하기 = (s) => { if (typeof s === 'string' && new RegExp(`^${키릴이름}$`).test(s.trim())) 이름들.add(이름꼴(s.trim())); };
  for (const 폴더 of 폴더들) {
    const 편 = path.join(마케팅폴더, 폴더);
    // 준비.json의 명시 칸(전용 편틀이 쓰는 「손글씨이름」 · 「몽골이름」 · 「이름」)
    try {
      const j = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
      for (const v of [j.몽골이름, j.이름, j.손글씨이름 && j.손글씨이름.이름, j.손글씨이름 && j.손글씨이름.몽골이름]) 더하기(v);
      // 제목의 「Батбаяр(…) → 바트바야르」 꼴
      if (typeof j.제목 === 'string') for (const m of j.제목.matchAll(new RegExp(`(${키릴이름})\\s*(?:\\([^)]*\\))?\\s*(?:→|↓)\\s*[가-힣]`, 'g'))) 더하기(m[1]);
    } catch { /* 없음 */ }
    try {
      const md = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
      const 찾은 = [...md.matchAll(new RegExp(`(${키릴이름})\\s*(?:\\([^)\\n]*\\))?\\s*(?:→|↓)\\s*[가-힣]`, 'g'))].map((m) => m[1]);
      // 「Бат → 바트」처럼 긴 이름의 조각 풀이(같은 편의 다른 이름 앞머리)는 만든 이름으로 치지 않는다
      for (const n of 찾은) if (!찾은.some((m) => m !== n && m.startsWith(n))) 더하기(n);
    } catch { /* 없음 */ }
    try {
      const ts = fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
      for (const m of ts.matchAll(/mongolian\s*:\s*['"`]([^'"`]+)['"`]/g)) 더하기(m[1]);
    } catch { /* 없음 */ }
  }
  return 이름들;
}

// ─────────────────────────────── 경로 지킴 ───────────────────────────────
/** 답글 출력(commentId가 든 임시 파일)은 공개 저장소 안에 쓰지 않는다 — 저장소 밖이거나 저장소의 .tmp/ 안만 허용 */
/** 있는 가장 가까운 조상까지 realpath를 풀고 나머지를 붙인다(심볼릭 링크 · 정션으로 저장소 안을 가리키는 길을 드러낸다) */
function 실경로(절대) {
  let 위 = 절대;
  const 남은 = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(위), ...남은.reverse()); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
    const 부모 = path.dirname(위);
    if (부모 === 위) return 절대;
    남은.push(path.basename(위));
    위 = 부모;
  }
}

function 안인가(뿌리, 대상) {
  const 상대 = path.relative(뿌리, 대상);
  return { 안: 상대 === '' || (!상대.startsWith('..' + path.sep) && 상대 !== '..' && !path.isAbsolute(상대)), 상대 };
}

function 답글출력경로확인(파일, { 저장소뿌리 = 저장소, 칸 = '--답글출력' } = {}) {
  const 절대 = path.resolve(파일);
  let 뿌리 = path.resolve(저장소뿌리);
  try { 뿌리 = fs.realpathSync.native(뿌리); } catch { /* 없는 뿌리는 그대로 */ }
  const 실 = 실경로(절대);
  const { 안, 상대 } = 안인가(뿌리, 실);
  // 겉 경로가 저장소 안인데 실경로가 밖이면(.tmp 링크 등) 실경로 기준으로 판단한다
  const 조각 = 상대.split(path.sep);
  const 첫 = 조각[0];
  if (안 && !(첫 === '.tmp' && 조각.length >= 2)) {
    throw new Error(`${칸}은 공개 저장소 안(${첫 || '.'}/)에 쓰지 않는다 — 저장소의 .tmp/ 또는 저장소 밖 임시 폴더를 준다`);
  }
  let 겉 = null;
  try { 겉 = fs.lstatSync(절대); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
  // GD16 — 최종 파일 자체가 링크면 링크 너머를 덮어쓸 수 있으니 거절 · GD18 — 기존 디렉터리도 거절
  if (겉 && 겉.isSymbolicLink()) throw new Error(`${칸}이 심볼릭 링크다(따라가 쓰지 않는다): ${path.basename(절대)}`);
  if (겉 && 겉.isDirectory()) throw new Error(`${칸}이 이미 있는 디렉터리다: ${path.basename(절대)}`);
  return 절대;
}

// ─────────────────────────────── 명령 ───────────────────────────────
function 변환(이름) {
  return 변환하기(이름);
}

const 댓글ID최대 = 512;
/** GD20 — commentId는 자르지 않는다(512자 초과 · 안전 정수 밖 숫자는 멈춘다 — 잘린 ID끼리 겹쳐 다른 댓글을 중복으로 치지 않게) */
function 댓글ID(v) {
  if (typeof v === 'string') {
    if (v.length > 댓글ID최대) throw new Error(`commentId가 ${댓글ID최대}자를 넘는다(${v.length}자)`);
    return v;
  }
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error('commentId 숫자가 안전 정수 범위 밖이다(문자열로 준다)');
    return String(v);
  }
  return null;
}

function 댓글목록(입력) {
  const j = typeof 입력 === 'string' ? JSON.parse(fs.readFileSync(입력, 'utf8')) : 입력;
  const 배열 = Array.isArray(j) ? j : j && Array.isArray(j.comments) ? j.comments : null;
  if (!배열) throw new Error('입력 JSON은 배열 또는 { comments: [...] }이어야 한다');
  // text · 댓글 · commentId만 읽는다(작성자 · 핸들 · 프로필 · ID 칸은 손대지 않는다)
  return 배열.map((c) => {
    if (typeof c === 'string') return { 글: c, commentId: null };
    const 글 = c && (typeof c.text === 'string' ? c.text : typeof c.댓글 === 'string' ? c.댓글 : '');
    return { 글, commentId: 댓글ID(c && c.commentId) };
  });
}

/**
 * 댓글 묶음을 받아 장부에 이름 요청을 더하고, (선택) 답글 목록 · 답글 건수를 쓴다.
 * 돌려줌: { 읽은댓글, 답글수, 거절: { 사유: 건수 }, 새이름수, 장부: { 후보수 }, 답글들? } — 작성자 정보 없음
 */
const 순수객체인가 = (v) => Object.prototype.toString.call(v) === '[object Object]';

/** 기존 답글기록을 읽어 형식을 확인한다 — 없으면 {}, plain object가 아니거나 날짜별건수가 plain object가 아니면 멈춘다(덮어쓰지 않는다) */
function 답글기록읽기(파일) {
  let 원;
  try { 원 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  let j;
  try { j = JSON.parse(원); } catch (e) { throw new Error(`--답글기록이 JSON이 아니다(덮어쓰지 않음): ${path.basename(파일)} — ${e.message}`); }
  if (!순수객체인가(j)) throw new Error(`--답글기록은 JSON 객체여야 한다(덮어쓰지 않음): ${path.basename(파일)}`);
  if (j.날짜별건수 !== undefined && !순수객체인가(j.날짜별건수)) throw new Error(`--답글기록의 날짜별건수가 객체가 아니다(덮어쓰지 않음): ${path.basename(파일)}`);
  // GD22 — 기존 건수가 0 이상의 정수가 아니면(문자열 · 음수 · 소수) 조용히 0으로 바꾸지 않고 멈춘다
  for (const [k, v] of Object.entries(j.날짜별건수 || {})) {
    if (!(typeof v === 'number' && Number.isInteger(v) && v >= 0)) throw new Error(`--답글기록의 날짜별건수[${k}]가 0 이상의 정수가 아니다(덮어쓰지 않음): ${path.basename(파일)}`);
  }
  return j;
}

/** GD23 · CD4 — 실제 달력 날짜만(2026-02-30 거절) */
function 달력날짜인가(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** GD17 — 실경로 비교 열쇠(Windows는 대소문자 무시) */
function 경로열쇠(p) {
  const k = 실경로(path.resolve(p));
  return process.platform === 'win32' ? k.toLowerCase() : k;
}

function 같은경로확인(칸들) {
  const 본 = new Map();
  for (const [이름, p] of 칸들) {
    if (typeof p !== 'string' || !p) continue;
    const k = 경로열쇠(p);
    if (본.has(k)) throw new Error(`${본.get(k)}와 ${이름}가 같은 파일이다 — 서로 다른 경로를 준다`);
    본.set(k, 이름);
  }
}

// GD19 · CD3 · GB17 — 처리한 commentId의 SHA-256 앞 16자리만 남기는 실행 간 이력(로컬 .tmp/ 전용)
const 이력스키마 = 'synk-handwriting-name-history/v1';
const 이력해시 = (id) => crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 16);
function 이력읽기(파일) {
  let 원;
  try { 원 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { schema: 이력스키마, 처리: [] }; throw e; }
  let j;
  try { j = JSON.parse(원); } catch (e) { throw new Error(`--이력파일이 JSON이 아니다(덮어쓰지 않음): ${path.basename(파일)}`); }
  if (!순수객체인가(j) || j.schema !== 이력스키마 || !Array.isArray(j.처리) || !j.처리.every((h) => typeof h === 'string' && /^[0-9a-f]{16}$/.test(h))) {
    throw new Error(`--이력파일 형식이 ${이력스키마}가 아니다(덮어쓰지 않음): ${path.basename(파일)}`);
  }
  return j;
}

/**
 * 댓글 묶음을 받아 장부에 이름 요청을 더하고, (선택) 답글 목록 · 답글 건수를 쓴다.
 * 답글기록 건수는 답글출력이 있거나 기록확정일 때만 더한다. 같은 commentId는 묶음 안에서 한 번만 센다.
 * 돌려줌: { 읽은댓글, 중복댓글, 답글수, 거절: { 사유: 건수 }, 새이름수, 장부: { 후보수 }, 답글출력, 답글기록반영 } — 작성자 정보 없음
 */
function 수집하기({ 입력, 댓글들, 후보파일 = 기본후보파일, 답글출력 = null, 답글기록 = null, 기록확정 = false, 이력파일 = null, 마케팅폴더 = 기본마케팅폴더, 날짜 = null, 저장소뿌리 = 저장소, 반영이력추가 = null } = {}) {
  const 오늘 = 날짜 || 오늘KST();
  if (!달력날짜인가(오늘)) throw new Error(`--날짜는 실제 달력 날짜 YYYY-MM-DD: ${오늘}`);
  // 쓰기 전에 모든 경로 · 형식을 먼저 확인한다(어느 하나라도 틀리면 장부도 건드리지 않는다)
  같은경로확인([['--입력', typeof 입력 === 'string' && 댓글들 === undefined ? 입력 : null], ['--후보파일', 후보파일], ['--답글출력', 답글출력], ['--답글기록', 답글기록], ['--이력파일', 이력파일]]);
  const 출력경로 = 답글출력 ? 답글출력경로확인(답글출력, { 저장소뿌리 }) : null;
  const 이력경로 = 이력파일 ? 답글출력경로확인(이력파일, { 저장소뿌리, 칸: '--이력파일' }) : null;
  const 기록반영 = !!답글기록 && (!!출력경로 || !!기록확정);
  if (답글기록) 답글기록읽기(답글기록);
  if (이력경로) 이력읽기(이력경로);
  const 목록 = 댓글목록(댓글들 !== undefined ? 댓글들 : 입력);
  const 일 = () => 수집본체({ 목록, 오늘, 후보파일, 출력경로, 답글기록, 기록반영, 이력경로, 마케팅폴더, 반영이력추가 });
  // 이력은 처음 읽기부터 마지막 쓰기까지 잠근다(같은 이력을 쓰는 두 재시도가 같은 댓글을 함께 세지 않게)
  return 이력경로 ? 잠근채(이력경로, (잠금) => 일(잠금)) : 일(null);
}

const 반영이력상한 = 5000;
const 반영키꼴 = /^[0-9a-f]{16}$/;
function 수집본체({ 목록, 오늘, 후보파일, 출력경로, 답글기록, 기록반영, 이력경로, 마케팅폴더, 반영이력추가 = null }) {
  const 이력 = 이력경로 ? 이력읽기(이력경로) : null;
  const 이전 = new Set(이력 ? 이력.처리 : []);
  const 거절 = {};
  const 답글들 = [];
  const 요청 = new Map(); // 이름 → { 결과, 수 }
  const 본ID = new Set();
  const 새처리 = [];
  let 중복댓글 = 0, 이전처리 = 0;
  for (const { 글, commentId } of 목록) {
    if (commentId !== null && commentId !== '') {
      if (본ID.has(commentId)) { 중복댓글 += 1; continue; }
      본ID.add(commentId);
      if (이력) {
        const h = 이력해시(commentId);
        if (이전.has(h)) { 이전처리 += 1; continue; }
        새처리.push(h);
      }
    }
    const r = 변환하기(글);
    if (!r.허용) { 거절[r.사유] = (거절[r.사유] || 0) + 1; continue; }
    const 앞 = 요청.get(r.이름);
    if (앞) 앞.수 += 1; else 요청.set(r.이름, { 결과: r, 수: 1 });
    답글들.push({ commentId, 답글: 답글문구(r) });
  }
  const 제작 = 제작된이름들(마케팅폴더);
  // GD18 — 답글 출력은 임시 파일까지 먼저 써 둔다(여기서 실패하면 후보 장부는 그대로다). 장부를 바꾼 뒤에 바꿔 끼운다.
  let 출력임시 = null;
  if (출력경로) {
    fs.mkdirSync(path.dirname(출력경로), { recursive: true });
    출력임시 = `${출력경로}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
    fs.writeFileSync(출력임시, JSON.stringify({ 설명: '답글 초안 — commentId(호출자가 준 불투명 값)와 답글만. 공개 저장소에 올리지 않는다.', 날짜: 오늘, 답글: 답글들 }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  }
  let 새이름수 = 0, 후보수 = 0;
  try {
    잠근채(후보파일, (잠금) => {
      const 장부 = 장부읽기(후보파일);
      const 표 = new Map(장부.후보.map((x) => [x.이름, 항목다듬기(x)]));
      for (const [이름, { 결과, 수 }] of 요청) {
        const 앞 = 표.get(이름);
        if (앞) {
          앞.요청수 += 수;
          앞.한글 = 결과.한글;          // GD24 — 최신 정본 표기로 맞춘다
          앞.음절 = [...결과.음절];
          앞.첫요청일 = 앞.첫요청일 && 앞.첫요청일 < 오늘 ? 앞.첫요청일 : 오늘;
          앞.최근요청일 = 앞.최근요청일 && 앞.최근요청일 > 오늘 ? 앞.최근요청일 : 오늘;
        } else {
          표.set(이름, { 이름, 한글: 결과.한글, 음절: [...결과.음절], 요청수: 수, 첫요청일: 오늘, 최근요청일: 오늘, 제작됨: false });
          새이름수 += 1;
        }
      }
      for (const x of 표.values()) if (제작.has(x.이름)) x.제작됨 = true;
      const 기존반영 = Array.isArray(장부.반영이력) ? 장부.반영이력.filter((h) => typeof h === 'string' && 반영키꼴.test(h)) : [];
      const 추가반영 = Array.isArray(반영이력추가) ? 반영이력추가.filter((h) => typeof h === 'string' && 반영키꼴.test(h)) : [];
      const 새장부 = { schema: 장부스키마, 설명: 장부.설명 || 빈장부().설명, 갱신: 오늘, 후보: 장부정렬([...표.values()]) };
      if (기존반영.length || 추가반영.length) {
        const 합 = [];
        const 본 = new Set();
        for (const h of [...기존반영, ...추가반영]) { if (!본.has(h)) { 본.add(h); 합.push(h); } }
        새장부.반영이력 = 합.slice(-반영이력상한);
      }
      후보수 = 새장부.후보.length;
      잠금.지키기();
      원자쓰기(후보파일, 새장부);
    });
    if (출력임시) { fs.renameSync(출력임시, 출력경로); 출력임시 = null; }
  } finally {
    if (출력임시) { try { fs.rmSync(출력임시, { force: true }); } catch { /* 무시 */ } }
  }
  if (기록반영) {
    잠근채(답글기록, (잠금) => {
      const 기록 = 답글기록읽기(답글기록);   // 잠금 안에서 다시 읽고 다시 확인한다
      if (!기록.설명) 기록.설명 = '이름 답글(LAB.md 43줄) — 답한 수만 날짜별로 센다(이름 · 사용자 정보는 적지 않는다, 공개 저장소).';
      const 건수 = 기록.날짜별건수 ? { ...기록.날짜별건수 } : {};
      건수[오늘] = (건수[오늘] || 0) + 답글들.length;
      기록.날짜별건수 = Object.fromEntries(Object.entries(건수).sort(([x], [y]) => 코드포인트(x, y)));
      잠금.지키기();
      원자쓰기(답글기록, 기록);
    });
  }
  if (이력경로 && 새처리.length) {
    // 해시만 남긴다(원래 commentId는 적지 않는다) — 정렬해 순서 차이로 바뀌지 않게
    const 합 = [...new Set([...이력.처리, ...새처리])].sort(코드포인트);
    원자쓰기(이력경로, { schema: 이력스키마, 설명: '손글씨이름 수집이 처리한 commentId의 SHA-256 앞 16자리 — 재시도 때 다시 세지 않는다. 공개 저장소에 올리지 않는다.', 처리: 합 });
  }
  const 결과 = { 날짜: 오늘, 읽은댓글: 목록.length, 중복댓글, 답글수: 답글들.length, 거절, 새이름수, 장부: { 후보수 }, 답글출력: !!출력경로, 답글기록반영: 기록반영 };
  if (이력경로) 결과.이전처리 = 이전처리;
  return 결과;
}

/** 아직 만들지 않은 이름 가운데 요청 많은 순(같으면 코드포인트) 상위 수개 */
function 다음후보({ 수 = 3, 후보파일 = 기본후보파일, 마케팅폴더 = 기본마케팅폴더, 제외 = [] } = {}) {
  const 장부 = 장부읽기(후보파일);
  const 제작 = 제작된이름들(마케팅폴더);
  // 제외: 다시 세우는 자기 편 이름(--다음이름 --덮어쓰기) — 제작됨으로 치지 않아 다음 후보로 밀리지 않는다
  const 다시 = new Set((Array.isArray(제외) ? 제외 : [제외]).filter(Boolean).map((n) => 이름꼴(String(n))));
  const n = Math.max(1, Math.floor(Number(수) || 3));
  return 장부정렬(장부.후보.map(항목다듬기))
    .filter((x) => 다시.has(x.이름) || (!x.제작됨 && !제작.has(x.이름)))
    .slice(0, n)
    .map(({ 이름, 한글, 음절, 요청수, 첫요청일, 최근요청일 }) => ({ 이름, 한글, 음절, 요청수, 첫요청일, 최근요청일, 제작됨: false }));
}

// ─────────────────────────────── CLI ───────────────────────────────
function 인자읽기(argv) {
  const 값칸 = new Set(['--입력', '--후보파일', '--답글출력', '--답글기록', '--이력파일', '--마케팅폴더', '--날짜', '--수']);
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--기록확정') o.기록확정 = true;
    else if (값칸.has(a)) {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 필요하다`);
      o[a.slice(2)] = argv[++i];
    } else if (a.startsWith('--')) throw new Error(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  return o;
}

const 도움말 = `손글씨이름 수집
  node tools/손글씨이름수집.js 변환 <몽골이름> [--json]
  node tools/손글씨이름수집.js 수집 --입력 <댓글JSON> [--후보파일 <경로>] [--답글출력 <임시JSON>] [--답글기록 <답글기록.json>] [--기록확정] [--이력파일 <.tmp/이력.json>] [--마케팅폴더 <경로>] [--날짜 YYYY-MM-DD] [--json]
  node tools/손글씨이름수집.js 다음후보 [--수 3] [--후보파일 <경로>] [--마케팅폴더 <경로>] [--json]`;

function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  const [명령, ...나머지] = o._;
  try {
    if (명령 === '변환') {
      const 이름 = 나머지.join(' ');
      if (!이름) throw new Error('변환할 이름이 필요하다');
      const r = 변환(이름);
      if (o.json) console.log(JSON.stringify(r, null, 1));
      else console.log(r.허용 ? 답글문구(r) : `건너뜀: ${r.사유}`);
      return r.허용 ? 0 : 1;
    }
    if (명령 === '수집') {
      if (!o.입력) throw new Error('--입력 <댓글JSON>이 필요하다');
      const r = 수집하기({ 입력: o.입력, 후보파일: o.후보파일 || 기본후보파일, 답글출력: o.답글출력 || null, 답글기록: o.답글기록 || null, 기록확정: !!o.기록확정, 이력파일: o.이력파일 || null, 마케팅폴더: o.마케팅폴더 || 기본마케팅폴더, 날짜: o.날짜 || null });
      if (o.json) console.log(JSON.stringify(r, null, 1));
      else console.log(`읽은 댓글 ${r.읽은댓글} · 답글 ${r.답글수} · 건너뜀 ${Object.values(r.거절).reduce((a, b) => a + b, 0)} · 새 이름 ${r.새이름수} · 장부 후보 ${r.장부.후보수}`);
      return 0;
    }
    if (명령 === '다음후보') {
      const r = 다음후보({ 수: o.수 || 3, 후보파일: o.후보파일 || 기본후보파일, 마케팅폴더: o.마케팅폴더 || 기본마케팅폴더 });
      if (o.json) console.log(JSON.stringify(r, null, 1));
      else for (const x of r) console.log(`${x.이름} → ${x.한글} (요청 ${x.요청수})`);
      return 0;
    }
    console.log(도움말);
    return 명령 ? 2 : 0;
  } catch (e) {
    console.error(`멈춤: ${e.message}`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main();

module.exports = { 변환, 수집하기, 잠금경로, 이력해시, 이력스키마, 달력날짜인가, 다음후보, 제작된이름들, 기본후보파일, 장부읽기, 답글출력경로확인, 장부스키마, main };
