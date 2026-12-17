// 살생부 4차 교차 검수 GA2~GA5(생성기 문법 검사 · 실제 출력 슬러그 · 첫 매칭) 시험. 혼자 몇 분 걸려 따로 둔다
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRELOAD, SB, commitAll, git, makePair, purge, rules, run, write,
} from './lib/살생부판.mjs';

test('[r4 GA2~GA5] 생성기 문법 검사 · 실제 출력 슬러그 · 첫 매칭 자리표 · vercel builds 입력', () => {
  const R = 'experiences/synk-legacy-redirects'; const B = `${R}/build.mjs`; const M = 'legacy_redirect_missing';
  const check = (files) => {
    const p = makePair();
    git(p.main, 'rm', '-r', '-q', '--cached', R); fs.rmSync(path.join(p.main, R), { recursive: true });
    for (const [rel, c] of Object.entries(files)) write(p.main, rel, c);
    const remoteCheckFn = commitAll(p);
    git(p.main, 'rm', '-r', '-q', SB);
    return rules(run(p, { targets: [SB], remoteCheckFn }));
  };
  const gen = (out) => `import fs from 'node:fs';\nconst MAP = { 'solo-backup': '/shift/', b: '/lab/' };\nfs.writeFileSync('_redirects', ${out});\n`;
  const rows = (src) => gen(`${src}.map(([k, v]) => \`/\${k} \${v} 301\`).join('\\n')`); const whole = rows('Object.entries(MAP)');
  const pkg = (b) => JSON.stringify({ scripts: { b } });
  // r6 GA3: `-r 경로`는 ./ 없이 쓰면 Node가 패키지 이름으로 찾아 실제 실행도 실패한다(MODULE_NOT_FOUND) — 실행기 옵션을 그대로 붙여 같은 결과를 낸다
  for (const [cmd, ok] of [[`node ${B}`, 1], [`node --import ./x.mjs ${B}`, 1], [`node --check ${B}`, 0], [`node -c ${B}`, 0], [`node -e 1 ${B}`, 0], [`node tools/keep.mjs ${B}`, 0], [`node --env-file ${B} tools/keep.mjs`, 0], [`node -r ${B} ${B}`, 0], [`node -r ./${B} ${B}`, 1], [`node --env-file=.env --title x ${B}`, 1], [`bun run --preload ${B} tools/keep.mjs`, 0], [`bun run ${B}`, 1], [`node run ${B}`, 0]]) assert.equal(check({ [B]: whole, 'package.json': pkg(cmd), ...PRELOAD }).includes(M), !ok, cmd);
  for (const [argv, ok] of [[`['${B}']`, 1], [`['--check', '${B}']`, 0], [`['--env-file', '${B}']`, 0], [`['--import', './x.mjs', '${B}']`, 1], [`[process.env.F, '${B}']`, 0]]) assert.equal(check({ [B]: whole, ...PRELOAD, 'package.json': '{}', 'tools/d.mjs': `import { execFileSync } from 'node:child_process';\nexecFileSync('node', ${argv});\n` }).includes(M), !ok, argv);
  // 운영 생성기와 같은 꼴: 매핑을 순회하며 이동 페이지를 쓴다
  const stub = "import fs from 'node:fs';\nconst LIST = [{ src: 'solo-backup/index.html', dest: '/shift/', hashMap: { '#a': '/b/' } }];\nfs.mkdirSync('solo-backup');\nfor (const item of LIST) fs.writeFileSync(item.src, `<meta http-equiv=\"refresh\" content=\"0; url=${item.dest}\">`);\n";
  for (const [code, ok] of [[stub, 1], [stub.replace('for (const item of LIST)', 'for (const item of [])'), 0], [gen("'/other /shift/ 301'"), 0], [gen("'/solo-backup /shift/ 301'"), 1], [gen("'/solo-backup /x 404\\n/solo-backup /shift/ 301'"), 0], [rows('Object.entries(MAP).filter(([k]) => k === "b")'), 0], [whole.replace('.join(', '.slice(1).join('), 0], [`${whole}throw new Error('x');`, 0], [whole.replace("'_redirects'", "'../_redirects'"), 0], ["import fs from 'node:fs';\nfs.cpSync(new URL('./rules.txt', import.meta.url), '_redirects');\n", 1]]) assert.equal(check({ [B]: code, [`${R}/rules.txt`]: '/solo-backup /shift/ 301\n', 'package.json': pkg(`node ${B}`) }).includes(M), !ok, code);
  const ok = (text, rel = '_redirects') => purge.redirectRuleMatches(rel, text, 'solo-backup', (d) => !d.includes('solo-backup'));
  const good = '\n/solo-backup /shift/ 301\n';
  for (const [first, want] of [['/:slug /missing.html 404', false], ['/:path* /x 200', false], ['/experiences/:slug /x 404', false], ['/* /shift/ 301', true], ['/:slug /shift/', true], ['/:slug /new/:slug 301', false], ['/a/:slug /x 404', true], ['/solo-backup/:id /x 404', true], ['/experiences/:slug /shift/ 301\n/:slug /missing.html 404', false], ['/:slug /shift/ 301\n/experiences/* /x 200', false]]) assert.equal(ok(first + good), want, first);
  // r5 GA4: 필수 공개 주소 /solo-backup이 미매칭이면 /experiences/solo-backup의 301만으로는 통과하지 못한다
  for (const [only, want] of [['/experiences/:slug /shift/ 301', false], ['/experiences/:slug /shift/ 301\n/:slug /x 404', false], ['/experiences/:slug /shift/ 301\n/:slug /shift/ 301', true]]) assert.equal(ok(only), want, only);
  assert.equal(ok('[[redirects]]\nfrom = "/*"\nto = "/x"\nstatus = 200\n[[redirects]]\nfrom = "/solo-backup"\nto = "/shift/"\n', 'netlify.toml'), false);
  const vercel = (more) => check({ [`${R}/vercel.json`]: JSON.stringify({ redirects: [{ source: '/solo-backup', destination: '/shift/' }], ...more }, null, 1) });
  assert.deepEqual(vercel({ routes: [{ src: '/solo-backup/(.*)', status: 301, headers: { Location: '/shift/' } }] }), []);
  for (const more of [{ builds: [{ src: 'experiences/solo-backup/index.html', use: '@vercel/static' }] }, { routes: [{ src: '/solo-backup', dest: '/x' }] }]) assert.deepEqual(vercel(more), ['boundary_token']);
});
