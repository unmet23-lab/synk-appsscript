import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readBlobs, decodeTextBlob } from './git-tree.mjs';
import {
  acorn, JS_EXT, collectAliases, collectConsts, countConstUses, escapeRegExp, makeEvaluator,
  parseJs, parseSource, partsToAnalysis, posixNormalize, relToRoot, stripJsComments, walk, within,
  extractModuleRefs, moduleCandidates,
} from './module-refs.mjs';

export const REDIRECT_ROOT = 'experiences/synk-legacy-redirects';

/** GC6: 리다이렉트로 인정하는 실제 라우팅·이동 규칙 파일. README 같은 문서 언급은 인정하지 않는다. */
export function isRedirectRuleFile(rel) {
  const base = rel.split('/').pop();
  // GD19: 실제 배포 라우팅 설정과 리다이렉트 생성기(build.*)만 인정한다. 읽는 곳 없는 임의 모듈(map.mjs 등)은 제외
  return /^(?:_redirects|vercel\.json|netlify\.toml|_routes\.json|staticwebapp\.config\.json|build\.[cm]?js)$/iu.test(base);
}

const REDIRECT_BUILD = /^build\.[cm]?js$/iu;

/** 리다이렉트 생성기를 부를 수 있는 빌드·배포 진입점 파일(package.json · 워크플로 · 스크립트). */
function isBuildConsumerFile(rel) {
  if (/(?:^|\/)node_modules\//u.test(rel) || /^docs\//u.test(rel)) return false;
  if (rel === 'tools/살생부검증.mjs' || rel.startsWith('tools/purge-gate/')) return false;
  if (/^tests?\//u.test(rel)) return false;
  const base = rel.split('/').pop();
  if (base === 'package.json') return true;
  if (/^\.github\/workflows\/[^/]+\.ya?ml$/iu.test(rel)) return true;
  if (within(rel, REDIRECT_ROOT)) return false; // 같은 폴더의 다른 모듈은 package.json만 진입점으로 인정한다
  return /\.(?:[cm]?js|[cm]?ts|sh|ps1|cmd|bat)$/iu.test(base);
}

const NODE_RUNNER = /(?:^|[\s"'=:([,/\\])(?:node|bun|tsx|ts-node|deno)(?:\.exe)?["']?\s/iu;

const NON_RUN_FLAG = /^(?:--(?:check|test|eval|print|help|version|run|build-sea|experimental-sea-config|prof-process|v8-options|completion-bash)(?:=|$)|-[cehpv]+$)/u;
/** 다음 토큰을 값으로 먹는 실행기 옵션(node --help의 `=...` 항목 + bun · deno · tsx · ts-node). */
const VALUE_FLAG = new RegExp(`^(?:-[rCPOIDdlF]|--(?:${[
  'allow-fs-(?:read|write)|bench-[\\w-]+|build-snapshot-config|conditions|(?:experimental-(?:default-)?)?config(?:-file)?|cpu-prof-(?:dir|interval|name)|diagnostic-dir',
  'disable-(?:proto|warning)|dns-result-order|env-file(?:-if-exists)?|(?:experimental-)?loader|experimental-(?:package-map|test-tag-filter|test-isolation)|heap-prof-(?:dir|interval|name)',
  'heapsnapshot-(?:near-heap-limit|signal)|icu-data-dir|import|input-type|inspect-publish-uid|localstorage-file|max-http-header-size|max-old-space-size-percentage',
  'network-family-autoselection-attempt-timeout|openssl-config|process-timeout|redirect-warnings|report-(?:directory|dir|filename|signal)|require|secure-heap(?:-min)?|snapshot-blob',
  'test-[\\w-]+|title|tls-(?:cipher-list|keylog)|trace-(?:event-categories|event-file-pattern|require-module)|unhandled-rejections|use-largepages|v8-pool-size|vfs-load|watch-(?:kill-signal|path)',
  'preload|cwd|define|port|filter|tsconfig(?:-override)?|import-map|cert|location|seed|project|compiler|compiler-?options|ignore|ignore-?diagnostics|scope-dir',
].join('|')}))$`, 'iu');
/** GA1: 옵션과 그 값을 왼쪽부터 소비하고 실제로 실행되는 첫 위치 인자의 자리를 준다. 실행이 아니면 -1, 값을 모르는 토큰(null) 때문에 자리를 정할 수 없으면 -2. */
function entryIndex(runner, args) {
  let sub = /bun|deno/iu.test(runner) ? 'run' : /tsx/iu.test(runner) ? 'watch' : null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === null) return -2;
    const a = args[i].startsWith('--') ? args[i].replace(/_/gu, '-') : args[i];
    if (NON_RUN_FLAG.test(a)) return -1;
    if (a === '--') return args[i + 1] === null ? -2 : i + 1;
    if (VALUE_FLAG.test(a)) i += 1;
    else if (a === sub) sub = null;
    else if (!/^-./u.test(a)) return i;
  }
  return -1;
}
/** r6 GA3: 진입점 앞 실행기 옵션(하위 명령 `run` · `watch`와 `--` 구분자 제외). 값을 모르는 토큰이 있으면 null. */
function runnerOptions(runner, pre) {
  if (pre.some((a) => a === null)) return null;
  const sub = /bun|deno/iu.test(runner) ? 'run' : /tsx/iu.test(runner) ? 'watch' : null;
  const out = [];
  let subUsed = false;
  for (const a of pre) {
    if (a === '--') continue;
    if (!subUsed && a === sub) { subUsed = true; continue; }
    out.push(a);
  }
  return out;
}
const SHELL_DYNAMIC = /[$`%*?]/u;
/** r6 GA3: 셸 리다이렉션 연산자(`>` · `>>` · `<` · `2>` · `&>` · `2>&1`). 대상이 붙어 있지 않으면 다음 토큰이 대상이다. */
const SHELL_REDIRECT = /^(?:\d*|&)(?:>>?|<)(?:&(?:\d+|-))?/u;
/** 리다이렉션 토큰과 그 대상만 빼고 나머지 실행 인자를 순서대로 남긴다. 단독 `&`(뒤로 보내기)에서 멈춘다. */
function stripShellRedirects(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const t = raw[i];
    if (t === '&') break;
    const r = SHELL_REDIRECT.exec(t);
    if (r && r[0]) { if (r[0] === t && !/&(?:\d+|-)$/u.test(t)) i += 1; continue; }
    out.push(t);
  }
  return out;
}
/**
 * GA2: 명령 글에서 pathRe 생성기를 실제로 실행하는 자리마다 { pos, args, node, runner }를 준다.
 * args는 생성기 뒤 실행 인자, node는 생성기 앞 실행기 옵션. 값을 정할 수 없는 조각(변수 · 치환 · 와일드카드)이 있으면 그 칸이 null이다.
 * r6 GA1: 값을 모르는 토큰 때문에 진입점을 정할 수 없는데 그 뒤에 생성기 경로가 있으면 실행 여부를 배제할 수 없어 args null로 남긴다.
 */
const commandRunArgs = (cmd, pathRe) => cmd.split(/&&|\|\||[;|\n]/u).flatMap((seg, pos) => {
  const runner = NODE_RUNNER.exec(seg);
  if (!runner || /(?:^|[\s"'])(?:echo|printf|write-host|write-output)\s/iu.test(seg.slice(0, runner.index + 1))) return [];
  const raw = stripShellRedirects(seg.slice(runner.index + runner[0].length).match(/(?:"[^"]*"|'[^']*'|\S)+/gu) || []);
  const args = raw.map((a) => (SHELL_DYNAMIC.test(a) ? null : a.replace(/["']/gu, '')));
  const at = entryIndex(runner[0], args);
  if (at === -2) return args.some((a) => a !== null && pathRe.test(a)) ? [{ pos, args: null, node: null, runner: runner[0].trim() }] : [];
  if (at < 0 || !args[at] || !pathRe.test(args[at])) return [];
  const rest = args.slice(at + 1);
  return [{ pos, args: rest.some((a) => a === null) ? null : rest, node: runnerOptions(runner[0], args.slice(0, at)), runner: runner[0].trim() }];
});

/** GA2·GA3: JS 진입점이 생성기를 실행하는 자리마다 { pos, args, node, runner }(확정 못 하면 args null). import로 부르면 인자 없음. */
function jsRunArgs(text, rel, buildRel, pathRe) {
  const isBuild = (p) => !!p && moduleCandidates(p).includes(buildRel);
  const parsed = parseSource(text, rel);
  if (!parsed) return []; // 해석하지 못한 파일은 소비 근거가 아니다
  if (extractModuleRefs(text, rel).some((r) => !r.erased && /^(?:(?:dynamic-)?import|require)$/u.test(r.kind) && isBuild(r.static))) return [{ pos: -1, args: [], node: [], runner: 'node' }];
  const runner = /execpath|node|bun|tsx|deno/iu;
  const { ast, code } = parsed;
  const ctx = collectAliases(ast);
  const consts = collectConsts(ast);
  const evalNode = makeEvaluator(consts, ctx);
  const useCounts = countConstUses(ast);
  const spreadUses = new Map();
  walk(ast, (n) => { if (n.type === 'SpreadElement' && n.argument.type === 'Identifier') spreadUses.set(n.argument.name, (spreadUses.get(n.argument.name) || 0) + 1); });
  const isDyn = (p) => p.some((x) => x.dyn);
  // GA3: 모든 원소가 확정 글인 배열(상수 별칭 포함, 전개 말고는 쓰이지 않아 바뀌지 않는 것)만 원소 목록으로 펼친다. 모르면 null
  const staticArray = (node, depth = 0) => {
    if (!node || depth > 8) return null;
    if (node.type === 'Identifier') {
      const init = consts.get(node.name);
      return init?.type === 'ArrayExpression' && spreadUses.get(node.name) === useCounts.get(node.name) ? staticArray(init, depth + 1) : null;
    }
    if (node.type !== 'ArrayExpression') return null;
    const out = [];
    for (const el of node.elements) {
      if (!el) return null;
      if (el.type === 'SpreadElement') { const inner = staticArray(el.argument, depth + 1); if (!inner) return null; out.push(...inner); }
      else if (isDyn(evalNode(el))) return null;
      else out.push(el);
    }
    return out;
  };
  const shellOf = (x) => evalNode(x).map((p) => p.lit ?? (p.dyn ? '${?}' : '')).join('');
  const UNKNOWN = Symbol('unknown');
  const isBuildNode = (a) => { const r = a && a !== UNKNOWN && partsToAnalysis(evalNode(a), rel); return !!r && [r.static, ...r.tails].some(isBuild); };
  const runs = [];
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.arguments.length) return;
    const { callee: c, arguments: [cmd, argv, opts] } = n;
    const fn = c.type === 'Identifier' ? ctx.cpFns.get(c.name) : ctx.moduleObjs.has(c.object?.name) ? c.property.name : null;
    if (/^exec(?:Sync)?$/u.test(fn)) { runs.push(...commandRunArgs(shellOf(cmd), pathRe).map((r) => ({ ...r, pos: n.start * 1000 + r.pos }))); return; }
    if (!(fn === 'fork' || (/^(?:spawn|execFile)(?:Sync)?$/u.test(fn) && runner.test(code.slice(cmd.start, cmd.end))))) return;
    if (fn !== 'fork' && argv && argv.type !== 'ArrayExpression') return;
    const runnerText = fn === 'fork' ? 'node' : code.slice(cmd.start, cmd.end);
    // GA3: 실제 런타임 인자 배열과 같게 전개를 펼친 뒤 옵션 값 소비를 센다.
    // r6 GA1: 펼칠 수 없는 전개는 버리지 않고 「모르는 자리」로 남겨, 그 때문에 생성기 실행 여부 · 인자를 정할 수 없으면 확정 못 한 실행(args null)이 된다
    const flat = [];
    for (const a of fn === 'fork' ? [cmd, ...(argv?.elements || [])] : argv?.elements || []) {
      if (a?.type === 'SpreadElement') { const inner = staticArray(a.argument); if (inner) flat.push(...inner); else flat.push(UNKNOWN); } else flat.push(a);
    }
    const parts = flat.map((a) => (a === UNKNOWN || !a ? null : evalNode(a)));
    // 값을 모르는 인자는 null(자리 미정). `--플래그=모름`은 옵션임은 알지만 값은 모른다
    const texts = parts.map((p) => { if (!p) return null; const s = p.map((x) => x.lit ?? '').join(''); return isDyn(p) ? (/^--[\w-]+=/u.test(s) ? s : null) : p[0]?.base ? `/${s}` : s; });
    const known = parts.map((p) => !!p && !p.some((x) => x.lit === undefined));
    const at = entryIndex(runnerText, texts);
    // fork 옵션의 execArgv는 실행기 옵션이다 — 확정 글 배열이 아니면 실행을 확정하지 못한다
    const forkArgv = fn === 'fork' && opts?.type === 'ObjectExpression' ? opts.properties.find((p) => !p.computed && (p.key?.name ?? p.key?.value) === 'execArgv') : undefined;
    const forkOpts = fn === 'fork' && opts && (opts.type !== 'ObjectExpression' || opts.properties.some((p) => p.type === 'SpreadElement')) ? null : forkArgv ? staticArray(forkArgv.value) : [];
    if (at === -2) { if (flat.some(isBuildNode)) runs.push({ pos: n.start * 1000, args: null, node: null, runner: runnerText }); return; }
    if (at < 0 || !isBuildNode(flat[at])) return;
    const restKnown = known.slice(at + 1).every(Boolean);
    const preKnown = known.slice(0, at).every(Boolean) && forkOpts !== null;
    const lits = parts.map((p) => (p ? p.map((x) => x.lit).join('') : null));
    const forkNode = (forkOpts || []).map((x) => evalNode(x).map((y) => y.lit).join(''));
    runs.push({ pos: n.start * 1000, args: restKnown ? lits.slice(at + 1) : null, node: preKnown ? [...forkNode, ...runnerOptions(runnerText, lits.slice(0, at))] : null, runner: runnerText });
  });
  return runs;
}

/**
 * GA30·GA2: REDIRECT_ROOT/build.* 생성기가 후보 트리의 다른 빌드·배포 진입점에서 실제로 불리는가.
 * package.json은 scripts 명령만, 나머지는 실제 import·node 실행만 본다(GA18·GA34).
 * 부르는 자리마다 { unit, pos, cwd, args, node, runner } — unit은 한 번에 이어 실행되는 배포 단위(package.json 스크립트 하나 · 파일 하나),
 * pos는 그 안의 실행 순서, args · node는 소비자가 넘기는 생성기 인자 · 실행기 옵션 그대로(확정 못 하면 null).
 */
function buildGeneratorConsumed(buildRel, consumers) {
  const base = buildRel.split('/').pop();
  const stem = escapeRegExp(base.replace(/\.[^.]+$/u, ''));
  const ext = escapeRegExp(base.slice(base.lastIndexOf('.')));
  const dirName = escapeRegExp(REDIRECT_ROOT.split('/').pop());
  // r6 GA2: 하위 패키지 생성기(`R/sub/build.mjs`)는 그 하위 경로까지 맞아야 한다 — `R/build.mjs` 실행을 하위 생성기 실행으로 읽지 않는다
  const subDir = path.posix.dirname(buildRel.slice(REDIRECT_ROOT.length + 1));
  const subPat = subDir === '.' ? '' : `${subDir.split('/').map(escapeRegExp).join(String.raw`[\\/]+`)}${String.raw`[\\/]+`}`;
  const outer = new RegExp(String.raw`(?<![\p{L}\p{N}_.-])${dirName}(?:[\\/]+|['"${'`'}]\s*[,+]\s*['"${'`'}][\\/]?)${subPat}${stem}(?:${ext})?(?![\p{L}\p{N}_.-])`, 'u');
  const inner = new RegExp(String.raw`(?:^|[\s"'=])(?:\.\/)?${stem}${ext}(?=$|[\s"'&;|])`, 'mu');
  const runs = new Map();
  for (const { file, text } of consumers) {
    if (file === buildRel) continue;
    const local = within(file, REDIRECT_ROOT);
    let found = [];
    if (file.split('/').pop() === 'package.json') {
      if (local && path.posix.dirname(file) !== path.posix.dirname(buildRel)) continue;
      try {
        found = Object.entries(JSON.parse(text.replace(/^\uFEFF/u, '')).scripts || {})
          .flatMap(([name, cmd]) => (typeof cmd === 'string' ? commandRunArgs(cmd, local ? inner : outer).map((r) => ({ ...r, unit: `${file}#${name}` })) : []));
      } catch { found = []; }
    } else if (!local) {
      found = (JS_EXT.test(file) ? (text.includes(REDIRECT_ROOT.split('/').pop()) ? jsRunArgs(text, file, buildRel, outer) : []) : commandRunArgs(text, outer)).map((r) => ({ ...r, unit: file }));
    }
    const cwd = local ? path.posix.dirname(buildRel) : '';
    for (const r of found) runs.set(JSON.stringify([r.unit, r.pos, cwd, r.args, r.node]), { ...r, cwd, gen: buildRel });
  }
  return [...runs.values()];
}

function consumerCode(rel, text) {
  if (/\.(?:ya?ml|sh|ps1)$/iu.test(rel)) return text.replace(/^\s*#.*$/gmu, '');
  if (/\.(?:cmd|bat)$/iu.test(rel)) return text.replace(/^\s*(?:rem\b|::).*$/gimu, '');
  return text;
}
const blankRanges = (text, ranges) => ranges.reduce((s, [a, b]) => s.slice(0, a) + ' '.repeat(b - a) + s.slice(b), text);

/**
 * GA11: 생성기 엔트리에서 상대 경로 정적 import · export from · require로 이어진 후보 트리 안 로컬 모듈(심볼릭 링크 제외)을 전이적으로 모은다.
 * r6 GA8: 모은 파일마다 저장소 루트까지 올라가는 각 폴더의 package.json(`type` · `imports` 해석용)도 함께 넣고,
 * 가장 가까운 package.json의 `imports`로 이어지는 `#…` 서브패스 대상 로컬 모듈도 전이적으로 따라간다.
 * 돌려줌 [[상대 경로, 버퍼]] — 엔트리 자신은 넣지 않는다.
 */
function generatorLocalDeps(repoRoot, mainTree, entries) {
  const out = [];
  const seen = new Set(entries.map(([p]) => p));
  const queue = [...entries];
  const blobOf = (rel) => {
    const e = rel && mainTree.get(rel);
    return e && e.type === 'blob' && e.mode !== '120000' ? readBlobs(repoRoot, [e.sha]).get(e.sha) : undefined;
  };
  const add = (rel) => {
    if (seen.has(rel)) return true;
    const b = blobOf(rel);
    if (!b) return false;
    seen.add(rel); out.push([rel, b]); queue.push([rel, b]);
    return true;
  };
  const pkgChain = (rel) => {
    const res = [];
    for (let d = path.posix.dirname(rel); ; d = path.posix.dirname(d)) {
      const pj = d === '.' || d === '' ? 'package.json' : `${d}/package.json`;
      if (mainTree.has(pj)) res.push(pj);
      if (d === '.' || d === '') return res;
    }
  };
  /** Node 서브패스 imports: 가장 가까운 package.json 하나만 본다. 대상 글(조건 객체 · 배열 안 포함) 중 `./` 로컬 경로만 돌려준다. */
  const hashTargets = (rel, spec) => {
    const pj = pkgChain(rel)[0];
    let imports;
    try { imports = JSON.parse((decodeTextBlob(blobOf(pj)) || '').replace(/^\uFEFF/u, '')).imports; } catch { return []; }
    if (!imports || typeof imports !== 'object') return [];
    let value; let star = null;
    if (Object.hasOwn(imports, spec)) value = imports[spec];
    else {
      const keys = Object.keys(imports).filter((k) => k.includes('*') && spec.startsWith(k.slice(0, k.indexOf('*'))) && spec.endsWith(k.slice(k.indexOf('*') + 1)) && spec.length >= k.length - 1)
        .sort((a, b) => b.indexOf('*') - a.indexOf('*'));
      if (!keys.length) return [];
      value = imports[keys[0]];
      star = spec.slice(keys[0].indexOf('*'), spec.length - (keys[0].length - keys[0].indexOf('*') - 1));
    }
    const strs = [];
    const collect = (v) => { if (typeof v === 'string') strs.push(v); else if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
    collect(value);
    const pkgDir = path.posix.dirname(pj);
    return strs.filter((t) => t.startsWith('./')).map((t) => relToRoot(pkgDir === '.' ? '' : pkgDir, star === null ? t : t.replaceAll('*', star))).filter(Boolean);
  };
  while (queue.length) {
    const [rel, buf] = queue.shift();
    if (!JS_EXT.test(rel)) continue;
    for (const pj of pkgChain(rel)) add(pj);
    let refs;
    try { refs = extractModuleRefs(decodeTextBlob(buf) || '', rel); } catch { continue; }
    for (const r of refs) {
      if (r.erased || r.dynamic || !/^(?:(?:dynamic-)?import|require)$/u.test(r.kind)) continue;
      if (!r.static) {
        const hash = String(r.raw || '').match(/(['"`])(#[^'"`\s]+)\1/u)?.[2];
        if (hash) for (const t of hashTargets(rel, hash)) moduleCandidates(t).some(add);
        continue;
      }
      moduleCandidates(r.static).some(add);
    }
  }
  return out;
}

/** r6 GA3: 그대로 넘겨도 실행 결과와 샌드박스에 영향이 없는(또는 넘겨서 같게 만드는) Node 실행기 옵션. 나머지는 실행을 확정하지 못한다. */
const RUNTIME_PATH_OPT = /^(?:--env-file(?:-if-exists)?|--import|--require|-r|--(?:experimental-)?loader)$/u;
const RUNTIME_VALUE_OPT = /^(?:--conditions|-C|--input-type|--title|--max-old-space-size|--stack-size|--unhandled-rejections|--disable-warning|--dns-result-order)$/u;
const RUNTIME_BOOL_OPT = /^(?:--no-warnings|--no-deprecation|--enable-source-maps|--trace-(?:warnings|uncaught|deprecation)|--throw-deprecation|--pending-deprecation|--preserve-symlinks(?:-main)?|--expose-gc|--frozen-intrinsics|--(?:no-)?experimental-(?:vm-modules|strip-types|transform-types|require-module|detect-module|json-modules|wasm-modules|import-meta-resolve)|--experimental-default-type=module)$/u;
/**
 * r6 GA3: 소비자가 생성기 앞에 붙인 실행기 옵션을 검수 실행에도 그대로 붙인다.
 * `--env-file` · `--import` · `-r` 같은 파일 옵션은 후보 트리 안의 그 파일을 임시 트리에 함께 놓아야 같은 결과가 나오고,
 * 후보 트리에 없는 파일 · 패키지 이름(외부 의존) · 알 수 없는 옵션 · Node가 아닌 실행기의 옵션은 실행을 확정하지 못해 null.
 * 돌려줌 { node: 넘길 옵션 토큰, files: 함께 놓을 상대 경로 } 또는 null.
 */
function resolveRunnerOptions(run, hasFile) {
  if (!Array.isArray(run.node)) return null;
  if (/bun|deno|tsx|ts-node/iu.test(run.runner || '') && run.node.length) return null;
  const node = [];
  const files = [];
  for (let i = 0; i < run.node.length; i += 1) {
    const tok = String(run.node[i]);
    const eq = tok.startsWith('--') ? tok.indexOf('=') : -1;
    const name = (eq < 0 ? tok : tok.slice(0, eq)).replace(/^(--[^=]*)/u, (m) => m.replace(/_/gu, '-'));
    let value = eq < 0 ? undefined : tok.slice(eq + 1);
    if (RUNTIME_BOOL_OPT.test(tok.replace(/_/gu, '-')) || RUNTIME_BOOL_OPT.test(name)) { node.push(tok); continue; }
    const isPath = RUNTIME_PATH_OPT.test(name);
    if (!isPath && !RUNTIME_VALUE_OPT.test(name)) return null;
    const taken = [tok];
    if (value === undefined) { if (i + 1 >= run.node.length) return null; value = String(run.node[i += 1]); taken.push(value); }
    if (isPath) {
      const envFile = /^--env-file/u.test(name);
      if (!envFile && !/^\.{1,2}\//u.test(value)) return null; // 패키지 이름은 후보 트리 밖 의존이다
      const rel = relToRoot(run.cwd || '', value);
      if (!rel) return null;
      const hit = (envFile ? [rel] : moduleCandidates(rel)).find(hasFile);
      if (hit) files.push(hit);
      else if (name !== '--env-file-if-exists') return null;
    }
    node.push(...taken);
  }
  return { node, files };
}

/**
 * GA1·GA2·GA11 · r6 GA2: 한 배포 단위 안에서 호출 순서대로 이어지는 생성기 실행들을 같은 임시 작업 트리 위에서 차례로 누적 실행하고,
 * 마지막 실행이 끝난 폴더의 최종 상태 전체를 걷는다(Map: 상대 경로 → 글). 뒤 생성기가 앞 생성기의 출력을 덮어쓰거나 지우면 그대로 반영된다.
 * 게시 후보 파일 · 생성기와 실행기 옵션이 가져오는 로컬 모듈만 놓고, Node 권한 모델로 그 폴더 밖 읽기·쓰기와 자식 프로세스·네트워크를 막는다.
 * 어느 실행이든 인자 · 실행기 옵션을 확정하지 못했거나 실패하면 null.
 */
function runRedirectSequence(seq, files, extraFor) {
  const steps = [];
  const placed = new Map(files);
  for (const run of seq) {
    if (!Array.isArray(run.args)) return null;
    const extra = extraFor(run);
    if (!extra) return null;
    for (const [rel, buf] of extra.files) placed.set(rel, buf);
    steps.push({ run, node: extra.node });
  }
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-purge-redirect-')));
  try {
    for (const [rel, buf] of placed) {
      const abs = path.join(dir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, buf);
    }
    const env = Object.fromEntries(['SystemRoot', 'SYSTEMROOT', 'LANG'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
    const all = path.join(dir, '*');
    for (const { run, node } of steps) {
      fs.mkdirSync(path.join(dir, run.cwd), { recursive: true });
      const r = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${all}`, `--allow-fs-write=${all}`, ...node, path.join(dir, run.gen), ...run.args], { cwd: path.join(dir, run.cwd), env, stdio: 'ignore', timeout: 3000, killSignal: 'SIGKILL', windowsHide: true });
      if (r.status !== 0) return null;
    }
    const out = new Map();
    for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const abs = path.join(e.parentPath, e.name);
      out.set(path.relative(dir, abs).replace(/\\/gu, '/'), fs.readFileSync(abs, 'utf8'));
    }
    return out;
  } catch { return null; } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
}

/**
 * GA5 · r6 GA4 · GA5: 배포 설정 · 배포 명령이 밝힌 게시 폴더와, 그 플랫폼이 실제로 읽는 규칙 파일 위치.
 * 돌려줌 [{ root, configs }] — configs는 그 게시에 적용되는 규칙 파일의 저장소 상대 경로(위에서부터 판정 순서).
 *  - netlify.toml publish · netlify deploy --dir: 게시 폴더의 `_redirects` + 그 배포가 읽는 netlify.toml
 *  - vercel outputDirectory: 프로젝트 폴더의 vercel.json(Vercel은 `_redirects`를 읽지 않는다)
 *  - pages deploy(Cloudflare): 게시 폴더의 `_redirects`만
 * REDIRECT_ROOT 밖 게시 폴더도 리다이렉트 프로젝트를 언급하는 배포 명령이 밝히면 그대로 채택한다(대체 루트로 바꾸지 않는다).
 */
function declaredPublishRoots(staticTree, consumers) {
  const out = new Map();
  const add = (baseDir, p, configsOf, related = true) => {
    const raw = String(p || '').replace(/\\/gu, '/').replace(/^\.\//u, '').replace(/\/+$/u, '');
    if (!raw || /^[A-Za-z]:|^\//u.test(raw)) return;
    const n = posixNormalize(baseDir ? `${baseDir}/${raw}` : raw);
    if (n === '..' || n.startsWith('../')) return;
    if (!within(n, REDIRECT_ROOT) && !related) return;
    const at = (name) => (n ? `${n}/${name}` : name);
    const prev = out.get(n) || [];
    out.set(n, [...new Set([...prev, ...configsOf(at)])]);
  };
  const toml = staticTree.get(`${REDIRECT_ROOT}/netlify.toml`);
  if (toml !== undefined) for (const m of toml.matchAll(/^\s*publish\s*=\s*["']([^"']+)["']/gmu)) add(REDIRECT_ROOT, m[1], (at) => [at('_redirects'), `${REDIRECT_ROOT}/netlify.toml`]);
  const vercel = staticTree.get(`${REDIRECT_ROOT}/vercel.json`);
  if (vercel !== undefined) { try { const d = JSON.parse(vercel.replace(/^\uFEFF/u, '')).outputDirectory; if (typeof d === 'string') add(REDIRECT_ROOT, d, () => [`${REDIRECT_ROOT}/vercel.json`]); } catch { /* 못 읽는 설정은 게시 폴더 근거가 아니다 */ } }
  const DEPLOY = /(?:\b(pages)\s+deploy|\bnetlify\s+deploy\b[^\n;&|]*?--dir(?:=|\s+)|--publish-dir(?:=|\s+))\s*["']?([^\s"'`;&|]+)/gu;
  const dirName = REDIRECT_ROOT.split('/').pop();
  for (const { file, text } of consumers) {
    const local = within(file, REDIRECT_ROOT);
    const baseDir = local ? path.posix.dirname(file) : '';
    const related = local || text.includes(dirName);
    const netlifyToml = baseDir ? `${baseDir}/netlify.toml` : 'netlify.toml';
    for (const m of text.matchAll(DEPLOY)) if (!m[2].startsWith('-')) add(baseDir, m[2], (at) => (m[1] ? [at('_redirects')] : [at('_redirects'), netlifyToml]), related);
  }
  return [...out].map(([root, configs]) => ({ root, configs }));
}

const HTML_ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
function htmlAttrs(s) {
  const m = new Map();
  for (const a of String(s).matchAll(HTML_ATTR)) { const k = a[1].toLowerCase(); if (!m.has(k)) m.set(k, a[2] ?? a[3] ?? a[4] ?? ''); }
  return m;
}
const ABS_DEST = /^(?:\/|https?:\/\/)/iu;
const JS_SCRIPT_TYPE = /^(?:text\/javascript|application\/javascript|text\/ecmascript|application\/ecmascript|module)$/iu;
/** r6 GA7: 브라우저가 원시 글 · 비활성 내용으로 다루는 요소. 그 안의 <script> · <meta>는 실행되지 않는다. */
const HTML_ACTIVE_SPLIT = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|xmp|noscript|template|iframe|noembed|noframes)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)(?:(<\/\1\s*>)|$)|<plaintext\b[\s\S]*$/giu;
/**
 * HTML을 앞에서부터 한 번 훑어 주석 · 비활성 요소 · 스크립트 구간을 나눈다. 닫히지 않은 주석 · 원시 글 요소와 <plaintext>는 문서 끝까지 먹는다.
 * 돌려줌 { outside: 그 구간을 모두 뺀 글, scripts: [{ attrs, body }] — 닫는 태그까지 있는 최상위 <script>만 }.
 */
function htmlActiveParts(html) {
  const text = String(html);
  let outside = '';
  let last = 0;
  const scripts = [];
  for (const m of text.matchAll(HTML_ACTIVE_SPLIT)) {
    outside += `${text.slice(last, m.index)} `;
    last = m.index + m[0].length;
    if (m[1]?.toLowerCase() === 'script' && m[4]) scripts.push({ attrs: m[2], body: m[3] });
  }
  return { outside: outside + text.slice(last), scripts };
}
/**
 * GA6: 정적 이동 페이지의 판정. 주석을 먼저 지우고
 *  - 스크립트 · 스타일 · noscript · template 밖의 실제 <meta>에서 이름이 정확히 http-equiv인 속성만 본다(data-http-equiv 등은 아님)
 *  - 외부 src가 없는 실행 가능한 인라인 <script>의 최상위 문에서 location.replace/assign(…) · location(.href) = … 로 정적 글 목적지로 가는지 본다
 * 이동이 있으면 그 목적지가 모두 유효할 때 true, 이동이 없거나 어느 하나라도 무효면 false.
 */
function htmlRedirectVerdict(html, destOk) {
  const verdicts = [];
  const { outside, scripts } = htmlActiveParts(html);
  for (const m of outside.matchAll(/<meta\b((?:"[^"]*"|'[^']*'|[^'">])*)>/giu)) {
    const a = htmlAttrs(m[1]);
    if (!a.has('http-equiv') || a.get('http-equiv').trim().toLowerCase() !== 'refresh') continue;
    const to = (a.get('content') || '').match(/^\s*\d+(?:\.\d*)?\s*[;,]\s*(?:url\s*=\s*)?(['"]?)(.*?)\1\s*$/iu)?.[2];
    verdicts.push(!!to && ABS_DEST.test(to) && destOk(to));
    break; // 브라우저는 첫 refresh만 따른다
  }
  const isLoc = (n) => (n?.type === 'Identifier' && n.name === 'location')
    || (n?.type === 'MemberExpression' && !n.computed && n.property.name === 'location' && n.object.type === 'Identifier' && ['window', 'self', 'document', 'globalThis'].includes(n.object.name));
  const strOf = (n) => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : n?.type === 'TemplateLiteral' && !n.expressions.length ? n.quasis[0].value.cooked : undefined);
  for (const sc of scripts) {
    const a = htmlAttrs(sc.attrs);
    if (a.has('src') || (a.has('type') && a.get('type').trim() && !JS_SCRIPT_TYPE.test(a.get('type').trim()))) continue;
    const ast = parseJs(sc.body);
    let to;
    for (const s of ast?.body || []) {
      const e = s.type === 'ExpressionStatement' ? s.expression : null;
      if (e?.type === 'CallExpression' && e.callee.type === 'MemberExpression' && !e.callee.computed && ['replace', 'assign'].includes(e.callee.property.name) && isLoc(e.callee.object)) to = strOf(e.arguments[0]) ?? null;
      else if (e?.type === 'AssignmentExpression' && e.operator === '=' && (isLoc(e.left) || (e.left.type === 'MemberExpression' && !e.left.computed && e.left.property.name === 'href' && isLoc(e.left.object)))) to = strOf(e.right) ?? null;
      if (to !== undefined) break;
    }
    if (to === undefined) continue;
    verdicts.push(!!to && ABS_DEST.test(to) && destOk(to));
    break; // 첫 이동 스크립트에서 페이지를 떠난다
  }
  return verdicts.length > 0 && verdicts.every(Boolean);
}

const PLATFORM_CONFIGS = ['netlify.toml', 'vercel.json', '_routes.json', 'staticwebapp.config.json'];
/** 배포가 게시 폴더를 밝히지 않은 기준 폴더: 그 폴더의 `_redirects`와 그 폴더 · REDIRECT_ROOT의 플랫폼 설정(앞 판과 같은 대체 규칙). */
const fallbackPublishRoot = (root) => ({ root, configs: [...new Set([root ? `${root}/_redirects` : '_redirects', ...PLATFORM_CONFIGS.flatMap((name) => [root ? `${root}/${name}` : name, `${REDIRECT_ROOT}/${name}`])])] });
/**
 * GA1·GA4·GA5·GA6: 최종 게시 트리(생성기 실행 뒤 상태)에서 공개 주소 요청을 실제 플랫폼처럼 따라가 본다.
 *  - 게시 루트마다 그 플랫폼이 실제로 읽는 규칙 파일(roots[].configs)만 위에서부터 보고, 그 요청 경로 자체에 걸리는 첫 규칙만 판정한다(r6 GA5)
 *  - 걸리는 규칙이 없을 때만 그 경로의 정적 이동 페이지(index.html · .html)가 동작한다
 *  - 필수 공개 주소 `/${slug}`는 반드시 유효한 이동이어야 하고, `/experiences/${slug}`는 걸리면 유효한 이동이어야 한다
 */
export function treeRedirectVerdict(tree, roots, slug, destOk) {
  if (!tree) return false;
  return roots.some(({ root, configs }) => {
    const at = (rel) => tree.get(root ? `${root}/${rel}` : rel);
    const list = [];
    let generic;
    for (const rel of configs) {
      const text = tree.get(rel);
      if (text === undefined) continue;
      const name = rel.split('/').pop();
      const rules = redirectRuleList(name, text);
      if (rules === null) return false; // 못 읽는 라우팅 설정은 통과 근거가 아니다
      if (rules) list.push(...rules); else generic = generic || ruleFileVerdict(name, text, slug, destOk) === true;
    }
    const page = (p) => {
      const text = at(`${p.slice(1)}/index.html`) ?? at(`${p.slice(1)}.html`);
      return text === undefined ? undefined : htmlRedirectVerdict(text, destOk);
    };
    const verdict = (p) => firstRuleForPath(list, p, destOk) ?? page(p);
    const exp = verdict(`/experiences/${slug}`);
    if (exp === false) return false;
    return (verdict(`/${slug}`) ?? (generic || undefined)) === true;
  });
}

const VALID_REDIRECT_STATUS = new Set([301, 302, 307, 308]);
/** GA5: vercel.json은 redirects[].source와 이동 상태인 routes[].src 값만 출발지다(builds[].src 같은 빌드 입력은 남긴다). */
function vercelSourceRanges(text, slugs) {
  let top;
  try { top = acorn.parseExpressionAt(text, 0, { ecmaVersion: 'latest' }); } catch { return []; }
  const get = (o, k) => (o?.type === 'ObjectExpression' ? o.properties.find((p) => p.key?.value === k)?.value : undefined);
  const src = new RegExp(`^\\^?/?(?:experiences/)?(?:${slugs.map(escapeRegExp).join('|')})(?:[/(?]\\S*)?\\$?$`, 'u');
  return [...(get(top, 'redirects')?.elements || []).map((r) => get(r, 'source')),
    ...(get(top, 'routes')?.elements || []).filter((r) => VALID_REDIRECT_STATUS.has(get(r, 'status')?.value)).map((r) => get(r, 'src'))]
    .filter((v) => slugs.length && typeof v?.value === 'string' && src.test(v.value)).map((v) => [v.start + 1, v.end - 1]);
}
/** 카본 A2: 규칙 파일의 출발지만 가린다. */
export function maskRedirectSources(rel, text, slugs) {
  const base = rel.split('/').pop();
  if (/^vercel\.json$/iu.test(base)) return blankRanges(text, vercelSourceRanges(text, slugs));
  const blank = (m, pre, src) => `${pre}${' '.repeat(src.length)}`;
  if (/^_redirects$/iu.test(base)) return text.replace(/^(\s*)((?:\/|https?:)\S*)/gmu, blank);
  let out = text;
  const Q = "['\"`]";
  const VAL = "[^'\"`\\s]";
  const [DST, SRC] = ['destination|dest|to', 'source|from|src|path'].map((k) => String.raw`(?<![\p{L}\p{N}_$])(?:${k})${Q}?\s*:\s*${Q}`);
  for (const slug of slugs) {
    const src = String.raw`(\/?(?:experiences\/)?${escapeRegExp(slug)}(?:\/${VAL}*)?)`;
    const pats = /\.toml$/iu.test(base) ? [String.raw`(^\s*from\s*=\s*["'])${src}(?=["'])`]
      : [
          String.raw`((?:^|[{,\s\[])${Q}?)${src}(?=${Q}?\s*:\s*${Q}${VAL}+${Q})`,
          String.raw`(\[\s*${Q})${src}(?=${Q}\s*,\s*${Q}${VAL}+${Q})`,
          String.raw`(${SRC})${src}(?=${Q}[^{}]*?${DST})`,
          String.raw`(${DST}${VAL}+${Q}[^{}]*?${SRC})${src}(?=${Q})`,
        ];
    for (const p of pats) out = out.replace(new RegExp(p, 'gmu'), blank);
  }
  return out;
}

/**
 * GA4: 위에서부터 reqPath 요청 경로 자체에 실제로 패턴이 맞는 첫 규칙의 판정. 걸리는 규칙이 없으면 undefined.
 * `*`·`(.*)`·`:이름` 조각도 매칭하고, 목적지의 `:이름`은 걸린 값으로 바꿔 본다. 끝 `/`는 플랫폼처럼 있어도 없어도 같고,
 * 끝 `/*`는 그 폴더 자신(`/slug`)도 받는다. `/slug/index.html` 규칙은 `/slug` 요청에 걸리지 않는다.
 */
function firstRuleForPath(list, reqPath, destOk) {
  for (const { from, to, ok, vercel } of list) {
    const names = [];
    let src = from.length > 1 ? from.replace(/\/+$/u, '') : from;
    // r6 GA6: 끝 `/*`(Netlify · _redirects)와 Vercel의 `/:이름*`(path-to-regexp 0개 이상, 앞 슬래시까지 선택)만 폴더 자신(`/slug`)도 받는다.
    // Vercel `/(.*)`는 슬래시가 필수라 `/slug/`와 그 아래만 받으니 일반 조각으로 둔다
    const tailM = src.match(vercel ? /\/(?:\*|:([A-Za-z_]\w*)\*)$/u : /\/\*$/u);
    if (tailM) src = src.slice(0, -tailM[0].length);
    const pat = src.split(/(\(\.\*\)|\*|:[A-Za-z_]\w*[*+]?)/u).map((x, i) => {
      if (i % 2 === 0) return escapeRegExp(x);
      names.push(x[0] === ':' ? x.replace(/\W/gu, '') : 'splat');
      return x[0] !== ':' ? '(.*)' : /\w$/u.test(x) ? '([^/]+)' : '(.+)';
    }).join('');
    if (tailM) names.push(tailM[1] || 'splat');
    const m = new RegExp(`^${pat}${tailM ? '(?:/(.*))?' : ''}/?$`, 'u').exec(reqPath);
    if (!m) continue;
    return ok && destOk(to.replace(/:([A-Za-z_]\w*)\*?/gu, (x, n) => (names.includes(n) ? m[names.indexOf(n) + 1] ?? '' : x)));
  }
  return undefined;
}
/**
 * GA3·GA4: 두 공개 주소를 따로 판정한다. 필수 공개 주소 `/${slug}`는 걸리는 첫 규칙이 유효한 이동이어야 true,
 * `/experiences/${slug}`는 걸리면 유효한 이동이어야 한다(하나라도 4xx · 200 재작성 · 무효 목적지면 false). `/${slug}`가 미매칭이면 undefined.
 */
function firstRuleVerdict(list, slug, destOk) {
  const [main, exp] = [`/${slug}`, `/experiences/${slug}`].map((p) => firstRuleForPath(list, p, destOk));
  if (main === false || exp === false) return false;
  return main === true ? true : undefined;
}
/** 규칙 파일을 위에서부터의 { from, to, ok } 목록으로 읽는다. 순서 규칙이 없는 형식이면 undefined, 못 읽으면 null. */
function redirectRuleList(rel, text) {
  const base = rel.split('/').pop();
  if (/^_redirects$/iu.test(base)) {
    return text.split(/\r?\n/u).map((line) => line.replace(/(?:^|\s)#.*$/u, '').trim().split(/\s+/u))
      .filter(([from, to, ...rest]) => from.startsWith('/') && to && ![to, ...rest].some((x) => /^[\w-]+=/u.test(x)))
      .map(([from, to, st]) => ({ from, to, ok: st === undefined || /^30[1278]!?$/u.test(st) }));
  }
  if (/\.toml$/iu.test(base)) {
    const val = (b, k) => b.match(new RegExp(String.raw`^\s*${k}\s*=\s*["']?([^"'\s#]+)`, 'mu'))?.[1] || '';
    return text.split(/^\s*\[\[redirects\]\]\s*$/mu).slice(1).filter((b) => val(b, 'from') && !/^\s*(?:conditions|query)\s*=/mu.test(b))
      .map((b) => ({ from: val(b, 'from'), to: val(b, 'to'), ok: VALID_REDIRECT_STATUS.has(Number(val(b, 'status') || 301)) }));
  }
  if (/^vercel\.json$/iu.test(base)) {
    let j;
    try { j = JSON.parse(text.replace(/^\uFEFF/u, '')); } catch { return null; }
    return (Array.isArray(j?.redirects) ? j.redirects : []).filter((x) => typeof x?.source === 'string' && !x.has && !x.missing)
      .map((x) => ({ from: x.source, to: typeof x.destination === 'string' ? x.destination.trim() : '', ok: x.statusCode === undefined || VALID_REDIRECT_STATUS.has(x.statusCode), vercel: true }));
  }
  return undefined;
}

/**
 * GC6: 규칙 파일의 「출발 경로」 자리에서만 슬러그를 찾는다.
 *  - JS/JSON 객체 키: `'slug': …`, `"/slug/": …`, `'/experiences/slug': …`
 *  - JSON·JS의 source/from 값: `"source": "/slug/(.*)"`, `from: '/slug'`
 *  - `_redirects`: 줄 첫 칸이 `/slug…`
 *  - `netlify.toml`: `from = "/slug…"`
 */
export function redirectRuleMatches(rel, text, slug, destOk = () => true) {
  return ruleFileVerdict(rel, text, slug, destOk) === true;
}
function ruleFileVerdict(rel, text, slug, destOk) {
  // GD19: 슬러그 「루트 진입점」(/slug, /slug/, /slug/*, /slug/index.html, /experiences/slug…)과 유효한 목적지가 함께 있는 규칙만 인정
  const s = escapeRegExp(slug);
  // GA52: `/slug/:id`처럼 하위 조각이 필수인 매개변수 규칙은 `/slug` 자체 요청을 받지 못하니 루트로 인정하지 않는다
  // r6 GA6: Vercel식 `/slug/(.*)`는 슬래시가 필수라 `/slug` 자체를 받지 못하니 루트 진입점이 아니다
  const root = String.raw`\/?(?:experiences\/)?${s}(?:\/(?:\*|index\.html)?)?`;
  const Q = String.raw`(['"${'`'}]?)`; // 선택 따옴표
  const QQ = String.raw`(['"${'`'}])`; // 필수 따옴표
  const DEST = String.raw`[^'"${'`'}\s]+`;
  const SRC = '(?:source|from|src|path)';
  const DST = '(?:destination|dest|to)';
  const base = rel.split('/').pop();
  const list = redirectRuleList(rel, text);
  if (list === null) return false;
  if (list) return firstRuleVerdict(list, slug, destOk);
  const body = /\.json$/iu.test(base) ? text : stripJsComments(text);
  const hit = (re, g) => [...body.matchAll(re)].some((m) => destOk(m[g]));
  const key = new RegExp(String.raw`(?:^|[{,\s\[])${Q}${root}\1\s*:\s*${QQ}(${DEST})\2`, 'gmu');
  const pair = new RegExp(String.raw`${Q}${SRC}\1\s*:\s*${QQ}${root}\2[^{}]*?${Q}${DST}\3\s*:\s*${QQ}(${DEST})\4`, 'gmu');
  const pairRev = new RegExp(String.raw`${Q}${DST}\1\s*:\s*${QQ}(${DEST})\2[^{}]*?${Q}${SRC}\4\s*:\s*${QQ}${root}\5`, 'gmu');
  const tuple = new RegExp(String.raw`\[\s*${QQ}${root}\1\s*,\s*${QQ}(${DEST})\2`, 'gmu');
  return hit(key, 3) || hit(pair, 5) || hit(pairRev, 3) || hit(tuple, 3) || undefined;
}

export function checkRedirects({ repoRoot, mainTree, mainHead, targets, targetInfo, publicSlugs, privateSlugs, violations }) {
  // 공개 이력 experiences/<slug> → 리다이렉트 등록 필수
  const privateSet = new Set((privateSlugs || []).map(String));
  const publicSet = new Set((publicSlugs || []).map(String));
  const sources = [...mainTree].filter(([p, e]) => e.type === 'blob' && e.mode !== '120000' && within(p, REDIRECT_ROOT));
  const sourceBlobs = readBlobs(repoRoot, sources.map(([, e]) => e.sha));
  for (const [p, e] of sources) if (!sourceBlobs.has(e.sha) && isRedirectRuleFile(p)) violations.push({ rule: 'unreadable_blob', repo: 'appsscript', file: p, sha: e.sha });
  const files = sources.map(([p, e]) => [p, sourceBlobs.get(e.sha)]).filter(([, b]) => b);
  // GA1: 빌드 전 정적 게시 트리. 생성기가 실제로 불리면 이 트리 대신 실행 뒤 최종 트리만 본다
  const staticTree = new Map(files.map(([p, b]) => [p, decodeTextBlob(b) ?? '']));
  const consumerFiles = [...mainTree].filter(([p, e]) => e.type === 'blob' && isBuildConsumerFile(p) && !(within(p, REDIRECT_ROOT) && isRedirectRuleFile(p)));
  const consumerBlobs = readBlobs(repoRoot, consumerFiles.map(([, e]) => e.sha));
  const consumers = consumerFiles.map(([p, e]) => ({ file: p, text: consumerCode(p, decodeTextBlob(consumerBlobs.get(e.sha)) || '') }));
  const declaredRoots = declaredPublishRoots(staticTree, consumers);
  // r6 GA4: 배포가 밝힌 REDIRECT_ROOT 밖 게시 폴더(예: 저장소 루트의 public/)와 그 규칙 파일도 빌드 전 트리 · 실행 트리에 그대로 놓는다
  const outsideKeep = (p) => !within(p, REDIRECT_ROOT) && declaredRoots.some(({ root, configs }) => configs.includes(p) || (root && !within(root, REDIRECT_ROOT) && within(p, root)));
  const outside = [...mainTree].filter(([p, e]) => e.type === 'blob' && e.mode !== '120000' && outsideKeep(p));
  if (outside.length) {
    const ob = readBlobs(repoRoot, outside.map(([, e]) => e.sha));
    for (const [p, e] of outside) {
      const b = ob.get(e.sha);
      if (!b) { if (isRedirectRuleFile(p)) violations.push({ rule: 'unreadable_blob', repo: 'appsscript', file: p, sha: e.sha }); continue; }
      files.push([p, b]);
      staticTree.set(p, decodeTextBlob(b) ?? '');
    }
  }
  // GA5: 배포가 밝힌 게시 폴더가 있으면 그 폴더(와 그 플랫폼이 읽는 규칙 파일)만, 없으면 기준 폴더(REDIRECT_ROOT · 생성기 작업 폴더) 아래 public/이 있으면 public/, 없으면 기준 폴더 자체만 게시 루트다
  const publishRoots = (tree, bases) => (declaredRoots.length ? declaredRoots : [...new Set(bases)].map((b) => {
    const pub = b ? `${b}/public` : 'public';
    return fallbackPublishRoot([...(tree?.keys() || [])].some((k) => k.startsWith(`${pub}/`)) ? pub : b);
  }));
  // GA30: 플랫폼이 직접 읽는 라우팅 설정은 그대로, build.* 생성기는 다른 빌드·배포 진입점이 실제로 부를 때만 인정한다
  // r6 GA2: 같은 배포 단위(package.json 스크립트 하나 · 진입 파일 하나)에서 이어 실행되는 생성기들은 호출 순서대로 같은 작업 트리에 누적 실행한
  // 최종 트리 하나로 판정하고, 생성기를 부르는 모든 배포 단위의 최종 트리가 각각 이동을 만들어야 한다
  // r6 GA1: 인자 · 실행기 옵션을 확정하지 못한 생성기 실행이 하나라도 있으면 그 단위의 최종 트리를 만들 수 없어 빌드 전 규칙으로 통과하지 않는다
  const generators = files.filter(([p]) => within(p, REDIRECT_ROOT) && REDIRECT_BUILD.test(p.split('/').pop()));
  const deps = generators.length ? generatorLocalDeps(repoRoot, mainTree, generators).filter(([p]) => !files.some(([f]) => f === p)) : [];
  const units = new Map();
  for (const [p] of generators) for (const run of buildGeneratorConsumed(p, consumers)) units.set(run.unit, [...(units.get(run.unit) || []), run]);
  const blobAt = (rel) => { const e = mainTree.get(rel); return e && e.type === 'blob' && e.mode !== '120000' ? readBlobs(repoRoot, [e.sha]).get(e.sha) : undefined; };
  const extraFor = (run) => {
    const opts = resolveRunnerOptions(run, (rel) => !!blobAt(rel));
    if (!opts) return null;
    const optFiles = opts.files.map((rel) => [rel, blobAt(rel)]);
    return { node: opts.node, files: [...optFiles, ...generatorLocalDeps(repoRoot, mainTree, optFiles.filter(([rel]) => JS_EXT.test(rel)))] };
  };
  const seqs = new Map();
  for (const runs of units.values()) {
    const seq = runs.sort((a, b) => a.pos - b.pos);
    seqs.set(JSON.stringify(seq.map((r) => [r.gen, r.cwd, r.args, r.node, r.runner])), seq);
  }
  const finals = [...seqs.values()].map((seq) => {
    const tree = runRedirectSequence(seq, [...files, ...deps], extraFor);
    return { tree, roots: publishRoots(tree, [REDIRECT_ROOT, ...seq.map((r) => r.cwd)]) };
  });
  if (!finals.length) finals.push({ tree: staticTree, roots: publishRoots(staticTree, [REDIRECT_ROOT]) });
  // C2: 폴더 대신 하위 파일 경로로 넘겨도 슬러그를 뽑는다
  const slugTargets = new Map();
  for (const t of targets) {
    const m = t.match(/^experiences\/([^/]+)(?:\/|$)/u);
    if (m) { if (!slugTargets.has(m[1])) slugTargets.set(m[1], t); }
    else if (publicSet.has(t)) slugTargets.set(t, t);
  }
  for (const s of publicSet) if (!slugTargets.has(s)) slugTargets.set(s, s);
  targetInfo.redirectSlugs = [...slugTargets.keys()];
  let from = null;
  const destOk = (dest) => {
    let d = String(dest || '').trim();
    if (!d) return false;
    d = d.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/iu, '').split(/[?#]/u)[0].replace(/^\/+/u, '').replace(/\/+$/u, '');
    if (!d) return true;
    if (targets.some((t) => within(d, t) || within(`experiences/${d}`, t))) return false;
    const sub = `experiences/${d.replace(/^experiences\//u, '')}`;
    const ds = sub.split('/')[1];
    if (ds === from || !slugTargets.has(ds)) return ds !== from;
    return ![sub, `${sub}/index.html`, `${sub}.html`].some((p) => mainHead.has(p) && !mainTree.has(p)) && mainTree.has(`experiences/${ds}/index.html`);
  };
  for (const [slug, t] of slugTargets) {
    from = slug;
    const dir = `experiences/${slug}`;
    const isExperience = t.startsWith(`${dir}`) && t !== slug;
    if (isExperience) {
      // 체험의 공개 진입점이 후보 트리에서 사라질 때만 리다이렉트가 필요하다(폴더 전체 삭제, 또는 index.html 삭제)
      const remainsAny = [...mainTree.keys()].some((p) => within(p, dir));
      const entryGone = mainHead.has(`${dir}/index.html`) && !mainTree.has(`${dir}/index.html`);
      if (remainsAny && !entryGone) continue;
    }
    const needs = isExperience ? (!privateSet.has(slug) || publicSet.has(slug)) : true;
    if (!needs) continue;
    if (!finals.every(({ tree, roots }) => treeRedirectVerdict(tree, roots, slug, destOk))) {
      violations.push({ rule: 'legacy_redirect_missing', target: t, slug, where: REDIRECT_ROOT });
    }
  }
}

export { blankRanges };
