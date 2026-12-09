'use strict';
/**
 * SYNK SHIFT 해외 B2B 리드 → 링크 없는 3~4줄 영문 콜드메일 초안(2026-12-09).
 *
 * 세 틀(workflow · shortform · launch)의 본문은 네온이 확정한 대외 문구다. 한 글자도 고치지 않는다.
 * {recipientLabel} · {companyOrTopic} · {signalSnippet} 세 자리만 한 번에 갈아 넣는다
 * (넣은 값은 다시 훑지 않아, 회사 이름에 든 {signalSnippet} 같은 글이 또 바뀌지 않는다).
 * 문구를 바꾸거나 새 문구가 필요하면 코드에서 짓지 않고 네온 · 카본 담당에게 받아 온다(docs/AI_운영원칙.md 역할).
 *
 * 첫 메일에는 링크를 넣지 않는다: 자리에 들어가는 값에서 이메일 · 전화번호 · 주소(https?:// · www. · mailto: · 경로가 붙은 도메인)를
 * 지우고, 「Cal.com」처럼 도메인 꼴인 회사 이름은 이름 부분(「Cal」)만 남긴다. 그래서 만든 초안의 링크는 0건이다(hasLink: false).
 * 실제 발송 전 검사는 tools/영업자동화/lib/해외콜드메일가드.mjs가 따로 한다.
 *
 * AI 호출 · 네트워크 호출 없음. 분류는 카드의 니즈 · 출처 사실과 제목 · 요약만 보고 결정론으로 정한다.
 */
const 펄스 = require('./펄스제안서틀.js');

const 틀 = Object.freeze({
  workflow: `Subject: Quick question on {companyOrTopic}

Hi {recipientLabel},

I saw your post about {signalSnippet} and how your team is handling repetitive workflow setup.
We build practical AI tools for solo founders and small teams so recurring tasks run without heavy manual setup.
If useful, I can send over a 60-second screen recording showing how a similar setup works in practice.

Best,
Yuho`,
  shortform: `Subject: Quick idea for {companyOrTopic}

Hi {recipientLabel},

Saw your note on {signalSnippet} while looking for faster ways to produce short-form videos.
We built a repeatable short-form production workflow for small teams that keeps product visuals consistent without studio overhead.
Happy to share a short sample cut tailored to your product if you are still exploring options.

Best,
Yuho`,
  launch: `Subject: Congrats on launching {companyOrTopic}

Hi {recipientLabel},

Congrats on launching {companyOrTopic} and sharing {signalSnippet}.
Right after launch, small teams often lose hours repeating product demos and short clips across channels.
If it helps, I can put together a quick 20-second demo concept for your product so you can see how our workflow handles it.

Best,
Yuho`,
});

const 한줄 = 펄스.한줄;

/** 사실 이름 비교용: 빈칸 · 가운뎃점 · 밑줄 · 붙임표를 지우고 소문자로(「공식 문의처」 = 「공식문의처」). */
const 이름정규 = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s·_-]+/g, '');

/** 카드의 사실 값(글이 아니면 ''). 이름은 이름정규로 맞춰 찾는다. */
function 사실값(card, 이름) {
  const 찾을 = 이름정규(이름);
  const f = (Array.isArray(card?.facts) ? card.facts : []).find((x) => x && 이름정규(x.name) === 찾을);
  return f && typeof f.value === 'string' ? f.value : '';
}

/**
 * 첫 메일 링크 판별식(해외콜드메일가드.mjs 첫메일본문검사와 같은 기준):
 * https?:// · www. · mailto: · 주요 gTLD 도메인(1글자 호스트 X.com 포함) · 2글자 국가 ccTLD 도메인(2글자+ 호스트로 a.m./e.g. 배제, 코드 확장자 js/ts/py 등만 제외, .am/.ca 등 전체 차단).
 */
const 주요끝말 = '(?:com|org|net|io|co|ai|im|app|dev|tech|xyz|info|biz|edu|gov|cloud|site|online|page|store|shop|studio|design|agency|digital|software|solutions|tools|media|news|blog|pro|so|me|gg|tv|cc|vc|sh|ly|to|fm)';
const 국가끝말 = '(?!js\\b|ts\\b|py\\b|go\\b|rb\\b|md\\b|cs\\b|hh\\b)[a-z]{2}';
const 복합끝말 = `(?:${주요끝말}(?:\\.[a-z]{2})?)`;
const 링크식 = new RegExp(`https?:\\/\\/|www\\.|mailto:|\\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.${복합끝말}\\b(?:\\/|\\b)|\\b[a-z0-9][a-z0-9-]+\\.${국가끝말}\\b(?:\\/|\\b)`, 'i');
const 링크있음 = (글) => 링크식.test(String(글 ?? ''));

const 주소식들 = [
  /mailto:\S*/gi,
  /\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, // https:// · http:// · ftp:// …
  /\bwww\.\S*/gi,
  /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*/gi, // example.com/path
];
const 맨도메인식 = new RegExp(`\\b(?:[a-z0-9-]+\\.)*([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\\.${복합끝말}\\b(?![\\w-])|\\b(?:[a-z0-9-]+\\.)*([a-z0-9][a-z0-9-]+)\\.${국가끝말}\\b(?![\\w-])`, 'gi');

/**
 * 메일 자리에 넣을 글에서 이메일 · 주소 · 전화번호를 지운다(가림 표시도 남기지 않는다). 도메인 꼴 회사 이름은 이름 부분만 남긴다.
 * 빈 괄호와 겹친 빈칸을 정리한 한 줄을 돌려준다.
 */
function 링크지우기(v) {
  if (typeof v !== 'string') return '';
  let s = 한줄([...v].slice(0, 4000).join(''), 4000);
  s = s.replace(new RegExp(펄스.이메일식.source, 'g'), ' ');
  for (const 식 of 주소식들) s = s.replace(식, ' ');
  s = s.replace(맨도메인식, (_, g1, g2) => g1 || g2);
  s = s.replace(펄스.전화번호토큰식, (m) => (펄스.전화번호인가(m) ? ' ' : m));
  s = s.replace(/\(\s*\)|\[\s*\]|<\s*>/g, ' ');
  return s.replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** 앞뒤의 따옴표 · 이음표 · 끝 문장부호를 떼어 문장 가운데에 들어갈 꼴로 만든다. */
const 가장자리정리 = (s) => s.replace(/^[\s"'`“”‘’「」『』,;:|/\-–—]+/, '').replace(/[\s"'`“”‘’「」『』,;:|/\-–—.!?。]+$/, '');

/** 낱말 경계에서 n자 안으로 자른다(낱말 가운데를 끊지 않는다). */
function 낱말자르기(s, n) {
  const 글자 = [...s];
  if (글자.length <= n) return s;
  const 앞 = 글자.slice(0, n + 1).join('');
  const 끝 = 앞.lastIndexOf(' ');
  return 가장자리정리((끝 > n / 2 ? 앞.slice(0, 끝) : 글자.slice(0, n).join('')).trim());
}

/** 메일 자리 값: 링크 · 연락처를 지우고 가장자리를 정리해 n자 안으로. */
const 자리값 = (v, n) => 낱말자르기(가장자리정리(링크지우기(v)), n);

/** 회사 · 제품 이름(organizer). 이메일 · 전화번호 꼴이면 쓰지 않는다. */
function 회사이름(card) {
  const 원 = 한줄(card?.organizer, 200);
  if (!원 || 펄스.이메일식.test(원) || 펄스.전화번호인가(원)) return '';
  return 자리값(원, 50);
}

/** 인사말 자리: 회사 이름이 있으면 「<이름> team」, 없으면 「there」. 개인 이름은 쓰지 않는다. */
function 받는이이름(card) {
  const 이름 = 회사이름(card);
  return 이름 ? `${이름} team` : 'there';
}

/** 제목 · 런칭 자리: 회사 · 제품 이름, 없으면 원문 제목(60자). 둘 다 없으면 「your product」. */
function 회사또는주제(card) {
  return 회사이름(card) || 자리값(card?.title, 60) || 'your product';
}

/** 신호 자리: 「신호」 사실(120자), 없으면 원문 제목. 둘 다 없으면 「your recent update」. */
function 신호글(card) {
  return 자리값(사실값(card, '신호'), 120) || 자리값(card?.title, 120) || 'your recent update';
}

const 니즈말 = Object.freeze(Object.assign(Object.create(null), { 숏폼제작: 'shortform', 런칭데모: 'launch', ai자동화: 'workflow' }));

/**
 * 리드 카드 → 'workflow' | 'shortform' | 'launch'.
 * 「니즈」 사실이 먼저다(숏폼제작 → shortform, 런칭데모 → launch, AI자동화 → workflow). 없거나 모르는 값이면
 * 「출처」가 ProductHunt일 때 launch, 그다음 제목 · 요약 낱말(short-form · reels · tiktok · video → shortform,
 * product hunt · launch · launched → launch), 그 밖은 workflow다.
 */
function 리드분류(card) {
  const 키 = 이름정규(사실값(card, '니즈'));
  const 니즈 = Object.prototype.hasOwnProperty.call(니즈말, 키) ? 니즈말[키] : '';
  if (니즈) return 니즈;
  if (이름정규(사실값(card, '출처')) === 'producthunt') return 'launch';
  const 글 = `${typeof card?.title === 'string' ? card.title : ''}\n${typeof card?.summary === 'string' ? card.summary : ''}`;
  if (/short-?form|reels?\b|tiktok|video/i.test(글)) return 'shortform';
  if (/product\s*hunt|launch/i.test(글)) return 'launch';
  return 'workflow';
}

/** 틀 이름과 값으로 갈아 넣는다(한 번만 훑는다). */
function 채우기(틀이름, 값) {
  const 본 = Object.prototype.hasOwnProperty.call(틀, 틀이름) ? 틀[틀이름] : '';
  if (!본) throw new Error(`없는 콜드메일 틀: ${틀이름}`);
  return 본.replace(/\{(recipientLabel|companyOrTopic|signalSnippet)\}/g, (_, k) => 값[k]);
}

/**
 * 리드 카드 → { kind, subject, body, text, hasLink }.
 * text는 「Subject: …」 줄부터 서명까지 전체, subject는 제목 줄의 값, body는 인사말부터 서명까지다. hasLink는 언제나 false여야 한다.
 */
function 리드초안만들기(card) {
  const kind = 리드분류(card);
  const text = 채우기(kind, { recipientLabel: 받는이이름(card), companyOrTopic: 회사또는주제(card), signalSnippet: 신호글(card) });
  const 나눔 = text.indexOf('\n\n');
  const subject = text.slice(0, 나눔).replace(/^Subject:\s*/, '');
  const body = text.slice(나눔 + 2);
  return { kind, subject, body, text, hasLink: 링크있음(text) };
}

module.exports = { 틀, 리드분류, 리드초안만들기, 채우기, 받는이이름, 회사또는주제, 신호글, 회사이름, 링크지우기, 링크있음, 링크식, 사실값, 이름정규 };
