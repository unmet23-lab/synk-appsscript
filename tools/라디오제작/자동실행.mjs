#!/usr/bin/env node
// SYNK 브리핑 라디오 무인 자동 제작(설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md v4).
//   node tools/라디오제작/자동실행.mjs [--날짜 YYYY-MM-DD] [--회차 <폴더>] [--소재폴더 <dir>] [--회차뿌리 <dir>]
//        [--업로드생략] [--알림생략] [--쇼츠제외] [--썸네일AB안함] [--다시] [--미리보기] [--예비보강끔]
// --예비보강끔: 합본이 needs_reserve여도 28분 이상이면 예비 5부를 억지로 붙이지 않고 4부 밀도 그대로 잇는다(28분 미만은 예비 보강 없이 분량 보류 · 종료 2).
// 수집 서버가 내려 준 <공용 작업본>/.tmp/라디오소재/<YYYY-MM-DD>/의 카드를 읽어
// 브리프 → 노트북 → 합본(35분 미만이면 예비 5부 한 번 보강) → 자막 · 발행정보(--자동번역) → 자료받기 → 큐시트 → 매니페스트 → 렌더
// → 1280×720 썸네일 → 패키지(공개 묶음이 막히면 --초안 비공개 묶음) → @synkbrief 유튜브 비공개 업로드 → 무음 텔레그램 보고까지 한 번에 돈다.
// 렌더된 9:16 쇼츠(최대 3편)가 있으면 본편을 먼저 올려 영상 ID를 받고, 그 ID로 쇼츠 설명에 본편 시각 링크를 심어 쇼츠를 하나씩 비공개로 올린다.
// 유튜브 하루 할당량에 닿으면 올린 것은 그대로 두고(종료 0), 다음 실행이 제작 단계를 건너뛰고 남은 쇼츠만 잇는다.
// 업로드는 sns-발행.js의 기본 비공개 경로(--준비 · --승인 · --발행)만 쓰고 --공개는 부르지 않는다(초기 5편 자동 더빙 수동 검토).
// 각 단계는 index.mjs의 재개 규칙을 따르므로, 중간에 멈춘 회차는 같은 명령을 다시 돌리면 이어 간다.
// 종료 코드: 0 완료 · 카드 없음 · 이미 올림 · 다른 실행 중, 2 사람 확인 보류(브리프 · 분량), 1 오류.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson, writeJsonAtomic, withFileLock } from './lib/공용.mjs';
import { maskSecrets } from './lib/허깅페이스연동.mjs';
import { chaptersDurationSec } from './lib/자막.mjs';
import { checkToolVersion } from './lib/도구판.mjs';
import { FEEDBACK_FILE, loadLatestBoredomFeedback } from './lib/지루함지도.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

/**
 * 저장소 밖 회차를 올릴 때 쓰는 스테이징 폴더. 회차 폴더 전체 경로의 지문을 붙여, 이름이 같은 다른 회차
 * (D:\A\2026-12-06과 E:\B\2026-12-06)가 한 폴더를 나눠 쓰다 남의 영상 ID를 되살리지 않게 한다.
 */
export function stageRootOf(date, episodeDir, repoRoot = REPO_ROOT) {
  const hash = crypto.createHash('sha256').update(path.resolve(episodeDir).toLowerCase()).digest('hex').slice(0, 8);
  return path.join(repoRoot, '.tmp', '라디오발행', `${date}-${path.basename(episodeDir)}-${hash}`);
}
export const INDEX_SCRIPT = 'tools/라디오제작/index.mjs';
export const PUBLISH_SCRIPT = 'tools/sns-발행.js';
export const TELEGRAM_SCRIPT = 'tools/lib/텔레그램보내기.js';
export const APPROVAL_NOTE = 'SYNK 브리핑 라디오 자동 비공개 검수 업로드';
const STEP_TIMEOUT_MS = 2 * 60 * 60 * 1000;
/** --예비보강끔일 때 예비 5부 없이 그대로 잇는 최소 분량(28분). */
export const DENSITY_MIN_MIN = 28;
export const DENSITY_MIN_SEC = DENSITY_MIN_MIN * 60;
/** 기본 분량 하한(35분, lib/합본.mjs DURATION_LIMITS.minSec와 같다). */
export const DEFAULT_MIN_MIN = 35;
/** 합본 단계 인자. --예비보강끔이면 index.mjs 합본이 28분부터 바로 통과(exit 0 · episode_full.wav · chapters.json)하도록 --최소분 28을 넘긴다. */
export const assembleArgs = (episodeDir, noReservePad = false) => (noReservePad === true ? ['합본', episodeDir, '--최소분', String(DENSITY_MIN_MIN)] : ['합본', episodeDir]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DRAFT_HINT_RE = /PUBLISH_BLOCKED|공개 묶음을 만들 수 없|공개 묶음을 만들지 않|비공개 초안|--초안/;
const UPLOADED_STATES = new Set(['published', 'private', 'unlisted', 'public', 'scheduled', 'processing']);

/** 한국 시각 오늘(YYYY-MM-DD). */
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
/** 로그 · 알림에 싣기 전 비밀값 꼴을 가린다(허깅페이스 · 일레븐랩스 · Bearer + 텔레그램 봇 토큰 · 구글 토큰). */
export const maskAll = (text) => maskSecrets(String(text ?? ''))
  .replace(/\d{6,12}:[A-Za-z0-9_-]{30,}/g, '***:***')
  .replace(/ya29\.[A-Za-z0-9._-]+/g, 'ya29.***')
  .replace(/AIza[A-Za-z0-9_-]{20,}/g, 'AIza***')
  .replace(/(1\/\/0[A-Za-z0-9_-]{20,})/g, '1//***');
const tail = (text, n = 1200) => maskAll(String(text ?? '').trim()).slice(-n);

/** 소재 · 회차 · 상태 폴더를 정한다. 운영 사본에서 돌아도 공용 작업본의 .tmp/라디오소재를 읽는다. */
export function resolveRadioAutoPaths({ env = process.env, repoRoot = REPO_ROOT, cardsRoot, episodesRoot, stateDir, existsSync = fs.existsSync } = {}) {
  const homeRepo = path.join(os.homedir(), 'Documents', 'SYNK-appsscript');
  const commonRepo = path.resolve(env.SYNK_COMMON_REPO || (existsSync(homeRepo) ? homeRepo : repoRoot));
  return {
    commonRepo,
    cardsRoot: path.resolve(cardsRoot || env.SYNK_RADIO_ROOT || path.join(commonRepo, '.tmp', '라디오소재')),
    episodesRoot: path.resolve(episodesRoot || env.SYNK_RADIO_EPISODES_DIR
      || (existsSync('D:/SYNK_tools') ? 'D:/SYNK_tools/synkbrief-radio-episodes' : path.join(commonRepo, '.tmp', '라디오회차'))),
    stateDir: path.resolve(stateDir || env.SYNK_RADIO_AUTO_STATE_DIR
      || path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'ops', 'logs')),
  };
}

/**
 * 오늘(포함) 이전의 날짜 폴더 중 카드가 있는 가장 최신 폴더부터 최대 lookbackDays개를 최신순으로 읽는다.
 * 폴더마다 .json이 있으면 .json만, 없으면 .md를 이름순으로 모은다. maxAgeDays보다 오래된 폴더는 쓰지 않는다(묵은 소식 방지).
 */
export function discoverLatestCards({ cardsRoot, today = kstToday(), lookbackDays = 3, maxAgeDays = 14 } = {}) {
  const empty = { cards: [], latestDate: null, datesUsed: [] };
  if (!cardsRoot || !fs.existsSync(cardsRoot)) return empty;
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - maxAgeDays * 86400000).toISOString().slice(0, 10);
  const dates = fs.readdirSync(cardsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && DATE_RE.test(d.name) && d.name <= today && d.name >= oldest)
    .map((d) => d.name).sort().reverse();
  const cards = [], datesUsed = [];
  for (const date of dates) {
    if (datesUsed.length >= lookbackDays) break;
    const folder = path.join(cardsRoot, date);
    const files = fs.readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort();
    const json = files.filter((f) => /\.json$/i.test(f));
    const picked = json.length ? json : files.filter((f) => /\.md$/i.test(f));
    if (!picked.length) continue;
    datesUsed.push(date);
    cards.push(...picked.map((f) => path.join(folder, f)));
  }
  return { cards, latestDate: datesUsed[0] || null, datesUsed };
}

/** 두 경로가 같은 폴더인가. 실제 경로(realpath)를 먼저 보고, 없으면 path.resolve. Windows는 대소문자를 무시한다. */
export function sameDir(a, b) {
  const norm = (p) => {
    let r;
    try { r = fs.realpathSync(p); } catch { r = path.resolve(p); }
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  return norm(a) === norm(b);
}

/** promise가 ms 안에 끝나지 않으면 거절한다. 타이머는 프로세스를 붙잡지 않고(unref) 끝나면 치운다. */
export async function withTimeout(promise, ms, label = '작업') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}이(가) ${ms}ms 안에 끝나지 않았습니다`)), ms);
    timer.unref?.();
  });
  try { return await Promise.race([Promise.resolve(promise), timeout]); } finally { clearTimeout(timer); }
}

/**
 * thumb_ab_manifest.json이 읽히고, 시안이 하나 이상 있으며, 모든 시안 파일과 비교 시트가 실제로 있을 때만 true.
 * render_thumb.mjs가 쓰는 꼴(items[].file · sheet.file)과 단순 꼴(variants[].file · sheet 문자열)을 모두 받는다.
 */
export function hasCompleteThumbAb(thumbAbDir) {
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(thumbAbDir, 'thumb_ab_manifest.json'), 'utf8')); } catch { return false; }
  const variants = Array.isArray(m?.variants) ? m.variants : Array.isArray(m?.items) ? m.items : null;
  if (!variants || variants.length === 0) return false;
  const sheet = typeof m.sheet === 'string' ? m.sheet : (m.sheet?.file || 'thumb_ab_sheet.jpg');
  const files = [...variants.map((v) => v?.file), sheet];
  return files.every((f) => typeof f === 'string' && f && fs.existsSync(path.join(thumbAbDir, path.basename(f))));
}

/** 브리프 --피드백 처리 자체의 오류(경로 · 검증 · 파일 읽기)만 잡는다. 진행 로그에 --피드백이 우연히 찍힌 다른 실패는 다시 돌지 않는다. */
export const FEEDBACK_ERR_RE = /(?:--피드백\s*(?:경로|자리|JSON|검증|파일|오류|실패|읽지|없습니다|형식)|next_brief_feedback\.json)/i;

/**
 * 이번 회차보다 엄격히 이전 날짜 폴더 중 가장 최신의 유효한 next_brief_feedback.json 경로(없으면 null).
 * 깨졌거나 스키마가 다른 파일은 건너뛰고 그 앞 날짜를 계속 찾는다. 이번 회차 폴더 자체는 제외한다(Windows는 대소문자 무시).
 * maxAgeDays보다 오래된 폴더는 쓰지 않는다(묵은 되먹임을 끝없이 다시 쓰지 않게, discoverLatestCards와 같은 규칙).
 */
export function findLatestPreviousFeedback({ episodesRoot, currentDate, currentEpisodeDir = null, maxAgeDays = 14 } = {}) {
  if (!episodesRoot || !fs.existsSync(episodesRoot)) return null;
  let entries;
  try { entries = fs.readdirSync(episodesRoot, { withFileTypes: true }); } catch { return null; }
  const base = Date.parse(`${currentDate}T00:00:00Z`);
  const oldest = Number.isFinite(base) && Number.isFinite(maxAgeDays) ? new Date(base - maxAgeDays * 86400000).toISOString().slice(0, 10) : '';
  const dates = entries.filter((d) => d.isDirectory() && DATE_RE.test(d.name) && d.name < currentDate && d.name >= oldest).map((d) => d.name).sort().reverse();
  for (const name of dates) {
    const folder = path.join(episodesRoot, name);
    if (currentEpisodeDir && sameDir(folder, currentEpisodeDir)) continue;
    const candidate = path.join(folder, FEEDBACK_FILE);
    if (!fs.existsSync(candidate)) continue;
    let feedback = null;
    try { feedback = loadLatestBoredomFeedback(candidate, { strict: false }); } catch { feedback = null; }
    if (feedback) return candidate;
  }
  return null;
}

export const MAIN_PACKAGE_ID = '01-synkbrief-youtube';
export const SHORT_PACKAGE_RE = /^\d{2}-synkbrief-youtube-hl\d+$/;
const MAX_SHORTS = 3;
/** 실제 유튜브 할당량 오류만(「quota」라는 낱말이 든 다른 오류를 할당량 이월로 착각하지 않는다). */
export const QUOTA_RE = /quotaExceeded|dailyLimitExceeded|uploadLimitExceeded|exceeded your.*quota|할당량.*초과|하루.*한도/i;
const readResult = (episodeDir) => { try { return readJson(path.join(episodeDir, '발행', 'publish-plan.결과.json'), null); } catch { return null; } };
/** 결과 항목 하나가 올라간 영상인가(영상 ID가 남은 partial도 올라간 것으로 본다). 아니면 null. */
function uploadedEntry(key, item) {
  const videoId = item?.videoId || item?.id;
  if (!videoId || !/youtube/i.test(`${key} ${item.url || ''} ${item.platform || ''}`)) return null;
  if (!(UPLOADED_STATES.has(item.state) || item.finalized === true || item.state === 'partial')) return null;
  return { videoId, url: item.url || `https://www.youtube.com/watch?v=${videoId}`, studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
    status: item.state || (item.finalized ? 'published' : null), publishedAt: item.finishedAt || item.publishedAt || item.updatedAt || null };
}

/** 이미 유튜브에 올라간 본편(publish-plan.결과.json). 영상 ID가 남은 partial도 올라간 것으로 본다(중복 업로드 방지). 쇼츠 항목은 본편으로 치지 않는다. */
export function findUploadedVideo(episodeDir) {
  const result = readResult(episodeDir);
  for (const [key, item] of Object.entries(result?.items || {})) {
    if (SHORT_PACKAGE_RE.test(key)) continue;
    const hit = uploadedEntry(key, item);
    if (hit) return hit;
  }
  return null;
}

/**
 * 본편과 쇼츠 각각의 업로드 상태. shorts는 영상 ID가 있는 모든 쇼츠(state 보존), completedShorts는 마무리까지 끝난 쇼츠,
 * partialShorts는 영상은 올라갔지만 자막 등 남은 항목이 있는 쇼츠(다시 올리지 않고 유튜브이어올리기.cjs로 잇는다).
 * @returns {{ main: object|null, shorts: object[], completedShorts: object[], partialShorts: object[] }}
 */
export function findUploadedItems(episodeDir) {
  const result = readResult(episodeDir);
  const shorts = Object.entries(result?.items || {}).filter(([key]) => SHORT_PACKAGE_RE.test(key))
    .map(([key, item]) => { const hit = uploadedEntry(key, item); return hit ? { id: key, ...hit, state: item.state ?? null } : null; }).filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
  return { main: findUploadedVideo(episodeDir), shorts, completedShorts: shorts.filter((x) => x.state !== 'partial'), partialShorts: shorts.filter((x) => x.state === 'partial') };
}

/** 결과 항목이 얼마나 진행됐는가(영상 ID · 마무리 상태). 더 진행된 기록만 덮어쓴다. */
const progressRank = (item) => (item?.videoId || item?.id ? 4 : 0) + (UPLOADED_STATES.has(item?.state) || item?.finalized === true ? 2 : item?.state === 'partial' ? 1 : 0);
/**
 * 저장소 밖 회차의 스테이징 폴더에 남은 publish-plan.결과.json(강제 종료 · 되돌려 적기 전 충돌)을 회차 결과로 합친다.
 * 회차 결과에 없는 항목과 더 진행된 항목만 가져오고, 회차에 남은 영상 ID는 절대 지우지 않는다. 합친 항목 이름을 돌려준다.
 */
export function recoverStagedPlanResult(publishRoot, episodeDir) {
  const bundleSrc = path.join(episodeDir, '발행');
  const staged = path.join(publishRoot, 'publish-plan.결과.json');
  if (path.resolve(publishRoot) === path.resolve(bundleSrc) || !fs.existsSync(staged)) return [];
  let from;
  try { from = readJson(staged, null); } catch { return []; }
  if (!from?.items || typeof from.items !== 'object') return [];
  const target = path.join(bundleSrc, 'publish-plan.결과.json');
  let into = null;
  try { into = readJson(target, null); } catch { into = null; }
  const merged = { ...from, ...(into || {}), items: { ...(into?.items || {}) } };
  const taken = [];
  for (const [key, item] of Object.entries(from.items)) {
    const have = merged.items[key];
    if (!have || progressRank(item) > progressRank(have)) {
      const keepId = have && (have.videoId || have.id) && !(item?.videoId || item?.id) ? { id: have.id, videoId: have.videoId } : {};
      merged.items[key] = { ...item, ...Object.fromEntries(Object.entries(keepId).filter(([, v]) => v)) };
      taken.push(key);
    }
  }
  if (!taken.length) return [];
  fs.mkdirSync(bundleSrc, { recursive: true });
  writeJsonAtomic(target, merged);
  return taken;
}

/** 렌더된 쇼츠(shorts/shorts.json + shorts/hl_N.mp4)의 묶음 이름(최대 3편). */
export function renderedShortPackages(episodeDir) {
  let list;
  try { list = readJson(path.join(episodeDir, 'shorts', 'shorts.json'), []); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.map((s) => String(s?.id ?? '')).filter((id) => /^hl_\d+$/.test(id) && fs.existsSync(path.join(episodeDir, 'shorts', `${id}.mp4`)))
    .slice(0, MAX_SHORTS).map((id) => { const n = Number(id.slice(3)); return `${String(n + 1).padStart(2, '0')}-synkbrief-youtube-hl${n}`; });
}
/** 렌더됐는데 아직 올리지 않은 쇼츠 묶음 이름. */
export function pendingShortPackages(episodeDir) {
  const up = new Set(findUploadedItems(episodeDir).shorts.map((x) => x.id));
  return renderedShortPackages(episodeDir).filter((id) => !up.has(id));
}

const minutesText = (sec) => (Number.isFinite(sec) && sec > 0 ? `${Math.floor(sec / 60)}분 ${String(Math.round(sec % 60)).padStart(2, '0')}초` : null);
const koreanDate = (d) => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${Number(m[2])}월 ${Number(m[3])}일` : String(d || ''); };

/** 분량 보류에 실제로 적용한 하한(분). --예비보강끔이면 28, 아니면 기본 35. */
const durationMinText = (report) => (Number.isFinite(report?.durationMinMin) && report.durationMinMin > 0 ? report.durationMinMin : DEFAULT_MIN_MIN);

/** 무음 텔레그램 보고문(3~6줄). 비밀값은 싣지 않는다. */
export function formatTelegramSummary(report = {}) {
  const day = koreanDate(report.date);
  const head = {
    uploaded: `SYNK 브리핑 라디오 ${day} 회차를 유튜브에 비공개로 올려 두었어요.`,
    uploaded_draft: `SYNK 브리핑 라디오 ${day} 회차는 바로 공개하기 어려운 점이 있어 비공개 초안으로 올려 두었어요.`,
    packaged: `SYNK 브리핑 라디오 ${day} 회차 발행 묶음까지 만들었어요(업로드는 이번에 건너뛰었어요).`,
    already_uploaded: `SYNK 브리핑 라디오 ${day} 회차는 이미 올라가 있어 이번에는 그대로 두었어요.`,
    no_cards: `SYNK 브리핑 라디오 ${day} 회차는 받아 둔 라디오 소재 카드가 없어 쉬었어요.`,
    held_brief: `SYNK 브리핑 라디오 ${day} 회차가 브리프 단계에서 보류됐어요. 카드의 근거가 모자란 코너가 있어요.`,
    held_duration: `SYNK 브리핑 라디오 ${day} 회차가 분량 기준(${durationMinText(report)}~60분)을 맞추지 못해 보류됐어요.`,
    upload_failed: `SYNK 브리핑 라디오 ${day} 회차는 묶음까지 만들었는데 유튜브 업로드에서 멈췄어요.`,
    failed: `SYNK 브리핑 라디오 ${day} 회차 자동 제작이 「${report.step || '알 수 없는 단계'}」에서 멈췄어요.`,
    uploaded_partial_shorts: `SYNK 브리핑 라디오 ${day} 회차를 유튜브에 비공개로 올려 두었어요${report.isDraft ? '(본편은 비공개 초안이에요)' : ''}.`,
    shorts_resumed: `SYNK 브리핑 라디오 ${day} 회차 본편은 이미 올라가 있어서, 남아 있던 쇼츠만 이어서 비공개로 올렸어요.`,
  }[report.status] || `SYNK 브리핑 라디오 ${day} 회차 자동 제작 결과는 ${report.status}이에요.`;
  const lines = [head];
  const shortsUp = Array.isArray(report.shorts) ? report.shorts.filter((x) => x?.videoId) : [];
  if (report.title) lines.push(`제목은 「${report.title}」이에요.`);
  const length = minutesText(report.durationSec);
  if (length) lines.push(`분량은 ${length}예요.`);
  if (report.video?.videoId) lines.push(`${shortsUp.length ? '본편은 ' : ''}스튜디오에서 검토해 주세요: https://studio.youtube.com/video/${report.video.videoId}/edit`);
  const extra = [];
  if (shortsUp.length) {
    extra.push(`쇼츠 ${shortsUp.length}편도 비공개로 올려 두었어요. 하나씩 검토해 주세요.`);
    shortsUp.forEach((x, i) => extra.push(`쇼츠 ${i + 1}편: https://studio.youtube.com/video/${x.videoId}/edit`));
  }
  if (report.shortsQuotaDeferred && report.pendingShorts?.length) extra.push(`오늘 유튜브 업로드 한도를 다 써서 남은 쇼츠 ${report.pendingShorts.length}편은 다음 실행 때 이어서 올릴게요.`);
  if (report.partialShorts?.length) extra.push(`쇼츠 ${report.partialShorts.length}편은 영상은 올라갔지만 자막 같은 마무리가 아직 남아 있어요. node tools/유튜브이어올리기.cjs로 남은 항목을 이어서 채워 주세요.`);
  if (report.skippedShorts?.length && report.status !== 'upload_failed') extra.push(`쇼츠 ${report.skippedShorts.length}편은 묶음을 새로 만들지 못해 이번에는 올리지 않았어요.`);
  lines.push(...extra);
  if (report.isDraft && report.draftReason) lines.push(`초안으로 둔 까닭은 ${report.draftReason}이에요.`);
  else if (report.reason && !['uploaded', 'packaged', 'already_uploaded', 'uploaded_partial_shorts', 'shorts_resumed'].includes(report.status)) lines.push(`까닭은 ${tail(report.reason, 300).replace(/\s+/g, ' ')}예요.`);
  if (report.video?.videoId && ['uploaded', 'uploaded_draft', 'uploaded_partial_shorts'].includes(report.status)) lines.push('자동 더빙은 첫 다섯 편까지 직접 들어 보신 뒤에 공개로 바꿔 주세요.');
  else if (['held_brief', 'held_duration', 'failed', 'upload_failed'].includes(report.status) && report.episodeDir) lines.push('고친 뒤 같은 예약이나 자동실행을 다시 돌리면 멈춘 곳부터 이어 가요.');
  return lines.slice(0, 6 + extra.length).join('\n');
}

/** REPO_ROOT 안의 node 스크립트를 동기로 돌린다. */
export function defaultRunNode(scriptRelPath, args = [], { cwd = REPO_ROOT, timeoutMs = STEP_TIMEOUT_MS } = {}) {
  const r = spawnSync(process.execPath, [path.join(REPO_ROOT, scriptRelPath), ...args], { cwd, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  return { status: r.status ?? (r.error ? 1 : 0), stdout: r.stdout || '', stderr: `${r.stderr || ''}${r.error ? `\n${r.error.message}` : ''}` };
}

async function defaultSendTelegram(text, { runNode }) {
  const file = path.join(os.tmpdir(), `synk-radio-auto-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(file, text, 'utf8');
  try {
    const r = await runNode(TELEGRAM_SCRIPT, ['--파일', file, '--무음'], { cwd: REPO_ROOT, timeoutMs: 120000 });
    if (r.status !== 0) throw new Error(tail(r.stderr || r.stdout, 300) || `종료 코드 ${r.status}`);
  } finally { fs.rmSync(file, { force: true }); }
}

/** 썸네일 글: 제목은 발행정보.json, 부제는 첫 코너의 소식 제목(없으면 브랜드 문구). */
/** 썸네일 제목 · 부제. 발행정보.json에 대중용 쉬운 부제(thumbSubtitle)가 있으면 먼저 쓰고, 없으면 첫 코너 카드 제목(옛 회차 그대로). */
export function thumbTextOf(episodeDir) {
  const info = readJson(path.join(episodeDir, '발행정보.json'), {});
  const corners = readJson(path.join(episodeDir, 'brief.json'), { corners: [] }).corners || [];
  const first = corners.find((c) => !c.reserve) || corners[0] || {};
  const title = String(info.title || first.motion || first.title || 'SYNK 브리핑').trim();
  const friendly = String(info.thumbSubtitle || '').replace(/\s+/g, ' ').trim();
  if (friendly) return { title, subtitle: friendly };
  const candidate = String(first.cardTitle || '').replace(/\s+/g, ' ').trim();
  const subtitle = candidate && !title.includes(candidate) ? candidate : '복잡한 쟁점을 두 시선으로 선명하게';
  return { title, subtitle };
}

function episodeDurationSec(episodeDir) {
  try {
    const sec = chaptersDurationSec(readJson(path.join(episodeDir, 'chapters.json')));
    const off = Number(readJson(path.join(episodeDir, 'render', 'episode_16x9.meta.json'), {}).introOffsetSec);
    return Number.isFinite(sec) ? sec + (Number.isFinite(off) && off > 0 ? off : 0) : null;
  } catch { return null; }
}

/** 오류 문구에서 보류 사유 괄호를 뽑는다. */
const reasonsOf = (text) => String(text || '').match(/\(([a-z0-9_, ]+)\)/)?.[1] || null;

/**
 * 한 회차를 무인으로 끝까지 만든다. 결과 보고(report)와 종료 코드(code)를 돌려준다.
 * @returns {Promise<{ code: number, report: object }>}
 */
export async function runAutoEpisode(options = {}) {
  const {
    lookbackDays = 3, skipUpload = false, skipTelegram = false, skipShorts = false, force = false, preview = false,
    log = console.log, runNode = defaultRunNode, renderThumbImpl = null, sendTelegramImpl = null, env = process.env,
    skipThumbAb = false, renderThumbAbImpl = null, thumbAbTimeoutMs = 120_000, noReservePad = false,
  } = options;
  const date = options.date || kstToday();
  if (!DATE_RE.test(date)) throw new Error(`--날짜는 YYYY-MM-DD 꼴입니다: ${date}`);
  const paths = resolveRadioAutoPaths({ env, cardsRoot: options.cardsRoot, episodesRoot: options.episodesRoot, stateDir: options.stateDir });
  const episodeDir = path.resolve(options.episodeDir || path.join(paths.episodesRoot, date));
  const pinnedFile = path.join(episodeDir, 'auto_cards.json');
  const discovered = discoverLatestCards({ cardsRoot: paths.cardsRoot, today: date, lookbackDays });
  const pinned = !force ? readJson(pinnedFile, null) : null;
  const uploaded = fs.existsSync(episodeDir) ? findUploadedVideo(episodeDir) : null;

  if (preview) {
    log(`미리 보기(아무것도 바꾸지 않습니다) · 회차 날짜 ${date}`);
    log(`소재 폴더: ${paths.cardsRoot}`);
    log(`소재 파일 ${(pinned?.cards || discovered.cards).length}개${pinned ? '(회차에 고정된 목록)' : discovered.datesUsed.length ? `(${discovered.datesUsed.join(', ')})` : ''}`);
    for (const c of pinned?.cards || discovered.cards) log(`  ${c}`);
    log(`회차 폴더: ${episodeDir}${fs.existsSync(episodeDir) ? '' : '(아직 없음)'}`);
    log(`상태 폴더: ${paths.stateDir}`);
    log(uploaded ? `이미 올림: ${uploaded.studioUrl} (${uploaded.status})` : '아직 올리지 않았습니다.');
    const rendered = fs.existsSync(episodeDir) ? renderedShortPackages(episodeDir) : [];
    const upShorts = fs.existsSync(episodeDir) ? findUploadedItems(episodeDir).shorts : [];
    if (rendered.length || upShorts.length) log(`쇼츠 ${upShorts.filter((x) => rendered.includes(x.id)).length}/${rendered.length}편 올림${skipShorts ? '(이번에는 --쇼츠제외)' : ''}`);
    return { code: 0, report: { ok: true, status: 'preview', date, episodeDir, cards: pinned?.cards || discovered.cards, video: uploaded, shorts: upShorts, renderedShorts: rendered } };
  }

  const report = { ok: false, status: null, date, episodeDir, startedAt: new Date().toISOString(), cards: [], datesUsed: [], steps: [], isDraft: false, draftReason: null, video: null };
  const notify = async () => {
    if (skipTelegram) return;
    const text = formatTelegramSummary(report);
    try { await (sendTelegramImpl ? sendTelegramImpl(text) : defaultSendTelegram(text, { runNode })); report.telegram = 'sent'; } catch (error) {
      report.telegram = 'failed';
      log(`⚠ 텔레그램 보고를 보내지 못했습니다(작업 결과에는 영향 없음): ${tail(error.message, 300)}`);
    }
  };
  const save = () => {
    report.finishedAt = new Date().toISOString();
    if (fs.existsSync(episodeDir)) writeJsonAtomic(path.join(episodeDir, 'auto_result.json'), report);
    fs.mkdirSync(paths.stateDir, { recursive: true });
    writeJsonAtomic(path.join(paths.stateDir, 'radio-auto-last.json'), report);
  };
  const PARTIAL_AWARE = new Set(['uploaded', 'uploaded_draft', 'shorts_resumed', 'already_uploaded', 'uploaded_partial_shorts']);
  const finish = async (status, code, extra = {}) => {
    // 자막 등 마무리가 남은 쇼츠가 있으면 「이미 올림」 · 「올림」으로 조용히 끝내지 않고 이어 채울 쇼츠로 알린다.
    // 실패(upload_failed)로 끝나도 자막 마무리가 남은 쇼츠는 보고에 남겨 이어올리기 안내가 빠지지 않게 한다. 상태 전환은 성공일 때만 한다.
    const partialShorts = fs.existsSync(episodeDir) ? findUploadedItems(episodeDir).partialShorts : [];
    if (partialShorts.length && (code === 0 ? PARTIAL_AWARE.has(status) : status === 'upload_failed')) {
      const promote = code === 0 && status !== 'uploaded_partial_shorts';
      extra = { ...extra, partialShorts, ...(promote ? { completedStatus: status } : {}) };
      if (code === 0) status = 'uploaded_partial_shorts';
    }
    Object.assign(report, { status, ok: code === 0, ...extra });
    if (report.title === undefined && fs.existsSync(path.join(episodeDir, '발행정보.json'))) report.title = readJson(path.join(episodeDir, '발행정보.json'), {}).title;
    if (report.durationSec === undefined) report.durationSec = episodeDurationSec(episodeDir);
    await notify();
    save();
    log(`자동 제작 결과: ${status}${report.video?.studioUrl ? ` · ${report.video.studioUrl}` : ''}`);
    return { code, report };
  };

  const cards = pinned?.cards?.length && !(readJson(path.join(episodeDir, 'brief.json'), null)?.held?.length) ? pinned.cards : discovered.cards;
  report.cards = cards;
  report.datesUsed = pinned?.cards?.length && cards === pinned.cards ? pinned.datesUsed || [] : discovered.datesUsed;
  if (!cards.length) return finish('no_cards', 0, { reason: `받아 둔 라디오 소재 카드가 없습니다: ${paths.cardsRoot}` });

  try {
    return await withFileLock(path.join(paths.stateDir, 'radio-auto.lock'), `radio-auto-${process.pid}`, async () => {
      const thumbPath = path.join(episodeDir, 'thumb.jpg');
      const bundleSrc = path.join(episodeDir, '발행');
      const relBundle = path.relative(REPO_ROOT, bundleSrc);
      const outsideRepo = relBundle.startsWith('..') || path.isAbsolute(relBundle);
      const publishRoot = outsideRepo ? stageRootOf(date, episodeDir) : bundleSrc;
      // 지난 실행이 스테이징에 결과를 남기고 죽었으면, 업로드 상태를 보기 전에 회차 결과로 되살려 중복 업로드를 막는다.
      const recovered = outsideRepo ? recoverStagedPlanResult(publishRoot, episodeDir) : [];
      if (recovered.length) log(`스테이징에 남은 업로드 기록 ${recovered.length}개를 회차 결과로 되살렸습니다: ${recovered.join(', ')}`);
      const done = findUploadedVideo(episodeDir);
      const pendingAtStart = done && !force && !skipShorts && !skipUpload ? pendingShortPackages(episodeDir) : [];
      if (done && !force && !pendingAtStart.length) {
        const up = findUploadedItems(episodeDir).shorts;
        return finish('already_uploaded', 0, { video: done, ...(up.length ? { shorts: up } : {}) });
      }

      const step = async (name, script, args, { okCodes = [0] } = {}) => {
        log(`── ${name}`);
        const started = Date.now();
        const r = await runNode(script, args, { cwd: REPO_ROOT });
        const out = `${r.stdout || ''}\n${r.stderr || ''}`;
        report.steps.push({ name, code: r.status, sec: Math.round((Date.now() - started) / 1000) });
        const shown = tail(out, 2000);
        if (shown) log(shown);
        return { ...r, out, ok: okCodes.includes(r.status) };
      };
      const fail = (name, r) => finish('failed', 1, { step: name, reason: tail(r.out, 600) || `종료 코드 ${r.status}` });
      const radio = (name, args, opts) => step(name, INDEX_SCRIPT, args, opts);
      /**
       * 저장소 밖 회차의 묶음을 publishRoot로 옮긴다. 비우기 전에 스테이징에 남은 결과를 먼저 되살리고, 회차 결과를 함께 옮겨
       * 이미 올린 항목을 다시 올리지 않게 한다. includeShorts가 아니면(--쇼츠제외 · 본편 차례) 본편 묶음만 옮긴다.
       */
      const stageBundle = ({ includeShorts, skipMainVideo = false }) => {
        recoverStagedPlanResult(publishRoot, episodeDir);
        fs.rmSync(publishRoot, { recursive: true, force: true });
        fs.mkdirSync(publishRoot, { recursive: true });
        const mainVideoFile = path.resolve(bundleSrc, MAIN_PACKAGE_ID, 'video.mp4').toLowerCase();
        for (const d of fs.readdirSync(bundleSrc, { withFileTypes: true })) {
          if (!d.isDirectory() || !(d.name === MAIN_PACKAGE_ID || (includeShorts && /^\d{2}-synkbrief-youtube-/.test(d.name)))) continue;
          fs.cpSync(path.join(bundleSrc, d.name), path.join(publishRoot, d.name), { recursive: true, filter: (src) => !skipMainVideo || path.resolve(src).toLowerCase() !== mainVideoFile });
        }
        const prev = path.join(bundleSrc, 'publish-plan.결과.json');
        if (fs.existsSync(prev)) fs.copyFileSync(prev, path.join(publishRoot, 'publish-plan.결과.json'));
      };

      // 본편 다음 쇼츠: 본편 영상 ID로 쇼츠 묶음을 다시 만들어(설명에 본편 시각 링크) 남은 쇼츠를 하나씩 비공개로 올린다.
      // 할당량 초과면 올린 것은 그대로 두고 남은 쇼츠를 적어 다음 실행에 넘긴다.
      const publishShorts = async ({ mainVideo, mainStatus }) => {
        report.video = mainVideo;
        // 이번 패키지가 실제로 새로 만든 쇼츠 묶음(shorts_packaged.json)만 올린다. 옛 기록이 끼지 않게 먼저 지운다.
        const packagedFile = path.join(bundleSrc, 'shorts_packaged.json');
        fs.rmSync(packagedFile, { force: true });
        const pkg = await radio('패키지(쇼츠)', ['패키지', episodeDir, '--본편영상ID', mainVideo.videoId, ...(fs.existsSync(thumbPath) ? ['--썸네일', thumbPath] : []), ...(report.isDraft ? ['--초안'] : [])]);
        let packagedInfo = null;
        try { packagedInfo = pkg.ok ? readJson(packagedFile, null) : null; } catch { packagedInfo = null; }
        const fresh = packagedInfo?.schema === 'synkbrief-shorts-packaged/v1' && packagedInfo.mainVideoId === mainVideo.videoId;
        const packaged = new Set(fresh && Array.isArray(packagedInfo.packaged) ? packagedInfo.packaged : []);
        const skipped = fresh && Array.isArray(packagedInfo.skipped) ? packagedInfo.skipped : [];
        if (skipped.length) report.skippedShorts = skipped;
        if (!pkg.ok) report.shortsError = tail(pkg.out, 300);
        else if (!fresh) report.shortsError = '패키지가 shorts_packaged.json(이번 본편 영상 ID로 만든 쇼츠 목록)을 남기지 않았습니다';
        const pendingAll = pendingShortPackages(episodeDir);
        // 올릴 쇼츠가 남았는데 한 편도 올리지 못하면 「이어서 올렸어요」로 끝내지 않고 실제 원인과 함께 실패로 알린다.
        const shortsFailed = (stepName, reason) => finish('upload_failed', 1, { step: stepName, reason, video: mainVideo, shorts: findUploadedItems(episodeDir).shorts, pendingShorts: pendingShortPackages(episodeDir) });
        const skippedText = () => skipped.map((x) => `${x.packageId || x.id}(${x.reason})`).join(', ');
        if (report.shortsError) {
          log(`⚠ 쇼츠 묶음을 만들지 못했습니다: ${report.shortsError}`);
          if (pendingAll.length) return shortsFailed('패키지(쇼츠)', report.shortsError);
          return finish(mainStatus, 0, { video: mainVideo, shorts: findUploadedItems(episodeDir).shorts });
        }
        const pending = pendingAll.filter((id) => packaged.has(id) && fs.existsSync(path.join(bundleSrc, id, '원고.json')));
        for (const id of pendingAll.filter((x) => !pending.includes(x))) log(`⚠ ${id} 쇼츠는 이번 패키지에서 묶이지 않아 올리지 않습니다.`);
        if (!pending.length) {
          if (skipped.length || pendingAll.length) return shortsFailed('패키지(쇼츠)', `올릴 쇼츠 묶음이 없습니다${skipped.length ? `: ${skippedText()}` : ''}`);
          return finish(mainStatus, 0, { video: mainVideo, shorts: findUploadedItems(episodeDir).shorts });
        }
        if (outsideRepo) stageBundle({ includeShorts: true, skipMainVideo: true });
        const planPath = path.join(publishRoot, 'publish-plan.json');
        const syncBack = () => {
          if (!outsideRepo) return;
          for (const f of ['publish-plan.json', 'publish-plan.결과.json']) {
            const src = path.join(publishRoot, f);
            if (fs.existsSync(src)) fs.copyFileSync(src, path.join(bundleSrc, f));
          }
        };
        let r = await step('쇼츠 발행 준비', PUBLISH_SCRIPT, ['--준비', '--묶음', publishRoot, '--출력', planPath], { okCodes: [0, 2] });
        syncBack();
        if (!r.ok) return shortsFailed('쇼츠 발행 준비', tail(r.out, 600));
        const planItems = readJson(planPath, { items: [] }).items || [];
        const ready = pending.filter((id) => {
          const it = planItems.find((x) => x.id === id);
          if (!it || it.errors?.length) { log(`⚠ ${id} 쇼츠 묶음에 고칠 점이 있어 이번에는 올리지 않습니다: ${(it?.errors || ['검수판에 없음']).join(', ')}`); return false; }
          return true;
        });
        if (!ready.length) return shortsFailed('쇼츠 발행 준비', `검수판에서 올릴 수 있는 쇼츠가 없습니다: ${pending.join(', ')}`);
        r = await step('쇼츠 발행 승인', PUBLISH_SCRIPT, ['--승인', planPath, '--항목', ready.join(','), '--근거', APPROVAL_NOTE]);
        syncBack();
        if (!r.ok) return shortsFailed('쇼츠 발행 승인', tail(r.out, 600));
        for (const id of ready) {
          r = await step(`쇼츠 비공개 업로드 ${id}`, PUBLISH_SCRIPT, ['--발행', planPath, '--항목', id]);
          syncBack();
          if (!r.ok) {
            const shorts = findUploadedItems(episodeDir).shorts;
            if (QUOTA_RE.test(r.out)) {
              log('⚠ 유튜브 업로드 한도에 닿아 남은 쇼츠는 다음 실행 때 이어서 올립니다.');
              return finish('uploaded_partial_shorts', 0, { video: mainVideo, shorts, shortsQuotaDeferred: true, pendingShorts: pendingShortPackages(episodeDir), reason: tail(r.out, 300) });
            }
            return finish('upload_failed', 1, { step: `쇼츠 비공개 업로드 ${id}`, reason: tail(r.out, 600), video: mainVideo, shorts, pendingShorts: pendingShortPackages(episodeDir) });
          }
          if (outsideRepo && findUploadedItems(episodeDir).shorts.some((x) => x.id === id && x.status !== 'partial')) {
            try { fs.rmSync(path.join(publishRoot, id, 'video.mp4'), { force: true }); } catch { /* 정리 실패는 무시 */ }
          }
        }
        const left = pendingShortPackages(episodeDir);
        // 일부 쇼츠가 묶이지 못했거나 아직 남았으면 성공으로 덮지 않는다(올린 쇼츠 목록은 shortsFailed가 그대로 싣는다).
        if (left.length || skipped.length) {
          const why = [left.length ? `아직 올리지 못한 쇼츠: ${left.join(', ')}` : '', skipped.length ? `묶지 못한 쇼츠: ${skippedText()}` : ''].filter(Boolean).join(' / ');
          return shortsFailed('패키지(쇼츠)', why);
        }
        return finish(mainStatus, 0, { video: mainVideo, shorts: findUploadedItems(episodeDir).shorts, ...(left.length ? { pendingShorts: left } : {}) });
      };

      // 본편은 이미 올렸고 렌더된 쇼츠만 남았으면 제작 단계를 건너뛰고 쇼츠만 잇는다.
      if (pendingAtStart.length) {
        log(`── 본편은 이미 올라가 있어 남은 쇼츠 ${pendingAtStart.length}편만 이어서 올립니다.`);
        const mainManuscript = readJson(path.join(bundleSrc, MAIN_PACKAGE_ID, '원고.json'), {}) || {};
        report.isDraft = mainManuscript.draft === true;
        if (report.isDraft) report.draftReason = (mainManuscript.draftReasons || []).join(', ') || null;
        const info = readJson(path.join(episodeDir, '발행정보.json'), null);
        if (info && !(Array.isArray(info.shorts) && info.shorts.length)) {
          const r = await radio('발행정보(쇼츠)', ['발행정보', episodeDir, '--자동번역']);
          if (!r.ok) log('⚠ 쇼츠 문구를 채우지 못했습니다. 패키지가 기본 문구로 채웁니다.');
        }
        return publishShorts({ mainVideo: done, mainStatus: 'shorts_resumed' });
      }

      // 브리프: 이미 통과한 브리프가 있으면 다시 쓰지 않는다(다시 쓰면 합본 지문이 어긋난다).
      const briefFile = path.join(episodeDir, 'brief.json');
      const existingBrief = readJson(briefFile, null);
      // 지난 회차 지루함 지도의 다음 회차 되먹임(next_brief_feedback.json)이 있으면 브리프 --피드백으로 넘긴다.
      const feedbackSearchRoot = options.episodesRoot ? path.resolve(options.episodesRoot) : path.dirname(episodeDir);
      const prevFeedback = findLatestPreviousFeedback({ episodesRoot: feedbackSearchRoot, currentDate: date, currentEpisodeDir: episodeDir });
      const briefArgs = (extra = [], { useFeedback = true } = {}) => ['브리프', ...cards, '--회차', episodeDir, '--수집일', date, ...extra, ...(useFeedback && prevFeedback ? ['--피드백', prevFeedback] : [])];
      /** --피드백을 붙인 브리프가 피드백 처리 오류로 실패하면 --피드백 없이 한 번만 다시 돈다(되먹임은 회차를 막지 않는다). */
      const runBrief = async (name, extra) => {
        // 실제로 브리프에 --피드백을 넘길 때만 기록한다(기존 브리프를 다시 쓰는 경로에서는 남기지 않는다).
        if (prevFeedback) report.prevFeedback = prevFeedback;
        const b = await radio(name, briefArgs(extra), { okCodes: [0, 2] });
        if (prevFeedback && !b.ok && b.status !== 2 && FEEDBACK_ERR_RE.test(b.out)) {
          report.prevFeedbackFallback = tail(b.out, 300);
          log(`⚠ 지난 회차 되먹임(--피드백)을 쓰지 못해 되먹임 없이 ${name}를 다시 돕니다: ${report.prevFeedbackFallback}`);
          return radio(name, briefArgs(extra, { useFeedback: false }), { okCodes: [0, 2] });
        }
        return b;
      };
      if (!existingBrief || force || existingBrief.held?.length) {
        fs.mkdirSync(episodeDir, { recursive: true });
        writeJsonAtomic(pinnedFile, { cards, datesUsed: report.datesUsed, pinnedAt: new Date().toISOString() });
        const r = await runBrief('브리프', force ? ['--덮어쓰기'] : []);
        if (r.status === 2) return finish('held_brief', 2, { step: '브리프', reason: tail(r.out.match(/보류 코너[^\n]*/)?.[0] || r.out, 300) });
        if (!r.ok) return fail('브리프', r);
      } else log('── 브리프(이미 있어 그대로 씁니다)');

      let r = await radio('노트북', ['노트북', episodeDir]);
      if (!r.ok) return fail('노트북', r);
      r = await radio('합본', assembleArgs(episodeDir, noReservePad), { okCodes: [0, 2] });
      if (r.status === 2) {
        const verdict = readJson(path.join(episodeDir, 'assembly_verdict.json'), {});
        const corners = readJson(path.join(episodeDir, 'episode_state.json'), { corners: [] }).corners || [];
        // --예비보강끔: 28분 이상이면 예비 5부로 늘리지 않고 지금 4부 밀도 그대로 자막 이하 단계를 잇는다.
        const keepDensity = noReservePad === true && verdict.status === 'needs_reserve' && Number.isFinite(verdict.totalSec) && verdict.totalSec >= DENSITY_MIN_SEC;
        if (keepDensity) {
          log(`${(verdict.totalSec / 60).toFixed(1)}분 — --예비보강끔이라 예비 5부를 붙이지 않고 지금 밀도 그대로 잇습니다.`);
          report.reserveSkippedForDensity = true;
        } else if (noReservePad !== true && verdict.status === 'needs_reserve' && corners.length < 5) {
          // 예비 5부 한 번: 브리프에 5부를 쓰고 → 상태에 5부를 더하고 → 5부를 만들고 → 다시 합본.
          log('35분 미만이라 예비 5부를 한 번 자동으로 보강합니다.');
          report.reserveAdded = true;
          const b = await runBrief('브리프(예비)', ['--예비']);
          if (b.status === 2) return finish('held_brief', 2, { step: '브리프(예비)', reason: tail(b.out.match(/보류 코너[^\n]*/)?.[0] || b.out, 300) });
          if (!b.ok) return fail('브리프(예비)', b);
          const add = await radio('합본(예비추가)', ['합본', episodeDir, '--예비추가'], { okCodes: [0, 2] });
          if (!add.ok) return fail('합본(예비추가)', add);
          if (add.status === 2) {
            const nb = await radio('노트북(예비)', ['노트북', episodeDir]);
            if (!nb.ok) return fail('노트북(예비)', nb);
            r = await radio('합본', ['합본', episodeDir], { okCodes: [0, 2] });
          } else r = add;
        }
        if (r.status !== 0 && !keepDensity) {
          const v = readJson(path.join(episodeDir, 'assembly_verdict.json'), {});
          // 보고 · 사유에는 실제 적용한 기준을 적는다(--예비보강끔이면 28~60분, 아니면 35~60분).
          const minMin = noReservePad === true ? DENSITY_MIN_MIN : DEFAULT_MIN_MIN;
          return finish('held_duration', 2, { step: '합본', durationMinMin: minMin,
            reason: `${Number.isFinite(v.totalSec) ? `${(v.totalSec / 60).toFixed(1)}분` : '분량'}(${v.status || 'unknown'}) — 기준 ${minMin}~60분` });
        }
      } else if (!r.ok) return fail('합본', r);

      // 자막: 엄격 자동 번역(--자동번역)을 먼저 시도하되, STT 오타 숫자 등으로 일부 줄만 막히면
      // 이미 번역된 번역할줄.json을 이어 쓰는 기본 자동 번역(점검표 생성 → 비공개 초안 경로)으로 안전 폴백한다.
      // 45~60분 긴 회차에서 1회 호출 상한(96번)에 닿으면 남은 빈 줄이 줄어드는 동안 최대 4회까지 자동 이어 번역한다.
      const filledEnCount = () => {
        const t = readJson(path.join(episodeDir, '번역할줄.json'), null);
        return t && typeof t === 'object' ? Object.values(t).filter((v) => typeof v === 'string' && v.trim()).length : 0;
      };
      const enSrtPath = path.join(episodeDir, 'subtitles-en.srt');
      r = await radio('자막', ['자막', episodeDir, '--자동번역']);
      if (!r.ok && /영어 자막 번역.*실패|숫자가 빠졌거나 바뀌었습니다|한글이 남았습니다|호출 상한/.test(r.out) && fs.existsSync(path.join(episodeDir, 'subtitles-ko.srt'))) {
        log('⚠ 엄격 영어 자동 번역이 일부 줄 검증이나 호출 상한에 걸려 기본 자동 번역(점검표 · 비공개 초안 경로)으로 이어갑니다.');
        report.subtitleFallback = tail(r.out, 300);
        r = await radio('자막(기본번역)', ['자막', episodeDir]);
      }
      if (!r.ok) return fail('자막', r);
      for (let pass = 2; pass <= 5 && !fs.existsSync(enSrtPath) && fs.existsSync(path.join(episodeDir, '번역할줄.json')); pass += 1) {
        const before = filledEnCount();
        r = await radio(`자막(이어번역 ${pass})`, ['자막', episodeDir]);
        if (!r.ok) return fail(`자막(이어번역 ${pass})`, r);
        if (!fs.existsSync(enSrtPath) && filledEnCount() <= before) break;
      }

      // 지루함 지도: 자막이 남긴 sentences.json으로 boredom_map.json · 다음 회차용 next_brief_feedback.json을 만든다(실패해도 회차는 잇는다).
      const sentencesPath = path.join(episodeDir, 'sentences.json');
      if (fs.existsSync(sentencesPath)) {
        const br = await radio('지루함지도', ['지루함지도', episodeDir]);
        if (!br.ok) {
          report.boredomError = tail(br.out, 300) || `종료 코드 ${br.status}`;
          log(`⚠ 지루함 지도를 만들지 못했습니다(회차는 그대로 잇습니다): ${report.boredomError}`);
        } else {
          const feedbackOut = path.join(episodeDir, FEEDBACK_FILE);
          report.boredomMap = { ok: true, feedbackPath: fs.existsSync(feedbackOut) ? feedbackOut : null };
        }
      }

      for (const [name, args] of [
        ['발행정보', ['발행정보', episodeDir, '--자동번역']],
        ['자료받기', ['자료받기', episodeDir]],
        ['큐시트', ['큐시트', episodeDir, '--승인자료만']],
        ['매니페스트', ['매니페스트', episodeDir, '--승인자료만']],
        ['렌더', ['렌더', episodeDir, ...(skipShorts ? ['--쇼츠제외'] : [])]],
      ]) {
        r = await radio(name, args);
        if (!r.ok) return fail(name, r);
      }

      // 썸네일: 실패해도 썸네일 없이 묶음은 만든다.
      if (!fs.existsSync(thumbPath) || force) {
        log('── 썸네일');
        try {
          const render = renderThumbImpl || (await import('./스튜디오/render_thumb.mjs')).renderEpisodeThumb;
          const t = await render({ ...thumbTextOf(episodeDir), episodeId: date, outPath: thumbPath });
          report.thumb = { path: thumbPath, bytes: t?.bytes ?? null };
          log(`썸네일 1280×720 → ${thumbPath}`);
        } catch (error) {
          report.thumbError = tail(error.message, 300);
          log(`⚠ 썸네일을 만들지 못해 썸네일 없이 묶습니다: ${report.thumbError}`);
        }
      }
      // 썸네일 A/B 3종(thumb_ab/): 운영 실행(기본 썸네일 구현)이나 A/B 구현을 주입했을 때만 만든다. 실패해도 기본 썸네일 · 패키지 · 업로드는 잇는다.
      if (!skipThumbAb && (renderThumbAbImpl || !renderThumbImpl)) {
        const thumbAbDir = path.join(episodeDir, 'thumb_ab');
        const thumbAbManifest = path.join(thumbAbDir, 'thumb_ab_manifest.json');
        // manifest만 남고 시안 · 시트가 빠졌으면(손상 · 수동 삭제) 일반 재실행으로도 다시 만든다.
        if (!hasCompleteThumbAb(thumbAbDir) || force) {
          log('── 썸네일 A/B 3종');
          try {
            const renderAb = renderThumbAbImpl || (await import('./스튜디오/render_thumb.mjs')).renderThumbAbVariants;
            // Chrome이 멈춰도 패키지 · 업로드를 영원히 막지 않게 시간 제한을 건다.
            const ab = await withTimeout(renderAb({ ...thumbTextOf(episodeDir), episodeId: date, outDir: thumbAbDir }), thumbAbTimeoutMs, '썸네일 A/B 3종');
            report.thumbAb = {
              dir: thumbAbDir,
              variants: Array.isArray(ab?.variants) ? ab.variants.map((v) => v.variant || v.file) : [],
              sheetPath: ab?.sheetPath || path.join(thumbAbDir, 'thumb_ab_sheet.jpg'),
              manifestPath: ab?.manifestPath || thumbAbManifest,
            };
            log(`썸네일 A/B ${report.thumbAb.variants.length}종 → ${thumbAbDir}`);
          } catch (error) {
            const errMsg = error && typeof error === 'object' && 'message' in error ? error.message : String(error ?? '알 수 없는 오류');
            report.thumbAbError = tail(errMsg, 300);
            log(`⚠ 썸네일 A/B 3종을 만들지 못해 기본 썸네일만 사용합니다: ${report.thumbAbError}`);
          }
        }
      }
      const thumbExists = fs.existsSync(thumbPath);
      const pkgArgs = ['패키지', episodeDir, ...(thumbExists ? ['--썸네일', thumbPath] : [])];
      r = await radio('패키지', pkgArgs);
      if (!r.ok && DRAFT_HINT_RE.test(r.out)) {
        report.isDraft = true;
        report.draftReason = reasonsOf(r.out) || '자동 공개 차단';
        log(`공개 묶음이 막혀(${report.draftReason}) 비공개 초안 묶음으로 다시 만듭니다.`);
        r = await radio('패키지(초안)', [...pkgArgs, '--초안']);
      }
      if (!r.ok) return fail(report.isDraft ? '패키지(초안)' : '패키지', r);

      if (skipUpload) return finish('packaged', 0);

      // 기본 비공개 업로드만(--공개는 부르지 않는다).
      // sns-발행.js는 보안상 REPO_ROOT 안의 묶음만 받으므로, 회차 폴더가 D: 등 저장소 밖이면 .tmp/라디오발행/<날짜>로 임시 스테이징한다.
      const needsStage = outsideRepo && fs.existsSync(path.join(bundleSrc, '01-synkbrief-youtube'));
      // 렌더된 쇼츠가 있으면 본편만 먼저 올리고(--항목), 본편 영상 ID를 쇼츠 설명에 심어 쇼츠를 잇는다.
      const withShorts = !skipShorts && renderedShortPackages(episodeDir).length > 0;
      // 본편 차례에는 쇼츠를 옮기지 않는다(--쇼츠제외면 남아 있던 쇼츠 묶음도 그대로 둔다).
      if (needsStage) stageBundle({ includeShorts: false });
      const planPath = path.join(publishRoot, 'publish-plan.json');
      const syncPlanBack = () => {
        if (!needsStage) return;
        for (const f of ['publish-plan.json', 'publish-plan.결과.json']) {
          const src = path.join(publishRoot, f);
          if (fs.existsSync(src)) fs.copyFileSync(src, path.join(bundleSrc, f));
        }
      };
      // 본편 말고 다른 폴더가 하나라도 있으면(--쇼츠제외 · 지난 회차 잔재 · 이름이 다른 잔재 포함) 본편 항목만 승인 · 발행한다.
      const onlyMainFolder = [bundleSrc, publishRoot].every((d) => !fs.existsSync(d) || fs.readdirSync(d, { withFileTypes: true }).every((x) => !x.isDirectory() || x.name === MAIN_PACKAGE_ID));
      const scoped = withShorts || !onlyMainFolder;
      const only = scoped ? ['--항목', MAIN_PACKAGE_ID] : [];
      for (const [name, args] of [
        ['발행 준비', ['--준비', '--묶음', publishRoot, '--출력', planPath]],
        ['발행 승인', ['--승인', planPath, ...only, '--근거', APPROVAL_NOTE]],
        ['비공개 업로드', ['--발행', planPath, ...only]],
      ]) {
        // 쇼츠가 함께 있으면 쇼츠 묶음의 고칠 점(종료 2)이 본편 업로드를 막지 않게, 본편 항목만 따로 본다.
        r = await step(name, PUBLISH_SCRIPT, args, scoped && name === '발행 준비' ? { okCodes: [0, 2] } : undefined);
        syncPlanBack();
        if (r.ok && scoped && name === '발행 준비' && r.status === 2) {
          const main = (readJson(planPath, { items: [] }).items || []).find((x) => x.id === MAIN_PACKAGE_ID);
          if (!main || main.errors?.length) r = { ...r, ok: false };
        }
        if (!r.ok) return finish('upload_failed', 1, { step: name, reason: tail(r.out, 600), video: findUploadedVideo(episodeDir) });
      }
      const video = findUploadedVideo(episodeDir);
      if (needsStage && video && video.status !== 'partial') {
        try { fs.rmSync(path.join(publishRoot, '01-synkbrief-youtube', 'video.mp4'), { force: true }); } catch { /* 정리 실패는 무시 */ }
      }
      if (!video) return finish('upload_failed', 1, { step: '비공개 업로드', reason: 'publish-plan.결과.json에서 영상 ID를 찾지 못했습니다' });
      if (withShorts && pendingShortPackages(episodeDir).length) return publishShorts({ mainVideo: video, mainStatus: report.isDraft ? 'uploaded_draft' : 'uploaded' });
      return finish(report.isDraft ? 'uploaded_draft' : 'uploaded', 0, { video, ...(withShorts ? { shorts: findUploadedItems(episodeDir).shorts } : {}) });
    }, { retryMs: 200, maxWaitMs: 1000, checkPid: true, aliveMaxMs: 4 * 60 * 60 * 1000, waitMessage: '다른 라디오 자동 제작이 돌고 있습니다' });
  } catch (error) {
    if (error.code === 'LOCK_BUSY') { log(`다른 라디오 자동 제작이 돌고 있어 이번에는 건너뜁니다: ${path.join(paths.stateDir, 'radio-auto.lock')}`); return { code: 0, report: { ok: true, status: 'busy', date, episodeDir } }; }
    return finish('failed', 1, { step: report.steps.at(-1)?.name || '준비', reason: tail(error.message, 600) });
  }
}

const FLAGS = { '--업로드생략': 'skipUpload', '--알림생략': 'skipTelegram', '--쇼츠제외': 'skipShorts', '--썸네일AB안함': 'skipThumbAb', '--다시': 'force', '--미리보기': 'preview', '--예비보강끔': 'noReservePad' };
const VALUES = { '--날짜': 'date', '--회차': 'episodeDir', '--소재폴더': 'cardsRoot', '--회차뿌리': 'episodesRoot' };
export function parseAutoArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--도움' || a === '--help') o.help = true;
    else if (FLAGS[a]) o[FLAGS[a]] = true;
    else if (VALUES[a]) { if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`${a} 뒤에 값이 필요합니다.`); o[VALUES[a]] = argv[++i]; }
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

export async function main(argv = process.argv.slice(2), deps = {}) {
  const log = deps.log || console.log;
  const o = parseAutoArgs(argv);
  if (o.help) {
    const out = [];
    for (const l of fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1)) { if (l.startsWith('//')) out.push(l.replace(/^\/\/ ?/, '')); else break; }
    log(out.join('\n'));
    return 0;
  }
  const { code } = await runAutoEpisode({ ...o, log, ...deps });
  return code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--help') && !process.argv.includes('--도움')) {
    checkToolVersion();
    process.env.SYNK_RADIO_PARENT_CHECKED = '1';
  }
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`\n❌ ${maskAll(e.message)}\n`); process.exitCode = 1; });
}
