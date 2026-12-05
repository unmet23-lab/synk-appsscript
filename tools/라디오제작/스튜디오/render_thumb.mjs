#!/usr/bin/env node
// SYNK 브리핑 라디오 회차 유튜브 썸네일(1280×720) 렌더러.
//   node tools/라디오제작/스튜디오/render_thumb.mjs --title <제목> [--subtitle <부제>] [--date YYYY-MM-DD] --out <thumb.jpg> [--studio-dir <dir>]
// 정본 로고(SYNK-Paper-정밀.svg의 #sl-syn · #sl-k) + SUIT + 3D 스튜디오 plate_shared.jpg(없으면 어두운 호두나무 톤) 위에
// 헤드라인 최대 2줄과 부제 한 줄을 얹는다. 출력이 .png면 PNG, 그 밖에는 JPEG(품질 94)이고 언제나 2MB 이하로 맞춘다.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolveStudioAssets, REPO_ROOT, STUDIO_HERE } from './경로.mjs';

export const THUMB_WIDTH = 1280;
export const THUMB_HEIGHT = 720;
export const THUMB_MAX_BYTES = 2 * 1024 * 1024;
export const THUMB_BADGE = 'AI 시대 트렌드 분석';
const SUBTITLE_MAX = 32;
// 끝의 리눅스 자리는 CI 러너(ubuntu)에 깔린 Chrome이다. 그래야 AUTO4 실제 굽기 시험이 CI에서도 건너뛰지 않고 돈다.
const CHROME_CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].filter(Boolean);
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
/** 발행 제목에서 「| SYNK 브리핑 …」 꼬리를 뗀 헤드라인. */
export function thumbHeadline(title) {
  return oneLine(title).replace(/\s*[|｜]\s*SYNK\s*브리핑.*$/i, '').trim() || oneLine(title);
}
/** 부제 한 줄(최대 32자, 넘치면 말줄임). */
export function thumbSubtitle(subtitle, max = SUBTITLE_MAX) {
  const t = oneLine(subtitle);
  return [...t].length <= max ? t : `${[...t].slice(0, max - 1).join('').replace(/[\s,·:;(]+$/, '')}…`;
}
/** 회차 이름(YYYY-MM-DD가 들어 있으면 YYYY.MM.DD). */
export function thumbEpisodeLabel(episodeId) {
  const m = String(episodeId ?? '').match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : oneLine(episodeId);
}

/** PNG · JPEG 머리에서 가로세로를 읽는다(못 읽으면 null). */
export function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'jpeg', width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

/** 저장소 파일 + 플레이트(/__plate/)만 내주는 로컬 서버. */
function serveThumb(plateFile) {
  const send = (res, file) => {
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  };
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.startsWith('/__plate/')) return send(res, plateFile);
      const file = path.join(REPO_ROOT, p);
      if (!file.startsWith(REPO_ROOT)) { res.writeHead(403); return res.end(); }
      return send(res, file);
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

/**
 * 회차 썸네일을 굽는다.
 * @returns {Promise<{ outPath: string, width: number, height: number, bytes: number, format: 'png'|'jpeg', quality: number|null, plate: boolean, titleFontPx: number, titleLines: number }>}
 */
export async function renderEpisodeThumb({ title, subtitle = '', episodeId = '', outPath, studioAssets = null }) {
  if (!oneLine(title)) throw new Error('썸네일 제목(title)이 필요합니다.');
  if (!outPath) throw new Error('outPath가 필요합니다.');
  const out = path.resolve(outPath);
  const png = path.extname(out).toLowerCase() === '.png';
  const assets = studioAssets || resolveStudioAssets();
  const plateFile = assets?.files?.plateShared || null;
  const params = { title: thumbHeadline(title), subtitle: thumbSubtitle(subtitle), episodeLabel: thumbEpisodeLabel(episodeId), badge: THUMB_BADGE, plateUrl: plateFile ? '/__plate/plate_shared.jpg' : '' };
  const { chromium } = await import('playwright');
  const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  const server = await serveThumb(plateFile);
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args: ['--force-color-profile=srgb'] });
  const logs = [];
  try {
    const page = await browser.newPage({ viewport: { width: THUMB_WIDTH, height: THUMB_HEIGHT }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => logs.push(`ERR ${e.message}`)); page.on('console', (m) => logs.push(m.text()));
    await page.addInitScript((p) => { window.__THUMB_PARAMS = p; }, params);
    const rel = path.relative(REPO_ROOT, path.join(STUDIO_HERE, 'thumb.html')).split(path.sep).map(encodeURIComponent).join('/');
    await page.goto(`http://127.0.0.1:${server.address().port}/${rel}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const layout = await page.evaluate(() => ({ ...(window.__layout || {}), error: window.__error || null }));
    const errs = logs.filter((l) => /^ERR/.test(l));
    if (layout.error || errs.length) throw new Error(`썸네일 페이지 오류: ${layout.error || errs.join('\n')}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const clip = { x: 0, y: 0, width: THUMB_WIDTH, height: THUMB_HEIGHT };
    let buf; let quality = null;
    if (png) buf = await page.screenshot({ type: 'png', clip });
    else {
      for (quality of [94, 90, 85, 80, 70]) {
        buf = await page.screenshot({ type: 'jpeg', quality, clip });
        if (buf.length <= THUMB_MAX_BYTES) break;
      }
    }
    if (buf.length > THUMB_MAX_BYTES) throw new Error(`썸네일이 2MB를 넘습니다(${(buf.length / 1e6).toFixed(2)}MB)${png ? ' — .jpg로 저장하세요' : ''}.`);
    const size = imageSize(buf);
    if (!size || size.width !== THUMB_WIDTH || size.height !== THUMB_HEIGHT) throw new Error(`썸네일 크기가 ${size ? `${size.width}×${size.height}` : '알 수 없음'}입니다(필요 1280×720).`);
    const tmp = `${out}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, out);
    return { outPath: out, width: size.width, height: size.height, bytes: buf.length, format: size.type, quality, plate: !!layout.plate, titleFontPx: layout.titleFontPx, titleLines: layout.titleLines };
  } finally { await browser.close(); server.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2); const v = (k, d = null) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (a.includes('--help') || !v('--title') || !v('--out')) {
    console.log('node tools/라디오제작/스튜디오/render_thumb.mjs --title <제목> [--subtitle <부제>] [--date YYYY-MM-DD] --out <thumb.jpg> [--studio-dir <dir>]');
    process.exit(a.includes('--help') ? 0 : 1);
  }
  try {
    const r = await renderEpisodeThumb({ title: v('--title'), subtitle: v('--subtitle', ''), episodeId: v('--date', ''), outPath: v('--out'), studioAssets: resolveStudioAssets({ dir: v('--studio-dir') }) });
    console.log(JSON.stringify(r, null, 1));
  } catch (e) { console.error(`❌ ${e.message}`); process.exit(1); }
}
