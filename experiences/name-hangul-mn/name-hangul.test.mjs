import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import source from '../../tools/lib/몽골이름한글.js';
import copy from '../synk-reserve/src/copy.js';
import { build } from './build.mjs';
import {
  GIFT_FORM_URL,
  GIFT_FORM_FIELDS,
  GIFT_FORM_TYPE_VALUE,
  GIFT_FORM_CONSENT_VALUE,
  GIFT_FORM_CURRENCIES,
  GIFT_FORM_MARKER,
  GIFT_FORM_INTRO_MN,
  localTodayISO,
  normalizeBudget,
  formatBudgetPreview,
  isValidEmail,
  isValidDate,
  validateGiftQuote,
  buildGiftQuoteBody,
  buildGiftQuoteParams,
} from './gift-form.mjs';

test('공개용 변환 결과는 댓글 정본과 일치하고 획과 펜과 견적 모듈은 원본 그대로다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-hangul-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const out = build(join(dir, 'site'));
  const { convert } = await import(pathToFileURL(join(out, 'engine.mjs')).href);
  const dictionary = Object.keys(source.정본사전);
  assert.ok(dictionary.length >= 134);
  const extra = ['Bat', 'Anujin', 'Saruul', 'Bolor', 'Tungalag', 'Дэлгэртуяа', 'Номинцэцэг', 'Мөнхгэрэлт', 'Батишиг', 'Gerelsuvd', 'Tsagaantsetseg', 'Батмөрөн', 'Мөнхнасанбаяржаргал', 'Бат-Эрдэнэ', 'Туул', 'Отгонбаясгалан', 'Наран'];
  for (const name of [...dictionary, ...extra]) {
    const expected = source.변환하기(name, { 이름게시물:true });
    assert.equal(expected.허용, true, name);
    const got = convert(name);
    assert.equal(got.후보[0], expected.한글, name);
    assert.deepEqual(got.후보, expected.후보, name);
  }
  assert.deepEqual(convert('Наран').후보, ['나란', '나랑']);
  assert.equal(convert('Bat').한글, '바트');
  assert.equal(convert('Бат-Эрдэнэ').한글, '바트에르데네');
  for (const name of ['Б.Анужин', 'Батболд Анужин', 'Bat Erdene']) {
    assert.match(convert(name).사유, /전체 이름/);
  }
  for (const name of ['', 'Г', '☀', '漢字', 'Чингис', 'Jennie', 'Бат'.repeat(1000)]) {
    const result = convert(name);
    assert.equal(result.허용, false, name);
    assert.doesNotMatch(result.사유, /전체 이름/);
  }
  for (const file of ['hangul-strokes.mjs', 'name-ink.mjs']) {
    assert.deepEqual(readFileSync(join(out, file)), readFileSync(join(import.meta.dirname, '../seoul-arrival', file)));
  }
  assert.deepEqual(readFileSync(join(out, 'gift-form.mjs')), readFileSync(join(import.meta.dirname, 'gift-form.mjs')));
  const preview = readFileSync(join(out, 'gift.webp'));
  assert.deepEqual(preview, readFileSync(join(import.meta.dirname, 'gift.webp')));
  assert.ok(preview.length>0 && preview.length<=300000);
  assert.throws(() => build(dir), /새 출력/);
  assert.throws(() => build(out), /새 출력/);
});

test('카드 자리는 그림이 오기 전부터 카드 크기만큼 비워 둔다', () => {
  // 크기가 없으면 화면을 옮긴 뒤에 그림이 펼쳐져 만든 카드가 화면 위로 밀려나고 선물 안내만 남는다.
  const html = readFileSync(join(import.meta.dirname,'index.html'),'utf8');
  const ink = readFileSync(join(import.meta.dirname,'ink.mjs'),'utf8');
  const size = name => ink.match(new RegExp('const ' + name + ' = (\\d+);'))[1];
  const card = html.match(/<img\b[^>]*\bid="card"[^>]*>/g);
  assert.equal(card?.length,1);
  assert.equal(card[0].match(/\bwidth="(\d+)"/)?.[1], size('CARD_WIDTH'));
  assert.equal(card[0].match(/\bheight="(\d+)"/)?.[1], size('CARD_HEIGHT'));
});

test('토픽 공부로 가는 길은 선물 견적과 사전예약 아래에 두고 몽골어로 연다', async () => {
  const { LANGS } = await import('../synk-level/copy.mjs');
  const html = readFileSync(join(import.meta.dirname,'index.html'),'utf8');
  const link = html.match(/<a\b[^>]*\bid="level"[^>]*>([^<]+)<\/a>/);
  const url = new URL(link[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
  assert.equal(url.origin + url.pathname, 'https://synk.im/level/');
  assert.deepEqual([...url.searchParams], [['lang','mn'],['from','name-hangul']]);
  assert.ok(LANGS.includes('mn'));
  assert.equal(link[1], 'TOPIK 4-р түвшний хичээлийг эхэлж үзэх →');
  const at = ['result','card','gift-quote','gift-panel','reserve','level'].map(id => html.indexOf('id="' + id + '"'));
  assert.ok(at.every((n,i) => n > (at[i-1] ?? 0)), at.join());
});

test('이름 선물 견적 대체 링크에는 문의 종류와 빈 조건만 싣고 화면 안 견적 칸에는 보기 글을 두지 않는다', () => {
  const html = readFileSync(join(import.meta.dirname,'index.html'),'utf8');
  assert.doesNotMatch(html, /class="gift-notes"/);
  const link = html.match(/<a\b[^>]*\bid="gift-quote"[^>]*>/g);
  assert.equal(link?.length,1);
  assert.match(link[0],/target="_blank"/);
  assert.match(link[0],/rel="noopener noreferrer"/);
  assert.match(link[0],/aria-expanded="false"/);
  assert.match(link[0],/aria-controls="gift-panel"/);
  const url = new URL(link[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
  const { FORM } = copy;
  assert.equal(url.origin + url.pathname, FORM.action.replace('/formResponse','/viewform'));
  assert.equal(url.hash + url.username + url.password, '');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['usp', FORM.type, FORM.body].sort());
  assert.equal(url.searchParams.get('usp'),'pp_url');
  assert.equal(url.searchParams.get(FORM.type),'LAB · 한국어 교육');
  const message = url.searchParams.get(FORM.body);
  const lines = message.split('\n');
  assert.equal(lines.length, 6);
  assert.equal(lines[0], '[Hangul name gift quote]');
  assert.equal(lines[1], GIFT_FORM_INTRO_MN);
  for (const i of [1,2,4]) {
    assert.match(lines[i],/^[А-ЯЁӨҮа-яёөү]/);
    assert.doesNotMatch(lines[i],/Budget \(with currency\):|Purchase timing:/);
  }
  assert.match(lines[2],/MNT/);
  assert.match(lines[2],/₮/);
  assert.doesNotMatch(lines[2],/\d/);
  assert.equal(lines[3], 'Budget (with currency):');
  assert.match(lines[4],/\d{4}-\d\d-\d\d/);
  assert.equal(lines[5], 'Purchase timing:');
  assert.doesNotMatch(message, /Анужин|아누진|@|\d[\d,]*\s*(?:원|₮|KRW|MNT|USD)|[₩$₮]\s*\d/i);

  for (const id of [
    'gift-panel', 'gift-form', 'gift-email', 'gift-email-error',
    'gift-budget', 'gift-currency', 'gift-budget-preview', 'gift-budget-error',
    'gift-date', 'gift-date-error', 'gift-consent', 'gift-consent-error',
    'gift-submit-error', 'gift-submit', 'gift-sent', 'gift-sent-email', 'gift-edit-again',
  ]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  const panelHtml = html.slice(html.indexOf('id="gift-panel"'), html.indexOf('</section>', html.indexOf('id="gift-panel"')));
  assert.doesNotMatch(panelHtml, /\bplaceholder\s*=/i);
  assert.match(panelHtml, /href="https:\/\/synk\.im\/privacy\/#website-contact"/);
  assert.match(html.match(/<input\b[^>]*\bid="gift-email"[^>]*>/)[0], /type="email"/);
  assert.match(html.match(/<input\b[^>]*\bid="gift-email"[^>]*>/)[0], /inputmode="email"/);
  assert.match(html.match(/<input\b[^>]*\bid="gift-email"[^>]*>/)[0], /autocomplete="email"/);
  assert.match(html.match(/<input\b[^>]*\bid="gift-budget"[^>]*>/)[0], /inputmode="numeric"/);

  const sentStart = html.indexOf('<div id="gift-sent"');
  const sentHtml = html.slice(sentStart, html.indexOf('</div>', sentStart) + 6);
  const sentText = sentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.doesNotMatch(sentText, /\d/);
  assert.doesNotMatch(sentText, /₮|₩|\$|MNT|KRW|USD|цаг|хоног|минут|маргааш|өнөөдөр/i);
  assert.match(sentText, /төлбөртэй/);
  assert.match(sentText, /үнэгүй/);
  assert.match(sentText, /захиалга/);
  assert.match(sentText, /төлбөр үүсээгүй/);
});

test('화면 안 견적 상수와 본문은 사전예약 양식과 정확히 맞물린다', () => {
  const { FORM } = copy;
  assert.equal(GIFT_FORM_URL, FORM.action);
  assert.deepEqual(GIFT_FORM_FIELDS, {
    email: FORM.email,
    type: FORM.type,
    body: FORM.body,
    consent: FORM.consent,
    fvv: 'fvv',
    pageHistory: 'pageHistory',
  });
  assert.equal(GIFT_FORM_TYPE_VALUE, 'LAB · 한국어 교육');
  assert.equal(GIFT_FORM_CONSENT_VALUE, FORM.consentValue);
  assert.deepEqual(GIFT_FORM_CURRENCIES, ['MNT', 'KRW', 'USD']);
  assert.equal(GIFT_FORM_MARKER, '[Hangul name gift quote]');

  const body = buildGiftQuoteBody({ budget: '50000', currency: 'MNT', date: '2027-01-15' });
  const lines = body.split('\n');
  assert.equal(lines.length, 5);
  assert.equal(lines[0], '[Hangul name gift quote]');
  assert.equal(lines[1], GIFT_FORM_INTRO_MN);
  assert.equal(lines.filter(l => l.startsWith('Budget (with currency):')).length, 1);
  assert.equal(lines.filter(l => l.startsWith('Purchase timing:')).length, 1);
  assert.equal(lines[2], 'Budget (with currency): 50000 MNT');
  assert.equal(lines[3], 'Purchase timing: 2027-01-15');
  assert.equal(lines[4], 'Sent from: /korean/name/ in-page');
  assert.doesNotMatch(body, /Анужин|아누진|Anujin|@/i);

  const params = buildGiftQuoteParams({
    email: ' buyer@example.com ',
    budget: '50,000',
    currency: 'MNT',
    date: '2027-01-15',
  });
  assert.ok(params instanceof URLSearchParams);
  assert.deepEqual([...params.keys()], [
    'emailAddress',
    'entry.1425474537',
    'entry.1372278933',
    'entry.1000387687',
    'fvv',
    'pageHistory',
  ]);
  assert.equal(params.get('emailAddress'), 'buyer@example.com');
  assert.equal(params.get('entry.1425474537'), 'LAB · 한국어 교육');
  assert.equal(params.get('entry.1372278933'), body);
  assert.equal(params.get('entry.1000387687'), FORM.consentValue);
  assert.equal(params.get('fvv'), '1');
  assert.equal(params.get('pageHistory'), '0');
  assert.doesNotMatch(params.toString(), /%D0%90%D0%BD%D1%83%D0%B6%D0%B8%D0%BD|Анужин|아누진|Anujin/i);
});

test('견적 입력 검증은 빈 값, 0원, 소수점, 앞자리 0, 달력 밖 날짜, 과거 날짜, 미동의를 보내기 전에 막는다', () => {
  // 로컬 새벽 시각에서도 UTC 어제가 되지 않고 기기 로컬 날짜를 반환한다.
  const morningLocal = new Date(2027, 0, 3, 1, 30, 0);
  assert.equal(localTodayISO(morningLocal), '2027-01-03');

  assert.equal(normalizeBudget('50000'), '50000');
  assert.equal(normalizeBudget('50,000'), '50000');
  assert.equal(normalizeBudget(' 50 000 '), '50000');
  assert.equal(normalizeBudget('1'), '1');
  for (const invalidBudget of ['', '   ', '0', '000', '0,000', '-1', '-50000', '50000.5', '10.00', '05000', '50000MNT', '50000₮', 'abc']) {
    assert.equal(normalizeBudget(invalidBudget), '', invalidBudget);
    assert.equal(formatBudgetPreview(invalidBudget, 'MNT'), '', invalidBudget);
  }
  assert.equal(formatBudgetPreview('50000', 'MNT'), '50,000 MNT');
  assert.equal(formatBudgetPreview('1200000', 'KRW'), '1,200,000 KRW');
  assert.equal(formatBudgetPreview('45', 'USD'), '45 USD');
  assert.equal(formatBudgetPreview('50000', 'EUR'), '');

  assert.equal(isValidEmail('buyer@example.com'), true);
  assert.equal(isValidEmail('  buyer@example.com  '), true);
  const invalidEmails = [
    '',
    '   ',
    'buyer',
    'buyer@',
    '@example.com',
    'buyer@example',
    'buy er@example.com',
    'buyer@example..com',
    'buyer@example.com.',
    'buyer@example.com,',
    'buyer@example.com;',
    '.buyer@example.com',
    'buyer.@example.com',
    'buy..er@example.com',
    'нараа@example.com',
    'buyer@example.сом',
    'buyer@-example.com',
    'buyer@example-.com',
  ];
  for (const invalidEmail of invalidEmails) {
    assert.equal(isValidEmail(invalidEmail), false, invalidEmail);
  }

  assert.equal(isValidDate('2026-12-25', '2026-12-25'), true);
  assert.equal(isValidDate('2027-01-15', '2026-12-25'), true);
  assert.equal(isValidDate('2028-02-29', '2026-12-25'), true);
  for (const invalidDate of ['', '2026-12-24', '2027-02-29', '2027-02-30', '2027-04-31', '2027-13-01', '2027-1-5', '2027/01/15']) {
    assert.equal(isValidDate(invalidDate, '2026-12-25'), false, invalidDate);
  }

  const base = {
    email: 'buyer@example.com',
    budget: '50,000',
    currency: 'MNT',
    date: '2027-01-15',
    consent: true,
  };
  const valid = validateGiftQuote(base, '2026-12-25');
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.errors, { email: '', budget: '', date: '', consent: '' });
  assert.deepEqual(valid.normalized, {
    email: 'buyer@example.com',
    budget: '50000',
    currency: 'MNT',
    date: '2027-01-15',
  });

  for (const invalidEmail of invalidEmails) {
    const verdict = validateGiftQuote({ ...base, email: invalidEmail }, '2026-12-25');
    assert.equal(verdict.ok, false, invalidEmail);
    assert.match(verdict.errors.email, /[А-ЯЁӨҮа-яёөү]/);
  }

  for (const [field, patch] of [
    ['email', { email: 'wrong-email' }],
    ['budget', { budget: '' }],
    ['budget', { budget: '0' }],
    ['budget', { budget: '50000.5' }],
    ['budget', { budget: '05000' }],
    ['budget', { currency: 'EUR' }],
    ['date', { date: '' }],
    ['date', { date: '2027-02-30' }],
    ['date', { date: '2026-12-24' }],
    ['consent', { consent: false }],
  ]) {
    const verdict = validateGiftQuote({ ...base, ...patch }, '2026-12-25');
    assert.equal(verdict.ok, false, JSON.stringify(patch));
    assert.match(verdict.errors[field], /[А-ЯЁӨҮа-яёөү]/);
  }

  assert.throws(() => buildGiftQuoteBody({ budget: '0', currency: 'MNT', date: '2027-01-15' }));
  assert.throws(() => buildGiftQuoteBody({ budget: '50000', currency: 'MNT', date: '2027-02-30' }));
  assert.throws(() => buildGiftQuoteParams({ email: 'bad', budget: '50000', currency: 'MNT', date: '2027-01-15' }));
});
