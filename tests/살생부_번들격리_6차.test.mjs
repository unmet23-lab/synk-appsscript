// 살생부 6차 교차 검수 지적(미확정 생성기 실행 · 실행기 옵션 · 로컬 모듈 로더 · 장기 하드웨어 조사 뒤 부정) 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SB, git, makePair, pairRm, purge, rules, run, write,
} from './lib/살생부판.mjs';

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
