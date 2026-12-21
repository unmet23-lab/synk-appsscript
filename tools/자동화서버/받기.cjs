#!/usr/bin/env node
'use strict';
/* 자동화 서버 받기(PC). synk-auto-1의 /srv/synk-auto/exports/를 읽기만 해서 이 PC의 제자리에 둔다.
 * 「SYNK 자동화 서버 받기」 예약(받기예약.ps1)이 PC가 켜져 있는 동안 30분마다 부른다. 서버에는 아무것도 쓰지 않는다.
 *
 *   node tools/자동화서버/받기.cjs                    받기
 *   node tools/자동화서버/받기.cjs --미리보기          무엇을 어디에 둘지만 보인다
 *   node tools/자동화서버/받기.cjs --패치목록          검토를 기다리는 패치와 막힌 패치
 *   node tools/자동화서버/받기.cjs --패치보기 <patchId>  패치 하나의 내용과 검사 결과
 *   node tools/자동화서버/받기.cjs --대기패치안함      받은 뒤 대기 패치 처리(대기패치처리.cjs)를 부르지 않는다
 *
 * 자리:
 *   design/<날짜>/*        → ~/Documents/SYNK-보관함/디자인수집/<날짜>/ (shot__x.jpg → shots/x.jpg. 다르면 서버가 더 새로울 때만 바꾼다)
 *   mail-sweep/<날짜>.md   → %LOCALAPPDATA%\synk\mail-sweep\ (git 밖)
 *   rsi/<날짜>.json        → %LOCALAPPDATA%\synk\rsi\snapshots\ (없을 때만)
 *   rsi/workspace-decisions.json → 자기개선동기.js의 잠금 안에서 PC 판단과 합친다
 *   qa/latest.json · qa/<날짜>.json → %LOCALAPPDATA%\synk\nightly-qa\ (git 밖. 서버가 더 새로울 때 원자적으로 바꾼다 — 아침 점검이 latest.json을 읽는다)
 *   autonomy/latest.json · autonomy/<날짜>.json → %LOCALAPPDATA%\synk\origin-autonomy\ (자율 두뇌 판정. QA와 같이 서버가 새로우면 원자적으로 바꾼다)
 *   frontier/latest.json · frontier/<날짜>.json → %LOCALAPPDATA%\synk\frontier-radar\ (신기술 레이더 관문 판정. 같은 규칙)
 *   patches/<patchId>/     → 글만 바꾸는 auto-doc 패치는 임시 작업본에 적용해 바로올리기로 올린다. 패치 속 코드는 한 줄도 실행하지 않는다.
 *                            코드가 든 staged-review 패치는 .tmp/자동화서버/대기패치/에 두기만 한다(적용 · 실행 안 함).
 *                            네트워크처럼 잠깐의 실패는 다음 회차에 다시 하고(연속 세 번까지), 못 올린 패치는 .tmp/자동화서버/충돌/에 두고 텔레그램 무음 한 통을 한 번만 보낸다.
 *   받은 뒤(잠금을 푼 다음) 대기패치처리.cjs를 불러 대기 패치를 승인 전 무실행으로 검사하고 텔레그램 승인을 받는다(설계 4절).
 *     운영 기본 길은 「대기패치처리.cjs --실행 --저장소 <작업본>」을 분리(detached) 자식으로 띄우고 곧바로 끝난다 — 승인 반영이 최악 45분이라
 *     30분 IgnoreNew 예약의 디자인 · 메일 · RSI 받기를 막지 않는다(GC3). 자식은 자기 대기패치.lock으로 겹침을 막는다.
 *     처리 함수를 주입하거나 옵션 대기패치동기: true면 같은 프로세스에서 기다린다(시험).
 *     SYNK_AUTO_STAGE_ENABLED=off · --대기패치안함 · 미리보기면 부르지 않는다. 시험(NODE_TEST_CONTEXT)이나 OS 임시 폴더 아래 작업본 · 호출 위치에서는
 *     옵션 대기패치실행: true 또는 대기패치처리 함수를 줄 때만 부른다(CA6 · GC2). 그 오류는 받기의 끝 코드를 바꾸지 않는다.
 *   회차 시작 때(잠금 안) 끊긴 앞 회차가 남긴 .tmp/자동화서버/사본/의 임시 작업본(120분 이상 지난 것)과 짝 잃은 refs/synk-auto-pull/ 참조를 걷는다.
 *     사본을 못 치워도 ref 지우기와 결과는 막지 않는다(12-13 C: 공간 — 치우기 예외가 finally를 빠져나가 사본 21개 · ref가 쌓였다).
 * 끝 코드: 0 성공 · 2 서버에 못 붙음 · 1 그 밖. 시험: node --test "tests/자동화서버_받기*.test.js" "tests/자동화서버_손글씨이름*.test.js"
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { acquireLock } = require('../lib/backup-primitives.cjs');
const { 공용작업본 } = require('../lib/공용작업본.js');
let 원격고속엔진 = null;
try { 원격고속엔진 = require('../lib/원격고속엔진.cjs'); } catch { /* 부분 사본·미설치 시 기존 ssh 폴백 */ }

const 기본실행표시 = Symbol('기본실행');

const 저장소 = path.resolve(__dirname, '..', '..');
const 기본 = Object.freeze({ 상한바이트: 24 * 1024 * 1024, 파일상한: 8 * 1024 * 1024, 파일수상한: 2000, 시한ms: 240000 });
const 패치모듈 = () => import(pathToFileURL(path.join(__dirname, 'lib', '패치.mjs')).href);
const 노드모듈 = () => import(pathToFileURL(path.join(__dirname, '노드.mjs')).href);

class 받기오류 extends Error { constructor(code, 연결 = false) { super(code); this.연결 = 연결; } }
const need = (ok, code, 연결 = false) => { if (!ok) throw new 받기오류(code, 연결); };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const ID = '[a-z][a-z0-9-]{1,40}-\\d{14}-[0-9a-f]{8}';
const 패치칸 = new RegExp(`^patches/(${ID})/(manifest\\.json|patch\\.diff)$`);
const 디자인칸 = /^design\/(\d{4}-\d{2}-\d{2})\/(모음\.json|실측\.json|판\.json|shot__([A-Za-z0-9가-힣_-][A-Za-z0-9가-힣_.-]{0,119}\.jpg))$/;
const 메일자문칸 = /^mail-sweep\/motif-mail-advisory\.json$/;
const 메일칸 = /^mail-sweep\/(\d{4}-\d{2}-\d{2}\.md)$/;
const RSI칸 = /^rsi\/(\d{4}-\d{2}-\d{2}\.json|workspace-decisions\.json)$/;
const QA칸 = /^qa\/(latest\.json|\d{4}-\d{2}-\d{2}\.json)$/;
const 자율칸 = /^autonomy\/(latest\.json|\d{4}-\d{2}-\d{2}\.json)$/;
const 신기술칸 = /^frontier\/(latest\.json|\d{4}-\d{2}-\d{2}\.json)$/;
/** 서버가 새로우면 원자적으로 바꾸는 판정 칸(야간 QA · 자율 두뇌 · 신기술 레이더). */
// SYNK-Fluency-1 그림자 자문 적중 통계(무PII 숫자 요약). 서버가 새로우면 꼴을 확인한 뒤 원자적으로 바꾼다.
const 텔레메트리자문칸 = /^telemetry\/(fluency-advisory\.json)$/;
const 자문요약칸 = Object.freeze(['schema', 'updatedAt', 'total', 'hits', 'misses', 'agreed', 'disagreed', 'byVerdict']);
const 자문판정칸 = Object.freeze(['total', 'hits', 'agreed']);
const 자문상한바이트 = 32 * 1024;
const 덮어쓸칸 = (rel) => QA칸.test(rel) || 자율칸.test(rel) || 신기술칸.test(rel) || 메일자문칸.test(rel) || 텔레메트리자문칸.test(rel);
const 이름칸 = /^name-queue\/(requests\.json)$/;
const 받을칸인가 = (rel) => typeof rel === 'string' && [패치칸, 디자인칸, 메일칸, 메일자문칸, RSI칸, QA칸, 자율칸, 신기술칸, 이름칸, 텔레메트리자문칸].some((r) => r.test(rel));

/**
 * 서버의 강제 명령(bin/내보내기읽기.py)에 보낼 JSON 글(순수). 코드도 뿌리 경로도 보내지 않는다(GC2 · GE1).
 */
function 원격요청(짐) {
  if (짐?.mode === 'list') return JSON.stringify({ mode: 'list' });
  need(짐?.mode === 'read' && Array.isArray(짐.rels), 'BAD_REQUEST');
  return JSON.stringify({ mode: 'read', rels: 짐.rels, fileLimit: 짐.fileLimit, cap: 짐.cap, maxFiles: 짐.maxFiles });
}

function 설정(옵션 = {}) {
  const 작업본 = 옵션.작업본 || 공용작업본(저장소);
  const 집 = 옵션.집 || os.homedir();
  const 로컬 = 옵션.로컬 || process.env.LOCALAPPDATA || path.join(집, 'AppData', 'Local');
  const env = 옵션.env || process.env;
  const 방 = path.join(작업본, '.tmp', '자동화서버');
  return {
    미리보기: 옵션.미리보기 === true, 작업본, 방, env,
    잠금: 옵션.잠금 || path.join(방, '받기.lock'),
    자리: {
      디자인: path.join(집, 'Documents', 'SYNK-보관함', '디자인수집'), 메일: path.join(로컬, 'synk', 'mail-sweep'), RSI: path.join(로컬, 'synk', 'rsi'), QA: path.join(로컬, 'synk', 'nightly-qa'),
      자율: path.join(로컬, 'synk', 'origin-autonomy'), 신기술: path.join(로컬, 'synk', 'frontier-radar'),
      // 서버 요약은 각 로컬 기록 파일과 분리한다.
      메일자문: 옵션.메일자문 || env.SYNK_MAIL_ADVISORY_SERVER_STATS || (옵션.로컬 || 옵션.집
        ? path.join(로컬, process.platform === 'win32' ? 'SYNK' : 'synk', 'cortex-native', 'telemetry', 'motif-mail-advisory-server.json')
        : require('../lib/메일고유진단.js').서버수신통계경로(undefined, env)),
      fluency자문: 옵션.fluency자문 || env.SYNK_FLUENCY_ADVISORY_SERVER_STATS || (옵션.로컬 || 옵션.집
        ? path.join(로컬, process.platform === 'win32' ? 'SYNK' : 'synk', 'cortex-native', 'telemetry', 'fluency-advisory-server.json')
        : require('../lib/댓글고유진단.js').서버수신통계경로(undefined, env)),
      재시도: path.join(방, '재시도'), 로그: path.join(방, '로그'), 적용: path.join(방, '적용'), 충돌: path.join(방, '충돌'), 대기: path.join(방, '대기패치'), 거절: path.join(방, '거절'), 사본: path.join(방, '사본'), 판단지문: path.join(방, 'rsi-판단.json'),
      이름지문: path.join(방, 'name-queue-지문.json'), 이름이력: path.join(로컬, 'synk', 'sns-comment-auto', 'name-import-seen.json'),
    },
    읽기: 옵션.읽기 || null, // 시험: (짐) => 응답
    올리기: 옵션.올리기 || 바로올리기,
    // 주입한 알림이 없으면 무음 경보 판정(대기패치처리.무음경보판정)을 지나야만 보낸다 — 시험 자리 · 격리 액션 state에서 운영 봇으로 새지 않게(t2-r2 GA12)
    알림: 옵션.알림 || ((글) => 텔레그램(글, { env: 옵션.env || process.env, 상태파일: 옵션.액션상태파일, fetchImpl: 옵션.fetchImpl, 대상: 옵션.대상 })),
    판단합치기: 옵션.판단합치기 || ((방, 판단) => require('../크레딧작업/자기개선동기.js').판단쓰기(방, 판단)),
    이름합치기: 옵션.이름합치기 || 기본이름합치기,
    노드: 옵션.노드 || null,
    실행: 옵션.실행 || spawnSync,
    [기본실행표시]: !옵션.실행,
    패치검사: 옵션.패치검사 || null,
    사본치우기: 옵션.사본치우기 || null, // 시험: 임시 작업본 치우기를 바꿔 끼운다(실패해도 ref가 지워지는지)
    직전: 옵션.직전 || null, // 시험: 디자인 파일을 바꾸기 바로 전에 부른다
  };
}

async function 원격(c, 짐) {
  if (c.읽기) return c.읽기(짐);
  const n = c.노드 || await 노드모듈();
  if (!c.주소) {
    try { c.주소 = await n.currentAddress(); } catch (e) { throw new 받기오류(String(e?.message || 'ADDRESS').split(/\s/)[0], true); }
  }
  // 관리(sudo) 열쇠는 쓰지 않는다. exports/를 읽기만 하는 사용자로 붙는다(GC2).
  for (const f of [n.PULL_KEY, n.KNOWN]) need(fs.existsSync(f), 'SSH_FILE_MISSING', true);
  // 명령은 주지 않는다. 서버가 이 열쇠에 묶어 둔 강제 명령이 JSON 요청을 읽는다.
  const ssh인자목록 = n.pullSshArgs(c.주소);
  const 입력 = 원격요청(짐);
  const 최대버퍼 = Math.ceil(기본.상한바이트 * 1.4) + 8 * 1024 * 1024;
  let p = null;
  // 시험에서 옵션.실행·옵션.읽기를 주입하지 않은 기본 실제 SSH 경로에서만 Go 정적 바이너리를 우선 사용하고, 미설치·오류 시 기존 spawnSync로 안전 폴백한다.
  if (원격고속엔진 && c[기본실행표시] && c.실행 === spawnSync) {
    const r = 원격고속엔진.pullRpc({
      sshBin: 'ssh', sshArgs: ssh인자목록, input: 입력, timeoutMs: 기본.시한ms,
      maxStdoutBytes: 최대버퍼, maxStderrBytes: 1024 * 1024,
      keyFile: n.PULL_KEY, knownHostsFile: n.KNOWN,
    });
    if (r) {
      if (r.errorCode === 'SSH_FILE_MISSING') throw new 받기오류('SSH_FILE_MISSING', true);
      if (r.errorCode === 'SSH_ARGS_INVALID' || r.errorCode === 'SSH_START_FAILED' || r.errorCode === 'SSH_TIMEOUT' || r.errorCode === 'OUTPUT_LIMIT') {
        throw new 받기오류('SSH_START_FAILED', true);
      }
      p = { error: null, status: r.exitCode, stdout: r.stdout, stderr: r.stderr };
    }
  }
  if (!p) {
    p = c.실행('ssh', ssh인자목록, { input: 입력, encoding: 'utf8', timeout: 기본.시한ms, windowsHide: true, maxBuffer: 최대버퍼 });
  }
  need(!p.error, 'SSH_START_FAILED', true);
  need(p.status === 0, p.status === 255 ? 'SSH_FAILED' : 'REMOTE_EXIT', true);
  let v;
  try { v = JSON.parse(p.stdout); } catch { throw new 받기오류('REMOTE_OUTPUT_INVALID', true); }
  need(v && typeof v === 'object' && v.error === undefined, /^[A-Z][A-Z0-9_]{1,60}$/.test(String(v?.error)) ? v.error : 'REMOTE_FAILED');
  return v;
}

// ---------- 쓰기 ----------

function 원자쓰기(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.받기-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try { fs.writeFileSync(tmp, buf, { flag: 'wx' }); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}

/**
 * 디자인 파일 바꾸기: 임시 파일을 다 쓴 뒤 바꾸기 직전에 로컬을 다시 본다 → 바꿨나(GC7).
 * 그새 PC 수집기가 내용을 바꿨거나 서버본보다 새로워졌으면 덮지 않는다.
 */
function 새것만쓰기(file, buf, 본것, 때, 직전) {
  const tmp = path.join(path.dirname(file), `.받기-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, buf, { flag: 'wx' });
    if (직전) 직전(file);
    const 지금 = 있으면(file);
    if (!지금 || !지금.equals(본것) || (mtime(file) ?? Infinity) >= 때) return false;
    fs.renameSync(tmp, file);
    return true;
  } finally { fs.rmSync(tmp, { force: true }); }
}

/**
 * 보존 쓰기: 그 자리에 파일이 없을 때만 둔다 → 두었나. 다 쓴 임시 파일을 linkSync로 걸므로 계획과 저장 사이에 PC가 만든 파일을
 * 덮지 않는다(EEXIST면 기존 것을 둔다). 하드 링크를 못 거는 파일 시스템이면 O_EXCL(wx)로 만든다.
 */
function 보존쓰기(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.받기-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, buf, { flag: 'wx' });
    try { fs.linkSync(tmp, file); return true; } catch (e) {
      if (e.code === 'EEXIST') return false;
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EMLINK', 'EACCES'].includes(e.code)) throw e;
    }
    try { fs.writeFileSync(file, buf, { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
  } finally { fs.rmSync(tmp, { force: true }); }
}

const 있으면 = (f) => { try { return fs.readFileSync(f); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; } };

// 첫 수신으로 대상이 생기기 전에도 파일 링크와 상위 폴더의 끊긴 정션까지 푼다.
function 실제자문경로(file, depth = 0) {
  try { return fs.realpathSync(file); }
  catch (e) {
    const parent = path.dirname(file);
    if (e.code !== 'ENOENT' || parent === file) throw e;
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) {
      need(depth < 16, 'ELOOP');
      return 실제자문경로(path.resolve(parent, fs.readlinkSync(file)), depth + 1);
    }
    if (st) throw e;
    return path.join(실제자문경로(parent, depth), path.basename(file));
  }
}

function 자문자리검사(rel, 자리, c) {
  const 비교경로 = [
    require('../lib/메일고유진단.js').통계경로(undefined, c.env),
    require('../lib/댓글고유진단.js').통계경로(undefined, c.env),
    메일자문칸.test(rel) ? c.자리.fluency자문 : c.자리.메일자문,
  ].filter(Boolean).map(file => path.resolve(file));
  const dest = path.resolve(자리);
  const key = file => process.platform === 'win32' ? file.toLowerCase() : file;
  const conflict = 'ADVISORY_PATH_CONFLICT';
  need(!비교경로.some(file => key(file) === key(dest)), conflict);
  const real = key(실제자문경로(dest));
  const stat = file => fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  const a = stat(dest);
  for (const file of 비교경로) {
    need(real !== key(실제자문경로(file)), conflict);
    const b = a && stat(file);
    if (b) need(a.dev !== b.dev || a.ino !== b.ino, conflict);
  }
}

function 기존자문시각(buf) {
  try {
    const at = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, ''))?.updatedAt;
    return typeof at === 'string' ? Date.parse(at) : NaN;
  } catch { return NaN; }
}

/**
 * A4 · GA10: 판정 칸(autonomy/ · frontier/) 수신 자리를 쓰기 직전에 본다. 대상 파일과 수신 폴더, 그 위 모든 조상(루트까지)을 lstat으로 걸어
 * 심볼릭 링크 · 정션이거나(폴더 자리가) 폴더가 아니면 SYMLINK_REJECTED로 거부한다. 수신 폴더가 없으면 링크 검사 뒤에 만들고 말단까지 다시 본다.
 */
function 링크없는받기자리(폴더, 파일, 만들기 = true) {
  const 거부 = (d) => Object.assign(new Error(`심볼릭 링크를 따라가지 않는다: ${path.basename(d)}`), { code: 'SYMLINK_REJECTED' });
  const 조상보기 = () => {
    for (let d = path.resolve(폴더); ; d = path.dirname(d)) {
      let st = null;
      try { st = fs.lstatSync(d); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (st && (st.isSymbolicLink() || !st.isDirectory())) throw 거부(d);
      if (path.dirname(d) === d) return;
    }
  };
  if (path.dirname(path.resolve(파일)) !== path.resolve(폴더)) throw 거부(파일);
  조상보기();
  if (만들기) fs.mkdirSync(폴더, { recursive: true });
  조상보기();
  let st = null;
  try { st = fs.lstatSync(파일); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (st && (st.isSymbolicLink() || !st.isFile())) throw 거부(파일);
}
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return null; } };
const JSON글 = (v) => Buffer.from(JSON.stringify(v, null, 1) + '\n');
const JSON파일 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/** 이미 처리한 패치인가(올림 · 막힘 · 검토 대기 · 거절해 보관함). */
const 처리됨 = (c, id) => fs.existsSync(path.join(c.자리.적용, `${id}.json`)) || fs.existsSync(path.join(c.자리.충돌, id, 'manifest.json')) || fs.existsSync(path.join(c.자리.대기, id, 'manifest.json'))
  || fs.existsSync(path.join(c.자리.거절, id, 'manifest.json'));

/** 서버 rel → PC 자리(패치 · 판단 합치기는 null). */
function PC자리(rel, c) {
  let m;
  if ((m = 디자인칸.exec(rel))) return m[3] ? path.join(c.자리.디자인, m[1], 'shots', m[3]) : path.join(c.자리.디자인, m[1], m[2]);
  if ((m = 메일칸.exec(rel))) return path.join(c.자리.메일, m[1]);
  if ((m = RSI칸.exec(rel)) && m[1] !== 'workspace-decisions.json') return path.join(c.자리.RSI, 'snapshots', m[1]);
  if ((m = QA칸.exec(rel))) return path.join(c.자리.QA, m[1]);
  if ((m = 자율칸.exec(rel))) return path.join(c.자리.자율, m[1]);
  if ((m = 신기술칸.exec(rel))) return path.join(c.자리.신기술, m[1]);
  if (메일자문칸.test(rel)) return c.자리.메일자문;
  if (텔레메트리자문칸.test(rel)) return c.자리.fluency자문;
  return null;
}

/** 받을 순서(패치 → 메일 → 건강 → 야간 QA → 자율 두뇌 → 신기술 레이더 → 이름 후보 → 디자인, 새 날짜부터)와 상한. 패치 두 파일은 함께만 고른다. */
function 받을목록(entries, c, { 파일상한 = 기본.파일상한, 예산 = 기본.상한바이트, 파일수상한 = 기본.파일수상한 } = {}) {
  const 순위 = (r) => ['patches/', 'mail-sweep/', 'rsi/', 'qa/', 'autonomy/', 'frontier/', 'telemetry/', 'name-queue/', 'design/'].findIndex((x) => r.startsWith(x));
  const list = entries.filter((e) => e && 받을칸인가(e.rel) && Number.isSafeInteger(e.size) && e.size >= 0)
    .sort((a, b) => 순위(a.rel) - 순위(b.rel) || (a.rel.startsWith('patches/') ? (a.rel < b.rel ? -1 : 1) : (a.rel < b.rel ? 1 : -1)));
  const 짝수 = new Map();
  for (const e of list) { const m = 패치칸.exec(e.rel); if (m) 짝수.set(m[1], (짝수.get(m[1]) || 0) + 1); }
  const 받을 = [], 누락 = [];
  let 이미 = 0, 쓴 = 0;
  const 뺀짝 = new Set();
  for (const e of list) {
    const m = 패치칸.exec(e.rel);
    if (m && 처리됨(c, m[1])) { 이미 += 1; continue; }
    if (m && 짝수.get(m[1]) !== 2) continue; // 아직 다 내보내지 않은 패치
    if (m && 뺀짝.has(m[1])) continue;
    const 자리 = m ? null : PC자리(e.rel, c);
    if (자리) {
      let st = null;
      try {
        if (메일자문칸.test(e.rel) || 텔레메트리자문칸.test(e.rel)) {
          링크없는받기자리(path.dirname(자리), 자리, false);
          자문자리검사(e.rel, 자리, c);
        }
        st = fs.statSync(자리);
      } catch { /* 링크 등은 자료하나에서 거부한다. */ }
      if (st && (RSI칸.test(e.rel) || (st.size === e.size && st.mtimeMs >= (Number(e.mtime) || 0)))) { 이미 += 1; continue; }
    }
    const 큼 = e.size > 파일상한 ? 'TOO_LARGE' : 쓴 + e.size > 예산 ? 'BUDGET' : 받을.length >= 파일수상한 ? 'COUNT' : null;
    if (큼) {
      누락.push(`${e.rel}(${큼})`);
      if (m) { 뺀짝.add(m[1]); for (let i = 받을.length - 1; i >= 0; i -= 1) if (패치칸.exec(받을[i].rel)?.[1] === m[1]) { 쓴 -= 받을[i].size; 받을.splice(i, 1); } }
      continue;
    }
    쓴 += e.size;
    받을.push(e);
  }
  return { 받을, 이미, 누락 };
}

// ---------- 패치 ----------

// 훅과 외부 프로그램을 끄고 줄끝을 바꾸지 않는다. 패치 내용이 실행될 길을 남기지 않는다.
function git(dir, args, { input, timeout = 300000, 실행파일 = 'git' } = {}) {
  const r = spawnSync(실행파일, ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', '-c', 'core.symlinks=false', '-C', dir, ...args],
    { input, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  return { code: r.status ?? 1, out: r.stdout || '', err: r.stderr || String(r.error?.message || '') };
}

// Windows의 cmd/git.exe만 시간 초과로 끝나고 checkout 자식이 계속 쓰던 현상 방지.
// 이 임시 사본의 로컬 명령만 같은 설치본으로 직접 실행한다. fetch와 부분 복제는 SSH용 실행 환경을 유지한다.
function 이름사본Git(작업본) {
  if (process.platform !== 'win32' || process.env.GIT_EXEC_PATH) return git;
  try {
    const 실행파일 = require('../git-storage-check.cjs').gitExecutable(process.env, false, 작업본);
    if (실행파일 === 'git') return git;
    const 로컬 = (dir, args, opts) => git(dir, args, { ...opts, 실행파일 });
    const 부분 = 로컬(작업본, ['config', '--get-regexp', '^(extensions\\.partialclone|remote\\..*\\.(promisor|partialclonefilter))$']);
    if (부분.code === 1 && !부분.err && !부분.out) return 로컬;
  } catch { /* 도구가 없는 사본은 기존 방식 */ }
  return git;
}

/** 올리기: 임시 작업본에 있는 origin/master의 바로올리기를 부른다(패치는 글 파일만 바꾸므로 이 코드는 master 그대로다). */
const 바로올리기한도ms = 95 * 60000; // PC 시험 자리 대기 60분 + 이 PC 실행 30분 + 동기화 여유 5분
const 바로올리기인자 = (사본, 파일들, 메시지) => [path.join(사본, 'tools', '바로올리기.js'), ...파일들, '-m', 메시지, '--실행'];
function 바로올리기(사본, 파일들, 메시지) {
  const r = spawnSync(process.execPath, 바로올리기인자(사본, 파일들, 메시지), { cwd: 사본, encoding: 'utf8', timeout: 바로올리기한도ms, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  return { ok: r.status === 0, error: r.status === 0 ? null : `${r.error?.code ? `${r.error.code} ` : ''}${String(r.stderr || r.stdout || '').trim().slice(-600)}`.trim() };
}

/**
 * 무음 경보 한 통(t2-r2 GA12 · bus GB1). 대기패치처리.cjs와 같은 판정 · 같은 경보 함수를 쓴다:
 *   시험 자리(NODE_TEST_CONTEXT)는 늘 막고, 액션 state가 격리(운영 기본과 다른 SYNK_TELEGRAM_ACTIONS_STATE · 상태파일)됐거나 격리 규칙을 어기면
 *   운영 봇과 다른 시험 봇 토큰이 있을 때만 별도 프로세스로 보낸다. 주입한 fetchImpl이 있으면 그 fetch로만(이 프로세스 안에서) 보낸다 — 운영 봇으로 나가지 않는다.
 */
function 텔레그램(글, { env = process.env, 상태파일, fetchImpl, 대상 } = {}) {
  if (typeof fetchImpl === 'function') {
    let 판;
    try { 판 = require('../lib/텔레그램액션.js').격리판정({ env, 상태파일 }); } catch { return { ok: false, skipped: true, 까닭: '격리 판정 실패' }; }
    if (!판?.ok) return { ok: false, skipped: true, 까닭: 판?.error || '격리 규칙 위반' };
    const tg = require('../lib/텔레그램보내기.js');
    return tg.보내기(대상 || tg.기본대상, 글, { silent: true, fetchImpl, env }).then((r) => ({ ok: Boolean(r?.ok) }), () => ({ ok: false }));
  }
  // 판정 · 발송 환경(판정.env — 격리면 SYNK_TELEGRAM_ISOLATED=1 + 시험 전용 봇 토큰)은 대기패치처리.cjs의 공용 경보 함수 하나로 탄다(bus GB1)
  return require('./대기패치처리.cjs').무음텔레그램(글, env, { 상태파일 });
}

// 글 시험이 읽는 파일은 다 있어야 하므로 큰 그림 폴더만 뺀다(바로올리기 「가볍게」와 같은 폴더).
// 손글씨이름 후보 장부(몽골 · 5개국 — 12-09)는 희소 체크아웃에서 빠지지 않게 끝에 다시 넣는다(뒤 무늬가 앞 제외를 이긴다).
const 이름자료무늬 = [...['png', 'jpg', 'webp', 'wav', 'mp3', 'mp4'].map((e) => `!/docs/마케팅/**/*.${e}`),
  '/docs/마케팅/기획장부/손글씨이름_후보.json', '/docs/마케팅/기획장부/손글씨이름_후보_*.json'];
const 사본무늬 = ['/*', '!/docs/캐릭터/', '!/docs/홍보물/', '!/docs/라디오/', ...이름자료무늬];
// 손글씨이름수집.js의 제작된이름들에서 읽는 두 종류의 편과 장부를 먼저 꺼낸다.
// 이미 반영됐거나 거절된 요청은 여기서 끝난다. 실제로 올릴 때는 같은 사본을 원래 범위까지 펼친다.
const 이름대조무늬 = [
  ...['', '/docs', '/docs/마케팅', '/docs/마케팅/기획장부'].flatMap((p) => [p + '/.gitattributes', p + '/.gitignore']),
  '/docs/마케팅/LAB_몽골이름*/', '/docs/마케팅/LAB_손글씨이름*/', ...이름자료무늬,
];

// 다시 해도 같은 까닭으로 막히는 실패. 그 밖(네트워크 · 시한 · 앞선 push · 잠금)은 다음 회차에 다시 한다(CC2).
const 잠깐실패 = /ETIMEDOUT|ECONN|ENOTFOUND|timed? ?out|시간 ?(?:을|만)? ?넘|non-fast-forward|fetch first|Could not resolve|unable to access|잠금|\.lock|진행 중/i;
const 늘실패 = /시험[^\n]{0,20}(?:실패|깨)|✗|비밀값|개인정보|공개 ?검사|미공개|금지|짝 파일|커밋[^\n]{0,20}(?:실패|거절)|hook declined|protected branch|계획 표/i;
const 재시도상한 = 3;

/** 올리기가 실패했을 때 다시 할지 정한다. 횟수는 문서패치가 센다. */
function 올리기실패(error) {
  const 글 = String(error || '').slice(0, 300);
  return 늘실패.test(글) && !잠깐실패.test(글) ? { 결과: '막힘', 까닭: `PUSH_FAILED ${글}` } : { 결과: '미룸', 까닭: 'PUSH_RETRY', 글 };
}

/** 문서 패치 하나. 어떤 까닭으로든 연속 세 번 미뤄지면 막힘으로 바꿔 따로 두고 알리게 한다(CE1 · GE12). */
function 문서패치(c, m, buf, 파일들) {
  let r;
  // 디스크가 가득 찬 것처럼 예외로 끝난 것도 미룸으로 센다.
  try { r = 문서패치적용(c, m, buf, 파일들); } catch (e) { r = { 결과: '미룸', 까닭: `APPLY_ERROR ${e?.code || 'UNKNOWN'}` }; }
  const 표 = path.join(c.자리.재시도, `${m.patchId}.json`);
  if (r.결과 !== '미룸') { fs.rmSync(표, { force: true }); return r; }
  const 횟수 = (Number(JSON파일(표)?.횟수) || 0) + 1;
  const 글 = r.글 ? ` ${r.글}` : '';
  if (횟수 >= 재시도상한) { fs.rmSync(표, { force: true }); return { 결과: '막힘', 까닭: `${r.까닭 === 'PUSH_RETRY' ? 'PUSH_FAILED' : r.까닭}${글} (연속 ${횟수}번)` }; }
  원자쓰기(표, JSON글({ 횟수, 까닭: `${r.까닭}${글}`, at: new Date().toISOString() }));
  return { 결과: '미룸', 까닭: `${r.까닭} ${횟수}/${재시도상한}${글}` };
}

/** auto-doc 패치를 깨끗한 임시 작업본에 적용하고 올린다 → { 결과: '올림' | '이미' | '미룸' | '막힘', 까닭 }. */
function 문서패치적용(c, m, buf, 파일들) {
  // 공용 FETCH_HEAD는 옆 세션의 fetch가 바꿀 수 있다. 이 패치만의 ref로 받고 끝나면 지운다(GC6).
  const ref = `refs/synk-auto-pull/${m.patchId}`;
  const ref지우기 = () => git(c.작업본, ['update-ref', '-d', ref]);
  const f = git(c.작업본, ['fetch', '-q', '--no-write-fetch-head', 'origin', `+refs/heads/master:${ref}`], { timeout: 180000 });
  if (f.code !== 0) { ref지우기(); return { 결과: '미룸', 까닭: 'FETCH_FAILED' }; }
  const 머리 = git(c.작업본, ['rev-parse', '--verify', '-q', ref]).out.trim();
  if (!/^[0-9a-f]{40}$/.test(머리)) { ref지우기(); return { 결과: '미룸', 까닭: 'FETCH_REF' }; }
  const 사본 = path.join(c.자리.사본, m.patchId);
  if (fs.existsSync(사본)) 안전사본치우기(c, 사본); // 앞 회차가 중간에 끊긴 사본
  fs.mkdirSync(c.자리.사본, { recursive: true });
  try {
    if (git(c.작업본, ['worktree', 'add', '-q', '--no-checkout', '--detach', 사본, 머리]).code !== 0) return { 결과: '미룸', 까닭: 'WORKTREE_FAILED' };
    if (git(사본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 사본무늬.join('\n') + '\n' }).code !== 0) return { 결과: '미룸', 까닭: 'SPARSE_FAILED' };
    if (git(사본, ['checkout', '-q', '-f', '--detach', 머리], { timeout: 900000 }).code !== 0) return { 결과: '미룸', 까닭: 'CHECKOUT_FAILED' };
    const 점검 = git(사본, ['apply', '--check', '--whitespace=nowarn', '-'], { input: buf });
    if (점검.code !== 0) {
      if (git(사본, ['apply', '--check', '-R', '--whitespace=nowarn', '-'], { input: buf }).code === 0) return { 결과: '이미', 까닭: null };
      return { 결과: '막힘', 까닭: `APPLY_CONFLICT ${점검.err.trim().split('\n')[0].slice(0, 200)}` };
    }
    if (git(사본, ['apply', '--whitespace=nowarn', '-'], { input: buf }).code !== 0) return { 결과: '막힘', 까닭: 'APPLY_FAILED' };
    // 적용한 뒤 실제로 바뀐 파일이 검사한 목록과 한 글자도 다르지 않은지 본다.
    const 바뀐 = git(사본, ['status', '--porcelain=v1', '-z', '-uall', '--no-renames']).out.split('\0').filter(Boolean).map((x) => x.slice(3)).sort();
    if (JSON.stringify(바뀐) !== JSON.stringify([...파일들].sort())) return { 결과: '막힘', 까닭: 'APPLIED_FILES_MISMATCH' };
    for (const p of 파일들) { const st = fs.lstatSync(path.join(사본, ...p.split('/'))); if (!st.isFile() || st.isSymbolicLink()) return { 결과: '막힘', 까닭: 'APPLIED_NOT_FILE' }; }
    const u = c.올리기(사본, 파일들, m.commitMessage);
    if (!u.ok) return 올리기실패(u.error);
    return { 결과: '올림', 까닭: null };
  } finally { 안전사본치우기(c, 사본); ref지우기(); }
}

// ---------- 임시 작업본 치우기(12-13 C: 공간) ----------

// 숨김실행 한도(110분)보다 10분 길게 잡는다. 받기 잠금 안에서 이보다 오래된 사본은 끊긴 앞 회차의 것이다.
const 옛사본나이ms = 120 * 60000;
const 사본이름꼴 = new RegExp(`^(?:name-queue-(\\d{13})-[0-9a-f]{8}|${ID})$`);

/**
 * 임시 작업본 하나를 치운다(던질 수 있다). 사본 안의 심링크 · 정션을 먼저 끊어 링크 너머 원본을 따라가 지우지 않는다.
 *   git worktree remove가 안 되면 폴더를 지운 뒤 같은 경로로 remove를 한 번 더 불러 등록만 거둔다.
 *   공용 저장소 전체를 거는 prune은 부르지 않는다(잠시 끊긴 드라이브 사본의 등록까지 지울 수 있다. 예약사본.js와 같은 규칙).
 */
function 사본치우기(c, 사본) {
  let st = null;
  try { st = fs.lstatSync(사본); } catch { /* 없음 */ }
  const 폴더 = Boolean(st && st.isDirectory() && !st.isSymbolicLink());
  if (폴더) require('./대기패치처리.cjs').링크끊기(사본);
  if (git(c.작업본, ['worktree', 'remove', '--force', 사본]).code === 0) return;
  if (폴더) fs.rmSync(사본, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  git(c.작업본, ['worktree', 'remove', '--force', 사본]); // 폴더가 없어진 등록을 거둔다. 등록이 없으면 그냥 실패한다
}

/**
 * 던지지 않는 치우기 → 폴더가 없어졌으면 true. Windows에서 백신 · 색인기가 파일을 쥐어 지우지 못해도(EBUSY · EPERM)
 *   뒤의 ref 지우기와 이미 끝난 결과를 막지 않는다. 남은 사본은 다음 회차 시작 때 옛사본치우기가 다시 치운다.
 */
function 안전사본치우기(c, 사본) {
  try { (c.사본치우기 || 사본치우기)(c, 사본); } catch (e) {
    try { process.stderr.write(`경고: 임시 작업본을 치우지 못했다(${String(e?.code || 'CLEANUP_FAILED').slice(0, 40)}) — ${path.basename(사본)}, 다음 회차 시작 때 다시 치운다\n`); } catch { /* 무시 */ }
  }
  return !fs.existsSync(사본);
}

/**
 * 사본 방에서 작업본까지(사본 · .tmp/자동화서버 · .tmp) 있는 자리마다 링크가 아닌 진짜 폴더인가 → 막힌 까닭이나 null.
 * 없는 자리는 건너뛰고 위를 본다 — 위가 끊긴 정션이면 아래는 모두 「없음」으로 나오지만 그 정션 자체는 lstat에 링크로 잡힌다.
 * 링크면 너머(끊겼으면 잠시 사라진 너머)에 짝 사본이 있을 수 있어 사본도 참조도 치우지 않는다(12-13 GPT GA4 · r2 GA3 · r3 GA1).
 */
function 사본방막힘(c) {
  const 끝 = path.resolve(c.작업본);
  for (let d = path.resolve(c.자리.사본); ; d = path.dirname(d)) {
    let st = null;
    try { st = fs.lstatSync(d); } catch (e) { if (e?.code !== 'ENOENT') return `${path.basename(d)}을 재지 못함(${String(e?.code || 'LSTAT_FAILED').slice(0, 40)})`; }
    if (st && (st.isSymbolicLink() || !st.isDirectory())) return '사본 방이나 그 위가 링크(정션)거나 폴더가 아니다';
    if (d === 끝 || path.dirname(d) === d) return null;
  }
}

/**
 * 회차 시작 때(받기 잠금을 쥔 뒤) 끊긴 앞 회차가 남긴 임시 작업본과 짝 잃은 refs/synk-auto-pull/ 참조를 걷는다 → { 사본, ref, 실패, 보류 }.
 *   이 도구가 짓는 이름(name-queue-<ms>-<8hex> · 패치 ID)이고 120분 이상 지난 진짜 폴더만 고른다. 링크와 파일은 건드리지 않고 사본 폴더가 없으면 만들지 않는다.
 *   사본 방이나 그 위가 링크(끊긴 정션 포함)거나 사본 방을 못 읽었으면 사본이 남았는지 모르니 사본도 참조도 손대지 않고
 *   보류에 까닭을 적는다(12-13 GPT GA4 · r2 GA3 · GA4 · r3 GA1).
 *   참조는 같은 이름의 사본이 아직 남아 있으면 두고, 이름 속 시각(name-queue)이나 느슨한 ref 파일 시각(패치)이 120분 이상 지난 것만 지운다.
 *   사본 방을 못 읽었거나 시각을 못 잰 참조(묶인 ref 등)는 두는 쪽이다. 던지지 않는다.
 */
function 옛사본치우기(c, 지금 = Date.now()) {
  const r = { 사본: [], ref: [], 실패: [], 보류: null };
  const 남은 = new Set();
  const 막힘 = 사본방막힘(c);
  if (막힘) { r.보류 = 막힘; return r; }
  let 항목 = [];
  try { 항목 = fs.readdirSync(c.자리.사본, { withFileTypes: true }); } catch (e) {
    if (e?.code !== 'ENOENT') { r.보류 = `사본 방을 읽지 못함(${String(e?.code || 'READ_FAILED').slice(0, 40)})`; return r; }
  }
  for (const e of 항목) {
    const m = 사본이름꼴.exec(e.name);
    if (!m) continue;
    const p = path.join(c.자리.사본, e.name);
    남은.add(e.name);
    let st; try { st = fs.lstatSync(p); } catch { continue; }
    if (st.isSymbolicLink() || !st.isDirectory()) continue;
    const 때 = Math.max(st.mtimeMs || 0, st.birthtimeMs || 0, m[1] ? Number(m[1]) : 0);
    if (지금 - 때 < 옛사본나이ms) continue;
    if (안전사본치우기(c, p)) { 남은.delete(e.name); r.사본.push(e.name); } else r.실패.push(e.name);
  }
  const 목록 = git(c.작업본, ['for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/']);
  if (목록.code !== 0) return r;
  let 공용git;
  for (const ref of 목록.out.split('\n').map((s) => s.trim()).filter(Boolean)) {
    const 꼬리 = ref.slice('refs/synk-auto-pull/'.length);
    const m = 사본이름꼴.exec(꼬리);
    if (!m || 남은.has(꼬리)) continue;
    let 때 = m[1] ? Number(m[1]) : null;
    if (때 === null && 공용git === undefined) {
      const 공용 = git(c.작업본, ['rev-parse', '--git-common-dir']).out.trim();
      공용git = 공용 ? path.resolve(c.작업본, 공용) : null;
    }
    if (때 === null && 공용git) { try { 때 = fs.statSync(path.join(공용git, 'refs', 'synk-auto-pull', 꼬리)).mtimeMs; } catch { /* 묶인 ref — 시각을 모르니 둔다 */ } }
    if (때 === null || 지금 - 때 < 옛사본나이ms) continue;
    if (git(c.작업본, ['update-ref', '-d', ref]).code === 0) r.ref.push(꼬리); else r.실패.push(ref);
  }
  return r;
}

function 패치두기(방, id, manifestBuf, buf, 더할 = {}) {
  원자쓰기(path.join(방, id, 'patch.diff'), buf);
  for (const [n, v] of Object.entries(더할)) 원자쓰기(path.join(방, id, n), JSON글(v));
  원자쓰기(path.join(방, id, 'manifest.json'), manifestBuf); // 마지막에 둔다. 이 파일이 있으면 처리한 것이다.
}

// 텔레그램에 싣는 정형 코드(GC5 · CC3). 까닭.json의 code(정형 코드 칸)를 먼저 쓰고, code가 없는 옛 기록만 까닭 문구에서 알려진 코드를 꺼낸다 —
// 자유 문구 앞머리가 대문자 낱말(비밀값 · 토큰 조각)이어도 알려진 코드가 아니면 싣지 않는다
const 코드꼴 = /^[A-Z][A-Z0-9_]{1,40}$/;
const 알려진코드 = new Set([
  // lib/패치.mjs 패치검사
  'BASE_SHA', 'BINARY', 'COMMIT_MESSAGE', 'DELETION', 'DIFF_HEADER', 'DIFF_HUNK', 'DIFF_SHAPE', 'DUPLICATE_FILE', 'EMPTY_FILE', 'EMPTY_PATCH', 'FILES', 'FILES_MISMATCH',
  'FILE_MODE', 'GIT_FAILED', 'GIT_STATUS', 'MODE_MISMATCH', 'NEW_FILES_ONLY', 'NOT_FILE', 'NOT_UTF8', 'PATCH_ID', 'PATH_DENIED', 'PATH_ESCAPE', 'PATH_NOT_ALLOWED', 'PATH_SHAPE',
  'SCHEMA', 'SECRET', 'SHA_MISMATCH', 'SYMLINK', 'TARGET_KEY', 'TOO_LARGE', 'UNKNOWN_JOB', 'NO_CHANGES', 'UNKNOWN_MODE',
  // 받기 문서패치 · 대기패치처리
  'PUSH_FAILED', 'PUSH_RETRY', 'APPLY_CONFLICT', 'APPLY_FAILED', 'APPLY_ERROR', 'APPLIED_FILES_MISMATCH', 'APPLIED_NOT_FILE', 'APPLY_OFFSET_SHIFTED', 'FETCH_FAILED', 'FETCH_REF',
  'WORKTREE_FAILED', 'SPARSE_FAILED', 'CHECKOUT_FAILED', 'GATE_SELF_MODIFICATION', 'NO_EFFECTIVE_CHANGE', 'TEST_FAILED', 'TREE_MISMATCH', 'COMMIT_MISMATCH', 'COMMIT_FAILED',
  'DUPLICATE_TRAILER', 'NEEDS_RECONCILIATION', 'TEST_INCOMPLETE_AT_PUSH', 'GIT_CONFIG_TAMPERED', 'REMOTE_MOVED', 'TRAILER_ID', 'FINGERPRINT_MISMATCH', 'BLOCKED',
]);
/** 까닭.json → 텔레그램에 실을 정형 코드 */
function 막힘코드(원) {
  const code = String(원?.code ?? '').trim();
  if (코드꼴.test(code)) return code;
  const 까닭 = String(원?.까닭 ?? '').trim();
  const m = /^(?:검사에서 막힘:\s*)?([A-Z][A-Z0-9_]{1,40})(?=[\s:(]|$)/.exec(까닭);
  if (m && 알려진코드.has(m[1])) return m[1];
  return 까닭 ? '검사에서 막힘' : '까닭 모름';
}

/** 막힌 패치마다 텔레그램을 한 번만 보낸다. 못 보냈으면 다음 회차가 다시 보낸다. 까닭은 정형 코드만 싣는다(도구 출력 원문은 보내지 않는다, t2-r2 GA11 · GC5) */
async function 막힘알리기(c) {
  let ids = [];
  try { ids = fs.readdirSync(c.자리.충돌); } catch { return 0; }
  let n = 0;
  for (const id of ids.filter((x) => new RegExp(`^${ID}$`).test(x))) {
    const 표 = path.join(c.자리.충돌, id, '알림.json');
    if (fs.existsSync(표) || !fs.existsSync(path.join(c.자리.충돌, id, 'manifest.json'))) continue;
    const 원 = JSON파일(path.join(c.자리.충돌, id, '까닭.json'));
    const 코드 = 막힘코드(원);
    let r = null;
    try { r = await c.알림(`[자동화 서버] 서버가 만든 변경을 올리지 못해 따로 두었어요.\n${id}\n까닭: ${코드}\n보기: node tools/자동화서버/받기.cjs --패치보기 ${id}`); } catch { r = null; }
    if (r?.ok) { 원자쓰기(표, JSON글({ at: new Date().toISOString() })); n += 1; }
  }
  return n;
}

async function 패치하나(c, id, manifestBuf, buf, 요약) {
  const { 패치검사 } = c.패치검사 ? c : await 패치모듈();
  let m = null;
  try { m = JSON.parse(manifestBuf.toString('utf8')); } catch { /* 아래 */ }
  let 검 = 패치검사(m, buf);
  if (검.ok && m.patchId !== id) 검 = { ok: false, code: 'PATCH_ID', error: 'PATCH_ID: 폴더 이름과 다르다' };
  if (c.미리보기) { 요약.패치.push({ id, 할일: !검.ok ? `막음(${검.code})` : 검.mode === 'auto-doc' ? '올림' : 검.mode === 'staged-review' ? '검토 대기' : '막음(UNKNOWN_MODE)' }); return; }
  if (!검.ok) {
    패치두기(c.자리.충돌, id, manifestBuf, buf, { '까닭.json': { 까닭: `검사에서 막힘: ${검.error}`, ...(코드꼴.test(String(검.code)) ? { code: 검.code } : {}) } });
    요약.패치.push({ id, 할일: `막음(${검.code})` });
    return;
  }
  if (검.mode === 'staged-review') {
    패치두기(c.자리.대기, id, manifestBuf, buf);
    요약.패치.push({ id, 할일: '검토 대기' });
    return;
  }
  // 자동으로 올리는 것은 auto-doc뿐이다. 모르는 값은 올리지 않고 따로 둔다(CC4).
  if (검.mode !== 'auto-doc') {
    패치두기(c.자리.충돌, id, manifestBuf, buf, { '까닭.json': { 까닭: `검사에서 막힘: UNKNOWN_MODE ${String(검.mode)}`, code: 'UNKNOWN_MODE' } });
    요약.패치.push({ id, 할일: '막음(UNKNOWN_MODE)' });
    return;
  }
  const r = 문서패치(c, m, buf, 검.files);
  요약.패치.push({ id, 할일: r.까닭 ? `${r.결과}(${r.까닭})` : r.결과 });
  if (r.결과 === '미룸') { 요약.미룸.push(id); return; }
  if (r.결과 === '막힘') {
    const 앞 = /^([A-Z][A-Z0-9_]{1,40})(?=[\s:(]|$)/.exec(String(r.까닭 || ''))?.[1];
    패치두기(c.자리.충돌, id, manifestBuf, buf, { '까닭.json': { 까닭: r.까닭, ...(앞 && 알려진코드.has(앞) ? { code: 앞 } : {}) } });
    return;
  }
  원자쓰기(path.join(c.자리.적용, `${id}.json`), JSON글({ id, 결과: r.결과, 파일: 검.files, at: new Date().toISOString() }));
}

// ---------- 자료 ----------

const 판단때 = (d) => { for (const k of ['decidedAt', '시각', 'at', 'updatedAt', '판단시각', '날짜']) { const t = Date.parse(d?.[k] ?? ''); if (Number.isFinite(t)) return t; } return null; };
const 판단열쇠 = (d) => { for (const k of ['id', '항목', '대상']) if (typeof d?.[k] === 'string' && d[k]) return d[k]; return null; };

/**
 * 서버 판단과 이 PC의 판단을 항목마다 견줘 합칠 목록을 만든다(순수, GE6).
 * 워크스페이스에서 온 줄만 고른다. 솔리오 줄은 판단쓰기가 잠금 안에서 시각을 견줘 지킨다.
 * PC 줄이 더 새로우면 PC 것을 둔다. PC에만 있는 줄도 두되, 더 새로운 서버 판에서 이미 빠진 옛 줄(웹에서 지운 판단)은 되살리지 않는다.
 */
function 판단고르기(서버판, PC판) {
  const 서버 = 서버판.판단.filter((d) => d && typeof d === 'object');
  const 로컬 = (Array.isArray(PC판?.판단) ? PC판.판단 : []).filter((d) => d && typeof d === 'object' && (!d.출처 || d.출처 === '워크스페이스'));
  const 서버때 = Date.parse(서버판.받은때 ?? ''), PC때 = Date.parse(PC판?.받은때 ?? '');
  const out = [...서버];
  for (const d of 로컬) {
    const k = 판단열쇠(d);
    if (k === null) continue;
    const i = out.findIndex((x) => 판단열쇠(x) === k), t = 판단때(d);
    if (i < 0) { if (!(서버때 >= PC때 && t !== null && t <= 서버때)) out.push(d); } else {
      const s = 판단때(out[i]);
      if (t !== null && (s === null || t > s)) out[i] = d;
    }
  }
  return out;
}

/** PC 수집기와 함께 쓰는 디자인 폴더 잠금 안에서 fn을 돌린다. 1초 안에 못 잡으면 던져 다음 회차로 미룬다(GE7). */
function 디자인잠금에서(c, fn) {
  const file = path.join(c.자리.디자인, '.design.lock');
  let 풀기 = null;
  for (let i = 0; i < 20 && !(풀기 = acquireLock(file)); i += 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  if (!풀기) throw Object.assign(new Error('DESIGN_BUSY'), { code: 'DESIGN_BUSY' });
  try { return fn(); } finally { 풀기(); }
}

/** 이름 후보 병합과 로컬 이력 파일 접근을 잠금 안에서 직렬화한다(동시 받기 경쟁 · lost update 방지). */
function 이름잠금에서(c, fn) {
  const dir = path.dirname(c.자리.이름이력);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, '.name-import.lock');
  let 풀기 = null;
  for (let i = 0; i < 20 && !(풀기 = acquireLock(file)); i += 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  if (!풀기) return { 결과: '미룸', 까닭: 'NAME_LOCK_BUSY' };
  try { return fn(); } finally { 풀기(); }
}

const 이름내보내기스키마 = 'synk-handwriting-export/v1';
const 이름이력스키마 = 'synk-name-import-seen/v1';
const 이름내보내기상한 = 5000; // 내보내기 한 파일의 항목 상한(실행.js 이름내보내기상한과 같다). 로컬 이력 상한(이름이력상한)과는 따로 둔다
const 이름항목해시꼴 = /^[0-9a-f]{16}$/;
const 이름상위허용키 = new Set(['schema', 'updatedAt', 'items']);
const 이름허용키 = new Set(['keyHash', 'date', '이름', '한글', '음절']);
// 언어(12-09) — 항목에 없으면 mn(기존 5키), 있으면 허용 6언어 가운데 하나(6키)
const 이름언어들 = Object.freeze(['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']);
const 이름항목언어 = (x) => (x && x.lang !== undefined ? x.lang : 'mn');
const 이름달력확인 = (s) => {
  if (typeof s !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
};
function 이름내보내기검증(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  for (const k of Object.keys(v)) if (!이름상위허용키.has(k)) return false;
  if (v.schema !== 이름내보내기스키마 || !Array.isArray(v.items) || v.items.length > 이름내보내기상한) return false;
  if (v.updatedAt !== undefined && typeof v.updatedAt !== 'string') return false;
  for (const x of v.items) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
    const keys = Object.keys(x);
    // 허용된 익명 키 5개가 모두 있고 그 외 칸(작성자 · 댓글 원문 등)이 섞이지 않아야 한다(선택 lang 하나만 더 받는다)
    const 언어칸 = Object.prototype.hasOwnProperty.call(x, 'lang');
    if (언어칸 && (typeof x.lang !== 'string' || !이름언어들.includes(x.lang))) return false;
    if (keys.length !== 이름허용키.size + (언어칸 ? 1 : 0)) return false;
    for (const k of keys) if (!이름허용키.has(k) && k !== 'lang') return false;
    if (typeof x.keyHash !== 'string' || !이름항목해시꼴.test(x.keyHash)) return false;
    if (!이름달력확인(x.date)) return false;
    if (typeof x.이름 !== 'string' || !x.이름.trim() || [...x.이름].length > 40) return false;
    if (typeof x.한글 !== 'string' || !x.한글.trim() || [...x.한글].length > 40) return false;
    if (!Array.isArray(x.음절) || x.음절.length < 1 || x.음절.length > 40) return false;
    if (!x.음절.every((s) => typeof s === 'string' && [...s].length === 1)) return false;
    if (x.음절.join('') !== x.한글) return false;
  }
  return true;
}

// GF1: 로컬 캐시 항목은 「<언어>:<keyHash>」(예전 16-hex 평문은 mn으로만 인정)
const 이름이력항목꼴 = new RegExp(`^(?:(?:${이름언어들.map((l) => l.replace(/[-]/g, '\\-')).join('|')}):)?[0-9a-f]{16}$`);
const 이름캐시키 = (lang, keyHash) => `${lang}:${keyHash}`;
/** 로컬 이력 파일 검증 — 없거나 정상 스키마+(언어:)16-hex 배열일 때만 통과, 깨졌으면 fail-closed(SEEN_UNREADABLE) */
function 이름이력읽기(이력파일) {
  if (!fs.existsSync(이력파일)) return { ok: true, seen: [] };
  const 읽은 = JSON파일(이력파일);
  if (!읽은 || typeof 읽은 !== 'object' || Array.isArray(읽은)) return { ok: false, 까닭: 'SEEN_UNREADABLE' };
  if (읽은.schema !== 이름이력스키마 || !Array.isArray(읽은.seen)) return { ok: false, 까닭: 'SEEN_UNREADABLE' };
  if (!읽은.seen.every((x) => typeof x === 'string' && 이름이력항목꼴.test(x))) return { ok: false, 까닭: 'SEEN_UNREADABLE' };
  return { ok: true, seen: 읽은.seen };
}

const 이름장부상대 = 'docs/마케팅/기획장부/손글씨이름_후보.json';
// 언어별 후보 장부(mn은 예전 파일, 그 밖은 손글씨이름_후보_<언어>.json)
const 이름장부상대of = (lang) => (lang === 'mn' ? 이름장부상대 : `docs/마케팅/기획장부/손글씨이름_후보_${lang}.json`);
// F3 · GF1: 6개 언어 × 5000 — 여러 언어를 합쳐도 먼저 온 언어의 이력이 잘려 다시 더해지지 않는다
const 이름이력상한 = 30000;

/**
 * 서버가 내보낸 익명 몽골어 이름 후보를 깨끗한 임시 작업본의 손글씨이름_후보.json에 합쳐 올린다.
 * 멱등성 정본은 커밋되는 손글씨이름_후보.json의 반영이력이며, 로컬 이력은 빠른 캐시다(로컬 이력 삭제 · 푸시 직후 중단에도 중복 가산 0).
 */
function 기본이름합치기(c, v) {
  return 이름잠금에서(c, () => {
    const 이력파일 = c.자리.이름이력;
    const 이력 = 이름이력읽기(이력파일);
    if (!이력.ok) return { 결과: '미룸', 까닭: 이력.까닭 };
    const 기존목록 = 이력.seen;
    const 본것 = new Set(기존목록);
    const 봤나 = (lang, h) => 본것.has(이름캐시키(lang, h)) || (lang === 'mn' && 본것.has(h));
    const 후보배치 = [];
    // GG4(2026-12-10): 같은 파일의 같은 (lang, keyHash)를 변환 전에 미리 점유하지 않는다 — 앞 줄이 거절되면 뒤 정정본을 받는다(아래에서 실제 수락된 키만 본 것)
    for (const x of v.items) {
      const lang = 이름항목언어(x);
      if (봤나(lang, x.keyHash)) continue;
      후보배치.push(x);
    }
    if (!후보배치.length) return { 결과: '그대로', 추가수: 0 };

    const id = `name-queue-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const ref = `refs/synk-auto-pull/${id}`;
    const 사본git = 이름사본Git(c.작업본);
    const ref지우기 = () => 사본git(c.작업본, ['update-ref', '-d', ref]);
    const f = git(c.작업본, ['fetch', '-q', '--no-write-fetch-head', 'origin', `+refs/heads/master:${ref}`], { timeout: 180000 });
    if (f.code !== 0) { ref지우기(); return { 결과: '미룸', 까닭: 'FETCH_FAILED' }; }
    const 머리 = 사본git(c.작업본, ['rev-parse', '--verify', '-q', ref]).out.trim();
    if (!/^[0-9a-f]{40}$/.test(머리)) { ref지우기(); return { 결과: '미룸', 까닭: 'FETCH_REF' }; }
    const 사본 = path.join(c.자리.사본, id);
    if (fs.existsSync(사본)) 안전사본치우기(c, 사본);
    fs.mkdirSync(c.자리.사본, { recursive: true });
    try {
      if (사본git(c.작업본, ['worktree', 'add', '-q', '--no-checkout', '--detach', 사본, 머리]).code !== 0) return { 결과: '미룸', 까닭: 'WORKTREE_FAILED' };
      if (사본git(사본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 이름대조무늬.join('\n') + '\n' }).code !== 0) return { 결과: '미룸', 까닭: 'SPARSE_FAILED' };
      if (사본git(사본, ['checkout', '-q', '-f', '--detach', 머리], { timeout: 900000 }).code !== 0) return { 결과: '미룸', 까닭: 'CHECKOUT_FAILED' };

      const 수집 = require('../손글씨이름수집.js'); // 이 PC의 도구(장부 검사 · 합치기 규칙을 사본과 같은 판으로)
      const 마케팅폴더 = path.join(사본, 'docs', '마케팅');
      // 언어별로 묶는다(12-09 — lang 없으면 mn). 이번 배치에 든 언어의 장부만 읽고, 하나라도 없거나 깨졌으면 아무것도 쓰지 않고 미룬다.
      const 언어묶음 = new Map();
      for (const x of 후보배치) {
        const lang = 이름항목언어(x);
        if (!언어묶음.has(lang)) 언어묶음.set(lang, []);
        언어묶음.get(lang).push(x);
      }
      const 언어목록 = [...언어묶음.keys()].sort((a, b) => (a === 'mn' ? -1 : b === 'mn' ? 1 : a < b ? -1 : a > b ? 1 : 0));
      const 장부들 = new Map();
      for (const lang of 언어목록) {
        const 상대 = 이름장부상대of(lang);
        const 후보파일 = path.join(사본, ...상대.split('/'));
        // 희소 체크아웃 누락이나 손상 시 빈 장부로 덮어쓰지 않도록 fail-closed 차단(카본 · Claude 2차 검수)
        if (!fs.existsSync(후보파일)) return { 결과: '미룸', 까닭: 'QUEUE_FILE_MISSING' };
        const 원격장부 = JSON파일(후보파일);
        if (!원격장부 || 원격장부.schema !== 'synk-handwriting-name-queue/v1' || !Array.isArray(원격장부.후보) || (원격장부.언어 || 'mn') !== lang) return { 결과: '미룸', 까닭: 'QUEUE_FILE_INVALID' };
        // GE2 · GF3 · GF4 · GF5: 항목 손상(요청수 「1,234」 · 빈 이름 · 제작됨 "false") · 같은 이름 두 줄 · 깨진 반영이력이면 덮어쓰지 않고 미룬다
        if (수집.장부손상(원격장부, lang)) return { 결과: '미룸', 까닭: 'QUEUE_FILE_INVALID' };
        // 커밋된 원격 장부의 반영이력을 정본으로 대조한다(로컬 이력이 지워졌거나 푸시 직후 끊겨도 중복 가산 방지)
        const 원격이력 = 원격장부.반영이력 === undefined ? [] : 원격장부.반영이력;
        장부들.set(lang, { 상대, 후보파일, 원격이력 });
      }
      // 로컬 캐시에는 언어를 붙여 적는다(GF1)
      const 원격이력 = [...장부들].flatMap(([lang, x]) => x.원격이력.map((h) => 이름캐시키(lang, h)));
      // GF2: 이번에 실제로 받아 장부에 더한 키 · 원격에 이미 있던 키만 「본 것」 — 변환에서 거절된 키는 남기지 않아 정정 재전송을 다시 받는다
      const 끝난키 = [];
      let 추가수 = 0;
      const 대조파일 = [];
      for (const lang of 언어목록) {
        const { 상대, 후보파일, 원격이력: 그이력 } = 장부들.get(lang);
        const 원격본것 = new Set(그이력);
        const 새것 = 언어묶음.get(lang).filter((x) => !원격본것.has(x.keyHash));
        for (const x of 언어묶음.get(lang)) if (원격본것.has(x.keyHash)) 끝난키.push(이름캐시키(lang, x.keyHash));
        if (!새것.length) continue;
        // GG4: 같은 키가 여러 줄이면 n번째 줄끼리 회차로 묶어 차례로 넣는다 — 앞 회차에서 수락된 키는 뒤 회차에서 빼서 두 번 세지 않는다
        const 회차들 = [];
        const 몇번째 = new Map();
        for (const x of 새것) { const n = 몇번째.get(x.keyHash) || 0; 몇번째.set(x.keyHash, n + 1); (회차들[n] ||= []).push(x); }
        const 수락 = new Set();
        for (const 회차 of 회차들) {
          const 날짜묶음 = new Map();
          for (const x of 회차) {
            if (수락.has(x.keyHash)) continue;
            if (!날짜묶음.has(x.date)) 날짜묶음.set(x.date, []);
            날짜묶음.get(x.date).push({ text: x.이름, commentId: x.keyHash, 한글: x.한글, 음절: x.음절 });
          }
          const 날짜목록 = [...날짜묶음.keys()].sort();
          for (let i = 0; i < 날짜목록.length; i += 1) {
            const date = 날짜목록[i];
            // 날짜마다 그 날짜에서 실제로 받아들인 불투명 요청 키만 요청 수와 같은 원자 쓰기로 반영이력에 적는다(GF2 — 거절된 키는 적지 않는다)
            // mn 밖 언어는 서버가 이미 이름 하나로 걸러 낸 값이라 이름 게시물 모드(단독 한 낱말 허용)로 다시 바꾼다
            const r = 수집.수집하기({
              입력: 날짜묶음.get(date), 후보파일, 마케팅폴더, 날짜: date, 수락키반영: true,
              // r3 GA2: 서버가 자기소개로 확정한 실명겸감상 이름(Thương · Omad)은 감상어로 다시 거절하지 않는다
              ...(lang === 'mn' ? {} : { 언어: lang, 이름게시물: true, 신뢰후보: true }),
            });
            추가수 += Number(r?.답글수 || 0);
            for (const h of Array.isArray(r?.수락키) ? r.수락키 : []) { 수락.add(h); 끝난키.push(이름캐시키(lang, h)); }
          }
        }
        대조파일.push(상대);
      }
      // 장부마다 Git을 띄우지 않는다. Git의 출력 순서와 무관하게 기존 언어 순서로 올린다.
      const 변경 = new Set();
      if (대조파일.length) {
        const st = 사본git(사본, ['status', '--porcelain=v1', '-z', '--no-renames', '--', ...대조파일]);
        if (st.code !== 0) return { 결과: '미룸', 까닭: 'GIT_STATUS_FAILED' };
        for (const 줄 of st.out.split('\0').filter(Boolean)) {
          if (!대조파일.includes(줄.slice(3))) return { 결과: '미룸', 까닭: 'GIT_STATUS_FAILED' };
          변경.add(줄.slice(3));
        }
      }
      const 바뀐파일 = 대조파일.filter((p) => 변경.has(p));
      const 바뀜 = 바뀐파일.length > 0;
      if (바뀜) {
        // 강제 checkout은 방금 합친 장부를 지운다. 범위만 넓힌 뒤 내용까지 대조하고, 실패 시 이력도 적지 않는다.
        const 지문 = (p) => sha256(fs.readFileSync(path.join(사본, p)));
        const 앞 = 바뀐파일.map(지문);
        const 펼침 = 사본git(사본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 사본무늬.join('\n') + '\n', timeout: 900000 });
        if (펼침.code !== 0) return { 결과: '미룸', 까닭: 'CHECKOUT_FAILED' };
        const 범위 = 사본git(사본, ['sparse-checkout', 'list']);
        if (범위.code !== 0 || 범위.out.replace(/\r\n/g, '\n').trimEnd() !== 사본무늬.join('\n')
            || 바뀐파일.some((p, i) => 지문(p) !== 앞[i])) return { 결과: '미룸', 까닭: 'CHECKOUT_FAILED' };
        // 바뀐 후보 장부들만 한 커밋으로 올린다
        const u = c.올리기(사본, 바뀐파일, 바뀐파일.length === 1 && 바뀐파일[0] === 이름장부상대 ? 'chore(lab): 댓글 몽골어 이름 요청 자동 누적' : 'chore(lab): 댓글 이름 요청 자동 누적(다국어)');
        if (!u.ok) {
          const fail = 올리기실패(u.error);
          return fail.결과 === '막힘' ? { 결과: '실패', 까닭: fail.까닭 } : { 결과: '미룸', 까닭: fail.까닭 };
        }
      }
      const 합이력 = [];
      const 중복 = new Set();
      for (const h of [...기존목록, ...원격이력, ...끝난키]) {
        if (!중복.has(h)) { 중복.add(h); 합이력.push(h); }
      }
      원자쓰기(이력파일, JSON글({ schema: 이름이력스키마, updatedAt: new Date().toISOString(), seen: 합이력.slice(-이름이력상한) }));
      return { 결과: 바뀜 ? '합침' : '그대로', 추가수 };
    } finally { 안전사본치우기(c, 사본); ref지우기(); }
  });
}

async function 자료하나(c, rel, buf, 때, 요약) {
  if (이름칸.test(rel)) {
    let v = null; try { v = JSON.parse(buf.toString('utf8')); } catch { /* 아래 */ }
    if (!이름내보내기검증(v)) { 요약.꼴틀림.push(`${rel}(SHAPE)`); return; }
    // 지문 생략 전에 로컬 이력 손상 여부를 먼저 확인한다(깨진 이력이 지문 일치에 가려지지 않게)
    const 이력확인 = 이름이력읽기(c.자리.이름이력);
    if (!이력확인.ok) { 요약.미룸.push(`${rel}(${이력확인.까닭})`); return; }
    const 지문 = sha256(buf);
    if (JSON파일(c.자리.이름지문)?.지문 === 지문) { 요약.그대로 += 1; return; }
    if (c.미리보기) { 요약.바꿈.push({ rel, 할일: '합침' }); return; }
    const r = await c.이름합치기(c, v);
    if (r?.결과 === '미룸') { 요약.미룸.push(`${rel}(${r.까닭 || 'RETRY'})`); return; }
    if (r?.결과 === '실패') { 요약.실패.push(`${rel}(${r.까닭 || 'FAILED'})`); return; }
    원자쓰기(c.자리.이름지문, JSON글({ 지문 }));
    if (r?.결과 === '합침') 요약.바꿈.push({ rel, 할일: '합침', 추가수: r.추가수 || 0 });
    else 요약.그대로 += 1;
    return;
  }
  if (rel === 'rsi/workspace-decisions.json') {
    let v = null; try { v = JSON.parse(buf.toString('utf8')); } catch { /* 아래 */ }
    if (!v || !Array.isArray(v.판단)) { 요약.꼴틀림.push(`${rel}(SHAPE)`); return; }
    const 지문 = sha256(buf);
    if (JSON파일(c.자리.판단지문)?.지문 === 지문) { 요약.그대로 += 1; return; }
    if (!c.미리보기) { c.판단합치기(c.자리.RSI, 판단고르기(v, JSON파일(path.join(c.자리.RSI, 'workspace-decisions.json')))); 원자쓰기(c.자리.판단지문, JSON글({ 지문 })); }
    요약.바꿈.push({ rel, 할일: '합침' });
    return;
  }
  if (메일자문칸.test(rel) || 텔레메트리자문칸.test(rel)) {
    // 크기 · 꼴을 먼저 보고, 수신 폴더와 조상 · 대상 파일이 링크가 아닌지 본 뒤 원자적으로 바꾼다.
    let v = null;
    if (buf.length <= 자문상한바이트) { try { v = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')); } catch { /* 아래 */ } }
    // 서버 요약은 정해진 여덟 칸과 판정별 세 칸만 받는다(recordedKeys · 작성자 · 원문 같은 여분 칸은 통째로 거절).
    const 맨 = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
    const 칸만 = (x, 허용) => 맨(x) && Object.keys(x).every((k) => 허용.includes(k));
    const 여분없음 = 칸만(v, 자문요약칸) && 맨(v.byVerdict) && Object.values(v.byVerdict).every((row) => 칸만(row, 자문판정칸));
    let 꼴 = null;
    if (여분없음) {
      try {
        꼴 = 메일자문칸.test(rel) ? require('../lib/메일고유진단.js').검증메일자문통계(v)
          : require('../lib/댓글고유진단.js').요약댓글자문통계(v);
      } catch { /* 아래 */ }
    }
    if (!꼴) { 요약.꼴틀림.push(`${rel}(SHAPE)`); return; }
    // 디스크에는 받은 원본(buf)이 아니라 검증 · 정규화한 순수 요약만 둔다.
    const clean = Buffer.from(JSON.stringify({ schema: 꼴.schema, updatedAt: 꼴.updatedAt, total: 꼴.total, hits: 꼴.hits, misses: 꼴.misses,
      agreed: 꼴.agreed, disagreed: 꼴.disagreed, byVerdict: 꼴.byVerdict }, null, 2) + '\n', 'utf8');
    const 자리 = PC자리(rel, c);
    if (!자리) { 요약.그대로 += 1; return; }
    링크없는받기자리(path.dirname(자리), 자리, false);
    자문자리검사(rel, 자리, c);
    const 지금 = 있으면(자리);
    if (지금 && (지금.equals(clean) || 때 <= (mtime(자리) || 0) || Date.parse(꼴.updatedAt) < 기존자문시각(지금))) {
      요약.그대로 += 1;
      return;
    }
    if (!c.미리보기) {
      링크없는받기자리(path.dirname(자리), 자리);
      자문자리검사(rel, 자리, c);
      원자쓰기(자리, clean);
      const t = new Date(때); try { fs.utimesSync(자리, t, t); } catch { /* 시각만 */ }
    }
    요약.바꿈.push({ rel, 자리, 할일: 지금 ? '바꿈' : '둠' });
    return;
  }
  const 자리 = PC자리(rel, c);
  // A4 · GA10: 판정 칸은 읽기 · 쓰기 전에 수신 폴더(조상 포함)와 대상 파일이 링크가 아닌지 본다(던진 오류는 받기가 실패 칸에 적는다)
  if (자율칸.test(rel)) 링크없는받기자리(c.자리.자율, 자리, !c.미리보기);
  else if (신기술칸.test(rel)) 링크없는받기자리(c.자리.신기술, 자리, !c.미리보기);
  const 지금 = 있으면(자리);
  if (지금 && (지금.equals(buf) || RSI칸.test(rel) || 때 <= (mtime(자리) || 0))) { 요약.그대로 += 1; return; }
  if (!c.미리보기) {
    if (!지금 && !메일칸.test(rel) && !덮어쓸칸(rel)) { if (!보존쓰기(자리, buf)) { 요약.그대로 += 1; return; } } else if (디자인칸.test(rel)) { if (!디자인잠금에서(c, () => 새것만쓰기(자리, buf, 지금, 때, c.직전))) { 요약.그대로 += 1; return; } } else 원자쓰기(자리, buf);
    const t = new Date(때); try { fs.utimesSync(자리, t, t); } catch { /* 시각만 */ }
  }
  요약.바꿈.push({ rel, 자리, 할일: 지금 ? '바꿈' : '둠' });
  const 판정칸 = 자율칸.test(rel) ? '자율' : 신기술칸.test(rel) ? '신기술' : null;
  if (판정칸) { 요약.판정받음 = 요약.판정받음 || { 자율: 0, 신기술: 0 }; 요약.판정받음[판정칸] += 1; }
}

/** 받기 한 번 → { 코드, 요약, 알림 }. 옵션은 시험이 바꿔 끼운다. */
async function 받기(옵션 = {}) {
  const c = 설정(옵션);
  const 요약 = { 미리보기: c.미리보기, 바꿈: [], 그대로: 0, 패치: [], 꼴틀림: [], 미룸: [], 누락: [], 실패: [], 경보: 0 };
  const 알림 = [];
  let 풀기 = null;
  if (!c.미리보기) {
    fs.mkdirSync(path.dirname(c.잠금), { recursive: true });
    풀기 = acquireLock(c.잠금);
    if (!풀기) return { 코드: 1, 요약, 알림: ['다른 받기가 돌고 있어 이번에는 받지 않았습니다.'] };
  }
  let 코드 = 0;
  try {
    // 끊긴 앞 회차가 남긴 임시 작업본(한 개 2~12GB)과 짝 잃은 참조를 먼저 걷는다. 걸은 게 있을 때만 요약에 남긴다
    if (!c.미리보기) {
      try { const 옛 = 옛사본치우기(c); if (옛.사본.length || 옛.ref.length || 옛.실패.length || 옛.보류) 요약.옛사본 = 옛; } catch { /* 치우기는 받기를 막지 않는다 */ }
    }
    try { 코드 = await 본체(c, 요약, 알림); } catch (e) {
      if (!(e instanceof 받기오류)) throw e;
      알림.push(e.연결 ? `자동화 서버에 붙지 못했습니다(${e.message}).` : `자동화 서버 내보내기를 읽지 못했습니다(${e.message}).`);
      코드 = e.연결 ? 2 : 1;
    }
    if (!c.미리보기) 요약.경보 = await 막힘알리기(c);
  } finally { if (풀기) 풀기(); }
  // 받기 잠금을 푼 뒤 대기 패치를 처리한다 — 오래 걸려도 다음 받기를 막지 않고, 실패해도 받기 결과를 바꾸지 않는다(비차단)
  if (대기패치후크켜짐(c, 옵션)) {
    try {
      if (typeof 옵션.대기패치처리 === 'function' || 옵션.대기패치동기 === true) {
        const 처리 = typeof 옵션.대기패치처리 === 'function' ? 옵션.대기패치처리 : require('./대기패치처리.cjs').실행;
        // 받기가 받은 env · 액션 state · fetch를 그대로 넘긴다 — 격리된 받기가 운영 액션 state로 새지 않게(CC1)
        요약.대기패치 = await 처리({
          작업본: c.작업본, ...(옵션.env ? { env: 옵션.env } : {}), ...(옵션.액션상태파일 ? { 액션상태파일: 옵션.액션상태파일 } : {}),
          ...(옵션.fetchImpl ? { fetchImpl: 옵션.fetchImpl } : {}), ...(옵션.대기패치옵션 || {}),
        });
      } else 요약.대기패치 = 대기패치기동(c, 옵션);
    } catch (e) {
      요약.대기패치 = { ok: false, error: String(e?.code || e?.message || e).split('\n')[0].slice(0, 200) };
    }
  }
  return { 코드, 요약, 알림 };
}

/**
 * 대기 패치 처리가 실제로 받을 env(t2-r3 GA7) — 동기 호출({ env: 옵션.env, ...대기패치옵션 })과 똑같이 대기패치옵션.env가 있으면 그것으로
 *   통째로 갈아 끼운다(바깥 옵션.env와 섞지 않는다). 없으면 옵션.env, 그것도 없으면 process.env다.
 */
function 대기패치환경(옵션 = {}) {
  const 더 = 옵션.대기패치옵션 && typeof 옵션.대기패치옵션 === 'object' ? 옵션.대기패치옵션 : {};
  if (더.env && typeof 더.env === 'object') return 더.env;
  return 옵션.env || process.env;
}

/** 분리 자식 환경(r2 GA4 · t2-r3 GA7): 대기패치환경(동기 길과 같은 env) 위에 액션 state(대기패치옵션.액션상태파일 → 옵션.액션상태파일)만 얹는다 */
function 대기패치자식환경(옵션 = {}) {
  const 더 = 옵션.대기패치옵션 && typeof 옵션.대기패치옵션 === 'object' ? 옵션.대기패치옵션 : {};
  const 상태 = 더.액션상태파일 || 옵션.액션상태파일;
  return { ...대기패치환경(옵션), ...(상태 ? { SYNK_TELEGRAM_ACTIONS_STATE: 상태 } : {}) };
}

/**
 * 운영 기본 길(GC3): 대기패치처리.cjs --실행 --저장소 <작업본 절대 경로>를 분리 자식으로 띄우고 기다리지 않는다 → { ok, 분리: true, pid, 로그 }.
 *   받기 프로세스는 곧바로 끝나 30분 IgnoreNew 예약을 막지 않는다. 겹침은 자식의 대기패치.lock이 막는다. 액션 state 경로 · 대기패치옵션.env는 환경 변수로 넘긴다(CC1 · r2 GA4).
 *   자식의 표준 출력 · 오류는 .tmp/자동화서버/로그/대기패치자식.log에 덧붙인다(r2 GA6) — 기동 직후 거절 · 실패도 원인이 남는다. 로그를 못 열면 'ignore'.
 */
function 대기패치기동(c, 옵션 = {}) {
  const env = 대기패치자식환경(옵션);
  const 작업본 = path.resolve(c.작업본); // r2 GA5 — 자식 cwd와 --저장소가 같은 절대 경로를 보게(상대 경로 이중 해석 없음)
  const 띄우기 = typeof 옵션.대기패치기동 === 'function' ? 옵션.대기패치기동 : spawn;
  let fd = null; let 로그 = null;
  try {
    const 로그방 = path.resolve(c.자리?.로그 || path.join(작업본, '.tmp', '자동화서버', '로그'));
    fs.mkdirSync(로그방, { recursive: true });
    로그 = path.join(로그방, '대기패치자식.log');
    fd = fs.openSync(로그, 'a');
    fs.writeSync(fd, `[${new Date().toISOString()}] 대기패치처리 기동 --저장소 ${작업본}\n`);
  } catch {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* 무시 */ } }
    fd = null; 로그 = null;
  }
  let 자식;
  try {
    자식 = 띄우기(process.execPath, [path.join(__dirname, '대기패치처리.cjs'), '--실행', '--저장소', 작업본],
      { cwd: 작업본, env, detached: true, stdio: fd === null ? 'ignore' : ['ignore', fd, fd], windowsHide: true });
  } finally {
    // 자식은 fd를 물려받았으니 부모는 바로 닫는다 — 받기 프로세스가 로그 파일을 쥐고 있지 않게
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* 무시 */ } }
  }
  if (자식 && typeof 자식.on === 'function') 자식.on('error', () => { /* 띄우기 실패는 다음 회차에 다시 */ });
  if (자식 && typeof 자식.unref === 'function') 자식.unref();
  return { ok: Boolean(자식?.pid), 분리: true, ...(자식?.pid ? { pid: 자식.pid } : { error: 'SPAWN_FAILED' }), ...(로그 ? { 로그 } : {}) };
}

/** 작업본이 OS 임시 폴더 아래인가(시험 자리) */
function 임시아래(dir) {
  const 실 = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const 뿌리 = 실(os.tmpdir()), 나 = 실(dir);
  const r = path.relative(뿌리, 나);
  return r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r));
}

/**
 * 받은 뒤 대기패치처리를 부를까(CA6 · GC2): 미리보기 · 끔 스위치(옵션.env · 대기패치옵션.env 또는 process.env) · --대기패치안함이면 안 부르고,
 *   시험 자리이거나 작업본 · 호출자가 넘긴 원래 작업본 · 호출 위치(process.cwd()) · 이 스크립트가 놓인 곳(__dirname) 가운데 하나라도
 *   OS 임시 폴더 아래면 명시했을 때만 부른다. 공용작업본()은 임시 연결 워크트리를 공용 작업본으로 올려 버리므로 변환 전 경로도 따로 보고,
 *   임시 연결 워크트리의 받기.cjs를 임시 폴더 밖에서 직접 실행해도(옵션.작업본 없음) 켜지지 않게 스크립트 자리도 본다(r2 GA12).
 */
function 대기패치후크켜짐(c, 옵션 = {}, { 스크립트자리 = __dirname } = {}) {
  if (c.미리보기 || 옵션.대기패치안함 === true) return false;
  // 동기 호출 · 분리 자식이 실제로 받을 env 하나로 판정한다(t2-r3 GA7) — 대기패치옵션.env가 있으면 그것만 본다
  const env = 대기패치환경(옵션);
  const 꺼짐 = (e) => String(e?.SYNK_AUTO_STAGE_ENABLED || '').trim().toLowerCase() === 'off';
  if (꺼짐(env)) return false;
  const 명시 = 옵션.대기패치실행 === true || typeof 옵션.대기패치처리 === 'function';
  if (명시) return true;
  if (process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT) return false;
  const 자리들 = [c.작업본, 옵션.작업본, (() => { try { return process.cwd(); } catch { return null; } })(), 스크립트자리].filter((x) => typeof x === 'string' && x);
  return !자리들.some((d) => 임시아래(d));
}

async function 본체(c, 요약, 알림) {
  const 목록 = await 원격(c, { mode: 'list' });
  if (!목록.present) { 요약.없음 = true; return 0; }
  const 고름 = 받을목록(목록.entries || [], c);
  요약.이미받음 = 고름.이미;
  요약.누락 = [...고름.누락];
  const 본 = new Map();
  if (고름.받을.length) {
    const 답 = await 원격(c, { mode: 'read', rels: 고름.받을.map((e) => e.rel), fileLimit: 기본.파일상한, cap: 기본.상한바이트, maxFiles: 기본.파일수상한 });
    for (const f of Array.isArray(답.files) ? 답.files : []) {
      if (!f || !받을칸인가(f.rel)) continue;
      if (f.error) { (['TOO_LARGE', 'GONE'].includes(f.error) ? 요약.누락 : 요약.꼴틀림).push(`${f.rel}(${f.error})`); 본.set(f.rel, null); continue; }
      const buf = Buffer.from(String(f.body || ''), 'base64');
      if (buf.length !== f.size || sha256(buf) !== f.sha256) { 요약.꼴틀림.push(`${f.rel}(CHANGED)`); 본.set(f.rel, null); continue; }
      본.set(f.rel, { buf, 때: Number(f.mtime) || 0 });
    }
    for (const e of 고름.받을) if (!본.has(e.rel)) 요약.누락.push(`${e.rel}(NOT_RETURNED)`);
  }
  for (const e of 고름.받을) {
    const v = 본.get(e.rel);
    if (!v) continue;
    const m = 패치칸.exec(e.rel);
    try {
      if (!m) { await 자료하나(c, e.rel, v.buf, v.때, 요약); continue; }
      if (m[2] !== 'manifest.json') continue;
      const diff = 본.get(`patches/${m[1]}/patch.diff`);
      if (diff) await 패치하나(c, m[1], v.buf, diff.buf, 요약);
    } catch (err) { 요약.실패.push(`${e.rel}(${err?.code || String(err?.message || 'ERROR').split(/\s/)[0]})`); }
  }
  for (const [이름, 줄] of [['꼴이 틀려 두지 않은 파일', 요약.꼴틀림], ['다음 회차로 미룬 패치', 요약.미룸], ['읽거나 쓰지 못한 것', 요약.실패], ['이번에 받지 못한 파일', 요약.누락]]) if (줄.length) 알림.push(`${이름} ${줄.length}개: ${줄.join(', ')}`);
  return 요약.누락.length || 요약.실패.length || 요약.미룸.length || 요약.꼴틀림.length ? 1 : 0;
}

/** 화면에 낼 글: 터미널을 바꾸는 제어 글자와 글 방향을 바꾸는 글자를 지운다. 한 줄 글은 줄바꿈도 지운다(CE2). */
const 씻기 = (v, 여러줄 = false) => {
  const s = String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '');
  return 여러줄 ? s : s.replace(/[\t\n]/g, ' ').slice(0, 400);
};

/** 검토 대기 · 막힌 패치 목록. */
function 패치목록(옵션 = {}) {
  const c = 설정(옵션);
  const out = [];
  for (const [상태, 방] of [['검토 대기', c.자리.대기], ['막힘', c.자리.충돌]]) {
    let ids = []; try { ids = fs.readdirSync(방).sort(); } catch { /* 없음 */ }
    for (const id of ids) {
      if (!fs.existsSync(path.join(방, id, 'manifest.json'))) continue;
      const m = JSON파일(path.join(방, id, 'manifest.json')), 까닭 = JSON파일(path.join(방, id, '까닭.json'))?.까닭;
      const 줄 = { 상태, id: 씻기(id), 까닭: 까닭 ? 씻기(까닭) : null };
      // 깨진 manifest로 막힌 패치도 빠뜨리지 않는다.
      out.push(m === null ? { ...줄, 작업: '(깨진 manifest)', 파일수: 0, 만든때: null } : { ...줄, 작업: 씻기(m.jobId), 파일수: Array.isArray(m.files) ? m.files.length : 0, 만든때: m.createdAt == null ? null : 씻기(m.createdAt) });
    }
  }
  return out;
}

/**
 * 대기패치처리의 검증결과.json → 패치보기에 붙일 줄들(GC6). 구조화된 칸(문법 오류의 파일 · 줄 · 종류, 공개 검사 걸림 수 · 파일,
 *   시험 실행 · 완주 · 실패 시험 이름, 승인 뒤 시험)만 읽어 씻어 보인다. 이 PC 화면에만 나온다.
 */
function 검증결과줄(v, 파일들 = []) {
  if (!v || typeof v !== 'object') return [];
  const 안 = new Set(Array.isArray(파일들) ? 파일들 : []);
  const 줄 = [`검증: ${v.ok === true ? '통과' : v.ok === false ? (v.일시오류 ? '미룸(일시 오류)' : '실패') : '알 수 없음'}${v.originHead ? ` · 바탕 ${씻기(v.originHead).slice(0, 12)}` : ''}${v.at ? ` · ${씻기(v.at)}` : ''}`];
  const 문 = v.문법;
  if (문 && 문.ok === false) {
    const 오류 = (Array.isArray(문.오류) ? 문.오류 : []).slice(0, 10).map((x) => `${안.has(x?.파일) ? 씻기(x.파일) : '(패치 밖 경로)'}${Number.isInteger(x?.줄) ? `:${x.줄}` : ''}${x?.일시 ? ' (검사 시간 초과)' : 코드꼴.test(String(x?.종류)) || /^[A-Za-z]{1,30}Error$/.test(String(x?.종류)) ? ` (${x.종류})` : ''}`);
    줄.push(`  문법 실패: ${오류.join(', ') || '위치 모름'}`);
  } else if (문 && 문.ok === true) 줄.push(`  문법 통과(파일 ${Array.isArray(문.파일) ? 문.파일.length : 0}개)`);
  const 공 = v.공개;
  if (공 && 공.ok === false) {
    const 걸린 = (Array.isArray(공.걸린파일) ? 공.걸린파일 : []).filter((f) => 안.has(f)).slice(0, 10).map((f) => 씻기(f));
    줄.push(`  공개 검사 걸림${Number.isInteger(공.걸림수) && 공.걸림수 > 0 ? ` ${공.걸림수}건` : ''}${코드꼴.test(String(공.오류)) ? ` (${공.오류})` : ''}${걸린.length ? `: ${걸린.join(', ')}` : ''}`);
  } else if (공 && 공.ok === true) 줄.push(`  공개 검사 통과`);
  const 시험줄 = (이름, t) => {
    if (!t || (t.실행 === false && 이름 === '관련 시험')) return;
    if (t.ok === true) { 줄.push(`  ${이름} 통과`); return; }
    const 실패 = (Array.isArray(t.실패시험) ? t.실패시험 : []).slice(0, 3).map((x) => 씻기(x).slice(0, 160));
    줄.push(`  ${이름} ${t.완주 === false ? '끝까지 못 돎' : '실패'}${코드꼴.test(String(t.오류).split(' ')[0]) ? ` (${String(t.오류).split(' ')[0]})` : ''}${실패.length ? `: ${실패.join(' / ')}` : ''}`);
  };
  시험줄('관련 시험', v.시험);
  시험줄('승인 뒤 관련 시험', v.승인시험);
  return 줄;
}

/** 패치 하나를 다시 검사해 글로 보인다. 적용하거나 실행하지 않는다. */
async function 패치보기(id, 옵션 = {}) {
  if (!new RegExp(`^${ID}$`).test(String(id))) return null;
  const c = 설정(옵션);
  const 방 = [c.자리.대기, c.자리.충돌].map((d) => path.join(d, id)).find((d) => fs.existsSync(path.join(d, 'manifest.json')));
  if (!방) return null;
  const m = JSON파일(path.join(방, 'manifest.json'));
  const buf = 있으면(path.join(방, 'patch.diff')) || Buffer.alloc(0);
  let 검 = (await 패치모듈()).패치검사(m, buf);
  if (검.ok && m.patchId !== id) 검 = { ok: false, code: 'PATCH_ID', error: 'PATCH_ID: 폴더 이름과 다르다' };
  const 까닭 = JSON파일(path.join(방, '까닭.json'))?.까닭;
  const 파일들 = Array.isArray(m?.files) ? m.files : ['(files 형식 오류)'];
  const 검증 = 검증결과줄(JSON파일(path.join(방, '검증결과.json')), 파일들);
  return [`${id}`, `작업 ${씻기(m?.jobId)} · 바탕 ${씻기(m?.baseSha).slice(0, 12)} · ${씻기(m?.createdAt)}`, `검사: ${검.ok ? '통과' : `막힘 ${씻기(검.error)}`}`, ...(까닭 ? [`까닭: ${씻기(까닭)}`] : []), ...검증, ...파일들.map((f) => `  ${씻기(f)}`), '', 씻기(buf.toString('utf8'), true),
    '', `반영하려면 새 작업 사본에서 내용을 확인한 뒤: git apply --check "${path.join(방, 'patch.diff')}"`].join('\n');
}

async function main(argv = process.argv.slice(2)) {
  if (argv[0] === '--패치목록' && argv.length === 1) {
    const l = 패치목록();
    console.log(l.length ? l.map((x) => `[${x.상태}] ${x.id} · 파일 ${x.파일수}개${x.까닭 ? ` · ${x.까닭}` : ''}`).join('\n') : '기다리는 패치가 없습니다.');
    return 0;
  }
  if (argv[0] === '--패치보기' && argv.length === 2) {
    const t = await 패치보기(argv[1]);
    if (t === null) { console.error('그 패치가 없습니다(--패치목록으로 확인).'); return 1; }
    console.log(t);
    return 0;
  }
  if (argv.some((a) => a !== '--미리보기' && a !== '--대기패치안함')) { console.error('쓰임: node tools/자동화서버/받기.cjs [--미리보기 | --패치목록 | --패치보기 <patchId>] [--대기패치안함]'); return 1; }
  const r = await 받기({ 미리보기: argv.includes('--미리보기'), 대기패치안함: argv.includes('--대기패치안함') });
  console.log(JSON.stringify(r.요약, null, 2));
  for (const line of r.알림) console.error(line);
  return r.코드;
}

module.exports = { 받기, 옛사본치우기, 사본치우기, 옛사본나이ms, 패치목록, 패치보기, 원격요청, 바로올리기인자, 바로올리기한도ms, 판단고르기, 받을칸인가, QA칸, 자율칸, 신기술칸, 이름칸, 메일자문칸, 텔레메트리자문칸, 이름내보내기검증, 기본이름합치기, 받을목록, PC자리, 설정, 기본, 올리기실패, 잠깐실패, 늘실패, 대기패치후크켜짐, 대기패치기동, 대기패치자식환경, 대기패치환경, 임시아래, 막힘코드, 검증결과줄 };
if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`받기 실패(${String(e?.message || '').split(/\s/)[0] || 'FAILED'})`); process.exitCode = 1; });
}
