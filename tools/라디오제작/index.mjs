#!/usr/bin/env node
// SYNK 브리핑 롱폼 AI 토론 라디오 — PC 오케스트레이션 CLI(설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md v4).
//   node tools/라디오제작/index.mjs 브리프 <수집 내보내기.json|.md …> --회차 <폴더> [--수집일 YYYY-MM-DD] [--예비 [--덮어쓰기]]
//       [--피드백 <지난 회차 폴더|next_brief_feedback.json>]   지난 회차 지루함 지도의 진행 템포 보정을 00 진행 안내 끝에 덧붙인다(사실 기준표는 그대로)
//       --피드백을 주거나 바꾸면 00 진행 안내가 달라져 코너 briefHash가 새로 계산된다(이미 만든 노트북 코너는 다시 만들어야 한다).
//       --피드백 파일이 없거나 깨졌거나 스키마가 다르면 경고로 넘기지 않고 멈춘다. 안내 문장은 파일의 글이 아니라 검증된 플래그로 코드 표에서 다시 짓는다.
//   node tools/라디오제작/index.mjs 노트북 <회차> [--재시도초기화]  ego Notebook 코너 생성 · 받기 · 정규화(재개 가능)
//   node tools/라디오제작/index.mjs 합본 <회차> [--예비추가] [--최소분 N]  episode_full.wav/.m4a · chapters.json · 35~60분 판정(--최소분이면 N~60분)
//   node tools/라디오제작/index.mjs 입체화 <회차> [--패닝 0.08] [--덮어쓰기|--강제덮어쓰기]   화자별 미세 좌우 배치(L8 · R8) + 음량 균형 → episode_spatial.wav · spatial_report.json
//       --덮어쓰기면 episode_full.wav도 바꾼다. chapters.json · 자막 메타 · 큐시트가 이미 원본 지문에 묶여 있으면 거부하고, --강제덮어쓰기만 통과한다
//       (그 뒤 합본 이후 단계를 다시 해야 한다). 처음 바꿀 때 원본을 episode_full.orig.wav로 남기고 늘 그 원본에서 다시 만들어 몇 번 돌려도 결과가 같다.
//       단, episode_full.wav가 spatial_report.json의 replacedSha256과 다르면(재합본) 낡은 백업이므로 새 음원으로 다시 백업한다.
//   node tools/라디오제작/index.mjs 지루함지도 <회차> [--구간초 60]   1분 단위 지루함 점수 → boredom_map.json · next_brief_feedback.json(다음 회차 브리프 --피드백으로 쓴다)
//   node tools/라디오제작/index.mjs 자막 <회차> [--번역파일 en.json] [--영어자동|--영어자동끄기] [--허깅페이스안씀] Scribe v2 · 화자 정렬 · fact_mismatch · srt · 챕터 · 하이라이트
//       [--자동번역 [--번역모델 고품질|빠름]]                        빈 줄을 모두 옮겨야 성공. 실패하면 옮긴 묶음을 남기고 멈춘다
//   node tools/라디오제작/index.mjs 발행정보 <회차> [--제목 <글>] [--소개 <글>] [--자동번역 [--번역모델 …]] [--덮어쓰기]   발행정보.json(쇼츠 칸이 비면 쇼츠 제목 · 요약도)
//   node tools/라디오제작/index.mjs 자료받기 <회차>               assets_manifest.json · SSRF 방어 받기 · 정규화
//   node tools/라디오제작/index.mjs 큐시트 <회차>                 cue_sheet.json
//   node tools/라디오제작/index.mjs 매니페스트 <회차> [--클래식]   render_manifest.json(16x9, 기본 실사 스튜디오 studio3d) · shorts/*_render_manifest.json(9x16, 세로 플레이트가 있으면 studio3d)
//   node tools/라디오제작/index.mjs 렌더 <회차> [--인코더 auto|nvenc|x264] [--미리보기없음] [--쇼츠제외] [--덮어쓰기] [--바이너리 <경로>] [--시간제한분 <분>] [--인트로없음] [--장작소리없음] [--인트로나레이션없음 | --인트로나레이션 <문구>] [--원격 [--로컬대체]]
//       studio3d 명세면 7.2초 회차 인트로 + 장작불 소리를 붙이고 자막 · 챕터는 패키지에서 +6.75초 민다
//       --원격(또는 SYNK_RADIO_REMOTE=1)이면 몸통 렌더를 일꾼 서버(32코어 · x264)에서 하고 지문을 대조해 받아 온다. --로컬대체면 서버를 못 쓸 때 이 PC에서 한다
//   node tools/라디오제작/index.mjs 영상검수 <회차> [--영상 <mp4>]   본편 자막 표본, 줄바꿈, 돌리 글자 크기와 도입부 전환을 확인합니다.
//   node tools/라디오제작/index.mjs 패키지 <회차> [--초안] [--영상 <mp4>] [--쇼츠제외] [--본편영상ID <id>]   --영상이 없으면 render/episode_16x9.mp4 · 발행/01-synkbrief-youtube(원고.json · subtitles-ko/en.srt)
//       렌더된 쇼츠가 있으면 발행/02~04-synkbrief-youtube-hlN(원고.json · video.mp4 · subtitles-en.srt)도 만든다. 본편 영상 ID가 있으면 설명에 본편 시각 링크를 넣는다
//   node tools/라디오제작/index.mjs 전체실행 <회차> [--카드 <파일…>] [--수집일 YYYY-MM-DD] [--자동번역] [--인코더 …] [--초안] [--예비추가] [--렌더생략] [--덮어쓰기] [--클래식] [--인트로없음] [--장작소리없음] [--인트로나레이션없음 | --인트로나레이션 <문구>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeJsonAtomic, writeFileAtomic, sha256, sha256File, withFileLock, withFileLockSync, runFfprobe, renameWithRetry } from './lib/공용.mjs';
import { readCollection, writeEpisodeBrief, RESERVE_CORNER, officialKeyFacts } from './lib/브리프.mjs';
import { createEpisodeState, loadEpisodeState, saveEpisodeState, addReserveCorner, applyBriefToState, withEpisodeLock, runEpisodeCorners, createEgoRunner } from './lib/노트북.mjs';
import { normalizeCorner, assembleEpisode, DURATION_LIMITS } from './lib/합본.mjs';
import { runSubtitles, readElevenKey, chaptersDurationSec, translateCues, toSrt, hasManualEnglish, writeEnglishSubtitles } from './lib/자막.mjs';
import { createHfSpaceFallback, isHfDisabled, isPrivatePath, translateBatchWithHf, maskSecrets } from './lib/허깅페이스연동.mjs';
import { translateCuesWithHf, translatePublishInfoWithHf, sameChapterTimes, clipTitle, isUsableEnglish, TRANSLATE_MODELS, generateShortsMetaWithHf, fallbackShortMeta, generateFriendlyDisplayWithHf, fallbackFriendlyDisplay, FRIENDLY_TITLE_TAIL, FRIENDLY_POINT_MAX } from './lib/번역.mjs';
import { inspectLongform } from './lib/영상검수.mjs';
import { checkToolVersion } from './lib/도구판.mjs';
import { renderEpisode, ENCODERS } from './lib/렌더.mjs';
import { renderEpisodeRemote, remoteRequested, fallbackRequested } from './lib/원격렌더.mjs';
import { initAssetsManifest, fetchAssets, normalizeBroll, buildCueSheet } from './lib/자료큐시트.mjs';
import { buildRenderManifest16x9, buildShortsManifest, validateRenderManifest, buildPublishBundle, buildShortPublishBundle, sliceSrt, composeDescription, EN_REVIEW_HINT, shiftSrt, shiftChapterDescription } from './lib/발행패키지.mjs';
import { resolveStudioAssets } from './스튜디오/경로.mjs';
import { spatializeRadioAudio, DEFAULT_PAN_AMOUNT, MAX_PAN_AMOUNT } from './lib/음향입체화.mjs';
import { analyzeBoredomMap, buildNextBriefFeedback, loadLatestBoredomFeedback } from './lib/지루함지도.mjs';

const FLAGS = new Set(['--예비', '--예비추가', '--초안', '--재시도초기화', '--영어자동', '--영어자동끄기', '--허깅페이스안씀', '--자동번역', '--덮어쓰기', '--강제덮어쓰기', '--미리보기없음', '--쇼츠제외', '--렌더생략', '--클래식', '--인트로없음', '--장작소리없음', '--인트로나레이션없음', '--승인자료만', '--원격', '--로컬대체', '--도움', '--help']);
const VALUES = new Set(['--회차', '--수집일', '--번역파일', '--영상', '--썸네일', '--번역모델', '--제목', '--소개', '--인코더', '--바이너리', '--시간제한분', '--인트로나레이션', '--본편영상ID', '--피드백', '--패닝', '--구간초', '--최소분']);
const LISTS = new Set(['--카드']); // 다음 깃발이 나올 때까지 여러 값을 받는다
/** 합본 --최소분: 없으면 기본 35분(DURATION_LIMITS.minSec), 있으면 1 이상 60 미만의 유한한 수만 받는다. */
export function parseMinMinutes(value) {
  if (value === undefined) return DURATION_LIMITS.minSec / 60;
  const n = typeof value === 'number' ? value : (String(value).trim() === '' ? NaN : Number(value));
  if (!Number.isFinite(n) || n < 1 || n >= 60) throw new Error(`--최소분은 1 이상 60 미만의 숫자여야 합니다(받은 값: ${value}).`);
  return n;
}
export function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (FLAGS.has(a)) o[a] = true;
    else if (VALUES.has(a)) { if (!argv[i + 1]) throw new Error(`${a} 뒤에 값이 필요합니다.`); o[a] = argv[++i]; }
    else if (LISTS.has(a)) {
      o[a] = o[a] || [];
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) o[a].push(argv[++i]);
      if (!o[a].length) throw new Error(`${a} 뒤에 값이 필요합니다.`);
    } else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else o._.push(a);
  }
  return o;
}

const episodeOf = (o) => { const d = o['--회차'] || o._[0]; if (!d) throw new Error('회차 폴더가 필요합니다.'); return path.resolve(d); };
const modelOf = (o) => {
  const model = o['--번역모델'] || '빠름';
  if (!TRANSLATE_MODELS.includes(model)) throw new Error(`--번역모델은 ${TRANSLATE_MODELS.join(' · ')} 중 하나입니다: ${model}`);
  return model;
};
const encoderOf = (o) => {
  const encoder = o['--인코더'] || 'auto';
  if (!ENCODERS.includes(encoder)) throw new Error(`--인코더는 ${ENCODERS.join(' · ')} 중 하나입니다: ${encoder}`);
  return encoder;
};
const assertTranslateFlags = (o) => { if (o['--자동번역'] && o['--영어자동']) throw new Error('--자동번역과 --영어자동은 함께 쓸 수 없습니다 — 하나만 주세요.'); };
/** --자동번역을 부르기 전 검사. 번역을 껐는데 몰래 보내지 않는다. */
const assertAutoTranslate = (o) => {
  if (o['--영어자동끄기'] || o['--허깅페이스안씀']) throw new Error('--자동번역은 --영어자동끄기 · --허깅페이스안씀과 함께 쓸 수 없습니다.');
  if (isHfDisabled()) throw new Error('SYNK_HF_DISABLE이 켜져 있어 --자동번역을 쓸 수 없습니다.');
};
/** 렌더의 인트로 나레이션 선택: --인트로나레이션없음이면 끄고, --인트로나레이션 <문구>면 그 문구로 말한다(기본은 제목으로 자동). */
export const introNarrationOf = (o) => {
  const text = String(o['--인트로나레이션'] ?? '').replace(/\s+/g, ' ').trim();
  if (o['--인트로나레이션없음'] && text) throw new Error('--인트로나레이션없음과 --인트로나레이션은 함께 쓸 수 없습니다 — 하나만 주세요.');
  if (o['--인트로나레이션'] !== undefined && !text) throw new Error('--인트로나레이션 뒤에 말할 문구가 필요합니다.');
  return { withIntroNarration: o['--인트로나레이션없음'] ? false : 'auto', introMeta: text ? { narrationText: text } : null };
};
const timeoutOf = (o) => {
  if (o['--시간제한분'] === undefined) return undefined;
  const min = Number(o['--시간제한분']);
  if (!(min > 0 && min <= 24 * 60)) throw new Error(`--시간제한분은 0보다 크고 1440 이하인 분입니다: ${o['--시간제한분']}`);
  return Math.ceil(min * 60000);
};
/** 회차 폴더나 코너 소리가 개인 자료 경로인가. */
const isPrivateEpisode = (dir, corners) => [dir, ...corners.filter((c) => c.wavPath).map((c) => path.resolve(dir, c.wavPath))].some((p) => isPrivatePath(p));
const defaultVideoOf = (dir) => path.join(dir, 'render', 'episode_16x9.mp4');
const renderMetaOf = (dir) => path.join(dir, 'render', 'episode_16x9.meta.json');
const normalizedCorners = (dir) => loadEpisodeState(path.join(dir, 'episode_state.json')).corners;
const briefCards = (dir) => fs.readdirSync(path.join(dir, 'brief')).map((d) => path.join(dir, 'brief', d, 'corner.json')).filter((f) => fs.existsSync(f)).map((f) => readJson(f).card);

export const commands = {
  async 브리프(o, { log }) {
    const dir = path.resolve(o['--회차'] || '');
    if (!o['--회차']) throw new Error('--회차 <폴더>가 필요합니다.');
    const cards = [], rejected = [];
    for (const f of o._) { const r = readCollection(path.resolve(f)); cards.push(...r.cards); rejected.push(...r.rejected.map((x) => ({ file: f, ...x }))); }
    // 사용자가 --피드백을 명시했으면 없거나 깨진 파일을 경고로 넘기지 않고 멈춘다(fail-closed).
    const pacingFeedback = o['--피드백'] ? loadLatestBoredomFeedback(path.resolve(o['--피드백']), { strict: true }) : null;
    if (pacingFeedback) log(`지난 회차 리듬 되먹임을 진행 안내에 덧붙입니다(늘어진 구간 ${pacingFeedback.hotspotMinutes.length}곳).`);
    const stateFile = path.join(dir, 'episode_state.json');
    const { brief, reset } = await withEpisodeLock(dir, `brief-${process.pid}`, async () => {
      const previous = readJson(path.join(dir, 'brief.json'), null);
      const made = writeEpisodeBrief(dir, cards, { collectedAt: o['--수집일'] || null, reserve: !!o['--예비'], overwrite: !!o['--덮어쓰기'], ...(pacingFeedback ? { pacingFeedback } : {}) });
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
  async 입체화(o, { log }) {
    const dir = episodeOf(o);
    const panAmount = o['--패닝'] === undefined ? DEFAULT_PAN_AMOUNT : Number(o['--패닝']);
    if (!(Number.isFinite(panAmount) && panAmount >= 0 && panAmount <= MAX_PAN_AMOUNT)) throw new Error(`--패닝은 0 이상 ${MAX_PAN_AMOUNT} 이하의 수입니다: ${o['--패닝']}`);
    const force = !!o['--강제덮어쓰기'];
    const replace = force || !!o['--덮어쓰기'];
    // 합본 · 렌더 · 다른 입체화와 같은 회차 잠금을 쥐고 한다(읽는 도중 episode_full.wav가 바뀌지 않게).
    const { r, replacedEpisodeFull, sourceFile } = await withEpisodeLock(dir, `spatial-${process.pid}`, async () => {
      const wav = path.join(dir, 'episode_full.wav');
      const orig = path.join(dir, 'episode_full.orig.wav');
      const segFile = path.join(dir, 'speaker_segments.json');
      if (!fs.existsSync(wav)) throw new Error('episode_full.wav가 없습니다 — 합본 단계부터 하세요.');
      if (!fs.existsSync(segFile)) throw new Error('speaker_segments.json이 없습니다 — 자막 단계부터 하세요.');
      if (replace && !force) {
        const bound = ['chapters.json', 'subtitles-ko.meta.json', 'cue_sheet.json'].filter((f) => fs.existsSync(path.join(dir, f)));
        if (bound.length) throw new Error('chapters.json/자막이 원본 episode_full.wav 해시에 묶여 있어 --덮어쓰기를 막았습니다. 해시를 깨지 않으려면 --덮어쓰기 없이 episode_spatial.wav를 쓰거나, 합본 이후 단계를 다시 돌릴 때만 --강제덮어쓰기를 주세요.');
      }
      // episode_full.orig.wav는 지금 episode_full.wav가 '우리가 바꿔 넣은 그 파일'(직전 보고의 replacedSha256)일 때만 원본으로 믿는다.
      // 그 사이 합본을 다시 돌려(예비 코너 추가 등) episode_full.wav가 바뀌었다면 낡은 백업이므로 새 음원을 원본으로 삼는다.
      const reportFile = path.join(dir, 'spatial_report.json');
      let prevReplacedSha = null;
      let prevPendingSha = null;
      try {
        const prev = readJson(reportFile);
        prevReplacedSha = (typeof prev?.replacedSha256 === 'string' && prev.replacedSha256)
          || (prev?.replacedEpisodeFull === true && typeof prev.episodeFullSha256 === 'string' ? prev.episodeFullSha256 : null);
        prevPendingSha = typeof prev?.pendingReplacedSha256 === 'string' && prev.pendingReplacedSha256 ? prev.pendingReplacedSha256 : null;
      } catch { prevReplacedSha = null; prevPendingSha = null; }
      const currentSha = sha256File(wav);
      const origExists = fs.existsSync(orig);
      const origTrusted = origExists && ((!!prevReplacedSha && currentSha === prevReplacedSha) || (!!prevPendingSha && currentSha === prevPendingSha));
      if (replace && !origTrusted) {
        // 처음 바꿀 때(또는 백업이 낡았을 때) 지금 원본을 남긴다. 이후 입력은 늘 이 원본이라 몇 번을 돌려도 패닝 · 리미터가 겹쳐 걸리지 않는다.
        const tmp = `${orig}.${process.pid}.tmp`;
        try { fs.copyFileSync(wav, tmp); renameWithRetry(tmp, orig); } finally { fs.rmSync(tmp, { force: true }); }
        if (origExists) log('ℹ episode_full.wav가 마지막 입체화 뒤에 바뀌어(재합본) episode_full.orig.wav를 새 음원으로 다시 백업했습니다.');
      }
      const input = replace || origTrusted ? orig : wav;
      const outPath = path.join(dir, 'episode_spatial.wav');
      const made = spatializeRadioAudio({ wavPath: input, segments: readJson(segFile), outPath, panAmount });
      // 이번에 바꾸지 않아도 episode_full.wav가 여전히 예전에 바꿔 넣은 그 파일이면 그 지문을 이어 적는다(다음 --강제덮어쓰기가 원본을 믿을 수 있게).
      let report = { ...made, sourceFile: path.basename(input), replacedEpisodeFull: false, replacedSha256: origTrusted ? (prevReplacedSha || prevPendingSha) : null };
      if (replace) {
        const origSha = sha256File(orig);
        // 교체 직전에 예정 해시를 먼저 저장해, 교체 직후 최종 보고서 저장이 실패해도 다음 재시도가 원본 백업을 잃지 않게 한다.
        writeJsonAtomic(reportFile, { ...report, pendingReplacedSha256: made.outSha256, originalFile: path.basename(orig), originalSha256: origSha });
        const tmp = `${wav}.${process.pid}.tmp`;
        try { fs.copyFileSync(outPath, tmp); renameWithRetry(tmp, wav); } finally { fs.rmSync(tmp, { force: true }); }
        // 바뀐 episode_full.wav의 실제 지문을 잠금 안에서 다시 잰다.
        const replacedSha256 = sha256File(wav);
        report = { ...report, replacedEpisodeFull: true, replacedSha256, episodeFullSha256: replacedSha256, originalFile: path.basename(orig), originalSha256: origSha };
      }
      writeJsonAtomic(reportFile, report);
      return { r: made, replacedEpisodeFull: report.replacedEpisodeFull, sourceFile: report.sourceFile };
    });
    const fmt = (m) => Object.entries(m.speakers).map(([id, x]) => `${id} ${x.rmsDb ?? '-'}dB`).join(' / ');
    log(`입체화 완료: ${r.outFile} · 패닝 ±${panAmount} · 화자 ${Object.entries(r.speakerMap).map(([id, x]) => `${id}(pan ${x.pan}, ${x.gainDb >= 0 ? '+' : ''}${x.gainDb}dB)`).join(' · ')}`);
    log(`  전: ${fmt(r.before)} (차 ${r.before.imbalanceDb}dB) → 후: ${fmt(r.after)} (차 ${r.after.imbalanceDb}dB) · 최고 ${r.peakDbfs} dBFS`);
    if (replacedEpisodeFull) log('⚠ episode_full.wav를 바꿨습니다. 소리 지문이 달라졌으니 자막 · 큐시트 · 매니페스트 단계를 다시 하세요.');
    return 0;
  },
  async 지루함지도(o, { log }) {
    const dir = episodeOf(o);
    const windowSec = o['--구간초'] === undefined ? 60 : Number(o['--구간초']);
    if (!(Number.isFinite(windowSec) && windowSec >= 10)) throw new Error(`--구간초는 10 이상의 수입니다: ${o['--구간초']}`);
    const wav = path.join(dir, 'episode_full.wav');
    const map = analyzeBoredomMap({ sentences: readJson(path.join(dir, 'sentences.json')), wavPath: fs.existsSync(wav) ? wav : null, windowSec });
    const feedback = buildNextBriefFeedback(map, { sourceEpisode: path.basename(dir) });
    writeJsonAtomic(path.join(dir, 'boredom_map.json'), map);
    writeJsonAtomic(path.join(dir, 'next_brief_feedback.json'), feedback);
    log(`지루함 지도: ${map.minutes.length}구간 · 평균 ${map.summary.meanScore}점 · 최고 ${map.summary.maxScore}점 · 늘어진 구간 ${feedback.hotspotMinutes.map((m) => `${m.label}(${m.boredomScore})`).join(' ') || '없음'}${map.wavFile ? '' : ' · 파형 없이 원고만'}`);
    log(`다음 회차 진행 보정 ${feedback.pacingRules.length}줄 → next_brief_feedback.json (브리프 --피드백 ${path.relative(process.cwd(), dir) || '.'})`);
    return 0;
  },
  async 노트북(o, { log, runner, normalize }) {
    const dir = episodeOf(o);
    const r = await runEpisodeCorners({ episodeDir: dir, runner: runner || createEgoRunner({ baseDir: dir }), normalize: normalize || ((src, dst) => normalizeCorner(src, dst)), resetFailed: !!o['--재시도초기화'], log: (x) => log(JSON.stringify(x)), notify: (x) => log(`⚠ 코너 ${x.corner} 재시도 상한: ${x.reason}`) });
    log(`노트북 ${r.status}`);
    return r.status === 'ok' ? 0 : 1;
  },
  async 합본(o, { log }) {
    const dir = episodeOf(o);
    const custom = o['--최소분'] !== undefined;
    const minMin = parseMinMinutes(o['--최소분']); // 없으면 35(DURATION_LIMITS.minSec)
    const stateFile = path.join(dir, 'episode_state.json');
    const state = loadEpisodeState(stateFile);
    const pending = state.corners.filter((c) => c.state !== 'normalized');
    if (pending.length) throw new Error(`정규화 안 된 코너: ${pending.map((c) => c.index).join(', ')} — 노트북 단계부터 마치세요.`);
    const corners = state.corners.map((c) => ({ ...c, wavPath: path.join(dir, c.wavPath) }));
    const r = assembleEpisode(custom ? { corners, outDir: dir, limits: { minSec: minMin * 60 } } : { corners, outDir: dir });
    if (r.status === 'needs_reserve') {
      if (o['--예비추가']) {
        await withEpisodeLock(dir, `reserve-${process.pid}`, async () => {
          const fresh = loadEpisodeState(stateFile);
          addReserveCorner(fresh, RESERVE_CORNER).briefHash = readJson(path.join(dir, 'brief.json'), { corners: [] }).corners.find((c) => c.index === 5)?.briefHash ?? null;
          saveEpisodeState(stateFile, fresh);
        });
        log(`${(r.totalSec / 60).toFixed(1)}분 — ${minMin}분 미만이라 예비 5부를 더했습니다. 브리프 --예비 · 노트북을 다시 돌리세요.`);
      }
      else log(`${(r.totalSec / 60).toFixed(1)}분 — ${minMin}분 미만(needs_reserve). --예비추가로 5부를 붙이세요.`);
      return 2;
    }
    if (r.status === 'held_duration') { log(`${(r.totalSec / 60).toFixed(1)}분 — ${minMin}~60분 밖(held_duration). 자동 발행을 멈추고 사람 확인으로 보류합니다.`); return 2; }
    log(`합본 ${(r.totalSec / 60).toFixed(2)}분 → ${r.wavPath}`);
    return 0;
  },
  async 자막(o, { log = console.log, fetchImpl = fetch, key, budgetFile, hfFallback, hfTranslator, askImpl } = {}) {
    const dir = episodeOf(o);
    assertTranslateFlags(o);
    if (o['--영어자동'] && (o['--영어자동끄기'] || o['--허깅페이스안씀'])) throw new Error('--영어자동은 --영어자동끄기 · --허깅페이스안씀과 함께 쓸 수 없습니다.');
    if (o['--영어자동'] && o['--번역파일']) throw new Error('--영어자동은 --번역파일과 함께 쓸 수 없습니다.');
    if (o['--영어자동'] && isHfDisabled()) throw new Error('SYNK_HF_DISABLE이 켜져 있어 --영어자동을 쓸 수 없습니다.');
    let autoTranslate = !!o['--자동번역'] && !o['--번역파일'];
    if (autoTranslate) assertAutoTranslate(o);
    const translateModel = modelOf(o);
    // 시험 중에는 주입하거나 깃발을 준 것만 쓴다(실제 허깅페이스를 부르지 않게).
    const hfDefault = !o['--허깅페이스안씀'] && !isHfDisabled() && !process.env.NODE_TEST_CONTEXT;
    let autoEnglish = !autoTranslate && !o['--번역파일'] && !!(hfTranslator || o['--영어자동'] || (hfDefault && !o['--영어자동끄기']));
    const unfinished = normalizedCorners(dir).filter((c) => !c.wavPath);
    if (unfinished.length) throw new Error(`정규화 안 된 코너: ${unfinished.map((c) => c.index).join(', ')} — 노트북과 합본부터 마치세요.`);
    const corners = normalizedCorners(dir).map((c) => ({ ...c, wavPath: path.resolve(dir, c.wavPath) }));
    // 회차 폴더나 코너 하나라도 개인 자료면 받아쓰기 안전망도 로컬만 쓰고, 영어 번역도 보내지 않는다.
    const privateEpisode = isPrivateEpisode(dir, corners);
    const fallbackTranscriber = hfFallback || (hfDefault ? createHfSpaceFallback({ forceLocal: privateEpisode }) : null);
    if ((autoEnglish || autoTranslate) && privateEpisode) {
      autoEnglish = autoTranslate = false;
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
    if (autoTranslate) translator = createTodoTranslator({ todoFile, glossary, model: translateModel, askImpl, log });
    const brief = readJson(path.join(dir, 'brief.json'), { corners: [] });
    const keywords = brief.corners.flatMap((c) => String(c.motion || '').split(/\s+/).filter((w) => w.length >= 2)).slice(0, 40);
    let elevenKey = key;
    if (!elevenKey) {
      try { elevenKey = readElevenKey(); } catch (error) {
        if (!fallbackTranscriber || error.code !== 'ELEVEN_KEY_MISSING') throw error;
        elevenKey = null; // 안전망이 이어받는다
      }
    }
    const r = await runSubtitles({ episodeDir: dir, corners, chapters, glossary, translator, translationSource: autoTranslate ? 'hf_auto' : 'manual', key: elevenKey, fetchImpl, keywords, ...(budgetFile ? { budgetFile } : {}),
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
      : review ? ` · 영어 자막 ${translator && !autoTranslate ? '번역 파일' : '자동 번역'}(⚠ 퀄리티 점검 필요 ${english.qa.issueCount}건 — 유호님 보고 필요)`
        : english.qa ? ' · 영어 자막 자동 번역 완료'
          : translator ? '' : ' · 영어 자막은 번역할줄.json을 채워 --번역파일로 다시';
    log(`자막 ${r.cues.length}줄 · 사실 불일치 ${r.facts.count}건${r.facts.hasFactMismatch ? '(발행 보류)' : ''} · 하이라이트 ${r.highlights.length}곳${summary}`);
    return 0;
  },
  async 발행정보(o, { log, askImpl } = {}) {
    const dir = episodeOf(o);
    const file = path.join(dir, '발행정보.json');
    let autoTranslate = !!o['--자동번역'];
    if (autoTranslate) assertAutoTranslate(o);
    const stateFile = path.join(dir, 'episode_state.json');
    if (autoTranslate && isPrivateEpisode(dir, fs.existsSync(stateFile) ? normalizedCorners(dir) : [])) {
      autoTranslate = false;
      log('⚠ 개인 자료 경로로 보이는 회차는 발행 문구를 번역기로 보내지 않습니다(영어는 직접 채우세요).');
    }
    const current = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
    const before = current();
    const old = before !== null && !o['--덮어쓰기'] ? readJson(file) : null;
    if (old && (!autoTranslate || hasEnglishInfo(old))) {
      // 본편 문구는 그대로 두고, 비어 있는 쇼츠 문구만 채운다.
      if (needsShortsInfo(dir, old)) {
        const shorts = keepMatchingShorts(old.shorts, await buildShortsInfo(dir, { autoTranslate, model: modelOf(o), askImpl, log }));
        if (current() !== before) { log('그사이 발행정보.json이 바뀌어 그대로 둡니다 — 발행정보 단계를 다시 하세요.'); return 0; }
        writeJsonAtomic(file, { ...old, shorts });
        log(`발행정보.json에 쇼츠 문구 ${shorts.length}편을 채웠습니다.`);
        return 0;
      }
      log('발행정보.json이 이미 있어 그대로 둡니다(새로 만들려면 --덮어쓰기).');
      return 0;
    }
    const model = modelOf(o);
    const chaptersFile = path.join(dir, 'youtube_chapters.txt');
    if (!fs.existsSync(chaptersFile)) throw new Error('youtube_chapters.txt가 없습니다 — 자막 단계를 먼저 하세요.');
    const chapters = fs.readFileSync(chaptersFile, 'utf8').replace(/\r\n/g, '\n').trim();
    const corners = readJson(path.join(dir, 'brief.json'), { corners: [] }).corners;
    const topics = corners.map((c) => c.motion || c.cardTitle).filter(Boolean);
    const first = topics[0] || corners[0]?.title;
    if (!old && !first && !o['--제목']) throw new Error('brief.json에서 제목으로 쓸 안건을 찾지 못했습니다 — 브리프를 먼저 쓰거나 --제목을 주세요.');
    // 이미 있는 한국어 문구는 그대로 두고 빠진 영어만 채운다.
    let title = old ? old.title : clipTitle(o['--제목'] || `${first} | SYNK 브리핑 AI 토론 라디오`);
    let intro = old ? old.intro ?? '' : o['--소개'] ?? ['SYNK 브리핑 AI 토론 라디오입니다.', ...(topics.length ? ['', '이번 회차에서 다루는 안건', ...topics.map((t) => `- ${t}`)] : [])].join('\n');
    // 새로 만들 때(--자동번역, 사람이 --제목 · --소개를 주지 않았을 때)는 대중용 쉬운 제목 · 부제 · 소개 · 코너 화면 글부터 짓는다(2026-12-06).
    let friendly = null;
    if (autoTranslate && !old && !o['--제목'] && o['--소개'] === undefined) {
      friendly = await buildFriendlyDisplay(dir, corners, { model, askImpl, log });
      if (friendly) { title = clipTitle(`${friendly.episodeTitle}${FRIENDLY_TITLE_TAIL}`); intro = friendly.intro; }
    }
    const friendlyFields = friendly ? { thumbSubtitle: friendly.thumbSubtitle, friendlyCorners: friendly.corners, friendlySource: friendly.source } : {};
    let info = old || { title, intro, chapters, ...friendlyFields };
    if (autoTranslate) {
      const glossary = readJson(path.join(dir, 'glossary.json'), {});
      const r = await translatePublishInfoWithHf({ title, intro, chaptersText: old && sameChapterTimes(old.chapters, chapters) ? old.chapters : chapters, glossary, model, askImpl }).catch((e) => { throw Object.assign(e, { message: maskSecrets(e.message) }); });
      const filled = Object.entries(old?.en ?? {}).filter(([, v]) => !blank(v));
      info = old ? { ...old, en: { ...r.en, ...Object.fromEntries(filled) } } : { title: r.title, intro: r.intro, chapters: r.chapters, en: r.en, ...friendlyFields };
      log(`발행 문구 영어 번역 · $${r.costUsd.toFixed(4)}`);
    }
    if (needsShortsInfo(dir, info)) info = { ...info, shorts: keepMatchingShorts(info.shorts, await buildShortsInfo(dir, { autoTranslate, model, askImpl, log })) };
    if (!o['--덮어쓰기'] && current() !== before) { log('그사이 발행정보.json이 생기거나 바뀌어 그대로 둡니다 — 발행정보 단계를 다시 하세요.'); return 0; }
    writeJsonAtomic(file, info);
    log(`발행정보.json 저장${info.en ? '' : ' · 영어(en)는 비어 있습니다. 직접 채우거나 발행정보 --자동번역으로 채우세요'}`);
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
    const rawAssets = readJson(path.join(dir, 'assets_manifest.json')).assets || [];
    const assets = o['--승인자료만'] ? rawAssets.filter((a) => a.tier === 1 || a.rightsVerified === true) : rawAssets;
    const sheet = buildCueSheet({ sentences: readJson(path.join(dir, 'sentences.json')), assets });
    // 문장이 나온 합본 소리의 지문(자막 단계가 적은 것)을 이어 적는다.
    sheet.episodeWavSha256 = readJson(path.join(dir, 'fact_mismatch.json'), {}).episodeWavSha256 ?? null;
    writeJsonAtomic(path.join(dir, 'cue_sheet.json'), sheet);
    const skipped = rawAssets.length - assets.length;
    log(`큐 ${sheet.cues.length}개${skipped > 0 ? ` · 미승인 외부 자료 ${skipped}개 제외` : ''}${sheet.publishBlockedReason ? ` · 자동 공개 차단(${sheet.publishBlockedReason})` : ''}`);
    return 0;
  },
  async 매니페스트(o, deps) {
    const dir = episodeOf(o);
    return withAssembly(dir, () => buildManifests(dir, o, deps));
  },
  async 렌더(o, { log, renderSpawnImpl, renderIntroImpl, mixHearthImpl, spliceImpl, studioAssetsImpl, renderEpisodeRemoteImpl = renderEpisodeRemote, env = process.env } = {}) {
    const opts = { episodeDir: episodeOf(o), encoder: encoderOf(o), preview: !o['--미리보기없음'], includeShorts: !o['--쇼츠제외'], overwrite: !!o['--덮어쓰기'], timeoutMs: timeoutOf(o), bin: o['--바이너리'], spawnImpl: renderSpawnImpl,
      withIntro: o['--인트로없음'] || o['--클래식'] ? false : 'auto', withHearth: o['--장작소리없음'] || o['--클래식'] ? false : 'auto', ...introNarrationOf(o),
      ...(renderIntroImpl ? { renderIntroImpl } : {}), ...(mixHearthImpl ? { mixHearthImpl } : {}), ...(spliceImpl ? { spliceImpl } : {}), ...(studioAssetsImpl ? { studioAssetsImpl } : {}) };
    // --원격이 없으면 예전 로컬 렌더 그대로다.
    const r = remoteRequested(o, env) ? await renderEpisodeRemoteImpl({ ...opts, fallbackLocal: fallbackRequested(o, env), log }) : renderEpisode(opts);
    if (r.worker) log(r.worker === 'local-fallback' ? `원격 대신 이 PC에서 렌더했습니다(${r.fallbackReason}).` : `일꾼 서버(${r.worker})에서 몸통을 렌더하고 지문을 대조해 받아 왔습니다.`);
    if (r.main.skipped) log('본편은 소리 · 명세 · 렌더 선택 · 영상 지문이 모두 같아 렌더를 건너뜁니다(새로 만들려면 --덮어쓰기).');
    if (!r.main.skipped && r.meta.studioTheme === 'studio3d') log(`실사 스튜디오 · 인트로 ${r.meta.introOffsetSec > 0 ? `있음(+${r.meta.introOffsetSec}초, 나레이션 ${r.meta.introNarration?.enabled ? '있음' : '없음'})` : '없음'} · 장작불 ${r.meta.hearthMixed ? '있음' : '없음'}`);
    log(`본편 ${r.meta.encoder} · ${r.main.result.frames ?? '?'}프레임 · ${(r.main.bytes / 1e6).toFixed(1)}MB · 쇼츠 ${r.shorts.length}편 → ${r.main.outputPath}`);
    return 0;
  },
  async 전체실행(o, deps) {
    const { log, preflight = preflightPackage } = deps;
    const dir = episodeOf(o);
    encoderOf(o);
    modelOf(o);
    timeoutOf(o);
    introNarrationOf(o);
    assertTranslateFlags(o);
    if (o['--자동번역']) assertAutoTranslate(o);
    if (o['--렌더생략'] && !o['--초안'] && !o['--영상'] && !(fs.existsSync(defaultVideoOf(dir)) && fs.existsSync(renderMetaOf(dir)))) {
      throw new Error('--렌더생략이면 영상이 없어 공개 묶음을 만들 수 없습니다 — --초안을 함께 주거나, 이미 만든 영상을 --영상으로 지정하세요.');
    }
    const run = async (step, extra = {}) => {
      log(`── ${step}`);
      const code = await commands[step]({ ...o, _: [dir], ...extra }, deps);
      if (code) log(`전체실행을 「${step}」에서 멈췄습니다(종료 코드 ${code}). ${code === 2 ? NEXT_ACTION[step] || '위 사유를 해결한 뒤' : '위 오류를 해결한 뒤'} 전체실행을 다시 돌리세요.`);
      return code;
    };
    const cards = o['--카드'];
    const stateFile = path.join(dir, 'episode_state.json');
    const brief = readJson(path.join(dir, 'brief.json'), null);
    const inState = fs.existsSync(stateFile) ? loadEpisodeState(stateFile).corners : [];
    const needsReserveBrief = !!brief && inState.some((c) => c.index === 5) && !brief.corners.some((c) => c.index === 5 && c.gate?.status === 'ok');
    const isHeld = !!brief?.held?.length;
    if (cards && (!brief || o['--덮어쓰기'] || needsReserveBrief || isHeld)) {
      const reserve = !!o['--예비추가'] || inState.some((c) => c.index === 5);
      const code = await run('브리프', { _: cards, '--회차': dir, '--예비': o['--예비'] || (reserve && inState.length > 4) });
      if (code) return code;
    } else if (!brief && !fs.existsSync(stateFile)) throw new Error('brief.json이 없습니다 — --카드 <수집 내보내기 파일…>을 함께 주세요.');
    else if (isHeld || needsReserveBrief) {
      log(`전체실행을 「브리프」에서 멈췄습니다(종료 코드 2). ${NEXT_ACTION.브리프} 전체실행을 다시 돌리세요.`);
      return 2;
    }
    const steps = ['노트북', '합본', '자막', '발행정보', '자료받기', '큐시트', '매니페스트', ...(o['--렌더생략'] ? [] : ['렌더']), '패키지'];
    for (const step of steps) {
      // 긴 렌더를 다 한 뒤에 패키지에서 걸리지 않게, 영상 말고 패키지가 볼 것을 먼저 다 본다.
      if (step === '렌더') { log('── 렌더 전 점검'); preflight(dir, o); }
      // 발행정보는 없을 때 만들거나 빠진 영어만 채운다(--덮어쓰기는 여기서 브리프와 렌더에만 쓴다).
      const code = await run(step, step === '발행정보' ? { '--덮어쓰기': false } : {});
      if (code) return code;
    }
    log('전체실행을 마쳤습니다.');
    return 0;
  },
  async 영상검수(o, { log }) {
    const dir = episodeOf(o);
    return withAssembly(dir, () => {
      const videoPath = o['--영상'] ? path.resolve(o['--영상']) : defaultVideoOf(dir);
      const isDefault = fs.existsSync(videoPath) && fs.existsSync(defaultVideoOf(dir)) && fs.realpathSync.native(videoPath) === fs.realpathSync.native(defaultVideoOf(dir));
      inspectLongform({ episodeDir: dir, videoPath, manifest: readJson(path.join(dir, 'render_manifest.json')),
        meta: isDefault ? readJson(renderMetaOf(dir)) : {},
        koText: fs.readFileSync(path.join(dir, 'subtitles-ko.srt'), 'utf8'), enText: fs.readFileSync(path.join(dir, 'subtitles-en.srt'), 'utf8'), log });
      return 0;
    });
  },
  async 패키지(o, deps) {
    const dir = episodeOf(o);
    return withAssembly(dir, () => buildPackage(dir, o, deps));
  },
};

const NEXT_ACTION = {
  브리프: '보류된 코너의 카드를 보강한 새 수집 파일을 --카드로 주고',
  합본: '35분 미만이면 --예비추가와 --카드를 함께 주고(예비 5부를 만듭니다), 60분을 넘었거나 5부까지 더해도 모자라면 코너 길이를 사람이 확인한 뒤',
};
const blank = (v) => typeof v !== 'string' || !v.trim();
const hasEnglishInfo = (info) => !blank(info?.en?.title) && !blank(info?.en?.chapters);
const SHORT_INFO_TOLERANCE_SEC = 0.2;
const sameSec = (want, have) => want === undefined || want === null || (Number.isFinite(Number(want)) && Number.isFinite(Number(have)) && Math.abs(Number(want) - Number(have)) <= SHORT_INFO_TOLERANCE_SEC);
/**
 * 발행정보.json 쇼츠 칸에서 이 하이라이트의 문구를 찾는다. id가 같고, 문구에 구간(startSec · endSec)이 적혀 있으면
 * 지금 하이라이트와 0.2초 안으로 맞을 때만 쓴다(구간이 바뀐 낡은 문구를 새 쇼츠에 붙이지 않는다).
 */
export function matchShortInfo(list, h) {
  return (Array.isArray(list) ? list : []).find((x) => x?.id === h?.id && !blank(x.title) && sameSec(x.startSec, h.startSec) && sameSec(x.endSec, h.endSec)) || null;
}
/** highlights.json이 있는데 발행정보.json에 지금 구간과 맞는 쇼츠 문구가 없는 하이라이트가 있는가. */
const needsShortsInfo = (dir, info) => { const hs = readJson(path.join(dir, 'highlights.json'), []); return Array.isArray(hs) && hs.length > 0 && hs.some((h) => !matchShortInfo(info?.shorts, h)); };
/** 새로 지은 쇼츠 문구 중 지금 구간과 맞는 옛 문구가 있으면 옛 문구(사람이 고쳤을 수 있다)를 그대로 쓴다. */
const keepMatchingShorts = (old, fresh) => fresh.map((n) => matchShortInfo(old, n) || n);
/** 하이라이트마다 코너 안건(motion)과 코너 제목을 붙인다. 코너 번호가 없는 옛 하이라이트는 시각으로 코너를 찾는다. */
function highlightsWithCorner(dir) {
  const highlights = readJson(path.join(dir, 'highlights.json'), []);
  const chapters = readJson(path.join(dir, 'chapters.json'), { corners: [] });
  const brief = readJson(path.join(dir, 'brief.json'), { corners: [] });
  return highlights.map((h) => {
    const corner = h.corner ?? ([...(chapters.corners || [])].reverse().find((c) => c.audioStartSec <= h.startSec)?.index ?? null);
    const b = (brief.corners || []).find((c) => c.index === corner) || {};
    const ch = (chapters.corners || []).find((c) => c.index === corner) || {};
    return { ...h, corner, motion: b.motion || b.cardTitle || '', title: ch.title || b.title || '' };
  });
}
/** 쉬운 화면 글에 넘길 코너 정보(brief.json 코너 + corner.json 카드 원문). */
function friendlyCornerInputs(dir, corners) {
  // 합본(chapters.json)에 실제로 들어간 코너만. 합본 전이면 예비 5부를 뺀다(쓰지 않은 예비가 소개에 섞이지 않게).
  const chapters = readJson(path.join(dir, 'chapters.json'), null);
  const aired = Array.isArray(chapters?.corners) && chapters.corners.length ? new Set(chapters.corners.map((c) => Number(c.index))) : null;
  return (corners || []).filter((c) => c && (c.motion || c.cardTitle) && (aired ? aired.has(Number(c.index)) : !c.reserve)).map((c) => {
    const card = readJson(path.join(dir, 'brief', `corner_${String(c.index).padStart(2, '0')}`, 'corner.json'), null)?.card || null;
    const official = officialKeyFacts(card);
    return { index: c.index, title: c.title || '', cardTitle: c.cardTitle || card?.title || '', motion: c.motion || card?.debate?.motion || '', summary: card?.summary || '',
      keyFacts: official.length ? official : (card?.debate?.keyFacts || []), sideA: card?.debate?.sideA || [], sideB: card?.debate?.sideB || [] };
  });
}
/** 대중용 쉬운 제목 · 썸네일 부제 · 소개 · 코너 화면 글. 허깅페이스가 안 되면 결정적 로컬 문구로 잇는다. 코너가 없으면 null. */
async function buildFriendlyDisplay(dir, corners, { model = '빠름', askImpl, log = () => {} } = {}) {
  const inputs = friendlyCornerInputs(dir, corners);
  if (!inputs.length) return null;
  try {
    const glossary = readJson(path.join(dir, 'glossary.json'), {});
    const r = await generateFriendlyDisplayWithHf({ corners: inputs, glossary, model, askImpl });
    log(`쉬운 제목 · 화면 글 · $${r.costUsd.toFixed(4)}`);
    return r;
  } catch (error) {
    log(`⚠ 쉬운 제목 · 화면 글을 허깅페이스로 짓지 못해 기본 문구로 채웁니다: ${maskSecrets(error.message)}`);
    return fallbackFriendlyDisplay({ corners: inputs });
  }
}
/** 발행정보.json의 shorts 칸: --자동번역이면 허깅페이스로 짓고, 실패하거나 아니면 로컬 문구로 채운다. */
async function buildShortsInfo(dir, { autoTranslate = false, model = '빠름', askImpl, log = () => {} } = {}) {
  const highlights = highlightsWithCorner(dir);
  const chapters = readJson(path.join(dir, 'chapters.json'), { corners: [] });
  const cornerMeta = fs.existsSync(path.join(dir, 'brief')) || (chapters.corners || []).length ? readCornerMeta(dir, chapters.corners || []) : {};
  let made = null;
  if (autoTranslate) {
    try {
      const glossary = readJson(path.join(dir, 'glossary.json'), {});
      const r = await generateShortsMetaWithHf({ highlights, cornerMeta, glossary, model, askImpl });
      made = r.items;
      log(`쇼츠 제목 · 요약 ${made.length}편 · $${r.costUsd.toFixed(4)}`);
    } catch (error) {
      log(`⚠ 쇼츠 문구를 허깅페이스로 짓지 못해 기본 문구로 채웁니다: ${maskSecrets(error.message)}`);
    }
  }
  return highlights.map((h, i) => {
    const m = made?.[i] || fallbackShortMeta({ highlight: h, cornerMeta });
    return { id: h.id, title: m.title, summaryKo: m.summaryKo, summaryEn: m.summaryEn, corner: h.corner ?? null, startSec: h.startSec, endSec: h.endSec };
  });
}
const usableLine = (table, text) => isUsableEnglish(table[text]);
const filledLine = (table, text) => typeof table[text] === 'string' && table[text].trim().length > 0;
/** --자동번역의 번역기. 묶음마다 번역할줄.json에 합쳐 적어 중간에 멈춰도 이어 쓰고, 그사이 사람이 채운 줄을 언제나 먼저 쓴다. */
function createTodoTranslator({ todoFile, glossary, model, askImpl, log }) {
  return async (texts) => {
    const save = (fresh) => withFileLock(`${todoFile}.lock`, 'translations', () => {
      const now = readJson(todoFile, {});
      const table = { ...now };
      for (const t of texts) if (!usableLine(now, t)) table[t] = Object.hasOwn(fresh, t) ? fresh[t] : now[t] ?? ''; // 한글이 남은 줄은 새 번역으로 바꾼다
      writeJsonAtomic(todoFile, table);
      return table;
    }, { retryMs: 50, checkPid: true });
    const existing = await save({});
    try {
      const r = await translateCuesWithHf(texts.map((text) => ({ text })), { existing, glossary, model, askImpl, onBatch: save });
      const table = await save(r.table);
      log(`영어 번역 ${r.translatedCount}줄(다시 쓴 줄 ${r.reusedCount}) · ${r.model} · $${r.totalCostUsd.toFixed(4)}`);
      return texts.map((t) => table[t]);
    } catch (error) {
      error.message = maskSecrets(`${error.message} — 옮긴 줄은 번역할줄.json에 남겼습니다. 다시 돌리면 빈 줄부터 잇고, 직접 채워 --번역파일로 만들 수도 있습니다.`);
      throw error;
    }
  };
}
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
  if (r.status === 'ko_changed') log('⚠ 번역하는 사이 한국어 자막이나 소리가 바뀌어 영어 자막을 만들지 않았습니다 — 자막 단계를 다시 하세요.');
  return r;
}

/** 합본과 같은 잠금을 쥐어, 읽는 도중 소리와 챕터가 바뀌지 않게 한다. */
const withAssembly = (dir, fn) => {
  if (!fs.existsSync(dir)) throw new Error(`회차 폴더가 없습니다: ${dir}`);
  return withFileLockSync(path.join(dir, 'assemble.lock'), 'assemble', fn);
};
/** 영상 길이(초). ffprobe가 없으면 null(재지 않음), 있는데 못 읽으면 NaN. */
export function probeVideoDuration(file) {
  const r = runFfprobe(['-protocol_whitelist', 'file,pipe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  if (r.error?.code === 'ENOENT') return null;
  return r.error || r.status !== 0 ? NaN : Number.parseFloat(String(r.stdout));
}

const KEY_POINT_MAX = 36;
/** OLED 요점 한 줄: 첫 문장만, 36자 안팎에서 낱말 경계로 자른다. */
export function tidyKeyPoint(text, max = KEY_POINT_MAX) {
  let t = String(text ?? '').replace(/\s+/g, ' ').trim();
  const sentence = t.match(/^(.+?[.!?。])(?:\s|$)/);
  if (sentence && sentence[1].length >= 8) t = sentence[1];
  t = t.replace(/[.。]$/, '');
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space >= max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,·:;(]+$/, '')}…`;
}
const hostName = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** 코너마다 화면에 띄울 안건 · 두 입장 · 요점(공식 keyFacts 최대 3개) · 출처 한 줄(브리프 카드에서 읽는다). */
const SELF_ORGANIZER = /^synk\s?brief$/i;
/** 9:16 쇼츠는 { keyPointMax: 72, skipSelfOrganizer: true }로 불러 요점을 두 줄로 살리고 우리 이름 대신 원문 출처를 띄운다. */
export function readCornerMeta(dir, corners, { keyPointMax = KEY_POINT_MAX, skipSelfOrganizer = false } = {}) {
  const line = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const pubInfo = readJson(path.join(dir, '발행정보.json'), null);
  const pubIntro = line(pubInfo?.intro);
  const friendlyOf = (index) => (Array.isArray(pubInfo?.friendlyCorners) ? pubInfo.friendlyCorners : []).find((f) => Number(f?.index) === Number(index)) || null;
  const pubChapters = String(pubInfo?.chapters || '').split(/\r?\n/).map((l) => line(l.replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/, ''))).filter(Boolean);
  return Object.fromEntries(corners.map((c) => {
    const b = readJson(path.join(dir, 'brief', `corner_${String(c.index).padStart(2, '0')}`, 'corner.json'), null);
    const side = (list) => line((list || []).find((x) => x?.url && line(x.text))?.text);
    const card = b?.card || null;
    const official = officialKeyFacts(card);
    const facts = (official.length ? official : (card?.debate?.keyFacts || []).filter((k) => k?.url)).filter((k) => line(k?.text));
    // 발행정보.json의 쉬운 화면 글(friendlyCorners)이 있으면 OLED 헤드라인 · 요점에 먼저 쓴다(옛 회차는 그대로).
    const friendly = friendlyOf(c.index);
    const friendlyPoints = (Array.isArray(friendly?.keyPoints) ? friendly.keyPoints : []).map((t) => tidyKeyPoint(t, Math.max(keyPointMax, FRIENDLY_POINT_MAX))).filter(Boolean);
    const keyPoints = friendlyPoints.length ? friendlyPoints.slice(0, 3) : facts.length
      ? facts.slice(0, 3).map((k) => tidyKeyPoint(k.text, keyPointMax)).filter(Boolean)
      : (!b && corners.length === 1 && pubChapters.length >= 2 ? pubChapters.slice(0, 3).map((t) => tidyKeyPoint(t, keyPointMax)) : []);
    const organizer = line(card?.organizer);
    const sourceName = skipSelfOrganizer
      ? (SELF_ORGANIZER.test(organizer) ? '' : organizer) || line((card?.mediaRefs || []).find((m) => line(m?.sourceName))?.sourceName) || hostName(facts[0]?.url) || hostName(card?.officialUrl)
      : organizer || line((card?.mediaRefs || []).find((m) => line(m?.sourceName))?.sourceName) || hostName(facts[0]?.url);
    const subtitle = line(friendly?.headline) || line(b?.motion || b?.cardTitle) || (!b && corners.length === 1 ? tidyKeyPoint(pubIntro, 44) : '');
    return [c.index, { title: c.title, subtitle, sideALabel: side(card?.debate?.sideA), sideBLabel: side(card?.debate?.sideB),
      ...(keyPoints.length ? { keyPoints } : {}), ...(sourceName ? { sourceNote: `출처: ${sourceName}` } : {}) }];
  }));
}
const SHORT_POINT_MAX = 56;
const HANGUL_RE = /[가-힣]/;
/** 16:9 본편 OLED: 발행정보.json에 쉬운 화면 글(friendlyCorners)이 있으면 큰 제목에 쉬운 질문을 올리고, 크롤링 원문 입장 대신 쉬운 요점 3줄을 띄운다(옛 회차는 그대로). */
export function mainOledMeta(cornerMeta, friendlyCorners = []) {
  if (!Array.isArray(friendlyCorners) || !friendlyCorners.length) return cornerMeta;
  return Object.fromEntries(Object.entries(cornerMeta || {}).map(([k, v]) => {
    const f = friendlyCorners.find((x) => String(x?.index) === String(k));
    if (!f) return [k, v];
    const headline = String(f.headline ?? '').replace(/\s+/g, ' ').trim();
    const summary = String(f.summary ?? '').replace(/\s+/g, ' ').trim();
    const hasPoints = Array.isArray(v?.keyPoints) && v.keyPoints.length > 0;
    const { sideALabel, sideBLabel, ...rest } = v || {};
    return [k, { ...rest, ...(headline ? { title: headline } : {}), ...(summary ? { subtitle: summary } : {}), ...(hasPoints ? {} : { sideALabel, sideBLabel }) }];
  }));
}
/**
 * 9:16 쇼츠 OLED에 띄울 요점 한 문장. 발행정보.json의 이 쇼츠 summaryKo(구간이 맞는 것)가 있으면 그 한 문장,
 * 없으면 쉬운 화면 글(friendlyCorners)의 그 코너 요약, 없으면 코너 요점 중 말줄임 없이 끝나는 56자 이내 한국어 문장을 먼저, 그것도 없으면 첫 요점을 쓴다.
 */
export function shortsOledMeta(cornerMeta, shortInfo, friendlyCorners = []) {
  const summary = String(shortInfo?.summaryKo ?? '').replace(/\s+/g, ' ').trim();
  const friendlySummary = (k) => String((Array.isArray(friendlyCorners) ? friendlyCorners : []).find((f) => String(f?.index) === String(k))?.summary ?? '').replace(/\s+/g, ' ').trim();
  return Object.fromEntries(Object.entries(cornerMeta || {}).map(([k, v]) => {
    const points = (Array.isArray(v?.keyPoints) ? v.keyPoints : []).map((x) => String(x ?? '').trim()).filter(Boolean);
    const clean = points.find((x) => HANGUL_RE.test(x) && !/…$/.test(x) && x.length <= SHORT_POINT_MAX) || points[0];
    const pick = summary || friendlySummary(k) || clean;
    const { keyPoints: _drop, ...rest } = v || {};
    return [k, { ...rest, ...(pick ? { keyPoints: [pick] } : {}) }];
  }));
}
const posix = (p) => path.resolve(p).split(path.sep).join('/');
/** 실사 스튜디오 명세(studio 칸). 필수 플레이트나 OLED 자리를 못 찾으면 null(평면 화면으로 간다). */
export function buildStudioConfig(assets) {
  const f = assets?.files || {}, layout = assets?.layout || {};
  const rect = (r) => (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) ? r.map((n) => Math.round(n)) : null);
  const oledRect = rect(layout.oledRect);
  if (!f.plateLeft || !f.plateRight || !f.plateShared || !oledRect) return null;
  const led = (k) => (f[k] && rect(layout[`${k}Rect`]) ? { [k]: posix(f[k]), [`${k}Rect`]: rect(layout[`${k}Rect`]) } : {});
  return {
    theme: 'studio3d', plateLeft: posix(f.plateLeft), plateRight: posix(f.plateRight), plateShared: posix(f.plateShared), oledRect,
    ...led('ledLeft'), ...led('ledRight'),
    ...(f.dolly && f.dollyRects ? { dollyVideo: posix(f.dolly), dollyRects: posix(f.dollyRects) } : {}),
    hardsubs16x9: true,
  };
}
/** 9:16 쇼츠 실사 스튜디오 명세. 세로 플레이트 셋과 OLED 자리가 모두 있어야 하고, 없으면 null(평면 9:16으로 간다). */
export function buildStudioConfig9x16(assets) {
  const f = assets?.files || {}, layout = assets?.layout9x16 || {};
  const rect = (r) => (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) ? r.map((n) => Math.round(n)) : null);
  const oledRect = rect(layout.oledRect);
  if (!f.plate9x16Left || !f.plate9x16Right || !f.plate9x16Shared || !oledRect) return null;
  const led = (from, to) => (f[from] && rect(layout[`${to}Rect`]) ? { [to]: posix(f[from]), [`${to}Rect`]: rect(layout[`${to}Rect`]) } : {});
  return {
    theme: 'studio3d', plateLeft: posix(f.plate9x16Left), plateRight: posix(f.plate9x16Right), plateShared: posix(f.plate9x16Shared), oledRect,
    ...led('led9x16Left', 'ledLeft'), ...led('led9x16Right', 'ledRight'),
  };
}
/** cues_ko.json → 16:9 시네마 자막. */
const cuesToHardsubs = (cues) => (Array.isArray(cues) ? cues : [])
  .map((c) => ({ startSec: c.startMs / 1000, endSec: c.endMs / 1000, text: (Array.isArray(c.lines) && c.lines.length ? c.lines : [c.text]).join('\n'), speaker: c.speaker }))
  .filter((h) => h.endSec > h.startSec && String(h.text || '').trim());
function buildManifests(dir, o = {}, { log, studioAssetsImpl = resolveStudioAssets } = {}) {
  const chapters = readJson(path.join(dir, 'chapters.json'));
  if (chapters.episodeWavSha256 && sha256File(path.join(dir, 'episode_full.wav')) !== chapters.episodeWavSha256) throw new Error('episode_full.wav가 chapters.json과 다른 소리입니다 — 합본 단계를 다시 하세요.');
  const segs = readJson(path.join(dir, 'speaker_segments.json'), []);
  const cueFile = path.join(dir, 'cue_sheet.json');
  const sheet = readJson(cueFile, { cues: [] });
  const pubInfoMain = readJson(path.join(dir, '발행정보.json'), null);
  const hasFriendly = Array.isArray(pubInfoMain?.friendlyCorners) && pubInfoMain.friendlyCorners.length > 0;
  const cornerMeta = mainOledMeta(readCornerMeta(dir, chapters.corners, { skipSelfOrganizer: hasFriendly }), pubInfoMain?.friendlyCorners);
  const classic = !!o['--클래식'] || process.env.SYNK_RADIO_CLASSIC === '1';
  const studioAssets = classic ? null : studioAssetsImpl();
  const studio = classic ? null : buildStudioConfig(studioAssets);
  const studio9x16 = classic ? null : buildStudioConfig9x16(studioAssets);
  if (!classic && !studio) log('⚠ 실사 스튜디오 플레이트를 찾지 못해 평면 화면(classic)으로 만듭니다 — node tools/라디오제작/스튜디오/경로.mjs로 확인하세요.');
  const hardsubs = studio ? cuesToHardsubs(readJson(path.join(dir, 'cues_ko.json'), [])) : [];
  const main = buildRenderManifest16x9({ episodeDir: dir, chapters, cornerMeta, speakerSegments: segs, cueSheet: sheet, studio, hardsubs });
  const errs = validateRenderManifest(main);
  if (errs.length) throw new Error(`16x9 매니페스트 오류: ${errs.join(', ')}`);
  const manifestFile = path.join(dir, 'render_manifest.json');
  writeJsonAtomic(manifestFile, main);
  // 렌더러가 읽는 파일에는 계약 칸만 두고, 어느 합본에서 나왔는지는 옆 파일에 적는다.
  writeJsonAtomic(path.join(dir, 'render_manifest.meta.json'), { audioWavSha256: chapters.episodeWavSha256 ?? null, renderManifestSha256: sha256File(manifestFile), cueSheetSha256: fs.existsSync(cueFile) ? sha256File(cueFile) : null });
  const rawShortAssets = readJson(path.join(dir, 'assets_manifest.json'), { assets: [] }).assets || [];
  const shortAssets = o['--승인자료만'] ? rawShortAssets.filter((a) => a.tier === 1 || a.rightsVerified === true) : rawShortAssets;
  const shorts = [];
  // 9:16 OLED는 요점을 두 줄로 넉넉히 띄우고 원문 출처를 보인다(16:9 본편 cornerMeta는 그대로).
  const shortsCornerMeta = readCornerMeta(dir, chapters.corners, { keyPointMax: 72, skipSelfOrganizer: true });
  let pubShorts = [], pubFriendly = [];
  try { const pub = readJson(path.join(dir, '발행정보.json'), {}); pubShorts = pub?.shorts || []; pubFriendly = pub?.friendlyCorners || []; } catch { pubShorts = []; pubFriendly = []; }
  for (const h of readJson(path.join(dir, 'highlights.json'), [])) {
    let s;
    try { s = buildShortsManifest({ episodeDir: dir, highlight: h, sentences: readJson(path.join(dir, 'sentences.json')), cuesKo: readJson(path.join(dir, 'cues_ko.json')), speakerSegments: segs,
      assets: shortAssets, chapters, cornerMeta: shortsOledMeta(shortsCornerMeta, matchShortInfo(pubShorts, h), pubFriendly), studio: studio9x16 });
    } catch (error) {
      if (error.code !== 'SHORT_DURATION') throw error;
      log(`⚠ ${h.id} 쇼츠를 건너뜁니다: ${error.message}`);
      continue;
    }
    const e = validateRenderManifest(s.manifest);
    if (e.length) throw new Error(`${h.id} 매니페스트 오류: ${e.join(', ')}`);
    const shortManifest = `shorts/${h.id}_render_manifest.json`;
    const cornerIndex = s.manifest.chapters[0]?.cornerIndex ?? null;
    shorts.push({ id: h.id, publishBlockedReason: s.publishBlockedReason, manifestPath: shortManifest, episodeWavSha256: chapters.episodeWavSha256 ?? null, manifestSha256: sha256File(path.join(dir, shortManifest)),
      startSec: h.startSec, endSec: h.endSec, durationSec: Number((h.endSec - h.startSec).toFixed(3)), corner: h.corner ?? cornerIndex });
  }
  writeJsonAtomic(path.join(dir, 'shorts', 'shorts.json'), shorts);
  log(`render_manifest.json(${studio ? `실사 스튜디오 · 자막 ${main.hardsubs.length}줄` : '평면 화면'}) · 쇼츠 ${shorts.length}편${shorts.length ? (studio9x16 ? '(9:16 실사 스튜디오)' : '(평면 9:16)') : ''}`);
  return 0;
}

const EN_QA_BLOCKED = 'en_subtitle_qa_review_needed';
/** 영상을 뺀 패키지 입력을 모두 검사하고 읽어 준다. 패키지와 전체실행의 렌더 전 점검이 함께 쓴다. */
function checkPackageInputs(dir) {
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
  const assemblyVerdict = fs.existsSync(verdictFile) ? readJson(verdictFile) : null;
  if (assemblyVerdict && (assemblyVerdict.status !== 'ok' || assemblyVerdict.episodeWavSha256 !== chapters.episodeWavSha256)) {
    throw new Error('assembly_verdict.json이 지금 합본의 통과 판정이 아닙니다 — 합본 단계를 다시 하세요.');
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
  const { koText, enText, enReviewNeeded, facts } = withFileLockSync(path.join(dir, 'subtitles.lock'), 'subtitles-pkg', () => {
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
    // 점검에 걸린 자동 번역은 비공개 초안으로만 묶는다. 점검표가 지금 자막의 것이 아니어도 확인 안 된 것으로 본다.
    // 고친 수동 번역으로 바꾸면 판정이 없어져 풀리고, 그대로 번역 파일로 넘긴 것은 메타의 판정으로 계속 막는다.
    const qa = readJson(path.join(dir, 'subtitles-en.qa.json'), null), source = enMeta.translationSource;
    const enReviewNeeded = enMeta.qaVerdict === 'review_needed'
      || (source !== 'manual' && (qa?.verdict === 'review_needed' || (source === 'hf_auto' && qa?.enSrtSha256 !== enMeta.enSrtSha256)));
    return { koText: koBuf.toString('utf8'), enText: enBuf.toString('utf8'), enReviewNeeded, facts };
  });
  const manifestFile = path.join(dir, 'render_manifest.json');
  if (fs.existsSync(manifestFile)) {
    const meta = gate('render_manifest.meta.json', '매니페스트');
    same(meta.audioWavSha256, 'render_manifest.json', '매니페스트');
    if (meta.renderManifestSha256 && meta.renderManifestSha256 !== sha256File(manifestFile)) throw new Error('render_manifest.json이 만든 뒤 바뀌었습니다 — 매니페스트 단계를 다시 하세요.');
    if (meta.cueSheetSha256 !== sha256File(path.join(dir, 'cue_sheet.json'))) throw new Error('render_manifest.json이 지금 cue_sheet.json으로 만든 것이 아닙니다 — 매니페스트와 렌더 단계를 다시 하세요.');
  }
  const hasHighlights = readJson(path.join(dir, 'highlights.json'), []).length > 0;
  const shorts = hasHighlights ? gate(path.join('shorts', 'shorts.json'), '매니페스트') : readJson(path.join(dir, 'shorts', 'shorts.json'), []);
  const durationSec = chaptersDurationSec(chapters);
  if (!(durationSec > 0)) throw new Error('chapters.json에 전체 길이가 없습니다 — 합본 단계를 다시 하세요.');
  // 합본 --최소분으로 봉인한 하한만 따른다. chapters.json만 고쳐 하한을 낮추지 못하게, 같은 합본이 함께 쓴 assembly_verdict.json이
  // 통과(ok)이고 지금 소리 지문(episodeWavSha256)이 같고 같은 minSec를 봉인했을 때만 인정한다.
  // 하나라도 어긋나거나 범위(60초 이상 · 상한 미만) 밖이면 기본 35분으로 본다(변조 방어, GD1).
  const sealedMinSec = chapters.verdict?.minSec;
  const sealConfirmed = Boolean(assemblyVerdict) && assemblyVerdict.status === 'ok' && assemblyVerdict.episodeWavSha256 === wavSha
    && assemblyVerdict.minSec === sealedMinSec;
  const minSec = sealConfirmed && Number.isFinite(sealedMinSec) && sealedMinSec >= 60 && sealedMinSec < DURATION_LIMITS.maxSec ? sealedMinSec : DURATION_LIMITS.minSec;
  if (durationSec < minSec || durationSec > DURATION_LIMITS.maxSec) throw new Error(`전체 길이 ${(durationSec / 60).toFixed(1)}분이 ${minSec / 60}~60분 밖입니다 — 합본 단계를 다시 하세요.`);
  const info = readJson(path.join(dir, '발행정보.json'));
  if (!hasEnglishInfo(info)) throw new Error('발행정보.json에 영어(en) 제목이나 챕터가 없습니다 — 직접 채우거나 발행정보 --자동번역을 하세요.');
  const chaptersKo = fs.readFileSync(path.join(dir, 'youtube_chapters.txt'), 'utf8');
  if (!sameChapterTimes(chaptersKo, info.en.chapters)) throw new Error('발행정보.json의 영어 챕터 시각이 youtube_chapters.txt와 다릅니다 — 발행정보를 다시 하세요(--덮어쓰기).');
  const shortsBlocked = shorts.some((s) => s.publishBlockedReason);
  const publishBlockedReason = [sheet.publishBlockedReason || (shortsBlocked ? 'unverified_tier2_assets' : null), enReviewNeeded ? EN_QA_BLOCKED : null].filter(Boolean).join(', ') || null;
  return { wavSha, manifestFile, koText, enText, durationSec, info, chaptersKo, hasFactMismatch: facts.hasFactMismatch, publishBlockedReason, enReviewNeeded };
}
/** 렌더 전 점검. 영상 말고 패키지를 막을 것이 있으면 던진다. */
export function preflightPackage(dir, o = {}) {
  withAssembly(dir, () => {
    const p = checkPackageInputs(dir);
    const reasons = [p.hasFactMismatch && 'fact_mismatch', p.publishBlockedReason].filter(Boolean);
    if (reasons.length && !o['--초안']) throw Object.assign(new Error(`공개 묶음을 만들 수 없어 렌더 전에 멈춥니다(${reasons.join(', ')}) — 원인을 고치거나 --초안을 주세요.${p.enReviewNeeded ? EN_REVIEW_HINT : ''}`), { code: 'PUBLISH_BLOCKED' });
  });
}

export const INTRO_LABEL = Object.freeze({ ko: 'SYNK 브리핑 인트로', en: 'SYNK Briefing Intro' });
function buildPackage(dir, o, { log, probeDuration = probeVideoDuration }) {
  const { wavSha, manifestFile, koText, enText, durationSec, info, chaptersKo, hasFactMismatch, publishBlockedReason, enReviewNeeded } = checkPackageInputs(dir);
  const defaultVideo = defaultVideoOf(dir);
  const videoPath = o['--영상'] ? path.resolve(o['--영상']) : fs.existsSync(defaultVideo) ? defaultVideo : null;
  // 기본 렌더는 계보 파일(meta)이 있고 세 지문이 모두 맞아야 쓴다. meta가 없으면 반쯤 쓴 영상으로 본다.
  const real = (f) => fs.realpathSync.native(f);
  let introOffsetSec = 0, renderMeta = {};
  if (videoPath && fs.existsSync(videoPath) && fs.existsSync(defaultVideo) && real(videoPath) === real(defaultVideo)) {
    if (!fs.existsSync(renderMetaOf(dir))) throw new Error('render/episode_16x9.meta.json이 없어 렌더가 끝까지 됐는지 알 수 없습니다 — 렌더 단계를 다시 하세요.');
    const meta = readJson(renderMetaOf(dir));
    renderMeta = meta;
    if (meta?.episodeWavSha256 !== wavSha) throw new Error('render/episode_16x9.mp4가 지금 합본과 다른 소리로 렌더됐습니다 — 렌더 단계를 다시 하세요.');
    if (!meta.manifestSha256 || !fs.existsSync(manifestFile) || meta.manifestSha256 !== sha256File(manifestFile)) throw new Error('render/episode_16x9.mp4가 옛 렌더 매니페스트로 만들어졌습니다 — 렌더 단계를 다시 하세요.');
    if (meta.mp4Sha256 !== sha256File(videoPath)) throw new Error('render/episode_16x9.mp4가 렌더한 뒤 바뀌었습니다 — 렌더 단계를 다시 하세요.');
    const off = Number(meta.introOffsetSec);
    if (Number.isFinite(off) && off > 0) introOffsetSec = off;
  }
  if (o['--영상'] && fs.existsSync(videoPath)) {
    const sec = probeDuration(videoPath);
    const expectedSec = durationSec + introOffsetSec;
    if (sec !== null && !(Math.abs(sec - expectedSec) <= 2)) throw new Error(`--영상 파일 길이(${Number.isFinite(sec) ? `${sec.toFixed(1)}초` : '읽을 수 없음'})가 이 회차(${expectedSec.toFixed(1)}초)와 맞지 않습니다 — 다른 회차 영상인지 확인하세요.`);
  }
  // 인트로가 붙은 영상이면 발행 묶음의 자막 · 챕터 · 길이만 인트로만큼 민다(회차 폴더의 원본 자막은 그대로).
  if (videoPath && fs.existsSync(videoPath)) {
    inspectLongform({ episodeDir: dir, videoPath, manifest: readJson(manifestFile, {}), meta: renderMeta, koText, enText, log });
  }
  const shiftMs = Math.round(introOffsetSec * 1000);
  const descKo = shiftChapterDescription(composeDescription(info.intro, chaptersKo), introOffsetSec, { introLabel: INTRO_LABEL.ko });
  const descEn = shiftChapterDescription(composeDescription(info.en.intro, info.en.chapters), introOffsetSec, { introLabel: INTRO_LABEL.en });
  let r;
  try {
    r = buildPublishBundle({
      outRoot: path.join(dir, '발행'), title: info.title, description: descKo,
      en: { title: info.en.title, description: descEn },
      srtKo: shiftSrt(koText, shiftMs), srtEn: shiftSrt(enText, shiftMs), durationSec: introOffsetSec > 0 ? Number((durationSec + introOffsetSec).toFixed(3)) : durationSec,
      videoPath, thumbnailPath: o['--썸네일'] ? path.resolve(o['--썸네일']) : null,
      hasFactMismatch, publishBlockedReason, draft: !!o['--초안'],
    });
  } catch (error) {
    if (error.code === 'PUBLISH_BLOCKED' && enReviewNeeded) error.message += EN_REVIEW_HINT;
    throw error;
  }
  if (o['--영상'] && real(videoPath) !== (fs.existsSync(defaultVideo) ? real(defaultVideo) : null)) log('⚠ --영상으로 준 파일의 렌더 지문은 확인하지 않았습니다 — 이 회차 영상인지 직접 확인하세요.');
  if (!videoPath) log('⚠ 영상 파일이 없어 묶음에 넣지 못했습니다 — 렌더한 뒤 다시 하거나 --영상으로 지정하세요.');
  if (introOffsetSec > 0) log(`인트로 ${introOffsetSec}초만큼 발행 묶음의 자막 · 챕터 · 길이를 밀었습니다.`);
  log(`${r.draft ? '비공개 초안' : '발행'} 묶음 → ${r.dir}${r.reasons.length ? ` (보류 사유 ${r.reasons.join(', ')})` : ''}`);
  if (!o['--쇼츠제외']) buildShortBundles(dir, o, { log, koText, enText, info, introOffsetSec, mainDraft: r.draft, hasFactMismatch, enReviewNeeded });
  log(`다음: node tools/sns-발행.js --준비 ${path.relative(process.cwd(), path.dirname(r.dir))}`);
  return 0;
}

export const MAX_SHORTS = 3;
export const SHORT_TAGS = Object.freeze(['Shorts', 'SYNK브리핑', 'AI', 'AI트렌드', 'AI토론', 'SYNK']);
export const SHORT_HASHTAGS = '#Shorts #SYNK브리핑 #AI #AI트렌드';
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
/** hl_N → NN-synkbrief-youtube-hlN(본편 01 다음 02부터). */
export const shortPackageId = (id) => { const n = Number(/^hl_(\d+)$/.exec(String(id))?.[1]); return n >= 1 ? `${String(n + 1).padStart(2, '0')}-synkbrief-youtube-hl${n}` : null; };
/** 렌더가 끝까지 된 쇼츠(shorts.json의 명세 지문과 렌더 기록의 영상 지문이 지금 파일과 맞는 것)만, 최대 3편. */
export function renderedShorts(dir) {
  const list = readJson(path.join(dir, 'shorts', 'shorts.json'), []);
  if (!Array.isArray(list)) return [];
  const results = readJson(path.join(dir, 'shorts', 'render_results.json'), []);
  const out = [];
  for (const s of list) {
    if (out.length >= MAX_SHORTS) break;
    if (!/^hl_\d+$/.test(String(s?.id))) continue;
    const mp4 = path.join(dir, 'shorts', `${s.id}.mp4`);
    if (!fs.existsSync(mp4)) continue;
    const meta = readJson(path.join(dir, 'shorts', `${s.id}.meta.json`), null);
    const rec = [meta, ...(Array.isArray(results) ? results.filter((x) => x?.id === s.id) : [])].filter(Boolean);
    const sha = sha256File(mp4);
    const ok = rec.find((x) => x.mp4Sha256 === sha && x.manifestSha256 === s.manifestSha256);
    if (!ok) continue;
    out.push({ ...s, mp4, renderDurationSec: Number.isFinite(meta?.durationSec) ? meta.durationSec : null });
  }
  return out;
}
/** 본편 영상 ID: --본편영상ID → 발행/publish-plan.결과.json의 01-synkbrief-youtube. */
function mainVideoIdOf(dir, o) {
  if (o['--본편영상ID'] !== undefined) {
    const id = String(o['--본편영상ID']).trim();
    if (!VIDEO_ID_RE.test(id)) throw new Error(`--본편영상ID 꼴이 아닙니다: ${o['--본편영상ID']}`);
    return id;
  }
  let result = null;
  try { result = readJson(path.join(dir, '발행', 'publish-plan.결과.json'), null); } catch { return null; }
  const item = result?.items?.['01-synkbrief-youtube'];
  const id = item?.videoId || item?.id;
  return id && VIDEO_ID_RE.test(String(id)) ? String(id) : null;
}
const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
/** 쇼츠 구간에 걸린 사실 불일치 · 영어 자막 점검 줄. 시각을 모르는 기록은 걸린 것으로 본다. */
function shortDraftReasons(dir, h, { hasFactMismatch, enReviewNeeded }) {
  const reasons = [];
  const a = h.startSec * 1000, b = h.endSec * 1000;
  if (hasFactMismatch) {
    const ms = readJson(path.join(dir, 'fact_mismatch.json'), {}).mismatches || [];
    if (!ms.length || ms.some((m) => !Number.isFinite(m.startMs) || !Number.isFinite(m.endMs) || overlaps(a, b, m.startMs, m.endMs))) reasons.push('fact_mismatch');
  }
  if (enReviewNeeded) {
    const issues = readJson(path.join(dir, 'subtitles-en.qa.json'), {})?.issues || [];
    const cues = readJson(path.join(dir, 'cues_ko.json'), []);
    const hit = !issues.length || issues.some((x) => { const c = cues[Number(x.line) - 1]; return !c || overlaps(a, b, c.startMs, c.endMs); });
    if (hit) reasons.push('en_subtitle_review_needed');
  }
  if (h.publishBlockedReason) reasons.push(String(h.publishBlockedReason));
  return reasons;
}
/** 쇼츠 설명: 훅 한 줄 → 본편 시각 링크(또는 채널 안내) → 영어 한 줄 → 해시태그. */
export function composeShortDescription({ summaryKo, summaryEn, videoId = null, startSec = 0, introOffsetSec = 0 }) {
  const link = videoId
    ? `풀버전 본편 보기: https://www.youtube.com/watch?v=${videoId}&t=${Math.max(0, Math.floor(Number(startSec) + Number(introOffsetSec || 0)))}s`
    : '풀버전 토론은 @synkbrief 채널 본편에서 보실 수 있습니다.';
  return [String(summaryKo || '').trim(), link, String(summaryEn || '').trim(), SHORT_HASHTAGS].filter(Boolean).join('\n\n');
}
/** 발행/publish-plan.결과.json에 영상 ID가 남은(올라간) 묶음 이름. */
function uploadedPackageIds(dir) {
  let result = null;
  try { result = readJson(path.join(dir, '발행', 'publish-plan.결과.json'), null); } catch { result = null; }
  return new Set(Object.entries(result?.items || {}).filter(([, it]) => it?.videoId || it?.id).map(([k]) => k));
}
/**
 * 렌더된 쇼츠마다 발행/NN-synkbrief-youtube-hlN 묶음을 만든다. 실제 매니페스트 파일의 지문이 shorts.json · hl_N.meta.json과
 * 모두 맞는 쇼츠만 묶고, 묶지 못한 미업로드 쇼츠의 낡은 묶음은 지워 옛 영상 · 옛 설명이 올라가지 않게 한다.
 * 결과는 발행/shorts_packaged.json에 { schema, mainVideoId, packaged, skipped }로 남긴다(자동실행이 이 목록만 올린다).
 */
function buildShortBundles(dir, o, { log, koText, enText, info, introOffsetSec = 0, mainDraft = false, hasFactMismatch = false, enReviewNeeded = false }) {
  const outRoot = path.join(dir, '발행');
  const shorts = renderedShorts(dir);
  const videoId = mainVideoIdOf(dir, o);
  const highlights = highlightsWithCorner(dir);
  const chapters = readJson(path.join(dir, 'chapters.json'), { corners: [] });
  const uploaded = uploadedPackageIds(dir);
  let cornerMeta = null;
  const made = [], packaged = [], skipped = [];
  const skip = (id, packageId, reason, message) => { skipped.push({ id, packageId, reason }); log(`⚠ ${id} 쇼츠 묶음을 만들지 않았습니다: ${message}`); };
  // 영상은 있는데 렌더 기록과 맞지 않는 쇼츠도 건너뛴 쇼츠로 적는다(영상이 아예 없는 쇼츠는 아직 렌더 전이라 적지 않는다).
  const listed = readJson(path.join(dir, 'shorts', 'shorts.json'), []);
  const renderedIds = new Set(shorts.map((x) => x.id));
  for (const x of (Array.isArray(listed) ? listed : []).filter((y) => /^hl_\d+$/.test(String(y?.id))).slice(0, MAX_SHORTS)) {
    if (!renderedIds.has(x.id) && fs.existsSync(path.join(dir, 'shorts', `${x.id}.mp4`))) skip(x.id, shortPackageId(x.id), 'render_stale', '영상이 렌더 기록과 맞지 않습니다 — 렌더 단계를 다시 하세요.');
  }
  for (const s of shorts) {
    const packageId = shortPackageId(s.id);
    const curH = highlights.find((x) => x.id === s.id);
    // highlights.json이 렌더 기록(shorts.json)보다 새로 바뀌었으면 옛 구간(...s)으로 덮어 묶지 않고 건너뛴다.
    if (curH && [curH.startSec, curH.endSec, s.startSec, s.endSec].every(Number.isFinite)
      && (Math.abs(curH.startSec - s.startSec) > 0.2 || Math.abs(curH.endSec - s.endSec) > 0.2)) {
      skip(s.id, packageId, 'highlight_changed', '하이라이트 구간이 매니페스트보다 새로 바뀌었습니다 — 매니페스트와 렌더 단계를 다시 하세요.');
      continue;
    }
    const h = { ...(curH || {}), ...s };
    if (!packageId || !Number.isFinite(h.startSec) || !Number.isFinite(h.endSec)) { skip(s.id, packageId, 'unknown_range', '쇼츠 구간을 모릅니다 — 매니페스트 단계를 다시 하세요.'); continue; }
    const manifestFile = path.join(dir, s.manifestPath || `shorts/${s.id}_render_manifest.json`);
    const actual = fs.existsSync(manifestFile) ? sha256File(manifestFile) : null;
    const meta = readJson(path.join(dir, 'shorts', `${s.id}.meta.json`), null);
    if (!actual || actual !== s.manifestSha256 || meta?.manifestSha256 !== actual) { skip(s.id, packageId, 'manifest_mismatch', '렌더 매니페스트가 렌더한 뒤 바뀌었거나 없습니다 — 매니페스트와 렌더 단계를 다시 하세요.'); continue; }
    const durationSec = Number.isFinite(s.renderDurationSec) ? s.renderDurationSec : Number.isFinite(s.durationSec) ? s.durationSec : h.endSec - h.startSec;
    let m = matchShortInfo(info.shorts, h);
    if (!m) m = fallbackShortMeta({ highlight: h, cornerMeta: (cornerMeta ??= readCornerMeta(dir, chapters.corners || [])) });
    const reasons = [...new Set([...(mainDraft ? ['main_draft'] : []), ...shortDraftReasons(dir, h, { hasFactMismatch, enReviewNeeded })])];
    const srtEn = sliceSrt(enText, h.startSec, h.endSec);
    const srtKo = sliceSrt(koText, h.startSec, h.endSec);
    if (srtKo) writeFileAtomic(path.join(dir, 'shorts', `${s.id}_ko.srt`), srtKo);
    try {
      const r = buildShortPublishBundle({ outRoot, packageId, title: m.title, description: composeShortDescription({ summaryKo: m.summaryKo, summaryEn: m.summaryEn, videoId, startSec: h.startSec, introOffsetSec }),
        srtEn, durationSec, videoPath: s.mp4, tags: [...SHORT_TAGS], draft: reasons.length > 0, draftReasons: reasons });
      made.push(r);
      packaged.push(packageId);
      log(`쇼츠 ${r.draft ? '비공개 초안' : '발행'} 묶음 → ${r.dir}${videoId ? ' (본편 시각 링크 포함)' : ''}`);
    } catch (error) {
      if (error.code !== 'BUNDLE_INVALID') throw error;
      skip(s.id, packageId, 'bundle_invalid', error.message);
    }
  }
  // 이번에 묶지 못했고 아직 올리지 않은 쇼츠 묶음(지난 실행의 잔재 포함)은 지운다. 올라간 쇼츠의 폴더는 결과 대조용으로 남긴다.
  if (fs.existsSync(outRoot)) {
    for (const d of fs.readdirSync(outRoot, { withFileTypes: true })) {
      if (!d.isDirectory() || !/^\d{2}-synkbrief-youtube-hl\d+$/.test(d.name) || packaged.includes(d.name) || uploaded.has(d.name)) continue;
      fs.rmSync(path.join(outRoot, d.name), { recursive: true, force: true });
      log(`낡은 쇼츠 묶음을 치웠습니다: ${d.name}`);
    }
  }
  fs.mkdirSync(outRoot, { recursive: true });
  writeJsonAtomic(path.join(outRoot, 'shorts_packaged.json'), { schema: 'synkbrief-shorts-packaged/v1', mainVideoId: videoId, packaged, skipped });
  return made;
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
  if (!process.env.SYNK_RADIO_PARENT_CHECKED && process.argv[2] && !process.argv.includes('--help') && !process.argv.includes('--도움')) checkToolVersion();
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`\n❌ ${e.message}\n`); process.exitCode = 1; });
}
