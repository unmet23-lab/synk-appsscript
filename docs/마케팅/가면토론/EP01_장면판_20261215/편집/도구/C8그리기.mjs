import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const 뿌리 = 'C:/Users/q1212/Documents/SYNK-appsscript';
const 편 = process.argv[2];
const 밖 = path.join(편, '편집', 'C8');
const 글꼴 = path.join(뿌리, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts');
const html = fs.readFileSync(path.join(뿌리, 'tools/가면토론/경기장.html'), 'utf8').replaceAll('../../docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts', pathToFileURL(글꼴).href);
const 임시 = path.join(밖, '_경기장.html');
fs.writeFileSync(임시, html);
const 글자들 = 'ABCDEFGH'.split('');
const 본판 = { 종류: '미션', 머리: '오늘의 질문', 제목: '가격을 올릴까, 내릴까, 그대로 둘까', 글: '동네 카페 6년 차 사장님의 고민\n길 건너 1,500원 커피가 생긴 뒤 평일 손님이 30% 줄었다' };
// 켠 수 n(0~8), 방금 켠 칸은 흰 판(on), 아직 안 켠 칸은 흐린 글자
const 상태 = (n, 방금) => ({ 회차번호: '01', 미션번호: '', 미션이름: '사장님의 질문', 본판,
  타일: 글자들.map((g, i) => ({ 글자: g, 말함: 방금 && i === n - 1, 탈락: i >= n, 공개: null, 고름: false, 꼬리: '' })) });
const 판들 = [['p0', 상태(0, false)]];
for (let n = 1; n <= 8; n++) 판들.push([`p${n}`, 상태(n, true)]);
판들.push(['p9', 상태(8, false)]);
const { createRequire } = await import('node:module'); const { chromium } = createRequire(뿌리 + '/package.json')('playwright');
const 크롬 = ['C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p));
const b = await chromium.launch({ ...(크롬 ? { executablePath: 크롬 } : {}), headless: true, args: ['--force-color-profile=srgb'] });
const page = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(임시).href);
for (const [이름, s] of 판들) {
  await page.evaluate((x) => window.그리기(x), s);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(밖, `${이름}.png`), type: 'png' });
}
await b.close();
fs.copyFileSync(path.join(밖, 'p9.png'), path.join(편, '시안', 'C8_질문.png'));
// 0~0.8초 p0, 0.8초부터 0.3초마다 p1..p8, 3.2초부터 4.0초까지 p9
const 줄 = [['p0', 0.8], ...Array.from({ length: 8 }, (_, i) => [`p${i + 1}`, 0.3]), ['p9', 0.8]];
fs.writeFileSync(path.join(밖, '목록.txt'), 줄.map(([n, d]) => `file '${n}.png'\nduration ${d}`).join('\n') + `\nfile 'p9.png'\n`);
console.log('그림', 판들.length);
