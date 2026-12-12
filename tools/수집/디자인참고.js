#!/usr/bin/env node
'use strict';
/**
 * 디자인 참고 고정 수집 — 사흘마다 새 사이트를 모아 재고, GPT 6.3 Astra(SOL)와 카본이 「볼 때」와 「가져올 것」을 쓴 뒤
 * 워크스페이스 「수집 → 디자인 참고」 칸에 올린다(2026-12-01).
 * 유호님 12-01 「최근에 프론트때문에 매번 디자인사이트 크롤링하고있는데 이것도 고정적으로 수집해서 SYNK WORKSPACE에
 * 업데이트되게해서 그거 참고해서 쓰는게 더 효율적일것같은데」 → 주기 「사흘마다」. 설계는 docs/디자인/수집자료_워크스페이스_20261201/설계.md 4-3.
 *
 * 네 걸음이다.
 *   1. 모으기(AI 없음): Awwwards 「오늘의 사이트」 새것(공식 RSS — 목록 쪽은 봇 차단으로 403이라 쓰지 않는다. 차단을 피해 가지 않는다)과
 *      Recent(recent.design) interface · web 새 글. 본 것은 보관함 본것.json으로 거른다.
 *      보관함 조사/디자인참고_20261106의 손 스크립트(aw.py · collect.mjs)를 옮긴 것이다.
 *   2. 재기(AI 없음): 실제 사이트 주소(측정주소)를 아는 것만 Playwright로 1440 첫 화면을 찍고 제목 · 본문 글꼴 · 크기 · 굵기 · 자간, 바탕색, 단추 모서리를 잰다
 *      (같은 폴더 measure.mjs를 옮김). 캡처는 PC 보관함에만 둔다. 공개 저장소와 회사 서버에는 올리지 않는다(Fable P1-3).
 *   3. 읽기: GPT 6.3 Astra(SOL)와 카본(tools/수집/모델.js)이 실측 값과 태그만 보고 사이트마다 「볼 때(어떤 화면을 지을 때)」와 「가져올 것」을 쓴다.
 *      숫자는 실측 값만 쓴다. 조사관이 말한 숫자는 싣지 않는다.
 *   4. 올리기: 지난 30일 판을 새것부터 한 판으로 올린다(tools/수집/워크스페이스올리기.js와 같은 길). 서버가 아직 없거나 막히면 올리지 않고 끝난다.
 *
 *   node tools/수집/디자인참고.js 전부 [--날짜 YYYY-MM-DD] [--보관함 <폴더>] [--조사안함] [--올리지않음] [--기준판안함] [--시간분 20]
 *   전부는 판.json을 쓰고 올린 뒤 synkbrief · yuhobuilds 기준판을 6일에 한 번(사흘 수집 기준 주 1회) 무료(크레딧 0)로 짓는다
 *   (tools/디자인기준판.js, 브랜드마다 120초 한도 · 잠금, 실패해도 수집은 그대로).
 *   node tools/수집/디자인참고.js 모으기 | 재기 | 읽기 | 올리기 [같은 공통 인자]
 *
 * 결과(git 밖): <보관함>/<날짜>/모음.json · 실측.json · shots/*.jpg · 답_<조사관>.json · 판.json(.판상태.sqlite 한 행의 사본), <보관함>/본것.json.
 * 끝줄에 요약 JSON 한 줄(tools/수집/돌리기.js가 읽는 꼴). 끝 코드: 0 받음 · 2 오류 · 3 모으지 못함.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 조사 = require('./오픈소스조사.js');
const 수집모델 = require('./모델.js');
const 올 = require('./워크스페이스올리기.js');

const 기본보관함 = path.join(os.homedir(), 'Documents', 'SYNK-보관함', '디자인수집');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const 한번에 = 12; // 한 회차에 재는 Awwwards 사이트 수
const 서울날 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 날꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 글 = (v, n = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const 쓰기 = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = `${f}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(v, null, 1)); fs.renameSync(t, f); };
const 웹주소 = (u) => { try { const p = new URL(String(u || '')); return ['http:', 'https:'].includes(p.protocol) && !p.username && !p.password ? p.href : ''; } catch { return ''; } };
const 엔티티 = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function 인자(argv) {
  const o = { 명령: argv[0] || '전부', 보관함: 기본보관함, 날짜: 서울날(), 조사함: true, 올림: true, 기준판함: true, 시간분: 20 };
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--보관함') o.보관함 = path.resolve(argv[++i]);
    else if (a === '--날짜') o.날짜 = argv[++i];
    else if (a === '--조사안함') o.조사함 = false;
    else if (a === '--올리지않음') o.올림 = false;
    else if (a === '--기준판안함') o.기준판함 = false;
    else if (a === '--시간분') o.시간분 = Math.max(3, Number(argv[++i]) || 20);
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!날꼴.test(o.날짜)) throw new Error(`--날짜는 YYYY-MM-DD: ${o.날짜}`);
  return o;
}
const 날폴더 = (o) => path.join(o.보관함, o.날짜);

async function 받기(url, { json = null, 시간ms = 30_000 } = {}) {
  const r = await fetch(url, json ? { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://recent.design', referer: 'https://recent.design/', 'user-agent': UA }, body: JSON.stringify(json), signal: AbortSignal.timeout(시간ms) }
    : { headers: { 'user-agent': UA, accept: 'text/html,application/rss+xml' }, signal: AbortSignal.timeout(시간ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return json ? r.json() : r.text();
}

/* ── 1. 모으기 ───────────────────────────────────────────── */

/** Awwwards 「오늘의 사이트」 공식 RSS → 카드(새것부터). 사이트 소개 쪽(awwwards.com/sites/…)은 스크립트 요청을 403으로 막아
 *  (12-01 실측) 읽지 않는다. 그래서 실제 사이트 주소 · 색 · 태그는 없고, 제목 · 소개글 · 뽑힌 날 · Awwwards 쪽 주소만 쓴다. */
function 오늘의사이트(rss) {
  const out = [];
  for (const m of String(rss).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const 칸 = (이름) => { const r = m[1].match(new RegExp(`<${이름}>([\\s\\S]*?)</${이름}>`)); return r ? r[1] : ''; };
    const slug = (칸('link').match(/^https:\/\/www\.awwwards\.com\/sites\/([a-z0-9-]+)$/) || [])[1];
    if (!slug || out.some((a) => a.slug === slug)) continue;
    const 소개글 = 엔티티(칸('description').replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/<[^>]*>/g, ' '));
    const 날 = Date.parse(칸('pubDate'));
    out.push({ slug, id: `awwwards:${slug}`, 곳: 'Awwwards 오늘의 사이트', 이름: 글(엔티티(칸('title')), 120), 주소: `https://www.awwwards.com/sites/${slug}`,
      소개글: 글(소개글, 300), 날짜: Number.isFinite(날) ? new Date(날).toISOString().slice(0, 10) : '' });
  }
  return out;
}
/** Recent 글 하나 → 참고 줄 재료 */
function 리센트줄(x) {
  const 주소 = 웹주소(x?.source?.url) || (x?.slug ? `https://recent.design/${x.slug}` : '');
  return {
    id: `recent:${글(String(x?.id || ''), 60)}`, 곳: 'Recent', 이름: 글(x?.title || x?.slug || '', 120), 주소,
    갈래: 글(x?.category?.name || '', 40), 열람: Number(x?.stats?.opens) || 0, 날짜: 글(x?.publishedAt || x?.createdAt || '', 10),
    태그: (x?.tags || []).map((t) => 글(t?.name || '', 30)).filter(Boolean).slice(0, 8), 올린이: 글(x?.source?.account?.name || '', 60),
  };
}

async function 모으기(o, { 받 = 받기 } = {}) {
  const 본것 = 읽기(path.join(o.보관함, '본것.json')) || {};
  const 못받음 = [];
  const 어워즈 = [];
  try {
    어워즈.push(...오늘의사이트(await 받('https://feeds.feedburner.com/awwwards-sites-of-the-day')).filter((a) => !본것[a.id]).slice(0, 한번에));
  } catch (e) { 못받음.push(`Awwwards 목록: ${글(e.message, 120)}`); }
  const 리센트 = [];
  for (const 갈래 of ['interface', 'web']) {
    try {
      const j = await 받('https://api.recent.design/rpc/items/list', { json: { json: { feed: 'x', format: 'tweet', category: 갈래, sort: 'recent', limit: 20 } } });
      const d = j?.json ?? j;
      for (const x of d?.items ?? d?.data ?? []) { const r = 리센트줄(x); if (r.주소 && !본것[r.id] && !리센트.some((y) => y.id === r.id)) 리센트.push(r); }
    } catch (e) { 못받음.push(`Recent ${갈래}: ${글(e.message, 120)}`); }
  }
  리센트.sort((a, b) => b.열람 - a.열람);
  const 모음 = { 때: new Date().toISOString(), 어워즈, 리센트: 리센트.slice(0, 10), 못받음 };
  쓰기(path.join(날폴더(o), '모음.json'), 모음);
  console.log(`모으기: Awwwards ${어워즈.length} · Recent ${모음.리센트.length}${못받음.length ? ` · 못 받음 ${못받음.length}` : ''}`);
  return 모음;
}

/* ── 2. 재기 ─────────────────────────────────────────────── */

/** 페이지 안에서 도는 재기(measure.mjs를 옮김). 글자가 큰 차례로 제목 · 본문 · 가족 · 단추 모서리 · 가운데 바탕을 읽는다. */
function 쪽재기() {
  const vw = innerWidth, vh = innerHeight;
  const lum = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(',').map(Number); if (a < 0.05) return null; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return +(0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)).toFixed(3); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (lum(c) !== null) return c; } return 'rgb(255, 255, 255)'; };
  const nodes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const t = n.textContent.replace(/\s+/g, ' ').trim();
    if (t.length < 2) continue;
    const el = n.parentElement; if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw || r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    nodes.push({ len: t.length, fs: parseFloat(cs.fontSize), fw: +cs.fontWeight, ff: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), ls: cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing), lh: cs.lineHeight === 'normal' ? null : parseFloat(cs.lineHeight), color: cs.color });
  }
  nodes.sort((a, b) => b.fs - a.fs);
  const hero = nodes[0] || null;
  const textish = nodes.filter((x) => x.len >= 25 && x.fs >= 12 && x.fs <= 22);
  const body = textish.length ? textish.sort((a, b) => b.len - a.len)[0] : null;
  const btns = [...document.querySelectorAll('a,button')].filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.top < vh && r.bottom > 0 && r.width > 40 && r.height > 24 && r.height < 90 && (lum(cs.backgroundColor) !== null || parseFloat(cs.borderTopWidth) > 0); }).slice(0, 12).map((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius));
  return {
    제목: hero && { 글꼴: hero.ff, 크기: hero.fs, 굵기: hero.fw, 화면비: +(hero.fs / vw * 100).toFixed(2), 자간em: +(hero.ls / hero.fs).toFixed(3), 줄간: hero.lh ? +(hero.lh / hero.fs).toFixed(2) : null, 색: hero.color },
    본문: body && { 글꼴: body.ff, 크기: body.fs, 굵기: body.fw, 줄간: body.lh ? +(body.lh / body.fs).toFixed(2) : null, 색: body.color },
    바탕: bgOf(document.elementFromPoint(vw / 2, vh / 2) || document.body),
    단추모서리: btns.length ? Math.round(btns.sort((a, b) => a - b)[Math.floor(btns.length / 2)]) : null,
  };
}

/**
 * 브라우저 띄우는 옵션. Windows PC는 설치된 크롬(channel) 그대로, 리눅스 서버는 SYNK_CHROMIUM_PATH 또는 Playwright 번들 Chromium을
 * 샌드박스 없이(서비스 격리 안에서) 띄운다.
 */
function 브라우저옵션(env = process.env, platform = process.platform) {
  const 서버인자 = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  if (env.SYNK_CHROMIUM_PATH) return { executablePath: env.SYNK_CHROMIUM_PATH, ...서버인자 };
  return platform === 'win32' ? { channel: 'chrome', headless: true } : 서버인자;
}

/* 「디자인 참고 수집」 자리에 고른 Claude 모델(배정이 없으면 기본 Opus, 출처 '기본') */
function 클로드모델(env, 설정) {
  return 수집모델.노드모델('collectDesign', 'claude', { 기본: 조사.보조조사관.claude, 엔드포인트: 설정?.엔드포인트, userData: 설정?.userData, env });
}
/* 디자인 참고 수집 자리에서 이 조사관이 이번에 쓸 모델(배정이 없으면 기본) */
function 디자인모델(누가, env, 설정) {
  const 기본 = 조사.조사관들[누가] || 조사.보조조사관[누가] || {};
  return 수집모델.노드모델('collectDesign', 누가, { 기본, 엔드포인트: 설정?.엔드포인트, userData: 설정?.userData, env });
}
/** 읽기 단계가 부를 조사관(동기). SYNK_DESIGN_REVIEWERS(쉼표: sol · carbon · claude, none이면 아무도 안 부름)를 적으면 그대로이고,
 *  적지 않으면 SOL · 카본 둘이다. 솔리오 워크플로우 지도의 Claude 배정으로 Claude를 더하는 일은 읽기단계가 비동기로 한다(WFCLI-R9 P1-8) */
function 조사관고르기(env = process.env) {
  const 값 = String(env.SYNK_DESIGN_REVIEWERS || '').trim();
  if (!값) return ['sol', 'carbon'];
  const 줄 = [...new Set(값.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean))];
  if (줄.length === 1 && 줄[0] === 'none') return [];
  const 모름 = 줄.filter((x) => !['sol', 'carbon', 'claude'].includes(x));
  if (모름.length || !줄.length) throw new Error('SYNK_DESIGN_REVIEWERS는 sol · carbon · claude(쉼표) 또는 none');
  return 줄;
}

async function 재기(o, { 브라우저열기 } = {}) {
  const 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  if (!모음) throw new Error(`모음이 없다 — 먼저 모으기: ${날폴더(o)}`);
  const 앞 = 읽기(path.join(날폴더(o), '실측.json')) || [];
  const 된 = new Set(앞.map((x) => x.id));
  // 실제 사이트 주소(측정주소)를 아는 것만 잰다. Awwwards RSS 카드와 Recent 글(X 글)은 사이트 주소가 없어 재지 않는다.
  const 남은 = [...모음.어워즈, ...모음.리센트].filter((a) => a.측정주소 && !된.has(a.id));
  if (!남은.length) return 앞;
  const 열기 = 브라우저열기 || (async () => { const { chromium } = require('playwright'); return chromium.launch(브라우저옵션()); });
  const 브라우저 = await 열기();
  const 칸 = path.join(날폴더(o), 'shots');
  fs.mkdirSync(칸, { recursive: true });
  try {
    const ctx = await 브라우저.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'en-US', userAgent: UA });
    for (const a of 남은) {
      const page = await ctx.newPage();
      const 줄 = { id: a.id };
      try {
        await page.goto(a.측정주소, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await page.waitForTimeout(5_000);
        Object.assign(줄, await page.evaluate(쪽재기));
        const 파일 = path.join(칸, `${a.id.replace(/[^a-z0-9-]+/gi, '-').slice(0, 70)}.jpg`);
        await page.screenshot({ path: 파일, type: 'jpeg', quality: 70 });
        줄.캡처 = 파일;
      } catch (e) { 줄.오류 = 글(e.message, 160); }
      await page.close();
      앞.push(줄);
      쓰기(path.join(날폴더(o), '실측.json'), 앞);
      console.log(`${줄.오류 ? '못 잼' : '잼'} ${a.이름}${줄.제목 ? ` · ${줄.제목.글꼴} ${줄.제목.크기}px` : 줄.오류 ? ` — ${줄.오류}` : ''}`);
    }
  } finally { await 브라우저.close(); }
  return 앞;
}

/* ── 3. 읽기 ─────────────────────────────────────────────── */

/* 읽기단계가 돌려주는 답들에 붙이는 조사관별 출처 기록({누가: {모델출처, 세션ID}}). 열거되지 않는 심볼이라
   답들[누가]의 꼴 · Object.keys · deepEqual은 예전과 같고, 판을 짓기 직전 메모리 답도 세션으로 거를 수 있다(WFCLI-R11 P0-1) */
const 세션메타 = Symbol.for('synk.디자인참고.답세션');
function 메타붙이기(답들, 출처들) {
  Object.defineProperty(답들, 세션메타, { value: Object.fromEntries(Object.keys(답들).map((k) => [k, { 모델출처: 출처들[k]?.모델출처 || null, 세션ID: 출처들[k]?.세션ID || null }])), enumerable: false, configurable: true });
  return 답들;
}
/** 메모리 답들 가운데 솔리오 출처이면서 허용세션ID와 다른 세션의 답을 뺀 사본(메타 유지). 메타가 없는 답은 그대로다 */
function 세션거른답들(답들, 허용세션ID) {
  if (!답들 || typeof 답들 !== 'object') return 답들;
  const 메타 = 답들[세션메타] || {};
  const 남은 = Object.fromEntries(Object.entries(답들).filter(([k]) => !메타[k] || 수집모델.세션맞는답(메타[k], 허용세션ID)));
  return 메타붙이기(남은, 메타);
}

/** 사실 칸(모으기 · 재기가 읽은 값만) */
function 사실칸(a, m) {
  const 칸 = [];
  const 넣기 = (label, value) => { const v = 글(String(value ?? ''), 300); if (v) 칸.push({ label, value: v }); };
  넣기('어디', a.곳);
  if (a.날짜) 넣기('뽑힌 날', a.날짜);
  if (m?.제목) 넣기('제목 글꼴', `${m.제목.글꼴} ${m.제목.크기}px · 굵기 ${m.제목.굵기} · 화면 너비의 ${m.제목.화면비}% · 자간 ${m.제목.자간em}em`);
  if (m?.본문) 넣기('본문 글꼴', `${m.본문.글꼴} ${m.본문.크기}px · 굵기 ${m.본문.굵기}${m.본문.줄간 ? ` · 줄간 ${m.본문.줄간}` : ''}`);
  if (m?.바탕) 넣기('가운데 바탕', m.바탕);
  if (a.소개글) 넣기('소개', a.소개글);
  if (m && m.단추모서리 !== null && m.단추모서리 !== undefined) 넣기('단추 모서리', `${m.단추모서리}px`);
  if (a.열람) 넣기('Recent 열람', Number(a.열람).toLocaleString('en-US'));
  if (a.올린이) 넣기('올린 사람', a.올린이);
  if (a.태그?.length) 넣기('태그', a.태그.join(', '));
  if (m?.오류) 넣기('재기', `못 잼 — ${m.오류}`);
  return 칸.slice(0, 16);
}

function 지시문(재료) {
  return [
    '너는 SYNK의 디자인 참고 수집 조사관이다. SYNK는 한국 회사이고 화면(웹 앱 · 랜딩 · 회사 업무 화면 · 발표물)을 짓는다.',
    '아래 사이트마다 세 가지를 한국어로 쓴다. 주소를 열어 볼 수 있으면 열어 보고 써도 된다. 열지 못했으면 아래 사실만 근거로 쓴다.',
    '파일은 읽거나 쓰지 않는다. 주소를 열어 볼 때는 웹 검색과 웹 페이지 읽기만 쓴다(카본이 파일 읽기 도구를 골라 답 없이 끝난 일, 12-01).',
    '- when: 어떤 화면을 지을 때 이 사이트를 열어 보면 좋은가(한 문장).',
    '- take: 무엇을 가져올 것인가(두 문장 안). 글꼴 크기 · 색 값 같은 숫자는 아래 사실에 있을 때만 그대로 쓴다. 없는 숫자는 만들지 않는다.',
    '- skip: 가져오지 말 것이 있으면 한 문장, 없으면 빈 글.',
    '고리 · 구멍 · 빽빽한 점 무늬, 큰 움직임, 밑줄 · 형광펜 강조는 SYNK가 쓰지 않는다. 그런 것이 핵심인 사이트는 skip에 적는다.',
    '설명 없이 JSON 한 개만 답한다: {"sites":[{"id":"...","when":"...","take":"...","skip":"..."}]}',
    '',
    JSON.stringify(재료, null, 1),
  ].join('\n');
}
function 답고르기(답, ids) {
  if (!답 || !Array.isArray(답.sites)) return null;
  const out = {};
  for (const s of 답.sites) {
    const id = String(s?.id || '');
    if (!ids.has(id) || out[id]) continue;
    out[id] = { when: 글(s.when, 300), take: 글(s.take, 600), skip: 글(s.skip, 300) };
  }
  return out;
}

/** 읽기 단계. 조사관마다 이번에 쓸 모델을 정해 오늘 답을 다시 쓸지 보고, 아니면 부른다.
 *  답 파일에는 부르기가 실제로 띄운 모델 · 추론을 적는다. 건너뛴 조사관의 답 파일은 건드리지 않는다. 늦게 끝난 옛 회차가
 *  새 회차의 답 파일을 지우지 않는다(WFCLI-R10 P1-1). 이번 회차의 답은 돌려주는 답들로만 판에 싣고(main이 디자인판에 넘긴다),
 *  모든 조사관이 끝난 뒤 세션을 한 번 더 봐 그사이 바뀌었으면 솔리오 출처 답을 뺀다(WFCLI-R10 P0-2) */
async function 읽기단계(o, { 부르기 = 조사.부르기, 엔드포인트, userData, 설정env } = {}) {
  const 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  const 실측 = new Map((읽기(path.join(날폴더(o), '실측.json')) || []).map((m) => [m.id, m]));
  const 재료 = [...모음.어워즈, ...모음.리센트].map((a) => ({ id: a.id, 이름: a.이름, 주소: a.주소, 사실: 사실칸(a, 실측.get(a.id)).map((f) => `${f.label}: ${f.value}`) }));
  const ids = new Set(재료.map((x) => x.id));
  const 답들 = {};
  const 출처들 = {}; // 누가 → 답의 모델출처 · 세션ID. 마지막 세션 확인과 판 짓기 직전 확인에 쓴다
  if (!재료.length) return 메타붙이기(답들, 출처들);
  const 환경 = 설정env || process.env;
  const 설정 = { 엔드포인트, userData };
  // SYNK_DESIGN_REVIEWERS를 적지 않았을 때만 Claude 배정을 읽어, 손님이 Claude 모델을 직접 골랐으면 Claude를 더한다
  const 클로드선택 = String(환경.SYNK_DESIGN_REVIEWERS || '').trim() ? undefined : await 클로드모델(환경, 설정);
  const 목록 = 조사관고르기(환경);
  if (클로드선택?.출처 === 'solio' && !목록.includes('claude')) 목록.push('claude');
  const 건너뜀 = new Set();
  await Promise.all(목록.map(async (누가) => {
    const 자동클로드 = 누가 === 'claude' && 클로드선택 !== undefined;
    // 오늘 답을 다시 쓸지 판단할 모델. 자동 Claude는 고를 때 읽은 배정(세션 번호 포함)이고, 부르기가 띄우기 직전 같은 세션인지 다시 본다
    const 쓸것 = 자동클로드 ? { ...클로드선택, 자동추가: true } : await 디자인모델(누가, 환경, 설정);
    const 파일 = path.join(날폴더(o), `답_${누가}.json`);
    const 앞 = 읽기(파일);
    if (앞?.결과 === '받음' && 조사.답재사용(앞, 쓸것)) { 답들[누가] = 앞.고른답; 출처들[누가] = 앞; return; }
    // 이 회차가 조사관을 부르기 시작한 때. 겹친 회차끼리 누가 더 최신인지 답 파일에서 견준다(WFCLI-R12 P1-4)
    const 시작시각 = Date.now();
    // 엔드포인트: ''도 그대로 넘긴다. 빈 값이 기본 엔드포인트로 새지 않는다(WFCLI-R9 P2-2)
    let r = await 부르기(누가, 지시문(재료), o.시간분 * 60_000, { 노드: 'collectDesign', 선택모델: 쓸것,
      ...(엔드포인트 !== undefined ? { 엔드포인트 } : {}), ...(userData !== undefined ? { userData } : {}), ...(설정env !== undefined ? { 설정env } : {}) });
    // 저장하기 바로 앞에서 솔리오 세션을 한 번 더 본다. 실행 중 로그아웃 · 회원 전환이면 이 답은 쓰지 않는다(WFCLI-R9 P0-1)
    if (r && !r.건너뜀 && r.모델출처 === 'solio' && !(await 수집모델.세션그대로(r.세션ID, { 엔드포인트, userData, env: 환경 }))) {
      r = { ...수집모델.세션바뀜, 초: r.초 || 0 };
    }
    if (r?.건너뜀) { 건너뜀.add(누가); console.log(`${이름[누가] || 누가}: 건너뜀 — ${r.까닭}`); return; }
    const 고른답 = r.답글 ? 답고르기(조사.JSON꺼내기(r.답글), ids) : null;
    // 부르기가 실제로 띄운 모델과 추론을 남긴다. 같은 날 모델을 바꾸면 이 기록이 달라 새로 부른다
    const 모델기록 = { 모델: typeof r.사용모델 === 'string' ? r.사용모델 : null, 추론: r.사용추론 || null,
      ...(typeof r.사용모델 === 'string' ? { 모델출처: r.모델출처 || null } : {}), ...(r.모델출처 === 'solio' && r.세션ID ? { 세션ID: r.세션ID } : {}) };
    // 쓰기 바로 앞에서 디스크를 다시 본다. 더 나중에 시작한 회차가 이미 받은 답을 써 두었으면 공용 답 파일은 그 회차 것을 두고,
    // 이 회차의 답은 메모리로만 돌려준다(WFCLI-R12 P1-4)
    const 지금파일 = 읽기(파일);
    if (지금파일?.결과 === '받음' && Number.isFinite(지금파일.시작시각) && 지금파일.시작시각 > 시작시각) {
      console.log(`${이름[누가] || 누가}: 더 나중에 시작한 회차가 이미 오늘 답을 저장해 이 회차 결과로 덮어쓰지 않음`);
    } else {
      쓰기(파일, 고른답 ? { 결과: '받음', 고른답, ...모델기록, 시작시각, 초: r.초 } : { 결과: r.막힘 ? '못 부름' : '꼴 아님', 까닭: r.까닭 || '답이 정한 JSON 꼴이 아니다', ...모델기록, 시작시각, 초: r.초 });
    }
    if (고른답) { 답들[누가] = 고른답; 출처들[누가] = 모델기록; }
    console.log(`${조사.조사관들[누가]?.이름 || 조사.보조조사관[누가]?.이름 || 누가}: ${고른답 ? `${Object.keys(고른답).length}곳` : `못 받음 — ${r.까닭 || '꼴 아님'}`}`);
  }));
  // 모두 끝난 뒤 집계 바로 앞에서 세션을 다시 본다. 먼저 끝난 조사관의 솔리오 답도 세션이 바뀌었으면 돌려주지 않는다
  const 최종세션 = await 수집모델.현재세션({ 엔드포인트, userData, env: 환경 });
  for (const 누가 of Object.keys(답들)) {
    if (!수집모델.세션맞는답(출처들[누가], 최종세션)) { delete 답들[누가]; console.log(`${이름[누가] || 누가}: 건너뜀 — ${수집모델.세션바뀜.까닭}`); }
  }
  return 메타붙이기(답들, 출처들);
}

/* ── 4. 판과 올리기 ──────────────────────────────────────── */

const 이름 = { sol: 'SOL', carbon: '카본', claude: 'Claude' };
/** 하루치 줄들. 옵션 답들({sol, carbon, claude} 고른답)을 주면 디스크 대신 그 답만 합친다.
 *  디스크 답은 허용조사관(주면 그 목록만, 예: SYNK_DESIGN_REVIEWERS=none이면 [])의 파일만 읽고,
 *  솔리오 출처 답은 허용세션ID와 같은 세션일 때만 싣는다(WFCLI-R10 P0-1). 넘겨받은 메모리 답들도 허용세션ID를 주면(null 포함)
 *  읽기단계가 붙인 세션 기록으로 같은 규칙을 따른다(WFCLI-R11 P0-1) */
function 하루줄들(보관함, 날, 본것, { 답들: 받은답들, 허용조사관, 허용세션ID } = {}) {
  const 준답들 = 받은답들 && 허용세션ID !== undefined ? 세션거른답들(받은답들, 허용세션ID) : 받은답들;
  const 모음 = 읽기(path.join(보관함, 날, '모음.json'));
  if (!모음) return [];
  const 실측 = new Map((읽기(path.join(보관함, 날, '실측.json')) || []).map((m) => [m.id, m]));
  const 디스크답 = (k) => {
    if (Array.isArray(허용조사관) && !허용조사관.includes(k)) return null;
    const 앞 = 읽기(path.join(보관함, 날, `답_${k}.json`));
    return 앞 && 수집모델.세션맞는답(앞, 허용세션ID) ? 앞.고른답 || null : null;
  };
  const 답들 = Object.fromEntries(['sol', 'carbon', 'claude'].map((k) => [k, 준답들 ? 준답들[k] || null : 디스크답(k)]));
  return [...(모음.어워즈 || []), ...(모음.리센트 || [])].map((a) => {
    const 의견 = ['sol', 'carbon', 'claude'].map((k) => (답들[k]?.[a.id] ? { 누가: k, ...답들[k][a.id] } : null)).filter(Boolean);
    const 첫 = 의견[0] || {};
    const m = 실측.get(a.id);
    return {
      id: a.id, title: 글(a.이름 || a.id, 200), url: a.주소, source: a.곳, collectedAt: 날,
      firstSeenAt: 날꼴.test(본것[a.id]?.처음 || '') && 본것[a.id].처음 <= 날 ? 본것[a.id].처음 : 날,
      facts: 사실칸(a, m), readme: null,
      take: { where: 글(첫.when, 600), how: 글(의견.map((x) => x.take).filter(Boolean).join(' / '), 600), gain: '', cost: '', risk: 글(의견.map((x) => x.skip).filter(Boolean).join(' / '), 600) },
      reviewers: 의견.map((x) => 이름[x.누가]), localPath: 글(m?.캡처 || path.join(보관함, 날), 260),
    };
  }).filter((r) => r.url);
}
/** 지난 30일 판(새것부터, 같은 id는 새 회차 것). 답들(이번 회차 읽기단계 결과)은 오늘 날 것으로만 쓰고 그날은 디스크를 읽지 않는다.
 *  허용조사관 · 허용세션ID는 하루줄들에 그대로 넘긴다 */
/*  제외(Set)를 주면 그 출처(워크스페이스에서 삭제 · 안 씀으로 고른 것)는 한도를 세기 전에 뺀다(공동 템플릿 설계 9절) */
function 디자인판(보관함, { 오늘 = 서울날(), 일수 = 30, 한도 = 200, 답들, 허용조사관, 허용세션ID, 제외 } = {}) {
  const 끝 = Date.parse(오늘) - 일수 * 86400e3;
  let 날들 = [];
  try { 날들 = fs.readdirSync(보관함).filter((n) => 날꼴.test(n) && n <= 오늘 && Date.parse(n) >= 끝).sort().reverse(); } catch { /* 없음 */ }
  const 본것 = 읽기(path.join(보관함, '본것.json')) || {};
  const rows = [], 본 = new Set();
  for (const 날 of 날들) for (const r of 하루줄들(보관함, 날, 본것, { ...(답들 && 날 === 오늘 ? { 답들 } : {}), 허용조사관, 허용세션ID })) if (!본.has(r.id) && !(제외 && 제외.has(r.id)) && rows.length < 한도) { 본.add(r.id); rows.push(r); }
  return rows;
}
function 본것적기(o) {
  const 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  const 본것 = 읽기(path.join(o.보관함, '본것.json')) || {};
  for (const a of [...(모음?.어워즈 || []), ...(모음?.리센트 || [])]) 본것[a.id] = { 처음: 본것[a.id]?.처음 || o.날짜, 마지막: o.날짜 };
  쓰기(path.join(o.보관함, '본것.json'), 본것);
}

/* ── 5. 주간 기준판(무료 · 0크레딧) ─────────────────────── */

/** 「전부」 회차가 끝나면 브랜드마다 주 1회 tools/디자인기준판.js 무료 판을 짓는다. Dreamina(유료 크레딧)는 여기서 부르지 않는다 */
const 주간기준판브랜드 = ['synkbrief', 'yuhobuilds'];
// design-ref는 사흘마다 돈다(Day 0 → 3 → 6 → 9). 간격을 7일로 두면 Day 6 회차가 「6일 전이라 아직」으로 건너뛰어
// 갱신이 Day 9로 밀린다(실제 9일 주기). 6일로 두면 Day 0 → 6 → 12로 정확히 주 1회 언저리에 갱신된다.
const 주간기준판간격일 = 6;
const 주간기준판락이름 = '.weekly-board.lock';
const 주간기준판락묵음ms = 10 * 60_000; // 10분 넘은 잠금은 죽은 실행이 남긴 것으로 보고 회수한다
const 잠깐 = (ms) => new Promise((r) => { setTimeout(r, ms); });
const 오류글 = (e) => (e && typeof e === 'object' && 'message' in e ? e.message : String(e ?? '알 수 없는 오류'));

/** promise가 ms 안에 끝나지 않으면 거절한다. 타이머는 프로세스를 붙잡지 않고(unref) 끝나면 치운다 */
async function 시간제한(promise, ms, 이름 = '작업') {
  let 타이머;
  const 넘김 = new Promise((_, reject) => {
    타이머 = setTimeout(() => reject(new Error(`${이름}이(가) ${ms}ms 안에 끝나지 않았다`)), ms);
    타이머.unref?.();
  });
  try { return await Promise.race([Promise.resolve(promise), 넘김]); } finally { clearTimeout(타이머); }
}

/**
 * 기준판/.weekly-board.lock 배타 잠금(원자 wx 만들기). 이미 있으면 간격ms마다 다시 보고, 10분 넘은 잠금은 회수한다.
 * 기다림ms 안에 못 얻으면 code=WEEKLY_BOARD_LOCKED로 던진다. 디자인기준판.js의 .board-<브랜드>-<날>.lock과 이름이 달라 겹치지 않는다.
 */
async function 주간락잡기(보관함, { 기다림ms = 60_000, 간격ms = 50, 묵음ms = 주간기준판락묵음ms } = {}) {
  const 칸 = path.join(보관함, '기준판');
  fs.mkdirSync(칸, { recursive: true });
  const 락 = path.join(칸, 주간기준판락이름);
  const 끝 = Date.now() + 기다림ms;
  for (;;) {
    try {
      const fd = fs.openSync(락, 'wx');
      try { fs.writeSync(fd, JSON.stringify({ pid: process.pid, 때: new Date().toISOString() })); } finally { fs.closeSync(fd); }
      let 풀림 = false;
      return () => { if (풀림) return; 풀림 = true; try { fs.rmSync(락, { force: true }); } catch { /* 이미 없음 */ } };
    } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(락).mtimeMs > 묵음ms) { fs.rmSync(락, { force: true }); continue; } } catch { continue; }
      if (Date.now() >= 끝) throw Object.assign(new Error(`주간 기준판 잠금을 ${기다림ms}ms 안에 얻지 못했다(다른 실행이 짓는 중)`), { code: 'WEEKLY_BOARD_LOCKED' });
      await 잠깐(간격ms);
    }
  }
}
const 날차이 = (뒤, 앞) => (Date.parse(`${뒤}T00:00:00Z`) - Date.parse(`${앞}T00:00:00Z`)) / 86400e3;

/** 보관함/기준판/<날> 중 기준일까지에서 기준판_<브랜드>_<날>.json과 .jpg가 다 있는 가장 새 날. 없으면 null */
function 최근기준판날(보관함, 브랜드, 기준일) {
  const 뿌리 = path.join(보관함, '기준판');
  let 날들 = [];
  try { 날들 = fs.readdirSync(뿌리).filter((n) => 날꼴.test(n) && n <= 기준일).sort().reverse(); } catch { return null; }
  for (const 날 of 날들) {
    const 앞 = path.join(뿌리, 날, `기준판_${브랜드}_${날}`);
    if (fs.existsSync(`${앞}.json`) && fs.existsSync(`${앞}.jpg`)) return 날;
  }
  return null;
}
function 주간기준판필요하나(보관함, 브랜드, 기준일, 간격일 = 주간기준판간격일) {
  const 최근날 = 최근기준판날(보관함, 브랜드, 기준일);
  return 최근날 === null || 날차이(기준일, 최근날) >= 간격일;
}
/**
 * 딸린.기준판만들기: 시험용 주입. 딸린.기준판시간한도ms: 브랜드 하나의 짓기 시간 한도(기본 120초).
 * 딸린.기준판락기다림ms: 잠금 기다림 한도(기본 브랜드 수 × 시간 한도 + 5초).
 * 기준판/.weekly-board.lock을 잡은 뒤 그 안에서 필요 여부를 다시 보므로, 겹친 두 번째 실행은 앞 실행이 지은 판을 보고 건너뛴다.
 * 브랜드 하나가 실패 · 시간 초과해도 다른 브랜드와 수집 끝 코드는 그대로이고, 잠금을 못 얻어도 결과만 남기고 던지지 않는다.
 */
async function 주간기준판갱신(o, rows, 딸린 = {}) {
  if (o.기준판함 === false) return { 상태: '끔', 생성: [], 건너뜀: [] };
  if (!Array.isArray(rows) || rows.length === 0) return { 상태: '참고없음', 생성: [], 건너뜀: [] };
  const 만들기 = 딸린.기준판만들기 || ((옵션) => require('../디자인기준판.js').buildBoard(옵션));
  const 시간한도ms = Number.isFinite(딸린.기준판시간한도ms) ? 딸린.기준판시간한도ms : 120_000;
  const 기다림ms = Number.isFinite(딸린.기준판락기다림ms) ? 딸린.기준판락기다림ms : 시간한도ms * 주간기준판브랜드.length + 5_000;
  const 생성 = [], 건너뜀 = [], 실패 = [];
  let 풀기;
  try {
    풀기 = await 주간락잡기(o.보관함, { 기다림ms });
  } catch (e) {
    const msg = 오류글(e);
    console.log(`주간 기준판: 잠금을 얻지 못해 이번에는 건너뜀 — ${글(msg, 160)}`);
    return e?.code === 'WEEKLY_BOARD_LOCKED'
      ? { 상태: '건너뜀', 생성, 건너뜀, 실패, 까닭: 글(msg, 200) }
      : { 상태: '실패', 생성, 건너뜀, 실패: [{ 브랜드: '*', 까닭: 글(msg, 200) }] };
  }
  try {
    for (const 브랜드 of 주간기준판브랜드) {
      try {
        // 잠금 안에서 다시 본다: 기다리는 사이 다른 실행이 이미 지었으면 중복으로 짓지 않는다
        if (!주간기준판필요하나(o.보관함, 브랜드, o.날짜)) { 건너뜀.push({ 브랜드, 최근날: 최근기준판날(o.보관함, 브랜드, o.날짜) }); continue; }
        await 시간제한(만들기({ brand: 브랜드, archiveDir: o.보관함, date: o.날짜, mode: 'free', creditsUsed: 0 }), 시간한도ms, `${브랜드} 기준판 짓기`);
        생성.push({ 브랜드, 날: o.날짜 });
        console.log(`주간 기준판: ${브랜드} ${o.날짜} 무료 판을 지었다(크레딧 0)`);
      } catch (e) {
        const msg = 오류글(e);
        실패.push({ 브랜드, 까닭: 글(msg, 200) });
        console.log(`주간 기준판: ${브랜드} 못 지음 — ${글(msg, 160)}`);
      }
    }
  } finally { 풀기(); }
  return { 상태: 생성.length ? '생성' : 실패.length ? '실패' : '최신', 생성, 건너뜀, 실패 };
}

/* ── 판.json 쓰기: .판상태.sqlite 한 행이 진실, 판.json은 그 사본(Fable 5.2 설계 검토 · GPT r3 GA1 · GA5 · GA7 · GA9) ──
 * 날 폴더의 .판상태.sqlite에 board_state 한 행(id = 1)만 둔다. body는 판.json에 쓸 글 그대로, hash는 그 SHA-256이다.
 * 키 (run_ms, accepted, hash)를 사전순으로 비교해 새 키가 엄격히 클 때만 행을 바꾼다(전순서 · GA5). 회차가 늦으면 수락 여부와 상관없이 이긴다.
 * 판.json 내보내기는 기록과 다른 잠금 구간에서, 지금 커밋된 행을 다시 읽어 맞춘다. 비교에서 진 회차도 맞추기를 하므로
 * 앞 회차가 기록 뒤 내보내기에서 EPERM · 크래시로 멈췄어도 다음 회차가 판.json을 최신 행으로 고친다(GA1 · GA7 · GA9). */
const 판상태파일 = '.판상태.sqlite';
const 해시 = (값) => crypto.createHash('sha256').update(값, typeof 값 === 'string' ? 'utf8' : undefined).digest('hex');
/** 두 키 { run_ms, accepted, hash }를 사전순으로 비교한다(순수 함수) */
function 키비교(a, b) {
  if (a.run_ms !== b.run_ms) return a.run_ms - b.run_ms;
  if (a.accepted !== b.accepted) return a.accepted - b.accepted;
  if (a.hash !== b.hash) return a.hash < b.hash ? -1 : 1;
  return 0;
}
/** 임시 파일에 쓰고 fs.renameSync로 바꿔 끼운다. 실패하면 임시 파일을 치우고 던진다 */
const 원자쓰기문자 = (파일, 글) => {
  const 임시 = `${파일}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    fs.writeFileSync(임시, 글);
    fs.renameSync(임시, 파일);
  } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없음 */ } throw e; }
};
const 판상태표 = `CREATE TABLE IF NOT EXISTS board_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  run_at TEXT NOT NULL,
  run_ms INTEGER NOT NULL,
  accepted INTEGER NOT NULL,
  hash TEXT NOT NULL,
  body TEXT NOT NULL,
  session_id TEXT
)`;
/** 옛 .판상태.sqlite(session_id 칸 없음)에 칸을 더한다(r5 GA4). 잠금 안에서 부른다 */
function 판상태표맞추기(db) {
  db.exec(판상태표);
  if (!db.prepare('PRAGMA table_info(board_state)').all().some((c) => c.name === 'session_id')) db.exec('ALTER TABLE board_state ADD COLUMN session_id TEXT');
}
const 미올림파일 = '판.미올림.json';
/** 행이 없는 옛 폴더: 디스크의 판.json(파일일 때만)을 씨앗 행으로 넣는다. 옛 .판메타.json이 있으면 그 회차시각 · 수락됨, 없으면 파일 수정 시각 · 미수락 */
function 씨앗심기(db, 폴더, 판파일) {
  let 통계;
  try { 통계 = fs.statSync(판파일); } catch (e) { if (e?.code === 'ENOENT') return; throw e; }
  if (!통계.isFile()) return;
  const body = fs.readFileSync(판파일, 'utf8');
  const 메타 = 읽기(path.join(폴더, '.판메타.json'));
  const 메타Ms = typeof 메타?.회차시각 === 'string' ? Date.parse(메타.회차시각) : NaN;
  const run_ms = Math.trunc(Number.isFinite(메타Ms) ? 메타Ms : 통계.mtimeMs);
  db.prepare('INSERT INTO board_state (id, run_at, run_ms, accepted, hash, body) VALUES (1, ?, ?, ?, ?, ?)')
    .run(new Date(run_ms).toISOString(), run_ms, Number.isFinite(메타Ms) && 메타?.수락됨 === true ? 1 : 0, 해시(body), body);
}
/**
 * 판상태 잠금(.판상태.sqlite의 BEGIN IMMEDIATE)을 비차단으로 잡는다(GPT r4 GA2 · r5 GA4). 연결 내내 busy_timeout = 0이고
 * BEGIN IMMEDIATE → 동기 일(db) → COMMIT을 모두 기다리지 않고 한 번에 시도한다. 어느 쪽이든 바쁘면(SQLITE_BUSY) ROLLBACK하고 연결을 닫은 뒤
 * 15ms를 비동기로 기다렸다가 세션 확인부터 다시 한다. 그래서 잠금 · COMMIT을 기다리는 사이 세션이 허용세션ID에서 바뀌거나 로그아웃되면
 * 잠금을 얻기 전에 멈추고 아무것도 쓰지 않는다.
 * 잠금 불변식은 잠금안에서와 같다: OS 파일 잠금(프로세스가 죽으면 커널이 회수), 저널 기본(DELETE), 잠금 안의 일은 동기 · await 없음.
 * 일(db, 확인세션) → 값. 확인세션은 이번 시도 직전에 본 세션(로그아웃이면 null). 세션은 허용세션ID가 있거나 늘확인일 때만 보고,
 * 보지 않았으면 확인세션은 undefined다.
 * → { 잠금얻음: true, 값 } 또는 { 잠금얻음: false, 세션바뀜: true }. 기다림ms 안에 못 얻으면 code=ELOCKED로 던진다.
 */
async function 세션지키며잠금안에서(db파일, { 허용세션ID = null, 세션확인 = null, 늘확인 = false, 기다림ms = 5000 } = {}, 일) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(db파일), { recursive: true });
  const 시작 = Date.now();
  for (;;) {
    let 확인세션;
    if (typeof 세션확인 === 'function' && (허용세션ID !== null || 늘확인)) {
      확인세션 = (await 세션확인()) || null;
      if (허용세션ID !== null && 확인세션 !== 허용세션ID) return { 잠금얻음: false, 세션바뀜: true };
    }
    const db = new DatabaseSync(db파일);
    try {
      db.exec('PRAGMA busy_timeout = 0');
      db.exec('BEGIN IMMEDIATE');
      try {
        const 값 = 일(db, 확인세션);
        if (값 && typeof 값.then === 'function') throw new Error('잠금 안의 일은 동기여야 한다');
        db.exec('COMMIT');
        return { 잠금얻음: true, 값 };
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* 닫을 때 되돌려진다 */ }
        throw e;
      }
    } catch (e) {
      if (e?.errcode !== 5) throw e;
    } finally {
      db.close();
    }
    if (Date.now() - 시작 >= 기다림ms) throw Object.assign(new Error(`잠금을 잡지 못했다: ${db파일}`), { code: 'ELOCKED' });
    await 잠깐(15);
  }
}
/**
 * 날 폴더의 판.json을 쓴다. 두 단계다.
 *  1. 기록(세션 지키는 잠금 한 번): 잠금 · COMMIT을 기다리는 동안 시도마다 솔리오 세션을 다시 보고, 바뀌었으면 DB도 파일도 건드리지 않는다(GA2 · r4 GA2 · r5 GA4).
 *     새 키가 커밋된 행보다 엄격히 클 때만 행을 바꾼다. 단 업로드 실패 길(실패경로)은 그날 행이 이미 있으면(서버 수락판이든
 *     --올리지않음 로컬판이든, 앞 실패판이든) 그 행을 덮지 않고 수락판있음 · 기존판있음으로 물러난다(r4 GA1 · GA5 · r5 GA3 · GA6).
 *     물러난 실패 회차의 판은 같은 날 폴더 판.미올림.json에 따로 남긴다(2단계 잠금 안, 세션이 그대로일 때만. 못 써도 경고만).
 *     행에는 기록한 세션(session_id)도 적는다.
 *  2. 맞추기(세션 지키는 잠금 한 번): 기다리는 사이 세션이 바뀌면 판.json을 쓰지 않고 세션바뀜으로 멈춘다. 잠금을 얻으면 커밋된 행을 다시 읽어,
 *     세션확인이 있고 행의 session_id가 지금 본 세션과 다르면(옛 세션 A의 행을 B · 로그아웃 상태에서 내보내려 하면) 내보내지 않고 세션바뀜으로 멈춘다.
 *     그 밖에는 판.json의 SHA-256이 다르거나 없으면 행의 body로 바꿔 끼운다. 진 회차도 이 단계를 한다.
 *     내보내기가 실패(EPERM 등)해도 기록은 이미 커밋돼 있으므로 던지지 않고 내보냄 false로 알린다.
 * → { 썼음(행을 바꿨나), 내보냄(판.json이 커밋된 행과 같나), 까닭: null · 세션바뀜 · 더새판있음 · 수락판있음 · 기존판있음 · 내보내기오류, 오류?, 미올림오류? }
 */
async function 판파일쓰기(폴더, rows, { 회차시각, 수락됨 = false, 실패경로 = false, 허용세션ID = null, 세션확인 = null } = {}) {
  const 판파일 = path.join(폴더, '판.json'), db파일 = path.join(폴더, 판상태파일);
  const body = JSON.stringify(rows, null, 1);
  const 회차Ms = typeof 회차시각 === 'string' ? Date.parse(회차시각) : NaN;
  const 새키 = { run_ms: Math.trunc(Number.isFinite(회차Ms) ? 회차Ms : Date.now()), accepted: 수락됨 ? 1 : 0, hash: 해시(body) };
  const run_at = Number.isFinite(회차Ms) ? 회차시각 : new Date(새키.run_ms).toISOString();
  const 지킴 = { 허용세션ID, 세션확인 };
  const 기록 = await 세션지키며잠금안에서(db파일, 지킴, (db) => {
    판상태표맞추기(db);
    let 행 = db.prepare('SELECT run_ms, accepted, hash FROM board_state WHERE id = 1').get();
    if (!행) { 씨앗심기(db, 폴더, 판파일); 행 = db.prepare('SELECT run_ms, accepted, hash FROM board_state WHERE id = 1').get(); }
    if (행 && 키비교(새키, { run_ms: Number(행.run_ms), accepted: Number(행.accepted), hash: 행.hash }) <= 0) return '더새판있음';
    // 업로드가 실패한 회차의 판은 그날 이미 있는 행(수락판 · --올리지않음 로컬판 · 앞 실패판)을 덮지 않는다(r4 GA1 · GA5 · r5 GA3 · GA6).
    // 명시적 로컬 실행(--올리지않음, 실패경로 아님)은 그대로 이긴다(r3 GA5)
    if (행 && 실패경로 === true) return Number(행.accepted) === 1 ? '수락판있음' : '기존판있음';
    db.prepare('INSERT OR REPLACE INTO board_state (id, run_at, run_ms, accepted, hash, body, session_id) VALUES (1, ?, ?, ?, ?, ?, ?)')
      .run(run_at, 새키.run_ms, 새키.accepted, 새키.hash, body, 허용세션ID || null);
    return null;
  });
  if (!기록.잠금얻음) return { 썼음: false, 내보냄: false, 까닭: '세션바뀜' };
  const 기록됨 = 기록.값 === null;
  const 미올림남김 = 기록.값 === '수락판있음' || 기록.값 === '기존판있음';
  let 미올림오류 = null, 미올림씀 = false;
  let 맞춤;
  try {
    // 허용세션ID가 없는(로그아웃) 회차는 평소 세션을 보지 않는다. 행에 세션이 적혀 있으면 지금 세션을 보고 다시 맞춘다(한 번만)
    for (let 늘확인 = false; ; 늘확인 = true) {
      맞춤 = await 세션지키며잠금안에서(db파일, { ...지킴, 늘확인 }, (db, 확인세션) => {
        const 행 = db.prepare('SELECT hash, body, session_id FROM board_state WHERE id = 1').get();
        const 행세션 = 행 ? (행.session_id ?? null) : null;
        if (typeof 세션확인 === 'function' && 행세션 !== null && 확인세션 === undefined) return '세션확인필요';
        // 이번 회차의 세션은 방금 다시 봤다(바뀌었으면 여기 오지 않는다). 실패판 초안은 행 · 판.json과 따로 남긴다
        if (미올림남김 && !미올림씀) {
          미올림씀 = true;
          try { 원자쓰기문자(path.join(폴더, 미올림파일), body); }
          catch (e) { 미올림오류 = `${e?.code || ''} ${오류글(e)}`.trim(); }
        }
        if (!행) return null;
        if (typeof 세션확인 === 'function' && 행세션 !== null && 행세션 !== 확인세션) return '세션바뀜';
        let 디스크해시 = null;
        try { 디스크해시 = 해시(fs.readFileSync(판파일)); } catch (e) { if (!['ENOENT', 'EISDIR'].includes(e?.code)) throw e; }
        if (디스크해시 !== 행.hash) 원자쓰기문자(판파일, 행.body);
        return null;
      });
      if (!(맞춤.잠금얻음 && 맞춤.값 === '세션확인필요') || 늘확인) break;
    }
  } catch (e) {
    return { 썼음: 기록됨, 내보냄: false, 까닭: '내보내기오류', 오류: `${e?.code || ''} ${오류글(e)}`.trim(), ...(미올림오류 ? { 미올림오류 } : {}) };
  }
  if (!맞춤.잠금얻음 || 맞춤.값 === '세션바뀜' || 맞춤.값 === '세션확인필요') return { 썼음: 기록됨, 내보냄: false, 까닭: '세션바뀜' };
  return { 썼음: 기록됨, 내보냄: true, 까닭: 기록.값, ...(미올림오류 ? { 미올림오류 } : {}) };
}

/** 딸린: 부르기 · 엔드포인트 · userData · 설정env · 기준판만들기 · generatedAt(회차 시각, 시험과 데스크톱 연동용) */
async function main(argv, 딸린 = {}) {
  const o = 인자(argv);
  const 환경 = 딸린.설정env || process.env;
  const 찾기 = { 엔드포인트: 딸린.엔드포인트, userData: 딸린.userData };
  const 요약 = { 때: new Date().toISOString(), 날짜: o.날짜 };
  // 이 회차의 시각. 올리기 generatedAt과 판.json 회차 비교에 같은 값을 쓴다(GA1 · GA6)
  const 회차시각 = typeof 딸린.generatedAt === 'string' && 딸린.generatedAt ? 딸린.generatedAt : new Date().toISOString();
  let 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  if (['전부', '모으기'].includes(o.명령) && !모음) 모음 = await 모으기(o);
  if (o.명령 === '모으기') { console.log(JSON.stringify({ ...요약, 결과: 모음.어워즈.length + 모음.리센트.length ? '받음' : '못 모음', 어워즈: 모음.어워즈.length, 리센트: 모음.리센트.length })); return 0; }
  if (!모음) throw new Error(`모음이 없다 — 먼저 모으기: ${날폴더(o)}`);
  if (['전부', '재기'].includes(o.명령)) await 재기(o);
  let 이번답들;
  if (['전부', '읽기'].includes(o.명령) && o.조사함) {
    이번답들 = await 읽기단계(o, { ...(딸린.부르기 ? { 부르기: 딸린.부르기 } : {}), ...(딸린.엔드포인트 !== undefined ? { 엔드포인트: 딸린.엔드포인트 } : {}),
      ...(딸린.userData !== undefined ? { userData: 딸린.userData } : {}), ...(딸린.설정env !== undefined ? { 설정env: 딸린.설정env } : {}) });
  }
  if (o.명령 === '전부') 본것적기(o);
  // 판에 실을 디스크 답: SYNK_DESIGN_REVIEWERS를 적었으면 그 조사관만, 솔리오 출처 답은 지금 세션 것만(WFCLI-R10 P0-1)
  const 허용조사관 = String(환경.SYNK_DESIGN_REVIEWERS || '').trim() ? 조사관고르기(환경) : undefined;
  // 판.json을 쓰기 바로 앞에서 지금 세션을 다시 본다. 읽기단계가 돌려준 메모리 답도 이 세션 것만 싣는다(WFCLI-R11 P0-1)
  let 허용세션ID = await 수집모델.현재세션({ ...찾기, env: 환경 });
  const 판짓기 = (세션, 제외) => 디자인판(o.보관함, { 오늘: o.날짜, 답들: 이번답들 && 세션거른답들(이번답들, 세션), 허용조사관, 허용세션ID: 세션, 제외 });
  let rows = 판짓기(허용세션ID);
  // 30일치 파일을 읽어 판을 짓는 사이 세션이 바뀌었을 수 있다. 판.json 쓰기 · 올리기 바로 앞에서 한 번 더 보고,
  // 바뀌었으면 새 세션 기준으로 다시 짓는다. 두 번 다시 지어도 계속 바뀌면 솔리오 답을 모두 뺀다(WFCLI-R12 P0-2)
  for (let 번 = 0; ; 번 += 1) {
    const 지금 = (await 수집모델.워크플로우읽기({ ...찾기, env: 환경 }))?.sessionId || null;
    if (지금 === 허용세션ID) break;
    console.log('디자인 판: 판을 짓는 사이 솔리오 세션이 바뀌어 지금 세션 기준으로 다시 짓는다');
    if (번 >= 2) { 허용세션ID = null; rows = 판짓기(null); break; }
    허용세션ID = 지금;
    rows = 판짓기(지금);
  }
  const 세션확인 = async () => (await 수집모델.워크플로우읽기({ ...찾기, env: 환경 }))?.sessionId || null;
  let 세션바뀜 = false, 판결과 = null;
  // 판.json 쓰기는 부산물이다. 잠금 · EPERM 등으로 못 써도 경고만 남기고 업로드 결과와 끝 코드를 지킨다(GA4).
  // 결과 { 썼음, 내보냄, 까닭 }은 판결과에 남겨 기준판 · 요약이 본다(GA5)
  const 판남기기 = async (수락됨, 기준세션ID = 허용세션ID, { 실패경로 = false } = {}) => {
    const 못씀 = (까닭) => console.warn(`디자인 참고: 판.json을 보관함에 적지 못했다${수락됨 ? '(서버 결과는 그대로)' : ''} — ${글(까닭, 160)}`);
    try {
      판결과 = await 판파일쓰기(날폴더(o), rows, { 회차시각, 수락됨, 실패경로, 허용세션ID: 기준세션ID, 세션확인 });
      if (판결과.까닭 === '세션바뀜') { 세션바뀜 = true; console.log('디자인 판: 저장 직전 솔리오 세션이 바뀌어 판.json을 덮지 않았다'); }
      else if (판결과.내보냄 === false) 못씀(판결과.오류 || 판결과.까닭);
      else if (판결과.까닭 === '더새판있음') console.log('디자인 판: 더 새 회차의 판이 있어 판.json을 그 판으로 맞췄다');
      else if (판결과.까닭 === '수락판있음') console.log('디자인 판: 올리지 못한 판이라 같은 날 서버가 받은 판.json을 덮지 않고 판.미올림.json에 따로 남겼다');
      else if (판결과.까닭 === '기존판있음') console.log('디자인 판: 올리지 못한 판이라 같은 날 판.json을 덮지 않고 판.미올림.json에 따로 남겼다');
      if (판결과.미올림오류) console.warn(`디자인 판: 판.미올림.json을 적지 못했다 — ${글(판결과.미올림오류, 160)}`);
    } catch (e) {
      못씀(오류글(e));
      판결과 = { 썼음: false, 내보냄: false, 까닭: '오류' };
    }
    return 판결과;
  };
  let 올림 = '안 함';
  if (['전부', '올리기'].includes(o.명령) && o.올림) {
    // 올리기 직전에 워크스페이스의 삭제 · 안 씀 제외 목록을 선조회해 걸러 올린다. 번호가 그사이 바뀌면(409) 최초 generatedAt 그대로 다시 거른다(설계 9절)
    // 판을 다시 지을 때마다(선조회 뒤 · 409 재시도마다) 지금 솔리오 세션을 다시 본다. 처음 잡은 세션에서 바뀌었거나 로그아웃됐으면
    // 옛 세션의 조사 답을 싣지 않고 지금 세션 기준으로 짓는다(GPT 6.2 SOL MAX GI1)
    let 올림세션ID = 허용세션ID;
    const 올릴판짓기 = async (제외) => {
      const 지금 = (await 수집모델.워크플로우읽기({ ...찾기, env: 환경 }))?.sessionId || null;
      if (지금 !== 올림세션ID) {
        console.log('디자인 판: 올리는 사이 솔리오 세션이 바뀌어 옛 세션의 답을 빼고 지금 세션 기준으로 다시 짓는다');
        올림세션ID = 지금;
      }
      return 판짓기(올림세션ID, 제외);
    };
    let 답;
    try {
      답 = await 올.디자인올리기(올릴판짓기, { 보관함: o.보관함, generatedAt: 회차시각 });
      올림 = 답.stored ? (답.changed ? '바뀜' : '같음') : '앞 판이 더 새것';
    } catch (e) { 올림 = `못 올림 — ${글(오류글(e), 160)}`; }
    // 올리지 못했으면 지은 판(허용세션ID로 지은 rows)을 보관함에 남긴다. 단 서버가 받은 판 · 더 새 회차의 판은 덮지 않고, 세션이 바뀌었어도 쓰지 않는다(GA1 · GA2).
    // 그날 판(수락판 · 로컬판)이 이미 있으면 더 늦은 회차의 실패판도 덮지 않고 판.미올림.json에 따로 남긴다(실패경로 · r4 GA1 · GA5 · r5 GA3 · GA6)
    if (!답) await 판남기기(false, 허용세션ID, { 실패경로: true });
    else {
      // 판.json은 서버가 이 판을 받았을 때(stored === true)만 올린 판으로 맞춘다. stored:false면 더 새 회차 B가 이미 저장된 것이라
      // 늦게 끝난 A가 B의 판.json을 덮지 않는다(GI2). 줄 id만이 아니라 내용(take.how 등) 변화도 본다(GI3).
      // 받은 판이어도 더 새 회차의 받은 판은 덮지 않고(GA6), 그사이 솔리오 세션이 바뀌었으면 쓰지 않는다(GA2).
      if (답.stored === true) {
        if (Array.isArray(답.rows) && JSON.stringify(답.rows) !== JSON.stringify(rows)) rows = 답.rows;
        await 판남기기(true, 올림세션ID, { 실패경로: false });
      }
      // 받은 판단은 디자인올리기가 POST 성공 응답의 목록과 함께 잠금 한 번으로 이미 적었다(GA3 · GA8). 여기서 따로 적지 않는다
    }
  } else await 판남기기(false, 허용세션ID, { 실패경로: false });
  // 기준판은 판.json 쓰기 · 워크스페이스 올리기가 끝난 뒤에 짓는다. 느리거나 멈춰도 수집 결과는 이미 나가 있다.
  let 기준판;
  // 저장 직전 세션이 바뀌었으면 옛 세션의 조사 답으로 공유 보관함의 기준판을 짓지 않는다(GA2).
  // 판.json을 최신 판으로 내보내지 못했으면(내보냄 false) 옛 판.json으로 기준판을 짓지 않는다(GA5)
  if (o.명령 === '전부' && 세션바뀜) 기준판 = { 상태: '건너뜀', 생성: [], 건너뜀: [{ 브랜드: '*', 까닭: '세션바뀜' }], 실패: [] };
  else if (o.명령 === '전부' && 판결과?.내보냄 === false) 기준판 = { 상태: '건너뜀', 생성: [], 건너뜀: [{ 브랜드: '*', 까닭: '판미갱신' }], 실패: [] };
  else if (o.명령 === '전부') {
    try { 기준판 = await 주간기준판갱신(o, rows, 딸린); }
    catch (e) { 기준판 = { 상태: '실패', 생성: [], 건너뜀: [], 실패: [{ 브랜드: '*', 까닭: 글(오류글(e), 200) }] }; }
  }
  const 새것 = 모음.어워즈.length + 모음.리센트.length;
  const 기준판요약 = 기준판 ? { 기준판: { 상태: 기준판.상태, 생성수: 기준판.생성.length, 건너뜀수: 기준판.건너뜀.length, 실패수: (기준판.실패 || []).length } } : {};
  console.log(JSON.stringify({ ...요약, 결과: 새것 || rows.length ? '받음' : '못 모음', 새것, 판: rows.length, 올림, ...기준판요약, 판쓰기: 판결과 ? (판결과.까닭 || '씀') : '안 함' }));
  return 새것 || rows.length ? 0 : 3;
}

if (require.main === module) {
  try { require('../현장주입.js').도구안내({ 단계: ['수집', '디자인참고'], 도구: ['디자인참고.js'], 최대: 3, 머리말: '디자인 참고 수집 주의', argv: process.argv.slice(2) }); } catch {}
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글(e.message, 200) })); process.exitCode = 2; });
}
module.exports = { main, 판파일쓰기, 세션지키며잠금안에서, 키비교, 판상태파일, 읽기단계, 재기, 브라우저옵션, 조사관고르기, 인자, 오늘의사이트, 리센트줄, 모으기, 사실칸, 지시문, 답고르기, 하루줄들, 디자인판, 본것적기, 기본보관함, 세션메타, 세션거른답들, 최근기준판날, 주간기준판필요하나, 주간기준판갱신, 주간기준판브랜드, 주간기준판간격일, 주간락잡기 };
