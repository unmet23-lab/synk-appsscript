#!/usr/bin/env node
'use strict';
/* 대기 패치 처리(PC) — 설계 정본 docs/설계_자동화_3대파이프라인_20261206.md 4절(트랙 2 · CA1 · CA4 · CA5 · CA6 · CA10).
 * 받기.cjs가 .tmp/자동화서버/대기패치/<patchId>/에 두기만 한 staged-review 패치를 승인 전에는 코드 한 줄 실행 없이 검사하고,
 * 텔레그램 버튼 하나(공용 액션 버스 tools/lib/텔레그램액션.js, kind 'server-patch')로 승인받아 최신 origin/master에 반영한다.
 *
 *   node tools/자동화서버/대기패치처리.cjs [--실행]        사전검증 + 승인처리(기본)
 *   node tools/자동화서버/대기패치처리.cjs --검증          사전검증만(검사 · 승인 요청 보내기)
 *   node tools/자동화서버/대기패치처리.cjs --승인반영      승인처리만(승인 · 거절된 버튼 실행)
 *   node tools/자동화서버/대기패치처리.cjs --목록          대기 패치와 검증 · 승인 상태
 *   node tools/자동화서버/대기패치처리.cjs --거절 <patchId>  대기 패치를 거절/로 옮기고(보존) 걸린 승인 버튼을 닫는다
 *   node tools/자동화서버/대기패치처리.cjs --전환점검      Claude 앱 예약 4종을 서버로 넘겨도 되는지 진단 표
 *   공통: --미리보기(옮기기 · 보내기 · 실행 없이 할 일만) · --json · --최대 <N>(받기 1회당 승인 반영 건수, 기본 3)
 *   SYNK_AUTO_STAGE_ENABLED=off면 아무것도 하지 않는다.
 *
 * 보안 경계
 *   승인 전 무실행 — 승인 전에는 패치 속 코드를 실행하지 않는다. 하는 일은 패치검사 · 관문자체수정검사 · git apply --check · node --check(파싱만) ·
 *     호출 저장소의 tools/공개검사.js(정적 스캔)뿐이다. 바뀐 파일 전부가 순수 문서 · 데이터 화이트리스트(순수데이터패치인가)일 때만
 *     origin/master의 tools/관련시험.js를 격리 워크트리에서 돌린다(그 패치는 tools/의 코드를 바꿀 수 없으니 워크트리의 관련시험.js가 곧 origin/master 판이다).
 *   관문 자체 수정 영구 차단(GATE_SELF_MODIFICATION) — 관문 · 핵심 자동화 경로를 건드린 패치는 버튼 없이 충돌/로 격리한다.
 *   단일 OS 잠금 — <작업본>/.tmp/자동화서버/대기패치.lock.sqlite.
 *   승인 반영(t2-r3 · Fable r4 P1 · t2-patch-v2 GA1 · GB1) — 패치 바이트는 한 번만 읽어 지문을 맞춘 뒤 메모리 바이트만 쓴다. 같은 beforeHead에서
 *     ① 시험 전용 사본에 걸어 스테이징 트리(testTreeSha)를 적고 관련 시험을 끝까지 돌린 뒤(프로세스 트리 · .git 설정 · 훅 지문 확인) 치우고
 *     ② 새로 연 올리기 전용 사본에 다시 걸어 스테이징 트리가 testTreeSha와 같을 때만 git commit-tree <testTreeSha> -p <beforeHead>(단일 트레일러
 *     Synk-Auto-Patch: <patchId> <execId>)로 커밋을 만들고 그 commitSha를 시도에 적은 뒤 git push origin <commitSha>:refs/heads/master(fast-forward만)로 올린다.
 *     시험하는 사이 원격이 움직였으면 push가 거절되고(REMOTE_MOVED) 다음 회차가 새 master 위에서 다시 시험한다 — 미시험 3방향 합침은 올라가지 않는다.
 *     올린 뒤에는 트레일러 · 변경 파일 · 트리(또는 patch-id)로 원격을 판정한다.
 *   패치는 오프셋 0으로만 건다(APPLY_OFFSET_SHIFTED) · 대상 파일 하나라도 정규화로 변경이 사라지면 NO_EFFECTIVE_CHANGE.
 *   작업본 격리 — 운영 기본 작업본(운영 사본 · 공용 작업본)이 아니면 라이브러리 입구에서도 격리된 액션 state를 요구하고, 다른 사본의 카드는 클레임하지 않는다.
 *   거절은 지우지 않고 거절/<patchId>/로 옮겨 보존한다.
 * 전체 시험(PowerShell): node tools/일꾼시험.js --자동 (Get-ChildItem tests/자동화서버_대기패치*.test.js -Name | ForEach-Object { "tests/$_" })
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { OS잠금 } = require('../lib/OS잠금.js');
const { 공용작업본 } = require('../lib/공용작업본.js');

const 저장소 = path.resolve(__dirname, '..', '..');
const 종류 = 'server-patch';
const ID꼴 = /^[a-z][a-z0-9-]{1,40}-\d{14}-[0-9a-f]{8}$/;
const 재시도상한 = 3;
const 전환작업들 = Object.freeze(['origin-plan', 'origin-chief', 'origin-build', 'path-refresh']);
const 패치모듈 = () => import(pathToFileURL(path.join(__dirname, 'lib', '패치.mjs')).href);
// 받기.cjs와 같은 실패 분류(잠깐실패 · 늘실패)를 쓴다. 받기가 이 모듈을 늦게 부르므로 여기서도 늦게 부른다(순환 require)
const 받기모듈 = () => require('./받기.cjs');

// ── 관문 자체 수정 · 순수 데이터 판정(CA1 · CA10) ─────────────────────────────

const 관문파일 = Object.freeze([
  'package.json', 'package-lock.json',
  'tools/바로올리기.js', 'tools/관련시험.js', 'tools/공개검사.js', 'tools/짝검사.js', 'tools/공개.js', 'tools/시안승인.js', 'tools/고르심장부.js',
  'tools/운영사본.js', 'tools/검수.mjs', 'tools/검수묶음.mjs', 'tools/deploy-security-check.js', 'tools/릴스DM승인요청.js', 'tools/릴스DM자동연결.js',
  // 공개 검사의 개인정보 허용 목록 — 패치가 스스로 허용을 늘려 공개검사를 통과하지 못하게(t2 GA1 · CA5)
  'tools/공개검사_허용.json',
]);
const 관문폴더 = Object.freeze(['tools/lib/', 'tools/자동화서버/', 'tools/운영사본/', 'tools/예약큐예약/', 'tools/영업자동화/', 'tools/conditional-qa/']);
// Windows와 macOS의 파일 시스템은 대소문자를 가리지 않는다 — Tools/Lib/x.js로 우회하지 못하게 소문자 · NFC로 견준다
const 견줄꼴 = (p) => String(p).normalize('NFC').replace(/\\/g, '/').replace(/^\.\/+/, '').toLowerCase();
const 관문파일들 = new Set(관문파일.map(견줄꼴));
const 관문폴더들 = 관문폴더.map(견줄꼴);

/** 관문 · 핵심 자동화를 건드리는 파일이 있나 → { ok, code, blocked } */
function 관문자체수정검사(files) {
  if (!Array.isArray(files) || !files.length) return { ok: false, code: 'FILES', blocked: [] };
  const blocked = files.filter((f) => {
    if (typeof f !== 'string' || !f) return true;
    const p = 견줄꼴(f);
    return 관문파일들.has(p) || 관문폴더들.some((d) => p.startsWith(d) || p === d.slice(0, -1));
  });
  return blocked.length ? { ok: false, code: 'GATE_SELF_MODIFICATION', blocked } : { ok: true, code: null, blocked: [] };
}

// lib/패치.mjs의 운영금지와 같은 목록 — 순수 데이터 화이트리스트에서도 운영 문서는 뺀다
const 운영금지 = [/^\.github\//i, /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/i, /^\.(claude|codex|agents|gemini)\//i, /^docs\/AI_운영원칙\.md$/i, /^docs\/AI_계정과_크레딧\.md$/i, /^docs\/_ops\//i];
const 순수데이터꼴 = Object.freeze([/^docs\/.+\.md$/, /^tools\/path자료\/원문장부\.json$/, /^experiences\/path-(app|travel)\/.+\.(json|md)$/]);

/** 바뀐 파일 전부가 순수 문서 · 데이터 화이트리스트에 드는가(하나라도 밖이면 false — 승인 전 시험을 돌리지 않는다) */
function 순수데이터패치인가(files) {
  if (!Array.isArray(files) || !files.length) return false;
  return files.every((f) => typeof f === 'string' && f === f.normalize('NFC') && !f.includes('\\') && !f.split('/').some((x) => x === '..' || x === '.' || x === '')
    && 순수데이터꼴.some((r) => r.test(f)) && !운영금지.some((r) => r.test(f)) && 관문자체수정검사([f]).ok);
}

// ── 설정 ─────────────────────────────────────────────────────────────────────

const 시험자리인가 = (env = process.env) => Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT);

function 설정(옵션 = {}) {
  const 작업본 = path.resolve(옵션.작업본 || 공용작업본(저장소));
  const 방 = path.join(작업본, '.tmp', '자동화서버');
  const env = 옵션.env || process.env;
  return {
    작업본, 방, env,
    미리보기: 옵션.미리보기 === true,
    잠금: path.join(방, '대기패치.lock.sqlite'),
    자리: { 대기: path.join(방, '대기패치'), 충돌: path.join(방, '충돌'), 거절: path.join(방, '거절'), 적용: path.join(방, '적용'), 사본: path.join(방, '대기사본') },
    도구저장소: path.resolve(옵션.도구저장소 || 저장소), // 공개검사 · 바로올리기를 부를 원본(호출) 저장소
    지금: typeof 옵션.지금 === 'function' ? 옵션.지금 : (Number.isFinite(옵션.지금) ? () => 옵션.지금 : Date.now),
    알림: 옵션.알림 || ((글) => 무음텔레그램(글, env, { 상태파일: 옵션.액션상태파일, fetchImpl: 옵션.fetchImpl, 액션: 옵션.액션 })),
    // 주입한 올리기가 없으면 기본 길은 시험한 나무 그대로의 fast-forward CAS push다(auto-3p-t2-patch-v2 GA1 · GB1 · CB6) — 바로올리기의 3방향 합침을 거치지 않는다
    올리기: typeof 옵션.올리기 === 'function' ? 옵션.올리기 : null,
    사본치우기: 옵션.사본치우기 || 사본치우기, // 시험만 바꾼다(Windows EBUSY 흉내, CB1)
    운영사본판정: 옵션.운영사본판정, 공용: 옵션.공용, 운영사본경로: 옵션.운영사본경로, // 작업본 격리 · 사본 판정(GC1 · GB2 · r2 GA9) — 시험만 바꾼다
    문법검사: 옵션.문법검사 || 문법검사,
    공개검사: 옵션.공개검사 || ((사본, 바탕, 머리, 파일들) => 공개검사(옵션.도구저장소 || 저장소, 사본, 바탕, 머리, 파일들)),
    관련시험: 옵션.관련시험 || 관련시험,
    스테이징: 옵션.스테이징 || 스테이징, // 시험만 바꾼다(트리 불일치 길)
    최대: Number.isInteger(옵션.최대) && 옵션.최대 > 0 ? 옵션.최대 : 기본최대,
    액션: 옵션.액션 || require('../lib/텔레그램액션.js'),
    액션옵션: { env, ...(옵션.액션상태파일 ? { 상태파일: 옵션.액션상태파일 } : {}), ...(옵션.fetchImpl ? { fetchImpl: 옵션.fetchImpl } : {}) },
    대상: 옵션.대상,
  };
}

// ── 작은 도구 ────────────────────────────────────────────────────────────────

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const JSON파일 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
function 원자JSON(file, v) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.대기패치-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try { fs.writeFileSync(tmp, JSON.stringify(v, null, 1) + '\n', { flag: 'wx' }); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}
const 줄여 = (v, n = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, n);
const 아이디들 = (방) => { try { return fs.readdirSync(방).filter((x) => ID꼴.test(x)).sort(); } catch { return []; } };

/** 폴더를 옮긴다(지우지 않는다). 자리에 이미 있으면 옛것을 밀어내지 않고 새 이름(<id>.<때>)으로 둔다 → 옮긴 자리 */
function 옮기기(src, 방, id, 지금 = Date.now()) {
  fs.mkdirSync(방, { recursive: true });
  let 끝 = path.join(방, id);
  if (fs.existsSync(끝)) 끝 = path.join(방, `${id}.${new Date(지금).toISOString().replace(/\D/g, '').slice(0, 17)}`);
  fs.renameSync(src, 끝);
  return 끝;
}

// 훅 · fsmonitor · 외부 프로그램 · 줄끝 바꾸기 · 심링크를 끈다(받기.cjs와 같은 래퍼). 바깥 GIT_* 위치 변수는 빼서 다른 저장소를 건드리지 않는다
const 위치환경 = /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/;
function 깨끗한환경(더 = {}) {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (위치환경.test(k) || k === 'NODE_OPTIONS') delete e[k];
  return { ...e, GIT_TERMINAL_PROMPT: '0', ...더 };
}
// 줄끝설정: true면 저장소의 core.autocrlf · .gitattributes를 그대로 따른다 — 바로올리기(별도 인덱스 add)와 같은 스테이징 블롭을 얻으려고 스테이징에만 쓴다(GA10 · Fable P1-5)
function git(dir, args, { input, timeout = 300000, env, 줄끝설정 = false } = {}) {
  const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...(줄끝설정 ? [] : ['-c', 'core.autocrlf=false']), '-c', 'core.quotepath=false', '-c', 'core.symlinks=false', '-C', dir, ...args],
    { input, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: 깨끗한환경(env) });
  return { code: r.status ?? 1, out: r.stdout || '', err: r.stderr || String(r.error?.message || ''), ...(r.status === null || r.signal || r.error ? { 끊김: true } : {}) };
}

/**
 * 무음 경보를 실제 봇으로 보내도 되나(t2 GA6 · t2-r2 GA7 · GA12 · bus GB1) → { 허용, 까닭, env }. 받기.cjs의 경보도 이 판정을 쓴다.
 *   판정은 공용 텔레그램액션.무음경보판정에 맡긴다 — 시험 자리는 늘 막고, 격리 state는 시험 전용 봇(SYNK_TELEGRAM_TEST_BOT_TOKEN)이 있고
 *   격리망검사를 통과할 때만 연다. 허용이면 돌려받은 env(격리면 SYNK_TELEGRAM_ISOLATED=1 + 시험 봇 토큰 사본)로 자식 CLI를 띄워야
 *   부모 판정과 자식 실제 발송 토큰이 같다. 시험이 주입한 가짜 액션(무음경보판정이 없는 것)은 같은 규칙을 그 격리판정 · 격리망검사로 따른다.
 */
function 무음경보판정({ env = process.env, 상태파일, 액션, 시험자리 = 시험자리인가(env) } = {}) {
  if (시험자리) return { 허용: false, 까닭: '시험 자리' };
  const A = 액션 || require('../lib/텔레그램액션.js');
  if (typeof A.무음경보판정 === 'function') {
    let 판정;
    try { 판정 = A.무음경보판정({ env, 상태파일, 시험자리: false }); } catch (e) { return { 허용: false, 까닭: `무음 경보 판정 실패(${줄여(e?.message || e, 120)})` }; }
    if (!판정?.허용) return { 허용: false, 까닭: 판정?.까닭 || '무음 경보 판정 거절' };
    if (!판정.env || typeof 판정.env !== 'object') return { 허용: false, 까닭: '무음 경보 발송 환경 없음' };
    return { 허용: true, 까닭: null, env: 판정.env };
  }
  let 판;
  try { 판 = A.격리판정({ env, 상태파일 }); } catch (e) { return { 허용: false, 까닭: `격리 판정 실패(${줄여(e?.message || e, 120)})` }; }
  if (!판?.ok) return { 허용: false, 까닭: 판?.error || '격리 규칙 위반' };
  const 보낼환경 = () => (typeof A.발송환경 === 'function' ? A.발송환경(판, env) : (판.격리 ? { ...env, SYNK_TELEGRAM_ISOLATED: '1' } : { ...env }));
  if (!판.격리) return { 허용: true, 까닭: null, env: 보낼환경() };
  let 망;
  try { 망 = A.격리망검사({ ...판, 격리: true }, env, undefined); } catch (e) { 망 = { error: 줄여(e?.message || e, 120) }; }
  return 망 ? { 허용: false, 까닭: 망.error || '운영 봇 토큰' } : { 허용: true, 까닭: null, env: 보낼환경() };
}

/** 무음 경보 한 통 — 판정이 돌려준 발송 환경(판정.env)으로만 텔레그램보내기.js 자식을 띄운다(bus GB1). 받기.cjs도 이것을 쓴다 */
function 무음텔레그램(글, env = process.env, { 상태파일, 액션, 돌리기 = spawnSync, 시험자리 = 시험자리인가(env) } = {}) {
  // 시험 자리 · 격리 state는 운영 봇으로 보내지 않는다(GA6)
  const 판정 = 무음경보판정({ env, 상태파일, 액션, 시험자리 });
  if (!판정.허용) return { ok: false, skipped: true, 까닭: 판정.까닭 };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-auto-stage-'));
  try {
    const f = path.join(dir, '글.txt');
    fs.writeFileSync(f, 글);
    const r = 돌리기(process.execPath, [path.join(저장소, 'tools', 'lib', '텔레그램보내기.js'), '--파일', f, '--무음'], { encoding: 'utf8', timeout: 90000, windowsHide: true, env: 판정.env });
    let j = null; try { j = JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop()); } catch { /* 아래 */ }
    return { ok: r.status === 0 && j?.ok === true };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// ── 정적 검증(패치 코드 실행 0건) ─────────────────────────────────────────────

// 전화번호 · 이메일까지 가린다 — 비밀값은 공용 가리기(시안승인)를 쓴다(t2 GA5). 경보 글은 아래 구조화 필드로만 만들고, 이것은 마지막 방어선이다
const 전화꼴 = /(?<!\d)(?:\+?82[-. ]?)?0?1[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g;
const 메일꼴 = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
function 가리기(글, 최대 = 3900) {
  let s = String(글 ?? '');
  try { s = require('../lib/텔레그램액션.js').가리기(s, Math.max(최대, s.length + 1)); } catch { /* 아래 정규식만 */ }
  s = s.replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[비밀값]').replace(메일꼴, '[메일]').replace(전화꼴, '[전화]');
  return s.length > 최대 ? `${s.slice(0, 최대 - 1)}…` : s;
}

/** 경보 · 답장 · 까닭에 싣는 정형 코드만 남긴다(대문자 · 숫자 · 밑줄 한 낱말). 그 밖은 기본값 */
const 코드만 = (v, 기본 = 'UNKNOWN') => { const m = /^[A-Z][A-Z0-9_]{1,40}\b/.exec(String(v ?? '').trim()); return m ? m[0] : 기본; };

// 문법 오류 종류 화이트리스트 — stderr에서 이 클래스 이름 한 낱말만 꺼낸다(콜론 뒤 메시지 · 소스 원문은 버린다, t2-r2 GA11)
const 오류종류들 = Object.freeze(['SyntaxError', 'ReferenceError', 'TypeError', 'RangeError', 'EvalError', 'URIError', 'ParseError', 'Error']);
const 오류종류표 = new Set(오류종류들);

/**
 * node --check의 stderr에서 줄 번호(숫자만)와 오류 클래스 이름(화이트리스트 한 낱말)만 뽑는다 → { 줄, 종류 }.
 *   소스 줄 · 캐럿 · 오류 메시지 · 스택은 한 글자도 꺼내지 않는다 — 소스 줄에 개인정보가 있거나 「SyntaxError: …」로 시작하는 가짜 소스 줄이 있어도
 *   남는 것은 숫자와 고정 낱말뿐이다(t2-r2 GA6 · GA11).
 */
function 문법오류분석(stderr) {
  const 줄들 = String(stderr || '').split(/\r?\n/).map((x) => x.trim());
  // node --check의 첫 줄은 「<파일 경로>:<줄>」이다 — 그 줄 끝의 숫자만 읽는다
  const 첫 = 줄들.find((x) => x !== '') || '';
  const n = /:(\d{1,7})$/.exec(첫);
  const 줄 = n ? Number(n[1]) : null;
  let 종류 = null;
  for (const x of 줄들) {
    const m = /^([A-Za-z]{1,30})(?::|$)/.exec(x);
    if (m && 오류종류표.has(m[1])) { 종류 = m[1]; break; }
  }
  return { 줄: Number.isInteger(줄) && 줄 > 0 ? 줄 : null, 종류: 종류 || 'UnknownError' };
}

/** → '<파일>:<줄> (<오류 종류>)' — 원문 없이 파일 경로 · 줄 숫자 · 클래스 이름만 */
function 문법오류요약(stderr, 파일) {
  const { 줄, 종류 } = 문법오류분석(stderr);
  return `${줄여(파일, 200)}${줄 ? `:${줄}` : ''} (${종류})`;
}

// 패키지 type이 없는 .js 안의 import/export(브라우저 ES 모듈)를 옛 node가 CommonJS로 읽다 낸 오류(CA6)
const ESM오류꼴 = /Cannot use import statement outside a module|Unexpected token 'export'|Cannot use 'import\.meta' outside a module/;

/**
 * .js 파일에서 위로(사본 뿌리까지) 올라가며 가장 가까운 package.json의 type을 읽는다 → 'none'(package.json 없음) · 'absent'(type 필드 없음) · 'commonjs' · 'module' · 'bad'.
 *   ESM 재검사는 'none' · 'absent'일 때만 한다 — "type": "commonjs"를 명시한 패키지의 import 문은 실제로 깨지므로 문법 오류로 막는다(t2-r2 GA3).
 */
function 가까운패키지형(사본, 파일) {
  const 뿌리 = path.resolve(사본);
  let d = path.dirname(path.resolve(파일));
  for (;;) {
    const rel = path.relative(뿌리, d);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return 'none';
    const pj = path.join(d, 'package.json');
    let st = null; try { st = fs.lstatSync(pj); } catch { /* 없음 */ }
    if (st) {
      if (!st.isFile()) return 'bad';
      let j; try { j = JSON.parse(fs.readFileSync(pj, 'utf8')); } catch { return 'bad'; }
      if (!j || typeof j !== 'object' || Array.isArray(j)) return 'bad';
      if (!Object.prototype.hasOwnProperty.call(j, 'type')) return 'absent';
      return j.type === 'commonjs' ? 'commonjs' : j.type === 'module' ? 'module' : 'bad';
    }
    if (d === 뿌리) return 'none';
    d = path.dirname(d);
  }
}

/** 기본 node 실행기 — 시험은 { 돌리기 }로 바꿔 ESM 재검사 길을 본다 */
const node돌리기 = (args, { input } = {}) => spawnSync(process.execPath, args, { cwd: os.tmpdir(), input, encoding: 'utf8', timeout: 60000, windowsHide: true, env: 깨끗한환경() });

/** .js · .mjs · .cjs 파일을 node --check로 파싱만 한다(실행하지 않는다) → { ok, 파일, 오류[{ 파일, 줄, 종류, 글 }], 일시 } */
function 문법검사(사본, 파일들, { 돌리기 = node돌리기 } = {}) {
  // 패치가 지운 파일은 검사할 것이 없다(CA4)
  const 대상 = 파일들.filter((f) => /\.(c|m)?js$/i.test(f) && fs.existsSync(path.join(사본, ...f.split('/'))));
  const 오류 = [];
  let 일시 = false;
  for (const f of 대상) {
    const 파일 = path.join(사본, ...f.split('/'));
    let r = 돌리기(['--check', 파일]);
    if (r.status !== 0 && /\.js$/i.test(f) && ESM오류꼴.test(String(r.stderr || '')) && ['none', 'absent'].includes(가까운패키지형(사본, 파일))) {
      // 브라우저용 ES 모듈 — 모듈로 한 번 더 파싱만 한다(stdin으로 넘겨도 실행하지 않는다)
      let 글 = null; try { 글 = fs.readFileSync(파일, 'utf8'); } catch { /* 아래 */ }
      if (글 !== null) r = 돌리기(['--input-type=module', '--check'], { input: 글 });
    }
    if (r.status === 0) continue;
    if (r.status === null || r.error || r.signal) {
      일시 = true;
      const 코드 = 코드만(r.error?.code || r.signal, 'CHECK_FAILED');
      오류.push({ 파일: f, 줄: null, 종류: null, 글: `${줄여(f, 200)} (검사 시간 초과 또는 실행 실패 ${코드})`, 일시: true });
      continue;
    }
    const { 줄, 종류 } = 문법오류분석(r.stderr);
    오류.push({ 파일: f, 줄, 종류, 글: `${줄여(f, 200)}${줄 ? `:${줄}` : ''} (${종류})` });
  }
  return { ok: 오류.length === 0, 파일: 대상, 오류, ...(일시 ? { 일시: true } : {}) };
}

/**
 * 호출 저장소의 tools/공개검사.js로 바탕..머리 사이 더한 줄을 정적으로 훑는다 → { ok, 켜짐, 걸림수, 걸린파일, 오류(정형 코드) }.
 *   공개 검사의 stdout · stderr 원문(걸린 글귀가 들어 있다)은 남기지 않는다 — 걸린 수와 패치 안 파일 경로만(t2-r2 GA11).
 */
function 공개검사(도구저장소, 사본, 바탕, 머리, 파일들 = []) {
  const 도구 = path.join(도구저장소, 'tools', '공개검사.js');
  if (!fs.existsSync(도구)) return { ok: false, 걸림수: 0, 오류: 'PUBLIC_SCAN_MISSING' };
  const r = spawnSync(process.execPath, [도구, '--저장소', 사본, '--바탕', 바탕, '--머리', 머리, '--공개판', 바탕, '--json'], { cwd: 사본, encoding: 'utf8', timeout: 10 * 60000, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: 깨끗한환경() });
  return 공개검사판정(r, 파일들);
}

/**
 * 공개검사.js --json 결과 판정(t2-r3 GA3) — 걸린 파일은 걸림[].경로(지금 공개검사.js) · 걸림[].파일(옛 꼴)을 모두 읽는다.
 *   JSON을 읽지 못하면 종료 0이어도 통과로 보지 않는다(fail-closed, PUBLIC_SCAN_BAD_OUTPUT). 종료 0이어도 걸림이 있으면 걸림이다.
 */
function 공개검사판정(r, 파일들 = []) {
  if (r.status === null || r.error || r.signal) return { ok: false, 일시: true, 켜짐: null, 걸림수: 0, 오류: `PUBLIC_SCAN_TIMEOUT ${코드만(r.error?.code || r.signal)}` };
  let j = null; try { j = JSON.parse(String(r.stdout || '')); } catch { j = null; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, 켜짐: null, 걸림수: 0, 오류: 'PUBLIC_SCAN_BAD_OUTPUT' };
  const 걸림 = Array.isArray(j.걸림) ? j.걸림 : [];
  if (r.status === 0 && !걸림.length) return { ok: true, 켜짐: Boolean(j.켜짐), 걸림수: 0 };
  const 안 = new Set(파일들);
  const 걸린파일 = [...new Set(걸림.map((x) => x?.경로 || x?.파일).filter((p) => typeof p === 'string' && 안.has(p)))].slice(0, 10);
  return { ok: false, 켜짐: Boolean(j.켜짐), 걸림수: 걸림.length, 걸린파일, 오류: 걸림.length ? 'PUBLIC_SCAN_HITS' : 'PUBLIC_SCAN_FAILED' };
}

/** 패치가 처음 더하는 파일 — 바탕(origin/master 머리)에 없고 사본에 있는 경로. 바로올리기(git-publish-core)와 같이 SYNK_새파일로 넘긴다(t2-r2 GA9) */
function 새파일들(사본, 바탕, 파일들) {
  return 파일들.filter((p) => fs.existsSync(path.join(사본, ...p.split('/'))) && git(사본, ['cat-file', '-e', `${바탕}:${p}`]).code !== 0);
}

/**
 * 사본(beforeHead + 패치)의 tools/관련시험.js로 고른 시험을 돌린다 → Promise<{ ok, 완주, 출력, 실패시험 }>.
 *   새파일은 git-publish-core와 같은 꼴(SYNK_새파일 = JSON 배열)로 넘긴다(t2-r2 GA9). 끝나면(통과 · 실패 · 시간 초과 무관)
 *   자식 프로세스 트리를 모두 정리한다 — Linux는 프로세스 그룹, Windows는 taskkill /T /F(t2-r3 기둥 A-2).
 */
async function 관련시험(사본, 파일들, { timeout = 시험한도ms, 새파일 = [] } = {}) {
  const 도구 = path.join(사본, 'tools', '관련시험.js');
  if (!fs.existsSync(도구)) return { ok: false, 완주: false, 오류: 'TEST_TOOL_MISSING' };
  const r = await 트리돌리기(process.execPath, [도구, ...파일들, '--돌리기'], { cwd: 사본, timeout, env: 관련시험환경(새파일) });
  return 시험판정(r);
}

/**
 * 관련 시험 자식 환경(t2-r3 GA4) — 상속된 GIT_*(GIT_DIR · GIT_INDEX_FILE · GIT_WORK_TREE …) · SYNK_새파일 · NODE_OPTIONS · NODE_TEST_CONTEXT를
 *   모두 지우고, 새 파일이 있을 때만 SYNK_새파일을 새로 넣는다. 바깥 값이 사본 시험을 다른 저장소 · 다른 새 파일 목록으로 돌리지 않게.
 */
function 관련시험환경(새파일 = []) {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (/^GIT_/i.test(k) || /^SYNK_새파일$/.test(k) || k === 'NODE_OPTIONS' || k === 'NODE_TEST_CONTEXT') delete e[k];
  return { ...e, GIT_TERMINAL_PROMPT: '0', CI: '1', ...(Array.isArray(새파일) && 새파일.length ? { SYNK_새파일: JSON.stringify(새파일) } : {}) };
}

/**
 * pid가 이끄는 프로세스 트리를 끝낸다(best-effort). Linux는 detached로 띄운 프로세스 그룹 전체, Windows는 taskkill /T /F.
 *   Windows는 부모가 먼저 끝나면 taskkill /T가 손주를 찾지 못한다 — 그 pid를 ParentProcessId로 가진 자손을 따라가되,
 *   pid 재사용에 남의 프로세스를 끝내지 않게 시작 시각(시작) 뒤에 만들어진 것만 끝낸다.
 */
function 트리정리(pid, { 플랫폼 = process.platform, 돌리기 = spawnSync, 시작 = null } = {}) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  if (플랫폼 === 'win32') {
    try { 돌리기('taskkill', ['/T', '/F', '/PID', String(pid)], { windowsHide: true, timeout: 30000, stdio: 'ignore' }); } catch { /* 이미 끝남 */ }
    const 때 = Number.isFinite(시작) ? new Date(시작 - 1000).toISOString() : null;
    if (때) {
      const 글 = `$t=[datetime]'${때}';$ids=@(${pid});$all=Get-CimInstance Win32_Process|?{$_.CreationDate -ge $t};do{$n=@($all|?{($ids -contains $_.ParentProcessId) -and ($ids -notcontains $_.ProcessId)}|%{$_.ProcessId});$ids+=$n}while($n.Count);$ids|?{$_ -ne ${pid}}|%{Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue}`;
      try { 돌리기('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 글], { windowsHide: true, timeout: 30000, stdio: 'ignore' }); } catch { /* best-effort */ }
    }
    return;
  }
  try { process.kill(-pid, 'SIGKILL'); } catch { /* 그룹이 이미 없다 */ }
}

/**
 * 자식을 프로세스 그룹(Linux) · 숨은 창(Windows)으로 띄워 끝날 때까지 기다린다 → { status, signal, error, stdout, stderr, pid }.
 *   한도를 넘기면 트리째 끝내고 status null · ETIMEDOUT으로 돌려준다. 정상 종료여도 남은 손주(백그라운드 서버 등)를 트리째 정리한다.
 */
function 트리돌리기(bin, args, { cwd, timeout, env, 최대 = 64 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    const 윈 = process.platform === 'win32';
    const 시작 = Date.now();
    let 자식;
    try { 자식 = spawn(bin, args, { cwd, env, windowsHide: true, detached: !윈, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { resolve({ status: null, signal: null, error: e, stdout: '', stderr: '' }); return; }
    const 밖 = []; const 에 = []; let 크기 = 0;
    const 담기 = (통) => (d) => { if (크기 < 최대) { 통.push(d); 크기 += d.length; } };
    자식.stdout.on('data', 담기(밖));
    자식.stderr.on('data', 담기(에));
    let 넘김 = false; let 끝 = false; let 종료 = null; let 정리함 = false;
    const 정리 = () => { if (!정리함) { 정리함 = true; 트리정리(자식.pid, { 시작 }); } };
    const 타이머 = setTimeout(() => { 넘김 = true; 트리정리(자식.pid, { 시작 }); }, Math.max(1, Number(timeout) || 1));
    const 마침 = (error = null) => {
      if (끝) return;
      끝 = true;
      clearTimeout(타이머);
      정리();
      resolve({
        status: 넘김 ? null : (종료?.code ?? null), signal: 넘김 ? (종료?.signal || 'SIGKILL') : (종료?.signal || null),
        error: 넘김 ? Object.assign(new Error('시간 초과'), { code: 'ETIMEDOUT' }) : error,
        stdout: Buffer.concat(밖).toString('utf8'), stderr: Buffer.concat(에).toString('utf8'), pid: 자식.pid,
      });
    };
    자식.on('error', (e) => 마침(e));
    // 손주가 stdout을 쥐고 있으면 close가 오지 않는다 — exit에서 트리를 정리하고 잠깐 뒤 마감한다
    자식.on('exit', (code, signal) => { 종료 = { code, signal }; 정리(); setTimeout(() => 마침(), 2000); });
    자식.on('close', (code, signal) => { if (!종료) 종료 = { code, signal }; 마침(); });
  });
}

/**
 * 시험을 끝까지 못 봤다는 표시인가(t2-r3 GA1) — 줄의 머리 「[관련 시험 ]<상태> — <셈>」만 본다. 상태가 시간 넘김이거나 셈이 「끝까지 못 봄」일 때,
 *   또는 「주의:」 줄이 시간 넘김을 말할 때만 참이다. 「관련 시험 통과 — 3/3 · … 일꾼 서버에서 시간 넘김 — 이 PC에서 다시 돌았다」처럼
 *   이 PC가 끝까지 통과한 줄은 미완주가 아니다.
 */
function 미완주인가(글) {
  for (const 줄 of String(글 || '').split(/\r?\n/)) {
    const s = 줄.trim();
    const m = /^(?:관련 시험 )?(통과|시간 넘김|깨짐) — (끝까지 못 봄|\d+\/\d+)/.exec(s);
    if (m && (m[1] === '시간 넘김' || m[2] === '끝까지 못 봄')) return true;
    if (/^주의:.*(시간 넘김|끝까지 못 봄|안에 끝나지 않았다|PC가 바쁜 탓으로 보고 막지 않았다)/.test(s)) return true;
  }
  return false;
}

/** 관련시험.js 출력의 「✗ 이름 (위치)」 줄에서 실패한 시험 이름을 1~3줄만 가려 뽑는다(t2-r3 GA5 — 이 PC 기록용, 텔레그램에는 싣지 않는다) */
function 실패시험요약(글) {
  return String(글 || '').split(/\r?\n/).map((l) => /^\s*✗\s+(.+?)\s*$/.exec(l)).filter(Boolean).slice(0, 3).map((m) => 가리기(줄여(m[1], 160), 160));
}

/**
 * 관련시험.js 결과 → 100% 완주 · 실패 0건일 때만 ok(t2-r3 기둥 A-2). 마지막 요약 줄 「통과 — N/N」(또는 기록 전용 경로 안내)을 구조로 읽는다.
 *   종료 코드가 0이 아니거나 · 끊겼거나 · 요약 줄이 「시간 넘김 / 끝까지 못 봄」이거나 · 통과 수가 시험 수와 다르거나 · 요약 줄이 없으면 ok가 아니다.
 */
function 시험판정(r) {
  const 전체 = String(r?.stdout || '');
  const 출력 = 줄여(전체.trim().split(/\r?\n/).slice(-8).join('\n'), 800);
  const 끊김 = r?.status === null || r?.status === undefined || Boolean(r?.error) || Boolean(r?.signal);
  let 요약 = null;
  for (const l of 전체.split(/\r?\n/)) { const m = /^(통과|시간 넘김|깨짐) — (끝까지 못 봄|(\d+)\/(\d+))/.exec(l.trim()); if (m) 요약 = m; }
  const 기록전용 = !요약 && /^기록 전용 경로뿐이다/m.test(전체);
  const 미완주 = 끊김 || 미완주인가(전체) || (!요약 && !기록전용);
  const 실패시험 = 실패시험요약(전체);
  const 다통과 = 기록전용 || (요약 && 요약[1] === '통과' && 요약[3] !== undefined && 요약[3] === 요약[4]);
  if (r?.status === 0 && !미완주 && 다통과 && !실패시험.length) return { ok: true, 완주: true, 출력 };
  return {
    ok: false, 완주: !미완주, 출력, 실패시험, ...(끊김 ? { 일시: true } : {}),
    오류: 미완주 ? `TEST_INCOMPLETE ${코드만(r?.error?.code || r?.signal, 요약 || 기록전용 ? 'TIME_LIMIT' : 'UNPARSED')}` : 'TEST_FAILED',
  };
}

// 승인 실행 예산(t2-r2 GA5 · Fable r4 P2) — 액션 버스 executing 45분 만료 안에서 끝낸다.
//   선행 시험 ≤12분(남은 만료 - 올리기 최악 10분 - 여유 2분 - 올리기 사본 준비 3분 안), 바로올리기 직전에 남은 만료가 10분 + 2분보다 짧으면 push 전에 미룬다.
const 액션만료ms = 45 * 60_000;
const 시험한도ms = 12 * 60_000;
const 올리기한도ms = 10 * 60_000; // 올리기 최악 시간 — 선행 시험을 통과해 --시험건너뜀으로 부르므로 시험 몫이 없다
const 올리기여유ms = 2 * 60_000;
const 올림사본준비ms = 3 * 60_000;
const 원격확인ms = 30_000; // 올린 뒤 fetch · 커밋 조회 한도(t2-r3 기둥 B-3)
const 실행예산ms = 시험한도ms + 올리기한도ms;
const 기본최대 = 3; // 받기 1회당 승인 반영 건수 상한 — 한 회차가 다른 텔레그램 액션의 45분 만료를 부르지 않게(Fable r4 P2)
const 시험건너뜀까닭 = '대기패치 선행 관련시험 통과';

/**
 * 바로올리기 인자 — 받기.cjs의 바로올리기인자와 같은 꼴(<도구> 파일… -m 메시지 --실행)에 줄끝 그대로(승인 바이트 고정, GA8) ·
 *   선행 시험 통과(--시험건너뜀 <까닭>, 바로올리기가 같은 시험을 두 번 돌지 않게 — 까닭은 트레일러 문단 앞에 들어간다) · 대상 워크트리(--저장소)만 더한다(CA3).
 *   메시지는 본문에 단일 트레일러(Synk-Auto-Patch: <patchId> <execId>)를 담은 채 -m 하나로 넘긴다 — 메시지만들기는 개행 본문을 그대로 둔다.
 */
const 바로올리기인자 = (도구저장소, 사본, 파일들, 메시지) => [path.join(도구저장소, 'tools', '바로올리기.js'), ...파일들, '-m', 메시지, '--실행', '--줄끝그대로', '--시험건너뜀', 시험건너뜀까닭, '--저장소', 사본];

/**
 * 승인 뒤에만: 호출 저장소의 바로올리기를 올리기 전용 사본 대상으로 부른다 → { ok, 출력, error, 불확실, 시험미완주 }.
 *   불확실 — 시간 초과 · 신호 · 종료 코드 없음: push가 됐는지 모른다(GA4). 호출한 쪽이 origin을 읽어 판정한다.
 *   시험미완주 — 바로올리기가 시험을 끝까지 못 보고 주의만 남긴 채 지나갔다(t2-r2 GA9 · 오탐 없게 t2-r3 GA1).
 */
function 바로올리기(도구저장소, 사본, 파일들, 메시지, { 돌리기 = spawnSync, timeout = 올리기한도ms } = {}) {
  const r = 돌리기(process.execPath, 바로올리기인자(도구저장소, 사본, 파일들, 메시지),
    { cwd: 사본, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: 깨끗한환경() });
  const 불확실 = r.status === null || Boolean(r.signal) || r.error?.code === 'ETIMEDOUT';
  const 전체 = String(r.stdout || '');
  const 출력 = 전체.trim().slice(-1200);
  return {
    ok: r.status === 0 && !r.error, 출력, ...(불확실 ? { 불확실: true } : {}), ...(미완주인가(전체) ? { 시험미완주: true } : {}),
    error: r.status === 0 && !r.error ? null : `${r.error?.code ? `${r.error.code} ` : ''}${r.signal ? `${r.signal} ` : ''}${String(r.stderr || r.stdout || '').trim().slice(-600)}`.trim(),
  };
}

// ── 기본 올리기: fast-forward CAS push(auto-3p-t2-patch-v2 GA1 · GB1 · CB6) ─────────

const 자동이름 = Object.freeze({ GIT_AUTHOR_NAME: 'synk-auto-stage', GIT_AUTHOR_EMAIL: 'synk-auto-stage@example.invalid', GIT_COMMITTER_NAME: 'synk-auto-stage', GIT_COMMITTER_EMAIL: 'synk-auto-stage@example.invalid' });

/**
 * 올리기 사본에서 시험한 나무(testTreeSha) 그대로 beforeHead를 부모로 한 커밋 객체를 만든다 → { ok, commitSha } 또는 { ok: false, code }.
 *   어느 가지 · HEAD도 움직이지 않는다. 작업본의 git 사용자가 없으면 자동 이름으로 만든다. 스테이징 나무가 testTreeSha와 다르면 만들지 않는다.
 */
function CAS커밋(사본, 메시지, { beforeHead, testTreeSha } = {}) {
  if (!/^[0-9a-f]{40}$/.test(String(beforeHead)) || !/^[0-9a-f]{40,64}$/.test(String(testTreeSha))) return { ok: false, code: 'CAS_ARGS' };
  if (git(사본, ['write-tree']).out.trim() !== testTreeSha) return { ok: false, code: 'TREE_MISMATCH' };
  const 있음 = (k) => git(사본, ['config', '--get', k]).out.trim() !== '';
  const env = 있음('user.name') && 있음('user.email') ? {} : 자동이름;
  const r = git(사본, ['commit-tree', testTreeSha, '-p', beforeHead, '-F', '-'], { input: 메시지, env });
  const commitSha = r.out.trim();
  if (r.code !== 0 || !/^[0-9a-f]{40}$/.test(commitSha)) return { ok: false, code: 'COMMIT_FAILED' };
  // 만든 커밋의 나무 · 부모를 다시 읽어 확인한다
  const 나무 = git(사본, ['rev-parse', '--verify', '-q', `${commitSha}^{tree}`]).out.trim();
  const 부모 = git(사본, ['rev-list', '--parents', '-n', '1', commitSha]).out.trim().split(/\s+/).slice(1);
  if (나무 !== testTreeSha || 부모.length !== 1 || 부모[0] !== beforeHead) return { ok: false, code: 'COMMIT_FAILED' };
  return { ok: true, commitSha };
}

// git push 출력에서 원격이 그사이 움직여 fast-forward가 아니라 거절된 꼴 — 「[remote rejected]」(훅 · 보호 가지)는 여기 들지 않는다
const 원격움직임꼴 = /(^|[\s\t])\[rejected\]|non-fast-forward|\(fetch first\)|\(stale info\)/;

/**
 * commitSha를 origin의 master로 정확한 CAS push만 한다 → { ok, CAS: true, commitSha, 출력, 원격움직임, 불확실, error }.
 *   --force-with-lease=refs/heads/master:<beforeHead>로 원격 master가 정확히 beforeHead일 때만 올린다(r2 GA2). commitSha는 beforeHead의 직계 자식이라
 *   늘 fast-forward이고, 원격이 앞으로 움직였든 조상으로 되돌려졌든 beforeHead와 다르면 git이 거절한다(REMOTE_MOVED).
 */
function CAS푸시(사본, commitSha, { timeout = 올리기한도ms, beforeHead } = {}) {
  if (!/^[0-9a-f]{40}$/.test(String(commitSha)) || !/^[0-9a-f]{40}$/.test(String(beforeHead))) return { ok: false, CAS: true, error: 'CAS_ARGS' };
  // 만든 커밋이 정말 beforeHead의 직계 자식(부모 하나)인지 다시 본다 — 아니면 lease가 맞아도 fast-forward가 아니다
  const 부모 = git(사본, ['rev-list', '--parents', '-n', '1', commitSha]).out.trim().split(/\s+/).slice(1);
  if (부모.length !== 1 || 부모[0] !== beforeHead) return { ok: false, CAS: true, commitSha, error: 'CAS_ARGS commitSha의 부모가 beforeHead가 아니다' };
  // 남은 실행권이 없으면 push를 시작하지 않는다 — 0 · 음수 · 숫자 아님을 기본 10분으로 바꾸면 실행권이 끝난 뒤에도 push가 돈다(t2-r3 GA1)
  const 한도 = Number(timeout);
  if (!Number.isFinite(한도) || 한도 < 1000) return { ok: false, CAS: true, commitSha, 전송전: true, error: 'CAS_NO_BUDGET 남은 실행권이 없어 push를 시작하지 않았다' };
  const r = git(사본, ['push', '--porcelain', `--force-with-lease=refs/heads/master:${beforeHead}`, 'origin', `${commitSha}:refs/heads/master`], { timeout: 한도 });
  const 글 = `${r.out}\n${r.err}`;
  if (r.code === 0 && !r.끊김) return { ok: true, CAS: true, commitSha, 출력: `[올림] ${commitSha}` };
  if (r.끊김) return { ok: false, CAS: true, commitSha, 불확실: true, error: `PUSH_TIMEOUT ${줄여(r.err.trim().split(/\r?\n/).slice(-2).join(' / '), 300)}`.trim() };
  if (원격움직임꼴.test(글)) return { ok: false, CAS: true, commitSha, 원격움직임: true, error: 'REMOTE_MOVED origin/master가 시험하는 사이 움직여 fast-forward push가 거절됐다' };
  return { ok: false, CAS: true, commitSha, error: 줄여(글.trim().split(/\r?\n/).slice(-4).join(' / '), 600) };
}

// ── 단일 트레일러(t2-r3 기둥 B · Fable r4 P1-3) ──────────────────────────────

const 트레일러이름 = 'Synk-Auto-Patch';
const 트레일러ID꼴 = /^[A-Za-z0-9_-]{4,120}$/;
const 실행ID꼴 = /^[A-Za-z0-9_-]{1,80}$/;
const 트레일러줄 = (id, execId) => `${트레일러이름}: ${id} ${execId}`;
const 첫줄 = (v) => String(v ?? '').split(/\r?\n/)[0].trim();

/**
 * 커밋 메시지에 단일 트레일러를 붙인다 — 서버가 만든 메시지 속 Synk-Auto-Patch 줄(가짜 트레일러)은 지우고, 끝 문단이 트레일러 문단(Co-Authored-By 꼴)이면
 *   그 문단 끝에, 아니면 새 끝 문단으로 둔다. 바로올리기의 트레일러앞에가 「관련 시험 건너뜀」 문단을 그 앞에 넣으므로 트레일러는 늘 끝 문단에 남는다.
 */
function 트레일러메시지(메시지, id, execId) {
  if (!트레일러ID꼴.test(String(id)) || !실행ID꼴.test(String(execId))) throw new Error('TRAILER_ID');
  const 본 = String(메시지 ?? '').replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^\s*synk-auto-patch\s*:/i.test(l)).join('\n').replace(/\s+$/, '');
  const 줄 = 트레일러줄(id, execId);
  if (!본) return `${줄}\n`;
  const 문단들 = 본.split(/\n[ \t]*\n/);
  const 끝 = 문단들[문단들.length - 1];
  if (문단들.length > 1 && 끝.split('\n').every((l) => /^[A-Za-z][A-Za-z-]*: \S/.test(l))) 문단들[문단들.length - 1] = `${끝}\n${줄}`;
  else 문단들.push(줄);
  return `${문단들.join('\n\n')}\n`;
}

// ── 격리 워크트리 ────────────────────────────────────────────────────────────

// 글 시험이 읽는 파일은 다 있어야 하므로 큰 그림 폴더만 뺀다(받기.cjs의 사본무늬와 같다). 패치가 건드리는 파일은 다시 넣는다
const 사본무늬 = ['/*', '!/docs/캐릭터/', '!/docs/홍보물/', '!/docs/라디오/', ...['png', 'jpg', 'webp', 'wav', 'mp3', 'mp4'].map((e) => `!/docs/마케팅/**/*.${e}`)];

/** 전용 ref로 origin/master를 받는다(공용 FETCH_HEAD는 옆 세션이 바꿀 수 있어 쓰지 않는다) → { ok, 머리 } */
function 원격받기(c, id, timeout = 180000) {
  const ref = `refs/synk-auto-stage/${id}`;
  const f = git(c.작업본, ['fetch', '-q', '--no-write-fetch-head', 'origin', `+refs/heads/master:${ref}`], { timeout });
  if (f.code !== 0) return { ok: false };
  const 머리 = git(c.작업본, ['rev-parse', '--verify', '-q', ref]).out.trim();
  return /^[0-9a-f]{40}$/.test(머리) ? { ok: true, 머리 } : { ok: false };
}
const ref지우기 = (c, id) => git(c.작업본, ['update-ref', '-d', `refs/synk-auto-stage/${id}`]);

/**
 * 사본 안의 심링크 · 정션(node_modules 등)을 먼저 끊는다 — 사본을 지울 때 링크 너머 원본(공용 작업본의 node_modules)을 따라가 지우지 않게(t2-r3 기둥 A-2).
 *   링크는 따라 들어가지 않고 링크 자체만 지운다. 사본 뿌리의 .git(파일)은 건드리지 않는다.
 */
function 링크끊기(뿌리) {
  const 쌓 = [뿌리];
  while (쌓.length) {
    const d = 쌓.pop();
    let 항목; try { 항목 = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of 항목) {
      const p = path.join(d, e.name);
      let st; try { st = fs.lstatSync(p); } catch { continue; }
      if (st.isSymbolicLink()) { try { fs.unlinkSync(p); } catch { try { fs.rmdirSync(p); } catch { /* 아래 rm이 링크만 지운다 */ } } }
      else if (st.isDirectory() && !(d === 뿌리 && e.name === '.git')) 쌓.push(p);
    }
  }
}

/** 사본 워크트리를 안전하게 치운다 — 링크를 먼저 끊고 git worktree remove, 안 되면 지운 뒤 prune */
function 사본치우기(c, 사본) {
  if (fs.existsSync(사본)) {
    링크끊기(사본);
    if (git(c.작업본, ['worktree', 'remove', '--force', 사본]).code !== 0) fs.rmSync(사본, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  git(c.작업본, ['worktree', 'prune']);
}

/**
 * 치우기 실패(Windows EBUSY · EPERM — 백신 · 색인기가 파일을 쥠)는 이미 끝난 결과(올림 등)를 예외로 덮지 않는다(CB1).
 *   경고만 이 PC 표준 오류와 c.경고들에 남기고, 남은 사본은 다음 회차의 사본열기가 다시 치운다.
 */
function 안전치우기(c, 사본) {
  try { (c.사본치우기 || 사본치우기)(c, 사본); return true; } catch (e) {
    const 코드 = 코드만(e?.code, 'CLEANUP_FAILED');
    try { (c.경고들 ||= []).push(`CLEANUP_FAILED ${코드} ${path.basename(사본)}`); } catch { /* 경고 기록 실패도 막지 않는다 */ }
    try { process.stderr.write(`경고: 대기 사본을 치우지 못했다(${코드}) — ${path.basename(사본)}, 다음 회차에 다시 치운다\n`); } catch { /* 무시 */ }
    return false;
  }
}

/**
 * 주어진 커밋(머리)으로 가벼운 detached 워크트리를 만든다 → { ok, 사본, 머리, 치우기 } 또는 { ok: false, 까닭, 일시 }.
 *   꼬리로 같은 패치의 시험 사본(<id>.시험)과 올리기 사본(<id>.올림)을 가른다. 치우기는 워크트리만 지운다(ref는 부른 쪽이 지운다).
 */
function 사본열기(c, id, 파일들, 머리, 꼬리 = '') {
  const 사본 = path.join(c.자리.사본, 꼬리 ? `${id}.${꼬리}` : id);
  const 치우기 = () => 안전치우기(c, 사본);
  if (fs.existsSync(사본)) 치우기(); // 앞 회차가 중간에 끊긴 사본
  fs.mkdirSync(c.자리.사본, { recursive: true });
  const 실패 = (까닭) => { 치우기(); return { ok: false, 까닭, 일시: true, 머리, 치우기: () => {} }; };
  if (git(c.작업본, ['worktree', 'add', '-q', '--no-checkout', '--detach', 사본, 머리]).code !== 0) return 실패('WORKTREE_FAILED');
  const 무늬 = [...사본무늬, ...(파일들 || []).map((p) => `/${p}`)];
  if (git(사본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 무늬.join('\n') + '\n' }).code !== 0) return 실패('SPARSE_FAILED');
  if (git(사본, ['checkout', '-q', '-f', '--detach', 머리], { timeout: 900000 }).code !== 0) return 실패('CHECKOUT_FAILED');
  return { ok: true, 사본, 머리, 치우기 };
}

/** 사전검증용: origin/master를 받아 그 머리로 사본을 연다. 치우기는 워크트리와 ref를 함께 지운다(finally에서 부른다) */
function 워크트리열기(c, id, 파일들) {
  const 받음 = 원격받기(c, id);
  if (!받음.ok) { ref지우기(c, id); return { ok: false, 까닭: 'FETCH_FAILED', 일시: true, 치우기: () => {} }; }
  const 열림 = 사본열기(c, id, 파일들, 받음.머리);
  if (!열림.ok) { ref지우기(c, id); return 열림; }
  return { ...열림, 치우기: () => { 열림.치우기(); ref지우기(c, id); } };
}

/** 패치의 index 줄에서 패치 뒤 블롭(서버 스테이징 블롭)을 읽는다 → { 경로: 해시 } (전체 또는 7자 이상 앞자리) */
function 패치뒤blob(buf) {
  const 표 = {};
  let 지금 = null;
  for (const l of String(Buffer.isBuffer(buf) ? buf.toString('utf8') : buf || '').split('\n')) {
    const d = /^diff --git a\/(.+) b\/(.+)$/.exec(l);
    if (d) { 지금 = d[2]; continue; }
    const i = /^index [0-9a-f]{7,64}\.\.([0-9a-f]{7,64})(?: \d{6})?$/.exec(l);
    if (i && 지금 && !(지금 in 표)) 표[지금] = i[1];
  }
  return 표;
}

/**
 * 패치의 index 줄에서 패치 앞 블롭(패치를 만든 바탕의 파일 판)을 읽는다 → { 옛경로: 해시 } (t2-r3 GA9).
 *   index 줄이 없는 손 diff와 새 파일(0000000)은 넣지 않는다 — 그런 패치는 오프셋 0 검사만 받는다.
 */
function 패치앞blob(buf) {
  const 표 = {};
  let 지금 = null;
  for (const l of String(Buffer.isBuffer(buf) ? buf.toString('utf8') : buf || '').split('\n')) {
    const d = /^diff --git a\/(.+) b\/(.+)$/.exec(l);
    if (d) { 지금 = d[1]; continue; }
    if (/^@@ /.test(l)) { 지금 = null; continue; } // index 줄은 조각 머리 앞에만 있다
    const i = /^index ([0-9a-f]{7,64})\.\.[0-9a-f]{7,64}(?: \d{6})?$/.exec(l);
    if (i && 지금 && !(지금 in 표) && !/^0+$/.test(i[1])) 표[지금] = i[1];
  }
  return 표;
}

/**
 * 패치의 조각(hunk)을 파일별로 읽는다 → [{ 경로, 조각: [{ 시작, 옛줄[] }] }] (옛줄 = 문맥 ' ' · 삭제 '-' 줄, 첫 글자 뺀 내용).
 *   lib/패치.mjs의 패치읽기와 같은 문법(따옴표 없는 a/ · b/ 경로)만 읽는다. 읽지 못하면 null.
 */
function 조각읽기(buf) {
  const L = String(Buffer.isBuffer(buf) ? buf.toString('utf8') : buf || '').split('\n');
  const 표 = [];
  let 지금 = null;
  for (let i = 0; i < L.length; i += 1) {
    const d = /^diff --git a\/(.+) b\/(.+)$/.exec(L[i]);
    if (d) { 지금 = { 경로: d[2], 조각: [] }; 표.push(지금); continue; }
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(L[i]);
    if (!h) continue;
    if (!지금) return null;
    let a = Number(h[2] ?? 1); let b = Number(h[4] ?? 1);
    const 옛줄 = [];
    while ((a > 0 || b > 0) && i + 1 < L.length) {
      i += 1;
      const l = L[i];
      if (l === '\\ No newline at end of file') continue;
      if (l[0] === ' ') { a -= 1; b -= 1; 옛줄.push(l.slice(1)); } else if (l[0] === '-') { a -= 1; 옛줄.push(l.slice(1)); } else if (l[0] === '+') b -= 1;
      else return null;
    }
    if (a !== 0 || b !== 0) return null;
    지금.조각.push({ 시작: Number(h[1]), 옛줄 });
  }
  return 표;
}

/**
 * 오프셋 0 검사(GB4) — 각 조각의 문맥 · 삭제 줄이 대상 파일의 정확히 oldStart 줄부터 그대로 있는지 본다 → null(통과) 또는 어긋난 경로.
 *   git apply는 문맥이 다른 자리(같은 블록이 여러 번 있는 파일의 다른 블록)에서 맞으면 줄을 옮겨 걸어 버린다 — 그 이동을 0줄로 막는다.
 *   새 파일(oldStart 0)은 볼 것이 없다.
 */
function 오프셋검사(사본, buf) {
  const 표 = 조각읽기(buf);
  if (!표) return '(패치 조각을 읽지 못함)';
  for (const f of 표) {
    let 줄들 = null;
    for (const h of f.조각) {
      if (h.시작 === 0 && !h.옛줄.length) continue;
      if (줄들 === null) {
        let 글;
        try { 글 = fs.readFileSync(path.join(사본, ...f.경로.split('/')), 'utf8'); } catch { return f.경로; }
        줄들 = 글.split('\n');
      }
      const 첫 = Math.max(h.시작, 1) - 1;
      for (let k = 0; k < h.옛줄.length; k += 1) if (줄들[첫 + k] !== h.옛줄[k]) return f.경로;
    }
  }
  return null;
}

/** 줄끝을 붙인 채로 줄을 나눈다('a\nb' → ['a\n', 'b']) */
const 끝붙은줄 = (글) => String(글).match(/[^\n]*\n|[^\n]+$/g) || [];

/**
 * 패치의 조각을 각자 적힌 oldStart 자리에 정확히(오프셋 0) 걸었을 때의 파일 내용과, 조각별 실제 변경(삭제 · 추가) 자리 → { 경로: { 기대, 변경[] } } 또는 null.
 *   변경은 { 옛시작, 옛수 } — 옛 파일에서 지워지는 줄 범위(옛수 0이면 옛시작 줄 바로 뒤에 넣는다)를 git diff --unified=0의 @@ -옛시작,옛수 꼴로 적는다.
 *   조각이 없는 파일(바이너리 · 모드만)은 넣지 않는다. 읽지 못하면 null.
 */
function 제자리기대(사본, buf) {
  const L = String(Buffer.isBuffer(buf) ? buf.toString('utf8') : buf || '').split('\n');
  const 표 = {};
  let 지금 = null;
  for (let i = 0; i < L.length; i += 1) {
    const d = /^diff --git a\/(.+) b\/(.+)$/.exec(L[i]);
    if (d) { 지금 = { 경로: d[2], 조각: [] }; 표[d[2]] = 지금; continue; }
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(L[i]);
    if (!h) continue;
    if (!지금) return null;
    let a = Number(h[2] ?? 1); let b = Number(h[4] ?? 1);
    const 줄 = [];
    while ((a > 0 || b > 0) && i + 1 < L.length) {
      i += 1;
      const l = L[i];
      if (l === '\\ No newline at end of file') { if (줄.length) 줄[줄.length - 1].끝 = ''; continue; }
      if (l[0] === ' ') { a -= 1; b -= 1; } else if (l[0] === '-') a -= 1; else if (l[0] === '+') b -= 1; else return null;
      줄.push({ 꼴: l[0], 글: l.slice(1), 끝: '\n' });
    }
    if (a !== 0 || b !== 0) return null;
    if (i + 1 < L.length && L[i + 1] === '\\ No newline at end of file') { i += 1; if (줄.length) 줄[줄.length - 1].끝 = ''; }
    지금.조각.push({ 시작: Number(h[1]), 옛수: Number(h[2] ?? 1), 줄 });
  }
  const 결과 = {};
  for (const [경로, f] of Object.entries(표)) {
    if (!f.조각.length) continue;
    let 옛 = [];
    if (!(f.조각.length === 1 && f.조각[0].시작 === 0 && f.조각[0].줄.every((x) => x.꼴 === '+'))) {
      try { 옛 = 끝붙은줄(fs.readFileSync(path.join(사본, ...경로.split('/')), 'utf8')); } catch { return null; }
    }
    const 새 = []; const 변경 = [];
    let 커서 = 0; // 옛 줄 번호(0부터)
    // 큰 파일(16만 줄 이상)에서도 호출 스택이 넘치지 않게 펼치기(...) 대신 하나씩 넣는다(t2-r3 GA3)
    const 줄옮기기 = (부터, 까지) => { for (let j = 부터; j < 까지; j += 1) 새.push(옛[j]); };
    for (const h of f.조각) {
      // 문맥 없는 순수 추가(@@ -N,0 +… @@)는 N번째 줄 「뒤」에 넣는다 — 시작 줄 자리가 아니다(t2-r3 GA2)
      const 첫 = h.시작 === 0 ? 0 : (h.옛수 === 0 ? h.시작 : h.시작 - 1);
      if (첫 < 커서 || 첫 > 옛.length) return null;
      줄옮기기(커서, 첫);
      let k = 첫;
      let 묶음 = null;
      const 닫기 = () => { if (묶음) { 변경.push({ 옛시작: 묶음.옛수 ? 묶음.옛시작 : 묶음.옛시작 - 1, 옛수: 묶음.옛수 }); 묶음 = null; } };
      for (const x of h.줄) {
        if (x.꼴 === ' ') { 닫기(); if (옛[k] !== x.글 + x.끝) return null; 새.push(옛[k]); k += 1; }
        else if (x.꼴 === '-') { if (옛[k] !== x.글 + x.끝) return null; 묶음 ||= { 옛시작: k + 1, 옛수: 0 }; 묶음.옛수 += 1; k += 1; }
        else { 묶음 ||= { 옛시작: k + 1, 옛수: 0 }; 새.push(x.글 + x.끝); }
      }
      닫기();
      커서 = k;
    }
    줄옮기기(커서, 옛.length);
    결과[경로] = { 기대: 새.join(''), 변경 };
  }
  return 결과;
}

/** git diff --unified=0 출력에서 파일별 조각 머리의 옛 자리 → { 경로: [{ 옛시작, 옛수 }] } */
function 영문맥조각(글) {
  const 표 = {};
  let 지금 = null;
  for (const l of String(글 || '').split('\n')) {
    const d = /^diff --git a\/(.+) b\/(.+)$/.exec(l);
    if (d) { 지금 = d[2]; 표[지금] ||= []; continue; }
    const h = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/.exec(l);
    if (h && 지금) 표[지금].push({ 옛시작: Number(h[1]), 옛수: Number(h[2] ?? 1) });
  }
  return 표;
}

// git apply --verbose가 조각을 제자리가 아닌 곳에 걸었다고 알리는 꼴(「Hunk #1 succeeded at 25 (offset 12 lines).」 · 「Context reduced to …」 · fuzz)
const 오프셋알림꼴 = /\bHunk #\d+ succeeded at\b|\boffset -?\d+ lines?\b|\bcontext reduced\b|\bfuzz/i;
const 오프셋알림인가 = (글) => String(글 || '').split(/\r?\n/).some((l) => !/^(Checking patch|Applied patch|Applying patch) /.test(l) && 오프셋알림꼴.test(l));

/**
 * 건 뒤 제자리 검사(r2 GA10 ②) → null(통과) 또는 어긋난 경로. 각 파일이 ① 조각을 적힌 oldStart에 정확히 건 내용과 한 바이트도 다르지 않고
 *   ② git diff --unified=0의 실제 변경 조각 옛 자리(@@ -옛시작,옛수)가 패치가 뜻한 삭제 · 추가 자리와 같은지 본다.
 *   ②는 같은 줄이 이어진 곳에서 diff가 변경을 다른 쪽 끝으로 미는 경우를 위해, 자리가 다르면 ①(내용 대조)로 최종 판정한다.
 */
function 제자리확인(사본, 기대표, 파일들) {
  const 실제 = git(사본, ['diff', '--unified=0', '--no-renames', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', '--', ...파일들], { env: { GIT_LITERAL_PATHSPECS: '1' } });
  if (실제.code !== 0) return '(git diff를 읽지 못함)';
  const 조각표 = 영문맥조각(실제.out);
  for (const [경로, { 기대, 변경 }] of Object.entries(기대표)) {
    let 지금 = null;
    try { 지금 = fs.readFileSync(path.join(사본, ...경로.split('/')), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') return 경로; }
    if (지금 === null) { if (기대 !== '') return 경로; continue; }
    const 실 = 조각표[경로] || [];
    const 같은자리 = 실.length === 변경.length && 실.every((x, i) => x.옛시작 === 변경[i].옛시작 && x.옛수 === 변경[i].옛수);
    if (같은자리 && 지금 === 기대) continue;
    // diff가 고른 자리가 다르면 내용으로 최종 판정한다 — 제자리 결과와 한 바이트라도 다르면 옮겨 건 것이다.
    // 한 바이트도 같으면 같은 줄이 이어진 구간에서 diff가 정렬만 달리 고른 것이다(새 파일은 추적 전이라 diff에 나오지 않는다)
    if (지금 !== 기대) return 경로;
  }
  return null;
}

/** git apply --check --verbose의 stderr에서 실제 실패 줄(error: …)을 고른다 — 첫 줄 「Checking patch …」는 까닭이 아니다(t2-r3 GA4) */
function 적용실패줄(err) {
  const 줄들 = String(err || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return 줄들.find((l) => /^error:/i.test(l)) || 줄들.find((l) => !/^(Checking patch|Applied patch|Applying patch|Hunk #\d+ )/i.test(l)) || 줄들[0] || '';
}

/** 사본에 패치를 건다 → { 결과: '건다' | '이미' | '충돌' | '막힘', 까닭 } */
function 패치걸기(사본, buf, 파일들) {
  const 점검 = git(사본, ['apply', '--check', '--verbose', '--whitespace=nowarn', '-'], { input: buf });
  if (점검.code !== 0) {
    if (git(사본, ['apply', '--check', '-R', '--whitespace=nowarn', '-'], { input: buf }).code === 0) {
      // 「이미」는 거꾸로 걸리는 것만으로 정하지 않는다 — HEAD의 블롭이 패치 뒤 스테이징 블롭과 같을 때만이다(t2-r3 기둥 A-3 · GA10)
      // 파일을 지우는 패치(index <옛>..0000000)는 HEAD에 그 경로가 이미 없을 때 「이미」다(CB3)
      const 뒤 = 패치뒤blob(buf);
      const 같음 = 파일들.every((p) => {
        const 기대 = 뒤[p];
        const 지금 = git(사본, ['rev-parse', '--verify', '-q', `HEAD:${p}`]).out.trim();
        if (기대 && /^0+$/.test(기대)) return 지금 === '';
        return Boolean(기대 && /^[0-9a-f]{40,64}$/.test(지금) && 지금.startsWith(기대));
      });
      if (같음) return { 결과: '이미', 까닭: null };
    }
    return { 결과: '충돌', code: 'APPLY_CONFLICT', 까닭: `APPLY_CONFLICT ${적용실패줄(점검.err).slice(0, 200)}` };
  }
  // 패치가 만든 바탕의 파일 판(index <옛>..)이 지금 HEAD의 그 파일 블롭과 다르면, 같은 문맥의 다른 블록이 같은 줄번호에 끼어
  // 깨끗이(오프셋 0으로) 걸려도 엉뚱한 블록을 고칠 수 있다 — 바로 그 판에서 만든 패치만 건다(t2-r3 GA9)
  for (const [경로, 옛] of Object.entries(패치앞blob(buf))) {
    const 지금 = git(사본, ['rev-parse', '--verify', '-q', `HEAD:${경로}`]).out.trim();
    if (!/^[0-9a-f]{40,64}$/.test(지금) || !지금.startsWith(옛)) return { 결과: '충돌', code: 'APPLY_BASE_MISMATCH', 까닭: `APPLY_BASE_MISMATCH ${줄여(경로, 200)}` };
  }
  // 깨끗하게 걸려도 줄 위치가 옮겨져야 걸리는 패치는 엉뚱한 중복 블록을 고칠 수 있다 — 충돌로 격리한다(GB4 · r2 GA10)
  // ① git apply 자신이 오프셋 · fuzz로 걸겠다고 알리면 바로 막는다(파일 끝 같은 줄 구간처럼 oldStart 줄은 맞아도 git이 끝으로 옮겨 거는 경우)
  const 시프트 = (경로) => ({ 결과: '충돌', code: 'APPLY_OFFSET_SHIFTED', 까닭: `APPLY_OFFSET_SHIFTED ${줄여(경로, 200)}` });
  if (오프셋알림인가(`${점검.out}\n${점검.err}`)) return 시프트(/Hunk #\d+ succeeded at[^\n]*/i.exec(점검.err)?.[0] || '(git apply가 오프셋으로 건다)');
  const 어긋남 = 오프셋검사(사본, buf);
  if (어긋남) return 시프트(어긋남);
  const 기대표 = 제자리기대(사본, buf);
  if (!기대표) return 시프트('(패치 조각을 제자리에 맞추지 못함)');
  if (git(사본, ['apply', '--whitespace=nowarn', '-'], { input: buf }).code !== 0) return { 결과: '막힘', code: 'APPLY_FAILED', 까닭: 'APPLY_FAILED' };
  // ② 건 뒤 실제 바뀐 자리 · 내용이 패치가 뜻한 제자리와 같은지 본다 — 1줄이라도 옮겨졌으면 되돌리고 막는다
  const 옮김 = 제자리확인(사본, 기대표, 파일들);
  if (옮김) {
    git(사본, ['checkout', '-q', '-f', '--', ...파일들], { env: { GIT_LITERAL_PATHSPECS: '1' } });
    return 시프트(옮김);
  }
  // 적용한 뒤 실제로 바뀐 파일이 검사한 목록과 한 글자도 다르지 않은지 본다
  const 바뀐 = git(사본, ['status', '--porcelain=v1', '-z', '-uall', '--no-renames']).out.split('\0').filter(Boolean).map((x) => x.slice(3)).sort();
  if (JSON.stringify(바뀐) !== JSON.stringify([...파일들].sort())) return { 결과: '막힘', code: 'APPLIED_FILES_MISMATCH', 까닭: 'APPLIED_FILES_MISMATCH' };
  const 있나 = (x) => { try { return fs.lstatSync(x); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };
  for (const p of 파일들) {
    let here = 사본;
    let 지움 = false;
    for (const part of p.split('/')) {
      here = path.join(here, part);
      const st = 있나(here);
      // 패치가 지운 파일(과 비게 된 폴더)은 정상 삭제다(CA4) — 남은 앞 경로만 링크인지 본다
      if (!st) { 지움 = true; break; }
      if (st.isSymbolicLink()) return { 결과: '막힘', code: 'APPLIED_NOT_FILE', 까닭: 'APPLIED_NOT_FILE' };
    }
    if (!지움 && !fs.lstatSync(here).isFile()) return { 결과: '막힘', code: 'APPLIED_NOT_FILE', 까닭: 'APPLIED_NOT_FILE' };
  }
  return { 결과: '건다', 까닭: null };
}

/**
 * 패치를 건 사본의 파일을 저장소의 줄끝 설정(core.autocrlf · .gitattributes) 그대로 스테이징한다 → { ok, 나무, 변경있음, blobs }.
 *   바로올리기가 별도 인덱스로 add하는 것과 같은 블롭이다. 변경있음이 false면 정규화 뒤 올라갈 것이 0바이트다(GA10 · Fable P1-5).
 *   blobs는 사전검증 · 「이미」 · 원격 판정이 함께 쓰는 스테이징 블롭 해시다(지운 파일은 null).
 */
function 스테이징(사본, 파일들) {
  const 글자 = { GIT_LITERAL_PATHSPECS: '1' };
  if (git(사본, ['add', '--sparse', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: 파일들.join('\0') + '\0', env: 글자, 줄끝설정: true }).code !== 0) return { ok: false };
  const 나무 = git(사본, ['write-tree']).out.trim();
  if (!/^[0-9a-f]{40,64}$/.test(나무)) return { ok: false };
  // 실제로 스테이징 변경이 생긴 파일 집합 — 패치의 대상 파일 가운데 하나라도 정규화(줄끝 등)로 0바이트 변경이 되어 빠졌으면
  // 승인 카드가 보인 변경과 올라갈 변경이 다르므로 변경없음으로 본다(GB3)
  const 차이 = git(사본, ['diff', '--cached', '--name-only', '--no-renames', '-z', 'HEAD', '--']);
  if (차이.code !== 0) return { ok: false };
  const 바뀐 = new Set(차이.out.split('\0').filter(Boolean));
  const 빠진 = 파일들.filter((p) => !바뀐.has(p));
  const blobs = Object.fromEntries(파일들.map((p) => [p, null]));
  for (const 줄 of git(사본, ['ls-files', '-s', '-z', '--', ...파일들], { env: 글자 }).out.split('\0')) {
    const m = /^\d{6} ([0-9a-f]{40,64}) 0\t(.+)$/.exec(줄);
    if (m && m[2] in blobs) blobs[m[2]] = m[1];
  }
  return { ok: true, 나무, 변경있음: 바뀐.size > 0 && 빠진.length === 0, 빠진, blobs };
}

/** 공개검사에 줄 머리 커밋을 스테이징한 나무로 객체만 만든다(어느 가지 · HEAD도 움직이지 않는다) */
function 머리커밋(사본, 바탕, 나무, 메시지) {
  const 이름 = { GIT_AUTHOR_NAME: 'synk-auto-stage', GIT_AUTHOR_EMAIL: 'synk-auto-stage@example.invalid', GIT_COMMITTER_NAME: 'synk-auto-stage', GIT_COMMITTER_EMAIL: 'synk-auto-stage@example.invalid' };
  const r = git(사본, ['commit-tree', 나무, '-p', 바탕, '-F', '-'], { input: `${메시지}\n`, env: 이름 });
  const 머리 = r.out.trim();
  return r.code === 0 && /^[0-9a-f]{40}$/.test(머리) ? 머리 : null;
}

// 지문에 넣는 설정 열쇠(CB2) — 보안 · 실행 · 줄끝 · push 대상에 영향을 주는 것만. 다른 세션의 git worktree add · git switch가 바꾸는
// branch.* · worktree 기록은 넣지 않는다(오탐으로 승인 반영을 막지 않게)
const 지문설정꼴 = /^(core\.(hookspath|fsmonitor|sshcommand|autocrlf|eol|safecrlf|attributesfile|gitproxy|askpass)|filter\..+|include\..+|includeif\..+|remote\.origin\.(url|pushurl|receivepack)|url\..+\.(insteadof|pushinsteadof)|protocol\..+)$/i;

/** 설정 파일 하나에서 지문 열쇠만 고른 줄(파일에 적힌 순서 그대로 — 같은 열쇠의 여러 줄 순서가 바뀌어도 지문이 달라진다, r2 GA3) → 배열. 파일이 없으면 [], 읽지 못하면 null */
function 지문설정줄(파일) {
  if (!fs.existsSync(파일)) return [];
  const r = git(os.tmpdir(), ['config', '--file', 파일, '--list', '-z']);
  if (r.code !== 0) return null;
  return r.out.split('\0').filter(Boolean).map((x) => { const i = x.indexOf('\n'); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]; })
    .filter(([k]) => 지문설정꼴.test(k)).map(([k, v]) => `${k.toLowerCase()}=${v}`);
}

/**
 * 공용 .git의 보안 · 실행 · 줄끝 설정 지문(Fable r4 P1-6 · CB2) → 16진 문자열 또는 null(판정 불가).
 *   config · config.worktree에서는 지문설정꼴 열쇠(core.hooksPath · core.fsmonitor · core.sshCommand · core.autocrlf · core.eol · core.safecrlf ·
 *   filter.* · include.* · remote.origin.url …)만, 그리고 info/attributes · hooks/ 폴더 전체를 잰다.
 *   시험 앞뒤로 재어 다르면 시험이 공용 git 설정이나 훅을 바꾼 것이다 — 그 뒤의 git(push 포함)을 믿을 수 없으니 멈춘다.
 */
function git설정지문(c) {
  const 공 = git(c.작업본, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const 뿌리 = 공.code === 0 ? 공.out.trim() : '';
  if (!뿌리 || !fs.existsSync(뿌리)) return null;
  const h = crypto.createHash('sha256');
  for (const 이름 of ['config', 'config.worktree']) {
    const 줄 = 지문설정줄(path.join(뿌리, 이름));
    if (줄 === null) return null;
    h.update(`${이름}\0설정\0${줄.join('\0')}\0`);
  }
  const 넣기 = (rel) => {
    const f = path.join(뿌리, rel);
    let st; try { st = fs.lstatSync(f); } catch { h.update(`${rel}\0없음\0`); return; }
    if (st.isSymbolicLink()) { h.update(`${rel}\0링크\0${fs.readlinkSync(f)}\0`); return; }
    if (st.isDirectory()) {
      h.update(`${rel}\0폴더\0`);
      for (const n of fs.readdirSync(f).sort()) 넣기(path.join(rel, n));
      return;
    }
    h.update(`${rel}\0파일\0${st.mode}\0`); h.update(fs.readFileSync(f)); h.update('\0');
  };
  try { for (const rel of [path.join('info', 'attributes'), 'hooks']) 넣기(rel); } catch { return null; }
  return h.digest('hex');
}

// ── 대기 패치 읽기 ───────────────────────────────────────────────────────────

/** 대기 폴더 하나를 읽어 다시 검사한다 → { ok, m, buf, 검, 관문, code, error } */
async function 대기읽기(dir, id) {
  const { 패치검사 } = await 패치모듈();
  let m = null; let buf = Buffer.alloc(0);
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { /* 아래 */ }
  try { buf = fs.readFileSync(path.join(dir, 'patch.diff')); } catch { /* 아래 */ }
  let 검 = 패치검사(m, buf);
  if (검.ok && m.patchId !== id) 검 = { ok: false, code: 'PATCH_ID', error: 'PATCH_ID: 폴더 이름과 다르다' };
  if (!검.ok) return { ok: false, m, buf, 검, code: 검.code, error: 검.error };
  const 관문 = 관문자체수정검사(검.files);
  if (!관문.ok) return { ok: false, m, buf, 검, 관문, code: 관문.code, error: `${관문.code}: ${관문.blocked.join(', ')}` };
  return { ok: true, m, buf, 검, 관문 };
}

function 통계(검) {
  let 더함 = 0; let 뺌 = 0;
  for (const f of 검.parsed || []) { 더함 += f.added.length; 뺌 += f.removed.length; }
  return { 파일수: 검.files.length, 더함, 뺌 };
}

/**
 * 충돌/로 옮기고 까닭을 남긴다. 알림을 주면 버튼 없는 무음 안내를 한 번 보내고 알림.json을 남긴다(받기의 막힘알리기가 다시 보내지 않게).
 *   까닭.json의 까닭은 정형 코드뿐이다(받기의 막힘알리기가 이 값을 텔레그램에 싣는다, t2-r2 GA11). 도구 출력 원문은 가린 상세로만 이 PC에 둔다.
 */
function 충돌로(c, dir, id, { code, 까닭, blocked, 알림글, 실패시험 }) {
  const 끝 = 옮기기(dir, c.자리.충돌, id, c.지금());
  const 코드 = 코드만(code || 까닭, 'BLOCKED');
  const 상세 = 까닭 && String(까닭).trim() !== 코드 ? 가리기(줄여(까닭, 400), 400) : null;
  // 실패한 시험 이름은 가린 1~3줄만 이 PC의 까닭.json에 둔다(t2-r3 GA5) — 받기의 막힘알리기는 까닭(정형 코드)만 싣는다
  const 시험들 = Array.isArray(실패시험) ? 실패시험.slice(0, 3).map((x) => 가리기(줄여(x, 160), 160)) : [];
  원자JSON(path.join(끝, '까닭.json'), { 까닭: 코드, code: 코드, ...(상세 ? { 상세 } : {}), ...(blocked ? { blocked } : {}), ...(시험들.length ? { 실패시험: 시험들 } : {}), at: new Date(c.지금()).toISOString() });
  let 알림 = null;
  if (알림글) {
    try { 알림 = c.알림(가리기(알림글)); } catch { 알림 = null; }
    if (알림?.ok) 원자JSON(path.join(끝, '알림.json'), { at: new Date(c.지금()).toISOString() });
  }
  return { 자리: 끝, 알림: Boolean(알림?.ok) };
}

// 미리보기 · 목록은 공유 액션 state에 한 바이트도 쓰지 않는다(GA7)
const 액션읽기옵션 = (c, 읽기전용 = c.미리보기) => ({ ...c.액션옵션, 지금: c.지금(), ...(읽기전용 ? { 읽기전용: true } : {}) });
const 액션조회 = (c, id, 지문, 읽기전용 = c.미리보기) => {
  try {
    return c.액션.목록(액션읽기옵션(c, 읽기전용)).filter((it) => it.kind === 종류 && it.refId === id && (!지문 || it.fingerprint === 지문));
  } catch { return []; }
};

// ── 요약 카드 ────────────────────────────────────────────────────────────────

function 요약카드(m, 검, 결과) {
  const 수 = 결과.통계;
  const 파일줄 = 검.files.slice(0, 15).map((f) => `  - ${f}`);
  if (검.files.length > 15) 파일줄.push(`  - 그 밖 ${검.files.length - 15}개`);
  const 문법 = 결과.문법.파일.length ? `문법 통과(파일 ${결과.문법.파일.length}개)` : '문법 검사할 코드 파일 없음';
  const 공개 = 결과.공개.켜짐 === false ? '공개 검사 대상 아님' : '공개 검사 통과';
  const 시험 = 결과.시험.실행 ? '관련 시험 통과' : '코드가 들어 있어 시험은 승인한 뒤 올릴 때 돌려요';
  const 줄 = [
    '[자동화 서버] 서버가 만든 변경을 미리 검사했어요. 반영할까요?',
    `작업: ${m.jobId}`,
    `패치: ${m.patchId}`,
    `커밋 메시지: ${m.commitMessage}`,
    `바뀐 파일 ${수.파일수}개, 더한 줄 +${수.더함} / 뺀 줄 -${수.뺌}, ${결과.pureData ? '문서와 데이터만 바꿔요' : '코드가 들어 있어요'}`,
    ...파일줄,
    `검사 결과: 패치 형식 통과, 최신 master에 깨끗하게 붙음, ${문법}, ${공개}, ${시험}`,
  ];
  if (검.files.some((f) => /^experiences\/path-/.test(f)))줄.push('PATH 화면 자료가 바뀌어요. 반영한 뒤 synk.im에 보이려면 공개(tools/공개.js)를 따로 해야 해요.');
  줄.push('승인하면 최신 master에 다시 붙여 시험을 돌린 뒤 올리고, 버리면 지우지 않고 거절 폴더에 보관해요.');
  return 줄.join('\n');
}

/**
 * 검증 실패 카드 — 검증결과.json의 자유 문자열(실패[] · 오류 글 · 시험 출력)은 한 글자도 쓰지 않고, 구조화된 안전 필드(문법.ok · 문법.오류[].파일(패치 파일만) · 줄(숫자) ·
 *   종류(화이트리스트) · 공개.ok · 걸림수 · 시험.ok · 완주)로 고정 문구를 새로 짠다(t2-r2 GA6 · GA11). 옛 판이 원문을 남긴 검증결과.json을 다시 보내도 원문은 나가지 않는다.
 */
function 실패카드(m, 결과) {
  const 패치파일 = new Set(Array.isArray(m?.files) ? m.files.filter((f) => typeof f === 'string') : []);
  const 수 = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  const 줄 = [];
  const 문 = 결과?.문법;
  if (문 && 문.ok === false) {
    const 오류 = Array.isArray(문.오류) ? 문.오류 : [];
    const 위치 = 오류.filter((x) => x && 패치파일.has(x.파일)).slice(0, 10)
      .map((x) => `${x.파일}${수(x.줄) ? `:${x.줄}` : ''}${x.일시 === true ? ' (검사 시간 초과)' : 오류종류표.has(x.종류) ? ` (${x.종류})` : ''}`);
    줄.push(`- 문법 검사를 통과하지 못했어요${위치.length ? `: ${위치.join(', ')}` : ''}`);
  }
  const 공 = 결과?.공개;
  if (공 && 공.ok === false) {
    const 파일 = (Array.isArray(공.걸린파일) ? 공.걸린파일 : []).filter((f) => 패치파일.has(f)).slice(0, 10);
    줄.push(`- 공개 검사에 걸렸어요${수(공.걸림수) ? `(${공.걸림수}건)` : ''}${파일.length ? `: ${파일.join(', ')}` : ''}`);
  }
  const 시 = 결과?.시험;
  if (시 && 시.실행 === true && 시.ok !== true) 줄.push(시.완주 === false ? '- 관련 시험을 끝까지 돌지 못했어요' : '- 관련 시험이 깨졌어요');
  if (!줄.length) 줄.push('- 검사를 통과하지 못했어요');
  const 패치 = ID꼴.test(String(m?.patchId)) ? m.patchId : '(알 수 없는 패치)';
  const 작업 = /^[a-z][a-z0-9-]{1,40}$/.test(String(m?.jobId)) ? m.jobId : '(알 수 없는 작업)';
  return 가리기(`[자동화 서버] 서버가 만든 변경을 미리 검사했는데 통과하지 못해 승인 요청을 보내지 않았어요.\n작업: ${작업}\n패치: ${패치}\n${줄.join('\n')}\n보기: node tools/자동화서버/받기.cjs --패치보기 ${패치}\n버리려면: node tools/자동화서버/대기패치처리.cjs --거절 ${패치}`);
}

// ── 사전검증 ─────────────────────────────────────────────────────────────────

async function 승인요청(c, dir, m, 검, 결과) {
  const 보냄 = await c.액션.보내기({
    kind: 종류, refId: m.patchId, fingerprint: m.patchSha256, text: 요약카드(m, 검, 결과), okLabel: '✅ 시험·반영 승인', noLabel: '🗑️ 버리기',
    // repoRoot — 이 대기 폴더를 가진 작업본의 정규화 실경로. 공용 작업본 · 운영 사본이 같은 액션 state를 볼 때 남의 승인을 클레임하지 않게(GB2)
    meta: { patchId: m.patchId, jobId: m.jobId, files: 검.files, commitMessage: m.commitMessage, pureData: 결과.pureData, ...(실경로(c.작업본) ? { repoRoot: 실경로(c.작업본) } : {}) },
    ...(c.대상 ? { 대상: c.대상 } : {}), ...c.액션옵션,
  });
  const 기록 = { ok: Boolean(보냄?.ok), ...(보냄?.token ? { token: 보냄.token } : {}), ...(보냄?.duplicate ? { duplicate: true } : {}), ...(보냄?.ok ? {} : { error: 줄여(보냄?.error || '보내지 못함') }), at: new Date(c.지금()).toISOString() };
  원자JSON(path.join(dir, '검증결과.json'), { ...결과, 승인요청: 기록 });
  return 기록;
}

/** 검증 실패 경보를 보내고 성공하면 알림.json을 남긴다 → 보냈나 */
function 실패알리기(c, dir, m, 결과) {
  let r = null; try { r = c.알림(실패카드(m, 결과)); } catch { r = null; }
  if (!r?.ok) return false;
  원자JSON(path.join(dir, '알림.json'), { patchSha256: m.patchSha256, at: new Date(c.지금()).toISOString() });
  return true;
}

/** 거절/<id>/에 manifest.json · patch.diff가 모두 있고 그 patch.diff의 SHA-256이 대기본 m.patchSha256과 같은가(GB5) */
function 거절보존같은가(c, id, m) {
  const 방 = path.join(c.자리.거절, id);
  if (!fs.existsSync(path.join(방, 'manifest.json'))) return false;
  let 바이트 = null;
  try { 바이트 = fs.readFileSync(path.join(방, 'patch.diff')); } catch { return false; }
  return typeof m?.patchSha256 === 'string' && /^[0-9a-f]{64}$/.test(m.patchSha256) && sha256(바이트) === m.patchSha256;
}

async function 검증하나(c, id, 요약) {
  const dir = path.join(c.자리.대기, id);
  const 읽음 = await 대기읽기(dir, id);
  const { m, buf, 검 } = 읽음;
  if (!읽음.ok) {
    const 관문 = 읽음.code === 'GATE_SELF_MODIFICATION';
    if (c.미리보기) { 요약.push({ id, 할일: `격리(${읽음.code})` }); return; }
    const 알림글 = 관문
      ? `[자동화 서버] 서버가 만든 변경이 관문이나 핵심 자동화 파일을 고치려 해서 자동 반영에서 빼 두었어요. 사람이 직접 봐야 해요.\n패치: ${id}\n걸린 파일: ${읽음.관문.blocked.slice(0, 10).join(', ')}\n보기: node tools/자동화서버/받기.cjs --패치보기 ${id}`
      : `[자동화 서버] 대기 패치가 검사를 통과하지 못해 따로 두었어요.\n패치: ${id}\n까닭: ${코드만(읽음.code, 'PATCH_CHECK_FAILED')}\n보기: node tools/자동화서버/받기.cjs --패치보기 ${id}`;
    const r = 충돌로(c, dir, id, { code: 읽음.code, 까닭: 읽음.error, blocked: 관문 ? 읽음.관문.blocked : undefined, 알림글 });
    요약.push({ id, 할일: `격리(${읽음.code})`, 알림: r.알림 });
    return;
  }
  // 거절해 보존한 패치를 받기가 다시 둔 것 — 보존본이 온전하고(manifest · patch.diff 둘 다) 그 patch.diff 지문이 이 대기본과 같을 때만
  // 이 사본을 치운다. 불완전하거나 다른 내용이면 지우지 않고 새 대기 패치로 정상 검증한다(GB5)
  if (거절보존같은가(c, id, m)) {
    if (!c.미리보기) fs.rmSync(dir, { recursive: true, force: true });
    요약.push({ id, 할일: '이미 거절함' });
    return;
  }
  // 같은 (kind, patchId, patchSha256) 승인 요청이 이미 있으면 다시 검사하지 않는다.
  // 다만 발송 결과를 모른 채 5분 유예가 지난 sending은 유실된 발송으로 보고 다시 보낸다(GA9 — 보내기가 낡은 예약을 치우고 새로 보낸다)
  const 유예 = Number(c.액션.발송유예ms) || 5 * 60_000;
  const 낡은발송 = (it) => it.status === 'sending' && !(c.지금() - Date.parse(it.sentAt || 0) < 유예);
  const 있던 = 액션조회(c, id, m.patchSha256).filter((it) => it.status !== 'superseded' && !낡은발송(it));
  if (있던.length) { 요약.push({ id, 할일: `승인 요청 있음(${있던.at(-1).status})` }); return; }
  const 앞결과 = JSON파일(path.join(dir, '검증결과.json'));
  const 표 = path.join(dir, '알림.json');
  if (앞결과 && 앞결과.patchSha256 === m.patchSha256 && 앞결과.ok === false && !앞결과.일시오류) {
    // 영구 실패 — 경보를 이미 보냈으면 그만, 첫 경보가 실패했으면(알림.json 없음) 경보만 다시 보낸다(GA10 · CA1)
    if (JSON파일(표)?.patchSha256 === m.patchSha256) { 요약.push({ id, 할일: '검증 실패(앞서 알림)' }); return; }
    if (c.미리보기) { 요약.push({ id, 할일: '검증 실패 경보 다시' }); return; }
    const 알렸나 = 실패알리기(c, dir, m, 앞결과);
    요약.push({ id, 할일: 알렸나 ? '검증 실패 경보 다시 보냄' : '검증 실패 경보 못 보냄', 알림: 알렸나 });
    return;
  }
  if (c.미리보기) { 요약.push({ id, 할일: '검증' }); return; }

  const 순수 = 순수데이터패치인가(검.files);
  const 열림 = 워크트리열기(c, id, 검.files);
  if (!열림.ok) { 요약.push({ id, 할일: `미룸(${열림.까닭})` }); return; }
  try {
    // 같은 origin/master 머리에서 이미 통과했고 승인 요청만 못 보냈다면 보내기만 다시 한다
    if (앞결과 && 앞결과.ok === true && 앞결과.patchSha256 === m.patchSha256 && 앞결과.originHead === 열림.머리) {
      const 보냄 = await 승인요청(c, dir, m, 검, 앞결과);
      요약.push({ id, 할일: 보냄.ok ? '승인 요청' : `승인 요청 못 보냄(${보냄.error})` });
      return;
    }
    const 걸림 = 패치걸기(열림.사본, buf, 검.files);
    if (걸림.결과 === '이미') {
      원자JSON(path.join(c.자리.적용, `${id}.json`), { id, 결과: '이미', 파일: 검.files, originHead: 열림.머리, at: new Date(c.지금()).toISOString() });
      fs.rmSync(dir, { recursive: true, force: true });
      요약.push({ id, 할일: '이미 반영됨' });
      return;
    }
    if (걸림.결과 !== '건다') {
      const r = 충돌로(c, dir, id, {
        code: 걸림.code, 까닭: 걸림.까닭,
        알림글: `[자동화 서버] 서버가 만든 변경이 최신 master와 부딪쳐 따로 두었어요. 사람이 직접 봐야 해요.\n패치: ${id}\n까닭: ${코드만(걸림.code, 'APPLY_FAILED')}\n보기: node tools/자동화서버/받기.cjs --패치보기 ${id}`,
      });
      요약.push({ id, 할일: `격리(${걸림.code})`, 알림: r.알림 });
      return;
    }
    // 저장소 줄끝 설정으로 스테이징해 실제로 올라갈 바이트가 있는지 본다 — 바로올리기와 같은 블롭 기준(GA10 · Fable P1-5)
    const 판 = c.스테이징(열림.사본, 검.files);
    if (!판?.ok) { 요약.push({ id, 할일: '미룸(STAGE_FAILED)' }); return; }
    if (!판.변경있음) {
      const r = 충돌로(c, dir, id, {
        code: 'NO_EFFECTIVE_CHANGE', 까닭: 'NO_EFFECTIVE_CHANGE 줄끝 정규화 뒤 master와 달라지는 것이 없다',
        알림글: `[자동화 서버] 서버가 만든 변경을 master에 붙여 보니 달라지는 것이 없어(줄끝만 다른 변경 등) 따로 두었어요.\n패치: ${id}\n까닭: NO_EFFECTIVE_CHANGE\n보기: node tools/자동화서버/받기.cjs --패치보기 ${id}`,
      });
      요약.push({ id, 할일: '격리(NO_EFFECTIVE_CHANGE)', 알림: r.알림 });
      return;
    }
    const 결과 = {
      patchId: id, jobId: m.jobId, patchSha256: m.patchSha256, originHead: 열림.머리, at: new Date(c.지금()).toISOString(),
      pureData: 순수, 통계: 통계(검), 문법: null, 공개: null, 시험: { 실행: false }, 실패: [], 스테이징blob: 판.blobs,
    };
    // 검증결과.json · 경보에는 구조화된 안전 필드만 둔다 — 도구 출력 원문(소스 줄 · 걸린 글귀 · 시험 출력)은 남기지 않는다(t2-r2 GA6 · GA11)
    const 문 = c.문법검사(열림.사본, 검.files);
    결과.문법 = {
      ok: Boolean(문?.ok), 파일: Array.isArray(문?.파일) ? 문.파일 : [], ...(문?.일시 ? { 일시: true } : {}),
      오류: (Array.isArray(문?.오류) ? 문.오류 : []).map((x) => {
        const 줄 = Number.isInteger(x?.줄) && x.줄 > 0 ? x.줄 : null;
        const 종류 = 오류종류표.has(x?.종류) ? x.종류 : null;
        const 파일 = 검.files.includes(x?.파일) ? x.파일 : '(패치 밖 경로)';
        return { 파일, 줄, 종류, 글: `${파일}${줄 ? `:${줄}` : ''}${x?.일시 ? ' (검사 시간 초과)' : ` (${종류 || 'UnknownError'})`}`, ...(x?.일시 ? { 일시: true } : {}) };
      }),
    };
    if (!결과.문법.ok) 결과.실패.push(`문법 오류: ${결과.문법.오류.map((x) => x.글).join('; ') || '위치 모름'}`);
    const 머리 = 머리커밋(열림.사본, 열림.머리, 판.나무, m.commitMessage);
    const 공 = 머리 ? c.공개검사(열림.사본, 열림.머리, 머리, 검.files) : { ok: false, 오류: 'SCAN_COMMIT_FAILED' };
    결과.공개 = {
      ok: Boolean(공?.ok), 켜짐: typeof 공?.켜짐 === 'boolean' ? 공.켜짐 : null, 걸림수: Number.isInteger(공?.걸림수) ? 공.걸림수 : 0,
      ...(Array.isArray(공?.걸린파일) ? { 걸린파일: 공.걸린파일.filter((f) => 검.files.includes(f)).slice(0, 10) } : {}),
      ...(공?.ok ? {} : { 오류: 코드만(공?.오류, 'PUBLIC_SCAN_FAILED') }), ...(공?.일시 ? { 일시: true } : {}),
    };
    if (!결과.공개.ok) 결과.실패.push(`공개 검사 걸림: ${결과.공개.오류}${결과.공개.걸림수 ? ` ${결과.공개.걸림수}건` : ''}`);
    if (순수 && 결과.실패.length === 0) {
      let t;
      try { t = await c.관련시험(열림.사본, 검.files, { timeout: 시험한도ms, 새파일: 새파일들(열림.사본, 열림.머리, 검.files) }); } catch { t = { ok: false, 완주: false, 오류: 'TEST_ERROR' }; }
      결과.시험 = {
        실행: true, ok: Boolean(t?.ok), 완주: t?.완주 !== false, ...(t?.ok ? {} : { 오류: 코드만(t?.오류, 'TEST_FAILED') }), ...(t?.일시 ? { 일시: true } : {}),
        ...(Array.isArray(t?.실패시험) && t.실패시험.length ? { 실패시험: t.실패시험.slice(0, 3).map((x) => 가리기(줄여(x, 160), 160)) } : {}),
      };
      if (!t?.ok) 결과.실패.push(`관련 시험 깨짐: ${결과.시험.오류}`);
    }
    결과.ok = 결과.실패.length === 0;
    if (!결과.ok) {
      // 시간 초과 같은 일시 오류뿐이면 영구 실패로 굳히지 않고 다음 회차에 다시 검증한다(GA10)
      const 일시 = Boolean(결과.문법?.일시 || 결과.공개?.일시 || 결과.시험?.일시);
      const 영구 = (결과.문법?.오류 || []).some((x) => !x.일시) || (결과.공개 && !결과.공개.ok && !결과.공개.일시) || (결과.시험?.실행 && !결과.시험.ok && !결과.시험.일시);
      if (일시 && !영구) {
        원자JSON(path.join(dir, '검증결과.json'), { ...결과, 일시오류: true });
        요약.push({ id, 할일: '검증 미룸(일시 오류)', 실패: 결과.실패 });
        return;
      }
      원자JSON(path.join(dir, '검증결과.json'), 결과);
      const 알렸나 = JSON파일(표)?.patchSha256 === m.patchSha256 ? false : 실패알리기(c, dir, m, 결과);
      요약.push({ id, 할일: '검증 실패', 실패: 결과.실패, 알림: 알렸나 });
      return;
    }
    const 보냄 = await 승인요청(c, dir, m, 검, 결과);
    요약.push({ id, 할일: 보냄.ok ? '승인 요청' : `승인 요청 못 보냄(${보냄.error})` });
  } finally { 열림.치우기(); }
}

async function 사전검증본체(c) {
  const 요약 = [];
  for (const id of 아이디들(c.자리.대기)) {
    if (!fs.existsSync(path.join(c.자리.대기, id, 'manifest.json'))) continue;
    try { await 검증하나(c, id, 요약); } catch (e) { 요약.push({ id, 할일: `실패(${줄여(e?.code || e?.message || e, 120)})` }); }
  }
  return 요약;
}

// ── 승인처리 ─────────────────────────────────────────────────────────────────

/** 실행재시도로 failed가 되면 실행완료를 부를 수 없으므로 같은 격리 규칙을 지켜 원래 메시지에 직접 답장한다 */
async function 답장하기(c, item, 글) {
  if (!item?.message_id || !item.chat_id) return { ok: false, skipped: true };
  const A = c.액션; const o = c.액션옵션;
  try {
    const 판 = A.격리판정({ env: o.env, 상태파일: o.상태파일 });
    if (!판.ok) return { ok: false, error: 판.error };
    const 망 = A.격리망검사(판, o.env, o.fetchImpl);
    if (망) return { ok: false, error: 망.error };
    return await require('../lib/텔레그램시안.js').답장보내기(item.chat_id, item.message_id, 줄여(글, 3900), { fetchImpl: o.fetchImpl || fetch, env: o.env });
  } catch (e) { return { ok: false, error: 줄여(e?.message || e, 200) }; }
}

async function 거절하나(c, it, 요약) {
  const id = it.refId;
  if (c.미리보기) { 요약.push({ id, 할일: '거절 보관' }); return; }
  const 클 = c.액션.거절클레임(it.token, { kind: 종류, refId: id, fingerprint: it.fingerprint, ...c.액션옵션, 지금: c.지금() });
  if (!클?.ok) { 요약.push({ id, 할일: `거절 클레임 못 함(${줄여(클?.error, 100)})` }); return; }
  const dir = path.join(c.자리.대기, id);
  let 자리 = null;
  if (ID꼴.test(id) && fs.existsSync(path.join(dir, 'manifest.json'))) {
    자리 = 옮기기(dir, c.자리.거절, id, c.지금());
    원자JSON(path.join(자리, '거절.json'), { id, token: it.token, fingerprint: it.fingerprint, 어디서: '텔레그램', at: new Date(c.지금()).toISOString() });
  }
  const 완 = await c.액션.실행완료(it.token, {
    execId: 클.execId, status: 'done_rejected', summary: 자리 ? '거절 폴더에 보관' : '대기 패치가 이미 없음',
    replyText: 자리 ? `버렸어요. 반영하지 않았고, 패치는 지우지 않고 거절 폴더에 보관했어요.\n${id}` : `버렸어요. 대기 패치는 이미 정리돼 있었어요.\n${id}`, ...c.액션옵션,
  });
  요약.push({ id, 할일: '거절 보관', 완료: Boolean(완?.ok) });
}

// 바로올리기를 부르기 전 단계(초기 fetch · 사본 · 예산 부족)만 실행재시도로 돌린다. 바로올리기를 부른 뒤의 실패(시간 초과 · 원격 조회 실패 ·
// unable to access 같은 네트워크 오류 · 알 수 없는 종료)는 push가 실제로 됐을 수 있으므로 늘 needs_reconciliation으로 사람에게 넘긴다(t2-r2 GA10).

/** 커밋의 파일 blob이 기대(지운 파일은 null)와 모두 같은가 */
function blob같은가(c, 커밋, 기대) {
  for (const [p, blob] of Object.entries(기대)) {
    const r = git(c.작업본, ['rev-parse', '--verify', '-q', `${커밋}:${p}`]);
    if ((r.code === 0 ? r.out.trim() : null) !== blob) return false;
  }
  return true;
}

/**
 * 끝 커밋에서 거슬러 올라가며(바탕이 있으면 바탕..끝) 맞춤(줄)을 만족하는 트레일러 줄이 있는 커밋을 찾는다 → { ok, 일치: [{ 커밋, 줄들 }] } 또는 { ok: false }(조회 실패 = 알 수 없음).
 */
function 트레일러커밋들(c, 끝, 맞춤, { 바탕 = null, 최대 = 2000, timeout = 원격확인ms } = {}) {
  const r = git(c.작업본, ['log', `--max-count=${최대}`, '--format=%H%x00%B%x1e', 바탕 ? `${바탕}..${끝}` : 끝, '--'], { timeout });
  if (r.code !== 0) return { ok: false };
  const 일치 = [];
  for (const 칸 of r.out.split('\x1e')) {
    const [h, 글 = ''] = 칸.replace(/^\s+/, '').split('\0');
    if (!/^[0-9a-f]{40,64}$/.test(h || '')) continue;
    const 줄들 = 글.split('\n').map((l) => l.replace(/\r$/, '')).filter(맞춤);
    if (줄들.length) 일치.push({ 커밋: h, 줄들 });
  }
  return { ok: true, 일치 };
}

/** 부모 커밋 P 위에 승인 바이트(메모리 패치)를 별도 인덱스로 걸어 만든 나무 → 해시 또는 null(깨끗하게 걸리지 않음) */
function 부모위패치나무(c, P, buf) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-auto-stage-idx-'));
  try {
    const env = { GIT_INDEX_FILE: path.join(d, 'index') };
    if (git(c.작업본, ['read-tree', P], { env }).code !== 0) return null;
    if (git(c.작업본, ['apply', '--cached', '--whitespace=nowarn', '-'], { input: buf, env }).code !== 0) return null;
    const t = git(c.작업본, ['write-tree'], { env });
    return t.code === 0 ? t.out.trim() : null;
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

/** git patch-id --stable → 해시 또는 null */
function 패치ID(c, 입력) {
  const r = git(c.작업본, ['patch-id', '--stable'], { input: 입력 });
  const m = /^([0-9a-f]{40,64})\s/.exec(r.out);
  return r.code === 0 && m ? m[1] : null;
}

/**
 * 트레일러가 붙은 커밋이 승인한 바로 그 변경인가(t2-r3 기둥 B-3 · Fable P1-3 · GA2) → { ok, 합침, 까닭 }.
 *   부모 하나 · 바뀐 파일 집합 = 승인 파일. 부모가 beforeHead면 커밋 나무 = 시험한 스테이징 나무(testTreeSha)여야 한다.
 *   부모가 다르면(다른 세션이 먼저 올려 바로올리기가 3방향으로 합침) 부모 위에 승인 바이트를 건 나무가 커밋 나무와 같거나, patch-id(--stable)가 같아야 한다.
 */
function 커밋검증(c, 커밋, { beforeHead, testTreeSha, files, buf }) {
  const 부모들 = git(c.작업본, ['rev-list', '--parents', '-n', '1', 커밋]).out.trim().split(/\s+/).slice(1);
  if (부모들.length !== 1) return { ok: false, 까닭: 'MERGE_COMMIT' };
  const P = 부모들[0];
  const 바뀐 = git(c.작업본, ['diff-tree', '-r', '--name-only', '--no-renames', '--no-commit-id', '-z', P, 커밋]).out.split('\0').filter(Boolean).sort();
  if (JSON.stringify(바뀐) !== JSON.stringify([...files].sort())) return { ok: false, 까닭: 'FILES_MISMATCH' };
  const 나무 = git(c.작업본, ['rev-parse', '--verify', '-q', `${커밋}^{tree}`]).out.trim();
  if (beforeHead && P === beforeHead && testTreeSha) return 나무 === testTreeSha ? { ok: true, 합침: false } : { ok: false, 까닭: 'TREE_MISMATCH' };
  const 합침 = Boolean(beforeHead) && P !== beforeHead;
  if (나무 && 부모위패치나무(c, P, buf) === 나무) return { ok: true, 합침 };
  const 가 = 패치ID(c, buf);
  const 나 = 패치ID(c, git(c.작업본, ['diff-tree', '-p', '--full-index', '--no-renames', '--no-color', P, 커밋]).out);
  if (가 && 가 === 나) return { ok: true, 합침 };
  return { ok: false, 까닭: 'PATCH_MISMATCH' };
}

const 시도파일 = (c, id) => path.join(c.자리.적용, `${id}.시도.json`);
const 시도들 = (c, id) => { const v = JSON파일(시도파일(c, id)); return Array.isArray(v?.attempts) ? v.attempts.filter((a) => a && typeof a === 'object') : []; };
/** 적용/<id>.시도.json에 이번 시도를 덮어쓰지 않고 더한다(t2-r3 GA12 · Fable P1-4) */
function 시도적기(c, id, m, 시도) {
  원자JSON(시도파일(c, id), { id, patchSha256: m.patchSha256, attempts: [...시도들(c, id), { patchSha256: m.patchSha256, ...시도 }] });
}
/**
 * 시도의 패치 지문 — 그 시도에 적은 값만 쓴다(GB6 · r2 GA11). 파일 머리의 patchSha256은 마지막으로 적은 시도의 지문이라
 *   지문 B 시도가 더해진 뒤 옛 시도 A(지문 없는 구버전)에 빌려주면 A가 B의 지문을 가진 것으로 오판한다 — 없으면 null(복구로 인정하지 않는다).
 */
const 시도지문 = (c, id, a) => (typeof a?.patchSha256 === 'string' && a.patchSha256 ? a.patchSha256 : null);

const 확인필요 = (code, 까닭) => ({ 결과: '확인필요', code, 까닭: `${code} ${까닭}` });

/**
 * 새 시도 전에 원격(beforeHead까지)에 이 patchId의 트레일러(과거 모든 execId)가 이미 있는지 본다(Fable P1-4) → null(없음) 또는 결과.
 *   하나만 있고 그 커밋이 승인 변경과 맞으면 다시 올리지 않고 올림으로 복구한다. 둘 이상 · 맞지 않음은 사람에게. 조회 실패는 push 전이라 미룬다.
 */
function 앞시도복구(c, id, { beforeHead, files, buf, patchSha256 }) {
  const 접두 = `${트레일러이름}: ${id} `;
  const 찾 = 트레일러커밋들(c, beforeHead, (l) => l.startsWith(접두) && 실행ID꼴.test(l.slice(접두.length)), { timeout: 60000 });
  if (!찾.ok) return { 결과: '미룸', 까닭: 'REMOTE_LOG_FAILED', 글: 'REMOTE_LOG_FAILED', 전송전: true };
  if (!찾.일치.length) return null;
  if (찾.일치.length > 1 || 찾.일치[0].줄들.length !== 1) return 확인필요('DUPLICATE_TRAILER', `origin/master에 이 패치의 트레일러 커밋이 ${찾.일치.length}개 있다`);
  const { 커밋, 줄들 } = 찾.일치[0];
  const execId = 줄들[0].slice(접두.length);
  const 시도 = 시도들(c, id).find((a) => a.execId === execId) || null;
  // 앞선 시도는 이 PC가 같은 패치 바이트로 적은 기록이 있을 때만 복구로 인정한다 — 지문이 다르거나 기록이 없으면 사람에게(GB6)
  if (!시도) return 확인필요('COMMIT_MISMATCH', `앞선 시도(${execId})의 트레일러 커밋 ${커밋.slice(0, 12)}이 있지만 이 PC에 그 시도 기록이 없다`);
  if (시도지문(c, id, 시도) !== patchSha256) return 확인필요('COMMIT_MISMATCH', `앞선 시도(${execId})의 패치 지문이 지금 승인한 패치와 다르다`);
  const 검 = 커밋검증(c, 커밋, { beforeHead: 시도.beforeHead || null, testTreeSha: 시도.testTreeSha || null, files, buf });
  if (!검.ok) return 확인필요('COMMIT_MISMATCH', `앞선 시도(${execId})의 트레일러 커밋 ${커밋.slice(0, 12)}이 승인한 변경과 다르다(${검.까닭})`);
  return { 결과: '올림', 머리: beforeHead, 커밋, 합침: 검.합침, 복구: true, execId };
}

/**
 * 올린 뒤 원격 단일 판정표(t2-r3 기둥 B-3) → { ok, 머리, 전진, 일치[], 같음 } 또는 { ok: false }(알 수 없음).
 *   fetch(30초) → beforeHead가 새 머리의 조상인지 → beforeHead..머리 커밋 가운데 트레일러 줄이 정확히 「Synk-Auto-Patch: <id> <execId>」인 커밋.
 *   같음 — 새 머리의 승인 파일 스테이징 블롭이 기대와 같다(누가 올렸든).
 */
function 올린뒤확인(c, id, { execId, beforeHead, 기대 }) {
  const r = 원격받기(c, id, 원격확인ms);
  if (!r.ok) return { ok: false };
  const 머리 = r.머리;
  if (머리 !== beforeHead && git(c.작업본, ['merge-base', '--is-ancestor', beforeHead, 머리], { timeout: 원격확인ms }).code !== 0) return { ok: false };
  const 전진 = 머리 !== beforeHead;
  const 줄 = 트레일러줄(id, execId);
  const 찾 = 전진 ? 트레일러커밋들(c, 머리, (l) => l === 줄, { 바탕: beforeHead }) : { ok: true, 일치: [] };
  if (!찾.ok) return { ok: false };
  return { ok: true, 머리, 전진, 일치: 찾.일치.map((x) => x.커밋), 같음: blob같은가(c, 머리, 기대) };
}

/**
 * 승인 반영 본체(t2-r3 기둥 A · B, Fable r4 P1-1~P1-6) — buf는 승인처리 첫머리에 한 번 읽어 지문을 맞춘 메모리 바이트다.
 *   ① origin/master를 받아 beforeHead 고정 → 앞 시도 트레일러 복구 확인
 *   ② 시험 사본(beforeHead + buf) 스테이징 → testTreeSha · 무변경이면 NO_EFFECTIVE_CHANGE → .git 지문 → 관련 시험(트리 정리) → .git 지문 → 사본 치움
 *   ③ 올리기 사본(같은 beforeHead + 같은 buf) 스테이징 = testTreeSha 확인 → 남은 만료 확인 → commit-tree <testTreeSha> -p <beforeHead>(단일 트레일러)
 *      → commitSha를 시도에 기록 → git push origin <commitSha>:refs/heads/master(fast-forward만). 주입한 올리기가 있으면 그것을 부른다(시험 · 옛 길).
 *   ④ 원격 판정표. CAS push가 끝을 알리고 거절됐으면(원격 움직임 · 네트워크) 아무것도 올라가지 않았으니 push 전 일시 오류로 다시 하고,
 *      끝을 모르면(시간 초과) · 주입한 올리기가 실패했으면 실행재시도 없이 사람에게 넘긴다.
 */
async function 반영하기(c, id, 검, m, buf, execId, 만료시각, dir) {
  const 남은 = () => 만료시각 - c.지금();
  const 예산미룸 = { 결과: '미룸', 까닭: 'TIME_BUDGET', 글: 'TIME_BUDGET', 전송전: true };
  const 받음 = 원격받기(c, id);
  if (!받음.ok) { ref지우기(c, id); return { 결과: '미룸', 까닭: 'FETCH_FAILED', 글: 'FETCH_FAILED', 전송전: true }; }
  const beforeHead = 받음.머리;
  try {
    const 복구 = 앞시도복구(c, id, { beforeHead, files: 검.files, buf, patchSha256: m.patchSha256 });
    if (복구) return 복구;

    // ② 시험 전용 사본
    const 일 = 사본열기(c, id, 검.files, beforeHead, '시험');
    if (!일.ok) return { 결과: '미룸', 까닭: 일.까닭, 글: 일.까닭, 전송전: true };
    let testTreeSha = null; let t = null;
    try {
      const 걸림 = 패치걸기(일.사본, buf, 검.files);
      if (걸림.결과 === '이미') return { 결과: '이미', 머리: beforeHead };
      if (걸림.결과 !== '건다') return { 결과: '막힘', code: 코드만(걸림.code || 걸림.까닭, 'APPLY_FAILED'), 까닭: 걸림.까닭 };
      const 판 = c.스테이징(일.사본, 검.files);
      if (!판?.ok) return { 결과: '미룸', 까닭: 'STAGE_FAILED', 글: 'STAGE_FAILED', 전송전: true };
      if (!판.변경있음) return 무변경(id);
      testTreeSha = 판.나무;
      const 시험한도 = Math.min(시험한도ms, 남은() - 올리기한도ms - 올리기여유ms - 올림사본준비ms);
      if (시험한도 < 60_000) return 예산미룸;
      const 앞지문 = git설정지문(c);
      if (!앞지문) return { 결과: '미룸', 까닭: 'GIT_CONFIG_UNKNOWN', 글: 'GIT_CONFIG_UNKNOWN', 전송전: true };
      try { t = await c.관련시험(일.사본, 검.files, { timeout: 시험한도, 새파일: 새파일들(일.사본, beforeHead, 검.files) }); } catch { t = { ok: false, 완주: false, 오류: 'TEST_ERROR' }; }
      // 시험이 공용 .git의 설정 · 훅을 바꿨으면 그 뒤의 git(바로올리기 포함)을 믿을 수 없다 — 올리지 않고 사람에게(Fable P1-6)
      if (git설정지문(c) !== 앞지문) {
        return { 결과: '막힘', code: 'GIT_CONFIG_TAMPERED', 까닭: 'GIT_CONFIG_TAMPERED 관련 시험 뒤 공용 .git의 config · hooks 지문이 바뀌었다',
          안내: `반영하지 않았어요. 관련 시험이 돌고 나서 저장소의 git 설정이나 훅이 바뀐 것을 발견해 올리지 않고 패치를 따로 두었어요. 사람이 저장소 설정을 확인해 주세요.\n${id}\n까닭: GIT_CONFIG_TAMPERED` };
      }
    } finally { 일.치우기(); }
    if (!t?.ok || t.완주 === false) {
      const 코드 = t?.완주 === false ? 'TEST_INCOMPLETE' : 'TEST_FAILED';
      const 실패시험 = Array.isArray(t?.실패시험) ? t.실패시험.slice(0, 3).map((x) => 가리기(줄여(x, 160), 160)) : [];
      // 이 PC 기록(검증결과.json · 까닭.json)에만 실패한 시험 이름을 둔다 — 답장에는 정형 코드만(GA5)
      try { const v = JSON파일(path.join(dir, '검증결과.json')) || {}; 원자JSON(path.join(dir, '검증결과.json'), { ...v, 승인시험: { ok: false, 완주: t?.완주 !== false, 오류: 코드, 실패시험, at: new Date(c.지금()).toISOString() } }); } catch { /* 기록 실패는 막지 않는다 */ }
      return { 결과: '막힘', code: 'TEST_FAILED', 까닭: `TEST_FAILED ${코드}`, 실패시험, 안내: `반영하지 않았어요. 승인 뒤 관련 시험을 끝까지 통과하지 못해 올리지 않고 패치를 따로 두었어요.\n${id}\n까닭: TEST_FAILED` };
    }

    // ③ 올리기 전용 사본 — 완전히 새로 열어 같은 beforeHead에 같은 메모리 바이트를 건다
    const 둘 = 사본열기(c, id, 검.files, beforeHead, '올림');
    if (!둘.ok) return { 결과: '미룸', 까닭: 둘.까닭, 글: 둘.까닭, 전송전: true };
    try {
      const 걸림 = 패치걸기(둘.사본, buf, 검.files);
      if (걸림.결과 !== '건다') return { 결과: '막힘', code: 'TREE_MISMATCH', 까닭: `TREE_MISMATCH 올리기 사본에 다시 걸지 못했다(${코드만(걸림.code || 걸림.까닭, 'APPLY_FAILED')})` };
      const 판 = c.스테이징(둘.사본, 검.files);
      if (!판?.ok) return { 결과: '미룸', 까닭: 'STAGE_FAILED', 글: 'STAGE_FAILED', 전송전: true };
      if (판.나무 !== testTreeSha) {
        return { 결과: '막힘', code: 'TREE_MISMATCH', 까닭: 'TREE_MISMATCH 올리기 사본의 스테이징 나무가 시험한 나무와 다르다',
          안내: `반영하지 않았어요. 올리려는 내용이 시험한 내용과 한 바이트라도 달라 올리지 않고 패치를 따로 두었어요.\n${id}\n까닭: TREE_MISMATCH` };
      }
      if (!판.변경있음) return 무변경(id);
      if (남은() < 올리기한도ms + 올리기여유ms) return 예산미룸;
      const 메시지 = 트레일러메시지(m.commitMessage, id, execId);
      const 시작 = new Date(c.지금()).toISOString();
      let u;
      if (c.올리기) {
        // 주입한 올리기(시험 · 옛 바로올리기 길) — 여기부터 push가 됐을 수 있다. 부르기 전에 시도를 누적 기록한다
        시도적기(c, id, m, { execId, beforeHead, testTreeSha, startedAt: 시작 });
        try { u = await c.올리기(둘.사본, 검.files, 메시지, { timeout: Math.min(올리기한도ms, 남은() - 올리기여유ms) }); } catch (e) { u = { ok: false, 불확실: true, error: `UPLOAD_EXCEPTION ${코드만(e?.code, '')}`.trim() }; }
      } else {
        // 기본 길: 시험한 testTreeSha 그대로 beforeHead 위에 커밋을 만들고(commitSha를 시도에 먼저 적고) fast-forward로만 push한다(GA1 · GB1 · CB6)
        const 커밋 = CAS커밋(둘.사본, 메시지, { beforeHead, testTreeSha });
        if (!커밋.ok) return { 결과: '막힘', code: 커밋.code, 까닭: `${커밋.code} 시험한 나무로 커밋을 만들지 못했다` };
        // 올릴 바로 그 커밋(beforeHead..commitSha)을 push 직전에 공개 검사로 다시 본다 — 사전검증 뒤 master에서 공개 예외가 빠졌어도
        // 지금 규칙에 걸리는 커밋은 절대 올리지 않는다(r2 GA1). 일시 오류(시간 초과)는 push 전이라 미룬다
        let 공;
        try { 공 = c.공개검사(둘.사본, beforeHead, 커밋.commitSha, 검.files); } catch { 공 = { ok: false, 오류: 'PUBLIC_SCAN_FAILED' }; }
        if (!공?.ok) {
          if (공?.일시) return { 결과: '미룸', 까닭: 'PUBLIC_SCAN_RETRY', 글: 'PUBLIC_SCAN_RETRY', 전송전: true };
          const 걸림수 = Number.isInteger(공?.걸림수) ? 공.걸림수 : 0;
          return { 결과: '막힘', code: 'PUBLIC_SCAN_FAILED', 까닭: `PUBLIC_SCAN_FAILED 올리기 직전 공개 검사에 걸렸다(${코드만(공?.오류, 'PUBLIC_SCAN_FAILED')}${걸림수 ? ` ${걸림수}건` : ''})`,
            안내: `반영하지 않았어요. 올리기 직전에 공개 검사를 다시 해 보니 공개 저장소에 올리면 안 되는 내용이 걸려 올리지 않고 패치를 따로 두었어요.\n${id}\n까닭: PUBLIC_SCAN_FAILED` };
        }
        // 공개 검사가 실행권을 써 버렸을 수 있다 — push 직전에 남은 시간을 다시 보고 모자라면 push 없이 미룬다(t2-r3 GA1)
        if (남은() - 올리기여유ms < 1000) return 예산미룸;
        시도적기(c, id, m, { execId, beforeHead, testTreeSha, commitSha: 커밋.commitSha, startedAt: 시작 });
        u = CAS푸시(둘.사본, 커밋.commitSha, { beforeHead, timeout: Math.min(올리기한도ms, 남은() - 올리기여유ms) });
      }
      return 원격판정(c, id, { u, execId, beforeHead, testTreeSha, 기대: 판.blobs, files: 검.files, buf });
    } finally { 둘.치우기(); }
  } finally { ref지우기(c, id); }
}

function 무변경(id) {
  return { 결과: '막힘', code: 'NO_EFFECTIVE_CHANGE', 까닭: 'NO_EFFECTIVE_CHANGE 스테이징(줄끝 정규화 포함) 뒤 master와 달라지는 것이 없다',
    안내: `반영하지 않았어요. 패치를 붙여 보니 master와 달라지는 것이 없어 커밋이 생기지 않았어요. 패치는 따로 두었으니 사람이 확인해 주세요.\n${id}` };
}

/**
 * 바로올리기 뒤 원격 단일 판정표(t2-r3 기둥 B-3 · GA2 · GA8 · Fable P1-3 · P1-4).
 *   원격 조회 실패 → needs_reconciliation(알 수 없음 — 트레일러 없음이 아니다). 트레일러 커밋 2개 이상 → needs_reconciliation.
 *   1개 → 커밋검증이 맞으면 올림(부모가 beforeHead가 아니면 합침 표시), 아니면 COMMIT_MISMATCH.
 *   0개 → 시간 초과 · 신호(불확실)면 needs_reconciliation. 원격 스테이징 블롭이 승인 변경과 같으면 이미(사람이 먼저 반영 — 올림으로 세지 않는다).
 *         바로올리기 성공인데 origin이 그대로거나 「올릴 것 없음」이면 NO_EFFECTIVE_CHANGE, 그 밖의 성공은 COMMIT_MISMATCH.
 *         바로올리기 실패는 origin이 그대로이고 늘실패로 분류될 때만 PUSH_FAILED, 그 밖은 needs_reconciliation.
 */
function 원격판정(c, id, { u, execId, beforeHead, testTreeSha, 기대, files, buf }) {
  const 확인 = 올린뒤확인(c, id, { execId, beforeHead, 기대 });
  // CAS push가 non-fast-forward로 거절됐다 — git이 거절한 것이니 아무것도 올라가지 않았다. 시험하는 사이 원격이 움직였으므로 미시험 합침을 올리지 않고
  // push 전 일시 오류(REMOTE_MOVED)로 실행재시도 → 다음 회차가 새 origin/master를 beforeHead로 잡아 다시 걸고 시험을 끝까지 돈 뒤 CAS push한다(GA1 · GB1)
  if (u?.CAS && !u.ok && u.원격움직임 && !(확인.ok && (확인.일치.length || 확인.같음))) return { 결과: '미룸', 까닭: 'REMOTE_MOVED', 글: 'REMOTE_MOVED', 전송전: true };
  if (!확인.ok) return 확인필요('NEEDS_RECONCILIATION', `바로올리기 ${u?.ok ? '성공' : '실패'} 뒤 origin/master를 다시 읽지 못했다(알 수 없음)`);
  if (확인.일치.length > 1) return 확인필요('DUPLICATE_TRAILER', `origin/master에 이번 실행의 트레일러 커밋이 ${확인.일치.length}개 있다`);
  if (확인.일치.length === 1) {
    const 커밋 = 확인.일치[0];
    // CAS push는 정확히 만든 그 커밋만 올린다 — 원격의 트레일러 커밋이 다른 커밋이면 사람에게
    if (u?.commitSha && 커밋 !== u.commitSha) return 확인필요('COMMIT_MISMATCH', `트레일러 커밋 ${커밋.slice(0, 12)}이 이번에 만든 커밋 ${u.commitSha.slice(0, 12)}과 다르다`);
    const 검 = 커밋검증(c, 커밋, { beforeHead, testTreeSha, files, buf });
    if (!검.ok) return 확인필요('COMMIT_MISMATCH', `트레일러 커밋 ${커밋.slice(0, 12)}이 승인한 변경과 다르다(${검.까닭})`);
    // 들어간 것은 확실하지만 바로올리기가 시험을 끝까지 못 본 채 올렸다 — 올림으로 세지 않고 사람에게(GA9)
    if (u?.시험미완주 || 미완주인가(u?.출력)) return 확인필요('TEST_INCOMPLETE_AT_PUSH', `커밋 ${커밋.slice(0, 12)}은 들어갔지만 바로올리기의 시험이 끝까지 돌지 않았다`);
    return { 결과: '올림', 머리: 확인.머리, 커밋, 합침: 검.합침 };
  }
  if (u?.불확실) return 확인필요('NEEDS_RECONCILIATION', '바로올리기가 끝을 알리지 않고 멈췄고(시간 초과 · 신호) 이번 실행의 트레일러 커밋이 없다');
  const 올릴것없음 = /올릴 것 없음/.test(String(u?.출력 || ''));
  if (확인.같음 && (!u?.ok || 올릴것없음 || !확인.전진)) return { 결과: '이미', 머리: 확인.머리 };
  // CAS push가 끝을 알리고(불확실 아님) 실패했고 원격에 이번 커밋이 없다 — 아무것도 올라가지 않았다(CAS는 정확히 그 커밋만 올리므로 끝난 뒤 늦게 들어가지 않는다).
  // 늘 같은 까닭(훅 거절 · 보호 가지)은 막힘, 그 밖(네트워크 등)은 push 전 일시 오류로 다시 한다
  if (u?.CAS && !u.ok && !u.불확실) {
    const 분류CAS = 받기모듈().올리기실패(String(u.error || ''));
    if (분류CAS.결과 === '막힘') return { 결과: '막힘', code: 'PUSH_FAILED', 까닭: 분류CAS.까닭 };
    return { 결과: '미룸', 까닭: 'PUSH_RETRY', 글: 'PUSH_RETRY', 전송전: true };
  }
  if (u?.ok) {
    if (!확인.전진 || 올릴것없음) return 무변경(id);
    return 확인필요('COMMIT_MISMATCH', '바로올리기는 성공했지만 origin/master에 이번 실행의 트레일러 커밋이 없다');
  }
  const 분류 = 받기모듈().올리기실패(String(u?.error || ''));
  if (!확인.전진 && 분류.결과 === '막힘') return { 결과: '막힘', code: 'PUSH_FAILED', 까닭: 분류.까닭 };
  // 바로올리기 출력 꼬리는 이 PC의 까닭.json 상세에만 가려 남는다(충돌로가 가린다) — 텔레그램에는 정형 코드만
  return 확인필요('NEEDS_RECONCILIATION', `바로올리기를 부른 뒤 실패해 push 여부를 알 수 없다 — ${줄여(String(u?.error || '').split(/\r?\n/).slice(0, 3).join(' / '), 200)}`);
}

async function 승인하나(c, it, 요약) {
  const id = it.refId;
  if (c.미리보기) { 요약.push({ id, 할일: '반영' }); return; }
  const 클 = c.액션.실행클레임(it.token, { kind: 종류, refId: id, fingerprint: it.fingerprint, ...c.액션옵션, 지금: c.지금() });
  if (!클?.ok) { 요약.push({ id, 할일: `실행 클레임 못 함(${줄여(클?.error, 100)})` }); return; }
  // 만료는 클레임한 때부터 45분이다 — 시험 · 올리기 예산을 모두 그 안에서 잰다(GA5 · Fable r4 P2)
  const 만료시각 = c.지금() + 액션만료ms;
  const execId = 클.execId;
  const 항목 = 클.item || it;
  const 마감 = async (status, 글, 더 = {}) => {
    try {
      const r = await c.액션.실행완료(it.token, { execId, status, replyText: 글, ...더, ...c.액션옵션 });
      return { ok: Boolean(r?.ok), error: r?.ok ? null : 줄여(r?.error || '실행완료 거절', 160) };
    } catch (e) { return { ok: false, error: 줄여(e?.message || e, 160) }; }
  };
  const dir = path.join(c.자리.대기, id);
  if (!ID꼴.test(id) || !fs.existsSync(path.join(dir, 'manifest.json'))) {
    const 적용 = ID꼴.test(id) ? JSON파일(path.join(c.자리.적용, `${id}.json`)) : null;
    if (적용) { await 마감('done', `이미 반영돼 있어요.\n${id}`, { summary: `이미 ${적용.결과 || '반영'}` }); 요약.push({ id, 할일: '이미 반영됨' }); return; }
    await 마감('failed', `반영하지 못했어요. 대기 패치가 더는 없어요(거절했거나 따로 옮겨졌어요).\n${id}`, { error: 'PENDING_PATCH_MISSING' });
    요약.push({ id, 할일: '실패(PENDING_PATCH_MISSING)' });
    return;
  }
  // 트레일러에 싣는 patchId · execId 꼴(Fable P1-3) — 영숫자 · 하이픈 · 밑줄만
  if (!트레일러ID꼴.test(id) || !실행ID꼴.test(String(execId || ''))) {
    await 마감('failed', `반영하지 않았어요. 패치 이름이나 실행 번호의 모양이 올바르지 않아요.\n${id}`, { error: 'TRAILER_ID' });
    요약.push({ id, 할일: '실패(TRAILER_ID)' });
    return;
  }
  // 승인한 그 패치인지 다시 본다 — 패치 바이트는 여기서 한 번만 읽고(대기읽기) 이후에는 이 메모리 바이트만 쓴다(Fable P1-1)
  const 읽음 = await 대기읽기(dir, id);
  const 지문 = sha256(읽음.buf);
  if (지문 !== it.fingerprint || 읽음.m?.patchSha256 !== it.fingerprint) {
    await 마감('failed', `반영하지 않았어요. 승인한 뒤에 패치 내용이 바뀌었어요(지문 불일치). 새로 검사해서 다시 물어볼게요.\n${id}`, { error: 'FINGERPRINT_MISMATCH' });
    요약.push({ id, 할일: '실패(FINGERPRINT_MISMATCH)' });
    return;
  }
  if (!읽음.ok) {
    충돌로(c, dir, id, { code: 읽음.code, 까닭: 읽음.error, blocked: 읽음.관문?.blocked });
    await 마감('failed', `반영하지 않았어요. 다시 검사하니 막혔어요(${코드만(읽음.code)}). 따로 두었어요.\n${id}`, { error: 코드만(읽음.code) });
    요약.push({ id, 할일: `실패(${코드만(읽음.code)})` });
    return;
  }
  const { m, 검 } = 읽음;
  const buf = Buffer.from(읽음.buf); // 승인 바이트 사본 — 디스크의 patch.diff는 다시 읽지 않는다
  let 결과;
  try { 결과 = await 반영하기(c, id, 검, m, buf, execId, 만료시각, dir); }
  catch (e) { 결과 = 확인필요('NEEDS_RECONCILIATION', `반영 중 예외(${코드만(e?.code, 'EXCEPTION')})`); }

  if (결과.결과 === '올림' || 결과.결과 === '이미') {
    // push 직후 적용/ 기록을 먼저 남기고, 실행완료가 받아들여진 것을 확인한 뒤에만 대기본을 지운다(GA5)
    const 적용파일 = path.join(c.자리.적용, `${id}.json`);
    const 기록 = {
      id, 결과: 결과.결과, 파일: 검.files, token: it.token, execId: 결과.execId || execId, ...(결과.커밋 ? { 커밋: 결과.커밋 } : {}), ...(결과.머리 ? { originHead: 결과.머리 } : {}),
      ...(결과.합침 ? { 합침: true } : {}), ...(결과.복구 ? { 복구: true } : {}), at: new Date(c.지금()).toISOString(),
    };
    원자JSON(적용파일, { ...기록, 완료: null });
    const 표식 = 결과.합침 ? ' (원격 변경과 합쳐져 올라갔어요)' : '';
    const 글 = 결과.결과 === '올림'
      ? `반영했어요. ${결과.복구 ? '앞선 시도에서 이미 올라간 커밋을 확인했어요' : '시험을 통과해 master에 올렸어요'}${표식}.\n${id}\n${첫줄(m.commitMessage)}`
      : `이미 master에 들어 있는 변경이라 그대로 정리했어요.\n${id}`;
    const 완 = await 마감('done', 글, { summary: `${결과.결과}${결과.합침 ? '(합침)' : ''}` });
    if (완.ok) {
      원자JSON(적용파일, { ...기록, 완료: true });
      fs.rmSync(dir, { recursive: true, force: true });
      요약.push({ id, 할일: 결과.결과 === '올림' ? '반영' : '이미 반영됨', 완료: true });
      return;
    }
    // 실행완료가 거절됐다(45분 만료로 needs_reconciliation이 됐거나 state를 못 씀) — 대기본을 조용히 지우지 않고 적용/<id>.대기본/으로 보존하고 경고를 남긴다
    let 보존 = null;
    try { 보존 = 옮기기(dir, c.자리.적용, `${id}.대기본`, c.지금()); } catch { 보존 = null; }
    const 경고 = `ACTION_COMPLETE_REJECTED 변경은 master에 ${결과.결과 === '올림' ? '반영했지만' : '이미 있지만'} 승인 버튼 상태를 완료로 바꾸지 못했다(${완.error || '까닭 모름'})`;
    원자JSON(적용파일, { ...기록, 완료: false, 경고, ...(보존 ? { 보존: path.basename(보존) } : {}) });
    let 알림 = null;
    try { 알림 = c.알림(가리기(`[자동화 서버] 서버가 만든 변경을 master에 ${결과.결과 === '올림' ? '반영했는데' : '이미 들어 있어 정리했는데'} 승인 버튼을 완료로 바꾸지 못했어요. 다시 올리지 않으니 버튼 상태만 확인해 주세요.\n패치: ${id}\n까닭: ACTION_COMPLETE_REJECTED`)); } catch { 알림 = null; }
    요약.push({ id, 할일: 결과.결과 === '올림' ? '반영(완료 기록 못 함)' : '이미 반영됨(완료 기록 못 함)', 완료: false, 경고: 'ACTION_COMPLETE_REJECTED', 알림: Boolean(알림?.ok) });
    return;
  }
  if (결과.결과 === '확인필요') {
    // push 됐는지(또는 무엇이 올라갔는지) 모른다 — 운영자가 그사이 되돌렸을 수 있으니 다시 올리지 않고 사람에게 넘긴다(GA4 · GA10)
    const 코드 = 코드만(결과.code, 'NEEDS_RECONCILIATION');
    충돌로(c, dir, id, { code: 코드, 까닭: 결과.까닭 });
    const 완 = await 마감('needs_reconciliation', `반영이 끝났는지 확인하지 못했어요. 다시 올리지 않고 멈췄으니 origin/master에 이 커밋이 들어갔는지 사람이 확인해 주세요.\n${id}\n${첫줄(m.commitMessage)}\n까닭: ${코드}`, { error: 코드 });
    요약.push({ id, 할일: '확인 필요(needs_reconciliation)', 완료: 완.ok });
    return;
  }
  if (결과.결과 === '미룸') {
    if (!결과.전송전) {
      충돌로(c, dir, id, { code: 'NEEDS_RECONCILIATION', 까닭: `NEEDS_RECONCILIATION ${결과.글 || 결과.까닭}` });
      const 완 = await 마감('needs_reconciliation', `반영이 끝났는지 확인하지 못했어요. 다시 올리지 않고 멈췄으니 사람이 확인해 주세요.\n${id}\n까닭: NEEDS_RECONCILIATION`, { error: 'NEEDS_RECONCILIATION' });
      요약.push({ id, 할일: '확인 필요(needs_reconciliation)', 완료: 완.ok });
      return;
    }
    // 바로올리기를 부르기 전 단계의 일시 실패만 여기에 온다
    const 코드 = 코드만(결과.글 || 결과.까닭, 'RETRY');
    const 재 = c.액션.실행재시도(it.token, { execId, maxRetries: 재시도상한, error: 코드, ...c.액션옵션, 지금: c.지금() });
    if (재?.ok && 재.status === 'approved') { 요약.push({ id, 할일: `미룸(${재.retryCount}/${재시도상한})` }); return; }
    if (재?.ok && 재.status === 'failed') {
      충돌로(c, dir, id, { code: 'PUSH_FAILED', 까닭: `PUSH_FAILED ${코드} (연속 ${재.retryCount}번)` });
      await 답장하기(c, 재.item || 항목, `반영하지 못했어요. 올리기 전 단계의 잠깐 실패가 ${재.retryCount}번 이어져 멈추고 패치를 따로 두었어요.\n${id}\n까닭: ${코드}`);
      요약.push({ id, 할일: '실패(재시도 한도)' });
      return;
    }
    요약.push({ id, 할일: `재시도 기록 못 함(${줄여(재?.error, 100)})` });
    return;
  }
  // 막힘 — 다시 해도 같은 까닭으로 막힌다
  const 막힘코드 = 코드만(결과.code || 결과.까닭, 'PUSH_FAILED');
  충돌로(c, dir, id, { code: 막힘코드, 까닭: 결과.까닭, 실패시험: 결과.실패시험 });
  await 마감('failed', 결과.안내 || `반영하지 못했어요. 패치를 따로 두었어요.\n${id}\n까닭: ${막힘코드}`, { error: 막힘코드 });
  요약.push({ id, 할일: `실패(${막힘코드})` });
}

/** 이 작업본과 같은 액션 state를 보는 다른 운영 경로(공용 작업본 · 운영 사본) 가운데 이 작업본이 아닌 것 → 경로 배열 */
function 다른운영경로들(c) {
  const 후보 = [];
  let 공용 = c.공용;
  if (!공용) { try { 공용 = 공용작업본(c.작업본); } catch { 공용 = null; } }
  if (공용) 후보.push(공용);
  let 운영 = c.운영사본경로;
  if (운영 === undefined) { try { 운영 = require('../운영사본.js').찾기(c.작업본).운영사본; } catch { 운영 = null; } }
  if (운영) 후보.push(운영);
  const 나 = [];
  for (const p of 후보) if (typeof p === 'string' && p && !같은실경로(p, c.작업본) && !나.some((q) => 같은실경로(q, p))) 나.push(p);
  return 나;
}

/**
 * 이 승인(거절) 카드가 이 작업본의 대기 패치 것인가(GB2) → true(내 것) · false(다른 사본의 것 — 클레임하지 않는다).
 *   공용 작업본과 운영 사본은 같은 텔레그램 액션 state를 본다. 카드의 meta.repoRoot(보낸 작업본의 실경로)가 있으면 그것만 본다.
 *   repoRoot가 없는 구버전 카드는 먼저 이 작업본의 대기/<id>/manifest.json을 본다(r2 GA9). 여기 없고 다른 운영 경로(공용 작업본 · 운영 사본)의
 *   대기에 있으면 — 이 작업본에 옛 충돌 · 거절 · 적용 흔적이 있더라도 — 그 사본의 카드다. 어느 대기에도 없을 때만 이 작업본의 흔적으로 정한다.
 *   이 작업본이 운영 사본인데 공용 작업본 대기에도 그 패치가 있으면 공용 작업본에 맡긴다.
 */
function 내카드인가(c, it) {
  const 뿌리 = it?.meta?.repoRoot;
  if (typeof 뿌리 === 'string' && 뿌리) return 같은실경로(뿌리, c.작업본);
  const id = String(it?.refId || '');
  if (!ID꼴.test(id)) return false;
  const 있다 = (방) => fs.existsSync(path.join(방, id, 'manifest.json'));
  if (!있다(c.자리.대기)) {
    if (다른운영경로들(c).some((p) => 있다(path.join(p, '.tmp', '자동화서버', '대기패치')))) return false;
    return fs.existsSync(path.join(c.자리.적용, `${id}.json`)) || 있다(c.자리.거절) || 있다(c.자리.충돌);
  }
  let 운영 = false;
  try { 운영 = Boolean((c.운영사본판정 || require('../운영사본.js').운영사본인가)(c.작업본)); } catch { 운영 = false; }
  if (!운영) return true;
  let 공용 = c.공용;
  if (!공용) { try { 공용 = 공용작업본(c.작업본); } catch { 공용 = null; } }
  if (!공용 || 같은실경로(공용, c.작업본)) return true;
  return !fs.existsSync(path.join(공용, '.tmp', '자동화서버', '대기패치', id, 'manifest.json'));
}

async function 승인처리본체(c) {
  const 요약 = [];
  const o = 액션읽기옵션(c);
  let 거절들 = []; let 승인들 = [];
  try { 거절들 = c.액션.거절목록(종류, o); 승인들 = c.액션.승인목록(종류, o); } catch (e) { return [{ 할일: `액션 상태를 읽지 못함(${줄여(e?.message || e, 160)})` }]; }
  // 다른 사본(공용 작업본 ↔ 운영 사본)의 카드는 클레임하지 않고 건너뛴다 — 그 사본의 처리기가 맡는다(GB2)
  const 가르기 = (목) => 목.filter((it) => {
    if (내카드인가(c, it)) return true;
    요약.push({ id: it.refId, 할일: '다른 사본의 카드(건너뜀)' });
    return false;
  });
  거절들 = 가르기(거절들); 승인들 = 가르기(승인들);
  for (const it of 거절들) { try { await 거절하나(c, it, 요약); } catch (e) { 요약.push({ id: it.refId, 할일: `실패(${줄여(e?.message || e, 120)})` }); } }
  // 받기 1회당 승인 반영 건수 상한(기본 3) — 한 건이 최악 45분이라 한 회차가 다른 텔레그램 액션의 만료를 부르지 않게 나머지는 다음 회차로 넘긴다(Fable r4 P2)
  for (const [i, it] of 승인들.entries()) {
    if (i >= c.최대) { 요약.push({ id: it.refId, 할일: `다음 회차(건수 상한 ${c.최대})` }); continue; }
    try { await 승인하나(c, it, 요약); } catch (e) { 요약.push({ id: it.refId, 할일: `실패(${줄여(e?.message || e, 120)})` }); }
  }
  return 요약;
}

// ── 잠금 · 입구 ──────────────────────────────────────────────────────────────

const 꺼짐인가 = (env = process.env) => String(env?.SYNK_AUTO_STAGE_ENABLED || '').trim().toLowerCase() === 'off';

async function 잠금에서(옵션, 일, { 스위치무시 = false } = {}) {
  const c = 설정(옵션);
  if (!스위치무시 && 꺼짐인가(c.env)) return { ok: true, skipped: true, 까닭: 'SYNK_AUTO_STAGE_ENABLED=off' };
  if (c.미리보기) return { ok: true, 미리보기: true, ...(await 일(c)) };
  // 작업본 격리(GC1 · CC1) — CLI만이 아니라 라이브러리 입구(사전검증 · 승인처리 · 실행 · 수동거절)에서도 본다. 받기 후크나 다른 호출자가
  // 운영 기본이 아닌 작업본(연결 워크트리 · 임시 사본)으로 불러도 격리된 액션 state 없이는 운영 승인 버튼을 발송 · 클레임 · 마감하지 않는다
  const 막힘 = 저장소격리검사(c.작업본, { env: c.env, 상태파일: c.액션옵션.상태파일, 액션: c.액션, 운영사본판정: c.운영사본판정, 공용: c.공용 });
  if (막힘) return { ok: false, 격리거절: true, 코드: 막힘.코드, 까닭: 막힘.까닭 };
  const 잠금 = OS잠금(c.잠금, { 기다림ms: Number(옵션.잠금기다림ms) || 0 });
  if (잠금.busy) return { ok: false, busy: true, 까닭: '다른 대기 패치 처리가 돌고 있다' };
  try { return { ok: true, ...(await 일(c)) }; } finally { 잠금.풀기(); }
}

const 사전검증 = (옵션 = {}) => 잠금에서(옵션, async (c) => ({ 사전검증: await 사전검증본체(c) }));
const 승인처리 = (옵션 = {}) => 잠금에서(옵션, async (c) => ({ 승인처리: await 승인처리본체(c) }));
/** 기본 실행: 사전검증 → 승인처리 */
const 실행 = (옵션 = {}) => 잠금에서(옵션, async (c) => ({ 사전검증: await 사전검증본체(c), 승인처리: await 승인처리본체(c) }));

/** CLI --거절: 대기 패치를 거절/로 옮기고(보존) 걸린 pending 버튼을 닫는다 */
async function 수동거절(patchId, 옵션 = {}) {
  if (!ID꼴.test(String(patchId))) return { ok: false, 까닭: 'PATCH_ID' };
  return 잠금에서(옵션, async (c) => {
    const id = String(patchId);
    const dir = path.join(c.자리.대기, id);
    const 있음 = fs.existsSync(path.join(dir, 'manifest.json'));
    if (c.미리보기) return { id, 할일: 있음 ? '거절 보관' : '대기 패치 없음' };
    let 자리 = null;
    if (있음) {
      자리 = 옮기기(dir, c.자리.거절, id, c.지금());
      원자JSON(path.join(자리, '거절.json'), { id, 어디서: '명령줄', at: new Date(c.지금()).toISOString() });
    }
    const 닫음 = await 버튼닫기(c, id);
    return { id, 할일: 있음 ? '거절 보관' : '대기 패치 없음', 자리, 닫은버튼: 닫음 };
  }, { 스위치무시: true }); // 사람이 명시해 거절하는 것이므로 SYNK_AUTO_STAGE_ENABLED=off여도 한다(CA2)
}

/** 이 patchId의 pending 버튼을 superseded로 닫고 버튼을 지운다(best-effort) → 닫은 토큰들 */
async function 버튼닫기(c, id) {
  const A = c.액션; const o = c.액션옵션;
  let 판;
  try { 판 = A.격리판정({ env: o.env, 상태파일: o.상태파일 }); } catch { return []; }
  if (!판?.ok) return [];
  const 잠금 = OS잠금(A.잠금경로(판.상태경로), { 기다림ms: 10000 });
  if (잠금.busy) return [];
  const 닫음 = [];
  try {
    const s = A.상태읽기(판.상태경로);
    for (const it of Object.values(s.items)) {
      if (it && it.kind === 종류 && it.refId === id && it.status === 'pending') {
        it.status = 'superseded'; it.closedAt = new Date(c.지금()).toISOString(); it.result = { summary: '명령줄에서 거절' };
        닫음.push({ token: it.token, chat_id: it.chat_id, message_id: it.message_id });
      }
    }
    if (닫음.length) { 잠금.지키기(); A.상태쓰기(판.상태경로, s); }
  } finally { 잠금.풀기(); }
  if (닫음.length && !A.격리망검사(판, o.env, o.fetchImpl)) {
    const tg = require('../lib/텔레그램시안.js');
    for (const x of 닫음) { if (x.message_id) { try { await tg.버튼지우기(x.chat_id, x.message_id, { fetchImpl: o.fetchImpl || fetch, env: o.env }); } catch { /* best-effort */ } } }
  }
  return 닫음.map((x) => x.token);
}

/** 대기 패치와 검증 · 승인 상태 */
function 목록(옵션 = {}) {
  const c = 설정(옵션);
  return 아이디들(c.자리.대기).filter((id) => fs.existsSync(path.join(c.자리.대기, id, 'manifest.json'))).map((id) => {
    const m = JSON파일(path.join(c.자리.대기, id, 'manifest.json'));
    const v = JSON파일(path.join(c.자리.대기, id, '검증결과.json'));
    const 액 = 액션조회(c, id, m?.patchSha256, true).at(-1);
    return { id, 작업: m?.jobId || null, 파일수: Array.isArray(m?.files) ? m.files.length : 0, 검증: v ? (v.ok ? '통과' : '실패') : '아직', 승인: 액 ? 액.status : null, ...(v && !v.ok ? { 실패: v.실패 } : {}) };
  });
}

// ── 전환점검 ─────────────────────────────────────────────────────────────────

const 작업이름 = (id) => { const m = /^(.+)-\d{14}-[0-9a-f]{8}(?:\..*)?$/.exec(id); return m ? m[1] : null; };
const 때읽기 = (...후보) => { for (const v of 후보) { const t = typeof v === 'number' ? v : Date.parse(v ?? ''); if (Number.isFinite(t)) return t; } return null; };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return null; } };

/** 적용 · 대기 · 충돌 · 거절 이력으로 앱 예약 4종을 꺼도 되는지 본다 → { 표, 글 } */
function 전환점검(옵션 = {}) {
  const c = 설정(옵션);
  const 지금 = c.지금();
  const 하루 = 86400e3; const 이레 = 7 * 하루;
  const 사건 = { 적용: [], 대기: [], 충돌: [], 거절: [] };
  let 적용파일 = [];
  // 적용/<id>.시도.json(누적 시도 기록)은 반영 사건이 아니다
  try { 적용파일 = fs.readdirSync(c.자리.적용).filter((f) => f.endsWith('.json') && !f.endsWith('.시도.json')); } catch { /* 없음 */ }
  for (const f of 적용파일) {
    const v = JSON파일(path.join(c.자리.적용, f));
    const id = v?.id || f.replace(/\.json$/, '');
    사건.적용.push({ id, 작업: 작업이름(id), 결과: v?.결과 || null, 때: 때읽기(v?.at, mtime(path.join(c.자리.적용, f))) });
  }
  for (const [이름, 방, 표] of [['대기', c.자리.대기, 'manifest.json'], ['충돌', c.자리.충돌, '까닭.json'], ['거절', c.자리.거절, '거절.json']]) {
    let ids = []; try { ids = fs.readdirSync(방); } catch { /* 없음 */ }
    for (const id of ids) {
      if (!fs.existsSync(path.join(방, id, 'manifest.json'))) continue;
      const v = JSON파일(path.join(방, id, 표));
      const m = JSON파일(path.join(방, id, 'manifest.json'));
      const 검증 = 이름 === '대기' ? JSON파일(path.join(방, id, '검증결과.json')) : null;
      사건[이름].push({ id, 작업: m?.jobId || 작업이름(id), 때: 때읽기(이름 === '대기' ? m?.createdAt : v?.at, mtime(path.join(방, id, 표)), mtime(path.join(방, id, 'manifest.json'))), ...(이름 === '충돌' ? { 까닭: 줄여(v?.까닭 || '', 160) } : {}), ...(검증 && 검증.ok === false && !검증.일시오류 ? { 검증실패: true } : {}) });
    }
  }
  const 안 = (x, 폭) => x.때 !== null && 지금 - x.때 <= 폭 && x.때 <= 지금 + 60e3;
  const 표 = 전환작업들.map((작업) => {
    const 내 = (k) => 사건[k].filter((x) => x.작업 === 작업);
    // 사람이 먼저 반영한 「이미」는 서버가 반영한 것이 아니다 — 따로 센다(GA11)
    const 적용 = 내('적용').filter((x) => x.결과 !== '이미'); const 이미 = 내('적용').filter((x) => x.결과 === '이미'); const 충돌 = 내('충돌'); const 거절 = 내('거절'); const 대기 = 내('대기');
    const 마지막 = 적용.map((x) => x.때).filter((t) => t !== null).sort((a, b) => b - a)[0] ?? null;
    const 묵은대기 = 대기.filter((x) => x.때 !== null && 지금 - x.때 > 이레).length;
    const 줄 = {
      작업,
      적용24시간: 적용.filter((x) => 안(x, 하루)).length, 적용7일: 적용.filter((x) => 안(x, 이레)).length,
      이미24시간: 이미.filter((x) => 안(x, 하루)).length, 이미7일: 이미.filter((x) => 안(x, 이레)).length, 이미건수: 이미.length,
      충돌24시간: 충돌.filter((x) => 안(x, 하루)).length, 충돌7일: 충돌.filter((x) => 안(x, 이레)).length,
      거절24시간: 거절.filter((x) => 안(x, 하루)).length, 거절7일: 거절.filter((x) => 안(x, 이레)).length, 대기: 대기.length, 묵은대기, 검증실패: 대기.filter((x) => x.검증실패).length,
      마지막적용: 마지막 === null ? null : new Date(마지막).toISOString(),
    };
    줄.충돌없음 = 줄.충돌7일 === 0;
    const 막힘 = [];
    if (!줄.적용7일) 막힘.push(`최근 7일 서버 반영 0건${줄.이미7일 ? `(사람이 먼저 반영한 것 ${줄.이미7일}건은 세지 않음)` : ''}`);
    if (!줄.충돌없음) 막힘.push(`최근 7일 충돌 ${줄.충돌7일}건`);
    if (묵은대기) 막힘.push(`7일 넘은 대기 ${묵은대기}건`);
    // 미해결 대기(검증 실패 포함)가 하나라도 있으면 아직 사람이 볼 일이 남았다 — 끄기 준비가 아니다(CB5 · GB8)
    else if (줄.대기) 막힘.push(`미해결 대기 ${줄.대기}건${줄.검증실패 ? `(검증 실패 ${줄.검증실패}건)` : ''}`);
    // 6일 전 1건만으로 「돌고 있다」고 보지 않는다 — 최근 24시간 반영 · 동기화 흔적(반영 · 이미 · 거절)이 있어야 한다
    줄.흔적24시간 = 줄.적용24시간 + 줄.이미24시간 + 줄.거절24시간;
    if (!줄.흔적24시간) { 줄.경고 = '최근 24시간 서버 반영·동기화 흔적 없음'; if (줄.적용7일) 막힘.push(줄.경고); }
    줄.끄기준비 = 막힘.length === 0;
    줄.판단 = 줄.끄기준비 ? '앱 예약을 꺼도 돼요' : `아직 켜 두세요: ${막힘.join(', ')}`;
    return 줄;
  });
  const 이미수 = 사건.적용.filter((x) => x.결과 === '이미').length;
  const 전체 = { 대기: 사건.대기.length, 충돌: 사건.충돌.length, 거절: 사건.거절.length, 적용: 사건.적용.length - 이미수, 이미: 이미수 };
  const 머리 = ['작업', '반영 24시간', '반영 7일', '이미 7일', '충돌 7일', '거절 7일', '대기', '판단'];
  const 칸 = 표.map((x) => [x.작업, x.적용24시간, x.적용7일, x.이미7일, x.충돌7일, x.거절7일, x.대기, x.판단].map(String));
  const 글 = [
    `서버 넘김 점검 (${new Date(지금).toISOString()})`,
    `| ${머리.join(' | ')} |`, `|${머리.map(() => '---').join('|')}|`, ...칸.map((r) => `| ${r.join(' | ')} |`),
    '',
    `전체: 대기 ${전체.대기}건, 충돌 ${전체.충돌}건, 거절 ${전체.거절}건, 서버 반영 ${전체.적용}건, 사람이 먼저 반영 ${전체.이미}건`,
    표.every((x) => x.끄기준비) ? '네 예약 모두 서버가 맡고 있어요. Claude 앱 예약을 꺼도 돼요.' : `꺼도 되는 예약: ${표.filter((x) => x.끄기준비).map((x) => x.작업).join(', ') || '아직 없음'}`,
  ].join('\n');
  return { 때: new Date(지금).toISOString(), 작업본: c.작업본, 전체, 표, 모두준비: 표.every((x) => x.끄기준비), 글 };
}

// ── 명령줄 ───────────────────────────────────────────────────────────────────

const 사용법 = '쓰임: node tools/자동화서버/대기패치처리.cjs [--실행 | --검증 | --승인반영 | --목록 | --거절 <patchId> | --전환점검] [--미리보기] [--json] [--저장소 <작업본>] [--최대 <N>]';

function 결과글(r) {
  if (r.skipped) return `건너뜀: ${r.까닭}`;
  if (r.busy) return r.까닭;
  if (r.격리거절) return `멈춤: ${r.까닭}`;
  const 줄 = [];
  for (const [이름, 목] of [['사전검증', r.사전검증], ['승인처리', r.승인처리]]) {
    if (!목) continue;
    줄.push(`${이름}: ${목.length ? '' : '할 일 없음'}`);
    for (const x of 목) 줄.push(`  ${x.id || ''} ${x.할일}`);
  }
  return 줄.join('\n');
}

/** 두 경로가 같은 실제 폴더인가 — 정션 · 심링크를 풀고(realpath.native) Windows는 대소문자를 접는다. 하나라도 풀지 못하면 false(판정 불가 = 다름) */
function 같은실경로(가, 나) {
  const 실 = (p) => { const q = 실경로(p); return q && process.platform === 'win32' ? q.toLowerCase() : q; };
  const a = 실(가); const b = 실(나);
  return Boolean(a && b && a === b);
}

/** 정션 · 심링크를 푼 실경로(NFC, 끝 구분자 없음) → 문자열 또는 null(풀지 못함) */
function 실경로(p) {
  if (!p || typeof p !== 'string') return null;
  try { const q = fs.realpathSync.native(path.resolve(p)).normalize('NFC'); return process.platform === 'win32' ? q.replace(/[\\/]+$/, '') : q.replace(/\/+$/, '') || '/'; } catch { return null; }
}

/**
 * 운영 기본 작업본인가(t2-r3 GA6) — 오직 운영 사본(운영사본.운영사본인가)이거나 공용 작업본과 같은 실경로일 때만.
 *   스크립트 위치(뿌리)는 무조건 허용하지 않는다 — 별도 연결 워크트리의 스크립트가 --저장소 <그 워크트리>로 운영 액션 state를 쓰지 못하게. 판정 예외는 아님(거절)으로 본다.
 */
function 운영기본작업본인가(작업본, { 운영사본판정, 공용 } = {}) {
  let 운영 = false;
  try { 운영 = Boolean((운영사본판정 || require('../운영사본.js').운영사본인가)(작업본)); } catch { 운영 = false; }
  if (운영) return true;
  let 메인 = 공용;
  if (!메인) { try { 메인 = 공용작업본(저장소); } catch { return false; } }
  return 같은실경로(작업본, 메인);
}

/**
 * --저장소 격리 가드(t2-r2 GA1 · t2-r3 GA6) → null(통과) 또는 { 코드: 2, 까닭 }.
 *   운영 기본 작업본(운영 사본 · 공용 작업본)이 아닌 작업본을 --저장소로 줄 때, 쓰기 · 실행(--실행 · --검증 · --승인반영 · --거절)은
 *   운영 기본 state와 다른 별도 텔레그램 액션 state(SYNK_TELEGRAM_ACTIONS_STATE — 격리판정이 격리로 본 것)가 있어야 한다.
 *   없으면 별도 작업본의 패치 처리가 운영 액션 state의 승인 버튼을 클레임 · 발송 · 마감해 운영 큐를 오염시킨다.
 */
function 저장소격리검사(작업본, { env = process.env, 상태파일, 액션, 운영사본판정, 공용 } = {}) {
  if (운영기본작업본인가(작업본, { 운영사본판정, 공용 })) return null;
  let 판;
  try { 판 = (액션 || require('../lib/텔레그램액션.js')).격리판정({ env, ...(상태파일 ? { 상태파일 } : {}) }); } catch (e) { return { 코드: 2, 까닭: `텔레그램 액션 state 격리 판정 실패(${줄여(e?.message || e, 120)})` }; }
  if (!판?.ok) return { 코드: 2, 까닭: `텔레그램 액션 state 격리 규칙 위반(${줄여(판?.error, 160)})` };
  if (!판.격리) return { 코드: 2, 까닭: '--저장소로 운영 기본이 아닌 작업본을 줄 때는 운영과 다른 별도 SYNK_TELEGRAM_ACTIONS_STATE를 함께 줘야 해요(운영 승인 버튼을 클레임하지 않게). 읽기만 하려면 --목록 · --미리보기 · --전환점검을 쓰세요.' };
  return null;
}

async function main(argv = process.argv.slice(2)) {
  // --저장소 <작업본>: 공용 작업본 대신 이 작업본의 .tmp/자동화서버를 본다(GA12)
  const 저장소자리 = argv.indexOf('--저장소');
  let 기본옵션 = {};
  if (저장소자리 >= 0) {
    const v = argv[저장소자리 + 1];
    if (!v || v.startsWith('--')) { console.error(사용법); return 1; }
    기본옵션 = { 작업본: path.resolve(v) };
    argv = [...argv.slice(0, 저장소자리), ...argv.slice(저장소자리 + 2)];
  }
  // --최대 <N>: 받기 1회당 승인 반영 건수 상한(기본 3)
  const 최대자리 = argv.indexOf('--최대');
  if (최대자리 >= 0) {
    const n = Number(argv[최대자리 + 1]);
    if (!Number.isInteger(n) || n < 1 || n > 50) { console.error(사용법); return 1; }
    기본옵션.최대 = n;
    argv = [...argv.slice(0, 최대자리), ...argv.slice(최대자리 + 2)];
  }
  const json = argv.includes('--json');
  const 미리보기 = argv.includes('--미리보기');
  const 명령 = argv.filter((a) => !['--json', '--미리보기'].includes(a));
  const 보이기 = (v, 글) => console.log(json ? JSON.stringify(v, null, 2) : 글);
  const 하나 = 명령[0] || '--실행';
  // 별도 작업본 + 운영 액션 state로 쓰기 · 실행하지 않는다(읽기 전용 --목록 · --전환점검 · --미리보기는 그대로, t2-r2 GA1)
  if (기본옵션.작업본 && !미리보기 && ['--실행', '--검증', '--승인반영', '--거절'].includes(하나)) {
    const 막힘 = 저장소격리검사(기본옵션.작업본);
    if (막힘) { console.error(`멈춤: ${막힘.까닭}`); return 막힘.코드; }
  }
  if (하나 === '--거절') {
    if (명령.length !== 2) { console.error(사용법); return 1; }
    const r = await 수동거절(명령[1], { ...기본옵션, 미리보기 });
    if (r.skipped || r.busy || !r.id) { 보이기(r, `거절하지 못했어요(${r.까닭 || '까닭 모름'})`); return 1; }
    보이기(r, r.ok === false ? `거절하지 못했어요(${r.까닭})` : `${r.id}: ${r.할일}${r.닫은버튼?.length ? `, 승인 버튼 ${r.닫은버튼.length}개 닫음` : ''}`);
    return r.ok === false ? 1 : 0;
  }
  if (명령.length > 1) { console.error(사용법); return 1; }
  if (하나 === '--목록') {
    const l = 목록(기본옵션);
    보이기(l, l.length ? l.map((x) => `${x.id} · 작업 ${x.작업} · 파일 ${x.파일수}개 · 검증 ${x.검증}${x.승인 ? ` · 승인 ${x.승인}` : ''}`).join('\n') : '기다리는 대기 패치가 없어요.');
    return 0;
  }
  if (하나 === '--전환점검') { const r = 전환점검(기본옵션); 보이기(r, r.글); return 0; }
  const 일 = { '--실행': 실행, '--검증': 사전검증, '--승인반영': 승인처리 }[하나];
  if (!일) { console.error(사용법); return 1; }
  // 워크스페이스 운영 승인함(12-07) — 실제 실행 회차의 앞(최신 결정 받기) · 뒤(새 승인 카드 · 결과 올리기). 미리보기 · 시험 자리는 0회, 실패해도 막지 않는다
  const 동기 = !미리보기 && !(process.env.NODE_TEST_CONTEXT) ? async () => {
    try { return await require('../lib/워크스페이스승인동기.js').비차단동기화({}); } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 200) }; }
  } : null;
  const 동기경고 = (이름, v) => { try { const 글 = require('../lib/워크스페이스승인동기.js').동기화경고(이름, v); if (글) console.warn(글); } catch { /* 경고만 못 남긴다 */ } };
  const 앞동기 = 동기 ? await 동기() : null;
  동기경고('서버 패치 앞', 앞동기);
  const r = await 일({ ...기본옵션, 미리보기 });
  const 뒤동기 = 동기 ? await 동기() : null;
  동기경고('서버 패치 뒤', 뒤동기);
  // 앞뒤 동기화 결과를 결과에 함께 남긴다(기존 키는 그대로) — 동기화를 부른 회차에만
  if (동기 && r && typeof r === 'object') r.workspaceSync = { before: 앞동기, after: 뒤동기 };
  보이기(r, 결과글(r));
  return r.격리거절 ? (r.코드 || 2) : r.ok === false ? 1 : 0;
}

module.exports = {
  관문자체수정검사, 순수데이터패치인가, 사전검증, 승인처리, 실행, 수동거절, 목록, 전환점검, 설정, 꺼짐인가, 요약카드, 실패카드,
  관문파일, 관문폴더, 전환작업들, main, 가리기, 문법검사, 패치걸기, 문법오류요약, 문법오류분석, 시험판정, 패치앞blob, 적용실패줄, 바로올리기, 바로올리기인자, 무음경보판정, 무음텔레그램,
  저장소격리검사, 운영기본작업본인가, 같은실경로, 가까운패키지형, 관련시험, 관련시험환경, 새파일들, 코드만, 시험한도ms, 올리기한도ms, 실행예산ms,
  액션만료ms, 올리기여유ms, 기본최대, 시험건너뜀까닭, 트레일러메시지, 트레일러줄, 미완주인가, 실패시험요약, 공개검사판정, 공개검사, 트리돌리기, 트리정리, 링크끊기, 스테이징, 패치뒤blob,
  CAS커밋, CAS푸시, 조각읽기, 오프셋검사, 제자리기대, 제자리확인, 오프셋알림인가, 사본치우기, 안전치우기, 실경로, 내카드인가, git설정지문, 시도지문,
};
if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`대기 패치 처리 실패(${String(e?.message || '').split(/\s/)[0] || 'FAILED'})`); process.exitCode = 1; });
}
