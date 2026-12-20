'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { AsyncLocalStorage } = require('node:async_hooks');

const EXIT = Object.freeze({
  PASS: 0, ARG: 2, CONFLICT: 5, UNCONVERGED: 12, SCOPE: 13, WEAKENED: 14, BLOAT: 15, STOP: 16, R2G: 17, WORKER: 18,
});

const CHECKPOINTS = Object.freeze(['entry', 'before_worker', 'before_review', 'before_refix', 'before_wal']);
const LOOP_DIR = path.join('.tmp', '워커검수루프');
const CJS_RESOLVER = path.join(__dirname, '..', 'lib', 'cjs-readonly-resolver.cjs');
const ESM_RESOLVER = path.join(__dirname, '..', 'lib', 'esm-readonly-resolver.mjs');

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
  { 이름: '코텍스 운영 도구', 식: /^tools\/(?:오리진자율엔진\.mjs|고유엔진증류팩\.mjs|현장주입\.js|워커검수루프\.js|판단예산발급\.mjs|살생부검증\.mjs|기술흡수관문\.mjs|이해도검문\.mjs|check-solio-isolation\.mjs|검수묶음\.mjs|원장드레인\.mjs|원장스크럽검증\.mjs|고유엔진주간증류\.mjs|결정론리허설\.mjs|은퇴판정\.mjs|정리경로점검\.mjs|모티프선검증포집\.mjs)$/iu },
  { 이름: '코텍스 운영 라이브러리', 식: /^tools\/lib\/(?:판단모델\.js|워커기억주입\.js|cjs-readonly-resolver\.cjs|esm-readonly-resolver\.mjs|원장스풀러\.js|고유학습포집\.js|판단모델연결\.js|판단모델묶음\.mjs|tier4-read\.mjs)$/iu },
  { 이름: '코텍스 분해 관문 내부 모듈', 식: /^tools\/(?:worker-loop|purge-gate|assimilation-gate)(?:\/|$)/i },
  { 이름: '코텍스 공용 유틸과 브리지', 식: /^tools\/lib\/cortex-(?:common|native-bridge)\.[cm]js$/i },
  { 이름: '코텍스 네이티브 도구', 식: /^tools\/cortex-native(?:\/|$)/i },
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
  'tools/원장드레인.mjs', 'tools/원장스크럽검증.mjs', 'tools/고유엔진주간증류.mjs', 'tools/결정론리허설.mjs',
  'tools/은퇴판정.mjs', 'tools/정리경로점검.mjs', 'tools/모티프선검증포집.mjs',
  'tools/lib/고유학습포집.js', 'tools/lib/판단모델연결.js', 'tools/lib/판단모델묶음.mjs', 'tools/lib/tier4-read.mjs',
  'tools/lib/판단모델.js', 'tools/lib/워커기억주입.js', 'tools/lib/cjs-readonly-resolver.cjs', 'tools/lib/esm-readonly-resolver.mjs', 'tools/lib/원장스풀러.js',
  'tools/worker-loop/runner.cjs', 'tools/purge-gate/index.mjs', 'tools/assimilation-gate/index.mjs',
  'tools/lib/cortex-common.cjs', 'tools/lib/cortex-common.mjs', 'tools/lib/cortex-native-bridge.cjs',
  'tools/lib/cortex-native-bridge.mjs', 'tools/cortex-native/pins.json',
  'packages/motif/src/gate.mjs',
  'docs/오리진/본질.md',
  'supabase/migrations/20261210000000_x_c19.sql', 'SYNK-talk/supabase/migrations/20261210000000_x_c19.sql',
]);

// 디스크에 접근할 때는 정규화 전의 엔트리 이름을 쓴다. NFC는 경계 비교에만 쓴다.
function diskRel(rel) {
  return String(rel || '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/+/g, '/');
}
function normalizeRel(rel) { return diskRel(rel).normalize('NFC'); }

function isSafeRel(rel) {
  const r = normalizeRel(rel);
  return !!r && !/[\0\r\n]/.test(r) && !r.startsWith('/') && !/^[A-Za-z]:/.test(r) && !r.split('/').some((s) => s === '..' || s === '.');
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
  const isWrite = (flags) => {
    if (flags === undefined || typeof flags === 'function') return false;
    if (typeof flags === 'number') return (flags & (c.O_WRONLY | c.O_RDWR | c.O_CREAT | c.O_APPEND | c.O_TRUNC)) !== 0;
    return typeof flags === 'string' && /^(?:w[x]?|xw|a[xs]?|[xs]a)\+?$|^(?:r|rs|sr)\+$/.test(flags);
  };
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
        if (name === 'createWriteStream' && args[0] == null && Number.isInteger(args[1]?.fd) && args[1].fd >= 0) return orig.apply(this, args);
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
      const [file, args, o] = !isExec && Array.isArray(a[1]) ? a : [a[0], [], a[1] ?? a[2]];
      const opts = { ...(o && typeof o === 'object' ? o : {}) };
      // GA4·GA21·GA31: 부모 process.env 전체가 아니라 선별한 기본 환경만 물려주고, 넘겨받은 env도 같은 선별을 거친다
      // GA3: 호출자 env의 SYNK_LOOP_* 는 먼저 모두 지우고, 이 문맥이 물려받은 경로 키와 검증한 격리 값만 다시 넣는다(도우미 부재도 부재로 승계)
      const env = sc.filterEnv(opts.env || sc.safeEnv || {});
      for (const k of Object.keys(env)) if (/^(?:SYNK_LOOP_|GIT_CEILING_DIRECTORIES$)/i.test(k)) delete env[k];
      for (const [k, v] of Object.entries(sc.loopEnv || {})) if (!/^SYNK_LOOP_(?:PROTECT_ROOT|ALLOW_WRITE|PROTECT_BRIDGE|LOWIL_HELPER|POSIX_HELPER|ENV_ALLOW)$/i.test(k)) env[k] = v;
      Object.assign(env, { SYNK_LOOP_PROTECT_ROOT: sc.root, SYNK_LOOP_ALLOW_WRITE: sc.allow });
      for (const [k, v] of [['SYNK_LOOP_PROTECT_BRIDGE', (sc.protect || [])[0]], ['SYNK_LOOP_LOWIL_HELPER', sc.lowil], ['SYNK_LOOP_POSIX_HELPER', sc.posix], ['SYNK_LOOP_ENV_ALLOW', (sc.envAllow || []).join(',')]]) if (v) env[k] = v;
      if (sc.nodeOptions && !String(env.NODE_OPTIONS || '').includes(sc.nodeOptions)) env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} ${sc.nodeOptions}`.trim();
      env.GIT_CEILING_DIRECTORIES = path.dirname(path.resolve(sc.allow));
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

function newRunId() {
  return `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
}

function defaultStopFile(repoRoot) { return path.join(repoRoot, LOOP_DIR, 'STOP'); }

function checkStop(checkpoint, ctx) {
  const stopFile = ctx.stopFilePath || defaultStopFile(ctx.repoRoot);
  if (typeof ctx.onCheckpoint === 'function') ctx.onCheckpoint(checkpoint);
  if (fs.existsSync(stopFile)) throw new LoopExit(EXIT.STOP, 'stop_file', { checkpoint, stopFile });
}

function within(rel, scope) {
  const s = normalizeRel(scope).replace(/\/+$/, '');
  const r = normalizeRel(rel);
  return r === s || r.startsWith(`${s}/`);
}

const RUN_ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
function samePath(a, b) {
  const x = path.resolve(a); const y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/** GE2: 저장소 루트부터 대상까지의 모든 중간 폴더가 심볼릭 링크·정션이 아닌지 본다. */
function assertNoLinkedAncestors(root, rel) {
  let cur = root;
  for (const seg of diskRel(rel).split('/').slice(0, -1)) {
    cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    if (st.isSymbolicLink()) throw new LoopExit(EXIT.SCOPE, 'linked_ancestor', { rel, at: path.relative(root, cur).replace(/\\/g, '/') });
  }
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
  [DllImport(A, SetLastError = true)] static extern bool IsTokenRestricted(IntPtr t);
  [DllImport(A, SetLastError = true)] static extern bool DuplicateTokenEx(IntPtr token, uint access, IntPtr attributes, int level, int kind, out IntPtr copy);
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
    IntPtr tok, rtok = IntPtr.Zero, sid = IntPtr.Zero; PI pi; string deskName;
    if (!OpenProcessToken(GetCurrentProcess(), 0x18B, out tok)) return -1;
    IntPtr desk = LowDesktop(out deskName);
    try {
      // 이미 제한된 토큰은 제한 SID 목록을 그대로 복제한 뒤 같은 저무결성 라벨을 적용한다.
      if (IsTokenRestricted(tok)) {
        if (!DuplicateTokenEx(tok, 0, IntPtr.Zero, 2, 1, out rtok) || !IsTokenRestricted(rtok)) return -2;
      } else if (!CreateRestrictedToken(tok, 0, 0, IntPtr.Zero, 0, IntPtr.Zero, 0, IntPtr.Zero, out rtok)) return -2;
      if (!ConvertStringSidToSidW("S-1-16-4096", out sid)) return -2;
      var tml = new TML { sid = sid, attr = 0x20 };
      if (!SetTokenInformation(rtok, 25, ref tml, Marshal.SizeOf(typeof(TML)) + 12)) return -3;
      var si = new SI { cb = Marshal.SizeOf(typeof(SI)), d = deskName, flags = 0x100, hin = GetStdHandle(-10), hout = GetStdHandle(-11), herr = GetStdHandle(-12) };
      foreach (var h in new[] { si.hin, si.hout, si.herr }) if (h != IntPtr.Zero && h != new IntPtr(-1)) SetHandleInformation(h, 1, 1);
      if (!CreateProcessAsUserW(rtok, null, new StringBuilder(cmdLine), IntPtr.Zero, IntPtr.Zero, true, 0x08000000, IntPtr.Zero, cwd, ref si, out pi)) return -10000 - Marshal.GetLastWin32Error();
      if (WaitForSingleObject(pi.hp, timeoutMs > 0 ? (uint)timeoutMs : 0xFFFFFFFF) != 0) TerminateProcess(pi.hp, 1);
      uint code; GetExitCodeProcess(pi.hp, out code);
      CloseHandle(pi.ht); CloseHandle(pi.hp);
      return (int)code;
    } finally {
      if (sid != IntPtr.Zero) LocalFree(sid);
      if (rtok != IntPtr.Zero) CloseHandle(rtok);
      CloseHandle(tok);
      if (desk != IntPtr.Zero) CloseDesktop(desk);
    }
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
$parsed = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($inFile, [Text.Encoding]::UTF8))
$ops = @($parsed)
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
$opt = $opt.WithDeterministic($true)
$comp = [Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('SynkWalBridge', [Microsoft.CodeAnalysis.SyntaxTree[]]@([Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($code)), $refs, $opt)
$ms = New-Object IO.MemoryStream; $res = $comp.Emit($ms)
if (-not $res.Success) { throw (($res.Diagnostics | Where-Object { $_.Severity -eq 'Error' } | ForEach-Object { $_.ToString() }) -join ' | ') }
Emit $ms.ToArray()
`;

module.exports = {
  diskRel, EXIT, CHECKPOINTS, LOOP_DIR, SANCTUARY_PATTERNS, SANCTUARY_EXEMPLARS, normalizeRel, isSafeRel,
  sanctuaryMatch, isSanctuaryPath, within, LoopExit, escapeRegExp, sha256File, hashOrNull,
  fileIdOf, wireWriteGuard, splitShellWords, posixWrapArgv, posixReadonlyHelper, isUnderDir,
  repoWriteGuard, installRepoWriteGuard, newRunId, defaultStopFile, checkStop, RUN_ID_RE, samePath,
  assertNoLinkedAncestors, applyGitIsolation, CJS_RESOLVER, ESM_RESOLVER, BRIDGE_CS, BRIDGE_PS1,
  BRIDGE_OPS, BRIDGE_LOWIL, BRIDGE_PS_HEAD, BRIDGE_PS_ROSLYN,
};
