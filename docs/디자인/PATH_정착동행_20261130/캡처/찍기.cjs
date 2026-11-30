// 「내 날짜」를 실제 브라우저에서 눌러 보고 390 · 1440 캡처를 남긴다.
// 쓰기: 미리 보기 서버(experiences/path-app/server.mjs)를 띄운 뒤 node 찍기.cjs http://127.0.0.1:4347/
// 넘침, 콘솔 오류, 실패 요청을 센다. 로컬 미리 보기는 계정 설정이 없어 config.json 요청 둘이 CSP에 막히는데 그것은 빼고 센다.
const path = require('path');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:4347/';
const out = __dirname;
const NOW = new Date('2026-11-30T12:00:00+09:00').getTime();

(async () => {
  let browser; try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: 'chrome' }); }
  const report = [];
  for (const [name, width, height] of [['390', 390, 844], ['1440', 1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(NOW);
    const errors = [], failed = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/config\.json|Content Security Policy directive: "connect-src/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('requestfailed', (r) => { if (!/config\.json/.test(r.url())) failed.push(r.url()); });
    const shot = async (label, opts = {}) => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(out, `${name}_${label}.png`), ...opts }); };
    const overflow = async (label) => { const o = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth); if (o) report.push(`넘침 ${name} ${label}`); };

    await page.goto(base); await page.waitForSelector('[data-action="pickGoal"][data-id="student"]');
    await page.click('[data-action="pickGoal"][data-id="student"]'); await page.click('[data-action="finish"]');
    await page.waitForSelector('#sd-entry');
    await page.locator('#sd-entry').scrollIntoViewIfNeeded(); await shot('1_오늘_입구_빈'); await overflow('오늘');
    await page.click('#sd-entry'); await page.waitForSelector('.sd');
    // 규칙이 실제로 먹었는지: 검정 판과 44px 젤리 조각(2026-12-01에 .sd 규칙이 남의 @media 안에 들어가 맨 화면으로 나온 적이 있다).
    const styled = await page.evaluate(() => ({ bg: getComputedStyle(document.querySelector('.sd')).backgroundColor, obj: Math.round(document.querySelector('.sd-rows .sd-obj').getBoundingClientRect().width) }));
    if (styled.bg !== 'rgb(11, 12, 14)' || styled.obj !== 44) report.push(`「내 날짜」 CSS가 먹지 않음 ${name}: ${JSON.stringify(styled)}`);
    await shot('2_빈상태', { fullPage: true }); await overflow('빈 상태');

    await page.click('#sd-edit-stayEnd'); await page.fill('#sd-in-stayEnd', '2027-06-30');
    await shot('3_고치기칸'); await overflow('고치기 칸');
    await page.click('#sd-save-stayEnd');
    await page.click('#sd-edit-topikEnd'); await page.fill('#sd-in-topikEnd', '2026-12-20'); await page.keyboard.press('Enter');
    await page.click('#sd-edit-work'); await page.fill('#sd-in-work', '25'); await page.click('#sd-save-work');
    for (let i = 0; i < 12; i++) await page.click('#sd-work-p2');
    await page.click('#sd-work-p1');
    await shot('4_시간제칸'); await overflow('시간제 칸');
    await page.click('#sd-close-work');
    await page.fill('#sd-task-text', '외국인등록증 찾으러 가기'); await page.fill('#sd-task-day', '2026-12-01'); await page.click('#sd-task-add');
    await page.fill('#sd-task-text', '기숙사비 내기'); await page.fill('#sd-task-day', '2026-11-27'); await page.keyboard.press('Enter');
    await page.click('#sd-quick-1'); await page.check('#sd-chk-t3', { force: true });
    await page.click('#sd-pick-topikEnd');
    await page.evaluate(() => scrollTo(0, 0));
    await shot('5_채운상태', { fullPage: true }); await overflow('채운 상태');
    await page.click('#sd-pick-work'); await shot('6_시간제_큰숫자');
    const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('synk-path-settle-v1')));
    if (!(stored.stayEnd === '2027-06-30' && stored.topikEnd === '2026-12-20' && stored.work.cap === 25 && stored.work.halves === 25 && stored.tasks.length === 3 && stored.tasks[2].done === '2026-11-30')) report.push(`저장값 다름 ${name}: ${JSON.stringify(stored)}`);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#sd-pick-stayEnd').then(() => page.click('#sd-hero-go'))]);
    if (!dl || dl.suggestedFilename() !== 'path-stay-2027-06-30.ics') report.push(`달력 파일 없음 ${name}`);
    // 키보드만으로: 뒤로 → 입구 → 줄 고르기
    await page.click('#sd-back'); await page.waitForSelector('#sd-entry');
    await page.locator('#sd-entry').scrollIntoViewIfNeeded(); await shot('7_오늘_입구_채움');
    await page.focus('#sd-entry'); await page.keyboard.press('Enter'); await page.waitForSelector('.sd');
    await page.focus('#sd-pick-work'); await page.keyboard.press('Space');
    if ((await page.getAttribute('#sd-pick-work', 'aria-pressed')) !== 'true') report.push(`키보드로 줄 고르기 안 됨 ${name}`);
    if ((await page.evaluate(() => document.activeElement && document.activeElement.id)) !== 'sd-pick-work') report.push(`다시 그린 뒤 초점 잃음 ${name}`);
    // 영어 판
    await page.click('[data-action="setLang"][data-id="en"]'); await page.waitForTimeout(200);
    await page.evaluate(() => scrollTo(0, 0)); await shot('8_영어', { fullPage: true }); await overflow('영어');
    // 새로 고침 뒤에도 남는지
    await page.reload(); await page.waitForSelector('#sd-entry, .sd');
    const kept = await page.evaluate(() => !!sessionStorage.getItem('synk-path-settle-v1'));
    if (!kept) report.push(`새로 고침 뒤 사라짐 ${name}`);
    if (errors.length) report.push(`콘솔 오류 ${name}: ${errors.join(' | ')}`);
    if (failed.length) report.push(`실패 요청 ${name}: ${failed.join(' | ')}`);
    await ctx.close();
  }
  // 좁은 폭(320 · 360 · 390)과 넓은 글: 오늘이 마지막 날 · 지난 날 · 네 자리 날 수 · 넣은 시간보다 많음을 두 말로 본다.
  // 줄의 이름이 낱말 가운데서 꺾이지 않는지(세 줄 넘게 서지 않는지)와 큰 숫자가 젤리 조각에 가리지 않는지를 잰다.
  // 범위 끝 값(5년 전 · 10년 뒤 · 167.5 / 168시간)도 361 · 375 폭에서 잰다(Fable path-settle-dates-20261201 F4).
  for (const [width, extreme] of [[320, false], [360, false], [390, false], [320, true], [360, true], [361, true], [375, true], [390, true]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(NOW);
    await page.goto(base); await page.waitForSelector('[data-action="pickGoal"][data-id="student"]');
    await page.click('[data-action="pickGoal"][data-id="student"]'); await page.click('[data-action="finish"]');
    await page.click('#sd-entry'); await page.waitForSelector('.sd');
    const seed = extreme
      ? { v: 1, owner: 'guest', topikEnd: '2021-12-01', stayEnd: '2036-11-27', work: { cap: 168, week: '2026-11-30', halves: 335 }, tasks: [] }
      : { v: 1, owner: 'guest', topikEnd: '2026-11-30', stayEnd: '2030-01-10', work: { cap: 10, week: '2026-11-30', halves: 25 }, tasks: [] };
    for (const lang of ['ko', 'en']) {
      await page.evaluate((v) => sessionStorage.setItem('synk-path-settle-v1', JSON.stringify(v)), seed);
      await page.reload(); await page.waitForSelector('#sd-entry, .sd');
      if (await page.locator('#sd-entry').count()) { await page.click('#sd-entry'); await page.waitForSelector('.sd'); }
      await page.click(`[data-action="setLang"][data-id="${lang}"]`).catch(() => {});
      await page.waitForTimeout(200);
      for (const key of ['topikEnd', 'stayEnd', 'work']) {
        await page.click('#sd-pick-' + key); await page.waitForTimeout(350);
        const m = await page.evaluate(() => {
          const box = (el) => el.getBoundingClientRect();
          const hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
          const n = document.querySelector('.sd-hero-n'), o = document.querySelector('.sd-hero .sd-obj'), hero = box(document.querySelector('.sd-hero'));
          // 화면 읽기용 숨은 글(.sr-only)은 재지 않는다. 보이는 글만 잰다.
          const range = document.createRange(); range.selectNodeContents(n.querySelector('[aria-hidden]') || n);
          // 가로는 글자 범위로, 세로는 숫자 줄 상자(줄 높이 1)로 잰다. 글자 범위의 높이에는 글꼴의 위아래 여백이 들어가 실제 글자보다 크다.
          const r = range.getBoundingClientRect(), line = box(n);
          const text = { left: r.left, right: r.right, top: line.top, bottom: line.bottom };
          const rows = [...document.querySelectorAll('.sd-row-k')].map((el) => Math.round(box(el).height / parseFloat(getComputedStyle(el).lineHeight)));
          return { cover: hit(text, box(o)), out: text.right > hero.right - 8, rows, over: document.documentElement.scrollWidth > innerWidth };
        });
        const tag = `${width}${extreme ? ' 범위끝' : ''} ${lang} ${key}`;
        if (m.cover) report.push(`큰 숫자가 조각에 가림 ${tag}`);
        if (m.out) report.push(`큰 숫자가 판을 넘음 ${tag}`);
        if (m.rows.some((r) => r > 2)) report.push(`줄 이름이 세 줄 넘게 꺾임 ${tag} ${JSON.stringify(m.rows)}`);
        if (m.over) report.push(`넘침 ${tag}`);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: path.join(out, `좁은폭_${width}${extreme ? '_범위끝' : ''}_${lang}.png`) });
    }
    await ctx.close();
  }
  await browser.close();
  console.log(report.length ? report.join('\n') : '걸림 0: 넘침 · 콘솔 오류 · 실패 요청 없음, 저장값 · 달력 파일 · 키보드 · 새로 고침 확인');
  process.exit(report.length ? 1 : 0);
})();
