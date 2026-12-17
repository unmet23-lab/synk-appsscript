// 솔리오 물리 격리 가드의 1차 · 카본 교차 검수 지적 시험과, 같은 카본 검수 묶음의 성역 경로 · 따뜻한 사본 풀 · 읽기 전용 리졸버 · 번들 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT, TMP_DIRS, git, has, iso, isoRepo, junction, makeAsar, makeZip, tmp, write,
} from './lib/살생부판.mjs';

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
