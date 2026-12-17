// 살생부 5차 교차 검수 지적(최종 게시 트리 · 실행 인자 · 게시 루트 · ZIP 디렉터리 항목 · 장기 하드웨어 조사) 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRELOAD, SB, git, iso, makePair, makeZip, purge, rules, run, tmp, write,
} from './lib/살생부판.mjs';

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
