#!/usr/bin/env node
// SYNK 브리핑 롱폼 AI 토론 라디오 — PC 오케스트레이션 CLI(설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md v4).
//   node tools/라디오제작/index.mjs 브리프 <수집 내보내기.json|.md …> --회차 <폴더> [--수집일 YYYY-MM-DD] [--예비]
//   node tools/라디오제작/index.mjs 노트북 <회차> [--재시도초기화]  ego Notebook 코너 생성 · 받기 · 정규화(재개 가능)
//   node tools/라디오제작/index.mjs 합본 <회차> [--예비추가]       episode_full.wav/.m4a · chapters.json · 35~60분 판정
//   node tools/라디오제작/index.mjs 자막 <회차> [--번역파일 en.json] [--영어자동|--영어자동끄기] [--허깅페이스안씀] Scribe v2 · 화자 정렬 · fact_mismatch · srt · 챕터 · 하이라이트
//   node tools/라디오제작/index.mjs 자료받기 <회차>               assets_manifest.json · SSRF 방어 받기 · 정규화
//   node tools/라디오제작/index.mjs 큐시트 <회차>                 cue_sheet.json
//   node tools/라디오제작/index.mjs 매니페스트 <회차>             render_manifest.json(16x9) · shorts/*_render_manifest.json(9x16)
//   node tools/라디오제작/index.mjs 패키지 <회차> [--초안] [--영상 <mp4>]   --영상이 없으면 render/episode_16x9.mp4 · 발행/01-synkbrief-youtube(원고.json · subtitles-ko/en.srt)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson, writeJsonAtomic, sha256, sha256File, withFileLock, withFileLockSync, ffprobeBin } from './lib/공용.mjs';
import { readCollection, writeEpisodeBrief, RESERVE_CORNER } from './lib/브리프.mjs';
import { createEpisodeState, loadEpisodeState, saveEpisodeState, addReserveCorner, applyBriefToState, withEpisodeLock, runEpisodeCorners, createEgoRunner } from './lib/노트북.mjs';
import { normalizeCorner, assembleEpisode, DURATION_LIMITS } from './lib/합본.mjs';
import { runSubtitles, readElevenKey, chaptersDurationSec, translateCues, toSrt, hasManualEnglish, writeEnglishSubtitles } from './lib/자막.mjs';
import { createHfSpaceFallback, isHfDisabled, isPrivatePath, translateBatchWithHf, maskSecrets } from './lib/허깅페이스연동.mjs';
import { initAssetsManifest, fetchAssets, normalizeBroll, buildCueSheet } from './lib/자료큐시트.mjs';
import { buildRenderManifest16x9, buildShortsManifest, validateRenderManifest, buildPublishBundle, composeDescription } from './lib/발행패키지.mjs';

const FLAGS = new Set(['--예비', '--예비추가', '--초안', '--재시도초기화', '--영어자동', '--영어자동끄기', '--허깅페이스안씀', '--도움', '--help']);
const VALUES = new Set(['--회차', '--수집일', '--번역파일', '--영상', '--썸네일']);
export function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (FLAGS.has(a)) o[a] = true;
    else if (VALUES.has(a)) { if (!argv[i + 1]) throw new Error(`${a} 뒤에 값이 필요합니다.`); o[a] = argv[++i]; }
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else o._.push(a);
  }
  return o;
}

const episodeOf = (o) => { const d = o['--회차'] || o._[0]; if (!d) throw new Error('회차 폴더가 필요합니다.'); return path.resolve(d); };
const normalizedCorners = (dir) => loadEpisodeState(path.join(dir, 'episode_state.json')).corners;
const briefCards = (dir) => fs.readdirSync(path.join(dir, 'brief')).map((d) => path.join(dir, 'brief', d, 'corner.json')).filter((f) => fs.existsSync(f)).map((f) => readJson(f).card);

export const commands = {
  async 브리프(o, { log }) {
    const dir = path.resolve(o['--회차'] || '');
    if (!o['--회차']) throw new Error('--회차 <폴더>가 필요합니다.');
    const cards = [], rejected = [];
    for (const f of o._) { const r = readCollection(path.resolve(f)); cards.push(...r.cards); rejected.push(...r.rejected.map((x) => ({ file: f, ...x }))); }
    const stateFile = path.join(dir, 'episode_state.json');
    const { brief, reset } = await withEpisodeLock(dir, `brief-${process.pid}`, async () => {
      const previous = readJson(path.join(dir, 'brief.json'), null);
      const made = writeEpisodeBrief(dir, cards, { collectedAt: o['--수집일'] || null, reserve: !!o['--예비'] });
      if (!fs.existsSync(stateFile)) {
        saveEpisodeState(stateFile, createEpisodeState({ episodeId: path.basename(dir), corners: made.corners.filter((c) => !c.reserve) }));
        return { brief: made, reset: [] };
      }
      const state = loadEpisodeState(stateFile);
      const changed = applyBriefToState(state, made.corners, previous);
      saveEpisodeState(stateFile, state);
      return { brief: made, reset: changed };
    });
    if (reset.length) log(`브리프가 바뀌어 처음부터 다시 만들 코너: ${reset.map((i) => `${i}부`).join(' · ')}`);
    if (rejected.length) writeJsonAtomic(path.join(dir, 'brief_rejected.json'), rejected);
    log(`카드 ${cards.length}장 · 스키마 탈락 ${rejected.length}장 · 보류 코너 ${brief.held.map((h) => `${h.index}부(${h.reasons.join(',')})`).join(' ') || '없음'}`);
    return brief.held.length ? 2 : 0;
  },
  async 노트북(o, { log, runner, normalize }) {
    const dir = episodeOf(o);
    const r = await runEpisodeCorners({ episodeDir: dir, runner: runner || createEgoRunner({ baseDir: dir }), normalize: normalize || ((src, dst) => normalizeCorner(src, dst)), resetFailed: !!o['--재시도초기화'], log: (x) => log(JSON.stringify(x)), notify: (x) => log(`⚠ 코너 ${x.corner} 재시도 상한: ${x.reason}`) });
    log(`노트북 ${r.status}`);
    return r.status === 'ok' ? 0 : 1;
  },
  async 합본(o, { log }) {
    const dir = episodeOf(o);
    const stateFile = path.join(dir, 'episode_state.json');
    const state = loadEpisodeState(stateFile);
    const pending = state.corners.filter((c) => c.state !== 'normalized');
    if (pending.length) throw new Error(`정규화 안 된 코너: ${pending.map((c) => c.index).join(', ')} — 노트북 단계부터 마치세요.`);
    const r = assembleEpisode({ corners: state.corners.map((c) => ({ ...c, wavPath: path.join(dir, c.wavPath) })), outDir: dir });
    if (r.status === 'needs_reserve') {
      if (o['--예비추가']) {
        await withEpisodeLock(dir, `reserve-${process.pid}`, async () => {
          const fresh = loadEpisodeState(stateFile);
          addReserveCorner(fresh, RESERVE_CORNER).briefHash = readJson(path.join(dir, 'brief.json'), { corners: [] }).corners.find((c) => c.index === 5)?.briefHash ?? null;
          saveEpisodeState(stateFile, fresh);
        });
        log(`${(r.totalSec / 60).toFixed(1)}분 — 35분 미만이라 예비 5부를 더했습니다. 브리프 --예비 · 노트북을 다시 돌리세요.`);
      }
      else log(`${(r.totalSec / 60).toFixed(1)}분 — 35분 미만(needs_reserve). --예비추가로 5부를 붙이세요.`);
      return 2;
    }
    if (r.status === 'held_duration') { log(`${(r.totalSec / 60).toFixed(1)}분 — 35~60분 밖(held_duration). 자동 발행을 멈추고 사람 확인으로 보류합니다.`); return 2; }
    log(`합본 ${(r.totalSec / 60).toFixed(2)}분 → ${r.wavPath}`);
    return 0;
  },
  async 자막(o, { log = console.log, fetchImpl = fetch, key, budgetFile, hfFallback, hfTranslator } = {}) {
    const dir = episodeOf(o);
    if (o['--영어자동'] && (o['--영어자동끄기'] || o['--허깅페이스안씀'])) throw new Error('--영어자동은 --영어자동끄기 · --허깅페이스안씀과 함께 쓸 수 없습니다.');
    if (o['--영어자동'] && o['--번역파일']) throw new Error('--영어자동은 --번역파일과 함께 쓸 수 없습니다.');
    if (o['--영어자동'] && isHfDisabled()) throw new Error('SYNK_HF_DISABLE이 켜져 있어 --영어자동을 쓸 수 없습니다.');
    // 시험 중에는 주입하거나 깃발을 준 것만 쓴다(실제 허깅페이스를 부르지 않게).
    const hfDefault = !o['--허깅페이스안씀'] && !isHfDisabled() && !process.env.NODE_TEST_CONTEXT;
    let autoEnglish = !o['--번역파일'] && !!(hfTranslator || o['--영어자동'] || (hfDefault && !o['--영어자동끄기']));
    const unfinished = normalizedCorners(dir).filter((c) => !c.wavPath);
    if (unfinished.length) throw new Error(`정규화 안 된 코너: ${unfinished.map((c) => c.index).join(', ')} — 노트북과 합본부터 마치세요.`);
    const corners = normalizedCorners(dir).map((c) => ({ ...c, wavPath: path.resolve(dir, c.wavPath) }));
    // 회차 폴더나 코너 하나라도 개인 자료면 받아쓰기 안전망도 로컬만 쓰고, 영어 번역도 보내지 않는다.
    const privateEpisode = [dir, ...corners.map((c) => c.wavPath)].some((p) => isPrivatePath(p));
    const fallbackTranscriber = hfFallback || (hfDefault ? createHfSpaceFallback({ forceLocal: privateEpisode }) : null);
    if (autoEnglish && privateEpisode) {
      autoEnglish = false;
      log('⚠ 개인 자료 경로로 보이는 회차는 영어 자동 번역을 보내지 않습니다(번역할줄.json만 저장)');
    }
    const chapters = readJson(path.join(dir, 'chapters.json'));
    const glossary = readJson(path.join(dir, 'glossary.json'), { pronunciationMap: {}, factAnchors: {} });
    let translator = null;
    if (o['--번역파일']) {
      const table = readJson(path.resolve(o['--번역파일']));
      translator = async (texts) => texts.map((t) => { if (typeof table[t] !== 'string' || !table[t].trim()) throw new Error(`번역 표에 없거나 빈 줄: ${t}`); return table[t]; });
    }
    // 이미 사람이 채운 번역은 지키고 새 줄만 빈 칸으로 더한다(파일이 깨졌으면 덮지 않고 여기서 멈춘다).
    const todoFile = path.join(dir, '번역할줄.json');
    if (!translator) readJson(todoFile, {});
    const brief = readJson(path.join(dir, 'brief.json'), { corners: [] });
    const keywords = brief.corners.flatMap((c) => String(c.motion || '').split(/\s+/).filter((w) => w.length >= 2)).slice(0, 40);
    let elevenKey = key;
    if (!elevenKey) {
      try { elevenKey = readElevenKey(); } catch (error) {
        if (!fallbackTranscriber || error.code !== 'ELEVEN_KEY_MISSING') throw error;
        elevenKey = null; // 안전망이 이어받는다
      }
    }
    const r = await runSubtitles({ episodeDir: dir, corners, chapters, glossary, translator, translationSource: translator ? 'manual' : 'hf_auto', key: elevenKey, fetchImpl, keywords, ...(budgetFile ? { budgetFile } : {}),
      fallbackTranscriber, onFallback: ({ corner, reason }) => log(`⚠ 일레븐랩스로 받아쓸 수 없어 ${corner}부부터 허깅페이스 안전망으로 이어 갑니다: ${reason}`) });
    const localEngines = r.fallbackEngines.filter((e) => /로컬/.test(e));
    if (localEngines.length) log(`⚠ 허깅페이스 Space 대신 ${localEngines.join(' · ')}로 받아쓴 코너가 있어 화자가 나뉘지 않았습니다.`);
    if (!translator) {
      // 받아쓰기를 기다리는 동안 사람이나 다른 실행이 채운 번역도 지키려고 잠금 안에서 다시 읽어 합친다.
      await withFileLock(`${todoFile}.lock`, 'translations', () => {
        const filled = Object.entries(readJson(todoFile, {})).filter(([, v]) => typeof v === 'string' && v.trim());
        writeJsonAtomic(todoFile, { ...Object.fromEntries(r.cues.map((c) => [c.text, ''])), ...Object.fromEntries(filled) });
      }, { retryMs: 50, checkPid: true });
    }
    const english = autoEnglish ? await autoEnglishSubtitles({ dir, todoFile, cues: r.cues, chapters, transcriptionSource: r.transcriptionSource, hfTranslator, log }) : r.english;
    const review = english.qa?.verdict === 'review_needed';
    if (review) log(`⚠ 영어 자막 퀄리티 점검 필요(${english.qa.issueCount}건) — subtitles-en.qa.json 확인 후 유호님께 보고`);
    const summary = english.status === 'manual_kept' ? ' · 영어 자막은 수동 번역본을 그대로 둠'
      : review ? ` · 영어 자막 ${translator ? '번역 파일' : '자동 번역'}(⚠ 퀄리티 점검 필요 ${english.qa.issueCount}건 — 유호님 보고 필요)`
        : english.qa ? ' · 영어 자막 자동 번역 완료'
          : translator ? '' : ' · 영어 자막은 번역할줄.json을 채워 --번역파일로 다시';
    log(`자막 ${r.cues.length}줄 · 사실 불일치 ${r.facts.count}건${r.facts.hasFactMismatch ? '(발행 보류)' : ''} · 하이라이트 ${r.highlights.length}곳${summary}`);
    return 0;
  },
  async 자료받기(o, { log, resolver, request, probeVideo }) {
    const dir = episodeOf(o);
    const approvals = readJson(path.join(dir, '자료승인.json'), {});
    const manifest = initAssetsManifest(briefCards(dir), { approvals, ownRecordings: readJson(path.join(dir, '직접녹화.json'), []) });
    await fetchAssets(manifest, { outDir: path.join(dir, 'assets', 'raw'), resolver, request, probeVideo, previous: readJson(path.join(dir, 'assets_manifest.json'), null) });
    for (const a of manifest.assets.filter((x) => x.status === 'ok' && x.localPath && !x.normalizedPath)) {
      try { a.normalizedPath = normalizeBroll(a, path.join(dir, 'assets', 'norm')); } catch (e) { a.status = 'normalize_failed'; a.reason = e.message; }
    }
    writeJsonAtomic(path.join(dir, 'assets_manifest.json'), manifest);
    log(`자료 ${manifest.assets.length}개 · 받음 ${manifest.assets.filter((a) => a.status === 'ok').length} · 건너뜀 ${manifest.assets.filter((a) => a.status !== 'ok').length}`);
    return 0;
  },
  async 큐시트(o, { log }) {
    const dir = episodeOf(o);
    const sheet = buildCueSheet({ sentences: readJson(path.join(dir, 'sentences.json')), assets: readJson(path.join(dir, 'assets_manifest.json')).assets });
    // 문장이 나온 합본 소리의 지문(자막 단계가 적은 것)을 이어 적는다.
    sheet.episodeWavSha256 = readJson(path.join(dir, 'fact_mismatch.json'), {}).episodeWavSha256 ?? null;
    writeJsonAtomic(path.join(dir, 'cue_sheet.json'), sheet);
    log(`큐 ${sheet.cues.length}개${sheet.publishBlockedReason ? ` · 자동 공개 차단(${sheet.publishBlockedReason})` : ''}`);
    return 0;
  },
  async 매니페스트(o, deps) {
    const dir = episodeOf(o);
    return withAssembly(dir, () => buildManifests(dir, deps));
  },
  async 패키지(o, deps) {
    const dir = episodeOf(o);
    return withAssembly(dir, () => buildPackage(dir, o, deps));
  },
};

const filledLine = (table, text) => typeof table[text] === 'string' && table[text].trim().length > 0;
/**
 * 번역할줄.json의 빈 줄만 자동 번역해 영어 자막과 점검표를 만든다. { status, qa? }를 돌려준다.
 * 번역에 실패하면 옮긴 데까지만 남긴다(한국어 결과는 이미 저장됨). 수동 영어 자막이 있으면 덮지 않는다.
 */
async function autoEnglishSubtitles(args) {
  const startedAt = Date.now(); // 잠금을 기다리는 동안 들어온 수동 번역도 지킨다
  // 같은 회차의 자동 번역은 한 번에 하나만 돌린다. 뒤에 온 실행은 앞 실행이 채운 번역할줄.json을 다시 읽는다. 수동 번역은 이 잠금을 쓰지 않는다.
  return withFileLock(path.join(args.dir, 'en-translate.lock'), `en-auto-${process.pid}`, () => translateEpisode({ ...args, startedAt }), { retryMs: 50, maxWaitMs: 10 * 60 * 1000, checkPid: true });
}
async function translateEpisode({ dir, todoFile, cues, chapters, transcriptionSource, hfTranslator, log, startedAt }) {
  if (hasManualEnglish(dir, sha256(toSrt(cues)), Infinity, chapters.episodeWavSha256 ?? null)) return { status: 'manual_kept' };
  const before = readJson(todoFile, {});
  const missing = [...new Set(cues.map((c) => c.text))].filter((t) => !filledLine(before, t));
  let lines = [], failure = null;
  if (missing.length) {
    try {
      const got = await (hfTranslator || translateBatchWithHf)(missing);
      const list = Array.isArray(got) ? got : got?.lines;
      if (!Array.isArray(list) || list.length !== missing.length || !list.every((t) => typeof t === 'string' && t.trim())) throw new Error(`번역 줄 수가 다르거나 빈 줄이 있습니다(필요 ${missing.length}줄).`);
      lines = list;
      if (Number.isFinite(got.totalCostUsd)) log(`영어 자동 번역 ${missing.length}줄 · 호출 ${got.calls}번 · $${got.totalCostUsd.toFixed(4)}`);
    } catch (error) {
      failure = error;
      lines = Array.isArray(error?.partialLines) ? error.partialLines : [];
    }
  }
  // 번역하는 동안 사람이 채운 줄은 덮지 않는다.
  const table = await withFileLock(`${todoFile}.lock`, 'translations', () => {
    const now = readJson(todoFile, {});
    lines.forEach((t, i) => { if (!filledLine(now, missing[i])) now[missing[i]] = t.replace(/\s+/g, ' ').trim(); });
    if (lines.length) writeJsonAtomic(todoFile, now);
    return now;
  }, { retryMs: 50, checkPid: true });
  if (failure) {
    log(`⚠ 영어 자동 번역을 마치지 못했습니다(${lines.length}/${missing.length}줄 저장): ${maskSecrets(failure?.message ?? failure)} — 다시 돌리면 빈 줄부터 잇고, 번역할줄.json을 직접 채워 --번역파일로 만들 수도 있습니다.`);
    return { status: 'failed' };
  }
  const en = await translateCues(cues, async (texts) => texts.map((t) => table[t]), 'en');
  const r = await writeEnglishSubtitles({ episodeDir: dir, cues, en, episodeWavSha256: chapters.episodeWavSha256 ?? null, transcriptionSource, translationSource: 'hf_auto', startedAt });
  if (r.status === 'ko_changed') log('⚠ 번역하는 사이 한국어 자막이 바뀌어 영어 자막을 만들지 않았습니다 — 자막 단계를 다시 하세요.');
  return r;
}

/** 합본과 같은 잠금을 쥐어, 읽는 도중 소리와 챕터가 바뀌지 않게 한다. */
const withAssembly = (dir, fn) => {
  if (!fs.existsSync(dir)) throw new Error(`회차 폴더가 없습니다: ${dir}`);
  return withFileLockSync(path.join(dir, 'assemble.lock'), 'assemble', fn);
};
/** 영상 길이(초). ffprobe가 없으면 null(재지 않음), 있는데 못 읽으면 NaN. */
export function probeVideoDuration(file) {
  const r = spawnSync(ffprobeBin(), ['-protocol_whitelist', 'file,pipe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (r.error?.code === 'ENOENT') return null;
  return r.error || r.status !== 0 ? NaN : Number.parseFloat(String(r.stdout));
}

function buildManifests(dir, { log }) {
  const chapters = readJson(path.join(dir, 'chapters.json'));
  if (chapters.episodeWavSha256 && sha256File(path.join(dir, 'episode_full.wav')) !== chapters.episodeWavSha256) throw new Error('episode_full.wav가 chapters.json과 다른 소리입니다 — 합본 단계를 다시 하세요.');
  const segs = readJson(path.join(dir, 'speaker_segments.json'), []);
  const sheet = readJson(path.join(dir, 'cue_sheet.json'), { cues: [] });
  const main = buildRenderManifest16x9({ episodeDir: dir, chapters, speakerSegments: segs, cueSheet: sheet });
  const errs = validateRenderManifest(main);
  if (errs.length) throw new Error(`16x9 매니페스트 오류: ${errs.join(', ')}`);
  const manifestFile = path.join(dir, 'render_manifest.json');
  writeJsonAtomic(manifestFile, main);
  // 렌더러가 읽는 파일에는 계약 칸만 두고, 어느 합본에서 나왔는지는 옆 파일에 적는다.
  writeJsonAtomic(path.join(dir, 'render_manifest.meta.json'), { audioWavSha256: chapters.episodeWavSha256 ?? null, renderManifestSha256: sha256File(manifestFile) });
  const shorts = [];
  for (const h of readJson(path.join(dir, 'highlights.json'), [])) {
    let s;
    try { s = buildShortsManifest({ episodeDir: dir, highlight: h, sentences: readJson(path.join(dir, 'sentences.json')), cuesKo: readJson(path.join(dir, 'cues_ko.json')), speakerSegments: segs,
      assets: readJson(path.join(dir, 'assets_manifest.json'), { assets: [] }).assets, chapters });
    } catch (error) {
      if (error.code !== 'SHORT_DURATION') throw error;
      log(`⚠ ${h.id} 쇼츠를 건너뜁니다: ${error.message}`);
      continue;
    }
    const e = validateRenderManifest(s.manifest);
    if (e.length) throw new Error(`${h.id} 매니페스트 오류: ${e.join(', ')}`);
    shorts.push({ id: h.id, publishBlockedReason: s.publishBlockedReason });
  }
  writeJsonAtomic(path.join(dir, 'shorts', 'shorts.json'), shorts);
  log(`render_manifest.json · 쇼츠 ${shorts.length}편`);
  return 0;
}

function buildPackage(dir, o, { log, probeDuration = probeVideoDuration }) {
  // 발행을 막을지 가리는 파일이 하나라도 없거나 꼴이 틀리면 통과로 치지 않고 멈춘다.
  const gate = (name, step) => {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) throw new Error(`${name}이 없습니다 — ${step} 단계를 먼저 마치세요.`);
    return readJson(file);
  };
  const chapters = gate('chapters.json', '합본');
  const sheet = gate('cue_sheet.json', '큐시트');
  if (!Array.isArray(sheet?.cues) || !('publishBlockedReason' in sheet)) throw new Error('cue_sheet.json에 발행 판정이 없습니다 — 큐시트 단계를 다시 하세요.');
  // 소리 · 브리프 · 사실 판정 · 큐시트 · 영어 자막 · 렌더 매니페스트가 모두 같은 합본에서 나왔는지 지문으로 본다.
  if (chapters.verdict?.status !== 'ok') throw new Error('chapters.json에 분량 통과 판정이 없습니다 — 합본 단계를 다시 하세요.');
  const verdictFile = path.join(dir, 'assembly_verdict.json');
  if (fs.existsSync(verdictFile)) {
    const v = readJson(verdictFile);
    if (v.status !== 'ok' || v.episodeWavSha256 !== chapters.episodeWavSha256) throw new Error('assembly_verdict.json이 지금 합본의 통과 판정이 아닙니다 — 합본 단계를 다시 하세요.');
  }
  const stateFile = path.join(dir, 'episode_state.json');
  if (fs.existsSync(stateFile)) {
    const now = loadEpisodeState(stateFile).corners, made = chapters.corners;
    if (now.length !== made.length || made.some((c) => { const s = now.find((x) => x.index === c.index); return !s || s.state !== 'normalized' || s.wavSha256 !== c.wavSha256; })) {
      throw new Error('코너 소리가 합본한 뒤 바뀌었습니다 — 합본 단계를 다시 하세요.');
    }
  }
  const wavFile = path.join(dir, 'episode_full.wav');
  if (!fs.existsSync(wavFile)) throw new Error('episode_full.wav가 없습니다 — 합본 단계를 먼저 마치세요.');
  const wavSha = chapters.episodeWavSha256;
  const same = (value, name, step) => { if (!value || value !== wavSha) throw new Error(`${name}이 지금 합본과 다른 소리에서 나왔습니다 — ${step} 단계를 다시 하세요.`); };
  same(sha256File(wavFile), 'episode_full.wav', '합본');
  same(sheet.episodeWavSha256, 'cue_sheet.json', '큐시트');
  const briefFile = path.join(dir, 'brief.json');
  if (fs.existsSync(briefFile) && chapters.briefSha256 !== sha256File(briefFile)) throw new Error('brief.json이 합본 뒤 바뀌었습니다 — 합본 단계부터 다시 하세요.');
  // 자막 잠금 안에서 한 번에 읽고 검사한다. 묶음에는 파일이 아니라 검사한 본문을 넘겨, 뒤이어 파일이 바뀌어도 섞이지 않는다.
  const { koText, enText, enQaBlocked, facts } = withFileLockSync(path.join(dir, 'subtitles.lock'), 'subtitles-pkg', () => {
    const facts = gate('fact_mismatch.json', '자막');
    if (typeof facts?.hasFactMismatch !== 'boolean') throw new Error('fact_mismatch.json에 hasFactMismatch 판정이 없습니다 — 자막 단계를 다시 하세요.');
    same(facts.episodeWavSha256, 'fact_mismatch.json', '자막');
    const koSrt = path.join(dir, 'subtitles-ko.srt');
    const koMeta = gate('subtitles-ko.meta.json', '자막');
    same(koMeta.episodeWavSha256, 'subtitles-ko.srt', '자막');
    if (!fs.existsSync(koSrt)) throw new Error('한국어 자막 파일 없음 — 자막 단계를 먼저 마치세요.');
    const koBuf = fs.readFileSync(koSrt);
    if (koMeta.koSrtSha256 !== sha256(koBuf)) throw new Error('subtitles-ko.srt가 만든 뒤 바뀌었습니다 — 자막 단계를 다시 하세요.');
    if (facts.koSrtSha256 && facts.koSrtSha256 !== koMeta.koSrtSha256) throw new Error('fact_mismatch.json이 지금 한국어 자막과 다른 판본에서 나왔습니다 — 자막 단계를 다시 하세요.');
    const enMeta = gate('subtitles-en.meta.json', '자막(--번역파일)');
    same(enMeta.episodeWavSha256, 'subtitles-en.srt', '자막(--번역파일)');
    const enSrt = path.join(dir, 'subtitles-en.srt');
    if (!fs.existsSync(enSrt)) throw new Error('영어 자막 파일 없음 — 자막(--번역파일) 단계를 먼저 마치세요.');
    const enBuf = fs.readFileSync(enSrt);
    if (enMeta.enSrtSha256 !== sha256(enBuf)) throw new Error('subtitles-en.srt가 만든 뒤 바뀌었습니다 — 자막(--번역파일) 단계를 다시 하세요.');
    if (enMeta.koSrtSha256 && enMeta.koSrtSha256 !== koMeta.koSrtSha256) throw new Error('subtitles-en.srt가 지금 한국어 자막과 다른 판본에서 나왔습니다 — 자막 단계를 다시 하세요.');
    // 점검이 필요한 자동 번역 자막은 비공개 초안으로만 묶는다. 수동 번역으로 바꾸면 판정이 없어져 풀린다.
    const enQa = enMeta.translationSource === 'hf_auto' ? readJson(path.join(dir, 'subtitles-en.qa.json'), null) : null;
    const enQaBlocked = enMeta.qaVerdict === 'review_needed' || (enQa?.enSrtSha256 === enMeta.enSrtSha256 && enQa?.verdict === 'review_needed') ? 'en_subtitle_qa_review_needed' : null;
    return { koText: koBuf.toString('utf8'), enText: enBuf.toString('utf8'), enQaBlocked, facts };
  });
  const manifestFile = path.join(dir, 'render_manifest.json');
  if (fs.existsSync(manifestFile)) {
    const meta = gate('render_manifest.meta.json', '매니페스트');
    same(meta.audioWavSha256, 'render_manifest.json', '매니페스트');
    if (meta.renderManifestSha256 && meta.renderManifestSha256 !== sha256File(manifestFile)) throw new Error('render_manifest.json이 만든 뒤 바뀌었습니다 — 매니페스트 단계를 다시 하세요.');
  }
  const hasHighlights = readJson(path.join(dir, 'highlights.json'), []).length > 0;
  const shorts = hasHighlights ? gate(path.join('shorts', 'shorts.json'), '매니페스트') : readJson(path.join(dir, 'shorts', 'shorts.json'), []);
  const durationSec = chaptersDurationSec(chapters);
  if (!(durationSec > 0)) throw new Error('chapters.json에 전체 길이가 없습니다 — 합본 단계를 다시 하세요.');
  if (durationSec < DURATION_LIMITS.minSec || durationSec > DURATION_LIMITS.maxSec) throw new Error(`전체 길이 ${(durationSec / 60).toFixed(1)}분이 35~60분 밖입니다 — 합본 단계를 다시 하세요.`);
  const defaultVideo = path.join(dir, 'render', 'episode_16x9.mp4');
  const videoPath = o['--영상'] ? path.resolve(o['--영상']) : fs.existsSync(defaultVideo) ? defaultVideo : null;
  if (o['--영상'] && fs.existsSync(videoPath)) {
    const sec = probeDuration(videoPath);
    if (sec !== null && !(Math.abs(sec - durationSec) <= 2)) throw new Error(`--영상 파일 길이(${Number.isFinite(sec) ? `${sec.toFixed(1)}초` : '읽을 수 없음'})가 이 회차(${durationSec.toFixed(1)}초)와 맞지 않습니다 — 다른 회차 영상인지 확인하세요.`);
  }
  const info = readJson(path.join(dir, '발행정보.json'));
  const chaptersKo = fs.readFileSync(path.join(dir, 'youtube_chapters.txt'), 'utf8');
  const shortsBlocked = shorts.some((s) => s.publishBlockedReason);
  const r = buildPublishBundle({
    outRoot: path.join(dir, '발행'), title: info.title, description: composeDescription(info.intro, chaptersKo),
    en: { title: info.en.title, description: composeDescription(info.en.intro, info.en.chapters) },
    srtKo: koText, srtEn: enText, durationSec,
    videoPath, thumbnailPath: o['--썸네일'] ? path.resolve(o['--썸네일']) : null,
    hasFactMismatch: !!facts.hasFactMismatch, publishBlockedReason: [sheet.publishBlockedReason || (shortsBlocked ? 'unverified_tier2_assets' : null), enQaBlocked].filter(Boolean).join(', ') || null, draft: !!o['--초안'],
  });
  if (!videoPath) log('⚠ 영상 파일이 없어 묶음에 넣지 못했습니다 — 렌더한 뒤 다시 하거나 --영상으로 지정하세요.');
  log(`${r.draft ? '비공개 초안' : '발행'} 묶음 → ${r.dir}${r.reasons.length ? ` (보류 사유 ${r.reasons.join(', ')})` : ''}\n다음: node tools/sns-발행.js --준비 ${path.relative(process.cwd(), path.dirname(r.dir))}`);
  return 0;
}

export async function main(argv = process.argv.slice(2), deps = {}) {
  const [cmd, ...rest] = argv;
  const log = deps.log || console.log;
  if (!cmd || !commands[cmd] || rest.includes('--도움') || rest.includes('--help')) {
    const out = [];
    for (const l of fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1)) { if (l.startsWith('//')) out.push(l.replace(/^\/\/ ?/, '')); else break; }
    log(out.join('\n'));
    return cmd && !commands[cmd] ? 1 : 0;
  }
  return commands[cmd](parseArgs(rest), { log, ...deps });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`\n❌ ${e.message}\n`); process.exitCode = 1; });
}
