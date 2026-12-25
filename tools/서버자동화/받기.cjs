#!/usr/bin/env node
'use strict';
/* 서버 운영 자동화 받기(PC, 2026-12-04). 자동화 노드(synk-auto-1, 옛 예비 노드 synk-company-2를 대신함)의 /srv/synk-ops/exports/에서 서버가 만든 결과를 읽어
 * 지금 PC 일이 읽는 자리에 안전하게 둔다. 「SYNK 서버 자동화 받기」 예약(받기예약.ps1)이 PC가 켜져 있는 동안 1시간마다 부른다.
 *
 * 읽기 전용: GCE에서 자동화 노드 주소를 읽고(tools/자동화서버/노드.mjs의 clasp 토큰 · currentAddress를 직접 쓰고, 이 파일의 자동화노드 정본으로 이름 · 고정 id · 고정 IP를 대조), 고정 호스트 키로
 * 받기 전용 사용자 synk-ops-pull(열쇠 ~/.ssh/synk_ops_pull)에 붙는다(GA6). 원격 명령을 주지 않고 표준 입력으로 JSON 요청만 보내며, 서버 authorized_keys의
 * restrict,command="/usr/bin/python3 -I /opt/synk-ops/app/tools/서버자동화/bin/내보내기읽기.py"가 고정 뿌리의 정한 칸만 읽어 준다. 관리 열쇠(synk_auto)는 쓰지 않는다.
 * 서버에 쓰는 것은 신청 장부 한 장뿐이다(12-25). 서버의 공모 알림이 이미 낸 공모를 알리지 않게, 장부가 바뀌었을 때만 inbox-pc/에 올려 둔다.
 * exports/는 synk-ops-export 그룹(synk-ops-pull만 든다)만 읽는다.
 *
 *   node tools/서버자동화/받기.cjs                받기
 *   node tools/서버자동화/받기.cjs --미리보기      무엇을 어디에 둘지만 보인다(아무것도 쓰지 않는다)
 *
 * 자리:
 *   site-visits/summary.json   → %LOCALAPPDATA%\synk\site-visits\summary.json   (서버 「만든때」가 더 새로울 때만 바꾼다. 서버 AI 칸이 측정 전이거나
 *                                PC보다 오래된 회차면 PC의 AI 칸(상태 됨)을 지킨다)
 *   sns-health/summary.json    → %LOCALAPPDATA%\synk\sns-health\summary.json    (같음)
 *   reaction-report/<p>.jsonl  → <공용 작업본>/.tmp/반응리포트/_clarity/<p>.jsonl (있는 줄과 겹치지 않게 합친다)
 *   path/<날짜>/원문대조_*.json|md → <공용 작업본>/.tmp/path자료/<날짜>/   (없을 때만 둔다 — 링크로 걸어 그새 생긴 PC 파일도 덮지 않는다)
 *   contest/자격판정.json      → ~/Documents/SYNK-보관함/지원사업/자격판정.json   (by: 수동은 늘 PC 것, 그 밖은 checkedAt이 새것)
 *   contest/공모지도.html      → ~/Documents/SYNK-보관함/지원사업/공모지도.html   (서버 파일이 더 새로울 때만)
 *   contest/멈춤감시.json      → ~/Documents/SYNK-보관함/지원사업/멈춤감시_서버.json   (서버가 알린 공모와 지금 쓰는 장부의 지문. 이 파일이 있으면 PC는
 *                                급한 공고를 알리지 않고, 접수 마감은 이것이 세 시간 넘게 묵었을 때만 대신 알린다 — tools/공모멈춤감시.js)
 *   opensource/<날짜>/*        → ~/Documents/SYNK-보관함/오픈소스조사/<날짜>/    (없으면 두고, 같은 날 재수집으로 본문이 바뀌었으면 최신 보고로 바꾼다)
 *   demand-scan/<날짜>/*      → <공용 작업본>/.tmp/수요스캔/<날짜>/   (스캔 묶음은 날짜째로만 받아 한 번에 둔다. 서버에서 받은 그대로인 날만 바꾸고, PC가 모으거나 고친 날은 덮지 않는다 — 그 날 폴더의 .server-sync.json과 견준다. 원자료__x.json → 원자료/x.json, 댓글__브랜드__x.json → 댓글/브랜드/x.json)
 *   site-visits-ai/<날짜>/<서비스>__<질문>.txt
 *                              → ~/Documents/SYNK-보관함/PULSE_마케팅_내부검증/AI검색_기준선/정기/<날짜>/<서비스>/<질문>.txt (없을 때만)
 *   post-perf/delta.jsonl · delta-NNN.jsonl(4MB 조각, 이름 순서대로)
 *                              → <공용 작업본>/docs/_ops/게시성과.jsonl (시각 순서로 끼워 합치고, 새 줄이 있으면 게시성과.js --요약 --실행으로
 *                                docs/마케팅/게시성과.md를 다시 만든다. 게시성과.js와 같은 잠금 output/게시성과/잠금을 잡는다)
 *   post-perf/게시성과.md      → <공용 작업본>/.tmp/서버자동화/게시성과_서버.md (서버가 만든 요약 참고본)
 *   channel-followers/delta.jsonl · delta-NNN.jsonl
 *                              → <공용 작업본>/docs/_ops/채널성과.jsonl (채널성과.js와 같은 잠금 output/채널성과/잠금 안에서 다시 읽어, 같은 계정 · 같은 날
 *                                회사 서버 줄은 빼고 겹치지 않게 시각 순서로 합치고, 잠금을 푼 뒤 새 줄이 있으면 채널성과.js --요약 --안올림으로
 *                                docs/마케팅/채널성과.md를 다시 만든 뒤 두 경로만 장부올리기로 올린다. 남은 일은 channel-followers-pending.json)
 *   channel-followers/채널성과.md → <공용 작업본>/.tmp/서버자동화/채널성과_서버.md (서버가 만든 요약 참고본)
 * 받는 순서: 요약 · 자격판정 · 공모지도 · 게시 성과 · 반응 리포트가 먼저, 그다음 path/ · opensource/를 최근 날짜부터. 이미 같은 크기로 받은
 * path/ · opensource/ 보관 파일은 다시 받지 않는다. 한 번에 24MB까지라 남은 것은 다음 회차에 받고, 그런 누락이 있으면 끝 코드 1이다.
 * 쓰기는 모두 임시 파일 → 이름 바꾸기다. 잠금: <공용 작업본>/.tmp/서버자동화/받기.lock. 자격판정.json은 contest-eligibility.cjs와 같은
 * <지원사업>/자격판정.lock을 잡고 그 안에서 다시 읽어 합친다.
 * 끝 코드: 0 성공(받을 것 없음 포함) · 2 서버에 못 붙음 · 1 그 밖(누락 포함). 시험: node --test tests/서버자동화.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { acquireLock } = require('../lib/backup-primitives.cjs');
const { 공용작업본 } = require('../lib/공용작업본.js');
const 게시장부 = require('./lib/게시장부.cjs');
function 게시합침(file, source, delta) {
  게시장부.dataOnly(게시장부.rows(delta));
  const 기존글 = 게시장부.text(file, source);
  return { ...글병합(기존글, delta), 기존글 };
}
const { 글병합, 줄들 } = require('./lib/장부병합.cjs');
let 원격고속엔진 = null;
try { 원격고속엔진 = require('../lib/원격고속엔진.cjs'); } catch { /* 부분 사본·미설치 시 기존 ssh 폴백 */ }

const 기본실행표시 = Symbol('기본실행');

const 저장소 = path.resolve(__dirname, '..', '..');
const 기본 = Object.freeze({ 상한바이트: 24 * 1024 * 1024, 파일상한: 8 * 1024 * 1024, 파일수상한: 2000, 시한ms: 240000 });

// 자동화 노드 정본. tools/자동화서버/노드.mjs와 이름 · 프로젝트 · 영역이 같아야 하고, 고정한 호스트 키의 인스턴스 id와 고정 IP도 대조한다.
const 자동화노드 = Object.freeze({ name: 'synk-auto-1', project: 'project-8e081299-8708-4cc1-9aa', zone: 'asia-northeast3-a', id: '2686786313402650558', staticIp: '34.47.95.47' });
// PC 받기 전용 사용자와 열쇠(GA6). 관리(sudo) 열쇠 ~/.ssh/synk_auto와 나눈다 — 이 열쇠로는 서버의 고정 읽기 프로그램만 돈다.
const PULL_USER = 'synk-ops-pull';
const PULL_KEY = path.join(os.homedir(), '.ssh', 'synk_ops_pull');
const KEY = PULL_KEY;
const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts_synk_auto');
const ALIAS = 'synk-auto';

/** 자동화 노드의 지금 공인 주소. 노드.mjs의 토큰() · currentAddress()를 쓰고 정본과 다르면 멈춘다. 노드 모듈은 시험이 바꿔 끼운다. */
async function 자동화노드주소({ 노드 = null } = {}) {
  const m = 노드 || await import(pathToFileURL(path.join(__dirname, '..', '자동화서버', '노드.mjs')).href);
  if (m.PROJECT !== 자동화노드.project || m.NAME !== 자동화노드.name || m.ZONE !== 자동화노드.zone) throw Error('STANDBY_IDENTITY_OR_STATE_MISMATCH');
  const idFile = `${m.KNOWN || KNOWN}.id`;
  if (fs.existsSync(idFile) && fs.readFileSync(idFile, 'utf8').trim() !== 자동화노드.id) throw Error('STANDBY_IDENTITY_OR_STATE_MISMATCH');
  const nat = await m.currentAddress({ tok: await m.토큰(), expectedId: 자동화노드.id });
  if (nat !== 자동화노드.staticIp) throw Error('STANDBY_IDENTITY_OR_STATE_MISMATCH');
  return nat;
}

class 받기오류 extends Error { constructor(code, 연결 = false) { super(code); this.연결 = 연결; } }
const need = (ok, code, 연결 = false) => { if (!ok) throw new 받기오류(code, 연결); };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// 받을 칸(서버 exports/ 아래 상대 경로)의 꼴. 이 밖의 것은 목록에도 올리지 않는다.
const 칸꼴 = [
  /^site-visits\/summary\.json$/,
  /^sns-health\/summary\.json$/,
  /^reaction-report\/[A-Za-z0-9_-]{1,80}\.jsonl$/,
  /^path\/\d{4}-\d{2}-\d{2}\/원문대조_\d{4}\.(json|md)$/,
  /^contest\/자격판정\.json$/,
  /^contest\/공모지도\.html$/,
  /^contest\/멈춤감시\.json$/,
  /^opensource\/\d{4}-\d{2}-\d{2}\/(보고\.md|합침\.json|후보\.json)$/,
  /^post-perf\/(delta(?:-\d{3})?\.jsonl|게시성과\.md)$/,
  /^channel-followers\/(delta(?:-\d{3})?\.jsonl|채널성과\.md)$/,
  /^demand-scan\/\d{4}-\d{2}-\d{2}\/(요약\.md|요약\.json|기획인계\.json|뜨는원본\.(?:json|md)|도구인기\.(?:json|md)|원자료__[a-z-]{1,40}\.json|댓글__[a-z-]{1,40}__(?:우리_)?[A-Za-z0-9_-]{1,80}\.json)$/,
  /^site-visits-ai\/\d{4}-\d{2}-\d{2}\/(Claude|Gemini)__[A-Za-z0-9_-]{1,40}\.txt$/,
];
const 받을칸인가 = (rel) => typeof rel === 'string' && 칸꼴.some((r) => r.test(rel));

/**
 * 서버의 강제 명령(bin/내보내기읽기.py)에 보낼 JSON 글(순수, GA6). 코드도 뿌리 경로도 보내지 않는다 — 서버는 고정 뿌리
 * /srv/synk-ops/exports의 정한 칸만 읽고, 신청 장부 한 장만 정한 자리에 받는다. 원격 명령 문자열도 주지 않는다(authorized_keys의 command=가 정한다).
 */
function 원격요청(짐) {
  if (짐?.mode === 'list') return JSON.stringify({ mode: 'list' });
  if (짐?.mode === 'ledger' && typeof 짐.body === 'string') return JSON.stringify({ mode: 'ledger', body: 짐.body });
  need(짐?.mode === 'read' && Array.isArray(짐.rels), 'BAD_REQUEST');
  return JSON.stringify({ mode: 'read', rels: 짐.rels, fileLimit: 짐.fileLimit, cap: 짐.cap, maxFiles: 짐.maxFiles });
}

function 설정(옵션 = {}) {
  const 작업본 = 옵션.작업본 || 공용작업본(저장소);
  const 집 = 옵션.집 || os.homedir();
  const 로컬 = 옵션.로컬 || process.env.LOCALAPPDATA || path.join(집, 'AppData', 'Local');
  const 보관함 = path.join(집, 'Documents', 'SYNK-보관함');
  return {
    미리보기: 옵션.미리보기 === true,
    잠금: 옵션.잠금 || path.join(작업본, '.tmp', '서버자동화', '받기.lock'),
    작업본,
    // 게시 성과 요약 다시 만들기(시험이 바꿔 끼운다) → { ok, error }. 덧.잠금: 받기가 쥔 게시 성과 잠금(손잡이를 넘겨 자식이 이어 쓴다)
    요약다시: 옵션.요약다시 || ((root, 덧) => 게시성과요약(root, 덧)),
    // 채널 성과 요약 다시 만들기(시험이 바꿔 끼운다) → { ok, error }
    채널요약다시: 옵션.채널요약다시 || ((root) => 채널성과요약(root)),
    // 채널 장부 공용 잠금(<작업본>/output/채널성과/잠금 — 채널성과.js 장부잠금과 같은 것). 잡혀 있으면 채널잠금기다림ms(기본 30초)까지 기다린다.
    채널잠금: 옵션.채널잠금 || (() => require('../채널성과.js').장부잠금(작업본, { 기다림ms: Number.isFinite(옵션.채널잠금기다림ms) ? 옵션.채널잠금기다림ms : 30_000 })),
    // 장부 · 요약을 origin에 올리기(공용 작업본 · 운영 사본에서만 실제로 올린다 — tools/lib/장부올리기.js). 시험이 바꿔 끼운다.
    올리기: 옵션.올리기 || ((root, 경로들, 메시지) => require('../lib/장부올리기.js').장부올리기(경로들, 메시지, { 저장소: root })),
    // 생성물(요약 · 실사 학습)의 바탕을 origin 판으로 맞추기(12-12). 시험이 바꿔 끼운다. → { 결과, 바꿈, 건너뜀 }
    바탕맞추기: 옵션.바탕맞추기 || 생성물바탕맞추기,
    자리: {
      방문요약: path.join(로컬, 'synk', 'site-visits', 'summary.json'),
      건강요약: path.join(로컬, 'synk', 'sns-health', 'summary.json'),
      반응: path.join(작업본, '.tmp', '반응리포트', '_clarity'),
      path: path.join(작업본, '.tmp', 'path자료'),
      지원사업: 옵션.지원사업 || process.env.SYNK_GRANTS_DIR || path.join(보관함, '지원사업'),
      오픈소스: path.join(보관함, '오픈소스조사'),
      수요: path.join(작업본, '.tmp', '수요스캔'),
      AI원문: path.join(보관함, 'PULSE_마케팅_내부검증', 'AI검색_기준선', '정기'),
      게시장부: path.join(작업본, 'docs', '_ops', '게시성과.jsonl'),
      게시잠금: path.join(작업본, 'output', '게시성과', '잠금'),
      서버요약: path.join(작업본, '.tmp', '서버자동화', '게시성과_서버.md'),
      // 장부에 서버 줄을 쓴 뒤 남은 요약 · 올리기 표시(GPT GC10). 다음 회차가 이어서 한다.
      게시대기: path.join(작업본, '.tmp', '서버자동화', 'post-perf-pending.json'),
      채널장부: path.join(작업본, 'docs', '_ops', '채널성과.jsonl'),
      채널서버요약: path.join(작업본, '.tmp', '서버자동화', '채널성과_서버.md'),
      // 채널 장부에 서버 줄을 쓴 뒤 남은 요약 · 올리기 표시(post-perf와 같은 복구 안전망).
      채널대기: path.join(작업본, '.tmp', '서버자동화', 'channel-followers-pending.json'),
    },
    읽기: 옵션.읽기 || null, // 시험: (짐) => 응답
    주소: 옵션.주소 || (() => 자동화노드주소()),
    열쇠: 옵션.열쇠 || (() => PULL_KEY),
    실행: 옵션.실행 || spawnSync, // 시험: ssh 대신
    [기본실행표시]: !옵션.실행,
    알려진: 옵션.알려진 || (() => KNOWN),
    별칭: 옵션.별칭 || (() => ALIAS),
  };
}

/**
 * 받기 전용 사용자(synk-ops-pull)로 붙는 ssh 인자(GA6). 관리 열쇠(synk_auto) · synk 사용자는 쓰지 않고, 원격 명령도 주지 않는다 —
 * 서버 authorized_keys의 restrict,command="… 내보내기읽기.py"가 무엇을 돌릴지 정하고, 표준 입력의 JSON 요청만 읽는다.
 */
function ssh인자(주소, { 열쇠 = PULL_KEY, 알려진 = KNOWN, 별칭 = ALIAS } = {}) {
  return ['-i', 열쇠, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + 알려진.replaceAll('\\', '/'),
    '-o', 'HostKeyAlias=' + 별칭, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=10', '-T', `${PULL_USER}@${주소}`];
}

function 원격(c, 주소, 짐) {
  if (c.읽기) return c.읽기(짐);
  const [열쇠, 알려진, 별칭] = [c.열쇠(), c.알려진(), c.별칭()];
  for (const f of [열쇠, 알려진]) need(fs.existsSync(f), 'SSH_FILE_MISSING', true);
  const 인자 = ssh인자(주소, { 열쇠, 알려진, 별칭 });
  const 입력 = 원격요청(짐);
  const 최대버퍼 = Math.ceil(기본.상한바이트 * 1.4) + 8 * 1024 * 1024;
  let p = null;
  // 시험에서 옵션.실행·옵션.읽기를 주입하지 않은 기본 실제 SSH 경로에서만 Go 정적 바이너리를 우선 사용하고, 미설치·오류 시 기존 spawnSync로 안전 폴백한다.
  if (원격고속엔진 && c[기본실행표시] && c.실행 === spawnSync) {
    const r = 원격고속엔진.pullRpc({
      sshBin: 'ssh', sshArgs: 인자, input: 입력, timeoutMs: 기본.시한ms,
      maxStdoutBytes: 최대버퍼, maxStderrBytes: 1024 * 1024,
      keyFile: 열쇠, knownHostsFile: 알려진,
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
    p = c.실행('ssh', 인자, { input: 입력, encoding: 'utf8', timeout: 기본.시한ms, windowsHide: true, maxBuffer: 최대버퍼 });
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
 * 보존 쓰기: 그 자리에 파일이 없을 때만 둔다 → 두었나(GPT GB6). 다 쓴 임시 파일을 linkSync로 걸므로 계획과 저장 사이에 PC가 만든 파일을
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

const JSON풀기 = (buf) => { try { return JSON.parse(Buffer.isBuffer(buf) ? buf.toString('utf8').replace(/^﻿/, '') : buf); } catch { return null; } };
const 때 = (v) => { const t = Date.parse(v?.만든때 || v?.generatedAt || ''); return Number.isFinite(t) ? t : null; };

/** 요약 둘(site-visits · sns-health): 서버 것이 더 새로울 때만 바꾼다. → '바꿈' | '그대로' | '꼴틀림' */
function 요약판정(서버buf, 로컬buf) {
  const s = JSON풀기(서버buf);
  if (!s || 때(s) === null) return '꼴틀림';
  const l = 로컬buf ? JSON풀기(로컬buf) : null;
  if (!l || 때(l) === null) return '바꿈';
  return 때(s) > 때(l) ? '바꿈' : '그대로';
}

/**
 * site-visits 요약 합치기: 서버는 --건너뛰기 AI로 돌아 AI 칸이 「측정 전」이거나 PC보다 오래된 회차일 수 있다.
 * 그때는 PC에 있던 유효한 AI 칸(상태 됨)을 지키고, AI방문만 요약.js와 같은 규칙으로 서버 방문 칸에서 갱신한다. → Buffer
 */
function 방문요약합치기(서버buf, 로컬buf) {
  const s = JSON풀기(서버buf);
  const l = 로컬buf ? JSON풀기(로컬buf) : null;
  if (!s || typeof s !== 'object' || !l || typeof l !== 'object' || !l.AI || l.AI.상태 !== '됨') return 서버buf;
  const 서버없음 = !s.AI || s.AI.상태 !== '됨';
  const 로컬새것 = !서버없음 && typeof l.AI.회차날 === 'string' && (!s.AI.회차날 || l.AI.회차날 > s.AI.회차날);
  if (!서버없음 && !로컬새것) return 서버buf;
  const AI방문 = s.방문?.상태 === '됨' ? (s.방문.AI방문 ?? null) : (l.AI.AI방문 ?? null);
  return Buffer.from(JSON.stringify({ ...s, AI: { ...l.AI, AI방문 } }, null, 1));
}

/** JSONL 합치기: 로컬 줄 순서를 지키고 서버에만 있는 줄을 뒤에 붙인다. → { 글, 더함 } */
function 줄합치기(로컬글, 서버글) {
  const 줄 = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const 로컬 = 줄(로컬글);
  const 본 = new Set(로컬);
  const 더할 = 줄(서버글).filter((l) => !본.has(l) && 본.add(l));
  return { 글: [...로컬, ...더할].join('\n') + ((로컬.length || 더할.length) ? '\n' : ''), 더함: 더할.length };
}

/**
 * 자격판정 합치기: PC가 손으로 넣은 판정(by: 수동)은 무엇이 와도 그대로 둔다. 그 밖은 checkedAt이 더 새것이 이긴다.
 * PC에만 있는 항목은 남긴다. → { 값, 바뀜 }
 */
function 자격합치기(로컬, 서버) {
  const base = 로컬 && typeof 로컬 === 'object' && 로컬.items && typeof 로컬.items === 'object' ? 로컬 : { schema: 'synk-contest-eligibility-v1', items: {} };
  if (!서버 || 서버.schema !== 'synk-contest-eligibility-v1' || !서버.items || typeof 서버.items !== 'object') return { 값: base, 바뀜: 0, 꼴틀림: true };
  const items = { ...base.items };
  let 바뀜 = 0;
  for (const [k, sv] of Object.entries(서버.items)) {
    // 사람이 넣는 판정은 PC가 원본이다. 서버에 남아 있던 것을 받으면 PC에서 지운 줄이 되살아난다(12-25 검수).
    if (!sv || typeof sv !== 'object' || sv.by === '수동') continue;
    const lv = items[k];
    if (lv && lv.by === '수동') continue;
    // 서버의 카본 실패 기록(확인 필요 · retry)은 시각이 더 새것이어도 PC의 확정 판정(됨 · 안 됨)을 덮지 않는다(12-08 GA1).
    if (lv && (lv.status === '됨' || lv.status === '안 됨') && sv.status === '확인 필요' && sv.retry === true) continue;
    const st = Date.parse(sv.checkedAt || ''), lt = Date.parse(lv?.checkedAt || '');
    if (!lv || (Number.isFinite(st) && (!Number.isFinite(lt) || st > lt))) {
      if (JSON.stringify(lv) !== JSON.stringify(sv)) { items[k] = sv; 바뀜 += 1; }
    }
  }
  return { 값: { ...base, schema: 'synk-contest-eligibility-v1', items }, 바뀜 };
}

// 없을 때(ENOENT)만 null이다. 권한 오류 등은 던진다 — 빈 파일로 오인해 PC에만 있던 수동 판정 · 줄을 덮지 않게(GPT GC9).
const 있으면 = (f) => { try { return fs.readFileSync(f); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; } };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return null; } };

/**
 * PC의 기존 JSON(자격판정.json) 읽기 → 값 | null(없음 · 빈 파일). 공백이 아닌 본문이 있는데 JSON 객체로 읽히지 않으면 LOCAL_JSON_CORRUPT로 던진다 —
 * 깨진 파일을 빈 장부로 보고 손으로 넣은 판정 원문을 덮지 않게(GPT GB5).
 */
function 로컬JSON(file) {
  const b = 있으면(file);
  if (!b || !b.toString('utf8').replace(/^\uFEFF/, '').trim()) return null;
  const v = JSON풀기(b);
  if (!v || typeof v !== 'object' || Array.isArray(v)) { const e = new Error('LOCAL_JSON_CORRUPT'); e.code = 'LOCAL_JSON_CORRUPT'; throw e; }
  return v;
}

const 서버기록이름 = '멈춤감시_서버.json';

/**
 * 서버에 올려 둘 신청 장부 글 → { body, sha } | null(장부가 없음). PC에만 있는 두 가지도 함께 넘긴다. 접수 준비가 끝났거나 서버가 멈춘 동안 PC가
 * 대신 알린 공모(멈춤감시.json의 접수 칸)는 서버가 다시 알리지 않고, 사람이 직접 넣은 자격 판정(by 수동)은 서버도 따른다.
 * 같은 장부면 글자까지 같아야 하므로 지금 시각은 넣지 않는다.
 */
function 장부짐(c) {
  const 장부 = 로컬JSON(path.join(c.자리.지원사업, '신청현황.json'));
  if (!Array.isArray(장부?.items) || !장부.items.length) return null;
  const 상태 = 로컬JSON(path.join(c.자리.지원사업, '멈춤감시.json'));
  const 접수 = Object.fromEntries(Object.entries(상태?.sessions || {}).filter(([k, v]) => k.startsWith('접수:') && (v?.준비끝 || v?.알린단계))
    .map(([k, { 준비끝, 알린단계, 알린단계마감, 알린때 }]) => [k.slice(3), { 준비끝, 알린단계, 알린단계마감, 알린때 }]));
  const 수동 = Object.fromEntries(Object.entries(로컬JSON(path.join(c.자리.지원사업, '자격판정.json'))?.items || {}).filter(([, v]) => v?.by === '수동'));
  const body = JSON.stringify({ schema: 'synk-contest-ledger/v1', ledger: 장부, 접수, 수동 });
  return { body, sha: sha256(Buffer.from(body)) };
}

/** 서버가 쓰는 장부와 PC 장부가 다르면 올려 둔다 → 잘 됐나. 서버가 지금 쓰는 장부의 지문은 방금 받은 알린 기록의 ledger에 있다. */
function 장부올려두기(c, 주소, 요약, 알림) {
  try {
    const 짐 = 장부짐(c);
    if (!짐 || 로컬JSON(path.join(c.자리.지원사업, 서버기록이름))?.ledger === 짐.sha) return true;
    if (c.미리보기) { 요약.신청장부 = '올려 둘 것'; return true; }
    need(원격(c, 주소, { mode: 'ledger', body: 짐.body }).sha256 === 짐.sha, 'LEDGER_MISMATCH');
    요약.신청장부 = '올려 둠';
    return true;
  } catch (e) {
    알림.push(`신청 장부를 서버에 올려 두지 못했습니다(${e?.code || String(e?.message || 'ERROR').split(/\s/)[0]}).`);
    return false;
  }
}

const 델타꼴 = /^post-perf\/delta(?:-\d{3})?\.jsonl$/;
const 채널델타꼴 = /^channel-followers\/delta(?:-\d{3})?\.jsonl$/;

/**
 * PC에 없을 때만 두는 칸(AI 답 원문) → PC 자리, 그 칸이 아니면 null. 서버는 두 겹으로 펴서 내보내므로 여기서 원래 폴더로 되돌린다.
 */
function 보존자리(rel, c) {
  let m;
  if ((m = /^site-visits-ai\/(\d{4}-\d{2}-\d{2})\/(Claude|Gemini)__([A-Za-z0-9_-]+\.txt)$/.exec(rel))) return path.join(c.자리.AI원문, m[1], m[2], m[3]);
  return null;
}

/** 수요 스캔 칸 → PC 자리(원자료 · 댓글은 원래 폴더로 되돌린다), 그 칸이 아니면 null. */
function 수요자리(rel, c) {
  let m;
  if (!(m = /^demand-scan\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(rel))) return null;
  const 방 = path.join(c.자리.수요, m[1]);
  const 원 = /^원자료__([a-z-]+\.json)$/.exec(m[2]);
  if (원) return path.join(방, '원자료', 원[1]);
  const 댓 = /^댓글__([a-z-]+)__(.+\.json)$/.exec(m[2]);
  return 댓 ? path.join(방, '댓글', 댓[1], 댓[2]) : path.join(방, m[2]);
}

function 수요스캔묶음인가(rel) {
  const m = /^demand-scan\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(rel);
  if (!m) return null;
  if (/^(?:도구인기|뜨는원본)\.(?:json|md)$/.test(m[2])) return null;
  return m[1];
}

const 스캔표식 = '.server-sync.json';
const 스캔표식판 = 'synk-ops-demand-sync/v1';
const 스캔이름 = (rel) => rel.slice('demand-scan/0000-00-00/'.length);

/** PC 그날 폴더에 있는 스캔 묶음 파일 → Map(서버 이름 → PC 자리). 없는 폴더는 빈 것으로, 그 밖의 읽기 오류는 던진다. */
function 스캔파일들(날짜, c) {
  const 방 = path.join(c.자리.수요, 날짜);
  const ls = (d) => { try { return fs.readdirSync(d).sort(); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; } };
  const out = new Map();
  const 넣기 = (이름, 자리) => {
    const rel = `demand-scan/${날짜}/${이름}`;
    if (받을칸인가(rel) && 수요스캔묶음인가(rel) && 수요자리(rel, c) === 자리) out.set(이름, 자리);
  };
  for (const f of ls(방)) 넣기(f, path.join(방, f));
  for (const f of ls(path.join(방, '원자료'))) 넣기(`원자료__${f}`, path.join(방, '원자료', f));
  for (const b of ls(path.join(방, '댓글'))) for (const f of ls(path.join(방, '댓글', b))) 넣기(`댓글__${b}__${f}`, path.join(방, '댓글', b, f));
  return out;
}

/**
 * 그날 PC 폴더 상태 → { 표식, 원표식(Buffer|null), 파일: Map(이름 → { 자리, buf, sha256 }), PC것 }.
 * PC것: 스캔 파일이 있는데 표식이 없거나, 하나라도 서버에서 받은 지문과 다르다(PC가 모으거나 고친 날).
 * 표식의 pending은 쓰다가 꺼진 회차가 두려던 지문이다 — 그것도 서버에서 온 것으로 본다.
 */
function 스캔상태(날짜, c) {
  const 원표식 = 있으면(path.join(c.자리.수요, 날짜, 스캔표식));
  const v = 원표식 ? JSON풀기(원표식) : null;
  const 표식 = v && v.schema === 스캔표식판 && v.files && typeof v.files === 'object' && !Array.isArray(v.files) ? v : null;
  const 파일 = new Map();
  for (const [이름, 자리] of 스캔파일들(날짜, c)) {
    const buf = 있으면(자리);
    if (buf) 파일.set(이름, { 자리, buf, sha256: sha256(buf) });
  }
  const PC것 = [...파일].some(([이름, f]) => !표식 || ![표식.files[이름]?.sha256, 표식.pending?.[이름]?.sha256].includes(f.sha256));
  return { 표식, 원표식, 파일, PC것 };
}

/** 그날 묶음 전체를 받을까. 한벌 = [{ rel, size, mtime }](그날 서버 스캔 파일 전부) */
function 스캔받나(한벌, 상태, 인계있나) {
  const { 표식, 파일, PC것 } = 상태;
  if (PC것) return false;
  // 서버에 인계가 없는 날은 빈 날만 받는다. 다만 인계 없이 쓰다가 꺼진 날은 마저 채운다.
  if (!인계있나 && 파일.size && !(표식.pending && !파일.has('기획인계.json'))) return false;
  if (!표식 || 표식.pending) return true;
  return !한벌.every((e) => {
    const 이름 = 스캔이름(e.rel), r = 표식.files[이름];
    return r && 파일.has(이름) && (e.mtime < r.mtime || (e.mtime === r.mtime && e.size === r.size));
  });
}

/**
 * 그날 묶음을 한 번에 둔다. 한벌 = [{ rel, buf, mtime }] → [{ rel, 자리, 할일: '둠'|'바꿈'|'그대로' }] | null(그사이 PC가 모은 날이 되었거나 이미 같다).
 * 임시 파일을 모두 써 둔 뒤 이름만 바꾼다(기획인계.json은 맨 끝). 중간에 실패하면 바꾼 것을 되돌리고, 꺼지면 표식의 pending을 보고 다음 회차가 다시 받는다.
 */
function 스캔날쓰기(날짜, 한벌, c, 인계있나) {
  const 상태 = 스캔상태(날짜, c);
  if (!스캔받나(한벌.map((f) => ({ rel: f.rel, size: f.buf.length, mtime: f.mtime })), 상태, 인계있나)) return null;
  const 일들 = 한벌.map((f) => {
    const 이름 = 스캔이름(f.rel), 앞 = 상태.파일.get(이름) || null;
    const 지문 = sha256(f.buf);
    return { ...f, 이름, 앞, 지문, 자리: 수요자리(f.rel, c), 할일: !앞 ? '둠' : 앞.sha256 === 지문 ? '그대로' : '바꿈' };
  }).sort((a, b) => (a.이름 === '기획인계.json') - (b.이름 === '기획인계.json'));
  const 결과 = 일들.map(({ rel, 자리, 할일 }) => ({ rel, 자리, 할일 }));
  if (c.미리보기) return 결과;
  const 표식자리 = path.join(c.자리.수요, 날짜, 스캔표식);
  const 표식쓰기 = (v) => 원자쓰기(표식자리, Buffer.from(JSON.stringify({ schema: 스캔표식판, ...v }, null, 1) + '\n'));
  const 새것 = Object.fromEntries(일들.map((x) => [x.이름, { sha256: x.지문, size: x.buf.length, mtime: x.mtime }]));
  // 서버 목록에서 빠진(기한이 지나 치운) 옛 파일은 PC에 남기고 지문도 이어 적는다.
  const 있던것 = Object.fromEntries([...상태.파일].map(([이름, f]) => [이름, { sha256: f.sha256, size: f.buf.length, mtime: 상태.표식.files[이름]?.mtime ?? 상태.표식.pending?.[이름]?.mtime ?? 0 }]));
  const 쓸 = 일들.filter((x) => x.할일 !== '그대로');
  const 지금지문 = (자리) => { const b = 있으면(자리); return b ? sha256(b) : null; };
  const 바꾼 = [];
  let 표식씀 = false;
  try {
    for (const x of 쓸) {
      fs.mkdirSync(path.dirname(x.자리), { recursive: true });
      x.임시 = path.join(path.dirname(x.자리), `.받기-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
      fs.writeFileSync(x.임시, x.buf, { flag: 'wx' });
    }
    if (스캔상태(날짜, c).PC것) return null;
    표식쓰기({ files: 있던것, pending: 새것 });
    표식씀 = true;
    for (const x of 쓸) {
      // 쓰는 사이에 PC가 손댄 파일은 덮지 않는다.
      if (지금지문(x.자리) !== (x.앞?.sha256 ?? null)) throw Object.assign(new Error('PC_CHANGED'), { code: 'PC_CHANGED' });
      fs.renameSync(x.임시, x.자리);
      바꾼.push(x);
    }
    for (const x of 일들) { const t = new Date(x.mtime); try { fs.utimesSync(x.자리, t, t); } catch { /* 그대로 */ } }
    표식쓰기({ files: { ...있던것, ...새것 } });
    return 결과;
  } catch (e) {
    for (const x of 바꾼.reverse()) {
      if (지금지문(x.자리) !== x.지문) continue;
      if (x.앞) 원자쓰기(x.자리, x.앞.buf); else fs.rmSync(x.자리, { force: true });
    }
    if (표식씀) { if (상태.원표식) 원자쓰기(표식자리, 상태.원표식); else fs.rmSync(표식자리, { force: true }); }
    throw e;
  } finally { for (const x of 쓸) if (x.임시) fs.rmSync(x.임시, { force: true }); }
}

/** 서버 파일 하나 → 할 일 { 자리, 할일: '둠'|'합침'|'바꿈'|'그대로'|'꼴틀림', 글?(Buffer) } */
function 계획(rel, f, c) {
  const z = c.자리;
  const buf = f.buf;
  let m;
  const 보존칸 = 보존자리(rel, c);
  if (보존칸) return { 자리: 보존칸, 할일: fs.existsSync(보존칸) ? '그대로' : '둠', 글: buf, 보존: true };
  if (rel === 'site-visits/summary.json' || rel === 'sns-health/summary.json') {
    const 자리 = rel.startsWith('site-visits') ? z.방문요약 : z.건강요약;
    const 로컬buf = 있으면(자리);
    const 할일 = 요약판정(buf, 로컬buf);
    const 글 = 할일 === '바꿈' && rel === 'site-visits/summary.json' ? 방문요약합치기(buf, 로컬buf) : buf;
    return { 자리, 할일, 글 };
  }
  if ((m = /^reaction-report\/(.+\.jsonl)$/.exec(rel))) {
    const 자리 = path.join(z.반응, m[1]);
    const r = 줄합치기(있으면(자리)?.toString('utf8'), buf.toString('utf8'));
    return { 자리, 할일: r.더함 ? '합침' : '그대로', 글: Buffer.from(r.글), 더함: r.더함 };
  }
  if ((m = /^path\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(rel))) {
    const 자리 = path.join(z.path, m[1], m[2]);
    return { 자리, 할일: fs.existsSync(자리) ? '그대로' : '둠', 글: buf, 보존: true };
  }
  if (rel === 'contest/자격판정.json') {
    const 자리 = path.join(z.지원사업, '자격판정.json');
    const r = 자격합치기(로컬JSON(자리), JSON풀기(buf));
    if (r.꼴틀림) return { 자리, 할일: '꼴틀림' };
    return { 자리, 할일: r.바뀜 ? '합침' : '그대로', 글: Buffer.from(JSON.stringify(r.값, null, 2) + '\n'), 더함: r.바뀜 };
  }
  if (rel === 'contest/공모지도.html') {
    const 자리 = path.join(z.지원사업, '공모지도.html');
    const 로컬때 = mtime(자리);
    return { 자리, 할일: 로컬때 === null || f.mtime > 로컬때 ? '바꿈' : '그대로', 글: buf, 때: f.mtime };
  }
  if (rel === 'contest/멈춤감시.json') {
    const v = JSON풀기(buf);
    if (v?.schema !== 'synk-contest-alerted/v1' || !Number.isFinite(Date.parse(v.at)) || !v.sessions || typeof v.sessions !== 'object') return { 할일: '꼴틀림' };
    const 자리 = path.join(z.지원사업, 서버기록이름);
    return { 자리, 할일: 있으면(자리)?.equals(buf) ? '그대로' : '바꿈', 글: buf };
  }
  // 스캔 묶음은 파일 하나씩 판단하지 않는다(스캔날쓰기).
  if (수요스캔묶음인가(rel)) return { 자리: null, 할일: '꼴틀림' };
  const 갱신칸 = 수요자리(rel, c) || ((m = /^opensource\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(rel)) ? path.join(z.오픈소스, m[1], m[2]) : null);
  if (갱신칸) {
    // 같은 날 다시 모은 보고는 서버 본문이 바뀐다(GPT GA7) — 본문이 다르면 최신 보고로 바꾸고, 같으면 시각만 서버에 맞춘다(다음 회차가 다시 받지 않게).
    const 자리 = 갱신칸;
    const 지금 = 있으면(자리);
    if (!지금) return { 자리, 할일: '둠', 글: buf, 때: f.mtime };
    return 지금.equals(buf) ? { 자리, 할일: '그대로', 때: f.mtime, 시각만: true } : { 자리, 할일: '바꿈', 글: buf, 때: f.mtime };
  }
  if (델타꼴.test(rel)) {
    const 자리 = z.게시장부;
    const r = 게시합침(자리, 게시장부.raw(자리), buf.toString('utf8'));
    return { 자리, 할일: r.더함 ? '합침' : '그대로', 글: Buffer.from(r.글), 더함: r.더함, 장부: true };
  }
  if (채널델타꼴.test(rel)) {
    // 깨지거나 잘린 JSON 줄이 하나라도 있으면 운영 장부에 합치지 않는다(GC5, INVALID_DELTA_JSONL).
    if (!채널델타온전(buf)) return { 할일: '꼴틀림', 코드: 'INVALID_DELTA_JSONL' };
    const 자리 = z.채널장부;
    const 로컬 = 있으면(자리)?.toString('utf8');
    const r = 글병합(로컬, 채널서버중복빼기(로컬, buf.toString('utf8')));
    return { 자리, 할일: r.더함 ? '합침' : '그대로', 글: Buffer.from(r.글), 더함: r.더함, 채널장부: true };
  }
  if (rel === 'channel-followers/채널성과.md') {
    const 자리 = z.채널서버요약;
    const 로컬때 = mtime(자리);
    return { 자리, 할일: 로컬때 === null || f.mtime > 로컬때 ? '바꿈' : '그대로', 글: buf, 때: f.mtime };
  }
  if (rel === 'post-perf/게시성과.md') {
    const 자리 = z.서버요약;
    const 로컬때 = mtime(자리);
    return { 자리, 할일: 로컬때 === null || f.mtime > 로컬때 ? '바꿈' : '그대로', 글: buf, 때: f.mtime };
  }
  return { 자리: null, 할일: '꼴틀림' };
}

/** 서버 rel → PC 자리(보관 파일 건너뛰기 판단용). */
function 보관자리(rel, c) {
  let m;
  if ((m = /^path\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(rel))) return path.join(c.자리.path, m[1], m[2]);
  if ((m = /^opensource\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(rel))) return path.join(c.자리.오픈소스, m[1], m[2]);
  return 수요자리(rel, c);
}

const 먼저 = [/^site-visits\//, /^sns-health\//, /^contest\/자격판정\.json$/, /^contest\/멈춤감시\.json$/, /^contest\/공모지도\.html$/, /^post-perf\//, /^channel-followers\//, /^reaction-report\//];

/**
 * 받을 순서와 고르기(GPT GB9): 요약 · 자격판정 · 공모지도 · 게시 성과 · 반응 리포트가 먼저, 그다음 path/ · opensource/를 최근 날짜부터.
 * PC에 같은 크기 · 같거나 더 새로운 시각으로 이미 있는 path/ · opensource/ 보관 파일은 빼고, 파일 상한 · 한 회차 예산을 넘는 것은 누락으로 적는다.
 * → { 받을: [entry], 이미: n, 누락: ['rel(까닭)'] }
 */
function 받을목록(entries, c, { 파일상한 = 기본.파일상한, 예산 = 기본.상한바이트, 파일수상한 = 기본.파일수상한 } = {}) {
  const 순위 = (rel) => { const i = 먼저.findIndex((r) => r.test(rel)); return i < 0 ? 먼저.length : i; };
  const 날 = (rel) => (/\/(\d{4}-\d{2}-\d{2})\//.exec(rel) || [])[1] || '';
  const list = entries.filter((e) => e && 받을칸인가(e.rel) && Number.isSafeInteger(e.size) && e.size >= 0)
    .sort((a, b) => 순위(a.rel) - 순위(b.rel) || (날(b.rel) < 날(a.rel) ? -1 : 날(b.rel) > 날(a.rel) ? 1 : 0) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const 서버인계날 = new Set(list.filter((e) => /^demand-scan\/(\d{4}-\d{2}-\d{2})\/기획인계\.json$/.test(e.rel)).map((e) => e.rel.slice(12, 22)));
  const 받을 = [], 누락 = [], 필요 = [];
  let 이미 = 0, 쓴 = 0;
  const 묶음 = new Map();
  for (const e of list) {
    const 날짜 = 수요스캔묶음인가(e.rel);
    if (날짜) { 묶음.set(날짜, [...(묶음.get(날짜) || []), e]); 필요.push(e); continue; }
    const 보존칸 = 보존자리(e.rel, c);
    // 이미 있으면 어차피 덮지 않으므로 크기가 달라도 다시 받지 않는다.
    if (보존칸 && fs.existsSync(보존칸)) { 이미 += 1; continue; }
    const 자리 = 보관자리(e.rel, c);
    if (자리) {
      let st = null;
      try { st = fs.statSync(자리); } catch { /* 없음 */ }
      const 때 = Number(e.mtime) || 0;
      // 뜨는원본 · 도구인기도 PC가 같은 자리에 쓸 수 있어, 받을 때 맞춘 서버 시각과 같을 때만 이미 받은 것으로 본다(크기가 같은 다른 본문을 놓치지 않게).
      const 받은때 = !!st && (수요자리(e.rel, c) ? Math.abs(st.mtimeMs - 때) < 2 : st.mtimeMs >= 때);
      if (st && st.isFile() && st.size === e.size && 받은때) { 이미 += 1; continue; }
    }
    필요.push(e);
  }
  // 스캔 묶음은 날짜째로만 받는다 — 하나라도 상한 · 예산에 걸리는 날은 아무것도 받지 않아 예산을 축내지 않는다(r2 GA5).
  for (const e of 필요) {
    const 날짜 = 수요스캔묶음인가(e.rel);
    if (날짜) {
      const 한벌 = 묶음.get(날짜);
      if (!한벌) continue;
      묶음.delete(날짜);
      let 받나;
      try { 받나 = 스캔받나(한벌, 스캔상태(날짜, c), 서버인계날.has(날짜)); } catch { for (const x of 한벌) 누락.push(`${x.rel}(LOCAL_UNREADABLE)`); continue; }
      if (!받나) { 이미 += 한벌.length; continue; }
      const 크기 = 한벌.reduce((n, x) => n + x.size, 0);
      const 까닭 = 쓴 + 크기 > 예산 ? 'BUDGET' : 받을.length + 한벌.length > 파일수상한 ? 'COUNT' : 'DAY_INCOMPLETE';
      if (까닭 !== 'DAY_INCOMPLETE' || 한벌.some((x) => x.size > 파일상한)) {
        for (const x of 한벌) 누락.push(`${x.rel}(${x.size > 파일상한 ? 'TOO_LARGE' : 까닭})`);
        continue;
      }
      쓴 += 크기;
      받을.push(...한벌);
      continue;
    }
    if (e.size > 파일상한) { 누락.push(`${e.rel}(TOO_LARGE)`); continue; }
    if (쓴 + e.size > 예산) { 누락.push(`${e.rel}(BUDGET)`); continue; }
    // 서버는 한 번에 파일수상한(2000)개까지만 읽는다 — 넘는 것은 처음부터 누락으로 적는다(GPT GC13).
    if (받을.length >= 파일수상한) { 누락.push(`${e.rel}(COUNT)`); continue; }
    쓴 += e.size;
    받을.push(e);
  }
  return { 받을, 이미, 누락 };
}

/** contest-eligibility.cjs 자격확인()과 같은 잠금(<지원사업>/자격판정.lock, { pid, at }, 60분 넘으면 낡음). → 풀기 | null */
function 자격잠금(folder, 지금 = Date.now()) {
  const 잠금 = path.join(folder, '자격판정.lock');
  fs.mkdirSync(folder, { recursive: true });
  const body = JSON.stringify({ pid: process.pid, at: new Date(지금).toISOString(), startedAt: new Date(지금).toISOString(), by: '서버자동화 받기' });
  const take = () => { try { fs.writeFileSync(잠금, body, { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; } };
  let held = take();
  if (!held) {
    let at = 0;
    try { at = Date.parse(JSON.parse(fs.readFileSync(잠금, 'utf8')).at) || 0; } catch { at = 0; }
    // 막 만든(본문 쓰기 전) 잠금은 mtime으로 본다
    if (!at) { try { at = fs.statSync(잠금).mtimeMs; } catch { at = 0; } }
    if (지금 - at < 60 * 60_000) return null;
    try { fs.rmSync(잠금, { force: true }); held = take(); } catch { held = false; }
  }
  if (!held) return null;
  return () => { try { if (fs.readFileSync(잠금, 'utf8') === body) fs.rmSync(잠금, { force: true }); } catch { /* 이미 없음 */ } };
}

/** 자격판정 쓰기: 잠금 안에서 PC 파일을 다시 읽어 합친 뒤 원자적으로 바꾼다(그사이 저장한 by: 수동 판정을 덮지 않게, GPT GB7). → '합침'|'그대로'|'잠김'|'꼴틀림'
 * PC 파일이 깨져 있으면 LOCAL_JSON_CORRUPT로 던지고 바꾸지 않는다(GPT GB5). */
function 자격쓰기(자리, 서버buf) {
  const 풀기 = 자격잠금(path.dirname(자리));
  if (!풀기) return '잠김';
  try {
    const r = 자격합치기(로컬JSON(자리), JSON풀기(서버buf));
    if (r.꼴틀림) return '꼴틀림';
    if (!r.바뀜) return '그대로';
    원자쓰기(자리, Buffer.from(JSON.stringify(r.값, null, 2) + '\n'));
    return '합침';
  } finally { 풀기(); }
}

/** 게시성과.js와 같은 잠금(output/게시성과/잠금 — OS가 쥐고 OS가 푼다, lib/게시성과잠금.js). → { token, fd, 풀기 } | null(남이 쥠) */
function 게시잠금잡기(file) {
  return require('../lib/게시성과잠금.js').잡기(file, { 누가: '받기' });
}

/** 게시잠금잡기의 풀기만 → 풀기 | null */
function 게시잠금(file) {
  const 잠금 = 게시잠금잡기(file);
  return 잠금 ? () => 잠금.풀기() : null;
}

// 병합 직후 거부되는 약속도 즉시 관찰하고, 받기가 끝나기 전에 결과를 한 번만 집계한다.
const 대기포집 = [];
function 보상포집예약({ 기존글, 글 }) {
  const { 최신보상판정, 성과보상포집 } = require('../게시성과.js');
  const 기존 = 최신보상판정(줄들(기존글));
  const seen = new Set(), jobs = [];
  for (const [post, { at, line, text }] of 최신보상판정(줄들(글))) {
    const prev = 기존.get(post);
    if (prev && (at < prev.at || (at === prev.at && text === prev.text))) continue;
    try { jobs.push(성과보상포집(line, {}, seen)); }
    catch (err) { jobs.push(Promise.reject(err)); }
  }
  if (jobs.length) 대기포집.push(Promise.allSettled(jobs));
}

async function 포집마무리() {
  const counts = { failed: 0, skipped: 0, rejected: 0 };
  for (const batch of 대기포집.splice(0)) {
    for (const result of await batch) {
      if (result.status === 'rejected') counts.rejected++;
      else if (result.value?.skipped) counts.skipped++;
      else if (!result.value?.ok) counts.failed++;
    }
  }
  try { await require('../lib/고유학습포집.js').flushLearningCaptures(); }
  catch { counts.rejected++; }
  if (counts.failed || counts.skipped || counts.rejected) {
    console.warn(`게시 성과 보상 백필 확인 필요. 실패 ${counts.failed}건, 건너뜀 ${counts.skipped}건, 거부 ${counts.rejected}건`);
  }
  return counts;
}

/**
 * 장부 쓰기: 게시성과.js 잠금 안에서 다시 읽어 합친다(줄끝은 기존 파일을 따른다). → { 할일: '합침'|'그대로'|'잠김', 더함 }
 * 장부를 바꾸기 「직전에」 post-perf-pending.json에 요약 · 올리기 남음을 먼저 원자 기록한다(GPT GB4) — 장부 교체 직후 멈춰도 다음 회차가 잇는다.
 */
function 장부쓰기(c, 서버buf) {
  const 풀기 = 게시잠금(c.자리.게시잠금);
  if (!풀기) return { 할일: '잠김', 더함: 0 };
  let r;
  try {
    const 기존 = 있으면(c.자리.게시장부)?.toString('utf8') || '';
    r = 게시합침(c.자리.게시장부, 기존, 서버buf.toString('utf8'));
    if (!r.더함) return { 할일: '그대로', 더함: 0 };
    const 글 = 기존.includes('\r\n') ? r.글.replace(/\n/g, '\r\n') : r.글;
    const file = c.자리.게시대기, saved = 있으면(file), 앞 = 대기읽기(file);
    const pending = { summaryPending: true, pushPending: true, at: new Date().toISOString(), lines: (Number(앞?.lines) || 0) + r.더함 };
    const body = Buffer.from(JSON.stringify(pending, null, 1) + '\n');
    원자쓰기(file, body);
    try {
      게시장부.write(c.자리.게시장부, 글, 기존);
    } catch (err) {
      // 교체 전 실패면 원래 대기를 복원한다. 강제 종료 시에는 먼저 쓴 대기가 남아 다음 회차가 복구한다.
      if (있으면(file)?.equals(body) && (err.code === 'PERF_CONFLICT' || 게시장부.raw(c.자리.게시장부) === 기존)) {
        if (saved) 원자쓰기(file, saved);
        else fs.rmSync(file, { force: true });
      }
      throw err;
    }
  } finally { 풀기(); }
  // 잠금 안에서 교체한 두 판만 비교한다. 포집 오류로 장부나 대기 표시를 되돌리지 않는다.
  try { 보상포집예약(r); }
  catch { console.warn('게시 성과 보상 백필 확인 필요. 포집 준비 실패 1건'); }
  return { 할일: '합침', 더함: r.더함 };
}

/**
 * 채널 장부 쓰기: 받기 잠금 안에서 다시 읽어 합친다(줄끝은 기존 파일을 따른다). → { 할일: '합침'|'그대로', 더함 }
 * 장부를 바꾸기 「직전에」 channel-followers-pending.json에 요약 · 올리기 남음을 먼저 원자 기록한다(post-perf GB4와 같다).
 */
function 채널장부쓰기(c, 서버buf) {
  if (!채널델타온전(서버buf)) return { 할일: '꼴틀림', 더함: 0, 코드: 'INVALID_DELTA_JSONL' };
  // 채널성과.js와 같은 잠금(<작업본>/output/채널성과/잠금, GA2 · GB1) 안에서 장부를 다시 읽어 합친다 — 계획() 뒤에 --적기가 더한 줄도 지킨다.
  // 요약 다시 만들기(채널성과.js --요약)는 같은 잠금을 스스로 잡으므로 여기서 푼 뒤에 부른다(채널남은일).
  let 풀기;
  try { 풀기 = c.채널잠금(); } catch (e) { if (e && e.code === 'CHANNEL_LEDGER_LOCKED') return { 할일: '잠김', 더함: 0 }; throw e; }
  try {
    const 기존 = 있으면(c.자리.채널장부)?.toString('utf8') || '';
    const r = 글병합(기존, 채널서버중복빼기(기존, 서버buf.toString('utf8')));
    if (!r.더함) return { 할일: '그대로', 더함: 0 };
    const 글 = 기존.includes('\r\n') ? r.글.replace(/\n/g, '\r\n') : r.글;
    const 앞 = 대기읽기(c.자리.채널대기);
    대기쓰기(c.자리.채널대기, { summaryPending: true, pushPending: true, at: new Date().toISOString(), lines: (Number(앞?.lines) || 0) + r.더함 });
    원자쓰기(c.자리.채널장부, Buffer.from(글));
    return { 할일: '합침', 더함: r.더함 };
  } finally { 풀기(); }
}

/**
 * 서버 channel-followers/delta*.jsonl의 비어 있지 않은 모든 줄이 JSON 객체인가(GC5). 잘린 전송이나 깨진 줄이 하나라도 있으면 false —
 * 채널서버중복빼기는 JSON이 아닌 줄을 그대로 넘기므로, 여기서 먼저 막지 않으면 깨진 줄이 운영 채널성과.jsonl에 들어간다.
 */
function 채널델타온전(buf) {
  const 글 = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf ?? '');
  for (const l of 글.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    let v;
    try { v = JSON.parse(l); } catch { return false; }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  }
  return true;
}

/**
 * 회사 서버 값(source: company-server)은 계정 · 잰 날마다 한 줄이다(채널성과.js unseenServerEntries와 같은 기준, GB6).
 * PC와 서버가 같은 날 각자 재면 at만 달라 글자 비교로는 겹침이 안 걸리므로, 로컬 장부(또는 delta 앞줄)에 같은 계정 · 같은 날 서버 줄이 있으면 뺀다.
 * 다른 출처 줄과 JSON이 아닌 줄은 그대로 넘긴다. → 걸러 낸 delta 글
 */
function 채널서버중복빼기(로컬글, 서버글) {
  const 키 = (l) => {
    let v; try { v = JSON.parse(l); } catch { return null; }
    return v && v.kind === 'account' && v.source === 'company-server' && typeof v.account === 'string' && typeof v.date === 'string' ? `${v.account}|${v.date}` : null;
  };
  const 본 = new Set(String(로컬글 || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(키).filter(Boolean));
  const 남김 = String(서버글 || '').split(/\r?\n/).filter((l) => {
    const k = l.trim() ? 키(l.trim()) : null;
    if (!k) return true;
    if (본.has(k)) return false;
    본.add(k);
    return true;
  });
  return 남김.join('\n');
}

/** 공용 작업본에서 node tools/채널성과.js --요약 --안올림 --저장소 <작업본> → { ok, error } (올리기는 받기가 장부올리기로 한다) */
function 채널성과요약(root) {
  const tool = [path.join(root, 'tools', '채널성과.js'), path.join(저장소, 'tools', '채널성과.js')].find((f) => fs.existsSync(f));
  if (!tool) return { ok: false, error: 'TOOL_MISSING' };
  const r = spawnSync(process.execPath, [tool, '--요약', '--안올림', '--저장소', root], { cwd: root, encoding: 'utf8', timeout: 180000, windowsHide: true, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, SYNK_CHANNEL_NO_PUSH: '1' } });
  return r.status === 0 ? { ok: true } : { ok: false, error: `EXIT_${r.status ?? 'SPAWN'}` };
}

/**
 * 공용 작업본에서 node tools/게시성과.js --요약 --실행 --안따라감 --저장소 <작업본> → { ok, error }
 * 도구는 이 받기와 같은 판(운영 사본 — origin을 따라간다)을 먼저 쓴다(12-12 — 공용 작업본의 도구는 남의 미커밋이나 옛 판일 수 있다).
 * 바탕은 받기가 맞추므로 따라가기를 건너뛴다(--안따라감 — 따라가기까지 하면 180초 한도를 넘겼다). 잠금으로 건너뛰면(종료 75) LOCKED.
 * 잠금: 받기가 쥔 게시 성과 잠금 — 그 손잡이를 stdio 3으로 넘기고 SYNK_POST_PERF_LOCK=3을 줘 자식이 그 잠금을 이어 쓴다(풀기는 받기가 한다,
 * 12-12 GPT GA6 · 12-13 OS 잠금). 넘긴 손잡이는 자식이 끝날 때까지 잠금을 지킨다. 손잡이가 다른 자식에게 새지 않게 spawnSync만 쓴다.
 */
function 게시성과요약(root, { 잠금 = null } = {}) {
  const 같은판 = path.join(저장소, 'tools', '게시성과.js');
  const tool = [같은판, path.join(root, 'tools', '게시성과.js')].find((f) => fs.existsSync(f));
  if (!tool) return { ok: false, error: 'TOOL_MISSING' };
  const { env, stdio } = require('../lib/게시성과잠금.js').물려줄설정(잠금);
  const r = spawnSync(process.execPath, [tool, '--요약', '--실행', ...(tool === 같은판 ? ['--안따라감'] : []), '--저장소', root], { cwd: root, encoding: 'utf8', timeout: 300000, windowsHide: true, maxBuffer: 8 * 1024 * 1024, env, stdio });
  if (r.status === 75) return { ok: false, error: 'LOCKED' };
  return r.status === 0 ? { ok: true } : { ok: false, error: `EXIT_${r.status ?? (r.error && r.error.code === 'ETIMEDOUT' ? 'TIMEOUT' : 'SPAWN')}` };
}

/**
 * 공용 작업본의 생성물 바탕을 origin 판으로(lib/git-publish-core.cjs 생성물바탕맞추기). 공용 작업본이 아니거나 origin이 없으면 맞출 판이 없다(해당 없음).
 * 시험은 설정의 바탕맞추기를 바꿔 끼운다.
 */
function 생성물바탕맞추기(root, 경로들, 지킬것) {
  const 없음 = { 결과: '해당 없음', 바꿈: [], 건너뜀: [] };
  if (!require('../lib/장부올리기.js').공용작업본인가(root)) return 없음;
  const 원격 = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  // origin 주소를 못 읽었으면(시간 초과 · 실행 실패) 맞출 판이 없는 것과 다르다 — 해당 없음으로 넘기지 않고 실패로 멈춘다(12-12 GPT GA11)
  if (원격.error || 원격.status === null) return { 결과: '실패', 바꿈: [], 건너뜀: [], 이유: `origin 주소를 읽지 못했다(${원격.error?.code || 원격.signal || '끊김'})` };
  if (원격.status !== 0) return 없음;
  const r = require('../lib/git-publish-core.cjs').생성물바탕맞추기({ 저장소: root, 경로들, 지킬것 });
  // origin 판으로 되돌린 실사 학습 한 장은 도구 몫으로 적는다 — 공용 작업본 HEAD가 origin보다 뒤여도 바로 다시 만들 수 있게(그 판은 origin에 있다)
  if (r.바꿈.includes(실사학습경로)) try { require('../lib/실사학습상태.js').마지막쓰기기록(root, 실사학습경로); } catch { /* 다음 따라가기 뒤 다시 만든다 */ }
  return r;
}

/** 남은 게시 성과 일 표시 읽기. 없으면 null, 깨졌으면 둘 다 남은 것으로 본다(읽기 권한 오류 등은 던진다). */
function 대기읽기(file) {
  const b = 있으면(file);
  if (!b) return null;
  const v = JSON풀기(b);
  if (!v || typeof v !== 'object') return { summaryPending: true, pushPending: true };
  return { ...v, summaryPending: v.summaryPending !== false, pushPending: v.pushPending !== false };
}

const 대기쓰기 = (file, v) => 원자쓰기(file, Buffer.from(JSON.stringify(v, null, 1) + '\n'));

/**
 * 장부에 서버 줄을 쓴 뒤의 요약 다시 만들기 · origin 올리기를 끝까지 한다(GPT GC10).
 * 장부를 쓴 직후 post-perf-pending.json에 { summaryPending, pushPending }을 적어 두므로, 이번 회차에 요약이나 올리기가 실패해도
 * 다음 회차가 새 줄이 없어도(장부더함 0) 남은 단계를 다시 한다. 요약이 되면 summaryPending: false, 올리기가 되면 표시를 지운다.
 * → 남은 일 없이 끝났나(true) · 실패가 남았나(false)
 */
async function 남은일(c, 요약, 알림, 장부더함) {
  return 대기잇기(c, 요약, 알림, 장부더함, {
    file: c.자리.게시대기, 요약다시: c.요약다시, 요약칸: '게시성과요약', 올리기칸: '장부올리기', 이름: '게시 성과',
    경로들: () => [...게시장부.paths(c.작업본), 게시성과경로들[1], ...(실사학습도구변경인가(c.작업본) ? [실사학습경로] : [])],
    메시지: (n) => `chore(게시 성과): 서버 판정 ${n}줄 받음(서버자동화 받기)`,
    // 12-12 — 장부부터 올리고, 생성물(요약 · 실사 학습)은 origin 판 위에서 다시 만든다. 실사 학습은 도구가 쓴 그대로일 때만 바꾼다(사람 손 변경은 지킨다).
    장부경로: 게시성과경로들[0], 장부파일들: () => 게시장부.paths(c.작업본), 바탕칸: '생성물바탕',
    바탕맞추기: () => c.바탕맞추기(c.작업본, [게시성과경로들[1], 실사학습경로], (p) => p === 실사학습경로 && !실사학습도구판인가(c.작업본)),
    // 바탕 맞추기부터 요약 다시 만들기까지 게시성과.js와 같은 잠금 하나를 쥔다 — 다른 판정 실행이 요약 · 실사 학습을 쓰는 동안 그 파일을
    // origin 판으로 바꾸지 않고(GPT GA1 · 카본 A1), 바꾼 뒤 풀었다가 남에게 잠금을 넘겨 요약을 못 만든 채 끝나지 않게(GPT GA6)
    생성물잠금: () => 게시잠금잡기(c.자리.게시잠금),
  });
}

/** 실사 학습 한 장이 도구가 마지막으로 쓴 그대로인가(사람이 고쳤으면 false — 바탕을 맞추지 않고 지킨다). 못 읽으면 false */
function 실사학습도구판인가(작업본) {
  try { return require('../lib/실사학습상태.js').도구가쓴그대로인가(작업본, 실사학습경로) === true; } catch { return false; }
}

// 12-07 v2 확인 검수 GC5 · CA6 · CC7 — 게시성과.js --요약 --실행(PC)이 PULSE_실사학습.json을 다시 만들면 그 변경도 함께 올린다.
// 도구가 마지막으로 쓴 바이트(.tmp/실사학습_마지막쓰기.json의 sha256)와 지금 파일이 같고 HEAD와 다를 때만 넣는다 — 사람 손 변경 · 변경 없음이면
// 예전 두 경로 그대로다. 상태를 못 읽거나 git을 못 부르면 넣지 않는다(예외를 던지지 않는다).
const 게시성과경로들 = Object.freeze(['docs/_ops/게시성과.jsonl', 'docs/마케팅/게시성과.md']);
const 실사학습경로 = 'docs/마케팅/제작양식/PULSE_실사학습.json';
function 실사학습도구변경인가(작업본) {
  try {
    if (!require('../lib/실사학습상태.js').도구가쓴그대로인가(작업본, 실사학습경로)) return false;
    const st = spawnSync('git', ['status', '--porcelain', '--', 실사학습경로], { cwd: 작업본, encoding: 'utf8', windowsHide: true, timeout: 30000 });
    return st.status === 0 && Boolean(String(st.stdout || '').trim());
  } catch { return false; }
}

/** 채널 팔로워(channel-followers)의 남은 요약 · 올리기. 남은일과 같은 틀이고 표시는 channel-followers-pending.json이다. */
async function 채널남은일(c, 요약, 알림, 장부더함) {
  return 대기잇기(c, 요약, 알림, 장부더함, {
    file: c.자리.채널대기, 요약다시: c.채널요약다시, 요약칸: '채널성과요약', 올리기칸: '채널장부올리기', 이름: '채널 성과',
    경로들: ['docs/_ops/채널성과.jsonl', 'docs/마케팅/채널성과.md'], 메시지: (n) => `chore(장부): 채널 성과 — 서버 재기 ${n}줄 받음(서버자동화 받기)`,
  });
}

async function 대기잇기(c, 요약, 알림, 장부더함, o) {
  const file = o.file;
  let v = 대기읽기(file);
  if (!v) return true;
  const 메시지 = o.메시지(장부더함 || Number(v.lines) || 0);
  const 올려보기 = async (경로들) => {
    let u;
    try { u = await c.올리기(c.작업본, 경로들, 메시지); } catch (e) { u = { 결과: '실패', 이유: String(e?.message || '').split(/\s/)[0] }; }
    const 결과 = u?.결과 || '모름';
    const 됨 = ['올림', '올릴 것 없음'].includes(결과);
    요약[o.올리기칸] = 됨 ? 결과 : `${결과 === '실패' ? '실패' : 결과}${u?.이유 ? `(${String(u.이유).slice(0, 80)})` : ''}`;
    return 됨;
  };
  // ② 생성물 바탕을 origin 판으로(12-12) — 옛 바탕 위에서 만든 생성물은 합치지 않고 origin 판으로 되돌린 뒤 ③에서 다시 만든다.
  //   게시 성과는 장부부터 생성물 올리기까지 게시성과.js와 같은 잠금 하나를 쥐고, ③의 자식(게시성과.js)은 그 잠금을 이어 쓴다(12-12 GPT GA6 — 사이에 풀면
  //   다른 판정 실행이 잡아 자식이 75로 끝나고, origin 판으로 바꾼 생성물만 남았다).
  const 바탕할일 = v.pushPending && typeof o.바탕맞추기 === 'function';
  let 잠금 = null;
  if ((바탕할일 || v.summaryPending) && typeof o.생성물잠금 === 'function') {
    잠금 = o.생성물잠금();
    if (!잠금) {
      const 까닭 = '다른 판정 실행이 게시 성과 잠금을 쥐고 있다';
      if (바탕할일) {
        요약[o.바탕칸] = `바쁨(${까닭})`;
        알림.push(`${o.이름} 생성물의 바탕을 origin 판으로 맞추지 못했습니다(${요약[o.바탕칸]}) — 남은 단계는 다음 회차에 다시 합니다.`);
      } else {
        요약[o.요약칸] = `못 만듦(잠김 — ${까닭})`;
        알림.push(`${o.이름} 요약을 다시 만들지 못했습니다(잠김 — ${까닭}) — 다음 회차에 다시 합니다.`);
      }
      return false;
    }
  }
  try {
    // ① 장부 먼저(12-12) — 잠금 안에서 참조와 조각을 함께 올린다. 생성물이 옛 바탕 때문에 막혀도 장부까지 묶여 멈추지 않게 따로 올린다
    //   (12-08 ~ 12-12 요약 하나가 막혀 장부 900여 줄이 공용 작업본에만 남았다). 새 줄을 쓰면 장부쓰기가 표시를 새로 적어 다시 올린다.
    if (v.pushPending && o.장부경로 && !v.ledgerPushed) {
      if (!(await 올려보기(o.장부파일들?.() || [o.장부경로]))) {
        알림.push(`${o.이름} 장부를 origin에 올리지 못했습니다(${요약[o.올리기칸]}) — 다음 회차에 다시 올립니다.`);
        return false;
      }
      // 올린 장부로 요약을 다시 만든다 — 옛 판이 잠김을 「다시 만듦」으로 적고 남긴 표시({ summaryPending: false, pushPending: true })도
      // 바탕이 이미 origin 판이라 ②가 바꾼 것이 없더라도 요약을 다시 만들게 한다(12-12 GPT GA4).
      v = { ...v, ledgerPushed: true, ledgerPushedAt: new Date().toISOString(), summaryPending: true };
      대기쓰기(file, v);
    }
    if (바탕할일) {
      let r;
      try { r = o.바탕맞추기(); } catch (e) { r = { 결과: '실패', 이유: String(e?.message || e).split('\n')[0].slice(0, 120) }; }
      const 바꿈 = Array.isArray(r?.바꿈) ? r.바꿈 : [];
      요약[o.바탕칸] = `${r?.결과 || '모름'}${바꿈.length ? `(${바꿈.join(', ')})` : ''}${r?.이유 ? `(${r.이유})` : ''}`;
      if (['실패', '바쁨'].includes(r?.결과)) {
        알림.push(`${o.이름} 생성물의 바탕을 origin 판으로 맞추지 못했습니다(${요약[o.바탕칸]}) — 장부는 올렸고, 생성물은 다음 회차에 다시 만듭니다.`);
        return false;
      }
      if (바꿈.length && !v.summaryPending) { v = { ...v, summaryPending: true }; 대기쓰기(file, v); }
    }
    if (v.summaryPending) {
      const r = o.요약다시(c.작업본, { 잠금 });
      요약[o.요약칸] = r.ok ? '다시 만듦' : `못 만듦(${r.error === 'LOCKED' ? '잠김 — 다른 판정 실행이 쥐고 있다' : r.error || '까닭 모름'})`;
      if (!r.ok) { 알림.push(`${o.이름} 요약을 다시 만들지 못했습니다(${요약[o.요약칸].replace(/^못 만듦\(|\)$/g, '')}) — 다음 회차에 다시 합니다.`); return false; }
      v = { ...v, summaryPending: false, summaryAt: new Date().toISOString() };
      대기쓰기(file, v);
    }
    if (v.pushPending) {
      // PC 「SYNK 게시 성과 판정」 예약이 하던 올리기를 대신한다: 그 경로만 origin에 올린다(서버 extra.jsonl은 origin에 들어간 줄만 걷는다).
      if (!(await 올려보기(typeof o.경로들 === 'function' ? o.경로들() : o.경로들))) {
        알림.push(`${o.이름} ${v.ledgerPushed ? '요약' : '장부 · 요약'}을 origin에 올리지 못했습니다(${요약[o.올리기칸]}) — 다음 회차에 다시 올립니다.`);
        return false;
      }
    }
    fs.rmSync(file, { force: true });
    return true;
  } finally { 잠금?.풀기(); }
}

/** 받기 한 번 → { 코드, 요약, 알림 }. 옵션은 시험이 바꿔 끼운다(작업본 · 집 · 로컬 · 지원사업 · 읽기 · 주소 · 미리보기 · 잠금). */
async function 받기(옵션 = {}) {
  const c = 설정(옵션);
  const 요약 = { 미리보기: c.미리보기, 바꿈: [], 그대로: 0, 꼴틀림: [], 미룸: [], 누락: [], 실패: [] };
  const 알림 = [];
  const 끝 = (코드) => ({ 코드, 요약, 알림 });
  let 풀기 = null;
  if (!c.미리보기) {
    fs.mkdirSync(path.dirname(c.잠금), { recursive: true });
    풀기 = acquireLock(c.잠금);
    if (!풀기) { 알림.push('다른 받기가 돌고 있어 이번에는 받지 않았습니다.'); return 끝(1); }
  }
  try {
    const 받음 = await 받기본체(c, 요약, 알림);
    // 알린 기록을 내보내는 서버만 장부를 받는다(그 앞 판에는 받는 갈래가 없다).
    const 장부다함 = !받음.장부받는서버 || 장부올려두기(c, 받음.주소, 요약, 알림);
    // 서버에 붙지 못했거나 받을 것이 없어도, 앞 회차에 남은 요약 · 올리기는 이어서 한다(GPT GC10).
    if (c.미리보기) {
      if (대기읽기(c.자리.게시대기)) 요약.남은게시일 = '있음(미리 보기라 하지 않음)';
      if (대기읽기(c.자리.채널대기)) 요약.남은채널일 = '있음(미리 보기라 하지 않음)';
      return 끝(받음.코드);
    }
    const 다함 = await 남은일(c, 요약, 알림, 받음.장부더함);
    // 게시 성과 쪽이 실패해도 채널 쪽 남은 일은 따로 잇는다(서로 다른 장부).
    const 채널다함 = await 채널남은일(c, 요약, 알림, 받음.채널더함);
    return 끝(Math.max(받음.코드, 다함 && 채널다함 && 장부다함 ? 0 : 1));
  } finally {
    if (풀기) 풀기();
    if (대기포집.length) await 포집마무리();
  }
}

/** 받기의 본체: 목록 → 고르기 → 본문 → 자리마다 쓰기. → { 코드, 장부더함, 채널더함, 주소, 장부받는서버 } */
async function 받기본체(c, 요약, 알림) {
  let 채널더함 = 0;
  let 주소 = null, 장부받는서버 = false;
  const 끝 = (코드, 장부더함 = 0) => ({ 코드, 장부더함, 채널더함, 주소, 장부받는서버 });
  if (!c.읽기) {
    try { 주소 = await c.주소(); need(/^\d{1,3}(\.\d{1,3}){3}$/.test(String(주소)), 'ADDRESS_INVALID', true); }
    catch (e) { 알림.push(`자동화 노드 주소를 읽지 못했습니다(${String(e.message || '').split(/\s/)[0]}).`); return 끝(2); }
  }
  let 목록;
  try { 목록 = 원격(c, 주소, { mode: 'list' }); } catch (e) {
    if (!(e instanceof 받기오류)) throw e;
    알림.push(e.연결 ? `자동화 노드에 붙지 못했습니다(${e.message}).` : `서버 자동화 내보내기를 읽지 못했습니다(${e.message}).`);
    return 끝(e.연결 ? 2 : 1);
  }
  if (!목록.present) { 요약.없음 = true; return 끝(0); }
  장부받는서버 = (목록.entries || []).some((e) => e?.rel === 'contest/멈춤감시.json');
  const 고름 = 받을목록(목록.entries || [], c);
  요약.이미받음 = 고름.이미;
  요약.누락 = [...고름.누락];
  if (!고름.받을.length) {
    if (요약.누락.length) { 알림.push(`이번 회차에 받지 못한 파일 ${요약.누락.length}개(다음 회차에 이어 받음): ${요약.누락.join(', ')}`); return 끝(1); }
    return 끝(0);
  }
  let 본문;
  try { 본문 = 원격(c, 주소, { mode: 'read', rels: 고름.받을.map((e) => e.rel), fileLimit: 기본.파일상한, cap: 기본.상한바이트, maxFiles: 기본.파일수상한 }); } catch (e) {
    if (!(e instanceof 받기오류)) throw e;
    알림.push(`자동화 노드에서 본문을 읽지 못했습니다(${e.message}).`);
    return 끝(e.연결 ? 2 : 1);
  }
  // 요청한 경로가 응답에 모두 왔는지 대조한다 — 서버 상한 · 그 밖의 까닭으로 빠진 것은 누락으로 적고 1로 끝낸다(GPT GC13).
  const 온 = new Set((Array.isArray(본문.files) ? 본문.files : []).map((f) => f && f.rel).filter((x) => typeof x === 'string'));
  for (const e of 고름.받을) if (!온.has(e.rel)) 요약.누락.push(`${e.rel}(NOT_RETURNED)`);
  const 서버인계날 = new Set((목록.entries || []).filter((e) => /^demand-scan\/(\d{4}-\d{2}-\d{2})\/기획인계\.json$/.test(e?.rel)).map((e) => e.rel.slice(12, 22)));
  // 스캔 묶음은 그날 요청한 것이 하나도 빠짐없이 온전히 왔을 때만 둔다(새 인계와 옛 원자료가 섞이지 않게, r2 GA5).
  // 목록을 본 뒤 서버가 같은 날을 다시 내보냈으면(크기 · 시각이 다름) 두 회차가 섞이므로 그날은 다음 회차로 미룬다.
  const 요청 = new Map(고름.받을.map((e) => [e.rel, e]));
  const 온전한가 = (f, buf) => buf.length === f.size && sha256(buf) === f.sha256
    && (!수요스캔묶음인가(f.rel) || (요청.get(f.rel)?.size === f.size && 요청.get(f.rel)?.mtime === f.mtime));
  const 온전 = new Set((본문.files || []).filter((f) => f && !f.error && 온전한가(f, Buffer.from(String(f.body || ''), 'base64'))).map((f) => f.rel));
  const 보류날 = new Set(고름.받을.filter((e) => !온전.has(e.rel)).map((e) => 수요스캔묶음인가(e.rel)).filter(Boolean));
  const 스캔날들 = new Map();
  let 장부더함 = 0;
  for (const f of 본문.files || []) {
    if (!f || !받을칸인가(f.rel) || f.error) {
      if (f?.error && (f.error === 'TOO_LARGE' || 수요스캔묶음인가(f.rel))) 요약.누락.push(`${f.rel}(${f.error})`);
      else if (f?.error && f.error !== 'GONE') 요약.꼴틀림.push(`${f.rel}(${f.error})`);
      continue;
    }
    const buf = Buffer.from(String(f.body || ''), 'base64');
    const 스캔날 = 수요스캔묶음인가(f.rel);
    if (!온전한가(f, buf)) { (스캔날 ? 요약.누락 : 요약.꼴틀림).push(`${f.rel}(CHANGED)`); continue; }
    if (보류날.has(스캔날)) { 요약.누락.push(`${f.rel}(DAY_INCOMPLETE)`); continue; }
    if (스캔날) { 스캔날들.set(스캔날, (스캔날들.get(스캔날) || new Map()).set(f.rel, { rel: f.rel, buf, mtime: f.mtime })); continue; }
    try {
      const p = 계획(f.rel, { buf, mtime: f.mtime }, c);
      if (p.할일 === '꼴틀림') { 요약.꼴틀림.push(`${f.rel}(${p.코드 || 'SHAPE'})`); continue; }
      if (p.할일 === '그대로') {
        요약.그대로 += 1;
        if (p.시각만 && !c.미리보기 && p.때) { const t = new Date(p.때); try { fs.utimesSync(p.자리, t, t); } catch { /* 그대로 */ } }
        continue;
      }
      if (c.미리보기) { 요약.바꿈.push({ rel: f.rel, 자리: p.자리, 할일: p.할일, ...(p.더함 ? { 더함: p.더함 } : {}) }); continue; }
      if (f.rel === 'contest/자격판정.json') {
        const 됨 = 자격쓰기(p.자리, buf);
        if (됨 === '잠김') { 요약.미룸.push(`${f.rel}(자격 확인이 돌고 있음)`); continue; }
        if (됨 === '꼴틀림') { 요약.꼴틀림.push(`${f.rel}(SHAPE)`); continue; }
        if (됨 === '그대로') { 요약.그대로 += 1; continue; }
        요약.바꿈.push({ rel: f.rel, 자리: p.자리, 할일: '합침' });
        continue;
      }
      if (p.장부) {
        const 됨 = 장부쓰기(c, buf);
        if (됨.할일 === '잠김') { 요약.미룸.push(`${f.rel}(게시 성과 판정이 돌고 있음)`); continue; }
        if (됨.할일 === '그대로') { 요약.그대로 += 1; continue; }
        // 남은 일 표시는 장부쓰기가 장부를 바꾸기 직전에 이미 적었다(GPT GB4 · GC10).
        장부더함 += 됨.더함;
        요약.바꿈.push({ rel: f.rel, 자리: p.자리, 할일: '합침', 더함: 됨.더함 });
        continue;
      }
      if (p.채널장부) {
        const 됨 = 채널장부쓰기(c, buf);
        if (됨.할일 === '꼴틀림') { 요약.꼴틀림.push(`${f.rel}(${됨.코드 || 'SHAPE'})`); continue; }
        if (됨.할일 === '잠김') { 요약.미룸.push(`${f.rel}(채널 성과 쓰기가 돌고 있음)`); continue; }
        if (됨.할일 === '그대로') { 요약.그대로 += 1; continue; }
        채널더함 += 됨.더함;
        요약.바꿈.push({ rel: f.rel, 자리: p.자리, 할일: '합침', 더함: 됨.더함 });
        continue;
      }
      if (p.보존) {
        // 계획 뒤에 PC가 같은 자리에 만든 파일은 덮지 않는다(GPT GB6).
        if (!보존쓰기(p.자리, p.글)) { 요약.그대로 += 1; continue; }
        요약.바꿈.push({ rel: f.rel, 자리: p.자리, 할일: p.할일 });
      } else {
        요약.바꿈.push({ rel: f.rel, 자리: p.자리, 할일: p.할일, ...(p.더함 ? { 더함: p.더함 } : {}) });
        원자쓰기(p.자리, p.글);
      }
      if (p.때) { const t = new Date(p.때); try { fs.utimesSync(p.자리, t, t); } catch { /* 그대로 */ } }
    } catch (e) {
      // PC 쪽 파일을 읽거나 쓰지 못함(권한 등) — 그 파일은 건드리지 않고 실패로 남긴다(GPT GC9).
      요약.실패.push(`${f.rel}(${e?.code || String(e?.message || 'ERROR').split(/\s/)[0]})`);
    }
  }
  for (const [날짜, 벌] of 스캔날들) {
    try {
      const 됨 = 스캔날쓰기(날짜, [...벌.values()], c, 서버인계날.has(날짜));
      if (!됨) { 요약.그대로 += 벌.size; continue; }
      for (const x of 됨) { if (x.할일 === '그대로') 요약.그대로 += 1; else 요약.바꿈.push(x); }
    } catch (e) {
      요약.실패.push(`demand-scan/${날짜}(${e?.code || String(e?.message || 'ERROR').split(/\s/)[0]})`);
    }
  }
  if (요약.꼴틀림.length) 알림.push(`꼴이 틀린 파일 ${요약.꼴틀림.length}개는 두지 않았습니다: ${요약.꼴틀림.join(', ')}`);
  if (요약.미룸.length) 알림.push(`잠금 때문에 다음 회차로 미룬 파일: ${요약.미룸.join(', ')}`);
  if (요약.실패.length) 알림.push(`PC 쪽 파일을 읽거나 쓰지 못해 그대로 둔 파일 ${요약.실패.length}개: ${요약.실패.join(', ')}`);
  if (요약.누락.length) 알림.push(`이번 회차에 받지 못한 파일 ${요약.누락.length}개(다음 회차에 이어 받음): ${요약.누락.join(', ')}`);
  return 끝(요약.누락.length || 요약.실패.length ? 1 : 0, 장부더함);
}

async function main(argv = process.argv.slice(2)) {
  if (argv.some((a) => a !== '--미리보기')) { console.error('쓰임: node tools/서버자동화/받기.cjs [--미리보기]'); return 1; }
  const r = await 받기({ 미리보기: argv.includes('--미리보기') });
  console.log(JSON.stringify(r.요약, null, 2));
  for (const line of r.알림) console.error(line);
  return r.코드;
}

module.exports = { 받기, 남은일, 채널남은일, 실사학습도구변경인가, 채널장부쓰기, 채널델타온전, 대기읽기, 보존쓰기, 로컬JSON, 원격요청, ssh인자, 설정, 채널서버중복빼기, 받을칸인가, 보존자리, 수요자리, 요약판정, 방문요약합치기, 줄합치기, 자격합치기, 계획, 받을목록, 스캔상태, 스캔날쓰기, 자격잠금, 자격쓰기, 게시잠금, 게시잠금잡기, 게시성과요약, 장부쓰기, 포집마무리, 기본, 자동화노드, 자동화노드주소, KEY, PULL_KEY, PULL_USER, KNOWN, ALIAS };
if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`받기 실패(${String(e?.message || '').split(/\s/)[0] || 'FAILED'})`); process.exitCode = 1; });
}
