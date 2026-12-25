#!/usr/bin/env node
'use strict';
/**
 * 공모 지도 — 공모전과 지원사업이 지금 어느 단계에 있는지 한 장으로 보이는 페이지를 만든다(2026-11-18).
 *
 * 왜: 신청현황.md는 글이 긴 표라 한눈에 안 보였고, 상태 칸의 말이 스무 가지로 제각각이었다.
 *   곁 세션이 맡은 공모는 각 폴더의 제출기록에만 있어 장부에서 빠지기도 했다.
 *   유호님 11-17 「공모전 진행중, 완료 이런거 한눈에 볼수있는 지도같은거」, 「ai영상관련 공모전만 분류해놓으면」.
 *
 * 읽는 것(비공개 보관함, 저장소 밖):
 *   SYNK-보관함/지원사업/신청현황.json — 항목마다 stage(준비 중 · 결과 기다림 · 선정 · 안 됨 · 접음), kind, ai_video,
 *     deadline(준비 중), owner, result({date|text}), next_event({date,text}).
 *   SYNK-보관함/지원사업/통합목록.json — 마감이 안 지난 공고의 ai_video.value(「AI 영상」 · 「영상」 · 「아님」).
 *   SYNK-보관함/지원사업/자격판정.json — 응모 자격 판정(tools/공모자격.js). 「안 됨」은 열린 공모에서 빼고, 판정이 「됨」이 아니면 「자격 확인 필요」를 단다(11-20).
 * 만드는 것: 저장소의 .tmp/공모지도/공모지도.html(git 밖). 그 파일을 Artifact 도구로 공모지도.json의 주소에 다시 올린다.
 *
 * 쓰기:
 *   node tools/공모지도.js            지도를 만들고, 빠진 칸이 있으면 알리고, 올릴 주소를 알려 준다
 *   node tools/공모지도.js --검사      만들지 않고 빠진 칸만 본다(빠진 칸이 있으면 종료 코드 1)
 *   node tools/공모지도.js --보관함 <폴더>   다른 지원사업 폴더를 읽는다(시험용)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const 그록 = require('./lib/grok-contests.cjs');
const { includeReviews } = require('./lib/contest-map-review.cjs');
const 자격 = require('./lib/contest-eligibility.cjs');

const 단계들 = ['준비 중', '결과 기다림', '선정', '안 됨', '접음'];
const 기본보관함 = path.join(os.homedir(), 'Documents', 'SYNK-보관함', '지원사업');
const 출력폴더 = path.join(__dirname, '..', '.tmp', '공모지도');

/** 한국 시각의 오늘(YYYY-MM-DD). */
function 오늘(지금 = new Date()) {
  return new Date(지금.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

/** 화면에 쓸 짧은 이름 — 끝의 괄호 설명(공고 번호, 주최)을 걷는다. 전체 이름은 따로 둔다. */
function 짧은이름(이름) {
  let s = String(이름 || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) {
    const m = /^(.{8,}?)\s*\((?:[^()]|\([^()]*\))*\)\s*$/.exec(s);
    if (!m) break;
    s = m[1].trim();
  }
  return s;
}

function 정규(t) { return String(t || '').replace(/[^가-힣A-Za-z0-9]/g, '').toLowerCase(); }

/** 통합목록 항목의 마감(YYYY-MM-DD). 모르면 빈 글. */
function 공고마감(o) {
  const r = (o.historical_assessment || {}).record || {};
  return o.grok_contest?.deadline.date || (o.calendar_20261110 || {}).end || r.end || (o.grok_contest ? '' : o.grok_20261117?.end) || '';
}

/** 통합목록 항목의 원문 주소 하나. */
function 공고주소(o) {
  const r = (o.historical_assessment || {}).record || {};
  const 후보 = [o.grok_contest?.officialUrl];
  for (const l of r.links || []) if (l && l.url) 후보.push(l.url);
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v && typeof v === 'object' && typeof v.url === 'string') 후보.push(v.url);
  }
  return 후보.find((u) => /^https?:\/\//.test(u)) || o.grok_contest?.discoveryUrl || '';
}

/** 신청현황 항목 하나를 지도 카드로 바꾼다. */
function 카드(o) {
  return {
    id: o.id,
    이름: 짧은이름(o.name),
    전체이름: o.name,
    단계: o.stage || '',
    갈래: o.kind || '공모전',
    ai영상: o.ai_video === true,
    마감: o.deadline || '',
    맡은곳: o.owner || '',
    결과: o.result || null,
    다음: o.next_event || null,
  };
}

/** 빠진 칸을 찾는다. 지도는 그래도 만들지만 알린다. */
function 검사(현황) {
  const 문제 = [];
  for (const o of 현황.items || []) {
    const 이름 = 짧은이름(o.name);
    if (!단계들.includes(o.stage)) { 문제.push(`${이름}: stage가 없거나 다섯 가지 밖이다(${o.stage || '없음'})`); continue; }
    if (o.stage === '준비 중' && !/^\d{4}-\d{2}-\d{2}/.test(o.deadline || '')) 문제.push(`${이름}: 준비 중인데 deadline(마감)이 없다`);
    if (o.stage === '준비 중' && !o.owner) 문제.push(`${이름}: 준비 중인데 owner(맡은 세션)가 없다`);
    if (o.stage === '결과 기다림' && !(o.result && (o.result.date || o.result.text))) 문제.push(`${이름}: 결과 기다림인데 result(발표일이나 설명)가 없다`);
    if (typeof o.ai_video !== 'boolean') 문제.push(`${이름}: ai_video(참 · 거짓)가 없다`);
  }
  return 문제;
}

/** 같은 공고인지 볼 제목 열쇠 — 연도 · 회차 · 숫자 · 흔한 낱말(공모전 · AI · 영상 …)을 걷는다. 「KTX광명역 미래비전 AI영상 공모전」과 「광명역 미래비전 AI 영상 공모전」이 겹친다. */
function 제목열쇠(t) {
  return String(t || '').normalize('NFKC').replace(/20\d\d|제\s?\d+\s?회|\d+(st|nd|rd|th)?/gi, '').replace(/[^\p{L}]/gu, '')
    .replace(/공모전|공모|콘테스트|챌린지|대회|영상|숏폼|모집|ai|ktx|season/gi, '').toLowerCase();
}

/**
 * 같은 공고가 그록 · Gemini · 옛 장부에서 다른 id로 들어온 것을 한 장으로 합친다(11-20, 지도에 같은 공고가 둘씩 나왔다).
 * 제목 열쇠가 한쪽이 다른 쪽을 품고(다섯 자 이상) 마감이 이틀 안쪽으로 같거나 한쪽이 비었으면 같은 공고다(글마다 마감을 하루 이틀 다르게 적는다). 주소가 query까지 같아도 같은 공고다.
 * 마감을 둘 다 알면 낱말 차례나 적는 법만 다른 이름도 같은 공고다. 주소는 이미 묶인 글의 것까지 견주되, 여러 대회를 늘어놓은 목록 쪽은 빼고 본다(12-26, 급한 공고 한 통에 같은 대회가 세 줄까지 실렸고, 모음 사이트 첫 쪽으로 적힌 서로 다른 대회들은 네 장에 묻혀 있었다).
 * 남기는 쪽: 마감과 AI 허용을 모두 아는 쪽 → 공식 주소 → 그록 확인 → 자격 판정 → 마감이 있는 쪽. 합친 쪽 id는 같은공고에 남긴다.
 * 둘 가운데 하나라도 모르는 글이 앞서면 급한 공고 알림이 그 장을 통째로 건너뛰어, 아는 글이 있는 공모도 끝내 알려지지 않았다(12-25).
 * 점수가 같으면 마감이 이른 쪽을 남긴다. 주소가 같은 두 공모가 묶여도 앞엣것이 닫힌 뒤 뒤엣것이 나온다. 같은 날이면 마감글의 시각까지 보고, 그것도 같으면 자격 「됨」을 남긴다.
 */
const 공모말 = /^(ai|contests?|competitions?|challenges?|hackathons?|공모전|공모|콘테스트|챌린지|대회|경진대회|해커톤|모집)$/;
// 어느 대회 이름에나 붙어서 이것만 같아서는 같은 대회라고 볼 수 없는 낱말
const 흔한말 = /^(the|of|for|and|in|on|by|with|to|at|films?|festivals?|fest|international|world|cinema|movies?|awards?|shorts?|videos?|creative|season|edition|annual|new|open|call|best|track|국제|영화제|영화|영상|숏폼|부문|생성형|단편|광고|아이디어|콘텐츠|대학생|뮤직비디오)$/;
const 목록쪽 = /^(linkareer|contestkorea|wevity|thinkcontest|detizen|filmfreeway|festhome|aifilmcontests)\.com$|^(all-con\.co\.kr|aifc\.news|screenweaver\.ai)$|\/(festivals|contests|competitions|open-contests|hackathons|challenges)(\/[\d/]+)?$/i;
const 출품쪽 = /^(filmfreeway|filmmakers\.festhome)\.com\/./i;
/** 묶을 때 견줄 것. 출품 쪽은 대회마다 하나라 마감을 읽은 주소도 함께 본다. */
function 묶을열쇠(x) {
  const 이름 = String(x.전체이름 || '').normalize('NFKC').toLowerCase().replace(/20\d\d(\s*학?년도?)?|제\s?\d+\s?회|\d+(st|nd|rd|th)?/g, ' ')
    .replace(/music\s*videos?/g, '뮤직비디오').replace(/글로벌|global/g, ' ');
  const 낱말 = [...new Set(이름.split(/[^\p{L}]+/u))].filter((w) => w.length > 1 && !공모말.test(w));
  const 쪽 = (u) => {
    const k = String(u || '').trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
    return 목록쪽.test(k) ? '' : 출품쪽.test(k) ? k.toLowerCase() : k;
  };
  return { 이름: 제목열쇠(x.전체이름), 낱말, 고유: 낱말.filter((w) => !흔한말.test(w)), 주소: [쪽(x.주소), 쪽(x.마감주소)].filter((u, i) => u && (!i || 출품쪽.test(u))) };
}
function 중복합치기(나옴) {
  const 마감차례 = (x) => { const m = /^(\S+) (\d\d:\d\d)/.exec(x.마감글 || ''); return x.마감 ? `${x.마감} ${m?.[1] === x.마감 ? m[2] : '23:59'}` : '9999'; };
  const 점수 = (x) => (x.주소 && !/linkareer|wevity|contestkorea|thinkcontest|allcon|all-con|detizen/i.test(x.주소) ? 4 : 0)
    + (x.그록 !== undefined ? 2 : 0) + (x.자격 && x.자격 !== '확인 전' ? 1 : 0) + (x.마감 ? 1 : 0)
    + (x.마감 && 추천트랙.includes(x.값) ? (x.AI허용 === '확인 필요' ? 8 : 16) : 0);
  const 주소같음 = (a, b) => a.주소.some((u) => b.주소.includes(u));
  const 이름같음 = (a, b) => a.이름.length >= 5 && b.이름.length >= 5 && (a.이름.includes(b.이름) || b.이름.includes(a.이름));
  const 낱말같음 = (a, b) => {
    const [짧, 긴] = a.낱말.length <= b.낱말.length ? [a, b] : [b, a];
    return 짧.낱말.length >= 2 && 짧.고유.join('').length >= 5 && 짧.낱말.every((w) => 긴.낱말.includes(w));
  };
  const 남김 = [], 열쇠 = new Map(나옴.map((x) => [x, 묶을열쇠(x)])), 묶인글 = new Map();
  for (const x of [...나옴].sort((a, b) => 점수(b) - 점수(a) || 마감차례(a).localeCompare(마감차례(b)) || (b.자격 === '됨') - (a.자격 === '됨'))) {
    const a = 열쇠.get(x);
    const 같음 = 남김.find((y) => {
      const b = 열쇠.get(y);
      // 묶인 글과 주소만 같을 때는 앞세운 글과 고유한 낱말도 겹쳐야 한다. 이름이 두루뭉술한 글 하나를 징검다리로 다른 대회까지 묶이지 않게 한다
      if (주소같음(a, b) || (a.고유.some((w) => b.고유.includes(w)) && 묶인글.get(y).some((z) => 주소같음(a, 열쇠.get(z))))) return true;
      if (!x.마감 || !y.마감) return 이름같음(a, b);
      return Math.abs(Date.parse(x.마감) - Date.parse(y.마감)) <= 2 * 864e5 && (이름같음(a, b) || 낱말같음(a, b));
    });
    if (같음) {
      (같음.같은공고 ||= []).push(x.id);
      묶인글.get(같음).push(x);
      if (x.찾은곳?.length) 같음.찾은곳 = [...new Set([...(같음.찾은곳 || []), ...x.찾은곳])];
    } else { 남김.push(x); 묶인글.set(x, []); }
  }
  return 남김;
}

// 레거시(구조화 track이 없는 옛 보고서) 비영상 폴백: 제목만 보고 SHIFT 커리어 여부를 판별한다.
// 새 보고서는 수집기의 닫힌 구조화 사실(트랙: SHIFT | 영상 | 일반 → grok_contest.track)로 결정적으로 분류한다.
const SHIFT제외제목 = /포스터|캐릭터|슬로건|로고|음악|보컬|음원|노래|작곡|디카시|시\s*문학|영상문학|웹툰|만화|미술|일러스트|그림|사진|낚시|(?<![가-힣])춤|댄스|영화제|film\s*festival|music\s*video/i;
const SHIFT면제제목 = /에이전트|(?<![a-z])(?:agents?|mcp|ax|llms?|chatbots?|prompts?|hackathons?)(?![a-z])|자동화|아이디어|기획|정책|행정|수기|에세이|칼럼|서비스|창업|교육|강의|해커톤|데이터|분석|개발|챗봇|프롬프트|바이브\s*코딩|에듀테크/i;
const SHIFT직격 = /에이전트|(?<![a-z])(?:agents?|mcp|ax|llms?|chatbots?|prompts?|vibe\s*coding|edutech|workflow\s*automation|ai\s*(?:전환|교육|강의|활용|혁신|아이디어|기획|서비스|창업|정책|행정|수기|글쓰기|에세이|칼럼|박람회|해커톤|경진|자동화|에이전트|hackathons?|automation|workflow|transformation|education|essays?|writing|policy|ideas?|startups?|services?|solutions?)|generative\s*ai\s*(?:hackathons?|agents?|essays?|ideas?))(?![a-z])|업무\s*자동화|프로세스\s*자동화|프롬프트|챗봇|바이브\s*코딩|에듀테크|디지털\s*전환|공공\s*데이터\s*[\w가-힣\s·,-]{0,16}(?:아이디어|기획|활용|경진|해커톤)|(?:행정|업무)\s*혁신\s*[\w가-힣\s·,-]{0,16}(?:아이디어|기획|경진|해커톤|공모)|인공지능\s*(?:전환|활용|혁신|아이디어|기획|정책|행정|교육|수기|서비스|경진|해커톤|자동화|에이전트)/i;
const SHIFT_AI문맥 = /(?<![a-z])(?:ai|openai|anthropic|claude|gemini|chatgpt|gpt)(?![a-z])|생성형|인공지능/i;
const SHIFT주제축 = /아이디어|기획서|제안서|정책\s*제안|행정\s*혁신|공공\s*데이터|빅데이터|데이터\s*분석|수기|에세이|칼럼|사업계획|창업|스타트업|서비스|솔루션|부업\s*상품|교육|강의안|커리큘럼|해커톤|경진대회|(?<![a-z])(?:hackathons?|essays?|writing|policy|ideas?|proposals?|curriculum|education|startups?|services?|solutions?|automation|workflows?|prototypes?|agents?|builders?)(?![a-z])/i;

/** 레거시(track 없는 비영상) 공모가 SYNK SHIFT 커리어에 맞는지 제목만으로 단순 판별한다. */
function SHIFT공모인가(o) {
  if (!o || typeof o !== 'object') return false;
  const 제목 = String(o.title || o.전체이름 || o.이름 || '').trim();
  if (!제목) return false;
  if (SHIFT제외제목.test(제목) && !SHIFT면제제목.test(제목)) return false;
  if (SHIFT직격.test(제목)) return true;
  return SHIFT_AI문맥.test(제목) && SHIFT주제축.test(제목);
}

/**
 * 우리 기준 추천 점수(첫 시안, 2026-11-20). 유호님 11-20 「다섯 개 다 해」로 정한 기준은 현장 참석 · 1인 1작품 · 확인 전화 · 서명 · 날인 · 경력 가치 · 제작 시간이다.
 * 더함: AI 영상 허용 또는 SHIFT 커리어 20, 자격 됨 15, 제작 여유(마감까지 7일 이상 25 · 4~6일 15 · 2~3일 5),
 *   경력 가치(공공 주최 20 · 기업 15 · 학교와 단체 10 · 모름 5, 총상금 1,000만 원 이상 10 · 300만 원 이상 5).
 * 뺌: 현장 참석 20, 공고 원문 확인 전 10, 서명 · 날인 서류 5, 확인 전화 5, 1인 1작품 3.
 * 70점 이상이고 마감까지 3일 이상 남았으면 「추천」을 단다. 운영 조건은 자격 판정(tools/공모자격.js)이 공고 원문에서 읽는다.
 */
function 추천점수(o, 기준일) {
  const 까닭 = [];
  let 점 = 0;
  const 더 = (n, 말) => { 점 += n; 까닭.push(`${말} ${n > 0 ? '+' : ''}${n}`); };
  if (o.값 === 'AI 영상') 더(20, 'AI 영상 허용');
  else if (o.값 === 'SHIFT · AI') 더(20, 'SHIFT 커리어');
  if (o.자격 === '됨') 더(15, '자격 됨');
  const 날 = o.마감 ? Math.round((Date.parse(o.마감) - Date.parse(기준일)) / 864e5) : null;
  if (날 != null && 날 >= 7) 더(25, `제작 여유 ${날}일`);
  else if (날 != null && 날 >= 4) 더(15, `제작 여유 ${날}일`);
  else if (날 != null && 날 >= 2) 더(5, `제작 여유 ${날}일`);
  const g = o.공고조건 || {};
  const 주최 = { 공공: 20, 기업: 15, 학교: 10, 단체: 10 }[g.주최종류];
  더(주최 ?? 5, 주최 ? `${g.주최종류} 주최` : '주최 모름');
  if (g.상금합계만원 >= 1000) 더(10, `총상금 ${g.상금합계만원.toLocaleString('ko-KR')}만 원`);
  else if (g.상금합계만원 >= 300) 더(5, `총상금 ${g.상금합계만원.toLocaleString('ko-KR')}만 원`);
  if (g.현장참석) 더(-20, '현장 참석');
  if (o.원문확인안함) 더(-10, '공고 원문 확인 전');
  if (g.서명날인) 더(-5, '서명 · 날인 서류');
  if (g.확인전화) 더(-5, '확인 전화');
  if (g.작품수상한 === 1) 더(-3, '1인 1작품');
  // 가성비 보정(12-08): 자격 판정이 원문에서 읽은 값이 있을 때만 더한다. 유료 결제가 필수면 점수가 높아도 추천하지 않는다.
  if (g.수상편수 >= 20) 더(10, `수상 ${g.수상편수}편 · 높은 확률`);
  else if (g.수상편수 >= 10) 더(5, `수상 ${g.수상편수}편`);
  if (g.참가보상 === true) 더(5, '참가 전원 보상');
  if (g.유료툴필수 === true) 더(-25, '유료 결제 필수');
  점 = Math.max(0, Math.min(100, 점));
  return { 점수: 점, 까닭, 추천: 점 >= 70 && 날 != null && 날 >= 3 && !g.유료툴필수 };
}

/** 접수 중인 영상 공모 — 통합목록에서 ai_video가 「AI 영상」이나 「영상」이고, 마감이 안 지났고, 신청현황에 없고, 자격 판정이 「안 됨」이 아닌 것.
 * 자격 판정이 공고 원문에서 마감을 읽었으면 그 마감을 쓴다(주최가 마감을 늘리거나 당긴다). 선택.안됨포함은 자격 확인 후보를 만들 때 쓴다. */
function 열린영상(통합, 현황, 기준일, 지금, 자격판정 = null, 선택 = {}) {
  const 현황id = new Set((현황.items || []).map((o) => o.id));
  const 현황이름 = (현황.items || []).map((o) => 정규(짧은이름(o.name)));
  // 신청현황 이름과 앞 12자가 겹치거나, 같은 공고 합치기의 제목 열쇠(8자 이상)가 한쪽이 다른 쪽을 품으면 이미 맡은 공모다(11-20 「2026 경산시 AI 미디어 …」와 「AI 미디어 … 2026 …」).
  const 현황열쇠 = (현황.items || []).map((o) => 제목열쇠(o.name)).filter((k) => k.length >= 8);
  const 겹침 = (제목) => {
    const n = 정규(제목);
    if (n.length < 6) return false;
    const k = 제목열쇠(제목);
    if (k.length >= 8 && 현황열쇠.some((x) => x.includes(k) || k.includes(x))) return true;
    return 현황이름.some((x) => x.length >= 6 && (x.includes(n.slice(0, 12)) || n.includes(x.slice(0, 12))));
  };
  const 나옴 = [];
  for (const o of 통합.items || []) {
    const 그록공고 = o.grok_contest;
    // 불변식 1: 닫힌 공고(accepting: false)와 AI 금지(prohibited)는 트랙과 무관하게 최우선 제외한다.
    if (그록공고?.accepting === false || 그록공고?.ai?.status === 'prohibited' || /^(포기|자격 미달|제외)$/.test(o.application_status?.state || o.application_status || '')) continue;
    const 기존값 = o.ai_video?.value;
    const 허용 = { allowed: '허용', conditional: '조건부 허용', unconfirmed: '확인 필요' }[그록공고?.ai?.status] || '확인 필요';
    const 영상값 = 허용 === '허용' || 허용 === '조건부 허용' ? 'AI 영상' : '영상';
    // 불변식 2: 구조화 track이 있으면 그대로 분류하고, 없는 레거시 보고서만 video 트랙 + 비영상 제목 폴백으로 분류한다.
    const 트랙 = 그록공고?.track;
    const 영상 = 그록공고?.video ?? ['AI 영상', '영상'].includes(기존값);
    const 값 = 그록공고
      ? (트랙 === 'shift' ? 'SHIFT · AI'
        : 트랙 === 'video' ? 영상값
          : 트랙 === 'general' ? '기타 공모'
            : 영상 ? 영상값
              : (SHIFT공모인가(o) ? 'SHIFT · AI' : '기타 공모'))
      : 기존값;
    if (값 !== 'AI 영상' && 값 !== '영상' && 값 !== 'SHIFT · AI' && !그록공고) continue;
    let 판정 = 자격판정 ? 자격.판정찾기(자격판정, o.title) : null;
    // 최신 보고서가 접수 재개(accepting: true)를 알리면 과거 원문 조기마감으로만 닫혔던 판정을 되살린다(12-08 GA3).
    if (판정 && 자격.접수재개됨(판정, 그록공고)) 판정 = 자격.조기마감해제(판정, 선택.조건 || null, 그록공고);
    if (판정?.status === '안 됨' && !선택.안됨포함) continue;
    const 공식마감 = 판정?.공고?.마감 || '';
    const 장부마감 = 공고마감(o);
    const 마감 = 공식마감 ? 공식마감.slice(0, 10) : 장부마감;
    if (마감 && 마감 < 기준일) continue;
    const 시각 = 공식마감 ? (공식마감.length > 10 ? `${공식마감.replace(' ', 'T')}:00+09:00` : '') : 그록공고?.deadline.kst;
    if (시각 && 지금 && Date.parse(시각) <= +지금) continue;
    if (현황id.has(o.id) || 겹침(o.title)) continue;
    나옴.push({
      id: o.id,
      이름: 짧은이름(o.title),
      전체이름: o.title,
      값,
      마감,
      마감글: 공식마감 ? `${공식마감} KST` : 시각 ? 시각.slice(0, 16).replace('T', ' ') + ' KST'
        : 그록공고 ? (그록공고.deadline.date || '') : (o.grok_20261117?.deadline_text || ''),
      ...(공식마감 && 장부마감 && 장부마감 !== 공식마감.slice(0, 10) && { 마감바뀜: `장부 ${장부마감} → 공고 원문 ${공식마감.slice(0, 10)}` }),
      ...(판정?.공고 && { 공고조건: 판정.공고 }),
      근거: 그록공고 ? [
        'AI 사용 ' + 허용,
        그록공고.ai.quote,
        그록공고.deliverables.items.length
          ? '제출물은 ' + 그록공고.deliverables.items.join(', ') + '입니다.'
          : '제출물은 공식 원문에서 확인이 필요합니다.',
      ].filter(Boolean).join('. ').replace(/\.\./g, '.') : (o.ai_video?.basis || ''),
      주소: 공고주소(o),
      원문확인안함: 그록공고 ? !그록공고.officialUrl : !!o.grok_20261117,
      자격: 판정?.status || '확인 전',
      ...(판정?.quote && { 자격근거: 판정.quote }),
      ...(그록공고 && {
        그록: !그록공고.geminiOnly, ...(그록공고.reviewed && { 카본확인: true }), ...(그록공고.foundBy?.length && { 찾은곳: 그록공고.foundBy }), AI허용: 허용, AI주소: 그록공고.ai.url, 마감주소: 그록공고.deadline.url,
        제출물: 그록공고.deliverables.items, 제출물주소: 그록공고.deliverables.url,
      }),
    });
  }
  const 합침 = 중복합치기(나옴);
  for (const x of 합침) {
    x.추천 = 추천점수(x, 기준일);
    // 추천은 마감 3일 안쪽을 빼서, 급한 공고일수록 「추천만」에서 안 보였다(11-23 세라믹 · 광명역). 맡은 세션 없는 7일 안쪽 AI 영상 · SHIFT 공고는 「마감 임박」으로 늘 보인다.
    const 날 = x.마감 ? Math.round((Date.parse(x.마감) - Date.parse(기준일)) / 864e5) : null;
    x.급함 = (x.값 === 'AI 영상' || x.값 === 'SHIFT · AI') && !x.공고조건?.유료툴필수 && 날 != null && 날 >= 0 && 날 <= 7;
  }
  합침.sort((a, b) => (a.마감 || '9999') .localeCompare(b.마감 || '9999') || a.이름.localeCompare(b.이름, 'ko'));
  return 합침;
}

const 추천트랙 = ['AI 영상', 'SHIFT · AI'];
const 실존날 = (d) => {
  const ms = Date.parse(`${d}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === d;
};
const 판글 = (v, n) => {
  let s = String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  if (s && typeof s.isWellFormed === 'function' && !s.isWellFormed()) s = s.slice(0, -1).toWellFormed().slice(0, n);
  return s;
};
const 판날 = (v) => {
  const m = /^(\d{4}-\d\d-\d\d)(?:$|[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$)/.exec(판글(v, 40));
  return m && 실존날(m[1]) ? m[1] : '';
};
const 판마감 = (v) => {
  const m = /^(\d{4}-\d\d-\d\d)(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/.exec(판글(v, 40));
  if (!m || !실존날(m[1])) return '';
  return m[2] ? `${m[1]} ${m[2]}:${m[3]}` : m[1];
};
const 남은날수 = (마감, 기준일) => {
  const d = 판날(마감), b = 판날(기준일);
  if (!d || !b) return null;
  return Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);
};

/** 추천 한 줄 — 「AI 영상 · 총상금 750만 원 · 수상 22편 · D-5」처럼 핵심만. */
function 요약한줄(o, 날) {
  const g = o.공고조건 || {};
  return [
    o.값,
    g.상금합계만원 > 0 && `총상금 ${g.상금합계만원.toLocaleString('ko-KR')}만 원`,
    g.수상편수 > 0 && `수상 ${g.수상편수}편`,
    g.참가보상 === true && '참가 전원 보상',
    날 == null ? '마감 미정' : 날 === 0 ? '오늘 마감' : `D-${날}`,
  ].filter(Boolean).join(' · ');
}

/**
 * 지금 할 만한 공모 추천(12-08) — 열린 공모 가운데 AI 영상 · SHIFT 트랙, 유료 결제 필수가 아니고 자격이 「안 됨」이 아닌 것.
 * 점수 높은 순 → 마감 14일 안쪽 우선 · 마감 빠른 순 → 이름순. 두 트랙이 다 있으면 한쪽이 독식하지 않게 반대 트랙 상위 후보를 2건까지 넣는다.
 */
function 추천요약(열린, 기준일, 최대 = 5) {
  const 후보 = (열린 || []).filter((o) => 추천트랙.includes(o.값) && !o.공고조건?.유료툴필수 && o.자격 !== '안 됨')
    .map((o) => {
      const 날 = 남은날수(o.마감, 기준일);
      return { o, 날, 점수: o.추천?.점수 ?? 추천점수(o, 기준일).점수 };
    })
    .filter((x) => x.날 == null || x.날 >= 0);
  const 가까움 = (x) => (x.날 != null && x.날 <= 14 ? 0 : 1);
  후보.sort((a, b) => b.점수 - a.점수 || 가까움(a) - 가까움(b) || (a.날 ?? 1e9) - (b.날 ?? 1e9)
    || String(a.o.이름 || '').localeCompare(String(b.o.이름 || ''), 'ko'));
  // 두 트랙이 다 있으면 트랙마다 상위 2건(없으면 있는 만큼)을 먼저 맡아 두고, 남은 자리는 점수 차례로 채운다.
  const 트랙들 = new Set(후보.map((x) => x.o.값));
  const 맡음 = 트랙들.size > 1 ? 추천트랙.flatMap((t) => 후보.filter((x) => x.o.값 === t).slice(0, Math.min(2, Math.floor(최대 / 2)))) : [];
  const 뽑음 = new Set(맡음);
  for (const x of 후보) { if (뽑음.size >= 최대) break; 뽑음.add(x); }
  const 고른것 = 후보.filter((x) => 뽑음.has(x)).slice(0, 최대);
  return 고른것.map(({ o, 날, 점수 }) => {
    const g = o.공고조건 || {};
    return {
      id: o.id, 이름: o.이름, 전체이름: o.전체이름, 값: o.값, 마감: o.마감 || '', 마감글: o.마감글 || '', 주소: o.주소 || '',
      점수, 까닭: o.추천?.까닭 || [], 요약한줄: 요약한줄(o, 날),
      상금만원: g.상금합계만원 > 0 ? g.상금합계만원 : null, 수상편수: g.수상편수 > 0 ? g.수상편수 : null, 참가보상: g.참가보상 === true,
      자격: o.자격 || '확인 전', 급함: !!o.급함,
    };
  });
}

function 자료만들기(현황, 통합, 지금 = new Date(), 자격판정 = null) {
  const 기준일 = 오늘(지금);
  const 열린 = 열린영상(통합, 현황, 기준일, 지금, 자격판정);
  return {
    기준: new Date(지금.getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' '),
    기준일,
    진행: (현황.items || []).map(카드),
    열린,
    추천목록: 추천요약(열린, 기준일),
  };
}

// ── 워크스페이스 판(12-08): POST /api/collected/contest-map 계약(collected.mjs contestMapDoc) ──
const 판한도 = Object.freeze({ topPicks: 10, board: 300, open: 500, bytes: 950000 });
const 판열린트랙 = new Set(['AI 영상', 'SHIFT · AI', '영상', '기타 공모']);
const 판자격 = new Set(['됨', '확인 필요', '확인 전']);
const 판주소 = (v) => {
  const u = 판글(v, 4096);
  if (!u || u.length > 1000) return '';
  try {
    const p = new URL(u);
    if ((p.protocol === 'http:' || p.protocol === 'https:') && p.hostname && !p.username && !p.password && p.href.length <= 1000) return p.href;
  } catch {}
  return '';
};
const 판정수 = (v, 최대 = 10000000) => (Number.isInteger(v) && v >= 1 && v <= 최대 ? v : null);
const 판점수 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 0);
const 판일정 = (v) => {
  if (!v || typeof v !== 'object') return null;
  const 원날 = 판글(v.date, 40), 원글 = 판글(v.text, 200);
  if (!원날 && !원글) return null;
  const 날 = 판날(원날);
  const 글 = !날 && 원날 ? 판글(원글 ? `${원날} · ${원글}` : 원날, 200) : 원글;
  return { date: 날, text: 글 };
};
const 고유아이디만들기 = (접두) => {
  const 본 = new Set();
  return (raw, idx) => {
    let 기본 = 판글(raw, 180) || `${접두}-${idx + 1}`;
    let id = 기본, n = 2;
    while (본.has(id)) { const 꼬리 = `#${n++}`; id = `${기본.slice(0, 200 - 꼬리.length)}${꼬리}`; }
    본.add(id);
    return id;
  };
};
const 판단계차례 = { '준비 중': 0, 선정: 1, '결과 기다림': 2, '안 됨': 3, 접음: 3 };

function 워크스페이스판(자료, 지금 = new Date()) {
  const 기준일 = 판날(자료.기준일) || 오늘(지금);
  const 진행 = 자료.진행 || [], 열린 = 자료.열린 || [];
  const 셈 = (f) => 진행.filter(f).length;
  const 결과지남 = (o) => o.단계 === '결과 기다림' && 판날(o.결과?.date) && 판날(o.결과.date) < 기준일;
  const summary = {
    prep: 셈((o) => o.단계 === '준비 중'), wait: 셈((o) => o.단계 === '결과 기다림'), win: 셈((o) => o.단계 === '선정'),
    end: 셈((o) => o.단계 === '안 됨' || o.단계 === '접음'), overdue: 셈(결과지남),
    open: 열린.length, aiVideo: 열린.filter((o) => o.값 === 'AI 영상').length, shift: 열린.filter((o) => o.값 === 'SHIFT · AI').length,
    recommended: 열린.filter((o) => o.추천?.추천).length,
  };
  const 추천아이디 = 고유아이디만들기('pick');
  const topPicks = (자료.추천목록 || 추천요약(열린, 기준일))
    .filter((x) => x.값 === 'AI 영상' || x.값 === 'SHIFT · AI')
    .slice(0, 판한도.topPicks).map((x, idx) => ({
      id: 추천아이디(x.id, idx), name: 판글(x.이름 || x.전체이름 || x.id, 200) || '(이름 없음)', fullName: 판글(x.전체이름, 240), track: x.값, deadline: 판날(x.마감),
      deadlineText: 판글(x.마감글, 60), url: 판주소(x.주소), score: 판점수(x.점수), reasons: (x.까닭 || []).slice(0, 12).map((r) => 판글(r, 80)),
      summary: 판글(x.요약한줄, 240), prizeManwon: 판정수(x.상금만원, 10000000), awardCount: 판정수(x.수상편수, 100000), participationReward: x.참가보상 === true,
      eligibility: 판자격.has(x.자격) ? x.자격 : '확인 전', urgent: !!x.급함,
    }));
  const 진행아이디 = 고유아이디만들기('board');
  const board = 진행.filter((o) => o.단계 in 판단계차례)
    .map((o, i) => ({ o, i })).sort((a, b) => 판단계차례[a.o.단계] - 판단계차례[b.o.단계] || a.i - b.i).slice(0, 판한도.board)
    .map(({ o }, idx) => ({
      id: 진행아이디(o.id, idx), name: 판글(o.이름 || o.전체이름 || o.id, 200) || '(이름 없음)', fullName: 판글(o.전체이름, 240), stage: o.단계, kind: 판글(o.갈래, 40), aiVideo: o.ai영상 === true,
      deadline: 판마감(o.마감), owner: 판글(o.맡은곳, 120), result: 판일정(o.결과), next: 판일정(o.다음),
    }));
  const 우선 = (o) => (o.추천?.추천 ? 0 : 4) + (o.급함 ? 0 : 2) + (추천트랙.includes(o.값) ? 0 : 1);
  const 열린아이디 = 고유아이디만들기('open');
  const open = 열린.map((o, i) => ({ o, i })).sort((a, b) => 우선(a.o) - 우선(b.o) || a.i - b.i).slice(0, 판한도.open).map(({ o }, idx) => {
    const g = o.공고조건 || {};
    const 바뀜 = 판글(o.마감바뀜, 120);
    const 유료근거 = g.유료툴필수 === true ? 판글(g.유료툴quote, 240) : '';
    return {
      id: 열린아이디(o.id, idx), name: 판글(o.이름 || o.전체이름 || o.id, 200) || '(이름 없음)', fullName: 판글(o.전체이름, 240),
      track: 판열린트랙.has(o.값) ? o.값 : '기타 공모', deadline: 판날(o.마감),
      deadlineText: 판글(o.마감글, 60), url: 판주소(o.주소), unverified: !!o.원문확인안함, eligibility: 판자격.has(o.자격) ? o.자격 : '확인 전',
      foundBy: (o.찾은곳 || []).slice(0, 6).map((x) => 판글(x, 24)).filter(Boolean), score: 판점수(o.추천?.점수),
      recommended: !!o.추천?.추천, urgent: !!o.급함, reasons: (o.추천?.까닭 || []).slice(0, 12).map((r) => 판글(r, 80)), basis: 판글(o.근거, 600),
      paidToolRequired: g.유료툴필수 === true, onsiteRequired: g.현장참석 === true, prizeManwon: 판정수(g.상금합계만원, 10000000), awardCount: 판정수(g.수상편수, 100000),
      participationReward: g.참가보상 === true, entryLimit: 판정수(g.작품수상한, 1000),
      ...(바뀜 && { deadlineChanged: 바뀜 }),
      ...(유료근거 && { paidToolQuote: 유료근거 }),
    };
  });
  const 판 = {
    version: 1, generatedAt: new Date(지금).toISOString(), asOf: 판글(자료.기준, 40) || 기준일, today: 기준일, summary, topPicks, board, open,
  };
  // 1MB 요청 한도 안쪽(950,000바이트)으로 open 뒤 → board 뒤(끝난 공고부터) → topPicks 뒤 차례로 줄인다(12-08 GA6).
  for (const 목록 of [판.open, 판.board, 판.topPicks]) {
    while (Buffer.byteLength(JSON.stringify(판)) > 판한도.bytes && 목록.length) {
      const 넘침 = Buffer.byteLength(JSON.stringify(판)) - 판한도.bytes;
      const 한줄 = Math.max(1, Buffer.byteLength(JSON.stringify(목록[목록.length - 1])));
      목록.splice(-Math.min(목록.length, Math.max(1, Math.ceil(넘침 / 한줄))));
    }
  }
  return 판;
}

async function 워크스페이스로그아웃(ws) {
  for (let 시도 = 0; ; 시도++) {
    try { await ws.post('/api/logout', {}); return; }
    catch (e) {
      if (e.status === 401) return;
      if (시도 || (e.status && e.status < 500)) throw e;
    }
  }
}

/** 워크스페이스에 공모 지도 판을 올린다. 늘 새로 로그인하고(셸 세션 재사용 안 함) 끝에 로그아웃한다. */
async function 워크스페이스올리기(자료, { 지금 = new Date(), 연결 = (o) => require('./작업실예약.js').connect(o) } = {}) {
  const body = 워크스페이스판(자료, 지금);
  let ws, 결과, 본문오류;
  try {
    ws = await 연결({ session: null });
    const 답 = await ws.post('/api/collected/contest-map', body);
    결과 = { ok: true, topPicks: body.topPicks.length, board: body.board.length, open: body.open.length, ...(답 && typeof 답 === 'object' && 'changed' in 답 && { changed: !!답.changed }) };
    return 결과;
  } catch (e) {
    본문오류 = e;
    throw e;
  } finally {
    if (ws) {
      try { await 워크스페이스로그아웃(ws); } catch {
        if (본문오류) 본문오류.로그아웃확인 = false;
        else if (결과) 결과.로그아웃확인 = false;
      }
    }
  }
}

function 원자쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 준비파일 = 파일 + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(준비파일, 글, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(준비파일, 파일);
  } finally {
    fs.rmSync(준비파일, { force: true });
  }
}

const 안전 = (s) => String(s).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

function 페이지(자료, 폰트블록 = '') {
  return `<title>공모 지도</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="claude:viewport-fit-sides" content="cover">
${폰트블록}
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Inter+Tight:wght@600;800&display=swap">
<style>
/* 판: 밤 바탕 위 큰 한글 제목, 1px 선으로 나눈 계기판, 단계 넷을 왼쪽에서 오른쪽으로 흐르는 판, 아래에 낼 수 있는 AI 영상 공모 */
:root {
  --bg: #060709; --panel: #0C0D10; --s1: #121317; --s2: #191A1F;
  --ink: #FAFAF9; --ink2: rgba(250,250,249,.72); --ink3: rgba(250,250,249,.52); --ink4: rgba(250,250,249,.22);
  --line: rgba(255,255,255,.075); --line2: rgba(255,255,255,.14);
  --berry: #99295D; --berry-ink: #FFFFFF; --berry-soft: rgba(153,41,93,.28);
  --shift-bg: rgba(111,149,224,.16); --shift-ink: #A9C2F5; --shift-line: rgba(111,149,224,.35);
  --led-prep: #F5C445; --led-wait: #6F95E0; --led-win: #7DB38A; --led-end: rgba(250,250,249,.32);
  --warn: #F96859; --warn-soft: rgba(249,104,89,.14);
  --sel-bg: #FAFAF9; --sel-ink: #08090C;
  --f-ko: 'SUIT Variable', 'SUIT', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif;
  --f-mono: 'DM Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace;
  --f-lat: 'Inter Tight', 'Inter', system-ui, sans-serif;
  color-scheme: dark;
}
@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) {
  --bg: #ECECEA; --panel: #FFFFFF; --s1: #F5F5F4; --s2: #EDEDEB;
  --ink: #08090C; --ink2: rgba(8,9,12,.70); --ink3: rgba(8,9,12,.56); --ink4: rgba(8,9,12,.20);
  --line: rgba(0,0,0,.08); --line2: rgba(0,0,0,.15);
  --berry: #99295D; --berry-ink: #FFFFFF; --berry-soft: rgba(153,41,93,.12);
  --shift-bg: rgba(61,107,201,.12); --shift-ink: #254D9E; --shift-line: rgba(61,107,201,.32);
  --led-prep: #C99A12; --led-wait: #3D6BC9; --led-win: #3F7A4E; --led-end: rgba(8,9,12,.28);
  --warn: #C8412F; --warn-soft: rgba(200,65,47,.10);
  --sel-bg: #08090C; --sel-ink: #FAFAF9;
  color-scheme: light;
} }
:root[data-theme="light"] {
  --bg: #ECECEA; --panel: #FFFFFF; --s1: #F5F5F4; --s2: #EDEDEB;
  --ink: #08090C; --ink2: rgba(8,9,12,.70); --ink3: rgba(8,9,12,.56); --ink4: rgba(8,9,12,.20);
  --line: rgba(0,0,0,.08); --line2: rgba(0,0,0,.15);
  --berry: #99295D; --berry-ink: #FFFFFF; --berry-soft: rgba(153,41,93,.12);
  --shift-bg: rgba(61,107,201,.12); --shift-ink: #254D9E; --shift-line: rgba(61,107,201,.32);
  --led-prep: #C99A12; --led-wait: #3D6BC9; --led-win: #3F7A4E; --led-end: rgba(8,9,12,.28);
  --warn: #C8412F; --warn-soft: rgba(200,65,47,.10);
  --sel-bg: #08090C; --sel-ink: #FAFAF9;
  color-scheme: light;
}
* { box-sizing: border-box; }
body { background: var(--bg); color: var(--ink); font-family: var(--f-ko); font-size: 15px; line-height: 1.5; word-break: keep-all; overflow-wrap: anywhere; }
.wrap { max-width: 1480px; margin: 0 auto; padding-block: 28px 64px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); display: grid; gap: 28px; }
.label { font-family: var(--f-mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); }
.num { font-family: var(--f-mono); font-variant-numeric: tabular-nums; }
header { display: grid; gap: 14px; }
.top { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; border-bottom: 1px solid var(--line2); padding-bottom: 10px; }
h1 { margin: 0; font-weight: 800; font-size: clamp(64px, 13vw, 168px); line-height: .9; letter-spacing: -.065em; text-wrap: balance; }
.sub { margin: 0; color: var(--ink2); max-width: 62ch; }
.dials { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border: 1px solid var(--line2); border-radius: 14px; background: var(--panel); overflow: hidden; }
.dial { padding: 14px 16px; display: grid; gap: 4px; border-left: 1px solid var(--line); min-width: 0; }
.dial:first-child { border-left: 0; }
.dial b { font-family: var(--f-mono); font-weight: 500; font-size: clamp(26px, 3.4vw, 40px); line-height: 1; font-variant-numeric: tabular-nums; }
.dial span { font-size: 13px; color: var(--ink2); display: flex; align-items: center; gap: 7px; }
.dial.warn b { color: var(--warn); }
.led { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--led-end); }
.led.prep { background: var(--led-prep); } .led.wait { background: var(--led-wait); } .led.win { background: var(--led-win); } .led.warn { background: var(--warn); }
.bar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.pill { font: inherit; font-size: 14px; border: 1px solid var(--line2); background: transparent; color: var(--ink); padding: 7px 14px; border-radius: 999px; cursor: pointer; }
.pill[aria-pressed="true"] { background: var(--sel-bg); color: var(--sel-ink); border-color: var(--sel-bg); }
.pill:focus-visible, a:focus-visible, summary:focus-visible { outline: 2px solid var(--led-wait); outline-offset: 2px; }
.board { display: grid; grid-template-columns: 1.05fr 1.35fr 1fr .9fr; gap: 12px; align-items: start; }
.col { background: var(--panel); border: 1px solid var(--line2); border-radius: 16px; min-width: 0; display: grid; }
.col > h2 { margin: 0; padding: 14px 16px; font-size: 17px; font-weight: 700; display: flex; align-items: center; gap: 9px; border-bottom: 1px solid var(--line); }
.col > h2 .num { margin-left: auto; font-size: 13px; color: var(--ink3); font-weight: 400; }
.list { display: grid; }
.item { padding: 13px 16px; border-top: 1px solid var(--line); display: grid; gap: 5px; min-width: 0; }
.item:first-child { border-top: 0; }
.item .name { font-weight: 650; line-height: 1.35; }
.item .meta { font-size: 13px; color: var(--ink2); display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
.item .note { font-size: 13px; color: var(--ink3); }
.dday { font-family: var(--f-mono); font-variant-numeric: tabular-nums; font-size: 26px; line-height: 1; font-weight: 500; letter-spacing: -.02em; }
.dday.hot { color: var(--warn); }
.prep .item { grid-template-columns: 64px minmax(0, 1fr); column-gap: 12px; }
.prep .item > .dday { grid-row: span 3; padding-top: 2px; }
.tags { display: flex; gap: 6px; flex-wrap: wrap; }
.tag { font-size: 12px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line2); color: var(--ink2); white-space: nowrap; }
.tag.ai { background: var(--berry); border-color: var(--berry); color: var(--berry-ink); }
.tag.shift { background: var(--shift-bg); border-color: var(--shift-line); color: var(--shift-ink); }
.tag.warn { background: var(--warn-soft); border-color: transparent; color: var(--warn); }
.tag.kind { color: var(--ink3); }
.when { font-family: var(--f-mono); font-variant-numeric: tabular-nums; font-size: 12.5px; color: var(--ink2); white-space: nowrap; }
.sec { font-size: 12px; color: var(--ink3); padding: 10px 16px 6px; border-top: 1px solid var(--line); }
details > summary { list-style: none; cursor: pointer; padding: 11px 16px; border-top: 1px solid var(--line); color: var(--ink2); font-size: 14px; display: flex; gap: 8px; align-items: center; }
details > summary::-webkit-details-marker { display: none; }
details > summary::before { content: '+'; font-family: var(--f-mono); color: var(--ink3); width: 12px; }
details[open] > summary::before { content: '−'; }
.end .item .name { font-weight: 500; color: var(--ink2); }
.empty { padding: 16px; color: var(--ink3); font-size: 14px; }
section.open { display: grid; gap: 14px; }
section.open h2 { margin: 0; font-size: clamp(28px, 4vw, 44px); font-weight: 800; letter-spacing: -.04em; line-height: 1.05; }
.open-head { display: flex; justify-content: space-between; align-items: end; gap: 12px; flex-wrap: wrap; border-bottom: 1px solid var(--line2); padding-bottom: 12px; }
.rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); column-gap: 28px; }
.row { display: grid; grid-template-columns: 64px minmax(0, 1fr); column-gap: 12px; row-gap: 4px; padding: 14px 0; border-bottom: 1px solid var(--line); min-width: 0; align-content: start; }
.row > .dday { grid-row: span 3; font-size: 22px; padding-top: 2px; }
.row .name { font-weight: 650; line-height: 1.35; }
.row .name a { color: inherit; text-decoration: none; border-bottom: 1px solid var(--line2); }
.row .name a:hover { border-bottom-color: currentColor; }
.row .note { font-size: 13px; color: var(--ink3); }
.row > :not(.dday), .prep .item > :not(.dday) { grid-column: 2; }
.picks { display: grid; gap: 14px; }
.picks h2 { margin: 0; font-size: clamp(24px, 3vw, 34px); font-weight: 800; letter-spacing: -.04em; line-height: 1.05; }
.pick-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line2); border-radius: 12px; background: var(--panel); }
.pick { display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 2px; padding: 12px 16px; border-top: 1px solid var(--line); align-items: baseline; }
.pick:first-child { border-top: 0; }
.pick .dday { font-size: 18px; }
.pick .name a { color: inherit; text-decoration: none; border-bottom: 1px solid var(--line2); }
.pick .note { grid-column: 2 / -1; font-size: 13px; color: var(--ink3); }
.pick .score { font-family: var(--f-mono); font-size: 13px; color: var(--ink2); }
.foot { font-size: 13px; color: var(--ink3); border-top: 1px solid var(--line2); padding-top: 12px; display: grid; gap: 4px; }
@media (max-width: 1100px) { .board { grid-template-columns: 1fr 1fr; } }
@media (max-width: 720px) {
  .board { grid-template-columns: 1fr; }
  .dials { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dial:nth-child(4) { border-left: 0; }
  .dial:nth-child(n+4) { border-top: 1px solid var(--line); }
}
@media (prefers-reduced-motion: no-preference) { .pill { transition: background .15s, color .15s; } }
</style>

<div class="wrap">
  <header>
    <div class="top"><span class="label">SYNK · Contest map</span><span class="label num" id="asof"></span></div>
    <h1>공모 지도</h1>
    <p class="sub">낸 공모와 준비 중인 공모가 지금 어느 단계에 있는지 한 장에 모았습니다. 남은 날은 이 페이지를 연 때를 기준으로 셉니다.</p>
    <div class="dials" id="dials"></div>
    <div class="bar" role="group" aria-label="보기 고르기">
      <button class="pill" id="f-all" type="button" aria-pressed="true">전체</button>
      <button class="pill" id="f-ai" type="button" aria-pressed="false">AI 영상만</button>
    </div>
  </header>
  <div class="board" id="board"></div>
  <section class="picks" aria-labelledby="picks-title">
    <div class="open-head"><div><span class="label">Top picks · AI video &amp; SHIFT</span><h2 id="picks-title">지금 할 만한 공모 추천</h2></div></div>
    <ol class="pick-list" id="picks"></ol>
  </section>
  <section class="open" aria-labelledby="open-title">
    <div class="open-head">
      <div><span class="label">Open calls · AI video &amp; SHIFT</span><h2 id="open-title">낼 수 있는 공모</h2></div>
      <div class="bar" role="group" aria-label="열린 공모 고르기">
        <button class="pill" id="o-ai" type="button" aria-pressed="true">AI 영상</button>
        <button class="pill" id="o-shift" type="button" aria-pressed="false">SHIFT · AI</button>
        <button class="pill" id="o-all" type="button" aria-pressed="false">전체</button>
        <button class="pill" id="o-rec" type="button" aria-pressed="false">추천만</button>
      </div>
    </div>
    <div class="rows" id="open"></div>
  </section>
  <div class="foot">
    <span>자료: 비공개 보관함 지원사업 폴더의 신청현황과 통합목록. 세션이 장부를 고친 뒤 지도를 다시 만들어 올립니다.</span>
    <span>「그록 보고」 표시는 그록 봇이 찾아 알려 준 공고로, 아직 원문을 열어 확인하지 않았습니다.</span>
  </div>
</div>

<script>
const 자료 = ${안전(JSON.stringify(자료))};
const 요일 = ['일','월','화','수','목','금','토'];
function kstNow() { return new Date(Date.now() + 9 * 3600e3); }
function 날(iso) { return new Date(iso.slice(0, 10) + 'T00:00:00Z'); }
function 남은날(iso) { const t = kstNow(); const 오늘 = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())); return Math.round((날(iso) - 오늘) / 864e5); }
function 날글(iso) { if (!iso) return ''; const d = 날(iso); const s = String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0') + '(' + 요일[d.getUTCDay()] + ')'; const tm = iso.length > 10 ? ' ' + iso.slice(11, 16) : ''; return s + tm; }
function 디데이(iso) { const n = 남은날(iso); if (n === 0) return '오늘'; return n > 0 ? 'D-' + n : 'D+' + (-n); }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function 태그들(o) { const t = el('div', 'tags'); if (o.ai영상) t.append(el('span', 'tag ai', 'AI 영상')); if (o.갈래 !== '공모전') t.append(el('span', 'tag kind', o.갈래)); return t; }
function 결과지남(o) { return o.단계 === '결과 기다림' && o.결과 && o.결과.date && 남은날(o.결과.date) < 0; }
let 보기 = 'all', 열린보기 = 'ai';
try { 보기 = localStorage.getItem('공모지도-보기') || 'all'; 열린보기 = localStorage.getItem('공모지도-열린') || 'ai'; } catch (e) {}
if (!['ai', 'shift', 'all', 'rec'].includes(열린보기)) 열린보기 = 'ai';

function 계기판(목록) {
  const box = document.getElementById('dials'); box.textContent = '';
  const 셈 = (f) => 목록.filter(f).length;
  const 칸 = [
    ['준비 중', 'prep', 셈((o) => o.단계 === '준비 중')],
    ['결과 기다림', 'wait', 셈((o) => o.단계 === '결과 기다림')],
    ['선정', 'win', 셈((o) => o.단계 === '선정')],
    ['안 됨', '', 셈((o) => o.단계 === '안 됨')],
    ['접음', '', 셈((o) => o.단계 === '접음')],
    ['결과 확인 필요', 'warn', 셈(결과지남)],
  ];
  for (const [이름, 색, n] of 칸) {
    const d = el('div', 'dial' + (색 === 'warn' && n ? ' warn' : ''));
    d.append(el('b', '', String(n)));
    const s = el('span'); s.append(el('i', 'led ' + 색), document.createTextNode(이름)); d.append(s);
    box.append(d);
  }
}

function 칸(제목, 색, n, cls) {
  const c = el('section', 'col ' + (cls || ''));
  const h = el('h2'); h.append(el('i', 'led ' + 색), document.createTextNode(제목), el('span', 'num', n + '건'));
  c.append(h);
  return c;
}

function 준비칸(목록) {
  const xs = 목록.filter((o) => o.단계 === '준비 중').sort((a, b) => (a.마감 || '9').localeCompare(b.마감 || '9'));
  const c = 칸('준비 중', 'prep', xs.length, 'prep');
  const l = el('div', 'list');
  if (!xs.length) l.append(el('div', 'empty', '지금 준비하는 공모가 없습니다.'));
  for (const o of xs) {
    const it = el('article', 'item');
    const n = o.마감 ? 남은날(o.마감) : null;
    it.append(el('div', 'dday' + (n != null && n <= 2 ? ' hot' : ''), o.마감 ? 디데이(o.마감) : '—'));
    const nm = el('div', 'name', o.이름); nm.title = o.전체이름; it.append(nm);
    const m = el('div', 'meta'); if (o.마감) m.append(el('span', 'when', '마감 ' + 날글(o.마감))); if (o.맡은곳) m.append(el('span', '', o.맡은곳)); it.append(m);
    it.append(태그들(o));
    l.append(it);
  }
  c.append(l); return c;
}

function 기다림항목(o) {
  const it = el('article', 'item');
  const nm = el('div', 'name', o.이름); nm.title = o.전체이름; it.append(nm);
  const m = el('div', 'meta');
  if (o.결과 && o.결과.date) m.append(el('span', 'when', '발표 ' + 날글(o.결과.date)));
  if (o.결과 && o.결과.text) m.append(el('span', '', o.결과.text));
  it.append(m);
  if (o.다음 && o.다음.date) it.append(el('div', 'note', 날글(o.다음.date) + ' ' + (o.다음.text || '')));
  const t = 태그들(o); if (결과지남(o)) t.prepend(el('span', 'tag warn', '발표일 지남 · 결과 확인'));
  if (t.childNodes.length) it.append(t);
  return it;
}

function 기다림칸(목록) {
  const xs = 목록.filter((o) => o.단계 === '결과 기다림');
  const 지남 = xs.filter(결과지남).sort((a, b) => a.결과.date.localeCompare(b.결과.date));
  const 날있음 = xs.filter((o) => !결과지남(o) && o.결과 && o.결과.date).sort((a, b) => a.결과.date.localeCompare(b.결과.date));
  const 날없음 = xs.filter((o) => !(o.결과 && o.결과.date));
  const c = 칸('결과 기다림', 'wait', xs.length);
  const l = el('div', 'list');
  if (!xs.length) l.append(el('div', 'empty', '결과를 기다리는 공모가 없습니다.'));
  for (const o of 지남) l.append(기다림항목(o));
  if (날있음.length) { if (지남.length) l.append(el('div', 'sec', '발표일 순서')); for (const o of 날있음) l.append(기다림항목(o)); }
  c.append(l);
  if (날없음.length) {
    const d = el('details'); const s = el('summary'); s.append(document.createTextNode('발표일을 모르는 것 '), el('span', 'num', 날없음.length + '건')); d.append(s);
    const l2 = el('div', 'list'); for (const o of 날없음) l2.append(기다림항목(o)); d.append(l2); c.append(d);
  }
  return c;
}

function 선정칸(목록) {
  const xs = 목록.filter((o) => o.단계 === '선정').sort((a, b) => ((a.다음 || {}).date || '9').localeCompare((b.다음 || {}).date || '9'));
  const c = 칸('선정 · 본선', 'win', xs.length);
  const l = el('div', 'list');
  if (!xs.length) l.append(el('div', 'empty', '아직 뽑힌 공모가 없습니다.'));
  for (const o of xs) {
    const it = el('article', 'item');
    const nm = el('div', 'name', o.이름); nm.title = o.전체이름; it.append(nm);
    if (o.다음) { const m = el('div', 'meta'); if (o.다음.date) m.append(el('span', 'when', '다음 ' + 날글(o.다음.date) + ' · ' + 디데이(o.다음.date))); it.append(m); if (o.다음.text) it.append(el('div', 'note', o.다음.text)); }
    const t = 태그들(o); if (t.childNodes.length) it.append(t);
    l.append(it);
  }
  c.append(l); return c;
}

function 끝칸(목록) {
  const xs = 목록.filter((o) => o.단계 === '안 됨' || o.단계 === '접음');
  const c = 칸('끝남', '', xs.length, 'end');
  const l = el('div', 'list');
  if (!xs.length) l.append(el('div', 'empty', '끝난 공모가 없습니다.'));
  for (const o of xs) {
    const it = el('article', 'item');
    const nm = el('div', 'name', o.이름); nm.title = o.전체이름; it.append(nm);
    const m = el('div', 'meta'); m.append(el('span', 'tag', o.단계)); if (o.결과 && o.결과.text) m.append(el('span', '', o.결과.text)); it.append(m);
    l.append(it);
  }
  c.append(l); return c;
}

function 판() {
  const 목록 = 보기 === 'ai' ? 자료.진행.filter((o) => o.ai영상) : 자료.진행;
  계기판(목록);
  const b = document.getElementById('board'); b.textContent = '';
  b.append(준비칸(목록), 기다림칸(목록), 선정칸(목록), 끝칸(목록));
  document.getElementById('f-all').setAttribute('aria-pressed', String(보기 === 'all'));
  document.getElementById('f-ai').setAttribute('aria-pressed', String(보기 === 'ai'));
}

function 열린판() {
  const xs = 자료.열린.filter((o) => 열린보기 === 'all'
    || (열린보기 === 'rec' ? (o.추천 && o.추천.추천) || o.급함
      : 열린보기 === 'shift' ? o.값 === 'SHIFT · AI'
        : o.값 === 'AI 영상'));
  const box = document.getElementById('open'); box.textContent = '';
  if (!xs.length) box.append(el('div', 'empty',
    열린보기 === 'rec' ? '지금 추천 기준(70점 이상, 마감까지 3일 넘게)을 넘는 공모도, 마감 7일 안쪽 AI 영상 · SHIFT 공모도 없습니다.'
      : 열린보기 === 'shift' ? '지금 열린 SHIFT · AI 공모가 없습니다.'
        : 열린보기 === 'all' ? '지금 열린 공모가 없습니다.'
          : '지금 열린 AI 영상 공모가 없습니다.'));
  for (const o of xs) {
    const r = el('article', 'row');
    const n = o.마감 ? 남은날(o.마감) : null;
    r.append(el('div', 'dday' + (n != null && n <= 3 ? ' hot' : ''), o.마감 ? 디데이(o.마감) : '미정'));
    const nm = el('div', 'name');
    if (o.주소) { const a = el('a', '', o.이름); a.href = o.주소; a.target = '_blank'; a.rel = 'noopener'; nm.append(a); } else nm.textContent = o.이름;
    r.append(nm);
    const m = el('div', 'meta'); m.append(el('span', 'when', o.마감 ? '마감 ' + (o.마감글 || 날글(o.마감)) : '마감 미정(다음 접수 예상)'));
    r.append(m);
    const t = el('div', 'tags');
    if (o.값 === 'AI 영상') t.append(el('span', 'tag ai', 'AI 영상'));
    else if (o.값 === 'SHIFT · AI') t.append(el('span', 'tag shift', 'SHIFT · AI'));
    else if (o.값 === '영상') t.append(el('span', 'tag', 'AI 확인 필요'));
    else t.append(el('span', 'tag', '기타 공모'));
    if (o.원문확인안함) t.append(el('span', 'tag warn', 'AI 보고 · 원문 확인 전'));
    if (o.찾은곳 && o.찾은곳.length) t.append(el('span', 'tag', '찾음 ' + o.찾은곳.map((x) => ({ opus: 'Opus', sol: 'Sol', gemini: 'Gemini', grok: '그록', muse: 'Muse', mail: '메일' })[x] || x).join(' · ')));
    if (o.자격 && o.자격 !== '됨') t.append(el('span', 'tag warn', '자격 확인 필요'));
    if (o.추천 && o.추천.추천) t.prepend(el('span', 'tag ai', '추천 ' + o.추천.점수));
    if (o.급함) t.prepend(el('span', 'tag warn', '마감 임박 · 맡은 세션 없음'));
    if (o.마감바뀜) { const b = el('span', 'tag warn', '마감 바뀜'); b.title = o.마감바뀜; t.append(b); }
    const g = o.공고조건 || {};
    if (g.현장참석) { const b = el('span', 'tag warn', '현장 참석'); if (g.현장quote) b.title = g.현장quote; t.append(b); }
    if (g.서명날인) t.append(el('span', 'tag', '서명 · 날인 서류'));
    if (g.확인전화) t.append(el('span', 'tag', '확인 전화'));
    if (g.작품수상한) t.append(el('span', 'tag kind', '1인 ' + g.작품수상한 + '작품'));
    if (g.상금합계만원) t.append(el('span', 'tag kind', '총상금 ' + g.상금합계만원.toLocaleString('ko-KR') + '만 원'));
    if (g.유료툴필수) { const b = el('span', 'tag warn', '유료 결제 필수'); b.title = g.유료툴quote || '참가비나 지정 유료 도구 결제가 필요하다'; t.append(b); }
    if (g.수상편수) t.append(el('span', 'tag kind', '수상 ' + g.수상편수 + '편'));
    if (g.참가보상) t.append(el('span', 'tag kind', '참가 전원 보상'));
    r.append(t);
    if (o.근거) r.append(el('div', 'note', o.근거));
    if (o.추천) r.append(el('div', 'note', '추천 점수 ' + o.추천.점수 + ': ' + o.추천.까닭.join(' · ')));
    box.append(r);
  }
  document.getElementById('o-ai').setAttribute('aria-pressed', String(열린보기 === 'ai'));
  document.getElementById('o-shift').setAttribute('aria-pressed', String(열린보기 === 'shift'));
  document.getElementById('o-all').setAttribute('aria-pressed', String(열린보기 === 'all'));
  document.getElementById('o-rec').setAttribute('aria-pressed', String(열린보기 === 'rec'));
}

function 추천판() {
  const box = document.getElementById('picks'); box.textContent = '';
  const xs = 자료.추천목록 || [];
  if (!xs.length) { box.append(el('li', 'empty', '지금 추천할 AI 영상 · SHIFT 공모가 없습니다.')); return; }
  for (const o of xs) {
    const li = el('li', 'pick');
    const n = o.마감 ? 남은날(o.마감) : null;
    li.append(el('div', 'dday' + (n != null && n <= 3 ? ' hot' : ''), o.마감 ? 디데이(o.마감) : '미정'));
    const nm = el('div', 'name');
    if (o.주소) { const a = el('a', '', o.이름); a.href = o.주소; a.target = '_blank'; a.rel = 'noopener'; a.title = o.전체이름 || o.이름; nm.append(a); } else nm.textContent = o.이름;
    li.append(nm, el('span', 'score', o.점수 + '점'));
    li.append(el('div', 'note', o.요약한줄 + (o.자격 && o.자격 !== '됨' ? ' · 자격 확인 필요' : '')));
    box.append(li);
  }
}

function 저장() { try { localStorage.setItem('공모지도-보기', 보기); localStorage.setItem('공모지도-열린', 열린보기); } catch (e) {} }
document.getElementById('f-all').onclick = () => { 보기 = 'all'; 저장(); 판(); };
document.getElementById('f-ai').onclick = () => { 보기 = 'ai'; 저장(); 판(); };
document.getElementById('o-ai').onclick = () => { 열린보기 = 'ai'; 저장(); 열린판(); };
document.getElementById('o-shift').onclick = () => { 열린보기 = 'shift'; 저장(); 열린판(); };
document.getElementById('o-all').onclick = () => { 열린보기 = 'all'; 저장(); 열린판(); };
document.getElementById('o-rec').onclick = () => { 열린보기 = 'rec'; 저장(); 열린판(); };
document.getElementById('asof').textContent = '장부 기준 ' + 자료.기준 + ' KST';
판(); 추천판(); 열린판();
</script>
`;
}

function 읽기(폴더) {
  const 현황 = JSON.parse(fs.readFileSync(path.join(폴더, '신청현황.json'), 'utf8'));
  const 통합 = JSON.parse(fs.readFileSync(path.join(폴더, '통합목록.json'), 'utf8'));
  let 설정 = {};
  try { 설정 = JSON.parse(fs.readFileSync(path.join(폴더, '공모지도.json'), 'utf8')); } catch {}
  return { 현황, 통합: 그록.합치기(통합, includeReviews(폴더, 그록.보고서읽기(폴더))), 설정, 자격판정: 자격.판정읽기(폴더) };
}

async function main(argv, 선택 = {}) {
  function 값(옵션) {
    if (!argv.includes(옵션)) return '';
    const value = argv[argv.indexOf(옵션) + 1];
    if (!value || value.startsWith('--')) throw Error(옵션 + ' 다음에 파일이나 폴더 경로를 적어 주세요.');
    return value;
  }
  const 보관함 = 값('--보관함') || 기본보관함;
  const 그록보고서 = 값('--그록보고서');
  if (그록보고서 && argv.includes('--검사')) throw Error('--검사는 장부만 읽습니다.');
  if (그록보고서) {
    const 읽음 = await 그록.가져오기(보관함, JSON.parse(fs.readFileSync(그록보고서, 'utf8').replace(/^\uFEFF/, '')));
    console.log(읽음.already ? '이미 읽은 그록 보고서' : '그록 보고서 공고 ' + 읽음.items.length + '건 읽음');
  }
  const { 현황, 통합, 설정, 자격판정 } = 읽기(보관함);
  const 문제 = 검사(현황);
  if (argv.includes('--검사')) {
    if (문제.length) { console.log(`빠진 칸 ${문제.length}곳:`); for (const p of 문제) console.log('  - ' + p); return 1; }
    console.log('빠진 칸 없음'); return 0;
  }
  const 지금 = new Date();
  const 자료 = 자료만들기(현황, 통합, 지금, 자격판정);
  const 워크스페이스만 = argv.includes('--워크스페이스만');
  const 파일 = path.resolve(값('--출력') || path.join(출력폴더, '공모지도.html'));
  const json출력 = 값('--json출력');
  const json대상 = json출력 ? path.resolve(json출력) : '';
  // 보관함 장부 · 설정 파일 덮어쓰기 방지(12-08 GA2 · r2 GA5): 어떤 출력도 쓰기 전에 먼저 검사한다.
  const 보호파일들 = ['신청현황.json', '통합목록.json', '자격판정.json', '신청자조건.json', '공모지도.json'];
  const 같음 = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  const 실경로 = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  const 출력검사 = (옵션명, 경로) => {
    for (const 이름 of 보호파일들) {
      const 보호 = path.resolve(보관함, 이름);
      if (같음(경로, 보호) || 같음(실경로(경로), 실경로(보호))) {
        throw Error(`${옵션명} 경로가 보관함의 ${이름} 파일과 같습니다. 다른 파일 이름을 지정해 주세요.`);
      }
    }
  };
  if (!워크스페이스만) 출력검사('--출력', 파일);
  if (json대상) 출력검사('--json출력', json대상);
  if (!워크스페이스만 && json대상 && (같음(파일, json대상) || 같음(실경로(파일), 실경로(json대상)))) {
    throw Error('--출력 경로와 --json출력 경로가 같습니다. 서로 다른 파일 이름을 지정해 주세요.');
  }
  if (!워크스페이스만) {
    let 폰트 = '';
    try { 폰트 = require('./lib/브랜드폰트.js').블록(); } catch (e) { console.log('브랜드 폰트를 못 심었다(대체 서체로 보인다): ' + e.message); }
    원자쓰기(파일, 페이지(자료, 폰트));
  }
  if (json대상) 원자쓰기(json대상, JSON.stringify(워크스페이스판(자료, 지금)));
  const 셈 = (s) => 자료.진행.filter((o) => o.단계 === s).length;
  if (!워크스페이스만) console.log(`만들었다: ${파일}`);
  console.log(`  준비 중 ${셈('준비 중')} · 결과 기다림 ${셈('결과 기다림')} · 선정 ${셈('선정')} · 안 됨 ${셈('안 됨')} · 접음 ${셈('접음')} · 열린 공모 ${자료.열린.length}(AI 영상 ${자료.열린.filter((o) => o.값 === 'AI 영상').length} · SHIFT ${자료.열린.filter((o) => o.값 === 'SHIFT · AI').length})`);
  if (문제.length) { console.log(`  빠진 칸 ${문제.length}곳(지도에는 그대로 실었다):`); for (const p of 문제) console.log('    - ' + p); }
  if (!워크스페이스만) {
    if (설정.artifact_url) console.log(`올리기: Artifact 도구로 이 파일을 url ${설정.artifact_url} 에 publish 한다(처음 보는 세션은 action "read"로 한 번 읽은 뒤).`);
    else console.log('올리기: 아직 올린 주소가 없다. 처음 올린 뒤 그 주소를 지원사업 폴더의 공모지도.json {"artifact_url": "…"}에 적는다.');
  }
  // 워크스페이스 올리기(12-08): --워크스페이스올리기 · --워크스페이스만은 실패하면 1, --워크스페이스선택은 올리기만 실패하면 경고하고 HTML 성공(0)을 지킨다.
  const 꼭올림 = argv.includes('--워크스페이스올리기') || 워크스페이스만, 골라올림 = argv.includes('--워크스페이스선택');
  if (꼭올림 || 골라올림) {
    try {
      const r = await (선택.워크스페이스올리기 || 워크스페이스올리기)(자료, { 지금 });
      console.log(JSON.stringify({ workspaceUpload: r }));
      if (r?.로그아웃확인 === false) console.log('경고: 워크스페이스 세션 로그아웃을 확인하지 못했다.');
    } catch (e) {
      const error = 판글(e?.message || e, 300);
      if (꼭올림) { console.error('워크스페이스 올리기 실패: ' + error); return 1; }
      console.log('경고: 워크스페이스 올리기 실패(HTML은 만들었다): ' + error);
      console.log(JSON.stringify({ workspaceUpload: { ok: false, error } }));
    }
  }
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; })
  .catch((error) => { console.error(error.message); process.exitCode = 1; });

module.exports = { 단계들, 오늘, 짧은이름, 공고마감, 공고주소, 카드, 검사, SHIFT공모인가, 열린영상, 중복합치기, 제목열쇠, 추천점수, 추천요약, 자료만들기, 페이지, 읽기, 기본보관함,
  워크스페이스판, 워크스페이스올리기, main };
