// SYNK Proof 화면 검증(헤드리스 크롬)
// 실행: node experiences/synk-proof/qa/verify.mjs [스크린샷 폴더]
// 1440px 2단 / 390px 한 줄에서 가로 넘침 0px, 콘솔 오류(CSP 위반 포함) 0건, 외부 요청 0건,
// 실패한 요청과 400 이상 응답 0건, 로드된 FontFace 목록의 SUIT 실측 적재,
// 샘플 1클릭 체험, 가림 미리 보기 토글, 2만 자 초과 안내, 제안 적용(포커스 보존), 재점검 전 복사 차단, 내 초안 되돌리기, 초안 비우기,
// 저장소에 페르소나 키 하나만 남는지, #cards, #finalText, #maskedView 어디에도 HTML이 주입되지 않는지 확인한다.
// 1.5단계: 마감 리포트 카드 PNG(1080x1350) 내려받기, 복사 형식 전환, .md 파일 고르기와 .txt 끌어 놓기,
// 여러 파일, PDF, 이름만 .txt인 그림 파일 거절을 확인한다.
// 설치된 크롬으로 돌릴 때: CHROMIUM_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const OUT = process.argv[2] || path.join(os.tmpdir(), 'synk-proof-qa');
mkdirSync(OUT, { recursive: true });

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/experiences/synk-proof/`;

async function launch() {
  const args = ['--no-sandbox'];
  const envPath = process.env.CHROMIUM_PATH;
  if (envPath) return chromium.launch({ headless: true, args, executablePath: envPath });
  try { return await chromium.launch({ headless: true, args }); } catch { return await chromium.launch({ headless: true, args, executablePath: '/usr/bin/chromium' }); }
}

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); };

const browser = await launch();
for (const vp of [{ w: 1440, h: 900, name: 'desktop' }, { w: 390, h: 844, name: 'mobile' }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  const external = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const badRequests = [];
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) external.push(r.url()); });
  page.on('requestfailed', (r) => badRequests.push(`실패 ${r.url()} ${r.failure() ? r.failure().errorText : ''}`));
  page.on('response', (res) => { if (res.status() >= 400) badRequests.push(`${res.status()} ${res.url()}`); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(await overflow() <= 0, `${vp.name}: 첫 화면 가로 넘침 0px`);
  // document.fonts.check는 대체 글꼴로도 참이 될 수 있어, 실제로 로드된 FontFace 목록에서 확인한다
  const fontsOk = await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => (f.family.includes('SUIT') ? f.load().catch(() => null) : null)));
    return [...document.fonts].some((f) => f.family.includes('SUIT') && f.status === 'loaded');
  });
  check(fontsOk, `${vp.name}: SUIT 자립 폰트 적재(FontFace loaded)`);
  await page.screenshot({ path: path.join(OUT, `${vp.name}-empty.png`), fullPage: true });

  await page.click('#sampleBtn');
  await page.waitForSelector('#cards .card');
  const cards = await page.locator('#cards .card').count();
  check(cards >= 4, `${vp.name}: 샘플 1클릭으로 점검 카드 ${cards}장`);
  const summary = await page.locator('#summary').innerText();
  check(summary.includes('숫자, 날짜, 주요 표기 확인됨'), `${vp.name}: 사실 고정 배지`);
  check(await overflow() <= 0, `${vp.name}: 결과 화면 가로 넘침 0px`);
  if (vp.name === 'desktop') {
    const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length);
    check(cols === 2, 'desktop: 2단 배치');
  } else {
    const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length);
    check(cols === 1, 'mobile: 한 줄 배치');
  }
  await page.waitForTimeout(1100); // 카드 등장 움직임이 끝난 뒤 찍는다
  await page.screenshot({ path: path.join(OUT, `${vp.name}-results.png`), fullPage: true });

  const firstLabel = await page.locator('#cards .card .card-sid').first().innerText();
  check(/^문장 \d+$/.test(firstLabel), `${vp.name}: 카드 머리 표기 ${firstLabel}`);
  check((await page.locator('#maskToggle').getAttribute('aria-pressed')) === null, `${vp.name}: 가림 토글 aria-pressed 없음`);

  // 카드 하나 적용 → 같은 카드의 같은 버튼에 포커스가 남고 등장 움직임은 다시 재생되지 않는다
  const firstApply = page.locator('#cards .card button[data-action="apply"]').first();
  const sid = await firstApply.evaluate((b) => b.closest('.card').dataset.sid);
  await firstApply.click();
  const focusOk = await page.evaluate((s) => {
    const a = document.activeElement;
    return !!a && a.dataset.action === 'apply' && a.closest('.card').dataset.sid === s && a.closest('.card').classList.contains('is-settled');
  }, sid);
  check(focusOk, `${vp.name}: 제안 적용 뒤 포커스 보존, 움직임 재생 없음`);

  // 제안 적용 → 마감본 반영
  const before = await page.locator('#finalText').innerText();
  await page.click('#applyAllBtn');
  const after = await page.locator('#finalText').innerText();
  check(before !== after && !after.includes('결론적으로'), `${vp.name}: 전체 제안 적용이 마감본에 반영`);
  check(after.includes('40%') && after.includes('2026년 1월 15일'), `${vp.name}: 마감본 사실 유지`);

  // 가림 미리 보기 토글
  await page.click('#maskToggle');
  const masked = await page.locator('#maskedView').innerText();
  check(!masked.includes('김민수') && masked.includes('⟪PII:사람:1⟫'), `${vp.name}: 가림 결과 미리 보기`);
  check((await page.locator('#maskToggle').innerText()) === '원문으로 보기', `${vp.name}: 토글 문구 전환`);
  await page.screenshot({ path: path.join(OUT, `${vp.name}-masked.png`), fullPage: false });
  await page.click('#maskToggle');
  check((await page.locator('#maskToggle').innerText()) === '가림 결과 미리 보기', `${vp.name}: 원문으로 복귀`);

  // 마감 리포트 카드: 브라우저 안에서 1080x1350 PNG를 그려 내려받는다(외부 요청 없음)
  check(!(await page.locator('#reportBtn').isDisabled()), `${vp.name}: 점검 뒤 리포트 카드 저장 가능`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#reportBtn')]);
  const reportPath = path.join(OUT, `${vp.name}-report.png`);
  await download.saveAs(reportPath);
  const png = readFileSync(reportPath);
  const pngOk = png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  check(pngOk && png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1350, `${vp.name}: 리포트 카드 PNG 1080x1350 (${png.readUInt32BE(16)}x${png.readUInt32BE(20)})`);
  check(/^synk-proof-report-\d{8}-\d{4}\.png$/.test(download.suggestedFilename()), `${vp.name}: 리포트 파일 이름 ${download.suggestedFilename()}`);
  check((await page.locator('.toast').innerText()) === '리포트 카드를 저장했습니다.', `${vp.name}: 저장 안내`);
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'reportBtn'), `${vp.name}: 저장 뒤 포커스 제자리`);

  // 복사 형식: 기본은 순수 텍스트, 고르면 눌림 상태가 바뀐다
  check((await page.locator('.fmt[data-format="text"]').getAttribute('aria-pressed')) === 'true', `${vp.name}: 복사 형식 기본 순수 텍스트`);
  await page.click('.fmt[data-format="markdown"]');
  check((await page.locator('.fmt[data-format="markdown"]').getAttribute('aria-pressed')) === 'true'
    && (await page.locator('.fmt[data-format="text"]').getAttribute('aria-pressed')) === 'false', `${vp.name}: 마크다운 고름`);
  await page.click('.fmt[data-format="text"]');

  // 글 파일 불러오기(파일 고르기): .md는 마크다운 형식으로 바뀌고, 점검 뒤 형식에 따라 마감본 표시가 달라진다
  const mdDraft = '# 제안 개요\n\n**계약금 20%**, 잔금 80%입니다.\n결론적으로 다양한 방법이 있습니다.';
  const typedDraft = '내가 직접 쓴 초안입니다.';
  await page.fill('#draft', typedDraft);
  await page.setInputFiles('#fileInput', { name: '초안.md', mimeType: 'text/markdown', buffer: Buffer.from(mdDraft, 'utf8') });
  await page.waitForFunction((t) => document.querySelector('#draft').value === t, mdDraft);
  check(true, `${vp.name}: .md 파일 고르기로 초안 담기`);
  check((await page.locator('#statusLine').innerText()) === '파일을 불러왔습니다.', `${vp.name}: 파일 불러옴 안내`);
  check((await page.locator('.fmt[data-format="markdown"]').getAttribute('aria-pressed')) === 'true', `${vp.name}: .md를 불러오면 마크다운 형식`);
  await page.click('#startBtn');
  await page.waitForSelector('#finalText', { state: 'visible' });
  check((await page.locator('#finalText').innerText()).includes('**계약금 20%**'), `${vp.name}: 마크다운 형식 마감본`);
  await page.click('.fmt[data-format="text"]');
  const plainFinal = await page.locator('#finalText').innerText();
  check(!plainFinal.includes('**') && !plainFinal.includes('# ') && plainFinal.includes('계약금 20%'), `${vp.name}: 순수 텍스트 마감본`);
  await page.click('#restoreBtn');
  check((await page.locator('#draft').inputValue()) === typedDraft, `${vp.name}: 불러오기 전 내 초안 되돌리기`);

  // 끌어 놓기: 표시가 켜졌다 꺼지고, .txt는 초안으로, 여러 개와 글 아닌 파일은 거절
  const dropFiles = (files) => page.evaluate(async (list) => {
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }));
    const box = document.querySelector('#editorBox');
    box.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const during = box.classList.contains('is-drag');
    box.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    box.dispatchEvent(drop);
    await new Promise((r) => setTimeout(r, 150));
    return { during, after: box.classList.contains('is-drag'), prevented: drop.defaultPrevented };
  }, files);
  const txt = '2025년 국내 매출은 40% 증가했습니다.';
  const dropped = await dropFiles([{ name: 'memo.txt', type: 'text/plain', bytes: [...Buffer.from(txt, 'utf8')] }]);
  check(dropped.during && !dropped.after && dropped.prevented, `${vp.name}: 끌어 놓기 표시 켜짐, 놓으면 꺼짐, 브라우저 기본 열기 막음`);
  check((await page.locator('#draft').inputValue()) === txt, `${vp.name}: .txt 끌어 놓기로 초안 담기`);
  const before2 = await page.locator('#draft').inputValue();
  await dropFiles([{ name: 'a.txt', type: 'text/plain', bytes: [65] }, { name: 'b.txt', type: 'text/plain', bytes: [66] }]);
  check((await page.locator('#statusLine').innerText()) === '파일은 한 번에 하나만 불러올 수 있습니다.' && (await page.locator('#draft').inputValue()) === before2, `${vp.name}: 여러 파일 거절, 초안 그대로`);
  await page.setInputFiles('#fileInput', { name: '제안서.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 x') });
  check((await page.locator('#statusLine').innerText()) === '.txt, .md 글 파일만 불러올 수 있습니다.', `${vp.name}: PDF 거절`);
  await page.setInputFiles('#fileInput', { name: '위장.txt', mimeType: 'text/plain', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]) });
  check((await page.locator('#statusLine').innerText()) === '글자로 읽을 수 없는 파일입니다.' && (await page.locator('#draft').inputValue()) === before2, `${vp.name}: 이름만 .txt인 그림 파일 거절`);
  // 보관한 내 초안: 샘플이나 손대지 않은 파일 글은 내 초안으로 보관하지 않고, 같은 파일을 다시 불러와도 내 초안을 지킨다
  const pickFile = async (name, text) => {
    await page.setInputFiles('#fileInput', { name, mimeType: 'text/plain', buffer: Buffer.from(text, 'utf8') });
    await page.waitForFunction((t) => document.querySelector('#draft').value === t, text);
  };
  await page.click('#clearBtn');
  await page.click('#sampleBtn');
  await page.waitForSelector('#cards .card');
  await pickFile('a.txt', '파일 가 글입니다.');
  check(await page.locator('#restoreBtn').isHidden(), `${vp.name}: 샘플 뒤 파일 불러오기에는 되돌리기 없음`);
  const mine2 = '내가 다시 쓴 초안입니다.';
  await page.fill('#draft', mine2);
  await page.click('#sampleBtn');
  await page.waitForSelector('#cards .card');
  await pickFile('b.txt', '파일 나 글입니다.');
  await pickFile('c.txt', '파일 다 글입니다.');
  await pickFile('c.txt', '파일 다 글입니다.');
  await page.click('#restoreBtn');
  check((await page.locator('#draft').inputValue()) === mine2, `${vp.name}: 샘플과 파일을 여러 번 거쳐도 내 초안 되돌리기`);
  check(await overflow() <= 0, `${vp.name}: 파일 불러오기 뒤 가로 넘침 0px`);
  await page.click('#sampleBtn');
  await page.waitForSelector('#cards .card');
  await page.click('#applyAllBtn');

  // 독자 바꾸기 → 저장소에는 페르소나 키 하나
  await page.click('.chip[data-persona="judge"]');
  const ls = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  check(JSON.stringify(ls) === JSON.stringify({ 'synk-proof:persona:v1': 'judge' }), `${vp.name}: 저장소 ${JSON.stringify(ls)}`);
  const ss = await page.evaluate(() => sessionStorage.length);
  check(ss === 0, `${vp.name}: sessionStorage 비어 있음`);

  // 재점검 전에는 마감본 복사 막힘, 옛 마감본 숨김
  await page.locator('#draft').press('End');
  await page.locator('#draft').type(' 추가');
  check(await page.locator('#copyBtn').isDisabled(), `${vp.name}: 초안이 바뀌면 마감본 복사 비활성`);
  check(!(await page.locator('#finalText').isVisible()), `${vp.name}: 재점검 전 옛 마감본 숨김`);

  // 빈 초안 점검: 가림 보기 중이면 원문 입력창으로 돌아가 이유를 알린다
  await page.click('#clearBtn');
  check((await page.locator('#draft').inputValue()) === '' && (await page.locator('#cards .card').count()) === 0, `${vp.name}: 초안 비우기 즉시 초기화`);
  await page.click('#maskToggle');
  await page.click('#startBtn');
  check((await page.locator('#statusLine').innerText()) === '먼저 점검할 초안을 붙여 넣어 주세요.' && (await page.locator('#draft').isVisible()), `${vp.name}: 빈 초안 안내와 원문 입력창 복귀`);

  // 내 초안 보호: 샘플로 바꾼 뒤 되돌리기
  const mine = '제 초안입니다. 결론적으로 다양한 방법이 있습니다.';
  await page.fill('#draft', mine);
  await page.click('#sampleBtn');
  await page.waitForSelector('#restoreBtn:not([hidden])');
  check((await page.locator('#statusLine').innerText()) === '샘플 초안으로 바꿨습니다.', `${vp.name}: 샘플 교체 안내`);
  await page.click('#restoreBtn');
  check((await page.locator('#draft').inputValue()) === mine && (await page.locator('#restoreBtn').isHidden()), `${vp.name}: 내 초안 되돌리기`);

  // 2만 자 초과 붙여넣기: 잘라 담고 상태 줄에 잘림을 알린다(강제 maxlength로 침묵하지 않는다)
  await page.fill('#draft', '가'.repeat(20050));
  check((await page.locator('#draft').inputValue()).length === 20000, `${vp.name}: 2만 자 초과분 잘라 담기`);
  check((await page.locator('#statusLine').innerText()) === '초안은 2만 자까지 점검합니다.', `${vp.name}: 2만 자 초과 안내 노출`);

  // 2만 자가 찬 글 가운데에 치면 이번 입력만 되돌리고 기존 글 꼬리와 커서 위치를 지킨다
  const full = '가'.repeat(19996) + '끝꼬리.';
  await page.fill('#draft', full);
  await page.locator('#draft').evaluate((t) => t.setSelectionRange(100, 100));
  await page.keyboard.type('나');
  const mid = await page.locator('#draft').evaluate((t) => ({ v: t.value, s: t.selectionStart, e: t.selectionEnd }));
  check(mid.v === full, `${vp.name}: 한도 가운데 입력에도 꼬리 보존`);
  check(mid.s === 100 && mid.e === 100, `${vp.name}: 한도 가운데 입력 뒤 커서 제자리 ${mid.s}`);
  check((await page.locator('#statusLine').innerText()) === '초안은 2만 자까지 점검합니다.', `${vp.name}: 한도 가운데 입력 안내 유지`);

  // XSS: 사용자 글은 글자로만 보인다(카드, 마감본, 가림 미리 보기 모두)
  await page.click('#clearBtn');
  await page.fill('#draft', '<img src=x onerror="window.__x=1">최고의 결과입니다. 결론적으로 <b>다양한</b> 방법이 있습니다. 대표 김민수 <svg onload="window.__x=1"></svg>');
  await page.click('#startBtn');
  await page.waitForSelector('#cards .card');
  await page.click('#applyAllBtn');
  await page.click('#maskToggle');
  const sel = ['#cards', '#finalText', '#maskedView'].map((id) => `${id} img, ${id} b, ${id} svg`).join(', ');
  const xss = await page.evaluate((q) => window.__x === 1 || !!document.querySelector(q), sel);
  check(!xss, `${vp.name}: HTML 주입 실행 0건(#cards, #finalText, #maskedView)`);
  check((await page.locator('#maskedView').innerText()).includes('<img'), `${vp.name}: 가림 미리 보기는 글자로만 보인다`);
  await page.click('#maskToggle');

  check(errors.length === 0, `${vp.name}: 콘솔 오류 0건 ${errors.join(' | ')}`);
  check(external.length === 0, `${vp.name}: 외부 요청 0건 ${external.join(' ')}`);
  check(badRequests.length === 0, `${vp.name}: 실패 요청, 400 이상 응답 0건 ${badRequests.join(' | ')}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(`스크린샷: ${OUT}`);
if (failures.length) { console.error(`실패 ${failures.length}건`); process.exit(1); }
console.log('전부 통과');
