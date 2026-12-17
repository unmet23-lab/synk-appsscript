// 살생부 4차 교차 검수 지적(수동 워크트리 · 대소문자 폴더 · nupkg · JSX 속성 · 줄 중간 주석 · 형제 별칭) 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  SB, git, has, iso, makeAsar, makeZip, pairRm, purge, refsOf, run, throwsCode, tmp, write, zlibMod,
} from './lib/살생부판.mjs';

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
