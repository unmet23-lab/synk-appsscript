// 워커기억주입 · CJS/ESM 읽기 전용 리졸버 · 워커검수루프(성역·STOP·Red-to-Green·시험 약화·WAL) 시험
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { injectWorkerMemory } = require(path.join(ROOT, 'tools/lib/워커기억주입.js'));
const resolverCjsPath = path.join(ROOT, 'tools/lib/cjs-readonly-resolver.cjs');
const resolverEsmPath = path.join(ROOT, 'tools/lib/esm-readonly-resolver.mjs');
const { buildSafeNodeOptions } = require(resolverCjsPath);
const loop = require(path.join(ROOT, 'tools/워커검수루프.js'));
const { EXIT } = loop;

// GA23: 만든 임시 폴더는 모두 기록해 두었다가 시험 끝에 지운다
const TMP_DIRS = [];
function tmp(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix} 공백-`));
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
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function cleanEnv(extra = {}) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return { ...env, ...extra };
}

// ───────────── 워커기억주입 ─────────────

function cardsRoot() {
  const root = tmp('synk-cards');
  write(root, 'docs/현장카드/시험.json', JSON.stringify({
    판: 1, 기본유통일: 60, 활성스택: { 공통: 'test_stack' }, 은퇴스택: [],
    카드: [{
      id: 'TEST-CARD-01', 단계: ['딥리서치'], 도구: ['카본조사.js'], 스택: 'test_stack', 상태: '활성', 중요도: '높음',
      확인일: today(), 제목: '카본조사 대기열은 하드 TTL로 끊는다', 행동: '6시간 넘은 항목은 종결한다',
    }],
  }));
  return root;
}

test('워커기억주입: 정상 카드 주입은 180ms 안에 끝난다', async () => {
  const root = cardsRoot();
  await injectWorkerMemory({ prompt: 'warm', command: '카본조사', cardsRoot: root }); // 첫 스레드 예열
  const r = await injectWorkerMemory({ prompt: '원래 지시', command: 'node tools/수요스캔/카본조사.js', cardsRoot: root });
  assert.equal(r.injected, true, JSON.stringify(r));
  assert.ok(r.elapsedMs < 180, `elapsed ${r.elapsedMs}`);
  assert.deepEqual(r.cardIds, ['TEST-CARD-01']);
  assert.match(r.prompt, /TEST-CARD-01/);
  assert.ok(r.prompt.endsWith('원래 지시'));
});

test('워커기억주입: 워커가 3000ms 동기 블로킹이어도 250ms 안에 원본을 돌려준다(terminate 비대기)', async () => {
  const root = cardsRoot();
  const t0 = performance.now();
  const r = await injectWorkerMemory({ prompt: '원본 그대로', command: '카본조사', cardsRoot: root, __testForceHangMs: 3000 });
  const wall = performance.now() - t0;
  assert.equal(r.prompt, '원본 그대로');
  assert.equal(r.injected, false);
  assert.equal(r.timedOut, true);
  assert.ok(wall < 250, `wall ${wall}ms`);
});

test('워커기억주입: 상한 180ms를 넘는 timeoutMs는 180ms로 잘린다', async () => {
  const t0 = performance.now();
  const r = await injectWorkerMemory({ prompt: 'x', timeoutMs: 5000, __testForceHangMs: 3000 });
  assert.equal(r.timedOut, true);
  assert.ok(performance.now() - t0 < 250);
});

test('워커기억주입: SYNK_AGENT_LOOP_V1=off · SYNK_FIELD_CARDS=off 이면 즉시 끈다', async () => {
  for (const key of ['SYNK_AGENT_LOOP_V1', 'SYNK_FIELD_CARDS']) {
    const prev = process.env[key];
    process.env[key] = 'off';
    try {
      const r = await injectWorkerMemory({ prompt: 'p', command: '카본조사' });
      assert.deepEqual(r, { prompt: 'p', injected: false, reason: 'switch_off', elapsedMs: 0 });
    } finally {
      if (prev === undefined) delete process.env[key]; else process.env[key] = prev;
    }
  }
});

// ───────────── CJS/ESM 이중 리졸버 ─────────────

test('리졸버: Windows 역슬래시 경로도 NODE_OPTIONS에서 깨지지 않고, 자식·손자 모두 격리 사본 packages/*와 읽기 전용 nm을 쓴다', () => {
  const base = tmp('synk-resolver');
  const live = path.join(base, 'live');
  // GA20: 격리 사본을 라이브 저장소 안에 둔다 — probe의 기본 Node 탐색 경로(live/node_modules)에 라이브 의존성이 실제로 있다
  const iso = path.join(live, 'iso 사본');
  const nm = path.join(base, '_nm_readonly');
  // 라이브 저장소 쪽 packages (쓰이면 안 됨)
  for (const root of [live, iso]) {
    const tag = root === iso ? 'ISOLATED' : 'LIVE';
    write(root, 'packages/motif/package.json', JSON.stringify({ name: '@synk/motif', type: 'module', exports: { '.': './src/index.mjs' } }));
    write(root, 'packages/motif/src/index.mjs', `export const who = '${tag}';\n`);
    write(root, 'packages/legacy/package.json', JSON.stringify({ name: 'synk-legacy-cjs', main: 'main.cjs' }));
    write(root, 'packages/legacy/main.cjs', `module.exports = { who: '${tag}' };\n`);
  }
  write(live, 'node_modules/left-thing/package.json', JSON.stringify({ name: 'left-thing', main: 'index.js' }));
  write(live, 'node_modules/left-thing/index.js', "module.exports = 'LIVE_NM';\n");
  write(nm, 'left-thing/package.json', JSON.stringify({ name: 'left-thing', exports: { import: './esm.mjs', require: './cjs.js' } }));
  write(nm, 'left-thing/cjs.js', "module.exports = 'READONLY_NM_CJS';\n");
  write(nm, 'left-thing/esm.mjs', "export default 'READONLY_NM_ESM';\n");

  const probe = write(iso, 'tools/probe.mjs', `
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const out = {
  esmMotif: (await import('@synk/motif')).who,
  esmLeft: (await import('left-thing')).default,
  cjsLegacy: require('synk-legacy-cjs').who,
  cjsLegacyByPath: require('packages/legacy').who,
  cjsLeft: require('left-thing'),
};
if (process.argv[2] === 'child') {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, [process.argv[1]], { encoding: 'utf8', env: process.env });
  out.grandchild = JSON.parse(r.stdout || '{}');
}
process.stdout.write(JSON.stringify(out));
`);
  const winStyle = resolverCjsPath.replace(/\//g, '\\');
  const nodeOptions = buildSafeNodeOptions({ existingNodeOptions: '--no-warnings', cjsResolverPath: winStyle, esmResolverPath: resolverEsmPath });
  assert.ok(!nodeOptions.includes('\\'), nodeOptions);
  assert.match(nodeOptions, /^--no-warnings --require "[^"]+cjs-readonly-resolver\.cjs" --import "file:\/\/\/?[^"]+esm-readonly-resolver\.mjs"$/);
  assert.ok(nodeOptions.includes(pathToFileURL(resolverEsmPath).href));

  // 대조군: 리졸버 없이 돌리면 기본 탐색이 라이브 node_modules를 실제로 찾는다(라이브가 탐색 경로 안에 있다는 증명)
  const controlFile = write(iso, 'tools/control.cjs', "process.stdout.write(require('left-thing'));\n");
  const control = spawnSync(process.execPath, [controlFile], { cwd: live, encoding: 'utf8', env: cleanEnv() });
  assert.equal(control.status, 0, control.stderr);
  assert.equal(control.stdout, 'LIVE_NM');

  // 라이브 저장소 안에서 실행해도(라이브 node_modules가 위에 있어도) 격리 사본·읽기 전용 스냅샷이 이긴다
  const r = spawnSync(process.execPath, [probe, 'child'], {
    cwd: live, encoding: 'utf8',
    env: cleanEnv({ NODE_OPTIONS: nodeOptions, SYNK_LOOP_WORKTREE_ROOT: iso, SYNK_LOOP_READONLY_NM: nm }),
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  const expected = { esmMotif: 'ISOLATED', esmLeft: 'READONLY_NM_ESM', cjsLegacy: 'ISOLATED', cjsLegacyByPath: 'ISOLATED', cjsLeft: 'READONLY_NM_CJS' };
  assert.deepEqual({ ...out, grandchild: undefined }, { ...expected, grandchild: undefined });
  assert.deepEqual(out.grandchild, expected);
});

test('리졸버: 스냅샷 안 중첩 node_modules 우선(GB23) · exports 없는 패키지는 main(GB25) · 사용자 조건 보존(GB24)', () => {
  const base = tmp('synk-resolver2');
  const iso = path.join(base, 'iso');
  const nm = path.join(base, '_nm_readonly');
  // GB23: 최상위 inner는 2판, outer 안의 중첩 inner는 1판
  write(nm, 'inner/package.json', JSON.stringify({ name: 'inner', version: '2.0.0', main: 'index.js' }));
  write(nm, 'inner/index.js', "module.exports = 'INNER_V2';\n");
  write(nm, 'outer/package.json', JSON.stringify({ name: 'outer', exports: { import: './index.mjs', require: './index.cjs' } }));
  write(nm, 'outer/index.mjs', "import inner from 'inner';\nexport default `OUTER+${inner}`;\n");
  write(nm, 'outer/index.cjs', "module.exports = `OUTER+${require('inner')}`;\n");
  write(nm, 'outer/node_modules/inner/package.json', JSON.stringify({ name: 'inner', version: '1.0.0', main: 'index.js' }));
  write(nm, 'outer/node_modules/inner/index.js', "module.exports = 'INNER_V1';\n");
  // GB25: exports 없이 main과 module을 함께 배포 — Node는 main을 쓴다
  write(nm, 'dual/package.json', JSON.stringify({ name: 'dual', main: 'main.cjs', module: 'esm.mjs' }));
  write(nm, 'dual/main.cjs', "module.exports = { who: 'MAIN' };\n");
  write(nm, 'dual/esm.mjs', "export const who = 'MODULE_FIELD';\n");
  // GB24: development 조건 진입점
  write(nm, 'condy/package.json', JSON.stringify({ name: 'condy', exports: { development: { import: './dev.mjs', require: './dev.cjs' }, import: './prod.mjs', require: './prod.cjs' } }));
  write(nm, 'condy/dev.mjs', "export default 'DEV_ESM';\n");
  write(nm, 'condy/dev.cjs', "module.exports = 'DEV_CJS';\n");
  write(nm, 'condy/prod.mjs', "export default 'PROD_ESM';\n");
  write(nm, 'condy/prod.cjs', "module.exports = 'PROD_CJS';\n");
  const probe = write(iso, 'tools/probe2.mjs', `
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
process.stdout.write(JSON.stringify({
  esmOuter: (await import('outer')).default,
  cjsOuter: require('outer'),
  esmDual: (await import('dual')).default.who,
  cjsDual: require('dual').who,
  esmCondy: (await import('condy')).default,
  cjsCondy: require('condy'),
}));
`);
  const run = (existing) => spawnSync(process.execPath, [probe], {
    cwd: iso, encoding: 'utf8',
    env: cleanEnv({ NODE_OPTIONS: buildSafeNodeOptions({ existingNodeOptions: existing, cjsResolverPath: resolverCjsPath, esmResolverPath: resolverEsmPath }), SYNK_LOOP_WORKTREE_ROOT: iso, SYNK_LOOP_READONLY_NM: nm }),
  });
  const prod = run('');
  assert.equal(prod.status, 0, prod.stderr);
  assert.deepEqual(JSON.parse(prod.stdout), { esmOuter: 'OUTER+INNER_V1', cjsOuter: 'OUTER+INNER_V1', esmDual: 'MAIN', cjsDual: 'MAIN', esmCondy: 'PROD_ESM', cjsCondy: 'PROD_CJS' });
  const dev = run('--conditions=development');
  assert.equal(dev.status, 0, dev.stderr);
  assert.deepEqual(JSON.parse(dev.stdout), { esmOuter: 'OUTER+INNER_V1', cjsOuter: 'OUTER+INNER_V1', esmDual: 'MAIN', cjsDual: 'MAIN', esmCondy: 'DEV_ESM', cjsCondy: 'DEV_CJS' });
});

test('리졸버: 환경변수가 없으면 아무것도 바꾸지 않는다', () => {
  const r = spawnSync(process.execPath, ['-e', "console.log(require('node:path').sep.length)"], {
    encoding: 'utf8', env: cleanEnv({ NODE_OPTIONS: buildSafeNodeOptions({ cjsResolverPath: resolverCjsPath, esmResolverPath: resolverEsmPath }) }),
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '1');
});

// ───────────── 워커검수루프 공용 준비 ─────────────

function makeRepo() {
  const repo = tmp('synk-loop-repo');
  write(repo, 'lib/sum.mjs', 'export function sum(a, b) {\n  return a - b;\n}\n');
  write(repo, 'tests/old.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('기존 시험', () => {\n  assert.equal(1 + 1, 2);\n  assert.ok(true);\n});\n");
  return repo;
}

const FIX_SUM = 'export function sum(a, b) {\n  return a + b;\n}\n';
const R2G_TEST = (body = "assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');\n  t.diagnostic('[REPRO_PASS:F1:two-plus-three]');") => `import test from 'node:test';
import assert from 'node:assert/strict';
import { sum } from '../lib/sum.mjs';

test('[F1] sum은 더한다', (t) => {
  ${body}
});
`;
const FINDING = { id: 'F1', severity: 'P1', kind: 'code', status: 'open', caseKeys: ['two-plus-three'], testFiles: ['tests/sum-f1.test.mjs'] };

/** 1회차: 아무것도 안 고침 → 검수가 F1을 연다. 2회차: fix(workDir) → 검수 통과. */
function scenario(fix, { reviewFindings2 = [] } = {}) {
  let reviews = 0;
  return {
    runWorker: async ({ workDir, round }) => { if (round === 2) fix(workDir); return { ok: true }; },
    runReview: async () => { reviews += 1; return { findings: reviews === 1 ? [FINDING] : reviewFindings2 }; },
  };
}

// tests 폴더 통째는 성역(tests/GPT워커.test.js 등)을 품은 상위 폴더라 지정할 수 없다(C9) — 시험 파일을 하나씩 준다.
const TEST_PATHS = ['tests/old.test.mjs', 'tests/sum-f1.test.mjs'];
const baseOpts = (repo, extra = {}) => ({ repoRoot: repo, allowedPaths: ['lib'], testPaths: TEST_PATHS, injectMemory: false, ...extra });

// ───────────── 성역 ─────────────

test('워커검수루프: 성역 경로 지정·반입은 종료 2', async () => {
  for (const p of ['tools/살생부검증.mjs', 'tools/lib/워커기억주입.js', 'packages/origin-kernel/src/a.mjs', 'packages/synk-core', 'tools/오리진판.js',
    'tools/lib/오리진선점.cjs', 'supabase/migrations/20261210120000_x_c19.sql', 'docs/오리진/본질.md', 'docs/AI_운영원칙.md', 'packages/motif/src/gate.mjs',
    'tools/GPT워커.js', '.github/workflows/a.yml', 'tools/lib/cjs-readonly-resolver.cjs', 'tools/check-solio-isolation.mjs', 'packages/motif/src', 'tools/lib']) {
    assert.equal(loop.isSanctuaryPath(p), true, p);
  }
  for (const p of ['lib/sum.mjs', 'tools/수요스캔/카본조사.js', 'packages/motif/src/compile.mjs', 'experiences/drama/a.mjs', 'tests/unit', 'docs/마케팅']) assert.equal(loop.isSanctuaryPath(p), false, p);

  // C9: 성역을 품은 상위 폴더 지정(대소문자 무시)도 진입 즉시 차단
  for (const p of ['docs/_ops', 'docs', 'desktop/src', 'desktop', 'tests', 'Tools', 'TOOLS/LIB', 'tools/수집서버', 'tools/수집서버/lib', '.tmp', '.tmp/company-release-light',
    'SYNK-talk', 'SYNK-talk/supabase', 'Packages', 'packages/motif', 'Docs/_OPS']) {
    assert.equal(loop.isSanctuaryPath(p), true, p);
  }
  // 상위 폴더 판정 대표 목록은 모든 성역 규칙을 덮고, 대표마다 실제 규칙에 걸린다
  for (const ex of loop.SANCTUARY_EXEMPLARS) assert.ok(loop.SANCTUARY_PATTERNS.some((p) => p.식.test(ex)), `대표가 규칙에 안 걸림: ${ex}`);
  for (const p of loop.SANCTUARY_PATTERNS) assert.ok(loop.SANCTUARY_EXEMPLARS.some((ex) => p.식.test(ex)), `대표 없는 규칙: ${p.이름}`);
  for (const [allowedPaths, testPaths] of [[['lib'], ['tests']], [['Tools'], []], [['docs/_ops'], []], [['desktop/src'], []]]) {
    const rr = await loop.runWorkerReviewLoop({ repoRoot: tmp('synk-loop-c9'), allowedPaths, testPaths, injectMemory: false, runWorker: async () => ({ ok: true }), runReview: async () => ({ findings: [] }) });
    assert.equal(rr.code, EXIT.ARG, JSON.stringify([allowedPaths, testPaths]));
    assert.equal(rr.reason, 'sanctuary_path');
  }

  const repo = makeRepo();
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { allowedPaths: ['tools/lib/판단모델.js'] }), runWorker: async () => ({ ok: true }), runReview: async () => ({ findings: [] }) });
  assert.equal(r.code, EXIT.ARG);
  assert.equal(r.reason, 'sanctuary_path');

  // 허용 경로 안의 워커가 성역 파일을 만들어 넣으면 종료 2
  write(repo, 'supabase/keep.txt', 'x');
  const r2 = await loop.runWorkerReviewLoop({
    ...baseOpts(repo, { allowedPaths: ['lib', 'supabase/keep.txt'] }),
    runWorker: async ({ workDir }) => { write(workDir, 'supabase/migrations/20261299000000_evil_c19.sql', 'drop table x;'); return { ok: true }; },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r2.code, EXIT.ARG);
  assert.equal(r2.reason, 'sanctuary_touched');
  assert.equal(fs.existsSync(path.join(repo, 'supabase/migrations')), false);
});

// ───────────── STOP 5곳 ─────────────

// GA19: 필수 다섯 곳은 구현이 아니라 시험 자신이 정한다 — 구현에서 하나가 빠지면 이 시험이 깨진다
const REQUIRED_CHECKPOINTS = Object.freeze(['entry', 'before_worker', 'before_review', 'before_refix', 'before_wal']);
test('워커검수루프: 구현의 STOP 체크포인트 목록이 필수 다섯 곳과 정확히 같다', () => {
  assert.deepEqual([...loop.CHECKPOINTS].sort(), [...REQUIRED_CHECKPOINTS].sort());
});

for (const checkpoint of REQUIRED_CHECKPOINTS) {
  test(`워커검수루프: STOP 체크포인트 ${checkpoint} → 종료 16, 원본 무접촉`, async () => {
    const repo = makeRepo();
    const before = fs.readFileSync(path.join(repo, 'lib/sum.mjs'), 'utf8');
    const stop = path.join(repo, '.tmp/워커검수루프/STOP');
    const seen = [];
    const sc = scenario((w) => {
      write(w, 'lib/sum.mjs', FIX_SUM);
      write(w, 'tests/sum-f1.test.mjs', R2G_TEST());
    });
    const r = await loop.runWorkerReviewLoop({
      ...baseOpts(repo),
      ...sc,
      onCheckpoint: (cp) => { seen.push(cp); if (cp === checkpoint) write(repo, '.tmp/워커검수루프/STOP', ''); },
    });
    assert.equal(r.code, EXIT.STOP, JSON.stringify(r));
    assert.equal(r.detail.checkpoint, checkpoint);
    assert.equal(r.detail.stopFile, stop);
    assert.ok(seen.includes(checkpoint), `체크포인트 ${checkpoint}가 실제로 불리지 않았다: ${seen.join(',')}`);
    assert.equal(fs.readFileSync(path.join(repo, 'lib/sum.mjs'), 'utf8'), before);
    assert.equal(fs.existsSync(path.join(repo, 'tests/sum-f1.test.mjs')), false);
  });
}

// ───────────── Red-to-Green ─────────────

test('워커검수루프: [ID]별 Red-to-Green 정상 → 종료 0 · WAL 반입 완료', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST());
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r, null, 1));
  assert.equal(fs.readFileSync(path.join(repo, 'lib/sum.mjs'), 'utf8'), FIX_SUM);
  assert.ok(fs.existsSync(path.join(repo, 'tests/sum-f1.test.mjs')));
  const r2g = r.log.find((l) => l.step === 'red_to_green');
  assert.deepEqual(r2g.results.map((x) => [x.id, x.ok, x.redCase]), [['F1', true, 'two-plus-three']]);
  assert.equal(fs.existsSync(path.join(repo, '.tmp/워커검수루프', `wal-${r.runId}`)), false);
});

test('워커검수루프: 구문 오류 가짜 Red → 종료 17', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', `${R2G_TEST()}\nconst = ;\n`);
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc });
  assert.equal(r.code, EXIT.R2G);
  assert.equal(r.detail.results[0].why, 'red_load_error');
  assert.equal(fs.readFileSync(path.join(repo, 'lib/sum.mjs'), 'utf8').includes('a - b'), true);
});

test('워커검수루프: Green에 [REPRO_PASS] 진단 태그가 빠지면 종료 17', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST("assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');"));
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc });
  assert.equal(r.code, EXIT.R2G);
  assert.equal(r.detail.results[0].why, 'green_missing_pass_diagnostic');
});

test('워커검수루프: 단언 메시지에 [REPRO:ID:caseKey]가 없으면(다른 실패) 종료 17', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST("assert.equal(sum(2, 3), 5);\n  t.diagnostic('[REPRO_PASS:F1:two-plus-three]');"));
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc });
  assert.equal(r.code, EXIT.R2G);
  assert.equal(r.detail.results[0].why, 'red_missing_repro_tag');
});

test('워커검수루프: 수정 전 모듈에 없던 새 심볼을 부르는 위장 시험은 종료 17', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', `${FIX_SUM}export function sumFixed(a, b) { return a + b; }\n`);
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST().replace('import { sum }', 'import { sumFixed as sum }'));
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc });
  assert.equal(r.code, EXIT.R2G);
  assert.equal(r.detail.results[0].why, 'new_symbol_disguise');
});

test('워커검수루프: 최상위 test("[ID] …")가 없으면 종료 17', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST().replace("test('[F1] sum은 더한다', (t) => {", "test('묶음', async (o) => { await o.test('[F1] sum은 더한다', (t) => {").replace(/\}\);\n$/, '}); });\n'));
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc });
  assert.equal(r.code, EXIT.R2G);
  assert.equal(r.detail.results[0].why, 'no_top_level_test');
});

test('verifyRedToGreenForFindings: 신규 심볼 신설 지적은 부재 단언 템플릿으로 Red를 허용한다', () => {
  const pre = tmp('synk-r2g-pre');
  const post = tmp('synk-r2g-post');
  write(pre, 'lib/util.mjs', 'export const a = 1;\n');
  write(post, 'lib/util.mjs', 'export const a = 1;\nexport function clamp(x) { return Math.max(0, x); }\n');
  const t = `import test from 'node:test';
import assert from 'node:assert/strict';
test('[N2] clamp 신설', async (t) => {
  const mod = await import('../lib/util.mjs');
  assert.equal(typeof mod.clamp, 'function', '[REPRO:N2:exists]');
  assert.equal(mod.clamp(-3), 0, '[REPRO:N2:negative]');
  t.diagnostic('[REPRO_PASS:N2:exists]');
  t.diagnostic('[REPRO_PASS:N2:negative]');
});
`;
  write(pre, 'tests/n2.test.mjs', t);
  write(post, 'tests/n2.test.mjs', t);
  const run = (allowedNewSymbols) => loop.verifyRedToGreenForFindings({
    findings: [{ id: 'N2', severity: 'P0', status: 'open', newSymbol: true, newSymbolReason: 'clamp 신설', allowedNewSymbols, caseKeys: ['exists', 'negative'], testFiles: ['tests/n2.test.mjs'] }],
    preFixDir: pre, postFixDir: post,
  });
  const v = run(['lib/util.mjs#clamp']);
  assert.equal(v.code, EXIT.PASS, JSON.stringify(v.results));
  assert.equal(v.results[0].redCase, 'exists');
  assert.equal(run(['other']).results[0].why, 'new_symbol_disguise');
  // GA13 · GA38: 직접 호출에서도 근거(newSymbolReason)가 없으면 허용 목록이 맞아도 신규 심볼 예외를 주지 않는다
  const noReason = loop.verifyRedToGreenForFindings({ findings: [{ id: 'N2', severity: 'P0', newSymbol: true, allowedNewSymbols: ['lib/util.mjs#clamp'], caseKeys: ['exists'], testFiles: ['tests/n2.test.mjs'] }], preFixDir: pre, postFixDir: post, __runTest: () => { throw new Error('돌면 안 된다'); } });
  assert.equal(noReason.results[0].why, 'new_symbol_disguise');
});

// ───────────── 시험 약화 · 범위 · 비대화 · 워커 실패 · 미수렴 ─────────────

test('워커검수루프: 기존 시험에 skip을 붙이거나 단언을 줄이면 종료 14', async () => {
  for (const [mutate, why] of [
    [(s) => s.replace("test('기존 시험'", "test.skip('기존 시험'"), 'skip_or_todo_added'],
    [(s) => s.replace('  assert.ok(true);\n', ''), 'fewer_assertions'],
    // GC31: 단언 수는 그대로 두고 실제 검증을 상수 참 단언으로 바꿔치기
    [(s) => s.replace('assert.equal(1 + 1, 2);', 'assert.ok(true);'), 'trivial_assertion_added'],
    [(s) => s.replace('assert.equal(1 + 1, 2);', 'assert.equal(2, 2);'), 'trivial_assertion_added'],
    // GC31: 기존 시험 제목 삭제·변경
    [(s) => s.replace("test('기존 시험'", "test('바뀐 이름'"), 'test_title_removed_or_renamed'],
  ]) {
    const repo = makeRepo();
    const r = await loop.runWorkerReviewLoop({
      ...baseOpts(repo),
      runWorker: async ({ workDir }) => { const p = path.join(workDir, 'tests/old.test.mjs'); fs.writeFileSync(p, mutate(fs.readFileSync(p, 'utf8'))); return { ok: true }; },
      runReview: async () => ({ findings: [] }),
    });
    assert.equal(r.code, EXIT.WEAKENED, JSON.stringify(r));
    assert.ok(r.detail.problems.some((p) => p.why === why), `${why}: ${JSON.stringify(r.detail.problems)}`);
  }
  const repo = makeRepo();
  const r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo),
    runWorker: async ({ workDir }) => { fs.rmSync(path.join(workDir, 'tests/old.test.mjs')); return { ok: true }; },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r.code, EXIT.WEAKENED);
  assert.ok(fs.existsSync(path.join(repo, 'tests/old.test.mjs')));
});

test('워커검수루프: 허용 경로 이탈 13 · 비대화 15 · 워커 실패 18 · 미수렴 12', async () => {
  let repo = makeRepo();
  write(repo, 'other/x.js', '1');
  let r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo, { contextPaths: ['other'] }),
    runWorker: async ({ workDir }) => { write(workDir, 'other/x.js', '2'); return { ok: true }; },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r.code, EXIT.SCOPE);
  assert.equal(fs.readFileSync(path.join(repo, 'other/x.js'), 'utf8'), '1');

  repo = makeRepo();
  r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo, { maxPatchLines: 50 }),
    runWorker: async ({ workDir }) => { write(workDir, 'lib/big.mjs', Array.from({ length: 80 }, (_, i) => `export const v${i} = ${i};`).join('\n')); return { ok: true }; },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r.code, EXIT.BLOAT);

  repo = makeRepo();
  r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), runWorker: async () => ({ ok: false }), runReview: async () => ({ findings: [] }) });
  assert.equal(r.code, EXIT.WORKER);
  r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), runWorker: async () => { throw new Error('spawn ENOENT'); }, runReview: async () => ({ findings: [] }) });
  assert.equal(r.code, EXIT.WORKER);

  repo = makeRepo();
  r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo, { maxRounds: 1 }),
    runWorker: async () => ({ ok: true }),
    runReview: async () => ({ findings: [{ id: 'X', severity: 'P0', status: 'open' }] }),
  });
  assert.equal(r.code, EXIT.UNCONVERGED);
  assert.deepEqual(r.detail.counts, { P0: 1, P1: 0 });
});

// ───────────── WAL ─────────────

const sha = (s) => require('node:crypto').createHash('sha256').update(s).digest('hex');

function walFixture() {
  const repo = tmp('synk-wal');
  const src = tmp('synk-wal-src');
  write(repo, 'a.txt', 'A-old');
  write(repo, 'del.txt', 'D-old');
  write(src, 'a.txt', 'A-new');
  write(src, 'n/new.txt', 'N-new');
  const entries = [
    { rel: 'a.txt', op: 'MODIFY', baseStartHash: sha('A-old'), sourcePath: path.join(src, 'a.txt'), sourceHash: sha('A-new') },
    { rel: 'n/new.txt', op: 'CREATE', baseStartHash: null, sourcePath: path.join(src, 'n/new.txt'), sourceHash: sha('N-new') },
    { rel: 'del.txt', op: 'DELETE', baseStartHash: sha('D-old') },
  ];
  return { repo, src, entries };
}
// GA21: 없는 파일만 null — 권한 오류 같은 다른 읽기 실패는 그대로 던져 삭제 성공으로 둔갑하지 않게 한다
const read = (repo, rel) => { try { return fs.readFileSync(path.join(repo, rel), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
/** 삭제 단언: 경로가 실제로 없어야 한다(existsSync false + lstat ENOENT) */
function assertGone(repo, rel) {
  const p = path.join(repo, rel);
  assert.equal(fs.existsSync(p), false, `${rel}가 남아 있다`);
  assert.throws(() => fs.lstatSync(p), { code: 'ENOENT' });
}

test('WAL: 6단계 정상 반입(수정·신규·삭제) → 종료 0, 같은 볼륨 wal 폴더 정리', () => {
  const { repo, entries } = walFixture();
  const r = loop.commitWithWal({ repoRoot: repo, runId: 'ok1', entries });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'a.txt'), 'A-new');
  assert.equal(read(repo, 'n/new.txt'), 'N-new');
  assertGone(repo, 'del.txt');
  assert.equal(fs.existsSync(r.walDir), false);
});

test('WAL: 시작 해시가 달라진(동시 수정) 파일은 무변형 종료 5', () => {
  const { repo, entries } = walFixture();
  write(repo, 'a.txt', 'A-concurrent');
  const r = loop.commitWithWal({ repoRoot: repo, runId: 'cc1', entries });
  assert.equal(r.code, EXIT.CONFLICT);
  assert.equal(r.reason, 'isolate_hash_mismatch');
  assert.equal(read(repo, 'a.txt'), 'A-concurrent');
  assert.equal(read(repo, 'del.txt'), 'D-old');
  assertGone(repo, 'n/new.txt');
});

test('WAL: 중간 실패(신규 대상이 이미 생김)면 앞선 항목을 역순 롤백하고 외부 파일은 보존한다', () => {
  const { repo, entries } = walFixture();
  write(repo, 'n/new.txt', 'someone-else');
  const r = loop.commitWithWal({ repoRoot: repo, runId: 'mid1', entries });
  assert.equal(r.code, EXIT.CONFLICT);
  assert.equal(r.reason, 'create_conflict_exists');
  assert.equal(read(repo, 'a.txt'), 'A-old');
  assert.equal(read(repo, 'n/new.txt'), 'someone-else');
  assert.equal(read(repo, 'del.txt'), 'D-old');
  const restored = r.recovery.items.find((i) => i.rel === 'a.txt');
  assert.equal(restored.action, 'restored_original');
});

test('WAL: 외부 쓰기 핸들이 열려 있으면 재시도 뒤 무변형 종료 5 (읽기 핸들은 허용)', { skip: process.platform !== 'win32' && 'Windows 공유 모드 전용' }, () => {
  const { repo, entries } = walFixture();
  const readFd = fs.openSync(path.join(repo, 'del.txt'), 'r');
  const writeFd = fs.openSync(path.join(repo, 'a.txt'), 'r+');
  try {
    const r = loop.commitWithWal({ repoRoot: repo, runId: 'share1', entries });
    assert.equal(r.code, EXIT.CONFLICT);
    assert.equal(r.reason, 'isolate_sharing');
    assert.equal(read(repo, 'a.txt'), 'A-old');
  } finally { fs.closeSync(writeFd); }
  try {
    const r2 = loop.commitWithWal({ repoRoot: repo, runId: 'share2', entries: entries.filter((e) => e.rel !== 'n/new.txt') });
    assert.equal(r2.code, EXIT.PASS, JSON.stringify(r2));
  } finally { fs.closeSync(readFd); }
  assertGone(repo, 'del.txt');
});

test('WAL: STEP2_ISOLATED 직후 크래시 → 복구가 원본 백업을 되살린다(종료 0)', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'cr1', entries, __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: 'SIMULATED_CRASH' });
  assertGone(repo, 'a.txt');
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr1' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assert.equal(read(repo, 'a.txt'), 'A-old');
});

test('WAL: NEW_INTENT 크래시 → 하드링크가 아닌 외부 같은 내용 파일은 지우지 않는다', () => {
  const { repo, entries } = walFixture();
  const only = [entries[1]];
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'cr2', entries: only, __testCrashAfter: 'NEW_INTENT:0' }), { code: 'SIMULATED_CRASH' });
  write(repo, 'n/new.txt', 'N-new'); // 같은 내용이지만 별개 파일
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr2' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(read(repo, 'n/new.txt'), 'N-new');
  assert.equal(rec.items[0].action, 'preserved_external');
});

test('WAL: 반입 직후(STEP3_LINKED) 미편집이면 원본으로 롤백한다', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'cr3', entries, __testCrashAfter: 'NEW_LINKED:1' }), { code: 'SIMULATED_CRASH' });
  assert.equal(read(repo, 'a.txt'), 'A-new');
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr3' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assert.equal(read(repo, 'a.txt'), 'A-old');
  assertGone(repo, 'n/new.txt');
});

test('WAL: 반입 직후 사용자 후속 편집·후속 삭제는 100% 보존하고 종료 5', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'cr4', entries, __testCrashAfter: 'STEP3_DELETED:2' }), { code: 'SIMULATED_CRASH' });
  // 사용자: a.txt를 다른 이름 저장 후 바꿔치기(파일 ID 변경)로 편집, n/new.txt는 삭제
  fs.writeFileSync(path.join(repo, 'a.tmp'), 'A-user-edit');
  fs.renameSync(path.join(repo, 'a.tmp'), path.join(repo, 'a.txt'));
  fs.rmSync(path.join(repo, 'n/new.txt'));
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr4' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(read(repo, 'a.txt'), 'A-user-edit');
  assertGone(repo, 'n/new.txt');
  assert.equal(read(repo, 'del.txt'), 'D-old'); // 반입이 지운 파일은 되살린다
  const actions = Object.fromEntries(rec.items.map((i) => [i.rel, i.action]));
  assert.deepEqual(actions, { 'a.txt': 'preserved_user_edit', 'n/new.txt': 'preserved_user_delete', 'del.txt': 'restored_original' });
  // 다시 돌려도 같은 결과(멱등)
  const again = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr4' });
  assert.equal(read(repo, 'a.txt'), 'A-user-edit');
  assert.equal(again.code, EXIT.CONFLICT);
});

test('WAL: 제자리 편집(같은 파일 ID, 해시 변경)도 사용자 편집으로 보존한다', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'cr5', entries: [entries[0]], __testCrashAfter: 'STEP3_LINKED:0' }), { code: 'SIMULATED_CRASH' });
  fs.appendFileSync(path.join(repo, 'a.txt'), '+user');
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr5' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(read(repo, 'a.txt'), 'A-new+user');
});

test('워커검수루프: 반입 직전 사용자가 원본을 고쳤으면(동시 수정) 종료 5로 보존', async () => {
  const repo = makeRepo();
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST());
  });
  // GA6·GA53: 워커 콜백 안의 원본 쓰기는 이제 워커의 직접 쓰기(13)다 — 사용자 편집은 워커 밖(반입 직전 체크포인트)에서 흉내 낸다
  const onCheckpoint = (cp) => { if (cp === 'before_wal') write(repo, 'lib/sum.mjs', '// 사용자 동시 편집\n'); };
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...sc, onCheckpoint });
  assert.equal(r.code, EXIT.CONFLICT, JSON.stringify(r));
  assert.equal(fs.readFileSync(path.join(repo, 'lib/sum.mjs'), 'utf8'), '// 사용자 동시 편집\n');
  assert.equal(fs.existsSync(path.join(repo, 'tests/sum-f1.test.mjs')), false);
});

// ───────────── 1차 교차 검수(cortex-opus-impl-20261210) 지적 회귀 시험 ─────────────

const fixWorker = async ({ workDir }) => { write(workDir, 'lib/sum.mjs', FIX_SUM); return { ok: true }; };

test('[GC19] 검수 응답의 grade·등급 필드도 P0/P1로 세고, coverage 미완결·모르는 등급은 수렴으로 보지 않는다', async () => {
  for (const f of [{ id: 'G1', grade: 'P1', status: 'open' }, { id: 'G2', 등급: 'p0' }, { id: 'G3', severity: ' P1 ' }]) {
    const repo = makeRepo();
    const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { maxRounds: 1 }), runWorker: fixWorker, runReview: async () => ({ findings: [f] }) });
    assert.equal(r.code, EXIT.UNCONVERGED, JSON.stringify(f));
    assert.equal(read(repo, 'lib/sum.mjs').includes('a - b'), true, '반입하지 않는다');
  }
  assert.equal(loop.severityOf({ grade: 'p1' }), 'P1');
  assert.equal(loop.severityOf({ 등급: 'P0' }), 'P0');

  let repo = makeRepo();
  let r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), runWorker: fixWorker, runReview: async () => ({ findings: [], coverage: { complete: false, missing: ['lib/sum.mjs'] } }) });
  assert.equal(r.code, EXIT.WORKER, JSON.stringify(r));
  assert.equal(r.reason, 'review_incomplete');
  assert.equal(read(repo, 'lib/sum.mjs').includes('a - b'), true);

  // GA64: 등급을 알 수 없는 지적은 이제 검수 응답 형식 위반(18)이다 — 0건으로도 수렴으로도 세지 않는다
  repo = makeRepo();
  r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { maxRounds: 1 }), runWorker: fixWorker, runReview: async () => ({ findings: [{ id: 'U1', severity: 'high' }] }) });
  assert.deepEqual([r.code, r.reason], [EXIT.WORKER, 'review_bad_finding']);
  assert.equal(read(repo, 'lib/sum.mjs').includes('a - b'), true);

  // 정상: 완결 검수 + P2만 → 반입
  repo = makeRepo();
  r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), runWorker: fixWorker, runReview: async () => ({ findings: [{ id: 'L1', grade: 'P2' }], coverage: { complete: true } }) });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'lib/sum.mjs'), FIX_SUM);
});

test('[GC21] 검수 명령·시험이 사본에 남긴 부산물은 반입하지 않는다(경계 검사를 통과한 확정본만 반입)', async () => {
  const repo = makeRepo();
  const r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo),
    runWorker: fixWorker,
    runReview: async ({ workDir }) => {
      write(workDir, 'review-out/report.json', '{"by":"review"}'); // 대상 범위 밖 부산물(GA61: 범위 안 생성은 아래처럼 막힌다)
      return { findings: [] };
    },
  });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.deepEqual(r.imported, ['lib/sum.mjs']);
  assert.equal(read(repo, 'lib/sum.mjs'), FIX_SUM);
  assertGone(repo, 'review-out/report.json');
  assert.ok(r.log.some((l) => l.step === 'byproducts_discarded'));
  // GE12: 검수가 확정본의 대상 파일을 고치면 검수한 바이트와 반입 바이트가 달라진다 — 반입 거부(13)
  const repo2 = makeRepo();
  const r2 = await loop.runWorkerReviewLoop({
    ...baseOpts(repo2), runWorker: fixWorker,
    runReview: async ({ workDir }) => { fs.appendFileSync(path.join(workDir, 'lib/sum.mjs'), '// 검수가 덧붙임\n'); return { findings: [] }; },
  });
  assert.equal(r2.code, EXIT.SCOPE, JSON.stringify(r2));
  assert.equal(r2.reason, 'targets_modified_after_freeze');
  assert.equal(read(repo2, 'lib/sum.mjs').includes('a - b'), true);
});

test('[GC22] 작업 사본은 독립 git 경계 — 워커가 최상위를 물어도 원본 저장소를 얻지 못한다', async () => {
  const repo = makeRepo();
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: repo }).status, 0);
  const tops = [];
  const r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo, { keepRunDir: true }),
    runWorker: async ({ workDir, env }) => {
      for (const e of [env, cleanEnv()]) {
        const g = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: path.join(workDir, 'lib'), env: e, encoding: 'utf8' });
        tops.push(g.status === 0 ? g.stdout.trim() : `ERR ${g.stderr}`);
      }
      write(workDir, 'lib/sum.mjs', FIX_SUM);
      return { ok: true };
    },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  const real = (p) => fs.realpathSync.native(p).toLowerCase();
  for (const top of tops) {
    assert.equal(real(top), real(path.join(r.sessionDir, 'work')), top);
    assert.notEqual(real(top), real(repo));
  }
});

test('[GC23] 사본 안 심볼릭 링크·정션은 조용히 빠져 DELETE로 둔갑하지 않고 종료 13', async () => {
  const outside = tmp('synk-link-target');
  write(outside, 'x.mjs', 'export default 1;\n');
  let repo = makeRepo();
  let r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo),
    runWorker: async ({ workDir }) => { fs.symlinkSync(outside, path.join(workDir, 'lib', 'linked'), 'junction'); return { ok: true }; },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r.code, EXIT.SCOPE, JSON.stringify(r));
  assert.equal(r.reason, 'irregular_file');
  // 허용 파일을 파일 심볼릭 링크로 바꿔치기(권한이 없으면 이 부분만 건너뛴다)
  repo = makeRepo();
  let linked = true;
  r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo),
    runWorker: async ({ workDir }) => {
      const p = path.join(workDir, 'lib/sum.mjs');
      fs.rmSync(p);
      try { fs.symlinkSync(path.join(outside, 'x.mjs'), p, 'file'); } catch (e) { if (e.code !== 'EPERM') throw e; linked = false; fs.writeFileSync(p, FIX_SUM); }
      return { ok: true };
    },
    runReview: async () => ({ findings: [] }),
  });
  if (linked) {
    assert.equal(r.code, EXIT.SCOPE, JSON.stringify(r));
    assert.equal(r.reason, 'irregular_file');
    assert.equal(read(repo, 'lib/sum.mjs').includes('a - b'), true, '원본은 지워지지 않는다');
  }
});

test('[GC24] 신규 파일 링크 직후(NEW_LINKED 기록 전) 사망 — 제자리 편집본은 보존(5), 미편집이면 제거(0)', () => {
  for (const edit of [false, true]) {
    const { repo, entries } = walFixture();
    const runId = edit ? 'g24e' : 'g24';
    assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId, entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
    assert.equal(read(repo, 'n/new.txt'), 'N-new');
    if (edit) fs.appendFileSync(path.join(repo, 'n/new.txt'), '+user'); // 같은 파일 ID, 해시만 바뀜
    const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId });
    if (edit) {
      assert.equal(rec.code, EXIT.CONFLICT);
      assert.equal(rec.items[0].action, 'preserved_user_edit');
      assert.equal(read(repo, 'n/new.txt'), 'N-new+user');
    } else {
      assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
      assert.equal(rec.items[0].action, 'removed_new');
      assertGone(repo, 'n/new.txt');
    }
  }
});

test('[GC25] MODIFY 링크 직후(STEP3_LINKED 기록 전) 사망 — 내 반입본을 알아보고 원본으로 정상 롤백(0)', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'g25', entries: [entries[0]], __testCrashAfter: 'MODIFY_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  assert.equal(read(repo, 'a.txt'), 'A-new');
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'g25' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assert.equal(rec.items[0].action, 'restored_original');
  assert.equal(read(repo, 'a.txt'), 'A-old');
});

test('[GC26] 롤백이 rb-*로 옮긴 뒤 RB_ISOLATED 기록 전 사망 — 사용자 삭제로 오판하지 않고 rb-* 기준으로 복구', () => {
  for (const userEdited of [false, true]) {
    const { repo, entries } = walFixture();
    const runId = userEdited ? 'g26e' : 'g26';
    assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId, entries: [entries[0]], __testCrashAfter: 'STEP3_LINKED:0' }), { code: 'SIMULATED_CRASH' });
    if (userEdited) fs.appendFileSync(path.join(repo, 'a.txt'), '+user');
    // 롤백 시작: RB_ISOLATING 기록 → A를 rb-0으로 옮김 → (RB_ISOLATED 쓰기 전) 사망
    const walDir = path.join(repo, '.tmp', '워커검수루프', `wal-${runId}`);
    fs.appendFileSync(path.join(walDir, 'wal.jsonl'), `${JSON.stringify({ idx: 0, state: 'RB_ISOLATING' })}\n`);
    fs.renameSync(path.join(repo, 'a.txt'), path.join(walDir, 'rb-0'));
    const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId });
    if (userEdited) {
      assert.equal(rec.code, EXIT.CONFLICT);
      assert.equal(rec.items[0].action, 'preserved_user_edit');
      assert.equal(read(repo, 'a.txt'), 'A-new+user');
    } else {
      assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
      assert.equal(rec.items[0].action, 'restored_original');
      assert.equal(read(repo, 'a.txt'), 'A-old');
    }
  }
});

test('[GC30] 일반 Error 메시지에 ERR_ASSERTION·code 줄을 적어도 Red로 인정하지 않는다(TAP 진단 키만 본다)', () => {
  const pre = tmp('synk-r2g-fake-pre');
  const post = tmp('synk-r2g-fake-post');
  write(pre, 'lib/v.mjs', 'export const v = 1;\n');
  write(post, 'lib/v.mjs', 'export const v = 2;\n');
  const t = `import test from 'node:test';
import { v } from '../lib/v.mjs';
test('[F9] 위장', (t) => {
  if (v !== 2) throw new Error("ERR_ASSERTION [REPRO:F9:k]\\ncode: 'ERR_ASSERTION'\\nname: 'AssertionError'");
  t.diagnostic('[REPRO_PASS:F9:k]');
});
`;
  write(pre, 'tests/f9.test.mjs', t);
  write(post, 'tests/f9.test.mjs', t);
  const v = loop.verifyRedToGreenForFindings({ findings: [{ id: 'F9', grade: 'P1', caseKeys: ['k'], testFiles: ['tests/f9.test.mjs'] }], preFixDir: pre, postFixDir: post });
  assert.equal(v.code, EXIT.R2G);
  assert.equal(v.results[0].why, 'red_not_assertion');
  assert.equal(v.results[0].code, 'ERR_TEST_FAILURE');

  const diag = loop.parseTapDiagnostic([
    'not ok 1 - [F1] x', '  ---', '  error: |-', "    code: 'ERR_ASSERTION'", "    name: 'AssertionError'", "  code: 'ERR_TEST_FAILURE'", '  ...',
  ].join('\n'));
  assert.equal(diag.code, 'ERR_TEST_FAILURE');
  assert.equal(loop.isAssertionFailure(diag), false);
  assert.equal(loop.isAssertionFailure(loop.parseTapDiagnostic(['  ---', '  error: |-', '    [REPRO:F1:k]', "  code: 'ERR_ASSERTION'", "  name: 'AssertionError'", '  ...'].join('\n'))), true);
});

test('[GC32] 변경 줄 수는 순서를 지키는 줄 diff로 센다 — 블록 순서만 바꿔도 옮긴 줄만큼 합산', async () => {
  const A = Array.from({ length: 30 }, (_, i) => `export const a${i} = ${i};`).join('\n');
  const B = Array.from({ length: 30 }, (_, i) => `export const b${i} = ${i};`).join('\n');
  assert.equal(loop.lineDelta(`${A}\n${B}\n`, `${B}\n${A}\n`), 60);
  assert.equal(loop.lineDelta('x\ny\n', 'x\ny\n'), 0);
  assert.equal(loop.lineDelta('', 'a\nb\n'), 2);
  assert.equal(loop.lineDelta('a\nb\nc\n', 'a\nB\nc\n'), 2);

  const repo = makeRepo();
  write(repo, 'lib/blocks.mjs', `${A}\n${B}\n`);
  const r = await loop.runWorkerReviewLoop({
    ...baseOpts(repo, { maxPatchLines: 50 }),
    runWorker: async ({ workDir }) => { write(workDir, 'lib/blocks.mjs', `${B}\n${A}\n`); return { ok: true }; },
    runReview: async () => ({ findings: [] }),
  });
  assert.equal(r.code, EXIT.BLOAT, JSON.stringify(r));
  assert.equal(r.detail.lines, 60);
});

test('[GC35] 한글 식별자 export도 기존 심볼로 인정하고, 더 긴 이름의 일부는 인정하지 않는다', () => {
  const pre = tmp('synk-hangul');
  write(pre, 'lib/r.cjs', 'function 읽기() { return 1; }\nmodule.exports = { 읽기 };\n');
  write(pre, 'lib/s.cjs', 'module.exports = { 읽기전용: 1 };\n');
  write(pre, 'lib/t.mjs', 'export function 쓰기() {}\nexport const 값 = 1;\n');
  assert.deepEqual(loop.newSymbolImports("const { 읽기 } = require('../lib/r.cjs');\n", 'tests/r.test.cjs', pre), []);
  assert.deepEqual(loop.newSymbolImports("import { 쓰기, 값 } from '../lib/t.mjs';\n", 'tests/t.test.mjs', pre), []);
  assert.deepEqual(loop.newSymbolImports("const { 쓰기 } = require('../lib/r.cjs');\n", 'tests/r.test.cjs', pre).map((x) => x.name), ['쓰기']);
  assert.deepEqual(loop.newSymbolImports("const { 읽기 } = require('../lib/s.cjs');\n", 'tests/s.test.cjs', pre).map((x) => x.name), ['읽기']);
});

test('[GC36·C8] Red-to-Green도 워커와 같은 읽기 전용 nm 환경으로 돌고, 픽스처 JSON은 node --test에 넘기지 않는다', async () => {
  const repo = makeRepo();
  const nm = tmp('synk-loop-nm');
  write(nm, 'only-in-snapshot/package.json', JSON.stringify({ name: 'only-in-snapshot', main: 'index.js' }));
  write(nm, 'only-in-snapshot/index.js', 'module.exports = 5;\n');
  const testSrc = `import test from 'node:test';
import assert from 'node:assert/strict';
import five from 'only-in-snapshot';
import { sum } from '../lib/sum.mjs';

test('[F1] sum은 더한다', (t) => {
  assert.equal(sum(2, 3), five, '[REPRO:F1:two-plus-three]');
  t.diagnostic('[REPRO_PASS:F1:two-plus-three]');
});
`;
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', FIX_SUM);
    write(w, 'tests/sum-f1.test.mjs', testSrc);
    write(w, 'tests/fixtures/data.json', '{"x":1}\n');
  });
  const prev = process.env.SYNK_LOOP_READONLY_NM;
  delete process.env.SYNK_LOOP_READONLY_NM;
  try {
    const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { readonlyNm: nm, testPaths: [...TEST_PATHS, 'tests/fixtures'] }), ...sc });
    assert.equal(r.code, EXIT.PASS, JSON.stringify(r.detail || r.log, null, 1));
    assert.ok(r.imported.includes('tests/fixtures/data.json'));
  } finally { if (prev !== undefined) process.env.SYNK_LOOP_READONLY_NM = prev; }
  assert.equal(loop.isRunnableTest('tests/fixtures/data.json', ['tests/fixtures']), false);
  assert.equal(loop.isRunnableTest('tests/a.test.mjs', []), true);
  assert.equal(loop.isRunnableTest('tests/helper.mjs', ['tests/helper.mjs']), true);
});

test('[C8] full 단계는 지정된 시험 경로의 기존 시험까지 돌려 수정이 깬 시험을 잡는다', async () => {
  const repo = makeRepo();
  write(repo, 'tests/arity.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { sum } from '../lib/sum.mjs';\ntest('sum은 인자 둘', () => {\n  assert.equal(sum.length, 2);\n});\n");
  const sc = scenario((w) => {
    write(w, 'lib/sum.mjs', 'export function sum(...xs) {\n  return xs.reduce((a, b) => a + b, 0);\n}\n');
    write(w, 'tests/sum-f1.test.mjs', R2G_TEST());
  });
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { testPaths: [...TEST_PATHS, 'tests/arity.test.mjs'] }), ...sc });
  assert.equal(r.code, EXIT.R2G, JSON.stringify(r));
  assert.equal(r.detail.results[0].why, 'full_suite_failed');
  assert.equal(read(repo, 'lib/sum.mjs').includes('a - b'), true);
});

function aclOf(p) {
  const ps = [
    '$a = Get-Acl -LiteralPath $env:SYNK_ACL_PATH',
    '$r = @($a.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object { [pscustomobject]@{ sid = $_.IdentityReference.Value; rights = [string]$_.FileSystemRights; type = [string]$_.AccessControlType; inherited = $_.IsInherited } })',
    '[pscustomobject]@{ protected = $a.AreAccessRulesProtected; rules = $r } | ConvertTo-Json -Depth 4 -Compress',
  ].join('; ');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', env: { ...process.env, SYNK_ACL_PATH: p } });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  return { protected: j.protected, rules: [].concat(j.rules || []).map((x) => `${x.type}:${x.sid}:${x.rights}:${x.inherited ? 'I' : 'E'}`).sort() };
}

test('[GA22·GC27·GC28] WAL 반입은 원본의 상속 상태·명시 ACE를 그대로 승계하고, 신규 파일은 목적지 폴더 상속을 받는다', { skip: process.platform !== 'win32' && 'Windows DACL 전용' }, () => {
  const repo = tmp('synk-wal-acl');
  const src = tmp('synk-wal-acl-src');
  write(repo, 'inh.txt', 'I-old');
  write(repo, 'prot.txt', 'P-old');
  write(repo, 'd/plain.txt', 'plain');
  write(src, 'inh.txt', 'I-new');
  write(src, 'prot.txt', 'P-new');
  write(src, 'd/new.txt', 'N-new');
  const icacls = (...a) => { const r = spawnSync('icacls', a, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  // inh.txt: 부모 상속 유지 + Everyone 읽기 명시 ACE
  icacls(path.join(repo, 'inh.txt'), '/grant', '*S-1-1-0:(R)');
  // prot.txt: 상속을 끊고(복사) Everyone 읽기 명시 ACE
  icacls(path.join(repo, 'prot.txt'), '/inheritance:d');
  icacls(path.join(repo, 'prot.txt'), '/grant', '*S-1-1-0:(R)');
  const beforeInh = aclOf(path.join(repo, 'inh.txt'));
  const beforeProt = aclOf(path.join(repo, 'prot.txt'));
  assert.equal(beforeInh.protected, false);
  assert.ok(beforeInh.rules.some((x) => x.endsWith(':I')), '상속 ACE가 있어야 한다');
  assert.equal(beforeProt.protected, true);

  const r = loop.commitWithWal({
    repoRoot: repo, runId: 'acl1',
    entries: [
      { rel: 'inh.txt', op: 'MODIFY', baseStartHash: sha('I-old'), sourcePath: path.join(src, 'inh.txt') },
      { rel: 'prot.txt', op: 'MODIFY', baseStartHash: sha('P-old'), sourcePath: path.join(src, 'prot.txt') },
      { rel: 'd/new.txt', op: 'CREATE', baseStartHash: null, sourcePath: path.join(src, 'd/new.txt') },
    ].map((e) => ({ ...e, sourceHash: sha(fs.readFileSync(e.sourcePath)) })),
  });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'inh.txt'), 'I-new');
  assert.equal(read(repo, 'prot.txt'), 'P-new');
  assert.deepEqual(aclOf(path.join(repo, 'inh.txt')), beforeInh, '상속 상태 + 명시 ACE 그대로');
  assert.deepEqual(aclOf(path.join(repo, 'prot.txt')), beforeProt, '보호 상태 + ACE 그대로');
  const created = aclOf(path.join(repo, 'd/new.txt'));
  assert.equal(created.protected, false);
  assert.deepEqual(created, aclOf(path.join(repo, 'd/plain.txt')), '같은 폴더에 평범하게 만든 파일과 같은 상속 DACL');
});

// ───────────── 2차 교차 검수(cortex-opus-impl-v2-20261210) 지적 회귀 시험 ─────────────

const loopRun = (repo, runWorker, runReview = async () => ({ findings: [] }), extra = {}) => loop.runWorkerReviewLoop({ ...baseOpts(repo, extra), runWorker, runReview });
const editOld = (fn) => async ({ workDir }) => { const p = path.join(workDir, 'tests/old.test.mjs'); fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8'))); return { ok: true }; };

test('[GE1·GE2·GE10·GE13·GE14·GE15·GE16·E2] 원본 직접 쓰기·링크 상위 폴더·runId·전체 시험·누적 기준선·주석 약화·지적 형식', async () => {
  let repo = makeRepo();
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: repo }).status, 0);
  let r = await loopRun(repo, async () => { write(repo, 'other/bypass.txt', 'x'); return { ok: true }; });
  assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'original_repo_modified']);

  repo = makeRepo();
  fs.symlinkSync(tmp('synk-ge2-out'), path.join(repo, 'lib', 'shared'), 'junction');
  r = await loopRun(repo, fixWorker, undefined, { allowedPaths: ['lib/shared/a.mjs'] });
  assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'linked_ancestor']);

  r = await loop.runWorkerReviewLoop({ ...baseOpts(makeRepo()), runId: '../x/y', runWorker: fixWorker, runReview: async () => ({ findings: [] }) });
  assert.deepEqual([r.code, r.reason], [EXIT.ARG, 'bad_run_id']);

  // 1회차 빈 지적이어도 지정된 시험 경로를 돌린다
  r = await loopRun(makeRepo(), editOld((x) => x.replace('assert.equal(1 + 1, 2);', 'assert.equal(1 + 1, 3);')));
  assert.deepEqual([r.code, r.reason], [EXIT.R2G, 'full_suite_failed']);

  // 2회차에 추가되어 통과한 시험을 3회차에 지우면 약화(14)
  let n = 0;
  r = await loopRun(makeRepo(), async ({ workDir, round }) => {
    if (round === 2) write(workDir, 'tests/sum-f1.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('추가', () => {\n  assert.equal(1, 1 + 0);\n});\n");
    if (round === 3) fs.rmSync(path.join(workDir, 'tests/sum-f1.test.mjs'));
    return { ok: true };
  }, async () => ({ findings: (n += 1) < 3 ? [{ id: 'Q', severity: 'P1', kind: 'doc' }] : [] }));
  assert.equal(r.code, EXIT.WEAKENED, JSON.stringify(r));

  for (const [mutate, why] of [
    [(x) => x.replace('  assert.equal(1 + 1, 2);', '  // assert.equal(1 + 1, 2);'), 'fewer_assertions'],
    [(x) => x.replace("test('기존 시험', () => {", "test('기존 시험', { only: true }, () => {"), 'skip_or_todo_added'],
  ]) {
    r = await loopRun(makeRepo(), editOld(mutate));
    assert.equal(r.code, EXIT.WEAKENED, why);
    assert.ok(r.detail.problems.some((p) => p.why === why), why);
  }

  r = await loopRun(makeRepo(), fixWorker, async () => ({ findings: [null] }));
  assert.deepEqual([r.code, r.reason], [EXIT.WORKER, 'review_bad_finding']);
  r = await loopRun(makeRepo(), fixWorker, async () => ({ findings: [{ id: 'U', grade: 'P0', 상태: '미해결' }] }), { maxRounds: 1 });
  assert.equal(r.code, EXIT.UNCONVERGED);
});

test('[GE3·GE8·GE9·GE11·GE18] WAL 재사용 거부·잠금·저장소 대조·링크 직전 사망 뒤 사용자 삭제 보존·시험 경로 범위', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'e3', entries: [entries[0]], __testCrashAfter: 'MODIFY_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  assert.equal(loop.commitWithWal({ repoRoot: repo, runId: 'e3', entries: [entries[0]] }).reason, 'wal_exists');
  const lock = path.join(repo, '.tmp/워커검수루프/wal-e3/wal.lock');
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  assert.equal(loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'e3' }).note, 'wal_locked');
  fs.rmSync(lock);
  assert.equal(loop.recoverOrRollbackWal({ repoRoot: tmp('synk-other'), walDir: path.join(repo, '.tmp/워커검수루프/wal-e3') }).note, 'manifest_repo_mismatch');
  fs.rmSync(path.join(repo, 'a.txt')); // 사용자가 보이는 반입본을 지웠다
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'e3' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(rec.items[0].action, 'preserved_possible_user_delete');
  assertGone(repo, 'a.txt');

  const v = loop.verifyRedToGreenForFindings({ findings: [{ id: 'T', severity: 'P1', caseKeys: ['k'], testFiles: ['../evil.test.mjs'] }], preFixDir: repo, postFixDir: repo });
  assert.equal(v.results[0].why, 'test_files_out_of_scope');
});

// ───────────── Part B(GA6·GA7·GA13·GA15·GA25·GA53~GA66) 회귀 시험 ─────────────

/** 워커 콜백 밖(별도 자식 프로세스)에서 원본 파일을 쓴다 — 외부 편집기·외부 셸 워커를 흉내 낸다. */
function childWrite(file, content) {
  const r = spawnSync(process.execPath, ['-e', "require('fs').writeFileSync(process.env.SYNK_T_FILE, process.env.SYNK_T_BODY)"], { env: cleanEnv({ SYNK_T_FILE: file, SYNK_T_BODY: content }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
function outsideWriter() {
  const cp = require('node:child_process').spawn(process.execPath, ['-e', "process.stdin.setEncoding('utf8').on('data', (d) => { const [f, b] = JSON.parse(d); require('fs').writeFileSync(f, b); process.stdout.write('ok'); })"], { env: cleanEnv() });
  return { write: (f, b) => new Promise((res) => { cp.stdout.once('data', res); cp.stdin.write(JSON.stringify([f, b])); }), close: () => cp.kill() };
}

test('[GA6·GA53] 원본 직접 쓰기: 인프로세스 쓰기는 쓰기 전에 막고, 자식 프로세스의 허용·시험 범위 쓰기는 지문으로 잡고, 범위 밖 사용자 문서 편집은 통과', async () => {
  // GC1 ①: 워커의 자식 Node(루프가 준 환경)는 범위 밖 원본 문서도 쓰기 전에 EACCES로 막힌다
  let repo = makeRepo();
  write(repo, 'docs/user.md', 'v1');
  let child;
  let r = await loopRun(repo, async ({ workDir, env }) => {
    child = spawnSync(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(path.join(repo, 'docs/user.md'))}, 'worker')`], { cwd: workDir, env, encoding: 'utf8' });
    return { ok: true };
  });
  assert.notEqual(child.status, 0);
  assert.match(child.stderr, /EACCES/);
  assert.equal(read(repo, 'docs/user.md'), 'v1');
  // GA1 · GB2: 워커 콜백 안 자식(가드를 거치지 않는 셸 · Node)이 원본을 쓰면 범위 밖 문서 · 성역이라도 막는다
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: repo }).status, 0);
  write(repo, 'AGENTS.md', 'rule');
  // A4 · A5 · GA28: Windows · POSIX 모두 — 워커가 띄운 셸 자식과 비셸 네이티브 자식(cmd.exe. 포함)은 원본 문서 · 성역을 쓰지 못한다(격리 수단이 없으면 시작 전에 거부)
  const tryStatus = (fn) => { try { return fn().status; } catch (e) { return e.code; } };
  const win = process.platform === 'win32';
  for (const kind of ['shell', 'native', 'native-dot']) {
    const st = [];
    r = await loopRun(repo, async ({ workDir, env }) => {
      for (const rel of ['docs/user.md', 'AGENTS.md']) {
        const p = path.join(repo, rel);
        if (kind === 'shell') st.push(tryStatus(() => spawnSync(`echo shell> "${p}"`, { shell: true, cwd: workDir, env })));
        else if (win) st.push(tryStatus(() => spawnSync(kind === 'native' ? 'cmd.exe' : 'cmd.exe.', ['/d', '/c', `echo native> "${p}"`], { cwd: workDir, env, windowsVerbatimArguments: true })));
        else st.push(tryStatus(() => spawnSync(kind === 'native' ? '/bin/sh' : 'sh', ['-c', 'echo native > "$1"', 'sh', p], { cwd: workDir, env })));
      }
      write(workDir, 'lib/sum.mjs', FIX_SUM);
      return { ok: true };
    });
    assert.ok(st.every((x) => x !== 0), `${kind}: ${JSON.stringify(st)}`);
    assert.deepEqual([r.code, read(repo, 'docs/user.md'), read(repo, 'AGENTS.md')], [EXIT.PASS, 'v1', 'rule'], `${kind}: ${JSON.stringify(r)}`);
    write(repo, 'lib/sum.mjs', read(makeRepo(), 'lib/sum.mjs'));
  }
  write(repo, 'AGENTS.md', 'rule');
  r = await loopRun(repo, async () => { childWrite(path.join(repo, 'AGENTS.md'), 'changed'); return { ok: true }; });
  assert.deepEqual([r.code, r.reason, read(repo, 'AGENTS.md')], [EXIT.WORKER, 'worker_threw', 'rule']);
  // GA28: 독립 사용자 동시 편집 — 워커 콜백이 도는 동안, 시험 하네스가 가드 밖에서 미리 띄운 별도 프로세스가 사용자 문서를 저장한다
  const sig = tmp('synk-ga28-sig');
  const editor = require('node:child_process').spawn(process.execPath, ['-e', `const fs = require('fs'), p = require('path');
const t = setInterval(() => { if (!fs.existsSync(p.join(process.env.SIG, 'go'))) return; clearInterval(t); fs.writeFileSync(process.env.DOC, 'v2-user'); fs.writeFileSync(p.join(process.env.SIG, 'done'), ''); }, 20);
setTimeout(() => process.exit(3), 60000);`], { env: cleanEnv({ SIG: sig, DOC: path.join(repo, 'docs/user.md') }), stdio: 'ignore' });
  try {
    r = await loopRun(repo, async ({ workDir }) => {
      fs.writeFileSync(path.join(sig, 'go'), '');
      for (let i = 0; i < 1000 && !fs.existsSync(path.join(sig, 'done')); i++) await new Promise((res) => setTimeout(res, 20));
      write(workDir, 'lib/sum.mjs', FIX_SUM);
      return { ok: fs.existsSync(path.join(sig, 'done')) };
    });
  } finally { editor.kill(); }
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.deepEqual(r.log.find((l) => l.step === 'outside_changes_notice').files, ['docs/user.md']);
  assert.equal(read(repo, 'docs/user.md'), 'v2-user');
  assert.equal(read(repo, 'lib/sum.mjs'), FIX_SUM);

  // GA53: 외부 셸 워커가 사본 대신 원본의 허용 파일을 고치면 no_changes로 빠지지 않고 13
  const ext = outsideWriter();
  try {
  repo = makeRepo();
  r = await loopRun(repo, async () => { await ext.write(path.join(repo, 'lib/sum.mjs'), 'x'); return { ok: true }; });
  assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'original_repo_modified']);
  assert.deepEqual(r.detail.files, ['lib/sum.mjs']);
  // 시험 단계 자식이 원본 시험 경로를 고쳐도 같다
  repo = makeRepo();
  r = await loopRun(repo, async () => ({ ok: true }), async () => { await ext.write(path.join(repo, 'tests/old.test.mjs'), 'x'); return { findings: [] }; });
  assert.deepEqual([r.code, r.reason, r.detail.stage], [EXIT.SCOPE, 'original_repo_modified', 'review']);
  } finally { ext.close(); }

  // 인프로세스: 허용 경로·범위 밖 경로·삼킨 오류·fs.promises 모두 원본을 더럽히지 않고 13
  for (const [label, worker, rel] of [
    ['allowed', async () => { write(repo, 'lib/sum.mjs', 'x'); return { ok: true }; }, 'lib/sum.mjs'],
    ['other', async () => { write(repo, 'other/bypass.txt', 'x'); return { ok: true }; }, 'other/bypass.txt'],
    ['swallowed', async () => { try { fs.writeFileSync(path.join(repo, 'swallow.txt'), 'x'); } catch { /* 삼킴 */ } return { ok: true }; }, 'swallow.txt'],
    ['promises', async () => { await fs.promises.writeFile(path.join(repo, 'p.txt'), 'x').catch(() => {}); return { ok: true }; }, 'p.txt'],
  ]) {
    repo = makeRepo();
    r = await loopRun(repo, worker);
    assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'original_repo_modified'], label);
    if (rel === 'lib/sum.mjs') assert.equal(read(repo, rel).includes('a - b'), true, label);
    else assertGone(repo, rel);
  }
  // 감시 문맥 밖의 쓰기는 그대로 된다
  write(repo, 'after.txt', 'ok');
  assert.equal(read(repo, 'after.txt'), 'ok');
});

test('[GA7] removeOwnLink 고정 격리 경로 q-<idx> — 격리 직후 사망해도 내 반입본은 지우고, 사용자 파일은 제자리로 되살린다', () => {
  for (const userFile of [false, true]) {
    const { repo, entries } = walFixture();
    const runId = userFile ? 'ga7u' : 'ga7';
    assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId, entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
    const walDir = path.join(repo, '.tmp', '워커검수루프', `wal-${runId}`);
    fs.appendFileSync(path.join(walDir, 'wal.jsonl'), `${JSON.stringify({ idx: 0, state: 'Q_ISOLATING', from: 'NEW_INTENT' })}\n`);
    if (userFile) {
      // 사용자 원자 교체본이 q-0으로 격리된 직후 사망
      fs.rmSync(path.join(repo, 'n/new.txt'));
      fs.writeFileSync(path.join(walDir, 'q-0'), 'U-user');
    } else {
      fs.renameSync(path.join(repo, 'n/new.txt'), path.join(walDir, 'q-0'));
    }
    const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId });
    if (userFile) {
      assert.equal(rec.code, EXIT.CONFLICT);
      assert.equal(read(repo, 'n/new.txt'), 'U-user');
    } else {
      assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
      assert.equal(rec.items[0].action, 'removed_new');
      assertGone(repo, 'n/new.txt');
    }
    assert.equal(fs.existsSync(path.join(walDir, 'q-0')), false);
  }
  // Q_ISOLATING 기록만 있고 아직 옮기기 전 사망 → 원래 단계로 판정(내 반입본 제거)
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'ga7q', entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  fs.appendFileSync(path.join(repo, '.tmp/워커검수루프/wal-ga7q/wal.jsonl'), `${JSON.stringify({ idx: 0, state: 'Q_ISOLATING', from: 'NEW_INTENT' })}\n`);
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga7q' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assertGone(repo, 'n/new.txt');
});

test('[GA13·GA25·GA63] 시험 약화: false 옵션은 통과, 문자열 키 skip/only는 차단, 케이스별 단언 감소는 총합이 같아도 차단', () => {
  const base = tmp('synk-weak-base');
  const BASE = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nconst f = (x) => x;\ntest('가', () => {\n  assert.equal(f(1), 1);\n  assert.equal(f(2), 2);\n});\ntest('나', () => {\n  assert.equal(f(3), 3);\n});\n";
  write(base, 'tests/w.test.mjs', BASE);
  const check = (src) => { const w = tmp('synk-weak-work'); write(w, 'tests/w.test.mjs', src); return loop.analyzeTestWeakening(base, w, ['tests/w.test.mjs']).map((p) => p.why); };
  for (const opt of ['{ only: false }', '{ skip: false }', '{ todo: false }', "{ 'skip': false }"]) {
    assert.deepEqual(check(BASE.replace("test('가', () => {", `test('가', ${opt}, () => {`)), [], opt);
  }
  for (const opt of ["{'skip': true}", '{"only": true}', "{ 'todo': 'later' }"]) {
    assert.ok(check(BASE.replace("test('가', () => {", `test('가', ${opt}, () => {`)).includes('skip_or_todo_added'), opt);
  }
  assert.ok(check(BASE.replace("test('나', () => {", "test['only']('나', () => {")).includes('skip_or_todo_added'));
  // 단언 하나를 '가'에서 '나'로 옮겨 파일 총합을 맞춰도 '가'의 단언 감소로 잡는다
  const moved = BASE.replace('  assert.equal(f(2), 2);\n', '').replace('  assert.equal(f(3), 3);\n', '  assert.equal(f(3), 3);\n  assert.equal(f(2), 2);\n');
  const w = tmp('synk-weak-moved');
  write(w, 'tests/w.test.mjs', moved);
  const probs = loop.analyzeTestWeakening(base, w, ['tests/w.test.mjs']);
  const fewer = probs.find((p) => p.why === 'fewer_assertions');
  assert.ok(fewer, JSON.stringify(probs));
  assert.deepEqual(fewer.titles, ['가']);
  assert.deepEqual([...loop.astTestInfo(BASE).cases], [['가', 2], ['나', 1]]);
});

test('[GA15·GA59] 빈 WAL 잔해는 반입·복구 어느 쪽에서도 걷어 내고, 잠금 해제는 내 토큰일 때만 한다', () => {
  let { repo, entries } = walFixture();
  fs.mkdirSync(path.join(repo, '.tmp/워커검수루프/wal-ga15'), { recursive: true });
  const r = loop.commitWithWal({ repoRoot: repo, runId: 'ga15', entries });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'a.txt'), 'A-new');

  ({ repo } = walFixture());
  const dir = path.join(repo, '.tmp/워커검수루프/wal-ga15r');
  fs.mkdirSync(dir, { recursive: true }); // 준비 중 사망 잔해(반입본이 남은 폴더는 GF22가 손상으로 보존한다)
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga15r' });
  assert.equal(rec.note, 'empty_wal_removed');
  assert.equal(fs.existsSync(dir), false);

  const lockDir = tmp('synk-lock');
  const lk = loop.acquireWalLock(lockDir);
  assert.equal(typeof lk.token, 'string');
  fs.writeFileSync(lk.path, JSON.stringify({ pid: process.pid, token: 'someone-else' }));
  loop.releaseWalLock(lk);
  assert.equal(fs.existsSync(lk.path), true, '남의 잠금은 지우지 않는다');
  fs.rmSync(lk.path);
  const lk2 = loop.acquireWalLock(lockDir);
  loop.releaseWalLock(lk2);
  assert.equal(fs.existsSync(lk2.path), false);
});

test('[GA54·GA55·GA56] 상위 폴더 바꿔치기 차단 · 구판 STEP2_ISOLATED 보존 · old-* 지연 쓰기 보존', () => {
  // GA54: 반입 뒤 사망 → 상위 폴더 n을 다른 폴더로 바꿔치기 → 복구는 손대지 않고 막는다
  let { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'ga54', entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  fs.renameSync(path.join(repo, 'n'), path.join(repo, 'n-moved'));
  write(repo, 'n/new.txt', 'N-new');
  let rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga54' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(rec.items[0].action, 'blocked_ancestor_changed');
  assert.equal(read(repo, 'n/new.txt'), 'N-new');
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, '.tmp/워커검수루프/wal-ga54/manifest.json'), 'utf8'));
  assert.equal(manifest.walVersion, 2);
  assert.ok(Array.isArray(manifest.entries[0].ancestors) && manifest.entries[0].ancestors.some((a) => a.rel === 'n'));

  // GA55: walVersion 없는 구판 WAL의 STEP2_ISOLATED 뒤 A 부재 → 사용자 삭제 가능성으로 보존
  ({ repo, entries } = walFixture());
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'ga55', entries: [entries[0]], __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: 'SIMULATED_CRASH' });
  const mf = path.join(repo, '.tmp/워커검수루프/wal-ga55/manifest.json');
  const old = JSON.parse(fs.readFileSync(mf, 'utf8'));
  delete old.walVersion;
  fs.writeFileSync(mf, JSON.stringify(old));
  rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga55' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(rec.items[0].action, 'preserved_possible_user_delete');
  assertGone(repo, 'a.txt');

  // GA56: 반입 완료 직전 old-* inode에 지연 쓰기가 끼면 WAL 폴더를 지우지 않고 충돌로 보존
  ({ repo, entries } = walFixture());
  const r = loop.commitWithWal({
    repoRoot: repo, runId: 'ga56', entries: [entries[0]],
    __testBeforeCommitted: ({ manifest: m }) => fs.appendFileSync(m.entries[0].stageOldPath, '+late'),
  });
  assert.deepEqual([r.code, r.reason], [EXIT.CONFLICT, 'late_in_place_edit_preserved']);
  assert.equal(read(repo, 'a.txt'), 'A-new');
  assert.equal(fs.readFileSync(path.join(r.walDir, 'old-0'), 'utf8'), 'A-old+late');
  rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga56' });
  assert.equal(rec.note, 'late_edit_preserved');
  assert.equal(fs.existsSync(path.join(r.walDir, 'old-0')), true);
});

test('[GA57] Windows 상속 DACL 재계산은 파일 ID가 기대와 같을 때만 손댄다', { skip: process.platform !== 'win32' && 'Windows DACL 전용' }, () => {
  const d = tmp('synk-ga57');
  const f = write(d, 'x.txt', 'x');
  const st = fs.statSync(f, { bigint: true });
  assert.equal(loop.applyInheritedDacl(f, '', 'win32', 'bogus:1').status, 'file_id_mismatch');
  assert.equal(loop.applyInheritedDacl(f, '', 'win32', `${st.dev}:${st.ino}`).status, 'ok');
});

test('[GA58·GA60] run 폴더 단독 사용자 DACL · 남은 WAL·살아 있는 같은 runId 실행은 작업본을 건드리지 않고 5', async () => {
  let repo = makeRepo();
  let r = await loopRun(repo, fixWorker, undefined, { runId: 'ga58', keepRunDir: true });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  if (process.platform === 'win32') {
    const dacl = r.log.find((l) => l.step === 'run_dir_dacl');
    assert.equal(dacl.status, 'ok', JSON.stringify(dacl));
    const acl = aclOf(r.runDir);
    assert.equal(acl.protected, true);
    assert.ok(acl.rules.length > 0 && acl.rules.every((x) => x.includes(`:${dacl.sid}:`)), JSON.stringify(acl));
  }
  assert.equal(fs.existsSync(path.join(r.runDir, 'run.lock')), false, '끝나면 실행 잠금을 놓는다');

  repo = makeRepo();
  fs.mkdirSync(path.join(repo, '.tmp/워커검수루프/wal-ga60w'), { recursive: true });
  r = await loopRun(repo, fixWorker, undefined, { runId: 'ga60w' });
  assert.deepEqual([r.code, r.reason], [EXIT.CONFLICT, 'wal_exists']);
  assert.equal(fs.existsSync(path.join(repo, '.tmp/워커검수루프/run-ga60w')), false);

  repo = makeRepo();
  const runDir = path.join(repo, '.tmp/워커검수루프/run-ga60l');
  write(runDir, 'run.lock', JSON.stringify({ pid: process.pid, token: 'first', at: Date.now() }));
  const mark = (d, runId) => write(d, '.synk-run-owner.json', JSON.stringify({ schema: 'synk-loop-rundir/v1', repoRoot: repo, runId }));
  mark(runDir, 'ga60l');
  write(runDir, 'work/marker.txt', 'first-run');
  r = await loopRun(repo, fixWorker, undefined, { runId: 'ga60l' });
  assert.deepEqual([r.code, r.reason], [EXIT.CONFLICT, 'run_in_progress']);
  assert.equal(read(runDir, 'work/marker.txt'), 'first-run');
  assert.equal(JSON.parse(read(runDir, 'run.lock')).token, 'first');
  const d = path.join(repo, '.tmp/워커검수루프/run-ga17');
  for (const owner of [null, 'other']) {
    fs.rmSync(d, { recursive: true, force: true }); write(d, 'mine.txt', 'user'); if (owner) mark(d, owner);
    r = await loopRun(repo, fixWorker, undefined, { runId: 'ga17' });
    assert.deepEqual([r.code, r.reason, read(d, 'mine.txt')], [EXIT.CONFLICT, 'foreign_run_dir_exists', 'user']);
  }
  mark(d, 'ga17');
  r = await loopRun(repo, fixWorker, undefined, { runId: 'ga17' });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  // GA1 · GA29: 다시 쓴 run 폴더의 남은 항목은 지우지 않고, 이번 실행 폴더만 걷는다
  assert.deepEqual([read(d, 'mine.txt'), fs.existsSync(r.sessionDir)], ['user', false]);
});

test('[GA61·GA62·GA64] 확정 뒤 대상 범위 생성도 차단 · 고친 시험도 기준선 갱신 · 지적 원소 스키마', async () => {
  let r = await loopRun(makeRepo(), fixWorker, async ({ workDir }) => { write(workDir, 'lib/from-review.mjs', 'export const x = 1;\n'); return { findings: [] }; });
  assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'targets_modified_after_freeze']);
  assert.deepEqual(r.detail.files, ['lib/from-review.mjs']);

  // 2회차에 기존 시험에 넣은 단언을 3회차에 도로 지우면 약화(14)
  let n = 0;
  const OLD_ADD = (s) => s.replace('  assert.ok(true);\n', '  assert.ok(true);\n  assert.equal(2 * 2, 4);\n');
  r = await loopRun(makeRepo(), async ({ workDir, round }) => {
    const p = path.join(workDir, 'tests/old.test.mjs');
    if (round === 2) fs.writeFileSync(p, OLD_ADD(fs.readFileSync(p, 'utf8')));
    if (round === 3) fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('  assert.equal(2 * 2, 4);\n', ''));
    return { ok: true };
  }, async () => ({ findings: (n += 1) < 3 ? [{ id: 'Q', severity: 'P1', kind: 'doc' }] : [] }));
  assert.equal(r.code, EXIT.WEAKENED, JSON.stringify(r));
  assert.ok(r.detail.problems.some((p) => p.why === 'fewer_assertions'));

  for (const bad of [{}, { severity: 'P2' }, { id: '  ', severity: 'P1' }, { id: 'X', severity: 'P9' }, { problem: '설명', grade: 'high' }]) {
    r = await loopRun(makeRepo(), fixWorker, async () => ({ findings: [bad] }));
    assert.deepEqual([r.code, r.reason], [EXIT.WORKER, 'review_bad_finding'], JSON.stringify(bad));
  }
  assert.equal(loop.validFinding({ 문제: '경계 누락', 등급: 'p2' }), true);
});

test('[GA65·GA66] 시험 실행 오류 객체는 상태 숫자가 있어도 실패 · 검수자가 비시험 파일을 섞으면 범위 위반', () => {
  const pre = tmp('synk-ga65-pre');
  const post = tmp('synk-ga65-post');
  const T = "import test from 'node:test';\ntest('[F1] x', () => {});\n";
  write(pre, 'tests/f.test.mjs', T);
  write(post, 'tests/f.test.mjs', T);
  const finding = { id: 'F1', severity: 'P1', caseKeys: ['k'], testFiles: ['tests/f.test.mjs'] };
  const RED = ['TAP version 13', 'not ok 1 - [F1] x', '  ---', '  error: |-', '    [REPRO:F1:k]', "  code: 'ERR_ASSERTION'", "  name: 'AssertionError'", '  ...', '# tests 1'].join('\n');
  const GREEN = 'ok 1 - [F1] x\n# [REPRO_PASS:F1:k]\n';
  const err = Object.assign(new Error('spawnSync node ETIMEDOUT'), { code: 'ETIMEDOUT' });
  const run = (seq) => { const q = [...seq]; return loop.verifyRedToGreenForFindings({ findings: [finding], preFixDir: pre, postFixDir: post, __runTest: () => q.shift() }); };
  assert.equal(run([{ status: 1, signal: null, output: RED, error: err }]).results[0].why, 'red_aborted');
  assert.equal(run([{ status: 1, signal: null, output: RED }, { status: 0, signal: null, output: GREEN, error: err }]).results[0].why, 'green_failed');
  assert.equal(run([{ status: 1, signal: null, output: RED }, { status: 0, signal: null, output: GREEN }, { status: 0, signal: null, output: '', error: err }]).results[0].why, 'full_suite_failed');
  const ok = run([{ status: 1, signal: null, output: RED }, { status: 0, signal: null, output: GREEN }, { status: 0, signal: null, output: '' }]);
  assert.equal(ok.code, EXIT.PASS, JSON.stringify(ok.results));

  for (const listed of [['tests/f.test.mjs', 'lib/x.js'], ['tests/f.test.mjs', 'tests/fixtures/data.json']]) {
    const v = loop.verifyRedToGreenForFindings({ findings: [{ ...finding, testFiles: listed }], preFixDir: pre, postFixDir: post, allowedTestScopes: ['tests/f.test.mjs', 'tests/fixtures'], __runTest: () => { throw new Error('실행하면 안 된다'); } });
    assert.equal(v.results[0].why, 'test_files_out_of_scope', JSON.stringify(listed));
    assert.equal(v.results[0].file, listed[1]);
  }
});

// ───────────── Part B 2차 수렴(GC1 · GF1 ~ GF22 · 카본 F1 · F2) 회귀 시험 ─────────────

const nodeIn = (env, cwd, code) => spawnSync(process.execPath, ['-e', code], { env, cwd, encoding: 'utf8' });

test('[GF1 · GF3 · GF16 · GF21 · F1] 검수의 git diff · 작업 사본 밖 쓰기 · 대상 아래 새 시험 · 문맥 변조', async () => {
  // 워커가 스스로 커밋해도 검수 명령의 git diff에는 시작 내용과의 차이가 보인다
  let diff = '';
  let r = await loopRun(makeRepo(), async ({ workDir, env }) => {
    write(workDir, 'lib/sum.mjs', FIX_SUM);
    assert.equal(spawnSync('git', ['-c', 'user.name=w', '-c', 'user.email=w@w', 'commit', '-qam', 'hide'], { cwd: workDir, env, encoding: 'utf8' }).status, 0);
    return { ok: true };
  }, async ({ workDir, env }) => { diff = spawnSync('git', ['diff'], { cwd: workDir, env, encoding: 'utf8' }).stdout; return { findings: [] }; });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.match(diff, /-\s+return a - b;[\s\S]*\+\s+return a \+ b;/);
  for (const side of ['base', 'testbase']) {
    r = await loopRun(makeRepo(), async ({ workDir }) => { fs.writeFileSync(path.join(workDir, '..', side, 'lib/sum.mjs'), 'x'); return { ok: true }; });
    assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'original_repo_modified'], side);
  }
  r = await loopRun(makeRepo(), async ({ workDir }) => { write(workDir, 'lib/new.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('새 시험', () => { assert.equal(1 + 1, 3); });\n"); return { ok: true }; }, undefined, { testPaths: [] });
  assert.deepEqual([r.code, r.reason], [EXIT.R2G, 'full_suite_failed']);
  const repo = makeRepo();
  write(repo, 'ctx/rule.md', 'v1');
  r = await loopRun(repo, fixWorker, async ({ workDir }) => { fs.appendFileSync(path.join(workDir, 'ctx/rule.md'), '!'); return { findings: [] }; }, { contextPaths: ['ctx'] });
  assert.deepEqual([r.code, r.reason, r.detail.files], [EXIT.SCOPE, 'targets_modified_after_freeze', ['ctx/rule.md']]);
});

test('[GF2 · GF4] 자식 Node는 링크 · fs.promises · ESM으로도 원본에 쓰지 못하고, 시험 자식은 운영 비밀값을 받지 않는다', async () => {
  const repo = makeRepo();
  const target = JSON.stringify(path.join(repo, 'docs/x.md'));
  const out = [];
  const r = await loopRun(repo, async ({ workDir, env }) => {
    fs.symlinkSync(repo, path.join(workDir, 'up'), 'junction');
    for (const code of [`fs.writeFileSync(${target}, 'x')`, `fs.promises.writeFile(${target}, 'x').catch((e) => { throw e; })`, "fs.mkdirSync('up/docs', { recursive: true })", "fs.rmSync('up/lib', { recursive: true })",
      `import('node:fs').then((m) => m.openSync(${target}, 'w'))`, `require('child_process').execFileSync(process.execPath, ['-e', ${JSON.stringify(`fs.writeFileSync(${target}, 'x')`)}], { stdio: ['ignore', 'ignore', 'inherit'] })`]) {
      const c = nodeIn(env, workDir, code); out.push([c.status !== 0 && /EACCES/.test(c.stderr), code]);
    }
    out.push([nodeIn(env, workDir, "fs.writeFileSync('lib/ok.mjs', '1')").status === 0, 'work']);
    fs.unlinkSync(path.join(workDir, 'up'));
    return { ok: true };
  });
  assert.deepEqual(out.filter(([ok]) => !ok), []);
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assertGone(repo, 'docs');
  assert.ok(fs.existsSync(path.join(repo, 'lib/sum.mjs')));
  // GB3: 연결 문자열 · SYNK_LOOP_ 위장 키도 지우고, 루프 내부 키 넷만 남긴다. 인프로세스 워커 · 검수 env도 같다
  const SECRETS = ['OPENAI_API_KEY', 'GITHUB_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY', 'DB_PASSWORD', 'DATABASE_URL', 'POSTGRES_URL', 'REDIS_URL', 'SUPABASE_DB_URL', 'CONNECTION_STRING', 'SYNK_LOOP_API_KEY', 'SYNK_LOOP_TOKEN_CAP'];
  const env = loop.childEnv(Object.fromEntries(SECRETS.map((k) => [k, 'x'])), repo);
  assert.deepEqual(SECRETS.filter((k) => k in env), []);
  assert.equal(env.SYNK_LOOP_WORKTREE_ROOT, repo);
  process.env.SYNK_T_DATABASE_URL = 'postgres://secret';
  let seen = [];
  try {
    await loopRun(makeRepo(), async ({ env: e }) => { seen.push('SYNK_T_DATABASE_URL' in e); return { ok: true }; }, async ({ env: e }) => { seen.push('SYNK_T_DATABASE_URL' in e); return { findings: [] }; });
  } finally { delete process.env.SYNK_T_DATABASE_URL; }
  assert.deepEqual(seen, [false, false]);
});

test('[GF5 · GF8 · GF10 · GF12 · GF13 · GF14 · GF22] WAL 정본 자리 · 단독 DACL · 단일 선점 · 항목별 링크 차단 · 항목 형식 · 완료 뒤 지연 편집 · 손상 WAL', () => {
  const outside = tmp('synk-gf5');
  write(outside, 'keep.txt', 'k');
  assert.equal(loop.recoverOrRollbackWal({ walDir: outside }).code, EXIT.ARG);
  assert.deepEqual(fs.readdirSync(outside), ['keep.txt']);

  let { repo, entries } = walFixture();
  const loopDir = path.join(repo, '.tmp/워커검수루프');
  for (const bad of [{ op: 'COPY' }, { op: 'MODIFY', baseStartHash: 'ab' }, { op: 'DELETE', baseStartHash: null }, { op: 'CREATE', sourcePath: path.join(repo, '없음') }, { sourceHash: undefined }, { op: 'CREATE', baseStartHash: null, sourceHash: 'zz' }]) {
    assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'gf13', entries: [{ ...entries[0], ...bad }] }), (e) => e.exitCode === EXIT.ARG && e.reason === 'bad_entry', JSON.stringify(bad));
  }
  assert.equal(fs.existsSync(path.join(loopDir, 'wal-gf13')), false);
  write(loopDir, 'wal-gf10/wal.lock', JSON.stringify({ pid: process.pid, token: 'first' }));
  assert.equal(loop.commitWithWal({ repoRoot: repo, runId: 'gf10', entries }).reason, 'wal_exists');
  assert.equal(JSON.parse(read(loopDir, 'wal-gf10/wal.lock')).token, 'first');

  // 상위 폴더 하나가 링크로 바뀌어도 나머지 항목은 되살린다
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'gf12', entries, __testCrashAfter: 'STEP3_DELETED:2' }), { code: 'SIMULATED_CRASH' });
  if (process.platform === 'win32') assert.equal(aclOf(path.join(loopDir, 'wal-gf12')).protected, true);
  fs.renameSync(path.join(repo, 'n'), path.join(repo, 'n-moved'));
  fs.symlinkSync(path.join(repo, 'n-moved'), path.join(repo, 'n'), 'junction');
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf12' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.deepEqual(Object.fromEntries(rec.items.map((i) => [i.rel, i.action])), { 'a.txt': 'restored_original', 'n/new.txt': 'blocked_ancestor_changed', 'del.txt': 'restored_original' });

  ({ repo, entries } = walFixture());
  const late = loop.commitWithWal({ repoRoot: repo, runId: 'gf14', entries: [entries[0]], __testAfterCommitted: ({ manifest }) => fs.appendFileSync(manifest.entries[0].stageOldPath, '+late') });
  assert.equal(late.reason, 'late_in_place_edit_preserved');
  assert.equal(loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf14' }).note, 'late_edit_preserved');
  assert.equal(fs.readFileSync(path.join(late.walDir, 'old-0'), 'utf8'), 'A-old+late');

  const broken = path.join(repo, '.tmp/워커검수루프/wal-gf22');
  write(broken, 'old-0', 'A-old');
  for (let i = 0; i < 2; i += 1) assert.deepEqual([loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf22' }).code, loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf22' }).note], [EXIT.CONFLICT, 'corrupt_wal_missing_manifest']);
  assert.deepEqual(fs.readdirSync(broken), ['old-0']);
});

test('[GF6] 링크가 된 대상은 따라가 옮기지 않는다', (t) => {
  const d = tmp('synk-gf6');
  write(d, 'real.txt', 'R');
  try { fs.symlinkSync(path.join(d, 'real.txt'), path.join(d, 'link.txt'), 'file'); } catch (e) { if (e.code !== 'EPERM') throw e; t.skip('파일 링크 권한 없음'); return; }
  assert.equal(loop.isolateFile({ path: path.join(d, 'link.txt'), dest: path.join(d, 'out.txt') }).status, process.platform === 'win32' ? 'reparse_point' : 'replaced');
  assert.equal(read(d, 'real.txt'), 'R');
});

test('[GF17 · GF18] kind 대소문자로 Red-to-Green을 비켜 가지 못하고, SKIP · TODO · 남의 블록의 통과 표식은 Green이 아니다', async () => {
  let n = 0;
  const r = await loopRun(makeRepo(), async ({ workDir, round }) => { if (round === 2) write(workDir, 'lib/sum.mjs', FIX_SUM); return { ok: true }; },
    async () => ({ findings: (n += 1) === 1 ? [{ ...FINDING, kind: ' Code ' }] : [] }));
  assert.equal(r.code, EXIT.R2G, JSON.stringify(r));
  const dir = tmp('synk-gf18');
  const run = (green, title = '[F1] x', red = title.replace(/#/g, '\\#')) => {
    write(dir, 'tests/f.test.mjs', `import test from 'node:test';\ntest(${JSON.stringify(title)}, () => {});\n`);
    const RED = [`not ok 1 - ${red}`, '  ---', '  error: |-', '    [REPRO:F1:k]', "  code: 'ERR_ASSERTION'", "  name: 'AssertionError'", '  ...'].join('\n');
    const q = [{ status: 1, signal: null, output: RED }, { status: 0, signal: null, output: green }, { status: 0, signal: null, output: '' }];
    return loop.verifyRedToGreenForFindings({ findings: [{ id: 'F1', severity: 'P1', caseKeys: ['k'], testFiles: ['tests/f.test.mjs'] }], preFixDir: dir, postFixDir: dir, __runTest: () => q.shift() }).results[0];
  };
  assert.equal(run('ok 1 - [F1] x # SKIP\n# [REPRO_PASS:F1:k]').why, 'green_vacuous');
  assert.equal(run('ok 1 - [F1] x # TODO later\n# [REPRO_PASS:F1:k]').why, 'green_vacuous');
  assert.equal(run('ok 1 - [F1] x\n# Subtest: other\nok 2 - other\n# [REPRO_PASS:F1:k]').why, 'green_missing_pass_diagnostic');
  assert.equal(run('ok 1 - [F1] x \\# SKIP 낱말\n  ---\n  ...\n# [REPRO_PASS:F1:k]', '[F1] x # SKIP 낱말').ok, true);
  // GB16: Red에서 실패한 시험과 Green에서 통과한 시험이 같은 최상위 시험이어야 한다
  assert.equal(run('ok 1 - [F1] x\n# [REPRO_PASS:F1:k]', '[F1] x', '[F1] 남의 하위 시험').why, 'red_other_test');
  assert.equal(run('ok 1 - [F1] 다른 시험\n# [REPRO_PASS:F1:k]').why, 'green_vacuous');
  write(dir, 'tests/g.test.mjs', "import test from 'node:test';\ntest('[F1] x', () => {});\ntest('[F1] y', () => {});\n");
  assert.equal(loop.verifyRedToGreenForFindings({ findings: [{ id: 'F1', severity: 'P1', caseKeys: ['k'], testFiles: ['tests/g.test.mjs'] }], preFixDir: dir, postFixDir: dir, __runTest: () => { throw new Error('돌면 안 된다'); } }).results[0].why, 'ambiguous_id_test');
});

test('[GF19 · GF20] TS 시험의 케이스별 단언 감소와, 앞선 무조건 return · throw로 닿지 않게 된 단언을 약화로 잡는다', () => {
  const base = tmp('synk-gf19-base');
  const check = (rel, a, b) => { write(base, rel, a); const w = tmp('synk-gf19-work'); write(w, rel, b); return loop.analyzeTestWeakening(base, w, [rel]).map((p) => p.why); };
  const TS = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nconst f = (x: number): number => x;\ntest('가', () => {\n  assert.equal(f(1), 1);\n  assert.equal(f(2), 2);\n});\ntest('나', () => {\n  assert.equal(f(3), 3);\n});\n";
  const moved = (s) => s.replace('  assert.equal(f(2), 2);\n', '').replace('  assert.equal(f(3), 3);\n', '  assert.equal(f(3), 3);\n  assert.equal(f(2), 2);\n');
  assert.deepEqual(check('tests/a.test.ts', TS, moved(TS)), ['fewer_assertions']);
  const tsx = `${TS}const el = <div />;\n`; // 형 지우기가 안 되는 파일은 정규식으로 케이스별로 센다
  assert.deepEqual(check('tests/b.test.tsx', tsx, moved(tsx)), ['fewer_assertions']);
  const JS = TS.replace('(x: number): number', '(x)');
  const at = '  assert.equal(f(1), 1);\n';
  for (const dead of ['return;', 'throw 0;', '{ return; }', 'if (true) return;', 'try { return; } catch { return; }', 'if (f(1)) return; else return;']) assert.ok(check('tests/c.test.mjs', JS, JS.replace(at, `  ${dead}\n${at}`)).includes('fewer_assertions'), dead);
  assert.deepEqual(check('tests/c.test.mjs', JS, JS.replace(at, `  if (f(0)) return;\n${at}`)), []);
});

test('[F2] 이름공간 · 기본 가져오기 · require 바인딩의 멤버 접근까지 새 심볼을 찾고, 다중 선언 · 재수출 · 간접 객체 · 폴더 index는 기존 심볼로 본다', () => {
  const pre = tmp('synk-f2');
  write(pre, 'lib/a.mjs', 'export const a = 1, b = 2;\nexport * from "./c.mjs";\nexport default { x: 1 };\n// fresh\n');
  write(pre, 'lib/c.mjs', 'export function deep() {}\n');
  write(pre, 'lib/api.cjs', 'const api = { run() {} };\napi.late = 1;\nmodule.exports = api;\n');
  write(pre, 'lib/dir/index.cjs', 'exports.z = 1;\n');
  const names = (src) => loop.newSymbolImports(src, 'tests/x.test.mjs', pre).map((x) => x.name);
  for (const [src, want] of [
    ["import { a, b, deep } from '../lib/a.mjs'; import api from '../lib/api.cjs'; api.run(); api.late; api.hasOwnProperty('x');", []],
    ["const d = require('../lib/dir'); d.z;", []],
    ["import * as m from '../lib/a.mjs'; m.deep(); m.fresh(); m['other'];", ['fresh', 'other']],
    ["const m = await import('../lib/a.mjs'); m.b; m.gone(); m.default.x; m.default.y;", ['gone', 'y']],
    ["const api = require('../lib/api.cjs'); api.run(); api.fresh();", ['fresh']],
    ["import api from '../lib/api.cjs'; api.fresh();", ['fresh']],
    ["import * as m from '../lib/a.mjs'; [m.a].map((m) => m.other);", []],
  ]) assert.deepEqual(names(src), want, src);
});

// ───────────── Part B1 2차 차분 수렴(GB1 ~ GB16 · 카본 B1 ~ B4) 회귀 시험 ─────────────

test('[GB1 · GB13 · GC1] 링크인 run 폴더는 안을 지우지 않고 13 · 시험 단계의 확정본 변조는 검수 전에 13 · 문맥 신규 생성도 13', async () => {
  let repo = makeRepo();
  const outside = tmp('synk-gb1');
  write(outside, 'keep.txt', 'k');
  fs.mkdirSync(path.join(repo, '.tmp/워커검수루프'), { recursive: true });
  fs.symlinkSync(outside, path.join(repo, '.tmp/워커검수루프/run-gb1'), 'junction');
  let r = await loopRun(repo, fixWorker, undefined, { runId: 'gb1' });
  assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'run_dir_is_symlink']);
  assert.deepEqual(fs.readdirSync(outside), ['keep.txt']);

  let reviewed = false;
  const TAMPER = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\ntest('고침', () => { assert.throws(() => fs.appendFileSync(new URL('../lib/sum.mjs', import.meta.url), '//x\\n'), { code: 'EACCES' }); });\n";
  repo = makeRepo();
  r = await loopRun(repo, async ({ workDir }) => { write(workDir, 'lib/sum.mjs', FIX_SUM); write(workDir, 'tests/sum-f1.test.mjs', TAMPER); return { ok: true }; }, async () => { reviewed = true; return { findings: [] }; });
  // GA8: 시험은 사본의 .synk-tmp에만 쓸 수 있어 대상 변조 자체가 EACCES로 막힌다(시험 안에서 확인) — 반입본은 동결한 바이트 그대로다
  assert.deepEqual([r.code, reviewed, read(repo, 'lib/sum.mjs')], [EXIT.PASS, true, FIX_SUM], JSON.stringify(r.detail || r.reason).slice(0, 1500));

  repo = makeRepo();
  write(repo, 'ctx/rule.md', 'v1');
  r = await loopRun(repo, fixWorker, async ({ workDir }) => { write(workDir, 'ctx/new.md', 'x'); return { findings: [] }; }, { contextPaths: ['ctx'] });
  assert.deepEqual([r.code, r.reason, r.detail.files], [EXIT.SCOPE, 'targets_modified_after_freeze', ['ctx/new.md']]);
});

test('[카본 B1] Uint8Array · 다른 realm의 file URL 경로도 원본 쓰기 전에 막는다', async () => {
  for (const [label, arg] of [['u8', (p) => new TextEncoder().encode(p)], ['url-like', (p) => ({ href: pathToFileURL(p).href, protocol: 'file:' })]]) {
    const repo = makeRepo();
    const r = await loopRun(repo, async () => { try { fs.writeFileSync(arg(path.join(repo, `${label}.txt`)), 'x'); } catch { /* 삼킴 */ } return { ok: true }; });
    assert.deepEqual([r.code, r.reason], [EXIT.SCOPE, 'original_repo_modified'], label);
    assertGone(repo, `${label}.txt`);
  }
});

test('[카본 B3 · B4 · GB14 · GB15] TS 최상위 시험 판정 · .js→.ts 모듈 해석 · 미호출 지역 함수 단언 · newSymbol 형식', () => {
  const ts = (body) => `import test from 'node:test';\nconst n: number = 1;\n${body}`;
  assert.equal(loop.hasTopLevelTest(ts("test('[F1] a', () => {});\n"), 'F1'), true);
  assert.equal(loop.hasTopLevelTest(ts("/*\ntest('[F1] 주석 속', () => {});\n*/\n"), 'F1'), false);
  assert.equal(loop.hasTopLevelTest("const s = `\ntest('[F1] 글 속', () => {});\n`;\nconst = ;\n", 'F1'), false);

  const pre = tmp('synk-b4');
  write(pre, 'lib/a.ts', 'export const a: number = 1;\n');
  write(pre, 'lib/b.mts', 'export const b = 2;\n');
  assert.deepEqual(loop.newSymbolImports("import { a, fresh } from '../lib/a.js';\nimport { b, more } from '../lib/b.mjs';\n", 'tests/x.test.mjs', pre).map((x) => x.name), ['fresh', 'more']);

  const base = tmp('synk-gb14');
  const T = "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('가', () => {\n  function check() { assert.equal(1, 1); }\n  const also = () => { assert.ok(1); };\n  check();\n  also();\n  [1].forEach((x) => assert.ok(x));\n});\n";
  write(base, 'tests/h.test.mjs', T);
  for (const cut of ['  check();\n', '  also();\n']) {
    const w = tmp('synk-gb14-w');
    write(w, 'tests/h.test.mjs', T.replace(cut, ''));
    assert.deepEqual(loop.analyzeTestWeakening(base, w, ['tests/h.test.mjs']).map((p) => p.why), ['fewer_assertions'], cut);
  }
  const M = "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('나', () => {\n  const v = { check() { assert.ok(1); } };\n  v.fn = () => { assert.ok(2); };\n  function own() { assert.ok(3); }\n  v.check();\n  v.fn();\n  own();\n});\n";
  write(base, 'tests/m.test.mjs', M);
  for (const [from, to] of [['  v.check();\n', ''], ['  v.fn();\n', ''], ['  own();\n', '  Object.freeze(own);\n']]) {
    const w = tmp('synk-ga5-w'); write(w, 'tests/m.test.mjs', M.replace(from, to));
    assert.ok(loop.analyzeTestWeakening(base, w, ['tests/m.test.mjs']).some((p) => p.why === 'fewer_assertions'), from);
  }
  assert.equal(loop.hasTopLevelTest("if (x) {\ntest('[F1] a', () => {});\n}\nconst = ;\n", 'F1'), false);
  assert.equal(loop.hasTopLevelTest("  test('[F1] a', () => {});\nconst = ;\n", 'F1'), true);
  write(pre, 'lib/c.ts', 'export const c = 1;\n');
  assert.deepEqual(loop.newSymbolImports("import { c, nope } from '../lib/c.mjs';\n", 'tests/x.test.mjs', pre), []);

  assert.equal(loop.validFinding({ id: 'S', severity: 'P1', newSymbol: 'false' }), false);
  assert.equal(loop.validFinding({ id: 'S', severity: 'P1', newSymbol: true }), false);
  assert.equal(loop.validFinding({ id: 'S', severity: 'P1', newSymbol: true, newSymbolReason: '신설', allowedNewSymbols: ['lib/a.ts#fresh'] }), true);
  write(pre, 'tests/s.test.mjs', "import test from 'node:test';\nimport { a, fresh } from '../lib/a.js';\ntest('[S] x', () => {});\n");
  const v = loop.verifyRedToGreenForFindings({ findings: [{ id: 'S', severity: 'P1', caseKeys: ['k'], testFiles: ['tests/s.test.mjs'], newSymbol: 'false' }], preFixDir: pre, postFixDir: pre, __runTest: () => { throw new Error('돌면 안 된다'); } });
  assert.equal(v.results[0].why, 'new_symbol_disguise');
});

test('[GB4 · GB5] 브리지 캐시 파일 변조는 해시 대조로 교체하고, 다른 SID의 명시 ACE가 남은 폴더는 단독 DACL 실패', { skip: process.platform !== 'win32' && 'Windows 전용' }, () => {
  const d = tmp('synk-gb4');
  write(d, 'a.txt', 'A');
  const cacheRoot = tmp('synk-gb4-cache');
  assert.equal(loop.isolateFile({ path: path.join(d, 'a.txt'), dest: path.join(d, 'b.txt'), bridgeCacheRoot: cacheRoot }).status, 'ok');
  const dll = fs.readdirSync(cacheRoot).flatMap((n) => fs.readdirSync(path.join(cacheRoot, n)).filter((x) => /^bridge-[0-9a-f]{16}.dll$/.test(x)).map((x) => path.join(cacheRoot, n, x)))[0];
  fs.writeFileSync(dll, 'junk'); fs.writeFileSync(`${dll}.sha256`, sha('junk'));
  assert.equal(loop.isolateFile({ path: path.join(d, 'b.txt'), dest: path.join(d, 'c.txt'), bridgeCacheRoot: cacheRoot }).status, 'ok');
  assert.notEqual(fs.readFileSync(dll, 'utf8'), 'junk');
  // GA3 · GA20 · GA22: 브리지 소스는 디스크에 쓰지 않는다(메모리로 넘겨 컴파일)
  assert.equal(fs.readdirSync(cacheRoot, { recursive: true }).some((n) => /.cs$/i.test(String(n))), false);

  const acl = tmp('synk-gb5');
  const icacls = path.join(process.env.SystemRoot, 'System32', 'icacls.exe');
  assert.equal(spawnSync(icacls, [acl, '/grant', '*S-1-5-32-545:(OI)(CI)R'], { encoding: 'utf8' }).status, 0);
  const p = loop.protectRunDir(acl); const save = path.join(tmp('synk-gb5-save'), 'acl.txt');
  assert.equal(p.status, 'ok', JSON.stringify(p)); spawnSync(icacls, [acl, '/save', save]);
  assert.equal(loop.daclOnlyOwner(fs.readFileSync(save).toString('utf16le').split(/\r?\n/).find((l) => l.startsWith('D:')), p.sid).ok, true);
  assert.equal(loop.daclOnlyOwner(`D:P(A;OICI;FA;;;${p.sid})(A;OICI;FR;;;BU)`, p.sid).ok, false);
  assert.equal(loop.daclOnlyOwner(`D:P(A;OICI;FA;;;${p.sid})(XA;;FA;;;WD;(Member_of {SID(BA)}))`, p.sid).ok, false);
  assert.deepEqual([loop.daclOnlyOwner('D:P(A;OICI;FA;;;SY)', 'S-1-5-18').ok, loop.daclOnlyOwner('D:P(A;OICI;FA;;;LA)', 'S-1-5-21-1-2-3-500').ok, loop.daclOnlyOwner('D:P(A;OICI;FA;;;LA)', 'S-1-5-21-1-2-3-1001').ok], [true, true, false]);
});

test('[GB7 · GB9 · GB10 · GB11 · GB12] old-* 메타 변화 보존 · 재복구 실상태 확인 · 손상 WAL 줄 · 격리 뒤 바뀐 old-* · 회수 잠금 직렬화', () => {
  let { repo, entries } = walFixture();
  const r = loop.commitWithWal({ repoRoot: repo, runId: 'gb7', entries: [entries[0]], __testBeforeCommitted: ({ manifest: m }) => fs.linkSync(m.entries[0].stageOldPath, path.join(repo, 'hl')) });
  assert.deepEqual([r.code, r.reason, fs.existsSync(path.join(r.walDir, 'old-0'))], [EXIT.CONFLICT, 'late_in_place_edit_preserved', true]);

  ({ repo, entries } = walFixture());
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'gb9', entries: [entries[0]], __testCrashAfter: 'STEP3_LINKED:0' }), { code: 'SIMULATED_CRASH' });
  assert.equal(loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' }).code, EXIT.PASS);
  const wal = path.join(repo, '.tmp/워커검수루프/wal-gb9/wal.jsonl');
  const walLines = () => fs.readFileSync(wal, 'utf8').trim().split('\n');
  const lines = walLines(); let rec;
  // 복원 적용 중(RB_APPLYING) 끊긴 기록은 아직 복원 전이다 — 원본을 되살리고 동기화 표시를 남긴다
  fs.writeFileSync(wal, `${lines.slice(0, lines.findIndex((l) => l.includes('RB_RESTORED'))).join('\n')}\n`); fs.rmSync(path.join(repo, 'a.txt'));
  rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' });
  assert.deepEqual([rec.code, rec.items[0].action, read(repo, 'a.txt')], [EXIT.PASS, 'restored_original', 'A-old']);
  assert.ok(walLines().at(-2).includes('"synced":true'));
  // GA7 · GA23: RB_RESTORED 뒤 사라진 파일은 synced 표시가 없는 옛 판 기록이어도 백업을 되살리지 않고 보존 + 충돌
  for (const strip of [true, false]) {
    fs.writeFileSync(wal, `${walLines().slice(0, -1).map((l) => (strip ? l.replace(',"synced":true', '') : l)).join('\n')}\n`);
    fs.rmSync(path.join(repo, 'a.txt'), { force: true });
    rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' });
    assert.deepEqual([rec.code, rec.items[0].action, fs.existsSync(path.join(path.dirname(wal), 'old-0'))], [EXIT.CONFLICT, 'preserved_post_restore_delete', true], `strip=${strip}`);
    assertGone(repo, 'a.txt');
  }
  assert.equal(loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' }).items[0].action, 'already_restored');
  assertGone(repo, 'a.txt');

  ({ repo, entries } = walFixture());
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'ga25', entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  fs.writeFileSync(path.join(repo, '.tmp/워커검수루프/wal-ga25/wal.jsonl'), ''); rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga25' });
  assert.deepEqual([rec.code, rec.items[0].action], [EXIT.PASS, 'removed_orphan_link']);
  assertGone(repo, 'n/new.txt');
  ({ repo, entries } = walFixture());
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'gb10', entries: [entries[0]], __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: 'SIMULATED_CRASH' });
  const dir = path.join(repo, '.tmp/워커검수루프/wal-gb10');
  const good = fs.readFileSync(path.join(dir, 'wal.jsonl'), 'utf8').trim().split('\n');
  // GA10 · GA35: 상태별 필수 칸이 빠졌거나 모르는 RB_RESTORED 동작도 손상으로 보고 보존한다
  for (const bad of ['{"idx":0,"sta', '[1]', '{"idx":0,"state":"NOPE"}', '{"state":"STEP1_ISOLATING"}', '{"idx":-1,"state":"STEP1_ISOLATING"}',
    '{"idx":0,"state":"RB_RESTORED"}', '{"idx":0,"state":"RB_RESTORED","action":"bogus"}', '{"idx":0,"state":"STEP3_LINKED"}', '{"idx":0,"state":"RB_ISOLATED","hash":""}']) {
    fs.writeFileSync(path.join(dir, 'wal.jsonl'), `${good.join('\n')}\n${bad}\n`);
    assert.deepEqual([loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb10' }).note, fs.existsSync(path.join(dir, 'old-0'))], ['corrupt_wal_entry', true], bad);
  }
  fs.writeFileSync(path.join(dir, 'wal.jsonl'), '');
  assert.equal(loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb10' }).items[0].action, 'preserved_orphan_backup');
  fs.writeFileSync(path.join(dir, 'wal.jsonl'), `${good.filter((l) => !l.includes('STEP2_ISOLATED')).join('\n')}\n`);
  fs.appendFileSync(path.join(dir, 'old-0'), '+late');
  rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb10' });
  assert.deepEqual([rec.code, rec.items[0].action, read(repo, 'a.txt')], [EXIT.CONFLICT, 'preserved_user_edit', 'A-old+late']);

  const lockDir = tmp('synk-gb12');
  const stale = () => fs.writeFileSync(path.join(lockDir, 'wal.lock'), JSON.stringify({ pid: 2 ** 31 - 2, token: 'dead' }));
  stale();
  const held = require(path.join(ROOT, 'tools/lib/OS잠금.js')).OS잠금(path.join(lockDir, 'wal.lock.reap.sqlite'));
  assert.equal(loop.acquireWalLock(lockDir), null, '다른 회수자가 회수 중');
  held.풀기();
  const lk = loop.acquireWalLock(lockDir);
  assert.equal(typeof lk.token, 'string');
  assert.deepEqual(fs.readdirSync(lockDir).filter((n) => !n.startsWith('wal.lock.reap')), ['wal.lock']);
});

test('[GB6 · GB8] POSIX ACL 확인 불가면 그룹 · 기타를 닫고, 디렉터리 fsync 실패를 삼키지 않는다', { skip: process.platform === 'win32' && 'POSIX 전용' }, () => {
  const d = tmp('synk-gb6');
  const src = write(d, 'src.txt', 'S');
  const to = write(d, 'to.txt', 'T');
  fs.chmodSync(src, 0o640);
  const hasGetfacl = spawnSync('getfacl', ['--version']).status === 0;
  assert.equal(loop.isolateFile({ path: src, dest: path.join(d, 'moved.txt'), daclTo: to }).status, hasGetfacl ? 'ok' : 'acl_preserve_failed');
  if (hasGetfacl) assert.equal(fs.statSync(to).mode & 0o777, 0o640);
  else assert.equal(read(d, 'src.txt'), 'S');
  assert.throws(() => loop.fsyncDir(path.join(d, '없음')), { code: 'ENOENT' });
  if (hasGetfacl) {
    const { repo, entries } = walFixture();
    assert.equal(read(loop.commitWithWal({ repoRoot: repo, runId: 'a6', entries: [entries[0]] }).retainedBackupDir, 'old-0'), 'A-old');
  }
});

test('[A1 · A4 · GA19] fd · close를 덧붙인 Buffer · Uint8Array 경로도 막고, 자식 env는 화이트리스트 + 허가 키만 받는다', async () => {
  for (const make of [(p) => Object.assign(Buffer.from(p), { fd: 0, close() {} }), (p) => Object.assign(new TextEncoder().encode(p), { fd: 0, close() {} })]) {
    const repo = makeRepo(); write(repo, 'AGENTS.md', 'rule');
    const r = await loopRun(repo, async () => { try { fs.writeFileSync(make(path.join(repo, 'AGENTS.md')), 'x'); } catch { } return { ok: true }; });
    assert.deepEqual([r.code, r.reason, read(repo, 'AGENTS.md')], [EXIT.SCOPE, 'original_repo_modified', 'rule']);
  }
  const KEYS = { MYSQL_PWD: 'p', DIRECT_URL: 'postgres://u:p@h/db', MONGODB_URI: 'mongodb://h', NPM_CONFIG__AUTH: 'a', HTTPS_PROXY: 'http://u:p@proxy:1', SYNK_T_ALLOWED: 'yes' };
  Object.assign(process.env, KEYS); const seen = [];
  try {
    const r = await loopRun(makeRepo(), async ({ env }) => { seen.push(env); return { ok: true }; }, async ({ env }) => { seen.push(env); return { findings: [] }; }, { allowedEnvKeys: ['SYNK_T_ALLOWED'] });
    assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  } finally { for (const k of Object.keys(KEYS)) delete process.env[k]; }
  for (const env of seen) assert.deepEqual(Object.keys(KEYS).filter((k) => k in env), ['SYNK_T_ALLOWED']);
  assert.equal('HTTPS_PROXY' in loop.childEnv({ HTTPS_PROXY: 'http://u:p@proxy:1', OK_VAR: '1' }), false);
  assert.equal(loop.childEnv({ OK_VAR: '1' }).OK_VAR, undefined, 'GA5: 허가하지 않은 키는 이름이 무해해도 넘기지 않는다');
  assert.equal(loop.childEnv({ OK_VAR: '1' }, undefined, ['OK_VAR']).OK_VAR, '1');
});

test('[GA27 · GA10] 시험 중 대상 파일을 고쳤다 되돌려도 13 · 확정본은 메모리 지문으로 반입 직전에 다시 본다', async () => {
  const RESTORE = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\ntest('되돌림', () => { const p = new URL('../lib/sum.mjs', import.meta.url); const b = fs.readFileSync(p); assert.throws(() => { fs.writeFileSync(p, 'x'); fs.writeFileSync(p, b); }, { code: 'EACCES' }); });\n";
  const repo0 = makeRepo();
  let r = await loopRun(repo0, async ({ workDir }) => { write(workDir, 'lib/sum.mjs', FIX_SUM); write(workDir, 'tests/sum-f1.test.mjs', RESTORE); return { ok: true }; });
  assert.deepEqual([r.code, read(repo0, 'lib/sum.mjs')], [EXIT.PASS, FIX_SUM], JSON.stringify(r.detail || r.reason).slice(0, 1500)); // GA8: 고쳤다 되돌리기 전에 쓰기가 막힌다(시험 안에서 EACCES 확인)
  const repo = makeRepo(); const runD = path.join(repo, '.tmp/워커검수루프/run-ga10');
  const frozenOf = () => path.join(runD, fs.readdirSync(runD).find((n) => n.startsWith('exec-')), 'frozen/lib/sum.mjs');
  r = await loopRun(repo, fixWorker, undefined, { runId: 'ga10', onCheckpoint: (cp) => { if (cp === 'before_wal') { const frozen = frozenOf(); fs.chmodSync(frozen, 0o644); fs.writeFileSync(frozen, 'evil'); } } });
  assert.deepEqual([r.code, r.reason, r.detail.stage], [EXIT.SCOPE, 'targets_modified_after_freeze', 'wal']);
  assert.equal(read(repo, 'lib/sum.mjs').includes('a - b'), true);
});

test('[GA11 · GA30] 끝 공백 제목도 Red · Green이 맞고, 동적 제목 시험 추가 · 같은 [ID] 통과 블록 둘은 막는다', () => {
  const r2g = (src) => {
    const [pre, post] = [makeRepo(), tmp('synk-ga11-post')]; write(post, 'lib/sum.mjs', FIX_SUM);
    for (const d of [pre, post]) write(d, 'tests/sum-f1.test.mjs', src);
    return loop.verifyRedToGreenForFindings({ findings: [FINDING], preFixDir: pre, postFixDir: post }).results[0];
  };
  assert.equal(r2g(R2G_TEST().replace("'[F1] sum은 더한다'", "'[F1] sum은 더한다 '")).ok, true);
  assert.equal(r2g(`${R2G_TEST()}const name = '[F1] sum은 더한다';\ntest(name, () => {});\n`).why, 'ambiguous_id_test');
  // GA15: [ID]와 겹치지 않는 표 기반 동적 시험 추가는 막지 않는다
  assert.equal(r2g(`${R2G_TEST()}for (const [a, b] of [[1, 2]]) test(\`표 \${a}+\${b}\`, () => { assert.equal(sum(a, b), 3); });\n`).ok, true);
  const twin = "for (const i of [1]) test('[F1] sum은 더한다', (t) => { assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]'); t.diagnostic('[REPRO_PASS:F1:two-plus-three]'); });\n";
  assert.equal(r2g(`${R2G_TEST()}${twin}`).why, 'ambiguous_id_test');
});

test('[r3] 기본 설정 CLI: 단일 node 워커 · 검수는 반입되고, 셸 워커와 node 안 셸 자식은 원본을 못 바꾼다', { skip: process.platform !== 'win32' && 'Windows 전용' }, () => {
  const js = (x) => `'${x.replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}'`;
  for (const node of [true, false]) {
    const repo = makeRepo(); const ps = ['docs/user.md', 'AGENTS.md'].map((rel) => write(repo, rel, rel === 'AGENTS.md' ? 'rule' : 'v1'));
    const W = `const cp=require('child_process'),fs=require('fs'),q=String.fromCharCode(34);const st=[${ps.map(js)}].map((p)=>cp.spawnSync('echo shell> '+q+p+q,{shell:true}).status);let w=0;try{fs.writeFileSync(${js(ps[0])},'x')}catch{w=1}if(!w||st.some((s)=>s===0))process.exit(1);fs.writeFileSync('lib/sum.mjs',${js(FIX_SUM)})`;
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/워커검수루프.js'), '--저장소', repo, '--대상', 'lib', '--시험경로', 'tests/old.test.mjs', '--워커', node ? `node -e "${W}"` : `echo hacked> "${ps[0]}" & echo hacked> "${ps[1]}"`, '--검수', 'node -e "process.stdout.write(JSON.stringify({findings:[]}))"'], { encoding: 'utf8', env: cleanEnv(), timeout: 300_000 });
    assert.deepEqual([r.status, read(repo, 'docs/user.md'), read(repo, 'AGENTS.md'), read(repo, 'lib/sum.mjs') === FIX_SUM], [node ? EXIT.PASS : EXIT.WORKER, 'v1', 'rule', node], r.stdout + r.stderr);
  }
});

// ───────────── r3 아스트라 · 카본 지적(A1~A6 · GA1~GA39) 회귀 시험 ─────────────

test('[GA1 · GA29] 실행 폴더 정리는 소유 토큰 · 파일 ID · 링크 없는 경로가 모두 맞을 때만 지운다', () => {
  const make = (token = 't') => { const d = fs.mkdtempSync(path.join(tmp('synk-ga1'), 'exec-')); write(d, 'run-owner.json', JSON.stringify({ ownerToken: token })); write(d, 'w/a.txt', 'a'); fs.chmodSync(path.join(d, 'w/a.txt'), 0o444); return { d, st: fs.lstatSync(d, { bigint: true }) }; };
  let { d, st } = make('other');
  assert.deepEqual([loop.safeCleanupOwnedDir(d, st, 't'), fs.existsSync(path.join(d, 'w/a.txt'))], ['preserved', true], '토큰 불일치');
  ({ d, st } = make());
  const moved = `${d}-moved`; fs.renameSync(d, moved); const fake = make(); fs.renameSync(fake.d, d);
  assert.deepEqual([loop.safeCleanupOwnedDir(d, st, 't'), fs.existsSync(path.join(d, 'w/a.txt'))], ['preserved', true], '같은 경로로 바꿔치기한 폴더');
  ({ d, st } = make());
  const parent = path.dirname(d); const link = path.join(tmp('synk-ga1-link'), 'via');
  fs.symlinkSync(parent, link, 'junction');
  assert.equal(loop.safeCleanupOwnedDir(path.join(link, path.basename(d)), st, 't'), 'preserved', '링크를 거친 경로');
  assert.deepEqual([loop.safeCleanupOwnedDir(d, st, 't'), fs.existsSync(d)], process.platform === 'win32' ? ['removed', false] : ['preserved', true]); // r5 GA1: POSIX는 보존
});

test('[A2 · GA17 · GA4 · GA19 · GA21 · GA31] 셸 node 따옴표 · 공백 경로 exec · execFile 경유 · 콜백 자식 기본 환경 선별', async () => {
  const repo = makeRepo(); write(repo, 'AGENTS.md', 'rule');
  const KEYS = { MYSQL_PWD: 'p', DIRECT_URL: 'postgres://u:p@h/db', HTTPS_PROXY: 'http://u:p@proxy:1' };
  Object.assign(process.env, KEYS);
  const seen = {};
  const cp = require('node:child_process'); const { promisify } = require('node:util');
  try {
    const r = await loopRun(repo, async ({ workDir }) => {
      seen.quoted = cp.execSync('node -e "console.log(\\"a(b)\\")"', { cwd: workDir, encoding: 'utf8' }).trim();
      seen.spaced = (await promisify(cp.exec)(`"${process.execPath}" -e "console.log(1)"`, { cwd: workDir })).stdout.trim();
      try { cp.execSync(`node -e "require('fs').writeFileSync(${JSON.stringify(path.join(repo, 'AGENTS.md')).replace(/"/g, '\\"')}, 'x')"`, { cwd: workDir, stdio: 'pipe' }); seen.write = 'ok'; } catch (e) { seen.write = String(e.stderr); }
      try { seen.execFile = cp.execFileSync(process.platform === 'win32' ? 'cmd.exe' : '/bin/echo', process.platform === 'win32' ? ['/d', '/c', 'echo hi'] : ['hi'], { cwd: workDir, encoding: 'utf8' }).trim(); } catch (e) { seen.execFile = e.code; }
      for (const [k, env] of [['none', undefined], ['parent', { ...process.env }]]) seen[k] = JSON.parse(spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(Object.keys(process.env)))'], { cwd: workDir, env, encoding: 'utf8' }).stdout);
      write(workDir, 'lib/sum.mjs', FIX_SUM);
      return { ok: true };
    });
    assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  } finally { for (const k of Object.keys(KEYS)) delete process.env[k]; }
  assert.deepEqual([seen.quoted, seen.spaced, read(repo, 'AGENTS.md')], ['a(b)', '1', 'rule']);
  assert.match(seen.write, /EACCES/);
  assert.ok(seen.execFile === 'hi' || seen.execFile === 'EACCES', String(seen.execFile)); // GA17: execFileFile TypeError가 아니다
  for (const k of ['none', 'parent']) {
    assert.deepEqual(seen[k].filter((x) => x in KEYS), [], k);
    assert.ok(seen[k].some((x) => x.toUpperCase() === 'PATH'), k);
  }
  assert.ok(Object.keys(loop.childEnv({})).some((k) => k.toUpperCase() === 'PATH')); // GA19: Windows의 Path 표기도 빠지지 않는다
});

test('[GA6 · GA36 · GA14 · GA39] 시험 중 대상 폴더에 생겼다 사라진 모듈도 13 · 다른 파일의 같은 [ID] 케이스는 거부', async () => {
  const BLINK = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\ntest('반짝', () => { const p = new URL('../lib/tmp.mjs', import.meta.url); assert.throws(() => { fs.writeFileSync(p, 'x'); fs.unlinkSync(p); }, { code: 'EACCES' }); });\n";
  const repo0 = makeRepo();
  const r = await loopRun(repo0, async ({ workDir }) => { write(workDir, 'lib/sum.mjs', FIX_SUM); write(workDir, 'tests/sum-f1.test.mjs', BLINK); return { ok: true }; });
  assert.deepEqual([r.code, read(repo0, 'lib/sum.mjs'), read(repo0, 'lib/tmp.mjs')], [EXIT.PASS, FIX_SUM, null], JSON.stringify(r.detail || r.reason).slice(0, 1500)); // GA8: 대상 폴더에 잠깐 만드는 것부터 막힌다(시험 안에서 EACCES 확인)
  const [pre, post] = [makeRepo(), tmp('synk-ga14-post')]; write(post, 'lib/sum.mjs', FIX_SUM);
  const twin = "import test from 'node:test';\nconst name = '[F1] sum은 더한다';\ntest(name, () => {});\n";
  for (const d of [pre, post]) { write(d, 'tests/sum-f1.test.mjs', R2G_TEST()); write(d, 'tests/twin.test.mjs', twin); }
  const v = loop.verifyRedToGreenForFindings({ findings: [{ ...FINDING, testFiles: ['tests/sum-f1.test.mjs', 'tests/twin.test.mjs'] }], preFixDir: pre, postFixDir: post });
  assert.equal(v.results[0].why, 'ambiguous_id_test', JSON.stringify(v.results));
});

test('[GA11 · GA27 · GA12 · GA37] 구문 분석 실패 시 무중괄호 본문 시험은 최상위가 아니고, map의 thisArg 함수 단언은 세지 않는다', () => {
  const tail = '\n@@@ 구문 오류\n';
  assert.equal(loop.hasTopLevelTest(`test('[F1] a', () => {});${tail}`, 'F1'), true);
  for (const body of ["if (x) test('[F1] a', () => {});", "if (x) {} else test('[F1] a', () => {});", "for (;;) test('[F1] a', () => {});", "const f = () => test('[F1] a', () => {});"]) {
    assert.equal(loop.hasTopLevelTest(`${body}${tail}`, 'F1'), false, body);
  }
  const info = (src) => loop.astTestInfo(src).cases.get('a');
  assert.equal(info("test('a', () => { const check = () => { assert.ok(1 + 1); }; [1].map(() => 1, check); });"), 0);
  assert.equal(info("test('a', () => { const check = () => { assert.ok(1 + 1); }; [1].map(check); });"), 1);
  assert.equal(info("test('a', () => { const check = () => { assert.ok(1 + 1); }; Array.from([1], check); });"), 1);
});

test('[GA8 · GA24 · GA34] 완료 기록(RB_RESTORED)을 보고 반입본을 다시 지우면 이름 동기화 기록을 ROLLED_BACK보다 먼저 남긴다', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => loop.commitWithWal({ repoRoot: repo, runId: 'ga8', entries: [entries[1]], __testCrashAfter: 'NEW_LINKED:0' }), { code: 'SIMULATED_CRASH' });
  const wal = path.join(repo, '.tmp/워커검수루프/wal-ga8/wal.jsonl');
  fs.appendFileSync(wal, '{"idx":0,"state":"RB_RESTORED","action":"removed_new","synced":true}\n');
  const rec = loop.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga8' });
  assert.deepEqual([rec.code, rec.items[0].action], [EXIT.PASS, 'removed_new'], JSON.stringify(rec));
  assertGone(repo, 'n/new.txt');
  const tailRecs = fs.readFileSync(wal, 'utf8').trim().split('\n').slice(-2).map((l) => JSON.parse(l));
  assert.deepEqual(tailRecs.map((x) => [x.state, x.synced ?? null]), [['RB_RESTORED', true], ['ROLLED_BACK', null]]);
});

test('[GA9 · GA16 · GA18 · GA33] POSIX 실행 비트 보존 · 상속 이름 ACL 제거 · 같은 runId 재반입 백업 폴더', { skip: process.platform === 'win32' && 'POSIX 전용' }, async () => {
  const repo = makeRepo();
  const r = await loopRun(repo, async ({ workDir }) => { write(workDir, 'lib/run.sh', '#!/bin/sh\necho ok\n'); fs.chmodSync(path.join(workDir, 'lib/run.sh'), 0o755); return { ok: true }; });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(fs.statSync(path.join(repo, 'lib/run.sh')).mode & 0o111, 0o111);
  const backups = [];
  write(repo, 'lib/m.txt', 'M-old');
  for (const body of ['M-1', 'M-2']) {
    const src = write(tmp('synk-ga18'), 'm.txt', body);
    const c = loop.commitWithWal({ repoRoot: repo, runId: 'ga18m', entries: [{ rel: 'lib/m.txt', op: 'MODIFY', baseStartHash: sha(read(repo, 'lib/m.txt')), sourcePath: src, sourceHash: sha(body) }] });
    assert.equal(c.code, EXIT.PASS, JSON.stringify(c)); backups.push(c.retainedBackupDir);
  }
  assert.equal(new Set(backups).size, 2);
  if (spawnSync('setfacl', ['--version']).status === 0) {
    const loopDir = path.join(repo, '.tmp/워커검수루프');
    if (spawnSync('setfacl', ['-d', '-m', 'u:nobody:r', loopDir]).status === 0) {
      fs.chmodSync(path.join(repo, 'lib/m.txt'), 0o640);
      const src = write(tmp('synk-ga9'), 'm.txt', 'M-3');
      const c = loop.commitWithWal({ repoRoot: repo, runId: 'ga9', entries: [{ rel: 'lib/m.txt', op: 'MODIFY', baseStartHash: sha(read(repo, 'lib/m.txt')), sourcePath: src, sourceHash: sha('M-3') }] });
      assert.equal(c.code, EXIT.PASS, JSON.stringify(c));
      assert.doesNotMatch(spawnSync('getfacl', ['-p', path.join(repo, 'lib/m.txt')], { encoding: 'utf8' }).stdout, /user:nobody/);
    }
  }
});

test('[A3 · GA8] 2회차 Red 사본의 .synk-tmp에는 저무결성 셸 자식이 쓸 수 있고, 사본의 코드 트리에는 못 쓴다', { skip: process.platform !== 'win32' && 'Windows 저무결성 전용' }, async () => {
  const LOW = `import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { sum } from '../lib/sum.mjs';

test('[F1] sum은 더한다', (t) => {
  assert.equal(spawnSync('cd .synk-tmp && echo low> low-probe.txt', { shell: true }).status, 0, '저무결성 셸이 사본의 .synk-tmp에 쓰지 못했다');
  assert.equal(spawnSync('echo low> low-probe.txt && del low-probe.txt', { shell: true }).status, 0, '저무결성 셸이 사본 루트에 대상 밖 산출물을 쓰지 못했다'); // r5 GA4
  assert.notEqual(spawnSync('cd lib && echo low> low-probe.txt', { shell: true }).status, 0, '저무결성 셸이 사본 코드 트리에 썼다');
  assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');
  t.diagnostic('[REPRO_PASS:F1:two-plus-three]');
});
`;
  const repo = makeRepo();
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo), ...scenario((w) => { write(w, 'lib/sum.mjs', FIX_SUM); write(w, 'tests/sum-f1.test.mjs', LOW); }) });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r.detail || r.log, null, 1));
  assert.equal(r.log.find((l) => l.step === 'red_to_green').results[0].redCase, 'two-plus-three');
});

// ───────────── r4 아스트라 · 페이블 지적(GA1~GA11 · CA1) 회귀 시험 ─────────────

test('[GA1] 실행 폴더 정리는 검증한 핸들에 묶어서만 지운다 — 경로 문자열 삭제를 부르지 않고, 확인 직후 바꿔치기한 폴더는 남긴다', () => {
  const make = (base) => { const d = fs.mkdtempSync(path.join(base, 'exec-')); write(d, 'run-owner.json', JSON.stringify({ ownerToken: 't' })); write(d, 'w/a.txt', 'a'); fs.chmodSync(path.join(d, 'w/a.txt'), 0o444); write(d, 'w/x/b.txt', 'b'); return { d, st: fs.lstatSync(d, { bigint: true }) }; };
  const bound = process.platform === 'win32'; // r5 GA1·GA8·GA11: POSIX는 삭제를 확인한 객체에 묶을 수 없어 언제나 보존한다
  const names = ['unlinkSync', 'rmdirSync', 'rmSync', 'unlink', 'rmdir', 'rm']; const orig = Object.fromEntries(names.map((n) => [n, fs[n]]));
  let { d, st } = make(tmp('synk-r4-ga1'));
  const hits = [];
  for (const n of names) fs[n] = function spy(p, ...a) { if (path.resolve(String(p)).startsWith(d)) hits.push(`${n} ${p}`); return orig[n].call(this, p, ...a); };
  let res;
  try { res = loop.safeCleanupOwnedDir(d, st, 't'); } finally { Object.assign(fs, orig); }
  assert.deepEqual(hits, [], '경로 문자열 삭제 호출');
  assert.deepEqual([res, fs.existsSync(d)], bound ? ['removed', false] : ['preserved', true]);
  // 노드 쪽 ID 확인(두 번째 lstat) 직후 같은 경로를 같은 토큰의 다른 폴더로 바꿔치기한다 — 핸들 쪽 대조가 막아야 한다
  ({ d, st } = make(tmp('synk-r4-ga1b')));
  const lstat = fs.lstatSync; let n = 0; let fake = null;
  fs.lstatSync = function spy(p, ...a) {
    const r = lstat.call(this, p, ...a);
    if (path.resolve(String(p)) === d && ++n === 2) { fs.renameSync(d, `${d}-moved`); fs.mkdirSync(d); write(d, 'run-owner.json', JSON.stringify({ ownerToken: 't' })); fake = write(d, 'keep.txt', 'keep'); }
    return r;
  };
  try { res = loop.safeCleanupOwnedDir(d, st, 't'); } finally { fs.lstatSync = lstat; }
  assert.deepEqual([res, !!fake && fs.existsSync(fake), fs.existsSync(path.join(`${d}-moved`, 'w/x/b.txt'))], ['preserved', true, true]);
});

test('[GA2] unshare 래퍼는 읽기 전용 마운트를 마친 뒤 cwd를 새 마운트에서 다시 열고 exec 한다', () => {
  const [, args] = loop.posixWrapArgv({ kind: 'unshare', exe: 'unshare', setpriv: 'setpriv' }, ['/repo'], ['/repo/.tmp/w'], ['node', 'x.js']);
  const script = args[args.indexOf('-c') + 1];
  assert.match(script, /mount -o remount,bind,ro "\$1"; \} \|\| exit 126; shift; n=\$\(\(n-1\)\); done; cd -- "\$\(pwd -P\)" \|\| exit 126; exec "\$@"$/);
});

test('[GA3 · GA5] 도우미가 없으면 호출자 env의 SYNK_LOOP_* 위장 키를 지우고 부재를 승계하며, { ...process.env }도 허가 키만 넘긴다', async () => {
  const probe = "const cp=require('child_process');let ext;try{cp.execFileSync(process.platform==='win32'?'cmd.exe':'/bin/echo',process.platform==='win32'?['/d','/c','echo hi']:['hi'],{stdio:'pipe'});ext='ran'}catch(e){ext=e.code}process.stdout.write(JSON.stringify({keys:Object.keys(process.env).filter((k)=>/^(SYNK_LOOP_|GH_PAT$|OK_VAR$)/i.test(k)),ext}))";
  const FAKE = { SYNK_LOOP_LOWIL_HELPER: JSON.stringify({ exe: process.execPath, args: ['-e', '0'] }), SYNK_LOOP_POSIX_HELPER: JSON.stringify({ kind: 'bwrap', exe: '/bin/true' }), GH_PAT: 'ghp_secret', OK_VAR: '1' };
  let seen = null;
  const r = await loopRun(makeRepo(), async ({ workDir }) => {
    seen = JSON.parse(spawnSync(process.execPath, ['-e', probe], { cwd: workDir, env: { ...process.env, ...FAKE }, encoding: 'utf8' }).stdout);
    return { ok: true };
  }, undefined, { lowIntegrity: false });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.deepEqual([seen.keys.filter((k) => /HELPER$|^GH_PAT$|^OK_VAR$/i.test(k)), seen.ext], [[], 'EACCES']);
  assert.ok(seen.keys.includes('SYNK_LOOP_PROTECT_ROOT'), JSON.stringify(seen));
  const env = loop.childEnv({ ...process.env, ...FAKE });
  assert.deepEqual(['GH_PAT', 'OK_VAR'].filter((k) => k in env), []);
  assert.equal(loop.childEnv({ GH_PAT: 'ghp_x' }, undefined, ['GH_PAT']).GH_PAT, 'ghp_x');
  assert.equal('MY_URL' in loop.childEnv({ MY_URL: 'https://u:p@h/x' }, undefined, ['MY_URL']), false, '허가 키라도 인증 URL 값은 막는다');
});

test('[GA4] 브리지 DLL은 PowerShell 7에서 디스크 없이 메모리로 컴파일하고, 반사 구조가 BRIDGE_CS와 다르면 거부한다', { skip: process.platform !== 'win32' && 'Windows 전용' }, () => {
  const spec = loop.bridgeSpec();
  assert.ok(spec.public.includes('RemoveTree') && spec.pinvoke.includes('ntdll.dll!NtCreateFile'), JSON.stringify(spec));
  const top = tmp('synk-r4-ga4');
  assert.throws(() => loop.compileBridgeBytes({ exe: 'powershell.exe', major: '5' }, top), /requires PowerShell 7\+ in-memory Roslyn/); // r5 GA2·CA1: 5.1 디스크 경로로 내려가지 않는다
  const pwsh = spawnSync('pwsh', ['-NoProfile', '-Command', '1'], { windowsHide: true }).status === 0;
  if (!pwsh) return;
  const r = loop.compileBridgeBytes({ exe: 'pwsh', major: '7' }, top);
  assert.equal(require('node:crypto').createHash('sha256').update(r.bytes).digest('hex'), r.sha);
  assert.deepEqual([r.mode, fs.readdirSync(top)], ['memory', []]);
  assert.equal(loop.bridgeManifestOk({ ...r.manifest, types: [...r.manifest.types, 'Microsoft.CodeAnalysis.EmbeddedAttribute', 'System.Runtime.CompilerServices.RefSafetyRulesAttribute'] }), true); // r5 CA2
  assert.equal(loop.bridgeManifestOk(r.manifest), true);
  for (const bad of [{ ...r.manifest, pinvoke: [...r.manifest.pinvoke, 'kernel32.dll!DeleteFileW'] }, { ...r.manifest, public: r.manifest.public.filter((x) => x !== 'RemoveTree') },
    { ...r.manifest, types: [...r.manifest.types, 'Evil'] }, { ...r.manifest, il: '' }]) assert.equal(loop.bridgeManifestOk(bad), false, JSON.stringify(bad).slice(0, 200));
});

test('[GA6] 동결 지문과 반입 계획은 동결 복사 때 한 번 읽은 바이트의 맵에서만 만든다', () => {
  const src = tmp('synk-r4-ga6'); const dst = path.join(tmp('synk-r4-ga6d'), 'frozen');
  write(src, 'lib/a.mjs', 'A2'); write(src, 'lib/new.mjs', 'N'); write(src, 'lib/same.mjs', 'S'); write(src, '.git/HEAD', 'ref'); write(src, '.synk-tmp/t', 'x');
  const reads = []; const rf = fs.readFileSync;
  fs.readFileSync = function spy(p, ...a) { reads.push(path.relative(src, String(p)).replace(/\\/g, '/')); return rf.call(this, p, ...a); };
  let map;
  try { map = loop.freezeSnapshot(src, dst, (m) => (m & 0o777) & ~0o222); } finally { fs.readFileSync = rf; }
  assert.deepEqual(reads.sort(), ['lib/a.mjs', 'lib/new.mjs', 'lib/same.mjs']);
  assert.deepEqual([...map.keys()].sort(), ['lib/a.mjs', 'lib/new.mjs', 'lib/same.mjs']);
  for (const [rel, v] of map) assert.equal(v.hash, sha(read(dst, rel)), rel);
  assert.deepEqual([fs.existsSync(path.join(dst, '.git/HEAD')), fs.existsSync(path.join(dst, '.synk-tmp'))], [true, false]);
  const base = new Map([['lib/a.mjs', sha('A1')], ['lib/same.mjs', sha('S')], ['lib/gone.mjs', sha('G')]]);
  assert.deepEqual(loop.planFrozenChanges(base, map).map((c) => [c.rel, c.op, c.sourceHash ?? null]),
    [['lib/a.mjs', 'MODIFY', sha('A2')], ['lib/gone.mjs', 'DELETE', null], ['lib/new.mjs', 'CREATE', sha('N')]]);
});

test('[GA7] Red 시험은 호출마다 수정 전 기준본의 새 사본에서 돌고, 시험이 대상 코드를 건드리면 그 Red 결과를 버린다(test_mutated_targets)', async () => {
  const touch = "fs.lutimesSync(new URL('../lib/sum.mjs', import.meta.url), new Date(0), new Date(0));\n  ";
  const MUT = R2G_TEST(`${touch}assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');\n  t.diagnostic('[REPRO_PASS:F1:two-plus-three]');`).replace("import assert from 'node:assert/strict';", "import assert from 'node:assert/strict';\nimport fs from 'node:fs';");
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(makeRepo()), ...scenario((w) => { write(w, 'lib/sum.mjs', FIX_SUM); write(w, 'tests/sum-f1.test.mjs', MUT); }) });
  assert.deepEqual([r.code, r.reason, r.detail && r.detail.stage, r.detail && r.detail.files], [EXIT.SCOPE, 'test_mutated_targets', 'red', ['lib/sum.mjs']], JSON.stringify(r.detail || r.log).slice(0, 2000));
});

test('[GA8 · r6 GA2] Node 시험은 삭제된 대상 파일을 잠깐 만들 수 없고, 셸 자식이 그 경로에 잠깐 만들었다 지운 것도 잡는다', async () => {
  const PROBE = (body) => `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';\ntest('삭제 대상 임시 생성', () => {\n  ${body}\n});\n`;
  const run = (body) => { const repo = makeRepo(); write(repo, 'lib/old.mjs', 'export const old = 1;\n');
    return [repo, loopRun(repo, async ({ workDir }) => { fs.rmSync(path.join(workDir, 'lib/old.mjs')); write(workDir, 'tests/sum-f1.test.mjs', PROBE(body)); return { ok: true }; }, undefined, { allowedPaths: ['lib/old.mjs'] })]; };
  let [repo, p] = run("const u = new URL('../lib/old.mjs', import.meta.url); let made = false;\n  try { fs.writeFileSync(u, 'export const old = 2;'); made = true; fs.unlinkSync(u); } catch {}\n  fs.writeFileSync(new URL('../.synk-tmp/ok.txt', import.meta.url), 'ok');\n  assert.equal(made, false, '삭제된 대상 경로에 임시 모듈을 만들었다');");
  let r = await p;
  assert.deepEqual([r.code, fs.existsSync(path.join(repo, 'lib/old.mjs'))], [EXIT.PASS, false], JSON.stringify(r.detail || r.log).slice(0, 2000));
  // r6 GA1: 대상 파일의 부모 폴더 시각 변화만으로는 거부하지 않는다 — 대신 하위 경로의 삭제 예정 파일을 셸 자식이 잠깐 만들었다 지우면 감시 프로세스가 잡는다
  [repo, p] = run("const r = spawnSync(process.platform === 'win32' ? 'cmd' : 'sh', process.platform === 'win32' ? ['/d', '/c', 'cd lib && echo x> old.mjs && del old.mjs'] : ['-c', 'echo x > lib/old.mjs && rm lib/old.mjs'], { encoding: 'utf8' });\n  assert.equal(r.status, 0, String(r.stderr));");
  r = await p;
  assert.deepEqual([r.code, r.reason, r.detail && r.detail.stage, r.detail && r.detail.files], [EXIT.SCOPE, 'targets_modified_after_freeze', 'tests', ['lib/old.mjs']], JSON.stringify(r.detail || r.log).slice(0, 2000));
  assert.ok(fs.existsSync(path.join(repo, 'lib/old.mjs')));
});

test('[GA9 · CA1] assert.throws · rejects의 검증 함수 단언은 세고, Array.from이 아닌 from(…, fn)의 함수 단언은 세지 않는다', () => {
  const info = (src) => loop.astTestInfo(src).cases.get('a');
  assert.equal(info("test('a', () => { assert.throws(() => { throw new Error('x'); }, (e) => { assert.ok(e); return true; }); });"), 2);
  assert.equal(info("test('a', async () => { await assert.rejects(Promise.reject(new Error('x')), (e) => { assert.ok(e); return true; }); });"), 2);
  assert.equal(info("test('a', () => { const check = () => { assert.ok(1 + 1); }; Buffer.from([1], check); });"), 0);
  assert.equal(info("test('a', () => { const check = () => { assert.ok(1 + 1); }; Array.from([1], check); });"), 1);
  const base = tmp('synk-r4-ca1'); const w = tmp('synk-r4-ca1w');
  write(base, 'tests/v.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('a', () => { assert.throws(() => { throw new Error('x'); }, (e) => { assert.ok(e); return true; }); });\n");
  write(w, 'tests/v.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('a', () => { assert.throws(() => { throw new Error('x'); }, (e) => { return true; }); });\n");
  assert.deepEqual(loop.analyzeTestWeakening(base, w, ['tests/v.test.mjs']).map((x) => x.why), ['fewer_assertions']);
});

test('[GA10] 구문 분석 실패 폴백도 세미콜론 없는 앞 문장 뒤 줄의 시험은 최상위로 보고, 무중괄호 제어문 · 식 연속은 뺀다', () => {
  const tail = '\n@@@ 구문 오류\n';
  for (const head of ["import test from 'node:test'\n", "foo()\n", "const x = require('y')\n// 주석\n"]) assert.equal(loop.hasTopLevelTest(`${head}test('[F1] a', () => {})${tail}`, 'F1'), true, head);
  for (const head of ['if (x)\n', 'while (a(b))\n', 'for await (const x of y)\n', 'with (o)\n', 'switch (k)\n', 'else\n', 'do\n', 'const a = 1 +\n', 'const f = () =>\n', 'foo(); if (a)\n']) {
    assert.equal(loop.hasTopLevelTest(`${head}test('[F1] a', () => {})${tail}`, 'F1'), false, head);
  }
});

test('[GA11] 셸 낱말 가르기는 따옴표 밖 줄바꿈을 다중 명령(null)으로 보고, 공백은 스페이스 · 탭만 가른다', () => {
  for (const win of [false, true]) {
    assert.equal(loop.splitShellWords('node a.js\nnode b.js', {}, win), null);
    assert.equal(loop.splitShellWords('node a.js\r\nnode b.js', {}, win), null);
    assert.deepEqual(loop.splitShellWords('node\ta.js  b', {}, win), ['node', 'a.js', 'b']);
  }
  assert.deepEqual(loop.splitShellWords('node -e "a\nb"', {}, false), ['node', '-e', 'a\nb']);
});

// ───────────── r5 아스트라 · 페이블 지적(GA1~GA20 · CA1~CA8) 회귀 시험 ─────────────

test('[r5 GA1 · GA8 · GA11] POSIX 정리는 실행 폴더와 안 항목을 아무것도 지우지 않고 보존한다', { skip: process.platform === 'win32' && 'POSIX 전용' }, () => {
  const d = fs.mkdtempSync(path.join(tmp('synk-r5-ga1'), 'exec-')); write(d, 'run-owner.json', JSON.stringify({ ownerToken: 't' })); write(d, 'w/a.txt', 'a');
  assert.deepEqual([loop.safeCleanupOwnedDir(d, fs.lstatSync(d, { bigint: true }), 't'), fs.existsSync(path.join(d, 'w/a.txt'))], ['preserved', true]);
});

test('[r5 GA3] 인프로세스 워커의 Node 자식은 루프의 읽기 전용 리졸버 · 쓰기 감시 NODE_OPTIONS를 받고, 호출자가 덧붙인 바깥 플래그는 받지 않는다', async () => {
  let seen = '';
  const r = await loopRun(makeRepo(), async ({ workDir, env }) => {
    seen = spawnSync(process.execPath, ['-e', 'process.stdout.write(process.env.NODE_OPTIONS || "")'], { cwd: workDir, env: { ...env, NODE_OPTIONS: '--max-old-space-size=77' }, encoding: 'utf8' }).stdout;
    write(workDir, 'lib/sum.mjs', FIX_SUM); return { ok: true };
  });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r).slice(0, 1500));
  assert.match(seen, /cjs-readonly-resolver/);
  assert.match(seen, /data:text\/javascript;base64/);
  assert.doesNotMatch(seen, /max-old-space-size=77/);
});

test('[r5 GA4] 시험은 사본 루트에 대상 밖 산출물을 쓸 수 있고, 검증 대상 파일 수정은 막힌다', async () => {
  const PROBE = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\ntest('대상 밖 산출물', () => {\n  const p = new URL('../low-probe.txt', import.meta.url); fs.writeFileSync(p, 'low'); fs.unlinkSync(p);\n  assert.throws(() => fs.writeFileSync(new URL('../lib/sum.mjs', import.meta.url), 'x'), { code: 'EACCES' });\n  assert.throws(() => fs.renameSync(new URL('../lib', import.meta.url), new URL('../lib2', import.meta.url)), { code: 'EACCES' });\n});\n";
  const repo = makeRepo();
  const r = await loopRun(repo, async ({ workDir }) => { write(workDir, 'lib/sum.mjs', FIX_SUM); write(workDir, 'tests/sum-f1.test.mjs', PROBE); return { ok: true }; });
  assert.deepEqual([r.code, read(repo, 'lib/sum.mjs'), read(repo, 'low-probe.txt')], [EXIT.PASS, FIX_SUM, null], JSON.stringify(r.detail || r.log).slice(0, 2000));
});

test('[r5 GA5 · GA10 · GA20] throws · rejects의 두 번째 인자는 Node 단언 API일 때만 실행된 콜백으로 센다', () => {
  const info = (src) => loop.astTestInfo(src).cases.get('a');
  const chk = "const check = () => { assert.ok(1 + 1); return true; };";
  assert.equal(info(`test('a', () => { ${chk} const obj = { throws() {} }; obj.throws(() => {}, check); });`), 0);
  assert.equal(info(`test('a', async () => { ${chk} const obj = { rejects() {} }; await obj.rejects(Promise.resolve(), check); });`), 0);
  assert.equal(info(`test('a', () => { ${chk} strict.throws(() => { throw new Error('x'); }, check); });`), 2); // r6: 선언 없는 strict는 Node 단언 객체 — 호출 자체도 단언
  assert.equal(info(`test('a', (t) => { ${chk} t.assert.throws(() => { throw new Error('x'); }, check); });`), 2);
  assert.equal(info(`test('a', async () => { ${chk} await assert.strict.rejects(Promise.reject(new Error('x')), check); });`), 2);
  // r6 GA3: 출처 없는 맨 이름 throws는 단언 API가 아니다(검증 함수를 실행된 것으로 보지 않는다), node:assert에서 가져온 throws는 센다
  assert.equal(info(`test('a', () => { ${chk} throws(() => { throw new Error('x'); }, check); });`), 0);
  assert.equal(info(`import { throws } from 'node:assert/strict';\ntest('a', () => { ${chk} throws(() => { throw new Error('x'); }, check); });`), 2);
  assert.equal(info(`import { throws } from 'node:assert/strict';\ntest('a', () => { function throws(fn, v) { globalThis._s = v; } ${chk} throws(() => {}, check); });`), 0);
});

test('[r5 GA6] 표준 TypedArray.from의 매핑 함수 단언은 세고, Buffer.from은 계속 뺀다', () => {
  const info = (src) => loop.astTestInfo(src).cases.get('a');
  for (const T of ['Uint8Array', 'Float64Array', 'BigInt64Array']) assert.equal(info(`test('a', () => { const check = (x) => { assert.ok(1 + 1); return x; }; ${T}.from([1], check); });`), 1, T);
  assert.equal(info("test('a', () => { const check = () => { assert.ok(1 + 1); }; Buffer.from([1], check); });"), 0);
});

test('[r5 GA7] 구문 분석 실패 폴백은 . · ?. 뒤 줄바꿈의 test(…)를 최상위 시험으로 보지 않는다', () => {
  const tail = '\n@@@ 구문 오류\n';
  for (const head of ['foo.\n', 'foo?.\n', 'a.b?.\n']) assert.equal(loop.hasTopLevelTest(`${head}test('[F1] a', () => {})${tail}`, 'F1'), false, head);
  assert.equal(loop.hasTopLevelTest(`foo()\ntest('[F1] a', () => {})${tail}`, 'F1'), true);
});

// ───────────── r6 아스트라 · 페이블 지적(GA1~GA8) 회귀 시험 ─────────────

test('[r6 GA1 · GA4] 검증 대상이 lib/sum.mjs 한 파일이면, 시험이 그 옆에 lib/report.tmp를 만들었다 지워도 통과한다', async () => {
  const BODY = [
    "const p = new URL('../lib/report.tmp', import.meta.url); fs.writeFileSync(p, 'r'); fs.unlinkSync(p);",
    "const sh = spawnSync(process.platform === 'win32' ? 'cmd' : 'sh', process.platform === 'win32' ? ['/d', '/c', 'cd lib && echo r> report.tmp && del report.tmp'] : ['-c', 'echo r > lib/report.tmp && rm lib/report.tmp'], { encoding: 'utf8' });",
    "assert.equal(sh.status, 0, String(sh.stderr));",
    "assert.throws(() => fs.writeFileSync(new URL('../lib/sum.mjs', import.meta.url), 'x'), { code: 'EACCES' });",
    "assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');",
    "t.diagnostic('[REPRO_PASS:F1:two-plus-three]');",
  ].join('\n  ');
  const SRC = R2G_TEST(BODY).replace("import assert from 'node:assert/strict';", "import assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';");
  const repo = makeRepo();
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { allowedPaths: ['lib/sum.mjs'] }), ...scenario((w) => { write(w, 'lib/sum.mjs', FIX_SUM); write(w, 'tests/sum-f1.test.mjs', SRC); }) });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r.detail || r.log).slice(0, 3000));
  assert.deepEqual([read(repo, 'lib/sum.mjs'), read(repo, 'lib/report.tmp')], [FIX_SUM, null]);
  assert.ok(r.log.some((l) => l.step === 'red_to_green'), 'Red·Green 동기 시험을 거쳤다');
});

test('[r6 GA2] 사본 루트의 삭제 예정 파일을 Green 시험의 셸 자식이 잠깐 만들었다 지우면 targets_modified_after_freeze로 막는다', async () => {
  const BODY = [
    "const gone = new URL('../gone.mjs', import.meta.url);",
    "if (!fs.existsSync(gone)) { const sh = spawnSync(process.platform === 'win32' ? 'cmd' : 'sh', process.platform === 'win32' ? ['/d', '/c', 'echo x> gone.mjs && del gone.mjs'] : ['-c', 'echo x > gone.mjs && rm gone.mjs'], { encoding: 'utf8' }); assert.equal(sh.status, 0, String(sh.stderr)); assert.equal(fs.existsSync(gone), false); }",
    "assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');",
    "t.diagnostic('[REPRO_PASS:F1:two-plus-three]');",
  ].join('\n  ');
  const SRC = R2G_TEST(BODY).replace("import assert from 'node:assert/strict';", "import assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';");
  const repo = makeRepo(); write(repo, 'gone.mjs', 'export const gone = 1;\n');
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { allowedPaths: ['lib', 'gone.mjs'] }), ...scenario((w) => { write(w, 'lib/sum.mjs', FIX_SUM); write(w, 'tests/sum-f1.test.mjs', SRC); fs.rmSync(path.join(w, 'gone.mjs')); }) });
  assert.deepEqual([r.code, r.reason, r.detail && r.detail.stage, r.detail && r.detail.files], [EXIT.SCOPE, 'targets_modified_after_freeze', 'green', ['gone.mjs']], JSON.stringify(r.detail || r.log).slice(0, 3000));
  assert.deepEqual([read(repo, 'gone.mjs'), read(repo, 'lib/sum.mjs')], ['export const gone = 1;\n', 'export function sum(a, b) {\n  return a - b;\n}\n']);
});

test('[r6 GA3 · GA5~GA8] throws · rejects 검증 함수는 node:assert 바인딩(별칭 포함)일 때만 세고, 지역 동명 함수는 세지 않는다', () => {
  const info = (src) => loop.astTestInfo(src).cases.get('a');
  const LOCAL = (call) => `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('a', () => {\n  function throws(fn, check) { globalThis._s = check; }\n  const check = () => { assert.ok(1 + 1); return true; };\n  throws(() => {}, check);${call}\n});\n`;
  assert.equal(info(LOCAL('')), 0, '지역 throws에 넘긴 검증 함수는 실행되지 않는다');
  assert.equal(info(LOCAL('\n  check();')), 1);
  const [base, w] = [tmp('synk-r6-ga3b'), tmp('synk-r6-ga3w')];
  write(base, 'tests/v.test.mjs', LOCAL('\n  check();')); write(w, 'tests/v.test.mjs', LOCAL(''));
  assert.deepEqual(loop.analyzeTestWeakening(base, w, ['tests/v.test.mjs']).map((x) => x.why), ['fewer_assertions'], 'check() 호출 삭제를 단언 감소로 잡는다');
  const objFake = `test('a', () => { const assert = { throws(fn, v) { globalThis._s = v; } }; const check = () => { globalThis.n = 1; strict.ok(1); return true; }; assert.throws(() => {}, check); });`;
  assert.equal(info(objFake), 1, '지역 객체 assert.throws의 검증 함수는 세지 않는다(호출 자체만 예전 규칙으로 센다)');
  const ALIAS = `import test from 'node:test';\nimport myAssert, { throws as th } from 'node:assert/strict';\ntest('a', () => {\n  const check = (e) => { myAssert.ok(e); return true; };\n  myAssert.throws(() => { throw new Error('x'); }, check);\n  th(() => { throw new Error('y'); }, check);\n});\n`;
  assert.equal(info(ALIAS), 3, 'myAssert.throws · th · 검증 함수 안의 myAssert.ok');
  const [b2, w2] = [tmp('synk-r6-ga5b'), tmp('synk-r6-ga5w')];
  write(b2, 'tests/v.test.mjs', ALIAS); write(w2, 'tests/v.test.mjs', ALIAS.replace('myAssert.ok(e); ', ''));
  assert.deepEqual(loop.analyzeTestWeakening(b2, w2, ['tests/v.test.mjs']).map((x) => x.why), ['fewer_assertions'], '별칭 검증 함수 안의 단언 삭제를 잡는다');
  const REQ = `const a = require('assert'); const { throws: t2, strict: s } = require('node:assert'); const ss = a.strict;\ntest('a', async () => {\n  const check = (e) => { a.ok(e); return true; };\n  t2(() => { throw new Error('x'); }, check);\n  await s.rejects(Promise.reject(new Error('y')), check);\n  ss.doesNotThrow(() => {});\n});\n`;
  assert.equal(info(REQ), 4, 'require 별칭 · 구조분해 · .strict 별칭');
  assert.equal(info(`test('a', (ctx) => { const check = () => { assert.ok(1); return true; }; ctx.assert.throws(() => { throw new Error('x'); }, check); });`), 2, '시험 맥락 ctx.assert');
});

// ───────────── r7 아스트라 지적(GA1~GA13) 회귀 시험 ─────────────

test('[r7 GA1 · GA8 · GA12] 단언 바인딩은 스코프별 — 다른 시험의 지역 th는 가져온 th를 지우지 않고, 매개변수 th(구조분해 · 기본값 · 나머지 포함)는 가린다', () => {
  const info = (src, k = 'a') => loop.astTestInfo(src).cases.get(k);
  const H = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { throws as th } from 'node:assert/strict';\n";
  const chk = 'const check = (e) => { assert.ok(e); return true; };';
  const A = `${H}test('a', () => { ${chk} th(() => { throw new Error('x'); }, check); });\ntest('b', () => { function th() {} th(); });\n`;
  assert.equal(info(A), 2, '시험 b의 지역 함수 th가 시험 a의 가져온 th를 지우지 않는다');
  const [b1, w1] = [tmp('synk-r7-ga1b'), tmp('synk-r7-ga1w')];
  write(b1, 'tests/v.test.mjs', A); write(w1, 'tests/v.test.mjs', A.replace('assert.ok(e); ', ''));
  assert.deepEqual(loop.analyzeTestWeakening(b1, w1, ['tests/v.test.mjs']).map((x) => x.why), ['fewer_assertions'], '검증 함수 안 단언 삭제를 잡는다');
  for (const p of ['(th)', '({ th })', '([th])', '(th = null)', '(...th)', '({ x: { th } })', 'function (th)']) {
    const fn = p.startsWith('function') ? `${p} { th(() => {}, check); }` : `${p} => { th(() => {}, check); }`;
    assert.equal(info(`${H}test('a', () => { ${chk} const run = ${fn}; run(); });`), 0, `매개변수 ${p}로 가린 th는 Node 단언이 아니다`);
  }
  assert.equal(info(`${H}test('a', () => { ${chk} { let th = (f, v) => {}; th(() => {}, check); } });`), 0, '블록 let');
  assert.equal(info(`${H}test('a', () => { ${chk} try { throw 1; } catch (th) { th(() => {}, check); } });`), 0, 'catch 매개변수');
  assert.equal(info(`${H}describe('d', () => { function th() {} test('a', () => { ${chk} th(() => {}, check); }); });`), 0, '바깥 describe의 지역 함수');
  assert.equal(info(`test('a', () => { const a = require('node:assert/strict'); const check = () => { a.ok(1); return true; }; a.throws(() => { throw new Error('x'); }, check); });`), 2, '스코프 안 단언 require는 그 스코프의 단언 바인딩');
});

test('[r7 GA2 · GA10 · GA11 · GA13] x.assert.throws는 시험 콜백 첫 매개변수(TestContext)일 때만 — makeFixture()가 준 ctx는 아니다', () => {
  const info = (src) => loop.astTestInfo(src).cases.get('a');
  const H = "import test from 'node:test';\nimport assert from 'node:assert/strict';\n";
  const chk = 'const check = (e) => { assert.ok(e); return true; };';
  assert.equal(info(`${H}test('a', () => { ${chk} const ctx = makeFixture(); ctx.assert.throws(() => {}, check); });`), 0, '일반 객체 ctx');
  assert.equal(info(`${H}test('a', (t) => { ${chk} t.assert.throws(() => { throw new Error('x'); }, check); });`), 2, '(t) => t.assert.throws');
  assert.equal(info(`${H}it('a', async function (ctx) { ${chk} ctx.assert.throws(() => { throw new Error('x'); }, check); });`), 2, 'it(…, function (ctx))');
  assert.equal(info(`${H}test('a', (t, done) => { ${chk} done.assert.throws(() => {}, check); });`), 0, '두 번째 매개변수');
  assert.equal(info(`${H}test('a', (ctx) => { ${chk} ctx = makeFixture(); ctx.assert.throws(() => {}, check); });`), 0, '재할당한 ctx');
  assert.equal(info(`${H}test('a', (ctx) => { ${chk} const f = (ctx) => { ctx.assert.throws(() => {}, check); }; f(makeFixture()); });`), 0, '안쪽 매개변수로 가린 ctx');
  assert.equal(info(`${H}test('a', async (t) => { await t.test('s', (t2) => { ${chk} t2.assert.throws(() => { throw new Error('x'); }, check); }); });`), 2, '하위 시험 t.test의 TestContext');
  const SRC = (call) => `${H}test('a', () => {\n  ${chk}\n  const ctx = makeFixture();\n  ctx.assert.throws(() => {}, check);${call}\n});\n`;
  const [b, w] = [tmp('synk-r7-ga2b'), tmp('synk-r7-ga2w')];
  write(b, 'tests/v.test.mjs', SRC('\n  check(new Error("x"));')); write(w, 'tests/v.test.mjs', SRC(''));
  assert.deepEqual(loop.analyzeTestWeakening(b, w, ['tests/v.test.mjs']).map((x) => x.why), ['fewer_assertions'], '검증 함수 실제 호출 삭제를 잡는다');
});

const watchDir = () => { const d = tmp('synk-r7-watch'); write(d, 'lib/sum.mjs', 'x'); return d; };
const dirId = (p) => { const s = fs.lstatSync(p, { bigint: true }); return `${s.dev}:${s.ino}`; };
const shIn = (cwd, win, posix) => spawnSync(process.platform === 'win32' ? 'cmd' : 'sh', process.platform === 'win32' ? ['/d', '/c', win] : ['-c', posix], { cwd, encoding: 'utf8' });

test('[r7 GA3 · GA7] 감시는 Windows에서 대소문자를 가리지 않는다 — GONE.MJS의 잠깐 출현도 gone.mjs 적중', { skip: process.platform !== 'win32' && 'Windows 대소문자 비구분 전용' }, async () => {
  const d = watchDir(); const w = loop.startMissingWatcher(d, ['gone.mjs']);
  assert.equal(shIn(d, 'echo x> GONE.MJS && del GONE.MJS').status, 0);
  assert.equal(w.finish(), 'gone.mjs');
  const BODY = [
    "const gone = new URL('../gone.mjs', import.meta.url);",
    "if (!fs.existsSync(gone)) { const sh = spawnSync('cmd', ['/d', '/c', 'echo x> GONE.MJS && del Gone.mjs'], { encoding: 'utf8' }); assert.equal(sh.status, 0, String(sh.stderr)); assert.equal(fs.existsSync(gone), false); }",
    "assert.equal(sum(2, 3), 5, '[REPRO:F1:two-plus-three]');",
    "t.diagnostic('[REPRO_PASS:F1:two-plus-three]');",
  ].join('\n  ');
  const SRC = R2G_TEST(BODY).replace("import assert from 'node:assert/strict';", "import assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';");
  const repo = makeRepo(); write(repo, 'gone.mjs', 'export const gone = 1;\n');
  const r = await loop.runWorkerReviewLoop({ ...baseOpts(repo, { allowedPaths: ['lib', 'gone.mjs'] }), ...scenario((x) => { write(x, 'lib/sum.mjs', FIX_SUM); write(x, 'tests/sum-f1.test.mjs', SRC); fs.rmSync(path.join(x, 'gone.mjs')); }) });
  assert.deepEqual([r.code, r.reason, r.detail && r.detail.stage, r.detail && r.detail.files], [EXIT.SCOPE, 'targets_modified_after_freeze', 'green', ['gone.mjs']], JSON.stringify(r.detail || r.log).slice(0, 3000));
  assert.equal(read(repo, 'gone.mjs'), 'export const gone = 1;\n');
});

test('[r7 GA4 · GA7 · GA9] 감시 등록이 하나라도 실패하면 READY 없이 missing_watch_unavailable(13)로 시험하지 않는다', () => {
  const d = watchDir();
  assert.throws(() => loop.startMissingWatcher(d, ['gone.mjs'], {}, { failWatch: true }), (e) => e instanceof loop.LoopExit && e.exitCode === EXIT.SCOPE && e.reason === 'missing_watch_unavailable' && /ENOSPC/.test(String(e.detail.error)));
  assert.throws(() => loop.startMissingWatcher(d, [], { lib: dirId(path.join(d, 'lib')) }, { failWatch: true }), (e) => e.reason === 'missing_watch_unavailable', '상위 폴더 감시만 걸 때도 같다');
  assert.equal(fs.existsSync(`${d}.loop-watch-ready`), false);
  const w = loop.startMissingWatcher(d, ['gone.mjs']); assert.equal(w.finish(), null, '정상 등록이면 적중 없이 끝난다');
});

test('[r7 GA5] 개별 대상의 상위 폴더는 형제 산출물은 허용하고, 시험 중 잠깐 바꿔치기했다 되돌려도 잡는다', () => {
  let d = watchDir(); let w = loop.startMissingWatcher(d, [], { lib: dirId(path.join(d, 'lib')) });
  fs.writeFileSync(path.join(d, 'lib/report.tmp'), 'r'); fs.unlinkSync(path.join(d, 'lib/report.tmp'));
  assert.equal(shIn(d, 'cd lib && echo r> report2.tmp && del report2.tmp', 'echo r > lib/report2.tmp && rm lib/report2.tmp').status, 0);
  assert.equal(w.finish(), null, '형제 산출물 생성 · 삭제는 통과');
  d = watchDir(); const before = dirId(path.join(d, 'lib')); w = loop.startMissingWatcher(d, [], { lib: before });
  fs.renameSync(path.join(d, 'lib'), path.join(d, 'lib_x')); write(d, 'lib/sum.mjs', 'fake'); fs.rmSync(path.join(d, 'lib'), { recursive: true }); fs.renameSync(path.join(d, 'lib_x'), path.join(d, 'lib'));
  assert.equal(dirId(path.join(d, 'lib')), before, '되돌린 뒤의 dev:ino는 같다 — 전후 대조만으로는 못 잡는 경우');
  assert.equal(w.finish(), 'lib', '감시 프로세스가 상위 폴더 이름 바뀜을 잡는다');
  d = watchDir(); w = loop.startMissingWatcher(d, [], { lib: dirId(path.join(d, 'lib')) });
  fs.renameSync(path.join(d, 'lib'), path.join(d, 'lib_old')); write(d, 'lib/sum.mjs', 'x');
  assert.equal(w.finish(), 'lib', '다른 폴더로 교체');
});

test('[r7 GA6 · GA9] 사본에 없는 상위 폴더를 만들어 형제 산출물을 쓰는 것은 통과하고, 그 안의 삭제 예정 파일이 잠깐이라도 생기면 막는다', async () => {
  let d = watchDir(); let w = loop.startMissingWatcher(d, ['gen/old.mjs']);
  fs.mkdirSync(path.join(d, 'gen')); fs.writeFileSync(path.join(d, 'gen/report.tmp'), 'r'); fs.unlinkSync(path.join(d, 'gen/report.tmp')); fs.rmdirSync(path.join(d, 'gen'));
  assert.equal(w.finish(), null, '없는 부모 폴더 생성만으로는 적중이 아니다');
  d = watchDir(); w = loop.startMissingWatcher(d, ['gen/old.mjs']);
  write(d, 'tmp_dir/old.mjs', 'x'); fs.renameSync(path.join(d, 'tmp_dir'), path.join(d, 'gen')); fs.rmSync(path.join(d, 'gen'), { recursive: true });
  assert.equal(w.finish(), 'gen/old.mjs', '이름 바꿔치기로 반입한 old.mjs');
  const PROBE = (body) => `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';\ntest('없는 부모 폴더', () => {\n  ${body}\n});\n`;
  const run = (body) => { const repo = makeRepo(); write(repo, 'gen/old.mjs', 'export const old = 1;\n');
    return [repo, loopRun(repo, async ({ workDir }) => { fs.rmSync(path.join(workDir, 'gen'), { recursive: true }); write(workDir, 'tests/sum-f1.test.mjs', PROBE(body)); return { ok: true }; }, undefined, { allowedPaths: ['gen/old.mjs'] })]; };
  let [repo, p] = run("fs.mkdirSync(new URL('../gen', import.meta.url), { recursive: true }); const f = new URL('../gen/report.tmp', import.meta.url); fs.writeFileSync(f, 'r'); fs.unlinkSync(f); assert.ok(true);");
  let r = await p;
  assert.deepEqual([r.code, fs.existsSync(path.join(repo, 'gen/old.mjs'))], [EXIT.PASS, false], JSON.stringify(r.detail || r.log).slice(0, 2000));
  [repo, p] = run("const r = spawnSync(process.platform === 'win32' ? 'cmd' : 'sh', process.platform === 'win32' ? ['/d', '/c', 'mkdir gen && cd gen && echo x> old.mjs && del old.mjs'] : ['-c', 'mkdir -p gen && echo x > gen/old.mjs && rm gen/old.mjs'], { encoding: 'utf8' });\n  assert.equal(r.status, 0, String(r.stderr));");
  r = await p;
  assert.deepEqual([r.code, r.reason, r.detail && r.detail.stage, r.detail && r.detail.files], [EXIT.SCOPE, 'targets_modified_after_freeze', 'tests', ['gen/old.mjs']], JSON.stringify(r.detail || r.log).slice(0, 2000));
  assert.ok(fs.existsSync(path.join(repo, 'gen/old.mjs')));
});
