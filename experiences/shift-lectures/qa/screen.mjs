// SHIFT AI 출강 안내(experiences/shift-lectures)를 실제 브라우저로 열어 누르고, 캡처와 결과를 남긴다.
//   node experiences/shift-lectures/qa/screen.mjs
// 이 폴더를 라이브와 같은 /shift/lectures/ 주소로 Node 내장 http에 띄우고(폴더 밖 요청은 404), Playwright Chromium으로 1440×900과 390×844를 본다.
// 캡처와 결과는 저장소 루트의 .tmp/shift-lectures-qa/에 남긴다(공개 저장소에 넣지 않는다). 하나라도 실패하면 종료 코드 1.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');
const root = path.resolve(site, '../..');
const outDir = path.join(root, '.tmp', 'shift-lectures-qa');
const require = createRequire(import.meta.url);
const BASE_PATH = '/shift/lectures/';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
};

function serve() {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (!p.startsWith(BASE_PATH)) { res.writeHead(404).end('outside'); return; }
    let rel = p.slice(BASE_PATH.length) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(site, rel);
    if (!file.startsWith(site + path.sep) || file.includes(`${path.sep}qa${path.sep}`)) { res.writeHead(404).end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

/** Playwright는 이 작업본, 공용 작업본(git 공통 폴더의 위) 순으로 찾는다. */
async function loadPlaywright() {
  try { return (await import('playwright')).chromium; } catch { /* 아래로 */ }
  const tries = [];
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
    tries.push(path.join(path.dirname(common), 'package.json'));
  } catch { /* git이 없을 수 있다 */ }
  for (const t of tries) {
    try { return createRequire(t)('playwright').chromium; } catch { /* 다음 */ }
  }
  throw new Error('playwright를 찾지 못했습니다. 공용 작업본에서 npm install을 하거나 이 작업본에 설치해 주십시오.');
}

async function launch(chromium) {
  let last;
  for (const t of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await chromium.launch({ headless: true, ...t }); } catch (e) { last = e; }
  }
  throw last;
}

let tool = null;
try { tool = require(path.join(root, 'tools', 'lib', '화면시험.cjs')); } catch { /* 다른 PC에는 없을 수 있다 */ }
const close = tool?.닫기 || ((b) => b.close());

async function run() {
  const chromium = await loadPlaywright();
  fs.mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}${BASE_PATH}`;
  const browser = await launch(chromium);
  const results = [];
  try {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await ctx.newPage();
      page.setDefaultTimeout(15000);
      const errs = { console: [], page: [], net: [] };
      page.on('console', (m) => { if (m.type() === 'error') errs.console.push(m.text()); });
      page.on('pageerror', (e) => errs.page.push(String(e)));
      page.on('requestfailed', (r) => { if (!/^(mailto|data):/.test(r.url())) errs.net.push(`${r.url()} ${r.failure()?.errorText}`); });
      page.on('response', (r) => { if (r.status() >= 400) errs.net.push(`${r.status()} ${r.url()}`); });
      const tag = String(w);
      const rec = (check, ok, detail = '') => results.push({ view: tag, check, ok: !!ok, detail: String(detail).slice(0, 400) });
      const shot = (name, opts = {}) => page.screenshot({ path: path.join(outDir, `${tag}-${name}.png`), ...opts });
      const step = async (check, fn) => { try { await fn(); } catch (e) { rec(check, false, e.message.split('\n')[0]); } };
      const stage = page.locator('[data-qa=stage]');
      const lectureNow = () => page.locator('#stageIn').getAttribute('data-lecture');
      const overflow = () => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));

      await page.goto(base, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      rec('SUIT Variable 로드', await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'SUIT Variable' && f.status === 'loaded')));
      let o = await overflow();
      rec('가로 넘침 0(처음)', o.sw <= o.iw, `${o.sw} / ${o.iw}`);
      await shot('01-hero');

      // 1) 과정 8개(7개 과정과 시범 수업) 전환과 견본 위젯
      const want = { talk: 'compare', report: 'report', automation: 'automation', maker: 'calculator', video: 'storyboard', promo: 'promo', literacy: 'literacy' };
      for (const [id, type] of Object.entries(want)) {
        await step(`과정 전환 ${id}`, async () => {
          const b = page.locator(`[data-qa=lecture-pick][data-v=${id}]`);
          await b.scrollIntoViewIfNeeded();
          await b.click();
          await page.waitForTimeout(550);
          const got = await page.locator('[data-qa=preview]').getAttribute('data-type');
          rec(`과정 전환 ${id}`, (await lectureNow()) === id && got === type && (await b.getAttribute('aria-selected')) === 'true', `${await lectureNow()} ${got}`);
        });
      }
      await step('시범 수업(학교 필터)', async () => {
        await page.locator('[data-qa=audience-pick][data-v=school]').click();
        await page.waitForTimeout(550);
        const picks = await page.locator('[data-qa=lecture-pick]').evaluateAll((els) => els.map((e) => e.dataset.v));
        await page.locator('[data-qa=lecture-pick][data-v=pilot]').click();
        await page.waitForTimeout(550);
        const rounds = await page.locator('.rounds li').count();
        rec('시범 수업(학교 필터)', picks.join() === 'literacy,pilot' && (await lectureNow()) === 'pilot' && rounds === 3, `${picks.join()} ${rounds}`);
        await page.locator('[data-qa=audience-pick][data-v=""]').click();
        await page.waitForTimeout(550);
        rec('전체 필터 복귀', (await page.locator('[data-qa=lecture-pick]').count()) === 7);
      });

      // 1번 한 줄 요청과 다섯 칸 요청: 직무 3종 전환
      await step('1번 직무 탭 3종', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=talk]').click();
        await page.waitForTimeout(550);
        const seen = [];
        for (const job of ['minutes', 'reply', 'shop']) {
          await page.locator(`[data-qa=compare-job][data-v=${job}]`).click();
          await page.waitForTimeout(150);
          seen.push(await page.locator('.cmp .ask1').innerText());
        }
        rec('1번 직무 탭 3종', new Set(seen).size === 3, seen.join(' | '));
        await stage.scrollIntoViewIfNeeded();
        await shot('02-stage-talk');
      });

      // 2번 보고서: 오류 3개 클릭
      await step('2번 오류 3개 찾기', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=report]').click();
        await page.waitForTimeout(550);
        await page.locator('[data-qa=trap-sentence][data-s=s1]').click();
        const afterOk = await page.locator('[data-qa=trap-count]').innerText();
        for (const s of ['s2', 's4', 's6']) await page.locator(`[data-qa=trap-sentence][data-s=${s}]`).click();
        const cnt = await page.locator('[data-qa=trap-count]').innerText();
        const open = await page.locator('.sents button.open .v').count();
        rec('2번 오류 3개 찾기', afterOk === '0' && cnt === '3' && open === 4, `맞는 문장 뒤 ${afterOk}, 끝 ${cnt}/3, 펼친 해설 ${open}`);
        await shot('03-stage-report');
      });

      // 3번 자동화 설계서
      await step('3번 자동화 설계서', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=automation]').click();
        await page.waitForTimeout(550);
        const rows = await page.locator('.auto .row').count();
        const stop = await page.locator('.auto .row.stop dt').innerText();
        const test = await page.locator('.test').innerText();
        rec('3번 자동화 설계서', rows === 5 && stop === '멈출 때' && test.includes('시험 결과'), `${rows}줄 ${stop}`);
      });

      // 4번 상자 계산기
      await step('4번 계산기 입력 반응', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=maker]').click();
        await page.waitForTimeout(550);
        const people = page.locator('[data-qa=calc-people]');
        const per = page.locator('[data-qa=calc-per]');
        const out = page.locator('[data-qa=calc-result]');
        const hitsAt = () => page.locator('[data-qa=calc-check]').evaluateAll((els) => els.map((e) => e.classList.contains('hit')));
        const r0 = await out.innerText();
        const h0 = await hitsAt();
        await people.fill('45'); await per.fill('10');
        const r1 = await out.innerText();
        await people.fill('31'); await per.fill('8');
        const r2 = await out.innerText();
        await people.fill('11'); await per.fill('10');
        const h3 = await hitsAt();
        await people.fill('');
        const r4 = await out.innerText();
        await people.fill('27'); await per.fill('10');
        rec('4번 계산기 입력 반응', r0 === '3상자' && h0.join() === 'false,false,true' && r1 === '5상자' && r2 === '4상자' && h3.join() === 'false,true,false' && r4.includes('숫자'),
          `${r0} ${r1} ${r2} ${h3.join()} ${r4}`);
        await stage.scrollIntoViewIfNeeded();
        await shot('04-stage-maker');
      });

      // 5번 콘티와 점검표 토글
      await step('5번 콘티와 점검 토글', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=video]').click();
        await page.waitForTimeout(550);
        const cuts = await page.locator('.cut').count();
        const who = await page.locator('.frame .who').count();
        const checks = page.locator('[data-qa=video-check]');
        await checks.nth(0).click(); await checks.nth(2).click(); await checks.nth(2).click();
        const pressed = await checks.evaluateAll((els) => els.map((e) => e.getAttribute('aria-pressed')));
        rec('5번 콘티와 점검 토글', cuts === 4 && who === 3 && (await checks.count()) === 5 && pressed.join() === 'true,false,false,false,false', `${cuts}컷 ${pressed.join()}`);
      });

      // 6번 홍보물 세트
      await step('6번 홍보물 세트', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=promo]').click();
        await page.waitForTimeout(550);
        const sns = await page.locator('.sns li').count();
        const reps = await page.locator('.rep2 > div').count();
        rec('6번 홍보물 세트', sns === 3 && reps === 2 && (await page.locator('.promo .intro').innerText()).includes('국숫집'), `SNS ${sns} 답글 ${reps}`);
      });

      // 7번 점검표와 진로 설계지 탭
      await step('7번 탭 전환', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=literacy]').click();
        await page.waitForTimeout(550);
        const a = await page.locator('[data-qa=literacy-rows]').innerText();
        await page.locator('[data-qa=literacy-tab][data-v=career]').click();
        await page.waitForTimeout(150);
        const b = await page.locator('[data-qa=literacy-rows]').innerText();
        rec('7번 탭 전환', a.includes('입력 금지 자료') && b.includes('관심 분야') && a !== b);
      });

      // 커리큘럼 상세 접힘
      await step('커리큘럼 상세 펼침', async () => {
        const sum = page.locator('[data-qa=plan] summary');
        await sum.scrollIntoViewIfNeeded();
        await sum.click();
        const open = await page.locator('[data-qa=plan]').evaluate((d) => d.open);
        const rows = await page.locator('.steps tr').count();
        rec('커리큘럼 상세 펼침', open && rows === 4, `${rows}단계`);
      });

      // 하루 과정 → 해당 과정으로 전환
      await step('하루 과정 → 과정 전환', async () => {
        await page.locator('[data-qa=audience-pick][data-v=school]').click();
        await page.waitForTimeout(500);
        await page.locator('[data-qa=day-part][data-go-lec=automation]').click();
        await page.waitForTimeout(1200);
        const sel = await page.locator('[data-qa=audience-pick][aria-selected=true]').getAttribute('data-v');
        const top = await stage.evaluate((e) => e.getBoundingClientRect().top);
        rec('하루 과정 → 과정 전환', (await lectureNow()) === 'automation' && sel === '' && top < 200, `${await lectureNow()} 필터 「${sel}」 위치 ${Math.round(top)}`);
      });

      // 강사와 운영 업무
      await step('강사 구역', async () => {
        const t = await page.locator('#teachers').innerText();
        const ok = ['60+', '20+', '양유호', '김재헌', '@synk.mn', '페이스북 SYNK', '우수상', '실제 운영 중인 AI 업무'].every((s) => t.includes(s));
        rec('강사 구역', ok && (await page.locator('#ops li').count()) === 4 && (await page.locator('.person img').count()) === 2);
        await page.locator('#teachers').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await shot('05-teachers');
      });

      // 이미지가 모두 실제로 그려지는지(지연 로드 포함)
      await step('깨진 이미지 0', async () => {
        for (const img of await page.locator('img').all()) { await img.scrollIntoViewIfNeeded(); }
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(300);
        const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')));
        rec('깨진 이미지 0', broken.length === 0 && (await page.locator('img').count()) === 3, broken.join(', '));
      });

      // 링크: 폴더 밖 상대 경로 0, 강사 소개서 PDF 200
      await step('링크와 PDF', async () => {
        const urls = await page.evaluate(() => [...document.querySelectorAll('[href],[src]')].map((e) => e.getAttribute('href') ?? e.getAttribute('src')));
        const outside = urls.filter((u) => u.startsWith('../') || u.includes('/../'));
        // 화면의 보안 정책은 fetch를 막으므로(connect-src 없음) 브라우저 밖 요청으로 확인한다.
        const res = await page.request.get(new URL('./files/shift-instructor-intro.pdf', page.url()).href);
        const pdf = `${res.status()} ${res.headers()['content-type']} ${(await res.body()).subarray(0, 4).toString('latin1')}`;
        const dl = await page.locator('a[download]').evaluateAll((els) => els.map((e) => `${e.getAttribute('href')}|${e.getAttribute('download')}`));
        rec('링크와 PDF', outside.length === 0 && pdf === '200 application/pdf %PDF' && dl.length === 3 && dl.every((d) => d === './files/shift-instructor-intro.pdf|SYNK_SHIFT_양유호_AI강사소개서.pdf'), `${outside.join(',')} ${pdf}`);
      });

      // 2) 출강 문의 3단계
      await step('문의 3단계와 요약 복사', async () => {
        const inq = page.locator('[data-qa=inq]');
        await page.locator('.ask').click().catch(() => {});
        await inq.scrollIntoViewIfNeeded();
        await page.locator('[data-qa=inq-audience][data-v=public]').click();
        await page.locator('[data-qa=inq-lecture][data-lec=report]').click();
        await page.waitForTimeout(250);
        if (w === 1440) await shot('06-inquiry-step1');
        await page.locator('[data-pane="1"] [data-qa=inq-next]').click();
        await page.waitForTimeout(350);
        const s2 = await inq.getAttribute('data-step');
        const durs = await page.locator('#fDur [role=radio]').evaluateAll((els) => els.map((e) => e.dataset.v));
        await page.locator('[data-qa=inq-people]').fill('25');
        const hint = await page.locator('#pplHint').innerText();
        await page.locator('#fMonth [data-v="2027-03"]').click();
        await page.locator('#fDur [data-v="4h"]').click();
        await page.locator('[data-pane="2"] [data-qa=inq-next]').click();
        await page.waitForTimeout(350);
        const s3 = await inq.getAttribute('data-step');
        const label = await page.locator('#orgLabel').innerText();
        await page.locator('[data-qa=inq-submit]').click();
        const bothBad = (await page.locator('#qOrg.bad').count()) === 1 && (await page.locator('#qEmail.bad').count()) === 1;
        await page.locator('[data-qa=inq-org]').fill('하늘시청 교육팀');
        await page.locator('[data-qa=inq-email]').fill('edu@haneul');
        await page.locator('[data-qa=inq-submit]').click();
        const emailBad = (await page.locator('#qOrg.bad').count()) === 0 && (await page.locator('#qEmail.bad').count()) === 1 && (await inq.getAttribute('data-step')) === '3';
        await page.locator('[data-qa=inq-email]').fill('edu@haneul.go.kr');
        await page.locator('#fMemo').fill('2개 반 진행 희망');
        if (w === 1440) await shot('07-inquiry-step3');
        // 입력 단계에서는 오른쪽 실시간 요약이 보이고, 완료 화면에서는 왼쪽 요약서와 겹치지 않게 접힌다.
        const railBefore = await page.locator('.rail').isVisible();
        const rail = await page.locator('#sumList').innerText();
        await page.locator('[data-qa=inq-submit]').click();
        await page.waitForTimeout(400);
        const done = await inq.getAttribute('data-step');
        const railAfter = await page.locator('.rail').isVisible();
        const sum = await page.locator('[data-qa=inq-summary]').innerText();
        const line = await page.locator('#doneLine').innerText();
        const primary = () => page.evaluate(() => [...document.querySelectorAll('[data-pane=done] .acts .btn-ivory')].map((e) => e.dataset.qa));
        const primaryBefore = await primary();
        const copyLabelBefore = await page.locator('[data-qa=inq-copy]').innerText();
        const mail = await page.locator('[data-qa=inq-mail]').getAttribute('href');
        const wantSum = ['SHIFT 출강 문의', '교육 대상: 공공기관 직원과 교직원', '과정: 2번 「AI 문서와 보고서」', '소요 시간: 4시간', '예상 인원: 25명', '희망 시기: 2027년 3월', '기관 이름: 하늘시청 교육팀', '회신 이메일: edu@haneul.go.kr', '요청 사항: 2개 반 진행 희망'];
        await page.locator('[data-qa=inq-copy]').click();
        await page.waitForTimeout(300);
        // Windows 클립보드는 줄바꿈을 CRLF로 담는다.
        const clip = (await page.evaluate(() => navigator.clipboard.readText())).split('\r\n').join('\n');
        const pre = await page.locator('[data-qa=inq-summary]').textContent();
        const btn = await page.locator('[data-qa=inq-copy]').innerText();
        const state = await page.locator('[data-qa=inq-copy-state]').innerText();
        const primaryAfter = await primary();
        await page.waitForTimeout(2600);
        const btnLater = await page.locator('[data-qa=inq-copy]').innerText();
        await inq.scrollIntoViewIfNeeded();
        await shot('08-inquiry-done');
        rec('문의 1→2단계, 시간 선택지', s2 === '2' && durs.join() === '2h,4h,day' && hint.includes('분반'), `${s2} ${durs.join()} ${hint}`);
        rec('문의 2→3단계, 이름 칸', s3 === '3' && label === '기관 이름', `${s3} ${label}`);
        rec('필수값과 이메일 형식 검증', bothBad && emailBad);
        rec('접수 완료 요약서', done === 'done' && wantSum.every((s) => sum.includes(s)) && wantSum.slice(1).every((s) => rail.includes(s.split(': ')[1])), sum);
        rec('서버 전송으로 오해 없는 안내', line.includes('이메일로 보내기') && line.includes('hello@synk.im') && !/접수되었|전송되었/.test(line), line);
        rec('이메일로 보내기 주소', mail.startsWith('mailto:hello@synk.im?subject=') && decodeURIComponent(mail).includes('기관 이름: 하늘시청 교육팀'));
        rec('완료 화면은 오른쪽 요약 열을 접는다', railBefore && !railAfter, `${railBefore} → ${railAfter}`);
        rec('복사 전 주 단추는 요약서 복사, 복사 뒤에는 이메일로 보내기', primaryBefore.join() === 'inq-copy' && copyLabelBefore === '요약서 복사' && primaryAfter.join() === 'inq-mail' && btnLater === '복사 완료', `${primaryBefore} ${copyLabelBefore} → ${primaryAfter} ${btnLater}`);
        rec('요약서 복사', clip === pre && clip.startsWith('SHIFT 출강 문의\n') && btn === '복사 완료' && state.includes('복사했습니다'), `${btn} / ${state} / ${JSON.stringify(clip).slice(0, 80)}`);
        await page.locator('#againBtn').click();
        await page.waitForTimeout(300);
        rec('다시 작성', (await inq.getAttribute('data-step')) === '1' && (await page.locator('[data-qa=inq-org]').inputValue()) === '' && (await page.locator('.rail').isVisible()) && (await primary()).join() === 'inq-copy');
      });

      // 과정에서 「이 과정으로 문의하기」 → 문의 1단계가 그 과정으로
      await step('과정에서 문의로 이어짐', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=video]').scrollIntoViewIfNeeded();
        await page.locator('[data-qa=lecture-pick][data-v=video]').click();
        await page.waitForTimeout(550);
        await page.locator('[data-ask=video]').click();
        await page.waitForTimeout(900);
        const checked = await page.locator('[data-qa=inq-lecture][aria-checked=true]').getAttribute('data-lec');
        const aud = await page.locator('[data-qa=inq-audience][aria-checked=true]').getAttribute('data-v');
        rec('과정에서 문의로 이어짐', checked === 'video' && aud === 'shop', `${checked} ${aud}`);
      });

      // 화면 글 점검: 해요체, 가운뎃점, 금지어
      await step('화면 글 말투', async () => {
        await page.locator('[data-qa=plan]').evaluate((d) => { d.open = true; });
        const text = await page.evaluate(() => document.body.innerText);
        const tone = text.match(/해요|드려요|봐요|돼요|거예요|예요|이에요|강의 일곱|듣는 분|쪽 안 길|[·—]/g) ?? [];
        rec('화면 글 해요체와 가운뎃점 0', tone.length === 0, tone.join(','));
      });

      o = await overflow();
      rec('가로 넘침 0(끝)', o.sw <= o.iw, `${o.sw} / ${o.iw}`);
      const wide = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
        const r = e.getBoundingClientRect();
        if (!r.width || getComputedStyle(e).position === 'fixed') return false;
        let p = e.parentElement;
        while (p && p !== document.body) { const s = getComputedStyle(p).overflowX; if (s === 'auto' || s === 'hidden' || s === 'scroll') return false; p = p.parentElement; }
        return r.right > innerWidth + 1;
      }).map((e) => `${e.tagName.toLowerCase()}.${e.className}`).slice(0, 5));
      rec('화면 밖으로 나간 요소 0', wide.length === 0, wide.join(', '));

      await page.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('in')));
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(400);
      await shot('09-full', { fullPage: true });

      rec('콘솔 오류 0', errs.console.length === 0, errs.console.join(' | '));
      rec('페이지 오류 0', errs.page.length === 0, errs.page.join(' | '));
      rec('네트워크 실패와 404 0', errs.net.length === 0, errs.net.join(' | '));
      await ctx.close();
    }
  } finally {
    await close(browser);
    server.close();
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(results, null, 2));
  const bad = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? '통과' : '실패'}  ${r.view}  ${r.check}${r.ok ? '' : `  ${r.detail}`}`);
  console.log(`\n${results.length - bad.length}/${results.length} 통과. 캡처: ${path.relative(root, outDir)}`);
  if (bad.length) process.exitCode = 1;
}

if (tool?.화면시험) tool.화면시험({ 분: 10 }, run);
else run().catch((e) => { console.error(e); process.exitCode = 1; });
