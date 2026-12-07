#!/usr/bin/env node
// SYNK 브리핑 인트로 나레이션: 일레븐랩스 v4 심야 라디오 앵커 목소리로 브랜드 한 줄(「AI 시대 트렌드 분석, 싱크 브리핑.」)을 로고 리빌에 맞춰 7.2초 아이덴트에 얹는다.
//   node tools/라디오제작/스튜디오/intro_narration.mjs --title "<회차 제목>" [--subtitle <부제>] [--text <문구>] --out <intro_vo.wav>
//        [--ident <ident.wav> --mix-out <intro_mixed.wav>] [--dry]
// 화면은 「SYNK 브리핑」으로 쓰고, 발화 글에서만 SYNK를 「싱크」로 바꿔 자연스러운 한국어 발음을 지킨다.
// API 키는 인자 → ELEVENLABS_API_KEY → ~/SYNK_보안/elevenlabs.txt 순서로 읽고, 어디에도 찍거나 저장하지 않는다.
// 받은 음성은 저장소 밖 resolveStudioAssets().writableDir/intro-vo-cache/에 요청 지문(SHA-256)으로 캐시한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFfmpeg, ffmpegBin, ffprobeBin, inputArgs, sha256, readWavInfo, assertStandardWav, renameWithRetry } from '../lib/공용.mjs';
import { resolveStudioAssets } from './경로.mjs';

export const DEFAULT_VOICE_ID = 'YBRudLRm83BV5Mazcr42'; // Jason - Meditative, Calm and Measured
export const DEFAULT_MODEL_ID = 'eleven_v4';
export const DEFAULT_VOICE_SETTINGS = Object.freeze({ stability: 0.65, similarity_boost: 0.78, style: 0.15, use_speaker_boost: true, speed: 1.08 });
export const INTRO_SR = 48000;
export const INTRO_SAMPLES = 345600; // 7.200초
export const MAX_SPEECH_SEC = 6.10;
export const DEFAULT_START_SEC = 0.35;
export const INTRO_SCENE_CHANGE_SEC = 6.72;
export const MAX_END_SEC = 6.50;
export const NARRATION_LEAD = 'AI 시대 트렌드 분석, 싱크 브리핑.';
export const FALLBACK_NARRATION = NARRATION_LEAD;
export const BRAND_SIGNATURE_MAX_SEC = 3.8;
export const BRAND_SIGNATURE_START_SEC = 0.75;
const TTS_URL = (voiceId) => `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=pcm_48000`;

export function checkIntroTiming(narration, transitionSec) {
  if (!narration?.enabled) return;
  const { startSec, durationSec } = narration;
  if (!Number.isFinite(startSec) || startSec < 0 || !Number.isFinite(durationSec) || durationSec <= 0 ||
      !Number.isFinite(transitionSec) || transitionSec < 0) throw new Error('인트로 목소리나 장면 전환 시각이 없어 확인할 수 없습니다.');
  const endMs = Math.round((startSec + durationSec) * 1000);
  if (endMs > Math.round(transitionSec * 1000)) throw new Error('인트로 목소리 종료 ' + endMs / 1000 + '초보다 장면 전환 ' + transitionSec + '초가 먼저입니다.');
}

/** 일레븐랩스 키: 인자 → 환경 변수 → ~/SYNK_보안/elevenlabs.txt의 첫 비어 있지 않은 줄. 없으면 null. */
export function readElevenLabsKey({ apiKey, keyFile } = {}) {
  const given = String(apiKey ?? '').trim();
  if (given) return given;
  const env = String(process.env.ELEVENLABS_API_KEY ?? '').trim();
  if (env) return env;
  const file = keyFile || path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt');
  try {
    const line = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).map((x) => x.trim()).find(Boolean);
    return line || null;
  } catch { return null; }
}

const chars = (s) => [...s].length;
// 조사 · 관형어 · 연결 어미로 끝나면 말이 덜 끝난 것처럼 들린다(한 글자 조사는 세 글자 이상 낱말에서만 본다).
// 단 「인가 · 한가 · 는가 · 을까」 같은 의문 어미나 「평가 · 국가 · 전문가 · 주가」 같은 명사는 조사 「가」가 아니므로 그대로 둔다.
const QUESTION_END = /(?:인가|한가|는가|을까|ㄹ까|건가|던가)$/;
const NOUN_GA = /(?:평가|국가|전문가|작가|기업가|참가|증가|물가|주가|단가|허가|추가|대가|불가)$/;
const AWKWARD_LONG = /(?:하는|되는|바꾸는|만드는|있는|없는|위한|대한|통한|따른|에서의|에서|에게|한테|까지|부터|보다|처럼|으로|지만|는데|해야|어야|아야)$/;
const AWKWARD_SHORT = /(?:로|의|을|를|이|가|은|는|와|과|고|며|면)$/;
const isAwkward = (phrase) => {
  const last = String(phrase).trim().split(/\s+/).pop() || '';
  if (!last) return true;
  if (QUESTION_END.test(last) || NOUN_GA.test(last)) return false;
  if (AWKWARD_LONG.test(last) && chars(last) > 2) return true;
  return AWKWARD_SHORT.test(last) && chars(last) >= 3;
};
const finish = (s) => s.replace(/\bSYNK\b/gi, '싱크').replace(/\s*&\s*/g, ' 그리고 ').replace(/\s+/g, ' ').trim();

/** 회차 제목에서 나레이션에 넣을 짧은 핵심 주제(기본 18자 안팎)를 뽑는다. 끝이 물음표면 남긴다. */
export function compactTopicForNarration(raw, maxChars = 18) {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  s = s.replace(/\s*[|｜]\s*SYNK\s*브리핑.*$/i, '');
  s = s.replace(/\[[^\]]*\]|\([^)]*\)|（[^）]*）|【[^】]*】/g, ' ');
  s = s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '');
  s = s.replace(/^[\s"'“”‘’「」『』`]+/, '').replace(/[\s"'“”‘’「」『』`.。!！…]+$/, '');
  s = s.replace(/[?？]["'“”‘’「」『』`\s]+$/, '?').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const question = /[?？]$/.test(s);
  const body = s.replace(/[?？]+$/, '').trim();
  // 1) 통째로 짧으면 그대로(물음표 유지)
  if (chars(body) <= maxChars) return finish(question ? `${body}?` : body);
  // 2) 앞 절이 알맞은 길이로 말이 끝나면 그 절
  const first = body.split(/\s*[:：—–·|｜,，]\s*/)[0].trim();
  if (first !== body && chars(first) >= 6 && chars(first) <= 22 && !isAwkward(first)) return finish(first);
  // 3) 낱말 경계로 자른다. 의문 어미(「속도전인가」 등)로 완결되는 절이 maxChars 안에 있으면 그 물음표를 살린다.
  //    아니면 「수요가 · 방식과 · 규제를」처럼 명사 뒤 조사만 떼 완결된 명사구를 만든다(의문 어미·「평가/국가/주가」 등은 건드리지 않는다).
  const words = body.split(' ');
  const upTo = (limit) => { const out = []; for (const w of words) { if (chars([...out, w].join(' ')) > limit) break; out.push(w); } return out; };
  const narrow = upTo(maxChars);
  for (let j = narrow.length - 1; j >= 0; j -= 1) {
    if (!QUESTION_END.test(narrow[j])) continue;
    const phrase = narrow.slice(0, j + 1).join(' ');
    if (chars(phrase) >= 6) return finish(`${phrase}?`);
  }
  const wide = upTo(24);
  let best = null;
  for (let j = 0; j < wide.length; j += 1) {
    if (AWKWARD_LONG.test(wide[j]) || QUESTION_END.test(wide[j]) || NOUN_GA.test(wide[j])) continue;
    const m = /^(.{2,}?)(이|가|을|를|와|과)$/u.exec(wide[j]); // 은·는은 「미치는」 같은 관형형과 헷갈려 뺀다
    if (!m) continue;
    const phrase = [...wide.slice(0, j), m[1]].join(' ');
    if (chars(phrase) < 6) continue;
    const d = Math.abs(chars(phrase) - maxChars);
    if (!best || d < best.d) best = { phrase, d };
  }
  if (best) return finish(best.phrase);
  // 4) 그런 자리가 없으면 어색한 끝 낱말을 떼고, 다 떼어지면 24자까지 늘려 본다
  let picked = upTo(maxChars);
  while (picked.length > 1 && isAwkward(picked.join(' '))) picked.pop();
  if (!picked.length || isAwkward(picked.join(' '))) {
    for (let n = wide.length; n > picked.length; n -= 1) if (!isAwkward(wide.slice(0, n).join(' '))) { picked = wide.slice(0, n); break; }
  }
  if (!picked.length) picked = [[...words[0]].slice(0, maxChars).join('')];
  return finish(picked.join(' '));
}

/**
 * 인트로 나레이션 문장. 명시 문구가 있으면 그것을(SYNK → 싱크), 아니면 언제나 브랜드 한 줄 「AI 시대 트렌드 분석, 싱크 브리핑.」만.
 * 회차 주제를 덧붙이면 3막 슬레이트보다 먼저 들려 장면과 어긋났다(2026-12-06 유호님 지적). title · subtitle은 옛 호출 호환으로만 받는다.
 */
export function buildIntroNarrationText({ title = '', subtitle = '', narrationText = null } = {}) { // eslint-disable-line no-unused-vars
  const given = String(narrationText ?? '').replace(/\s+/g, ' ').trim();
  if (given) return given.replace(/\bSYNK\b/gi, '싱크');
  return NARRATION_LEAD;
}

const tmpBeside = (file, tag) => path.join(path.dirname(path.resolve(file)), `${path.basename(file, path.extname(file))}.${tag}.${process.pid}.${Date.now().toString(36)}.wav`);
const drop = (...files) => { for (const f of files) { try { fs.rmSync(f, { force: true }); } catch { /* 원래 오류를 가리지 않는다 */ } } };
const wavSec = (file) => assertStandardWav(readWavInfo(file), file).totalSamples / INTRO_SR;

/**
 * 받은 음성을 인트로에 맞춘다: 앞뒤 무음 제거 → 48kHz 스테레오 · 저역 정리 · -16 LUFS, 길면 atempo로만 줄인다(늘리지 않는다).
 * @returns {{ outWav: string, durationSec: number, startSec: number, tempoApplied: number }}
 */
export function fitNarrationWav({ rawWav, outWav, maxSpeechSec = MAX_SPEECH_SEC, ffmpeg = ffmpegBin(), ffprobe = ffprobeBin() } = {}) { // eslint-disable-line no-unused-vars
  if (!rawWav || !fs.existsSync(rawWav)) throw new Error(`나레이션 원본이 없습니다: ${rawWav}`);
  if (!outWav) throw new Error('outWav가 필요합니다.');
  fs.mkdirSync(path.dirname(path.resolve(outWav)), { recursive: true });
  const fmt = 'aresample=48000,aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=stereo';
  const trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse';
  const a = tmpBeside(outWav, 'fit1'), b = tmpBeside(outWav, 'fit2');
  try {
    runFfmpeg([...inputArgs(rawWav), '-af', `${trim},aresample=48000,highpass=f=75,loudnorm=I=-16:TP=-1.5:LRA=7,${fmt}`, '-c:a', 'pcm_s16le', a], { bin: ffmpeg });
    let cur = a, dur = wavSec(a), tempo = 1;
    if (!(dur > 0.2)) throw new Error(`나레이션 음성이 거의 비었습니다(${dur.toFixed(3)}초).`);
    // 2단계: 길 때만 단일 패스로 부드럽게 빠르게(최대 1.16배, 중복 가속 및 1.0 미만 감속 금지).
    if (dur > maxSpeechSec) {
      const k = Math.min(1.16, dur / maxSpeechSec);
      if (k > 1.0005) {
        runFfmpeg([...inputArgs(cur), '-af', `atempo=${k.toFixed(5)},${fmt}`, '-c:a', 'pcm_s16le', b], { bin: ffmpeg });
        tempo = k; cur = b; dur = wavSec(b);
      }
    }
    renameWithRetry(cur, outWav);
    const durationSec = Number(dur.toFixed(3));
    // 짧은 브랜드 한 줄(3.8초 이하)은 0.75초에 시작해 1막 키커(0.3~2.04초) 위에 「AI 시대 트렌드 분석」, 2막 로고(2.05초)에 「싱크 브리핑」이 닿게 한다.
    const startSec = durationSec <= BRAND_SIGNATURE_MAX_SEC ? BRAND_SIGNATURE_START_SEC
      : durationSec <= 5.95 ? 0.40 : Math.max(0.20, Number((MAX_END_SEC - durationSec).toFixed(3)));
    return { outWav, durationSec, startSec, tempoApplied: Number(tempo.toFixed(4)) };
  } finally { drop(a, b); }
}

/** 요청 지문(캐시 이름). 키는 넣지 않는다. */
export const narrationCacheKey = ({ text, voiceId = DEFAULT_VOICE_ID, modelId = DEFAULT_MODEL_ID, voiceSettings = DEFAULT_VOICE_SETTINGS }) =>
  sha256(JSON.stringify({ v: 1, modelId, voiceId, text, voiceSettings }));

/**
 * 일레븐랩스로 인트로 나레이션을 만든다(캐시가 있으면 부르지 않는다). 결과는 fitNarrationWav를 거친 48kHz 스테레오 WAV.
 * @returns {Promise<{ outWav: string, text: string, voiceId: string, modelId: string, durationSec: number, startSec: number, cached: boolean, characterCost: number|null, tempoApplied: number }>}
 */
export async function synthesizeIntroNarration({ text, outWav, voiceId = DEFAULT_VOICE_ID, modelId = DEFAULT_MODEL_ID, voiceSettings = DEFAULT_VOICE_SETTINGS, cacheDir, apiKey, fetchImpl = globalThis.fetch, ffmpeg = ffmpegBin(), ffprobe = ffprobeBin() } = {}) {
  const say = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!say) throw new Error('나레이션 글(text)이 비었습니다.');
  if (!outWav) throw new Error('outWav가 필요합니다.');
  const dir = cacheDir || path.join(resolveStudioAssets().writableDir, 'intro-vo-cache');
  fs.mkdirSync(dir, { recursive: true });
  const raw = path.join(dir, `raw_${narrationCacheKey({ text: say, voiceId, modelId, voiceSettings })}.wav`);
  let cached = fs.existsSync(raw) && fs.statSync(raw).size > 44;
  let characterCost = null;
  if (!cached) {
    const key = readElevenLabsKey({ apiKey });
    if (!key) throw new Error('일레븐랩스 API 키가 없습니다(ELEVENLABS_API_KEY 또는 ~/SYNK_보안/elevenlabs.txt).');
    const res = await fetchImpl(TTS_URL(voiceId), {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/pcm' },
      body: JSON.stringify({ text: say, model_id: modelId, language_code: 'ko', voice_settings: voiceSettings }),
    });
    if (!res.ok) {
      let detail = '';
      try { detail = String(await res.text()).replace(/\s+/g, ' ').slice(0, 300); } catch { /* 본문 없음 */ }
      throw new Error(`일레븐랩스 음성 생성 실패(HTTP ${res.status}): ${detail}`);
    }
    const pcm = Buffer.from(await res.arrayBuffer());
    if (pcm.length < 4800) throw new Error(`일레븐랩스가 너무 짧은 음성을 돌려줬습니다(${pcm.length}바이트).`);
    const h = res.headers?.get?.bind(res.headers);
    const cost = h ? Number(h('character-cost') ?? h('x-character-count') ?? NaN) : NaN;
    characterCost = Number.isFinite(cost) ? cost : null;
    const pcmTmp = `${raw}.${process.pid}.pcm`, wavTmp = `${raw}.${process.pid}.tmp.wav`;
    try {
      fs.writeFileSync(pcmTmp, pcm);
      runFfmpeg([...inputArgs(pcmTmp, ['-f', 's16le', '-ar', '48000', '-ac', '1']), '-c:a', 'pcm_s16le', wavTmp], { bin: ffmpeg });
      renameWithRetry(wavTmp, raw);
    } finally { drop(pcmTmp, wavTmp); }
  } else characterCost = 0;
  const fit = fitNarrationWav({ rawWav: raw, outWav, ffmpeg, ffprobe });
  return { outWav, text: say, voiceId, modelId, durationSec: fit.durationSec, startSec: fit.startSec, tempoApplied: fit.tempoApplied, cached, characterCost, cacheFile: raw };
}

/**
 * 아이덴트(7.2초)와 나레이션을 정확히 totalSamples(기본 345,600 = 7.200초) 48kHz 스테레오 16-bit WAV로 합친다.
 * 나레이션이 나오는 동안만 아이덴트를 사이드체인으로 부드럽게 눌러 준다.
 */
export function mixIntroAudio({ identWav, narrationWav, outWav, startSec = DEFAULT_START_SEC, totalSamples = INTRO_SAMPLES, ffmpeg = ffmpegBin(), ffprobe = ffprobeBin() } = {}) { // eslint-disable-line no-unused-vars
  for (const [name, f] of [['아이덴트', identWav], ['나레이션', narrationWav]]) if (!f || !fs.existsSync(f)) throw new Error(`${name} WAV가 없습니다: ${f}`);
  if (!outWav) throw new Error('outWav가 필요합니다.');
  if (!(Number.isInteger(totalSamples) && totalSamples > 0)) throw new Error(`totalSamples가 잘못됐습니다: ${totalSamples}`);
  const start = Math.max(0, Number(startSec) || 0);
  const delay = Math.round(start * INTRO_SR);
  const st = 'aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
  const N = totalSamples;
  const graph = [
    `[1:a]${st},adelay=delays=${delay}S:all=1,apad=whole_len=${N},atrim=end_sample=${N},asplit=2[vo_mix][vo_sc]`,
    `[0:a]${st},volume=-2.5dB,apad=whole_len=${N},atrim=end_sample=${N}[id_in]`,
    '[id_in][vo_sc]sidechaincompress=threshold=0.03:ratio=3.5:attack=25:release=320:makeup=1[id_duck]',
    `[id_duck][vo_mix]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95:level=disabled:latency=1,atrim=end_sample=${N},aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=stereo[m]`,
  ].join(';');
  fs.mkdirSync(path.dirname(path.resolve(outWav)), { recursive: true });
  const tmp = tmpBeside(outWav, 'mix');
  try {
    runFfmpeg([...inputArgs(identWav), ...inputArgs(narrationWav), '-filter_complex', graph, '-map', '[m]', '-c:a', 'pcm_s16le', tmp], { bin: ffmpeg });
    const info = assertStandardWav(readWavInfo(tmp), tmp);
    if (info.totalSamples !== N) throw new Error(`인트로 소리가 ${info.totalSamples}샘플입니다(기대 ${N}).`);
    renameWithRetry(tmp, outWav);
  } finally { drop(tmp); }
  return { outWav, samples: N, durationSec: N / INTRO_SR, startSec: start };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2); const v = (k, d = null) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (a.includes('--help') || (!v('--out') && !a.includes('--dry'))) {
    console.log('node tools/라디오제작/스튜디오/intro_narration.mjs --title <제목> [--subtitle <부제>] [--text <문구>] --out <intro_vo.wav> [--ident <ident.wav> --mix-out <mixed.wav>] [--dry]');
    process.exit(a.includes('--help') ? 0 : 1);
  }
  const text = buildIntroNarrationText({ title: v('--title', ''), subtitle: v('--subtitle', ''), narrationText: v('--text') });
  if (a.includes('--dry')) { console.log(JSON.stringify({ text, hasKey: !!readElevenLabsKey() }, null, 1)); process.exit(0); }
  const r = await synthesizeIntroNarration({ text, outWav: v('--out') });
  const mixed = v('--ident') && v('--mix-out') ? mixIntroAudio({ identWav: v('--ident'), narrationWav: r.outWav, outWav: v('--mix-out'), startSec: r.startSec }) : null;
  console.log(JSON.stringify({ ...r, mixed }, null, 1));
}
