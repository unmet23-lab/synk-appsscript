#!/usr/bin/env node
'use strict';
/**
 * 레이더 후속 처리(2026-12-07) — 수집 서버의 PULSE 수주 브리프(pulse-briefs-grok)와 AI 영상 엔진 속보(engine-news-grok)를
 * PC 받기(tools/수집서버/받기.cjs)가 <뿌리>/<YYYY-MM-DD>/서버_<일 id>-<HHmm>.json(synk-collect-radar/v1)으로 둔 뒤 이어서 처리한다.
 *
 *  - 수주 브리프: 방어 필터(AI 금지 · 주소 없음 · 제목 없음 · 마감 지남 · 무급 · 수익분배 · 형식별 최소 예산 미만)를 통과한 새 공고마다
 *    <뿌리>/제안초안/<수집 파일 날짜>/<슬러그>-<키해시6>.md에 공고 요약과 복사용 영문 제안서(tools/lib/펄스제안서틀.js 확정 문구)를 쓴다.
 *    초안은 배타 생성이라 같은 이름의 초안이 이미 있으면 덮지 않고 둔다.
 *  - 엔진 속보: 사실 「엔진 상태」가 「공식 확인」이고 카드의 officialUrl이 있는 것만 <뿌리>/엔진속보_큐.json(최신이 앞, 100건)에 쌓는다.
 *    소문 · 추정 · 상태 없음 · 공식 주소 없음은 세기만 하고 큐와 알림에서 뺀다.
 *  - SHIFT 해외 B2B 리드(shift-b2b-leads-grok, 12-09): 방어 필터(Fiverr · Upwork 마켓플레이스 · AI 금지 · 주소 없음 · 제목 없음 · 무급 ·
 *    수익분배)를 통과한 새 회사마다 <뿌리>/해외리드초안/<수집 파일 날짜>/<슬러그>-<키해시6>.md에 링크 없는 3~4줄 영문 콜드메일 초안
 *    (tools/lib/시프트리드초안틀.js 확정 문구)과 발송 전 주의를 쓰고, <뿌리>/해외리드_큐.json(최신이 앞, 100건)에 쌓는다.
 *    수집 날짜 하나에 새 리드는 10건까지(리드회차상한)이고 넘친 것은 filteredLeads로 센다. 같은 회사(공식 사이트 호스트)는 한 번만 만든다.
 *    메일은 보내지 않는다: 발송은 영업 전용 도메인이 정해진 뒤 사람이 확인하고, 보내기 전에 tools/영업자동화/lib/해외콜드메일가드.mjs를 통과해야 한다.
 *  - 상태: <뿌리>/처리상태.json(잠금 <뿌리>/처리상태.lock). 본 키 · 처리한 파일(상대 경로 + sha256)을 500개까지 남겨 두 번 만들지 않는다.
 *    알림은 따로 센다(12-07 교차 검수 GA1): 새 항목은 pendingBriefs · pendingEngineNews · pendingLeads(각 200건)에 남고, 아침 점검이 텔레그램 본문에
 *    실어 보낸 뒤 알림완료표시()를 불러야 notified*Keys로 옮겨진다. 보내지 못했거나 본문에서 잘린 항목은 다음 점검에 다시 실린다.
 *  - 상태 · 큐 파일을 읽다 EBUSY · EACCES 같은 입출력 오류가 나면 빈 값으로 덮지 않고 그대로 던진다(내용이 깨진 파일만 옮겨 두고 새로 시작).
 *  - 초안 · 알림 · 큐에 싣는 글은 이메일 · 전화번호를 [가림]으로 바꾼다(펄스제안서틀.가린줄).
 *  - 마른실행은 잠금 · 상태 · 초안 · 큐 어느 것도 쓰지 않고 만들 것만 돌려준다.
 *
 * AI 호출 · 네트워크 호출 없음. 아침 점검(tools/아침점검.js)이 09:00에 부르고, 알릴 항목이 있을 때만 알림 한 줄씩을 싣는다.
 *
 *   node tools/레이더후속처리.js [--뿌리 <폴더>] [--마른실행] [--json]
 *
 * 시험: node --test tests/수집서버_레이더.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { acquireLock, atomicJson } = require('./lib/backup-primitives.cjs');
const { 공용작업본 } = require('./lib/공용작업본.js');
const 펄스 = require('./lib/펄스제안서틀.js');
const { 영상의뢰 } = require('./lib/영상의뢰구분.cjs');
const 시프트 = require('./lib/시프트리드초안틀.js');

const 저장소 = path.resolve(__dirname, '..');
const 레이더꼴 = 'synk-collect-radar/v1';
const 상태꼴 = 'synk-radar-followup/v1';
const 보관상한 = 500;
const 알림보관상한 = 200;
const 큐상한 = 100;
const 하루 = 24 * 3600e3;
const 대상파일식 = /^서버_(pulse-briefs-grok|engine-news-grok|shift-b2b-leads-grok)-.+\.json$/;
const 날짜식 = /^\d{4}-\d{2}-\d{2}$/;

const 기본뿌리 = () => process.env.SYNK_RADAR_ROOT || path.join(공용작업본(저장소), '.tmp', '레이더');
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
/** 한국 날짜(YYYY-MM-DD). */
const 서울날 = (t) => new Date(new Date(t).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const 한줄 = 펄스.한줄;
/** 개인정보 꼴(이메일 · 전화번호)을 [가림]으로 바꾼 한 줄 — 제안서 틀과 같은 함수를 쓴다. */
const 가린줄 = 펄스.가린줄;

const 사실 = (card, 이름) => (Array.isArray(card?.facts) ? card.facts : []).find((f) => f && f.name === 이름) || null;
const 사실값 = (card, 이름) => (typeof 사실(card, 이름)?.value === 'string' ? 사실(card, 이름).value : '');

/** http(s) 주소면 그 주소(한 줄), 아니면 ''. */
function 웹주소(v) {
  if (typeof v !== 'string' || !v.trim()) return '';
  try {
    const u = new URL(v.trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname ? u.href : '';
  } catch { return ''; }
}

/** 같은 공고를 같은 키로 보게 주소를 고른다: 호스트 소문자 · www 뺌 · 조각(#) · utm 꼬리 · 끝 빗금을 뺀다. */
function 주소정규화(v) {
  const href = 웹주소(v);
  if (!href) return '';
  const u = new URL(href);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(?:utm_|ref$|ref_src$|s$|t$|fbclid$|gclid$|usp$)/i.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  const 호스트 = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^(?:mobile\.|m\.)/, '').replace(/^twitter\.com$/, 'x.com');
  const 길 = u.pathname.replace(/\/+$/, '') || '';
  const 묻기 = u.searchParams.toString();
  return `${호스트}${길}${묻기 ? `?${묻기}` : ''}`;
}

/** 마감 글에서 실제 있는 날짜 YYYY-MM-DD를 꺼낸다(「2026-12-07」 · 「2026-12-07T23:59+09:00」). 없으면 ''. */
function 마감날(글) {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(typeof 글 === 'string' ? 글 : '');
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === m[0] ? m[0] : '';
}
/** 카드의 마감 날짜(GA20 · A2): 「마감」 사실의 YYYY-MM-DD가 먼저, 없거나 「확인 못 함」이면 card.deadline의 날짜. 둘 다 없으면 ''. */
const 카드마감날 = (card) => 마감날(사실값(card, '마감')) || 마감날(card?.deadline);
/** 마감이 오늘(한국 날짜)보다 앞인가. 당일 마감은 아직 진행 중이라 지나지 않았다. */
const 마감지남 = (글, 오늘) => { const 날 = 마감날(글); return Boolean(날) && 날 < 오늘; };

/* ── 수주 브리프 ─────────────────────────────────────────── */

// 무급 낱말(GA10): 강한 낱말은 제목 · 요약 · 예산 · 조건 어디에 있든 막는다. 「volunteer」는 예산 · 조건 칸에 있거나,
// 제목 · 요약에 무급 역할 표현(volunteer editor · volunteer basis …)으로 나오고 200달러 이상 유료 예산이 없을 때만 막는다.
// 「Volunteer recruitment commercial ($300)」 같은 유료 공고는 통과한다.
// 「no revenue share」 · 「not rev-share」처럼 부정어 바로 뒤의 수익분배는 무급이 아니다(GA22).
const 강한무급식 = /unpaid|(?<!\b(?:no|not|zero|non)\s+)(?:rev-?share|revenue\s*share)|no\s*budget|deferred\s*pay|무급|수익\s*분배|재능\s*기부/i;
const 보상자원봉사식 = /\bvolunteer\b/i;
// 수식어 0~2개를 허용한다(GA7): 「Volunteer video editor needed」.
const 무급역할식 = /\bvolunteer\s+(?:[a-z0-9-]+\s+){0,2}(?:basis|role|position|project|gig|work|editor|filmmaker|creator|animator|producer)s?\b|\bunpaid\s+volunteer/i;
// 형식별 최소 예산(GA9, 요청문 기준과 같다): 숏폼 200달러 · 롱폼 800달러 · 기업 발주 100달러. 금액이 없으면(협의 · TBD) 통과.
const 최소예산 = Object.freeze({ shortform: 200, longform: 800, enterprise: 100 });

const 시급식 = /^\s*(?:\/\s*(?:hr|hour|h)\b|per\s*(?:hr|hour)|an?\s*hour|\/\s*시간)/i;
// $50 · US$50 · USD 80 · $1.5k · $50-$300 · USD 1,000-1,500 · 50 dollars · 50달러
const 금액식 = /(?:US\$|\$|USD\s*)\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b)?(?:\s*(?:-|–|—|~|to)\s*(?:US\$|\$|USD\s*)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b)?)?|(\d[\d,]*(?:\.\d+)?)\s*(k\s*)?(?:usd|dollars?|달러)(?![a-z])/gi;
const 수 = (글, k) => {
  const n = Number(String(글).replace(/,/g, ''));
  return Number.isFinite(n) ? n * (k ? 1000 : 1) : NaN;
};

/**
 * 예산 글에 적힌 달러 금액의 최대값(범위는 상한). 시간당 금액은 총액이 아니라 세지 않는다. 금액이 없으면 null(협의 · TBD 등).
 * 범위의 k 단위는 그 수에 붙은 것만 곱한다(A4): 「$500 - $1.5k」 → 1500, 「$1-2k」 → 2000.
 */
function 최대달러(예산) {
  if (typeof 예산 !== 'string' || !예산) return null;
  let 최대 = null;
  for (const m of 예산.matchAll(금액식)) {
    const 뒤 = 예산.slice(m.index + m[0].length);
    if (시급식.test(뒤)) continue;
    const 값들 = m[5] !== undefined ? [수(m[5], m[6])] : [수(m[1], m[2]), m[3] !== undefined ? 수(m[3], m[4]) : NaN];
    for (const n of 값들) if (Number.isFinite(n)) 최대 = 최대 === null ? n : Math.max(최대, n);
  }
  return 최대;
}

/** 브리프 카드의 대표 주소: officialUrl이 http(s)면 그것, 아니면 url. 둘 다 아니면 ''. */
const 대표주소 = (card) => 웹주소(card?.officialUrl) || 웹주소(card?.url);

/**
 * 브리프 방어 필터 → { 유효: true } 또는 { 유효: false, 까닭 }.
 * @param {object} card
 * @param {{ 오늘?: string, 지금?: Date|number|string }} 옵션 오늘(YYYY-MM-DD, 기본은 지금의 한국 날짜)보다 마감이 앞이면 EXPIRED(GA8).
 */
function 브리프판정(card, 옵션 = {}) {
  if (!card || typeof card !== 'object') return { 유효: false, 까닭: 'CARD' };
  if (card.aiClause === 'prohibited') return { 유효: false, 까닭: 'AI_PROHIBITED' };
  if (!대표주소(card)) return { 유효: false, 까닭: 'NO_URL' };
  if (!한줄(card.title)) return { 유효: false, 까닭: 'NO_TITLE' };
  const 오늘 = 날짜식.test(옵션?.오늘 || '') ? 옵션.오늘 : 서울날(옵션?.지금 ?? Date.now());
  const 마감 = 카드마감날(card);
  if (마감 && 마감 < 오늘) return { 유효: false, 까닭: 'EXPIRED' };
  const 예산 = 사실값(card, '예산');
  const 조건 = 사실값(card, '조건');
  const 합본 = [card.title, card.summary, 예산, 조건].filter((x) => typeof x === 'string').join('\n');
  if (강한무급식.test(합본)) return { 유효: false, 까닭: 'UNPAID' };
  const 최대 = 최대달러(예산);
  if (보상자원봉사식.test(`${예산}\n${조건}`)) return { 유효: false, 까닭: 'UNPAID' };
  const 제목요약 = [card.title, card.summary].filter((x) => typeof x === 'string').join('\n');
  if (무급역할식.test(제목요약) && !(최대 !== null && 최대 >= 최소예산.shortform)) return { 유효: false, 까닭: 'UNPAID' };
  if (최대 !== null && 최대 < 최소예산[펄스.브리프분류(card)]) return { 유효: false, 까닭: 'LOW_BUDGET' };
  if (영상의뢰(card).vacancy) return { 유효: false, 까닭: 'STAFF_ROLE' };
  return { 유효: true };
}
const 브리프유효 = (card, 옵션 = {}) => 브리프판정(card, 옵션).유효;

/**
 * 브리프 키 목록(GA11): officialUrl · url을 각각 정규화한 키(둘 다 없으면 제목 키). 첫째가 대표 키다.
 * 첫날 url만 있던 공고에 다음 날 officialUrl이 붙어도 url 키가 겹쳐 같은 공고로 잡힌다.
 */
function 브리프키목록(card) {
  const 키들 = [주소정규화(card?.officialUrl), 주소정규화(card?.url)].filter(Boolean).map((주소) => sha256(`url:${주소}`));
  if (!키들.length) 키들.push(sha256(`title:${한줄(card?.title).toLowerCase()}`));
  return [...new Set(키들)];
}
/** 주소 하나의 브리프 키(정규화 주소의 sha256). http(s)가 아니면 ''. */
function 브리프주소키(v) {
  const 주소 = 주소정규화(v);
  return 주소 ? sha256(`url:${주소}`) : '';
}
/** 브리프 대표 키. */
const 브리프키 = (card) => 브리프키목록(card)[0];

/** 파일 이름으로 쓸 슬러그(글자 · 숫자만, 60자). [가림] 표시는 낱말로 남기지 않는다. 비면 기본(브리프는 brief, 리드는 lead). */
function 안전슬러그(title, 기본 = 'brief') {
  const s = [...String(title || '').replace(/\[가림\]/g, ' ').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')].slice(0, 60).join('').replace(/-+$/g, '');
  return s || 기본;
}

const 분류말 = { shortform: '숏폼 · SNS 광고', longform: '롱폼 · 브랜드 필름', enterprise: '기업 발주 · 예산 협의' };

/** 초안 md 본문. */
function 초안md(card, { 분류, 주소, 출처 }) {
  const 줄 = [
    `# PULSE 제안서 초안: ${가린줄(card.title, 160)}`,
    '',
    `- 발주처: ${가린줄(card.organizer, 120) || '확인 못 함'}`,
    `- 분류: ${분류} (${분류말[분류]})`,
    `- 예산: ${가린줄(사실값(card, '예산'), 120) || 'TBD'}`,
    `- 마감: ${가린줄(사실값(card, '마감') || card.deadline, 60) || '확인 못 함'}`,
    `- 원문 링크: ${주소}`,
    `- 요약: ${가린줄(card.summary, 400) || '없음'}`,
  ];
  const 조건 = 가린줄(사실값(card, '조건'), 300);
  if (조건) 줄.push(`- 조건: ${조건}`);
  줄.push(`- 수집: ${출처}`, '', '## 복사용 영문 제안서', '', 펄스.제안서생성(card), '');
  return 줄.join('\n');
}

/* ── SHIFT 해외 B2B 리드 ─────────────────────────────────── */

/** 수집 날짜 하나에 새로 만드는 리드 상한(하루 5~10건 기준의 위 끝). 넘친 것은 filteredLeads로 센다. */
const 리드회차상한 = 10;
/** 프리랜서 마켓플레이스(구매자 스크래핑 금지): 호스트 · 출처 사실에서 막는다(본문의 일반 업무 언급과 타사 URL 경로는 허용). */
const 마켓도메인식 = /(?:^|[^a-z0-9-])(?:fiverr|upwork)\.com(?![a-z0-9-])/i;
const 마켓출처식 = /\bfiverr\b|\bupwork\b/i;
/**
 * 해외 리드 무급 제안 차단식(r1 GA9 · r2 GA4/GA10):
 * - unpaid invoices/bills/taxes 등 금융 미납 업무 설명은 허용하고, 그 밖의 unpaid("The project is unpaid", "unpaid trial")는 차단.
 * - for exposure는 영상 노출 보정("for exposure correction")을 제외하고 보상 조건 문맥만 차단.
 * - revenue share는 보고서/대시보드("revenue share reports")를 제외하고 수익분배 조건 문맥만 차단.
 */
const 리드무급식 = /\bunpaid\b(?!\s+(?:invoices?|bills?|taxes|dues|debt|debts|balances?|claims?|rent|loans?|fees?|orders?)\b)|\b(?:work(?:ing)?\s+for\s+free|equity[\s-]+only|no\s*budget|deferred\s*pay)\b|\b(?:work(?:ing)?|create|edit|make|do|help|collab(?:orate)?|build)\b[^.\n]{0,40}\bfor\s+exposure\b|\bfor\s+exposure(?:\s+only)?(?=\s*[.!?,;\n]|$)|(?<!\b(?:no|not|zero|non)\s+)(?:rev-?share|revenue\s*share)(?!\s+(?:reports?|reporting|analytics|dashboard|dashboards|tracking|tracker|calculator|calculation|calculations|software|platform|tool|tools|model|models|accounting|payout|payouts|billing)\b)|무급|수익\s*분배|재능\s*기부/i;
/** 문의처로 받지 않는 메신저 호스트(전화번호/개인 메신저 창구 차단, GA2). */
const 문의처메신저호스트 = Object.freeze(['wa.me', 'api.whatsapp.com', 'chat.whatsapp.com', 't.me', 'telegram.me']);
/** 공식 사이트(officialUrl)가 이 호스트일 때는 호스트가 아니라 정규화된 전체 URL을 회사 키로 쓴다. */
const 플랫폼호스트 = Object.freeze([
  'x.com', 'twitter.com', 'reddit.com', 'redd.it', 'producthunt.com', 'linkedin.com', 'medium.com', 'substack.com', 'github.com', 'youtube.com',
  'youtu.be', 'facebook.com', 'instagram.com', 'threads.net', 'threads.com', 'tiktok.com', 'news.ycombinator.com', 'indiehackers.com',
  'notion.site', 'notion.so', 'linktr.ee', 'forms.gle', 'docs.google.com', 'forms.office.com', 'tally.so', 'typeform.com', 'airtable.com', 'calendly.com',
  'cal.com', 'carrd.co', 'bit.ly', 't.co', 'tinyurl.com', 'hubspot.com', 'share.hsforms.com', 'mailchi.mp', 'beehiiv.com', 'gumroad.com', 'lemonsqueezy.com',
]);
const 리드사실값 = 시프트.사실값;

/** 문자열에 섞인 http(s) URL을 제거한 텍스트를 반환(타사 URL 경로의 upwork.com 오탐 방지, r2 GA9). */
const 주소빼기 = (s) => String(s || '').replace(/\bhttps?:\/\/\S+/gi, ' ');
const 마켓호스트인가 = (h) => h === 'fiverr.com' || h.endsWith('.fiverr.com') || h === 'upwork.com' || h.endsWith('.upwork.com');

/** 리드 카드가 Fiverr · Upwork 마켓플레이스 출처/주소인가(r1 GA8 · r2 GA9). */
function 마켓플레이스리드인가(card) {
  const 사실들 = Array.isArray(card?.facts) ? card.facts : [];
  const 출처값 = 리드사실값(card, '출처');
  if (출처값 && 마켓출처식.test(출처값)) return true;
  if (typeof card?.organizer === 'string' && /^(?:fiverr|upwork)(?:\.com)?$/i.test(card.organizer.trim())) return true;
  const 주소후보들 = [card?.url, card?.officialUrl, 리드사실값(card, '공식문의처'), ...사실들.map((f) => f?.sourceUrl)];
  for (const v of 주소후보들) {
    if (typeof v !== 'string' || !v.trim()) continue;
    try {
      const h = new URL(v.trim()).hostname.toLowerCase().replace(/\.$/, '');
      if (마켓호스트인가(h)) return true;
      continue; // 유효한 URL이면 호스트만 판정해 타사 경로(/integrations/upwork.com) 오탐 방지
    } catch { /* 유효한 URL이 아니면 아래 텍스트 검사 */ }
    if (마켓도메인식.test(v)) return true;
  }
  const 글후보들 = [card?.title, card?.summary, card?.organizer, ...사실들.map((f) => f?.value)];
  for (const x of 글후보들) {
    if (typeof x !== 'string' || !x) continue;
    // 본문에 삽입된 http(s) URL은 끝 구두점(,.;:!?)을 떼어 호스트만 판정하고, URL 밖 본문에서만 맨 도메인을 검사한다(r3 GA4).
    const urls = x.match(/\bhttps?:\/\/[^\s"'<>)]+/gi) || [];
    for (const rawUrl of urls) {
      const cleanUrl = rawUrl.replace(/[.,;:!?]+$/, '');
      try { if (마켓호스트인가(new URL(cleanUrl).hostname.toLowerCase().replace(/\.$/, ''))) return true; } catch { /* 무시 */ }
    }
    if (마켓도메인식.test(주소빼기(x))) return true;
  }
  return false;
}

const 연락처쿼리키식 = /(?:phone|telephone|mobile|whatsapp|contact_?number|tel(?:_?num|_?no|number)?$|(?:^|_|-)(?:tel|cell|wa|call|sms|fax)(?:$|_|-))/i;
const 일반식별키식 = /(?:^|_|-)(?:id|form|ticket|page|post|item|article|topic|category|locale|lang|ref|usp)(?:$|_|-)/i;
const 전화형태값식 = /^\+?\d[\d\s().-]{6,18}\d$/;

/** 문자열이 실제 전화번호(구분자·국제접두 포함 또는 연락처 키 값)인지 판정(ticket_form_id 숫자 ID 오탐 방지, r2 GA2/GA5). */
function 문의처전화값인가(val, { 연락처키 = false } = {}) {
  const s = String(val ?? '').trim();
  if (!s) return false;
  if (/^tel:/i.test(s)) return true;
  if (연락처키) {
    const digits = s.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }
  // 일반 값/경로 세그먼트: 단순 순수 숫자 ID(예: ticket_form_id=1500001787962)는 제외하고, + 또는 공백·하이픈·괄호 구분자가 있는 전화번호 형태만 차단.
  if (!/[+\s().-]/.test(s)) return false;
  if (!전화형태값식.test(s)) return false;
  if (/^(?:19|20)\d{2}[-./]\d{2}[-./]\d{2}$/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/** 「공식문의처」 사실이 http(s) 공식 웹페이지이고 이메일(인코딩 포함) · 전화번호(폼 인코딩 + 포함) · 메신저 링크가 없으면 그 주소, 아니면 ''(r1 GA2 · r2 GA2/GA5). */
function 리드문의처(card) {
  const 주소 = 웹주소(리드사실값(card, '공식문의처'));
  if (!주소) return '';
  let u;
  try { u = new URL(주소); } catch { return ''; }
  const 호스트 = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  if (문의처메신저호스트.some((h) => 호스트 === h || 호스트.endsWith(`.${h}`))) return '';
  const 원문조각들 = [주소, u.pathname, u.search, u.hash];
  for (const s of [주소, u.pathname, u.search, u.hash]) {
    try { 원문조각들.push(decodeURIComponent(s.replace(/\+/g, ' '))); } catch { /* 깨진 인코딩 무시 */ }
  }
  for (const s of 원문조각들) {
    if (!s) continue;
    if (펄스.이메일식.test(s) || /mailto:|tel:/i.test(s)) return '';
  }
  // 쿼리 파라미터는 URLSearchParams로 '+' 공백까지 완전 복원해 검사(r2 GA5), ticket_form_id 같은 순수 숫자 ID는 허용(r2 GA2).
  for (const [k, v] of u.searchParams.entries()) {
    if (펄스.이메일식.test(v) || /mailto:|tel:/i.test(v)) return '';
    if (일반식별키식.test(k) && !연락처쿼리키식.test(k) && /^\d+$/.test(v.trim())) continue;
    if (문의처전화값인가(v, { 연락처키: 연락처쿼리키식.test(k) })) return '';
  }
  // 경로 세그먼트 검사(경로의 '+'는 공백이 아니므로 그대로 보존 — /contact/+14155550199 차단, /requests/1500001787962 숫자 ID 허용).
  for (const seg of u.pathname.split('/')) {
    if (!seg) continue;
    let dec = seg;
    try { dec = decodeURIComponent(seg); } catch { /* 무시 */ }
    if (펄스.이메일식.test(dec) || 문의처전화값인가(dec)) return '';
  }
  return 주소;
}

/**
 * 리드 방어 필터 → { 유효: true } 또는 { 유효: false, 까닭 }.
 * 까닭: CARD · BLOCKED_MARKETPLACE(Fiverr · Upwork) · AI_PROHIBITED · NO_URL · NO_TITLE · UNPAID(무급 · 수익분배 · 자원봉사 역할).
 * 마켓플레이스는 주소가 틀리거나 제목이 없어도 그 까닭이 먼저 남게 가장 먼저 본다.
 */
function 리드판정(card) {
  if (!card || typeof card !== 'object') return { 유효: false, 까닭: 'CARD' };
  if (마켓플레이스리드인가(card)) return { 유효: false, 까닭: 'BLOCKED_MARKETPLACE' };
  if (card.aiClause === 'prohibited') return { 유효: false, 까닭: 'AI_PROHIBITED' };
  if (!대표주소(card)) return { 유효: false, 까닭: 'NO_URL' };
  if (!한줄(card.title)) return { 유효: false, 까닭: 'NO_TITLE' };
  const 합본 = [card.title, card.summary, 리드사실값(card, '신호')].filter((x) => typeof x === 'string').join('\n');
  if (리드무급식.test(합본) || 무급역할식.test(합본)) return { 유효: false, 까닭: 'UNPAID' };
  return { 유효: true };
}
const 리드유효 = (card) => 리드판정(card).유효;

/**
 * 회사 키(Fable 5.2 설계 권고 · r2 GA7):
 * - 공식 사이트(officialUrl)가 있고 공용 플랫폼 호스트가 아니면 회사 호스트 키.
 * - 공식 사이트가 없어 공식 문의처(리드문의처)만 있는 경우에는 임의 공용 폼 서비스(forms.office.com 등) 충돌을 원천 차단하기 위해
 *   기본으로 정규화된 전체 URL 키를 사용한다.
 */
function 리드회사키(card) {
  const 공식주소 = 주소정규화(card?.officialUrl);
  if (공식주소) {
    const 호스트 = new URL(웹주소(card.officialUrl)).hostname.toLowerCase().replace(/\.$/, '').replace(/^(?:www\.|mobile\.|m\.)/, '');
    if (!플랫폼호스트.some((h) => 호스트 === h || 호스트.endsWith(`.${h}`))) return sha256(`lead:host:${호스트}`);
    return sha256(`lead:url:${공식주소}`);
  }
  const 문의주소 = 주소정규화(리드문의처(card));
  return 문의주소 ? sha256(`lead:url:${문의주소}`) : '';
}
/** 주소 하나의 리드 키(정규화 주소). http(s)가 아니면 ''. */
function 리드주소키(v) {
  const 주소 = 주소정규화(v);
  return 주소 ? sha256(`lead:url:${주소}`) : '';
}
/** 리드 키 목록: 회사 키와 찾은 글(url) 키(둘 다 없으면 제목 키). 첫째가 대표 키다. */
function 리드키목록(card) {
  const 키들 = [리드회사키(card), 리드주소키(card?.url)].filter(Boolean);
  if (!키들.length) 키들.push(sha256(`lead:title:${한줄(card?.title).toLowerCase()}`));
  return [...new Set(키들)];
}
const 리드키 = (card) => 리드키목록(card)[0];

const 리드분류말 = { workflow: 'AI 업무 자동화', shortform: '숏폼 제작', launch: '런칭 데모' };
/** 회사 이름(가린 한 줄). 이메일 · 전화번호 꼴이면 ''. */
const 리드회사 = (card) => {
  const 이름 = 한줄(card?.organizer, 120);
  return 이름 && !펄스.이메일식.test(이름) && !펄스.전화번호인가(이름) ? 가린줄(이름, 120) : '';
};

/** 해외 리드 초안 md 본문(발송 전 주의 + 링크 없는 복사용 영문 콜드메일). */
function 리드초안md(card, { 초안, 주소, 출처 }) {
  const 공식 = 웹주소(card?.officialUrl);
  const 문의처 = 리드문의처(card);
  return [
    `# SHIFT 해외 리드 초안: ${가린줄(card.title, 160)}`,
    '',
    `- 회사: ${리드회사(card) || '확인 못 함'}`,
    `- 출처: ${가린줄(리드사실값(card, '출처'), 40) || '확인 못 함'}`,
    `- 니즈: ${가린줄(리드사실값(card, '니즈'), 40) || '확인 못 함'} (틀: ${초안.kind}, ${리드분류말[초안.kind]})`,
    `- 신호: ${가린줄(리드사실값(card, '신호'), 300) || '없음'}`,
    `- 원문 링크: ${주소}`,
    `- 공식 웹사이트: ${공식 || '확인 못 함'}`,
    `- 공식 문의처: ${문의처 || '확인 못 함'}`,
    `- 요약: ${가린줄(card.summary, 400) || '없음'}`,
    `- 수집: ${출처}`,
    '',
    '## 보내기 전에 꼭 지킬 것',
    '',
    '- 지금은 초안만 만들고 메일은 보내지 않습니다. 영업 전용 도메인과 메일함이 정해진 뒤, 사람이 원문과 공식 문의처를 직접 확인하고 한 통씩 보냅니다.',
    '- 하루에 보내는 양은 15통에서 30통 사이로 정하고, 30통을 넘기지 않습니다.',
    '- 첫 메일에는 링크를 넣지 않습니다. 소개 자료나 영상은 답장이 온 뒤에 보냅니다.',
    '- synk.im 주소나 gmail, naver 같은 무료 메일로는 보내지 않습니다.',
    '- 받는 곳은 위 공식 문의처나 공식 웹사이트에 공개된 창구만 씁니다. 개인 이름이나 개인 메일 주소를 찾아 쓰지 않습니다.',
    '- 보내기 직전에 tools/영업자동화/lib/해외콜드메일가드.mjs의 해외콜드메일검사를 통과해야 합니다.',
    '',
    '## 복사용 영문 콜드메일(링크 없음)',
    '',
    초안.text,
    '',
  ].join('\n');
}

/* ── 엔진 속보 ───────────────────────────────────────────── */

/** 공식 출처로 치지 않는 커뮤니티 · 포럼 호스트(서브도메인 포함, GA5). */
const 커뮤니티호스트 = Object.freeze(['reddit.com', 'redd.it', 'dcinside.com', 'news.ycombinator.com', 'medium.com', 'quora.com', '4chan.org']);

/**
 * 「엔진 상태」가 「공식 확인」이고 카드의 officialUrl이 http(s)면 그 주소, 아니면 null(GA5).
 * 사실의 sourceUrl로 대신하지 않는다: 공식 주소가 없는 「공식 확인」은 소문과 같이 센다.
 * officialUrl이 커뮤니티 · 포럼(reddit · dcinside · Hacker News · medium · quora · 4chan)이면 공식으로 보지 않는다(2차 재검수).
 */
function 엔진공식확인(card) {
  const f = 사실(card, '엔진 상태');
  if (!f || typeof f.value !== 'string' || f.value.normalize('NFKC').replace(/\s+/g, '') !== '공식확인') return null;
  const 공식 = 웹주소(card?.officialUrl);
  if (!공식) return null;
  const 호스트 = new URL(공식).hostname.toLowerCase().replace(/\.$/, '');
  if (커뮤니티호스트.some((h) => 호스트 === h || 호스트.endsWith(`.${h}`))) return null;
  return 공식;
}

/** 내용이 바뀌어도 주소가 그대로인 고정 안내 페이지인가: 경로 없음 · 「/」 · /terms · /pricing · /privacy · /legal · /policy · /plans · /faq로 끝남. */
function 고정페이지인가(공식) {
  const href = 웹주소(공식);
  if (!href) return false;
  const 길 = new URL(href).pathname.replace(/\/+$/, '').toLowerCase();
  return !길 || /\/(?:terms|pricing|privacy|legal|policy|plans|faq)$/.test(길);
}

/**
 * 엔진 속보 키(GA6 · GA17 · GA18).
 *  - 고정 안내 페이지(/terms · /pricing …): 공식 주소 정규화 + 「변경 내용」(없으면 「단가·약관」, 그것도 없으면 제목)의 sha256.
 *    같은 /terms 주소라도 바뀐 내용이 다르면 다른 소식이다.
 *  - 개별 발표 글(/blog/… · /news/… · /releases/… · /status/… 등): 공식 주소 정규화만의 sha256. 다음 날 요약 문구가 바뀌어 다시 와도 같은 소식이다.
 */
function 엔진키(card, 공식) {
  if (!고정페이지인가(공식)) return sha256(`engine:${주소정규화(공식)}`);
  const 구분글 = (가린줄(사실값(card, '변경 내용'), 160) || 가린줄(사실값(card, '단가·약관'), 160) || 가린줄(card?.title, 160)).toLowerCase();
  return sha256(`engine:${주소정규화(공식)}|${구분글}`);
}

/* ── 상태 · 쓰기 ─────────────────────────────────────────── */

/**
 * JSON 파일 읽기(GA2). 없으면(ENOENT) undefined. 내용이 깨졌으면(SyntaxError) 마른실행이 아닐 때 <파일>.깨짐-<시각>으로 옮겨 두고 undefined.
 * 깨진 파일을 옮기지 못하면(EBUSY · EACCES …) 그 오류를 던져 원본을 덮어쓰지 않는다.
 * 그 밖의 입출력 오류(EBUSY · EACCES · EIO · EMFILE · EISDIR …)는 그대로 던져, 읽지 못한 큐 · 상태를 빈 값으로 덮어쓰지 않는다.
 */
function JSON읽기(file, { dryRun = false, 지금 = new Date() } = {}) {
  let 본;
  try { 본 = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return undefined;
    throw e;
  }
  try { return JSON.parse(본); } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    if (!dryRun) {
      const 표 = new Date(지금).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      // 옮기지 못하면(EBUSY 등) 그대로 던진다: 깨진 원본을 빈 값으로 덮지 않는다(GA2).
      fs.renameSync(file, `${file}.깨짐-${표}`);
    }
    return undefined;
  }
}

const 글들 = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
const 키항목들 = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object' && typeof x.key === 'string') : []);

function 상태읽기(file, 읽기옵션 = {}) {
  // 리드 칸(seenLeadKeys · seenUrlOnlyLeadKeys · notifiedLeadKeys · pendingLeads, 12-09)이 없는 옛 상태 파일은 빈 배열로 읽는다.
  const 빈 = {
    schema: 상태꼴, updatedAt: null, seenBriefKeys: [], seenUrlOnlyBriefKeys: [], seenEngineKeys: [], notifiedBriefKeys: [], notifiedEngineKeys: [],
    pendingBriefs: [], pendingEngineNews: [], processedFiles: [],
    seenLeadKeys: [], seenUrlOnlyLeadKeys: [], notifiedLeadKeys: [], pendingLeads: [],
  };
  const v = JSON읽기(file, 읽기옵션);
  if (!v || typeof v !== 'object') return 빈;
  return {
    schema: 상태꼴,
    updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null,
    seenBriefKeys: 글들(v.seenBriefKeys),
    seenUrlOnlyBriefKeys: 글들(v.seenUrlOnlyBriefKeys),
    seenEngineKeys: 글들(v.seenEngineKeys),
    notifiedBriefKeys: 글들(v.notifiedBriefKeys),
    notifiedEngineKeys: 글들(v.notifiedEngineKeys),
    pendingBriefs: 키항목들(v.pendingBriefs),
    pendingEngineNews: 키항목들(v.pendingEngineNews),
    processedFiles: (Array.isArray(v.processedFiles) ? v.processedFiles : []).filter((x) => x && typeof x.file === 'string' && typeof x.sha256 === 'string'),
    seenLeadKeys: 글들(v.seenLeadKeys),
    seenUrlOnlyLeadKeys: 글들(v.seenUrlOnlyLeadKeys),
    notifiedLeadKeys: 글들(v.notifiedLeadKeys),
    pendingLeads: 키항목들(v.pendingLeads),
  };
}

function 큐읽기(file, 읽기옵션 = {}) {
  const v = JSON읽기(file, 읽기옵션);
  if (v && Array.isArray(v.items)) return v.items.filter((x) => x && typeof x === 'object');
  return [];
}

/** 상태 저장(목록마다 상한을 지킨다). */
function 상태쓰기(file, 상태, 지금) {
  atomicJson(file, {
    schema: 상태꼴,
    updatedAt: new Date(지금).toISOString(),
    seenBriefKeys: [...상태.seenBriefKeys].slice(-보관상한),
    seenUrlOnlyBriefKeys: [...(상태.seenUrlOnlyBriefKeys || [])].slice(-보관상한),
    seenEngineKeys: [...상태.seenEngineKeys].slice(-보관상한),
    notifiedBriefKeys: [...상태.notifiedBriefKeys].slice(-보관상한),
    notifiedEngineKeys: [...상태.notifiedEngineKeys].slice(-보관상한),
    pendingBriefs: [...상태.pendingBriefs].slice(-알림보관상한),
    pendingEngineNews: [...상태.pendingEngineNews].slice(-알림보관상한),
    processedFiles: [...상태.processedFiles].slice(-보관상한),
    seenLeadKeys: [...(상태.seenLeadKeys || [])].slice(-보관상한),
    seenUrlOnlyLeadKeys: [...(상태.seenUrlOnlyLeadKeys || [])].slice(-보관상한),
    notifiedLeadKeys: [...(상태.notifiedLeadKeys || [])].slice(-보관상한),
    pendingLeads: [...(상태.pendingLeads || [])].slice(-알림보관상한),
  });
}

/** 하드링크를 못 쓰는 파일 시스템의 오류 코드(이때만 wx 쓰기로 대신한다). */
const 링크못씀 = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EINVAL']);

/**
 * 글 파일 배타 생성(GA3): 임시 파일에 다 쓴 뒤 하드링크로 자리에 놓는다. 이미 있으면(EEXIST) 기존 파일을 그대로 두고 false.
 * 하드링크를 못 쓰는 곳에서만 writeFileSync(flag 'wx')로 대신한다. 새로 만들었으면 true.
 */
function 배타글쓰기(file, body, { link = fs.linkSync, write = fs.writeFileSync } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) return false;
  const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(temp, body, { flag: 'wx' });
  try {
    link(temp, file);
    return true;
  } catch (e) {
    if (e && e.code === 'EEXIST') return false;
    if (!e || !링크못씀.has(e.code)) throw e;
    try {
      write(file, body, { flag: 'wx' });
      return true;
    } catch (e2) {
      if (e2 && e2.code === 'EEXIST') return false;
      // 쓰다 멈춘(ENOSPC 등) 반쪽 초안을 남기지 않는다: 다음 회차가 같은 이름으로 다시 만든다(GA8).
      try { fs.rmSync(file, { force: true }); } catch { /* 남김 */ }
      throw e2;
    }
  } finally {
    try { fs.rmSync(temp, { force: true }); } catch { /* 남김 */ }
  }
}

/** 알림 대기 목록 합치기: 같은 키는 새 것으로 바꿔 끝에 두고, 알린 키와 마감 지난 브리프, `묵은때`보다 먼저 들어온 것(속보)을 빼서 최근 200건만 남긴다. */
function 대기합치기(전, 새것, { 알린키, 오늘, 브리프 = false, 묵은때 = 0 }) {
  const 새키 = new Set(새것.map((x) => x.key));
  return [...전.filter((x) => !새키.has(x.key)), ...새것]
    .filter((x) => !알린키.has(x.key))
    .filter((x) => !(브리프 && 마감지남(x.deadline, 오늘)))
    .filter((x) => !(Date.parse(x.queuedAt) < 묵은때))
    .slice(-알림보관상한);
}

/** 최근 최근일수 날(오늘 포함) 폴더의 대상 파일들 → [{ 날짜, 이름, rel, file }] (오래된 날짜부터, 이름 오름차순). */
function 대상파일들(뿌리, 지금, 최근일수) {
  const 오늘 = 서울날(지금);
  const 시작 = 서울날(new Date(지금).getTime() - (Math.max(1, 최근일수) - 1) * 하루);
  let 날들 = [];
  try { 날들 = fs.readdirSync(뿌리, { withFileTypes: true }).filter((e) => e.isDirectory() && 날짜식.test(e.name)).map((e) => e.name); } catch { return []; }
  const out = [];
  for (const 날짜 of 날들.filter((d) => d >= 시작 && d <= 오늘).sort()) {
    let 이름들 = [];
    try { 이름들 = fs.readdirSync(path.join(뿌리, 날짜), { withFileTypes: true }).filter((e) => e.isFile() && 대상파일식.test(e.name)).map((e) => e.name); } catch { continue; }
    for (const 이름 of 이름들.sort()) out.push({ 날짜, 이름, 일: 대상파일식.exec(이름)[1], rel: `${날짜}/${이름}`, file: path.join(뿌리, 날짜, 이름) });
  }
  return out;
}

/**
 * 레이더 후속 처리 한 회차.
 * @param {{ 뿌리?: string, dryRun?: boolean, 지금?: Date|number|string, 최근일수?: number }} 옵션
 * @returns {{ root, dryRun, processedFiles, badFiles, newBriefs, newEngineNews, newLeads, pendingBriefs, pendingEngineNews, pendingLeads,
 *   ignoredRumors, filteredBriefs, filteredLeads, skippedDuplicates, locked? }}
 *   pending*는 아직 알림을 마치지 않은 항목 전체(이번 새 항목 포함, 각 200건)다. 리드 중복도 skippedDuplicates로 센다.
 */
function 실행(옵션 = {}) {
  const 뿌리 = path.resolve(옵션.뿌리 || 기본뿌리());
  const dryRun = Boolean(옵션.dryRun);
  const 지금 = 옵션.지금 ? new Date(옵션.지금) : new Date();
  const 최근일수 = Number.isInteger(옵션.최근일수) && 옵션.최근일수 > 0 ? 옵션.최근일수 : 7;
  const 결과 = {
    root: 뿌리, dryRun, processedFiles: [], badFiles: [], newBriefs: [], newEngineNews: [], newLeads: [], pendingBriefs: [], pendingEngineNews: [], pendingLeads: [],
    ignoredRumors: 0, filteredBriefs: 0, filteredLeads: 0, skippedDuplicates: 0,
  };
  if (!fs.existsSync(뿌리)) return 결과;

  const 상태파일 = path.join(뿌리, '처리상태.json');
  const 큐파일 = path.join(뿌리, '엔진속보_큐.json');
  const 리드큐파일 = path.join(뿌리, '해외리드_큐.json');
  let 풀기 = null;
  if (!dryRun) {
    풀기 = acquireLock(path.join(뿌리, '처리상태.lock'));
    if (!풀기) return { ...결과, locked: true };
  }
  try {
    // 상태와 큐를 먼저 읽는다: 입출력 오류면 초안 · 큐 · 상태 어느 것도 쓰기 전에 멈춘다(GA2).
    const 읽기옵션 = { dryRun, 지금 };
    const 상태 = 상태읽기(상태파일, 읽기옵션);
    const 전큐 = 큐읽기(큐파일, 읽기옵션);
    const 전리드큐 = 큐읽기(리드큐파일, 읽기옵션);
    const 본브리프 = new Set(상태.seenBriefKeys);
    const 본url전용 = new Set(상태.seenUrlOnlyBriefKeys);
    const 본엔진 = new Set(상태.seenEngineKeys);
    const 본리드 = new Set(상태.seenLeadKeys);
    const 본url전용리드 = new Set(상태.seenUrlOnlyLeadKeys);
    const 처리함 = new Set(상태.processedFiles.map((x) => `${x.file}\n${x.sha256}`));
    const 새처리 = [];
    const 오늘 = 서울날(지금);
    const 새속보 = [];
    // 리드 상한은 수집 날짜마다 센다: 큐에 이미 있는 그 날의 리드도 넣어 같은 날 파일이 둘이어도 10건을 넘지 않는다.
    // GA1 복구: 직전 실행에서 리드 큐를 쓴 뒤 처리상태 쓰기가 실패(EBUSY 등)해 상태에 누락된 큐 항목은
    // 본리드 키와 알림 대기(pendingLeads)로 복원해 재실행 시 중복 키 · 알림 대기가 0건으로 유실되지 않게 한다.
    const 날리드수 = new Map();
    const 알린리드초기 = new Set(상태.notifiedLeadKeys);
    const 대기리드초기키 = new Set((상태.pendingLeads || []).map((x) => x?.key).filter(Boolean));
    const 복구리드 = [];
    for (const x of 전리드큐) {
      if (typeof x?.date === 'string') 날리드수.set(x.date, (날리드수.get(x.date) || 0) + 1);
      if (!x?.key) continue;
      if (!본리드.has(x.key)) {
        본리드.add(x.key);
        const uKey = 리드주소키(x.url);
        if (uKey) {
          본리드.add(uKey);
          if (!x.officialUrl && !x.contactUrl) 본url전용리드.add(uKey);
        }
        if (!알린리드초기.has(x.key) && !대기리드초기키.has(x.key)) 복구리드.push(x);
      }
    }

    for (const 곳 of 대상파일들(뿌리, 지금, 최근일수)) {
      let buf;
      try { buf = fs.readFileSync(곳.file); } catch (e) { 결과.badFiles.push({ file: 곳.rel, reason: e.code || 'READ_FAILED' }); continue; }
      const 해시 = sha256(buf);
      if (처리함.has(`${곳.rel}\n${해시}`)) continue;
      let v = null;
      try { v = JSON.parse(buf.toString('utf8')); } catch { /* 아래에서 BAD_JSON */ }
      if (!v || typeof v !== 'object' || v.schema !== 레이더꼴 || !Array.isArray(v.answer?.cards)) {
        결과.badFiles.push({ file: 곳.rel, reason: 'BAD_JSON' });
        continue;
      }
      const 출처 = `${v.job || 곳.일} ${v.slotKst || 곳.날짜}`;
      for (const card of v.answer.cards) {
        if (곳.일 === 'pulse-briefs-grok') {
          if (!브리프유효(card, { 오늘 })) { 결과.filteredBriefs += 1; continue; }
          // 중복 판정(GA4 · GA11): 같은 Reddit 모음 글(url)에서 나온 서로 다른 공식 공고(officialUrl)는 따로 만든다.
          // 지난 회차에 url만 있던 공고(본url전용)에 이번에 officialUrl이 붙어 오면 같은 공고로 본다.
          const officialKey = 브리프주소키(card?.officialUrl);
          const urlKey = 브리프주소키(card?.url);
          const 키 = 브리프키(card);
          let 중복;
          if (officialKey) {
            중복 = 본브리프.has(officialKey) || Boolean(urlKey && 본url전용.has(urlKey));
            본브리프.add(officialKey);
            if (urlKey && 본url전용.has(urlKey)) 본url전용.delete(urlKey);
          } else {
            중복 = 본브리프.has(키) || 본url전용.has(키);
            본브리프.add(키);
            if (urlKey) 본url전용.add(urlKey);
          }
          if (중복) { 결과.skippedDuplicates += 1; continue; }
          const 분류 = 펄스.브리프분류(card);
          const 주소 = 대표주소(card);
          const 제목 = 가린줄(card.title, 160);
          // 초안 폴더는 수집 파일의 날짜(GA3): 다음 날 다시 처리해도 같은 경로를 가리켜 배타 생성이 두 벌을 만들지 않는다.
          const draft = path.join(뿌리, '제안초안', 곳.날짜, `${안전슬러그(제목)}-${키.slice(0, 6)}.md`);
          if (!dryRun) 배타글쓰기(draft, 초안md(card, { 분류, 주소, 출처 }));
          결과.newBriefs.push({
            key: 키, title: 제목, organizer: 가린줄(card.organizer, 120) || null, kind: 분류,
            budget: 가린줄(사실값(card, '예산'), 120) || 'TBD', deadline: 카드마감날(card) || 가린줄(사실값(card, '마감') || card.deadline, 60) || null,
            url: 주소, draft, source: 곳.rel,
          });
        } else if (곳.일 === 'shift-b2b-leads-grok') {
          if (!리드유효(card)) { 결과.filteredLeads += 1; continue; }
          // 중복 판정은 브리프와 같은 틀이다: 회사 키(공식 사이트 호스트)가 있으면 그것으로, 없으면 찾은 글 주소로 본다.
          // 회사 키가 있는 리드는 찾은 글 키도 본 키에 남겨, 다음에 같은 글이 공식 주소 없이 다시 와도 두 번 만들지 않는다.
          const companyKey = 리드회사키(card);
          const urlKey = 리드주소키(card?.url);
          const 키 = 리드키(card);
          // GA6: 첫날 companyKey+urlKey가 본리드에 남고 다음 날 같은 게시물에 다른 서브도메인 문의처가 붙어 와도 urlKey로 중복을 잡는다.
          const 중복 = companyKey
            ? 본리드.has(companyKey) || Boolean(urlKey && (본리드.has(urlKey) || 본url전용리드.has(urlKey)))
            : 본리드.has(키) || 본url전용리드.has(키);
          const 키남기기 = () => {
            if (companyKey) {
              본리드.add(companyKey);
              if (urlKey) { 본리드.add(urlKey); 본url전용리드.delete(urlKey); }
            } else {
              본리드.add(키);
              if (urlKey) 본url전용리드.add(urlKey);
            }
          };
          if (중복) { 키남기기(); 결과.skippedDuplicates += 1; continue; }
          // 하루 상한: 넘친 리드는 본 키에 남기지 않아 다음 날 다시 올 수 있다.
          if ((날리드수.get(곳.날짜) || 0) >= 리드회차상한) { 결과.filteredLeads += 1; continue; }
          const 초안 = 시프트.리드초안만들기(card);
          if (초안.hasLink) { 결과.filteredLeads += 1; continue; } // 확정 틀이라 생기지 않지만, 링크가 든 첫 메일은 만들지 않는다.
          키남기기();
          날리드수.set(곳.날짜, (날리드수.get(곳.날짜) || 0) + 1);
          // GA4: 초안의 원문 링크는 수요가 드러난 게시물 원문(card.url)을 우선해 공식 웹사이트와 구분한다.
          const 원문주소 = 웹주소(card.url) || 대표주소(card);
          const 제목 = 가린줄(card.title, 160);
          const draft = path.join(뿌리, '해외리드초안', 곳.날짜, `${안전슬러그(제목, 'lead')}-${키.slice(0, 6)}.md`);
          if (!dryRun) 배타글쓰기(draft, 리드초안md(card, { 초안, 주소: 원문주소, 출처 }));
          결과.newLeads.push({
            key: 키, title: 제목, organizer: 리드회사(card) || null, kind: 초안.kind,
            need: 가린줄(리드사실값(card, '니즈'), 40) || null, channel: 가린줄(리드사실값(card, '출처'), 40) || null,
            signal: 가린줄(리드사실값(card, '신호'), 300) || null,
            url: 원문주소, officialUrl: 웹주소(card.officialUrl) || null, contactUrl: 리드문의처(card) || null,
            subject: 초안.subject, draft, date: 곳.날짜, source: 곳.rel,
            slotKst: typeof v.slotKst === 'string' ? v.slotKst : null, queuedAt: 지금.toISOString(),
          });
        } else {
          const 공식 = 엔진공식확인(card);
          if (!공식 || !한줄(card?.title)) { 결과.ignoredRumors += 1; continue; }
          const 키 = 엔진키(card, 공식);
          if (본엔진.has(키)) { 결과.skippedDuplicates += 1; continue; }
          본엔진.add(키);
          const item = {
            key: 키, title: 가린줄(card.title, 160), organizer: 가린줄(card.organizer, 120) || null, officialUrl: 공식,
            url: 웹주소(card.url) || 공식, summary: 가린줄(card.summary, 400) || null,
            change: 가린줄(사실값(card, '변경 내용'), 300) || null, pricing: 가린줄(사실값(card, '단가·약관'), 300) || null,
            caution: 가린줄(사실값(card, '한계·주의'), 300) || null, departments: 한줄(사실값(card, '대상 부서'), 60) || null,
            slotKst: typeof v.slotKst === 'string' ? v.slotKst : null, source: 곳.rel, queuedAt: 지금.toISOString(),
          };
          결과.newEngineNews.push(item);
          새속보.push(item);
        }
      }
      결과.processedFiles.push(곳.rel);
      새처리.push({ file: 곳.rel, sha256: 해시 });
    }

    // 알림 대기(GA1): 알림을 마치지 않은 항목은 다음 점검에 다시 싣는다. 마감이 지난 브리프와 사흘 동안 자리를 못 얻은 속보는 대기에서 정리한다.
    const 알린브리프 = new Set(상태.notifiedBriefKeys);
    const 알린엔진 = new Set(상태.notifiedEngineKeys);
    결과.pendingBriefs = 대기합치기(상태.pendingBriefs, 결과.newBriefs, { 알린키: 알린브리프, 오늘, 브리프: true });
    결과.pendingEngineNews = 대기합치기(상태.pendingEngineNews, 결과.newEngineNews, { 알린키: 알린엔진, 오늘, 묵은때: 지금.getTime() - 3 * 하루 });
    결과.pendingLeads = 대기합치기(상태.pendingLeads, [...복구리드.reverse(), ...결과.newLeads], { 알린키: 알린리드초기, 오늘 });
    const 대기바뀜 = JSON.stringify(결과.pendingBriefs) !== JSON.stringify(상태.pendingBriefs)
      || JSON.stringify(결과.pendingEngineNews) !== JSON.stringify(상태.pendingEngineNews)
      || JSON.stringify(결과.pendingLeads) !== JSON.stringify(상태.pendingLeads);

    const url전용바뀜 = JSON.stringify([...본url전용]) !== JSON.stringify(상태.seenUrlOnlyBriefKeys)
      || JSON.stringify([...본url전용리드]) !== JSON.stringify(상태.seenUrlOnlyLeadKeys)
      || 본리드.size !== new Set(상태.seenLeadKeys).size;
    if (!dryRun) {
      if (새속보.length) {
        const 새키 = new Set(새속보.map((x) => x.key));
        const items = [...새속보].reverse().concat(전큐.filter((x) => !새키.has(x.key))).slice(0, 큐상한);
        atomicJson(큐파일, { version: 1, updatedAt: 지금.toISOString(), items });
      }
      if (결과.newLeads.length) {
        const 새키 = new Set(결과.newLeads.map((x) => x.key));
        const items = [...결과.newLeads].reverse().concat(전리드큐.filter((x) => !새키.has(x.key))).slice(0, 큐상한);
        atomicJson(리드큐파일, { version: 1, updatedAt: 지금.toISOString(), items });
      }
      if (새처리.length || 결과.newBriefs.length || 결과.newEngineNews.length || 결과.newLeads.length || 복구리드.length || 대기바뀜 || url전용바뀜) {
        상태쓰기(상태파일, {
          seenBriefKeys: [...본브리프],
          seenUrlOnlyBriefKeys: [...본url전용],
          seenEngineKeys: [...본엔진],
          notifiedBriefKeys: 상태.notifiedBriefKeys,
          notifiedEngineKeys: 상태.notifiedEngineKeys,
          pendingBriefs: 결과.pendingBriefs,
          pendingEngineNews: 결과.pendingEngineNews,
          processedFiles: [...상태.processedFiles.filter((x) => !새처리.some((y) => y.file === x.file && y.sha256 === x.sha256)), ...새처리],
          seenLeadKeys: [...본리드],
          seenUrlOnlyLeadKeys: [...본url전용리드],
          notifiedLeadKeys: 상태.notifiedLeadKeys,
          pendingLeads: 결과.pendingLeads,
        }, 지금);
      }
    }
    return 결과;
  } finally {
    if (풀기) 풀기();
  }
}

/**
 * 알림 완료 표시(GA1): 아침 점검이 텔레그램 본문에 실어 보낸 항목의 키를 notified*Keys로 옮기고 pending*에서 뺀다.
 * 잠금을 잡지 못하면 { locked: true }만 돌려준다(그 항목은 다음 점검에 다시 실린다).
 * leadKeys(해외 리드, 12-09)를 넘겼을 때만 돌려주는 값에 leadKeys 수가 붙는다(옛 호출의 돌려받는 꼴은 그대로다).
 * @param {{ 뿌리?: string, briefKeys?: string[], engineKeys?: string[], leadKeys?: string[], 지금?: Date|number|string }} 옵션
 */
function 알림완료표시({ 뿌리: 받은뿌리, briefKeys = [], engineKeys = [], leadKeys = [], 지금 = new Date() } = {}) {
  const 뿌리 = path.resolve(받은뿌리 || 기본뿌리());
  const 브리프키들 = 글들(briefKeys), 엔진키들 = 글들(engineKeys), 리드키들 = 글들(leadKeys);
  const 꼴 = (b, e, l, 더 = {}) => ({ ...더, briefKeys: b, engineKeys: e, ...(리드키들.length ? { leadKeys: l } : {}) });
  if (!fs.existsSync(뿌리) || (!브리프키들.length && !엔진키들.length && !리드키들.length)) return 꼴(0, 0, 0);
  const 풀기 = acquireLock(path.join(뿌리, '처리상태.lock'));
  if (!풀기) return 꼴(0, 0, 0, { locked: true });
  try {
    const 상태파일 = path.join(뿌리, '처리상태.json');
    const 상태 = 상태읽기(상태파일, { 지금 });
    const 브리프 = new Set(브리프키들), 엔진 = new Set(엔진키들), 리드 = new Set(리드키들);
    const 합 = (전, 새) => [...전.filter((k) => !새.includes(k)), ...새];
    상태쓰기(상태파일, {
      ...상태,
      notifiedBriefKeys: 합(상태.notifiedBriefKeys, [...브리프]),
      notifiedEngineKeys: 합(상태.notifiedEngineKeys, [...엔진]),
      pendingBriefs: 상태.pendingBriefs.filter((x) => !브리프.has(x.key)),
      pendingEngineNews: 상태.pendingEngineNews.filter((x) => !엔진.has(x.key)),
      notifiedLeadKeys: 합(상태.notifiedLeadKeys, [...리드]),
      pendingLeads: 상태.pendingLeads.filter((x) => !리드.has(x.key)),
    }, 지금);
    return 꼴(브리프.size, 엔진.size, 리드.size);
  } finally {
    풀기();
  }
}

function 인자읽기(argv) {
  const 옵션 = { dryRun: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--마른실행' || a === '--dry-run') 옵션.dryRun = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--뿌리') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('--뿌리 <폴더>');
      옵션.뿌리 = argv[(i += 1)];
    } else throw new Error(`모르는 인자: ${a}`);
  }
  return 옵션;
}

module.exports = {
  실행, 알림완료표시, 브리프유효, 브리프판정, 브리프키, 브리프키목록, 최대달러, 마감날, 엔진공식확인, 엔진키, 주소정규화, 안전슬러그, 가린줄, 초안md,
  상태읽기, 큐읽기, 배타글쓰기, 서울날, 인자읽기, 고정페이지인가, 브리프주소키, 카드마감날,
  리드판정, 리드유효, 리드키, 리드키목록, 리드회사키, 리드주소키, 리드초안md, 리드문의처, 리드회차상한,
};

if (require.main === module) {
  let 옵션;
  try { 옵션 = 인자읽기(process.argv.slice(2)); } catch (e) {
    console.error(`${e.message}\n쓰는 법: node tools/레이더후속처리.js [--뿌리 <폴더>] [--마른실행] [--json]`);
    process.exit(1);
  }
  try {
    const r = 실행(옵션);
    if (옵션.json) console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`레이더 후속 처리${r.dryRun ? '(마른실행)' : ''}: ${r.root}`);
      if (r.locked) console.log('- 다른 처리가 도는 중이라 건너뜀');
      console.log(`- 읽은 파일 ${r.processedFiles.length}개, 깨진 파일 ${r.badFiles.length}개`);
      console.log(`- 새 수주 브리프 ${r.newBriefs.length}건(거름 ${r.filteredBriefs}건), 새 공식 엔진 속보 ${r.newEngineNews.length}건(소문 · 미확인 ${r.ignoredRumors}건), 중복 ${r.skippedDuplicates}건`);
      console.log(`- 알림 대기 브리프 ${r.pendingBriefs.length}건, 속보 ${r.pendingEngineNews.length}건`);
      console.log(`- 새 해외 B2B 리드 ${r.newLeads.length}건(거름 ${r.filteredLeads}건, 알림 대기 ${r.pendingLeads.length}건), 초안 폴더 ${path.join(r.root, '해외리드초안')}`);
      for (const b of r.newBriefs) console.log(`  · [${b.kind}] ${b.title} (${b.budget}) ${b.url}\n    → ${b.draft}`);
      for (const n of r.newEngineNews) console.log(`  · [속보] ${n.title} ${n.officialUrl}`);
      for (const l of r.newLeads) console.log(`  · [리드 ${l.kind}] ${l.organizer || l.title} ${l.url}\n    → ${l.draft}`);
    }
  } catch (e) {
    console.error(String(e?.message || e).slice(0, 300));
    process.exit(1);
  }
}
