// 살생부 카본 검수 지적(GA1 · GC7~GC14)과 3차 교차 검수 지적(NFD 이름 링크 · 관리 폴더 · 패키지 정션 · 번들 · 격리 · 형제 내부 모듈) 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  GIT_ENV, SB, commitAll, git, has, iso, isoRepo, junction, makeAsar, makePair, makeZip, pairRm, rules, run, throwsCode, tmp, write,
} from './lib/살생부판.mjs';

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
