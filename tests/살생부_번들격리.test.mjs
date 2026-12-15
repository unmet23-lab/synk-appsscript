// 살생부 Fail-Closed 프리플라이트(tools/살생부검증.mjs)와 솔리오 물리 격리 가드(tools/check-solio-isolation.mjs) 시험
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gitExecutable } from '../tools/git-storage-check.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const purge = await import('../tools/살생부검증.mjs');
const iso = await import('../tools/check-solio-isolation.mjs');
const { dropAuditedHeadDynamic, towardTarget } = await import('../tools/purge-gate/scanner.mjs');
const { idempotentL0Bundle } = await import('../tools/purge-gate/l0-bundle.mjs');

// GA23: 만든 임시 저장소·번들 폴더를 모두 기록해 두었다가 시험 끝에 지운다
const TMP_DIRS = [];
function tmp(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  TMP_DIRS.push(d);
  return d;
}
after(() => {
  for (const d of TMP_DIRS.splice(0)) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* 열린 핸들이 남은 Windows 폴더는 건너뛴다 */ }
  }
});
function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}
// r6 GA3: 실행기 옵션이 읽는 파일(--import · --env-file)은 후보 트리에 있어야 검수 실행에도 그대로 붙는다
const PRELOAD = { 'x.mjs': 'export {};\n', '.env': 'A=1\n' };
const GIT_ENV = { ...process.env };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete GIT_ENV[k]; // GA1: 바깥 저장소 인덱스·폴더를 물려받지 않는다
// GA1: 살생부검증은 본 저장소 호출에 부모 GIT_INDEX_FILE(후보 인덱스)을 그대로 쓰므로, 부모 훅 안에서 돌려도 임시 저장소 시험이 오염되지 않게 뗀다
delete process.env.GIT_INDEX_FILE;
// Windows 임시 저장소 준비에서만 같은 설치본의 중간 실행기를 건너뛴다.
// 원격·작업 사본 조작과 검사 대상 도구의 실행 경로는 그대로 둔다.
const fixtureGit = gitExecutable(GIT_ENV, false, ROOT);
const localCommands = new Set(['init', 'add', 'commit', 'rev-parse', 'diff']);
function git(cwd, ...args) {
  const exe = localCommands.has(args[0]) ? fixtureGit : 'git';
  const r = spawnSync(exe, ['-c', 'core.quotepath=off', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: GIT_ENV });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

test('솔리오가 무시 폴더의 추적 파일, 예외 경로, 직접 가져온 모듈과 정션을 검사한다', () => {
  const root = tmp('solio-ignore');
  git(root, 'init', '-q');
  const app = 'experiences/probe';
  const blocked = "import '../../../packages/origin-kernel/index.js';";
  write(root, app + '/index.js', "import './ignored/loaded.js';");
  write(root, app + '/kept/tracked.js', blocked);
  git(root, 'add', app);
  write(root, app + '/.gitignore', 'ignored/\nkept/\nvisible/*\n!visible/revived.js\nalias/\n');
  write(root, app + '/ignored/loaded.js', blocked);
  write(root, app + '/ignored/unrelated.js', blocked);
  write(root, app + '/visible/revived.js', blocked);
  write(root, app + '/visible/hidden.js', blocked);
  const report = iso.checkSolioIsolation({ repoRoot: root });
  const files = JSON.stringify(report.violations);
  for (const name of ['tracked.js', 'revived.js', 'loaded.js']) assert.ok(files.includes(name), files);
  for (const name of ['unrelated.js', 'hidden.js']) assert.ok(!files.includes(name), files);
  const outside = tmp('solio-junction');
  fs.symlinkSync(outside, path.join(root, app, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  const linked = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(linked.violations.some(v => v.rule === 'symlink_escape'), JSON.stringify(linked.violations));
});

/** migration-checksum 슬롯 둘을 가진 유효 SQL을 만든다(마이그레이션_합본.js 규칙). */
function sealedSql(body) {
  const zero = '0'.repeat(64);
  const tpl = (c) => `begin;\ndo $m$\ndeclare\n  expected constant text := '${c}'; -- migration-checksum\nbegin\n  perform '${c}'; -- migration-checksum\nend $m$;\n${body}\ncommit;\n`;
  const sum = crypto.createHash('sha256').update(tpl(zero)).digest('hex');
  return { text: tpl(sum), checksum: sum };
}

function makePair({ mainOrigin = 'git@github.com:unmet23-lab/synk-appsscript.git', extra = {} } = {}) {
  const base = tmp('synk-purge');
  const main = path.join(base, 'SYNK-appsscript');
  const talk = path.join(base, 'SYNK-talk');
  fs.mkdirSync(main); fs.mkdirSync(talk);

  write(main, 'experiences/solo-backup/index.html', '<h1>old</h1>\n');
  write(main, 'experiences/solo-backup/lib.mjs', 'export default 1;\n');
  write(main, 'experiences/solo-backup-rust/index.html', '<h1>keep</h1>\n');
  write(main, 'experiences/20260909/hub.js', 'console.log(1);\n');
  write(main, 'tools/keep.mjs', "// 살아남는 형제: experiences/solo-backup-rust 를 쓴다\nimport fs from 'node:fs';\nexport const day = '20260909';\nexport const p = 'experiences/solo-backup-rust/index.html';\n");
  write(main, 'tools/lib/확정대조.js', 'module.exports = 1;\n');
  write(main, 'docs/기록.md', 'experiences/solo-backup 은 옛 기록이다.\n');
  write(main, 'experiences/synk-legacy-redirects/build.mjs', "import fs from 'node:fs';\nexport const MAP = { 'solo-backup': '/shift/', '20260909': '/lab/' };\nfs.writeFileSync('_redirects', Object.entries(MAP).map(([k, v]) => `/${k} ${v} 301`).join('\\n'));\n");
  // GA30: 리다이렉트 생성기(build.mjs)는 빌드 진입점이 실제로 불러야 인정된다
  write(main, 'package.json', '{"name":"t","private":true,"scripts":{"build:redirects":"node experiences/synk-legacy-redirects/build.mjs"}}\n');
  for (const [rel, content] of Object.entries(extra)) write(main, rel, content);
  git(main, 'init', '-q', '-b', 'master');
  git(main, 'remote', 'add', 'origin', mainOrigin);
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'init');

  const fp = sealedSql('create table genie_quota(id int);');
  const old = sealedSql("-- 예전 이관: experiences/solo-backup 경로 기록\nselect 1;");
  write(talk, 'supabase/migrations/20261202020000_genie_quota_c18.sql', fp.text);
  write(talk, 'supabase/migrations/20261101000000_old_c18.sql', old.text);
  write(talk, 'tools/마이그레이션_합본.js', "'use strict';\nmodule.exports = {};\n");
  write(talk, 'App.js', 'export default null;\n');
  git(talk, 'init', '-q', '-b', 'master');
  git(talk, 'remote', 'add', 'origin', 'https://github.com/unmet23-lab/SYNK-talk.git');
  git(talk, 'add', '-A');
  git(talk, 'commit', '-q', '-m', 'init');

  const heads = { appsscript: git(main, 'rev-parse', 'HEAD'), talk: git(talk, 'rev-parse', 'HEAD') };
  const calls = [];
  const remoteCheckFn = ({ repo, url, cwd }) => { calls.push({ repo, url, cwd }); return heads[repo]; };
  return { main, talk, heads, calls, remoteCheckFn, fingerprintChecksum: fp.checksum };
}

const run = (pair, extra = {}) => purge.verifyPurgePreflight({
  repoRoot: pair.main, synkTalk: pair.talk, remoteCheckFn: pair.remoteCheckFn, fingerprintChecksum: pair.fingerprintChecksum, ...extra,
});
const rules = (r) => r.violations.map((v) => v.rule);

// ───────────── 살생부검증 ─────────────

test('살생부: 정상 통과(0) — 후보 트리 SHA 박제, solo-backup-rust 비오탐, docs·봉인 c18·리다이렉트 제외', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 0, JSON.stringify(r.violations, null, 1));
  assert.equal(r.candidateTreeSha, git(pair.main, 'write-tree'));
  assert.match(r.talkCandidateTreeSha, /^[0-9a-f]{40}$/);
  assert.equal(r.stats.sealedSkipped, 2);
  // 원격 확인은 정본 HTTPS URL을 저장소 밖 임시 폴더에서 묻는다
  assert.deepEqual(pair.calls.map((c) => [c.repo, c.url]), [
    ['appsscript', 'https://github.com/unmet23-lab/synk-appsscript.git'],
    ['talk', 'https://github.com/unmet23-lab/SYNK-talk.git'],
  ]);
  assert.equal(path.resolve(pair.calls[0].cwd), path.resolve(os.tmpdir()));

  // --기대트리 일치 → 통과, 불일치 → 차단
  assert.equal(run(pair, { targets: ['experiences/solo-backup'], expectedTree: r.candidateTreeSha }).code, 0);
  const bad = run(pair, { targets: ['experiences/solo-backup'], expectedTree: 'f'.repeat(40) });
  assert.equal(bad.code, 2);
  assert.deepEqual(rules(bad), ['candidate_tree_mismatch']);
});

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

test('살생부: 진본 지문(c18 체크섬)·합본 도구가 없거나 다르면 2, 인자 누락도 2', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  assert.deepEqual(rules(run(pair, { targets: ['experiences/solo-backup'], fingerprintChecksum: '1'.repeat(64) })), ['fingerprint_checksum_unexpected']);
  const sql = path.join(pair.talk, 'supabase/migrations/20261202020000_genie_quota_c18.sql');
  fs.appendFileSync(sql, '-- 변조\n');
  git(pair.talk, 'add', '-A');
  assert.ok(rules(run(pair, { targets: ['experiences/solo-backup'] })).includes('fingerprint_checksum_invalid'));
  git(pair.talk, 'reset', '-q', '--hard');
  git(pair.talk, 'rm', '-q', 'tools/마이그레이션_합본.js');
  assert.deepEqual(rules(run(pair, { targets: ['experiences/solo-backup'] })), ['migration_tool_missing']);

  assert.deepEqual(rules(purge.verifyPurgePreflight({ repoRoot: pair.main, targets: ['x'] })), ['missing_synk_talk']);
  assert.deepEqual(rules(purge.verifyPurgePreflight({ repoRoot: pair.main, synkTalk: pair.talk, targets: [] })), ['missing_targets']);
  assert.deepEqual(rules(purge.verifyPurgePreflight({ repoRoot: pair.main, synkTalk: pair.talk, targets: ['../x'] })), ['invalid_target']);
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

/** SYNK-talk 합본 규칙(마이그레이션_합본.js): supabase/migrations/*.sql을 파일명 오름차순으로 구분자 없이 이어 붙인다. */
function writeL0(talk) {
  const dir = path.join(talk, 'supabase/migrations');
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort();
  return write(talk, 'supabase/L0_스키마.sql', Buffer.concat(names.map((n) => fs.readFileSync(path.join(dir, n)))));
}

/** 은퇴 대상 experiences/retired-voice와, retired-voice.owner를 담은 봉인 c18 · 정확한 합본 L0를 HEAD에 둔 형제 저장소 짝. */
function makeL0Pair() {
  const pair = makePair({ extra: { 'experiences/retired-voice/index.html': '<h1>old voice</h1>\n' } });
  write(pair.talk, 'supabase/migrations/20261202010000_retired_ledger_c18.sql', sealedSql("create policy p on ledger using (owner = current_setting('retired-voice.owner', true));").text);
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  git(pair.talk, 'commit', '-q', '-m', 'c18 · 합본');
  pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
  git(pair.main, 'rm', '-r', '-q', 'experiences/retired-voice');
  return pair;
}
const runRetired = (pair) => run(pair, { targets: ['experiences/retired-voice'], privateSlugs: ['retired-voice'] });

test('살생부: 합본 L0가 마이그레이션 조각의 정확한 이어 붙임이면 건너뛰고, 봉인 c18의 은퇴 토큰은 통과 · 신규 c19의 은퇴 토큰은 c19에서 차단', () => {
  const pair = makeL0Pair();
  let r = runRetired(pair);
  assert.equal(r.code, 0, JSON.stringify(r.violations, null, 1));
  assert.equal(r.stats.sealedSkipped, 4, '봉인 c18 셋과 합본 L0 하나');

  write(pair.talk, 'supabase/migrations/20261213000000_retired_cleanup_c19.sql', "-- retired-voice 원장을 정리한다\nselect current_setting('retired-voice.owner', true);\n");
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/migrations/20261213000000_retired_cleanup_c19.sql']]);
});

test('살생부: 합본 L0에 조각 밖 바이트가 한 줄이라도 섞이면 L0 전체를 스캔해 차단', () => {
  const pair = makeL0Pair();
  fs.appendFileSync(path.join(pair.talk, 'supabase/L0_스키마.sql'), '-- retired-voice\n');
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']]);
  assert.equal(r.violations[0].token, 'retired-voice');
});

test('살생부: 단순 이음 합본은 길이가 같아도 1바이트만 바뀌면 L0 전체를 스캔해 차단', () => {
  const pair = makeL0Pair();
  const file = path.join(pair.talk, 'supabase/L0_스키마.sql');
  const before = fs.readFileSync(file);
  const after = Buffer.from(before.toString('utf8').replace('select 1;', 'select 2;'));
  assert.equal(after.length, before.length);
  assert.equal(before.filter((b, i) => b !== after[i]).length, 1);
  fs.writeFileSync(file, after);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']]);
});

test('살생부: 대상 토큰이 마이그레이션 조각 경계에 걸치거나 글로 읽지 못하는 조각이 있으면 합본 전체를 스캔해 차단', () => {
  const cut = ["select 'experiences/solo-ba", "ckup/index.html';\n"];
  for (const [why, parts] of [
    ['두 조각', { 'a.sql': cut[0], 'b.sql': cut[1] }],
    ['짧은 조각 여럿', { 'a.sql': cut[0], 'b.sql': 'ck', 'c.sql': cut[1].slice(2) }],
    ['앞 조각이 긴 경우', { 'a.sql': `${'-- 채움\n'.repeat(400)}${cut[0]}`, 'b.sql': `${cut[1]}${'-- 채움\n'.repeat(400)}` }],
  ]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    for (const [name, sql] of Object.entries(parts)) write(pair.talk, `supabase/migrations/${name}`, sql);
    writeL0(pair.talk);
    git(pair.talk, 'add', '-A');
    const r = run(pair, { targets: ['experiences/solo-backup'] });
    assert.equal(r.code, 2, why);
    assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']], why);
  }

  const pair = makeL0Pair();
  assert.equal(runRetired(pair).stats.sealedSkipped, 4);
  write(pair.talk, 'supabase/migrations/b.sql', Buffer.from([0, 1, 2, 0, 0, 3]));
  // 합본도 앞 8KB에 NUL이 없도록 채워, 조각만 글로 읽히지 않게 한다
  write(pair.talk, 'supabase/migrations/a.sql', '-- filler\n'.repeat(1000));
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  // GM3: 글로 읽지 못하는 마이그레이션 조각 자체도 조용히 건너뛰지 않는다
  assert.deepEqual(r.violations.map((v) => [v.rule, v.file]), [['boundary_token', 'supabase/L0_스키마.sql'], ['unreadable_blob', 'supabase/migrations/b.sql']]);
});

/** 규칙 ①·②·③이 모두 걸리는 조각 셋과, SYNK-talk 합본 도구의 멱등화 결과를 손으로 적은 정답 합본. */
function writeIdempotentL0(talk, eol = '\n') {
  const lines = (...a) => a.map((l) => `${l}${eol}`).join('');
  const create = lines(
    'create table if not exists engine.kept(id int);',
    'create table if not exists engine.retired(id int);',
    "create policy p on engine.retired using (owner = current_setting('retired-voice.owner', true)); -- 걷은 표에 기댄다",
    'alter table engine.kept',
    '  drop constraint if exists kept_c17,',
    '  add constraint kept_c18 check (id > 0);',
  );
  const history = lines(
    'insert into engine.schema_migrations(version, name, checksum)',
    "values ('20261202010000', 'retired_ledger', 'x');",
  );
  const drop = lines(
    'do $drop$', 'declare', "  migration_version constant text := '20261202015000';", 'begin',
    '  drop table if exists engine.retired;', 'end $drop$;',
  );
  const first = sealedSql(create + history).text;
  const second = sealedSql(drop).text;
  write(talk, 'supabase/migrations/20261202010000_retired_ledger_c18.sql', first);
  write(talk, 'supabase/migrations/20261202015000_retired_drop_c18.sql', second);
  const wrap = (condition, sql) => `do $synk_rerun$ begin if ${condition} then execute $synk_rerun_body$\n${sql}\n$synk_rerun_body$; end if; end $synk_rerun$;`;
  const swap = (text, from, to) => { assert.equal(text.split(from).length, 2, from); return text.split(from).join(to); };
  let expected = fs.readFileSync(writeL0(talk), 'utf8');
  expected = swap(expected, `  add constraint kept_c18`, `  drop constraint if exists kept_c18,${eol}  add constraint kept_c18`);
  expected = swap(expected, history, lines(
    "if not exists (select 1 from engine.schema_migrations where version = '20261202010000') then",
    '  insert into engine.schema_migrations(version, name, checksum)',
    "  values ('20261202010000', 'retired_ledger', 'x');",
    'end if;',
  ));
  const table = 'create table if not exists engine.retired(id int);';
  expected = swap(expected, table, wrap("not exists (select 1 from engine.schema_migrations where version = '20261202015000')", table));
  const policy = "create policy p on engine.retired using (owner = current_setting('retired-voice.owner', true));";
  expected = swap(expected, policy, wrap("to_regclass('engine.retired') is not null", policy));
  write(talk, 'supabase/L0_스키마.sql', expected);
  return expected;
}

test('살생부: 멱등화(제약 drop · 이력 가드 · 걷은 표 가드)된 합본 L0도 정확한 합본으로 인정하고, 1바이트라도 다르면 차단', () => {
  for (const eol of ['\n', '\r\n']) {
    const pair = makeL0Pair();
    git(pair.talk, 'config', 'core.autocrlf', 'false');
    const expected = writeIdempotentL0(pair.talk, eol);
    git(pair.talk, 'add', '-A');
    git(pair.talk, 'commit', '-q', '-m', '멱등화 합본');
    pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
    const ok = runRetired(pair);
    assert.equal(ok.code, 0, JSON.stringify(ok.violations, null, 1));
    assert.equal(ok.stats.sealedSkipped, 5, '봉인 c18 넷과 합본 L0 하나');

    for (const [why, bad] of [
      ['꼬리 한 줄', `${expected}-- retired-voice\n`],
      ['가드 한 줄 누락', expected.replace(/  drop constraint if exists kept_c18,\r?\n/u, '')],
      ['감싼 조건 변조', expected.replace("to_regclass('engine.retired') is not null", 'true')],
      ['길이가 같은 1바이트 변조', expected.replace('check (id > 0)', 'check (id > 1)')],
    ]) {
      if (why.startsWith('길이가 같은')) assert.equal(Buffer.byteLength(bad), Buffer.byteLength(expected), why);
      assert.notEqual(bad, expected, why);
      write(pair.talk, 'supabase/L0_스키마.sql', bad);
      git(pair.talk, 'add', '-A');
      const r = runRetired(pair);
      assert.equal(r.code, 2, why);
      assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']], why);
    }
  }
});

test('살생부: 멱등화 범위를 정할 수 없는 조각(만든 적 없는 표를 지움)은 합본 전수 스캔으로 떨어진다', () => {
  // 순수 함수: 만든 적 없는 표를 지우는 SQL은 멱등화 범위를 정할 수 없어 던진다
  assert.throws(() => idempotentL0Bundle(Buffer.from('drop table if exists engine.never_made;\n')), /규칙 ③: engine\.never_made 를 만드는 문장을/u);
  const pair = makeL0Pair();
  git(pair.talk, 'config', 'core.autocrlf', 'false');
  const expected = writeIdempotentL0(pair.talk);
  git(pair.talk, 'add', '-A');
  git(pair.talk, 'commit', '-q', '-m', '멱등화 합본');
  pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
  assert.equal(runRetired(pair).code, 0);
  // 고아 삭제 조각(20261202016000)은 파일명 순서로 genie_quota(20261202020000) 앞에 온다. 정상 조각은 멱등화한 바이트로,
  // 고아 조각은 원문 바이트 그대로(여분 줄바꿈 없이) 제자리에 넣는다 — 고아 예외가 없다면 합본과 1바이트도 다르지 않은 꼴이다.
  const orphan = sealedSql('drop table if exists engine.never_made;').text;
  const quota = fs.readFileSync(path.join(pair.talk, 'supabase/migrations/20261202020000_genie_quota_c18.sql'), 'utf8');
  assert.ok(expected.endsWith(quota), '멱등화 합본의 끝은 손대지 않은 genie_quota 조각이다');
  write(pair.talk, 'supabase/migrations/20261202016000_orphan_drop_c18.sql', orphan);
  const bundle = Buffer.from(expected.slice(0, -quota.length) + orphan + quota, 'utf8');
  write(pair.talk, 'supabase/L0_스키마.sql', bundle);
  const dir = path.join(pair.talk, 'supabase/migrations');
  const raw = Buffer.concat(fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort().map((n) => fs.readFileSync(path.join(dir, n))));
  assert.equal(raw.equals(bundle), false, '앞 조각들의 멱등화 때문에 단순 이음과는 다르다');
  assert.throws(() => idempotentL0Bundle(raw), /규칙 ③/u);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.file]), [['boundary_token', 'supabase/L0_스키마.sql']]);
});

test('살생부: 멱등화는 한글 · 보조 평면 달러 태그를 한 덩어리로 보고, 하이픈이 든 $a-b$ · $-$는 태그로 보지 않는다', () => {
  for (const tag of ['$본문$', '$본문_2$', '$𝒳$', '$$']) {
    const table = 'create table engine.gone(id int);';
    const fn = `create function engine.f() returns int language sql as ${tag} select 1; select id from engine.gone; ${tag};`;
    const math = "select $a-b$;\nselect $-$;\n";
    const drop = "do $d$ declare migration_version constant text := '20261202015000'; begin drop table if exists engine.gone; end $d$;\n";
    const wrap = (condition, sql) => `do $synk_rerun$ begin if ${condition} then execute $synk_rerun_body$\n${sql}\n$synk_rerun_body$; end if; end $synk_rerun$;`;
    const want = `${wrap("not exists (select 1 from engine.schema_migrations where version = '20261202015000')", table)}\n${wrap("to_regclass('engine.gone') is not null", fn)}\n${math}${drop}`;
    assert.equal(idempotentL0Bundle(Buffer.from(`${table}\n${fn}\n${math}${drop}`)).toString('utf8'), want, tag);
  }
});

test('살생부: qa 조사 기록 마크다운만 제외하고 qa 스크립트 · 설정 · 지시 문서는 계속 본다', () => {
  const pair = makePair({ extra: { 'experiences/drama/qa/최신기법/조사.md': 'solo-backup 이라는 이름의 다른 모델을 조사했다.\n' } });
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  assert.equal(run(pair, { targets: ['experiences/solo-backup'] }).code, 0);
  const scanned = ['.claude/skills/qa/SKILL.md', '.claude/skills/qa/참고.md', 'experiences/drama/qa/AGENTS.md', 'experiences/drama/qa/a.json', 'experiences/drama/qa/b.mjs', 'experiences/drama/qa/c.html', 'experiences/drama/myqa/d.md', 'experiences/drama/조사.md'];
  for (const f of scanned) write(pair.main, f, f.endsWith('.json') ? '{"a":"solo-backup"}\n' : f.endsWith('.mjs') ? '// solo-backup\n' : 'solo-backup\n');
  git(pair.main, 'add', '-A');
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.deepEqual(r.violations.map((v) => v.file).sort(), [...scanned].sort());
});

test('살생부: 지시 문서 · 점 폴더 · 실행 비트 · #! 본문 · 새로 쓰거나 고친 qa 마크다운은 docs · qa 아래라도 스캔한다', () => {
  const note = 'solo-backup 기록\n';
  const run1 = 'experiences/drama/qa/smoke.md';
  const extra = {
    'docs/CLAUDE.md': note, 'docs/agents.md': note, 'docs/a/SKILL.md': note, 'docs/.claude/note.md': note,
    'docs/run.md': `#!/bin/sh\n${note}`, 'qa/shebang.md': `#!/bin/sh\n${note}`, [run1]: note, 'docs/exec.md': note,
    'qa/old.md': note, 'qa/edit.md': 'x\n', 'docs/plain.md': note,
  };
  const pair = makePair({ extra });
  for (const f of [run1, 'docs/exec.md']) { fs.chmodSync(path.join(pair.main, f), 0o755); git(pair.main, 'update-index', '--chmod=+x', f); }
  git(pair.main, 'commit', '-q', '-m', '실행 비트');
  pair.heads.appsscript = git(pair.main, 'rev-parse', 'HEAD');
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  write(pair.main, 'experiences/drama/qa/new.md', note);
  write(pair.main, 'qa/edit.md', note);
  git(pair.main, 'add', '-A');
  assert.match(git(pair.main, 'ls-files', '-s', run1), /^100755 /u);
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  assert.ok(r.violations.every((v) => v.rule === 'boundary_token'), JSON.stringify(r.violations));
  const skipped = ['qa/old.md', 'docs/plain.md'];
  assert.deepEqual(r.violations.map((v) => v.file).sort(), [...Object.keys(extra).filter((f) => !skipped.includes(f)), 'experiences/drama/qa/new.md'].sort());
});

test('살생부: 동적 경로 앞조각은 폴더 경계로 본다 — 무관한 한 글자 접두어는 통과, 대상 이름을 잘라 붙인 조립은 2', () => {
  for (const [code, want] of [
    ["path.join(globalThis.tmp, `e${globalThis.n}.html`)", 0],
    ["path.join(globalThis.root, 'experiences', globalThis.n)", 2],
    ["path.join(globalThis.root, 'experiences', 'solo-b' + globalThis.n)", 2],
    ["path.join(import.meta.dirname, '../experiences/solo-b' + globalThis.n)", 2],
    ["path.join(globalThis.root, 'experiences', 'other-' + globalThis.n)", 0],
  ]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    write(pair.main, 'tools/dyn.mjs', `import path from 'node:path';\nexport const p = ${code};\n`);
    git(pair.main, 'add', '-A');
    const r = run(pair, { targets: ['experiences/solo-backup'] });
    assert.equal(r.code, want, `${code} ${JSON.stringify(r.violations)}`);
    if (want) assert.deepEqual(rules(r), ['dynamic_path_toward_target'], code);
  }
});

test('살생부: 두 단 이상 깊은 대상은 상위 · 중간 폴더 이름을 잘라 붙인 조립과 끝 슬래시 앞조각도 2', () => {
  const t = 'experiences/drama/pilot';
  for (const [p, want] of [['experiences/', true], ['experiences/dr', true], ['experiences/drama/pi', true], ['experiences', true], ['e', false], ['experiences/other', false], ['experiences/drama/x', false]]) {
    assert.equal(towardTarget(p, t), want, p);
  }
  assert.equal(towardTarget('experiences/so', 'experiences/solo-backup/sub'), true);
  for (const [code, want] of [
    ["path.join(globalThis.root, 'experiences/dr' + globalThis.n)", 2],
    ["path.join(globalThis.root, 'experiences/' + globalThis.n)", 2],
    ["path.join(globalThis.root, 'experiences/drama/pi' + globalThis.n)", 2],
    ['path.join(globalThis.tmp, `e${globalThis.n}.html`)', 0],
    ["path.join(globalThis.root, 'experiences/other-' + globalThis.n)", 0],
  ]) {
    const pair = makePair({ extra: { [`${t}/index.html`]: 'x\n' } });
    git(pair.main, 'rm', '-r', '-q', t);
    write(pair.main, 'tools/dyn.mjs', `import path from 'node:path';\nexport const p = ${code};\n`);
    git(pair.main, 'add', '-A');
    const r = run(pair, { targets: [t], privateSlugs: ['drama'] });
    assert.equal(r.code, want, `${code} ${JSON.stringify(r.violations)}`);
    if (want) assert.deepEqual(rules(r), ['dynamic_path_toward_target'], code);
  }
});

test('살생부: --기존동적참조감사됨이라도 앞조각이 이미 대상 안인 동적 참조는 정적 참조로 남고, 범용 상위 폴더 로더만 면제한다', () => {
  const t = 'experiences/drama/pilot';
  const head = "const path = require('node:path');\n";
  for (const [why, code, want] of [
    ['import 앞조각', "module.exports = (name) => import('./pilot/' + name);\n", 2],
    ['require 앞조각', "module.exports = (name) => require('./pilot/' + name);\n", 2],
    ['path.join 앞조각', `${head}module.exports = (name) => path.join(__dirname, 'pilot', name);\n`, 2],
    ['대상보다 깊은 앞조각', `${head}module.exports = (name) => path.join(__dirname, 'pilot/sub', name);\n`, 2],
    ['범용 상위 폴더 로더', `${head}module.exports = (root, slug) => path.join(root, 'experiences', slug);\n`, 0],
  ]) {
    const pair = makePair({ extra: { [`${t}/index.html`]: 'x\n', 'experiences/drama/load.cjs': code } });
    git(pair.main, 'rm', '-r', '-q', t);
    const r = run(pair, { targets: [t], privateSlugs: ['drama'], allowAuditedHeadDynamic: true });
    assert.equal(r.code, want, `${why} ${JSON.stringify(r.violations)}`);
    if (!want) { assert.equal(r.stats.auditedHeadDynamicSkipped, 1, why); continue; }
    const hit = r.violations.find((v) => v.rule === 'static_reference');
    assert.ok(hit, `${why} ${JSON.stringify(r.violations)}`);
    assert.equal(hit.resolved.startsWith(t), true, why);
    assert.equal(r.stats.auditedHeadDynamicSkipped, 0, why);
  }
});

test('살생부: 감사된 동적 위반 걷기는 수십만 건에서도 순서를 지키고 RangeError가 나지 않는다', () => {
  const entry = { sha: 'a', mode: '100644' };
  const tree = new Map([['old.cjs', entry], ['new.cjs', { ...entry, sha: 'b' }]]);
  const violations = Array.from({ length: 400_000 }, (_, i) => ({ rule: 'dynamic_import_or_concat', repo: 'appsscript', file: i % 4 ? 'new.cjs' : 'old.cjs', line: i }));
  const stats = { auditedHeadDynamicSkipped: 0 };
  const same = violations;
  dropAuditedHeadDynamic({ which: 'appsscript', tree, headTree: new Map([['old.cjs', entry], ['new.cjs', entry]]), violations, stats });
  assert.equal(same.length, 300_000);
  assert.equal(stats.auditedHeadDynamicSkipped, 100_000);
  assert.deepEqual([violations[0].line, violations[3].line, violations.at(-1).line], [1, 5, 399_999]);
  assert.ok(violations.every((v) => v.file === 'new.cjs'));
});

test('살생부: --기존동적참조감사됨은 HEAD와 blob이 같은 파일의 범용 동적 로더만 빼고, 새 파일 · 고친 파일 · 대상 참조는 그대로 2', () => {
  const D = 'dynamic_import_or_concat'; const P = 'dynamic_path_toward_target';
  const loader = "const path = require('node:path');\nmodule.exports = (x) => require(x);\nmodule.exports.dir = (root, slug) => path.join(root, 'experiences', slug);\n";
  const targets = ['experiences/solo-backup'];
  const audit = (pair) => run(pair, { targets, allowAuditedHeadDynamic: true });
  const start = (extra) => { const pair = makePair({ extra }); git(pair.main, 'rm', '-r', '-q', ...targets); return pair; };
  const put = (pair, rel, code) => { write(pair.main, rel, code); git(pair.main, 'add', '-A'); };

  const pair = start({ 'tools/loader.cjs': loader });
  const base = run(pair, { targets });
  assert.equal(base.code, 2);
  assert.deepEqual(rules(base).sort(), [D, P], '기본값은 HEAD의 동적 로더도 막는다');
  assert.equal(base.stats.auditedHeadDynamicSkipped, 0);
  assert.equal(run(pair, { targets, allowAuditedHeadDynamic: 'yes' }).code, 2, 'true가 아닌 값은 켜지 않는다');
  const ok = audit(pair);
  assert.equal(ok.code, 0, JSON.stringify(ok.violations, null, 1));
  assert.equal(ok.stats.auditedHeadDynamicSkipped, 2);

  // ① 새 파일 · 1바이트 고친 파일 · 옮긴 파일은 그대로 막는다
  put(pair, 'tools/fresh.cjs', 'module.exports = (x) => require(x);\n');
  assert.deepEqual(audit(pair).violations.map((v) => [v.rule, v.file]), [[D, 'tools/fresh.cjs']]);
  put(pair, 'tools/fresh.cjs', "const path = require('node:path');\nmodule.exports = (root, slug) => path.join(root, 'experiences', slug);\n");
  assert.deepEqual(audit(pair).violations.map((v) => [v.rule, v.file]), [[P, 'tools/fresh.cjs']]);
  put(pair, 'tools/fresh.cjs', loader);
  assert.deepEqual(audit(pair).violations.map((v) => v.file), ['tools/fresh.cjs', 'tools/fresh.cjs'], '같은 blob이라도 HEAD의 그 경로에 없던 파일이다');
  git(pair.main, 'rm', '-q', '-f', 'tools/fresh.cjs');
  put(pair, 'tools/loader.cjs', `${loader}\n`);
  const edited = audit(pair);
  assert.equal(edited.code, 2);
  assert.deepEqual(edited.violations.map((v) => [v.rule, v.file]).sort(), [[D, 'tools/loader.cjs'], [P, 'tools/loader.cjs']]);
  assert.equal(edited.stats.auditedHeadDynamicSkipped, 0);

  // 바이트 길이가 같아도 sha가 다르면 고친 파일이다
  const sameSize = loader.replace(' ', '\t');
  assert.equal(Buffer.byteLength(sameSize), Buffer.byteLength(loader));
  put(pair, 'tools/loader.cjs', sameSize);
  const swapped = audit(pair);
  assert.equal(swapped.code, 2);
  assert.deepEqual(swapped.violations.map((v) => [v.rule, v.file]).sort(), [[D, 'tools/loader.cjs'], [P, 'tools/loader.cjs']]);
  assert.equal(swapped.stats.auditedHeadDynamicSkipped, 0);

  // ② HEAD 그대로인 파일이라도 대상을 가리키면 막고, 그 파일의 동적 로더 위반도 남긴다
  for (const [why, line, rule] of [
    ['경계 토큰', '// solo-backup 을 읽는다\n', 'boundary_token'],
    ['정적 참조', "require('../experiences/solo-backup/lib.mjs');\n", 'static_reference'],
    ['미지 앞조각 뒤에서 이어 붙인 대상', "module.exports.y = (root) => require(root + '/experiences/solo-b' + 'ackup/lib.mjs');\n", 'static_reference'],
  ]) {
    const r = audit(start({ 'tools/loader.cjs': loader + line }));
    assert.equal(r.code, 2, why);
    assert.ok(rules(r).includes(rule), `${why}: ${JSON.stringify(r.violations)}`);
    assert.ok(rules(r).includes(D) && rules(r).includes(P), why);
    assert.equal(r.stats.auditedHeadDynamicSkipped, 0, why);
  }
});

test('살생부 CLI: --기존동적참조감사됨은 명시했을 때만 켜진다', async () => {
  const { parseArgs } = await import('../tools/살생부검증.mjs');
  assert.equal(parseArgs(['--목록', 'a']).options.allowAuditedHeadDynamic, undefined);
  const { options, errors } = parseArgs(['--목록', 'a', 'b', '--기존동적참조감사됨', '--json']);
  assert.deepEqual([options.allowAuditedHeadDynamic, options.targets, options.json, errors], [true, ['a', 'b'], true, []]);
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

test('옛 모티프 주소 이동 페이지: 두 잠금 안에서만 구판 복원본을 정리하고 미이관 저장본은 지키며, 예약이 없으면 예약 칸을 새로 쓰지 않고, 잠금이 없거나 저장소가 막혀도 쓰지 않고 이동한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slug = ['gen', 'ie'].join('');
  const html = fs.readFileSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public', slug, 'index.html'), 'utf8');
  // 잠금을 기다리는 동안 0초 refresh가 먼저 떠나지 않게 이 페이지만 1초다(살생부 리다이렉트 판정 정규식은 그대로 통과한다)
  assert.match(html, /<meta http-equiv="refresh" content="1; url=\/shift\/motif\/">/u);
  assert.match('1; url=/shift/motif/', /^\s*\d+(?:\.\d*)?\s*[;,]\s*(?:url\s*=\s*)?(['"]?)(.*?)\1\s*$/iu);
  const script = html.match(/<script>([\s\S]*?)<\/script>/u)[1];
  const KEY = 'synk-genie:v1'; const CLAIM = 'synk-genie:guest-claim:v1';
  const marker = '{"events":[],"rev":9007199254740991,"migrated":"indexeddb"}';
  const fence = '{"migrated":"indexeddb"}';
  const ledger = (rev, events, more = {}) => JSON.stringify({ format: 'synk-genie-ledger', schemaVersion: 1, rev, events, ...more });
  // 기본은 Web Lock + IndexedDB가 있는 브라우저다. locks · idb: false로 없는 브라우저를, fail로 IndexedDB 실패를 흉내 낸다
  const visit = async (init, { getter, setItem, locks = true, idb = true, fail } = {}) => {
    const data = new Map(Object.entries(init)); const went = []; const writes = [];
    const state = { txOpen: false, log: [] };
    const store = { getItem: (k) => data.get(k) ?? null, setItem: setItem || ((k, v) => { writes.push({ k, tx: state.txOpen }); data.set(k, String(v)); }) };
    const window = {};
    Object.defineProperty(window, 'localStorage', { get: getter || (() => store) });
    const ctx = { window, get localStorage() { return window.localStorage; }, location: { search: '?from=a', hash: '#b', replace: (u) => went.push(u) }, setTimeout, clearTimeout };
    if (locks) ctx.navigator = { locks: fakeLocks() };
    if (idb) ctx.indexedDB = fakeIndexedDB(state, { fail });
    vm.runInNewContext(script, ctx);
    const sync = [...went];
    // 이동할 때까지 기다린다(150ms 타이머보다 먼저 끝나야 정리 경로가 실제로 돈 것이다)
    // 호스트가 멈춘 시간을 잠금 지연으로 세지 않는다. 같은 가상 시계에서 실제 150ms 타이머와
    // 모의 IndexedDB의 콜백을 함께 돌리며 약속이 마무리될 때마다 다음 타이머로 진행한다.
    for (let elapsed = 0; !went.length && elapsed < 140; elapsed++) {
      await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(1);
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(went, ['/shift/motif/?from=a#b']);
    assert.ok(writes.every((w) => w.tx), '쓰기는 IndexedDB 트랜잭션이 잠금을 쥔 동안에만');
    return { data: Object.fromEntries(data), writes: writes.map((w) => w.k), sync, log: state.log };
  };
  const R = 2 ** 53;
  const reserved = (rev) => JSON.stringify({ guest_rev: rev });
  const event = [{ id: 1 }];
  for (const [why, init, want] of [
    ['① 복원본 정리(예약 없음 → 예약 칸을 만들지 않는다)', { [KEY]: ledger(R, event) }, { [KEY]: marker }],
    ['① 복원본 + 구판이 쓴 예약', { [KEY]: ledger(R, event), [CLAIM]: reserved(R) }, { [KEY]: marker, [CLAIM]: fence }],
    ['② 사건이 빈 복원본도 표식으로', { [KEY]: ledger(R, []) }, { [KEY]: marker }],
    ['② 사건이 빈 복원본 + 구판이 쓴 예약', { [KEY]: ledger(R, []), [CLAIM]: reserved(R) }, { [KEY]: marker, [CLAIM]: fence }],
    ['이관을 마친 표식 + 구판이 쓴 예약', { [KEY]: marker, [CLAIM]: reserved(R) }, { [KEY]: marker, [CLAIM]: fence }],
  ]) assert.deepEqual((await visit(init)).data, want, why);
  for (const [why, init] of [
    ['빈 저장소', {}],
    ['이관을 마친 표식만(쓰기 0회)', { [KEY]: marker }],
    ['저장본 없이 예약만', { [CLAIM]: reserved(R) }],
    ['③ 미이관 저장본', { [KEY]: ledger(7, event) }],
    ['③ 미이관 저장본과 예약', { [KEY]: ledger(7, event), [CLAIM]: reserved(7) }],
    ['③ 이관 표식 + 진행 중 예약', { [KEY]: marker, [CLAIM]: reserved(7) }],
    ['형식이 다른 값', { [KEY]: ledger(R, event, { format: 'other' }) }],
    ['판이 다른 값', { [KEY]: ledger(R, event, { schemaVersion: 2 }) }],
    ['events가 배열이 아님', { [KEY]: ledger(R, {}) }],
    ['깨진 저장본', { [KEY]: '{' }],
    ['null 저장본', { [KEY]: 'null' }],
    ['깨진 예약', { [KEY]: marker, [CLAIM]: '{' }],
    ['빈 예약 문자열', { [KEY]: marker, [CLAIM]: '' }],
    ['이미 친 펜스', { [KEY]: marker, [CLAIM]: fence }],
  ]) {
    const r = await visit(init);
    assert.deepEqual(r.data, init, why);
    assert.deepEqual(r.writes, [], why);
  }
  // 진행 중 예약이 있어도 되살아난 저장본은 비우되, 예약은 지킨다(은퇴한 페이지와 같은 순서)
  assert.deepEqual((await visit({ [KEY]: ledger(R, event), [CLAIM]: reserved(7) })).data, { [KEY]: marker, [CLAIM]: reserved(7) });

  // ⑤ GA1 · GA5: 잠금을 쓸 수 없거나 IndexedDB가 실패하면 한 번도 쓰지 않고 이동만 한다(visit 안에서 이동 주소를 확인한다)
  const restored = { [KEY]: ledger(R, event), [CLAIM]: reserved(R) };
  for (const [why, opts, wantLog] of [
    ['Web Lock 없음', { locks: false }, []],
    ['IndexedDB 없음', { idb: false }, []],
    ['열기 onerror', { fail: 'open-error' }, [['open', 'synk-genie', 1]]],
    ['열기 onblocked', { fail: 'open-blocked' }, [['open', 'synk-genie', 1]]],
    ["'snapshots' 스토어 없음", { fail: 'no-store' }, [['open', 'synk-genie', 1], ['close']]],
    ['트랜잭션 예외', { fail: 'tx-throw' }, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['close']]],
    ['get 요청 onerror', { fail: 'get-error' }, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']]],
    ['localStorage getter SecurityError', { getter: () => { throw new Error('SecurityError'); } }, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']]],
  ]) {
    const r = await visit(restored, opts);
    assert.deepEqual([r.data, r.writes], [restored, []], why);
    assert.deepEqual(r.log, wantLog, why);
    if (opts.locks === false || opts.idb === false) assert.deepEqual(r.sync, ['/shift/motif/?from=a#b'], `${why}: 기다리지 않고 바로 이동한다`);
  }
  // 용량 초과에도 이동한다
  await visit({ [KEY]: ledger(R, event) }, { setItem: () => { throw new Error('QuotaExceededError'); } });

  // 다른 이동 페이지에는 싣지 않고, refresh도 0초 그대로다
  const others = fs.readdirSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public'), { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.html') && f !== `${slug}/index.html`);
  assert.ok(others.length > 10);
  for (const f of others) {
    const text = fs.readFileSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public', f), 'utf8');
    assert.doesNotMatch(text, /localStorage|navigator|indexedDB/u, f);
    assert.match(text, /<meta http-equiv="refresh" content="0; url=/u, f);
  }
});

/** 같은 출처의 탭들이 나눠 쓰는 Web Lock 관리자(이름 하나, 먼저 온 순서). */
function fakeLocks() {
  let held = false;
  const queue = [];
  const pump = () => {
    if (held || !queue.length) return;
    held = true;
    const { name, cb, resolve, reject } = queue.shift();
    Promise.resolve().then(() => cb({ name, mode: 'exclusive' })).then(
      (v) => { held = false; resolve(v); pump(); },
      (e) => { held = false; reject(e); pump(); },
    );
  };
  return {
    get held() { return held; },
    request(name, cb) { assert.equal(name, 'synk-genie:guest-claim:v1'); return new Promise((resolve, reject) => { queue.push({ name, cb, resolve, reject }); pump(); }); },
  };
}

/**
 * 'synk-genie' v1 'snapshots' 스토어를 가진 IndexedDB 흉내. 실제 IDB처럼 트랜잭션을 만든 것만으로는 잠금을 얻지 못하고,
 * 앞선 readwrite 트랜잭션(holdIdb로 다른 탭이 잡은 것 포함)이 끝난 뒤에야 요청이 실행된다. 이 페이지의 트랜잭션이 잠금을 쥔 동안 state.txOpen이 참이다.
 */
function idbQueue(state) {
  state.idbQueue ??= Promise.resolve();
  return state.idbQueue;
}
/** 다른 탭(BrowserLedger.transact 등)이 Web Lock 없이 'snapshots' readwrite 트랜잭션을 잡는다. 돌려준 함수로 커밋한다. */
function holdIdb(state) {
  let release;
  const gate = new Promise((r) => { release = r; });
  state.idbQueue = idbQueue(state).then(() => gate);
  return () => release();
}
function fakeIndexedDB(state, { fail } = {}) {
  idbQueue(state);
  return {
    open(name, version) {
      state.log.push(['open', name, version]);
      const req = {};
      setTimeout(() => {
        if (fail === 'open-error') { req.onerror?.(); return; }
        if (fail === 'open-blocked') { req.onblocked?.(); return; }
        const db = {
          objectStoreNames: { contains: (n) => n === 'snapshots' && fail !== 'no-store' },
          transaction(store, mode) {
            state.log.push(['tx', store, mode]);
            if (fail === 'tx-throw') throw new Error('InvalidStateError');
            const tx = {
              objectStore(s) {
                assert.equal(s, 'snapshots');
                return {
                  get(k) {
                    state.log.push(['get', k]);
                    const r = {};
                    let done;
                    const prev = idbQueue(state);
                    state.idbQueue = new Promise((res) => { done = res; });
                    prev.then(() => setTimeout(() => {
                      state.txOpen = true;
                      if (fail === 'get-error') {
                        r.onerror?.();
                        setTimeout(() => { state.txOpen = false; tx.onabort?.(); done(); }, 0);
                        return;
                      }
                      r.result = undefined;
                      r.onsuccess?.();
                      setTimeout(() => { state.txOpen = false; tx.oncomplete?.(); done(); }, 0);
                    }, 0));
                    return r;
                  },
                };
              },
            };
            return tx;
          },
          close() { state.log.push(['close']); },
        };
        req.result = db;
        req.onsuccess?.();
      }, 0);
      return req;
    },
  };
}

test('옛 모티프 주소 이동 페이지: 다른 탭이 구판 예약 잠금이나 IndexedDB 트랜잭션을 쥐면 기다렸다가 두 잠금 안에서만 쓰고, 150ms 안에 못 얻으면 저장소를 건드리지 않고 이동한다', async () => {
  const slug = ['gen', 'ie'].join('');
  const html = fs.readFileSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public', slug, 'index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/u)[1];
  const KEY = 'synk-genie:v1'; const CLAIM = 'synk-genie:guest-claim:v1';
  const marker = '{"events":[],"rev":9007199254740991,"migrated":"indexeddb"}';
  const fence = '{"migrated":"indexeddb"}';
  const R = 2 ** 53;
  const ledger = (rev, events) => JSON.stringify({ format: 'synk-genie-ledger', schemaVersion: 1, rev, events });
  const reserved = (rev) => JSON.stringify({ guest_rev: rev });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tick = () => new Promise((r) => setImmediate(r));
  const open = (init, { idb = true, webLock = true } = {}) => {
    const data = new Map(Object.entries(init)); const went = []; const writes = [];
    const locks = fakeLocks();
    const state = { txOpen: false, log: [] };
    const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { writes.push({ k, lock: locks.held, tx: state.txOpen }); data.set(k, String(v)); } };
    // 다른 탭: 같은 이름의 잠금을 먼저 쥔다
    let release = () => {};
    if (webLock) locks.request(CLAIM, () => new Promise((r) => { release = r; }));
    const page = () => {
      const ctx = { window: { localStorage: store }, navigator: { locks }, location: { search: '?from=a', hash: '#b', replace: (u) => went.push(u) }, setTimeout, clearTimeout };
      if (idb) ctx.indexedDB = fakeIndexedDB(state);
      vm.runInNewContext(script, ctx);
    };
    return { data, went, writes, state, page, release: () => release(), other: (k, v) => data.set(k, v) };
  };
  const view = (t) => Object.fromEntries(t.data);

  // ①~④는 Web Lock + IndexedDB가 모두 있는 브라우저 기준이다
  {
    const idb = true;
    const tag = 'IndexedDB';
    // ① 다른 탭이 잠금 안에서 진행 중 예약을 쓰고 놓으면, 기다린 페이지는 그 예약을 덮지 않는다
    let t = open({ [KEY]: ledger(R, [{ id: 1 }]) }, { idb });
    await tick();
    t.page();
    await sleep(20);
    assert.deepEqual([t.went, t.writes], [[], []], `${tag}: 잠금 전에는 읽지도 쓰지도 이동하지도 않는다`);
    t.other(CLAIM, reserved(7));
    t.release();
    await sleep(40);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);
    assert.deepEqual(view(t), { [KEY]: marker, [CLAIM]: reserved(7) }, tag);
    assert.deepEqual(t.writes, [{ k: KEY, lock: true, tx: idb }], `${tag}: 잠금(과 트랜잭션) 안에서만 쓴다`);
    if (idb) assert.deepEqual(t.state.log, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']]);

    // ② 다른 탭이 미이관 원장(rev 7)을 쓰고 놓으면 그대로 둔다
    t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb });
    await tick();
    t.page();
    await sleep(20);
    t.other(KEY, ledger(7, [{ id: 2 }]));
    t.other(CLAIM, reserved(7));
    t.release();
    await sleep(40);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);
    assert.deepEqual(view(t), { [KEY]: ledger(7, [{ id: 2 }]), [CLAIM]: reserved(7) }, tag);
    assert.deepEqual(t.writes, [], tag);

    if (idb) {
      // ②-2 Web Lock은 비어 있지만 다른 탭의 BrowserLedger가 'snapshots' readwrite 트랜잭션을 먼저 쥐고 rev 7 원장을 커밋하면,
      // 트랜잭션 생성 시점이 아니라 get 요청이 실제로 실행될 때(잠금 획득)까지 기다려 rev 7을 덮지 않는다
      t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb, webLock: false });
      const commitOther = holdIdb(t.state);
      await tick();
      t.page();
      await sleep(20);
      assert.deepEqual(t.state.log, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY]], 'IDB 잠금 대기: 트랜잭션과 요청은 이미 만들었다');
      assert.deepEqual([t.went, t.writes, t.state.txOpen], [[], [], false], 'IDB 잠금 대기: 다른 탭의 트랜잭션이 끝나기 전에는 읽지도 쓰지도 이동하지도 않는다');
      t.other(KEY, ledger(7, [{ id: 2 }]));
      commitOther();
      await sleep(40);
      assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], 'IDB 잠금 대기');
      assert.deepEqual(view(t), { [KEY]: ledger(7, [{ id: 2 }]), [CLAIM]: reserved(R) }, 'IDB 잠금 대기: 미이관 rev 7 원장을 보존한다');
      assert.deepEqual(t.writes, [], 'IDB 잠금 대기');
      assert.deepEqual(t.state.log.at(-1), ['close']);
    }

    // ③ 잠금을 놓으면 구판이 남긴 복원본과 예약을 그 잠금 안에서 정리한다
    t = open({ [KEY]: ledger(R, []), [CLAIM]: reserved(R) }, { idb });
    await tick();
    t.page();
    t.release();
    await sleep(40);
    assert.deepEqual(view(t), { [KEY]: marker, [CLAIM]: fence }, tag);
    assert.ok(t.writes.every((w) => w.lock && w.tx === idb), tag);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);

    // ④ 잠금을 놓지 않는 탭: 150ms 뒤 저장소를 건드리지 않고 이동하고, 늦게 얻은 잠금에서도 쓰지 않는다
    t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb });
    await tick();
    t.page();
    await sleep(100);
    assert.deepEqual(t.went, [], `${tag}: 150ms 전에는 기다린다`);
    await sleep(120);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);
    t.release();
    await sleep(40);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], `${tag}: 한 번만 이동한다`);
    assert.deepEqual(t.writes, [], tag);
    assert.deepEqual(view(t), { [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, tag);
    if (idb) assert.deepEqual(t.state.log, [], `${tag}: 늦은 잠금에서는 IndexedDB도 열지 않는다`);
  }

  // ⑤ IndexedDB가 없으면 Web Lock을 기다리지도 쓰지도 않고 바로 이동한다
  let t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb: false });
  await tick();
  t.page();
  assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], '잠금만: 바로 이동한다');
  t.release();
  await sleep(40);
  assert.deepEqual([t.went, t.writes, view(t)], [['/shift/motif/?from=a#b'], [], { [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }], '잠금만: 쓰지 않는다');

  // ⑥ GA3: Web Lock은 비어 있지만 다른 탭이 'snapshots' readwrite 트랜잭션을 250ms 넘게 쥐면, 150ms 타이머로 저장소를 건드리지 않고
  // 이동하고, 그 뒤 트랜잭션이 풀려 늦게 도착한 get 콜백도 localStorage에 쓰지 않는다
  t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { webLock: false });
  const commitLate = holdIdb(t.state);
  await tick();
  t.page();
  await sleep(100);
  assert.deepEqual([t.went, t.writes], [[], []], 'IDB 장기 점유: 150ms 전에는 기다린다');
  await sleep(160);
  assert.deepEqual([t.went, t.writes], [['/shift/motif/?from=a#b'], []], 'IDB 장기 점유: 150ms 타이머로 쓰지 않고 이동한다');
  commitLate();
  await sleep(40);
  assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], 'IDB 장기 점유: 한 번만 이동한다');
  assert.deepEqual(t.writes, [], 'IDB 장기 점유: 늦은 get 콜백도 쓰지 않는다');
  assert.deepEqual(view(t), { [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) });
  assert.deepEqual(t.state.log, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']], 'IDB 장기 점유: 늦게라도 트랜잭션을 끝내고 닫는다');
});

test('WORLD 공개본: 실제 빌드 헬퍼로 홈 사본이 빠져도 공용 three.js 정본을 scene-assets/ · town/day-assets/에 싣고, 있으면 겹쳐 싣지 않으며, 1바이트라도 다르면 멈춘다', async () => {
  const world = await import('../tools/build-world-app-public.mjs');
  assert.deepEqual(world.WORLD_THREE_FILES, ['three.module.js', 'three.core.js', 'THREE-LICENSE.txt']);
  const names = world.WORLD_THREE_FILES;
  const vendor = (n) => fs.readFileSync(path.join(ROOT, 'experiences/play-common/vendor', n));
  // 실제 빌드와 같은 규칙: 같은 산출 경로를 두 번 쓰면 멈춘다(write()의 Duplicate payload file)
  const stage = (home) => {
    const out = tmp('synk-three-out');
    const log = [];
    const put = (from, rel) => {
      const target = path.join(out, rel);
      if (fs.existsSync(target)) throw Error('Duplicate payload file: ' + rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(from, target);
      log.push(rel);
    };
    const copyTreeFn = (source, target = '', accept = () => true) => {
      for (const d of fs.readdirSync(source, { withFileTypes: true })) {
        const next = path.join(source, d.name); const rel = target ? `${target}/${d.name}` : d.name;
        if (d.isDirectory()) copyTreeFn(next, rel, accept);
        else if (accept(next, rel)) put(next, rel);
      }
    };
    const copied = [];
    const copyFileFn = (from, rel) => { copied.push([path.relative(ROOT, from).replaceAll('\\', '/'), rel]); put(from, rel); };
    world.stageWorldHomeThree({ rootDir: ROOT, homeDir: home, copyTreeFn, copyFileFn });
    world.stageWorldTownThree({ rootDir: ROOT, homeDir: home, copyFileFn });
    return { out, log, copied, bytes: (rel) => fs.readFileSync(path.join(out, rel)) };
  };
  const check = (r, why) => {
    for (const n of names) {
      assert.ok(r.bytes(`scene-assets/${n}`).equals(vendor(n)), `${why}: scene-assets/${n}`);
      assert.ok(r.bytes(`town/day-assets/${n}`).equals(vendor(n)), `${why}: town/day-assets/${n}`);
    }
  };

  // ① 홈 사본이 없다 → 정본을 scene-assets/와 town/day-assets/에 싣는다(.html은 싣지 않는다)
  const home = tmp('synk-three-home');
  write(home, 'index.html', '<p>x</p>\n');
  write(home, 'scene-assets/sky.txt', 'sky\n');
  let r = stage(home);
  check(r, '사본 없음');
  assert.deepEqual(r.copied, [...names.map((n) => [`experiences/play-common/vendor/${n}`, `scene-assets/${n}`]), ...names.map((n) => [`experiences/play-common/vendor/${n}`, `town/day-assets/${n}`])]);
  assert.equal(fs.existsSync(path.join(r.out, 'index.html')), false);
  assert.ok(r.log.includes('scene-assets/sky.txt'));

  // ② 홈 사본이 정본과 같다 → scene-assets/는 copyTree가 한 번만 싣고 겹쳐 싣지 않는다
  for (const n of names) write(home, `scene-assets/${n}`, vendor(n));
  r = stage(home);
  check(r, '같은 사본');
  for (const n of names) assert.equal(r.log.filter((x) => x === `scene-assets/${n}`).length, 1, n);
  assert.deepEqual(r.copied.map(([, rel]) => rel), names.map((n) => `town/day-assets/${n}`));
  for (const n of names) assert.equal(world.resolveWorldThreeSource(ROOT, home, n), path.join(ROOT, 'experiences/play-common/vendor', n));

  // ③ 홈 three.core.js가 1바이트 다르다 → 홈 단계와 마을 단계 모두 멈춘다
  const bad = Buffer.from(vendor('three.core.js'));
  bad[bad.length - 1] ^= 1;
  write(home, 'scene-assets/three.core.js', bad);
  const differs = /Shared three\.js differs from the home scene-assets copy: three\.core\.js/u;
  assert.throws(() => stage(home), differs);
  assert.throws(() => world.stageWorldTownThree({ rootDir: ROOT, homeDir: home, copyFileFn: () => {} }), differs);
  assert.throws(() => world.resolveWorldThreeSource(ROOT, home, 'three.core.js'), differs);

  // 정본이 없으면 홈 사본을 쓴다
  const bare = tmp('synk-three-root');
  assert.equal(world.resolveWorldThreeSource(bare, home, 'three.core.js'), path.join(home, 'scene-assets', 'three.core.js'));
});

test('[GM1] 기존 qa 기록 마크다운도 삭제 대상을 직접 경로로 가리키면 2 — 산문 속 이름 언급만 면제한다', () => {
  const targets = ['experiences/solo-backup'];
  const note = { 'experiences/drama/qa/최신기법/조사.md': 'solo-backup 이라는 이름의 다른 모델을 조사했다.\n' };
  const pair0 = makePair({ extra: note });
  git(pair0.main, 'rm', '-r', '-q', ...targets);
  assert.equal(run(pair0, { targets }).code, 0, '이름 언급만 있는 기존 기록은 통과');
  for (const [why, body, want] of [
    ['루트 링크', '재현: [열기](/experiences/solo-backup/index.html)\n', 2],
    ['상대 링크', '재현: [열기](../../solo-backup/index.html)\n', 2],
    ['참조형 링크', '재현은 [여기][1]\n\n[1]: ../../solo-backup/lib.mjs\n', 2],
    ['href 속성', '<a href="../../solo-backup/">열기</a>\n', 2],
    ['GA6 십진 문자 참조 href', '<a href="../../solo&#45;backup/index.html">열기</a>\n', 2],
    ['GA6 십육진 문자 참조 href', '<a href="../../solo&#x2d;backup/index.html">열기</a>\n', 2],
    ['문자 참조 개행이 든 href(URL 파서가 지운다)', '<a href="../../solo&#10;-backup/">열기</a>\n', 2],
    ['마크다운 백슬래시 이스케이프 링크', '[열기](../../solo\\-backup/index.html)\n', 2],
    ['앞 조각이 붙은 본문 경로 토큰(대상 도달)', '`node sub/../../../solo-backup/lib.mjs`로 돌렸다\n', 2],
    ['&NewLine; 명명 참조', '<a href="../../solo&NewLine;-backup/index.html">열기</a>\n', 2],
    ['&Tab; 명명 참조', '<a href="../../solo&Tab;-backup/index.html">열기</a>\n', 2],
    ['셸 && 뒤 상대 경로', '`pwd&&../../solo-backup/run.sh`\n', 2],
    ['셸 && 사이 폴더 경로', '`pwd&&../../solo-backup&&echo ok`\n', 2],
    ['셸 ; 뒤 상대 경로', '`cd /tmp;../../solo-backup/run.sh`\n', 2],
    ['본문 code 속 &#45; 상대 경로', '<code>../../solo&#45;backup/run.sh</code>\n', 2],
    ['본문 &amp;&amp; + &#45; 상대 경로', '<code>pwd&amp;&amp;../../solo&#45;backup/run.sh&amp;&amp;echo</code>\n', 2],
    ['본문 &#9; 탭 뒤 명시적 경로', '<pre>node&#9;experiences/solo&#45;backup/lib.mjs</pre>\n', 2],
    ['본문 &#10; 개행 뒤 명시적 경로', '<pre>node&#10;experiences/solo&#45;backup/lib.mjs</pre>\n', 2],
    ['본문 &amp;#45; 이중 복원 금지', '<code>../../solo&amp;#45;backup/run.sh</code>\n', 0],
    ['본문 &sol; 중간 ../ 오탐 금지', '<code>archive&sol;../../solo-backup/index.html</code>\n', 0],
    ['따옴표 없는 href 속성', '<a href=../../solo-backup/index.html>열기</a>\n', 2],
    ['./ ../ 경로 토큰', '`node ../../solo-backup/lib.mjs`로 돌렸다\n', 2],
    ['퍼센트 인코딩 경로', '[열기](/experiences/solo%2Dbackup/index.html)\n', 2],
    ['산문 속 전체 경로', '예전에는 experiences/solo-backup 폴더를 썼다.\n', 2],
    ['형제 이름 링크', '[열기](../../solo-backup-rust/index.html)\n', 0],
    ['GA4 경로 중간 ../ 링크(대상 밖)', '[열기](archive/../../solo-backup/index.html)\n', 0],
    ['GA4 경로 중간 ../ 산문(대상 밖)', '`archive/../../solo-backup/index.html`\n', 0],
    ['외부 주소', '[문서](https://example.com/experiences/solo-backup-guide)\n', 0],
    ['이름 언급', 'solo-backup 재현 기록\n', 0],
  ]) {
    const pair = makePair({ extra: { ...note, 'experiences/drama/qa/repro.md': body } });
    git(pair.main, 'rm', '-r', '-q', ...targets);
    assert.equal(git(pair.main, 'ls-files', '-s', 'experiences/drama/qa/repro.md').split(' ')[0], '100644');
    const r = run(pair, { targets });
    assert.equal(r.code, want, `${why}: ${JSON.stringify(r.violations)}`);
    if (want) assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'appsscript', 'experiences/drama/qa/repro.md']], why);
  }

  // GA2: 리다이렉트 폴더의 qa 기록도 직접 경로를 가리키면 막고, 그 폴더의 안내 README는 그대로 면제한다
  const readme = { 'experiences/synk-legacy-redirects/README.md': '옛 주소 experiences/solo-backup 은 /shift/로 옮겼다(solo-backup 안내).\n' };
  const pairReadme = makePair({ extra: { ...note, ...readme } });
  git(pairReadme.main, 'rm', '-r', '-q', ...targets);
  const okReadme = run(pairReadme, { targets });
  assert.equal(okReadme.code, 0, `GA2 README: ${JSON.stringify(okReadme.violations)}`);
  const redirectQa = 'experiences/synk-legacy-redirects/qa/repro.md';
  const pairQa = makePair({ extra: { ...note, ...readme, [redirectQa]: '재현: [열기](/experiences/solo-backup/index.html)\n' } });
  git(pairQa.main, 'rm', '-r', '-q', ...targets);
  assert.equal(git(pairQa.main, 'ls-files', '-s', redirectQa).split(' ')[0], '100644');
  const blocked = run(pairQa, { targets });
  assert.equal(blocked.code, 2, `GA2 qa: ${JSON.stringify(blocked.violations)}`);
  assert.deepEqual(blocked.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'appsscript', redirectQa]], 'GA2 qa');
  // 리다이렉트 폴더라도 public/ 아래는 게시 산출물이라 .md도 면제하지 않는다
  const publicNote = 'experiences/synk-legacy-redirects/public/note.md';
  const pairPublic = makePair({ extra: { ...note, ...readme, [publicNote]: '옛 주소 experiences/solo-backup 안내\n' } });
  git(pairPublic.main, 'rm', '-r', '-q', ...targets);
  const blockedPublic = run(pairPublic, { targets });
  assert.equal(blockedPublic.code, 2, `public/note.md: ${JSON.stringify(blockedPublic.violations)}`);
  assert.ok(blockedPublic.violations.some((v) => v.file === publicNote), 'public/note.md');
  assert.ok(blockedPublic.violations.every((v) => v.file === publicNote), 'public/note.md 말고는 걸리지 않는다');
});

test('[GM2] --기존동적참조감사됨은 HEAD 그대로여도 실행 비트(100755) · #! 본문 파일의 동적 로더는 빼지 않는다', () => {
  const D = 'dynamic_import_or_concat';
  const targets = ['experiences/solo-backup'];
  const pair = makePair({ extra: {
    'tools/shebang-loader.cjs': '#!/usr/bin/env node\nmodule.exports = (x) => require(x);\n',
    'tools/exec-loader.cjs': 'module.exports = (x) => require(x);\n',
    'tools/plain-loader.cjs': 'module.exports = (y) => require(y);\n',
  } });
  fs.chmodSync(path.join(pair.main, 'tools/exec-loader.cjs'), 0o755);
  git(pair.main, 'update-index', '--chmod=+x', 'tools/exec-loader.cjs');
  git(pair.main, 'commit', '-q', '-m', '실행 비트');
  pair.heads.appsscript = git(pair.main, 'rev-parse', 'HEAD');
  git(pair.main, 'rm', '-r', '-q', ...targets);
  assert.match(git(pair.main, 'ls-files', '-s', 'tools/exec-loader.cjs'), /^100755 /u);
  assert.match(git(pair.main, 'ls-files', '-s', 'tools/shebang-loader.cjs'), /^100644 /u);
  const r = run(pair, { targets, allowAuditedHeadDynamic: true });
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.file]).sort(), [[D, 'tools/exec-loader.cjs'], [D, 'tools/shebang-loader.cjs']]);
  assert.equal(r.stats.auditedHeadDynamicSkipped, 1, '100644 · 비#! 로더만 빠진다');

  // 단위: auditedCandidates 없이 불러도 100644가 아니면 빼지 않는다
  const exec = { sha: 'a', mode: '100755' }; const plain = { sha: 'b', mode: '100644' };
  const tree = new Map([['x.cjs', exec], ['y.cjs', plain]]);
  const violations = [{ rule: D, repo: 'appsscript', file: 'x.cjs' }, { rule: D, repo: 'appsscript', file: 'y.cjs' }];
  const stats = { auditedHeadDynamicSkipped: 0 };
  dropAuditedHeadDynamic({ which: 'appsscript', tree, headTree: new Map(tree), violations, stats });
  assert.deepEqual(violations.map((v) => v.file), ['x.cjs']);
  // auditedCandidates가 오면 그 집합에 든 파일만 뺀다
  const v2 = [{ rule: D, repo: 'appsscript', file: 'y.cjs' }];
  dropAuditedHeadDynamic({ which: 'appsscript', tree, headTree: new Map(tree), violations: v2, stats, auditedCandidates: new Set() });
  assert.deepEqual(v2.map((v) => v.file), ['y.cjs']);
});

test('[GM3] 합본 L0가 글로 읽히지 않으면(NUL) 조용히 건너뛰지 않고 unreadable_blob으로 2', () => {
  const pair = makeL0Pair();
  assert.equal(runRetired(pair).code, 0);
  const file = path.join(pair.talk, 'supabase/L0_스키마.sql');
  const buf = fs.readFileSync(file);
  buf[0] = 0;
  fs.writeFileSync(file, buf);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['unreadable_blob', 'talk', 'supabase/L0_스키마.sql']]);
});

test('[GM4] 봉인 앞 조각 끝에서 정확히 끝나는 토큰은 조각 경계 걸침이 아니다', () => {
  /** 슬롯 둘을 가진 봉인 SQL을 틀(tpl)대로 만든다. 끝 줄바꿈 없이 끝나는 조각도 만들 수 있다. */
  const sealed = (tpl) => {
    const sum = crypto.createHash('sha256').update(tpl('0'.repeat(64))).digest('hex');
    return tpl(sum);
  };
  const slots = (c) => `do $m$\ndeclare\n  expected constant text := '${c}'; -- migration-checksum\nbegin\n  perform '${c}'; -- migration-checksum\nend $m$;\n`;
  const tail = sealed((c) => `begin;\n${slots(c)}commit;\n-- retired-voice`);
  const head = sealed((c) => `\nselect 1;\n${slots(c)}`);
  assert.ok(tail.endsWith('-- retired-voice') && head.startsWith('\nselect 1;\n'));
  const pair = makeL0Pair();
  write(pair.talk, 'supabase/migrations/20261202011000_tail_c18.sql', tail);
  write(pair.talk, 'supabase/migrations/20261202012000_head_c18.sql', head);
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  git(pair.talk, 'commit', '-q', '-m', '꼬리 · 머리 조각');
  pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
  const r = runRetired(pair);
  assert.equal(r.code, 0, JSON.stringify(r.violations, null, 1));
  assert.equal(r.stats.sealedSkipped, 6, '봉인 c18 다섯과 합본 L0 하나');
});

test('살생부: 원격 URL 정규화(HTTPS·SSH·scp형)', () => {
  for (const u of ['https://github.com/unmet23-lab/SYNK-talk.git', 'git@github.com:unmet23-lab/SYNK-talk.git', 'ssh://git@github.com/unmet23-lab/SYNK-talk', 'https://x-token@github.com/unmet23-lab/SYNK-talk/']) {
    assert.equal(purge.normalizeRemoteSlug(u), 'unmet23-lab/synk-talk', u);
  }
  assert.equal(purge.normalizeRemoteSlug('https://github.com.evil.io/unmet23-lab/SYNK-talk.git'), null);
  assert.equal(purge.normalizeRemoteSlug('file:///tmp/SYNK-talk'), null);
});

test('살생부 CLI: 인자 누락·모르는 인자는 종료 2 (--json)', () => {
  const cli = path.join(ROOT, 'tools/살생부검증.mjs');
  let r = spawnSync(process.execPath, [cli, '--목록', 'experiences/x', '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.deepEqual(JSON.parse(r.stdout).violations.map((v) => v.rule), ['missing_synk_talk']);
  r = spawnSync(process.execPath, [cli, '--모름'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});

// ───────────── check-solio-isolation ─────────────

test('솔리오 격리: 실제 현재 저장소는 통과(0)', () => {
  const r = iso.checkSolioIsolation({ repoRoot: ROOT });
  assert.equal(r.code, 0, JSON.stringify(r.violations.slice(0, 10), null, 1));
  assert.ok(r.scannedSourceFiles > 100);
});

function isoRepo() {
  const root = tmp('synk-iso');
  write(root, 'desktop/src/main.cjs', "const x = require('./util.cjs');\nmodule.exports = x;\n");
  write(root, 'desktop/src/util.cjs', 'module.exports = 1;\n');
  write(root, 'packages/atlas/tools/map.mjs', "import k from '../../../tools/lib/클로드키.js';\nexport default k;\n");
  write(root, 'packages/motif/src/index.mjs', 'export const a = 1;\n');
  write(root, 'experiences/demo/build.cjs', "require('../../tools/lib/loom.js');\n");
  write(root, 'experiences/demo/app.mjs', "import './local.mjs';\n");
  return root;
}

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

function makeAsar(file, tree) {
  const json = Buffer.from(JSON.stringify(tree));
  const pad = (4 - (json.length % 4)) % 4;
  const headerPickle = Buffer.alloc(8 + json.length + pad);
  headerPickle.writeUInt32LE(4 + json.length + pad, 0);
  headerPickle.writeUInt32LE(json.length, 4);
  json.copy(headerPickle, 8);
  const sizePickle = Buffer.alloc(8);
  sizePickle.writeUInt32LE(4, 0);
  sizePickle.writeUInt32LE(headerPickle.length, 4);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([sizePickle, headerPickle, Buffer.from('payload')]));
  return file;
}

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

// ───────────── 1차 교차 검수(cortex-opus-impl-20261210) 지적 회귀 시험 — 살생부 ─────────────

test('[GC1] origin URL의 자격 증명은 info·위반·--json·일반 출력 어디에도 나오지 않는다', () => {
  const secret = 'ghp_SECRETtok3n';
  assert.equal(purge.sanitizeGitUrl(`https://user:${secret}@github.com/unmet23-lab/x.git`), 'https://github.com/unmet23-lab/x.git');
  assert.equal(purge.sanitizeGitUrl(`실패: https://${secret}@github.com/a/b 에서`), '실패: https://github.com/a/b 에서');
  assert.equal(purge.sanitizeGitUrl('git@github.com:unmet23-lab/x.git'), 'git@github.com:unmet23-lab/x.git');
  assert.equal(purge.sanitizeGitUrl(`https://github.com/a/b.git?access_token=${secret}#x 끝`), 'https://github.com/a/b.git 끝'); // GD20

  const ok = makePair({ mainOrigin: `https://user:${secret}@github.com/unmet23-lab/synk-appsscript.git` });
  git(ok.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const r = run(ok, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 0, JSON.stringify(r.violations));
  assert.equal(r.repos.appsscript.originUrl, 'https://github.com/unmet23-lab/synk-appsscript.git');
  assert.ok(!JSON.stringify(r).includes(secret));

  const bad = makePair({ mainOrigin: `https://user:${secret}@gitlab.com/unmet23-lab/synk-appsscript.git` });
  git(bad.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const r2 = run(bad, { targets: ['experiences/solo-backup'] });
  assert.deepEqual(rules(r2), ['origin_not_canonical']);
  assert.ok(!JSON.stringify(r2).includes(secret));

  const cli = path.join(ROOT, 'tools/살생부검증.mjs');
  for (const extraArgs of [['--json'], []]) {
    const c = spawnSync(process.execPath, [cli, '--저장소', bad.main, '--synk-talk', bad.talk, '--목록', 'experiences/solo-backup', ...extraArgs], { encoding: 'utf8', timeout: 120000 });
    assert.equal(c.status, 2);
    assert.ok(!c.stdout.includes(secret) && !c.stderr.includes(secret), c.stdout);
  }
});

test('[GC2] --목록에 없는 파일을 함께 지운 후보 트리는 미지정 삭제로 2', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup', 'tools/lib/확정대조.js');
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 2);
  const v = r.violations.find((x) => x.rule === 'undeclared_deletion_in_tree');
  assert.ok(v, JSON.stringify(r.violations));
  assert.deepEqual(v.files, ['tools/lib/확정대조.js']);
  // 둘 다 목록에 있으면 통과
  assert.equal(run(pair, { targets: ['experiences/solo-backup', 'tools/lib/확정대조.js'] }).code, 0);
});

test('[GC3·C1] 확장자 생략·폴더 index·상위/하위 폴더·TS의 .js→.ts 참조도 정적 참조로 잡는다', () => {
  const cases = [
    { target: 'tools/lib/old-helper.js', file: 'tools/lib/run.cjs', code: "module.exports = require('./old-helper');\n" },
    { target: 'tools/카본조사/index.js', file: 'tools/a.cjs', code: "module.exports = require('./카본조사');\n" },
    { target: 'tools/수요판정.js', file: 'tools/수요스캔/b.cjs', code: "module.exports = require('../수요판정');\n" },
    { target: 'src/foo/util.ts', file: 'src/foo/main.ts', code: "import { u } from './util.js';\nexport const m = u;\n" },
    { target: 'src/foo/util.ts', file: 'src/bar.mjs', code: "export * from './foo/util';\n" },
  ];
  for (const c of cases) {
    const pair = makePair({ extra: { [c.target]: 'module.exports = 1;\n' } });
    git(pair.main, 'rm', '-q', c.target);
    write(pair.main, c.file, c.code);
    git(pair.main, 'add', c.file);
    const r = run(pair, { targets: [c.target] });
    assert.equal(r.code, 2, c.file);
    const hit = r.violations.find((v) => v.rule === 'static_reference' && v.file === c.file);
    assert.ok(hit, `${c.file}: ${JSON.stringify(r.violations)}`);
  }
});

test('[GC4] TS 정규식 폴백: 문자열 결합 import는 이어 붙여 확정하고, 미확정 결합·템플릿은 dynamic_import_or_concat로 2', () => {
  let pair = makePair({ extra: { 'tools/legacy.js': 'module.exports = 1;\n' } });
  git(pair.main, 'rm', '-q', 'tools/legacy.js');
  write(pair.main, 'tools/load.ts', "export const l = () => import('./legacy' + '.js');\n");
  git(pair.main, 'add', 'tools/load.ts');
  let r = run(pair, { targets: ['tools/legacy.js'] });
  assert.ok(r.violations.some((v) => v.rule === 'static_reference' && v.file === 'tools/load.ts' && v.resolved === 'tools/legacy.js'), JSON.stringify(r.violations));

  for (const code of ["export const l = (n: string) => import('./le' + n);\n", 'export const l = (n: string) => require(`./${n}`);\n', 'export const l = (p: string) => import(p);\n']) {
    pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    write(pair.main, 'tools/dyn.tsx', code);
    git(pair.main, 'add', 'tools/dyn.tsx');
    r = run(pair, { targets: ['experiences/solo-backup'] });
    assert.equal(r.code, 2, code);
    assert.ok(rules(r).includes('dynamic_import_or_concat'), `${code}: ${JSON.stringify(r.violations)}`);
  }
});

test('[GC5] UTF-16 스크립트도 해독해 스캔하고, 읽지 못한 blob은 조용히 건너뛰지 않는다', () => {
  const ps = '# 정리\r\nRemove-Item experiences/solo-backup -Recurse\r\n';
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(ps, 'utf16le')]);
  const leNoBom = Buffer.from('Remove-Item experiences/solo-backup\r\n', 'utf16le');
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(ps, 'utf16le').swap16()]);
  assert.equal(purge.decodeTextBlob(le), ps);
  assert.equal(purge.decodeTextBlob(be), ps);
  assert.match(purge.decodeTextBlob(leNoBom), /experiences\/solo-backup/);
  assert.equal(purge.decodeTextBlob(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0x0d, 1, 2, 0, 3])), null);

  for (const buf of [le, leNoBom, be]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    write(pair.main, 'tools/정리.ps1', buf);
    git(pair.main, 'add', 'tools/정리.ps1');
    const r = run(pair, { targets: ['experiences/solo-backup'] });
    assert.equal(r.code, 2);
    assert.ok(r.violations.some((v) => v.rule === 'boundary_token' && v.file === 'tools/정리.ps1'), JSON.stringify(r.violations));
  }
  const pair = makePair();
  const blobs = purge.readBlobs(pair.main, ['0123456789abcdef0123456789abcdef01234567']);
  assert.deepEqual(blobs.missing, ['0123456789abcdef0123456789abcdef01234567']);
});

test('[GC6·C2] 리다이렉트는 실제 규칙 파일의 출발 경로에서만 인정하고, 하위 파일 경로 목록에서도 슬러그를 뽑는다', () => {
  const setRedirect = (pair, files) => {
    git(pair.main, 'rm', '-r', '-q', '--cached', 'experiences/synk-legacy-redirects');
    fs.rmSync(path.join(pair.main, 'experiences/synk-legacy-redirects'), { recursive: true, force: true });
    for (const [rel, content] of Object.entries(files)) write(pair.main, `experiences/synk-legacy-redirects/${rel}`, content);
    git(pair.main, 'add', '-A', 'experiences/synk-legacy-redirects');
    git(pair.main, 'commit', '-q', '-m', 'redirects');
    const head = git(pair.main, 'rev-parse', 'HEAD');
    return ({ repo }) => (repo === 'appsscript' ? head : pair.heads.talk);
  };
  const fileTargets = ['experiences/solo-backup/index.html', 'experiences/solo-backup/lib.mjs'];
  // README 언급·주석만 있으면 통과하지 못한다
  for (const files of [
    { 'README.md': '# 이동\nsolo-backup 은 /shift/ 로 옮겼다\n', 'build.mjs': "export const MAP = { '20260909': '/lab/' };\n" },
    { 'build.mjs': "// 'solo-backup': '/shift/' 는 나중에\nexport const MAP = { '20260909': '/lab/' };\n" },
    { 'map.mjs': "export default [['solo-backup', '/shift/']];\n" }, // GA7: 읽는 곳 없는 모듈
    { _redirects: '/solo-backup/help /new-help 301\n/solo-backup\n' }, // GD19: 하위 경로·목적지 없는 줄
  ]) {
    const pair = makePair();
    const remoteCheckFn = setRedirect(pair, files);
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    // (파일 단위 대상은 'index.html' 같은 이름 토큰이 형제 체험 경로에도 걸려 경계 위반이 함께 날 수 있다 — 리다이렉트 판정만 본다)
    const redirectHits = (r) => r.violations.filter((v) => v.rule === 'legacy_redirect_missing');
    assert.deepEqual(rules(run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn })), ['legacy_redirect_missing', ...(files['map.mjs'] ? ['boundary_token'] : [])], JSON.stringify(files));
    const byFiles = run(pair, { targets: fileTargets, remoteCheckFn });
    assert.equal(byFiles.code, 2);
    assert.deepEqual(redirectHits(byFiles).map((v) => v.slug), ['solo-backup'], JSON.stringify(byFiles.violations));
    assert.deepEqual(redirectHits(run(pair, { targets: fileTargets, remoteCheckFn, privateSlugs: ['solo-backup'] })), []);
    assert.equal(redirectHits(run(pair, { targets: fileTargets, remoteCheckFn, privateSlugs: ['solo-backup'], publicSlugs: ['solo-backup'] })).length, 1);
  }
  // 실제 규칙 파일(_redirects · vercel.json · netlify.toml · JS 키)은 인정
  for (const files of [
    { _redirects: '/solo-backup/*  /shift/  301\n' },
    // r6 GA6: Vercel `/(.*)`는 슬래시가 필수라 `/solo-backup` 자체는 따로 적어야 한다(실제 Vercel 동작). `/:path*`는 폴더 자신도 받는다
    { 'vercel.json': JSON.stringify({ redirects: [{ source: '/solo-backup', destination: '/shift/' }, { source: '/solo-backup/(.*)', destination: '/shift/' }] }) },
    { 'vercel.json': JSON.stringify({ redirects: [{ source: '/solo-backup/:path*', destination: '/shift/' }] }) },
    { 'netlify.toml': '[[redirects]]\nfrom = "/solo-backup/*"\nto = "/shift/"\n' },
    { 'netlify.toml': '[[redirects]]\nfrom = "/experiences/solo-backup/*"\nto = "/shift/"\n[[redirects]]\nfrom = "/solo-backup"\nto = "/shift/"\n' },
    { _redirects: '/solo-backup /shift/ 301\n' },
  ]) {
    const pair = makePair();
    const remoteCheckFn = setRedirect(pair, files);
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    const r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn });
    assert.equal(r.code, 0, `${JSON.stringify(files)} ${JSON.stringify(r.violations)}`);
    const byFiles = run(pair, { targets: fileTargets, remoteCheckFn });
    assert.ok(!rules(byFiles).includes('legacy_redirect_missing'), `${JSON.stringify(files)} ${JSON.stringify(byFiles.violations)}`);
  }
  // 체험의 하위 파일 하나만 지우고 진입점이 남으면 리다이렉트가 필요 없다
  const pair = makePair();
  git(pair.main, 'rm', '-q', 'experiences/solo-backup/lib.mjs');
  const r = run(pair, { targets: ['experiences/solo-backup/lib.mjs'] });
  assert.ok(!rules(r).includes('legacy_redirect_missing'), JSON.stringify(r.violations));
});

test('[GD14·GD16·GD17·GD18·D4] 형제 HEAD 참조·미해석 require·TS 경로 조립·gltf·TS 인라인 주석 import는 2', () => {
  const cases = [
    ['tools/m.cjs', "const M = { a: './lib/확정대조' };\nmodule.exports = (k) => require(M[k]);\n", 'dynamic_import_or_concat'],
    ['tools/p.ts', "import path from 'node:path';\nexport const f = (n: string) => path.join(__dirname, 'lib', n);\n", 'dynamic_path_toward_target'],
    ['tools/i.ts', "import {\n  x, // don't remove; legacy\n} from './lib/확정대조';\n", 'static_reference'],
    ['tools/m.gltf', '{"images":[{"uri":"lib/확정대조.js"}]}\n', 'boundary_token'],
  ];
  for (const [rel, code, rule] of cases) {
    const pair = makePair();
    git(pair.main, 'rm', '-q', 'tools/lib/확정대조.js');
    write(pair.main, rel, code);
    git(pair.main, 'add', rel);
    assert.ok(rules(run(pair, { targets: ['tools/lib/확정대조.js'] })).includes(rule), rel);
  }
  const pair = makePair();
  write(pair.talk, 'App.js', "export const p = 'experiences/solo-backup/index.html';\n");
  git(pair.talk, 'add', 'App.js'); git(pair.talk, 'commit', '-q', '-m', 'ref');
  const talkHead = git(pair.talk, 'rev-parse', 'HEAD');
  write(pair.talk, 'App.js', 'export default null;\n');
  git(pair.talk, 'add', 'App.js'); // 인덱스에서만 지움
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn: ({ repo }) => (repo === 'talk' ? talkHead : pair.heads.appsscript) });
  assert.ok(r.violations.some((v) => v.repo === 'talk-head'), JSON.stringify(r.violations));
});

test('[GA1] 호출자의 후보 GIT_INDEX_FILE을 본 저장소 검사에 그대로 쓰고 형제 저장소에는 섞지 않는다', () => {
  const pair = makePair();
  const cand = path.join(tmp('synk-ga1-idx'), 'candidate.index');
  fs.copyFileSync(path.join(pair.main, '.git', 'index'), cand); // 후보 인덱스에는 삭제 대상이 아직 남아 있다
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup'); // 기본 인덱스·작업본에서는 지웠다
  assert.equal(run(pair, { targets: ['experiences/solo-backup'] }).code, 0, '기본 인덱스 기준은 통과');
  const prev = process.env.GIT_INDEX_FILE;
  try {
    for (const idx of [cand, path.relative(process.cwd(), cand)]) {
      process.env.GIT_INDEX_FILE = idx;
      const r = run(pair, { targets: ['experiences/solo-backup'] });
      assert.equal(r.code, 2, idx);
      assert.ok(rules(r).includes('target_not_staged_for_removal'), JSON.stringify(r.violations));
      assert.ok(!r.violations.some((v) => v.repo === 'talk'), `형제 저장소에 후보 인덱스가 섞였다: ${JSON.stringify(r.violations)}`);
      assert.match(r.talkCandidateTreeSha, /^[0-9a-f]{40}$/);
    }
  } finally {
    if (prev === undefined) delete process.env.GIT_INDEX_FILE; else process.env.GIT_INDEX_FILE = prev;
  }
});

test('[GA14·GA24·GA50·GA51] TS 폴백 import/export 토큰 스캔 · 구조 분해 path 별칭 · 퍼센트 인코딩 자산 참조', () => {
  // GA14: 문자열 안의 from은 모듈 문이 아니다
  let pair = makePair({ extra: { 'tools/legacy.js': 'module.exports = 1;\n' } });
  git(pair.main, 'rm', '-q', 'tools/legacy.js');
  write(pair.main, 'tools/help.ts', "export const help = \"from './legacy'\";\nexport default help;\n");
  git(pair.main, 'add', 'tools/help.ts');
  let r = run(pair, { targets: ['tools/legacy.js'] });
  assert.equal(r.code, 0, JSON.stringify(r.violations));
  // GA24: 중괄호 안 문자열 지정자의 ;에서 끊기지 않는다 · export type { } from 도 잡는다
  for (const code of ["import { \"a;b\" as ab } from './옛도구';\nexport const x = ab;\n", "export type { \"a;b\" as T } from './옛도구';\n", "import def, * as ns from './옛도구'\n"]) {
    pair = makePair({ extra: { 'tools/옛도구.js': 'module.exports = 1;\n' } });
    git(pair.main, 'rm', '-q', 'tools/옛도구.js');
    write(pair.main, 'tools/u.ts', code);
    git(pair.main, 'add', 'tools/u.ts');
    r = run(pair, { targets: ['tools/옛도구.js'] });
    assert.ok(r.violations.some((v) => v.rule === 'static_reference' && v.file === 'tools/u.ts' && v.target === 'tools/옛도구.js'), `${code}: ${JSON.stringify(r.violations)}`);
  }
  // GA50: 구조 분해로 받은 join·resolve 경로 조립
  for (const code of [
    "import { join as j, resolve } from 'node:path';\nexport const f = (n: string) => j(__dirname, 'lib', n);\n",
    "const { resolve: r2 } = require('path');\nexport const f = (n: string) => r2(__dirname, 'lib', n);\n",
    "import { join } from 'path';\nexport const f = join(__dirname, 'lib', '확정대조.js');\n",
  ]) {
    pair = makePair();
    git(pair.main, 'rm', '-q', 'tools/lib/확정대조.js');
    write(pair.main, 'tools/p.ts', code);
    git(pair.main, 'add', 'tools/p.ts');
    r = run(pair, { targets: ['tools/lib/확정대조.js'] });
    assert.ok(r.violations.some((v) => ['dynamic_path_toward_target', 'static_reference'].includes(v.rule) && v.file === 'tools/p.ts'), `${code}: ${JSON.stringify(r.violations)}`);
  }
  // 배열 .join(…)은 path 조립이 아니다
  pair = makePair();
  git(pair.main, 'rm', '-q', 'tools/lib/확정대조.js');
  write(pair.main, 'tools/q.ts', "import { join } from 'node:path';\nexport const s = ['lib', 'x'].join('/');\nexport const k = join('fixtures', 'a.json');\n");
  git(pair.main, 'add', 'tools/q.ts');
  assert.equal(run(pair, { targets: ['tools/lib/확정대조.js'] }).code, 0);
  // GA51: 퍼센트 인코딩된 자산 경로
  for (const [rel, code] of [['tools/m.gltf', '{"images":[{"uri":"../assets/cover%20art.png"}]}\n'], ['tools/v.html', '<img src="/assets/cover%20art.png">\n']]) {
    pair = makePair({ extra: { 'assets/cover art.png': 'x' } });
    git(pair.main, 'rm', '-q', 'assets/cover art.png');
    write(pair.main, rel, code);
    git(pair.main, 'add', rel);
    r = run(pair, { targets: ['assets/cover art.png'] });
    assert.ok(r.violations.some((v) => v.rule === 'boundary_token' && v.file === rel), `${rel}: ${JSON.stringify(r.violations)}`);
  }
});

test('[GA30·GA52] 소비처 없는 build.mjs · 필수 매개변수 리다이렉트는 인정하지 않는다', () => {
  const commitAll = (pair) => {
    git(pair.main, 'add', '-A');
    git(pair.main, 'commit', '-q', '-m', 'redirects');
    const head = git(pair.main, 'rev-parse', 'HEAD');
    return ({ repo }) => (repo === 'appsscript' ? head : pair.heads.talk);
  };
  // 소비처 없는 build.mjs 튜플·키
  for (const build of ["export const MAP = [['/solo-backup', '/shift/']];\n", "export const MAP = { 'solo-backup': '/shift/' };\n"]) {
    const pair = makePair();
    write(pair.main, 'experiences/synk-legacy-redirects/build.mjs', build);
    write(pair.main, 'package.json', '{"name":"t","private":true}\n');
    const remoteCheckFn = commitAll(pair);
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    assert.deepEqual(rules(run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn })), ['legacy_redirect_missing'], build);
  }
  // 같은 폴더 package.json이 부르면 인정
  {
    const pair = makePair();
    write(pair.main, 'package.json', '{"name":"t","private":true}\n');
    write(pair.main, 'experiences/synk-legacy-redirects/package.json', '{"scripts":{"build":"node build.mjs"}}\n');
    const remoteCheckFn = commitAll(pair);
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    const r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn });
    assert.equal(r.code, 0, JSON.stringify(r.violations));
  }
  // GA52: /slug/:id 는 /slug 자체를 받지 못한다
  for (const [redirects, ok] of [['/solo-backup/:id /shift/ 301\n', false], ['/solo-backup/:id* /shift/ 301\n', false], ['/solo-backup/ /shift/ 301\n', true]]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', '--cached', 'experiences/synk-legacy-redirects');
    fs.rmSync(path.join(pair.main, 'experiences/synk-legacy-redirects'), { recursive: true, force: true });
    write(pair.main, 'experiences/synk-legacy-redirects/_redirects', redirects);
    const remoteCheckFn = commitAll(pair);
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    const r = run(pair, { targets: ['experiences/solo-backup'], remoteCheckFn });
    assert.equal(rules(r).includes('legacy_redirect_missing'), !ok, `${redirects} ${JSON.stringify(r.violations)}`);
  }
});

test('[GA17] 실제 원격 확인 자식 git은 전역 insteadOf·GIT_CONFIG_* 주입 재작성을 물려받지 않는다', () => {
  // 로컬 bare 저장소 + 가짜 정본 URL을 그쪽으로 바꾸는 임시 전역 설정
  const src = tmp('synk-ga17-src');
  write(src, 'a.txt', 'x\n');
  git(src, 'init', '-q', '-b', 'master');
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', 'c');
  const bareParent = tmp('synk-ga17-bare');
  const bare = path.join(bareParent, 'x.git');
  git(bareParent, 'clone', '-q', '--bare', src, bare);
  const bareUrl = bare.replace(/\\/g, '/');
  const fakeUrl = 'https://synk-fake-remote.invalid/unmet23-lab/synk-appsscript.git';
  const globalCfg = path.join(tmp('synk-ga17-cfg'), 'gitconfig');
  fs.writeFileSync(globalCfg, `[url "${bareUrl}"]\n\tinsteadOf = ${fakeUrl}\n`);
  const sha = git(src, 'rev-parse', 'HEAD');

  // 대조군: 같은 전역 설정을 그대로 물려받은 평범한 git은 bare 저장소로 재작성돼 성공한다
  const control = spawnSync('git', ['ls-remote', fakeUrl, 'refs/heads/master'], { encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: globalCfg }, timeout: 60000 });
  assert.equal(control.status, 0, control.stderr);
  assert.ok(control.stdout.startsWith(sha));

  const saved = { ...process.env };
  try {
    process.env.GIT_CONFIG_GLOBAL = globalCfg;
    assert.throws(() => purge.defaultRemoteCheck({ url: fakeUrl }), /synk-fake-remote.invalid/); // 재작성 없이 원래 주소로 접속을 시도했다
    // GIT_CONFIG_COUNT 환경 주입 재작성도 떼어 낸다
    delete process.env.GIT_CONFIG_GLOBAL;
    Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.${bareUrl}.insteadOf`, GIT_CONFIG_VALUE_0: fakeUrl });
    const control2 = spawnSync('git', ['ls-remote', fakeUrl, 'refs/heads/master'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(control2.status, 0, control2.stderr);
    assert.throws(() => purge.defaultRemoteCheck({ url: fakeUrl }), /synk-fake-remote.invalid/); // 재작성 없이 원래 주소로 접속을 시도했다
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});

// ───────────── 1차 교차 검수 지적 회귀 시험 — 솔리오 격리 ─────────────

test('[GB17·B3] 산출물·의존성 금지 목록은 소스 금지 목록과 같은 정본 — 코텍스 내부 모듈 어느 것도 들어가면 2', () => {
  for (const name of ['고유엔진증류팩.mjs', '워커기억주입.js', '판단예산발급.mjs', '이해도검문.mjs', 'cjs-readonly-resolver.cjs', 'esm-readonly-resolver.mjs', '원장스풀러.js', '판단모델.js', '현장주입.js', '워커검수루프.js', '살생부검증.mjs', '오리진자율엔진.mjs', '기술흡수관문.mjs']) {
    const d = tmp('synk-dist-gb17');
    write(d, 'index.html', 'ok');
    write(d, `assets/${name}`, 'x');
    const r = iso.checkSolioIsolation({ repoRoot: d, bundlePaths: [d], skipSource: true });
    assert.equal(r.code, 2, name);
    // 소스 경로 금지와도 같은 목록
    assert.equal(iso.isHardForbiddenPath(`tools/${name}`) || iso.isHardForbiddenPath(`tools/lib/${name}`), true, name);
  }
  for (const stem of iso.CORPORATE_INTERNAL_MODULES) assert.ok(iso.FORBIDDEN_ENTRY_TOKENS.includes(stem), stem);
  // package.json 의존성(BOM 포함)
  for (const dep of ['@synk/origin-kernel', 'file:../../tools/lib/판단모델.js', 'file:../tools/고유엔진증류팩.mjs']) {
    const root = isoRepo();
    write(root, 'packages/motif/package.json', `﻿${JSON.stringify({ name: '@synk/motif', dependencies: { x: dep } })}`);
    const r = iso.checkSolioIsolation({ repoRoot: root });
    assert.ok(r.violations.some((v) => v.rule === 'package_dependency' && v.file === 'packages/motif/package.json'), `${dep}: ${JSON.stringify(r.violations)}`);
  }
});

test('[GB18] 허용·범위 밖 모듈을 거쳐 2·3단계 뒤에서 법인 커널이나 비허용 tools를 끌어오면 2', () => {
  // ① 범위 밖 일반 모듈 → 비허용 tools
  let root = isoRepo();
  write(root, 'experiences/demo/server.mjs', "import h from '../../lib/helper.mjs';\nexport default h;\n");
  write(root, 'lib/helper.mjs', "import x from '../tools/lib/비밀도구.js';\nexport default x;\n");
  write(root, 'tools/lib/비밀도구.js', 'module.exports = 1;\n');
  let r = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(r.violations.some((v) => v.rule === 'transitive_internal_tool_reference' && v.file === 'experiences/demo/server.mjs'), JSON.stringify(r.violations));
  // ② 허용 쌍(레거시 공유 모듈) → 2단계 → 3단계에서 법인 커널
  root = isoRepo();
  write(root, 'experiences/synk-town/core.mjs', "import life from '../../tools/lib/loom-life.js';\nexport default life;\n");
  write(root, 'tools/lib/loom-life.js', "module.exports = require('./deep');\n");
  write(root, 'tools/lib/deep.js', "module.exports = require('../../packages/origin-kernel/src/index.mjs');\n");
  write(root, 'packages/origin-kernel/src/index.mjs', 'export const k = 1;\n');
  r = iso.checkSolioIsolation({ repoRoot: root });
  const hit = r.violations.find((v) => v.rule === 'transitive_hard_forbidden' && v.file === 'experiences/synk-town/core.mjs');
  assert.ok(hit, JSON.stringify(r.violations));
  assert.deepEqual(hit.via, ['tools/lib/loom-life.js', 'tools/lib/deep.js']);
  // ③ 허용 쌍 뒤의 일반 공유 도구는 그대로 통과(기존 빌드 보존)
  root = isoRepo();
  write(root, 'experiences/synk-town/core.mjs', "import life from '../../tools/lib/loom-life.js';\nexport default life;\n");
  write(root, 'tools/lib/loom-life.js', "module.exports = require('./loom-util.js');\n");
  write(root, 'tools/lib/loom-util.js', 'module.exports = 1;\n');
  assert.equal(iso.checkSolioIsolation({ repoRoot: root }).code, 0);
});

test('[GB19] desktop/package.json도 검사 범위 — 법인 커널 의존성 선언은 2', () => {
  const root = isoRepo();
  write(root, 'desktop/package.json', JSON.stringify({ name: 'synk-desktop', optionalDependencies: { '@synk/origin-kernel': 'workspace:*' } }));
  const r = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(r.violations.some((v) => v.rule === 'package_dependency' && v.file === 'desktop/package.json'), JSON.stringify(r.violations));
});

test('[GB20·B1] HTML 인라인 스크립트·importmap·루트 상대 경로·쿼리 붙은 경로·커널 토큰도 검사한다', () => {
  for (const [html, rule] of [
    ['<script type="module">import k from "../../packages/origin-kernel/src/index.mjs";</script>', 'hard_forbidden_reference'],
    ['<script>const m = await import("../../tools/오리진자율엔진.mjs");</script>', 'hard_forbidden_reference'],
    ['<script type="importmap">{"imports":{"k":"../../tools/lib/판단모델.js"}}</script>', 'hard_forbidden_reference'],
    ['<script src="/tools/lib/x.js"></script>', 'runtime_internal_tool_reference'],
    ['<script src="../../packages/origin-kernel/src/index.mjs?v=1#a"></script>', 'hard_forbidden_reference'],
    ['<p data-x="origin-kernel"></p>', 'origin_kernel_token'],
  ]) {
    const root = isoRepo();
    write(root, 'experiences/demo/index.html', `<!doctype html>\n${html}\n`);
    const r = iso.checkSolioIsolation({ repoRoot: root });
    assert.equal(r.code, 2, html);
    assert.ok(r.violations.some((v) => v.rule === rule && v.file === 'experiences/demo/index.html'), `${html}: ${JSON.stringify(r.violations)}`);
  }
  // 깨끗한 인라인 스크립트·외부 주소·쿼리는 통과
  const root = isoRepo();
  write(root, 'experiences/demo/index.html', '<script type="module">import "./app.mjs";</script><script src="https://cdn.example/x.js?a=/tools/x"></script><a href="./app.mjs?v=../../tools/y">x</a>\n');
  assert.equal(iso.checkSolioIsolation({ repoRoot: root }).code, 0);
});

test('[GB21·B2] 런타임 파일은 이름 접두어(render·sync·capture·build)로 비런타임이 되지 않는다', () => {
  for (const p of ['desktop/src/renderer.js', 'desktop/src/build.js', 'desktop/renderer/sync.js', 'experiences/demo/render-card.mjs', 'experiences/demo/capture.js', 'experiences/demo/checkout.mjs', 'experiences/demo/public/build-ui.js']) {
    assert.equal(iso.isNonRuntimeFile(p), false, p);
  }
  for (const p of ['experiences/demo/build-x.mjs', 'experiences/demo/build.cjs', 'experiences/demo/qa.js', 'experiences/demo/tests/a.mjs', 'experiences/demo/x-qa.mjs']) {
    assert.equal(iso.isNonRuntimeFile(p), true, p);
  }
  assert.equal(iso.isNonRuntimeFile('experiences/demo/qaXjs'), false, 'qa 정규식의 점은 글자 그대로');
  for (const rel of ['desktop/src/renderer.js', 'experiences/demo/render-card.mjs']) {
    const root = isoRepo();
    write(root, rel, "import x from '../../tools/lib/some.js';\nexport default x;\n");
    const r = iso.checkSolioIsolation({ repoRoot: root });
    assert.ok(r.violations.some((v) => v.rule === 'runtime_internal_tool_reference' && v.file === rel), `${rel}: ${JSON.stringify(r.violations)}`);
  }
});

test('[GB22] 저장소 루트 부재·스캔 0개는 통과가 아니라 2', () => {
  const missing = path.join(tmp('synk-iso-missing'), 'no-such-repo');
  let r = iso.checkSolioIsolation({ repoRoot: missing });
  assert.equal(r.code, 2);
  assert.equal(r.violations[0].rule, 'invalid_repo_root');
  r = iso.checkSolioIsolation({ repoRoot: tmp('synk-iso-empty') });
  assert.equal(r.code, 2);
  assert.ok(r.violations.some((v) => v.rule === 'invalid_repo_root'));
  const cli = path.join(ROOT, 'tools/check-solio-isolation.mjs');
  const c = spawnSync(process.execPath, [cli, '--저장소', missing, '--json'], { encoding: 'utf8' });
  assert.equal(c.status, 2);
});

// ───────────── 아스트라·카본 지적 회귀 시험 — 솔리오 격리 · 리졸버 ─────────────

test('[GA11·GA21·GA36·GA37] 비런타임도 동적 tools 차단(GA15) · 범위 밖 중간 모듈의 동적 tools · 폴더형 desktop main · 범위 밖 관통 재진입', () => {
  // GA15: 허용 고객 패키지 아래 접두어만 통과
  let root = isoRepo();
  write(root, 'experiences/demo/scripts/ok.mjs', "export const f = (n) => import('../../../packages/atlas/' + n);\n");
  let r = iso.checkSolioIsolation({ repoRoot: root });
  assert.equal(r.code, 0, JSON.stringify(r.violations));
  for (const pre of ['tools/g/', 'tools/lib/워커', 'packages/origin-', 'packages/atlas', 'pack']) {
    write(root, 'experiences/demo/scripts/gen.mjs', `export const f = (n) => import('../../../${pre}' + n);\n`);
    r = iso.checkSolioIsolation({ repoRoot: root });
    assert.ok(r.violations.some((v) => /^(?:dynamic_corporate_parent_reference|hard_forbidden_dynamic)$/.test(v.rule) && v.file === 'experiences/demo/scripts/gen.mjs'), pre);
  }
  // GA21: 범위 밖 중간 모듈이 tools/ 아래로 미해석 동적 import
  root = isoRepo();
  write(root, 'experiences/demo/server.mjs', "import h from '../../lib/helper.mjs';\nexport default h;\n");
  write(root, 'lib/helper.mjs', "export default (n) => import('../tools/g/' + n);\n");
  r = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(r.violations.some((v) => v.rule === 'transitive_hard_forbidden' && v.file === 'experiences/demo/server.mjs'), JSON.stringify(r.violations));
  // GA36: desktop/package.json main이 폴더("bootstrap")면 index.js를 진입점으로 푼다
  root = isoRepo();
  write(root, 'desktop/package.json', JSON.stringify({ name: 'synk-desktop', main: 'bootstrap' }));
  write(root, 'desktop/bootstrap/index.js', "module.exports = require('../../tools/internal-helper.js');\n");
  write(root, 'tools/internal-helper.js', 'module.exports = 1;\n');
  r = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(r.violations.some((v) => v.rule === 'runtime_internal_tool_reference' && v.file === 'desktop/bootstrap/index.js'), JSON.stringify(r.violations));
  // GA37: 런타임 → 범위 밖 모듈 → 고객 범위 scripts/ 파일로 재진입하면 런타임
  root = isoRepo();
  write(root, 'desktop/src/main.cjs', "module.exports = require('../../lib/bridge.cjs');\n");
  write(root, 'lib/bridge.cjs', "module.exports = require('../experiences/demo/scripts/helper.cjs');\n");
  write(root, 'experiences/demo/scripts/helper.cjs', "module.exports = require('../../../tools/lib/비밀도구.js');\n");
  write(root, 'tools/lib/비밀도구.js', 'module.exports = 1;\n');
  r = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(r.violations.some((v) => v.rule === 'runtime_internal_tool_reference' && v.file === 'experiences/demo/scripts/helper.cjs'), JSON.stringify(r.violations));
});

test('[GA20] 레거시 공유 쌍은 체험 독립 스캔에서만 면제 — desktop 런타임 사슬로 닿으면 2', () => {
  let root = isoRepo();
  write(root, 'experiences/synk-town/core.mjs', "import life from '../../tools/lib/loom-life.js';\nexport default life;\n");
  write(root, 'tools/lib/loom-life.js', 'module.exports = 1;\n');
  assert.equal(iso.checkSolioIsolation({ repoRoot: root }).code, 0, '독립 스캔은 기존 호환');
  write(root, 'desktop/src/main.cjs', "module.exports = import('../../experiences/synk-town/core.mjs');\n");
  write(root, 'desktop/src/town.mjs', "export { default } from '../../experiences/synk-town/core.mjs';\n");
  const r = iso.checkSolioIsolation({ repoRoot: root });
  assert.ok(r.violations.some((v) => v.rule === 'runtime_internal_tool_reference' && v.file === 'experiences/synk-town/core.mjs'), JSON.stringify(r.violations));
});

test('[GA12·GA38·GA39·카본 #3] 번들 — 공개 help/tools 비오탐 · 단일 파일 본문/소스맵 · tools/오리진 본문 · 빈 폴더 번들', () => {
  // GA12
  assert.equal(iso.forbiddenEntryReason('dist/help/tools/index.html'), null);
  for (const p of ['tools/배포판점검.js', '../tools/helper.js', 'app/tools/lib/x.js', 'assets/tools/수요스캔/a.txt']) assert.equal(iso.forbiddenEntryReason(p), 'internal_tools_path', p);
  const dist = tmp('synk-ga12');
  write(dist, 'index.html', '<!doctype html>');
  write(dist, 'help/tools/index.html', '<h1>도움말</h1>');
  assert.equal(iso.checkSolioIsolation({ repoRoot: dist, bundlePaths: [dist], skipSource: true }).code, 0);
  // 카본 #3: 본문 속 tools/오리진* 경로 · 오리진 전용 도구 이름
  for (const body of ["require('../tools/오리진판.js')", 'const p = "tools\\\\lib\\\\오리진선점.cjs";', 'run(오리진RSI)']) {
    assert.match(iso.forbiddenTextReason(body, 'a.js'), /^corporate_internal:오리진/, body);
  }
  // 소스맵 sourcesContent(유니코드 이스케이프)
  const map = JSON.stringify({ version: 3, sources: ['src/a.js'], sourcesContent: ['import x from "../tools/오리진수집연계.js";'] }).replace(/[가-힣]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
  assert.match(iso.forbiddenTextReason(map, 'a.js.map'), /^sourcemap_content:/);
  // GA38: 단일 파일 번들도 본문·소스맵을 본다
  const one = tmp('synk-ga38');
  write(one, 'bundle.js', "require('../tools/lib/오리진선점.cjs');\n");
  write(one, 'bundle.js.map', map);
  write(one, 'ok.js', 'console.log(1);\n');
  for (const f of ['bundle.js', 'bundle.js.map']) {
    const r = iso.checkSolioIsolation({ repoRoot: one, bundlePaths: [path.join(one, f)], skipSource: true });
    assert.ok(r.violations.some((v) => v.rule === 'bundle_forbidden_content' && v.entry === f), `${f}: ${JSON.stringify(r.violations)}`);
  }
  const ok = iso.checkSolioIsolation({ repoRoot: one, bundlePaths: [path.join(one, 'ok.js')], skipSource: true });
  assert.equal(ok.code, 0, JSON.stringify(ok.violations));
  assert.equal(ok.scannedBundleEntries, 1);
  // GA39: 빈 폴더만 든 번들 · 폴더만 든 asar
  const empty = tmp('synk-ga39');
  fs.mkdirSync(path.join(empty, 'assets', 'img'), { recursive: true });
  let r = iso.checkSolioIsolation({ repoRoot: empty, bundlePaths: [empty], skipSource: true });
  assert.ok(r.violations.some((v) => v.rule === 'empty_or_corrupt_bundle'), JSON.stringify(r.violations));
  const dirOnly = makeAsar(path.join(empty, '..', `${path.basename(empty)}-dir.asar`), { files: { assets: { files: {} } } });
  TMP_DIRS.push(dirOnly);
  r = iso.checkSolioIsolation({ repoRoot: empty, bundlePaths: [dirOnly], skipSource: true });
  assert.ok(r.violations.some((v) => v.rule === 'empty_or_corrupt_bundle'), JSON.stringify(r.violations));
});

test('[GA40·카본 #4] 읽기 전용 리졸버 — exports 퍼센트 인코딩 거절 · 빈 잔해 폴더 건너뛰기 · exports 없는 패키지는 MODULE_NOT_FOUND', async () => {
  const { createRequire } = await import('node:module');
  const resolver = createRequire(import.meta.url)('../tools/lib/cjs-readonly-resolver.cjs');
  const esm = await import('../tools/lib/esm-readonly-resolver.mjs');
  const nm = tmp('synk-ro-nm');
  write(nm, 'foo/package.json', JSON.stringify({ name: 'foo', exports: { './a': './a%2Fb.js', './ok': './ok.js' } }));
  write(nm, 'foo/a%2Fb.js', 'module.exports = 1;\n');
  write(nm, 'foo/ok.js', 'module.exports = 2;\n');
  write(nm, 'baz/package.json', JSON.stringify({ name: 'baz' }));
  write(nm, 'baz/index.js', 'module.exports = 3;\n');
  write(nm, 'bar/index.js', 'module.exports = 4;\n');
  fs.mkdirSync(path.join(nm, 'bar', 'node_modules', 'baz'), { recursive: true }); // 패키지 설치가 남긴 빈 잔해 폴더
  write(nm, 'qux/package.json', JSON.stringify({ name: 'qux' }));
  write(nm, 'qux/index.js', 'module.exports = 5;\n');
  const env = { SYNK_LOOP_READONLY_NM: nm };
  const cond = ['require', 'node'];
  const codeOf = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };
  for (const resolve of [resolver.resolveRequest, esm.resolveRequest]) {
    assert.equal(codeOf(() => resolve('foo/a', cond, env)), 'ERR_PACKAGE_PATH_NOT_EXPORTED');
    assert.equal(resolve('foo/ok', cond, env).file, path.join(nm, 'foo', 'ok.js'));
    assert.equal(resolve('baz', cond, env, path.join(nm, 'bar', 'index.js')).file, path.join(nm, 'baz', 'index.js'));
    assert.equal(codeOf(() => resolve('qux/missing', cond, env)), 'MODULE_NOT_FOUND');
    assert.equal(codeOf(() => resolve('foo/zzz', cond, env)), 'ERR_PACKAGE_PATH_NOT_EXPORTED');
  }
});

const junction = (t, at) => { try { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
const commitAll = (p) => { git(p.main, 'add', '-A'); git(p.main, 'commit', '-q', '-m', 'f'); const h = git(p.main, 'rev-parse', 'HEAD'); return ({ repo }) => (repo === 'appsscript' ? h : p.heads.talk); };
const pairRm = (extra, t) => { const p = makePair({ extra }); git(p.main, 'rm', '-q', '-r', t); return p; };
const has = (r, fn) => r.violations.some(fn);
const SB = 'experiences/solo-backup';

test('[A1·GA2~GA8]', async () => {
  const bridge = await import('../packages/origin-kernel/src/board-bridge.mjs');
  const six = await import('../packages/origin-kernel/src/six-axis.mjs');
  const sp = (p, repoRoot) => bridge.isSanctuaryPath(p, repoRoot ? { repoRoot } : undefined);
  const W = 'tools/lib/따뜻한사본풀.mjs';
  assert.equal(sp(W), true);
  assert.equal(sp(W.normalize('NFD')), true);
  const repo = tmp('sanct');
  write(repo, 'experiences/real/x.js', '1'); write(repo, 'experiences/demo/node_modules/pkg/AGENTS.md', '#');
  assert.equal(sp('experiences/real/x.js', repo), false);
  assert.equal(sp('experiences/demo', repo), true);
  if (junction(tmp('sanct-o'), path.join(repo, 'experiences/link'))) assert.equal(sp('experiences/link/../real/x.js', repo), true);
  const f = bridge.filterFrozen([{ title: 'frozen_drop 시험', category: 'test' }, { title: 'frozen_drop 정리' }, { title: '장기 하드웨어', category: 'docs' }, { title: 'x', category: 'frozen_drop' }, { title: '장기 하드웨어' }]);
  assert.deepEqual([f.kept.length, f.dropped.length], [3, 2]);
  const s = Object.fromEntries(six.AXES.map((k) => [k, 0.9]));
  const bad = (c, b) => assert.throws(() => six.evaluateParetoGate({ challenger: c, champion: b }), (e) => e.code === 'INVALID_PARETO_INPUT');
  const fn = (x) => ({ scores: s, highRiskFnCount: 0, ...x });
  bad(fn({ sampleCount: 10 }), fn({ highRiskFnRate: 0 }));
  bad(fn({ sampleCount: 10 }), fn({ evalHighRiskTotal: 5 }));
  const sum = (h) => ({ harmonic: h, quality: 0.86, comprehension: 0.86, highRiskFnCount: 0, highRiskFnRate: 0 });
  bad(sum(0.99), sum(0.9));
  assert.equal(six.evaluateParetoGate({ challenger: sum(0.948), champion: sum(0.9) }).pass, true);
});

test('[GB1·GB2]', async () => {
  const pool = await import('../tools/lib/따뜻한사본풀.mjs');
  const d = tmp('warm');
  git(d, 'init', '-q'); write(d, 'a', '1'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'c');
  const l = pool.acquireWarmSlot({ repoRoot: d, targetSha: git(d, 'rev-parse', 'HEAD'), holderId: 'gb', lightSparse: false, fetchRemote: null });
  try {
    const m = JSON.parse(fs.readFileSync(l.markerFile, 'utf8'));
    assert.ok(l.slotInstanceId && m.slotInstanceId === l.slotInstanceId);
    assert.equal(fs.readFileSync(path.join(m.slotGitDir, 'synk-warm-slot-id'), 'utf8'), l.slotInstanceId);
    write(l.slotDir, 'dirty', 'x');
    fs.writeFileSync(l.markerFile, JSON.stringify({ ...m, slotInstanceId: 'forged' }));
    assert.deepEqual(pool.releaseWarmSlot(l), { released: true, reset: false, error: 'WARM_SLOT_NOT_OWNED' });
    assert.ok(fs.existsSync(path.join(l.slotDir, 'dirty')));
  } finally { try { git(d, 'worktree', 'remove', '--force', l.slotDir); } catch { /* */ } }
});

test('[GB18~GB20]', async () => {
  const { createRequire } = await import('node:module');
  const res = createRequire(import.meta.url)('../tools/lib/cjs-readonly-resolver.cjs').resolveInPackageDir;
  const imp = ['import', 'node']; const req = ['require', 'node'];
  const a = tmp('res');
  write(a, 'package.json', JSON.stringify({ exports: { './a/*': { import: null, default: './x.js' }, './b/c/*': null, './b/*': './y/*.js' } }));
  write(a, 'x.js', '1'); write(a, 'y/c/d.js', '1');
  assert.equal(res(a, 'a/z', imp), null);
  assert.equal(res(a, 'b/c/d', imp), null);
  const b = tmp('res'); const u = path.join(b, 'util.js');
  write(b, 'package.json', '{}'); write(b, 'util.js', '1');
  assert.equal(res(b, 'util', imp), null);
  assert.equal(res(b, 'util.js', imp), u);
  assert.equal(res(b, 'util', req), u);
  const c = tmp('res'); const o = tmp('res');
  write(o, 'index.js', '1'); write(c, 'package.json', '{"main":"lib/index.js"}');
  if (junction(o, path.join(c, 'lib'))) assert.throws(() => res(c, '', req), (e) => e.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED'); // GA6
});

const zlibMod = await import('node:zlib');
function makeZip(entries) {
  const loc = []; const cen = []; let off = 0;
  const hdr = (n, sig, ...f) => { const b = Buffer.alloc(n); b.writeUInt32LE(sig, 0); for (const [v, at, w = 4] of f) b[w === 2 ? 'writeUInt16LE' : 'writeUInt32LE'](v, at); return b; };
  for (const [name, body, m = 0, { crc, attr = 0, flags = [0, 0], dd = Buffer.alloc(0) } = {}] of entries) { // flags: [로컬, 중앙]
    const raw = Buffer.from(body); const data = m ? zlibMod.deflateRawSync(raw) : raw; const n = Buffer.from(name);
    const sum = crc ?? (zlibMod.crc32(raw) >>> 0);
    loc.push(hdr(30, 0x04034b50, [flags[0], 6, 2], [m, 8, 2], [sum, 14], [data.length, 18], [raw.length, 22], [n.length, 26, 2]), n, data, dd);
    cen.push(hdr(46, 0x02014b50, [(3 << 8) | 20, 4, 2], [flags[1], 8, 2], [m, 10, 2], [sum, 16], [attr, 38], [data.length, 20], [raw.length, 24], [n.length, 28, 2], [off, 42]), n);
    off += 30 + n.length + data.length + dd.length;
  }
  const cd = Buffer.concat(cen);
  return Buffer.concat([...loc, cd, hdr(22, 0x06054b50, [entries.length, 8, 2], [entries.length, 10, 2], [cd.length, 12], [off, 16])]);
}

test('[GB12~GB17]', () => {
  const dir = tmp('gb13');
  const vs = (p) => iso.checkBundles([p]).violations;
  const hit = (p, rule) => vs(p).some((v) => v.rule === rule);
  const asar = (n, files) => makeAsar(path.join(dir, n), { files });
  const a7 = { offset: '0', size: 7 };
  assert.ok(hit(asar('s.asar', { 'a.js': { offset: '0', size: 999 } }), 'corrupt_asar_entry'));
  assert.ok(hit(asar('u.asar', { 'a.js': a7, 'b.node': { unpacked: true, size: 3 } }), 'corrupt_asar_missing_unpacked'));
  const ok = asar('ok.asar', { 'a.js': a7 });
  fs.mkdirSync(`${ok}.unpacked`);
  assert.equal(vs(ok).length, 0);
  const zip = path.join(dir, 'd.zip');
  fs.writeFileSync(zip, makeZip([['i.html', '<p>ok</p>', 8], ['in.asar', fs.readFileSync(asar('in.asar', { tools: { files: { '오리진판.js': a7 } } }))]]));
  assert.ok(vs(zip).some((v) => v.rule === 'bundle_forbidden_entry' && v.bundle.endsWith('!in.asar')));
  write(dir, 'bad.zip', 'PK');
  assert.ok(hit(path.join(dir, 'bad.zip'), 'corrupt_archive'));
  const map = Buffer.from(JSON.stringify({ version: 3, sources: ['a.js'], sourcesContent: ['require("../tools/lib/판단모델.js")'] })).toString('base64');
  write(dir, 'web/app.js', `1;\n//# sourceMappingURL=data:application/json;base64,${map}\n`);
  assert.ok(vs(path.join(dir, 'web')).some((v) => v.rule === 'bundle_forbidden_content' && /^inline_/.test(v.reason)));
  if (junction(path.join(dir, 'web'), path.join(dir, 'ln'))) assert.ok(hit(path.join(dir, 'ln'), 'bundle_symlink_forbidden'));
  assert.ok(hit('', 'invalid_bundle_arg'));
  const cli = path.join(ROOT, 'tools/check-solio-isolation.mjs');
  for (const v of ['', `${ok},,${ok}`]) assert.equal(spawnSync(process.execPath, [cli, '--저장소', dir, '--번들경로', v, '--json']).status, 2);
  assert.ok(iso.forbiddenEntryReason('dist/오리진판.js'));
});

test('[GB7~GB11·B1·B2]', () => {
  const check = (files, rule, file) => {
    const root = isoRepo();
    for (const [rel, code] of Object.entries(files)) write(root, rel, code);
    assert.ok(has(iso.checkSolioIsolation({ repoRoot: root }), (v) => v.rule === rule && (!file || v.file === file)), rule);
  };
  const M = 'packages/motif/package.json'; const E = 'experiences/demo/'; const L = 'package_local_path'; const D = 'dynamic_corporate_parent_reference';
  const pj = (o) => ({ [M]: JSON.stringify(o) });
  check({ 'desktop/package.json': JSON.stringify({ main: '../tools/b.js' }) }, L, 'desktop/package.json');
  check(pj({ imports: { '#k': '../../tools/lib/h.js' } }), L);
  check(pj({ dependencies: { b: 'file:../../tools/b' } }), L);
  check({ [M]: `﻿${JSON.stringify({ dependencies: { '@synk/Origin-Kernel': '*' } })}` }, 'package_dependency');
  check({ [`${E}server.mjs`]: "export const f = (n) => import('../../tools/' + n);" }, D);
  check({ [`${E}scripts/g.mjs`]: "export const f = (n) => import('../../../packages/' + n);" }, D);
  check({ [`${E}app.mjs`]: "export const k = 'Origin-Kernel';" }, 'origin_kernel_token');
  check({ [`${E}index.html`]: '<iframe src="../../shared/s.html"></iframe>', 'shared/s.html': '<script src="../packages/origin-kernel/a.js"></script>' }, 'transitive_hard_forbidden', `${E}index.html`);
  const root = isoRepo();
  write(root, '.gitignore', `${E}gen.js\n`); write(root, `${E}app.mjs`, "import './gen.js';"); write(root, `${E}gen.js`, "import '../../packages/origin-kernel/i.mjs';");
  git(root, 'init', '-q');
  assert.ok(has(iso.checkSolioIsolation({ repoRoot: root }), (v) => v.rule === 'hard_forbidden_reference' && v.file === `${E}gen.js`));
});

test('[GC2·GC3·GC6·GC15]', () => {
  assert.equal(purge.normalizeRemoteSlug('github.com/unmet23-lab/SYNK-talk.git'), null);
  assert.equal(purge.normalizeRemoteSlug('git@github.com:1234/unmet23-lab/SYNK-talk.git'), null);
  assert.ok(purge.MODULE_EXTS.includes('.node'));
  const pair = pairRm({}, SB);
  assert.deepEqual(rules(run(pair, { targets: [SB], expectedTree: '' })), ['invalid_expected_tree']);
  assert.ok(rules(run(pair, { targets: [SB], repoRoot: path.join(pair.main, 'tools') })).includes('not_repo_toplevel'));
});

test('[GA1·GC7~GC10·C5]', () => {
  const R = 'experiences/synk-legacy-redirects';
  const redirect = (files, pkg, extra = {}) => {
    const p = makePair();
    git(p.main, 'rm', '-r', '-q', '--cached', R);
    fs.rmSync(path.join(p.main, R), { recursive: true });
    for (const [rel, c] of Object.entries(files)) write(p.main, `${R}/${rel}`, c);
    for (const [rel, c] of Object.entries({ ...(pkg ? { 'package.json': pkg } : {}), ...extra })) write(p.main, rel, c);
    const remoteCheckFn = commitAll(p);
    git(p.main, 'rm', '-r', '-q', SB);
    return rules(run(p, { targets: [SB], remoteCheckFn }));
  };
  const MAP = "export const MAP = { 'solo-backup': '/shift/' };\n";
  const vj = (o) => ({ 'vercel.json': JSON.stringify(o) });
  for (const [files, pkg, extra] of [
    [{ 'build.mjs': MAP }],
    [{ 'build.mjs': `import fs from 'node:fs';\n${MAP}fs.writeFileSync('_redirects', '');` }, '{}', { 'tests/r.test.mjs': `// node ${R}/build.mjs` }],
    [{ _redirects: '/solo-backup /shift/ 404' }],
    [vj({ env: { A: '/solo-backup/' }, redirects: [] })],
    [vj({ redirects: [{ source: '/solo-backup', destination: '/shift/', statusCode: 404 }] })],
    [{ _redirects: '/solo-backup /experiences/solo-backup/new 301' }],
  ]) assert.ok(redirect(files, pkg, extra).includes('legacy_redirect_missing'), JSON.stringify(files));
  const t = 'tools/lib/확정대조.js';
  assert.ok(has(run(pairRm({}, t), { targets: [t], publicSlugs: ['promo'] }), (v) => v.rule === 'legacy_redirect_missing' && v.slug === 'promo'));
  const p = pairRm({ [`${R}/helper.mjs`]: `import x from '../../${t}';` }, t);
  assert.ok(has(run(p, { targets: [t] }), (v) => v.rule === 'static_reference' && v.file.startsWith(R)));
});

test('[GC11~GC14·C3·C6]', () => {
  const extra = { 'tools/up.js': '1', 'tools/data/item-1.json': '{}', 'tools/번역점수/cometkiwi.py': '1', 'config/report.json': '{}' };
  const K = 'tools/lib/확정대조.js'; const P = 'tools/번역점수/cometkiwi.py'; const S = 'static_reference';
  for (const [target, rel, code, rule] of [
    [K, 'tools/s.js', "const n = 's';\nmodule.exports = function f(n) { return require('./lib/' + n); };", 'dynamic_import_or_concat'],
    [K, 'tools/c.mjs', "import { createRequire as cr } from 'node:module';\nconst q = cr(import.meta.url);\nq('./lib/확정대조');", S],
    ['tools/data/item-1.json', 'tools/d.mjs', "import fs from 'node:fs';\nimport path from 'node:path';\nfs.readFileSync(path.join(import.meta.dirname, 'data', 'item-' + globalThis.n));", 'dynamic_path_toward_target'],
    ['tools/up.js', 'tools/u.ts', "const re = /^tools\\//; import('./up');", S],
    [P, 'tools/r.py', 'from tools.번역점수 import metricx, cometkiwi', 'boundary_token'],
    [P, 'tools/r2.py', 'import tools.번역점수.cometkiwi as ck', 'boundary_token'],
  ]) {
    const pair = pairRm(extra, target);
    write(pair.main, rel, code); git(pair.main, 'add', rel);
    assert.ok(has(run(pair, { targets: [target] }), (v) => v.rule === rule && v.file === rel), rel);
  }
  const C = 'config/report.json'; const pair = pairRm(extra, C);
  write(pair.talk, 'App.js', "import path from 'node:path';\nconst n = 'report';\npath.join(globalThis.r, 'config', n + '.json');");
  git(pair.talk, 'add', '-A'); git(pair.talk, 'commit', '-q', '-m', 'r');
  const th = git(pair.talk, 'rev-parse', 'HEAD');
  assert.ok(has(run(pair, { targets: [C], remoteCheckFn: ({ repo }) => (repo === 'talk' ? th : pair.heads.appsscript) }), (v) => v.repo === 'talk' && v.rule === S));
});

// ───────────── 3차 수렴 회귀 시험 ─────────────

const refsOf = purge.extractModuleRefs;
const throwsCode = (fn, code) => assert.throws(fn, (e) => e.code === code);

test('[r3 GA2·GA13·GA22·GA21] NFD 이름 링크 · 동결 필터 소프트웨어 장 · 분모 없는 고위험 미탐', async () => {
  const [bridge, six] = await Promise.all([import('../packages/origin-kernel/src/board-bridge.mjs'), import('../packages/origin-kernel/src/six-axis.mjs')]);
  const repo = tmp('nfd');
  const [link, plain] = ['연결', '자료'].map((n) => `experiences/${n.normalize('NFD')}`);
  write(repo, 'experiences/plain.js', '1');
  if (junction(tmp('nfd-o'), path.join(repo, link))) assert.equal(bridge.isSanctuaryPath(`${link}/a.js`, { repoRoot: repo }), true);
  write(repo, `${plain}/x.js`, '1');
  assert.equal(bridge.isSanctuaryPath(`${plain}/x.js`, { repoRoot: repo }), false);
  const keep = ['장기 하드웨어 동결 필터 회귀 시험', '장기 하드웨어 검문 설계', 'long-term hardware filter test'];
  const drop = ['장기 하드웨어', '장기 하드웨어 시제품 양산 검증', '장기 하드웨어 펌웨어 테스트', 'latest long-term hardware roadmap'];
  assert.deepEqual(bridge.filterFrozen([...keep, ...drop].map((title) => ({ title }))).kept.map((c) => c.title), keep);
  const scores = Object.fromEntries(six.AXES.map((k) => [k, 0.9]));
  const side = (n, evalHighRiskTotal) => ({ scores, highRiskFnCount: n, highRiskFnRate: n / 100, ...(evalHighRiskTotal && { evalHighRiskTotal }) });
  const gate = (c, b) => six.evaluateParetoGate({ challenger: side(...c), champion: side(...b) });
  for (const [c, b] of [[1, 1], [0, 1], [1, 0]]) throwsCode(() => gate([c], [b]), 'INVALID_PARETO_INPUT');
  assert.ok(gate([0], [0]));
  assert.ok(gate([1, 100], [1, 100]));
});

test('[r3 GA1·GA23~GA26] 다른 풀의 관리 폴더 보존 · 명령 직전 임대 확인과 연장 · node_modules 정션 미공유', async () => {
  const pool = await import('../tools/lib/따뜻한사본풀.mjs');
  const d = tmp('warm3'); const nm = path.join(d, 'node_modules');
  git(d, 'init', '-q'); write(d, 'a', '1'); write(d, '.gitignore', 'node_modules\n'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'c');
  write(nm, 'live.txt', 'live');
  const [p1, p2] = [tmp('pool1'), tmp('pool2')];
  const take = (poolDir, holderId, o) => pool.acquireWarmSlot({ repoRoot: d, targetSha: git(d, 'rev-parse', 'HEAD'), lightSparse: false, fetchRemote: null, slotCount: 1, poolDir, holderId, ...o });
  const a = take(p1, 'a');
  const { slotGitDir } = JSON.parse(fs.readFileSync(a.markerFile, 'utf8'));
  const moved = `${a.slotDir}-away`;
  fs.renameSync(a.slotDir, moved);
  const b = take(p2, 'b');
  assert.ok(fs.existsSync(path.join(slotGitDir, 'synk-warm-slot-id')));
  fs.renameSync(moved, a.slotDir);
  assert.deepEqual(pool.releaseWarmSlot(a), { released: true, reset: true });
  const linked = junction(nm, path.join(b.slotDir, 'node_modules'));
  pool.releaseWarmSlot(b, { reset: !linked });
  if (linked) {
    const c = take(p2, 'c', { shareWritableNodeModules: true });
    assert.equal(fs.existsSync(path.join(c.slotDir, 'node_modules')), false);
    assert.equal(fs.readFileSync(path.join(nm, 'live.txt'), 'utf8'), 'live');
    pool.releaseWarmSlot(c);
  }
  for (const lost of [{ token: 'other' }, { expiresAt: 1 }]) {
    const calls = [];
    const gitImpl = (args, o = {}) => {
      calls.push(...args);
      const r = spawnSync('git', args, { cwd: o.cwd, input: o.input, encoding: 'utf8', env: GIT_ENV });
      if (args.includes('checkout')) { const cur = JSON.parse(fs.readFileSync(b.lockFile, 'utf8')); assert.ok(cur.expiresAt - Date.now() > 60_000); fs.writeFileSync(b.lockFile, JSON.stringify({ ...cur, ...lost })); }
      return r;
    };
    throwsCode(() => take(p2, 'd', { leaseTtlMs: 5000, gitImpl }), 'WARM_SLOT_LEASE_LOST');
    assert.ok(calls.includes('checkout') && !['reset', 'clean', 'sparse-checkout'].some((x) => calls.includes(x)));
    fs.rmSync(b.lockFile, { force: true });
  }
  for (const s of [a, b]) git(d, 'worktree', 'remove', '--force', s.slotDir);
});

test('[r3 GA6·GA33] main 이탈 차단 · 원본을 가리키는 패키지 정션 차단', async () => {
  const { resolveRequest } = (await import('../tools/lib/cjs-readonly-resolver.cjs')).default;
  const [nm, live, wt] = [tmp('nm3'), tmp('live3'), tmp('wt3')];
  const pkg = (root, json, ...files) => { write(root, 'package.json', JSON.stringify(json)); for (const f of files) write(root, f, '1'); };
  pkg(path.join(nm, 'esc'), { main: '../out.js' }, 'index.js', '../out.js');
  pkg(path.join(nm, 'miss'), { main: './none.js' }, 'index.js');
  pkg(live, { name: 'live' }, 'index.js');
  const get = (name, env = { SYNK_LOOP_READONLY_NM: nm }) => resolveRequest(name, ['require', 'node'], env);
  const blocked = (name) => throwsCode(() => get(name), 'ERR_PACKAGE_PATH_NOT_EXPORTED');
  blocked('esc');
  assert.equal(get('miss').file, path.join(nm, 'miss', 'index.js'));
  if (junction(live, path.join(nm, 'live'))) blocked('live');
  pkg(path.join(wt, 'packages/ok'), { name: '@synk/ok' }, 'index.js');
  assert.equal(get('@synk/ok', { SYNK_LOOP_WORKTREE_ROOT: wt }).kind, 'workspace');
});

test('[r3 GA3~GA5·GA29~GA32] 번들 — zip 안 asar.unpacked · CRC · 유닉스 링크 · 이탈 경로 · 미지원 아카이브 · 섹션 소스맵 · 오리진 이름', () => {
  const dir = tmp('b3'); let n = 0;
  const vs = (p) => iso.checkBundles([p]).violations;
  const zip = (...entries) => { const p = path.join(dir, `${n += 1}.zip`); fs.writeFileSync(p, makeZip(entries)); return p; };
  const asarOf = (files) => makeAsar(path.join(dir, `${n += 1}.asar`), { files });
  const hit = (p, rule) => assert.ok(vs(p).some((v) => v.rule === rule), JSON.stringify([rule, vs(p)]));
  const js = { 'a.js': { offset: '0', size: 7 } }; const A = 'resources/app.asar'; const un = `${A}.unpacked/native/b.js`;
  const asarFor = (body) => [A, fs.readFileSync(asarOf({ ...js, native: { files: { 'b.js': { unpacked: true, size: Buffer.byteLength(body) } } } }))];
  const asar = asarFor('1;'); const leak = "require('../tools/오리진판.js')";
  assert.deepEqual(vs(zip(asar, [un, '1;', 8], ['logo.png', 'png', 8])), []);
  hit(zip(asar, [un, '1']), 'corrupt_asar_entry'); // GA15
  hit(zip(asar), 'corrupt_asar_missing_unpacked');
  assert.ok(vs(zip(asarFor(leak), [un, leak])).some((v) => v.bundle.endsWith(`!${A}`) && v.rule === 'bundle_forbidden_content'));
  hit(zip(['logo.png', 'png', 8, { crc: 1 }]), 'corrupt_archive');
  hit(zip(['a.js', '../../secret', 0, { attr: 0xa1ff0000 }]), 'symlink_in_bundle');
  hit(zip(['../a.js', '1']), 'corrupt_archive');
  hit(asarOf({ '..': { files: { 'a.js': { unpacked: true, size: 1 } } } }), 'corrupt_archive');
  hit(zip(['i.html', 'ok'], ['vendor/src.tgz', 'x']), 'unsupported_archive_bundle');
  hit(write(dir, 'a.7z', 'x'), 'unsupported_archive_bundle');
  const one = asarOf(js); const gone = tmp('gone');
  if (junction(gone, `${one}.unpacked`)) { hit(one, 'bundle_symlink_forbidden'); fs.rmdirSync(gone); hit(one, 'bundle_symlink_forbidden'); }
  const sec = (map) => iso.forbiddenTextReason(JSON.stringify({ version: 3, sections: [{ offset: { line: 0, column: 0 }, map }] }).replace(/[가-힣]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`), 'a.js.map');
  assert.match(sec({ version: 3, sources: ['a.js'], sourcesContent: ["require('../tools/lib/판단모델.js')"] }), /^sourcemap_content/);
  assert.match(sec({ version: 3, sources: ['../.env'] }), /^sourcemap_source/);
  for (const p of ['dist/오리진RSI.js', 'dist/오리진RSI.node', 'x/오리진선점.cjs']) assert.ok(iso.forbiddenEntryReason(p), p);
});

test('[r3 GA14·GA15·GA27·GA28] 격리 — Windows 절대경로 · 중간 모듈 본문 · module.require · 고객 범위 진입점 · 링크', () => {
  const S = 'experiences/demo/server.mjs'; const D = 'desktop/package.json'; const M = 'packages/motif/package.json'; const X = 'packages/motif/scripts/run.cjs';
  const check = (files, root = isoRepo()) => { for (const [rel, code] of Object.entries(files)) write(root, rel, typeof code === 'string' ? code : JSON.stringify(code)); return iso.checkSolioIsolation({ repoRoot: root }).violations; };
  const must = (files, rule, file, root) => { const v = check(files, root); assert.ok(v.some((x) => x.rule === rule && (!file || x.file === file)), JSON.stringify([rule, v])); };
  for (const main of ['C:\\x\\main.js', 'd:/x/main.js', '\\\\srv\\s\\main.js', '//srv/s/main.js']) for (const rule of ['desktop_entry_outside_scope', 'package_local_path']) must({ [D]: { main } }, rule, D);
  must({ [M]: { dependencies: { x: 'file:C:/x' } } }, 'package_local_path');
  const via = { [S]: "import '../../lib/h.cjs';", 'tools/x.js': '1' };
  must({ ...via, 'lib/h.cjs': "const n = '워커기억주입'; module.exports = n;" }, 'transitive_hard_forbidden', S);
  must({ ...via, 'lib/h.cjs': "module.require('../tools/x.js');" }, 'transitive_internal_tool_reference', S);
  const entry = { [D]: { main: `../${X}` } };
  assert.deepEqual(check({ ...entry, [X]: 'module.exports = 1;' }), []);
  must({ ...entry, [X]: "require('../../../tools/x.js');" }, 'runtime_internal_tool_reference', X);
  must(entry, 'desktop_entry_outside_scope');
  for (const [from, at, code] of [['shared/app.html', 'desktop/renderer/index.html', '<script src="../tools/lib/x.js"></script>'], ['shared/package.json', M, '{}']]) {
    const root = isoRepo();
    write(root, from, code); fs.mkdirSync(path.dirname(path.join(root, at)), { recursive: true });
    try { fs.symlinkSync(path.join(root, from), path.join(root, at), 'file'); } catch { continue; }
    must({}, 'symlink_outside_scope', at, root);
  }
});

test('[r3 GA9·GA16·GA17·GA19·GA36] URL 위조 · JSX·정규식 문맥 · createRequire 기준 · 괄호 from-import · 블록 상수', () => {
  for (const u of ['https://evil.io?', 'https://evil.io#', 'ssh://evil.io?']) assert.equal(purge.normalizeRemoteSlug(`${u}@github.com/unmet23-lab/SYNK-talk`), null, u);
  const old = (code, ext) => refsOf(code, `src/a.${ext}`).some((r) => r.static === 'src/old-uploader');
  for (const code of ['const a = <code>image/*</code>;', "const a = <div>{user}'s <input accept='image/*' /></div>;", 'if (ok) /\\/*/.test(s);', "const a = <p>it's /* <b>x</b></p>;"]) {
    // .ts의 `<code>image/* … */`는 JSX가 아니라 타입 단언 뒤의 진짜 주석이다
    for (const ext of ['tsx', 'jsx', 'ts']) assert.equal(old(`${code}\nexport const l = () => import('./old-uploader');\n/* 끝 */\n`, ext), ext !== 'ts' || !code.includes('<code>'), `${ext}: ${code}`);
  }
  assert.ok(old("const a = <p>it's</p>;\nimport {\n  x,\n} from './old-uploader';\n", 'tsx'));
  assert.equal(old("// import './old-uploader';\nconst r = (a) / 2; /* b */\n", 'ts'), false);
  for (const ext of ['mjs', 'ts']) {
    const at = (base, spec = './codec') => refsOf(`import { createRequire } from 'node:module';\nimport path from 'node:path';\nconst req = createRequire(${base});\nreq('${spec}');\n`, `tools/a.${ext}`);
    const to = (base, want) => at(base).some((r) => r.static === want);
    const unknown = (spec) => at('process.argv[2]', spec).some((r) => r.kind === 'require' && r.dynamic);
    const entry = "path.resolve(__dirname, '../plugins/entry.cjs')";
    assert.ok(to('import.meta.url', 'tools/codec'), ext);
    assert.ok(to(entry, 'plugins/codec') && !to(entry, 'tools/codec'), ext);
    assert.ok(to("new URL('../plugins/', import.meta.url)", 'plugins/codec'), ext);
    assert.ok(unknown(), ext);
    assert.ok(!unknown('acorn'), ext);
  }
  const py = (s) => purge.boundaryRegex(purge.targetTokens('tools/번역점수/cometkiwi.py', false)).test(`from tools.번역점수 import (\n    metricx,${s}`);
  assert.ok(py('  # (옛)\n    cometkiwi,\n)'));
  assert.ok(!py('\n)\nx = cometkiwi_v2\n'));
  const P = "const p = './live';"; const fold = (code) => refsOf(code, 'tools/a.cjs').filter((r) => r.kind === 'require');
  assert.ok(fold(`function f() { ${P} return p; }\nrequire(p);`).every((r) => r.dynamic));
  assert.equal(fold(`function f() { ${P} return require(p); }`)[0].static, 'tools/live');
  assert.equal(fold(`${P}\nfunction f() { return require(p); }`)[0].static, 'tools/live');
  assert.ok(fold(`${P}\nfunction f(p) { return require(p); }`)[0].dynamic);
});

test('[r3 GA7·GA8·GA18·GA34·GA35·카본 A2] 형제 내부 모듈 · 살아 있는 목적지 · 생성기 소비 · 첫 매칭 행 · 출발지 마스킹', () => {
  const R = 'experiences/synk-legacy-redirects'; const C = 'tools/codec.js';
  for (const [ref, own, code] of [["require('./codec');", 1, 0], ["require('./codec.js');", 1, 0], ["require('./codec.js');", 0, 2], ["require('./codec'); const p = 'synk-appsscript/tools/codec.js';", 1, 2]]) {
    const p = pairRm({ [C]: '1' }, C);
    write(p.talk, 'tools/reader.cjs', ref); if (own) write(p.talk, C, '1');
    git(p.talk, 'add', '-A'); git(p.talk, 'commit', '-q', '-m', 'r');
    const th = git(p.talk, 'rev-parse', 'HEAD');
    const r = run(p, { targets: [C], remoteCheckFn: ({ repo }) => (repo === 'talk' ? th : p.heads.appsscript) });
    assert.equal(r.code, code, `${ref} ${JSON.stringify(r.violations)}`);
  }
  // rule이 없으면 통과여야 한다
  const expect = (files, rule, { extra = {}, rm = [SB] } = {}) => {
    const p = makePair({ extra });
    git(p.main, 'rm', '-r', '-q', '--cached', R); fs.rmSync(path.join(p.main, R), { recursive: true });
    for (const [rel, c] of Object.entries(files)) write(p.main, rel.includes('/') || rel === 'package.json' ? rel : `${R}/${rel}`, c);
    const remoteCheckFn = commitAll(p);
    git(p.main, 'rm', '-r', '-q', ...rm);
    const r = run(p, { targets: rm, remoteCheckFn });
    assert.ok(rule ? rules(r).includes(rule) : r.code === 0, JSON.stringify([files, r.violations]));
  };
  const M = 'legacy_redirect_missing'; const T = 'boundary_token'; const toShift = '/solo-backup /shift/';
  for (const [gone, rule] of [['obsolete-x.js'], ['index.html', M]]) expect({ _redirects: '/solo-backup /b/ 301\n' }, rule, { extra: { 'experiences/b/index.html': 'b', 'experiences/b/obsolete-x.js': '1' }, rm: [SB, `experiences/b/${gone}`] });
  for (const t of [`/solo-backup /x 404\n${toShift} 301\n`, `${toShift} 200\n`, `/* /index.html 200\n${toShift} 301\n`]) expect({ _redirects: t }, M);
  for (const t of [`${toShift}\n/solo-backup /x 404\n`, `${toShift} 308\n/solo-backup/guide /shift/ 301\n`]) expect({ _redirects: t });
  const v = (tails, more) => ({ 'vercel.json': JSON.stringify({ redirects: tails.map((t) => ({ source: `/solo-backup${t}`, destination: '/shift/' })), ...more }, null, 1) });
  expect(v(['', '/:path*', '/guide']));
  expect({ 'netlify.toml': ['*', 'guide'].map((t) => `[[redirects]]\nfrom = "/solo-backup/${t}"\nto = "/shift/"\n`).join('') });
  expect(v([''], { crons: [{ path: '/solo-backup/job' }] }), T);
  expect({ ...v(['']), 'page.html': '<iframe src="/solo-backup/"></iframe>' }, T);
  expect({ ...v(['']), 'run.mjs': "export default { path: '/solo-backup', to: '/x' };" }, T);
  const build = (out) => ({ 'build.mjs': `import fs from 'node:fs';\nconst MAP = { 'solo-backup': '/shift/' };\nfs.writeFileSync('_redirects', ${out});\n` });
  const rows = build("Object.entries(MAP).map(([k, v]) => `/${k} ${v} 301`).join('\\n')");
  const B = `${R}/build.mjs`; const pkg = (o) => ({ 'package.json': JSON.stringify(o) }); const runs = pkg({ scripts: { b: `node ${B}` } });
  const js = (code) => ({ ...pkg({}), 'tools/d.mjs': code }); const cp = "import { execFileSync } from 'node:child_process';\n";
  for (const c of [runs, js(`import '../${B}';`), js(`${cp}execFileSync(process.execPath, ['${B}']);`)]) expect({ ...rows, ...c });
  for (const c of [pkg({ description: `node ${B}` }), pkg({ scripts: { b: `echo ${B}` } }), js(`export const note = 'node ${B}';`), js(`${cp}console.log('${B}', execFileSync);`)]) expect({ ...rows, ...c }, M);
  expect({ ...build('JSON.stringify(MAP)'), ...runs }, M);
});

// ───────────── 4차 회귀 시험 (partA-r3 GA1~GA17) ─────────────

test('[r4 GA1·GA16·GA17] 수동 워크트리 등록 보존 · 없는 외부 main의 index 폴백 · 범주 없는 동결 판정', async () => {
  const [pool, { default: cjs }, bridge] = await Promise.all([import('../tools/lib/따뜻한사본풀.mjs'), import('../tools/lib/cjs-readonly-resolver.cjs'), import('../packages/origin-kernel/src/board-bridge.mjs')]);
  const d = tmp('warm4'); const poolDir = tmp('pool4'); const slot = path.join(poolDir, 'slot-1'); const admin = path.join(d, '.git/worktrees/slot-1');
  git(d, 'init', '-q'); write(d, 'a', '1'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'c');
  const take = () => pool.acquireWarmSlot({ repoRoot: d, targetSha: git(d, 'rev-parse', 'HEAD'), holderId: 'h', lightSparse: false, fetchRemote: null, slotCount: 1, poolDir });
  git(d, 'worktree', 'add', '-q', '--detach', slot);
  write(slot, 'staged', '1'); git(slot, 'add', '-A');
  fs.renameSync(slot, `${slot}-away`);
  throwsCode(take, 'WARM_POOL_EXHAUSTED');
  fs.renameSync(`${slot}-away`, slot);
  assert.equal(git(slot, 'diff', '--cached', '--name-only'), 'staged');
  git(d, 'worktree', 'remove', '--force', slot);
  const first = take(); pool.releaseWarmSlot(first);
  fs.renameSync(slot, path.join(poolDir, 'gone')); // 내 슬롯 폴더만 사라졌으면 봉인 id로 알아보고 다시 만든다
  const again = take();
  assert.ok(again.initialized && again.slotInstanceId !== first.slotInstanceId && fs.existsSync(admin));
  pool.releaseWarmSlot(again); git(d, 'worktree', 'remove', '--force', slot);

  const p = tmp('res4');
  write(p, 'package.json', '{"main":"../legacy-entry-none.js"}'); write(p, 'index.js', '1');
  assert.equal(cjs.resolveInPackageDir(p, '', ['require', 'node']), path.join(p, 'index.js'));

  const keep = ['장기 하드웨어 제외 사유를 대시보드에 표시', '장기 하드웨어 센서 제외 사유를 대시보드에 표시', '장기 하드웨어 동결 정책 안내'].map((title) => ({ title }));
  const drop = [...['장기 하드웨어 내구성 테스트', '장기 하드웨어 칩', '장기 하드웨어 시제품', '장기 하드웨어 동결 정책 해제 뒤 시제품 양산', '장기 하드웨어 센서 로그 표시', '장기 하드웨어 프로그램'].map((title) => ({ title })), { title: 'x', frozen: true }, { title: 'y', category: 'docs', tags: ['long_term_hardware'] }];
  assert.deepEqual(bridge.filterFrozen([...keep, ...drop]).kept, keep);
});

test('[r4 GA12~GA15] 대소문자 다른 폴더 · nupkg 내부 검사 · 로컬 헤더 불일치 · unpacked 크기', () => {
  assert.deepEqual(['experiences/a.js', 'Experiences/a.js', 'desktop/main.JS', 'Desktop/main.js'].map(iso.isInCustomerScope), [true, false, true, false]);
  const root = tmp('case4');
  write(root, 'packages/motif/src/i.mjs', '1;'); write(root, 'Experiences/demo/a.html', '<p>a</p>');
  try { fs.symlinkSync('Experiences', path.join(root, 'experiences')); } catch { /* Windows·macOS는 이미 같은 폴더다 */ }
  if (fs.existsSync(path.join(root, 'experiences'))) assert.ok(has(iso.checkSolioIsolation({ repoRoot: root }), (v) => v.rule === 'symlink_outside_scope' && v.resolved === 'Experiences/demo/a.html'));
  const dir = tmp('pkg4'); let n = 0;
  const rulesOf = (name, buf) => { const d = path.join(dir, `${n += 1}`); const f = write(d, name, buf); return [f, d].map((p) => iso.checkBundles([p]).violations.map((v) => v.rule)); };
  for (const name of ['app.nupkg', 'ext.vsix']) {
    assert.deepEqual(rulesOf(name, makeZip([['lib/a.js', '1;']])), [[], []]);
    for (const r of rulesOf(name, makeZip([['lib/origin-kernel/a.js', '1;']]))) assert.deepEqual(r, ['bundle_forbidden_entry']);
    for (const r of rulesOf(name, makeZip([[`lib/${encodeURIComponent('오리진판')}.js`, '1;']]))) assert.deepEqual(r, ['bundle_forbidden_entry']);
  }
  for (const name of ['setup.msi', 'a.deb', 'a.AppImage']) for (const r of rulesOf(name, 'x')) assert.deepEqual(r, ['unsupported_archive_bundle']);
  for (const at of [14, 18, 22]) {
    const z = makeZip([['logo.png', 'png', 8]]);
    z.writeUInt32LE(z.readUInt32LE(at) + 1, at);
    assert.deepEqual(rulesOf('l.zip', z)[0], ['corrupt_archive']);
    z.writeUInt16LE(8, 6); // 로컬 비트만 켠 것은 디스크립터 사용이 아니다
    assert.deepEqual(rulesOf('l.zip', z)[0], ['corrupt_archive']);
  }
  // GA6: 두 헤더의 비트 3과 실제 디스크립터(서명은 선택)가 모두 맞아야 한다
  const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
  const SIG = 0x08074b50; const right = [zlibMod.crc32(Buffer.from('png')), 3, 3];
  for (const [flags, dd, want] of [
    [[8, 8], [SIG, ...right], []], [[8, 8], right, []],
    [[8, 0], [SIG, ...right], ['corrupt_archive']], [[0, 8], [SIG, ...right], ['corrupt_archive']], [[8, 8], [], ['corrupt_archive']],
    [[8, 8], [SIG, right[0] + 1, 3, 3], ['corrupt_archive']], [[8, 8], [right[0], 4, 3], ['corrupt_archive']], [[8, 8], [SIG, right[0], 3], ['corrupt_archive']],
  ]) assert.deepEqual(rulesOf('d.zip', makeZip([['logo.png', 'png', 0, { flags, dd: u32(...dd) }], ['b.txt', 'b']]))[0], want, JSON.stringify([flags, dd]));
  const asar = (size) => { const f = makeAsar(path.join(dir, `${n += 1}.asar`), { files: { 'a.js': { offset: '0', size: 7 }, 'b.node': { unpacked: true, size } } }); write(`${f}.unpacked`, 'b.node', 'xyz'); return iso.checkBundles([f]).violations.map((v) => v.rule); };
  assert.deepEqual([3, 4, -1].map(asar), [[], ['corrupt_asar_entry'], ['corrupt_asar_entry']]);
});

test('[r4 GA6~GA11] JSX 속성의 > · 줄 중간 주석 · 지워지는 타입 참조 · resolve 끝 슬래시 · case 상수 · 형제 별칭 · py 주석', () => {
  const old = (code, ext = 'tsx') => refsOf(code, `src/a.${ext}`).filter((r) => r.static === 'src/old-uploader');
  const jsx = `const a = <span title="a > b">Don't use image/*</span>;\nconst l = () => import(\n  './old-uploader'\n);\n`;
  for (const ext of ['tsx', 'jsx', 'js']) assert.equal(old(jsx, ext)[0].line, 2, ext);
  for (const code of ["const ok = true; // import('./old-uploader')", "const ok = 1; /* from './old-uploader' */", "const s = \"import type A from './old-uploader'\";"]) for (const ext of ['ts', 'tsx']) assert.deepEqual(old(code, ext), [], code);
  for (const code of ["import type A from './old-uploader';", "export type { A } from /* x */ './old-uploader';", "import x = require('./old-uploader');", "import type x = require('./old-uploader');", "type T = import('./old-uploader').T;", "if (false) require('./old-uploader');", "@dec class A { m() { return import('./old-uploader'); } }"]) assert.equal(old(code, 'ts').length, 1, code);
  for (const ext of ['mjs', 'ts']) for (const [arg, want] of [["path.resolve(__dirname, '../plugins/')", 'codec'], ["path.join(__dirname, '../plugins/')", 'plugins/codec'], ["path.join(__dirname, '../plugins/', '')", 'plugins/codec'], ["new URL('..', import.meta.url)", 'codec'], ["r(__dirname, '../plugins/')", 'codec']]) {
    const refs = refsOf(`import { createRequire } from 'node:module';\nimport path, { resolve as r } from 'node:path';\nconst req = createRequire(${arg});\nreq('./codec');\n`, `tools/a.${ext}`);
    assert.equal(refs.find((x) => x.kind === 'require').static, want, `${ext} ${arg}`);
  }
  const sw = (code) => refsOf(code, 'tools/a.cjs').find((r) => r.kind === 'require');
  assert.ok(sw("switch (require(p)) { case 1: const p = './live'; }").dynamic);
  assert.equal(sw("switch (x) { case 1: const p = './live'; require(p); }").static, 'tools/live');
  const C = 'tools/codec.js';
  for (const rel of ['tools/reader.mjs', 'tools/reader.ts']) for (const [own, code] of [[1, 0], [0, 2]]) {
    const p = pairRm({ [C]: '1' }, C);
    write(p.talk, rel, "import { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\nreq('./codec.js');\n"); if (own) write(p.talk, C, '1');
    git(p.talk, 'add', '-A'); git(p.talk, 'commit', '-q', '-m', 'r');
    const th = git(p.talk, 'rev-parse', 'HEAD');
    const r = run(p, { targets: [C], remoteCheckFn: ({ repo }) => (repo === 'talk' ? th : p.heads.appsscript) });
    assert.equal(r.code, code, `${rel} ${JSON.stringify(r.violations)}`);
  }
  // GA5: 상수로 넘긴 형제 로컬 경로는 그 상수가 다른 데 쓰이지 않을 때만 가린다
  const head = "import { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\n";
  for (const [body, code] of [["const id = './codec.js';\nreq(id);", 0], ["const id = `./codec.js`;\nconst b = id;\nreq(b);", 0], ["const id = './codec.js';\nreq(id);\nglobalThis.copy(id);", 2], ["const id = './codec.js';\nconst b = id;\nreq(b);\nglobalThis.copy(b);", 2], ["export const id = './codec.js';\nreq(id);", 2], ["const id = './codec.js';\nreq(id);\nglobalThis.copy('codec.js');", 2],
    // r5 GA7: 전이 별칭 b가 밖으로 새면 req(id)가 로컬이어도 초기값을 가리지 않는다 · r5 GA8: 이스케이프가 든 같은 경로 리터럴도 가린다
    ["const id = './codec.js';\nconst b = id;\nreq(b);\nglobalThis.copy(b);\nreq(id);", 2], ["const id = './codec.js';\nconst b = id;\nconst c = b;\nreq(c);\nreq(id);", 0], ["const id = './codec.js';\nconst b = id;\nconst c = b;\nreq(c);\nglobalThis.copy(c);\nreq(id);", 2],
    ["const id = '.\\/codec.js';\nreq(id);", 0], ["const id = \".\\/codec.js\";\nconst b = id;\nreq(b);", 0], ["const id = '.\\/codec.js';\nreq(id);\nglobalThis.copy(id);", 2]]) for (const ext of ['mjs', 'ts']) {
    const p = pairRm({ [C]: '1' }, C);
    write(p.talk, `tools/reader.${ext}`, `${head}${body}\n`); write(p.talk, C, '1');
    const th = (git(p.talk, 'add', '-A'), git(p.talk, 'commit', '-q', '-m', 'r'), git(p.talk, 'rev-parse', 'HEAD'));
    const r = run(p, { targets: [C], remoteCheckFn: ({ repo }) => (repo === 'talk' ? th : p.heads.appsscript) });
    assert.equal(r.code, code, `${ext} ${body} ${JSON.stringify(r.violations)}`);
  }
  // GA4: 해석하지 못한 TS·JSX와 esbuild 부재는 정규식으로 넘기지 않는다
  for (const ext of ['ts', 'tsx', 'jsx', 'mts', 'cts']) assert.throws(() => old('const = ;', ext), /해석하지 못했다/, ext);
  assert.equal(old("export const N: number;\nexport type { A } from './old-uploader';", 'd.ts').length, 1);
  const bad = pairRm({}, SB); write(bad.main, 'tools/bad.tsx', 'const = ;'); git(bad.main, 'add', '-A');
  assert.ok(has(run(bad, { targets: [SB] }), (v) => v.rule === 'parse_failed' && v.file === 'tools/bad.tsx'));
  const bare = spawnSync(process.execPath, ['-e', `const M = require('node:module'); const load = M._load; M._load = function (id) { if (id === 'esbuild') throw new Error('none'); return load.apply(this, arguments); };
    import(${JSON.stringify(new URL('../tools/살생부검증.mjs', import.meta.url).href)}).then((m) => { const t = (c, f) => { try { m.extractModuleRefs(c, f); return 1; } catch { return 0; } }; console.log(t('import "./a"', 'a.mjs'), t('let a;', 'a.ts'), t('let a;', 'a.jsx'), t('let a = <b/>;', 'a.js')); });`], { encoding: 'utf8' });
  assert.equal(bare.stdout.trim(), '1 0 0 0', bare.stderr);
  const py = (s) => purge.boundaryRegex(purge.targetTokens('tools/번역점수/cometkiwi.py', false)).test(`from tools.번역점수 import ${s}`);
  for (const [s, want] of [['(\n  metricx,\n  # cometkiwi,\n)', false], ['metricx  # cometkiwi\n', false], ['(\n  metricx, # (옛)\n  cometkiwi,\n)', true]]) assert.equal(py(s), want, s);
});

test('[r4 GA2~GA5] 생성기 문법 검사 · 실제 출력 슬러그 · 첫 매칭 자리표 · vercel builds 입력', () => {
  const R = 'experiences/synk-legacy-redirects'; const B = `${R}/build.mjs`; const M = 'legacy_redirect_missing';
  const check = (files) => {
    const p = makePair();
    git(p.main, 'rm', '-r', '-q', '--cached', R); fs.rmSync(path.join(p.main, R), { recursive: true });
    for (const [rel, c] of Object.entries(files)) write(p.main, rel, c);
    const remoteCheckFn = commitAll(p);
    git(p.main, 'rm', '-r', '-q', SB);
    return rules(run(p, { targets: [SB], remoteCheckFn }));
  };
  const gen = (out) => `import fs from 'node:fs';\nconst MAP = { 'solo-backup': '/shift/', b: '/lab/' };\nfs.writeFileSync('_redirects', ${out});\n`;
  const rows = (src) => gen(`${src}.map(([k, v]) => \`/\${k} \${v} 301\`).join('\\n')`); const whole = rows('Object.entries(MAP)');
  const pkg = (b) => JSON.stringify({ scripts: { b } });
  // r6 GA3: `-r 경로`는 ./ 없이 쓰면 Node가 패키지 이름으로 찾아 실제 실행도 실패한다(MODULE_NOT_FOUND) — 실행기 옵션을 그대로 붙여 같은 결과를 낸다
  for (const [cmd, ok] of [[`node ${B}`, 1], [`node --import ./x.mjs ${B}`, 1], [`node --check ${B}`, 0], [`node -c ${B}`, 0], [`node -e 1 ${B}`, 0], [`node tools/keep.mjs ${B}`, 0], [`node --env-file ${B} tools/keep.mjs`, 0], [`node -r ${B} ${B}`, 0], [`node -r ./${B} ${B}`, 1], [`node --env-file=.env --title x ${B}`, 1], [`bun run --preload ${B} tools/keep.mjs`, 0], [`bun run ${B}`, 1], [`node run ${B}`, 0]]) assert.equal(check({ [B]: whole, 'package.json': pkg(cmd), ...PRELOAD }).includes(M), !ok, cmd);
  for (const [argv, ok] of [[`['${B}']`, 1], [`['--check', '${B}']`, 0], [`['--env-file', '${B}']`, 0], [`['--import', './x.mjs', '${B}']`, 1], [`[process.env.F, '${B}']`, 0]]) assert.equal(check({ [B]: whole, ...PRELOAD, 'package.json': '{}', 'tools/d.mjs': `import { execFileSync } from 'node:child_process';\nexecFileSync('node', ${argv});\n` }).includes(M), !ok, argv);
  // 운영 생성기와 같은 꼴: 매핑을 순회하며 이동 페이지를 쓴다
  const stub = "import fs from 'node:fs';\nconst LIST = [{ src: 'solo-backup/index.html', dest: '/shift/', hashMap: { '#a': '/b/' } }];\nfs.mkdirSync('solo-backup');\nfor (const item of LIST) fs.writeFileSync(item.src, `<meta http-equiv=\"refresh\" content=\"0; url=${item.dest}\">`);\n";
  for (const [code, ok] of [[stub, 1], [stub.replace('for (const item of LIST)', 'for (const item of [])'), 0], [gen("'/other /shift/ 301'"), 0], [gen("'/solo-backup /shift/ 301'"), 1], [gen("'/solo-backup /x 404\\n/solo-backup /shift/ 301'"), 0], [rows('Object.entries(MAP).filter(([k]) => k === "b")'), 0], [whole.replace('.join(', '.slice(1).join('), 0], [`${whole}throw new Error('x');`, 0], [whole.replace("'_redirects'", "'../_redirects'"), 0], ["import fs from 'node:fs';\nfs.cpSync(new URL('./rules.txt', import.meta.url), '_redirects');\n", 1]]) assert.equal(check({ [B]: code, [`${R}/rules.txt`]: '/solo-backup /shift/ 301\n', 'package.json': pkg(`node ${B}`) }).includes(M), !ok, code);
  const ok = (text, rel = '_redirects') => purge.redirectRuleMatches(rel, text, 'solo-backup', (d) => !d.includes('solo-backup'));
  const good = '\n/solo-backup /shift/ 301\n';
  for (const [first, want] of [['/:slug /missing.html 404', false], ['/:path* /x 200', false], ['/experiences/:slug /x 404', false], ['/* /shift/ 301', true], ['/:slug /shift/', true], ['/:slug /new/:slug 301', false], ['/a/:slug /x 404', true], ['/solo-backup/:id /x 404', true], ['/experiences/:slug /shift/ 301\n/:slug /missing.html 404', false], ['/:slug /shift/ 301\n/experiences/* /x 200', false]]) assert.equal(ok(first + good), want, first);
  // r5 GA4: 필수 공개 주소 /solo-backup이 미매칭이면 /experiences/solo-backup의 301만으로는 통과하지 못한다
  for (const [only, want] of [['/experiences/:slug /shift/ 301', false], ['/experiences/:slug /shift/ 301\n/:slug /x 404', false], ['/experiences/:slug /shift/ 301\n/:slug /shift/ 301', true]]) assert.equal(ok(only), want, only);
  assert.equal(ok('[[redirects]]\nfrom = "/*"\nto = "/x"\nstatus = 200\n[[redirects]]\nfrom = "/solo-backup"\nto = "/shift/"\n', 'netlify.toml'), false);
  const vercel = (more) => check({ [`${R}/vercel.json`]: JSON.stringify({ redirects: [{ source: '/solo-backup', destination: '/shift/' }], ...more }, null, 1) });
  assert.deepEqual(vercel({ routes: [{ src: '/solo-backup/(.*)', status: 301, headers: { Location: '/shift/' } }] }), []);
  for (const more of [{ builds: [{ src: 'experiences/solo-backup/index.html', use: '@vercel/static' }] }, { routes: [{ src: '/solo-backup', dest: '/x' }] }]) assert.deepEqual(vercel(more), ['boundary_token']);
});

test('[r5 GA1~GA8·GA11~GA15·GA18~GA21·GA25~GA27·GA29·GA30] 최종 게시 트리 · 실행 인자 · 전개 평탄화 · 요청 경로 첫 규칙 · 게시 루트 · 이동 페이지 · 로컬 의존 모듈', () => {
  const R = 'experiences/synk-legacy-redirects'; const B = `${R}/build.mjs`; const M = 'legacy_redirect_missing';
  const check = (files) => {
    const p = makePair();
    git(p.main, 'rm', '-r', '-q', '--cached', R); fs.rmSync(path.join(p.main, R), { recursive: true });
    for (const [rel, c] of Object.entries(files)) write(p.main, rel, c);
    git(p.main, 'add', '-A'); git(p.main, 'commit', '-q', '-m', 'redirects');
    const head = git(p.main, 'rev-parse', 'HEAD');
    git(p.main, 'rm', '-r', '-q', SB);
    return rules(run(p, { targets: [SB], remoteCheckFn: ({ repo }) => (repo === 'appsscript' ? head : p.heads.talk) }));
  };
  const missing = (files) => check(files).includes(M);
  const pkg = (b) => JSON.stringify({ scripts: { b } });
  const runs = { 'package.json': pkg(`node ${B}`) };
  const fsImp = "import fs from 'node:fs';\n";
  const here = (rel) => `new URL('./${rel}', import.meta.url)`;
  const writeTo = (rel, body) => `${fsImp}fs.mkdirSync(new URL('.', ${here(rel)}), { recursive: true });\nfs.writeFileSync(${here(rel)}, ${JSON.stringify(body)});\n`;
  const ROW = '/solo-backup /shift/ 301\n';

  // GA1·GA13·GA19·GA27: 생성기가 덮어쓴 파일의 빌드 전 내용은 통과 근거가 아니다(최종 게시 트리만 본다)
  assert.equal(missing({ [`${R}/_redirects`]: ROW, [B]: writeTo('_redirects', ''), ...runs }), true);
  assert.equal(missing({ [`${R}/_redirects`]: ROW, [B]: writeTo('_redirects', '/other /shift/ 301\n'), ...runs }), true);
  assert.equal(missing({ [`${R}/_redirects`]: ROW, [B]: `${fsImp}fs.rmSync(${here('_redirects')});\n`, ...runs }), true);
  assert.equal(missing({ [`${R}/_redirects`]: ROW, [B]: `${fsImp}fs.writeFileSync(${here('extra.txt')}, 'x');\n`, ...runs }), false); // 건드리지 않은 정적 규칙은 게시본에 남는다
  assert.equal(missing({ [`${R}/_redirects`]: ROW, [B]: writeTo('_redirects', ''), 'package.json': '{}' }), false); // 아무도 부르지 않는 생성기는 정적 트리를 바꾸지 않는다

  // GA2·GA13: 소비자가 넘기는 실행 인자를 그대로 넘긴다. 확정하지 못하는 인자는 출력도 확정하지 못한다
  const dry = `${fsImp}if (!process.argv.includes('--dry-run')) fs.writeFileSync('_redirects', ${JSON.stringify(ROW)});\n`;
  for (const [cmd, ok] of [[`node ${B}`, 1], [`node ${B} --dry-run`, 0], [`node ${B} --dry-run > log.txt`, 0], [`node ${B} > log.txt`, 1], [`node ${B} $EXTRA`, 0], [`node ${B} %EXTRA%`, 0]]) assert.equal(missing({ [B]: dry, 'package.json': pkg(cmd) }), !ok, cmd);
  const exec = (argv, pre = '') => ({ [B]: dry, 'package.json': '{}', 'tools/d.mjs': `import { execFileSync } from 'node:child_process';\n${pre}execFileSync('node', ${argv});\n` });
  for (const [argv, ok] of [[`['${B}']`, 1], [`['${B}', '--dry-run']`, 0], [`['${B}', process.env.X]`, 0]]) assert.equal(missing(exec(argv)), !ok, argv);
  assert.equal(missing({ [B]: dry, 'package.json': '{}', 'tools/d.mjs': `import { execSync } from 'node:child_process';\nexecSync(\`node ${B} \${process.env.X}\`);\n` }), true);

  // GA3·GA12·GA18·GA26·GA29: 확정 배열 전개는 실제 인자처럼 펼치고, 모르는 전개는 실행 근거가 아니다
  const whole = `${fsImp}fs.writeFileSync('_redirects', ${JSON.stringify(ROW)});\n`;
  const execW = (argv, pre = '') => ({ ...exec(argv, pre), [B]: whole, ...PRELOAD });
  for (const [pre, argv, ok] of [
    ['const extra = [];\n', `['--env-file', ...extra, '${B}']`, 0],
    ["const extra = ['--no-warnings'];\n", `[...extra, '${B}']`, 1],
    ["const extra = ['--env-file', '.env'];\n", `[...extra, '${B}']`, 1],
    ["const extra = ['--env-file'];\n", `[...extra, '${B}']`, 0],
    ['', `['--env-file', ...[], '${B}']`, 0],
    ['', `['--env-file', ...process.argv.slice(2), '${B}']`, 0],
    ["const extra = [];\nextra.push('--x');\n", `[...extra, '${B}']`, 0],
  ]) assert.equal(missing(execW(argv, pre)), !ok, `${pre}${argv}`);

  // GA4·GA14·GA20·GA30: 요청 경로 자체에 맞는 첫 규칙만 판정하고, 필수 공개 주소 /solo-backup은 반드시 유효한 이동이어야 한다
  const ok = (text, rel = '_redirects') => purge.redirectRuleMatches(rel, text, 'solo-backup', (d) => !d.includes('solo-backup'));
  for (const [text, want] of [
    ['/solo-backup/index.html /shift/ 301\n/:slug /missing.html 404\n', false],
    ['/solo-backup/index.html /shift/ 301\n', false],
    ['/experiences/solo-backup /shift/ 301\n', false],
    ['/experiences/solo-backup /shift/ 301\n/:slug /missing.html 404\n', false],
    ['/solo-backup/ /shift/ 301\n', true],
    ['/solo-backup/* /shift/ 301\n', true],
    ['/solo-backup/index.html /x 404\n/solo-backup /shift/ 301\n', true],
  ]) assert.equal(ok(text), want, text);
  assert.equal(ok('[[redirects]]\nfrom = "/experiences/solo-backup/*"\nto = "/shift/"\n', 'netlify.toml'), false);
  assert.equal(missing({ [`${R}/netlify.toml`]: '[[redirects]]\nfrom = "/experiences/solo-backup/*"\nto = "/shift/"\n' }), true);
  const page = (html) => `${fsImp}fs.mkdirSync('solo-backup', { recursive: true });\nfs.writeFileSync('solo-backup/index.html', ${JSON.stringify(html)});\n`;
  const META = '<meta http-equiv="refresh" content="0; url=/shift/">';
  assert.equal(missing({ [B]: page(META), ...runs }), false);
  // 정적 이동 페이지는 _redirects의 404 등 다른 규칙에 먼저 가로채이지 않을 때만 동작한다
  assert.equal(missing({ [B]: `${page(META)}fs.writeFileSync('_redirects', '/:slug /missing.html 404\\n');\n`, ...runs }), true);
  assert.equal(missing({ [B]: `${page(META)}fs.writeFileSync('_redirects', '/other /x 404\\n');\n`, ...runs }), false);

  // GA5: 게시 루트(public/)가 있으면 무관한 빌드 폴더(dist/)의 출력은 게시본이 아니다
  const pub = (rel) => `${fsImp}fs.mkdirSync('public', { recursive: true });\nfs.writeFileSync('public/index.html', '<p>home</p>');\nfs.mkdirSync('dist', { recursive: true });\nfs.writeFileSync('${rel}', ${JSON.stringify(ROW)});\n`;
  assert.equal(missing({ [B]: pub('dist/_redirects'), ...runs }), true);
  assert.equal(missing({ [B]: pub('public/_redirects'), ...runs }), false);
  assert.equal(missing({ [B]: `${fsImp}fs.mkdirSync('dist', { recursive: true });\nfs.writeFileSync('dist/_redirects', ${JSON.stringify(ROW)});\n`, ...runs }), true);
  // 배포 설정이 밝힌 게시 폴더만 본다
  const toml = { [`${R}/netlify.toml`]: '[build]\npublish = "public"\n' };
  assert.equal(missing({ ...toml, [B]: writeTo('_redirects', ROW), ...runs }), true);
  assert.equal(missing({ ...toml, [B]: writeTo('public/_redirects', ROW), ...runs }), false);
  assert.equal(missing({ [B]: writeTo('_redirects', ROW), 'package.json': pkg(`node ${B} && wrangler pages deploy ${R}/out`) }), true);
  assert.equal(missing({ [B]: writeTo('out/_redirects', ROW), 'package.json': pkg(`node ${B} && wrangler pages deploy ${R}/out`) }), false);

  // GA6: 사용자 정의 속성(data-http-equiv)은 이동이 아니고, 정적 location 이동 스크립트는 인정한다
  for (const [html, ok2] of [
    ['<meta data-http-equiv="refresh" content="0; url=/shift/">', 0],
    ['<meta x-http-equiv="refresh" content="0; url=/shift/">', 0],
    ['<!-- <meta http-equiv="refresh" content="0; url=/shift/"> -->', 0],
    ['<script>/* <meta http-equiv="refresh" content="0; url=/shift/"> */</script>', 0],
    ['<noscript><meta http-equiv="refresh" content="0; url=/shift/"></noscript>', 0],
    [META, 1],
    ['<META HTTP-EQUIV=refresh CONTENT="0;URL=/shift/">', 1],
    ["<script>location.replace('/shift/');</script>", 1],
    ['<script>window.location.href = "/shift/";</script>', 1],
    ["<script>self.location.assign('/shift/')</script>", 1],
    ["<script>if (false) location.replace('/shift/');</script>", 0],
    ["<script>function go() { location.replace('/shift/'); }</script>", 0],
    ["<script src=\"/x.js\">location.replace('/shift/');</script>", 0],
    ["<script type=\"text/plain\">location.replace('/shift/');</script>", 0],
    ["<script>location.replace('/solo-backup/');</script>", 0],
    ["<script>location.replace('/shift/')</script><meta http-equiv=\"refresh\" content=\"0; url=/solo-backup/\">", 0],
  ]) assert.equal(missing({ [B]: page(html), ...runs }), !ok2, html);

  // GA11: 생성기가 정적으로 가져오는 후보 트리 안 로컬 모듈을 임시 실행 폴더에 함께 놓는다
  const helper = { 'tools/redirect-helper.mjs': `export const rows = ${JSON.stringify(ROW)};\n`, 'tools/redirect-rows.json': JSON.stringify({ rows: ROW }) };
  assert.equal(missing({ ...helper, [B]: `${fsImp}import { rows } from '../../tools/redirect-helper.mjs';\nfs.writeFileSync('_redirects', rows);\n`, ...runs }), false);
  assert.equal(missing({ ...helper, [B]: `${fsImp}import { createRequire } from 'node:module';\nconst { rows } = createRequire(import.meta.url)('../../tools/redirect-rows.json');\nfs.writeFileSync('_redirects', rows);\n`, ...runs }), false);
  assert.equal(missing({ [B]: `${fsImp}import { rows } from '../../tools/redirect-helper.mjs';\nfs.writeFileSync('_redirects', rows);\n`, ...runs }), true); // 후보 트리에 없는 모듈은 실패
});

test('[r5 GA9·GA16·GA22·GA24] ZIP 디렉터리 항목도 플래그 · 크기 · CRC · 데이터 디스크립터를 검사한다', () => {
  const dir = tmp('r5zip'); let n = 0;
  const rulesOf = (buf) => iso.checkBundles([write(dir, `${n += 1}/d.zip`, buf)]).violations.map((v) => v.rule);
  const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
  const SIG = 0x08074b50;
  for (const [opts, want] of [
    [{}, []],
    [{ flags: [8, 8], dd: u32(SIG, 0, 0, 0) }, []],
    [{ flags: [8, 8], dd: u32(0, 0, 0) }, []],
    [{ flags: [8, 0] }, ['corrupt_archive']], // 로컬 비트 3만
    [{ flags: [0, 8] }, ['corrupt_archive']], // 중앙 비트 3만
    [{ flags: [8, 8] }, ['corrupt_archive']], // 두 헤더 비트 3 · 디스크립터 생략
    [{ flags: [8, 8], dd: u32(SIG, 1, 0, 0) }, ['corrupt_archive']],
    [{ crc: 1 }, ['corrupt_archive']],
  ]) assert.deepEqual(rulesOf(makeZip([['assets/', '', 0, opts], ['assets/a.txt', 'a']])), want, JSON.stringify(opts));
  assert.deepEqual(rulesOf(makeZip([['assets/', 'x'], ['b.txt', 'b']])), ['corrupt_archive']); // 디렉터리 항목에 내용
});

test('[r5 GA10·GA17·GA23·GA28] 장기 하드웨어: 조사가 붙은 실물 작업은 빼고, 실물 작업을 하지 않는다는 정책 표시는 남긴다', async () => {
  const bridge = await import('../packages/origin-kernel/src/board-bridge.mjs');
  const keep = ['장기 하드웨어 센서 시험 제외 사유를 대시보드에 표시', '장기 하드웨어 센서를 제작하지 않는 이유 안내', '장기 하드웨어 실물 개발 동결 배지 표시', '장기 하드웨어 센서 시험을 제외한 사유 표시', '장기 하드웨어 동결 필터 테스트 케이스 설계', '장기 하드웨어 센서 제외 사유를 대시보드에 표시', '장기 하드웨어 동결 필터 회귀 시험'];
  const drop = ['장기 하드웨어 센서를 제작해 측정값을 대시보드에 표시', '장기 하드웨어 회로를 설계하고 제외 사유를 대시보드에 표시', '장기 하드웨어 기판을 조립한 뒤 동결 정책 안내', '장기 하드웨어 펌웨어를 포팅하여 대시보드에 표시', '장기 하드웨어 센서 시험', '장기 하드웨어 모터 구매 후 대시보드에 표시', '장기 하드웨어 동결 정책 해제 뒤 시제품 양산'];
  const r = bridge.filterFrozen([...keep, ...drop].map((title) => ({ title })));
  assert.deepEqual(r.kept.map((c) => c.title), keep);
  assert.deepEqual(r.dropped.map((d) => d.card.title), drop);
});

test('[r6 GA1~GA8·GA11~GA15·GA17~GA19·GA22~GA24·GA26·GA27·GA29] 미확정 생성기 실행 · 순차 누적 생성기 · 실행기 옵션 · 리다이렉션 뒤 인자 · 명시 게시 루트 · Vercel 필수 슬래시 · 비활성 HTML · 패키지 imports', () => {
  const R = 'experiences/synk-legacy-redirects'; const B = `${R}/build.mjs`; const B2 = `${R}/sub/build.mjs`; const M = 'legacy_redirect_missing';
  const check = (files) => {
    const p = makePair();
    git(p.main, 'rm', '-r', '-q', '--cached', R); fs.rmSync(path.join(p.main, R), { recursive: true });
    for (const [rel, c] of Object.entries(files)) write(p.main, rel, c);
    git(p.main, 'add', '-A'); git(p.main, 'commit', '-q', '-m', 'redirects');
    const head = git(p.main, 'rev-parse', 'HEAD');
    git(p.main, 'rm', '-r', '-q', SB);
    return rules(run(p, { targets: [SB], remoteCheckFn: ({ repo }) => (repo === 'appsscript' ? head : p.heads.talk) }));
  };
  const missing = (files) => check(files).includes(M);
  const pkg = (b) => JSON.stringify({ scripts: { b } });
  const fsImp = "import fs from 'node:fs';\n";
  const here = (rel) => `new URL('./${rel}', import.meta.url)`;
  const writeTo = (rel, body) => `${fsImp}fs.mkdirSync(new URL('.', ${here(rel)}), { recursive: true });\nfs.writeFileSync(${here(rel)}, ${JSON.stringify(body)});\n`;
  const ROW = '/solo-backup /shift/ 301\n';
  const STATIC = { [`${R}/_redirects`]: ROW };
  const wipe = writeTo('_redirects', '');
  const d = (call) => ({ 'package.json': '{}', 'tools/d.mjs': `import { execFileSync } from 'node:child_process';\n${call};\n` });

  // GA1 · GA11: 생성기 뒤(또는 앞)의 펼칠 수 없는 전개 때문에 인자를 확정하지 못해도 그 호출은 버리지 않는다 — 빌드 전 정적 301로 통과하지 않는다
  for (const argv of [`['${B}', ...process.argv.slice(2)]`, `[...process.argv.slice(2), '${B}']`, `['${B}', ...globalThis.EXTRA]`]) {
    assert.equal(missing({ ...STATIC, [B]: wipe, ...d(`execFileSync('node', ${argv})`) }), true, argv);
    assert.equal(missing({ ...STATIC, [B]: `${fsImp}fs.writeFileSync(${here('extra.txt')}, 'x');\n`, ...d(`execFileSync('node', ${argv})`) }), true, `미확정 실행은 덮어쓰지 않아도 통과 근거가 아니다 ${argv}`);
  }
  assert.equal(missing({ ...STATIC, [B]: wipe, 'package.json': pkg(`node $NODE_OPTS ${B}`) }), true);
  assert.equal(missing({ ...STATIC, [B]: wipe, ...d("execFileSync('node', ['tools/keep.mjs', ...process.argv.slice(2)])") }), false); // 생성기를 부르지 않는 전개는 정적 규칙 그대로

  // GA2 · GA22 · GA27: 같은 배포 단위의 생성기들은 호출 순서대로 같은 작업 트리에 누적 실행한 최종 트리로 판정한다
  const write301 = writeTo('_redirects', ROW);
  const rmParent = `${fsImp}fs.rmSync(new URL('../_redirects', import.meta.url), { force: true });\n`;
  const emptyParent = `${fsImp}fs.writeFileSync(new URL('../_redirects', import.meta.url), '');\n`;
  const touch = `${fsImp}fs.writeFileSync(new URL('./note.txt', import.meta.url), 'x');\n`;
  for (const [b2, cmd, want] of [
    [rmParent, `node ${B} && node ${B2}`, true],
    [emptyParent, `node ${B} && node ${B2}`, true],
    [touch, `node ${B} && node ${B2}`, false],
    [rmParent, `node ${B2} && node ${B}`, false],
  ]) assert.equal(missing({ [B]: write301, [B2]: b2, 'package.json': pkg(cmd) }), want, `${cmd} ${b2}`);
  assert.equal(missing({ [B]: write301, [B2]: rmParent, ...d(`execFileSync('node', ['${B}']);\nexecFileSync('node', ['${B2}'])`) }), true);
  assert.equal(missing({ [B]: write301, [B2]: rmParent, 'package.json': JSON.stringify({ scripts: { a: `node ${B}`, b: `node ${B2}` } }) }), true); // 따로 부르는 단위도 각각 이동을 만들어야 한다

  // GA3 · GA12 · GA18: 리다이렉션 토큰만 빼고 그 뒤 스크립트 인자를 지키며, 실행기 옵션(--env-file 등)도 검수 실행에 그대로 붙인다
  const dry = `${fsImp}if (!process.argv.includes('--dry-run') && !process.env.DRY_RUN) fs.writeFileSync('_redirects', ${JSON.stringify(ROW)});\n`;
  for (const [cmd, want, more = {}] of [
    [`node ${B} >log.txt --dry-run`, true],
    [`node ${B} > log.txt --dry-run`, true],
    [`node ${B} 2>&1 --dry-run`, true],
    [`node ${B} 2> err.txt --dry-run`, true],
    [`node ${B} >log.txt`, false],
    [`node ${B} > log.txt 2>&1`, false],
    [`node --env-file .env ${B}`, true, { '.env': 'DRY_RUN=1\n' }],
    [`node --env-file=.env ${B}`, true, { '.env': 'DRY_RUN=1\n' }],
    [`node --env-file .env ${B}`, false, { '.env': 'OTHER=1\n' }],
    [`node --env-file .env ${B}`, true], // 후보 트리에 없는 env 파일: 실제 실행도 실패한다
    [`node --env-file-if-exists .env ${B}`, false],
    [`node --import ./pre.mjs ${B}`, true, { 'pre.mjs': "process.env.DRY_RUN = '1';\n" }],
    [`node --import ./pre.mjs ${B}`, false, { 'pre.mjs': 'export {};\n' }],
    [`node --import tsx ${B}`, true], // 후보 트리 밖 패키지 의존
    [`node --inspect ${B}`, true], // 모르는 실행기 옵션
    [`node --no-warnings ${B}`, false],
  ]) assert.equal(missing({ [B]: dry, 'package.json': pkg(cmd), ...more }), want, `${cmd} ${JSON.stringify(more)}`);
  assert.equal(missing({ [B]: dry, '.env': 'DRY_RUN=1\n', ...d(`execFileSync('node', ['--env-file', '.env', '${B}'])`) }), true);
  assert.equal(missing({ [B]: dry, ...d(`execFileSync('node', ['--env-file', process.env.F, '${B}'])`) }), true);

  // GA4 · GA14: 배포 명령이 밝힌 게시 루트(public/)는 REDIRECT_ROOT 밖이어도 그대로 채택한다 — 대체 루트의 규칙으로 통과하지 않는다
  const toPublic = `${fsImp}fs.mkdirSync('public', { recursive: true });\nfs.writeFileSync('public/_redirects', ${JSON.stringify(ROW)});\n`;
  assert.equal(missing({ [B]: write301, 'package.json': pkg(`node ${B} && wrangler pages deploy public`) }), true);
  assert.equal(missing({ [B]: toPublic, 'package.json': pkg(`node ${B} && wrangler pages deploy public`) }), false);
  assert.equal(missing({ ...STATIC, 'public/index.html': '<p>home</p>', 'package.json': pkg(`wrangler pages deploy public # ${R.split('/').pop()}`) }), true);

  // GA5 · GA14: 게시 루트가 R/out이면 그 바깥 R/vercel.json · R/_redirects는 그 배포가 읽는 규칙이 아니다
  const outHome = writeTo('out/index.html', '<p>home</p>');
  const deployOut = { 'package.json': pkg(`node ${B} && wrangler pages deploy ${R}/out`) };
  assert.equal(missing({ [`${R}/vercel.json`]: JSON.stringify({ redirects: [{ source: '/solo-backup', destination: '/shift/' }] }), [B]: outHome, ...deployOut }), true);
  assert.equal(missing({ ...STATIC, [B]: outHome, ...deployOut }), true);
  assert.equal(missing({ [B]: writeTo('out/_redirects', ROW), ...deployOut }), false);
  // vercel outputDirectory는 프로젝트의 vercel.json 규칙을 읽는다(Vercel은 _redirects를 읽지 않는다)
  const vOut = (redirects) => JSON.stringify({ outputDirectory: 'out', redirects });
  assert.equal(missing({ [`${R}/vercel.json`]: vOut([{ source: '/solo-backup', destination: '/shift/' }]) }), false);
  assert.equal(missing({ [`${R}/vercel.json`]: vOut([]), [`${R}/out/_redirects`]: ROW }), true);

  // GA6 · GA13 · GA19 · GA23 · GA29: Vercel `/slug/(.*)`는 슬래시가 필수라 `/slug`에 걸리지 않고, `/slug/:path*`는 걸린다
  const vj = (redirects) => purge.redirectRuleMatches('vercel.json', JSON.stringify({ redirects }), 'solo-backup', (x) => !x.includes('solo-backup'));
  assert.equal(vj([{ source: '/solo-backup/(.*)', destination: '/shift/' }]), false);
  assert.equal(vj([{ source: '/solo-backup/:path*', destination: '/shift/' }]), true);
  assert.equal(vj([{ source: '/solo-backup/:path+', destination: '/shift/' }]), false);
  assert.equal(vj([{ source: '/solo-backup', destination: '/shift/' }, { source: '/solo-backup/(.*)', destination: '/shift/' }]), true);
  assert.equal(vj([{ source: '/solo-backup/(.*)', destination: '/solo-backup/x' }, { source: '/solo-backup', destination: '/shift/' }]), true); // `/(.*)`는 `/solo-backup`의 첫 규칙이 아니다
  assert.equal(missing({ [`${R}/vercel.json`]: JSON.stringify({ redirects: [{ source: '/solo-backup/(.*)', destination: '/shift/' }] }) }), true);
  assert.equal(purge.redirectRuleMatches('_redirects', '/solo-backup/:id* /shift/ 301\n', 'solo-backup'), false); // _redirects에는 path-to-regexp `*` 수식이 없다

  // GA7 · GA15: textarea · template · title · style · noscript · xmp · iframe · plaintext 안의 <script> · <meta>는 실행되지 않는다
  const page = (html) => `${fsImp}fs.mkdirSync('solo-backup', { recursive: true });\nfs.writeFileSync('solo-backup/index.html', ${JSON.stringify(html)});\n`;
  const runs = { 'package.json': pkg(`node ${B}`) };
  const GO = "<script>location.replace('/shift/')</script>";
  const META = '<meta http-equiv="refresh" content="0; url=/shift/">';
  for (const [html, ok] of [
    [`<textarea>${GO}</textarea>`, 0], [`<TEXTAREA rows="2">${GO}</TEXTAREA>`, 0], [`<template>${GO}</template>`, 0], [`<title>${GO}</title>`, 0],
    [`<style>${GO}</style>`, 0], [`<noscript>${GO}</noscript>`, 0], [`<xmp>${GO}</xmp>`, 0], [`<iframe>${GO}</iframe>`, 0], [`<plaintext>${GO}`, 0],
    [`<textarea>${META}</textarea>`, 0], [`<template>${META}</template>`, 0], ["<script>location.replace('/shift/')", 0], [`<textarea>${GO}`, 0],
    [`<textarea>x</textarea>${GO}`, 1], [`<template><p>t</p></template>${META}`, 1], [`<script>const s = '<textarea>';</script>${GO}`, 1], [GO, 1],
  ]) assert.equal(missing({ [B]: page(html), ...runs }), !ok, html);

  // GA8 · GA17: 외부 헬퍼의 `#…` 서브패스 import는 상위 package.json의 imports와 그 대상 모듈을 함께 놓아야 후보 트리와 같게 실행된다
  const viaHelper = { [B]: `${fsImp}import { rows } from '../../tools/redirect-helper.mjs';\nfs.writeFileSync('_redirects', rows);\n`, ...runs };
  const helper = (spec) => ({ 'tools/redirect-helper.mjs': `import { rows as r } from '${spec}';\nexport const rows = r;\n`, 'tools/rows.mjs': `export const rows = ${JSON.stringify(ROW)};\n`, 'tools/lib/rows.mjs': `export const rows = ${JSON.stringify(ROW)};\n` });
  assert.equal(missing({ ...viaHelper, ...helper('#rows'), 'tools/package.json': JSON.stringify({ imports: { '#rows': './rows.mjs' } }) }), false);
  assert.equal(missing({ ...viaHelper, ...helper('#lib/rows'), 'tools/package.json': JSON.stringify({ imports: { '#lib/*': './lib/*.mjs' } }) }), false);
  assert.equal(missing({ ...viaHelper, ...helper('#rows'), 'tools/package.json': JSON.stringify({ imports: { '#rows': { node: './rows.mjs', default: './none.mjs' } } }) }), false);
  assert.equal(missing({ ...viaHelper, ...helper('#rows') }), true); // imports 정의가 없으면 후보 트리에서도 실패한다
  // 상위 package.json의 "type": "module"로 ESM이 되는 .js 헬퍼
  assert.equal(missing({ [B]: `${fsImp}import { rows } from '../../tools/esm-helper.js';\nfs.writeFileSync('_redirects', rows);\n`, ...runs, 'tools/esm-helper.js': `export const rows = ${JSON.stringify(ROW)};\n`, 'tools/package.json': JSON.stringify({ type: 'module' }) }), false);
});

test('[r6 GA9·GA20·GA24·GA26] 로컬 모듈 로더 호출의 반환값은 경로 상수의 별칭이 아니다', () => {
  const C = 'tools/codec.js';
  const head = "import { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\n";
  for (const [body, code] of [
    ["const id = './codec.js';\nconst codec = req(id);\ncodec.decode(input);", 0],
    ["const id = './codec.js';\nconst codec = new Proxy(req(id), {});\ncodec.decode(input);", 0],
    ["const id = './codec.js';\nconst b = id;\nconst codec = req(b);\ncodec.decode(input);\nglobalThis.out = codec;", 0],
    ["const id = './codec.js';\nconst codec = req(id);\ncodec.decode(input);\nglobalThis.copy(id);", 2],
    ["const id = './codec.js';\nconst codec = req(id);\nconst p = String(id);\nglobalThis.copy(p);", 2],
    ["const id = './codec.js';\nconst b = id;\nconst codec = req(id);\nglobalThis.copy(b);", 2],
  ]) {
    const p = pairRm({ [C]: '1' }, C);
    write(p.talk, 'tools/reader.mjs', `${head}${body}\n`); write(p.talk, C, '1');
    const th = (git(p.talk, 'add', '-A'), git(p.talk, 'commit', '-q', '-m', 'r'), git(p.talk, 'rev-parse', 'HEAD'));
    const r = run(p, { targets: [C], remoteCheckFn: ({ repo }) => (repo === 'talk' ? th : p.heads.appsscript) });
    assert.equal(r.code, code, `${body} ${JSON.stringify(r.violations)}`);
  }
});

test('[r6 GA10·GA16·GA21·GA25·GA28] 장기 하드웨어: 조사 뒤 부정(「시험을 하지 않는 이유」)은 정책 표시로 남긴다', async () => {
  const bridge = await import('../packages/origin-kernel/src/board-bridge.mjs');
  const keep = ['장기 하드웨어 시험을 하지 않는 이유를 대시보드에 표시', '장기 하드웨어 센서 제작을 금지하는 정책 안내', '장기 하드웨어 기기 개발은 보류한다는 안내 표시', '장기 하드웨어 센서 시험도 하지 않는 사유 표시', '장기 하드웨어 시험만 중단한 사유를 대시보드에 표시'];
  const drop = ['장기 하드웨어 센서를 제작해 측정값을 대시보드에 표시', '장기 하드웨어 시험을 하고 결과를 대시보드에 표시', '장기 하드웨어 센서 시험', '장기 하드웨어 회로를 설계하고 제외 사유를 대시보드에 표시'];
  const r = bridge.filterFrozen([...keep, ...drop].map((title) => ({ title })));
  assert.deepEqual(r.kept.map((c) => c.title), keep);
  assert.deepEqual(r.dropped.map((d) => d.card.title), drop);
});
