#!/usr/bin/env node
/* 화면 마감 검사 — 화면 시안을 보이기 전에 브라우저에서 줄 맞춤 마감을 재고, 눌리는 것을 차례로 눌러 흐름 결함을 연속 스냅샷으로 잡는다(2026-12-06).
 *
 *   node tools/화면마감검사.mjs <URL 또는 로컬 HTML 파일> [--모드 모두|마감|흐름] [--폭 390,1440] [--최대클릭 25]
 *     [--제외선택자 <css>] [--캡처폴더 <폴더>] [--뿌리 <폴더>] [--한도 <초>] [--json]
 *
 *   마감: 같은 행 형제의 윗선(2px) · 셋 이상 가로 간격 편차(4px) · 같은 무리의 모서리 반경 · 상자 좌우 여백(참고) · 가로 넘침 · 글자 잘림 ·
 *         덜 만든 글(TODO · 준비 중 …) · 깨진 그림 · 가만히 있을 때 겹친 글.
 *   흐름: 처음 화면부터 눌리는 것(단추 · 링크 · 탭 · summary …)을 차례로 눌러, 누른 뒤 50 · 150 · 350ms 스냅샷을 누르기 직전과 견준다 —
 *         아무것도 안 바뀐 단추(무반응), 장면이 바뀌는 순간 겹쳐 스치는 글 · 단추(순간 겹침), 누른 뒤 드러난 덜 만든 글 · 깨진 그림, 콘솔 · 페이지 오류.
 *         다른 출처 링크 · mailto · tel, 삭제 · 결제 · 로그아웃 같은 위험 낱말, 이미 고른 탭은 누르지 않는다.
 *   로컬 파일은 그 폴더(또는 --뿌리 — /assets/…처럼 사이트 뿌리 기준 주소를 쓰는 화면)를 127.0.0.1 임시 포트에 띄워 열고, 끝나면 닫는다. 전체 시간 한도(기본 180초, 최대 20분)는 tools/lib/화면시험.cjs가 지킨다.
 *   끝 코드: 0 결함 없음 · 1 결함 있음(못 받은 자원 · 콘솔 · 페이지 오류 포함) · 2 인자 · 대상 · 브라우저 오류(124 한도 넘김).
 *   판정 계산은 tools/lib/화면마감측정.mjs(브라우저 없이 단위 시험). 출처: docs/회고/장부.md 「기획이 장으로 올릴 것」 17 · 24행.
 *   브라우저: Playwright 기본 Chromium → SYNK_CHROMIUM · CHROME_PATH → 이 PC Chrome · Edge → 리눅스 /usr/bin/chromium 차례로 연다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 줄맞춤판정, 클릭변화판정, 겹침탐지, 겹침열쇠, 미완성판정, 누름제외까닭, 끝코드, 미완성식원문 } from './lib/화면마감측정.mjs';

const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require('./lib/화면시험.cjs');

const 모드들 = ['모두', '마감', '흐름'];
const 시점들 = [50, 150, 350];
const 기본한도초 = 180, 최대한도초 = 20 * 60;

export class 인자오류 extends Error {}

export function 인자(argv) {
  const o = { 대상: null, 모드: '모두', 폭: [390, 1440], 최대클릭: 25, 제외선택자: null, 캡처폴더: null, 뿌리: null, 한도: 기본한도초, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[++i]; if (v == null || v === '') throw new 인자오류(`${a}에 값이 없다`); return v; };
    if (a === '--모드') { o.모드 = 값(); if (!모드들.includes(o.모드)) throw new 인자오류(`--모드는 ${모드들.join(' · ')} 가운데 하나`); }
    else if (a === '--폭') { o.폭 = 값().split(',').map((s) => Number(s.trim())); if (!o.폭.length || o.폭.some((w) => !Number.isInteger(w) || w < 200 || w > 4000)) throw new 인자오류('--폭은 200~4000 사이 정수(쉼표로 여럿) — 예: 390,1440'); }
    else if (a === '--최대클릭') { o.최대클릭 = Number(값()); if (!Number.isInteger(o.최대클릭) || o.최대클릭 < 0 || o.최대클릭 > 500) throw new 인자오류('--최대클릭은 0~500 정수'); }
    else if (a === '--제외선택자') o.제외선택자 = 값();
    else if (a === '--캡처폴더') o.캡처폴더 = 값();
    else if (a === '--뿌리') o.뿌리 = 값();
    else if (a === '--한도') { o.한도 = Number(값()); if (!(o.한도 > 0) || o.한도 > 최대한도초) throw new 인자오류(`--한도는 1~${최대한도초}초`); }
    else if (a === '--json') o.json = true;
    else if (a.startsWith('--')) throw new 인자오류(`모르는 인자: ${a}`);
    else if (o.대상) throw new 인자오류(`대상은 하나만: ${o.대상} · ${a}`);
    else o.대상 = a;
  }
  if (!o.대상) throw new 인자오류('대상이 없다 — node tools/화면마감검사.mjs <URL 또는 로컬 HTML 파일> [--모드 모두|마감|흐름] [--폭 390,1440] …');
  return o;
}

/* ── 로컬 파일 서버 ────────────────────────────────────────────────── */

const 꼴표 = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

/** 폴더를 127.0.0.1 임시 포트로 띄운다(폴더 밖은 내주지 않는다). → { 주소, 닫기() } */
export function 정적서버(뿌리) {
  const 바탕 = path.resolve(뿌리);
  const 서버 = http.createServer((req, res) => {
    let 경로;
    try { 경로 = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400).end(); return; }
    if (경로 === '/favicon.ico' && !fs.existsSync(path.join(바탕, 'favicon.ico'))) { res.writeHead(204).end(); return; }
    let 파일 = path.resolve(바탕, `.${경로}`);
    if (파일 !== 바탕 && !파일.startsWith(바탕 + path.sep)) { res.writeHead(403).end(); return; }
    try { if (fs.statSync(파일).isDirectory()) 파일 = path.join(파일, 'index.html'); } catch { /* 아래에서 404 */ }
    fs.readFile(파일, (err, 몸) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없음'); return; }
      res.writeHead(200, { 'content-type': 꼴표[path.extname(파일).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' }).end(몸);
    });
  });
  서버.keepAliveTimeout = 1000;
  return new Promise((resolve, reject) => {
    서버.once('error', reject);
    서버.listen(0, '127.0.0.1', () => resolve({
      주소: `http://127.0.0.1:${서버.address().port}`,
      닫기: () => new Promise((끝) => { 서버.closeAllConnections?.(); 서버.close(() => 끝()); setTimeout(끝, 2000).unref(); }),
    }));
  });
}

/* ── 브라우저 ──────────────────────────────────────────────────────── */

const 브라우저후보 = () => [
  process.env.SYNK_CHROMIUM, process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

/** 리눅스 Chromium은 임시 폴더 경로가 길면 SingletonSocket 주소가 108자를 넘어 바로 죽는다(12-06 원격 작업본 실측) — 짧은 /tmp로 돌린다. */
function 임시폴더다듬기() {
  if (process.platform !== 'linux' || os.tmpdir().length <= 60) return;
  try { fs.accessSync('/tmp', fs.constants.W_OK); process.env.TMPDIR = '/tmp'; } catch { /* 그대로 */ }
}

/** Chromium을 연다 — Playwright 기본 → 환경 변수 · 이 PC의 Chrome · Edge · 리눅스 chromium. 못 열면 던진다. */
export async function 브라우저열기() {
  임시폴더다듬기();
  const { chromium } = await import('playwright');
  const 시도 = [];
  const 먼저 = process.env.SYNK_CHROMIUM || process.env.CHROME_PATH;
  if (!먼저) {
    try { return await chromium.launch({ headless: true, timeout: 30_000 }); } catch (e) { 시도.push(`Playwright 기본: ${String(e.message).split('\n')[0]}`); }
  }
  for (const 실행파일 of 브라우저후보()) {
    if (!fs.existsSync(실행파일)) continue;
    try { return await chromium.launch({ headless: true, executablePath: 실행파일, timeout: 30_000 }); } catch (e) { 시도.push(`${실행파일}: ${String(e.message).split('\n')[0]}`); }
  }
  throw new Error(`Chromium을 못 열었다 — npx playwright install chromium 또는 SYNK_CHROMIUM=<chrome 경로>. 시도: ${시도.join(' | ') || '찾은 실행 파일 없음'}`);
}

/* ── 페이지 안 도구(문서마다 심는다) ───────────────────────────────── */

/* 이 함수는 문자열로 페이지에 심겨 브라우저에서 돈다 — 바깥 이름을 쓰지 않는다. */
function 페이지도구심기(설정) {
  if (window.__화면마감) return;
  const 번호표 = new WeakMap();
  let 다음 = 1;
  const 번호 = (el) => { if (!번호표.has(el)) 번호표.set(el, 다음++); return 번호표.get(el); };
  const 미완성 = new RegExp(설정.미완성식, 'i');
  const 해시 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
  const 쓸클래스 = (el) => [...el.classList].filter((c) => !/^(is-|has-)|^(active|selected|current|open|on|hover|focus|show|visible|hidden)$/i.test(c)).sort();
  function 선택자(el) {
    if (!(el instanceof Element)) return '';
    if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`;
    const 조각 = [];
    let 지금 = el;
    while (지금 && 지금.nodeType === 1 && 지금 !== document.documentElement) {
      if (지금.id && document.querySelectorAll(`#${CSS.escape(지금.id)}`).length === 1) { 조각.unshift(`#${CSS.escape(지금.id)}`); break; }
      let s = 지금.tagName.toLowerCase();
      const 부모 = 지금.parentElement;
      if (부모) {
        const 같은 = [...부모.children].filter((c) => c.tagName === 지금.tagName);
        if (같은.length > 1) s += `:nth-of-type(${같은.indexOf(지금) + 1})`;
      }
      조각.unshift(s);
      지금 = 부모;
    }
    return 조각.join(' > ');
  }
  const 짧은이름 = (el) => {
    const 글 = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
    return 글.length > 40 ? `${글.slice(0, 39)}…` : 글;
  };
  function 보이나(el, cs = getComputedStyle(el)) {
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || Number(cs.opacity) < 0.05) return false;
    // 닫힌 details 속 · content-visibility로 숨은 것은 상자가 있어도 안 보인다
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true })) return false;
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
      if (!d.open && !el.closest('summary')?.parentElement?.isSameNode(d)) return false;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let p = el.parentElement; p; p = p.parentElement) { const ps = getComputedStyle(p); if (ps.display === 'none' || Number(ps.opacity) < 0.05) return false; }
    return true;
  }
  const 제외됨 = (el) => Boolean(설정.제외선택자 && el.closest(설정.제외선택자));
  const 오버레이 = (el) => {
    for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.position === 'fixed' || cs.position === 'sticky') return true;
      if (p.tagName === 'DIALOG' || p.getAttribute('role') === 'dialog' || p.getAttribute('role') === 'alertdialog' || p.getAttribute('aria-modal') === 'true' || p.hasAttribute('data-겹침허용') || p.hasAttribute('data-overlay')) return true;
    }
    return false;
  };
  const 상자 = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round((r.left + scrollX) * 100) / 100, y: Math.round((r.top + scrollY) * 100) / 100, w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100 }; };
  const 대화형식 = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[role=menuitem],[role=checkbox],[role=switch],[onclick],[tabindex]:not([tabindex="-1"])';
  const 바로글 = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  function 겹침박스() {
    const 들 = [];
    for (const el of document.body ? document.body.querySelectorAll('*') : []) {
      if (들.length >= 600) break;
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'OPTION'].includes(el.tagName)) continue;
      if (!(바로글(el) || el.matches(대화형식))) continue;
      if (제외됨(el)) continue;
      const cs = getComputedStyle(el);
      if (!보이나(el, cs)) continue;
      const 조상 = [];
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) 조상.push(번호(p));
      // label과 그 안 · for로 묶인 입력은 한 몸이다
      if (el.tagName === 'INPUT' && el.labels) for (const l of el.labels) 조상.push(번호(l));
      들.push({ id: 번호(el), sel: 선택자(el), 조상, box: 상자(el), 오버레이: 오버레이(el), 글: 짧은이름(el) });
    }
    return 들;
  }

  function 찍기() {
    const 짜임 = [], 아리아 = [];
    let n = 0;
    for (const el of document.querySelectorAll('*')) {
      if (n++ > 4000) break;
      const cs = getComputedStyle(el);
      짜임.push(`${el.tagName}.${el.className && el.className.baseVal == null ? el.className : ''}|${cs.display}|${cs.visibility}|${Math.round(Number(cs.opacity) * 10)}|${el.hidden ? 1 : 0}`);
      for (const a of ['aria-selected', 'aria-expanded', 'aria-pressed', 'aria-checked', 'aria-hidden', 'aria-current', 'open', 'data-state']) if (el.hasAttribute(a)) 아리아.push(`${번호(el)}:${a}=${el.getAttribute(a)}`);
      if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) 아리아.push(`${번호(el)}:checked=${el.checked}`);
      if (el.tagName === 'DETAILS') 아리아.push(`${번호(el)}:open=${el.open}`);
    }
    const 모달 = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')].filter((el) => 보이나(el)).length;
    const 글 = document.body ? document.body.innerText : '';
    return {
      url: location.href, 구조: 해시(짜임.join('\n')), 글: 해시(글), 아리아: 해시(아리아.join('\n')), 모달, 스크롤: `${Math.round(scrollX)},${Math.round(scrollY)}`,
      박스들: 겹침박스(), 미완성: 미완성줄(글), 그림들: 그림들(),
    };
  }
  const 미완성줄 = (글) => String(글).split(/\n+/).map((s) => s.trim()).filter((s) => s && 미완성.test(s)).slice(0, 30);
  const 그림들 = () => [...document.images].filter((g) => !제외됨(g) && 보이나(g)).map((g) => ({ sel: 선택자(g), src: g.currentSrc || g.src, complete: g.complete, naturalWidth: g.naturalWidth })).slice(0, 200);

  function 측정() {
    const 요소 = [];
    const 넘친요소 = [];
    const 화면폭 = document.documentElement.clientWidth;
    for (const el of document.body ? document.body.querySelectorAll('*') : []) {
      if (요소.length >= 1500) break;
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'svg'].includes(el.tagName) || el.closest('svg')) continue;
      if (제외됨(el)) continue;
      const cs = getComputedStyle(el);
      if (!보이나(el, cs)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > 화면폭 + 1 && cs.position !== 'fixed' && 넘친요소.length < 10) {
        const 부모넘침 = el.parentElement && el.parentElement.getBoundingClientRect().right > 화면폭 + 1;
        if (!부모넘침 || el.parentElement === document.body) 넘친요소.push(선택자(el));
      }
      if (cs.display === 'inline' || cs.display === 'contents') continue;
      const 부모 = el.parentElement;
      const 형제수 = 부모 ? [...부모.children].filter((c) => c !== el && !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(c.tagName)).length : 0;
      const 반경 = Math.max(...['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => parseFloat(cs[k]) || 0));
      const 보이는상자 = (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) || cs.backgroundImage !== 'none' || parseFloat(cs.borderLeftWidth) > 0 || cs.boxShadow !== 'none';
      const 숨김 = ['hidden', 'clip'].includes(cs.overflowX) || ['hidden', 'clip'].includes(cs.overflowY) || cs.overflow === 'hidden';
      if (!형제수 && !반경 && !숨김 && !보이는상자) continue;
      if (r.width < 8 || r.height < 8) continue;
      요소.push({
        id: 번호(el), sel: 선택자(el), 태그: el.tagName.toLowerCase(), 부모: 형제수 && cs.position !== 'absolute' && cs.position !== 'fixed' ? 번호(부모) : null,
        // 클래스 · 역할이 없는 맨 요소(레이아웃 div)는 무리로 묶지 않는다
        그룹: 쓸클래스(el).length || el.getAttribute('role') ? `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}${쓸클래스(el).map((c) => `.${c}`).join('')}` : null,
        box: 상자(el), radius: 반경, padL: parseFloat(cs.paddingLeft) || 0, padR: parseFloat(cs.paddingRight) || 0, 상자: Boolean(보이는상자),
        overflowHidden: 숨김 && (바로글(el) || (el.children.length === 0 && el.textContent.trim().length > 0)),
        말줄임: cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none'),
        scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight,
      });
    }
    return { viewport: { width: 화면폭, height: innerHeight }, docScrollWidth: document.documentElement.scrollWidth, 넘친요소, 요소, ...찍기() };
  }

  /** 누를 후보 — 보이고 비활성이 아닌 대화형 요소, 문서 차례. */
  function 후보찾기() {
    const 들 = [], 본 = new Set();
    for (const el of document.querySelectorAll('a[href],button,summary,[role=button],[role=tab],[role=link],[role=menuitem],[role=switch],[role=checkbox],input[type=button],input[type=submit],input[type=checkbox],input[type=radio],[onclick]')) {
      const sel = 선택자(el);
      if (본.has(sel)) continue;
      본.add(sel);
      들.push({ sel, 글: 짧은이름(el) || el.getAttribute('title') || el.tagName.toLowerCase(), href: el.tagName === 'A' ? el.getAttribute('href') : null, 대상창: el.getAttribute('target') || null });
    }
    return 들;
  }

  /** 지금 누를 수 있나 → null 또는 까닭. */
  function 누를수있나(sel) {
    const el = document.querySelector(sel);
    if (!el) return '없어졌다';
    if (제외됨(el)) return '--제외선택자';
    if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('fieldset[disabled]')) return '비활성';
    if (!보이나(el)) return '안 보인다';
    if (el.getAttribute('role') === 'tab' && el.getAttribute('aria-selected') === 'true') return '이미 고른 탭';
    if (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') return '지금 자리';
    if (el.tagName === 'INPUT' && el.type === 'radio' && el.checked) return '이미 고른 항목';
    if (el.tagName === 'A' && el.getAttribute('href') && el.href === location.href) return '지금 주소로 가는 링크';
    return null;
  }

  function 기록시작() {
    const 기록 = { 전: 찍기(), 후들: [], 눌림: false };
    window.__화면마감기록 = 기록;
    const 잡기 = () => {
      document.removeEventListener('click', 잡기, true);
      기록.눌림 = true;
      for (const ms of 설정.시점들) setTimeout(() => { try { 기록.후들.push({ ms, ...찍기() }); } catch (e) { 기록.후들.push({ ms, 오류: String(e) }); } }, ms);
    };
    document.addEventListener('click', 잡기, true);
    return true;
  }

  window.__화면마감 = { 측정, 찍기, 후보찾기, 누를수있나, 기록시작, 기록읽기: () => window.__화면마감기록 || null };
}

/* ── 검사 ──────────────────────────────────────────────────────────── */

const 문서주소 = (u) => { try { const x = new URL(u); x.hash = ''; return x.href; } catch { return u; } };
const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
const 안전이름 = (s) => String(s).replace(/[^\w가-힣.-]+/g, '_').slice(0, 60);

async function 자리잡기(page, 주소) {
  await page.goto(주소, { waitUntil: 'load', timeout: 30_000 });
  await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true)).catch(() => {});
  await 쉼(250);
}

async function 폭검사(context, 주소, 폭, o, 콘솔) {
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const 결과 = { 폭, 마감: [], 흐름: null };
  const 대화창 = { 있음: false };
  page.on('dialog', (d) => { 대화창.있음 = true; d.dismiss().catch(() => {}); });
  // 못 받은 자원은 주소와 함께 「자원」으로 적는다(콘솔의 「Failed to load resource」 줄은 주소가 없어 버린다). 파비콘은 화면 결함이 아니다
  const 파비콘 = (u) => /\/favicon\.ico(?:[?#]|$)/i.test(u || '');
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/i.test(m.text()) && !파비콘(m.location()?.url)) 콘솔.push({ 종류: '콘솔', 폭, 글: m.text().slice(0, 300) }); });
  page.on('response', (r) => { if (r.status() >= 400 && !파비콘(r.url())) 콘솔.push({ 종류: '자원', 폭, 글: `${r.status()} ${r.url().slice(0, 240)}` }); });
  page.on('requestfailed', (r) => { if (!파비콘(r.url()) && !/ERR_ABORTED/.test(r.failure()?.errorText || '')) 콘솔.push({ 종류: '자원', 폭, 글: `${r.failure()?.errorText || '실패'} ${r.url().slice(0, 240)}` }); });
  page.on('pageerror', (e) => 콘솔.push({ 종류: '페이지오류', 폭, 글: String(e.message || e).split('\n')[0].slice(0, 300) }));
  try {
    await page.setViewportSize({ width: 폭, height: 폭 < 700 ? 844 : 900 });
    await 자리잡기(page, 주소);
    const 처음 = await page.evaluate(() => window.__화면마감.측정());
    const 처음겹침 = 겹침탐지(처음.박스들);
    if (o.모드 !== '흐름') {
      결과.마감.push(...줄맞춤판정(처음));
      결과.마감.push(...미완성판정({ 글들: 처음.미완성, 그림들: 처음.그림들 }));
      for (const x of 처음겹침) 결과.마감.push({ 종류: '겹침', 등급: '결함', 글: `가만히 있을 때 겹친다: ${x.가}(${x.가글}) ⟷ ${x.나}(${x.나글}) ${x.면적}px²`, 요소: [x.가, x.나], 값: x });
      if (o.캡처폴더) await page.screenshot({ path: path.join(o.캡처폴더, `마감_${폭}.png`), fullPage: true }).catch(() => {});
    }
    if (o.모드 !== '마감') 결과.흐름 = await 흐름검사(page, context, 주소, 폭, o, 대화창, { 처음, 처음겹침 });
  } finally {
    await page.close().catch(() => {});
  }
  return 결과;
}

async function 흐름검사(page, context, 주소, 폭, o, 대화창, { 처음, 처음겹침 }) {
  const 흐름 = { 누름: [], 제외: [], 걸림: [] };
  const 시작문서 = 문서주소(page.url());
  const 본겹침 = new Set(처음겹침.map(겹침열쇠));
  const 본미완성 = new Set(처음.미완성);
  const 본깨짐 = new Set(처음.그림들.filter((g) => g.complete && g.naturalWidth === 0).map((g) => g.sel));
  const 후보들 = await page.evaluate(() => window.__화면마감.후보찾기());
  let 누른수 = 0;
  for (const 후보 of 후보들) {
    if (누른수 >= o.최대클릭) { 흐름.제외.push({ sel: 후보.sel, 글: 후보.글, 까닭: `--최대클릭 ${o.최대클릭} 넘음` }); continue; }
    const 뺄까닭 = 누름제외까닭(후보, page.url());
    if (뺄까닭) { 흐름.제외.push({ sel: 후보.sel, 글: 후보.글, 까닭: 뺄까닭 }); continue; }
    if (문서주소(page.url()) !== 시작문서) await 자리잡기(page, 주소);
    const 못누름 = await page.evaluate((sel) => window.__화면마감.누를수있나(sel), 후보.sel).catch((e) => `확인 실패: ${String(e.message).split('\n')[0]}`);
    if (못누름) { 흐름.제외.push({ sel: 후보.sel, 글: 후보.글, 까닭: 못누름 }); continue; }
    await page.evaluate(() => window.__화면마감.기록시작());
    대화창.있음 = false;
    const 앞주소 = page.url();
    const 새창들 = [];
    const 새창받기 = (p) => { 새창들.push(p); };
    context.on('page', 새창받기);
    const 캡처 = [];
    누른수 += 1;
    let 누름오류 = null;
    const t0 = Date.now();
    try {
      await page.click(후보.sel, { timeout: 2500, noWaitAfter: true });
    } catch (e) { 누름오류 = String(e.message).split('\n')[0]; }
    if (o.캡처폴더 && !누름오류) {
      // 연속 캡처 — 누른 뒤 350ms 남짓 동안 찍을 수 있는 만큼(걸림이 없으면 지운다)
      while (Date.now() - t0 < 시점들[시점들.length - 1] + 30) {
        const f = path.join(o.캡처폴더, `흐름_${폭}_${String(누른수).padStart(2, '0')}_${String(Date.now() - t0).padStart(3, '0')}ms.png`);
        try { await page.screenshot({ path: f, timeout: 2000 }); 캡처.push(f); } catch { break; }
      }
    }
    const 남은 = 시점들[시점들.length - 1] + 120 - (Date.now() - t0);
    if (남은 > 0) await 쉼(남은);
    context.off('page', 새창받기);
    for (const p of 새창들) await p.close().catch(() => {});
    if (누름오류) { 흐름.제외.push({ sel: 후보.sel, 글: 후보.글, 까닭: `못 누름: ${누름오류}` }); continue; }
    const 기록 = await page.evaluate(() => window.__화면마감.기록읽기()).catch(() => null);
    const 이동 = 문서주소(page.url()) !== 문서주소(앞주소) || !기록;
    const 판정 = 클릭변화판정(기록?.전, 기록?.후들 || [], { 이동, 대화창: 대화창.있음, 새창: 새창들.length > 0 });
    const 줄 = { sel: 후보.sel, 글: 후보.글, 반응: 판정.반응, 바뀐것: [...new Set(판정.바뀐것.map((x) => x.칸))], 첫반응ms: 판정.첫반응ms };
    흐름.누름.push(줄);
    const 이번걸림 = [];
    if (!판정.반응) 이번걸림.push({ 종류: '무반응', 등급: '결함', 글: `눌러도 아무 일이 없다: ${후보.글 ? `「${후보.글}」 ` : ''}${후보.sel}`, 요소: [후보.sel], 값: { 시점: 시점들 } });
    for (const 후 of 기록?.후들 || []) {
      if (!Array.isArray(후.박스들)) continue;
      for (const x of 겹침탐지(후.박스들)) {
        const k = 겹침열쇠(x);
        if (본겹침.has(k)) continue;
        본겹침.add(k);
        이번걸림.push({ 종류: '겹침', 등급: '결함', 글: `「${후보.글}」을 누른 뒤 ${후.ms}ms에 겹친다: ${x.가}(${x.가글}) ⟷ ${x.나}(${x.나글}) ${x.면적}px²`, 요소: [x.가, x.나], 값: { ...x, ms: 후.ms, 누른것: 후보.sel } });
      }
    }
    const 마지막 = (기록?.후들 || []).filter((h) => Array.isArray(h.미완성)).pop();
    if (마지막) {
      const 새글 = 마지막.미완성.filter((s) => !본미완성.has(s)); 새글.forEach((s) => 본미완성.add(s));
      const 새그림 = 마지막.그림들.filter((g) => g.complete && g.naturalWidth === 0 && !본깨짐.has(g.sel)); 새그림.forEach((g) => 본깨짐.add(g.sel));
      for (const x of 미완성판정({ 글들: 새글, 그림들: 새그림 })) 이번걸림.push({ ...x, 글: `「${후보.글}」을 누른 뒤 ${x.글}`, 값: { ...x.값, 누른것: 후보.sel } });
    }
    if (o.캡처폴더 && !이번걸림.length) for (const f of 캡처) fs.rmSync(f, { force: true });
    else if (캡처.length) for (const x of 이번걸림) x.캡처 = 캡처.map((f) => path.basename(f));
    흐름.걸림.push(...이번걸림);
  }
  return 흐름;
}

export async function 검사(o, { 출력 = console } = {}) {
  let 서버 = null, browser = null;
  let 주소 = o.대상;
  if (!/^https?:\/\//i.test(o.대상)) {
    const 파일 = o.대상.startsWith('file:') ? fileURLToPath(o.대상) : path.resolve(o.대상);
    if (!fs.existsSync(파일) || !fs.statSync(파일).isFile()) throw new 인자오류(`대상 파일이 없다: ${o.대상}`);
    const 바탕 = path.resolve(o.뿌리 || path.dirname(파일));
    const 상대 = path.relative(바탕, 파일);
    if (상대.startsWith('..') || path.isAbsolute(상대)) throw new 인자오류(`대상 파일이 --뿌리 밖이다: ${o.대상}`);
    서버 = await 정적서버(바탕);
    주소 = `${서버.주소}/${상대.split(path.sep).map(encodeURIComponent).join('/')}`;
  }
  if (o.캡처폴더) fs.mkdirSync(o.캡처폴더, { recursive: true });
  const 콘솔 = [];
  const 결과들 = [];
  try {
    browser = await 브라우저열기();
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    await context.addInitScript({ content: `(${페이지도구심기.toString()})(${JSON.stringify({ 미완성식: 미완성식원문, 시점들, 제외선택자: o.제외선택자 })});` });
    for (const 폭 of o.폭) 결과들.push(await 폭검사(context, 주소, 폭, o, 콘솔));
    await context.close().catch(() => {});
  } finally {
    if (browser) await 닫기(browser);
    if (서버) await 서버.닫기();
  }
  const 걸림 = [];
  for (const r of 결과들) {
    for (const x of r.마감) 걸림.push({ 폭: r.폭, ...x });
    for (const x of r.흐름?.걸림 || []) 걸림.push({ 폭: r.폭, ...x });
  }
  const 오류 = [];
  const 본 = new Set();
  const 머리 = { 콘솔: '콘솔 오류', 페이지오류: '페이지 오류', 자원: '못 받은 자원' };
  for (const c of 콘솔) { const k = `${c.종류}|${c.글}`; if (본.has(k)) continue; 본.add(k); 오류.push({ 종류: c.종류, 등급: '결함', 폭: c.폭, 글: `${머리[c.종류]}: ${c.글}${c.종류 === '자원' && !/^https?:/i.test(o.대상) && !o.뿌리 ? ' (사이트 뿌리 기준 주소면 --뿌리 <폴더>)' : ''}`, 요소: [], 값: {} }); }
  걸림.push(...오류);
  const 결과 = { 대상: o.대상, 주소: 서버 ? '(로컬 파일 임시 서버)' : 주소, 모드: o.모드, 폭: o.폭, 결함: 걸림.filter((x) => x.등급 === '결함'), 참고: 걸림.filter((x) => x.등급 !== '결함'),
    흐름: 결과들.filter((r) => r.흐름).map((r) => ({ 폭: r.폭, 누름: r.흐름.누름, 제외: r.흐름.제외 })), 끝코드: 끝코드(걸림) };
  if (o.json) 출력.log(JSON.stringify(결과, null, 1));
  else 보고(결과, 출력);
  return 결과;
}

function 보고(r, 출력) {
  출력.log(`화면 마감 검사 · ${r.대상} · 모드 ${r.모드} · 폭 ${r.폭.join(', ')}`);
  for (const f of r.흐름) 출력.log(`  흐름 ${f.폭}px: 누름 ${f.누름.length}(무반응 ${f.누름.filter((x) => !x.반응).length}) · 안 누름 ${f.제외.length}`);
  if (!r.결함.length) 출력.log('  결함 없음');
  for (const x of r.결함) 출력.log(`  ✗ [${x.폭 ?? '-'}px · ${x.종류}] ${x.글}${x.캡처 ? ` (캡처 ${x.캡처.length}장)` : ''}`);
  for (const x of r.참고) 출력.log(`  · [${x.폭 ?? '-'}px · ${x.종류} · 참고] ${x.글}`);
  출력.log(r.끝코드 ? `결함 ${r.결함.length}건 — 고친 뒤 다시 돌린다` : '통과');
}

async function 실행(argv) {
  let o;
  try { o = 인자(argv); } catch (e) { console.error(e.message); process.exitCode = 2; return; }
  try {
    const r = await 검사(o);
    process.exitCode = r.끝코드;
  } catch (e) {
    console.error(e instanceof 인자오류 ? e.message : `실행 오류: ${e.message}`);
    process.exitCode = 2;
  }
}

const 직접 = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (직접) {
  const argv = process.argv.slice(2);
  let 한도 = 기본한도초;
  try { 한도 = 인자(argv).한도; } catch { /* 실행()이 알리고 2로 끝낸다 */ }
  화면시험({ 초: 한도 }, () => 실행(argv));
}
