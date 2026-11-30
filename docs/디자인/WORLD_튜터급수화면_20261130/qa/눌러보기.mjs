// 튜터 급 화면 시안 눌러 보기: node docs/디자인/WORLD_튜터급수화면_20261130/qa/눌러보기.mjs [폭 높이] (짓기.mjs 뒤): 1급 네 가지를 끝내고, 판과 내 위치가 바뀌는지, 잠긴 급의 맛보기가 도는지
import {createRequire} from 'node:module';
import fs from 'node:fs';
const ROOT = 'C:/Users/q1212/Documents/SYNK-appsscript/';
const {chromium} = createRequire(ROOT + 'x.js')('playwright');
const URL = 'file:///' + ROOT + '.tmp/tutor-level-1130/index.html';
const SHOT = ROOT + '.tmp/tutor-level-1130-shots/';
fs.mkdirSync(SHOT, {recursive: true});
const out = [], fail = [];
const check = (ok, what, d = '') => { out.push(`${ok ? '통과' : '실패'} ${what}${d ? ' — ' + d : ''}`); if (!ok) fail.push(what); console.log(out.at(-1)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = +(process.argv[2] || 390), H = +(process.argv[3] || 844);
const browser = await chromium.launch({channel: 'msedge'});
try {
  const page = await browser.newPage({viewport: {width: W, height: H}, deviceScaleFactor: 2});
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200))); page.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
  await page.goto(URL); await sleep(700);
  const font = await page.evaluate(() => document.fonts.check('16px "SUIT Variable"'));
  check(font, 'SUIT 서체가 심겨 있음');
  await page.screenshot({path: SHOT + `${W}-1-첫화면.png`});
  await page.screenshot({path: SHOT + `${W}-1-전체.png`, fullPage: true});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(overflow <= 0, '가로 넘침 없음', String(overflow));
  const n = () => page.$eval('.sec-h .n', e => e.textContent.trim());
  check(await n() === '0 / 4', '처음에는 0 / 4');
  const sheetOn = () => page.$eval('#sheet', e => e.classList.contains('on'));
  // 복습: 결정 단추로 연다
  await page.click('#go'); await sleep(450);
  check(await sheetOn(), '결정 단추가 복습 판을 연다');
  check((await page.$eval('#sheet .kind', e => e.textContent)).includes('복습'), '복습부터');
  await page.click('#sheet .choices button[data-i="0"]'); await sleep(350);
  check(await page.$eval('#sheet .verdict', e => e.textContent.startsWith('아깝다!')), '틀리면 「아깝다!」와 까닭');
  check(await page.$eval('#sheet .choices [data-i="1"]', e => e.classList.contains('right') && getComputedStyle(e).backgroundColor === 'rgb(22, 21, 19)'), '틀리면 맞는 답이 검정으로 참');
  check(await page.$eval('#sheet .choices [data-i="0"]', e => +getComputedStyle(e).opacity < .6 && e.textContent.includes('내 답')), '고른 오답은 물러나고 「내 답」');
  await page.screenshot({path: SHOT + `${W}-2-복습.png`});
  await page.click('#sheet .fin.on'); await sleep(700);
  check(await n() === '1 / 4', '복습 끝 → 1 / 4');
  check(await page.$eval('.item[data-k="review"]', e => e.classList.contains('is-done') && !!e.querySelector('.tick')), '복습 줄에 체크 표시');
  check((await page.$eval('#go', e => e.textContent)).includes('학습부터'), '결정 단추가 다음 학습을 가리킴');
  // 학습: 틀린 조각은 들어가지 않고, 맞는 차례로 누르면 문장이 된다
  await page.click('.item[data-k="learn"]'); await sleep(450);
  await page.click('#pool .chip[data-w="어디예요?"]'); await sleep(300);
  check(await page.$$eval('#slots .chip', x => x.length) === 0, '틀린 조각은 빈칸에 들어가지 않음');
  await page.click('#pool .chip[data-w="이 티셔츠는"]'); await sleep(380);
  await page.click('#pool .chip[data-w="얼마예요?"]'); await sleep(500);
  check(await page.$eval('#slots', e => e.classList.contains('ok')), '맞는 차례면 문장이 완성됨');
  check(await page.$eval('#use', e => e.classList.contains('on')), '쓰임과 예가 열림');
  await page.screenshot({path: SHOT + `${W}-3-학습.png`});
  await page.click('#sheet .fin.on'); await sleep(700);
  // 문제: 실제 문항, 맞히면 내 위치 칸이 바뀐다
  const before = await page.$eval('.where .big', e => e.textContent);
  await page.click('.item[data-k="problem"]'); await sleep(450);
  check((await page.$eval('#sheet .passage', e => e.textContent)).includes('우리 학교 버스'), '문제는 은행 문항(학교 버스)');
  await page.click('#sheet .choices button[data-i="0"]'); await sleep(350);
  check(await page.$eval('#sheet .verdict', e => e.textContent.startsWith('오, 맞아요!')), '맞히면 「오, 맞아요!」');
  await page.screenshot({path: SHOT + `${W}-4-문제.png`});
  await page.click('#sheet .fin.on'); await sleep(1300);
  const after = await page.$eval('.where .big', e => e.textContent);
  check(before !== after && after.includes('5칸'), '맞힌 뒤 내 위치가 바뀜', `${before} → ${after}`);
  check((await page.$eval('#changed', e => e.textContent)).includes('연습 중'), '바뀐 칸을 한 줄로 알림');
  check((await page.$eval('.legend', e => e.textContent)).replace(/\s+/g,'').includes('연습중5'), '범례가 연습 중 5로 바뀜');
  check(await page.$eval('#readCells', e => e.children[2].classList.contains('h')), '새 칸은 다른 칸과 같은 반 채움');
  await page.screenshot({path: SHOT + `${W}-5-내위치.png`});
  // 퀴즈: 세 판
  await page.click('.item[data-k="quiz"]'); await sleep(450);
  for (const want of [0, 1, 2]) {
    await page.click(`#rooms button[data-i="${want}"]`); await sleep(550);
    if (want === 0) check(await page.$eval('#bars', e => e.children[0].classList.contains('d')), '답하면 퀴즈 막대 한 칸이 참');
    if (want === 0) await page.screenshot({path: SHOT + `${W}-6-퀴즈.png`});
    await page.click('#qz .fin.on'); await sleep(350);
  }
  await sleep(600);
  check(await n() === '4 / 4', '네 가지 끝 → 4 / 4');
  check((await page.$eval('#go', e => e.textContent)).includes('다 했어요'), '다 하면 결정 단추가 쉼');
  // 잠긴 급: 맛보기
  for (const g of [2, 3, 4]) {
    await page.click(`#grades [data-g="${g}"]`); await sleep(500);
    check(await page.$$eval('.item[data-k="review"]', x => x.length) === 0 && await page.$$eval('.item .tick', x => x.length) === 0, `${g}급은 복습 줄과 체크 없이 맛보기만`);
    check((await page.$eval('.lead .tag', e => e.textContent)).includes('열려요'), `${g}급은 잠김 표시`);
    await page.screenshot({path: SHOT + `${W}-7-${g}급.png`});
    await page.click('.item[data-k="quiz"]'); await sleep(450);
    await page.click('#qz .choices button[data-i="0"]'); await sleep(350);
    check(await page.$eval('#qz .verdict', e => e.classList.contains('on')), `${g}급 퀴즈 맛보기가 판정함`);
    await page.screenshot({path: SHOT + `${W}-8-${g}급퀴즈.png`});
    await page.click('#shX'); await sleep(400);
    await page.click('.item[data-k="problem"]'); await sleep(450);
    await page.click('#sheet .choices button[data-i="1"]'); await sleep(300);
    check(await page.$eval('#sheet .verdict', e => e.classList.contains('on')), `${g}급 문제 맛보기가 판정함`);
    await page.click('#shX'); await sleep(400);
  }
  await page.click('#go'); await sleep(900);
  check(await page.$eval('#grades [data-g="1"]', e => e.getAttribute('aria-selected') === 'true'), '잠긴 급의 결정 단추가 1급으로 돌아옴');
  const thumb = await page.$eval('#thumb', e => { const t = e.getBoundingClientRect(), b = document.querySelector('#grades [data-g="1"]').getBoundingClientRect(); return Math.abs(t.left - b.left) < 3 && Math.abs(t.right - b.right) < 3; });
  check(thumb, '흰 알약이 고른 급 위에 있음');
  check(!errors.length, '페이지 오류 0', errors.join(' | '));
} finally { await browser.close(); }
console.log(fail.length ? `실패 ${fail.length}건` : '모두 통과');
process.exit(fail.length ? 1 : 0);
