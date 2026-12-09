import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  해외발송금지도메인,
  허용전용도메인검사,
  일일발송상한검사,
  첫메일본문검사,
  스크래핑출처차단검사,
  해외콜드메일검사,
} from '../tools/영업자동화/lib/해외콜드메일가드.mjs';

const require = createRequire(import.meta.url);
const 시프트틀 = require('../tools/lib/시프트리드초안틀.js');

const 정상본문 = `Hi Acme team,

I saw your post about automating weekly product clips and how your team is handling repetitive workflow setup.
We build practical AI tools for solo founders and small teams so recurring tasks run without heavy manual setup.
If useful, I can send over a 60-second screen recording showing how a similar setup works in practice.

Best,
Yuho`;

test('해외발송금지도메인 · 허용전용도메인검사: synk.im 본 도메인 · 서브도메인 · 무료 포털 메일을 막고, 허용된 영업 전용 도메인만 통과시킨다', () => {
  assert.equal(해외발송금지도메인('synk.im'), 'MAIN_DOMAIN_FORBIDDEN');
  assert.equal(해외발송금지도메인('mail.synk.im'), 'MAIN_DOMAIN_FORBIDDEN');
  assert.equal(해외발송금지도메인('naver.com'), 'FREE_MAIL_FORBIDDEN');
  assert.equal(해외발송금지도메인('gmail.com'), 'FREE_MAIL_FORBIDDEN');
  assert.equal(해외발송금지도메인('trysynkshift.com'), null);

  assert.deepEqual(허용전용도메인검사({ fromEmail: 'yuho@synk.im', allowedDomains: ['synk.im'] }), {
    ok: false, problems: ['MAIN_DOMAIN_FORBIDDEN'],
  });
  assert.deepEqual(허용전용도메인검사({ fromEmail: 'hello@naver.com', allowedDomains: ['naver.com'] }), {
    ok: false, problems: ['FREE_MAIL_FORBIDDEN'],
  });
  assert.deepEqual(허용전용도메인검사({ fromEmail: 'hello@gmail.com', allowedDomains: ['trysynkshift.com'] }), {
    ok: false, problems: ['FREE_MAIL_FORBIDDEN'],
  });
  assert.deepEqual(허용전용도메인검사({ fromEmail: 'yuho@trysynkshift.com', allowedDomains: [] }), {
    ok: false, problems: ['DEDICATED_OUTBOUND_DOMAIN_REQUIRED'],
  });
  assert.deepEqual(허용전용도메인검사({ fromEmail: 'not-an-email', allowedDomains: ['trysynkshift.com'] }), {
    ok: false, problems: ['INVALID_FROM_EMAIL'],
  });
  assert.deepEqual(허용전용도메인검사({ fromEmail: 'yuho@trysynkshift.com', allowedDomains: ['trysynkshift.com'] }), {
    ok: true, problems: [],
  });
});

test('일일발송상한검사: 하루 15~30통 범위만 허용하고 30통 초과 설정과 상한 도달 발송을 막는다', () => {
  assert.deepEqual(일일발송상한검사({ sentTodayCount: 0, dailyCap: 15 }), { ok: true, problems: [] });
  assert.deepEqual(일일발송상한검사({ sentTodayCount: 29, dailyCap: 30 }), { ok: true, problems: [] });
  assert.deepEqual(일일발송상한검사({ sentTodayCount: 20 }), { ok: false, problems: ['DAILY_CAP_EXCEEDED'] });
  assert.deepEqual(일일발송상한검사({ sentTodayCount: 0, dailyCap: 31 }), { ok: false, problems: ['INVALID_DAILY_CAP'] });
  assert.deepEqual(일일발송상한검사({ sentTodayCount: 0, dailyCap: 10 }), { ok: false, problems: ['INVALID_DAILY_CAP'] });
  assert.deepEqual(일일발송상한검사({ sentTodayCount: -1, dailyCap: 20 }), { ok: false, problems: ['INVALID_SENT_COUNT'] });
});

test('첫메일본문검사: 첫 메일(initial)의 URL · 도메인 링크와 과장 길이를 막고, 확정 3~4줄 텍스트는 통과시킨다', () => {
  assert.deepEqual(첫메일본문검사({ subject: 'Quick question on Acme', body: 정상본문, stage: 'initial' }), {
    ok: true, problems: [],
  });
  assert.deepEqual(첫메일본문검사({ subject: 'Quick question', body: `${정상본문}\nhttps://synk.im/en/shift/`, stage: 'initial' }), {
    ok: false, problems: ['FIRST_MAIL_LINK_FORBIDDEN'],
  });
  assert.deepEqual(첫메일본문검사({ subject: 'Check synk.im', body: 정상본문, stage: 'initial' }), {
    ok: false, problems: ['FIRST_MAIL_LINK_FORBIDDEN'],
  });
  assert.deepEqual(첫메일본문검사({ subject: 'Quick question', body: 'Hi team,\n\nOne line only.\n\nBest,\nYuho', stage: 'initial' }), {
    ok: false, problems: ['FIRST_MAIL_EMPTY'],
  });
  const 너무김 = `Hi team,\n\n${Array(6).fill('This is a long sentence about product workflow setup.').join('\n')}\n\nBest,\nYuho`;
  assert.deepEqual(첫메일본문검사({ subject: 'Quick question', body: 너무김, stage: 'initial' }), {
    ok: false, problems: ['FIRST_MAIL_TOO_LONG'],
  });
  // followup1은 링크 허용
  assert.deepEqual(첫메일본문검사({ subject: 'Re: Quick question', body: 'Hi team,\n\nHere is the demo link: https://synk.im/en/shift/\n\nBest,\nYuho', stage: 'followup1' }), {
    ok: true, problems: [],
  });
});

test('스크래핑출처차단검사 · 해외콜드메일검사 통합: Fiverr · Upwork 출처를 막고, 시프트리드초안틀이 만든 3종 초안은 링크 0건으로 통과한다', () => {
  assert.deepEqual(스크래핑출처차단검사('https://www.fiverr.com/buyers/123'), { ok: false, problems: ['BLOCKED_MARKETPLACE'] });
  assert.deepEqual(스크래핑출처차단검사('https://jobs.upwork.com/ab/123'), { ok: false, problems: ['BLOCKED_MARKETPLACE'] });
  assert.deepEqual(스크래핑출처차단검사('https://www.producthunt.com/posts/acme-ai'), { ok: true, problems: [] });

  for (const [니즈, 기대종류] of [['AI자동화', 'workflow'], ['숏폼제작', 'shortform'], ['런칭데모', 'launch']]) {
    const 초안 = 시프트틀.리드초안만들기({
      title: 'Launching Cal.com AI assistant https://cal.com/launch',
      organizer: 'Cal.com',
      facts: [
        { name: '니즈', value: 니즈 },
        { name: '신호', value: 'Spending 10 hours on demo clips at www.cal.com/demo (contact founder@cal.com)' },
      ],
    });
    assert.equal(초안.kind, 기대종류);
    assert.equal(초안.hasLink, false);
    const r = 해외콜드메일검사({
      fromEmail: 'yuho@trysynkshift.com',
      allowedDomains: ['trysynkshift.com'],
      sentTodayCount: 5,
      dailyCap: 20,
      subject: 초안.subject,
      body: 초안.body,
      stage: 'initial',
      sourceUrl: 'https://www.producthunt.com/posts/cal-ai',
    });
    assert.deepEqual(r, { ok: true, problems: [] });
  }
});

test('교차 검수 회귀 GA3 · GA10: .ca 등 국가 도메인을 초안 정리와 가드가 동일하게 막고, constructor 같은 프로토타입 키 니즈도 안전하게 기본 분류한다', () => {
  // GA3: .ca 등 임의 ccTLD가 본문/제목에 그대로 남으면 가드가 차단한다
  assert.deepEqual(
    첫메일본문검사({ subject: 'Quick question on IndieStudio.ca', body: 정상본문, stage: 'initial' }),
    { ok: false, problems: ['FIRST_MAIL_LINK_FORBIDDEN'] },
  );
  assert.deepEqual(
    첫메일본문검사({ subject: 'Quick question on Acme.ee', body: 정상본문, stage: 'initial' }),
    { ok: false, problems: ['FIRST_MAIL_LINK_FORBIDDEN'] },
  );
  // Next.js 같은 기술 이름은 오탐하지 않는다
  assert.deepEqual(
    첫메일본문검사({ subject: 'Quick question on Next.js workflow', body: 정상본문, stage: 'initial' }),
    { ok: true, problems: [] },
  );
  // 초안 생성기가 IndieStudio.ca에서 도메인을 떼어내 hasLink: false로 만들고 가드를 통과한다
  const 초안ca = 시프트틀.리드초안만들기({
    title: 'IndieStudio.ca needs faster short clips',
    organizer: 'IndieStudio.ca',
    facts: [{ name: '니즈', value: 'AI자동화' }, { name: '신호', value: 'manual onboarding at IndieStudio.ca' }],
  });
  assert.equal(초안ca.hasLink, false);
  assert.doesNotMatch(초안ca.text, /IndieStudio\.ca/i);
  assert.match(초안ca.subject, /IndieStudio/);
  assert.deepEqual(첫메일본문검사({ subject: 초안ca.subject, body: 초안ca.body, stage: 'initial' }), { ok: true, problems: [] });

  // r2 GA1 · GA6: 1글자 도메인(X.com)과 .am 등 임의 2글자 국가 도메인도 차단하고 초안에서는 도메인을 떼어낸다
  assert.deepEqual(
    첫메일본문검사({ subject: 'Quick question on X.com', body: 정상본문, stage: 'initial' }),
    { ok: false, problems: ['FIRST_MAIL_LINK_FORBIDDEN'] },
  );
  assert.deepEqual(
    첫메일본문검사({ subject: 'Quick question on IndieStudio.am', body: 정상본문, stage: 'initial' }),
    { ok: false, problems: ['FIRST_MAIL_LINK_FORBIDDEN'] },
  );
  // a.m. · p.m. · e.g. 같은 약어는 오탐하지 않는다
  assert.deepEqual(
    첫메일본문검사({ subject: 'Quick question on 9 a.m. workflow', body: 정상본문, stage: 'initial' }),
    { ok: true, problems: [] },
  );
  const 초안x = 시프트틀.리드초안만들기({ title: 'X.com automation', organizer: 'X.com', facts: [{ name: '니즈', value: 'AI자동화' }] });
  assert.equal(초안x.hasLink, false);
  assert.doesNotMatch(초안x.text, /X\.com/i);
  const 초안am = 시프트틀.리드초안만들기({ title: 'IndieStudio.am demos', organizer: 'IndieStudio.am', facts: [{ name: '니즈', value: '숏폼제작' }] });
  assert.equal(초안am.hasLink, false);
  assert.doesNotMatch(초안am.text, /IndieStudio\.am/i);
  const 초안couk = 시프트틀.리드초안만들기({ title: 'IndieStudio.co.uk workflow', organizer: 'IndieStudio.co.uk', facts: [{ name: '니즈', value: 'AI자동화' }] });
  assert.equal(초안couk.hasLink, false);
  assert.doesNotMatch(초안couk.text, /IndieStudio\.co\.uk|\.uk\b/i);

  // GA10: 프로토타입 키(constructor, toString, __proto__)가 니즈로 와도 예외 없이 기본 분류
  for (const weird of ['constructor', 'toString', '__proto__', 'valueOf']) {
    const 초안 = 시프트틀.리드초안만들기({
      title: 'Team automating repetitive weekly reports',
      organizer: 'BetaCo',
      facts: [{ name: '니즈', value: weird }],
    });
    assert.equal(초안.kind, 'workflow');
    assert.equal(초안.hasLink, false);
  }
});
