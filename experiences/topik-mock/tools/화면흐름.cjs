'use strict';
/* 화면 흐름 — 빌드한 시험장(dist)을 띄워 첫 화면부터 결과 · 연습까지 차례로 지나가며 폭과 말마다 찍고 걸림을 센다.
 *
 *   node experiences/topik-mock/tools/화면흐름.cjs [--뿌리 experiences/topik-mock/dist] [--폭 1440,390] [--말 ko,en,mn] [--밖 <새 폴더>]
 *     결과는 <밖>/흐름.json과 장면마다 <밖>/후/<폭>/<말>-<장면>.png · .txt(보이는 글)다. 검수묶음.mjs 준비 --캡처가 이 꼴을 그대로 읽는다.
 *     아직 없는 폴더에만 쓴다. --밖이 없으면 .tmp/topik-mock-흐름-<시각>이다. 끝 코드: 0 걸림 없음 · 1 걸림 있음.
 *
 * 헤드리스 엣지에는 한국어 음성이 없을 수 있어서 합성 음성을 가짜로 끼운다(한 줄을 40ms에 읽는다).
 * 걸림은 화면확인.cjs의 probe와 같다: 콘솔 오류 · 실패 요청 · 가로 넘침 · 글 잘림 · 화면 밖 · 가림.
 * 다시 열거나 다른 창에서 넘겨받은 뒤 고른 답과 남은 시간이 그대로인지, 답이 엉뚱한 문항으로 가거나 묻지 않고 지워지지 않는지,
 * 음성 목록이 늦게 와도 방송이 한 번 시작되는지도 센다.
 * 띠(.strip) · 아래 막대(.bar) · 답안지 판(.sheet-wrap) · 확인 창(.scrim)이 덮는 것은 설계대로라 가림에서 뺀다. */
const fs = require('node:fs');
const path = require('node:path');
const { serve, probe } = require('./화면확인.cjs');
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
}

// 쪽 안에 끼우는 가짜 합성 음성. late면 음성 목록이 빈 채로 시작해 fakeVoice.arrive()를 부를 때 온다. started는 읽기 시작한 줄이다.
function fakeVoice({ late = false, lineMs = 40 }) {
  const voices = [
    { name: 'Test Korean Female', lang: 'ko-KR', default: true, localService: true, voiceURI: 'ko-f' },
    { name: 'Test Korean InJoon', lang: 'ko-KR', default: false, localService: true, voiceURI: 'ko-m' },
  ];
  const queue = [], started = [], requested = [];
  let listed = !late, timer = 0, current = null;
  function next() {
    current = queue.shift();
    if (!current) return;
    started.push(current.text);
    if (current.onstart) current.onstart({});
    timer = setTimeout(() => { const u = current; current = null; if (u && u.onend) u.onend({}); if (!current) next(); }, lineMs);
  }
  class FakeUtterance { constructor(text) { this.text = text; this.lang = ''; this.voice = null; this.rate = 1; this.pitch = 1; this.onstart = null; this.onend = null; this.onerror = null; } }
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => (listed ? voices.slice() : []),
    speak(u) { requested.push(u.text); queue.push(u); if (!current) next(); },
    cancel() { clearTimeout(timer); const u = current; queue.length = 0; current = null; if (u && u.onerror) u.onerror({ error: 'interrupted' }); },
    pause() {}, resume() {}, speaking: false, pending: false,
  });
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = FakeUtterance;
  window.fakeVoice = { started, requested, arrive() { listed = true; synth.dispatchEvent(new Event('voiceschanged')); } };
}

const LANGS = ['ko', 'en', 'mn'];
// 폭은 320~3840 사이 숫자만(390px처럼 단위를 붙이면 한 장도 안 찍고 걸림 0으로 끝나던 것을 막는다).
function widthsOf(text) {
  const widths = String(text).split(',').map(s => s.trim()).filter(Boolean).map(s => (/^\d+$/.test(s) ? Number(s) : NaN));
  if (!widths.length || widths.some(w => !Number.isInteger(w) || w < 320 || w > 3840)) throw new Error(`--폭은 320~3840 사이 숫자를 쉼표로 이어 준다: ${text}`);
  return widths;
}
// 말은 아는 것만, 하나는 있어야 한다(쉼표만 주면 한 장도 안 찍고 걸림 0으로 끝나던 것을 막는다).
function langsOf(text) {
  const langs = [...new Set(String(text).split(',').map(s => s.trim()).filter(Boolean))];
  if (!langs.length || langs.some(lang => !LANGS.includes(lang))) throw new Error(`--말은 ${LANGS.join(' · ')} 가운데서 쉼표로 이어 준다: ${text}`);
  return langs;
}

const IGNORE_COVER = '.strip, .bar, .sheet-wrap, .scrim, .onair';

const ESSAY_53 = '최근 한 연구소에서 성인 천 명을 대상으로 아침 식사 습관에 대해 조사하였다. 그 결과 아침 식사를 매일 한다고 응답한 사람은 2015년 45%에서 2025년 31%로 줄어든 것으로 나타났다. 아침을 거르는 이유로는 시간이 부족해서라는 응답이 가장 많았고, 입맛이 없어서라는 응답이 그 뒤를 이었다. 이러한 추세가 계속된다면 아침을 먹지 않는 사람은 앞으로 더 늘어날 것으로 보인다.';
const ESSAY_54 = `${'우리는 하루에도 여러 번 다른 사람의 도움을 받으며 살아간다. 도움을 주고받는 일은 관계를 가깝게 만들고 공동체를 단단하게 한다. '.repeat(4)}그러나 도움이 지나치면 스스로 해결하는 힘을 기르기 어렵다는 문제도 있다. 따라서 도움을 줄 때는 상대가 무엇을 원하는지 먼저 묻고, 스스로 할 수 있는 부분은 남겨 두는 태도가 필요하다. ${'이렇게 할 때 도움은 의존이 아니라 성장의 계기가 될 수 있다. '.repeat(3)}`;

// 새 창 묶음에서 일을 한다. 도중에 멈춰도 그 창 묶음은 닫는다.
async function inContext(browser, width, voice, work) {
  const mobile = width <= 500;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'ko-KR' });
  try {
    await context.addInitScript(fakeVoice, voice);
    return await work(context);
  } finally { await 닫기(context); }
}

async function flow(context, origin, { width, lang, outDir, report }) {
  const mobile = width <= 500;
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [], failed = [], lost = [];
  // 방문 측정 자리(topik_mock_complete)는 첫 쪽부터 모은다. 다시 열어도 이어 세도록 sessionStorage에 적는다.
  await page.addInitScript(() => window.addEventListener('synk:core-action', event => {
    const seen = JSON.parse(sessionStorage.getItem('flow.coreActions') || '[]');
    seen.push(event.detail?.action);
    sessionStorage.setItem('flow.coreActions', JSON.stringify(seen));
  }));
  // 실전 결과가 처음 열릴 때 한 번만 난다: 그 전에는 0번, 그 뒤로는 다시 그리거나 다시 열어도 1번이다.
  const coreSeen = async (when, want = 'topik_mock_complete') => {
    const seen = await page.evaluate(() => JSON.parse(sessionStorage.getItem('flow.coreActions') || '[]'));
    if (String(seen) !== want) lost.push(`${when}: 핵심 행동이 「${want || '없음'}」이어야 하는데 「${seen.join(', ') || '없음'}」`);
  };
  const watch = p => {
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    p.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    p.on('requestfailed', r => failed.push(`${r.url().replace(origin, '')} ${r.failure()?.errorText || ''}`));
    p.on('response', r => { if (r.status() >= 400) failed.push(`${r.url().replace(origin, '')} ${r.status()}`); });
  };
  watch(page);
  const dir = path.join(outDir, '후', String(width));
  fs.mkdirSync(dir, { recursive: true });
  const shot = async (scene, { full = false, target = page } = {}) => {
    // 앞에서 누른 자리에 마우스가 남으면 그 보기에 hover 면이 깔려 「고른 답」처럼 찍힌다 — 빈 구석으로 비켜 두고 찍는다.
    await page.mouse.move(2, 2);
    // 긴 화면을 통째로 찍을 때 스크롤이 내려가 있으면 위에 붙은 머리 막대가 그림 한가운데 찍힌다 — 맨 위로 올리고, 그 자리에서 검사하고 찍는다.
    if (full) await target.evaluate(() => window.scrollTo(0, 0));
    await target.waitForTimeout(220);
    const found = await target.evaluate(probe, { ignoreCover: IGNORE_COVER }), file = path.join(dir, `${lang}-${scene}`);
    await target.screenshot({ path: `${file}.png`, fullPage: full });
    fs.writeFileSync(`${file}.txt`, await target.evaluate(() => document.body.innerText));
    const problems = [
      ...lost.splice(0),
      ...errors.splice(0).map(e => `콘솔 오류: ${e}`),
      ...failed.splice(0).map(f => `실패 요청: ${f}`),
      ...(found.overflow ? [`가로 넘침 ${found.overflow}px`] : []),
      ...found.clipped.map(c => `글 잘림: ${c}`),
      ...found.offscreen.slice(0, 12).map(c => `화면 밖: ${c}`),
      ...found.covered.map(c => `가림: ${c}`),
    ];
    report.push({ lang, width, scene, problems });
    console.log(`${problems.length ? '✗' : '✓'} ${lang} @${width} ${scene}${problems.length ? `\n    ${problems.slice(0, 10).join('\n    ')}` : ''}`);
  };
  const click = async (selector, target = page) => { await target.locator(selector).first().click(); await target.waitForTimeout(120); };
  // 창을 다시 열거나 바꿔도 남아야 하는 것: 고른 답(「문항-보기」)과 남은 시간(앞에서 본 때부터 실제로 흐른 만큼만 준다). 보이는 동안에는 시계가 간다.
  let clock = null;
  const kept = async (when, answers, target = page, { away = 0 } = {}) => {
    const read = async () => { const [minutes, seconds] = (await target.locator('[data-clock]').textContent()).split(':').map(Number); return { left: minutes * 60 + seconds, at: Date.now() / 1000 }; };
    const marked = await target.locator('.desk .omr [aria-pressed="true"]').evaluateAll(cells => cells.map(cell => cell.dataset.key.replace('omr-false-', '')));
    if (String(marked) !== String(answers)) lost.push(`${when}: 고른 답이 ${answers}여야 하는데 ${marked.length ? marked : '하나도 없다'}`);
    const now = await read(), spent = clock ? clock.left - now.left : 0;
    if (clock && (spent < 0 || spent > now.at - clock.at - away + 2)) lost.push(`${when}: 남은 시간이 ${clock.left}초에서 ${now.left}초가 됐다(그사이 흐른 시간 ${Math.round(now.at - clock.at)}초, 시험장 밖 ${Math.round(away)}초)`);
    await target.waitForTimeout(2200);
    clock = await read();
    if (!(clock.left < now.left)) lost.push(`${when}: 2초가 지나도 남은 시간이 ${now.left}초에서 줄지 않는다`);
  };
  const submitSection = async () => {
    await click('[data-key="submit"]');
    await click('.dialog .go.small');
    await page.waitForSelector('[data-key="closed-go"]');
  };

  // 1. 첫 화면
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (lang !== 'ko') await click(`[data-key="lang-${lang}"]`);
  await page.waitForSelector('.entry');
  await shot('entry', { full: true });
  await page.getByRole('button', { name: 'TOPIK I', exact: true }).click();
  await shot('entry-topik-i', { full: true });
  await page.getByRole('button', { name: 'TOPIK II', exact: true }).click();

  // 2. 실전: 안내 → 듣기 준비 → 듣기 시험장
  await click('[data-key="start"]');
  await page.waitForSelector('[data-key="guide-go"]');
  await shot('guide', { full: true });
  await click('[data-key="guide-go"]');
  await page.waitForSelector('[data-key="ready-go"]');
  await shot('ready-listening');
  await click('[data-key="ready-go"]');
  await page.waitForSelector('.onair');
  await page.waitForTimeout(400);
  await shot('listening');
  // 시험지가 아직 덜 찼을 수 있어서 첫 문항 번호를 화면에서 읽는다.
  const n0 = Number(await page.locator('.q').first().getAttribute('data-item'));
  await click(`[data-key="choice-${n0}-1"]`);
  if (!mobile) await click(`[data-key="omr-false-${n0 + 1}-2"]`);
  else {
    await click('[data-key="sheet-btn"]');
    await page.waitForSelector('.omr.as-sheet');
    await shot('omr-sheet');
    await click(`[data-key="omr-true-${n0 + 1}-2"]`);
    await click('[data-key="sheet-close"]');
  }
  // 이어 풀기: 새로 고침 → 첫 화면의 이어 풀기
  // 첫 화면에 머문 동안(3초 넘게)은 시계가 멈춰 있어야 한다.
  await kept('시험장', [`${n0}-1`, `${n0 + 1}-2`]);
  const outAt = Date.now();
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-key="resume"]');
  await shot('entry-resume');
  await page.waitForTimeout(Math.max(0, 3000 - (Date.now() - outAt)));
  const away = (Date.now() - outAt) / 1000;
  await click('[data-key="resume"]');
  await page.waitForSelector('.onair');
  await kept('이어 푼 창', [`${n0}-1`, `${n0 + 1}-2`], page, { away });
  if (!mobile && lang === 'ko') {
    // 다른 창에서 같은 시험을 열면 이 창은 멈춘다. 그 창에서 고친 답은 창을 닫고 여기서 이어받은 뒤에도 남는다.
    const other = await context.newPage();
    watch(other);
    await other.goto(`${origin}/`, { waitUntil: 'networkidle' });
    await other.locator('[data-key="resume"]').click();
    await page.waitForSelector('[data-key="take"]');
    await shot('paused');
    await other.waitForSelector('.onair');
    await kept('다른 창', [`${n0}-1`, `${n0 + 1}-2`], other);
    await click(`[data-key="omr-false-${n0 + 1}-3"]`, other);
    await kept('다른 창에서 고친 뒤', [`${n0}-1`, `${n0 + 1}-3`], other);
    await Promise.all([other.waitForEvent('close'), other.close({ runBeforeUnload: true })]);
    await click('[data-key="take"]');
    await page.waitForSelector('.onair');
    await kept('이어받은 창', [`${n0}-1`, `${n0 + 1}-3`]);
  }
  await click('[data-key="submit"]');
  await page.waitForSelector('.dialog');
  await shot('submit-dialog');
  await click('.dialog .go.small');
  await page.waitForSelector('[data-key="closed-go"]');
  await shot('closed');

  // 3. 쓰기
  await click('[data-key="closed-go"]');
  await page.waitForSelector('[data-key="ready-go"]');
  await click('[data-key="ready-go"]');
  await page.waitForSelector('.wdesk');
  await page.locator('[data-key="w-51-a"]').fill('시간을 바꿀 수 있을까요');
  await page.locator('[data-key="w-51-b"]').fill('다음 주 수요일 오후에 가능합니다');
  await shot('writing-51', { full: true });
  await page.locator('.wq .pick button').nth(2).click();
  await page.locator('[data-key="w-53"]').fill(ESSAY_53);
  await shot('writing-53', { full: true });
  await page.locator('.wq .pick button').nth(3).click();
  await page.locator('[data-key="w-54"]').fill(ESSAY_54);
  await shot('writing-54', { full: true });
  if (mobile) { await click('[data-key="zoom"]'); await shot('writing-54-zoom', { full: true }); }
  await submitSection();

  // 4. 쉬는 시간 → 읽기
  await click('[data-key="closed-go"]');
  await page.waitForSelector('[data-key="break-go"]');
  await shot('break');
  await click('[data-key="break-go"]');
  await page.waitForSelector('[data-key="ready-go"]');
  await click('[data-key="ready-go"]');
  await page.waitForSelector('.desk');
  await shot('reading');
  for (let n = 1; n <= 6; n += 1) {
    const choice = page.locator('.q.now .choices button').nth(n % 4);
    if (await choice.count()) await choice.click();
    const nextBtn = page.locator(mobile ? '.bar .next' : '[data-key="next"]').first();
    if (await nextBtn.isEnabled()) { await nextBtn.click(); await page.waitForTimeout(120); }
  }
  await shot('reading-later');
  if (!mobile) { await click('[data-key="jump-false"]'); await shot('reading-jump'); }
  await submitSection();

  // 5. 결과 · 쓰기 스스로 매기기 · 틀린 문제 다시 풀기
  await coreSeen('마지막 영역을 끝내기 전', '');
  await click('[data-key="closed-go"]');
  await page.waitForSelector('.result');
  await shot('result', { full: true });
  await coreSeen('결과가 처음 열린 뒤');
  await click('[data-key="self"]');
  await page.waitForSelector('[data-key="self-done"]');
  const levels = page.locator('.levels button');
  if (await levels.count()) await levels.nth(1).click();
  await shot('self', { full: true });
  // 스스로 매기기 화면도 결과처럼 안쪽 여백 안에 놓인다(제목이 화면 왼쪽 끝에 붙지 않는다, Fable 12-10).
  const selfLeft = await page.locator('.result.self h1.title').evaluate(el => el.getBoundingClientRect().left);
  if (selfLeft < 12) lost.push(`스스로 매기기 제목이 왼쪽 끝에 붙었다: ${Math.round(selfLeft)}px`);
  await click('[data-key="self-done"]');
  await page.waitForSelector('.result');
  await coreSeen('스스로 매기고 결과로 돌아온 뒤');
  // 성적표 카드: 미리 보기가 칠해진 뒤 저장을 누르면 1080x1350 PNG를 내려받는다(헤드리스에서는 공유 창 대신 내려받기로 본다).
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
  const painted = await page.waitForFunction(() => {
    const canvas = document.querySelector('.share canvas');
    return canvas && canvas.toDataURL('image/png').length > 30000;
  }, null, { timeout: 15000 }).then(() => true, () => { lost.push('성적표 카드 미리 보기가 15초 안에 칠해지지 않았다'); return false; });
  if (painted) {
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator('[data-key="card-save"]').click()]);
    const saved = path.join(dir, `${lang}-card.png`);
    await download.saveAs(saved);
    const head = fs.readFileSync(saved);
    const size = head.length > 24 && head.subarray(12, 16).toString('latin1') === 'IHDR' ? `${head.readUInt32BE(16)}x${head.readUInt32BE(20)}` : 'PNG 아님';
    if (size !== '1080x1350') lost.push(`성적표 카드가 1080x1350 PNG가 아니다: ${size}`);
    if (!/^topik-mock-topik-ii\.png$/.test(download.suggestedFilename())) lost.push(`성적표 카드 파일 이름: ${download.suggestedFilename()}`);
  }
  await shot('result-card');
  if (await page.locator('[data-key="retry"]').count()) {
    await click('[data-key="retry"]');
    await page.waitForSelector('.practice');
    await shot('retry');
    const first = page.locator('.choices button:not([disabled])').first();
    if (await first.count()) { await first.click(); await shot('retry-feedback', { full: true }); }
    await click('[data-key="back-result"]');
    await page.waitForSelector('.result');
    await coreSeen('틀린 문제 연습에서 결과로 돌아온 뒤');
  }
  await click('[data-key="again"]');
  await page.waitForSelector('[data-key="dlg-new"]'); // 결과도 지우기 전에 묻는다
  await shot('result-again');
  await click('[data-key="dlg-close"]');

  // 6. 연습: 듣기 · 쓰기
  await click('.result [data-key="home"]'); // 단추 줄 아래에 다른 쪽으로 가는 글도 있어 차례로 고르지 않는다
  await page.waitForSelector('.entry');
  await click('[data-key="start"]');
  await page.waitForSelector('[data-key="dlg-resume"]');
  await shot('entry-last-result');
  // 지난 결과를 다시 열어도 핵심 행동은 더 나지 않는다.
  await click('[data-key="dlg-resume"]');
  await page.waitForSelector('.result');
  await coreSeen('지난 결과를 다시 연 뒤');
  await click('.result [data-key="home"]'); // 단추 줄 아래에 다른 쪽으로 가는 글도 있어 차례로 고르지 않는다
  await page.waitForSelector('.entry');
  await page.reload({ waitUntil: 'networkidle' });
  await coreSeen('첫 화면을 새로 연 뒤');
  await page.locator('.scope-row .pick button').nth(1).click();
  await click('[data-key="start-practice"]');
  await page.waitForSelector('.practice');
  await shot('practice-listening');
  const play = page.locator('[data-key^="play-"]');
  if (await play.count()) { await play.first().click(); await page.waitForTimeout(150); }
  await page.locator('.choices button').first().click();
  await page.locator('details.script summary').first().click().catch(() => {});
  await shot('practice-listening-feedback', { full: true });
  await click('[data-key="practice-home"]');
  await page.waitForSelector('.entry');
  await page.locator('.scope-row .pick button').nth(2).click();
  await click('[data-key="start-practice"]');
  await page.waitForSelector('[data-key="dlg-new"]'); // 풀던 연습이 있으면 지우기 전에 묻는다
  await shot('entry-restart');
  await click('[data-key="dlg-close"]');
  await click('[data-key="discard-practice"]');
  await click('[data-key="dlg-new"]');
  await page.waitForSelector('.resume', { state: 'detached' }); // 카드의 「처음부터 새로」도 같은 확인을 거쳐 기록만 지운다
  await click('[data-key="start-practice"]');
  await page.waitForSelector('.practice');
  await page.locator('[data-key="w-51-a"]').fill('시간을 바꿀 수 있을까요');
  await click('[data-key="w-done-51"]');
  await shot('practice-writing', { full: true });
}

/** 숫자 키가 다른 문항의 답을 바꾸거나 적은 답이 묻지 않고 지워지지 않는지 본다. 걸림 목록을 돌려준다. */
async function answersStay(context, origin) {
  const problems = [];
  const same = (what, got, want) => { if (String(got) !== String(want)) problems.push(`${what}: 「${want}」여야 하는데 「${got}」`); };
  const open = async () => { const page = await context.newPage(); page.setDefaultTimeout(15000); await page.goto(`${origin}/`, { waitUntil: 'networkidle' }); return page; };
  const click = async (page, ...keys) => { for (const key of keys) await page.locator(`[data-key="${key}"]`).click(); };
  const now = page => page.locator('.q.now').getAttribute('data-item');
  // 이어 풀기는 자리를 받은 뒤 그리므로, 답안지가 그려질 때까지 기다린 뒤 센다(바쁜 PC에서 빈 답으로 읽던 일, 12-09).
  const marked = async page => (await page.locator('.desk .omr').first().waitFor(), page).locator('.desk .omr [aria-pressed="true"]').evaluateAll(cells => cells.map(cell => cell.dataset.key.replace('omr-false-', '')));

  // 1번이 나오는 동안 5번을 보던 학생은 다시 열고 이어 풀어도 5번이다.
  const page = await open();
  await click(page, 'start', 'guide-go', 'ready-go', 'rn-false-5');
  await page.reload({ waitUntil: 'networkidle' });
  await click(page, 'resume');
  same('이어 푼 뒤 지금 문항', await now(page), 5);
  // 키보드로 5번 보기를 짚은 채 방향키로 옮기면 숫자 키는 6번에 적힌다.
  await page.locator('[data-key="choice-5-0"]').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  same('방향키로 옮긴 뒤 초점', await page.evaluate(() => document.activeElement.dataset.key), 'choice-6-0');
  await page.keyboard.press('2');
  same('방향키로 옮긴 뒤 숫자 키로 고른 답', await marked(page), '6-1');

  // 지울지 묻는 사이 다른 창에서 적은 답은 지우지 않는다.
  await page.reload({ waitUntil: 'networkidle' });
  await click(page, 'discard-real');
  const other = await open();
  await click(other, 'resume', 'omr-false-7-2');
  await Promise.all([other.waitForEvent('close'), other.close({ runBeforeUnload: true })]);
  await click(page, 'dlg-new', 'resume');
  same('묻는 사이 다른 창에서 적은 답', await marked(page), '6-1,7-2');

  // 연습의 마지막 문제에서 「처음부터 다시」를 눌러도 묻기 전에는 지우지 않는다.
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.scope-row .pick button').nth(2).click();
  await click(page, 'start-practice');
  await page.locator('[data-key="w-51-a"]').fill('시간을 바꿀 수 있을까요');
  await click(page, 'p-next', 'p-next', 'p-next', 'p-again', 'dlg-close', 'p-prev', 'p-prev', 'p-prev');
  same('다시 풀지 않기로 한 뒤 51번 답', await page.locator('[data-key="w-51-a"]').inputValue(), '시간을 바꿀 수 있을까요');
  await click(page, 'p-next', 'p-next', 'p-next', 'p-again', 'dlg-new');
  same('다시 풀기로 한 뒤 51번 답', await page.locator('[data-key="w-51-a"]').inputValue(), '');
  return problems;
}

/** 듣던 방송을 잇는 순간 기기의 음성 목록이 아직 비어 있는 때를 본다. 걸림 목록을 돌려준다(목록을 2초 안에 못 보내 재지 못했으면 null). */
async function lateVoices(context, origin) {
  // 구운 소리가 있는 시험지도 합성 음성으로 읽게 한다.
  await context.route('**/data/*.json', async route => {
    const response = await route.fetch(), form = await response.json();
    for (const item of form.items) if (item.audio) item.audio.status = 'pending';
    await route.fulfill({ response, json: form });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${origin}/`);
  await page.evaluate(() => window.fakeVoice.arrive());
  for (const key of ['start', 'guide-go', 'ready-go']) await page.locator(`[data-key="${key}"]`).click();
  await page.waitForFunction(() => window.fakeVoice.started.length);
  await page.reload({ waitUntil: 'commit' });
  await page.locator('[data-key="resume"]').click();
  await page.waitForSelector('.onair');
  // 목록이 온 소식은 여러 번 올 수 있다. 시험장은 쪽을 연 지 2초가 지나면 더 기다리지 않으므로 그때까지 지켜본다.
  const { at, early } = await page.evaluate(() => {
    const seen = { at: performance.now(), early: window.fakeVoice.started.length };
    window.fakeVoice.arrive();
    window.fakeVoice.arrive();
    return seen;
  });
  if (at > 1900) return null;
  await page.waitForTimeout(2300);
  const { lines, asked } = await page.evaluate(() => {
    const { started, requested } = window.fakeVoice;
    return { lines: started.length, asked: requested.filter(text => text === requested[0]).length };
  });
  return [
    ...(early ? ['음성 목록이 오기 전에 방송을 읽기 시작했다'] : []),
    ...(lines === 1 ? [] : [`음성 목록이 늦게 오면 방송의 첫 줄을 한 번이 아니라 ${lines}번 읽는다`]),
    ...(asked === 1 ? [] : [`음성 목록이 늦게 오면 방송의 첫 줄을 한 번이 아니라 ${asked}번 읽으라고 넣는다`]),
  ];
}

async function main() {
  const root = arg('--뿌리', 'experiences/topik-mock/dist');
  const widths = widthsOf(arg('--폭', '1440,390'));
  const langs = langsOf(arg('--말', LANGS.join(',')));
  const outDir = path.resolve(arg('--밖', path.join('.tmp', `topik-mock-흐름-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`)));
  fs.mkdirSync(path.dirname(outDir), { recursive: true });
  fs.mkdirSync(outDir); // 이미 있는 폴더면 멈춘다
  const { chromium } = require('playwright');
  const server = await serve(root);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'msedge' });
  const report = [];
  const stopped = (lang, width, error) => {
    report.push({ lang, width, scene: '흐름 멈춤', problems: [String(error.message || error).split('\n')[0]] });
    console.log(`✗ ${lang} @${width} 흐름 멈춤: ${String(error.message || error).split('\n').slice(0, 3).join(' / ')}`);
  };
  try {
    for (const lang of langs) {
      for (const width of widths) {
        try { await inContext(browser, width, {}, context => flow(context, origin, { width, lang, outDir, report })); } catch (error) { stopped(lang, width, error); }
      }
    }
    // 아래 둘은 말과 폭에 따라 달라지지 않아서 한 번만 본다.
    const once = (scene, problems) => {
      report.push({ lang: 'ko', width: 1440, scene, problems });
      console.log(`${problems.length ? '✗' : '✓'} ko @1440 ${scene}${problems.map(p => `\n    ${p}`).join('')}`);
    };
    try { once('answers-stay', await inContext(browser, 1440, {}, context => answersStay(context, origin))); } catch (error) { stopped('ko', 1440, error); }
    // 컴퓨터가 바빠 재지 못했으면 두 번 더 해 본다.
    try {
      let problems = null;
      for (let i = 0; i < 3 && !problems; i += 1) problems = await inContext(browser, 1440, { late: true, lineMs: 600000 }, context => lateVoices(context, origin));
      once('late-voices', problems ?? ['음성 목록이 늦게 오는 때를 재지 못했다: 쪽을 열고 이어 푸는 데 2초가 넘게 걸린다']);
    } catch (error) { stopped('ko', 1440, error); }
  } finally {
    await 닫기(browser);
    server.close();
  }
  fs.writeFileSync(path.join(outDir, '흐름.json'), JSON.stringify(report, null, 2));
  const total = report.reduce((n, r) => n + r.problems.length, 0);
  console.log(`장면 ${report.length}개 · 걸림 ${total} · ${outDir}`);
  process.exitCode = total ? 1 : 0;
}

if (require.main === module) 화면시험({ 분: 20 }, main);
module.exports = { langsOf };
