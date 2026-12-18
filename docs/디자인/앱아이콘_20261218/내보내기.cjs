// SVG 정본(svg/)에서 크기별 PNG를 png/에 굽는다. png/는 언제든 다시 구울 수 있어 Git에 넣지 않는다.
//   node docs/디자인/앱아이콘_20261218/내보내기.cjs
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(__dirname, '..', '..', '..', 'node_modules', 'playwright'));

const SRC = path.join(__dirname, 'svg');
const OUT = path.join(__dirname, 'png');
const apps = ['level', 'hangul-365', 'path', 'pulse', 'calm'];
const jobs = [];
for (const k of apps) {
  // 판을 씌운 것: 문서, 웹 페이지, SNS 카드
  for (const v of ['dark', 'light', 'mono']) jobs.push([`${k}/${k}-${v}.svg`, `${k}/${k}-${v}-1024.png`, 1024]);
  for (const s of [512, 256, 192, 128]) jobs.push([`${k}/${k}-dark.svg`, `${k}/${k}-dark-${s}.png`, s]);
  // 64px 아래는 작은 판(획을 굵히고 점을 키운 판)에서 굽는다
  for (const s of [64, 48, 32, 16]) jobs.push([`${k}/${k}-dark-small.svg`, `${k}/${k}-dark-${s}.png`, s]);
  // 판 없이 꽉 채운 것: 운영체제가 제 모양으로 깎는 곳(App Store, Icon Composer, apple-touch-icon, PWA)
  for (const v of ['dark', 'light', 'mono']) jobs.push([`${k}/${k}-${v}-fullbleed.svg`, `${k}/${k}-${v}-fullbleed-1024.png`, 1024]);
  jobs.push([`${k}/${k}-dark-fullbleed.svg`, `${k}/apple-touch-icon-180.png`, 180]);
  // PWA 매니페스트의 maskable 아이콘(안드로이드가 원이나 둥근 네모로 깎는다). 192는 파일 이름이 정해진 곳(PULSE)에서 apple-touch-icon을 겸한다
  for (const s of [512, 192]) jobs.push([`${k}/${k}-dark-fullbleed.svg`, `${k}/${k}-dark-fullbleed-${s}.png`, s]);
}

(async () => {
  // 이 PC의 Playwright는 번들 브라우저가 없어 설치된 크롬으로 연다
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    for (const [src, out, size] of jobs) {
      fs.mkdirSync(path.dirname(path.join(OUT, out)), { recursive: true });
      await page.setViewportSize({ width: size, height: size });
      const svg = fs.readFileSync(path.join(SRC, src), 'utf8').replace(/width="1024" height="1024"/, `width="${size}" height="${size}"`);
      await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}</style>${svg}`);
      await page.screenshot({ path: path.join(OUT, out), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    }
    console.log(`PNG ${jobs.length}장 -> ${OUT}`);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
