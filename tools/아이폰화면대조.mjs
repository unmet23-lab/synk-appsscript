#!/usr/bin/env node
/* 아이폰 화면 대조 — 손님 화면을 아이폰 브라우저와 같은 계열의 엔진(WebKit)과 크롬으로 함께 열어, 아이폰 쪽에서만 생기는 줄바꿈과 넘침을 찾는다(2026-12-25).
 *
 *   node tools/아이폰화면대조.mjs [<주소>…] [--폭 360,390] [--캡처폴더 <폴더>] [--한도 <초>] [--json]
 *
 *   주소를 주지 않으면 파는 화면 여덟 곳(기본화면)을 차례로 본다. 로컬 시범 서버 주소(http://127.0.0.1:…)도 된다.
 *   결함: 아이폰에서만 옆으로 밀림 · 아이폰에서만 화면 밖으로 나간 글 · 아이폰에서만 낱말 가운데가 갈림 · 여는 따옴표나 낫표가 줄 끝에 홀로 남음.
 *   참고: 아이폰에서 줄 수가 더 많은 글.
 *   끝 코드: 0 결함 없음 · 1 결함 있음 · 2 인자나 브라우저 오류(124 한도 넘김).
 *
 * 왜: 검수에 쓰는 앞뒤 사진은 크롬으로만 찍고 폭만 휴대폰 크기로 줄인다. 두 엔진이 줄을 나누는 자리가 달라 아이폰에서만 보이는 흠은 손님이 먼저 봤다
 *   (현장노트 시험_화면확인 「사파리 엔진은 word-break:keep-all이어도 …」).
 * 믿을 수 없는 것: 윈도우용 시험판 WebKit은 가변 글꼴의 굵기를 못 그려 굵은 글이 가늘고 좁게 나온다. 그래서 줄이 더 적은 것은 적지 않는다.
 *   굵은 글의 실제 폭, WebGL 그림, 카카오톡 안 화면은 진짜 아이폰에서 본다.
 * 방문 집계와 분석 주소는 막고 연다. 아무것도 누르지 않는다.
 * 판정(대조)은 브라우저 없이 시험한다: tests/아이폰화면대조.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export const 기본화면 = Object.freeze([
  'https://synk.im/', 'https://synk.im/studio/', 'https://synk.im/studio/fit/', 'https://workspace.synk.im/pulse-app/?start=request',
  'https://synk.im/ai/', 'https://synk.im/ai/book/', 'https://synk.im/shift/solio/', 'https://synk.im/reserve/',
]);
const 막는주소 = /docs\.google\.com\/forms|script\.google\.com|clarity\.ms|google-analytics\.com|googletagmanager\.com|connect\.facebook\.net|facebook\.com\/tr/;
const 여는부호 = /[「『“‘(\[〈《]/;
const 넘침허용 = 1, 글허용 = 2;

export class 인자오류 extends Error {}

export function 인자(argv) {
  const o = { 주소: [], 폭: [360, 390], 캡처폴더: null, 한도: 420, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[++i]; if (v == null || v === '') throw new 인자오류(`${a}에 값이 없다`); return v; };
    if (a === '--폭') {
      o.폭 = 값().split(',').map((s) => Number(s.trim()));
      if (o.폭.some((w) => !Number.isInteger(w) || w < 280 || w > 1400)) throw new 인자오류('--폭은 280~1400 사이 정수(쉼표로 여럿)');
    } else if (a === '--캡처폴더') o.캡처폴더 = 값();
    else if (a === '--한도') { o.한도 = Number(값()); if (!(o.한도 > 0 && o.한도 <= 1200)) throw new 인자오류('--한도는 1~1200초'); }
    else if (a === '--json') o.json = true;
    else if (/^https?:\/\//.test(a)) o.주소.push(a);
    else throw new 인자오류(`모르는 인자: ${a}`);
  }
  if (!o.주소.length) o.주소 = [...기본화면];
  return o;
}

/* 화면 하나에서 글 덩어리마다 줄을 잰다(브라우저 안에서 돈다). 줄마다 [글, 왼쪽, 오른쪽]을 준다. */
/* c8 ignore start */
export function 화면재기() {
  const 폭 = (window.visualViewport && window.visualViewport.width) || document.documentElement.clientWidth;
  const 숨음 = (el) => { const s = getComputedStyle(el); return s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0; };
  const 덩어리 = new Map();
  const 길 = (el) => { const p = []; for (let e = el; e && e !== document.body && p.length < 24; e = e.parentElement) p.unshift(e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}:${[...e.parentElement.children].indexOf(e)}`); return p.join('>'); };
  const 걷기 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = 걷기.nextNode(); n; n = 걷기.nextNode()) {
    let el = n.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION'].includes(el.tagName)) continue;
    while (el.parentElement && getComputedStyle(el).display.startsWith('inline') && getComputedStyle(el).display === 'inline') el = el.parentElement;
    // 빈칸뿐인 마디는 새 덩어리를 만들지 않되, 이미 있는 덩어리에는 넣는다. 빼면 조각 사이의 빈칸을 놓쳐 멀쩡한 줄바꿈을 갈림으로 센다
    if (!덩어리.has(el)) { if (!/\S/.test(n.data)) continue; 덩어리.set(el, []); }
    덩어리.get(el).push(n);
  }
  const 결과 = [];
  for (const [el, 글들] of 덩어리) {
    const 상자 = el.getBoundingClientRect();
    if (상자.width < 2 || 상자.height < 2 || 상자.right < 0) continue;
    let 가림 = false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (숨음(e)) { 가림 = true; break; }
      const s = getComputedStyle(e);
      if (s.position === 'fixed' && e.getBoundingClientRect().left >= 폭) 가림 = true;
    }
    if (가림) continue;
    const 줄 = [];
    let 지금 = null, 앞 = '';
    for (const n of 글들) {
      const r = document.createRange();
      for (let i = 0; i < n.data.length && i < 600; i += 1) {
        const c = n.data[i];
        r.setStart(n, i); r.setEnd(n, i + 1);
        const b = r.getClientRects()[0];
        if (!b || (b.width === 0 && /\s/.test(c))) { 앞 = c; continue; }
        const 가운데 = b.top + b.height / 2;
        if (!지금 || Math.abs(가운데 - 지금.y) > Math.max(6, b.height * 0.6)) { 지금 = { y: 가운데, 글: '', 왼: b.left, 오: b.right, 갈림: Boolean(지금) && /\S/.test(앞) && /\S/.test(c) }; 줄.push(지금); }
        지금.글 += c; 앞 = c;
        if (/\S/.test(c)) { 지금.왼 = Math.min(지금.왼, b.left); 지금.오 = Math.max(지금.오, b.right); }
      }
    }
    if (줄.length) 결과.push({ 길: 길(el), 줄: 줄.map((z) => [z.글.trim(), Math.round(z.왼), Math.round(z.오), z.갈림]) });
  }
  return { 폭: Math.round(폭), 문서폭: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), 밀림: getComputedStyle(document.documentElement).overflowX, 덩어리: 결과 };
}
/* c8 ignore stop */

const 한줄 = (d) => d.줄.map((z) => z[0]).join(' ').replace(/\s+/g, ' ').trim();
const 짧게 = (s, n = 70) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** 두 엔진에서 잰 값을 견줘 아이폰 쪽에서만 생긴 흠을 낸다. → [{ 종류, 등급: '결함' | '참고', 글, 줄 }] */
export function 대조(크롬, 아이폰) {
  const 걸림 = [];
  const 밀림 = (m) => m.문서폭 - m.폭 > 넘침허용 && !/hidden|clip/.test(m.밀림 || '');
  if (밀림(아이폰) && !밀림(크롬)) 걸림.push({ 종류: '옆으로 밀림', 등급: '결함', 글: `화면 ${아이폰.폭}px에 문서가 ${아이폰.문서폭}px`, 줄: [] });
  const 앞쪽 = new Map(크롬.덩어리.map((d) => [`${d.길}|${한줄(d).replace(/\s/g, '')}`, d]));
  for (const d of 아이폰.덩어리) {
    const 짝 = 앞쪽.get(`${d.길}|${한줄(d).replace(/\s/g, '')}`);
    const 줄 = d.줄.map((z) => z[0]);
    const 홀로 = (x) => x.줄.slice(0, -1).filter((z) => 여는부호.test(z[0].slice(-1))).length;
    if (홀로(d) > (짝 ? 홀로(짝) : 0)) 걸림.push({ 종류: '여는 부호가 줄 끝에 홀로', 등급: '결함', 글: 짧게(한줄(d)), 줄 });
    if (!짝) continue;
    // 부모가 넘침을 가려도 크롬에서 안에 있던 글이 아이폰에서만 나가면 흠이다(옆으로 넘겨 보는 칸은 크롬에서도 나가 있다)
    const 밖 = (x, 폭) => x.줄.some((z) => z[2] > 폭 + 글허용);
    if (밖(d, 아이폰.폭) && !밖(짝, 크롬.폭)) 걸림.push({ 종류: '화면 밖으로 나간 글', 등급: '결함', 글: 짧게(한줄(d)), 줄 });
    const 갈림 = (x) => x.줄.filter((z) => z[3]).length;
    if (갈림(d) > 갈림(짝)) 걸림.push({ 종류: '낱말 가운데가 갈림', 등급: '결함', 글: 짧게(한줄(d)), 줄 });
    else if (d.줄.length > 짝.줄.length) 걸림.push({ 종류: '줄이 더 많음', 등급: '참고', 글: 짧게(한줄(d)), 줄 });
  }
  return 걸림;
}

/* c8 ignore start */
async function 열어재기(브라우저, 주소, 폭, 사진) {
  const ctx = await 브라우저.newContext({ viewport: { width: 폭, height: 780 }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
    await page.addInitScript(() => { navigator.sendBeacon = () => true; }); // 화면을 떠날 때 보내는 방문 신호는 route로 막히지 않는다
    await page.route(막는주소, (r) => r.abort());
    // 영상이 많은 화면은 다 받기까지 오래 걸린다. 문서가 읽힌 뒤 20초까지만 더 기다리고 글을 잰다.
    await page.goto(주소, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {});
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 6000))]).then(() => true));
    // 내려가며 나타나는 글까지 펼친 뒤 맨 위로 돌아온다
    await page.evaluate(async () => { const h = Math.min(document.documentElement.scrollHeight, 30000); for (let y = 0; y < h; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(500);
    if (사진) await page.screenshot({ path: 사진, fullPage: true }).catch(() => page.screenshot({ path: 사진 }));
    return await page.evaluate(화면재기);
  } finally { await ctx.close().catch(() => {}); }
}

async function main() {
  const { chromium, webkit } = require('playwright');
  const { 닫기 } = require('./lib/화면시험.cjs');
  const o = 옵션;
  if (o.캡처폴더) fs.mkdirSync(o.캡처폴더, { recursive: true });
  const [크롬, 아이폰] = await Promise.all([chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch()), webkit.launch()]);
  const 판 = [];
  try {
    for (const 주소 of o.주소) for (const 폭 of o.폭) {
      const 이름 = `${주소.replace(/^https?:\/\//, '').replace(/[^\w가-힣]+/g, '_').replace(/^_+|_+$/g, '')}_${폭}`;
      const 사진 = (엔진) => (o.캡처폴더 ? path.join(o.캡처폴더, `${이름}_${엔진}.png`) : null);
      try {
        const [a, b] = await Promise.all([열어재기(크롬, 주소, 폭, 사진('크롬')), 열어재기(아이폰, 주소, 폭, 사진('아이폰'))]);
        판.push({ 주소, 폭, 덩어리: [a.덩어리.length, b.덩어리.length], 걸림: 대조(a, b) });
      } catch (e) { 판.push({ 주소, 폭, 오류: String(e?.message || e).split('\n')[0].slice(0, 200), 걸림: [] }); }
      const p = 판.at(-1), 결함 = p.걸림.filter((x) => x.등급 === '결함');
      if (!o.json) {
        console.log(`${p.오류 ? '못 봄' : 결함.length ? '결함 ' + 결함.length : '깨끗함'}  ${폭}px  ${주소}${p.오류 ? '  ' + p.오류 : `  (글 덩어리 ${p.덩어리.join('/')}, 줄이 더 많은 글 ${p.걸림.length - 결함.length})`}`);
        for (const x of p.걸림) console.log(`    ${x.등급} · ${x.종류}: ${x.글}${x.줄.length > 1 ? '\n        ' + x.줄.map((z) => 짧게(z, 60)).join(' / ') : ''}`);
      }
    }
  } finally { await 닫기(크롬); await 닫기(아이폰); }
  if (o.json) console.log(JSON.stringify(판, null, 1));
  process.exitCode = 판.some((p) => p.오류) ? 2 : 판.some((p) => p.걸림.some((x) => x.등급 === '결함')) ? 1 : 0;
}

let 옵션;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { 옵션 = 인자(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  const { 화면시험 } = require('./lib/화면시험.cjs');
  화면시험({ 초: 옵션.한도 }, main);
}
/* c8 ignore stop */
