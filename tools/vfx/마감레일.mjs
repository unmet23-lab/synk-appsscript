#!/usr/bin/env node
// 마감 레일 — 고단가 PULSE 수주의 표준 마감을 한 번에 돌린다.
//
//   node tools/vfx/마감레일.mjs <vfx_계획.json> --밖 <출력폴더> [--패스 <블렌더_출력폴더>] [--원판 <영상|패스폴더>]
//                              [--건너뛰기-AE] [--프로필 delivery|review|master|alpha|youtube4k] [--모드 ai직결] [--오디오 <최종.wav>] [--mfr 80] [--json]
//                              [--음량마감] [--최종영상 <경로> | --편 <편 폴더>] [--입모양] [--학습갱신]
//
// 프로필: delivery(H.264 SNS 납품) · review(빠른 검토) · master(ProRes 422 HQ .mov) · alpha(ProRes 4444 알파 .mov) · youtube4k(10비트 HEVC 4K).
//         모든 출력은 BT.709 색 행렬 · 원색 · 전달 특성 · tv 범위로 고정한다(BT.601 오변환 방지, ffprobe로 확인).
// AI 직결: 계획이 mode: 'ai-direct'(또는 clips · cutSheet)면 --패스 없이 컷 영상 → AE 32bpc 룩 → 납품 → A/B(첫 AI 컷 대 마감) → 매니페스트.
//         최종 오디오는 AE가 아니라 여기 FFmpeg에서 합친다(계획 finalAudio 또는 --오디오).
//
// 원커맨드 마감(12-07, 선택): --음량마감이면 납품 MP4를 tools/음량마감.mjs로 −14.5 LUFS 마감한 최종 영상을 만들어 같은 묶음 교체로 바꿔 끼우고
//   매니페스트 files.publishedVideo에 봉인한다. --입모양이면 그 최종 영상(없으면 납품 MP4)을 tools/입모양검사.py(--종류 말)로 재서 lipsync 칸에,
//   --학습갱신이면 봉인 뒤 tools/실사학습환류.js 수집을 비차단으로 돌려 결과를 학습갱신_결과.json에 적는다(매니페스트는 다시 쓰지 않는다). 옵션을 안 주면 예전과 똑같다.
// 흐름: 블렌더 멀티패스 → 에펙_조립.mjs(AfterFX -noui · aerender ProRes 마스터) → ffmpeg H.264 납품 MP4
//       → 원판 대 마감 A/B 비교 시트 → SHA-256 납품 매니페스트와 C드라이브 Adobe 임시 캐시 점검
//
// 쓰는 프로그램은 AfterFX.exe -noui · aerender · ffmpeg · ffprobe뿐이다(GUI 앱을 무인으로 띄우지 않는다).
// 매니페스트에는 개인 절대 경로를 적지 않고 파일 이름과 논리 라벨만 적는다.
// --패스를 주지 않으면 계획의 passDir(계획 파일 기준) 또는 계획 폴더의 pass 폴더를 쓴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadContext, readJson, assemble, VfxError, normalizeMode, isAiDirectPlanFile, parseMfrPercent, cutSheetRows, AI_CLIP_EXTS } from './에펙_조립.mjs';

export const MANIFEST_NAME = '납품_매니페스트.json';
export const AB_SHEET_NAME = '마감_AB비교.jpg';
export const MANIFEST_SCHEMA = 'synk-pulse-finish-manifest/v1';
export const FRAMEIO_CHECKLIST = [
  'H.264 yuv420p faststart 인코딩 확인',
  '원판 대비 마감 A/B 비교 시트 육안 확인',
  '브랜드 벡터 로고(.svg/.ai) 선명도 확인',
  'SHA-256 해시 봉인 완료',
  'C드라이브 Adobe 임시 캐시 0GB 수준 확인',
  'BT.709 색 태그(ffprobe color_space · primaries · transfer · range) 확인',
];
/**
 * 목적별 납품 프로파일. 모두 BT.709(tv 범위)로 색 행렬 · 태그를 고정한다.
 *   delivery  SNS · 일반 납품 H.264 MP4      review    빠른 검토 H.264 MP4
 *   master    ProRes 422 HQ 보관 마스터 MOV   alpha     ProRes 4444 투명 알파 마스터 MOV
 *   youtube4k 10비트 HEVC 4K(단변 2160) MP4
 */
export const PROFILES = {
  delivery: { codec: 'libx264', pixFmt: 'yuv420p', crf: 18, preset: 'medium', maxrate: '20M', bufsize: '40M', ext: '.mp4', suffix: '납품', audio: 'aac' },
  review: { codec: 'libx264', pixFmt: 'yuv420p', crf: 21, preset: 'veryfast', maxrate: '10M', bufsize: '20M', ext: '.mp4', suffix: '검토', audio: 'aac' },
  master: { codec: 'prores_ks', proresProfile: 3, pixFmt: 'yuv422p10le', ext: '.mov', suffix: '마스터422HQ', audio: 'pcm' },
  alpha: { codec: 'prores_ks', proresProfile: 4, pixFmt: 'yuva444p10le', ext: '.mov', suffix: '알파4444', audio: 'pcm' },
  youtube4k: { codec: 'libx265', pixFmt: 'yuv420p10le', crf: 16, preset: 'medium', tag: 'hvc1', upscale4k: true, ext: '.mp4', suffix: '유튜브4K', audio: 'aac' },
};
export const PROFILE_NAMES = Object.keys(PROFILES);

/** 프로필이 실제로 쓰는 코덱 · 픽셀 형식으로 첫 인코딩 확인 항목을 만든다(12-07 GA15). */
export function encodeChecklistItem(profile = 'delivery') {
  const P = PROFILES[profile] || PROFILES.delivery;
  if (P.codec === 'libx264') return `H.264 ${P.pixFmt} faststart 인코딩 확인`;
  if (P.codec === 'libx265') return `HEVC 10비트 ${P.pixFmt}(${P.tag}) faststart 인코딩 확인`;
  return P.proresProfile === 4 ? `ProRes 4444 ${P.pixFmt}(알파) .mov 인코딩 확인` : `ProRes 422 HQ ${P.pixFmt} .mov 인코딩 확인`;
}
/** 프로필별 Frame.io 검토 확인 목록. delivery는 FRAMEIO_CHECKLIST와 같다. */
export function frameIoChecklistFor(profile = 'delivery') {
  return [encodeChecklistItem(profile), ...FRAMEIO_CHECKLIST.slice(1)];
}
const PROFILE_HINT = `delivery 또는 review · master · alpha · youtube4k`;
/** 납품 색 규격: BT.709 원색 · 전달 특성 · 행렬, 방송(tv) 범위. */
export const COLOR_SPEC = Object.freeze({ space: 'bt709', primaries: 'bt709', transfer: 'bt709', range: 'tv' });
export const BT709_TAG_ARGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
export const BT709_SETPARAMS = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
export const H264_BT709_BSF ='h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1';
export const LABEL_FONT_CANDIDATES = [
  'C:/Windows/Fonts/arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/TTF/DejaVuSans.ttf',
];

const TOOLS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(TOOLS_DIR, '..');
const cmpCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const ffmpegBin = (env = process.env) => (env && env.SYNK_FFMPEG_EXE) || 'ffmpeg';
const ffprobeBin = (env = process.env) => (env && env.SYNK_FFPROBE_EXE) || 'ffprobe';
const secSince = (t0) => Math.round((Date.now() - t0) / 100) / 10;
const round3 = (x) => Math.round(x * 1000) / 1000;

export function sha256File(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

const sleepSync = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {} };

/** rename. Windows에서 백신 · 탐색기 · 미리보기가 잠깐 쥐고 있으면 EPERM/EBUSY가 나므로 짧게 다섯 번까지 다시 해 본다. */
export function renameWithRetry(src, dst, { tries = 5, baseMs = 40, renameImpl = fs.renameSync } = {}) {
  for (let i = 0; ; i++) {
    try { return renameImpl(src, dst); }
    catch (e) {
      if (!(e && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES')) || i >= tries - 1) throw e;
      sleepSync(baseMs * (i + 1));
    }
  }
}

/** JSON을 임시 파일에 쓰고 rename으로 바꿔 끼운다. */
export function writeJsonAtomic(file, value) {
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 1) + '\n', 'utf8');
    renameWithRetry(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

// 12-07 v2 확인 검수 GC4: .synk-commit.lock을 wx로 만들고 pid · 나이로 rename 회수하던 방식은 PID 재사용 · 회수 경합 틈이 남았다.
//   tools/lib/OS잠금.js(SQLite BEGIN IMMEDIATE = OS 커널 잠금)로 바꾼다 — 쥔 프로세스가 끝나거나 죽으면 커널이 바로 거두므로 낡은 잠금 회수 코드가 필요 없다.
const { OS잠금 } = createRequire(import.meta.url)('../lib/OS잠금.js');
const { 공용임시 } = createRequire(import.meta.url)('../lib/공용임시.js');
const COMMIT_LOCK = '.synk-commit.lock.sqlite';
const LEGACY_COMMIT_LOCK = '.synk-commit.lock';
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
/** 구판 잠금 파일이 다른 살아 있는 pid로 쥐어져 있는가(구판과 같은 기준: 30초 넘게 묵었거나 pid가 죽었으면 낡은 잠금으로 본다). */
export function legacyLockHeld(file) {
  try {
    const st = fs.statSync(file);
    const pid = Number(fs.readFileSync(file, 'utf8').trim());
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
    return Date.now() - st.mtimeMs <= 30000 && pidAlive(pid);
  } catch { return false; }
}

/**
 * 출력 폴더 단위 잠금(12-07 v2 확인 검수 GC4). <dir>/.synk-commit.lock.sqlite에 OS 잠금을 걸고 timeoutMs까지 기다린다.
 * - 끝내 못 잡으면 잠금 파일 경로와 기다린 시간(ms)을 담아 멈춘다.
 * - fn이 끝나면(예외여도) finally에서 풀기()로 놓는다. 잠금 DB 파일 자체는 남지만 비어 있고, 출력 나열(PNG 시퀀스 등)에는 걸리지 않는다.
 */
export function withDirLock(dir, fn, { timeoutMs = 15000 } = {}) {
  const lockPath = path.join(dir, COMMIT_LOCK);
  const 잠금 = OS잠금(lockPath, { 기다림ms: timeoutMs });
  if (잠금.busy) throw new VfxError(`출력 폴더 잠금 대기 시간 초과(${timeoutMs}ms): ${scrubPaths(lockPath)} — 다른 실행이 이 출력 폴더를 쓰는 중입니다`, 1);
  try {
    // 12-07 v3 GD6: 전환 기간에 구판(.synk-commit.lock, pid를 적은 wx 파일)이 살아 있는 pid로 쥐고 있으면 timeoutMs 안에서 끝나기를 기다린다(없으면 바로 간다)
    const legacy = path.join(dir, LEGACY_COMMIT_LOCK);
    const deadline = Date.now() + timeoutMs;
    while (legacyLockHeld(legacy)) {
      if (Date.now() >= deadline) throw new VfxError(`출력 폴더 잠금 대기 시간 초과(${timeoutMs}ms): ${scrubPaths(legacy)} — 구판 실행이 이 출력 폴더를 쓰는 중입니다`, 1);
      sleepSync(25);
    }
    return fn();
  } finally {
    잠금.풀기();
  }
}

/**
 * 여러 결과 파일 · 폴더를 한 묶음으로 바꿔 끼운다(pairs: [{ src, dst, isDir }]). isDir: true인 폴더 목적지(입모양 결과 폴더 등)는 통째로 비켜 두고 되돌리고,
 * 파일 목적지(isDir 없음)에 폴더가 있으면 지우지 않고 멈춘다(GD2).
 * 각 dst가 이미 있으면 dst.bak-<pid>로 비켜 두고 src를 dst로 옮긴다. 도중에 실패하면 이미 옮긴 dst를 치우고
 * 모든 .bak-<pid>를 원래 자리로 되돌린 뒤 예외를 다시 던진다(매니페스트와 파일 해시가 어긋나지 않는다). 다 되면 .bak-<pid>를 지운다.
 * renameImpl은 시험에서 실패를 주입할 때만 바꾼다. 되돌리기는 언제나 실제 fs.renameSync로 한다.
 */
export function commitAtomicGroup(pairs, { renameImpl = fs.renameSync, pid = process.pid, lockDir = null, extraLockFiles = [], timeoutMs = 15000 } = {}) {
  if (!pairs.length) return 0;
  const dir = lockDir || path.dirname(path.resolve(pairs[0].dst));
  // extraLockFiles: 출력 폴더 밖 결과(편 게시 폴더의 최종 영상 등)를 지키는 OS 잠금 파일들 — 코드포인트 차례로 먼저 잡고 출력 폴더 잠금을 잡는다
  const extras = [...new Set((extraLockFiles || []).map((f) => path.resolve(f)))].sort(cmpCode);
  const withExtras = (i, fn) => (i >= extras.length ? fn() : withFileLock(extras[i], () => withExtras(i + 1, fn), { timeoutMs }));
  return withExtras(0, () => withDirLock(dir, () => {
    // 12-07 3차 GD2: 파일 목적지(isDir가 아닌 항목)에 폴더가 이미 있으면 비켜 두거나 지우지 않고 아무것도 바꾸기 전에 멈춘다
    for (const { dst, isDir } of pairs) {
      let st = null;
      try { st = fs.lstatSync(dst); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
      if (st && !isDir && st.isDirectory()) throw new VfxError(`파일을 둘 자리에 폴더가 있어 바꿔 끼우지 않습니다: ${path.basename(dst)}`, 1);
    }
    const backups = [];
    const moved = [];
    try {
      for (const { src, dst } of pairs) {
        if (fs.existsSync(dst)) {
          const bak = `${dst}.bak-${pid}`;
          fs.rmSync(bak, { recursive: true, force: true });
          renameWithRetry(dst, bak, { renameImpl });
          backups.push({ dst, bak });
        }
        renameWithRetry(src, dst, { renameImpl });
        moved.push(dst);
      }
    } catch (e) {
      const rbErrors = [];
      for (const dst of moved.reverse()) { try { fs.rmSync(dst, { recursive: true, force: true }); } catch (re) { rbErrors.push(`치우기 실패(${path.basename(dst)}): ${re.message}`); } }
      for (const { dst, bak } of backups.reverse()) { try { renameWithRetry(bak, dst); } catch (re) { rbErrors.push(`되돌리기 실패(${path.basename(dst)}): ${re.message}`); } }
      if (rbErrors.length) throw new VfxError(`파일 교체 실패(${e.message}) 및 롤백 일부 실패: ${rbErrors.join('; ')}`, 1);
      throw e;
    }
    for (const { bak } of backups) { try { fs.rmSync(bak, { recursive: true, force: true }); } catch {} }
    return moved.length;
  }, { timeoutMs }));
}

/** 잠금 파일 하나(OS잠금)를 timeoutMs까지 기다려 쥐고 fn을 돌린 뒤 놓는다. */
export function withFileLock(lockPath, fn, { timeoutMs = 15000 } = {}) {
  const 잠금 = OS잠금(lockPath, { 기다림ms: timeoutMs });
  if (잠금.busy) throw new VfxError(`잠금 대기 시간 초과(${timeoutMs}ms): ${scrubPaths(lockPath)} — 다른 실행이 같은 최종 영상을 쓰는 중입니다`, 1);
  try { return fn(); } finally { 잠금.풀기(); }
}

/**
 * 경로 비교 열쇠 — 절대 경로로 풀고, Windows에서는 대소문자를 무시한다(GC7 · CC5).
 * 12-07 3차 GD3: 있는 가장 가까운 상위 경로를 realpath로 풀고(정션 · 심볼릭 링크) 남은 조각을 잇는다 — 정션으로 돌아 들어온 같은 파일이 다른 열쇠 · 다른 잠금이 되지 않는다.
 */
export function normPathKey(p, platform = process.platform) {
  let cur = path.resolve(String(p));
  const rest = [];
  for (;;) {
    try { cur = fs.realpathSync.native(cur); break; } catch {
      const parent = path.dirname(cur);
      if (parent === cur) break;
      rest.unshift(path.basename(cur));
      cur = parent;
    }
  }
  const abs = rest.length ? path.join(cur, ...rest) : cur;
  return platform === 'win32' ? abs.toLowerCase() : abs;
}

/**
 * 출력 폴더 밖 최종 영상(편/게시/…/video.mp4)용 잠금 파일 — 게시 폴더에 잠금 DB를 남기지 않도록 OS 임시 폴더에
 * 최종 영상 절대 경로의 해시 이름으로 둔다(같은 최종 영상을 쓰는 실행끼리만 줄을 선다).
 */
export function finalVideoLockPath(finalPath) {
  const key = normPathKey(finalPath);
  return path.join(공용임시(), 'synk-finish-locks', `${crypto.createHash('sha256').update(key).digest('hex').slice(0, 24)}.lock.sqlite`);
}

/**
 * 문자열 속 개인 절대 경로를 가린다. 홈 폴더 · C:\Users\이름 · /home/이름 · /Users/이름은 ~로,
 * 그 밖의 드라이브 경로(공백 포함 D:\영상 작업\고객A\원본.mov 등)는 통째로 [PATH]로 바꾼다.
 */
export function scrubPaths(s) {
  let out = String(s ?? '');
  const home = os.homedir();
  if (home && home.length > 3) {
    for (const h of new Set([home, home.replace(/\\/g, '/')])) out = out.split(h).join('~');
  }
  return out
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"']+/gi, '~')
    .replace(/\/home\/[^/\s"']+/g, '~')
    .replace(/\/Users\/[^/\s"']+/g, '~')
    // 공백이 든 중간 폴더(D:\영상 작업\고객A\원본.mov)까지 통째로 가리고, 다른 경로 · ~ · 구분자(·)는 넘지 않는다
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:\\(?:[^\\/"'<>|\r\n,;·:~]+\\)+[^\\/"'<>|\r\n,;·:~\s]+/g, '[PATH]')
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:\/(?:[^\\/"'<>|\r\n,;·:~]+\/)+[^\\/"'<>|\r\n,;·:~\s]+/g, '[PATH]')
    // http:// 같은 URL 체계(앞에 영숫자가 붙은 X:)는 건드리지 않는다
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s"'<>|]+/g, '[PATH]');
}

function run(spawnImpl, cmd, args, opts = {}) {
  const r = spawnImpl(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.error) throw new VfxError(`${path.basename(cmd)} 실행 실패: ${r.error.message}`, 1);
  if (r.status !== 0) {
    const tail = String(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-6).join('\n');
    throw new VfxError(`${path.basename(cmd)} 종료 코드 ${r.status}\n${scrubPaths(tail)}`, 1);
  }
  return r;
}

// ─────────────────────────────── C드라이브 캐시 점검 ───────────────────────────────
function defaultAdobeTemp() {
  return process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Local', 'Temp', 'Adobe') : null;
}
function defaultMediaCacheDirs() {
  if (process.platform !== 'win32') return [];
  const common = path.join(os.homedir(), 'AppData', 'Roaming', 'Adobe', 'Common');
  return [path.join(common, 'Media Cache Files'), path.join(common, 'Media Cache')];
}
const DEFAULT_D_CACHE = 'D:\\AdobeCache\\AE';

function walkSize(dir) {
  let files = 0, bytes = 0, unreadable = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); }
    catch (e) {
      // 있는 폴더를 못 읽으면 0바이트로 치지 않고 '읽지 못함'으로 센다(안전하게 실패)
      if (e && e.code !== 'ENOENT') unreadable++;
      continue;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) {
        try { bytes += fs.statSync(p).size; files++; } catch (er) { if (er && er.code !== 'ENOENT') unreadable++; }
      }
    }
  }
  return { files, bytes, unreadable };
}

/**
 * C드라이브 Adobe 캐시(기본: Windows LocalTemp/Adobe와 Roaming/Adobe/Common의 Media Cache 두 곳)가 커졌는지 본다.
 * tempDir을 직접 주면 그 폴더와 mediaCacheDirs(주면)만 본다(시험 격리). 결과에는 개인 경로 없이 논리 라벨만 담는다.
 */
export function checkAdobeCacheGuard({ tempDir, cacheDir, mediaCacheDirs, warnMb = 200, walkImpl = walkSize } = {}) {
  const explicitTemp = tempDir !== undefined;
  const temp = explicitTemp ? tempDir : defaultAdobeTemp();
  const media = Array.isArray(mediaCacheDirs) ? mediaCacheDirs : (explicitTemp ? [] : defaultMediaCacheDirs());
  const cache = cacheDir !== undefined && cacheDir !== null ? cacheDir : (cacheDir === undefined && process.platform === 'win32' ? DEFAULT_D_CACHE : null);
  let cacheConfigured = false;
  try { cacheConfigured = !!(cache && fs.existsSync(cache)); } catch {}
  const report = { tempLabel: 'LocalTemp/Adobe', mediaCacheLabels: media.length ? ['Roaming/Adobe/Common/Media Cache*'] : [], cacheConfigured, tempFileCount: 0, tempBytes: 0, tempMb: 0, unreadableCount: 0, warnMb, status: 'ok', message: '' };
  // existsSync는 상위 폴더 권한 오류(EACCES/EPERM)도 '없음'으로 돌려주므로 stat 오류 코드를 직접 본다
  const dirs = [];
  let unreadable = 0;
  for (const d of [temp, ...media]) {
    if (!d) continue;
    try { fs.statSync(d); } catch (e) {
      if (e && e.code === 'ENOENT') continue;
      unreadable++;
      continue;
    }
    dirs.push(d);
  }
  if (!dirs.length && !unreadable) {
    report.message = 'Adobe 임시 · 미디어 캐시 폴더가 없어 C드라이브 캐시가 0입니다.';
    return report;
  }
  let files = 0, bytes = 0;
  for (const d of dirs) { const r = walkImpl(d); files += r.files; bytes += r.bytes; unreadable += r.unreadable || 0; }
  report.tempFileCount = files;
  report.tempBytes = bytes;
  report.tempMb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  report.unreadableCount = unreadable;
  if (unreadable > 0) {
    report.status = 'warn';
    report.message = `Adobe 캐시 폴더 중 ${unreadable}곳을 권한 문제로 읽지 못해 크기를 확인할 수 없습니다(읽은 만큼 ${report.tempMb}MB). 권한을 확인해 주세요.`;
  } else if (report.tempMb >= warnMb) {
    report.status = 'warn';
    report.message = `Adobe 임시 캐시가 ${report.tempMb}MB로 기준 ${warnMb}MB 이상입니다. AE 미디어 캐시를 D: 등 다른 드라이브로 옮기거나 비워 주세요.`;
  } else {
    report.message = `Adobe 임시 캐시 ${report.tempMb}MB(파일 ${files}개)로 기준 ${warnMb}MB 아래입니다.`;
  }
  return report;
}

// ─────────────────────────────── ffprobe ───────────────────────────────
function parseRate(r) {
  if (!r || typeof r !== 'string') return 0;
  const [a, b] = r.split('/').map(Number);
  if (!Number.isFinite(a)) return 0;
  if (!b) return a;
  return a / b;
}

/** "4:3" · "4/3" 꼴 SAR → 수. 없거나 0 · 잘못된 값이면 1. */
export function parseSar(s) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)\s*$/.exec(String(s ?? ''));
  if (!m) return 1;
  const a = Number(m[1]), b = Number(m[2]);
  return a > 0 && b > 0 ? a / b : 1;
}

/** 스트림 회전(도): tags.rotate 또는 side_data_list의 Display Matrix rotation. 없으면 0. */
export function streamRotation(v) {
  if (!v) return 0;
  let rot = v.tags && v.tags.rotate !== undefined ? Number(v.tags.rotate) : NaN;
  if (!Number.isFinite(rot)) {
    const sd = (Array.isArray(v.side_data_list) ? v.side_data_list : []).find((d) => d && d.rotation !== undefined && Number.isFinite(Number(d.rotation)));
    rot = sd ? Number(sd.rotation) : 0;
  }
  return Number.isFinite(rot) ? rot : 0;
}

/** 저장 픽셀 · SAR · 회전으로 실제 표시 크기를 낸다(12-07 GA8). */
export function displaySize(width, height, sar = 1, rotation = 0) {
  if (!(width > 0 && height > 0)) return { displayWidth: 0, displayHeight: 0 };
  let w = Math.max(1, Math.round(width * (sar > 0 ? sar : 1))), h = height;
  if (Math.abs(Math.round(rotation)) % 180 === 90) [w, h] = [h, w];
  return { displayWidth: w, displayHeight: h };
}

/** ffprobe로 해상도 · 표시 크기(SAR · 회전) · 길이 · fps · 코덱 · 색 태그 · 오디오 유무 · 바이트를 읽는다. */
export function probeMedia(filePath, { spawnImpl = spawnSync, env = process.env } = {}) {
  // 절대 경로로 넘겨야 '-master.mov'처럼 하이픈으로 시작하는 이름이 옵션으로 읽히지 않는다
  filePath = path.resolve(filePath);
  const r = run(spawnImpl, ffprobeBin(env), ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,profile,width,height,avg_frame_rate,r_frame_rate,duration,pix_fmt,color_space,color_primaries,color_transfer,color_range,sample_aspect_ratio:stream_tags=rotate:stream_side_data=rotation:format=duration,size', '-of', 'json', filePath]);
  let j;
  try { j = JSON.parse(r.stdout); } catch (e) { throw new VfxError(`ffprobe 결과를 읽지 못했습니다(${path.basename(filePath)}): ${e.message}`, 1); }
  const streams = Array.isArray(j.streams) ? j.streams : [];
  const v = streams.find((s) => s.codec_type === 'video') || null;
  const fps = v ? (parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate)) : 0;
  let bytes = Number(j.format && j.format.size);
  if (!Number.isFinite(bytes)) { try { bytes = fs.statSync(filePath).size; } catch { bytes = 0; } }
  const durationSec = Number(j.format && j.format.duration);
  const vDur = v ? Number(v.duration) : NaN;
  const containerDur = Number.isFinite(durationSec) ? durationSec : 0;
  const videoDurationSec = Number.isFinite(vDur) && vDur > 0 ? (containerDur > 0 ? Math.min(vDur, containerDur) : vDur) : containerDur;
  const width = v ? Number(v.width) || 0 : 0, height = v ? Number(v.height) || 0 : 0;
  const sar = v ? parseSar(v.sample_aspect_ratio) : 1;
  const rotation = streamRotation(v);
  return {
    width,
    height,
    sar: Math.round(sar * 1e6) / 1e6,
    rotation,
    ...displaySize(width, height, sar, rotation),
    durationSec: containerDur,
    videoDurationSec,
    fps: round3(fps),
    videoCodec: v ? v.codec_name || null : null,
    videoProfile: v ? v.profile || null : null,
    pixFmt: v ? v.pix_fmt || null : null,
    colorSpace: v ? v.color_space || null : null,
    colorPrimaries: v ? v.color_primaries || null : null,
    colorTransfer: v ? v.color_transfer || null : null,
    colorRange: v ? v.color_range || null : null,
    hasAudio: streams.some((s) => s.codec_type === 'audio'),
    bytes,
  };
}

/** ffprobe 결과가 납품 색 규격(BT.709 · tv)과 모두 맞는가. */
export function isBt709Probe(p) {
  return !!(p && p.colorSpace === COLOR_SPEC.space && p.colorPrimaries === COLOR_SPEC.primaries && p.colorTransfer === COLOR_SPEC.transfer && p.colorRange === COLOR_SPEC.range);
}

/** SDR BT.709로 태그만 덮어쓰면 색이 틀어지는 HDR(PQ · HLG) · 광색역(BT.2020) 표식. */
export const HDR_WIDE_GAMUT_TAGS = Object.freeze(['smpte2084', 'arib-std-b67', 'bt2020', 'bt2020nc', 'bt2020c', 'bt2020-10', 'bt2020-12']);
/** 입력 색 태그(원색 · 전달 특성 · 행렬) 가운데 HDR · 광색역 표식 목록. SDR · 미태깅이면 빈 배열(12-07 GA6). */
export function hdrWideGamutTags(p) {
  if (!p) return [];
  const hits = [];
  for (const [k, v] of [['color_primaries', p.colorPrimaries], ['color_transfer', p.colorTransfer], ['color_space', p.colorSpace]]) {
    const x = String(v || '').toLowerCase();
    if (HDR_WIDE_GAMUT_TAGS.includes(x)) hits.push(`${k}=${x}`);
  }
  return hits;
}

/** youtube4k: 단변을 2160으로 맞춘다(16:9 가로 3840x2160, 9:16 세로 2160x3840, 그 밖은 비율 유지 · 짝수). 다른 프로필은 null. */
export function targetSizeFor(profile, width, height) {
  const P = PROFILES[profile];
  if (!P || !P.upscale4k || !(width > 0 && height > 0)) return null;
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  const long = even((2160 * Math.max(width, height)) / Math.min(width, height));
  return width >= height ? [long, 2160] : [2160, long];
}

/**
 * 프로필별 ffmpeg 인자. 색 행렬을 BT.709 · tv 범위로 고정하고(색 태그가 없는 YUV 원본은 BT.709로 읽어 BT.601 오변환을 막는다)
 * 출력에 -colorspace · -color_primaries · -color_trc · -color_range 태그를, H.264에는 h264_metadata VUI까지 박는다.
 * audioFile을 주면 AE 마스터 오디오 대신 그 파일을 최종 오디오로 합친다(영상 길이에 맞춰 apad · shortest).
 */
export function buildEncodeArgs({ input, output, src, profile = 'delivery', audioFile = null, presetOverride = null }) {
  const P = PROFILES[profile];
  if (!P) throw new VfxError(`모르는 프로필: ${profile}(${PROFILE_HINT})`);
  // 저장 픽셀이 아니라 표시 크기(SAR · 회전 반영)로 출력 크기를 정한다(12-07 GA8). ffmpeg는 회전을 디코딩 때 먼저 적용한다.
  const dw = src.displayWidth > 0 ? src.displayWidth : src.width, dh = src.displayHeight > 0 ? src.displayHeight : src.height;
  const size = targetSizeFor(profile, dw, dh);
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  const anamorphic = Number.isFinite(src.sar) && src.sar > 0 && Math.abs(src.sar - 1) > 1e-3 && dw > 0 && dh > 0;
  // SAR이 1이 아니면 표시 크기로 펴서 정사각 화소(setsar=1)로 낸다(그냥 setsar=1만 하면 화면이 찌그러진다)
  const scaleSize = size ? `${size[0]}:${size[1]}` : anamorphic ? `${even(dw)}:${even(dh)}` : 'trunc(iw/2)*2:trunc(ih/2)*2';
  const untaggedYuv = !src.colorSpace || src.colorSpace === 'unknown' ? /^yuv(?!j)/.test(src.pixFmt || '') : false;
  // setparams로 프레임 자체에 BT.709 원색 · 전달 특성을 박는다(FFmpeg 7+는 프레임 속성이 -color_* 인자보다 앞서 ProRes · HEVC 태그가 unknown이 된다)
  const vf = `scale=${scaleSize}:flags=lanczos${untaggedYuv ? ':in_color_matrix=bt709' : ''}:out_color_matrix=bt709:out_range=tv,${BT709_SETPARAMS},setsar=1`;
  const hasAudio = !!audioFile || !!src.hasAudio;
  const args = ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', '-i', path.resolve(input)];
  if (audioFile) args.push('-i', path.resolve(audioFile));
  args.push('-map', '0:v:0', ...(audioFile ? ['-map', '1:a:0'] : src.hasAudio ? ['-map', '0:a:0'] : []), '-vf', vf);
  if (P.codec === 'libx264') {
    args.push('-c:v', 'libx264', '-pix_fmt', P.pixFmt, '-crf', String(P.crf), '-preset', presetOverride || P.preset, '-maxrate', P.maxrate, '-bufsize', P.bufsize, ...BT709_TAG_ARGS, '-bsf:v', H264_BT709_BSF);
  } else if (P.codec === 'libx265') {
    args.push('-c:v', 'libx265', '-pix_fmt', P.pixFmt, '-crf', String(P.crf), '-preset', presetOverride || P.preset, '-tag:v', P.tag, '-x265-params', 'log-level=error', ...BT709_TAG_ARGS);
  } else {
    args.push('-c:v', 'prores_ks', '-profile:v', String(P.proresProfile), '-pix_fmt', P.pixFmt, '-vendor', 'apl0', ...BT709_TAG_ARGS);
  }
  if (hasAudio) args.push(...(P.audio === 'pcm' ? ['-c:a', 'pcm_s24le'] : ['-c:a', 'aac', '-b:a', '192k']), ...(audioFile ? ['-af', 'apad', '-shortest'] : []));
  else args.push('-an');
  args.push('-map_metadata', '-1', '-map_metadata:s:v', '-1', ...(hasAudio ? ['-map_metadata:s:a', '-1'] : []),
    '-metadata:s:v:0', 'handler_name=VideoHandler', ...(hasAudio ? ['-metadata:s:a:0', 'handler_name=SoundHandler'] : []),
    '-map_chapters', '-1', '-movflags', P.ext === '.mov' ? '+faststart+write_colr' : '+faststart', output);
  return args;
}

// ─────────────────────────────── 납품 MP4 ───────────────────────────────
/**
 * 마스터(ProRes 등)를 프로필에 맞춰 인코딩한다(기본 delivery: H.264 yuv420p faststart MP4). 모든 프로필이 BT.709 · tv로 고정된다.
 * 메타데이터를 지우고 원자적으로 바꿔 끼운다. audioFile을 주면 그 파일이 최종 오디오다(AE에서는 오디오를 섞지 않는다).
 */
export function encodeDeliveryMp4(masterPath, outMp4, { profile = 'delivery', spawnImpl = spawnSync, audioFile = null, presetOverride = null, env = process.env } = {}) {
  const P = PROFILES[profile];
  if (!P) throw new VfxError(`모르는 프로필: ${profile}(${PROFILE_HINT})`);
  if (!fs.existsSync(masterPath)) throw new VfxError(`마스터 파일이 없습니다: ${path.basename(masterPath)}`);
  if (audioFile && !fs.existsSync(audioFile)) throw new VfxError(`최종 오디오 파일이 없습니다: ${path.basename(audioFile)}`);
  const ext = path.extname(outMp4).toLowerCase();
  if (ext !== P.ext) throw new VfxError(`${profile} 프로필은 ${P.ext}로 받아야 합니다: ${path.basename(outMp4)}`);
  const src = probeMedia(masterPath, { spawnImpl, env });
  if (!src.videoCodec) throw new VfxError(`마스터에 영상 스트림이 없습니다: ${path.basename(masterPath)}`);
  // HDR · 광색역 입력은 BT.709 태그만 덮어쓰면 색이 틀어진다(톤 매핑 · 색역 변환 없이 납품하지 않는다)
  const hdr = hdrWideGamutTags(src);
  if (hdr.length) throw new VfxError(`HDR · 광색역 입력은 BT.709 SDR 납품으로 바로 바꿀 수 없습니다(${hdr.join(', ')}): ${path.basename(masterPath)} — AE에서 BT.709 SDR 마스터로 톤 매핑해 다시 렌더해 주세요.`);
  outMp4 = path.resolve(outMp4);
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  const tmp = `${outMp4}.${process.pid}.tmp${P.ext}`;
  // 전역 · 스트림 메타데이터와 트랙 handler_name(원본 MOV가 경로나 표식을 담을 수 있다)을 모두 지우고 중립 이름으로 바꾼다
  const args = buildEncodeArgs({ input: masterPath, output: tmp, src, profile, audioFile, presetOverride });
  const t0 = Date.now();
  try {
    run(spawnImpl, ffmpegBin(env), args);
    if (!fs.existsSync(tmp) || fs.statSync(tmp).size === 0) throw new VfxError(`ffmpeg가 끝났지만 납품 ${P.ext === '.mov' ? 'MOV' : 'MP4'}가 비어 있습니다.`, 1);
    renameWithRetry(tmp, outMp4);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  const encodeSec = secSince(t0);
  const probe = probeMedia(outMp4, { spawnImpl, env });
  return { outPath: outMp4, bytes: fs.statSync(outMp4).size, sha256: sha256File(outMp4), profile, encodeSec, probe, colorVerified: isBt709Probe(probe), audioSource: audioFile ? 'final-audio' : src.hasAudio ? 'master' : 'none' };
}

// ─────────────────────────────── A/B 비교 시트 ───────────────────────────────
function ratios(n) { return n <= 1 ? [0] : Array.from({ length: n }, (_, i) => i / (n - 1)); }

function listSequence(dir) {
  const files = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!files.length) throw new VfxError(`원판 폴더에 PNG가 없습니다: ${path.basename(dir)}`);
  return files.map((f) => path.join(dir, f));
}

function grabFrames(spawnImpl, video, n, workDir, prefix) {
  video = path.resolve(video);
  const pr = probeMedia(video, { spawnImpl });
  if (!pr.videoCodec) throw new VfxError(`영상 스트림이 없습니다: ${path.basename(video)}`, 1);
  const fps = pr.fps > 0 ? pr.fps : 24;
  // 마지막 칸은 영상 트랙 길이 기준(오디오가 영상보다 길어도 영상 밖을 찍지 않는다) 마지막 프레임 시작 시각에서 뽑는다.
  const vDur = pr.videoDurationSec > 0 ? pr.videoDurationSec : pr.durationSec;
  const lastAt = Math.max(0, vDur - 1 / fps);
  const fallbackAt = Math.max(0, vDur - 1.5 / fps);
  const grab = (at, out) => {
    fs.rmSync(out, { force: true });
    run(spawnImpl, ffmpegBin(), ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', '-ss', at.toFixed(3), '-i', video, '-frames:v', '1', '-update', '1', out]);
    return fs.existsSync(out) && fs.statSync(out).size > 0;
  };
  const times = [];
  const frames = ratios(n).map((r, i) => {
    const out = path.join(workDir, `${prefix}_${i}.png`);
    let at = r * lastAt;
    let ok = false;
    try { ok = grab(at, out); } catch (e) { if (r === 0) throw e; }
    if (!ok && r > 0 && r * fallbackAt < at) { at = r * fallbackAt; ok = grab(at, out); }
    if (!ok) throw new VfxError(`프레임을 뽑지 못했습니다: ${path.basename(video)} ${at.toFixed(3)}초`, 1);
    times.push(round3(at));
    return out;
  });
  return { probe: pr, frames, times };
}

/**
 * 원판 위 줄, 마감 MP4 아래 줄로 같은 비율 지점 프레임을 나란히 놓은 JPG를 만든다.
 * 원판은 영상 파일, beauty PNG 폴더, 또는 검증된 프레임 파일 경로 배열(string[])이다.
 * 배열을 주면 폴더에 남은 예전 렌더 잔재가 섞이지 않는다.
 */
export function buildAbCompareSheet(rawSource, finishedMp4, outJpg, { frameCount = 4, labels = ['RAW BASE', 'PULSE FINISH'], spawnImpl = spawnSync, fontCandidates = LABEL_FONT_CANDIDATES, tileWidth = 480 } = {}) {
  if (!Number.isInteger(frameCount) || frameCount < 1 || frameCount > 12) throw new VfxError('frameCount는 1~12 정수여야 합니다.');
  let rawKind, rawList = null, rawPath = null;
  if (Array.isArray(rawSource)) {
    if (!rawSource.length) throw new VfxError('원판 프레임 목록이 비어 있습니다.');
    rawList = rawSource.map((f) => path.resolve(String(f)));
    const missing = rawList.filter((f) => !fs.existsSync(f));
    if (missing.length) throw new VfxError(`원판 프레임 ${missing.length}개가 없습니다(첫째: ${path.basename(missing[0])}).`);
    rawKind = 'sequence';
  } else {
    if (!rawSource || !fs.existsSync(rawSource)) throw new VfxError(`원판이 없습니다: ${rawSource ? path.basename(String(rawSource)) : '(지정 안 함)'}`);
    rawPath = path.resolve(rawSource);
    rawKind = fs.statSync(rawPath).isDirectory() ? 'sequence' : 'video';
  }
  if (!fs.existsSync(finishedMp4)) throw new VfxError(`마감 영상이 없습니다: ${path.basename(finishedMp4)}`);
  outJpg = path.resolve(outJpg);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ab-'));
  const tmp = `${outJpg}.${process.pid}.tmp.jpg`;
  try {
    const fin = grabFrames(spawnImpl, finishedMp4, frameCount, workDir, 'fin');
    let rawFrames;
    if (rawKind === 'sequence') {
      const seq = rawList || listSequence(rawPath);
      // 원본 이름의 %가 image2 패턴으로 읽히지 않도록 작업 폴더에 안전한 이름으로 복사해 넣는다
      rawFrames = ratios(frameCount).map((r, i) => {
        const dst = path.join(workDir, `raw_src_${i}.png`);
        fs.copyFileSync(seq[Math.round(r * (seq.length - 1))], dst);
        return dst;
      });
    } else {
      rawFrames = grabFrames(spawnImpl, rawPath, frameCount, workDir, 'raw').frames;
    }
    const W = tileWidth;
    const aspect = fin.probe.width > 0 && fin.probe.height > 0 ? fin.probe.height / fin.probe.width : 9 / 16;
    const H = Math.max(2, Math.round((W * aspect) / 2) * 2);
    const bannerH = 40, totalW = W * frameCount;
    const font = (fontCandidates || []).find((f) => { try { return fs.existsSync(f); } catch { return false; } }) || null;
    if (font) {
      fs.copyFileSync(font, path.join(workDir, `font${path.extname(font)}`));
      labels.slice(0, 2).forEach((t, i) => fs.writeFileSync(path.join(workDir, `label_${i}.txt`), String(t), 'utf8'));
    }
    const inputs = [];
    // 모든 입력은 작업 폴더 안의 raw_src_<i>.png · raw_<i>.png · fin_<i>.png라 이름에 %가 없어 image2 패턴으로 오인되지 않는다
    for (const f of [...rawFrames, ...fin.frames]) inputs.push('-i', path.resolve(f));
    const f = [];
    const tile = (idx, label) => f.push(`[${idx}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=rgb24[${label}]`);
    for (let i = 0; i < frameCount; i++) tile(i, `r${i}`);
    for (let i = 0; i < frameCount; i++) tile(frameCount + i, `f${i}`);
    const row = (p, out) => (frameCount === 1 ? f.push(`[${p}0]null[${out}]`) : f.push(`${Array.from({ length: frameCount }, (_, i) => `[${p}${i}]`).join('')}hstack=inputs=${frameCount}[${out}]`));
    row('r', 'rowR'); row('f', 'rowF');
    const banner = (color, i, out) => {
      let s = `color=c=${color}:s=${totalW}x${bannerH}:d=1,format=rgb24`;
      if (font) s += `,drawtext=fontfile=font${path.extname(font)}:textfile=label_${i}.txt:fontsize=24:fontcolor=white:x=16:y=(h-text_h)/2`;
      f.push(`${s}[${out}]`);
    };
    banner('0x4a4a4a', 0, 'bR'); banner('0x0047ab', 1, 'bF');
    f.push('[bR][rowR][bF][rowF]vstack=inputs=4,format=yuvj420p[out]');
    run(spawnImpl, ffmpegBin(), ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', ...inputs, '-filter_complex', f.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '2', '-update', '1', path.resolve(tmp)], { cwd: workDir });
    if (!fs.existsSync(tmp) || fs.statSync(tmp).size === 0) throw new VfxError('A/B 비교 시트가 비어 있습니다.', 1);
    renameWithRetry(tmp, outJpg);
    return { outPath: outJpg, bytes: fs.statSync(outJpg).size, sha256: sha256File(outJpg), frameCount, rawKind, labeled: !!font, finishedTimesSec: fin.times };
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

// ─────────────────────────────── 매니페스트 ───────────────────────────────
/**
 * 납품 매니페스트. finish(선택, 12-07 원커맨드)를 주면 그 칸만 더한다 — 안 주면 예전 매니페스트와 꼴이 똑같다.
 *   finish.loudnorm: { passed, integratedLufs, truePeakDbfs, targetLufs, error } (--음량마감)
 *   finish.published: { file, bytes, sha256, integratedLufs, truePeakDbfs, durationSec } | null (음량 마감에 통과해 바꿔 끼울 최종 영상)
 *   finish.lipsync: { status, blocked, check, videoSha256, outDir } (--입모양)
 */
export function buildDeliveryManifest({ plan, comp, masterPath, delivery, abSheet, aeResult, cacheReport, profile, timings, deliveryFile = null, abSheetFile = null, mode = 'blender', opticalFlowCuts = [], finish = null }) {
  const warnings = (aeResult && Array.isArray(aeResult.warnings) ? aeResult.warnings : []).map(scrubPaths);
  const t = timings || {};
  const num = (x) => (Number.isFinite(x) ? x : 0);
  const assembleSec = num(t.assembleSec), renderSec = num(t.renderSec), encodeSec = num(t.encodeSec), abSheetSec = num(t.abSheetSec);
  const masterExists = masterPath && fs.existsSync(masterPath);
  const flowCuts = (Array.isArray(opticalFlowCuts) ? opticalFlowCuts : []).map((c) => scrubPaths(String(c)));
  const pr = delivery && delivery.probe ? delivery.probe : null;
  const colorVerified = !!(pr && isBt709Probe(pr));
  // 색 규격(BT.709 · tv)이 ffprobe로 확인되지 않으면 검토 준비가 아니다(12-07 GA7)
  const baseReady = !!(delivery && delivery.bytes > 0 && colorVerified === true && warnings.length === 0 && cacheReport && cacheReport.status === 'ok');
  const m = {
    schema: MANIFEST_SCHEMA,
    generatedAt: new Date().toISOString(),
    profile,
    mode: mode === 'ai-direct' ? 'ai-direct' : 'blender',
    colorSpec: { ...COLOR_SPEC },
    colorVerified,
    ...(flowCuts.length ? { opticalFlowCuts: flowCuts } : {}),
    title: (plan && plan.title) || (comp && comp.name) ? scrubPaths((plan && plan.title) || comp.name) : null,
    comp: comp ? { name: scrubPaths(comp.name), width: comp.width, height: comp.height, fps: comp.fps, frameCount: comp.frameCount, duration: comp.duration } : null,
    files: {
      master: masterPath ? { file: path.basename(masterPath), bytes: masterExists ? fs.statSync(masterPath).size : 0, sha256: masterExists ? sha256File(masterPath) : null } : null,
      deliveryMp4: delivery ? { file: deliveryFile || path.basename(delivery.outPath), bytes: delivery.bytes, sha256: delivery.sha256, width: delivery.probe ? delivery.probe.width : 0, height: delivery.probe ? delivery.probe.height : 0, durationSec: delivery.probe ? delivery.probe.durationSec : 0, videoCodec: delivery.probe ? delivery.probe.videoCodec : null, pixFmt: pr ? pr.pixFmt : null, color: pr ? { space: pr.colorSpace, primaries: pr.colorPrimaries, transfer: pr.colorTransfer, range: pr.colorRange } : null, audioSource: delivery.audioSource || null } : null,
      abSheet: abSheet ? { file: abSheetFile || path.basename(abSheet.outPath), bytes: abSheet.bytes, sha256: abSheet.sha256, frameCount: abSheet.frameCount } : null,
    },
    ae: {
      skipped: !aeResult || !!aeResult.skipped,
      warningsCount: warnings.length,
      warnings,
      rsTemplate: (aeResult && aeResult.rsTemplate) || null,
      omTemplate: (aeResult && aeResult.omTemplate) || null,
    },
    cacheGuard: cacheReport || null,
    timings: { assembleSec, renderSec, encodeSec, abSheetSec, totalSec: num(t.totalSec) || Math.round((assembleSec + renderSec + encodeSec + abSheetSec) * 10) / 10 },
    frameIoChecklist: [...frameIoChecklistFor(profile), ...flowCuts.map((c) => `Optical Flow 컷(${c}) AI 경계 왜곡 육안 확인`)],
    readyForReview: baseReady,
  };
  if (!finish) return m;
  let ready = baseReady;
  if (finish.loudnorm) {
    m.files.publishedVideo = finish.published || null;
    m.loudnorm = finish.loudnorm;
    ready = ready && finish.loudnorm.passed === true && !!finish.published;
  }
  if (finish.lipsync) {
    m.lipsync = finish.lipsync;
    ready = ready && finish.lipsync.blocked === 0 && (finish.lipsync.status === 'ok' || finish.lipsync.status === 'warn');
  }
  m.readyForReview = ready;
  return m;
}

// ─────────────────────────────── 원커맨드 마감(음량 · 입모양 · 학습) ───────────────────────────────
const round2 = (x) => (Number.isFinite(Number(x)) && x !== null ? Math.round(Number(x) * 100) / 100 : null);

/** 기본 음량 마감 — tools/음량마감.mjs finish(입력, 출력)를 부르고 결과를 레일 꼴로 줄인다(출력은 레일의 스테이징 자리). */
export async function defaultLoudnorm({ input, output }) {
  const { finish } = await import(pathToFileURL(path.join(TOOLS_DIR, '음량마감.mjs')).href);
  const r = await finish(input, output, {});
  return {
    passed: !!(r.ok && r.written && fs.existsSync(output)),
    integratedLufs: r.after ? r.after.I : null,
    truePeakDbfs: r.after ? r.after.peak : null,
    durationSec: r.duration ? r.duration.outVideo : null,
    targetLufs: r.target,
  };
}

/** 입모양검사 · 학습 갱신 자식 프로세스 시간 상한(60초, GC19). 넘기면 spawnSync가 죽이고 r.error(ETIMEDOUT)로 돌려준다. */
export const CHILD_TIMEOUT_MS = 60000;

/** 기본 입모양 검사 — python -X utf8 tools/입모양검사.py <영상> --종류 말 --밖 <폴더> --json. 끝 코드 0·1·2는 판정, 그 밖은 못 돌림. */
export function defaultLipsync({ video, outDir, spawnImpl = spawnSync }) {
  const py = process.env.SYNK_PYTHON_EXE || (process.platform === 'win32' ? 'python' : 'python3');
  const r = spawnImpl(py, ['-X', 'utf8', path.join(TOOLS_DIR, '입모양검사.py'), path.resolve(video), '--종류', '말', '--밖', path.resolve(outDir), '--json'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, cwd: REPO_ROOT, timeout: CHILD_TIMEOUT_MS });
  if (r.error) throw new VfxError(`입모양검사 실행 실패: ${r.error.message}`, 1);
  if (![0, 1, 2].includes(r.status)) throw new VfxError(`입모양검사 종료 코드 ${r.status}: ${scrubPaths(String(r.stderr || '').trim().split(/\r?\n/).slice(-3).join(' '))}`, 1);
  const line = String(r.stdout || '').trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
  if (!line) throw new VfxError('입모양검사 --json 결과를 읽지 못했습니다.', 1);
  return JSON.parse(line);
}

/** 기본 학습 갱신 — node tools/실사학습환류.js 수집(덮어쓰기 안전장치는 그대로 둔다). */
export function defaultLearning({ spawnImpl = spawnSync } = {}) {
  const r = spawnImpl(process.execPath, [path.join(TOOLS_DIR, '실사학습환류.js'), '수집'], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, cwd: REPO_ROOT, timeout: CHILD_TIMEOUT_MS });
  if (r.error) throw new Error(`실사학습환류 실행 실패: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`실사학습환류 종료 코드 ${r.status}: ${String(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-2).join(' ')}`);
  return { ok: true };
}

const isCount = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const SHA256_HEX = /^[0-9a-f]{64}$/i;

/**
 * 입모양 결과(입모양.json 꼴: 걸림 · 확인 · 영상sha256)를 매니페스트 lipsync 칸으로(엄격 계약, GC5 · GB7 · CC3).
 * - 걸림은 0 이상의 정수 number만 인정한다(null · '' · false · [] 같은 값이 Number()로 0이 되어 ok로 새지 않는다). 아니면 fail · blocked null.
 * - 확인은 없으면 null, 있는데 0 이상 정수가 아니면 fail.
 * - 12-07 3차 GB8: 해시 대조는 언제나 필수다. 이번 영상 videoSha256이 64자리 hex가 아니거나, 결과의 영상sha256이 없거나 · hex가 아니거나 · 다르면 fail
 *   (견줄 해시가 없다고 건너뛰어 다른 영상의 ok로 둔갑하지 않게).
 */
export function lipsyncRecord(res, { videoSha256, outDirLabel }) {
  const r = res && typeof res === 'object' && !Array.isArray(res) ? res : {};
  const wantRaw = typeof videoSha256 === 'string' ? videoSha256.trim().toLowerCase() : '';
  const want = SHA256_HEX.test(wantRaw) ? wantRaw : null;
  const rawBlocked = r['걸림'];
  const rawCheck = r['확인'];
  const blocked = isCount(rawBlocked) ? rawBlocked : null;
  const check = isCount(rawCheck) ? rawCheck : null;
  const errors = [];
  if (blocked === null) errors.push('입모양 결과의 걸림이 0 이상의 정수가 아닙니다.');
  if (rawCheck !== undefined && check === null) errors.push('입모양 결과의 확인이 0 이상의 정수가 아닙니다.');
  if (!want) errors.push('이번 영상 해시가 유효한 64자리 hex가 아니라 입모양 결과를 대조할 수 없습니다.');
  const m = r['영상sha256'];
  const measured = typeof m === 'string' ? m.trim().toLowerCase() : null;
  if (!measured || !SHA256_HEX.test(measured)) errors.push('입모양 결과에 유효한 영상 해시(영상sha256)가 없습니다.');
  else if (want && measured !== want) errors.push('입모양 결과의 영상 해시가 이번 영상과 다릅니다.');
  const status = errors.length || blocked > 0 ? 'fail' : check > 0 ? 'warn' : 'ok';
  const rec = { status, blocked, check, videoSha256: want, outDir: outDirLabel };
  if (errors.length) rec.error = errors.join(' ');
  return rec;
}

/** 개인 경로 없이 적을 결과 폴더 라벨 — 기준 폴더들 안이면 상대 경로, 아니면 폴더 이름만. */
function labelPath(p, bases) {
  const abs = path.resolve(p);
  for (const b of bases.filter(Boolean)) {
    const rel = path.relative(path.resolve(b), abs);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return scrubPaths(rel.split(path.sep).join('/'));
  }
  return scrubPaths(path.basename(abs));
}

/** 최종 영상 경로: --최종영상 → <편>/게시/01-ig-fb-mn/video.mp4 → <출력폴더>/<이름>_최종.mp4 */
export function resolveFinalVideoPath({ finalVideo = null, episodeDir = null, outDir, stem }) {
  if (finalVideo) return path.resolve(finalVideo);
  if (episodeDir) return path.join(path.resolve(episodeDir), '게시', '01-ig-fb-mn', 'video.mp4');
  return path.join(path.resolve(outDir), `${stem}_최종.mp4`);
}

// ─────────────────────────────── 레일 ───────────────────────────────
/** 패스 폴더: 지정값 → 계획의 passDir(계획 기준) → 계획 폴더의 pass. */
export function resolvePassDir(planPath, passDir) {
  if (passDir) return path.resolve(passDir);
  const plan = readJson(path.resolve(planPath), '계획(vfx_계획.json)');
  const base = path.dirname(path.resolve(planPath));
  if (plan && typeof plan.passDir === 'string' && plan.passDir) return path.resolve(base, plan.passDir);
  return path.join(base, 'pass');
}

/** 입모양 결과 폴더 — .mp4는 <이름>_입모양, 그 밖은 <이름>_<확장자>_입모양(같은 폴더의 cut.mp4 · cut.mov가 서로 덮지 않게, GD7). */
export function lipsyncDirFor(videoPath) {
  const abs = path.resolve(String(videoPath));
  const ext = path.extname(abs);
  const stem = path.basename(abs, ext);
  const e = ext.slice(1).toLowerCase();
  return path.join(path.dirname(abs), !e || e === 'mp4' ? `${stem}_입모양` : `${stem}_${e}_입모양`);
}

const LIPSYNC_RESULT_FILE = '입모양.json';
const lipsyncPassed = (rec) => !!rec && rec.status !== 'fail' && rec.status !== 'skipped';

/**
 * 마감 레일. 원커맨드 선택(12-07): loudnorm(--음량마감) · finalVideo(--최종영상) · episodeDir(--편) · lipsync(--입모양) · learningRefresh(--학습갱신).
 * AI 직결 · BT.709 5프로필(12-07): mode(--모드 ai직결) · audioFile(--오디오) · mfrPercent(--mfr) · presetOverride.
 */
export async function runFinishingRail({ planPath, outDir, passDir = null, rawSource = null, skipAe = false, profile = 'delivery', mode = null, audioFile = null, mfrPercent = null, presetOverride = null, aeBin = null, assembleImpl = assemble, spawnImpl = spawnSync, cacheGuardOpts = {}, renameImpl = fs.renameSync, log = () => {},
  loudnorm = false, finalVideo = null, episodeDir = null, lipsync = false, learningRefresh = false,
  loudnormImpl = defaultLoudnorm, lipsyncImpl = null, learningImpl = null } = {}) {
  if (!planPath) throw new VfxError('<vfx_계획.json>이 필요합니다.');
  if (!outDir) throw new VfxError('--밖 <출력 폴더>가 필요합니다.');
  if (!PROFILES[profile]) throw new VfxError(`모르는 프로필: ${profile}(${PROFILE_HINT})`);
  if (episodeDir && !(fs.existsSync(episodeDir) && fs.statSync(episodeDir).isDirectory())) throw new VfxError(`편 폴더가 없습니다: ${scrubPaths(path.basename(String(episodeDir)))}`);
  // GD5: --최종영상 단독 지정의 뜻을 하나로 정한다
  let inspectExisting = null;
  if (finalVideo && !loudnorm) {
    if (!lipsync) throw new VfxError('--최종영상은 --음량마감과 함께 쓴다(--입모양만 함께 주면 이미 있는 그 파일을 검사합니다).');
    inspectExisting = path.resolve(finalVideo);
    let st = null;
    try { st = fs.statSync(inspectExisting); } catch {}
    if (!st || !st.isFile()) throw new VfxError(`--입모양으로 검사할 --최종영상이 없습니다: ${scrubPaths(path.basename(inspectExisting))}`);
  }
  const runLipsync = lipsyncImpl || ((o) => defaultLipsync({ ...o, spawnImpl }));
  const runLearning = learningImpl || (() => defaultLearning({ spawnImpl }));
  const tAll = Date.now();
  // AI 직결(--모드 ai직결 또는 계획의 mode · clips · cutSheet)이면 블렌더 패스 폴더를 찾지 않는다
  const wanted = normalizeMode(mode);
  const aiDirect = wanted === 'ai-direct' || (wanted !== 'blender' && isAiDirectPlanFile(planPath));
  const resolvedPass = aiDirect ? null : resolvePassDir(planPath, passDir);
  const ctx = loadContext({ planPath, passDir: resolvedPass, outDir, mode: aiDirect ? 'ai-direct' : wanted || undefined });
  const finalAudio = audioFile ? path.resolve(audioFile) : (ctx.files && ctx.files.finalAudio) || null;
  const P = PROFILES[profile];
  fs.mkdirSync(ctx.outDir, { recursive: true });
  const timings = { assembleSec: 0, renderSec: 0, encodeSec: 0, abSheetSec: 0, totalSec: 0 };

  // --건너뛰기-AE여도 계획 점검 경고(depth/mask 누락 등)는 검토 준비 판정에서 빠지지 않는다
  let aeResult = { skipped: true, warnings: [...(ctx.warnings || [])], rsTemplate: null, omTemplate: null };
  const defaultMaster = path.join(ctx.outDir, ctx.output.file);

  const stem = path.basename(ctx.output.file, path.extname(ctx.output.file));
  const deliveryPath = path.join(ctx.outDir, `${stem}_${P.suffix}${P.ext}`);
  if (path.resolve(deliveryPath) === path.resolve(defaultMaster)) throw new VfxError(`납품 파일 이름이 AE 마스터와 같습니다: ${path.basename(deliveryPath)}(output.file 이름을 바꿔 주세요).`);
  const abPath = path.join(ctx.outDir, AB_SHEET_NAME);
  const manifestPath = path.join(ctx.outDir, MANIFEST_NAME);
  // 마스터 · 납품 파일 · A/B 시트 · 매니페스트를 모두 스테이징에 만든 뒤 마지막에 한꺼번에 바꿔 끼운다.
  // 도중에 실패하면 스테이징만 지우므로, 이미 있던 마스터 · 납품본 · 매니페스트가 서로 어긋나지 않는다.
  const deliveryStage = path.join(ctx.outDir, `.${path.basename(deliveryPath)}.${process.pid}.stage${P.ext}`);
  const abStage = path.join(ctx.outDir, `.${AB_SHEET_NAME}.${process.pid}.stage.jpg`);
  const manifestTmp = `${manifestPath}.tmp-${process.pid}`;
  // 이번 실행이 직접 만드는 스테이징 · 임시 경로만 정확히 추적해 지운다.
  // 출력 폴더를 훑어 이름으로 고르면 cut123.tmp.mov 같은 기존 마스터를 지울 수 있으므로 폴더 나열은 하지 않는다.
  const ownedTemps = [deliveryStage, abStage, manifestTmp,
    `${deliveryStage}.${process.pid}.tmp${P.ext}`, `${abStage}.${process.pid}.tmp.jpg`];
  // 스테이징 폴더 이름은 실행마다 고유하다(pid + 난수) — 같은 프로세스에서 동시에 돌아도 서로의 스테이징을 지우지 않는다(GC8)
  const stageName = () => `.synk-stage-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  // GD4: AE 마스터(와 조립.jsx · 조립_보고.json 같은 곁 파일)는 출력 폴더의 이번 실행 스테이징에 렌더한다
  const masterStageDir = skipAe ? null : path.join(ctx.outDir, stageName());
  // 음량 마감 최종 영상: 최종 폴더 안 이번 실행 전용 스테이징 폴더에 같은 이름으로 만든다(입모양 기록의 영상 이름이 최종 이름과 같게)
  const finalPath = loudnorm ? resolveFinalVideoPath({ finalVideo, episodeDir, outDir: ctx.outDir, stem }) : null;
  const finalStageDir = finalPath ? path.join(path.dirname(finalPath), stageName()) : null;
  const finalStage = finalPath ? path.join(finalStageDir, path.basename(finalPath)) : null;
  // 입모양 결과 폴더도 게시 자리에 바로 쓰지 않고 같은 폴더의 스테이징에 쓴 뒤 묶음 교체로 함께 바꿔 끼운다(GC6 · CC4)
  const stageDirs = [masterStageDir, finalStageDir].filter(Boolean);
  // 최종 영상(또는 검사할 기존 최종 영상)이 레일 결과 · 마스터 · 입력 원판과 겹치면 멈춘다(Windows는 대소문자 무시, GC7 · CC5)
  const guarded = finalPath || inspectExisting;
  const assertNoClash = (others) => {
    if (!guarded) return;
    const key = normPathKey(guarded);
    const clash = others.filter(Boolean).find((p) => normPathKey(p) === key);
    if (clash) throw new VfxError(`--최종영상이 레일 결과 · 입력 파일과 겹칩니다: ${path.basename(clash)}`);
  };
  if (guarded) {
    assertNoClash([deliveryPath, abPath, manifestPath, defaultMaster, rawSource]);
    if (!/\.(mp4|mov|m4v)$/i.test(guarded)) throw new VfxError(`--최종영상은 .mp4 · .mov · .m4v여야 합니다: ${path.basename(guarded)}`);
  }
  const cleanup = () => {
    for (const f of ownedTemps) { try { fs.rmSync(f, { force: true }); } catch {} }
    for (const d of stageDirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
  };
  try {
    if (!skipAe) {
      log('AE 조립과 aerender 마스터 렌더를 시작합니다(스테이징).');
      fs.mkdirSync(masterStageDir, { recursive: true });
      const t0 = Date.now();
      const rep = await assembleImpl({ planPath: ctx.planPath, passDir: ctx.passDir, outDir: masterStageDir, run: true, render: true, useQueued: true, aeBin, ...(aiDirect ? { mode: 'ai-direct' } : {}), ...(mfrPercent ? { mfrPercent } : {}) });
      const ae = rep && rep.ae;
      if (!ae) throw new VfxError('After Effects가 준비되지 않아 마스터를 만들지 못했습니다(에펙_조립.mjs --점검 확인, 이미 마스터가 있으면 --건너뛰기-AE).', 1);
      aeResult = { skipped: false, warnings: [...new Set([...(rep.warnings || ctx.warnings || []), ...(ae.warnings || [])])], rsTemplate: ae.rsTemplate || null, omTemplate: ae.omTemplate || null, output: ae.output || null };
      timings.assembleSec = Number.isFinite(ae.buildSec) ? ae.buildSec : secSince(t0);
      timings.renderSec = Number.isFinite(ae.renderSec) ? ae.renderSec : 0;
    }

    // --건너뛰기-AE면 출력 폴더의 기존 마스터를 읽기만 하고, AE를 돌렸으면 스테이징의 새 마스터만 쓴다(옛 마스터로 새지 않는다)
    const masterCandidates = skipAe ? [aeResult.output, defaultMaster] : [aeResult.output, path.join(masterStageDir, ctx.output.file)];
    const masterRead = masterCandidates.find((p) => p && fs.existsSync(p));
    if (!masterRead) throw new VfxError(`마스터 파일이 없습니다: ${ctx.output.file}(출력 폴더에 두거나 AE 렌더를 먼저 돌려 주세요).`);
    const masterInStage = !!masterStageDir && (() => { const rel = path.relative(masterStageDir, path.resolve(masterRead)); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); })();
    const masterPath = masterInStage ? path.join(ctx.outDir, path.relative(masterStageDir, path.resolve(masterRead))) : masterRead;
    assertNoClash([masterPath]);

    log(`납품 인코딩(${profile} · BT.709): ${path.basename(deliveryPath)}${finalAudio ? ` + 최종 오디오 ${path.basename(finalAudio)}` : ''}`);
    const delivery = encodeDeliveryMp4(masterRead, deliveryStage, { profile, spawnImpl, audioFile: finalAudio, presetOverride });
    timings.encodeSec = delivery.encodeSec;
    // 납품 파일이 BT.709 · tv 색 규격과 다르면 최종 경로로 바꿔 끼우지 않는다(스테이징은 catch의 cleanup이 지운다, 12-07 GA7)
    if (delivery.colorVerified !== true) {
      const p = delivery.probe || {};
      throw new VfxError(`납품 파일 색 규격 검증 실패(BT.709 · tv가 아님: ${[p.colorSpace, p.colorPrimaries, p.colorTransfer, p.colorRange].map((x) => x || '없음').join('/')}): ${path.basename(deliveryPath)} — 최종 경로에 쓰지 않았습니다.`, 1);
    }

    // 원판을 따로 안 주면 블렌더는 manifest로 검증한 이번 beauty 프레임 목록만(폴더에 남은 예전 렌더 잔재를 섞지 않는다),
    // AI 직결은 첫 AI 컷 원본 파일을 쓴다.
    const raw = rawSource ? path.resolve(rawSource) : aiDirect ? ctx.clips[0].file : ctx.passFiles.beauty.files;
    const tAb = Date.now();
    log(`A/B 비교 시트: 원판 ${Array.isArray(raw) ? `beauty ${raw.length}프레임` : path.basename(raw)} 대 ${path.basename(deliveryPath)}`);
    const abSheet = buildAbCompareSheet(raw, deliveryStage, abStage, { spawnImpl });
    timings.abSheetSec = secSince(tAb);

    // ── 음량 마감(--음량마감): 납품 MP4 → 최종 영상 스테이징. 던지면 레일 전체를 되돌리고, 미통과면 최종 영상은 바꾸지 않는다 ──
    let finish = null;
    let published = null;
    if (loudnorm) {
      fs.mkdirSync(finalStageDir, { recursive: true });
      log(`음량 마감(−14.5 LUFS): ${path.basename(finalPath)}`);
      let ln;
      try { ln = await loudnormImpl({ input: deliveryStage, output: finalStage }); }
      catch (e) { throw new VfxError(`음량 마감 실패: ${scrubPaths(e && e.message ? e.message : String(e))}`, 1); }
      const passed = !!(ln && ln.passed === true && fs.existsSync(finalStage) && fs.statSync(finalStage).size > 0);
      const loud = { passed, integratedLufs: round2(ln && ln.integratedLufs), truePeakDbfs: round2(ln && ln.truePeakDbfs), targetLufs: round2(ln && ln.targetLufs !== undefined ? ln.targetLufs : -14.5) };
      if (ln && ln.error) loud.error = scrubPaths(String(ln.error));
      if (passed) {
        let durationSec = round3(Number(ln.durationSec));
        if (!(durationSec > 0)) { try { durationSec = round3(probeMedia(finalStage, { spawnImpl }).durationSec); } catch { durationSec = delivery.probe ? delivery.probe.durationSec : 0; } }
        published = { file: path.basename(finalPath), bytes: fs.statSync(finalStage).size, sha256: sha256File(finalStage), integratedLufs: loud.integratedLufs, truePeakDbfs: loud.truePeakDbfs, durationSec };
      } else {
        // 미통과 후보는 게시 자리에 두지 않는다(스테이징 폴더째 지움)
        try { fs.rmSync(finalStageDir, { recursive: true, force: true }); } catch {}
        log('음량 마감 미통과 — 최종 영상은 바꾸지 않고 검토 준비 안 됨으로 봉인합니다.');
      }
      finish = { loudnorm: loud, published };
    }

    // ── 입모양(--입모양): 최종 영상(GD5: 또는 지정한 기존 --최종영상, 없으면 납품 MP4)을 말 종류로 잰다 ──
    let lipDir = null;
    let lipStage = null;
    let lipCommit = false;
    if (lipsync) {
      const target = published ? finalStage : inspectExisting || deliveryStage;
      const shownPath = published ? finalPath : inspectExisting || deliveryPath;
      lipDir = lipsyncDirFor(shownPath);
      assertNoClash([lipDir]);
      // 결과 폴더와 같은 폴더의 이번 실행 스테이징(최종 영상과 같은 폴더면 그 스테이징을 함께 쓴다)
      let lipStageDir = finalStageDir && fs.existsSync(finalStageDir) && normPathKey(path.dirname(finalStageDir)) === normPathKey(path.dirname(lipDir)) ? finalStageDir : null;
      if (!lipStageDir) { lipStageDir = path.join(path.dirname(lipDir), stageName()); stageDirs.push(lipStageDir); }
      fs.mkdirSync(lipStageDir, { recursive: true });
      lipStage = path.join(lipStageDir, path.basename(lipDir));
      const videoSha256 = published ? published.sha256 : inspectExisting ? sha256File(inspectExisting) : delivery.sha256;
      const outDirLabel = labelPath(lipDir, [episodeDir, ctx.outDir, inspectExisting && path.dirname(inspectExisting)]);
      log(`입모양 검사(말): ${path.basename(shownPath)}`);
      let rec;
      try { rec = lipsyncRecord(await runLipsync({ video: target, outDir: lipStage }), { videoSha256, outDirLabel }); }
      catch (e) { rec = { status: 'skipped', blocked: null, check: null, videoSha256, outDir: outDirLabel, error: scrubPaths(e && e.message ? e.message : String(e)) }; }
      // GD6: 입모양.json이 실제로 생기고 fail · skipped가 아닐 때만 결과 폴더를 바꿔 끼운다(옛 폴더를 가리키거나 빈 폴더로 덮지 않는다)
      lipCommit = lipsyncPassed(rec) && fs.existsSync(path.join(lipStage, LIPSYNC_RESULT_FILE));
      if (!lipCommit) rec.outDir = null;
      // GD1: 입모양이 실패 · 스킵이면 음량 마감본이 게시 video.mp4를 바꾸지 못한다
      if (published && !lipsyncPassed(rec)) {
        published = null;
        finish.published = null;
        finish.loudnorm.publishBlocked = `입모양 검사 ${rec.status === 'skipped' ? '실행 실패' : '실패'}로 게시 영상을 바꾸지 않았습니다.`;
        log('입모양 검사 미통과 — 최종 영상은 바꾸지 않고 검토 준비 안 됨으로 봉인합니다.');
      }
      finish = { ...(finish || {}), lipsync: rec };
    }

    const cacheReport = checkAdobeCacheGuard(cacheGuardOpts);
    timings.totalSec = secSince(tAll);
    const manifest = buildDeliveryManifest({ plan: ctx.plan, comp: ctx.comp, masterPath: masterRead, delivery, abSheet, aeResult, cacheReport, profile, timings, deliveryFile: path.basename(deliveryPath), abSheetFile: AB_SHEET_NAME, mode: ctx.mode, opticalFlowCuts: ctx.opticalFlowCuts || [], finish });
    const manifestText = JSON.stringify(manifest, null, 1) + '\n';
    // GD8: 학습 결과에는 공용 경로를 다시 읽지 않고 이번 실행이 봉인한 바로 그 바이트의 해시를 적는다
    const manifestSha256 = crypto.createHash('sha256').update(Buffer.from(manifestText, 'utf8')).digest('hex');
    fs.writeFileSync(manifestTmp, manifestText, 'utf8');

    // 한 묶음으로 바꿔 끼운다(마스터 · 최종 영상이 있으면 그것까지). 중간에 하나라도 실패하면 이미 바꾼 것까지 원래 파일로 되돌린다.
    const pairs = [];
    if (masterInStage) {
      // 스테이징에 AE가 만든 마스터와 곁 파일(조립.jsx · 조립_보고.json 등)을 출력 폴더 같은 이름 자리로
      for (const name of fs.readdirSync(masterStageDir).sort(cmpCode)) {
        const src = path.join(masterStageDir, name);
        pairs.push({ src, dst: path.join(ctx.outDir, name), isDir: fs.lstatSync(src).isDirectory() });
      }
    }
    pairs.push({ src: deliveryStage, dst: deliveryPath, isDir: false }, { src: abStage, dst: abPath, isDir: false });
    if (published) pairs.push({ src: finalStage, dst: finalPath, isDir: false });
    if (lipCommit) pairs.push({ src: lipStage, dst: lipDir, isDir: true });
    pairs.push({ src: manifestTmp, dst: manifestPath, isDir: false });
    const lockTarget = published ? finalPath : lipCommit && inspectExisting ? inspectExisting : null;
    commitAtomicGroup(pairs, { renameImpl, lockDir: ctx.outDir, extraLockFiles: lockTarget ? [finalVideoLockPath(lockTarget)] : [] });
    for (const d of stageDirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
    delivery.outPath = deliveryPath;
    abSheet.outPath = abPath;
    log(`납품 매니페스트: ${MANIFEST_NAME} (검토 준비 ${manifest.readyForReview ? '됨' : '안 됨'})`);
    const result = { manifestPath, manifest, manifestSha256, masterPath, delivery, abSheet, cacheReport };
    if (finish && finish.loudnorm) result.publishedVideo = published ? { ...published, outPath: finalPath } : null;
    if (finish && finish.lipsync) result.lipsync = finish.lipsync;
    // 학습 갱신은 묶음 교체와 모든 OS 잠금이 풀린 뒤에 돈다(봉인된 매니페스트는 다시 쓰지 않는다)
    if (learningRefresh) result.learningRefresh = await refreshLearning({ manifestPath, manifestSha256, runLearning, log });
    return result;
  } catch (e) {
    cleanup();
    throw e;
  }
}

export const LEARNING_RESULT_NAME = '학습갱신_결과.json';

/**
 * 봉인 뒤 학습 갱신(비차단). runLearning이 던져도 레일은 성공으로 두고 { ok, error }만 돌려준다.
 * 이미 봉인한 납품_매니페스트.json은 다시 쓰지 않는다(단일 봉인) — 결과는 반환값과 같은 출력 폴더의 보조 파일 학습갱신_결과.json에만 적는다.
 * GD8: manifestSha256은 이번 실행이 봉인한 매니페스트 바이트의 해시다. 출력 폴더 잠금 안에서 디스크 매니페스트 해시가 그와 다르면
 *   (다른 실행이 이미 새 매니페스트를 봉인했으면) 그 실행의 결과를 덮지 않도록 보조 파일을 쓰지 않고 recorded false로 돌려준다.
 */
async function refreshLearning({ manifestPath, manifestSha256, runLearning, log }) {
  let rec;
  try {
    const r = await runLearning({ manifestPath });
    rec = r && r.ok === false ? { ok: false, error: scrubPaths(String(r.error || '실패')) } : { ok: true, error: null };
  } catch (e) {
    rec = { ok: false, error: scrubPaths(e && e.message ? e.message : String(e)) };
  }
  log(`학습 갱신: ${rec.ok ? '됨' : `안 됨(${rec.error}) — 마감은 그대로 성공`}`);
  try {
    withDirLock(path.dirname(manifestPath), () => {
      let current = null;
      try { current = sha256File(manifestPath); } catch {}
      if (current !== manifestSha256) {
        rec = { ...rec, recorded: false, recordSkipped: '다른 실행이 매니페스트를 새로 봉인해 학습갱신_결과.json을 덮지 않았습니다.' };
        log(`학습 갱신 결과 기록 건너뜀: ${rec.recordSkipped}`);
        return;
      }
      writeJsonAtomic(path.join(path.dirname(manifestPath), LEARNING_RESULT_NAME), { schema: 'synk-pulse-learning-refresh/v1', manifest: MANIFEST_NAME, manifestSha256, ok: rec.ok, error: rec.error, at: new Date().toISOString() });
    });
  } catch (e) {
    rec = { ...rec, recorded: false, recordError: scrubPaths(e && e.message ? e.message : String(e)) };
  }
  return rec;
}

export const runFinishRail = runFinishingRail;

// ─────────────────────────────── CLI ───────────────────────────────
/** 초안에서는 컷 이름만 대조한다. 영상 길이 측정과 전체 검증은 조립 때 한다. */
export function buildEpisodeAiDirectPlan({ episodeDir, outPlanPath, clipsDir, audioFile, title } = {}) {
  if (!episodeDir || !outPlanPath) throw new VfxError('--계획초안 <편폴더>와 --밖 <vfx_계획.json>이 필요합니다.');
  const episode = path.resolve(episodeDir);
  const base = path.dirname(path.resolve(outPlanPath));
  const sheetPath = path.join(episode, '컷표.json');
  if ([sheetPath, audioFile].some(f => f && normPathKey(f) === normPathKey(outPlanPath))) {
    throw new VfxError('계획 파일과 입력 파일은 다른 경로를 써야 합니다.');
  }
  const sheet = readJson(sheetPath, '컷표');
  const rows = cutSheetRows(sheet);
  if (!rows.length) throw new VfxError('컷표에 컷이 없습니다. detail, cuts, clips, seq를 확인하세요.');
  const relative = file => {
    const rel = path.relative(base, path.resolve(file)) || '.';
    if (path.isAbsolute(rel)) throw new VfxError('계획 파일과 소재를 같은 드라이브에 두세요.');
    return rel.split(path.sep).join('/');
  };
  const warnings = [];
  const dirs = clipsDir ? [path.resolve(clipsDir)] : ['받음', '영상', '정지'].map(d => path.join(episode, d));
  const found = dirs.find(dir => rows.some(row => {
    const names = row.file ? [row.file] : AI_CLIP_EXTS.map(ext => String(row.id ?? '') + ext);
    return names.some(name => typeof name === 'string' && fs.statSync(path.resolve(dir, name), { throwIfNoEntry: false })?.isFile());
  }));
  if (!found) warnings.push('컷표와 일치하는 파일이 없습니다. 조립 전에 clipsDir에 컷 영상을 넣으세요.');
  const rawRatio = sheet.비율 ?? sheet.편?.비율;
  const ratio = typeof rawRatio === 'string' ? rawRatio.trim() || '9:16' : rawRatio ?? '9:16';
  if (!['9:16', '16:9', '1:1'].includes(ratio)) throw new VfxError('컷표 비율은 9:16, 16:9, 1:1 중 하나여야 합니다.');
  const fps = [sheet.fps, sheet.편?.fps].find(Number.isFinite) ?? 24;
  if (fps < 1 || fps > 240) throw new VfxError('컷표 fps는 1~240이어야 합니다.');
  const label = scrubPaths(title || sheet.편?.이름 || sheet.title || path.basename(episode));
  const name = label.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 80) || 'SYNK';
  const plan = {
    version: 1, mode: 'ai-direct', title: label,
    comp: {
      name, width: ratio === '16:9' ? 1920 : 1080, height: ['16:9', '1:1'].includes(ratio) ? 1080 : 1920, fps,
      colorDepth: 32, bitsPerChannel: 32, workingSpace: 'Rec.709', linearizeWorkingSpace: true,
    },
    cutSheet: relative(sheetPath), clipsDir: relative(found || dirs[0]),
    ...(audioFile ? { finalAudio: relative(audioFile) } : {}),
    look: { grain: { enabled: true, intensity: 0.15, size: 1, overlayOpacity: 15 } },
    effects: { vignette: { enabled: true, amount: 0.12 } },
    output: { file: `${name}_AE.mov`, renderSettingsTemplate: 'Best Settings', outputModuleTemplate: 'High Quality' },
  };
  return { plan, warnings };
}

export function parseRailArgs(argv) {
  const flags = new Set(['--건너뛰기-AE', '--json', '--도움말', '-h', '--help', '--음량마감', '--입모양', '--학습갱신', '--덮어쓰기']);
  const valued = new Set(['--밖', '--원판', '--프로필', '--패스', '--모드', '--오디오', '--mfr', '--최종영상', '--편', '--계획초안', '--클립폴더']);
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) o[a] = true;
    else if (valued.has(a)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new VfxError(`${a} 뒤에 값이 필요합니다.`);
      o[a] = argv[++i];
    } else if (a.startsWith('--')) throw new VfxError(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  if (o['--프로필'] && !PROFILES[o['--프로필']]) throw new VfxError(`--프로필은 ${PROFILE_HINT}입니다: ${o['--프로필']}`);
  if (o['--모드'] !== undefined) normalizeMode(o['--모드']);
  if (o['--mfr'] !== undefined) parseMfrPercent(o['--mfr']);
  return o;
}

const HELP = `마감 레일 — AE 마스터 → BT.709 납품(H.264 · ProRes · HEVC 4K) → A/B 비교 시트 → SHA-256 납품 매니페스트
  node tools/vfx/마감레일.mjs --계획초안 <편폴더> --밖 <vfx_계획.json> [--클립폴더 <폴더>] [--오디오 <파일>] [--덮어쓰기] [--json]
  node tools/vfx/마감레일.mjs <vfx_계획.json> --밖 <출력폴더> [--패스 <블렌더_출력폴더>] [--원판 <영상|패스폴더>]
                             [--건너뛰기-AE] [--프로필 delivery|review|master|alpha|youtube4k] [--모드 ai직결]
                             [--오디오 <최종오디오.wav>] [--mfr 1~100] [--json]
                             [--음량마감] [--최종영상 <경로> | --편 <편 폴더>] [--입모양] [--학습갱신]
  --음량마감   납품 MP4를 −14.5 LUFS로 마감해 최종 영상(기본 <편>/게시/01-ig-fb-mn/video.mp4, --편이 없으면 <출력폴더>/<이름>_최종.mp4)으로 함께 봉인
  --입모양     최종 영상(없으면 납품 MP4)을 입모양검사.py --종류 말로 재서 매니페스트 lipsync 칸에(걸림이 있거나 못 돌리면 검토 준비 안 됨 · 게시 영상 교체 안 함)
  --최종영상   --음량마감과 함께 쓴다. --음량마감 없이 --입모양과 주면 이미 있는 그 파일을 검사만 한다
  --학습갱신   봉인 뒤 실사학습환류.js 수집을 비차단으로 돌려 결과를 학습갱신_결과.json에(매니페스트는 그대로)`;

export async function main(argv = process.argv.slice(2)) {
  let o;
  try { o = parseRailArgs(argv); } catch (e) { console.error(scrubPaths(e.message)); return 2; }
  if (o['--도움말'] || o['-h'] || o['--help'] || argv.length === 0) { console.log(HELP); return 0; }
  const json = !!o['--json'];
  try {
    if (o['--계획초안']) {
      if (o._.length) throw new VfxError('--계획초안은 기존 계획과 함께 쓸 수 없습니다.');
      const outPlanPath = o['--밖'];
      const { plan, warnings } = buildEpisodeAiDirectPlan({
        episodeDir: o['--계획초안'], outPlanPath, clipsDir: o['--클립폴더'], audioFile: o['--오디오'],
      });
      fs.mkdirSync(path.dirname(outPlanPath), { recursive: true });
      if (o['--덮어쓰기']) writeJsonAtomic(outPlanPath, plan);
      else {
        try { fs.writeFileSync(outPlanPath, JSON.stringify(plan, null, 1) + '\n', { flag: 'wx' }); }
        catch (e) {
          if (e.code === 'EEXIST') throw new VfxError('기존 계획을 유지했습니다. 교체하려면 --덮어쓰기를 붙이세요.');
          throw e;
        }
      }
      if (json) console.log(JSON.stringify({ ok: true, plan, warnings }, null, 1));
      else {
        warnings.forEach(w => console.warn(w));
        console.log(`AE 32bpc 선형 계획을 저장했습니다. ${path.basename(outPlanPath)}`);
      }
      return 0;
    }
    if (o._.length !== 1) throw new VfxError('계획 파일 <vfx_계획.json> 하나가 필요합니다.');
    const r = await runFinishingRail({
      planPath: o._[0], outDir: o['--밖'], passDir: o['--패스'] || null, rawSource: o['--원판'] || null,
      skipAe: !!o['--건너뛰기-AE'], profile: o['--프로필'] || 'delivery', mode: o['--모드'] || null, audioFile: o['--오디오'] || null,
      mfrPercent: parseMfrPercent(o['--mfr']), log: json ? () => {} : console.log,
      loudnorm: !!o['--음량마감'], finalVideo: o['--최종영상'] || null, episodeDir: o['--편'] || null,
      lipsync: !!o['--입모양'], learningRefresh: !!o['--학습갱신'],
    });
    if (json) console.log(JSON.stringify({ ok: true, manifest: r.manifest }, null, 1));
    else console.log(`완료: ${path.basename(r.delivery.outPath)} · ${AB_SHEET_NAME} · ${MANIFEST_NAME}`);
    return 0;
  } catch (e) {
    if (e instanceof VfxError) {
      if (json) console.log(JSON.stringify({ ok: false, exitCode: e.exitCode, problems: e.problems.map(scrubPaths) }, null, 1));
      else { console.error('멈췄습니다:'); for (const p of e.problems) console.error(`  - ${scrubPaths(p)}`); }
      return e.exitCode;
    }
    console.error(scrubPaths(e.message || e));
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().then((code) => { process.exitCode = code; });
}

export const RAIL_FILE = fileURLToPath(import.meta.url);
