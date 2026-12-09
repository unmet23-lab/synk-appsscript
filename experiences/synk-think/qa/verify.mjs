// SYNK Think 브라우저 확인
// 실행: node experiences/synk-think/qa/verify.mjs [스크린샷 폴더]
// 1440px, 390px에서 글 경로, 민감 경로, 음성 폴백 경로(가짜 인식기), 기록 지우기를 돌리며
// 가로 넘침 0px, 콘솔 오류 0건을 확인한다. 브라우저는 CHROMIUM_PATH 또는 /usr/bin/chromium, 없으면 Playwright 기본.
// 1.5단계: Ctrl+Enter 단축키, 구조도 카드 PNG(1080x1350)와 .md 내려받기, 민감 카드 저장 전 확인,
// 음성이 끊기거나(network) 마이크 권한이 꺼졌거나(not-allowed) 음성 인식이 없는 브라우저에서 글로 짧게 적기로 넘어가는지 본다.
// 설치된 크롬으로 돌릴 때: CHROMIUM_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

// 마이크 권한을 거절한 인식기: 듣기 시작 직후 not-allowed로 끝난다.
const DENIED_SR = `
  class DeniedSR {
    static available() { return Promise.resolve('unavailable'); }
    start() { setTimeout(() => { this.onerror && this.onerror({ error: 'not-allowed' }); this.onend && this.onend(); }, 120); }
    stop() {}
    abort() {}
  }
  window.SpeechRecognition = DeniedSR;
`;
// 음성 인식이 없는 브라우저
const NO_SR = `
  for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    try { Object.defineProperty(window, k, { value: undefined, configurable: true, writable: true }); } catch (_) { window[k] = undefined; }
  }
`;

// 내려받은 파일 받기
async function grab(page, clickTarget) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), clickTarget.click()]);
  const file = await dl.path();
  return { name: dl.suggestedFilename(), bytes: readFileSync(file) };
}
const pngSize = (b) => (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null);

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
    if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith(`blob:${new URL(base).origin}`)) errors.push(`외부 요청 ${u}`);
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
  check((await page.getByRole('button', { name: '질문 두 가지 받기' }).getAttribute('aria-keyshortcuts')) === 'Control+Enter Meta+Enter', `${vp.tag}: 단축키 표시(aria-keyshortcuts)`);
  check((await page.locator('.kbd-hint').isVisible()) === (vp.w > 560), `${vp.tag}: 단축키 글쇠 표시는 넓은 화면에서만`);
  await page.locator('textarea.dump').press('Control+Enter');
  await page.waitForSelector('main[data-state="forking"]');
  check(await page.getByText('해답을 대신 쓰지 않고 판단 기준만 정리했습니다.').isVisible(), `${vp.tag}: 스포일러 안내`);
  const forkGroups = page.locator('.jelly.is-fork');
  check((await forkGroups.count()) === 2, `${vp.tag}: 질문 2개`);
  check((await overflow(page)) <= 0, `${vp.tag}: forking 가로 넘침`);
  await shot(page, `${vp.tag}-3-forking`);
  await forkGroups.nth(0).getByRole('button', { name: '선택 A' }).click();
  await forkGroups.nth(1).getByRole('button', { name: '직접 적기' }).click();
  await page.locator('.fork-custom').nth(1).fill('석 달 안에 매출이 나는 쪽');
  await page.locator('.fork-custom').nth(1).press('Control+Enter');
  await page.waitForSelector('main[data-state="card"]');
  for (const t of ['내 핵심 판단', '내가 세운 기준과 포기한 것', '아직 확인이 필요한 가정', 'AI에게 바로 넘길 실행 브리프']) {
    check(await page.getByRole('heading', { name: t }).isVisible(), `${vp.tag}: 카드 제목 ${t}`);
  }
  check((await page.locator('img:not(.brand-logo)').count()) === 0, `${vp.tag}: 입력 HTML이 요소로 그려짐`);
  check((await page.locator('[data-banner="external"]').count()) === 0, `${vp.tag}: 일반 글인데 배너`);
  check(await page.getByRole('button', { name: '이 기기에 임시 저장' }).isEnabled(), `${vp.tag}: 일반 글 저장 버튼`);
  check((await overflow(page)) <= 0, `${vp.tag}: card 가로 넘침`);
  await shot(page, `${vp.tag}-4-card`);
  const png = await grab(page, page.getByRole('button', { name: '카드 이미지 저장' }));
  const size = pngSize(png.bytes);
  if (outDir) writeFileSync(path.join(outDir, `${vp.tag}-card-export.png`), png.bytes);
  check(size && size[0] === 1080 && size[1] === 1350, `${vp.tag}: 구조도 카드 PNG 1080x1350 ${size}`);
  check(/^synk-think-\d{8}-\d{4}\.png$/.test(png.name), `${vp.tag}: 카드 파일 이름 ${png.name}`);
  check(await page.getByText('카드 이미지를 저장했습니다.').isVisible(), `${vp.tag}: 카드 저장 안내`);
  const md = await grab(page, page.getByRole('button', { name: '마크다운 저장' }));
  const mdText = md.bytes.toString('utf8');
  check(/^synk-think-\d{8}-\d{4}\.md$/.test(md.name), `${vp.tag}: 마크다운 파일 이름 ${md.name}`);
  for (const h of ['## 1. 내 핵심 판단', '## 2. 내가 세운 기준과 포기한 것', '## 3. 아직 확인이 필요한 가정', '## AI에게 바로 넘길 실행 브리프', '- 고른 기준: 석 달 안에 매출이 나는 쪽']) {
    check(mdText.includes(h), `${vp.tag}: 마크다운에 ${h}`);
  }
  check(mdText.includes('위 판단과 포기한 기준을 임의로 덮어쓰지 말고'), `${vp.tag}: 마크다운에 고정 지시문`);
  check(!/<img/.test(mdText.split('```')[0]), `${vp.tag}: 마크다운 본문의 입력 HTML은 글자로만`);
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
  const guard = page.locator('.save-guard');
  check(await guard.isHidden(), `${vp.tag}: 확인 칸은 처음에 숨김`);
  let early = false;
  const earlyWatch = (d) => { early = true; d.cancel().catch(() => {}); };
  page.on('download', earlyWatch);
  await page.getByRole('button', { name: '카드 이미지 저장' }).click();
  check(await guard.isVisible(), `${vp.tag}: 민감 카드 저장 전 확인 칸`);
  check(await page.getByRole('button', { name: '그대로 저장' }).evaluate((b) => b === document.activeElement), `${vp.tag}: 확인 칸 포커스`);
  check((await overflow(page)) <= 0, `${vp.tag}: 확인 칸 가로 넘침`);
  await shot(page, `${vp.tag}-5-sensitive`);
  await page.getByRole('button', { name: '취소' }).click();
  await page.waitForTimeout(300);
  page.off('download', earlyWatch);
  check(!early, `${vp.tag}: 확인 전에는 내려받지 않음`);
  check(await guard.isHidden(), `${vp.tag}: 취소하면 확인 칸 닫힘`);
  check(await page.getByRole('button', { name: '카드 이미지 저장' }).evaluate((b) => b === document.activeElement), `${vp.tag}: 취소 뒤 포커스 제자리`);
  await page.getByRole('button', { name: '마크다운 저장' }).click();
  const smd = await grab(page, page.getByRole('button', { name: '그대로 저장' }));
  check(smd.name.endsWith('.md') && smd.bytes.toString('utf8').includes('## 1. 내 핵심 판단'), `${vp.tag}: 확인 뒤 마크다운 저장`);
  check((await snapLocal()) === sensitiveStart, `${vp.tag}: 민감 카드 내려받기 뒤에도 저장소 그대로`);

  // 음성 폴백 경로
  await page.getByRole('button', { name: '새 생각 시작' }).click();
  await page.getByRole('button', { name: '음성으로 말하기' }).click();
  await page.waitForTimeout(250);
  check(await page.locator('main[data-state="dumping_voice"]').isVisible(), `${vp.tag}: 음성 인식 화면`);
  check(await page.getByRole('button', { name: '말하기 마치기' }).isVisible(), `${vp.tag}: 말하기 마치기 단추`);
  check((await overflow(page)) <= 0, `${vp.tag}: 음성 화면 가로 넘침`);
  await shot(page, `${vp.tag}-6-voice`);
  await page.waitForSelector('main[data-state="dumping_text"] textarea.dump');
  const val = await page.locator('textarea.dump').inputValue();
  check(await page.locator('.callout-tag').innerText() === '음성 인식 연결 끊김', `${vp.tag}: 폴백 까닭 표지`);
  const caret = await page.locator('textarea.dump').evaluate((t) => document.activeElement === t && t.selectionStart === t.value.length);
  check(caret, `${vp.tag}: 폴백 뒤 커서가 전사 끝`);
  check(val === '이번 달 신규 앱을 낼지 고민이에요 근데 팀이 둘뿐이라', `${vp.tag}: 폴백 전사 보존 "${val}"`);
  check(await page.getByText('마이크를 쓸 수 없거나 음성 인식이 끊겼습니다.', { exact: false }).isVisible(), `${vp.tag}: 폴백 안내`);
  check((await page.evaluate(() => window.__micCalls)) === 0, `${vp.tag}: 별도 마이크 점유`);
  check((await overflow(page)) <= 0, `${vp.tag}: 폴백 화면 가로 넘침`);
  await shot(page, `${vp.tag}-7-fallback`);
  await page.keyboard.type(' 그래서 하나만 고르려고요');
  await page.keyboard.press('Control+Enter');
  await page.waitForSelector('main[data-state="forking"]');
  check(true, `${vp.tag}: 폴백 글에서 단축키로 질문 받기`);

  // 말하는 중 직접 글로 바꾸기: 모인 전사를 들고 가고 폴백 안내는 띄우지 않는다
  await page.getByRole('button', { name: '새 생각 시작' }).click();
  await page.getByRole('button', { name: '음성으로 말하기' }).click();
  await page.waitForTimeout(300);
  await page.locator('main[data-state="dumping_voice"]').getByRole('button', { name: '글로 짧게 적기' }).click();
  await page.waitForSelector('main[data-state="dumping_text"]');
  check((await page.locator('textarea.dump').inputValue()) === '이번 달 신규 앱을 낼지 고민이에요 근데 팀이 둘뿐이라', `${vp.tag}: 직접 바꾸기 전사 보존`);
  check((await page.locator('.callout.is-fallback').count()) === 0, `${vp.tag}: 직접 바꾸면 폴백 안내 없음`);
  await page.waitForTimeout(1700);
  check(await page.locator('main[data-state="dumping_text"]').isVisible(), `${vp.tag}: 바꾼 뒤 늦은 인식 오류가 화면을 흔들지 않음`);
  await page.getByRole('button', { name: '새 생각 시작' }).click();

  // 기록 모두 지우기
  await page.getByRole('button', { name: '기록 모두 지우기' }).click();
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('synk-think:')));
  check(left.length === 0, `${vp.tag}: 지운 뒤 남은 열쇠 ${left}`);
  check(await page.getByText('이번 주 내 생각을 먼저 정리한 작업 0회, 스스로 좁힌 결정 갈림길 0건').isVisible(), `${vp.tag}: 지운 뒤 기록`);
  check(await page.getByRole('button', { name: '글로 짧게 적기' }).isVisible(), `${vp.tag}: 지운 뒤 첫 화면`);

  check(errors.length === 0, `${vp.tag}: 콘솔 오류 ${errors.join(' | ')}`);
  await context.close();

  for (const sc of [{ init: DENIED_SR, tag: '마이크 권한 꺼짐', key: 'denied' }, { init: NO_SR, tag: '음성 인식을 지원하지 않는 브라우저', key: 'nosr' }]) {
    const ctx2 = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
    await ctx2.addInitScript(sc.init);
    const p2 = await ctx2.newPage();
    const errs2 = [];
    p2.on('console', (m) => { if (m.type() === 'error') errs2.push(m.text()); });
    p2.on('pageerror', (e) => errs2.push(String(e)));
    await p2.goto(base, { waitUntil: 'networkidle' });
    await p2.getByRole('button', { name: '음성으로 말하기' }).click();
    await p2.waitForSelector('main[data-state="dumping_text"]', { timeout: 5000 });
    check((await p2.locator('.callout-tag').innerText()) === sc.tag, `${vp.tag}: ${sc.key} 폴백 표지`);
    check(await p2.getByText('마이크를 쓸 수 없거나 음성 인식이 끊겼습니다.', { exact: false }).isVisible(), `${vp.tag}: ${sc.key} 폴백 안내`);
    check(await p2.locator('textarea.dump').evaluate((t) => document.activeElement === t), `${vp.tag}: ${sc.key} 글 칸 포커스`);
    check((await overflow(p2)) <= 0, `${vp.tag}: ${sc.key} 가로 넘침`);
    await shot(p2, `${vp.tag}-8-${sc.key}`);
    check(errs2.length === 0, `${vp.tag}: ${sc.key} 콘솔 오류 ${errs2.join(' | ')}`);
    await ctx2.close();
  }
}

await browser.close();
server.close();
if (problems.length) {
  console.error(`실패 ${problems.length}건\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('SYNK Think 브라우저 확인 통과: 1440px, 390px 가로 넘침 0px, 콘솔 오류 0건');
