#!/usr/bin/env node
// 현지어 사전 검문기(10-18) — 나라별 채널판 문안을 거른다(현지어 확인은 역번역 Opus · Fable · 아르곤 세 겹이 기준 — 원어민 검수는 11-02 기각). 몽골어 검문(tools/몽골어대조.js)의 두 겹만 옮겼다.
//   ① 원문을 안 보여 주는 문법·자연스러움 채점(아르곤) — 문장이 깨졌는지 + 「이 나라에서 불편한 표현 · 그림」(나라 프로필 금기를 같이 준다)
//   ② 다듬기를 막은 직역 역번역(flash) — 뜻이 흘렀는지. 역번역↔한국어 원문의 «뜻» 대조는 사람(또는 Claude)이 한국어 둘을 견줘 한다.
// 몽골어의 맞춤법 사전(spellcheck.mn) 같은 자는 다른 언어엔 없다 — 그래서 이 도구의 「정상」은 «거름망 통과»일 뿐 확정이 아니다.
//
// 10-25부터 퀴즈 밖 화면 글 편(몽골 화면 글 릴스를 샤오훙수 간체 · 틱톡 버마어로 옮긴 판)도 넣는다 — 기획장부/LAB.md 머리말 「두 채널 판」.
//
// 11-10 줄 단위로 고침(LAB 하루 두 편 설계 13, docs/마케팅/LAB_하루두편_설계_20261110/README.md):
//   - 결과를 줄마다 낸다(예전엔 가장 나쁜 줄 하나로 판정해 하루치가 한 줄 탓에 「어색」이 되고 어느 편인지 못 갈랐다). 줄마다 id · 편 · 판본이 붙는다.
//   - 뜻 · 정답 · 예문 칸은 「직역과 같은지」, 개그 · 해설 · 딱지 칸은 「웃음 의도가 같은지」로 나눠 묻는다(역번역에 웃음 까닭을 따로 받는다).
//   - 문장마다 id와 장면 맥락을 붙이고, 원문은 숨기고, 순서를 섞어(같은 입력이면 늘 같은 순서) 4줄 묶음으로 보낸다
//     (현장 노트 AI_CLI — 큰 묶음의 「정상」은 문장 지적을 놓쳤다. 12-03 12줄 묶음은 카본이 빈 답 · 330초 시간 초과를 자주 내서 4줄로 줄였다.
//     --묶음 <n> 또는 SYNK_LOCALCHECK_BATCH로 바꾼다).
//   - 12-03 빈 답이면 스키마 없이 한 번, 답에서 빠진 줄은 그 줄만 한 번 더 묻는다(묶음마다 종류별 한 번뿐). 판정불능 · 역번역 없음으로 끝난
//     앞 결과는 잇지 않고 다음 실행이 저절로 다시 묻는다(사람 판정이 붙은 줄은 잇는다).
//   - --이전 <앞 판 파일>: Fable이 고친 최종 판을 넣을 때 바뀐 줄만 다시 보고, 그대로인 줄은 앞 판 결과(<앞 판>.대조.json)를 잇는다.
//   - 원문을 안 본 새 Opus 하위 에이전트에게 줄 직역 역번역 질문(<결과>.역번역_질문.md)을 같이 만든다. 받은 답은
//     --대조표 <결과.json> --역번역답 <답 파일>로 줄마다 원문 · flash 직역 · Opus 직역을 나란히 붙인다(호출 없음).
//
// 쓰는 법:  node tools/현지어대조.js --언어 "태국어" --파일 <경로>                 (예전 꼴 — 그대로 된다)
//          파일 형식 = 한국어 원문 블록 / 단독 줄 `---` / 번역 블록 (줄마다 같은 번호를 달면 그 번호가 줄 id가 된다. [화면 글] 같은 꺾쇠 줄은 구역 이름)
//          또는 --파일 <판본 글.json>(tools/lib/판본글.js 꼴 — 줄 id · 칸 · 원문 · 장면이 다 들었다). --파일은 여럿 줘도 된다(하루치 묶음 — 언어는 하나).
//          --나라 TH,MY  「불편한 표현 · 그림」 칸에 줄 나라 금기(기본: 판본 글 나라 → 그 언어의 나라). --웃음 <id,id> 예전 꼴에서 웃음 칸 줄.
//          --선필터 또는 SYNK_ENABLE_L1_LOCALCHECK=1로 기계 파손과 문법 점수를 먼저 확인한다. 역번역은 파손 줄만 뺀다.
//          --맥락 "<어떤 글인지>" 학습 쇼츠가 아닌 글(앱 화면 글 등)의 채점 전제를 바꾼다. --문법만 역번역을 이미 따로 했을 때 직역을 건너뛴다(11-09 PULSE 영어 앱 글).
//          --이전 <앞 판 파일> 바뀐 줄만 다시. --밖 <결과.json> 결과 자리(기본 <첫 파일>.대조.json).
//          node tools/현지어대조.js --대조표 <결과.json> --역번역답 <Opus 답 파일>   ← 호출 없이 Opus 직역을 붙여 줄마다 나란히 보인다
//          node tools/현지어대조.js --판본 <편 폴더> --키 <판본 키> [--기록 --뜻대조 "<본 것>"] [--판정 "<줄 id>=<까닭>"]… [--다시 <id,…> | --다시모두]
//            ← 11-11 판본 기록(Fable 5.2 끝 판 검수 P2-4, 아래 「판본 기록」): 그 판본의 글.json을 통째로 대조해 준비.json 「돌림」.판본[키].검수.현지어에 적는다
//          모델: 문법 = GEMINI_GRAMMAR_MODEL || gemini-4-carbon(high — 11-11 「제미나이 검수는 전부 카본」, agy에는 max가 없다), 역번역 = --역모델 || GEMINI_MODEL
//          || gemini-4-hydrogen(사고 수준은 모델정책 기본 high — 판정이 아니라 곧이곧대로 옮기는 층. 12-03 agy에서 gemini-3.8-flash가 빠져 그 자리의 hydrogen을 쓴다).
//          통로는 Google AI 구독이다 — 12-18 유호님 「옮겨 줘」부터 같은 Ultra 계정의 AI 스튜디오 놀이터(같은 카본 · 하이드로젠 high)가 먼저 받고,
//          막히면 agy 로그인 계정으로 한 번 넘긴다(lib/제미나이구독호출.js 「AI 스튜디오 먼저」, 손 스위치 SYNK_CARBON_ROUTE=agy면 처음부터 agy).
//          --묶음 <n>(또는 SYNK_LOCALCHECK_BATCH) 한 번에 보낼 줄 수(기본 4). --동시 <n>(또는 SYNK_LOCALCHECK_PARALLEL) 나란히 보낼 묶음 수
//          (스튜디오 길이면 기본 3 — 부름마다 공용 차례 줄을 하나씩 잡는다. agy 길은 1).
// 종료코드: 0 = 모든 줄 문법 「정상」 · 불편 없음 + 역번역 받음 · 2 = 검수 필요한 줄이 있음(어색·파손·불편·판정불능·역번역 실패) · 1 = 실행 오류
// ⚠ 우리가 쓴 공개 카피 전용 — 남이 보낸 글은 넣지 않는다(본문이 프롬프트에 실린다).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { L0줄검사, L0기계파손, L1문법선필터, 포집현지어판정 } = require('./lib/현지어선검사.js');
const 선필터사용 = (argv) => argv.includes('--선필터') || process.env.SYNK_ENABLE_L1_LOCALCHECK === '1';
const 묶음크기 = 4;
const 기본역모델 = 'gemini-4-hydrogen';
const 웃음칸 = new Set(['딱지', '개그', '해설']);
const 판정들 = ['정상', '어색', '파손'];

function 인자(argv, 이름) {
  const i = argv.indexOf(이름);
  return i > -1 ? argv[i + 1] : undefined;
}
function 인자들(argv, 이름) {
  const out = [];
  argv.forEach((a, i) => { if (a === 이름 && argv[i + 1]) out.push(argv[i + 1]); });
  return out;
}

function 파일분해(text) {
  const 줄 = String(text).replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
  const 칸 = 줄.findIndex((l) => l.trim() === '---');
  if (칸 < 1) return null;
  const ko = 줄.slice(0, 칸).join('\n').trim();
  const 번역 = 줄.slice(칸 + 1).join('\n').trim();
  return ko && 번역 ? { ko, 번역 } : null;
}

/** 블록 → [{번호|null, 글, 구역}] — 「12. 글」은 번호를 id로, 「[화면 글]」은 구역 이름으로 */
function 블록줄(block) {
  const out = [];
  let 구역 = null;
  for (const raw of String(block).split('\n')) {
    const l = raw.trim();
    if (!l) continue;
    const 머리 = l.match(/^\[(.+)\]$/);
    if (머리) { 구역 = 머리[1]; continue; }
    const m = l.match(/^(\d+)[.)]\s*(.*)$/);
    out.push(m ? { 번호: m[1], 글: m[2], 구역 } : { 번호: null, 글: l, 구역 });
  }
  return out;
}

/** 예전 꼴(한국어 / --- / 번역) → 줄 목록. 번호가 양쪽에 있으면 번호로, 없으면 차례로 짝짓는다. */
function 예전꼴줄(text, { 이름 = '', 웃음 = [] } = {}) {
  const 짝 = 파일분해(text);
  if (!짝) return null;
  const ko = 블록줄(짝.ko), tr = 블록줄(짝.번역);
  const 번호짝 = tr.length && tr.every((x) => x.번호) && ko.every((x) => x.번호);
  const 경고 = [];
  if (!번호짝 && ko.length !== tr.length) 경고.push(`원문 ${ko.length}줄 · 번역 ${tr.length}줄 — 수가 달라 차례로 짝지었다(번호를 달면 번호로 짝짓는다)`);
  const 웃 = new Set(웃음.map(String));
  const 줄 = tr.map((t, i) => {
    const id = t.번호 || String(i + 1);
    const k = 번호짝 ? ko.find((x) => x.번호 === t.번호) : ko[i];
    if (번호짝 && !k) 경고.push(`번역 ${id}번과 짝인 원문이 없다`);
    return { id, 편: 이름, 판본: null, 칸: null, 대조: 웃.has(id) ? '웃음' : '직역', 원문: k ? k.글 : '', 글: t.글, 장면: t.구역 || '' };
  });
  return { 줄, 경고, 한국어: 짝.ko, 번역: 짝.번역 };
}

/** 판본 글(JSON) → 줄 목록. 한국어 · 읽기 줄은 옮긴 글이 아니라 뺀다. */
function 판본글줄(자료, 이름, { 선필터 = false } = {}) {
  const 한국어 = new Set(['한국어', '읽기']);
  return (자료.줄 || []).filter((z) => !한국어.has(z.칸) && (선필터 || String(z.글 || '').trim())).map((z) => ({
    id: z.id, 편: 자료.편 || 이름, 판본: 자료.판본 || null, 칸: z.칸 || null,
    대조: z.대조 === '웃음' || z.대조 === '직역' ? z.대조 : (웃음칸.has(z.칸) ? '웃음' : '직역'),
    원문: z.원문 || '', 글: 선필터 && !String(z.글 ?? '').trim() ? '' : String(z.글 ?? '').replace(/\n/g, ' / '), 장면: z.장면 || '',
  }));
}

/** 파일 하나 → { 줄, 언어(판본 글이면), 나라, 경고 } */
function 파일읽기(file, { 웃음 = [], 선필터 = false } = {}) {
  const text = fs.readFileSync(file, 'utf8');
  const 이름 = path.basename(file);
  if (/\.json$/i.test(file)) {
    const 자료 = JSON.parse(text.replace(/^﻿/, ''));
    if (자료.꼴 !== '판본글/1') throw new Error(`${이름}: 판본 글(꼴 「판본글/1」)이 아니다`);
    return { 줄: 판본글줄(자료, 이름, { 선필터 }), 언어: 자료.언어 || null, 나라: [].concat(자료.나라 || []), 경고: [] };
  }
  const r = 예전꼴줄(text, { 이름, 웃음 });
  if (!r) throw new Error(`${이름}: 파일 형식이 아니다 — 한국어 원문 / 단독 줄 --- / 번역 순이어야 한다`);
  return { 줄: r.줄, 언어: null, 나라: [], 경고: r.경고, 한국어: r.한국어, 번역: r.번역 };
}

/** 같은 입력이면 늘 같은 순서로 섞는다(내용 지문으로 씨앗) */
function 섞기(list, 씨앗글) {
  let s = crypto.createHash('sha256').update(씨앗글).digest().readUInt32LE(0) || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function 묶기(list, n = 묶음크기) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}
/** --묶음 <n> → SYNK_LOCALCHECK_BATCH → 기본 4. 1 이상의 정수가 아니면 멈춘다(실행 오류). */
function 묶음크기읽기(argv = [], env = process.env) {
  const i = argv.indexOf('--묶음');
  let 값;
  if (i > -1) {
    값 = argv[i + 1];
    if (값 === undefined || String(값).startsWith('--')) throw new Error('--묶음 뒤에 줄 수(1 이상의 정수)가 없다');
  } else {
    값 = env.SYNK_LOCALCHECK_BATCH;
    if (값 === undefined || String(값).trim() === '') return 묶음크기;
  }
  const 글 = String(값).trim();
  const n = Number(글);
  if (!/^\d+$/.test(글) || !Number.isSafeInteger(n) || n < 1) {
    throw new Error(`${i > -1 ? '--묶음' : 'SYNK_LOCALCHECK_BATCH'}는 1 이상의 정수여야 한다(받은 값: ${값})`);
  }
  return n;
}
const 동시상한 = 8; // 공용 차례 gemini 줄 수 — 그보다 많이 서도 줄을 기다릴 뿐이다
/** 이 PC에서 검수를 agy로 먼저 돌리는 기간(2027-01-03까지)인가 — 카본웹부르기.js 통로고르기와 같은 시계를 본다. 서버와 가짜 agy 시험은 아니오. */
function agy검수기간인가(env = process.env, 플랫폼 = process.platform) {
  if (플랫폼 !== 'win32' || /\.[cm]?js$/i.test(String(env.SYNK_AGY_BIN || ''))) return false;
  const { 검수시계, 검수agy끝 } = require('./lib/카본웹부르기.js');
  return 검수시계() < 검수agy끝;
}
/** --동시 <n> → SYNK_LOCALCHECK_PARALLEL → 기본값. 1 ~ 8의 정수가 아니면 멈춘다(실행 오류). */
function 동시읽기(argv = [], env = process.env, 기본 = 1) {
  const i = argv.indexOf('--동시');
  let 값;
  if (i > -1) {
    값 = argv[i + 1];
    if (값 === undefined || String(값).startsWith('--')) throw new Error('--동시 뒤에 묶음 수(1 ~ 8의 정수)가 없다');
  } else {
    값 = env.SYNK_LOCALCHECK_PARALLEL;
    if (값 === undefined || String(값).trim() === '') return 기본;
  }
  const 글 = String(값).trim();
  const n = Number(글);
  if (!/^\d+$/.test(글) || !Number.isSafeInteger(n) || n < 1 || n > 동시상한) {
    throw new Error(`${i > -1 ? '--동시' : 'SYNK_LOCALCHECK_PARALLEL'}는 1 ~ ${동시상한}의 정수여야 한다(받은 값: ${값})`);
  }
  return n;
}
const 열쇠 = (z) => (z.편 ? `${z.편}#${z.id}` : z.id);
const 줄표시 = (z) => `[${열쇠(z)}] (${z.대조}${z.칸 ? ` · ${z.칸}` : ''}${z.장면 ? ` · 장면: ${z.장면}` : ''}) ${z.글}`;

const 문법스키마 = {
  type: 'object',
  properties: {
    줄: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, 판정: { type: 'string', enum: 판정들 }, 문제: { type: 'string' }, 고침: { type: 'string' }, 불편: { type: 'string' } },
        required: ['id', '판정'],
      },
    },
  },
  required: ['줄'],
};
const 역번역스키마 = {
  type: 'object',
  properties: {
    줄: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, 직역: { type: 'string' }, 웃음까닭: { type: 'string' } }, required: ['id', '직역'] } },
  },
  required: ['줄'],
};

function 문법질문(언어이름, 묶음, { 맥락, 나라말, 금기 }) {
  return [
    맥락
      ? `다음은 ${언어이름}로 쓴 글의 줄들이다. ${맥락} 원문·의도는 모른다고 가정하고 줄마다 ${언어이름}의 문법·맞춤법·자연스러움만 평가해라.`
      : `다음은 ${언어이름}로 쓴 어린이·초보 학습자용 한국어 학습 쇼츠(관용구 퀴즈 · 화면 글 릴스)의 화면 글과 게시 문안 줄들이다. 여러 편이 섞여 있고 순서도 섞었다. 원문·의도는 모른다고 가정하고 줄마다 ${언어이름}의 문법·맞춤법·자연스러움만 평가해라.`,
    '퀴즈 편이면 게임 쇼 표지(예: 「틀렸어!」, 「3초 안에 맞혀 봐!」), 짧은 보기 버튼, 일부러 글자 그대로 옮긴 우스운 오답 딱지(대조 「웃음」 · 줄 끝이 ?)가 섞여 있다 — 오답 딱지가 어색한 건 일부러다.',
    '한국어 발음 표기(로마자·현지 글자로 적은 한국어)는 평가하지 마라.',
    `또 줄마다 ${나라말} 시청자에게 불편하거나 거슬릴 표현 · 그림(장면 설명 포함)이 있으면 「불편」에 까닭을 적고, 없으면 비워라. 참고할 금기:`,
    금기 || '- (금기 목록 없음)',
    '줄마다 하나씩, 앞의 [ ] 안 id를 그대로 돌려줘라. 문제가 있는 줄은 「문제」에 무엇이 문제인지, 「고침」에 고친 문장을 적어라.',
    '',
    ...묶음.map(줄표시),
  ].join('\n');
}
function 역번역질문(언어이름, 묶음) {
  return [
    `다음 ${언어이름} 줄들을 한국어로 옮겨라. 줄마다 [id]와 그 줄이 나오는 장면이 붙어 있고 순서는 섞었다. 원문은 주지 않는다.`,
    '- 대조 「직역」 줄: "직역"해라. 자연스럽게 다듬지 말고 어색하면 어색한 채로 옮겨라.',
    '- 대조 「웃음」 줄: 직역하고, 이 줄이 무엇으로 웃기려는지 「웃음까닭」에 한 줄로 적어라(모르겠으면 「모름」).',
    '줄마다 하나씩, 앞의 [ ] 안 id를 그대로 돌려줘라.',
    '',
    ...묶음.map(줄표시),
  ].join('\n');
}
function Opus질문(언어이름, 줄들) {
  return [
    `너는 ${언어이름}를 한국어로 옮기는 번역가다. 아래 ${언어이름} 줄들을 한국어로 "직역"해라 — 다듬지 말고 어색하면 어색한 채로, 모르는 낱말은 소리대로 적고 「?」를 붙여라. 원문은 주지 않는다. 다른 파일 · 인터넷은 보지 않는다.`,
    '줄마다 [id] · 대조 방식 · 장면(그때 화면)이 붙어 있고 순서는 섞었다. 대조 「웃음」 줄은 직역 다음 「웃음까닭」에 이 줄이 무엇으로 웃기려는지 한 줄로 적어라.',
    'JSON 하나로만 답해라: {"줄": [{"id": "<[ ] 안 그대로>", "직역": "…", "웃음까닭": "…(웃음 줄만)"}]}',
    '',
    ...줄들.map(줄표시),
    '',
  ].join('\n');
}

function JSON꺼내기(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch { /* 아래 */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* 판정불능 */ } }
  return null;
}

/** 줄 판정 — 거름망 통과는 문법 정상 · 불편 없음 · (역번역을 하면) 직역 받음 */
function 줄판정(r, { 문법만 = false } = {}) {
  const 까닭 = [];
  const 확신 = r.문법 === '자연' && Number.isFinite(r.L1점수) && r.L1점수 >= 2.5;
  if (!확신 && !판정들.includes(r.문법)) 까닭.push('문법 판정불능');
  else if (!확신 && r.문법 !== '정상') 까닭.push(`문법 ${r.문법}`);
  if (r.불편) 까닭.push('불편한 표현 · 그림');
  if (!문법만 && !r.직역) 까닭.push('역번역 없음');
  return { 판정: 까닭.length ? '검수 필요' : '거름망 통과', 까닭 };
}

/**
 * 앞 결과를 이어 써도 되는 줄인가. 판정불능 · 역번역 없음으로 끝난 줄을 이으면 다음 실행도 같은 줄이 막혀 손으로 --다시를
 * 줘야 했다(12-03). 사람이 판정한 줄은 그대로 잇는다. 문법만 실행은 직역을 보지 않으므로 직역 빈 줄도 잇는다.
 */
function 이을수있나(앞, 문법만 = false, 금기검사 = false) {
  if (!앞 || !앞.판정) return false;
  if (앞.사람판정) return true;
  // 앞 판에서 L1만 통과한 줄은 나라별 금기를 검사한 적이 없다.
  if (금기검사 && (앞.L1점수 != null || 앞.문법 === '자연')) return false;
  if (앞.문법 === null) return false;
  if (Array.isArray(앞.까닭) && 앞.까닭.some((k) => /판정불능|역번역 없음/.test(k))) return false;
  if (!문법만 && ('직역' in 앞) && !String(앞.직역 || '').trim()) return false;
  return true;
}

const 문법JSON꼴 = `{"줄":[{"id":"…","판정":"${판정들.join('|')}","문제":"…","고침":"…","불편":"…"}]}`;
const 역번역JSON꼴 = '{"줄":[{"id":"…","직역":"…","웃음까닭":"…(웃음 줄만)"}]}';
const 스키마없이 = (질문, 꼴) => `${질문}\n\n답은 아래 꼴의 JSON 한 덩어리만 낸다(설명 · 코드 울타리 없이): ${꼴}`;
// 스키마 없이 다시 물은 답은 칸에 객체 · 배열이 올 수 있다 — String()으로 읽으면 「[object Object]」가 직역으로 통과한다(12-03 GA3). 글만 읽는다.
const 문자만 = (v) => (typeof v === 'string' ? v.trim() : '');
/** 불편 칸 — 글이 아닌 값(객체 · 배열 등)이 비어 있지 않으면 버리지 않고 「읽지 못함」으로 남겨 검수 필요로 보낸다(지적을 조용히 잃지 않게). */
function 불편읽기(v) {
  if (typeof v === 'string') return v.trim();
  if (v === undefined || v === null || v === false) return '';
  if (typeof v === 'object' && !Object.keys(v).length) return '';
  return `(글이 아닌 불편 답이라 읽지 못함: ${String(JSON.stringify(v)).slice(0, 120)})`;
}
const 문법유효 = (x) => !!x && typeof x.판정 === 'string' && 판정들.includes(x.판정);
const 역번역유효 = (x) => !!x && !!문자만(x.직역);

/**
 * 이번에 물은 줄들 → Map(답 id 글 → 정식 열쇠). 정식 열쇠(편#id)는 늘 받는다. 맨 id는 이번에 물은 줄 안에서 하나뿐일 때만 받는다 —
 * 여러 편 · 파일의 같은 id(가.txt#1 · 나.txt#1)가 함께 물렸으면 맨 id 답은 어느 줄의 것인지 모르니 버린다(12-03 GA2 · CA1).
 */
function 받을열쇠(대상들) {
  const 수 = new Map();
  for (const z of 대상들) 수.set(String(z.id), (수.get(String(z.id)) || 0) + 1);
  const 허용 = new Map();
  for (const z of 대상들) 허용.set(String(열쇠(z)), 열쇠(z));
  for (const z of 대상들) {
    const id = String(z.id);
    if (수.get(id) === 1 && !허용.has(id)) 허용.set(id, 열쇠(z));
  }
  return 허용;
}

/**
 * 한 묶음을 한 층(문법 채점 · 역번역)에 묻고 답을 표(Map 정식 열쇠 → 답)에 채운다. 돌려주는 값은 남길 호출 오류 목록이다.
 *   ① 스키마를 붙인 호출이 빈 답이면 같은 모델 · 같은 지시를 스키마 없이 한 번 더 부른다 — 스키마를 붙인 긴 사고 답이 어떤 묶음(11-12 힌디 ·
 *      키르기스 · 카자흐 · 크메르 · 버마어 노래 판본)에서 빈 채로 끝난다(현장 노트 AI_CLI 「몽골어대조.js --구독이 같은 묶음에서 agy가 빈 답을 냈다」).
 *   ② 답을 받았는데 빠진 줄(또는 쓸 수 없는 답)이 있으면 그 줄만 모아 스키마 없이 한 번 더 묻는다.
 * ①과 ②는 묶음마다 한 번씩뿐이다(되풀이 없음). 빈 답이 아닌 첫 실패(한도 · 연결)는 다시 묻지 않고 오류로 남기고,
 * 다시 물어 되살린 호출은 오류로 남기지 않는다.
 * 답은 그 호출에서 물은 줄의 것만 받는다(받을열쇠) — ②에서 모델이 이미 받은 줄(1번 「어색」)을 「정상」으로 같이 돌려줘도 덮어쓰지 않고(GA1),
 * 다른 묶음 · 다른 편의 맨 id 답을 끌어오지 않는다(GA2 · CA1). 「줄」이 배열이 아닌 답은 빈 답처럼 다룬다(GA4).
 * 한 줄에 정식 열쇠(랩#s1) 답과 맨 id(s1) 답이 함께 오면 쓸 수 있는 정식 열쇠 답이 이긴다 — 뒤에 온 맨 id 「정상」이 앞의 정식 「어색」을
 * 덮지 않고, 맨 id 답 뒤에 온 정식 답은 맨 id 답을 덮는다(12-03 2회차 GA1). 정식 답이 쓸 수 없는 답이면 맨 id의 쓸 수 있는 답을 받는다.
 */
async function 층묻기({ 묶음, 질문만들기, 부름, 모델, 스키마, thinking, 꼴, 표, 유효, 이름 }) {
  const 정식받음 = new Set();
  const 넣기 = (t, 대상들, 유효만) => {
    const 허용 = 받을열쇠(대상들);
    const 답 = JSON꺼내기(t);
    const 목록 = Array.isArray(답 && 답.줄) ? 답.줄 : [];
    for (const x of 목록) {
      if (!x || typeof x !== 'object' || x.id === undefined || x.id === null) continue;
      const k = 허용.get(String(x.id));
      if (k === undefined) continue;
      // 쓸 수 없는 답은 첫 호출에서만 자리를 잡고(판정불능 까닭을 남긴다), 이미 받은 쓸 수 있는 답을 덮지 않는다
      if (!유효(x) && (유효만 || 유효(표.get(k)))) continue;
      const 정식 = String(x.id) === k;
      // 정식 열쇠로 쓸 수 있는 답을 이미 받은 줄은 맨 id 답이 덮지 못한다
      if (!정식 && 정식받음.has(k)) continue;
      표.set(k, x);
      if (정식 && 유효(x)) 정식받음.add(k);
    }
  };
  let t;
  try {
    const 질문 = 질문만들기(묶음);
    try {
      t = await 부름(모델, 질문, { schema: 스키마, thinking });
    } catch (e) {
      if (!/빈 답/.test(String(e && e.message))) throw e;
      t = await 부름(모델, 스키마없이(질문, 꼴), { thinking });
    }
  } catch (e) { return [`${이름} 실패: ${e.message}`]; }
  넣기(t, 묶음, false);
  const 빠진 = 묶음.filter((z) => !유효(표.get(열쇠(z))));
  if (!빠진.length) return [];
  try {
    넣기(await 부름(모델, 스키마없이(질문만들기(빠진), 꼴), { thinking }), 빠진, true);
  } catch (e) { return [`${이름} 실패(답에서 빠진 ${빠진.length}줄 다시 묻기): ${e.message}`]; }
  return [];
}

/** 편마다 같은 줄 번호가 나올 수 있다. 점수표에는 이번 호출 안에서만 쓰는 번호를 준다. */
async function 문법먼저보기(볼줄, 언어이름, 옵션, 금기검사) {
  const 판단 = new Map(), 입력 = [];
  const 언어코드 = 옵션.언어코드 ?? 언어이름;
  for (const z of 볼줄) {
    const 검사 = L0줄검사(z.원문, z.글, 언어코드);
    const 파손 = L0기계파손(검사.사유);
    if (파손.length) 판단.set(z, { 파손: `L0 기계 파손: ${파손.join(', ')}` });
    // 문자 체계, 길이, 숫자 경고는 의역일 수 있으므로 원래 문법 채점으로 보낸다.
    if (검사.통과) 입력.push({ id: String(입력.length), 원문: z.원문, 글: z.글, 대상: z });
  }
  // 불편한 표현은 문법질문에서만 확인하므로 금기가 있으면 L0 파손만 제외한다.
  if (금기검사 || !입력.length) return 판단;
  const L1 = await L1문법선필터(입력, { allowPaid: false, ...옵션, 언어코드 }).catch(() => null);
  if (L1?.ok && !L1.fallback) {
    for (const { id, 대상 } of L1.확신) {
      const 점수 = L1.점수[id];
      if (Number.isFinite(점수) && 점수 >= 2.5) 판단.set(대상, { 점수, 모델: L1.provider || 'L1-decision' });
    }
  }
  return 판단;
}

/**
 * 대조 본체(호출기를 받아 시험할 수 있다). 부름(model, prompt, {schema, thinking}) → 글.
 * 이전결과: Map(열쇠 → 앞 판 줄 결과) — 글이 같고 이어 써도 되는 결과(이을수있나)면 잇고 다시 묻지 않는다.
 * 묶음크기: 한 번에 보낼 줄 수(기본 4).
 * 동시: 나란히 보낼 묶음 수(기본 1 — 하나씩). 묶음마다 문법 채점 → 역번역 순서는 그대로다.
 */
async function 대조하기({ 줄들, 언어이름, 부름, 문법모델, 역모델, 역사고 = 'high', 맥락 = null, 문법만 = false, 나라말 = '이 나라', 금기 = '', 이전결과 = null, 묶음크기: 크기 = 묶음크기,
  동시 = 1, 선필터 = process.env.SYNK_ENABLE_L1_LOCALCHECK === '1', L1옵션 = {} }) {
  if (!Number.isSafeInteger(크기) || 크기 < 1) throw new Error(`묶음 크기는 1 이상의 정수여야 한다(받은 값: ${크기})`);
  if (!Number.isSafeInteger(동시) || 동시 < 1) throw new Error(`동시는 1 이상의 정수여야 한다(받은 값: ${동시})`);
  const 결과 = new Map();
  const 볼줄 = [];
  const 금기검사 = Boolean(금기 && String(금기).trim());
  for (const z of 줄들) {
    const 앞 = 이전결과?.get(열쇠(z));
    // 이은 줄은 그 줄을 낸 모델을 줄에 그대로 잇는다 — 줄에 모델이 없는 구판 결과면 그 줄을 읽은 파일 머리의 모델(줄 단위 출처, 12-03 3회차)
    if (앞 && 앞.번역 === z.글 && 이을수있나(앞, 문법만, 금기검사)) 결과.set(열쇠(z), { ...앞, ...줄출처(앞, 파일모델(이전결과, 열쇠(z))), 이음: true });
    else 볼줄.push(z);
  }
  const 분류시작=Date.now();
  const 먼저 = 선필터 ? await 문법먼저보기(볼줄, 언어이름, L1옵션, 금기검사) : new Map();
  const 분류ms=Date.now()-분류시작;
  const 섞인 = 섞기(볼줄, 볼줄.map((z) => `${열쇠(z)}|${z.글}`).join('\n'));
  const 문법묶음 = 묶기(섞인.filter((z) => !먼저.has(z)), 크기);
  const 역묶음 = 문법만 ? [] : 묶기(섞인.filter((z) => !먼저.get(z)?.파손), 크기);
  const 묶음수 = Math.max(문법묶음.length, 역묶음.length);
  const 문법답 = new Map(), 역답 = new Map(), 호출오류 = [];
  const 묶음오류 = Array.from({ length: 묶음수 }, () => []);
  const 한묶음 = async (i) => {
    if (문법묶음[i]) 묶음오류[i].push(...await 층묻기({
      묶음: 문법묶음[i], 부름, 모델: 문법모델, 스키마: 문법스키마, thinking: 'high', 꼴: 문법JSON꼴, 표: 문법답, 유효: 문법유효, 이름: '문법 채점',
      질문만들기: (b) => 문법질문(언어이름, b, { 맥락, 나라말, 금기 }),
    }));
    if (역묶음[i]) 묶음오류[i].push(...await 층묻기({
      묶음: 역묶음[i], 부름, 모델: 역모델, 스키마: 역번역스키마, thinking: 역사고, 꼴: 역번역JSON꼴, 표: 역답, 유효: 역번역유효, 이름: '역번역',
      질문만들기: (b) => 역번역질문(언어이름, b),
    }));
  };
  // 12-18 동시 — AI 스튜디오 길은 부름마다 공용 차례 줄을 하나씩 잡으니 묶음 몇 개를 나란히 보낸다. 묶음끼리 줄이 겹치지 않아 답 표에 쓰는 자리가
  // 다르고(같은 줄은 한 묶음에만 든다), 오류는 묶음 차례대로 모아 순서가 늘 같다. 하나가 던지면 새 묶음을 더 꺼내지 않고 그 오류로 멈춘다.
  let 다음 = 0, 던짐 = null;
  const 일꾼 = async () => {
    while (!던짐 && 다음 < 묶음수) {
      const i = 다음++;
      try { await 한묶음(i); } catch (e) { 던짐 = 던짐 || e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(동시, Math.max(1, 묶음수)) }, 일꾼));
  if (던짐) throw 던짐;
  for (const e of 묶음오류) 호출오류.push(...e);
  for (const z of 볼줄) {
    const k = 열쇠(z);
    // 층묻기가 답을 정식 열쇠로만 적는다 — 맨 id로 다른 묶음 · 다른 파일의 답을 끌어오지 않는다(GA2 · CA1)
    const g = 문법답.get(k) || {};
    const b = 역답.get(k) || {};
    const r = {
      id: z.id, 편: z.편 || null, 판본: z.판본 || null, 칸: z.칸, 대조: z.대조, 원문: z.원문, 번역: z.글, 장면: z.장면 || '',
      문법: 문법유효(g) ? g.판정 : null, 문제: 문자만(g.문제), 고침: 문자만(g.고침), 불편: 불편읽기(g.불편),
      직역: 문법만 ? null : 문자만(b.직역), 웃음까닭: 문자만(b.웃음까닭),
      문법모델, 역모델: 문법만 ? null : 역모델,
    };
    const 선판정 = 먼저.get(z);
    if (선판정?.파손) {
      Object.assign(r, { 문법: '파손', 문제: 선판정.파손, 판정: '검수 필요', 까닭: [선판정.파손], 직역: null, 문법모델: null, 역모델: null });
    } else {
      if (선판정) Object.assign(r, { 문법: '정상', 문법모델: 선판정.모델, L1점수: 선판정.점수 });
      Object.assign(r, 줄판정(r, { 문법만 }));
    }
    결과.set(k, r);
  }
  const 줄결과 = 줄들.map((z) => 결과.get(열쇠(z)));
  if (!선필터 && 볼줄.length > 0) {
    try {
      const 통과수 = 볼줄.filter(z => 결과.get(열쇠(z)).판정 === '거름망 통과').length;
      const 항목지문 = 볼줄.map(z => crypto.createHash('sha256').update(`${z.원문 ?? ''}\0${z.글}`, 'utf8').digest('hex'));
      await 포집현지어판정({
        언어코드: L1옵션.언어코드 ?? 언어이름, 총줄수: 볼줄.length, 통과수, 불합격수: 볼줄.length - 통과수,
        executionLayer: 'L2_SYSTEM2_LLM', provider: String(문법모델 || 'system2-grammar').slice(0, 40), 항목지문, spoolDir: L1옵션.spoolDir,
      });
    } catch { /* 포집용 지문을 만들지 못해도 대조 결과는 그대로 준다. */ }
  }
  if(선필터 && 볼줄.length){
    const 자동=줄결과.filter(r=>!r.이음&&Number.isFinite(r.L1점수)).length;
    const 규칙=Array.from(먼저.values()).filter(v=>v.파손).length;
    require('./lib/판단효율.js').기록({업무:'문장대조',대상:볼줄.length,자동,반영:자동,규칙,판단ms:분류ms,
      생략:Math.max(0,묶기(섞인,크기).length-문법묶음.length)});
  }
  return { 줄: 줄결과, 묶음수, 문법묶음수: 문법묶음.length, 역묶음수: 역묶음.length, 묶음크기: 크기, 다시본줄: 볼줄.length, 이은줄: 줄들.length - 볼줄.length, 호출오류 };
}

function 보이기(결과, { 언어이름, 머리 }) {
  console.log(머리);
  console.log('\n■ 줄마다 (원문 안 보여 주고 채점 · 섞어 보냄)');
  for (const r of 결과.줄) {
    const 곳 = [r.편, r.판본].filter(Boolean).join(' · ');
    console.log(`[${r.id}]${곳 ? ` ${곳}` : ''} · ${r.대조}${r.칸 ? `(${r.칸})` : ''} — ${r.판정}${r.이음 ? ' (앞 판 결과를 이음)' : ''}${r.까닭?.length ? ` · ${r.까닭.join(' · ')}` : ''}`);
    console.log(`  원문: ${r.원문 || '(없음)'}`);
    console.log(`  번역: ${r.번역}`);
    console.log(`  문법: ${r.문법 || '판정불능'}${r.문제 ? ` — ${r.문제}` : ''}${r.고침 ? `\n  고침: ${r.고침}` : ''}`);
    if (r.불편) console.log(`  불편: ${r.불편}`);
    if (r.직역 !== null && r.직역 !== undefined) console.log(`  직역: ${r.직역 || '(빈 응답) ⚠ 검수 필요'}`);
    if (r.웃음까닭) console.log(`  웃음까닭(역번역 쪽): ${r.웃음까닭}`);
    if (r.직역Opus) console.log(`  직역(Opus): ${r.직역Opus}${r.웃음까닭Opus ? `\n  웃음까닭(Opus): ${r.웃음까닭Opus}` : ''}`);
  }
  for (const e of 결과.호출오류 || []) console.log(`⚠ ${e}`);
  const 필요 = 결과.줄.filter((r) => r.판정 !== '거름망 통과');
  console.log(`\n결과: 거름망 통과 ${결과.줄.length - 필요.length}줄 · 검수 필요 ${필요.length}줄${필요.length ? ` (${필요.map((r) => [r.편, r.id].filter(Boolean).join('#')).join(', ')})` : ''} — ${언어이름} · 역번역 뜻 대조(원문과 견줌)는 따로`);
}

// ── 줄 단위 모델 출처(12-03 2회차 GA3 · CA2 → 3회차 GA1 · GA5) ──
// 불변식: 결과의 줄마다 그 줄을 낸 문법모델 · 역모델을 적고(대조하기), 파일 머리와 준비.json의 모델은 그 파일 「줄」 배열에 실제로 든 줄들의
// 모델에서만 계산한다(줄모델). 머리에만 모델을 두던 때는 합친 결과를 다시 읽으며 파일 전체의 모델을 각 줄의 출처로 잘못 읽거나(GA1 — 빠진 p4의
// hydrogen이 남음), 실패한 실행의 부분 저장이 옛 머리에 새 모델을 덧붙여 모든 줄을 갈아 끼웠는데도 옛 neon이 남았다(GA5).
// 줄에 모델이 없는 구판 결과는 그 줄을 읽은 파일 머리의 모델을 줄의 출처로 본다 — 앞 결과 Map(앞결과모으기 · 이전결과읽기)마다 줄이 어느 파일에서
// 왔는지를 곁 표에 둔다(Map과 줄 결과 객체에는 속성을 달지 않는다 — 결과 파일에 새어 나간다).
const 출처표 = new WeakMap();
/** 결과 파일의 모델 칸 → 이름 목록(「a · b」로 이어 적은 칸은 나눈다) */
const 모델이름들 = (v) => (typeof v === 'string' ? v.split(' · ').map((s) => s.trim()).filter(Boolean) : []);
const 모델잇기 = (이름들) => ([...new Set(이름들)].join(' · ') || null);
const 칸모델 = (v) => 모델잇기(모델이름들(v));

/** 앞 결과 Map의 한 줄(열쇠)을 읽은 파일의 머리 모델 — 구판 줄의 폴백. 출처를 모르면 둘 다 null. */
function 파일모델(앞결과, k) {
  const 출처 = 앞결과 ? 출처표.get(앞결과) : null;
  const i = 출처 ? 출처.줄.get(k) : undefined;
  const f = i === undefined ? null : 출처.파일들[i];
  return { 문법모델: f ? f.문법모델 : null, 역모델: f ? f.역모델 : null };
}
/** 앞 결과 Map을 만든 파일들의 머리 칸(파일 차례) — 줄모델의 이름 차례 기준 */
function 앞머리(앞결과, 칸) {
  const 출처 = 앞결과 ? 출처표.get(앞결과) : null;
  return 출처 ? 출처.파일들.map((f) => f[칸]) : [];
}

/** 결과 파일의 구판 폴백 모델 — 부분 저장이 남긴 고정 칸(구판출처)이 있으면 그것만, 없으면 파일 머리. 머리는 저장마다 줄에서 다시 계산되니
 *  줄 모델 없는 옛 줄이 새로 부른 모델까지 물려받지 않게 한다(12-03 r4 설계검토 보완 1). */
function 구판머리(j) {
  const 고정 = j.구판출처 && typeof j.구판출처 === 'object' ? j.구판출처 : j;
  return { 문법모델: 고정.문법모델, 역모델: 고정.역모델 };
}

/** 한 줄의 모델 출처(순수) — 줄에 모델 칸이 있으면 그 값(null이어도 「모델을 모름」으로 그대로 둔다), 칸이 아예 없는 구판 줄만 그 줄을 읽은
 *  파일 머리의 모델. 칸이 null인 줄을 머리로 채우면 다른 줄만 검사한 모델(p4의 hydrogen)이 그 줄의 출처로 묻는다(12-03 r4 GA1 · GA4). */
function 줄출처(r, 파일머리 = {}) {
  const 머리 = 파일머리 || {};
  const 칸 = (k) => 칸모델(r && typeof r === 'object' && k in r ? r[k] : 머리[k]);
  return { 문법모델: 칸('문법모델'), 역모델: 칸('역모델') };
}

/**
 * 파일 머리의 모델 칸(순수) — 줄목록에 실제로 든 줄들의 칸 값을 모아 같은 이름은 한 번만 「 · 」로 잇는다. 어느 줄에도 모델이 없을 때만 기본값.
 * 이름 차례는 앞 기록 머리들(앞머리, 파일 차례)에 적힌 차례가 먼저고 거기 없는 이름은 줄 차례로 뒤에 붙는다 — 같은 줄을 다시 저장해도
 * 머리 차례가 흔들리지 않고, 새로 부른 모델은 뒤에 붙는다. 앞머리는 차례만 정한다(줄에 없는 이름은 적지 않는다).
 */
function 줄모델(줄목록, 칸, { 앞머리: 차례기준 = [], 기본값 = null } = {}) {
  const 쓴 = [];
  for (const r of 줄목록 || []) if (r && typeof r === 'object') 쓴.push(...모델이름들(r[칸]));
  const 있음 = new Set(쓴);
  return 모델잇기([...차례기준.flatMap(모델이름들), ...쓴].filter((n) => 있음.has(n))) || 기본값;
}

function 이전결과읽기(이전파일) {
  if (!이전파일) return null;
  const f = `${이전파일}.대조.json`;
  if (!fs.existsSync(f)) return new Map();
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const out = new Map((j.줄 || []).map((r) => [r.편 ? `${r.편}#${r.id}` : r.id, r]));
  출처표.set(out, { 파일들: [{ 파일: f, ...구판머리(j) }], 줄: new Map([...out.keys()].map((k) => [k, 0])) });
  return out;
}

/**
 * 실제로 이은 줄(열쇠들)의 문법모델 · 역모델(순수) — 줄마다 줄에 적힌 모델, 없으면(구판 줄) 그 줄을 댄 파일 머리의 모델을 모아(줄모델)
 * 같은 이름은 한 번만 「 · 」로 잇는다. 어느 줄에도 모델이 없으면 null이다(12-03 2회차 GA3 · CA2, 3회차 GA1, r5 GA4 — 호출 0회면 부른 쪽도 설정값을 지어내지 않는다).
 */
function 이은모델(앞결과, 열쇠들) {
  const 줄목록 = 앞결과 ? [...열쇠들].filter((k) => 앞결과.has(k)).map((k) => 줄출처(앞결과.get(k), 파일모델(앞결과, k))) : [];
  return {
    문법모델: 줄모델(줄목록, '문법모델', { 앞머리: 앞머리(앞결과, '문법모델') }),
    역모델: 줄모델(줄목록, '역모델', { 앞머리: 앞머리(앞결과, '역모델') }),
  };
}

/** 앞 결과 파일들 중 JSON으로 읽히는 첫 파일의 문법모델 · 역모델(없으면 null). 판본 기록 · --이전은 이제 결과 줄마다 적힌 모델(줄모델)을
 *  쓴다 — 첫 파일이 판정불능 줄만 가졌으면 그 모델은 기록에 쓰면 안 된다(12-03 2회차 GA3). 내보내기 호환으로 남긴다. */
function 앞모델읽기(파일들) {
  const 이름 = (v) => (typeof v === 'string' && v.trim() ? v : null);
  for (const f of 파일들) {
    if (!f || !fs.existsSync(f)) continue;
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) continue;
    return { 문법모델: 이름(j.문법모델), 역모델: 이름(j.역모델) };
  }
  return { 문법모델: null, 역모델: null };
}

function 대조표(argv) {
  const 표 = 인자(argv, '--대조표');
  const 답 = 인자(argv, '--역번역답');
  if (!표 || !답) { console.error('쓰는 법: node tools/현지어대조.js --대조표 <결과.json> --역번역답 <Opus 답 파일>'); return 1; }
  const j = JSON.parse(fs.readFileSync(표, 'utf8'));
  const a = JSON꺼내기(fs.readFileSync(답, 'utf8'));
  if (!a || !Array.isArray(a.줄)) { console.error('Opus 답에서 {"줄": [...]} JSON을 못 읽었다'); return 1; }
  // 같은 id 답이 여럿이면 더 많이 채운 답을 받는다 — 직역(글)이 있는 쪽이 먼저고, 직역 유무가 같으면 웃음 줄에서만 웃음까닭까지 있는 쪽. 같은 점수면 뒤의 답.
  // 빈 직역 뒤의 쓸 수 있는 직역을 버리지 않고 쓸 수 있는 직역 뒤의 빈 직역이 덮지 않으며(12-03 2회차 GA4), 직역+웃음까닭 뒤에 온 직역만 있는
  // 답이 웃음까닭을 지우지도 않는다(3회차 GA3).
  // 맨 id 답은 결과 안에서 그 id가 하나뿐일 때만 붙인다 — 여러 편의 같은 id에 한 편의 답이 붙지 않게(층묻기와 같은 규칙)
  const 맨id수 = new Map();
  for (const r of j.줄) 맨id수.set(String(r.id), (맨id수.get(String(r.id)) || 0) + 1);
  // 웃음까닭 점수는 웃음 줄의 답에만 준다 — 직역 줄 답에 딸려 온 웃음까닭 메모가 뒤의 고친 직역을 밀어내지 않게(r4 GA2)
  const 웃음키 = new Set();
  for (const r of j.줄) {
    if (!r || r.대조 !== '웃음') continue;
    웃음키.add(r.편 ? `${r.편}#${r.id}` : String(r.id));
    if (맨id수.get(String(r.id)) === 1) 웃음키.add(String(r.id));
  }
  const 점수 = (id, v) => (문자만(v.직역) ? 2 : 0) + (웃음키.has(id) && 문자만(v.웃음까닭) ? 1 : 0);
  const 답들 = new Map();
  for (const x of a.줄) {
    if (!x || typeof x !== 'object' || x.id === undefined || x.id === null) continue;
    const id = String(x.id);
    const 기존 = 답들.get(id);
    if (!기존 || 점수(id, x) >= 점수(id, 기존)) 답들.set(id, x);
  }
  let 붙음 = 0;
  for (const r of j.줄) {
    const x = 답들.get(r.편 ? `${r.편}#${r.id}` : String(r.id)) || (맨id수.get(String(r.id)) === 1 ? 답들.get(String(r.id)) : undefined);
    if (x) { r.직역Opus = 문자만(x.직역); r.웃음까닭Opus = 문자만(x.웃음까닭); if (r.직역Opus) 붙음 += 1; }
  }
  fs.writeFileSync(표, JSON.stringify(j, null, 2) + '\n');
  보이기(j, { 언어이름: j.언어, 머리: `언어: ${j.언어} · Opus 직역 ${붙음}/${j.줄.length}줄을 붙였다(${path.basename(답)})` });
  return j.줄.some((r) => r.판정 !== '거름망 통과') ? 2 : 0;
}

// ── 판본 기록(11-11 Fable 5.2 끝 판 검수 P2-4) ──
// 게시글(제목 · 본문 · 고정 댓글)은 뜻 검사 시험지에 안 실린다(화면 줄만) — 현지어를 보는 것은 이 도구뿐인데 결과가 --밖 파일에만 남아 판본 지문과
// 안 묶였다. 게시글만 고친 판본은 「뜻 검사 다시」가 고친 줄을 안 본 채 통과를 다시 적었다(11-11 「화날때」 멕시코판).
// `--판본 <편 폴더> --키 <키>`는 그 판본의 글.json을 통째로 대조한다. 앞서 받은 결과(<키>.판본.대조.json · <키>.앞.대조.json)와 줄 id · 글이 같은
// 줄은 그 결과를 잇고 바뀐 줄만 다시 묻는다. `--기록`이면 「돌림」.판본[키].검수.현지어 = { 결과, 지문: <글.json SHA-256>, … }을 쓴다 — 글을 고치면
// 지문이 달라져 저절로 무효가 된다(tools/돌림표.js versionState — sns-계정.json labRotation.판본검수에 「현지어」가 있으면 돌림에 드는 조건).
//   통과 = 모든 줄이 「거름망 통과」이거나 사람 판정(--판정 "<줄 id>=<까닭>")이 있고 · 호출 오류가 없고 · 역번역 직역을 원문과 견줬다는 메모
//   (--뜻대조 "<어느 줄을 어떻게 봤는지>")가 있다. 뜻 대조는 이 도구가 하지 않는다(머리말 ②) — 메모 없이는 통과를 적지 않는다.
//   사람 판정은 결과 파일의 그 줄에 남아 다음 실행이 잇고(글이 그대로일 때만), 기록의 「판정줄」로 보인다.
const 저장소 = path.resolve(__dirname, '..');
const 메모최소 = 10;

function 판본결과자리(편폴더, 키) {
  const 뿌리 = process.env.SYNK_LOCALCHECK_DIR
    ? path.resolve(process.env.SYNK_LOCALCHECK_DIR)
    : path.join(require('./lib/공용작업본.js').공용작업본(저장소), '.tmp', '현지어대조');
  return path.join(뿌리, path.basename(path.resolve(편폴더)), `${키}.판본.대조.json`);
}

/** 앞서 받은 결과 파일들(앞의 것이 먼저) → Map(열쇠 → 줄 결과). 줄 id와 옮긴 글이 둘 다 같고 이어 써도 되는(이을수있나) 줄만 잇는다.
 *  앞 파일의 같은 줄이 판정불능 · 역번역 없음이면 넘기고 뒤 파일의 쓸 수 있는 결과를 찾는다.
 *  줄마다 어느 파일에서 왔는지는 곁 표에 남긴다 — 기록의 모델은 이은모델(앞결과, 이은 열쇠)로 읽는다(12-03 2회차 GA3 · CA2). */
function 앞결과모으기(파일들, 줄들, { 문법만 = false } = {}) {
  const 앞 = new Map();
  const 읽은파일 = [];
  for (const f of 파일들) {
    if (!f || !fs.existsSync(f)) continue;
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
    if (!j || typeof j !== 'object') continue;
    const 차례 = 읽은파일.push({ 파일: f, ...구판머리(j) }) - 1;
    for (const r of Array.isArray(j.줄) ? j.줄 : []) {
      const k = `${r && r.id}\n${r && r.번역}`;
      if (r && r.id !== undefined && 이을수있나(r, 문법만) && !앞.has(k)) 앞.set(k, { r, 차례 });
    }
  }
  const out = new Map();
  const 줄출처 = new Map();
  for (const z of 줄들) {
    const 찾음 = 앞.get(`${z.id}\n${z.글}`);
    if (찾음) { out.set(열쇠(z), 찾음.r); 줄출처.set(열쇠(z), 찾음.차례); }
  }
  출처표.set(out, { 파일들: 읽은파일, 줄: 줄출처 });
  return out;
}

/** 결과 파일 → 기록 객체(「줄」 배열이 든 JSON 객체일 때만, 아니면 null — 없거나 깨진 파일) */
function 결과파일읽기(f) {
  if (!f || !fs.existsSync(f)) return null;
  let j;
  try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
  return j && typeof j === 'object' && !Array.isArray(j) && Array.isArray(j.줄) ? j : null;
}

/** 판본 기록의 판정(순수) — 통과가 아니면 무엇이 모자란지 */
function 판본판정(줄결과, { 호출오류 = [], 뜻대조 = '' } = {}) {
  const 문제 = [];
  const 필요 = 줄결과.filter((r) => r.판정 !== '거름망 통과' && !r.사람판정);
  if (필요.length) 문제.push(`검수 필요한 줄 ${필요.length} — ${필요.map((r) => `${r.id}(${(r.까닭 || []).join(' · ') || '까닭 없음'})`).join(', ')}: 글을 고치거나(판본글잇기 뽑기 → 다시 대조) --판정 "<줄 id>=<까닭>"`);
  if (호출오류.length) 문제.push(`호출 오류 ${호출오류.length} — ${호출오류[0]}`);
  if (String(뜻대조 || '').trim().length < 메모최소) 문제.push('역번역 직역을 원문과 견줬다는 메모가 없다 — --뜻대조 "<어느 줄을 어떻게 봤는지>"(뜻 대조는 이 도구가 하지 않는다)');
  const 판정줄 = 줄결과.filter((r) => r.사람판정).map((r) => ({ 줄: r.id, 칸: r.칸 || null, 까닭: r.사람판정.까닭, 문법: r.문법 || null, 문제: r.문제 || '', 불편: r.불편 || '' }));
  return { 결과: 문제.length ? '검수 필요' : '통과', 문제, 판정줄 };
}

function 호출준비(argv = [], env = process.env) {
  const 정책 = require('./모델정책.js');
  const 기본 = 정책.제미나이설정();
  // 이 도구는 늘 agy 구독 통로로 부른다 — agy에서 빠진 gemini-3.8-flash(모델정책 기본, AI Studio 무료 API에는 남아 있다)를 거쳐
  // 올림 경고를 내지 않고 처음부터 gemini-4-hydrogen을 부른다(12-03). --역모델 · GEMINI_MODEL을 주면 그대로 따른다.
  // --역모델 뒤에 이름이 없으면(끝 인자 · 다음 손잡이) 기본값으로 조용히 돌지 않고 멈춘다(12-03 GA7) — 부르기 전이다.
  const 역칸 = argv.indexOf('--역모델');
  if (역칸 > -1) {
    const v = argv[역칸 + 1];
    if (v === undefined || !String(v).trim() || String(v).startsWith('--')) throw new Error('--역모델 뒤에 모델 이름을 적는다');
  }
  const 역모델 = 인자(argv, '--역모델') || env.GEMINI_MODEL || 기본역모델;
  const 역사고 = 기본.thinking_level || 'high';
  const 문법모델 = env.GEMINI_GRAMMAR_MODEL || 'gemini-4-carbon';
  // 시험 이음매: SYNK_LOCALCHECK_CALLER = { 부르기 }를 내보내는 모듈(가짜 응답). 평소엔 Google AI 구독 통로.
  const { 부르기 } = require(env.SYNK_LOCALCHECK_CALLER ? path.resolve(env.SYNK_LOCALCHECK_CALLER) : './lib/제미나이구독호출.js');
  // 12-07 역할 차례 — 현지어 대조는 unmet23 계정부터 쓰고, 막히면 다음 계정으로 넘긴다(tools/lib/제미나이역할.js)
  // 12-18 유호님 「옮겨 줘」 — 우리가 쓴 공개 카피만 넣는 도구라 AI 스튜디오 놀이터가 먼저 받고(같은 카본 · 하이드로젠 high), 막히면 agy로 한 번 넘긴다.
  // 이 도구의 답은 늘 JSON이라 스키마 없는 다시 묻기도 JSON이 아닌 스튜디오 답은 버리고 agy로 넘긴다(웹받을꼴 json).
  const 부름 = async (model, prompt, 옵션 = {}) => String(((await 부르기({ model, prompt, thinking: 옵션.thinking || 'high', schema: 옵션.schema || null, 역할: '현지어대조',
    스튜디오먼저: true, 웹받을꼴: 'json' })) || {}).text || '');
  // 두 층이 다 스튜디오로 가는 길이면 묶음 셋을 나란히 보낸다(부름마다 줄을 하나씩 잡는다). 시험 이음매 · agy 길은 예전처럼 하나씩
  const 스튜디오길 = !env.SYNK_LOCALCHECK_CALLER && (() => {
    const 구독 = require('./lib/제미나이구독호출.js');
    return 구독.스튜디오로갈까({ model: 문법모델, thinking: 'high', env, 검수: true }) && 구독.스튜디오로갈까({ model: 역모델, thinking: 역사고, env, 검수: true });
  })();
  // 12-24 유호님 「1월 3일까지는 agy검수 필요할때는 전부 cli 나 터미널로 빠르게 진행해」 — 그 기간에는 이 대조도 바로 agy다(부르기가 역할로 안다).
  // 부름마다 agy가 따로 뜨고 붐비는 계정은 고르기가 뒤로 미니, 그동안도 스튜디오 때처럼 셋을 나란히 보낸다(서버 · 가짜 agy는 예전처럼 하나씩)
  const 동시 = 동시읽기(argv, env, 스튜디오길 || (!env.SYNK_LOCALCHECK_CALLER && agy검수기간인가(env)) ? 3 : 1);
  return { 부름, 문법모델, 역모델, 역사고, 동시 };
}

async function 판본검사(argv) {
  const 편 = 인자(argv, '--판본');
  const 키 = 인자(argv, '--키');
  // 준비.json에 그대로 들어가는 메모에 절대 경로를 받지 않는다 — 공개 저장소다. 카본 호출 전에 본다(뒤에서 거절하면 다시 부른 줄의 결과가 버려진다, 11-15 셋째 검수 P3-4)
  const 절대경로 = /(?<![A-Za-z])[A-Za-z]:[\\/](?=[\w.~가-힣-])|(?:^|[\s(「"'`=])\/(?:Users|home|[a-z]|mnt\/[a-z])\//;
  if ([인자(argv, '--뜻대조'), ...인자들(argv, '--판정')].some((t) => 절대경로.test(String(t || '')))) { console.error('--뜻대조 · --판정에 절대 경로를 적지 않는다 — 준비.json은 공개 저장소에 올라간다. 저장소 기준(docs/… · .tmp/…)이나 줄 id로 적는다'); return 1; }
  if (!편 || !키 || 편.startsWith('--') || 키.startsWith('--')) {
    console.error('쓰는 법: node tools/현지어대조.js --판본 <편 폴더> --키 <판본 키> [--기록 --뜻대조 "<본 것>"] [--판정 "<줄 id>=<까닭>"]… [--다시 <id,…> | --다시모두]');
    return 1;
  }
  let 크기, 호출;
  try {
    크기 = 묶음크기읽기(argv);
    호출 = 호출준비(argv);
  } catch (e) { console.error(`실행 오류: ${e.message}`); return 1; }
  const 판본글 = require('./lib/판본글.js');
  const 프로필 = require('./lib/현지화프로필.js');
  let 찾음, 자료, 지문;
  try {
    찾음 = 판본글.판본찾기(편, 키);
    if (!찾음.글 || !fs.existsSync(찾음.글)) throw new Error(`판본 「${키}」의 글 파일이 없다(준비.json 「돌림」.판본.${키}.글)`);
    const buf = fs.readFileSync(찾음.글);
    지문 = crypto.createHash('sha256').update(buf).digest('hex');
    자료 = JSON.parse(buf.toString('utf8').replace(/^﻿/, ''));
    if (자료.꼴 !== '판본글/1') throw new Error(`${path.basename(찾음.글)}: 판본 글(꼴 「판본글/1」)이 아니다`);
  } catch (e) { console.error(`실행 오류: ${e.message}`); return 1; }
  const 줄들 = 판본글줄(자료, path.basename(path.resolve(편)), { 선필터: 선필터사용(argv) });
  if (!줄들.length) { console.error('실행 오류: 볼 줄이 없다'); return 1; }
  const L = 프로필.언어(자료.언어 || 찾음.판본.언어);
  if (!L) { console.error(`실행 오류: 판본 글의 언어(${자료.언어 || 찾음.판본.언어 || '없음'})를 모른다`); return 1; }
  const 나라들 = [].concat(자료.나라 || []).length ? [].concat(자료.나라) : (L.나라 || []);
  const 나라말 = 나라들.map((cc) => 프로필.나라(cc)?.이름 || cc).join(' · ') || '이 나라';
  const 금기 = 프로필.금기요약(나라들);

  // 사람 판정 인자 — 꼴부터 본다(호출 뒤에 틀린 것을 알면 호출이 아깝다)
  const 사람 = new Map();
  for (const raw of 인자들(argv, '--판정')) {
    const i = String(raw).indexOf('=');
    const id = i > 0 ? raw.slice(0, i).trim() : '';
    const 까닭 = i > 0 ? raw.slice(i + 1).trim() : '';
    if (!id || 까닭.length < 메모최소) { console.error(`실행 오류: --판정은 "<줄 id>=<까닭 ${메모최소}자 이상>" 꼴이다(${raw})`); return 1; }
    if (!줄들.some((z) => String(z.id) === id)) { console.error(`실행 오류: --판정의 줄 「${id}」가 이 판본 글에 없다(${줄들.map((z) => z.id).join(' · ')})`); return 1; }
    사람.set(id, 까닭);
  }

  const 밖 = path.resolve(인자(argv, '--밖') || 판본결과자리(편, 키));
  fs.mkdirSync(path.dirname(밖), { recursive: true });
  const 다시 = new Set((인자(argv, '--다시') || '').split(',').map((x) => x.trim()).filter(Boolean));
  const 앞파일 = [밖, 밖.replace(/\.판본\.대조\.json$/i, '.앞.대조.json')];
  // 판본 기록은 늘 역번역까지 본다(문법만 없음) — 직역이 빈 앞 줄은 잇지 않는다
  const 이전결과 = argv.includes('--다시모두') ? new Map() : 앞결과모으기(앞파일, 줄들.filter((z) => !다시.has(String(z.id))), { 문법만: false });
  // 통과한 줄에는 사람 판정을 달지 않는다. 앞 결과에서 이미 통과로 이어 쓸 줄(--다시 · --다시모두 대상이 아니라 다시 보지도 않을 줄)에 단
  // --판정은 부르기 전에 멈춘다 — 결과 파일 · 준비.json을 건드리지 않는다(12-03 2회차 GA2: --다시 p4 --판정 s1이 p4의 사람판정 · Opus 직역을 지웠다).
  const 이미통과 = [...사람.keys()].filter((id) => {
    const z = 줄들.find((x) => String(x.id) === id);
    const 앞 = z ? 이전결과.get(열쇠(z)) : null;
    return !!앞 && 앞.번역 === z.글 && 이을수있나(앞, false, Boolean(금기 && String(금기).trim())) && 앞.판정 === '거름망 통과';
  });
  if (이미통과.length) {
    for (const id of 이미통과) console.error(`실행 오류: 줄 「${id}」는 거름망을 통과했다 — 통과한 줄에는 판정을 달지 않는다`);
    return 1;
  }
  const 결과 = await 대조하기({ 줄들, 언어이름: L.이름, 부름: 호출.부름, 문법모델: 호출.문법모델, 역모델: 호출.역모델, 역사고: 호출.역사고, 나라말, 금기, 이전결과, 묶음크기: 크기, 동시: 호출.동시, 선필터: 선필터사용(argv), L1옵션: { 언어코드: L.코드 } });
  결과.줄.forEach((r, i) => { r.편 = 줄들[i].편; r.판본 = 키; });
  // 기록 · 준비.json의 모델 = 결과 줄마다 적힌 모델(다시 물은 줄은 이번 설정값, 이은 줄은 그 줄을 낸 모델)을 모은 것. 한 줄도 다시 묻지 않았으면
  // 이번 설정값은 들어가지 않는다(GA6 · 2회차 GA3 · CA2). 호출 0회에 출처 모를 구판 줄만 남으면 부르지 않은 모델을 지어내지 않고 null이다(r5 GA4).
  const 문법모델 = 줄모델(결과.줄, '문법모델', { 앞머리: 앞머리(이전결과, '문법모델'), 기본값: (결과.문법묶음수 ?? 결과.묶음수) === 0 ? null : 호출.문법모델 });
  const 역모델 = 줄모델(결과.줄, '역모델', { 앞머리: 앞머리(이전결과, '역모델'), 기본값: (결과.역묶음수 ?? 결과.묶음수) === 0 ? null : 호출.역모델 });
  const 다시본 = 결과.줄.filter((r) => !r.이음);
  const opus = 밖.replace(/\.json$/i, '') + '.역번역_질문.md';
  const Opus쓰기 = (본줄) => {
    if (본줄.length) fs.writeFileSync(opus, Opus질문(L.이름, 섞기(줄들.filter((z) => 본줄.some((r) => r.id === z.id)), 본줄.map((r) => `${r.id}|${r.번역}`).join('\n'))));
  };
  const 결과쓰기 = () => {
    const 기록 = {
      도구: 'tools/현지어대조.js', 시각: new Date().toISOString(), 편: path.basename(path.resolve(편)), 판본: 키, 글지문: 지문, 언어: L.이름, 언어코드: L.코드, 나라: 나라들,
      문법모델, 역모델, 묶음수: 결과.묶음수, 문법묶음수: 결과.문법묶음수, 역묶음수: 결과.역묶음수, 묶음크기: 결과.묶음크기, 다시본줄: 결과.다시본줄, 이은줄: 결과.이은줄, 호출오류: 결과.호출오류, 줄: 결과.줄,
    };
    fs.writeFileSync(밖, JSON.stringify(기록, null, 2) + '\n');
    Opus쓰기(다시본);
    return 기록;
  };
  // 앞 실행의 「역번역 없음」 줄에 안내대로 --판정을 줬는데 이번에 다시 물어 통과했으면, 방금 받은 새 직역은 결과 파일에 남기고(그 줄을 다시
  // 부르지 않게) 이번 --판정은 하나도 적지 않은 채 멈춘다(12-03 GA5). 준비.json은 쓰지 않는다.
  // 실패한 실행이라 결과 파일이 이미 있으면 통째로 덮지 않고 --판정을 단 줄 중 방금 통과한 줄(새통과)만 갈아 끼운다 — --다시로 함께 다시 본
  // 다른 줄은 통과했어도 앞 기록 그대로 두어 사람판정 · Opus 직역 · 앞 상태를 지킨다(12-03 2회차 GA2, 3회차 GA4). 갈아 끼우는 줄은 글지문이 앞 기록과
  // 같고 그 줄 글도 그대로일 때만 앞서 붙인 Opus 직역을 잇는다(r4 설계검토 보완 2 — 글지문과 한 잣대). 머리 모델은 갈아 끼운 뒤의 줄 배열에서 다시 계산하고(3회차 GA5), 글.json이 앞 기록 뒤에 바뀌었으면 그 파일은
  // 이제 어느 한 판의 글과도 맞지 않으니 글지문을 비운다(3회차 GA2). 둘 다 없는 첫 실행만 통째로 쓴다.
  // 단일 정본 불변식(12-03 r6 GA1 ~ GA4): 부분 저장의 줄은 늘 지금 글.json의 줄 차례로 [밖, .앞]에서 모은다 — 앞 파일 하나를 통째로 베끼면 글.json에서
  // 지운 줄이 되살아나거나(GA1) 밖에 없는 .앞의 검수 필요 줄을 잃었다(GA3). 밖에 있던 줄은 바이트 그대로 두고, .앞에서 새로 데려온 구판 줄은 .앞의
  // 구판 모델로 빈 칸만 채워 밖의 구판출처와 섞지 않는다. 갈아 끼울 줄의 Opus 직역은 글지문이 지금 지문과 같은 기록에서만 밖 → .앞 차례로 찾는다 —
  // 같은 id 줄이 글지문 다른 밖에 있다고 .앞을 건너뛰면 다시 돌릴 때마다 Opus 직역을 잃었다(GA2 · GA4).
  const 통과판정 = [...사람.keys()].map((id) => 결과.줄.find((x) => String(x.id) === id)).filter((r) => r && r.판정 === '거름망 통과');
  if (통과판정.length) {
    const 새통과 = 통과판정.filter((r) => !r.이음);
    for (const r of 통과판정) {
      console.error(r.이음
        ? `실행 오류: 줄 「${r.id}」는 거름망을 통과했다 — 통과한 줄에는 판정을 달지 않는다`
        : `실행 오류: 줄 「${r.id}」는 이번 재시도에서 거름망을 통과했다(새 결과는 저장함) — 통과한 줄에는 판정을 달지 않는다`);
    }
    if (!새통과.length) return 1;
    const 앞기록 = 결과파일읽기(밖);
    const 앞보조 = 결과파일읽기(앞파일[1]);
    const 기준 = 앞기록 || 앞보조;
    if (!기준) {
      결과쓰기();
    } else {
      const 같은줄 = (a, b) => String(a.id) === String(b.id) && (!a.편 || !b.편 || a.편 === b.편);
      const 줄찾기 = (기록, z) => (기록 ? 기록.줄.find((x) => x && typeof x === 'object' && 같은줄(x, z)) : undefined);
      // 앞 기록에서 그대로 둔 줄이 구판(줄에 모델 없음)이면 구판 파일 원래 머리의 모델이 그 줄의 출처다. 머리는 아래에서 줄로 다시 계산되니
      // 원래 머리는 구판출처 고정 칸에 한 번만 적어 두고, 구판 줄이 모두 바뀌면 지운다(12-03 r4 설계검토 보완 1).
      const 구판원본 = (기록) => ((기록.구판출처 && typeof 기록.구판출처 === 'object') ? 기록.구판출처 : { 문법모델: 기록.문법모델 || null, 역모델: 기록.역모델 || null });
      const 기준구판 = 구판원본(기준);
      // 갈아 끼울 줄의 Opus 직역 — 글지문이 지금 지문과 같은 기록만 후보다(r4 설계검토 보완 2). 밖 → .앞 차례로, 비어 있지 않은 직역을 먼저 찾는다.
      const Opus후보 = [앞기록, 앞보조].filter((기록) => 기록 && 기록.글지문 === 지문);
      const Opus찾기 = (r) => {
        for (const 비어있지않음만 of [true, false]) {
          for (const 기록 of Opus후보) {
            const 옛 = 줄찾기(기록, r);
            if (!옛 || 옛.번역 !== r.번역) continue;
            if (!('직역Opus' in 옛 || '웃음까닭Opus' in 옛)) continue;
            if (비어있지않음만 && !문자만(옛.직역Opus) && !문자만(옛.웃음까닭Opus)) continue;
            return Object.fromEntries(['직역Opus', '웃음까닭Opus'].filter((칸) => 칸 in 옛).map((칸) => [칸, 옛[칸]]));
          }
        }
        return {};
      };
      // .앞에서 새로 데려온 구판 줄은 .앞의 구판 모델로 빈 칸만 채운다 — 밖의 구판출처로 읽히면 다른 모델이 그 줄의 출처로 묻는다
      const 보조구판 = 앞보조 ? 구판원본(앞보조) : null;
      const 보조줄 = (x) => {
        if (!앞기록) return x; // 기준이 .앞이면 구판출처도 .앞의 것이다 — 그대로
        return {
          ...x,
          ...(!('문법모델' in x) ? { 문법모델: 보조구판.문법모델 } : {}),
          ...(!('역모델' in x) ? { 역모델: 보조구판.역모델 } : {}),
        };
      };
      const 갈줄 = [];
      const 저장줄 = [];
      for (const z of 줄들) {
        const 새 = 새통과.find((r) => 같은줄(r, z));
        if (새) {
          const 줄 = { ...새, ...Opus찾기(새) };
          갈줄.push(줄);
          저장줄.push(줄);
          continue;
        }
        const a = 줄찾기(앞기록, z);
        const b = 줄찾기(앞보조, z);
        // 밖이 먼저다. 밖의 줄은 글이 낡았고 .앞의 줄은 지금 글과 같을 때만 .앞을 고른다.
        // 밖에 없는 줄은 지금 글과 번역이 같은 .앞 줄만 잇고, .앞에도 지금 번역이 없으면(바뀐 번역 · 새 줄) 이번 채점 결과를 넣는다(12-03 r7 GA1 · GA2).
        // 이번 채점 결과로 새로 저장한 줄은 Opus 질문에도 넣는다 — 빠지면 다음 실행이 밖의 그 줄을 이어 써 Opus 질문이 영영 안 생긴다(12-03 r8 GA1).
        if (a && !(b && a.번역 !== z.글 && b.번역 === z.글)) 저장줄.push(a);
        else if (b && b.번역 === z.글) 저장줄.push(보조줄(b));
        else {
          const 새결과 = 결과.줄.find((r) => 같은줄(r, z));
          if (새결과) {
            갈줄.push(새결과);
            저장줄.push(새결과);
          }
        }
      }
      const 구판남음 = 저장줄.some((x) => !('문법모델' in x) || !('역모델' in x));
      const 저장출처 = 저장줄.map((x) => 줄출처(x, 기준구판));
      const 쓸기록 = {
        ...기준, 시각: new Date().toISOString(), 글지문: 기준.글지문 === 지문 ? 지문 : null,
        문법모델: 줄모델(저장출처, '문법모델', { 앞머리: [기준.문법모델], 기본값: null }),
        역모델: 줄모델(저장출처, '역모델', { 앞머리: [기준.역모델], 기본값: null }),
        줄: 저장줄,
      };
      if (구판남음) 쓸기록.구판출처 = 기준구판; else delete 쓸기록.구판출처;
      fs.writeFileSync(밖, JSON.stringify(쓸기록, null, 2) + '\n');
      Opus쓰기(갈줄);
    }
    console.error(`기록: ${밖}`);
    return 1;
  }
  for (const [id, 까닭] of 사람) {
    const r = 결과.줄.find((x) => String(x.id) === id);
    r.사람판정 = { 까닭, 때: new Date().toISOString() };
  }
  const 뜻대조 = String(인자(argv, '--뜻대조') || '').trim();
  const 판 = 판본판정(결과.줄, { 호출오류: 결과.호출오류, 뜻대조 });
  const 기록 = 결과쓰기();
  보이기(결과, {
    언어이름: L.이름,
    머리: `판본 ${기록.편} / ${키} · 언어: ${L.이름}(${L.코드}) · 나라 ${나라들.join(' · ') || '모름'} · 문법 채점 ${문법모델 || '앞 결과 기록 없음'}(high) · 직역 역번역 ${역모델 || '앞 결과 기록 없음'}${결과.다시본줄 === 0 ? ' — 이번엔 부르지 않고 앞 결과를 이음' : `(${호출.역사고})`}\n줄 ${줄들.length} · 다시 본 줄 ${결과.다시본줄} · 앞 결과에서 이은 줄 ${결과.이은줄} · 글 지문 ${지문.slice(0, 12)}`,
  });
  for (const r of 결과.줄.filter((x) => x.사람판정)) console.log(`  사람 판정 [${r.id}] ${r.사람판정.까닭}`);
  console.log(`기록: ${밖}`);
  if (다시본.length) console.log(`Opus 직역 역번역 질문(다시 본 ${다시본.length}줄): ${opus}`);
  if (!argv.includes('--기록')) {
    if (판.문제.length) console.log(`준비.json에 적으려면(--기록):\n${판.문제.map((m) => `  - ${m}`).join('\n')}`);
    return 결과.줄.every((r) => r.판정 === '거름망 통과' || r.사람판정) && !결과.호출오류.length ? 0 : 2;
  }
  // 대조하는 사이 글이 바뀌었으면 적지 않는다 — 지문이 본 글과 다른 글에 붙는다
  if (crypto.createHash('sha256').update(fs.readFileSync(찾음.글)).digest('hex') !== 지문) {
    console.error('실행 오류: 대조하는 사이 글.json이 바뀌었다 — 적지 않았다(다시 돌린다)');
    return 1;
  }
  const 상대 = path.relative(저장소, 밖).split(path.sep).join('/');
  // 결과 파일이 이 저장소 밖(회차 사본에서 돌리면 공용 작업본의 .tmp)에 있어도 절대 경로는 적지 않는다 — 준비.json은 공개 저장소에 올라가고
  // 절대 경로에는 사용자 폴더 이름이 든다(11-11 Fable 5.2 다시 검수 8-2 P3). 폴더 · 파일 이름만 남긴다.
  // 회차 사본 · 워크트리에서 돌면 결과는 공용 작업본의 .tmp에 있다 — 그 뿌리 기준 상대 경로(.tmp/현지어대조/…)로 적어 나중에 찾게 한다(11-15)
  const 메인상대 = path.relative(require('./lib/공용작업본.js').공용작업본(저장소), 밖).split(path.sep).join('/');
  const 기록자리 = !상대.startsWith('..') && !path.isAbsolute(상대) ? 상대
    : !메인상대.startsWith('..') && !path.isAbsolute(메인상대) ? 메인상대
      : `(저장소 밖)/${path.basename(path.dirname(밖))}/${path.basename(밖)}`;
  const 값 = {
    결과: 판.결과, 지문, 시각: 기록.시각, 도구: 'tools/현지어대조.js', 줄: 결과.줄.length, 다시본줄: 결과.다시본줄, 이은줄: 결과.이은줄,
    문법모델, 역모델, 기록: 기록자리,
    ...(판.결과 === '통과' ? { 뜻대조 } : { 문제: 판.문제 }),
    ...(판.판정줄.length ? { 판정줄: 판.판정줄 } : {}),
  };
  const 준비 = 판본글.검수쓰기(편, 키, '현지어', 값);
  console.log(`준비.json 「돌림」.판본[${키}].검수.현지어 = ${판.결과} (${path.relative(저장소, 준비).split(path.sep).join('/')})`);
  for (const m of 판.문제) console.log(`  ✗ ${m}`);
  return 판.결과 === '통과' ? 0 : 2;
}

async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--대조표')) return 대조표(argv);
  if (argv.includes('--판본')) return 판본검사(argv);
  const 파일들 = 인자들(argv, '--파일');
  const 언어인자 = 인자(argv, '--언어');
  if (!파일들.length) {
    console.error('쓰는 법: node tools/현지어대조.js --언어 "<언어 이름>" --파일 <경로>   (한국어 / --- / 번역, 또는 판본 글 .json — 여러 개 가능)');
    return 1;
  }
  let 크기, 호출;
  try {
    크기 = 묶음크기읽기(argv);
    호출 = 호출준비(argv);
  } catch (e) { console.error(`실행 오류: ${e.message}`); return 1; }
  const 웃음 = (인자(argv, '--웃음') || '').split(',').map((x) => x.trim()).filter(Boolean);
  let 읽은;
  try { 읽은 = 파일들.map((f) => ({ 파일: f, ...파일읽기(f, { 웃음, 선필터: 선필터사용(argv) }) })); } catch (e) {
    console.error(`실행 오류: ${e.message}`);
    return 1;
  }
  const 프로필 = require('./lib/현지화프로필.js');
  const 언어코드들 = [...new Set(읽은.map((x) => x.언어).filter(Boolean))];
  if (언어코드들.length > 1) { console.error(`실행 오류: 언어가 섞였다(${언어코드들.join(' · ')}) — 한 번에 한 언어만`); return 1; }
  const L = 프로필.언어(언어인자 || 언어코드들[0]);
  if (!언어인자 && !L) { console.error('실행 오류: --언어가 없다(판본 글이면 「언어」 칸)'); return 1; }
  const 언어이름 = 언어인자 || L.이름;
  const 나라인자 = (인자(argv, '--나라') || '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  const 나라들 = 나라인자.length ? 나라인자 : [...new Set(읽은.flatMap((x) => x.나라))].length ? [...new Set(읽은.flatMap((x) => x.나라))] : (L?.나라 || []);
  const 나라말 = 나라들.map((cc) => 프로필.나라(cc)?.이름 || cc).join(' · ') || '이 나라';
  const 금기 = 나라들.length ? 프로필.금기요약(나라들) : 프로필.금기요약([]);
  // 예전 꼴 파일 하나면 줄 id는 번호만 쓴다(고친 판 파일 이름이 달라도 --이전으로 앞 판 결과를 잇게). 여럿이면 파일 이름#번호.
  if (읽은.length === 1 && 읽은[0].한국어 !== undefined) for (const z of 읽은[0].줄) z.편 = null;
  const 줄들 = 읽은.flatMap((x) => x.줄);
  for (const x of 읽은) for (const w of x.경고) console.error(`⚠ ${path.basename(x.파일)}: ${w}`);
  if (!줄들.length) { console.error('실행 오류: 볼 줄이 없다'); return 1; }

  const { 부름, 역사고 } = 호출;
  const 맥락 = 인자(argv, '--맥락') || null;
  const 문법만 = argv.includes('--문법만');
  const 이전 = 인자(argv, '--이전');
  // 이전 결과 중 판정불능 · 역번역 없음(문법만이 아니면 직역 빈 줄까지)은 대조하기가 잇지 않고 다시 묻는다(이을수있나)
  const 이전결과 = 이전결과읽기(이전);
  const 결과 = await 대조하기({ 줄들, 언어이름, 부름, 문법모델: 호출.문법모델, 역모델: 호출.역모델, 역사고, 맥락, 문법만, 나라말, 금기, 이전결과, 묶음크기: 크기, 동시: 호출.동시, 선필터: 선필터사용(argv), L1옵션: { 언어코드: L?.코드 } });
  // 기록의 모델 = 결과 줄마다 적힌 모델을 모은 것 — 이은 줄은 앞 결과(<이전>.대조.json)에서 그 줄을 낸 모델, 다시 본 줄은 이번 설정값
  // (GA6 · 2회차 GA3 · 3회차 GA1 — 판본 기록과 같은 불변식). 호출 0회에 출처 모를 구판 줄만 남으면 null이다(r5 GA4).
  const 문법모델 = 줄모델(결과.줄, '문법모델', { 앞머리: 앞머리(이전결과, '문법모델'), 기본값: (결과.문법묶음수 ?? 결과.묶음수) === 0 ? null : 호출.문법모델 });
  const 역모델 = 줄모델(결과.줄, '역모델', { 앞머리: 앞머리(이전결과, '역모델'), 기본값: (결과.역묶음수 ?? 결과.묶음수) === 0 ? null : 호출.역모델 });
  const 밖 = path.resolve(인자(argv, '--밖') || `${파일들[0]}.대조.json`);
  const 기록 = {
    도구: 'tools/현지어대조.js', 시각: new Date().toISOString(), 언어: 언어이름, 언어코드: L?.코드 || null, 나라: 나라들, 파일: 파일들.map((f) => path.resolve(f)),
    문법모델, 역모델: 문법만 ? null : 역모델, 묶음수: 결과.묶음수, 문법묶음수: 결과.문법묶음수, 역묶음수: 결과.역묶음수, 묶음크기: 결과.묶음크기, 다시본줄: 결과.다시본줄, 이은줄: 결과.이은줄, 이전: 이전 || null, 호출오류: 결과.호출오류, 줄: 결과.줄,
  };
  fs.writeFileSync(밖, JSON.stringify(기록, null, 2) + '\n');
  const opus = 밖.replace(/\.json$/i, '') + '.역번역_질문.md';
  if (!문법만) fs.writeFileSync(opus, Opus질문(언어이름, 섞기(줄들, 줄들.map((z) => `${열쇠(z)}|${z.글}`).join('\n'))));
  보이기(결과, {
    언어이름,
    머리: `언어: ${언어이름}${L ? `(${L.코드})` : ''} · 나라 ${나라들.join(' · ') || '모름'} · 문법 채점 ${문법모델 || '앞 결과 기록 없음'}(high) · 직역 역번역 ${문법만 ? '건너뜀' : `${역모델 || '앞 결과 기록 없음'}${결과.다시본줄 === 0 ? '' : `(${역사고})`}`}${결과.다시본줄 === 0 ? ' — 이번엔 부르지 않고 앞 판 결과를 이음' : ''} · 구독 문(agy 로그인 계정)\n줄 ${줄들.length} · 묶음 ${결과.묶음수}(${결과.묶음크기}줄씩 섞음) · 다시 본 줄 ${결과.다시본줄}${결과.이은줄 ? ` · 앞 판에서 이은 줄 ${결과.이은줄}` : ''}`,
  });
  console.log(`기록: ${밖}`);
  if (!문법만) console.log(`Opus 직역 역번역 질문: ${opus} — 원문을 안 본 새 Agent(model: opus)에게 주고, 답을 파일로 받아 node tools/현지어대조.js --대조표 "${밖}" --역번역답 <답 파일>`);
  const 모두통과 = 결과.줄.every((r) => r.판정 === '거름망 통과') && !결과.호출오류.length;
  return 모두통과 ? 0 : 2;
}

if (require.main === module) {
  // 구독 통로를 부르는 모든 길이 현지어 대조 차례(unmet23 계정부터)로 고르게 역할을 물려준다(12-07)
  process.env.SYNK_AGY_ROLE ||= '현지어대조';
  // 구독 통로의 자식이 남아 붙잡아도 2초 뒤엔 끝낸다(예전처럼 종료 코드를 그대로 낸다).
  const 끝 = (code) => { process.exitCode = code; setTimeout(() => process.exit(code), 2000).unref(); };
  main().then(끝).catch((e) => {
    console.error('실행 오류:', e && e.message ? e.message : e);
    끝(1);
  });
}

module.exports = { 묶음크기, L0줄검사, L1문법선필터, 기본역모델, 파일분해, 블록줄, 예전꼴줄, 판본글줄, 파일읽기, 섞기, 묶기, 묶음크기읽기, 동시읽기, agy검수기간인가, 문법질문, 역번역질문, Opus질문, JSON꺼내기, 줄판정, 이을수있나, 대조하기, 앞결과모으기, 앞모델읽기, 이은모델, 줄모델, 판본판정, 판본결과자리, 호출준비, 판본검사, main };
