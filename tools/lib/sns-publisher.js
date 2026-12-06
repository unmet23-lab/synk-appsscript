'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { normalizeDm, instagramUrl } = require('./sns-dm.js');

// 코드 위치(CODE_ROOT)와 데이터 위치(REPO_ROOT)를 나눈다. 운영 사본의 코드가 공용 작업본에만 있는
// git-ignored 영상·계획 파일을 읽을 때 SYNK_SNS_PUBLISHER_ROOT로 데이터 저장소를 가리킨다.
const CODE_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = process.env.SYNK_SNS_PUBLISHER_ROOT ? path.resolve(process.env.SYNK_SNS_PUBLISHER_ROOT) : CODE_ROOT;
// 운영 사본에서 돌 때 git 밖 파일(영상 최종.mp4 · .tmp/dm-* 과거 등록본)만 읽기 전용으로 찾는 보조 저장소(공용 작업본).
// git 추적 파일(게시결과.json · 원고.json · 계획 번들)은 REPO_ROOT(운영 사본)에서 그대로 읽는다(GB1).
const MEDIA_FALLBACK_ROOT = process.env.SYNK_SNS_MEDIA_FALLBACK_ROOT ? path.resolve(process.env.SYNK_SNS_MEDIA_FALLBACK_ROOT) : null;
const DEFAULT_ACCOUNTS = path.join(REPO_ROOT, 'docs', '마케팅', 'sns-계정.json');
const CREDENTIAL_SCRIPT = path.join(CODE_ROOT, 'tools', 'sns-자격.ps1');
const LEGACY_TALK_ENV = path.join(os.homedir(), 'Documents', 'SYNK-talk', '.env');
const CREDENTIAL_PREFIX = 'SYNK/SNS/';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

const PLATFORM_NAMES = {
  'youtube': 'YouTube',
  'instagram': 'Instagram',
  'tiktok': 'TikTok',
  'facebook': 'Facebook',
  'threads': 'Threads',
  'x': 'X',
  'linkedin': 'LinkedIn',
  'telegram': 'Telegram',
  'substack': 'Substack',
  'naver-blog': '네이버 블로그',
  'kakao-channel': '카카오톡 채널',
  'tistory': '티스토리',
  'pinterest': 'Pinterest',
};

const PLATFORM_MAP = new Map([
  ['youtube', 'youtube'],
  ['instagram', 'instagram'],
  ['tiktok', 'tiktok'],
  ['facebook', 'facebook'],
  ['threads', 'threads'],
  ['x', 'x'],
  ['twitter', 'x'],
  ['linkedin', 'linkedin'],
  ['telegram', 'telegram'],
  ['substack', 'substack'],
  ['naver blog', 'naver-blog'],
  ['kakao channel', 'kakao-channel'],
  ['tistory', 'tistory'],
  ['pinterest', 'pinterest'],
]);

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Windows는 백신이나 색인이 파일을 잠깐 붙잡으면 rename을 EPERM · EACCES · EBUSY로 거절한다 → 최대 1초쯤 짧게 다시 한다.
function renameWithRetry(from, to, { attempts = 12, rename = fs.renameSync } = {}) {
  for (let i = 1; ; i += 1) {
    try { rename(from, to); return; } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || i >= attempts) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(15 * i, 100));
    }
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameWithRetry(temp, file);
}

function readText(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.alloc(1024 * 1024);
  try {
    let read;
    while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function relativeFromRepo(file, repoRoot = REPO_ROOT) {
  const resolved = path.resolve(file);
  const relative = path.relative(repoRoot, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`저장소 밖 파일은 발행 계획에 담지 않습니다: ${resolved}`);
  }
  return relative.replaceAll('\\', '/');
}

function resolveRepoPath(relative, repoRoot = REPO_ROOT) {
  const resolved = path.resolve(repoRoot, relative);
  const back = path.relative(repoRoot, resolved);
  if (back.startsWith('..') || path.isAbsolute(back)) {
    throw new Error(`잘못된 상대 경로입니다: ${relative}`);
  }
  return resolved;
}

/**
 * 계획 속 상대 경로를 실제 파일로 푼다 — repoRoot에 있으면 그대로, 없고 mediaFallbackRoot 아래 같은 상대 경로에 일반 파일이 있으면
 * (링크 · 정션 · 뿌리 밖 탈출이 아닐 때만) 그 파일을 읽기 전용으로 쓴다. 둘 다 없으면 repoRoot 쪽 경로를 돌려준다(사라짐 판정).
 */
function locateRepoFile(relative, repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT) {
  const primary = resolveRepoPath(relative, repoRoot);
  if (!mediaFallbackRoot || fs.existsSync(primary)) return primary;
  const fallbackRoot = path.resolve(mediaFallbackRoot);
  if (fallbackRoot === path.resolve(repoRoot)) return primary;
  try {
    const candidate = resolveRepoPath(relative, fallbackRoot);
    const stat = fs.lstatSync(candidate);
    if (!stat.isFile() || stat.isSymbolicLink()) return primary;
    const realRoot = fs.realpathSync(fallbackRoot);
    const real = fs.realpathSync(candidate);
    // 중간 폴더가 링크 · 정션이면 실제 경로가 기대 경로와 달라진다 — 뿌리 안으로 돌아가더라도 쓰지 않는다
    if (real !== path.join(realRoot, path.relative(fallbackRoot, candidate))) return primary;
    return real;
  } catch { return primary; }
}

function mimeFor(file) {
  switch (path.extname(file).toLowerCase()) {
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.png': return 'image/png';
    case '.webp': return 'image/webp';
    case '.mp4': return 'video/mp4';
    case '.mov': return 'video/quicktime';
    case '.pdf': return 'application/pdf';
    case '.srt': return 'application/x-subrip';
    case '.vtt': return 'text/vtt';
    default: return 'application/octet-stream';
  }
}

function parseEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const result = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value) result[match[1]] = value;
  }
  return result;
}

function credentialTarget(accountKey) {
  if (!/^[a-z0-9._-]+$/.test(accountKey)) throw new Error(`잘못된 계정 키입니다: ${accountKey}`);
  return `${CREDENTIAL_PREFIX}${accountKey}`;
}

function credentialCommand(mode, accountKey, input) {
  if (process.platform !== 'win32') throw new Error('SNS 자격 보관소는 현재 Windows에서만 연결됩니다.');
  const result = spawnSync('powershell.exe', [
    // 새 PC(10-17)는 PowerShell 실행 정책이 기본값이라 -File로 부른 sns-자격.ps1이 「스크립트를 실행할 수 없으므로」로 막혔다.
    // 시스템 설정은 그대로 두고 이 호출 한 번에만 Bypass를 준다(우리 저장소 안의 스크립트).
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', CREDENTIAL_SCRIPT, mode, credentialTarget(accountKey),
  ], {
    input,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  });
  if (mode === 'get' && result.status === 3) return null;
  if (result.status !== 0) {
    throw new Error(`Windows 자격 보관소 ${mode} 실패: ${String(result.stderr || '').trim() || `exit ${result.status}`}`);
  }
  return String(result.stdout || '');
}

function hasCredential(accountKey) {
  return credentialCommand('has', accountKey).trim() === '1';
}

/**
 * 서버(리눅스 systemd LoadCredential)의 LAB YouTube 자격 파일: SYNK_YOUTUBE_CREDENTIAL_FILE → $CREDENTIALS_DIRECTORY/lab-youtube.json.
 * 파일이 없으면 null. 있는데 꼴이 틀리면 던진다. 값은 오류 글에 싣지 않는다.
 */
function youtubeCredentialFile(env = process.env) {
  const candidates = [env.SYNK_YOUTUBE_CREDENTIAL_FILE, env.CREDENTIALS_DIRECTORY && path.join(env.CREDENTIALS_DIRECTORY, 'lab-youtube.json')];
  for (const file of candidates) {
    if (!file) continue;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw new Error(`lab-youtube 자격 파일을 읽지 못했습니다(${e.code || 'READ'}).`);
    }
    let value;
    try { value = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('lab-youtube 자격 파일이 JSON이 아닙니다.'); }
    const { clientId, clientSecret, refreshToken } = value || {};
    if (![clientId, clientSecret, refreshToken].every((x) => typeof x === 'string' && x.trim())) {
      throw new Error('lab-youtube 자격 파일에 clientId · clientSecret · refreshToken이 모두 있어야 합니다.');
    }
    return { clientId, clientSecret, refreshToken };
  }
  return null;
}

function readCredential(accountKey, { allowLegacy = true } = {}) {
  const isLabYoutube = accountKey === 'lab-youtube';
  const fromFile = isLabYoutube ? youtubeCredentialFile() : null;
  if (fromFile) return fromFile;
  // Windows 자격 보관소가 없는 곳(리눅스 서버)에서 LAB YouTube는 옛 .env만 더 보고, 없으면 null이다.
  const raw = isLabYoutube && process.platform !== 'win32' ? null : credentialCommand('get', accountKey);
  if (raw !== null) {
    try { return JSON.parse(raw); }
    catch { throw new Error(`${accountKey} Windows 자격이 JSON이 아닙니다.`); }
  }

  if (allowLegacy && accountKey === 'lab-youtube') {
    const env = parseEnvFile(LEGACY_TALK_ENV);
    const clientId = env.RADIO_YT_CLIENT_ID || env.YOUTUBE_OAUTH_CLIENT_ID;
    const clientSecret = env.RADIO_YT_CLIENT_SECRET || env.YOUTUBE_OAUTH_CLIENT_SECRET;
    const refreshToken = env.RADIO_YT_REFRESH_TOKEN;
    if (clientId && clientSecret && refreshToken) {
      return { clientId, clientSecret, refreshToken, source: 'legacy-talk-env' };
    }
  }
  return null;
}

function writeCredential(accountKey, value) {
  const raw = JSON.stringify(value);
  credentialCommand('set', accountKey, raw);
}

function deleteCredential(accountKey) {
  credentialCommand('delete', accountKey);
}

function migrateLegacyYoutubeLab() {
  const credential = readCredential('lab-youtube', { allowLegacy: true });
  if (!credential) throw new Error('LAB YouTube에서 옮길 기존 자격을 찾지 못했습니다.');
  writeCredential('lab-youtube', {
    clientId: credential.clientId,
    clientSecret: credential.clientSecret,
    refreshToken: credential.refreshToken,
    migratedAt: new Date().toISOString(),
  });
  return { accountKey: 'lab-youtube', stored: true };
}

function loadAccounts(file = DEFAULT_ACCOUNTS) {
  const config = readJson(file);
  if (!config.accounts || typeof config.accounts !== 'object') throw new Error('SNS 계정 설정에 accounts가 없습니다.');
  return config;
}

function normalizePlatform(value) {
  const normalized = PLATFORM_MAP.get(String(value || '').trim().toLowerCase());
  if (!normalized) throw new Error(`알 수 없는 플랫폼입니다: ${value}`);
  return normalized;
}

function accountKeyFromPackageId(id) {
  return String(id || '').replace(/^\d{2}-/, '');
}

function dependency(file, role, repoRoot = REPO_ROOT, relativePath = null) {
  const stat = fs.statSync(file);
  return {
    role,
    path: relativePath ?? relativeFromRepo(file, repoRoot),
    bytes: stat.size,
    sha256: sha256File(file),
    mime: mimeFor(file),
  };
}

function findFiles(folder, pattern) {
  return fs.readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => path.join(folder, entry.name))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b), 'ko', { numeric: true }));
}

function uniqueByPath(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = path.resolve(item.path || item).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function packageFromFolder(folder, accountConfig) {
  const sourceFile = path.join(folder, '원고.json');
  if (!fs.existsSync(sourceFile)) return null;
  const raw = readJson(sourceFile);
  // 한 계정에 여러 묶음을 올릴 때(예: 02-synkbrief-youtube-hl1 쇼츠)는 원고.json의 accountKey가 계정을 정한다. 없으면 묶음 id에서 읽는다.
  const accountKey = typeof raw.accountKey === 'string' && raw.accountKey.trim()
    ? raw.accountKey.trim() : accountKeyFromPackageId(raw.id || path.basename(folder));
  const account = accountConfig.accounts[accountKey];
  if (!account) throw new Error(`${accountKey} 계정이 sns-계정.json에 없습니다.`);
  const platform = normalizePlatform(raw.platform);
  if (platform !== account.platform) {
    throw new Error(`${raw.id} 플랫폼이 계정 설정과 다릅니다: ${platform} != ${account.platform}`);
  }

  const titleFile = path.join(folder, '제목.txt');
  const postFile = path.join(folder, '게시문안.txt');
  const bodyFile = path.join(folder, '본문.md');
  const linkFile = path.join(folder, '링크.txt');
  const title = readText(titleFile) || String(raw.title || '').trim();
  const text = readText(bodyFile) || readText(postFile) || String(raw.caption || '').trim();
  const link = readText(linkFile) || '';
  const video = findFiles(folder, /^video\.(?:mp4|mov)$/i)[0] || null;
  const images = findFiles(folder, /^upload-\d+\.(?:jpe?g|png|webp)$/i);
  const thumbnail = findFiles(folder, /^thumbnail\.(?:jpe?g|png|webp)$/i)[0]
    || findFiles(folder, /^cover\.(?:jpe?g|png|webp)$/i)[0] || null;
  const document = findFiles(folder, /\.(?:pdf)$/i)[0] || null;
  const hasRawLocalizations = raw.localizations !== undefined && raw.localizations !== null;
  // 다국어 항목만 예전 꼴(subtitles-<글자·줄표>)에 더해 es-419 같은 숫자 지역 태그도 받는다(라디오 설계 v4 §5-2).
  const subtitles = findFiles(folder, hasRawLocalizations ? /^subtitles-(?:[a-z-]+|[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*)\.srt$/i : /^subtitles-[a-z-]+\.srt$/i);
  // 다국어 제목·설명(선택): 원고.json의 localizations { <언어>: { title, description } }. 값이 있으면 싣는다(v4 §6-1).
  // 꼴이 틀린 값(배열 · 글자 · 빈 객체)도 버리지 않고 그대로 실어 localizationErrors가 발행을 막게 한다.
  const localizations = hasRawLocalizations && typeof raw.localizations === 'object' && !Array.isArray(raw.localizations)
    && Object.keys(raw.localizations).length ? Object.fromEntries(Object.keys(raw.localizations).sort().map((lang) => {
      const entry = raw.localizations[lang];
      return [lang, entry && typeof entry === 'object' ? { title: entry.title, description: entry.description } : entry];
    })) : raw.localizations;
  // 다국어 항목과 라디오 쇼츠의 태그는 올릴 때 함께 보낸다(기존 항목은 싣지 않는다).
  const tags = (hasRawLocalizations || raw.format === 'radio-short') && Array.isArray(raw.tags) && raw.tags.length ? raw.tags.map(String) : null;
  const extended = hasRawLocalizations || raw.format === 'radio-longform' || raw.format === 'radio-short';
  // YouTube 재생목록(선택): 원고.json의 playlist { title, description, visibility, language }. 같은 제목이 채널에 없으면 만든다
  const playlist = raw.playlist && String(raw.playlist.title || '').trim() ? {
    title: String(raw.playlist.title).trim(),
    description: String(raw.playlist.description || ''),
    visibility: raw.playlist.visibility || 'private',
    ...(raw.playlist.language ? { language: String(raw.playlist.language) } : {}),
  } : null;

  const deps = [dependency(sourceFile, 'metadata')];
  for (const [file, role] of [[titleFile, 'title'], [postFile, 'post-copy'], [bodyFile, 'article'], [linkFile, 'link']]) {
    if (fs.existsSync(file)) deps.push(dependency(file, role));
  }
  if (video) deps.push(dependency(video, 'video'));
  images.forEach((file) => deps.push(dependency(file, 'image')));
  if (thumbnail) deps.push(dependency(thumbnail, 'thumbnail'));
  if (document) deps.push(dependency(document, 'document'));
  subtitles.forEach((file) => deps.push(dependency(file, 'subtitle')));

  const dependencies = uniqueByPath(deps);
  const dm = normalizeDm(raw.dm);
  if (dm && platform !== 'instagram') throw new Error('댓글 DM 설정은 Instagram 게시 묶음에만 넣습니다.');
  const hashMaterial = {
    id: raw.id,
    accountKey,
    platform,
    title,
    text,
    link,
    alt: Array.isArray(raw.alt) ? raw.alt : [],
    dependencies: dependencies.map(({ role, path: file, bytes, sha256: digest }) => ({ role, path: file, bytes, sha256: digest })),
    ...(playlist ? { playlist } : {}),
    ...(dm ? { dm } : {}),
    ...(hasRawLocalizations ? { localizations } : {}),
  };

  return {
    id: raw.id,
    accountKey,
    brand: raw.brand || account.brand,
    platform,
    platformName: PLATFORM_NAMES[platform] || raw.platform,
    account: raw.account || account.handle,
    format: raw.format || '',
    language: raw.language || 'ko',
    // YouTube 「동영상 언어」(실제로 말하는 언어, 제작 방식 v2 §4-3). language는 제목·설명 언어다. 원고.json에 있을 때만 싣는다(10-19)
    ...(raw.audioLanguage ? { audioLanguage: String(raw.audioLanguage) } : {}),
    ...(hasRawLocalizations ? { localizations } : {}),
    ...(tags ? { tags } : {}),
    // 다국어·라디오 묶음 전용 칸: 전체 길이(마지막 챕터 검사) · AI 합성 표시 · 비공개 초안 표시. 기존 원고에 같은 이름이 있어도 싣지 않는다.
    ...(hasRawLocalizations && raw.chaptersRequired === false ? { chaptersRequired: false } : {}),
    ...(extended && Number.isFinite(raw.durationSec) && raw.durationSec > 0 ? { durationSec: raw.durationSec } : {}),
    ...(extended && raw.containsSyntheticMedia === true ? { containsSyntheticMedia: true } : {}),
    ...(extended && raw.draft === true ? { draft: true, ...(Array.isArray(raw.draftReasons) ? { draftReasons: raw.draftReasons } : {}) } : {}),
    title,
    text,
    alt: Array.isArray(raw.alt) ? raw.alt : [],
    link,
    folder: relativeFromRepo(folder),
    video: video ? relativeFromRepo(video) : null,
    images: images.map((file) => relativeFromRepo(file)),
    thumbnail: thumbnail ? relativeFromRepo(thumbnail) : null,
    document: document ? relativeFromRepo(document) : null,
    subtitles: subtitles.map((file) => relativeFromRepo(file)),
    ...(playlist ? { playlist } : {}),
    ...(dm ? { dm } : {}),
    dependencies,
    contentHash: sha256(JSON.stringify(hashMaterial)),
    publisher: account.publisher,
    connection: account.connection,
    publish: {
      visibility: platform === 'youtube' ? 'private' : 'public',
      publishAt: null,
      notifySubscribers: false,
    },
    approval: null,
  };
}

function scanPackages(root, accountsFile = DEFAULT_ACCOUNTS) {
  const accountConfig = loadAccounts(accountsFile);
  const resolvedRoot = path.resolve(root);
  if (!fs.existsSync(resolvedRoot)) throw new Error(`콘텐츠 묶음을 찾지 못했습니다: ${resolvedRoot}`);
  const folders = fs.readdirSync(resolvedRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{2}-/.test(entry.name))
    .map((entry) => path.join(resolvedRoot, entry.name))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b), 'ko', { numeric: true }));
  return folders.map((folder) => packageFromFolder(folder, accountConfig)).filter(Boolean);
}

// 설명란 챕터(줄 머리 타임스탬프): 00:00 시작 · 3개 이상 · 오름차순 · 구간마다 10초 이상(YouTube 챕터 규칙).
const CHAPTER_LINE = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+\S/;
const chapterStamps = (text) => String(text || '').split(/\r?\n/).map((line) => CHAPTER_LINE.exec(line)).filter(Boolean)
  .map((m) => Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]));
// required: 챕터가 아예 없어도 오류. totalDurationSec: 전체 길이를 알면 마지막 챕터 구간도 10초 이상인지 본다.
function chapterErrors(text, label, { required = false, totalDurationSec = null } = {}) {
  const stamps = chapterStamps(text);
  if (!stamps.length) return required ? [`${label} 챕터가 3개 미만(0개)`] : [];
  const errors = [];
  if (stamps[0] !== 0) errors.push(`${label} 챕터 첫 항목이 00:00이 아님`);
  if (stamps.length < 3) errors.push(`${label} 챕터가 3개 미만(${stamps.length}개)`);
  for (let i = 1; i < stamps.length; i += 1) {
    if (stamps[i] <= stamps[i - 1]) { errors.push(`${label} 챕터가 오름차순이 아님(${i + 1}번째)`); break; }
    if (stamps[i] - stamps[i - 1] < 10) { errors.push(`${label} 챕터 구간이 10초 미만(${i}번째)`); break; }
  }
  if (Number.isFinite(totalDurationSec) && totalDurationSec > 0) {
    const last = stamps[stamps.length - 1];
    if (last >= totalDurationSec) errors.push(`${label} 마지막 챕터 시각이 전체 길이를 넘음`);
    if (totalDurationSec - last < 10) errors.push(`${label} 마지막 챕터 구간이 10초 미만`);
  }
  return errors;
}

// 한 글자 하위 태그(x · u 같은 싱글턴)는 뒤에 값이 있어야 한다(en-x-synk는 되고 en-x는 안 된다).
const BCP47 = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}|-[A-Za-z0-9](?:-[A-Za-z0-9]{1,8})+)*$/;
// item.localizations가 있는 다국어 항목만 검사한다(없는 기존 항목의 결과는 그대로).
function localizationErrors(item) {
  if (item.localizations === undefined || item.localizations === null) return [];
  const errors = [];
  const locs = item.localizations;
  if (item.platform !== 'youtube') errors.push('다국어 제목·설명(localizations)은 YouTube만 지원');
  if (!item.language) errors.push('다국어 항목에 기본 언어(language)가 없음');
  else if (!BCP47.test(item.language)) errors.push(`기본 언어 코드가 아님: ${item.language}`);
  if (!locs || typeof locs !== 'object' || Array.isArray(locs) || !Object.keys(locs).length) {
    errors.push('localizations는 언어별 { title, description } 객체여야 함');
    return errors;
  }
  // 다국어 항목은 모든 언어에 챕터가 있어야 한다(원고의 chaptersRequired로 끄지 못한다).
  const chapterOptions = { required: true, totalDurationSec: item.durationSec };
  for (const [lang, entry] of Object.entries(locs)) {
    if (!BCP47.test(lang)) errors.push(`다국어 언어 코드가 아님: ${lang}`);
    if (!entry || typeof entry.title !== 'string' || !entry.title.trim()) errors.push(`${lang} 제목 없음`);
    else if (entry.title.length > 100) errors.push(`${lang} 제목이 100자 초과`);
    if (!entry || typeof entry.description !== 'string') errors.push(`${lang} 설명이 문자열이 아님`);
    else {
      if (entry.description.length > 5000) errors.push(`${lang} 설명이 5000자 초과`);
      errors.push(...chapterErrors(entry.description, `${lang} 설명`, chapterOptions));
    }
  }
  errors.push(...chapterErrors(item.text, `${item.language || '기본'} 본문`, chapterOptions));
  const seen = new Map();
  for (const file of item.subtitles || []) {
    const lang = youtubeAdapter.parseSubtitleLanguage(file, { strict: true });
    if (!lang) { errors.push(`자막 파일명이 subtitles-<언어>.srt 꼴이 아님: ${path.basename(file)}`); continue; }
    const key = lang.toLowerCase();
    if (seen.has(key)) errors.push(`자막 언어 중복: ${lang}`);
    seen.set(key, lang);
  }
  for (const lang of new Set([item.language, ...Object.keys(locs)].filter(Boolean))) {
    if (!seen.has(lang.toLowerCase())) errors.push(`필수 자막 없음: subtitles-${lang}.srt`);
  }
  return errors;
}

function validateItem(item) {
  const errors = [];
  errors.push(...localizationErrors(item));
  if (item.draft === true && (item.publish?.publishAt || (item.publish?.visibility && item.publish.visibility !== 'private'))) {
    errors.push('초안 묶음(draft: true)은 비공개(private)만 허용됩니다');
  }
  try { if (item.dm) { normalizeDm(item.dm); if (item.platform !== 'instagram') errors.push('DM은 Instagram만 지원'); } } catch(error) { errors.push(error.message); }
  if (!item.title) errors.push('제목 없음');
  if (!item.text) errors.push('본문 없음');
  if (item.format === 'radio-short' && Number.isFinite(item.durationSec) && item.durationSec > 60) errors.push('쇼츠 길이가 60초를 넘습니다');
  if (item.platform === 'youtube' && !item.video) errors.push('video.mp4 없음');
  if (item.playlist && item.platform !== 'youtube') errors.push('재생목록은 YouTube만 지원');
  if (item.audioLanguage && item.platform !== 'youtube') errors.push('동영상 언어는 YouTube만 지원');
  if (item.audioLanguage && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(item.audioLanguage)) errors.push(`동영상 언어 코드가 아님: ${item.audioLanguage}`);
  if (['instagram', 'facebook', 'pinterest', 'kakao-channel', 'telegram'].includes(item.platform)
      && !item.video && item.images.length === 0) errors.push('게시할 이미지/영상 없음');
  if (item.platform === 'tiktok' && !item.video) errors.push('video.mp4 없음');
  if (item.platform === 'linkedin' && !item.document && item.images.length === 0) errors.push('PDF/이미지 없음');
  if (['naver-blog', 'substack', 'tistory'].includes(item.platform)) {
    const hasArticle = item.dependencies.some((d) => d.role === 'article');
    if (!hasArticle) errors.push('본문.md 없음');
  }
  return errors;
}

function buildPlan({ root, accountsFile = DEFAULT_ACCOUNTS, outputFile } = {}) {
  if (!root) throw new Error('--묶음 경로가 필요합니다.');
  const config = loadAccounts(accountsFile);
  const items = scanPackages(root, accountsFile).map((item) => ({ ...item, errors: validateItem(item) }));
  const plan = {
    schema: 'synk-sns-publish-plan/v1',
    createdAt: new Date().toISOString(),
    sourceRoot: relativeFromRepo(root),
    accountsFile: relativeFromRepo(accountsFile),
    accountsSha256: sha256File(accountsFile),
    reviewPolicy: config.policy,
    items,
  };
  if (outputFile) {
    writeJsonAtomic(outputFile, plan);
    fs.writeFileSync(outputFile.replace(/\.json$/i, '.md'), renderPlanMarkdown(plan), 'utf8');
  }
  return plan;
}

function renderPlanMarkdown(plan) {
  const direct = plan.items.filter((item) => /^direct/.test(item.publisher)).length;
  const manual = plan.items.filter((item) => item.publisher === 'manual-assisted').length;
  const blocked = plan.items.filter((item) => item.publisher.startsWith('blocked')).length;
  const lines = [
    '# SNS 통합 발행 검수판',
    '',
    `- 만든 때: ${plan.createdAt}`,
    `- 원본: \`${plan.sourceRoot}\``,
    `- 직접 발행 대상 ${direct}개 / 공식 편집기 보조 ${manual}개 / 계정 확정 대기 ${blocked}개`,
    `- 현재 형식 승인 기록 ${plan.items.filter((item) => item.approval?.version === 2).length}/${plan.items.length}개. 발행 직전에 본문·계정·미디어·발행 설정을 다시 검증합니다.`,
    '',
    '| ID | 계정 | 형식 | 통로 | 연결 | 파일 검사 |',
    '|---|---|---|---|---|---|',
  ];
  for (const item of plan.items) {
    lines.push(`| ${item.id} | ${item.platformName} ${item.account} | ${item.format} | ${item.publisher} | ${item.connection} | ${item.errors.length ? item.errors.join(', ') : '통과'} |`);
  }
  for (const item of plan.items.filter((entry) => entry.dm)) {
    lines.push('', `## 댓글 DM 자료 연결 — ${item.id}`, '',
      `게시 계정: ${item.account}. 아래 자료·문구·기한·공개 답글·FAQ 전체가 이 게시물의 승인에 포함됩니다.`, '',
      '```json', JSON.stringify(normalizeDm(item.dm), null, 2), '```', '');
  }
  lines.push('', '## 유호님이 실제로 하는 일', '',
    '1. 이 한 판에서 계정·본문·파일·공개범위·예약시각을 한 번 검수합니다.',
    '2. 직접 통로는 --발행으로 처리합니다. 네이버·카카오·티스토리·Substack은 --수동열기로 본문을 복사하고 공식 편집기와 자료 폴더를 엽니다.',
    '3. 본인인증·최초 연결·재인증·광고비 집행만 사람 단계로 남깁니다.', '');
  return `${lines.join('\n')}\n`;
}

// GA1 — 보조 저장소(mediaFallbackRoot) 폴백은 git 밖 대용량 미디어 역할에만 쓴다. 원고(metadata) · 문안 · 링크 같은 git 추적 텍스트는
// 데이터 저장소(repoRoot)에서만 읽는다 — 운영 사본에서 원고.json이 사라졌으면 공용 작업본 원고로 통과시키지 않고 「사라짐」으로 막는다.
const MEDIA_ROLES = Object.freeze(new Set(['video', 'image', 'thumbnail', 'cover', 'document', 'subtitle', 'audio']));
function isMediaRole(role) { return MEDIA_ROLES.has(String(role || '')); }
function locateDependencyFile(dep, repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT) {
  return isMediaRole(dep?.role) ? locateRepoFile(dep.path, repoRoot, mediaFallbackRoot) : resolveRepoPath(dep.path, repoRoot);
}
// GA2 — 실제 업로드도 승인 검사와 같은 규칙(미디어만 보조 저장소)으로 파일을 연다. 어댑터는 미디어 파일에만 이 함수를 쓴다.
function resolveMediaPath(relative, repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT) {
  return locateRepoFile(relative, repoRoot, mediaFallbackRoot);
}

// GA4 · CA6 — 구형 릴스 DM 계획에만 남아 있는 곁 파일(dm-폴더.json) 의존 역할. 새 계획에는 싣지 않는다.
// GA1(r2) — 기본은 이 역할도 바이트를 비교한다(수동 --게시확인 · --DM등록재개가 곁 파일 변경을 잡는다). 지금 원고 + 곁 파일로 푼 자료 폴더를
// 직접 대조하는 자동 경로(릴스DM자동연결.js)만 ignoreLegacyDmFolderOverride: true를 넘겨 줄끝만 바뀐 곁 파일이 승인을 영구히 막지 않게 한다
const LEGACY_DM_FOLDER_OVERRIDE_ROLE = 'dm-folder-override';

function verifyDependencies(item, { repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT, ignoreLegacyDmFolderOverride = false } = {}) {
  const changed = [];
  for (const dep of item.dependencies) {
    if (ignoreLegacyDmFolderOverride === true && dep?.role === LEGACY_DM_FOLDER_OVERRIDE_ROLE) continue;
    const file = locateDependencyFile(dep, repoRoot, mediaFallbackRoot);
    if (!fs.existsSync(file)) { changed.push(`${dep.path}: 사라짐`); continue; }
    if (sha256File(file) !== dep.sha256) changed.push(`${dep.path}: 내용 변경`);
  }
  return changed;
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map((entry) => stableJson(entry)).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// Only public routing/settings belong in the approval. Never include tokens or
// secrets: rotating an access token must not change the reviewed publication.
function publicationHash(item, account, credential = {}, { repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT } = {}) {
  const pick = (source, keys) => Object.fromEntries(keys.map((key) => [key, source?.[key] ?? null]));
  const media = [
    [item.video, 'video'], [item.thumbnail, 'thumbnail'], [item.document, 'document'],
    ...(item.images || []).map((file) => [file, 'image']),
    ...(item.subtitles || []).map((file) => [file, 'subtitle']),
  ].filter(([file]) => file).map(([file, role]) => dependency(locateRepoFile(file, repoRoot, mediaFallbackRoot), role, repoRoot,
    relativeFromRepo(resolveRepoPath(file, repoRoot), repoRoot)));
  const itemPart = pick(item, ['id', 'accountKey', 'account', 'platform', 'publisher', 'language',
    'title', 'text', 'alt', 'link', 'folder', 'video', 'images', 'thumbnail', 'document',
    'subtitles', 'remoteMediaUrls', 'publish', 'dependencies']);
  // 재생목록은 있는 항목에만 넣는다 — 재생목록이 없는 기존 계획의 승인 해시가 바뀌지 않게
  if (item.playlist) itemPart.playlist = item.playlist;
  if (item.audioLanguage) itemPart.audioLanguage = item.audioLanguage; // 동영상 언어도 같은 까닭으로 있는 항목에만
  if (item.dm) itemPart.dm = normalizeDm(item.dm);
  // 다국어 제목·설명도 있는 항목에만(언어 코드 정렬) — 승인 뒤 번역이 바뀌면 해시가 바뀌어 재승인을 거친다
  const extended = youtubeAdapter.hasLocalizations(item) || item.format === 'radio-longform' || item.format === 'radio-short';
  if (extended && item.draft) itemPart.draft = true;
  if (extended && item.containsSyntheticMedia !== undefined) itemPart.containsSyntheticMedia = Boolean(item.containsSyntheticMedia);
  // 라디오 쇼츠는 다국어 없이 태그만 보낸다 — 승인 뒤 태그가 바뀌면 재승인을 거친다
  if (!youtubeAdapter.hasLocalizations(item) && item.format === 'radio-short' && Array.isArray(item.tags)) itemPart.tags = item.tags;
  if (youtubeAdapter.hasLocalizations(item)) {
    if (Array.isArray(item.tags)) itemPart.tags = item.tags;
    if (item.chaptersRequired === false) itemPart.chaptersRequired = false;
    itemPart.localizations = Object.fromEntries(Object.keys(item.localizations).sort().map((lang) => [lang, {
      title: item.localizations[lang]?.title ?? null, description: item.localizations[lang]?.description ?? null }]));
  }
  return sha256(stableJson({
    version: 2,
    item: itemPart,
    account: pick(account, ['platform', 'handle', 'publisher', 'expectedChannelId',
      'expectedHandle', 'expectedChannelTitle', 'categoryId', 'madeForKids', 'chatId',
      'graphVersion', 'apiVersion', 'editorUrl']),
    routing: pick(credential, ['channelId', 'pageId', 'igUserId', 'userId', 'authorUrn',
      'boardId', 'graphVersion', 'apiVersion']),
    media,
  }));
}

function verifyPublication(item, account, credential, { repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT, ignoreLegacyDmFolderOverride = false } = {}) {
  if (!account || item.platform !== account.platform) throw new Error(`${item.id} 발행 계정/플랫폼이 다릅니다.`);
  const errors = validateItem(item);
  if (errors.length) throw new Error(`${item.id} 파일 검사 실패: ${errors.join(', ')}`);
  const changed = verifyDependencies(item, { repoRoot, mediaFallbackRoot, ignoreLegacyDmFolderOverride });
  if (changed.length) throw new Error(`${item.id} 원본이 계획 후 바뀌었습니다: ${changed.join(', ')}`);
  return publicationHash(item, account, credential, { repoRoot, mediaFallbackRoot });
}

function verifyApproval(item, account, credential, { repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT, ignoreLegacyDmFolderOverride = false } = {}) {
  if (item.approval?.version !== 2 || !item.approval.publicationHash
      || item.approval.contentHash !== item.contentHash) {
    throw new Error(`${item.id}는 현재 발행 설정으로 최종 승인되지 않았습니다. 기존 형식 승인은 다시 검수해야 합니다.`);
  }
  const currentHash = verifyPublication(item, account, credential, { repoRoot, mediaFallbackRoot, ignoreLegacyDmFolderOverride });
  if (item.approval.publicationHash !== currentHash) {
    throw new Error(`${item.id} 승인 후 본문·계정·미디어·발행 설정이 바뀌었습니다. 다시 검수해야 합니다.`);
  }
  return currentHash;
}

function approvePlan(planFile, ids, note = '', { accountsFile, readCredentialImpl = readCredential, repoRoot = REPO_ROOT, mediaFallbackRoot = MEDIA_FALLBACK_ROOT, expectedPlanHash, ignoreLegacyDmFolderOverride = false } = {}) {
  // 선택 — 호출자가 검증한 계획 지문(sha256 원문 바이트)과 지금 파일이 다르면 승인 기록을 쓰지 않는다
  if (expectedPlanHash !== undefined && !/^[a-f0-9]{64}$/.test(String(expectedPlanHash))) throw new Error('expectedPlanHash는 64자리 소문자 hex여야 합니다.');
  const bytes = fs.readFileSync(planFile);
  if (expectedPlanHash !== undefined && crypto.createHash('sha256').update(bytes).digest('hex') !== expectedPlanHash) {
    throw new Error('계획 파일이 검증한 뒤 바뀌었습니다(계획 지문 불일치).');
  }
  // CA4 — UTF-8 BOM이 붙은 계획도 읽는다
  const plan = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  const config = loadAccounts(accountsFile || resolveRepoPath(plan.accountsFile, repoRoot));
  const selected = new Set(ids && ids.length ? ids : plan.items.map((item) => item.id));
  const now = new Date().toISOString();
  for (const item of plan.items) {
    if (!selected.has(item.id)) continue;
    const account = config.accounts[item.accountKey];
    const credential = account?.platform !== 'instagram' && account?.publisher.startsWith('direct')
      ? readCredentialImpl(item.accountKey, { allowLegacy: true }) : null;
    const hash = verifyPublication(item, account, credential, { repoRoot, mediaFallbackRoot, ignoreLegacyDmFolderOverride });
    item.approval = { version: 2, contentHash: item.contentHash, publicationHash: hash, approvedAt: now, note };
  }
  writeJsonAtomic(planFile, plan);
  fs.writeFileSync(planFile.replace(/\.json$/i, '.md'), renderPlanMarkdown(plan), 'utf8');
  return plan;
}

async function responseJson(response) {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); }
  catch { return { raw: text.slice(0, 500) }; }
}

function apiMessage(body) {
  return String(body?.error?.message || body?.message || body?.error_description || body?.error || body?.raw || '알 수 없는 오류').slice(0, 500);
}

async function fetchWithRetry(url, options = {}, { fetchImpl = fetch, attempts = 3 } = {}) {
  let last;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, options);
      if (!RETRYABLE.has(response.status) || attempt === attempts - 1) return response;
      last = new Error(`HTTP ${response.status}`);
    } catch (error) {
      last = error;
      if (attempt === attempts - 1) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 400 * (2 ** attempt)));
  }
  throw last;
}

async function checkConnection(accountKey, account, { fetchImpl = fetch, readCredentialImpl = readCredential } = {}) {
  if (account.publisher === 'manual-assisted') {
    return { state: 'manual-ready', detail: '공식 편집기 보조' };
  }
  if (account.publisher.startsWith('blocked')) {
    return { state: 'blocked', detail: account.connection };
  }
  const credential = readCredentialImpl(accountKey, { allowLegacy: true });
  if (!credential) return { state: 'needs-auth', detail: account.connection };

  const adapter = adapters[account.platform];
  return adapter ? adapter.check(account, credential, fetchImpl) : { state: 'credential-present', detail: '자격 있음' };
}

async function checkAllConnections(accountsFile = DEFAULT_ACCOUNTS, options = {}) {
  const config = loadAccounts(accountsFile);
  const results = [];
  for (const [accountKey, account] of Object.entries(config.accounts)) {
    try {
      results.push({ accountKey, platform: account.platform, handle: account.handle, ...(await checkConnection(accountKey, account, options)) });
    } catch (error) {
      results.push({ accountKey, platform: account.platform, handle: account.handle, state: 'error', detail: error.message });
    }
  }
  return results;
}

function openChrome(url) {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    const chrome = candidates.find((candidate) => fs.existsSync(candidate));
    if (!chrome) throw new Error('Google Chrome 실행 파일을 찾지 못했습니다.');
    spawn(chrome, [url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(command, [url], { detached: true, stdio: 'ignore' }).unref();
}

function loopbackServer({ state, onCode, successText }) {
  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => { resolveCode = resolve; rejectCode = reject; });
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname !== '/') { response.writeHead(404).end(); return; }
    const error = url.searchParams.get('error');
    const code = url.searchParams.get('code');
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    if (error) {
      response.end(`<h2 style="font-family:system-ui">인증이 취소됐습니다: ${error}</h2>`);
      server.close(); rejectCode(new Error(`인증 취소: ${error}`)); return;
    }
    if (!code || url.searchParams.get('state') !== state) {
      response.end('<h2 style="font-family:system-ui">인증 값이 서로 다릅니다.</h2>');
      server.close(); rejectCode(new Error('OAuth code/state 불일치')); return;
    }
    try {
      const value = await onCode(code);
      response.end(`<h2 style="font-family:system-ui">${successText || '연결을 저장했습니다. 이 창을 닫으셔도 됩니다.'}</h2>`);
      server.close(); resolveCode(value);
    } catch (err) {
      response.end('<h2 style="font-family:system-ui">연결을 저장하지 못했습니다. 작업 화면의 오류를 확인해 주세요.</h2>');
      server.close(); rejectCode(err);
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, result: codePromise }));
  });
}

async function authorizeYoutube(accountKey, accountsFile = DEFAULT_ACCOUNTS, {
  openBrowser = openChrome,
  fetchImpl = fetch,
  timeoutMs = 20 * 60 * 1000,
} = {}) {
  const config = loadAccounts(accountsFile);
  const account = config.accounts[accountKey];
  if (!account || account.platform !== 'youtube') throw new Error(`${accountKey}는 YouTube 계정이 아닙니다.`);
  const source = readCredential('lab-youtube', { allowLegacy: true });
  if (!source?.clientId || !source?.clientSecret) throw new Error('YouTube OAuth 클라이언트를 찾지 못했습니다.');
  const state = crypto.randomBytes(24).toString('hex');
  let redirectUri = '';
  const loopback = await loopbackServer({
    state,
    onCode: async (code) => {
      const response = await fetchWithRetry('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: source.clientId,
          client_secret: source.clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      }, { fetchImpl });
      const body = await responseJson(response);
      if (!response.ok || !body.refresh_token) throw new Error(`Google 토큰 교환 실패 ${response.status}: ${apiMessage(body)}`);
      const candidate = { clientId: source.clientId, clientSecret: source.clientSecret, refreshToken: body.refresh_token };
      const { channel } = await youtubeChannel(candidate, fetchImpl);
      if (!matchesYoutubeAccount(channel, account)) {
        throw new Error(`다른 YouTube 채널이 선택됐습니다: ${channel.snippet?.title || channel.id}`);
      }
      writeCredential(accountKey, { ...candidate, connectedAt: new Date().toISOString(), channelId: channel.id });
      return { accountKey, channelId: channel.id, title: channel.snippet?.title, handle: channel.snippet?.customUrl || null };
    },
  });
  redirectUri = `http://127.0.0.1:${loopback.port}`;
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: source.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube.force-ssl',
    access_type: 'offline',
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
    state,
  })}`;
  openBrowser(authUrl);
  let timeout;
  const timedOut = new Promise((_, reject) => {
    timeout = setTimeout(() => {
      loopback.server.close();
      reject(new Error('YouTube 연결이 제한 시간 안에 완료되지 않았습니다. 다시 연결해 주세요.'));
    }, timeoutMs);
  });
  try { return await Promise.race([loopback.result, timedOut]); }
  finally { clearTimeout(timeout); }
}

function credentialFields(platform) {
  return (adapters[platform]?.fields || []).map(field => [...field]);
}

async function openCredentialForm(accountKey, accountsFile = DEFAULT_ACCOUNTS, { openBrowser = openChrome } = {}) {
  const config = loadAccounts(accountsFile);
  const account = config.accounts[accountKey];
  if (!account) throw new Error(`알 수 없는 계정입니다: ${accountKey}`);
  const fields = credentialFields(account.platform);
  if (!fields.length) throw new Error(`${account.platform}은 이 연결 폼 대상이 아닙니다.`);

  let resolveResult;
  let rejectResult;
  const result = new Promise((resolve, reject) => { resolveResult = resolve; rejectResult = reject; });
  const server = http.createServer((request, response) => {
    if (request.method === 'GET') {
      const inputs = fields.map(([name, label, secret]) => `<label style="display:block;margin:16px 0 6px">${label}</label><input name="${name}" type="${secret ? 'password' : 'text'}" required style="width:100%;padding:12px;box-sizing:border-box">`).join('');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(`<meta charset="utf-8"><title>SYNK SNS 연결</title><body style="font:16px/1.55 system-ui;max-width:640px;margin:40px auto;padding:24px;background:#fbf7f0;color:#2b2320"><h1>${account.handle} 공식 연결</h1><p>값은 Windows 자격 증명 보관소에만 저장되고 터미널이나 저장소에 표시되지 않습니다.</p><form method="post">${inputs}<button style="margin-top:22px;padding:12px 20px">저장하고 닫기</button></form></body>`);
      return;
    }
    if (request.method !== 'POST') { response.writeHead(405).end(); return; }
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      try {
        const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        const value = {};
        fields.forEach(([name]) => { value[name] = form.get(name) || ''; });
        writeCredential(accountKey, { ...value, connectedAt: new Date().toISOString() });
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end('<h2 style="font-family:system-ui">연결 값을 안전하게 저장했습니다. 이 창을 닫으셔도 됩니다.</h2>');
        server.close(); resolveResult({ accountKey, stored: true });
      } catch (error) {
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('저장에 실패했습니다.');
        server.close(); rejectResult(error);
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  openBrowser(`http://127.0.0.1:${server.address().port}/`);
  const timeout = setTimeout(() => { server.close(); rejectResult(new Error('연결 폼이 20분 동안 완료되지 않았습니다.')); }, 20 * 60 * 1000);
  try { return await result; }
  finally { clearTimeout(timeout); }
}

async function publishItem(item, account, credential, options = {}) {
  const adapter = adapters[account.platform];
  if (!adapter) throw new Error(`${account.platform}은 직접 발행 어댑터가 없습니다.`);
  return adapter.publish(item, account, credential, options);
}

function resultFileFor(planFile) {
  return planFile.replace(/\.json$/i, '.결과.json');
}

// 같은 파일을 읽고 쓰는 짧은 구간을 프로세스끼리 하나씩만 지나게 하는 잠금. 주인 프로세스가 죽은 잠금은 치운다.
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
const readLock = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
function withFileLock(lock, fn, { waitMs = 30000, retryMs = 20, staleMs = 60000 } = {}) {
  const token = `pid=${process.pid} ${crypto.randomBytes(6).toString('hex')}`;
  const deadline = Date.now() + waitMs;
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  for (;;) {
    try { fs.writeFileSync(lock, token, { flag: 'wx' }); break; } catch (error) {
      if (!['EEXIST', 'EPERM', 'EBUSY'].includes(error.code)) throw error; // Windows는 지우는 중인 파일에 EPERM을 준다
    }
    const seen = readLock(lock);
    const pid = Number(/^pid=(\d+) /.exec(seen || '')?.[1] || 0);
    let age = 0;
    try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { /* 이미 풀림 */ }
    if (seen !== null && (pid ? !pidAlive(pid) : age > staleMs)) {
      // 옮긴 뒤 본 그 잠금이 맞을 때만 버린다(그사이 다른 쪽이 새로 쥔 것이면 되돌린다).
      const stale = `${lock}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.stale`;
      try {
        fs.renameSync(lock, stale);
        if (readLock(stale) !== seen) { try { fs.linkSync(stale, lock); } catch { /* 새 잠금이 생김 */ } }
        fs.rmSync(stale, { force: true });
      } catch { /* 다른 쪽이 먼저 치움 */ }
      continue;
    }
    if (Date.now() >= deadline) throw Object.assign(new Error(`다른 실행이 결과 파일을 쓰는 중입니다: ${lock}`), { code: 'LOCK_BUSY' });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, retryMs);
  }
  try { return fn(); } finally { if (readLock(lock) === token) fs.rmSync(lock, { force: true }); }
}

// 결과 파일은 언제나 <결과 파일>.lock 안에서 다시 읽고 고쳐 쓴다(다른 실행이 적은 항목을 지우지 않게).
function updateResultFile(resultFile, base, update) {
  return withFileLock(`${resultFile}.lock`, () => {
    const latest = fs.existsSync(resultFile) ? readJson(resultFile) : base;
    writeJsonAtomic(resultFile, update({ ...latest, items: { ...latest.items } }));
  });
}
function saveResultItem(resultFile, base, itemId, value) {
  updateResultFile(resultFile, base, (latest) => ({ ...latest, items: { ...latest.items, [itemId]: value } }));
}

// A browser publication is an explicit receipt, never an API-post claim.
function recordInstagramPublication(planFile,itemId,url,note,{accountsFile,repoRoot=REPO_ROOT,mediaFallbackRoot=MEDIA_FALLBACK_ROOT,ignoreLegacyDmFolderOverride=false}={}) {
  if (!String(note||'').trim()) throw new Error('게시 확인 근거가 필요합니다.');
  const plan=readJson(planFile),item=plan.items.find(x=>x.id===itemId);
  const config=loadAccounts(accountsFile||resolveRepoPath(plan.accountsFile,repoRoot));
  if(!item||item.platform!=='instagram'||!item.dm)throw new Error('DM 설정을 승인한 Instagram 항목이 필요합니다.');
  const approvedHash=verifyApproval(item,config.accounts[item.accountKey],null,{repoRoot,mediaFallbackRoot,ignoreLegacyDmFolderOverride});
  const canonical=instagramUrl(url),resultFile=resultFileFor(planFile);
  const result=fs.existsSync(resultFile)?readJson(resultFile):{schema:'synk-sns-publish-result/v1',plan:relativeFromRepo(planFile,repoRoot),items:{}};
  const previous=result.items[itemId];
  if(previous?.publicationHash&&previous.publicationHash!==approvedHash)throw new Error('이전 게시 결과와 현재 승인이 다릅니다.');
  if(previous?.url&&instagramUrl(previous.url)!==canonical)throw new Error('기록한 게시물 주소를 다른 게시물로 덮어쓸 수 없습니다.');
  if(previous?.state==='browser-published')return {resultFile,item:previous};
  const receipt={state:'browser-published',url:canonical,account:item.account,contentHash:item.contentHash,
    publicationHash:approvedHash,confirmedAt:new Date().toISOString(),note:String(note).trim()};
  saveResultItem(resultFile,result,itemId,receipt);return {resultFile,item:receipt};
}

function dmPublicationHandoff(planFile,itemId,{accountsFile,repoRoot=REPO_ROOT,mediaFallbackRoot=MEDIA_FALLBACK_ROOT,ignoreLegacyDmFolderOverride=false}={}) {
  const plan=readJson(planFile),item=plan.items.find(x=>x.id===itemId);
  const config=loadAccounts(accountsFile||resolveRepoPath(plan.accountsFile,repoRoot));
  if(!item||item.platform!=='instagram'||!item.dm)throw new Error('승인된 Instagram DM 항목이 필요합니다.');
  const publicationHash=verifyApproval(item,config.accounts[item.accountKey],null,{repoRoot,mediaFallbackRoot,ignoreLegacyDmFolderOverride});
  const receipt=readJson(resultFileFor(planFile)).items?.[itemId];
  if(!receipt||receipt.state!=='browser-published'||receipt.publicationHash!==publicationHash||receipt.contentHash!==item.contentHash||receipt.account!==item.account)
    throw new Error('현재 승인과 일치하는 게시 확인 기록이 필요합니다.');
  const dm=normalizeDm(item.dm),post_url=instagramUrl(receipt.url);
  const campaign_id=dm.campaign_id||'pub-'+sha256(stableJson({folder:item.folder,item:item.id,dm,post_url})).slice(0,40);
  return {schema_version:1,publication_hash:publicationHash,account_handle:item.account,post_url,campaign:{...dm,campaign_id},receipt_at:receipt.confirmedAt};
}

async function publishPlan(planFile, ids, { accountsFile, fetchImpl = fetch, readCredentialImpl = readCredential, force = false } = {}) {
  const plan = readJson(planFile);
  const config = loadAccounts(accountsFile || resolveRepoPath(plan.accountsFile));
  const selected = new Set(ids && ids.length ? ids : plan.items.map((item) => item.id));
  const resultFile = resultFileFor(planFile);
  const result = fs.existsSync(resultFile) ? readJson(resultFile) : { schema: 'synk-sns-publish-result/v1', plan: relativeFromRepo(planFile), items: {} };

  for (const item of plan.items) {
    if (!selected.has(item.id)) continue;
    const account = config.accounts[item.accountKey];
    if (!account) throw new Error(`${item.accountKey} 계정 설정이 없습니다.`);
    const previous = result.items[item.id];
    // A changed plan/hash or force must not create another video after a partial
    // success. An interrupted attempt without an ID is also not safe to repeat.
    if (previous && ['partial', 'publishing'].includes(previous.state)) {
      throw new Error(`${item.id}는 ${previous.state} 상태입니다${previous.id ? ` (기존 영상 ${previous.id})` : ''}. 원격 결과를 확인하기 전 재발행하지 않습니다.${previous.state === 'partial' && previous.id ? ' 빠진 자막·재생목록은 node tools/유튜브이어올리기.cjs로 채웁니다.' : ''}`);
    }
    const credential = account.publisher.startsWith('direct')
      ? readCredentialImpl(item.accountKey, { allowLegacy: true }) : null;
    const approvedHash = verifyApproval(item, account, credential);
    if (account.publisher === 'manual-assisted') {
      result.items[item.id] = { state: 'manual-required', at: new Date().toISOString(), contentHash: item.contentHash, publicationHash: approvedHash };
      saveResultItem(resultFile, result, item.id, result.items[item.id]);
      continue;
    }
    if (!force && previous?.contentHash === item.contentHash && ['published', 'scheduled', 'processing', 'private', 'unlisted', 'public'].includes(previous.state)) {
      continue;
    }
    if (!credential) throw new Error(`${item.id} 공식 계정 연결이 없습니다.`);
    const save = () => saveResultItem(resultFile, result, item.id, result.items[item.id]);
    const attempt = { contentHash: item.contentHash, publicationHash: approvedHash, startedAt: new Date().toISOString() };
    result.items[item.id] = { ...attempt, state: 'publishing' };
    save();
    try {
      const published = await publishItem(item, account, credential, {
        fetchImpl,
        onProgress: (progress) => {
          result.items[item.id] = { ...attempt, ...progress, updatedAt: new Date().toISOString() };
          save();
        },
      });
      result.items[item.id] = { ...attempt, ...published, finishedAt: new Date().toISOString() };
    } catch (error) {
      const partial = error.partialResult || (result.items[item.id]?.state === 'partial' ? result.items[item.id] : null);
      result.items[item.id] = { ...attempt, ...partial, state: partial ? 'partial' : 'failed', failedAt: new Date().toISOString(), error: error.message };
      save();
      throw error;
    }
    save();
  }
  return { resultFile, result };
}

// 비공개로 올려 검수한 YouTube 항목을 공개로 바꾼다(재생목록이 있으면 재생목록도). 영상·재생목록의 다른 설정은 읽은 값 그대로 두고
// 공개 여부만 바꾸며, 근거(유호님 승인)를 결과 파일에 남긴다.
// publishAt을 주면 영상은 그 시각에 YouTube가 공개하도록 예약하고(비공개 + publishAt — 한 번도 공개한 적 없는 영상만) 재생목록은 지금 공개한다.
// syntheticMedia는 YouTube의 '변경되거나 합성된 콘텐츠' 표시(status.containsSyntheticMedia)를 켠다. AI로 만든 음악이 중심인 영상은
// YouTube 규정상 표시 대상이다(2026-10-08 유호님 「켜기」). 주지 않으면 영상에 있던 값을 그대로 둔다.
// 2026-10-08 새벽 구글 인증이 같은 토큰에 무작위로 401을 돌려줬다. 여기 요청은 다시 보내도 같은 값을 쓰므로 YouTube API의 401은 잠시 뒤 다시 묻는다.
async function youtubeMakePublic(planFile, itemId, note, {
  accountsFile, fetchImpl = fetch, readCredentialImpl = readCredential, publishAt = null, syntheticMedia = false,
  now = () => new Date(), retry401 = { retries: 5, delayMs: 2000 }, videoPoll, captionPoll,
} = {}) {
  if (!String(note || '').trim()) throw new Error('공개 전환에는 --근거(유호님 승인)가 필요합니다.');
  let scheduleAt = null;
  if (publishAt) {
    const text = String(publishAt).trim();
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) throw new Error(`예약 시각에 시간대를 붙여 주세요(예: 2026-10-09T08:00:00+09:00): ${publishAt}`);
    const when = new Date(text);
    if (Number.isNaN(when.getTime())) throw new Error(`예약 시각을 읽지 못했습니다: ${publishAt}`);
    if (when.getTime() <= now().getTime() + 5 * 60 * 1000) throw new Error(`예약 시각이 지났거나 5분 안입니다: ${publishAt} — 바로 공개하려면 --시각 없이 실행하세요.`);
    scheduleAt = when.toISOString();
  }
  const plan = readJson(planFile);
  const config = loadAccounts(accountsFile || resolveRepoPath(plan.accountsFile));
  const item = plan.items.find((candidate) => candidate.id === itemId);
  if (!item || item.platform !== 'youtube') throw new Error(`계획에 YouTube 항목 ${itemId}가 없습니다.`);
  const account = config.accounts[item.accountKey];
  if (!account) throw new Error(`${item.accountKey} 계정 설정이 없습니다.`);
  if (item.draft === true) throw new Error(`${itemId}: 초안 묶음(draft: true)은 공개하거나 예약하지 않습니다.`);
  const resultFile = resultFileFor(planFile);
  const result = fs.existsSync(resultFile) ? readJson(resultFile) : null;
  const done = result?.items?.[itemId];
  if (!done?.id || !['private', 'unlisted', 'public', 'scheduled'].includes(done.state)) {
    throw new Error(`${itemId}는 올린 영상이 없거나 상태가 ${done?.state || '없음'}입니다.`);
  }
  const retrying = retryYoutube401(fetchImpl, retry401);
  const credential = readCredentialImpl(item.accountKey, { allowLegacy: true });
  const { token, channel } = await youtubeChannel(credential, retrying);
  if (!matchesYoutubeAccount(channel, account)) throw new Error(`${itemId}: YouTube 인증 채널이 다릅니다.`);
  // 긴 대기 중 갱신된 토큰을 쓰도록 보낼 때마다 다시 만든다.
  const auth = () => ({ authorization: `Bearer ${token.accessToken}` });
  const get = async (url, what) => {
    const response = await fetchWithRetry(url, { headers: auth() }, { fetchImpl: retrying });
    const body = await responseJson(response);
    if (!response.ok) throw new Error(`YouTube ${what} 조회 실패 ${response.status}: ${apiMessage(body)}`);
    const found = body.items?.[0];
    if (!found) throw new Error(`YouTube ${what}을(를) 찾지 못했습니다.`);
    return found;
  };
  const put = async (url, payload, what) => {
    const response = await fetchWithRetry(url, { method: 'PUT', headers: { ...auth(), 'content-type': 'application/json; charset=UTF-8' }, body: JSON.stringify(payload) }, { fetchImpl: retrying });
    const body = await responseJson(response);
    if (!response.ok) throw new Error(`YouTube ${what} 실패 ${response.status}: ${apiMessage(body)}`);
    return body;
  };
  const video = await get(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(done.id)}`, '영상');
  const s = video.status || {};
  // part=status를 PUT하면 빠진 값은 지워지므로 읽은 값을 그대로 다시 싣는다. 예약 없이 공개하면 publishAt이 빠져 예약도 풀린다.
  const status = { privacyStatus: scheduleAt ? 'private' : 'public', ...(scheduleAt ? { publishAt: scheduleAt } : {}), selfDeclaredMadeForKids: s.selfDeclaredMadeForKids ?? Boolean(account.madeForKids) };
  for (const key of ['embeddable', 'license', 'publicStatsViewable', 'containsSyntheticMedia']) if (s[key] !== undefined) status[key] = s[key];
  if (syntheticMedia) status.containsSyntheticMedia = true;
  let { containsSyntheticMedia } = status;
  const syntheticChanged = status.containsSyntheticMedia !== s.containsSyntheticMedia;
  // 다국어 항목은 youtubeFinalizeStatus가 같은 규칙(ALREADY_PUBLISHED)으로 막는다.
  if (scheduleAt && s.privacyStatus !== 'private' && !youtubeAdapter.hasLocalizations(item)) throw new Error(`${itemId}: 영상이 이미 ${s.privacyStatus} 상태라 예약할 수 없습니다(예약은 한 번도 공개하지 않은 비공개 영상만).`);
  if (youtubeAdapter.hasLocalizations(item)) {
    // 다국어 항목은 영상 처리와 필수 자막 serving을 확인한 뒤에만 바꾼다.
    const finalized = await youtubeAdapter.youtubeFinalizeStatus(done.id, { ...item, publish: { visibility: 'public', publishAt: scheduleAt } }, account, token, retrying, {
      now, videoPoll, captionPoll, syntheticMedia, refreshToken: youtubeAdapter.youtubeTokenRefresher(credential, retrying),
      expectedCaptionIds: Object.fromEntries((done.captions || []).filter((c) => c.id).map((c) => [youtubeAdapter.normLang(c.language), c.id])),
    });
    // 기다리는 동안 원격에서 바뀌었을 수 있으니 전환할 때 읽은 값을 적는다.
    containsSyntheticMedia = finalized.containsSyntheticMedia;
  } else if (scheduleAt) {
    if (Date.parse(s.publishAt || '') !== Date.parse(scheduleAt) || syntheticChanged) {
      await put('https://www.googleapis.com/youtube/v3/videos?part=status', { id: done.id, status }, '영상 공개 예약');
    }
  } else if (s.privacyStatus !== 'public' || syntheticChanged) {
    await put('https://www.googleapis.com/youtube/v3/videos?part=status', { id: done.id, status }, '영상 공개 전환');
  }
  let playlist = done.playlist || null;
  if (playlist?.id) {
    const found = await get(`https://www.googleapis.com/youtube/v3/playlists?part=snippet,status&id=${encodeURIComponent(playlist.id)}`, '재생목록');
    if (found.status?.privacyStatus !== 'public') {
      const snippet = { title: found.snippet.title, description: found.snippet.description || '', ...(found.snippet.defaultLanguage ? { defaultLanguage: found.snippet.defaultLanguage } : {}) };
      await put('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status', { id: found.id, snippet, status: { privacyStatus: 'public' } }, '재생목록 공개 전환');
    }
    playlist = { ...playlist, visibility: 'public' };
  }
  const at = now().toISOString();
  // 예약해 둔 항목을 나중에 다시 --공개하면 처음 승인 근거는 publicNote에 그대로 두고 이번 근거를 publicConfirmNote에 남긴다.
  const confirmingSchedule = !scheduleAt && done.state === 'scheduled' && done.publicNote;
  result.items[itemId] = {
    ...done,
    state: scheduleAt ? 'scheduled' : 'public',
    ...(scheduleAt ? { publishAt: scheduleAt, scheduledAt: at } : { publicAt: at }),
    ...(confirmingSchedule ? { publicConfirmNote: note } : { publicNote: note }),
    ...(containsSyntheticMedia !== undefined ? { containsSyntheticMedia } : {}),
    ...(playlist ? { playlist } : {}),
  };
  saveResultItem(resultFile, result, itemId, result.items[itemId]);
  return { resultFile, item: result.items[itemId] };
}

function setClipboard(text) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', '$input | Set-Clipboard'], {
    input: text,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error(`클립보드 복사 실패: ${String(result.stderr || '').trim()}`);
}

function openManualItem(planFile, itemId, accountsFile) {
  const plan = readJson(planFile);
  const config = loadAccounts(accountsFile || resolveRepoPath(plan.accountsFile));
  const item = plan.items.find((candidate) => candidate.id === itemId);
  if (!item) throw new Error(`계획에 ${itemId}가 없습니다.`);
  const account = config.accounts[item.accountKey];
  if (!account?.editorUrl) throw new Error(`${itemId}에 공식 편집기 URL이 없습니다.`);
  verifyApproval(item, account, null);
  setClipboard(item.text);
  openChrome(account.editorUrl);
  const folder = resolveRepoPath(item.folder);
  spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore' }).unref();
  return { itemId, clipboard: '본문', editorUrl: account.editorUrl, folder };
}

const youtubeAdapter = require('./sns-adapters/youtube.cjs')({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath: (relative) => resolveMediaPath(relative), responseJson });
const { googleAccessToken, youtubeChannel, matchesYoutubeAccount, youtubeAddToPlaylist, retryYoutube401, subtitleLanguage, youtubeSetThumbnail, youtubeUploadCaption, youtubeUpload,
  parseSubtitleLanguage, hasForceSslScope, hasLocalizations, requiredCaptionLanguages, approvedSha256, youtubeUpdateLocalizations, youtubeTokenRefresher, normLang, youtubeUpdateCaption, youtubeEnsureCaption, youtubeFinalizeStatus, FORCE_SSL_SCOPE } = youtubeAdapter;
const telegramAdapter = require('./sns-adapters/telegram.cjs')({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath: (relative) => resolveMediaPath(relative), responseJson });
const { splitText, telegramPublish } = telegramAdapter;
const pinterestAdapter = require('./sns-adapters/pinterest.cjs')({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath: (relative) => resolveMediaPath(relative), responseJson });
const { pinterestPublish } = pinterestAdapter;
const metaAdapter = require('./sns-adapters/meta.cjs')({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath: (relative) => resolveMediaPath(relative), responseJson });
const { facebookPublish } = metaAdapter;
const threadsAdapter = require('./sns-adapters/threads.cjs')({ apiMessage, fetchWithRetry, responseJson });
const { threadsPublish } = threadsAdapter;
const linkedinAdapter = require('./sns-adapters/linkedin.cjs')({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath: (relative) => resolveMediaPath(relative), responseJson });
const { linkedinPublish } = linkedinAdapter;
const tiktokAdapter = require('./sns-adapters/tiktok.cjs')({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath: (relative) => resolveMediaPath(relative), responseJson });
const { tiktokPublish } = tiktokAdapter;
const adapters = Object.freeze({ youtube: youtubeAdapter, telegram: telegramAdapter, pinterest: pinterestAdapter, facebook: metaAdapter.facebook, instagram: metaAdapter.instagram, threads: threadsAdapter, linkedin: linkedinAdapter, tiktok: tiktokAdapter });

module.exports = {
  CODE_ROOT,
  REPO_ROOT,
  MEDIA_FALLBACK_ROOT,
  locateRepoFile,
  locateDependencyFile,
  resolveMediaPath,
  isMediaRole,
  MEDIA_ROLES,
  DEFAULT_ACCOUNTS,
  readJson,
  writeJsonAtomic,
  sha256File,
  loadAccounts,
  scanPackages,
  packageFromFolder,
  validateItem,
  buildPlan,
  renderPlanMarkdown,
  approvePlan,
  verifyDependencies,
  LEGACY_DM_FOLDER_OVERRIDE_ROLE,
  publicationHash,
  verifyApproval,
  hasCredential,
  readCredential,
  writeCredential,
  deleteCredential,
  migrateLegacyYoutubeLab,
  googleAccessToken,
  youtubeChannel,
  matchesYoutubeAccount,
  fetchWithRetry,
  retryYoutube401,
  responseJson,
  apiMessage,
  subtitleLanguage,
  parseSubtitleLanguage,
  hasForceSslScope,
  hasLocalizations,
  requiredCaptionLanguages,
  approvedSha256,
  saveResultItem,
  youtubeUpdateLocalizations,
  youtubeTokenRefresher,
  normLang,
  youtubeUpdateCaption,
  youtubeEnsureCaption,
  youtubeFinalizeStatus,
  FORCE_SSL_SCOPE,
  chapterErrors,
  youtubeSetThumbnail,
  youtubeUploadCaption,
  checkConnection,
  checkAllConnections,
  authorizeYoutube,
  openCredentialForm,
  splitText,
  youtubeAddToPlaylist,
  youtubeUpload,
  youtubeMakePublic,
  telegramPublish,
  pinterestPublish,
  facebookPublish,
  threadsPublish,
  linkedinPublish,
  tiktokPublish,
  publishItem,
  publishPlan,
  resultFileFor,
  recordInstagramPublication,
  dmPublicationHandoff,
  openManualItem,
};
