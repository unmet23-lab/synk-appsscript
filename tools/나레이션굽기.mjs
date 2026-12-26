#!/usr/bin/env node
// 나레이션 굽기(Typecast, ElevenLabs) 공용 도구
//   node tools/나레이션굽기.mjs <계획.json>                 미리보기: 줄·글자·캐시에 있는 줄·새로 살 글자(키·네트워크·파일 쓰기 없음)
//   node tools/나레이션굽기.mjs <계획.json> --굽기          캐시에 없는 줄만 사고 모든 줄을 다듬어 출력 폴더에 둔다
//   node tools/나레이션굽기.mjs <계획.json> --다듬기        사지 않고 캐시에 있는 줄만 다시 다듬는다(유료 호출 없음)
//       [--줄 a01,b01] 그 줄만 산다 · [--판 natural,fun] 그 판만 · [--최대 3000] 한 번에 살 글자 상한(넘으면 멈춤)
//       [--목소리 tc_…[:이름]] 모든 줄의 목소리를 이것으로(판·줄·배역 단위 목소리도 덮음) · [--출력 폴더] [--src기준 폴더] [--ts 파일] 계획 파일의 값을 덮는다
//       [--키파일 파일] [--일레븐키파일 파일] [--json]
//   voice, character, role 또는 --목소리에 mongle/solio/noya/yuzu/bito/moru나 한글명을 쓰면 정본 음성과 효과를 쓴다.
//   연속 대사의 첫 줄에만 기동음을 넣는다. 줄의 ping으로 바꾸거나 줄 또는 계획의 dsp:false로 효과를 끈다.
//   ElevenLabs 키는 ELEVENLABS_API_KEY 또는 ~/SYNK_보안/elevenlabs.txt에서 읽고 원음은 elevenlabs-cache에 둔다.
//   node tools/나레이션굽기.mjs --잔량                      Typecast 남은 크레딧만 읽는다(굽지 않음, 반영은 늦다)
//   node tools/나레이션굽기.mjs --키파일-열기               키 파일이 없으면 빈 파일을 만들고 메모장을 연다(키는 읽지 않는다)
// 키: ~/SYNK_보안/타입캐스트.txt 첫 줄을 메모리로만 읽는다. 결제·충전·키 만들기 기능은 없고, 잔량이 모자라면 멈춘다.
// 캐시: 저장소 밖 Documents/synk-vendor/typecast-cache/<목소리>/<요청 해시>.wav(+ 낱말 시각 .json). 목소리·설정·글이 같으면 다시 사지 않는다.
//   열쇠는 tools/lib/타입캐스트.cjs(미니게임 목소리·LAB 관용구 나레이션과 같은 셈)라 옛 원본(lab-topik-narration·minigame-voice)도 쓴다.
//   새 PC로 옮길 때 이 캐시 폴더를 같이 옮기지 않으면 같은 줄을 다시 산다(10-17 관용구 퀴즈 #2 277자).
// 사람이 하는 일은 그대로 둔다: 목소리 고르기(계획의 voice), 굽고 나서 귀로 듣기(take mp3·줄 파일), 받아쓰기 확인(tools/자막맞추기.py 대조).
//
// 계획 파일(JSON, 경로는 계획 파일 기준):
//   { "voice": {"id": "tc_…", "name": "범수"},
//     "defaults": {"model": "ssfm-v30", "lang": "ko", "emotion": "normal", "intensity": 1, "tempo": 1.12, "seed": 1018, "lufs": -17},
//     "out": "vo", "srcBase": null, "trim": "both", "ts": null, "limits": [{"from": 0, "to": 7.9}],
//     "lines": [{"id": "a01", "text": "읽는 글", "show": "화면 글(선택)", "at": 0.03, "cut": 1.06, "speed": 1.05, …줄마다 덮을 설정}],
//     "versions": {"fun": {"defaults": {…}, "lines": […]}},   ← lines 대신 판을 여럿 둘 때(출력은 out/<판>/)
//     "take": {"lead": 0.3, "gap": 0.35, "breakGap": 0.5, "breaks": ["c1"], "tail": 0.4, "lufs": -15.9, "limiter": 0.89,
//              "wav": "take/take.wav", "mp3": "듣기/take.mp3"} }   ← 이어 붙인 듣기 판(판이 없을 때)
//   옛 모양도 읽는다: segments(= lines)·variants(이어 붙이지 않는 추가 줄)·voices+role·previous(= prev)·smart:true(= emotion smart).
//   emotion은 normal·happy·sad·angry·whisper·toneup·tonedown 또는 smart(앞뒤 글 prev·next를 읽고 감정을 정함, ssfm-v30만).
//   speed는 가속(1~2)만 받는다 — 굽고 나서 atempo(음높이 그대로, 요청에 안 들어가 다시 사지 않음). 감속(1 미만)은 ffmpeg atempo가
//   목소리를 물먹은 기계음으로 찌그러뜨려 계획 단계에서 막는다(12-02 LAB 편들이 tempo 0.75 위에 speed 0.66을 겹쳐 0.5배속으로 망가짐).
//   느리게 읽을 때는 speed를 빼고 Typecast tempo(0.8~0.95)로 다시 굽는다. tempo 0.8 미만은 미리보기와 다듬기에서 알린다.
//   cut은 받아쓰기로 잰 말끝에서 자르고 0.06초 페이드.
//   lufs는 줄 파일의 크기다(2026-10-28부터). Typecast에는 늘 requestLufs(기본 −26)로 요청하고, 다듬을 때 그 차이만큼 키운 뒤
//   리미터(−1 dBFS)로 봉우리만 누른다 — Typecast는 목표 크기를 맞추며 0 dBFS를 넘는 봉우리를 그냥 잘라 보내서다(−15.5로 산 줄의 70%).
//   lufs만 바꾸면 다시 사지 않는다. 옛 계획을 그때 산 원본 그대로 다시 다듬을 때만 계획에 "requestLufs": "line"(줄의 lufs로 요청, 키우기 없음).
//   다듬을 때 캐시 원본의 꽉 찬 표본(잘림)을 세어 3개 이상이면 알린다.
//   다듬은 줄의 최고 음높이도 재어 560Hz를 넘으면 알린다 — 감정 세기 1.3 · toneup 1.2는 여자 목소리를 600Hz 넘게 올려 목소리가 뒤집혀 깨진다(10-28).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import T from './lib/타입캐스트.cjs';

const require = createRequire(import.meta.url);
const toolDir = path.dirname(fileURLToPath(import.meta.url));
const localAssets = require('./lib/마스코트자산.js');
// 미디어가 빠진 작업 사본에서는 시트가 있는 공용 작업본의 같은 조회 창구를 쓴다.
const root = path.resolve(toolDir, '..');
const assets = fs.existsSync(path.join(root, localAssets.오리지널시트)) ? localAssets
  : require(path.join(require('./lib/공용작업본.js').공용작업본(root), 'tools/lib/마스코트자산.js'));
const originals = new Set(assets.오리지널목록().flatMap(({ id, 이름 }) => [id, 이름]));
const isOriginal = (key) => typeof key === 'string' && originals.has(key.trim().toLowerCase());
const run = promisify(execFile);
const FFMPEG = process.env.SYNK_FFMPEG_EXE || 'ffmpeg', FFPROBE = process.env.SYNK_FFPROBE_EXE || 'ffprobe';
const DEFAULTS = { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: 1, seed: 1003, lufs: -17 };
// 요청 크기: 말소리 봉우리는 크기보다 15~17 dB 위라 −15.5·−17로 요청하면 0 dBFS를 넘어 잘린다. −26이면 26 dB 여유.
export const REQUEST_LUFS = -26, LIMIT = 0.89, CLIP_WARN = 3, PITCH_WARN = 560;
// Typecast tempo가 이보다 낮으면 늘어져 들린다(12-02 — 0.75로 산 배우는 말이 어색했다). 막지는 않고 알린다(옛 계획 호환).
export const SLOW_TEMPO = 0.8;
const slowTempoWarning = (l) => (l.voice?.provider === 'typecast' && l.settings.tempo < SLOW_TEMPO ? `${l.id}: Typecast tempo ${l.settings.tempo}는 ${SLOW_TEMPO} 미만이라 지나치게 느릴 수 있습니다 — 자연스러운 0.8~1.0 범위를 권장합니다` : null);
const ID = /^[A-Za-z0-9가-힣._-]{1,60}$/;
const TOOL = 'tools/나레이션굽기.mjs';
const hangul = (text) => [...String(text)].filter((c) => /[가-힣]/.test(c)).length;
const rel = (from, to) => path.relative(from, to).split(path.sep).join('/');

// ── 계획 읽기 ────────────────────────────────────────────────────────────
function pickVoice(v) {
  if (!v) return null;
  const [id, name] = typeof v === 'string' ? v.split(':') : [v.character || v.캐릭터 || v.id || v.voice_id, v.name || v.이름];
  if (T.VOICE_ID.test(id || '')) return { id, name: name || (typeof v === 'string' ? id : v.id), provider: 'typecast', character: null };
  if (!isOriginal(id)) throw Error('목소리 id 모양이 아닙니다(tc_… 24자리 또는 오리지널 6종 mongle/solio/noya/yuzu/bito/moru): ' + JSON.stringify(v));
  const info = assets.오리지널목소리정보(id.trim().toLowerCase()); // r2 CA6: ' Solio ' 같은 입력도 정본 키로 찾는다
  return { id: info.voice.voiceId, name: name || info.이름, provider: info.voice.provider, character: info.id, canonVoice: info.voice };
}
function elevenRequest(s, text) {
  return { provider: 'elevenlabs', model_id: s.model, voice_id: s.voiceId, text, language_code: s.lang, output_format: 'pcm_48000',
    voice_settings: { stability: s.stability, similarity_boost: s.similarityBoost, style: s.style, speed: s.tempo } };
}
function normLine(raw, base, voices, problems, where, forced = null, requestLufs = REQUEST_LUFS) {
  const l = { ...raw };
  if (l.previous !== undefined && l.prev === undefined) l.prev = l.previous;
  if (l.smart === true) l.emotion = 'smart';
  const overrides = { ...base, ...l };
  // --목소리는 판·줄·배역 단위 목소리까지 모두 덮는다(다른 목소리로 사는 일이 없게)
  const roleVoice = voices && Object.hasOwn(voices, l.role) ? voices[l.role] : isOriginal(l.role) && l.role;
  const voice = forced || pickVoice(l.character || l.캐릭터 || overrides.voice || roleVoice) || base.voiceObj;
  const character = voice?.character ?? null, canon = voice?.canonVoice;
  const eleven = voice?.provider === 'elevenlabs';
  const s = { ...DEFAULTS, ...overrides };
  if (canon) {
    const p = canon.params;
    if (!overrides.model || (eleven && overrides.model === DEFAULTS.model)) s.model = canon.model;
    if (eleven) {
      s.tempo = overrides.tempo ?? p.speed;
      s.stability = overrides.stability ?? p.stability;
      s.similarityBoost = l.similarityBoost ?? l.similarity_boost ?? base.similarityBoost ?? base.similarity_boost ?? p.similarityBoost;
      s.style = overrides.style ?? p.style;
    } else {
      s.tempo = overrides.tempo ?? p.tempo ?? 1;
      s.intensity = overrides.intensity ?? p.emotionIntensity ?? 1;
      const smart = overrides.smart ?? (p.emotionType === 'smart');
      s.emotion = overrides.emotion ?? (smart ? 'smart' : p.emotionPreset || 'normal');
      if (requestLufs !== 'line') requestLufs = REQUEST_LUFS;
    }
  }
  const id = String(l.id ?? '');
  if (!ID.test(id)) problems.push(`${where}: 줄 id가 비었거나 파일 이름에 못 쓰는 글자가 있음 ${JSON.stringify(l.id)}`);
  if (!String(l.text ?? '').trim()) problems.push(`${where}/${id}: 읽을 글(text)이 비었음`);
  if (!voice) problems.push(`${where}/${id}: 목소리가 없음(계획의 voice나 --목소리)`);
  // r3 GA7: true · [1] · "1"은 비교할 때 숫자로 바뀌어 범위 검사를 지나가므로 모양부터 본다
  const tempoIsNumber = typeof s.tempo === 'number' && Number.isFinite(s.tempo);
  if (eleven) {
    if (typeof s.lang !== 'string' || !s.lang.trim()) problems.push(`${where}/${id}: 언어(lang)가 비었음`);
    // r2 CA4: ElevenLabs speed는 0.7~1.2만 받는다 — 유료 구매(Typecast 줄 포함)를 시작하기 전에 계획에서 막는다.
    if (tempoIsNumber && !(s.tempo >= 0.7 && s.tempo <= 1.2)) problems.push(`${where}/${id}: ElevenLabs tempo(speed)는 0.7~1.2 ${s.tempo}`);
  } else {
    if (s.emotion !== 'smart' && !T.PRESETS.includes(s.emotion)) problems.push(`${where}/${id}: 모르는 감정 ${s.emotion}`);
    if (s.emotion === 'smart' && s.model !== 'ssfm-v30') problems.push(`${where}/${id}: smart 감정은 ssfm-v30만`);
    if (!T.language(s.lang)) problems.push(`${where}/${id}: 모르는 언어 ${s.lang}`);
    if (s.emotion !== 'smart' && !(s.intensity >= 0 && s.intensity <= 2)) problems.push(`${where}/${id}: 감정 세기는 0~2 ${s.intensity}`);
  }
  if (!tempoIsNumber) problems.push(`${where}/${id}: tempo는 숫자여야 함 ${JSON.stringify(s.tempo)}`);
  else if (!(s.tempo >= 0.5 && s.tempo <= 2)) problems.push(`${where}/${id}: tempo는 0.5~2 ${s.tempo}`);
  if (l.speed !== undefined && l.speed < 1) problems.push(`${where}/${id}: speed 감속(${l.speed})은 ffmpeg atempo로 음성이 찌그러집니다 — 느리게 읽을 때는 speed를 빼고 ${eleven ? 'ElevenLabs tempo' : 'Typecast tempo(0.8~0.95)'}로 다시 구우세요`);
  else if (l.speed !== undefined && !(l.speed >= 1 && l.speed <= 2)) problems.push(`${where}/${id}: speed는 1~2(가속만) ${l.speed}`);
  if (l.cut !== undefined && !(l.cut > 0.1)) problems.push(`${where}/${id}: cut은 0.1초보다 커야 함 ${l.cut}`);
  const settings = eleven ? { model: s.model, lang: s.lang, tempo: s.tempo, lufs: s.lufs, voiceId: voice.id,
    stability: s.stability, similarityBoost: s.similarityBoost, style: s.style }
    : { model: s.model, lang: s.lang, emotion: s.emotion, intensity: s.intensity, tempo: s.tempo, seed: s.seed, lufs: s.lufs,
    voiceId: voice?.id, ...(s.emotion === 'smart' ? { prev: s.prev || '', next: s.next || '' } : {}) };
  if (!(s.lufs >= -40 && s.lufs <= -6)) problems.push(`${where}/${id}: lufs는 −40~−6 ${s.lufs}`);
  const legacy = requestLufs === 'line';
  const req = eleven ? elevenRequest(settings, String(l.text)) : voice ? T.request({ ...settings, lufs: legacy ? settings.lufs : requestLufs }, String(l.text)) : null;
  return { id, text: String(l.text ?? ''), show: l.show, scene: l.scene, at: l.at, cut: l.cut, speed: l.speed, trim: l.trim, variant: !!raw.__variant,
    character, dsp: l.dsp, ping: l.ping, 기동음: l.기동음,
    voice, settings, req, key: req ? T.cacheKey(req) : null, chars: T.chars(l.text ?? ''), gain: eleven || legacy ? null : +(s.lufs - requestLufs).toFixed(2),
    legacyKey: voice && !eleven && !legacy ? T.cacheKey(T.request(settings, String(l.text))) : null };
}
export function loadPlan(file, overrides = {}) {
  const planFile = path.resolve(file), dir = path.dirname(planFile);
  const raw = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const problems = [];
  const forced = overrides.voice ? pickVoice(overrides.voice) : null;
  const topVoice = forced || (raw.voice ? pickVoice(raw.voice) : null);
  const versionEntries = raw.versions ? Object.entries(raw.versions) : [['', { lines: raw.lines || raw.segments || [] }]];
  if (!raw.versions && !(raw.lines || raw.segments)) problems.push('계획에 lines(또는 segments·versions)가 없음');
  const requestLufs = raw.requestLufs ?? REQUEST_LUFS;
  if (requestLufs !== 'line' && !(requestLufs >= -40 && requestLufs <= -20)) problems.push(`requestLufs는 −40~−20 또는 "line" ${JSON.stringify(raw.requestLufs)}`);
  const out = path.resolve(dir, overrides.out || raw.out || 'vo');
  const versions = versionEntries.map(([name, v]) => {
    const voiceObj = forced || (v.voice ? pickVoice(v.voice) : topVoice);
    const base = { ...raw.defaults, ...v.defaults, voiceObj };
    const extra = !raw.versions && raw.variants ? Object.entries(raw.variants).map(([id, x]) => ({ ...x, id, __variant: true })) : [];
    const lines = [...(v.lines || []), ...extra].map((l) => normLine(l, base, raw.voices, problems, name || '줄', forced, requestLufs));
    const seen = new Set();
    for (const l of lines) { if (seen.has(l.id)) problems.push(`${name || '줄'}: 같은 id가 두 번 ${l.id}`); seen.add(l.id); }
    return { name, lines, out: name ? path.join(out, name) : out };
  });
  const take = raw.take && !raw.versions && (raw.take.wav || raw.take.mp3) ? raw.take : null;
  return { file: planFile, dir, raw, out, versions, take, requestLufs, trim: raw.trim || 'both', limits: raw.limits || [],
    srcBase: overrides.srcBase || raw.srcBase ? path.resolve(dir, overrides.srcBase || raw.srcBase) : null, ts: overrides.ts || raw.ts ? path.resolve(dir, overrides.ts || raw.ts) : null, problems };
}

// ── 캐시와 미리보기 ──────────────────────────────────────────────────────
function elevenCacheRoot(env = process.env) {
  return env.SYNK_ELEVENLABS_CACHE ? path.resolve(env.SYNK_ELEVENLABS_CACHE) : path.join(path.dirname(T.cacheRoot(env)), 'elevenlabs-cache');
}
function elevenPaths(l) {
  const dir = path.join(elevenCacheRoot(), l.voice.id);
  return { dir, wav: path.join(dir, l.key + '.wav'), json: path.join(dir, l.key + '.json') };
}
// Typecast의 옛 원본은 잘리지 않았을 때만 키우지 않고 재사용한다.
function findSource(l, { copyLegacy = false } = {}) {
  if (l.voice?.provider === 'elevenlabs') {
    const { wav, json } = elevenPaths(l);
    const cached = fs.existsSync(wav) ? { wav, json: fs.existsSync(json) ? json : null, from: 'cache' } : null;
    return { cached, oldTarget: false, clippedOld: 0 };
  }
  const cached = l.key && T.findCached(l.voice.id, l.key, { copyLegacy });
  if (cached || !l.legacyKey) return { cached, oldTarget: false, clippedOld: 0 };
  const old = T.findCached(l.voice.id, l.legacyKey, { copyLegacy });
  if (!old) return { cached: null, oldTarget: false, clippedOld: 0 };
  let clipped = 0;
  try { clipped = clippedSamples(readWavMono16(old.wav)); } catch {}
  return clipped >= CLIP_WARN ? { cached: null, oldTarget: false, clippedOld: clipped } : { cached: old, oldTarget: true, clippedOld: 0 };
}
export function survey(plan, { only = null, versions = null, copyLegacy = false } = {}) {
  const chosen = plan.versions.filter((v) => !versions || versions.includes(v.name));
  const lines = chosen.flatMap((v) => v.lines.map((l) => ({ ...l, version: v.name })));
  const wanted = lines.filter((l) => !only || only.includes(l.id));
  const seen = new Set(), unique = wanted.filter((l) => l.key && !seen.has(l.key) && seen.add(l.key)); // 같은 요청은 먼저 나온 줄 하나로
  for (const l of unique) Object.assign(l, findSource(l, { copyLegacy }));
  const todo = unique.filter((l) => !l.cached);
  const cacheRoot = unique.length && unique.every((l) => l.voice.provider === 'elevenlabs') ? elevenCacheRoot() : T.cacheRoot();
  // r3 CA5: 두 공급자를 섞은 계획은 쓰는 캐시 폴더를 각각 본다(고른 줄이 없으면 예전처럼 대표 폴더만)
  const roots = new Set(unique.map((l) => (l.voice.provider === 'elevenlabs' ? elevenCacheRoot() : T.cacheRoot())));
  const missingCacheRoots = [...(roots.size ? roots : [cacheRoot])].filter((dir) => !fs.existsSync(dir));
  return { chosen, lines, wanted, unique, todo, newChars: todo.reduce((n, l) => n + l.chars, 0),
    cacheRoot, cacheExists: fs.existsSync(cacheRoot), missingCacheRoots, fromLegacy: unique.filter((l) => l.cached?.from === 'legacy').length };
}
function printSurvey(plan, s) {
  console.log(`계획 ${plan.file}`);
  for (const v of s.chosen) {
    console.log(`\n${v.name ? `판 ${v.name}` : '줄'} → ${v.out}`);
    for (const l of v.lines) {
      const u = s.unique.find((x) => x.key === l.key);
      const state = !u ? '(이번엔 안 고름)' : u.cached ? (u.cached.from === 'legacy' ? '옛 캐시' : u.oldTarget ? '옛 크기 원본' : '캐시') : u.clippedOld ? `잘린 옛 원본(${u.clippedOld}) → 새로 삼` : '새로 삼';
      console.log(`  ${l.id.padEnd(12)} ${String(l.chars).padStart(4)}자 ${state.padEnd(8)} ${l.voice?.name || '?'} ${l.settings.emotion ?? 'ElevenLabs'}·${l.settings.tempo} ${l.text}`);
    }
  }
  for (const l of s.wanted) { const w = slowTempoWarning(l); if (w) console.log(`⚠ ${s.chosen.length > 1 && l.version ? `${l.version}/` : ''}${w}`); }
  const elChars = s.todo.reduce((n, l) => n + (l.voice.provider === 'elevenlabs' ? l.chars : 0), 0);
  const estimate = elChars ? `(Typecast ${s.newChars - elChars}자, ElevenLabs ${elChars}자)` : `≈ ${s.newChars}크레딧`;
  console.log(`\n고른 줄 ${s.wanted.length}개(같은 요청은 한 번) · 캐시에 있음 ${s.unique.length - s.todo.length}개${s.fromLegacy ? `(옛 캐시 ${s.fromLegacy})` : ''} · 새로 살 줄 ${s.todo.length}개 ${s.newChars}자 ${estimate}`);
  for (const dir of s.missingCacheRoots) console.log(`⚠ 공용 캐시 폴더가 아직 없습니다: ${dir}\n  새 PC라면 옛 PC의 같은 폴더를 먼저 옮겨 오세요. 안 옮기면 산 줄을 또 삽니다.`);
}

// ── 사기(유료) ───────────────────────────────────────────────────────────
const elevenOrigin = (env) => env.SYNK_ELEVENLABS_API || 'https://api.elevenlabs.io';
export function readElevenKey({ explicit, env = process.env }) {
  const file = explicit || env.SYNK_ELEVENLABS_KEY_FILE;
  const key = env.ELEVENLABS_API_KEY?.trim();
  if (!/^https:\/\/api\.elevenlabs\.io(?::443)?(?:\/|$)/i.test(elevenOrigin(env)) && !file && !key) {
    throw Error('가짜 ElevenLabs 주소에서는 실제 키 파일을 읽지 않습니다(--일레븐키파일 또는 ELEVENLABS_API_KEY 지정)');
  }
  const f = file ? path.resolve(file) : path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt');
  if ((file || !key) && !fs.existsSync(f)) throw Object.assign(new Error('ElevenLabs 키 파일이 없습니다: ' + f), { code: 'NO_KEY_FILE' });
  if (key && !file) return key; // r2 CA2: 키 파일을 명시했으면 환경변수 키보다 그 파일이 먼저다
  const last = fs.readFileSync(f, 'utf8').split(/\r?\n/).map((line) => line.trim()).findLast((line) => line && !line.startsWith('#'));
  if (!last) throw Object.assign(new Error('ElevenLabs 키 파일이 비어 있습니다: ' + f), { code: 'NO_KEY_FILE' });
  return last;
}
function elevenWords(alignment) {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment || {};
  if (![characters, starts, ends].every(Array.isArray)) return [];
  const words = [];
  let word;
  for (const [i, ch] of characters.entries()) {
    if (/^\s+$/.test(ch)) { word = null; continue; }
    if (!Number.isFinite(starts[i]) || !Number.isFinite(ends[i])) return [];
    if (!word) {
      word = { text: '', start: starts[i], end: ends[i] };
      words.push(word);
    }
    word.text += ch;
    word.end = ends[i];
  }
  return words;
}
function elevenWav(audio) {
  const bytes = Buffer.from(typeof audio === 'string' ? audio : '', 'base64');
  if (bytes.length < 1000 || bytes.length % 2) throw Error('ElevenLabs 음성이 비어 있거나 너무 짧습니다.');
  if (bytes.toString('ascii', 0, 4) === 'RIFF') return bytes;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + bytes.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(48000, 24); head.writeUInt32LE(96000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(bytes.length, 40);
  return Buffer.concat([head, bytes]);
}
// r3 GA6: 같은 줄을 두 실행이 함께 사면 값을 두 번 낸다 — 줄마다 잠금 파일을 잡은 실행만 산다.
// 요청 제한(180초)보다 오래 기다린다. r4 GA4 · GA9: 잠금에는 잡은 실행의 pid를 적고 5초마다 시각을 새로 찍는다.
// 소유 실행이 살아 있으면 아무리 묵어도 지우지 않고, 죽었을 때나 pid를 못 읽는 옛 · 깨진 잠금이 200초 넘게 묵었을 때만 치운다.
const LOCK_WAIT_MS = 190000, LOCK_STALE_MS = 200000, LOCK_POLL_MS = 200, LOCK_BEAT_MS = 5000;
const elevenCached = (p) => fs.existsSync(p.wav) && fs.existsSync(p.json);
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
function readLock(lockPath) {
  let raw;
  try { raw = fs.readFileSync(lockPath, 'utf8'); } catch { return null; }
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object') return { raw, token: typeof v.token === 'string' ? v.token : null, pid: Number.isInteger(v.pid) && v.pid > 0 ? v.pid : null };
  } catch {}
  return { raw, token: null, pid: null };
}
function ownsElevenLock(lockPath, uid) {
  const lock = readLock(lockPath);
  return Boolean(lock) && (lock.token === uid || lock.raw === uid); // 옛 잠금은 토큰 문자열만 적었다
}
function clearStaleLock(lockPath) {
  const isStale = () => {
    const lock = readLock(lockPath);
    if (!lock) return false;
    if (lock.pid) return !pidAlive(lock.pid);
    try { return Date.now() - fs.statSync(lockPath).mtimeMs > LOCK_STALE_MS; } catch { return false; }
  };
  if (!isStale()) return;
  // 기다리던 둘이 함께 치우면 하나가 막 새로 잡은 잠금까지 지운다 — 치우는 차례도 하나만 잡고 다시 본다
  const guard = lockPath + '.stale';
  try { fs.closeSync(fs.openSync(guard, 'wx')); } catch { return; }
  try { if (isStale()) fs.rmSync(lockPath, { force: true }); } finally { fs.rmSync(guard, { force: true }); }
}
// 잠금을 잡으면 true, 기다리는 사이 다른 실행이 캐시를 채웠으면 false
async function takeElevenLock(p, lockPath, token) {
  const until = Date.now() + LOCK_WAIT_MS;
  const body = JSON.stringify({ token, pid: process.pid, at: Date.now() });
  for (let odd = 0; ;) {
    try { fs.writeFileSync(lockPath, body, { flag: 'wx' }); return true; } catch (error) {
      // Windows는 지우는 중인 파일에 EPERM · EBUSY를 잠깐 낸다
      if (error.code !== 'EEXIST' && !(['EPERM', 'EBUSY'].includes(error.code) && ++odd <= 10)) throw error;
    }
    if (elevenCached(p)) return false;
    if (Date.now() >= until) throw Error(`같은 줄을 사는 다른 실행의 잠금이 ${LOCK_WAIT_MS / 1000}초 안에 풀리지 않았습니다(사지 않음): ${lockPath}`);
    clearStaleLock(lockPath);
    await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
  }
}
async function buyEleven(plan, l, key) {
  const p = elevenPaths(l);
  fs.mkdirSync(p.dir, { recursive: true });
  if (elevenCached(p)) return { alreadyCached: true };
  const lockPath = p.wav + '.lock', uid = crypto.randomUUID();
  if (!(await takeElevenLock(p, lockPath, uid))) return { alreadyCached: true };
  const beat = setInterval(() => {
    try { if (ownsElevenLock(lockPath, uid)) { const now = new Date(); fs.utimesSync(lockPath, now, now); } } catch {}
  }, LOCK_BEAT_MS);
  if (beat.unref) beat.unref();
  try {
    if (elevenCached(p)) return { alreadyCached: true };
    await fetchEleven(plan, l, key, p, lockPath, uid);
    return { alreadyCached: false };
  } finally {
    clearInterval(beat);
    // 묵은 잠금으로 치워져 다른 실행이 새로 잡았으면 그 잠금은 건드리지 않는다
    try { if (ownsElevenLock(lockPath, uid)) fs.rmSync(lockPath, { force: true }); } catch {}
  }
}
async function fetchEleven(plan, l, key, p, lockPath, uid) {
  const { text, model_id, language_code, voice_settings, output_format } = l.req;
  const url = elevenOrigin(process.env).replace(/\/+$/, '') + '/v1/text-to-speech/' + encodeURIComponent(l.voice.id) + '/with-timestamps?output_format=' + output_format;
  const response = await fetch(url, {
    method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id, language_code, voice_settings }), redirect: 'error', signal: AbortSignal.timeout(180000),
  }).catch(() => { throw Error('ElevenLabs 연결 실패'); });
  if (response.status === 401) throw Error('ElevenLabs가 키를 거절했습니다(401). 키 파일을 확인해 주세요.');
  if (!response.ok) throw Error('ElevenLabs 합성 실패(HTTP ' + response.status + ')');
  const data = await response.json().catch(() => { throw Error('ElevenLabs 응답을 읽지 못했습니다.'); });
  const audio = elevenWav(data?.audio_base64);
  const partWav = p.wav + '.' + uid + '.part', partJson = p.json + '.' + uid + '.part';
  try {
    fs.writeFileSync(partWav, audio);
    fs.writeFileSync(partJson, JSON.stringify({ key: l.key, request: l.req, words: elevenWords(data.alignment) }) + '\n');
    // 잠금을 잃었으면 다른 실행이 같은 캐시를 쓰고 있을 수 있다 — 덮어쓰지 않는다(r4 GA9)
    if (!ownsElevenLock(lockPath, uid)) throw Error('ElevenLabs 잠금 소유권이 바뀌어 캐시를 덮어쓰지 않습니다.');
    fs.renameSync(partJson, p.json); // wav가 있으면 캐시로 보므로 낱말 시각을 먼저 놓는다
    fs.renameSync(partWav, p.wav);
  } finally { for (const part of [partWav, partJson]) fs.rmSync(part, { force: true }); }
  fs.appendFileSync(path.join(elevenCacheRoot(), '구매기록.jsonl'), JSON.stringify({
    at: new Date().toISOString(), provider: 'elevenlabs', key: l.key, voice: l.voice.id, voiceName: l.voice.name,
    character: l.character, chars: l.chars, plan: plan.file, version: l.version, id: l.id,
  }) + '\n');
}
async function buy(plan, s, { keyFile, elevenKeyFile, maxChars, say = console.log }) {
  if (!s.todo.length) { say('살 줄 없음 — 모두 캐시에 있습니다.'); return { bought: 0, chars: 0 }; }
  if (s.newChars > maxChars) throw Error(`이번에 살 글자 ${s.newChars}자가 상한 ${maxChars}자보다 많습니다. 유호님께 줄 수·크레딧을 보여 드리고 승인받은 뒤 --최대 ${s.newChars}로 다시 실행하세요.`);
  const tcTodo = s.todo.filter((l) => l.voice.provider !== 'elevenlabs');
  const elTodo = s.todo.filter((l) => l.voice.provider === 'elevenlabs');
  const elevenKey = elTodo.length ? readElevenKey({ explicit: elevenKeyFile }) : null;
  const result = tcTodo.length ? await buyTypecast(plan, tcTodo, T.keyFilePath({ explicit: keyFile }), say) : { bought: 0, chars: 0 };
  let elBought = 0;
  for (const l of elTodo) {
    let got;
    try { got = await buyEleven(plan, l, elevenKey); } catch (error) {
      throw Object.assign(Error(`ElevenLabs 줄 ${l.id}: ${error.message}${elBought ? ` (앞서 산 ElevenLabs 줄 ${elBought}개는 캐시에 남아 다시 실행하면 이어서 삽니다)` : ''}`), { cause: error });
    }
    if (got.alreadyCached) { say(`  ElevenLabs 줄 ${l.id}은(는) 다른 실행이 이미 사 두어 캐시를 씁니다.`); continue; }
    elBought++;
    result.bought++;
    result.chars += l.chars;
    say('  ElevenLabs 산 줄 ' + l.id + ' ' + l.chars + '자');
  }
  return result;
}
async function buyTypecast(plan, todo, keyFile, say) {
  const newChars = todo.reduce((n, l) => n + l.chars, 0);
  let key = T.readKey(keyFile);
  const refused = (error) => (error.status === 401 ? Error('Typecast가 키를 거절했습니다(401). 키 파일을 확인해 주세요.') : error);
  try {
    let before;
    try { before = T.credits(await T.call('/v1/users/me/subscription', { key })); } catch (error) { throw refused(error); }
    if (before.left < newChars + 1000) throw Error(`월 제공 크레딧이 모자랍니다(남은 ${before.left}, 필요 ${newChars} + 여유 1000). 추가 결제 없이 멈춥니다.`);
    say(`사기 시작: ${todo.length}줄 ${newChars}자 · 남은 크레딧 ${before.left}`);
    let bought = 0, spentChars = 0, consecutive = 0;
    for (const l of todo) {
      try {
        const data = await T.call('/v1/text-to-speech/with-timestamps', { method: 'POST', body: l.req, key });
        T.saveCached(l.req, data, { plan: rel(T.cacheRoot(), plan.file), version: l.version, id: l.id, voiceName: l.voice.name });
        T.logPurchase({ key: l.key, voice: l.voice.id, voiceName: l.voice.name, chars: l.chars, plan: plan.file, version: l.version, id: l.id });
        bought++; spentChars += l.chars; consecutive = 0;
        say(`  산 줄 ${l.version ? l.version + '/' : ''}${l.id} ${l.chars}자`);
      } catch (error) {
        consecutive++;
        if (T.FATAL.has(error.status)) throw error.status === 401 ? refused(error) : Error(`Typecast가 거절했습니다(HTTP ${error.status}) — 크레딧·권한을 확인해 주세요. 산 줄은 캐시에 남아 있습니다.`);
        if ([400, 404, 413, 422].includes(error.status) || consecutive >= 3) throw Error(`${l.id}에서 멈춤: ${error.message} (산 줄 ${bought}개는 캐시에 남아 다시 실행하면 이어서 삽니다)`);
        say(`  ${l.id} 실패(다음 줄로): ${error.message}`);
      }
    }
    let after = null;
    try { after = T.credits(await T.call('/v1/users/me/subscription', { key })); } catch (error) { say(`끝 잔량을 읽지 못했습니다(산 줄은 캐시에 있음): ${error.message}`); }
    const used = after ? after.used - before.used : null;
    say(`사기 끝: ${bought}줄 ${spentChars}자 · 크레딧 ${used === 0 && spentChars > 0 ? '(잔량 반영 지연 — 나중에 --잔량으로 다시 읽기)' : used === null ? '(못 읽음)' : `이번 ${used}`}${after ? ` · 남은 ${after.left} / ${after.plan}` : ''}`);
    return { bought, chars: spentChars, creditsBefore: before.left, creditsAfter: after?.left ?? null };
  } finally { key = ''; }
}

// ── 다듬기(무료): 캐시 원본 → 출력 폴더의 줄 wav·낱말 시각·목록 ─────────────
export function readWavMono16(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw Error('wav가 아님: ' + file);
  let p = 12, rate = 0, channels = 0, bits = 0, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') { channels = b.readUInt16LE(p + 10); rate = b.readUInt32LE(p + 12); bits = b.readUInt16LE(p + 22); }
    if (id === 'data') { data = b.subarray(p + 8, Math.min(b.length, p + 8 + size)); break; }
    p += 8 + size + (size % 2);
  }
  if (!data || bits !== 16) throw Error('16비트 PCM wav가 아님: ' + file);
  const n = Math.floor(data.length / 2 / channels), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let c = 0; c < channels; c++) v += data.readInt16LE((i * channels + c) * 2); x[i] = v / channels / 32768; }
  return { rate, x };
}
// 첫 소리: 10ms 창 에너지가 −40 dBFS를 처음 넘는 곳(범수_시각.py와 같은 셈).
export function onsetSeconds({ rate, x }, threshold = -40) {
  const win = Math.round(rate * 0.01);
  for (let k = 0; (k + 1) * win <= x.length; k++) {
    let e = 0; for (let i = k * win; i < (k + 1) * win; i++) e += x[i] * x[i];
    if (10 * Math.log10(e / win + 1e-12) > threshold) return k / 100;
  }
  return 0;
}
// 낱말 시각을 다듬은 줄 파일 기준으로 옮긴다: speed만큼 줄이고, 첫 낱말 시작을 말소리에 맞춘다.
export function shiftWords(words, { onset, speed = 1, duration = Infinity }) {
  if (!words?.length) return [];
  const shift = onset - words[0].start / speed;
  return words.map((w) => ({ text: w.text, start: +Math.max(0, w.start / speed + shift).toFixed(3), end: +Math.min(duration, w.end / speed + shift).toFixed(3) }));
}
// 크기는 무음 자르기 앞에서 맞춘다 — 자르기 문턱(−50 dB)이 말소리에 견줘 옛 판과 같은 자리에 오게.
const cutFilter = (cut) => `atrim=end=${cut},afade=t=out:st=${Math.max(0, cut - 0.06).toFixed(3)}:d=0.06`;
export function filterFor(line, trim) {
  const tempo = line.speed && line.speed !== 1 ? `atempo=${line.speed},` : '';
  const level = typeof line.gain === 'number' ? `volume=${line.gain}dB,alimiter=limit=${LIMIT}:attack=5:release=50:level=false:latency=1,` : '';
  const head = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02';
  const tail = (line.trim || trim) === 'start' ? '' : ',areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse';
  const cut = line.cut ? ',' + cutFilter(line.cut) : '';
  return tempo + level + head + tail + cut;
}
// 꽉 찬 표본(16비트 최대 ±32767 근처) 수 — Typecast가 봉우리를 잘라 보낸 흔적.
export function clippedSamples({ x }) {
  let n = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) >= 32766 / 32768) n++;
  return n;
}
// 큰 소리 프레임의 YIN 음높이(포물선 보간)로 이어진 세 프레임(30ms)이 2반음 안에서 고른 자리의 가장 높은 값(Hz), 없으면 null.
// 프레임 하나만 튄 값(자음 · 주기 잘못 잡음, 평서문에서 800~1000Hz로 나옴)은 세지 않는다. 24kHz 안팎으로 줄여 40ms 창 · 10ms 간격
// (tools/목소리엉킴.py와 같은 셈 — 10-28 소진 「Three!」 세기 1.3 633Hz 깨짐 ↔ 세기 1.0 498Hz 괜찮음).
export function topPitch({ rate, x }) {
  const step = rate >= 44100 ? 2 : 1, sr = rate / step, n = Math.floor(x.length / step), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < step; k++) s += x[i * step + k]; y[i] = s / step; }
  const w = Math.round(sr * 0.04), hop = Math.round(sr * 0.01), tmin = Math.floor(sr / 850), tmax = Math.floor(sr / 120); // 850Hz 위는 실제 음의 두 배로 잘못 읽은 것이 많아 아래 옥타브로 읽게 한다
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(y[i]));
  if (pk < 1e-4) return null; // 무음
  const d = new Float64Array(tmax + 2), dn = new Float64Array(tmax + 2), track = [];
  for (let i = 0; i + w + tmax + 2 < n; i += hop) {
    track.push(null);
    let e = 0; for (let j = 0; j < w; j++) e += y[i + j] * y[i + j];
    if (Math.sqrt(e / w) < pk * 0.12) continue;
    for (let t = 0; t < tmax + 2; t++) { let s = 0; for (let j = 0; j < w; j++) { const q = y[i + j] - y[i + j + t]; s += q * q; } d[t] = s; }
    let cum = 0; dn[0] = 1;
    for (let t = 1; t < tmax + 2; t++) { cum += d[t]; dn[t] = d[t] * t / (cum + 1e-12); }
    let t = -1;
    for (let k = tmin; k < tmax; k++) if (dn[k] < 0.1) { t = k; break; }
    if (t < 0) continue;
    while (t + 1 < tmax && dn[t + 1] < dn[t]) t++;
    const a = dn[t - 1], b = dn[t], c = dn[t + 1];
    track[track.length - 1] = sr / (t + 0.5 * (a - c) / (a - 2 * b + c + 1e-12));
  }
  let best = null;
  for (let k = 1; k + 1 < track.length; k++) {
    const trio = [track[k - 1], track[k], track[k + 1]];
    if (trio.some((v) => v === null)) continue;
    const lo = Math.min(...trio), hi = Math.max(...trio);
    if (hi / lo > 2 ** (2 / 12)) continue;
    const mid = trio.sort((p, q) => p - q)[1];
    if (best === null || mid > best) best = mid;
  }
  return best === null ? null : Math.round(best);
}
const probeSeconds = async (file) => Number((await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { windowsHide: true })).stdout.trim());
async function ffmpegTo(out, args) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const part = out + '.part';
  try {
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', ...args, '-f', path.extname(out).slice(1) === 'mp3' ? 'mp3' : 'wav', part], { windowsHide: true, maxBuffer: 1 << 26 });
  } catch (error) { fs.rmSync(part, { force: true }); throw error; }
  fs.renameSync(part, out);
}
async function measureLufs(file) {
  const r = await run(FFMPEG, ['-hide_banner', '-nostats', '-nostdin', '-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { windowsHide: true, maxBuffer: 1 << 26 });
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary'));
  const I = /I:\s+(-?[\d.]+) LUFS/.exec(s), P = /Peak:\s+(-?[\d.]+) dBFS/.exec(s);
  return { I: I ? Number(I[1]) : null, peak: P ? Number(P[1]) : null };
}
function rateWarning(l, dur) {
  const syl = hangul(l.text);
  if (syl < 6 || !dur) return null;
  const rate = syl / dur, expected = 5.9 * l.settings.tempo * (l.speed || 1);
  if (rate < expected * 0.6) return `${l.id}: 초당 ${rate.toFixed(1)}음절로 느립니다(어림 ${expected.toFixed(1)}) — 지어냈거나 늘어진 줄일 수 있으니 받아쓰기로 확인하세요.`;
  if (rate > expected * 1.6) return `${l.id}: 초당 ${rate.toFixed(1)}음절로 빠릅니다(어림 ${expected.toFixed(1)}) — 잘렸는지 들어 보세요.`;
  return null;
}
function includePing(l, previous) {
  if (l.ping === false || l.기동음 === false) return false;
  if (l.ping === true || l.기동음 === true) return true;
  return l.variant || previous !== l.character;
}
const pcmArgs = ['-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le'];
async function applyDsp(l, input, wav, gain, ping) {
  const python = process.env.SYNK_PYTHON_EXE || (process.platform === 'win32' ? 'python' : 'python3');
  const tmp = path.join(path.dirname(wav), '.' + crypto.randomUUID() + '.wav');
  const args = ['-X', 'utf8', path.resolve(toolDir, '캐릭터음성후처리.py'), '--캐릭터', l.character,
    '--입력', input, '--출력', tmp, '--덮어쓰기'];
  if (['solio', 'bito'].includes(l.character) && !ping) args.push('--기동음없음');
  if (['mongle', 'yuzu'].includes(l.character)) args.push('--증폭', String(gain === null ? 0 : gain ?? 9));
  // 노야 DSP 자체의 상한은 1.5배다. 더 빠른 줄은 남은 비율만 추가 가속한다.
  const speed = Number(l.speed || 1);
  const dspSpeed = l.character === 'noya' ? Math.min(speed, 1.5) : 1;
  if (dspSpeed > 1) args.push('--배속', String(dspSpeed));
  const filters = [];
  if (speed > dspSpeed) filters.push(`atempo=${speed / dspSpeed}`);
  if (l.cut) filters.push(cutFilter(l.cut));
  fs.mkdirSync(path.dirname(wav), { recursive: true });
  try {
    const { stdout } = await run(python, args, { windowsHide: true });
    const result = JSON.parse(stdout);
    if (filters.length) await ffmpegTo(wav, ['-i', tmp, '-af', filters.join(','), ...pcmArgs]);
    else fs.renameSync(tmp, wav);
    return { character: result.character, profile: result.dsp, ping: result.ping ?? false };
  } finally { fs.rmSync(tmp, { force: true }); }
}
function speechOnset(out, dsp, speed) {
  if (!dsp?.ping) return onsetSeconds(out);
  const pad = (dsp.character === 'solio' ? 0.15 : 0.18) / speed;
  return pad + onsetSeconds({ rate: out.rate, x: out.x.subarray(Math.round(pad * out.rate)) });
}
async function processVersion(plan, v, say) {
  const manifestFile = path.join(v.out, 'vo.json');
  const previous = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : null;
  const made = [], missing = [], warnings = [];
  const clippedOld = [];
  let previousCharacter = null;
  for (const l of v.lines) {
    const ping = includePing(l, previousCharacter);
    if (!l.variant) previousCharacter = l.character;
    const { cached, oldTarget, clippedOld: oldClips } = findSource(l, { copyLegacy: true });
    if (!cached) { missing.push(l.id); if (oldClips) clippedOld.push(`${l.id}(${oldClips})`); continue; }
    const key = oldTarget ? l.legacyKey : l.key;
    const useDsp = l.character && l.dsp !== false && plan.raw.dsp !== false;
    const gain = oldTarget || (useDsp && l.character === 'bito') ? null : l.gain;
    const source16 = readWavMono16(cached.wav), sourceClipped = clippedSamples(source16);
    const wav = path.join(v.out, l.id + '.wav');
    let dsp;
    if (useDsp) dsp = await applyDsp(l, cached.wav, wav, gain, ping);
    else await ffmpegTo(wav, ['-i', cached.wav, '-af', filterFor({ ...l, gain }, plan.trim), ...pcmArgs]);
    const dur = +(await probeSeconds(wav)).toFixed(3), out16 = readWavMono16(wav), outClipped = clippedSamples(out16);
    const meta = cached.json ? JSON.parse(fs.readFileSync(cached.json, 'utf8')) : null;
    const words = meta?.words ? shiftWords(meta.words, { onset: speechOnset(out16, dsp, l.speed || 1), speed: l.speed || 1, duration: dur }) : [];
    const wordCount = l.text.trim().split(/\s+/).length;
    const eleven = l.voice.provider === 'elevenlabs';
    const providerName = eleven ? 'ElevenLabs' : 'Typecast';
    if (meta?.words && meta.words.length !== wordCount) warnings.push(`${l.id}: ${providerName} 낱말 ${meta.words.length}개 ≠ 띄어쓰기 낱말 ${wordCount}개(낱말 시각을 그대로 믿지 마세요)`);
    const requested = eleven ? null : oldTarget ? l.settings.lufs : l.req.output.target_lufs;
    if (sourceClipped >= CLIP_WARN) warnings.push(eleven || l.character ? `${l.id}: ${providerName} 원본이 ${sourceClipped}표본 잘려 왔습니다. 지직거리는지 들어 보세요.`
      : `${l.id}: Typecast 원본이 ${sourceClipped}표본 잘려 왔습니다(${requested} LUFS로 요청) — 지직거릴 수 있습니다. ${gain === null ? '계획의 requestLufs: "line"을 빼고' : 'requestLufs를 더 낮춰'} --굽기 --줄 ${l.id}로 다시 사세요.`);
    if (outClipped >= CLIP_WARN) warnings.push(`${l.id}: 다듬은 줄에 꽉 찬 표본 ${outClipped}개 — 들어 보고 lufs를 낮추세요.`);
    const pitch = topPitch(out16);
    if (pitch > PITCH_WARN) warnings.push(`${l.id}: 최고 음높이 ${pitch}Hz — ${PITCH_WARN}Hz를 넘으면 목소리가 뒤집혀 깨질 수 있습니다. ${eleven ? '말소리를 확인하세요.' : '감정 세기를 1.0으로 낮추거나 seed를 바꿔 다시 사세요.'}`);
    fs.writeFileSync(path.join(v.out, l.id + '.json'), JSON.stringify({ tool: TOOL, id: l.id, text: l.text, ...(l.show ? { show: l.show } : {}), dur, words,
      ...(meta ? {} : { note: `옛 캐시라 ${providerName} 낱말 시각이 없음` }), dsp,
      source: { key, provider: l.voice.provider, character: l.character, voice: l.voice, settings: l.settings, speed: l.speed || 1, cut: l.cut || null },
      level: { requestLufs: requested, gainDb: gain, limit: gain === null ? null : LIMIT, clippedSource: sourceClipped, clippedOut: outClipped, topPitchHz: pitch } }, null, 1) + '\n');
    const w = rateWarning(l, dur); if (w) warnings.push(w);
    const slow = slowTempoWarning(l); if (slow) warnings.push(slow);
    made.push({ id: l.id, text: l.text, ...(l.show ? { show: l.show } : {}), ...(l.scene ? { scene: l.scene } : {}), ...(l.at !== undefined ? { at: l.at } : {}),
      dur, syllablesPerSec: hangul(l.text) ? +(hangul(l.text) / dur).toFixed(2) : null, src: rel(plan.srcBase || plan.out, wav), key, words: words.length, ...(l.variant ? { variant: true } : {}) });
  }
  // 원본이 없는 줄이 하나라도 있으면 목록(vo.json)·지난 줄 정리를 건드리지 않는다 — 캐시를 안 옮긴 새 PC에서 목록이 비지 않게.
  if (missing.length) {
    say(`${v.name ? `판 ${v.name}` : '줄'}: 원본 없음 ${missing.join(',')} — 목록(vo.json)은 그대로 둡니다(사려면 --굽기, 새 PC면 캐시 폴더부터 옮기기).`);
    if (clippedOld.length) say(`  그 가운데 ${clippedOld.join(', ')}은 옛 원본이 잘려 있어 쓰지 않았습니다 — --굽기로 낮은 크기로 다시 삽니다(옛 판 그대로 다듬으려면 계획에 "requestLufs": "line").`);
    return { version: v.name, made, missing, warnings };
  }
  // 이 도구가 지난번에 만든 줄 가운데 계획에서 빠진 것만 지운다(이 도구가 만든 파일이 아니면 건드리지 않는다).
  if (previous?.tool === TOOL) for (const old of previous.lines || []) {
    if (v.lines.some((l) => l.id === old.id) || !ID.test(String(old.id))) continue;
    let mine = false;
    try { mine = JSON.parse(fs.readFileSync(path.join(v.out, old.id + '.json'), 'utf8')).tool === TOOL; } catch {}
    if (mine) for (const ext of ['.wav', '.json']) fs.rmSync(path.join(v.out, old.id + ext), { force: true });
  }
  const first = v.lines.find((l) => l.voice);
  fs.mkdirSync(v.out, { recursive: true });
  fs.writeFileSync(manifestFile, JSON.stringify({ tool: TOOL, plan: rel(v.out, plan.file), version: v.name || null, voice: first?.voice || null,
    defaults: first ? { ...first.settings, voiceId: undefined, prev: undefined, next: undefined } : null, made: new Date().toISOString(), lines: made }, null, 1) + '\n');
  // 겹침·넘침(at을 준 줄): 다음 줄 시작 전에 끝나는지, 구간 끝을 넘지 않는지
  const timed = made.filter((x) => x.at !== undefined);
  for (let i = 0; i < timed.length; i++) {
    const a = timed[i], b = timed[i + 1], end = a.at + a.dur - 0.05;
    if (b && end > b.at - 0.03) warnings.push(`${v.name || ''} ${a.id} ${end.toFixed(2)}초에 끝남 → 다음 ${b.id} ${b.at}초와 겹침`);
    const limit = plan.limits.find((x) => a.at >= x.from && a.at < x.to);
    if (limit && end > limit.to) warnings.push(`${v.name || ''} ${a.id} ${end.toFixed(2)}초에 끝남 → 구간 끝 ${limit.to}초 넘음`);
  }
  say(`${v.name ? `판 ${v.name}` : '줄'}: ${made.length}개 다듬음 → ${rel(plan.dir, v.out)}${missing.length ? ` · 원본 없음 ${missing.join(',')}` : ''}`);
  return { version: v.name, made, missing, warnings };
}
function writeTs(plan, results) {
  const prev = fs.existsSync(plan.ts) ? fs.readFileSync(plan.ts, 'utf8') : '';
  const pick = (x) => ({ id: x.id, at: x.at, dur: x.dur, text: x.show || x.text, src: x.src });
  if (!plan.raw.versions) {
    const body = `// ${TOOL}가 만든다(손으로 고치지 않음). 줄마다 시작 초·길이.\nexport const VO = ${JSON.stringify(results[0].made.map(pick), null, 1)} as const;\n`;
    fs.mkdirSync(path.dirname(plan.ts), { recursive: true }); fs.writeFileSync(plan.ts, body); return;
  }
  const old = (prev.match(/export const VO = (\{[\s\S]*\}) as const;/) || [])[1];
  const merged = { ...(old ? JSON.parse(old) : {}), ...Object.fromEntries(results.map((r) => [r.version, r.made.map(pick)])) };
  fs.mkdirSync(path.dirname(plan.ts), { recursive: true });
  fs.writeFileSync(plan.ts, `// ${TOOL}가 만든다(손으로 고치지 않음). 줄마다 시작 초·길이.\nexport const VO = ${JSON.stringify(merged, null, 1)} as const;\nexport type VoVersion = keyof typeof VO;\n`);
}
// 이어 붙인 듣기 판: 앞 무음 + 줄 + 쉼(breaks 앞은 더 길게) → 크기 맞춤·리미터 → wav·mp3 + 줄마다 시작·끝·낱말 시각(take.json)
async function buildTake(plan, result, say) {
  const t = { lead: 0.3, gap: 0.35, breakGap: 0.5, breaks: [], tail: 0.4, lufs: -15.9, limiter: 0.89, ...plan.take };
  const ids = t.lines || plan.versions[0].lines.filter((l) => !l.variant).map((l) => l.id);
  const lines = ids.map((id) => result.made.find((x) => x.id === id));
  if (lines.some((x) => !x)) { say(`이어 붙이기 건너뜀: 없는 줄 ${ids.filter((id, i) => !lines[i]).join(',')}`); return null; }
  // 앞 무음은 lead가 있을 때만 넣는다 — anullsrc에 -t 0을 주면 길이 제한이 풀려 끝없이 써서 11-02에 %TEMP%에 54GB를 남겼다.
  const breaks = new Set(t.breaks), base = t.lead > 0 ? 1 : 0, args = base ? ['-f', 'lavfi', '-t', String(t.lead), '-i', 'anullsrc=r=48000:cl=mono'] : [];
  let graph = '', labels = base ? '[0:a]' : '', pos = Math.max(0, t.lead);
  const segs = {};
  lines.forEach((x, i) => {
    const file = path.join(plan.versions[0].out, x.id + '.wav');
    args.push('-i', file);
    const pad = lines[i + 1] ? (breaks.has(lines[i + 1].id) ? t.breakGap : t.gap) : t.tail;
    graph += `[${i + base}:a]apad=pad_dur=${pad}[a${i}];`; labels += `[a${i}]`;
    const words = JSON.parse(fs.readFileSync(path.join(plan.versions[0].out, x.id + '.json'), 'utf8')).words || [];
    const on = words.length ? words[0].start : onsetSeconds(readWavMono16(file));
    segs[x.id] = { start: +(pos + on).toFixed(3), end: +(pos + (words.length ? words.at(-1).end : x.dur)).toFixed(3), tokens: words.map((w) => +(pos + w.start).toFixed(3)) };
    pos += x.dur + pad;
  });
  const joined = path.join(os.tmpdir(), `synk-take-${process.pid}-${Date.now()}.wav`);
  try {
    await ffmpegTo(joined, [...args, '-filter_complex', `${graph}${labels}concat=n=${lines.length + base}:v=0:a=1[out]`, '-map', '[out]', '-t', String(+(pos + 1).toFixed(3)), '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le']);
    const before = await measureLufs(joined), gain = +(t.lufs - before.I).toFixed(2), af = `volume=${gain}dB,alimiter=limit=${t.limiter}:level=false`;
    const out = {};
    if (t.wav) { out.wav = path.resolve(plan.dir, t.wav); await ffmpegTo(out.wav, ['-i', joined, '-af', af, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le']); }
    if (t.mp3) { out.mp3 = path.resolve(plan.dir, t.mp3); await ffmpegTo(out.mp3, ['-i', joined, '-af', af, '-ar', '48000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '128k']); }
    const after = await measureLufs(out.wav || out.mp3), seconds = +(await probeSeconds(out.wav || out.mp3)).toFixed(3);
    const json = path.resolve(plan.dir, t.json || (t.wav ? t.wav.replace(/\.wav$/i, '.json') : t.mp3.replace(/\.mp3$/i, '.json')));
    fs.writeFileSync(json, JSON.stringify({ tool: TOOL, engine: 'Typecast', voice: lines.length ? plan.versions[0].lines[0].voice : null, made: new Date().toISOString(),
      timing: 'Typecast 낱말 시각 + 이은 자리 계산(받아쓰기 정렬 아님)', seconds, gaps: { lead: t.lead, gap: t.gap, breakGap: t.breakGap, breaks: t.breaks, tail: t.tail },
      loudness: { before: before.I, gainDb: gain, target: t.lufs, after: after.I, peak: after.peak }, files: Object.fromEntries(Object.entries(out).map(([k, f]) => [k, rel(plan.dir, f)])), segs }, null, 1) + '\n');
    say(`이어 붙인 판: ${seconds}초 · ${before.I} → ${after.I} LUFS · 최대 ${after.peak} dBFS → ${Object.values(out).map((f) => rel(plan.dir, f)).join(', ')} (귀로 듣고 고르세요)`);
    return { ...out, json, seconds, loudness: after };
  } finally { fs.rmSync(joined, { force: true }); }
}

// ── 키 파일·잔량 ─────────────────────────────────────────────────────────
function openKeyFile(file) {
  if (fs.existsSync(file)) { console.log(`키 파일이 이미 있습니다: ${file} (내용은 읽지 않았습니다)`); return; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '', { flag: 'wx' });
  console.log(`빈 키 파일을 만들었습니다: ${file}\n메모장에 Typecast API 키를 한 줄로 붙여 넣고 저장해 주세요. 키는 채팅으로 보내지 않습니다.`);
  if (process.platform === 'win32') spawn('notepad.exe', [file], { detached: true, stdio: 'ignore' }).unref();
}
async function readBalance(keyFile) {
  let key = T.readKey(keyFile);
  try { return T.credits(await T.call('/v1/users/me/subscription', { key })); }
  catch (error) { throw error.status === 401 ? Error('Typecast가 키를 거절했습니다(401). 키 파일을 확인해 주세요.') : error; }
  finally { key = ''; }
}

// ── 명령 ─────────────────────────────────────────────────────────────────
// 도움말 = 파일 머리의 주석 덩어리
const helpText = (src) => { const out = []; for (const l of src.split('\n')) { if (l.startsWith('//')) out.push(l.replace(/^\/\/ ?/, '')); else if (out.length) break; } return out.join('\n'); };
function parseArgs(argv) {
  const flags = new Set(['--굽기', '--다듬기', '--견적', '--json', '--잔량', '--키파일-열기', '--도움', '--help']);
  const values = new Set(['--줄', '--판', '--최대', '--목소리', '--출력', '--src기준', '--ts', '--키파일', '--일레븐키파일']);
  const o = { plan: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) o[a] = true;
    else if (values.has(a)) { if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw Error(`${a} 뒤에 값이 필요합니다.`); o[a] = argv[++i]; }
    else if (!a.startsWith('--') && !o.plan) o.plan = a;
    else throw Error('모르는 인자: ' + a);
  }
  return o;
}
// r3 GA7: 숫자가 아닌 상한은 비교가 늘 거짓이라 제한 없이 사게 된다 — 사기 전에 멈춘다
function maxCharsOf(value) {
  if (value === undefined) return 3000;
  const n = /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n)) throw Error(`--최대는 0 이상의 정수여야 합니다: ${JSON.stringify(value)}`);
  return n;
}
export async function main(argv = process.argv.slice(2)) {
  const o = parseArgs(argv);
  if (o['--도움'] || o['--help'] || (!o.plan && !o['--잔량'] && !o['--키파일-열기'])) {
    console.log(helpText(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8')));
    return 0;
  }
  if (o['--키파일-열기']) { openKeyFile(T.keyFilePath({ explicit: o['--키파일'] })); return 0; }
  if (o['--잔량']) { const c = await readBalance(T.keyFilePath({ explicit: o['--키파일'] })); console.log(JSON.stringify({ left: c.left, plan: c.plan, used: c.used, note: '굽고 한참 뒤에 반영됩니다' })); return 0; }
  const maxChars = maxCharsOf(o['--최대']);
  const plan = loadPlan(o.plan, { voice: o['--목소리'], out: o['--출력'], srcBase: o['--src기준'], ts: o['--ts'] });
  if (plan.problems.length) { console.error('계획 파일 문제:\n  ' + plan.problems.join('\n  ')); return 1; }
  const only = o['--줄'] ? o['--줄'].split(',').map((s) => s.trim()).filter(Boolean) : null;
  const versions = o['--판'] ? o['--판'].split(',').map((s) => s.trim()).filter(Boolean) : null;
  for (const v of versions || []) if (!plan.versions.some((x) => x.name === v)) { console.error('계획에 없는 판: ' + v); return 1; }
  for (const id of only || []) if (!plan.versions.some((v) => (!versions || versions.includes(v.name)) && v.lines.some((l) => l.id === id))) { console.error('계획에 없는 줄: ' + id); return 1; }
  const buying = !!o['--굽기'], processing = buying || !!o['--다듬기'];
  const s = survey(plan, { only, versions, copyLegacy: processing });
  if (!processing || o['--견적']) {
    if (o['--json']) console.log(JSON.stringify({ lines: s.wanted.length, unique: s.unique.length, cached: s.unique.length - s.todo.length, fromLegacy: s.fromLegacy, newLines: s.todo.length, newChars: s.newChars, credits: s.newChars, cacheRoot: s.cacheRoot, cacheExists: s.cacheExists }));
    else printSurvey(plan, s);
    return 0;
  }
  const say = o['--json'] ? () => {} : (m) => console.log(m);
  if (!o['--json']) printSurvey(plan, s);
  let purchase = { bought: 0, chars: 0 };
  if (buying) purchase = await buy(plan, s, { keyFile: o['--키파일'], elevenKeyFile: o['--일레븐키파일'], maxChars, say });
  else if (s.todo.length) say(`캐시에 없는 줄 ${s.todo.length}개는 건너뜁니다(사려면 --굽기).`);
  const results = [];
  for (const v of s.chosen) results.push(await processVersion(plan, v, say));
  const incomplete = results.some((r) => r.missing.length);
  if (plan.ts && incomplete) say(`Remotion 목록은 그대로 둡니다(원본 없는 줄이 있음): ${rel(plan.dir, plan.ts)}`);
  else if (plan.ts) { writeTs(plan, results); say(`Remotion 목록: ${rel(plan.dir, plan.ts)}`); }
  const take = plan.take && !versions ? await buildTake(plan, results[0], say) : null;
  const warnings = results.flatMap((r) => r.warnings);
  for (const w of warnings) say('⚠ ' + w);
  if (o['--json']) console.log(JSON.stringify({ purchase, versions: results.map((r) => ({ version: r.version, made: r.made.length, missing: r.missing })), take, warnings }));
  return incomplete ? 3 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }).catch((error) => { console.error(error.message); process.exitCode = error.code === 'NO_KEY_FILE' ? 2 : 1; });
}
