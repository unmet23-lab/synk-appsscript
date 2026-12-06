#!/usr/bin/env node
/**
 * 야간QA — 공개 화면 전수와 헬스 엔드포인트를 읽기만 하며 돌려 보고, 한 장의 영수증(JSON)으로 남긴다(2026-12-07).
 * 자동화 서버(synk-auto-1)의 nightly-qa 단위가 매일 03:30 KST에 돌리고, PC 받기가 qa/를 %LOCALAPPDATA%\synk\nightly-qa\로 가져오며,
 * 아침 점검은 tools/lib/야간QA점검.js로 그 영수증만 읽는다(문제가 있을 때만 말한다).
 *
 *   node tools/야간QA.mjs [--대상 <이름,이름…|전부>] [--출력 <파일.json>] [--json] [--빠르게] [--느림실패] [--시간 <초>] [--cdn도메인 <host>]
 *
 *   화면(각 PC 1440×900 · 모바일 390×844): 체험 5종(체험스모크 시나리오 그대로) + 진입 화면 6종(본문과 누를 곳이 있나)
 *     잡는 것은 체험스모크와 같다 — 런타임 오류 · 필수 자원 4xx/5xx · 흐름 단절 · 넘침. 여기에 navigation 성능(ttfbMs · domContentLoadedMs · loadMs)을 잰다.
 *     ttfbMs > 3000 또는 loadMs > 10000이면 「느림」 경고(기본은 경고만, --느림실패면 실패로 센다 — 밤 네트워크가 잠깐 튀는 거짓 장애를 줄인다).
 *   엔드포인트(GET, 10초): workspace-health · edge-gateway는 HTTP 200 + ok: true여야 한다.
 *     cdn-probe는 cdn 도메인(기본 cdn.synk.im)이 DNS에 없으면 실패가 아니라 skipped: 'DNS_NOT_READY'로 남긴다.
 *   공개 화면에는 ?nocount=1을 붙이고 POST · PUT · PATCH · DELETE는 브라우저 밖으로 내보내지 않는다(체험스모크 규칙).
 *   --빠르게: 모바일 한 뷰포트만, 엔드포인트 한도 5초. --출력은 같은 폴더의 .tmp.<pid>에 다 쓴 뒤 이름을 바꾼다.
 *   끝 코드: 0 결함 없음 · 1 결함 있음(시간 한도 포함) · 2 쓰는 법 · 브라우저를 못 띄움.
 */
import dns from 'node:dns/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  대상주소 as 체험주소, 뷰포트들, 시험주소, 주소정리, 읽기메서드, 콘솔오류무해, 필수자원, 넘침판정, 브라우저열기, 시나리오 as 체험시나리오,
} from './체험스모크.mjs';

const require = createRequire(import.meta.url);

export const 스키마 = 'synk-nightly-qa/v1';
export const 진입주소 = Object.freeze({
  home: 'https://synk.im/',
  korean: 'https://synk.im/korean/',
  studio: 'https://synk.im/studio/',
  'path-workday': 'https://synk.im/path/workday/',
  'path-interview': 'https://synk.im/path/interview/film/rehearsal.html',
  'path-interview-study': 'https://synk.im/path/interview/study/',
});
export const 화면주소 = Object.freeze({ ...체험주소, ...진입주소 });
export const 엔드포인트주소 = Object.freeze({
  'workspace-health': 'https://workspace.synk.im/api/health',
  'edge-gateway': 'https://synk-edge-gateway-m7mjzenl4q-du.a.run.app/health',
});
export const 기본CDN = 'cdn.synk.im';
export const 느림기준 = Object.freeze({ ttfbMs: 3000, loadMs: 10000 });
export const 기본한도초 = 600;
const 단계한도ms = 8000;
const 쓰는법 = '쓰는 법: node tools/야간QA.mjs [--대상 <이름,이름…|전부>] [--출력 <파일.json>] [--json] [--빠르게] [--느림실패] [--시간 <초>] [--cdn도메인 <host>]';

class 쓰는법오류 extends Error {}

/** 인자를 읽는다(순수). 돌려줌: { 화면: [이름…], 엔드포인트: [이름…], cdn: host|null, 뷰포트, 출력, json, 빠르게, 느림실패, 한도초, 엔드포인트한도ms } */
export function 인자읽기(argv) {
  const o = { 대상: '전부', 출력: null, json: false, 빠르게: false, 느림실패: false, 한도초: 기본한도초, cdn도메인: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[i + 1]; i += 1; if (v === undefined || v === '' || String(v).startsWith('--')) throw new 쓰는법오류(`${a} 뒤에 값을 준다\n${쓰는법}`); return String(v); };
    if (a === '--대상') o.대상 = 값();
    else if (a === '--출력') o.출력 = 값();
    else if (a === '--json') o.json = true;
    else if (a === '--빠르게') o.빠르게 = true;
    else if (a === '--느림실패') o.느림실패 = true;
    else if (a === '--시간') { const n = Number(값()); if (!Number.isFinite(n) || n <= 0 || n > 3600) throw new 쓰는법오류('--시간은 1~3600초'); o.한도초 = n; }
    else if (a === '--cdn도메인') {
      const h = 값().toLowerCase();
      if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(h)) throw new 쓰는법오류(`--cdn도메인은 호스트 이름 하나: ${h}`);
      o.cdn도메인 = h;
    } else throw new 쓰는법오류(`모르는 인자: ${a}\n${쓰는법}`);
  }
  const 모든이름 = [...Object.keys(화면주소), ...Object.keys(엔드포인트주소), 'cdn-probe'];
  const 고른 = o.대상 === '전부' ? 모든이름 : [...new Set(o.대상.split(',').map((x) => x.trim()).filter(Boolean))];
  if (!고른.length) throw new 쓰는법오류('--대상이 비었다');
  for (const n of 고른) if (!모든이름.includes(n)) throw new 쓰는법오류(`--대상은 ${모든이름.join(', ')} · 전부 가운데에서: ${n}`);
  return {
    화면: 고른.filter((n) => Object.hasOwn(화면주소, n)),
    엔드포인트: 고른.filter((n) => Object.hasOwn(엔드포인트주소, n)),
    cdn: 고른.includes('cdn-probe') ? (o.cdn도메인 || 기본CDN) : null,
    뷰포트: o.빠르게 ? ['mobile'] : ['desktop', 'mobile'],
    출력: o.출력, json: o.json, 빠르게: o.빠르게, 느림실패: o.느림실패, 한도초: o.한도초,
    엔드포인트한도ms: o.빠르게 ? 5000 : 10000,
  };
}

/* ── 순수 판정 ─────────────────────────────────────────────────────── */

const 숫자 = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.round(Number(v)) : null);

/** navigation 항목(또는 그 꼴) → { ttfbMs, domContentLoadedMs, loadMs }. 못 잰 값은 null. */
export function 성능정리(n) {
  if (!n || typeof n !== 'object') return { ttfbMs: null, domContentLoadedMs: null, loadMs: null };
  const 시작 = Number(n.startTime) || 0;
  const 뺌 = (v) => { const x = 숫자(v); return x === null || x <= 0 ? null : Math.max(0, x - 시작); };
  return { ttfbMs: 뺌(n.responseStart), domContentLoadedMs: 뺌(n.domContentLoadedEventEnd), loadMs: 뺌(n.loadEventEnd) };
}

/** 느림 까닭 글, 아니면 null(순수). */
export function 느림판정(성능, 기준 = 느림기준) {
  const 까닭 = [];
  if (Number.isFinite(성능?.ttfbMs) && 성능.ttfbMs > 기준.ttfbMs) 까닭.push(`첫 바이트 ${성능.ttfbMs}ms > ${기준.ttfbMs}ms`);
  if (Number.isFinite(성능?.loadMs) && 성능.loadMs > 기준.loadMs) 까닭.push(`로드 ${성능.loadMs}ms > ${기준.loadMs}ms`);
  return 까닭.length ? 까닭.join(' · ') : null;
}

/** 헬스 응답 판정(순수): HTTP 200이고 JSON 본문의 ok가 true여야 통과 → 실패 까닭 글, 통과면 null. */
export function 헬스판정({ status, body }) {
  if (status !== 200) return `HTTP ${status}`;
  let v;
  try { v = typeof body === 'string' ? JSON.parse(body) : body; } catch { return '본문이 JSON이 아니다'; }
  if (!v || typeof v !== 'object' || v.ok !== true) return 'ok: true가 아니다';
  return null;
}

/** 오류 글을 한 줄로, 주소는 origin+pathname만 남긴다. */
const 한줄 = (e, n = 200) => String(e?.message || e || '').split('\n')[0].replace(/https?:\/\/[^\s"'<>]+/g, (m) => 주소정리(m) || '[주소]').slice(0, n);

/**
 * 영수증 요약(순수). 화면 · 엔드포인트 결과 → { summary, failures }. 느림실패면 느린 화면도 실패로 센다.
 * 화면 결과: { target, viewport, ok, defects: [{종류, 단계?, 글}], slow: 글|null }, 엔드포인트: { target, ok, skipped?, error?, slow? }
 */
export function 요약만들기(endpoints, pages, { 느림실패 = false } = {}) {
  const failures = [];
  let passed = 0, skipped = 0, slowCount = 0;
  for (const e of endpoints) {
    if (e.slow) slowCount += 1;
    if (e.skipped) { skipped += 1; continue; }
    const 실패 = !e.ok || (느림실패 && e.slow);
    if (실패) failures.push({ kind: 'endpoint', target: e.target, reason: e.ok ? `느림: ${e.slow}` : (e.error || '실패') });
    else passed += 1;
  }
  for (const p of pages) {
    if (p.slow) slowCount += 1;
    const 결함 = Array.isArray(p.defects) ? p.defects : [];
    const 실패 = 결함.length > 0 || (느림실패 && p.slow);
    if (실패) failures.push({ kind: 'page', target: p.target, viewport: p.viewport, reason: 결함.length ? 결함.map((d) => `[${d.종류}]${d.단계 ? ` ${d.단계}:` : ''} ${d.글}`).join(' / ').slice(0, 400) : `느림: ${p.slow}` });
    else passed += 1;
  }
  const total = endpoints.length + pages.length;
  return { summary: { total, passed, failed: failures.length, slowCount, skipped }, failures };
}

/** 파일을 같은 폴더의 .tmp.<pid>에 다 쓴 뒤 이름 바꾸기로 바꾼다. */
export function 원자쓰기JSON(file, value) {
  const 끝 = path.resolve(file);
  fs.mkdirSync(path.dirname(끝), { recursive: true });
  const tmp = `${끝}.tmp.${process.pid}`;
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o640 });
    fs.renameSync(tmp, 끝);
  } finally { fs.rmSync(tmp, { force: true }); }
  return 끝;
}

/* ── 엔드포인트 ────────────────────────────────────────────────────── */

/** 헬스 엔드포인트 하나를 GET으로 본다. 덧: { fetch } */
export async function 엔드포인트보기(이름, 주소, { fetch: f = globalThis.fetch, 한도ms = 10000 } = {}) {
  const 시작 = Date.now();
  const r = { target: 이름, url: 주소정리(주소), ok: false, status: null, ms: null, error: null, slow: null };
  try {
    const res = await f(주소, { method: 'GET', redirect: 'follow', headers: { accept: 'application/json', 'user-agent': 'synk-nightly-qa/1' }, signal: AbortSignal.timeout(한도ms) });
    r.status = res.status;
    const body = await res.text();
    r.ms = Date.now() - 시작;
    r.error = 헬스판정({ status: res.status, body });
    r.ok = r.error === null;
  } catch (e) {
    r.ms = Date.now() - 시작;
    r.error = /abort|timeout/i.test(String(e?.name || e?.message)) ? `시간(${한도ms / 1000}초) 안에 답이 없다` : 한줄(e);
  }
  if (r.ms > 느림기준.ttfbMs) r.slow = `응답 ${r.ms}ms > ${느림기준.ttfbMs}ms`;
  return r;
}

/** CDN 탐침. DNS에 없으면 skipped: 'DNS_NOT_READY'. 있으면 루트에 GET해 5xx · 연결 실패만 실패로 본다. 덧: { lookup, fetch } */
export async function CDN보기(host, { lookup = dns.lookup, fetch: f = globalThis.fetch, 한도ms = 10000 } = {}) {
  const 주소 = `https://${host}/`;
  const r = { target: 'cdn-probe', url: 주소정리(주소), ok: false, status: null, ms: null, error: null, slow: null };
  try { await lookup(host); } catch (e) {
    if (['ENOTFOUND', 'EAI_AGAIN', 'ENODATA', 'EAI_NONAME'].includes(e?.code)) return { ...r, skipped: 'DNS_NOT_READY' };
    return { ...r, error: `DNS 오류 ${e?.code || 한줄(e, 80)}` };
  }
  const 시작 = Date.now();
  try {
    const res = await f(주소, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'synk-nightly-qa/1' }, signal: AbortSignal.timeout(한도ms) });
    await res.arrayBuffer();
    r.status = res.status; r.ms = Date.now() - 시작;
    r.ok = res.status < 500;
    if (!r.ok) r.error = `HTTP ${res.status}`;
  } catch (e) {
    r.ms = Date.now() - 시작;
    r.error = /abort|timeout/i.test(String(e?.name || e?.message)) ? `시간(${한도ms / 1000}초) 안에 답이 없다` : 한줄(e);
  }
  if (r.ms > 느림기준.ttfbMs) r.slow = `응답 ${r.ms}ms > ${느림기준.ttfbMs}ms`;
  return r;
}

/* ── 화면 ──────────────────────────────────────────────────────────── */

/** 진입 화면 시나리오: 본문 글과 누를 곳(링크 · 단추)이 있나만 본다. 누르지 않는다(외부 이동 · 양식 제출 없음). */
export const 진입시나리오 = async (page, 단계) => {
  await 단계('첫 화면', () => page.locator('body').waitFor());
  await 단계('본문', async () => {
    const n = await page.evaluate(() => (document.body?.innerText || '').trim().length);
    if (n < 20) throw new Error(`본문 글이 거의 없다(${n}자)`);
    if (!(await page.locator('a[href]:visible, button:visible').count())) throw new Error('누를 수 있는 링크나 단추가 없다');
  });
};

const 넘침재기 = (page) => page.evaluate(() => {
  const 보임 = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const 요소들 = [...document.querySelectorAll('button, a')].filter(보임).map((e) => {
    const s = getComputedStyle(e);
    return { 태그: e.tagName.toLowerCase(), 글: e.innerText || e.getAttribute('aria-label') || '', scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, overflowX: s.overflowX, overflow: s.overflow, textOverflow: s.textOverflow };
  });
  return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, 요소들 };
});

const 성능재기 = (page) => page.evaluate(() => {
  const n = performance.getEntriesByType('navigation')[0];
  return n ? { startTime: n.startTime, responseStart: n.responseStart, domContentLoadedEventEnd: n.domContentLoadedEventEnd, loadEventEnd: n.loadEventEnd } : null;
});

/** 화면 하나 · 뷰포트 하나(체험스모크 한번보기와 같은 감시 + 성능). */
export async function 화면보기(browser, { 대상, 뷰포트, 주소 }) {
  const 크기 = 뷰포트들[뷰포트];
  const 결과 = { target: 대상, viewport: 뷰포트, size: `${크기.width}x${크기.height}`, url: 주소정리(주소), ok: false, defects: [], notes: [], perf: 성능정리(null), slow: null, durationMs: null };
  const 시작 = Date.now();
  const context = await browser.newContext({ viewport: 크기, isMobile: 뷰포트 === 'mobile', hasTouch: 뷰포트 === 'mobile', deviceScaleFactor: 1,
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    if (Object.hasOwn(체험주소, 대상) && 대상 !== 'lab-idioms') {
      try { await context.grantPermissions(['clipboard-write'], { origin: new URL(주소).origin }); } catch { /* 거부는 무해로 가른다 */ }
    }
    const 막은요청 = new WeakSet();
    const 출처 = new URL(주소).origin;
    await context.route('**/*', (route) => {
      const q = route.request();
      if (!읽기메서드.includes(String(q.method()).toUpperCase())) {
        막은요청.add(q);
        결과.notes.push({ 종류: '차단', 까닭: '읽기 요청이 아님', 글: `${q.method()} ${주소정리(q.url())}` });
        return route.abort('blockedbyclient');
      }
      if (q.resourceType() === 'document' && new URL(q.url()).origin !== 출처) return route.fulfill({ status: 204, body: '' });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(단계한도ms);
    page.on('pageerror', (e) => 결과.defects.push({ 종류: '런타임', 글: `pageerror: ${한줄(e)}` }));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const 글 = m.text(); const 무해 = 콘솔오류무해(글);
      if (무해) 결과.notes.push({ 종류: '콘솔', 까닭: 무해, 글: 한줄(글) }); else 결과.defects.push({ 종류: '런타임', 글: `console.error: ${한줄(글)}` });
    });
    page.on('response', (r) => {
      if (r.status() < 400) return;
      const 종류 = r.request().resourceType(); const 줄 = `${r.status()} ${종류} ${주소정리(r.url())}`;
      if (필수자원(종류)) 결과.defects.push({ 종류: '네트워크', 글: 줄 }); else 결과.notes.push({ 종류: '네트워크', 까닭: '필수 아님', 글: 줄 });
    });
    page.on('requestfailed', (q) => {
      if (막은요청.has(q)) return;
      const 종류 = q.resourceType(); const why = q.failure()?.errorText || '';
      if (/ERR_ABORTED/.test(why)) return;
      const 줄 = `${why} ${종류} ${주소정리(q.url())}`;
      if (필수자원(종류)) 결과.defects.push({ 종류: '네트워크', 글: 줄 }); else 결과.notes.push({ 종류: '네트워크', 까닭: '필수 아님', 글: 줄 });
    });
    let 끊김 = false;
    const 단계 = async (이름, 할일) => {
      if (끊김) return;
      try { await 할일(); } catch (e) {
        끊김 = true;
        결과.defects.push({ 종류: '흐름', 단계: 이름, 글: /Timeout|timeout/.test(String(e?.message)) ? `시간(${단계한도ms / 1000}초) 안에 다음 상태가 안 나왔다` : 한줄(e) });
      }
    };
    await 단계('열기', () => page.goto(주소, { waitUntil: 'load', timeout: 단계한도ms * 2 }));
    if (!끊김) {
      try { 결과.perf = 성능정리(await 성능재기(page)); } catch { /* 성능을 못 재도 결함은 아니다 */ }
      결과.slow = 느림판정(결과.perf);
      const 넘침들 = [];
      const 넘침보기 = async (때) => {
        try { return 넘침판정(await 넘침재기(page)); } catch (e) {
          결과.defects.push({ 종류: '흐름', 단계: `넘침 측정(${때})`, 글: `넘침 측정을 끝내지 못했다: ${한줄(e, 160)}` });
          return [];
        }
      };
      넘침들.push(...await 넘침보기('처음'));
      const 시나 = Object.hasOwn(체험주소, 대상) ? 체험시나리오[대상] : 진입시나리오;
      await 시나(page, 단계, { 결함: 결과.defects, 확인: {}, 로컬: false });
      await page.waitForTimeout(150);
      넘침들.push(...await 넘침보기('끝'));
      for (const d of 넘침들) if (!결과.defects.some((x) => x.종류 === d.종류 && x.글 === d.글)) 결과.defects.push(d);
    }
  } finally {
    await Promise.race([context.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 10_000))]);
    결과.durationMs = Date.now() - 시작;
  }
  결과.ok = 결과.defects.length === 0;
  return 결과;
}

/** Playwright chromium. ESM import가 안 되면(서버: NODE_PATH=/opt/synk-auto/cli/node_modules) require로 찾는다. */
export async function chromium불러오기() {
  try { return (await import('playwright')).chromium; } catch { return require('playwright').chromium; }
}

/* ── 실행 ──────────────────────────────────────────────────────────── */

/**
 * 야간 QA 한 회차 → { 영수증, 끝코드 }. 덧(시험 주입): { fetch, lookup, chromium, 브라우저열기, 화면보기, 지금, 알리기 }
 * 전체 한도를 넘으면 지금까지의 결과에 시간 한도 실패를 더해 영수증을 낸다(브라우저는 닫는다).
 */
export async function 야간QA실행(o, 덧 = {}) {
  const 알리기 = 덧.알리기 || (() => {});
  const 지금 = 덧.지금 || (() => Date.now());
  const 시작 = 지금();
  const endpoints = [], pages = [], 더실패 = [];
  let browser = null, 시계, 시간초과됨 = false, 끝코드 = null;
  const 일 = (async () => {
    for (const 이름 of o.엔드포인트) {
      if (시간초과됨) return;
      endpoints.push(await 엔드포인트보기(이름, 엔드포인트주소[이름], { fetch: 덧.fetch, 한도ms: o.엔드포인트한도ms }));
      알리기(`${endpoints.at(-1).ok ? '✓' : '✗'} ${이름}${endpoints.at(-1).error ? ` — ${endpoints.at(-1).error}` : ''}`);
    }
    if (o.cdn && !시간초과됨) {
      endpoints.push(await CDN보기(o.cdn, { lookup: 덧.lookup, fetch: 덧.fetch, 한도ms: o.엔드포인트한도ms }));
      const c = endpoints.at(-1); 알리기(`${c.skipped ? '–' : c.ok ? '✓' : '✗'} cdn-probe${c.skipped ? ` (${c.skipped})` : c.error ? ` — ${c.error}` : ''}`);
    }
    if (!o.화면.length || 시간초과됨) return;
    let 열림;
    try {
      const chromium = 덧.chromium || await chromium불러오기();
      열림 = await (덧.브라우저열기 || 브라우저열기)(chromium);
    } catch (e) {
      더실패.push({ kind: 'browser', target: 'browser', reason: 한줄(e, 300) });
      끝코드 = 2;
      return;
    }
    if (시간초과됨) { await 열림.browser.close().catch(() => {}); return; }
    browser = 열림.browser; 알리기(`브라우저: ${열림.이름}`);
    const 보기 = 덧.화면보기 || 화면보기;
    for (const 대상 of o.화면) {
      for (const 뷰포트 of o.뷰포트) {
        if (시간초과됨) return;
        let r;
        try { r = await 보기(browser, { 대상, 뷰포트, 주소: 시험주소(화면주소[대상]) }); } catch (e) {
          r = { target: 대상, viewport: 뷰포트, url: 주소정리(화면주소[대상]), ok: false, defects: [{ 종류: '흐름', 단계: '화면 열기', 글: 한줄(e) }], notes: [], perf: 성능정리(null), slow: null };
        }
        pages.push(r);
        알리기(`${r.ok ? '✓' : '✗'} ${대상} · ${뷰포트}${r.slow ? ` (느림: ${r.slow})` : ''}${r.ok ? '' : ` — ${r.defects.map((d) => d.글).join(' / ').slice(0, 200)}`}`);
      }
    }
  })();
  const 한도 = new Promise((ok) => { 시계 = setTimeout(() => { 시간초과됨 = true; ok('한도'); }, o.한도초 * 1000); });
  try {
    const 끝 = await Promise.race([일.then(() => '끝'), 한도]);
    if (끝 === '한도') 더실패.push({ kind: 'timeout', target: 'nightly-qa', reason: `전체 시간 한도 ${o.한도초}초를 넘겨 남은 대상을 보지 못했다` });
  } finally {
    clearTimeout(시계);
    if (browser) await Promise.race([browser.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 10_000))]);
    일.catch(() => {});
  }
  const 요 = 요약만들기(endpoints, pages, { 느림실패: o.느림실패 });
  const failures = [...요.failures, ...더실패];
  const 영수증 = {
    schema: 스키마, ranAt: new Date(시작).toISOString(), durationMs: 지금() - 시작, host: os.hostname(),
    options: { 빠르게: o.빠르게, 느림실패: o.느림실패, 뷰포트: o.뷰포트, 한도초: o.한도초 },
    summary: { ...요.summary, failed: failures.length, targetFailed: 요.summary.failed, infraErrors: 더실패.length },
    endpoints, pages, failures,
  };
  return { 영수증, 끝코드: 끝코드 ?? (failures.length ? 1 : 0) };
}

export async function main(argv, 덧 = {}) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  const { 영수증, 끝코드 } = await 야간QA실행(o, { ...덧, 알리기: o.json ? () => {} : (m) => console.error(m) });
  if (o.출력) {
    try { 원자쓰기JSON(o.출력, 영수증); } catch (e) { console.error(`영수증을 쓰지 못했다: ${한줄(e)}`); return 2; }
  }
  if (o.json) console.log(JSON.stringify(영수증, null, 2));
  else {
    const s = 영수증.summary;
    const 끝 = `느림 ${s.slowCount} · 건너뜀 ${s.skipped}${o.출력 ? ` → ${o.출력}` : ''}`;
    if (s.infraErrors > 0) console.log(`야간 QA: 대상 ${s.total}건 중 통과 ${s.passed} · 대상 실패 ${s.targetFailed} · 실행 오류 ${s.infraErrors} · ${끝}`);
    else console.log(`야간 QA: ${s.total}건 중 통과 ${s.passed} · 실패 ${s.failed} · ${끝}`);
    for (const f of 영수증.failures) console.log(`  ✗ ${f.target}${f.viewport ? ` · ${f.viewport}` : ''}: ${f.reason}`);
  }
  return 끝코드;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { 화면시험 } = require('./lib/화면시험.cjs');
  const 한도 = (() => { try { return 인자읽기(process.argv.slice(2)).한도초; } catch { return 기본한도초; } })();
  // 바깥 한도는 안쪽보다 길게 — 안쪽이 먼저 브라우저를 닫고 영수증을 쓴다.
  화면시험({ 초: 한도 + 60 }, async () => { process.exitCode = await main(process.argv.slice(2)); });
}
