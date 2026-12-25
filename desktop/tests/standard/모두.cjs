'use strict';
/* 표준을 고친 뒤 이 한 줄만 돌린다.  node desktop/tests/standard/모두.cjs [흔들기 판 수]
   상황 모두, 무작위로 흔들기, 일부러 망가뜨리기, 앱의 뼈대에 꽂기를 나란히 돌린다. 하나라도 걸리면 걸린 글을 보이고 1로 끝난다.
   흔들기는 돌릴 때마다 다른 차례로 흔든다. 걸리면 번호를 보이므로 같은 차례로 다시 흔들어 볼 수 있다 */
const fs = require('node:fs'), path = require('node:path'), {spawn} = require('node:child_process');
const TESTS = path.resolve(__dirname, '..'), seeds = Number(process.argv[2]) || 60, from = 1 + Math.floor(Math.random() * 1e6), here = f => path.join(__dirname, f);
const shake = (name, n) => [`${name} 흔들기 ${from}번부터`, [here('흔들기.cjs'), name, String(n), String(from)], /^통과 .*$/m];
/* 이름 | node에 줄 것 | 통과한 글 */
const JOBS = [
  ['일부러 망가뜨리기', [here('망가뜨리기.cjs')], /\d+가지 가운데 놓친 것 0.*/],
  shake('점검', seeds), shake('답장', Math.ceil(seeds / 3)), shake('장부', Math.ceil(seeds / 3)),
  ...['장부', '저장', '보내기', '이어짐', '점검', '지킴', '기록', '사이트'].map(g => ['상황 ' + g, [here('돌리기.cjs'), g], /\d+가지 가운데 실패 0.*/]),
  ...fs.readdirSync(TESTS).filter(f => /^solio-(?:standard-|card).*\.test\.cjs$/.test(f)).map(f => [f, ['--test', path.join(TESTS, f)], /pass \d+/]),
];
const run = args => new Promise(done => {
  let out = ''; const t0 = Date.now(), p = spawn(process.execPath, ['--no-warnings', ...args], {windowsHide: true});
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', code => done({code, out, s: ((Date.now() - t0) / 1000).toFixed(1)}));
});
(async () => {
  const t0 = Date.now(); let bad = 0, next = 0;
  await Promise.all(Array.from({length: 5}, async () => {
    while (next < JOBS.length) {
      const [name, args, pass] = JOBS[next++], r = await run(args), ok = r.code === 0 && pass.test(r.out);
      if (!ok) bad++;
      console.log(`${ok ? '통과' : '걸림'} ${name}: ${(pass.exec(r.out)?.[0] ?? '').slice(0, 220)} (${r.s}초)`);
      if (!ok) console.log(r.out.split('\n').filter(l => /^실패|^놓침|번: |Error|not ok|expected|actual|✖/.test(l)).slice(0, 14).map(l => '     ' + l.slice(0, 500)).join('\n') || r.out.slice(-1500));
    }
  }));
  console.log(`\n${bad ? '걸린 것 ' + bad : '모두 통과'}, ${((Date.now() - t0) / 1000).toFixed(0)}초`); process.exit(bad ? 1 : 0);
})();
