#!/usr/bin/env node
/**
 * 체험스모크 — 공개 체험 화면을 실제 브라우저(Playwright)로 모바일(390x844) · 데스크톱(1440x900)에서 눌러 보며
 * 객관 결함 네 가지만 빠르게 잡는다(2026-12-06, 아스트라 · 페이블 축소안). 줄 맞춤 · 여백 같은 주관 계측은 하지 않는다.
 *
 *   node tools/체험스모크.mjs [--대상 <shift-one-task|shift-lectures|lab-idioms|pulse-fit|path-check|전부>] [--url <직접 주소>]
 *                            [--로컬 <폴더> [--빈자리 <https 주소> [--지운것 <목록 json>]]] [--뷰포트 <mobile|desktop|both>] [--시간 <초>] [--json]
 *
 *   잡는 것: ① 런타임 오류(pageerror · console.error — 클립보드 권한 거부 같은 무해한 외부 원인은 「참고」로 따로)
 *           ② 네트워크 오류(필수 HTML · JS · CSS · 글꼴의 4xx/5xx — 그 밖의 자원은 「참고」)
 *           ③ 무반응 클릭 · 흐름 단절(기대한 다음 요소나 상태 변화가 시간 안에 안 나타남)
 *           ④ 넘침 · 잘림(문서 가로 넘침, 또는 overflow: hidden으로 글자가 잘린 보이는 button · a)
 *   --로컬 <폴더>: 127.0.0.1 임시 정적 서버로 그 폴더를 바로 본다(공개 전 사전 점검). 끝나면 서버를 닫는다.
 *     shift-lectures(synk.im/ai/)는 폴더에 ai/index.html이 있으면(짓기.mjs 출력 폴더) 그 /ai/를, 없으면 폴더 첫 쪽을 본다.
 *   --빈자리 <https 주소>: --로컬 폴더에 없는 파일만 그 공개 주소에서 읽어 준다. 홈처럼 다른 묶음의 공용 스크립트를 부르는 쪽을 폴더째 볼 때 쓴다
 *     (문지기 tools/문지기.js가 https://synk.im을 준다). 폴더에 있는 파일은 늘 폴더 것이고, 공개본에도 없으면 그대로 404라 빠진 파일은 전처럼 잡힌다.
 *     html 문서는 채우지 않는다. 이번 변경이 지운 파일은 공개본에 아직 있으므로, 그 경로들(/로 시작하는 글의 json 배열)을 --지운것으로 주면 404로 둔다.
 *   --url · --로컬을 대상 하나와 함께 주면 그 대상의 시나리오로, 대상 없이(또는 전부로) 주면 기본 시나리오(첫 버튼을 눌러 화면이 바뀌나)로 본다.
 *   공개 주소에는 ?nocount=1을 붙여 방문 집계를 늘리지 않는다. 읽기 요청(GET · HEAD · OPTIONS)만 보내고 POST · PUT · PATCH · DELETE는 막는다
 *   (운영 양식을 실제로 제출하지 않게). 결과의 url에는 쿼리 · 아이디 · 비밀번호를 빼고 남긴다.
 *   브라우저: SYNK_SMOKE_BROWSER_PATH → Playwright 기본 chromium → chrome 채널 → msedge 채널 → 표준 Chrome · Chromium 경로 차례로 찾는다.
 *   전체 시간 한도(기본 180초)를 넘으면 브라우저 · 서버를 닫고 끝낸다(tools/lib/화면시험.cjs).
 *   끝 코드: 0 결함 없음 · 1 결함 있음 · 2 쓰는 법 · 도구 오류(브라우저를 못 띄움 포함) · 124 시간 한도.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require('./lib/화면시험.cjs');

export const 대상주소 = Object.freeze({
  'shift-one-task': 'https://synk.im/shift/ai-one-task/',
  'shift-lectures': 'https://synk.im/ai/',
  'lab-idioms': 'https://synk.im/korean/idioms/',
  'pulse-fit': 'https://synk.im/studio/fit/',
  'path-check': 'https://synk.im/study-abroad/check/',
});
export const 뷰포트들 = Object.freeze({ mobile: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } });
export const 기본한도초 = 180;
const 단계한도ms = 8000;
const 쓰는법 = '쓰는 법: node tools/체험스모크.mjs [--대상 <shift-one-task|shift-lectures|lab-idioms|pulse-fit|path-check|전부>] [--url <주소>] [--로컬 <폴더> [--빈자리 <https 주소> [--지운것 <목록 json>]]] [--뷰포트 <mobile|desktop|both>] [--시간 <초>] [--json]';

class 쓰는법오류 extends Error {}

/** 인자를 읽는다. 돌려줌: { 대상: [이름…] | ['기본'], url, 로컬, 뷰포트: ['mobile', 'desktop'], 한도초, json } */
export function 인자읽기(argv) {
  const o = { 대상이름: '전부', url: null, 로컬: null, 빈자리: null, 지운것: null, 뷰포트이름: 'both', 한도초: 기본한도초, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[i + 1]; i += 1; if (v === undefined || v === '' || String(v).startsWith('--')) throw new 쓰는법오류(`${a} 뒤에 값을 준다\n${쓰는법}`); return String(v); };
    if (a === '--대상') o.대상이름 = 값();
    else if (a === '--url') o.url = 값();
    else if (a === '--로컬') o.로컬 = 값();
    else if (a === '--빈자리') o.빈자리 = 값();
    else if (a === '--지운것') o.지운것 = 값();
    else if (a === '--뷰포트') o.뷰포트이름 = 값();
    else if (a === '--시간') { const n = Number(값()); if (!Number.isFinite(n) || n <= 0 || n > 3600) throw new 쓰는법오류('--시간은 1~3600초'); o.한도초 = n; }
    else if (a === '--json') o.json = true;
    else throw new 쓰는법오류(`모르는 인자: ${a}\n${쓰는법}`);
  }
  if (o.대상이름 !== '전부' && !Object.hasOwn(대상주소, o.대상이름)) throw new 쓰는법오류(`--대상은 ${Object.keys(대상주소).join(' · ')} · 전부 가운데 하나: ${o.대상이름}`);
  if (!['mobile', 'desktop', 'both'].includes(o.뷰포트이름)) throw new 쓰는법오류(`--뷰포트는 mobile · desktop · both: ${o.뷰포트이름}`);
  if (o.url && o.로컬) throw new 쓰는법오류('--url과 --로컬은 하나만 준다');
  if (o.빈자리) {
    if (!o.로컬) throw new 쓰는법오류('--빈자리는 --로컬과 함께 준다');
    let u; try { u = new URL(o.빈자리); } catch { throw new 쓰는법오류(`--빈자리가 주소가 아니다: ${o.빈자리}`); }
    if (u.protocol !== 'https:') throw new 쓰는법오류('--빈자리는 https 주소만');
    o.빈자리 = u.origin;
  }
  if (o.지운것) {
    if (!o.빈자리) throw new 쓰는법오류('--지운것은 --빈자리와 함께 준다');
    let v; try { v = JSON.parse(fs.readFileSync(o.지운것, 'utf8')); } catch (e) { throw new 쓰는법오류(`--지운것 목록을 못 읽었다: ${e.message}`); }
    if (!Array.isArray(v) || !v.every((p) => typeof p === 'string' && p.startsWith('/'))) throw new 쓰는법오류('--지운것은 /로 시작하는 경로의 json 배열이다');
    o.지운것 = v;
  }
  if (o.url) {
    let u; try { u = new URL(o.url); } catch { throw new 쓰는법오류(`--url이 주소가 아니다: ${o.url}`); }
    if (!/^https?:$/.test(u.protocol)) throw new 쓰는법오류('--url은 http · https 주소만');
  }
  const 하나 = o.대상이름 !== '전부';
  const 대상 = (o.url || o.로컬) ? [하나 ? o.대상이름 : '기본'] : (하나 ? [o.대상이름] : Object.keys(대상주소));
  const 뷰포트 = o.뷰포트이름 === 'both' ? ['mobile', 'desktop'] : [o.뷰포트이름];
  return { 대상, url: o.url, 로컬: o.로컬, ...(o.빈자리 && { 빈자리: o.빈자리 }), ...(o.지운것 && { 지운것: o.지운것 }), 뷰포트, 한도초: o.한도초, json: o.json };
}

/** 공개 주소에 ?nocount=1을 붙인다(방문 집계를 늘리지 않게). 로컬 · 127.0.0.1 주소는 그대로. */
export function 시험주소(주소) {
  const u = new URL(주소);
  if (['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return u.href;
  if (!u.searchParams.has('nocount')) u.searchParams.set('nocount', '1');
  return u.href;
}

/** 결과에 남길 주소 — 아이디 · 비밀번호 · 쿼리 · 프래그먼트(토큰이 들 수 있다)를 빼고 origin + pathname만. 주소가 아니면 빈 글(r2 GA13). */
export function 주소정리(주소) {
  try { const u = new URL(주소); return `${u.origin}${u.pathname}`; } catch { return ''; }
}

/** 보내도 되는 읽기 요청 메서드. 그 밖(POST · PUT · PATCH · DELETE …)은 막는다. */
export const 읽기메서드 = Object.freeze(['GET', 'HEAD', 'OPTIONS']);

/**
 * 무해한 외부 원인의 콘솔 오류인가(클립보드 권한 거부 · 문서 초점 없음 · 자원 실패 중복 줄). 무해면 그 까닭, 아니면 null.
 * 권한 문구가 있어도 TypeError · ReferenceError · SyntaxError(예: navigator.clipboard가 없음)는 화면 코드 결함이라 무해로 보지 않는다.
 */
export function 콘솔오류무해(글) {
  const t = String(글 || '');
  if (/NotAllowedError|Write permission denied|Document is not focused|Permissions policy/i.test(t) && !/TypeError|ReferenceError|SyntaxError/.test(t)) return '클립보드 권한(브라우저 정책)';
  // 자원 실패는 네트워크 검사가 따로 본다(필수 자원이면 거기서 결함).
  if (/^Failed to load resource:/i.test(t)) return '자원 실패(네트워크 검사에서 따로 봄)';
  return null;
}

/** 필수 자원(문서 · 스크립트 · 스타일 · 글꼴)인가. */
export const 필수자원 = (종류) => ['document', 'script', 'stylesheet', 'font'].includes(종류);

/**
 * 넘침 · 잘림 판정(순수). 측정 = { scrollWidth, innerWidth, 요소들: [{ 태그, 글, scrollWidth, clientWidth, overflowX, overflow, textOverflow }] }
 * 요소들은 브라우저에서 이미 「보이는 button · a」만 모은 것이다. 돌려줌: 결함 배열.
 */
export function 넘침판정(측정) {
  const 결함 = [];
  if (!측정) return 결함;
  if (Number(측정.scrollWidth) > Number(측정.innerWidth) + 2) 결함.push({ 종류: '넘침', 글: `문서가 가로로 넘친다(scrollWidth ${측정.scrollWidth} > 창 ${측정.innerWidth})` });
  for (const e of Array.isArray(측정.요소들) ? 측정.요소들 : []) {
    const 숨김 = [e.overflowX, e.overflow].some(v => /hidden|clip/.test(String(v || '')));
    if (숨김 && Number(e.scrollWidth) > Number(e.clientWidth) + 4) {
      결함.push({ 종류: '넘침', 글: `${e.태그} 글자가 잘린다(scrollWidth ${e.scrollWidth} > clientWidth ${e.clientWidth}${/ellipsis/.test(String(e.textOverflow || '')) ? ' · 말줄임' : ''}): 「${String(e.글 || '').replace(/\s+/g, ' ').trim().slice(0, 40)}」` });
    }
  }
  return 결함;
}

/** 결과 요약(순수). 결과들 = [{ 대상, 뷰포트, 결함: [...], 참고: [...] }] */
export function 결과요약(결과들) {
  const 종류들 = ['런타임', '네트워크', '흐름', '넘침'];
  const 결함수 = Object.fromEntries(종류들.map(k => [k, 0]));
  for (const r of 결과들) for (const d of r.결함 || []) if (d.종류 in 결함수) 결함수[d.종류] += 1;
  const 실패 = 결과들.filter(r => (r.결함 || []).length);
  return {
    전체: 결과들.length, 통과: 결과들.length - 실패.length, 실패: 실패.length, 결함수,
    끝코드: 실패.length ? 1 : 0,
    줄: 결과들.map(r => `${(r.결함 || []).length ? '✗' : '✓'} ${r.대상} · ${r.뷰포트}${(r.결함 || []).length ? ` — ${r.결함.map(d => `[${d.종류}]${d.단계 ? ` ${d.단계}:` : ''} ${d.글}`).join(' / ')}` : ''}${(r.참고 || []).length ? ` (참고 ${r.참고.length})` : ''}`),
  };
}

/* ── 브라우저 · 서버 ─────────────────────────────────────────────────── */

const 표준경로 = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];

/**
 * 브라우저 프로세스의 환경. 리눅스 · 맥에서 임시 폴더 경로가 길면 Chromium이 「Socket path too long」(SingletonSocket, 유닉스 소켓 108바이트)으로
 * 바로 죽는다(12-06 리눅스 워커 실측) — 그때만 브라우저 쪽 TMPDIR을 /tmp로 짧게 준다. 이 도구의 node 프로세스 환경은 건드리지 않는다.
 */
export function 브라우저환경({ env = process.env, 플랫폼 = process.platform, 임시 = os.tmpdir(), 있나 = fs.existsSync } = {}) {
  if (플랫폼 === 'win32' || Buffer.byteLength(임시) <= 50 || !있나('/tmp')) return undefined;
  return { ...env, TMPDIR: '/tmp' };
}

/** 띄워 볼 순서. 환경 변수 경로가 있으면 그것만 먼저. */
export function 브라우저후보({ env = process.env, 있나 = fs.existsSync, 플랫폼 = process.platform, 임시 = os.tmpdir() } = {}) {
  const 환경 = 브라우저환경({ env, 플랫폼, 임시, 있나 });
  const 후보 = [];
  if (env.SYNK_SMOKE_BROWSER_PATH) 후보.push({ 이름: 'SYNK_SMOKE_BROWSER_PATH', 옵션: { headless: true, executablePath: env.SYNK_SMOKE_BROWSER_PATH } });
  후보.push({ 이름: 'playwright chromium', 옵션: { headless: true } });
  후보.push({ 이름: 'chrome 채널', 옵션: { headless: true, channel: 'chrome' } });
  후보.push({ 이름: 'msedge 채널', 옵션: { headless: true, channel: 'msedge' } });
  for (const p of 표준경로) if (있나(p)) 후보.push({ 이름: path.basename(p), 옵션: { headless: true, executablePath: p } });
  return 환경 ? 후보.map(c => ({ ...c, 옵션: { ...c.옵션, env: 환경 } })) : 후보;
}

/** 후보를 차례로 띄운다. 모두 실패하면 까닭을 모아 던진다. */
export async function 브라우저열기(chromium, 덧 = {}) {
  const 실패 = [];
  for (const c of 브라우저후보(덧)) {
    try { return { browser: await chromium.launch(c.옵션), 이름: c.이름 }; } catch (e) { 실패.push(`${c.이름}: ${String(e?.message || e).split('\n')[0].slice(0, 160)}`); }
  }
  throw new Error(`브라우저를 띄우지 못했다 — SYNK_SMOKE_BROWSER_PATH로 Chrome · Chromium 경로를 준다\n  ${실패.join('\n  ')}`);
}

const 형식 = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8' };

/** 로컬 폴더 안에서 대상이 사는 하위 경로(있을 때만). shift-lectures 는 짓기.mjs 출력 폴더의 ai/ 다. */
const 로컬하위 = Object.freeze({ 'shift-lectures': 'ai/' });
export function 로컬바탕(서버주소, 폴더, 대상, 있나 = fs.existsSync) {
  const 하위 = Object.hasOwn(로컬하위, 대상) ? 로컬하위[대상] : '';
  return 하위 && 있나(path.join(path.resolve(폴더), 하위, 'index.html')) ? new URL(하위, 서버주소).href : 서버주소;
}

/** 폴더에 없는 파일을 공개본에서 한 번 읽는다(문서는 빼고 읽기만). 못 받으면 한 번 더 해 보고 그 상태를 그대로 돌려준다. */
async function 공개본읽기(빈자리, 길) {
  for (let i = 0; ; i += 1) {
    try {
      const r = await fetch(`${빈자리}${길.split('/').map(encodeURIComponent).join('/')}`, { redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (r.ok || r.status < 500 || i) return { 상태: r.status, 형식: r.headers.get('content-type'), 몸: Buffer.from(await r.arrayBuffer()) };
    } catch { if (i) return { 상태: 502, 형식: 'text/plain', 몸: Buffer.from('공개본을 못 읽었다') }; }
  }
}

/** 폴더를 127.0.0.1 임의 포트로 낸다. 폴더 밖으로 나가는 경로는 막는다. 빈자리를 주면 폴더에 없는 파일만 그 주소에서 읽어 준다(html 문서와 지운것은 빼고). 돌려줌: { url, 닫기() } */
export async function 정적서버(폴더, { 빈자리 = null, 지운것 = [] } = {}) {
  const 받아둠 = new Map(), 지움 = new Set(지운것);
  const 뿌리 = fs.realpathSync(path.resolve(폴더));
  if (!fs.statSync(뿌리).isDirectory()) throw new Error('--로컬은 폴더다');
  const 서버 = http.createServer((req, res) => {
    let 길;
    try { 길 = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400).end(); return; }
    let 파일 = path.join(뿌리, 길);
    if (길.endsWith('/')) 파일 = path.join(파일, 'index.html');
    let 실제;
    try { 실제 = fs.realpathSync(파일); } catch {
      const 없음 = () => res.writeHead(404, { 'content-type': 'text/plain' }).end('없음');
      if (!빈자리 || !['GET', 'HEAD'].includes(req.method) || !path.posix.extname(길) || /\.html?$/i.test(길) || 지움.has(길) || 길.split('/').includes('..')) { 없음(); return; }
      if (!받아둠.has(길)) 받아둠.set(길, 공개본읽기(빈자리, 길));
      받아둠.get(길).then((r) => res.writeHead(r.상태, { 'content-type': r.형식 || 'application/octet-stream', 'cache-control': 'no-store' }).end(r.몸), 없음);
      return;
    }
    if (실제 !== 뿌리 && !실제.startsWith(뿌리 + path.sep)) { res.writeHead(403).end(); return; }
    if (fs.statSync(실제).isDirectory()) {
      // 한글 폴더 이름을 그대로 Location에 넣으면 ERR_INVALID_CHAR로 서버가 죽는다 — 조각마다 인코딩하고 쿼리는 잇는다.
      const 쿼리 = new URL(req.url, 'http://127.0.0.1').search;
      res.writeHead(301, { location: `${길.split('/').map(encodeURIComponent).join('/')}/${쿼리}` }).end(); return;
    }
    res.writeHead(200, { 'content-type': 형식[path.extname(실제).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(실제).pipe(res);
  });
  await new Promise((ok, no) => { 서버.once('error', no); 서버.listen(0, '127.0.0.1', ok); });
  const { port } = 서버.address();
  return { url: `http://127.0.0.1:${port}/`, 닫기: () => new Promise(ok => { 서버.closeAllConnections?.(); 서버.close(() => ok()); }) };
}

/* ── 시나리오 ────────────────────────────────────────────────────────── */

/** 화면 글의 짧은 지문 — 누른 뒤 상태가 바뀌었나를 본다. */
const 화면지문 = (page) => page.evaluate(() => {
  const b = document.body; if (!b) return '';
  const 입력 = [...document.querySelectorAll('input, textarea, select')].map(e => e.value).join('|');
  return `${b.innerText.length}:${b.querySelectorAll('*').length}:${b.innerText.slice(0, 400)}:${입력.slice(0, 200)}:${[...document.querySelectorAll('[aria-pressed="true"], [aria-checked="true"], .on, [open]')].length}`;
});

/** 누른 뒤 화면 지문이 바뀔 때까지 기다린다(무반응 클릭 잡기). */
async function 바뀜기다리기(page, 누르기, ms = 단계한도ms) {
  const 앞 = await 화면지문(page);
  await 누르기();
  await page.waitForFunction((a) => {
    const b = document.body; if (!b) return false;
    const 입력 = [...document.querySelectorAll('input, textarea, select')].map(e => e.value).join('|');
    const 지금 = `${b.innerText.length}:${b.querySelectorAll('*').length}:${b.innerText.slice(0, 400)}:${입력.slice(0, 200)}:${[...document.querySelectorAll('[aria-pressed="true"], [aria-checked="true"], .on, [open]')].length}`;
    return 지금 !== a;
  }, 앞, { timeout: ms });
}

/**
 * SHIFT 출강 메일 선택 판정(순수 함수). 선택 배너가 보이고 글이 「선택한 X: <이름>」과 같으며,
 * 큰 메일 주소와 「메일 바로 쓰기」의 제목이 「<제목머리><이름>」(기본 「SHIFT 출강 문의: 」, synk.im/ai/는 「AI 출강 문의: 」)과 정확히 같고
 * 본문 첫 줄이 배너 글과 같아야 참이다.
 * 공통 접두어만 맞고 다른 과정이나 포맷 이름이 남은 경우를 놓치지 않는다.
 */
export function 메일선택맞나({ 숨김, 배너, hero, btn } = {}, 글, 주소 = 'hello@synk.im', { 제목머리 = 'SHIFT 출강 문의: ', 단일링크 = false } = {}) {
  const 이름 = /^선택한 [^:]+: (.+)$/.exec(글 || '')?.[1];
  if (!이름 || 숨김 !== false || 배너 !== 글) return false;
  for (const href of 단일링크 ? [btn] : [hero, btn]) {
    let u;
    try { u = new URL(href || ''); } catch { return false; }
    if (!String(href).startsWith(`mailto:${주소}?`)) return false;
    if (u.searchParams.get('subject') !== `${제목머리}${이름}`) return false;
    // 본문 줄바꿈은 RFC 6068의 \r\n이든 \n이든 첫 줄만 본다
    if ((u.searchParams.get('body') ?? '').split(/\r?\n/)[0] !== 글) return false;
  }
  return true;
}

/**
 * SHIFT 출강 「메일 주소 복사」 확인. 클립보드 쓰기가 실제로 끝났을 때(또는 대체 복사가 참을 돌려줄 때)만 복사한 글을 기록하고,
 * 단추 글이 「복사했습니다」이고 기록한 글이 기대 주소일 때만 통과한다. 「복사할 수 없습니다」는 실패다.
 * 덧: { 단추(선택자), 실패(실패 알림 글 정규식) } — synk.im/ai/는 #copyBtn, 「직접 복사: hello@synk.im」.
 */
export async function 메일복사확인(page, 기대 = 'hello@synk.im', ms = 단계한도ms, { 단추: 단추선택 = '[data-qa=inq-copy]', 실패 = /복사할 수 없습니다/ } = {}) {
  // 클립보드 읽기 권한은 주지 않으므로 화면이 넘긴 글을 가로채 본다.
  await page.evaluate(() => {
    window.__스모크복사 = undefined;
    const 원래 = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    if (navigator.clipboard) {
      navigator.clipboard.writeText = (t) => (원래 ? 원래(t) : Promise.reject(new Error('없음'))).then((v) => { window.__스모크복사 = t; return v; });
    }
    const 원래명령 = document.execCommand.bind(document);
    document.execCommand = (c, ...a) => {
      const 됨 = 원래명령(c, ...a);
      if (c === 'copy' && 됨 === true) window.__스모크복사 ??= document.activeElement?.value;
      return 됨;
    };
  });
  const 단추 = page.locator(단추선택);
  await 단추.scrollIntoViewIfNeeded();
  await 단추.click();
  const 알림 = await (await page.waitForFunction(([선택, 실패원본]) => {
    const t = document.querySelector(선택)?.textContent || '';
    return /복사했습니다/.test(t) || new RegExp(실패원본).test(t) ? t : false;
  }, [단추선택, 실패.source], { timeout: ms })).jsonValue();
  if (!/복사했습니다/.test(알림)) throw new Error(`메일 주소 복사가 실패했다: 단추 글 「${String(알림).slice(0, 40)}」`);
  const 복사 = await page.evaluate(() => window.__스모크복사);
  if (복사 !== 기대) throw new Error(`복사한 글이 메일 주소가 아니다: ${String(복사).slice(0, 40)}`);
}

export const 시나리오 = {
  async 기본(page, 단계, 맥락) {
    await 단계('첫 화면', () => page.locator('body').waitFor());
    // <form> 제출 단추(GET/POST)는 운영 양식 제출을 일으킬 수 있어 일반 단추만 누른다(r2 GA12).
    const 버튼 = page.locator('[data-smoke-click]:visible, button[type="button"]:visible, [role="button"]:visible, button:not(form button):not([type="submit"]):visible').first();
    if (await 버튼.count()) { await 단계('첫 버튼 누르기', () => 바뀜기다리기(page, () => 버튼.click())); return; }
    // 단추가 없어도 보이는 링크나 양식 단추가 있으면 갈 곳이 있는 화면이다(양식 제출·외부 이동은 누르지 않는다).
    if (await page.locator('a[href]:visible, form button:visible').count()) return;
    // 빈 화면 · 「준비 중」 화면이 결함 0으로 통과하지 않게 흐름 결함으로 남긴다(12-06 GPT 검수 GA11).
    맥락?.결함.push({ 종류: '흐름', 단계: '첫 버튼 찾기', 글: '화면에 누를 수 있는 단추나 링크가 없다' });
  },
  async 'shift-one-task'(page, 단계, 맥락) {
    await 단계('첫 화면', () => page.getByRole('button', { name: '내 업무로 시작하기' }).waitFor());
    await 단계('「내 업무로 시작하기」', async () => { await page.getByRole('button', { name: '내 업무로 시작하기' }).click(); await page.getByRole('radio').first().waitFor(); });
    await 단계('직군 고르기', async () => { await page.getByRole('radio').first().click(); await page.locator('button.task').first().waitFor(); });
    await 단계('업무 고르기', async () => { await page.locator('button.task').first().click(); await page.getByRole('button', { name: '예시로 채우기' }).waitFor(); });
    await 단계('「예시로 채우기」', async () => { await page.getByRole('button', { name: '예시로 채우기' }).click(); await page.getByRole('button', { name: '입력 초기화' }).waitFor(); });
    await 단계('「프롬프트 복사하기」', async () => { await page.getByRole('button', { name: '프롬프트 복사하기' }).click(); await page.locator('#m-before').waitFor(); });
    await 단계('시간 입력', async () => { await page.locator('#m-before').fill('40'); await page.locator('#m-after').fill('15'); });
    await 단계('「단축 시간 확인하기」', async () => { await page.getByRole('button', { name: '단축 시간 확인하기' }).click(); await page.locator('section.done').waitFor(); });
    // 앞 단계가 끊겼으면 단계가 건너뛰어 거짓 결함을 덧붙이지 않는다.
    await 단계('다음 도움 링크', async () => {
      const 링크 = await page.locator('section.done a[href*="synk.im/ai"]').count();
      맥락.확인.다음도움링크 = 링크 > 0;
      if (!링크) throw new Error('완료 화면에 AI 강의(synk.im/ai) 링크가 없다');
    });
  },
  // 2026-12-16 synk.im/ai/ 아카데미: 진행 형태 4종(#formats) → 커리큘럼 대상 탭과 6개 과정(#curriculum, .cur-row, #curStage) → 상세 펼치기
  // → 출강 문의 가능 범위와 문의 메일(#ask, #mailBtn) → 「이 과정으로 문의하기」 → 형태 「문의하기」 → 선택 해제(#mailCtx) → 메일 주소 복사(#copyBtn) → PDF(#pdfBtn).
  // 과정 · 형태 이름은 화면의 data-ask-label 에서 읽어 기대값을 만든다(문구가 바뀌어도 구조만 맞으면 통과).
  async 'shift-lectures'(page, 단계, 맥락 = {}) {
    const 행 = (id) => page.locator(`#curriculum .cur-row[data-id=${id}]`);
    const 무대과정 = async (id) => {
      const 제목 = (await 행(id).locator('.t').textContent()) || '';
      await page.waitForFunction(([want, t]) => document.querySelector(`#curriculum .cur-row[data-id=${want}]`)?.getAttribute('aria-current') === 'true'
        && document.querySelector('#curStage #curStageTitle')?.textContent === t, [id, 제목], { timeout: 단계한도ms });
    };
    const 보이는과정 = () => page.$$eval('#curriculum .cur-row', (l) => l.filter((r) => !r.closest('li')?.hidden).map((r) => r.dataset.id));
    // 선택 배너 글과 「메일 바로 쓰기」의 제목과 본문이 고른 이름과 정확히 같아질 때까지 기다린다(메일선택맞나).
    const 메일선택 = async (글) => {
      const 끝 = Date.now() + 단계한도ms;
      let 지금 = {};
      for (;;) {
        지금 = await page.evaluate(() => ({
          숨김: document.querySelector('#mailCtx')?.hidden !== false,
          배너: document.querySelector('#mailCtxText')?.textContent || '',
          btn: document.querySelector('#mailBtn')?.getAttribute('href') || '',
        }));
        if (메일선택맞나(지금, 글, 'hello@synk.im', { 제목머리: 'AI 출강 문의: ', 단일링크: true })) return;
        if (Date.now() > 끝) break;
        await page.waitForTimeout(100);
      }
      let 제목 = '';
      try { 제목 = new URL(지금.btn).searchParams.get('subject') ?? ''; } catch { /* 주소가 아니다 */ }
      throw new Error(`메일 선택이 「${글}」과 다르다: 배너 「${지금.배너}」 제목 「${제목}」`);
    };
    let 기본메일 = '';
    await 단계('첫 화면', async () => {
      await page.locator('main h1').first().waitFor();
      await page.locator('#formats [data-ask-label]').first().waitFor();
      const 형태 = await page.locator('#formats [data-ask-label]').count();
      if (형태 !== 4) throw new Error(`진행 형태가 4개가 아니다: ${형태}`);
      const 과정수 = (await 보이는과정()).length;
      if (과정수 !== 6) throw new Error(`커리큘럼 과정이 6개가 아니다: ${과정수}`);
      기본메일 = (await page.locator('#mailBtn').getAttribute('href')) || '';
    });
    await 단계('과정 고르기(도구 만들기)', async () => { await 행('maker').scrollIntoViewIfNeeded(); await 행('maker').click(); await 무대과정('maker'); await page.locator('#curStage .cur-out li').first().waitFor(); });
    await 단계('커리큘럼 상세 펼치기', async () => {
      await page.locator('#curStage details summary').click();
      await page.waitForFunction(() => document.querySelector('#curStage details')?.open === true && document.querySelectorAll('#curStage .cur-steps li').length > 0, null, { timeout: 단계한도ms });
    });
    await 단계('대상 탭 전환(기관 → 소상공인 → 전체)', async () => {
      for (const [aud, 있어야] of [['public', 'report'], ['shop', 'promo'], ['', 'video']]) {
        await page.locator(`#curriculum [role=tab][data-aud="${aud}"]`).click();
        const 탭id = `cur-tab-${aud || 'all'}`;
        await page.waitForFunction((t) => document.getElementById(t)?.getAttribute('aria-selected') === 'true' && document.querySelector('#curPanel')?.getAttribute('aria-labelledby') === t, 탭id, { timeout: 단계한도ms });
        const 보임 = await 보이는과정();
        if (!보임.includes(있어야)) throw new Error(`${탭id} 탭에 ${있어야} 과정이 없다: ${보임.join(',')}`);
      }
      const 과정수 = (await 보이는과정()).length;
      if (과정수 !== 6) throw new Error(`전체 탭으로 돌아왔는데 과정이 ${과정수}개다`);
    });
    await 단계('출강 문의 가능 범위와 메일 주소', async () => {
      await page.locator('#ask').scrollIntoViewIfNeeded();
      const 안내 = await page.locator('#ask').innerText();
      if (!['교육 대상','희망 시간','예상 인원','희망 일정','견적'].every(x => 안내.includes(x))) throw new Error('출강 문의 조건이 빠졌다');
      if (!기본메일.startsWith(`mailto:hello@synk.im?subject=${encodeURIComponent('AI 출강 문의')}&`)) throw new Error(`문의 메일의 링크가 다르다: ${기본메일.slice(0, 60)}`);
      if (!(await page.locator('#mailCtx').isHidden())) throw new Error('아무것도 고르지 않았는데 선택 배너가 보인다');
      // 문의 메일가 자기 칸 안에 들어온다(390px에서도 가로로 넘치지 않는다).
      const 폭 = await page.locator('#mailBtn').evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, right: e.getBoundingClientRect().right, iw: innerWidth }));
      if (폭.sw > 폭.cw || 폭.right > 폭.iw + 1) throw new Error(`문의 메일가 넘친다: ${폭.sw}/${폭.cw}, 오른쪽 ${Math.round(폭.right)}/${폭.iw}`);
    });
    await 단계('「이 과정으로 문의하기」', async () => {
      await 행('video').scrollIntoViewIfNeeded();
      await 행('video').click();
      await 무대과정('video');
      const 가기 = page.locator('#curStage .cur-go');
      const 이름 = await 가기.getAttribute('data-ask-label');
      await 가기.click();
      await 메일선택(`선택한 과정: ${이름}`);
    });
    await 단계('진행 형태 「문의하기」', async () => {
      const 가기 = page.locator('#formats [data-ask-label]').nth(2);
      await 가기.scrollIntoViewIfNeeded();
      const 이름 = await 가기.getAttribute('data-ask-label');
      await 가기.click();
      await 메일선택(`선택한 출강 과정: ${이름}`);
    });
    await 단계('「선택 해제」', async () => {
      await page.locator('#mailCtxClear').click();
      await page.waitForFunction((h) => document.querySelector('#mailCtx')?.hidden === true && document.querySelector('#mailBtn')?.getAttribute('href') === h, 기본메일, { timeout: 단계한도ms });
    });
    await 단계('「메일 주소 복사」', () => 메일복사확인(page, 'hello@synk.im', 단계한도ms, { 단추: '#copyBtn', 실패: /직접 복사/ }));
    await 단계('강사 소개서 PDF', async () => {
      const href = await page.locator('#ask a[href$=".pdf"]').getAttribute('href');
      if (맥락.확인) 맥락.확인.pdf경로 = href;
      if (href !== '/ai/files/shift-instructor-intro.pdf') throw new Error(`강사 소개서 PDF 경로가 /ai/files/shift-instructor-intro.pdf 가 아니다: ${href.slice(0, 60)}`);
      const 대상 = new URL(href, page.url()).href;
      let 응답 = await page.request.head(대상).catch(() => null);
      if (!응답 || 응답.status() === 405) 응답 = await page.request.get(대상);
      if (!응답.ok()) throw new Error(`PDF 파일 응답 실패: ${응답.status()} (${href})`);
    });
  },
  async 'lab-idioms'(page, 단계) {
    await 단계('첫 화면', () => page.locator('button.pick').first().waitFor());
    await 단계('답 고르기', () => 바뀜기다리기(page, () => page.locator('button.pick').first().click()));
    await 단계('「다음 문제」', () => 바뀜기다리기(page, () => page.getByRole('button', { name: /다음 문제/ }).click()));
  },
  async 'pulse-fit'(page, 단계) {
    await 단계('첫 화면', () => page.locator('[data-key="cat:product"]').waitFor());
    for (const 칸 of ['cat:product', 'place:short', 'budget:b29', 'feel:hook']) {
      await 단계(`진단 고르기 ${칸}`, () => 바뀜기다리기(page, () => page.locator(`[data-key="${칸}"]`).click()));
    }
    await 단계('준비 메모', () => page.locator('#memo').waitFor({ state: 'attached' }));
  },
  async 'path-check'(page, 단계) {
    await 단계('첫 화면', () => page.getByRole('button', { name: /학부 신입/ }).waitFor());
    await 단계('과정 고르기', () => 바뀜기다리기(page, () => page.getByRole('button', { name: /학부 신입/ }).click()));
    await 단계('급수 고르기', () => 바뀜기다리기(page, () => page.getByRole('button', { name: '3급', exact: true }).click()));
    await 단계('자금 고르기', () => 바뀜기다리기(page, () => page.locator('.seg.is-chips button').first().click()));
    await 단계('결과 영역', () => page.locator('button[data-copy]').waitFor());
  },
};

/** 보이는 button · a와 문서 폭을 잰다(판정은 넘침판정이). */
const 넘침재기 = (page) => page.evaluate(() => {
  const 보임 = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const 요소들 = [...document.querySelectorAll('button, a')].filter(보임).map(e => {
    const s = getComputedStyle(e);
    return { 태그: e.tagName.toLowerCase(), 글: e.innerText || e.getAttribute('aria-label') || '', scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, overflowX: s.overflowX, overflow: s.overflow, textOverflow: s.textOverflow };
  });
  return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, 요소들 };
});

/** 대상 하나 · 뷰포트 하나를 본다. */
async function 한번보기(browser, { 대상, 뷰포트, 주소, 로컬 }) {
  const 크기 = 뷰포트들[뷰포트];
  const 결과 = { 대상, 뷰포트, 크기: `${크기.width}x${크기.height}`, url: 주소정리(주소), 결함: [], 참고: [], 확인: {} };
  const 시작 = Date.now();
  const context = await browser.newContext({ viewport: 크기, isMobile: 뷰포트 === 'mobile', hasTouch: 뷰포트 === 'mobile', deviceScaleFactor: 1,
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    // 복사 단추가 있는 SYNK 시나리오에서만 쓰기 권한을 준다(임의 --url 출처에는 부여하지 않는다 — r2 GA14).
    const 복사시나리오 = ['shift-one-task', 'shift-lectures', 'pulse-fit', 'path-check'].includes(대상);
    if (복사시나리오) {
      try { await context.grantPermissions(['clipboard-write'], { origin: new URL(주소).origin }); } catch { /* 권한을 못 주는 브라우저 — 거부는 무해로 가른다 */ }
    }
    const 막은요청 = new WeakSet();
    await context.route('**/*', (route) => {
      const q = route.request();
      // 읽기 요청만 보낸다 — 운영 양식 제출(POST) · 수정 · 삭제 요청은 브라우저 밖으로 나가지 않는다.
      if (!읽기메서드.includes(String(q.method()).toUpperCase())) {
        막은요청.add(q);
        결과.참고.push({ 종류: '차단', 까닭: '읽기 요청이 아님', 글: `${q.method()} ${주소정리(q.url())}` });
        return route.abort('blockedbyclient');
      }
      const u = new URL(q.url());
      // 공개 쪽 새 탭(문의 양식 · ChatGPT)은 열지 않는다
      if (q.resourceType() === 'document' && u.origin !== new URL(주소).origin) return route.fulfill({ status: 204, body: '' });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(단계한도ms);
    page.on('pageerror', (e) => 결과.결함.push({ 종류: '런타임', 글: `pageerror: ${String(e?.message || e).split('\n')[0].slice(0, 200)}` }));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const 글 = m.text(); const 무해 = 콘솔오류무해(글);
      if (무해) 결과.참고.push({ 종류: '콘솔', 까닭: 무해, 글: 글.slice(0, 200) }); else 결과.결함.push({ 종류: '런타임', 글: `console.error: ${글.split('\n')[0].slice(0, 200)}` });
    });
    page.on('response', (r) => {
      if (r.status() < 400) return;
      const 종류 = r.request().resourceType(); const u = new URL(r.url()); const 이름 = `${u.origin}${u.pathname}`;
      if (필수자원(종류)) 결과.결함.push({ 종류: '네트워크', 글: `${r.status()} ${종류} ${이름}` });
      else 결과.참고.push({ 종류: '네트워크', 까닭: '필수 아님', 글: `${r.status()} ${종류} ${이름}` });
    });
    page.on('requestfailed', (q) => {
      if (막은요청.has(q)) return; // 읽기 전용으로 막은 요청은 위 참고에 이미 남겼다
      const 종류 = q.resourceType(); const why = q.failure()?.errorText || '';
      if (/ERR_ABORTED/.test(why)) return;
      const u = new URL(q.url()); const 줄 = `${why} ${종류} ${u.origin}${u.pathname}`;
      if (필수자원(종류)) 결과.결함.push({ 종류: '네트워크', 글: 줄 }); else 결과.참고.push({ 종류: '네트워크', 까닭: '필수 아님', 글: 줄 });
    });
    let 끊김 = false;
    const 단계 = async (이름, 할일) => {
      if (끊김) return;
      try { await 할일(); } catch (e) {
        끊김 = true;
        const 가린글 = String(e?.message || e).split('\n')[0].replace(/https?:\/\/[^\s"'<>]+/g, (m) => 주소정리(m) || '[주소]').slice(0, 200);
        결과.결함.push({ 종류: '흐름', 단계: 이름, 글: /Timeout|timeout/.test(String(e?.message)) ? `시간(${단계한도ms / 1000}초) 안에 다음 상태가 안 나왔다` : 가린글 });
      }
    };
    await 단계('열기', () => page.goto(주소, { waitUntil: 'load', timeout: 단계한도ms * 2 }));
    const 넘침들 = [];
    // 넘침을 재지 못하면 결함 0으로 조용히 넘기지 않고 흐름 결함으로 남긴다(누락을 감추지 않는다).
    const 넘침보기 = async (때) => {
      try { return 넘침판정(await 넘침재기(page)); } catch (e) {
        결과.결함.push({ 종류: '흐름', 단계: `넘침 측정(${때})`, 글: `넘침 측정을 끝내지 못했다: ${String(e?.message || e).split('\n')[0].slice(0, 160)}` });
        return [];
      }
    };
    if (!끊김) {
      넘침들.push(...await 넘침보기('처음'));
      await (시나리오[대상] || 시나리오.기본)(page, 단계, { 결함: 결과.결함, 확인: 결과.확인, 로컬 });
      await page.waitForTimeout(150);
      넘침들.push(...await 넘침보기('끝'));
    }
    for (const d of 넘침들) if (!결과.결함.some(x => x.종류 === d.종류 && x.글 === d.글)) 결과.결함.push(d);
  } finally {
    await 닫기(context, { 초: 10 });
    결과.시간ms = Date.now() - 시작;
  }
  return 결과;
}

/**
 * 스모크를 돌린다. o = 인자읽기 꼴. 덧: { chromium · 브라우저열기(시험 주입), 알리기 }
 * 전체 한도를 넘으면 멈추고, 어떻게 끝나든 브라우저 · 서버를 닫는다.
 */
export async function 스모크실행(o, 덧 = {}) {
  const 알리기 = 덧.알리기 || (() => {});
  let browser = null, 서버 = null, 시계, 시간초과됨 = false;
  const 열기 = 덧.브라우저열기 || 브라우저열기;
  const 일 = (async () => {
    const 열린서버 = o.로컬 ? await 정적서버(o.로컬, { 빈자리: o.빈자리, 지운것: o.지운것 }) : null;
    // 한도가 서버를 여는 도중에 터졌으면 바깥 finally가 이미 지나갔다 — 여기서 닫고 끝낸다.
    if (시간초과됨) { if (열린서버) await 열린서버.닫기(); return []; }
    서버 = 열린서버;
    const chromium = 덧.chromium || (await import('playwright')).chromium;
    const 열림 = await 열기(chromium);
    // 브라우저를 띄우는 도중에 전체 한도가 터졌으면, 뒤늦게 뜬 브라우저는 바로 닫고 화면 검사로 가지 않는다(12-06 GPT 검수 GA12).
    if (시간초과됨) { await 닫기(열림.browser, { 초: 10 }); return []; }
    browser = 열림.browser; 알리기(`브라우저: ${열림.이름}`);
    const 결과들 = [];
    for (const 대상 of o.대상) {
      const 바탕 = 서버 ? 로컬바탕(서버.url, o.로컬, 대상) : (o.url || 대상주소[대상]);
      for (const 뷰포트 of o.뷰포트) {
        if (시간초과됨) return 결과들;
        결과들.push(await 한번보기(browser, { 대상, 뷰포트, 주소: 시험주소(바탕), 로컬: Boolean(서버) }));
        알리기(결과요약([결과들[결과들.length - 1]]).줄[0]);
      }
    }
    return 결과들;
  })();
  const 한도 = new Promise((_, no) => { 시계 = setTimeout(() => { 시간초과됨 = true; no(Object.assign(new Error(`전체 시간 한도 ${o.한도초}초를 넘겼다`), { 한도넘김: true })); }, o.한도초 * 1000); });
  try {
    const 결과들 = await Promise.race([일, 한도]);
    return { 결과들, 요약: 결과요약(결과들), ...(o.로컬 ? { 로컬: path.basename(path.resolve(o.로컬)) } : {}) };
  } finally {
    clearTimeout(시계);
    if (browser) await 닫기(browser, { 초: 10 });
    if (서버) await 서버.닫기();
    일.catch(() => {});
  }
}

export async function main(argv, 덧 = {}) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  try {
    const r = await 스모크실행(o, { ...덧, 알리기: o.json ? () => {} : (m) => console.error(m) });
    if (o.json) console.log(JSON.stringify(r, null, 2));
    else console.log(`체험 스모크: ${r.요약.전체}판 중 통과 ${r.요약.통과} · 결함 ${Object.entries(r.요약.결함수).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
    return r.요약.끝코드;
  } catch (e) {
    console.error(`체험 스모크 실패: ${e.message}`);
    return e.한도넘김 ? 124 : 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const 한도 = (() => { try { return 인자읽기(process.argv.slice(2)).한도초; } catch { return 기본한도초; } })();
  // 바깥 한도는 안쪽(스모크실행)보다 조금 길게 — 안쪽이 먼저 브라우저 · 서버를 닫고 끝 코드를 낸다.
  화면시험({ 초: 한도 + 30 }, async () => { process.exitCode = await main(process.argv.slice(2)); });
}
