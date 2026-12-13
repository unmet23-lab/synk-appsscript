import bridge from '../lib/cortex-native-bridge.cjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  CANONICAL, FINGERPRINT_CHECKSUM, FINGERPRINT_SQL, MIGRATION_TOOL_CANDIDATES,
  decodeTextBlob, defaultRemoteCheck, git, lsTree, readBlobs, repoIdentity, sanitizeDeep, validateMigrationChecksum,
} from './git-tree.mjs';
import { JS_EXT, escapeRegExp, extractModuleRefs, moduleCandidates, within } from './module-refs.mjs';
import { REDIRECT_ROOT, blankRanges, checkRedirects, isRedirectRuleFile, maskRedirectSources } from './redirect-check.mjs';

export const EXIT_PASS = 0;
export const EXIT_BLOCK = 2;

const BOUNDARY_BEFORE = '(?<![A-Za-z0-9_-])';
const BOUNDARY_AFTER = '(?![A-Za-z0-9_-])';
const BINARY_EXT = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|mp[34]|m4[av]|mov|avi|mkv|webm|wav|flac|ogg|opus|aac|woff2?|ttf|otf|eot|zip|gz|tgz|7z|rar|pdf|exe|dll|node|wasm|so|dylib|bin|onnx|glb|fbx|blend|hdr|exr|ktx2|basis|db|sqlite|asar|pak|jar|class)$/i;
const SQL_NAME = /^supabase\/migrations\/\d{14}_.+_c(\d+)\.sql$/u;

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

export function scanRepoTree({ repoRoot, which, tree, headTree, targets, targetInfo, isMainRepo, violations, sealedOk, stats }) {
  const scanList = [];
  for (const [rel, e] of tree) {
    if (e.type !== 'blob') continue;
    if (isMainRepo && targets.some((t) => within(rel, t))) continue; // ① 삭제 대상 자신
    if (/^docs\/.*\.md$/iu.test(rel)) continue; // ② 비실행 기록 문서
    if (within(rel, REDIRECT_ROOT) && /\.md$/iu.test(rel)) continue;
    if (!isMainRepo && isSealedMigration(rel, e, headTree, sealedOk)) { stats.sealedSkipped += 1; continue; } // ③ 봉인된 과거 마이그레이션
    if (BINARY_EXT.test(rel)) continue;
    scanList.push([rel, e]);
  }
  const blobs = readBlobs(repoRoot, scanList.map(([, e]) => e.sha));
  const tokenRes = targets.map((t) => ({ target: t, re: boundaryRegex(targetTokens(t, targetInfo.get(t).isDir)) }));
  const combined = boundaryRegex(targets.flatMap((t) => targetTokens(t, targetInfo.get(t).isDir)));

  const batch = boundaryBatch(repoRoot, targets, targetInfo, tokenRes, combined, violations);
  for (const [rel, e] of scanList) {
    const buf = blobs.get(e.sha);
    if (!buf) { violations.push({ rule: 'unreadable_blob', repo: which, file: rel, sha: e.sha }); continue; }
    const text = decodeTextBlob(buf);
    if (text === null) continue;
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
          continue;
        }
        for (const t of targets) {
          const parent = t.includes('/') ? t.slice(0, t.lastIndexOf('/')) : '';
          const toward = (p) => (parent && p === parent) || within(t, p) || within(p, t) || (p && t.startsWith(p));
          if (ref.static && hitsTarget(ref.static, t)) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved: ref.static, raw: ref.raw });
          else if (ref.tails.some((p) => hitsTarget(p, t))) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved: ref.tails.find((p) => hitsTarget(p, t)), raw: ref.raw });
          else if (ref.dynamic && ref.prefixes.some(toward)) {
            violations.push({ rule: 'dynamic_path_toward_target', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, prefix: ref.prefixes.find(toward), raw: ref.raw });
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
      const decodedText = views[0].replace(/(?:%[0-9A-Fa-f]{2})+/g, (m) => { try { return decodeURIComponent(m); } catch { return m; } });
      if (decodedText !== views[0]) views.push(decodedText);
    }
    for (const view of views) batch.add(which, rel, view);
  }
  batch.flush();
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
 * @param {Function} [o.remoteCheckFn] ({repo,url,cwd}) => sha (시험 주입용, 기본은 실원격 격리 ls-remote)
 * @param {string} [o.fingerprintChecksum] 시험 주입용 지문 체크섬(기본 FINGERPRINT_CHECKSUM)
 */
export function verifyPurgePreflight(o = {}) {
  const violations = [];
  const stats = { scannedFiles: 0, sealedSkipped: 0 };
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
    scanRepoTree({ repoRoot, which: 'appsscript', tree: mainTree, headTree: mainHead, targets, targetInfo, isMainRepo: true, violations, sealedOk, stats });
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
