// SHIFT 강의 허브 시안 셋(a, b, c)을 실제 브라우저로 열어 확인하고 캡처를 남긴다.
//   node docs/디자인/SHIFT_강의허브_시안_20261207/qa/shoot.mjs
// 저장소 루트를 Node 내장 http로 띄우고(포트 자동), Playwright Chromium으로 1440×900과 390×844를 본다.
// 캡처는 .tmp/shift-mockups-20261207/에 남는다(공개 저장소에 넣지 않는다).
//
// 시안이 지켜야 할 시험 표식(세 시안 공통):
//   [data-qa=hero]                 첫 화면
//   [data-qa=lecture-pick][data-v] 강의 고르기(누르면 [data-qa=stage]의 내용이 그 강의로 바뀐다)
//   [data-qa=stage]                선택한 강의의 큰 무대
//   [data-qa=calc-people] [data-qa=calc-per] [data-qa=calc-result]   4번 견본 계산기
//   [data-qa=inq][data-step=1|2|3|done]  자체 의뢰. [data-qa=inq-next] 다음, [data-qa=inq-org] [data-qa=inq-email] 입력,
//   [data-qa=inq-submit] 접수, [data-qa=inq-done] 접수 완료 카드, [data-qa=inq-copy] 요약 복사

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const folder = path.relative(root, path.resolve(here, '..')).split(path.sep).join('/');
const outDir = path.join(root, '.tmp', 'shift-mockups-20261207');
const require = createRequire(import.meta.url);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.ico': 'image/x-icon',
};

function serve() {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    const file = path.resolve(root, '.' + p);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function launch(chromium) {
  const tries = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  for (const exe of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/snap/bin/chromium']) {
    if (fs.existsSync(exe)) tries.push({ executablePath: exe });
  }
  let last;
  for (const t of tries) {
    try { const b = await chromium.launch({ headless: true, ...t }); return { browser: b, how: t.channel || t.executablePath || 'playwright chromium' }; }
    catch (e) { last = e; }
  }
  throw last;
}

const BANNED_LATIN = ['ChatGPT', 'Claude', 'Gemini', 'GPT', 'Flow', 'CapCut', 'Midjourney', 'Suno', 'Vrew', 'Veo', 'Canva'];
const BANNED_KO = ['챗지피티', '챗GPT', '클로드', '제미나이', '미드저니', '캡컷', '수노', '캔바'];
function bannedIn(text) {
  const hits = BANNED_LATIN.filter((w) => new RegExp(`(^|[^A-Za-z])${w}([^A-Za-z]|$)`).test(text));
  return hits.concat(BANNED_KO.filter((w) => text.includes(w)));
}

async function main() {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = require('playwright')); }
  fs.mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/${folder.split('/').map(encodeURIComponent).join('/')}/`;
  const { browser, how } = await launch(chromium);
  const 닫기 = 화면시험도구?.닫기 || ((b) => b.close());
  const results = [];
  try {
    // 원고 검사: 금지어, 2027년 1월, 초록 단추
    const only = (process.env.ONLY || 'a,b,c').split(',');
    for (const f of ['a.html', 'b.html', 'c.html', 'index.html']) {
      if (!fs.existsSync(path.join(here, '..', f))) { results.push({ page: f, view: '원고', check: '파일 있음', ok: false, detail: '없음' }); continue; }
      const src = fs.readFileSync(path.join(here, '..', f), 'utf8');
      const textOnly = src.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, (s) => s.replace(/\/\/[^\n]*/g, ''));
      results.push({ page: f, view: '원고', check: '금지어·날짜·초록', ok: !bannedIn(textOnly).length && !src.includes('2027년 1월') && !/#2e6b46/i.test(src),
        detail: [...bannedIn(textOnly), src.includes('2027년 1월') ? '2027년 1월' : '', /#2e6b46/i.test(src) ? '#2e6b46' : ''].filter(Boolean).join(', ') });
    }

    for (const id of ['a', 'b', 'c'].filter((x) => only.includes(x))) {
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        const errs = { console: [], page: [], net: [] };
        page.on('console', (m) => { if (m.type() === 'error') errs.console.push(m.text()); });
        page.on('pageerror', (e) => errs.page.push(String(e)));
        page.on('requestfailed', (r) => { if (!r.url().startsWith('mailto:')) errs.net.push(`${r.url()} ${r.failure()?.errorText}`); });
        page.on('response', (r) => { if (r.status() >= 400) errs.net.push(`${r.status()} ${r.url()}`); });
        const rec = (check, ok, detail = '') => results.push({ page: `${id}.html`, view: `${w}`, check, ok: !!ok, detail: String(detail).slice(0, 300) });

        await page.goto(base + `${id}.html`, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('in')));
        await page.waitForTimeout(700);

        const overflow = () => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
        let o = await overflow(); rec('가로 넘침(처음)', o.sw <= o.iw, `${o.sw} / ${o.iw}`);
        const suit = await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'SUIT Variable' && f.status === 'loaded'));
        rec('SUIT Variable 로드', suit);

        const tag = w === 1440 ? '1440' : '390';
        await page.locator('[data-qa=hero]').first().scrollIntoViewIfNeeded().catch(() => {});
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(outDir, `${id}-${tag}-hero.png`) });

        if (w === 1440 || id === 'a') {
          await page.locator('[data-qa=inq]').first().evaluate((e) => e.scrollIntoView({ block: 'start' }));
          await page.waitForTimeout(600);
          await page.screenshot({ path: path.join(outDir, `${id}-${tag}-inquiry.png`) });
        }

        // 1) 강의 전환 → 큰 무대가 바뀐다
        try {
          const stage = page.locator('[data-qa=stage]').first();
          const before = await stage.innerText();
          const pickTo = before.includes('AI 문서와 보고서') ? 'promo' : 'report';
          const want = pickTo === 'report' ? 'AI 문서와 보고서' : 'AI로 가게 홍보물 한 벌';
          const btn = page.locator(`[data-qa=lecture-pick][data-v=${pickTo}]:visible`).first();
          await btn.scrollIntoViewIfNeeded(); await btn.click();
          await page.waitForTimeout(700);
          const after = await stage.innerText();
          rec('강의 전환 → 무대 바뀜', after !== before && after.includes(want), `${pickTo}`);
        } catch (e) { rec('강의 전환 → 무대 바뀜', false, e.message); }

        // 2) 4번 견본 계산기 (시안 A는 실습 결과물 예시 패널을 의도적으로 제거해 과정 전환만 확인)
        try {
          let people = page.locator('[data-qa=calc-people]:visible').first();
          if (!(await people.count())) {
            const mk = page.locator('[data-qa=lecture-pick][data-v=maker]:visible').first();
            await mk.scrollIntoViewIfNeeded(); await mk.click(); await page.waitForTimeout(700);
            people = page.locator('[data-qa=calc-people]:visible').first();
          }
          if (id === 'a' && !(await people.count())) {
            const st = await page.locator('[data-qa=stage]').first().innerText();
            rec('4번 과정 전환(예시 제거안)', st.includes('코딩 없이 내 도구 만들기'), 'maker');
          } else {
            await people.scrollIntoViewIfNeeded();
            await people.fill('45');
            const per = page.locator('[data-qa=calc-per]:visible').first();
            await per.fill('10');
            await page.waitForTimeout(400);
            const r1 = await page.locator('[data-qa=calc-result]:visible').first().innerText();
            await people.fill('31'); await per.fill('8'); await page.waitForTimeout(400);
            const r2 = await page.locator('[data-qa=calc-result]:visible').first().innerText();
            rec('계산기 입력 반영', /(^|\D)5(\D|$)/.test(r1) && /(^|\D)4(\D|$)/.test(r2), `45/10 → ${r1.trim()} · 31/8 → ${r2.trim()}`);
          }
        } catch (e) { rec('계산기 입력 반영', false, e.message); }

        // 3) 시안 A는 메일 직통 문의, B와 C는 자체 의뢰 1 → 2 → 3 → 접수
        if (id === 'a') {
          try {
            const inq = page.locator('[data-qa=inq]').first();
            await inq.evaluate((e) => e.scrollIntoView({ block: 'start' }));
            const t = await inq.innerText();
            const need = ['hello@synk.im', '기업', '학교', '2시간', '4시간', '7시간', '4주'].filter((x) => !t.includes(x));
            const mail = page.locator('[data-qa=inq-mail]:visible').first();
            const href = (await mail.count()) ? await mail.getAttribute('href') : '';
            rec('메일 직통 문의', !need.length && href.startsWith('mailto:hello@synk.im'), need.length ? `빠짐 ${need.join(', ')}` : href);
          } catch (e) { rec('메일 직통 문의', false, e.message); }
          try {
            const copy = page.locator('[data-qa=inq-copy]:visible').first();
            await copy.scrollIntoViewIfNeeded(); await copy.click(); await page.waitForTimeout(300);
            const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
            rec('메일 주소 복사', clip === 'hello@synk.im', clip);
          } catch (e) { rec('메일 주소 복사', false, e.message); }
          try {
            const ask = page.locator('#lectures [data-ask]:visible').first();
            await ask.scrollIntoViewIfNeeded(); await ask.click(); await page.waitForTimeout(500);
            const href = await page.locator('[data-qa=inq-mail]').first().getAttribute('href');
            rec('과정 선택 → 메일 연결', href.startsWith('mailto:hello@synk.im?') && href.includes('subject='), decodeURIComponent(href.split('&')[0]));
          } catch (e) { rec('과정 선택 → 메일 연결', false, e.message); }
          try {
            const audit = await page.evaluate(() => {
              const txt = document.body.innerText;
              const badCopy = ['가게', '수업 후 남는 것', '실제 가동 중인 자동화', '요청문 한 장', '한 벌'].filter((w) => txt.includes(w));
              const blurs = [...document.querySelectorAll('*')].filter((el) => {
                const cs = getComputedStyle(el);
                return (cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none');
              }).length;
              const wm = !!document.querySelector('.wm');
              return { badCopy, blurs, wm, sh: document.documentElement.scrollHeight };
            });
            rec('슬롭 문구·블러 없음·워드마크', !audit.badCopy.length && audit.blurs === 0 && audit.wm,
              `금지표현 ${audit.badCopy.join(',') || '0'} · 블러 ${audit.blurs} · 워드마크 ${audit.wm} · 높이 ${audit.sh}px`);
            if (w === 1440) rec('스크롤 길이 최적화(≤4400px)', audit.sh <= 4400, `${audit.sh}px`);
          } catch (e) { rec('슬롭 문구·블러 없음·워드마크', false, e.message); }
        } else try {
          const inq = page.locator('[data-qa=inq]').first();
          await inq.evaluate((e) => e.scrollIntoView({ block: 'start' }));
          const steps = [await inq.getAttribute('data-step')];
          for (let i = 0; i < 2; i++) {
            const next = inq.locator('[data-qa=inq-next]:visible').first();
            await next.scrollIntoViewIfNeeded(); await next.click(); await page.waitForTimeout(650);
            steps.push(await inq.getAttribute('data-step'));
          }
          await inq.locator('[data-qa=inq-org]:visible').first().fill('가상 테스트 기관');
          // 메일을 비운 채 접수하면 막혀야 한다
          const sub = inq.locator('[data-qa=inq-submit]:visible').first();
          await sub.scrollIntoViewIfNeeded(); await sub.click(); await page.waitForTimeout(300);
          const blocked = (await inq.getAttribute('data-step')) === '3';
          await inq.locator('[data-qa=inq-email]:visible').first().fill('test@example.com');
          await sub.click(); await page.waitForTimeout(800);
          steps.push(await inq.getAttribute('data-step'));
          const done = page.locator('[data-qa=inq-done]:visible').first();
          const doneText = (await done.count()) ? await done.innerText() : '';
          const copy = await page.locator('[data-qa=inq-copy]:visible').count();
          rec('의뢰 1→2→3→접수', steps.join('>') === '1>2>3>done' && blocked && doneText.includes('접수') && doneText.includes('가상 테스트 기관') && copy > 0,
            `${steps.join('>')} · 빈 메일 막힘 ${blocked} · 복사 단추 ${copy}`);
          if (copy) {
            await page.locator('[data-qa=inq-copy]:visible').first().click(); await page.waitForTimeout(300);
            const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
            rec('요약 복사', clip.includes('SHIFT 출강 의뢰') && clip.includes('test@example.com'), clip.split('\n').slice(0, 2).join(' / '));
          }
        } catch (e) { rec('의뢰 1→2→3→접수', false, e.message); }

        o = await overflow(); rec('가로 넘침(조작 뒤)', o.sw <= o.iw, `${o.sw} / ${o.iw}`);

        const text = await page.evaluate(() => {
          const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach((s) => s.remove());
          const attrs = [...document.querySelectorAll('[alt],[title],[aria-label],[placeholder]')].map((e) => ['alt', 'title', 'aria-label', 'placeholder'].map((a) => e.getAttribute(a) || '').join(' '));
          return c.textContent + ' ' + attrs.join(' ') + ' ' + document.title;
        });
        const hits = bannedIn(text);
        rec('AI 도구 이름 없음', !hits.length, hits.join(', '));
        rec('2027년 1월 없음 · 2027년 2월 있음', !text.includes('2027년 1월') && text.includes('2027년 2월'));
        const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')));
        rec('소개서 PDF · 3분 체험 · /ai/ 길', links.some((h) => h.endsWith('양유호_AI강사소개서.pdf')) && links.some((h) => h.includes('/shift/ai-one-task/')) && links.some((h) => /synk\.im\/ai\/?$/.test(h)));

        rec('콘솔 오류 0', !errs.console.length, errs.console.join(' | '));
        rec('페이지 오류 0', !errs.page.length, errs.page.join(' | '));
        rec('네트워크 실패 0', !errs.net.length, errs.net.join(' | '));
        await ctx.close();
      }
    }
  } finally {
    await 닫기(browser);
    server.close();
  }

  const bad = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? '통과' : '걸림'}  ${r.page.padEnd(10)} ${String(r.view).padEnd(5)} ${r.check}${r.detail ? `  (${r.detail})` : ''}`);
  console.log(`\n브라우저: ${how}`);
  console.log(`캡처: ${path.relative(root, outDir)} (${fs.readdirSync(outDir).filter((f) => f.endsWith('.png')).length}장)`);
  console.log(bad.length ? `걸림 ${bad.length}건` : `모두 통과 (${results.length}건)`);
  if (bad.length) process.exitCode = 1;
}

let 화면시험도구 = null;
try { 화면시험도구 = require(path.join(root, 'tools', 'lib', '화면시험.cjs')); } catch { /* 다른 PC에는 없을 수 있다 */ }
if (화면시험도구) 화면시험도구.화면시험({ 분: 10 }, main);
else main().catch((e) => { console.error(e); process.exitCode = 1; });
