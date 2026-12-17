// 살생부 · 솔리오 격리 시험 가운데 형제 저장소 주소 · 인자 이름 · 정션 갈래를 글로 품은 여덟 건이다.
// 올리기 판정(tools/lib/서버못본시험.cjs ③)이 이 시험들을 리눅스 서버가 못 본 시험으로 짚으므로, 이 파일이 관련 시험으로 뽑힌 올리기에서는
// 이 PC가 이 시험들을 이름으로 다시 돈다. 그 낱말을 품은 시험은 이 파일에만 둔다.
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT, SB, git, iso, makePair, pairRm, purge, refsOf, rules, run, tmp, write,
} from './lib/살생부판.mjs';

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

// ───────────── 살생부검증 ─────────────

test('살생부: 정상 통과(0) — 후보 트리 SHA 박제, solo-backup-rust 비오탐, docs·봉인 c18·리다이렉트 제외', () => {
  const pair = makePair();
  git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
  const r = run(pair, { targets: ['experiences/solo-backup'] });
  assert.equal(r.code, 0, JSON.stringify(r.violations, null, 1));
  assert.equal(r.candidateTreeSha, git(pair.main, 'write-tree'));
  assert.match(r.talkCandidateTreeSha, /^[0-9a-f]{40}$/);
  assert.equal(r.stats.sealedSkipped, 2);
  // 원격 확인은 정본 HTTPS URL을 저장소 밖 임시 폴더에서 묻는다. makePair의 형제 origin이 쓰는 정본 값도 여기서 글자 그대로 지킨다
  assert.equal(purge.CANONICAL.talk.https, 'https://github.com/unmet23-lab/SYNK-talk.git');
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

test('[GC2·GC3·GC6·GC15]', () => {
  assert.equal(purge.normalizeRemoteSlug('github.com/unmet23-lab/SYNK-talk.git'), null);
  assert.equal(purge.normalizeRemoteSlug('git@github.com:1234/unmet23-lab/SYNK-talk.git'), null);
  assert.ok(purge.MODULE_EXTS.includes('.node'));
  const pair = pairRm({}, SB);
  assert.deepEqual(rules(run(pair, { targets: [SB], expectedTree: '' })), ['invalid_expected_tree']);
  assert.ok(rules(run(pair, { targets: [SB], repoRoot: path.join(pair.main, 'tools') })).includes('not_repo_toplevel'));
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
