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
import { directMailContext } from '../core.mjs?v=3';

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
  const results = [];
  // 브라우저를 띄우다 실패해도 로컬 서버는 아래 finally에서 반드시 닫는다.
  let browser = null;
  try {
    browser = await launch(chromium);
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
      const mailOf = async () => {
        const href = await page.locator('#mailHero').getAttribute('href');
        const u = new URL(href);
        return { href, subject: u.searchParams.get('subject') ?? '', body: u.searchParams.get('body') ?? '' };
      };

      await page.goto(base, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      rec('SUIT Variable 로드', await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'SUIT Variable' && f.status === 'loaded')));
      let o = await overflow();
      rec('가로 넘침 0(처음)', o.sw <= o.iw, `${o.sw} / ${o.iw}`);
      await shot('01-hero');

      // 1) 과정 8개(7개 과정과 시범 수업) 전환: 왼쪽 과정명과 고민, 오른쪽 대상, 시간, 인원과 남는 것. 실습 예시 박스는 없다.
      const titles = { talk: '비개발자가 AI 셋과 일하는 법', report: 'AI 문서와 보고서', automation: 'AI 업무 자동화 입문', maker: '코딩 없이 내 도구 만들기', video: 'AI 영상, 싸 보이지 않게', promo: 'AI로 가게 홍보물 한 벌', literacy: 'AI 리터러시와 진로' };
      for (const [id, title] of Object.entries(titles)) {
        await step(`과정 전환 ${id}`, async () => {
          const b = page.locator(`[data-qa=lecture-pick][data-v=${id}]`);
          await b.scrollIntoViewIfNeeded();
          await b.click();
          await page.waitForTimeout(550);
          const got = await page.locator('[data-qa=stage-title]').innerText();
          const spec = await page.locator('#stageIn .spec dt').allInnerTexts();
          const tk = await page.locator('[data-qa=takeaways] li').count();
          const ask = await page.locator(`[data-qa=lecture-ask][data-ask=${id}]`).count();
          rec(`과정 전환 ${id}`, (await lectureNow()) === id && got === title && spec.join() === '대상,시간,인원' && tk >= 1 && ask === 1 && (await b.getAttribute('aria-selected')) === 'true', `${await lectureNow()} ${got} ${spec.join()} ${tk}`);
        });
      }
      await step('실습 예시 박스 없음', async () => {
        const n = await page.locator('[data-qa=preview], .screen, .cmp, .calc, .cuts, [data-qa=trap-sentence], [data-qa=calc-people]').count();
        rec('실습 예시 박스 없음', n === 0, `${n}개`);
      });
      await step('시범 수업(학교 필터)', async () => {
        await page.locator('[data-qa=audience-pick][data-v=school]').click();
        await page.waitForTimeout(550);
        const picks = await page.locator('[data-qa=lecture-pick]').evaluateAll((els) => els.map((e) => e.dataset.v));
        await page.locator('[data-qa=lecture-pick][data-v=pilot]').click();
        await page.waitForTimeout(550);
        const kind = await page.locator('#stageIn .st-kind').innerText();
        rec('시범 수업(학교 필터)', picks.join() === 'literacy,pilot' && (await lectureNow()) === 'pilot' && kind.includes('시범'), `${picks.join()} ${kind}`);
        await page.locator('[data-qa=audience-pick][data-v=""]').click();
        await page.waitForTimeout(550);
        rec('전체 필터 복귀', (await page.locator('[data-qa=lecture-pick]').count()) === 7);
      });

      // 커리큘럼 상세 접힘: 사전 준비, 권장 인원 상세, 자가 점검과 차시별 진행 순서
      await step('커리큘럼 상세 펼침', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=automation]').click();
        await page.waitForTimeout(550);
        const sum = page.locator('[data-qa=plan] summary');
        await sum.scrollIntoViewIfNeeded();
        const label = await sum.innerText();
        await sum.click();
        const open = await page.locator('[data-qa=plan]').evaluate((d) => d.open);
        const rows = await page.locator('.steps tr').count();
        const pre = await page.locator('.pre b').allInnerTexts();
        rec('커리큘럼 상세 펼침', open && rows === 6 && pre.join() === '사전 준비,권장 인원 상세,자가 점검' && label.includes('수업 220분, 휴식 20분 별도'), `${rows}단계 ${pre.join()} ${label.replace(/\s+/g, ' ')}`);
        await stage.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await shot('02-stage-automation');
      });

      // 기본 움직임에서 과정 탭을 100ms 간격으로 연달아 누르면, 앞선 교체 예약이 뒤늦게 덮어쓰지 않고
      // 그 사이에 「이 과정으로 문의하기」를 눌러도 지금 고른 과정이 메일에 들어간다.
      await step('과정 탭 빠른 연타', async () => {
        await page.locator('[data-qa=lecture-pick][data-v=talk]').click();
        await page.waitForTimeout(550);
        const seen = await page.evaluate(() => new Promise((ok) => {
          const pick = (v) => document.querySelector(`[data-qa=lecture-pick][data-v=${v}]`).click();
          pick('report');
          setTimeout(() => {
            pick('automation');
            // 첫 예약(150ms)이 지난 뒤에도 02가 무대에 그려지면 안 된다.
            setTimeout(() => {
              const mid = document.getElementById('stageIn').dataset.lecture;
              document.querySelector('#stageIn [data-ask]')?.click();
              setTimeout(() => ok({ mid, end: document.getElementById('stageIn').dataset.lecture, sel: document.querySelector('[data-qa=lecture-pick][aria-selected=true]')?.dataset.v }), 450);
            }, 70);
          }, 100);
        }));
        const title = await page.locator('[data-qa=stage-title]').innerText();
        const m = await mailOf();
        const want = directMailContext('과정', 'automation').label;
        rec('과정 탭 빠른 연타', seen.mid !== 'report' && seen.end === 'automation' && seen.sel === 'automation' && title === titles.automation && m.subject === `SHIFT 출강 문의: ${want}`,
          `중간 ${seen.mid} 끝 ${seen.end} 탭 ${seen.sel} ${title} | ${m.subject}`);
        // 과정 탭은 상세 칸과 이어져 있다.
        const aria = await page.evaluate(() => ({
          controls: [...document.querySelectorAll('[data-qa=lecture-pick]')].every((b) => b.getAttribute('aria-controls') === 'lecPanel' && b.id === `lec-tab-${b.dataset.v}`),
          role: document.getElementById('lecPanel')?.getAttribute('role'),
          by: document.getElementById('lecPanel')?.getAttribute('aria-labelledby'),
        }));
        rec('과정 탭과 상세 칸 연결', aria.controls && aria.role === 'tabpanel' && aria.by === 'lec-tab-automation', JSON.stringify(aria));
      });

      // 2) 진행 형태 4포맷: 탭 전환, 키보드, 연계 과정 바로 보기, 이 포맷으로 문의하기
      await step('진행 형태 4포맷 전환', async () => {
        const rows = page.locator('[data-qa=format-pick]');
        await page.locator('#days').scrollIntoViewIfNeeded();
        await page.evaluate(() => document.querySelectorAll('#days [data-reveal]').forEach((e) => e.classList.add('in')));
        const seen = [];
        for (const id of ['special', 'workshop', 'oneday', 'custom']) {
          await page.locator(`[data-qa=format-pick][data-fmt=${id}]`).click();
          await page.waitForTimeout(650);
          const on = await page.evaluate(() => [...document.querySelectorAll('[data-qa=format-panel]')].filter((p) => p.classList.contains('on') && !p.inert && getComputedStyle(p).visibility === 'visible').map((p) => p.id));
          const sel = await rows.evaluateAll((els) => els.filter((e) => e.getAttribute('aria-selected') === 'true').map((e) => e.dataset.fmt));
          seen.push(`${id}:${on.join('|')}:${sel.join('|')}`);
          if (id === 'oneday') await shot('03-formats-oneday');
        }
        rec('진행 형태 4포맷 전환', (await rows.count()) === 4 && seen.every((x) => { const [id, on, sel] = x.split(':'); return on === `fmt-panel-${id}` && sel === id; }), seen.join(' '));
        // 키보드: 위아래 화살표와 처음, 끝
        await page.locator('[data-qa=format-pick][data-fmt=custom]').focus();
        await page.keyboard.press('ArrowDown');
        const k1 = await page.evaluate(() => document.activeElement?.dataset.fmt);
        await page.keyboard.press('End');
        const k2 = await page.evaluate(() => document.activeElement?.dataset.fmt);
        await page.keyboard.press('ArrowUp');
        const k3 = await page.evaluate(() => document.activeElement?.dataset.fmt);
        const sel = await rows.evaluateAll((els) => els.filter((e) => e.getAttribute('aria-selected') === 'true').map((e) => e.dataset.fmt));
        rec('진행 형태 키보드 이동', k1 === 'special' && k2 === 'custom' && k3 === 'oneday' && sel.join() === 'oneday', `${k1} ${k2} ${k3} ${sel}`);
      });
      await step('진행 형태 → 연계 과정(시범 수업)', async () => {
        await page.locator('[data-qa=format-pick][data-fmt=custom]').click();
        await page.waitForTimeout(500);
        await page.locator('#fmt-panel-custom [data-qa=format-lecture][data-go-lec=pilot]').click();
        await page.waitForTimeout(1300);
        const aud = await page.locator('[data-qa=audience-pick][aria-selected=true]').getAttribute('data-v');
        const top = await stage.evaluate((e) => e.getBoundingClientRect().top);
        rec('진행 형태 → 연계 과정(시범 수업)', (await lectureNow()) === 'pilot' && aud === 'school' && top >= -80 && top < 200,`${await lectureNow()} 필터 「${aud}」 위치 ${Math.round(top)}`);
      });
      await step('진행 형태 → 연계 과정(전체 목록)', async () => {
        await page.locator('#days').scrollIntoViewIfNeeded();
        await page.locator('[data-qa=format-pick][data-fmt=workshop]').click();
        await page.waitForTimeout(500);
        await page.locator('#fmt-panel-workshop [data-qa=format-lecture][data-go-lec=video]').click();
        await page.waitForTimeout(1300);
        const aud = await page.locator('[data-qa=audience-pick][aria-selected=true]').getAttribute('data-v');
        rec('진행 형태 → 연계 과정(전체 목록)', (await lectureNow()) === 'video' && aud === '' && (await page.locator('[data-qa=lecture-pick]').count()) === 7, `${await lectureNow()} 필터 「${aud}」`);
      });
      // 「이 포맷으로 문의하기」: 메일 직통 무대로 옮기고, 고른 포맷을 선택 배너와 메일 제목, 본문에 넣는다.
      await step('이 포맷으로 문의하기', async () => {
        const note = await page.locator('#fmt-panel-oneday .fp-cta small').textContent();
        const got = [];
        for (const id of ['oneday', 'custom']) {
          // 고른 포맷의 이름 전체(번호, 제목, 시간)가 배너, 제목, 본문 첫 줄에 그대로 들어가야 한다.
          const label = directMailContext('포맷', id).label;
          await page.locator('#days').scrollIntoViewIfNeeded();
          await page.locator(`[data-qa=format-pick][data-fmt=${id}]`).click();
          await page.waitForTimeout(500);
          await page.locator(`#fmt-panel-${id} [data-qa=format-ask]`).click();
          await page.waitForTimeout(1100);
          const ctxShown = await page.locator('#mailCtx').isVisible();
          const ctxText = await page.locator('#mailCtxText').innerText();
          const m = await mailOf();
          const btn = new URL(await page.locator('#mailBtn').getAttribute('href'));
          const top = await page.locator('#inquiry').evaluate((e) => Math.abs(e.getBoundingClientRect().top));
          const ok = ctxShown && ctxText === `선택한 포맷: ${label}` && m.subject === `SHIFT 출강 문의: ${label}` && m.body.split('\n')[0] === `선택한 포맷: ${label}`
            && btn.searchParams.get('subject') === m.subject && (btn.searchParams.get('body') ?? '') === m.body && top < 100;
          got.push({ id, ok, detail: `${ctxShown} ${ctxText} | ${m.subject} | ${Math.round(top)}` });
        }
        rec('이 포맷으로 문의하기', note === '선택한 포맷을 메일 문의에 바로 연결합니다.' && got.every((g) => g.ok), `${note} / ${got.map((g) => g.detail).join(' / ')}`);
        if (w === 1440) await shot('04-format-ask');
      });

      // 강사, 대형 숫자, 전시 도록 수상 명판, 운영 지표
      await step('강사 구역', async () => {
        await page.evaluate(() => document.querySelectorAll('#teachers [data-reveal]').forEach((e) => e.classList.add('in')));
        const t = await page.locator('#teachers').innerText();
        const ok = ['60+', '20+', '양유호', '김재헌', '@synk.mn', '페이스북 SYNK', '특강 경력', 'SYNK 강사진 최근 수상 및 공식 선정', '2026년 기준', '한국지속가능발전학회 SDGs 공모전 대상', 'CTS 국제 AI 단편영화 제작지원 최종 선정', '서울시 용산 AI 스마트도시 수상작', '실제 가동 중인 자동화'].every((s) => t.includes(s));
        const counts = [await page.locator('.stat').count(), await page.locator('[data-qa=plaque]').count(), await page.locator('[data-qa=honor-tile]').count(), await page.locator('#ops li').count(), await page.locator('.person img').count()];
        // 대형 숫자 3열은 넓은 화면에서 한 줄, 좁은 화면에서 세로로 쌓인다.
        const statTops = await page.locator('.stat').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        const oneRow = new Set(statTops).size === 1;
        const plaqueTops = await page.locator('[data-qa=plaque]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        const layout = w === 1440 ? oneRow && new Set(plaqueTops).size === 1 : !oneRow && new Set(plaqueTops).size === 2;
        rec('강사 구역', ok && counts.join() === '3,2,3,4,2' && layout, `${counts.join()} 숫자 한 줄 ${oneRow} 명판 ${plaqueTops.join()}`);
        await page.locator('#teachers').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await shot('05-teachers');
        // 위 막대에 가리지 않게 수상 머리글(제목과 기준 연도)을 막대 아래로 내려 찍는다.
        await page.locator('#honors .honors-h').evaluate((e) => { e.scrollIntoView({ block: 'start' }); scrollBy(0, -96); });
        await page.waitForTimeout(300);
        const head = await page.locator('#honors .honors-h').evaluate((e) => ({ top: Math.round(e.getBoundingClientRect().top), bar: Math.round(document.getElementById('top').getBoundingClientRect().bottom), text: e.innerText.replace(/\s+/g, ' ') }));
        rec('수상 머리글', head.text === 'SYNK 강사진 최근 수상 및 공식 선정 2026년 기준' && head.top >= head.bar, `${head.text} ${head.top}/${head.bar}`);
        await shot('06-honors');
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

      // 3) 출강 문의: 가능 범위 세 칸과 대형 메일 주소(메일 직통)
      await step('메일 직통 문의', async () => {
        const inq = page.locator('[data-qa=inq]');
        await page.locator('.ask').click().catch(() => {});
        await page.waitForTimeout(400);
        await page.evaluate(() => document.querySelectorAll('#inquiry [data-reveal]').forEach((e) => e.classList.add('in')));
        const scope = await page.locator('#inquiry .inq-scope dt').allInnerTexts();
        const t = await inq.innerText();
        const need = ['hello@synk.im', '기업', '학교', '90분', '4시간', '7시간', '4주', '2027년 2월'].filter((x) => !t.includes(x));
        const heroText = (await page.locator('#mailHero').innerText()).replace(/\s+/g, '');
        rec('가능 범위 세 칸', scope.join() === '문의 대상,가능한 강의 시간,출강 일정과 견적', scope.join());
        rec('메일 직통 주소', !need.length && heroText === 'hello@synk.im↗', need.length ? `빠짐 ${need.join(', ')}` : heroText);
        // 대형 메일 주소가 자기 칸과 화면 안에 들어온다.
        const hero = await page.locator('#mailHero').evaluate((e) => {
          const r = e.getBoundingClientRect();
          const s = e.closest('.mail-stage').getBoundingClientRect();
          return { sw: e.scrollWidth, cw: e.clientWidth, right: Math.round(r.right), stageRight: Math.round(s.right), fs: getComputedStyle(e).fontSize };
        });
        rec('대형 메일 주소 넘침 0', hero.sw <= hero.cw && hero.right <= hero.stageRight && hero.stageRight <= w, `${hero.sw}/${hero.cw} 오른쪽 ${hero.right}/${hero.stageRight} 글자 ${hero.fs}`);
        await inq.evaluate((e) => e.scrollIntoView({ block: 'start' }));
        await page.waitForTimeout(500);
        await shot('07-inquiry');
      });

      // 과정에서 「이 과정으로 문의하기」 → 선택 배너와 메일 제목, 본문
      await step('과정에서 메일 문의로 이어짐', async () => {
        await page.locator('#ctxClear').click().catch(() => {});
        await page.locator('[data-qa=lecture-pick][data-v=video]').scrollIntoViewIfNeeded();
        await page.locator('[data-qa=lecture-pick][data-v=video]').click();
        await page.waitForTimeout(550);
        // 탭만 넘길 때는 선택이 생기지 않는다.
        const hiddenBefore = await page.locator('#mailCtx').isHidden();
        await page.locator('[data-ask=video]').click();
        // 모바일은 문의 구역까지 거리가 길어 부드러운 이동이 끝날 때까지 기다린다.
        await page.waitForFunction(() => Math.abs(document.getElementById('inquiry').getBoundingClientRect().top) < 100, null, { timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(300);
        const ctxText = await page.locator('#mailCtxText').innerText();
        const m = await mailOf();
        const label = '05 AI 영상, 싸 보이지 않게';
        const top = await page.locator('#inquiry').evaluate((e) => Math.abs(e.getBoundingClientRect().top));
        rec('과정에서 메일 문의로 이어짐', hiddenBefore && ctxText === `선택한 과정: ${label}` && m.href.startsWith('mailto:hello@synk.im?subject=') && m.subject === `SHIFT 출강 문의: ${label}` && m.body.startsWith(`선택한 과정: ${label}\n\n대상(기업, 회사, 학교 등): `) && top < 100, `${hiddenBefore} ${ctxText} | ${m.subject} | ${Math.round(top)}`);
        await page.locator('#mailStage').scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await shot('08-inquiry-selected');
        // 포맷 문의를 누르면 선택이 그 포맷으로 바뀐다.
        await page.locator('#days').scrollIntoViewIfNeeded();
        await page.locator('[data-qa=format-pick][data-fmt=workshop]').click();
        await page.waitForTimeout(500);
        await page.locator('#fmt-panel-workshop [data-qa=format-ask]').click();
        await page.waitForTimeout(1100);
        const swapped = await page.locator('#mailCtxText').innerText();
        const m2 = await mailOf();
        const btn2 = new URL(await page.locator('#mailBtn').getAttribute('href'));
        rec('포맷 문의로 선택 갱신', swapped === '선택한 포맷: 02 실무 집중 워크숍 (4시간)' && m2.subject === 'SHIFT 출강 문의: 02 실무 집중 워크숍 (4시간)'
          && m2.body.split('\n')[0] === swapped && (btn2.searchParams.get('body') ?? '') === m2.body, `${swapped} | ${m2.subject}`);
        // 선택 해제: 배너가 사라지고 큰 주소는 주소만, 메일 바로 쓰기는 기본 제목으로 돌아간다.
        await page.locator('#ctxClear').click();
        await page.waitForTimeout(200);
        const hiddenAfter = await page.locator('#mailCtx').isHidden();
        const heroHref = await page.locator('#mailHero').getAttribute('href');
        const btn = new URL(await page.locator('#mailBtn').getAttribute('href'));
        const focused = await page.evaluate(() => document.activeElement?.id);
        const body = btn.searchParams.get('body') ?? '';
        rec('선택 해제', hiddenAfter && heroHref === 'mailto:hello@synk.im' && btn.searchParams.get('subject') === 'SHIFT 출강 문의' && body.length > 0 && !body.startsWith('선택한') && focused === 'mailHero', `${hiddenAfter} ${heroHref} ${btn.searchParams.get('subject')} ${focused}`);
      });

      // 메일 주소 복사: hello@synk.im, 단추 글은 「복사했습니다」에서 2.2초 뒤 「메일 주소 복사」로 돌아온다.
      await step('메일 주소 복사', async () => {
        const copy = page.locator('[data-qa=inq-copy]');
        await copy.scrollIntoViewIfNeeded();
        const before = await copy.innerText();
        await copy.click();
        await page.waitForTimeout(300);
        const clip = await page.evaluate(() => navigator.clipboard.readText());
        const now = await copy.innerText();
        await page.waitForTimeout(2300);
        const later = await copy.innerText();
        rec('메일 주소 복사', clip === 'hello@synk.im' && before === '메일 주소 복사' && now === '복사했습니다' && later === '메일 주소 복사', `${JSON.stringify(clip)} ${before} → ${now} → ${later}`);
      });

      // 키보드(Enter)로 문의나 연계 과정으로 옮기면 초점도 목적지로 가고, 다음 Tab이 그 구역 안에서 이어진다.
      await step('키보드 초점 이동', async () => {
        const where = () => page.evaluate(() => {
          const a = document.activeElement;
          return { id: a?.id || '', tag: a?.tagName.toLowerCase(), inInquiry: !!a?.closest('#inquiry'), inPanel: !!a?.closest('#lecPanel'), ask: a?.dataset?.ask || '' };
        });
        await page.locator('[data-qa=lecture-pick][data-v=promo]').scrollIntoViewIfNeeded();
        await page.locator('[data-qa=lecture-pick][data-v=promo]').click();
        await page.waitForTimeout(550);
        await page.locator('[data-qa=lecture-ask][data-ask=promo]').focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
        const a1 = await where();
        await page.keyboard.press('Tab');
        const a2 = await where();
        rec('키보드: 이 과정으로 문의하기', a1.id === 'inquiry' && a2.inInquiry, `${JSON.stringify(a1)} → ${JSON.stringify(a2)}`);
        await page.locator('#days').scrollIntoViewIfNeeded();
        await page.locator('[data-qa=format-pick][data-fmt=workshop]').click();
        await page.waitForTimeout(500);
        await page.locator('#fmt-panel-workshop [data-qa=format-lecture][data-go-lec=maker]').focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
        const b1 = await where();
        await page.keyboard.press('Tab');
        const b2 = await where();
        rec('키보드: 연계 과정 바로 보기', (await lectureNow()) === 'maker' && b1.id === 'lecPanel' && b2.inPanel && b2.ask === 'maker', `${JSON.stringify(b1)} → ${JSON.stringify(b2)}`);
        // 포맷 문의도 키보드로 누르면 문의 구역으로 초점이 간다.
        await page.locator('#days').scrollIntoViewIfNeeded();
        await page.locator('#fmt-panel-workshop [data-qa=format-ask]').focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
        const c1 = await where();
        rec('키보드: 이 포맷으로 문의하기', c1.id === 'inquiry', JSON.stringify(c1));
      });

      // 고르지 않은 포맷 줄의 보조 글(불투명도 반영)과 바닥 저작권 글이 바탕과 4.5:1 이상이다.
      await step('글자 대비', async () => {
        const low = await page.evaluate(() => {
          const rgb = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
          const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const bg = rgb(getComputedStyle(document.body).backgroundColor);
          const ratio = (e) => {
            let op = 1;
            for (let p = e; p; p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
            const c = rgb(getComputedStyle(e).color).map((v, i) => bg[i] + op * (v - bg[i]));
            return (lum(c) + 0.05) / (lum(bg) + 0.05);
          };
          const els = [...document.querySelectorAll('.fmt-row[aria-selected=false] .fr-tag, .fmt-row[aria-selected=false] .fr-dur, .fmt-row[aria-selected=false] .fr-title, .foot .copy, #ctxClear')]
            .filter((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length);
          return els.map((e) => [e.className || e.id, Math.round(ratio(e) * 100) / 100]).filter(([, r]) => r < 4.5);
        });
        rec('글자 대비 4.5:1 이상', low.length === 0, JSON.stringify(low));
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
      await shot('10-full', { fullPage: true });

      rec('콘솔 오류 0', errs.console.length === 0, errs.console.join(' | '));
      rec('페이지 오류 0', errs.page.length === 0, errs.page.join(' | '));
      rec('네트워크 실패와 404 0', errs.net.length === 0, errs.net.join(' | '));
      await ctx.close();
    }
  } finally {
    if (browser) await close(browser);
    server.closeAllConnections?.();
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
