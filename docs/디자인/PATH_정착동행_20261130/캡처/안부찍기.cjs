// 「주간 안부」 견본 쪽(안부견본.html)을 상태별로 찍고, 넘침 · 콘솔 오류 · 규칙이 먹었는지 · 고른 칸 표시를 잰다.
// 쓰기: 저장소 뿌리를 정적으로 주는 서버를 띄운 뒤 node 안부찍기.cjs http://127.0.0.1:4349/
const path = require('path');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:4349/';
const out = __dirname;
const PAGE = 'docs/%EB%94%94%EC%9E%90%EC%9D%B8/PATH_%EC%A0%95%EC%B0%A9%EB%8F%99%ED%96%89_20261130/%EC%BA%A1%EC%B2%98/%EC%95%88%EB%B6%80%EA%B2%AC%EB%B3%B8.html';
const STATES = ['entry', 'consent', 'consentTeen', 'pick', 'sent', 'stale'];

(async () => {
  let browser; try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: 'chrome' }); }
  const report = [];
  for (const width of [320, 390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, locale: 'ko-KR' });
    const page = await ctx.newPage();
    const errors = [];
    // 콘솔의 404 글에는 주소가 없어 응답에서 직접 센다. 브라우저가 스스로 찾는 favicon.ico는 빼고 센다.
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400 && !/favicon\.ico$/.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => errors.push(String(e)));
    for (const lang of ['ko', 'en']) {
      for (const s of STATES) {
        await page.goto(`${base}${PAGE}?s=${s}&lang=${lang}${s === 'sent' ? '&sos=1' : ''}`);
        await page.waitForSelector('body[data-ready="1"]');
        const m = await page.evaluate(() => {
          const sd = document.querySelector('.sd, .sd-entry');
          const opt = document.querySelector('.cr-opt span');
          const checked = document.querySelector('.cr-opt input:checked + span');
          return {
            over: document.documentElement.scrollWidth > innerWidth,
            bg: sd && getComputedStyle(document.querySelector('.sd') || sd).backgroundColor,
            optH: opt ? Math.round(opt.getBoundingClientRect().height) : null,
            checkedBg: checked ? getComputedStyle(checked).backgroundColor : null,
            checkedIcon: checked ? getComputedStyle(checked.querySelector('svg')).display : null,
            underline: [...document.querySelectorAll('.cr a, .sd a')].some((a) => getComputedStyle(a).textDecorationLine.includes('underline')),
            small: [...document.querySelectorAll('.cr-opt span, .sd-go, .sd-txt, .cr-sos-list a, .cr-check')].filter((el) => el.getBoundingClientRect().height && el.getBoundingClientRect().height < 44).map((el) => el.className || el.tagName),
          };
        });
        const tag = `${width} ${lang} ${s}`;
        if (m.over) report.push(`넘침 ${tag}`);
        if (s !== 'entry' && m.bg !== 'rgb(11, 12, 14)') report.push(`검정 판이 아님 ${tag}: ${m.bg}`);
        if (m.optH !== null && m.optH < 44) report.push(`고르는 칸이 44px보다 작음 ${tag}: ${m.optH}`);
        if (m.checkedBg !== null && (m.checkedBg !== 'rgb(255, 255, 255)' || m.checkedIcon !== 'block')) report.push(`고른 칸 표시 ${tag}: ${m.checkedBg} ${m.checkedIcon}`);
        if (m.underline) report.push(`밑줄 ${tag}`);
        if (m.small.length) report.push(`누를 곳이 44px보다 작음 ${tag}: ${[...new Set(m.small)].join(', ')}`);
        if (width !== 1440 || lang === 'ko') await page.screenshot({ path: path.join(out, `안부_${width}_${lang}_${s}.png`), fullPage: true });
      }
    }
    if (errors.length) report.push(`콘솔 오류 ${width}: ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(report.length ? report.join('\n') : '걸림 0: 넘침 · 콘솔 오류 · 밑줄 없음, 검정 판 · 44px 칸 · 고른 칸 표시 확인');
  process.exit(report.length ? 1 : 0);
})();
