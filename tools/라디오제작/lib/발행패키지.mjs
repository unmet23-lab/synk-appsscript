// render_manifest.json(16x9 본편 · 9x16 파생 쇼츠) — tools/synkbrief-radio-render/src/manifest.rs와 같은 칸 · 같은 값.
// 발행 묶음(원고.json + subtitles-ko/en.srt) — tools/lib/sns-publisher.js buildPlan/validateItem이 그대로 읽는다(설계 v4 §5-4 · §6).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SAMPLE_RATE, cutWav, relPosix, writeJsonAtomic, writeFileAtomic, renameWithRetry, withFileLockSync, srtTime, chapterSeconds } from './공용.mjs';
import { buildCueSheet } from './자료큐시트.mjs';

const require = createRequire(import.meta.url);
export const MODES = ['16x9', '9x16'];
export const SPEAKERS = ['host_left', 'host_right', 'host_shared'];
export const LAYOUTS = { single_card: 1, split_vs: 2 };
export const ASSET_KINDS = ['video', 'image'];
export const CLIP_POLICIES = ['loop', 'hold_last_frame'];
export const BRAND_LABEL = 'SYNK 브리핑';
const speakerOf = (s) => (SPEAKERS.includes(s) ? s : 'host_shared');

// 자산 상대 경로는 회차 폴더 기준이므로 매니페스트가 놓인 폴더 기준으로 바꿔 적는다.
// 자산별 tier · rightsVerified를 싣는다(자산별 tier가 없는 예전 큐시트만 큐의 rightsVerified를 물려받는다). 권리 확인을 알 수 없으면 적지 않아 렌더러가 미확인으로 막는다.
const renderCue = (manifestDir, episodeDir) => (c) => {
  const hasAssetTier = (c.assets || []).some((a) => a.tier !== undefined && a.tier !== null);
  return {
    id: c.id, startSec: c.startSec, durationSec: c.durationSec, tier: c.tier, layout: c.layout, sourceBadge: c.sourceBadge,
    ...(typeof c.rightsVerified === 'boolean' ? { rightsVerified: c.rightsVerified } : {}),
    assets: c.assets.map((a) => {
      const rightsVerified = typeof a.rightsVerified === 'boolean' ? a.rightsVerified : (hasAssetTier ? undefined : c.rightsVerified);
      return { path: relPosix(manifestDir, path.isAbsolute(a.path) ? a.path : path.resolve(episodeDir, a.path)), kind: a.kind, shortClipPolicy: a.shortClipPolicy || c.shortClipPolicy, ...(a.label ? { label: a.label } : {}),
        tier: a.tier ?? c.tier, ...(typeof rightsVerified === 'boolean' ? { rightsVerified } : {}) };
    }),
    ...(c.caption ? { caption: c.caption } : {}),
  };
};
const renderSegments = (segs, offset = 0, end = Infinity) => segs
  .map((s) => ({ startSec: Math.max(0, s.startSec - offset), endSec: Math.min(end, s.endSec - offset), speaker: speakerOf(s.speaker) }))
  .filter((s) => s.endSec > s.startSec);

/** 챕터 제목과 화면 글(안건 · 두 입장). 빈 칸은 적지 않는다. */
const chapterLabels = (corner, meta = {}) => ({ title: meta.title || corner.title, ...Object.fromEntries(['subtitle', 'sideALabel', 'sideBLabel'].filter((k) => meta[k]).map((k) => [k, meta[k]])) });

/** 실사 스튜디오 OLED의 요점(최대 3줄)과 출처 한 줄. 빈 칸은 적지 않는다. */
const chapterExtras = (meta = {}) => {
  const keyPoints = (Array.isArray(meta.keyPoints) ? meta.keyPoints : []).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 3);
  const sourceNote = typeof meta.sourceNote === 'string' ? meta.sourceNote.trim() : '';
  return { ...(keyPoints.length ? { keyPoints } : {}), ...(sourceNote ? { sourceNote } : {}) };
};
const renderHardsubs = (subs) => (subs || [])
  .map((h) => ({ startSec: Number(h.startSec), endSec: Number(h.endSec), text: String(h.text ?? ''), speaker: speakerOf(h.speaker) }))
  .filter((h) => h.endSec > h.startSec && h.text.trim());

/**
 * 16:9 본편. 기본은 소프트섭 전용이라 hardsubs가 빈 배열이고, studio(실사 스튜디오)에서 hardsubs16x9: true를 밝혔을 때만 46px 시네마 자막을 싣는다.
 * studio가 없으면 예전 평면 화면(classic) 명세와 칸 하나 다르지 않다.
 */
export function buildRenderManifest16x9({ episodeDir, manifestDir = episodeDir, chapters, cornerMeta = {}, speakerSegments = [], cueSheet = { cues: [] }, title = BRAND_LABEL, outputPath = 'render/episode_16x9.mp4', fonts, studio = null, hardsubs = [] }) {
  return {
    mode: '16x9',
    audioWavPath: relPosix(manifestDir, path.join(episodeDir, 'episode_full.wav')),
    outputPath, title, brandLabel: BRAND_LABEL, ...(fonts ? { fonts } : {}),
    chapters: chapters.corners.map((c) => ({
      cornerIndex: c.index, ...chapterLabels(c, cornerMeta[c.index]),
      audioStartSec: c.audioStartSec, jingleStartSec: c.jingleStartSec,
      ...chapterExtras(cornerMeta[c.index]),
    })),
    speakerSegments: renderSegments(speakerSegments),
    cueSheet: cueSheet.cues.map(renderCue(manifestDir, episodeDir)),
    ...(studio ? { studio } : {}),
    hardsubs: studio?.hardsubs16x9 === true ? renderHardsubs(hardsubs) : [],
  };
}

/**
 * 9:16 파생 쇼츠: 하이라이트(문장 경계 35~55초) 구간 오디오를 PCM 그대로 잘라 0초 기준으로 다시 맞추고, 한국어 하드섭을 싣는다.
 * B-roll은 같은 구간만으로 큐시트를 새로 만들어 2순위 누적 10초를 쇼츠 안에서 다시 센다.
 * studio(9:16 실사 스튜디오 studio3d 칸)를 주면 OLED 요점 · 출처도 싣고 실사 스튜디오로 렌더한다. 없으면 예전 평면 9:16 그대로다.
 */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 큐 앞머리에 앞 문장 끝이 붙어 있으면 하이라이트 첫 어절(1~3개)이 나오는 데서부터 남긴다. 못 찾으면 그대로. */
export function trimCueHead(text, words) {
  for (let n = Math.min(3, words.length); n >= 1; n -= 1) {
    const re = new RegExp(words.slice(0, n).map(escapeRe).join('\\s+'), 'g');
    for (const m of text.matchAll(re)) {
      if (m.index === 0) return text; // 이미 하이라이트 첫 어절로 시작한다
      if (!/[.?!。…]\s+$/.test(text.slice(0, m.index))) continue; // 앞 문장이 끝난 자리에서만 자른다
      const rest = text.slice(m.index).trim();
      if (rest) return rest;
    }
  }
  return text;
}
/**
 * 큐 꼬리에 다음 문장 시작이 붙어 있으면 하이라이트 끝 어절(1~3개)까지만 남긴다. 못 찾으면 그대로.
 * 어절은 줄 시작이나 공백 · 문장부호 뒤에서만 맞춘다(「된다.」가 「연기된다.」 한가운데서 맞지 않게).
 */
export function trimCueTail(text, words) {
  for (let n = Math.min(3, words.length); n >= 1; n -= 1) {
    const pattern = `(?<![가-힣A-Za-z0-9])${words.slice(-n).map(escapeRe).join('\\s+')}`;
    if (new RegExp(`${pattern}\\s*$`).test(text)) return text; // 이미 하이라이트 끝 어절로 끝난다
    const re = new RegExp(pattern, 'g');
    const hits = [...text.matchAll(re)].filter((m) => /^\s+\S/.test(text.slice(m.index + m[0].length)));
    const last = hits.at(-1);
    if (!last) continue;
    const head = text.slice(0, last.index + last[0].length).trim();
    if (head) return head;
  }
  return text;
}
export function buildShortsManifest({ episodeDir, highlight, sentences, cuesKo, speakerSegments = [], assets = [], chapters, cornerMeta = {}, outDir = path.join(episodeDir, 'shorts'), title = BRAND_LABEL, studio = null }) {
  const dur = highlight.endSec - highlight.startSec;
  if (dur < 35 - 1e-6 || dur > 55 + 1e-6) throw new Error(`쇼츠 구간이 35~55초 밖입니다(${dur.toFixed(2)}초).`);
  const startSample = Math.round(highlight.startSec * SAMPLE_RATE), endSample = Math.round(highlight.endSec * SAMPLE_RATE);
  const wav = path.join(outDir, `${highlight.id}.wav`);
  // 파일 끝에서 잘렸으면 요청한 길이가 아니라 실제로 잘린 길이로 자막과 큐를 맞춘다.
  const cut = cutWav(path.join(episodeDir, 'episode_full.wav'), wav, startSample, endSample);
  const offset = startSample / SAMPLE_RATE, length = cut.durationSec;
  if (length < 35 - 1e-4 || length > 55 + 1e-4) {
    for (const f of [wav, path.join(outDir, `${highlight.id}_render_manifest.json`), path.join(outDir, `${highlight.id}_cue_sheet.json`)]) fs.rmSync(f, { force: true });
    throw Object.assign(new Error(`실제로 잘린 쇼츠가 35~55초 밖입니다(${length.toFixed(2)}초).`), { code: 'SHORT_DURATION' });
  }
  const actualEndSec = offset + length;
  const hlWords = String(highlight.text || '').trim().split(/\s+/).filter(Boolean);
  const hardsubs = cuesKo.filter((c) => c.endMs / 1000 > offset && c.startMs / 1000 < offset + length)
    .map((c) => {
      let text = (c.lines || [c.text]).join('\n');
      // 경계를 걸친 큐가 앞 문장 끝이나 다음 문장 시작을 끌고 오면 잘린 소리에 맞춰 덜어 낸다.
      if (c.startMs / 1000 < offset) text = trimCueHead(text, hlWords);
      if (c.endMs / 1000 > actualEndSec) text = trimCueTail(text, hlWords);
      return { startSec: Math.max(0, c.startMs / 1000 - offset), endSec: Math.min(length, c.endMs / 1000 - offset), text, speaker: speakerOf(c.speaker) };
    })
    .filter((s) => s.endSec > s.startSec);
  const sheet = buildCueSheet({ sentences, assets, windowStartSec: highlight.startSec, windowEndSec: Math.min(highlight.endSec, actualEndSec) });
  const rebased = { ...sheet, cues: sheet.cues.map((c) => ({ ...c, startSec: Number((c.startSec - offset).toFixed(3)) })) };
  const corner = chapters ? [...chapters.corners].reverse().find((c) => c.audioStartSec <= highlight.startSec) : null;
  const manifest = {
    mode: '9x16', audioWavPath: relPosix(outDir, wav), outputPath: `${highlight.id}_9x16.mp4`, title, brandLabel: BRAND_LABEL,
    chapters: [{ cornerIndex: corner?.index || 1, ...chapterLabels({ title: corner?.title || title }, cornerMeta[corner?.index]), audioStartSec: 0, jingleStartSec: null,
      ...(studio ? chapterExtras(cornerMeta[corner?.index]) : {}) }],
    speakerSegments: renderSegments(speakerSegments, offset, length),
    cueSheet: rebased.cues.map(renderCue(outDir, episodeDir)),
    ...(studio ? { studio } : {}),
    hardsubs,
  };
  writeJsonAtomic(path.join(outDir, `${highlight.id}_render_manifest.json`), manifest);
  writeJsonAtomic(path.join(outDir, `${highlight.id}_cue_sheet.json`), rebased);
  return { manifest, cueSheet: rebased, publishBlockedReason: rebased.publishBlockedReason, audioPath: wav };
}

const isRemotePath = (p) => {
  const t = String(p).trim();
  const i = t.indexOf(':');
  if (i >= 2 && /^[a-z0-9+.-]+$/i.test(t.slice(0, i))) return true; // 드라이브 글자(C:)는 한 글자라 여기 걸리지 않는다
  return /^[\\/]{2}/.test(t) && !/^\\\\\?\\[a-z]:[\\/]/i.test(t);  // UNC(//host · \\host). \\?\C:\ 같은 로컬 디스크는 허용
};
const isRect = (r) => Array.isArray(r) && r.length === 4 && r.every((n) => Number.isInteger(n));
export const STUDIO_PATH_KEYS = ['plateLeft', 'plateRight', 'plateShared', 'ledLeft', 'ledRight', 'dollyVideo', 'dollyRects'];
/** studio 칸 검사(manifest.rs plan_studio와 같은 까닭). 경로가 실제로 있는지는 렌더러가 본다. */
function studioErrors(s, mode) {
  const errors = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['studio 꼴'];
  if (mode !== '16x9' && mode !== '9x16') errors.push(`studio는 16x9 · 9x16 전용(받음 ${mode})`);
  if (s.theme !== 'studio3d') errors.push(`studio.theme: ${s.theme}`);
  if (!isRect(s.oledRect)) errors.push('studio.oledRect: 정수 4개 필요');
  for (const k of ['plateLeft', 'plateRight', 'plateShared']) if (typeof s[k] !== 'string' || !s[k].trim()) errors.push(`studio.${k} 없음`);
  for (const k of STUDIO_PATH_KEYS) {
    if (s[k] === undefined || s[k] === null) continue;
    if (typeof s[k] !== 'string' || !s[k].trim()) errors.push(`studio.${k} 꼴`);
    else if (isRemotePath(s[k])) errors.push(`studio.${k}: 원격 경로 ${s[k]}`);
  }
  for (const k of ['ledLeft', 'ledRight']) {
    if ((s[k] == null) !== (s[`${k}Rect`] == null)) errors.push(`studio.${k}와 ${k}Rect는 함께 주어야 함`);
    else if (s[`${k}Rect`] != null && !isRect(s[`${k}Rect`])) errors.push(`studio.${k}Rect: 정수 4개 필요`);
  }
  if ((s.dollyVideo == null) !== (s.dollyRects == null)) errors.push('studio.dollyVideo와 dollyRects는 함께 주어야 함');
  if ('hardsubs16x9' in s && typeof s.hardsubs16x9 !== 'boolean') errors.push('studio.hardsubs16x9 꼴');
  return errors;
}

/** manifest.rs가 받는 꼴인지 미리 검사한다(렌더 전에 같은 까닭으로 막는다). */
export function validateRenderManifest(m) {
  const errors = [];
  if (!MODES.includes(m.mode)) errors.push(`mode: ${m.mode}`);
  if (typeof m.audioWavPath !== 'string' || !m.audioWavPath) errors.push('audioWavPath 없음');
  if (m.mode === '16x9' && m.studio?.hardsubs16x9 !== true && (m.hardsubs || []).length) errors.push('16x9 본편 hardsubs는 비어 있어야 함');
  if (m.studio !== undefined && m.studio !== null) errors.push(...studioErrors(m.studio, m.mode));
  if (!Array.isArray(m.hardsubs)) errors.push('hardsubs 배열 없음');
  for (const c of m.chapters || []) if (typeof c.title !== 'string' || !Number.isFinite(c.audioStartSec)) errors.push(`챕터 ${c.cornerIndex} 꼴`);
  for (const s of m.speakerSegments || []) if (!SPEAKERS.includes(s.speaker) || !(s.endSec >= s.startSec)) errors.push(`화자 구간 ${JSON.stringify(s)}`);
  for (const c of m.cueSheet || []) {
    if (![1, 2].includes(c.tier)) errors.push(`큐 ${c.id}: tier`);
    const names = String(c.sourceBadge || '').split(' / ').filter((b) => /^\s*출처\s*:/.test(b)).map((b) => b.replace(/^\s*출처\s*:/, '').split('·')[0].trim());
    if (!String(c.sourceBadge || '').trim() || names.some((n) => n.length < 2 || /^(?:확인\s?필요|undefined|null)$/.test(n))) errors.push(`큐 ${c.id}: 출처 배지 없음`);
    if (!(c.layout in LAYOUTS)) errors.push(`큐 ${c.id}: layout`);
    else if (c.assets.length !== LAYOUTS[c.layout]) errors.push(`큐 ${c.id}: 자산 ${LAYOUTS[c.layout]}개 필요`);
    // manifest.rs와 같은 판정: 자산 등급 = asset.tier ?? cue.tier, 2순위 자산이 하나라도 있으면 큐는 2순위(10초), 모두 1순위면 15초.
    const hasAssetTier = (c.assets || []).some((a) => a.tier !== undefined && a.tier !== null);
    const assetTiers = (c.assets || []).map((a) => a.tier ?? c.tier);
    const effTier = assetTiers.some((t) => t === 2) ? 2 : 1;
    if ('rightsVerified' in c && typeof c.rightsVerified !== 'boolean') errors.push(`큐 ${c.id}: rightsVerified 꼴`);
    if (effTier === 2 && c.durationSec > 10 + 1e-9) errors.push(`큐 ${c.id}: 2순위 10초 초과`);
    if (effTier === 1 && c.durationSec > 15 + 1e-9) errors.push(`큐 ${c.id}: 1순위 15초 초과`);
    for (const [i, a] of (c.assets || []).entries()) {
      if (![1, 2].includes(assetTiers[i])) errors.push(`큐 ${c.id}: 자산 tier ${a.tier}`);
      if ('rightsVerified' in a && typeof a.rightsVerified !== 'boolean') errors.push(`큐 ${c.id}: 자산 rightsVerified 꼴`);
      // 2순위 자산은 rightsVerified: true가 명시되어야 렌더러가 받는다(자산별 tier가 적힌 큐에서는 큐 수준 폴백 금지).
      const verified = hasAssetTier ? a.rightsVerified : (a.rightsVerified !== undefined ? a.rightsVerified : c.rightsVerified);
      if (assetTiers[i] === 2 && verified !== true) errors.push(`큐 ${c.id}: 2순위 자산 권리 미확인 ${a.path}`);
      if (!ASSET_KINDS.includes(a.kind)) errors.push(`큐 ${c.id}: kind ${a.kind}`);
      if (a.shortClipPolicy && !CLIP_POLICIES.includes(a.shortClipPolicy)) errors.push(`큐 ${c.id}: shortClipPolicy`);
      if (/^[a-z][a-z0-9+.-]+:/i.test(a.path) && !/^[a-z]:[\\/]/i.test(a.path)) errors.push(`큐 ${c.id}: 원격 경로 ${a.path}`);
    }
  }
  for (const h of m.hardsubs || []) if (!(h.endSec > h.startSec) || !String(h.text || '').trim() || (h.speaker && !SPEAKERS.includes(h.speaker))) errors.push(`자막 ${JSON.stringify(h).slice(0, 60)}`);
  return errors;
}

// ── 발행 묶음 ──────────────────────────────────────────────────────────
export const AUTO_DUB_POLICY = Object.freeze({ targetLanguages: ['en'], manualReviewFirstEpisodes: 5 });
// 이번 실행이 새로 만들지 않았으면 이전_ 이름으로 남기는 파일: 지난 영상 · 썸네일과, 원고.json보다 먼저 읽혀 옛 문구를 되살리는 제목 · 게시문안.
const OWNED_FILE = /^(?:video\.(?:mp4|mov)|thumbnail\.(?:jpe?g|png|webp)|제목\.txt|게시문안\.txt)$/i;
const SRT_STAMP = /^\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/m;
/** 자막 본문을 읽는다. 시각 줄(-->)이 든 글은 본문, 아니면 경로로 보고 파일이 있어야 한다. 경로 글자를 자막으로 쓰는 일은 없다. */
function readSrt({ file, text, label }) {
  const asPath = file || (typeof text === 'string' && text.trim() && !text.includes('-->') ? text.trim() : null);
  if (!asPath && !(typeof text === 'string' && text.trim())) throw Object.assign(new Error(`${label} 자막이 없습니다(subtitles-ko.srt · subtitles-en.srt 둘 다 필요)`), { code: 'BUNDLE_INVALID' });
  if (asPath && !(fs.existsSync(asPath) && fs.statSync(asPath).isFile())) throw Object.assign(new Error(`${label} 자막 파일 없음: ${asPath}`), { code: 'BUNDLE_INVALID' });
  const body = asPath ? fs.readFileSync(asPath, 'utf8') : text;
  if (!SRT_STAMP.test(body)) throw Object.assign(new Error(`${label} 자막에 시각 줄(-->)이 없습니다${asPath ? `: ${asPath}` : ''}`), { code: 'BUNDLE_INVALID' });
  return body;
}

export const EN_REVIEW_HINT = ' 영어 자막은 subtitles-en.qa.json의 줄을 확인해 번역할줄.json을 고친 뒤 자막 --번역파일 번역할줄.json으로 다시 만드세요.';
/**
 * sns-발행.js가 읽는 묶음 폴더(<outRoot>/01-synkbrief-youtube/)를 만든다. 사실 불일치나 미승인 2순위 자산이 있으면
 * 자동 공개 묶음을 만들지 않고, --초안(draft)일 때만 비공개 초안(원고.json draft: true)으로 만든다.
 */
export function buildPublishBundle({ outRoot, packageId = '01-synkbrief-youtube', title, description, en, srtKo, srtEn, srtKoPath = null, srtEnPath = null, durationSec = null, videoPath = null, thumbnailPath = null,
  hasFactMismatch = false, publishBlockedReason = null, enReviewNeeded = false, draft = false, playlist = null }) {
  const reasons = [hasFactMismatch ? 'fact_mismatch' : null, publishBlockedReason, enReviewNeeded ? 'en_subtitle_review_needed' : null].filter(Boolean);
  if (reasons.length && !draft) throw Object.assign(new Error(`자동 공개 묶음을 만들지 않습니다(${reasons.join(', ')}). 사람 확인 뒤 다시 하거나 --초안으로 비공개 초안만 만드세요.${enReviewNeeded ? EN_REVIEW_HINT : ''}`), { code: 'PUBLISH_BLOCKED', reasons });
  const { chapterErrors } = require('../../lib/sns-publisher.js');
  const chapterOptions = { required: true, totalDurationSec: durationSec };
  const errors = [...chapterErrors(description, 'ko 설명', chapterOptions), ...chapterErrors(en?.description, 'en 설명', chapterOptions)];
  if (!String(title || '').trim() || title.length > 100) errors.push('ko 제목은 1~100자');
  if (!String(en?.title || '').trim() || en.title.length > 100) errors.push('en 제목은 1~100자');
  if (String(description || '').length > 5000 || String(en?.description || '').length > 5000) errors.push('설명은 5000자 이하');
  if (errors.length) throw Object.assign(new Error(`발행 묶음 검사 실패: ${errors.join(', ')}`), { code: 'BUNDLE_INVALID', errors });
  const koBody = readSrt({ file: srtKoPath, text: srtKo, label: '한국어' });
  const enBody = readSrt({ file: srtEnPath, text: srtEn, label: '영어' });
  for (const [file, label] of [[videoPath, '영상'], [thumbnailPath, '썸네일']]) if (file && !fs.existsSync(file)) throw Object.assign(new Error(`${label} 파일 없음: ${file}`), { code: 'BUNDLE_INVALID' });
  const dir = path.join(outRoot, packageId);
  const staging = path.join(outRoot, `.${packageId}.준비.${process.pid}`);
  const manuscript = {
    id: packageId, brand: 'synkbrief', platform: 'YouTube', format: 'radio-longform', title, caption: description, language: 'ko', audioLanguage: 'ko',
    localizations: { en: { title: en.title, description: en.description } }, autoDubPolicy: { ...AUTO_DUB_POLICY, targetLanguages: [...AUTO_DUB_POLICY.targetLanguages] }, alt: [],
    containsSyntheticMedia: true, ...(Number.isFinite(durationSec) && durationSec > 0 ? { durationSec } : {}),
    ...(playlist ? { playlist } : {}), ...(draft ? { draft: true, draftReasons: reasons } : {}),
  };
  // 제목과 본문의 정본은 원고.json 하나다(제목.txt · 게시문안.txt를 따로 만들지 않는다).
  // 옆 폴더에 모두 준비한 뒤 이번에 만든 파일만 하나씩 바꾸고 원고.json을 마지막에 바꾼다. 본문.md · 링크.txt · 다른 언어 자막 · 메모는 건드리지 않는다.
  fs.mkdirSync(outRoot, { recursive: true });
  withFileLockSync(path.join(outRoot, `${packageId}.bundle.lock`), 'bundle', () => {
    try {
      fs.mkdirSync(staging, { recursive: true });
      writeFileAtomic(path.join(staging, 'subtitles-ko.srt'), koBody);
      writeFileAtomic(path.join(staging, 'subtitles-en.srt'), enBody);
      if (videoPath) fs.copyFileSync(videoPath, path.join(staging, 'video.mp4'));
      if (thumbnailPath) fs.copyFileSync(thumbnailPath, path.join(staging, `thumbnail${path.extname(thumbnailPath).toLowerCase()}`));
      writeJsonAtomic(path.join(staging, '원고.json'), manuscript);
      const names = fs.readdirSync(staging).filter((n) => n !== '원고.json');
      fs.mkdirSync(dir, { recursive: true });
      const undo = [];
      try {
        for (const name of fs.readdirSync(dir)) {
          if (!OWNED_FILE.test(name) || names.includes(name.toLowerCase())) continue;
          const from = path.join(dir, name), to = path.join(dir, `이전_${name}`);
          renameWithRetry(from, to);
          undo.push(() => renameWithRetry(to, from));
        }
        for (const name of [...names, '원고.json']) {
          const final = path.join(dir, name), keep = path.join(staging, `되돌림_${name}`);
          const had = fs.existsSync(final);
          if (had) { try { fs.linkSync(final, keep); } catch { fs.copyFileSync(final, keep); } }
          renameWithRetry(path.join(staging, name), final);
          undo.push(() => (had ? renameWithRetry(keep, final) : fs.rmSync(final, { force: true })));
        }
      } catch (error) {
        for (const step of undo.reverse()) step();
        throw error;
      }
    } finally { fs.rmSync(staging, { recursive: true, force: true }); }
  });
  return { dir, manuscript, draft: !!draft, reasons };
}

// ── 쇼츠 발행 묶음 ────────────────────────────────────────────────────
const SRT_BLOCK_TIME = /^\s*(\d{2,}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2,}):(\d{2}):(\d{2}),(\d{3})/;
export function* srtCues(srtBody) {
  const ms = (h, m, sec, r) => ((Number(h) * 60 + Number(m)) * 60 + Number(sec)) * 1000 + Number(r);

  for (const block of String(srtBody ?? '').replace(/\r\n/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n').filter((l, i, all) => !(i === 0 && !l.trim() && all.length > 1));
    const at = lines.findIndex((l) => SRT_BLOCK_TIME.test(l));
    if (at < 0) continue;
    const m = SRT_BLOCK_TIME.exec(lines[at]);
    const a = ms(m[1], m[2], m[3], m[4]), b = ms(m[5], m[6], m[7], m[8]);
    const text = lines.slice(at + 1).join('\n').trim();
    if (text && b > a) yield { startMs: a, endMs: b, text };
  }
}

/**
 * 본편 SRT에서 [startSec, endSec]와 겹치는 큐만 골라 00:00:00,000 기준으로 옮기고 번호를 1..N으로 다시 매긴다.
 * 구간 밖으로 삐져나온 큐는 구간 안으로 자른다. 남는 큐가 없으면 null.
 */
export function sliceSrt(srtBody, startSec, endSec) {
  const startMs = Math.round(Number(startSec) * 1000), endMs = Math.round(Number(endSec) * 1000);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
  const out = [];
  for (const { startMs: a, endMs: b, text } of srtCues(srtBody)) {
    const from = Math.max(a, startMs) - startMs, to = Math.min(b, endMs) - startMs;
    if (to <= from) continue;
    out.push(`${out.length + 1}\n${srtTime(from)} --> ${srtTime(to)}\n${text}`);
  }
  return out.length ? `${out.join('\n\n')}\n` : null;
}

export const SHORT_ACCOUNT_KEY = 'synkbrief-youtube';
/**
 * 쇼츠 발행 묶음(<outRoot>/<packageId>/: 원고.json · video.mp4 · subtitles-en.srt)을 만든다.
 * 한국어는 영상에 하드섭으로 구워져 있어 자막 파일을 따로 올리지 않고(할당량 400단위 절약), 영어 자막만 싣는다.
 * 썸네일은 넣지 않는다(9:16 실사 프레임이 그대로 세로 썸네일이 된다). 다국어(localizations)도 넣지 않는다.
 */
export function buildShortPublishBundle({ outRoot, packageId, title, description, srtEn = null, srtEnPath = null, durationSec, videoPath, tags = [], draft = false, draftReasons = [] }) {
  const errors = [];
  if (!/^\d{2}-synkbrief-youtube-hl\d+$/.test(String(packageId || ''))) errors.push(`묶음 이름이 NN-synkbrief-youtube-hlN 꼴이 아님: ${packageId}`);
  if (!String(title || '').trim() || String(title).length > 100) errors.push('쇼츠 제목은 1~100자');
  if (!String(description || '').trim() || String(description).length > 5000) errors.push('쇼츠 설명은 1~5000자');
  if (!(Number.isFinite(durationSec) && durationSec > 0 && durationSec <= 60)) errors.push(`쇼츠 길이는 0초 초과 60초 이하(받음 ${durationSec})`);
  if (!videoPath || !fs.existsSync(videoPath)) errors.push(`쇼츠 영상 파일 없음: ${videoPath}`);
  if (errors.length) throw Object.assign(new Error(`쇼츠 묶음 검사 실패: ${errors.join(', ')}`), { code: 'BUNDLE_INVALID', errors });
  const enBody = srtEnPath || (typeof srtEn === 'string' && srtEn.trim()) ? readSrt({ file: srtEnPath, text: srtEn, label: '영어' }) : null;
  const dir = path.join(outRoot, packageId);
  const staging = path.join(outRoot, `.${packageId}.준비.${process.pid}`);
  const manuscript = {
    id: packageId, accountKey: SHORT_ACCOUNT_KEY, brand: 'synkbrief', platform: 'YouTube', format: 'radio-short', title, caption: description,
    language: 'ko', audioLanguage: 'ko', tags: (Array.isArray(tags) ? tags : []).map(String), alt: [], containsSyntheticMedia: true, durationSec: Number(durationSec.toFixed(3)),
    ...(draft ? { draft: true, draftReasons: Array.isArray(draftReasons) ? draftReasons : [] } : {}),
  };
  fs.mkdirSync(outRoot, { recursive: true });
  withFileLockSync(path.join(outRoot, `${packageId}.bundle.lock`), 'bundle', () => {
    try {
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging, { recursive: true });
      if (enBody) writeFileAtomic(path.join(staging, 'subtitles-en.srt'), enBody);
      fs.copyFileSync(videoPath, path.join(staging, 'video.mp4'));
      writeJsonAtomic(path.join(staging, '원고.json'), manuscript);
      fs.mkdirSync(dir, { recursive: true });
      // 지난 실행이 남긴 영어 자막이 이번에 없으면 이전_ 이름으로 비켜 둔다(옛 자막이 새 쇼츠에 붙지 않게).
      if (!enBody && fs.existsSync(path.join(dir, 'subtitles-en.srt'))) renameWithRetry(path.join(dir, 'subtitles-en.srt'), path.join(dir, '이전_subtitles-en.srt'));
      for (const name of [...(enBody ? ['subtitles-en.srt'] : []), 'video.mp4', '원고.json']) renameWithRetry(path.join(staging, name), path.join(dir, name));
    } finally { fs.rmSync(staging, { recursive: true, force: true }); }
  });
  return { dir, manuscript, draft: !!draft };
}

export const composeDescription = (intro, chaptersText) => `${String(intro || '').trim()}\n\n${chaptersText.trim()}\n`;

// ── 인트로 오프셋 시프트 ──────────────────────────────────────────────
const SRT_TIME_LINE = /^(\s*)(\d{2,}):(\d{2}):(\d{2}),(\d{3})(\s*-->\s*)(\d{2,}):(\d{2}):(\d{2}),(\d{3})/;
/** SRT의 모든 시각 줄에 offsetMs를 더한다(분 · 시 올림 포함). 0이면 원문 그대로. */
export function shiftSrt(srtBody, offsetMs) {
  const off = Math.round(Number(offsetMs) || 0);
  if (!off) return srtBody;
  const ms = (h, m, s, r) => ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(r);
  return String(srtBody).split(/(\r?\n)/).map((line) => {
    const m = SRT_TIME_LINE.exec(line);
    if (!m) return line;
    return `${m[1]}${srtTime(ms(m[2], m[3], m[4], m[5]) + off)}${m[6]}${srtTime(ms(m[7], m[8], m[9], m[10]) + off)}${line.slice(m[0].length)}`;
  }).join('');
}

// sns-publisher.js의 CHAPTER_LINE과 같은 꼴(줄 머리의 [H:]MM:SS 뒤 빈칸과 글).
const CHAPTER_ROW = /^(\s*)((?:\d{1,2}:)?\d{1,2}:\d{2})(\s+)(\S.*)$/;
const MIN_CHAPTER_GAP_SEC = 10; // 유튜브 챕터 최소 길이
const chapterStamp = (sec) => {
  const t = Math.max(0, Math.round(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
/**
 * 설명 속 유튜브 챕터 시각을 offsetSec만큼 밀고(반올림), 맨 앞에 00:00 인트로 챕터를 둔다.
 * 유튜브는 10초보다 짧은 챕터를 받지 않으므로, 밀린 첫 챕터가 10초 전에 시작하면 인트로 줄을 따로 두지 않고
 * 첫 챕터를 00:00에 둔 채 「인트로 / 첫 챕터」로 합친다. 이미 인트로 줄이 있으면 원문 그대로다(두 번 불러도 같다).
 */
export function shiftChapterDescription(description, offsetSec, { introLabel = 'SYNK 브리핑 인트로' } = {}) {
  const off = Number(offsetSec);
  if (!(off > 0) || typeof description !== 'string') return description;
  const lines = description.split('\n');
  const rows = lines.map((l, i) => ({ i, m: CHAPTER_ROW.exec(l.replace(/\r$/, '')) })).filter((r) => r.m);
  if (!rows.length) return description;
  const first = rows[0].m;
  if (chapterSeconds(first[2]) === 0 && first[4].startsWith(introLabel)) return description;
  const out = [...lines];
  for (const { i, m } of rows) {
    const cr = lines[i].endsWith('\r') ? '\r' : '';
    out[i] = `${m[1]}${chapterStamp(chapterSeconds(m[2]) + off)}${m[3]}${m[4]}${cr}`;
  }
  const firstShifted = Math.round(chapterSeconds(first[2]) + off);
  const cr = lines[rows[0].i].endsWith('\r') ? '\r' : '';
  if (firstShifted >= MIN_CHAPTER_GAP_SEC) out.splice(rows[0].i, 0, `${first[1]}00:00 ${introLabel}${cr}`);
  else out[rows[0].i] = `${first[1]}00:00${first[3]}${introLabel} / ${first[4]}${cr}`;
  return out.join('\n');
}
