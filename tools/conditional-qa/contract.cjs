'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fileURLToPath } = require('node:url');
const CONTEXT = 'conditional-qa/local';
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const key = row => `${row.file}\0${row.name}`;
function relativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || path.posix.isAbsolute(value) || /^[a-z]:/i.test(value) || value.split('/').some(x => !x || x === '.' || x === '..')) throw Error('Invalid repository-relative path');
  return value;
}
// 처음 113건은 빼지 않는다(2026-11-01 유호님). 유호님이 허락하신 번호만 여기에 적는다.
// S010은 2026-12-24에 접은 소개팅 실험의 배포 설정 시험이다. 지난 커밋의 목록에는 그대로 있다.
const RETIRED_ORIGINALS = new Set(['S010']);
function readManifest(root) {
  const bytes = fs.readFileSync(path.join(root, 'tools/conditional-qa/cases.json'));
  const manifest = JSON.parse(bytes);
  if (manifest.version !== 1 || !Array.isArray(manifest.cases) || manifest.cases.length !== manifest.expectedCount || manifest.expectedCount < 113) throw Error('Conditional QA inventory is incomplete');
  const ids = new Set(), keys = new Set();
  for (const row of manifest.cases) {
    relativePath(row.file);
    if (!/\.test\.(?:cjs|mjs|js)$/.test(row.file) || !/^S\d{3,}$/.test(row.id) || typeof row.name !== 'string' || !row.name.trim() || !['windows', 'linux', 'local'].includes(row.route) || !['default', 'client', 'homework'].includes(row.profile)) throw Error(`Invalid case: ${row.id}`);
    if (ids.has(row.id) || keys.has(key(row))) throw Error(`Duplicate case: ${row.id}`);
    ids.add(row.id); keys.add(key(row));
  }
  for (let n = 1; n <= 113; n++) {
    const id = `S${String(n).padStart(3, '0')}`;
    if (!ids.has(id) && !RETIRED_ORIGINALS.has(id)) throw Error('An original conditional case is missing');
  }
  return { ...manifest, digest: sha256(JSON.stringify(manifest)) };
}
function eventPath(file, root) {
  if (!file) return '';
  try { return path.relative(root, file.startsWith('file:') ? fileURLToPath(file) : path.resolve(root, file)).split(path.sep).join('/'); } catch { return ''; }
}
function judge(cases, events, { root, exitCode, timedOut = false } = {}) {
  const failures = events.filter(e => e.event === 'test:fail');
  const rows = cases.map(row => {
    const seen = events.filter(e => e.name === row.name && eventPath(e.file, root) === row.file && ['test:pass', 'test:fail'].includes(e.event));
    const passed = seen.length === 1 && seen[0].event === 'test:pass' && !seen[0].skip && !seen[0].todo;
    return { id: row.id, file: row.file, name: row.name, status: passed ? 'pass' : seen.length === 0 ? 'missing' : seen.length !== 1 ? 'duplicate' : seen[0].skip || seen[0].todo ? 'skipped' : 'fail', durationMs: seen[0]?.duration_ms };
  });
  return { ok: exitCode === 0 && !timedOut && failures.length === 0 && rows.every(r => r.status === 'pass'), expected: rows.length,
    passed: rows.filter(r => r.status === 'pass').length, exitCode, timedOut, unexpectedFailures: failures.map(e => ({ file: eventPath(e.file, root), name: e.name, error: e.error })), rows };
}
// 내부 도구 · 마케팅 · 수집 · 영상 보조 스크립트 전용 시험의 명시 허용 목록(12-01 워크플로우 다이어트).
// 파일 이름 접두사·정규식 추론을 쓰지 않고 정확히 일치하는 경로만 경고로 내리며, 그 밖의 모든 경로는 닫힌 기본값(fail-closed)으로 핵심 계약(즉시 빨강)에 둔다.
const INTERNAL_TOOL_ONLY_TESTS = new Set([
  'tests/argon-역할목록.test.js',
  'tests/게시장부.test.js',
  'tests/기록찾기.test.js',
  'tests/꾸러미만들기.test.js',
  'tests/낡은곳.test.js',
  'tests/돌림표.test.js',
  'tests/라디오제작.test.js',
  'tests/맞음틀림관문.test.js',
  'tests/무대반복.test.js',
  'tests/미학맹검.test.js',
  'tests/바탕소리관문.test.js',
  'tests/반응리포트.test.js',
  'tests/버려진화면스크립트.test.js',
  'tests/브랜드폰트.test.js',
  'tests/사본장부.test.js',
  'tests/세션우선순위.test.js',
  'tests/수요스캔.test.js',
  'tests/수요스캔_도구인기.test.js',
  'tests/수요스캔_릴스.test.js',
  'tests/수요스캔_엑스.test.js',
  'tests/수요스캔_카본조사.test.js',
  'tests/수집.test.js',
  'tests/수집_원천.test.js',
  'tests/시드림그림.test.js',
  'tests/아르곤웹.test.js',
  'tests/압축뒤입구.test.js',
  'tests/영상같은가.test.js',
  'tests/영상관문.test.js',
  'tests/영상기준.test.js',
  'tests/영상입구.test.js',
  'tests/예약큐.test.js',
  'tests/오마주.test.js',
  'tests/오픈소스조사.test.js',
  'tests/음악층.test.js',
  'tests/입모양검사.test.js',
  'tests/자기검수차단.test.js',
  'tests/자료PDF.test.js',
  'tests/지금상태.test.js',
  'tests/참고카드.test.js',
  'tests/채널성과.test.js',
  'tests/최종본검사.test.js',
  'tests/최종본관문.test.js',
  'tests/최종확인대기.test.js',
  'tests/최종확인묶음.test.js',
  'tests/팁장부동기.test.js',
  'tests/편틀.test.js',
  'tests/플로우영상.test.js',
  'tests/화면글검사.test.js',
  'tests/화면글관문.test.js',
  'tests/화면글판정.test.js',
  'tests/흠장부.test.js',
  'tests/hidden-run.test.cjs',
  'tests/media-gate-rs.test.mjs',
  'tests/now-hook-direct.test.cjs',
  'tests/record-search.test.cjs',
  'tools/field-cards-hook/install.test.cjs',
]);
function isCoreProductTest(file) {
  if (typeof file !== 'string' || !file) return true;
  const norm = file.replace(/\\/g, '/');
  return !INTERNAL_TOOL_ONLY_TESTS.has(norm);
}
function unknownSkips(manifest, rows, root) {
  const known = new Set(manifest.cases.map(key));
  return rows.filter(row => (row.type || row.종류 || 'test') !== 'suite').map(row => ({ file: row.파일 || eventPath(row.file, root), name: row.시험 || row.name, reason: row.까닭 || row.skip })).filter(row => !known.has(key(row)));
}
/** 미등록 조건부 skip을 핵심 제품/보안/관문 계약(즉시 빨강)과 내부 도구(경고만)로 가른다(12-01 워크플로우 다이어트). */
function partitionUnknownSkips(manifest, rows, root) {
  const all = unknownSkips(manifest, rows, root);
  const blocking = [], advisory = [];
  for (const row of all) (isCoreProductTest(row.file) ? blocking : advisory).push(row);
  return { blocking, advisory };
}
function coverage(receipt, { commit, digest, cases }) {
  if (!receipt || receipt.version !== 1 || receipt.candidate || receipt.commit !== commit || receipt.manifestDigest !== digest || receipt.ok !== true || receipt.expected !== cases.length || receipt.passed !== cases.length || receipt.sourceUnchanged !== true || !Array.isArray(receipt.rows)) return false;
  const expected = new Set(cases.map(key));
  return receipt.rows.length === expected.size && receipt.rows.every(row => row.status === 'pass' && expected.delete(key(row))) && expected.size === 0;
}
function within(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}
module.exports = { CONTEXT, sha256, key, relativePath, readManifest, eventPath, judge, isCoreProductTest, unknownSkips, partitionUnknownSkips, coverage, within };
