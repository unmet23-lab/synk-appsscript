// 내보내기(설계 6-11): PC가 받아 갈 파일을 지금 읽는 곳의 꼴 그대로 exports/에 둔다. PC 받기는 새 파일만 읽어 간다.
//  - 공모: exports/contest/report-<YYYYMMDD-HHmm>-server-<누가>.json(synk-grok-contests-v1, tools/수집/공모찾기.js 보고서로와 같은 꼴)
//  - PATH · 콘텐츠: exports/<칸>/<날짜>/서버_<일 id>-<HHmm>.md(함께 도는 동안 이름 앞에 서버_를 붙여 PC 결과를 덮지 않는다)
//  - 라디오 소재(radio-md, 12-04): exports/radio/<날짜>/서버_<일 id>-<HHmm>.md(수요 · 초보 판단 자료와 섞지 않게 칸이 아니라 radio/에)와
//    같은 이름의 .json(synk-collect-radio/v1. answer가 카드스키마.json 꼴 그대로라 PC 라디오 제작이 같은 스키마로 검사해 읽는다).
//    두 파일은 늘 같은 원문의 짝이다(짝으로쓰기). 토론 칸 · 화면 자료는 이 내보내기에만 싣는다.
//  - 레이더(radar-json, 12-07): exports/radar/<날짜>/서버_<일 id>-<HHmm>.md와 같은 이름의 .json(synk-collect-radar/v1). PULSE 수주 브리프와
//    AI 영상 엔진 속보를 PC 레이더 후속 처리(tools/레이더후속처리.js, .tmp/레이더/)가 받아 영문 제안 초안과 공식 속보 큐를 만든다. 토론 칸 · 화면 자료는 비운다.
// 내보내기는 90일 보관한다. 남의 재료는 담지 않는다: 보고서 글, 원본 링크, 300자 안의 근거 인용만.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { 원자쓰기, 폴더, 서울날, 서울때, 회차표, 누가이름, 하루 } from './바탕.mjs';

import { 사실이름 } from './카드검사.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

/** 보고서를 낸 AI 이름(공모 지도의 finder 꼴: 소문자 영문). GPT 수집은 PC Sol 찾기와 같은 모델이라 sol이다. */
export const 찾은이 = Object.freeze({ gpt: 'sol', grok: 'grok', gemini: 'gemini', muse: 'muse' });
const 글 = (v, n = 220) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, n) : '');
const 사실 = (card, 이름) => card.facts?.find((f) => 사실이름(f.name) === 이름) || null;
const 칸 = (f) => ({ url: 글(f?.sourceUrl, 600), quote: 글(f?.quote, 240) });

const 닫힌값정규 = (v) => 글(v, 40).normalize('NFKC').replace(/^[`'"「『]+|[`'"」』.。\s]+$/g, '').replace(/\s+/g, ' ').toLowerCase();
const 접수닫힘값 = new Set(['마감', '조기 마감', '접수 마감', '접수 취소', '취소', '종료', '닫힘', 'closed']);
const 접수재개값 = new Set(['재개', '접수 재개', '모집 재개']);
const 영상참값 = new Set(['예', '네', 'yes', 'true', '영상', 'ai 영상', 'video']);
const 영상거짓값 = new Set(['아니오', '아니요', '아니', 'no', 'false']);

/** 구조화 사실 '접수 상태'의 닫힌 값(마감/취소 계열 · 재개 계열)만 결정적으로 읽는다. 자유문장이나 '접수 중' · '마감 연장' 등은 null(상태 불변). */
function 접수상태판정(card) {
  const 값 = 닫힌값정규(사실(card, '접수 상태')?.value || '');
  if (접수닫힘값.has(값)) return false;
  if (접수재개값.has(값)) return true;
  return null;
}

/** 구조화 사실 '트랙'의 닫힌 세 값(SHIFT · 영상 · 일반)만 결정적으로 읽는다. */
function 트랙판정(card) {
  const 값 = 닫힌값정규(사실(card, '트랙')?.value || '');
  if (값 === 'shift' || 값 === 'shift · ai' || 값 === 'shift 커리어') return 'shift';
  if (값 === '영상' || 값 === 'ai 영상' || 값 === 'video') return 'video';
  if (값 === '일반' || 값 === '기타' || 값 === 'general') return 'general';
  return null;
}

/** 구조화 사실 '영상'의 닫힌 값만 결정적으로 읽는다(「예」 등 낫표 정규화 · '영상은 데모만' 같은 자유문장 오탐 차단). */
function 영상사실판정(card) {
  const 값 = 닫힌값정규(사실(card, '영상')?.value || '');
  if (영상참값.has(값)) return true;
  if (영상거짓값.has(값)) return false;
  return null;
}

/** 공모전만 지도로 간다(정부 지원사업 · 입찰 · 액셀러레이터 · 크레딧과 비영상 개발 해커톤 · 개발자 경진대회는 제외). 갈래가 없으면 공모전으로 본다.
 *  「정부 지원사업 공모」처럼 공모라는 말이 함께 붙어도 지도 밖 갈래면 먼저 뺀다.
 *  제목이나 갈래에 해커톤이 붙더라도 영상 출품작(트랙: 영상 또는 영상: 예)인 AI 영화제 · 단편영상 행사는 유지하고,
 *  이미 수집된 공고의 마감 정정(접수 상태: 마감)은 PC 지도의 accepting:false 동기화를 위해 통과시킨다(12-09).
 *  12-14에 더했던 AI 교육 강사 · 운영기관 모집 갈래는 12-17 유호님 「강사 모집 지원은 없애자」로 걷었다. 강사 모집 공고는 12-18부터
 *  lecturer 칸이 따로 모으고(export none) 공모전 요청문 넷이 넣지 않으므로 지도로 가지 않는다.
 *  그래도 공모전 칸 답에 강사 · 운영 기관 모집이 섞여 오면(요청문을 어긴 답) 지도 앞에서 뺀다(12-18 수집 서버 검수 b GB2). 갈래 칸에 사람 꼴이
 *  있으면 차례를 따지지 않고 빼고(요청문이 갈래를 일곱 낱말 가운데 하나로 적게 한다), 제목은 PC 공모 지도가 보고서를 읽을 때와 같은 한 규칙
 *  (tools/lib/grok-contests.cjs의 사람모집제목인가)으로 가른다. 두 곳이 같은 함수를 써야 서버가 남긴 공모전을 PC가 다시 빼지 않는다
 *  (c 사슬 r2 설계 검토 필수 1). 그 규칙은 확실한 꼴만 빼고 애매하면 남기는 안전망이고, 꼴과 한계는 그 함수의 주석과
 *  설계 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 7절 「수집 서버 대화 받기 · 앞 판 옮기기 잣대」의 고칠 것 7과 한계 10 ~ 14에 있다. */
const 지도밖갈래 = /지원\s*사업|지원금|입찰|용역|액셀러레이터|엑셀러레이터|크레딧|accelerator|credit|grant|tender/i;
const 해커톤식 = /해커톤|hackathons?/i;
const 개발플랫폼식 = /(?:^|\.)(?:devpost\.com|kaggle\.com|dacon\.io|aifactory\.space|aihub\.or\.kr)$/i;
const 개발경진제목식 = /(?:개발자|(?<!노\s*)코딩|알고리즘|프로그래밍|소프트웨어\s*개발|SW\s*개발)\s*(?:경진|대회|챌린지|공모)/i;
const 개발제출물식 = /소스\s*코드|모델\s*가중치|가중치\s*파일|추론\s*코드|학습\s*코드|(?<![a-z])(?:github|gitlab)\s*(?:저장소|리포|repo)|pull\s*request|\.(?:ipynb|onnx|pt|pth|ckpt|safetensors)(?![a-z])|(?<![a-z])weights?(?![a-z])\s*파일/i;
const 영상카드인가 = (card) => {
  const track = 트랙판정(card);
  if (track) return track === 'video';
  return 영상사실판정(card) === true;
};
const 개발플랫폼인가 = (card) => [card?.officialUrl, card?.url].some((u) => {
  if (typeof u !== 'string' || !u.trim()) return false;
  try { return 개발플랫폼식.test(new URL(u.trim()).hostname.toLowerCase()); } catch { return false; }
});
const 개발경진인가 = (card, 갈래, 제목) => {
  if (해커톤식.test(갈래) || 해커톤식.test(제목)) return true;
  if (개발플랫폼인가(card)) return true;
  if (개발경진제목식.test(제목)) return true;
  const 제출물 = 글(사실(card, '제출물')?.value || '', 300);
  return Boolean(제출물 && 개발제출물식.test(제출물));
};
export const 공모전인가 = (card) => {
  const 갈래 = 사실(card, '갈래')?.value || '';
  if (지도밖갈래.test(갈래)) return false;
  const 제목 = 글(card?.title || '', 220);
  if (그록.사람꼴인가(갈래) || 그록.사람모집제목인가(제목)) return false;
  if (접수상태판정(card) !== false && !영상카드인가(card) && 개발경진인가(card, 갈래, 제목)) return false;
  return !갈래 || /공모|대회|영화제|해커톤|경진|챌린지|어워드|contest|competition|award|festival|hackathon|challenge/i.test(갈래);
};

/** 원문 하나(공모) → synk-grok-contests-v1 보고서. */
export function 공모보고서(raw) {
  const slot = Date.parse(raw.slot);
  const finder = 찾은이[raw.who];
  const items = [];
  for (const card of raw.cards || []) {
    if (items.length >= 100 || !공모전인가(card)) continue;
    const 공식 = 그록.주소(card.officialUrl || ''), 찾음 = 그록.주소(card.url || '');
    const title = 글(card.title);
    if (!title || (!공식 && !찾음)) continue;
    const 마감 = 사실(card, '마감'), ai = 사실(card, 'AI 조항'), 제출 = 사실(card, '제출물');
    const 접수 = 접수상태판정(card);
    const track = 트랙판정(card);
    const date = 그록.날짜(card.deadline || '');
    const kst = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+09:00$/.test(마감?.value || '') ? 그록.한국마감(마감.value, date) : '';
    // 구조화 트랙이 있으면 트랙에서 video를 일관되게 도출해 '트랙: SHIFT + 영상: 예' 같은 모순을 막는다.
    const video = track ? track === 'video' : 영상사실판정(card);
    items.push({
      title, organizer: 글(card.organizer || ''), edition: 글(card.round || '', 80), noticeId: 글(사실(card, '공고번호')?.value || '', 80),
      video,
      ...(track ? { track } : {}),
      ...(접수 != null ? { accepting: 접수 } : {}),
      discoveryUrl: 찾음 || 공식, officialUrl: 공식,
      ai: { status: ['allowed', 'conditional', 'prohibited', 'unconfirmed'].includes(card.aiClause) ? card.aiClause : 'unconfirmed', ...칸(ai) },
      deadline: { date, kst, ...칸(마감) },
      deliverables: { items: (제출?.value || '').split(/[,·;/]|\s및\s/).map((x) => 글(x, 180)).filter(Boolean).slice(0, 8), ...칸(제출) },
      rights: 글(사실(card, '권리')?.value || '', 300),
    });
  }
  const 첫줄들 = String(raw.text || '').split(/\r?\n/).map((x) => 글(x, 200)).filter(Boolean).slice(0, 40);
  return {
    schema: 'synk-grok-contests-v1',
    reportId: `${서울날(slot)}_${서울때(slot).replace(':', '')}-${finder}`,
    finder,
    reports: 첫줄들.length ? 첫줄들 : [`수집 서버 ${raw.job} ${서울날(slot)} ${서울때(slot)}`],
    // 공모 지도는 회차 시각이 같은 보고서를 importedAt으로 줄 세운다(grok-contests.cjs 보고서읽기). PC 받기는 이 본문을 그대로
    // report-<sha256>.json으로 두므로 여기서 채운다. 같은 원문은 늘 같은 값(끝난 시각, 없으면 회차)이라 다시 내보내도 본문 해시가 같다.
    importedAt: new Date(Number.isFinite(Date.parse(raw.finishedAt || '')) ? Date.parse(raw.finishedAt) : Number.isFinite(slot) ? slot : 0).toISOString(),
    items,
  };
}

/**
 * 원문 하나 → 사람이 읽는 md(PATH · 콘텐츠 원천과 PC 라디오 제작이 받아 간다). 카드에 토론 칸 · 화면 자료가 있으면 그 줄도 싣는다.
 * 라디오 일이 아닌 원문은 내보내기가 두 칸을 먼저 비우고 부른다.
 */
export function 보고서md(raw) {
  const slot = Date.parse(raw.slot);
  const 줄 = [
    `# 서버 수집 ${raw.job} ${서울날(slot)} ${서울때(slot)}`,
    '',
    `- 누가: ${누가이름[raw.who] || raw.who}${raw.model ? ` (${raw.model})` : ''}`,
    `- 회차: ${서울날(slot)} ${서울때(slot)}(한국 시각), 끝 ${raw.finishedAt || '모름'}`,
    `- 결과: ${raw.status}${raw.code ? ` (${raw.code})` : ''}, 카드 ${raw.cards?.length || 0}장, 가린 개인정보 꼴 ${raw.redacted || 0}곳`,
    '',
    '## 보고',
    '',
    raw.text || '(보고 글 없음)',
    '',
    '## 카드',
  ];
  (raw.cards || []).forEach((c, i) => {
    줄.push('', `### ${i + 1}. ${c.title}`);
    if (c.officialUrl) 줄.push(`- 공식 원문: ${c.officialUrl}`);
    if (c.url && c.url !== c.officialUrl) 줄.push(`- 찾은 곳: ${c.url}`);
    if (c.organizer) 줄.push(`- 주최 · 기관 · 브랜드: ${c.organizer}`);
    if (c.round) 줄.push(`- 회차: ${c.round}`);
    if (c.deadline) 줄.push(`- 마감: ${c.deadline}`);
    if (c.eligibility) 줄.push(`- 대상 · 자격: ${c.eligibility}`);
    if (c.summary) 줄.push(`- 요약: ${c.summary.replace(/\s*\n\s*/g, ' ')}`);
    for (const f of c.facts || []) 줄.push(`- ${f.name}: ${f.value ?? '확인 못 함'}${f.sourceUrl ? ` — ${f.sourceUrl}` : ''}${f.quote ? ` 「${f.quote}」` : ''}`);
    if (c.whyUs) 줄.push(`- 우리에게: ${c.whyUs.replace(/\s*\n\s*/g, ' ')}`);
    줄.push(...토론md(c.debate), ...화면자료md(c.mediaRefs));
  });
  return 줄.join('\n') + '\n';
}

const 나라말 = { kr: '한국', us: '미국', cn: '중국', eu: 'EU', jp: '일본', other: '그 밖' };
const 적합말 = { strong: '찬반이 뚜렷해요', some: '찬반이 조금 갈려요', weak: '찬반이 약해요' };

/**
 * 토론 소재(synkbrief 롱폼 라디오) md 줄들: 안건, ① 핵심 사실과 수치(발표일), ② 한국 정책과 해외 비교, ③ 입장 A, ④ 입장 B, ⑤ 토론 적합.
 * 근거마다 주소와 발표일을 다 싣는다(워크스페이스 줄은 갈래마다 첫 주소만 보인다). 토론 칸이 비었으면 줄이 없다.
 */
export function 토론md(d) {
  if (!d || typeof d !== 'object') return [];
  const 줄 = [];
  const 안건 = 글(d.motion, 300);
  if (안건) 줄.push(`- 토론 안건: ${안건}`);
  const 묶음 = [
    ['① 핵심 사실과 수치', d.keyFacts, (x) => `${x.text} (${typeof x.date === 'string' && x.date ? `${x.date} 발표` : '발표일 확인 필요'})`],
    ['② 한국 정책과 해외 비교', d.policy, (x) => `${나라말[x.where] ? `${나라말[x.where]}: ` : ''}${x.text}`],
    ['③ 입장 A 논리(속도전, 과감한 도입, 규제 완화, 오픈소스 활용)', d.sideA, (x) => x.text],
    ['④ 입장 B 논리(신중론, 안전망, 빅테크 종속 경계, 한국형 생태계 보호)', d.sideB, (x) => x.text],
  ];
  for (const [이름, list, 꼴] of 묶음) {
    const 쓸것 = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.text === 'string' && x.text.trim());
    if (!쓸것.length) continue;
    줄.push(`- ${이름}:`);
    for (const x of 쓸것) 줄.push(`  - ${꼴({ ...x, text: 글(x.text, 300) })}${typeof x.url === 'string' && x.url ? ` — ${x.url}` : ''}`);
  }
  if (적합말[d.fit]) 줄.push(`- ⑤ 토론 적합: ${적합말[d.fit]}(${d.fit})${글(d.fitWhy, 300) ? `. ${글(d.fitWhy, 300)}` : ''}`);
  return 줄;
}

/**
 * 영상 조립용 화면 자료 md 줄들: `[갈래] 무슨 화면 (출처: 화면 표기 출처명) — 주소`. PC 제작이 이 주소로 받아 출처를 붙여 넣는다.
 * 파일은 서버가 받지 않는다. 자료가 없으면 줄이 없다.
 */
export function 화면자료md(list) {
  const 쓸것 = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.url === 'string' && m.url && typeof m.label === 'string' && m.label.trim());
  if (!쓸것.length) return [];
  return ['- 화면 자료(mediaRefs):', ...쓸것.map((m) => `  - [${m.type}] ${글(m.label, 200)} (출처: ${글(m.sourceName, 80) || '확인 필요'}) — ${m.url}`)];
}

export const 라디오꼴 = 'synk-collect-radio/v1';
const 빈토론 = () => ({ motion: null, keyFacts: [], policy: [], sideA: [], sideB: [], fit: null, fitWhy: null });

/**
 * 라디오 소재 원문 하나 → PC 라디오 제작이 읽는 JSON. answer는 카드스키마.json 꼴 그대로다(PC가 같은 스키마로 검사한다).
 * 서버 카드에서 토론 칸이 빈 카드는 null이지만 스키마는 객체만 받으므로 빈 토론 꼴로 싣는다(안건이 null이면 토론 대상이 아니다).
 */
export function 라디오json(raw) {
  const slot = Date.parse(raw.slot);
  const 글또는 = (v) => (typeof v === 'string' ? v : null);
  const 카드 = (c) => ({
    section: c.section, title: c.title, url: 글또는(c.url), officialUrl: 글또는(c.officialUrl), organizer: 글또는(c.organizer),
    round: 글또는(c.round), summary: 글또는(c.summary),
    facts: (Array.isArray(c.facts) ? c.facts : []).map((f) => ({ name: f.name, value: 글또는(f.value), sourceUrl: 글또는(f.sourceUrl), quote: 글또는(f.quote) })),
    deadline: 글또는(c.deadline), eligibility: 글또는(c.eligibility), aiClause: 글또는(c.aiClause), whyUs: 글또는(c.whyUs),
    debate: c.debate && typeof c.debate === 'object' ? { ...빈토론(), ...c.debate } : 빈토론(),
    mediaRefs: (Array.isArray(c.mediaRefs) ? c.mediaRefs : []).map((m) => ({ url: m.url, type: m.type, label: m.label, sourceName: m.sourceName })),
  });
  return {
    schema: 라디오꼴,
    job: raw.job, finder: 찾은이[raw.who] || null, model: 글또는(raw.model),
    slot: 글또는(raw.slot), slotKst: Number.isFinite(slot) ? `${서울날(slot)} ${서울때(slot)}` : null, finishedAt: 글또는(raw.finishedAt),
    answer: { report: 글또는(raw.text) || '', unavailable: [], cards: (raw.cards || []).map(카드) },
  };
}

export const 레이더꼴 = 'synk-collect-radar/v1';

/**
 * 레이더 원문 하나(PULSE 수주 브리프 · 엔진 속보) → PC 레이더 후속 처리가 읽는 JSON. 토론 칸은 null, 화면 자료는 빈 배열로 비운 카드다.
 */
export function 레이더json(raw) {
  const slot = Date.parse(raw.slot);
  const 글또는 = (v) => (typeof v === 'string' ? v : null);
  const 빈칸 = 라디오칸빼기(raw);
  return {
    schema: 레이더꼴,
    job: raw.job,
    section: raw.section || null,
    finder: 찾은이[raw.who] || null,
    model: 글또는(raw.model),
    slot: 글또는(raw.slot),
    slotKst: Number.isFinite(slot) ? `${서울날(slot)} ${서울때(slot)}` : null,
    finishedAt: 글또는(raw.finishedAt),
    answer: {
      report: 글또는(raw.text) || '',
      unavailable: [],
      cards: 빈칸.cards.map((c) => ({
        section: c.section, title: c.title, url: 글또는(c.url), officialUrl: 글또는(c.officialUrl),
        organizer: 글또는(c.organizer), round: 글또는(c.round), summary: 글또는(c.summary),
        facts: (Array.isArray(c.facts) ? c.facts : []).map((f) => ({
          name: f.name, value: 글또는(f.value), sourceUrl: 글또는(f.sourceUrl), quote: 글또는(f.quote),
        })),
        deadline: 글또는(c.deadline), eligibility: 글또는(c.eligibility),
        aiClause: 글또는(c.aiClause), whyUs: 글또는(c.whyUs),
        debate: c.debate, mediaRefs: c.mediaRefs,
      })),
    },
  };
}

/**
 * 같은 이름(끝 확장자 앞에 -2, -3을 붙여 가며)의 파일 묶음에 글들([[끝, 글], …])을 쓴다 → 묶음의 첫 파일 경로.
 * 한 자리는 묶음의 파일마다 없거나 쓸 글과 바이트까지 같을 때만 쓰고, 한 파일이라도 다른 글이 있으면 다음 자리로 간다.
 * 그래서 라디오 md와 카드 JSON은 늘 같은 원문의 짝이다. md는 같고 JSON이 다른 두 원문이 오면 뒤의 원문은 md와 JSON 모두 -2 짝으로 간다(GPT I3).
 * 빠진 파일만 원자쓰기로 채우므로, 쓰다가 멈춰 한쪽만 남은 뒤 같은 원문을 다시 내보내면 남은 짝을 채운다.
 */
export function 짝으로쓰기(dir, 이름, 글들) {
  const 쓸글 = 글들.map(([끝, body]) => [끝, Buffer.isBuffer(body) ? body : Buffer.from(String(body))]);
  for (let n = 1; ; n += 1) {
    const 자리 = 쓸글.map(([끝, 글]) => ({ file: path.join(dir, n === 1 ? 이름 + 끝 : `${이름}-${n}${끝}`), 글 }));
    const 빈것 = [];
    let 다른글 = false;
    for (const x of 자리) {
      let 있던;
      try { 있던 = fs.readFileSync(x.file); } catch (e) {
        if (e.code !== 'ENOENT') throw e;
        빈것.push(x);
        continue;
      }
      if (!있던.equals(x.글)) { 다른글 = true; break; }
    }
    if (다른글) continue;
    for (const x of 빈것) 원자쓰기(x.file, x.글);
    return 자리[0].file;
  }
}

/**
 * 이름(끝 확장자 앞에 -2, -3을 붙여 가며)으로 글을 쓴다 → 쓴(또는 이미 있던) 파일 경로. 같은 이름에 같은 글이 이미 있으면 다시 쓰지 않는다 —
 * 선별이 처리 표를 적기 전에 멈춰 같은 편지를 다시 처리해도 raw/ · exports/에 같은 파일이 -2로 또 생기지 않게(PC 받기가 두 번 가져가지 않게).
 */
export function 같은글로쓰기(dir, 이름, 끝, body) {
  return 짝으로쓰기(dir, 이름, [[끝, body]]);
}

/** 라디오 일이 아닌 원문의 카드에서 토론 칸과 화면 자료를 비운다(카드 검사가 다른 일의 카드에 두는 null과 빈 배열). */
const 라디오칸빼기 = (raw) => ({ ...raw, cards: (Array.isArray(raw.cards) ? raw.cards : []).map((c) => ({ ...c, debate: null, mediaRefs: [] })) });

/**
 * 원문 하나를 그 일의 꼴로 내보낸다 → 쓴 파일 경로(라디오는 md, 없으면 null).
 * 같은 회차의 다른 원문은 뒤에 -2, -3을 붙이고, 같은 원문을 다시 내보내면 그 파일을 그대로 둔다.
 */
export function 내보내기(뿌리, raw, job) {
  if (!job || job.export === 'none' || raw.status === 'failed') return null;
  const slot = Date.parse(raw.slot);
  if (job.export === 'contest-report') {
    const dir = 폴더(path.join(뿌리, 'exports', 'contest'));
    return 같은글로쓰기(dir, `report-${회차표(slot).replace('T', '-')}-server-${찾은이[raw.who]}`, '.json', JSON.stringify(공모보고서(raw), null, 2) + '\n');
  }
  const name = `서버_${job.id}-${서울때(slot).replace(':', '')}`;
  if (job.export === 'radio-md') {
    // md와 같은 이름의 카드 JSON은 한 짝이라 자리를 함께 고른다. PC가 이미 받아 간 JSON을 다른 원문의 것으로 덮지 않는다.
    const dir = 폴더(path.join(뿌리, 'exports', 'radio', 서울날(slot)));
    return 짝으로쓰기(dir, name, [['.md', 보고서md(raw)], ['.json', JSON.stringify(라디오json(raw), null, 2) + '\n']]);
  }
  if (job.export === 'radar-json') {
    // 레이더 md와 카드 JSON도 한 짝이다. 두 파일 모두 토론 칸 · 화면 자료를 비운 원문으로 쓴다.
    const dir = 폴더(path.join(뿌리, 'exports', 'radar', 서울날(slot)));
    return 짝으로쓰기(dir, name, [['.md', 보고서md(라디오칸빼기(raw))], ['.json', JSON.stringify(레이더json(raw), null, 2) + '\n']]);
  }
  // PATH · 콘텐츠 md에는 토론 칸 · 화면 자료를 싣지 않는다. 라디오 일이 아닌 원문 카드에 두 칸이 남아 있어도
  // 수요 · 초보 판단이 읽는 글에 라디오 전용 줄이 섞이지 않게 여기서 비운다(GPT I4).
  const dir = 폴더(path.join(뿌리, 'exports', job.section, 서울날(slot)));
  return 같은글로쓰기(dir, name, '.md', 보고서md(라디오칸빼기(raw)));
}

/** 90일 지난 내보내기를 지운다. */
export function 내보내기정리(뿌리, now, 보관일 = 90) {
  const 기준 = now - 보관일 * 하루;
  const 걷기 = (dir) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { 걷기(p); try { if (!fs.readdirSync(p).length) fs.rmdirSync(p); } catch { /* 남김 */ } }
      else if (e.isFile()) { try { if (fs.statSync(p).mtimeMs < 기준) fs.rmSync(p, { force: true }); } catch { /* 남김 */ } }
    }
  };
  걷기(path.join(뿌리, 'exports'));
}
