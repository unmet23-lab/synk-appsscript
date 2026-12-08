'use strict';
/**
 * SYNK PULSE 해외 수주 브리프 → 복사용 영문 제안서 초안(2026-12-07).
 *
 * 세 틀(shortform · longform · enterprise)의 본문은 네온이 확정한 대외 문구다(2026-12-07 대외 글쓰기 문구 고정).
 * 한 글자도 고치지 않는다. {briefTitle} · {clientLabel} · {budgetText} 세 자리만 한 번에 갈아 넣는다
 * (넣은 값은 다시 훑지 않아, 공고 제목에 든 {clientLabel} 같은 글이 또 바뀌지 않는다).
 * 문구를 바꾸거나 새 문구가 필요하면 코드에서 짓지 않고 네온 · 카본 담당에게 받아 온다(docs/AI_운영원칙.md 역할).
 *
 * AI 호출 없음. 분류는 카드의 형식 · 예산 사실과 제목 · 요약만 보고 결정론으로 정한다.
 */

const 틀 = Object.freeze({
  shortform: `Subject: AI Commercial Video Proposal — {briefTitle}

Hi {clientLabel},

We saw your brief for "{briefTitle}" and would love to produce this for you.

At SYNK PULSE, we produce AI-native short-form commercials and social ad creatives designed around fast first-3-second visual hooks, consistent character/product continuity, and clean 4K/9:16 delivery.

What you get with our workflow:
- Storyboard & visual lock before full generation (zero wasted revisions)
- Live client progress & frame-level feedback room so your team can review each cut in real time
- Commercial-ready final masters with clean audio, captions, and aspect ratios ready to run

Portfolio & Live Client Room Demo:
- Studio overview: https://synk.im/en/studio/
- Interactive client feedback room demo: https://synk.im/en/studio/?demo=film

If you share your product reference or script direction, we can send a 1-page treatment and sample look frames within 24 hours.

Best regards,
SYNK PULSE Studio
https://synk.im/en/studio/`,
  longform: `Subject: AI Brand Film & Narrative Production — {briefTitle}

Hi {clientLabel},

We reviewed your brief for "{briefTitle}" and can handle end-to-end production from concept lock to final master.

SYNK PULSE specializes in narrative AI films, brand stories, and episodic commercials where visual continuity, pacing, and sound design matter as much as single-frame quality.

How we run long-form projects:
- Beat sheet, character/world reference lock, and animatic check before final render
- Scene-by-scene tracking and direct timecode feedback inside our dedicated client room
- Full finishing (color consistency, voice/SFX mix, music, and final delivery specs)

Portfolio & Live Client Room Demo:
- Studio overview: https://synk.im/en/studio/
- Interactive client feedback room demo: https://synk.im/en/studio/?demo=film

Happy to align on scope, timeline, and budget ({budgetText}) on a quick thread or send over a concise scene breakdown first.

Best regards,
SYNK PULSE Studio
https://synk.im/en/studio/`,
  enterprise: `Subject: Production Proposal & Scope Options — {briefTitle}

Hi {clientLabel},

We came across your call for "{briefTitle}" and would be glad to share a tailored production scope.

SYNK PULSE is an AI-native creative studio delivering commercial campaigns, product films, and multi-asset video packages for brands with transparent milestones and enterprise-ready commercial workflows.

Why teams work with us:
- Clear 3-tier scope options (pilot cut, campaign hero film, or multi-variation ad pack) aligned to your target timeline
- Dedicated client portal for real-time progress tracking and structured stakeholder sign-off
- Commercial licensing clarity and rapid turnaround from locked storyboard to final master

Portfolio & Live Client Room Demo:
- Studio overview: https://synk.im/en/studio/
- Interactive client feedback room demo: https://synk.im/en/studio/?demo=film

If you let us know your target deliverables and launch window, we can send a clear scope and budget breakdown within 24 hours.

Best regards,
SYNK PULSE Studio
https://synk.im/en/studio/`,
});

/** 한 줄 정리: 제어문자 · 개행을 빼고 빈칸을 하나로 줄여 n자까지. 글이 아니면 ''. */
function 한줄(v, n = 160) {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return [...v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, n).join('').trim();
}

const 이메일식 = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
/**
 * 문장 속 전화번호 한 토큰(12-07 교차 검수 A2). 구분자([\s.-])는 한 글자만 허용해 「2026-12-10. Call 415-555-0199」처럼
 * 날짜와 번호가 한 덩어리로 묶이지 않게 하고, 앞이 글자 · 숫자 · + · . · -로 붙어 있으면 시작하지 않아 날짜(YYYY-MM-DD) 꼬리에서 번호를 잡지 않는다.
 *  - 구분자 있는 꼴: +1 415-555-0199 · (415) 555-0199 · 415-555-0199 · 010-1234-5678 · 02.1234.5678 · +82-10-1234-5678
 *  - 구분자 없는 꼴: 숫자 10~15자리(앞에 + 가능)
 *  - 2블록 꼴(2차 재검수): 0으로 시작하는 국내 번호 07700 900123 · 020 7946 0958의 앞 2~5자리 + 뒤 4~6자리, +44 7700 900123.
 *    금액(「$15000-20000」)과 날짜 꼬리를 잡지 않게 앞이 $ · 글자 · 숫자면 시작하지 않고, 뒤에 숫자 블록이 이어지면 잡지 않는다.
 */
const 전화번호토큰식 = /(?<![\w+.-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?|\d{1,4}[\s.-])(?:\d{2,4}[\s.-])?\d{3,4}[\s.-]\d{4}(?!\w)|(?<![\w+.$-])(?:\+\d{1,3}[\s.-]?\d{2,5}|0\d{1,4})[\s.-]\d{4,6}(?!\w)(?![.-]\d)|(?<!\d)\+?\d{10,15}(?!\d)/g;
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/;
/** 전화번호 토큰으로 볼 것인가: 숫자 9~15자리이고 날짜(YYYY-MM-DD)가 아니다. */
const 번호토큰인가 = (토큰) => {
  const 숫자 = 토큰.replace(/\D/g, '');
  return 숫자.length >= 9 && 숫자.length <= 15 && !날짜꼴.test(토큰.trim());
};
/** 글 안에 전화번호 토큰이 하나라도 있는가. */
function 전화번호인가(글) {
  for (const m of String(글).matchAll(전화번호토큰식)) if (번호토큰인가(m[0])) return true;
  return false;
}

/** 한 줄 안의 이메일 · 전화번호를 [가림]으로 바꾼다. */
const 줄가리기 = (줄) => 줄
  .replace(new RegExp(이메일식.source, 'g'), '[가림]')
  .replace(전화번호토큰식, (m) => (번호토큰인가(m) ? '[가림]' : m));

/**
 * 개인정보 꼴(이메일 · 전화번호)을 [가림]으로 바꾼 한 줄(n자). 자르기 전에 가려 잘린 번호 조각이 남지 않게 한다.
 * 줄을 합치기 전에 줄마다 먼저 가린다(2차 재검수): 「Call 0176 0000 0123\n2026-12-20」의 날짜가 앞 줄 번호와 한 덩어리가 되지 않는다.
 */
function 가린줄(v, n = 300) {
  if (typeof v !== 'string') return '';
  return 한줄([...v].slice(0, 8000).join('').split(/\r?\n/).map(줄가리기).join('\n'), n);
}

const 사실값 = (card, 이름) => {
  const f = (Array.isArray(card?.facts) ? card.facts : []).find((x) => x && x.name === 이름);
  return f && typeof f.value === 'string' ? f.value : '';
};

const 협의식 = /negotiable|tbd|open budget|협의|미정/i;
const 기업글식 = /rfp|enterprise|agency|corporate|brand campaign/i;

/**
 * 브리프 카드 → 'enterprise' | 'longform' | 'shortform'.
 * 명시된 「형식」 사실이 먼저다(2차 재검수): 기업 → enterprise, 롱폼 → longform(「$500 (Negotiable)」이어도),
 * 숏폼 · 광고 → shortform(제목에 documentary series가 있어도). 숏폼 · 광고라도 금액 없이 협의 · 미정뿐이고 기업 낱말이 뚜렷하면 enterprise.
 * 형식이 비었거나 모르는 값일 때만 낱말 규칙(enterprise → longform → shortform)을 따른다.
 */
function 브리프분류(card) {
  const 형식 = 한줄(사실값(card, '형식'), 40);
  const 예산 = 사실값(card, '예산');
  const 글 = `${typeof card?.title === 'string' ? card.title : ''}\n${typeof card?.summary === 'string' ? card.summary : ''}`;
  if (형식 === '기업') return 'enterprise';
  if (형식 === '롱폼') return 'longform';
  if (형식 === '숏폼' || 형식 === '광고') return 협의식.test(예산) && !/\d/.test(예산) && 기업글식.test(글) ? 'enterprise' : 'shortform';
  if (협의식.test(예산) || 기업글식.test(글)) return 'enterprise';
  if (/long-form|longform|brand film|short film|narrative|music video|documentary|series|episodic/i.test(글)) return 'longform';
  return 'shortform';
}

/** 인사말 자리: 회사 · 브랜드 이름이 있으면 「<이름> team」, 없거나 이메일 · 전화번호 꼴이면 「there」. */
function 고객이름(card) {
  const 이름 = 한줄(card?.organizer, 80);
  if (!이름 || 이메일식.test(이름) || 전화번호인가(이름)) return 'there';
  return `${이름} team`;
}

/** 예산 자리: 예산 사실 값 한 줄(이메일 · 전화번호는 가림), 없으면 TBD. */
function 예산글(card) {
  return 가린줄(사실값(card, '예산'), 120) || 'TBD';
}

/** 제목 자리: 공고 제목 한 줄(최대 160자, 이메일 · 전화번호는 가림). */
function 제목글(card) {
  return 가린줄(card?.title, 160);
}

/** 틀 이름과 값으로 갈아 넣는다(한 번만 훑는다). */
function 채우기(틀이름, 값) {
  const 본 = 틀[틀이름];
  if (!본) throw new Error(`없는 제안서 틀: ${틀이름}`);
  return 본.replace(/\{(briefTitle|clientLabel|budgetText)\}/g, (_, k) => 값[k]);
}

/** 브리프 카드 → 복사용 영문 제안서(확정 문구 그대로, 세 자리만 채움). */
function 제안서생성(card) {
  return 채우기(브리프분류(card), { briefTitle: 제목글(card), clientLabel: 고객이름(card), budgetText: 예산글(card) });
}

module.exports = { 틀, 브리프분류, 제안서생성, 채우기, 고객이름, 예산글, 제목글, 한줄, 가린줄, 전화번호인가, 전화번호토큰식, 이메일식 };
