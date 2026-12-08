#!/usr/bin/env node
'use strict';
// 마감의 귀(2026-12-05, 오리진 장 261205-ALL-video-gate-hear-and-compare 2부) — 광고 · 공모전 · 포트폴리오 영상의 최종본에서 말 줄마다
// 이 PC의 도구로 빠르기 · 앞뒤 잘림 · 곡에 묻힘 · 먹먹함 · 원고와의 닮음을 재고, 억양처럼 재지지 않는 것만 구독 통로의 모델(agy 네온)이 듣는다.
// 관문 검수자들은 소리를 못 듣는다(.claude/workflows/video-gate.js 「머리」). 유호님이 관문을 지난 영상에서 말소리 흠을 처음 듣고 가려내시던 일을 줄인다.
// 받아 적기와 말 시각은 로컬 받아쓰기(tools/자막맞추기.py가 쓰는 faster-whisper)와 대본 정렬기(tools/대본정렬.py), 크기 · 대역은 기계,
// 모델의 귀는 보조(「확인」까지만), 마지막에 고르는 귀는 유호님이다(제작 규칙 「소리를 판단하는 귀」 11-15).
//
// 명령
//   node tools/마감귀.js <편 폴더> --영상 <최종.mp4> [--출력 <폴더>] [--설정 <파일>] [--귀없이] [--자막 <파일.srt> | --줄 <파일>] [--컷표 <컷표.json>] [--캐시 <폴더>] [--기한 <초>] [--json]
//       줄을 얻어(아래 네 길) 구간을 맞추고 기계 값을 재고, 설정에서 켠 모델의 귀 갈래가 있으면 듣는다. --출력을 주면 그 폴더에 귀.json을 쓴다
//       (주지 않으면 화면과 캐시에만 남는다 — 제작 세션이 편집본으로 돌리는 길). --귀없이는 기계 값만 잰다. --자막 · --줄은 컷표를 고치지 않고
//       옛 편을 재어 볼 때만 쓴다(컷표가 없으면 컷 없이 낸다). --컷표는 <편>/컷표.json이 아닌 표로 관문을 돌릴 때 판 도구가 제가 읽은 표를 넘기는 길이다
//       (준 파일을 못 읽으면 3). --자막 · --줄로 준 파일에서 줄을 하나도 못 읽어도 3이다(빈 파일로 컷표 원고를 덮지 않는다).
//       캐시 자리는 --캐시, 환경 변수 SYNK_마감귀캐시, 기본 %LOCALAPPDATA%\synk\마감귀캐시\ 차례다. 캐시와 --출력의 귀.json에는 받아 적은 대사와
//       모델 답이 들어가므로 공개 Git 저장소 안에서 무시되지 않는 자리면 쓰지 않고 3으로 멈춘다(저장소 밖 · .tmp/ · 검수/…/판/처럼 무시되는 자리만).
//       끝 코드: 0 걸림 없음(모델의 귀가 들었거나 설정 · --귀없이로 꺼짐, 원고 없는 편의 말 없음 포함) · 1 걸림 있음(대사가 있는데 최종본에 소리가 없는
//       「소리 없음」, 앞 회차 걸림을 다시 재지 못한 줄 · 편 빠르기 포함) · 2 일부 못 함(모델의 귀를 켰는데 못 들음 — 들을 줄의 판정을 하나도 못 얻음 포함 ·
//       귀 못 믿음 · 기한 넘김 · 본보기 없음, 못 맞춘 줄이 절반을 넘어 보이기만, 원고 없는 편에서 받아쓰기를 못 한 「못 잼」) · 3 사용법 · 입력 오류.
//   node tools/마감귀.js 싣기 <검수 폴더>
//       워크플로가 끝난 검수 폴더(<편>/검수/마감_<시각>, 판/ 폴더를 줘도 된다)의 판/귀.json으로 귀결과.json을 쓰고 보고.md에 「귀」 절과
//       맨 위 「먼저 들어 보실 자리」 한 줄만 표식 사이에 쓴다(여러 번 돌려도 한 벌). 결과.json은 읽지도 고치지도 않는다.
//   node tools/마감귀.js 망가뜨리기 <줄.wav> --출력 <폴더> [--곡 <같은 길이의 곡.wav>]
//       재는 데 쓸 망가뜨린 줄을 만든다 — 2~5kHz를 4 · 8 · 12dB 낮춤, 10 · 20% 빠르게, 10% 느리게(음높이를 지키는 감속), 첫 0.1 · 0.2초 자름,
//       곡이 있으면 곡을 3 · 6dB 키워 섞음. 만든 파일마다 단계와 흠갈래를 적은 목록.json을 같이 쓴다.
//
// 줄을 얻는 네 길(처음 있는 것을 쓰고 귀.json 「줄얻은길」에 적는다): 인자(--자막 · --줄)가 있으면 그것 → ① 컷표 소리.원고([컷, 초…, 글] 또는 {컷, 글})
//   → ② 컷표 소리.줄파일(편 폴더 기준 .srt · .txt(한 줄에 대사 하나) · .json(글 목록이나 {글, 컷?} 목록)) → ③ 컷 「소리」 칸의 따옴표 대사(그 컷의 줄)
//   → ④ 로컬 받아쓰기의 토막(원고가 없어 글 닮음과 문장부호 대조를 하지 않고 보고 맨 위에 그렇게 적는다) → 받아쓰기도 말을 못 찾으면 「말 없음」
//   (「네.」 같은 한 글자 말은 말로 잰다. 받아쓰기를 못 돌렸으면 「말 없음」이 아니라 「못 잼」).
//   원고의 아라비아 숫자는 맞은편 글에 맞춰 한자어 · 고유어(매김꼴 「세 개」 「열두 시」 포함)로 읽어 맞춘다(수맞춤).
//   컷 이름이 없는 줄은 구간의 가운데가 든 컷(컷표 detail의 t · dur)에 붙는다.
// 줄 이름: 귀-<컷>-<줄 글 지문 6자>-<그 컷에서 같은 글의 몇 번째>(컷이 없으면 「컷없음」). 편 하나의 값은 귀-편-빠르기.
// 구간: 대본 정렬기 시각이 바탕이고 받아쓰기가 줄의 가장자리를 확인한다(구간맞추기의 머리말 — 정렬기는 쉼 옆 가장자리 낱말을 옮기거나 늘리고,
//   받아쓰기는 줄의 시작을 앞 쉼 쪽으로 당긴다). 정렬기 시작이 받아쓰기보다 크게 이르거나 끝이 크게 늦으면 그 가장자리만 받아쓰기 시각으로 고치고,
//   두 쪽이 줄을 다른 자리에 댔거나 줄을 못 찾았으면 「구간 못 맞춤」(재지도 듣지도 않는다)이다. 정렬기가 없거나 원고가 없어 받아쓰기 시각으로만
//   잡은 편은 구간에 기대는 값(빠르기 · 잘림 · 크기 · 대역)을 숫자만 보인다. 5분이 넘는 소리는 가장 조용한 자리에서 5분 안쪽 토막으로 나눠 맞춘다.
//   최종본검사의 받아쓰기 낱말 파일(<영상>.words.json · final-asr.json)은 원본 지문(source_sha256)이 최종본과 맞을 때만 같이 쓴다.
//   줄에는 앞뒤로 0.25초까지, 이웃 줄과의 틈의 절반을 넘지 않게 붙인다. 못 맞춘 줄이 절반을 넘으면 그 편의 귀는 「보이기만」이다.
// 문턱 · 세기 · 고칠 곳 · 고칠 법은 docs/마케팅/제작양식/영상양식/관문귀견줌.json에서만 읽는다(코드에 박지 않는다).
//   항목에 「컨셉」 목록이 있으면 그 컨셉의 편에만 걸고, 다른 컨셉이거나 컨셉을 모르는 편은 그 항목을 숫자만 보인다(문턱을 잰 컨셉 밖으로 넓히지 않는다).
// 모델의 귀: tools/lib/오디오청취관문.js의 청취준비(계정 · 구독 설정 확인)를 지난 뒤에만 한판듣기를 부른다(빈 임시방 · clip_N 이름 가림).
//   본보기는 tools/관문본보기.js의 고르기(칸 말소리 · 단계 최종본에서 자른 소리 · 좋음 둘 · 나쁨 하나)로 받는다. 나쁜 본보기는 설정의 나쁜본보기갈래(흠갈래)와
//   나쁜본보기만든것(일부러 만든 줄만 · 실제 지적본만)으로 고른다 — 모델이 미묘한 실제 지적본을 나쁘다고 듣지 못하면 대조가 어긋나므로 재어 보고 정한다. 본보기를 틀리게 가린 회차는 버리고
//   순서를 바꿔 한 번 더 듣고, 또 어긋나면 「귀 못 믿음」이다. 걸린 줄은 그 줄과 본보기만 다시 들어 두 번 다 같은 갈래로 걸릴 때만 「확인」, 갈리면 「참고」.
//   좋은 본보기는 「통과」로 들어야만 맞다(「확인」도 어긋남). 앞 회차 모델 확인 줄은 같은 갈래로 또 걸릴 때만 확인 청취 없이 확인이다.
//   들을 줄이 있는데 판정을 하나도 못 얻거나(답 빠짐 · 받아쓰기와 어긋나 버림) 일부 줄이 답에서 빠지면 「못 들음」이고, 판정을 못 얻은 줄은 안 들은 줄로 센다. 부를 때마다 남은 기한을 timeoutMs로 넘기고(소리 풀기도),
//   답이 온 뒤 기한을 넘겼으면 그 답은 쓰되 더 부르지 않는다.
//   캐시 열쇠는 자른 줄을 16kHz 모노로 푼 것의 지문 + 본보기 묶음지문 + 모델 + 원고 글(문장부호 그대로) + 켠 갈래 설정의 지문이다.
//
// 내보내는 함수(시험 · 오리진 세션의 재기용)
//   기계값재기(소리, 줄들, { 낱말들, 경계들, 원고있음 }) → 줄마다 { 이름, 값: { 빠르기, 첫머리잘림, 말끝잘림, 크기차, 대역, 닮음 }, 들은글, 잘림근거 }
//       소리는 파일 경로나 { 표본: Float32Array(16kHz 모노), 율 }, 줄들은 [{ 이름, 글, 시작, 끝 }](초). 낱말들은 받아쓰기 [[낱말, 시작, 끝]](닮음 · 잘림에 쓴다).
//   귀한묶음듣기({ 대상: [{ 이름, 파일 }], 본보기: { 좋음, 나쁨 }, 듣기, salt, 다시 }) → { ok, 믿음, 답: { 이름: 답 }, 호출, 버린회차 } | { ok: false, 까닭 }
//       듣기({ items, salt, 지시문짓기, 답틀 })는 오디오청취관문.한판듣기와 같은 꼴의 답({ 결과, fileMap } | { error })을 낸다(구독듣기만들기가 만든다).
//   세기매기기(값들, 설정, { 보이기만 }) → { 걸린: [{ 항목, 값, 세기, 문턱, 쪽, 고칠곳, 고칠법 }], 보인: { 항목: { 값, 세기 } }, 알림 }
//   그 밖에 설정읽기 · 줄얻기 · 구간맞추기 · 나눌자리 · 이름짓기 · 닮음셈 · 재기 · 싣기 · 망가뜨리기 · 귀결과만들기.
// 시험: node --test tests/마감귀.test.js(듣기 · 받아쓰기 · 정렬기 · 본보기 창고는 넣어 주는 가짜, 소리 길은 지어낸 짧은 파형과 ffmpeg).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const 관문 = require('./lib/오디오청취관문.js');

const 뿌리 = path.join(__dirname, '..');
const 기본설정 = path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '관문귀견줌.json');
const 세기들 = Object.freeze(['걸림', '확인', '보이기만', '끔']);
const 기계항목 = Object.freeze(['빠르기', '첫머리잘림', '말끝잘림', '크기차', '대역', '닮음']);
const 항목갈래 = Object.freeze({ 빠르기: '빠르기', 첫머리잘림: '잘림', 말끝잘림: '잘림', 크기차: '묻힘', 대역: '먹먹함', 닮음: '글 닮음', 편빠르기: '편 빠르기' });
const 귀갈래묶음 = Object.freeze({ 억양: Object.freeze(['억양', '말투']), 또렷함: Object.freeze(['먹먹함', '묻힘', '깨짐']) });
const 말투들 = Object.freeze(['평서', '물음', '시킴', '감탄', '부름']);
const 또렷함들 = Object.freeze(['또렷함', '먹먹함', '곡이나 바탕에 묻힘', '기계음이나 깨짐']);
const 또렷함갈래 = Object.freeze({ 먹먹함: '먹먹함', '곡이나 바탕에 묻힘': '묻힘', '기계음이나 깨짐': '깨짐' });
const 귀판정들 = Object.freeze(['통과', '확인', '불합격']);
const 재는율 = 16000;
const 듣는율 = 48000;
const 편줄이름 = '귀-편-빠르기';
const 절시작 = '<!-- 마감귀 절 시작 -->';
const 절끝 = '<!-- 마감귀 절 끝 -->';
const 맨위표식 = '<!-- 마감귀 맨위 -->';
const 못들음글 = '모델의 귀는 듣지 못했다. 억양은 유호님이 처음 들으신다';
const 원고없음글 = '원고가 없어 받아 적은 글로 줄을 쟀다';
const 거친구간항목 = Object.freeze(['빠르기', '첫머리잘림', '말끝잘림', '크기차', '대역', '편빠르기']);
const 거친구간글 = '정렬기로 구간을 맞추지 못해 빠르기 · 잘림 · 크기 · 대역은 숫자만 보였다';
const FFMPEG = () => process.env.SYNK_FFMPEG_EXE || 'ffmpeg';
const 파이썬 = () => process.env.SYNK_PYTHON || 'python';

const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const 반올림 = (v, n) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
const 가운데값 = (xs) => {
  const s = xs.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/* ───────── 설정 ───────── */

// 설정 파일 → 객체. 꼴이 틀리면 던진다(관문이 멈추지 않게 판 도구는 「못함」으로 받는다)
function 설정읽기(파일 = 기본설정) {
  const j = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, ''));
  if (!j || typeof j !== 'object' || !j.기계값 || typeof j.기계값 !== 'object') throw new Error(`설정에 기계값이 없다: ${파일}`);
  for (const [이름, x] of Object.entries(j.기계값)) {
    if (!x || !세기들.includes(x.세기)) throw new Error(`설정 기계값.${이름}의 세기는 ${세기들.join(' · ')} 가운데 하나다`);
    if (x.컨셉 !== undefined && !(Array.isArray(x.컨셉) && x.컨셉.every((c) => typeof c === 'string' && c.trim()))) throw new Error(`설정 기계값.${이름}의 컨셉은 컨셉 이름의 목록이다`);
  }
  const 귀 = j.모델의귀 || {};
  for (const [이름, x] of Object.entries(귀.갈래 || {})) {
    if (!x || !세기들.includes(x.세기)) throw new Error(`설정 모델의귀.갈래.${이름}의 세기는 ${세기들.join(' · ')} 가운데 하나다`);
  }
  if (귀.나쁜본보기만든것 != null && typeof 귀.나쁜본보기만든것 !== 'boolean') throw new Error('설정 모델의귀.나쁜본보기만든것은 참 · 거짓이거나 비운다');
  return j;
}

const 문턱쪽 = (문턱) => ({
  아래: 문턱 && Number.isFinite(Number(문턱.아래)) && 문턱.아래 !== null && 문턱.아래 !== '' ? Number(문턱.아래) : null,
  위: 문턱 && Number.isFinite(Number(문턱.위)) && 문턱.위 !== null && 문턱.위 !== '' ? Number(문턱.위) : null,
});

/* 값들({ 항목: 값 }) → 설정의 세기를 매긴다. 끔인 항목은 보이지도 않는다. 보이기만(편의 귀가 내려갔을 때)이면 숫자만 보인다.
 * 숫자만에 든 항목도 숫자만 보인다(구간을 받아쓰기 시각으로만 잡은 편의 빠르기 · 잘림 · 크기 · 대역, 문턱을 잰 컨셉이 아닌 편의 그 항목).
 * 문턱이 비었는데 세기가 걸림 · 확인이면 보이기만으로 읽고 알린다. 값이 문턱의 아래보다 작거나 위보다 크면 그 세기로 건다. */
function 세기매기기(값들, 설정, { 보이기만 = false, 숫자만 = [] } = {}) {
  const 걸린 = [];
  const 보인 = {};
  const 알림 = [];
  for (const [항목, 값] of Object.entries(값들 || {})) {
    const x = 설정.기계값 && 설정.기계값[항목];
    if (!x || x.세기 === '끔') continue;
    const 쪽 = 문턱쪽(x.문턱);
    let 세기 = x.세기;
    if ((세기 === '걸림' || 세기 === '확인') && 쪽.아래 === null && 쪽.위 === null) {
      알림.push(`${항목}: 문턱 없이 세기만 「${세기}」이라 보이기만으로 읽었다`);
      세기 = '보이기만';
    }
    if (보이기만 || 숫자만.includes(항목)) 세기 = '보이기만';
    보인[항목] = { 값, 세기 };
    if (세기 === '보이기만' || 값 == null || !Number.isFinite(값)) continue;
    const 밖 = 쪽.아래 !== null && 값 < 쪽.아래 ? '아래' : 쪽.위 !== null && 값 > 쪽.위 ? '위' : null;
    if (밖) 걸린.push({ 항목, 값, 세기, 문턱: { ...쪽 }, 쪽: 밖, 고칠곳: x.고칠곳 || '', 고칠법: x.고칠법 || '' });
  }
  return { 걸린, 보인, 알림 };
}

// 줄의 값이 문턱에 얼마나 가까운가(문턱 밖이면 0, 문턱이 없으면 Infinity) — 모델이 들을 줄을 고르는 차례에 쓴다
function 문턱거리(값들, 설정) {
  let 가장 = Infinity;
  for (const [항목, 값] of Object.entries(값들 || {})) {
    const x = 설정.기계값 && 설정.기계값[항목];
    if (!x || x.세기 === '끔' || 값 == null || !Number.isFinite(값)) continue;
    const 쪽 = 문턱쪽(x.문턱);
    for (const b of [쪽.아래, 쪽.위]) {
      if (b === null) continue;
      const 밖 = (b === 쪽.아래 && 값 < b) || (b === 쪽.위 && 값 > b);
      가장 = Math.min(가장, 밖 ? 0 : Math.abs(값 - b) / Math.max(Math.abs(b), 1e-9));
    }
  }
  return 가장;
}

/* ───────── 글 ───────── */

const 정리글 = (s) => String(s || '').replace(/[^가-힣A-Za-z0-9]/g, '').toLowerCase();
const 수자리 = '영일이삼사오육칠팔구';
const 고유하나 = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
const 고유열 = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
function 한자어수(n) {
  if (n === 0) return '영';
  const out = [];
  for (const [단위, 크기] of [['조', 10 ** 12], ['억', 10 ** 8], ['만', 10 ** 4], ['', 1]]) {
    let 몫 = Math.floor(n / 크기);
    n %= 크기;
    if (!몫) continue;
    let s = '';
    for (const [u, d] of [['천', 1000], ['백', 100], ['십', 10], ['', 1]]) {
      const q = Math.floor(몫 / d);
      몫 %= d;
      if (q) s += (q === 1 && u ? '' : 수자리[q]) + u;
    }
    if (단위 === '만' && s === '일') s = '';
    out.push(s + 단위);
  }
  return out.join('');
}
const 고유어수 = (n) => (n >= 1 && n <= 99 ? 고유열[Math.floor(n / 10)] + 고유하나[n % 10] : 한자어수(n));
// 고유어의 매김꼴(세는 말 앞) — 한 · 두 · 세 · 네 · 스무(3개 → 세 개, 12시 → 열두 시, 20명 → 스무 명)
const 매김 = { 하나: '한', 둘: '두', 셋: '세', 넷: '네' };
const 고유매김수 = (n) => (n >= 1 && n <= 99 ? 고유어수(n).replace(/(하나|둘|셋|넷)$/, (m) => 매김[m]).replace(/^스물$/, '스무') : 한자어수(n));
// 고유어로 세는 말(99까지) — 그 밖은 한자어로 읽는 쪽을 먼저 둔다(5000명 → 오천 명은 99를 넘어 한자어)
const 고유세는말 = /^(개|명|시(?!청|작|험|장|민|대)|마리|살|잔|권|장|사람|가지|달|군데|벌|켤레|그릇|병|대|채|곳|번째|번|척|송이|분(?=께|이|들)|통)/;
// 자막맞추기.py readings — 그대로, 숫자를 한자어로, 숫자를 고유어로(소문자 · 문장부호 뺌). 고유어 매김꼴(세 개 · 열두 시)도 견준다
function 읽기들(s) {
  const out = new Set([정리글(s)]);
  for (const f of [한자어수, 고유어수, 고유매김수]) out.add(정리글(String(s || '').replace(/(\d),(?=\d{3})/g, '$1').replace(/\d+/g, (m) => f(Number(m)))));
  return out;
}
/* 숫자가 든 낱말 하나 → 견줄 글자(정리글). 맞은편 글(참고, 정리글)에 통째로 든 읽기를 고른다 — 그대로(5000명) · 한자어(오천명) · 고유어 매김꼴(세개 · 열두시) ·
 * 고유어(셋). 어느 것도 통째로 들지 않으면 가장 길게 이어 맞는 읽기를, 그마저 같으면 세는 말로 고른 읽기를 쓴다(GD2 — 원고의 아라비아 숫자와 받아 적은
 * 한글 수 표기를 다른 글자로 보아 줄을 통째로 빠뜨리지 않게). 숫자가 없으면 정리글 그대로다. */
// 소수는 「점」을 넣어 읽는다 — 0.5 → 영점오(점을 빼 「05」 · 「오」로 세지 않게, origin-261205-video-gate-e GD4)
const 소수읽기 = (s) => String(s || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/(\d+)\.(\d+)/g, (_, a, b) => `${한자어수(Number(a))}점${[...b].map((d) => 한자어수(Number(d))).join('')}`);
function 수맞춤(낱말, 참고 = '', { 앞 = '', 뒤 = '' } = {}) {
  const 원 = 정리글(낱말);
  if (!/\d/.test(원)) return 원;
  const 글 = 소수읽기(String(낱말 || '').replace(/(\d),(?=\d{3})/g, '$1'));
  const 앞글 = 정리글(앞), 뒤글 = 정리글(뒤);
  // 세는 말이 낱말 안(3개)이나 띄어 쓴 뒤 낱말(3 개)에 있으면 고유어를 먼저 둔다
  const 고유먼저 = (() => { const m = /(\d+)([^\d]*)$/.exec(글); return m && Number(m[1]) <= 99 && 고유세는말.test(정리글(m[2]) || 뒤글); })();
  const 차례 = 고유먼저 ? [고유매김수, 고유어수, 한자어수] : [한자어수, 고유매김수, 고유어수];
  const 후보 = [...new Set([원, ...차례.map((f) => 정리글(글.replace(/\d+/g, (m) => f(Number(m)))))])];
  if (!참고) return 후보[1] || 원;
  // 앞뒤 낱말을 붙인 문맥으로 먼저 찾는다 — 다른 대사의 「삼촌」 때문에 「3 개」를 「삼」으로 고르지 않게(GPT 6.2 재검수 GC8)
  const 문맥들 = [];
  if (앞글 && 뒤글) 문맥들.push([앞글, 뒤글]);
  if (뒤글) 문맥들.push(['', 뒤글]);
  if (앞글) 문맥들.push([앞글, '']);
  for (const [가, 나] of 문맥들) for (const c of 후보) if (참고.includes(가 + c + 나)) return c;
  // 문맥이 없는 낱말(줄에 홀로 선 숫자)만 맞은편 글 어디에든 통째로 든 읽기를 받는다
  if (!문맥들.length) for (const c of 후보) if (참고.includes(c)) return c;
  let 가장 = 후보[1] || 원; let 길이 = -1;
  const R = [...참고];
  // 원래 숫자 표기도 견준다(맨 뒤에 두어 길이가 같으면 읽은 꼴을 고른다) — 받아쓰기가 아라비아 숫자로 적었는데 앞뒤 낱말 하나(「딱」)가 어긋났다고
  // 원래 표기를 버리면 한글 읽기로 줄 전체가 「구간 못 맞춤」이 되어 첫머리 잘림을 잡지 못한다(origin-261205 마감 검수 GD2)
  for (const c of [...후보.slice(1), 후보[0]]) {
    const k = Math.max(0, ...맞는덩이들([...(앞글 + c + 뒤글)], R).map((x) => x[2]));
    if (k > 길이) { 가장 = c; 길이 = k; }
  }
  return 가장;
}

/* difflib.SequenceMatcher(None, a, b, autojunk=False)의 get_matching_blocks를 그대로 옮겼다 — 자막맞추기.py의 대조 · 정렬과 같은 셈이 나오게.
 * a · b는 글자 배열 → [[i, j, n], …](차례대로, 이웃 덩이는 합침) */
function 맞는덩이들(a, b) {
  const b2j = new Map();
  b.forEach((ch, j) => { if (!b2j.has(ch)) b2j.set(ch, []); b2j.get(ch).push(j); });
  const 가장긴 = (alo, ahi, blo, bhi) => {
    let besti = alo; let bestj = blo; let bestsize = 0;
    let j2len = new Map();
    for (let i = alo; i < ahi; i += 1) {
      const 새 = new Map();
      for (const j of b2j.get(a[i]) || []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        새.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = 새;
    }
    return [besti, bestj, bestsize];
  };
  const 줄 = [[0, a.length, 0, b.length]];
  const 덩이 = [];
  while (줄.length) {
    const [alo, ahi, blo, bhi] = 줄.pop();
    const [i, j, k] = 가장긴(alo, ahi, blo, bhi);
    if (!k) continue;
    덩이.push([i, j, k]);
    if (alo < i && blo < j) 줄.push([alo, i, blo, j]);
    if (i + k < ahi && j + k < bhi) 줄.push([i + k, ahi, j + k, bhi]);
  }
  덩이.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const 합친 = [];
  for (const [i, j, k] of 덩이) {
    const 앞 = 합친[합친.length - 1];
    if (앞 && 앞[0] + 앞[2] === i && 앞[1] + 앞[2] === j) 앞[2] += k;
    else 합친.push([i, j, k]);
  }
  return 합친;
}
const 맞음비 = (a, b) => {
  const A = [...a]; const B = [...b];
  if (!A.length && !B.length) return 1;
  return (2 * 맞는덩이들(A, B).reduce((s, x) => s + x[2], 0)) / (A.length + B.length);
};
// 자막맞추기.py similarity — 원고 글과 들린 글의 닮음(0~1, 셋째 자리)
function 닮음셈(원고, 들린) {
  let 가장 = 0;
  for (const a of 읽기들(원고)) {
    for (const b of 읽기들(들린)) {
      if (!a && !b) return 1;
      가장 = Math.max(가장, 맞음비(a, b));
    }
  }
  return Math.round(가장 * 1000) / 1000;
}
// 자막맞추기.py heard_in — 낱말 가운데가 [a - pad, z + pad]에 드는 받아쓰기 낱말을 잇는다
const 들은글 = (낱말들, a, z, pad = 0.25) => (낱말들 || []).filter(([, s, e]) => a - pad <= (s + e) / 2 && (s + e) / 2 <= z + pad).map(([w]) => w).join('').trim();

// 음절 수 — 한글은 글자마다 하나, 숫자는 한자어 읽기의 글자 수, 로마자 낱말은 모음 덩어리 수(적어도 하나)
function 음절수(글) {
  const s = 소수읽기(글).replace(/\d+/g, (m) => 한자어수(Number(m)));
  const 한 = (s.match(/[가-힣]/g) || []).length;
  const 영 = (s.match(/[A-Za-z]+/g) || []).reduce((n, w) => n + Math.max(1, (w.toLowerCase().match(/[aeiouy]+/g) || []).length), 0);
  return 한 + 영;
}
const 글지문 = (글) => sha(정리글(글)).slice(0, 6);

/* ───────── 소리 ───────── */

function ffmpeg있나() {
  try { return spawnSync(FFMPEG(), ['-version'], { stdio: 'ignore' }).status === 0; } catch { return false; }
}

// 소리 파일 → 모노 Float32Array(율). 소리 줄기가 없으면 빈 배열. 시간Ms를 주면 그 안에 끝나지 않는 ffmpeg를 멈추고 던진다(마감귀의 남은 기한)
function 소리풀기(파일, 율 = 재는율, 시간Ms = null) {
  const r = spawnSync(FFMPEG(), ['-v', 'error', '-nostdin', '-i', 파일, '-vn', '-ac', '1', '-ar', String(율), '-f', 's16le', '-'], {
    maxBuffer: 1 << 31 >>> 0, stdio: ['ignore', 'pipe', 'pipe'], ...(Number.isFinite(시간Ms) ? { timeout: Math.max(1000, 시간Ms), killSignal: 'SIGKILL' } : {}),
  });
  if (r.error) throw new Error(r.error.code === 'ETIMEDOUT' ? '기한 안에 소리를 풀지 못했다' : `ffmpeg를 못 띄웠다: ${r.error.message}`);
  const 오류 = String(r.stderr || '');
  if (r.status !== 0) {
    if (/does not contain any stream|matches no streams|Output file is empty/i.test(오류)) return new Float32Array(0);
    throw new Error(`소리를 못 풀었다: ${오류.slice(-300)}`);
  }
  const b = r.stdout;
  const n = Math.floor(b.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = b.readInt16LE(i * 2) / 32768;
  return out;
}

// 모노 PCM16 wav 쓰기
function wav쓰기(파일, 표본, 율) {
  const n = 표본.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(율, 24); b.writeUInt32LE(율 * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(표본[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(파일, b);
}
const pcm16 = (표본) => {
  const b = Buffer.alloc(표본.length * 2);
  for (let i = 0; i < 표본.length; i += 1) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(표본[i] * 32767))), i * 2);
  return b;
};

// wav 머리에서 길이(초)를 읽는다 — wav가 아니거나 못 읽으면 null
function wav길이(파일) {
  try {
    const b = fs.readFileSync(파일);
    if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') return null;
    let p = 12; let 초당 = null;
    while (p + 8 <= b.length) {
      const id = b.toString('ascii', p, p + 4);
      const 크기 = b.readUInt32LE(p + 4);
      if (id === 'fmt ') 초당 = b.readUInt32LE(p + 16);
      if (id === 'data') return 초당 ? 크기 / 초당 : null;
      p += 8 + 크기 + (크기 % 2);
    }
  } catch { /* 아래 */ }
  return null;
}

const 데시벨 = (제곱평균) => 10 * Math.log10(제곱평균 + 1e-10);
function 제곱평균(x, a, z) {
  let s = 0; let n = 0;
  for (let i = Math.max(0, a); i < Math.min(x.length, z); i += 1) { s += x[i] * x[i]; n += 1; }
  return n ? s / n : null;
}
// 10ms 창 세기(dB) 배열
function 세기띠(x, 율) {
  const 창 = Math.round(율 * 0.01);
  const n = Math.floor(x.length / 창);
  const out = new Float64Array(n);
  for (let k = 0; k < n; k += 1) out[k] = 데시벨(제곱평균(x, k * 창, (k + 1) * 창));
  return out;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const 각 = (-2 * Math.PI) / len; const wr = Math.cos(각); const wi = Math.sin(각); const h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1; let ci = 0;
      for (let k = 0; k < h; k += 1) {
        const ar = re[i + k + h] * cr - im[i + k + h] * ci; const ai = re[i + k + h] * ci + im[i + k + h] * cr;
        re[i + k + h] = re[i + k] - ar; im[i + k + h] = im[i + k] - ai; re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// 구간의 2~5kHz 세기 - 150~400Hz 세기(dB). 1024점 한 창 · 반 겹침 · 한 창, 띠의 힘을 모두 더한다
function 대역재기(x, 율, a, z) {
  const N = 1024; const hop = 512;
  const 창 = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const 칸 = 율 / N;
  let 높 = 0; let 낮 = 0; let 돈 = 0;
  for (let s = Math.max(0, a); s + N <= Math.min(x.length, z) || (돈 === 0 && s < Math.min(x.length, z)); s += hop) {
    const re = new Float64Array(N); const im = new Float64Array(N);
    for (let i = 0; i < N; i += 1) re[i] = (s + i < Math.min(x.length, z) ? x[s + i] : 0) * 창[i];
    fft(re, im);
    for (let k = 1; k < N / 2; k += 1) {
      const f = k * 칸; const p = re[k] * re[k] + im[k] * im[k];
      if (f >= 2000 && f <= 5000) 높 += p;
      else if (f >= 150 && f <= 400) 낮 += p;
    }
    돈 += 1;
    if (s + N > Math.min(x.length, z)) break;
  }
  if (!돈 || 낮 <= 1e-12) return null;
  return 10 * Math.log10((높 + 1e-12) / 낮);
}

/* ───────── 컷표와 줄 ───────── */

// 컷표 detail의 컷 구간(영상관문판.py 컷시간과 같은 셈) → [{ 컷, 시작, 끝 }]
function 컷구간들(표) {
  if (!표 || !Array.isArray(표.detail)) return [];
  const d = 표.detail;
  const 시작표 = {};
  for (const r of Array.isArray(표.seq) ? 표.seq : []) if (Array.isArray(r) && r.length > 1 && Number.isFinite(Number(r[1]))) 시작표[String(r[0])] = Number(r[1]);
  const t값 = (x) => (x && Number.isFinite(Number(x.t)) ? Number(x.t) : 시작표[String(x && x.cut)] ?? null);
  const out = [];
  d.forEach((x, i) => {
    const t = t값(x);
    let dur = x && Number.isFinite(Number(x.dur)) ? Number(x.dur) : null;
    if (dur === null && t !== null) {
      const 다음 = i + 1 < d.length ? t값(d[i + 1]) : (Number(표.end) || null);
      dur = 다음 !== null ? 다음 - t : null;
    }
    if (t !== null && dur) out.push({ 컷: String(x.cut), 시작: t, 끝: t + dur });
  });
  return out;
}
const 든컷 = (구간들, 가운데) => (구간들.find((c) => c.시작 <= 가운데 && 가운데 < c.끝) || {}).컷 || null;

// 컷연속성검사.py _따옴표 · _대신말 · _말인가와 같은 셈
const 따옴표 = /[「『“"]([^」』”"\n]{1,80})[」』”"]/g;
const 대신말 = /(?:as (?:if|though) (?:to say|saying)|like saying)\W{0,3}$/i;
const 감탄음절 = new Set('허흠음아어오응헉휴하호히후에으엇앗쯧쳇흥핫헤읏윽악와엉잉');
function 말인가(s) {
  const 글자 = String(s).replace(/[^가-힣A-Za-zÀ-ỹ]/g, '');
  if ([...글자].length < 2) return false;
  return !(/^[가-힣]+$/.test(글자) && [...글자].every((c) => 감탄음절.has(c)));
}
// 받아쓰기 토막이 말인가 — 두 글자 넘는 말, 또는 감탄음(음 · 아 · 어…)이 아닌 한 글자 말(「네.」 「예」 — GD5)
function 말토막인가(글) {
  const 정 = 정리글(글);
  return 말인가(글) || 정.length >= 2 || (정.length === 1 && !감탄음절.has(정));
}
// 따옴표 안의 한 글자 대사 — 감탄음(음 · 어 · 아…)이 아닌 한 글자 말(「네.」 「예」 「왜?」 「뭐」)과 대답 「응」은 원고 대사다(GPT 6.2 재검수 GC6)
const 한글자대답 = new Set(['응']);
function 한글자말인가(s) {
  const 글자 = [...String(s).replace(/[^가-힣A-Za-zÀ-ỹ]/g, '')];
  return 글자.length === 1 && /^[가-힣]$/.test(글자[0]) && (!감탄음절.has(글자[0]) || 한글자대답.has(글자[0]));
}
function 따옴말들(글) {
  const s = String(글 || '');
  const out = [];
  for (const m of s.matchAll(따옴표)) {
    if (대신말.test(s.slice(Math.max(0, m.index - 24), m.index))) continue;
    if (말인가(m[1]) || 한글자말인가(m[1])) out.push(m[1].trim());
  }
  return out;
}

function srt읽기(글) {
  const out = [];
  for (const 덩이 of String(글).replace(/^﻿/, '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const 줄 = 덩이.split('\n').map((x) => x.trim()).filter(Boolean);
    const i = 줄.findIndex((x) => /-->/.test(x));
    if (i < 0) continue;
    const 초 = (t) => { const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(t); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(`0.${m[4]}`) : null; };
    const [a, z] = 줄[i].split('-->').map(초);
    const 글줄 = 줄.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (글줄) out.push({ 글: 글줄, 컷: null, 힌트: a !== null && z !== null ? [a, z] : null });
  }
  return out;
}
// 줄 파일(.srt · .json · 그 밖은 한 줄에 대사 하나) → [{ 글, 컷, 힌트 }]
function 줄파일읽기(파일) {
  const 글 = fs.readFileSync(파일, 'utf8');
  if (/\.srt$/i.test(파일)) return srt읽기(글);
  if (/\.json$/i.test(파일)) {
    const j = JSON.parse(글.replace(/^﻿/, ''));
    const 목록 = Array.isArray(j) ? j : Array.isArray(j && j.lines) ? j.lines : Array.isArray(j && j.줄) ? j.줄 : [];
    return 목록.map((x) => (typeof x === 'string' ? { 글: x, 컷: null, 힌트: null }
      : x && typeof x === 'object' ? { 글: String(x.글 ?? x.text ?? ''), 컷: x.컷 || x.cut ? String(x.컷 || x.cut) : null, 힌트: null } : null))
      .filter((x) => x && x.글.trim());
  }
  return 글.replace(/^﻿/, '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#')).map((x) => ({ 글: x, 컷: null, 힌트: null }));
}

/* 줄을 얻는다 → { 길, 줄: [{ 글, 컷, 힌트 }], 알림 }. 길이 「받아쓰기」면 줄은 비어 있고 받아쓰기 토막으로 채운다. */
function 줄얻기({ 표 = null, 편 = null, 자막 = null, 줄파일 = null } = {}) {
  const 알림 = [];
  // 인자로 준 줄 파일이 0줄이면 멈춘다 — 빈 파일이 컷표 원고를 조용히 덮어 편 빠르기 통과 · 끝 코드 0을 내지 않게(GD6)
  if (자막) {
    const 줄 = srt읽기(fs.readFileSync(자막, 'utf8'));
    if (!줄.length) throw new Error(`--자막으로 준 파일에서 줄을 하나도 읽지 못했다: ${path.basename(String(자막))}`);
    return { 길: '인자 --자막', 줄, 알림 };
  }
  if (줄파일) {
    const 줄 = 줄파일읽기(줄파일);
    if (!줄.length) throw new Error(`--줄로 준 파일에서 줄을 하나도 읽지 못했다: ${path.basename(String(줄파일))}`);
    return { 길: '인자 --줄', 줄, 알림 };
  }
  const 소리 = 표 && 표.소리 && typeof 표.소리 === 'object' ? 표.소리 : {};
  const 원고 = (Array.isArray(소리.원고) ? 소리.원고 : []).map((x) => {
    if (Array.isArray(x) && x.length >= 2 && typeof x[0] === 'string' && typeof x[x.length - 1] === 'string') return { 글: x[x.length - 1], 컷: x[0], 힌트: null };
    if (x && typeof x === 'object' && !Array.isArray(x) && typeof x.글 === 'string') return { 글: x.글, 컷: typeof x.컷 === 'string' ? x.컷 : null, 힌트: null };
    return null;
  }).filter((x) => x && x.글.trim());
  if (원고.length) return { 길: '원고', 줄: 원고, 알림 };
  if (typeof 소리.줄파일 === 'string' && 소리.줄파일.trim()) {
    const f = path.resolve(편 || '.', 소리.줄파일);
    try {
      const 줄 = 줄파일읽기(f);
      if (줄.length) return { 길: '줄파일', 줄, 알림 };
      알림.push('소리.줄파일에 줄이 없다');
    } catch (e) { 알림.push(`소리.줄파일을 못 읽었다(${e.code || e.message})`); }
  }
  const 따옴 = [];
  for (const d of (표 && Array.isArray(표.detail) ? 표.detail : [])) {
    for (const 말 of 따옴말들(d && d.소리)) 따옴.push({ 글: 말, 컷: d.cut ? String(d.cut) : null, 힌트: null });
  }
  if (따옴.length) return { 길: '따옴표', 줄: 따옴, 알림 };
  return { 길: '받아쓰기', 줄: [], 알림 };
}

// 줄들에 이름을 붙인다(차례대로, 같은 컷 · 같은 글이면 몇 번째를 센다)
function 이름짓기(줄들) {
  const 셈 = new Map();
  for (const z of 줄들) {
    const 컷 = z.컷 || '컷없음';
    const 지 = 글지문(z.글);
    const k = `${컷}\0${지}`;
    const n = (셈.get(k) || 0) + 1;
    셈.set(k, n);
    z.이름 = `귀-${컷}-${지}-${n}`;
  }
  return 줄들;
}

/* ───────── 구간 ───────── */

// 낱말 [[글, 시작, 끝]] → 글자 줄(정리한 글자마다 고르게 나눈 시각 t0 · t1, 그 글자가 든 낱말의 시작 · 끝 w0 · w1)
function 글자시각(낱말들, 참고 = '') {
  const R = []; const t0 = []; const t1 = []; const w0 = []; const w1 = [];
  const ws = 낱말들 || [];
  for (const [k, [w, s, e]] of ws.entries()) {
    const cs = [...수맞춤(w, 참고, { 앞: ws[k - 1] ? ws[k - 1][0] : '', 뒤: ws[k + 1] ? ws[k + 1][0] : '' })];
    cs.forEach((ch, i) => { R.push(ch); t0.push(s + ((e - s) * i) / cs.length); t1.push(s + ((e - s) * (i + 1)) / cs.length); w0.push(s); w1.push(e); });
  }
  return { R, t0, t1, w0, w1 };
}
// 원고 줄들 → 글자 줄과 글자마다 [줄 번호, 낱말 번호], 줄마다 고른 읽기(낱말을 빈칸으로 이은 글 — 빠르기의 음절을 이 읽기로 센다, GC9).
// 숫자가 든 낱말은 맞은편(참고) 글에 맞는 읽기로 편다(수맞춤 — 같은 줄의 앞뒤 낱말을 문맥으로)
function 원고글자(줄들, 참고 = '') {
  const S = []; const 임자 = []; const 읽기 = [];
  줄들.forEach((z, zi) => {
    const 토큰 = String(z.글).split(/\s+/).filter(Boolean);
    const 읽은 = 토큰.map((tk, ti) => {
      const r = 수맞춤(tk, 참고, { 앞: 토큰[ti - 1] || '', 뒤: 토큰[ti + 1] || '' });
      for (const ch of r) { S.push(ch); 임자.push([zi, ti]); }
      // 숫자 꼴 그대로 고른 읽기(0.5배 → 05배)는 소수점을 잃었으니 원 낱말로 센다(GD4)
      return /\d/.test(tk) ? (/\d/.test(r) && /\d\.\d/.test(tk) ? tk : r) : tk;
    });
    읽기.push(읽은.join(' '));
  });
  return { S, 임자, 읽기 };
}
function 짝짓기(S, R) {
  const 짝 = new Array(S.length).fill(null);
  for (const [i, j, n] of 맞는덩이들(S, R)) for (let k = 0; k < n; k += 1) 짝[i + k] = j + k;
  return 짝;
}

/* 줄마다 구간을 맞춘다 → [{ 시작, 끝, 길, 못맞춤, 고침: [글], 받아쓰기: [a, z] | null, 첫낱말빠짐, 끝낱말빠짐, 음절 }].
 * 정렬낱말이 있으면 정렬기 시각이 바탕이고 받아쓰기는 줄의 가장자리를 확인한다. 받아들이신 편의 참 자리로 잰 두 도구의 버릇(설정 「구간」의 근거)이 이렇다.
 *   정렬기는 줄 안의 시각이 정확하지만(줄 시작 오차 0.1초 안) 긴 쉼 옆의 가장자리 낱말을 쉼 건너편으로 옮기거나 늘린다 — 끝은 늦게만, 시작은 이르게만 크게 틀린다.
 *   받아쓰기는 줄의 끝을 0.2초 안팎으로 짚지만 첫 낱말을 앞 쉼 쪽으로 당긴다 — 시작이 이르게만 틀린다(가운데 0.3~0.5초, 1초 넘게도).
 * 그래서 ① 정렬기 시작이 받아쓰기의 첫 낱말 시작보다 정렬이른허용초 넘게 이르면 받아쓰기 시작을, ② 정렬기 끝이 받아쓰기의 끝 낱말 끝보다 정렬늦은허용초 넘게
 *   늦으면 받아쓰기 끝을 쓰고 「고침」에 적는다. 받아쓰기 시작이 더 이른 것은 받아쓰기의 버릇이라 정렬기를 그대로 쓴다.
 * 못 맞춤: 줄 글자 가운데 맞은 몫이 받아쓰기최소맞음보다 작음(그쪽이 줄을 찾지 못함) · 두 쪽이 줄을 댄 자리의 겹침(짧은 쪽 기준)이 겹침최소 아래 ·
 *   정렬기 끝이 받아쓰기 끝보다 정렬끝이른한계초 넘게 이름 · 받아쓰기가 듣지 못한 가장자리 낱말이 길게 늘어짐(글자마다 가장자리글자초 + 가장자리덧초 넘음) ·
 *   고친 구간 안에 줄안빈자리초 넘는 빈 자리 · 구간이 0.05초 이하이거나 빠르기한계(음절/초)를 넘게 짧음.
 * 정렬낱말이 null이면 받아쓰기 시각만 쓴다(시작이 이르게 틀리는 시각이라 재기는 그 편의 빠르기 · 잘림 · 크기 · 대역을 숫자만 보인다). */
// 빠르기 음절을 셀 줄 읽기 — 정렬기 쪽 읽기를 바탕으로, 원고 숫자 낱말만 받아쓰기가 들은 한글 발음이 있으면 그 읽기로 바꾼다(GPT 검수 GC2).
// 정렬기 읽기에 숫자가 그대로 남았거나(정렬기가 「5개」를 그대로 냄), 정렬기 글에 없는 기본(한자어) 읽기로 폈는데 받아쓰기 글에는 받아쓰기 읽기가 있을 때다.
function 숫자읽기고름(정읽기, 받읽기, 정글 = '', 받글 = '') {
  const 정 = String(정읽기 || '').split(' ');
  const 받 = String(받읽기 || '').split(' ');
  if (정.length !== 받.length) return 정읽기;
  return 정.map((t, i) => {
    const b = 받[i];
    if (t === b || !b || /\d/.test(b)) return t;
    if (/\d/.test(t)) return b;
    if (!정글.includes(t) && 받글.includes(b)) return b;
    return t;
  }).join(' ');
}
function 구간맞추기({ 줄들, 받아쓴낱말, 정렬낱말 = null, 설정구간 = {} }) {
  const 최소 = Number(설정구간.받아쓰기최소맞음 ?? 0.5);
  const 이른 = Number(설정구간.정렬이른허용초 ?? 0.3);
  const 늦은 = Number(설정구간.정렬늦은허용초 ?? 0.3);
  const 끝이른 = Number(설정구간.정렬끝이른한계초 ?? 0.5);
  const 겹침최소 = Number(설정구간.겹침최소 ?? 0.3);
  const 빈자리 = Number(설정구간.줄안빈자리초 ?? 1.5);
  const 늘어짐글자 = Number(설정구간.가장자리글자초 ?? 0.5);
  const 늘어짐덧 = Number(설정구간.가장자리덧초 ?? 0.5);
  const 빠르기한계 = Number(설정구간.빠르기한계 ?? 15);
  // 숫자는 맞은편 글에 맞는 읽기로 편다 — 원고 「5000명」과 받아 적은 「오천 명」, 받아 적은 「3개」와 원고 「세 개」(GD2).
  // 받아쓰기 쪽과 정렬기 쪽이 서로 다른 읽기를 고를 수 있어 원고 글자 줄을 쪽마다 따로 짓는다
  const 원고참고 = 정리글(줄들.map((z) => z.글).join(' '));
  const 받 = 글자시각(받아쓴낱말 || [], 원고참고);
  const 받원 = 원고글자(줄들, 받.R.join(''));
  const 받짝 = 짝짓기(받원.S, 받.R);
  const 정 = 정렬낱말 ? 글자시각(정렬낱말, 원고참고) : null;
  const 정원 = 정 ? 원고글자(줄들, 정.R.join('')) : null;
  const 정짝 = 정 ? 짝짓기(정원.S, 정.R) : null;
  const 줄글자 = (원, zi) => { const out = []; for (let i = 0; i < 원.S.length; i += 1) if (원.임자[i][0] === zi) out.push(i); return out; };
  return 줄들.map((z, zi) => {
    const idx = 줄글자(받원, zi);
    const 토큰수 = String(z.글).split(/\s+/).filter(Boolean).length;
    // 빠르기의 음절은 구간을 맞춘 쪽이 고른 읽기로 센다 — 원고 「5개」를 「다섯 개」로 맞췄으면 3음절이다(GPT 6.2 재검수 GC9)
    // 정렬기가 숫자 표기(5개)를 그대로 두면 정원의 읽기에 숫자가 남아 한자어(오개, 2음절)로 세어진다 — 받아쓰기가 실제 발음(다섯 개)을 들었으면
    // 그 낱말은 받원의 읽기로 센다(GPT 검수 GC2). 정원 · 받원의 읽기는 같은 원고 토큰을 빈칸으로 이은 글이라 낱말 차례가 같다
    const 줄음절 = 음절수(정원 ? 숫자읽기고름(정원.읽기[zi], 받원.읽기[zi], 정.R.join(''), 받.R.join('')) : 받원.읽기[zi]);
    const 기본 = { 시작: null, 끝: null, 길: 정 ? '정렬기' : '받아쓰기', 못맞춤: null, 고침: [], 받아쓰기: null, 첫낱말빠짐: false, 끝낱말빠짐: false, 음절: 줄음절 };
    if (!idx.length) return { ...기본, 못맞춤: '견줄 글자가 없다' };
    const 받맞 = idx.filter((i) => 받짝[i] !== null);
    const 받찾음 = 받맞.length / idx.length >= 최소;
    const 받구간 = 받맞.length ? [받.t0[받짝[받맞[0]]], 받.t1[받짝[받맞[받맞.length - 1]]]] : null;
    const 토큰맞음 = (ti) => idx.some((i) => 받원.임자[i][1] === ti && 받짝[i] !== null);
    const 첫빠짐 = 토큰수 >= 2 && 받찾음 && !토큰맞음(0);
    const 끝빠짐 = 토큰수 >= 2 && 받찾음 && !토큰맞음(토큰수 - 1);
    const 덧 = { 받아쓰기: 받구간 && [반올림(받구간[0], 3), 반올림(받구간[1], 3)], 첫낱말빠짐: 첫빠짐, 끝낱말빠짐: 끝빠짐 };
    if (정) {
      const 정idx = 줄글자(정원, zi);
      const 정맞 = 정idx.filter((i) => 정짝[i] !== null);
      if (!정idx.length || 정맞.length / 정idx.length < 최소) return { ...기본, ...덧, 못맞춤: '정렬기가 줄을 맞추지 못했다' };
      if (!받찾음) return { ...기본, ...덧, 못맞춤: '받아쓰기가 그 줄을 찾지 못했다' };
      let a = 정.t0[정짝[정맞[0]]]; let e = 정.t1[정짝[정맞[정맞.length - 1]]];
      // 두 쪽이 줄을 댄 자리가 겹치는가(짧은 쪽 기준) — 서로 다른 자리에 댔으면 어느 쪽도 믿지 않는다
      const 받줄 = [받.w0[받짝[받맞[0]]], 받.w1[받짝[받맞[받맞.length - 1]]]];
      const 겹침 = Math.max(0, Math.min(e, 받줄[1]) - Math.max(a, 받줄[0])) / Math.max(1e-6, Math.min(e - a, 받줄[1] - 받줄[0]));
      if (겹침 < 겹침최소) return { ...기본, ...덧, 못맞춤: `정렬기와 받아쓰기가 줄을 다른 자리에 댔다(겹침 ${Math.round(겹침 * 100)}%)` };
      // 줄의 정렬기 낱말 [시작, 끝, 글자 수](토큰 차례)와 받아쓰기가 들은 가장자리 낱말의 시각
      const 낱말들 = [];
      for (let ti = 0; ti < 토큰수; ti += 1) { const cs = 정맞.filter((i) => 정원.임자[i][1] === ti); if (cs.length) 낱말들.push([정.w0[정짝[cs[0]]], 정.w1[정짝[cs[cs.length - 1]]], cs.length]); }
      const 첫받 = 받맞.filter((i) => 받원.임자[i][1] === 0); const 끝받 = 받맞.filter((i) => 받원.임자[i][1] === 토큰수 - 1);
      const 받첫 = 첫받.length ? 받.w0[받짝[첫받[0]]] : null;
      const 받끝 = 끝받.length ? 받.w1[받짝[끝받[끝받.length - 1]]] : null;
      const 늘어진 = (w) => w && w[1] - w[0] > 늘어짐글자 * w[2] + 늘어짐덧;
      const 고침 = [];
      if (받첫 !== null) {
        if (받첫 - a > 이른) { 고침.push(`시작을 받아쓰기로(정렬기가 ${(받첫 - a).toFixed(2)}초 이름)`); a = 받첫; }
      } else if (늘어진(낱말들[0])) {
        return { ...기본, ...덧, 못맞춤: `받아쓰기에 없는 첫 낱말을 정렬기가 ${(낱말들[0][1] - 낱말들[0][0]).toFixed(2)}초로 늘렸다` };
      }
      if (받끝 !== null) {
        if (e - 받끝 > 늦은) { 고침.push(`끝을 받아쓰기로(정렬기가 ${(e - 받끝).toFixed(2)}초 늦음)`); e = 받끝; } else if (받끝 - e > 끝이른) return { ...기본, ...덧, 못맞춤: `정렬기 끝이 받아쓰기보다 ${(받끝 - e).toFixed(2)}초 이르다` };
      } else if (늘어진(낱말들[낱말들.length - 1])) {
        const w = 낱말들[낱말들.length - 1];
        return { ...기본, ...덧, 못맞춤: `받아쓰기에 없는 끝 낱말을 정렬기가 ${(w[1] - w[0]).toFixed(2)}초로 늘렸다` };
      }
      if (!(e - a > 0.05)) return { ...기본, ...덧, 못맞춤: '구간이 너무 짧다' };
      let 빈 = 0;
      for (let k = 1; k < 낱말들.length; k += 1) 빈 = Math.max(빈, Math.min(e, 낱말들[k][0]) - Math.max(a, 낱말들[k - 1][1]));
      if (빈 > 빈자리) return { ...기본, ...덧, 못맞춤: `줄 안에 ${빈.toFixed(2)}초의 빈 자리가 있다` };
      if (줄음절 / (e - a) > 빠르기한계) return { ...기본, ...덧, 못맞춤: `구간이 글자 수에 견줘 너무 짧다(${(줄음절 / (e - a)).toFixed(1)}음절/초)` };
      return { ...기본, ...덧, 시작: 반올림(a, 3), 끝: 반올림(e, 3), 고침 };
    }
    if (!받찾음) return { ...기본, ...덧, 못맞춤: '받아쓰기가 그 줄을 찾지 못했다' };
    const [a, e] = 받구간;
    if (!(e - a > 0.05)) return { ...기본, ...덧, 못맞춤: '구간이 너무 짧다' };
    // 받아쓰기 시각은 맞은 글자의 처음부터 끝까지라 그 사이 글자의 음절만 센다
    const 몫 = (idx.indexOf(받맞[받맞.length - 1]) - idx.indexOf(받맞[0]) + 1) / idx.length;
    return { ...기본, ...덧, 시작: 반올림(a, 3), 끝: 반올림(e, 3), 음절: 음절수(받원.읽기[zi]) * 몫 };
  });
}

// 줄 구간에 앞뒤로 붙일 길이 — 0.25초까지(잰 구간의 끝이 참 자리보다 0.23초까지 일렀다), 이웃 줄과의 틈의 절반까지, 소리 밖으로는 나가지 않는다
function 붙이기(구간들, 길이초, 붙임 = 0.25) {
  const 차례 = 구간들.map((g, i) => ({ g, i })).filter((x) => x.g.시작 !== null).sort((a, b) => a.g.시작 - b.g.시작);
  const out = 구간들.map(() => null);
  차례.forEach(({ g, i }, k) => {
    const 앞 = k > 0 ? 차례[k - 1].g.끝 : null;
    const 뒤 = k + 1 < 차례.length ? 차례[k + 1].g.시작 : null;
    const 앞붙임 = Math.min(붙임, 앞 === null ? g.시작 : Math.max(0, (g.시작 - 앞) / 2), g.시작);
    const 뒤붙임 = Math.min(붙임, 뒤 === null ? Math.max(0, 길이초 - g.끝) : Math.max(0, (뒤 - g.끝) / 2));
    out[i] = [반올림(g.시작 - 앞붙임, 3), 반올림(Math.min(길이초, g.끝 + 뒤붙임), 3)];
  });
  return out;
}

/* 정렬기에 넣을 토막을 나눈다(한 번에 한번초까지) — 경계마다 끝 쪽 찾을초×2 안에서 가장 조용한 10ms 창(피할 구간 밖을 먼저)을 고른다.
 * 세기: 10ms 창 dB 배열, 피할: [[a, z]] 받아쓰기 줄 구간 → [[시작, 끝]] */
function 나눌자리(세기, 길이초, { 한번초 = 300, 찾을초 = 20, 피할 = [] } = {}) {
  const 토막 = [];
  let 앞 = 0;
  while (길이초 - 앞 > 한번초) {
    const 끝쪽 = 앞 + 한번초 - 0.05;
    const 처음 = Math.max(앞 + 1, 끝쪽 - 찾을초 * 2);
    let 고른 = null; let 고른값 = Infinity; let 고른피함 = true;
    for (let k = Math.ceil(처음 * 100); k <= Math.floor(끝쪽 * 100) && k < 세기.length; k += 1) {
      const t = k / 100;
      const 피함 = 피할.some(([a, z]) => a <= t && t <= z);
      if ((고른피함 && !피함) || (피함 === 고른피함 && 세기[k] < 고른값)) { 고른 = t; 고른값 = 세기[k]; 고른피함 = 피함; }
    }
    if (고른 === null) 고른 = 끝쪽;
    토막.push([앞, 고른]);
    앞 = 고른;
  }
  토막.push([앞, 길이초]);
  return 토막;
}

/* ───────── 기계 값 ───────── */

/* 소리 하나와 줄 목록 → 줄마다 기계 값. 소리는 파일 경로나 { 표본, 율 }. 줄: { 이름, 글, 시작, 끝, 음절?, 첫낱말빠짐?, 끝낱말빠짐? }(초, 붙이기 전).
 * 경계들은 소리 토막의 경계(컷 경계 초) — 파일 처음과 끝은 늘 든다. 낱말들은 받아쓰기 [[낱말, 시작, 끝]](없으면 닮음 null).
 * 원고있음이 거짓이면(받아 적은 글로 얻은 줄) 닮음과 첫 · 끝 낱말 빠짐을 재지 않는다. */
function 기계값재기(소리, 줄들, { 낱말들 = null, 경계들 = [], 원고있음 = true } = {}) {
  const { 표본: x, 율 } = typeof 소리 === 'string' ? { 표본: 소리풀기(소리, 재는율), 율: 재는율 } : 소리;
  const 길이초 = x.length / 율;
  const 띠 = 세기띠(x, 율);
  const 칸 = (t) => Math.max(0, Math.min(띠.length - 1, Math.floor(t * 100)));
  const 모든경계 = [0, 길이초, ...경계들.filter((b) => Number.isFinite(b))];
  const 구간들 = 줄들.filter((z) => z.시작 != null && z.끝 != null).map((z) => [z.시작 - 0.1, z.끝 + 0.1]);
  const 말밖 = (t) => !구간들.some(([a, z]) => a <= t && t <= z);
  return 줄들.map((z) => {
    const a = z.시작; const e = z.끝;
    const 표 = { 이름: z.이름, 값: Object.fromEntries(기계항목.map((k) => [k, null])), 들은글: null, 잘림근거: [] };
    if (a == null || e == null || !(e > a) || !띠.length) return 표;
    const 줄띠 = Array.from(띠.slice(칸(a), Math.max(칸(a) + 1, 칸(e))));
    const 가운데세기 = 가운데값(줄띠);
    표.값.빠르기 = 반올림((z.음절 ?? 음절수(z.글)) / (e - a), 2);
    // 잘림: 첫 · 끝 낱말이 받아쓰기에 빠졌거나, 줄의 시작 · 끝이 소리 토막 경계에 붙었는데 그 자리 30ms가 이미 말의 세기(가운데값 - 12dB 위)다
    const 처음세기 = Math.max(...Array.from(띠.slice(칸(a), 칸(a) + 3)));
    const 끝세기 = Math.max(...Array.from(띠.slice(Math.max(0, 칸(e) - 3), Math.max(1, 칸(e)))));
    const 경계붙음 = (t) => 모든경계.some((b) => Math.abs(t - b) <= 0.06);
    const 첫 = []; const 끝 = [];
    if (원고있음 && z.첫낱말빠짐) 첫.push('첫 낱말이 받아쓰기에 없다');
    if (경계붙음(a) && 처음세기 >= 가운데세기 - 12) 첫.push('시작이 소리 토막 경계에 붙어 있다');
    if (원고있음 && z.끝낱말빠짐) 끝.push('끝 낱말이 받아쓰기에 없다');
    if (경계붙음(e) && 끝세기 >= 가운데세기 - 12) 끝.push('끝이 소리 토막 경계에 붙어 있다');
    표.값.첫머리잘림 = 첫.length ? 1 : 0;
    표.값.말끝잘림 = 끝.length ? 1 : 0;
    표.잘림근거 = [...첫.map((s) => `첫머리: ${s}`), ...끝.map((s) => `말끝: ${s}`)];
    // 말과 곡의 크기 차: 줄 구간 - 앞뒤 말 없는 자리(1.5초 안, 모자라면 4초 안, 0.2초 이상)
    const 줄세기 = 데시벨(제곱평균(x, Math.round(a * 율), Math.round(e * 율)));
    let 바탕 = null;
    for (const 범위 of [1.5, 4]) {
      let s = 0; let n = 0;
      for (const [p, q] of [[a - 범위, a], [e, e + 범위]]) {
        for (let k = 칸(Math.max(0, p)); k < 칸(Math.min(길이초, q)); k += 1) {
          if (!말밖(k / 100 + 0.005)) continue;
          const v = 제곱평균(x, Math.round(k * 0.01 * 율), Math.round((k + 1) * 0.01 * 율));
          if (v !== null) { s += v; n += 1; }
        }
      }
      if (n >= 20) { 바탕 = 데시벨(s / n); break; }
    }
    표.값.크기차 = 바탕 === null ? null : 반올림(줄세기 - 바탕, 1);
    표.값.대역 = 반올림(대역재기(x, 율, Math.round(a * 율), Math.round(e * 율)), 1);
    if (낱말들) {
      표.들은글 = 들은글(낱말들, a, e);
      if (원고있음) 표.값.닮음 = 닮음셈(z.글, 표.들은글);
    }
    return 표;
  });
}

/* ───────── 받아쓰기 · 정렬기(파이썬) ───────── */

const 파이썬일 = String.raw`
import json, os, sys
일 = json.load(open(sys.argv[1], encoding="utf-8"))
sys.path.insert(0, 일["도구"])
나감 = {}
if 일.get("받아쓰기"):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    import 자막맞추기 as z
    q = 일["받아쓰기"]
    segs, info = z.whisper(q["모델"]).transcribe(q["소리"], language=q.get("언어") or None, beam_size=5, vad_filter=False, word_timestamps=True, condition_on_previous_text=False)
    나감["토막"] = [{"글": s.text.strip(), "시작": round(float(s.start), 3), "끝": round(float(s.end), 3),
                    "낱말": [[w.word, round(float(w.start), 3), round(float(w.end), 3)] for w in (s.words or [])]} for s in segs]
    나감["언어"] = getattr(info, "language", None)
if 일.get("정렬") is not None:
    import 대본정렬
    if not 대본정렬.깔렸나():
        나감["정렬"] = None
        나감["정렬까닭"] = "정렬기가 안 깔렸다"
    else:
        r = 대본정렬.맞추기(일["정렬"])
        나감["정렬"] = [[[x["글"], x["시작"], x["끝"]] for x in q["낱말"]] for q in r]
        나감["정렬모델"] = r[0].get("모델") if r else None
with open(일["출력"], "w", encoding="utf-8") as f:
    json.dump(나감, f, ensure_ascii=False)
`;
function 파이썬부르기(일, 시간Ms) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-마감귀-py-'));
  try {
    const 일파일 = path.join(방, '일.json');
    const 출력 = path.join(방, '나감.json');
    fs.writeFileSync(일파일, JSON.stringify({ ...일, 도구: __dirname, 출력 }), 'utf8');
    const r = spawnSync(파이썬(), ['-I', '-X', 'utf8', '-', 일파일], { input: 파이썬일, encoding: 'utf8', timeout: Math.max(1000, 시간Ms), maxBuffer: 1 << 26 });
    if (r.error) throw new Error(r.error.code === 'ETIMEDOUT' ? '기한 안에 끝나지 않았다' : `파이썬을 못 띄웠다: ${r.error.message}`);
    if (r.status !== 0 || !fs.existsSync(출력)) throw new Error(String(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' ').slice(-300) || `끝 코드 ${r.status}`);
    return JSON.parse(fs.readFileSync(출력, 'utf8'));
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
}
const 기본받아쓰기 = async ({ 소리, 모델, 언어, 시간Ms }) => 파이썬부르기({ 받아쓰기: { 소리, 모델, 언어 } }, 시간Ms);
const 기본정렬기 = async ({ 조각, 시간Ms }) => 파이썬부르기({ 정렬: 조각 }, 시간Ms);

// 최종본검사가 쓰는 받아쓰기 낱말 파일 — 원본 지문(source_sha256)이 최종본과 맞는 항목만 → { 낱말, 토막 } | null
function 낱말파일찾기(영상, 영상지문) {
  const v = path.resolve(영상);
  const 후보 = [v.replace(/\.[^.\\/]+$/, '') + '.words.json', `${v}.words.json`, path.join(path.dirname(v), 'final-asr.json')];
  if (path.basename(path.dirname(v)) === 'out') 후보.push(path.join(path.dirname(path.dirname(v)), 'final-asr.json'));
  const 낱말뽑기 = (e) => {
    const 꼴 = (w) => [String(w.word ?? w.w ?? w.text ?? ''), Number(w.start ?? w.s), Number(w.end ?? w.e)];
    const 토막 = Array.isArray(e.segments) ? e.segments.map((s) => ({ 글: String(s.text || '').trim(), 낱말: (s.words || []).map(꼴).filter((x) => Number.isFinite(x[1]) && Number.isFinite(x[2])) })) : null;
    const 낱말 = Array.isArray(e.words) ? e.words.map(꼴).filter((x) => Number.isFinite(x[1]) && Number.isFinite(x[2])) : (토막 || []).flatMap((s) => s.낱말);
    return 낱말.length ? { 낱말, 토막 } : null;
  };
  for (const f of [...new Set(후보)]) {
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { continue; }
    const 항목들 = Array.isArray(j) ? j : j && typeof j === 'object' ? [j, ...Object.values(j).filter((x) => x && typeof x === 'object')] : [];
    for (const e of 항목들.flatMap((x) => (Array.isArray(x) ? x : [x]))) {
      if (e && typeof e === 'object' && e.source_sha256 === 영상지문) {
        const r = 낱말뽑기(e);
        if (r) return { ...r, 파일: path.basename(f) };
      }
    }
  }
  return null;
}

// 받아쓰기 토막을 낱말 틈으로 묶는다(토막이 없는 낱말 파일용)
function 낱말로토막(낱말) {
  const out = [];
  for (const w of 낱말) {
    const 앞 = out[out.length - 1];
    if (앞 && w[1] - 앞.끝 < 0.6) { 앞.낱말.push(w); 앞.끝 = w[2]; } else out.push({ 낱말: [w], 시작: w[1], 끝: w[2] });
  }
  return out.map((s) => ({ ...s, 글: s.낱말.map((w) => w[0]).join('').trim() }));
}

const 언어고르기 = (줄들) => {
  const 글 = 줄들.map((z) => z.글).join(' ');
  const 한 = (글.match(/[가-힣]/g) || []).length; const 영 = (글.match(/[A-Za-z]/g) || []).length;
  return !글.trim() ? null : 한 >= 영 ? 'ko' : 'en';
};

/* ───────── 모델의 귀 ───────── */

const 귀답틀 = Object.freeze({
  type: 'object',
  properties: {
    결과: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          파일: { type: 'string' },
          들린말: { type: 'string' },
          말투: { type: 'string', enum: [...말투들] },
          기분: { type: 'string' },
          자연스러움: { type: 'string', enum: ['자연스러움', '어색함'] },
          어색한자리: { type: 'string' },
          또렷함: { type: 'string', enum: [...또렷함들] },
          판정: { type: 'string', enum: [...귀판정들] },
          까닭: { type: 'string' },
        },
        required: ['파일', '들린말', '말투', '기분', '자연스러움', '어색한자리', '또렷함', '판정', '까닭'],
      },
    },
  },
  required: ['결과'],
});

// 마감귀의 듣기 지시문 — 원고 · 컷표 · 편 이름은 싣지 않는다(scriptText는 받지 않는다)
function 귀지시문({ names = [], 기준섞임 = true } = {}) {
  return [
    `[블라인드 말소리 검수] 현재 작업 폴더의 오디오 파일(${names.join(', ')})을 read_file 도구로 모두 직접 열어 귀로 듣고, 파일마다 따로 판정해라. 다른 도구(명령 실행, 검색 등)는 절대 쓰지 마라.`,
    '이 파일들은 영상의 최종 소리에서 대사 한 줄씩을 잘라 낸 클립이다. 배경 음악이나 효과음이 함께 들릴 수 있고, 그것만으로는 흠이 아니다.',
    기준섞임
      ? '이 중에는 멀쩡한 줄과 함께 일부러 망가뜨린 줄(먹먹하게 깎음, 빠르거나 느리게 늘임, 첫소리를 자름, 음악에 묻힘)이 하나 이상 섞여 있다.'
      : '망가진 줄이 섞여 있을 수도 있고, 모두 멀쩡할 수도 있다.',
    '파일이 서로 뒤바뀌지 않도록, 반드시 각 파일에서 실제로 들린 말을 「들린말」에 먼저 정확히 받아 적은 뒤 판정하라.',
    '- 말투: 그 줄이 어떤 말로 들리는지 "평서", "물음", "시킴", "감탄", "부름" 가운데 하나.',
    '- 기분: 목소리에서 들리는 기분을 한 낱말로.',
    '- 자연스러움: 사람이 그 자리에서 하는 말처럼 들리면 "자연스러움", 억양이 어색하거나 기계가 읽은 듯하면 "어색함". 어색하면 「어색한자리」에 어디가 어색한지 짧게 적고, 자연스러우면 빈 글.',
    '- 또렷함: 말이 또렷하면 "또렷함", 막힌 듯 먹먹하면 "먹먹함", 음악이나 바탕 소리에 말이 묻히면 "곡이나 바탕에 묻힘", 기계음 · 떨림 · 깨짐이 들리면 "기계음이나 깨짐".',
    '- 판정: 멀쩡하면 "통과", 가벼운 의심은 "확인", 사람이 듣자마자 이상하다고 느낄 흠(심한 어색함, 먹먹함, 묻힘, 깨짐, 너무 빠르거나 축 늘어짐, 첫소리나 말끝이 잘림)은 "불합격".',
    '결과에는 파일마다 한 칸씩 넣고, 「파일」에는 위 파일 이름을 그대로 적고, 「까닭」은 한국어 한 문장으로 쓴다.',
  ].join('\n');
}

/* 답 한 판 → { 대상: { 이름: 답 }, 기준: [{ id, expect, 판정, 빠짐 }] } | { error }.
 * 요청하지 않은 파일의 판정이나 같은 파일의 두 판정이 오면 그 회차를 버린다. 답에서 빠진 대상은 대상 칸에 없다(듣지 못한 것). */
function 귀답읽기(결과, fileMap = {}) {
  const list = (Array.isArray(결과) ? 결과 : []).filter((x) => x && typeof x === 'object');
  if (!list.length) return { error: '답이 비었다' };
  const 이름들 = Object.keys(fileMap);
  const 줄기 = (n) => n.replace(/\.[^.]+$/, '');
  const 찾기 = (이름) => {
    const s = String(이름 || '').trim(); const b = path.basename(s.replace(/\\/g, '/'));
    if (fileMap[s]) return s;
    if (fileMap[b]) return b;
    return 이름들.find((n) => 줄기(n) === 줄기(b)) || null;
  };
  const 들은 = new Set(); const 대상 = {}; const 기준 = [];
  for (const x of list) {
    const 이름 = 찾기(x.파일);
    if (!이름) return { error: `요청하지 않은 파일 판정이 왔다: ${String(x.파일 ?? '').slice(0, 60)}` };
    if (들은.has(이름)) return { error: `같은 파일 판정이 두 번 왔다: ${이름}` };
    들은.add(이름);
    const 답 = {
      들린말: String(x.들린말 || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      말투: 말투들.includes(x.말투) ? x.말투 : '',
      기분: String(x.기분 || '').trim().slice(0, 20),
      자연스러움: x.자연스러움 === '어색함' ? '어색함' : x.자연스러움 === '자연스러움' ? '자연스러움' : '',
      어색한자리: String(x.어색한자리 || '').trim().slice(0, 80),
      또렷함: 또렷함들.includes(x.또렷함) ? x.또렷함 : '',
      판정: 귀판정들.includes(x.판정) ? x.판정 : '확인',
      까닭: String(x.까닭 || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    };
    const 원래 = fileMap[이름];
    if (원래.ref) 기준.push({ id: 원래.id, expect: 원래.expect, 판정: 답.판정 });
    else 대상[원래.id] = 답;
  }
  for (const n of 이름들) if (!들은.has(n) && fileMap[n].ref) 기준.push({ id: fileMap[n].id, expect: fileMap[n].expect, 판정: null, 빠짐: true });
  return { 대상, 기준 };
}
// 본보기 대조 — 좋은 본보기가 통과가 아님(확인 · 불합격) · 나쁜 본보기가 통과 · 본보기 판정 빠짐이면 그 회차를 믿지 않는다.
// 좋은 본보기는 「통과」일 때만 맞다(GD10 — 멀쩡한 줄을 「확인」으로 듣는 귀는 대상 줄의 확인도 믿을 수 없다)
function 본보기검증(기준) {
  const 탈 = [];
  for (const x of 기준) {
    if (x.빠짐) 탈.push(`${x.id} 판정 빠짐`);
    else if (x.expect === 'broken' && x.판정 === '통과') 탈.push(`나쁜 본보기 ${x.id}를 통과로 들음`);
    else if (x.expect !== 'broken' && x.판정 !== '통과') 탈.push(`좋은 본보기 ${x.id}를 ${x.판정 || '판정 없음'}으로 들음`);
  }
  return 탈.length ? 탈.join(' · ') : null;
}

/* 잘라 둔 소리 파일들과 본보기로 모델의 귀 한 묶음을 듣는다. 회차를 믿을 수 없으면(본보기 어긋남 · 답 꼴) 순서를 바꿔 다시만큼 더 듣는다.
 * → { ok: true, 믿음: true, 답, 회차, 호출, 버린회차 } | { ok: true, 믿음: false, 까닭, 호출, 버린회차 } | { ok: false, 까닭, 호출 }(부르기 실패 — 다시 부르지 않는다) */
// 남은(→ ms)을 주면 부를 때마다 남은 기한(1초 아래로는 내리지 않는다)을 timeoutMs로 넘기고, 다시 부르기 전에 기한이 지났으면 { ok: false, 기한넘김: true }다
async function 귀한묶음듣기({ 대상, 본보기 = {}, 듣기, salt = '', 다시 = 1, 남은 = null }) {
  const 확장 = (f) => (path.extname(f) || '.wav').toLowerCase();
  const items = [
    ...대상.map((x) => ({ id: x.이름, path: x.파일, rel: `${x.이름}${확장(x.파일)}` })),
    ...(본보기.좋음 || []).map((b) => ({ id: `본보기${b.번호}`, path: b.파일, rel: `본보기${b.번호}${확장(b.파일)}`, ref: true, expect: 'ok' })),
    ...(본보기.나쁨 || []).map((b) => ({ id: `본보기${b.번호}`, path: b.파일, rel: `본보기${b.번호}${확장(b.파일)}`, ref: true, expect: 'broken' })),
  ];
  const 버린회차 = [];
  let 호출 = 0; let 마지막 = null;
  for (let 시도 = 0; 시도 <= 다시; 시도 += 1) {
    const s = 시도 ? `${salt ? `${salt}-` : ''}retry-${시도}` : salt;
    if (남은 && 남은() <= 0) return { ok: false, 기한넘김: true, 까닭: '기한을 넘겼다', 호출, 버린회차 };
    let r;
    try { r = await 듣기({ items, salt: s, 지시문짓기: 귀지시문, 답틀: 귀답틀, ...(남은 ? { timeoutMs: Math.max(1000, 남은()) } : {}) }); } catch (e) { r = { error: String((e && e.message) || e) }; }
    호출 += 1;
    if (!r || r.error) return { ok: false, 까닭: String((r && r.error) || '답이 없다').slice(0, 300), 호출 };
    const p = 귀답읽기(r.결과, r.fileMap);
    if (p.error) { 마지막 = { 꼴: '답 꼴', 까닭: p.error }; 버린회차.push(`답 꼴: ${p.error}`); continue; }
    const 탈 = 본보기검증(p.기준);
    if (탈) { 마지막 = { 꼴: '못 믿음', 까닭: 탈 }; 버린회차.push(`본보기 어긋남: ${탈}`); continue; }
    return { ok: true, 믿음: true, 답: p.대상, 회차: 시도 + 1, 호출, 버린회차 };
  }
  if (마지막 && 마지막.꼴 === '답 꼴') return { ok: false, 까닭: `답 꼴이 계속 틀렸다(${마지막.까닭})`.slice(0, 300), 호출, 버린회차 };
  return { ok: true, 믿음: false, 까닭: (마지막 && 마지막.까닭) || '', 호출, 버린회차 };
}

// 구독 통로 듣기 — 청취준비(계정 · 구독 설정 확인)를 지난 뒤에만 한판듣기를 부른다. 준비가 막히면 던진다(부른 쪽이 못 들음으로 받는다)
function 구독듣기만들기({ runAgy = null, 계정 = null, 고르기 = null, model = 'gemini-4-neon', thinking = 'medium', timeoutMs = 150_000 } = {}) {
  let 준비 = null;
  // 부를 때 timeoutMs(남은 기한)를 주면 한 번 부르기의 상한(timeoutMs)과 견줘 짧은 쪽을 쓴다
  return async ({ items, salt, 지시문짓기, 답틀, timeoutMs: 이번 }) => {
    if (!준비) 준비 = 관문.청취준비({ 계정, 고르기, model, thinking });
    const 시간 = Number.isFinite(이번) ? Math.max(1000, Math.min(timeoutMs, 이번)) : timeoutMs;
    return 관문.한판듣기({ ...준비, model, thinking, timeoutMs: 시간, runAgy, items, scriptText: '', salt, 지시문짓기, 답틀 });
  };
}

// 한 판 답 → 걸린 갈래(켠 갈래 묶음 안에서). 원고글이 있으면 물음표와 말투를 댄다(물음표 줄이 물음으로 안 들림 · 물음표 없는 줄이 물음으로 들림)
function 답갈래(답, { 원고글 = null, 켠 = new Set() } = {}) {
  const out = new Set();
  if (켠.has('억양')) {
    if (답.자연스러움 === '어색함') out.add('억양');
    if (원고글 !== null && 답.말투) {
      const 물음표 = /[?？]\s*["'”’」』)]*\s*$/.test(String(원고글));
      if ((물음표 && 답.말투 !== '물음') || (!물음표 && 답.말투 === '물음')) out.add('말투');
    }
  }
  if (켠.has('또렷함') && 또렷함갈래[답.또렷함]) out.add(또렷함갈래[답.또렷함]);
  if (답.판정 === '불합격' && !out.size && 켠.has('억양')) out.add('억양');
  return out;
}

/* ───────── 캐시 · 앞 회차 ───────── */

const 캐시자리 = (주어진) => 주어진 || process.env.SYNK_마감귀캐시 || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'synk', '마감귀캐시');
// 귀 판정 캐시 열쇠 — 자른 소리 · 본보기 묶음 · 모델에 원고 글(문장부호 그대로 — 끝의 「?」가 말투 판정을 바꾼다)과 켠 갈래 설정의 지문을 더한다(GD8)
const 캐시열쇠 = (소리지문, 묶음지문, 모델, 원고글 = '', 갈래지문 = '') => sha(`${소리지문}\n${묶음지문}\n${모델}\n${원고글 ?? ''}\n${갈래지문 ?? ''}`);
const 갈래지문짓기 = (갈래설정 = {}, 켠 = []) => sha(JSON.stringify([...켠].sort().map((k) => [k, 갈래설정[k] || null]))).slice(0, 16);
function 캐시읽기(자리, 열쇠) {
  try { return JSON.parse(fs.readFileSync(캐시파일(자리, 열쇠), 'utf8')); } catch { return null; }
}
// 캐시 파일 하나의 실제 이름(귀-<열쇠>.json)
const 캐시파일 = (자리, 열쇠) => path.join(자리, `귀-${열쇠}.json`);
function 캐시쓰기(자리, 열쇠, 값) {
  // 고정 이름(귀-캐시.json)만 물으면 「귀-캐시.json」 한 줄만 무시하는 규칙에 뚫린다 — 실제로 쓸 파일마다 쓰기 직전에 묻는다(GPT 6.2 재검수 GC1).
  // 막히면 쓰지 않고 던진다(받아 적은 대사 · 모델 답이 올라가지 않게). 디스크 실패 같은 다른 실패는 판정에 영향이 없어 삼킨다
  공개자리막기(캐시파일(자리, 열쇠), '마감귀 캐시');
  try { fs.mkdirSync(자리, { recursive: true }); 갈아쓰기(캐시파일(자리, 열쇠), JSON.stringify(값)); } catch { /* 캐시를 못 써도 판정은 그대로다 */ }
}

/* 받아 적은 대사 · 모델 답을 담는 파일은 제자리를 잘라 쓰지 않고 옆 임시 파일에 쓴 뒤 이름을 바꿔 갈아 끼운다(origin-261205 마감 검수 GD6).
 * 무시되는 판/귀.json이 저장소의 추적 파일과 하드링크(nlink > 1)로 묶여 있으면 writeFileSync가 그 추적 파일까지 고쳐 쓴다 — 이름 바꾸기는 이 이름만
 * 새 파일로 바꾸므로 묶인 다른 이름은 그대로다. 심볼릭 링크는 공개자리막기가 물은 실제 자리(링크를 끝까지 푼 파일)에서 갈아 끼운다. */
// 임시 파일 자리도 쓰기 전에 묻는다(origin-261205-…-close-r2 GA2) — 「귀.json」 한 파일만 .gitignore에 적힌 폴더에서는 임시 파일이 무시되지 않아,
// 쓰다가 프로세스가 죽으면 받아 적은 대사가 든 .tmp가 저장소에 남는다. 그런 자리에서는 임시 파일을 만들지 않고, 실제 파일이 무시되는 자리인지 다시 확인한 뒤
// 있던 파일을 지워 하드링크를 끊고(묶인 추적 파일은 그대로다) 새 파일로 직접 쓴다.
function 갈아쓰기(파일, 글) {
  const 실제 = 링크푼자리(path.resolve(파일));
  const 임시 = path.join(path.dirname(실제), `.${path.basename(실제)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  let 임시무시 = true;
  try { 공개자리막기(임시, '임시 파일'); } catch { 임시무시 = false; }
  if (!임시무시) {
    공개자리막기(실제, '받아 적은 대사 · 모델 답 파일');
    fs.rmSync(실제, { force: true });
    fs.writeFileSync(실제, 글, { encoding: 'utf8', flag: 'wx' });
    return;
  }
  try {
    fs.writeFileSync(임시, 글, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(임시, 실제);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* 남은 임시 파일 */ }
    throw e;
  }
}

/* 받아 적은 대사 · 모델 답 원문을 쓰는 파일(귀.json · 캐시)이 공개 Git 저장소에서 무시되지 않는 자리면 쓰지 않고 던진다(GD4).
 * 저장소 밖이면 된다. 저장소 안이면 git check-ignore로 무시되는 자리(.tmp/ · 검수/…/판/ 따위)만 된다. git이 답하지 못하면 막는다(git을 못 띄우면 위로 .git을 찾아 있으면 막는다). */
// 대상 파일이 심볼릭 링크면 끝까지 풀어 실제로 쓰일 파일을 돌려준다 — 깨진 링크도 readlink로 가리키는 자리를 따라간다(GPT 검수 GC1).
// writeFileSync는 링크를 따라 쓰므로, 무시되는 폴더 안의 귀.json이 추적 파일을 가리키면 링크 자리가 아니라 그 추적 파일을 물어야 한다.
function 링크푼자리(절대) {
  let 지금 = 절대;
  for (let 번 = 0; 번 < 40; 번 += 1) {
    let st;
    try { st = fs.lstatSync(지금); } catch { return 지금; }
    if (!st.isSymbolicLink()) {
      try { return fs.realpathSync(지금); } catch { return 지금; }
    }
    try { return fs.realpathSync(지금); } catch { /* 깨진 링크 — 한 칸씩 따라간다 */ }
    지금 = path.resolve(path.dirname(지금), fs.readlinkSync(지금));
  }
  throw new Error(`심볼릭 링크가 너무 깊다(${절대})`);
}
function 공개자리막기(파일, 무엇) {
  let 절대 = path.resolve(파일);
  try { 절대 = 링크푼자리(절대); } catch (e) { throw new Error(`${무엇}(${절대})를 쓰지 않는다 — 실제로 쓰일 자리를 풀지 못했다(${e.message})`); }
  let 있는 = path.dirname(절대);
  while (!fs.existsSync(있는) && path.dirname(있는) !== 있는) 있는 = path.dirname(있는);
  let 실있는 = 있는;
  try { 실있는 = fs.realpathSync(있는); } catch { /* 그대로 */ }
  const 실제 = path.join(실있는, path.relative(있는, 절대));
  const 막음 = (까닭) => new Error(`${무엇}(${실제})를 쓰지 않는다 — ${까닭}. 저장소 밖이나 무시되는 자리(.tmp/ · 검수/…/판/)를 준다`);
  // 물려받은 GIT_로 시작하는 변수(GIT_DIR · GIT_CEILING_DIRECTORIES 따위)를 모두 빼고 묻는다(GC5 · GA14)
  const 깃환경 = (덧 = {}) => { const e = { ...process.env, ...덧 }; for (const k of Object.keys(e)) if (k.toUpperCase().startsWith('GIT_')) delete e[k]; return e; };
  const top = spawnSync('git', ['-C', 실있는, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 20_000, env: 깃환경() });
  if (top.error) {
    for (let d = 실있는; ; d = path.dirname(d)) {
      if (fs.existsSync(path.join(d, '.git'))) throw 막음(`Git 저장소(${d}) 안인데 git을 못 띄워 무시되는 자리인지 확인하지 못했다`);
      if (path.dirname(d) === d) break;
    }
    return;
  }
  if (top.status !== 0) {
    if (/not a git repository/i.test(String(top.stderr || ''))) return;
    throw 막음(`Git 저장소 안인지 확인하지 못했다(${String(top.stderr || '').trim().slice(0, 160)})`);
  }
  const c = spawnSync('git', ['-C', 실있는, 'check-ignore', '-q', '--', 실제], { encoding: 'utf8', timeout: 20_000, env: 깃환경() });
  if (c.status === 0) return;
  if (c.status === 1) throw 막음(`공개 Git 저장소(${String(top.stdout).trim()})에서 무시되지 않는 자리라 받아 적은 대사와 모델 답이 올라갈 수 있다`);
  throw 막음(`무시되는 자리인지 확인하지 못했다(${String((c.error && c.error.message) || c.stderr || '').trim().slice(0, 160)})`);
}

// 줄을 재지 못하고 끝난 회차의 상태 — 그 귀결과에는 줄이 없어 앞 회차의 걸림을 잇지 못한다
const 못잰회차상태 = new Set(['소리 없음', '못 잼']);
// 편의 검수 폴더에서 가장 최근 귀결과.json(지금 쓰는 검수 폴더와 그 뒤 폴더는 뺀다) → 객체 | null.
// 소리 줄기가 없거나(소리 없음) 받아쓰기를 못 해(못 잼) 줄을 재지 못한 회차는 건너뛰고 그 앞의 마지막으로 잰 회차를 고른다 — 그 회차를 고르면
// 그보다 앞 회차의 편 빠르기 · 줄 걸림이 사라진다(GPT 6.2 재검수 GC7)
function 앞귀결과찾기(편, 지금검수폴더 = null) {
  const 검수 = path.join(편, '검수');
  let 이름들;
  try { 이름들 = fs.readdirSync(검수).filter((n) => /^마감_/.test(n)).sort(); } catch { return null; }
  const 지금 = 지금검수폴더 && path.resolve(path.dirname(지금검수폴더)) === path.resolve(검수) ? path.basename(지금검수폴더) : null;
  for (const n of 이름들.reverse()) {
    if (지금 && n >= 지금) continue;
    let 값;
    try { 값 = JSON.parse(fs.readFileSync(path.join(검수, n, '귀결과.json'), 'utf8')); } catch { continue; }
    if (!값 || typeof 값 !== 'object') continue;
    if (못잰회차상태.has(값.상태) && !(Array.isArray(값.줄) && 값.줄.length) && !값.편) continue;
    return { 폴더: n, ...값 };
  }
  return null;
}

/* ───────── 섞기 전 목소리 ───────── */

function 글롭정규식(무늬) {
  let s = '';
  const p = String(무늬).replace(/\\/g, '/');
  for (let i = 0; i < p.length; i += 1) {
    if (p.startsWith('**/', i)) { s += '(?:.*/)?'; i += 2; } else if (p.startsWith('**', i)) { s += '.*'; i += 1; } else if (p[i] === '*') s += '[^/]*';
    else if (p[i] === '?') s += '[^/]';
    else s += p[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${s}$`, 'i');
}
function 글롭찾기(편, 무늬들) {
  if (!무늬들 || !무늬들.length) return [];
  const 식들 = 무늬들.map(글롭정규식);
  const out = [];
  const 걷기 = (d, rel, 깊이) => {
    if (깊이 > 6) return;
    let 들 = [];
    try { 들 = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of 들) {
      if (['검수', '.git', 'node_modules'].includes(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) 걷기(path.join(d, e.name), r, 깊이 + 1);
      else if (식들.some((x) => x.test(r))) out.push(path.join(d, e.name));
    }
  };
  걷기(편, '', 0);
  return out.sort();
}
const 소리길이 = (f, 풀기) => wav길이(f) ?? (() => { try { return 풀기(f, 재는율).length / 재는율; } catch { return null; } })();

/* ───────── 재기 ───────── */

const 판정차례 = ['걸림', '걸림(다시 재지 못함)', '확인', '확인(다시 듣지 못함)', '참고', '구간 못 맞춤', '못 들음', '통과'];
// 앞 회차 귀결과의 걸림 줄에 붙었던 고칠 곳 · 고칠 법(다시 재지 못한 줄은 이번에 잰 항목이 없어 앞 회차 것을 잇는다)
const 고칠잇기 = (y) => ({ 고칠곳: (Array.isArray(y.고칠곳) ? y.고칠곳 : []).map(String), 고칠법: (Array.isArray(y.고칠법) ? y.고칠법 : []).map(String) });
const 더센 = (a, b) => (판정차례.indexOf(a) <= 판정차례.indexOf(b) ? a : b);

/* 한 편을 잰다 → { 귀(귀.json 객체), 끝코드 }. deps로 받아쓰기 · 정렬기 · 듣기(또는 runAgy · 계정) · 본보기 · 풀기 · 지금을 바꿔 끼운다. */
async function 재기({ 편, 영상, 출력 = null, 설정파일 = null, 귀없이 = false, 자막 = null, 줄파일 = null, 컷표파일 = null, 캐시 = null, 기한초 = null, deps = {} }) {
  const 지금 = typeof deps.지금 === 'function' ? deps.지금 : Date.now;
  const 시작 = 지금();
  const 설정 = 설정읽기(설정파일 || 기본설정);
  const 기한Ms = Number(기한초 ?? 설정.기한초 ?? 900) * 1000;
  const 남은Ms = () => 기한Ms - (지금() - 시작);
  // 소리 풀기(ffmpeg)에도 남은 기한을 넘긴다(GD9)
  const 풀기원 = typeof deps.풀기 === 'function' ? deps.풀기 : 소리풀기;
  const 풀기 = (f, 율) => 풀기원(f, 율, Math.max(1000, 남은Ms()));
  const 구간설정 = 설정.구간 || {};
  const 귀설정 = 설정.모델의귀 || {};
  const 모델이름 = `${귀설정.모델 || 관문.기본모델()}-${귀설정.생각 || 'medium'}`;
  const 경고 = [];
  편 = path.resolve(편);
  // 받아 적은 대사와 모델 답 원문을 쓰는 자리는 재기 전에 본다 — 공개 저장소의 무시되지 않는 자리면 멈춘다(GD4)
  const 캐시폴더 = 캐시자리(캐시);
  if (출력) 공개자리막기(path.join(출력, '귀.json'), '--출력의 귀.json');
  공개자리막기(path.join(캐시폴더, '귀-캐시.json'), '마감귀 캐시');
  공개자리막기(캐시파일(캐시폴더, '0'.repeat(64)), '마감귀 캐시');   // 실제 캐시 이름 꼴(귀-<지문>.json)도 먼저 묻는다 — 쓰기 직전에도 파일마다 다시 묻는다(GC1)
  // 컷표는 --컷표로 준 파일(판 도구가 읽은 바로 그 표)이 먼저다. 준 파일을 못 읽으면 다른 표로 재지 않고 멈춘다. 안 주면 <편>/컷표.json이고 없어도 된다
  // 읽은 컷표 파일 바이트의 sha256(컷표지문)을 귀.json에 적는다 — 싣기가 이번 판목록의 컷표지문과 견줘 옛 원고로 잰 귀를 싣지 않게(origin-261205-…-close-r2 GA14)
  let 표 = null;
  let 컷표지문 = null;
  if (컷표파일) {
    try { const 바이트 = fs.readFileSync(컷표파일); 표 = JSON.parse(바이트.toString('utf8').replace(/^﻿/, '')); 컷표지문 = sha(바이트); } catch (e) { throw new Error(`--컷표로 준 컷표를 못 읽었다: ${path.basename(String(컷표파일))}(${e.code || e.name})`); }
  } else {
    try { const 바이트 = fs.readFileSync(path.join(편, '컷표.json')); 표 = JSON.parse(바이트.toString('utf8').replace(/^﻿/, '')); 컷표지문 = sha(바이트); } catch { 표 = null; 컷표지문 = null; }
  }
  const 컷구간 = 컷구간들(표);
  const 편컨셉 = 표 && typeof 표.컨셉 === 'string' && 표.컨셉.trim() ? 표.컨셉.trim() : null;
  const 영상지문 = 관문.sha256(영상);
  const 귀 = {
    판: 1, 도구: 'tools/마감귀.js', 상태: '잼', 상태까닭: [], 줄얻은길: null,
    최종: { 이름: path.basename(영상), 지문: 영상지문 }, 컷표: !!표, 컷표지문,
    받아쓰기: null, 정렬: null, 줄: [], 편: null,
    모델의귀: { 상태: null, 까닭: '', 모델: 모델이름, 본보기: [], 묶음지문: null, agy호출: 0, 안들은줄수: 0, 들은줄수: 0 },
    쓴문턱: Object.fromEntries(Object.entries(설정.기계값).map(([k, x]) => [k, { 문턱: 문턱쪽(x.문턱), 세기: x.세기, ...(Array.isArray(x.컨셉) && x.컨셉.length ? { 컨셉: x.컨셉.map((c) => c.trim()) } : {}) }])),
    수: null, 경고, 걸린초: null,
  };
  const 끝내기 = () => {
    귀.걸린초 = 반올림((지금() - 시작) / 1000, 1);
    귀.수 = 줄셈(귀);
    if (출력) { fs.mkdirSync(출력, { recursive: true }); 갈아쓰기(path.join(출력, '귀.json'), JSON.stringify(귀, null, 1)); }
    const 걸림 = 귀.수.걸림 + 귀.수.다시재지못함;
    const 귀문제 = ['못 들음', '못 믿음', '기한 넘김', '본보기 없음'].includes(귀.모델의귀.상태);
    return { 귀, 끝코드: 걸림 ? 1 : (귀문제 || ['보이기만', '못 잼'].includes(귀.상태)) ? 2 : 0 };
  };

  // 1. 줄(소리보다 먼저 — 대사가 있는 편의 소리 없는 최종본을 「말 없음」으로 넘기지 않게)
  const 얻음 = 줄얻기({ 표, 편, 자막, 줄파일 });
  경고.push(...얻음.알림);
  귀.줄얻은길 = 얻음.길;

  // 2. 소리 — 소리 줄기가 없으면 원고 없는 편은 「말 없음」, 대사가 있는 편은 「소리 없음」(걸림, 끝 코드 1 — GD5)
  const x16 = 풀기(영상, 재는율);
  const 길이초 = x16.length / 재는율;
  if (!x16.length) {
    귀.모델의귀.상태 = '들을 줄 없음';
    if (얻음.길 !== '받아쓰기' && 얻음.줄.length) { 귀.상태 = '소리 없음'; 귀.상태까닭.push(`대사가 ${얻음.줄.length}줄 있는데 최종본에 소리 줄기가 없다`); } else { 귀.상태 = '말 없음'; 귀.상태까닭.push('최종본에 소리 줄기가 없다'); }
    return 끝내기();
  }
  const 원고있음 = 얻음.길 !== '받아쓰기';
  const 언어 = 원고있음 ? 언어고르기(얻음.줄) : null;

  // 3. 받아쓰기(낱말 파일 → 캐시 → 로컬 받아쓰기)
  const 받모델 = (설정.받아쓰기 && 설정.받아쓰기.모델) || 'large-v3-turbo';
  const 소리지문 = sha(pcm16(x16));
  let 받 = null;
  const 낱말파일 = 낱말파일찾기(영상, 영상지문);
  if (낱말파일) {
    받 = { 낱말: 낱말파일.낱말, 토막: 낱말파일.토막 || 낱말로토막(낱말파일.낱말) };
    귀.받아쓰기 = { 길: '최종본검사 낱말 파일', 모델: null };
  } else {
    const 열쇠 = sha(`받아쓰기\n${소리지문}\n${받모델}\n${언어 || ''}`);
    const 남긴 = 캐시읽기(캐시폴더, 열쇠);
    if (남긴 && Array.isArray(남긴.토막)) { 받 = { 토막: 남긴.토막, 낱말: 남긴.토막.flatMap((s) => s.낱말 || []) }; 귀.받아쓰기 = { 길: '캐시', 모델: 받모델 }; } else {
      const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-마감귀-'));
      try {
        const wav = path.join(방, 'final16k.wav');
        wav쓰기(wav, x16, 재는율);
        const r = await (deps.받아쓰기 || 기본받아쓰기)({ 소리: wav, 모델: 받모델, 언어, 시간Ms: Math.max(1000, 남은Ms()) });
        if (!r || !Array.isArray(r.토막)) throw new Error('받아쓰기가 토막 목록을 내지 않았다');
        받 = { 토막: r.토막 || [], 낱말: (r.토막 || []).flatMap((s) => s.낱말 || []) };
        귀.받아쓰기 = { 길: '로컬 받아쓰기', 모델: 받모델 };
      } catch (e) {
        귀.받아쓰기 = { 길: '못 함', 모델: 받모델, 까닭: String(e.message || e).slice(0, 200) };
        경고.push(`받아쓰기를 못 했다: ${String(e.message || e).slice(0, 200)}`);
      } finally { fs.rmSync(방, { recursive: true, force: true }); }
      // 캐시 자리가 막히면(GC1) 받아쓰기 실패로 삼키지 않고 멈춘다 — 받아쓰기 try 밖에서 쓴다
      if (받) 캐시쓰기(캐시폴더, 열쇠, { 판: 1, 토막: 받.토막 });
    }
  }

  // 4. 줄 구간
  let 줄들;
  if (!원고있음) {
    // 받아쓰기를 못 했으면 말이 없다고 할 수 없다 — 「못 잼」(끝 코드 2, GD5)
    if (!받) {
      귀.상태 = '못 잼';
      귀.상태까닭.push(`원고가 없고 받아쓰기를 못 해 말을 재지 못했다(${(귀.받아쓰기 && 귀.받아쓰기.까닭) || '까닭 모름'})`);
      귀.모델의귀.상태 = '들을 줄 없음';
      return 끝내기();
    }
    const 토막 = (받.토막 || []).filter((s) => 말토막인가(s.글));
    if (!토막.length) {
      귀.상태 = '말 없음';
      귀.상태까닭.push('원고가 없고 받아쓰기도 말을 찾지 못했다');
      귀.모델의귀.상태 = '들을 줄 없음';
      return 끝내기();
    }
    귀.상태까닭.push(원고없음글);
    줄들 = 토막.map((s) => {
      const w = s.낱말 && s.낱말.length ? s.낱말 : null;
      const a = w ? w[0][1] : s.시작; const e = w ? w[w.length - 1][2] : s.끝;
      return { 글: s.글, 컷: null, 시작: 반올림(a, 3), 끝: 반올림(e, 3), 구간길: '받아쓰기', 못맞춤: null, 음절: 음절수(s.글) };
    });
    귀.정렬 = { 길: '받아쓰기 토막', 조각수: 0 };
  } else {
    줄들 = 얻음.줄.map((z) => ({ ...z }));
    if (!받) {
      for (const z of 줄들) Object.assign(z, { 시작: null, 끝: null, 구간길: null, 못맞춤: '받아쓰기를 못 해 구간을 대지 못했다' });
      귀.정렬 = { 길: '못 함', 조각수: 0 };
    } else {
      // 정렬기 — 5분이 넘으면 조용한 자리에서 나눈다(줄은 받아쓰기 구간의 가운데가 든 토막에)
      const 미리 = 구간맞추기({ 줄들, 받아쓴낱말: 받.낱말, 설정구간: 구간설정 });
      const 한번초 = Number(구간설정.정렬한번초 ?? 300);
      const 토막 = 나눌자리(세기띠(x16, 재는율), 길이초, { 한번초, 찾을초: Number(구간설정.나눌자리찾기초 ?? 20), 피할: 미리.filter((g) => g.시작 !== null).map((g) => [g.시작, g.끝]) });
      let 앞토막 = 0;
      const 줄토막 = 미리.map((g, i) => {
        const 가운데 = g.시작 !== null ? (g.시작 + g.끝) / 2 : 줄들[i].힌트 ? (줄들[i].힌트[0] + 줄들[i].힌트[1]) / 2 : null;
        if (가운데 !== null) 앞토막 = Math.max(0, 토막.findIndex(([a, z]) => a <= 가운데 && 가운데 < z));
        return 앞토막;
      });
      let 정렬낱말 = null;
      const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-마감귀-'));
      try {
        const 조각 = []; const 조각자리 = [];
        토막.forEach(([a, z], k) => {
          const 글 = 줄들.filter((_, i) => 줄토막[i] === k).map((zz) => zz.글).join(' ').trim();
          if (!글) return;
          const f = path.join(방, `조각${k + 1}.wav`);
          wav쓰기(f, x16.subarray(Math.round(a * 재는율), Math.round(z * 재는율)), 재는율);
          조각.push({ 소리: f, 글, 언어: 언어 || 'ko' }); 조각자리.push(a);
        });
        const r = 조각.length ? await (deps.정렬기 || 기본정렬기)({ 조각, 시간Ms: 남은Ms() }) : { 정렬: null, 정렬까닭: '맞출 글이 없다' };
        if (Array.isArray(r.정렬)) {
          정렬낱말 = r.정렬.flatMap((낱말, k) => (낱말 || []).map(([w, s, e]) => [w, s + 조각자리[k], e + 조각자리[k]]));
          귀.정렬 = { 길: '정렬기', 모델: r.정렬모델 || null, 조각수: 조각.length, 고친줄: 0 };
        } else {
          귀.정렬 = { 길: '받아쓰기 낱말 시각', 까닭: r.정렬까닭 || '정렬기가 없다', 조각수: 0 };
          경고.push(`정렬기 없이 받아쓰기 낱말 시각으로 맞췄다(${r.정렬까닭 || '정렬기가 없다'})`);
        }
      } catch (e) {
        귀.정렬 = { 길: '받아쓰기 낱말 시각', 까닭: String(e.message || e).slice(0, 200), 조각수: 0 };
        경고.push(`정렬기를 못 돌려 받아쓰기 낱말 시각으로 맞췄다(${String(e.message || e).slice(0, 160)})`);
      } finally { fs.rmSync(방, { recursive: true, force: true }); }
      const 맞춤 = 구간맞추기({ 줄들, 받아쓴낱말: 받.낱말, 정렬낱말, 설정구간: 구간설정 });
      줄들.forEach((z, i) => Object.assign(z, { 시작: 맞춤[i].시작, 끝: 맞춤[i].끝, 구간길: 맞춤[i].시작 !== null ? 맞춤[i].길 : null, 못맞춤: 맞춤[i].못맞춤,
        구간고침: 맞춤[i].고침 || [], 받아쓰기시각: 맞춤[i].받아쓰기, 첫낱말빠짐: 맞춤[i].첫낱말빠짐, 끝낱말빠짐: 맞춤[i].끝낱말빠짐, 음절: 맞춤[i].음절 }));
      if (귀.정렬.길 === '정렬기') 귀.정렬.고친줄 = 줄들.filter((z) => z.시작 !== null && z.구간고침.length).length;
    }
  }
  for (const z of 줄들) if (!z.컷 && z.시작 !== null) z.컷 = 든컷(컷구간, (z.시작 + z.끝) / 2);
  이름짓기(줄들);
  const 붙인 = 붙이기(줄들.map((z) => ({ 시작: z.시작, 끝: z.끝 })), 길이초, Number(구간설정.앞뒤붙임초 ?? 0.25));
  줄들.forEach((z, i) => { z.붙인 = 붙인[i]; });

  // 5. 기계 값과 세기
  const 잰줄 = 줄들.filter((z) => z.시작 !== null);
  const 경계들 = 컷구간.flatMap((c) => [c.시작, c.끝]);
  const 값표 = new Map(기계값재기({ 표본: x16, 율: 재는율 }, 잰줄, { 낱말들: 받 ? 받.낱말 : null, 경계들, 원고있음 }).map((v) => [v.이름, v]));
  const 못맞춤수 = 줄들.length - 잰줄.length;
  const 보이기만 = 못맞춤수 * 2 > 줄들.length;
  if (보이기만) { 귀.상태 = '보이기만'; 귀.상태까닭.push(`구간을 못 맞춘 줄이 ${못맞춤수}/${줄들.length}로 절반을 넘어 숫자만 보인다`); }
  // 정렬기로 맞추지 못한 편(정렬기 없음 · 원고 없음)은 받아쓰기 시각이 줄의 시작을 이르게 잡으므로 구간에 기대는 값을 숫자만 보인다(닮음은 그대로 건다)
  const 거친 = !!(잰줄.length && 귀.정렬 && 귀.정렬.길 !== '정렬기');
  if (거친 && !보이기만) { 귀.상태까닭.push(거친구간글); 경고.push(거친구간글); }
  // 문턱을 잰 컨셉이 적힌 항목은 그 컨셉의 편에만 건다 — 다른 컨셉이거나 컨셉을 모르는 편(컷표가 없거나 컨셉 칸이 빔)은 숫자만 보이고 알린다
  const 컨셉밖 = Object.entries(설정.기계값)
    .filter(([, x]) => ['걸림', '확인'].includes(x.세기) && Array.isArray(x.컨셉) && x.컨셉.length && !x.컨셉.map((c) => c.trim()).includes(편컨셉))
    .map(([k]) => k);
  const 숫자만 = [...new Set([...(거친 ? 거친구간항목 : []), ...컨셉밖])];
  const 알림모음 = new Set();
  if (잰줄.length) for (const k of 컨셉밖) 알림모음.add(`${k}: 문턱을 잰 컨셉(${설정.기계값[k].컨셉.map((c) => c.trim()).join(' · ')})의 편이 아니라 숫자만 보였다(이 편의 컨셉 ${편컨셉 || '모름'})`);
  for (const z of 줄들) {
    const v = 값표.get(z.이름);
    z.값 = v ? v.값 : null;
    z.들은글 = v ? v.들은글 : null;
    z.잘림근거 = v ? v.잘림근거 : [];
    const 매김 = v ? 세기매기기(v.값, 설정, { 보이기만, 숫자만 }) : { 걸린: [], 보인: {}, 알림: [] };
    매김.알림.forEach((s) => 알림모음.add(s));
    z.걸린항목 = 매김.걸린;
    z.보인 = 매김.보인;
  }
  const 편값 = 가운데값(잰줄.map((z) => z.값 && z.값.빠르기));
  const 편매김 = 설정.기계값.편빠르기 ? (() => {
    const x = 설정.기계값.편빠르기;
    const m = 세기매기기({ 편빠르기: 편값 == null ? null : 반올림(편값, 2) }, { 기계값: { 편빠르기: x } }, { 보이기만, 숫자만 });
    m.알림.forEach((s) => 알림모음.add(s));
    return m;
  })() : null;
  경고.push(...알림모음);

  // 6. 앞 회차
  const 지금검수 = 출력 && path.basename(path.resolve(출력)) === '판' ? path.dirname(path.resolve(출력)) : 출력 ? path.resolve(출력) : null;
  const 앞 = 앞귀결과찾기(편, 지금검수);
  const 앞줄 = 앞 && Array.isArray(앞.줄) ? 앞.줄 : [];
  if (앞 && 앞.최종 && 앞.최종.이름 && 앞.최종.이름 !== 귀.최종.이름) 경고.push(`앞 회차 귀결과(${앞.폴더})는 다른 최종본(${앞.최종.이름})으로 쟀다 — 두 최종본의 줄이 섞이지 않았는지 본다`);
  const 지금이름 = new Set(줄들.map((z) => z.이름));
  const 앞걸림 = 앞줄.filter((z) => /^걸림/.test(z.판정));
  const 앞귀확인 = 앞줄.filter((z) => /^확인/.test(z.판정) && Array.isArray(z.출처) && z.출처.includes('모델'));
  // 앞 회차 모델 확인 — 이름 → 그때 모델이 걸은 갈래(다시 걸렸을 때 같은 갈래인지 견준다, GD11). 줄의 「갈래」에는 기계가 걸은 갈래가 섞여 있어
  // 기계만 먹먹함을 걸었던 줄을 모델이 처음 먹먹함으로 걸었을 때 두 번 확인으로 읽지 않게 모델 갈래만 쓴다(GPT 6.2 재검수 GC11)
  const 앞확인이름 = new Map(앞귀확인.filter((z) => 지금이름.has(z.이름)).map((z) => [z.이름, new Set(모델갈래읽기(z))]));
  // 이름이 사라진 앞 회차 확인 줄 — 컷마다 모두 잇는다(한 컷에 둘 이상이어도 빠뜨리지 않게, GD12)
  const 앞확인사라진컷 = new Map();
  for (const z of 앞귀확인) {
    if (지금이름.has(z.이름) || !z.컷) continue;
    if (!앞확인사라진컷.has(z.컷)) 앞확인사라진컷.set(z.컷, []);
    앞확인사라진컷.get(z.컷).push(z);
  }

  // 7. 모델의 귀
  const 켠 = new Set(Object.entries(귀설정.갈래 || {}).filter(([, x]) => x.세기 !== '끔').map(([k]) => k));
  for (const k of 켠) if ((귀설정.갈래[k] || {}).세기 === '걸림') 알림모음.add(`모델의귀.${k}: 모델의 귀는 확인까지만 낸다 — 걸림을 확인으로 읽었다`);
  const 귀상태 = (상태, 까닭 = '') => { 귀.모델의귀.상태 = 상태; 귀.모델의귀.까닭 = 까닭; };
  const 들음 = new Map(); // 이름 → { 결과: 통과|확인|참고, 갈래, 답들, 들은소리, 들은횟수, 캐시, 다시못들음 }
  const 버림 = new Map(); // 이름 → 까닭(들린 말이 받아쓰기와 어긋남)
  let 들을차례 = [];
  if (귀없이) 귀상태('귀없이', '--귀없이');
  else if (!켠.size) 귀상태('끔', '설정에서 모델의 귀 갈래가 모두 끔');
  else if (보이기만) 귀상태('보이기만', '못 맞춘 줄이 절반을 넘었다');
  else if (!잰줄.length) 귀상태('들을 줄 없음', '구간을 맞춘 줄이 없다');
  else {
    const 상한 = Math.max(1, Number(귀설정.상한 ?? 12));
    const 앞먼저 = (z) => (앞확인이름.has(z.이름) || 앞확인사라진컷.has(z.컷) ? 0 : 1);
    // 길이는 1ms로 맞춰 견준다(뺄셈의 부동소수 찌꺼기가 같은 길이의 차례를 뒤집지 않게). 거리가 둘 다 Infinity면 같은 것으로 본다
    const 차례 = 잰줄.map((z, i) => ({ z, i, 먼저: 앞먼저(z), 거리: 문턱거리(z.값, 설정), 길이: Math.round((z.끝 - z.시작) * 1000) }))
      .sort((a, b) => a.먼저 - b.먼저 || (a.거리 === b.거리 ? 0 : a.거리 - b.거리) || b.길이 - a.길이 || a.i - b.i);
    들을차례 = 차례.slice(0, 상한).map((x) => x.z);
    귀.모델의귀.안들은줄수 = 차례.length - 들을차례.length;
    // 본보기
    let 창고 = deps.본보기 || null;
    if (!창고) { try { 창고 = require('./관문본보기.js'); } catch { 창고 = null; } }
    const 편표식 = 창고 && typeof 창고.편표식 === 'function' ? 창고.편표식(편) : sha(path.basename(편)).slice(0, 12);
    let 고름 = null;
    try {
      // 나쁜 본보기의 조건 — 흠갈래 목록과, 일부러 만든 줄만(참) · 실제 지적본만(거짓) 고를지. 둘 다 비면 조건 없이 고른다
      const 나쁜갈래 = Array.isArray(귀설정.나쁜본보기갈래) && 귀설정.나쁜본보기갈래.length ? 귀설정.나쁜본보기갈래 : null;
      const 나쁨조건 = { ...(나쁜갈래 ? { 흠갈래: 나쁜갈래 } : {}), ...(typeof 귀설정.나쁜본보기만든것 === 'boolean' ? { 만든것: 귀설정.나쁜본보기만든것 } : {}) };
      // 편의 컨셉을 넘긴다 — 창고는 같은 컨셉의 본보기를 먼저, 없으면 「공통」으로 표시한 것을 쓴다(컷표가 없거나 컨셉이 비면 공통만)
      const 컨셉 = 편컨셉;
      고름 = 창고 && typeof 창고.고르기 === 'function'
        ? 창고.고르기({ 칸: '말소리', 단계: '최종본에서 자른 소리', ...(컨셉 ? { 컨셉 } : {}), 편표식, 소금: 편표식, 좋음: 2, 나쁨: 1, ...(Object.keys(나쁨조건).length ? { 나쁨조건 } : {}) })
        : { ok: false, 까닭: '본보기 창고 도구가 없다(tools/관문본보기.js)' };
    } catch (e) { 고름 = { ok: false, 까닭: String(e.message || e).slice(0, 200) }; }
    if (!고름 || !고름.ok) {
      귀상태('본보기 없음', (고름 && 고름.까닭) || '본보기를 못 받았다');
    } else {
      귀.모델의귀.본보기 = [...고름.좋음, ...고름.나쁨].map((b) => b.번호);
      귀.모델의귀.묶음지문 = 고름.묶음지문;
      const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-마감귀-귀-'));
      try {
        let x48 = null;
        try { x48 = 풀기(영상, 듣는율); } catch (e) { 경고.push(`들을 소리를 못 풀어 재는 소리(16kHz)로 들려준다: ${String(e.message || e).slice(0, 120)}`); }
        const 자르기 = (z) => {
          const [a, e] = z.붙인;
          const 파일 = path.join(방, `${z.이름}.wav`);
          if (x48 && x48.length) wav쓰기(파일, x48.subarray(Math.round(a * 듣는율), Math.round(e * 듣는율)), 듣는율);
          else wav쓰기(파일, x16.subarray(Math.round(a * 재는율), Math.round(e * 재는율)), 재는율);
          return { 파일, 지문: sha(pcm16(x16.subarray(Math.round(a * 재는율), Math.round(e * 재는율)))) };
        };
        const 잘린 = new Map(들을차례.map((z) => [z.이름, 자르기(z)]));
        // 섞기 전 목소리(억양 · 말투로만 걸린 줄을 다시 들을 때)
        const 섞기전 = 설정.섞기전목소리 || {};
        const 통후보 = 글롭찾기(편, 섞기전.통파일 || []);
        let 통 = null;
        for (const f of 통후보) {
          const L = 소리길이(f, 풀기);
          if (L !== null && Math.abs(L - 길이초) <= 0.1) { try { 통 = { 파일: f, x: 풀기(f, 듣는율) }; } catch { 통 = null; } break; }
        }
        const 줄후보 = 글롭찾기(편, 섞기전.줄파일 || []).map((f) => ({ 파일: f, 길이: 소리길이(f, 풀기) }));
        const 섞기전찾기 = (z) => {
          if (통) {
            const [a, e] = z.붙인; const 파일 = path.join(방, `${z.이름}__섞기전.wav`);
            wav쓰기(파일, 통.x.subarray(Math.round(a * 듣는율), Math.round(e * 듣는율)), 듣는율);
            return 파일;
          }
          if (!z.컷) return null;
          const 컷식 = new RegExp(`(^|[^A-Za-z0-9])${z.컷.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9]|$)`, 'i');
          const 맞는 = 줄후보.filter((c) => 컷식.test(path.basename(c.파일)) && c.길이 !== null && Math.abs(c.길이 - (z.끝 - z.시작)) <= 0.1);
          return 맞는.length === 1 ? 맞는[0].파일 : null;
        };
        const 듣기 = deps.듣기 || 구독듣기만들기({ runAgy: deps.runAgy || null, 계정: deps.계정 || null, 고르기: deps.고르기 || null, model: 귀설정.모델 || 관문.기본모델(), thinking: 귀설정.생각 || 'medium', timeoutMs: 150_000 });
        const 갈래지문 = 갈래지문짓기(귀설정.갈래 || {}, 켠);
        const 다시 = Math.max(0, Number(귀설정.다시듣기 ?? 1));
        const 닮음최소 = Number(귀설정.들린말닮음최소 ?? 0.5);
        const 묶음 = Math.max(1, Number(귀설정.묶음 ?? 3));
        const 원고글 = (z) => (원고있음 ? z.글 : null);
        const 기준받아쓰기 = (z) => z.들은글 || '';
        // 캐시 열쇠에 지금의 들린 말 닮음 문턱을 넣는다 — 문턱을 올리면 옛 문턱으로 받은 캐시 판정을 다시 쓰지 않는다(GPT 6.2 재검수 GC10)
        const 귀캐시열쇠 = (z) => 캐시열쇠(잘린.get(z.이름).지문, 고름.묶음지문, 모델이름, 원고글(z) ?? '', `${갈래지문}\n닮음최소=${닮음최소}`);
        let 멈춤 = null;
        const 기한멈춤 = () => ({ 상태: '기한 넘김', 까닭: `기한 ${Math.round(기한Ms / 1000)}초를 넘겼다` });
        // 부를 때마다 남은 기한을 넘기고, 답이 온 뒤에도 기한을 본다 — 넘겼으면 받은 답은 쓰되 더 부르지 않는다(GD9)
        const 한번듣기 = async (대상, salt) => {
          if (남은Ms() <= 0) { 멈춤 = 기한멈춤(); return null; }
          let r;
          try { r = await 귀한묶음듣기({ 대상, 본보기: 고름, 듣기, salt, 다시, 남은: 남은Ms }); } catch (e) { r = { ok: false, 까닭: String(e.message || e), 호출: 0 }; }
          귀.모델의귀.agy호출 += r.호출 || 0;
          if (r.기한넘김 || (!r.ok && 남은Ms() <= 0)) { 멈춤 = 기한멈춤(); return null; }
          if (!r.ok) { 멈춤 = { 상태: '못 들음', 까닭: r.까닭 }; return null; }
          if (!r.믿음) { 멈춤 = { 상태: 남은Ms() <= 0 ? '기한 넘김' : '못 믿음', 까닭: r.까닭 }; return null; }
          if (남은Ms() <= 0) 멈춤 = 기한멈춤();
          return r;
        };
        // 캐시
        const 남은 = [];
        for (const z of 들을차례) {
          const 열쇠 = 귀캐시열쇠(z);
          const c = 캐시읽기(캐시폴더, 열쇠);
          // 캐시에서 꺼낸 답도 지금 받아쓰기와 지금 문턱으로 들린 말을 다시 견준다 — 하나라도 어긋나면 캐시를 쓰지 않고 다시 듣는다(GC10)
          const 답닮음 = c && Array.isArray(c.답들) && c.답들.length && c.답들.every((d) => d && typeof d.들린말 === 'string' && 닮음셈(기준받아쓰기(z), d.들린말) >= 닮음최소);
          if (c && ['통과', '확인', '참고'].includes(c.결과) && 답닮음) 들음.set(z.이름, { ...c, 캐시: true });
          else 남은.push(z);
        }
        for (let i = 0; i < 남은.length && !멈춤; i += 묶음) {
          const 이번 = 남은.slice(i, i + 묶음);
          const r = await 한번듣기(이번.map((z) => ({ 이름: z.이름, 파일: 잘린.get(z.이름).파일 })), '');
          if (!r) break;
          for (const z of 이번) {
            const 답 = r.답[z.이름];
            if (!답) continue; // 답에서 빠짐 — 못 들음
            if (닮음셈(기준받아쓰기(z), 답.들린말) < 닮음최소) { 버림.set(z.이름, '들린 말이 로컬 받아쓰기와 어긋나 답을 버렸다'); continue; }
            const 갈래 = 답갈래(답, { 원고글: 원고글(z), 켠 });
            const 기록 = { 결과: '통과', 갈래: [], 답들: [답], 들은소리: '최종본', 들은횟수: 1, 캐시: false };
            // 앞 회차에 확인으로 남은 줄이 같은 갈래로 또 걸렸으면 앞 회차가 첫 들음이라 확인 그대로다(장 「귀의 줄을 다시 회차에서 잇는 법」).
            // 갈래가 다르면(앞 먹먹함 · 이번 억양) 두 번 확인된 것이 아니라 이번 갈래의 확인 청취를 한다(GD11)
            const 앞같은 = 앞확인이름.has(z.이름) ? [...갈래].filter((g) => 앞확인이름.get(z.이름).has(g)) : [];
            if (앞같은.length) {
              Object.assign(기록, { 결과: '확인', 갈래: 앞같은, 앞회차와함께: true });
            } else if (갈래.size) {
              // 확인 청취 — 그 줄 하나와 본보기만 순서를 바꿔 다시 듣는다(억양 · 말투로만 걸렸으면 섞기 전 목소리가 맞을 때 그것으로)
              const 억양만 = [...갈래].every((g) => 귀갈래묶음.억양.includes(g));
              const 섞기전파일 = 억양만 ? 섞기전찾기(z) : null;
              const c = 멈춤 ? null : await 한번듣기([{ 이름: z.이름, 파일: 섞기전파일 || 잘린.get(z.이름).파일 }], `confirm-${z.이름}`);
              const 답2 = c && c.답[z.이름];
              if (!c || !답2 || 닮음셈(기준받아쓰기(z), 답2.들린말) < 닮음최소) {
                Object.assign(기록, { 결과: '참고', 갈래: [...갈래], 다시못들음: true });
              } else {
                const 갈래2 = 답갈래(답2, { 원고글: 원고글(z), 켠 });
                const 같은 = [...갈래].filter((g) => 갈래2.has(g));
                Object.assign(기록, { 결과: 같은.length ? '확인' : '참고', 갈래: 같은.length ? 같은 : [...new Set([...갈래, ...갈래2])], 답들: [답, 답2], 들은횟수: 2, 들은소리: 섞기전파일 ? '섞기 전' : '최종본' });
              }
            }
            들음.set(z.이름, 기록);
            if (!기록.다시못들음) 캐시쓰기(캐시폴더, 귀캐시열쇠(z), { 판: 1, 결과: 기록.결과, 갈래: 기록.갈래, 답들: 기록.답들, 들은소리: 기록.들은소리, 들은횟수: 기록.들은횟수 });
          }
        }
        // 고른 줄 가운데 판정을 얻지 못한 줄(답 빠짐 · 받아쓰기와 어긋나 버림 · 멈춰 못 부름)은 안 들은 줄로 센다(origin-261205 마감 검수 GD3)
        const 못얻음 = 들을차례.filter((z) => !들음.has(z.이름));
        const 답빠짐 = 못얻음.filter((z) => !버림.has(z.이름)).length;
        귀.모델의귀.안들은줄수 += 못얻음.length;
        if (멈춤) 귀상태(멈춤.상태, String(멈춤.까닭 || '').slice(0, 300));
        // 들을 줄이 있는데 판정을 하나도 얻지 못했으면(답에서 모두 빠짐 · 받아쓰기와 어긋나 모두 버림) 들은 것이 아니다(GD7)
        else if (들을차례.length && !들음.size) 귀상태('못 들음', `들을 줄 ${들을차례.length}개의 판정을 하나도 얻지 못했다(답 빠짐 ${답빠짐} · 받아쓰기와 어긋나 버림 ${버림.size})`);
        // 일부 줄만 판정을 얻지 못했어도 다 들은 것이 아니다 — 「들음」 · 끝 코드 0으로 넘기지 않고 「못 들음」(끝 코드 2)으로 알린다(GD3).
        // 받아쓰기와 어긋나 버린 줄도 판정을 얻지 못한 줄이다 — 안 들은 줄이 하나라도 있으면 상태를 내린다(origin-261205-…-close-r2 GA12)
        else if (답빠짐) 귀상태('못 들음', `들을 줄 ${들을차례.length}개 중 ${답빠짐}개의 판정이 답에서 빠졌다(얻은 판정 ${들음.size} · 받아쓰기와 어긋나 버림 ${버림.size})`);
        else if (못얻음.length) 귀상태('못 들음', `들을 줄 ${들을차례.length}개 중 ${못얻음.length}개의 판정을 얻지 못했다(답 빠짐 0 · 받아쓰기와 어긋나 버림 ${버림.size} · 얻은 판정 ${들음.size}) — 그 줄을 다시 듣거나 받아쓰기를 확인한다`);
        else 귀상태('들음', '');
      } finally { fs.rmSync(방, { recursive: true, force: true }); }
    }
  }
  귀.모델의귀.들은줄수 = 들음.size;
  경고.push(...[...알림모음].filter((s) => !경고.includes(s)));

  // 8. 줄 판정
  // 앞 회차 걸림 줄의 기계 항목(귀결과의 세기 · 귀.json의 걸린항목)을 이번에 다시 재지 못했나 — 항목을 모르는 옛 줄(이어 온 걸림)은 편 전체가 거칠면 못 잰 것으로 본다
  const 다시못잰항목 = (k) => 보이기만 || (거친 && 거친구간항목.includes(k) && !컨셉밖.includes(k));
  const 앞걸림못잼 = (y) => {
    const 항목들 = [...new Set([...(y.세기 && typeof y.세기 === 'object' ? Object.keys(y.세기) : []), ...(Array.isArray(y.걸린항목) ? y.걸린항목.map((x) => x && x.항목).filter(Boolean) : [])])];
    return 항목들.length ? 항목들.some(다시못잰항목) : (보이기만 || 거친);
  };
  const 귀켜짐 = ['들음', '못 들음', '못 믿음', '기한 넘김', '본보기 없음'].includes(귀.모델의귀.상태);
  const 판정모음 = [];
  for (const z of 줄들) {
    const 앞걸린 = 앞걸림.find((y) => y.이름 === z.이름);
    const 앞확인 = 앞확인이름.has(z.이름);
    const 항목세기 = (z.걸린항목 || []).map((x) => x.세기);
    let 판정 = '통과';
    const 출처 = [];
    let 갈래 = [];
    if (z.시작 === null) {
      판정 = 앞걸린 ? '걸림(다시 재지 못함)' : 앞확인 ? '확인(다시 듣지 못함)' : '구간 못 맞춤';
    } else {
      if (항목세기.includes('걸림')) { 판정 = '걸림'; 출처.push('기계'); } else if (항목세기.includes('확인')) { 판정 = '확인'; 출처.push('기계'); }
      갈래 = [...new Set((z.걸린항목 || []).map((x) => 항목갈래[x.항목]))];
      const d = 들음.get(z.이름);
      if (d) {
        if (d.결과 === '확인') { 판정 = 더센(판정, '확인'); 출처.push('모델'); 갈래 = [...new Set([...갈래, ...d.갈래])]; } else if (d.결과 === '참고') { 판정 = 더센(판정, '참고'); }
      } else if (앞확인) {
        판정 = 더센(판정, '확인(다시 듣지 못함)'); 출처.push('모델');
        갈래 = [...new Set([...갈래, ...((앞귀확인.find((y) => y.이름 === z.이름) || {}).갈래 || [])])];
      } else if (귀켜짐) {
        판정 = 더센(판정, '못 들음');
      }
    }
    let 이어온고칠 = null;
    if (앞걸린 && z.시작 === null) { 출처.push('기계'); 갈래 = 앞걸린.갈래 || []; 이어온고칠 = 고칠잇기(앞걸린); }
    // 구간은 잡았어도 앞 회차에 걸린 기계 항목을 이번에 숫자만 보였으면(정렬기 없이 받아쓰기 시각 · 보이기만) 다시 잰 것이 아니다 — 통과로 풀지 않고
    // 「걸림(다시 재지 못함)」으로 잇는다. 문턱을 잰 컨셉 밖이라 숫자만 보인 항목은 이 편에 걸지 않는 것이라 잇지 않는다(origin-261205 마감 검수 GD4)
    else if (앞걸린 && 판정 !== '걸림' && 앞걸림못잼(앞걸린)) {
      판정 = '걸림(다시 재지 못함)';
      if (!출처.includes('기계')) 출처.push('기계');
      갈래 = [...new Set([...갈래, ...(Array.isArray(앞걸린.갈래) ? 앞걸린.갈래.map(String) : [])])];
      이어온고칠 = 고칠잇기(앞걸린);
    }
    if (/^확인\(다시/.test(판정) && !출처.includes('모델')) { 출처.push('모델'); 갈래 = ((앞귀확인.find((y) => y.이름 === z.이름) || {}).갈래) || 갈래; }
    // 모델이 걸은 갈래만 따로 남긴다 — 다음 회차가 「모델이 같은 갈래를 두 번」을 기계 갈래와 섞지 않고 견준다(GC11)
    const d모델 = z.시작 === null ? null : 들음.get(z.이름);
    const 앞모델갈래 = 앞확인 ? [...앞확인이름.get(z.이름)] : [];
    const 모델갈래 = d모델 ? (d모델.결과 === '확인' ? [...d모델.갈래] : []) : 출처.includes('모델') ? 앞모델갈래 : [];
    // 앞 회차에 걸렸던 기계 항목 가운데 이번에 다시 재지 못한 항목은 「걸림」 그대로 이어 적는다 — 귀결과.json 「세기」에 이번에 잰 항목만 남으면
    // 다음 다시 회차가 그 항목(빠르기)이 걸렸던 줄인 줄 몰라 여전히 못 쟀는데도 풀어 버린다(origin-261205-…-close-r2 GA13)
    const 이어온세기 = {};
    if (앞걸린) {
      const 지금항목 = new Set(z.시작 === null ? [] : (z.걸린항목 || []).map((x) => x && x.항목).filter(Boolean));
      const 앞항목 = [
        ...(앞걸린.세기 && typeof 앞걸린.세기 === 'object' ? Object.entries(앞걸린.세기) : []),
        ...(Array.isArray(앞걸린.걸린항목) ? 앞걸린.걸린항목.filter((x) => x && x.항목).map((x) => [x.항목, x.세기]) : []),
      ];
      for (const [k, 세기] of 앞항목) if (세기 === '걸림' && !지금항목.has(k) && (z.시작 === null || 다시못잰항목(k))) 이어온세기[k] = '걸림';
    }
    판정모음.push({ z, 판정, 출처, 갈래, 이어온고칠, 모델갈래, 이어온세기 });
  }
  // 원고가 바뀌어 이름이 사라진 앞 회차 줄 — 걸림은 그 컷에 못 맞춘 줄이 있으면 그 줄로, 모델의 확인은 그 컷을 아무도 다시 듣지 못했으면 이어 남긴다
  const 이어온 = [];
  for (const y of 앞걸림.filter((y) => !지금이름.has(y.이름) && y.컷)) {
    const 못 = 판정모음.find((p) => p.z.컷 === y.컷 && p.z.시작 === null && p.판정 === '구간 못 맞춤');
    if (못) { 못.판정 = '걸림(다시 재지 못함)'; 못.출처.push('기계'); 못.갈래 = y.갈래 || []; 못.이어온이름 = y.이름; 못.이어온고칠 = 고칠잇기(y); }
  }
  for (const [컷, ys] of 앞확인사라진컷) {
    if (판정모음.some((p) => p.z.컷 === 컷 && 들음.has(p.z.이름))) continue;
    for (const y of ys) {
      const 모델갈래 = 모델갈래읽기(y);
      이어온.push({ 이름: y.이름, 컷, 시작: (y.초 || [])[0] ?? null, 끝: (y.초 || [])[1] ?? null, 판정: '확인(다시 듣지 못함)', 출처: ['모델'], 갈래: y.갈래 || [], ...(모델갈래.length ? { 모델갈래 } : {}), 이어옴: '앞 회차의 모델 확인(줄 이름이 바뀜)' });
    }
  }
  // 소리.귀판단 — 걸림은 확인으로 한 단계만, 확인은 그대로, 어느 쪽이든 「일부러」로 남는다
  const 귀판단 = 표 && 표.소리 && 표.소리.귀판단 && typeof 표.소리.귀판단 === 'object' ? 표.소리.귀판단 : {};
  const 일부러 = (이름, 판정) => {
    // 까닭은 한 줄로 편다 — 여러 줄이면 보고.md 맨 위 한 줄이 갈라져 다시 돌릴 때마다 남는다(GD3)
    const 까닭 = typeof 귀판단[이름] === 'string' && 귀판단[이름].trim() ? 귀판단[이름].replace(/\s+/g, ' ').trim().slice(0, 200) : null;
    if (!까닭) return { 판정, 일부러: null };
    return { 판정: 판정 === '걸림' ? '확인' : 판정, 일부러: 까닭 };
  };
  귀.줄 = [
    ...판정모음.map(({ z, 판정, 출처, 갈래, 이어온이름, 이어온고칠, 모델갈래, 이어온세기 }) => {
      const 매김 = 일부러(z.이름, 판정);
      const d = 들음.get(z.이름);
      return {
        이름: z.이름, 컷: z.컷 || null, 글: z.글, 들은글: z.들은글, 시작: z.시작, 끝: z.끝, 붙인: z.붙인, 구간길: z.구간길,
        ...(z.못맞춤 ? { 못맞춤까닭: z.못맞춤 } : {}), ...(z.시작 !== null && z.구간고침 && z.구간고침.length ? { 구간고침: z.구간고침 } : {}), 받아쓰기시각: z.받아쓰기시각 || null,
        값: z.값, 잘림근거: z.잘림근거, 보인: z.보인 || {}, 걸린항목: z.걸린항목 || [],
        모델: d ? { 결과: d.결과, 갈래: d.갈래, 답들: d.답들, 들은소리: d.들은소리, 들은횟수: d.들은횟수, 캐시: !!d.캐시, ...(d.다시못들음 ? { 다시못들음: true } : {}), ...(d.앞회차와함께 ? { 앞회차와함께: true } : {}) }
          : 버림.has(z.이름) ? { 결과: '버림', 까닭: 버림.get(z.이름) } : null,
        판정: 매김.판정, 출처: [...new Set(출처)], 갈래, ...(모델갈래.length ? { 모델갈래 } : {}), ...(매김.일부러 ? { 일부러: 매김.일부러 } : {}), ...(이어온이름 ? { 이어온이름 } : {}),
        ...(이어온고칠 ? { 이어온고칠 } : {}),
        ...(/^걸림/.test(매김.판정) && 이어온세기 && Object.keys(이어온세기).length ? { 이어온세기 } : {}),
      };
    }),
    ...이어온.map((y) => ({ ...y, ...(일부러(y.이름, y.판정).일부러 ? { 일부러: 일부러(y.이름, y.판정).일부러 } : {}) })),
  ];
  // 편 하나의 값
  if (편매김) {
    const 걸린 = 편매김.걸린;
    let 판정 = 걸린.some((x) => x.세기 === '걸림') ? '걸림' : 걸린.some((x) => x.세기 === '확인') ? '확인' : '통과';
    let 갈래 = 걸린.length ? ['편 빠르기'] : [];
    let 이어온고칠 = null;
    // 앞 회차에 편 빠르기가 걸렸는데 이번에 제대로 다시 재지 못했으면(정렬기 없음 · 보이기만 · 잰 줄 없음) 풀지 않고 잇는다(GD1).
    // 문턱을 잰 컨셉 밖이라 숫자만 보인 것은 재지 못한 것이 아니라 이 편에 걸지 않는 것이다
    const 앞편 = 앞걸림.find((y) => y.이름 === 편줄이름);
    const 다시못잼 = 편값 == null || 보이기만 || 거친;
    if (앞편 && 다시못잼 && !컨셉밖.includes('편빠르기') && 판정 === '통과') {
      판정 = '걸림(다시 재지 못함)';
      갈래 = Array.isArray(앞편.갈래) && 앞편.갈래.length ? 앞편.갈래.map(String) : ['편 빠르기'];
      이어온고칠 = 고칠잇기(앞편);
      경고.push(`앞 회차(${앞.폴더})의 편 빠르기 걸림을 이번에 다시 재지 못해(${편값 == null ? '잰 줄 없음' : 보이기만 ? '보이기만' : '정렬기로 구간을 맞추지 못함'}) 걸림으로 잇는다`);
    }
    const 매김 = 일부러(편줄이름, 판정);
    귀.편 = { 이름: 편줄이름, 컷: null, 값: { 편빠르기: 편값 == null ? null : 반올림(편값, 2) }, 보인: 편매김.보인, 걸린항목: 걸린, 판정: 매김.판정, 출처: 걸린.length || 이어온고칠 ? ['기계'] : [], 갈래,
      ...(이어온고칠 ? { 이어온고칠 } : {}), ...(매김.일부러 ? { 일부러: 매김.일부러 } : {}) };
  }
  // 편의 상태는 켠 귀가 막혔을 때만 내린다(설정 끔 · --귀없이는 「잼」 그대로 — 맨 위 글은 그래도 모델의 귀가 듣지 않았다고 적는다)
  if (귀.상태 === '잼' && 귀.모델의귀.상태 === '못 믿음') 귀.상태 = '귀 못 믿음';
  else if (귀.상태 === '잼' && ['못 들음', '기한 넘김', '본보기 없음'].includes(귀.모델의귀.상태)) 귀.상태 = '모델의 귀 못 들음';
  return 끝내기();
}

/* 귀결과 줄에서 모델이 걸은 갈래만 → [갈래]. 「모델갈래」 칸(이 판부터 적는다)이 있으면 그것, 모델 답이 확인이면 그 답의 갈래,
 * 둘 다 없는 옛 줄은 「갈래」에서 기계가 걸은 항목의 갈래를 뺀다(GPT 6.2 재검수 GC11) */
function 모델갈래읽기(z) {
  if (!z || typeof z !== 'object') return [];
  if (Array.isArray(z.모델갈래)) return z.모델갈래.map(String);
  if (z.모델 && z.모델.결과 === '확인' && Array.isArray(z.모델.갈래)) return z.모델.갈래.map(String);
  // 기계 항목은 귀.json 줄의 걸린항목, 귀결과.json 줄의 세기(항목 → 세기) 칸에 있다
  const 기계항목들 = [...(Array.isArray(z.걸린항목) ? z.걸린항목.map((x) => x && x.항목) : []), ...(z.세기 && typeof z.세기 === 'object' ? Object.keys(z.세기) : [])];
  const 기계 = new Set(기계항목들.map((k) => 항목갈래[k]).filter(Boolean));
  return (Array.isArray(z.갈래) ? z.갈래.map(String) : []).filter((g) => !기계.has(g));
}

function 줄셈(귀) {
  const 모두 = [...(귀.줄 || []), ...(귀.편 ? [귀.편] : [])];
  const 셈 = (f) => 모두.filter(f).length;
  return {
    줄: (귀.줄 || []).filter((z) => !z.이어옴).length,
    // 대사가 있는데 소리 줄기가 없는 최종본은 걸림 하나로 센다 — 귀결과.json · 판 도구 요약 · 영상관문대조가 같은 수를 읽게(origin-261205-video-gate-e GD2)
    걸림: 셈((z) => z.판정 === '걸림') + (귀.상태 === '소리 없음' ? 1 : 0),
    다시재지못함: 셈((z) => z.판정 === '걸림(다시 재지 못함)'),
    확인: 셈((z) => z.판정 === '확인'),
    다시듣지못함: 셈((z) => z.판정 === '확인(다시 듣지 못함)'),
    참고: 셈((z) => z.판정 === '참고'),
    못맞춤: 셈((z) => z.판정 === '구간 못 맞춤' || (z.시작 === null && !z.이어옴 && z.이름 !== 편줄이름)),
    못들음: 셈((z) => z.판정 === '못 들음'),
    통과: 셈((z) => z.판정 === '통과'),
    일부러: 셈((z) => !!z.일부러),
  };
}

/* ───────── 싣기 ───────── */

const 귀상태갈래 = (상태, 까닭) => {
  if (상태 === '못 들음') {
    if (/ENOENT|not found|찾을 수 없|못 띄/i.test(까닭)) return 'agy 없음';
    if (/G1|크레딧|API 키|구독 설정|useG1|apiKey|provider/i.test(까닭)) return '구독 설정 막힘';
    if (/몫|quota|limit|한도|429|로그인|login|auth/i.test(까닭)) return '몫 · 로그인';
    if (/답 꼴|JSON/i.test(까닭)) return '답 꼴';
    return '부르기 실패';
  }
  return 상태 || '';
};

/* 귀.json → 귀결과.json(올라가는 파일). 들린 말 · 원고 글 · 모델이 적은 까닭 · 경로는 싣지 않는다. */
function 귀결과만들기(귀) {
  const 수 = 귀.수 || 줄셈(귀);
  const 모두 = [...(귀.줄 || []), ...(귀.편 ? [귀.편] : [])];
  const 걸리거나확인 = 모두.filter((z) => /^걸림|^확인/.test(z.판정));
  const 줄 = 걸리거나확인.map((z) => {
    const 항목들 = z.걸린항목 || [];
    const 걸린쪽 = 항목들.filter((x) => x.세기 === '걸림' || /^걸림/.test(z.판정));
    const 이은 = z.이어온고칠 || { 고칠곳: [], 고칠법: [] };
    return {
      이름: z.이름, 컷: z.컷 || null, 초: [z.시작 ?? null, z.끝 ?? null], 판정: z.판정, 출처: z.출처 || [], 갈래: z.갈래 || [],
      값: Object.fromEntries(항목들.map((x) => [x.항목, x.값])),
      세기: { ...(z.이어온세기 && typeof z.이어온세기 === 'object' ? z.이어온세기 : {}), ...Object.fromEntries(항목들.map((x) => [x.항목, x.세기])) },
      고칠곳: [...new Set([...걸린쪽.map((x) => x.고칠곳), ...이은.고칠곳].filter(Boolean))],
      고칠법: [...new Set([...걸린쪽.map((x) => x.고칠법), ...이은.고칠법].filter(Boolean))],
      ...(Array.isArray(z.모델갈래) && z.모델갈래.length ? { 모델갈래: z.모델갈래 } : {}),
      ...(z.일부러 ? { 일부러: z.일부러 } : {}),
    };
  });
  const 먼저 = 줄.filter((z) => /^확인/.test(z.판정) || z.일부러).map((z) => ({ 이름: z.이름, 컷: z.컷, 초: z.초, 갈래: z.갈래, 판정: z.판정, ...(z.일부러 ? { 일부러: z.일부러 } : {}) }));
  const 귀상태 = 귀.모델의귀 || {};
  return {
    판: 1, 도구: 'tools/마감귀.js 싣기', 상태: 귀.상태, 줄얻은길: 귀.줄얻은길,
    최종: { 이름: 귀.최종 && 귀.최종.이름, 지문: 귀.최종 && 귀.최종.지문 },
    받아쓰기: 귀.받아쓰기 ? 귀.받아쓰기.길 : null, 정렬: 귀.정렬 ? 귀.정렬.길 : null,
    모델의귀: { 상태: 귀상태.상태, 갈래: 귀상태갈래(귀상태.상태, 귀상태.까닭 || ''), 모델: 귀상태.모델, 본보기: 귀상태.본보기 || [], agy호출: 귀상태.agy호출 || 0, 들은줄: 귀상태.들은줄수 || 0, 안들은줄: 귀상태.안들은줄수 || 0 },
    수: { ...수, 먼저들어보실자리: 먼저.length },
    줄, 먼저들어보실자리: 먼저,
  };
}

const 초글 = (초) => (초 && 초[0] != null ? `${Number(초[0]).toFixed(1)}초` : '초 모름');
function 맨위글(결과) {
  const 조각 = [];
  if (결과.상태 === '소리 없음') 조각.push('대사가 있는데 최종본에 소리가 없다');
  if (결과.상태 === '못 잼') 조각.push('받아쓰기를 못 해 말을 재지 못했다');
  if (결과.줄얻은길 === '받아쓰기') 조각.push(원고없음글);
  if (결과.상태 === '보이기만') 조각.push('구간을 못 맞춘 줄이 절반을 넘어 귀는 숫자만 보였다');
  else if (결과.정렬 && !['정렬기', '못 함'].includes(결과.정렬) && 결과.상태 !== '말 없음' && 결과.수 && 결과.수.줄 > 결과.수.못맞춤) 조각.push(거친구간글);
  if (결과.모델의귀 && 결과.모델의귀.상태 !== '들음' && !['말 없음', '소리 없음', '못 잼'].includes(결과.상태)) 조각.push(못들음글);
  const 먼저 = 결과.먼저들어보실자리 || [];
  조각.push(먼저.length
    ? `먼저 들어 보실 자리 ${먼저.length}곳: ${먼저.map((z) => `${초글(z.초)} ${z.컷 || '컷 없음'} ${(z.갈래 || []).join(' · ') || z.판정}${z.일부러 ? `(일부러: ${z.일부러})` : ''}`).join(' / ')}`
    : '먼저 들어 보실 자리 없음');
  return `귀 — ${조각.join('. ')} ${맨위표식}`.replace(/[\r\n]+/g, ' ');
}
function 귀절(결과) {
  const 수 = 결과.수;
  const 머리 = [
    `## 귀`, '',
    `상태 ${결과.상태} · 줄 얻은 길 ${결과.줄얻은길 || '없음'} · 줄 ${수.줄} · 걸림 ${수.걸림} · 걸림(다시 재지 못함) ${수.다시재지못함} · 확인 ${수.확인} · 확인(다시 듣지 못함) ${수.다시듣지못함} · 참고 ${수.참고} · 구간 못 맞춤 ${수.못맞춤} · 못 들음 ${수.못들음}`,
    `모델의 귀 ${결과.모델의귀.상태}${결과.모델의귀.갈래 && 결과.모델의귀.갈래 !== 결과.모델의귀.상태 ? `(${결과.모델의귀.갈래})` : ''} · agy ${결과.모델의귀.agy호출}번 · 들은 줄 ${결과.모델의귀.들은줄} · 안 들은 줄 ${결과.모델의귀.안들은줄}`,
    '',
  ];
  const 표 = 결과.줄.length
    ? ['| 줄 | 컷 | 초 | 판정 | 갈래 | 값 | 고칠 곳 | 고칠 법 |', '|---|---|---|---|---|---|---|---|',
      ...결과.줄.map((z) => `| ${z.이름} | ${z.컷 || ''} | ${초글(z.초)} | ${z.판정}${z.일부러 ? `(일부러: ${z.일부러})` : ''} | ${(z.갈래 || []).join(' · ')} | ${Object.entries(z.값).map(([k, v]) => `${k} ${v}`).join(' · ')} | ${z.고칠곳.join(' · ')} | ${z.고칠법.join(' · ')} |`.replace(/\n/g, ' '))]
    : ['걸리거나 확인인 줄이 없다.'];
  return [절시작, ...머리, ...표, 절끝].join('\n');
}
/* 보고.md에 제 절과 맨 위 한 줄만 쓴다(여러 번 돌려도 한 벌) → 새 글.
 * 표식은 줄 단위로만 찾는다(GD3) — 절은 줄 전체가 절시작인 줄부터 줄 전체가 절끝인 줄까지(마지막 한 벌, 늘 맨 끝에 쓴다), 맨 위 글은 「귀 — 」로 시작해
 * 맨위표식으로 끝나는 덩이(옛 판의 여러 줄 「일부러」 까닭으로 갈라진 덩이도 「귀 — 」 줄부터 표식 줄까지 함께)다. 검수자 메모가 표식을 글 안에 따와도 건드리지 않는다. */
function 보고고치기(글, 결과) {
  let 줄들 = String(글).split('\n');
  const 맨줄 = (l) => l.replace(/\r$/, '').trim();
  // 코드 펜스(``` · ~~~) 안의 줄 — 맨 위 덩이와 절의 표식을 찾을 때 모두 건너뛴다(펜스 여닫는 줄도 안으로 센다)
  const 펜스표 = (xs) => {
    const 안 = [];
    let 펜스 = null;
    for (const l of xs) {
      const m = /^(`{3,}|~{3,})/.exec(맨줄(l));
      // 닫는 줄은 펜스 뒤에 빈칸 · 탭만 둔다(CommonMark) — 「~~~python」처럼 정보 글이 붙은 줄은 닫지 않는다(origin-261205-video-gate-e GD5)
      const 닫음 = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l.replace(/\r$/, ''));
      if (펜스) { 안.push(true); if (닫음 && 닫음[1][0] === 펜스[0] && 닫음[1].length >= 펜스.length) 펜스 = null; continue; }
      // 빈칸 넷 · 탭으로 들여쓴 줄(들여쓴 코드 블록)도 안으로 센다 — 우리가 쓰는 표식은 들여쓰지 않으므로, 검수자가 들여써 따온 표식을 trim으로 살려
      // 실제 귀 절로 잡고 그 사이 메모를 지우지 않게(origin-261205 마감 검수 GD1). 들여쓴 ```는 CommonMark에서도 펜스를 열지 않는다
      if (/^(?: {4}| {0,3}\t)/.test(l)) { 안.push(true); continue; }
      if (m) { 펜스 = m[1]; 안.push(true); continue; }
      안.push(false);
    }
    return 안;
  };
  // 맨 위 덩이: 「귀 — 」로 시작하는 줄부터 맨위표식으로 끝나는 줄까지(사이에 빈 줄 · 제목이 없을 때만 — 옛 판의 여러 줄 「일부러」 까닭).
  // 검수자 메모가 코드 블록으로 따온 맨 위 줄은 덩이로 보지 않는다 — 펜스 안 줄을 지우면 메모의 코드 블록이 깨진다(GPT 검수 GC5)
  let 맨위펜스 = 펜스표(줄들);
  for (let i = 줄들.length - 1; i >= 0; i -= 1) {
    if (맨위펜스[i] || !맨줄(줄들[i]).endsWith(맨위표식)) continue;
    let 첫 = -1;
    for (let j = i; j >= Math.max(0, i - 30); j -= 1) {
      if (맨위펜스[j]) break;
      if (/^귀 — /.test(맨줄(줄들[j]))) { 첫 = j; break; }
      if (j < i && (!맨줄(줄들[j]) || /^#/.test(맨줄(줄들[j])))) break;
    }
    if (첫 < 0) continue;
    const 빈줄도 = 첫 === 0 && /^\r?$/.test(줄들[i + 1] ?? 'x') ? 1 : 0;
    줄들.splice(첫, i - 첫 + 1 + 빈줄도);
    맨위펜스 = 펜스표(줄들);
    i = 첫;
  }
  // 절: 줄 전체가 절시작인 줄(뒤에서부터)과 그 아래에서 가장 먼저 나오는 줄 전체가 절끝인 줄 사이. 코드 펜스(``` · ~~~) 안의 줄은 표식으로 보지 않는다 —
  // 마지막 절끝을 짝으로 잡으면 귀 절 뒤에 검수자가 코드 블록으로 따온 절끝까지 그 사이 글을 통째로 지운다(GPT 6.2 재검수 GC3)
  const 펜스안 = 펜스표(줄들);
  const 표식줄 = (i, 표식) => !펜스안[i] && 맨줄(줄들[i]) === 표식;
  let 끝줄 = -1; let 시작줄 = -1;
  for (let i = 줄들.length - 1; i >= 0 && 시작줄 < 0; i -= 1) {
    if (!표식줄(i, 절시작)) continue;
    for (let j = i + 1; j < 줄들.length; j += 1) if (표식줄(j, 절끝)) { 시작줄 = i; 끝줄 = j; break; }
  }
  if (시작줄 >= 0) 줄들.splice(시작줄, 끝줄 - 시작줄 + 1);
  const 본 = 줄들.join('\n').replace(/[\r\n]+$/, '');
  줄들 = 본.split('\n');
  const 제목 = 줄들.findIndex((l) => /^#\s/.test(l));
  if (제목 >= 0) 줄들.splice(제목 + 1, 0, 맨위글(결과)); else 줄들.unshift(맨위글(결과), '');
  return `${줄들.join('\n')}\n\n${귀절(결과)}\n`;
}

function 싣기(폴더) {
  const 검수폴더 = path.basename(path.resolve(폴더)) === '판' ? path.dirname(path.resolve(폴더)) : path.resolve(폴더);
  const 귀파일 = path.join(검수폴더, '판', '귀.json');
  let 귀;
  try { 귀 = JSON.parse(fs.readFileSync(귀파일, 'utf8')); } catch { return { 끝코드: 3, 까닭: '판/귀.json이 없다 — 마감 관문 판(영상관문판.py --관문 마감)이 마감귀를 돌렸는지 본다' }; }
  // 같은 마감 폴더를 다시 쓴 회차에서 이번 마감귀가 막히거나 못 돌았는데 옛 귀.json이 남아 있으면 그 옛 결과를 싣지 않는다(GPT 검수 GC6).
  // 판 도구가 판목록에 적은 이번 회차의 마감귀 상태와 최종본 지문으로 가린다 — 판목록이 없거나 그 칸이 없는 옛 판(귀.json만 단독으로 만든 경우)은 그대로 싣는다.
  const 판목록파일 = path.join(검수폴더, '판', '판목록.json');
  if (fs.existsSync(판목록파일)) {
    let 판목록;
    try { 판목록 = JSON.parse(fs.readFileSync(판목록파일, 'utf8')); } catch { return { 끝코드: 3, 까닭: '판/판목록.json을 읽지 못해 귀.json이 이번 회차 결과인지 가리지 못했다 — 싣지 않는다' }; }
    const 귀상태 = 판목록 && typeof 판목록 === 'object' ? 판목록.마감귀 : undefined;
    if (귀상태 !== undefined && !(귀상태 && (귀상태.상태 === '받음' || 귀상태.상태 === '안 켬'))) {
      return { 끝코드: 2, 까닭: `이번 회차의 마감귀가 결과를 내지 못했다(판목록 마감귀: ${(귀상태 && 귀상태.상태) || '모름'}${귀상태 && 귀상태.까닭 ? ` — ${String(귀상태.까닭).slice(0, 200)}` : ''}) — 남은 판/귀.json은 옛 결과일 수 있어 싣지 않는다` };
    }
    // 「안 켬」(관문이 마감귀를 띄우지 않게 설정된 회차)에는 판 도구가 옛 귀.json을 지우지 않는다. 영상은 그대로 두고 컷표 원고만 고친 회차면 최종본 지문도
    // 같아 옛 원고의 귀가 실린다 — 이번 판목록보다 뒤에 쓴 귀.json(이 판을 지은 뒤 손으로 돌린 귀)만 싣는다(origin-261205 마감 검수 GD5)
    if (귀상태 && 귀상태.상태 === '안 켬') {
      let 귀때; let 판때;
      try { 귀때 = fs.statSync(귀파일).mtimeMs; 판때 = fs.statSync(판목록파일).mtimeMs; } catch { 귀때 = 0; 판때 = 1; }
      if (!(귀때 > 판때)) return { 끝코드: 2, 까닭: '이번 회차는 관문이 마감귀를 켜지 않았고(판목록 마감귀: 안 켬) 판/귀.json이 이번 판목록보다 먼저 쓰였다 — 옛 원고의 귀일 수 있어 싣지 않는다(이번 최종본으로 마감귀를 다시 돌린 뒤 싣는다)' };
    }
    const 판지문 = 판목록 && typeof 판목록 === 'object' ? 판목록.최종지문 : undefined;
    if (판지문 !== undefined) {
      const 귀지문 = 귀.최종 && 귀.최종.지문;
      if (!판지문 || 귀지문 !== 판지문) return { 끝코드: 2, 까닭: '판/귀.json의 최종본 지문이 이번 회차 판목록의 최종본 지문과 다르다 — 옛 최종본의 귀라 싣지 않는다' };
    }
    // 영상은 그대로 두고 컷표 원고만 고친 회차 — 옛 원고로 시작한 귀가 판목록보다 늦게 끝나도 컷표 지문이 달라 싣지 않는다(origin-261205-…-close-r2 GA14)
    const 판컷표지문 = 판목록 && typeof 판목록 === 'object' ? 판목록.컷표지문 : undefined;
    if (판컷표지문 !== undefined) {
      if (!판컷표지문 || !귀.컷표지문 || 귀.컷표지문 !== 판컷표지문) return { 끝코드: 2, 까닭: '판/귀.json을 잰 컷표가 이번 회차 판목록의 컷표와 다르다(컷표 지문이 없거나 다름) — 옛 원고의 귀라 싣지 않는다(이번 컷표로 마감귀를 다시 돌린 뒤 싣는다)' };
    }
  }
  const 결과 = 귀결과만들기(귀);
  fs.writeFileSync(path.join(검수폴더, '귀결과.json'), `${JSON.stringify(결과, null, 1)}\n`, 'utf8');
  const 보고 = path.join(검수폴더, '보고.md');
  let 보고씀 = false;
  if (fs.existsSync(보고)) { fs.writeFileSync(보고, 보고고치기(fs.readFileSync(보고, 'utf8'), 결과), 'utf8'); 보고씀 = true; }
  return { 끝코드: 0, 결과, 보고씀 };
}

/* ───────── 망가뜨리기 ───────── */

const 망가단계 = Object.freeze([
  { 이름: '대역-4dB', 단계: '2~5kHz 4dB 낮춤', 흠갈래: '먹먹함', af: '4' },
  { 이름: '대역-8dB', 단계: '2~5kHz 8dB 낮춤', 흠갈래: '먹먹함', af: '8' },
  { 이름: '대역-12dB', 단계: '2~5kHz 12dB 낮춤', 흠갈래: '먹먹함', af: '12' },
  { 이름: '빠르게10', 단계: '10% 빠르게', 흠갈래: '빠르기', 빠르기: 1.1 },
  { 이름: '빠르게20', 단계: '20% 빠르게', 흠갈래: '빠르기', 빠르기: 1.2 },
  { 이름: '느리게10', 단계: '10% 느리게(음높이를 지키는 감속)', 흠갈래: '빠르기', 빠르기: 0.9 },
  { 이름: '앞자름0.1', 단계: '첫 0.1초 자름', 흠갈래: '잘림', 자름: 0.1 },
  { 이름: '앞자름0.2', 단계: '첫 0.2초 자름', 흠갈래: '잘림', 자름: 0.2 },
]);
function 망가뜨리기(줄wav, 출력, { 곡 = null } = {}) {
  fs.mkdirSync(출력, { recursive: true });
  const 앞 = path.basename(줄wav).replace(/\.[^.]+$/, '');
  const 만든 = []; const 못 = [];
  const 돌려 = (이름, args) => {
    const 파일 = path.join(출력, `${앞}__${이름}.wav`);
    const r = spawnSync(FFMPEG(), ['-v', 'error', '-nostdin', '-y', ...args, '-c:a', 'pcm_s16le', 파일], { encoding: 'utf8' });
    if (r.status !== 0 || !fs.existsSync(파일)) { 못.push(`${이름}: ${String(r.stderr || (r.error && r.error.message) || '').slice(-200)}`); return null; }
    return path.basename(파일);
  };
  for (const s of 망가단계) {
    let af;
    if (s.af) af = `firequalizer=gain_entry='entry(0,0);entry(1990,0);entry(2000,-${s.af});entry(5000,-${s.af});entry(5010,0);entry(24000,0)'`;
    else if (s.빠르기) af = `atempo=${s.빠르기}`;
    else af = `atrim=start=${s.자름},asetpts=PTS-STARTPTS`;
    const f = 돌려(s.이름, ['-i', 줄wav, '-af', af]);
    if (f) 만든.push({ 파일: f, 단계: s.단계, 흠갈래: s.흠갈래 });
  }
  if (곡) {
    for (const db of [3, 6]) {
      const f = 돌려(`곡+${db}dB`, ['-i', 줄wav, '-i', 곡, '-filter_complex', `[1:a]volume=${db}dB[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[o]`, '-map', '[o]']);
      if (f) 만든.push({ 파일: f, 단계: `곡을 ${db}dB 키워 섞음`, 흠갈래: '묻힘' });
    }
  }
  const 목록 = { 판: 1, 도구: 'tools/마감귀.js 망가뜨리기', 원본: path.basename(줄wav), 원본지문: 관문.sha256(줄wav), ...(곡 ? { 곡: path.basename(곡), 곡지문: 관문.sha256(곡) } : {}), 만든것: 만든, 못만든것: 못 };
  fs.writeFileSync(path.join(출력, '목록.json'), `${JSON.stringify(목록, null, 1)}\n`, 'utf8');
  return { 끝코드: 못.length ? 1 : 0, 목록 };
}

/* ───────── 명령 ───────── */

function 인자읽기(argv, 값있는) {
  const 위치 = []; const 깃발 = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (값있는.includes(k)) { 깃발[k] = argv[i + 1]; i += 1; } else 깃발[k] = true;
    } else 위치.push(a);
  }
  return { 위치, 깃발 };
}
const 사용법 = [
  '사용법:',
  '  node tools/마감귀.js <편 폴더> --영상 <최종.mp4> [--출력 <폴더>] [--설정 <파일>] [--귀없이] [--자막 <파일.srt> | --줄 <파일>] [--컷표 <컷표.json>] [--캐시 <폴더>] [--기한 <초>] [--json]',
  '  node tools/마감귀.js 싣기 <검수 폴더>',
  '  node tools/마감귀.js 망가뜨리기 <줄.wav> --출력 <폴더> [--곡 <곡.wav>]',
].join('\n');

function 화면글(귀) {
  const 수 = 귀.수;
  const 줄 = [
    `마감귀 — 상태 ${귀.상태} · 줄 얻은 길 ${귀.줄얻은길 || '없음'} · 줄 ${수.줄}(구간 못 맞춤 ${수.못맞춤}) · 걸림 ${수.걸림 + 수.다시재지못함} · 확인 ${수.확인 + 수.다시듣지못함} · 참고 ${수.참고} · 못 들음 ${수.못들음} · ${귀.걸린초}초`,
    `받아쓰기 ${귀.받아쓰기 ? 귀.받아쓰기.길 : '-'} · 구간 ${귀.정렬 ? 귀.정렬.길 : '-'} · 모델의 귀 ${귀.모델의귀.상태}${귀.모델의귀.까닭 ? `(${귀.모델의귀.까닭})` : ''} · agy ${귀.모델의귀.agy호출}번`,
  ];
  if (귀.상태 === '소리 없음' || 귀.상태 === '못 잼') 줄.push(...귀.상태까닭);
  if (귀.모델의귀.상태 !== '들음' && !['말 없음', '소리 없음', '못 잼'].includes(귀.상태)) 줄.push(못들음글);
  if (귀.줄얻은길 === '받아쓰기') 줄.push(원고없음글);
  for (const z of 귀.줄) {
    const v = z.값 || {};
    줄.push(`  ${z.이름} ${z.컷 || ''} ${z.시작 != null ? `${z.시작.toFixed(2)}~${z.끝.toFixed(2)}초` : '구간 없음'} · 빠르기 ${v.빠르기 ?? '-'} · 잘림 ${v.첫머리잘림 ?? '-'}/${v.말끝잘림 ?? '-'} · 크기차 ${v.크기차 ?? '-'} · 대역 ${v.대역 ?? '-'} · 닮음 ${v.닮음 ?? '-'} → ${z.판정}${z.갈래 && z.갈래.length ? `(${z.갈래.join(' · ')})` : ''}${z.일부러 ? ' 일부러' : ''}${z.못맞춤까닭 ? ` — ${z.못맞춤까닭}` : ''}`);
  }
  if (귀.편) 줄.push(`  ${귀.편.이름} · 가운데 빠르기 ${귀.편.값.편빠르기 ?? '-'} → ${귀.편.판정}`);
  for (const w of 귀.경고) 줄.push(`  알림: ${w}`);
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2)) {
  if (process.stdout.setEncoding) { try { process.stdout.setEncoding('utf8'); } catch { /* 무시 */ } }
  const 명령 = argv[0];
  if (!명령 || 명령 === '--help' || 명령 === '-h') { console.log(사용법); return 명령 ? 0 : 3; }
  if (명령 === '싣기') {
    if (!argv[1]) { console.error(사용법); return 3; }
    const r = 싣기(argv[1]);
    if (r.끝코드) { console.error(r.까닭); return r.끝코드; }
    console.log(`귀결과.json을 썼다 — 상태 ${r.결과.상태} · 걸림 ${r.결과.수.걸림 + r.결과.수.다시재지못함} · 먼저 들어 보실 자리 ${r.결과.수.먼저들어보실자리}${r.보고씀 ? ' · 보고.md 귀 절을 고쳤다' : ' · 보고.md가 없어 귀 절은 쓰지 않았다'}`);
    return 0;
  }
  if (명령 === '망가뜨리기') {
    const { 위치, 깃발 } = 인자읽기(argv.slice(1), ['출력', '곡']);
    if (!위치[0] || !깃발.출력) { console.error(사용법); return 3; }
    if (!ffmpeg있나()) { console.error('ffmpeg가 없다'); return 3; }
    const r = 망가뜨리기(위치[0], 깃발.출력, { 곡: 깃발.곡 || null });
    console.log(`망가뜨린 줄 ${r.목록.만든것.length}개와 목록.json을 썼다${r.목록.못만든것.length ? ` — 못 만든 것: ${r.목록.못만든것.join(' / ')}` : ''}`);
    return r.끝코드;
  }
  const { 위치, 깃발 } = 인자읽기(argv, ['영상', '출력', '설정', '자막', '줄', '컷표', '캐시', '기한']);
  if (!위치[0] || !깃발.영상 || (깃발.자막 && 깃발.줄)) { console.error(사용법); return 3; }
  if (!fs.existsSync(위치[0]) || !fs.existsSync(깃발.영상)) { console.error(`편 폴더나 영상이 없다: ${!fs.existsSync(위치[0]) ? 위치[0] : 깃발.영상}`); return 3; }
  let r;
  try {
    r = await 재기({ 편: 위치[0], 영상: 깃발.영상, 출력: 깃발.출력 || null, 설정파일: 깃발.설정 || null, 귀없이: !!깃발.귀없이, 자막: 깃발.자막 || null, 줄파일: 깃발.줄 || null, 컷표파일: 깃발.컷표 || null, 캐시: 깃발.캐시 || null, 기한초: 깃발.기한 ? Number(깃발.기한) : null });
  } catch (e) { console.error(`마감귀를 못 돌렸다: ${String((e && e.message) || e).slice(0, 400)}`); return 3; }
  console.log(깃발.json ? JSON.stringify(r.귀) : 화면글(r.귀));
  return r.끝코드;
}

module.exports = {
  기계값재기, 귀한묶음듣기, 세기매기기, 설정읽기, 문턱거리, 줄얻기, 줄파일읽기, srt읽기, 따옴말들, 이름짓기, 구간맞추기, 붙이기, 나눌자리, 컷구간들, 든컷,
  닮음셈, 맞는덩이들, 음절수, 들은글, 한자어수, 고유어수, 고유매김수, 수맞춤, 공개자리막기, 갈래지문짓기, 귀지시문, 귀답틀, 귀답읽기, 본보기검증, 답갈래, 구독듣기만들기, 캐시열쇠, 캐시자리, 앞귀결과찾기,
  낱말파일찾기, 글롭찾기, wav쓰기, wav길이, 소리풀기, 세기띠, 대역재기, ffmpeg있나, 재기, 싣기, 귀결과만들기, 보고고치기, 망가뜨리기, 망가단계, main,
  기본설정, 절시작, 절끝, 맨위표식, 못들음글, 원고없음글, 거친구간글, 편줄이름,
};

if (require.main === module) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 3; });
