import bridge from '../lib/cortex-native-bridge.cjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  CANONICAL, FINGERPRINT_CHECKSUM, FINGERPRINT_SQL, MIGRATION_TOOL_CANDIDATES,
  decodeTextBlob, defaultRemoteCheck, git, lsTree, readBlobs, repoIdentity, sanitizeDeep, validateMigrationChecksum,
} from './git-tree.mjs';
import { idempotentL0Bundle } from './l0-bundle.mjs';
import { JS_EXT, escapeRegExp, extractModuleRefs, moduleCandidates, relToRoot, within } from './module-refs.mjs';
import { REDIRECT_ROOT, blankRanges, checkRedirects, isRedirectRuleFile, maskRedirectSources } from './redirect-check.mjs';

// GA1: 문자 참조는 parse5가 쓰는 WHATWG HTML5 디코더(entities) 그대로 푼다(명명 참조 전체 · 속성 규칙 · 단일 패스 · U+FFFD)
const parse5Req = createRequire(createRequire(import.meta.url).resolve('parse5'));
const { decodeHTML, decodeHTMLAttribute } = parse5Req('entities');

export const EXIT_PASS = 0;
export const EXIT_BLOCK = 2;

const BOUNDARY_BEFORE = '(?<![A-Za-z0-9_-])';
const BOUNDARY_AFTER = '(?![A-Za-z0-9_-])';
const BINARY_EXT = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|mp[34]|m4[av]|mov|avi|mkv|webm|wav|flac|ogg|opus|aac|woff2?|ttf|otf|eot|zip|gz|tgz|7z|rar|pdf|exe|dll|node|wasm|so|dylib|bin|onnx|glb|fbx|blend|hdr|exr|ktx2|basis|db|sqlite|asar|pak|jar|class)$/i;
const SQL_NAME = /^supabase\/migrations\/\d{14}_.+_c(\d+)\.sql$/u;
const L0_SCHEMA = 'supabase/L0_스키마.sql';
const MIGRATION_PART = /^supabase\/migrations\/[^/]+\.sql$/u;

// ───────────────────────── 대상·토큰 ─────────────────────────

function hitsTarget(p, t) { return moduleCandidates(p).some((c) => within(c, t)); }

/** 대상 하나의 경계 토큰 목록. 숫자 슬러그는 경로 문맥으로만 잡는다. */
function targetRules(target, isDir) {
  const tokens = new Set([target]);
  const base = target.split('/').pop();
  const parent = target.includes('/') ? target.slice(0, target.lastIndexOf('/')) : '';
  const parentBase = parent.split('/').pop();
  const extra = [];
  if (isDir) {
    if (/^\d+$/.test(base)) {
      if (parentBase) extra.push(`${escapeRegExp(parentBase)}(?:[\\\\/]|['"\`]\\s*[,+]\\s*['"\`])${escapeRegExp(base)}`);
    } else {
      tokens.add(base);
    }
  } else {
    tokens.add(base);
    const stem = base.replace(/\.[^.]+$/, '');
    if (parentBase && stem && stem !== base) tokens.add(`${parentBase}/${stem}`);
    if (/\.py$/iu.test(base)) {
      const segs = target.replace(/\.py$/iu, '').split('/');
      const last = escapeRegExp(segs[segs.length - 1]);
      for (let i = 0; i < segs.length - 1; i += 1) {
        extra.push(segs.slice(i).map(escapeRegExp).join('\\.'));
        extra.push(String.raw`from\s+${segs.slice(i, -1).map(escapeRegExp).join('\\.')}\s+import\s*(?:\((?:[^)#]|#[^\n]*\n)*?|\s(?:\\\r?\n|[^\n;(#])*?)(?<![\p{L}\p{N}_])${last}`);
      }
    }
  }
  return { literals: [...tokens], extra };
}

export function targetTokens(target, isDir) {
  const { literals, extra } = targetRules(target, isDir);
  return [...literals.map(escapeRegExp), ...extra];
}

export function boundaryRegex(tokens) {
  return new RegExp(`${BOUNDARY_BEFORE}(?:${tokens.join('|')})${BOUNDARY_AFTER}`, 'gu');
}

// ───────────────────────── 본 검사 ─────────────────────────

function normalizeTarget(t) {
  const s = String(t || '').replace(/\\/g, '/').replace(/\/+$/, '').replace(/^\.\//, '');
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) return null;
  return s;
}

function maskLocalSpecs(text, specs) {
  return !specs.size ? text : text.replace(/((?:\bfrom|\bimport|\brequire(?:\.resolve)?)\s*\(?\s*)(['"`])([^'"`\n]+)\2/gu, (m, pre, q, spec) => (specs.has(spec) ? `${pre}${q}${' '.repeat(spec.length)}${q}` : m));
}

function isSealedMigration(rel, candEntry, headTree, sealedOk) {
  const m = rel.match(SQL_NAME);
  if (!m || Number(m[1]) > 18) return false;
  const headEntry = headTree.get(rel);
  if (!headEntry || headEntry.sha !== candEntry.sha) return false;
  return sealedOk(rel, candEntry.sha);
}

/**
 * SYNK-talk의 합본(supabase/L0_스키마.sql)이 supabase/migrations/*.sql을 파일명 오름차순으로
 * 구분자 없이 이어 붙인 바이트, 또는 거기에 합본 도구의 멱등화 규칙(l0-bundle.mjs)만 얹은 바이트와
 * 1바이트도 다르지 않을 때만 참이다(마이그레이션_합본.js 규칙).
 * 그때 합본의 내용은 조각 파일과 거기서 정해지는 가드 문구뿐이고, 조각은 봉인 규칙 ③을 통과하지 못하면 개별로 전수 스캔되므로
 * 합본을 다시 볼 까닭이 없다. 조각 밖 바이트가 하나라도 섞이거나, 글로 읽지 못하는 조각이 있거나,
 * 대상 토큰이 조각 경계에 걸쳐 합본에서만 이어지면 거짓이 되어 합본 전체를 스캔한다(Fail-Closed).
 */
function isExactMigrationBundle(repoRoot, tree, entry, combined) {
  const parts = [...tree].filter(([rel, e]) => e.type === 'blob' && MIGRATION_PART.test(rel))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (!parts.length) return false;
  const blobs = readBlobs(repoRoot, [entry.sha, ...parts.map(([, e]) => e.sha)]);
  const bundle = blobs.get(entry.sha);
  if (!bundle || parts.some(([, e]) => !blobs.has(e.sha))) return false;
  if (tokenSpansParts(parts.map(([, e]) => decodeTextBlob(blobs.get(e.sha))), combined)) return false;
  const raw = Buffer.concat(parts.map(([, e]) => blobs.get(e.sha)));
  if (raw.equals(bundle)) return true;
  try { return idempotentL0Bundle(raw).equals(bundle); } catch { return false; }
}

const PART_EDGE = 512;

/**
 * 조각 경계를 걸친 토큰이 있는가(읽지 못한 조각 null도 참). 한 조각 안에서 끝나는 토큰은 그 조각의 봉인 · 전수 스캔이 맡으므로 세지 않는다.
 * 앞쪽 창은 이어 붙인 글의 꼬리라서, 짧은 조각 여럿에 나뉜 토큰도 본다.
 */
function tokenSpansParts(texts, combined) {
  let tail = '';
  for (const text of texts) {
    if (text === null) return true;
    const edge = tail.length;
    const joined = tail + text.slice(0, PART_EDGE);
    combined.lastIndex = 0;
    for (let m = combined.exec(joined); m && m.index < edge; m = combined.exec(joined)) {
      if (m.index + m[0].length > edge) return true; // 앞 조각 끝에서 정확히 끝나는 토큰은 앞 조각 안의 토큰이다
      combined.lastIndex = m.index + 1;
    }
    tail = (tail + text.slice(-PART_EDGE)).slice(-PART_EDGE);
  }
  return false;
}

/**
 * 실행되지 않는 기록 마크다운 후보(docs · 리다이렉트 안내 · qa 조사 기록)의 종류: 'docs' | 'qa' | null. 점 폴더(.claude 등) ·
 * 에이전트 지시 파일 · 일반 파일(100644)이 아닌 것은 계속 본다. qa 아래(리다이렉트 폴더의 qa 포함)는 HEAD와 sha가 같고 HEAD에서도
 * 100644인 기존 기록만 후보이고, 그때도 삭제 대상을 직접 가리키는 경로가 있으면 막는다(findQaDirectTargetViolation).
 * GA2: 리다이렉트 폴더의 마크다운도 이 한 곳에서만 면제한다. 본문이 #!로 시작하면 부르는 쪽이 후보에서도 뺀다.
 */
function recordMarkdownKind(rel, entry, headEntry) {
  if (entry.mode !== '100644' || /(?:^|\/)(?:\.[^/]+\/|(?:AGENTS|CLAUDE|SKILL)\.md$)/iu.test(rel)) return null;
  if (/(?:^|\/)qa\/.*\.md$/iu.test(rel)) return headEntry?.sha === entry.sha && headEntry.mode === '100644' ? 'qa' : null;
  // 리다이렉트 폴더의 안내 문서만 면제한다. public/ 아래는 실제 게시 산출물이라 .md라도 전수 스캔한다
  if (/^docs\/.*\.md$/iu.test(rel) || (within(rel, REDIRECT_ROOT) && !within(rel, `${REDIRECT_ROOT}/public`) && /\.md$/iu.test(rel))) return 'docs';
  return null;
}

/** 유효한 %XX UTF-8 묶음만 푼다(풀리지 않는 묶음은 그대로). */
function percentDecoded(text) {
  return text.replace(/(?:%[0-9A-Fa-f]{2})+/g, (m) => { try { return decodeURIComponent(m); } catch { return m; } });
}

/** GA4: 구조화 링크(# · ?에서 미리 끊지 않는다). 각 패턴의 원시 링크는 첫 번째로 잡힌 묶음이다. */
const QA_STRUCTURED_LINK_PATTERNS = [
  /\]\(\s*(?:<([^>\r\n]+)>|((?:[^\s()]|\([^\s()]*\))+))/gu, // [글](경로) · [글](<경로>) · 한 단계 괄호 file(1).html
  /^\s*\[[^\]]+\]:\s*(?:<([^>\r\n]+)>|(\S+))/gmu, // [이름]: 경로
  /\b(?:href|src|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/giu, // 따옴표 있는(속성값 안 줄바꿈 허용) · 없는 속성
];
/**
 * 구조화 링크를 가린 본문에서만 찾는 독립 상대 경로 토큰. ./ · ../로 시작하거나 앞 일반 조각(한글 · % 폴더 이름 포함) 뒤 중간에
 * /./ · /../(\ 포함)가 든 경로를 통째로 잡는다(`sub/../../../x`는 전체를 풀어야 대상에 닿고, `archive/../../x`는 대상 밖이다).
 * 토큰은 줄 처음이나 공백 · 따옴표 · 괄호 · 셸 구분자(&& · ; · |) · : · = · , 바로 뒤에서만 시작하고 그 구분자에서 끝난다
 * (`pwd&&../../x&&echo`, `--out=../../x`). 앞에 / · \가 붙은 경로 중간 조각과 스킴(https: 등) 뒤의 경로는 잡지 않는다.
 * 시작을 구분자 뒤로만 두어 긴 한 줄에서도 선형 시간에 끝난다.
 */
const QA_BARE_DELIMS = '\\s"\'`<>()[\\];|&:,=';
const QA_BARE_SEG = `[^${QA_BARE_DELIMS}\\\\/]+`;
const QA_BARE_PATH_TOKEN = new RegExp(`(?<![^${QA_BARE_DELIMS}])((?:${QA_BARE_SEG}[\\\\/])*\\.\\.?(?:[\\\\/]${QA_BARE_SEG})+)`, 'gu');
/** CommonMark 백슬래시 이스케이프(ASCII 문장부호 중 경로 구분자 \ · / · .는 빼고). */
const MARKDOWN_ESCAPE = /\\([!"#$%&'()*+,\-:;<=>?@[\]^_`{|}~])/gu;
const NON_PATH_LINK = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\/\/|#)/u; // https: · mailto: · data: · javascript: · //호스트 · #조각

/**
 * GA2: 한 줄의 HTML 문자 참조를 한 번 푼다. 탭은 그대로 두고, 참조에서 풀려 나온 CR · LF만 공백으로 바꿔 단어 경계와 줄 번호를 지킨다
 * (원문 줄 끝 CRLF의 CR은 먼저 뗀다).
 */
const decodeHtmlLineKeepWs = (rawLine) => {
  const body = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
  return decodeHTML(body).replace(/[\r\n]+/gu, ' ');
};

/** 구간을 공백으로 가리되 줄바꿈은 남겨 줄 번호를 지킨다. */
const maskKeepLines = (text, ranges) => {
  let out = text;
  for (const [a, b] of ranges) out = out.slice(0, a) + out.slice(a, b).replace(/[^\n]/gu, ' ') + out.slice(b);
  return out;
};

/**
 * GM1: 기존 qa 조사 기록 마크다운이 삭제 대상을 직접 경로로 가리키는가. 산문 속 단순 이름 언급(「solo-backup 이라는 모델」)은 세지 않고,
 * ① 대상 경로 자체(experiences/solo-backup, 최상위 대상은 앞에 / · ./ · ../가 붙은 꼴)를 원문 · %XX 디코딩 · HTML 문자 참조 디코딩 본문에서 찾고,
 * ② 마크다운 · 참조형 링크 · href/src/action을 먼저 뽑아 각 후보를 브라우저 해석 순서(속성 규칙 문자 참조 → 탭 · 개행 제거 →
 *    마크다운 이스케이프 → ? · # 떼기 → %XX → 저장소 루트 기준 해석)로 풀고,
 * ③ 그 구간을 가린 나머지 본문은 줄마다 문자 참조를 한 번 푼 뒤 독립 상대 경로 토큰을 뽑아(다시 풀지 않는다) 같은 방식으로 해석해,
 * 대상 안에 닿는 것을 위반으로 돌려준다. 줄 번호는 모두 원문 줄 번호다.
 */
export function findQaDirectTargetViolation(which, rel, text, targets) {
  const out = [];
  const seen = new Set();
  const addAtLine = (line, target, token) => {
    const k = `${target}\0${line}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ rule: 'boundary_token', repo: which, file: rel, line, target, token });
  };
  const add = (view, index, target, token) => addAtLine(view.slice(0, index).split('\n').length, target, token);
  const dir = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);

  // ① 명시적 대상 경로: 원문 · %XX · 문자 참조(탭 보존, 풀린 개행은 공백) · 문자 참조 뒤 %XX
  const htmlSpaceText = text.split('\n').map(decodeHtmlLineKeepWs).join('\n');
  const views = [...new Set([text, percentDecoded(text), htmlSpaceText, percentDecoded(htmlSpaceText)])];
  const explicit = targets.map((t) => ({
    t,
    re: t.includes('/')
      ? new RegExp(`${BOUNDARY_BEFORE}${t.split('/').map(escapeRegExp).join('[\\\\/]+')}${BOUNDARY_AFTER}`, 'gu')
      : new RegExp(`(?:^|[^A-Za-z0-9_.-])(?:\\.{1,2}[\\\\/]|[\\\\/])+${escapeRegExp(t)}${BOUNDARY_AFTER}`, 'gmu'),
  }));
  for (const view of views) {
    for (const { t, re } of explicit) {
      re.lastIndex = 0;
      for (const m of view.matchAll(re)) add(view, m.index, t, m[0].trim());
    }
  }

  // ② · ③ 링크 후보: 브라우저 해석 순서로 풀어 저장소 루트 기준 경로로
  const normalizeQaCandidate = (raw, { isMarkdown = false, alreadyHtmlDecoded = false } = {}) => {
    // 문자 참조(한 번, 이미 풀었으면 다시 풀지 않는다) → URL 파서처럼 탭 · CR · LF 제거 → 마크다운 링크면 백슬래시 이스케이프 풀기
    let entityDecoded = alreadyHtmlDecoded ? raw.trim() : decodeHTMLAttribute(raw).replace(/[\t\r\n]+/gu, '').trim();
    if (isMarkdown) entityDecoded = entityDecoded.replace(MARKDOWN_ESCAPE, '$1');
    if (!entityDecoded || NON_PATH_LINK.test(entityDecoded)) return null;
    const withoutQueryHash = entityDecoded.split(/[?#]/u)[0].trim();
    if (!withoutQueryHash) return null;
    const clean = percentDecoded(withoutQueryHash).replace(/\\/g, '/');
    if (!clean || NON_PATH_LINK.test(clean)) return null;
    const resolved = clean.startsWith('/') ? path.posix.normalize(clean.replace(/^\/+/u, '')) : relToRoot(dir, clean);
    if (!resolved || resolved === '.' || resolved === '..' || resolved.startsWith('../')) return null;
    return resolved;
  };
  const hitTargets = (raw, opts) => {
    const resolved = normalizeQaCandidate(raw, opts);
    return resolved ? targets.filter((t) => within(resolved, t) || hitsTarget(resolved, t)) : [];
  };
  const structuredRanges = [];
  QA_STRUCTURED_LINK_PATTERNS.forEach((pattern, i) => {
    const isMarkdown = i < 2; // 인라인 · 참조 정의는 마크다운, 마지막은 HTML 속성
    for (const m of text.matchAll(pattern)) {
      structuredRanges.push([m.index, m.index + m[0].length]);
      const raw = m[1] ?? m[2] ?? m[3];
      if (!raw) continue;
      for (const t of hitTargets(raw, { isMarkdown })) add(text, m.index + m[0].indexOf(raw), t, raw);
    }
  });
  const unlinkedText = maskKeepLines(text, structuredRanges);
  unlinkedText.split('\n').forEach((rawLine, lineIdx) => {
    const decodedLine = decodeHtmlLineKeepWs(rawLine);
    for (const m of decodedLine.matchAll(QA_BARE_PATH_TOKEN)) {
      for (const t of hitTargets(m[1], { alreadyHtmlDecoded: true })) addAtLine(lineIdx + 1, t, m[1]);
    }
  });
  return out;
}

/**
 * 동적 경로의 앞조각 p가 대상 t를 향할 수 있는가. 폴더 경계로 비교하되, `'experiences/ge' + n`처럼
 * 첫 폴더 아래 어느 단계든 이름을 잘라 붙이는 조립은 잡는다. 첫 폴더에도 못 미치는 짧은 글자(`p${n}.html`의 p)는 대상과 무관하다.
 */
export function towardTarget(p, t) {
  const firstSlash = t.includes('/') ? t.indexOf('/') + 1 : 1;
  return within(t, p) || within(p, t) || Boolean(p && p.length >= firstSlash && t.startsWith(p));
}

/** 동적 참조의 앞조각이 이미 대상 자신이나 그 안이면 그 경로(뒤에 무엇이 붙어도 대상 내부 직접 참조다). 범용 상위 폴더 로더는 undefined. */
function prefixInsideTarget(ref, t) {
  return ref.prefixes.map((p) => p.replace(/\/+$/, '')).find((clean) => clean && (hitsTarget(clean, t) || within(clean, t)));
}

const DYNAMIC_RULES = new Set(['dynamic_import_or_concat', 'dynamic_path_toward_target']);

function assertHeadTree(headTree) {
  if (headTree != null && typeof headTree.get !== 'function') throw new TypeError('headTree.get must be a function');
}

/**
 * --기존동적참조감사됨: HEAD와 blob이 같고 지금 · HEAD 모두 일반 파일(100644)인 파일에서 걸린 것이 동적 로더뿐일 때만 그 위반을 뺀다
 * (다른 위반이 하나라도 있으면 모두 남긴다). 실행 비트(100755)나 #! 본문 파일은 빼지 않는다 — scanRepoTree는 본문을 읽어
 * #!가 아닌 파일만 auditedCandidates로 넘기고, 그 집합이 오면 거기 든 파일만 뺀다.
 */
export function dropAuditedHeadDynamic({ which, tree, headTree, violations, stats = {}, auditedCandidates = null }) {
  assertHeadTree(headTree);
  const flagged = new Set(violations.filter((v) => v.repo === which && !DYNAMIC_RULES.has(v.rule)).map((v) => v.file));
  const keep = (v) => {
    if (v.repo !== which || !DYNAMIC_RULES.has(v.rule) || flagged.has(v.file)) return true;
    const now = tree.get(v.file); const head = headTree?.get(v.file);
    return !now || !head || now.sha !== head.sha || now.mode !== '100644' || head.mode !== '100644'
      || (auditedCandidates !== null && !auditedCandidates.has(v.file));
  };
  // 제자리 압축: 수십만 건을 인자로 펼치면 RangeError가 난다
  let w = 0;
  for (let i = 0; i < violations.length; i += 1) if (keep(violations[i])) violations[w++] = violations[i];
  const dropped = violations.length - w;
  violations.length = w;
  stats.auditedHeadDynamicSkipped = (stats.auditedHeadDynamicSkipped ?? 0) + dropped;
}

// Keep the exact JS match and line mapping. Rust rejects views with no
// possible literal hit. Numeric and Python rules also have regex alternatives.
function boundaryBatch(repoRoot, targets, targetInfo, tokenRes, combined, violations) {
  const rules = targets.map(t => targetRules(t, targetInfo.get(t).isDir));
  const tokens = [...new Set(rules.flatMap(r => r.literals))];
  const regexOnly = rules.some(r => r.extra.length);
  let pending = [], bytes = 0;
  function flush() {
    if (!pending.length) return;
    let hits;
    if (!regexOnly && tokens.length && (bytes >= 64 * 1024 || pending.length >= 64 || process.env.SYNK_CORTEX_NATIVE === 'require')) {
      const reply = bridge.runNativeCommandSync({
        workspaceRoot: path.resolve(import.meta.dirname, '../..'), cmd: 'purge-scan',
        payload: { tokens, texts: pending.map(p => p.view) },
        jsFallback: () => null,
      });
      if (reply.meta.engine === 'rust') {
        hits = reply.result?.hits;
        if (!reply.ok || !Array.isArray(hits) || hits.length !== pending.length || !hits.every(v => typeof v === 'boolean')) {
          throw new Error('CORTEX_INVALID_PURGE_RESULT');
        }
      }
    }
    // Reinsert boundary findings at the same position as the streaming verifier.
    const start = pending[0].at;
    const tail = violations.splice(start);
    let cursor = 0;
    for (const [index, { view, at, file, repo }] of pending.entries()) {
      while (cursor < at - start) violations.push(tail[cursor++]);
      if (hits && !hits[index]) continue;
      combined.lastIndex = 0;
      if (!combined.test(view)) continue;
      for (const { target, re } of tokenRes) {
        re.lastIndex = 0;
        const m = re.exec(view);
        if (m) violations.push({ rule: 'boundary_token', repo, file, line: view.slice(0, m.index).split('\n').length, target, token: m[0] });
      }
    }
    while (cursor < tail.length) violations.push(tail[cursor++]);
    pending = [];
    bytes = 0;
  }
  return { flush, add(repo, file, view) {
    const size = Buffer.byteLength(view);
    if (bytes + size > 4 * 1024 * 1024 || pending.length >= 4096) flush();
    pending.push({ view, at: violations.length, file, repo });
    bytes += size;
  } };
}

export function scanRepoTree({ repoRoot, which, tree, headTree, targets, targetInfo, isMainRepo, violations, sealedOk, stats = {}, allowAuditedHeadDynamic = false }) {
  assertHeadTree(headTree);
  headTree ??= new Map();
  stats.scannedFiles ??= 0;
  stats.sealedSkipped ??= 0;
  stats.auditedHeadDynamicSkipped ??= 0;
  const auditHead = isMainRepo && allowAuditedHeadDynamic;
  const tokenRes = targets.map((t) => ({ target: t, re: boundaryRegex(targetTokens(t, targetInfo.get(t).isDir)) }));
  const combined = boundaryRegex(targets.flatMap((t) => targetTokens(t, targetInfo.get(t).isDir)));
  const scanList = [];
  const records = new Map(); // ② 비실행 기록 문서 후보 → 'docs' | 'qa'(본문이 #!로 시작하면 다시 본다)
  const auditedCandidates = new Set(); // GM2: 감사 면제 후보(HEAD와 같은 100644 · 비#! 파일)
  for (const [rel, e] of tree) {
    if (e.type !== 'blob') continue;
    if (isMainRepo && targets.some((t) => within(rel, t))) continue; // ① 삭제 대상 자신
    if (!isMainRepo && isSealedMigration(rel, e, headTree, sealedOk)) { stats.sealedSkipped += 1; continue; } // ③ 봉인된 과거 마이그레이션
    if (!isMainRepo && rel === L0_SCHEMA && isExactMigrationBundle(repoRoot, tree, e, combined)) { stats.sealedSkipped += 1; continue; } // ④ 조각과 바이트가 같은 합본
    if (BINARY_EXT.test(rel)) continue;
    const recordKind = recordMarkdownKind(rel, e, headTree.get(rel));
    if (recordKind) records.set(rel, recordKind);
    scanList.push([rel, e]);
  }
  const blobs = readBlobs(repoRoot, scanList.map(([, e]) => e.sha));
  const batch = boundaryBatch(repoRoot, targets, targetInfo, tokenRes, combined, violations);
  for (const [rel, e] of scanList) {
    const buf = blobs.get(e.sha);
    if (!buf) { violations.push({ rule: 'unreadable_blob', repo: which, file: rel, sha: e.sha }); continue; }
    const text = decodeTextBlob(buf);
    if (text === null) {
      // GM3: 형제 저장소의 합본 · 마이그레이션 SQL은 글로 읽지 못하면 조용히 건너뛰지 않는다(Fail-Closed)
      if (!isMainRepo && (rel === L0_SCHEMA || MIGRATION_PART.test(rel))) violations.push({ rule: 'unreadable_blob', repo: which, file: rel, sha: e.sha });
      continue;
    }
    const head = headTree.get(rel);
    if (auditHead && e.mode === '100644' && head?.mode === '100644' && head.sha === e.sha && !text.startsWith('#!')) auditedCandidates.add(rel);
    const recordKind = records.get(rel);
    if (recordKind && !text.startsWith('#!')) {
      // GM1: 기존 qa 기록도 삭제 대상을 직접 경로로 가리키면 막는다(산문 속 이름 언급만 면제)
      if (recordKind === 'qa') violations.push(...findQaDirectTargetViolation(which, rel, text, targets));
      continue;
    }
    stats.scannedFiles += 1;

    const localSpecs = new Set();
    const localRanges = []; // GA10: createRequire 별칭 호출도 지정자의 원문 구간으로 가린다
    const localRefs = [];
    let refs = [];
    if (JS_EXT.test(rel)) {
      try { refs = extractModuleRefs(text, rel); } catch (err) { violations.push({ rule: 'parse_failed', repo: which, file: rel, error: err.message }); }
      for (const ref of refs) {
        if (!isMainRepo && ref.spec && ref.static && !/synk-appsscript/iu.test(ref.spec) && moduleCandidates(ref.static).some((c) => tree.has(c))) { localSpecs.add(ref.spec); localRefs.push(ref); continue; }
        if (isMainRepo && (ref.concat || (ref.dynamic && ['require', 'dynamic-import', 'dynamic-unknown'].includes(ref.kind)))) {
          // GC4·GD16: 정적으로 확정되지 않는 require(expr)·import(expr)는 접두어 유무와 무관하게 Fail-Closed
          violations.push({ rule: 'dynamic_import_or_concat', repo: which, file: rel, line: ref.line, kind: ref.kind, raw: ref.raw });
          // 감사 옵션은 이 줄을 뺄 수 있으므로, 미지 앞조각 뒤가 대상이거나(require(root + '/…/대상')) 앞조각이 이미 대상 안인 참조(import('./대상/' + x))는 정적 참조로도 남긴다
          if (auditHead) for (const t of targets) {
            const resolved = [ref.static, ...ref.tails].find((p) => p && hitsTarget(p, t)) ?? prefixInsideTarget(ref, t);
            if (resolved) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved, raw: ref.raw });
          }
          continue;
        }
        for (const t of targets) {
          const toward = (p) => towardTarget(p, t);
          if (ref.static && hitsTarget(ref.static, t)) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved: ref.static, raw: ref.raw });
          else if (ref.tails.some((p) => hitsTarget(p, t))) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved: ref.tails.find((p) => hitsTarget(p, t)), raw: ref.raw });
          else if (ref.dynamic && ref.prefixes.some(toward)) {
            violations.push({ rule: 'dynamic_path_toward_target', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, prefix: ref.prefixes.find(toward), raw: ref.raw });
            const resolved = prefixInsideTarget(ref, t);
            if (resolved) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved, raw: ref.raw });
          }
        }
      }
    }

    // GA5: 상수 초기값은 그 상수의 모든 사용처가 형제 로컬 참조일 때만 가린다
    const used = new Map();
    for (const { name, use } of localRefs.flatMap((r) => r.constUses || [])) used.set(name, (used.get(name) || new Set()).add(use));
    // GA7: 초기값을 거쳐 간 모든 전이 별칭(`const b = id`, `const c = b` …)의 사용처 합집합이 로컬 참조뿐일 때만 가린다
    const allLocal = (n, seen = new Set()) => {
      if (seen.has(n)) return true;
      seen.add(n);
      if ((used.get(n)?.size ?? 0) !== refs.useCounts.get(n)) return false;
      return [...(refs.useCounts.dependents?.get(n) || [])].every((d) => allLocal(d, seen));
    };
    for (const { range, owners } of localRefs.flatMap((r) => r.literals || [])) if (range && owners.every((n) => allLocal(n))) localRanges.push(range);

    // B. 경계 정규식 전수 스캔
    // GA51: URI 퍼센트 인코딩(`cover%20art.png`)은 유효한 %XX UTF-8 묶음만 풀어 한 번 더 본다
    const views = [maskLocalSpecs(isMainRepo && within(rel, REDIRECT_ROOT) && isRedirectRuleFile(rel) ? maskRedirectSources(rel, text, targetInfo.redirectSlugs || []) : blankRanges(text, localRanges), localSpecs)];
    if (/%[0-9A-Fa-f]{2}/u.test(views[0])) {
      const decodedText = percentDecoded(views[0]);
      if (decodedText !== views[0]) views.push(decodedText);
    }
    for (const view of views) batch.add(which, rel, view);
  }
  batch.flush();
  if (auditHead) dropAuditedHeadDynamic({ which, tree, headTree, violations, stats, auditedCandidates });
}

function dedupe(violations) {
  const seen = new Set();
  return violations.filter((v) => {
    const k = JSON.stringify([v.rule, v.repo, v.file, v.line, v.target]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * @param {object} o
 * @param {string} o.repoRoot  SYNK-appsscript 작업본
 * @param {string} o.synkTalk  SYNK-talk 작업본
 * @param {string[]} o.targets 삭제 대상(저장소 기준 상대 경로)
 * @param {string} [o.expectedTree] --기대트리
 * @param {string[]} [o.publicSlugs] 공개 이력 슬러그(리다이렉트 필수)
 * @param {string[]} [o.privateSlugs] 공개 이력 없음이 확인된 experiences 슬러그
 * @param {boolean} [o.allowUntracked]
 * @param {boolean} [o.allowAuditedHeadDynamic] --기존동적참조감사됨: HEAD와 blob이 같은 본 저장소 파일의 범용 동적 로더만 감사된 것으로 본다(기본 꺼짐)
 * @param {Function} [o.remoteCheckFn] ({repo,url,cwd}) => sha (시험 주입용, 기본은 실원격 격리 ls-remote)
 * @param {string} [o.fingerprintChecksum] 시험 주입용 지문 체크섬(기본 FINGERPRINT_CHECKSUM)
 */
export function verifyPurgePreflight(o = {}) {
  const violations = [];
  const stats = { scannedFiles: 0, sealedSkipped: 0, auditedHeadDynamicSkipped: 0 };
  const result = { ok: false, code: EXIT_BLOCK, violations, stats, targets: [] };
  const remoteCheckFn = typeof o.remoteCheckFn === 'function' ? o.remoteCheckFn : defaultRemoteCheck;
  const fingerprintChecksum = o.fingerprintChecksum || FINGERPRINT_CHECKSUM;

  // 인자
  if (!o.synkTalk) violations.push({ rule: 'missing_synk_talk' });
  const rawTargets = Array.isArray(o.targets) ? o.targets : [];
  if (!rawTargets.length) violations.push({ rule: 'missing_targets' });
  const targets = [];
  for (const t of rawTargets) {
    const n = normalizeTarget(t);
    if (!n) violations.push({ rule: 'invalid_target', target: t });
    else if (!targets.includes(n)) targets.push(n);
  }
  result.targets = targets;
  const repoRoot = path.resolve(o.repoRoot || process.cwd());
  const talkRoot = o.synkTalk ? path.resolve(o.synkTalk) : null;
  if (talkRoot && !fs.existsSync(talkRoot)) violations.push({ rule: 'synk_talk_missing', path: talkRoot });
  const hasExpected = o.expectedTree !== undefined && o.expectedTree !== null;
  if (hasExpected && !/^[0-9a-f]{40}$/i.test(String(o.expectedTree))) violations.push({ rule: 'invalid_expected_tree', expectedTree: o.expectedTree });
  if (violations.length) return finalize(result);

  const strictUntracked = !o.allowUntracked;
  const main = repoIdentity(repoRoot, 'appsscript', CANONICAL.appsscript, remoteCheckFn, violations, strictUntracked);
  const talk = repoIdentity(talkRoot, 'talk', CANONICAL.talk, remoteCheckFn, violations, strictUntracked);
  result.repos = { appsscript: main, talk };
  result.candidateTreeSha = main.candidateTreeSha || null;
  result.talkCandidateTreeSha = talk.candidateTreeSha || null;

  if (hasExpected && main.candidateTreeSha !== String(o.expectedTree).toLowerCase()) violations.push({ rule: 'candidate_tree_mismatch', expected: o.expectedTree, actual: main.candidateTreeSha || null });
  if (!main.candidateTreeSha || !talk.candidateTreeSha) return finalize(result);

  // 형제 저장소 진본 지문 (인덱스 기준)
  const talkTree = lsTree(talkRoot, talk.candidateTreeSha);
  const talkHead = talk.head ? lsTree(talkRoot, talk.head) : new Map();
  const fp = talkTree.get(FINGERPRINT_SQL);
  if (!fp) violations.push({ rule: 'fingerprint_missing', file: FINGERPRINT_SQL });
  else {
    const buf = readBlobs(talkRoot, [fp.sha]).get(fp.sha);
    try {
      const info = validateMigrationChecksum(buf, FINGERPRINT_SQL);
      if (info.declared !== fingerprintChecksum) violations.push({ rule: 'fingerprint_checksum_unexpected', declared: info.declared, expected: fingerprintChecksum });
    } catch (e) { violations.push({ rule: 'fingerprint_checksum_invalid', error: e.message }); }
  }
  if (!MIGRATION_TOOL_CANDIDATES.some((p) => talkTree.has(p))) violations.push({ rule: 'migration_tool_missing', expected: MIGRATION_TOOL_CANDIDATES });

  // 대상: HEAD에 있었고 후보 트리에서는 빠졌어야 한다
  const mainTree = lsTree(repoRoot, main.candidateTreeSha);
  const mainHead = main.head ? lsTree(repoRoot, main.head) : new Map();
  const targetInfo = new Map();
  for (const t of targets) {
    let inHead = 0; let dirHit = false;
    for (const p of mainHead.keys()) {
      if (p === t) inHead += 1;
      else if (p.startsWith(`${t}/`)) { inHead += 1; dirHit = true; }
    }
    targetInfo.set(t, { isDir: dirHit, headFiles: inHead });
    if (!inHead) violations.push({ rule: 'target_not_tracked', target: t });
    const remaining = [...mainTree.keys()].filter((p) => within(p, t));
    if (remaining.length) violations.push({ rule: 'target_not_staged_for_removal', target: t, remaining: remaining.slice(0, 20), count: remaining.length });
  }

  // GC2: 후보 트리에서 실제로 빠진 파일이 모두 --목록 안에 있어야 한다(미지정 삭제를 끼워 넣는 우회 차단)
  const deletedInTree = [...mainHead.keys()].filter((p) => !mainTree.has(p));
  const undeclared = deletedInTree.filter((p) => !targets.some((t) => within(p, t)));
  if (undeclared.length) violations.push({ rule: 'undeclared_deletion_in_tree', files: undeclared.slice(0, 50), count: undeclared.length });

  checkRedirects({ repoRoot, mainTree, mainHead, targets, targetInfo, publicSlugs: o.publicSlugs, privateSlugs: o.privateSlugs, violations });

  // 봉인 마이그레이션 판정기 (talk)
  const sealedCache = new Map();
  const sealedOk = (rel, sha) => {
    if (sealedCache.has(sha)) return sealedCache.get(sha);
    let ok = false;
    try { validateMigrationChecksum(readBlobs(talkRoot, [sha]).get(sha), rel); ok = true; } catch { ok = false; }
    sealedCache.set(sha, ok);
    return ok;
  };

  if (targets.every((t) => targetInfo.get(t).headFiles)) {
    scanRepoTree({ repoRoot, which: 'appsscript', tree: mainTree, headTree: mainHead, targets, targetInfo, isMainRepo: true, violations, sealedOk, stats, allowAuditedHeadDynamic: o.allowAuditedHeadDynamic === true });
    scanRepoTree({ repoRoot: talkRoot, which: 'talk', tree: talkTree, headTree: talkHead, targets, targetInfo, isMainRepo: false, violations, sealedOk, stats });
    // GD14: 인덱스에서만 참조를 지운 경우를 막으려 원격 master와 대조된 SYNK-talk HEAD 트리도 함께 본다
    if (talk.head && talk.candidateTreeSha !== String(git(talkRoot, ['rev-parse', `${talk.head}^{tree}`], { allowFail: true }).stdout || '').trim()) {
      scanRepoTree({ repoRoot: talkRoot, which: 'talk-head', tree: talkHead, headTree: talkHead, targets, targetInfo, isMainRepo: false, violations, sealedOk, stats });
    }
  }
  return finalize(result);
}

function finalize(result) {
  result.violations = sanitizeDeep(dedupe(result.violations));
  if (result.repos) result.repos = sanitizeDeep(result.repos);
  result.ok = result.violations.length === 0;
  result.code = result.ok ? EXIT_PASS : EXIT_BLOCK;
  return result;
}
