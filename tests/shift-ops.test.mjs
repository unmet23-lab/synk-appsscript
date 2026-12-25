// SHIFT 출강 운영 툴킷(tools/shift-ops) 시험. 실행: node --test tests/shift-ops.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  LECTURE_IDS, LECTURES, PILOT, INSTRUCTOR_CARD, PRICING_GUIDE, LINKS, addDays, lectureById,
} from '../tools/shift-ops/lib/catalog.mjs';
import { LECTURES as LIVE_LECTURES, INSTRUCTORS as LIVE_INSTRUCTORS, LINKS as LIVE_LINKS } from '../experiences/shift-lectures/data.mjs?v=3';
import { buildProposalData, renderProposalHtml, quoteFor } from '../tools/shift-ops/lib/proposal.mjs';
import { parseCsv, esc, findBrowser, renderPdfFromHtml, htmlDocument, removeDirWithRetry } from '../tools/shift-ops/lib/html-pdf.mjs';
import {
  analyzeIntake, maskPii, renderIntakeChecklistMd, renderIntakeChecklistHtml, isSecurityBlock, normOrg, toYmd,
  orgsMatch, matchColumns, filterSession, maskPersonalNames, sessionTokenMatch, COURSE_ALIASES, SESSION_ALIASES,
  courseMatchesLecture, isNonBlockClause, parseOrg,
} from '../tools/shift-ops/lib/intake.mjs';
import {
  buildImpactReport, renderImpactReportHtml, renderPublicReviewPackMd, NO_FOLLOWUP_TEXT, NO_TIME_SAMPLE_TEXT, normalizeConsent,
  normalizeConsentDetailed, normalizeReview, normalizeFollowup, sanitizeAnonymousRole, renderReportCheckMd, REPORT_CHECK_TEXT,
} from '../tools/shift-ops/lib/report.mjs';
import { buildLifecycleEmails, SCHOOL_D1_DIRECT, SCHOOL_D1_NO_ACCOUNT } from '../tools/shift-ops/lib/lifecycle.mjs';
import { syncGas, GAS_PATH } from '../tools/shift-ops/lib/gas.mjs';
import { safeName, outDir, isEscaping, inside } from '../tools/shift-ops/cli.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'tools', 'shift-ops', 'cli.mjs');
const runCli = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd: ROOT });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'shift-ops-test-'));
const XSS = '<script>alert(1)</script>';
const noExternal = (html) => {
  assert.ok(!/https:\/\/cdn\./i.test(html), 'CDN 링크가 없어야 한다');
  assert.ok(!/fonts\.googleapis/i.test(html), 'Google Fonts 링크가 없어야 한다');
  assert.ok(!/<link\b[^>]*stylesheet/i.test(html), '바깥 스타일시트가 없어야 한다');
  assert.ok(!/<script\b/i.test(html), '스크립트가 없어야 한다');
};
const validHtml = (html) => {
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /<\/body>\s*<\/html>\s*$/);
  assert.equal((html.match(/<section\b/g) || []).length, (html.match(/<\/section>/g) || []).length);
};

/* 1 ─ 제안서 */

test('catalog는 라이브 화면의 강의 자료를 그대로 쓴다(같은 객체, 일곱 + 시범)', () => {
  assert.equal(LECTURES, LIVE_LECTURES);
  assert.deepEqual(LECTURE_IDS, ['talk', 'report', 'automation', 'maker', 'video', 'promo', 'literacy', 'pilot']);
  assert.equal(lectureById('pilot'), PILOT);
  assert.throws(() => lectureById('nope'), /알 수 없는 강의/);
});

test('강사 증거 카드에는 정본 사실만 있고 수강생 수 · 절감률 주장이 없다', () => {
  const all = JSON.stringify(INSTRUCTOR_CARD);
  assert.equal(INSTRUCTOR_CARD.evidence.length, 3);
  assert.equal(INSTRUCTOR_CARD.safety.length, 4);
  assert.equal(INSTRUCTOR_CARD.fitsWell.length, 3);
  assert.equal(INSTRUCTOR_CARD.fitsPoorly.length, 3);
  assert.match(all, /한국지속가능발전학회|잠깐/);
  assert.match(all, /문 밖에 서서/);
  assert.ok(INSTRUCTOR_CARD.evidence.includes('2026년 12월 최종 선정, CTS 국제 AI 단편영화 제작지원사업 「문 밖에 서서」'), 'CTS 줄은 선정과 연도를 겹쳐 말하지 않는다');
  assert.ok(!/\d+\s?%/.test(all), '퍼센트 주장 없음');
  assert.ok(!/수강생\s?\d|\d+\s?명이?\s?(수강|들은)|누적/.test(all), '수강생 수 주장 없음');
});

test('강사 증거 카드와 링크는 라이브 화면 정본(INSTRUCTORS, LECTURES, LINKS)에서 끌어 쓴다', () => {
  const all = JSON.stringify(INSTRUCTOR_CARD);
  assert.equal(INSTRUCTOR_CARD.name, LIVE_INSTRUCTORS[0].name);
  assert.equal(INSTRUCTOR_CARD.title, LIVE_INSTRUCTORS[0].role);
  assert.equal(INSTRUCTOR_CARD.evidence[0], LIVE_INSTRUCTORS[0].lead);
  const talk = LIVE_LECTURES.find((l) => l.id === 'talk');
  assert.ok(INSTRUCTOR_CARD.fitsPoorly.some((x) => x.includes(`${talk.capacity + 1}명 이상`)), '정원은 talk 정본에서');
  assert.ok(!all.includes('·'), '가운뎃점 없음');
  assert.ok(!/AI 생성물/.test(all), '금지 표현 없음');
  assert.equal(LINKS.oneTask, LIVE_LINKS.trial);
  const gas = fs.readFileSync(new URL('../tools/shift-ops/gas/ShiftOps.gs', import.meta.url), 'utf8');
  assert.ok(gas.includes(`var LINK_ONE_TASK = '${LIVE_LINKS.trial}';`), 'ShiftOps.gs 체험 링크가 정본과 같다');
});

test('일곱 강의와 시범 수업 모두 제안서 HTML이 나오고, SUIT가 심기고 바깥 자원이 없다', () => {
  for (const id of LECTURE_IDS) {
    const html = renderProposalHtml(buildProposalData({ lecture: id, org: '시험 기관', issuedAt: '2027-01-05' }));
    validHtml(html);
    noExternal(html);
    assert.match(html, /@font-face\{font-family:'SUIT Variable'[^}]*data:font\/woff2;base64,/);
    assert.equal((html.match(/<section class="page/g) || []).length, 3, `${id}: A4 3쪽`);
    assert.match(html, /양유호 강사 \(SYNK 대표, AI 자동화 회사 운영\)/);
    assert.match(html, /@page \{ size: A4; margin: 14mm; \}/);
  }
});

test('제안서는 사용자 입력을 이스케이프하고 잘못된 입력을 거절한다', () => {
  const html = renderProposalHtml(buildProposalData({ lecture: 'talk', org: XSS, contact: '"><img src=x onerror=1>', note: XSS }));
  assert.ok(!html.includes(XSS));
  assert.ok(!html.includes('<img src=x'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.throws(() => buildProposalData({ lecture: 'talk' }), /org/);
  assert.throws(() => buildProposalData({ lecture: 'x', org: 'a' }), /lecture/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', people: 501 }), /people/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', people: '3.5' }), /people/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', duration: '3h' }), /duration/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', tier: 'free' }), /tier/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', date: '2027-02-30' }), /date/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', customRate: -1 }), /customRate/);
});

/* 2 ─ 인원 초과와 기본 단가 */

test('인원 초과: talk는 강사 시연, report는 분반 권고, pilot · 학교 · 기관은 등급표 기본', () => {
  const talk = buildProposalData({ lecture: 'talk', org: 'a', people: 80 });
  assert.equal(talk.mode.kind, 'demo');
  assert.equal(talk.detail.isDemo, true);
  assert.match(talk.checklist[0], /강사 시연이므로 수강생 계정은 필요하지 않습니다/);
  assert.match(renderProposalHtml(talk), /80명이므로 강사 시연으로 진행합니다/);

  const report = buildProposalData({ lecture: 'report', org: 'a', people: 45 });
  assert.equal(report.mode.kind, 'split');
  assert.equal(report.mode.groups, 3);
  assert.match(report.mode.note, /45명이면 3반으로 나눠/);
  assert.equal(report.detail.isDemo, false);

  const small = buildProposalData({ lecture: 'talk', org: 'a', people: 20 });
  assert.equal(small.mode.kind, 'normal');
  assert.equal(small.quote.tier, 'standard');

  assert.equal(buildProposalData({ lecture: 'pilot', org: 'a' }).quote.tier, 'public_scale');
  assert.equal(buildProposalData({ lecture: 'literacy', org: 'a', audience: 'school' }).quote.tier, 'public_scale');
  assert.equal(buildProposalData({ lecture: 'report', org: 'a', audience: 'public' }).quote.tier, 'public_scale');
  assert.equal(buildProposalData({ lecture: 'promo', org: 'a' }).quote.tier, 'standard');
  const pilotHtml = renderProposalHtml(buildProposalData({ lecture: 'pilot', org: 'a' }));
  assert.match(pilotHtml, /기관 강사료 등급표 준용 \(예산 기준에 맞춰 협의\)/);
  assert.match(pilotHtml, /학교 수업 뒤 질문은 담당 교사를 통해서만/);
});

/* 3 ─ 단가 */

test('단가 셋과 customRate가 정확하고 부가세 별도 · 협의 확정이 붙는다', () => {
  assert.equal(PRICING_GUIDE.standard.ratePerHour, 250000);
  assert.equal(PRICING_GUIDE.pilot.ratePerHour, 180000);
  const cases = [['standard', '2h', 500000], ['standard', '4h', 1000000], ['standard', 'day', 1750000], ['pilot', '2h', 360000], ['pilot', '4h', 720000], ['pilot', 'day', 1260000]];
  for (const [tier, duration, want] of cases) {
    const d = buildProposalData({ lecture: 'report', org: 'a', audience: 'company', tier, duration });
    assert.equal(d.quote.subtotal, want, `${tier}/${duration}`);
  }
  const pub = buildProposalData({ lecture: 'report', org: 'a', tier: 'public_scale' });
  assert.equal(pub.quote.subtotal, null);
  assert.equal(pub.quote.subtotalText, '기관 강사료 등급표 준용 (예산 기준에 맞춰 협의)');
  assert.ok(pub.quote.conditions.some((c) => /녹화물.*50%/.test(c)));

  const custom = buildProposalData({ lecture: 'automation', org: 'a', customRate: '200,000' });
  assert.equal(custom.quote.ratePerHour, 200000);
  assert.equal(custom.quote.subtotal, 800000);
  assert.match(custom.quote.tierLabel, /개별 협의 단가/);
  assert.equal(quoteFor({ tier: 'pilot', hours: 1.5 }).subtotal, 270000);

  const pilotHtml = renderProposalHtml(buildProposalData({ lecture: 'talk', org: 'a', tier: 'pilot' }));
  assert.match(pilotHtml, /360,000원/);
  assert.match(pilotHtml, /후기·사례 공개에 동의/);
  for (const html of [pilotHtml, renderProposalHtml(pub)]) {
    assert.match(html, /부가세 별도/);
    assert.match(html, /최종 금액은 협의 확정/);
    assert.match(html, /원거리 교통비 실비/);
  }
});

test('하루 과정은 7시간으로 셈하고, 제안서와 보고서와 메일 모두 수업 뒤 2주 동안 질문을 받는다고 적는다', () => {
  const day = buildProposalData({ lecture: 'maker', org: '시험기관', audience: 'company', people: 12, duration: 'day' });
  const proposal = renderProposalHtml(day);
  assert.match(proposal, /<th>시간<\/th><td>하루 7시간 \(점심시간 별도\)<\/td>/, '첫 쪽 표도 홈페이지와 같은 시간');
  assert.match(proposal, /<th>시간<\/th><td colspan="2">7시간<\/td>/);
  assert.match(proposal, /강사료 합계\(제안 기준\)<\/th><td class="num" colspan="2">1,750,000원/);
  assert.match(day.durationNotes.join(' '), /청구 기준은 7시간/);
  const mail = buildLifecycleEmails({ org: '시험기관', lectureId: 'maker', date: '2027-03-02' }).emails.map((e) => e.text).join('\n');
  assert.match(mail, /수업 뒤 14일까지입니다/);
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [] });
  const sheetMail = ['D+1', 'D+14'].map((stage) => g.call(`buildEmail_('${stage}', { org: '시험기관', lectureId: 'maker', date: '2027-03-02' }, {})`).text).join('\n');
  const report = renderImpactReportHtml(buildImpactReport({ org: '시험기관', lectureId: 'maker', audience: 'company' }));
  for (const [name, text] of Object.entries({ 제안서: proposal, 안내메일: mail, 시트메일: sheetMail, 보고서: report })) {
    assert.ok(text.includes('수업 뒤 2주 동안 메일로 질문을 받습니다(수업 내용 범위 안에서 답합니다).'), `${name}의 질문 기간`);
    assert.ok(!/30일|6시간/.test(text), `${name}에 옛 기간이나 시간이 남았다`);
  }
});

/* 4 ─ CSV */

test('parseCsv: BOM, 따옴표, 쉼표, 칸 안 줄바꿈, 빈 행', () => {
  const csv = '﻿타임스탬프,기기,"가장 귀찮은 반복 업무"\r\n2027-01-01,노트북,"회의록, 정리"\r\n\r\n2027-01-02,"휴대폰","첫 줄\n둘째 줄 ""인용"""\n,,\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2);
  assert.deepEqual(Object.keys(rows[0]), ['타임스탬프', '기기', '가장 귀찮은 반복 업무']);
  assert.equal(rows[0]['가장 귀찮은 반복 업무'], '회의록, 정리');
  assert.equal(rows[1]['가장 귀찮은 반복 업무'], '첫 줄\n둘째 줄 "인용"');
  assert.equal(rows[1].기기, '휴대폰');
  assert.deepEqual(parseCsv(''), []);
});

/* 5 ─ 사전 점검 */

test('intake: 위험 신호 다섯(차단, 노트북 부족, 계정 미보유, 수준 격차, 정원 초과)', () => {
  const responses = [
    { 기기: '휴대폰만', 'AI 계정': '없음', 'AI 경험': '처음이에요', '보안 제한': '사내망에서 AI 차단', '가장 귀찮은 업무': '보고서 양식 맞추기' },
    { 기기: '휴대폰', 'AI 계정': '없음', 'AI 경험': '처음', '보안 제한': '', '가장 귀찮은 업무': '보고서 양식 맞추기.' },
    { 기기: '노트북', 'AI 계정': '있음', 'AI 경험': '업무에 자주 활용해요', '가장 귀찮은 업무': '주간 일정 공유' },
    { 기기: '노트북', 'AI 계정': '있음', 'AI 경험': '매일 활용', '가장 귀찮은 업무': '' },
  ];
  const s = analyzeIntake({ lectureId: 'maker', org: '시험 회사', responses, people: 20 });
  const codes = s.riskFlags.map((f) => f.code);
  for (const c of ['security_block', 'device_shortage', 'account_missing', 'level_gap', 'over_capacity']) assert.ok(codes.includes(c), c);
  assert.equal(s.total, 4);
  assert.equal(s.account.readyRate, 0.5);
  assert.deepEqual(s.devices, { laptop: 2, tablet: 0, phone: 2, none: 0, unknown: 0 });
  assert.equal(s.painPoints[0].text, '보고서 양식 맞추기');
  assert.equal(s.painPoints[0].count, 2);
  assert.match(s.aiPromptPack, /가상 예시/);
  assert.match(s.aiPromptPack, /전화번호, 이메일, 주민번호/);

  // talk는 휴대폰도 되는 강의라 휴대폰만으로는 노트북 부족이 아니다. 31명 이상이면 강사 시연이라 계정 신호도 없다.
  const talk = analyzeIntake({ lectureId: 'talk', responses: responses.slice(0, 2), people: 40 });
  assert.ok(!talk.riskFlags.some((f) => f.code === 'device_shortage'));
  assert.ok(!talk.riskFlags.some((f) => f.code === 'account_missing'));
  assert.ok(talk.riskFlags.some((f) => f.code === 'over_capacity' && /강사 시연/.test(f.action)));
});

test('intake: 만 14세 미만 · 학교 계정 미확인이면 개인 계정 실습 금지 신호', () => {
  const s = analyzeIntake({ lectureId: 'pilot', responses: [{ 연령: '만 13세', '학교 계정': '모름' }, { 연령: '만 15세', '학교 계정': '있음' }] });
  const f = s.riskFlags.find((x) => x.code === 'minor_or_school_account');
  assert.ok(f);
  assert.match(f.action, /개인 계정으로 AI를 쓰게 하지 않습니다/);
  const ok = analyzeIntake({ lectureId: 'pilot', responses: [{ 연령: '만 15세', '학교 계정': '있음' }] });
  assert.ok(!ok.riskFlags.some((x) => x.code === 'minor_or_school_account'));
});

test('intake: 이메일 · 전화번호 · 주민번호를 가리고 경고하며, 산출물에 원문이 남지 않는다', () => {
  assert.deepEqual(maskPii('연락 010-1234-5678, a.b@test.co.kr, 900101-1234567').kinds, ['주민등록번호', '전화번호', '이메일']);
  assert.equal(maskPii('2027-02-17 10시 30명').kinds.length, 0, '날짜와 인원은 가리지 않는다');
  const s = analyzeIntake({ lectureId: 'report', org: '시험', responses: [
    { '가장 귀찮은 업무': '김OO 010-1234-5678 에게 회신', 기대: 'me@example.com 로 자료 주세요' },
    { '반복 업무': '02-123-4567 고객 응대' },
  ] });
  assert.equal(s.piiWarnings.length, 3);
  const all = JSON.stringify(s) + renderIntakeChecklistMd(s) + renderIntakeChecklistHtml(s);
  assert.ok(!all.includes('010-1234-5678'));
  assert.ok(!all.includes('me@example.com'));
  assert.ok(!all.includes('02-123-4567'));
  assert.match(all, /\[전화번호 가림\]/);
  noExternal(renderIntakeChecklistHtml(s));
});

/* 6 ─ 보고서 집계 */

test('report: 2주 뒤 응답이 없으면 가짜 수치를 내지 않는다', () => {
  const rep = buildImpactReport({ org: 'a', lectureId: 'talk', reviews: [{ outputMade: 'x', consent: 'private' }], followups: [] });
  assert.equal(rep.followupCount, 0);
  assert.equal(rep.responseRate, null, '참석자 수가 없으면 응답률 없음');
  for (const k of ['stillUsingRate', 'medianSavedMinutes', 'avgSavedMinutes', 'estimatedWeeklyMinutesSaved']) assert.equal(rep[k], null, k);
  assert.equal(rep.timeNote, NO_FOLLOWUP_TEXT);
  const html = renderImpactReportHtml(rep);
  assert.match(html, new RegExp(NO_FOLLOWUP_TEXT));
  assert.ok(!/중앙값/.test(html));
  validHtml(html);
  noExternal(html);
});

test('report: 중앙값 · 평균 · 주당 합 · 응답률이 정확하고 시간이 늘어난 기록도 그대로 반영한다', () => {
  const rep = buildImpactReport({
    org: 'a', lectureId: 'report', attendees: 8,
    reviews: Array.from({ length: 6 }, () => ({ consent: 'private' })),
    followups: [
      { beforeMinutes: 20, afterMinutes: 8, weeklyUses: 5, stillUsing: true },
      { beforeMinutes: 40, afterMinutes: 25, stillUsing: '예' },
      { beforeMinutes: 15, afterMinutes: 18, weeklyUses: 2, stillUsing: false, blocker: '표가 깨짐' },
      { beforeMinutes: 0, afterMinutes: 5, stillUsing: true, blocker: '표가 깨짐' }, // before 0 → 시간 표본 아님
    ],
  });
  assert.equal(rep.timeSamples, 3);
  assert.equal(rep.medianSavedMinutes, 12);
  assert.equal(rep.avgSavedMinutes, 8);
  // 주당 횟수가 빈 기록(2번째)과 그만둔 기록(3번째)은 주당 합산에 넣지 않는다.
  assert.equal(rep.estimatedWeeklyMinutesSaved, 12 * 5);
  assert.equal(rep.weeklySamples, 1);
  assert.equal(rep.increasedCount, 1);
  assert.equal(rep.responseRate, 6 / 8);
  assert.equal(rep.followupResponseRate, 4 / 8);
  assert.equal(rep.stillUsingRate, 3 / 4);
  assert.deepEqual(rep.topBlockers[0], { text: '표가 깨짐', count: 2 });
  const even = buildImpactReport({ lectureId: 'talk', followups: [{ beforeMinutes: 30, afterMinutes: 20 }, { beforeMinutes: 30, afterMinutes: 10 }] });
  assert.equal(even.medianSavedMinutes, 15);
  const worse = buildImpactReport({ lectureId: 'talk', followups: [{ beforeMinutes: 10, afterMinutes: 15 }] });
  assert.equal(worse.avgSavedMinutes, -5);
  assert.match(renderImpactReportHtml(worse), /오히려 늘어난 기록/);
});

/* 7 ─ 공개 동의 */

test('report: 공개 동의를 엄격히 나눈다(private 미노출, 익명 실명 제거, 빈 이름의 named는 비공개)', () => {
  assert.equal(normalizeConsent(''), 'private');
  assert.equal(normalizeConsent('뭔가 이상한 값'), 'private');
  assert.equal(normalizeConsent('익명 공개'), 'anonymous');
  assert.equal(normalizeConsent('이름 공개'), 'named');
  assert.equal(normalizeConsent('공개 안 함'), 'private');
  const rep = buildImpactReport({
    org: XSS, lectureId: 'talk',
    reviews: [
      { outputMade: '비밀결과물P', helpfulAction: '비공개행동', consent: 'private', displayName: '비공개실명' },
      { outputMade: '익명결과물', consent: 'anonymous', displayName: '익명실명', role: '마케팅팀 실무자' },
      { outputMade: '역할없는익명', consent: 'anonymous' },
      { outputMade: '이름빈결과', consent: 'named', displayName: '  ' },
      { outputMade: `실명결과${XSS}`, consent: 'named', displayName: '가상 수강생 B', role: '총무팀' },
      { outputMade: '모름결과', consent: 'maybe' },
    ],
  });
  assert.equal(rep.publicReviews.length, 3);
  assert.deepEqual(rep.publicReviews.map((r) => r.label), ['영업·마케팅·홍보 실무자 (익명)', '수강생 (익명)', '가상 수강생 B · 총무팀']);
  assert.equal(rep.publicReviews[0].displayName, '');
  assert.equal(rep.consentCounts.private, 3);
  const md = renderPublicReviewPackMd(rep);
  const html = renderImpactReportHtml(rep);
  for (const out of [md, html]) {
    assert.ok(!out.includes('비밀결과물P'));
    assert.ok(!out.includes('비공개실명'));
    assert.ok(!out.includes('익명실명'));
    assert.ok(!out.includes('비공개행동'));
    assert.ok(!out.includes(XSS));
  }
  assert.ok(!md.includes('비밀결과물P'));
  assert.ok(!md.includes('이름빈결과'));
  assert.ok(!md.includes('모름결과'));
  assert.ok(!html.includes('가상 수강생 B'), '내부 보고서에는 이름을 싣지 않는다');
  assert.match(md, /가상 수강생 B · 총무팀/);
});

/* 8 ─ 안내 메일 */

test('lifecycle: 4단계 날짜가 윤년 · 월말 · 연말 경계에서 정확하다', () => {
  const dates = (date) => buildLifecycleEmails({ org: 'a', lectureId: 'talk', date }).emails.map((m) => m.sendDate);
  assert.deepEqual(dates('2028-03-01'), ['2028-02-23', '2028-02-29', '2028-03-02', '2028-03-15']);
  assert.deepEqual(dates('2027-02-28'), ['2027-02-21', '2027-02-27', '2027-03-01', '2027-03-14']);
  assert.deepEqual(dates('2027-12-25'), ['2027-12-18', '2027-12-24', '2027-12-26', '2028-01-08']);
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.throws(() => buildLifecycleEmails({ org: 'a', lectureId: 'talk', date: '2027-02-29' }), /date/);
  const m = buildLifecycleEmails({ org: 'a', lectureId: 'talk', date: '2027-03-02' });
  assert.deepEqual(m.emails.map((e) => e.stage), ['D-7', 'D-1', 'D+1', 'D+14']);
  assert.deepEqual(m.emails.map((e) => e.column), ['sent_d7', 'sent_d1', 'sent_d1_followup', 'sent_d14']);
});

test('lifecycle: 강사 시연 · 학교 교사 경유 · 후기와 시간 기록 링크가 반영되고 HTML이 안전하다', () => {
  const demo = buildLifecycleEmails({ org: XSS, lectureId: 'talk', date: '2027-03-02', people: 60,
    formUrls: { intake: 'https://forms.gle/i', review: 'https://forms.gle/r', followup: 'javascript:alert(1)' } });
  assert.equal(demo.isDemo, true);
  const [d7, d1, p1, p14] = demo.emails;
  assert.match(d1.text, /따로 준비할 것이 없습니다/);
  assert.match(d1.text, /강사 시연으로 진행합니다/);
  assert.match(d7.text, /https:\/\/forms\.gle\/i/);
  assert.match(p1.text, /https:\/\/forms\.gle\/r/);
  assert.match(p1.text, /고르지 않으면 비공개/);
  assert.match(p14.text, /https:\/\/synk\.im\/shift\/ai-one-task/);
  assert.ok(!p14.text.includes('javascript:'), 'https가 아닌 링크는 넣지 않는다');
  for (const e of demo.emails) assert.ok(!e.html.includes(XSS));
  assert.match(p1.text, /2주 동안 메일로 질문/);

  const school = buildLifecycleEmails({ org: '시험중학교', lectureId: 'literacy', audience: 'school', date: '2027-03-02' });
  assert.equal(school.school, true);
  assert.match(school.emails[2].text, /담당 교사를 통해서만/);
  assert.match(school.emails[1].text, /만 14세 미만 학생은 AI를 직접 쓰지 않습니다/);
  const report = buildLifecycleEmails({ org: 'a', lectureId: 'report', date: '2027-03-02', people: 10 });
  assert.match(report.emails[1].text, /비어 있는 조직 보고서 양식/);
});

/* 9 ─ Apps Script */

test('ShiftOps.gs: 문법, 핵심 함수, DRAFT 기본값, 멱등 칸, 바깥 호출 없음, data.mjs와 맞음', () => {
  const src = fs.readFileSync(GAS_PATH, 'utf8');
  assert.doesNotThrow(() => new vm.Script(src, { filename: 'ShiftOps.gs' }));
  for (const fn of ['setupShiftOps', 'runDailyShiftEmails', 'installDailyTrigger', 'escHtml_', 'buildEmail_']) assert.match(src, new RegExp(`function ${fn}\\(`), fn);
  assert.match(src, /var SEND_MODE = 'DRAFT';/);
  assert.match(src, /GmailApp\.createDraft\(/);
  assert.match(src, /if \(SEND_MODE === 'SEND'\) \{/);
  // 새 메일은 발송 칸이 완전히 비어 있을 때만 보낸다(단일 상태 규칙).
  assert.match(src, /if \(mark === ''\) \{\s+var mail = buildEmail_\(/);
  assert.equal((src.match(/GmailApp\.sendEmail\(/g) || []).length, 1, '새 메일을 보내는 곳은 한 군데');
  for (const c of ['sent_d7', 'sent_d1', 'sent_d1_followup', 'sent_d14']) assert.match(src, new RegExp(`'${c}'`));
  for (const s of ['일정', '사전점검_응답', '직후후기_응답', 'D14적용도_응답']) assert.match(src, new RegExp(`'${s}'`));
  assert.match(src, /status !== '확정' && status !== '완료'\) continue/);
  assert.match(src, /isEmail_\(to\)/);
  assert.match(src, /LockService/);
  assert.ok(!/UrlFetchApp|eval\(|new Function/.test(src), '바깥 호출 · 동적 실행 없음');
  assert.equal(syncGas({ write: false }).inSync, true, 'node tools/shift-ops/cli.mjs gas --write로 맞춘다');


  // 실제로 돌려 본다: 가짜 Apps Script 전역으로 오늘이 D-1인 확정 건 하나만 초안이 되는지.
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [
    ['확정', '가상기관', '김가상', 'edu@example.com', 'talk', 'company', '2h', 20, '2027-03-02', '', '', '', '', '', 'A1', ''],
    ['확정', '가상기관2', '', 'edu2@example.com', 'report', 'company', '2h', 10, '2027-03-02', '', '', '초안(2027-03-02) 2027-03-01 08:00', '', '', 'A2', ''],
    ['문의', '가상기관3', '', 'edu3@example.com', 'talk', 'company', '2h', 10, '2027-03-02', '', '', '', '', '', 'A3', ''],
    ['확정', '가상기관4', '', '', 'talk', 'company', '2h', 10, '2027-03-02', '', '', '', '', '', 'A4', ''],
  ] });
  const result = g.run();
  assert.equal(result.done, 1);
  assert.equal(g.drafts.length, 1);
  assert.equal(g.sent.length, 0, 'DRAFT 모드에서는 보내지 않는다');
  assert.equal(g.drafts[0][0], 'edu@example.com');
  assert.equal(g.drafts[0][1], '[SYNK SHIFT] 2027-03-02 1번 「비개발자가 AI 셋과 일하는 법」 수업 준비물 안내');
  assert.ok(!/내일|어제|일주일 전/.test(g.drafts[0][1] + g.drafts[0][2]), '발송 시점에 따라 틀어지는 날짜 말이 없다');
  assert.equal(g.cell('A1', 'sent_d1'), '초안(2027-03-02) 2027-03-01 09:00');
  assert.equal(result.errors.length, 1, '이메일이 빈 확정 건은 오류로 남는다');
  assert.match(g.cell('A4', '상태메모'), /이메일/);
});

/* 9-1 ─ Apps Script 가짜 실행기 */

const GAS_HEADERS = ['상태', '기관', '담당자', '담당자_이메일', '과정', '대상', '시간', '인원', '강의일', '메모', 'sent_d7', 'sent_d1', 'sent_d1_followup', 'sent_d14', '일정ID', '상태메모'];

/** 가짜 구글 폼. 문항은 제목 · 종류 · 필수 여부 · 보기를 기억한다. */
function fakeForm(id, items = []) {
  const mkItem = (kind, init = {}) => ({
    kind, title: '', required: false, choices: null, ...init,
    getTitle() { return this.title; }, setTitle(t) { this.title = t; return this; },
    getType() { return { text: 'TEXT', para: 'PARAGRAPH_TEXT', date: 'DATE', list: 'LIST' }[this.kind] ?? 'MULTIPLE_CHOICE'; },
    asTextItem() { return this; }, asListItem() { return this; },
    setRequired(v) { this.required = v; return this; }, setChoiceValues(v) { this.choices = v; return this; },
  });
  const form = {
    id, items: items.map((it) => mkItem(it.kind, it)),
    getId: () => id, getItems() { return this.items; }, getPublishedUrl: () => `https://docs.google.com/forms/d/${id}/viewform`,
    setDescription() { return this; }, setCollectEmail() { return this; }, setDestination() { return this; },
    addTextItem() { const it = mkItem('text'); this.items.push(it); return it; },
    addParagraphTextItem() { const it = mkItem('para'); this.items.push(it); return it; },
    addMultipleChoiceItem() { const it = mkItem('choice'); this.items.push(it); return it; },
    addDateItem() { const it = mkItem('date'); this.items.push(it); return it; },
    addListItem() { const it = mkItem('list'); this.items.push(it); return it; },
  };
  return form;
}

/**
 * ShiftOps.gs를 가짜 Apps Script 전역에서 돌린다. formatDate는 넘겨받은 Date를 실제로 한국 시간(+9h)으로 바꾼다.
 * forms: { 폼ID: fakeForm }, sheets: 일정 말고 더 있는 시트([{ name, formUrl }]), draftStore: DRAFT와 SEND 실행이 함께 보는 Gmail 초안함.
 */
function gasHarness({ now, rows, mode = 'DRAFT', headers = GAS_HEADERS, props = {}, failSetValue = null, failSetProperty = null, onDeliver = null, onSetValue = null,
  forms = {}, sheets = [], draftStore = new Map() }) {
  let src = fs.readFileSync(GAS_PATH, 'utf8');
  if (mode === 'SEND') src = src.replace("var SEND_MODE = 'DRAFT';", "var SEND_MODE = 'SEND';");
  const NOW = Date.parse(`${now}:00+09:00`);
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(NOW); }
    static now() { return NOW; }
  }
  const data = [headers.slice(), ...rows.map((r) => r.slice())];
  const drafts = []; const sent = []; const store = { ...props };
  let uuid = 0;
  let draftSeq = draftStore.size;
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (data[r - 1 + i] ?? [])[c - 1 + j] ?? '')),
    setValue(v) {
      if (failSetValue && failSetValue(r, c, v)) throw new Error('시트 기록 실패(시험)');
      while (data.length < r) data.push([]);
      data[r - 1][c - 1] = v;
      if (onSetValue) onSetValue(r, c, v, data);
      return this;
    },
    setValues(vals) {
      vals.forEach((row, i) => row.forEach((v, j) => { while (data.length < r + i) data.push([]); data[r - 1 + i][c - 1 + j] = v; }));
      return this;
    },
    setFontWeight() { return this; }, setDataValidation() { return this; }, setNote() { return this; }, setNumberFormat() { return this; },
  });
  const sheet = {
    getName: () => '일정', getFormUrl: () => null, setFrozenRows() {},
    getLastRow: () => data.length,
    getLastColumn: () => Math.max(...data.map((r) => r.length)),
    getRange: range,
  };
  const extra = sheets.map((x) => ({ name: x.name, getName() { return this.name; }, setName(n) { this.name = n; }, getFormUrl: () => x.formUrl ?? null, getLastRow: () => x.lastRow ?? 1, getLastColumn: () => x.lastCol ?? 3 }));
  const ss = {
    getId: () => 'SHEET1',
    getSheets: () => [sheet, ...extra],
    getSheetByName: (n) => (n === '일정' ? sheet : extra.find((x) => x.name === n) ?? null),
    insertSheet: () => { throw new Error('시험에서는 일정 시트를 새로 만들지 않는다'); },
    deleteSheet: (x) => extra.splice(extra.indexOf(x), 1),
  };
  const fmt = (d, tz, f) => {
    assert.equal(tz, 'Asia/Seoul');
    const k = new RealDate(d.getTime() + 9 * 3600 * 1000).toISOString();
    if (f === 'yyyy-MM-dd') return k.slice(0, 10);
    if (f === 'yyyy-MM-dd HH:mm') return `${k.slice(0, 10)} ${k.slice(11, 16)}`;
    if (f === 'yyMMdd') return k.slice(2, 4) + k.slice(5, 7) + k.slice(8, 10);
    if (f === 'yyyyMMdd') return k.slice(0, 4) + k.slice(5, 7) + k.slice(8, 10);
    throw new Error(`시험에 없는 형식: ${f}`);
  };
  const draftObj = (id) => ({
    getId: () => id,
    getMessage: () => ({ getTo: () => draftStore.get(id).to }),
    send: () => { const d = draftStore.get(id); if (onDeliver) onDeliver([d.to, d.subject, d.text], data); sent.push([d.to, d.subject, d.text, { fromDraft: true }]); draftStore.delete(id); },
  });
  const ctx = {
    Date: FakeDate,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss, flush: () => {},
      newDataValidation: () => ({ requireValueInList() { return this; }, build: () => ({}) }),
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => store[k] ?? null,
      setProperty: (k, v) => { if (failSetProperty && failSetProperty(k, v)) throw new Error('속성 저장 실패(시험)'); store[k] = v; },
      deleteProperty: (k) => { delete store[k]; },
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    GmailApp: {
      createDraft: (...a) => {
        if (onDeliver) onDeliver(a, data);
        drafts.push(a);
        const id = `DRAFT${++draftSeq}`;
        draftStore.set(id, { to: a[0], subject: a[1], text: a[2] });
        return draftObj(id);
      },
      getDraft: (id) => { if (!draftStore.has(id)) throw new Error('초안이 없습니다(시험)'); return draftObj(id); },
      sendEmail: (...a) => { if (onDeliver) onDeliver(a, data); sent.push(a); },
    },
    FormApp: {
      DestinationType: { SPREADSHEET: 'SPREADSHEET' }, ItemType: { TEXT: 'TEXT', LIST: 'LIST', DATE: 'DATE' },
      openById: (id) => { if (!forms[id]) throw new Error('폼이 없습니다(시험)'); return forms[id]; },
      create: () => { const id = `NEWFORM${Object.keys(forms).length + 1}`; forms[id] = fakeForm(id); extra.push({ name: '설문지 응답 시트', getName() { return this.name; }, setName(n) { this.name = n; }, getFormUrl: () => `https://docs.google.com/forms/d/${id}/edit`, getLastRow: () => 1, getLastColumn: () => 3 }); return forms[id]; },
    },
    Utilities: { formatDate: fmt, getUuid: () => `${String(++uuid).padStart(8, '0')}-aaaa-bbbb-cccc-dddddddddddd` },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const colOf = (h) => data[0].indexOf(h);
  return {
    data, drafts, sent, store, ctx, forms, draftStore, extra,
    run: () => vm.runInContext('runDailyShiftEmails()', ctx),
    setup: () => vm.runInContext('setupShiftOps()', ctx),
    call: (code) => vm.runInContext(code, ctx),
    cell: (id, h) => { const row = data.find((r) => r[colOf('일정ID')] === id); return row ? row[colOf(h)] ?? '' : undefined; },
    byOrg: (org, h) => { const row = data.find((r) => r[colOf('기관')] === org); return row ? row[colOf(h)] ?? '' : undefined; },
    setNow: (n) => { const t = Date.parse(`${n}:00+09:00`); FakeDate.now = () => t; ctx.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t); } static now() { return t; } }; },
  };
}

const gasRow = (id, { status = '확정', email = 'edu@example.com', lecture = 'talk', date = '2027-03-02', org = `기관${id}`, sent = ['', '', '', ''] } = {}) =>
  [status, org, '', email, lecture, 'company', '2h', 10, date, '', ...sent, id, ''];

test('GAS CA12: 가짜 formatDate는 받은 Date를 한국 시간으로 바꾸고, Date 객체 강의일도 한국 날짜로 읽는다', () => {
  // 2027-03-01 15:00Z = 2027-03-02 00:00 KST. 시트가 자정 KST 날짜 객체를 주는 경우.
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('D1', { date: new Date('2027-03-01T15:00:00Z') })] });
  assert.equal(g.call("ymdKst_(new Date(Date.UTC(2027, 1, 28, 15, 0)))"), '2027-03-01');
  const r = g.run();
  assert.equal(r.done, 1, 'D-1 창');
  assert.equal(g.cell('D1', 'sent_d1'), '초안(2027-03-02) 2027-03-01 09:00');
});

test('GAS GA13: 없는 날짜(2027-02-29)는 거절하고 오류로 남긴다', () => {
  const g = gasHarness({ now: '2027-02-28T09:00', rows: [gasRow('X1', { date: '2027-02-29' }), gasRow('X2', { date: '2027-03-01' })] });
  assert.equal(g.call("cellYmd_('2027-02-29')"), '');
  assert.equal(g.call("cellYmd_('2028-02-29')"), '2028-02-29');
  assert.equal(g.call("cellYmd_('2027-13-01')"), '');
  const r = g.run();
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].error, /강의일/);
  assert.match(g.cell('X1', '상태메모'), /강의일/);
  assert.equal(r.done, 1, '뒤 줄(X2)은 막히지 않는다');
});

test('GAS CA4 · GA11: 「완료」는 수업 뒤 단계만, 보낼 창 안이면 하루 이틀 늦어도 따라잡는다', () => {
  // 강의일 03-02. 오늘 03-05 → D+1 창(03-03~03-09). 완료 상태라도 D+1은 보낸다.
  const g = gasHarness({ now: '2027-03-05T09:00', rows: [gasRow('C1', { status: '완료' }), gasRow('C2', { status: '취소' }), gasRow('C3', { status: '문의' })] });
  let r = g.run();
  assert.equal(r.done, 1);
  assert.match(g.drafts[0][1], /3문항 후기/);
  // 완료 상태에서 D-7 · D-1 창이면 보내지 않는다.
  const pre = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('C4', { status: '완료' })] });
  assert.equal(pre.run().done, 0);
  // 창 경계: D-7 창은 date-7 ~ date-2, D-1은 date-1 ~ date, D+14는 +14 ~ +28.
  const cases = [['2027-02-22', 0], ['2027-02-23', 1], ['2027-02-28', 1], ['2027-03-01', 1], ['2027-03-02', 1], ['2027-03-10', 0], ['2027-03-16', 1], ['2027-03-30', 1], ['2027-03-31', 0]];
  for (const [day, want] of cases) {
    const h = gasHarness({ now: `${day}T09:00`, rows: [gasRow('W')] });
    assert.equal(h.run().done, want, day);
  }
  const h = gasHarness({ now: '2027-02-28T09:00', rows: [gasRow('W')] });
  h.run();
  // 02-28은 D-7 창의 끝(date-2)이어도 제목은 강의일(절대 날짜)로만 쓴다.
  assert.equal(h.drafts[0][1], '[SYNK SHIFT] 기관W 2027-03-02 1번 「비개발자가 AI 셋과 일하는 법」 사전 안내와 환경 점검 부탁');
  assert.ok(!/일주일 전|일 전|남아/.test(h.drafts[0][1] + h.drafts[0][2]));
  r = h.run();
  assert.equal(r.done, 0, '같은 날 다시 돌려도 초안을 또 만들지 않는다');
});

test('GAS GA12: DRAFT 뒤 SEND로 바꾸면 보내고, 강의일이 바뀌면 다시 보내지 않고 확인필요를 남긴다', () => {
  const draft = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('M1')] });
  draft.run();
  const mark = draft.cell('M1', 'sent_d1');
  assert.equal(mark, '초안(2027-03-02) 2027-03-01 09:00');
  // 같은 날 SEND로 바꾼다. 초안 기록이 있어도 실제 발송은 아직이므로 저장해 둔 그 초안을 보낸다.
  const send = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('M1', { sent: ['', mark, '', ''] })], props: draft.store, draftStore: draft.draftStore });
  let r = send.run();
  assert.equal(r.done, 1);
  assert.equal(send.sent.length, 1);
  assert.equal(send.sent[0][3].fromDraft, true);
  assert.equal(send.cell('M1', 'sent_d1'), '보냄(2027-03-02) 2027-03-01 10:00');
  r = send.run();
  assert.equal(r.done, 0, 'SEND에서 보냄 기록이 있으면 건너뜀');
  // DRAFT로 되돌려도 이미 보낸 단계는 초안을 만들지 않는다.
  const back = gasHarness({ now: '2027-03-01T11:00', rows: [gasRow('M1', { sent: ['', send.cell('M1', 'sent_d1'), '', ''] })] });
  assert.equal(back.run().done, 0);
  // 강의일을 03-09로 미뤄도 다른 날짜의 보냄 기록이 남아 있으면 새로 보내지 않고 확인필요를 남긴다.
  const moved = gasHarness({ now: '2027-03-08T09:00', mode: 'SEND', rows: [gasRow('M1', { date: '2027-03-09', sent: ['', send.cell('M1', 'sent_d1'), '', ''] })], props: send.store });
  r = moved.run();
  assert.equal(r.done, 0);
  assert.equal(moved.sent.length, 0);
  assert.equal(moved.cell('M1', 'sent_d1'), '보냄(2027-03-02) 2027-03-01 10:00', '발송 칸은 그대로');
  assert.match(moved.cell('M1', '상태메모'), /확인필요\(D-1\): 기존 기록\(보냄\(2027-03-02\) 2027-03-01 10:00\)이 있으나/);
  // 운영자가 칸을 비우면 새 강의일로 보낸다.
  const cleared = gasHarness({ now: '2027-03-08T09:30', mode: 'SEND', rows: [gasRow('M1', { date: '2027-03-09' })], props: send.store });
  assert.equal(cleared.run().done, 1);
  assert.equal(cleared.cell('M1', 'sent_d1'), '보냄(2027-03-09) 2027-03-08 09:30');
});

test('GAS GA10 · GA22: 실행 중 시트가 정렬돼도 일정ID로 줄을 찾아 기록하고, 시트 기록이 실패해도 다시 보내지 않는다', () => {
  // 첫 메일을 만든 직후 누군가 시트를 기관 이름 역순으로 정렬한다.
  let sorted = false;
  const g = gasHarness({
    now: '2027-03-01T09:00',
    rows: [gasRow('R1', { org: '가' }), gasRow('R2', { org: '나', email: 'two@example.com' })],
    onDeliver: (_a, data) => { if (!sorted) { sorted = true; const body = data.splice(1); body.reverse(); data.push(...body); } },
  });
  const r = g.run();
  assert.equal(r.done, 2);
  assert.equal(g.drafts[0][0], 'edu@example.com');
  assert.match(g.cell('R1', 'sent_d1'), /^초안\(2027-03-02\)/);
  assert.match(g.cell('R2', 'sent_d1'), /^초안\(2027-03-02\)/);
  assert.equal(g.data[1][14], 'R2', '정렬이 실제로 일어났다');

  // 일정ID가 없는 줄은 자동으로 붙인다.
  const auto = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('')] });
  auto.run();
  assert.match(auto.data[1][14], /^S270301-/);

  // GmailApp 성공 뒤 setValue가 실패해도 다음 실행에서 다시 보내지 않는다(SEND 모드).
  const fail = gasHarness({ now: '2027-03-01T09:00', mode: 'SEND', rows: [gasRow('F1')], failSetValue: (row, col, v) => /^보냄/.test(String(v)) });
  let res = fail.run();
  assert.equal(fail.sent.length, 1);
  assert.equal(res.done, 0);
  assert.equal(res.errors.length, 1);
  assert.equal(fail.cell('F1', 'sent_d1'), '', '시트 기록은 실패했다');
  assert.ok(fail.store['sent:F1:D-1:2027-03-02:SEND'], '속성에는 보낸 기록이 남았다');
  const again = gasHarness({ now: '2027-03-01T09:30', mode: 'SEND', rows: [gasRow('F1')], props: fail.store });
  res = again.run();
  assert.equal(again.sent.length, 0, '두 번 보내지 않는다');
  assert.equal(again.cell('F1', 'sent_d1'), fail.store['sent:F1:D-1:2027-03-02:SEND'], '빠진 시트 기록을 채운다');
});

test('GAS CA5: 과정 id 오타 · Gmail 예외가 난 줄은 상태메모에 남기고 다음 줄을 계속 처리한다', () => {
  let n = 0;
  const g = gasHarness({
    now: '2027-03-01T09:00',
    rows: [gasRow('E1', { lecture: 'tlak' }), gasRow('E2'), gasRow('E3')],
    onDeliver: () => { n++; if (n === 1) throw new Error('Gmail 한도 초과(시험)'); },
  });
  const r = g.run();
  assert.equal(r.errors.length, 2);
  assert.match(g.cell('E1', '상태메모'), /과정 id/);
  assert.match(g.cell('E2', '상태메모'), /Gmail 한도/);
  assert.equal(g.cell('E2', 'sent_d1'), '');
  assert.equal(r.done, 1);
  assert.match(g.cell('E3', 'sent_d1'), /^초안/);
});

test('GAS GA7 · GA16 · GA1 · GA4: 값이 있는 시트는 지우지 않고, 폼에 강의일 · 학교 계정 · 직무 객관식이 있다', () => {
  const src = fs.readFileSync(GAS_PATH, 'utf8');
  assert.ok(!/getLastRow\(\) <= 1/.test(src));
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [] });
  const mk = (name, { lastRow = 0, lastCol = 0, formUrl = null } = {}) => ({ name, getName() { return this.name; }, setName(n) { this.name = n; }, getLastRow: () => lastRow, getLastColumn: () => lastCol, getFormUrl: () => formUrl });
  const run = (sheets) => {
    const deleted = [];
    const ss = { getSheets: () => sheets, getSheetByName: (n) => sheets.find((x) => x.name === n) ?? null, deleteSheet: (x) => { deleted.push(x.name); sheets.splice(sheets.indexOf(x), 1); } };
    g.ctx.__ss = ss;
    const name = g.call("linkResponseSheet_(__ss, { getId: function () { return 'FORM1'; } }, '직후후기_응답')");
    return { name, deleted, sheets };
  };
  // 머리 한 줄만 있는 시트(lastRow 1)도 값이 있으니 지우지 않는다.
  let out = run([mk('직후후기_응답', { lastRow: 1, lastCol: 3 }), mk('설문지 응답 시트1', { formUrl: 'https://docs.google.com/forms/d/FORM1/edit' })]);
  assert.deepEqual(out.deleted, []);
  assert.equal(out.name, '직후후기_응답_20270301');
  out = run([mk('직후후기_응답', { lastRow: 1, lastCol: 3 }), mk('직후후기_응답_20270301', { lastRow: 4 }), mk('설문지 응답 시트1', { formUrl: 'https://docs.google.com/forms/d/FORM1/edit' })]);
  assert.equal(out.name, '직후후기_응답_20270301_2');
  // 완전히 빈 시트만 대체한다.
  out = run([mk('직후후기_응답'), mk('설문지 응답 시트1', { formUrl: 'https://docs.google.com/forms/d/FORM1/edit' })]);
  assert.deepEqual(out.deleted, ['직후후기_응답']);
  assert.equal(out.name, '직후후기_응답');
  assert.match(src, /props\.setProperty\('sheet_' \+ f\.key, linked\)/);
  assert.match(src, /응답 시트: 수업 직후 후기/);

  // 폼 문항
  const items = [];
  const item = (kind) => { const it = { kind, setTitle(t) { this.title = t; return this; }, setRequired() { return this; }, setChoiceValues(v) { this.choices = v; return this; } }; items.push(it); return it; };
  const form = { setDescription() {}, addTextItem: () => item('text'), addParagraphTextItem: () => item('para'), addMultipleChoiceItem: () => item('choice'), addDateItem: () => item('date'), addListItem: () => item('list') };
  g.ctx.__form = form;
  for (const fn of ['buildReviewForm_', 'buildFollowupForm_', 'buildIntakeForm_']) {
    items.length = 0;
    g.call(`${fn}(__form)`);
    assert.ok(items.some((x) => x.title === '강의일' && x.kind === 'date'), `${fn}: 강의일 달력`);
    assert.ok(items.some((x) => x.title === '기관 이름'), `${fn}: 기관 이름`);
    if (fn === 'buildReviewForm_') {
      const role = items.find((x) => /^직무/.test(x.title));
      assert.equal(role.kind, 'choice');
      assert.deepEqual([...role.choices], ['경영·기획·인사·총무', '영업·마케팅·홍보', '운영·물류·CS', '재무·회계·법무', '연구·개발·IT', '교사·교육 담당', '대표·임원', '기타 직무']);
      for (const c of role.choices) assert.notEqual(sanitizeAnonymousRole(c), undefined);
    }
    if (fn === 'buildIntakeForm_') {
      const sch = items.find((x) => /학교 관리 계정/.test(x.title));
      assert.deepEqual([...sch.choices], ['예', '아니요', '모르겠음', '해당 없음']);
    }
  }
});

test('GAS GA18: D-1 메일이 pilot(학교 계정 직접 실습)과 literacy(계정 없이)를 lifecycle.mjs와 같은 글로 나눈다', () => {
  const src = fs.readFileSync(GAS_PATH, 'utf8');
  assert.ok(src.includes(`var SCHOOL_D1_DIRECT = '${SCHOOL_D1_DIRECT}';`));
  assert.ok(src.includes(`var SCHOOL_D1_NO_ACCOUNT = '${SCHOOL_D1_NO_ACCOUNT}';`));
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [] });
  const pilot = g.call("buildEmail_('D-1', { org: 'a', lectureId: 'pilot', date: '2027-03-02', audience: 'school' }, {})");
  assert.ok(pilot.text.includes(SCHOOL_D1_DIRECT));
  assert.ok(!pilot.text.includes('개인 계정 없이'));
  const lit = g.call("buildEmail_('D-1', { org: 'a', lectureId: 'literacy', date: '2027-03-02', audience: 'school' }, {})");
  assert.ok(lit.text.includes(SCHOOL_D1_NO_ACCOUNT));
  const p = buildLifecycleEmails({ org: 'a', lectureId: 'pilot', date: '2027-03-02' });
  assert.ok(p.emails[1].text.includes(SCHOOL_D1_DIRECT));
  assert.match(p.emails[1].text, /학교 관리 계정 또는 나이 조건을 확인한 계정/, '주최 측 준비물과 같은 계정을 말한다');
  const l = buildLifecycleEmails({ org: 'a', lectureId: 'literacy', audience: 'school', date: '2027-03-02' });
  assert.ok(l.emails[1].text.includes(SCHOOL_D1_NO_ACCOUNT));
});

test('gas GA23 · CA13: CRLF 사본도 같다고 보고, --write는 원래 줄 끝을 지킨다', () => {
  const dir = tmp();
  try {
    const lf = fs.readFileSync(GAS_PATH, 'utf8').replace(/\r\n/g, '\n');
    const crlfFile = path.join(dir, 'crlf.gs');
    fs.writeFileSync(crlfFile, lf.replace(/\n/g, '\r\n'));
    assert.equal(syncGas({ file: crlfFile }).inSync, true);
    const stale = lf.replace('"capacity": 30,', '"capacity": 31,');
    fs.writeFileSync(crlfFile, stale.replace(/\n/g, '\r\n'));
    const r = syncGas({ file: crlfFile, write: true });
    assert.equal(r.written, true);
    const after = fs.readFileSync(crlfFile, 'utf8');
    assert.ok(after.includes('"capacity": 30,\r\n'));
    assert.ok(!/[^\r]\n/.test(after), '모든 줄 끝이 CRLF');
    const lfFile = path.join(dir, 'lf.gs');
    fs.writeFileSync(lfFile, stale);
    syncGas({ file: lfFile, write: true });
    assert.ok(!fs.readFileSync(lfFile, 'utf8').includes('\r'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(runCli(['gas', '--check']).status, 0);
});

/* 10 ─ CLI */

test('cli: 잘못된 인자와 보호 폴더에는 종료 코드 1과 한글 오류', () => {
  const dir = tmp();
  try {
    const cases = [
      ['nope'],
      ['proposal', '--org', 'a', '--out', dir],
      ['proposal', '--lecture', 'talk', '--org', 'a', '--out', dir, '--people', '0'],
      ['proposal', '--lecture', 'talk', '--org'],
      ['proposal', '--lecture', 'talk', '--org', 'a', '--out', path.join(ROOT, 'experiences', 'shift-lectures', 'x')],
      ['intake', '--lecture', 'talk', '--org', 'a', '--in', path.join(dir, 'none.csv'), '--out', dir],
      ['gas'],
    ];
    for (const args of cases) {
      const r = runCli(args);
      assert.equal(r.status, 1, args.join(' '));
      assert.match(r.stderr, /^오류: .*[가-힣]/, args.join(' '));
    }
    assert.equal(runCli(['--help']).status, 0);
    assert.match(runCli(['--help']).stdout, /proposal/);
    assert.ok(!safeName('../../etc/passwd').includes('..'));
    assert.ok(!/[\\/]/.test(safeName('a/b\\c')));
    assert.ok(!fs.existsSync(path.join(ROOT, 'experiences', 'shift-lectures', 'x')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli: intake · report · emails가 CSV를 읽어 파일을 만든다', () => {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, 'in.csv'), '﻿타임스탬프,기기,AI 계정,AI 경험,가장 귀찮은 반복 업무\n1,노트북,있음,처음이에요,"회의록, 정리"\n');
    fs.writeFileSync(path.join(dir, 'rv.json'), JSON.stringify([{ outputMade: 'x', consent: '익명 공개', role: '총무팀' }]));
    let r = runCli(['intake', '--lecture', 'report', '--org', '시험', '--in', path.join(dir, 'in.csv'), '--out', path.join(dir, 'o')]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(path.join(dir, 'o', '사전점검_시험_report.md'), 'utf8'), /회의록, 정리/);
    r = runCli(['report', '--lecture', 'report', '--org', '시험', '--reviews', path.join(dir, 'rv.json'), '--out', path.join(dir, 'o')]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(path.join(dir, 'o', '공개후기_시험_report.md'), 'utf8'), /경영·기획·인사·총무 실무자 \(익명\)/);
    assert.match(fs.readFileSync(path.join(dir, 'o', 'D14보고서_시험_report.html'), 'utf8'), new RegExp(NO_FOLLOWUP_TEXT));
    r = runCli(['emails', '--lecture', 'report', '--org', '시험', '--date', '2027-03-02', '--out', path.join(dir, 'o')]);
    assert.equal(r.status, 0, r.stderr);
    const mail = JSON.parse(fs.readFileSync(path.join(dir, 'o', '안내메일_시험_report_2027-03-02.json'), 'utf8'));
    assert.equal(mail.emails.length, 4);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli demo: 가상 예시 산출물을 한 번에 만들고 모두 「가상 예시」가 붙는다', () => {
  const dir = tmp();
  try {
    const out = path.join(dir, 'demo', 'nested');
    const r = runCli(['demo', '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    const files = fs.readdirSync(out).sort();
    const S = '한빛물류(가상 예시)_talk_2027-02-17';
    const want = [`D14보고서_${S}.html`, `D14보고서_${S}.확인.md`, `공개후기_${S}.md`, `사전점검_${S}.html`, `사전점검_${S}.json`, `사전점검_${S}.md`,
      `안내메일_${S}.json`, `안내메일_${S}.txt`, `제안서_${S}.html`];
    assert.deepEqual(files, want.sort());
    assert.ok(!files.some((f) => f.endsWith('.tmp')));
    for (const f of files) {
      const text = fs.readFileSync(path.join(out, f), 'utf8');
      assert.match(text, /가상 예시/, f);
      assert.ok(!text.includes('demo@example.com'), `${f}: 데모 이메일은 가려져야 한다`);
      if (f.endsWith('.html')) { validHtml(text); noExternal(text); assert.match(text, /class="sample-banner"/); }
    }
    const mail = JSON.parse(fs.readFileSync(path.join(out, `안내메일_${S}.json`), 'utf8'));
    assert.ok(mail.emails.every((m) => m.subject.startsWith('[가상 예시]')));
    const pack = fs.readFileSync(path.join(out, `공개후기_${S}.md`), 'utf8');
    assert.ok(!pack.includes('공개 안 됨 확인용'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** Chrome이 만든 PDF의 쪽수(/Type /Pages 사전의 /Count). */
function pdfPages(file) {
  const t = fs.readFileSync(file).toString('latin1');
  const m = t.match(/\/Type\s*\/Pages\b[\s\S]{0,300}?\/Count\s+(\d+)/) || t.match(/\/Count\s+(\d+)[\s\S]{0,300}?\/Type\s*\/Pages\b/);
  assert.ok(m, `${file}: 쪽수를 읽지 못했다`);
  return Number(m[1]);
}

test('PDF: 브라우저가 없으면 분명한 안내를 돌려준다', () => {
  const dir = tmp();
  try {
    const html = path.join(dir, 'a.html');
    fs.writeFileSync(html, htmlDocument({ title: 't', body: `<section class="page"><h1>${esc('시험 <b>')}</h1></section>` }));
    const none = renderPdfFromHtml(html, path.join(dir, 'x.pdf'), { browser: null });
    assert.equal(none.ok, false);
    assert.match(none.error, /Chrome이나 Edge를 찾지 못했습니다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PDF GA24: 실제 Chrome/Edge로 구우면 제안서는 정확히 3쪽, D+14 보고서는 정확히 1쪽', { timeout: 300000 }, (t) => {
  if (!findBrowser()) { t.skip('Chrome이나 Edge가 없어 실제 PDF 쪽수를 확인하지 못했습니다(CHROME_PATH로 지정 가능).'); return; }
  const dir = tmp();
  try {
    const r = runCli(['demo', '--out', dir, '--pdf']);
    assert.equal(r.status, 0, r.stderr);
    const S = '한빛물류(가상 예시)_talk_2027-02-17';
    assert.equal(pdfPages(path.join(dir, `제안서_${S}.pdf`)), 3);
    assert.equal(pdfPages(path.join(dir, `D14보고서_${S}.pdf`)), 1);
    assert.equal(fs.readFileSync(path.join(dir, `D14보고서_${S}.pdf`)).subarray(0, 5).toString('latin1'), '%PDF-');

    // 분반 견적이 붙은 제안서(3쪽)와 칸이 가득 찬 보고서(1쪽)도 넘치지 않는다.
    // 가장 빽빽한 경우: 7단계 시간표(maker 4h) + 60자 기관 + 300자 요청 + 분반 견적 + 가상 예시 띠.
    const p = renderProposalHtml(buildProposalData({ lecture: 'maker', org: '가'.repeat(60), people: 36, duration: '4h', note: '요청 내용 '.repeat(60), contact: '담당'.repeat(30), date: '2027-03-02', issuedAt: '2027-01-05', isSample: true }));
    fs.writeFileSync(path.join(dir, 'p.html'), p);
    const pr = renderPdfFromHtml(path.join(dir, 'p.html'), path.join(dir, 'p.pdf'));
    assert.equal(pr.ok, true, pr.error);
    assert.equal(pdfPages(pr.pdfPath), 3);
    const long = (k) => `${k} `.repeat(60);
    // 회차 표시 + 참석 인원 초과 + 경고가 많은 경우에도 고객사 보고서는 한 장이고 운영자 경고는 싣지 않는다.
    const rep = buildImpactReport({
      org: '아주 긴 이름의 가상 기관 '.repeat(4), lectureId: 'report', date: '2027-03-02', session: '오후반', attendees: 5, isSample: true,
      reviews: Array.from({ length: 8 }, (_, i) => ({ consent: i % 2 ? 'anonymous' : '익명 공개 X', displayName: `가상${i}`, role: '총무', outputMade: long(`결과물${i}`), helpfulAction: long(`도움${i}`) })),
      followups: Array.from({ length: 10 }, (_, i) => ({ taskName: long(`업무${i}`), beforeMinutes: 30, afterMinutes: 10, weeklyUses: 2, stillUsing: true, blocker: long(`막힘${i}`) })),
    });
    assert.ok(rep.warnings.length >= 3);
    const repHtml = renderImpactReportHtml(rep);
    assert.match(repHtml, /회차 오후반/);
    assert.ok(!/확인 필요|알아듣지 못한|게시·공유 전/.test(repHtml));
    fs.writeFileSync(path.join(dir, 'r.html'), repHtml);
    const rr = renderPdfFromHtml(path.join(dir, 'r.html'), path.join(dir, 'r.pdf'));
    assert.equal(rr.ok, true, rr.error);
    assert.equal(pdfPages(rr.pdfPath), 1);
    // GA22: 같은 PDF 자리에 --force 없이 다시 구우면 거절하고 원래 파일을 지킨다.
    const before = fs.readFileSync(rr.pdfPath);
    const again = renderPdfFromHtml(path.join(dir, 'p.html'), rr.pdfPath);
    assert.equal(again.ok, false);
    assert.equal(again.code, 'EEXIST');
    큰견줌(fs.readFileSync(rr.pdfPath), before);
    const forced = renderPdfFromHtml(path.join(dir, 'p.html'), rr.pdfPath, { force: true });
    assert.equal(forced.ok, true, forced.error);
    assert.equal(pdfPages(rr.pdfPath), 3, '--force면 덮어쓴다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

/* 11 ─ 교차 검수 1차 회귀 시험 */

test('GA1 · CA2: intake는 기관 · 강의일이 다른 행을 빼고 센다(기관 칸이 없는 자료는 전부)', () => {
  const rows = [
    { '기관 이름': '한빛 물류', '강의일 (예: 2027-02-17)': '2027-02-17', 기기: '노트북' },
    { '기관 이름': '한빛물류', '강의일 (예: 2027-02-17)': '2027. 2. 17.', 기기: '노트북' },
    { '기관 이름': 'HANBIT', '강의일 (예: 2027-02-17)': '2027-02-17', 기기: '휴대폰만' },
    { '기관 이름': '', '강의일 (예: 2027-02-17)': '2027-02-17', 기기: '휴대폰만' },
    { '기관 이름': '한빛물류', '강의일 (예: 2027-02-17)': '2027-03-03', 기기: '휴대폰만' },
  ];
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: rows });
  assert.equal(s.total, 2);
  assert.equal(s.filteredOutCount, 3);
  assert.deepEqual(s.filteredBy, { org: true, date: true, course: false });
  assert.match(renderIntakeChecklistMd(s), /3건은 집계에서 뺐습니다/);
  const caseless = analyzeIntake({ lectureId: 'talk', org: 'hanbit', responses: rows });
  assert.equal(caseless.total, 1, '대소문자 무시');
  const solo = analyzeIntake({ lectureId: 'talk', org: '아무 기관', date: '2027-02-17', responses: [{ 기기: '노트북' }, { 기기: '휴대폰' }] });
  assert.equal(solo.total, 2);
  assert.equal(solo.filteredOutCount, 0);
});

test('GA1 · GA2: report는 GAS 폼의 실제 제목을 알아듣고 기관 · 강의일로 거른다', () => {
  const rv = (org, date, extra = {}) => ({
    타임스탬프: '2027-02-18 10:00', '기관 이름': org, '강의일 (예: 2027-02-17)': date,
    '처음 걱정 (수업 전에 무엇이 걱정됐나요?)': '못 따라갈까 봐', '직접 만든 결과물': '회의록 요약', '가장 도움이 된 진행': '두 번 고치기',
    '공개 동의': '익명 공개', '표기 이름 (이름 공개를 고른 경우만)': '', '직무 (익명 공개 때 이 분류로만 표기합니다)': '운영·물류·CS', ...extra,
  });
  const fu = (org, date) => ({ '기관 이름': org, '강의일 (예: 2027-02-17)': date, '맡긴 업무': '배차 안내', '전 분 (AI 쓰기 전 한 번에 걸린 분)': '20', '후 분 (AI 쓴 뒤 한 번에 걸린 분)': '8', '주당 횟수': '3', '지금도 쓰나요': '예', '막힌 점': '' });
  const n = normalizeReview(rv('a', '2027-02-17', { '공개 동의': '이름 공개', '표기 이름 (이름 공개를 고른 경우만)': '가상 수강생 C', '직무 (익명 표기용, 예: 마케팅팀 실무자)': '마케팅팀' }));
  assert.equal(n.beforeWorry, '못 따라갈까 봐');
  assert.equal(n.consent, 'named');
  assert.equal(n.displayName, '가상 수강생 C');
  const f = normalizeFollowup(fu('a', '2027-02-17'));
  assert.deepEqual([f.beforeMinutes, f.afterMinutes, f.weeklyUses, f.stillUsing, f.taskName], [20, 8, 3, true, '배차 안내']);
  // 일반 「이름」 칸은 표기 이름으로 쓰지 않는다.
  const plain = normalizeReview({ 이름: '홍길동', '공개 동의': '이름 공개', '직접 만든 결과물': 'x' });
  assert.equal(plain.displayName, '');
  assert.equal(plain.consent, 'private');

  const rep = buildImpactReport({ org: '한빛물류', date: '2027-02-17', lectureId: 'talk',
    reviews: [rv('한빛물류', '2027-02-17'), rv('다른회사', '2027-02-17'), rv('', '2027-02-17'), rv('한빛물류', '2027-03-01')],
    followups: [fu('한빛 물류', '2027-02-17'), fu('다른회사', '2027-02-17')] });
  assert.equal(rep.reviewCount, 1);
  assert.equal(rep.followupCount, 1);
  assert.equal(rep.filteredOutCount, 4);
  assert.deepEqual(rep.filteredOut, { reviews: 3, followups: 1 });
  assert.equal(rep.publicReviews[0].label, '운영·물류·CS 실무자 (익명)');
});

test('GA3: 공개 동의는 비공개 → 익명 → 이름 공개 순으로 판정한다', () => {
  assert.equal(normalizeConsent('익명 공개 (실명 제외)'), 'anonymous');
  assert.equal(normalizeConsent('익명(실명 없이)'), 'private', '정해 둔 말이 아니면 비공개');
  assert.equal(normalizeConsent('실명 공개'), 'named');
  assert.equal(normalizeConsent('비공개'), 'private');
  assert.equal(normalizeConsent('익명 공개 안 함'), 'private');
  assert.equal(normalizeReview({ consent: '익명 공개 (실명 제외)', displayName: '실명이름', outputMade: 'x' }).displayName, '');
});

test('GA4: 익명 후기와 보고서 직무는 표준 직군으로만 나오고 이름 섞인 자유 직무가 새지 않는다', () => {
  const cases = [['물류운영팀 실무자', '운영·물류·CS 실무자'], ['CS팀', '운영·물류·CS 실무자'], ['총무팀', '경영·기획·인사·총무 실무자'], ['마케팅팀 실무자', '영업·마케팅·홍보 실무자'],
    ['재무팀', '재무·회계·법무 실무자'], ['IT 지원', '연구·개발·IT 실무자'], ['교사', '교사·교육 담당'], ['소상공인 대표', '대표·임원'], ['가상 직무 김가상', '수강생'], ['', '수강생'], ['기타 직무', '수강생']];
  for (const [raw, want] of cases) assert.equal(sanitizeAnonymousRole(raw), want, raw);
  for (const preset of ['경영·기획·인사·총무', '영업·마케팅·홍보', '운영·물류·CS', '재무·회계·법무', '연구·개발·IT', '교사·교육 담당', '대표·임원']) {
    assert.notEqual(sanitizeAnonymousRole(preset), '수강생', preset);
    assert.equal(sanitizeAnonymousRole(sanitizeAnonymousRole(preset)), sanitizeAnonymousRole(preset), '두 번 거쳐도 같다');
  }
  const rep = buildImpactReport({ org: 'a', lectureId: 'talk', reviews: [
    { consent: 'anonymous', role: '가상 직무 김가상', outputMade: '결과A' },
    { consent: 'anonymous', role: '마케팅팀 박가상 대리', outputMade: '결과B' },
    { consent: 'named', displayName: '가상 수강생 D', role: '총무팀 이가상', outputMade: '결과C' },
  ] });
  const html = renderImpactReportHtml(rep);
  const md = renderPublicReviewPackMd(rep);
  for (const out of [html, md, JSON.stringify(rep.quotes)]) {
    assert.ok(!out.includes('김가상'));
    assert.ok(!out.includes('박가상'));
  }
  assert.ok(!html.includes('이가상'), '고객사 보고서에는 이름 공개 후기의 자유 직무도 싣지 않는다');
  assert.deepEqual(rep.quotes.map((q) => q.role), ['수강생', '영업·마케팅·홍보 실무자', '경영·기획·인사·총무 실무자']);
});

test('GA5 · CA8: 주민 · 외국인등록번호(하이픈 없이)와 070 · 080 · 050X · 대표번호를 가린다', () => {
  const t = (s) => maskPii(s).text;
  assert.equal(t('9001011234567'), '[주민번호 가림]');
  assert.equal(t('900101 5234567'), '[주민번호 가림]');
  assert.equal(t('900101-8234567'), '[주민번호 가림]');
  for (const ph of ['070-1234-5678', '080 123 4567', '0505-123-4567', '1588-1234', '1644 1234', '15881234', '031-123-4567', '010.1234.5678', '+82 10-1234-5678']) {
    assert.equal(t(`연락 ${ph} 로`), '연락 [전화번호 가림] 로', ph);
  }
  assert.equal(t('2027-02-17 10시 30명, 1번 과정 4시간'), '2027-02-17 10시 30명, 1번 과정 4시간');
});

test('GA6 · CA10: 바깥 AI 프롬프트에 실제 기관 이름과 수강생 업무 원문을 넣지 않는다', () => {
  const s = analyzeIntake({ lectureId: 'report', org: '주식회사 비밀상사', responses: [{ '가장 귀찮은 반복 업무': '비밀상사 납품단가 3억 계약서 요약' }] });
  assert.ok(!s.aiPromptPack.includes('비밀상사'));
  assert.ok(!s.aiPromptPack.includes('납품단가'));
  assert.match(s.aiPromptPack, /- 조직 유형: \[업종만 일반화해 입력, 예: 제조·물류 중소기업 — 실제 회사명 금지\]/);
  assert.match(s.aiPromptPack, /- 반복 업무 유형: \[.*고객사명·금액·계약 내용을 뺀 일반 업무명 1~3개만 직접 입력\]/);
  assert.match(s.aiPromptPack, /입문 0명, 중급 0명, 활용 0명/);
  assert.match(s.aiPromptPack, /「AI 문서와 보고서」/);
});

test('GA16: 학교 수업은 학교 계정 칸이 없어도 미확인으로 보고 위험 신호를 띄운다', () => {
  const pilot = analyzeIntake({ lectureId: 'pilot', responses: [{ 기기: '학교 태블릿' }, { 기기: '학교 태블릿' }] });
  const f = pilot.riskFlags.find((x) => x.code === 'minor_or_school_account');
  assert.ok(f);
  assert.match(f.title, /학교 계정 미확인 2명/);
  const lit = analyzeIntake({ lectureId: 'literacy', audience: 'school', responses: [{ 기기: '없음' }] });
  assert.ok(lit.riskFlags.some((x) => x.code === 'minor_or_school_account'));
  const adult = analyzeIntake({ lectureId: 'literacy', audience: 'public', responses: [{ 기기: '없음' }] });
  assert.ok(!adult.riskFlags.some((x) => x.code === 'minor_or_school_account'));
  const ok = analyzeIntake({ lectureId: 'pilot', responses: [{ '학교 관리 계정이 준비되어 있나요? (학교 수업만 해당)': '예' }] });
  assert.ok(!ok.riskFlags.some((x) => x.code === 'minor_or_school_account'));
  assert.throws(() => analyzeIntake({ lectureId: 'talk', audience: 'mars', responses: [] }), /audience/);
});

test('CA6 · GA21: 「없음」 같은 부정 답은 차단으로 잡지 않고, 실질 내용은 잡는다', () => {
  for (const neg of ['없음', '없어요', '차단 없음', '차단된 것 없음', '문제 없음', '이상 없음', '해당 없음', '해당없음', '무', 'none', 'No', 'n/a', '-']) {
    assert.equal(isSecurityBlock({ restrictions: neg }), false, neg);
    assert.equal(isSecurityBlock({ wifi: neg }), false, `wifi ${neg}`);
  }
  for (const pos of ['ChatGPT', '챗GPT가 막혀 있어요', '접속이 안 돼요', 'ChatGPT는 차단, 나머지는 문제 없음']) assert.equal(isSecurityBlock({ restrictions: pos }), true, pos);
  for (const pos of ['사내망이라 막혀요', '접속 안 됨', '방화벽 있음', '와이파이 안돼요']) assert.equal(isSecurityBlock({ wifi: pos }), true, `wifi ${pos}`);
  for (const ok of ['교육장 와이파이 약함', '전원 부족', '와이파이 문제 없음']) assert.equal(isSecurityBlock({ wifi: ok }), false, `wifi ${ok}`);
  const s = analyzeIntake({ lectureId: 'talk', responses: [{ '보안 제한': '없음' }, { '보안 제한': '차단 없음' }, { '보안 제한': '' }] });
  assert.ok(!s.riskFlags.some((x) => x.code === 'security_block'));
});

test('CA7: 노트북 필요 과정(report · automation)도 노트북이 모자라면 device_shortage', () => {
  const phones = [{ 기기: '휴대폰만' }, { 기기: '휴대폰만' }, { 기기: '노트북' }];
  for (const id of ['report', 'automation', 'maker', 'video']) {
    assert.ok(analyzeIntake({ lectureId: id, responses: phones }).riskFlags.some((x) => x.code === 'device_shortage'), id);
  }
  for (const id of ['talk', 'promo', 'literacy', 'pilot']) {
    assert.ok(!analyzeIntake({ lectureId: id, responses: phones }).riskFlags.some((x) => x.code === 'device_shortage'), id);
  }
  assert.ok(analyzeIntake({ lectureId: 'promo', responses: [{ 기기: '가져올 기기 없음' }, { 기기: '없음' }, { 기기: '휴대폰' }] }).riskFlags.some((x) => x.code === 'device_shortage'));
});

test('GA14 · GA15: 강의별 길이를 검증하고, 분반 권고 견적은 1반 기준과 권장 반 합계를 나눠 적는다', () => {
  assert.throws(() => buildProposalData({ lecture: 'maker', org: 'a', duration: '2h' }), /maker|4번.*4h, day만/);
  assert.throws(() => buildProposalData({ lecture: 'talk', org: 'a', duration: '4h' }), /2h만/);
  assert.throws(() => buildProposalData({ lecture: 'pilot', org: 'a', duration: 'day' }), /duration/);
  assert.equal(buildProposalData({ lecture: 'maker', org: 'a', duration: 'day' }).quote.hours, 7);
  const d = buildProposalData({ lecture: 'report', org: 'a', people: 45, duration: '4h' });
  assert.deepEqual(d.quote.split, { classes: 3, perClass: 1000000, perClassText: '1,000,000원', total: 3000000, totalText: '3,000,000원' });
  const html = renderProposalHtml(d);
  assert.match(html, /1반 기준 강사료<\/th><td class="num" colspan="2">1,000,000원/);
  assert.match(html, /권장 3반 기준 합계\(제안 기준\)<\/th><td class="num" colspan="2">3,000,000원/);
  assert.equal(buildProposalData({ lecture: 'talk', org: 'a', people: 80 }).quote.split, null, '시연 전환 강의는 분반 견적 없음');
  assert.equal(quoteFor({ tier: 'standard', hours: 2, classes: 2 }).split.total, 1000000);
  const pub = buildProposalData({ lecture: 'pilot', org: '시험중학교', people: 20 });
  assert.equal(pub.quote.split.classes, 3);
  assert.match(renderProposalHtml(pub), /권장 반 수<\/th><td colspan="2">3반/);
});

test('GA17: report --audience school이면 literacy 보고서도 담당 교사 경유 지원 문구', () => {
  const lit = buildImpactReport({ org: '시험중', lectureId: 'literacy', audience: 'school' });
  assert.equal(lit.school, true);
  assert.match(renderImpactReportHtml(lit), /담당 교사를 통해서만/);
  const pub = buildImpactReport({ org: '도서관', lectureId: 'literacy', audience: 'public' });
  assert.equal(pub.school, false);
  assert.match(renderImpactReportHtml(pub), /2주 동안 메일로/);
});

test('GA19 · GA20 · CA3: 주당 횟수는 1로 가정하지 않고, 표본 0건 문구를 응답 유무로 나눈다', () => {
  assert.equal(normalizeFollowup({ beforeMinutes: 20, afterMinutes: 10 }).weeklyUses, null);
  const none = buildImpactReport({ lectureId: 'talk', followups: [{ beforeMinutes: 20, afterMinutes: 10, stillUsing: true }] });
  assert.equal(none.estimatedWeeklyMinutesSaved, null);
  assert.equal(none.weeklySamples, 0);
  assert.match(renderImpactReportHtml(none), /응답자 합산 주당 변화\(추정\)<\/th><td class="num">—/);
  const noTime = buildImpactReport({ lectureId: 'talk', followups: [{ taskName: '회의록', stillUsing: true }] });
  assert.equal(noTime.timeNote, NO_TIME_SAMPLE_TEXT);
  const h = renderImpactReportHtml(noTime);
  assert.ok(h.includes(NO_TIME_SAMPLE_TEXT));
  assert.ok(!h.includes(NO_FOLLOWUP_TEXT));
  assert.equal(buildImpactReport({ lectureId: 'talk' }).timeNote, NO_FOLLOWUP_TEXT);
});

test('CA9: 공개 후기 마크다운은 따옴표와 &를 그대로 두고 태그만 막는다', () => {
  const rep = buildImpactReport({ org: 'A&B "회사"', lectureId: 'talk', reviews: [{ consent: 'anonymous', outputMade: `'요청문' 다듬기 & "메일" <b>굵게</b> *별*`, role: '총무' }] });
  const md = renderPublicReviewPackMd(rep);
  assert.match(md, /'요청문' 다듬기 & "메일" &lt;b&gt;굵게&lt;\/b&gt; \\\*별\\\*/);
  assert.match(md, /A&B "회사"/);
  assert.ok(!md.includes('&#39;') && !md.includes('&quot;') && !md.includes('&amp;'));
});

test('GA8: 같은 기관 · 같은 폴더라도 과정과 강의일이 다르면 파일을 덮어쓰지 않는다', () => {
  const dir = tmp();
  try {
    for (const date of ['2027-03-02', '2027-03-09']) {
      for (const args of [['proposal', '--lecture', 'talk', '--org', '시험', '--date', date], ['emails', '--lecture', 'talk', '--org', '시험', '--date', date], ['report', '--lecture', 'talk', '--org', '시험', '--date', date, '--reviews', path.join(dir, 'rv.json')]]) {
        fs.writeFileSync(path.join(dir, 'rv.json'), '[]');
        const r = runCli([...args, '--out', path.join(dir, 'o')]);
        assert.equal(r.status, 0, r.stderr);
      }
    }
    runCli(['proposal', '--lecture', 'report', '--org', '시험', '--out', path.join(dir, 'o')]);
    const files = fs.readdirSync(path.join(dir, 'o')).sort();
    for (const want of ['제안서_시험_talk_2027-03-02.html', '제안서_시험_talk_2027-03-09.html', '제안서_시험_report.html',
      '안내메일_시험_talk_2027-03-02.json', '안내메일_시험_talk_2027-03-09.txt', 'D14보고서_시험_talk_2027-03-02.html', '공개후기_시험_talk_2027-03-09.md']) {
      assert.ok(files.includes(want), want);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GA9: 보호 폴더를 가리키는 정션 · 심볼릭 링크를 --out으로 넘기면 거절한다', () => {
  const dir = tmp();
  const links = [];
  const unlink = (l) => { try { fs.unlinkSync(l); } catch { try { fs.rmdirSync(l); } catch { /* 이미 없음 */ } } };
  try {
    const guarded = path.join(dir, 'guarded');
    fs.mkdirSync(guarded);
    const link = path.join(dir, 'link');
    fs.symlinkSync(guarded, link, 'junction');
    links.push(link);
    assert.throws(() => outDir(path.join(link, 'new', 'deep'), [guarded]), /보호된 폴더/);
    assert.throws(() => outDir(link, [guarded]), /보호된 폴더/);
    // GA11 · CA7: 대소문자를 가리지 않는 것은 Windows 파일 시스템뿐이다. Linux에서는 다른 폴더라 시험하지 않는다.
    if (process.platform === 'win32') assert.throws(() => outDir(guarded.toUpperCase(), [guarded]), /보호된 폴더/);
    assert.ok(outDir(path.join(dir, 'safe'), [guarded]));

    // 실제 보호 폴더(experiences/shift-lectures)를 가리키는 정션으로 CLI를 부른다.
    const live = path.join(ROOT, 'experiences', 'shift-lectures');
    const liveLink = path.join(dir, 'live');
    fs.symlinkSync(live, liveLink, 'junction');
    links.push(liveLink);
    const before = fs.readdirSync(live).sort();
    const r = runCli(['proposal', '--lecture', 'talk', '--org', 'a', '--out', path.join(liveLink, 'x')]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /보호된 폴더/);
    assert.deepEqual(fs.readdirSync(live).sort(), before, '보호 폴더에 아무것도 생기지 않았다');
  } finally {
    for (const l of links) unlink(l);
    for (const l of links) assert.ok(!fs.existsSync(l), '링크를 먼저 풀었다');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CA11: 알 수 없는 옵션과 https가 아닌 폼 주소를 거절한다', () => {
  const dir = tmp();
  try {
    const cases = [
      ['report', '--lecture', 'talk', '--org', 'a', '--reviews', 'x.json', '--followup', 'y.json', '--out', dir],
      ['report', '--lecture', 'talk', '--org', 'a', '--people', '3', '--out', dir],
      ['proposal', '--lecture', 'talk', '--org', 'a', '--out', dir, '--pfd'],
      ['demo', '--out', dir, '--org', 'x'],
      ['emails', '--lecture', 'talk', '--org', 'a', '--date', '2027-03-02', '--review-url', 'http://forms.gle/x', '--out', dir],
      ['emails', '--lecture', 'talk', '--org', 'a', '--date', '2027-03-02', '--intake-url', 'javascript:alert(1)', '--out', dir],
    ];
    for (const args of cases) {
      const r = runCli(args);
      assert.equal(r.status, 1, args.join(' '));
      assert.match(r.stderr, /^오류: .*(쓸 수 없는 옵션|https:\/\/)/, args.join(' '));
    }
    assert.deepEqual(fs.readdirSync(dir), [], '거절한 명령은 파일을 만들지 않는다');
    const ok = runCli(['intake', '--lecture', 'pilot', '--org', 'a', '--in', path.join(ROOT, 'package.json'), '--out', dir]);
    assert.equal(ok.status, 1, '.json이라도 배열이 아니면 거절');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli: intake · report에 --audience가 넘어가고 걸러 낸 행 수를 알린다', () => {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, 'in.csv'), '﻿기관 이름,강의일 (예: 2027-02-17),기기\n시험,2027-03-02,노트북\n남의기관,2027-03-02,노트북\n');
    let r = runCli(['intake', '--lecture', 'literacy', '--org', '시험', '--date', '2027-03-02', '--audience', 'school', '--in', path.join(dir, 'in.csv'), '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /집계에서 뺀 응답 1건/);
    assert.match(r.stdout, /제외된 기관: 남의기관\(1건\)/);
    assert.match(r.stdout, /칸 매칭: org ← 기관 이름, date ← 강의일 \(예: 2027-02-17\)/);
    assert.match(r.stdout, /minor_or_school_account/);
    fs.writeFileSync(path.join(dir, 'rv.json'), '[]');
    r = runCli(['report', '--lecture', 'literacy', '--org', '시험', '--audience', 'school', '--reviews', path.join(dir, 'rv.json'), '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(path.join(dir, 'D14보고서_시험_literacy.html'), 'utf8'), /담당 교사를 통해서만/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* 12 ─ 교차 검수 2차(shift-ops-r2-20261205) 회귀 시험 */

// 예전 판 일정 시트: A~N 14칸(일정ID · 상태메모 없음) + O 빈 칸 + P · Q 참고 표.
const OLD_HEADERS = [...GAS_HEADERS.slice(0, 14), '', '참고: 폼 주소', ''];
const oldRow = (org, { email = 'edu@example.com', date = '2027-03-02', sent = ['', '', '', ''], ref = ['', ''] } = {}) =>
  ['확정', org, '', email, 'talk', 'company', '2h', 10, date, '', ...sent, '', ...ref];
const installedForms = (opts = {}) => ({
  FI: fakeForm('FI', opts.intake ?? [{ kind: 'text', title: '기관 이름' }, { kind: 'text', title: '강의일 (예: 2027-02-17)' }, { kind: 'choice', title: '기기' }]),
  FR: fakeForm('FR', [{ kind: 'text', title: '기관 이름' }, { kind: 'text', title: '강의일 (예: 2027-02-17)' }]),
  FF: fakeForm('FF', [{ kind: 'text', title: '기관 이름' }, { kind: 'text', title: '강의일 (예: 2027-02-17)' }]),
});
const installedProps = { form_intake: 'FI', form_review: 'FR', form_followup: 'FF', sheet_intake: '사전점검_응답', sheet_review: '직후후기_응답', sheet_followup: 'D14적용도_응답' };
const installedSheets = (review = '직후후기_응답') => [
  { name: '사전점검_응답', formUrl: 'https://docs.google.com/forms/d/FI/edit' },
  { name: review, formUrl: 'https://docs.google.com/forms/d/FR/edit' },
  { name: 'D14적용도_응답', formUrl: 'https://docs.google.com/forms/d/FF/edit' },
];

test('GAS GA1 · CA6: 예전 판 시트에서 일정ID · 상태메모가 붙은 뒤 setupShiftOps를 다시 돌려도 R · S 칸을 덮어쓰지 않는다', () => {
  const g = gasHarness({
    now: '2027-03-01T09:00', headers: OLD_HEADERS, props: installedProps, forms: installedForms(), sheets: installedSheets(),
    rows: [oldRow('가', { ref: ['사전 환경 점검', 'https://old/i'] }), oldRow('나', { email: 'two@example.com', ref: ['수업 직후 3문항 후기', 'https://old/r'] })],
  });
  g.run();
  assert.equal(g.data[0][17], '일정ID', 'R열에 일정ID 머리가 붙었다');
  assert.equal(g.data[0][18], '상태메모', 'S열에 상태메모 머리가 붙었다');
  const idA = g.byOrg('가', '일정ID');
  const idB = g.byOrg('나', '일정ID');
  assert.match(idA, /^S270301-/);
  const memoA = g.byOrg('가', '상태메모');
  g.setup();
  assert.equal(g.data[0][15], '참고: 폼 주소', '참고 표는 원래 P열 자리를 다시 쓴다');
  assert.equal(g.data[1][15], '사전 환경 점검');
  assert.equal(g.data[1][16], 'https://docs.google.com/forms/d/FI/viewform');
  assert.equal(g.data[0][17], '일정ID');
  assert.equal(g.data[0][18], '상태메모');
  assert.equal(g.byOrg('가', '일정ID'), idA);
  assert.equal(g.byOrg('나', '일정ID'), idB);
  assert.equal(g.byOrg('가', '상태메모'), memoA);
  // 다음 실행도 같은 줄을 찾아 정상으로 돈다(머리가 망가지지 않았다).
  assert.equal(g.run().errors.length, 0);

  // 새 판 시트(16칸)는 R열에 참고 표를 둔다.
  const fresh = gasHarness({ now: '2027-03-01T09:00', props: installedProps, forms: installedForms(), sheets: installedSheets(), rows: [gasRow('N1')] });
  fresh.setup();
  assert.equal(fresh.data[0][17], '참고: 폼 주소');
  assert.equal(fresh.data[0][14], '일정ID');
  // 참고 표 자리가 일정 칸과 겹치면(누가 일정ID 머리 옆에 붙여 둔 경우) 맨 오른쪽 + 한 칸 뒤에 새로 쓴다.
  const clash = gasHarness({ now: '2027-03-01T09:00', props: installedProps, forms: installedForms(), sheets: installedSheets(),
    headers: [...GAS_HEADERS.slice(0, 14), '참고: 폼 주소', '일정ID', '상태메모'], rows: [] });
  clash.setup();
  assert.equal(clash.data[0][15], '일정ID');
  assert.equal(clash.data[0][16], '상태메모');
  assert.equal(clash.data[0][18], '참고: 폼 주소');
});

test('GAS GA4 · CA8 · GA16 · GA6(4차): 수동 「보냄(강의일)」은 끝난 단계이고, 날짜 없는 「보냄」 · 알아볼 수 없는 기록은 새로 보내지 않고 확인필요', () => {
  // 운영자가 Gmail에서 직접 보낸 뒤 안내대로 「보냄(강의일)」을 적은 경우.
  const manual = gasHarness({ now: '2027-03-01T09:30', mode: 'SEND', rows: [gasRow('O0', { sent: ['보냄(2027-03-02)', '보냄(2027-03-02)', '', ''] })] });
  assert.equal(manual.run().done, 0);
  assert.equal(manual.sent.length, 0, '수동 「보냄(강의일)」 중복 발송 없음');
  assert.equal(manual.cell('O0', '상태메모'), '', '끝난 단계라 확인필요도 없다');
  // 날짜 없는 「보냄」은 보내지 않되 완료로도 보지 않고 확인필요로 알린다.
  const bare = gasHarness({ now: '2027-03-01T09:30', mode: 'SEND', rows: [gasRow('O9', { sent: ['보냄', '보냄', '', ''] })] });
  assert.equal(bare.run().done, 0);
  assert.equal(bare.sent.length, 0, '날짜 없는 「보냄」도 중복 발송 없음');
  assert.match(bare.cell('O9', '상태메모'), /확인필요\(기간지남\): D-7 \(2027-03-02\) — 기존 기록\(보냄\)/);
  assert.match(bare.cell('O9', '상태메모'), /확인필요\(D-1\): .*칸에 「보냄\(2027-03-02\)」을 적고, 새로 보내려면 칸을 비워 주세요/);
  // 날짜 없는 예전 기록 · 다른 글자는 짐작하지 않고 확인필요로 멈춘다.
  for (const mode of ['SEND', 'DRAFT']) {
    const g = gasHarness({ now: '2027-03-01T09:30', mode, rows: [gasRow('O1', { sent: ['', '보냄 2027-03-01 09:00', '', ''] }), gasRow('O2', { sent: ['', '메일 보낸 듯', '', ''] })] });
    const r = g.run();
    assert.equal(g.sent.length + g.drafts.length, 0, `${mode}: 중복 발송 · 초안 없음`);
    assert.equal(r.done, 0);
    assert.match(g.cell('O1', '상태메모'), /확인필요\(D-1\): 기존 기록\(보냄 2027-03-01 09:00\)/);
    assert.match(g.cell('O2', '상태메모'), /직접 보냈다면 칸에 「보냄\(2027-03-02\)」을 적고, 새로 보내려면 칸을 비워 주세요/);
    assert.equal(g.cell('O1', 'sent_d1'), '보냄 2027-03-01 09:00', '발송 칸은 건드리지 않는다');
  }
  const d = gasHarness({ now: '2027-03-01T09:30', rows: [] });
  assert.equal(d.call("alreadyDone_('보냄', '2027-03-02')"), false, '날짜 없는 보냄은 끝난 것으로 보지 않는다');
  assert.equal(d.call("alreadyDone_('보냄(2027-03-02)', '2027-03-02')"), true);
  assert.equal(d.call("alreadyDone_('보냄(2027-03-02)', '2027-03-09')"), false, '강의일이 바뀌면 끝난 것이 아니다');
  assert.equal(d.call("alreadyDone_('초안(2027-03-02) 2027-03-01 09:00', '2027-03-02')"), true, 'DRAFT에서는 같은 강의일 초안이 끝난 것');
  assert.equal(d.call("alreadyDone_('기한지남(2027-03-02)', '2027-03-02')"), false);
  const s = gasHarness({ now: '2027-03-01T09:30', mode: 'SEND', rows: [] });
  assert.equal(s.call("alreadyDone_('초안(2027-03-02) 2027-03-01 09:00', '2027-03-02')"), false, 'SEND에서는 초안이 아직 끝나지 않았다');
});

test('GAS GA5 · CA2: 줄을 복사해 같은 일정ID가 두 줄이면 어느 줄도 보내지 않고 두 줄 모두에 알린다', () => {
  const a = gasRow('DUP1', { org: '가' });
  const b = gasRow('DUP1', { org: '나', email: 'two@example.com', sent: ['', '보냄(2027-03-02) 2027-03-01 08:00', '', ''] });
  const g = gasHarness({ now: '2027-03-01T09:00', mode: 'SEND', rows: [a, b, gasRow('OK1', { org: '다' })] });
  const r = g.run();
  assert.equal(g.sent.length, 1, '겹치지 않은 줄만 보낸다');
  assert.equal(g.sent[0][0], 'edu@example.com');
  assert.match(g.byOrg('다', 'sent_d1'), /^보냄\(2027-03-02\)/);
  const dup = r.errors.filter((e) => /일정ID가 겹칩니다\(DUP1\)/.test(e.error));
  assert.equal(dup.length, 2, '겹친 줄마다 오류');
  assert.match(g.byOrg('가', '상태메모'), /일정ID가 겹칩니다/);
  assert.match(g.byOrg('나', '상태메모'), /일정ID가 겹칩니다/);
  assert.equal(g.byOrg('가', 'sent_d1'), '', 'B의 보냄 기록을 A의 prior로 쓰지 않는다');
  assert.equal(Object.keys(g.store).filter((k) => k.startsWith('sent:DUP1')).length, 0);
  // writeByKey_도 겹친 ID에는 쓰지 않는다.
  assert.throws(() => g.call("writeByKey_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName('일정'), 'DUP1', 'sent_d7', 'x')"), /겹칩니다/);
});

test('GAS GA6 · CA1 · GA15: 메일 제목과 첫 문장은 강의일(절대 날짜)로 쓰고 lifecycle.mjs와 글자까지 같다', () => {
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [] });
  const gasMail = (stage) => g.call(`buildEmail_('${stage}', { org: '가상기관', lectureId: 'talk', date: '2027-03-02' }, {})`);
  const node = buildLifecycleEmails({ org: '가상기관', lectureId: 'talk', date: '2027-03-02' });
  const want = {
    'D-7': ['[SYNK SHIFT] 가상기관 2027-03-02 1번 「비개발자가 AI 셋과 일하는 법」 사전 안내와 환경 점검 부탁', '2027-03-02 수업 준비를 위해 미리 확인할 것을 정리해 보내 드립니다.'],
    'D-1': ['[SYNK SHIFT] 2027-03-02 1번 「비개발자가 AI 셋과 일하는 법」 수업 준비물 안내', '2027-03-02 수업 전에 마지막으로 확인할 것입니다.'],
    'D+1': ['[SYNK SHIFT] 2027-03-02 수업 고맙습니다. 3문항 후기 부탁드립니다', '2027-03-02 1번 「비개발자가 AI 셋과 일하는 법」 수업에 함께해 주셔서 고맙습니다.'],
    'D+14': ['[SYNK SHIFT] 2027-03-02 수업 현업 적용도 1분 체크', '2027-03-02 수업 뒤 실제 업무에 써 보셨는지 1분만 확인 부탁드립니다.'],
  };
  const RELATIVE = /내일|어제|오늘|일주일 전|\d+일 전|\d+일 남아|일이 지났습니다|2주가 지났/;
  for (const [stage, [subject, lead]] of Object.entries(want)) {
    const m = gasMail(stage);
    const n = node.emails.find((e) => e.stage === stage);
    assert.equal(m.subject, subject, `GAS ${stage} 제목`);
    assert.equal(n.subject, subject, `lifecycle ${stage} 제목`);
    assert.equal(m.text.split('\n\n')[1], lead, `GAS ${stage} 첫 문장`);
    assert.equal(n.text.split('\n\n')[1], lead, `lifecycle ${stage} 첫 문장`);
    assert.ok(!RELATIVE.test(m.subject + m.text), `GAS ${stage}: 상대 날짜 없음`);
    assert.ok(!RELATIVE.test(n.subject + n.text), `lifecycle ${stage}: 상대 날짜 없음`);
  }
  // 전날 DRAFT로 만든 초안을 다음 날 SEND로 보내도 날짜 표현이 그대로 맞다(보낸 글 = 초안 글).
  const draft = gasHarness({ now: '2027-02-27T09:00', rows: [gasRow('T1')] });
  draft.run();
  const send = gasHarness({ now: '2027-02-28T09:00', mode: 'SEND', rows: [gasRow('T1', { sent: [draft.cell('T1', 'sent_d7'), '', '', ''] })], props: draft.store, draftStore: draft.draftStore });
  send.run();
  const d7 = send.sent.find((x) => /사전 안내/.test(x[1]));
  assert.equal(d7[3].fromDraft, true);
  assert.equal(d7[1], draft.drafts[0][1]);
  assert.equal(d7[2], draft.drafts[0][2]);
  assert.ok(!RELATIVE.test(d7[1] + d7[2]));
  // 보충 기간(D+1을 5일 뒤 처음 보냄)에도 같은 글이다.
  const late = gasHarness({ now: '2027-03-07T09:00', rows: [gasRow('T2', { status: '완료' })] });
  late.run();
  assert.equal(late.drafts[0][1], want['D+1'][0]);
});

test('GAS GA7 · GA13 · GA17 · CA2: 세 폼 모두 강의일 달력(필수) · 과정 드롭다운 · 회차 문항과 개인정보 안내가 있다', () => {
  const g = gasHarness({ now: '2027-03-01T09:00', rows: [] });
  const choices = g.call('courseChoices_()');
  assert.deepEqual([...choices].map((c) => c.split(' · ')[0]), ['talk', 'report', 'automation', 'maker', 'video', 'promo', 'literacy', 'pilot']);
  assert.equal(choices[0], 'talk · 1번 「비개발자가 AI 셋과 일하는 법」');
  for (const fn of ['buildIntakeForm_', 'buildReviewForm_', 'buildFollowupForm_']) {
    const form = fakeForm('X');
    let desc = '';
    form.setDescription = (d) => { desc = d; return form; };
    g.ctx.__form = form;
    g.call(`${fn}(__form)`);
    const date = form.items.find((x) => x.title === '강의일');
    assert.equal(date.kind, 'date', `${fn}: 강의일은 달력 문항(없는 날짜를 낼 수 없다)`);
    assert.equal(date.required, true, `${fn}: 강의일 필수`);
    const course = form.items.find((x) => x.title === '과정');
    assert.equal(course.kind, 'list', `${fn}: 과정은 드롭다운`);
    assert.deepEqual([...course.choices], [...choices]);
    const session = form.items.find((x) => /^회차/.test(x.title));
    assert.equal(session.kind, 'text', `${fn}: 회차는 따로 묻는다`);
    assert.equal(session.title, '회차 (예: 오전반, 같은 날 여러 반일 때만)');
    assert.match(desc, /이름, 전화번호, 이메일과 다른 사람 이름은 적지 마세요\./, `${fn}: 개인정보 안내`);
  }
  // 드롭다운 보기는 report도 talk와 섞이지 않게 과정 id로 맞는다.
  const rv = (course) => ({ '기관 이름': '한빛물류', 강의일: '2027-02-17', 과정: course, '공개 동의': '익명 공개', '직접 만든 결과물': course });
  const rep = buildImpactReport({ org: '한빛물류', date: '2027-02-17', lectureId: 'report', reviews: choices.map(rv) });
  assert.equal(rep.reviewCount, 1);
  assert.equal(rep.outputs[0], choices[1]);
});

test('GA7: 같은 기관 · 한 날짜뿐인 응답에서 강의일이 빈 정상 제출은 포함하고 알리며, 다른 날짜가 섞이면 빼고 알린다', () => {
  const row = (date, device = '노트북') => ({ '기관 이름': '한빛물류', '강의일 (예: 2027-02-17)': date, 기기: device });
  const one = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('2027-02-17'), row('')] });
  assert.equal(one.total, 2);
  assert.equal(one.filterBreakdown.undatedIncluded, 1);
  assert.ok(one.sessionWarnings.some((w) => /강의일이 비어 있는 같은 기관 응답 1건을 포함했습니다/.test(w)));
  assert.match(renderIntakeChecklistMd(one), /집계 메모: 강의일이 비어 있는/);
  const mixed = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('2027-02-17'), row(''), row('2027-03-03')] });
  assert.equal(mixed.total, 1);
  assert.equal(mixed.filterBreakdown.undatedExcluded, 1);
  assert.equal(mixed.filterBreakdown.excludedDate, 1);
  assert.ok(mixed.sessionWarnings.some((w) => /다른 날짜 회차가 함께 있어 제외했습니다/.test(w)));
  const bad = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('2027-02-17'), row('다음 주 수요일')] });
  assert.equal(bad.total, 1);
  assert.equal(bad.filterBreakdown.unparseableDate, 1);
  assert.ok(bad.sessionWarnings.some((w) => /알아볼 수 없는 강의일: 다음 주 수요일\(1건\)/.test(w)));
  assert.deepEqual(bad.excludedSamples.unparseableDates, [{ text: '다음 주 수요일', count: 1 }]);
  // CLI도 같은 경고를 화면에 낸다.
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, 'in.csv'), '﻿기관 이름,강의일 (예: 2027-02-17),기기\n한빛물류,2027-02-17,노트북\n한빛물류,,노트북\n');
    const r = runCli(['intake', '--lecture', 'talk', '--org', '한빛물류', '--date', '2027-02-17', '--in', path.join(dir, 'in.csv'), '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /확인: 강의일이 비어 있는 같은 기관 응답 1건을 포함했습니다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GA8 · CA5: 한 칸에 차단과 「제한 없음」이 섞이면 차단으로, 「아니요」 · 「모르겠습니다」 같은 답은 차단 아님으로 본다', () => {
  assert.equal(isSecurityBlock({ restrictions: 'ChatGPT는 차단됩니다. 다른 도구는 제한 없음.' }), true);
  assert.equal(isSecurityBlock({ restrictions: 'ChatGPT는 막혀 있어요 그 외에는 다 됩니다' }), true);
  for (const neg of ['아니요', '아니오', '아뇨', '모름', '잘 모르겠습니다', '특별히 없습니다', '없는 것 같아요', '제한 없음', '따로 없어요', '모두 접속 가능', '다른 도구는 제한 없음']) {
    assert.equal(isSecurityBlock({ restrictions: neg }), false, neg);
  }
  assert.equal(isSecurityBlock({ wifi: '와이파이 문제 없음. 사내망이라 일부 사이트 막혀요' }), true);
  assert.equal(isSecurityBlock({ wifi: '모르겠어요' }), false);
  const s = analyzeIntake({ lectureId: 'talk', responses: [{ '보안 제한': '아니요' }, { '보안 제한': '잘 모르겠습니다' }] });
  assert.ok(!s.riskFlags.some((x) => x.code === 'security_block'));
  const s2 = analyzeIntake({ lectureId: 'talk', responses: [{ '보안 제한': 'ChatGPT는 차단됩니다. 다른 도구는 제한 없음.' }] });
  assert.ok(s2.riskFlags.some((x) => x.code === 'security_block'));
});

test('GA2: 후기 칸은 열 순서가 아니라 별칭 순서로 맞춘다(「공개 동의」가 「공개」보다 먼저)', () => {
  const r = normalizeReview({ 공개: '이름 공개', '공개 동의': '비공개', '표기 이름': '가상 수강생' });
  assert.equal(r.consent, 'private');
  assert.equal(r.displayName, '');
  const r2 = normalizeReview({ '공개 동의': '비공개', 공개: '이름 공개', '표기 이름': '가상 수강생' });
  assert.equal(r2.consent, 'private', '열 순서를 바꿔도 같다');
  const rep = buildImpactReport({ org: 'a', lectureId: 'talk', reviews: [{ 공개: '이름 공개', '공개 동의': '비공개', '표기 이름': '가상 수강생', '직접 만든 결과물': '숨길 결과' }] });
  assert.equal(rep.publicReviews.length, 0);
  assert.ok(!renderPublicReviewPackMd(rep).includes('숨길 결과'));
});

test('GA3 · CA4: 주민번호 하이픈 앞뒤에 빈칸이 있어도, 전화번호 하이픈 양옆에 빈칸이 있어도 가리고 경고한다', () => {
  for (const id of ['900101 - 1234567', '900101- 1234567', '900101 -1234567', '900101-1234567', '900101 1234567', '9001011234567']) {
    const m = maskPii(`번호 ${id} 입니다`);
    assert.equal(m.text, '번호 [주민번호 가림] 입니다', id);
    assert.deepEqual(m.kinds, ['주민등록번호'], id);
  }
  assert.equal(maskPii('연락 010 - 1234 - 5678 로').text, '연락 [전화번호 가림] 로');
  assert.equal(maskPii('2027 - 02 - 17 수업, 10 - 20명').kinds.length, 0, '날짜 · 인원 범위는 가리지 않는다');
  const s = analyzeIntake({ lectureId: 'report', responses: [{ '가장 귀찮은 반복 업무': '900101 - 1234567 확인' }] });
  assert.equal(s.piiWarnings.length, 1);
  assert.ok(!JSON.stringify(s).includes('1234567'));
});

test('GA9: 지금도 쓰는지 미확인인 응답은 주당 합산에 넣지 않는다', () => {
  const rep = buildImpactReport({ lectureId: 'talk', followups: [
    { beforeMinutes: 20, afterMinutes: 10, weeklyUses: 3, stillUsing: true },
    { beforeMinutes: 30, afterMinutes: 10, weeklyUses: 2, stillUsing: '' },
    { beforeMinutes: 30, afterMinutes: 10, weeklyUses: 2, stillUsing: '글쎄요' },
  ] });
  assert.equal(rep.weeklySamples, 1);
  assert.equal(rep.estimatedWeeklyMinutesSaved, 30);
  assert.equal(rep.timeSamples, 3, '시간 표본에는 그대로 든다');
});

test('GAS GA10: 보낸 뒤 스크립트 속성 저장이 실패해도 시트에 기록해 다시 보내지 않는다', () => {
  const g = gasHarness({ now: '2027-03-01T09:00', mode: 'SEND', rows: [gasRow('P1')], failSetProperty: (k) => k.startsWith('sent:') });
  const r = g.run();
  assert.equal(g.sent.length, 1);
  assert.equal(r.done, 1);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].warning, /속성/);
  assert.equal(g.cell('P1', 'sent_d1'), '보냄(2027-03-02) 2027-03-01 09:00');
  assert.equal(g.store['sent:P1:D-1:2027-03-02:SEND'], undefined);
  const again = g.run();
  assert.equal(g.sent.length, 1, '다시 돌려도 두 번 보내지 않는다');
  assert.equal(again.done, 0);
});

test('gas GA12: 블록 밖 LF와 블록 안 CRLF가 섞인 파일에서 --write는 블록 안쪽만 바꾸고 바깥 바이트를 그대로 둔다', () => {
  const dir = tmp();
  try {
    const lf = fs.readFileSync(GAS_PATH, 'utf8').replace(/\r\n/g, '\n');
    const BEGIN_MARK = '// <SHIFT_LECTURES:BEGIN>';
    const END_MARK = '// <SHIFT_LECTURES:END>';
    const i = lf.indexOf(BEGIN_MARK);
    const j = lf.indexOf(END_MARK) + END_MARK.length;
    // 바깥: 대부분 LF, 첫 줄만 CRLF(섞여 있는 사본). 안쪽: CRLF + 낡은 값.
    const before = lf.slice(0, i).replace('\n', '\r\n');
    const after = lf.slice(j);
    const staleBlock = lf.slice(i, j).replace('"capacity": 30,', '"capacity": 31,').replace(/\n/g, '\r\n');
    const file = path.join(dir, 'mixed.gs');
    fs.writeFileSync(file, before + staleBlock + after);
    assert.equal(syncGas({ file }).inSync, false);
    const r = syncGas({ file, write: true });
    assert.equal(r.written, true);
    assert.equal(r.eol, '\r\n');
    const out = fs.readFileSync(file, 'utf8');
    assert.ok(out.startsWith(before), '블록 앞 바이트가 그대로다');
    assert.ok(out.endsWith(after), '블록 뒤 바이트가 그대로다(LF 유지)');
    const block = out.slice(before.length, out.length - after.length);
    assert.ok(block.includes('"capacity": 30,\r\n'));
    assert.ok(!/[^\r]\n/.test(block), '블록 안은 CRLF');
    assert.equal(syncGas({ file }).inSync, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GA13: 같은 기관 · 같은 날 서로 다른 과정 응답이 한 CSV에 있어도 --lecture로 나누고, --session으로 회차를 고른다', () => {
  const row = (course, device) => ({ '기관 이름': '한빛물류', '강의일 (예: 2027-02-17)': '2027-02-17', '과정 (예: talk 또는 수업 이름)': course, 기기: device });
  const responses = [row('talk', '노트북'), row('1번 「비개발자가 AI 셋과 일하는 법」', '노트북'), row('report', '휴대폰만'), row('AI 문서와 보고서', '휴대폰만'), row('', '태블릿')];
  const talk = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses });
  assert.equal(talk.total, 2);
  assert.equal(talk.filterBreakdown.excludedCourse, 2);
  assert.equal(talk.filterBreakdown.blankCourse, 1, '다른 과정이 섞였으니 과정이 빈 행은 뺀다');
  assert.ok(talk.sessionWarnings.some((w) => /과정 칸이 빈 응답 1건/.test(w)));
  const report = analyzeIntake({ lectureId: 'report', org: '한빛물류', date: '2027-02-17', responses });
  assert.equal(report.total, 2);
  assert.equal(report.devices.phone, 2);
  // 과정이 한 가지뿐이면 과정이 빈 행도 그 과정으로 센다.
  const single = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('talk', '노트북'), row('', '노트북')] });
  assert.equal(single.total, 2);
  // 같은 날 같은 과정 두 회차: --session으로 고른다.
  const sess = [row('talk 오전', '노트북'), row('talk 오후', '휴대폰만'), row('talk 오후', '휴대폰만'), row('', '노트북')];
  const pm = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', session: '오후', responses: sess });
  assert.equal(pm.total, 2);
  assert.equal(pm.filterBreakdown.blankSession, 2, '「talk 오전」과 회차를 알 수 없는 빈 줄은 뺀다');
  assert.equal(pm.session, '오후');
  // 후기 · 적용도도 같은 규칙으로 나눈다.
  const rv = (course) => ({ '기관 이름': '한빛물류', '강의일 (예: 2027-02-17)': '2027-02-17', '과정 (예: talk 또는 수업 이름)': course, '공개 동의': '익명 공개', '직접 만든 결과물': `${course} 결과` });
  const rep = buildImpactReport({ org: '한빛물류', date: '2027-02-17', lectureId: 'report', reviews: [rv('talk'), rv('report'), rv('report')] });
  assert.equal(rep.reviewCount, 2);
  assert.ok(rep.outputs.every((o) => o.startsWith('report')));
});

test('GA14: 「실명 공개 불가」 · 「이름 공개 거절」 · 「익명 공개 불가」는 비공개, 「익명 공개 (실명 제외)」는 익명', () => {
  for (const v of ['실명 공개 불가', '이름 공개 거절', '익명 공개 불가', '비공개(익명 포함)', '이름 공개 안 함', '공개 거부']) assert.equal(normalizeConsent(v), 'private', v);
  for (const v of ['익명 공개 (실명 제외)', '익명 공개 (실명 불가)', '익명 공개']) assert.equal(normalizeConsent(v), 'anonymous', v);
  assert.equal(normalizeConsent('이름 공개'), 'named');
  const r = normalizeReview({ '공개 동의': '실명 공개 불가', '표기 이름': '가상 수강생', '직접 만든 결과물': 'x' });
  assert.equal(r.consent, 'private');
  assert.equal(r.displayName, '');
});

test('GA15 · CA3 · GA8: 이미 아는 이름(이름 칸 · 표기 이름 · --contact)만 가리고, 보통 낱말은 짐작해 가리지 않는다', () => {
  const rep = buildImpactReport({ org: '시험', lectureId: 'talk', contact: '박철수', reviews: [
    { consent: 'anonymous', 작성자: '김가상', outputMade: '김가상이 만든 보고서', helpfulAction: '박철수 대리님과 만든 표', role: '총무' },
    { consent: 'named', displayName: '가상 수강생 E', outputMade: '가상 수강생 E가 정리한 표', helpfulAction: '박철수 대리님과 만든 표', role: '총무팀' },
    { consent: 'anonymous', outputMade: '배차 변경 안내 메일 초안과 요청문', helpfulAction: '회의록 세 줄 요약', beforeWorry: '이메일을 빨리 작성' },
    { consent: 'anonymous', 이름: '홍길동', outputMade: '홍길동 님이 정리한 거래처 답장 틀', helpfulAction: '보고서가 잘 나옴' },
  ] });
  const html = renderImpactReportHtml(rep);
  const md = renderPublicReviewPackMd(rep);
  for (const out of [html, JSON.stringify(rep.quotes), JSON.stringify(rep.outputs)]) {
    assert.ok(!out.includes('김가상'), '고객사 보고서: 작성자 칸에 적힌 이름');
    assert.ok(!out.includes('박철수'), '고객사 보고서: --contact 이름');
    assert.ok(!out.includes('홍길동'), '고객사 보고서: 이름 칸에 적힌 이름');
    assert.ok(!out.includes('가상 수강생 E'), '고객사 보고서: 이름 공개 후기의 표기 이름도 본문에서 뺀다');
  }
  assert.ok(rep.outputs.includes('[이름 가림]이 만든 보고서'));
  assert.ok(rep.quotes.some((q) => q.helpfulAction === '[이름 가림] 대리님과 만든 표'));
  const anon = rep.publicReviews.filter((r) => r.consent === 'anonymous');
  assert.equal(anon[0].outputMade, '[이름 가림]이 만든 보고서');
  assert.ok(!md.includes('김가상') && !md.includes('홍길동'));
  // 일반 업무 문장은 손대지 않는다.
  assert.equal(anon[1].outputMade, '배차 변경 안내 메일 초안과 요청문');
  assert.equal(anon[1].helpfulAction, '회의록 세 줄 요약');
  assert.equal(anon[1].beforeWorry, '이메일을 빨리 작성');
  assert.equal(anon[2].helpfulAction, '보고서가 잘 나옴');
  assert.match(anon[2].outputMade, /거래처 답장 틀/);
  assert.equal(rep.piiWarnings.length, 1);
  assert.match(md, /쓰기 전 확인: 자유 입력 본문에 사람 이름·고객사명·내부 기밀이 남아 있지 않은지/);
  // CA7: 고객사 보고서에는 운영자 지시 문구를 싣지 않는다.
  assert.ok(!/게시·공유 전 한 번 더 확인하세요|확인 필요:/.test(html));
  // 적용도의 업무 · 막힌 점도 이미 아는 이름을 가린다.
  const fu = buildImpactReport({ lectureId: 'talk', contact: '김가상', followups: [{ 성명: '박철수', taskName: '김가상이 하던 정산', blocker: '박철수 대리님 승인 대기', stillUsing: true }] });
  assert.deepEqual([fu.tasks[0], fu.topBlockers[0].text], ['[이름 가림]이 하던 정산', '[이름 가림] 대리님 승인 대기']);
  // 이름 칸이 없으면 짐작해 가리지 않는다(운영자 확인 파일에서 사람이 본다).
  const noName = buildImpactReport({ lectureId: 'talk', reviews: [{ consent: 'anonymous', outputMade: '김가상이 만든 보고서' }] });
  assert.deepEqual(noName.outputs, ['김가상이 만든 보고서']);
  assert.match(renderReportCheckMd(noName), /김가상이 만든 보고서/);
  // CA3 · GA8: 보통 낱말은 100% 그대로 둔다.
  const words = ['서비스를', '성취감을', '전문가가', '노하우를', '최소한의', '이번에는', '정산 프로그램을 만들었어요', '신규 프로젝트', '한글 프로그램', '신입 사원'];
  for (const w of words) assert.equal(maskPersonalNames(w, { extraNames: ['홍길동'] }), w, w);
  const wordRep = buildImpactReport({ lectureId: 'talk', reviews: words.map((w) => ({ consent: 'anonymous', outputMade: w })) });
  assert.deepEqual(wordRep.outputs, words);
  // 두 글자 이름: 「고객 지원」 · 「고객 지원팀」은 두고, 조사 · 호칭이 붙은 「지원이」 · 「지원님」만 가린다.
  const two = { extraNames: ['지원'] };
  assert.equal(maskPersonalNames('고객 지원', two), '고객 지원');
  assert.equal(maskPersonalNames('고객 지원팀에 문의', two), '고객 지원팀에 문의');
  assert.equal(maskPersonalNames('지원이 만든 표', two), '[이름 가림]이 만든 표');
  assert.equal(maskPersonalNames('지원님 덕분', two), '[이름 가림]님 덕분');
  assert.equal(maskPersonalNames('지원가능 시간', two), '지원가능 시간');
  // 개인정보 꼴은 이름 칸과 상관없이 가린다.
  assert.equal(maskPersonalNames('연락은 010-1234-5678, a@b.co'), '연락은 [전화번호 가림], [이메일 가림]');
  // 가상 예시 산출물은 그대로다.
  const demo = buildImpactReport({ org: 'a', lectureId: 'talk', reviews: [{ consent: 'anonymous', outputMade: '거래처 답장 틀', helpfulAction: '틀린 답 찾기' }], followups: [{ taskName: '주간 회의록 정리', blocker: '사내망에서 AI 접속이 막힘' }] });
  assert.deepEqual(demo.outputs, ['거래처 답장 틀']);
  assert.deepEqual(demo.tasks, ['주간 회의록 정리']);
  assert.equal(demo.piiWarnings.length, 0);
});

test('GAS GA16 · GA22: 이미 설치된 폼을 다시 열면 실제 연결 시트 이름을 적고, 빠진 문항을 한 번만 채운다', () => {
  const forms = installedForms();
  const g = gasHarness({ now: '2027-03-01T09:00', props: installedProps, forms, sheets: installedSheets('후기 응답(이름 바꿈)'), rows: [gasRow('Q1')] });
  g.setup();
  const ref = Object.fromEntries(g.data.slice(0, 8).map((r) => [r[17], r[18]]));
  assert.equal(ref['응답 시트: 수업 직후 후기'], '후기 응답(이름 바꿈)');
  assert.equal(ref['응답 시트: 사전 환경 점검'], '사전점검_응답');
  assert.equal(g.store.sheet_review, '후기 응답(이름 바꿈)');
  // 예전 사전 점검 폼에는 학교 계정 문항이 없었다. 다시 설치하면 한 번만 붙는다.
  const school = () => forms.FI.items.filter((x) => /학교 관리 계정/.test(x.title));
  assert.equal(school().length, 1);
  assert.deepEqual([...school()[0].choices], ['예', '아니요', '모르겠음', '해당 없음']);
  for (const f of [forms.FI, forms.FR, forms.FF]) {
    assert.equal(f.items.find((x) => /^강의일/.test(x.title)).required, true, `${f.id}: 강의일을 필수로 바꿨다`);
    assert.equal(f.items.filter((x) => /^과정/.test(x.title)).length, 1, `${f.id}: 과정 문항`);
  }
  assert.equal(forms.FR.items.filter((x) => /학교/.test(x.title)).length, 0, '후기 폼에는 학교 계정 문항을 넣지 않는다');
  g.setup();
  assert.equal(school().length, 1, '다시 돌려도 두 번 넣지 않는다');
  assert.equal(forms.FI.items.filter((x) => /^과정/.test(x.title)).length, 1);
  assert.equal(forms.FI.items.filter((x) => /^강의일/.test(x.title)).length, 1);
  // 「학교 계정」이라는 짧은 제목이 이미 있으면 붙이지 않는다.
  const forms2 = installedForms({ intake: [{ kind: 'choice', title: '학교 계정' }, { kind: 'text', title: '강의일' }] });
  gasHarness({ now: '2027-03-01T09:00', props: installedProps, forms: forms2, sheets: installedSheets(), rows: [] }).setup();
  assert.equal(forms2.FI.items.filter((x) => /학교/.test(x.title)).length, 1);
  // 빠진 과정은 드롭다운으로, 회차는 따로 한 번만 붙는다.
  for (const f of [forms.FI, forms.FR, forms.FF]) {
    assert.equal(f.items.find((x) => x.title === '과정').kind, 'list');
    assert.equal(f.items.filter((x) => /^회차/.test(x.title)).length, 1, `${f.id}: 회차 한 번`);
    assert.equal(f.items.find((x) => /^강의일/.test(x.title)).kind, 'text', '예전 글 문항은 응답 열이 갈라지지 않게 그대로 둔다');
  }
  // 이미 있는 과정 드롭다운은 지금 과정 목록으로 고치고, 예전 글 과정 문항은 지우거나 늘리지 않는다.
  const forms3 = installedForms({ intake: [{ kind: 'list', title: '과정', choices: ['talk'] }, { kind: 'date', title: '강의일', required: true }, { kind: 'text', title: '회차' }] });
  forms3.FR.items.push(...fakeForm('tmp', [{ kind: 'text', title: '과정 (예: talk 또는 수업 이름)' }]).items);
  const g3 = gasHarness({ now: '2027-03-01T09:00', props: installedProps, forms: forms3, sheets: installedSheets(), rows: [] });
  g3.setup();
  assert.deepEqual([...forms3.FI.items.find((x) => x.title === '과정').choices], [...g3.call('courseChoices_()')]);
  assert.equal(forms3.FI.items.filter((x) => /^(과정|강의일|회차)/.test(x.title)).length, 3, '이미 있는 문항은 다시 넣지 않는다');
  assert.equal(forms3.FR.items.filter((x) => /^과정/.test(x.title)).length, 1);
  assert.equal(forms3.FR.items.find((x) => /^과정/.test(x.title)).kind, 'text');
});

test('GA17: 같은 이름 파일은 --force 없이 덮어쓰지 않고, --session이나 --force로만 만든다', () => {
  const dir = tmp();
  try {
    const out = path.join(dir, 'o');
    const base = ['proposal', '--lecture', 'talk', '--org', '시험', '--date', '2027-03-02', '--out', out];
    assert.equal(runCli(base).status, 0);
    const file = path.join(out, '제안서_시험_talk_2027-03-02.html');
    fs.writeFileSync(file, '손으로 고친 제안서');
    const again = runCli(base);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /^오류: 이미 같은 이름의 파일이 있습니다: .*--session.*--force/);
    assert.equal(fs.readFileSync(file, 'utf8'), '손으로 고친 제안서', '기존 파일 보존');
    for (const s of ['오전', '오후']) assert.equal(runCli([...base, '--session', s]).status, 0, s);
    assert.ok(fs.existsSync(path.join(out, '제안서_시험_talk_2027-03-02_오전.html')));
    assert.ok(fs.existsSync(path.join(out, '제안서_시험_talk_2027-03-02_오후.html')));
    assert.equal(runCli([...base, '--force']).status, 0);
    assert.notEqual(fs.readFileSync(file, 'utf8'), '손으로 고친 제안서');
    // 여러 파일을 쓰는 명령은 하나라도 겹치면 아무것도 쓰지 않는다.
    fs.writeFileSync(path.join(dir, 'in.csv'), '기기\n노트북\n');
    const intake = ['intake', '--lecture', 'talk', '--org', '시험', '--in', path.join(dir, 'in.csv'), '--out', out];
    fs.writeFileSync(path.join(out, '사전점검_시험_talk.html'), '기존');
    const blocked = runCli(intake);
    assert.equal(blocked.status, 1);
    assert.ok(!fs.existsSync(path.join(out, '사전점검_시험_talk.md')), '앞 파일도 쓰지 않았다');
    assert.equal(runCli([...intake, '--force']).status, 0);
    // emails · report · demo도 같은 규칙
    const em = ['emails', '--lecture', 'talk', '--org', '시험', '--date', '2027-03-02', '--out', out];
    assert.equal(runCli(em).status, 0);
    assert.equal(runCli(em).status, 1);
    assert.equal(runCli([...em, '--session', '오후']).status, 0);
    assert.ok(fs.existsSync(path.join(out, '안내메일_시험_talk_2027-03-02_오후.json')));
    fs.writeFileSync(path.join(dir, 'rv.json'), '[]');
    const rp = ['report', '--lecture', 'talk', '--org', '시험', '--reviews', path.join(dir, 'rv.json'), '--out', out];
    assert.equal(runCli(rp).status, 0);
    assert.equal(runCli(rp).status, 1);
    const demoOut = path.join(dir, 'demo');
    assert.equal(runCli(['demo', '--out', demoOut]).status, 0);
    const d2 = runCli(['demo', '--out', demoOut]);
    assert.equal(d2.status, 1);
    assert.match(d2.stderr, /이미 같은 이름의 파일/);
    assert.equal(runCli(['demo', '--out', demoOut, '--force']).status, 0);
    assert.match(runCli(['--help']).stdout, /--session[\s\S]*--force/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GA18: 보호 폴더 안의 「..내보내기」처럼 점 두 개로 시작하는 폴더 이름도 보호 폴더 안으로 본다', () => {
  const dir = tmp();
  try {
    const guarded = path.join(dir, 'guarded');
    fs.mkdirSync(guarded);
    assert.throws(() => outDir(path.join(guarded, '..내보내기'), [guarded]), /보호된 폴더에는 쓰지 않습니다/);
    assert.throws(() => outDir(path.join(guarded, '..', 'guarded', 'x'), [guarded]), /보호된 폴더/);
    assert.ok(outDir(path.join(dir, '..guarded-sibling'), [guarded]), '보호 폴더 밖의 비슷한 이름은 된다');
    assert.equal(isEscaping('..내보내기'), false);
    assert.equal(isEscaping(`..${path.sep}x`), true);
    assert.equal(isEscaping('..'), true);
    assert.equal(inside(path.join(guarded, '..내보내기'), guarded), true);
    const r = runCli(['proposal', '--lecture', 'talk', '--org', 'a', '--out', path.join(ROOT, 'experiences', 'shift-lectures', '..내보내기')]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /보호된 폴더에는 쓰지 않습니다/);
    assert.ok(!fs.existsSync(path.join(ROOT, 'experiences', 'shift-lectures', '..내보내기')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GAS GA19: 빈 일정ID를 붙이는 중이나 보내는 중에 시트가 정렬돼도 A의 기록이 B 줄에 쓰이지 않는다', () => {
  // ID를 처음 쓴 직후 정렬(역순)이 일어난다.
  let sortedOnId = false;
  const reverseBody = (data) => { const body = data.splice(1); body.reverse(); data.push(...body); };
  const g = gasHarness({
    now: '2027-03-01T09:00',
    rows: [gasRow('', { org: '가', email: 'a@example.com' }), gasRow('', { org: '나', email: 'b@example.com' }), gasRow('', { org: '다', email: 'c@example.com' })],
    onSetValue: (_r, _c, v, data) => { if (!sortedOnId && /^S270301-/.test(String(v))) { sortedOnId = true; reverseBody(data); } },
  });
  const r = g.run();
  assert.equal(sortedOnId, true);
  assert.equal(r.errors.length, 0);
  const ids = ['가', '나', '다'].map((o) => g.byOrg(o, '일정ID'));
  assert.equal(new Set(ids).size, 3, '줄마다 다른 ID');
  assert.ok(ids.every((id) => /^S270301-/.test(id)));
  assert.equal(g.drafts.length, 3);
  for (const [org, mail] of [['가', 'a@example.com'], ['나', 'b@example.com'], ['다', 'c@example.com']]) {
    assert.match(g.byOrg(org, 'sent_d1'), /^초안\(2027-03-02\)/, org);
    const id = g.byOrg(org, '일정ID');
    assert.ok(g.drafts.some((d) => d[0] === mail), mail);
    const meta = JSON.parse(g.store[`draft:${id}:D-1`]);
    assert.equal(meta.to, mail, `${org}: 초안 ID를 자기 일정ID로 기억`);
    assert.equal(meta.date, '2027-03-02');
  }
  // 보내는 중에 누군가 그 줄의 내용을 다른 강의로 바꿔 쓰면(같은 ID, 다른 기관) 기록하지 않고 알린다.
  const h = gasHarness({
    now: '2027-03-01T09:00', mode: 'SEND',
    rows: [gasRow('K1', { org: '가' })],
    onDeliver: (_a, data) => { data[1][1] = '바뀐기관'; },
  });
  const res = h.run();
  assert.equal(h.sent.length, 1);
  assert.equal(h.cell('K1', 'sent_d1'), '', '바뀐 줄에는 보냄 기록을 쓰지 않는다');
  assert.ok(res.errors.some((e) => /바뀌어 기록하지 않았습니다/.test(e.error)));
  assert.ok(h.store['sent:K1:D-1:2027-03-02:SEND'], '속성에는 보낸 기록이 남아 다시 보내지 않는다');
});

test('GAS GA20 · CA4: 보낼 기간이 지난 빈 칸만 「기한지남(강의일)」로 적고, 차 있는 초안 칸은 덮어쓰지 않는다', () => {
  const g = gasHarness({ now: '2027-03-03T09:00', rows: [gasRow('X1')] });
  const r = g.run();
  assert.equal(g.cell('X1', 'sent_d7'), '기한지남(2027-03-02)');
  assert.equal(g.cell('X1', 'sent_d1'), '기한지남(2027-03-02)');
  assert.match(g.cell('X1', 'sent_d1_followup'), /^초안\(2027-03-02\)/, 'D+1은 기간 안이라 만든다');
  assert.equal(g.cell('X1', '상태메모'), '기한지남(미발송): D-7 (2027-03-02) / 기한지남(미발송): D-1 (2027-03-02)', '두 단계 메모를 합쳐 남긴다');
  assert.equal(r.expired, 2);
  assert.equal(r.done, 1);
  const again = g.run();
  assert.equal(again.expired, 0, '이미 적힌 기한지남은 다시 세지 않는다');
  assert.equal(again.done, 0);
  // 강의일을 바꿔도 다른 날짜의 기한지남 기록이 있는 칸은 짐작해 보내지 않는다(칸을 비우면 다시 판단).
  const row = g.data[1].slice();
  row[8] = '2027-03-10';
  row[10] = ''; row[11] = ''; row[12] = ''; row[15] = '';
  const moved = gasHarness({ now: '2027-03-09T09:00', rows: [row] });
  assert.equal(moved.run().done, 1);
  assert.match(moved.cell('X1', 'sent_d1'), /^초안\(2027-03-10\)/);
  assert.equal(moved.cell('X1', 'sent_d7'), '기한지남(2027-03-10)');
  // CA4: SEND로 바꾸지 않은 채 기간이 지난 초안 칸은 그대로 두고 상태메모로만 알린다.
  for (const mode of ['DRAFT', 'SEND']) {
    const stale = gasHarness({ now: '2027-03-03T09:00', mode, rows: [gasRow('X3', { sent: ['', '초안(2027-03-02) 2027-03-01 09:00', '', ''] })] });
    const sr = stale.run();
    assert.equal(stale.cell('X3', 'sent_d1'), '초안(2027-03-02) 2027-03-01 09:00', `${mode}: 초안 칸을 덮어쓰지 않는다`);
    if (mode === 'SEND') assert.match(stale.cell('X3', '상태메모'), /초안 확인필요\(기간지남\): D-1 \(2027-03-02\) — 직접 보냈다면 보냄\(2027-03-02\)으로 바꿔 주세요/);
    assert.equal([...stale.sent, ...stale.drafts].filter((x) => /준비물 안내/.test(x[1])).length, 0, `${mode}: 지난 D-1은 보내지 않는다`);
    assert.equal(sr.expired, 1, `${mode}: 빈 D-7 칸만 기한지남`);
  }
  // 보낸 기록이 속성에만 있는 지난 단계는 기한지남 대신 그 기록을 채운다.
  const prior = gasHarness({ now: '2027-03-03T09:00', rows: [gasRow('X2')], props: { 'sent:X2:D-1:2027-03-02:DRAFT': '초안(2027-03-02) 2027-03-01 09:00' } });
  prior.run();
  assert.equal(prior.cell('X2', 'sent_d1'), '초안(2027-03-02) 2027-03-01 09:00');
});

test('GAS GA21: DRAFT로 만든 초안을 Gmail에서 고친 뒤 SEND로 바꾸면 고친 초안을 그대로 보낸다', () => {
  const draftStore = new Map();
  const draft = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('G1'), gasRow('G2', { email: 'old@example.com' })], draftStore });
  draft.run();
  const key1 = 'draft:G1:D-1';
  const meta1 = JSON.parse(draft.store[key1]);
  assert.deepEqual(meta1, { draftId: meta1.draftId, to: 'edu@example.com', lectureId: 'talk', date: '2027-03-02', org: '기관G1', audience: 'company', people: 10 }, '초안 ID와 받는 사람 · 과정 · 강의일 · 기관 · 대상 · 인원을 기억한다');
  const id1 = meta1.draftId;
  // 운영자가 Gmail에서 제목과 본문을 고친다.
  Object.assign(draftStore.get(id1), { subject: '[SYNK SHIFT] 고친 제목', text: '고친 본문' });
  // G2는 그사이 담당자 이메일이 바뀌었다.
  const send = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('G1', { sent: ['', draft.cell('G1', 'sent_d1'), '', ''] }), gasRow('G2', { email: 'new@example.com', sent: ['', draft.cell('G2', 'sent_d1'), '', ''] })], props: draft.store, draftStore });
  const r = send.run();
  assert.equal(r.done, 1);
  const g1 = send.sent.find((x) => x[0] === 'edu@example.com');
  assert.equal(g1[1], '[SYNK SHIFT] 고친 제목');
  assert.equal(g1[2], '고친 본문');
  assert.equal(g1[3].fromDraft, true, 'draft.send()로 보냈다');
  assert.ok(!draftStore.has(id1), '보낸 초안은 임시보관함에서 빠진다');
  assert.equal(send.store[key1], undefined, '초안 ID 기록을 지운다');
  assert.match(send.cell('G1', 'sent_d1'), /^보냄\(2027-03-02\)/);
  // GA1: 받는 사람이 바뀌면 예전 초안도, 새 메일도 보내지 않고 확인필요로 멈춘다.
  assert.equal(send.sent.length, 1);
  assert.ok(!send.sent.some((x) => /example\.com/.test(x[0]) && x[0] !== 'edu@example.com'));
  assert.match(send.cell('G2', 'sent_d1'), /^초안\(2027-03-02\)/, '발송 칸은 그대로');
  assert.match(send.cell('G2', '상태메모'), /확인필요\(D-1\)/);
  // GA25: 초안이 사라졌으면(운영자가 Gmail에서 직접 보냈을 수 있다) 새로 보내지 않는다.
  const gone = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('G3', { sent: ['', '초안(2027-03-02) 2027-03-01 09:00', '', ''] })], props: { 'draft:G3:D-1': JSON.stringify({ draftId: 'DRAFT999', to: 'edu@example.com', lectureId: 'talk', date: '2027-03-02' }) } });
  assert.equal(gone.run().done, 0);
  assert.equal(gone.sent.length, 0, '중복 발송 0건');
  assert.match(gone.cell('G3', '상태메모'), /확인필요\(D-1\): 기존 기록\(초안\(2027-03-02\) 2027-03-01 09:00\)이 있으나 보낼 초안과 맞지 않아 건너뛰었습니다/);
  // GA24: 예전 판처럼 초안 ID만 글자로 남았거나 기록이 없으면 무효로 보고 멈춘다.
  for (const props of [{ 'draft:G4:D-1': 'DRAFT1' }, {}]) {
    const old = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('G4', { sent: ['', '초안(2027-03-02) 2027-03-01 09:00', '', ''] })], props, draftStore: new Map([['DRAFT1', { to: 'edu@example.com', subject: 's', text: 't' }]]) });
    assert.equal(old.run().done, 0);
    assert.equal(old.sent.length, 0);
    assert.match(old.cell('G4', '상태메모'), /확인필요/);
  }
});

test('GAS GA1 · GA2 · GA16: 받는 사람 · 과정이 바뀐 초안은 보내지 않고, 줄의 여러 경고를 합쳐 상태메모에 남긴다', () => {
  const draftStore = new Map();
  // D-7과 D-1 초안을 같은 줄에 만든다(03-01: D-1 창, D-7 창 끝은 02-28이라 D-7은 하루 전 초안으로 둔다).
  const d7 = gasHarness({ now: '2027-02-28T09:00', rows: [gasRow('H1', { email: 'old-edu@example.com' })], draftStore });
  d7.run();
  const d1 = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('H1', { email: 'old-edu@example.com', sent: [d7.cell('H1', 'sent_d7'), '', '', ''] })], props: d7.store, draftStore });
  d1.run();
  assert.equal(draftStore.size, 2);
  // 담당자 이메일이 old-edu → edu로 바뀐 뒤 SEND. 두 초안 모두 보내지 않는다.
  const sent = [d7.cell('H1', 'sent_d7'), d1.cell('H1', 'sent_d1'), '', ''];
  const s1 = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('H1', { email: 'edu@example.com', sent })], props: d1.store, draftStore });
  s1.run();
  assert.equal(s1.sent.length, 0, '예전 받는 사람 초안 발송 0건');
  assert.equal(draftStore.size, 2, '초안은 지우지 않는다');
  assert.match(s1.cell('H1', '상태메모'), /^초안 확인필요\(기간지남\): D-7 \(2027-03-02\) — .* \/ 확인필요\(D-1\)/, '앞 단계 메모를 뒤 단계가 지우지 않는다');
  // 과정이 talk → report로 바뀌어도 보내지 않는다.
  const s2 = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('H1', { email: 'old-edu@example.com', lecture: 'report', sent })], props: d1.store, draftStore });
  s2.run();
  assert.equal(s2.sent.length, 0, '예전 과정 초안 발송 0건');
  assert.match(s2.cell('H1', '상태메모'), /확인필요\(D-1\)/);
  // 받는 사람 주소가 다른 주소를 포함만 하는 경우(abc-edu@ ⊃ edu@)도 같은 주소로 보지 않는다.
  const g = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [] });
  g.ctx.__d = (to) => ({ getMessage: () => ({ getTo: () => to }) });
  assert.equal(g.call("draftHasRecipient_(__d('old-edu@example.com'), 'edu@example.com')"), false);
  assert.equal(g.call("draftHasRecipient_(__d('담당 <EDU@example.com>'), 'edu@example.com')"), true);
  assert.equal(g.call("draftHasRecipient_(__d('담당 <EDU@example.com>, x@example.com'), 'edu@example.com')"), false, 'GA15: 다른 받는 사람이 섞이면 보내지 않는다');
  assert.equal(g.call("draftHasRecipient_({ getMessage: function () { throw new Error('x'); } }, 'edu@example.com')"), false, '조회 오류면 보내지 않는다');
});

test('GA23: 기관 칸이 있는데 모두 비어 있으면 조용히 전부 세지 않고, 응답이 참석 인원보다 많으면 알린다', () => {
  const rows = [{ '기관 이름': '', 기기: '노트북' }, { '기관 이름': '', 기기: '휴대폰만' }];
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', responses: rows });
  assert.equal(s.total, 0);
  assert.equal(s.filterBreakdown.blankOrg, 2);
  assert.ok(s.sessionWarnings.some((w) => /모든 응답의 기관 이름이 비어 있어 2건을 집계하지 않았습니다/.test(w)));
  assert.match(renderIntakeChecklistHtml(s), /집계 메모/);
  const solo = analyzeIntake({ lectureId: 'talk', org: '한빛물류', responses: [{ 기기: '노트북' }] });
  assert.equal(solo.total, 1, '기관 칸이 아예 없는 자료는 그대로 센다');
  assert.equal(solo.sessionWarnings.length, 0);
  const rv = (i) => ({ consent: 'anonymous', outputMade: `결과${i}` });
  const rep = buildImpactReport({ org: 'a', lectureId: 'talk', attendees: 2, reviews: [rv(1), rv(2), rv(3)], followups: [{ stillUsing: true }] });
  assert.deepEqual(rep.overAttendee, { reviews: true, followups: false });
  assert.equal(rep.responseRateRaw, 1.5);
  assert.ok(rep.warnings.some((w) => /후기 응답 3건이 참석 인원 2명보다 많습니다/.test(w)));
  const html = renderImpactReportHtml(rep);
  assert.match(html, /응답 3\/2건 \(참석 인원 초과\)/);
  assert.ok(!html.includes('응답률 100%'));
  assert.ok(!/확인 필요|중복·타 회차/.test(html), 'CA7: 고객사 보고서에는 운영자 지시가 없다');
  assert.match(renderReportCheckMd(rep), /후기 응답 3건이 참석 인원 2명보다 많습니다/, '경고는 운영자 확인 파일에 남는다');
  const blankRv = buildImpactReport({ org: 'a', lectureId: 'talk', reviews: [{ '기관 이름': '', '공개 동의': '익명 공개', '직접 만든 결과물': 'x' }] });
  assert.equal(blankRv.reviewCount, 0);
  assert.ok(blankRv.warnings.some((w) => /^후기: 기관 칸은 있는데/.test(w)));
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, 'rv.json'), JSON.stringify([rv(1), rv(2), rv(3)]));
    const r = runCli(['report', '--lecture', 'talk', '--org', 'a', '--attendees', '2', '--reviews', path.join(dir, 'rv.json'), '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /확인: 후기 응답 3건이 참석 인원 2명보다 많습니다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CA3 · GA4 · GA7: 법인 표기는 위치와 상관없이 맞추되 종류가 다르면 다른 기관, 연도 없는 강의일은 짐작하지 않는다', () => {
  assert.equal(normOrg('(주)한빛물류'), normOrg('한빛물류 주식회사'));
  assert.equal(normOrg('㈜ 한빛물류'), '한빛물류');
  for (const [a, b] of [['(주)한빛물류', '한빛물류 주식회사'], ['한빛물류 주식회사', '한빛물류(주)'], ['한빛물류(주)', '한빛물류'], ['(주)한빛물류', '한빛물류']]) assert.equal(orgsMatch(a, b), true, `${a} = ${b}`);
  assert.equal(orgsMatch('가상교육 주식회사', '(재)가상교육'), false, '둘 다 법인 표기가 있고 종류가 다르면 다른 기관');
  assert.equal(orgsMatch('', ''), false);
  assert.equal(toYmd('2027-02-17(수)'), '2027-02-17');
  assert.equal(toYmd('2027.02.17 (수)'), '2027-02-17');
  assert.equal(toYmd('2027년 2월 17일 (수)'), '2027-02-17');
  assert.equal(toYmd('2/17/2027'), '2027-02-17', '구글 시트 미국식 내보내기');
  assert.equal(toYmd('2/30/2027'), '', '없는 날짜');
  assert.equal(toYmd('2월 17일'), '', '연도가 없으면 짐작하지 않는다');
  assert.equal(toYmd('02-17'), '');
  assert.equal(toYmd('2027-02-30'), '');
  const row = (org, date) => ({ '기관 이름': org, '강의일 (예: 2027-02-17)': date, 기기: '노트북' });
  const s = analyzeIntake({ lectureId: 'talk', org: '(주)한빛물류', date: '2027-02-17', responses: [
    row('(주)한빛물류', '2027-02-17(수)'), row('한빛물류 주식회사', '2/17/2027'), row('한빛물류', '2027.02.17 (수)'), row('한빛물류(주)', '2월 17일'),
    row('다른물류', '2027-02-17'), row('(재)한빛물류', '2027-02-17'), row('한빛', '2027-02-17'),
  ] });
  assert.equal(s.total, 3);
  assert.equal(s.filterBreakdown.excludedOrg, 3);
  assert.equal(s.filterBreakdown.unparseableDate, 1);
  assert.ok(s.sessionWarnings.some((w) => /제외된 기관: .*\(재\)한빛물류\(1건\).*한빛\(1건\)|제외된 기관: .*한빛\(1건\)/.test(w)));
  assert.ok(s.sessionWarnings.some((w) => /알아볼 수 없는 강의일: 2월 17일\(1건\)/.test(w)));
  assert.match(renderIntakeChecklistMd(s), /제외된 기관: /);
  const rep = buildImpactReport({ org: '(주)한빛물류', date: '2027-02-17', lectureId: 'talk', reviews: [
    { '기관 이름': '한빛물류 주식회사', '강의일 (예: 2027-02-17)': '2027년 2월 17일 (수)', '공개 동의': '익명 공개', '직접 만든 결과물': 'x' },
    { '기관 이름': '한빛물류 주식회사', '강의일 (예: 2027-02-17)': '2월 17일', '공개 동의': '익명 공개', '직접 만든 결과물': 'y' },
  ] });
  assert.equal(rep.reviewCount, 1);
  assert.deepEqual(rep.excludedSamples.reviews.unparseableDates, [{ text: '2월 17일', count: 1 }]);
});

test('PDF: 임시 프로필 폴더는 지우기를 몇 번 더 시도한다', () => {
  const dir = tmp();
  const target = path.join(dir, 'profile');
  fs.mkdirSync(path.join(target, 'a'), { recursive: true });
  fs.writeFileSync(path.join(target, 'a', 'x.txt'), 'x');
  assert.equal(removeDirWithRetry(target), true);
  assert.ok(!fs.existsSync(target));
  fs.rmSync(dir, { recursive: true, force: true });
});

/* 13 ─ 3차 교차 검수 · Fable 설계 조건 회귀 시험 */

test('GAS GA9 · GA11: 참고 표 옆에 운영자 칸이 있으면 덮어쓰지 않고, 두세 번 다시 설치해도 참고 표가 늘지 않는다', () => {
  const headers = [...GAS_HEADERS, '참고: 폼 주소', '운영 메모'];
  const row = [...gasRow('P1'), '', '손으로 적은 메모'];
  const g = gasHarness({ now: '2027-03-01T09:00', headers, props: installedProps, forms: installedForms(), sheets: installedSheets(), rows: [row] });
  g.setup();
  assert.equal(g.data[0][17], '운영 메모', 'Q열 머리 보존');
  assert.equal(g.data[1][17], '손으로 적은 메모', 'Q열 값 보존');
  const refCols = () => g.data[0].map((h, i) => (h === '참고: 폼 주소' ? i : -1)).filter((i) => i >= 0);
  const first = refCols();
  assert.equal(first.length, 2, '원래 P열 + 새 참고 표 하나');
  assert.equal(first[1], 19, '맨 오른쪽에서 한 칸 띄운 자리(T열)');
  assert.equal(g.data[1][19], '사전 환경 점검');
  g.setup();
  g.setup();
  assert.deepEqual(refCols(), first, '다시 설치해도 참고 표가 오른쪽으로 늘지 않는다');
  assert.equal(g.data[1][17], '손으로 적은 메모');
  assert.equal(g.data[0].length <= 21, true);
});

test('GAS GA10: 복사한 줄에 새 일정ID가 붙으면 발송 칸이 차 있을 때 상태메모로 알리고, 겹친 ID 안내는 발송 칸도 비우라고 한다', () => {
  const g = gasHarness({ now: '2027-02-24T09:00', rows: [gasRow('', { org: '복사', sent: ['초안(2027-03-02) 2027-02-23 09:00', '', '', ''] }), gasRow('', { org: '새줄' })] });
  g.run();
  assert.match(g.byOrg('복사', '일정ID'), /^S270224-/);
  assert.match(g.byOrg('복사', '상태메모'), /^새 일정ID 부여됨: 기존 줄을 복사했다면 발송 기록\(sent_\*\) 칸도 비워 주세요\./);
  assert.equal(g.byOrg('새줄', '상태메모'), '', '빈 줄에는 알리지 않는다');
  const dup = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('D1', { org: '가' }), gasRow('D1', { org: '나' })] });
  const r = dup.run();
  assert.equal(r.errors[0].error, '일정ID가 겹칩니다(D1). 복사한 줄의 일정ID와 발송 기록(sent_*) 칸을 함께 비우고 다시 실행하세요.');
});

test('GA3 · GA20 · Fable #5: 공개 동의는 정해 둔 말만 공개로 보고, 그 밖의 값은 비공개 + 운영자 경고', () => {
  for (const v of ['익명으로도 공개 거부', '실명은 공개하지 않습니다', '비공개(내부 참고용)', '공개 안 함', '아니요', '']) {
    assert.deepEqual(normalizeConsentDetailed(v), { consent: 'private', unrecognized: false }, v);
  }
  for (const v of ['익명 공개 원하지 않음', '익명 공개 X', '익명이라도 싫어요', '익명도 사양합니다', '검토 중']) {
    assert.deepEqual(normalizeConsentDetailed(v), { consent: 'private', unrecognized: true }, v);
  }
  for (const v of ['익명', '  익명   공개 ', '익명공개(실명제외)', 'Anonymous']) assert.equal(normalizeConsent(v), 'anonymous', v);
  for (const v of ['실명 공개', '이름 표기', 'NAMED']) assert.equal(normalizeConsent(v), 'named', v);
  for (const v of ['브랜드명 공개', '기관명 공개']) assert.deepEqual(normalizeConsentDetailed(v), { consent: 'private', unrecognized: true }, `GA2: ${v}는 사람 이름 동의가 아니다`);
  const rep = buildImpactReport({ lectureId: 'talk', reviews: [
    { consent: '익명 공개 원하지 않음', outputMade: 'a' }, { consent: '익명 공개 X', outputMade: 'b' }, { consent: '익명 공개', outputMade: 'c' },
  ] });
  assert.deepEqual(rep.consentCounts, { private: 2, anonymous: 1, named: 0 });
  assert.deepEqual(rep.outputs, ['c']);
  assert.ok(rep.warnings.some((w) => /알아듣지 못한 공개 동의 값을 비공개로 처리했습니다: .*익명 공개 원하지 않음\(1건\).*익명 공개 X\(1건\)/.test(w)));
  assert.match(renderReportCheckMd(rep), /알아듣지 못한 공개 동의 값/);
});

test('GA14: 공개 동의 칸이 여러 개면 가장 보수적인 값을 쓰고, 「공개 이름」 칸은 동의 칸으로 보지 않는다', () => {
  const r = normalizeReview({ '공개 동의 (선택)': '비공개', 공개: '이름 공개', '표기 이름': '가상 수강생', '직접 만든 결과물': 'x' });
  assert.equal(r.consent, 'private');
  const rep = buildImpactReport({ lectureId: 'talk', reviews: [
    { '공개 동의 (선택)': '비공개', 공개: '이름 공개', '표기 이름': '가상 수강생', '직접 만든 결과물': 'x' },
    { '공개 동의 (선택)': '익명 공개', 공개: '이름 공개', '직접 만든 결과물': 'y' },
  ] });
  assert.deepEqual(rep.consentCounts, { private: 1, anonymous: 1, named: 0 });
  assert.ok(rep.warnings.some((w) => /공개 동의 칸이 여러 개인데 값이 서로 다른 응답 2건/.test(w)));
  // 「공개 이름」은 표기 이름 칸이 먼저 가져가므로 동의 칸 충돌로 보지 않는다.
  const named = buildImpactReport({ lectureId: 'talk', reviews: [{ '공개 동의': '이름 공개', '공개 이름': '홍길동', '직접 만든 결과물': 'z' }] });
  assert.equal(named.consentCounts.named, 1);
  assert.equal(named.publicReviews[0].displayName, '홍길동');
  assert.ok(!named.warnings.some((w) => /공개 동의 칸이 여러 개/.test(w)));
});

test('GA5 · Fable #3: 「과정에서 기대하는 것」은 과정 칸이 아니고, 과정과 회차는 다른 칸이다', () => {
  const hit = (k, a) => k.includes(a);
  const m = matchColumns(['과정에서 기대하는 것', '회차 (예: 오전반, 같은 날 여러 반일 때만)'], [['course', COURSE_ALIASES], ['session', SESSION_ALIASES]], hit);
  assert.equal(m.has('course'), false);
  assert.equal(m.get('session'), '회차 (예: 오전반, 같은 날 여러 반일 때만)');
  assert.equal(matchColumns(['과정'], [['course', COURSE_ALIASES]], hit).get('course'), '과정');
  assert.equal(matchColumns(['과정 (예: talk)'], [['course', COURSE_ALIASES]], hit).get('course'), '과정 (예: talk)');
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', responses: [{ '기관 이름': '한빛물류', '과정에서 기대하는 것': '메일 빨리 쓰기', 기기: '노트북' }] });
  assert.equal(s.total, 1, '기대 칸 값 때문에 다른 과정으로 빠지지 않는다');
  assert.equal(s.goals[0].text, '메일 빨리 쓰기');
  assert.equal(s.matchedHeaders.goal, '과정에서 기대하는 것');
  assert.equal(s.matchedHeaders.course, undefined);
});

test('GA6 · CA2 · CA5 · GA19: 다른 날짜는 과정 거르기 전에 보고, 자유 문구 과정은 빈칸 응답을 날리지 않으며, 회차는 낱말로 맞춘다', () => {
  const row = (course, date, device = '노트북', extra = {}) => ({ '기관 이름': '한빛물류', 강의일: date, 과정: course, 기기: device, ...extra });
  // GA6: 다른 날짜의 다른 과정 행이 있으면 강의일 빈 행은 어느 회차인지 알 수 없어 뺀다.
  const g6 = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('talk', '2027-02-17'), row('', ''), row('report', '2027-02-18')] });
  assert.equal(g6.total, 1);
  assert.equal(g6.filterBreakdown.undatedExcluded, 1);
  // CA2: 카탈로그에 없는 자유 문구 「AI 교육」은 원문과 함께 알리고, 과정이 빈 응답은 그대로 센다.
  const ca2 = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('talk', '2027-02-17'), row('', '2027-02-17'), row('AI 교육', '2027-02-17')] });
  assert.equal(ca2.total, 2);
  assert.equal(ca2.filterBreakdown.blankCourse, 0);
  assert.equal(ca2.filterBreakdown.unknownCourse, 1);
  assert.ok(ca2.sessionWarnings.some((w) => /어느 과정인지 알 수 없는 응답 1건을 제외했습니다: AI 교육\(1건\)/.test(w)));
  // CA5 · GA19: --session 오후는 「report 오후」와 「talk 10」을 막고 「talk 오후」 · 회차 칸 「오후반」만 둔다.
  const sess = [row('talk 오후', '2027-02-17'), row('report 오후', '2027-02-17'), row('talk 10', '2027-02-17'), row('talk', '2027-02-17', '노트북', { 회차: '오후반' }), row('talk', '2027-02-17', '노트북', { 회차: '오전' })];
  const pm = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', session: '오후', responses: sess });
  assert.equal(pm.total, 2);
  assert.equal(pm.filterBreakdown.excludedCourse, 1, 'report 오후');
  assert.equal(pm.filterBreakdown.excludedSession, 1, '회차 칸 「오전」');
  assert.equal(pm.filterBreakdown.blankSession, 1, 'talk 10');
  assert.equal(sessionTokenMatch('talk 10', '1'), false);
  assert.equal(sessionTokenMatch('1반', '1'), true);
  // 회차 칸도 과정 칸도 없는 단독 자료는 --session을 파일 이름에만 붙인다.
  const solo = analyzeIntake({ lectureId: 'talk', session: '오후', responses: [{ 기기: '노트북' }] });
  assert.equal(solo.total, 1);
  assert.ok(solo.sessionWarnings.some((w) => /회차 칸과 과정 칸이 없어/.test(w)));
  // 후기도 같은 규칙: 회차 칸 기준.
  const rv = (s, o) => ({ '기관 이름': '한빛물류', 강의일: '2027-02-17', 과정: 'talk · 1번 「비개발자가 AI 셋과 일하는 법」', '회차 (예: 오전반, 같은 날 여러 반일 때만)': s, '공개 동의': '익명 공개', '직접 만든 결과물': o });
  const rep = buildImpactReport({ org: '한빛물류', date: '2027-02-17', lectureId: 'talk', session: '오후', reviews: [rv('오후', 'pm'), rv('오전', 'am')] });
  assert.deepEqual(rep.outputs, ['pm']);
  assert.equal(rep.matchedHeaders.reviews.session, '회차 (예: 오전반, 같은 날 여러 반일 때만)');
});

test('GA12 · GA18 · CA6: 보안 칸은 언제나 절로 나눠 보고, 부정 · 허용 표현은 절 전체가 맞을 때만 차단 아님', () => {
  assert.equal(isSecurityBlock({ restrictions: '사내망 문제 없습니다.' }), false);
  assert.equal(isSecurityBlock({ wifi: '사내망 문제 없습니다.' }), false);
  assert.equal(isSecurityBlock({ restrictions: '제한 없음, ChatGPT는 차단됩니다.' }), true);
  assert.equal(isSecurityBlock({ restrictions: '사용 가능한 건 사내 Copilot뿐입니다' }), true);
  assert.equal(isSecurityBlock({ restrictions: '접속 가능한 사이트가 제한적이에요' }), true);
  for (const neg of ['아니요', '모름', '잘 모르겠습니다', '특별히 없습니다', '없는 것 같아요', '모두 접속 가능합니다', '와이파이 원활합니다']) {
    assert.equal(isSecurityBlock({ restrictions: neg }), false, neg);
  }
});

test('GA13 · CA7 · CA9 · GA26: 고객사 보고서는 회차를 적고 운영자 경고를 싣지 않으며, 확인 파일에 매칭 · 제외 원문 · 자유 입력 원문이 남는다', () => {
  const dir = tmp();
  try {
    const rows = [
      { '기관 이름': '한빛물류', 강의일: '2027-02-17', 과정: 'talk', 회차: '오후', '공개 동의': '익명 공개', '직접 만든 결과물': '김가상이 만든 보고서', '가장 도움이 된 진행': '틀린 답 찾기' },
      { '기관 이름': '한빛', 강의일: '2027-02-17', 과정: 'talk', 회차: '오후', '공개 동의': '익명 공개', '직접 만든 결과물': '남의 결과' },
      { '기관 이름': '한빛물류', 강의일: '2027-02-30', 과정: 'talk', 회차: '오후', '공개 동의': '익명 공개 X', '직접 만든 결과물': '날짜 틀림' },
    ];
    fs.writeFileSync(path.join(dir, 'rv.json'), JSON.stringify(rows));
    fs.writeFileSync(path.join(dir, 'fu.json'), JSON.stringify([{ '기관 이름': '한빛물류', 강의일: '2027-02-17', 회차: '오후', '맡긴 업무': '박철수 팀 정산', '막힌 점': '표가 깨짐', '지금도 쓰나요': '예' }]));
    const r = runCli(['report', '--lecture', 'talk', '--org', '한빛물류', '--date', '2027-02-17', '--session', '오후', '--contact', '박철수', '--attendees', '1',
      '--reviews', path.join(dir, 'rv.json'), '--followups', path.join(dir, 'fu.json'), '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    const base = '한빛물류_talk_2027-02-17_오후';
    const html = fs.readFileSync(path.join(dir, `D14보고서_${base}.html`), 'utf8');
    assert.match(html, /강의일 2027-02-17 · 회차 오후/);
    assert.ok(!/확인 필요|게시·공유 전|제외된 기관|중복·타 회차/.test(html), '운영자 지시 없음');
    assert.ok(!html.includes('박철수'), '--contact 이름을 가린다');
    const check = fs.readFileSync(path.join(dir, `D14보고서_${base}.확인.md`), 'utf8');
    assert.match(check, /후기 칸 매칭: consent ← 공개 동의, org ← 기관 이름, date ← 강의일, course ← 과정, session ← 회차/);
    assert.match(check, /적용도 칸 매칭: .*taskName ← 맡긴 업무/);
    assert.match(check, /제외된 기관: 한빛\(1건\)/);
    assert.match(check, /알아볼 수 없는 강의일: 2027-02-30\(1건\)/);
    assert.match(check, /김가상이 만든 보고서/, '이름 칸이 없어 가리지 못한 자유 입력 원문을 운영자가 본다');
    assert.match(check, /이름 가림.{0,2} 팀 정산/);
    assert.match(check, /표가 깨짐/);
    assert.ok(check.includes(REPORT_CHECK_TEXT));
    assert.match(r.stdout, /발송 전 확인 파일: .*\.확인\.md/);
    assert.match(r.stdout, /확인: 후기: 제외된 기관: 한빛\(1건\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GA22: --force 없이는 배타 생성으로 기존 파일을 덮지 않고, 도중에 실패하면 이번 실행이 만든 파일만 되돌린다', async () => {
  const { writeSafe, main } = await import('../tools/shift-ops/cli.mjs');
  const dir = tmp();
  try {
    const f = path.join(dir, 'a.txt');
    fs.writeFileSync(f, '원래');
    assert.throws(() => writeSafe(dir, 'a.txt', '새 글'), /이미 같은 이름의 파일이 있습니다/);
    assert.equal(fs.readFileSync(f, 'utf8'), '원래');
    const created = [];
    writeSafe(dir, 'b.txt', 'b', { created });
    writeSafe(dir, 'a.txt', '덮어씀', { force: true, created });
    assert.deepEqual(created.map((c) => c.path), [path.join(dir, 'b.txt')], '덮어쓴 파일은 되돌리기 목록에 넣지 않는다');
    // report가 세 파일을 쓰는 도중(로그 단계) 실패하면 앞에서 만든 파일을 지운다.
    const out = path.join(dir, 'o');
    fs.writeFileSync(path.join(dir, 'rv.json'), '[]');
    const argv = ['report', '--lecture', 'talk', '--org', '시험', '--reviews', path.join(dir, 'rv.json'), '--out', out];
    assert.throws(() => main(argv, (msg) => { if (/^D\+14 보고서:/.test(msg)) throw new Error('중간 실패(시험)'); }), /중간 실패/);
    assert.deepEqual(fs.existsSync(out) ? fs.readdirSync(out) : [], [], '이번 실행이 만든 파일은 남지 않는다');
    // 미리 있던 파일은 실패해도 지키고, demo도 하나라도 실패하면 모두 되돌린다.
    const demoOut = path.join(dir, 'demo');
    fs.mkdirSync(demoOut);
    fs.writeFileSync(path.join(demoOut, '내 메모.txt'), '보존');
    assert.throws(() => main(['demo', '--out', demoOut], (msg) => { if (/^안내 메일 4통:/.test(msg)) throw new Error('마지막에 실패(시험)'); }), /마지막에 실패/);
    assert.deepEqual(fs.readdirSync(demoOut), ['내 메모.txt']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* 14 ─ 4차 교차 검수 회귀 시험(shift-ops-r4) */

test('GAS CA1 · GA5(4차): SEND에서 칸을 비우면 속성에 남은 옛 DRAFT 기록을 되살리지 않고 새로 보낸다', () => {
  const props = {
    'sent:K1:D-1:2027-03-02:DRAFT': '초안(2027-03-02) 2027-03-01 08:00',
    'draft:K1:D-1': JSON.stringify({ draftId: 'DRAFT1', to: 'edu@example.com', lectureId: 'talk', date: '2027-03-02', org: '기관K1', audience: 'company', people: 10 }),
  };
  const draftStore = new Map([['DRAFT1', { to: 'edu@example.com', subject: '옛 초안', text: '옛 본문' }]]);
  const g = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('K1')], props, draftStore });
  const r = g.run();
  assert.equal(r.done, 1);
  assert.equal(g.sent.length, 1);
  assert.notEqual(g.sent[0][3]?.fromDraft, true, '옛 초안이 아니라 새 메일');
  assert.match(g.cell('K1', 'sent_d1'), /^보냄\(2027-03-02\) 2027-03-01 10:00/);
  assert.equal(g.store['draft:K1:D-1'], undefined, '옛 초안 기록을 지운다');
  assert.ok(!/확인필요|초안/.test(g.cell('K1', '상태메모')), '정상 경로라 확인필요를 남기지 않는다');
  // 다시 돌려도 두 번 보내지 않는다.
  assert.equal(g.run().done, 0);
  assert.equal(g.sent.length, 1);
  // DRAFT 모드는 DRAFT · SEND 기록 모두로 초안 중복만 막는다.
  const d = gasHarness({ now: '2027-03-01T10:00', rows: [gasRow('K2')], props: { 'sent:K2:D-1:2027-03-02:SEND': '보냄(2027-03-02) 2027-03-01 08:00' } });
  d.run();
  assert.equal(d.drafts.length, 0);
  assert.equal(d.cell('K2', 'sent_d1'), '보냄(2027-03-02) 2027-03-01 08:00');
});

test('GAS GA6(4차): 날짜 없는 수동 「보냄」은 강의일을 옮겨도 조용히 완료되지 않고 확인필요로 드러난다', () => {
  const g = gasHarness({ now: '2027-03-08T09:00', mode: 'SEND', rows: [gasRow('B1', { date: '2027-03-09', sent: ['보냄', '보냄', '', ''] })] });
  const r = g.run();
  assert.equal(g.sent.length, 0);
  assert.equal(r.done, 0);
  assert.match(g.cell('B1', '상태메모'), /확인필요\(D-1\): 기존 기록\(보냄\)이 있으나 .*칸에 「보냄\(2027-03-09\)」을 적고/);
  const readme = fs.readFileSync(path.join(ROOT, 'tools', 'shift-ops', 'gas', 'README.md'), 'utf8');
  assert.match(readme, /보냄\(2027-03-02\)/);
  assert.ok(!/`보냄`이라고만 적으면/.test(readme));
});

test('GAS CA2 · GA29(4차): 기간이 지난 칸은 「초안(」일 때만 초안 확인필요, 예전 보냄 기록은 초안 미발송으로 적지 않는다', () => {
  const g = gasHarness({ now: '2027-03-03T09:00', mode: 'SEND', rows: [gasRow('E1', { sent: ['보냄 2027-02-24 09:00', '초안(2027-03-02) 2027-03-01 09:00', '', ''] })] });
  g.run();
  const memo = g.cell('E1', '상태메모');
  assert.match(memo, /^확인필요\(기간지남\): D-7 \(2027-03-02\) — 기존 기록\(보냄 2027-02-24 09:00\)/);
  assert.match(memo, /초안 확인필요\(기간지남\): D-1 \(2027-03-02\) — 직접 보냈다면 보냄\(2027-03-02\)으로 바꿔 주세요/);
  assert.ok(!/초안 미발송/.test(memo));
  assert.equal(g.cell('E1', 'sent_d7'), '보냄 2027-02-24 09:00', '칸은 그대로');
  // 같은 강의일의 보냄 · 기한지남은 조용히 건너뛴다.
  const ok = gasHarness({ now: '2027-03-03T09:00', mode: 'SEND', rows: [gasRow('E2', { sent: ['보냄(2027-03-02)', '기한지남(2027-03-02)', '', ''] })] });
  ok.run();
  assert.equal(ok.cell('E2', '상태메모'), '');
});

test('GAS CA3(4차): 단계를 모두 처리해 남길 메모가 없으면 묵은 확인필요 · 초안 · 오류 메모를 지우고, 다른 메모는 그대로 둔다', () => {
  const row = (id, memo, sent) => { const r = gasRow(id, { sent }); r[15] = memo; return r; };
  const g = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [
    row('M1', '확인필요(D-1): 기존 기록(보냄)이 있으나 …', ['보냄(2027-03-02)', '보냄(2027-03-02) 2027-03-01 09:00', '', '']),
    row('M2', '오류 2027-02-28 09:00: 담당자 이메일이 비었거나 형식이 맞지 않습니다', ['보냄(2027-03-02)', '', '', '']),
    row('M3', '초안 확인필요(기간지남): D-7 …', ['보냄(2027-03-02)', '보냄(2027-03-02)', '', '']),
    row('M4', '담당자 휴가, 3월 2일 복귀', ['보냄(2027-03-02)', '보냄(2027-03-02)', '', '']),
    row('M5', '확인필요(D-1): 예전 메모', ['보냄(2027-03-02)', '메일 보낸 듯', '', '']),
  ] });
  g.run();
  assert.equal(g.cell('M1', '상태메모'), '', '끝난 줄의 묵은 확인필요를 지운다');
  assert.equal(g.cell('M2', '상태메모'), '', '고쳐서 보낸 줄의 묵은 오류를 지운다');
  assert.match(g.cell('M2', 'sent_d1'), /^보냄\(2027-03-02\)/);
  assert.equal(g.cell('M3', '상태메모'), '');
  assert.equal(g.cell('M4', '상태메모'), '담당자 휴가, 3월 2일 복귀', '운영자 메모는 지우지 않는다');
  assert.match(g.cell('M5', '상태메모'), /확인필요\(D-1\): 기존 기록\(메일 보낸 듯\)/, '아직 막힌 줄은 새 경고로 남는다');
});

test('GAS GA15 · GA16 · GA26(4차): 초안 받는 사람이 하나뿐이고 참조가 없으며 기관 · 대상 · 인원까지 같을 때만 옛 초안을 보낸다', () => {
  const g = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [] });
  g.ctx.__m = (to, cc, bcc) => ({ getMessage: () => ({ getTo: () => to, getCc: () => cc, getBcc: () => bcc }) });
  assert.equal(g.call("draftHasRecipient_(__m('edu@example.com', '', ''), 'edu@example.com')"), true);
  assert.equal(g.call("draftHasRecipient_(__m('edu@example.com', 'boss@example.com', ''), 'edu@example.com')"), false, '참조가 섞이면 보내지 않는다');
  assert.equal(g.call("draftHasRecipient_(__m('edu@example.com', '', 'spy@example.com'), 'edu@example.com')"), false, '숨은 참조가 섞이면 보내지 않는다');
  assert.equal(g.call("draftHasRecipient_(__m('edu@example.com; edu@example.com', '', ''), 'edu@example.com')"), false);
  for (const [label, change] of [['기관', (r) => { r[1] = '바뀐기관'; }], ['대상', (r) => { r[5] = 'school'; }], ['인원', (r) => { r[7] = 40; }]]) {
    const draftStore = new Map();
    const d = gasHarness({ now: '2027-03-01T09:00', rows: [gasRow('Z1', { org: '원래기관' })], draftStore });
    d.run();
    const row = gasRow('Z1', { org: '원래기관', sent: ['', d.cell('Z1', 'sent_d1'), '', ''] });
    change(row);
    const s = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [row], props: d.store, draftStore });
    s.run();
    assert.equal(s.sent.length, 0, `${label}이 바뀐 옛 초안은 보내지 않는다`);
    assert.match(s.cell('Z1', '상태메모'), /확인필요\(D-1\)/, label);
    assert.equal(draftStore.size, 1, `${label}: 초안은 지우지 않는다`);
  }
  // 예전 판 초안 기록(기관 · 대상 · 인원 없음)도 보내지 않는다.
  const draftStore = new Map([['DRAFT1', { to: 'edu@example.com', subject: 's', text: 't' }]]);
  const old = gasHarness({ now: '2027-03-01T10:00', mode: 'SEND', rows: [gasRow('Z2', { sent: ['', '초안(2027-03-02) 2027-03-01 09:00', '', ''] })],
    props: { 'draft:Z2:D-1': JSON.stringify({ draftId: 'DRAFT1', to: 'edu@example.com', lectureId: 'talk', date: '2027-03-02' }) }, draftStore });
  old.run();
  assert.equal(old.sent.length, 0);
});

test('GAS GA19(4차): 참고 표 오른쪽 열 아래나 왼쪽 라벨 자리에 낯선 값이 있으면 덮어쓰지 않고 새 자리에 둔다', () => {
  const headers = [...GAS_HEADERS, '참고: 폼 주소', ''];
  let seq = 0;
  const mk = (left, right) => [...gasRow(`P${++seq}`), left, right];
  // 5행 오른쪽(보내기 방식 자리)에 운영자가 적은 값.
  const g = gasHarness({ now: '2027-03-01T09:00', headers, props: installedProps, forms: installedForms(), sheets: installedSheets(),
    rows: [mk('사전 환경 점검', 'https://old/i'), mk('', ''), mk('', ''), mk('', '김봄 연락처 메모')] });
  g.setup();
  assert.equal(g.data[4][17], '김봄 연락처 메모', '운영 값 보존');
  assert.equal(g.data[0][19], '참고: 폼 주소', '새 자리(T열)에 쓴다');
  // 왼쪽 라벨 자리에 낯선 값이 있어도 새 자리에 쓴다.
  const h = gasHarness({ now: '2027-03-01T09:00', headers, props: installedProps, forms: installedForms(), sheets: installedSheets(), rows: [mk('', ''), mk('계약 단가', '')] });
  h.setup();
  assert.equal(h.data[2][16], '계약 단가');
  assert.equal(h.data[0][19], '참고: 폼 주소');
  // 우리 값만 있으면 그 자리를 다시 쓰고 늘어나지 않는다.
  const k = gasHarness({ now: '2027-03-01T09:00', headers, props: installedProps, forms: installedForms(), sheets: installedSheets(), rows: [mk('사전 환경 점검', 'https://old/i')] });
  k.setup();
  k.setup();
  assert.equal(k.data[0].filter((x) => x === '참고: 폼 주소').length, 1);
  assert.equal(k.data[0][16], '참고: 폼 주소', '원래 자리를 다시 쓴다');
  assert.equal(k.data[4][17], '임시보관함(DRAFT)');
  assert.equal(k.data[5][17], '사전점검_응답');
});

test('GA1 · GA2(4차): 공개 후기 묶음에는 집계 경고(제외된 다른 기관 이름, 비공개 동의 원문)를 싣지 않는다', () => {
  const rep = buildImpactReport({ org: '한빛물류', lectureId: 'talk', reviews: [
    { '기관 이름': '한빛물류', '공개 동의': '익명 공개', '직접 만든 결과물': '공개 결과' },
    { '기관 이름': '비밀거래처', '공개 동의': '익명 공개', '직접 만든 결과물': '남의 결과' },
    { '기관 이름': '한빛물류', '공개 동의': '비공개 (담당 김봄)', '직접 만든 결과물': '숨길 결과' },
    { '기관 이름': '한빛물류', '공개 동의': '브랜드명 공개', '표기 이름': '홍길동', '직접 만든 결과물': '브랜드 결과' },
  ] });
  assert.ok(rep.warnings.some((w) => /비밀거래처/.test(w)));
  assert.ok(rep.warnings.some((w) => /김봄/.test(w)));
  assert.equal(rep.consentCounts.named, 0, '브랜드명 공개는 사람 이름 공개가 아니다');
  const md = renderPublicReviewPackMd(rep);
  for (const leak of ['비밀거래처', '김봄', '집계 메모', '숨길 결과', '홍길동', '브랜드 결과']) assert.ok(!md.includes(leak), leak);
  assert.match(md, /공개 결과/);
  assert.match(md, /공정위/);
  const check = renderReportCheckMd(rep);
  assert.match(check, /비밀거래처/);
  assert.match(check, /김봄/);
});

test('GA4 · GA20 · GA28(4차): 「공개 이름」 칸은 동의 칸이 아니고, 「공개 동의 (공개 이름은 선택 사항)」은 동의 칸이며, 「익명」 표기는 이름으로 가리지 않는다', () => {
  // GA4: 표기 이름 칸이 따로 있고 「공개 이름」에 이름이 적혀 있어도 동의 충돌 · 경고로 이름이 새지 않는다.
  const rep = buildImpactReport({ lectureId: 'talk', reviews: [{ '공개 동의': '익명 공개', '표기 이름': '', '공개 이름': '김봄', '직접 만든 결과물': '김봄이 만든 표' }] });
  assert.equal(rep.consentCounts.anonymous, 1);
  assert.ok(!rep.warnings.some((w) => /김봄/.test(w)), '공개 이름 값이 동의 경고에 새지 않는다');
  assert.equal(rep.publicReviews[0].outputMade, '[이름 가림]이 만든 표', '공개 이름 칸의 이름도 가린다');
  assert.equal(rep.matchedHeaders.reviews.consent, '공개 동의');
  // 공개 동의 칸이 없고 「공개 이름」만 있으면 그 칸을 동의 칸으로 쓰지 않는다(비공개).
  const only = normalizeReview({ '공개 이름': '김봄', '직접 만든 결과물': 'x' });
  assert.equal(only.consent, 'private');
  // GA20: 동의 칸 머리에 「공개 이름」이 들어 있어도 동의 칸으로 맞춘다.
  const g20 = buildImpactReport({ lectureId: 'talk', reviews: [{ '공개 동의 (공개 이름은 선택 사항)': '이름 공개', '표기 이름 (이름 공개를 고른 경우만)': '가상 수강생', '직접 만든 결과물': 'y' }] });
  assert.equal(g20.consentCounts.named, 1);
  assert.equal(g20.publicReviews[0].displayName, '가상 수강생');
  assert.equal(g20.matchedHeaders.reviews.consent, '공개 동의 (공개 이름은 선택 사항)');
  assert.equal(g20.matchedHeaders.reviews.displayName, '표기 이름 (이름 공개를 고른 경우만)');
  // GA28: 표기 이름 칸의 「익명」 · 「비공개」는 사람 이름이 아니다.
  const g28 = buildImpactReport({ lectureId: 'talk', reviews: [{ '공개 동의': '익명 공개', '표기 이름': '익명', '처음 걱정': '익명은 유지하고 싶어요', '직접 만든 결과물': '비공개 자료 없이 만든 표' }] });
  assert.equal(g28.publicReviews[0].beforeWorry, '익명은 유지하고 싶어요');
  assert.equal(g28.quotes[0].beforeWorry, '익명은 유지하고 싶어요');
  assert.equal(maskPersonalNames('비공개 자료', { extraNames: ['비공개', '해당 없음'] }), '비공개 자료');
});

test('GA3(4차): 두 글자 등록 이름 뒤에 호칭 · 직함이 오면 앞말과 상관없이 가리고, 호칭 없는 합성어는 그대로 둔다', () => {
  const m = (t, n) => maskPersonalNames(t, { extraNames: [n] });
  assert.equal(m('교육 담당 김봄 선생님이 도와주셨어요', '김봄'), '교육 담당 [이름 가림] 선생님이 도와주셨어요');
  assert.equal(m('강사 김봄님 설명이 좋았어요', '김봄'), '강사 [이름 가림]님 설명이 좋았어요');
  assert.equal(m('총무 김봄대리와 함께', '김봄'), '총무 [이름 가림]대리와 함께');
  assert.equal(m('인사 김봄 팀장', '김봄'), '인사 [이름 가림] 팀장');
  assert.equal(m('고객 지원 업무가 줄었어요', '지원'), '고객 지원 업무가 줄었어요', '호칭 없는 합성어는 그대로');
  assert.equal(m('고객 지원팀', '지원'), '고객 지원팀');
});

test('GA9 · GA10(4차): 과정 칸 없이 회차 칸에 과정 id를 적은 CSV를 나누고, 「talk PM」은 과정과 회차 둘 다 맞는다', () => {
  const row = (session, device) => ({ '기관 이름': '한빛물류', 강의일: '2027-02-17', 회차: session, 기기: device });
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('talk', '노트북'), row('report', '휴대폰만'), row('talk', '노트북')] });
  assert.equal(s.total, 2);
  assert.equal(s.filterBreakdown.excludedCourse, 1);
  assert.ok(s.sessionWarnings.some((w) => /회차 칸의 과정 id/.test(w)));
  // 회차 칸이 진짜 회차(오전 · 오후)뿐이면 과정으로 쓰지 않는다.
  const real = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('오전', '노트북'), row('오후', '노트북')] });
  assert.equal(real.total, 2);
  const lec = { lectureId: 'talk', lectureName: '1번 「비개발자가 AI 셋과 일하는 법」', lectureTitle: '비개발자가 AI 셋과 일하는 법' };
  assert.equal(courseMatchesLecture('talk PM', lec), true);
  assert.equal(courseMatchesLecture('talkative', lec), false);
  const pm = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', session: 'PM', responses: [
    { '기관 이름': '한빛물류', 강의일: '2027-02-17', 과정: 'talk PM', 기기: '노트북' },
    { '기관 이름': '한빛물류', 강의일: '2027-02-17', 과정: 'talk AM', 기기: '노트북' },
    { '기관 이름': '한빛물류', 강의일: '2027-02-17', 과정: 'report PM', 기기: '노트북' },
  ] });
  assert.equal(pm.total, 1);
});

test('GA11 · GA12 · GA17(4차): 알아볼 수 없는 강의일이 있으면 빈 강의일을 같은 회차로 단정하지 않고, 괄호 안 빈칸 법인 표기를 맞추며, 법인격이 섞이면 알린다', () => {
  const row = (org, date) => ({ '기관 이름': org, 강의일: date, 기기: '노트북' });
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', date: '2027-02-17', responses: [row('한빛물류', '2027-02-17'), row('한빛물류', '2월 18일'), row('한빛물류', '')] });
  assert.equal(s.total, 1);
  assert.equal(s.filterBreakdown.undatedExcluded, 1);
  assert.equal(s.filterBreakdown.undatedIncluded, 0);
  assert.ok(s.sessionWarnings.some((w) => /알아볼 수 없는 강의일 응답이 함께 있어/.test(w)));
  assert.equal(orgsMatch('( 주 ) 가상교육', '가상교육 주식회사'), true);
  assert.equal(orgsMatch('（ 재 ）가상교육', '재단법인 가상교육'), true);
  assert.equal(parseOrg('( 주 ) 가상교육').legal, 'corp');
  const mixed = analyzeIntake({ lectureId: 'talk', org: '가상교육', responses: [row('가상교육 주식회사', ''), row('(재)가상교육', '')] });
  assert.equal(mixed.total, 2);
  assert.ok(mixed.sessionWarnings.includes('같은 이름에 서로 다른 법인격(주식회사·재단법인 등) 응답이 함께 집계됐습니다. --org에 법인 표기를 넣어 구분해 주세요.'));
  const one = analyzeIntake({ lectureId: 'talk', org: '가상교육', responses: [row('가상교육 주식회사', ''), row('가상교육', '')] });
  assert.ok(!one.sessionWarnings.some((w) => /법인격/.test(w)));
});

test('GA18 · GA13 · CA4(4차): 「과정명에 대한 의견」은 과정 칸이 아니고, 「제한 없이 사용 가능」 같은 말은 차단으로 보지 않는다', () => {
  const hit = (k, a) => k.includes(a);
  for (const h of ['과정명에 대한 의견', '과정에서 기대하는 것', '강의명 관련 건의']) assert.equal(matchColumns([h], [['course', COURSE_ALIASES]], hit).has('course'), false, h);
  for (const h of ['과정명', '과정명 (예: talk)', '강의명', '과정']) assert.equal(matchColumns([h], [['course', COURSE_ALIASES]], hit).get('course'), h, h);
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', responses: [{ '기관 이름': '한빛물류', '과정명에 대한 의견': '보고서 과정도 듣고 싶어요', 기기: '노트북' }] });
  assert.equal(s.total, 1);
  for (const c of ['제한 없이 사용할 수 있습니다', '제한 없이 사용 가능합니다', '문제없이 잘 됩니다', '제한 없는 것으로 알고 있습니다', '차단 없이 잘 쓰고 있어요']) {
    assert.equal(isNonBlockClause(c), true, c);
    assert.equal(isSecurityBlock({ restrictions: c }), false, c);
  }
  for (const c of ['사용 가능한 건 사내 Copilot뿐입니다', '제한 없음, ChatGPT는 차단됩니다.', '제한 없이 쓰면 안 됩니다']) assert.equal(isSecurityBlock({ restrictions: c }), true, c);
});

test('GA25 · GA30(4차): 운영자 확인 파일에는 제외된 기관 원문을 다섯 개로 자르지 않고 모두 적는다', () => {
  const orgs = ['가1', '가2', '가3', '가4', '가5', '가6', '가7'];
  const s = analyzeIntake({ lectureId: 'talk', org: '한빛물류', responses: [{ '기관 이름': '한빛물류', 기기: '노트북' }, ...orgs.map((o) => ({ '기관 이름': o, 기기: '노트북' }))] });
  assert.ok(s.sessionWarnings.some((w) => /외 2가지/.test(w)), '경고 한 줄은 짧게');
  const md = renderIntakeChecklistMd(s);
  for (const o of orgs) assert.match(md, new RegExp(`${o}\\(1건\\)`), o);
  const rep = buildImpactReport({ org: '한빛물류', lectureId: 'talk', reviews: [{ '기관 이름': '한빛물류', '공개 동의': '익명 공개', '직접 만든 결과물': 'x' }, ...orgs.map((o) => ({ '기관 이름': o, '공개 동의': '익명 공개', '직접 만든 결과물': 'y' }))] });
  const check = renderReportCheckMd(rep);
  assert.match(check, /집계에서 뺀 원문 전체/);
  for (const o of orgs) assert.match(check, new RegExp(`후기 제외된 기관\\(7가지\\): .*${o}\\(1건\\)`), o);
  assert.ok(!renderPublicReviewPackMd(rep).includes('가7'));
});

test('GA7 · GA14 · CA5(4차): 반쯤 쓴 파일은 바로 지우고, 되돌리기는 우리가 만든 그 파일만 지우며, 되돌리면 안내한다', async () => {
  const { writeSafe, rollback, main } = await import('../tools/shift-ops/cli.mjs');
  const dir = tmp();
  try {
    // GA14: 쓰기 도중 실패(잘못된 내용)하면 배타 생성한 빈 파일을 남기지 않는다.
    assert.throws(() => writeSafe(dir, 'bad.txt', { not: 'text' }));
    assert.equal(fs.existsSync(path.join(dir, 'bad.txt')), false);
    // GA7: 다른 실행이 --force로 바꿔 넣은 파일은 되돌리지 않는다.
    const created = [];
    writeSafe(dir, 'c.txt', '우리 것', { created });
    writeSafe(dir, 'd.txt', '우리 것', { created });
    assert.ok(created.every((c) => c.path && c.ino != null && c.mtimeMs != null));
    writeSafe(dir, 'c.txt', '남의 것', { force: true });
    rollback(created);
    assert.equal(fs.readFileSync(path.join(dir, 'c.txt'), 'utf8'), '남의 것', '바꿔 넣은 파일은 지우지 않는다');
    assert.equal(fs.existsSync(path.join(dir, 'd.txt')), false, '우리가 만든 파일은 지운다');
    // CA5: 성공 경로 안내는 모든 파일을 만든 뒤에 하고, 실패해 되돌리면 그렇게 알린다.
    fs.writeFileSync(path.join(dir, 'rv.json'), '[]');
    const out = path.join(dir, 'o');
    const logs = [];
    const argv = ['report', '--lecture', 'talk', '--org', '시험', '--reviews', path.join(dir, 'rv.json'), '--out', out];
    assert.throws(() => main(argv, (msg) => { logs.push(msg); if (/^공개 가능 후기:/.test(msg)) throw new Error('중간 실패(시험)'); }), /중간 실패/);
    assert.ok(logs.includes('오류로 인해 이번 실행에서 만든 파일을 되돌렸습니다.'));
    assert.deepEqual(fs.readdirSync(out), []);
    const ok = [];
    main(argv, (msg) => ok.push(msg));
    const first = ok.findIndex((m) => /^D\+14 보고서:/.test(m));
    assert.ok(first >= 0);
    for (const m of ok.slice(first)) assert.ok(!/되돌렸습니다/.test(m));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PDF GA8(4차): --force는 같은 폴더 임시 파일에서 이름을 바꿔 넣어 심볼릭 링크 원본을 덮어쓰지 않는다', { timeout: 300000 }, (t) => {
  if (!findBrowser()) { t.skip('Chrome이나 Edge가 없어 실제 PDF로 확인하지 못했습니다(CHROME_PATH로 지정 가능).'); return; }
  const dir = tmp();
  try {
    const html = path.join(dir, 'a.html');
    fs.writeFileSync(html, htmlDocument({ title: 't', body: '<section class="page"><h1>시험</h1></section>' }));
    const target = path.join(dir, 'original.pdf');
    fs.writeFileSync(target, 'ORIGINAL');
    const link = path.join(dir, 'out.pdf');
    let linked = true;
    try { fs.symlinkSync(target, link, 'file'); } catch { linked = false; fs.writeFileSync(link, 'OLD'); }
    const r = renderPdfFromHtml(html, link, { force: true });
    assert.equal(r.ok, true, r.error);
    assert.equal(fs.readFileSync(link).subarray(0, 5).toString('latin1'), '%PDF-');
    if (linked) {
      assert.equal(fs.readFileSync(target, 'utf8'), 'ORIGINAL', '링크가 가리키던 원본은 그대로');
      assert.equal(fs.lstatSync(link).isSymbolicLink(), false, '링크 항목만 새 PDF로 바뀐다');
    }
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('출강 운영 카드가 쓰는 첫 강사 수상 목록이 없거나 비면 화면 공개 전 자료 점검이 먼저 막는다', async () => {
  const { createRequire } = await import('node:module');
  const { inspectData } = createRequire(import.meta.url)('../tools/build-shift-lectures.js');
  const lead = LIVE_INSTRUCTORS[0];
  // 운영 카드(catalog.mjs)는 첫 강사의 awards를 바로 자른다. 지금 자료는 배열이고 증거 두 줄을 채운다.
  assert.ok(Array.isArray(lead.awards) && lead.awards.length >= 2);
  assert.equal(INSTRUCTOR_CARD.evidence.length, 3);
  for (const awards of [undefined, [], 'x']) {
    // 이런 자료라면 운영 카드를 만드는 순간 깨지거나 증거가 빈다.
    if (awards === undefined) assert.throws(() => ({ ...lead, awards }).awards.slice(0, 2), TypeError);
    const bad = await inspectData({ INSTRUCTORS: [{ ...lead, awards }, ...LIVE_INSTRUCTORS.slice(1)] });
    assert.ok(bad.includes('첫 강사의 수상 목록(awards)이 없거나 비었음'), `${String(awards)}: ${bad.join(' / ')}`);
  }
  assert.deepEqual(await inspectData(), []);
});
