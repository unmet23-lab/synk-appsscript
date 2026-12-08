#!/usr/bin/env node
/* SYNK 2.0 시안 화면 점검(2026-12-07).
   시안 A·B·C와 /diagnosis/를 1440×900 · 390×844로 열어 .tmp/synk2-wave3-shots/에 찍고,
   콘솔 오류 · 잡히지 않은 예외 · 깨진 그림/영상 · 가로 넘침 · 금지 말투 · 동결 하드웨어 낱말이 0건인지 본다.
   누름 점검: A 부서/축 전환, B 솔리오 창, C 장면 여섯, 질문창, 서울 시계,
   진단 끝까지(코드 발급 → /studio/fit/#handoff= 가 이 서버에서 1회 꺼내 채움 → 같은 코드 재사용 409 → 철회).
   모양 점검: A 전환 줄이 잘리지 않음(390px 포함), C 1440×900 첫 화면 안에 무대 설명 · 장면 줄이 다 들어옴.
   QA_BASE=http://127.0.0.1:4310/ 를 주면 이미 떠 있는 서버를 쓴다. 없으면 빈 포트에 서버를 직접 띄운다. */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO, startPreviewServer } from './serve.mjs';

export const SHOTS_DIR = join(REPO, '.tmp', 'synk2-wave3-shots');
export const VIEWPORTS = [{ name: '1440', width: 1440, height: 900 }, { name: '390', width: 390, height: 844, mobile: true }];
export const PAGES = [{ key: 'a', path: '/a.html' }, { key: 'b', path: '/b.html' }, { key: 'c', path: '/c.html' }, { key: 'diagnosis', path: '/diagnosis/' }];
/** 확정 문구 안의 이 말만 예외로 둔다 */
export const ALLOWED_PHRASES = ['무엇이든 물어보세요'];
export const FORBIDDEN_TONE = [/해요/, /드려요/, /봐요/, /에요/, /예요/, /할게요/, /줄게요/, /까요\?/, /세요/, /강의 일곱/, /쪽 안 길/, /듣는 분/, /손에 남아요/];
export const FORBIDDEN_FROZEN = [/AI\s*집사/, /집사\s*기기/, /작업\s*책상/, /작업\s*의자/, /책상\s*[·,]\s*의자/, /하드웨어/, /frozen_drop/];

/** 글에서 금지 말투 · 동결 낱말을 찾아 [{rule, at}]로 돌려준다 */
export function findForbidden(text) {
  let t = String(text);
  for (const p of ALLOWED_PHRASES) t = t.split(p).join('');
  const hits = [];
  for (const [kind, rules] of [['tone', FORBIDDEN_TONE], ['frozen', FORBIDDEN_FROZEN]]) {
    for (const r of rules) {
      const m = r.exec(t);
      if (m) hits.push({ kind, rule: String(r), at: t.slice(Math.max(0, m.index - 16), m.index + m[0].length + 16) });
    }
  }
  return hits;
}

async function launch() {
  const { chromium } = await import('playwright');
  const tries = [{ channel: 'chrome' }, { channel: 'msedge' }, {}];
  const errs = [];
  for (const o of tries) {
    try { return await chromium.launch({ headless: true, ...o }); } catch (e) { errs.push(`${o.channel || 'bundled'}: ${String(e.message).split('\n')[0]}`); }
  }
  throw new Error('브라우저를 열지 못했습니다\n' + errs.join('\n'));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 페이지 공통 점검: 그림 · 영상 · 가로 넘침 · 금지어 */
async function inspect(page) {
  await page.evaluate(() => document.fonts?.ready);
  // 영상 메타데이터(또는 오류)를 최대 8초 기다린다
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1 || v.error), null, { timeout: 8000 }).catch(() => {});
  return page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img')].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
    const vids = [...document.querySelectorAll('video')].filter((v) => v.error || v.readyState < 1).map((v) => `${v.currentSrc || v.src} (readyState ${v.readyState}${v.error ? ', error ' + v.error.code : ''})`);
    const de = document.documentElement;
    const body = document.body.cloneNode(true);
    body.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
    const attrs = [...document.querySelectorAll('[alt],[aria-label],[placeholder],[title]')].map((n) => ['alt', 'aria-label', 'placeholder', 'title'].map((a) => n.getAttribute(a) || '').join(' ')).join(' ');
    return { brokenImages: imgs, brokenVideos: vids, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, text: document.title + ' ' + body.textContent + ' ' + attrs };
  });
}

/** 시안별 누름 점검. 실패는 문자열 배열로 */
async function interact(page, key, vp) {
  const bad = [];
  const expect = (ok, msg) => { if (!ok) bad.push(msg); };
  const dialogOpen = (id) => page.evaluate((i) => document.getElementById(i)?.open === true, id);
  const closeDialogs = () => page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

  if (key !== 'diagnosis') {
    // 서울 시계
    const clock = await page.evaluate(() => {
      const s = document.querySelector('.scr.on .now');
      const now = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
      return { shown: s?.textContent || '', now };
    });
    expect(/^\d\d:\d\d$/.test(clock.shown), `서울 시계가 뜨지 않음(${clock.shown})`);
    // 윗줄 메뉴 셋
    await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '솔리오 앱' }).click();
    expect(await dialogOpen('sheet-solio'), '솔리오 앱 → 솔리오 받기 창이 열리지 않음');
    await closeDialogs();
    await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '문의' }).click();
    expect(await dialogOpen('sheet-ask'), '문의 → 질문창이 열리지 않음');
    await page.locator('#ask-qs [data-q="2"]').click();
    expect(/SYNK SHIFT/.test(await page.locator('#ask-a').innerText()), '질문창: 자주 묻는 질문을 눌러도 답이 나오지 않음');
    await page.fill('#ask-in', '유학 비용은 얼마입니까?');
    await page.locator('#ask-f button[type=submit]').click();
    expect(/60초 유학 자격·비용 확인/.test(await page.locator('#ask-a').innerText()), '질문창: 적은 질문에 맞는 답이 나오지 않음');
    await closeDialogs();
  }

  if (key === 'a') {
    // 전환 줄 칸이 줄 밖으로 넘치거나 잘리지 않는지(390px의 「마케팅」 잘림 방지)
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.dock .jelly')].flatMap((j) => {
      const box = j.getBoundingClientRect();
      const out = [...j.querySelectorAll('[role=tab]')].filter((t) => { const r = t.getBoundingClientRect(); return r.left < box.left - 0.5 || r.right > box.right + 0.5 || t.scrollWidth > t.clientWidth + 1; }).map((t) => t.textContent.trim());
      return j.scrollWidth > j.clientWidth + 1 ? [`${j.getAttribute('aria-label')} 줄 넘침`, ...out] : out;
    }));
    expect(!clipped.length, `A 전환 줄 잘림: ${clipped.join(', ')}`);
    const ent = page.locator('#ent .jelly');
    for (const [k, text] of [['contents', 'K팝·K드라마 패러디 숏폼'], ['academy', '한국어 앱 몽글·SYNK WORLD'], ['life', '60초 유학 자격·비용 확인, 실사 VR'], ['marketing', '브랜드 광고·영상 제작 납품'], ['artist', '몽글·마린·까몽']]) {
      await ent.locator(`[data-k="${k}"]`).click();
      await wait(450);
      expect((await page.locator('#ent-say').innerText()).includes(text), `A 엔터 ${k}: 설명이 바뀌지 않음`);
      if (k === 'life') {
        expect(await page.evaluate(() => !document.querySelector('#ent [data-m="town"]').hasAttribute('data-off')), 'A 라이프: 마을 장면으로 바뀌지 않음');
        await page.screenshot({ path: join(SHOTS_DIR, `a-${vp}-life.png`) });
      }
    }
    for (const [k, text] of [['motif', '휴대폰·PC 음성 대화 기본 포함'], ['shorts', '고객사 고유 마스코트'], ['solio', '고객 전용 AI 대표']]) {
      await page.locator(`#shift .jelly [data-k="${k}"]`).click();
      await wait(450);
      expect((await page.locator('#shift-say').innerText()).includes(text), `A SHIFT ${k}: 설명이 바뀌지 않음`);
    }
    await page.locator('#shift-act [data-open="solio"]').click();
    expect(await dialogOpen('sheet-solio'), 'A SHIFT: 솔리오 내려받기 창이 열리지 않음');
    await closeDialogs();
  }
  if (key === 'b') {
    await page.locator('.d-biz .steps a[href="#platform"]').click();
    expect(await dialogOpen('sheet-solio'), 'B 문 1: 02 SHIFT 솔리오·모티프 → 솔리오 창이 열리지 않음');
    await closeDialogs();
  }
  if (key === 'c' && vp === '1440') {
    // 첫 화면(900px) 안에 큰 무대의 설명 · 단추와 장면 여섯 줄이 1px도 잘리지 않고 들어오는지
    const fold = await page.evaluate(() => {
      const b = (s) => Math.ceil(document.querySelector(s).getBoundingClientRect().bottom + window.scrollY);
      return { cap: b('#cap'), act: b('#cap .act'), sw: b('.switch'), h1: Math.round(document.querySelector('.c-hero h1').getBoundingClientRect().height), vh: window.innerHeight };
    });
    expect(fold.cap <= fold.vh && fold.act <= fold.vh && fold.sw <= fold.vh, `C 첫 화면 넘침: 설명 ${fold.cap} · 단추 ${fold.act} · 장면 줄 ${fold.sw} > ${fold.vh}`);
  }
  if (key === 'c') {
    for (const [k, title] of [['academy', '아카데미'], ['marketing', '마케팅'], ['life', '라이프'], ['artist', '아티스트 · 콘텐츠'], ['diagnosis', '60초 통합 진단'], ['shift', '솔리오 · 솔리오 치프']]) {
      await page.locator(`.switch [data-k="${k}"]`).click();
      await wait(500);
      expect((await page.locator('#cap h2').innerText()).trim() === title, `C 장면 ${k}: 제목이 바뀌지 않음`);
      const on = await page.evaluate(() => [...document.querySelectorAll('#big .scene')].filter((s) => !s.hasAttribute('data-off')).map((s) => s.dataset.s));
      expect(on.length === 1 && on[0] === k, `C 장면 ${k}: 무대가 바뀌지 않음(${on})`);
      if (k === 'life') {
        expect(await page.locator('#big .pin').evaluateAll((ps) => ps.filter((p) => p.getBoundingClientRect().width > 0).length) === 5, 'C 라이프: 핀 다섯이 보이지 않음');
        await page.screenshot({ path: join(SHOTS_DIR, `c-${vp}-life.png`) });
      }
      if (k === 'diagnosis') await page.screenshot({ path: join(SHOTS_DIR, `c-${vp}-diagnosis.png`) });
    }
  }
  if (key === 'diagnosis' && vp === '1440') {
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.reload({ waitUntil: 'load' });
    // 마케팅 경로(→ /studio/fit/ 이어받기)로 가는 답: 매장 · 광고 제작 · 맡기기 · 30만~100만원
    const picks = ['role:store', 'bottleneck:ad', 'mode:delegate', 'budget:mid'];
    for (let i = 0; i < picks.length; i++) {
      await page.locator(`.grid .cell[data-key="${picks[i]}"]`).click();
      await page.getByRole('button', { name: i === picks.length - 1 ? '진단 결과 보기' : '다음' }).click();
    }
    await page.locator('#result-title').waitFor({ timeout: 5000 });
    await page.locator('#consent').check();
    await page.getByRole('button', { name: '일회용 이어받기 코드 받기' }).click();
    const codeEl = page.locator('.code-box .code');
    await codeEl.waitFor({ timeout: 10000 }).catch(() => {});
    const code = (await codeEl.count()) ? (await codeEl.innerText()).trim() : '';
    expect(/^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(code), `진단: 로컬 서버에서 이어받기 코드가 나오지 않음(${code || '임시 기록으로 빠짐'})`);
    await page.screenshot({ path: join(SHOTS_DIR, 'diagnosis-1440-code.png'), fullPage: true });
    if (code) {
      const href = await page.getByRole('link', { name: '이 코드로 바로 이동' }).getAttribute('href');
      expect(href.includes('/studio/fit/') && href.includes(code), `진단: 이동 주소가 /studio/fit/로 코드를 넘기지 않음(${href})`);
      const status = (c) => page.evaluate(async (x) => (await (await fetch('/api/public/handoff/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handoffCode: x }) })).json()).status, c);
      const before = await status(code);
      expect(before === 'active', `진단: 발급한 코드가 서버에서 active가 아님(${before})`);
      // /studio/fit/#handoff= 가 이 서버의 /api/public/handoff/redeem 을 실제로 불러 1회 꺼내고 주소를 정리하는지
      const fit = await page.context().newPage();
      const fitErrors = [], redeems = [];
      fit.on('pageerror', (e) => fitErrors.push(e.message));
      fit.on('console', (m) => { if (m.type() === 'error') fitErrors.push(m.text()); });
      fit.on('request', (q) => { if (/\/api\/public\/handoff\/redeem$/.test(q.url())) redeems.push({ url: q.url(), body: q.postData() || '' }); });
      const res = await fit.goto(new URL(href, page.url()).href, { waitUntil: 'load' });
      await fit.waitForFunction(() => !/handoff=/.test(location.hash + location.search), null, { timeout: 8000 }).catch(() => {});
      await wait(600);
      expect(res?.status() === 200 && fitErrors.length === 0, `진단 → /studio/fit/ 이어받기 화면 오류(${res?.status()} ${fitErrors.join(' / ')})`);
      const origin = new URL(page.url()).origin;
      expect(redeems.length === 1 && redeems[0].url === `${origin}/api/public/handoff/redeem`, `광고 진단이 로컬 꺼내기 주소를 1회 부르지 않음(${JSON.stringify(redeems.map((r) => r.url))})`);
      expect(redeems.some((r) => { try { const b = JSON.parse(r.body); return b.handoffCode === code && b.targetService === 'studio-fit'; } catch { return false; } }), '광고 진단 꺼내기 요청에 코드 · 받는 서비스(studio-fit)가 없음');
      expect(!/handoff=/.test(new URL(fit.url()).hash + new URL(fit.url()).search), `광고 진단: 꺼낸 뒤에도 주소에 코드가 남음(${fit.url()})`);
      await fit.screenshot({ path: join(SHOTS_DIR, 'studio-fit-1440-handoff.png') });
      await fit.close();
      const used = await status(code);
      expect(used === 'consumed', `광고 진단이 꺼낸 뒤 서버 상태가 consumed가 아님(${used})`);
      // 재사용 확인은 화면 밖(이 점검 스크립트)에서 보낸다: 일부러 낸 409가 화면 콘솔 오류로 잡히지 않게
      const reuse = (await fetch(`${origin}/api/public/handoff/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handoffCode: code, targetService: 'studio-fit' }) })).status;
      expect(reuse === 409, `같은 코드를 다시 꺼낼 때 409가 아님(${reuse})`);
      await page.getByRole('button', { name: '동의 철회 및 즉시 삭제' }).click();
      // 철회 뒤 진단은 첫 질문으로 돌아가 #withdraw-done 에 안내를 띄운다(예전 판은 #handoff-status)
      const said = () => page.evaluate(() => ['withdraw-done', 'handoff-status'].map((i) => document.getElementById(i)?.textContent || '').join(' '));
      await page.waitForFunction(() => /동의가 철회되었고/.test(['withdraw-done', 'handoff-status'].map((i) => document.getElementById(i)?.textContent || '').join(' ')), null, { timeout: 8000 }).catch(() => {});
      expect(/동의가 철회되었고/.test(await said()), '진단: 철회 안내가 나오지 않음');
      await page.screenshot({ path: join(SHOTS_DIR, 'diagnosis-1440-withdrawn.png') });
      const after = await status(code);
      expect(after === 'withdrawn', `진단: 철회 뒤 서버 상태가 withdrawn이 아님(${after})`);
    }
  }
  return bad;
}

export async function runQa({ base = process.env.QA_BASE || '', log = console.log } = {}) {
  await mkdir(SHOTS_DIR, { recursive: true });
  const own = base ? null : await startPreviewServer({ port: 0 });
  const root = base || own.url;
  const browser = await launch();
  const results = [];
  try {
    for (const vp of VIEWPORTS) {
      for (const pg of PAGES) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, isMobile: !!vp.mobile, hasTouch: !!vp.mobile, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
        const page = await ctx.newPage();
        const r = { page: pg.key, viewport: vp.name, consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [], problems: [] };
        page.on('console', (m) => { if (m.type() === 'error') r.consoleErrors.push(m.text()); });
        page.on('pageerror', (e) => r.pageErrors.push(e.message));
        page.on('requestfailed', (q) => { const f = q.failure()?.errorText || ''; if (!/ERR_ABORTED/.test(f)) r.failedRequests.push(`${q.url()} ${f}`); });
        page.on('response', (s) => { if (s.status() >= 400 && s.url().startsWith(root)) r.badResponses.push(`${s.status()} ${s.url()}`); });
        await page.goto(new URL(pg.path, root).href, { waitUntil: 'load' });
        await wait(1200);
        await page.screenshot({ path: join(SHOTS_DIR, `${pg.key}-${vp.name}.png`) });
        await page.screenshot({ path: join(SHOTS_DIR, `${pg.key}-${vp.name}-full.png`), fullPage: true });
        const ins = await inspect(page);
        r.brokenImages = ins.brokenImages; r.brokenVideos = ins.brokenVideos;
        r.overflow = ins.scrollWidth > ins.clientWidth ? `${ins.scrollWidth} > ${ins.clientWidth}` : null;
        r.forbidden = findForbidden(ins.text);
        try { r.problems.push(...await interact(page, pg.key, vp.name)); } catch (e) { r.problems.push(`누름 점검 중 오류: ${String(e.message).split('\n')[0]}`); }
        // 누른 뒤(창 · 장면 전환)에도 넘침 · 금지어가 없는지 한 번 더
        const after = await inspect(page);
        if (!r.overflow && after.scrollWidth > after.clientWidth) r.overflow = `누른 뒤 ${after.scrollWidth} > ${after.clientWidth}`;
        for (const h of findForbidden(after.text)) if (!r.forbidden.some((x) => x.rule === h.rule)) r.forbidden.push(h);
        r.ok = !r.consoleErrors.length && !r.pageErrors.length && !r.failedRequests.length && !r.badResponses.length && !r.brokenImages.length
          && !r.brokenVideos.length && !r.overflow && !r.forbidden.length && !r.problems.length;
        results.push(r);
        log(`${r.ok ? '통과' : '실패'}  ${pg.path.padEnd(12)} ${vp.name.padStart(4)}px${r.ok ? '' : '\n    ' + JSON.stringify({ ...r, page: undefined, viewport: undefined, ok: undefined })}`);
        await ctx.close();
      }
    }
    // 비교 화면
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(root, { waitUntil: 'load' });
    await wait(800);
    await page.screenshot({ path: join(SHOTS_DIR, 'index-1440.png') });
    await page.getByRole('button', { name: '모바일(390px)' }).click();
    await page.getByRole('button', { name: /시안 C/ }).click();
    await wait(1200);
    const fw = await page.locator('#frame').evaluate((f) => ({ w: f.getBoundingClientRect().width, src: f.getAttribute('src') }));
    await page.screenshot({ path: join(SHOTS_DIR, 'index-1440-mobile-c.png') });
    const ir = { page: 'index', viewport: '1440', problems: [...errs] };
    if (fw.w !== 390 || fw.src !== '/c.html') ir.problems.push(`비교 화면 모바일 전환 실패(${fw.w}px ${fw.src})`);
    ir.ok = !ir.problems.length;
    results.push(ir);
    log(`${ir.ok ? '통과' : '실패'}  /            1440px 비교 화면${ir.ok ? '' : ' ' + ir.problems.join(' / ')}`);
    await ctx.close();
  } finally {
    await browser.close();
    await own?.close();
  }
  const ok = results.every((r) => r.ok);
  await writeFile(join(SHOTS_DIR, 'report.json'), JSON.stringify({ checkedAt: new Date().toISOString(), ok, results }, null, 2));
  log(`\n${ok ? '모두 통과' : '실패 있음'} — ${results.filter((r) => r.ok).length}/${results.length} · 캡처: ${SHOTS_DIR}`);
  return { ok, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { ok } = await runQa();
  process.exitCode = ok ? 0 : 1;
}
