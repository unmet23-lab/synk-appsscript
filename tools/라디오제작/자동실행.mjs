#!/usr/bin/env node
// SYNK 브리핑 라디오 무인 자동 제작(설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md v4).
//   node tools/라디오제작/자동실행.mjs [--날짜 YYYY-MM-DD] [--회차 <폴더>] [--소재폴더 <dir>] [--회차뿌리 <dir>]
//        [--업로드생략] [--알림생략] [--쇼츠제외] [--다시] [--미리보기]
// 수집 서버가 내려 준 <공용 작업본>/.tmp/라디오소재/<YYYY-MM-DD>/의 카드를 읽어
// 브리프 → 노트북 → 합본(35분 미만이면 예비 5부 한 번 보강) → 자막 · 발행정보(--자동번역) → 자료받기 → 큐시트 → 매니페스트 → 렌더
// → 1280×720 썸네일 → 패키지(공개 묶음이 막히면 --초안 비공개 묶음) → @synkbrief 유튜브 비공개 업로드 → 무음 텔레그램 보고까지 한 번에 돈다.
// 업로드는 sns-발행.js의 기본 비공개 경로(--준비 · --승인 · --발행)만 쓰고 --공개는 부르지 않는다(초기 5편 자동 더빙 수동 검토).
// 각 단계는 index.mjs의 재개 규칙을 따르므로, 중간에 멈춘 회차는 같은 명령을 다시 돌리면 이어 간다.
// 종료 코드: 0 완료 · 카드 없음 · 이미 올림 · 다른 실행 중, 2 사람 확인 보류(브리프 · 분량), 1 오류.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson, writeJsonAtomic, withFileLock } from './lib/공용.mjs';
import { maskSecrets } from './lib/허깅페이스연동.mjs';
import { chaptersDurationSec } from './lib/자막.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');
export const INDEX_SCRIPT = 'tools/라디오제작/index.mjs';
export const PUBLISH_SCRIPT = 'tools/sns-발행.js';
export const TELEGRAM_SCRIPT = 'tools/lib/텔레그램보내기.js';
export const APPROVAL_NOTE = 'SYNK 브리핑 라디오 자동 비공개 검수 업로드';
const STEP_TIMEOUT_MS = 2 * 60 * 60 * 1000;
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

/** 이미 유튜브에 올라간 영상(publish-plan.결과.json). 영상 ID가 남은 partial도 올라간 것으로 본다(중복 업로드 방지). */
export function findUploadedVideo(episodeDir) {
  let result;
  try { result = readJson(path.join(episodeDir, '발행', 'publish-plan.결과.json'), null); } catch { return null; }
  for (const [key, item] of Object.entries(result?.items || {})) {
    const videoId = item?.videoId || item?.id;
    if (!videoId || !/youtube/i.test(`${key} ${item.url || ''} ${item.platform || ''}`)) continue;
    if (!(UPLOADED_STATES.has(item.state) || item.finalized === true || item.state === 'partial')) continue;
    return { videoId, url: item.url || `https://www.youtube.com/watch?v=${videoId}`, studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
      status: item.state || (item.finalized ? 'published' : null), publishedAt: item.finishedAt || item.publishedAt || item.updatedAt || null };
  }
  return null;
}

const minutesText = (sec) => (Number.isFinite(sec) && sec > 0 ? `${Math.floor(sec / 60)}분 ${String(Math.round(sec % 60)).padStart(2, '0')}초` : null);
const koreanDate = (d) => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${Number(m[2])}월 ${Number(m[3])}일` : String(d || ''); };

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
    held_duration: `SYNK 브리핑 라디오 ${day} 회차가 분량 기준(35분에서 60분)을 맞추지 못해 보류됐어요.`,
    upload_failed: `SYNK 브리핑 라디오 ${day} 회차는 묶음까지 만들었는데 유튜브 업로드에서 멈췄어요.`,
    failed: `SYNK 브리핑 라디오 ${day} 회차 자동 제작이 「${report.step || '알 수 없는 단계'}」에서 멈췄어요.`,
  }[report.status] || `SYNK 브리핑 라디오 ${day} 회차 자동 제작 결과는 ${report.status}이에요.`;
  const lines = [head];
  if (report.title) lines.push(`제목은 「${report.title}」이에요.`);
  const length = minutesText(report.durationSec);
  if (length) lines.push(`분량은 ${length}예요.`);
  if (report.video?.videoId) lines.push(`스튜디오에서 검토해 주세요: https://studio.youtube.com/video/${report.video.videoId}/edit`);
  if (report.isDraft && report.draftReason) lines.push(`초안으로 둔 까닭은 ${report.draftReason}이에요.`);
  else if (report.reason && !['uploaded', 'packaged', 'already_uploaded'].includes(report.status)) lines.push(`까닭은 ${tail(report.reason, 300).replace(/\s+/g, ' ')}예요.`);
  if (report.video?.videoId && ['uploaded', 'uploaded_draft'].includes(report.status)) lines.push('자동 더빙은 첫 다섯 편까지 직접 들어 보신 뒤에 공개로 바꿔 주세요.');
  else if (['held_brief', 'held_duration', 'failed', 'upload_failed'].includes(report.status) && report.episodeDir) lines.push('고친 뒤 같은 예약이나 자동실행을 다시 돌리면 멈춘 곳부터 이어 가요.');
  return lines.slice(0, 6).join('\n');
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
function thumbTextOf(episodeDir) {
  const info = readJson(path.join(episodeDir, '발행정보.json'), {});
  const corners = readJson(path.join(episodeDir, 'brief.json'), { corners: [] }).corners || [];
  const first = corners.find((c) => !c.reserve) || corners[0] || {};
  const title = String(info.title || first.motion || first.title || 'SYNK 브리핑').trim();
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
    return { code: 0, report: { ok: true, status: 'preview', date, episodeDir, cards: pinned?.cards || discovered.cards, video: uploaded } };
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
  const finish = async (status, code, extra = {}) => {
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
      const done = findUploadedVideo(episodeDir);
      if (done && !force) return finish('already_uploaded', 0, { video: done });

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

      // 브리프: 이미 통과한 브리프가 있으면 다시 쓰지 않는다(다시 쓰면 합본 지문이 어긋난다).
      const briefFile = path.join(episodeDir, 'brief.json');
      const existingBrief = readJson(briefFile, null);
      const briefArgs = (extra = []) => ['브리프', ...cards, '--회차', episodeDir, '--수집일', date, ...extra];
      if (!existingBrief || force || existingBrief.held?.length) {
        fs.mkdirSync(episodeDir, { recursive: true });
        writeJsonAtomic(pinnedFile, { cards, datesUsed: report.datesUsed, pinnedAt: new Date().toISOString() });
        const r = await radio('브리프', briefArgs(force ? ['--덮어쓰기'] : []), { okCodes: [0, 2] });
        if (r.status === 2) return finish('held_brief', 2, { step: '브리프', reason: tail(r.out.match(/보류 코너[^\n]*/)?.[0] || r.out, 300) });
        if (!r.ok) return fail('브리프', r);
      } else log('── 브리프(이미 있어 그대로 씁니다)');

      let r = await radio('노트북', ['노트북', episodeDir]);
      if (!r.ok) return fail('노트북', r);
      r = await radio('합본', ['합본', episodeDir], { okCodes: [0, 2] });
      if (r.status === 2) {
        const verdict = readJson(path.join(episodeDir, 'assembly_verdict.json'), {});
        const corners = readJson(path.join(episodeDir, 'episode_state.json'), { corners: [] }).corners || [];
        if (verdict.status === 'needs_reserve' && corners.length < 5) {
          // 예비 5부 한 번: 브리프에 5부를 쓰고 → 상태에 5부를 더하고 → 5부를 만들고 → 다시 합본.
          log('35분 미만이라 예비 5부를 한 번 자동으로 보강합니다.');
          report.reserveAdded = true;
          const b = await radio('브리프(예비)', briefArgs(['--예비']), { okCodes: [0, 2] });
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
        if (r.status !== 0) {
          const v = readJson(path.join(episodeDir, 'assembly_verdict.json'), {});
          return finish('held_duration', 2, { step: '합본', reason: `${Number.isFinite(v.totalSec) ? `${(v.totalSec / 60).toFixed(1)}분` : '분량'}(${v.status || 'unknown'})` });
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
      const thumbPath = path.join(episodeDir, 'thumb.jpg');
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
      const bundleSrc = path.join(episodeDir, '발행');
      const relBundle = path.relative(REPO_ROOT, bundleSrc);
      const needsStage = (relBundle.startsWith('..') || path.isAbsolute(relBundle)) && fs.existsSync(path.join(bundleSrc, '01-synkbrief-youtube'));
      const publishRoot = needsStage ? path.join(REPO_ROOT, '.tmp', '라디오발행', `${date}-${path.basename(episodeDir)}`) : bundleSrc;
      if (needsStage) {
        fs.rmSync(publishRoot, { recursive: true, force: true });
        fs.mkdirSync(publishRoot, { recursive: true });
        fs.cpSync(path.join(bundleSrc, '01-synkbrief-youtube'), path.join(publishRoot, '01-synkbrief-youtube'), { recursive: true });
      }
      const planPath = path.join(publishRoot, 'publish-plan.json');
      const syncPlanBack = () => {
        if (!needsStage) return;
        for (const f of ['publish-plan.json', 'publish-plan.결과.json']) {
          const src = path.join(publishRoot, f);
          if (fs.existsSync(src)) fs.copyFileSync(src, path.join(bundleSrc, f));
        }
      };
      for (const [name, args] of [
        ['발행 준비', ['--준비', '--묶음', publishRoot, '--출력', planPath]],
        ['발행 승인', ['--승인', planPath, '--근거', APPROVAL_NOTE]],
        ['비공개 업로드', ['--발행', planPath]],
      ]) {
        r = await step(name, PUBLISH_SCRIPT, args);
        syncPlanBack();
        if (!r.ok) return finish('upload_failed', 1, { step: name, reason: tail(r.out, 600), video: findUploadedVideo(episodeDir) });
      }
      const video = findUploadedVideo(episodeDir);
      if (needsStage && video && video.status !== 'partial') {
        try { fs.rmSync(path.join(publishRoot, '01-synkbrief-youtube', 'video.mp4'), { force: true }); } catch { /* 정리 실패는 무시 */ }
      }
      if (!video) return finish('upload_failed', 1, { step: '비공개 업로드', reason: 'publish-plan.결과.json에서 영상 ID를 찾지 못했습니다' });
      return finish(report.isDraft ? 'uploaded_draft' : 'uploaded', 0, { video });
    }, { retryMs: 200, maxWaitMs: 1000, checkPid: true, aliveMaxMs: 4 * 60 * 60 * 1000, waitMessage: '다른 라디오 자동 제작이 돌고 있습니다' });
  } catch (error) {
    if (error.code === 'LOCK_BUSY') { log(`다른 라디오 자동 제작이 돌고 있어 이번에는 건너뜁니다: ${path.join(paths.stateDir, 'radio-auto.lock')}`); return { code: 0, report: { ok: true, status: 'busy', date, episodeDir } }; }
    return finish('failed', 1, { step: report.steps.at(-1)?.name || '준비', reason: tail(error.message, 600) });
  }
}

const FLAGS = { '--업로드생략': 'skipUpload', '--알림생략': 'skipTelegram', '--쇼츠제외': 'skipShorts', '--다시': 'force', '--미리보기': 'preview' };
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
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`\n❌ ${maskAll(e.message)}\n`); process.exitCode = 1; });
}
