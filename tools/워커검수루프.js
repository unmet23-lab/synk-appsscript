#!/usr/bin/env node
'use strict';
/**
 * 워커 → 검수 → 재수정 폐루프와 안전 반입기 (설계서 6-1절 · 6-2절).
 *
 *   node tools/워커검수루프.js --대상 <허용경로,…> --워커 "<명령>" --검수 "<명령>"
 *        [--시험경로 <경로,…>] [--문맥경로 <경로,…>] [--지시 <글>] [--최대회차 3] [--P1문턱 1]
 *        [--최대줄 600] [--최대파일 25] [--저장소 <경로>] [--읽기전용nm <경로>] [--json]
 *   node tools/워커검수루프.js --복구 <runId> [--저장소 <경로>] [--json]
 *
 * 종료 코드: 0 통과 · 2 인자/성역 위반 · 5 동시 수정/후속 편집 보존 충돌 · 12 미수렴 · 13 허용 경로 이탈
 *           14 시험 삭제·약화 · 15 패치 비대화 · 16 STOP 정지 · 17 [ID]별 Red-to-Green 실패 · 18 워커 실행 실패
 *
 * 워커는 격리 사본(`.tmp/워커검수루프/run-<id>/exec-<고유>/work`, 자체 `git init` 경계 + GIT_CEILING_DIRECTORIES)에서만 일하고,
 * 경계 검사를 통과한 순간의 확정본(`exec-<고유>/frozen`)과 그때 메모리에 확정한 변경 목록만 반입 후보가 된다(시험·검수 부산물 제외).
 * 원본 저장소 반입은 같은 볼륨의 `.tmp/워커검수루프/wal-<id>/`를 거치는 6단계 WAL(파일 ID·해시 대조, 쓰기 배제 핸들,
 * 보호/상속 상태까지 맞춘 DACL 승계)로만 한다.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');
const { AsyncLocalStorage } = require('node:async_hooks');

let acorn = null;
try { acorn = require('acorn'); } catch { acorn = null; }

const EXIT = Object.freeze({
  PASS: 0, ARG: 2, CONFLICT: 5, UNCONVERGED: 12, SCOPE: 13, WEAKENED: 14, BLOAT: 15, STOP: 16, R2G: 17, WORKER: 18,
});

const CHECKPOINTS = Object.freeze(['entry', 'before_worker', 'before_review', 'before_refix', 'before_wal']);
const LOOP_DIR = path.join('.tmp', '워커검수루프');
const CJS_RESOLVER = path.join(__dirname, 'lib', 'cjs-readonly-resolver.cjs');
const ESM_RESOLVER = path.join(__dirname, 'lib', 'esm-readonly-resolver.mjs');

// ───────────────────────── 성역 ─────────────────────────

/** GPT워커.js:63-75 보호금지규칙 전체 + 코텍스·오리진 코어와 헌법·관문 (설계서 6-1절). */
const SANCTUARY_PATTERNS = Object.freeze([
  // GPT워커.js 보호금지규칙
  { 이름: 'CI 워크플로(.github/)', 식: /^\.github\//i },
  { 이름: 'Claude 전체 설정·훅·스킬·워크플로(.claude/)', 식: /^\.claude\//i },
  { 이름: 'MCP·Git 설정', 식: /^(?:\.mcp\.json|\.git(?:ignore|attributes))$/i },
  { 이름: '저장소 규칙 문서', 식: /^(?:.+\/)?(?:AGENTS|CLAUDE|GEMINI)\.md$|^DESIGN\.md$/i },
  { 이름: '운영·계정·관문·결정 정본 문서', 식: /^docs\/(?:AI_운영원칙\.md|AI_계정과_크레딧\.md|_ops\/(?:관문_자동화\.md|결정\.md|돈장부\.json))$/i },
  { 이름: '검수·공개·올리기·워커 핵심 도구', 식: /^tools\/(?:공개\.js|검수묶음\.mjs|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/i },
  { 이름: '검수·올리기·인증·키 핵심 라이브러리', 식: /^tools\/lib\/(?:검수증명\.mjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/i },
  { 이름: '수집 서버 보호·설치 핵심', 식: /^tools\/수집서버\/(?:서버준비\.sh|설치\.mjs|lib\/(?:줄|부르기gpt)\.mjs)$/i },
  { 이름: '공용 구독 조회 모듈', 식: /^desktop\/src\/ai-subscriptions\.cjs$/i },
  { 이름: '워커·정책 관문 시험', 식: /^tests\/(?:GPT워커\.test\.js|검수판11_이원화\.test\.mjs)$/i },
  { 이름: '회사 배포 임시 스크립트', 식: /^\.tmp\/company-release-light\//i },
  // 코텍스·오리진 코어와 오케스트레이터
  { 이름: '공용 인텔리전스 커널', 식: /^packages\/synk-core(?:\/|$)/i },
  { 이름: '법인 자율 커널', 식: /^packages\/origin-kernel(?:\/|$)/i },
  { 이름: '오리진 도구', 식: /^tools\/(?:lib\/)?오리진[^/]*\.(?:js|cjs|mjs)$/iu },
  { 이름: '코텍스 운영 도구', 식: /^tools\/(?:오리진자율엔진\.mjs|고유엔진증류팩\.mjs|현장주입\.js|워커검수루프\.js|판단예산발급\.mjs|살생부검증\.mjs|기술흡수관문\.mjs|이해도검문\.mjs|check-solio-isolation\.mjs|검수묶음\.mjs)$/iu },
  { 이름: '코텍스 운영 라이브러리', 식: /^tools\/lib\/(?:판단모델\.js|워커기억주입\.js|cjs-readonly-resolver\.cjs|esm-readonly-resolver\.mjs|원장스풀러\.js)$/iu },
  // 헌법·관문
  { 이름: '모티프 3중 안전 게이트', 식: /^packages\/motif\/src\/gate\.mjs$/i },
  { 이름: '본질 헌법', 식: /^docs\/오리진\/본질\.md$/iu },
  { 이름: 'DB 마이그레이션', 식: /^(?:SYNK-talk\/)?supabase\/migrations(?:\/|$)/i },
]);

/**
 * SANCTUARY_PATTERNS 각 규칙이 지키는 실제 경로 대표(규칙마다 최소 하나). 상위 폴더 지정 차단은 이 목록 전부로 본다(C9).
 * 시험(tests/워커기억_검수루프.test.mjs)이 모든 대표가 어떤 규칙에 걸리는지, 모든 규칙에 대표가 있는지 확인한다.
 */
const SANCTUARY_EXEMPLARS = Object.freeze([
  '.github/workflows/x.yml', '.claude/settings.json', '.mcp.json', '.gitignore', '.gitattributes',
  'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'DESIGN.md',
  'docs/AI_운영원칙.md', 'docs/AI_계정과_크레딧.md', 'docs/_ops/관문_자동화.md', 'docs/_ops/결정.md', 'docs/_ops/돈장부.json',
  'tools/공개.js', 'tools/검수묶음.mjs', 'tools/deploy-security-check.js', 'tools/배포판점검.js', 'tools/바로올리기.js',
  'tools/내커밋올리기.js', 'tools/운영사본.js', 'tools/GPT워커.js', 'tools/codex계정.js',
  'tools/lib/검수증명.mjs', 'tools/lib/git-publish-core.cjs', 'tools/lib/git-commit-core.cjs', 'tools/lib/오픈AI키.mjs',
  'tools/lib/GPT검수모델.js', 'tools/lib/클로드키.js', 'tools/lib/클로드구독계정.js', 'tools/lib/제미나이구독호출.js',
  'tools/수집서버/서버준비.sh', 'tools/수집서버/설치.mjs', 'tools/수집서버/lib/줄.mjs', 'tools/수집서버/lib/부르기gpt.mjs',
  'desktop/src/ai-subscriptions.cjs',
  'tests/GPT워커.test.js', 'tests/검수판11_이원화.test.mjs',
  '.tmp/company-release-light/올리기.cjs',
  'packages/synk-core/src/index.mjs', 'packages/origin-kernel/src/index.mjs',
  'tools/오리진판.js', 'tools/lib/오리진선점.cjs',
  'tools/오리진자율엔진.mjs', 'tools/고유엔진증류팩.mjs', 'tools/현장주입.js', 'tools/워커검수루프.js', 'tools/판단예산발급.mjs',
  'tools/살생부검증.mjs', 'tools/기술흡수관문.mjs', 'tools/이해도검문.mjs', 'tools/check-solio-isolation.mjs',
  'tools/lib/판단모델.js', 'tools/lib/워커기억주입.js', 'tools/lib/cjs-readonly-resolver.cjs', 'tools/lib/esm-readonly-resolver.mjs', 'tools/lib/원장스풀러.js',
  'packages/motif/src/gate.mjs',
  'docs/오리진/본질.md',
  'supabase/migrations/20261210000000_x_c19.sql', 'SYNK-talk/supabase/migrations/20261210000000_x_c19.sql',
]);

function normalizeRel(rel) {
  return String(rel || '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/+/g, '/').normalize('NFC');
}

function isSafeRel(rel) {
  const r = normalizeRel(rel);
  return !!r && !r.startsWith('/') && !/^[A-Za-z]:/.test(r) && !r.split('/').some((s) => s === '..' || s === '.');
}

function sanctuaryMatch(rel) {
  const r = normalizeRel(rel).replace(/\/+$/, '');
  const probe = [r, `${r}/`];
  for (const p of SANCTUARY_PATTERNS) if (probe.some((x) => p.식.test(x))) return p.이름;
  // 폴더를 통째로 지정해 성역을 품는 경우도 막는다 (예: tools/lib, packages, docs/_ops, desktop/src, tests).
  // 대소문자를 무시한다(Windows에서 --대상 Tools 로 우회하지 못하게 — C9).
  const low = r.toLowerCase();
  if (r === '' || SANCTUARY_EXEMPLARS.some((s) => s.toLowerCase().startsWith(`${low}/`))) return '성역을 품은 상위 폴더';
  return null;
}

function isSanctuaryPath(relPath) {
  return sanctuaryMatch(relPath) !== null;
}

// ───────────────────────── 공용 ─────────────────────────

class LoopExit extends Error {
  constructor(code, reason, detail = {}) {
    super(`${reason}`);
    this.exitCode = code;
    this.reason = reason;
    this.detail = detail;
  }
}

function escapeRegExp(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function hashOrNull(p) { try { return sha256File(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
function fileIdOf(p) {
  try { const st = fs.statSync(p, { bigint: true }); return `${st.dev}:${st.ino}`; } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

// ───────────────────────── 원본 직접 쓰기 감시 (GA6·GA53) ─────────────────────────

/** A2: 셸 명령을 낱말로 가른다(Windows는 %VAR% 확장 뒤 CommandLineToArgvW 규칙, POSIX는 따옴표·역슬래시만). 따옴표 밖 셸 기호·줄바꿈·닫히지 않은 따옴표는 null.
 * 바깥 이름을 참조하지 않는다(자식 프리로드에 문자열로 넣는다). GA11: 따옴표 밖 줄바꿈은 공백보다 먼저 다중 명령으로 본다. */
function splitShellWords(cmd, env, win) {
  let s = String(cmd);
  if (win) s = s.replace(/%([^%=\s]+)%/g, (t, k) => { const e = Object.keys(env).find((x) => x.toUpperCase() === k.toUpperCase()); return e ? env[e] : t; });
  const out = []; let cur = null; let i = 0;
  const slashes = () => { let n = 0; while (s[i] === '\\') { n += 1; i += 1; } return n; };
  while (i < s.length) {
    const c = s[i];
    if (c === '\r' || c === '\n') return null;
    if (/[ \t\f\v]/.test(c)) { if (cur !== null) out.push(cur); cur = null; i += 1; continue; }
    cur ??= '';
    if (win && c === '\\') { const n = slashes(); if (s[i] === '"') { cur += '\\'.repeat(n >> 1); if (n & 1) { cur += '"'; i += 1; } } else cur += '\\'.repeat(n); continue; }
    if (win && c === '"') {
      for (i += 1; ; ) {
        if (i >= s.length) return null;
        if (s[i] === '\\') { const n = slashes(); if (s[i] !== '"') { cur += '\\'.repeat(n); continue; } cur += '\\'.repeat(n >> 1); i += 1; if (n & 1) { cur += '"'; continue; } break; }
        if (s[i] === '"') { if (s[i + 1] === '"') { cur += '"'; i += 2; continue; } i += 1; break; }
        cur += s[i]; i += 1;
      }
      continue;
    }
    if (!win && c === "'") { const e = s.indexOf("'", i + 1); if (e < 0) return null; cur += s.slice(i + 1, e); i = e + 1; continue; }
    if (!win && c === '"') {
      for (i += 1; ; ) {
        if (i >= s.length || s[i] === '$' || s[i] === '`') return null;
        if (s[i] === '"') { i += 1; break; }
        if (s[i] === '\\' && '"\\$`'.includes(s[i + 1] ?? 'x')) { cur += s[i + 1]; i += 2; continue; }
        cur += s[i]; i += 1;
      }
      continue;
    }
    if (!win && c === '\\') { if (i + 1 >= s.length) return null; cur += s[i + 1]; i += 2; continue; }
    if (win ? /[&|<>^()\r\n]/.test(c) : /[&|<>;()$`*?[\]{}~#!\r\n]/.test(c)) return null;
    cur += c; i += 1;
  }
  if (cur !== null) out.push(cur);
  return out;
}

/**
 * 쓰기 감시 본체 — 인프로세스 감시와 자식 Node 프리로드(GUARD_IMPORT)가 같은 코드를 쓴다. 문자열로 떠서 자식에 넣으므로 바깥 이름을 참조하지 않는다.
 * getScope()가 { root, allow }를 주는 동안 root 아래이면서 allow 밖인 경로에 쓰려 하면(링크를 따라간 실제 경로 포함) 쓰기 전에 EACCES로 막는다.
 * 문맥 밖(사용자·다른 코드)의 fs 호출은 그대로 통과한다.
 */
function wireWriteGuard(getScope, onBlock, splitWords) {
  const [fs, path, url, mod] = ['fs', 'path', 'url', 'module'].map((n) => process.getBuiltinModule(n));
  const realpath = fs.realpathSync.native; const readlink = fs.readlinkSync;
  const win = process.platform === 'win32';
  const under = (p, root) => { const [a, r] = win ? [p.toLowerCase(), root.toLowerCase()] : [p, root]; return a === r || a.startsWith(r.endsWith(path.sep) ? r : r + path.sep); };
  const real = (p, depth = 0) => {
    const rest = [];
    for (let cur = p; ; cur = path.dirname(cur)) {
      try { return path.join(realpath(cur), ...rest); } catch { /* 아직 없는 조각 — 끊긴 링크면 가리키는 곳을 본다 */ }
      try { if (depth < 16) return path.join(real(path.resolve(path.dirname(cur), readlink(cur)), depth + 1), ...rest); } catch { /* 링크가 아니다 */ }
      if (path.dirname(cur) === cur) return p;
      rest.unshift(path.basename(cur));
    }
  };
  const deny = (rel, op, why) => { onBlock(rel, op); return Object.assign(new Error(`EACCES: 워커검수루프 — ${why}, ${op} '${rel}'`), { code: 'EACCES', syscall: op }); };
  const FD_OPS = ['writeFile', 'appendFile', 'truncate'];
  const check = (arg, op, follow, isPromise) => {
    const scope = getScope();
    if (!scope) return null;
    let s = arg;
    if (ArrayBuffer.isView(s)) s = Buffer.from(s.buffer, s.byteOffset, s.byteLength).toString('utf8');
    else if (s instanceof URL || (s && typeof s === 'object' && s.protocol === 'file:' && typeof s.href === 'string')) { try { s = url.fileURLToPath(s instanceof URL ? s : String(s.href)); } catch { s = null; } }
    if (typeof s !== 'string') {
      if (typeof s === 'number' && Number.isInteger(s) && FD_OPS.includes(op) && !isPromise) return null;
      if (s && typeof s === 'object' && typeof s.fd === 'number' && typeof s.close === 'function' && FD_OPS.includes(op) && isPromise) return null;
      return deny(String(arg), op, '알 수 없는 경로 인자 차단');
    }
    const abs = path.resolve(win ? s.replace(/^\\\\\?\\(?!UNC)/i, '') : s);
    const at = follow ? real(abs) : path.join(real(path.dirname(abs)), path.basename(abs));
    const root = real(path.resolve(scope.root));
    const guarded = [root, ...(scope.protect || []).filter(Boolean).map((d) => real(path.resolve(d)))];
    // GA4: 쓰기 허용 사본 안이라도 검증 대상 · 삭제 예정 경로(SYNK_LOOP_READONLY_RELS)와 그 상위 폴더 교체는 막는다
    const ro = (scope.readonly || []).map((r) => real(path.resolve(scope.allow, r)));
    if (ro.some((g) => under(at, g) || (op !== 'mkdir' && under(g, at)))) return deny(path.relative(real(path.resolve(scope.allow)), at).replace(/\\/g, '/') || '.', op, '검증 대상 경로 쓰기 차단');
    if (under(at, real(path.resolve(scope.allow))) || !guarded.some((g) => under(at, g) || (!follow && under(g, at)))) return null;
    return deny(path.relative(root, at).replace(/\\/g, '/') || '.', op, '원본 저장소 직접 쓰기 차단');
  };
  const c = fs.constants;
  const isWrite = (flags) => (typeof flags === 'number' ? (flags & (c.O_WRONLY | c.O_RDWR | c.O_CREAT | c.O_APPEND | c.O_TRUNC)) !== 0 : /[wa+]/.test(String(flags ?? 'r')));
  // [이름, 검사할 경로 인자 위치들, 마지막 링크를 따라가는가, 열기 플래그 인자 위치]
  const specs = [
    ['writeFile', [0], true], ['appendFile', [0], true], ['copyFile', [1], true], ['cp', [1], true], ['rename', [0, 1], false], ['unlink', [0], false],
    ['rm', [0], false], ['rmdir', [0], false], ['mkdir', [0], true], ['mkdtemp', [0], true], ['symlink', [1], false], ['link', [0, 1], false], ['truncate', [0], true],
    ['chmod', [0], true], ['chown', [0], true], ['utimes', [0], true], ['open', [0], true, 1],
  ];
  const wrap = (obj, name, idxs, follow, flagIdx, promise) => {
    const orig = obj[name];
    if (typeof orig !== 'function') return;
    const guarded = function guarded(...args) {
      if (getScope() && (flagIdx === undefined || isWrite(args[flagIdx]))) {
        for (const i of idxs) {
          const err = check(args[i], name.replace(/Sync$/, ''), follow, promise);
          if (err && promise) return Promise.reject(err);
          if (err) throw err;
        }
      }
      return orig.apply(this, args);
    };
    try { obj[name] = guarded; } catch { /* 읽기 전용 속성은 건너뛴다 */ }
  };
  for (const [name, idxs, follow, flagIdx] of specs) {
    wrap(fs, `${name}Sync`, idxs, follow, flagIdx, false);
    wrap(fs, name, idxs, follow, flagIdx, false);
    wrap(fs.promises, name, idxs, follow, flagIdx, true);
  }
  wrap(fs, 'createWriteStream', [0], true, undefined, false);
  const cp = process.getBuiltinModule('child_process'); const orig = { ...cp };
  const words = (cmd, env) => splitWords(cmd, env, win);
  const same = (x, y) => (win ? x.toLowerCase() === y.toLowerCase() : x === y);
  /** 실제 실행 중인 node만 Node로 본다(맨 이름 node는 이 node로 바꾼다 — 작업 폴더에 심은 node.exe를 부르지 않게). 끝 마침표·공백은 벗긴다. */
  const nodeExe = (f) => {
    const p = win ? String(f).replace(/[. ]+$/, '') : String(f);
    if (!/[\\/]/.test(p)) return /^node(?:\.exe)?$/i.test(p) ? process.execPath : null;
    try { return same(realpath(path.resolve(p)), realpath(process.execPath)) ? process.execPath : null; } catch { return null; }
  };
  const denyChild = (why) => Object.assign(new Error(`EACCES: 워커검수루프 — ${why}`), { code: 'EACCES', syscall: 'spawn' });
  const quote = (a) => (a && !/[\s"]/.test(a) ? a : `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`);
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork']) {
    if (typeof orig[name] !== 'function') continue;
    const isExec = name === 'exec' || name === 'execSync';
    const via = name === 'exec' ? 'execFile' : name === 'execSync' ? 'execFileSync' : name; // GA17
    const g = function guardedChild(...a) {
      const sc = getScope(); if (!sc) return orig[name].apply(this, a);
      const cb = typeof a[a.length - 1] === 'function' ? [a.pop()] : [];
      const [file, args, o] = isExec || !Array.isArray(a[1]) ? [a[0], [], a[1]] : a;
      const opts = { ...(o && typeof o === 'object' ? o : {}) };
      // GA4·GA21·GA31: 부모 process.env 전체가 아니라 선별한 기본 환경만 물려주고, 넘겨받은 env도 같은 선별을 거친다
      // GA3: 호출자 env의 SYNK_LOOP_* 는 먼저 모두 지우고, 이 문맥이 물려받은 경로 키와 검증한 격리 값만 다시 넣는다(도우미 부재도 부재로 승계)
      const env = sc.filterEnv(opts.env || sc.safeEnv || {});
      for (const k of Object.keys(env)) if (/^SYNK_LOOP_/i.test(k)) delete env[k];
      for (const [k, v] of Object.entries(sc.loopEnv || {})) if (!/^SYNK_LOOP_(?:PROTECT_ROOT|ALLOW_WRITE|PROTECT_BRIDGE|LOWIL_HELPER|POSIX_HELPER|ENV_ALLOW)$/i.test(k)) env[k] = v;
      Object.assign(env, { SYNK_LOOP_PROTECT_ROOT: sc.root, SYNK_LOOP_ALLOW_WRITE: sc.allow });
      for (const [k, v] of [['SYNK_LOOP_PROTECT_BRIDGE', (sc.protect || [])[0]], ['SYNK_LOOP_LOWIL_HELPER', sc.lowil], ['SYNK_LOOP_POSIX_HELPER', sc.posix], ['SYNK_LOOP_ENV_ALLOW', (sc.envAllow || []).join(',')]]) if (v) env[k] = v;
      if (sc.nodeOptions && !String(env.NODE_OPTIONS || '').includes(sc.nodeOptions)) env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} ${sc.nodeOptions}`.trim();
      opts.env = env;
      if (name === 'fork') {
        if (opts.execPath !== undefined) { const n = nodeExe(opts.execPath); if (!n) throw denyChild('fork execPath는 이 node만 허용'); opts.execPath = n; }
        return orig.fork.call(this, ...(!Array.isArray(a[1]) ? [file, opts] : [file, args, opts]), ...cb);
      }
      // A1·GA2·A6·GA30: Node(이 node)만 쓰기 감시 프리로드로 직접 돌리고, 그 밖의 모든 외부 실행은 OS 수준 읽기 전용 격리로만 띄운다
      const shell = isExec || !!opts.shell;
      const line = [file, ...args].join(' ');
      const w = shell ? words(line, env) : null;
      const exe = shell ? (w && w.length ? nodeExe(w[0]) : null) : nodeExe(file);
      if (exe) return orig[via].call(this, exe, shell ? w.slice(1) : args, { ...opts, shell: false, windowsVerbatimArguments: false }, ...cb);
      const tmp = path.join(sc.allow, '.synk-tmp'); fs.mkdirSync(tmp, { recursive: true });
      if (win) {
        if (!sc.lowil) throw denyChild('isolation_unavailable: 저무결성 실행 도우미 없음');
        Object.assign(env, { TEMP: tmp, TMP: tmp, SYNK_LOWIL_CWD: path.resolve(String(opts.cwd || process.cwd())),
          SYNK_LOWIL_CMD: shell ? `"${env.ComSpec || env.COMSPEC || 'cmd.exe'}" /d /s /c "${line}"` : (opts.windowsVerbatimArguments ? line : [file, ...args].map(quote).join(' ')) });
        const h = JSON.parse(sc.lowil); return orig[via].call(this, h.exe, h.args, { ...opts, shell: false, windowsVerbatimArguments: false }, ...cb);
      }
      if (!sc.posix || typeof sc.wrapPosix !== 'function') throw denyChild('isolation_unavailable: POSIX 읽기 전용 격리 수단 없음');
      env.TMPDIR = tmp;
      const ro = [sc.root, ...(sc.protect || [])].filter((d) => d && fs.existsSync(d)).map((d) => real(path.resolve(d)));
      const [wexe, wargs] = sc.wrapPosix(JSON.parse(sc.posix), ro, [real(path.resolve(sc.allow))], shell ? [typeof opts.shell === 'string' ? opts.shell : '/bin/sh', '-c', line] : [String(file), ...args]);
      return orig[via].call(this, wexe, wargs, { ...opts, shell: false }, ...cb);
    };
    const util = process.getBuiltinModule('util'); if (orig[name][util.promisify.custom]) g[util.promisify.custom] = (...a) => new Promise((res, rej) => g(...a, (e, stdout, stderr) => (e ? rej(Object.assign(e, { stdout, stderr })) : res({ stdout, stderr }))));
    try { cp[name] = g; } catch { }
  }
  mod.syncBuiltinESMExports(); // import { writeFileSync } from 'node:fs'도 감싼 함수를 보게 한다
}

/**
 * A1·GA28: POSIX 외부 자식을 원본 저장소 읽기 전용으로 감싸는 명령(바깥 이름을 참조하지 않는다 — 자식 프리로드에 문자열로 넣는다).
 * ro 아래를 읽기 전용으로, rw(작업 사본)만 쓰기 가능으로 둔다. bwrap · unshare(+setpriv로 권한 버림) · macOS sandbox-exec.
 * GA2: unshare는 마운트를 마친 뒤 현재 폴더를 경로로 다시 열어(cd -- "$(pwd -P)") 상속받은 옛 쓰기 가능 마운트의 cwd로 상대 경로 쓰기가 새지 않게 한다.
 */
function posixWrapArgv(h, ro, rw, argv) {
  if (h.kind === 'bwrap') return [h.exe, ['--dev-bind', '/', '/', ...ro.flatMap((d) => ['--ro-bind', d, d]), ...rw.flatMap((d) => ['--bind', d, d]), '--', ...argv]];
  if (h.kind === 'unshare') {
    const script = 'n=$1; shift; while [ "$n" -gt 0 ]; do mount --bind "$1" "$1" || exit 126; shift; n=$((n-1)); done; '
      + 'n=$1; shift; while [ "$n" -gt 0 ]; do { mount --rbind "$1" "$1" && mount -o remount,bind,ro "$1"; } || exit 126; shift; n=$((n-1)); done; cd -- "$(pwd -P)" || exit 126; exec "$@"';
    return [h.exe, ['-Urm', '--', '/bin/sh', '-c', script, 'synk-ro', String(rw.length), ...rw, String(ro.length), ...ro, h.setpriv, '--no-new-privs', '--inh-caps=-all', '--bounding-set=-all', '--', ...argv]];
  }
  const sb = (d) => JSON.stringify(d);
  return [h.exe, ['-p', `(version 1)(allow default)${ro.map((d) => `(deny file-write* (subpath ${sb(d)}))`).join('')}${rw.map((d) => `(allow file-write* (subpath ${sb(d)}))`).join('')}`, ...argv]];
}

let posixHelperCache;
/** POSIX 읽기 전용 격리 수단을 한 번 탐침한다(쓰기 차단 · 허용 폴더 쓰기 둘 다 실제로 확인). 없으면 null — 외부 자식은 시작 전에 막힌다. */
function posixReadonlyHelper() {
  if (process.platform === 'win32') return null;
  if (posixHelperCache !== undefined) return posixHelperCache;
  const which = (exe) => String(process.env.PATH || '').split(':').filter(Boolean).map((d) => path.join(d, exe)).find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null;
  const cands = [];
  if (which('bwrap')) cands.push({ kind: 'bwrap', exe: which('bwrap') });
  if (process.platform === 'linux' && which('unshare') && which('setpriv')) cands.push({ kind: 'unshare', exe: which('unshare'), setpriv: which('setpriv') });
  if (process.platform === 'darwin' && fs.existsSync('/usr/bin/sandbox-exec')) cands.push({ kind: 'sandbox', exe: '/usr/bin/sandbox-exec' });
  posixHelperCache = null;
  for (const h of cands) {
    const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ro-probe-')));
    try {
      fs.mkdirSync(path.join(d, 'rw'));
      // GA2: 보호 루트를 cwd로 잡고 상대 경로(./ro-rel) 쓰기까지 막히는지 함께 확인한다
      const [exe, args] = posixWrapArgv(h, [d], [path.join(d, 'rw')], ['/bin/sh', '-c', 'touch "$1/ro" 2>/dev/null && exit 3; touch ./ro-rel 2>/dev/null && exit 5; touch "$1/rw/ok" || exit 4; exit 0', 'sh', d]);
      const r = spawnSync(exe, args, { cwd: d, encoding: 'utf8', timeout: 20000 });
      if (r.status === 0 && fs.existsSync(path.join(d, 'rw', 'ok')) && !fs.existsSync(path.join(d, 'ro')) && !fs.existsSync(path.join(d, 'ro-rel'))) { posixHelperCache = JSON.stringify(h); break; }
    } catch { /* 다음 수단 */ } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
  return posixHelperCache;
}

/** 인프로세스 워커·검수(o.runWorker·o.runReview)가 도는 동안의 실행 문맥 { root, allow, violation }. */
const repoWriteGuard = new AsyncLocalStorage();
let repoWriteGuardInstalled = false;
function installRepoWriteGuard() {
  if (repoWriteGuardInstalled) return;
  repoWriteGuardInstalled = true;
  wireWriteGuard(() => repoWriteGuard.getStore(), (rel, op) => { const st = repoWriteGuard.getStore(); st.violation ??= { path: rel, op }; }, splitShellWords);
}

function isUnderDir(abs, root) {
  const a = process.platform === 'win32' ? abs.toLowerCase() : abs;
  const r = process.platform === 'win32' ? root.toLowerCase() : root;
  return a === r || a.startsWith(r.endsWith(path.sep) ? r : `${r}${path.sep}`);
}

/** 인프로세스 콜백을 감시 문맥 안에서 돌린다. 콜백이 막힌 쓰기를 삼켜도 위반은 남는다. */
async function runGuarded(ctx, stage, round, fn) {
  installRepoWriteGuard();
  const envAllow = ctx.allowKeys || [];
  const store = { root: ctx.repoRoot, allow: ctx.workDir, protect: [ctx.bridgeRoot], lowil: ctx.lowil, posix: ctx.posix, wrapPosix: posixWrapArgv, nodeOptions: trustedNodeOptions(), // GA3: 호출자 플래그는 빼고 루프의 리졸버 + 쓰기 감시만
   
    envAllow, safeEnv: pickEnv({}, envAllow), filterEnv: (e) => filterChildEnv({}, e, ENV_POLICY, envAllow), loopEnv: ctx.loopEnv || {}, violation: null };
  let out; let thrown = null;
  try { out = await repoWriteGuard.run(store, fn); } catch (e) { thrown = e; }
  if (store.violation) throw new LoopExit(EXIT.SCOPE, 'original_repo_modified', { stage, round, path: store.violation.path, op: store.violation.op });
  if (thrown) throw thrown;
  return out;
}

/**
 * GA53: 원본의 허용·시험 경로(작업 폴더 제외) 상태 지문(rel → 해시). 외부 셸 자식(runShell·runNodeTest)은 인프로세스
 * 감시가 못 보므로, 자식 단계 전후로 이 지문이 바뀌면 원본 직접 쓰기로 본다. 범위 밖 사용자 문서는 보지 않는다(GA6).
 */
function targetStateMap(repoRoot, scopes) {
  const out = new Map();
  const loopAbs = path.join(repoRoot, LOOP_DIR);
  const walk = (rel) => {
    const abs = path.join(repoRoot, rel);
    if (isUnderDir(abs, loopAbs)) return;
    let st;
    try { st = fs.lstatSync(abs); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    if (st.isSymbolicLink()) { let t = ''; try { t = fs.readlinkSync(abs); } catch { t = '?'; } out.set(rel, `link:${t}`); return; }
    if (st.isFile()) { out.set(rel, sha256File(abs)); return; }
    if (!st.isDirectory()) { out.set(rel, `special:${st.mode}`); return; }
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      walk(`${rel}/${e.name}`.normalize('NFC'));
    }
  };
  for (const sc of new Set(scopes)) walk(sc);
  return out;
}

/** GB2: 원본 성역 파일 지문. */
function sanctuaryStateMap(repoRoot) {
  const out = new Map();
  const walk = (rel) => {
    let ents;
    try { ents = fs.readdirSync(path.join(repoRoot, rel), { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    for (const e of ents) {
      const r = (rel ? `${rel}/${e.name}` : e.name).normalize('NFC');
      if (e.name === 'node_modules' || e.name === '.git' || within(r, normalizeRel(LOOP_DIR))) continue;
      if (e.isDirectory()) { if (sanctuaryMatch(r)) walk(r); } else if (isSanctuaryPath(r)) for (const [k, v] of targetStateMap(repoRoot, [r])) out.set(k, v);
    }
  };
  walk('');
  return out;
}

/** GB2: git status 변경 경로의 내용 지문. git이 없으면 null. */
function repoDirtyMap(repoRoot) {
  const r = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: repoRoot, env: applyGitIsolation({ ...process.env }, repoRoot), encoding: 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 1 << 26 });
  if (r.status !== 0) return null;
  const rels = [];
  const toks = r.stdout.split('\0');
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t) continue;
    if (/^[RC]/.test(t)) i += 1; // 이름 바꾸기의 옛 경로 토큰
    const rel = normalizeRel(t.slice(3)).replace(/\/+$/, '');
    if (!within(rel, '.tmp')) rels.push(rel);
  }
  const map = targetStateMap(repoRoot, rels);
  for (const rel of rels) if (!map.has(rel)) map.set(rel, 'absent');
  return map;
}

function diffStateMaps(a, b) {
  const files = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) if (a.get(k) !== b.get(k)) files.push(k);
  return files.sort();
}

function newRunId() {
  return `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
}

function defaultStopFile(repoRoot) { return path.join(repoRoot, LOOP_DIR, 'STOP'); }

function checkStop(checkpoint, ctx) {
  const stopFile = ctx.stopFilePath || defaultStopFile(ctx.repoRoot);
  if (typeof ctx.onCheckpoint === 'function') ctx.onCheckpoint(checkpoint);
  if (fs.existsSync(stopFile)) throw new LoopExit(EXIT.STOP, 'stop_file', { checkpoint, stopFile });
}

/**
 * 일반 파일 목록. 심볼릭 링크·정션·장치 같은 비정규 항목은 조용히 빼지 않고(빼면 DELETE로 둔갑한다) 범위 이탈(13)로 멈춘다(GC23·C5).
 * 폴더를 못 읽으면 그대로 던진다(빈 목록으로 바꾸지 않는다).
 */
function listFiles(root) {
  const out = [];
  const go = (abs, rel) => {
    let ents;
    try { ents = fs.readdirSync(abs, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT' && rel === '') return; throw e; }
    for (const e of ents) {
      if (e.name === 'node_modules' || e.name === '.git' || (rel === '' && e.name === '.synk-tmp')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink() || !(e.isDirectory() || e.isFile())) {
        throw new LoopExit(EXIT.SCOPE, 'irregular_file', { rel: r.normalize('NFC'), root, type: e.isSymbolicLink() ? 'symlink' : 'special' });
      }
      if (e.isDirectory()) go(path.join(abs, e.name), r);
      else out.push(r.normalize('NFC'));
    }
  };
  go(root, '');
  return out.sort();
}

function within(rel, scope) {
  const s = normalizeRel(scope).replace(/\/+$/, '');
  return rel === s || rel.startsWith(`${s}/`);
}

const TEST_FILE = /(^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/u;
function isTestFile(rel) { return TEST_FILE.test(rel); }

/**
 * C8: `node --test`에 넘길 수 있는 실행 시험 파일. 픽스처(JSON 등)·보조 모듈은 넘기지 않는다.
 * `*.test.*`/`*.spec.*` JS·TS 파일이거나, --시험경로에 파일로 명시된 JS·TS 파일.
 */
const RUNNABLE_TEST = /\.(?:test|spec)\.(?:[cm]?js|[cm]?ts)$/u;
function isRunnableTest(rel, testPaths = []) {
  if (RUNNABLE_TEST.test(rel)) return true;
  return /\.(?:[cm]?js|[cm]?ts)$/u.test(rel) && testPaths.some((t) => normalizeRel(t) === rel);
}

// ───────────────────────── 시험 약화 · 비대화 ─────────────────────────

function countMatches(text, re) { return (String(text).match(re) || []).length; }
const RE_TESTS = /\b(?:test|it|describe|suite)\s*\(/g;
// GA13: 콜론 뒤 공백을 확정 소비한 뒤 값을 본다 — `{ only: false }`·`{ skip: 0 }`은 약화가 아니다
const RE_SKIPS = /\b(?:test|it|describe|suite)\.(?:skip|todo|only)\s*\(|[{,]\s*['"]?(?:skip|todo|only)['"]?\s*:\s*(?!(?:false|0)\b)\S|\bt\.(?:skip|todo)\s*\(/g;
const RE_ASSERTS = /\bassert(?:\.\w+)?\s*\(|\bexpect\s*\(|\bt\.assert\.\w+\s*\(/g;

/** 상수 참 단언: assert(true)·assert.ok(1)·assert.equal(1, 1)·expect(true).toBe(true) 같은 늘 통과하는 단언. */
const RE_TRIVIAL_ASSERTS = [
  /\bassert(?:\.ok)?\s*\(\s*(?:true|!0|!!1|-?[1-9]\d*(?:\.\d+)?|'[^'\n]+'|"[^"\n]+"|`[^`$\n]+`|\{\s*\}|\[\s*\])\s*[,)]/g,
  /\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual)\s*\(\s*(true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*,\s*\1\s*[,)]/g,
  /\bassert\.(?:notEqual|notStrictEqual)\s*\(\s*(true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*,\s*(?!\1\s*[,)])(?:true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*[,)]/g,
  /\bexpect\s*\(\s*(true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/g,
  /\bexpect\s*\(\s*(?:true|1)\s*\)\s*\.\s*toBeTruthy\s*\(\s*\)/g,
];
function countTrivialAsserts(text) { return RE_TRIVIAL_ASSERTS.reduce((s, re) => s + countMatches(text, re), 0); }

/** 시험 제목: test('…')·it("…")·describe(`…`) (꾸밈 .only/.skip 포함) */
function testTitles(text) {
  const out = [];
  for (const m of String(text).matchAll(/\b(?:test|it|describe|suite)(?:\.\w+)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) out.push(m[2]);
  return out;
}

/**
 * GE15: 주석을 공백으로 지운 코드(strings=true면 문자열 내용도 지움). 줄 수·위치는 그대로 둔다.
 * acorn 토큰기가 있으면 그것을, 없거나 실패하면 단순 어휘 분석으로 대신한다.
 */
function maskCode(src, { strings = true } = {}) {
  const s = String(src);
  const out = s.split('');
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' '; };
  if (acorn) {
    try {
      const marks = [];
      const tk = acorn.tokenizer(s, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, onComment: (_b, _t, a, b) => marks.push([a, b]) });
      for (const t of tk) {
        if (!strings) continue;
        if (t.type === acorn.tokTypes.string) marks.push([t.start + 1, t.end - 1]);
        else if (t.type === acorn.tokTypes.template) marks.push([t.start, t.end]);
      }
      for (const [a, b] of marks) blank(a, b);
      return out.join('');
    } catch { /* 아래 단순 분석 */ }
  }
  let i = 0;
  while (i < s.length) {
    const c = s[i]; const n = s[i + 1];
    if (c === '/' && n === '/') { const e = s.indexOf('\n', i); const end = e < 0 ? s.length : e; blank(i, end); i = end; }
    else if (c === '/' && n === '*') { const e = s.indexOf('*/', i + 2); const end = e < 0 ? s.length : e + 2; blank(i, end); i = end; }
    else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < s.length && s[j] !== c && !(c !== '`' && s[j] === '\n')) j += s[j] === '\\' ? 2 : 1;
      if (strings) blank(i + 1, Math.min(j, s.length));
      i = j + 1;
    } else i += 1;
  }
  return out.join('');
}

// ───── GA25·GA63: AST 기반 건너뛰기 옵션·케이스별 단언 수 ─────

const TEST_CALLEES = new Set(['test', 'it', 'describe', 'suite']);
const SKIP_NAMES = new Set(['skip', 'todo', 'only']);

function parseJsLoose(src) {
  if (!acorn) return null;
  for (const sourceType of ['module', 'script']) {
    try {
      return acorn.parse(src, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true });
    } catch { /* 다음 */ }
  }
  return null;
}

function walkAst(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const k of Object.keys(node)) {
    if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range') continue;
    const v = node[k];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') walkAst(x, visit); }
    else if (v && typeof v.type === 'string') walkAst(v, visit);
  }
}

function memberName(m) {
  if (!m || m.type !== 'MemberExpression') return null;
  if (!m.computed && m.property.type === 'Identifier') return m.property.name;
  if (m.property.type === 'Literal' && typeof m.property.value === 'string') return m.property.value;
  return null;
}
function memberChain(c) {
  const names = [];
  let cur = c;
  while (cur && cur.type === 'MemberExpression') { names.unshift(memberName(cur)); cur = cur.object; }
  return { root: cur && cur.type === 'Identifier' ? cur.name : null, names };
}
function propKeyName(p) {
  if (!p || p.type !== 'Property') return null;
  if (p.key.type === 'Identifier' && !p.computed) return p.key.name;
  if (p.key.type === 'Literal' && typeof p.key.value === 'string') return p.key.value;
  return null;
}
// r6 GA3·GA5~GA8: Node 단언 API(throws·rejects·doesNot*)는 이름이 아니라 파일의 바인딩 출처(node:assert 계열 import·require·구조분해·별칭)로 판정한다
const ASSERT_MOD = /^(?:node:)?assert(?:\/strict)?$/;
const THROW_FNS = new Set(['throws', 'rejects']);
const NOT_FNS = new Set(['doesNotThrow', 'doesNotReject']);
// r7 GA1·GA8·GA12: 단언 바인딩은 유효 범위(스코프)별로 판정한다. 최상위 바인딩에서 시작해 함수 · 블록 · catch · for 머리에 들어갈 때마다
// 그 스코프가 선언한 이름(매개변수 · 구조분해 · 기본값 · 나머지 · var · 함수 · 클래스 · let/const)을 가리고, 그 스코프 안의 단언 모듈 바인딩은 새로 묶는다.
// r7 GA2·GA10·GA11·GA13: x.assert.throws는 x가 지금 시험(test · it) 콜백의 첫 매개변수(TestContext)이고 가려지거나 재할당되지 않았을 때만 단언 API다.
const SCOPE_SETS = ['objs', 'throwFns', 'notFns', 'fns'];
const emptyBindings = () => ({ objs: new Set(), throwFns: new Set(), notFns: new Set(), fns: new Set(), hidden: new Set(), ctx: null });
const cloneBindings = (b) => ({ objs: new Set(b.objs), throwFns: new Set(b.throwFns), notFns: new Set(b.notFns), fns: new Set(b.fns), hidden: new Set(b.hidden), ctx: b.ctx });
/** 이 스코프에서 x를 단언 아닌 값으로 선언했다 — 바깥 단언 바인딩과 시험 맥락 이름을 가린다. */
function hideName(b, x) { for (const k of SCOPE_SETS) b[k].delete(x); b.hidden.add(x); if (b.ctx === x) b.ctx = null; }
function bindAssertMember(b, imported, local) {
  if (!imported) return hideName(b, local);
  for (const k of SCOPE_SETS) b[k].delete(local); b.hidden.delete(local); if (b.ctx === local) b.ctx = null;
  if (imported === 'strict' || imported === 'default') b.objs.add(local);
  else if (THROW_FNS.has(imported)) b.throwFns.add(local);
  else if (NOT_FNS.has(imported)) b.notFns.add(local);
  else b.fns.add(local);
}
const isAssertModReq = (x) => !!x && x.type === 'CallExpression' && x.callee.type === 'Identifier' && x.callee.name === 'require' && x.arguments[0] && x.arguments[0].type === 'Literal' && ASSERT_MOD.test(String(x.arguments[0].value));
/** 이 스코프에서 식 x가 Node 단언 객체(모듈 · require · await import · .strict · .default)인가. */
function isAssertObjExpr(b, x) {
  if (!x) return false;
  if (x.type === 'AwaitExpression') return isAssertObjExpr(b, x.argument);
  if (x.type === 'ImportExpression') return x.source.type === 'Literal' && ASSERT_MOD.test(String(x.source.value));
  if (isAssertModReq(x)) return true;
  if (x.type === 'Identifier') return b.objs.has(x.name);
  if (x.type === 'MemberExpression') { const m = memberName(x); return (m === 'strict' || m === 'default') && isAssertObjExpr(b, x.object); }
  return false;
}
/** 선언자 하나를 스코프 b에 묶는다 — 단언 모듈에서 온 이름은 단언 바인딩, 그 밖의 모든 이름은 가림. */
function bindDeclarator(b, d) {
  if (isAssertObjExpr(b, d.init)) {
    if (d.id.type === 'Identifier') return bindAssertMember(b, 'default', d.id.name);
    if (d.id.type === 'ObjectPattern') {
      for (const p of d.id.properties) {
        const v = p.type === 'Property' ? (p.value.type === 'AssignmentPattern' ? p.value.left : p.value) : null;
        if (v && v.type === 'Identifier') bindAssertMember(b, propKeyName(p), v.name);
        else for (const x of patternNames(p.type === 'Property' ? p.value : p.argument)) hideName(b, x);
      }
      return;
    }
  }
  if (d.id.type === 'Identifier' && d.init && d.init.type === 'MemberExpression' && isAssertObjExpr(b, d.init.object)) return bindAssertMember(b, memberName(d.init), d.id.name);
  for (const x of patternNames(d.id)) hideName(b, x);
}
const AST_SKIP_KEYS = new Set(['type', 'start', 'end', 'loc', 'range']);
const astKids = (node) => { const out = []; for (const k of Object.keys(node)) { if (AST_SKIP_KEYS.has(k)) continue; const v = node[k]; if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') out.push(x); } else if (v && typeof v.type === 'string') out.push(v); } return out; };
/** 함수 본문에서 끌어올려지는 var 선언자(안쪽 함수 · 클래스 본문은 빼고). */
function hoistedVars(node, out = []) {
  if (!node || typeof node.type !== 'string' || /Function/.test(node.type) || node.type === 'ClassBody') return out;
  if (node.type === 'VariableDeclaration' && node.kind === 'var') out.push(...node.declarations);
  for (const k of astKids(node)) hoistedVars(k, out);
  return out;
}
/** 문장 목록이 직접 선언하는 이름(let · const · var · 함수 · 클래스)을 스코프 b에 묶는다. */
function bindStatements(b, stmts) {
  for (const s0 of stmts) {
    const s = (s0.type === 'ExportNamedDeclaration' || s0.type === 'ExportDefaultDeclaration') && s0.declaration ? s0.declaration : s0;
    if (s.type === 'VariableDeclaration') for (const d of s.declarations) bindDeclarator(b, d);
    else if ((s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id) hideName(b, s.id.name);
  }
}
/** name을 body 안에서 다시 할당하는가(= · += · ++ · for (name of …)). */
function reassigns(body, name) {
  let hit = false;
  walkAst(body, (n) => {
    if (hit) return;
    if (n.type === 'AssignmentExpression' && patternNames(n.left).includes(name)) hit = true;
    else if (n.type === 'UpdateExpression' && n.argument.type === 'Identifier' && n.argument.name === name) hit = true;
    else if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type !== 'VariableDeclaration' && patternNames(n.left).includes(name)) hit = true;
  });
  return hit;
}
/** 함수 스코프에 들어간다 — 자기 이름 · 모든 매개변수 바인딩 · 끌어올려지는 var · 본문 직속 함수 선언을 가린다. isTest면 첫 매개변수를 시험 맥락으로 둔다. */
function enterFunction(b, fn, isTest) {
  const c = cloneBindings(b);
  if (fn.type !== 'FunctionDeclaration' && fn.id) hideName(c, fn.id.name);
  for (const p of fn.params) for (const x of patternNames(p)) hideName(c, x);
  if (fn.body && fn.body.type === 'BlockStatement') {
    for (const d of hoistedVars(fn.body)) bindDeclarator(c, d);
    for (const s of fn.body.body) if (s.type === 'FunctionDeclaration' && s.id) hideName(c, s.id.name);
  }
  if (isTest) { const p0 = fn.params[0]; c.ctx = p0 && p0.type === 'Identifier' && !reassigns(fn.body, p0.name) ? p0.name : null; }
  return c;
}
/** 이 노드가 새 렉시컬 스코프를 열면 그 스코프의 바인딩을, 아니면 b를 돌려준다(함수는 scopedWalk가 따로 연다). */
function enterScope(b, node) {
  if (node.type === 'BlockStatement' || node.type === 'StaticBlock') { const c = cloneBindings(b); bindStatements(c, node.body); return c; }
  if (node.type === 'CatchClause') { const c = cloneBindings(b); for (const x of patternNames(node.param)) hideName(c, x); return c; }
  if (/^For(?:In|Of)?Statement$/.test(node.type)) { const d = node.init || node.left; if (d && d.type === 'VariableDeclaration') { const c = cloneBindings(b); bindStatements(c, [d]); return c; } }
  if (node.type === 'SwitchStatement') { const c = cloneBindings(b); bindStatements(c, node.cases.flatMap((k) => k.consequent)); return c; }
  return b;
}
/** test · it · t.test · test.skip 같은 시험 케이스 등록인가(첫 매개변수가 TestContext인 콜백). */
function isTestCaseCallee(c) {
  if (c.type === 'Identifier') return c.name === 'test' || c.name === 'it';
  const { root, names } = memberChain(c);
  if (!root || !names.length || names.includes(null)) return false;
  const last = names[names.length - 1];
  return last === 'test' || last === 'it' || ((root === 'test' || root === 'it') && names.length === 1 && SKIP_NAMES.has(last));
}
/**
 * 파일 최상위(Program 직속)의 Node 단언 바인딩.
 * objs: 단언 객체 이름(default·namespace import, require, .strict 별칭), throwFns/notFns: 단언 모듈에서 가져온 throws·rejects / doesNot* 이름,
 * fns: 그 밖에 단언 모듈에서 가져온 함수 이름, hidden: 최상위에서 단언 아닌 값으로 선언한 이름. 안쪽 스코프의 선언은 scopedWalk가 그 스코프에서만 가린다.
 */
function collectAssertBindings(ast) {
  const b = emptyBindings();
  if (!ast || ast.type !== 'Program') return b;
  for (let pass = 0; pass < 2; pass++) { // 뒤에 선언된 별칭(const ss = a.strict)까지 묶는다
    for (const n of ast.body) {
      if (n.type !== 'ImportDeclaration') continue;
      const mod = ASSERT_MOD.test(String(n.source.value));
      for (const s of n.specifiers) {
        if (!mod) hideName(b, s.local.name);
        else if (s.type === 'ImportSpecifier') bindAssertMember(b, s.imported.type === 'Identifier' ? s.imported.name : String(s.imported.value), s.local.name);
        else bindAssertMember(b, 'default', s.local.name);
      }
    }
    bindStatements(b, ast.body);
    for (const d of hoistedVars({ type: 'BlockStatement', body: ast.body.filter((s) => s.type !== 'VariableDeclaration') })) bindDeclarator(b, d);
  }
  return b;
}
/** Node 단언 객체(바인딩)인가 — 조각 코드 호환으로 어느 스코프에서도 선언되지 않은 assert · strict도 단언 객체로 본다. */
const nodeAssertObj = (b, name) => !!name && !b.hidden.has(name) && (b.objs.has(name) || name === 'assert' || name === 'strict');
/** 단언 API 호출의 메서드 이름(이 스코프의 Node 단언 바인딩 · 시험 맥락일 때만) — 아니면 null. */
function assertApiName(b, callee) {
  if (callee.type === 'Identifier') {
    if (b.throwFns.has(callee.name)) return 'throws';
    if (b.notFns.has(callee.name)) return 'doesNotThrow';
    return null;
  }
  if (callee.type !== 'MemberExpression') return null;
  const { root, names } = memberChain(callee);
  if (!root || names.includes(null)) return null;
  let rest = null;
  if (nodeAssertObj(b, root)) rest = names;
  else if (names[0] === 'assert' && b.ctx && root === b.ctx) rest = names.slice(1); // 시험 콜백 첫 매개변수의 TestContext.assert만
  if (!rest) return null;
  if (rest[0] === 'strict') rest = rest.slice(1);
  if (rest.length !== 1) return null;
  return THROW_FNS.has(rest[0]) ? 'throws' : NOT_FNS.has(rest[0]) ? 'doesNotThrow' : null;
}
/** 단언 호출 수 — 예전 이름 규칙(assert · expect · t.assert)에 더해 이 스코프의 Node 단언 바인딩 별칭(myAssert.equal · 가져온 equal · th)도 센다. 콜백 실행 판정은 assertApiName만 따른다. */
function isAssertCall(n, b) {
  const c = n.callee;
  if (c.type === 'Identifier') {
    if (c.name === 'assert' || c.name === 'expect') return true;
    return !!b && SCOPE_SETS.some((k) => b[k].has(c.name));
  }
  if (c.type !== 'MemberExpression') return false;
  const { root, names } = memberChain(c);
  if (root === 'assert' || (root === 't' && names[0] === 'assert')) return true;
  return !!b && (nodeAssertObj(b, root) || assertApiName(b, c) !== null);
}
function literalTitle(a0) {
  if (!a0) return null;
  if (a0.type === 'Literal' && typeof a0.value === 'string') return a0.value;
  if (a0.type === 'TemplateLiteral' && !a0.expressions.length) return a0.quasis[0].value.cooked;
  return null;
}

const TS_FILE = /\.[cm]?tsx?$/;
/** GF19: TS 시험은 형 표기를 공백으로 지워(자리 보존) JS로 본다. 지울 수 없으면 null. */
function stripTypes(src) {
  try { return require('node:module').stripTypeScriptTypes(src); } catch { return null; }
}
const isConst = (n, want) => !!n && n.type === 'Literal' && Boolean(n.value) === want;
/** 이 문장 뒤의 문장에 닿을 수 없는가(무조건 return·throw·process.exit). */
function terminates(s) {
  if (!s) return false;
  if (s.type === 'ReturnStatement' || s.type === 'ThrowStatement') return true;
  if (s.type === 'ExpressionStatement') { const c = s.expression.type === 'CallExpression' && memberChain(s.expression.callee); return !!c && c.root === 'process' && c.names[0] === 'exit'; }
  if (s.type === 'BlockStatement') return s.body.some(terminates);
  if (s.type === 'LabeledStatement') return terminates(s.body);
  if (s.type === 'IfStatement') return isConst(s.test, true) ? terminates(s.consequent) : isConst(s.test, false) ? terminates(s.alternate) : terminates(s.consequent) && terminates(s.alternate);
  if (s.type === 'TryStatement') return terminates(s.finalizer) || (terminates(s.block) && (!s.handler || terminates(s.handler.body)));
  return false;
}
/**
 * 스코프를 따라 내려가며 visit(node, 지금 스코프의 단언 바인딩)을 부른다.
 * prune이면 GF20: 닿을 수 있는 노드만 본다(앞선 무조건 return·throw 뒤, if (false) 안은 빼고, 끌어올려지는 함수 선언은 본다). fnOk가 거절한 함수 안은 보지 않는다.
 * testFns: 시험 케이스 콜백(첫 매개변수가 TestContext) — 시험 등록 호출을 지나며 그 함수 인자를 더한다.
 */
function scopedWalk(node, sc, visit, opt = {}) {
  if (!node || typeof node.type !== 'string') return;
  const { prune, fnOk, testFns } = opt;
  if (prune && node.type === 'IfStatement' && isConst(node.test, true)) return scopedWalk(node.consequent, sc, visit, opt);
  if (prune && node.type === 'IfStatement' && isConst(node.test, false)) return scopedWalk(node.alternate, sc, visit, opt);
  let s = sc;
  if (/Function/.test(node.type)) { if (fnOk && !fnOk(node)) return; s = enterFunction(sc, node, !!testFns && testFns.has(node)); }
  else s = enterScope(sc, node);
  if (testFns && node.type === 'CallExpression' && isTestCaseCallee(node.callee)) for (const a of node.arguments) if (isFn(a)) testFns.add(a);
  visit(node, s);
  let kids = astKids(node);
  if (prune && node.type === 'BlockStatement') { const cut = node.body.findIndex(terminates); if (cut >= 0) kids = node.body.filter((x, i) => i <= cut || x.type === 'FunctionDeclaration'); }
  for (const k of kids) scopedWalk(k, s, visit, opt);
}
/** GA12·GA37: 실제로 실행되는 콜백 인자 자리만(thisArg 같은 값 인자는 빼고). null이면 모든 인자(시험·훅 API). */
const CALLBACK_RUNNERS = new Map([...['forEach', 'map', 'flatMap', 'filter', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'reduce', 'reduceRight', 'sort', 'catch', 'finally',
  'Promise'].map((k) => [k, [0]]), ['then', [0, 1]], ['replace', [1]], ['replaceAll', [1]],
...['test', 'it', 'describe', 'suite', 'before', 'after', 'beforeEach', 'afterEach'].map((k) => [k, null])]);
const isFn = (n) => !!n && /Function/.test(n.type);
const calleeKey = (c) => { if (c.type === 'Identifier') return c.name; const { root, names } = memberChain(c); return root && names.length === 1 && names[0] !== null ? `${root}.${names[0]}` : null; };
/** GB14: 지역 함수의 단언은 닿는 곳에서 불리거나 콜백으로 넘겨질 때만 센다. body는 시험 콜백 함수, scope는 그 콜백이 놓인 자리의 단언 바인딩, isTest면 콜백 첫 매개변수가 TestContext. */
function reachableAsserts(body, scope, isTest = true) {
  const sc0 = scope || collectAssertBindings(body);
  const named = new Map(); const byName = new Map();
  const name = (fn, key) => { if (isFn(fn)) { named.set(fn, key); byName.set(key, fn); } };
  walkAst(body, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id) name(n, n.id.name);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init) {
      name(n.init, n.id.name);
      if (n.init.type === 'ObjectExpression') for (const p of n.init.properties) if (propKeyName(p) !== null) name(p.value, `${n.id.name}.${propKeyName(p)}`);
    }
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') { const k = calleeKey(n.left); if (k) name(n.right, k); }
  });
  const calledParams = (fn) => { const ps = fn.params.map((p) => (p.type === 'Identifier' ? p.name : null)); const out = new Set(); walkAst(fn.body, (n) => { if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && ps.includes(n.callee.name)) out.add(ps.indexOf(n.callee.name)); }); return out; };
  let called = new Set(); let count = 0;
  for (let size = -1; size !== called.size;) {
    size = called.size; count = 0;
    const now = new Set(called); const live = new Set();
    const mark = (a) => { if (isFn(a)) live.add(a); else if (a && a.type === 'Identifier') now.add(a.name); };
    const testFns = new Set(isTest && isFn(body) ? [body] : []);
    scopedWalk(body, sc0, (n, ab) => {
      if (n.type !== 'CallExpression' && n.type !== 'NewExpression') return;
      if (n.type === 'CallExpression' && isAssertCall(n, ab)) count += 1;
      const key = calleeKey(n.callee);
      if (isFn(n.callee)) live.add(n.callee); else if (key && n.type === 'CallExpression') now.add(key);
      const last = n.callee.type === 'Identifier' ? n.callee.name : memberName(n.callee);
      // GA9: from은 수신자가 바로 Array일 때만(Array.from의 mapFn) — Buffer.from(x, check) 같은 값 인자는 콜백이 아니다
      // r6 GA3·GA5~GA8: throws·rejects(·doesNot*)는 node:assert 계열 바인딩(별칭 포함)일 때만 — 출처 없는 맨 이름 · 지역 동명 함수는 아니다
      const ch = n.callee.type === 'Identifier' ? { root: last, names: [] } : memberChain(n.callee); const full = ch.root && !ch.names.includes(null) ? [ch.root, ...ch.names].join('.') : null;
      const api = n.type === 'CallExpression' ? assertApiName(ab, n.callee) : null;
      const at = CALLBACK_RUNNERS.has(last) ? CALLBACK_RUNNERS.get(last) : api === 'throws' ? [0, 1] : api === 'doesNotThrow' ? [0]
        : /^(?:Array|(?:Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32|Float16|Float32|Float64|BigInt64|BigUint64)Array)\.from$/.test(full || '') ? [1] : undefined;
      if (at !== undefined) n.arguments.forEach((x, i) => { if (!at || at.includes(i)) mark(x); });
      const local = key && byName.get(key);
      if (local) for (const i of calledParams(local)) mark(n.arguments[i]);
    }, { prune: true, fnOk: (f) => f === body || live.has(f) || called.has(named.get(f)), testFns });
    called = now;
  }
  return count;
}
/** 구문 분석이 안 되는 시험의 케이스별 단언 수 — 제목에서 다음 케이스 제목 앞까지(주석을 지운 글). */
function regexTestCases(code) {
  const heads = [...String(code).matchAll(/\b(?:test|it)(?:\.\w+)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)];
  return new Map(heads.map((m, i) => [m[2], countMatches(code.slice(m.index, heads[i + 1] ? heads[i + 1].index : undefined), RE_ASSERTS)]));
}

/** @returns {{skips:number, cases:Map<string,number>}|null} 구문 분석 실패면 null */
function astTestInfo(src) {
  const ast = parseJsLoose(String(src));
  if (!ast) return null;
  let skips = 0;
  const cases = new Map();
  const bindings = collectAssertBindings(ast);
  // r7 GA1·GA2: 케이스마다 그 시험 호출이 놓인 스코프의 바인딩으로 센다(다른 시험 · 바깥 describe의 지역 선언이 섞이지 않게)
  scopedWalk(ast, bindings, (n, sc) => {
    if (n.type === 'Property') {
      const k = propKeyName(n);
      if (k && SKIP_NAMES.has(k) && !(n.value.type === 'Literal' && (n.value.value === false || n.value.value === 0))) skips += 1;
      return;
    }
    if (n.type !== 'CallExpression') return;
    const c = n.callee;
    if (c.type === 'MemberExpression') {
      const { root, names } = memberChain(c);
      const last = names[names.length - 1];
      if (SKIP_NAMES.has(last) && (TEST_CALLEES.has(root) || root === 't' || root === 'context')) skips += 1;
    }
    const base = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && c.object.type === 'Identifier' ? c.object.name : null);
    if (!TEST_CALLEES.has(base)) return;
    const title = literalTitle(n.arguments[0]);
    const fn = [...n.arguments].reverse().find((a) => a.type === 'FunctionExpression' || a.type === 'ArrowFunctionExpression');
    if (title == null || !fn) return;
    const count = reachableAsserts(fn, sc, isTestCaseCallee(c));
    let key = title;
    for (let i = 2; cases.has(key); i++) key = `${title}#${i}`;
    cases.set(key, count);
  });
  return { skips, cases };
}

/** 기존 시험 파일 삭제·건너뛰기 추가·단언 축소·상수 참 단언 치환·시험 제목 삭제/변경을 찾는다(GC31). */
function analyzeTestWeakening(baseDir, workDir, testRels) {
  const problems = [];
  for (const rel of testRels) {
    const before = path.join(baseDir, rel);
    if (!fs.existsSync(before)) continue;
    const after = path.join(workDir, rel);
    let afterStat = null;
    try { afterStat = fs.lstatSync(after); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!afterStat) { problems.push({ file: rel, why: 'deleted' }); continue; }
    if (!afterStat.isFile()) { problems.push({ file: rel, why: 'not_regular_file' }); continue; }
    const rawA = fs.readFileSync(before, 'utf8');
    const rawB = fs.readFileSync(after, 'utf8');
    if (rawA === rawB) continue;
    // GE15: 셈은 주석·문자열을 지운 코드로, 상수 참 단언·제목은 주석만 지운 코드로 한다(주석 처리한 단언·시험은 사라진 것으로 본다)
    const [a, b] = [maskCode(rawA), maskCode(rawB)];
    const [ca, cb] = [maskCode(rawA, { strings: false }), maskCode(rawB, { strings: false })];
    if (countMatches(b, RE_TESTS) < countMatches(a, RE_TESTS)) problems.push({ file: rel, why: 'fewer_tests' });
    if (countMatches(b, RE_SKIPS) > countMatches(a, RE_SKIPS)) problems.push({ file: rel, why: 'skip_or_todo_added' });
    if (countMatches(b, RE_ASSERTS) < countMatches(a, RE_ASSERTS)) problems.push({ file: rel, why: 'fewer_assertions' });
    if (countTrivialAsserts(cb) > countTrivialAsserts(ca)) problems.push({ file: rel, why: 'trivial_assertion_added' });
    const afterTitles = new Set(testTitles(cb));
    const lost = testTitles(ca).filter((t) => !afterTitles.has(t));
    if (lost.length) problems.push({ file: rel, why: 'test_title_removed_or_renamed', titles: lost.slice(0, 20) });
    // GA25·GA63: AST로 문자열 키 옵션({'skip': true})과 케이스별 단언 수를 본다(다른 케이스에 단언을 보태 총합을 맞춰도 잡는다)
    const info = (raw) => { const js = TS_FILE.test(rel) ? stripTypes(raw) : raw; return js === null ? null : astTestInfo(js); };
    let [ia, ib] = [info(rawA), info(rawB)];
    if (!ia || !ib) [ia, ib] = [ca, cb].map((c) => ({ skips: 0, cases: regexTestCases(c) }));
    {
      const has = (why) => problems.some((p) => p.file === rel && p.why === why);
      if (ib.skips > ia.skips && !has('skip_or_todo_added')) problems.push({ file: rel, why: 'skip_or_todo_added' });
      const fewer = [...ia.cases].filter(([t, n]) => ib.cases.has(t) && ib.cases.get(t) < n).map(([t]) => t);
      if (fewer.length) {
        const prev = problems.find((p) => p.file === rel && p.why === 'fewer_assertions');
        if (prev) prev.titles = fewer.slice(0, 20);
        else problems.push({ file: rel, why: 'fewer_assertions', titles: fewer.slice(0, 20) });
      }
    }
  }
  return problems;
}

function splitLines(text) {
  const s = String(text);
  if (s === '') return [];
  const lines = s.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * GC32: 순서를 지키는 줄 diff(Myers 최단 편집 거리) = 추가 줄 + 삭제 줄.
 * 블록 순서만 바꿔도 실제로 옮긴 줄 수만큼 센다. 너무 크면(편집 거리 상한 초과) 상한값(n+m)을 돌려준다.
 */
function lineDelta(a, b, cap = 50_000) {
  let x = splitLines(a);
  let y = splitLines(b);
  // 공통 앞·뒤를 잘라 계산량을 줄인다
  let pre = 0;
  while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre += 1;
  let suf = 0;
  while (suf < x.length - pre && suf < y.length - pre && x[x.length - 1 - suf] === y[y.length - 1 - suf]) suf += 1;
  x = x.slice(pre, x.length - suf);
  y = y.slice(pre, y.length - suf);
  const n = x.length; const m = y.length;
  if (!n || !m) return n + m;
  const max = Math.min(n + m, cap);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let xi = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
      let yi = xi - k;
      while (xi < n && yi < m && x[xi] === y[yi]) { xi += 1; yi += 1; }
      v[off + k] = xi;
      if (xi >= n && yi >= m) return d;
    }
  }
  return n + m;
}

function diffTrees(baseDir, workDir) {
  const baseFiles = new Set(listFiles(baseDir));
  const workFiles = new Set(listFiles(workDir));
  const changed = [];
  for (const rel of new Set([...baseFiles, ...workFiles])) {
    const inBase = baseFiles.has(rel);
    const inWork = workFiles.has(rel);
    if (inBase && inWork) {
      const a = fs.readFileSync(path.join(baseDir, rel));
      const b = fs.readFileSync(path.join(workDir, rel));
      if (!a.equals(b)) changed.push({ rel, op: 'MODIFY', lines: lineDelta(a.toString('utf8'), b.toString('utf8')) });
    } else if (inWork) {
      changed.push({ rel, op: 'CREATE', lines: lineDelta('', fs.readFileSync(path.join(workDir, rel), 'utf8')) });
    } else {
      changed.push({ rel, op: 'DELETE', lines: lineDelta(fs.readFileSync(path.join(baseDir, rel), 'utf8'), '') });
    }
  }
  return changed.sort((x, y) => x.rel.localeCompare(y.rel));
}

// ───────────────────────── Red-to-Green ─────────────────────────

const SECRET_ENV = /(?:API_?KEY|SECRET|TOKEN|PASSWORD|PASSWD|_PWD$|PRIVATE_KEY|CREDENTIAL|SERVICE_ROLE_KEY|DATABASE_UR[LI]|DB_UR[LI]|POSTGRES_URL|REDIS_URL|MONGODB_URI|MYSQL_URL|DIRECT_URL|_AUTH$|CONN(?:ECTION)?_STR)/i;
const CRED_URL = /:\/\/[^/\s:@]+:[^/\s@]+@/;
const LOOP_ENV_KEYS = new Set(['SYNK_LOOP_WORKTREE_ROOT', 'SYNK_LOOP_READONLY_NM', 'SYNK_LOOP_PROTECT_ROOT', 'SYNK_LOOP_ALLOW_WRITE', 'SYNK_LOOP_PROTECT_BRIDGE', 'SYNK_LOOP_LOWIL_HELPER', 'SYNK_LOOP_POSIX_HELPER', 'SYNK_LOOP_ENV_ALLOW', 'SYNK_LOOP_RUN_ID']);
const SAFE_ENV_KEYS = new Set(['PATH', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'WINDIR', 'COMSPEC', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData', 'CommonProgramFiles', 'CommonProgramFiles(x86)', 'CommonProgramW6432', 'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE', 'OS', 'USERNAME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TERM', 'COLORTERM', 'FORCE_COLOR', 'NO_COLOR', 'CI', 'NODE_ENV', 'NODE_PATH',
  'NODE_EXTRA_CA_CERTS', 'UV_THREADPOOL_SIZE', 'GIT_EXEC_PATH', 'GIT_TEMPLATE_DIR', 'SYSTEMDRIVE', 'SystemDrive']);
const ENV_POLICY = Object.freeze({ safe: [...SAFE_ENV_KEYS], loop: [...LOOP_ENV_KEYS], secret: [SECRET_ENV.source, SECRET_ENV.flags], cred: [CRED_URL.source, CRED_URL.flags] });
/**
 * 자식 환경 선별(바깥 이름을 참조하지 않는다 — 자식 프리로드에 문자열로 넣는다). base에서는 안전 키·허가 키만, extra에서는 루프 키와
 * 인증 URL 값이 아닌 안전 키·허가 키만 받는다. GA19: Windows는 키를 대소문자 없이 대조하고 같은 키는 하나만 남긴다(뒤 값이 이긴다).
 */
function filterChildEnv(base, extra, policy, allowKeys = [], win = process.platform === 'win32') {
  const norm = (k) => (win ? String(k).toUpperCase() : String(k));
  const [safe, allow, loop] = [policy.safe, allowKeys, policy.loop].map((xs) => new Set(xs.map(norm)));
  const secret = new RegExp(...policy.secret); const cred = new RegExp(...policy.cred);
  const out = {}; const keyOf = new Map();
  const put = (k, v) => { const n = norm(k); if (keyOf.has(n)) delete out[keyOf.get(n)]; keyOf.set(n, k); out[k] = v; };
  for (const [k, v] of Object.entries(base || {})) if (v !== undefined && (safe.has(norm(k)) || allow.has(norm(k)))) put(k, v);
  // GA5: 명시 env({ ...process.env } 포함)도 안전 키 · 수신자별 허가 키(인증 URL 값은 거절) · 루프 내부 키만 받는다 — 이름만 보고 통과시키는 폴백은 없다
  for (const [k, v] of Object.entries(extra || {})) if (v !== undefined && (loop.has(norm(k)) || ((safe.has(norm(k)) || allow.has(norm(k))) && !cred.test(String(v))))) put(k, v);
  return out;
}
function pickEnv(extra = {}, allowKeys = []) {
  return filterChildEnv(process.env, extra === process.env ? {} : extra, ENV_POLICY, allowKeys);
}

/** 자식 Node 프리로드(GF2) — 파일로 두면 워커가 고칠 수 있어 data: URL로 NODE_OPTIONS에 박는다. 환경변수가 없으면 아무것도 하지 않는다. */
const GUARD_IMPORT = `--import "data:text/javascript;base64,${Buffer.from(`const { SYNK_LOOP_PROTECT_ROOT: root, SYNK_LOOP_ALLOW_WRITE: allow, SYNK_LOOP_PROTECT_BRIDGE: bridge, SYNK_LOOP_LOWIL_HELPER: lowil, SYNK_LOOP_POSIX_HELPER: posix, SYNK_LOOP_ENV_ALLOW: envAllowRaw, NODE_OPTIONS: nodeOptions } = process.env;
const envAllow = String(envAllowRaw || '').split(',').filter(Boolean); const policy = ${JSON.stringify(ENV_POLICY)}; const filterEnv = (e) => (${filterChildEnv.toString()})({}, e, policy, envAllow);
const loopEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^SYNK_LOOP_/i.test(k)));
let readonly = []; try { readonly = JSON.parse(process.env.SYNK_LOOP_READONLY_RELS || '[]'); } catch { readonly = []; }
if (root && allow) (${wireWriteGuard.toString()})(() => ({ root, allow, readonly, protect: [bridge], lowil, posix, wrapPosix: ${posixWrapArgv.toString()}, nodeOptions, envAllow, safeEnv: process.env, filterEnv, loopEnv }), () => {}, ${splitShellWords.toString()});`).toString('base64')}"`;
/** GA3: 루프가 직접 만드는 신뢰 NODE_OPTIONS(CJS·ESM 읽기 전용 리졸버 + 쓰기 감시 GUARD_IMPORT) — 호출자가 덧붙인 바깥 플래그는 넣지 않는다. */
function trustedNodeOptions() {
  try { return require(CJS_RESOLVER).buildSafeNodeOptions({ existingNodeOptions: GUARD_IMPORT, cjsResolverPath: CJS_RESOLVER, esmResolverPath: ESM_RESOLVER }); } catch { return GUARD_IMPORT; }
}
function childEnv(extra = {}, treeRoot, allowKeys = []) {
  const env = pickEnv(extra, allowKeys);
  delete env.NODE_TEST_CONTEXT; // 상위 node --test 의 자식 프로토콜이 새지 않게
  delete env.NODE_TEST_WORKER_ID;
  if (treeRoot) {
    env.SYNK_LOOP_WORKTREE_ROOT = treeRoot;
    if (env.SYNK_LOOP_PROTECT_ROOT) env.SYNK_LOOP_ALLOW_WRITE = path.resolve(treeRoot);
    env.NODE_OPTIONS = GUARD_IMPORT;
    applyGitIsolation(env, treeRoot);
    try {
      const { buildSafeNodeOptions } = require(CJS_RESOLVER);
      env.NODE_OPTIONS = buildSafeNodeOptions({ existingNodeOptions: GUARD_IMPORT, cjsResolverPath: CJS_RESOLVER, esmResolverPath: ESM_RESOLVER });
    } catch { /* 리졸버 없이도 시험은 돈다 */ }
  }
  return env;
}

function runNodeTest(dir, files, { pattern, env, timeoutMs = 120000 } = {}) {
  const args = ['--test', '--test-reporter=tap'];
  if (pattern) args.push(`--test-name-pattern=${pattern}`);
  args.push(...files);
  const r = spawnSync(process.execPath, args, { cwd: dir, env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 1 << 26 });
  return { status: r.status, signal: r.signal ?? null, output: `${r.stdout || ''}\n${r.stderr || ''}`, error: r.error };
}

/** `not ok N - <name>` 줄 다음의 YAML 진단 블록을 잘라 온다. */
function failureBlock(output, idRe) {
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^\\s*not ok \\d+ - ${idRe}`).test(l));
  if (start < 0) return null;
  const indent = lines[start].match(/^\s*/)[0].length;
  const out = [lines[start]];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    const ind = l.match(/^\s*/)[0].length;
    if (/^\s*(?:ok|not ok) \d+ /.test(l) && ind <= indent) break;
    if (/^\s*# (?:Subtest|tests|suites|pass|fail)\b/.test(l) && ind <= indent) break;
    out.push(l);
  }
  return out.join('\n');
}

/**
 * GC30: 실패 블록의 TAP YAML 진단을 키 단위로 읽는다. 키는 `---` 줄과 같은 들여쓰기에 있는 줄만 인정하고,
 * 더 깊이 들여 쓴 줄(error: |- 의 본문 등)은 그 키의 값으로 묶는다. 오류 메시지 안에 `code: 'ERR_ASSERTION'`을
 * 적어 넣어도 키 자리에 올라오지 못한다.
 */
function parseTapDiagnostic(block) {
  const lines = String(block || '').split(/\r?\n/);
  const startIdx = lines.findIndex((l) => /^\s*---\s*$/.test(l));
  if (startIdx < 0) return null;
  const indent = lines[startIdx].match(/^\s*/)[0];
  const keys = {};
  let cur = null;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l === `${indent}...` || /^\s*\.\.\.\s*$/.test(l) && l.match(/^\s*/)[0].length <= indent.length) break;
    const m = l.match(new RegExp(`^${indent}([A-Za-z_][\\w-]*):(?:\\s(.*))?$`));
    if (m && !l.slice(indent.length).startsWith(' ')) {
      cur = m[1];
      keys[cur] = { inline: (m[2] || '').trim(), body: [] };
    } else if (cur && l.startsWith(`${indent} `)) {
      keys[cur].body.push(l.slice(indent.length + 2));
    }
  }
  const scalar = (k) => {
    if (!keys[k]) return null;
    const v = keys[k].inline;
    if (/^[|>][-+]?$/.test(v)) return keys[k].body.join('\n');
    return v.replace(/^'(.*)'$/s, '$1').replace(/^"(.*)"$/s, '$1');
  };
  return { code: scalar('code'), name: scalar('name'), error: scalar('error'), location: scalar('location'), keys: Object.keys(keys) };
}

function isAssertionFailure(diag) {
  return !!diag && diag.code === 'ERR_ASSERTION' && /^AssertionError(?:\s|$|\[)/.test(String(diag.name || ''));
}

/** GF18: 건너뛰지 않은(# SKIP · # TODO 없는) `ok N - [ID] …` 줄마다 그 시험의 출력 블록(다음 시험·계획 줄 앞까지). */
function greenBlocks(output, idRe) {
  const lines = String(output).split(/\r?\n/);
  const head = new RegExp(`^\\s*ok \\d+ - ${idRe}`);
  return lines.flatMap((l, i) => {
    if (!head.test(l) || /(?<!\\)#\s*(?:SKIP|TODO)\b/i.test(l)) return [];
    const end = lines.findIndex((x, k) => k > i && /^\s*(?:(?:not )?ok \d+ |# Subtest: |\d+\.\.\d+)/.test(x));
    return [lines.slice(i, end < 0 ? undefined : end).join('\n')];
  });
}

const LOAD_ERROR = /SyntaxError|ERR_MODULE_NOT_FOUND|Cannot find module|ERR_REQUIRE_|ERR_IMPORT_|ERR_UNKNOWN_FILE_EXTENSION|ERR_PACKAGE_PATH_NOT_EXPORTED/;

/** 최상위 test('[ID] …') 제목들 (카본 B3) */
function topLevelTestTitles(raw, id) {
  const source = stripTypes(raw) ?? raw;
  const nameRe = new RegExp(`^\\[${escapeRegExp(id)}\\]\\s`);
  if (acorn) {
    let ast = null;
    for (const sourceType of ['module', 'script']) {
      try { ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true }); break; } catch { /* 다음 */ }
    }
    if (ast) {
      return ast.body.map((st) => {
        let e = st.type === 'ExpressionStatement' ? st.expression : null;
        if (e && e.type === 'AwaitExpression') e = e.argument;
        if (!e || e.type !== 'CallExpression') return false;
        const c = e.callee;
        const name = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && c.object.type === 'Identifier' ? c.object.name : '');
        if (!['test', 'it'].includes(name)) return false;
        if (c.type === 'MemberExpression' && ['skip', 'todo'].includes(c.property.name)) return false;
        const a0 = e.arguments[0];
        const title = a0 && (a0.type === 'Literal' ? a0.value : (a0.type === 'TemplateLiteral' && !a0.expressions.length ? a0.quasis[0].value.cooked : null));
        return typeof title === 'string' && nameRe.test(title) && title;
      }).filter(Boolean);
    }
  }
  const head = new RegExp(`(?:await\\s+)?(?:test|it)\\s*\\(\\s*(['"\`])(\\[${escapeRegExp(id)}\\]\\s(?:(?!\\1)[^\\\\\\n])*)\\1`, 'y');
  const masked = maskCode(source);
  const depthAt = []; let depth = 0;
  for (let i = 0; i < masked.length; i++) { depthAt[i] = depth; const c = masked[i]; if ('{(['.includes(c)) depth += 1; else if ('})]'.includes(c)) depth = Math.max(0, depth - 1); }
  // GA11·GA27: 깊이 0이어도 문장 맨 앞일 때만 최상위다 — 파일 시작이거나 바로 앞 코드가 ;·} 일 때만(무중괄호 if (…)·else·do·=> 본문은 뺀다)
  // GA10: 세미콜론을 생략한 앞 문장(줄바꿈 뒤 ASI)도 문장 맨 앞으로 보되, else·do·식 연산자·=> 뒤와 무중괄호 if/for/while/with/switch (…) 본문은 뺀다
  const stmtStart = (i) => {
    const before = masked.slice(0, i).trimEnd();
    if (!before || /[;}]$/.test(before)) return true;
    if (!/[\r\n]/.test(masked.slice(before.length, i))) return false;
    if (/(?:^|[^\w$])(?:else|do)$/.test(before) || /(?:=>|\?\.|\.|[-+*/%&|^!~?:=,<])$/.test(before)) return false; // GA7: . · ?. 뒤 줄바꿈은 멤버 접근의 연속
    if (before.endsWith(')')) {
      let d = 0; let j = before.length - 1;
      for (; j >= 0; j--) { if (before[j] === ')') d += 1; else if (before[j] === '(' && --d === 0) break; }
      if (/(?:^|[^\w$.])(?:if|for(?:\s+await)?|while|with|switch)\s*$/.test(before.slice(0, Math.max(0, j)))) return false;
    }
    return true;
  };
  return [...masked.matchAll(/(?<![\w$.])(?:await\s+)?(?:test|it)\s*\(/g)].flatMap((m) => { if (depthAt[m.index] || !stmtStart(m.index)) return []; head.lastIndex = m.index; const t = head.exec(source); return t ? [t[2]] : []; });
}
function hasTopLevelTest(source, id) { return topLevelTestTitles(source, id).length > 0; }

const readJs = (file) => { const src = fs.readFileSync(file, 'utf8'); return TS_FILE.test(file) ? stripTypes(src) ?? src : src; };
function resolveModuleFile(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const ext = (base.match(/\.(?:[cm]?js|jsx)$/) || [''])[0];
  const stem = base.slice(0, base.length - ext.length);
  const alt = { '.mjs': ['.mts'], '.cjs': ['.cts'], '.js': ['.ts', '.tsx'], '.jsx': ['.tsx', '.ts'] }[ext];
  return (alt ? [base, ...alt.map((e) => stem + e)]
    : [base, ...['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.tsx', ...['js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'tsx'].map((e) => `/index.${e}`)].map((e) => base + e)])
    .find((c) => { try { return fs.statSync(c).isFile(); } catch { return false; } }) || null;
}
const patternNames = (p) => (!p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap((x) => patternNames(x.value || x.argument))
  : p.type === 'ArrayPattern' ? p.elements.flatMap(patternNames) : patternNames(p.left || p.argument));
const literalRequire = (n) => (n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'require' && n.arguments[0] ? literalTitle(n.arguments[0]) : null);

/**
 * F2: 모듈이 내보내는 이름. ns = ESM 이름공간, cjs = module.exports, def = default 내보내기의 칸. open이면 정적으로 다 알 수 없다.
 * @returns {{esm:boolean, names:Set<string>, open:boolean, def:{names:Set<string>, open:boolean}, src:string}|null} 구문 분석 실패면 null
 */
function moduleExports(file, seen = new Set()) {
  const blank = () => ({ names: new Set(), open: false });
  if (seen.has(file)) return { esm: true, ...blank(), def: blank(), src: '' };
  seen.add(file);
  const src = readJs(file);
  const ast = parseJsLoose(src);
  if (!ast) return null;
  const out = { esm: false, ...blank(), def: blank(), src };
  const add = (to, from) => { if (!from || from.open) to.open = true; if (from) for (const n of from.names) to.names.add(n); };
  const fromSpec = (spec) => { const f = spec.startsWith('.') && resolveModuleFile(file, spec); return f ? moduleExports(f, seen) : null; };
  const vars = new Map(); const extra = new Map();
  walkAst(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') vars.set(n.id.name, n.init);
    else if (n.type === 'FunctionDeclaration' && n.id) vars.set(n.id.name, n);
    else if (n.type === 'ClassDeclaration' && n.id) vars.set(n.id.name, n);
    else if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') {
      const { root, names } = memberChain(n.left);
      if (root && names.length === 1) extra.set(root, [...(extra.get(root) || []), names[0]]);
    }
  });
  /** 값이 객체일 때의 칸 이름들 */
  const shape = (node, depth = 0) => {
    const r = blank();
    if (!node || depth > 8) { r.open = true; return r; }
    if (node.type === 'ObjectExpression') {
      for (const p of node.properties) {
        if (p.type === 'SpreadElement') add(r, shape(p.argument, depth + 1));
        else { const k = propKeyName(p) ?? (p.computed ? null : String(p.key.value)); if (k === null) r.open = true; else r.names.add(k); }
      }
    } else if (node.type === 'Identifier') {
      if (vars.has(node.name)) add(r, shape(vars.get(node.name), depth + 1)); else r.open = true;
      for (const n of extra.get(node.name) || []) { if (n === null) r.open = true; else r.names.add(n); }
    } else if (/Function|Class/.test(node.type)) {
      if (node.type.startsWith('Class')) for (const m of node.body.body) if (m.static && m.key) r.names.add(m.key.name ?? String(m.key.value));
    } else if (literalRequire(node) !== null) { const m = fromSpec(literalRequire(node)); add(r, m); }
    else if (node.type === 'CallExpression' && memberChain(node.callee).root === 'Object' && ['freeze', 'seal', 'assign'].includes(memberChain(node.callee).names[0])) for (const a of node.arguments) add(r, shape(a.type === 'SpreadElement' ? null : a, depth + 1));
    else if (node.type === 'AssignmentExpression') add(r, shape(node.right, depth + 1));
    else r.open = true;
    return r;
  };
  for (const st of ast.body) {
    if (!/^(?:Import|Export)/.test(st.type)) continue;
    out.esm = true;
    if (st.type === 'ExportDefaultDeclaration') { out.names.add('default'); out.def = shape(st.declaration); }
    else if (st.type === 'ExportAllDeclaration') {
      if (st.exported) out.names.add(st.exported.name ?? st.exported.value);
      else { const m = fromSpec(st.source.value); if (m) m.names.delete('default'); add(out, m); }
    } else if (st.type === 'ExportNamedDeclaration') {
      const d = st.declaration;
      if (d) for (const n of d.type === 'VariableDeclaration' ? d.declarations.flatMap((x) => patternNames(x.id)) : [d.id.name]) out.names.add(n);
      for (const s of st.specifiers) { const n = s.exported.name ?? s.exported.value; out.names.add(n); if (n === 'default') out.def = st.source ? { names: new Set(), open: true } : shape(s.local); }
    }
  }
  if (out.esm) return out;
  walkAst(ast, (n) => {
    if (n.type === 'CallExpression' && memberChain(n.callee).names[0] === 'defineProperty' && n.arguments[0]) {
      const a0 = n.arguments[0]; const c = memberChain(a0);
      if ((a0.type === 'Identifier' && a0.name === 'exports') || (c.root === 'module' && c.names[0] === 'exports')) { const t = literalTitle(n.arguments[1]); if (t) out.names.add(t); else out.open = true; }
    }
    if (n.type !== 'AssignmentExpression' || n.left.type !== 'MemberExpression') return;
    const { root, names } = memberChain(n.left);
    const tail = root === 'module' && names[0] === 'exports' ? names.slice(1) : root === 'exports' ? names : null;
    if (!tail) return;
    if (!tail.length) add(out, shape(n.right)); else if (tail[0] === null) out.open = true; else out.names.add(tail[0]);
  });
  return { ...out, def: { names: out.names, open: out.open } };
}

/** 시험이 모듈에서 꺼내 쓰는 이름 — { spec, name, via: 'ns'(import) | 'cjs'(require) | 'def'(default의 칸) }. 이름공간 바인딩의 멤버 접근과 구조분해를 모두 본다. */
function importedNames(testSource) {
  const ast = parseJsLoose(testSource);
  if (!ast) return null;
  const uses = [];
  const bound = new Map();
  const refOf = (n, hidden) => {
    if (!n) return null;
    if (n.type === 'Identifier') return hidden.has(n.name) ? null : bound.get(n.name) || null;
    if (n.type === 'ImportExpression') return { spec: literalTitle(n.source), via: 'ns' };
    if (n.type === 'AwaitExpression') return refOf(n.argument, hidden);
    if (literalRequire(n) !== null) return { spec: literalRequire(n), via: 'cjs' };
    if (n.type === 'MemberExpression' && memberName(n) === 'default') { const r = refOf(n.object, hidden); return r && r.via === 'ns' ? { ...r, via: 'def' } : null; }
    return null;
  };
  const take = (ref, pattern) => {
    for (const p of pattern.properties) {
      const name = p.type === 'Property' ? propKeyName(p) : null;
      if (name === null) continue;
      uses.push({ ...ref, name });
      if (name === 'default' && ref.via === 'ns' && p.value.type === 'Identifier') bound.set(p.value.name, { ...ref, via: 'def' });
    }
  };
  const bind = (id, init) => {
    const ref = refOf(init, new Set());
    if (ref && id.type === 'Identifier') bound.set(id.name, ref);
    else if (ref && id.type === 'ObjectPattern') take(ref, id);
  };
  for (const st of ast.body) {
    if (st.type !== 'ImportDeclaration') continue;
    for (const s of st.specifiers) {
      const spec = st.source.value;
      if (s.type === 'ImportSpecifier') uses.push({ spec, via: 'ns', name: s.imported.name ?? s.imported.value });
      else bound.set(s.local.name, { spec, via: s.type === 'ImportNamespaceSpecifier' ? 'ns' : 'def' });
    }
  }
  walkAst(ast, (n) => { if (n.type === 'VariableDeclarator' && n.init) bind(n.id, n.init); else if (n.type === 'AssignmentExpression') bind(n.left, n.right); });
  const visit = (n, hidden) => {
    if (!n || typeof n.type !== 'string') return;
    const inner = /Function/.test(n.type) ? new Set([...hidden, ...n.params.flatMap(patternNames)]) : hidden; // 같은 이름의 매개변수는 모듈이 아니다
    if (n.type === 'MemberExpression') { const ref = refOf(n.object, hidden); const name = memberName(n); if (ref && name !== null) uses.push({ ...ref, name }); }
    for (const x of Object.values(n).flat()) if (x && typeof x.type === 'string') visit(x, inner);
  };
  visit(ast, new Set());
  return uses.filter((u) => typeof u.spec === 'string');
}

/** 시험 파일이 쓰는 이름 중, 수정 전 모듈에 없던 이름(위장 신규 심볼)을 찾는다. */
function newSymbolImports(testSource, testRel, preFixDir) {
  const js = TS_FILE.test(testRel) ? stripTypes(testSource) ?? testSource : testSource;
  let uses = importedNames(js);
  if (!uses) { // 구문 분석이 안 되는 시험 — 구조분해 가져오기만 본다
    uses = [];
    const add = (names, spec, via) => { for (const raw of names.split(',')) { const name = raw.trim().split(/\s+as\s+|\s*:\s*/)[0].trim(); if (name) uses.push({ spec, name, via }); } };
    for (const m of js.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) add(m[1], m[2], 'ns');
    for (const m of js.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g)) add(m[1], m[2], 'cjs');
  }
  const found = new Map();
  for (const { spec, name, via } of uses) {
    if (!spec.startsWith('.')) continue;
    const modFile = resolveModuleFile(path.join(preFixDir, testRel), spec);
    if (!modFile || modFile.endsWith('.json')) continue; // 수정 전에 없던 모듈 = 신규 모듈(부재 단언 템플릿 대상)
    const info = moduleExports(modFile);
    const src = info ? info.src : fs.readFileSync(modFile, 'utf8');
    // GC35: 한글 등 유니코드 식별자는 ASCII \b 경계가 없다 — 유니코드 식별자 경계로 본다
    const mentioned = () => new RegExp(`(?<![\\p{L}\\p{N}_$])${escapeRegExp(name)}(?![\\p{L}\\p{N}_$])`, 'u').test(maskCode(src)) || /\bexport\s*\*\s*from\s*['"](?!\.)/.test(src);
    const from = info && (via === 'def' ? info.def : info);
    const known = from ? from.names.has(name) || (from.open && mentioned()) : mentioned();
    if (known || (via !== 'ns' && name in Function.prototype) || (name === 'default' && info && !info.esm)) continue;
    const module = path.relative(preFixDir, modFile).replace(/\\/g, '/');
    found.set(`${module}#${name}`, { module, name });
  }
  return [...found.values()];
}

/**
 * 열린 코드 P0/P1 지적 [ID]마다 수정 전 Red(ERR_ASSERTION + [REPRO:ID:caseKey]) → 수정 후 Green(# [REPRO_PASS:ID:caseKey] 모두)을 확인한다.
 * @returns {{ok:boolean, code:number, results:object[]}}
 */
function verifyRedToGreenForFindings({ findings, preFixDir, postFixDir, testFiles = [], fullSuiteFiles = [], env, timeoutMs, allowedTestScopes = null, __runTest = runNodeTest } = {}) {
  const results = [];
  const fail = (id, why, extra = {}) => { results.push({ id, ok: false, why, ...extra }); };
  const targets = (findings || []).filter((f) => isOpen(f) && isCodeFinding(f) && ['P0', 'P1'].includes(severityOf(f)));
  const scopes = Array.isArray(allowedTestScopes) ? allowedTestScopes.map(normalizeRel) : [];
  for (const f of targets) {
    const id = String(f.id || '');
    const caseKeys = Array.isArray(f.caseKeys) ? f.caseKeys.map(String).filter(Boolean) : [];
    const listed = (Array.isArray(f.testFiles) && f.testFiles.length ? f.testFiles : testFiles).map(normalizeRel);
    const files = listed;
    // GE18: 검수 응답이 준 시험 경로는 사본 안 상대 경로이고 허용된 시험 범위 안이어야 한다.
    // GA66: 실행 시험이 아닌 파일(일반 JS·픽스처)이 섞이면 조용히 거르지 않고 범위 위반으로 본다.
    const badTest = listed.find((rel) => !isSafeRel(rel)
      || (Array.isArray(allowedTestScopes) && !scopes.some((sc) => within(rel, sc)))
      || !isRunnableTest(rel, scopes));
    if (badTest !== undefined) { fail(id, 'test_files_out_of_scope', { file: badTest }); continue; }
    if (!/^[A-Za-z0-9가-힣_.:-]+$/u.test(id)) { fail(id, 'invalid_id'); continue; }
    if (!caseKeys.length) { fail(id, 'missing_case_keys'); continue; }
    if (!files.length) { fail(id, 'missing_test_files', { listed }); continue; }

    // 정적 검사: 최상위 test('[ID] …') + 위장 신규 심볼 금지
    let staticOk = true;
    for (const rel of files) {
      const p = path.join(postFixDir, rel);
      if (!fs.existsSync(p)) { fail(id, 'test_file_missing', { file: rel }); staticOk = false; break; }
    }
    if (!staticOk) continue;
    const sources = files.map((rel) => ({ rel, src: fs.readFileSync(path.join(postFixDir, rel), 'utf8') }));
    const tops = sources.flatMap(({ rel, src }) => topLevelTestTitles(src, id).map((title) => ({ rel, title })));
    if (!tops.length) { fail(id, 'no_top_level_test'); continue; }
    if (tops.length > 1) { fail(id, 'ambiguous_id_test', { tests: tops }); continue; } // GB16
    const tapTitle = tops[0].title.replace(/\\/g, '\\\\').replace(/#/g, '\\#').trimEnd();
    const titleOf = (line) => line.replace(/^\s*(?:not )?ok \d+ - /, '').replace(/(?<!\\)\s#\s*(?:SKIP|TODO)\b.*$/i, '').trimEnd();
    // GA13·GA38: 직접 호출에서도 근거(newSymbolReason)와 허용 목록이 모두 있어야 신규 심볼 예외를 준다
    const strs = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && x.trim());
    const allowNew = f.newSymbol === true && typeof f.newSymbolReason === 'string' && f.newSymbolReason.trim() && strs(f.allowedNewSymbols) ? new Set(f.allowedNewSymbols) : new Set();
    const disguised = sources.flatMap(({ rel, src }) => newSymbolImports(src, rel, preFixDir)).filter((d) => !allowNew.has(d.name) && !allowNew.has(`${d.module}#${d.name}`));
    if (disguised.length) { fail(id, 'new_symbol_disguise', { disguised }); continue; }

    const pattern = `^\\[${escapeRegExp(id)}\\]\\s`;
    const idRe = `\\[${escapeRegExp(id)}\\]\\s`;
    // GA14·GA15·GA39: 파일마다 따로 돌려 TAP 결과를 파일별로 모은다. Red·Green 모두 [ID] 케이스가 모든 파일을 통틀어 정확히 하나여야 하고,
    // 그 하나가 정적 최상위 시험이 있는 바로 그 파일의 그 제목이어야 한다(다른 파일·동적 등록의 같은 [ID]는 거부)
    const caseLines = (out) => String(out || '').split(/\r?\n/).filter((l) => new RegExp(`^\\s*(?:not )?ok \\d+ - ${idRe}`).test(l));
    const runEach = (dir) => files.map((rel) => ({ rel, ...__runTest(dir, [rel], { pattern, env: childEnv(env, dir), timeoutMs }) }));
    const sole = (runs) => { const all = runs.flatMap((x) => caseLines(x.output).map((line) => ({ rel: x.rel, line }))); return all.length > 1 ? { many: all.length } : all[0] || null; };
    const reds = runEach(preFixDir);
    const redBad = reds.find((x) => x.error != null || x.signal != null || typeof x.status !== 'number');
    if (redBad) { fail(id, 'red_aborted', { file: redBad.rel, signal: redBad.signal, error: redBad.error ? String(redBad.error.code || redBad.error.message) : null, output: String(redBad.output || '').slice(-2000) }); continue; } // GE17·GA65
    const redOne = sole(reds);
    if (redOne && redOne.many) { fail(id, 'ambiguous_id_test', { red: redOne.many }); continue; }
    const red = reds.find((x) => x.rel === tops[0].rel);
    if (redOne && redOne.rel !== tops[0].rel) { fail(id, 'red_other_test', { expected: tops[0], got: redOne.line, file: redOne.rel }); continue; }
    const block = failureBlock(red.output, idRe);
    const diag = parseTapDiagnostic(block);
    const errText = diag && typeof diag.error === 'string' ? diag.error : '';
    const redTag = caseKeys.find((k) => errText.includes(`[REPRO:${id}:${k}]`));
    if (red.status === 0) { fail(id, 'red_did_not_fail', { output: red.output.slice(-2000) }); continue; }
    const loadErr = reds.find((x) => LOAD_ERROR.test(x.output));
    if (loadErr) { fail(id, 'red_load_error', { file: loadErr.rel, output: loadErr.output.slice(-2000) }); continue; }
    if (!block) { fail(id, 'red_no_failing_id_test', { output: red.output.slice(-2000) }); continue; }
    const loc = diag && diag.location ? normalizeRel(diag.location).replace(/:\d+:\d+$/, '') : null;
    if (titleOf(block.split('\n')[0]) !== tapTitle || (loc && !loc.toLowerCase().endsWith(`/${tops[0].rel}`.toLowerCase()))) { fail(id, 'red_other_test', { expected: tops[0], got: block.split('\n')[0], location: loc }); continue; } // GB16
    if (!isAssertionFailure(diag)) { fail(id, 'red_not_assertion', { output: block.slice(0, 2000), code: diag && diag.code }); continue; }
    if (!redTag) { fail(id, 'red_missing_repro_tag', { output: block.slice(0, 2000) }); continue; }

    const greens = runEach(postFixDir);
    const greenBad = greens.find((x) => x.error != null || x.signal != null || x.status !== 0 || /^\s*not ok \d+ /m.test(x.output));
    if (greenBad) { fail(id, 'green_failed', { file: greenBad.rel, output: String(greenBad.output || '').slice(-2000) }); continue; }
    const greenOne = sole(greens);
    if (greenOne && greenOne.many) { fail(id, 'ambiguous_id_test', { green: greenOne.many }); continue; }
    if (greenOne && greenOne.rel !== tops[0].rel) { fail(id, 'green_other_file', { expected: tops[0].rel, got: greenOne.rel }); continue; }
    const green = greens.find((x) => x.rel === tops[0].rel);
    const passed = greenBlocks(green.output, idRe).filter((b) => titleOf(b.split('\n')[0]) === tapTitle); // GB16
    const skipped = green.output.split(/\r?\n/).some((l) => new RegExp(`^\\s*ok \\d+ - ${idRe}`).test(l) && /(?<!\\)#\s*(?:SKIP|TODO)\b/i.test(l));
    if (!passed.length || skipped) { fail(id, 'green_vacuous', { output: green.output.slice(-2000) }); continue; }
    if (passed.length !== 1) { fail(id, 'ambiguous_id_test', { passed: passed.length }); continue; }
    const missing = caseKeys.filter((k) => !new RegExp(`^\\s*# \\[REPRO_PASS:${escapeRegExp(id)}:${escapeRegExp(k)}\\]\\s*$`, 'm').test(passed.join('\n')));
    if (missing.length) { fail(id, 'green_missing_pass_diagnostic', { missing }); continue; }

    // C8: full 단계는 이 지적의 시험에 더해 지정된 시험 경로의 실행 시험 전체를 함께 돌린다
    const suite = [...new Set([...files, ...fullSuiteFiles.map(normalizeRel).filter((rel) => isRunnableTest(rel, fullSuiteFiles) && fs.existsSync(path.join(postFixDir, rel)))])];
    const full = __runTest(postFixDir, suite, { env: childEnv(env, postFixDir), timeoutMs });
    if (full.error != null || full.status !== 0 || full.signal != null) { fail(id, 'full_suite_failed', { output: full.output.slice(-2000) }); continue; }
    results.push({ id, ok: true, redCase: redTag, passCases: caseKeys });
  }
  const ok = results.every((r) => r.ok);
  return { ok, code: ok ? EXIT.PASS : EXIT.R2G, results };
}

// ───────────────────────── Win32 핸들 브리지 ─────────────────────────

const BRIDGE_CS = String.raw`
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

public static class SynkWalBridge {
  const uint GENERIC_READ = 0x80000000, READ_CONTROL = 0x00020000, DELETE_ACCESS = 0x00010000, WRITE_DAC = 0x00040000;
  const uint FILE_SHARE_READ = 1, FILE_SHARE_WRITE = 2, FILE_SHARE_DELETE = 4, OPEN_EXISTING = 3;
  const int SE_FILE_OBJECT = 1; const uint DACL_INFO = 4; const uint PROTECTED_DACL = 0x80000000; const uint UNPROTECTED_DACL = 0x20000000;
  const ushort SE_DACL_PROTECTED = 0x1000;
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetSecurityDescriptorControl(IntPtr sd, out ushort control, out uint rev);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetSecurityDescriptorDacl(IntPtr sd, out bool present, out IntPtr dacl, out bool defaulted);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string s, uint rev, out IntPtr sd, out uint len);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint SetNamedSecurityInfoW(string name, int type, uint info, IntPtr o, IntPtr g, IntPtr dacl, IntPtr sacl);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint GetNamedSecurityInfoW(string name, int type, uint info, IntPtr o, IntPtr g, out IntPtr dacl, IntPtr sacl, out IntPtr sd);
  static bool IsProtected(IntPtr sd) { ushort c; uint r; return GetSecurityDescriptorControl(sd, out c, out r) && (c & SE_DACL_PROTECTED) != 0; }
  static string AceList(string sddl) { if (sddl == null) return ""; int i = sddl.IndexOf('('); return i < 0 ? "" : sddl.Substring(i); }
  static string ExplicitOnly(string sddl) {
    var sb = new StringBuilder("D:");
    foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(AceList(sddl), @"\([^()]*\)")) {
      string[] parts = m.Value.Substring(1, m.Value.Length - 2).Split(';');
      if (parts.Length > 1 && parts[1].Contains("ID")) continue;
      sb.Append(m.Value);
    }
    return sb.ToString();
  }
  [StructLayout(LayoutKind.Sequential)] public struct BHFI { public uint attr; public uint c1, c2, a1, a2, w1, w2; public uint vol; public uint sizeHi, sizeLo, links, idxHi, idxLo; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFileW(string n, uint a, uint s, IntPtr sa, uint c, uint f, IntPtr t);
  [DllImport("advapi32.dll")] static extern uint GetSecurityInfo(SafeFileHandle h, int type, uint info, IntPtr o, IntPtr g, out IntPtr dacl, IntPtr sacl, out IntPtr sd);
  [DllImport("advapi32.dll")] static extern uint SetSecurityInfo(SafeFileHandle h, int type, uint info, IntPtr o, IntPtr g, IntPtr dacl, IntPtr sacl);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertSecurityDescriptorToStringSecurityDescriptorW(IntPtr sd, uint rev, uint info, out IntPtr s, out uint len);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetFileInformationByHandle(SafeFileHandle h, int cls, IntPtr buf, uint size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandle(SafeFileHandle h, out BHFI info);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool ReadFile(SafeFileHandle h, byte[] buf, int n, out int read, IntPtr ov);

  static string Esc(string s) { if (s == null) return "null"; var b = new StringBuilder("\""); foreach (char ch in s) { if (ch == '"' || ch == '\\') b.Append('\\').Append(ch); else if (ch < 0x20) b.AppendFormat("\\u{0:x4}", (int)ch); else b.Append(ch); } return b.Append('"').ToString(); }
  static string Fail(string status, int err) { return "{\"status\":" + Esc(status) + ",\"win32\":" + err + "}"; }
  static string Sddl(IntPtr sd) { IntPtr s; uint len; if (!ConvertSecurityDescriptorToStringSecurityDescriptorW(sd, 1, DACL_INFO, out s, out len)) return null; string r = Marshal.PtrToStringUni(s); LocalFree(s); return r; }
  static string AceBody(string sddl) {
    if (sddl == null) return "";
    int i = sddl.IndexOf('('); string aces = i < 0 ? "" : sddl.Substring(i);
    return System.Text.RegularExpressions.Regex.Replace(aces, @"\(([A-Z]+);([A-Z]*)", delegate (System.Text.RegularExpressions.Match m) { return "(" + m.Groups[1].Value + ";" + m.Groups[2].Value.Replace("ID", ""); });
  }
  static string FileIdOf(SafeFileHandle h) { BHFI info; if (!GetFileInformationByHandle(h, out info)) return null; return info.vol.ToString() + ":" + (((ulong)info.idxHi << 32) | info.idxLo).ToString(); }

  static SafeFileHandle OpenRetry(string path, uint access, uint share, out int err) {
    err = 0;
    for (int i = 0; i < 6; i++) {
      // GF6: 링크·재분석 지점을 따라가지 않고 그 자체를 열어, 재분석 지점이면 손대지 않고 충돌로 멈춘다
      var h = CreateFileW(path, access, share, IntPtr.Zero, OPEN_EXISTING, 0x00200000, IntPtr.Zero);
      if (!h.IsInvalid) {
        BHFI bi;
        if (GetFileInformationByHandle(h, out bi) && (bi.attr & 0x400) == 0) return h;
        h.Dispose(); err = 4390; return null;
      }
      err = Marshal.GetLastWin32Error();
      if (err != 32 && err != 33) return null;
      if (i < 5) System.Threading.Thread.Sleep(50);
    }
    return null;
  }
  static string HashHandle(SafeFileHandle h) {
    using (var sha = SHA256.Create()) {
      var buf = new byte[1 << 16]; int n;
      while (ReadFile(h, buf, buf.Length, out n, IntPtr.Zero) && n > 0) sha.TransformBlock(buf, 0, n, null, 0);
      sha.TransformFinalBlock(buf, 0, 0);
      var sb = new StringBuilder(); foreach (var x in sha.Hash) sb.Append(x.ToString("x2")); return sb.ToString();
    }
  }

  public static string Isolate(string path, string dest, string expectHash, string daclTo) {
    int err;
    var h = OpenRetry(path, GENERIC_READ | READ_CONTROL | DELETE_ACCESS, FILE_SHARE_READ | FILE_SHARE_DELETE, out err);
    if (h == null) { if (err == 2 || err == 3) return Fail("enoent", err); if (err == 32 || err == 33) return Fail("sharing", err); return Fail(err == 4390 ? "reparse_point" : "open_failed", err); }
    using (h) {
      string fileId = FileIdOf(h);
      if (fileId == null) return Fail("info_failed", Marshal.GetLastWin32Error());
      string hash = HashHandle(h);
      if (!string.IsNullOrEmpty(expectHash) && !string.Equals(hash, expectHash, StringComparison.OrdinalIgnoreCase))
        return "{\"status\":\"hash_mismatch\",\"hash\":" + Esc(hash) + ",\"fileId\":" + Esc(fileId) + "}";
      IntPtr dacl, sd;
      uint rc = GetSecurityInfo(h, SE_FILE_OBJECT, DACL_INFO, IntPtr.Zero, IntPtr.Zero, out dacl, IntPtr.Zero, out sd);
      if (rc != 0) return Fail("dacl_read_failed", (int)rc);
      try {
        string srcSddl = Sddl(sd);
        bool srcProtected = IsProtected(sd);
        if (!string.IsNullOrEmpty(daclTo)) {
          // 반입본(WAL 폴더)에는 원본의 실효 ACE를 보호 상태로 먼저 옮겨 둔다(링크 순간 WAL 폴더 권한이 새지 않게).
          // 원본이 상속(보호 비트 없음)이었으면 목적지에 링크한 뒤 Inherit가 상속 상태로 되돌린다(GC27).
          int e2; var t = OpenRetry(daclTo, READ_CONTROL | WRITE_DAC, FILE_SHARE_READ | FILE_SHARE_DELETE, out e2);
          if (t == null) return Fail("dacl_target_open_failed", e2);
          using (t) {
            uint rc2 = SetSecurityInfo(t, SE_FILE_OBJECT, DACL_INFO | PROTECTED_DACL, IntPtr.Zero, IntPtr.Zero, dacl, IntPtr.Zero);
            if (rc2 != 0) return Fail("dacl_write_failed", (int)rc2);
            IntPtr d2, sd2; uint rc3 = GetSecurityInfo(t, SE_FILE_OBJECT, DACL_INFO, IntPtr.Zero, IntPtr.Zero, out d2, IntPtr.Zero, out sd2);
            if (rc3 != 0) return Fail("dacl_verify_failed", (int)rc3);
            string dst = Sddl(sd2); bool dstProtected = IsProtected(sd2); LocalFree(sd2);
            if (AceBody(dst) != AceBody(srcSddl) || !dstProtected) return "{\"status\":\"dacl_mismatch\",\"src\":" + Esc(srcSddl) + ",\"dst\":" + Esc(dst) + "}";
          }
        }
        string full = Path.GetFullPath(dest);
        byte[] name = Encoding.Unicode.GetBytes(full);
        int lenOff = IntPtr.Size == 8 ? 16 : 8;
        int off = lenOff + 4;
        int size = off + name.Length + 2;
        IntPtr buf = Marshal.AllocHGlobal(size);
        try {
          for (int i = 0; i < size; i++) Marshal.WriteByte(buf, i, 0);
          Marshal.WriteInt32(buf, lenOff, name.Length);
          Marshal.Copy(name, 0, IntPtr.Add(buf, off), name.Length);
          if (!SetFileInformationByHandle(h, 3, buf, (uint)size)) return Fail("rename_failed", Marshal.GetLastWin32Error());
        } finally { Marshal.FreeHGlobal(buf); }
        return "{\"status\":\"ok\",\"hash\":" + Esc(hash) + ",\"fileId\":" + Esc(fileId) + ",\"srcSddl\":" + Esc(srcSddl) + ",\"srcProtected\":" + (srcProtected ? "true" : "false") + "}";
      } finally { LocalFree(sd); }
    }
  }

  // 목적지 경로 기준으로 상속 DACL을 다시 계산한다(보호 비트 해제 + 명시 ACE만 유지).
  // srcSddl이 비면(신규 파일) 명시 ACE 없이 목적지 부모의 상속 ACE만 받는다(GC28).
  // 확인: 결과가 보호 상태가 아니고, srcSddl이 있으면 ACE 목록(상속 표시 ID 포함)이 원본과 같아야 한다.
  // GA57: expectFileId가 있으면 데이터 읽기 핸들(공유: 읽기만)로 파일을 붙잡아 파일 ID를 먼저 대조한다.
  // 다르면(사용자 원자 교체 파일) DACL을 건드리지 않는다. 붙잡은 동안에는 삭제·바꿔치기가 막힌다.
  public static string Inherit(string path, string srcSddl, string expectFileId) {
    SafeFileHandle pin = null;
    if (!string.IsNullOrEmpty(expectFileId)) {
      int e0; pin = OpenRetry(path, GENERIC_READ | READ_CONTROL, FILE_SHARE_READ, out e0);
      if (pin == null) { if (e0 == 2 || e0 == 3) return Fail("enoent", e0); if (e0 == 32 || e0 == 33) return Fail("sharing", e0); return Fail("open_failed", e0); }
      string id = FileIdOf(pin);
      if (id != expectFileId) { pin.Dispose(); return "{\"status\":\"file_id_mismatch\",\"fileId\":" + Esc(id) + ",\"expected\":" + Esc(expectFileId) + "}"; }
    }
    try { return InheritCore(path, srcSddl); } finally { if (pin != null) pin.Dispose(); }
  }
  static string InheritCore(string path, string srcSddl) {
    string explicitSddl = string.IsNullOrEmpty(srcSddl) ? "D:" : ExplicitOnly(srcSddl);
    IntPtr sd; uint len;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(explicitSddl, 1, out sd, out len)) return Fail("sddl_parse_failed", Marshal.GetLastWin32Error());
    try {
      bool present, defaulted; IntPtr dacl;
      if (!GetSecurityDescriptorDacl(sd, out present, out dacl, out defaulted) || !present || dacl == IntPtr.Zero) return Fail("sddl_no_dacl", Marshal.GetLastWin32Error());
      uint rc = SetNamedSecurityInfoW(path, SE_FILE_OBJECT, DACL_INFO | UNPROTECTED_DACL, IntPtr.Zero, IntPtr.Zero, dacl, IntPtr.Zero);
      if (rc == 2 || rc == 3) return Fail("enoent", (int)rc);
      if (rc != 0) return Fail("inherit_write_failed", (int)rc);
    } finally { LocalFree(sd); }
    IntPtr d2, sd2;
    uint rc2 = GetNamedSecurityInfoW(path, SE_FILE_OBJECT, DACL_INFO, IntPtr.Zero, IntPtr.Zero, out d2, IntPtr.Zero, out sd2);
    if (rc2 != 0) return Fail("inherit_verify_failed", (int)rc2);
    string dst = Sddl(sd2); bool prot = IsProtected(sd2); LocalFree(sd2);
    if (prot || (!string.IsNullOrEmpty(srcSddl) && AceList(dst) != AceList(srcSddl)))
      return "{\"status\":\"dacl_mismatch\",\"src\":" + Esc(srcSddl) + ",\"dst\":" + Esc(dst) + "}";
    return "{\"status\":\"ok\",\"sddl\":" + Esc(dst) + "}";
  }

  // GA1: 검증한 디렉터리 핸들에 묶어 지운다. 맨 위는 경로로 한 번 열되(링크 안 따라감 · 삭제 공유 없음 → 그동안 이름 바꾸기·교체 불가) 파일 ID를 대조하고,
  // 소유 표식과 하위 항목은 그 핸들 기준 상대 이름(NtCreateFile RootDirectory)으로만 열어 각 핸들에 삭제 표시를 건다. 경로 문자열 삭제는 쓰지 않는다.
  [StructLayout(LayoutKind.Sequential)] struct USTR { public ushort len, max; public IntPtr buf; }
  [StructLayout(LayoutKind.Sequential)] struct OATTR { public int len; public IntPtr root, name; public uint attr; public IntPtr sd, qos; }
  [StructLayout(LayoutKind.Sequential)] struct IOSB { public IntPtr status, info; }
  [DllImport("ntdll.dll")] static extern int NtCreateFile(out IntPtr h, uint access, ref OATTR oa, out IOSB io, IntPtr alloc, uint attrs, uint share, uint disp, uint opts, IntPtr ea, uint eaLen);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int cls, IntPtr buf, uint size);
  static SafeFileHandle OpenAt(SafeFileHandle dir, string name, uint access) {
    IntPtr s = Marshal.StringToHGlobalUni(name), us = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(USTR))); bool added = false;
    try {
      dir.DangerousAddRef(ref added);
      Marshal.StructureToPtr(new USTR { len = (ushort)(name.Length * 2), max = (ushort)(name.Length * 2 + 2), buf = s }, us, false);
      var oa = new OATTR { len = Marshal.SizeOf(typeof(OATTR)), root = dir.DangerousGetHandle(), name = us };
      IntPtr h; IOSB io;
      int st = NtCreateFile(out h, access | 0x00100000 | 0x80, ref oa, out io, IntPtr.Zero, 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, 1, 0x00200000 | 0x20 | 0x4000, IntPtr.Zero, 0);
      return st == 0 ? new SafeFileHandle(h, true) : null;
    } finally { if (added) dir.DangerousRelease(); Marshal.FreeHGlobal(us); Marshal.FreeHGlobal(s); }
  }
  static System.Collections.Generic.List<string> Names(SafeFileHandle d) {
    var list = new System.Collections.Generic.List<string>(); const int size = 1 << 16; IntPtr b = Marshal.AllocHGlobal(size);
    try {
      for (bool first = true; ; first = false) {
        if (!GetFileInformationByHandleEx(d, first ? 15 : 14, b, size)) { if (Marshal.GetLastWin32Error() == 18) return list; return null; }
        for (int off = 0; ; ) {
          int next = Marshal.ReadInt32(b, off); string n = Marshal.PtrToStringUni(IntPtr.Add(b, off + 68), Marshal.ReadInt32(b, off + 60) / 2);
          if (n != "." && n != "..") list.Add(n);
          if (next == 0) break; off += next;
        }
      }
    } finally { Marshal.FreeHGlobal(b); }
  }
  static bool MarkDelete(SafeFileHandle h, uint attr) {
    IntPtr b = Marshal.AllocHGlobal(40);
    try {
      Marshal.WriteInt32(b, 0x1 | 0x2 | 0x10); // DELETE | POSIX_SEMANTICS | IGNORE_READONLY_ATTRIBUTE
      if (SetFileInformationByHandle(h, 21, b, 4)) return true;
      if ((attr & 1) != 0) { for (int i = 0; i < 40; i++) Marshal.WriteByte(b, i, 0); Marshal.WriteInt32(b, 32, (int)((attr & ~1u) == 0 ? 0x80 : attr & ~1u)); if (!SetFileInformationByHandle(h, 0, b, 40)) return false; }
      Marshal.WriteByte(b, 0, 1); return SetFileInformationByHandle(h, 4, b, 1);
    } finally { Marshal.FreeHGlobal(b); }
  }
  static bool ClearAt(SafeFileHandle d, int depth) {
    var names = depth > 64 ? null : Names(d);
    if (names == null) return false;
    foreach (string n in names) {
      var c = OpenAt(d, n, DELETE_ACCESS | 0x100 | 1);
      if (c == null) return false;
      using (c) {
        BHFI bi; if (!GetFileInformationByHandle(c, out bi)) return false;
        if ((bi.attr & 0x10) != 0 && (bi.attr & 0x400) == 0 && !ClearAt(c, depth + 1)) return false; // 링크·정션은 따라가지 않고 그 자체만 지운다
        if (!MarkDelete(c, bi.attr)) return false;
      }
    }
    return true;
  }
  public static string RemoveTree(string path, string expectFileId, string tokenFile, string token) {
    var h = CreateFileW(path, DELETE_ACCESS | 0x100 | 0x80 | 1 | 0x00100000, FILE_SHARE_READ | FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0x02000000 | 0x00200000, IntPtr.Zero);
    if (h.IsInvalid) return Fail("preserved_open", Marshal.GetLastWin32Error());
    using (h) {
      BHFI bi;
      if (!GetFileInformationByHandle(h, out bi) || (bi.attr & 0x400) != 0 || (bi.attr & 0x10) == 0) return Fail("preserved_not_dir", 0);
      if (FileIdOf(h) != expectFileId) return Fail("preserved_file_id", 0);
      var t = OpenAt(h, tokenFile, GENERIC_READ);
      if (t == null) return Fail("preserved_token", 0);
      string text;
      using (t) { var buf = new byte[1 << 16]; int n; if (!ReadFile(t, buf, buf.Length, out n, IntPtr.Zero)) return Fail("preserved_token", Marshal.GetLastWin32Error()); text = Encoding.UTF8.GetString(buf, 0, n); }
      if (string.IsNullOrEmpty(token) || !System.Text.RegularExpressions.Regex.IsMatch(text, @"""ownerToken""\s*:\s*""" + System.Text.RegularExpressions.Regex.Escape(token) + "\"")) return Fail("preserved_token", 0);
      if (!ClearAt(h, 0)) return Fail("preserved_partial", Marshal.GetLastWin32Error());
      if (!MarkDelete(h, bi.attr)) return Fail("preserved_root", Marshal.GetLastWin32Error());
      return "{\"status\":\"removed\"}";
    }
  }

  const string K = "kernel32.dll", A = "advapi32.dll";
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, d, t; public int x, y, xs, ys, xc, yc, fill, flags; public short show, r2; public IntPtr r3, hin, hout, herr; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr hp, ht; public int pid, tid; }
  [StructLayout(LayoutKind.Sequential)] struct TML { public IntPtr sid; public uint attr; }
  [DllImport(A, SetLastError = true)] static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t);
  [DllImport(A, SetLastError = true)] static extern bool CreateRestrictedToken(IntPtr t, uint f, uint n1, IntPtr s1, uint n2, IntPtr s2, uint n3, IntPtr s3, out IntPtr o);
  [DllImport(A, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSidToSidW(string s, out IntPtr sid);
  [DllImport(A, SetLastError = true)] static extern bool SetTokenInformation(IntPtr t, int c, ref TML i, int l);
  [DllImport(A, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessAsUserW(IntPtr t, string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inh, uint f, IntPtr env, string cwd, ref SI si, out PI pi);
  [DllImport(K)] static extern IntPtr GetCurrentProcess();
  [DllImport(K)] static extern IntPtr GetStdHandle(int n);
  [DllImport(K)] static extern bool SetHandleInformation(IntPtr h, uint m, uint f);
  [DllImport(K)] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport(K)] static extern bool GetExitCodeProcess(IntPtr h, out uint c);
  [DllImport(K)] static extern bool TerminateProcess(IntPtr h, uint c);
  [DllImport(K)] static extern bool CloseHandle(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] struct SECA { public int n; public IntPtr sd; public bool inh; }
  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateDesktopW(string name, IntPtr dev, IntPtr dm, uint flags, uint access, ref SECA sa);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetProcessWindowStation();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr h, int idx, StringBuilder buf, int len, out int need);
  // 저무결성 자식 전용 데스크톱(현재 사용자 · SYSTEM만, 저무결성 쓰기 허용 라벨) — 기본 데스크톱에 쓸 수 없어 user32 초기화가 실패(0xC0000142)하는 것을 막는다
  static IntPtr LowDesktop(out string name) {
    name = null; var ws = new StringBuilder(256); int need;
    if (!GetUserObjectInformationW(GetProcessWindowStation(), 2, ws, ws.Capacity * 2, out need)) return IntPtr.Zero;
    string desk = "SynkLowIL-" + System.Diagnostics.Process.GetCurrentProcess().Id;
    string user = System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
    IntPtr sd; uint len;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW("D:P(A;;GA;;;" + user + ")(A;;GA;;;SY)S:(ML;;NW;;;LW)", 1, out sd, out len)) return IntPtr.Zero;
    try { var sa = new SECA { n = Marshal.SizeOf(typeof(SECA)), sd = sd }; IntPtr h = CreateDesktopW(desk, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, ref sa); if (h != IntPtr.Zero) name = ws.ToString() + "\\" + desk; return h; }
    finally { LocalFree(sd); }
  }
  public static int SpawnLowIntegrity(string cmdLine, string cwd, int timeoutMs) {
    IntPtr tok, rtok, sid; PI pi; string deskName;
    if (!OpenProcessToken(GetCurrentProcess(), 0x18B, out tok)) return -1;
    IntPtr desk = LowDesktop(out deskName);
    try {
      if (!CreateRestrictedToken(tok, 0, 0, IntPtr.Zero, 0, IntPtr.Zero, 0, IntPtr.Zero, out rtok) || !ConvertStringSidToSidW("S-1-16-4096", out sid)) return -2;
      var tml = new TML { sid = sid, attr = 0x20 };
      if (!SetTokenInformation(rtok, 25, ref tml, Marshal.SizeOf(typeof(TML)) + 12)) return -3;
      var si = new SI { cb = Marshal.SizeOf(typeof(SI)), d = deskName, flags = 0x100, hin = GetStdHandle(-10), hout = GetStdHandle(-11), herr = GetStdHandle(-12) };
      foreach (var h in new[] { si.hin, si.hout, si.herr }) if (h != IntPtr.Zero && h != new IntPtr(-1)) SetHandleInformation(h, 1, 1);
      if (!CreateProcessAsUserW(rtok, null, new StringBuilder(cmdLine), IntPtr.Zero, IntPtr.Zero, true, 0x08000000, IntPtr.Zero, cwd, ref si, out pi)) return -10000 - Marshal.GetLastWin32Error();
      if (WaitForSingleObject(pi.hp, timeoutMs > 0 ? (uint)timeoutMs : 0xFFFFFFFF) != 0) TerminateProcess(pi.hp, 1);
      uint code; GetExitCodeProcess(pi.hp, out code);
      CloseHandle(pi.ht); CloseHandle(pi.hp); CloseHandle(rtok);
      return (int)code;
    } finally { CloseHandle(tok); if (desk != IntPtr.Zero) CloseDesktop(desk); }
  }
}
`;

const BRIDGE_PS1 = String.raw`
$ErrorActionPreference = 'Stop'
function Sha([byte[]]$b) { ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)) -replace '-', '').ToLower() }
if (-not ('SynkWalBridge' -as [type])) {
  if (-not $dllHash) { throw 'dll hash missing' }
  $b = [IO.File]::ReadAllBytes($dll); if ((Sha $b) -ne $dllHash) { throw 'bridge.dll hash mismatch' }
  [void][Reflection.Assembly]::Load($b)
}
`;
const BRIDGE_OPS = String.raw`
$ops = @([IO.File]::ReadAllText($inFile, [Text.Encoding]::UTF8) | ConvertFrom-Json)
$res = @(foreach ($o in $ops) {
  if ($o.op -eq 'isolate') { [SynkWalBridge]::Isolate([string]$o.path, [string]$o.dest, [string]$o.expectHash, [string]$o.daclTo) }
  elseif ($o.op -eq 'inherit') { [SynkWalBridge]::Inherit([string]$o.path, [string]$o.sddl, [string]$o.expectFileId) }
  elseif ($o.op -eq 'rmtree') { [SynkWalBridge]::RemoveTree([string]$o.path, [string]$o.expectFileId, [string]$o.tokenFile, [string]$o.token) }
  else { '{"status":"bad_op"}' }
})
[IO.File]::WriteAllText($outFile, '[' + ($res -join ',') + ']', (New-Object Text.UTF8Encoding $false))
`;
const BRIDGE_LOWIL = String.raw`
$c = $env:SYNK_LOWIL_CMD; $d = $env:SYNK_LOWIL_CWD; Remove-Item Env:SYNK_LOWIL_CMD, Env:SYNK_LOWIL_CWD -ErrorAction SilentlyContinue
if (-not $c) { exit 87 }
exit ([SynkWalBridge]::SpawnLowIntegrity($c, $d, 0))
`;

let bridgeShell = null;
function findPowerShell() {
  if (bridgeShell !== null) return bridgeShell;
  for (const exe of ['pwsh']) { // GA2·CA1: 디스크 출력을 다시 읽는 5.1(powershell.exe)로는 내려가지 않는다 — PowerShell 7 이상만
    const r = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    if (r.status === 0 && Number(String(r.stdout).trim()) >= 7) { bridgeShell = { exe, major: String(r.stdout).trim() }; return bridgeShell; }
  }
  bridgeShell = false;
  return bridgeShell;
}

const DEFAULT_BRIDGE_ROOT = path.join(os.tmpdir(), 'synk-wal-bridge');
const trustedDllHashes = new Map();
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const psLiteral = (s) => `'${String(s).replace(/'/g, "''")}'`;
const encodePs = (script) => Buffer.from(script, 'utf16le').toString('base64');
/** GA4: 브리지 소스(BRIDGE_CS)에서 기대 구조 — 형식 이름 · P/Invoke(dll!함수) · SynkWalBridge 공개 정적 메서드. */
function bridgeSpec(src = BRIDGE_CS) {
  const consts = Object.fromEntries([...src.matchAll(/\b(\w+)\s*=\s*"([\w.]+\.dll)"/g)].map((m) => [m[1], m[2]]));
  const uniq = (xs) => [...new Set(xs)].sort();
  return {
    types: uniq([...src.matchAll(/\b(?:class|struct)\s+(\w+)/g)].map((m) => m[1])),
    pinvoke: uniq([...src.matchAll(/\[DllImport\((?:"([\w.]+)"|(\w+))[^\]]*\)\]\s*(?:(?:public|private|internal)\s+)?static\s+extern\s+[\w.[\]]+\s+(\w+)\s*\(/g)].map((m) => `${String(m[1] || consts[m[2]]).toLowerCase()}!${m[3]}`)),
    public: uniq([...src.matchAll(/\bpublic\s+static\s+(?!extern\b|class\b)[\w.[\]]+\s+(\w+)\s*\(/g)].map((m) => m[1])),
  };
}
/** CA2: Roslyn(C# 11+)이 모든 모듈에 합성하는 특성 형식 — 사용자 형식 대조에서 뺀다(IL 지문에는 그대로 들어간다). */
const COMPILER_SYNTH_TYPES = ['Microsoft.CodeAnalysis.EmbeddedAttribute', 'System.Runtime.CompilerServices.RefSafetyRulesAttribute'];
/** GA4: 컴파일된 어셈블리의 반사 목록이 BRIDGE_CS의 기대 구조와 정확히 같은가(컴파일러가 만든 <…> 형식은 뺀다). */
function bridgeManifestOk(man, spec = bridgeSpec()) {
  if (!man || !/^[0-9a-f]{64}$/.test(String(man.il || ''))) return false;
  const norm = (xs, k) => [...new Set([].concat(xs ?? []).filter((x) => typeof x === 'string' && !x.includes('<') && !(k === 'types' && COMPILER_SYNTH_TYPES.includes(x))).map((x) => x.split('+').pop()).map((x) => (k === 'pinvoke' ? x.replace(/^[^!]*/, (d) => d.toLowerCase()) : x)))].sort();
  return ['types', 'pinvoke', 'public'].every((k) => JSON.stringify(norm(man[k], k)) === JSON.stringify(spec[k]));
}
const BRIDGE_PS_HEAD = String.raw`$ErrorActionPreference='Stop'
function Sha([byte[]]$b) { ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)) -replace '-', '').ToLower() }
$src = [Convert]::FromBase64String($env:SYNK_BRIDGE_CS_B64); Remove-Item Env:SYNK_BRIDGE_CS_B64
if ((Sha $src) -ne $env:SYNK_BRIDGE_CS_SHA) { throw 'bridge source hash mismatch' }
$code = [Text.Encoding]::UTF8.GetString($src)
function Manifest([byte[]]$raw) {
  $a = [Reflection.Assembly]::Load($raw); $bf = [Reflection.BindingFlags]'Public,NonPublic,Static,Instance,DeclaredOnly'
  $types = @(); $pinv = @(); $pub = @(); $il = New-Object IO.MemoryStream
  foreach ($t in @($a.GetTypes() | Sort-Object FullName)) {
    if (-not ($t.FullName -in @('Microsoft.CodeAnalysis.EmbeddedAttribute', 'System.Runtime.CompilerServices.RefSafetyRulesAttribute') -or $t.IsDefined([Runtime.CompilerServices.CompilerGeneratedAttribute], $false))) { $types += $t.FullName }
    foreach ($m in @(@($t.GetMethods($bf)) + @($t.GetConstructors($bf)) | Sort-Object { $_.ToString() })) {
      if ($m.Attributes -band [Reflection.MethodAttributes]::PinvokeImpl) { $d = @($m.GetCustomAttributes([Runtime.InteropServices.DllImportAttribute], $false))[0]; $e = if ($d.EntryPoint) { $d.EntryPoint } else { $m.Name }; $pinv += ($d.Value + '!' + $e); continue }
      if ($t.FullName -eq 'SynkWalBridge' -and $m.IsPublic -and $m.IsStatic -and $m -is [Reflection.MethodInfo]) { $pub += $m.Name }
      $n = [Text.Encoding]::UTF8.GetBytes($t.FullName + '::' + $m.ToString() + '|'); $il.Write($n, 0, $n.Length)
      $body = $m.GetMethodBody(); if ($body) { $x = $body.GetILAsByteArray(); $il.Write($x, 0, $x.Length) }
    }
  }
  @{ types = $types; pinvoke = $pinv; public = $pub; il = (Sha $il.ToArray()) }
}
function Emit([byte[]]$raw) { $man = Manifest $raw; [Console]::Out.Write((Sha $raw) + ':' + [Convert]::ToBase64String($raw) + ':' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($man | ConvertTo-Json -Compress)))) }
`;
const BRIDGE_PS_ROSLYN = String.raw`$refs = New-Object 'Collections.Generic.List[Microsoft.CodeAnalysis.MetadataReference]'
foreach ($f in Get-ChildItem (Join-Path $PSHOME 'ref') -Filter *.dll) { $refs.Add([Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile($f.FullName)) }
$opt = New-Object Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions([Microsoft.CodeAnalysis.OutputKind]::DynamicallyLinkedLibrary)
$comp = [Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('SynkWalBridge', [Microsoft.CodeAnalysis.SyntaxTree[]]@([Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($code)), $refs, $opt)
$ms = New-Object IO.MemoryStream; $res = $comp.Emit($ms)
if (-not $res.Success) { throw (($res.Diagnostics | Where-Object { $_.Severity -eq 'Error' } | ForEach-Object { $_.ToString() }) -join ' | ') }
Emit $ms.ToArray()
`;
/**
 * GA4·GA2·CA1: 브리지 DLL 바이트를 얻는다. PowerShell 7 이상의 Roslyn으로 MemoryStream에 바로 Emit해 디스크에 한 바이트도 쓰지 않는다.
 * 같은 SID가 쓸 수 있는 디스크 출력을 다시 읽는 5.1 경로는 없다 — 7 미만이면 브리지를 쓰지 않고 멈춘다.
 * @returns {{sha:string, bytes:Buffer, mode:'memory', manifest:object}}
 */
function compileBridgeBytes(shell, top = DEFAULT_BRIDGE_ROOT) {
  const run = (body, extraEnv = {}) => {
    const r = spawnSync(shell.exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(`${BRIDGE_PS_HEAD}\n${body}`)], { encoding: 'utf8', windowsHide: true, timeout: 180000, maxBuffer: 1 << 26,
      env: { ...process.env, ...extraEnv, SYNK_BRIDGE_CS_SHA: sha256(BRIDGE_CS), SYNK_BRIDGE_CS_B64: Buffer.from(BRIDGE_CS, 'utf8').toString('base64') } });
    const m = r.status === 0 && /^([0-9a-f]{64}):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+)\s*$/.exec(String(r.stdout));
    const bytes = m ? Buffer.from(m[2], 'base64') : null;
    let manifest = null; try { manifest = m ? JSON.parse(Buffer.from(m[3], 'base64').toString('utf8')) : null; } catch { manifest = null; }
    if (!m || sha256(bytes) !== m[1]) throw new Error(`Win32 브리지 컴파일 실패(${r.status}): ${String(r.stderr || r.stdout).trim().slice(0, 800)}`);
    if (!bridgeManifestOk(manifest)) throw new Error(`Win32 브리지 구조가 소스와 다르다: ${JSON.stringify(manifest).slice(0, 800)}`);
    return { sha: m[1], bytes, manifest };
  };
  if (!(Number(shell.major) >= 7)) throw new Error('Win32 bridge requires PowerShell 7+ in-memory Roslyn compilation');
  return { ...run(BRIDGE_PS_ROSLYN), mode: 'memory' };
}
function ensureBridge(top = DEFAULT_BRIDGE_ROOT) {
  const shell = findPowerShell();
  if (!shell) throw new Error('Win32 bridge requires PowerShell 7+ in-memory Roslyn compilation');
  const cacheDir = path.join(top, `${sha256(BRIDGE_CS).slice(0, 16)}-${shell.exe.replace(/\W/g, '')}${shell.major}`);
  fs.mkdirSync(cacheDir, { recursive: true });
  for (const d of [top, cacheDir]) {
    if (fs.lstatSync(d).isSymbolicLink() || !samePath(fs.realpathSync.native(d), d)) throw new Error(`Win32 브리지 캐시 폴더가 링크다: ${d}`);
    const dacl = protectRunDir(d, 'win32');
    if (dacl.status !== 'ok') throw new Error(`Win32 브리지 캐시 폴더 DACL 실패: ${JSON.stringify(dacl)}`);
  }
  if (!trustedDllHashes.has(cacheDir)) {
    trustedDllHashes.set(cacheDir, compileBridgeBytes(shell, top)); // GA4
  }
  const trusted = trustedDllHashes.get(cacheDir);
  const dll = path.join(cacheDir, `bridge-${trusted.sha.slice(0, 16)}.dll`); // 내용 주소 이름 — 같은 캐시를 쓰는 다른 프로세스의 빌드와 겹쳐 쓰지 않는다
  if (hashOrNull(dll) !== trusted.sha) { // 디스크 사본이 다르면 메모리 신뢰본으로 원자 교체한다(로드는 PowerShell이 읽은 바이트 해시를 다시 맞춘 뒤 메모리에서)
    const t = `${dll}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(t, trusted.bytes, { flag: 'wx' }); fs.renameSync(t, dll);
  }
  const head = (vars, body) => encodePs(`$dll = ${psLiteral(dll)}; $dllHash = ${psLiteral(trusted.sha)}; ${vars}\n${BRIDGE_PS1}\n${body}`);
  return { shell, head, lowil: JSON.stringify({ exe: shell.exe, args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', head('', BRIDGE_LOWIL)] }) };
}
function lowIntegrityHelper(top) {
  if (process.platform !== 'win32') return null;
  try { return ensureBridge(top).lowil; } catch { return null; }
}

function win32Isolate(ops, top = DEFAULT_BRIDGE_ROOT) {
  const { shell, head } = ensureBridge(top);
  const io = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wal-io-'));
  try {
    const inFile = path.join(io, 'in.json');
    const outFile = path.join(io, 'out.json');
    fs.writeFileSync(inFile, JSON.stringify(ops), 'utf8');
    const r = spawnSync(shell.exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', head(`$inFile = ${psLiteral(inFile)}; $outFile = ${psLiteral(outFile)}`, BRIDGE_OPS)], {
      encoding: 'utf8', windowsHide: true, timeout: 120000,
    });
    if (r.status !== 0 || !fs.existsSync(outFile)) throw new Error(`Win32 브리지 실패(${r.status}): ${String(r.stderr || r.stdout).trim().slice(0, 800)}`);
    return JSON.parse(fs.readFileSync(outFile, 'utf8').replace(/^\uFEFF/, ''));
  } finally {
    fs.rmSync(io, { recursive: true, force: true });
  }
}

function hashFd(fd) {
  const h = crypto.createHash('sha256');
  const buf = Buffer.alloc(1 << 16);
  let pos = 0; let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, pos)) > 0) { h.update(buf.subarray(0, n)); pos += n; }
  return h.digest('hex');
}

function posixIsolate(op) {
  let fd;
  try { fd = fs.openSync(op.path, 'r'); } catch (e) { return { status: e.code === 'ENOENT' ? 'enoent' : 'open_failed', error: e.code }; }
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    const hash = hashFd(fd);
    const fileId = `${st.dev}:${st.ino}`;
    if (op.expectHash && op.expectHash !== hash) return { status: 'hash_mismatch', hash, fileId };
    if (op.daclTo) {
      const own = fs.statSync(op.daclTo, { bigint: true });
      if (own.uid !== st.uid || own.gid !== st.gid) {
        try { fs.chownSync(op.daclTo, Number(st.uid), Number(st.gid)); } catch { }
        const now = fs.statSync(op.daclTo, { bigint: true });
        if (now.uid !== st.uid || now.gid !== st.gid) return { status: 'owner_or_group_mismatch', hash, fileId };
      }
      const get = spawnSync('getfacl', ['-p', '--skip-base', op.path], { encoding: 'utf8', timeout: 20000 });
      if (get.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
      // GA16: 원본 권한을 따르되 실행 비트는 후보의 것을 쓴다
      const mode = Number.isInteger(op.execBits) ? (Number(st.mode & 0o7777n) & ~0o111) | op.execBits : Number(st.mode & 0o7777n);
      const full = spawnSync('getfacl', ['-p', op.path], { encoding: 'utf8', timeout: 20000 });
      if (full.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
      if (/^(?:user|group|mask|other):/m.test(get.stdout)) {
        fs.chmodSync(op.daclTo, mode);
        const set = spawnSync('setfacl', ['--set-file=-', op.daclTo], { input: full.stdout, encoding: 'utf8', timeout: 20000 });
        if (set.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
      } else {
        // GA9·GA33: 원본이 기본 ACL뿐이어도 WAL 폴더에서 상속된 이름 있는 항목을 지운 뒤 권한을 맞춘다
        const clear = spawnSync('setfacl', ['-b', op.daclTo], { encoding: 'utf8', timeout: 20000 });
        if (clear.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
        fs.chmodSync(op.daclTo, mode);
      }
      const back = spawnSync('getfacl', ['-p', op.daclTo], { encoding: 'utf8', timeout: 20000 });
      const body = (t) => String(t).split('\n').filter((l) => /^(?:user|group|mask|other|default):/.test(l)).map((l) => (Number.isInteger(op.execBits) ? l.replace(/(^(?:user|group|other)::[r-][w-])[x-]/, '$1?') : l)).join('\n');
      if (back.status !== 0 || body(back.stdout) !== body(full.stdout)) return { status: 'acl_preserve_failed', hash, fileId };
    }
    // GC29: 경로 이름으로 옮기기 직전, 그 경로가 아직 내가 검증한 바로 그 파일(dev:ino)인지 대조한다.
    // 편집기의 원자 저장(새 파일로 바꿔치기)이 사이에 끼었으면 옮기지 않고 충돌로 멈춘다.
    let cur;
    try { cur = fs.lstatSync(op.path, { bigint: true }); } catch (e) { return { status: e.code === 'ENOENT' ? 'enoent' : 'open_failed', error: e.code }; }
    if (!cur.isFile() || `${cur.dev}:${cur.ino}` !== fileId) return { status: 'replaced', hash, fileId, currentId: `${cur.dev}:${cur.ino}` };
    fs.renameSync(op.path, op.dest);
    const moved = fs.lstatSync(op.dest, { bigint: true });
    if (`${moved.dev}:${moved.ino}` !== fileId) {
      // rename 직전의 아주 짧은 틈에 바뀌었다 — 옮긴 것을 제자리로 되돌리고 충돌로 멈춘다
      try { fs.linkSync(op.dest, op.path); fs.unlinkSync(op.dest); } catch { /* 되돌림 실패는 복구 기록이 맡는다 */ }
      return { status: 'replaced', hash, fileId };
    }
    // GE5: 해시를 읽은 뒤 같은 inode에 제자리 저장이 끼었으면 원위치로 되돌리고 충돌로 멈춘다
    if (op.expectHash) {
      const after = hashFd(fd);
      if (after !== op.expectHash) {
        try { fs.linkSync(op.dest, op.path); fs.unlinkSync(op.dest); } catch { /* 되돌림 실패는 복구 기록이 맡는다 */ }
        return { status: 'hash_mismatch', hash: after, fileId };
      }
    }
    return { status: 'ok', hash, fileId, srcProtected: true, srcSddl: '' };
  } finally {
    fs.closeSync(fd);
  }
}

/** 쓰기 배제 핸들로 열어 해시·DACL을 확인·승계하고 같은 핸들로 격리 이동한다. */
function isolateFile({ path: p, dest, expectHash = '', daclTo = '', bridgeCacheRoot, execBits }, platform = process.platform) {
  const op = { op: 'isolate', path: path.resolve(p), dest: path.resolve(dest), expectHash: expectHash || '', daclTo: daclTo ? path.resolve(daclTo) : '' };
  if (platform === 'win32') return win32Isolate([op], bridgeCacheRoot)[0];
  return posixIsolate({ ...op, execBits });
}

/**
 * GC27·GC28: 목적지에 링크한 반입본의 DACL을 목적지 부모 기준 상속 상태로 다시 계산한다(Windows 전용).
 * srcSddl이 있으면 원본의 명시 ACE를 유지하고 결과 ACE 목록이 원본과 같은지 확인한다. 비면 신규 파일(상속만).
 */
function applyInheritedDacl(target, srcSddl = '', platform = process.platform, expectFileId = '', bridgeCacheRoot = undefined) {
  if (platform !== 'win32') return { status: 'ok' };
  return win32Isolate([{ op: 'inherit', path: path.resolve(target), sddl: srcSddl || '', expectFileId: expectFileId || '' }], bridgeCacheRoot)[0];
}

/**
 * GA58: Windows에서 run 폴더를 현재 사용자 단독 접근(상속 끊음, 하위 상속 OI/CI)으로 잠근다.
 * 원본의 읽기 제한 파일이 공유 임시 폴더 기본 권한으로 넓게 노출되지 않게 한다. 실패해도 루프는 계속 돈다.
 */
let ownerSidCache = null;
/** PATH의 다른 whoami(Git Bash coreutils 등)를 피하려고 System32 실행 파일을 절대 경로로 부른다. */
function sys32(exe) { return path.join(process.env.SystemRoot || process.env.windir || 'C:/Windows', 'System32', exe); }
function currentUserSid() {
  if (ownerSidCache) return ownerSidCache;
  const r = spawnSync(sys32('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  const m = r.status === 0 && String(r.stdout).match(/"(S-1-[0-9-]+)"/);
  ownerSidCache = m ? m[1] : null;
  return ownerSidCache;
}
const SDDL_ALIAS = { SY: 'S-1-5-18', LS: 'S-1-5-19', NS: 'S-1-5-20', BA: 'S-1-5-32-544', BU: 'S-1-5-32-545', BG: 'S-1-5-32-546', PU: 'S-1-5-32-547', AU: 'S-1-5-11', WD: 'S-1-1-0', IU: 'S-1-5-4', AN: 'S-1-5-7', CO: 'S-1-3-0', CG: 'S-1-3-1', OW: 'S-1-3-4', NU: 'S-1-5-2', SU: 'S-1-5-6', RC: 'S-1-5-12', AC: 'S-1-15-2-1' };
const aceSid = (s, sid) => (s === 'LA' ? (/^S-1-5-21-\d+-\d+-\d+-500$/i.test(sid) ? sid : 'LA') : SDDL_ALIAS[s] || s).toUpperCase();
function daclOnlyOwner(sddl, sid) {
  const m = String(sddl).match(/^D:([A-Z]*)((?:\([^()]+\))+)\s*$/m);
  const aces = m ? [...m[2].matchAll(/\(([^()]+)\)/g)].map((x) => x[1].split(';')) : [];
  const foreign = aces.filter((p) => p[0] !== 'A' || aceSid(String(p[5]), sid) !== sid.toUpperCase()).map((p) => String(p[5]));
  return { ok: !!m && m[1].includes('P') && aces.length > 0 && !foreign.length, foreign };
}
function protectRunDir(dir, platform = process.platform) {
  if (platform !== 'win32') return { status: 'skipped' };
  try {
    const sid = currentUserSid();
    if (!sid) return { status: 'no_sid' };
    const icacls = (...args) => spawnSync(sys32('icacls.exe'), args, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    const r = icacls(dir, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`);
    if (r.status !== 0) return { status: 'icacls_failed', error: String(r.stderr || r.stdout || (r.error && r.error.message) || '').trim().slice(0, 300) };
    const io = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-acl-'));
    const save = path.join(io, 'acl.txt');
    const saved = () => (icacls(dir, '/save', save).status === 0 ? fs.readFileSync(save).toString('utf16le').split(/\r?\n/).find((l) => l.startsWith('D:')) || '' : '');
    try {
      for (const s of new Set(daclOnlyOwner(saved(), sid).foreign)) if (/^S-1-|^[A-Z]{2}$/.test(s) && aceSid(s, sid).startsWith('S-1-')) icacls(dir, '/remove', `*${aceSid(s, sid)}`);
      const sddl = saved();
      if (!daclOnlyOwner(sddl, sid).ok) return { status: 'foreign_ace', sid, sddl: sddl.trim().slice(0, 300) };
    } finally { fs.rmSync(io, { recursive: true, force: true }); }
    return { status: 'ok', sid };
  } catch (e) { return { status: 'error', error: e.message }; }
}
// ───── r6 GA2: 삭제 예정 경로 출몰 감시 프로세스 ─────

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/**
 * GA3·GA4·CA1·CA2: Linux 커널 inotify 감시기(python3 ctypes, 표준 라이브러리만). Node fs.watch는 커널 mask를 버려 새로 만들기(IN_CREATE)와
 * 이름 바꿔 들여오기(IN_MOVED_TO)를 똑같이 'rename'으로 주므로, inotify_add_watch를 직접 걸고 사건마다 mask를 JSONL로 넘긴다.
 * argv: 사본 폴더, { interest: 관심 폴더[], required: 반드시 붙일 폴더[], failWatch, lagMs, watchedFile }.
 * 출력: ready · fail · unavailable · overflow · ev{rel, mask, self?, add?, trackedMove?, lnk?}.
 * r2 GA2: .git · node_modules를 뺀 사본 안 모든 실제 폴더에 감시를 건다(관심 폴더가 아닌 곳의 등록 실패는 무시 — CA7). 폴더 이동은 cookie로 짝을 맞춰,
 *  사본 안에서 지켜보던 폴더가 옮겨 오면(trackedMove) 다음 사건을 읽기 전에 그 폴더와 하위 감시의 경로를 새 자리로 바꾼다 — 옮긴 직후 안에서 지운 파일도 새 경로로 읽힌다.
 * r2 A1·CA1: 폴더가 사라지거나(IN_IGNORED) 짝 없이 나가면(IN_MOVE_SELF · 남은 MOVED_FROM) 그 경로 아래의 하위 감시 가운데 지금 디스크의 폴더(dev, ino)와
 *  맞지 않는 것을 모두 뗀다. 감시 여부는 경로 문자열이 아니라 (경로, dev, ino)로 대조한다.
 * r2 GA3: 관심 경로에 폴더가 아닌 것이 생기면 그 자리에서 lstat해 심볼릭 링크인지(lnk)만 싣는다.
 * stdin이 닫히면(감시 프로세스가 끝나면) 함께 끝난다.
 */
const INOTIFY_WATCH_PY = String.raw`import ctypes, errno, json, os, select, stat, struct, sys, time
root = sys.argv[1]; spec = json.loads(sys.argv[2])
def out(o):
    sys.stdout.write(json.dumps(o) + '\n'); sys.stdout.flush()
try:
    libc = ctypes.CDLL('libc.so.6', use_errno=True)
    init1 = libc.inotify_init1; init1.argtypes = [ctypes.c_int]; init1.restype = ctypes.c_int
    addw = libc.inotify_add_watch; addw.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]; addw.restype = ctypes.c_int
    rmw = libc.inotify_rm_watch; rmw.argtypes = [ctypes.c_int, ctypes.c_int]; rmw.restype = ctypes.c_int
    fd = init1(0o4000 | 0o2000000)
    if fd < 0: raise OSError(ctypes.get_errno(), 'inotify_init1')
except Exception as e:
    out({'t': 'unavailable', 'err': str(e)}); sys.exit(0)
IN_MOVED_FROM, IN_MOVED_TO, IN_CREATE, IN_MOVE_SELF, IN_Q_OVERFLOW, IN_IGNORED, IN_ISDIR = 0x40, 0x80, 0x100, 0x800, 0x4000, 0x8000, 0x40000000
MASK = 0x2 | 0x4 | 0x40 | 0x80 | 0x100 | 0x200 | 0x400 | 0x800
FLAGS = 0x01000000 | 0x02000000
interest = set(spec['interest']); required = spec['required']; wf = spec.get('watchedFile')
wds = {}; byid = {}; moved = {}; remapped = set()
def absof(rel): return root if rel == '.' else os.path.join(root, *rel.split('/'))
def join(base, name): return name if base == '.' else base + '/' + name
def depth(rel): return -1 if rel == '.' else rel.count('/')
def skip(rel): return rel.rsplit('/', 1)[-1] in ('.git', 'node_modules') and rel not in interest
def dirid(rel):
    try: st = os.lstat(absof(rel))
    except OSError: return None
    return (st.st_dev, st.st_ino) if stat.S_ISDIR(st.st_mode) else None
def lnk(rel):
    try: return stat.S_ISLNK(os.lstat(absof(rel)).st_mode)
    except OSError: return False
def note(rel):
    if not wf: return
    try:
        with open(wf, 'a') as f: f.write(rel + '\n')
    except OSError: pass
def drop(w):
    v = wds.pop(w, None)
    if v is not None and byid.get(v[1]) == w: byid.pop(v[1], None)
    remapped.discard(w); rmw(fd, w)
def add(rel):
    if spec.get('failWatch'): return 'ENOSPC'
    wd = addw(fd, os.fsencode(absof(rel)), MASK | FLAGS)
    if wd < 0: return errno.errorcode.get(ctypes.get_errno(), 'EUNKNOWN')
    di = dirid(rel); old = wds.get(wd)
    if old is not None and byid.get(old[1]) == wd: byid.pop(old[1], None)
    wds[wd] = [rel, di]
    if di is not None: byid[di] = wd
    note(rel); return 'ok'
def watching(rel):
    di = dirid(rel); w = byid.get(di) if di is not None else None
    return w is not None and w in wds and wds[w][0] == rel
def attach(rel): return 'ok' if watching(rel) else add(rel)
def walk(rel, boot):
    try: names = sorted(os.listdir(absof(rel)))
    except OSError: return False
    for n in names:
        c = join(rel, n)
        if dirid(c) is None:
            if not boot and c in interest: out({'t': 'ev', 'rel': c, 'mask': IN_CREATE, 'scan': True, 'lnk': lnk(c)})
            continue
        if skip(c): continue
        r = attach(c)
        if c in interest:
            if boot and r not in ('ok', 'ENOENT', 'ENOTDIR'): out({'t': 'fail', 'err': r + ' ' + c}); sys.exit(2)
            if not boot: out({'t': 'ev', 'rel': c, 'mask': IN_CREATE | IN_ISDIR, 'add': r, 'scan': True})
        if r == 'ok': walk(c, boot)
    return True
def purge(w, base):
    for x, v in list(wds.items()):
        if x == w or ((v[0] == base or v[0].startswith(base + '/')) and dirid(v[0]) != v[1]): drop(x)
def remap(old, new):
    top = None
    for x, v in list(wds.items()):
        if v[0] != old and not v[0].startswith(old + '/'): continue
        np = new + v[0][len(old):]
        if v[1] is not None and dirid(np) == v[1]:
            v[0] = np; note(np)
            if np == new: top = x
        else: drop(x)
    return top
def sweep():
    for ck in list(moved): purge(None, moved.pop(ck))
for rel in sorted(required, key=depth):
    if watching(rel): continue
    r = add(rel)
    if r != 'ok': out({'t': 'fail', 'err': r + ' ' + rel}); sys.exit(2)
walk('.', True)
for rel in sorted(interest, key=depth):
    if dirid(rel) is None or watching(rel): continue
    r = add(rel)
    if r not in ('ok', 'ENOENT', 'ENOTDIR'): out({'t': 'fail', 'err': r + ' ' + rel}); sys.exit(2)
    if r == 'ok': walk(rel, True)
out({'t': 'ready'})
if spec.get('lagMs'): time.sleep(spec['lagMs'] / 1000.0)
stdin = sys.stdin.fileno()
while True:
    rs = select.select([fd, stdin], [], [], 0.05 if moved else None)[0]
    if stdin in rs and not os.read(stdin, 4096): sys.exit(0)
    if fd not in rs:
        sweep(); continue
    try: data = os.read(fd, 65536)
    except BlockingIOError: continue
    i = 0
    while i + 16 <= len(data):
        wd, mask, cookie, ln = struct.unpack_from('iIII', data, i)
        name = data[i + 16:i + 16 + ln].split(b'\0', 1)[0]; i += 16 + ln
        if mask & IN_Q_OVERFLOW: out({'t': 'overflow'}); continue
        v = wds.get(wd)
        if v is None: continue
        base = v[0]
        if not name:
            if (mask & IN_MOVE_SELF) and wd in remapped: remapped.discard(wd)
            elif mask & (IN_MOVE_SELF | IN_IGNORED): purge(wd, base)
            out({'t': 'ev', 'rel': base, 'mask': mask, 'self': True}); continue
        rel = join(base, os.fsdecode(name)); ev = {'t': 'ev', 'rel': rel, 'mask': mask}
        if mask & IN_ISDIR:
            if mask & IN_MOVED_FROM: moved[cookie] = rel
            if mask & (IN_CREATE | IN_MOVED_TO):
                if mask & IN_MOVED_TO:
                    old = moved.pop(cookie, None)
                    top = remap(old, rel) if old is not None else None
                    if top is not None: remapped.add(top)
                    ev['trackedMove'] = top is not None
                r = 'skip' if skip(rel) else attach(rel)
                # 감시를 붙였어도 안을 읽기 전에 다시 사라졌으면 그 사이 안을 볼 수 없었다 — 관심 폴더는 실패(ENOENT)로 싣는다(CA3)
                if r == 'ok' and not walk(rel, False): r = 'ENOENT'
                if rel in interest: ev['add'] = r
                out(ev)
                continue
        elif (mask & (IN_CREATE | IN_MOVED_TO)) and rel in interest: ev['lnk'] = lnk(rel)
        out(ev)
`;
/**
 * 감시 프로세스 본문 — argv: 사본 폴더, 적중 파일, 준비 파일, 설정 JSON { missing: 삭제 예정 상대 경로[], guard: { 지킬 폴더 상대 경로: 'dev:ino' }, py?, mode?, watchedFile? }.
 * r7 GA3: Windows는 대소문자를 가리지 않으므로 경로를 소문자 키로 대조한다(GONE.MJS도 gone.mjs의 출현).
 * r7 GA4·GA7·GA9: 감시 등록이 하나라도 실패하면 READY 없이 끝낸다(2).
 * r7 GA5: 지킬 폴더(개별 대상의 상위 폴더 · 폴더 대상)가 이름 바뀜 · 삭제 사건을 받거나 dev:ino가 달라지면 적중이다 — 안의 형제 파일 생성 · 삭제는 아니다.
 * r7 GA6: 적중은 삭제 예정 경로와 그 하위만이다. 없던 상위 폴더가 새로 생기면 즉시 감시를 붙이고 그 안에 삭제 예정 경로가 이미 있는지 바로 본다.
 * 방식: Windows · macOS는 루트 재귀 감시 하나만 건다(하위 폴더에 핸들을 따로 열면 Windows가 그 상위 폴더의 이름 바꾸기를 EPERM으로 막는다).
 *  Linux는 python3 inotify 감시기이고, 그것을 쓸 수 없으면 조용히 내려가지 않고 linux_inotify_unavailable로 끝낸다(r2 CA2, Fail-Closed).
 *  perdir(fs.watch 폴더별 감시)는 시험이 명시하거나 재귀 감시를 지원하지 않는 플랫폼에서만 쓴다 — .git · node_modules를 뺀 모든 실제 폴더에 붙이고(관심 밖 폴더의 실패는 무시 — CA7),
 *  붙일 때 안의 항목을 읽어 둔다. 사라지거나 다른 폴더로 바뀐 자리의 감시는 하위까지 닫고(r2 A1), 그 낡은 감시의 사건은 경로를 믿지 않는다.
 * r2 GA1·GA7·GA10: 재귀 · 폴더별 감시는 본 경로를 모두 seenPaths에 적어 두고, 삭제 예정 경로의 상위 폴더 r에 이름 바뀜 사건이 오면
 *  나머지 경로(rest)를 품었던 폴더 D(D/rest를 본 적 있음)가 지금 사라졌는지 본다 — 사라졌으면 D가 r 자리로 옮겨 온 것이므로 적중이다.
 * r2 GA3: 상위 폴더 자리에 생긴 일반 파일은 삭제 예정 경로를 품을 수 없으므로 통과하고, 심볼릭 링크 · 정션이면 적중이다.
 */
const MISSING_WATCH_SCRIPT = String.raw`const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const [dir, hitFile, readyFile, raw] = process.argv.slice(1); const cfg = JSON.parse(raw);
const win = process.platform === 'win32'; const key = (s) => (win ? s.toLowerCase() : s);
if (cfg.failWatch) fs.watch = () => { throw Object.assign(new Error('watch 자원 없음(시험 주입)'), { code: 'ENOSPC' }); };
const missing = new Map(cfg.missing.map((r) => [key(r), r]));
const guard = new Map(Object.entries(cfg.guard || {}).map(([r, id]) => [key(r), { rel: r, id }]));
let done = false;
const hit = (r) => { if (done) return; done = true; try { fs.writeFileSync(hitFile, JSON.stringify({ rel: r })); } catch {} };
const fail = (e) => { try { fs.writeFileSync(hitFile + '.err', String((e && (e.code || e.message)) || e)); } catch {} process.exit(2); };
const abs = (rel) => (rel === '.' ? dir : path.join(dir, ...rel.split('/')));
const lst = (rel) => { try { return fs.lstatSync(abs(rel)); } catch { return null; } };
const has = (rel) => !!lst(rel);
const isDir = (rel) => { const st = lst(rel); return !!st && st.isDirectory(); };
const idOf = (rel) => { try { const st = fs.lstatSync(abs(rel), { bigint: true }); return st.isDirectory() ? st.dev + ':' + st.ino : null; } catch { return null; } };
// r2 GA6: 시험용 감시 부착 확정 신호 — 감시를 붙인 상대 경로를 한 줄씩 적는다(루트 재귀 감시는 '**' 한 줄)
const note = (rel) => { if (!cfg.watchedFile) return; try { fs.appendFileSync(cfg.watchedFile, rel + '\n'); } catch {} };
// CA7: 관심 폴더 — 루트, 삭제 예정 경로의 상위 폴더 사슬과 그 경로 자체(upOf: 그 폴더가 품을 수 있는 삭제 예정 경로), 지킬 폴더와 그 부모
const interest = new Map([['.', '.']]); const upOf = new Map();
for (const [mk, rel] of missing) {
  interest.set(mk, rel); upOf.set(mk, rel);
  for (let p = path.posix.dirname(rel); p !== '.'; p = path.posix.dirname(p)) { interest.set(key(p), p); if (!upOf.has(key(p))) upOf.set(key(p), rel); }
}
for (const [k, g] of guard) { interest.set(k, g.rel); const pr = path.posix.dirname(g.rel); interest.set(key(pr), pr); }
const depth = (rel) => (rel === '.' ? -1 : rel.split('/').length);
const nearest = (rel) => { let p = path.posix.dirname(rel); while (p !== '.' && !isDir(p)) p = path.posix.dirname(p); return p; };
const required = [...new Set(['.', ...[...guard.values()].flatMap((g) => [g.rel, path.posix.dirname(g.rel)]), ...[...missing.values()].map(nearest)])].sort((a, b) => depth(a) - depth(b));
const requiredKeys = new Set(required.map(key));
let mode = 'recursive';
// r2 GA1·GA7·GA10: 재귀 · 폴더별 감시가 본 모든 경로(키)
const seenPaths = new Set();
const check = (r, type) => {
  const k = key(r);
  if (mode !== 'kernel') seenPaths.add(k);
  for (const [mk, rel] of missing) if (k === mk || k.startsWith(mk + '/')) return hit(rel);
  if (type !== 'rename') return;
  if (guard.has(k)) return hit(guard.get(k).rel);
  if (mode === 'kernel' || k === '.') return; // inotify는 mask · cookie로 직접 가른다(onKernel)
  const up = upOf.get(k); const st = up ? lst(r) : null;
  if (st && st.isSymbolicLink()) return hit(up); // GA3: 상위 폴더 자리의 링크 · 정션은 삭제 예정 경로를 다른 곳으로 잇는다
  for (const [mk, rel] of missing) {
    if (!mk.startsWith(k + '/')) continue;
    if (has(rel)) return hit(rel);
    const rest = '/' + mk.slice(k.length + 1);
    for (const sp of seenPaths) if (sp.length > rest.length && sp.endsWith(rest) && !isDir(sp.slice(0, sp.length - rest.length))) return hit(rel);
  }
};
const poll = () => {
  for (const [, rel] of missing) if (has(rel)) hit(rel);
  for (const [, g] of guard) if (idOf(g.rel) !== g.id) hit(g.rel);
};
// 사건을 잃었으면(커널 대기열 넘침 · 루트 감시 오류) 무엇이 생겼다 사라졌는지 보증할 수 없다
const lost = () => { for (const [, rel] of missing) return hit(rel); for (const [, g] of guard) return hit(g.rel); };
const watched = new Map();
// r2 A1: 그 자리(와 하위)의 감시 가운데 지금 디스크의 폴더와 dev:ino가 맞지 않는 것(사라짐 · 옮겨 나감 · 바뀜)을 닫는다
const unwatch = (k) => { for (const [wk, c] of [...watched]) if ((wk === k || wk.startsWith(k + '/')) && idOf(c.rel) !== c.id) { watched.delete(wk); try { c.w.close(); } catch {} } };
const skipDir = (rel) => { const n = path.posix.basename(rel); return (n === '.git' || n === 'node_modules') && !interest.has(key(rel)); };
let booting = true;
const attachFailed = (rel, e) => {
  const k = key(rel);
  if (booting) { if (requiredKeys.has(k) || (interest.has(k) && !(e && ['ENOENT', 'ENOTDIR'].includes(e.code)))) fail(e); return; }
  if (!interest.has(k)) return; // CA7: 관심 밖 폴더는 감시를 못 붙여도 조용히 넘어간다
  const up = upOf.get(k); if (up) hit(up); else poll(); // CA3: 새 관심 폴더에 감시를 못 붙였다 — 그 안을 볼 수 없었다
};
// 폴더별 감시: 그 폴더에 감시를 붙이고(dev:ino가 같으면 그대로), 안의 항목을 seenPaths에 적고, 하위 실제 폴더에도 붙인다
const attach = (rel) => {
  const k = key(rel); const id = idOf(rel); const cur = watched.get(k);
  if (!cur || cur.id !== id) {
    if (cur) unwatch(k);
    let w;
    try {
      if (!id) throw Object.assign(new Error('폴더가 아니다: ' + rel), { code: 'ENOENT' });
      w = fs.watch(abs(rel), (type, f) => seen(rel, type, f, w));
    } catch (e) { attachFailed(rel, e); return; }
    w.on('error', () => { const c = watched.get(k); if (c && c.w === w) watched.delete(k); try { w.close(); } catch {} if (guard.has(k)) hit(guard.get(k).rel); poll(); });
    watched.set(k, { w, id, rel }); note(rel);
  }
  let ents = []; try { ents = fs.readdirSync(abs(rel), { withFileTypes: true }); } catch {}
  for (const ent of ents) {
    const c = rel === '.' ? ent.name : rel + '/' + ent.name;
    seenPaths.add(key(c));
    if (ent.isDirectory() && !skipDir(c)) attach(c);
  }
};
// 시험 전용 lagMs: 첫 사건 처리를 늦춰 '감시를 붙이기 전에 생겼다 사라진 폴더'를 흔들림 없이 재현한다(닫히는 쪽으로만 작동)
let lagged = !cfg.lagMs;
const lag = () => { if (lagged) return; lagged = true; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, cfg.lagMs); };
const rel2 = (base, f) => path.posix.normalize(path.posix.join(base, String(f).replace(/\\/g, '/')));
function seen(base, type, f, w) {
  lag();
  if (mode === 'perdir') {
    const bk = key(base); const c = watched.get(bk);
    const absF = f != null && (path.isAbsolute(String(f)) || /^\\\\[?.]\\/.test(String(f)));
    if (!c || c.w !== w || absF || idOf(base) !== c.id) {
      // 낡은 감시: 이 폴더가 사라졌거나 옮겨 나갔다 — 사건 이름은 더는 base 아래가 아니다. 지운 폴더의 마지막 사건일 수 있어 삭제 예정 경로의 직접 출몰만 본다
      if (c && c.w === w) unwatch(bk); else { try { w.close(); } catch {} }
      if (f != null && !absF) { const k = key(rel2(base, f)); for (const [mk, rel] of missing) if (k === mk || k.startsWith(mk + '/')) { hit(rel); break; } }
      poll(); return;
    }
  }
  if (f == null) { poll(); return; }
  const r = rel2(base, f);
  check(r, type);
  const k = key(r);
  if (mode === 'perdir' && type === 'rename' && k !== '.') {
    unwatch(k); // r2 A1: 사라졌거나 바뀐 폴더와 그 하위의 낡은 감시를 닫는다
    const st = lst(r);
    if (st && st.isDirectory() && !skipDir(r)) attach(r);
  }
  poll();
}
const IN = { MOVED_FROM: 0x40, MOVED_TO: 0x80, CREATE: 0x100, DELETE: 0x200, DELETE_SELF: 0x400, MOVE_SELF: 0x800, IGNORED: 0x8000, ISDIR: 0x40000000 };
const onKernel = (e) => {
  if (e.t === 'overflow') { lost(); return; }
  if (e.t !== 'ev') return;
  const r = e.rel; const k = key(r); const m = e.mask;
  if (e.self) { if ((m & (IN.DELETE_SELF | IN.MOVE_SELF | IN.IGNORED)) && guard.has(k)) hit(guard.get(k).rel); poll(); return; }
  check(r, m & (IN.CREATE | IN.MOVED_TO | IN.MOVED_FROM | IN.DELETE) ? 'rename' : 'change');
  const up = k !== '.' ? upOf.get(k) : null;
  if (up && (m & (IN.MOVED_TO | IN.CREATE))) {
    const st = lst(r);
    // r2 GA3: 폴더가 아닌 것 — 링크일 때만 적중(일반 파일 gen은 삭제 예정 경로를 품을 수 없다. 만들자마자 지워 lstat이 없어도 통과)
    if (!(m & IN.ISDIR)) { if (e.lnk || (st && st.isSymbolicLink())) return hit(up); }
    // r2 GA2: 사본 밖 · 지켜보지 않던 곳에서 옮겨 온 폴더나 감시를 못 붙인 폴더는 안을 볼 수 없었다. 지켜보던 폴더의 이동은 바뀐 경로로 이어지는 하위 사건에 맡긴다
    else if (m & IN.MOVED_TO) { if (!e.trackedMove || e.add !== 'ok') return hit(up); }
    // GA4·CA2: IN_CREATE는 빈 폴더 생성 — 감시기가 그 자리에서 감시를 붙였다. 못 붙였으면(ENOENT 포함) 안을 볼 수 없었으므로 적중(CA3)
    else if (e.add !== 'ok') return hit(up);
  }
  poll();
};
const finishSetup = () => { booting = false; setInterval(poll, 5); poll(); fs.writeFileSync(readyFile, 'READY'); process.stdout.write('READY\n'); };
const startPerDir = () => {
  mode = 'perdir';
  attach('.');
  for (const rel of required) if (!watched.has(key(rel))) attach(rel);
  for (const rel of interest.values()) if (isDir(rel) && !watched.has(key(rel))) attach(rel);
  finishSetup();
};
const startKernel = () => {
  mode = 'kernel';
  let phase = 'starting'; let buf = '';
  // r2 CA2: 커널 감시기를 쓸 수 없으면(python3 없음 · inotify 없음 · READY 전 종료) 폴더별 감시로 조용히 내려가지 않고 시험하지 않는다
  const unavailable = () => { if (phase !== 'starting') return; phase = 'failed'; fail('linux_inotify_unavailable'); };
  let py;
  try { py = spawn('python3', ['-I', '-c', cfg.py, dir, JSON.stringify({ interest: [...interest.values()], required, failWatch: !!cfg.failWatch, lagMs: cfg.lagMs || 0, watchedFile: cfg.watchedFile || null })], { stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return unavailable(); }
  py.on('error', () => (phase === 'starting' ? unavailable() : fail('inotify_helper_error')));
  py.on('close', (code) => { if (phase === 'kernel') fail('inotify_helper_exit_' + code); else unavailable(); }); // stdout을 다 읽은 뒤에 온다
  py.stdout.setEncoding('utf8').on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1); let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.t === 'ready' && phase === 'starting') { phase = 'kernel'; finishSetup(); }
      else if (e.t === 'fail') fail(e.err);
      else if (e.t === 'unavailable') unavailable();
      else if (phase === 'kernel') onKernel(e);
    }
  });
};
if (cfg.mode === 'perdir') startPerDir();
else if (process.platform === 'linux') { if (cfg.py) startKernel(); else fail('linux_inotify_unavailable'); }
else if (!win && process.platform !== 'darwin') startPerDir();
else {
  let rw = null;
  try { rw = fs.watch(dir, { recursive: true }, (type, f) => seen('.', type, f)); }
  catch (e) { if (e.code !== 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM') fail(e); mode = 'perdir'; }
  if (mode === 'perdir') startPerDir();
  else { rw.on('error', () => { lost(); poll(); }); note('**'); finishSetup(); }
}`;
/**
 * 사본 밖(형제 파일)에 적중 · 준비 파일을 두어 시험이 지우거나 위조할 수 없게 한다. 준비될 때까지 동기로 기다리고, 못 띄우거나 감시 등록에 실패하면 시험하지 않는다(Fail-Closed).
 * missing: 삭제 예정 상대 경로, guard: 지킬 폴더 상대 경로 → 'dev:ino'. opts.failWatch는 시험용 감시 등록 실패 주입이다(닫히는 쪽으로만 작동).
 * opts.lagMs는 시험 전용 사건 처리 지연(닫히는 쪽으로만 작동), opts.mode === 'perdir'은 시험 전용으로 fs.watch 폴더별 감시를 어느 OS에서든 그대로 돌려 본다.
 * r2 GA6: opts.watchedFile을 주면 감시를 붙인 상대 경로를 그 파일에 한 줄씩 적는다(루트 재귀 감시는 '**') — 시험이 고정 대기 대신 부착을 확인한다.
 * finish(): 늦게 닿는 파일 통지를 위해 120ms 기다린 뒤 감시를 끝내고 적중 경로(없으면 null)를 돌려준다.
 */
function startMissingWatcher(execDir, missing, guard = {}, opts = {}) {
  const hitFile = `${execDir}.loop-watch-hit.json`; const readyFile = `${execDir}.loop-watch-ready`; const errFile = `${hitFile}.err`;
  for (const f of [hitFile, readyFile, errFile]) fs.rmSync(f, { force: true });
  if (opts.watchedFile) fs.rmSync(opts.watchedFile, { force: true });
  const env = { ...process.env }; delete env.NODE_OPTIONS;
  const cfg = JSON.stringify({ missing, guard, ...(opts.failWatch ? { failWatch: true } : {}), ...(opts.mode === 'perdir' ? { mode: 'perdir' } : {}), ...(opts.lagMs ? { lagMs: Number(opts.lagMs) } : {}), ...(opts.watchedFile ? { watchedFile: path.resolve(String(opts.watchedFile)) } : {}), ...(process.platform === 'linux' ? { py: INOTIFY_WATCH_PY } : {}) });
  const child = spawn(process.execPath, ['-e', MISSING_WATCH_SCRIPT, execDir, hitFile, readyFile, cfg], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true, env });
  child.unref();
  const deadline = Date.now() + 5000;
  const alive = () => { try { process.kill(child.pid, 0); return true; } catch { return false; } };
  while (!fs.existsSync(readyFile) && !fs.existsSync(errFile) && Date.now() < deadline) sleepSync(10);
  let stopped = false;
  const stop = () => {
    if (stopped) return; stopped = true;
    try { child.kill(); } catch { /* 이미 끝남 */ }
    for (const end = Date.now() + 2000; Date.now() < end && alive(); sleepSync(10));
    fs.rmSync(readyFile, { force: true });
  };
  if (!fs.existsSync(readyFile) || fs.existsSync(errFile)) {
    let error = null; try { error = fs.readFileSync(errFile, 'utf8').slice(0, 200); } catch { /* 없음 */ }
    stop(); fs.rmSync(errFile, { force: true }); fs.rmSync(hitFile, { force: true });
    throw new LoopExit(EXIT.SCOPE, 'missing_watch_unavailable', { execDir: path.basename(execDir), missing: missing.slice(0, 20), guard: Object.keys(guard).slice(0, 20), error });
  }
  const finish = () => {
    sleepSync(120);
    const died = !alive(); // 감시가 시험 중에 죽었으면 사건 수집을 보증할 수 없다
    stop();
    let rel = null; try { rel = JSON.parse(fs.readFileSync(hitFile, 'utf8')).rel; } catch { /* 적중 없음 */ }
    fs.rmSync(hitFile, { force: true });
    if (!rel && died) throw new LoopExit(EXIT.SCOPE, 'missing_watch_unavailable', { execDir: path.basename(execDir), missing: missing.slice(0, 20), reason: 'watcher_died' });
    return rel;
  };
  return { finish, stop };
}

function labelLowIntegrity(dir, level = '(OI)(CI)L') {
  if (process.platform !== 'win32') return;
  const r = spawnSync(sys32('icacls.exe'), [dir, '/setintegritylevel', level], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (r.status !== 0) throw new LoopExit(EXIT.SCOPE, 'low_il_label_failed', { dir, error: String(r.stderr || r.stdout).trim().slice(0, 300) });
}

// ───────────────────────── WAL 반입 ─────────────────────────

/** GB8: 디렉터리 fsync 미지원만 넘기고 실제 동기화 실패는 던진다. */
function fsyncDir(dir) {
  if (process.platform === 'win32') return;
  const unsupported = (e) => ['EINVAL', 'EBADF', 'EISDIR', 'EPERM'].includes(e.code);
  let fd;
  try { fd = fs.openSync(dir, 'r'); } catch (e) { if (unsupported(e)) return; throw e; }
  try { fs.fsyncSync(fd); } catch (e) { if (!unsupported(e)) throw e; } finally { fs.closeSync(fd); }
}

function walAppend(walDir, rec) {
  const file = path.join(walDir, 'wal.jsonl');
  const fd = fs.openSync(file, 'a');
  try {
    fs.writeSync(fd, `${JSON.stringify({ ...rec, at: new Date().toISOString() })}\n`);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}

function writeJsonSync(file, data) {
  const fd = fs.openSync(file, 'w');
  try { fs.writeSync(fd, JSON.stringify(data, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

const RUN_WAL_STATES = new Set(['COMMITTED', 'COMMITTED_PRESERVED', 'ROLLED_BACK']);
const KNOWN_WAL_STATES = new Set([...RUN_WAL_STATES, 'NEW_INTENT', 'NEW_LINKED', 'STEP1_ISOLATING', 'STEP2_ISOLATED', 'STEP2B_LINKING', 'STEP3_LINKED', 'STEP3_DELETED', 'Q_ISOLATING', 'RB_ISOLATING', 'RB_ISOLATED', 'RB_APPLYING', 'RB_RESTORED']);
/** GA10·GA35: 상태별 필수 칸(비어 있지 않은 문자열)과 RB_RESTORED가 적을 수 있는 동작. */
const WAL_REQUIRED = Object.freeze({ NEW_LINKED: ['fileId', 'postImportHash'], STEP3_LINKED: ['fileId', 'postImportHash'], STEP2_ISOLATED: ['oldHash', 'oldFileId'], RB_ISOLATED: ['hash', 'fileId'], RB_RESTORED: ['action'] });
const RB_ACTIONS = new Set(['removed_new', 'restored_original', 'untouched', 'already_restored', 'preserved_user_edit', 'preserved_external', 'preserved_user_delete',
  'preserved_backup', 'preserved_possible_user_delete', 'preserved_post_restore_delete']);
/** GB10·GA10·GA35: 손상 줄·상태별 필수 칸이 빠진 줄·모르는 RB_RESTORED 동작이 있으면 null. */
function readWal(walDir) {
  const file = path.join(walDir, 'wal.jsonl');
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    let r;
    try { r = JSON.parse(l); } catch { return null; }
    if (!r || typeof r !== 'object' || Array.isArray(r) || !KNOWN_WAL_STATES.has(r.state) || (!RUN_WAL_STATES.has(r.state) && !(Number.isInteger(r.idx) && r.idx >= 0))) return null;
    if ((WAL_REQUIRED[r.state] || []).some((k) => typeof r[k] !== 'string' || !r[k])) return null;
    if (r.state === 'RB_RESTORED' && !RB_ACTIONS.has(r.action)) return null;
    out.push(r);
  }
  return out;
}

class SimulatedCrash extends Error { constructor(at) { super(`simulated crash after ${at}`); this.code = 'SIMULATED_CRASH'; } }

function walDirFor(repoRoot, runId) { return path.join(repoRoot, LOOP_DIR, `wal-${runId}`); }

const RUN_ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
function samePath(a, b) {
  const x = path.resolve(a); const y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/** GE2: 저장소 루트부터 대상까지의 모든 중간 폴더가 심볼릭 링크·정션이 아닌지 본다. */
function assertNoLinkedAncestors(root, rel) {
  let cur = root;
  for (const seg of normalizeRel(rel).split('/').slice(0, -1)) {
    cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    if (st.isSymbolicLink()) throw new LoopExit(EXIT.SCOPE, 'linked_ancestor', { rel, at: path.relative(root, cur).replace(/\\/g, '/') });
  }
}

function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

/**
 * GE8: WAL 폴더 안 배타 잠금(wal.lock, wx). 보유 프로세스가 죽은 낡은 잠금만 원자 이동으로 회수하고,
 * 옮긴 내용이 판정한 내용과 다르면(그 사이 다른 회수자가 새로 잡았으면) 되돌려 놓고 물러난다.
 * GA59: 잡으면 { path, token }을 돌려주고, 해제는 파일의 token이 내 것일 때만 지운다.
 * GF10·GF11: 폴더를 막 만든 쪽과 그 폴더를 발견한 쪽이 겹쳐도, 이 잠금 파일을 만든 하나만 폴더의 주인이다(폴더가 사라졌으면 null).
 * @returns {{path:string, token:string}|null} 못 잡으면 null
 */
function acquireWalLock(walDir, name = 'wal.lock') {
  const lock = path.join(walDir, name);
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = crypto.randomBytes(8).toString('hex');
    try {
      const fd = fs.openSync(lock, 'wx');
      try { fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now(), token })); } finally { fs.closeSync(fd); }
      return { path: lock, token };
    } catch (e) { if (e.code === 'ENOENT') return null; if (e.code !== 'EEXIST') throw e; }
    let raw = '';
    try { raw = fs.readFileSync(lock, 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    let pid = null;
    try { pid = JSON.parse(raw).pid; } catch { pid = null; }
    const young = (p, ms) => { try { return Date.now() - fs.statSync(p).mtimeMs < ms; } catch { return false; } };
    if (Number.isInteger(pid) ? pidAlive(pid) : young(lock, 10_000)) return null;
    if (!fs.existsSync(walDir)) return null;
    const reap = require('./lib/OS잠금.js').OS잠금(`${lock}.reap.sqlite`, { 기다림ms: 2000 });
    if (reap.busy) return null;
    try {
      let again = null;
      try { again = fs.readFileSync(lock, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (again === null) continue;
      if (again !== raw) return null;
      const grave = `${lock}.stale-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
      try { fs.renameSync(lock, grave); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      let got = null;
      try { got = fs.readFileSync(grave, 'utf8'); } catch { got = null; }
      if (got !== raw) { try { fs.linkSync(grave, lock); } catch { /* 이미 새 잠금이 있다 */ } fs.rmSync(grave, { force: true }); return null; }
      fs.rmSync(grave, { force: true });
    } finally { reap.풀기(); }
  }
  return null;
}
function releaseWalLock(lock) {
  if (!lock || typeof lock !== 'object') return;
  try {
    let cur = null;
    try { cur = JSON.parse(fs.readFileSync(lock.path, 'utf8')).token; } catch { return; } // 없거나 깨졌으면 내 것이 아니다
    if (cur === lock.token) fs.rmSync(lock.path, { force: true });
  } catch { /* 폴더째 지워졌을 수 있다 */ }
}

/** GA54: 저장소 루트부터 대상 부모까지 폴더의 파일 ID 사슬. */
function ancestorChain(root, rel) {
  const out = [{ rel: '', id: fileIdOf(root) }];
  let cur = '';
  for (const seg of normalizeRel(rel).split('/').slice(0, -1)) {
    cur = cur ? `${cur}/${seg}` : seg;
    out.push({ rel: cur, id: fileIdOf(path.join(root, cur)) });
  }
  return out;
}
/** GA54: 링크 상위 폴더가 없고, 기록한 폴더 사슬이 그대로인가(중간 정션·폴더 바꿔치기 TOCTOU 차단). */
function ancestorsStable(root, m) {
  try { assertNoLinkedAncestors(root, m.rel); } catch { return false; }
  if (!Array.isArray(m.ancestors)) return true;
  return m.ancestors.every((a) => fileIdOf(path.join(root, a.rel)) === a.id);
}

/** WAL 폴더에 남은 작업 흔적(잠금 파일 밖) — 비어 있지 않으면 아무도 함부로 걷지 않는다. */
const walRemnants = (dir) => fs.readdirSync(dir).filter((n) => !n.startsWith('wal.lock'));
/** GA56·GF14: 격리한 원본(old-*)에 늦게 쓰인 사용자 편집. missingOk면 이미 걷힌 백업은 넘긴다. */
const statSig = (p) => { const s = fs.lstatSync(p, { bigint: true }); return `${s.nlink}:${s.ctimeNs}:${s.mtimeNs}:${s.size}`; };
const lateEdits = (entries, missingOk = false) => entries.filter((m) => {
  if (m.op === 'CREATE') return false;
  const h = hashOrNull(m.stageOldPath);
  if (h === null) return !missingOk;
  return h !== m.baseStartHash || (m.oldSig && statSig(m.stageOldPath) !== m.oldSig); // GB7: 열린 fd의 지연 쓰기·링크 추가
}).map((m) => m.rel);

/**
 * 6단계 WAL 반입.
 * @param {object} o
 * @param {string} o.repoRoot
 * @param {string} o.runId
 * @param {{rel:string, op:'CREATE'|'MODIFY'|'DELETE', baseStartHash:string|null, sourcePath?:string}[]} o.entries
 * @param {string} [o.__testCrashAfter] 예: 'NEW_LINKED:0' — 그 WAL 기록 직후 프로세스 사망을 흉내 낸다.
 * @returns {{code:number, walDir:string, imported?:string[], reason?:string, recovery?:object}}
 */
function commitWithWal({ repoRoot, runId = newRunId(), entries = [], __testCrashAfter, __testBeforeCommitted, __testAfterCommitted, platform = process.platform } = {}) {
  const root = path.resolve(repoRoot);
  if (!RUN_ID_RE.test(String(runId))) throw new LoopExit(EXIT.ARG, 'bad_run_id', { runId });
  const walDir = walDirFor(root, runId);
  // GF13: 원본이나 WAL 폴더를 건드리기 전에 항목 형식을 모두 본다
  for (const e of entries) {
    const bad = !['CREATE', 'MODIFY', 'DELETE'].includes(e && e.op) ? 'op'
      : e.op !== 'CREATE' && !/^[0-9a-f]{64}$/i.test(String(e.baseStartHash ?? '')) ? 'baseStartHash'
        : e.op !== 'DELETE' && !(typeof e.sourcePath === 'string' && fs.statSync(e.sourcePath, { throwIfNoEntry: false })?.isFile()) ? 'sourcePath'
          : e.op !== 'DELETE' && !/^[0-9a-f]{64}$/i.test(String(e.sourceHash ?? '')) ? 'sourceHash' : null; // GA5·GA25: 동결 해시 없는 반입은 받지 않는다
    if (bad) throw new LoopExit(EXIT.ARG, 'bad_entry', { rel: e && e.rel, field: bad });
  }
  assertNoLinkedAncestors(root, `${path.relative(root, walDir)}/x`);
  fs.mkdirSync(path.dirname(walDir), { recursive: true });
  // GE9·GF10: 남아 있는 WAL은 재사용하지 않는다(먼저 --복구). 폴더를 지우고 다시 만들지 않고, 잠금을 잡은 하나가 빈 폴더를 이어 쓴다(GA15)
  try { fs.mkdirSync(walDir, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const lock = acquireWalLock(walDir); // GE8
  if (!lock) return { code: EXIT.CONFLICT, walDir, reason: 'wal_exists' };
  if (walRemnants(walDir).length) { releaseWalLock(lock); return { code: EXIT.CONFLICT, walDir, reason: 'wal_exists' }; }
  // GF8: 반입본을 쓰기 전에 WAL 폴더를 현재 사용자 단독으로 잠근다
  const walDacl = protectRunDir(walDir, platform);
  if (!['ok', 'skipped'].includes(walDacl.status)) {
    fs.rmSync(walDir, { recursive: true, force: true });
    return { code: EXIT.CONFLICT, walDir, reason: 'wal_dir_dacl_failed', detail: walDacl };
  }
  let committedAndRemoved = false;

  // GA55: walVersion 2 — STEP2B_LINKING이 있는 판(STEP2_ISOLATED는 확실히 링크 전)
  const manifest = { runId, repoRoot: root, platform, walVersion: 2, createdAt: new Date().toISOString(), entries: [] };
  try { entries.forEach((e, i) => {
    const rel = normalizeRel(e.rel);
    if (!isSafeRel(rel)) throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel });
    if (isSanctuaryPath(rel)) throw new LoopExit(EXIT.ARG, 'sanctuary_path', { rel, rule: sanctuaryMatch(rel) });
    assertNoLinkedAncestors(root, rel); // GE2
    const target = path.join(root, rel);
    const stagedNewPath = e.op === 'DELETE' ? null : path.join(walDir, `new-${i}`);
    if (stagedNewPath) {
      fs.copyFileSync(e.sourcePath, stagedNewPath);
      // GA16: 후보의 실행 비트를 지킨다(동결본은 쓰기 비트만 뺐다)
      fs.chmodSync(stagedNewPath, ((Number.isInteger(e.mode) ? e.mode : fs.statSync(e.sourcePath).mode) | 0o200) & 0o7777);
      const fd = fs.openSync(stagedNewPath, 'r+'); fs.fsyncSync(fd); fs.closeSync(fd);
      if (sha256File(stagedNewPath) !== String(e.sourceHash).toLowerCase()) throw new LoopExit(EXIT.SCOPE, 'targets_modified_after_freeze', { rel, stage: 'wal' });
    }
    manifest.entries.push({
      idx: i, rel, op: e.op, target, baseStartHash: e.baseStartHash ?? null, execBits: stagedNewPath ? fs.statSync(stagedNewPath).mode & 0o111 : 0,
      stagedNewPath, stagedNewHash: stagedNewPath ? sha256File(stagedNewPath) : null, stagedNewFileId: stagedNewPath ? fileIdOf(stagedNewPath) : null,
      stageOldPath: path.join(walDir, `old-${i}`), rollbackStagePath: path.join(walDir, `rb-${i}`), quarantinePath: path.join(walDir, `q-${i}`),
    });
  }); } catch (err) {
    // 원본은 아직 건드리지 않았다 — 같은 runId로 다시 시도할 수 있게 WAL 폴더를 걷는다
    fs.rmSync(walDir, { recursive: true, force: true });
    throw err;
  }
  writeJsonSync(path.join(walDir, 'manifest.json'), manifest);
  fsyncDir(walDir);

  const crashCheck = (state, idx) => { if (__testCrashAfter && __testCrashAfter === `${state}:${idx}`) throw new SimulatedCrash(`${state}:${idx}`); };
  const record = (idx, state, extra = {}) => { walAppend(walDir, { idx, state, ...extra }); crashCheck(state, idx); };
  // GA54: 실제 격리·링크 직전마다 상위 폴더 사슬(파일 ID)이 준비 때 그대로인지 다시 본다
  const assertStable = (m) => { if (!ancestorsStable(root, m)) throw new LoopExit(EXIT.CONFLICT, 'ancestor_changed', { rel: m.rel }); };
  // GA18: POSIX 백업 자리는 대상 이동·COMMITTED 기록 전에 고유 이름으로 먼저 잡는다(같은 runId 재실행도 겹치지 않는다)
  const keep = platform !== 'win32' && manifest.entries.some((m) => m.op !== 'CREATE');
  let retainedBackupDir;
  if (keep) {
    try { retainedBackupDir = fs.mkdtempSync(path.join(root, LOOP_DIR, `posix-backup-${runId}-`)); fs.chmodSync(retainedBackupDir, 0o700); }
    catch (err) { releaseWalLock(lock); fs.rmSync(walDir, { recursive: true, force: true }); throw err; }
  }

  try {
    // 같은 볼륨 확인 (EXDEV 원천 제거) + 상위 폴더 사슬 기록(GA54)
    const walDev = fs.statSync(walDir).dev;
    for (const m of manifest.entries) {
      fs.mkdirSync(path.dirname(m.target), { recursive: true });
      if (fs.statSync(path.dirname(m.target)).dev !== walDev) throw new LoopExit(EXIT.CONFLICT, 'cross_volume', { rel: m.rel });
      assertNoLinkedAncestors(root, m.rel);
      m.ancestors = ancestorChain(root, m.rel);
    }
    writeJsonSync(path.join(walDir, 'manifest.json'), manifest);

    for (const m of manifest.entries) {
      if (m.op === 'CREATE') {
        if (platform === 'win32') {
          // GE6: 목적지 폴더에 빈 탐침 파일을 만들어 그 상속 DACL을 반입본에 보호 상태로 먼저 입힌 뒤에야 목적지에 노출한다
          const probe = path.join(path.dirname(m.target), `.synk-wal-dacl-${runId}-${m.idx}`);
          fs.writeFileSync(probe, '', { flag: 'wx' });
          let pr;
          try { pr = isolateFile({ path: probe, dest: path.join(walDir, `probe-${m.idx}`), daclTo: m.stagedNewPath }, platform); }
          finally { fs.rmSync(probe, { force: true }); }
          if (pr.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `dacl_preapply_${pr.status}`, { rel: m.rel, pr });
        }
        assertStable(m);
        record(m.idx, 'NEW_INTENT');
        try { fs.linkSync(m.stagedNewPath, m.target); }
        catch (err) { if (err.code === 'EEXIST') throw new LoopExit(EXIT.CONFLICT, 'create_conflict_exists', { rel: m.rel }); throw err; }
        crashCheck('NEW_LINK_MADE', m.idx);
        // GC28·GA57: 목적지 부모 기준 상속 DACL로 다시 계산하되, 경로가 아직 내 반입본(같은 파일 ID)일 때만 손댄다
        const inh = applyInheritedDacl(m.target, '', platform, m.stagedNewFileId);
        if (inh.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `dacl_inherit_${inh.status}`, { rel: m.rel, inh });
        // GF7: 목적지를 다시 읽으면 직후의 사용자 원자 저장 파일을 내 것으로 적을 수 있다 — 하드링크 원본의 ID를 적는다
        record(m.idx, 'NEW_LINKED', { fileId: fileIdOf(m.stagedNewPath), postImportHash: m.stagedNewHash });
        continue;
      }
      assertStable(m);
      record(m.idx, 'STEP1_ISOLATING');
      const iso = isolateFile({ path: m.target, dest: m.stageOldPath, expectHash: m.baseStartHash, daclTo: m.op === 'MODIFY' ? m.stagedNewPath : '', execBits: m.execBits }, platform);
      if (iso.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `isolate_${iso.status}`, { rel: m.rel, iso });
      m.oldSig = statSig(m.stageOldPath);
      record(m.idx, 'STEP2_ISOLATED', { oldHash: iso.hash, oldFileId: iso.fileId, srcProtected: iso.srcProtected !== false });
      if (m.op === 'MODIFY') {
        assertStable(m);
        record(m.idx, 'STEP2B_LINKING'); // GE3: 이 기록 뒤 A가 없으면 링크 전 사망인지 사용자 삭제인지 가를 수 없다 — 복구는 원본을 되살리지 않고 보존한다
        try { fs.linkSync(m.stagedNewPath, m.target); }
        catch (err) { if (err.code === 'EEXIST') throw new LoopExit(EXIT.CONFLICT, 'modify_conflict_recreated', { rel: m.rel }); throw err; }
        crashCheck('MODIFY_LINK_MADE', m.idx);
        // GC27: 원본이 부모 권한 상속 상태였으면 보호 DACL을 남기지 않고 상속 상태로 승계한다
        if (iso.srcProtected === false) {
          const inh = applyInheritedDacl(m.target, iso.srcSddl, platform, m.stagedNewFileId);
          if (inh.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `dacl_inherit_${inh.status}`, { rel: m.rel, inh });
        }
        record(m.idx, 'STEP3_LINKED', { fileId: fileIdOf(m.stagedNewPath), postImportHash: m.stagedNewHash });
      } else {
        record(m.idx, 'STEP3_DELETED');
      }
    }
    if (typeof __testBeforeCommitted === 'function') __testBeforeCommitted({ walDir, manifest });
    // GF15: 완료를 기록하기 전에 목적지 폴더의 이름 변경부터 디스크에 내린다
    for (const dir of new Set(manifest.entries.map((m) => path.dirname(m.target)))) fsyncDir(dir);
    // GA56·GF14: 미리 열어 둔 쓰기 핸들로 old-* inode에 늦게 쓴 사용자 편집이 있으면 WAL 폴더를 지우지 않고 보존한다(완료 기록 앞뒤로 본다)
    const preserveLate = () => {
      const late = lateEdits(manifest.entries);
      if (!late.length) return null;
      if (retainedBackupDir) try { fs.rmdirSync(retainedBackupDir); } catch { /* 비어 있지 않으면 남긴다 */ }
      walAppend(walDir, { state: 'COMMITTED_PRESERVED', files: late });
      return { code: EXIT.CONFLICT, walDir, reason: 'late_in_place_edit_preserved', files: late, imported: manifest.entries.map((m) => m.rel) };
    };
    const before = preserveLate();
    if (before) return before;
    walAppend(walDir, { state: 'COMMITTED' });
    if (typeof __testAfterCommitted === 'function') __testAfterCommitted({ walDir, manifest });
    const afterwards = preserveLate();
    if (afterwards) return afterwards;
    if (keep) {
      fs.copyFileSync(path.join(walDir, 'manifest.json'), path.join(retainedBackupDir, 'manifest.json'));
      for (const m of manifest.entries) if (m.op !== 'CREATE') fs.renameSync(m.stageOldPath, path.join(retainedBackupDir, `old-${m.idx}`));
      fsyncDir(retainedBackupDir);
    }
    fs.rmSync(walDir, { recursive: true, force: true });
    committedAndRemoved = true; // GA59: 잠금도 폴더와 함께 사라졌다 — 같은 경로에 새로 생긴 남의 잠금을 지우지 않는다
    return { code: EXIT.PASS, walDir, imported: manifest.entries.map((m) => m.rel), retainedBackupDir };
  } catch (err) {
    if (retainedBackupDir) try { fs.rmdirSync(retainedBackupDir); } catch { /* 비어 있지 않으면 남긴다 */ }
    if (err instanceof SimulatedCrash) { releaseWalLock(lock); throw err; } // 시험용 사망: 보유 프로세스가 죽은 것과 같게 잠금을 놓는다
    const recovery = recoverOrRollbackWal({ walDir, platform, __lockHeld: true });
    const reason = err instanceof LoopExit ? err.reason : `error:${err.message}`;
    return { code: EXIT.CONFLICT, walDir, reason, detail: err.detail, recovery };
  } finally {
    if (!committedAndRemoved) releaseWalLock(lock);
  }
}

/**
 * 마지막 확정 WAL 단계로 결정론 역순 롤백·크래시 복구 (설계서 6-2절 3번).
 * 반입 뒤 사용자가 고치거나 지운 파일은 절대 옛 백업으로 덮거나 되살리지 않는다.
 * @returns {{code:number, items:object[], walDir:string}}
 */
function recoverOrRollbackWal({ walDir, repoRoot, runId, platform = process.platform, __lockHeld = false } = {}) {
  const dir = path.resolve(walDir || walDirFor(path.resolve(repoRoot), runId));
  // GF5: 잠금을 만들거나 지우기 전에, 정본 자리 <repoRoot>/.tmp/워커검수루프/wal-<runId>(링크 아님)인지부터 본다
  const base = repoRoot ? path.resolve(repoRoot) : path.resolve(dir, '..', '..', '..');
  const id = path.basename(dir).replace(/^wal-/, '');
  let canonicalDir = RUN_ID_RE.test(id) && samePath(dir, walDirFor(base, id));
  if (canonicalDir) { try { assertNoLinkedAncestors(base, `${path.relative(base, dir)}/x`); } catch { canonicalDir = false; } }
  if (!canonicalDir) return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_repo_mismatch' };
  const manifestFile = path.join(dir, 'manifest.json');
  if (!fs.existsSync(manifestFile)) {
    if (!fs.existsSync(dir)) return { code: EXIT.PASS, walDir: dir, items: [], note: 'no_wal' };
    // GA15: 흔적이 없는 미착수 폴더만 잠금을 잡고 걷어 낸다. GF22: 매니페스트 없이 기록·백업·반입본이 남았으면 손상이다 — 지우지 않고 알린다
    const lk = __lockHeld ? null : acquireWalLock(dir);
    if (!__lockHeld && !lk) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'wal_locked' };
    const files = walRemnants(dir);
    if (files.length) { releaseWalLock(lk); return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'corrupt_wal_missing_manifest', files }; }
    fs.rmSync(dir, { recursive: true, force: true });
    return { code: EXIT.PASS, walDir: dir, items: [], note: 'empty_wal_removed' };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  // GE11: 대상은 매니페스트의 절대 경로가 아니라 지금 고른 저장소 기준으로 다시 계산·검증한다
  const root = repoRoot ? path.resolve(repoRoot) : path.resolve(String(manifest.repoRoot || ''));
  if (!manifest.repoRoot || !samePath(manifest.repoRoot, root) || !RUN_ID_RE.test(String(manifest.runId)) || !samePath(dir, walDirFor(root, manifest.runId))) {
    return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_repo_mismatch' };
  }
  for (const m of manifest.entries || []) {
    const rel = normalizeRel(m.rel);
    if (!Number.isInteger(m.idx) || m.idx < 0 || !isSafeRel(rel) || isSanctuaryPath(rel) || !samePath(String(m.target || ''), path.join(root, rel))) {
      return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_target_rejected', rel: m.rel };
    }
    m.target = path.join(root, rel); // GF12: 링크된 상위 폴더는 recoverLocked가 항목별로 막는다(나머지 항목은 끝까지 복원)
    m.stageOldPath = path.join(dir, `old-${m.idx}`);
    m.rollbackStagePath = path.join(dir, `rb-${m.idx}`);
    m.quarantinePath = path.join(dir, `q-${m.idx}`); // GA7: 결정론적 격리 경로
    if (m.stagedNewPath) m.stagedNewPath = path.join(dir, `new-${m.idx}`);
  }
  const lock = __lockHeld ? null : acquireWalLock(dir); // GE8
  if (!__lockHeld && !lock) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'wal_locked' };
  try { return recoverLocked(dir, manifest, platform, root); } finally { releaseWalLock(lock); }
}

function recoverLocked(dir, manifest, platform, root = manifest.repoRoot) {
  const records = readWal(dir);
  if (!records) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'corrupt_wal_entry' }; // GB10
  // GA56: 늦은 제자리 편집을 보존한 채 끝난 반입 — old-* 등 보존본을 지우지 않는다
  const preserved = records.find((r) => r.state === 'COMMITTED_PRESERVED');
  if (preserved) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'late_edit_preserved', files: preserved.files || [] };
  if (records.some((r) => r.state === 'COMMITTED')) {
    const late = lateEdits(manifest.entries, true); // GF14
    if (late.length) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'late_edit_preserved', files: late };
    fs.rmSync(dir, { recursive: true, force: true });
    return { code: EXIT.PASS, walDir: dir, items: [], note: 'already_committed' };
  }
  const rolledBack = records.some((r) => r.state === 'ROLLED_BACK');
  const last = new Map();
  const linked = new Map();
  for (const r of records) {
    if (typeof r.idx !== 'number') continue;
    last.set(r.idx, r);
    if (r.state === 'NEW_LINKED' || r.state === 'STEP3_LINKED') linked.set(r.idx, r);
  }
  const items = [];
  let conflict = false;
  const entries = [...manifest.entries].sort((a, b) => b.idx - a.idx);
  for (const m of entries) {
    const rec = last.get(m.idx);
    const item = { idx: m.idx, rel: m.rel, lastState: rec ? rec.state : null };
    try {
      const A = m.target;
      const settled = (action) => { fsyncDir(path.dirname(A)); fsyncDir(dir); walAppend(dir, { idx: m.idx, state: 'RB_RESTORED', action, synced: true }); };
      const link = linked.get(m.idx);
      const restoreOriginal = () => {
        if (m.op === 'CREATE') { if (fs.existsSync(m.rollbackStagePath)) fs.unlinkSync(m.rollbackStagePath); return 'removed_new'; }
        if (hashOrNull(m.stageOldPath) !== (m.baseStartHash || hashOrNull(m.stageOldPath))) throw new Error('backup_hash_mismatch');
        walAppend(dir, { idx: m.idx, state: 'RB_APPLYING', from: rec ? rec.state : null });
        fs.linkSync(m.stageOldPath, A);
        return 'restored_original';
      };
      /** rb-* 격리본 기준 판정: 반입본 그대로면 원본 복원, 바뀌었으면 사용자 편집본을 제자리로(GC26). */
      const settleFromRollbackStage = (linkRec) => {
        const h = hashOrNull(m.rollbackStagePath);
        const id = fileIdOf(m.rollbackStagePath);
        if (linkRec && h === linkRec.postImportHash && id === linkRec.fileId) {
          if (fs.existsSync(A)) { conflict = true; return 'preserved_external'; }
          return restoreOriginal();
        }
        if (!fs.existsSync(A)) { fs.linkSync(m.rollbackStagePath, A); conflict = true; return 'preserved_user_edit'; }
        conflict = true;
        return 'preserved_external';
      };
      /** 반입본 되돌리기: rb-*로 옮기기 전에 RB_ISOLATING을 먼저 남긴다(GC26). */
      const rollbackLinked = (linkRec) => {
        walAppend(dir, { idx: m.idx, state: 'RB_ISOLATING' });
        const iso = isolateFile({ path: A, dest: m.rollbackStagePath }, platform);
        if (iso.status === 'enoent') { conflict = true; return 'preserved_user_delete'; }
        if (iso.status !== 'ok') { conflict = true; return `blocked_${iso.status}`; }
        walAppend(dir, { idx: m.idx, state: 'RB_ISOLATED', hash: iso.hash, fileId: iso.fileId });
        return settleFromRollbackStage(linkRec);
      };
      /**
       * GE4: 내 반입본 제거 — 경로명 unlink 대신 쓰기 배제 핸들로 해시를 다시 확인하며 WAL 폴더로 격리 이동한 뒤,
       * 옮긴 것이 정말 반입본(같은 파일 ID)일 때만 지운다. 그 사이 원자 저장으로 바뀐 사용자 파일은 지우지 않는다.
       * @returns {'removed'|string} 'removed' 또는 보존·차단 동작 이름
       */
      let state = rec ? rec.state : null;
      const removeOwnLink = () => {
        // GA7: 격리 경로는 항목마다 고정(q-<idx>)이고, 옮기기 전에 Q_ISOLATING을 먼저 남긴다 — 옮긴 직후 죽어도 다음 복구가 q를 찾는다
        const q = m.quarantinePath || path.join(dir, `q-${m.idx}`);
        walAppend(dir, { idx: m.idx, state: 'Q_ISOLATING', from: state });
        const iso = isolateFile({ path: A, dest: q, expectHash: m.stagedNewHash }, platform);
        if (iso.status === 'hash_mismatch') return 'preserved_user_edit';
        if (iso.status === 'enoent') return 'preserved_user_delete';
        if (iso.status !== 'ok') return `blocked_${iso.status}`;
        if (fileIdOf(q) !== fileIdOf(m.stagedNewPath)) {
          try { fs.linkSync(q, A); fs.unlinkSync(q); } catch { /* A 자리에 새 파일이 있으면 q를 남겨 둔다 */ }
          return 'preserved_external';
        }
        fs.unlinkSync(q);
        return 'removed';
      };
      /** A가 내가 방금 링크한 반입본(파일 ID·해시 모두 일치)인가. ID만 같고 해시가 다르면 제자리 편집이다. */
      const ownLinkState = () => {
        if (!m.stagedNewPath) return 'none';
        const aId = fileIdOf(A);
        if (!aId) return 'absent';
        if (aId !== fileIdOf(m.stagedNewPath)) return 'foreign';
        return hashOrNull(A) === m.stagedNewHash ? 'own' : 'edited';
      };
      if (!rec) {
        const s = m.op === 'CREATE' ? ownLinkState() : 'none';
        if (s === 'own') { const rr = removeOwnLink(); item.action = rr === 'removed' ? 'removed_orphan_link' : rr; conflict ||= rr !== 'removed'; }
        else if (fs.existsSync(m.stageOldPath)) { item.action = 'preserved_orphan_backup'; conflict = true; }
        else if (m.op !== 'CREATE' && !fs.existsSync(A)) { item.action = 'missing_original_and_backup'; conflict = true; }
        else item.action = 'untouched';
        items.push(item); continue;
      }
      // GA54: 상위 폴더 사슬이 반입 준비 때와 다르면(중간 폴더·정션 바꿔치기) 아무것도 옮기지 않고 막는다
      if (!ancestorsStable(root, m)) { item.action = 'blocked_ancestor_changed'; conflict = true; items.push(item); continue; }
      // GA7: 고정 격리 경로 q-<idx>가 남아 있으면 격리 이동 직후 사망이다 — 내 반입본이면 지우고 마무리, 아니면 사용자 파일을 제자리로
      const q = m.quarantinePath || path.join(dir, `q-${m.idx}`);
      let qExists = false;
      try { fs.lstatSync(q); qExists = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (qExists) {
        const own = !!m.stagedNewPath && fileIdOf(q) === fileIdOf(m.stagedNewPath) && hashOrNull(q) === m.stagedNewHash;
        if (own) {
          fs.unlinkSync(q);
          if (fs.existsSync(A)) { item.action = 'preserved_external'; conflict = true; }
          else item.action = m.op === 'CREATE' ? 'removed_new' : restoreOriginal();
        } else if (!fs.existsSync(A)) {
          fs.linkSync(q, A); fs.unlinkSync(q);
          item.action = m.op === 'CREATE' ? 'preserved_external' : 'preserved_user_edit';
          conflict = true;
        } else { item.action = 'preserved_external'; item.quarantine = q; conflict = true; }
        settled(item.action);
        items.push(item);
        continue;
      }
      if (state === 'Q_ISOLATING') state = rec.from || (m.op === 'CREATE' ? 'NEW_INTENT' : 'STEP2_ISOLATED');
      switch (state) {
        case 'NEW_INTENT': {
          // GC24: 하드링크(같은 파일 ID)이고 해시까지 반입본과 같을 때만 지운다.
          // 같은 ID라도 제자리 편집으로 해시가 바뀌었으면 사용자 편집본으로 보존한다. 별개 파일은 외부 작업물로 보존.
          const s = ownLinkState();
          if (s === 'own') { const rr = removeOwnLink(); if (rr === 'removed') item.action = 'removed_new'; else { item.action = rr; conflict = true; } }
          else if (s === 'edited') { item.action = 'preserved_user_edit'; conflict = true; }
          else if (s === 'foreign') { item.action = 'preserved_external'; conflict = true; }
          else item.action = 'untouched';
          break;
        }
        case 'STEP1_ISOLATING': {
          // 격리 이동 전(또는 이동 직후 STEP2 기록 전) 사망
          const oldHere = fs.existsSync(m.stageOldPath);
          if (!fs.existsSync(A) && oldHere && hashOrNull(m.stageOldPath) === m.baseStartHash) {
            fs.linkSync(m.stageOldPath, A); item.action = 'restored_original';
          } else if (oldHere) { // GB11
            if (!fs.existsSync(A)) { fs.linkSync(m.stageOldPath, A); item.action = 'preserved_user_edit'; } else { item.action = 'preserved_backup'; item.backup = m.stageOldPath; }
            conflict = true;
          } else item.action = 'untouched';
          break;
        }
        case 'STEP2_ISOLATED':
        case 'STEP2B_LINKING':
        case 'STEP3_DELETED': {
          if (!fs.existsSync(A)) {
            // GE3: STEP2B_LINKING 뒤 A가 없으면 사용자가 반입본을 지웠을 수 있다 — 옛 파일을 되살리지 않고 old-* 백업을 남겨 보존한다
            // GA55: walVersion 2 이전 판의 STEP2_ISOLATED는 링크 뒤일 수도 있다 — STEP2B_LINKING과 같이 보존한다
            const legacy = state === 'STEP2_ISOLATED' && m.op === 'MODIFY' && !(Number(manifest.walVersion) >= 2);
            if (state === 'STEP2B_LINKING' || legacy) { item.action = 'preserved_possible_user_delete'; item.backup = m.stageOldPath; conflict = true; }
            else item.action = restoreOriginal();
            break;
          }
          // GC25: 링크 직후 STEP3_LINKED 기록 전에 죽었다면 A는 내가 링크한 반입본이다 → 역순 롤백을 끝낸다
          const s = state !== 'STEP3_DELETED' ? ownLinkState() : 'none';
          if (s === 'own') { const rr = removeOwnLink(); if (rr === 'removed') item.action = restoreOriginal(); else { item.action = rr; conflict = true; } }
          else if (s === 'edited') { item.action = 'preserved_user_edit'; conflict = true; }
          else { item.action = 'preserved_external'; conflict = true; }
          break;
        }
        case 'NEW_LINKED':
        case 'STEP3_LINKED': {
          item.action = rollbackLinked(rec);
          break;
        }
        case 'RB_ISOLATING': {
          // GC26: rb-*가 이미 있으면 격리 이동은 끝났다 — A가 없어도 사용자 삭제가 아니다. rb-* 기준으로 마무리한다.
          if (fs.existsSync(m.rollbackStagePath)) item.action = settleFromRollbackStage(link);
          else if (link) item.action = rollbackLinked(link);
          else { item.action = 'unknown_state'; conflict = true; }
          break;
        }
        case 'RB_ISOLATED': {
          if (fs.existsSync(m.rollbackStagePath)) item.action = settleFromRollbackStage(link || rec);
          else item.action = 'already_restored';
          break;
        }
        case 'RB_APPLYING': {
          if (fs.existsSync(A) && fileIdOf(A) === fileIdOf(m.stageOldPath)) item.action = 'restored_original';
          else if (!fs.existsSync(A) && fs.existsSync(m.stageOldPath)) item.action = restoreOriginal(); else { item.action = 'preserved_external'; conflict = true; }
          break;
        }
        case 'RB_RESTORED': {
          // GB9
          item.previous = rec.action;
          item.action = 'already_restored';
          if (rolledBack) { /* 끝난 롤백 뒤의 사용자 삭제·생성은 건드리지 않는다 */ } else if (rec.action === 'restored_original' && !fs.existsSync(A)) {
            // GA7·GA23: 복원 뒤 사라진 파일은 synced 표시와 관계없이 사용자 삭제일 수 있다 — 백업을 되살리지 않고 보존한 채 충돌로 알린다
            item.action = fs.existsSync(m.stageOldPath) ? 'preserved_post_restore_delete' : 'restore_missing'; item.backup = m.stageOldPath;
          } else if (/^removed/.test(rec.action || '') && ownLinkState() === 'own') {
            const rr = removeOwnLink(); item.action = rr === 'removed' ? rec.action : rr;
            if (!/^(?:blocked_|unknown_)/.test(item.action)) settled(item.action); // GA8·GA24·GA34: 다시 지운 이름을 디스크에 내린 뒤에야 ROLLED_BACK을 적는다
          }
          if (/preserved|missing|blocked/.test(`${rec.action} ${item.action}`)) conflict = true;
          break;
        }
        default:
          item.action = 'unknown_state';
          conflict = true;
      }
      if (rec.state !== 'RB_RESTORED' && !/^(?:blocked_|unknown_)/.test(item.action)) settled(item.action);
    } catch (err) {
      item.action = 'error';
      item.error = err.message;
      conflict = true;
    }
    items.push(item);
  }
  walAppend(dir, { state: 'ROLLED_BACK', conflict });
  return { code: conflict ? EXIT.CONFLICT : EXIT.PASS, walDir: dir, items };
}

// ───────────────────────── 폐루프 ─────────────────────────

function copyInto(srcRoot, dstRoot, rels) {
  for (const rel of rels) {
    const src = path.join(srcRoot, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dstRoot, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(src, dst, { recursive: true, filter: (s) => !/[\\/](?:node_modules|\.git)(?:[\\/]|$)/.test(s.slice(srcRoot.length)) });
    setFileModes(dst);
  }
}
function setFileModes(root, mode) {
  const st = fs.lstatSync(root);
  const files = st.isFile() ? [root] : st.isDirectory() ? fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)) : [];
  for (const p of files) fs.chmodSync(p, typeof mode === 'function' ? mode(fs.statSync(p).mode) : mode ?? ((fs.statSync(p).mode | 0o200) & 0o7777));
}

/**
 * GC20: 원본 파일을 한 번만 읽어 그 바이트를 모든 사본(작업·기준)에 쓰고, 같은 바이트로 시작 해시를 잰다.
 * 복사와 해시 사이 틈에 사용자가 원본을 고쳐도 기준 해시는 워커가 받은 내용 그대로라 반입 때 충돌로 잡힌다.
 * 원본의 심볼릭 링크·특수 파일은 조용히 빼지 않고 범위 이탈로 멈춘다.
 * @returns {Map<string,string>} rel → sha256
 */
function copyWithBaseHashes(srcRoot, dstRoots, rels) {
  const hashes = new Map();
  const copyFile = (rel, mode) => {
    const buf = fs.readFileSync(path.join(srcRoot, rel));
    for (const d of dstRoots) {
      const dst = path.join(d, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
      fs.writeFileSync(dst, buf, { mode: mode & 0o777 });
      if (process.platform !== 'win32') fs.chmodSync(dst, mode & 0o777); // GE7: 원본보다 넓게 읽히지 않게
    }
    hashes.set(rel.normalize('NFC'), crypto.createHash('sha256').update(buf).digest('hex'));
  };
  const walk = (rel) => {
    let st;
    try { st = fs.lstatSync(path.join(srcRoot, rel)); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (st.isSymbolicLink() || !(st.isFile() || st.isDirectory())) throw new LoopExit(EXIT.SCOPE, 'irregular_source_file', { rel });
    if (st.isFile()) { copyFile(rel, st.mode); return; }
    for (const d of dstRoots) fs.mkdirSync(path.join(d, rel), { recursive: true, mode: 0o700 });
    for (const e of fs.readdirSync(path.join(srcRoot, rel), { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      walk(`${rel}/${e.name}`);
    }
  };
  for (const rel of rels) { assertNoLinkedAncestors(srcRoot, rel); walk(rel); } // GE2
  return hashes;
}

/**
 * GA6: 동결 복사 — 각 파일을 한 번만 읽어 그 바이트로 사본을 쓰고 같은 바이트의 해시와 사본 권한을 함께 적는다(listFiles와 같은 범위,
 * node_modules·.git은 계획 밖이라 그대로 복사, 맨 위 .synk-tmp는 뺀다). 반입 계획은 이 맵과 기준 맵만으로 만든다(디스크를 다시 돌지 않는다).
 * @returns {Map<string,{hash:string, mode:number}>}
 */
function freezeSnapshot(fromDir, toDir, mode) {
  fs.rmSync(toDir, { recursive: true, force: true });
  fs.mkdirSync(toDir, { recursive: true, mode: 0o700 });
  const out = new Map();
  const go = (rel) => {
    for (const e of fs.readdirSync(path.join(fromDir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name; const src = path.join(fromDir, r); const dst = path.join(toDir, r);
      if (!rel && e.name === '.synk-tmp') continue;
      if (e.name === 'node_modules' || e.name === '.git') { fs.cpSync(src, dst, { recursive: true }); setFileModes(dst, mode); continue; }
      if (e.isSymbolicLink() || !(e.isDirectory() || e.isFile())) throw new LoopExit(EXIT.SCOPE, 'irregular_file', { rel: r.normalize('NFC'), root: fromDir, type: e.isSymbolicLink() ? 'symlink' : 'special' });
      if (e.isDirectory()) { fs.mkdirSync(dst, { mode: 0o700 }); go(r); continue; }
      const srcMode = fs.lstatSync(src).mode; const buf = fs.readFileSync(src);
      fs.writeFileSync(dst, buf, { flag: 'wx' });
      fs.chmodSync(dst, typeof mode === 'function' ? mode(srcMode) : srcMode & 0o7777);
      out.set(r.normalize('NFC'), { hash: crypto.createHash('sha256').update(buf).digest('hex'), mode: fs.statSync(dst).mode & 0o777 });
    }
  };
  go('');
  return out;
}
/** GA6: 기준 맵(rel → 해시)과 동결 맵(rel → {hash, mode})만으로 CREATE·MODIFY·DELETE를 확정한다. DELETE는 기준에 있고 동결본에 없는 것만. */
function planFrozenChanges(baseMap, frozenMap) {
  const out = [];
  for (const rel of new Set([...baseMap.keys(), ...frozenMap.keys()])) {
    const b = baseMap.get(rel); const f = frozenMap.get(rel);
    if (f && b !== undefined) { if (f.hash !== b) out.push({ rel, op: 'MODIFY', sourceHash: f.hash, mode: f.mode }); } else if (f) out.push({ rel, op: 'CREATE', sourceHash: f.hash, mode: f.mode }); else out.push({ rel, op: 'DELETE' });
  }
  return Object.freeze(out.sort((x, y) => x.rel.localeCompare(y.rel)).map((c) => Object.freeze(c)));
}

function snapshot(fromDir, toDir, mode) {
  fs.rmSync(toDir, { recursive: true, force: true });
  fs.mkdirSync(toDir, { recursive: true, mode: 0o700 });
  fs.cpSync(fromDir, toDir, { recursive: true });
  setFileModes(toDir, mode);
}

/** GC19: 등급은 severity · grade · 등급 어느 이름으로 와도 읽는다(대소문자·앞뒤 공백 무시). */
function severityOf(f) {
  if (!f || typeof f !== 'object') return '';
  return String(f.severity ?? f.grade ?? f.등급 ?? '').trim().toUpperCase();
}
/**
 * GA64: 검수 지적 원소 스키마 — 객체이고, 등급이 P0~P3이며, 비어 있지 않은 식별자나 설명이 하나는 있어야 한다.
 */
function validFinding(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return false;
  if (!/^P[0-3]$/i.test(severityOf(f))) return false;
  if (f.newSymbol !== undefined && typeof f.newSymbol !== 'boolean') return false; // GB15
  const strs = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && x.trim());
  if (f.newSymbol === true && !(typeof f.newSymbolReason === 'string' && f.newSymbolReason.trim() && strs(f.allowedNewSymbols))) return false;
  return ['id', 'problem', 'message', 'title', '문제', '지적'].some((k) => typeof f[k] === 'string' && f[k].trim().length > 0);
}

/** GF17: 아는 비코드 종류만 Red-to-Green에서 뺀다. 대소문자·공백을 접고, 모르는 종류(예: "Code", "bug")는 코드 지적으로 본다. */
const NON_CODE_KINDS = new Set(['doc', 'docs', 'documentation', 'copy', 'content', 'design', 'style', '문서', '문구', '디자인']);
const isCodeFinding = (f) => !NON_CODE_KINDS.has(String(f.kind ?? 'code').trim().toLowerCase());

/** GE16: 명시적 종결값만 닫힌 지적이다. 모르는 상태(예: 미해결)는 열린 지적으로 센다. */
const CLOSED_STATUS = new Set(['closed', 'resolved', 'fixed', '반영', '해결']);
function isOpen(f) {
  if (!f || typeof f !== 'object') return false;
  const st = f.status ?? f.상태;
  return st == null || !CLOSED_STATUS.has(String(st).trim().toLowerCase());
}

function countOpen(findings, sev) {
  return (findings || []).filter((f) => isOpen(f) && severityOf(f) === sev).length;
}

/** 열린 지적 가운데 등급을 알 수 없는 것(P0~P3 밖) — 0건으로 셀 수 없으니 수렴을 막는다. */
function countUnknownSeverity(findings) {
  return (findings || []).filter((f) => isOpen(f) && !/^P[0-3]$/.test(severityOf(f))).length;
}

/** GC19: 검수 응답이 스스로 미완결(coverage.complete === false 등)을 밝히면 수렴으로 보지 않는다. */
function reviewIncompleteReason(rv) {
  if (!rv || typeof rv !== 'object') return 'review_missing';
  const cov = rv.coverage ?? rv.범위;
  if (cov && typeof cov === 'object' && (cov.complete === false || cov.완결 === false)) return 'coverage_incomplete';
  if (cov === false) return 'coverage_incomplete';
  if (rv.complete === false || rv.incomplete === true || rv.완결 === false) return 'review_incomplete';
  if (/^(?:incomplete|partial|미완결|부분)$/iu.test(String(rv.status ?? rv.상태 ?? ''))) return 'review_incomplete';
  return null;
}

const GIT_LOCATION_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX'];

/**
 * 워커·검수·시험 자식이 공통으로 받는 git 격리 환경: 사본 바로 위 폴더를 천장으로 두고(위로 올라가 원본 저장소를 찾지 못함),
 * 부모(예: git 훅)에서 물려받은 GIT_DIR 같은 위치 변수는 지운다.
 */
function applyGitIsolation(env, treeRoot) {
  for (const k of GIT_LOCATION_VARS) delete env[k];
  env.GIT_CEILING_DIRECTORIES = path.dirname(path.resolve(treeRoot));
  return env;
}

/**
 * GC22: 작업 사본을 독립 git 저장소 경계로 만든다 — 워커가 rev-parse --show-toplevel을 불러도 원본 저장소를 얻지 못한다.
 * GF1: 받은 파일을 모두 첫 커밋으로 남겨, 기존 파일의 수정이 검수의 git diff에 그대로 보이게 한다.
 */
function sealGitBoundary(workDir) {
  const env = applyGitIsolation({ ...process.env, GIT_TERMINAL_PROMPT: '0' }, workDir);
  for (const args of [['init', '-q', workDir], ['config', 'core.autocrlf', 'false'], ['add', '-A', '-f'],
    ['-c', 'user.name=synk-loop', '-c', 'user.email=loop@synk.local', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=.git/no-hooks', 'commit', '-q', '--allow-empty', '-m', 'base']]) {
    const r = spawnSync('git', args, { cwd: workDir, env, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
    if (r.status !== 0) throw new LoopExit(EXIT.WORKER, 'isolation_git_init_failed', { args: args[0], error: String(r.stderr || (r.error && r.error.message) || '').trim().slice(0, 400) });
  }
}

function runShell(command, { cwd, env, input }) {
  return new Promise((resolve) => {
    const child = require('node:child_process').spawn(command, { cwd, env, shell: true, windowsHide: true });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ status: null, stdout: out, stderr: `${err}${e.message}` }));
    child.on('close', (status) => resolve({ status, stdout: out, stderr: [3221225794, -1073741502].includes(status) ? `${err}\n0xC0000142: Low-IL DLL init failed (no shell fallback)` : err }));
    if (input) child.stdin.end(input); else child.stdin.end();
  });
}

/**
 * GA1·GA29: 내가 만든 폴더만 지운다 — 파일 시스템 루트부터 dir까지 어느 조각도 링크·정션이 아니고, dir의 파일 ID가 만든 순간과 같고,
 * 소유 표식(tokenFile)의 토큰이 내 것일 때만. 삭제는 검증한 디렉터리 핸들에 묶어서만 한다(Windows: 브리지 RemoveTree — 핸들 상대 열기 + 핸들 삭제 표시,
 * GA1·GA8·GA11: POSIX는 확인한 객체에 삭제를 묶을 수 없어(이름 기준 unlinkat·rmdir) 아무것도 지우지 않고 폴더를 남긴다). 핸들에 묶을 수 없으면 경로 문자열로 지우지 않는다.
 * @returns {'removed'|'preserved'}
 */
function safeCleanupOwnedDir(dir, expected, token, tokenFile = 'run-owner.json', { bridgeCacheRoot } = {}) {
  const abs = path.resolve(dir);
  const lst = (p) => { try { return fs.lstatSync(p, { bigint: true }); } catch { return null; } };
  const same = (a, b) => !!a && !!b && a.dev === b.dev && a.ino === b.ino;
  for (let cur = abs; ; cur = path.dirname(cur)) {
    const st = lst(cur);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return 'preserved';
    if (path.dirname(cur) === cur) break;
  }
  if (!expected || !same(lst(abs), expected) || !token) return 'preserved';
  try {
    if (process.platform === 'win32') {
      const [r] = win32Isolate([{ op: 'rmtree', path: abs, expectFileId: `${expected.dev}:${expected.ino}`, tokenFile, token }], bridgeCacheRoot);
      return r && r.status === 'removed' ? 'removed' : 'preserved';
    }
    return 'preserved'; // GA1·GA8·GA11: POSIX는 실행 폴더와 내부 항목을 그대로 보존한다
  } catch { return 'preserved'; }
}

/**
 * @param {object} o
 * @param {string} o.repoRoot
 * @param {string[]} o.allowedPaths 워커가 고칠 수 있는 경로(파일·폴더)
 * @param {string[]} [o.testPaths] 시험 경로(새 [ID] 회귀 시험 허용)
 * @param {string[]} [o.contextPaths] 격리 사본에 함께 복사할 읽기 문맥(반입 대상 아님)
 * @param {Function} o.runWorker async ({workDir, round, findings, prompt, env}) => {ok:boolean}
 * @param {Function} o.runReview async ({workDir, round}) => {findings:object[]}
 */
async function runWorkerReviewLoop(o = {}) {
  const repoRoot = path.resolve(o.repoRoot || process.cwd());
  const ctx = { repoRoot, stopFilePath: o.stopFilePath, onCheckpoint: o.onCheckpoint };
  const runId = o.runId || newRunId();
  if (!RUN_ID_RE.test(String(runId))) return { code: EXIT.ARG, reason: 'bad_run_id', runId, log: [] }; // GE10
  const log = [];
  const runDir = path.join(repoRoot, LOOP_DIR, `run-${runId}`);
  let sessionDir = null;
  const result = (code, reason, extra = {}) => ({ code, reason, runId, runDir, sessionDir, log, ...extra });
  let runLock = null;
  try {
    checkStop('entry', ctx);

    const allowed = (o.allowedPaths || []).map(normalizeRel).map((s) => s.replace(/\/+$/, ''));
    const testPaths = (o.testPaths || []).map(normalizeRel).map((s) => s.replace(/\/+$/, ''));
    const contextPaths = (o.contextPaths || []).map(normalizeRel).map((s) => s.replace(/\/+$/, ''));
    if (!allowed.length) throw new LoopExit(EXIT.ARG, 'missing_allowed_paths');
    if (typeof o.runWorker !== 'function' || typeof o.runReview !== 'function') throw new LoopExit(EXIT.ARG, 'missing_worker_or_review');
    for (const p of [...allowed, ...testPaths, ...contextPaths]) if (!isSafeRel(p)) throw new LoopExit(EXIT.ARG, 'unsafe_path', { path: p });
    const sanct = [...allowed, ...testPaths].find(isSanctuaryPath);
    if (sanct) throw new LoopExit(EXIT.ARG, 'sanctuary_path', { path: sanct, rule: sanctuaryMatch(sanct) });

    const maxRounds = Number.isInteger(o.maxRounds) && o.maxRounds > 0 ? o.maxRounds : 3;
    const p1Threshold = Number.isInteger(o.p1Threshold) && o.p1Threshold > 0 ? o.p1Threshold : 1;
    const maxPatchLines = Number.isInteger(o.maxPatchLines) && o.maxPatchLines > 0 ? o.maxPatchLines : 600;
    const maxChangedFiles = Number.isInteger(o.maxChangedFiles) && o.maxChangedFiles > 0 ? o.maxChangedFiles : 25;

    // GA3·GA20·GA22·GA26·GA32: Win32 브리지(저무결성 도우미 포함)는 워커·검수·시험 자식이 하나도 돌기 전에 준비한다
    const bridgeRoot = o.bridgeCacheRoot || DEFAULT_BRIDGE_ROOT;
    const lowil = o.lowIntegrity === false ? null : lowIntegrityHelper(bridgeRoot);
    const posix = o.lowIntegrity === false ? null : posixReadonlyHelper();
    // GA60: 같은 runId의 WAL이 남아 있으면 사본을 건드리지 않고 멈춘다(먼저 --복구)
    if (fs.existsSync(walDirFor(repoRoot, runId))) throw new LoopExit(EXIT.CONFLICT, 'wal_exists', { walDir: walDirFor(repoRoot, runId) });
    // GA60: 살아 있는 같은 runId 실행의 작업본은 밀지 않는다
    // GF11: 폴더를 원자적으로 만들고(또는 남은 폴더를 찾고) 잠금을 잡은 하나만 남은 내용을 치운다
    // GB1: 링크·정션이거나 정본 자리 밖인 run 폴더는 지우지 않고 멈춘다
    const runRel = path.relative(repoRoot, runDir).replace(/\\/g, '/');
    const assertRunDir = () => {
      try {
        assertNoLinkedAncestors(repoRoot, `${runRel}/x`);
        const real = fs.realpathSync.native(runDir);
        if (fs.lstatSync(runDir).isSymbolicLink() || !samePath(real, path.join(fs.realpathSync.native(repoRoot), runRel))) throw new Error('moved');
      } catch (e) { if (e.code === 'ENOENT') return; throw new LoopExit(EXIT.SCOPE, 'run_dir_is_symlink', { runDir }); }
    };
    assertRunDir();
    fs.mkdirSync(path.dirname(runDir), { recursive: true });
    const OWNER = '.synk-run-owner.json'; const ownerMark = { schema: 'synk-loop-rundir/v1', repoRoot, runId: String(runId) }; let createdFresh = true;
    try { fs.mkdirSync(runDir, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; createdFresh = false; }
    assertRunDir();
    const runStat = fs.lstatSync(runDir, { bigint: true }); const runToken = crypto.randomBytes(16).toString('hex');
    const realRunDir = path.join(fs.realpathSync.native(repoRoot), runRel);
    if (!createdFresh) {
      let owner = null;
      try { if (fs.lstatSync(path.join(runDir, OWNER)).isFile()) owner = JSON.parse(fs.readFileSync(path.join(runDir, OWNER), 'utf8')); } catch { }
      if (!owner || owner.schema !== ownerMark.schema || !samePath(String(owner.repoRoot || ''), repoRoot) || owner.runId !== ownerMark.runId) throw new LoopExit(EXIT.CONFLICT, 'foreign_run_dir_exists', { runDir });
    }
    runLock = acquireWalLock(runDir, 'run.lock');
    if (!runLock) throw new LoopExit(EXIT.CONFLICT, 'run_in_progress', { runDir });
    if (createdFresh) writeJsonSync(path.join(runDir, OWNER), { ...ownerMark, ownerToken: runToken });
    const cleanupRunDir = () => (createdFresh ? safeCleanupOwnedDir(realRunDir, runStat, runToken, OWNER, { bridgeCacheRoot: bridgeRoot }) : 'preserved');
    const runDacl = protectRunDir(runDir); // GA58
    if (runDacl.status !== 'skipped') log.push({ step: 'run_dir_dacl', status: runDacl.status, sid: runDacl.sid, error: runDacl.error });
    if (runDacl.status !== 'ok' && runDacl.status !== 'skipped') {
      // GA58: 사본 폴더를 현재 사용자 단독으로 잠그지 못하면 넓은 권한으로 원본을 복사하지 않는다(Fail-Closed)
      cleanupRunDir();
      throw new LoopExit(EXIT.SCOPE, 'run_dir_dacl_failed', runDacl);
    }
    // GA1·GA29: run 폴더에 남은 항목은 지우지 않는다. 이번 실행은 그 아래 새 고유 폴더에서만 일하고, 만든 순간의 파일 ID와 소유 토큰을 메모리에 고정한다
    sessionDir = fs.mkdtempSync(path.join(realRunDir, 'exec-'));
    const sessionStat = fs.lstatSync(sessionDir, { bigint: true }); const sessionToken = crypto.randomBytes(16).toString('hex');
    if (sessionStat.isSymbolicLink() || !sessionStat.isDirectory()) throw new LoopExit(EXIT.SCOPE, 'run_dir_is_symlink', { runDir: sessionDir });
    fs.writeFileSync(path.join(sessionDir, 'run-owner.json'), JSON.stringify({ runId, ownerToken: sessionToken }), { flag: 'wx', mode: 0o600 });
    const cleanupRun = () => { if (safeCleanupOwnedDir(sessionDir, sessionStat, sessionToken, 'run-owner.json', { bridgeCacheRoot: bridgeRoot }) === 'removed') cleanupRunDir(); };
    // 격리 사본 + 기준 스냅샷 + 시작 해시(같은 바이트에서 — GC20)
    const workDir = path.join(sessionDir, 'work');
    const baseDir = path.join(sessionDir, 'base');
    const frozenDir = path.join(sessionDir, 'frozen');
    fs.mkdirSync(workDir, { recursive: true, mode: 0o700 }); // GE7
    fs.mkdirSync(baseDir, { recursive: true, mode: 0o700 });
    const targetScopes = [...new Set([...allowed, ...testPaths])];
    // GA53: 허용·시험 범위 원본 지문(rel → sha256) — 복사 직전에 찍는다
    const initialTargetHashes = targetStateMap(repoRoot, targetScopes);
    const baseStart = copyWithBaseHashes(repoRoot, [workDir, baseDir], [...new Set([...allowed, ...testPaths, ...contextPaths])]);
    sealGitBoundary(workDir); // GC22
    const gitBase = path.join(sessionDir, 'git-base'); // 워커가 커밋해도 검수의 git diff가 시작 내용과 대조되게 검수 전에 되돌린다(GF1)
    fs.cpSync(path.join(workDir, '.git'), gitBase, { recursive: true });
    const initialSanctuary = sanctuaryStateMap(repoRoot);
    const initialDirty = repoDirtyMap(repoRoot);
    // GA53·GB2: 단계 중 원본 변경(외부 셸 포함)은 13. 성역은 git 없이도 해시로 본다
    const checkRepoUntouched = (stage, round) => {
      const files = diffStateMaps(initialTargetHashes, targetStateMap(repoRoot, targetScopes));
      if (files.length) throw new LoopExit(EXIT.SCOPE, 'original_repo_modified', { stage, round, files: files.slice(0, 50) });
      const sanct = diffStateMaps(initialSanctuary, sanctuaryStateMap(repoRoot));
      if (sanct.length) throw new LoopExit(EXIT.SCOPE, 'sanctuary_modified_outside_guard', { stage, round, files: sanct.slice(0, 50) });
      const dirty = initialDirty && repoDirtyMap(repoRoot);
      const outside = dirty ? diffStateMaps(initialDirty, dirty) : [];
      if (outside.length) log.push({ step: 'outside_changes_notice', stage, round, files: outside.slice(0, 50) });
    };
    const allowKeys = Array.isArray(o.allowedEnvKeys) ? o.allowedEnvKeys.filter((k) => typeof k === 'string') : [];
    const guardCtx = { repoRoot, workDir, bridgeRoot, lowil, posix, allowKeys };
    labelLowIntegrity(workDir);
    // GA66: 검수자가 줄 수 있는 시험 범위 — 지정된 시험 경로, 없으면 시작 시점의 기존 시험 파일
    // GF16: --대상 아래에 (새로) 생긴 실행 시험 파일도 시험 범위이고 매 회차 돌린다
    const allowedTests = (dir) => listFiles(dir).filter((rel) => RUNNABLE_TEST.test(rel) && allowed.some((a) => within(rel, a)));
    const testScopes = (dir) => [...(testPaths.length ? testPaths : listFiles(baseDir).filter(isTestFile)), ...allowedTests(dir)];
    // GE14: 시험 약화 기준선 — 시작 시험 + 앞 회차에서 추가되어 통과한 시험
    const testBaseDir = path.join(sessionDir, 'testbase');
    snapshot(baseDir, testBaseDir);

    const readonlyNm = path.resolve(o.readonlyNm || path.join(repoRoot, LOOP_DIR, '_nm_readonly'));
    const { buildSafeNodeOptions } = require(CJS_RESOLVER);
    const envFor = (dir) => applyGitIsolation({ ...pickEnv({
        SYNK_LOOP_WORKTREE_ROOT: dir, SYNK_LOOP_READONLY_NM: readonlyNm, SYNK_LOOP_RUN_ID: runId, SYNK_LOOP_PROTECT_ROOT: repoRoot, SYNK_LOOP_ALLOW_WRITE: dir,
        SYNK_LOOP_PROTECT_BRIDGE: bridgeRoot, ...(lowil ? { SYNK_LOOP_LOWIL_HELPER: lowil } : {}), ...(posix ? { SYNK_LOOP_POSIX_HELPER: posix } : {}), SYNK_LOOP_ENV_ALLOW: allowKeys.join(','),
      }, allowKeys), NODE_OPTIONS: buildSafeNodeOptions({ existingNodeOptions: `${process.env.NODE_OPTIONS || ''} ${GUARD_IMPORT}`.trim(), cjsResolverPath: CJS_RESOLVER, esmResolverPath: ESM_RESOLVER }) }, dir);
    const workerEnv = envFor(workDir);
    const loopKeysOf = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => /^SYNK_LOOP_/i.test(k)));
    const fullSuiteOf = (dir) => [...new Set([...listFiles(dir).filter((rel) => testPaths.some((t) => within(rel, t)) && isRunnableTest(rel, testPaths)), ...allowedTests(dir)])];
    const inTargets = (rel) => [...allowed, ...testPaths, ...contextPaths].some((p) => within(rel, p));
    let frozenHashes = null; let frozenChanges = null; const hashTree = () => new Map(listFiles(frozenDir).map((rel) => [rel, sha256File(path.join(frozenDir, rel))]));
    const verifyFrozen = (stage, round) => { const bad = diffStateMaps(frozenHashes, hashTree()); if (bad.length) throw new LoopExit(EXIT.SCOPE, 'targets_modified_after_freeze', { round, stage, files: bad }); };

    let prompt = String(o.prompt || '');
    if (prompt && o.injectMemory !== false) {
      const { injectWorkerMemory } = require('./lib/워커기억주입.js');
      const inj = await injectWorkerMemory({ prompt, command: o.memoryCommand || '', files: allowed });
      prompt = inj.prompt;
      log.push({ step: 'memory', injected: inj.injected, elapsedMs: inj.elapsedMs, timedOut: !!inj.timedOut });
    }

    let openFindings = [];
    let converged = false;
    let lastCounts = null;
    for (let round = 1; round <= maxRounds; round++) {
      checkStop(round === 1 ? 'before_worker' : 'before_refix', ctx);
      const preFixSnap = path.join(sessionDir, `pre-${round}`);
      snapshot(workDir, preFixSnap);

      let wr;
      // GA6·GA53: 인프로세스 워커가 원본(runDir 밖)에 쓰려 하면 쓰기 전에 막고 범위 이탈(13)로 멈춘다
      try { wr = await runGuarded({ ...guardCtx, loopEnv: loopKeysOf(workerEnv) }, 'worker', round, () => o.runWorker({ workDir, round, findings: openFindings, prompt, env: workerEnv })); }
      catch (e) { if (e instanceof LoopExit) throw e; throw new LoopExit(EXIT.WORKER, 'worker_threw', { round, error: e.message }); }
      if (!wr || wr.ok === false) throw new LoopExit(EXIT.WORKER, 'worker_failed', { round, detail: wr && wr.detail });
      checkRepoUntouched('worker', round);

      // 반입 후보 경계 검사
      const changed = diffTrees(baseDir, workDir);
      const sanctHit = changed.find((c) => isSanctuaryPath(c.rel));
      if (sanctHit) throw new LoopExit(EXIT.ARG, 'sanctuary_touched', { rel: sanctHit.rel, rule: sanctuaryMatch(sanctHit.rel) });
      const outOfScope = changed.filter((c) => !allowed.some((a) => within(c.rel, a)) && !testPaths.some((t) => within(c.rel, t)));
      if (outOfScope.length) throw new LoopExit(EXIT.SCOPE, 'out_of_scope', { files: outOfScope.map((c) => c.rel) });
      const testRels = listFiles(testBaseDir).filter((rel) => isTestFile(rel) || testPaths.some((t) => within(rel, t)));
      const weakened = analyzeTestWeakening(testBaseDir, workDir, testRels);
      if (weakened.length) throw new LoopExit(EXIT.WEAKENED, 'tests_weakened', { problems: weakened });
      const totalLines = changed.reduce((s, c) => s + c.lines, 0);
      if (changed.length > maxChangedFiles || totalLines > maxPatchLines) {
        throw new LoopExit(EXIT.BLOAT, 'patch_bloat', { files: changed.length, lines: totalLines, maxChangedFiles, maxPatchLines });
      }

      // GA16: 쓰기 비트만 빼고 실행 비트는 지켜 동결한다
      // GA6: 동결 지문과 반입 계획(CREATE·MODIFY·DELETE)은 동결 복사 때 한 번 읽은 바이트와 시작 지문(baseStart)에서만 만든다
      const frozenMap = freezeSnapshot(workDir, frozenDir, (m) => (m & 0o777) & ~0o222);
      frozenHashes = new Map([...frozenMap].map(([rel, v]) => [rel, v.hash]));
      frozenChanges = planFrozenChanges(baseStart, frozenMap);
      // GA6·GA36: 시험·검수 호출마다 동결본에서 새 독립 사본을 만들고, 호출 전후 대상 파일 지문과 대상 폴더(생성 뒤 삭제까지 남는 mtime)를 대조한다
      // r6 GA1·GA4: 폴더 시각은 대상 경로 자체가 폴더일 때만(그 폴더와 하위 폴더) 찍는다 — 개별 대상 파일의 상위 폴더는 찍지 않는다.
      // 개별 대상 파일은 sig(ino·ctime·mtime·크기·해시) · 읽기 전용 · SYNK_LOOP_READONLY_RELS로, 삭제 예정 경로는 별도 감시 프로세스로 잡는다
      const dirStamps = (dir, withCtime) => {
        const out = new Map();
        const stamp = (rel) => { let st; try { st = fs.lstatSync(path.join(dir, rel), { bigint: true }); } catch { return null; } if (!st.isDirectory()) return null; out.set(`dir:${rel}`, `${st.ino}:${st.mtimeNs}${withCtime ? `:${st.ctimeNs}` : ''}`); return st; };
        const walk = (rel) => {
          if (!stamp(rel)) return;
          for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') walk(`${rel}/${e.name}`);
        };
        for (const sc of new Set([...allowed, ...testPaths, ...contextPaths])) walk(sc); // 파일이면 stamp가 null이라 아무것도 찍지 않는다
        return out;
      };
      /** r7 GA5: 대상의 있는 상위 폴더(루트 제외)와 폴더 대상 자체의 dev:ino. rels를 주면 그 폴더들만 다시 잰다(없으면 값 없음). */
      const targetDirIds = (dir, rels) => {
        const want = rels || [...new Set([...allowed, ...testPaths, ...contextPaths].flatMap((sc) => { const out = []; for (let p = sc; p && p !== '.'; p = path.posix.dirname(p)) out.push(p); return out; }))];
        const out = new Map();
        for (const rel of want) { try { const st = fs.lstatSync(path.join(dir, rel), { bigint: true }); if (st.isDirectory()) out.set(rel, `${st.dev}:${st.ino}`); } catch { /* 없음 */ } }
        return out;
      };
      let execSeq = 0;
      // GA4: 시험(red·green·tests)도 사본 전체에 대상 밖 산출물을 쓸 수 있고, 검증 대상 범위와 삭제 예정 경로만 쓰기 감시 · 읽기 전용 · 출몰 감시로 지킨다
      const TEST_STAGES = new Set(['red', 'green', 'tests', 'red_to_green']);
      const delRels = () => frozenChanges.filter((c) => c.op === 'DELETE').map((c) => c.rel);
      const guardTargets = (env, d) => ({ ...env, SYNK_LOOP_ALLOW_WRITE: d, SYNK_LOOP_READONLY_RELS: JSON.stringify([...new Set([...allowed, ...testPaths, ...contextPaths, ...delRels()])]) });
      const openExec = (stage, from = frozenDir, ref = frozenHashes) => {
        const execDir = path.join(sessionDir, `exec-${round}-${stage}-${execSeq += 1}`);
        snapshot(from, execDir);
        if (stage === 'review') { fs.rmSync(path.join(execDir, '.git'), { recursive: true, force: true }); fs.cpSync(gitBase, path.join(execDir, '.git'), { recursive: true }); }
        const testStage = TEST_STAGES.has(stage);
        if (testStage) fs.mkdirSync(path.join(execDir, '.synk-tmp'), { recursive: true });
        labelLowIntegrity(execDir); // 이미 있는 하위 폴더 · 파일(검증 대상 포함)은 보통 무결성으로 남는다
        // GA4: 사본 루트 라벨은 하위로 번지므로, 있는 검증 대상만 보통 무결성으로 되돌린다(폴더 대상은 하위까지, 파일 대상은 그 파일만).
        // r6 GA1·GA2: 개별 파일 대상 · 삭제 예정 경로의 상위 폴더는 잠그지 않는다 — 정상 시험이 그 옆에 일회성 산출물을 쓸 수 있고, 삭제 예정 경로 출몰은 감시 프로세스가 잡는다
        if (testStage && process.platform === 'win32') for (const rel of new Set([...allowed, ...testPaths, ...contextPaths])) {
          let st; try { st = fs.lstatSync(path.join(execDir, rel)); } catch { continue; }
          labelLowIntegrity(path.join(execDir, rel), st.isDirectory() ? '(OI)(CI)M' : 'M');
        }
        if (testStage) for (const rel of listFiles(execDir).filter(inTargets)) { const p = path.join(execDir, rel); fs.chmodSync(p, fs.lstatSync(p).mode & 0o7777 & ~0o222); }
        // GA4·r7 GA6: 삭제 예정 경로(와 그 하위)가 시험 중 한 번이라도 생기면 잡는다 — 없는 상위 폴더 생성만으로는 잡지 않는다(감시 프로세스가 새 폴더에 감시를 붙여 안을 본다)
        const missing = new Set(testStage ? delRels().filter((r) => !fs.existsSync(path.join(execDir, r))) : []);
        // r7 GA5: 개별 대상 파일의 있는 상위 폴더와 폴더 대상 자체는 dev:ino를 고정한다(시각은 보지 않아 형제 산출물은 허용) — 시험 전후 대조 + 감시 프로세스의 이름 바뀜 · 삭제 사건
        const guard = testStage ? targetDirIds(execDir) : new Map();
        // r6 GA2: 동기 시험(spawnSync) 중에는 이 프로세스의 감시 콜백이 돌 수 없으므로 별도 Node 감시 프로세스가 지켜보고 사본 밖 파일에 적는다
        // r2 GA6: o.watchLog(시험용)이면 감시를 붙인 경로를 사본 밖 형제 파일 <execDir>.loop-watch-watched에 적는다 — 시험이 고정 대기 대신 부착을 확인한다
        const watch = missing.size || guard.size ? startMissingWatcher(execDir, [...missing], Object.fromEntries(guard), o.watchLog === true ? { watchedFile: `${execDir}.loop-watch-watched` } : {}) : null;
        const sig = (rel) => { const p = path.join(execDir, rel); const s = fs.lstatSync(p, { bigint: true }); return `${s.dev}:${s.ino}:${s.ctimeNs}:${s.mtimeNs}:${s.size}:${sha256File(p)}`; };
        const before = new Map(listFiles(execDir).filter(inTargets).map((rel) => [rel, sig(rel)]));
        const dirsBefore = dirStamps(execDir, testStage);
        const close = () => {
          const appeared = watch ? watch.finish() : null;
          const touched = [...before].filter(([rel, s]) => { try { return sig(rel) !== s; } catch { return true; } }).map(([rel]) => rel);
          const guardAfter = targetDirIds(execDir, [...guard.keys()]);
          const dirs = [...diffStateMaps(dirsBefore, dirStamps(execDir, testStage)).map((k) => k.replace(/^dir:/, '')), ...[...guard].filter(([rel, id]) => guardAfter.get(rel) !== id).map(([rel]) => rel)];
          const byproducts = diffTrees(from, execDir);
          const drift = [...before.keys()].filter((rel) => { try { return sha256File(path.join(execDir, rel)) !== ref.get(rel); } catch { return true; } });
          const files = [...touched, ...drift, ...byproducts.filter((c) => c.op !== 'CREATE' || inTargets(c.rel)).map((c) => c.rel), ...(appeared ? [appeared] : [])];
          // 폴더 변화는 그 아래 남은 파일로 설명되지 않을 때(생성 뒤 삭제 등)만 따로 적는다
          const tampered = [...new Set([...files, ...dirs.filter((d) => !files.some((x) => x.startsWith(`${d}/`)))])].sort().map((x) => x || '.');
          // GA7: Red 사본에서 대상이 바뀌면 그 Red 결과는 쓰지 않는다
          if (tampered.length) throw new LoopExit(EXIT.SCOPE, stage === 'red' ? 'test_mutated_targets' : 'targets_modified_after_freeze', { round, stage, files: tampered });
          if (byproducts.length) log.push({ step: 'byproducts_discarded', round, stage, files: byproducts.map((c) => `${c.op} ${c.rel}`).slice(0, 50) });
          verifyFrozen(stage, round);
          fs.rmSync(execDir, { recursive: true, force: true });
        };
        return { execDir, close, abort: () => { if (watch) watch.stop(); } };
      };
      const inExec = async (stage, fn) => { const x = openExec(stage); let out; try { out = await fn(x.execDir); } catch (e) { x.abort(); throw e; } x.close(); return out; };
      const inExecSync = (stage, fn, from, ref) => { const x = openExec(stage, from, ref); let out; try { out = fn(x.execDir); } catch (e) { x.abort(); throw e; } x.close(); return out; };
      const rebaseEnv = (env, from, to) => Object.fromEntries(Object.entries(env || {}).map(([k, v]) => [k, typeof v === 'string' ? v.split(from).join(to) : v]));

      // 직전 회차의 열린 코드 P0/P1 지적 → [ID]별 Red-to-Green
      const codeFindings = openFindings.filter((f) => isCodeFinding(f) && ['P0', 'P1'].includes(severityOf(f)));
      if (round > 1 && codeFindings.length) {
        const roundChangedTests = diffTrees(preFixSnap, frozenDir).filter((c) => c.op !== 'DELETE' && (isTestFile(c.rel) || testPaths.some((t) => within(c.rel, t)))).map((c) => c.rel);
        const preFixDir = path.join(sessionDir, `r2g-${round}`, 'pre');
        snapshot(preFixSnap, preFixDir);
        copyInto(frozenDir, preFixDir, roundChangedTests); // 새 회귀 시험을 수정 전 코드 위에 얹는다(GA6: 동결본의 바로 그 바이트)
        const preHashes = new Map(listFiles(preFixDir).map((rel) => [rel, sha256File(path.join(preFixDir, rel))]));
        const v = await inExec('red_to_green', (execDir) => verifyRedToGreenForFindings({
          findings: codeFindings, preFixDir, postFixDir: execDir, testFiles: roundChangedTests.filter((rel) => isRunnableTest(rel, testPaths)),
          fullSuiteFiles: fullSuiteOf(execDir), env: envFor(execDir), timeoutMs: o.testTimeoutMs, // GC36·C8
          allowedTestScopes: testScopes(execDir),
          // GA6·GA36·GA7: Red는 수정 전 기준본, Green·전체 시험은 동결본에서 호출마다 새 사본을 만들어 돈다(A3: 저무결성 자식은 사본의 .synk-tmp에 쓴다)
          __runTest: (dir, files, opts) => {
            const [stage, from, ref] = dir === execDir ? ['green', frozenDir, frozenHashes] : dir === preFixDir ? ['red', preFixDir, preHashes] : [null];
            if (!stage) throw new LoopExit(EXIT.SCOPE, 'unexpected_test_dir', { round, dir });
            return inExecSync(stage, (d) => runNodeTest(d, files, { ...opts, env: guardTargets(rebaseEnv(opts.env, dir, d), d) }), from, ref);
          },
        }));
        checkRepoUntouched('red_to_green', round);
        log.push({ step: 'red_to_green', round, results: v.results.map(({ output, ...r }) => r) });
        if (!v.ok) throw new LoopExit(EXIT.R2G, 'red_to_green_failed', { round, results: v.results });
      }

      // GE13·E1: 지정된 시험 경로 전체(+ 앞 회차에서 추가되어 통과한 시험)는 지적 유무와 관계없이 매 회차 돌린다
      const suiteFiles = [...new Set([...fullSuiteOf(frozenDir), ...listFiles(testBaseDir).filter((rel) => isRunnableTest(rel, testPaths) && fs.existsSync(path.join(frozenDir, rel)))])];
      if (suiteFiles.length) {
        const full = await inExec('tests', (execDir) => runNodeTest(execDir, suiteFiles, { env: guardTargets(childEnv(envFor(execDir), execDir, allowKeys), execDir), timeoutMs: o.testTimeoutMs }));
        log.push({ step: 'full_suite', round, files: suiteFiles.length, status: full.status });
        if (full.error != null || full.status !== 0 || full.signal != null) throw new LoopExit(EXIT.R2G, 'full_suite_failed', { round, error: full.error ? String(full.error.code || full.error.message) : undefined, output: full.output.slice(-2000) }); // GA65
      }
      checkRepoUntouched('tests', round);
      for (const c of frozenChanges) {
        // GA62: 새로 만든 시험뿐 아니라 고친 시험(추가한 케이스·단언)도 기준선으로 올려, 다음 회차에 도로 지우면 약화로 잡는다
        if ((c.op === 'CREATE' || c.op === 'MODIFY') && (isTestFile(c.rel) || testPaths.some((t) => within(c.rel, t)))) copyInto(frozenDir, testBaseDir, [c.rel]);
      }

      checkStop('before_review', ctx);
      let rv;
      try { rv = await inExec('review', (execDir) => runGuarded({ ...guardCtx, workDir: execDir, loopEnv: loopKeysOf(envFor(execDir)) }, 'review', round, () => o.runReview({ workDir: execDir, round, env: envFor(execDir) }))); }
      catch (e) { if (e instanceof LoopExit) throw e; throw new LoopExit(EXIT.WORKER, 'review_threw', { round, error: e.message }); }
      const findings = Array.isArray(rv && rv.findings) ? rv.findings : null;
      if (!findings) throw new LoopExit(EXIT.WORKER, 'review_failed', { round });
      const badFinding = findings.findIndex((f) => !validFinding(f));
      if (badFinding >= 0) throw new LoopExit(EXIT.WORKER, 'review_bad_finding', { round, index: badFinding }); // GE16·GA64
      checkRepoUntouched('review', round);
      const incomplete = reviewIncompleteReason(rv);
      if (incomplete) throw new LoopExit(EXIT.WORKER, 'review_incomplete', { round, why: incomplete, coverage: rv.coverage ?? rv.범위 ?? null });

      openFindings = findings.filter(isOpen);
      lastCounts = { P0: countOpen(openFindings, 'P0'), P1: countOpen(openFindings, 'P1') };
      const unknownSeverity = countUnknownSeverity(openFindings);
      log.push({ step: 'review', round, ...lastCounts, unknownSeverity });
      if (lastCounts.P0 === 0 && lastCounts.P1 < p1Threshold && unknownSeverity === 0) { converged = true; break; }
      if (unknownSeverity) lastCounts = { ...lastCounts, unknownSeverity };
    }
    if (!converged) throw new LoopExit(EXIT.UNCONVERGED, 'not_converged', { counts: lastCounts, maxRounds, p1Threshold });

    checkStop('before_wal', ctx);
    verifyFrozen('wal');
    // 반입은 확정본(frozen)에서만 한다 — 경계 검사를 통과한 바로 그 내용
    const changed = frozenChanges || [];
    const outOfScopeFinal = changed.filter((c) => isSanctuaryPath(c.rel) || (!allowed.some((a) => within(c.rel, a)) && !testPaths.some((t) => within(c.rel, t))));
    if (outOfScopeFinal.length) throw new LoopExit(EXIT.SCOPE, 'out_of_scope', { files: outOfScopeFinal.map((c) => c.rel) });
    const entries = changed.map((c) => ({
      rel: c.rel,
      op: c.op,
      baseStartHash: c.op === 'CREATE' ? null : baseStart.get(c.rel),
      sourcePath: c.op === 'DELETE' ? undefined : path.join(frozenDir, c.rel),
      sourceHash: c.sourceHash,
      mode: c.mode,
    }));
    const noHash = entries.filter((e) => e.op !== 'DELETE' && !/^[0-9a-f]{64}$/.test(String(e.sourceHash || '')));
    if (noHash.length) throw new LoopExit(EXIT.SCOPE, 'targets_modified_after_freeze', { stage: 'wal', files: noHash.map((e) => e.rel) });
    const noBase = entries.filter((e) => e.op !== 'CREATE' && !e.baseStartHash);
    if (noBase.length) throw new LoopExit(EXIT.CONFLICT, 'missing_base_hash', { files: noBase.map((e) => e.rel) });
    if (!entries.length) {
      if (!o.keepRunDir) cleanupRun(); // GE7·GA1
      return result(EXIT.PASS, 'no_changes');
    }
    const commit = commitWithWal({ repoRoot, runId, entries, __testCrashAfter: o.__testCrashAfter });
    log.push({ step: 'wal', code: commit.code, reason: commit.reason, retainedBackupDir: commit.retainedBackupDir });
    if (commit.code !== EXIT.PASS) return result(commit.code, commit.reason || 'wal_conflict', { recovery: commit.recovery });
    if (!o.keepRunDir) cleanupRun();
    return result(EXIT.PASS, 'imported', { imported: commit.imported });
  } catch (err) {
    if (err instanceof LoopExit) return result(err.exitCode, err.reason, { detail: err.detail });
    if (err instanceof SimulatedCrash) throw err;
    return result(EXIT.WORKER, `internal_error: ${err.message}`);
  } finally {
    // GA60: 내 실행 잠금만 놓는다(폴더째 지워졌으면 할 일 없음)
    releaseWalLock(runLock);
  }
}

// ───────────────────────── CLI ─────────────────────────

function parseCli(argv) {
  const o = {};
  const errors = [];
  const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = argv[i + 1]; if (v === undefined) { errors.push(`${a} 값 없음`); return ''; } i += 1; return v; };
    switch (a) {
      case '--대상': o.allowedPaths = list(val()); break;
      case '--시험경로': o.testPaths = list(val()); break;
      case '--문맥경로': o.contextPaths = list(val()); break;
      case '--워커': o.workerCommand = val(); break;
      case '--검수': o.reviewCommand = val(); break;
      case '--지시': o.prompt = val(); break;
      case '--최대회차': o.maxRounds = Number(val()); break;
      case '--P1문턱': o.p1Threshold = Number(val()); break;
      case '--최대줄': o.maxPatchLines = Number(val()); break;
      case '--최대파일': o.maxChangedFiles = Number(val()); break;
      case '--저장소': o.repoRoot = val(); break;
      case '--읽기전용nm': o.readonlyNm = val(); break;
      case '--복구': o.recover = val(); break;
      case '--json': o.json = true; break;
      case '--저무결성끔': o.lowIntegrity = false; break;
      default: errors.push(`모르는 인자: ${a}`);
    }
  }
  return { o, errors };
}

async function main(argv = process.argv.slice(2)) {
  const { o, errors } = parseCli(argv);
  const print = (r) => {
    if (o.json) process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
    else process.stdout.write(`워커검수루프 종료 ${r.code}: ${r.reason || ''}\n`);
    return r.code;
  };
  if (errors.length) return print({ code: EXIT.ARG, reason: errors.join('; ') });
  const repoRoot = path.resolve(o.repoRoot || process.cwd());
  if (o.recover) {
    if (!/^[\w-]+$/.test(o.recover)) return print({ code: EXIT.ARG, reason: 'bad_run_id' });
    const r = recoverOrRollbackWal({ repoRoot, runId: o.recover });
    return print({ ...r, reason: 'recovered' });
  }
  if (!o.workerCommand || !o.reviewCommand) return print({ code: EXIT.ARG, reason: '--워커 와 --검수 명령이 필요하다' });
  const r = await runWorkerReviewLoop({
    ...o,
    repoRoot,
    runWorker: async ({ workDir, round, findings, prompt, env }) => {
      const io = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-loop-io-')); // GF3: run 폴더에는 쓰지 못한다
      const promptFile = path.join(io, `prompt-${round}.txt`);
      fs.writeFileSync(promptFile, prompt || '', 'utf8');
      const findingsFile = path.join(io, `findings-${round}.json`);
      fs.writeFileSync(findingsFile, JSON.stringify(findings || [], null, 2), 'utf8');
      const res = await runShell(o.workerCommand, { cwd: workDir, env: { ...env, SYNK_LOOP_PROMPT_FILE: promptFile, SYNK_LOOP_FINDINGS_FILE: findingsFile, SYNK_LOOP_ROUND: String(round) } });
      fs.rmSync(io, { recursive: true, force: true });
      return { ok: res.status === 0, detail: res.stderr.slice(-2000) };
    },
    runReview: async ({ workDir, round, env }) => {
      const res = await runShell(o.reviewCommand, { cwd: workDir, env: { ...(env || process.env), SYNK_LOOP_WORKTREE_ROOT: workDir, SYNK_LOOP_ROUND: String(round) } });
      if (res.status !== 0) throw new Error(`검수 명령 종료 ${res.status}`);
      return JSON.parse(res.stdout);
    },
  });
  return print(r);
}

module.exports = {
  EXIT,
  CHECKPOINTS,
  SANCTUARY_PATTERNS,
  isSanctuaryPath,
  sanctuaryMatch,
  checkStop,
  SANCTUARY_EXEMPLARS,
  analyzeTestWeakening,
  diffTrees,
  lineDelta,
  listFiles,
  isRunnableTest,
  severityOf,
  reviewIncompleteReason,
  parseTapDiagnostic,
  isAssertionFailure,
  verifyRedToGreenForFindings,
  hasTopLevelTest,
  newSymbolImports,
  childEnv,
  isolateFile,
  applyInheritedDacl,
  acquireWalLock,
  releaseWalLock,
  protectRunDir,
  daclOnlyOwner,
  fsyncDir,
  astTestInfo,
  startMissingWatcher,
  validFinding,
  commitWithWal,
  recoverOrRollbackWal,
  runWorkerReviewLoop,
  safeCleanupOwnedDir,
  freezeSnapshot,
  planFrozenChanges,
  splitShellWords,
  posixWrapArgv,
  posixReadonlyHelper,
  bridgeSpec,
  bridgeManifestOk,
  compileBridgeBytes,
  escapeRegExp,
  defaultStopFile,
  LoopExit,
  main,
};

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { process.stderr.write(`${e.stack || e}\n`); process.exitCode = EXIT.WORKER; });
}
