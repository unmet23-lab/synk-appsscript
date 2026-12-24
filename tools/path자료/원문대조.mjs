#!/usr/bin/env node
// PATH 자료 원문 대조(2026-11-27, 설계 docs/디자인/PATH_유학앱_20261120/자료갱신_설계.md).
//
// 앱(experiences/path-app)의 공식 자료 항목(규칙 · 실제 과정 · 채널 글 · 내 길 서류 · 공식 안내)마다 출처 원문을 다시 받아,
// 지난번에 확정한 기준(원문장부.json, git)과 견준다. 「같음」은 셋을 모두 채울 때만이다(Fable 설계 검토 D2 · D10).
//   ① 항목의 출처를 모두 받았다(껍데기 · 오류 쪽이 아니다).  ② 항목의 닻(화면 값이 원문에 적힌 글자)이 받은 본문에 모두 있다.
//   ③ 출처의 첨부 파일 목록과 바이트(sha256)가 기준과 같다.  ④ 그 항목을 막는 감시 쪽(게시판 목록)이 바뀌지 않았다.
// 첫 화면 안내(공식 안내 세 줄)는 응답 · 주소 · 제목만 본다(D6).
// 같음이 아니면 「볼 것」으로 까닭과 바뀐 줄을 보인다. 사람(회차의 Claude)이 원문을 읽고 판단 파일로 넘기면 확정한다.
//
//   node tools/path자료/원문대조.mjs 받기 [--json] [--브라우저안함]        받아서 견준다 → <뿌리>/<날짜>/원문대조_<HHmm>.json · .md
//   node tools/path자료/원문대조.mjs 확정 [--같음] [--판단 <판단.json>] [--날짜 YYYY-MM-DD] [--실행]
//        마지막 받기 결과로, 같음 항목과 판단 파일의 항목의 checkedAt을 그날로 고치고 장부를 새 기준으로 쓴다(미리 보기가 기본).
//        출처의 기준(첨부 · 본문)은 그 출처를 쓰는 항목이 이번에 모두 확정될 때만 올린다.
//   node tools/path자료/원문대조.mjs 찾기 <주소> <낱말…>                 마지막 받은 본문에서 낱말이 든 줄(닻 고르기)
//   node tools/path자료/원문대조.mjs 목록 [--json]                          항목과 출처
//   node tools/path자료/원문대조.mjs 잠금 잡기|풀기 [--이름 <회차>]       회차끼리 하나만 돈다(4시간 넘은 잠금은 버린다)
//
// 투그릭 환율(12-05): 받기가 몽골은행 공식 환율의 원화 값을 함께 받아 결과에 적고, 확정이 study-data.mjs의 MNT_RATE 한 줄만 고친다.
// 받은 값이 범위 밖이거나 한 번에 15% 넘게 바뀌면 고치지 않고 「환율 막힘」으로 알린다(확인일 고침은 그대로 간다).
//
// 판단 파일: { "항목": { "<id>": { "닻": ["…"], "출처": ["<주소>", …]? } }, "까닭": "…" }
//   닻은 받은 본문에 그대로 있어야 한다(없으면 확정이 멈춘다). 출처를 주면 그 항목의 확인 출처 목록을 바꾼다(대표 출처는 늘 든다).
// 끝 코드: 0 됨 · 1 오류 · 2 쓰는 법 · 3 막힘(잠금 · 받기 결과 없음 · 닻 없음)
// 뿌리(git 밖): SYNK_PATH_REFRESH_ROOT 또는 <공용 작업본>/.tmp/path자료. 시험: node --test tests/path자료_원문대조.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 이폴더 = path.dirname(fileURLToPath(import.meta.url));
export const 저장소 = path.resolve(이폴더, '..', '..');
export const 자료폴더 = 'experiences/path-app';
export const 장부경로 = path.join(이폴더, '원문장부.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const 첨부상한 = 80 * 1024 * 1024; // 전주대 요강 PDF가 50MB(11-27)
const 껍데기글자 = 300;
const 점검쪽글자 = 1500;
const 잠금수명 = 4 * 3600_000;

export const 뿌리 = () => process.env.SYNK_PATH_REFRESH_ROOT || path.join(require('../lib/공용작업본.js').공용작업본(저장소), '.tmp', 'path자료');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const 열쇠 = (url) => sha(url).slice(0, 16);
export const 서울 = (ms = Date.now()) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }); // 「2026-11-27 08:00:00」
export const 오늘 = (ms = Date.now()) => 서울(ms).slice(0, 10);
const 날꼴 = /^\d{4}-\d{2}-\d{2}$/;

// ── 항목 ──

const 때말 = /아직|예정|곧 |공지되지|발표되지|끝났|마감됐|접수 중|열려 있|남았/;
const 글모음 = (o) => (o === null || o === undefined ? '' : typeof o === 'string' ? o : Array.isArray(o) ? o.map(글모음).join(' ') : typeof o === 'object' ? Object.values(o).map(글모음).join(' ') : '');

/** 자료 모듈 값에서 대조할 항목. 예시 과정과 대학 소식 글(과정에서 만듦)은 뺀다. */
export function 항목목록({ RULES = [], PROGRAMS = [], POSTS = [], PROGRAM_DOCS = {}, VISA_DOCS = {}, OFFICIAL_LINKS = [] }) {
  const 공개과정 = PROGRAMS.filter((p) => p.example === false);
  const 과정id = new Set(공개과정.map((p) => p.id));
  return [
    ...RULES.map((r) => ({ id: r.id, 파일: 'study-data.mjs', 종류: '규칙', 주소: r.source.url, checkedAt: r.checkedAt })),
    ...공개과정.map((p) => ({ id: p.id, 파일: 'study-data.mjs', 종류: '과정', 주소: p.source.url, checkedAt: p.checkedAt })),
    ...POSTS.map((p) => ({ id: p.id, 파일: 'channel-data.mjs', 종류: '글', 주소: p.source.url, checkedAt: p.checkedAt, 때글: 때말.test(글모음([p.title, p.points, p.note])) })),
    ...Object.entries(PROGRAM_DOCS).filter(([pid]) => 과정id.has(pid)).map(([, d]) => ({ id: d.id, 파일: 'docs-data.mjs', 종류: '서류', 주소: d.source.url, checkedAt: d.checkedAt })),
    ...Object.values(VISA_DOCS).map((d) => ({ id: d.id, 파일: 'docs-data.mjs', 종류: '서류', 주소: d.source.url, checkedAt: d.checkedAt })),
    ...OFFICIAL_LINKS.map((l) => ({ id: l.id, 파일: 'content.mjs', 종류: '안내', 주소: l.url, checkedAt: l.checkedAt, 첫화면: l.summaryOnly === true })),
  ];
}

export async function 저장소항목(뿌리폴더 = 저장소) {
  const 모듈 = async (이름) => import(pathToFileURL(path.join(뿌리폴더, 자료폴더, 이름)).href);
  const [유학, 채널, 서류, 안내] = await Promise.all(['study-data.mjs', 'channel-data.mjs', 'docs-data.mjs', 'content.mjs'].map(모듈));
  return 항목목록({ RULES: 유학.RULES, PROGRAMS: 유학.PROGRAMS, POSTS: 채널.POSTS, PROGRAM_DOCS: 서류.PROGRAM_DOCS, VISA_DOCS: 서류.VISA_DOCS, OFFICIAL_LINKS: 안내.OFFICIAL_LINKS });
}

// ── 장부 ──

export const 빈장부 = () => ({ 판: 1, 출처: {}, 항목: {}, 감시: {} });
export function 장부읽기(파일 = 장부경로) {
  try { const j = JSON.parse(fs.readFileSync(파일, 'utf8')); return { ...빈장부(), ...j }; } catch (e) { if (e.code === 'ENOENT') return 빈장부(); throw e; }
}
const 정렬 = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
export function 장부글(장부) {
  return JSON.stringify({ 판: 장부.판, 출처: 정렬(장부.출처), 항목: 정렬(장부.항목), 감시: 정렬(장부.감시 || {}) }, null, 1) + '\n';
}

/** 항목의 확인 출처: 장부에 적힌 목록(대표 출처가 늘 맨 앞). */
export const 항목출처 = (항목, 장부) => [...new Set([항목.주소, ...((장부.항목[항목.id] || {}).출처 || [])])];

// ── 본문 뽑기 ──

const 실체 = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
export const 실체풀기 = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return 실체[e.toLowerCase()] ?? m;
});
const 첨부꼴 = /\.(pdf|hwpx?|docx?|xlsx?|zip|pptx?)(?:[?#]|$)|down(?:load)?\.do|filedown|file\/download|atchfile|inline-files\//i; // etcResourceDown.do(전주대) · FileDown.do(Study in Korea)
const 첨부아님 = /youtube\.com|youtu\.be|facebook\.com|instagram\.com|twitter\.com|x\.com\//i;
/** 바뀌어도 값과 무관한 줄(조회수 · 방문자 · 접속 시각). */
/**
 * 첨부를 스크립트로 받는 링크의 진짜 주소. 재외공관 누리집(overseas.mofa.go.kr)은 첨부를
 * `javascript:f_down('./down.do?brd_id=…&seq=…&file_seq=…')`로 걸어 두어, 그 안의 주소를 기준 주소에 붙여 받는다(12-05, 대사관 대리신청 공고).
 * 다른 스크립트 링크는 첨부가 아니다(null).
 */
export function 스크립트첨부(href) {
  const m = /^javascript:\s*f_down\(\s*(["'])([^"']+)\1\s*\)\s*;?\s*$/i.exec(String(href).trim());
  return m ? m[2] : null;
}
const 흔들줄 = /^(조회(수)?|hits?|views?|방문자|오늘 방문|접속자)\s*[:：]?\s*[\d,]+$|^\d{4}[.-]\d{2}[.-]\d{2} \d{2}:\d{2}(:\d{2})?$/i;

/** HTML → { 제목, 줄들, 첨부(절대 주소) }. 스크립트 · 스타일 · 주석은 버리고, 블록 경계에서 줄을 나눈다. */
export function 본문뽑기(html, 기준주소) {
  let s = String(html);
  const 제목 = 실체풀기(((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(s) || [])[1] || '').replace(/\s+/g, ' ').trim());
  s = s.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const 첨부 = [];
  for (const m of s.matchAll(/<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>/gi)) {
    const 원href = 실체풀기(m[2]).trim();
    const href = 스크립트첨부(원href) ?? 원href;
    if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) continue;
    let 절대;
    try { 절대 = new URL(href, 기준주소).href.replace(/;jsessionid=[^?#]*/i, ''); } catch { continue; }
    if (첨부꼴.test(절대) && !첨부아님.test(절대) && !첨부.includes(절대)) 첨부.push(절대);
  }
  s = s.replace(/<(br|hr)\b[^>]*>/gi, '\n').replace(/<\/?(p|div|li|ul|ol|tr|table|thead|tbody|h[1-6]|section|article|header|footer|dd|dt|dl|blockquote|pre|td|th|caption|nav|aside|main|form|label|option)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
  const 줄들 = 실체풀기(s).split(/\n/).map((l) => l.replace(/[\s ​]+/g, ' ').trim()).filter((l) => l && !흔들줄.test(l));
  return { 제목, 줄들, 첨부 };
}

/**
 * 요강을 그림으로만 올린 쪽(원광대 한국문화교육센터 2027학년도, 12-05)은 장부 출처의 「그림첨부」(파일 이름에 든 낱말, 정규식 글)에
 * 맞는 <img src>를 첨부처럼 받아 바이트를 견준다. 그림을 갈아 끼우면 첨부가 바뀌어 「볼 것」이 된다. 출처마다 장부에 적은 것만 본다.
 */
export function 그림첨부들(html, 기준주소, 꼴) {
  const 낱 = new RegExp(꼴);
  const 들 = [];
  for (const m of String(html).matchAll(/<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1/gi)) {
    let 절대;
    try { 절대 = new URL(실체풀기(m[2]).trim(), 기준주소).href; } catch { continue; }
    let 이름 = 절대;
    try { 이름 = decodeURIComponent(절대); } catch { /* 풀 수 없는 주소는 그대로 견준다 */ }
    if (낱.test(이름) && !들.includes(절대)) 들.push(절대);
  }
  return 들;
}

/** 껍데기 쪽(빈 JS 쪽 · 로봇 확인 · 점검 안내)인가. */
export function 껍데기인가(뽑음, 주소, 최종주소 = 주소) {
  const 글 = 뽑음.줄들.join('\n');
  if (글.length < 껍데기글자) return '본문이 거의 없다(자바스크립트로 그리는 쪽이거나 막힘)';
  if (/robot|captcha|로봇이 아닙니다|자동입력 방지|access denied/i.test(글.slice(0, 2000))) return '로봇 확인이나 점검 안내 쪽';
  // 점검 낱말은 글이 짧은 쪽에서만 껍데기로 본다. 긴 공지 본문에 「시스템 점검시간을 피해서」 같은 안내가 있으면 진짜 글이다(12-01 TOPIK 제110회 접수 안내).
  if (글.length < 점검쪽글자 && /시스템 점검|서비스 점검 중/.test(글)) return '로봇 확인이나 점검 안내 쪽';
  try { const a = new URL(주소), b = new URL(최종주소); if (a.pathname !== b.pathname && /\/(index\.(html?|jsp)|main\.pt)?$/i.test(b.pathname) && !/\/(index\.(html?|jsp)|main\.pt)?$/i.test(a.pathname)) return `첫 화면으로 넘어감(${b.pathname})`; } catch { /* 주소 꼴 */ }
  return '';
}

/** 두 판의 줄 차이(여러 번 나온 줄은 수로 센다). */
export function 줄차이(옛, 새, 상한 = 30) {
  const 셈 = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
  const a = 셈(옛), b = 셈(새);
  const 빠짐 = [], 더함 = [];
  for (const [x, n] of a) for (let i = 0; i < n - (b.get(x) || 0); i += 1) 빠짐.push(x);
  for (const [x, n] of b) for (let i = 0; i < n - (a.get(x) || 0); i += 1) 더함.push(x);
  return { 빠짐: 빠짐.slice(0, 상한), 더함: 더함.slice(0, 상한), 빠진수: 빠짐.length, 더한수: 더함.length };
}

// ── 받기 ──

function 글자풀기(buf, 머리) {
  const cs = ((/charset=([\w-]+)/i.exec(머리 || '') || [])[1] || (/<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.toString('latin1')) || [])[1] || 'utf-8').toLowerCase();
  try { return new TextDecoder(/^(euc-kr|ks_c_5601-1987|cp949|x-windows-949)$/.test(cs) ? 'euc-kr' : 'utf-8').decode(buf); } catch { return buf.toString('utf8'); }
}

/**
 * 넘김을 손으로 따라가며 쿠키를 들고 다닌다(법무부 첨부는 쿠키를 심고 같은 주소로 307을 준다 — 기본 fetch는 「redirect count exceeded」).
 * 돌려주는 r에는 최종 주소(r.최종주소)를 붙인다.
 */
async function 따라받기(주소, { fetch = globalThis.fetch, 시간, 머리 = {} }) {
  const 쿠키 = new Map();
  const 신호 = AbortSignal.timeout(시간);
  let 지금 = 주소;
  for (let n = 0; n < 10; n += 1) {
    const r = await fetch(지금, { headers: { 'user-agent': UA, 'accept-language': 'ko,en;q=0.8', ...머리, ...(쿠키.size ? { cookie: [...쿠키].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, redirect: 'manual', signal: 신호 });
    const 심음 = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
    for (const c of 심음) { const m = /^\s*([^=;\s]+)=([^;]*)/.exec(c); if (m) 쿠키.set(m[1], m[2]); }
    const 갈곳 = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && 갈곳) { await r.arrayBuffer().catch(() => {}); 지금 = new URL(갈곳, 지금).href; continue; }
    // 첫 응답이 쿠키를 심으며 오류로 오는 쪽(topik.mn의 CacheLang, 11-27)은 같은 주소를 쿠키와 함께 한 번 더 받는다
    if (!r.ok && 심음.length && n === 0) { await r.arrayBuffer().catch(() => {}); continue; }
    r.최종주소 = 지금;
    return r;
  }
  throw new Error('넘김이 열 번 넘는다');
}

export async function 쪽받기(주소, { fetch = globalThis.fetch, 시간 = 30_000 } = {}) {
  try {
    const r = await 따라받기(주소, { fetch, 시간 });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok) return { 오류: `HTTP ${r.status}` };
    return { html: 글자풀기(buf, r.headers.get('content-type')), 최종주소: r.최종주소 || 주소 };
  } catch (e) { return { 오류: e.name === 'TimeoutError' || e.name === 'AbortError' ? '시간 초과' : e.message }; }
}

export async function 첨부받기(주소, { fetch = globalThis.fetch, 시간 = 300_000, 기준주소 } = {}) { // 전주대 요강 PDF 60MB가 약 1분(11-27)
  try {
    const r = await 따라받기(주소, { fetch, 시간, 머리: 기준주소 ? { referer: 기준주소 } : {} });
    if (!r.ok) return { 오류: `HTTP ${r.status}` };
    const 길이 = Number(r.headers.get('content-length') || 0);
    if (길이 > 첨부상한) return { 오류: `너무 큼(${길이}B)` };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 첨부상한) return { 오류: `너무 큼(${buf.length}B)` };
    if (/text\/html/i.test(r.headers.get('content-type') || '') && buf.length < 20_000) return { 오류: '파일 대신 HTML 쪽이 왔다' };
    return { sha256: sha(buf), 크기: buf.length };
  } catch (e) { return { 오류: e.name === 'TimeoutError' || e.name === 'AbortError' ? '시간 초과' : e.message }; }
}

/** ego 브라우저로 쪽들의 화면 글을 받는다(껍데기 쪽). 결과 Map(주소 → { 제목, 글, 최종주소, 링크들 } | { 오류 }). */
export async function 브라우저받기(주소들) {
  const 결과 = new Map();
  if (!주소들.length) return 결과;
  const 글 = `const URLS = ${JSON.stringify(주소들)};
const old = (await listTaskSpaces()).find((s) => s.name === 'synk-path-source-p7');
const task = old ? await taskSpace('synk-path-source-p7') : await taskSpace('synk-path-source-p7', { profileId: 'Profile 7' });
const page = await task.newPage();
for (const u of URLS) {
  let r = null;
  for (let n = 0; n < 2 && !r; n += 1) {
    try {
      await page.goto(u).catch((e) => { if (!/navigation committed|timed out|timeout|ERR_ABORTED/i.test(e.message)) throw e; });
      await new Promise((ok) => setTimeout(ok, 7000));
      const v = await page.evaluate(() => ({ 최종주소: location.href, 제목: document.title, 글: document.body ? document.body.innerText : '', 링크들: [...document.querySelectorAll('a[href]')].map((a) => a.href) }));
      if (!/^chrome-error:/.test(v.최종주소)) r = v;
    } catch (e) { r = n ? { 오류: e.message } : null; }
  }
  console.log('@@쪽 ' + JSON.stringify({ 주소: u, ...(r || { 오류: '두 번 다 못 엶' }) }));
}
await page.close().catch(() => {});
`;
  if (!process.env.NODE_TEST_CONTEXT) await require('../lib/브라우저시작.cjs').prepareEgo().catch(() => {});
  const 출력 = await new Promise((resolve) => {
    const child = spawn('ego-browser nodejs', { shell: true, windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { out += d.toString('utf8'); });
    child.stdin.on('error', () => {});
    const 끔 = setTimeout(() => { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); }, 60_000 + 주소들.length * 40_000);
    child.on('close', () => { clearTimeout(끔); resolve(out); });
    child.on('error', (e) => { clearTimeout(끔); resolve(`${out}\n${e.message}`); });
    child.stdin.end(글);
  });
  for (const l of 출력.split(/\r?\n/)) {
    const i = l.indexOf('@@쪽 ');
    if (i < 0) continue;
    try { const v = JSON.parse(l.slice(i + 4)); 결과.set(v.주소, v); } catch { /* 잘린 줄 */ }
  }
  for (const u of 주소들) if (!결과.has(u)) 결과.set(u, { 오류: `브라우저 실행기가 답하지 않았다 — ${출력.slice(-200).replace(/\s+/g, ' ')}` });
  return 결과;
}

/** 브라우저 화면 글 → 뽑음 꼴. */
export function 화면글뽑기(v) {
  const 줄들 = String(v.글 || '').split(/\n/).map((l) => l.replace(/[\s ​]+/g, ' ').trim()).filter((l) => l && !흔들줄.test(l));
  const 풀기 = (h) => { const 안 = 스크립트첨부(h); if (안 === null) return h; try { return new URL(안, v.최종주소 || undefined).href; } catch { return ''; } };
  const 첨부 = [...new Set((v.링크들 || []).map(풀기).filter((h) => h && !/^(javascript|mailto|tel):/i.test(h)).map((h) => h.replace(/;jsessionid=[^?#]*/i, '')).filter((h) => 첨부꼴.test(h) && !첨부아님.test(h)))];
  return { 제목: String(v.제목 || '').trim(), 줄들, 첨부 };
}

/**
 * 출처 하나를 받아 견준다. 기준 = 장부.출처[주소] | undefined. 결과 { 주소, 받음: 'fetch'|'브라우저'|null, 오류?, 껍데기?, 제목, 본문해시, 첨부: {주소: sha|{오류}}, 첨부바뀜: [...], 본문바뀜 }.
 */
export async function 출처대조(주소, 기준, { 첫화면 = false, 브라우저 = null, fetch } = {}) {
  let 뽑음 = null, 받음 = null, 오류 = '', 껍데기 = '';
  // 첫 화면은 본문을 견주지 않지만, 넘김 쪽(글이 거의 없는 쪽)이면 브라우저로 다시 본다.
  const 껍데기재기 = (뽑, 최종) => (첫화면 ? (뽑.줄들.join('\n').length < 100 ? '본문이 거의 없다(넘김 쪽)' : '') : 껍데기인가(뽑, 주소, 최종));
  const r = await 쪽받기(주소, { fetch });
  if (!r.오류) {
    뽑음 = 본문뽑기(r.html, r.최종주소); 껍데기 = 껍데기재기(뽑음, r.최종주소); 받음 = 'fetch';
    if (기준?.그림첨부) for (const a of 그림첨부들(r.html, r.최종주소, 기준.그림첨부)) if (!뽑음.첨부.includes(a)) 뽑음.첨부.push(a);
  } else 오류 = r.오류;
  const 바로안됨 = 오류 || 껍데기 || (첫화면 && 기준?.제목 && !뽑음.제목.includes(기준.제목));
  if (바로안됨 && 브라우저) {
    const v = (await 브라우저(주소)) || { 오류: '브라우저 결과 없음' };
    if (!v.오류) { 뽑음 = 화면글뽑기(v); 받음 = '브라우저'; 오류 = ''; 껍데기 = 껍데기재기(뽑음, v.최종주소); }
    else 오류 = `${오류 || 껍데기} · 브라우저: ${v.오류}`;
  }
  if (!뽑음) return { 주소, 받음: null, 오류 };
  const 결과 = { 주소, 받음, 오류: '', 껍데기, 제목: 뽑음.제목, 줄들: 뽑음.줄들, 본문해시: sha(뽑음.줄들.join('\n')), 첨부: {}, 첨부바뀜: [] };
  if (첫화면 || 껍데기) return 결과;
  const 제외 = new Set((기준 && 기준.첨부제외) || []);
  for (const a of 뽑음.첨부) {
    if (제외.has(a)) continue;
    const x = await 첨부받기(a, { fetch, 기준주소: 주소 });
    결과.첨부[a] = x.오류 ? { 오류: x.오류 } : x.sha256;
  }
  const 옛첨부 = (기준 && 기준.첨부) || null;
  if (옛첨부) {
    for (const [a, h] of Object.entries(결과.첨부)) if (typeof h !== 'string') 결과.첨부바뀜.push(`${a} 못 받음(${h.오류})`); else if (!(a in 옛첨부)) 결과.첨부바뀜.push(`새 첨부 ${a}`); else if (옛첨부[a] !== h) 결과.첨부바뀜.push(`첨부 바뀜 ${a}`);
    for (const a of Object.keys(옛첨부)) if (!(a in 결과.첨부)) 결과.첨부바뀜.push(`첨부 빠짐 ${a}`);
  }
  결과.본문바뀜 = !!(기준 && 기준.본문해시 && 기준.본문해시 !== 결과.본문해시);
  return 결과;
}

/** 항목 판정: 같음이면 { 같음: true }, 아니면 { 같음: false, 까닭: [...] }. 출처결과 = Map(주소 → 출처대조 결과). */
export function 항목판정(항목, 장부, 출처결과, 감시결과 = new Map()) {
  const 까닭 = [];
  const 장 = 장부.항목[항목.id];
  if (!장 && !항목.첫화면) 까닭.push('장부에 없음(처음) — 원문을 읽고 닻을 적어 확정한다');
  for (const u of 항목출처(항목, 장부)) {
    const r = 출처결과.get(u);
    const 기준 = 장부.출처[u];
    if (!r || !r.받음) { 까닭.push(`못 받음 ${u}${r?.오류 ? `(${r.오류})` : ''}`); continue; }
    if (r.껍데기) { 까닭.push(`껍데기 ${u}(${r.껍데기})`); continue; }
    if (항목.첫화면) {
      if (!기준 || !기준.제목) 까닭.push(`첫 화면 기준 없음 ${u}`);
      else if (!r.제목.includes(기준.제목)) 까닭.push(`첫 화면 제목이 다름 ${u}(「${r.제목.slice(0, 60)}」, 기준 「${기준.제목}」)`);
      continue;
    }
    if (!기준) { 까닭.push(`출처 기준 없음 ${u}`); continue; }
    if (r.첨부바뀜.length) 까닭.push(...r.첨부바뀜.map((x) => `${x}`));
  }
  if (장 && !항목.첫화면) {
    const 글 = 항목출처(항목, 장부).map((u) => (출처결과.get(u)?.줄들 || []).join('\n')).join('\n');
    const 빠진닻 = (장.닻 || []).filter((d) => !글.includes(d));
    if (!(장.닻 || []).length) 까닭.push('닻이 없다 — 원문을 읽고 닻을 적는다');
    if (빠진닻.length) 까닭.push(`닻 없음: ${빠진닻.map((d) => `「${d}」`).join(' ')}`);
  }
  for (const [u, 감] of Object.entries(장부.감시 || {})) {
    if (!(감.막는항목 || []).includes(항목.id)) continue;
    const r = 감시결과.get(u);
    if (!r || !r.받음 || r.껍데기) 까닭.push(`감시 쪽 못 받음 ${u}`);
    else if (감.본문해시 && r.본문해시 !== 감.본문해시) 까닭.push(`감시 쪽 바뀜 ${u} — 새 요강 · 수정 공지인지 본다`);
  }
  if (항목.때글) 까닭.push('때에 매인 문장(아직 · 예정 · 끝났 …)이 있다 — 지금도 맞는지 원문으로 본다');
  return 까닭.length ? { 같음: false, 까닭 } : { 같음: true };
}

// ── 확인일 고치기 ──

const 이스케이프 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 글에서 항목 id의 몸(id부터 다음 알려진 id 앞)에 든 첫 checkedAt 글자의 자리. 못 찾거나 id가 둘이면 null. */
export function checkedAt자리(글, id, 모든id) {
  const 찾음 = [...글.matchAll(new RegExp(`\\bid:\\s*["']${이스케이프(id)}["']`, 'g'))];
  if (찾음.length !== 1) return null;
  const 시작 = 찾음[0].index;
  let 끝 = 글.length;
  for (const x of 모든id) {
    if (x === id) continue;
    for (const m of 글.matchAll(new RegExp(`\\bid:\\s*["']${이스케이프(x)}["']`, 'g'))) if (m.index > 시작 && m.index < 끝) 끝 = m.index;
  }
  const m = /\bcheckedAt:\s*(["'])(\d{4}-\d{2}-\d{2})\1/.exec(글.slice(시작, 끝));
  if (!m) return null;
  const 날시작 = 시작 + m.index + m[0].indexOf(m[2]);
  return { 시작: 날시작, 끝: 날시작 + 10, 날: m[2] };
}

/** 파일 글에서 고칠 항목들의 checkedAt을 날짜로 바꾼 새 글. 이미 그날이거나 뒤면 그대로. */
export function 확인일고친글(글, 고칠id, 날짜, 모든id) {
  const 자리들 = [];
  for (const id of 고칠id) {
    const z = checkedAt자리(글, id, 모든id);
    if (!z) throw new Error(`${id}의 checkedAt 자리를 못 찾았다(id가 없거나 둘이다)`);
    if (z.날 < 날짜) 자리들.push({ ...z, id });
  }
  자리들.sort((a, b) => b.시작 - a.시작);
  let 새 = 글;
  for (const z of 자리들) 새 = 새.slice(0, z.시작) + 날짜 + 새.slice(z.끝);
  return { 글: 새, 바뀐: 자리들.map((z) => ({ id: z.id, 옛: z.날 })) };
}

/** 고친 자료를 새 프로세스에서 다시 읽어, 바꾼 항목만 그날이 되었는지 본다. 바랄환율을 주면 MNT_RATE도 그 값인지 본다. */
function 다시읽어대조(뿌리폴더, 앞, 바꿀id, 날짜, 바랄환율 = null) {
  const 유학 = pathToFileURL(path.join(뿌리폴더, 자료폴더, 'study-data.mjs')).href;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(pathToFileURL(fileURLToPath(import.meta.url)).href)}); const u = await import(${JSON.stringify(유학)}); console.log(JSON.stringify({ 항목: await m.저장소항목(${JSON.stringify(뿌리폴더)}), 환율: u.MNT_RATE || null }));`], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`고친 자료를 다시 읽지 못했다: ${(r.stderr || '').slice(-400)}`);
  const 읽음 = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  const 뒤 = new Map(읽음.항목.map((x) => [x.id, x]));
  for (const x of 앞) {
    const y = 뒤.get(x.id);
    if (!y) throw new Error(`고친 뒤 항목 ${x.id}이 사라졌다`);
    const 바랄 = 바꿀id.has(x.id) && x.checkedAt < 날짜 ? 날짜 : x.checkedAt;
    if (y.checkedAt !== 바랄) throw new Error(`고친 뒤 ${x.id}의 checkedAt이 ${y.checkedAt}(바란 값 ${바랄})`);
  }
  if (바랄환율 && (!읽음.환율 || 읽음.환율.perWon !== 바랄환율.perWon || 읽음.환율.rateDate !== 바랄환율.rateDate)) {
    throw new Error(`고친 뒤 MNT_RATE가 ${JSON.stringify(읽음.환율 && { perWon: 읽음.환율.perWon, rateDate: 읽음.환율.rateDate })}(바란 값 ${JSON.stringify(바랄환율)})`);
  }
}

// ── 투그릭 환율 ──

/** 화면에 적는 출처 쪽과, 그 쪽의 표가 부르는 자료 주소(로그인 · 열쇠 없이 POST로 JSON을 준다. 12-05 확인). */
export const 환율쪽 = 'https://www.mongolbank.mn/en/currency-rates';
const 환율자료 = (시작, 끝) => `${환율쪽}/data?startDate=${시작}&endDate=${끝}`;
/** 원화 1원의 투그릭 값으로 받아들이는 범위(앱의 MNT_PER_WON_RANGE와 같다)와 한 번에 받아들이는 변동. */
export const 환율범위 = Object.freeze([1, 6]);
export const 환율한번변동 = 0.15;

/** 지난 열흘 치 표에서 오늘(한국 날짜)까지의 가장 새 날 원화 값. { perWon, rateDate } 또는 { 오류 }. 던지지 않는다. */
export async function 환율받기({ fetch = globalThis.fetch, 지금 = Date.now(), 시간 = 30_000 } = {}) {
  const 끝 = 오늘(지금), 시작 = 오늘(지금 - 10 * 86400_000);
  try {
    const r = await fetch(환율자료(시작, 끝), { method: 'POST', headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(시간) });
    if (!r.ok) return { 오류: `HTTP ${r.status}` };
    const j = await r.json();
    const 줄들 = (j && j.success === true && Array.isArray(j.data) ? j.data : []).filter((d) => d && 날꼴.test(d.RATE_DATE) && d.RATE_DATE <= 끝);
    const 줄 = 줄들.sort((a, b) => (a.RATE_DATE < b.RATE_DATE ? -1 : a.RATE_DATE > b.RATE_DATE ? 1 : 0)).pop();
    if (!줄) return { 오류: '받은 표에 환율 줄이 없다' };
    const perWon = Number(String(줄.KRW ?? '').replace(/,/g, ''));
    if (!Number.isFinite(perWon) || perWon < 환율범위[0] || perWon > 환율범위[1]) return { 오류: `원화 값이 범위 밖이다(${String(줄.KRW).slice(0, 20)})` };
    return { perWon, rateDate: 줄.RATE_DATE };
  } catch (e) { return { 오류: String(e && e.message || e).slice(0, 200) }; }
}

const 환율줄꼴 = /(export const MNT_RATE = Object\.freeze\(\{ perWon: )(\d+(?:\.\d+)?)(, rateDate: ')(\d{4}-\d{2}-\d{2})(')/g;

/**
 * study-data.mjs 글의 MNT_RATE 한 줄을 받은 환율로 고친 새 글. 결과 { 옛, 새?, 글?, 그대로? , 막힘? }.
 * 받은 환율이 없거나 오류거나 자료보다 새 날이 아니면 「그대로」, 줄을 못 찾거나 꼴 · 범위 · 변동이 이상하면 「막힘」이다(둘 다 글을 주지 않는다).
 */
export function 환율고친글(글, 받은환율) {
  const 자리 = [...String(글).matchAll(환율줄꼴)];
  if (자리.length !== 1) return { 옛: null, 막힘: `study-data.mjs의 MNT_RATE 줄을 ${자리.length ? '여럿' : '못'} 찾았다` };
  const m = 자리[0], 옛 = { perWon: Number(m[2]), rateDate: m[4] };
  if (!받은환율) return { 옛, 그대로: '받기 결과에 환율이 없다' };
  if (받은환율.오류) return { 옛, 그대로: `환율을 받지 못했다(${받은환율.오류})` };
  const { perWon, rateDate } = 받은환율;
  if (typeof perWon !== 'number' || !(perWon >= 환율범위[0] && perWon <= 환율범위[1]) || !날꼴.test(String(rateDate))) return { 옛, 막힘: `받은 환율의 꼴이 이상하다(${JSON.stringify(받은환율).slice(0, 120)})` };
  if (rateDate <= 옛.rateDate) return { 옛, 그대로: rateDate === 옛.rateDate ? '같은 날 환율이다' : `받은 환율(${rateDate})이 자료(${옛.rateDate})보다 이르다` };
  const 변동 = Math.abs(perWon / 옛.perWon - 1);
  if (변동 > 환율한번변동) return { 옛, 막힘: `환율이 한 번에 ${Math.round(변동 * 100)}% 바뀌었다(${옛.perWon} → ${perWon}, ${rateDate}) — 몽골은행 표를 사람이 보고 고친다` };
  const 새 = { perWon, rateDate };
  return { 옛, 새, 글: 글.slice(0, m.index) + m[1] + String(perWon) + m[3] + rateDate + m[5] + 글.slice(m.index + m[0].length) };
}

// ── 명령 ──

function 인자(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (['--json', '--같음', '--실행', '--브라우저안함', '--도움'].includes(a)) o[a.slice(2)] = true;
    else if (a.startsWith('--')) { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`); o[a.slice(2)] = v; i += 1; }
    else o._.push(a);
  }
  return o;
}

const 결과폴더 = (날짜) => path.join(뿌리(), 날짜);
function 마지막받기() {
  const 폴더 = 결과폴더(오늘());
  let 파일들 = [];
  try { 파일들 = fs.readdirSync(폴더).filter((f) => /^원문대조_\d{4}\.json$/.test(f)).sort(); } catch { /* 없음 */ }
  if (!파일들.length) return null;
  const 파일 = path.join(폴더, 파일들.pop());
  return { 파일, ...JSON.parse(fs.readFileSync(파일, 'utf8')) };
}

export async function 받기(o = {}, { fetch, 브라우저 = 브라우저받기, 장부 = 장부읽기(), 항목들 = null, 지금 = Date.now() } = {}) {
  const 목록 = 항목들 || await 저장소항목();
  const 출처들 = new Map();
  for (const x of 목록) for (const u of 항목출처(x, 장부)) if (!출처들.has(u) || x.첫화면) 출처들.set(u, { 첫화면: !!x.첫화면 });
  const 출처결과 = new Map(), 감시결과 = new Map();
  const 미룸 = [];
  for (const [u, { 첫화면 }] of 출처들) {
    const r = await 출처대조(u, 장부.출처[u], { 첫화면, fetch });
    const 안됨 = !r.받음 || r.껍데기 || (첫화면 && 장부.출처[u]?.제목 && !r.제목.includes(장부.출처[u].제목));
    if (안됨 && !o.브라우저안함) 미룸.push([u, 첫화면]); else 출처결과.set(u, r);
  }
  for (const u of Object.keys(장부.감시 || {})) {
    const r = await 출처대조(u, null, { 첫화면: true, fetch });
    if ((!r.받음 || 껍데기인가({ 줄들: r.줄들 || [] }, u)) && !o.브라우저안함) 미룸.push([u, true, '감시']); else 감시결과.set(u, r);
  }
  if (미룸.length) {
    const 화면 = await 브라우저(미룸.map(([u]) => u));
    for (const [u, 첫화면, 감시] of 미룸) {
      const r = await 출처대조(u, 감시 ? null : 장부.출처[u], { 첫화면, fetch, 브라우저: async () => 화면.get(u) });
      (감시 ? 감시결과 : 출처결과).set(u, r);
    }
  }
  const 판정 = 목록.map((x) => ({ id: x.id, 종류: x.종류, 파일: x.파일, 주소: x.주소, checkedAt: x.checkedAt, ...항목판정(x, 장부, 출처결과, 감시결과) }));
  const 날짜 = 오늘(지금), 시각 = 서울(지금).slice(11, 16).replace(':', '');
  fs.mkdirSync(path.join(뿌리(), '원문'), { recursive: true });
  fs.mkdirSync(결과폴더(날짜), { recursive: true });
  const 출처요약 = {};
  for (const [u, r] of 출처결과) {
    const 열 = 열쇠(u);
    if (r.줄들) fs.writeFileSync(path.join(뿌리(), '원문', `${열}.txt`), `${u}\n${r.줄들.join('\n')}\n`);
    let 차이 = null;
    const 옛파일 = path.join(뿌리(), '원문', `${열}.확정.txt`);
    if (r.줄들 && fs.existsSync(옛파일)) { const 옛 = fs.readFileSync(옛파일, 'utf8').split(/\n/).slice(1).filter(Boolean); 차이 = 줄차이(옛, r.줄들); if (!차이.빠진수 && !차이.더한수) 차이 = null; }
    출처요약[u] = { 열쇠: 열, 받음: r.받음, 오류: r.오류 || '', 껍데기: r.껍데기 || '', 제목: r.제목 || '', 본문해시: r.본문해시 || null, 첨부: r.첨부 || {}, 첨부바뀜: r.첨부바뀜 || [], 본문바뀜: !!r.본문바뀜, 차이 };
  }
  const 감시요약 = {};
  for (const [u, r] of 감시결과) 감시요약[u] = { 받음: r.받음, 오류: r.오류 || '', 본문해시: r.본문해시 || null, 줄수: (r.줄들 || []).length };
  for (const [u, r] of 감시결과) if (r.줄들) fs.writeFileSync(path.join(뿌리(), '원문', `${열쇠(u)}.txt`), `${u}\n${r.줄들.join('\n')}\n`);
  const 환율 = await 환율받기({ fetch, 지금 });
  const 결과 = { 때: new Date(지금).toISOString(), 서울: 서울(지금), 장부해시: sha(장부글(장부)), 판정, 출처: 출처요약, 감시: 감시요약, 환율 };
  const 파일 = path.join(결과폴더(날짜), `원문대조_${시각}.json`);
  fs.writeFileSync(파일, JSON.stringify(결과, null, 1));
  fs.writeFileSync(파일.replace(/\.json$/, '.md'), 받기보고(결과));
  return { 파일, ...결과 };
}

export function 받기보고(r) {
  const 같음 = r.판정.filter((x) => x.같음), 볼것 = r.판정.filter((x) => !x.같음);
  const 줄 = [`# PATH 원문 대조 ${r.서울}`, '', `항목 ${r.판정.length}개 — 같음 ${같음.length} · 볼 것 ${볼것.length}`, ''];
  if (r.환율) 줄.push(r.환율.오류 ? `투그릭 환율: 못 받음(${r.환율.오류})` : `투그릭 환율: 1원 = ${r.환율.perWon}투그릭(${r.환율.rateDate}, 몽골은행)`, '');
  if (볼것.length) { 줄.push('## 볼 것', ''); for (const x of 볼것) 줄.push(`- **${x.id}**(${x.종류}, ${x.파일}, 확인 ${x.checkedAt}) — ${x.주소}`, ...x.까닭.map((k) => `  - ${k}`)); 줄.push(''); }
  if (같음.length) 줄.push('## 같음', '', 같음.map((x) => x.id).join(' · '), '');
  const 바뀐 = Object.entries(r.출처).filter(([, s]) => s.차이);
  if (바뀐.length) {
    줄.push('## 본문이 바뀐 출처(지난 확정 판과 견줌)', '');
    for (const [u, s] of 바뀐) 줄.push(`### ${u}`, '', `빠진 줄 ${s.차이.빠진수} · 더한 줄 ${s.차이.더한수}`, '', ...s.차이.빠짐.map((l) => `- − ${l.slice(0, 200)}`), ...s.차이.더함.map((l) => `- + ${l.slice(0, 200)}`), '');
  }
  const 못 = Object.entries(r.출처).filter(([, s]) => !s.받음 || s.껍데기);
  if (못.length) { 줄.push('## 못 받은 출처', ''); for (const [u, s] of 못) 줄.push(`- ${u} — ${s.오류 || s.껍데기}`); 줄.push(''); }
  return 줄.join('\n');
}

export async function 확정(o = {}, { 장부 = 장부읽기(), 받은 = 마지막받기(), 뿌리폴더 = 저장소, 지금 = Date.now(), 쓰기 = !!o.실행 } = {}) {
  if (!받은) throw Object.assign(new Error('오늘 받기 결과가 없다 — 먼저 받기'), { 끝: 3 });
  if (지금 - Date.parse(받은.때) > 8 * 3600_000) throw Object.assign(new Error(`마지막 받기가 ${Math.round((지금 - Date.parse(받은.때)) / 3600_000)}시간 전이다 — 다시 받기`), { 끝: 3 });
  if (받은.장부해시 !== sha(장부글(장부))) throw Object.assign(new Error('받기 뒤 장부가 바뀌었다 — 다시 받기'), { 끝: 3 });
  const 날짜 = o.날짜 || 오늘(지금);
  if (!날꼴.test(날짜) || 날짜 > 오늘(지금)) throw new Error(`날짜가 이상하다: ${날짜}`);
  const 판단 = o.판단 ? JSON.parse(fs.readFileSync(o.판단, 'utf8')) : { 항목: {} };
  const 판단항목 = 판단.항목 || {};
  const 항목들 = await 저장소항목(뿌리폴더);
  const 항목표 = new Map(항목들.map((x) => [x.id, x]));
  const 판정표 = new Map(받은.판정.map((x) => [x.id, x]));
  const 새장부 = JSON.parse(JSON.stringify(장부));
  const 확정할 = new Set();
  for (const id of Object.keys(판단항목)) if (!항목표.has(id)) throw new Error(`판단 파일의 ${id}는 자료에 없는 항목이다`);
  if (o.같음) for (const x of 받은.판정) if (x.같음 && 항목표.has(x.id)) 확정할.add(x.id);
  const 줄글 = (u) => { try { return fs.readFileSync(path.join(뿌리(), '원문', `${열쇠(u)}.txt`), 'utf8').split(/\n/).slice(1).join('\n'); } catch { return ''; } };
  for (const [id, 판] of Object.entries(판단항목)) {
    const 항목 = 항목표.get(id);
    const 출처 = [...new Set([항목.주소, ...(판.출처 || (장부.항목[id] || {}).출처 || [])])];
    for (const u of 출처) { const s = 받은.출처[u]; if (!s || !s.받음 || s.껍데기) throw Object.assign(new Error(`${id}: 출처 ${u}를 이번에 받지 못했다 — 확정하지 않는다`), { 끝: 3 }); }
    if (!항목.첫화면) {
      const 닻 = 판.닻 || (장부.항목[id] || {}).닻 || [];
      if (!닻.length) throw Object.assign(new Error(`${id}: 닻이 없다`), { 끝: 3 });
      const 글 = 출처.map(줄글).join('\n');
      const 빠진 = 닻.filter((d) => !글.includes(d));
      if (빠진.length) throw Object.assign(new Error(`${id}: 받은 본문에 없는 닻 ${빠진.map((d) => `「${d}」`).join(' ')}`), { 끝: 3 });
      새장부.항목[id] = { 출처, 닻 };
    }
    확정할.add(id);
  }
  // 받을 수 없는 첨부(로그인 · 지운 파일)는 까닭과 함께 판단 파일의 「첨부제외」로만 뺀다: { "<출처>": ["<첨부 주소>"] }
  for (const [u, 뺄] of Object.entries(판단.첨부제외 || {})) {
    if (!Array.isArray(뺄) || !판단.까닭) throw new Error('첨부제외에는 주소 목록과 판단 파일의 「까닭」이 있어야 한다');
    const s = 받은.출처[u];
    if (!s) throw new Error(`첨부제외의 출처 ${u}를 이번에 받지 않았다`);
    for (const a of 뺄) delete s.첨부[a];
    새장부.출처[u] = { ...(새장부.출처[u] || {}), 첨부제외: [...new Set([...((새장부.출처[u] || {}).첨부제외 || []), ...뺄])] };
  }
  // 출처 기준은 그 출처를 쓰는 항목이 이번에 모두 확정될 때만 올린다.
  const 출처쓰임 = new Map();
  for (const x of 항목들) for (const u of 항목출처(x, 새장부)) 출처쓰임.set(u, [...(출처쓰임.get(u) || []), x.id]);
  const 미룬출처 = [];
  for (const [u, ids] of 출처쓰임) {
    const s = 받은.출처[u];
    if (!s || !s.받음 || s.껍데기) continue;
    if (!ids.every((id) => 확정할.has(id))) { if (ids.some((id) => 확정할.has(id))) 미룬출처.push(u); continue; }
    const 첫화면 = ids.some((id) => 항목표.get(id).첫화면);
    const 옛 = 새장부.출처[u] || {};
    if (!첫화면 && Object.values(s.첨부).some((h) => typeof h !== 'string')) throw Object.assign(new Error(`출처 ${u}의 첨부를 다 받지 못했다 — 기준으로 삼지 않는다(받을 수 없는 첨부는 판단 파일의 첨부제외)`), { 끝: 3 });
    새장부.출처[u] = 첫화면 ? { 꼴: '첫화면', 제목: 옛.제목 || null, 받기: s.받음, 확정: new Date(지금).toISOString() }
      : { 꼴: '글', 받기: s.받음, 본문해시: s.본문해시, 첨부: s.첨부, ...(옛.첨부제외 ? { 첨부제외: 옛.첨부제외 } : {}), ...(옛.그림첨부 ? { 그림첨부: 옛.그림첨부 } : {}), 확정: new Date(지금).toISOString() };
  }
  // 감시 쪽: 막는 항목이 모두 확정되면 지금 판을 기준으로
  for (const [u, 감] of Object.entries(새장부.감시 || {})) {
    const s = (받은.감시 || {})[u];
    if (s && s.받음 && (감.막는항목 || []).every((id) => 확정할.has(id))) 새장부.감시[u] = { ...감, 본문해시: s.본문해시, 확정: new Date(지금).toISOString() };
  }
  // 첫 화면 안내의 기준 제목: 판단 파일이 주면 그것
  for (const [id, 판] of Object.entries(판단항목)) {
    const 항목 = 항목표.get(id);
    if (항목.첫화면 && 판.제목) { const s = 받은.출처[항목.주소]; if (!s.제목.includes(판.제목)) throw new Error(`${id}: 받은 제목 「${s.제목}」에 「${판.제목}」이 없다`); 새장부.출처[항목.주소] = { ...(새장부.출처[항목.주소] || {}), 꼴: '첫화면', 제목: 판.제목, 받기: s.받음, 확정: new Date(지금).toISOString() }; }
    if (항목.첫화면 && !새장부.출처[항목.주소]?.제목) throw new Error(`${id}: 첫 화면 기준 제목이 없다 — 판단 파일에 "제목"을 준다`);
  }
  // 자료 파일 고치기
  const 모든id = 항목들.map((x) => x.id);
  const 파일별 = new Map();
  for (const id of 확정할) { const x = 항목표.get(id); 파일별.set(x.파일, [...(파일별.get(x.파일) || []), id]); }
  const 고친 = [];
  const 새글들 = new Map();
  for (const [파일, ids] of 파일별) {
    const 경로 = path.join(뿌리폴더, 자료폴더, 파일);
    const 옛글 = fs.readFileSync(경로, 'utf8');
    const r = 확인일고친글(옛글, ids, 날짜, 모든id);
    if (r.바뀐.length) 새글들.set(경로, { 옛글, 새글: r.글 });
    고친.push(...r.바뀐.map((b) => ({ ...b, 파일 })));
  }
  // 투그릭 환율: 받기가 받은 값이 자료보다 새 날이면 MNT_RATE 한 줄만 고친다(확인일을 고친 글이 있으면 그 위에 얹는다).
  const 유학경로 = path.join(뿌리폴더, 자료폴더, 'study-data.mjs');
  const 유학 = 새글들.get(유학경로) || { 옛글: fs.readFileSync(유학경로, 'utf8') };
  const 환율 = 환율고친글(유학.새글 ?? 유학.옛글, 받은.환율);
  if (환율.글) 새글들.set(유학경로, { 옛글: 유학.옛글, 새글: 환율.글 });
  const 환율요약 = { 옛: 환율.옛, ...(환율.새 ? { 새: 환율.새 } : {}), ...(환율.그대로 ? { 그대로: 환율.그대로 } : {}), ...(환율.막힘 ? { 막힘: 환율.막힘 } : {}) };
  const 요약 = { 날짜, 확정: [...확정할].sort(), 확인일고침: 고친, 미룬출처, 장부바뀜: 장부글(새장부) !== 장부글(장부), 볼것남음: 받은.판정.filter((x) => !x.같음 && !확정할.has(x.id)).map((x) => x.id), 환율: 환율요약 };
  if (!쓰기) return { 미리보기: true, ...요약 };
  try {
    for (const [경로, { 새글 }] of 새글들) fs.writeFileSync(경로, 새글);
    다시읽어대조(뿌리폴더, 항목들, 확정할, 날짜, 환율.새 || 환율.옛);
  } catch (e) {
    for (const [경로, { 옛글 }] of 새글들) fs.writeFileSync(경로, 옛글);
    throw e;
  }
  fs.writeFileSync(o.장부파일 || 장부경로, 장부글(새장부));
  for (const [u, s] of Object.entries(받은.출처)) {
    if (!새장부.출처[u] || 새장부.출처[u].확정 !== new Date(지금).toISOString()) continue;
    const 지금판 = path.join(뿌리(), '원문', `${s.열쇠}.txt`);
    if (fs.existsSync(지금판)) fs.copyFileSync(지금판, path.join(뿌리(), '원문', `${s.열쇠}.확정.txt`));
  }
  return { 미리보기: false, ...요약 };
}

const 잠금파일 = () => path.join(뿌리(), '회차.lock');
/** 이 도구가 든 작업본의 자리. 회차마다 작업본이 다르므로, 이름 없이 풀 때 내가 잡은 잠금인지 이것으로 가린다. */
const 이자리 = 저장소.replaceAll('\\', '/').toLowerCase();
/** 잠금 글 → { 이름, 때, 남음(ms), 자리 }. 깨졌거나 수명이 지났으면 null이다. */
function 잠금풀이(글, 지금 = Date.now()) {
  try {
    const 있음 = JSON.parse(글), 남음 = 잠금수명 - (지금 - Date.parse(있음.때));
    return 남음 > 0 ? { 이름: 있음.이름, 때: 있음.때, 남음, 자리: 있음.자리 } : null;
  } catch { return null; }
}
/**
 * 지금 잡힌 잠금. 없거나 수명이 지났으면 null이다. 겉 공개(공개판짓기.mjs --잠금)도 이것으로 본다.
 * 파일이 있는데 읽지 못하면(다른 프로그램이 물고 있다) 던진다. 없는 것으로 보면 풀기가 「잡힌 잠금이 없다」로 끝나 잠금이 그대로 남는다(4차 교차 검수 GB11 · 카본 B4).
 */
export function 잠금보기(지금 = Date.now()) {
  let 글;
  try { 글 = fs.readFileSync(잠금파일(), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error(`잠금 파일을 읽지 못했다(${e.code || e.message}). 파일을 물고 있는 프로그램을 닫고 다시 한다: ${잠금파일()}`);
  }
  return 잠금풀이(글, 지금);
}
/**
 * 수명이 지났거나 깨진 잠금을 치운다. 문(폴더)을 만든 하나만 들어와 다시 읽고 지우므로, 그사이 남이 새로 잡은 잠금은 건드리지 않는다.
 * 읽지 못한 것은 깨진 것과 다르다(다른 프로그램이 잠깐 물고 있을 수 있다). 그때도 건드리지 않는다.
 */
export function 낡은잠금치우기(파일) {
  const 문 = `${파일}.치우는중`;
  try { fs.mkdirSync(문); } catch (e) {
    if (!['EEXIST', 'EPERM', 'EACCES'].includes(e.code)) throw e;
    try { if (Date.now() - fs.statSync(문).mtimeMs > 60_000) fs.rmdirSync(문); } catch { /* 방금 나갔다 */ } // 치우다 꺼진 프로세스가 남긴 문은 1분 뒤에 연다
    return;
  }
  try {
    if (!잠금풀이(fs.readFileSync(파일, 'utf8'))) { fs.rmSync(파일); console.log('버린 잠금 · 수명이 지났거나 읽을 수 없어 치웠다'); }
  } catch { /* 이미 없거나 잠깐 읽지 못했다. 다음 차례에 다시 본다 */ } finally { try { fs.rmdirSync(문); } catch { /* 1분 뒤에 다른 쪽이 연다 */ } }
}

function 잠금(o) {
  const 파일 = 잠금파일();
  fs.mkdirSync(뿌리(), { recursive: true });
  const 동작 = o._[1];
  if (동작 !== '잡기' && 동작 !== '풀기') { console.error('잠금 잡기|풀기'); return 2; }
  let 지금것;
  try { 지금것 = 잠금보기(); } catch (e) { console.error(e.message); return 1; }
  if (동작 === '풀기') {
    if (!지금것) { console.log('잡힌 잠금이 없다'); return 0; }
    // 이름을 주면 그 이름이 쥔 것만 푼다. 이름 없이 부르는 것은 자료 회차의 마지막 단계다. 늦게 깨어난 회차가 겉 공개나 다음 회차의 잠금을 지우지 않도록, 회차 이름(MMDD-05, MMDD-17)이나 이름 없이 잡은 것이면서 이 작업본에서 잡은 것만 푼다.
    const 내것 = o.이름 ? 지금것.이름 === o.이름 : /^(?:\d{4}-(?:05|17)|pid-\d+)$/.test(지금것.이름) && (!지금것.자리 || 지금것.자리 === 이자리);
    if (!내것) { console.log(`그대로 둠 · ${지금것.이름}이 ${서울(Date.parse(지금것.때))}부터 쥔 잠금이다. 내 잠금이 아니면 지우지 않는다`); return o.이름 ? 3 : 0; }
    try { fs.rmSync(파일); } catch (e) { if (e.code !== 'ENOENT') { console.error(`잠금을 지우지 못했다(${e.message}). 파일을 물고 있는 프로그램을 닫고 다시 푼다: ${파일}`); return 1; } }
    console.log('잠금 풂');
    return 0;
  }
  // 다 적은 파일을 잠금 자리에 잇는다(link). 이미 있으면 되지 않으므로, 둘이 한꺼번에 불러도 하나만 잡고 반만 적힌 잠금이 보이지 않는다.
  const 잡을이름 = o.이름 || `pid-${process.pid}`, 쓴것 = `${파일}.${process.pid}`;
  fs.writeFileSync(쓴것, JSON.stringify({ 이름: 잡을이름, 때: new Date().toISOString(), 자리: 이자리 }));
  try {
    for (let 차례 = 1; 차례 <= 5; 차례 += 1) {
      if (차례 > 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * 차례);
      try { fs.linkSync(쓴것, 파일); console.log(`잠금 잡음 · ${잡을이름}`); return 0; } catch (e) { if (e.code !== 'EEXIST') throw e; }
      let 있음;
      try { 있음 = 잠금보기(); } catch (e) { console.error(e.message); return 1; }
      if (있음) { console.log(`막힘 · ${있음.이름}이 ${서울(Date.parse(있음.때))}부터 잡고 있다`); return 3; }
      낡은잠금치우기(파일);
    }
    console.log('막힘 · 다른 쪽이 먼저 잡았다');
    return 3;
  } finally { fs.rmSync(쓴것, { force: true }); }
}

const 도움글 = `사용: node tools/path자료/원문대조.mjs 받기 [--json] [--브라우저안함]
      node tools/path자료/원문대조.mjs 확정 [--같음] [--판단 <판단.json>] [--날짜 YYYY-MM-DD] [--실행]
      node tools/path자료/원문대조.mjs 찾기 <주소> <낱말…>
      node tools/path자료/원문대조.mjs 목록 [--json]
      node tools/path자료/원문대조.mjs 잠금 잡기|풀기 [--이름 <회차>]   (풀기에 이름을 주면 그 이름이 쥔 것만, 주지 않으면 이 작업본의 회차가 쥔 것만 푼다)`;

export async function main(argv) {
  const o = 인자(argv);
  const 명령 = o._[0];
  if (o.도움 || !명령) { console.log(도움글); return o.도움 ? 0 : 2; }
  if (명령 === '목록') {
    const 장부 = 장부읽기(), xs = await 저장소항목();
    if (o.json) console.log(JSON.stringify(xs.map((x) => ({ ...x, 출처: 항목출처(x, 장부), 닻: (장부.항목[x.id] || {}).닻 || [] })), null, 1));
    else for (const x of xs) console.log(`${x.checkedAt} ${x.종류} ${x.id} — ${항목출처(x, 장부).join(' , ')}${(장부.항목[x.id] || {}).닻 ? ` · 닻 ${장부.항목[x.id].닻.length}` : ''}`);
    return 0;
  }
  if (명령 === '받기') {
    const r = await 받기(o);
    if (o.json) console.log(JSON.stringify({ 파일: r.파일, 판정: r.판정 }, null, 1));
    else console.log(`${받기보고(r)}\n결과: ${r.파일}`);
    return 0;
  }
  if (명령 === '확정') {
    try {
      const r = await 확정(o);
      console.log(`${r.미리보기 ? '[미리 보기] ' : ''}확정 ${r.확정.length}개 · 확인일 고침 ${r.확인일고침.length}개(${r.날짜}) · 장부 ${r.장부바뀜 ? '바뀜' : '그대로'}`);
      for (const b of r.확인일고침) console.log(`  ${b.파일} ${b.id} ${b.옛} → ${r.날짜}`);
      const 환 = r.환율 || {};
      // 예약 회차가 이 줄을 보고 MNT_RATE 고침을 자기 회차의 값 고침으로 싣는다(출처 주소는 검수 배경에 그대로 적는다).
      if (환.새) console.log(`투그릭 환율 ${환.옛.perWon}(${환.옛.rateDate}) → ${환.새.perWon}(${환.새.rateDate}) · study-data.mjs MNT_RATE · 이 회차의 값 고침(출처 ${환율쪽})`);
      else if (환.막힘) console.log(`투그릭 환율 막힘(자료는 그대로 두고 회차는 이어 간다) · ${환.막힘}`);
      else if (환.그대로) console.log(`투그릭 환율 그대로 · ${환.그대로}`);
      if (r.미룬출처.length) console.log(`기준을 올리지 않은 출처(쓰는 항목이 다 확정되지 않음): ${r.미룬출처.join(' , ')}`);
      if (r.볼것남음.length) console.log(`아직 볼 것: ${r.볼것남음.join(' · ')}`);
      if (r.미리보기) console.log('쓰려면 같은 명령에 --실행');
      return 0;
    } catch (e) { console.error(`막힘 · ${e.message}`); return e.끝 || 1; }
  }
  if (명령 === '찾기') {
    const [, 주소, ...낱말] = o._;
    if (!주소 || !낱말.length) { console.error(도움글); return 2; }
    let 글;
    try { 글 = fs.readFileSync(path.join(뿌리(), '원문', `${열쇠(주소)}.txt`), 'utf8'); } catch { console.error(`받은 본문이 없다 — 먼저 받기(${주소})`); return 3; }
    const 줄들 = 글.split(/\n/).slice(1);
    for (const [i, l] of 줄들.entries()) if (낱말.some((w) => l.includes(w))) console.log(`${String(i + 1).padStart(4)}  ${l}`);
    return 0;
  }
  if (명령 === '잠금') return 잠금(o);
  console.error(도움글);
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
