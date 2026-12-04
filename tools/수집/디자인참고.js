#!/usr/bin/env node
'use strict';
/**
 * 디자인 참고 고정 수집 — 사흘마다 새 사이트를 모아 재고, SOL MAX와 카본이 「볼 때」와 「가져올 것」을 쓴 뒤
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
 *   3. 읽기: SOL MAX와 카본(tools/수집/모델.js)이 실측 값과 태그만 보고 사이트마다 「볼 때(어떤 화면을 지을 때)」와 「가져올 것」을 쓴다.
 *      숫자는 실측 값만 쓴다. 조사관이 말한 숫자는 싣지 않는다.
 *   4. 올리기: 지난 30일 판을 새것부터 한 판으로 올린다(tools/수집/워크스페이스올리기.js와 같은 길). 서버가 아직 없거나 막히면 올리지 않고 끝난다.
 *
 *   node tools/수집/디자인참고.js 전부 [--날짜 YYYY-MM-DD] [--보관함 <폴더>] [--조사안함] [--올리지않음] [--시간분 20]
 *   node tools/수집/디자인참고.js 모으기 | 재기 | 읽기 | 올리기 [같은 공통 인자]
 *
 * 결과(git 밖): <보관함>/<날짜>/모음.json · 실측.json · shots/*.jpg · 답_<조사관>.json · 판.json, <보관함>/본것.json.
 * 끝줄에 요약 JSON 한 줄(tools/수집/돌리기.js가 읽는 꼴). 끝 코드: 0 받음 · 2 오류 · 3 모으지 못함.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 조사 = require('./오픈소스조사.js');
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
  const o = { 명령: argv[0] || '전부', 보관함: 기본보관함, 날짜: 서울날(), 조사함: true, 올림: true, 시간분: 20 };
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--보관함') o.보관함 = path.resolve(argv[++i]);
    else if (a === '--날짜') o.날짜 = argv[++i];
    else if (a === '--조사안함') o.조사함 = false;
    else if (a === '--올리지않음') o.올림 = false;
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

/** 읽기 단계가 부를 조사관. SYNK_DESIGN_REVIEWERS(쉼표, none이면 아무도 안 부름)가 없으면 SOL · 카본 둘 다. */
function 조사관고르기(env = process.env) {
  const 값 = String(env.SYNK_DESIGN_REVIEWERS || '').trim();
  if (!값) return ['sol', 'carbon'];
  const 줄 = [...new Set(값.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean))];
  if (줄.length === 1 && 줄[0] === 'none') return [];
  const 모름 = 줄.filter((x) => !['sol', 'carbon'].includes(x));
  if (모름.length || !줄.length) throw new Error('SYNK_DESIGN_REVIEWERS는 sol · carbon(쉼표) 또는 none');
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

async function 읽기단계(o, { 부르기 = 조사.부르기 } = {}) {
  const 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  const 실측 = new Map((읽기(path.join(날폴더(o), '실측.json')) || []).map((m) => [m.id, m]));
  const 재료 = [...모음.어워즈, ...모음.리센트].map((a) => ({ id: a.id, 이름: a.이름, 주소: a.주소, 사실: 사실칸(a, 실측.get(a.id)).map((f) => `${f.label}: ${f.value}`) }));
  const ids = new Set(재료.map((x) => x.id));
  const 답들 = {};
  if (!재료.length) return 답들;
  await Promise.all(조사관고르기().map(async (누가) => {
    const 파일 = path.join(날폴더(o), `답_${누가}.json`);
    const 앞 = 읽기(파일);
    if (앞?.결과 === '받음') { 답들[누가] = 앞.고른답; return; }
    const r = await 부르기(누가, 지시문(재료), o.시간분 * 60_000);
    const 고른답 = r.답글 ? 답고르기(조사.JSON꺼내기(r.답글), ids) : null;
    쓰기(파일, 고른답 ? { 결과: '받음', 고른답, 초: r.초 } : { 결과: r.막힘 ? '못 부름' : '꼴 아님', 까닭: r.까닭 || '답이 정한 JSON 꼴이 아니다', 초: r.초 });
    if (고른답) 답들[누가] = 고른답;
    console.log(`${조사.조사관들[누가].이름}: ${고른답 ? `${Object.keys(고른답).length}곳` : `못 받음 — ${r.까닭 || '꼴 아님'}`}`);
  }));
  return 답들;
}

/* ── 4. 판과 올리기 ──────────────────────────────────────── */

const 이름 = { sol: 'SOL', carbon: '카본' };
/** 하루치 줄들 */
function 하루줄들(보관함, 날, 본것) {
  const 모음 = 읽기(path.join(보관함, 날, '모음.json'));
  if (!모음) return [];
  const 실측 = new Map((읽기(path.join(보관함, 날, '실측.json')) || []).map((m) => [m.id, m]));
  const 답들 = Object.fromEntries(['sol', 'carbon'].map((k) => [k, 읽기(path.join(보관함, 날, `답_${k}.json`))?.고른답 || null]));
  return [...(모음.어워즈 || []), ...(모음.리센트 || [])].map((a) => {
    const 의견 = ['sol', 'carbon'].map((k) => (답들[k]?.[a.id] ? { 누가: k, ...답들[k][a.id] } : null)).filter(Boolean);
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
/** 지난 30일 판(새것부터, 같은 id는 새 회차 것) */
function 디자인판(보관함, { 오늘 = 서울날(), 일수 = 30, 한도 = 200 } = {}) {
  const 끝 = Date.parse(오늘) - 일수 * 86400e3;
  let 날들 = [];
  try { 날들 = fs.readdirSync(보관함).filter((n) => 날꼴.test(n) && n <= 오늘 && Date.parse(n) >= 끝).sort().reverse(); } catch { /* 없음 */ }
  const 본것 = 읽기(path.join(보관함, '본것.json')) || {};
  const rows = [], 본 = new Set();
  for (const 날 of 날들) for (const r of 하루줄들(보관함, 날, 본것)) if (!본.has(r.id) && rows.length < 한도) { 본.add(r.id); rows.push(r); }
  return rows;
}
function 본것적기(o) {
  const 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  const 본것 = 읽기(path.join(o.보관함, '본것.json')) || {};
  for (const a of [...(모음?.어워즈 || []), ...(모음?.리센트 || [])]) 본것[a.id] = { 처음: 본것[a.id]?.처음 || o.날짜, 마지막: o.날짜 };
  쓰기(path.join(o.보관함, '본것.json'), 본것);
}

async function main(argv) {
  const o = 인자(argv);
  const 요약 = { 때: new Date().toISOString(), 날짜: o.날짜 };
  let 모음 = 읽기(path.join(날폴더(o), '모음.json'));
  if (['전부', '모으기'].includes(o.명령) && !모음) 모음 = await 모으기(o);
  if (o.명령 === '모으기') { console.log(JSON.stringify({ ...요약, 결과: 모음.어워즈.length + 모음.리센트.length ? '받음' : '못 모음', 어워즈: 모음.어워즈.length, 리센트: 모음.리센트.length })); return 0; }
  if (!모음) throw new Error(`모음이 없다 — 먼저 모으기: ${날폴더(o)}`);
  if (['전부', '재기'].includes(o.명령)) await 재기(o);
  if (['전부', '읽기'].includes(o.명령) && o.조사함) await 읽기단계(o);
  if (o.명령 === '전부') 본것적기(o);
  const rows = 디자인판(o.보관함, { 오늘: o.날짜 });
  쓰기(path.join(날폴더(o), '판.json'), rows);
  let 올림 = '안 함';
  if (['전부', '올리기'].includes(o.명령) && o.올림) {
    try { const 답 = await 올.올리기('design', rows); 올.판단쓰기(o.보관함, 'design', 답.decisions); 올림 = 답.stored ? (답.changed ? '바뀜' : '같음') : '앞 판이 더 새것'; }
    catch (e) { 올림 = `못 올림 — ${글(e.message, 160)}`; }
  }
  const 새것 = 모음.어워즈.length + 모음.리센트.length;
  console.log(JSON.stringify({ ...요약, 결과: 새것 || rows.length ? '받음' : '못 모음', 새것, 판: rows.length, 올림 }));
  return 새것 || rows.length ? 0 : 3;
}

if (require.main === module) {
  try { require('../현장주입.js').도구안내({ 단계: ['수집', '디자인참고'], 도구: ['디자인참고.js'], 최대: 3, 머리말: '디자인 참고 수집 주의', argv: process.argv.slice(2) }); } catch {}
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글(e.message, 200) })); process.exitCode = 2; });
}
module.exports = { 브라우저옵션, 조사관고르기, 인자, 오늘의사이트, 리센트줄, 모으기, 사실칸, 지시문, 답고르기, 하루줄들, 디자인판, 본것적기, 기본보관함 };
