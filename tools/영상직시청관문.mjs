#!/usr/bin/env node
/**
 * 네이티브 MP4 직시청 검수자(synk-native-watch/v1) + 회귀 채용 벤치마크.
 *
 * 정지 8장 띠가 아니라 **최종 .mp4 원본(영상 + 오디오 스트림 통째)**을 멀티모달 비디오 시청자에게 넘기고,
 * 0토큰 선계측(tools/모션색연속성.js)이 찾은 의심 타임코드(focusWindows)를 먼저 보게 한다.
 * 시청자는 네 가지 결함만 타임코드 · 관찰 사실로 적는다 — 창작 수정 제안은 validateWatcherOutput이 걷어 낸다.
 *
 * 사용:
 *   node tools/영상직시청관문.mjs <최종.mp4> [--모델 astra | --교차] [--컷표 <컷표.json>] [--모션색 <결과.json>] [--밖 <폴더>] [--집중만] [--드라이런] [--json]
 *   node tools/영상직시청관문.mjs --회귀시험 <매니페스트.json> [--밖 <폴더>] [--json]
 * 매니페스트: { cases: [{ id, video, expectedDefect: true|false, expectedCategory?, expectedWindow?: [s, e] }] }
 *   (video는 매니페스트 폴더 기준 상대 경로 가능. 정답 칸은 시청자에게 넘기지 않는다 — 블라인드.)
 *   --밖을 주면 같은 눈으로 이미 본 같은 영상은 다시 부르지 않는다. 구독 한도로 끊기면 같은 명령으로 못 잰 사례부터 잇는다.
 * 종료 코드: 직시청 0 = 결함 없음, 1 = 결함 있음 / 회귀시험 0 = 채용, 1 = 불채용 / 2 = 실행 실패.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const 모션색 = require('./모션색연속성.js');
const { maskPrivate, maskString } = 모션색;

export const SCHEMA = 'synk-native-watch/v1';
export const BENCH_SCHEMA = 'synk-native-watch-benchmark/v1';
export const CATEGORIES = Object.freeze(['walk_direction', 'av_sync', 'freeze_morph', 'color_jump']);
export const SEVERITIES = Object.freeze(['P0', 'P1', 'P2']);
export const ADOPT = Object.freeze({ minRecall: 0.80, maxFpr: 0.15 });
const DEFAULT_MODEL = 'gemini-4-carbon';
const ASTRA = require('./lib/GPT검수모델.js').GPT검수.모델;
const CROSS_MODELS = [DEFAULT_MODEL, ASTRA];
const requestModel = (o) => (o.crossWatch ? CROSS_MODELS.join('+') : isAstraModel(o.model) ? ASTRA : o.model || DEFAULT_MODEL);
export const isAstraModel = model => /^(?:gpt-6\.3-astra|astra)$/i.test(String(model || '').trim());

/* 창작 수정 제안 필드(키 이름) — 어디에 있든 지운다. */
const CREATIVE_KEY = /(suggest|advice|advise|recommend|rewrite|(?:^|_|new|change)script|script(?:$|_|change|edit|fix)|remedy|improve|alternative|^fix|fixes?$|correction|creative|제안|수정|대안|개선|고치|바꾸|각본|대본)/i;
/* 관찰 사실 칸에 섞여 든 처방 문장 — 그 항목은 통째로 막는다(사실만 남긴다). */
/* 영어 낱말은 단어 경계로 묶어 shoulder · suggestive 같은 관찰 낱말을 처방으로 잘못 막지 않는다. */
const PRESCRIPTIVE = /(\b(?:should(?:n't)?|recommend(?:s|ed|ing|ation)?|suggest(?:s|ed|ing|ion)?|instead|consider(?:s|ed|ing)?|try (?:to|using)|re-?shoot(?:s|ing)?|re-?render(?:s|ed|ing)?)\b|하세요|하십시오|해야|하면 좋|바꾸(?:어|면|자|는 게)|바꿔|고치(?:면|자|세요)|고쳐|수정(?:하|을|이 필요)|권장|제안|대신에?|다시 찍|추천)/i;

const CATEGORY_ALIAS = new Map(Object.entries({
  walk_direction: 'walk_direction', direction_reversal: 'walk_direction', walking_direction: 'walk_direction', moonwalk: 'walk_direction', foot_body_mismatch: 'walk_direction', 이동방향: 'walk_direction', 걷기방향: 'walk_direction',
  av_sync: 'av_sync', lip_sync: 'av_sync', lipsync: 'av_sync', sfx_sync: 'av_sync', audio_sync: 'av_sync', 싱크: 'av_sync', 입모양: 'av_sync',
  freeze_morph: 'freeze_morph', freeze: 'freeze_morph', morph: 'freeze_morph', morphing: 'freeze_morph', 굳음: 'freeze_morph', 모핑: 'freeze_morph',
  color_jump: 'color_jump', flicker: 'color_jump', flicker_spike: 'color_jump', brightness_jump: 'color_jump', 색튐: 'color_jump', 밝기튐: 'color_jump',
}));

// ── 인자 ────────────────────────────────────────────────────────────────
export function parseArgs(argv) {
  const o = { video: null, cutTable: null, motionColor: null, outDir: null, focusOnly: false, dryRun: false, json: false, regression: null, model: DEFAULT_MODEL };
  const need = (i, a) => { if (argv[i + 1] == null || String(argv[i + 1]).startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--컷표') o.cutTable = need(i++, a);
    else if (a === '--모션색') o.motionColor = need(i++, a);
    else if (a === '--밖') o.outDir = need(i++, a);
    else if (a === '--회귀시험') o.regression = need(i++, a);
    else if (a === '--모델') o.model = need(i++, a);
    else if (a === '--교차') o.crossWatch = true;
    else if (a === '--집중만') o.focusOnly = true;
    else if (a === '--드라이런') o.dryRun = true;
    else if (a === '--json') o.json = true;
    else if (a.startsWith('--')) throw new Error(`모르는 인자 ${a}`);
    else if (o.video) throw new Error(`영상은 하나만 받는다: ${maskString(a)}`);
    else o.video = a;
  }
  if (o.regression && o.video) throw new Error('--회귀시험과 영상 경로는 함께 줄 수 없다');
  // 회귀시험은 늘 실제 시청자를 부른다 — 드라이런과 섞으면 「부르지 않은 줄 알았는데 불렀다」가 되므로 막는다.
  if (o.regression && o.dryRun) throw new Error('--회귀시험과 --드라이런은 함께 쓸 수 없다');
  if (o.crossWatch && argv.includes('--모델')) throw new Error('--교차와 --모델은 함께 줄 수 없다');
  if (isAstraModel(o.model)) o.model = ASTRA;
  return o;
}

// ── 프롬프트 ────────────────────────────────────────────────────────────
function fmt(s) { return Number(s).toFixed(2); }

export const RESPONSE_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          startSec: { type: 'number' }, endSec: { type: 'number' }, cutId: { type: 'string' },
          category: { type: 'string', enum: [...CATEGORIES] }, severity: { type: 'string', enum: [...SEVERITIES] },
          observedEvidence: { type: 'string' },
        },
        required: ['startSec', 'endSec', 'category', 'severity', 'observedEvidence'],
      },
    },
  },
  required: ['findings'],
});

/**
 * 시청자 프롬프트. 정답(기대 결함)은 절대 받지 않는다 — 영상 이름 · 길이 · 컷 · 선계측 구간만.
 * @param {{ videoName: string, durationSec?: number, hasAudio?: boolean, cuts?: Array, focusWindows?: Array, focusOnly?: boolean }} p
 */
export function buildWatchPrompt({ videoName, durationSec = null, hasAudio = true, cuts = [], focusWindows = [], focusOnly = false } = {}) {
  const L = [];
  const focusFirst = focusOnly && focusWindows.length > 0;
  L.push(focusFirst
    ? '너는 완성 영상 검수자다. 주어진 MP4 원본 한 편(영상 + 오디오 스트림 통째)을 직접 열어 실제 재생 속도로 보고 듣되, 아래 선계측 의심 구간만 집중해 보라.'
    : focusOnly
      ? '너는 완성 영상 검수자다. 주어진 MP4 원본 한 편(영상 + 오디오 스트림 통째)을 받았지만 이번에는 의심 구간만 보는 차례다.'
      : '너는 완성 영상 검수자다. 주어진 MP4 원본 한 편(영상 + 오디오 스트림 통째)을 직접 열어 처음부터 끝까지 실제 재생 속도로 보고 들어라.');
  L.push('정지 프레임 몇 장(띠 · 스틸 · 썸네일)으로 판단하지 마라 — 움직임 · 소리 · 시간 흐름 안에서만 보이는 결함을 찾는 일이다.');
  L.push('');
  L.push(`영상: ${path.basename(String(videoName || 'video.mp4'))}${durationSec ? ` · 길이 ${fmt(durationSec)}초` : ''} · 오디오 ${hasAudio ? '있음(함께 들을 것)' : '없음'}`);
  if (cuts.length) L.push(`컷: ${cuts.map((c) => `${c.id} ${fmt(c.startSec)}–${fmt(c.endSec)}초`).join(', ')}`);
  L.push('');
  if (focusWindows.length) {
    L.push(focusOnly
      ? '아래 선계측 의심 구간만 보고 판정하라(구간 밖은 보고하지 않는다). 의심 구간이라고 결함이 있는 것은 아니다 — 보이지 않으면 적지 마라.'
      : '먼저 아래 선계측 의심 구간을 앞뒤 1초까지 다시 보며 확인하고, 그다음 영상 전체를 통으로 본다. 의심 구간이라고 결함이 있는 것은 아니다 — 보이지 않으면 적지 마라.');
    for (const w of focusWindows) L.push(`- ${fmt(w.startSec)}–${fmt(w.endSec)}초 · 기계 계측 단서: ${w.reason}`);
  } else {
    L.push(focusOnly ? '선계측 의심 구간이 없다 — 빈 findings를 돌려라.' : '선계측 의심 구간은 없다 — 영상 전체를 통으로 본다.');
  }
  L.push('');
  L.push('아래 네 가지만 보고한다(그 밖의 취향 · 연출 · 대사 · 자막 · 구도 의견은 적지 않는다):');
  L.push('① walk_direction — 걷기 · 이동 방향 역전: 거꾸로 걷기, 제자리 발바꿈(몸은 가는데 발이 미끄러짐 · 문워크), 가던 방향과 반대로 등지기.');
  L.push('② av_sync — 입모양과 말소리, 또는 동작과 효과음의 싱크 어긋남(어느 쪽이 몇 초 앞서는지 관찰대로).');
  L.push('③ freeze_morph — 동작 굳음(움직이던 인물 · 물체가 멈춘 채 소리만 흐름) 또는 순간 모핑(얼굴 · 손 · 물체 모양이 한두 프레임 사이 녹아 바뀜).');
  L.push('④ color_jump — 인접 컷 사이 또는 한 컷 안의 색 · 밝기 튐(번쩍임 · 블랙 레벨 · 색온도가 갑자기 바뀜).');
  L.push('');
  L.push('규칙:');
  L.push('- 모든 항목에 startSec, endSec(초, 소수 둘째 자리, 영상 안의 실제 시각)을 반드시 적는다. 타임코드가 없는 항목은 버려진다.');
  L.push('- cutId는 위 컷 목록에서 그 시각이 속한 컷(모르면 빈 문자열). category는 walk_direction | av_sync | freeze_morph | color_jump 중 하나.');
  L.push('- severity: P0 = 누구나 한 번에 알아챔, P1 = 주의해 보면 보임, P2 = 프레임 단위로 봐야 보임.');
  L.push('- observedEvidence에는 화면 · 소리에서 관찰한 사실만 적는다(무엇이 언제 어떻게 보였고 들렸는지).');
  L.push('- 창작 수정 제안 금지: 고칠 방법 · 대안 연출 · 대본 · 프롬프트 수정 · 다시 찍기 권고를 어떤 칸에도 적지 마라. 그런 항목은 통째로 버려진다.');
  L.push('- 결함이 없으면 {"findings": []}. 확신이 없으면 적지 마라.');
  L.push('');
  L.push('출력은 JSON 하나만: {"findings":[{"startSec":0,"endSec":0,"cutId":"","category":"walk_direction","severity":"P1","observedEvidence":""}]}');
  return L.join('\n');
}

// ── 시청자 출력 검증 ────────────────────────────────────────────────────
/* 순수 JSON, 또는 답 전체가 코드펜스 하나인 JSON만 받는다. 앞뒤에 자연어(「영상을 열지 못했다. {"findings":[]}」 같은
 * 실패 문구)가 붙은 답에서 {...}만 떼어 내 통과시키지 않는다 — 못 본 영상을 무결함으로 오판하지 않게. */
function parseLoose(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  let s = String(raw).replace(/^﻿/, '').trim();
  const fence = s.match(/^```(?:json)?[ \t]*\r?\n?([\s\S]*?)\r?\n?[ \t]*```$/i);
  if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch { return null; }
}

function stripCreative(v, at, stripped) {
  if (Array.isArray(v)) return v.map((x, i) => stripCreative(x, `${at}[${i}]`, stripped));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (CREATIVE_KEY.test(k)) { stripped.push(`${at}.${k}`); continue; }
      out[k] = stripCreative(x, `${at}.${k}`, stripped);
    }
    return out;
  }
  return v;
}

function num(x) {
  if (typeof x === 'number') return x;
  if (typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x))) return Number(x);
  return NaN;
}

/**
 * 시청자 답을 걸러 사실 · 타임코드가 있는 결함만 남긴다.
 * - 타임코드(startSec · endSec) 누락 · 숫자 아님 · 거꾸로 · 영상 밖 → rejected
 * - 범주 · 심각도 밖 → rejected / observedEvidence 없음 → rejected
 * - rewriteSuggestion · creativeAdvice · scriptChange 등 창작 제안 키 → 지움(strippedFields)
 * - 관찰 사실 칸에 처방 문장 → 그 항목을 막음(rejected: creative_in_evidence)
 * - focusWindows를 주면(--집중만) 어느 의심 구간과도 겹치지 않는 결함 → rejected: outside_focus_window
 * - 시청자가 항목을 냈는데 하나도 남지 않으면 무결함이 아니라 무효 답이다(ok: false, invalidResponse: true)
 * @returns {{ ok: boolean, findings: Array, rejected: Array, strippedFields: string[], parseError?: string, invalidResponse?: boolean }}
 */
export function validateWatcherOutput(raw, { durationSec = null, focusWindows = null } = {}) {
  const j = parseLoose(raw);
  const stripped = [];
  const rejected = [];
  if (j == null) return { ok: false, findings: [], rejected, strippedFields: stripped, parseError: '시청자 답이 JSON이 아니다' };
  const list = Array.isArray(j) ? j : Array.isArray(j.findings) ? j.findings : null;
  if (!list) return { ok: false, findings: [], rejected, strippedFields: stripped, parseError: 'findings 배열이 없다' };
  if (!Array.isArray(j)) for (const k of Object.keys(j)) if (k !== 'findings' && CREATIVE_KEY.test(k)) stripped.push(`$.${k}`);
  const findings = [];
  const dur = Number.isFinite(Number(durationSec)) && Number(durationSec) > 0 ? Number(durationSec) : null;
  const windows = Array.isArray(focusWindows) ? focusWindows : null;
  list.forEach((item0, index) => {
    if (!item0 || typeof item0 !== 'object' || Array.isArray(item0)) { rejected.push({ index, reason: 'not_object' }); return; }
    const item = stripCreative(item0, `findings[${index}]`, stripped);
    const s0 = num(item.startSec);
    const e0 = num(item.endSec);
    if (!Number.isFinite(s0) || !Number.isFinite(e0)) { rejected.push({ index, reason: 'missing_timecode' }); return; }
    if (s0 < 0 || e0 < s0 || (dur != null && s0 > dur)) { rejected.push({ index, reason: 'bad_timecode' }); return; }
    // 영상 길이 [0, durationSec]로 보정한 뒤에도 거꾸로면(예: 10초 영상의 10.25–10.40초) 영상 밖 시각이다.
    const s = dur != null ? Math.min(Math.max(s0, 0), dur) : s0;
    const e = dur != null ? Math.min(Math.max(e0, 0), dur) : e0;
    if (e < s) { rejected.push({ index, reason: 'bad_timecode' }); return; }
    if (windows && !windows.some((w) => overlaps({ startSec: s, endSec: e }, [w.startSec, w.endSec]))) { rejected.push({ index, reason: 'outside_focus_window' }); return; }
    const category = CATEGORY_ALIAS.get(String(item.category || '').trim().toLowerCase()) || CATEGORY_ALIAS.get(String(item.category || '').trim());
    if (!category) { rejected.push({ index, reason: 'bad_category' }); return; }
    const severity = String(item.severity || '').trim().toUpperCase();
    if (!SEVERITIES.includes(severity)) { rejected.push({ index, reason: 'bad_severity' }); return; }
    const evidence = typeof item.observedEvidence === 'string' ? item.observedEvidence.trim() : '';
    if (!evidence) { rejected.push({ index, reason: 'missing_evidence' }); return; }
    if (PRESCRIPTIVE.test(evidence)) { rejected.push({ index, reason: 'creative_in_evidence' }); return; }
    findings.push({
      startSec: Math.round(s * 100) / 100,
      endSec: Math.round(e * 100) / 100,
      cutId: typeof item.cutId === 'string' ? item.cutId : item.cutId == null ? '' : String(item.cutId),
      category, severity, observedEvidence: evidence,
    });
  });
  findings.sort((a, b) => a.startSec - b.startSec);
  if (list.length > 0 && findings.length === 0) {
    // 예: {"findings":[{"category":"av_sync"}]} — 시청자는 뭔가 봤다고 했는데 쓸 수 있는 항목이 0건. 무결함 통과로 세지 않는다.
    const why = [...new Set(rejected.map((x) => x.reason))].join(', ');
    return { ok: false, invalidResponse: true, findings, rejected, strippedFields: stripped, parseError: `시청자가 낸 항목 ${list.length}건이 모두 버려졌다(${why})` };
  }
  return { ok: true, findings, rejected, strippedFields: stripped };
}

// ── 기본 시청자(구독 통로) ──────────────────────────────────────────────
/* 임시방 이름 머리. 구독.임시방지우기는 os.tmpdir() 안의 「synk-agy-review-」 머리 폴더만 지운다(경계 검사) —
 * 그 경계를 지키면서 직시청 방임을 알아보게 「synk-agy-review-watch-」로 만든다. */
export const WATCH_ROOM_PREFIX = 'synk-agy-review-watch-';
export const WATCH_TARGET = 'target.mp4';
/** 한 편을 기다리는 때. 12-25에 재니 스무 초 남짓한 편도 3분에서 9분이 걸려, 전에 쓰던 3분에는 답이 오기 전에 끊겼다. */
export const 시청한도Ms = 15 * 60_000;
const 한구간씩 = '구간을 나눠 볼 때는 한 차례에 한 구간씩 연다. 한꺼번에 여럿을 열면 앞의 것이 보이지 않는다.';
export const WATCH_LEAD = `현재 작업 폴더의 target.mp4 파일을 read_file 도구로 직접 열어 영상과 소리를 처음부터 끝까지 본 뒤 JSON으로만 답하라. ${한구간씩} 다른 파일이나 도구는 쓰지 마라.`;
export const WATCH_LEAD_FOCUS = `현재 작업 폴더의 target.mp4 파일을 read_file 도구로 직접 열어 영상과 소리를 재생하며 아래 의심 구간만 집중해 본 뒤 JSON으로만 답하라. ${한구간씩} 다른 파일이나 도구는 쓰지 마라.`;

/**
 * Google AI 구독 통로(agy) 직시청 — tools/lib/오디오청취관문.js의 청취준비 · 한판듣기와 같은 꼴.
 * 계정 고르기 → 구독 설정 확인(G1 크레딧 · API 키 제공자 거절) → 구독 모델 고르기 → 빈 임시방에 원본 MP4를
 * 블라인드 이름 target.mp4로 복사 + schema.json → agy(--sandbox --disable-slash-commands --json-schema)가
 * read_file로 MP4를 네이티브로 읽게 한다. 계정 폴더면 호출 전 토큰 변경 · 호출 뒤 로그인 메일을 대조한다.
 * 막히면 던진다(runNativeWatch가 실행 실패로 알린다). 방은 늘 지운다.
 * node --test 안에서 runAgy 주입 없이 실제 agy를 부르지 않는다(fail-closed).
 */
export async function defaultWatchImpl({ request, videoPath, runAgy, 계정 = null, 고르기 = null, timeoutMs = 시청한도Ms, videoSha256 = null } = {}) {
  const 머리 = request?.focusOnly ? WATCH_LEAD_FOCUS : WATCH_LEAD;
  const 본문 = typeof request?.prompt === 'string' && maskString(request.prompt.split(path.basename(String(videoPath))).join(WATCH_TARGET));
  return carbonWatchFiles({ request: { ...request, prompt: 본문 && `${머리}\n\n${본문}` },
    files: [{ videoPath, name: WATCH_TARGET, videoSha256 }], runAgy, 계정, 고르기, timeoutMs });
}

/** 영상을 몫(바이트) 아래로 다시 눌러 제자리에 둔다. 프레임 수와 길이와 소리는 그대로 두고 화질만 낮추며, 초당 몫이 모자라면 짧은 변을 720으로 줄인다. */
export function 영상줄이기(파일, 몫) {
  const { ffmpeg돌리기, 영상정보 } = require('./lib/그림눈.js');
  const { 길이, 너비, 높이 } = 영상정보(파일);
  if (!(길이 > 0)) throw new Error('영상 길이를 못 재 줄일 수 없다');
  const 줄인 = `${파일}.줄임.mp4`;
  for (const 덜 of [0.9, 0.7]) {
    const 초당 = Math.floor((몫 * 8 * 덜) / 길이 / 1000) - 128;
    if (초당 < 300) throw new Error(`${Math.round(길이)}초 영상은 한 번에 보내기에 너무 길다 — 나눠서 본다`);
    const 작게 = 초당 < 3000 && Math.min(너비, 높이) > 720 ? ['-vf', 너비 < 높이 ? 'scale=720:-2' : 'scale=-2:720'] : [];
    ffmpeg돌리기(['-i', 파일, ...작게, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-b:v', `${초당}k`, '-maxrate', `${초당}k`, '-bufsize', `${초당}k`, '-fps_mode', 'passthrough', '-c:a', 'aac', '-b:a', '128k', 줄인]);
    if (fs.statSync(줄인).size <= 몫) { fs.renameSync(줄인, 파일); return; }
  }
  fs.rmSync(줄인, { force: true });
  throw new Error('영상을 한 번에 보낼 크기로 줄이지 못했다');
}

// 직시청과 소리 설계(sfx_네온설계.mjs)는 같은 계정 확인, 샌드박스, 정리 절차를 쓴다.
// 12-16 유호님 「agy에 남겨야하는거 제외하고 일단 둘 다 옮겨줘」로 영상도 웹 카본 여섯 줄에 먼저 보내 봤으나, 같은 날 a · c 두 줄 모두 영상을 붙이자
// 「동영상 제작에 관한 알림 · 동의」 창이 떠 보내기가 멈췄다. 같은 날 오후 「권리 동의 창 뜨면 동의하도록 해서 웹으로 해」로 기본을 웹으로 바꿨다 —
// 직시청웹부르기가 그 허락 원문을 실어 페이지가 그 창의 「동의」만 누르고, 소리를 직접 듣지 못했다는 웹 답(11-05 · 11-15에 있었다)은 버린다.
// 웹이 막히거나 소리를 못 들었으면 그때만 아래 agy로 간다. SYNK_CARBON_ROUTE=agy면 처음부터 agy다. runAgy를 주입한 부름(시험 · 손으로 고른 agy)은 웹을 건너뛴다.
// 2027-01-03까지는 통로고르기가 영상 검수도 처음부터 agy로 준다(12-24 유호님 「웹으로 하지말고 1월 3일까지는 agy검수 필요할때는 전부 cli 나 터미널로」).
// 업계 최상급 레퍼런스도 같은 길이다(12-16 「래퍼런스 분석만하는거니까 이것도 카본으로 보내」).
export async function carbonWatchFiles({ request, files, runAgy, runWeb, 계정, 고르기, timeoutMs = 시청한도Ms, 줄이기 = 영상줄이기 }) {
  if (typeof runAgy !== 'function' && typeof runWeb !== 'function' && process.env.NODE_TEST_CONTEXT) {
    throw new Error('시험(node --test) 안에서는 실제 agy를 부르지 않는다 — runAgy를 주입하거나 watchImpl을 쓴다');
  }
  if (!request || typeof request.prompt !== 'string' || !request.prompt) throw new Error('직시청 요청(prompt)이 없다');
  for (const { videoPath, name } of files) {
    if (!/^(?:target|안[AB])\.mp4$/.test(name)) throw new Error('잘못된 익명 파일명');
    if (!videoPath || !fs.existsSync(videoPath)) throw new Error(`영상 파일이 없다: ${maskString(path.basename(String(videoPath || '')))}`);
    if (!(fs.statSync(videoPath).size > 0)) throw new Error('영상 파일이 비었다 — 빈 영상을 보내면 결함을 지어내므로 부르지 않았다');
  }

  const 카본웹 = require(path.join(HERE, 'lib', '카본웹부르기.js'));
  const 웹먼저 = typeof runWeb === 'function' || (typeof runAgy !== 'function' && 카본웹.통로고르기({ 종류: '영상' }) === '웹');
  if (웹먼저) {
    for (const { videoPath, videoSha256 } of files) if (videoSha256 && sha256File(videoPath) !== videoSha256) throw new Error(VIDEO_CHANGED);
    try {
      return await (runWeb || 카본웹.직시청웹부르기)({ request, files, timeoutMs, 알리기: (m) => console.error(m) });
    } catch (e) {
      if (typeof runAgy !== 'function' && process.env.NODE_TEST_CONTEXT) throw e;
      console.error(`카본 웹 직시청이 막혀 agy로 보낸다 — ${maskString(String(e?.message || e)).slice(0, 300)}`);
    }
  }

  const 구독 = require(path.join(HERE, 'lib', '제미나이구독호출.js'));
  const agy계정 = require(path.join(HERE, 'lib', 'agy계정.js'));
  const model = request.model || DEFAULT_MODEL;
  const thinking = request.thinking || 'high';
  const selectedModel = 구독.구독모델(model, thinking);

  let 방 = null;
  let 받음 = null;
  try {
    방 = fs.mkdtempSync(path.join(os.tmpdir(), WATCH_ROOM_PREFIX));
    for (const { videoPath, name, videoSha256 } of files) {
      fs.copyFileSync(videoPath, path.join(방, name));
      if (videoSha256 && sha256File(path.join(방, name)) !== videoSha256) throw new Error(VIDEO_CHANGED);
    }
    // 큰 영상은 agy가 빼고 이름만 보낸다(구독.한번에바이트의 설명). 여럿이면 몫을 똑같이 나눠, 넘는 것만 눌러 보낸다
    const 몫 = Math.floor(구독.한번에바이트 / files.length);
    if (files.reduce((n, { name }) => n + fs.statSync(path.join(방, name)).size, 0) > 구독.한번에바이트) {
      for (const { name } of files) if (fs.statSync(path.join(방, name)).size > 몫) 줄이기(path.join(방, name), 몫);
    }
    // 계정은 누르기가 끝난 뒤에 고른다. 누르는 몇 분 사이에 로그인 표가 새로 나오면 고를 때 본 로그인과 달라져 보내지 못한다(12-25에 세 번 그랬다)
    const 고른 = 계정 || 구독.계정고르기(typeof 고르기 === 'function' ? 고르기 : undefined);
    구독.구독설정확인(고른.집 ? agy계정.설정파일(고른) : 구독.설정파일());
    const sf = path.join(방, 'schema.json');
    fs.writeFileSync(sf, JSON.stringify(request.responseSchema || RESPONSE_SCHEMA), 'utf8');
    const args = [
      '--input-format', 'stream-json', '--output-format', 'stream-json',
      '--model', selectedModel,
      '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
      '--sandbox', '--disable-slash-commands',
      '--json-schema', sf,
    ];
    const 기록파일 = 고른.집 ? path.join(방, 'agy-call.log') : null;
    if (기록파일) args.push('--log-file', 기록파일);
    if (고른.집 && 고른.확인토큰 !== undefined && agy계정.토큰표(고른) !== 고른.확인토큰) {
      agy계정.기억지우기(고른);
      throw new Error(`agy 계정 폴더 ${고른.이름}의 로그인이 확인한 뒤 바뀌었다 — 보내지 않았다`);
    }
    const input = `${JSON.stringify({ event: 'user', message: { content: request.prompt } })}\n`;
    const 부르기 = typeof runAgy === 'function' ? runAgy : 구독.agy받기;
    try {
      받음 = await 부르기({ args, cwd: 방, input, env: { ...구독.비밀환경걷기(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...agy계정.환경(고른) }, 제한Ms: timeoutMs + 30_000 });
    } catch (e) {
      agy계정.기억지우기(고른); // 한도로 막혔을 수 있다 — 다음 호출이 몫을 다시 읽고 고르게
      const m = String(e?.message || e);
      if (기록파일 && /log-file/i.test(m) && /unknown (flag|option|argument)|flag provided but not defined/i.test(m)) {
        throw new Error(`agy가 옛 판이라 계정 폴더 ${고른.이름}의 로그인을 확인할 수 없어 부르지 않았다 — node tools/agy업데이트.js로 올린다`);
      }
      throw new Error(`agy 직시청 실패: ${maskString(m).slice(0, 300)}`);
    }
    let 기록;
    try {
      기록 = 구독.기록만들기(받음, { model, thinking, selectedModel });
      const 실제 = 기록파일 ? agy계정.로그계정(기록파일) : null;
      if (!agy계정.계정맞음(고른, 실제)) throw new Error(`agy 계정 폴더 ${고른.이름}의 실제 로그인(${실제})이 이름표(${고른.메일})와 다르다`);
      // 영상을 열지 않고 낸 답은 직시청이 아니다(12-25) — 진짜 agy는 연 파일을 늘 알려 주고, 바꿔 끼운 runAgy는 연것을 줄 때만 본다
      if (typeof runAgy !== 'function' || 받음.연것) 구독.연것확인(받음, 방, files.map((f) => f.name));
      구독.닿은것확인(기록파일, 받음.차례);
    } catch (e) {
      agy계정.기억지우기(고른);
      throw new Error(maskString(String(e?.message || e)).slice(0, 300));
    }
    return 기록.text;
  } finally {
    if (받음 && typeof 받음.닫기 === 'function') { try { await 받음.닫기(); } catch { /* 닫기 실패는 판정을 바꾸지 않는다 */ } }
    if (방) { try { 구독.임시방지우기(방); } catch { /* 경계 밖은 지우지 않는다 — 방은 늘 임시 폴더 안에 만든다 */ } }
  }
}

export async function astraWatchImpl({ request, videoPath, videoSha256, runAstra, timeoutMs } = {}) {
  const { 아스트라영상묻기, 모의경로 } = require('./lib/아스트라영상눈.js');
  const fake = 모의경로(runAstra);
  if (process.env.NODE_TEST_CONTEXT && !runAstra && !fake) {
    throw new Error('시험에서는 실제 Codex를 부르지 않는다. runAstra를 주입한다');
  }
  if (typeof request?.prompt !== 'string' || !request.prompt) throw new Error('직시청 요청(prompt)이 없다');
  if (!videoPath || !fs.statSync(videoPath, { throwIfNoEntry: false })?.size) throw new Error('영상 파일이 없거나 비었다');
  if (videoSha256 && sha256File(videoPath) !== videoSha256) throw new Error(VIDEO_CHANGED);
  const hasAudio = request.media?.[0]?.streams?.audio === true;
  const 본문 = maskString(request.prompt.split(videoPath).join(WATCH_TARGET).split(path.basename(videoPath)).join(WATCH_TARGET));
  const 스키마 = structuredClone(request.responseSchema || RESPONSE_SCHEMA);
  // strict 모드에서는 모르는 컷도 빈 문자열로 적는다. 카본 원본 스키마는 그대로 둔다.
  const item = 스키마.properties?.findings?.items;
  if (item?.properties?.cutId && !item.required?.includes('cutId')) (item.required ??= []).push('cutId');
  const r = await (runAstra || 아스트라영상묻기)({
    영상들: [{ 경로: videoPath, 이름: WATCH_TARGET, sha256: videoSha256 }],
    글: 본문 + (hasAudio ? '\n오디오도 함께 듣고 입모양과 효과음 시점을 확인하라.' : ''),
    스키마, 오디오필수: hasAudio, 시간: timeoutMs,
  });
  if (r.결과 !== '받음') throw new Error(`아스트라 직시청 실패(${r.꼴}) ${maskString(r.첫줄 || '')}`);
  return r.답;
}

export function mergeCrossFindings(carbon, astra) {
  const merged = [];
  for (const f of [...carbon, ...astra].sort((a, b) => a.startSec - b.startSec)) {
    const prev = merged.find(p => p.category === f.category && (!p.cutId || !f.cutId || p.cutId === f.cutId)
      && overlaps(f, [p.startSec, p.endSec], 0.5));
    if (!prev) { merged.push({ ...f }); continue; }
    prev.endSec = Math.max(prev.endSec, f.endSec);
    prev.cutId ||= f.cutId;
    if (SEVERITIES.indexOf(f.severity) < SEVERITIES.indexOf(prev.severity)) prev.severity = f.severity;
    if (prev.observedEvidence !== f.observedEvidence) prev.observedEvidence += `\n${f.observedEvidence}`;
  }
  return merged;
}

// ── 직시청 ──────────────────────────────────────────────────────────────
/** 파일의 소문자 64자리 SHA-256(1MB 청크 스트리밍) — 결과가 어느 MP4를 본 것인지 봉인한다. */
export function sha256File(file) {
  const h = crypto.createHash('sha256');
  const buf = Buffer.allocUnsafe(1 << 20);
  const fd = fs.openSync(file, 'r');
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      h.update(n === buf.length ? buf : buf.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); }

export const VIDEO_CHANGED = '직시청 도중 영상 파일이 바뀌었다 — 다시 계측한 뒤 직시청한다';
export const MOTION_NO_SHA = '--모션색 결과에 영상 해시(videoSha256)가 없어 현재 영상의 계측인지 확인할 수 없다 — 다시 계측한 뒤 직시청한다';
const SHA64 = /^[0-9a-f]{64}$/i;

/**
 * 선계측(모션색) 결과 모양을 확인한다. {} 같은 빈 · 깨진 JSON이 「의심 구간 없음」으로 읽혀
 * --집중만을 시청 없이 통과(종료 0)시키지 않게 한다.
 */
export function assertMotionColor(m, where = '모션색 결과') {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`${where}가 객체가 아니다`);
  const shaped = m.schema === 모션색.SCHEMA || typeof m.durationSec === 'number';
  if (!shaped) throw new Error(`${where}의 schema가 ${모션색.SCHEMA}가 아니고 durationSec도 없다`);
  if (!m.summary || typeof m.summary !== 'object' || !Array.isArray(m.summary.focusWindows)) throw new Error(`${where}에 summary.focusWindows 배열이 없다`);
  m.summary.focusWindows.forEach((w, i) => {
    const s = Number(w?.startSec);
    const e = Number(w?.endSec);
    if (!w || typeof w !== 'object' || !Number.isFinite(s) || !Number.isFinite(e) || e < s) throw new Error(`${where}의 focusWindows[${i}] 구간이 틀렸다`);
  });
  if (m.cuts != null && !Array.isArray(m.cuts)) throw new Error(`${where}의 cuts가 배열이 아니다`);
  return m;
}

function cutStart(v, where) {
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (typeof v === 'boolean' || !Number.isFinite(x) || x < 0) throw new Error(`컷표 ${where}의 시작 시각이 없거나 숫자가 아니다`);
  return x;
}

/**
 * 컷표 JSON(모션색 계측기와 같은 꼴: { seq: [[id, 시작초]] } · [{ id, startSec }] · { cuts | 컷: [...] }
 * · tools/영상관문판.py의 { detail: [{ cut, t, dur }] })을
 * [{ id, startSec, endSec }]로 읽는다. 시작 시각이 빠지거나 숫자가 아닌 행은 조용히 버리지 않고 멈춘다.
 */
export function readCutTableCuts(file, durationSec = null) {
  const j = readJson(file);
  const rows = [];
  if (j && typeof j === 'object' && !Array.isArray(j) && Array.isArray(j.seq)) {
    j.seq.forEach((r, i) => {
      if (!Array.isArray(r) || r.length < 2) throw new Error(`컷표 seq[${i}] 행 모양이 틀렸다([id, 시작초] 필요)`);
      rows.push({ id: String(r[0]), startSec: cutStart(r[1], `seq[${i}]`) });
    });
  } else if (j && typeof j === 'object' && !Array.isArray(j) && !Array.isArray(j.cuts || j.컷) && Array.isArray(j.detail)) {
    j.detail.forEach((r, i) => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`컷표 detail[${i}] 행이 객체가 아니다`);
      const t = r.t ?? r.startSec ?? r.start;
      // GD5(12-08 GPT 6.2 교차 검수) — detail 행의 양수 dur(그 컷의 길이)를 보존한다 — 컷 사이 틈 · 겹침을 다음 컷 시작으로 뭉개지 않는다
      const d = typeof r.dur === 'number' ? r.dur : typeof r.dur === 'string' && r.dur.trim() !== '' ? Number(r.dur) : NaN;
      rows.push({ id: String(r.cut || r.id || `c${i + 1}`), startSec: cutStart(t, `detail[${i}]`), ...(Number.isFinite(d) && d > 0 ? { dur: d } : {}) });
    });
  } else {
    const list = Array.isArray(j) ? j : (j && typeof j === 'object' ? (j.cuts || j.컷) : null);
    if (!Array.isArray(list)) throw new Error('컷표에 컷 목록(seq · cuts · 컷 · detail)이 없다');
    list.forEach((r, i) => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`컷표 ${i + 1}번째 행이 객체가 아니다`);
      const t = r.startSec ?? r.start ?? r.시작 ?? r.at;
      rows.push({ id: String(r.id ?? r.컷 ?? `c${i + 1}`), startSec: cutStart(t, `${i + 1}번째 행`) });
    });
  }
  if (!rows.length) throw new Error('컷표에 컷이 하나도 없다');
  rows.sort((a, b) => a.startSec - b.startSec);
  const dur = Number(durationSec) > 0 ? Number(durationSec) : null;
  const kept = dur != null ? rows.filter((r) => r.startSec < dur) : rows;
  return kept.map((r, i) => {
    const end = r.dur != null
      ? (dur != null ? Math.min(r.startSec + r.dur, dur) : r.startSec + r.dur)
      : (i + 1 < kept.length ? kept[i + 1].startSec : (dur ?? r.startSec));
    return { id: r.id, startSec: Math.round(r.startSec * 1000) / 1000, endSec: Math.round(end * 1000) / 1000, source: '컷표' };
  });
}

function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * 영상 한 편을 직시청한다.
 * @param {object} o
 * @param {string} o.video 최종 .mp4
 * @param {string} [o.cutTable] 컷표 JSON
 * @param {string|object} [o.motionColor] 선계측 결과(파일 경로 또는 객체). 없으면 analyzeMotionColor를 먼저 부른다.
 * @param {string} [o.outDir] 결과 폴더(모션색/결과.json · 직시청_결과.json)
 * @param {boolean} [o.focusOnly] 의심 구간만 보게 한다(구간이 없으면 시청자를 부르지 않는다)
 * @param {boolean} [o.dryRun] 시청자를 부르지 않고 요청 페이로드 · 선계측만 돌려준다
 * @param {boolean} [o.crossWatch] 한 번 계측하고 두 시청자를 독립적으로 부른다.
 * @param {Function} [o.watchImpl] ({ request, videoPath, runAgy, runAstra, timeoutMs }) => 시청자 답(문자열/객체).
 * @param {Function} [o.runAstra] 아스트라영상묻기를 대신할 시험용 실행기
 * @param {Function} [o.runAgy] 기본 시청자가 부를 agy(시험용 모의 — 없으면 구독.agy받기)
 * @param {number} [o.timeoutMs] 선계측 · 기본 시청자 시간 제한
 * @param {Function} [o.analyzeImpl] (video, opts) => 모션색 결과 (기본 analyzeMotionColor)
 */
export async function runNativeWatch(o = {}) {
  const video = o.video;
  if (!video || !fs.existsSync(video)) throw new Error(`영상 파일이 없다: ${maskString(path.basename(String(video || '')))}`);
  if (!/\.mp4$/i.test(video)) throw new Error('네이티브 직시청은 .mp4 원본만 받는다');
  // GA10(12-08 GPT 6.2 r2) — 원본을 임시 폴더에 단 한 번 복사한 불변 스냅샷에서 해시를 재고, 계측 · 시청 모두 그 스냅샷을 넘긴다.
  // 원본이 도중에 A→B→A로 바뀌어도 해시 · 계측 · 시청은 같은 바이트이고, 끝에서 원본이 스냅샷과 다르면 결과를 쓰지 않는다.
  const snapDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-watch-snap-'));
  try {
    const snapPath = path.join(snapDir, path.basename(video));
    fs.copyFileSync(video, snapPath);
    return await watchSnapshot(o, video, snapPath);
  } finally {
    fs.rmSync(snapDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 30 });
  }
}

export const ORIGINAL_CHANGED = '직시청 도중 원본 영상 파일이 바뀌었다 — 다시 계측한 뒤 직시청한다';

async function watchSnapshot(o, video, snapPath) {
  const analyzeImpl = o.analyzeImpl || 모션색.analyzeMotionColor;
  // GD3 · GA10 — 불변 스냅샷에서 잰 해시가 계측 · 시청 · 결과에 모두 같아야 한다
  const videoSha256 = sha256File(snapPath);
  // 시청(구독 한도)을 쓰기 전에 원본이 이미 바뀌었으면 일찍 멈춘다 — 최종 확인은 결과를 쓰기 직전에 한 번 더 한다
  const 같은영상 = () => { if (sha256File(video) !== videoSha256) throw new Error(VIDEO_CHANGED); };

  let motion;
  let motionSource;
  if (o.motionColor && typeof o.motionColor === 'object') { motion = o.motionColor; motionSource = 'given'; }
  else if (o.motionColor) { motion = readJson(o.motionColor); motionSource = 'file'; }
  else {
    motion = await analyzeImpl(snapPath, { cutTable: o.cutTable || undefined, outDir: o.outDir ? path.join(o.outDir, '모션색') : undefined, timeoutMs: o.timeoutMs });
    motionSource = 'analyzed';
  }
  assertMotionColor(motion, motionSource === 'analyzed' ? '모션색 계측 결과' : '--모션색 결과');
  if (motionSource !== 'analyzed') {
    // GD4 — 해시 없는 옛 --모션색 결과는 어느 영상의 계측인지 알 수 없어 받지 않는다(fail-closed)
    if (typeof motion.videoSha256 !== 'string' || !SHA64.test(motion.videoSha256)) throw new Error(MOTION_NO_SHA);
    if (motion.videoSha256.toLowerCase() !== videoSha256) throw new Error('--모션색 결과의 영상 해시(videoSha256)가 현재 영상과 다르다 — 다시 계측한 뒤 직시청한다');
  } else {
    if (typeof motion.videoSha256 === 'string' && motion.videoSha256.toLowerCase() !== videoSha256) throw new Error(VIDEO_CHANGED);
    같은영상();
  }
  motion = maskPrivate(motion);
  const focusWindows = motion.summary.focusWindows;
  const durationSec = Number(motion.durationSec) || null;
  const hasAudio = motion.hasAudio !== false;
  const videoName = path.basename(video);
  const sizeBytes = fs.statSync(snapPath).size;
  // 모션색 결과에 컷이 없고 --컷표를 함께 줬으면 컷표에서 컷 목록을 채워 프롬프트에 싣는다.
  let cuts = Array.isArray(motion.cuts) ? motion.cuts : [];
  let cutsSource = cuts.length ? 'motionColor' : null;
  if (!cuts.length && o.cutTable) { cuts = maskPrivate(readCutTableCuts(o.cutTable, durationSec)); cutsSource = 'cutTable'; }

  const request = {
    schema: 'synk-native-watch-request/v1',
    model: requestModel(o),
    ...(o.crossWatch ? { crossModels: [...CROSS_MODELS] } : {}),
    thinking: 'high',
    media: [{ kind: 'video', mimeType: 'video/mp4', file: videoName, sizeBytes, streams: { video: true, audio: hasAudio }, source: 'native-mp4' }],
    focusOnly: !!o.focusOnly,
    focusWindows,
    cutsSource,
    prompt: buildWatchPrompt({ videoName, durationSec, hasAudio, cuts, focusWindows, focusOnly: !!o.focusOnly }),
    responseSchema: RESPONSE_SCHEMA,
  };
  const pre = {
    source: motionSource, engine: motion.engine || null, pass: motion?.summary?.pass ?? null,
    motionCount: motion?.summary?.motionCount ?? 0, flickerCount: motion?.summary?.flickerCount ?? 0, colorJumpCount: motion?.summary?.colorJumpCount ?? 0,
  };
  const base = { schema: SCHEMA, video: videoName, videoSha256, durationSec, focusWindows, preMeasure: pre };

  let result;
  if (o.dryRun) {
    result = { ...base, dryRun: true, request, motionColor: motion };
  } else if (o.focusOnly && !focusWindows.length) {
    result = { ...base, dryRun: false, watched: false, skippedReason: '집중만 · 선계측 의심 구간 없음', findings: [], rejected: [], strippedFields: [], pass: true };
  } else {
    같은영상();
    const watch = async model => {
      const impl = o.watchImpl || (isAstraModel(model) ? o.astraWatchImpl || astraWatchImpl : o.carbonWatchImpl || defaultWatchImpl);
      const raw = await impl({ request: { ...structuredClone(request), model }, videoPath: snapPath, videoSha256,
        runAgy: o.runAgy, runAstra: o.runAstra, timeoutMs: o.timeoutMs });
      return validateWatcherOutput(raw, { durationSec, focusWindows: o.focusOnly ? focusWindows : null });
    };
    let v;
    if (o.crossWatch) {
      // 다른 쪽이 아직 스냅샷을 읽고 있을 때 먼저 끝난 예외로 방을 지우지 않는다.
      const both = await Promise.all(CROSS_MODELS.map(model => watch(model).catch(error => ({ error }))));
      for (const [i, answer] of both.entries()) {
        if ('error' in answer) throw answer.error;
        if (!answer.ok || answer.invalidResponse) throw new Error(`${CROSS_MODELS[i]} 시청자 답이 무효다. ${answer.parseError}`);
      }
      base.perModel = Object.fromEntries(CROSS_MODELS.map((model, i) => [model, { findings: both[i].findings }]));
      v = { ok: true, findings: mergeCrossFindings(both[0].findings, both[1].findings),
        rejected: both.flatMap(x => x.rejected), strippedFields: both.flatMap(x => x.strippedFields) };
    } else v = await watch(request.model);
    if (v.invalidResponse) {
      // 항목을 냈는데 전부 버려졌다 — 무결함 통과가 아니라 무효 답으로 남긴다(CLI 종료 2 · 회귀시험은 실행 실패로 센다).
      result = { ...base, dryRun: false, watched: true, model: request.model, invalidResponse: true, error: v.parseError, findings: [], rejected: v.rejected, strippedFields: v.strippedFields, pass: false };
    } else if (!v.ok) throw new Error(`시청자 답을 읽지 못했다 — ${v.parseError}`);
    else result = { ...base, dryRun: false, watched: true, model: request.model, findings: v.findings, rejected: v.rejected, strippedFields: v.strippedFields, pass: v.findings.length === 0 };
  }
  result = maskPrivate(result);
  // GA10 — 결과를 쓰기 직전 원본이 스냅샷과 같은 바이트인지 마지막으로 본다(다르면 결과를 쓰지 않는다)
  if (sha256File(video) !== videoSha256) throw new Error(ORIGINAL_CHANGED);
  if (o.outDir) atomicWrite(path.join(o.outDir, o.dryRun ? '직시청_요청.json' : '직시청_결과.json'), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

// ── 회귀 채용 벤치마크 ──────────────────────────────────────────────────
function overlaps(f, w, pad = 0.5) {
  return f.startSec <= Number(w[1]) + pad && f.endSec >= Number(w[0]) - pad;
}

// 같은 눈이 같은 영상을 이미 본 결과 → 그대로 쓴다. 없거나 다르면 null
function 본결과(outDir, video, o) {
  let r;
  try { r = readJson(path.join(outDir, '직시청_결과.json')); } catch { return null; }
  return r.watched && !r.invalidResponse && r.model === requestModel(o) && r.videoSha256 === sha256File(video) ? r : null;
}

/**
 * 결함 · 정상 사례를 블라인드로 돌려 채용 여부를 정한다.
 * 결함 사례는 (기대 범주 · 기대 구간이 있으면 그것과 맞는) 결함을 하나라도 내면 TP, 아니면 FN.
 * 정상 사례는 결함을 하나라도 내면 FP, 아니면 TN. 답이 무효면 보수적으로 결함 사례 FN · 정상 사례 FP로 센다.
 * 시청자를 아예 못 부른 사례는 「못잼」이다 — 비율에 넣지 않고, 하나라도 있으면 채용하지 않는다(2026-12-25 — 계정이 없어 못 본
 * 열네 편이 검출률 0 · 헛짚음 0.9로 셈에 들어갔다).
 * 채용: recall >= 0.80 && fpr <= 0.15 && 결함 사례 1+ && 정상 사례 1+ && 못잼 0.
 */
export async function runRegressionBenchmark(o = {}) {
  let manifest = o.manifest;
  let baseDir = o.baseDir || process.cwd();
  if (!manifest && o.manifestPath) { manifest = readJson(o.manifestPath); baseDir = path.dirname(path.resolve(o.manifestPath)); }
  const cases = Array.isArray(manifest?.cases) ? manifest.cases : null;
  if (!cases || !cases.length) throw new Error('매니페스트에 cases가 없다');
  const ids = new Set();
  cases.forEach((c, i) => {
    if (!c || c.id == null || String(c.id) === '' || !c.video || typeof c.expectedDefect !== 'boolean') throw new Error(`매니페스트 사례 모양이 틀렸다(id · video · expectedDefect 필요): ${maskString(JSON.stringify(c?.id ?? null))}`);
    if (ids.has(String(c.id))) throw new Error(`사례 id가 겹친다: ${maskString(String(c.id))}`);
    ids.add(String(c.id));
    if (c.expectedWindow !== undefined && c.expectedWindow !== null) {
      const w = c.expectedWindow;
      if (!Array.isArray(w) || w.length !== 2 || !w.every((x) => typeof x === 'number' && Number.isFinite(x)) || w[0] < 0 || w[0] > w[1]) {
        throw new Error(`매니페스트 사례 ${i + 1}(${maskString(String(c.id))})의 expectedWindow는 [시작초, 끝초] 숫자 두 개(시작 <= 끝)여야 한다`);
      }
    }
    if (c.expectedCategory !== undefined && c.expectedCategory !== null && !CATEGORY_ALIAS.has(String(c.expectedCategory))) {
      throw new Error(`매니페스트 사례 ${i + 1}(${maskString(String(c.id))})의 expectedCategory가 모르는 범주다: ${maskString(String(c.expectedCategory))}`);
    }
  });
  const outRoot = o.outDir ? path.resolve(o.outDir) : null;
  let TP = 0, FP = 0, TN = 0, FN = 0, 못잼 = 0;
  const rows = [];
  const perCategory = Object.fromEntries(CATEGORIES.map((k) => [k, { TP: 0, FN: 0, total: 0, recall: null }]));
  for (const [i, c] of cases.entries()) {
    const video = path.isAbsolute(c.video) ? c.video : path.join(baseDir, c.video);
    let r = null;
    let error = null;
    // 사례 폴더: 순번 접두사로 고유하게(「shot A」와 「shot_A」가 서로 덮지 않게), 점 · 구분자는 지워 밖으로 못 나가게.
    const safe = String(c.id).replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60);
    const caseDir = `case_${String(i + 1).padStart(2, '0')}${safe ? `_${safe}` : ''}`;
    let outDir;
    if (outRoot) {
      outDir = path.resolve(outRoot, caseDir);
      if (path.dirname(outDir) !== outRoot) throw new Error(`사례 폴더가 결과 폴더 밖을 가리킨다: ${maskString(caseDir)}`);
    }
    try {
      r = 본결과(outDir, video, o);
      // 블라인드: 정답 칸(expectedDefect · expectedCategory · expectedWindow)은 넘기지 않는다.
      r ||= await runNativeWatch({
        video, focusOnly: false, dryRun: false, model: o.model, crossWatch: o.crossWatch,
        carbonWatchImpl: o.carbonWatchImpl, astraWatchImpl: o.astraWatchImpl, runAstra: o.runAstra,
        watchImpl: o.watchImpl, analyzeImpl: o.analyzeImpl, timeoutMs: o.timeoutMs, runAgy: o.runAgy,
        outDir,
      });
      if (r?.invalidResponse) error = `시청자 답이 무효다 — ${r.error}`;
    } catch (e) { error = maskString(e.message); }
    const findings = r?.findings || [];
    const matched = findings.filter((f) => (!c.expectedCategory || f.category === (CATEGORY_ALIAS.get(c.expectedCategory) || c.expectedCategory))
      && (!Array.isArray(c.expectedWindow) || overlaps(f, c.expectedWindow)));
    let outcome;
    if (!r) outcome = '못잼';
    else if (c.expectedDefect) outcome = !error && matched.length ? 'TP' : 'FN';
    else outcome = error || findings.length ? 'FP' : 'TN';
    if (outcome === 'TP') TP++; else if (outcome === 'FN') FN++; else if (outcome === 'FP') FP++; else if (outcome === 'TN') TN++; else 못잼++;
    if (r && c.expectedDefect && c.expectedCategory) {
      const pc = perCategory[CATEGORY_ALIAS.get(String(c.expectedCategory)) || String(c.expectedCategory)];
      if (pc) { pc.total++; if (outcome === 'TP') pc.TP++; else pc.FN++; }
    }
    rows.push({ id: c.id, ...(outRoot ? { caseDir } : {}), expectedDefect: c.expectedDefect, outcome, findingCount: findings.length, matchedCount: matched.length, ...(error ? { error } : {}) });
  }
  const totalDefect = TP + FN;
  const totalNormal = TN + FP;
  const recall = totalDefect ? TP / totalDefect : 0;
  const fpr = totalNormal ? FP / totalNormal : 0;
  const adopted = recall >= ADOPT.minRecall && fpr <= ADOPT.maxFpr && totalDefect >= 1 && totalNormal >= 1 && !못잼;
  const result = maskPrivate({
    schema: BENCH_SCHEMA, TP, FP, TN, FN, 못잼, totalDefect, totalNormal,
    recall: Math.round(recall * 10000) / 10000, fpr: Math.round(fpr * 10000) / 10000,
    thresholds: { ...ADOPT }, adopted, cases: rows,
    perCategory: Object.fromEntries(Object.entries(perCategory).map(([k, v]) => [k, { ...v, recall: v.total ? Math.round((v.TP / v.total) * 10000) / 10000 : null }])),
  });
  if (o.outDir) atomicWrite(path.join(o.outDir, '회귀시험_결과.json'), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

// ── CLI ─────────────────────────────────────────────────────────────────
const USAGE = '사용: node tools/영상직시청관문.mjs <최종.mp4> [--모델 astra | --교차] [--컷표 f] [--모션색 f] [--밖 d] [--집중만] [--드라이런] [--json]\n'
  + '      node tools/영상직시청관문.mjs --회귀시험 <매니페스트.json> [--밖 d] [--json]';

export async function main(argv = process.argv.slice(2), deps = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { console.error(`확인 불가: ${maskString(e.message)}\n${USAGE}`); return 2; }
  const out = deps.stdout || ((s) => process.stdout.write(s));
  if (o.regression) {
    const r = await runRegressionBenchmark({ ...deps, manifestPath: o.regression, outDir: o.outDir, model: o.model, crossWatch: o.crossWatch });
    if (o.json) out(`${JSON.stringify(r, null, 2)}\n`);
    else out(`${r.adopted ? '채용' : '불채용'} — recall ${r.recall} · fpr ${r.fpr} (TP ${r.TP} · FN ${r.FN} · FP ${r.FP} · TN ${r.TN}${r.못잼 ? ` · 못 잰 사례 ${r.못잼}` : ''})\n`);
    return r.adopted ? 0 : 1;
  }
  if (!o.video) { console.error(USAGE); return 2; }
  const r = await runNativeWatch({ ...o, ...deps });
  if (o.json || o.dryRun) out(`${JSON.stringify(r, null, 2)}\n`);
  else if (r.invalidResponse) out(`확인 불가 ${r.video} — ${r.error}\n`);
  else {
    out(`${r.pass ? '통과' : '결함'} ${r.video} — 결함 ${r.findings.length}건 · 버림 ${r.rejected.length}건 · 의심 구간 ${r.focusWindows.length}개\n`);
    for (const f of r.findings) out(`  ${f.severity} ${fmt(f.startSec)}–${fmt(f.endSec)}초 ${f.category}${f.cutId ? ` (${f.cutId})` : ''} — ${f.observedEvidence}\n`);
  }
  if (o.dryRun) return 0;
  if (r.invalidResponse) return 2;
  return r.pass ? 0 : 1;
}

const isMain = (() => { try { return path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url); } catch { return false; } })();
if (isMain) {
  main().then((c) => { process.exitCode = c; }).catch((e) => { console.error(`확인 불가: ${maskString(e.message)}`); process.exitCode = 2; });
}
