#!/usr/bin/env node
/**
 * 살생부 Fail-Closed 프리플라이트 게이트 (설계서 2절 상단 박스).
 *
 *   node tools/살생부검증.mjs --synk-talk <경로> --목록 <대상…> [--저장소 <경로>] [--기대트리 <sha>]
 *        [--공개슬러그 <a,b>] [--비공개슬러그 <a,b>] [--허용미추적] [--기존동적참조감사됨] [--json]
 *
 * --기존동적참조감사됨: HEAD(원격 master와 같은 커밋)와 blob이 같은 본 저장소 파일의 범용 동적 로더만 위반에서 빼고
 *   stats.auditedHeadDynamicSkipped로 센다. 새로 넣거나 고친 파일, 대상을 직접 가리키는 파일은 그대로 차단한다.
 *
 * 종료 0 = 통과, 종료 2 = 차단(인자·신원·원격·작업본·참조·리다이렉트 위반 하나라도).
 * 모든 내용 검사는 작업본이 아니라 스테이징 후보 트리(`git write-tree`)의 인덱스 blob으로 한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeDeep } from './purge-gate/git-tree.mjs';
import { EXIT_BLOCK, verifyPurgePreflight } from './purge-gate/scanner.mjs';

export {
  CANONICAL, FINGERPRINT_SQL, FINGERPRINT_CHECKSUM, MIGRATION_TOOL_CANDIDATES,
  sanitizeGitUrl, normalizeRemoteSlug, defaultRemoteCheck, validateMigrationChecksum, readBlobs, decodeTextBlob,
} from './purge-gate/git-tree.mjs';
export { extractModuleRefs, MODULE_EXTS, moduleCandidates } from './purge-gate/module-refs.mjs';
export { REDIRECT_ROOT, isRedirectRuleFile, redirectRuleMatches } from './purge-gate/redirect-check.mjs';
export { EXIT_PASS, EXIT_BLOCK, targetTokens, boundaryRegex, verifyPurgePreflight } from './purge-gate/scanner.mjs';

// ───────────────────────── CLI ─────────────────────────

export function parseArgs(argv) {
  const o = { targets: [], json: false };
  const errors = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) { errors.push(`${a} 값 없음`); return null; } i += 1; return v; };
    switch (a) {
      case '--synk-talk': o.synkTalk = next(); break;
      case '--저장소': o.repoRoot = next(); break;
      case '--기대트리': o.expectedTree = next(); break;
      case '--공개슬러그': o.publicSlugs = String(next() || '').split(',').filter(Boolean); break;
      case '--비공개슬러그': o.privateSlugs = String(next() || '').split(',').filter(Boolean); break;
      case '--허용미추적': o.allowUntracked = true; break;
      case '--기존동적참조감사됨': o.allowAuditedHeadDynamic = true; break;
      case '--json': o.json = true; break;
      case '--목록':
        while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) { o.targets.push(argv[i + 1]); i += 1; }
        break;
      default: errors.push(`모르는 인자: ${a}`);
    }
  }
  return { options: o, errors };
}

export function main(argv = process.argv.slice(2)) {
  const { options, errors } = parseArgs(argv);
  let result;
  if (errors.length) result = { ok: false, code: EXIT_BLOCK, violations: errors.map((e) => ({ rule: 'bad_argument', error: e })) };
  else {
    try { result = verifyPurgePreflight(options); }
    catch (e) { result = { ok: false, code: EXIT_BLOCK, violations: [{ rule: 'internal_error', error: e.message }] }; }
  }
  result = sanitizeDeep(result);
  if (options.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    const head = result.ok ? '살생부 검증 통과' : `살생부 검증 차단 (${result.violations.length}건)`;
    process.stdout.write(`${head}\n`);
    if (result.candidateTreeSha) process.stdout.write(`후보 트리: ${result.candidateTreeSha}\n`);
    for (const v of result.violations.slice(0, 60)) process.stdout.write(`- ${JSON.stringify(v)}\n`);
  }
  return result.code;
}

const realOrResolve = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const isMain = !!process.argv[1] && realOrResolve(process.argv[1]) === realOrResolve(fileURLToPath(import.meta.url));
if (isMain) process.exitCode = main();
