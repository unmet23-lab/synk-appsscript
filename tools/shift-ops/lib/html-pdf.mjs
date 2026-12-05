// 자립형 A4 HTML, PDF 굽기, CSV 읽기. 바깥 자원(CDN)을 부르지 않는다.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const 브랜드폰트 = require('../../lib/브랜드폰트.js');

/** HTML 글자와 속성 값에 안전하게 넣는다. */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 공통 A4 인쇄 스타일. 흰 종이 고대비, SHIFT 화면(experiences/shift-lectures/style.css)의 색을 따른다. */
export const PRINT_CSS = `
@page { size: A4; margin: 14mm; }
:root { --ink:#10131a; --muted:#565a61; --line:#d9dde2; --soft:#f5f6f8; --green:#2e6b46; --green-deep:#1e4d31; --warn:#a2342b; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: var(--ink); }
body { font-family: 'SUIT Variable', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; font-size: 10.5pt; line-height: 1.55;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; word-break: keep-all; overflow-wrap: anywhere; }
.page { max-width: 182mm; margin: 0 auto; padding: 0; }
.page + .page { break-before: page; page-break-before: always; }
@media screen { body { background: #eceef1; } .page { background: #fff; padding: 14mm; margin: 8mm auto; box-shadow: 0 1px 4px rgba(0,0,0,.12); max-width: 210mm; } }
h1 { font-size: 20pt; line-height: 1.25; margin: 0 0 2mm; font-weight: 800; letter-spacing: -0.01em; }
h2 { font-size: 13pt; margin: 6mm 0 2.5mm; font-weight: 800; color: var(--green-deep); break-after: avoid; }
h3 { font-size: 11pt; margin: 3mm 0 1.5mm; font-weight: 700; break-after: avoid; }
p { margin: 0 0 2mm; }
ul, ol { margin: 0 0 2mm; padding-left: 5mm; }
li { margin: 0 0 1mm; }
table { width: 100%; border-collapse: collapse; margin: 0 0 3mm; break-inside: avoid; }
th, td { border: 0.3mm solid var(--line); padding: 1.6mm 2.2mm; text-align: left; vertical-align: top; }
th { background: var(--soft); font-weight: 700; white-space: nowrap; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.brand { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 0.6mm solid var(--ink); padding-bottom: 2mm; margin-bottom: 4mm; }
.brand b { font-size: 11pt; letter-spacing: 0.08em; }
.brand span { color: var(--muted); font-size: 9pt; }
.lead { font-size: 11.5pt; color: var(--ink); }
.muted { color: var(--muted); font-size: 9pt; }
.box { border: 0.3mm solid var(--line); border-radius: 2mm; padding: 3mm 4mm; margin: 0 0 3mm; break-inside: avoid; }
.box.green { border-color: var(--green); }
.box.warn { border-color: var(--warn); }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; }
.tag { display: inline-block; border: 0.3mm solid var(--green); color: var(--green-deep); border-radius: 10mm; padding: 0 2.4mm; font-size: 8.5pt; font-weight: 700; margin-right: 1mm; }
.sample-banner { border: 0.5mm dashed var(--warn); color: var(--warn); font-weight: 800; text-align: center; padding: 1.6mm; margin: 0 0 3mm; border-radius: 1.5mm; }
.total td { font-weight: 800; }
.stat { font-size: 16pt; font-weight: 800; }
.avoid { break-inside: avoid; }
footer.note { margin-top: 4mm; border-top: 0.3mm solid var(--line); padding-top: 2mm; color: var(--muted); font-size: 8.5pt; }
`;

/** 자립형 HTML 문서. 브랜드 서체(SUIT)는 tools/lib/브랜드폰트.js의 심기()로 문서 안에 심는다. */
export function htmlDocument({ title, body, extraCss = '' }) {
  const raw = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${PRINT_CSS}${extraCss}</style>
</head>
<body>
${body}
</body>
</html>
`;
  return 브랜드폰트.심기(raw).html;
}

export const sampleBanner = (on) => (on ? '<div class="sample-banner">가상 예시 · 실제 기관과 수강생의 자료가 아닙니다</div>' : '');

/* ── PDF ───────────────────────────────────────────────────────────── */

function onPath(name) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    const p = path.join(d, name);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* 없음 */ }
  }
  return null;
}

/** 로컬 Chrome 또는 Edge 실행 파일을 찾는다. 못 찾으면 null. */
export function findBrowser(env = process.env, platform = process.platform) {
  const exists = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };
  if (env.CHROME_PATH && exists(env.CHROME_PATH)) return env.CHROME_PATH;
  const candidates = [];
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA,
      'C:\\Program Files', 'C:\\Program Files (x86)'].filter(Boolean);
    for (const r of roots) {
      candidates.push(path.win32.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(path.win32.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  }
  for (const c of candidates) if (exists(c)) return c;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    const p = onPath(name);
    if (p) return p;
  }
  return null;
}

/** Chrome이 끝난 직후 Windows가 파일을 늦게 놓아도 임시 폴더가 남지 않게 몇 번 더 지운다. */
export function removeDirWithRetry(dir, { tries = 4, waitMs = 80 } = {}) {
  for (let n = 0; n < tries; n++) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 아래에서 다시 본다 */ }
    if (!fs.existsSync(dir)) return true;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
  }
  return !fs.existsSync(dir);
}

// Chrome의 GPU 도우미가 몇 초 더 잡고 있어 바로 못 지운 폴더. 다음 PDF를 구울 때와 프로세스가 끝날 때 다시 지운다.
const leftoverProfiles = new Set();
let exitSweepInstalled = false;
function sweepLeftovers({ tries = 1 } = {}) {
  for (const dir of [...leftoverProfiles]) if (removeDirWithRetry(dir, { tries, waitMs: 0 })) leftoverProfiles.delete(dir);
}
function dropProfile(dir) {
  if (removeDirWithRetry(dir, { tries: 6, waitMs: 150 })) return;
  leftoverProfiles.add(dir);
  if (!exitSweepInstalled) {
    exitSweepInstalled = true;
    process.once('exit', () => sweepLeftovers({ tries: 3 }));
  }
}

/**
 * HTML 파일을 PDF로 굽는다. 셸을 거치지 않고(execFileSync) 인자를 배열로 넘긴다.
 * @returns {{ok:true, pdfPath:string, browser:string} | {ok:false, error:string}}
 */
export function renderPdfFromHtml(htmlPath, pdfPath, { browser = findBrowser(), timeoutMs = 120000, force = false } = {}) {
  const htmlAbs = path.resolve(htmlPath);
  const pdfAbs = path.resolve(pdfPath);
  if (!fs.existsSync(htmlAbs)) return { ok: false, error: `HTML 파일이 없습니다: ${htmlAbs}` };
  if (!browser) {
    return {
      ok: false,
      error: 'PDF를 만들 Chrome이나 Edge를 찾지 못했습니다. HTML은 저장됐으니 브라우저로 열어 인쇄(PDF로 저장)하시거나, '
        + 'CHROME_PATH 환경변수에 chrome.exe 또는 msedge.exe 경로를 넣고 다시 실행해 주세요.',
    };
  }
  fs.mkdirSync(path.dirname(pdfAbs), { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-ops-pdf-'));
  // Chrome은 임시 프로필 폴더 안에 굽고, 다 구운 뒤에만 최종 자리로 옮긴다.
  const tmpPdf = path.join(profile, 'out.pdf');
  if (!force && fs.existsSync(pdfAbs)) {
    dropProfile(profile);
    return { ok: false, code: 'EEXIST', error: `이미 같은 이름의 파일이 있습니다: ${pdfAbs} (덮어쓰려면 --force를 넣으세요.)` };
  }
  try {
    execFileSync(browser, [
      '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', `--user-data-dir=${profile}`, `--print-to-pdf=${tmpPdf}`, pathToFileURL(htmlAbs).href,
    ], { stdio: 'ignore', timeout: timeoutMs, windowsHide: true });
    const head = fs.existsSync(tmpPdf) ? fs.readFileSync(tmpPdf).subarray(0, 5).toString('latin1') : '';
    if (head !== '%PDF-') return { ok: false, error: `브라우저가 PDF를 만들지 못했습니다(${browser}).` };
    if (!force) {
      // --force가 없으면 OS 수준 배타 복사(COPYFILE_EXCL)로, 그사이 다른 실행이 만든 파일도 덮어쓰지 않는다.
      try {
        fs.copyFileSync(tmpPdf, pdfAbs, fs.constants.COPYFILE_EXCL);
      } catch (e) {
        if (e.code === 'EEXIST') return { ok: false, code: 'EEXIST', error: `이미 같은 이름의 파일이 있습니다: ${pdfAbs} (덮어쓰려면 --force를 넣으세요.)` };
        throw e;
      }
    } else {
      // --force면 같은 폴더의 임시 파일에 다 복사한 뒤 이름을 바꿔 넣는다. 그 자리가 심볼릭 링크여도 링크가 가리키던
      // 원본을 덮어쓰지 않고 링크 항목만 바뀌며, 복사 도중 실패해도 기존 PDF는 그대로 남는다.
      const sameDirTmp = `${pdfAbs}.${process.pid}.tmp`;
      try {
        fs.copyFileSync(tmpPdf, sameDirTmp);
        fs.renameSync(sameDirTmp, pdfAbs);
      } catch (e) {
        try { fs.unlinkSync(sameDirTmp); } catch { /* 이미 없으면 그만 */ }
        throw e;
      }
    }
    return { ok: true, pdfPath: pdfAbs, browser };
  } catch (e) {
    return { ok: false, error: `PDF 굽기에 실패했습니다(${path.basename(browser)}): ${e.message}` };
  } finally {
    dropProfile(profile);
    sweepLeftovers();
  }
}

/* ── CSV ───────────────────────────────────────────────────────────── */

/** RFC 4180 CSV를 칸 배열의 배열로 읽는다(BOM 제거, "" 이스케이프, 칸 안 줄바꿈). */
export function parseCsvRows(text) {
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** 첫 행을 머리로 삼아 객체 배열로 바꾼다. 빈 행은 버린다. */
export function parseCsv(text) {
  const rows = parseCsvRows(text);
  if (!rows.length) return [];
  const header = rows[0].map((h, i) => h.trim() || `칸${i + 1}`);
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}
