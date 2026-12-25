// node --test experiences/synk-level/content.test.mjs
// 화면의 글(세 언어), 열두 주, 소리 내기, 사진의 자리, 문항표, 공개 묶음을 본다. 점수와 계획의 셈은 synk-level.test.mjs가, 과정의 셈은 course.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import calendarRaw from '../play-common/topik-calendar.json' with { type: 'json' };
import STUDY from './content/study-copy.json' with { type: 'json' };
import weeksRaw from './content/weeks.json' with { type: 'json' };
import { readTopikCalendar } from '../play-common/topik-calendar.mjs';
import { addCopy, around, chooseLang, COPY, dayLong, dayOf, glue, LANGS, nth, t, untie } from './copy.mjs';
import { fakeUnit } from './fixture.mjs';
import { readSet } from './lib/check.mjs';
import { choicesOf } from './lib/plan.mjs';
import { createPlayer } from './lib/player.mjs';
import { across, cover, frame, LOOK, RIM, ROOMS, SHOT } from './lib/stage.mjs';
import { courseOf, readWeeks } from './lib/weeks.mjs';
import { build } from './tools/build-synk-level.mjs';
import { makeCheck, OUT, textOf } from './tools/make-check.mjs';
import { serve } from './tools/serve.mjs';

const HERE = import.meta.dirname;
const read = (name) => fs.readFileSync(path.join(HERE, name), 'utf8').replace(/\r\n/g, '\n');
const IDS = Object.keys(COPY.ko);

test('세 언어의 글이 같은 이름과 같은 빈칸을 가진다', () => {
  const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k !== 's').sort().join();
  for (const table of [COPY, STUDY]) for (const lang of LANGS) {
    const ids = Object.keys(table.ko);
    assert.ok(Object.keys(table[lang]).join() === ids.join(), `${lang}의 글 이름이나 차례가 다르다`);
    for (const id of ids) {
      const line = table[lang][id];
      assert.equal(holes(line), holes(table.ko[id]), `${lang} ${id}`);
      if (line.includes('{s}')) assert.match(line, /\{(n|left)\}/, `${lang} ${id}: 여럿 표시를 셈할 수가 없다`);
      assert.ok(line.trim() === line && line.length > 0, `${lang} ${id}`);
      // 화면 글에는 가운뎃점, 줄표, 느낌표, 물결, 말줄임표를 쓰지 않는다
      assert.doesNotMatch(line, /[·—–!~…]/, `${lang} ${id}`);
    }
  }
});
test('화면이 부르는 글은 모두 있고, 있는 글은 모두 부른다', () => {
  const door = read('app.mjs'), study = read('study.mjs'), names = (code) => code.match(/'[a-z][a-z0-9_]*'/g).map((s) => s.slice(1, -1));
  const called = new Set([...names(door), ...names(study)]);
  // 이름을 이어 붙여 부르는 글: `ask_score` + `_s`와 `_n`, `p_` + 영역, `exam` + 종류, `seat_` + 자리
  for (const id of ['ask_score', 'ask_check', 'ask_zero']) for (const tail of ['_s', '_n']) called.add(id + tail);
  for (const id of ['p_listening', 'p_writing', 'p_reading', 'exam1', 'exam2', 'seat_0', 'seat_1', 'seat_2', 'seat_3', 'seat_4', 'seat_5', 'seat_3_soon', 'seat_4_soon']) called.add(id);
  // 공부 화면: `name_` + 과제, `text_` + 글이나 소리, `hear_` + 들은 횟수, `fix_model` + 차례
  for (const id of ['talk_models', 'talk_more', 'name_gap', 'name_note', 'name_chart', 'name_essay', 'name_speak', 'text_read', 'text_listen', 'hear_0', 'hear_1', 'hear_2', 'fix_model1', 'fix_model2']) called.add(id);
  assert.deepEqual([...IDS, ...Object.keys(STUDY.ko)].filter((id) => !called.has(id)), [], '안 쓰는 글이 남았다');
  assert.deepEqual(Object.keys(STUDY.ko).filter((id) => id in COPY.ko), [], '두 표에 같은 이름이 있다');
  // 문은 공부 화면의 글을 아직 받지 않은 때에도 선다. 제 글만 불러야 한다
  const asks = (code) => [...code.matchAll(/\bT\('([a-z0-9_]+)'/g)].map((m) => m[1]);
  for (const id of asks(door)) assert.ok(id in COPY.ko, `문에 없는 글을 부른다: ${id}`);
  for (const id of asks(study)) assert.ok(id in COPY.ko || id in STUDY.ko, `없는 글을 부른다: ${id}`);
  assert.throws(() => t('ko', 'nothing'), /없는 글/);
  assert.throws(() => t('ko', 'today_rest_p'), /없는 글/, '공부 화면의 글은 아직 없다');
  addCopy(STUDY);
  assert.equal(t('ko', 'today_rest_p').replace(/\u00a0/g, ' '), STUDY.ko.today_rest_p);
});
test('쪽 이름과 소개가 글 표와 같다', () => {
  const html = read('index.html');
  assert.ok(html.includes(`<title>${COPY.ko.title} | SYNK LEVEL</title>`));
  assert.ok(html.includes(`<meta name="description" content="${COPY.ko.desc}">`));
  assert.ok(html.includes(`<meta property="og:title" content="${COPY.ko.title}">`));
});
test('붙어 있어야 읽히는 말은 줄 끝에서 갈라지지 않는다', () => {
  const see = (text) => glue('ko', text).replaceAll('\u00a0', '_').replaceAll('\u2060', '');
  assert.equal(see('다음 두 주 동안 받는 곳에서'), '다음_두_주 동안 받는_곳에서');
  assert.equal(see('이번 학기에 할 수 있는 것이 스무 개 있다'), '이번_학기에 할_수_있는_것이 스무_개 있다');
  assert.equal(see('지난 봄 학기와 가을 학기를 견준다'), '지난_봄_학기와 가을_학기를 견준다');
  assert.equal(see('때때로 데이트를 한다'), '때때로 데이트를 한다');
  assert.equal(see('값이 비싸서 사지 않는 손님은 석 달 뒤에도 줄지 않았다'), '값이 비싸서 사지_않는 손님은 석_달_뒤에도 줄지_않았다');
  assert.equal(see('떨어진 곳에서만 물어서 다음에는 기숙사 앞에서도 묻고 앞으로도 묻는다'), '떨어진_곳에서만 물어서 다음에는 기숙사_앞에서도 묻고 앞으로도 묻는다');
  assert.equal(see('작년 수, 올해 수를 견주고 올해 수업도 둘째 주부터 센다'), '작년_수, 올해_수를 견주고 올해 수업도 둘째_주부터 센다');
  assert.equal(glue('ko', '‘습관이 되어서’로 36%였고, 2위는 31%.'), '‘습관이 되어서\u2060’\u2060로 36%\u2060였고, 2위는 31%.', '닫는 따옴표와 % 뒤의 조사는 앞말을 따라간다');
  assert.equal(glue('ko', '아침에 샌드위치(50%), 저녁에 음료(54%)'), '아침에 샌드위치\u2060(50%), 저녁에 음료\u2060(54%)');
  assert.equal(untie(glue('ko', '‘늦어서’로 28%였고, 이 학생들에게도 두 번 물었다')), '‘늦어서’로 28%였고, 이 학생들에게도 두 번 물었다');
  assert.equal(see('샌드위치가 일 위이고 음료는 삼십 퍼센트라고 썼다. 빈칸 둘에 알맞은 말을 알려 주시면 좋겠다.'), '샌드위치가 일_위이고 음료는 삼십_퍼센트라고 썼다. 빈칸_둘에 알맞은 말을 알려_주시면 좋겠다.');
  assert.equal(glue('en', 'choose "Open in browser" or "Open in Safari."'), 'choose “Open in browser” or “Open in Safari.”');
  assert.equal(glue('en', "It's 'because of' in the students' notes ('as a result')."), 'It’s ‘because of’ in the students’ notes (‘as a result’).', '뜻을 싸는 따옴표와 줄임표, 소유를 나타내는 표를 가린다');
  assert.equal(glue('en', 'See how long to study in SYNK LEVEL.'), 'See how\u00a0long to study in SYNK\u00a0LEVEL.');
  assert.equal(see('SYNK HANGUL 365는 준비 중이에요'), 'SYNK_HANGUL_365는 준비_중이에요', '앱 이름은 갈라지지 않는다');
  const mn = (text) => glue('mn', text).replaceAll('\u00a0', '_');
  assert.equal(mn('өдөрт хэр удаан хичээллэхийг, Таны солонгос хэл'), 'өдөрт хэр_удаан хичээллэхийг, Таны солонгос_хэл');
  assert.equal(mn('дуусгасан хичээл л сэргэнэ. Өнгөрсөн ч ил.'), 'дуусгасан хичээл_л сэргэнэ. Өнгөрсөн_ч ил.', '「만」과 「도」에 해당하는 한 글자가 줄 첫머리에 홀로 서지 않는다');
  assert.equal(mn('Юу хэлэлцэх вэ? Тал нь байна шүү дээ. Чи уур уу'), 'Юу хэлэлцэх_вэ? Тал нь байна_шүү_дээ. Чи уур_уу');
  assert.equal(mn('Захиалсан тоо нь юу? Харин юу дутуу байна?'), 'Захиалсан тоо нь_юу? Харин юу дутуу байна?', '물음의 끝에 선 「무엇」이 홀로 다음 줄로 가지 않는다');
});
test('숫자와 날짜가 말마다 제 어순과 꼴로 나온다', () => {
  assert.deepEqual([dayOf('2027-04-11', 'ko'), dayOf('2027-04-11', 'en'), dayOf('2027-04-11', 'mn')], ['4월\u00a011일', 'April\u00a011', '4\u2011р\u00a0сарын\u00a011']);
  assert.deepEqual([dayLong('2027-04-11', 'ko'), dayLong('2027-04-11', 'en'), dayLong('2027-04-11', 'mn'), dayLong('2027-04-11', 'mn', true)], ['4월\u00a011일 일요일', 'Sunday, April\u00a011', '4\u2011р\u00a0сарын\u00a011, Ням гараг', '4\u2011р\u00a0сарын\u00a011, Ням']);
  assert.deepEqual(around('ko', 'lv', 'n', 3), { before: '', value: 3, after: '급' });
  assert.deepEqual(around('en', 'lv', 'n', 3), { before: 'Level', value: 3, after: '' });
  assert.deepEqual(around('mn', 'plan_big', 'min', 60), { before: 'Өдөрт', value: 60, after: 'минут' });
  assert.match(around('en', 'r2_left', 'left', 1).after, /^more point to/);
  assert.match(around('en', 'r2_left', 'left', 18).after, /^more points to/);
  assert.deepEqual([1, 2].map((left) => t('en', 'r2_left', { left }).split(' to ')[0]), ['1 more point', '2 more points']);
  assert.deepEqual([110, 111, 112, 113, 120, 121, 122, 123, 124].map((n) => nth('en', n)), ['110th', '111th', '112th', '113th', '120th', '121st', '122nd', '123rd', '124th']);
  assert.equal(t('en', 'round', { n: nth('en', 111), year: 2027 }), 'The 111th TOPIK, 2027');
  assert.equal(nth('mn', 111), '111');
  // 큰 숫자로 나누는 글은 숫자 자리가 꼭 하나다
  for (const lang of LANGS) for (const [id, key] of [['lv', 'n'], ['r2_left', 'left'], ['plan_big', 'min'], ['r1_total', 'total']]) assert.equal(COPY[lang][id].split(`{${key}}`).length, 2, `${lang} ${id}`);
});
test('처음 보일 말은 주소, 이 기기에 고른 것, 기기 언어 차례로 정한다', () => {
  assert.equal(chooseLang({ search: '?lang=mn', saved: 'en', nav: 'ko-KR' }), 'mn');
  assert.equal(chooseLang({ search: '?lang=jp', saved: 'en', nav: 'ko-KR' }), 'en');
  assert.equal(chooseLang({ saved: 'zz', nav: 'mn-MN' }), 'mn');
  assert.equal(chooseLang({ nav: 'vi-VN' }), 'en', '셋 가운데 없는 말이면 영어');
  assert.equal(chooseLang(), 'en');
});

test('정말로 연 주만 열렸다고 하고, 여는 날이 지나면 날짜를 말하지 않는다', () => {
  assert.deepEqual(courseOf(readWeeks(weeksRaw), '2026-12-24'), { open: 2, soon: 0, opens: null, from: '2026-12-24' }, '첫 두 주가 열렸고 3주부터는 정하지 않았다');
  const dated = (weeks, unit, opens) => readWeeks({ ...weeksRaw, weeks: weeksRaw.weeks.map((w) => (weeks.includes(w.week) ? { week: w.week, unit, state: 'dated', opens } : w)) });
  const before = dated([1, 2], 'u13', '2027-01-18'), next = dated([3, 4], 'u15', '2027-02-15');
  assert.deepEqual(courseOf(before, '2026-12-22'), { open: 0, soon: 2, opens: '2027-01-18', from: '2027-01-18' });
  assert.deepEqual(courseOf(before, '2027-01-18'), { open: 0, soon: 2, opens: '2027-01-18', from: '2027-01-18' }, '여는 날 당일');
  assert.deepEqual(courseOf(before, '2027-01-19'), { open: 0, soon: 0, opens: null, from: '2027-01-19' }, '날이 지났는데 아직 안 열었다');
  assert.deepEqual(courseOf(next, '2027-01-20'), { open: 2, soon: 2, opens: '2027-02-15', from: '2027-01-20' }, '다음 두 주의 날이 정해져도 계획은 오늘부터 센다');
  const broken = (change) => ({ ...weeksRaw, weeks: weeksRaw.weeks.map((w, i) => (i === 0 ? { week: 1, unit: 'u13', state: 'dated', opens: '2027-01-18', ...change } : w)) });
  for (const change of [{ week: 2 }, { state: 'soon' }, { opens: '2027-02-30' }, { opens: undefined }, { unit: 'x' }]) assert.throws(() => readWeeks(broken(change)), /weeks\.json/, JSON.stringify(change));
  assert.throws(() => readWeeks({ ...weeksRaw, weeks: weeksRaw.weeks.slice(1) }), /열두 주/);
});
test('시험 달력에서 고를 시험 셋이 나오고 모든 회차에 접수 날이 있다', (ctx) => {
  const calendar = readTopikCalendar(calendarRaw), on = (now, korea = now) => { const { list, pick } = choicesOf({ now, korea, opens: courseOf(readWeeks(weeksRaw), now).from, rounds: calendar.pbt }); return { list, says: [pick, list.map((r) => [r.round, r.exam, r.fits ? r.minutes : null])] }; };
  assert.deepEqual(on('2026-12-24').says, [111, [[110, '2027-01-10', null], [111, '2027-04-11', 60], [112, '2027-05-16', 45]]], '여는 날. 1월 시험은 너무 가까워 고를 수 없다');
  const { list, says } = on('2027-01-18');
  assert.deepEqual(says, [111, [[111, '2027-04-11', 60], [112, '2027-05-16', 45], [113, '2027-07-04', 30]]]);
  for (const r of list) assert.ok(r.registerStart < r.registerEnd && r.registerEnd < r.exam, `${r.round}회`);
  // 접수 마지막 날까지는 그 시험을 권하고, 다음 날부터는 접수할 수 있는 다음 시험을 권한다. 이미 접수한 사람은 그대로 고를 수 있다
  assert.deepEqual(on('2027-02-01').says[0], 111);
  assert.deepEqual(on('2027-02-02').says, [112, [[111, '2027-04-11', 75], [112, '2027-05-16', 60], [113, '2027-07-04', 45]]]);
  for (let t = Date.UTC(2026, 11, 24); t < Date.UTC(2027, 8, 7); t += 86400000) {
    const now = new Date(t).toISOString().slice(0, 10), { list: three, says: [pick] } = on(now), r = three.find((x) => x.round === pick);
    assert.ok(r?.fits && r.registerEnd >= now, `${now}에 ${pick}회`);
  }
  // 접수는 한국 날짜로 끝난다. 시드니의 2월 2일은 한국이 아직 1일일 수 있고, 울란바토르의 2월 1일은 한국이 이미 2일일 수 있다
  assert.deepEqual([on('2027-02-02', '2027-02-01').says[0], on('2027-02-01', '2027-02-02').says[0]], [111, 112]);
  // 화면은 한국 날짜를 따로 주지 않는다. 그러면 지금 시각으로 센다
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-02-01T23:30:00+09:00') });
  const alone = () => choicesOf({ now: '2027-02-01', opens: '2026-12-24', rounds: calendar.pbt }).pick;
  assert.equal(alone(), 111);
  ctx.mock.timers.setTime(Date.parse('2027-02-02T00:30:00+09:00'));
  assert.equal(alone(), 112);
});

/** 소리 요소 흉내 */
function speaker() {
  const made = [];
  return { made, make() { const el = { src: '', duration: 2, currentTime: 0, plays: 0, pauses: 0, fail: null, play() { this.plays += 1; return this.fail ? Promise.reject(this.fail) : Promise.resolve(); }, pause() { this.pauses += 1; } }; made.push(el); return el; } };
}
const clock = () => { let id = 0; const waiting = new Map(); return { waiting, setTimeout(fn) { id += 1; waiting.set(id, fn); return id; }, clearTimeout(n) { waiting.delete(n); } }; };
test('소리는 요소 하나로 내고 끝까지 났는지, 못 냈는지, 자리를 내줬는지 가린다', async () => {
  const s = speaker(), c = clock(), p = createPlayer({ make: s.make, timer: c }), seen = [];
  const first = p.play('a.mp3', (n) => seen.push(n));
  const el = s.made[0];
  el.currentTime = 1; el.ontimeupdate();
  assert.equal(c.waiting.size, 1, '소리가 앞으로 갈 때마다 기다리기를 처음부터 다시 센다');
  el.onended();
  assert.deepEqual([await first, seen, p.busy, c.waiting.size], ['ended', [0.5, 1], false, 0]);

  const cut = p.play('b.mp3'), late = el.onended, after = p.play('c.mp3');
  assert.equal(await cut, 'stopped');
  late(); // 앞 소리의 뒤늦은 소식은 지금 소리를 끝내지 않는다
  assert.equal(p.busy, true);
  el.onerror();
  assert.equal(await after, 'failed');

  const slow = p.play('d.mp3');
  [...c.waiting.values()][0]();
  assert.equal(await slow, 'failed', '열두 초를 기다려도 안 나면 못 받은 것으로 본다');

  el.fail = Object.assign(new Error('막힘'), { name: 'NotAllowedError' });
  assert.equal(await p.play('e.mp3'), 'failed');
  el.fail = Object.assign(new Error('끊김'), { name: 'AbortError' });
  const hush = p.play('f.mp3');
  p.stop();
  assert.equal(await hush, 'stopped', '내가 멈춘 것은 못 받은 것이 아니다');
  assert.equal(s.made.length, 1);
});

test('나던 소리가 한자리에 멈춰 있으면 못 받은 것으로 보고, 휴대폰이 멈춘 소리는 자리를 내준 것으로 본다', async () => {
  const got = [], el = { dataset: {}, readyState: 4, error: null, duration: 20, currentTime: 0, paused: false, ended: false, set src(url) { got.push(url); }, async play() { this.paused = false; }, pause() { this.paused = true; } };
  const c = clock(), p = createPlayer({ make: () => el, timer: c }), first = p.play('a.mp3');
  el.currentTime = 3; el.ontimeupdate();
  const [at] = c.waiting.keys(); el.ontimeupdate();
  assert.deepEqual([...c.waiting.keys()], [at], '같은 자리라는 소식으로는 더 기다리지 않는다');
  c.waiting.get(at)();
  assert.equal(await first, 'failed');
  const second = p.play('a.mp3');
  assert.equal(got.length, 2, '멈춘 소리를 다시 누르면 새로 받는다');
  el.onpause(); assert.equal(p.busy, true, '앞 소리를 멈춘 소식이 늦게 와도 새 소리는 그대로 난다');
  el.paused = true; el.onpause(); assert.equal(await second, 'stopped');
  el.paused = false; el.onplay(); assert.equal(el.paused, true, '화면이 모르는 재생은 멈춘다');
  const third = p.play('a.mp3'); el.paused = el.ended = true; el.onpause();
  assert.equal(p.busy, true, '끝까지 난 소리도 멈췄다는 소식을 먼저 보낸다'); el.onended();
  assert.deepEqual([await third, got.length], ['ended', 2]);
});

test('소리를 내다가 끊겼으면 같은 소리를 다시 눌렀을 때 처음부터 다시 받는다', async () => {
  const got = [], el = { dataset: {}, readyState: 0, error: null, duration: 2, currentTime: 0, set src(url) { got.push(url); this.error = null; }, play: async () => {}, pause() {} };
  const p = createPlayer({ make: () => el, timer: clock() }), first = p.play('a.mp3');
  el.readyState = 4; el.onended(); await first;
  const second = p.play('a.mp3'); el.error = { code: 2 }; el.onerror();
  assert.deepEqual([await second, got.length], ['failed', 1], '받아 둔 소리는 다시 받지 않는다');
  const third = p.play('a.mp3'); el.onended();
  assert.deepEqual([await third, got.length], ['ended', 2], '오류가 남은 채로 틀지 않는다');
});

test('글은 언제나 하늘 안에 서고 사진은 빈 곳 없이 덮는다', () => {
  for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [768, 1024], [844, 390]]) for (const seen of [118, 172, 204, 380, Math.round(h * 0.7)]) for (const need of [0, 150, 230, 300]) {
    if (seen > h) continue;
    const f = frame({ w, h, seen, need, phone: true }), name = JSON.stringify({ w, h, seen, need });
    assert.ok(f.sky >= need - 0.01, `지붕선이 글을 자른다 ${name}`);
    assert.ok(f.x <= 0 && f.x + f.long >= w - 0.01, `옆이 빈다 ${name}`);
    assert.ok(f.y <= 0 && f.y + f.high >= seen - 0.01, `위아래가 빈다 ${name}`);
    assert.ok(Math.abs(f.long / f.high - SHOT.ratio) < 1e-6, '사진이 찌그러지지 않는다');
    const right = (w - f.x) / f.long;
    assert.ok(right <= 0.6101 || right >= 0.7399, `오른쪽 나무의 가지 끝만 걸친다 ${name} ${right}`);
    for (const [room, look] of Object.entries(LOOK)) { const x = across({ w, long: f.long }, look); assert.ok(x <= 0.01 && x + f.long >= w - 0.01, `장소 사진의 옆이 빈다 ${room} ${name}`); }
  }
  // 휴대폰의 공부 화면: 방마다 물건이 시작하는 곳이 바로 글 아래에 오고, 사진은 보이는 높이를 다 덮는다
  assert.deepEqual(Object.keys(RIM).filter((room) => !ROOMS.includes(room)), []);
  for (const [w, h, still] of [[320, 568, 0.62], [360, 640, 0.62], [390, 844, 0.66], [430, 932, 0.66], [768, 1024, 0.66]]) for (const more of [0, 40, 90]) for (const room of ROOMS) {
    const seen = h * still, need = seen * 0.42 + more, f = frame({ w, h, seen, need, phone: true, lift: true, rim: RIM[room] }), name = JSON.stringify({ w, h, more, room });
    assert.ok(Math.abs(f.sky - need) < 0.01 && Math.abs(f.y + f.high * (RIM[room] ?? SHOT.sky) - need) < 0.01, `물건이 글 아래에 오지 않는다 ${name}`);
    assert.ok(f.y <= 0.01 && f.y + f.high >= seen - 0.01, `위아래가 빈다 ${name}`);
    const x = across({ w, long: f.long }, LOOK[room]); assert.ok(x <= 0.01 && x + f.long >= w - 0.01, `옆이 빈다 ${name}`);
  }
  for (const [w, h] of [[900, 600], [1280, 680], [1440, 900], [1920, 1080], [2560, 1080]]) {
    const need = h * 0.4, f = frame({ w, h, need }), low = (h - f.y) / f.high;
    assert.ok(f.x <= 0 && f.y <= 0 && f.x + f.long >= w - 0.01 && f.y + f.high >= h - 0.01, `${w}x${h}`);
    assert.ok(f.sky >= need - 0.01 && f.sky < h * 0.6, `지붕선이 글 아래, 가운데쯤에 온다 ${w}x${h}`);
    assert.ok(low >= 0.8849 || Math.abs(f.sky - need) < 0.01, `두 친구가 아래에서 잘린다 ${w}x${h} ${low}`);
    // 판의 윗변이 나무 꼭대기에 걸치면 덮고, 나무가 제대로 보이거나 다 가려졌으면 그대로 둔다
    const tip = f.y + f.high * 0.405;
    for (const top of [tip - 3, tip, tip + 12, tip + 59]) assert.ok(top - cover(f, top) <= tip - 9.9, `${w}x${h} ${top - tip}`);
    for (const top of [tip - 40, tip - 5, tip + 61, tip + 200]) assert.equal(cover(f, top), 0, `${w}x${h} ${top - tip}`);
  }
});

test('문항표가 문항 은행에서 다시 뽑은 것과 같다', () => {
  const made = makeCheck();
  assert.ok(read('content/check.json') === textOf(made), '은행이 바뀌었다. node experiences/synk-level/tools/make-check.mjs 로 다시 뽑고 눈으로 본다');
  assert.equal(path.resolve(OUT), path.join(HERE, 'content', 'check.json'));
  const set = readSet(made);
  assert.equal(set.items.size, 24);
  for (const item of made.items) {
    assert.deepEqual(Object.keys(item).filter((k) => !['id', 'question', 'passage', 'choices', 'answer', 'audio'].includes(k)), [], '대본과 해설은 싣지 않는다');
    if (!item.audio) assert.ok(item.passage || /\(\s*\)|___|ㄱ/.test(item.question), `읽을 글이 없다 ${item.id}`);
  }
});

/** 지은 묶음의 코드. first는 문이 처음 받는 것(app.js와 함께 받는 조각), study는 공부할 때 받는 것 */
function scriptsOf(out) {
  const all = fs.readdirSync(out).filter((name) => name.endsWith('.js')), text = (name) => fs.readFileSync(path.join(out, name), 'utf8');
  return { study: all.find((name) => name.startsWith('study-')) ?? null, shared: all.filter((name) => name.startsWith('chunk-')), first: all.filter((name) => !name.startsWith('study-')).map(text).join('\n') };
}
test('공개 묶음에는 부르는 파일이 모두 들어 있고 안쪽 말과 이 PC 주소가 없다', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-level-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = build(path.join(dir, 'dist'));
  const text = (name) => fs.readFileSync(path.join(out, name), 'utf8');
  const { first: js, study } = scriptsOf(out), later = text(study), html = text('index.html'), css = text('app.css'), check = JSON.parse(text('check.json'));
  const asked = [...`${html}\n${css}\n${js}\n${later}`.matchAll(/\.\/((?:img|fonts|audio|units)\/[\w.-]+|(?:app|chunk-\w+|study-\w+)\.(?:css|js)|check\.json)(\?v=[0-9a-f]{12})?/g)];
  for (const [whole, file] of asked) assert.ok(fs.existsSync(path.join(out, file)), `없는 파일을 부른다: ${whole}`);
  // 사진 이름은 화면 코드가 이어 붙인다. 다섯 계절의 사진이 두 크기씩 있어야 한다
  for (const season of ['winter', 'april', 'may', 'july', 'october']) for (const size of [1200, 2048]) {
    const name = `${season}-${size}.webp`;
    assert.ok(fs.existsSync(path.join(out, 'img', name)) && js.includes(`"${name}"`), name);
  }
  for (const item of check.items) if (item.audio) assert.ok(fs.existsSync(path.join(out, item.audio.split('?')[0])), item.id);
  assert.match(html, /app\.js\?v=[0-9a-f]{12}/);
  assert.match(html, /content="https:\/\/synk\.im\/level\/img\/share\.jpg\?v=[0-9a-f]{12}"/);
  assert.ok(fs.statSync(path.join(out, 'img/share.jpg')).size < 300_000, '큰 그림은 메신저가 미리 보기로 안 받는다');
  assert.match(html, /app\.css\?v=[0-9a-f]{12}/);
  for (const [name, body] of [['index.html', html], ['app.js', js], [study, later]]) assert.doesNotMatch(body, /127\.0\.0\.1|localhost|C:\\|__SHOTS__|__CHECK__|__HELLO__|sourceMappingURL/, name);
  assert.ok(js.length < 90_000, `문이 처음 받는 코드가 크다: ${js.length}`);
  // 열린 주의 단원은 글과 소리와 장소 사진까지 모두 있고, 열지 않은 단원은 없다
  const open = readWeeks(weeksRaw).filter((w) => w.state === 'open').map((w) => `${w.unit}.json`);
  assert.deepEqual(fs.readdirSync(path.join(out, 'units')).sort(), open);
  for (const name of open) {
    const body = text(`units/${name}`), sounds = [...body.matchAll(/"\.\/(audio\/[\w/.-]+\.mp3)\?v=[0-9a-f]{12}"/g)].map(([, file]) => file);
    assert.ok(sounds.length >= 40, `${name} 소리 ${sounds.length}`);
    assert.equal(sounds.length, body.split('.mp3').length - 1, `${name}: 지문이 없는 소리 주소가 있다`);
    for (const file of sounds) assert.ok(fs.existsSync(path.join(out, file)), `${name} ${file}`);
    for (const [, place] of body.matchAll(/"place":"([a-z]+)"/g)) for (const size of [1200, 2048]) assert.ok(fs.existsSync(path.join(out, 'img', `room-${place}-${size}.webp`)), `${name} ${place}`);
    assert.doesNotMatch(body, /127\.0\.0\.1|localhost|[A-Z]:\\/, name);
  }
  // 휴대폰이 처음 받는 사진은 겨울 한 장이다
  const first = fs.statSync(path.join(out, 'img/winter-1200.webp')).size;
  assert.ok(first < 230_000, `첫 사진이 크다: ${first}`);

  const { server, url } = await serve({ dist: out });
  ctx.after(() => server.close());
  assert.equal((await fetch(url)).status, 200);
  const part = await fetch(`${url}audio/hello.mp3`, { headers: { range: 'bytes=0-1' } });
  assert.deepEqual([part.status, (await part.arrayBuffer()).byteLength], [206, 2], '사파리는 소리를 조각으로 받는다');
  assert.equal((await fetch(`${url}..%2f..%2f..%2fpackage.json`)).status, 404, '폴더 밖은 내주지 않는다');
});
test('열린 단원이 없으면 공부 화면의 코드와 글도 싣지 않는다', (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-level-shut-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = build(path.join(dir, 'dist'), { fake: [] }), { study, shared, first } = scriptsOf(out);
  assert.deepEqual([study, shared], [null, []]);
  assert.ok(!first.includes(STUDY.ko.today_rest_p) && !fs.existsSync(path.join(out, 'units')));
});
test('단원을 열면 공부 화면은 따로 떼어 싣고, 문이 처음 받는 양은 그대로다', (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-level-open-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = build(path.join(dir, 'dist'), { fake: [fakeUnit('u13')] });
  const text = (name) => fs.readFileSync(path.join(out, name), 'utf8'), { study, shared, first } = scriptsOf(out);
  assert.ok(study && text('app.js').includes(`import("./${study}")`), '오늘 화면에 처음 설 때 받는다');
  for (const name of shared) assert.ok(text('index.html').includes(`<link rel="modulepreload" href="./${name}">`), name);
  assert.ok(first.length < 90_000, `문이 처음 받는 코드가 크다: ${first.length}`);
  assert.ok(text(study).length < 52_000, `공부 화면이 크다: ${text(study).length}`);
  assert.ok(!first.includes(STUDY.ko.today_rest_p) && text(study).includes(STUDY.ko.today_rest_p));
  const [, file] = /"\.\/(units\/u13\.json)\?v=[0-9a-f]{12}"/.exec(first);
  assert.equal(JSON.parse(text(file)).unit, 'u13');
});
