#!/usr/bin/env node
// Gemini SFX 설계 다리 — 영상의 시각 사건으로 0.1초 단위 SFX 큐 시트를 받고, 검증하고, ffmpeg로 얹는다.
//   node tools/sfx_네온설계.mjs 설계 --영상 최종.mp4 --밖 sfx_큐.json [--자동수집 효과음 --믹스 합본.mp4]
// 외부 npm 패키지 없이 Node 내장 모듈만 쓴다.
//
//   node tools/sfx_네온설계.mjs 프롬프트 --영상 최종.mp4 [--컷표 관문_컷표.json] [--밖 sfx_지시문.txt]
//   node tools/sfx_네온설계.mjs 검증 --큐 sfx_큐.json [--영상 최종.mp4]
//   node tools/sfx_네온설계.mjs 믹스스크립트 --큐 sfx_큐.json --매칭 매칭결과.json --영상 최종.mp4 --밖 최종_sfx.mp4 [--덕킹] [--me스템 ME.wav] [--실행]
//   node tools/sfx_네온설계.mjs 판본맞추기 --큐 sfx_큐.json --샷표 판본샷표.json --밖 판본_sfx_큐.json
//
// 흐름: 프롬프트 → (Gemini Neon이 큐 시트 JSON 작성) → 검증 → sfx_오픈버스.mjs 일괄 → 믹스스크립트 → earshot timeline으로 전후 비교

import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { carbonWatchFiles, sha256File } from './영상직시청관문.mjs';
import masking from './모션색연속성.js';
import { 일괄 } from './sfx_오픈버스.mjs';
import { writeJsonAtomic, normPathKey } from './vfx/마감레일.mjs';

export const 층들 = ['사건', '바탕', '연출'];
export const 기본사전경로 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', '마케팅', '제작양식', '소리사전_장부.json');
export const 이득범위 = { 최소: -40, 최대: 6 };
const 필수키 = ['id', 'atSec', 'durSec', 'layer', 'sceneEvent', 'query', 'earshotDesc', 'gainDb', 'fadeInSec', 'fadeOutSec'];
const 문자 = { type: 'string', minLength: 1 };
const 숫자 = { type: 'number' };
const 사건스키마 = {
  type: 'object', additionalProperties: false, required: [...필수키, 'descKo', 'descEn'],
  properties: {
    id: 문자, atSec: 숫자, durSec: 숫자, layer: { type: 'string', enum: 층들 },
    sceneEvent: 문자, descKo: 문자, descEn: 문자, query: 문자, earshotDesc: 문자,
    gainDb: 숫자, fadeInSec: 숫자, fadeOutSec: 숫자, category: 문자, shotId: 문자,
    shotRelSec: { type: 'number', minimum: 0 }, shotRelRatio: { type: 'number', minimum: 0, maximum: 1 },
  },
};
export const SFX_QUEUE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['video', 'durationSec', 'events'],
  properties: { video: 문자, durationSec: 숫자, events: { type: 'array', items: 사건스키마 } },
};

// ─────────────────────────────── 영상 정보

export function ffprobe정보읽기(json) {
  const 기본 = { durationSec: null, width: null, height: null, fps: null, hasAudio: false, 읽음: false };
  if (!json) return 기본;
  const streams = Array.isArray(json.streams) ? json.streams : [];
  const v = streams.find((s) => s.codec_type === 'video');
  const a = streams.find((s) => s.codec_type === 'audio');
  const 분수 = (s) => {
    const [n, d] = String(s || '').split('/').map(Number);
    return d ? n / d : Number.isFinite(n) ? n : null;
  };
  const dur = Number(json.format?.duration ?? v?.duration);
  const fps = 분수(v?.avg_frame_rate) || 분수(v?.r_frame_rate);
  return {
    durationSec: Number.isFinite(dur) ? Math.round(dur * 1000) / 1000 : null,
    width: v?.width ?? null,
    height: v?.height ?? null,
    fps: fps ? Math.round(fps * 1000) / 1000 : null,
    hasAudio: !!a,
    읽음: true,
  };
}

export function 영상정보(파일) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', 파일], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (r.error || r.status !== 0) return ffprobe정보읽기(null);
  try { return ffprobe정보읽기(JSON.parse(r.stdout)); } catch { return ffprobe정보읽기(null); }
}

// ─────────────────────────────── 컷표 요약

/** SYNK 컷표(틀 2의 seq · 사건 · 소리사건)나 단순 배열에서 「시각 — 이름 — 설명」 줄을 뽑는다. */
export function 컷표요약(컷표, 최대줄 = 60) {
  if (!컷표) return [];
  const 줄 = [];
  const 시각읽기 = (x) => {
    const n = Number(x);
    return Number.isFinite(n) ? n : null;
  };
  if (Array.isArray(컷표.seq)) {
    for (const s of 컷표.seq) {
      if (Array.isArray(s)) 줄.push({ 시각: 시각읽기(s[1]), 이름: String(s[0] ?? ''), 설명: [s[2], s[3]].filter(Boolean).join(' · ') });
      else if (s && typeof s === 'object') 줄.push({ 시각: 시각읽기(s.시작 ?? s.start ?? s.atSec), 이름: String(s.이름 ?? s.name ?? s.id ?? ''), 설명: String(s.설명 ?? s.desc ?? '') });
    }
  }
  const 배열들 = [컷표.사건, 컷표.소리사건, 컷표.컷, 컷표.cuts, Array.isArray(컷표) ? 컷표 : null].filter(Array.isArray);
  for (const arr of 배열들) {
    for (const s of arr) {
      if (!s || typeof s !== 'object') continue;
      const t = 시각읽기(s.시각 ?? s.시작 ?? s.atSec ?? s.start ?? s.t);
      줄.push({ 시각: t, 이름: String(s.이름 ?? s.id ?? s.name ?? s.컷 ?? ''), 설명: String(s.설명 ?? s.사건 ?? s.desc ?? s.소리 ?? s.내용 ?? '').slice(0, 160) });
    }
  }
  return 줄.filter((x) => x.이름 || x.설명).sort((a, b) => (a.시각 ?? 1e9) - (b.시각 ?? 1e9)).slice(0, 최대줄);
}

// ─────────────────────────────── 오마주 소리 악보 · 소리 사전 요약

const 둘째자리 = (x) => Math.round(Number(x) * 100) / 100;

/** 시각 하나를 읽는다(숫자 · "1.2" · { 시각 | at | t | 시작 | start }). */
function 시각값(x) {
  if (x == null) return null;
  if (typeof x === 'number' || typeof x === 'string') { const n = Number(x); return Number.isFinite(n) ? n : null; }
  if (typeof x === 'object') return 시각값(x.시각 ?? x.at ?? x.atSec ?? x.t ?? x.시작 ?? x.시작초 ?? x.start ?? null);
  return null;
}

/** 미디어 지문(tools/미디어지문.js, 스키마 v1)인가 — 파일 · 음향 · 시각(객체) · 효과음 칸으로 본다. */
function 지문v1인가(x) {
  return Boolean(x && typeof x === 'object' && ((x.음향 && typeof x.음향 === 'object') || (x.시각 && typeof x.시각 === 'object' && !Array.isArray(x.시각)) || (x.파일 && typeof x.파일 === 'object')));
}

/** 미디어 지문 v1을 소리악보 꼴로 옮긴다(길이 · 무음 · 컷 · 박자 · 소리 사건 · 첫 3초 소리). */
function 지문v1소리악보(fp) {
  const 효 = fp.효과음 && typeof fp.효과음 === 'object' ? fp.효과음 : {};
  const 악보 = {};
  if (효.분당밀도 != null) 악보.분당밀도 = 효.분당밀도;
  if (fp.파일?.길이초 != null) 악보.길이 = fp.파일.길이초;
  if (Array.isArray(fp.음향?.무음구간)) 악보.무음구간 = fp.음향.무음구간;
  if (Array.isArray(fp.시각?.컷)) 악보.컷 = fp.시각.컷;
  if (Array.isArray(fp.시각?.박자)) 악보.박자 = fp.시각.박자;
  if (Array.isArray(효.사건)) 악보.사건 = 효.사건.map((e) => (e && typeof e === 'object' ? e.시작초 ?? e.시각 ?? e.시작 : e));
  if (typeof 효.첫3초소리사건있음 === 'boolean') 악보.첫3초소리사건있음 = 효.첫3초소리사건있음;
  return 악보;
}

/** 게시/미디어지문.json 캐시({ 판, 항목: { <sha256>: { 시각, 지문 } } })면 가장 최근 항목의 지문을 꺼낸다. */
function 캐시지문꺼내기(입력) {
  if (!입력 || typeof 입력 !== 'object' || !입력.항목 || typeof 입력.항목 !== 'object' || Array.isArray(입력.항목)) return 입력;
  const 줄들 = Object.values(입력.항목).filter((r) => r && typeof r === 'object' && r.지문 && typeof r.지문 === 'object');
  if (!줄들.length) return null;
  줄들.sort((a, b) => String(b.시각 || '').localeCompare(String(a.시각 || '')));
  return 줄들[0].지문;
}

/** 구간 하나를 [시작, 끝]으로 읽는다([a, b] · { 시작, 끝 } · { start, end } · { at, dur }). */
function 구간값(x) {
  if (Array.isArray(x) && x.length >= 2) { const a = Number(x[0]); const b = Number(x[1]); return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null; }
  if (x && typeof x === 'object') {
    const a = Number(x.시작 ?? x.start ?? x.from ?? x.at ?? x.atSec);
    let b = Number(x.끝 ?? x.end ?? x.to);
    if (!Number.isFinite(b)) { const d = Number(x.길이 ?? x.dur ?? x.durSec); if (Number.isFinite(a) && Number.isFinite(d)) b = a + d; }
    return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
  }
  return null;
}

/**
 * 오마주.json(「소리악보」 칸)이나 미디어지문.json, 또는 소리악보 객체 자체를 받아 지시문에 넣을 줄을 만든다.
 * 박자 문법(소리가 들어가는 자리 · 밀도 · 쉼)만 옮기고, 원본 음원이나 목소리를 가리키는 내용은 넣지 않는다.
 */
export function 소리악보요약(입력, 최대줄 = 24) {
  if (!입력 || typeof 입력 !== 'object') return [];
  입력 = 캐시지문꺼내기(입력);
  if (!입력 || typeof 입력 !== 'object') return [];
  let s = 입력.소리악보 && typeof 입력.소리악보 === 'object' ? 입력.소리악보 : 입력;
  if (지문v1인가(s)) s = 지문v1소리악보(s);
  const 줄 = [];
  const 밀도 = Number(s.분당밀도 ?? s.효과음?.분당밀도 ?? s.밀도);
  if (Number.isFinite(밀도)) 줄.push(`원본 효과음 밀도: 분당 약 ${둘째자리(밀도)}개`);
  const 길이 = Number(s.길이 ?? s.durationSec ?? 입력.길이 ?? 입력.durationSec);
  if (Number.isFinite(길이) && 길이 > 0) 줄.push(`원본 길이: ${둘째자리(길이)}초`);
  const 무음 = (s.무음구간 ?? s.무음 ?? s.silences ?? s.쉼 ?? []);
  const 무음줄 = (Array.isArray(무음) ? 무음 : []).map(구간값).filter(Boolean).slice(0, 8);
  if (무음줄.length) 줄.push(`무음 · 쉼 구간: ${무음줄.map(([a, b]) => `${둘째자리(a)}~${둘째자리(b)}초`).join(', ')}`);
  const 첫 = s.첫3초 ?? s.첫3초소리 ?? s.first3s ?? s.훅소리;
  if (typeof 첫 === 'string' && 첫.trim()) 줄.push(`첫 3초 소리 문법: ${첫.trim().slice(0, 160)}`);
  else if (Array.isArray(첫) && 첫.length) {
    줄.push(`첫 3초 소리 자리: ${첫.slice(0, 8).map((x) => {
      const t = 시각값(x);
      const 설명 = typeof x === 'object' && x ? String(x.갈래 ?? x.종류 ?? x.설명 ?? x.label ?? '').slice(0, 40) : '';
      return t != null ? `${둘째자리(t)}초${설명 ? ` ${설명}` : ''}` : String(설명 || x).slice(0, 40);
    }).join(', ')}`);
  }
  if (typeof s.첫3초소리사건있음 === 'boolean') 줄.push(`첫 3초 소리 사건: ${s.첫3초소리사건있음 ? '있음' : '없음'}`);
  const 입력컷 = Array.isArray(입력.컷) ? 입력.컷 : null;
  const 입력박자 = Array.isArray(입력.박자) ? 입력.박자 : null;
  for (const [이름, 값] of [['컷', s.컷 ?? 입력컷], ['박자', s.박자 ?? 입력박자], ['소리 사건', s.사건 ?? s.효과음?.사건 ?? s.효과음?.시각]]) {
    const 시각들 = (Array.isArray(값) ? 값 : []).map(시각값).filter((x) => x != null).slice(0, 24);
    if (시각들.length) 줄.push(`원본 ${이름} 시각(${시각들.length}개): ${시각들.map((t) => `${둘째자리(t)}`).join(', ')}초`);
  }
  const 다룬키 = new Set(['분당밀도', '효과음', '밀도', '길이', 'durationSec', '무음구간', '무음', 'silences', '쉼', '첫3초', '첫3초소리', 'first3s', '훅소리', '컷', '박자', '사건', '첫3초소리사건있음']);
  for (const [k, v] of Object.entries(s)) {
    if (다룬키.has(k) || 줄.length >= 최대줄) continue;
    if ((typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() && v.length <= 120 && !/https?:|[\\/]/.test(v))) 줄.push(`${k}: ${typeof v === 'number' ? 둘째자리(v) : v.trim()}`);
  }
  return 줄.slice(0, 최대줄);
}

/** 소리사전_장부.json이나 갈래 배열에서 지시문에 넣을 갈래 줄을 만든다. */
export function 사전갈래요약(입력) {
  const 갈래들 = Array.isArray(입력) ? 입력 : Array.isArray(입력?.갈래목록) ? 입력.갈래목록 : [];
  return 갈래들.filter((g) => g && g.id).map((g) => ({
    id: String(g.id), 이름: String(g.이름 ?? ''), 설명: String(g.설명 ?? ''), layer: String(g.layer ?? ''),
    defaultQuery: String(g.defaultQuery ?? ''), 추천게인dB: g.추천게인dB ?? null, 항목수: Array.isArray(g.항목) ? g.항목.length : Number(g.항목수) || 0,
  }));
}

// ─────────────────────────────── 지시문

export function 지시문만들기({ 영상이름, 정보, 컷줄 = [], 편이름 = '', 소리악보 = null, 사전갈래 = null }) {
  const L = 정보?.durationSec;
  const 메타 = [
    `파일: ${영상이름}`,
    `길이: ${L != null ? `${L}초` : '알 수 없음(영상에서 직접 확인)'}`,
    `해상도: ${정보?.width && 정보?.height ? `${정보.width}x${정보.height}` : '알 수 없음'}`,
    `fps: ${정보?.fps ?? '알 수 없음'}`,
    `원래 오디오 트랙: ${정보?.읽음 ? (정보.hasAudio ? '있음(내레이션·대사·BGM이 있을 수 있음)' : '없음') : '알 수 없음'}`,
  ];
  const 컷 = 컷줄.length
    ? 컷줄.map((c) => `- ${c.시각 != null ? `${c.시각.toFixed(2)}초` : '시각 미상'}  ${c.이름}${c.설명 ? ` — ${c.설명}` : ''}`).join('\n')
    : '(컷표 없음 — 화면에서 직접 컷 경계와 사건을 찾으세요)';
  const 예시 = {
    video: 영상이름,
    durationSec: L ?? 0,
    events: [
      { id: 'e01', atSec: 1.2, durSec: 0.6, layer: '사건', sceneEvent: '컵이 탁자에 놓인다', descKo: '도자기 컵이 나무 탁자에 짧게 닿는 소리', descEn: 'ceramic cup placed on wooden table', query: 'cup table', earshotDesc: 'short dry ceramic clink on a wooden table, close', gainDb: -12, fadeInSec: 0, fadeOutSec: 0.1 },
      { id: 'b01', atSec: 0, durSec: Math.min(8, L || 8), layer: '바탕', sceneEvent: '조용한 사무실 공기', descKo: '멀리 냉난방기와 낮은 실내 웅성임', descEn: 'quiet office room tone', query: 'office room tone', earshotDesc: 'soft quiet indoor room tone with distant air conditioning hum', gainDb: -30, fadeInSec: 0.5, fadeOutSec: 0.8 },
    ],
  };
  const 악보줄 = 소리악보요약(소리악보);
  const 악보절 = 악보줄.length
    ? `
## 참고 원본 소리 악보(박자 문법만 참고, 원본 음원 복사 금지)
${악보줄.map((x) => `- ${x}`).join('\n')}

이 악보는 원본 영상에서 소리가 「어디에, 얼마나 자주, 어디서 쉬는지」만 적은 것이다. 원본의 음원 · 멜로디 · 목소리 · 특정 효과음을 찾거나 흉내 내지 말고, 밀도와 쉼의 리듬만 우리 영상의 컷 경계에 맞춰 옮긴다. 원본 시각을 그대로 베끼지 말고 우리 화면의 사건 시각을 기준으로 잡는다.
`
    : '';
  const 갈래줄 = 사전갈래요약(사전갈래);
  const 사전절 = 갈래줄.length
    ? `
## SYNK 검증 CC0 소리 사전 우선 갈래
${갈래줄.map((g) => `- ${g.id}${g.이름 ? `(${g.이름})` : ''}${g.설명 ? `: ${g.설명}` : ''} — 층 ${g.layer || '자유'}, 기본 query "${g.defaultQuery}"${g.추천게인dB != null ? `, 추천 gainDb ${g.추천게인dB}` : ''}${g.항목수 ? `, 검증 항목 ${g.항목수}개` : ''}`).join('\n')}

사건이 위 갈래 중 하나에 들어가면 그 event에 "category": "<갈래 id>"를 적고 query는 그 갈래의 기본 query를 그대로 쓴다. 이 갈래의 소리는 SYNK가 CC0로 검증해 둔 것이라 먼저 고른다. 어느 갈래에도 맞지 않는 사건만 category 없이 새 query를 짓는다.
`
    : '';
  return `너는 SYNK 영상의 효과음(SFX) 디자이너다. 첨부한 영상을 처음부터 끝까지 프레임 단위로 보고, 화면에서 일어나는 시각 사건에 맞는 SFX 큐 시트를 만든다.
${편이름 ? `\n편: ${편이름}\n` : ''}
## 영상 정보
${메타.join('\n')}

## 컷 시각표
${컷}
${악보절}${사전절}
## SYNK 효과음 규칙
1. 시각은 0.1초 단위로 적는다(소수 첫째 자리). 사건 효과음의 어택은 해당 프레임에서 ±0.05초 안에 들어오게 atSec을 잡는다.
2. 층(layer)은 셋 중 하나만 쓴다.
   - 사건: 화면에서 보이는 짧은 동작(닫힘, 두드림, 놓기, 발걸음, 클릭). 0.1~2초.
   - 바탕: 장소의 공기와 앰비언스(실내 공기, 거리, 빗소리). 길게 깔고 페이드를 넉넉히 준다.
   - 연출: 전환, 강조, 등장(우쉬, 라이저, 히트, 반짝임). 과하지 않게 컷 경계에만.
3. BGM은 넣지 않는다. 음악은 따로 섞으니 큐 시트는 효과음만 다룬다.
4. 말머리에 강한 효과음을 겹치지 않는다. 내레이션·대사가 시작되는 순간과 그 뒤 0.3초에는 사건·연출의 큰 소리를 두지 말고, 꼭 필요하면 gainDb를 -18dB 아래로 낮춘다.
5. 같은 시각에 사건 층 소리가 셋 넘게 겹치지 않게 한다. 바탕은 한 번에 하나만 깐다.
6. query는 Openverse 효과음 검색에 바로 넣을 2~4단어 영문 키워드다(예: "door slam", "keyboard typing", "whoosh transition"). 고유명사·브랜드·형용사 나열은 피한다.
7. earshotDesc는 EarShot 청음 선별용 영문 한 문장이다. 재질, 거리, 길이, 밝기 같은 질감을 묘사한다(예: "short muffled wooden door slam in a small room, close").
8. gainDb는 -40~+6 사이다. 보통 사건 -18~-8, 바탕 -34~-24, 연출 -20~-10을 기준으로 잡는다.
9. fadeInSec · fadeOutSec은 0 이상이고 둘을 더해 durSec을 넘지 않게 한다.
10. atSec은 0 이상, 영상 길이${L != null ? `(${L}초)` : ''} 미만이고 atSec+durSec이 영상 길이를 넘지 않게 한다.
11. 소리가 날 이유가 없는 장면에는 억지로 넣지 않는다. 사건마다 sceneEvent에 화면 근거를 한국어로 적는다.

## 답 형식
설명 없이 아래 꼴의 JSON 하나만 낸다. events는 atSec 순서로 정렬하고, id는 겹치지 않게 짓는다(사건 e01…, 바탕 b01…, 연출 f01…).
필수 키: ${필수키.join(', ')} (descKo · descEn은 사람이 읽는 한/영 묘사로 함께 적는다)${갈래줄.length ? '\n선택 키: category(소리 사전 갈래 id), shotId · shotRelSec(그 샷 시작 뒤 몇 초) — 나라 판본에서 샷 길이가 바뀌어도 효과음이 따라 옮겨진다' : ''}

\`\`\`json
${JSON.stringify(예시, null, 2)}
\`\`\`
`;
}

// ─────────────────────────────── 검증

const 수 = (x) => typeof x === 'number' && Number.isFinite(x);

export function 큐검증(큐, { 영상길이 } = {}) {
  const 오류 = [];
  const 경고 = [];
  const events = Array.isArray(큐) ? 큐 : 큐?.events;
  if (!Array.isArray(events)) return { 통과: false, 오류: ['events 배열이 없습니다.'], 경고, 통계: { 총: 0 } };
  const L = 수(영상길이) && 영상길이 > 0 ? 영상길이 : 수(큐?.durationSec) && 큐.durationSec > 0 ? 큐.durationSec : null;
  if (L == null) 경고.push('영상 길이를 몰라 시각 초과 검사를 건너뜁니다(--영상을 주거나 durationSec을 적으세요).');
  const 본id = new Set();
  const 층별 = Object.fromEntries(층들.map((x) => [x, 0]));
  events.forEach((e, i) => {
    const 이름 = `#${i + 1}${e?.id ? `(${e.id})` : ''}`;
    if (!e || typeof e !== 'object') { 오류.push(`${이름}: 항목이 객체가 아닙니다.`); return; }
    for (const k of 필수키) if (!(k in e) || e[k] === null || e[k] === undefined) 오류.push(`${이름}: 필수 키 ${k}가 없습니다.`);
    if (e.id != null) {
      if (본id.has(String(e.id))) 오류.push(`${이름}: id가 겹칩니다.`);
      본id.add(String(e.id));
    }
    for (const k of ['atSec', 'durSec', 'gainDb', 'fadeInSec', 'fadeOutSec']) if (k in e && e[k] != null && !수(e[k])) 오류.push(`${이름}: ${k}는 숫자여야 합니다(${JSON.stringify(e[k])}).`);
    if ('layer' in e && e.layer != null) {
      if (!층들.includes(e.layer)) 오류.push(`${이름}: layer는 ${층들.join('/')} 중 하나여야 합니다(${JSON.stringify(e.layer)}).`);
      else 층별[e.layer]++;
    }
    for (const k of ['query', 'earshotDesc', 'sceneEvent']) if (k in e && e[k] != null && !String(e[k]).trim()) 오류.push(`${이름}: ${k}가 비었습니다.`);
    if (수(e.query?.length) && /[가-힣]/.test(e.query)) 경고.push(`${이름}: query에 한글이 있습니다. Openverse는 영문 키워드가 잘 찾습니다.`);
    if (수(e.atSec)) {
      if (e.atSec < 0) 오류.push(`${이름}: atSec이 음수입니다(${e.atSec}).`);
      if (L != null && e.atSec >= L) 오류.push(`${이름}: atSec ${e.atSec}초가 영상 길이 ${L}초를 넘습니다.`);
      if (Math.abs(e.atSec * 10 - Math.round(e.atSec * 10)) > 1e-6) 경고.push(`${이름}: atSec ${e.atSec}이 0.1초 단위가 아닙니다.`);
    }
    if (수(e.durSec)) {
      if (e.durSec <= 0) 오류.push(`${이름}: durSec은 0보다 커야 합니다(${e.durSec}).`);
      if (L != null && 수(e.atSec) && e.atSec < L && e.atSec + e.durSec > L + 1e-6) 경고.push(`${이름}: 끝(${(e.atSec + e.durSec).toFixed(2)}초)이 영상 길이를 넘어 믹스에서 잘립니다.`);
    }
    if (수(e.gainDb) && (e.gainDb < 이득범위.최소 || e.gainDb > 이득범위.최대)) 오류.push(`${이름}: gainDb ${e.gainDb}dB가 ${이득범위.최소}~+${이득범위.최대}dB 밖입니다.`);
    for (const k of ['fadeInSec', 'fadeOutSec']) if (수(e[k]) && e[k] < 0) 오류.push(`${이름}: ${k}가 음수입니다.`);
    if (수(e.fadeInSec) && 수(e.fadeOutSec) && 수(e.durSec) && e.durSec > 0 && e.fadeInSec + e.fadeOutSec > e.durSec + 1e-6) 경고.push(`${이름}: 페이드 합(${e.fadeInSec + e.fadeOutSec}초)이 durSec(${e.durSec}초)보다 깁니다.`);
  });
  // 사건 층이 같은 순간 셋 넘게 겹치는지
  const 사건 = events.filter((e) => e?.layer === '사건' && 수(e.atSec) && 수(e.durSec));
  for (const a of 사건) {
    const 겹 = 사건.filter((b) => b.atSec <= a.atSec + 1e-9 && b.atSec + b.durSec > a.atSec + 1e-9).length;
    if (겹 > 3) { 경고.push(`${a.atSec}초에 사건 층이 ${겹}개 겹칩니다.`); break; }
  }
  return { 통과: 오류.length === 0, 오류, 경고, 통계: { 총: events.length, 층별, 영상길이: L } };
}

// ─────────────────────────────── 믹스

const 초 = (x) => {
  const v = Math.max(0, Math.round(Number(x) * 1000) / 1000);
  return String(v);
};

/** 매칭결과.json에서 id → 파일 절대경로 맵을 만든다. */
export function 매칭맵(매칭, 매칭파일 = '') {
  const 바탕 = 매칭?.폴더 || (매칭파일 ? path.dirname(path.resolve(매칭파일)) : process.cwd());
  const 줄들 = Array.isArray(매칭) ? 매칭 : 매칭?.matches ?? [];
  const 맵 = new Map();
  for (const m of 줄들) {
    if (!m?.id || !(m.파일절대경로 || m.file)) continue;
    const p = m.파일절대경로 && fs.existsSync(m.파일절대경로) ? m.파일절대경로 : path.resolve(바탕, m.file);
    맵.set(String(m.id), p);
  }
  return 맵;
}

/**
 * ffmpeg 9.0.2 안전 믹스 계획.
 * - 늦춤은 adelay 대신 anullsrc + concat (adelay가 앞을 무음으로 채우지 않는 함정)
 * - 모든 갈래는 apad=whole_dur=L,atrim=0:L 로 길이를 못 박는다(끝없는 apad 멈춤 함정)
 * - amix=normalize=0:dropout_transition=0 로 음량이 갈래 수에 따라 줄지 않게 한다
 */
/** 영상 길이 안의 큐 중 파일이 매칭된 것과 빠진 것. */
function 쓸효과음(큐, 파일맵, L) {
  const events = (Array.isArray(큐) ? 큐 : 큐?.events ?? []).filter((e) => e && 수(e.atSec) && e.atSec >= 0 && e.atSec < L);
  const 쓴것 = [];
  const 빠진것 = [];
  for (const e of events) {
    const f = 파일맵 instanceof Map ? 파일맵.get(String(e.id)) : 파일맵?.[e.id];
    if (f) 쓴것.push({ e, f }); else 빠진것.push(String(e.id));
  }
  if (!쓴것.length) throw new Error('매칭된 효과음 파일이 하나도 없습니다.');
  return { 쓴것, 빠진것 };
}

/** 효과음 갈래마다 자르기 · 페이드 · 음량 · 늦춤 · 길이 고정을 건다. 입력 번호는 시작번호부터. 끝 라벨은 [d0]… */
function 효과음갈래그래프(쓴것, L, 시작번호, 파일길이 = {}) {
  const 그래프 = [];
  const 라벨 = [];
  쓴것.forEach(({ e, f }, i) => {
    const 입력 = i + 시작번호;
    const 남은 = L - e.atSec;
    let d = Math.min(수(e.durSec) && e.durSec > 0 ? e.durSec : 남은, 남은);
    const 실길이 = 파일길이[f] ?? 파일길이[e.id];
    if (수(실길이) && 실길이 > 0) d = Math.min(d, 실길이);
    const fi = Math.min(Math.max(0, Number(e.fadeInSec) || 0), d / 2);
    const fo = Math.min(Math.max(0, Number(e.fadeOutSec) || 0), d / 2);
    const g = Math.max(이득범위.최소, Math.min(이득범위.최대, Number(e.gainDb) || 0));
    const 체인 = [
      'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo',
      `atrim=0:${초(d)}`,
      'asetpts=PTS-STARTPTS',
    ];
    if (fi > 0) 체인.push(`afade=t=in:st=0:d=${초(fi)}`);
    if (fo > 0) 체인.push(`afade=t=out:st=${초(d - fo)}:d=${초(fo)}`);
    체인.push(`volume=${g}dB`);
    그래프.push(`[${입력}:a]${체인.join(',')}[s${i}]`);
    const 길이고정 = `apad=whole_dur=${초(L)},atrim=0:${초(L)},asetpts=PTS-STARTPTS[d${i}]`;
    if (e.atSec >= 0.001) {
      그래프.push(`anullsrc=r=48000:cl=stereo,atrim=0:${초(e.atSec)},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[z${i}]`);
      그래프.push(`[z${i}][s${i}]concat=n=2:v=0:a=1,${길이고정}`);
    } else {
      그래프.push(`[s${i}]${길이고정}`);
    }
    라벨.push(`[d${i}]`);
  });
  return { 그래프, 라벨 };
}

/** 덕킹 깊이(dB)를 sidechaincompress의 mix 값으로 바꾼다. 압축이 끝까지 걸려도 -dB 아래로는 내려가지 않는다. */
export function 덕킹mix(dB) {
  const d = Math.max(1, Math.min(24, Number(dB) || 7));
  return Math.round((1 - 10 ** (-d / 20)) * 10000) / 10000;
}

/** 원래 소리(말)를 열쇠로 효과음 버스만 눌러 주는 sidechaincompress 필터 한 줄. */
export function 덕킹필터(dB = 7) {
  return `sidechaincompress=threshold=0.02:ratio=20:attack=15:release=300:knee=2:makeup=1:mix=${덕킹mix(dB)}`;
}

/**
 * - 덕킹: 원래 소리가 있을 때 말이 나오는 동안 효과음 버스만 덕킹dB(기본 7)만큼 부드럽게 낮춘다.
 *   sfx_only.wav는 덕킹 전 소리 그대로 남긴다(음악층 6dB 관문과 겹치지 않게 효과음만 눌림).
 */
export function 믹스계획({ 큐, 파일맵, 영상, 밖, 영상길이, 원음있음 = true, 파일길이 = {}, sfx파일, 덕킹 = false, 덕킹dB = 7 }) {
  const L = Number(영상길이);
  if (!(L > 0)) throw new Error('영상 길이를 알아야 믹스를 짤 수 있습니다.');
  const { 쓴것, 빠진것 } = 쓸효과음(큐, 파일맵, L);
  const { 그래프, 라벨 } = 효과음갈래그래프(쓴것, L, 1, 파일길이);
  그래프.push(`${라벨.join('')}amix=inputs=${라벨.length}:normalize=0:dropout_transition=0,apad=whole_dur=${초(L)},atrim=0:${초(L)},asplit=2[sfxw][sfxm]`);
  const 덕킹함 = !!덕킹 && 원음있음;
  if (덕킹함) {
    그래프.push(`[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${초(L)},atrim=0:${초(L)},asplit=2[va][vsc]`);
    그래프.push(`[sfxm][vsc]${덕킹필터(덕킹dB)},atrim=0:${초(L)}[sfxd]`);
    그래프.push(`[va][sfxd]amix=inputs=2:normalize=0:dropout_transition=0,atrim=0:${초(L)},alimiter=limit=0.97[mix]`);
  } else if (원음있음) {
    그래프.push(`[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${초(L)},atrim=0:${초(L)}[va]`);
    그래프.push(`[va][sfxm]amix=inputs=2:normalize=0:dropout_transition=0,atrim=0:${초(L)},alimiter=limit=0.97[mix]`);
  } else {
    그래프.push(`[sfxm]alimiter=limit=0.97[mix]`);
  }
  const filterGraph = 그래프.join(';\n');
  const sfxOnly = sfx파일 || path.join(path.dirname(밖 || '.'), 'sfx_only.wav');
  const 입력args = ['-i', 영상, ...쓴것.flatMap(({ f }) => ['-i', f])];
  const 출력args = [
    '-map', '[sfxw]', '-c:a', 'pcm_s16le', '-ar', '48000', '-t', 초(L), sfxOnly,
    '-map', '0:v:0', '-map', '[mix]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', 초(L), '-movflags', '+faststart', 밖,
  ];
  return {
    영상길이: L,
    쓴것: 쓴것.map(({ e, f }) => ({ id: e.id, atSec: e.atSec, layer: e.layer, 파일: f })),
    빠진것,
    filterGraph,
    sfxOnly,
    덕킹: 덕킹함 ? { dB: Math.max(1, Math.min(24, Number(덕킹dB) || 7)), mix: 덕킹mix(덕킹dB) } : null,
    // 그래프를 인자로 바로 넣는 꼴(보여주기용)과 파일로 넣는 꼴(실행용, Windows 명령줄 길이 한도 회피)
    args: ['-nostdin', '-hide_banner', '-y', ...입력args, '-filter_complex', filterGraph.replace(/\n/g, ''), ...출력args],
    args파일용: (그래프파일) => ['-nostdin', '-hide_banner', '-y', ...입력args, '-/filter_complex', 그래프파일, ...출력args],
  };
}

/**
 * M&E 스템 — 성우 목소리 없이 효과음(+선택 BGM)만 48kHz 스테레오 WAV로 뽑는 ffmpeg 인자.
 * 영상은 입력에 넣지 않는다(원래 소리의 말이 새어 들어가지 않게). 나라 판본은 이 스템 위에 그 나라 말만 얹는다.
 */
export function me스템인자만들기({ 큐, 파일맵, 영상길이, 파일길이 = {}, me스템경로, bgm, bgmGainDb = 0 }) {
  const L = Number(영상길이);
  if (!(L > 0)) throw new Error('영상 길이를 알아야 M&E 스템을 짤 수 있습니다.');
  if (!me스템경로) throw new Error('M&E 스템 파일 경로가 필요합니다.');
  const { 쓴것, 빠진것 } = 쓸효과음(큐, 파일맵, L);
  const { 그래프, 라벨 } = 효과음갈래그래프(쓴것, L, 0, 파일길이);
  const 버스 = `${라벨.join('')}amix=inputs=${라벨.length}:normalize=0:dropout_transition=0,apad=whole_dur=${초(L)},atrim=0:${초(L)}`;
  if (bgm) {
    const g = Math.max(이득범위.최소, Math.min(이득범위.최대, Number(bgmGainDb) || 0));
    그래프.push(`${버스}[sfxbus]`);
    그래프.push(`[${쓴것.length}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${g}dB,apad=whole_dur=${초(L)},atrim=0:${초(L)},asetpts=PTS-STARTPTS[bgm]`);
    그래프.push(`[sfxbus][bgm]amix=inputs=2:normalize=0:dropout_transition=0,atrim=0:${초(L)},alimiter=limit=0.97[me]`);
  } else {
    그래프.push(`${버스},alimiter=limit=0.97[me]`);
  }
  const filterGraph = 그래프.join(';\n');
  const 입력args = [...쓴것.flatMap(({ f }) => ['-i', f]), ...(bgm ? ['-i', bgm] : [])];
  const 출력args = ['-map', '[me]', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', '-t', 초(L), me스템경로];
  return {
    영상길이: L,
    쓴것: 쓴것.map(({ e, f }) => ({ id: e.id, atSec: e.atSec, layer: e.layer, 파일: f })),
    빠진것,
    bgm: bgm || null,
    filterGraph,
    밖: me스템경로,
    args: ['-nostdin', '-hide_banner', '-y', ...입력args, '-filter_complex', filterGraph.replace(/\n/g, ''), ...출력args],
    args파일용: (그래프파일) => ['-nostdin', '-hide_banner', '-y', ...입력args, '-/filter_complex', 그래프파일, ...출력args],
  };
}

// ─────────────────────────────── 나라 판본 샷 상대 큐

/** 샷표를 [{ shotId, startSec, durSec }]로 맞춘다. 배열 · { shots } · { 샷 } 꼴과 끝(endSec) 표기를 받는다. */
export function 샷목록읽기(입력) {
  const 줄 = Array.isArray(입력) ? 입력 : 입력?.shots ?? 입력?.샷 ?? 입력?.샷목록 ?? [];
  return 줄.map((s) => {
    const shotId = s?.shotId ?? s?.id ?? s?.샷;
    const startSec = Number(s?.startSec ?? s?.시작 ?? s?.start);
    let durSec = Number(s?.durSec ?? s?.길이 ?? s?.dur);
    if (!Number.isFinite(durSec)) durSec = Number(s?.endSec ?? s?.끝 ?? s?.end) - startSec;
    return { shotId: shotId == null ? null : String(shotId), startSec, durSec };
  }).filter((s) => s.shotId && Number.isFinite(s.startSec) && s.startSec >= 0 && Number.isFinite(s.durSec) && s.durSec > 0)
    .sort((a, b) => a.startSec - b.startSec);
}

const 셋째자리 = (x) => Math.round(x * 1000) / 1000;
// 셋째 자리 내림 — 부동소수 오차(0.3 → 0.29999…)로 한 칸 덜 내려가지 않게 아주 작은 여유를 더한다
const 셋째자리내림 = (x) => Math.floor(x * 1000 + 1e-6) / 1000;

/**
 * 원본 큐의 효과음을 나라 판본의 샷 길이에 맞춰 다시 놓는다.
 * - event.shotId + shotRelRatio(0~1, 샷 안 상대 위치)가 있으면 그 비율로, shotRelSec이 있으면 샷 시작 뒤 그 초로 놓는다.
 * - shotId가 없어도 원본 샷표(옵션 원본샷목록 또는 원본큐.shots)가 있으면 atSec이 든 샷을 찾아 상대 초로 옮긴다.
 * - 새 atSec은 샷 안에 들고, durSec은 샷 끝과 영상 끝을 넘지 않게 줄인다(바탕 층은 영상 끝까지만 본다).
 * - 판본에 없는 샷의 효과음은 빼고 판본맞춤.빠진것에 남긴다. 샷 정보가 전혀 없는 효과음은 그대로 둔다.
 */
export function 판본큐맞추기(원본큐, 판본샷목록, { 영상길이, 원본샷목록 } = {}) {
  const 새샷 = 샷목록읽기(판본샷목록);
  if (!새샷.length) throw new Error('판본 샷표가 비었습니다([{ shotId, startSec, durSec }]).');
  const 새맵 = new Map(새샷.map((s) => [s.shotId, s]));
  const 옛샷 = 샷목록읽기(원본샷목록 ?? (Array.isArray(원본큐) ? [] : 원본큐?.shots ?? 원본큐?.샷 ?? []));
  const 옛맵 = new Map(옛샷.map((s) => [s.shotId, s]));
  const L = Number(영상길이) > 0 ? Number(영상길이) : Math.max(...새샷.map((s) => s.startSec + s.durSec));
  const 여유 = 0.05; // 샷 끝에 딱 붙지 않게 남기는 최소 길이
  const 보고 = { 옮김: [], 그대로: [], 빠진것: [] };
  const events = [];
  for (const e of Array.isArray(원본큐) ? 원본큐 : 원본큐?.events ?? []) {
    if (!e || typeof e !== 'object') continue;
    let shotId = e.shotId != null ? String(e.shotId) : null;
    let relSec = 수(e.shotRelSec) ? e.shotRelSec : null;
    const ratio = 수(e.shotRelRatio) ? Math.max(0, Math.min(1, e.shotRelRatio)) : null;
    // 바탕 층은 영상 전체에 깔리는 소리다 — 샷 id가 없으면 첫 샷에 묶지 않고 자리를 그대로 두되 판본 영상 길이에만 맞춘다(12-07 교차 검수 P2).
    // 샷 id가 붙어 있어도 그 샷이 판본에 없으면 바탕 소리를 버리지 않고 같은 방식으로 영상 길이 L 안에서만 맞춘다(12-07 R2 P2)
    if (e.layer === '바탕' && (shotId == null || !새맵.has(shotId))) {
      if (수(e.atSec) && e.atSec >= L) { 보고.빠진것.push({ id: String(e.id), shotId, 까닭: '판본 영상 길이 밖' }); continue; }
      const 새것 = { ...e };
      if (shotId != null) { delete 새것.shotId; delete 새것.shotRelSec; delete 새것.shotRelRatio; }
      if (수(e.atSec)) {
        const 남은 = 셋째자리내림(L - e.atSec);
        if (!(남은 > 0)) { 보고.빠진것.push({ id: String(e.id), shotId, 까닭: '판본 영상 길이 밖' }); continue; }
        if (!(수(e.durSec) && e.durSec > 0) || e.durSec > 남은) 새것.durSec = 남은;
        const fi = Math.max(0, Number(e.fadeInSec) || 0);
        const fo = Math.max(0, Number(e.fadeOutSec) || 0);
        if (fi + fo > 새것.durSec + 1e-9) {
          const 비 = 새것.durSec / (fi + fo);
          if ('fadeInSec' in e) 새것.fadeInSec = 셋째자리(fi * 비);
          if ('fadeOutSec' in e) 새것.fadeOutSec = 셋째자리(fo * 비);
        }
      }
      events.push(새것);
      보고.그대로.push(String(e.id));
      continue;
    }
    if (shotId == null && 옛샷.length && 수(e.atSec)) {
      const s = 옛샷.find((x) => e.atSec >= x.startSec - 1e-9 && e.atSec < x.startSec + x.durSec - 1e-9);
      if (s) { shotId = s.shotId; relSec = 셋째자리(e.atSec - s.startSec); }
    }
    if (shotId == null) { events.push({ ...e }); 보고.그대로.push(String(e.id)); continue; }
    const s = 새맵.get(shotId);
    if (!s) { 보고.빠진것.push({ id: String(e.id), shotId, 까닭: '판본에 이 샷이 없음' }); continue; }
    let rel;
    if (ratio != null) rel = ratio * s.durSec;
    else if (relSec != null) rel = Math.max(0, relSec);
    else if (옛맵.has(shotId) && 수(e.atSec)) rel = Math.max(0, e.atSec - 옛맵.get(shotId).startSec);
    else rel = 0;
    rel = Math.min(rel, Math.max(0, s.durSec - 여유));
    const atSec = 셋째자리(s.startSec + rel);
    if (atSec >= L) { 보고.빠진것.push({ id: String(e.id), shotId, 까닭: '판본 영상 길이 밖' }); continue; }
    const 끝한계 = e.layer === '바탕' ? L : Math.min(s.startSec + s.durSec, L);
    // 샷 끝을 넘겨 다음 샷까지 늘이지 않는다 — 남은 자리가 없으면 뺀다(12-07 교차 검수 P2).
    // 길이는 반올림이 아니라 내림한다 — 1/24초(0.041667) 샷이 0.042초로 올라가 샷 끝을 넘지 않게(12-07 R2 P2)
    const 남은 = 끝한계 - atSec;
    const durSec = 남은 > 0 ? 셋째자리내림(Math.min(수(e.durSec) && e.durSec > 0 ? e.durSec : 남은, 남은)) : 0;
    if (!(durSec > 0)) { 보고.빠진것.push({ id: String(e.id), shotId, 까닭: '샷 끝에 남은 자리가 없음' }); continue; }
    const 새것 = { ...e, atSec, durSec, shotId };
    if (relSec != null && !수(e.shotRelSec) && ratio == null) 새것.shotRelSec = relSec;
    const fi = Math.max(0, Number(e.fadeInSec) || 0);
    const fo = Math.max(0, Number(e.fadeOutSec) || 0);
    if (fi + fo > durSec + 1e-9) {
      const 비 = durSec / (fi + fo);
      if ('fadeInSec' in e) 새것.fadeInSec = 셋째자리(fi * 비);
      if ('fadeOutSec' in e) 새것.fadeOutSec = 셋째자리(fo * 비);
    }
    events.push(새것);
    보고.옮김.push({ id: String(e.id), shotId, 전: e.atSec ?? null, 후: atSec });
  }
  events.sort((a, b) => (수(a.atSec) ? a.atSec : 1e9) - (수(b.atSec) ? b.atSec : 1e9));
  const 바탕 = Array.isArray(원본큐) ? {} : 원본큐 ?? {};
  return { ...바탕, durationSec: 셋째자리(L), shots: 새샷, events, 판본맞춤: { 옮김: 보고.옮김.length, 그대로: 보고.그대로, 빠진것: 보고.빠진것, 자세히: 보고.옮김 } };
}

function 셸인용(a) {
  const s = String(a);
  return /^[\w\-.:/\\=+,[\]@가-힣]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`;
}

// ─────────────────────────────── CLI

function 인자읽기(argv) {
  const 위치 = [];
  const 옵션 = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) 옵션[k] = v;
      else if (argv[i + 1] === '설계' && ['json', 'earshot', '덕킹', '사전'].includes(k)) 옵션[k] = true;
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) 옵션[k] = argv[++i];
      else 옵션[k] = true;
    } else if (a === '-h') 옵션.help = true;
    else 위치.push(a);
  }
  return { 위치, 옵션 };
}

const 도움말 = `Gemini SFX 설계 다리 (큐 시트 자동 설계, 검증, ffmpeg 믹스)

쓰는 법
  node tools/sfx_네온설계.mjs 설계 --영상 <파일.mp4> --밖 <sfx_큐.json> [--모델 carbon|neon] [--제한초 180]
        [--컷표 <컷표.json>] [--소리악보 <오마주.json|미디어지문.json>] [--사전 [<소리사전_장부.json>]]
        [--자동수집 <수집폴더> [--earshot] [--믹스 <합본.mp4> [--덕킹] [--덕킹dB 7]]] [--json]
  node tools/sfx_네온설계.mjs 프롬프트 --영상 <파일.mp4> [--컷표 <컷표.json>] [--소리악보 <오마주.json|미디어지문.json>] [--사전 [<소리사전_장부.json>]] [--밖 <프롬프트.txt>]
  node tools/sfx_네온설계.mjs 검증 --큐 <큐시트.json> [--영상 <파일.mp4>] [--json]
  node tools/sfx_네온설계.mjs 믹스스크립트 --큐 <큐시트.json> --매칭 <매칭결과.json> --영상 <입력.mp4> --밖 <출력.mp4>
        [--덕킹] [--덕킹dB 7] [--me스템 <M&E.wav>] [--bgm <음악.wav> --bgmdB -18] [--실행]
  node tools/sfx_네온설계.mjs 판본맞추기 --큐 <원본큐.json> --샷표 <판본샷표.json> --밖 <판본큐.json> [--원본샷표 <원본샷표.json>] [--영상길이 초]

옵션
  --소리악보  오마주 원본의 소리 악보(무음 구간 · 분당 밀도 · 첫 3초 · 컷/박자)를 박자 문법으로만 지시문에 넣는다(원본 음원 복사 금지).
  --사전      SYNK CC0 소리 사전 갈래를 지시문에 넣어 그 갈래부터 고르게 한다(값을 안 주면 docs/마케팅/제작양식/소리사전_장부.json).
  --덕킹      원래 소리(말)가 나올 때 효과음 버스만 덕킹dB(기본 7, --덕킹dB만 줘도 켜짐)만큼 sidechaincompress로 낮춘다.
  --me스템    성우 목소리 없이 효과음(+--bgm)만 담은 48kHz 스테레오 WAV를 따로 뽑는다(20개국 나라 판본의 M&E).
  판본맞추기  큐의 shotId + shotRelSec/shotRelRatio로 나라 판본 샷 길이에 맞춰 atSec · durSec을 다시 놓는다.
             판본샷표는 [{ shotId, startSec, durSec }] 꼴이다.

흐름
  1. 프롬프트로 지시문을 만들고, 영상과 함께 Gemini Neon(Antigravity 직접 열람 또는 아르곤웹.js MP4 첨부)에 넘긴다.
  2. 돌려받은 JSON을 큐시트로 저장하고 검증한다(오류가 0이어야 다음으로).
  3. node tools/sfx_오픈버스.mjs 일괄 --큐 <큐시트.json> --밖 <폴더> --earshot
  4. 믹스스크립트로 ffmpeg 명령을 보고, --실행으로 sfx_only.wav와 합본을 만든다.
  5. earshot timeline <출력.mp4> --cues <큐시트 시각> 으로 믹스 전후를 견준다.

큐 시트 항목
  { id, atSec, durSec, layer(사건|바탕|연출), sceneEvent, query, earshotDesc, gainDb(-40~+6), fadeInSec, fadeOutSec }
  선택: category(소리 사전 갈래 id), shotId, shotRelSec 또는 shotRelRatio(0~1)

종료 코드  0 정상 · 1 검증 오류 또는 실행 실패 · 2 인자 잘못
`;

function json읽기(p, 이름) {
  if (!p || p === true) throw Object.assign(new Error(`--${이름} <파일>이 필요합니다.`), { 코드: 2 });
  if (!fs.existsSync(p)) throw Object.assign(new Error(`${이름} 파일이 없습니다: ${p}`), { 코드: 2 });
  const 글 = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  // Gemini가 ```json 울타리째 돌려준 경우도 받아 준다
  const m = 글.match(/```(?:json)?\s*([\s\S]*?)```/);
  try { return JSON.parse(m ? m[1] : 글); } catch (e) { throw Object.assign(new Error(`${이름} JSON을 읽지 못했습니다: ${e.message}`), { 코드: 1 }); }
}

// 모델 답은 전체가 JSON 하나여야 한다. 실패 설명 속 예시 JSON은 큐로 쓰지 않는다.
function json파싱(raw) {
  if (typeof raw !== 'string') throw new Error('설계 응답은 JSON 문자열이어야 합니다.');
  const text = raw.trim();
  const fence = text.match(/^```json\s*([\s\S]*?)\s*```$/i);
  try { return JSON.parse(fence ? fence[1] : text); }
  catch { throw new Error('설계 응답이 순수 JSON 또는 단일 json 코드펜스가 아닙니다.'); }
}

function 설계검증(큐, 실측길이) {
  const 검 = 큐검증(큐, { 영상길이: 실측길이 });
  const { 오류 } = 검;
  if (!수(큐.durationSec) || 큐.durationSec <= 0) 오류.push('durationSec은 양수여야 합니다.');
  for (const [i, event] of (Array.isArray(큐.events) ? 큐.events : []).entries()) {
    if (!event || typeof event !== 'object') continue;
    for (const k of 사건스키마.required) {
      if (!Object.hasOwn(event, k) && !필수키.includes(k)) 오류.push(`#${i + 1} 필수 키 ${k}가 없습니다.`);
    }
    for (const [k, v] of Object.entries(event)) {
      if (!Object.hasOwn(사건스키마.properties, k)) { 오류.push(`#${i + 1} 알 수 없는 키가 있습니다.`); continue; }
      const spec = 사건스키마.properties[k];
      const valid = spec.type === 'string'
        ? typeof v === 'string' && v.trim()
        : 수(v) && v >= (spec.minimum ?? -Infinity) && v <= (spec.maximum ?? Infinity);
      if (!valid) {
        오류.push(`#${i + 1} ${k}의 형식이나 범위가 잘못됐습니다.`);
      }
    }
    if (수(event.atSec) && Math.abs(event.atSec * 10 - Math.round(event.atSec * 10)) > 1e-6) 오류.push(`#${i + 1} atSec은 0.1초 단위로 적으세요.`);
  }
  if (오류.length) throw new Error(오류.join('\n'));
  return 검;
}

function 자동믹스({ 계획, 밖 }) {
  fs.mkdirSync(path.dirname(밖), { recursive: true });
  const graph = `${밖}.${process.pid}.filter.txt`;
  fs.writeFileSync(graph, 계획.filterGraph, { flag: 'wx' });
  try {
    const r = spawnSync('ffmpeg', 계획.args파일용(graph), { encoding: 'utf8', windowsHide: true });
    if (r.error || r.status !== 0) throw new Error(`ffmpeg 믹스 실패 (${r.error?.code ?? r.status}) ${r.stderr?.slice(-400) || ''}`);
  } finally { fs.rmSync(graph, { force: true }); }
}

async function 수집과믹스({ 밖, 영상, 자동수집, earshot, 믹스, 덕킹, 덕킹dB, collectImpl, mixImpl }, 임시큐, 큐, 정보) {
  const 매칭파일 = path.join(자동수집, '매칭결과.json');
  fs.mkdirSync(자동수집, { recursive: true });
  const result = await (collectImpl || 일괄)(임시큐, { 밖: 자동수집, earshot: !!earshot });
  const 매칭 = result ?? json읽기(매칭파일, '매칭');
  if (!Array.isArray(매칭?.matches)) throw new Error('수집 결과의 matches 배열이 없습니다.');
  // 일괄의 로컬 탐색용 경로를 제거한다. 매칭맵은 매칭 파일을 기준으로 file을 다시 푼다.
  const matches = 매칭.matches.map(({ 파일절대경로, file, ...m }) => {
    const 원본 = file || 파일절대경로;
    return { ...m, file: 원본 && path.isAbsolute(원본) ? path.relative(자동수집, 원본).split(path.sep).join('/') : 원본 || null };
  });
  const 공개 = masking.maskPrivate({ ...매칭, 큐: path.basename(밖), 폴더: null, matches });
  writeJsonAtomic(매칭파일, 공개);
  const 파일맵 = 매칭맵(공개, 매칭파일);
  if (믹스) {
    const 파일길이 = {};
    if (!mixImpl) for (const file of new Set(파일맵.values())) 파일길이[file] = 영상정보(file).durationSec;
    const 입력 = {
      큐, 파일맵, 영상: path.resolve(영상), 밖: path.resolve(믹스), 영상길이: 큐.durationSec, 원음있음: 정보.hasAudio,
      파일길이, 덕킹: !!덕킹 || 덕킹dB !== undefined, 덕킹dB: Number(덕킹dB ?? 7),
    };
    const 계획 = 믹스계획(입력);
    await (mixImpl || 자동믹스)({ ...입력, 계획, 매칭: 공개 });
  }
  return { 수집: 파일맵.size, ...(믹스 ? { 믹스: path.basename(믹스) } : {}) };
}

async function 설계(opts) {
  const { 영상, 밖, 컷표, 소리악보, 사전, 모델 = 'carbon', 제한초 = 180, 자동수집, 믹스, watchImpl, probeImpl = 영상정보 } = opts;
  const 인자오류 = message => { throw Object.assign(new Error(message), { 코드: 2 }); };
  if (!['carbon', 'neon'].includes(모델)) 인자오류('--모델은 carbon 또는 neon만 허용합니다.');
  if (제한초 === true || !수(Number(제한초)) || Number(제한초) <= 0) 인자오류('--제한초는 양수여야 합니다.');
  if (opts.덕킹dB !== undefined && (opts.덕킹dB === true || !수(Number(opts.덕킹dB)))) 인자오류('--덕킹dB는 숫자여야 합니다.');
  if (!영상 || !밖 || [영상, 밖, 컷표, 소리악보, 자동수집, 믹스].includes(true)) 인자오류('--영상과 --밖이 필요합니다. 파일 또는 폴더 값을 확인하세요.');
  if (믹스 && !자동수집) 인자오류('--믹스에는 --자동수집 <수집폴더>가 필요합니다.');
  const stat = fs.statSync(영상, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size) 인자오류('영상 파일이 없거나 비었습니다.');
  const 사전파일 = 사전 === true ? 기본사전경로 : 사전;
  const 입력들 = [영상, 컷표, 소리악보, 사전파일].filter(Boolean).map(f => normPathKey(f));
  const 출력들 = [밖, 자동수집 && path.join(자동수집, '매칭결과.json'), 믹스, 믹스 && path.join(path.dirname(믹스), 'sfx_only.wav')].filter(Boolean).map(f => normPathKey(f));
  if (출력들.some(f => 입력들.includes(f)) || new Set(출력들).size !== 출력들.length) 인자오류('입력과 출력 파일 경로가 겹칩니다.');
  if (process.env.NODE_TEST_CONTEXT && !watchImpl) throw new Error('시험에서는 watchImpl을 주입하세요.');
  if (process.env.NODE_TEST_CONTEXT && 자동수집 && !opts.collectImpl) throw new Error('시험에서는 collectImpl을 주입하세요.');
  const videoSha256 = sha256File(영상);
  const 정보 = await probeImpl(영상) ?? ffprobe정보읽기(null);
  const 실측길이 = 정보.읽음 && 수(정보.durationSec) && 정보.durationSec > 0 ? 정보.durationSec : null;
  const 표 = 컷표 && json읽기(컷표, '컷표');
  const name = 'target.mp4', model = `gemini-4-${모델}`;
  const 글 = 지시문만들기({
    영상이름: name, 정보, 컷줄: 컷표요약(표), 편이름: 표?.편?.이름,
    소리악보: 소리악보 && json읽기(소리악보, '소리악보'), 사전갈래: 사전파일 && json읽기(사전파일, '사전'),
  });
  const prompt = '현재 작업 폴더의 target.mp4 파일을 read_file 도구로 직접 열어 보고 들어라. 다른 도구는 쓰지 마라.\n'
    + masking.maskString(글.replaceAll(path.resolve(영상), name).replaceAll(영상, name).replaceAll(path.basename(영상), name));
  // 웹 직시청은 카본 전용이다. 네온을 명시하면 같은 통로의 agy 실행기에 모델명을 넘긴다.
  const neon = 모델 === 'neon' && !watchImpl ? (await import('./lib/제미나이구독호출.js')).default.agy받기 : null;
  const raw = await (watchImpl || carbonWatchFiles)({
    request: { prompt, model, thinking: 'high', responseSchema: SFX_QUEUE_SCHEMA, media: [{ streams: { audio: 정보.hasAudio } }] },
    files: [{ videoPath: 영상, name, videoSha256 }], timeoutMs: Number(제한초) * 1000,
    ...(neon ? { runAgy: neon } : {}),
  });
  const 답 = json파싱(raw);
  if (!답 || typeof 답 !== 'object' || Array.isArray(답) || (답.video !== undefined && typeof 답.video !== 'string')
    || Object.keys(답).some(k => !Object.hasOwn(SFX_QUEUE_SCHEMA.properties, k))) {
    throw new Error('설계 응답이 큐 시트 형식에 맞지 않습니다.');
  }
  const 큐 = { video: path.basename(영상), durationSec: 답.durationSec,
    events: masking.maskPrivate(답.events), videoSha256, designedBy: model };
  const 검 = 설계검증(큐, 실측길이);
  if (실측길이 !== null) 큐.durationSec = 실측길이;
  if (sha256File(영상) !== videoSha256) throw new Error('설계하는 동안 영상이 바뀌었습니다. 다시 설계하세요.');
  fs.mkdirSync(path.dirname(path.resolve(밖)), { recursive: true });
  let 후속 = {};
  if (자동수집) {
    const 임시큐 = `${밖}.${randomUUID()}.stage.json`;
    try {
      writeJsonAtomic(임시큐, 큐);
      후속 = await 수집과믹스(opts, 임시큐, 큐, 정보);
    } finally {
      fs.rmSync(임시큐, { force: true });
    }
  }
  writeJsonAtomic(밖, 큐);
  return { 코드: 0, 큐, 경고: 검.경고, 통계: 검.통계, ...후속 };
}

export async function 설계실행(opts = {}) {
  try { return await 설계(opts); }
  catch (e) { throw Object.assign(new Error(masking.maskString(e.message || e)), { 코드: e.코드 ?? 1 }); }
}

export async function main(argv, deps = {}) {
  const { 위치, 옵션 } = 인자읽기(argv);
  const 명령 = 위치[0];
  if (!명령 || 옵션.help || 옵션.도움말 || 명령 === 'help' || 명령 === '도움말') { console.log(도움말); return 0; }

  if (명령 === '설계') {
    try {
      const r = await 설계실행({ ...옵션, ...deps });
      if (옵션.json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
      else {
        console.log(`효과음 ${r.통계.총}개를 ${r.큐.designedBy}로 설계해 ${path.basename(옵션.밖)}에 저장했습니다.`);
        for (const w of r.경고) console.warn(w);
      }
      return 0;
    } catch (e) {
      if (옵션.json) process.stdout.write(JSON.stringify({ 코드: e.코드, 오류: e.message.split('\n') }) + '\n');
      else console.error(e.message);
      return e.코드;
    }
  }

  if (명령 === '프롬프트') {
    if (!옵션.영상 || 옵션.영상 === true) { console.error('--영상 <파일.mp4>가 필요합니다.'); return 2; }
    const 정보 = fs.existsSync(옵션.영상) ? 영상정보(옵션.영상) : ffprobe정보읽기(null);
    if (!정보.읽음) console.warn(`영상 정보를 읽지 못해 기본값으로 씁니다: ${옵션.영상}`);
    let 컷줄 = [];
    let 편이름 = '';
    if (옵션.컷표 && 옵션.컷표 !== true) {
      const 컷표 = json읽기(옵션.컷표, '컷표');
      컷줄 = 컷표요약(컷표);
      편이름 = 컷표?.편?.이름 ?? '';
    }
    const 소리악보 = 옵션.소리악보 && 옵션.소리악보 !== true ? json읽기(옵션.소리악보, '소리악보') : null;
    const 사전경로 = 옵션.사전 === true ? 기본사전경로 : 옵션.사전 || null;
    const 사전갈래 = 사전경로 ? json읽기(사전경로, '사전') : null;
    const 글 = 지시문만들기({ 영상이름: path.basename(옵션.영상), 정보, 컷줄, 편이름, 소리악보, 사전갈래 });
    if (옵션.밖 && 옵션.밖 !== true) {
      fs.mkdirSync(path.dirname(path.resolve(옵션.밖)), { recursive: true });
      fs.writeFileSync(옵션.밖, 글, 'utf8');
      console.log(`지시문을 썼습니다 → ${path.resolve(옵션.밖)} (길이 ${정보.durationSec ?? '?'}초, 컷 ${컷줄.length}줄)`);
    } else console.log(글);
    return 0;
  }

  if (명령 === '검증') {
    const 큐 = json읽기(옵션.큐, '큐');
    const 영상길이 = 옵션.영상 && 옵션.영상 !== true ? 영상정보(옵션.영상).durationSec : null;
    const r = 큐검증(큐, { 영상길이 });
    if (옵션.json) { console.log(JSON.stringify(r, null, 2)); return r.통과 ? 0 : 1; }
    const s = r.통계;
    console.log(`큐 ${s.총}개 (사건 ${s.층별?.사건 ?? 0} · 바탕 ${s.층별?.바탕 ?? 0} · 연출 ${s.층별?.연출 ?? 0}), 영상 길이 ${s.영상길이 ?? '?'}초`);
    for (const x of r.오류) console.log(`  오류  ${x}`);
    for (const x of r.경고) console.log(`  경고  ${x}`);
    console.log(r.통과 ? '통과했습니다.' : `오류 ${r.오류.length}건을 고쳐야 합니다.`);
    return r.통과 ? 0 : 1;
  }

  if (명령 === '믹스스크립트') {
    for (const k of ['큐', '매칭', '영상', '밖']) if (!옵션[k] || 옵션[k] === true) { console.error(`--${k}가 필요합니다.`); return 2; }
    const 큐 = json읽기(옵션.큐, '큐');
    const 매칭 = json읽기(옵션.매칭, '매칭');
    const 정보 = 영상정보(옵션.영상);
    const L = 정보.durationSec ?? Number(큐?.durationSec);
    if (!(L > 0)) { console.error('영상 길이를 읽지 못했습니다. ffprobe를 확인하세요.'); return 1; }
    const 검 = 큐검증(큐, { 영상길이: L });
    if (!검.통과) { console.error(`큐 시트에 오류 ${검.오류.length}건이 있어 멈춥니다. 먼저 검증을 통과시키세요.`); 검.오류.slice(0, 10).forEach((x) => console.error(`  ${x}`)); return 1; }
    const 파일맵 = 매칭맵(매칭, 옵션.매칭);
    const 파일길이 = {};
    for (const [, f] of 파일맵) {
      if (!fs.existsSync(f)) continue;
      const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', f], { encoding: 'utf8', windowsHide: true });
      const v = Number(String(r.stdout || '').trim());
      if (Number.isFinite(v)) 파일길이[f] = v;
    }
    for (const [id, f] of 파일맵) if (!fs.existsSync(f)) { console.warn(`  파일이 없어 뺍니다: ${id} → ${f}`); 파일맵.delete(id); }
    const 밖 = path.resolve(옵션.밖);
    const 덕킹 = (!!옵션.덕킹 && 옵션.덕킹 !== '끔') || 옵션.덕킹dB !== undefined;
    const 덕킹dB = 옵션.덕킹dB !== undefined && 옵션.덕킹dB !== true ? Number(옵션.덕킹dB) : 7;
    const 계획 = 믹스계획({ 큐, 파일맵, 영상: path.resolve(옵션.영상), 밖, 영상길이: L, 원음있음: 정보.hasAudio, 파일길이, 덕킹, 덕킹dB });
    if (계획.빠진것.length) console.warn(`매칭 파일이 없어 빠진 큐: ${계획.빠진것.join(', ')}`);
    if (덕킹 && !계획.덕킹) console.warn('원래 소리가 없어 덕킹은 건너뜁니다.');
    console.log(`효과음 ${계획.쓴것.length}개를 ${L}초 영상에 얹습니다${정보.hasAudio ? '(원래 소리와 섞음)' : '(원래 소리 없음)'}${계획.덕킹 ? `, 말이 나오면 효과음을 ${계획.덕킹.dB}dB 낮춤` : ''}.\n`);
    console.log(['ffmpeg', ...계획.args].map(셸인용).join(' '));
    const me경로 = 옵션.me스템 && 옵션.me스템 !== true ? path.resolve(옵션.me스템) : null;
    const me계획 = me경로 ? me스템인자만들기({ 큐, 파일맵, 영상길이: L, 파일길이, me스템경로: me경로, bgm: 옵션.bgm && 옵션.bgm !== true ? path.resolve(옵션.bgm) : null, bgmGainDb: Number(옵션.bgmdB) || 0 }) : null;
    if (me계획) console.log(`\nM&E 스템(목소리 없음)\n${['ffmpeg', ...me계획.args].map(셸인용).join(' ')}`);
    if (!옵션.실행) { console.log('\n실제로 만들려면 --실행을 붙이세요.'); return 0; }
    fs.mkdirSync(path.dirname(밖), { recursive: true });
    // 임시 필터 파일(.sfx_filter.txt · .me_filter.txt)은 성공 · 실패 어느 쪽이든 지운다(12-07 교차 검수 P2)
    const 그래프파일 = path.join(path.dirname(밖), `${path.parse(밖).name}.sfx_filter.txt`);
    try {
      fs.writeFileSync(그래프파일, 계획.filterGraph, 'utf8');
      const r = spawnSync('ffmpeg', 계획.args파일용(그래프파일), { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
      if (r.error || r.status !== 0) { console.error(`ffmpeg 실패(종료 ${r.status ?? r.error?.message})`); return 1; }
    } finally { fs.rmSync(그래프파일, { force: true }); }
    if (me계획) {
      fs.mkdirSync(path.dirname(me경로), { recursive: true });
      const me그래프 = path.join(path.dirname(me경로), `${path.parse(me경로).name}.me_filter.txt`);
      try {
        fs.writeFileSync(me그래프, me계획.filterGraph, 'utf8');
        const r2 = spawnSync('ffmpeg', me계획.args파일용(me그래프), { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
        if (r2.error || r2.status !== 0) { console.error(`M&E 스템 ffmpeg 실패(종료 ${r2.status ?? r2.error?.message})`); return 1; }
      } finally { fs.rmSync(me그래프, { force: true }); }
    }
    console.log(`\n만들었습니다\n  효과음만  ${계획.sfxOnly}\n  합본      ${밖}${me계획 ? `\n  M&E       ${me경로}` : ''}\n전후 비교: earshot timeline "${밖}" --json  /  earshot timeline "${path.resolve(옵션.영상)}" --json`);
    return 0;
  }

  if (명령 === '판본맞추기') {
    for (const k of ['큐', '샷표', '밖']) if (!옵션[k] || 옵션[k] === true) { console.error(`--${k}가 필요합니다.`); return 2; }
    const 큐 = json읽기(옵션.큐, '큐');
    const 샷표 = json읽기(옵션.샷표, '샷표');
    const 원본샷목록 = 옵션.원본샷표 && 옵션.원본샷표 !== true ? json읽기(옵션.원본샷표, '원본샷표') : undefined;
    const 영상길이 = Number(옵션.영상길이) > 0 ? Number(옵션.영상길이) : (Array.isArray(샷표) ? undefined : Number(샷표?.durationSec) || undefined);
    const 새큐 = 판본큐맞추기(큐, 샷표, { 영상길이, 원본샷목록 });
    const 검 = 큐검증(새큐, { 영상길이: 새큐.durationSec });
    const m = 새큐.판본맞춤;
    // 검증에 걸린 큐는 쓰지 않는다 — 앞서 통과한 --밖 파일을 망가진 큐로 덮지 않게(12-07 교차 검수 P1)
    if (!검.통과) {
      console.error(`판본 큐에 오류 ${검.오류.length}건이 있어 ${path.resolve(옵션.밖)}에 쓰지 않았습니다.`);
      for (const x of m.빠진것) console.error(`  뺌  ${x.id} (샷 ${x.shotId}): ${x.까닭}`);
      for (const x of 검.오류) console.error(`  오류  ${x}`);
      return 1;
    }
    fs.mkdirSync(path.dirname(path.resolve(옵션.밖)), { recursive: true });
    fs.writeFileSync(옵션.밖, JSON.stringify(새큐, null, 2) + '\n', 'utf8');
    console.log(`효과음 ${m.옮김}개를 판본 샷에 맞춰 옮겼습니다(그대로 ${m.그대로.length}개, 뺀 것 ${m.빠진것.length}개) → ${path.resolve(옵션.밖)}`);
    for (const x of m.빠진것) console.log(`  뺌  ${x.id} (샷 ${x.shotId}): ${x.까닭}`);
    return 0;
  }

  console.error(`모르는 명령: ${명령}\n`);
  console.log(도움말);
  return 2;
}

const 직접실행 = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (직접실행) {
  // 일괄의 진행 메시지가 --json 표준 출력에 섞이지 않도록 CLI 경계에서만 분리한다.
  const { 위치, 옵션 } = 인자읽기(process.argv.slice(2));
  if (위치[0] === '설계') {
    const 알림 = console.error;
    console.warn = console.error = (...args) => 알림(masking.maskString(args.join(' ')));
    if (옵션.json && !옵션.help && !옵션.도움말) console.log = console.error;
  }
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`오류: ${masking.maskString(e.message)}`); process.exitCode = e.코드 ?? 1; });
}
