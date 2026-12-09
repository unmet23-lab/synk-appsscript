// SYNK Think 브라우저 확인
// 실행: node experiences/synk-think/qa/verify.mjs [스크린샷 폴더]
// 1440px, 390px에서 글 경로, 민감 경로, 음성 폴백 경로(가짜 인식기), 기록 지우기를 돌리며
// 가로 넘침 0px, 콘솔 오류 0건을 확인한다. 브라우저는 CHROMIUM_PATH 또는 /usr/bin/chromium, 없으면 Playwright 기본.
import { chromium } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createServer } from './serve.mjs';

const outDir = process.argv[2] || null;
if (outDir) mkdirSync(outDir, { recursive: true });
const exe = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: exe });

const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };

// 가짜 음성 인식기: 두 문장을 받은 뒤 1600ms에 network 오류로 끊긴다(그 전에 음성 인식 화면을 찍고 검사한다).
const FAKE_SR = `
  window.__micCalls = 0;
  if (navigator.mediaDevices) {
    const k = ['get','User','Media'].join('');
    navigator.mediaDevices[k] = () => { window.__micCalls += 1; return Promise.reject(new Error('blocked')); };
  }
  class FakeSR {
    static available() { return Promise.resolve('unavailable'); }
    start() {
      window.__sr = this;
      setTimeout(() => { this.onsoundstart && this.onsoundstart(); this.onspeechstart && this.onspeechstart(); }, 50);
      setTimeout(() => {
        const r0 = [{ transcript: '이번 달 신규 앱을 낼지 고민이에요' }]; r0.isFinal = true;
        const r1 = [{ transcript: '근데 팀이 둘뿐이라' }]; r1.isFinal = false;
        this.onresult && this.onresult({ resultIndex: 0, results: [r0, r1] });
      }, 150);
      setTimeout(() => { this.onerror && this.onerror({ error: 'network' }); this.onend && this.onend(); }, 1600);
    }
    stop() {}
    abort() {}
  }
  window.SpeechRecognition = FakeSR;
`;

async function overflow(page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
}

async function shot(page, name) {
  if (outDir) await page.waitForTimeout(700);
  if (outDir) await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: true });
}

for (const vp of [{ w: 1440, h: 900, tag: '1440' }, { w: 390, h: 844, tag: '390' }]) {
  const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
  await context.addInitScript(FAKE_SR);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push(`요청 실패 ${r.url()}`));
  // 로컬 시험 서버와 data: 밖으로 나가는 요청은 모두 실패로 본다.
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(base) && !u.startsWith('data:')) errors.push(`외부 요청 ${u}`);
  });

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  check(await page.getByText('AI에게 묻기 전, 90초만 먼저 생각해 보세요.').isVisible(), `${vp.tag}: 제목`);
  check(await page.getByText('음성 인식은 브라우저 제조사 서버로', { exact: false }).isVisible(), `${vp.tag}: 음성 고지`);
  const fontsOk = await page.evaluate(() => document.fonts.check('16px "SUIT Variable"'));
  check(fontsOk, `${vp.tag}: SUIT 글꼴`);
  check((await overflow(page)) <= 0, `${vp.tag}: idle 가로 넘침 ${await overflow(page)}`);
  await shot(page, `${vp.tag}-1-idle`);

  // 글 경로
  await page.getByRole('button', { name: '어려운 결정 내리기' }).click();
  await page.getByRole('button', { name: '글로 짧게 적기' }).click();
  await page.locator('textarea.dump').fill('음 그러니까 이번 달에 신규 앱을 낼지 기존 고객 관리를 할지 고민이에요. 팀이 두 명뿐이라 아마 둘 다는 못 할 것 같아요. <img src=x onerror=alert(1)>');
  await page.waitForTimeout(300);
  check((await overflow(page)) <= 0, `${vp.tag}: dumping 가로 넘침`);
  await shot(page, `${vp.tag}-2-dump`);
  await page.getByRole('button', { name: '질문 두 가지 받기' }).click();
  check(await page.getByText('해답을 대신 쓰지 않고 판단 기준만 정리했습니다.').isVisible(), `${vp.tag}: 스포일러 안내`);
  const forkGroups = page.locator('.jelly.is-fork');
  check((await forkGroups.count()) === 2, `${vp.tag}: 질문 2개`);
  check((await overflow(page)) <= 0, `${vp.tag}: forking 가로 넘침`);
  await shot(page, `${vp.tag}-3-forking`);
  await forkGroups.nth(0).getByRole('button', { name: '선택 A' }).click();
  await forkGroups.nth(1).getByRole('button', { name: '직접 적기' }).click();
  await page.locator('.fork-custom').nth(1).fill('석 달 안에 매출이 나는 쪽');
  await page.getByRole('button', { name: '1장 생각 카드 만들기' }).click();
  for (const t of ['내 핵심 판단', '내가 세운 기준과 포기한 것', '아직 확인이 필요한 가정', 'AI에게 바로 넘길 실행 브리프']) {
    check(await page.getByRole('heading', { name: t }).isVisible(), `${vp.tag}: 카드 제목 ${t}`);
  }
  check((await page.locator('img:not(.brand-logo)').count()) === 0, `${vp.tag}: 입력 HTML이 요소로 그려짐`);
  check((await page.locator('[data-banner="external"]').count()) === 0, `${vp.tag}: 일반 글인데 배너`);
  check(await page.getByRole('button', { name: '이 기기에 임시 저장' }).isEnabled(), `${vp.tag}: 일반 글 저장 버튼`);
  check((await overflow(page)) <= 0, `${vp.tag}: card 가로 넘침`);
  await shot(page, `${vp.tag}-4-card`);
  const keysAfterCard = await page.evaluate(() => Object.keys(localStorage));
  check(JSON.stringify(keysAfterCard) === JSON.stringify(['synk-think:v1:weekly']), `${vp.tag}: 기본 저장은 카운터만 ${keysAfterCard}`);
  check((await page.evaluate(() => sessionStorage.length)) === 0, `${vp.tag}: 일반 경로 sessionStorage 사용`);
  check(await page.getByText('이번 주 내 생각을 먼저 정리한 작업 1회, 스스로 좁힌 결정 갈림길 2건').isVisible(), `${vp.tag}: 주간 기록`);

  // 민감 경로: 시작 시점의 localStorage 전체를 찍어 두고 카드가 나온 뒤까지 한 글자도 바뀌지 않는지 본다.
  const snapLocal = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  const sensitiveStart = await snapLocal();
  await page.getByRole('button', { name: '새 생각 시작' }).click();
  await page.getByRole('button', { name: '글로 짧게 적기' }).click();
  await page.locator('textarea.dump').fill('대출 이자가 밀려서 부모님께 말할지 혼자 해결할지 고민이에요.');
  await page.getByRole('button', { name: '질문 두 가지 받기' }).click();
  const fg = page.locator('.jelly.is-fork');
  await fg.nth(0).getByRole('button', { name: '선택 B' }).click();
  await fg.nth(1).getByRole('button', { name: '선택 A' }).click();
  const before = await page.evaluate(() => localStorage.getItem('synk-think:v1:weekly'));
  await page.getByRole('button', { name: '1장 생각 카드 만들기' }).click();
  check(await page.locator('[data-banner="external"]').isVisible(), `${vp.tag}: 민감 배너`);
  const bannerAboveCopy = await page.evaluate(() => {
    const b = document.querySelector('[data-banner="external"]');
    const c = [...document.querySelectorAll('button')].find((x) => x.textContent === 'AI에 넘길 브리프 복사');
    return Boolean(b && c && (b.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  check(bannerAboveCopy, `${vp.tag}: 배너가 복사 버튼 위`);
  check(await page.getByRole('button', { name: '이 기기에 임시 저장' }).isDisabled(), `${vp.tag}: 민감 저장 잠금`);
  check(await page.getByText('민감한 개인 내용이 감지되어 이 기기 저장소에 남기지 않습니다.', { exact: false }).isVisible(), `${vp.tag}: 잠금 안내`);
  const after = await page.evaluate(() => localStorage.getItem('synk-think:v1:weekly'));
  check(before === after, `${vp.tag}: 민감 세션 저장소 쓰기 차단`);
  check((await snapLocal()) === sensitiveStart, `${vp.tag}: 민감 경로 localStorage 전체 불변`);
  check((await page.evaluate(() => sessionStorage.length)) === 0, `${vp.tag}: 민감 경로 sessionStorage 사용`);
  check((await overflow(page)) <= 0, `${vp.tag}: 민감 카드 가로 넘침`);
  await shot(page, `${vp.tag}-5-sensitive`);

  // 음성 폴백 경로
  await page.getByRole('button', { name: '새 생각 시작' }).click();
  await page.getByRole('button', { name: '음성으로 말하기' }).click();
  await page.waitForTimeout(250);
  check(await page.locator('main[data-state="dumping_voice"]').isVisible(), `${vp.tag}: 음성 인식 화면`);
  check(await page.getByRole('button', { name: '말하기 마치기' }).isVisible(), `${vp.tag}: 말하기 마치기 단추`);
  check((await overflow(page)) <= 0, `${vp.tag}: 음성 화면 가로 넘침`);
  await shot(page, `${vp.tag}-6-voice`);
  await page.waitForSelector('textarea.dump');
  const val = await page.locator('textarea.dump').inputValue();
  check(val === '이번 달 신규 앱을 낼지 고민이에요 근데 팀이 둘뿐이라', `${vp.tag}: 폴백 전사 보존 "${val}"`);
  check(await page.getByText('마이크를 쓸 수 없거나 음성 인식이 끊겼습니다.', { exact: false }).isVisible(), `${vp.tag}: 폴백 안내`);
  check((await page.evaluate(() => window.__micCalls)) === 0, `${vp.tag}: 별도 마이크 점유`);
  check((await overflow(page)) <= 0, `${vp.tag}: 폴백 화면 가로 넘침`);
  await shot(page, `${vp.tag}-7-fallback`);

  // 기록 모두 지우기
  await page.getByRole('button', { name: '기록 모두 지우기' }).click();
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('synk-think:')));
  check(left.length === 0, `${vp.tag}: 지운 뒤 남은 열쇠 ${left}`);
  check(await page.getByText('이번 주 내 생각을 먼저 정리한 작업 0회, 스스로 좁힌 결정 갈림길 0건').isVisible(), `${vp.tag}: 지운 뒤 기록`);
  check(await page.getByRole('button', { name: '글로 짧게 적기' }).isVisible(), `${vp.tag}: 지운 뒤 첫 화면`);

  check(errors.length === 0, `${vp.tag}: 콘솔 오류 ${errors.join(' | ')}`);
  await context.close();
}

await browser.close();
server.close();
if (problems.length) {
  console.error(`실패 ${problems.length}건\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('SYNK Think 브라우저 확인 통과: 1440px, 390px 가로 넘침 0px, 콘솔 오류 0건');
