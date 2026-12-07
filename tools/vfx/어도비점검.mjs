#!/usr/bin/env node
// 어도비 점검 — 무인 VFX 마감 전에 Adobe 2027 설치 · AE 27.0 환경설정 · C드라이브 캐시 · BT.709 색 경로를 한 번에 본다.
//
//   node tools/vfx/어도비점검.mjs [--json] [--색검증] [--색검증없음] [--AE버전 27.0]
//
// 1) 설치 앱: After Effects · Premiere Pro · Photoshop · Illustrator · Media Encoder · Acrobat(폴더 이름만 본다, 앱을 띄우지 않는다)
// 2) AE 27.0 환경설정: CRLF 순수성 · "Folder 7"(디스크 캐시)이 C가 아닌 드라이브인지 · Pref_SCRIPTING_FILE_NETWORK_SECURITY = "1" ·
//    "Mercury GPU Accelerator GUID" 존재
// 3) C드라이브 캐시: Roaming/Adobe/Common/Media Cache* · Local/Temp/Adobe 용량, Premiere · AME · Photoshop 설정 폴더 미초기화([]) 경고
// 4) 색 검증(기본 포함): ffmpeg로 순녹색 RGB 패치를 마감레일 delivery 프로필로 왕복 인코딩해
//    ffprobe color_space · color_primaries · color_transfer = bt709, color_range = tv, 그리고 디코딩한 Y 값이 BT.709 행렬(≈173)인지 본다.
//
// 쓰는 프로그램은 ffmpeg · ffprobe뿐이다(Photoshop · Illustrator · AME · Dynamic Link를 무인으로 띄우지 않는다).
// 모든 출력은 사용자 이름 · 홈 경로를 가린다(폴더는 논리 라벨로만 적는다).
//
// 환경 변수(시험 · 다른 PC): SYNK_ADOBE_ROOT(설치 폴더, 기본 C:\Program Files\Adobe), SYNK_ADOBE_ROAMING(기본 %APPDATA%\Adobe),
//                         SYNK_ADOBE_LOCAL_TEMP(기본 %LOCALAPPDATA%\Temp), SYNK_FFMPEG_EXE, SYNK_FFPROBE_EXE
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scrubPaths, encodeDeliveryMp4, probeMedia, isBt709Probe, COLOR_SPEC } from './마감레일.mjs';

export const AE_VERSION = '27.0';
export const ADOBE_APPS = [
  { key: 'afterEffects', label: 'After Effects', re: /^Adobe After Effects/i },
  { key: 'premiere', label: 'Premiere Pro', re: /^Adobe Premiere Pro/i },
  { key: 'photoshop', label: 'Photoshop', re: /^Adobe Photoshop/i },
  { key: 'illustrator', label: 'Illustrator', re: /^Adobe Illustrator/i },
  { key: 'mediaEncoder', label: 'Media Encoder', re: /^Adobe Media Encoder/i },
  { key: 'acrobat', label: 'Acrobat', re: /^(Adobe )?Acrobat/i },
];
/** 미디어 캐시를 한 번은 D 드라이브로 정해 줘야 하는 앱 설정 폴더(Roaming/Adobe 기준). 비어 있으면 미초기화다. */
export const APP_SETTINGS_DIRS = [
  { key: 'premiere', label: 'Premiere Pro', rel: ['Premiere Pro', AE_VERSION] },
  { key: 'mediaEncoder', label: 'Media Encoder', rel: ['Adobe Media Encoder', AE_VERSION] },
  { key: 'photoshop', label: 'Photoshop', rel: ['Adobe Photoshop 2027', 'Adobe Photoshop 2027 Settings'] },
];
export const BT709_GREEN_Y = 173; // 순녹색 RGB(0,255,0) → BT.709 tv 범위 Y = 16 + 219 × 0.7152 ≈ 172.6 (BT.601이면 ≈ 144.6)

const isWin = () => process.platform === 'win32';
/** 호출자가 넘긴 env의 SYNK_FFMPEG_EXE를 먼저 쓴다(12-07 GB6). */
const ffmpegBin = (env = process.env) => (env && env.SYNK_FFMPEG_EXE) || 'ffmpeg';
/** 색 왕복의 ffmpeg · ffprobe 동기 호출 제한 시간(ms). 멈춘 ffmpeg가 점검 전체를 붙잡지 않게 한다(12-07 GB10). */
export const COLOR_STEP_TIMEOUT_MS = 30_000;

export function defaultPaths(env = process.env) {
  const roaming = env.SYNK_ADOBE_ROAMING || (env.APPDATA ? path.join(env.APPDATA, 'Adobe') : isWin() ? path.join(os.homedir(), 'AppData', 'Roaming', 'Adobe') : null);
  const localTemp = env.SYNK_ADOBE_LOCAL_TEMP || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Temp') : isWin() ? path.join(os.homedir(), 'AppData', 'Local', 'Temp') : null);
  const roots = env.SYNK_ADOBE_ROOT ? [env.SYNK_ADOBE_ROOT] : isWin() ? ['C:/Program Files/Adobe'] : process.platform === 'darwin' ? ['/Applications'] : [];
  return { roaming, localTemp, roots };
}

// ─────────────────────────────── 1) 설치 앱 ───────────────────────────────
/** 설치 폴더 이름으로 Adobe 앱과 연도(2027 등)를 찾는다. 경로는 돌려주지 않고 폴더 이름만 쓴다. */
export function detectAdobeApps({ roots = defaultPaths().roots } = {}) {
  const names = [];
  // 설치 앱은 폴더만 인정한다(같은 이름의 .zip · 바로 가기 같은 일반 파일은 무시, 12-07 GB7)
  for (const r of roots) { try { names.push(...fs.readdirSync(r, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)); } catch {} }
  const apps = ADOBE_APPS.map((a) => {
    const hits = names.filter((n) => a.re.test(n));
    const years = [...new Set(hits.map((n) => (/(20\d\d)/.exec(n) || [])[1]).filter(Boolean))].sort();
    return { key: a.key, label: a.label, installed: hits.length > 0, folders: hits, years, is2027: years.includes('2027') || (a.key === 'acrobat' && hits.length > 0) };
  });
  return { apps, searchedRoots: roots.length };
}

// ─────────────────────────────── 2) AE 환경설정 ───────────────────────────────
/** 줄끝 세기: CRLF · 홀로 선 LF · 홀로 선 CR. */
export function countLineEndings(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  const cr = (text.match(/\r(?!\n)/g) || []).length;
  return { crlf, lf, cr, pure: lf === 0 && cr === 0 };
}

/** AE 환경설정 텍스트에서 "키" = "값" 한 줄짜리 문자열 값을 모은다. 섹션 이름은 [섹션]키로도 넣는다. */
export function parseAePrefs(text) {
  const out = {};
  let section = '';
  for (const raw of String(text).split(/\r\n|\n|\r/)) {
    const sec = /^\["(.*)"\]\s*$/.exec(raw);
    if (sec) { section = sec[1]; continue; }
    const kv = /^\s*"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/.exec(raw);
    if (!kv) continue;
    out[kv[1]] = kv[2];
    out[`[${section}]${kv[1]}`] = kv[2];
  }
  return out;
}

const driveOf = (p) => { const m = /^([A-Za-z]):[\\/]/.exec(String(p || '')); return m ? m[1].toUpperCase() : null; };

/** AE 27.0 환경설정 폴더를 본다. 결과에는 파일 이름과 드라이브 문자만 담는다. */
export function checkAePrefs({ roaming = defaultPaths().roaming, version = AE_VERSION, prefsDir = null } = {}) {
  const dir = prefsDir || (roaming ? path.join(roaming, 'After Effects', version) : null);
  const rep = { version, found: false, files: [], crlfPure: null, brokenFiles: [], diskCacheDrive: null, diskCacheOk: null, scriptingNetworkSecurity: null, scriptingOk: null, gpuGuidPresent: null, status: 'warn', issues: [] };
  let names = [];
  try { names = dir ? fs.readdirSync(dir) : []; } catch {}
  const prefRe = new RegExp(`^Adobe After Effects ${version.replace('.', '\\.')} .*\\.txt$`, 'i');
  const prefFiles = names.filter((n) => prefRe.test(n));
  if (!prefFiles.length) { rep.issues.push(`AE ${version} 환경설정 파일이 없습니다(AE를 한 번 실행해 환경설정을 만들어 주세요).`); return rep; }
  rep.found = true;
  rep.files = prefFiles;
  for (const n of prefFiles) {
    let text = '';
    try { text = fs.readFileSync(path.join(dir, n), 'latin1'); } catch { rep.brokenFiles.push(n); continue; }
    if (!countLineEndings(text).pure) rep.brokenFiles.push(n);
  }
  rep.crlfPure = rep.brokenFiles.length === 0;
  if (!rep.crlfPure) rep.issues.push(`환경설정 줄끝이 CRLF가 아닌 파일 ${rep.brokenFiles.length}개(AE가 설정을 무시하거나 초기화할 수 있습니다): ${rep.brokenFiles.join(', ')}`);
  const main = prefFiles.find((n) => /(환경 설정|Prefs)\.txt$/i.test(n) && !/-/.test(n.replace(/^Adobe After Effects \d+\.\d+ /, ''))) || prefFiles[0];
  // 주 환경설정을 다시 읽다 실패해도 예외를 던지지 않고 실패로 기록한다(경로는 가린다, 12-07 GB2)
  let mainText;
  try { mainText = fs.readFileSync(path.join(dir, main), 'latin1'); }
  catch (e) {
    rep.issues.push(`AE 환경설정 파일을 읽지 못했습니다(${main}): ${scrubPaths(e && e.code ? e.code : e && e.message ? e.message : String(e))}`);
    rep.status = 'fail';
    return rep;
  }
  const kv = parseAePrefs(mainText);
  const folder7 = kv['[Disk Cache Controls]Folder 7'] ?? kv['Folder 7'] ?? null;
  rep.diskCacheDrive = folder7 ? driveOf(folder7.replace(/\\\\/g, '\\')) : null;
  rep.diskCacheOk = !!(rep.diskCacheDrive && rep.diskCacheDrive !== 'C');
  if (!rep.diskCacheOk) rep.issues.push(folder7 ? `AE 디스크 캐시("Folder 7")가 ${rep.diskCacheDrive || '알 수 없는'} 드라이브입니다. C가 아닌 드라이브(예: D 드라이브의 AdobeCache 폴더)로 옮겨 주세요.` : 'AE 디스크 캐시("Folder 7") 설정이 없습니다. 환경설정 > 미디어 및 디스크 캐시에서 D 드라이브 폴더를 지정해 주세요.');
  rep.scriptingNetworkSecurity = kv.Pref_SCRIPTING_FILE_NETWORK_SECURITY ?? null;
  rep.scriptingOk = rep.scriptingNetworkSecurity === '1';
  if (!rep.scriptingOk) rep.issues.push(`Pref_SCRIPTING_FILE_NETWORK_SECURITY가 "${rep.scriptingNetworkSecurity ?? '없음'}"입니다. "1"(스크립트의 파일 · 네트워크 쓰기 허용)이어야 조립.jsx가 결과 파일을 씁니다.`);
  rep.gpuGuidPresent = !!(kv['Mercury GPU Accelerator GUID'] && kv['Mercury GPU Accelerator GUID'].trim());
  if (!rep.gpuGuidPresent) rep.issues.push('"Mercury GPU Accelerator GUID"가 없습니다. 프로젝트 설정 > 비디오 렌더링에서 Mercury GPU 가속을 한 번 골라 주세요.');
  rep.status = rep.issues.length ? (rep.crlfPure === false || !rep.scriptingOk ? 'fail' : 'warn') : 'ok';
  return rep;
}

// ─────────────────────────────── 3) C드라이브 캐시 · 앱 설정 ───────────────────────────────
function dirSize(dir) {
  let bytes = 0, files = 0, unreadable = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { if (e && e.code !== 'ENOENT') unreadable++; continue; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) { try { bytes += fs.statSync(p).size; files++; } catch { unreadable++; } }
    }
  }
  return { bytes, files, unreadable };
}
const mb = (b) => Math.round((b / (1024 * 1024)) * 10) / 10;

/** C드라이브 Adobe 캐시와 앱 설정 미초기화를 본다. 결과는 논리 라벨만 담는다. */
export function checkCacheAndSettings({ roaming = defaultPaths().roaming, localTemp = defaultPaths().localTemp, warnMb = 200, installed = null, statImpl = fs.statSync, sizeImpl = dirSize } = {}) {
  const locations = [];
  const add = (label, dir) => {
    if (!dir) return;
    // 드라이브 문자가 C이거나 없으면(POSIX) 시스템 드라이브로 친다. D 등 다른 드라이브는 C드라이브 합계에서 뺀다(12-07 GB9).
    const drive = driveOf(dir);
    const onCDrive = drive === null || drive === 'C';
    let exists = false, statUnreadable = 0;
    try { exists = statImpl(dir).isDirectory(); }
    catch (e) {
      // 없음(ENOENT · ENOTDIR)만 '없음'이다. 권한 오류(EACCES · EPERM 등)는 있는데 못 읽은 것으로 센다(12-07 GB8).
      if (!(e && (e.code === 'ENOENT' || e.code === 'ENOTDIR'))) { exists = true; statUnreadable = 1; }
    }
    const s = exists && !statUnreadable ? sizeImpl(dir) : { bytes: 0, files: 0, unreadable: statUnreadable };
    locations.push({ label, drive: drive || null, onCDrive, exists, files: s.files, mb: mb(s.bytes), unreadable: s.unreadable });
  };
  if (roaming) for (const n of ['Media Cache', 'Media Cache Files']) add(`Roaming/Adobe/Common/${n}`, path.join(roaming, 'Common', n));
  if (localTemp) add('Local/Temp/Adobe', path.join(localTemp, 'Adobe'));
  const sumMb = (ls) => Math.round(ls.reduce((s, l) => s + l.mb, 0) * 10) / 10;
  const totalMb = sumMb(locations);
  const cDriveMb = sumMb(locations.filter((l) => l.onCDrive));
  const otherDriveMb = sumMb(locations.filter((l) => !l.onCDrive));
  const issues = [];
  if (cDriveMb >= warnMb) issues.push(`C드라이브 Adobe 캐시가 ${cDriveMb}MB로 기준 ${warnMb}MB 이상입니다(C드라이브 캐시 초과). 미디어 캐시를 D 드라이브의 AdobeCache 폴더로 옮기고 비워 주세요.`);
  if (locations.some((l) => l.unreadable)) issues.push('캐시 폴더 일부를 권한 문제로 읽지 못했습니다(읽기 실패: 크기를 확인할 수 없습니다).');
  const settings = APP_SETTINGS_DIRS.map((a) => {
    const dir = roaming ? path.join(roaming, ...a.rel) : null;
    let entries = null;
    try { entries = dir ? fs.readdirSync(dir) : null; } catch { entries = null; }
    const isInstalled = installed ? !!installed[a.key] : null;
    const uninitialized = Array.isArray(entries) ? entries.length === 0 : isInstalled === true;
    if (uninitialized) issues.push(`${a.label} 설정 폴더가 비어 있습니다([]): 한 번 실행해 미디어 캐시 위치를 D 드라이브(AdobeCache 폴더)로 정해 주세요(정하지 않으면 C드라이브에 캐시가 쌓입니다).`);
    return { key: a.key, label: a.label, settingsFolderExists: Array.isArray(entries), entries: Array.isArray(entries) ? entries.length : 0, uninitialized, installed: isInstalled };
  });
  return { locations, totalMb, cDriveMb, otherDriveMb, warnMb, settings, status: issues.length ? 'warn' : 'ok', issues };
}

// ─────────────────────────────── 4) BT.709 색 왕복 ───────────────────────────────
/** YUV 4:2:0 영상 첫 프레임의 Y 평면 평균(변환 없이 그대로 디코딩). 못 읽으면 null. */
export function meanLumaY(file, width, height, { spawnImpl = spawnSync, env = process.env } = {}) {
  const raw = spawnImpl(ffmpegBin(env), ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', path.resolve(file), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', 'pipe:1'], { windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: COLOR_STEP_TIMEOUT_MS });
  if (raw.error || raw.status !== 0 || !raw.stdout || raw.stdout.length < width * height) return null;
  const y = raw.stdout.subarray(0, width * height);
  return Math.round(y.reduce((s, v) => s + v, 0) / y.length);
}

/**
 * 순녹색 RGB 패치를 PNG-in-MOV(RGB, 색 태그 없음)로 만들고 마감레일 delivery 프로필로 인코딩한 뒤
 * ffprobe 태그(bt709 · tv)와 디코딩한 Y 평면 값(BT.709 ≈ 173, BT.601이면 ≈ 145)을 확인한다.
 */
export function colorRoundTrip({ spawnImpl = spawnSync, env = process.env, tmpRoot = os.tmpdir() } = {}) {
  const t0 = Date.now();
  const rep = { ran: false, ok: false, colorSpace: null, colorPrimaries: null, colorTransfer: null, colorRange: null, greenY: null, expectedY: BT709_GREEN_Y, ms: 0, message: '' };
  // 임시 폴더를 못 만들어도 예외를 던지지 않고, 메시지 속 홈 · 사용자 경로를 가린다(12-07 GB3)
  let work;
  try { work = fs.mkdtempSync(path.join(tmpRoot, 'synk-adobe-color-')); }
  catch (e) {
    rep.message = `색 검증 임시 폴더를 만들지 못했습니다: ${scrubPaths(e && e.message ? e.message : String(e))}`;
    rep.ms = Date.now() - t0;
    return rep;
  }
  // 모든 ffmpeg · ffprobe 동기 호출에 30초 제한을 건다(12-07 GB10)
  const timed = (cmd, args, opts = {}) => spawnImpl(cmd, args, { ...opts, timeout: COLOR_STEP_TIMEOUT_MS });
  try {
    const src = path.join(work, 'green_rgb.mov');
    const g = timed(ffmpegBin(env), ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x00FF00:s=64x64:r=24:d=0.25', '-vf', 'format=rgb24', '-c:v', 'png', src], { encoding: 'utf8', windowsHide: true, timeout: COLOR_STEP_TIMEOUT_MS });
    if (g.error || g.status !== 0) { rep.message = `ffmpeg를 실행하지 못했습니다: ${scrubPaths(String(g.error ? g.error.message : g.stderr).trim().split(/\r?\n/).pop())}`; return rep; }
    const out = path.join(work, 'green_bt709.mp4');
    const enc = encodeDeliveryMp4(src, out, { profile: 'delivery', spawnImpl: timed, env });
    const p = enc.probe || probeMedia(out, { spawnImpl: timed, env });
    Object.assign(rep, { ran: true, colorSpace: p.colorSpace, colorPrimaries: p.colorPrimaries, colorTransfer: p.colorTransfer, colorRange: p.colorRange });
    rep.greenY = meanLumaY(out, 64, 64, { spawnImpl: timed, env });
    const tagsOk = isBt709Probe(p);
    const matrixOk = rep.greenY !== null && Math.abs(rep.greenY - BT709_GREEN_Y) <= 3;
    rep.ok = tagsOk && matrixOk;
    rep.message = rep.ok
      ? `BT.709 왕복 통과: color_space · primaries · transfer = bt709, range = tv, 순녹색 Y ${rep.greenY}(기대 ${BT709_GREEN_Y}).`
      : `BT.709 왕복 실패: 태그 ${tagsOk ? '정상' : `${p.colorSpace}/${p.colorPrimaries}/${p.colorTransfer}/${p.colorRange}`}, 순녹색 Y ${rep.greenY ?? '읽지 못함'}(기대 ${BT709_GREEN_Y}${rep.greenY !== null && Math.abs(rep.greenY - 145) <= 3 ? ', BT.601 행렬로 바뀐 것으로 보입니다' : ''}).`;
    return rep;
  } catch (e) {
    rep.message = `색 검증 중 오류: ${scrubPaths(e && e.message ? e.message : String(e))}`;
    return rep;
  } finally {
    rep.ms = Date.now() - t0;
    try { fs.rmSync(work, { recursive: true, force: true }); }
    catch (e) { rep.cleanupWarning = `색 검증 임시 폴더를 지우지 못했습니다: ${scrubPaths(e && e.message ? e.message : String(e))}`; }
  }
}

// ─────────────────────────────── 묶음 · CLI ───────────────────────────────
export function runAdobeCheck({ env = process.env, color = true, version = AE_VERSION, spawnImpl = spawnSync } = {}) {
  const P = defaultPaths(env);
  const apps = detectAdobeApps({ roots: P.roots });
  const installed = Object.fromEntries(apps.apps.map((a) => [a.key, a.installed]));
  const aePrefs = checkAePrefs({ roaming: P.roaming, version });
  // AE가 설치돼 있는데 환경설정이 없으면 스크립트 쓰기 권한(scriptingOk)을 확인할 수 없다 → 통과시키지 않는다(12-07 GB1)
  if (installed.afterEffects && aePrefs.scriptingOk !== true && aePrefs.status !== 'fail') {
    aePrefs.status = 'fail';
    if (aePrefs.scriptingOk === null) aePrefs.issues.push(`After Effects가 설치돼 있지만 AE ${version} 환경설정을 찾지 못해 스크립트 파일 · 네트워크 쓰기 허용(Pref_SCRIPTING_FILE_NETWORK_SECURITY)을 확인할 수 없습니다.`);
  }
  const cache = checkCacheAndSettings({ roaming: P.roaming, localTemp: P.localTemp, installed });
  const colorCheck = color ? colorRoundTrip({ spawnImpl, env }) : null;
  const issues = [...aePrefs.issues, ...cache.issues];
  const missing2027 = apps.apps.filter((a) => a.key !== 'acrobat' && !a.is2027).map((a) => a.label);
  if (missing2027.length) issues.push(`2027 판이 없는 앱: ${missing2027.join(', ')}`);
  if (colorCheck && !colorCheck.ok) issues.push(colorCheck.message);
  if (colorCheck && colorCheck.cleanupWarning) issues.push(colorCheck.cleanupWarning);
  const fail = aePrefs.status === 'fail' || (colorCheck && colorCheck.ran === false) || (colorCheck && !colorCheck.ok);
  const report = {
    tool: 'tools/vfx/어도비점검.mjs', platform: process.platform, aeVersion: version,
    apps: apps.apps, aePrefs, cache, color: colorCheck, colorSpec: { ...COLOR_SPEC },
    status: fail ? 'fail' : issues.length ? 'warn' : 'ok', issues,
  };
  // 출력은 어디서든 경로를 가린다(폴더 이름 · 드라이브 문자 · 논리 라벨만 남는다)
  return deepScrub(report);
}

/** 객체 안의 모든 문자열(키 포함)에서 개인 경로를 가린다. */
export function deepScrub(v) {
  if (typeof v === 'string') return scrubPaths(v);
  if (Array.isArray(v)) return v.map(deepScrub);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [scrubPaths(k), deepScrub(x)]));
  return v;
}

export function parseCheckArgs(argv) {
  const flags = new Set(['--json', '--색검증', '--색검증없음', '--도움말', '-h', '--help']);
  const valued = new Set(['--AE버전']);
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) o[a] = true;
    else if (valued.has(a)) { if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 필요합니다.`); o[a] = argv[++i]; }
    else throw new Error(`모르는 옵션: ${a}`);
  }
  if (o['--AE버전'] && !/^\d{2}\.\d$/.test(o['--AE버전'])) throw new Error(`--AE버전은 27.0 꼴이어야 합니다: ${o['--AE버전']}`);
  // 켜기 · 끄기를 함께 주면 어느 쪽인지 모호하므로 멈춘다(12-07 GB5)
  if (o['--색검증'] && o['--색검증없음']) throw new Error('--색검증과 --색검증없음은 함께 쓸 수 없습니다.');
  return o;
}

const HELP = `어도비 점검 — Adobe 2027 설치 · AE 환경설정 · C드라이브 캐시 · BT.709 색 경로
  node tools/vfx/어도비점검.mjs [--json] [--색검증] [--색검증없음] [--AE버전 27.0]`;

const mark = (s) => (s === 'ok' ? '정상' : s === 'warn' ? '주의' : s === 'fail' ? '실패' : s);

function printReport(r) {
  const lines = ['어도비 점검'];
  lines.push('  설치 앱');
  for (const a of r.apps) lines.push(`    ${a.label}: ${a.installed ? `있음(${a.years.join(', ') || '연도 모름'})` : '없음'}`);
  const p = r.aePrefs;
  lines.push(`  AE ${r.aeVersion} 환경설정: ${p.found ? mark(p.status) : '없음'}`);
  if (p.found) {
    lines.push(`    CRLF 순수성: ${p.crlfPure ? '정상' : `깨짐 ${p.brokenFiles.length}개`}`);
    lines.push(`    디스크 캐시(Folder 7): ${p.diskCacheDrive ? `${p.diskCacheDrive} 드라이브` : '설정 없음'}${p.diskCacheOk ? '' : ' ← C가 아닌 드라이브로'}`);
    lines.push(`    스크립트 파일 · 네트워크 허용: ${p.scriptingNetworkSecurity ?? '없음'}${p.scriptingOk ? '' : ' ← "1"이어야 함'}`);
    lines.push(`    Mercury GPU GUID: ${p.gpuGuidPresent ? '있음' : '없음'}`);
  }
  lines.push(`  C드라이브 캐시: ${r.cache.cDriveMb}MB${r.cache.otherDriveMb ? ` (다른 드라이브 ${r.cache.otherDriveMb}MB 별도)` : ''} (${mark(r.cache.status)})`);
  for (const l of r.cache.locations) lines.push(`    ${l.label}${l.drive && l.drive !== 'C' ? `(${l.drive} 드라이브)` : ''}: ${l.exists ? (l.unreadable ? `읽기 실패 · ${l.mb}MB까지 확인` : `${l.mb}MB · 파일 ${l.files}개`) : '없음'}`);
  for (const s of r.cache.settings) lines.push(`    ${s.label} 설정 폴더: ${s.settingsFolderExists ? (s.uninitialized ? '비어 있음([])' : `항목 ${s.entries}개`) : '없음'}`);
  if (r.color) lines.push(`  BT.709 색 왕복: ${r.color.ok ? '통과' : '실패'} (${r.color.ms}ms) — ${r.color.message}`);
  lines.push('');
  lines.push(`판정: ${mark(r.status)}`);
  for (const i of r.issues) lines.push(`  - ${i}`);
  console.log(scrubPaths(lines.join('\n')));
}

export function main(argv = process.argv.slice(2), { env = process.env } = {}) {
  let o;
  // 인자 오류 메시지에도 개인 경로 · 사용자 이름이 stderr로 새지 않게 가린다(12-07 GB4)
  try { o = parseCheckArgs(argv); } catch (e) { console.error(scrubPaths(e && e.message ? e.message : String(e))); return 2; }
  if (o['--도움말'] || o['-h'] || o['--help']) { console.log(HELP); return 0; }
  const r = runAdobeCheck({ env, color: !o['--색검증없음'], version: o['--AE버전'] || AE_VERSION });
  if (o['--json']) console.log(JSON.stringify(r, null, 1));
  else printReport(r);
  return r.status === 'fail' ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}

export const CHECK_FILE = fileURLToPath(import.meta.url);
