// 살생부 1차 교차 검수 지적(GM1~GM4 · GC2~GC5) 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  dropAuditedHeadDynamic, git, makeL0Pair, makePair, purge, rules, run, runRetired, write, writeL0,
} from './lib/살생부판.mjs';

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
