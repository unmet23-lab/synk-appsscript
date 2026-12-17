// 살생부: qa 기록 제외 · 지시 문서와 실행 비트 · 동적 경로 조립 · --기존동적참조감사됨 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  dropAuditedHeadDynamic, git, makePair, rules, run, towardTarget, write,
} from './lib/살생부판.mjs';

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
