#!/usr/bin/env node
// SYNK 브리핑 라디오 회차 유튜브 썸네일(1280×720) 렌더러.
//   node tools/라디오제작/스튜디오/render_thumb.mjs --title <제목> [--subtitle <부제>] [--date YYYY-MM-DD] --out <thumb.jpg> [--studio-dir <dir>]
//       [--variant studio|contrast|cutout] [--cutout <피사체.png>]
//   node tools/라디오제작/스튜디오/render_thumb.mjs --title <제목> … --ab <폴더> [--cutout <피사체.png>]   A(studio) · B(contrast) · C(cutout) 3종 + 비교 시트 + manifest
// 정본 로고(synk-master-white.svg의 두 경로) + SUIT + 3D 스튜디오 plate_shared.jpg(없으면 어두운 호두나무 톤) 위에
// 헤드라인 최대 2줄과 부제 한 줄을 얹는다. 출력이 .png면 PNG, 그 밖에는 JPEG(품질 94)이고 언제나 2MB 이하로 맞춘다.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveStudioAssets, REPO_ROOT, STUDIO_HERE } from './경로.mjs';
import { studioLogoUrl } from './브랜드로고.mjs';
import { runFfmpeg, inputArgs, renameWithRetry } from '../lib/공용.mjs';

export const THUMB_WIDTH = 1280;
export const THUMB_HEIGHT = 720;
export const THUMB_MAX_BYTES = 2 * 1024 * 1024;
export const THUMB_BADGE = 'AI 시대 트렌드 분석';
/** A/B 시안: A studio(기본) · B contrast(딥 네이비 대비) · C cutout(오른쪽 피사체 컷아웃). */
export const THUMB_VARIANTS = ['studio', 'contrast', 'cutout'];
const VARIANT_LETTER = { studio: 'A', contrast: 'B', cutout: 'C' };
const SUBTITLE_MAX = 32;
// 끝의 리눅스 자리는 CI 러너(ubuntu)에 깔린 Chrome이다. 그래야 AUTO4 실제 굽기 시험이 CI에서도 건너뛰지 않고 돈다.
const CHROME_CANDIDATES = [process.env.CHROME_PATH, process.env.SYNK_CHROMIUM_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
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

/**
 * 저장소 파일 + 플레이트(/__plate/) + 컷아웃(/__cutout/, 지정한 그 파일 하나만)을 내주는 로컬 서버.
 * 저장소 파일은 심볼릭 링크까지 푼 실제 경로가 실제 저장소 뿌리 안에 있을 때만 내준다(형제 폴더 · 링크 탈출 차단).
 * root는 시험용으로만 바꾼다.
 */
export function serveThumb(plateFile, cutoutFile = null, { root = REPO_ROOT } = {}) {
  const realRoot = fs.realpathSync(root);
  const end = (res, code) => { res.writeHead(code); res.end(); };
  const send = (res, file) => {
    let stat;
    try { stat = file ? fs.statSync(file) : null; } catch { stat = null; }
    if (!stat || stat.isDirectory()) return end(res, 404);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  };
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return end(res, 400); }
      if (p.includes('\\') || p.includes('\0')) return end(res, 403);
      if (p.startsWith('/__plate/')) return send(res, plateFile);
      // 컷아웃은 요청 경로를 파일 경로로 쓰지 않고, 넘겨받은 파일 하나만 내준다(경로 탈출 불가).
      if (p.startsWith('/__cutout/')) return send(res, cutoutFile);
      const file = path.join(realRoot, p);
      if (!fs.existsSync(file)) return end(res, 404);
      let realFile;
      try { realFile = fs.realpathSync(file); } catch { return end(res, 404); }
      const rel = path.relative(realRoot, realFile);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return end(res, 403);
      return send(res, realFile);
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

/**
 * 회차 썸네일을 굽는다.
 * variant(studio · contrast · cutout)와 cutoutPath(투명 PNG 피사체, C안에서만 싣는다)를 주지 않으면 예전과 똑같이 굽는다.
 * @returns {Promise<{ outPath: string, width: number, height: number, bytes: number, format: 'png'|'jpeg', quality: number|null, plate: boolean, titleFontPx: number, titleLines: number, variant: string, hasCutout: boolean, sha256: string }>}
 */
export async function renderEpisodeThumb({ title, subtitle = '', episodeId = '', outPath, studioAssets = null, variant = 'studio', cutoutPath = null }) {
  if (!oneLine(title)) throw new Error('썸네일 제목(title)이 필요합니다.');
  if (!outPath) throw new Error('outPath가 필요합니다.');
  if (!THUMB_VARIANTS.includes(variant)) throw new Error(`썸네일 variant는 ${THUMB_VARIANTS.join(' · ')} 중 하나입니다: ${variant}`);
  const cutoutFile = cutoutPath ? path.resolve(cutoutPath) : null;
  if (cutoutFile && (!fs.existsSync(cutoutFile) || !fs.statSync(cutoutFile).isFile())) throw new Error(`컷아웃 그림이 없습니다: ${path.basename(cutoutFile)}`);
  const out = path.resolve(outPath);
  const png = path.extname(out).toLowerCase() === '.png';
  const assets = studioAssets || resolveStudioAssets();
  const plateFile = assets?.files?.plateShared || null;
  const params = { logoUrl: studioLogoUrl(), title: thumbHeadline(title), subtitle: thumbSubtitle(subtitle), episodeLabel: thumbEpisodeLabel(episodeId), badge: THUMB_BADGE, plateUrl: plateFile ? '/__plate/plate_shared.jpg' : '' };
  if (variant !== 'studio' || cutoutFile) Object.assign(params, { variant, cutoutUrl: cutoutFile ? '/__cutout/subject.png' : '' });
  const { chromium } = await import('playwright');
  const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  const server = await serveThumb(plateFile, cutoutFile);
  let browser = null;
  const logs = [];
  try {
    // Chrome 실행이 실패해도 finally에서 서버를 닫는다.
    browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args: ['--force-color-profile=srgb', ...(process.platform !== 'win32' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [])] });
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
    try { fs.writeFileSync(tmp, buf); renameWithRetry(tmp, out); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    return { outPath: out, width: size.width, height: size.height, bytes: buf.length, format: size.type, quality, plate: !!layout.plate, titleFontPx: layout.titleFontPx, titleLines: layout.titleLines,
      variant: layout.variant || variant, hasCutout: !!layout.hasCutout, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
  } finally {
    try { if (browser) await browser.close(); } finally { server.close(); }
  }
}

/**
 * 여러 결과 파일을 한 묶음으로 바꿔 끼운다. 각 dst가 이미 있으면 dst.bak-<pid>로 비켜 두고 src를 dst로 옮긴다.
 * 도중에 실패하면 이미 옮긴 dst를 치우고 모든 .bak-<pid>를 원래 자리로 되돌린 뒤 예외를 다시 던진다. 다 되면 .bak-<pid>를 지운다.
 * rename은 시험에서 실패를 주입할 때만 바꾼다(되돌리기는 언제나 실제 fs.renameSync로 한다).
 */
const STAGE_MARKER = '.synk-ab-stage';
const THUMB_LOCK = '.synk-thumb-commit.lock';
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };

function withThumbDirLock(dir, fn, { timeoutMs = 15000 } = {}) {
  const lockPath = path.join(dir, THUMB_LOCK);
  const deadline = Date.now() + timeoutMs;
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockPath, 'wx');
      fs.writeSync(fd, `${process.pid}\n`);
      fs.closeSync(fd);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let stale = false;
      try {
        const st = fs.statSync(lockPath);
        const pid = Number(fs.readFileSync(lockPath, 'utf8').trim());
        stale = (Number.isInteger(pid) && pid > 0 && pid !== process.pid && !pidAlive(pid)) || (Date.now() - st.mtimeMs > 30000);
      } catch { stale = false; }
      if (stale) {
        const trash = `${lockPath}.stale-${process.pid}-${Date.now()}`;
        try { fs.renameSync(lockPath, trash); fs.rmSync(trash, { force: true }); } catch {}
        continue;
      }
      if (Date.now() >= deadline) throw new Error(`썸네일 출력 폴더 잠금 대기 시간 초과: ${path.basename(dir)}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try { return fn(); } finally { try { fs.rmSync(lockPath, { force: true }); } catch {} }
}

export function commitAtomicGroup(pairs, { rename = fs.renameSync, pid = process.pid, lockDir = null } = {}) {
  if (!pairs.length) return 0;
  const dir = lockDir || path.dirname(path.resolve(pairs[0].dst));
  return withThumbDirLock(dir, () => {
    const backups = [];
    const moved = [];
    try {
      for (const { src, dst } of pairs) {
        if (fs.existsSync(dst)) {
          const bak = `${dst}.bak-${pid}`;
          fs.rmSync(bak, { force: true });
          renameWithRetry(dst, bak, { rename });
          backups.push({ dst, bak });
        }
        renameWithRetry(src, dst, { rename });
        moved.push(dst);
      }
    } catch (error) {
      const rbErrors = [];
      for (const dst of moved.reverse()) { try { fs.rmSync(dst, { force: true }); } catch (re) { rbErrors.push(`치우기 실패(${path.basename(dst)}): ${re.message}`); } }
      for (const { dst, bak } of backups.reverse()) { try { renameWithRetry(bak, dst); } catch (re) { rbErrors.push(`되돌리기 실패(${path.basename(dst)}): ${re.message}`); } }
      if (rbErrors.length) throw new Error(`썸네일 교체 실패(${error.message}) 및 롤백 일부 실패: ${rbErrors.join('; ')}`);
      throw error;
    }
    for (const { bak } of backups) { try { fs.rmSync(bak, { force: true }); } catch { /* 잠겼으면 남겨 둔다 */ } }
    return moved.length;
  });
}

/** outDir에 남은 이 도구의 마커가 있는 .ab-stage-<pid>-* 중 주인 프로세스가 죽은 찌꺼기만 지운다. */
function cleanStaleStages(dir) {
  for (const name of fs.readdirSync(dir)) {
    const m = /^\.ab-stage-(\d+)-/.exec(name);
    if (!m || Number(m[1]) === process.pid) continue;
    const full = path.join(dir, name);
    try {
      if (!fs.statSync(full).isDirectory() || !fs.existsSync(path.join(full, STAGE_MARKER))) continue;
    } catch { continue; }
    try { process.kill(Number(m[1]), 0); continue; } catch (e) { if (e.code !== 'ESRCH') continue; }
    try { fs.rmSync(full, { recursive: true, force: true }); } catch { /* 잠겼으면 다음에 */ }
  }
}

/**
 * A/B 시안 여러 장을 한 번에 굽는다: thumb_A_studio.jpg · thumb_B_contrast.jpg · thumb_C_cutout.jpg(variants 순),
 * 가로 한 줄 비교 시트 thumb_ab_sheet.jpg(장마다 640×360), thumb_ab_manifest.json(파일 이름만, 개인 경로 없음).
 */
export async function renderThumbAbVariants({ title, subtitle = '', episodeId = '', outDir, studioAssets = null, cutoutPath = null, variants = THUMB_VARIANTS, renameImpl = fs.renameSync }) {
  if (!outDir) throw new Error('outDir가 필요합니다.');
  if (!Array.isArray(variants) || !variants.length) throw new Error('variants가 비어 있습니다.');
  for (const v of variants) if (!THUMB_VARIANTS.includes(v)) throw new Error(`썸네일 variant는 ${THUMB_VARIANTS.join(' · ')} 중 하나입니다: ${v}`);
  if (new Set(variants).size !== variants.length) throw new Error('variants에 같은 시안이 겹칩니다.');
  const dir = path.resolve(outDir);
  fs.mkdirSync(dir, { recursive: true });
  cleanStaleStages(dir);
  // 모든 시안 · 시트 · manifest를 스테이징 폴더에서 다 만든 뒤에만 outDir로 옮긴다. 중간에 실패하면 기존 결과는 그대로다.
  const stageDir = path.join(dir, `.ab-stage-${process.pid}-${Date.now()}`);
  fs.mkdirSync(stageDir);
  fs.writeFileSync(path.join(stageDir, STAGE_MARKER), `${process.pid}\n`);
  try {
    const items = [];
    for (const variant of variants) {
      const file = `thumb_${VARIANT_LETTER[variant]}_${variant}.jpg`;
      const r = await renderEpisodeThumb({ title, subtitle, episodeId, outPath: path.join(stageDir, file), studioAssets, variant, cutoutPath: variant === 'cutout' ? cutoutPath : null });
      items.push({ file, variant, width: r.width, height: r.height, bytes: r.bytes, sha256: r.sha256, titleFontPx: r.titleFontPx, titleLines: r.titleLines, hasCutout: r.hasCutout, plate: r.plate });
    }
    const sheetName = 'thumb_ab_sheet.jpg';
    const stageSheet = path.join(stageDir, sheetName);
    const n = items.length;
    const scaled = items.map((_, i) => `[${i}:v]scale=640:360:flags=lanczos,setsar=1[s${i}]`).join(';');
    const filter = n >= 2 ? `${scaled};${items.map((_, i) => `[s${i}]`).join('')}hstack=inputs=${n}[out]` : `${scaled};[s0]null[out]`;
    runFfmpeg([...items.flatMap((it) => inputArgs(path.join(stageDir, it.file))), '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2', '-update', '1', stageSheet], { timeoutMs: 120000 });
    const sheetBuf = fs.readFileSync(stageSheet);
    const sheetSize = imageSize(sheetBuf);
    if (!sheetSize) throw new Error('비교 시트를 만들지 못했습니다.');
    const manifest = {
      // 요청이 아니라 실제로 컷아웃을 실어 구운 시안이 있는지로 적는다
      schema: 'synkbrief-thumb-ab/v1', headline: thumbHeadline(title), episodeLabel: thumbEpisodeLabel(episodeId), cutout: items.some((x) => x.hasCutout),
      sheet: { file: sheetName, width: sheetSize.width, height: sheetSize.height, bytes: sheetBuf.length, sha256: crypto.createHash('sha256').update(sheetBuf).digest('hex') },
      items,
    };
    const manifestName = 'thumb_ab_manifest.json';
    fs.writeFileSync(path.join(stageDir, manifestName), `${JSON.stringify(manifest, null, 2)}\n`);
    // 다 만들어졌을 때만 일괄 교체(manifest는 맨 끝: manifest가 새것이면 그림도 새것).
    // 도중에 한 장이라도 못 옮기면 이미 바꾼 것까지 원래 파일로 되돌려 manifest와 그림 해시가 어긋나지 않게 한다.
    commitAtomicGroup([...items.map((it) => it.file), sheetName, manifestName].map((name) => ({ src: path.join(stageDir, name), dst: path.join(dir, name) })), { rename: renameImpl });
    return { outDir: dir, items, sheetPath: path.join(dir, sheetName), manifestPath: path.join(dir, manifestName) };
  } finally {
    try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { /* Windows 잠금이면 다음 실행 때 남은 .ab-stage-*를 지운다 */ }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2); const v = (k, d = null) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (a.includes('--help') || !v('--title') || (!v('--out') && !v('--ab'))) {
    console.log('node tools/라디오제작/스튜디오/render_thumb.mjs --title <제목> [--subtitle <부제>] [--date YYYY-MM-DD] (--out <thumb.jpg> [--variant studio|contrast|cutout] | --ab <폴더>) [--cutout <피사체.png>] [--studio-dir <dir>]');
    process.exit(a.includes('--help') ? 0 : 1);
  }
  try {
    const common = { title: v('--title'), subtitle: v('--subtitle', ''), episodeId: v('--date', ''), studioAssets: resolveStudioAssets({ dir: v('--studio-dir') }), cutoutPath: v('--cutout') };
    const r = v('--ab')
      ? await renderThumbAbVariants({ ...common, outDir: v('--ab') })
      : await renderEpisodeThumb({ ...common, outPath: v('--out'), variant: v('--variant', 'studio') });
    console.log(JSON.stringify(r, null, 1));
  } catch (e) { console.error(`❌ ${e.message}`); process.exit(1); }
}
