// node --test experiences/topik-expiry/topik-expiry.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import { answer, calendarDays, calendarFor, hasMongolia, inAppWindow, pickLang } from './core.mjs';
import { computeKeepLevel4, keep4Plan, keepDate, kstToday, readTopikCalendar } from './engine.mjs';
import { COPY, LANGS, dayLabel, dateParts, roundName, t } from './i18n.mjs';
import { fold, icsFile } from './ics.mjs';
import { build, SCREEN_FILES } from './build.mjs';

const HERE = import.meta.dirname;
const file = name => fs.readFileSync(path.join(HERE, name), 'utf8');
const RAW = JSON.parse(file('../play-common/topik-calendar.json'));
const CAL = readTopikCalendar(RAW);
const ask = (value, today, more = {}) => answer({ value, today, calendar: CAL, ...more });
const MN = { receiptStart: '2027-01-11', receiptEnd: '2027-01-22', exam: '2027-04-10', source: 'https://example.mn/topik', checked: '2026-12-10' };
const withMN = (round, value) => ({ ...RAW, pbt: RAW.pbt.map(r => (r.round === round ? { ...r, abroad: { MN: value } } : r)) });

test('발표일 경계: 빈 값, 덜 적은 날짜, 2010년 앞, 미래, 오늘, 2월 29일', () => {
  const today = '2026-12-15';
  assert.deepEqual(ask('', today), { kind: 'empty' });
  assert.deepEqual(ask('', today, { partial: true }), { kind: 'partial' });
  for (const early of ['2009-12-31', '0202-05-29']) assert.equal(ask(early, today).kind, 'partial', early);
  for (const broken of ['2025-02-30', '어제']) assert.equal(ask(broken, today).kind, 'date', broken);
  assert.equal(ask('2026-12-16', today).kind, 'future');
  assert.equal(ask('2010-01-01', today).kind, 'ended');
  assert.equal(ask(today, today).expires, '2028-12-14');
  assert.equal(ask('2024-02-29', '2025-01-01').expires, '2026-02-28');
  assert.equal(ask('2025-05-29', today).expires, '2027-05-28');
});

test('끝나는 날이 오늘이면 아직 쓸 수 있고 넣을 날이 없으며, 하루 뒤에는 끝남만 남는다', () => {
  const last = ask('2024-12-16', '2026-12-15');
  assert.deepEqual([last.kind, last.lastDay, last.round, last.days], ['ok', true, null, []]);
  assert.equal(last.notice, 'noneLeft');
  assert.equal(icsFile(last.days, 'ko'), null);
  const over = ask('2024-12-16', '2026-12-16');
  assert.deepEqual([over.kind, over.expires, over.round, over.notice, over.days], ['ended', '2026-12-15', null, null, []]);
  assert.equal(over.home, 'https://www.topik.go.kr/');
});

test('회차와 안내가 keep4Plan과 같다: 여섯 회차의 접수 마지막 날과 다음 날, 공고 전, 후보 없음', () => {
  for (const row of CAL.pbt) for (const today of [row.registerEnd, kstToday(Date.parse(row.registerEnd) + 86400000)]) {
    for (const announced of ['2025-03-10', '2025-05-29', '2025-08-20', '2025-12-24', '2026-02-10']) {
      const plan = keep4Plan({ announced, calendar: CAL, today }), a = ask(announced, today);
      if (announced > today) continue;
      assert.equal(a.round?.round ?? null, plan.recommended?.round ?? null, `${announced} ${today}`);
      assert.equal(a.notice, plan.notice, `${announced} ${today}`);
      if (a.round) assert.ok(today <= a.round.registerEnd && a.round.announce <= a.expires);
    }
  }
  // 손으로 센 답: 2025-08-20 발표 → 2027-08-19까지. 8월 12일에 발표되는 113회는 시험일이 두 달 전(6월 19일) 뒤라 112회를 권한다.
  assert.equal(ask('2025-08-20', '2026-12-15').round.round, 112);
  assert.equal(ask('2025-08-20', '2027-03-15').round.round, 112);
  assert.equal(ask('2025-08-20', '2027-03-16').round.round, 113);
  assert.deepEqual([ask('2025-08-20', '2027-04-27').round, ask('2025-08-20', '2027-04-27').notice], [null, 'noneLeft']);
  const later = ask('2026-08-20', '2026-12-15');
  assert.deepEqual([later.expires, later.round, later.notice], ['2028-08-19', null, 'notAnnounced']);
  assert.equal(ask('2026-02-10', '2026-12-15').notice, 'laterUnknown');
});

test('달력을 읽는 중이거나 읽지 못하면 회차를 말하지 않는다', () => {
  const missing = ask('2025-05-29', '2026-12-15', { calendar: null });
  assert.deepEqual([missing.kind, missing.expires, missing.round, missing.notice], ['ok', '2027-05-28', null, 'calendarMissing']);
  assert.deepEqual(missing.days.map(x => x.kind), ['expires']);
  const loading = ask('2025-05-29', '2026-12-15', { calendar: undefined });
  assert.deepEqual([loading.loading, loading.notice, loading.days], [true, null, []]);
  assert.equal(readTopikCalendar({ ...RAW, coveredUntil: '언젠가' }), null);
});

test('달력에는 오늘 뒤의 날만 들어간다: 접수 사흘 전, 첫날, 마지막 날, 6개월 전, 끝나는 날', () => {
  const kinds = today => ask('2025-08-20', today).days.map(x => `${x.kind} ${x.day}`);
  assert.deepEqual(kinds('2026-12-15'), ['check 2027-02-19', 'registerSoon 2027-03-06', 'registerStart 2027-03-09', 'registerEnd 2027-03-15', 'expires 2027-08-19']);
  assert.deepEqual(kinds('2027-03-06'), ['registerStart 2027-03-09', 'registerEnd 2027-03-15', 'expires 2027-08-19']);
  assert.deepEqual(kinds('2027-03-09'), ['registerEnd 2027-03-15', 'expires 2027-08-19']);
  assert.equal(ask('2025-08-20', '2027-03-15').round.round, 112);
  assert.deepEqual(kinds('2027-03-15'), ['expires 2027-08-19']);
  assert.deepEqual(calendarDays(null, '2026-12-15'), []);
});

test('달력 파일: 종일 일정, 세 언어 제목, 글자 이스케이프와 75바이트 줄 접기, 발표일은 파일에도 없다', () => {
  const stamp = new Date('2026-12-15T01:02:03.456Z'), { days } = ask('2025-08-20', '2026-12-15');
  for (const lang of LANGS) {
    const text = icsFile(days, lang, stamp), lines = text.split('\r\n');
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && text.endsWith('END:VCALENDAR\r\n'));
    for (const line of lines) assert.ok(Buffer.byteLength(line) <= 75, line);
    const flat = text.replaceAll('\r\n ', '');
    assert.equal(flat.match(/BEGIN:VEVENT/g).length, 5);
    assert.equal(flat.match(/BEGIN:VALARM/g).length, 5);
    assert.ok(flat.includes('DTSTAMP:20261215T010203Z\r\nDTSTART;VALUE=DATE:20270819\r\nDTEND;VALUE=DATE:20270820\r\n'));
    for (const x of days) assert.ok(flat.includes(`SUMMARY:${dayLabel(lang, x)}\r\n`), dayLabel(lang, x));
    assert.ok(flat.includes(t(lang, 'icsNote').replaceAll(',', '\\,')), lang);
    assert.ok(!/(?<!\\),/.test(flat), '쉼표는 모두 이스케이프');
    assert.ok(!flat.includes('20250820') && !flat.includes('2025-08-20'));
  }
  assert.equal(new Set(icsFile(days, 'ko', stamp).match(/UID:.*/g)).size, 5);
  assert.equal(fold('가'.repeat(60)).replaceAll('\r\n ', ''), '가'.repeat(60));
  for (const none of [[], null, undefined]) assert.equal(icsFile(none, 'ko'), null);
});

test('몽골 시험장: 칸이 없으면 고르기가 없고, 있으면 몽골 날짜로 바꾼 달력의 keep4Plan과 같다', () => {
  assert.equal(hasMongolia(CAL), false);
  assert.equal(ask('2025-06-10', '2026-12-15', { site: 'mn' }).site, 'kr');
  const cal = readTopikCalendar(withMN(111, MN));
  assert.equal(hasMongolia(cal), true);
  assert.deepEqual(cal.pbt.map(({ abroadMN, ...r }) => r), [...CAL.pbt]);
  const today = '2027-01-22', a = answer({ value: '2025-06-10', today, calendar: cal, site: 'mn' });
  const plan = keep4Plan({ announced: '2025-06-10', calendar: calendarFor(cal, 'mn', today), today });
  assert.equal(a.round.round, plan.recommended.round);
  assert.deepEqual([a.round.registerStart, a.round.registerEnd, a.round.exam, a.round.announce, a.round.source, a.round.checkedAt],
    [MN.receiptStart, MN.receiptEnd, MN.exam, '2027-05-31', MN.source, MN.checked]);
  assert.equal(answer({ value: '2025-06-10', today: '2027-01-23', calendar: cal, site: 'mn' }).round, null);
  assert.equal(answer({ value: '2025-06-10', today, calendar: cal, site: 'kr' }).round.registerStart, '2027-01-26');
  assert.deepEqual(answer({ value: '2025-06-10', today: '2027-01-12', calendar: cal, site: 'mn' }).days.map(x => x.day), ['2027-01-22', '2027-06-09']);
});

test('몽골 날짜를 모르는 회차가 남아 있으면 시험이 없다고 말하지 않는다', () => {
  const cal = readTopikCalendar(withMN(111, MN)), mn = (value, today) => answer({ value, today, calendar: cal, site: 'mn' });
  assert.equal(mn('2025-11-20', '2027-01-15').notice, 'notAnnounced'); // 하반기 몽골 공고 전
  assert.deepEqual([mn('2025-08-20', '2027-01-15').round.round, mn('2025-08-20', '2027-01-15').notice], [111, 'laterUnknown']);
  assert.equal(mn('2025-06-10', '2027-01-23').notice, 'noneLeft');      // 그 전의 회차는 모두 알고 접수만 끝났다
  assert.equal(mn('2025-06-10', '2027-01-10').notice, 'laterUnknown');  // 110회 시험 당일까지는 110회를 모르는 회차로 본다
  assert.equal(mn('2025-06-10', '2027-01-11').notice, null);            // 치르고 나면 세지 않는다
  for (const key of ['noneLeft', 'notAnnounced', 'laterUnknown']) for (const lang of LANGS) assert.ok(t(lang, key + 'Mn'), key + lang);
});

test('꼴이 틀린 abroad.MN은 그 칸만 버리고 국내 회차는 그대로 읽는다', () => {
  for (const bad of [null, 'x', [], {}, { ...MN, receiptStart: '2027-02-30' }, { ...MN, exam: undefined }, { ...MN, checked: '어제' }, { ...MN, source: 'http://x.mn' },
    { ...MN, receiptStart: '2027-01-23' }, { ...MN, exam: '2027-01-22' }, { ...MN, exam: '2027-06-01' }]) {
    assert.deepEqual(readTopikCalendar(withMN(111, bad)), CAL, JSON.stringify(bad));
  }
  for (const abroad of [null, 3, { JP: MN }]) assert.deepEqual(readTopikCalendar({ ...RAW, pbt: RAW.pbt.map(r => ({ ...r, abroad })) }), CAL);
});

test('오늘은 한국 날짜다: 한국 0시 앞뒤와 한 시간 늦은 몽골 기기에서도 접수 마지막 날이 같다', () => {
  // 한국 3월 16일 00:30 = 몽골 3월 15일 23:30
  assert.equal(kstToday(Date.parse('2027-03-15T23:59:59+09:00')), '2027-03-15');
  assert.equal(kstToday(Date.parse('2027-03-15T23:30:00+08:00')), '2027-03-16');
  assert.equal(ask('2025-08-20', kstToday(Date.parse('2027-03-15T22:59:00+08:00'))).round.round, 112);
  assert.equal(ask('2025-08-20', kstToday(Date.parse('2027-03-15T23:30:00+08:00'))).round.round, 113);
});

test('날짜는 주소와 요청 어디에도 실리지 않는다', () => {
  const app = file('app.mjs');
  assert.ok(app.includes('const levelUrl = lang => `/level/?lang=${lang}`;'));
  assert.deepEqual(app.match(/fetch\([^)]*\)/g), ["fetch('./topik-calendar.json', { cache: 'no-cache', signal: stop.signal })"]);
  assert.deepEqual(app.match(/levelUrl\([^)]*\)/g), ['levelUrl(lang)']);
  for (const name of ['app.mjs', 'core.mjs', 'ics.mjs', 'i18n.mjs']) {
    assert.doesNotMatch(file(name), /sendBeacon|XMLHttpRequest|WebSocket|localStorage|sessionStorage|document\.cookie|calendar\.google|webcal:/, name);
  }
  assert.equal(app.match(/replaceState\([^)]*\)/g).join(), "replaceState(null, '', `#${lang}`)");
  // SYNK 앱들이 함께 쓰는 상자에는 고르신 말만 넘긴다.
  assert.deepEqual(app.match(/SynkMe[^;\r\n]*|\bme\?\.[^)]*\)/g), ["SynkMe?.start('expiry')", 'me?.lang()', "me?.pick('lang', lang)"]);
  // 바깥으로 나가는 링크는 달력의 누리집, 몽골 공고, 정해진 누리집 주소뿐이다.
  assert.deepEqual(app.match(/outLink\([a-z][^,]*,/g), ['outLink(a.home,', 'outLink(a.round.source,', 'outLink(a.home,']);
});

test('언어: 주소 조각이 먼저고 기기 언어, 모르면 영어', () => {
  assert.equal(pickLang('#mn', ['ko-KR']), 'mn');
  assert.equal(pickLang('#EN', ['ko']), 'en');
  assert.equal(pickLang('', ['mn-MN', 'en']), 'mn');
  assert.equal(pickLang('#how', ['fr-FR', 'ko-KR']), 'ko');
  assert.equal(pickLang('', ['fr']), 'en');
  assert.equal(pickLang(undefined, undefined), 'en');
});

test('앱 안 창 판정', () => {
  for (const ua of ['Mozilla/5.0 Instagram 300.0', '[FBAN/FBIOS;FBAV/400]', 'Mozilla KAKAOTALK 10.1', 'Mozilla Safari Line/13.1.0']) assert.equal(inAppWindow(ua), true, ua);
  for (const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1', 'Mozilla Online/1.0', '', undefined]) assert.equal(inAppWindow(ua), false, String(ua));
});

test('세 언어 글이 모두 있고 내부 말, 가운뎃점, 줄표가 없으며 몽골어는 키릴로 쓴다', () => {
  for (const [key, row] of Object.entries(COPY)) for (const lang of LANGS) {
    assert.ok(row[lang]?.trim(), `${key}.${lang}`);
    assert.doesNotMatch(row[lang], /[·—–]|\.ics|ICS|구간|핵심 행동|달력 파일|합격/, `${key}.${lang}`);
    if (lang === 'mn') assert.doesNotMatch(row.mn.replaceAll(/TOPIK|SYNK LEVEL|SYNK|IBT/g, ''), /[A-Za-z가-힣]/, key);
    if (lang !== 'ko') assert.doesNotMatch(row[lang], /[가-힣]/, `${key}.${lang}`);
  }
  assert.deepEqual([1, 2, 3, 11, 111, 112, 113, 121, 122, 123, 130].map(n => roundName('en', n).split(' ')[0]),
    ['1st', '2nd', '3rd', '11th', '111th', '112th', '113th', '121st', '122nd', '123rd', '130th']);
  for (const lang of LANGS) for (const day of ['2027-05-28', '2028-12-01']) assert.equal(dateParts(lang, day).map(x => x.text).join(' '), keepDate(day, lang));
});

test('첫 화면의 한국어 정적 글은 i18n과 같다', () => {
  const nodes = [];
  (function walk(n) { nodes.push(n); (n.childNodes || []).forEach(walk); })(parse(file('index.html')));
  const attr = (n, k) => n.attrs?.find(a => a.name === k)?.value;
  const text = n => (n.nodeName === '#text' ? n.value : (n.childNodes || []).map(text).join(''));
  const marked = nodes.filter(n => attr(n, 'data-t'));
  assert.ok(marked.length > 15);
  for (const n of marked) assert.equal(text(n), COPY[attr(n, 'data-t')].ko);
  assert.equal(text(nodes.find(n => n.tagName === 'title')), COPY.title.ko);
  assert.equal(text(nodes.find(n => attr(n, 'id') === 'answer')).trim().replace(/\s+/g, ' '), `${COPY.idle1.ko} ${COPY.idle2.ko} ${COPY.idleNote.ko}`);
});

test('묶은 판의 셈이 원본과 같고 화면 파일은 바이트 그대로다', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-expiry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = build(path.join(dir, 'dist'));
  for (const name of SCREEN_FILES) assert.ok(fs.readFileSync(path.join(out, name)).equals(fs.readFileSync(path.join(HERE, name))), name);
  assert.ok(fs.readFileSync(path.join(out, 'topik-calendar.json')).equals(fs.readFileSync(path.join(HERE, '../play-common/topik-calendar.json'))));
  assert.doesNotMatch(fs.readFileSync(path.join(out, 'engine.mjs'), 'utf8'), /^import /m);
  fs.writeFileSync(path.join(out, 'package.json'), '{"type":"module"}');
  const packed = await import(pathToFileURL(path.join(out, 'engine.mjs')));
  const cal = packed.readTopikCalendar(JSON.parse(fs.readFileSync(path.join(out, 'topik-calendar.json'), 'utf8')));
  assert.deepEqual(cal, CAL);
  for (const announced of ['2024-02-29', '2025-05-29', '2025-08-20', '2026-08-20', '2010-01-01']) for (const today of ['2026-12-15', '2027-03-15', '2027-03-16']) {
    assert.deepEqual(packed.computeKeepLevel4(announced, today), computeKeepLevel4(announced, today));
    assert.deepEqual(packed.keep4Plan({ announced, today, calendar: cal }), keep4Plan({ announced, today, calendar: CAL }));
  }
});
