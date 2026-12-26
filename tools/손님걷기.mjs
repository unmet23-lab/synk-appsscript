#!/usr/bin/env node
/* 손님걷기: 내보낸 화면을 손님처럼 첫 화면부터 끝 화면까지 걸어 본다(2026-12-24).
 *
 *   node tools/손님걷기.mjs --바뀐쪽 <주소나 html 파일…>    내보낸 직후. 휴대폰과 넓은 화면 두 폭으로. 쪽과 언어 수에 따라 2분에서 10분 안에
 *   node tools/손님걷기.mjs --전부 [--시간 <초>]             새벽. 여섯 폭과 세 언어. 시간이 모자라면 다음 회차가 오래 안 걸은 곳부터 잇는다
 *   node tools/손님걷기.mjs --지금                            지금 깨져 있는 것 모두
 *   그 길만 보려면 --길 <이름 조각>, 그 폭만 보려면 --폭 <390,820>을 붙인다. --출력 <파일>은 자동화 서버의 영수증이다.
 *
 * 걸을 길은 손님길.json에 있고, 화면 안에서 재는 눈은 lib/손님눈.mjs다. 목록에 없어도 사이트맵에 실린 쪽은 새벽마다 두 폭으로 첫 화면과 누르기를 본다. 움직임은 켠 채로 본다.
 * 주문, 문의, 가입은 보내지 않는다. 양식과 쓰기 요청(POST 같은 것)은 모두 브라우저에서 붙잡아 성공 꼴로 답하고 무엇을 붙잡았는지 적는다.
 * 화면이 스스로 부르는 GET은 자료 읽기와 가를 수 없어 그대로 나간다. GET 하나로 주문을 받는 화면은 길 목록에 넣지 않는다.
 * 화면 속 틀(iframe) 안은 그 주소가 사는지만 본다. WORLD 첫머리의 서울행 이야기와 사전예약의 미리 해 보기가 그렇다.
 * 새로 깨진 것은 한 번 더 걸어 같은 자리에서 또 나올 때만 흠으로 친다. 503이나 끊김은 세 번 다시 보고 흠과 따로 적는다.
 * 화면에는 새로 깨진 것과 풀린 것만 낸다. 기록과 캡처는 %LOCALAPPDATA%/synk/손님걷기/에 남는다.
 * 끝 코드: 0 새로 깨진 것 없음, 1 있음, 2 쓰는 법이나 브라우저 문제.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { 달라진점수, 대비재기, 심기, 안누를까닭 } from './lib/손님눈.mjs';
import { 브라우저열기, 시나리오, 시험주소, 정적서버, 콘솔오류무해 } from './체험스모크.mjs';

const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require('./lib/화면시험.cjs');
const { 숫자빼고, 흠이름 } = require('./lib/걷기흠.cjs');

export const 폭들 = {
  390: { 높이: 844, 손: true, 누름: 24 }, 1440: { 높이: 900, 누름: 24 },
  320: { 높이: 568, 손: true, 누름: 8 }, 820: { 높이: 1180, 손: true, 누름: 8 }, 1024: { 높이: 768, 누름: 8 }, 1366: { 높이: 650, 누름: 8 },
};
const 기본폭 = [390, 1440];
/** 마우스를 치워 둘 자리. 그냥 두면 어떤 브라우저는 왼쪽 위 모서리에 있는 것으로 쳐서, 같은 화면이 서버에 따라 마우스를 올린 모습으로 보인다. */
const 창밖 = { x: -1, y: -1 };
const 지역 = { ko: 'ko-KR', en: 'en-US', mn: 'mn-MN' };
const 측정곳 = /(^|\.)(clarity\.ms|google-analytics\.com|googletagmanager\.com|doubleclick\.net|facebook\.(com|net)|cloudflareinsights\.com)$/;
const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
const 둘레 = ({ x, y }) => ({ x: x - 30, y: y - 16, w: 60, h: 32 });
const 한줄 = (e) => String(e?.message || e).split('\n')[0].slice(0, 160);
/** 두 번 잰 흠이 같은 자리의 같은 것인가 */
const 같은자리 = (a, b) => a.종류 === b.종류 && a.글 === b.글 && Math.abs(a.칸.x - b.칸.x) < 4 && Math.abs(a.칸.y - b.칸.y) < 4;
/** 우리 시험 표시와 광고가 붙인 꼬리표만 다른 주소는 같은 쪽이다. */
const 쪽이름 = (주소) => {
  const u = new URL(주소);
  for (const k of [...u.searchParams.keys()]) if (/^(nocount|utm_\w+|fbclid|gclid|igsh(id)?)$/.test(k)) u.searchParams.delete(k);
  return u.href.replace(/^https?:\/\//, '');
};
export const 기록폴더 = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '손님걷기');

/* ── 걸을 곳 ── */

export const 길목록 = () => JSON.parse(fs.readFileSync(new URL('./손님길.json', import.meta.url), 'utf8'));

/** 길마다 언어와 폭을 곱한 칸들. 주소는 글 하나이거나, 단추로만 언어가 바뀌는 쪽은 [주소, 누를 단추]다. */
export function 칸들(길들, 고른폭들) {
  return 길들.flatMap((길) => Object.entries(길.주소).flatMap(([언어, 값]) => {
    const [주소, 언어단추 = null] = [값].flat();
    return 고른폭들.map((폭) => ({ 길, 언어, 주소, 언어단추, 폭, 이름: `${쪽이름(주소)}|${언어}|${폭}` }));
  }));
}

/** 파는 길의 두 폭은 날마다 걷는다. */
const 매일칸 = (k) => Boolean(k.길.사는길 && 기본폭.includes(k.폭));
/** 새벽의 차례: 날마다 걸을 칸을 먼저, 그 안에서는 가장 오래 안 간 칸부터. 시간이 모자라 끊겨도 다음 회차가 이어 간다. */
export const 차례 = (들, 간때 = {}) => [...들].sort((a, b) => 매일칸(b) - 매일칸(a) || (간때[a.이름] || '').localeCompare(간때[b.이름] || ''));

/* ── 보내기 막기 ── */

/**
 * 양식과, 읽기(GET)가 아닌 요청은 하나도 밖으로 내보내지 않는다. 붙잡은 것은 가로챔에 적는다.
 * 돌려주는 함수에 걸을 쪽과 그 첫 주소를 주면 그 쪽만 옮겨 다닌다. 그 쪽이 연 새 창은 아무것도 열지 못한다.
 */
export async function 보내기막기(context, 가로챔, 답들 = []) {
  const 까닭들 = new Map(), 연곳 = new Set(), 막은곳 = new Set(), 새창양식 = new Set();
  const 해시빼고 = (주소) => 주소.split('#')[0];
  let 걷는쪽 = null;
  const 양식곳 = (주소) => 주소.split(/[?#]/)[0]; // 주소에 담아 보내는 양식은 갈 곳의 ? 뒤를 적은 값으로 갈아 끼우니 그 앞만 견준다
  await context.exposeBinding('__새창양식', (_, 주소) => { 새창양식.add(양식곳(주소)); });
  /**
   * 주소에 담아 보내는 양식(GET)은 요청만 보면 링크와 같다. 그런 주소에는 늘 ?가 붙으니, ?가 붙은 쪽은 브라우저가 알려 주는 옮기는 까닭을 보고
   * 양식이 아닌 것만 연다. 까닭 없이 옮기는 것은 뒤로 가기와 새로 고침처럼 이미 연 쪽으로 갈 때뿐이고, 그 밖에 까닭을 모르는 것은 열지 않는다.
   */
  const 양식인가 = async (주소) => {
    for (let i = 0; i < 40; i += 1) {
      const 까닭 = 까닭들.get(주소);
      if (까닭) { 까닭들.delete(주소); return 까닭 === 'formSubmissionGet'; }
      if (연곳.has(주소)) return false;
      await 쉼(25);
    }
    return true;
  };
  await context.routeWebSocket(/.*/, (w) => { 가로챔.push(`WS ${쪽이름(w.url())}`); w.onMessage(() => {}); });
  const 답하기 = async (route) => {
    const q = route.request(), 주소 = 해시빼고(q.url());
    const u = new URL(주소);
    if (측정곳.test(u.hostname)) return route.fulfill({ status: 204, body: '' });
    let 틀 = null;
    try { 틀 = q.frame(); } catch { /* 새 창의 첫 요청에는 아직 틀이 없다 */ }
    const 새창 = 틀?.page() !== 걷는쪽;
    const 화면째 = q.isNavigationRequest() && (새창 || 틀 === 걷는쪽.mainFrame());
    const 머물기 = () => route.fulfill({ status: 204, body: '' }); // 204를 받은 브라우저는 있던 화면에 머문다
    // 화면째 보내는 양식은 머물게 해야 재는 사이에 화면이 바뀌지 않는다. 숨은 틀로 보내는 양식은 답 쪽이 열려야 끝 화면을 띄운다
    const 받은쪽 = (방법, { origin, pathname }) => {
      가로챔.push(`${방법} ${origin}${pathname}`);
      return 화면째 ? 머물기() : route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>접수</title><p>시험으로 붙잡은 요청입니다. 밖으로 보내지 않았습니다.' });
    };
    // 구글 양식은 GET으로도 접수된다
    if (['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !/\/formResponse/.test(u.pathname)) {
      const 알린양식 = q.isNavigationRequest() && 새창양식.delete(양식곳(주소));
      if (새창) return 알린양식 ? 받은쪽('GET', u) : 머물기();
      if (q.isNavigationRequest() && 주소.includes('?') && (await 양식인가(주소))) { 막은곳.add(주소); return 받은쪽('GET', u); }
      const 떠남 = 화면째 && 틀.url().startsWith('http') && u.origin !== new URL(틀.url()).origin;
      return 떠남 ? 머물기() : route.continue(); // 바깥 쪽으로 떠나지 않는다. 살아 있는지는 링크 점검이 본다
    }
    if (q.resourceType() === 'document') return 받은쪽(q.method(), u);
    가로챔.push(`${q.method()} ${u.origin}${u.pathname}`);
    const 답 = 답들.find((x) => new RegExp(x.주소).test(q.url()))?.답 ?? { ok: true };
    await 쉼(600); // 바로 답하면 두 번째 누름이 실제와 달리 끝 화면에 닿는다
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(답) });
  };
  await context.route('**/*', (route) => 답하기(route).catch(() => {})); // 그사이 쪽이 닫혔으면 답할 곳이 없다. 답하지 못한 요청은 붙잡힌 채 밖으로 나가지 않는다
  return async (page, 첫주소) => {
    걷는쪽 = page;
    연곳.add(해시빼고(new URL(첫주소).href));
    page.on('framenavigated', (틀) => { const 주소 = 해시빼고(틀.url()); if (!막은곳.has(주소)) 연곳.add(주소); });
    const 귀 = await context.newCDPSession(page);
    귀.on('Page.frameRequestedNavigation', (e) => { 까닭들.set(해시빼고(e.url), e.reason); });
    await 귀.send('Page.enable');
  };
}

/**
 * 창이 닫히거나 옮겨 갈 때 보내는 저장이나 기록(sendBeacon, keepalive)은 쪽에 건 보내기막기를 지나쳐 실제 서버에 닿는다.
 * 브라우저 바로 앞에서 읽기가 아닌 요청을 한 번 더 막는다.
 */
export async function 그물치기(browser) {
  const 그물 = await browser.newBrowserCDPSession();
  그물.on('Fetch.requestPaused', ({ requestId, request }) => {
    const 읽기 = /^(GET|HEAD|OPTIONS)$/.test(request.method);
    그물.send(읽기 ? 'Fetch.continueRequest' : 'Fetch.failRequest', { requestId, ...(!읽기 && { errorReason: 'BlockedByClient' }) }).catch(() => {});
  });
  await 그물.send('Fetch.enable', { patterns: ['Ping', 'Fetch', 'XHR', 'Document', 'Other'].map((resourceType) => ({ resourceType })) });
}

/* ── 한 칸 걷기 ── */

async function 열기(page, 주소) {
  for (let 번 = 1; ; 번 += 1) {
    let 까닭;
    try {
      const r = await page.goto(주소, { waitUntil: 'load', timeout: 30_000 });
      if (r.status() < 400) return { 열림: true };
      까닭 = `HTTP ${r.status()}`;
      if (r.status() < 500 && r.status() !== 429) return { 까닭 };
    } catch (e) { 까닭 = 한줄(e); }
    if (번 === 3) return { 까닭, 서버: true };
    await 쉼(번 * 4000);
  }
}

class 걸음 {
  constructor({ browser, 도우미, 칸, 답들, 폴더, 끝, 만 = null, 막힘 }) {
    Object.assign(this, { browser, 도우미, 칸, 답들, 폴더, 끝, 만, 막힘, 규격: 폭들[칸.폭], 보낸수: new Map(), 올려본꼴: new Map() });
    this.결과 = { 이름: 칸.이름, 길: 칸.길.이름, 흠: [], 서버: [], 가로챔: [], 링크: [], 누름: 0, 덜봄: [], 느림: false };
  }

  눈(이름, ...값) { return this.page.evaluate(([n, v]) => window.__손님눈[n](...v), [이름, 값]); }
  남음() { return Date.now() < this.끝; }
  /** 이 구간을 다 보지 못했다고 적는다. */
  덜봤다() { if (!this.결과.덜봄.includes(this.구간)) this.결과.덜봄.push(this.구간); }

  /**
   * 쪽이 다 열린 뒤의 { 곳, 글, 빔 }. 느린 기계에서 무거운 쪽을 드나들면 10초가 넘게 걸리고, 글을 읽는 사이에 화면이 바뀌어 못 읽기도 한다.
   * 아직 여는 중이거나 못 읽은 것은 빈 화면이 아니다. 글이 넉넉한 글자만큼 보이거나 다 열릴 때까지 세 번 기다려 보고, 끝내 못 보면 이 구간을 덜 본 것으로 적고 null을 낸다.
   */
  async 다열린뒤(쉴ms, 넉넉 = 20) {
    for (let 번 = 0; 번 < 3 && (!번 || this.남음()); 번 += 1) {
      await this.page.waitForLoadState('load').catch(() => {});
      await 쉼(쉴ms);
      const 본 = await this.page.evaluate(() => ({ 곳: location.href, 글: window.__손님눈.글지문(), 빔: window.__손님눈.비었나(), 열림: document.readyState === 'complete' })).catch(() => null);
      if (본?.열림 || 본?.글.length >= 넉넉) return 본;
    }
    this.덜봤다();
    return null;
  }

  /** 흠 한 줄을 적고 캡처를 남긴다. 같은 자리(꼴)에서 다른 글이 함께 걸리면 여섯까지 적고, 같은 글이면 앞말(어떻게 했을 때인지)이 달라도 한 번만 적는다. */
  async 흠({ 종류, 글, 칸, 자리, 꼴, 앞말 = '' }) {
    if (/그림|영상/.test(종류) && this.결과.서버.some((x) => new URL(x.주소).pathname === 글)) return; // 서버가 멈춰 못 받은 그림은 서버 사정으로만 적는다
    const 열쇠 = [쪽이름(this.칸.주소), this.칸.언어, 종류, 꼴 ? 꼴.replace(/\d+/g, '#') : 숫자빼고(글)].join('|');
    const 그자리 = this.결과.흠.filter((x) => x.열쇠 === 열쇠);
    if (그자리.length >= 6 || 그자리.some((x) => 숫자빼고(x.글).endsWith(숫자빼고(글)))) return;
    const 줄 = { 열쇠, 종류, 글: 앞말 + 글, 폭: this.칸.폭, 구간: this.구간 };
    this.결과.흠.push(줄);
    if (그자리.length) return; // 한 자리의 캡처는 하나면 된다
    if (자리) 칸 = await this.눈('옮겨보기', 자리).catch(() => null);
    if (!칸 || this.결과.흠.length > 30) return;
    const 이름 = `${this.칸.이름.replace(/[^\w가-힣]+/g, '_').slice(0, 80)}_${this.만 ? '다시' : ''}${this.결과.흠.length}.png`; // 확인하느라 다시 걸은 것이 첫 캡처를 덮지 않게 한다
    try {
      await this.page.evaluate((r) => { const d = document.createElement('div'); d.id = '__손님표'; d.style.cssText = `position:fixed;left:${r.x - 4}px;top:${r.y - 4}px;width:${r.w + 8}px;height:${r.h + 8}px;border:3px solid #ff0033;z-index:2147483647;pointer-events:none;box-sizing:border-box`; document.documentElement.append(d); }, 칸);
      await this.page.screenshot({ path: path.join(this.폴더, 이름), timeout: 8000 });
      줄.캡처 = 이름;
    } catch { /* 캡처를 못 남겨도 흠은 흠이다 */ }
    await this.page.evaluate(() => { document.getElementById('__손님표')?.remove(); scrollTo({ left: 0, behavior: 'instant' }); }).catch(() => {});
  }

  async 새쪽() {
    const { 폭, 언어 } = this.칸;
    this.context = await this.browser.newContext({ viewport: { width: 폭, height: this.규격.높이 }, isMobile: Boolean(this.규격.손), hasTouch: Boolean(this.규격.손), deviceScaleFactor: 1,
      locale: 지역[언어] || 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' });
    await this.context.addInitScript(심기);
    const 쪽에걸기 = await 보내기막기(this.context, this.결과.가로챔, this.답들);
    await this.context.grantPermissions(['clipboard-write']).catch(() => {});
    this.page = await this.context.newPage();
    await 쪽에걸기(this.page, 시험주소(this.칸.주소));
    this.page.setDefaultTimeout(10_000);
    this.사건 = [];
    this.page.on('dialog', (d) => { this.사건.push('알림창'); (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => {}); });
    this.page.on('download', (d) => { this.사건.push('받기'); d.cancel().catch(() => {}); });
    this.context.on('page', (p) => { p.close().catch(() => {}); }); // 새 창은 연 것만 알면 된다. 연 줄은 손님눈과 아래의 요청이 적는다
    const 본요청 = new Set(); // 스스로 되풀이해 받아 오는 것은 누른 반응이 아니다. 쪽이나 틀을 옮기는 것은 같은 주소라도 반응이다
    this.context.on('request', (q) => {
      if (q.isNavigationRequest() || (/fetch|xhr|media/.test(q.resourceType()) && !본요청.has(q.url()))) this.사건.push('요청');
      본요청.add(q.url());
    });
    // 붙잡은 요청에 준 답이 화면의 기대와 달라 나는 오류는 우리 탓이라 세지 않는다
    const 우리탓 = () => this.결과.가로챔.length > 0 && !this.길걷는중;
    this.page.on('pageerror', (e) => { if (!우리탓()) this.흠({ 종류: '화면 오류', 글: 한줄(e) }); });
    this.page.on('console', (m) => { if (m.type() === 'error' && !콘솔오류무해(m.text()) && !우리탓()) this.흠({ 종류: '화면 오류', 글: 한줄(m.text()) }); });
    this.page.on('response', (r) => {
      const u = new URL(r.url());
      if (r.status() === 429 && u.host === new URL(this.칸.주소).host) { this.결과.막힘 = true; this.끝 = 0; this.막힘(); return; }
      if (r.status() < 400 || r.status() === 401 || /favicon/.test(u.pathname) || r.request().isNavigationRequest()) return;
      if (r.status() >= 500 || r.status() === 429) this.결과.서버.push({ 주소: r.url(), 까닭: `HTTP ${r.status()}` });
      else this.흠({ 종류: '못 받은 것', 글: `${r.status()} ${u.origin}${u.pathname}` });
    });
    this.page.on('requestfailed', (q) => { const 까닭 = q.failure()?.errorText || ''; if (!q.isNavigationRequest() && !/ABORTED|BLOCKED/.test(까닭)) this.결과.서버.push({ 주소: q.url(), 까닭 }); });
  }

  /** 앞에서 남긴 저장(고른 언어, 적다 만 글)을 이어받지 않은 새 손님으로 */
  async 새손님() { await 닫기(this.context, { 초: 10 }); await this.새쪽(); }

  /** 처음 자리로. 언어가 단추로만 바뀌면 눌러서 바꾼다. */
  async 처음으로() {
    const 답 = await 열기(this.page, 시험주소(this.칸.주소));
    if (!답.열림) return 답;
    await this.page.evaluate(() => document.fonts.ready.then(() => 0)).catch(() => {});
    await 쉼(700);
    if (this.칸.언어단추) {
      const 단추 = this.page.locator(this.칸.언어단추).locator('visible=true').first();
      try { await 단추.click(); } catch (e) { await this.흠({ 종류: '걸음이 끊김', 글: `언어 단추를 누를 수 없다(${this.칸.언어단추})` }); }
      await 쉼(700);
    }
    return 답;
  }

  /** 글자색과 바탕이 거의 같아 안 읽히는 글줄 */
  async 묻힌글(줄들) {
    if (!줄들.length) return [];
    const 그림 = await this.page.screenshot({ timeout: 8000 }).catch(() => null);
    if (!그림) return [];
    const 몫들 = await this.도우미.evaluate(대비재기, [그림.toString('base64'), 줄들]);
    return 줄들.filter((_, i) => 몫들[i] >= 0.5);
  }

  /** 둘러보기의 조건. 연뒤면 무엇을 눌러 연 화면이다. */
  조건(연뒤 = false) { return { 언어: this.칸.언어, 한글내용: this.칸.길.한글내용, 연뒤 }; }

  async 마우스치우기() { if (!this.규격.손) await this.page.mouse.move(창밖.x, 창밖.y); }
  /** 마우스를 옮기고 그 탓에 움직이기 시작한 것이 멎은 뒤의 모습을 낸다. 원래 = 그 자리의 달라지기 전 모습. */
  async 옮기고멎기(자리, 점, 원래) {
    await this.눈('옮기기전');
    await this.page.mouse.move(점.x, 점.y);
    return this.눈('멎기', 자리, 원래);
  }

  /** 지금 창에 보이는 것을 본다. 움직이는 중이던 것을 흠으로 적지 않게, 0.7초 뒤에도 같은 자리에 남은 것만 적는다. */
  async 창보기(연뒤 = false) {
    const 옵션 = this.조건(연뒤);
    const 재기 = async () => {
      const { 흠들, 줄들 } = await this.눈('둘러보기', 옵션);
      return [...흠들, ...(await this.묻힌글(줄들)).map((x) => ({ 종류: '글이 묻힘', 글: `「${x.글}」의 색이 바탕과 거의 같다`, 칸: x, 꼴: x.꼴 }))];
    };
    const 본 = await 재기();
    if (!본.length) return;
    await 쉼(700);
    const 다시 = await 재기();
    for (const a of 본) {
      if (!다시.some((b) => 같은자리(a, b))) continue;
      if (a.종류 === '글이 묻힘') await this.묻힘적기(a, 옵션); else await this.흠(a);
    }
  }

  /**
   * 자리에 와야 움직이기 시작하는 글(올라오는 막대 위의 숫자 같은 것)은 창 끝에서 보면 묻힌 것 같다. 창 가운데로 옮겨 2초쯤 기다려도 안 읽히는 것만 흠이다.
   * 화면에 붙어 있는 글과 눌러서 연 화면은 옮기면 다른 화면이 되니 그 자리에서 기다리기만 한다.
   */
  async 묻힘적기(흠, 옵션) {
    if (this.결과.흠.some((x) => x.종류 === 흠.종류 && x.글 === 흠.글)) return; // 창 가운데로 오며 class가 바뀐 글은 꼴이 달라도 이미 적은 그 글이다
    const { 위, 창 } = await this.눈('자리');
    if (!옵션.연뒤 && !흠.칸.붙박이) await this.눈('굴리기', 위 + 흠.칸.y + 흠.칸.h / 2 - 창 / 2);
    let 남은 = 흠.칸;
    for (let i = 0; i < 3 && 남은; i += 1) {
      await 쉼(700);
      const 칸 = (await this.눈('남아있나', 흠.칸.번호)) ? '번호' : '꼴'; // 다시 그려져 없어진 글만 같은 꼴로 찾는다
      [남은] = await this.묻힌글((await this.눈('둘러보기', 옵션)).줄들.filter((x) => x[칸] === 흠.칸[칸] && x.글 === 흠.칸.글));
    }
    if (남은) await this.흠({ ...흠, 칸: 남은 });
    await this.눈('굴리기', 위);
  }

  /** 지금 화면을 끝까지 굴리며 본다. */
  async 훑기() {
    await this.마우스치우기();
    for (let 위 = 0, 번 = 0; 번 < 30 && this.남음(); 번 += 1) {
      await this.눈('굴리기', 위);
      await 쉼(350);
      await this.눈('눌릴것보기');
      await this.창보기();
      const { 높이, 창 } = await this.눈('자리');
      if (위 + 창 >= 높이 - 4) break;
      위 = Math.min(위 + 창 * 0.85, 높이 - 창);
    }
    for (const x of await this.눈('넘침', this.칸.폭)) await this.흠(x);
    if (await this.눈('비었나')) await this.흠({ 종류: '빈 화면', 글: '글도 그림도 없다', 칸: { x: 0, y: 0, w: this.칸.폭, h: 200 } });
  }

  async 누르기({ x, y }, 번 = 1, 사이 = 120) {
    for (let i = 0; i < 번; i += 1) {
      if (i) await 쉼(사이);
      if (this.규격.손) { await this.page.touchscreen.tap(x, y); continue; }
      await this.page.mouse.move(x, y);
      await this.page.mouse.down({ clickCount: i + 1 }); await this.page.mouse.up({ clickCount: i + 1 }); // click({clickCount:2})는 세 번 누른다
    }
  }

  /** 누른 뒤 1.6초 안에 무엇이든 바뀌나 */
  async 반응(앞쪽) {
    for (let i = 0; i < 16; i += 1) {
      await 쉼(100);
      if (this.사건.length || this.page.url().split('#')[0] !== 앞쪽.split('#')[0]) return true;
      try { if ((await this.눈('바뀐것')).length) return true; } catch { return true; } // 옮겨 가는 중이라 못 읽는 것도 반응이다
    }
    // 캔버스처럼 DOM에 자국이 없는 화면은 그림을 견준다. 가만히 있어도 바뀌는 화면이면 판정하지 않는다
    const 찍기 = () => this.page.screenshot({ timeout: 8000 }).then((그림) => 그림.toString('base64'), () => '');
    const 바뀌었나 = async (앞, 뒤) => 앞 !== 뒤 && (!앞 || !뒤 || (await this.도우미.evaluate(달라진점수, [앞, 뒤])) > 10);
    const 하나 = await 찍기(); await 쉼(400); const 둘 = await 찍기();
    if (await 바뀌었나(하나, 둘)) return true;
    await this.누르기(this.점); await 쉼(900);
    return 바뀌었나(둘, await 찍기());
  }

  /** 단추와 링크를 하나씩 눌러 본다. 다른 쪽으로 가는 링크는 둘만 실제로 다녀오고 나머지는 링크 점검이 본다. */
  async 눌러보기() {
    const 시작 = this.page.url();
    const 언어것 = (x) => /^(언어[, ]*)?(kr|ko|kor|en|eng|mn|mon|한글|한국어|english|монгол( хэл)?)$/i.test(x.글);
    const 모으기 = async () => (await this.눈('누를것들')).filter((x) => !안누를까닭(x, 시작)).sort((a, b) => 언어것(a) - 언어것(b)); // 언어를 바꾸면 그 뒤가 다른 화면이 된다
    let 것들 = await 모으기();
    // 스크립트로 그리는 앱은 열린 뒤에도 한동안 누를 수 없는 빈 틀이다
    for (let i = 0; i < 4 && this.남음() && !(await this.눈('누를수있나', 것들)); i += 1) { await 쉼(1500); 것들 = await 모으기(); }
    if (!것들.length && !(await this.눈('링크들')).length) await this.흠({ 종류: '누를 것이 없음', 글: '단추도 링크도 없다', 칸: { x: 0, y: 0, w: this.칸.폭, h: 200 } });
    const 바꾼것 = [], 그대로인것 = [], 처음글 = await this.눈('글지문');
    let 다녀옴 = 0, 다시엶 = 0;
    for (const 것 of 것들) {
      if (this.결과.누름 >= this.규격.누름 || !this.남음()) break;
      const 다른쪽 = 것.주소 && new URL(것.주소).pathname !== new URL(시작).pathname;
      if (다른쪽 && 다녀옴 >= 2) continue;
      this.점 = await this.눈('누르기전', 것.자리).catch(() => null);
      if (!this.점 && 다시엶 < 4) { 다시엶 += 1; if (!(await this.처음으로()).열림) return 바꾼것; this.점 = await this.눈('누르기전', 것.자리).catch(() => null); }
      if (!this.점) continue;
      if (!this.규격.손) { await this.page.mouse.move(this.점.x, this.점.y); await 쉼(150); }
      const 앞글 = await this.눈('글지문');
      await this.눈('스침재기');
      await this.눈('재기시작', 것.자리);
      const 앞쪽 = this.page.url();
      this.사건 = [];
      await this.누르기(this.점);
      this.결과.누름 += 1;
      if (!(await this.반응(앞쪽))) { 그대로인것.push(것); continue; }
      await 쉼(400);
      await this.page.waitForLoadState('load').catch(() => {});
      if (await this.눈('새문서').catch(() => true)) {
        다녀옴 += 1;
        if ((await this.다열린뒤(500))?.빔) await this.흠({ 종류: '빈 화면', 글: `누르면 빈 쪽이 나오는 「${것.글}」`, 칸: { x: 0, y: 0, w: this.칸.폭, h: 200 } });
        await this.page.goBack({ waitUntil: 'load' }).catch(() => {});
        const 반쯤 = Math.min(앞글.length, 처음글.length) * 0.5, 온 = await this.다열린뒤(900, Math.max(20, 반쯤));
        if (온?.곳.split('#')[0] !== 시작.split('#')[0]) await this.처음으로();
        else if (온.글.length < 반쯤 || 온.빔) await this.흠({ 종류: '뒤로 오면 빔', 글: `「${것.글}」에 다녀오면 화면이 비어 있다`, 칸: { x: 0, y: 0, w: this.칸.폭, h: 200 } });
        continue;
      }
      if (언어것(것)) break;
      for (const x of await this.눈('뒤탈', 것.자리)) await this.흠(x);
      for (const x of await this.눈('스친겹침')) await this.흠({ 종류: '순간 겹침', 글: `「${것.글}」 누른 직후 ${x.글}`, 칸: x.칸, 꼴: x.꼴 });
      if ((await this.눈('글지문')) !== 앞글 && !(await this.눈('아직그자리', 것.자리, this.점)) && !(await this.눈('먼자리로', 것.자리))) 바꾼것.push(것);
      await this.창보기(true);
    }
    // 첫 장의 「이전」이나 늦게 열린 창에 먹힌 누름일 수 있다. 지금 화면에서 한 번, 새로 연 화면에서 한 번 더 눌러 보아 끝내 그대로인 것만 흠이다
    for (const 것 of 그대로인것.slice(0, 5)) {
      if (await this.다시눌러보니(것)) continue;
      if (!this.남음() || !(await this.처음으로()).열림 || (await this.다시눌러보니(것))) continue;
      await this.흠({ 종류: '눌러도 그대로', 글: `「${것.글}」`, 칸: 둘레(this.점), 꼴: 것.꼴 });
    }
    return 바꾼것;
  }

  async 다시눌러보니(것) {
    const 점 = this.남음() && (await this.눈('누르기전', 것.자리).catch(() => null));
    if (!점) return false;
    this.점 = 점;
    if (!this.규격.손) { await this.page.mouse.move(점.x, 점.y); await 쉼(150); }
    await this.눈('재기시작', 것.자리);
    const 앞쪽 = this.page.url();
    this.사건 = [];
    await this.누르기(점);
    return this.반응(앞쪽);
  }

  /** 두 번 연달아 눌렀더니 다른 것이 눌려 처음으로 되돌아가나. 것들은 누르면 그 자리에 다른 것이 오는 단추다. */
  async 두번누르기(것들) {
    /** 새로 연 화면에서 누르고, 누르기 전과 글이 몇 줄 달라졌는지 낸다 */
    let 점 = null;
    const 눌러보니 = async (것, 번) => {
      if (!this.남음() || !(await this.처음으로()).열림) return null;
      점 = await this.눈('누르기전', 것.자리).catch(() => null);
      if (!점) return null;
      await this.눈('재기시작', 것.자리);
      await this.누르기(점, 번, 200); // 창이 늦게 열리는 기계에서도 두 번째 누름이 열린 창에 닿게
      await 쉼(1200);
      return this.눈('달라진줄수').catch(() => Infinity); // 다른 쪽으로 옮겨 갔다
    };
    for (const 것 of 것들.slice(0, 8)) {
      // 저절로 넘어가는 장면이나 늦게 채워지는 글이 몇 줄 있어도, 한 번 누른 뒤보다 훨씬 덜 달라졌으면 되돌아간 것이다
      const 두번 = await 눌러보니(것, 2);
      if (두번 === null || 두번 > 8 || (await this.눈('같은것이받음', 것.자리))) continue;
      if ((await 눌러보니(것, 1)) > 두번 + Math.max(2, 두번)) await this.흠({ 종류: '두 번 누르면 되돌아감', 글: `「${것.글}」`, 칸: 둘레(점), 꼴: 것.꼴 });
    }
  }

  /**
   * 마우스를 올리면 글이 바탕에 묻히거나, 칸이 넓어지며 옆 칸의 글이 잘리나. 올려도 그대로인 것은 재지 않는다.
   * 같은 꼴은 한 번만 본다. 다만 옆 칸을 줄이는 꼴은 어느 칸에 올리느냐에 따라 잘리는 글이 달라 둘을 더 본다.
   */
  async 올려보기() {
    if (this.규격.손) return;
    const 잘린것 = async () => (await this.눈('둘러보기', this.조건())).흠들.filter((x) => x.종류 === '글자 잘림');
    for (const 것 of await this.눈('누를것들')) {
      const 더볼수 = this.올려본꼴.get(것.꼴) ?? 1;
      if (!더볼수) continue;
      if (!this.남음()) return;
      const 점 = await this.눈('누르기전', 것.자리).catch(() => null);
      if (!점) continue;
      const 묻힌줄 = async () => this.묻힌글(await this.눈('요소글줄', 것.자리));
      const 원래 = await this.눈('모습', 것.자리), 뒤 = await this.옮기고멎기(것.자리, 점, 원래);
      this.올려본꼴.set(것.꼴, this.올려본꼴.has(것.꼴) ? 더볼수 - 1 : 뒤.옆 === 원래.옆 ? 0 : 2);
      const 묻힘 = 뒤.달라짐 ? await 묻힌줄() : [], 잘림 = 뒤.달라짐 ? await 잘린것() : [], 볼것 = 묻힘.length + 잘림.length;
      if (볼것 || 뒤.옆 !== 원래.옆) await this.옮기고멎기(것.자리, 창밖, 원래); else await this.마우스치우기(); // 줄었던 옆 칸이 제자리로 돌아온 뒤에 다음 것의 올릴 점을 잡는다
      if (!볼것) continue;
      // 올리지 않아도 묻히거나 잘려 있으면 훑기가 이미 적었다
      const 원래묻힘 = 묻힘.length > 0 && (await 묻힌줄()).length > 0, 원래잘림 = 잘림.length ? (await 잘린것()).map((x) => x.글) : [];
      let 새로잘림 = 잘림.filter((x) => !원래잘림.includes(x.글));
      if ((!묻힘.length || 원래묻힘) && !새로잘림.length) continue;
      await this.옮기고멎기(것.자리, 점);
      if (새로잘림.length) { const 또 = await 잘린것(); 새로잘림 = 새로잘림.filter((a) => 또.some((b) => 같은자리(a, b))); } // 대본이 움직이는 글은 잠깐 잘려 보일 수 있다
      if (묻힘.length && !원래묻힘) await this.흠({ 종류: '올리면 글이 묻힘', 글: `「${것.글}」에 마우스를 올리면 글이 바탕에 묻힌다`, 칸: 묻힘[0], 꼴: 것.꼴 });
      for (const x of 새로잘림) await this.흠({ ...x, 앞말: `「${것.글}」에 마우스를 올리면 잘리는 ` });
      await this.옮기고멎기(것.자리, 창밖, 원래);
    }
  }

  /** 걸음에서 한 곳을 누른다. 체크와 라디오는 사람처럼 켜진 것을 보고, 나머지는 두번이면 연달아 두 번 누른다. */
  async 짚기(자리, 두번) {
    const 곳 = this.page.locator(자리).locator('visible=true').first();
    await 곳.waitFor(); await 곳.scrollIntoViewIfNeeded(); await 쉼(200);
    const 손대기 = () => (this.규격.손 ? 곳.tap() : 곳.click({ noWaitAfter: true })); // 붙잡아 머물게 한 이동을 기다리다 멈추지 않게
    const 켜짐 = () => 곳.evaluate((el) => { const c = el.control || el; return /^(checkbox|radio)$/.test(c.type) ? c.checked : null; });
    if ((await 켜짐()) !== null) {
      for (let i = 0; i < 2 && !(await 켜짐()); i += 1) { await 손대기(); await 쉼(250); }
      if (!(await 켜짐())) throw new Error(`켜지지 않는다: ${자리}`);
    } else if (두번) {
      const r = await 곳.boundingBox();
      await this.누르기({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, 2);
    } else await 손대기();
  }

  /** 정해 둔 걸음을 첫 화면부터 끝 화면까지 밟는다. 두번이면 누를 때마다 두 번 연달아 누르고, 같은 것이 두 번 보내지는지도 본다. */
  async 길걷기({ 두번 = false } = {}) {
    const { 시나리오: 이름 } = this.칸.길;
    const 걸음들 = (this.칸.길.걸음들 || []).filter((s) => !(Date.now() < Date.parse(s.부터))); // 정한 날부터 여는 걸음은 그날이 되면 걷는다
    if (두번) await this.새손님();
    if (!(await this.처음으로()).열림) return;
    await 쉼(1500); // 양식은 연 지 2초 안에 보내면 기계로 보고 막는다
    await this.눈('새글몫'); // 첫 화면은 이미 훑었다
    this.길걷는중 = true;
    let 끊김 = false;
    const 단계 = async (글, 할일) => {
      if (끊김) return;
      try { await 할일(); } catch (e) {
        끊김 = true;
        this.결과.까닭 = 한줄(e);
        await this.흠({ 종류: '걸음이 끊김', 글: `${두번 ? '두 번씩 누르며 걸으면 ' : ''}「${글}」에서 다음으로 가지 못한다`, 칸: { x: 0, y: 0, w: this.칸.폭, h: this.규격.높이 } });
      }
    };
    if (이름 && !두번) await 시나리오[이름](this.page, 단계, { 결함: [], 확인: {} });
    for (const s of 걸음들) await 단계(s.이름, async () => {
      for (const [자리, 값] of Object.entries(s.적기 || {})) {
        const 곳 = this.page.locator(자리).locator('visible=true').first();
        if (typeof 값 === 'number') await 곳.selectOption({ index: 값 }); else await 곳.fill(값);
      }
      const 붙잡은수 = this.결과.가로챔.length;
      const 나온것 = s.나와 && this.page.locator(s.나와).locator('visible=true').first();
      for (let 번 = 0; 번 < (s.되풀이 || 1) && !(번 && (await 나온것.isVisible())); 번 += 1) {
        for (const 자리 of [s.누름 || []].flat()) await this.짚기(자리, 두번 && !s.한번);
        if (s.되풀이) await 쉼(400);
      }
      if (나온것) await 나온것.waitFor();
      await 쉼(s.보냄 ? 1200 : 500);
      await this.page.waitForLoadState('load'); // 다음 쪽으로 넘어가는 걸음도 있다
      const 보낸수 = this.결과.가로챔.length - 붙잡은수;
      if (s.보냄 && !보낸수) throw new Error('보낸 요청이 없다');
      if (!두번) {
        if (s.보냄) this.보낸수.set(s.이름, 보낸수);
        if ((await this.눈('새글몫')) > 0.3) { await this.훑기(); await this.올려보기(); } else await this.창보기();
      } else if (s.보냄 && 보낸수 > this.보낸수.get(s.이름)) await this.흠({ 종류: '두 번 보내짐', 글: `「${s.이름}」에서 두 번 누르면 같은 것이 두 번 간다` });
    });
    this.길걷는중 = false;
    if (끊김 || 두번) return;
    // 끝 화면에서 새로 고쳐도 쓸 수 있는 화면이 나오나
    await this.page.reload({ waitUntil: 'load' }).catch(() => {});
    if ((await this.다열린뒤(1200))?.빔) await this.흠({ 종류: '새로 고치면 빔', 글: '끝 화면에서 새로 고치면 화면이 비어 있다', 칸: { x: 0, y: 0, w: this.칸.폭, h: 200 } });
    if (!this.칸.길.앱) return;
    const 앱쪽 = new URL(this.page.url()).pathname;
    await this.page.goBack({ waitUntil: 'load' }).catch(() => {});
    await 쉼(800);
    if (!this.page.url().startsWith('http') || new URL(this.page.url()).pathname !== 앱쪽) await this.흠({ 종류: '뒤로 가면 떠남', 글: '안쪽 화면에서 뒤로 가면 앱 밖으로 나간다' });
  }

  async 걷기() {
    const 시작 = Date.now();
    const { 폭, 길 } = this.칸;
    this.구간 = '훑기';
    if (this.만?.has('두 번 누르기')) this.만.add('눌러 보기'); // 무엇을 두 번 누를지는 눌러 보아야 안다
    if (this.만?.has('두 번씩 걷기')) this.만.add('걸음'); // 한 번 누르면 몇 번 가는지는 한 번씩 걸어 보아야 안다
    try {
      await this.새쪽();
      const 답 = await this.처음으로();
      if (!답.열림) {
        this.결과.못엶 = Boolean(답.서버);
        if (답.서버) this.결과.서버.push({ 주소: this.칸.주소, 까닭: 답.까닭 }); else await this.흠({ 종류: '안 열림', 글: 답.까닭 });
        return this.결과;
      }
      this.결과.느림 = await this.page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return n.responseStart > 3000 || n.loadEventEnd > 10_000; });
      const 보기 = async (이름, 할일) => {
        if (this.만 && !this.만.has(이름)) return;
        this.구간 = 이름;
        if (this.남음()) await 할일();
        if (!this.남음()) this.덜봤다();
      };
      const 적자 = async (이름) => { for (const x of await this.눈(이름)) await this.흠(x); };
      await 보기('훑기', async () => { await this.훑기(); await this.올려보기(); });
      await 보기('가림', () => 적자('가린것들'));
      await 보기('안 나타남', () => 적자('안나타난것들'));
      if (기본폭.includes(폭)) await 보기('영상', () => 적자('안나오는영상들'));
      await 보기('여는 중', async () => {
        let 글 = await this.눈('여는중');
        for (let i = 0; 글 && i < 6; i += 1) { await 쉼(2000); 글 = await this.눈('여는중'); }
        if (글) await this.흠({ 종류: '여는 중에 멈춤', 글: `사라지지 않는 「${글}」`, 칸: { x: 0, y: 0, w: 폭, h: 200 } });
      });
      this.결과.링크 = await this.눈('링크들');
      if (길.걸음들 || 길.시나리오) {
        await 보기('걸음', () => this.길걷기());
        if (폭 === 390 && 길.걸음들 && !길.한번씩) await 보기('두 번씩 걷기', () => this.길걷기({ 두번: true }));
      }
      let 바꾼것 = [];
      await 보기('눌러 보기', async () => {
        if (길.걸음들 || 길.시나리오) { await this.새손님(); if (!(await this.처음으로()).열림) return; }
        바꾼것 = await this.눌러보기();
      });
      if (기본폭.includes(폭)) await 보기('두 번 누르기', async () => { if (바꾼것.length) { await this.새손님(); await this.두번누르기(바꾼것); } });
    } catch (e) {
      this.결과.못걸음 = 한줄(e); // 도구가 멈춘 것이라 흠으로 세지 않는다
    } finally {
      if (this.context) await 닫기(this.context, { 초: 10 });
      this.결과.초 = Math.round((Date.now() - 시작) / 1000);
    }
    return this.결과;
  }
}

/* ── 링크 ── */

/** 주소 하나가 살아 있나 → { 상태: '산다' | '없다' | '서버' | '모름' }. 로그인이나 자동 접속을 막는 곳은 모름이다. */
export async function 살아있나(주소, 부르기 = fetch, 기다림 = 3000) {
  const 영상 = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(주소);
  const 볼곳 = 영상 ? `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${영상[1]}` : 주소;
  for (let 번 = 1; ; 번 += 1) {
    let 까닭;
    try {
      const r = await 부르기(볼곳, { redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { 'accept-language': 'ko' } });
      const 몸 = /json/.test(r.headers.get('content-type') || '') ? await r.json().catch(() => null) : (r.body?.cancel().catch(() => {}), null);
      const 괜찮다 = /\/health$/.test(주소) ? 몸?.ok === true : 몸?.ok !== false; // 서버의 상태를 묻는 주소는 ok라고 말해야 산 것이다
      if (r.ok) return 괜찮다 ? { 상태: '산다' } : { 상태: '없다', 까닭: 'ok라고 답하지 않는다' };
      if ([404, 410].includes(r.status) || (영상 && r.status === 400)) return { 상태: '없다', 까닭: `HTTP ${r.status}` };
      if (r.status < 500) return { 상태: '모름', 까닭: `HTTP ${r.status}` };
      까닭 = `HTTP ${r.status}`;
    } catch (e) {
      까닭 = e.cause?.code || e.name;
      if (까닭 === 'ENOTFOUND') return { 상태: '없다', 까닭: '주소를 찾을 수 없다' };
    }
    if (번 === 3) return { 상태: '서버', 까닭 };
    await 쉼(번 * 기다림);
  }
}

async function 나눠서(들, 몇, 할일) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(몇, 들.length) }, async () => { while (i < 들.length) await 할일(들[i++]); }));
}

/**
 * 링크를 여덟씩 나눠 한 번씩 보고, 본 것마다 적기(주소, 답)를 부른다. 세 번 다 아무 답도 못 받은 곳은 그 서버의 나머지 링크를 두드리지 않고 같은 답으로 친다.
 * 그런 링크는 하나에 40초에서 70초가 걸린다. 해외 접속을 막은 표준국어대사전에 여덟이 모두 붙들리면 그 밤에는 다른 링크를 하나도 못 본다(12-26). 그래서 서버마다 하나씩 먼저 본다.
 */
export async function 링크보기(주소들, 적기, { 끝 = Infinity, 보기 = 살아있나 } = {}) {
  const 집 = (주소) => new URL(주소).host, 첫 = new Map(), 막힌집 = new Map();
  for (const x of 주소들) if (!첫.has(집(x))) 첫.set(집(x), x);
  const 하나 = async (x) => {
    if (Date.now() > 끝) return;
    const v = 막힌집.get(집(x)) || await 보기(x);
    if (v.상태 === '서버' && !/^HTTP/.test(v.까닭)) 막힌집.set(집(x), v); // 접속이 안 된 까닭은 그때그때 다르게 적힌다(UND_ERR_CONNECT_TIMEOUT, TimeoutError)
    적기(x, v);
  };
  await 나눠서([...첫.values()], 8, 하나);
  await 나눠서(주소들.filter((x) => 첫.get(집(x)) !== x), 8, 하나);
}

/** 사이트맵에 실린 주소들. 세 번 받아 보고도 못 받거나 틀린 줄이 있으면 못받음에 까닭을 적는다. 틀린 줄은 빼고 걷는다. */
export async function 지도읽기(주소, 부르기 = fetch) {
  for (let 번 = 1; ; 번 += 1) {
    let 까닭;
    try {
      const r = await 부르기(주소, { signal: AbortSignal.timeout(20_000) });
      if (r.ok) {
        const 들 = [...(await r.text()).matchAll(/<loc>([^<]+)/g)].map((m) => m[1].trim().replaceAll('&amp;', '&'));
        const 틀림 = 들.filter((x) => !/^https?:\/\/./.test(x) || !URL.canParse(x));
        return { 주소들: 들.filter((x) => !틀림.includes(x)), ...(틀림.length && { 못받음: `틀린 주소 ${틀림.length}줄: ${틀림.join(', ').slice(0, 200)}` }) };
      }
      까닭 = `HTTP ${r.status}`;
    } catch (e) { 까닭 = e.cause?.code || e.name; }
    if (번 === 3) return { 주소들: [], 못받음: 까닭 };
    await 쉼(번 * 3000);
  }
}

/* ── 견주기 ── */

/**
 * 순수: 앞 기록과 이번에 본 것을 견준다. 흠은 열쇠로 같고 다름을 가르고 폭과 글은 합친다(글들). 글은 처음 본 것을 이름처럼 지킨다.
 * 새것 가운데 처음 걸어 본 쪽에서 나온 것에는 처음봄을 붙인다. 언제 깨졌는지 모르니 「새로 깨짐」이 아니다.
 * 풀림은 그 흠이 있던 칸을 이번에 모두 다시 걸었는데 안 보일 때만이다.
 * 죽은 링크는 그 링크가 있던 쪽(쪽들)을 다시 걸어 더는 없을 때도 풀린 것이다. 쪽링크 = { '쪽|언어': [이번에 그 쪽에 있던 링크 주소] }
 * 걸은때는 다 본 때, 간때는 시간이 모자라 덜 본 것까지 친 때다. 흠의 본때는 마지막으로 눈에 보인 회차다. 상태 = { 시작: ISO, 걸은때: { 칸이름: ISO }, 간때: { 칸이름: ISO }, 흠: { 열쇠: { 종류, 글, 글들, 구간, 폭들, 쪽들, 처음, 본때, 캡처 } } }
 */
export function 견주기(상태, { 흠들, 걸은칸들, 간칸들 = [], 때, 쪽링크 = {} }) {
  const 흠 = { ...상태.흠 }, 걸은때 = { ...상태.걸은때 }, 간때 = { ...상태.간때 }, 이번 = new Map();
  for (const x of 흠들) {
    const v = 이번.get(x.열쇠) || { 종류: x.종류, 글: x.글, 글들: [], 구간: x.구간, 폭들: [], 쪽들: x.쪽들, 캡처: x.캡처 };
    if (x.폭 && !v.폭들.includes(x.폭)) v.폭들.push(x.폭);
    if (!v.글들.includes(x.글)) v.글들.push(x.글);
    이번.set(x.열쇠, v);
  }
  const 남은쪽들 = (k, v) => (v?.쪽들 || []).filter((쪽) => !쪽링크[쪽] || 쪽링크[쪽].includes(k));
  const 있던칸 = (k, v) => { const 앞 = k.split('|').slice(0, 2).join('|'); return v.폭들.length ? v.폭들.map((폭) => `${앞}|${폭}`) : [앞]; };
  const 새것 = [], 풀린것 = [];
  for (const [k, v] of 이번) {
    if (!흠[k]) 새것.push({ 열쇠: k, ...v, 처음봄: !있던칸(k, v).some((c) => 상태.걸은때[c]) });
    const 쪽들 = v.쪽들 && [...new Set([...남은쪽들(k, 흠[k]), ...v.쪽들])];
    흠[k] = { ...v, 글: 흠[k]?.글 || v.글, 폭들: [...new Set([...(흠[k]?.폭들 || []), ...v.폭들])].sort((a, b) => a - b), 쪽들, 처음: 흠[k]?.처음 || 때, 본때: 때, 캡처: v.캡처 || 흠[k]?.캡처 };
  }
  for (const [k, v] of Object.entries(상태.흠)) {
    if (이번.has(k)) continue;
    if (v.쪽들) 흠[k] = { ...v, 쪽들: 남은쪽들(k, v) };
    if (v.쪽들 && !흠[k].쪽들.length || 있던칸(k, v).every((c) => 걸은칸들.includes(c))) { 풀린것.push({ 열쇠: k, ...v }); delete 흠[k]; }
  }
  for (const k of 걸은칸들) 걸은때[k] = 때;
  for (const k of 간칸들) 간때[k] = 때;
  return { 상태: { 시작: 상태.시작 || 때, 걸은때, 간때, 흠 }, 새것, 풀린것 };
}

/** 순수: 처음 본 흠을 다시 걸어 본 뒤에 가른다. 다시 걷다가 시간이 끝나거나 쪽이 안 열렸으면 확인하지 못한 것이지 없던 일이 아니다. */
export function 다시본뒤(처음, 다시) {
  const 못본것 = (x) => Boolean(다시.못엶 || 다시.못걸음 || 다시.덜봄.includes(x.구간));
  const [한번만 = [], 믿을것 = []] = [false, true].map((값) => 처음.filter((x) => (못본것(x) || 다시.흠.some((y) => y.열쇠 === x.열쇠)) === 값));
  return { 믿을것, 한번만, 못봄: 처음.some(못본것) };
}

/** 여러 쪽에 똑같이 나온 흠(머리줄, 바닥글)은 한 줄로 묶는다. 한 자리에서 함께 걸린 글은 셋까지 적는다. */
export function 흠줄(들, 머리, 캡처도 = false) {
  const 묶음 = new Map();
  for (const x of 들) { const k = `${x.처음봄}|${흠이름(x)}`; 묶음.set(k, [...(묶음.get(k) || []), x]); }
  return [...묶음.values()].map((v) => {
    const [쪽, 언어] = v[0].열쇠.split('|');
    const 폭 = [...new Set(v.flatMap((x) => x.폭들))].sort((a, b) => a - b).join(', '), 글들 = v[0].글들 || [v[0].글];
    return `${v[0].처음봄 ? '처음 걸어 찾음' : 머리} [${v[0].종류}] ${쪽}${/^(en|mn)$/.test(언어) ? ` ${언어}` : ''}${v.length > 1 ? ` 외 ${v.length - 1}곳` : ''}${폭 ? ` 폭 ${폭}` : ''}: ${글들.slice(0, 3).join(', ')}${글들.length > 3 ? ` 외 ${글들.length - 3}` : ''}`
      + (캡처도 ? [...new Set(v.map((x) => x.캡처).filter(Boolean))].slice(0, 3).map((x) => `\n   ${x}`).join('') : '');
  });
}

const 상태읽기 = (폴더) => {
  const 빈것 = { 걸은때: {}, 흠: {} };
  try { return { ...빈것, ...JSON.parse(fs.readFileSync(path.join(폴더, '상태.json'), 'utf8')) }; } catch (e) { if (e.code === 'ENOENT') return 빈것; throw e; }
};
const 원자쓰기 = (파일, 값) => { fs.mkdirSync(path.dirname(파일), { recursive: true }); fs.writeFileSync(`${파일}.${process.pid}`, `${JSON.stringify(값, null, 1)}\n`); fs.renameSync(`${파일}.${process.pid}`, 파일); };

/* ── 한 회차 ── */

/** 한국 시각으로 지은 기록 폴더 이름 */
const 방이름 = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 19).replace(/[:T]/g, '-');
/** 메모리와 코어가 적은 곳에서는 적게 띄운다. 코어보다 많이 띄우면 붐벼서 순간 겹침을 놓친다. */
const 일꾼수 = () => { const 쓸것 = Math.min(process.constrainedMemory?.() || Infinity, os.totalmem()); return Math.max(1, Math.min(4, os.cpus().length, Math.floor(쓸것 / 1.2e9))); };

export async function 걷는회차({ 칸들: 볼칸, 답들 = [], 볼주소들 = [], 못받은지도 = null, 한도초, 칸한도초, 폴더 = 기록폴더(), 남기기 = true, 알리기 = () => {}, 일꾼 = 일꾼수(), 다시걷기 = true, 막히면쉼 = 60_000 }) {
  const 시작 = Date.now(), 끝 = 시작 + 한도초 * 1000;
  const 걷기끝 = 끝 - (볼주소들.length ? 90_000 : 12_000); // 나머지는 링크와 서버 사정을 보는 시간
  const 때 = new Date(시작).toISOString();
  const 방 = path.join(폴더, 방이름(시작));
  fs.mkdirSync(방, { recursive: true });
  const 앞상태 = 남기기 ? 상태읽기(폴더) : { 걸은때: {}, 흠: {} };
  const { chromium } = await import('playwright').catch(() => require('playwright')); // 서버는 NODE_PATH에만 있다
  const { browser } = await 브라우저열기(chromium);
  await 그물치기(browser);
  const 도구오류 = [];
  const 도구오류적기 = (e) => { 도구오류.push(한줄(e)); 알리기(`도구 오류: ${한줄(e)}`); }; // 화면의 뜻밖의 일 하나로 한 회차를 통째로 잃지 않는다
  process.on('unhandledRejection', 도구오류적기);
  try {
    const 도우미 = await (await browser.newContext()).newPage();
    let 쉴때까지 = 0;
    const 막힘 = () => { 쉴때까지 = Date.now() + 막히면쉼; };
    const 걷자 = (칸, 만) => new 걸음({ browser, 도우미, 칸, 답들, 폴더: 방, 만, 막힘, 끝: Math.min(걷기끝, Date.now() + 칸한도초 * 1000) }).걷기();
    const 결과들 = [], 또본것 = new Set(), 한번만보임 = [];
    const 줄 = [...볼칸];
    await 나눠서(줄, 일꾼, async (칸) => {
      await 쉼(Math.max(0, 쉴때까지 - Date.now()));
      if (Date.now() > 걷기끝 - 20_000) return;
      const r = await 걷자(칸);
      let 다시;
      // 처음 보는 흠과 어제 있다가 안 보인 흠은 그 구간만 곧바로 한 번 더 걸어 확인한다
      const 처음 = r.흠.filter((x) => !앞상태.흠[x.열쇠] && !또본것.has(x.열쇠));
      const 사라짐 = Object.entries(앞상태.흠).filter(([k, v]) => k.startsWith(`${쪽이름(칸.주소)}|${칸.언어}|`) && v.폭들.includes(칸.폭) && !r.흠.some((x) => x.열쇠 === k));
      if (다시걷기 && !r.막힘 && !r.못엶 && 처음.length + 사라짐.length) 다시 = await 걷자(칸, new Set([...처음, ...사라짐.map(([, v]) => v)].map((x) => x.구간)));
      // 너무 자주 연다고 사이트가 막으면(429) 모두 함께 쉬고, 막힌 칸은 맨 뒤에서 한 번 더 걷는다
      if (r.막힘 || 다시?.막힘) {
        if (!칸.또) { 줄.push({ ...칸, 또: true }); return; }
        Object.assign(r, { 흠: [], 못엶: true });
      } else if (다시) {
        const { 믿을것, 한번만, 못봄 } = 다시본뒤(처음, 다시);
        for (const x of 믿을것) 또본것.add(x.열쇠);
        한번만보임.push(...한번만.map((x) => x.열쇠));
        if (못봄) r.덜봄.push('다시 보기'); // 다 본 칸으로 적지 않는다
        r.흠 = [...r.흠.filter((x) => 앞상태.흠[x.열쇠] || 또본것.has(x.열쇠)), ...다시.흠.filter((x) => 사라짐.some(([k]) => k === x.열쇠))];
      }
      결과들.push(r);
      알리기(`${r.못걸음 ? '?' : r.흠.length ? 'x' : 'o'} ${r.이름} ${r.초}초 누름 ${r.누름}${r.흠.length ? ` 흠 ${r.흠.length}` : ''}${r.못걸음 ? ` ${r.못걸음}` : ''}`);
    });

    // 링크는 쪽을 다 걸은 뒤 한 번씩만 본다
    const 링크 = new Map(), 쪽링크 = {}, 다걸음 = (r) => !r.못걸음 && !r.덜봄.length && !r.못엶;
    const 링크열쇠 = (주소) => `${주소.replaceAll('|', '%7C')}|링크`;
    const 링크적기 = (쪽, 주소, 글) => { if (!링크.has(주소)) 링크.set(주소, { 글, 쪽들: new Set() }); 링크.get(주소).쪽들.add(쪽); 쪽링크[쪽]?.push(`${링크열쇠(주소)}|죽은 링크`); };
    if (볼주소들.length && !못받은지도) 쪽링크['손님길.json'] = []; // 사이트맵을 못 받은 새벽에는 목록에서 빠진 쪽인지 알 수 없다
    for (const 주소 of 볼주소들) 링크적기('손님길.json', 주소, '늘 살아 있어야 하는 주소');
    for (const r of 결과들) {
      const 쪽 = r.이름.split('|').slice(0, 2).join('|');
      if (다걸음(r)) 쪽링크[쪽] ??= [];
      for (const x of r.링크) if (/^https?:/.test(x.주소)) { const u = new URL(x.주소); u.hash = ''; u.searchParams.delete('nocount'); 링크적기(쪽, u.href, x.글); }
    }
    const 링크흠 = [], 본링크 = [], 서버 = new Map(못받은지도 ? [못받은지도] : []);
    let 링크수 = 0;
    await 링크보기([...링크.keys()], (주소, v) => {
      const { 쪽들, 글 } = 링크.get(주소), 열쇠 = 링크열쇠(주소);
      링크수 += 1;
      if (/산다|없다/.test(v.상태)) 본링크.push(열쇠); // 서버가 답을 못 했거나 접속을 막은 것은 본 것이 아니다. 어제 죽어 있던 링크를 풀렸다고 하지 않는다
      if (v.상태 === '없다') 링크흠.push({ 열쇠: `${열쇠}|죽은 링크`, 종류: '죽은 링크', 글: `${[...쪽들][0].split('|')[0]}의 「${글}」 → ${v.까닭}`, 쪽들: [...쪽들] });
      if (v.상태 === '서버') 서버.set(주소, v.까닭);
    }, { 끝: 끝 - 8000 });
    // 걷는 동안 503이나 끊김이던 것은 다 걸은 뒤 다시 보아 아직도 그런 것만 남긴다
    const 걸린곳 = new Map(결과들.flatMap((r) => r.서버).filter((x) => !서버.has(x.주소)).map((x) => [x.주소, x.까닭]));
    await 나눠서([...걸린곳], 8, async ([주소, 까닭]) => { if (Date.now() > 끝 - 3000 || (await 살아있나(주소)).상태 === '서버') 서버.set(주소, 까닭); });

    const 흠들 = [...결과들.flatMap((r) => r.흠.map((x) => ({ ...x, 캡처: x.캡처 && path.join(방, x.캡처) }))), ...링크흠];
    const 걸은칸들 = [...결과들.filter(다걸음).map((r) => r.이름), ...본링크];
    const 이번 = { 흠들, 걸은칸들, 간칸들: 결과들.map((r) => r.이름), 때, 쪽링크 };
    const 견줌 = 견주기(앞상태, 이번);
    if (남기기) 원자쓰기(path.join(폴더, '상태.json'), 견주기(상태읽기(폴더), 이번).상태); // 걷는 동안 다른 세션이 적은 것을 덮지 않게 다시 읽어 그 위에 쓴다
    const 이틀전 = new Date(시작 - 48 * 3600e3).toISOString();
    const 간칸 = new Set(결과들.map((r) => r.이름));
    const 기록 = { 때, 초: Math.round((Date.now() - 시작) / 1000), 새것: 견줌.새것, 풀린것: 견줌.풀린것, 그대로: Object.entries(견줌.상태.흠).filter(([k]) => 앞상태.흠[k]).map(([열쇠, v]) => ({ 열쇠, ...v })), 한번만보임, 도구오류, 서버: [...서버].map(([주소, 까닭]) => `${주소} ${까닭}`), 링크수,
      못간칸수: 볼칸.filter((k) => !간칸.has(k.이름)).length, 밀린매일칸: 볼칸.filter((k) => 매일칸(k) && (견줌.상태.걸은때[k.이름] || 견줌.상태.시작) < 이틀전).map((k) => k.이름), 칸: 결과들.map(({ 링크: _, ...r }) => r) };
    원자쓰기(path.join(방, '기록.json'), 기록);
    for (const d of fs.readdirSync(폴더)) if (/^\d{4}(-\d{2}){5}$/.test(d) && d < 방이름(시작 - 15 * 86400e3)) fs.rmSync(path.join(폴더, d), { recursive: true, force: true });
    return { ...기록, 방 };
  } finally { process.off('unhandledRejection', 도구오류적기); browser.close().catch(() => {}); } // 다 닫히기까지 15초쯤 걸려 기다리지 않는다. 화면시험이 끝날 때 함께 끝난다
}

/* ── 부르는 법 ── */

const 쓰는법 = '쓰는 법: node tools/손님걷기.mjs --바뀐쪽 <주소나 html 파일…> | --전부 [--시간 <초>] | --지금   (덧: --길 <이름 조각> --폭 <390,820> --출력 <파일>)';

export function 인자읽기(argv) {
  const o = { 바뀐쪽: [], 전부: false, 지금: false, 시간: null, 길: null, 폭: null, 출력: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i], 값 = () => { i += 1; if (argv[i] === undefined) throw new Error(쓰는법); return argv[i]; };
    if (a === '--바뀐쪽') while (argv[i + 1] && !argv[i + 1].startsWith('--')) o.바뀐쪽.push(argv[++i]);
    else if (a === '--전부' || a === '--지금') o[a.slice(2)] = true;
    else if (a === '--시간') o.시간 = Number(값());
    else if (a === '--폭') o.폭 = 값().split(',').map(Number);
    else if (a === '--길' || a === '--출력') o[a.slice(2)] = 값();
    else throw new Error(`모르는 인자 ${a}\n${쓰는법}`);
  }
  if ([o.바뀐쪽.length > 0, o.전부, o.지금].filter(Boolean).length !== 1 || (o.시간 !== null && !(o.시간 > 0)) || o.폭?.some((v) => !폭들[v])) throw new Error(쓰는법);
  if (o.전부) o.시간 ??= 3000;
  return o;
}

/**
 * 바뀐 쪽의 주소로 목록에서 그 쪽을 지나는 길을 모두 찾는다. 질의(?lang=ko 같은 것)를 안 적은 주소면 그 쪽의 언어와 길을 다 걷는다.
 * 목록에 없으면(목록밖) 첫 화면과 누르기만 본다.
 */
export function 바뀐길들(주소들, 길들) {
  const 뼈 = (주소) => { const [쪽, 질의 = ''] = 쪽이름(주소).split('#')[0].split('?'); return [쪽.replace(/\/?(index\.html)?$/, ''), 질의]; };
  return 주소들.flatMap((주소) => {
    const [쪽, 질의] = 뼈(주소);
    const 맞나 = ([, 값]) => { const [길쪽, 길질의] = 뼈([값].flat()[0]); return 길쪽 === 쪽 && (!질의 || !길질의 || 길질의 === 질의); };
    const 찾은 = 길들.map((길) => ({ ...길, 주소: Object.fromEntries(Object.entries(길.주소).filter(맞나)) })).filter((길) => Object.keys(길.주소).length);
    return 찾은.length ? 찾은 : [{ 이름: 쪽이름(주소), 목록밖: true, 주소: { [/\/en\/|lang=en/.test(주소) ? 'en' : /\/mn\/|lang=mn/.test(주소) ? 'mn' : 'ko']: 주소 } }];
  });
}

/** 새벽에 걸을 칸들. 목록의 길은 여섯 폭 모두, 사이트맵에만 있는 쪽은 두 폭이다. 새로 낸 쪽을 목록에 적지 않아도 걷는다. */
export const 새벽칸들 = (길들, 지도주소들, 폭 = null) => [...칸들(길들, 폭 || Object.keys(폭들).map(Number)), ...칸들(바뀐길들(지도주소들, 길들).filter((g) => g.목록밖), 폭 || 기본폭)];

/** 바뀐 쪽을 걷는 데 줄 시간(초). 칸이 늘어도 한 칸에 1분쯤 돌아가게 하고, 아주 많으면 십 분에서 끊는다. */
export const 바뀐쪽시간 = (칸수, 일꾼) => Math.min(600, Math.max(115, 12 + 100 * (Math.ceil(칸수 / 일꾼) - 1)));

/** 바뀐 쪽을 볼 때 한 칸에 쓸 시간. 앞 차례들이 고루 나눠 쓰고, 마지막 차례는 흠을 확인하느라 남겨 둔 시간까지 쓴다. */
export const 칸몫초 = (시간, 칸수, 일꾼) => Math.max(20, ((시간 - 12) * 0.6) / Math.max(1, Math.ceil(칸수 / 일꾼) - 1));

/**
 * 자동화 서버가 내보내는 영수증. 실패는 새로 나온 것만 센다. 아침 점검(tools/lib/야간QA점검.js)이 걷기가 잘 돌았는지 보고, 고침 회차(tools/ci고침감시.js)가 아직 남은 흠(흠)을 맡는다.
 * 걷는쪽들('쪽|언어')에서 빠진 쪽의 흠은 다시 걸을 일이 없어 저절로 풀리지 않으니 싣지 않는다. 죽은 링크는 그 링크가 있던 쪽이 하나라도 남아 있으면 싣는다.
 * 사이트맵을 못 받아 무엇을 걷는지 모르는 밤(null)에는 빼지 않는다. 빼면 고침 회차가 다 나은 것으로 닫는다.
 */
export const 영수증 = (r, 걷는쪽들) => {
  const [새것, 그대로] = [r.새것, r.그대로].map((들) => 들.filter((x) => !걷는쪽들 || (x.쪽들 || [x.열쇠.split('|').slice(0, 2).join('|')]).some((쪽) => 걷는쪽들.has(쪽))));
  return {
    schema: 'synk-nightly-qa/v1', ranAt: r.때, durationMs: r.초 * 1000, host: os.hostname(),
    summary: { total: r.칸.length, failed: 새것.length, known: 그대로.length, resolved: r.풀린것.length, slowCount: r.칸.filter((x) => x.느림).length, skipped: r.못간칸수, late: r.밀린매일칸.length },
    failures: 흠줄(새것, '새로 깨짐'), resolved: 흠줄(r.풀린것, '풀림'), still: 흠줄(그대로, '그대로'), server: r.서버,
    흠: [...새것, ...그대로].map(({ 열쇠, 종류, 글, 글들 = [글], 폭들, 처음 = r.때, 본때 = 처음 }) => ({ 열쇠, 종류, 글, 글들, 폭들, 처음, 본때 })),
  };
};

export async function main(argv) {
  const o = 인자읽기(argv);
  if (o.지금) {
    const 흠 = Object.entries(상태읽기(기록폴더()).흠).map(([열쇠, v]) => ({ 열쇠, ...v }));
    for (const x of 흠) console.log(흠줄([x], 방이름(Date.parse(x.처음)).slice(0, 10), true)[0]);
    console.log(흠.length ? `지금 깨져 있는 것 ${흠.length}` : '지금 깨져 있는 것이 없어요');
    return 0;
  }
  const { 길: 모든길, 답: 답들, 살아있어야, 사이트맵 } = 길목록();
  const 서버들 = [], 주소들 = [];
  for (const x of o.바뀐쪽) {
    if (/^https?:/.test(x)) { 주소들.push(x); continue; }
    const s = await 정적서버(path.dirname(path.resolve(x)));
    서버들.push(s); 주소들.push(s.url + encodeURIComponent(path.basename(x)));
  }
  const 지도 = o.전부 ? await 지도읽기(사이트맵) : { 주소들: [] };
  const 모든칸 = o.전부 ? 새벽칸들(모든길, 지도.주소들, o.폭) : 칸들(바뀐길들(주소들, 모든길), o.폭 || 기본폭);
  const 남기기 = !주소들.some((x) => /^(localhost|127\.|\[::1\])/.test(new URL(x).hostname)); // 이 PC에서 띄운 화면은 날마다 견줄 것이 아니다
  const 칸모음 = new Map(모든칸.filter((k) => !o.길 || k.길.이름.includes(o.길)).map((k) => [k.이름, k])); // 같은 쪽을 두 번 적어도 한 번만 걷는다
  const 볼칸 = 차례(칸모음.values(), 남기기 ? 상태읽기(기록폴더()).간때 : {});
  const 볼주소들 = o.전부 ? [...살아있어야, ...지도.주소들] : [];
  const 한도초 = o.시간 ?? 바뀐쪽시간(볼칸.length, 일꾼수()), 칸한도초 = o.전부 ? 120 : 칸몫초(한도초, 볼칸.length, 일꾼수());
  const r = await 걷는회차({ 칸들: 볼칸, 답들, 볼주소들, 못받은지도: 지도.못받음 && [사이트맵, 지도.못받음], 한도초, 칸한도초, 남기기, 알리기: (글) => console.error(글) });
  for (const s of 서버들) await s.닫기();

  for (const 줄 of [...흠줄(r.새것, '새로 깨짐', true), ...흠줄(r.풀린것, '풀림')]) console.log(줄);
  for (const 들 of Object.values(Object.groupBy(r.서버, (s) => new URL(s).host))) console.log(`서버 사정(흠이 아님): ${들[0]}${들.length > 1 ? ` 외 같은 서버 ${들.length - 1}곳` : ''}`);
  const 사는쪽 = new Set(모든길.filter((g) => g.사는길).flatMap((g) => Object.values(g.주소).map((v) => 쪽이름([v].flat()[0]))));
  if (r.새것.some((x) => !x.처음봄 && 사는쪽.has(x.열쇠.split('|')[0]) && /안 열림|빈 화면|화면이 막힘|걸음이 끊김|눌러도 그대로|단추가 가림/.test(x.종류))) console.log('첫 화면이나 사는 길이 깨졌어요. 방금 내보낸 것 때문이면 node tools/되돌리기.js로 앞 판부터 되돌려 주세요.');
  const 목록밖 = o.전부 ? [] : [...new Set([...칸모음.values()].filter((k) => k.길.목록밖).map((k) => k.길.이름))];
  if (목록밖.length) console.log(`목록에 없는 주소라 첫 화면과 누르기만 봤어요: ${목록밖.join(', ')}`);
  const 볼것 = o.전부 ? [] : r.칸, 칸글 = (들) => 들.map((x) => `${x.이름.split('|')[0]} 폭 ${x.이름.split('|')[2]}`).join(', ');
  for (const [구간, 들] of Object.entries(Object.groupBy(볼것.filter((x) => x.덜봄.length), (x) => x.덜봄.join(', ')))) console.log(`시간이 모자라 다 못 본 것(--시간을 늘리면 봐요): ${구간}. ${칸글(들)}`);
  const 못누른것 = 볼것.filter((x) => !x.누름 && !x.덜봄.length && !x.못걸음 && !x.못엶 && !칸모음.get(x.이름)?.길.걸음들);
  if (못누른것.length) console.log(`하나도 눌러 보지 못한 곳(화면 속 틀 안은 이 도구가 보지 못해요): ${칸글(못누른것)}`);
  const 못연 = r.칸.filter((x) => x.못엶).length, 덜본 = r.칸.filter((x) => !x.못엶 && (x.덜봄.length || x.못걸음)).length;
  console.log(`걸은 칸 ${r.칸.length - 못연}${r.못간칸수 ? `(시간이 모자라 ${r.못간칸수}칸은 다음에)` : ''}${못연 ? `, 서버가 답하지 않아 못 연 칸 ${못연}` : ''}${덜본 ? `, 다 보지 못한 칸 ${덜본}` : ''}, 링크 ${r.링크수}, 새로 나온 것 ${r.새것.length}, 풀린 것 ${r.풀린것.length}, 그대로인 것 ${r.그대로.length}, ${r.초}초. 기록 ${r.방}`);
  if (o.출력) 원자쓰기(o.출력, 영수증(r, 지도.못받음 ? null : new Set([...(o.전부 ? ['손님길.json'] : []), ...[...칸모음.keys()].map((이름) => 이름.split('|').slice(0, 2).join('|'))]))); // 늘 살아 있어야 하는 주소의 링크는 길 목록 파일에서 찾은 것으로 친다
  return r.새것.length ? 1 : 0;
}

export function 명령(argv) {
  let 초 = 60;
  try { 초 = 인자읽기(argv).시간 ?? 600; } catch { /* 틀린 인자는 main이 말한다 */ }
  화면시험({ 초: 초 + 60 }, async () => { process.exitCode = await main(argv).catch((e) => { console.error(e.message); return 2; }); });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) 명령(process.argv.slice(2));
