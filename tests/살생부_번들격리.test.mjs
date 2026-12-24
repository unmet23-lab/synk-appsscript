// 살생부 Fail-Closed 프리플라이트(tools/살생부검증.mjs)의 기본 판정과 솔리오 물리 격리 가드(tools/check-solio-isolation.mjs)의 기본 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT, git, iso, isoRepo, makeAsar, makePair, purge, rules, run, tmp, write, 생성기한도들,
} from './lib/살생부판.mjs';

test('살생부: 스테이징 뒤 인덱스가 바뀌면(후보 트리 변조) 기대트리 불일치로 2', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const first = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(first.code, 0);
  write(pair.main, 'tools/extra.mjs', 'export const x = 1;\n');
  git(pair.main, 'add', 'tools/extra.mjs');
  const r = run(pair, { targets: ['experiences/solo-backup'], expectedTree: first.candidateTreeSha });
  assert.equal(r.code, 2);
  assert.deepEqual(rules(r), ['candidate_tree_mismatch']);
});

test('살생부: 미스테이징 변경·미추적 파일이 하나라도 남으면 2 (--허용미추적만 미추적 허용)', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  write(pair.main, 'tools/keep.mjs', '// 미스테이징 편집\n');
  let r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.ok(rules(r).includes('unstaged_changes'));
  git(pair.main, 'checkout', '--', 'tools/keep.mjs');

  write(pair.talk, 'scratch.txt', 'x');
  r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.deepEqual(rules(r), ['untracked_files']);
  assert.equal(r.violations[0].repo, 'talk');
  assert.equal(run(pair, { targets: ['experiences/solo-backup'], allowUntracked: true }).code, 0);
});

test('살생부: 늦게 끝나는 옛 주소 생성기도 쓴 답으로 판정하고, 관문은 그 실행을 짧은 한도에 끊는다', () => {
  // 바쁜 PC에서 생성기가 늦게 뜨는 것을 3.5초 쉬는 생성기로 흉내 낸다. 판이 한도를 늘려 주지 않으면 legacy_redirect_missing으로 깨진다.
  const pair = makePair({ extra: { 'experiences/synk-legacy-redirects/build.mjs':
    "import fs from 'node:fs';\nexport const MAP = { 'solo-backup': '/shift/', '20260909': '/lab/' };\nAtomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3500);\nfs.writeFileSync('_redirects', Object.entries(MAP).map(([k, v]) => `/${k} ${v} 301`).join('\\n'));\n" } });
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  생성기한도들.length = 0;
  assert.deepEqual(rules(run(pair, { targets: ['experiences/solo-backup'] })), []);
  assert.ok(생성기한도들.length >= 1);
  for (const { timeout, killSignal } of 생성기한도들) assert.ok(timeout > 0 && timeout <= 10_000 && killSignal === 'SIGKILL', '관문이 생성기를 끊지 않는다');
});

test('살생부: 원격 master SHA 불일치·원격 확인 실패·비정본 origin·insteadOf 우회는 2', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  let r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn: ({ repo }) => (repo === 'talk' ? 'a'.repeat(40) : pair.heads.appsscript) });
  assert.equal(r.code, 2);
  assert.deepEqual(rules(r), ['head_not_remote_master']);
  r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn: () => { throw new Error('network down'); } });
  assert.equal(r.code, 2);
  assert.deepEqual(rules(r), ['remote_check_failed', 'remote_check_failed']);

  git(pair.main, 'config', 'url.https://github.com/attacker/fork.insteadOf', 'git@github.com:unmet23-lab/synk-appsscript.git');
  r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.deepEqual(rules(r), ['origin_not_canonical']);
  git(pair.main, 'config', '--unset', 'url.https://github.com/attacker/fork.insteadOf');
  git(pair.main, 'config', 'remote.origin.pushurl', 'https://github.com/attacker/fork.git'); // GD15
  assert.deepEqual(rules(run(pair, { targets: ['experiences/solo-backup'] })), ['origin_push_not_canonical']);
  git(pair.main, 'config', '--unset', 'remote.origin.pushurl');

  const other = makePair({ mainOrigin: 'https://gitlab.com/unmet23-lab/synk-appsscript.git' });
  git(other.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  r = run(other, { targets: ['experiences/solo-backup'] });
  assert.deepEqual(rules(r), ['origin_not_canonical']);
});

test('살생부: 대상이 후보 트리에 남아 있으면(git rm 미스테이징) 2', () => {
  const pair = makePair();
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.ok(rules(r).includes('target_not_staged_for_removal'));
});

test('살생부: 정적 import·require·new URL 참조는 2, 인덱스 blob 기준이라 작업본 우회 불가', () => {
  for (const [file, code] of [
    ['tools/a.mjs', "import x from '../experiences/solo-backup/lib.mjs';\nexport default x;\n"],
    ['tools/b.cjs', "const x = require('../experiences/solo-backup/lib.mjs');\nmodule.exports = x;\n"],
    ['tools/c.mjs', "export const u = new URL('../experiences/solo-backup/index.html', import.meta.url);\n"],
    ['tools/d.cjs', "const path = require('node:path');\nmodule.exports = path.join(__dirname, '..', 'experiences', 'solo-backup', 'lib.mjs');\n"],
  ]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    write(pair.main, file, code);
    git(pair.main, 'add', file);
    const r = run(pair, { targets: ['experiences/solo-backup'] });
    assert.equal(r.code, 2, file);
    const hit = r.violations.find((v) => v.rule === 'static_reference');
    assert.ok(hit, `${file}: ${JSON.stringify(r.violations)}`);
    assert.equal(hit.file, file);
    assert.equal(hit.resolved.startsWith('experiences/solo-backup'), true);
  }
  // 작업본에서만 참조를 지우고 인덱스에는 남긴 우회 → 인덱스 기준으로 잡힌다(미스테이징도 함께 차단)
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  write(pair.main, 'tools/a.mjs', "import x from '../experiences/solo-backup/lib.mjs';\n");
  git(pair.main, 'add', 'tools/a.mjs');
  write(pair.main, 'tools/a.mjs', '// 작업본에서는 지웠다\n');
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.ok(rules(r).includes('static_reference'));
  assert.ok(rules(r).includes('unstaged_changes'));
});

test('살생부: 경계 정규식 — solo-backup-rust 비오탐, 숫자 슬러그 20260909는 경로 문맥으로만 잡는다', () => {
  const tokens = purge.boundaryRegex(purge.targetTokens('experiences/solo-backup', true));
  assert.equal(tokens.test('see experiences/solo-backup-rust/x'), false);
  tokens.lastIndex = 0;
  assert.equal(tokens.test('"solo-backup-rust"'), false);
  tokens.lastIndex = 0;
  assert.equal(tokens.test("cp('solo-backup')"), true);

  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/20260909');
  // 날짜 '20260909'만 있는 tools/keep.mjs 는 통과
  assert.equal(run(pair, { targets: ['experiences/20260909'] }).code, 0, JSON.stringify(run(pair, { targets: ['experiences/20260909'] }).violations));
  write(pair.main, '.github/workflows/ci.yml', 'jobs:\n  t:\n    steps:\n      - run: node experiences/20260909/hub.js\n');
  write(pair.main, 'tools/e.json', '{"dirs": ["experiences", "20260909"]}\n');
  git(pair.main, 'add', '-A');
  const r = run(pair, { targets: ['experiences/20260909'] });
  assert.equal(r.code, 2);
  const files = r.violations.filter((v) => v.rule === 'boundary_token').map((v) => v.file).sort();
  assert.deepEqual(files, ['.github/workflows/ci.yml', 'tools/e.json']);
});

test('살생부: 삭제 대상 상위 폴더를 향한 미해석 동적 경로 조립은 2', () => {
  for (const code of [
    "const path = require('node:path');\nmodule.exports = (slug) => path.join(__dirname, '..', 'experiences', slug);\n",
    'export const load = (slug) => import(`../experiences/${slug}/lib.mjs`);\n',
    "const root = process.argv[2];\nmodule.exports = (n) => require(root + '/tools/lib/' + n);\n",
  ]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup', 'tools/lib/확정대조.js');
    write(pair.main, 'tools/dyn.mjs', code);
    git(pair.main, 'add', 'tools/dyn.mjs');
    const r = run(pair, { targets: ['experiences/solo-backup', 'tools/lib/확정대조.js'] });
    assert.equal(r.code, 2, code);
    assert.ok(rules(r).some((x) => ['dynamic_path_toward_target', 'dynamic_import_or_concat'].includes(x)), `${code}\n${JSON.stringify(r.violations)}`);
  }
  // 다른 폴더를 향한 동적 조립은 통과
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  write(pair.main, 'tools/dyn.mjs', "const path = require('node:path');\nmodule.exports = (n) => path.join(__dirname, 'fixtures', n);\n");
  git(pair.main, 'add', 'tools/dyn.mjs');
  assert.equal(run(pair, { targets: ['experiences/solo-backup'] }).code, 0);
});

test('살생부: 봉인된 c18 과거 마이그레이션은 제외, 신규·변경 .sql은 전수 스캔', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  assert.equal(run(pair, { targets: ['experiences/solo-backup'] }).code, 0);
  write(pair.talk, 'supabase/migrations/20261210120000_new_c19.sql', '-- experiences/solo-backup 을 다시 읽는다\nselect 1;\n');
  git(pair.talk, 'add', '-A');
  let r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/migrations/20261210120000_new_c19.sql']]);
  git(pair.talk, 'rm', '-q', '--cached', 'supabase/migrations/20261210120000_new_c19.sql');
  fs.rmSync(path.join(pair.talk, 'supabase/migrations/20261210120000_new_c19.sql'));
  // 봉인 c18 파일을 고치면(HEAD와 해시 불일치) 더 이상 제외되지 않는다
  fs.appendFileSync(path.join(pair.talk, 'supabase/migrations/20261101000000_old_c18.sql'), '-- 고침\n');
  git(pair.talk, 'add', '-A');
  r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.ok(r.violations.some((v) => v.file === 'supabase/migrations/20261101000000_old_c18.sql'));
});

test('살생부: 공개 이력 experiences 슬러그는 synk-legacy-redirects 등록이 없으면 2', () => {
  const pair = makePair();
  write(pair.main, 'experiences/synk-legacy-redirects/build.mjs', "export const MAP = { '20260909': '/lab/' };\n");
  git(pair.main, 'add', '-A');
  git(pair.main, 'commit', '-q', '-m', 'redirect 갱신');
  const head = git(pair.main, 'rev-parse', 'HEAD');
  const remoteCheckFn = ({ repo }) => (repo === 'appsscript' ? head : pair.heads.talk);
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn });
  assert.equal(r.code, 2);
  assert.deepEqual(rules(r), ['legacy_redirect_missing']);
  assert.equal(run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn, privateSlugs: ['solo-backup'] }).code, 0);
});

// ───────────── check-solio-isolation ─────────────

test('솔리오 격리: 실제 현재 저장소는 통과(0)', () => {
  const r = iso.checkSolioIsolation({ repoRoot: ROOT });
  assert.equal(r.code, 0, JSON.stringify(r.violations.slice(0, 10), null, 1));
  assert.ok(r.scannedSourceFiles > 100);
});

test('솔리오 격리: 깨끗한 저장소 통과, 가짜 origin-kernel·오리진 도구 유입은 2', () => {
  assert.equal(iso.checkSolioIsolation({ repoRoot: isoRepo() }).code, 0);
  for (const [rel, code, rule] of [
    ['desktop/src/kernel.mjs', "import k from '../../packages/origin-kernel/src/index.mjs';\nexport default k;\n", 'hard_forbidden_reference'],
    ['desktop/renderer/a.js', "const e = await import('../../tools/오리진자율엔진.mjs');\n", 'hard_forbidden_reference'],
    ['packages/motif/test/leak.test.mjs', "import '../../../tools/워커검수루프.js';\n", 'hard_forbidden_reference'],
    ['experiences/demo/app2.mjs', "export const u = new URL('../../tools/lib/오리진선점.cjs', import.meta.url);\n", 'hard_forbidden_reference'],
    ['packages/atlas/src/x.mjs', "const n = 'origin' + '-kernel';\nexport const m = (p) => import(`../../origin-kernel/${p}`);\n", 'hard_forbidden_dynamic'],
    ['desktop/renderer/b.js', "import '../../tools/some-internal.js';\n", 'runtime_internal_tool_reference'],
    ['packages/motif/package.json', JSON.stringify({ name: '@synk/motif', dependencies: { '@synk/origin-kernel': 'workspace:*' } }), 'package_dependency'],
    ['packages/synk-core/src/s.mjs', "export const where = 'origin-kernel';\n", 'origin_kernel_token'],
  ]) {
    const root = isoRepo();
    write(root, rel, code);
    const r = iso.checkSolioIsolation({ repoRoot: root });
    assert.equal(r.code, 2, `${rel}`);
    assert.ok(r.violations.some((v) => v.rule === rule && v.file === rel), `${rel}: ${JSON.stringify(r.violations)}`);
  }
});

test('솔리오 격리: app.asar 헤더 파싱 — 미참조 origin-kernel 정적 파일 1건도 2', () => {
  const dir = tmp('synk-asar');
  const clean = makeAsar(path.join(dir, 'clean/app.asar'), { files: { 'package.json': { size: 2, offset: '0' }, src: { files: { 'main.cjs': { size: 3, offset: '2' } } } } });
  assert.deepEqual(iso.readAsarEntries(clean).map((e) => e.path), ['package.json', 'src', 'src/main.cjs']);
  assert.equal(iso.checkSolioIsolation({ repoRoot: dir, bundlePaths: [clean], skipSource: true }).code, 0);

  const dirty = makeAsar(path.join(dir, 'dirty/app.asar'), { files: { node_modules: { files: { '@synk': { files: { 'origin-kernel': { files: { 'index.js': { size: 1, offset: '0' } } } } } } } } });
  const r = iso.checkSolioIsolation({ repoRoot: dir, bundlePaths: [dirty], skipSource: true });
  assert.equal(r.code, 2);
  assert.ok(r.violations.some((v) => v.rule === 'bundle_forbidden_entry' && /origin-kernel/.test(v.entry)));

  const secret = makeAsar(path.join(dir, 'secret/app.asar'), { files: { '.env': { size: 1, offset: '0' } } });
  assert.equal(iso.checkSolioIsolation({ repoRoot: dir, bundlePaths: [secret], skipSource: true }).code, 2);

  const unpackedAsar = makeAsar(path.join(dir, 'unp/app.asar'), { files: { a: { size: 1, offset: '0', unpacked: true } } });
  write(dir, 'unp/app.asar.unpacked/tools/살생부검증.mjs', '');
  assert.equal(iso.checkSolioIsolation({ repoRoot: dir, bundlePaths: [unpackedAsar], skipSource: true }).code, 2);

  fs.writeFileSync(path.join(dir, 'broken.asar'), Buffer.from([1, 2, 3]));
  const br = iso.checkSolioIsolation({ repoRoot: dir, bundlePaths: [path.join(dir, 'broken.asar')], skipSource: true });
  assert.equal(br.code, 2);
  assert.equal(br.violations[0].rule, 'asar_unreadable');
});

test('솔리오 격리: 공개 웹 배포 폴더의 내부 도구·.env·비밀키 파일은 2, .env.example은 통과', () => {
  const dist = tmp('synk-dist');
  write(dist, 'index.html', '<!doctype html>');
  write(dist, 'assets/app.js', 'console.log(1)');
  write(dist, '.env.example', 'KEY=');
  assert.equal(iso.checkSolioIsolation({ repoRoot: dist, bundlePaths: [dist], skipSource: true }).code, 0);
  for (const rel of ['assets/워커검수루프.js', 'vendor/기술흡수관문.mjs', 'x/오리진자율엔진.mjs', '.env', 'keys/server.pem', 'id_ed25519', 'origin-kernel/README.md']) {
    const d = tmp('synk-dist-bad');
    write(d, 'index.html', '<!doctype html>');
    write(d, rel, 'x');
    const r = iso.checkSolioIsolation({ repoRoot: d, bundlePaths: [d], skipSource: true });
    assert.equal(r.code, 2, rel);
  }
  // 배포 폴더 안에 든 asar도 파고든다
  const nested = tmp('synk-dist-nested');
  makeAsar(path.join(nested, 'resources/app.asar'), { files: { 'tools': { files: { '살생부검증.mjs': { size: 1, offset: '0' } } } } });
  assert.equal(iso.checkSolioIsolation({ repoRoot: nested, bundlePaths: [nested], skipSource: true }).code, 2);
});

test('솔리오 격리 CLI: 통과 0 · 위반 2 · --번들경로 쉼표 목록', () => {
  const cli = path.join(ROOT, 'tools/check-solio-isolation.mjs');
  const root = isoRepo();
  const dist = tmp('synk-cli-dist');
  write(dist, 'index.html', 'ok');
  let r = spawnSync(process.execPath, [cli, '--저장소', root, '--번들경로', dist, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  const asar = makeAsar(path.join(dist, '..', `${path.basename(dist)}-app.asar`), { files: { 'origin-kernel.js': { size: 1, offset: '0' } } });
  r = spawnSync(process.execPath, [cli, '--저장소', root, '--번들경로', `${dist},${asar}`, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).violations[0].rule, 'bundle_forbidden_entry');
});
