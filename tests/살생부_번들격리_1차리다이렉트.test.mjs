// 살생부 1차 교차 검수 지적(GC6 · GD14~GD18 · GA1 · GA14 · GA17 · GA24 · GA30 · GA50~GA52) 시험: 리다이렉트 규칙 · 형제 HEAD 참조 · 원격 확인 자식 git
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  commitAll, git, makePair, purge, rules, run, tmp, write,
} from './lib/살생부판.mjs';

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
