// 시안 캡처: 저장소 뿌리에서 `node docs/디자인/synk.im_내홈_로그인_20261127/찍기.cjs`
// 1440 · 390 정지 캡처, 움직임 연속 캡처(낱장은 캡처/움직임/ 에, 띠는 찍은 뒤 띠.py 로 잇는다), 움직임 줄이기 · 가로 넘침 확인
const path = require('node:path'), fs = require('node:fs'), { pathToFileURL } = require('node:url');
const { chromium } = require(path.resolve(__dirname, '../../../node_modules/playwright'));
const out = path.join(__dirname, '캡처'), seq = path.join(out, '움직임');
fs.mkdirSync(seq, { recursive: true });
const url = (f, q = '') => pathToFileURL(path.join(__dirname, f)).href + q;
const report = [];
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const open = async (f, q, w, h, reduce) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: reduce ? 'reduce' : 'no-preference', hasTouch: w < 600, isMobile: w < 600 });
    const p = await c.newPage(); p.on('pageerror', e => report.push(`오류 ${f}: ${e.message}`));
    await p.goto(url(f, q)); return p;
  };
  const still = async (p, name, full) => { await p.screenshot({ path: path.join(out, name + '.png'), fullPage: !!full }); };
  const over = async (p, name) => { const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); report.push(`${name} 가로 넘침 ${d}`); };
  // 연속 캡처: 일을 시작한 뒤 정한 때(ms)마다 한 장
  const frames = async (p, name, start, times) => {
    const t0 = Date.now(); await start();
    for (const t of times) { const left = t - (Date.now() - t0); if (left > 0) await p.waitForTimeout(left); const late = Date.now() - t0 - t; if (late > 120) report.push(`늦게 찍힘 ${name} ${t}ms +${late}`); await p.screenshot({ path: path.join(seq, `${name}_${String(t).padStart(4, '0')}.png`) }); }
  };
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    for (const v of ['가', '나']) {
      // 로그인: 처음, 이메일 고름(비밀번호 칸), 다시 온 사람
      let p = await open(`로그인_${v}.html`, '?shot', w, h); await p.waitForTimeout(1800);
      await still(p, `로그인_${v}_${w}`); await over(p, `로그인_${v}_${w}`);
      await p.click('[data-v=email]'); await p.waitForTimeout(700); await p.fill('#mail', 'haneul@example.com'); await p.focus('#pw'); await p.waitForTimeout(500);
      await still(p, `로그인_${v}_${w}_이메일`); await over(p, `로그인_${v}_${w}_이메일`);
      await p.click('#go'); await p.waitForTimeout(300); await still(p, `로그인_${v}_${w}_빈칸알림`);
      await p.context().close();
      p = await open(`로그인_${v}.html`, '?shot&back', w, h); await p.waitForTimeout(1800); await still(p, `로그인_${v}_${w}_다시온사람`); await p.context().close();
      // 내 홈: 처음, 다른 곳 고름, 손님
      p = await open(`내홈_${v}.html`, '?shot', w, h); await p.waitForTimeout(1800);
      await still(p, `내홈_${v}_${w}`); await over(p, `내홈_${v}_${w}`);
      if (w < 600) { await p.evaluate(() => scrollTo(0, 9999)); await p.waitForTimeout(300); await still(p, `내홈_${v}_${w}_아래`); await p.evaluate(() => scrollTo(0, 0)); }
      await p.click(v === '가' ? '#c-world .strip' : '[data-v=world]'); await p.waitForTimeout(1300);
      await still(p, `내홈_${v}_${w}_WORLD고름`);
      if (w >= 600) { await p.click(v === '가' ? '#c-world [data-more]' : '#more'); await p.waitForTimeout(600); await still(p, `내홈_${v}_${w}_WORLD_QR`); }
      await p.context().close();
      p = await open(`내홈_${v}.html`, '?shot&guest', w, h); await p.waitForTimeout(1800); await still(p, `내홈_${v}_${w}_손님`); await p.context().close();
    }
  }
  // 움직임 연속 캡처(1440)
  const W = 1440, H = 900;
  for (const v of ['가', '나']) {
    const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
    await p.goto(url(`내홈_${v}.html`, '?shot')); await p.goto(url(`로그인_${v}.html`, '?shot&stay')); await p.waitForTimeout(800); // 글꼴과 그림을 먼저 데운다
    await frames(p, `로그인_${v}_1들어옴`, () => p.goto(url(`로그인_${v}.html`, '?shot&stay'), { waitUntil: 'commit' }), [120, 300, 520, 800, 1300]);
    await frames(p, `로그인_${v}_2고름`, () => p.evaluate(() => document.querySelector('[data-v=code]').click()), [70, 170, 300, 620]);
    await p.click('[data-v=google]'); await p.waitForTimeout(700);
    await frames(p, `로그인_${v}_3들어감`, () => p.evaluate(() => document.querySelector('#go').click()), v === '가' ? [400, 1100, 1750, 1950, 2100] : [400, 1100, 1700, 1950, 2450]);
    await p.waitForTimeout(400);
    await frames(p, `내홈_${v}_1들어옴`, () => p.goto(url(`내홈_${v}.html`, '?shot&from=login'), { waitUntil: 'commit' }), [120, 280, 460, 900]);
    await p.waitForTimeout(600);
    await frames(p, `내홈_${v}_2고름`, () => p.evaluate(s => document.querySelector(s).click(), v === '가' ? '#c-path .strip' : '[data-v=path]'), [70, 170, 300, 700]);
    await p.context().close();
  }
  // 움직임 줄이기: 들어오자마자(150ms) 이미 제자리여야 한다
  for (const f of ['로그인_가', '로그인_나', '내홈_가', '내홈_나']) {
    const p = await open(f + '.html', '?shot', W, H, true); await p.waitForTimeout(150);
    const run = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && (a.effect?.getComputedTiming().duration || 0) > 5).length);
    report.push(`${f} 움직임 줄이기: 도는 움직임 ${run}개`);
    await still(p, `줄이기_${f}_150ms`); await p.context().close();
  }
  await b.close();
  fs.writeFileSync(path.join(out, '확인.txt'), report.join('\n') + '\n');
  console.log(report.join('\n'));
  process.exit(0);
})();
