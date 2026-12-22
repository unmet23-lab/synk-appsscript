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
import { addCopy, around, chooseLang, COPY, dayLong, dayOf, LANGS, nth, t } from './copy.mjs';
import { fakeUnit } from './fixture.mjs';
import { readSet } from './lib/check.mjs';
import { choicesOf } from './lib/plan.mjs';
import { createPlayer } from './lib/player.mjs';
import { across, cover, frame, LOOK, SHOT } from './lib/stage.mjs';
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
  for (const id of ['name_gap', 'name_note', 'name_chart', 'name_essay', 'name_speak', 'text_read', 'text_listen', 'hear_0', 'hear_1', 'hear_2', 'fix_model1', 'fix_model2']) called.add(id);
  assert.deepEqual([...IDS, ...Object.keys(STUDY.ko)].filter((id) => !called.has(id)), [], '안 쓰는 글이 남았다');
  assert.deepEqual(Object.keys(STUDY.ko).filter((id) => id in COPY.ko), [], '두 표에 같은 이름이 있다');
  // 문은 공부 화면의 글을 아직 받지 않은 때에도 선다. 제 글만 불러야 한다
  const asks = (code) => [...code.matchAll(/\bT\('([a-z0-9_]+)'/g)].map((m) => m[1]);
  for (const id of asks(door)) assert.ok(id in COPY.ko, `문에 없는 글을 부른다: ${id}`);
  for (const id of asks(study)) assert.ok(id in COPY.ko || id in STUDY.ko, `없는 글을 부른다: ${id}`);
  assert.throws(() => t('ko', 'nothing'), /없는 글/);
  assert.throws(() => t('ko', 'today_done_p'), /없는 글/, '공부 화면의 글은 아직 없다');
  addCopy(STUDY);
  assert.equal(t('ko', 'today_done_p'), STUDY.ko.today_done_p);
});
test('쪽 이름과 소개가 글 표와 같다', () => {
  const html = read('index.html');
  assert.ok(html.includes(`<title>${COPY.ko.title} | SYNK LEVEL</title>`));
  assert.ok(html.includes(`<meta name="description" content="${COPY.ko.desc}">`));
  assert.ok(html.includes(`<meta property="og:title" content="${COPY.ko.title}">`));
});
test('숫자와 날짜가 말마다 제 어순과 꼴로 나온다', () => {
  assert.deepEqual([dayOf('2027-04-11', 'ko'), dayOf('2027-04-11', 'en'), dayOf('2027-04-11', 'mn')], ['4월\u00a011일', 'April\u00a011', '4\u2011р\u00a0сарын\u00a011']);
  assert.deepEqual([dayLong('2027-04-11', 'ko'), dayLong('2027-04-11', 'en'), dayLong('2027-04-11', 'mn'), dayLong('2027-04-11', 'mn', true)], ['4월\u00a011일 일요일', 'Sunday, April\u00a011', '4\u2011р\u00a0сарын\u00a011, Ням гараг', '4\u2011р\u00a0сарын\u00a011, Ням']);
  assert.deepEqual(around('ko', 'lv', 'n', 3), { before: '', value: 3, after: '급' });
  assert.deepEqual(around('en', 'lv', 'n', 3), { before: 'Level', value: 3, after: '' });
  assert.deepEqual(around('mn', 'plan_big', 'min', 60), { before: 'Өдөрт', value: 60, after: 'минут' });
  assert.match(around('en', 'r2_left', 'left', 1).after, /^more point to/);
  assert.match(around('en', 'r2_left', 'left', 18).after, /^more points to/);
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
  const weeks = readWeeks(weeksRaw);
  assert.deepEqual(courseOf(weeks, '2026-12-22'), { open: 0, soon: 2, opens: '2027-01-18', from: '2027-01-18' });
  assert.deepEqual(courseOf(weeks, '2027-01-18'), { open: 0, soon: 2, opens: '2027-01-18', from: '2027-01-18' }, '여는 날 당일');
  assert.deepEqual(courseOf(weeks, '2027-01-19'), { open: 0, soon: 0, opens: null, from: '2027-01-19' }, '날이 지났는데 아직 안 열었다');
  const opened = readWeeks({ ...weeksRaw, weeks: weeksRaw.weeks.map((w) => (w.week < 3 ? { week: w.week, unit: w.unit, state: 'open' } : w)) });
  assert.deepEqual(courseOf(opened, '2027-01-20'), { open: 2, soon: 0, opens: null, from: '2027-01-20' });
  const broken = (change) => ({ ...weeksRaw, weeks: weeksRaw.weeks.map((w, i) => (i === 0 ? { ...w, ...change } : w)) });
  for (const change of [{ week: 2 }, { state: 'soon' }, { opens: '2027-02-30' }, { opens: undefined }, { unit: 'x' }]) assert.throws(() => readWeeks(broken(change)), /weeks\.json/, JSON.stringify(change));
  assert.throws(() => readWeeks({ ...weeksRaw, weeks: weeksRaw.weeks.slice(1) }), /열두 주/);
});
test('시험 달력에서 고를 시험 셋이 나오고 모든 회차에 접수 날이 있다', () => {
  const calendar = readTopikCalendar(calendarRaw), course = courseOf(readWeeks(weeksRaw), '2026-12-22');
  const { list, pick } = choicesOf({ now: '2026-12-22', opens: course.from, rounds: calendar.pbt });
  assert.deepEqual([pick, list.map((r) => [r.round, r.exam, r.minutes])], [111, [[111, '2027-04-11', 60], [112, '2027-05-16', 45], [113, '2027-07-04', 30]]]);
  for (const r of list) assert.ok(r.registerStart < r.registerEnd && r.registerEnd < r.exam, `${r.round}회`);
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
  el.currentTime = 1; el.ontimeupdate(); el.onplaying();
  assert.equal(c.waiting.size, 0, '소리가 나기 시작하면 기다리기를 멈춘다');
  el.onended();
  assert.deepEqual([await first, seen, p.busy], ['ended', [0.5, 1], false]);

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

test('공개 묶음에는 부르는 파일이 모두 들어 있고 안쪽 말과 이 PC 주소가 없다', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-level-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = build(path.join(dir, 'dist'));
  const text = (name) => fs.readFileSync(path.join(out, name), 'utf8');
  const html = text('index.html'), css = text('app.css'), js = text('app.js'), check = JSON.parse(text('check.json'));
  const asked = [...`${html}\n${css}\n${js}`.matchAll(/\.\/((?:img|fonts|audio)\/[\w.-]+|app\.(?:css|js)|check\.json)(\?v=[0-9a-f]{12})?/g)];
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
  for (const [name, body] of [['index.html', html], ['app.js', js]]) assert.doesNotMatch(body, /127\.0\.0\.1|localhost|C:\\|__SHOTS__|__CHECK__|__HELLO__|sourceMappingURL/, name);
  assert.ok(js.length < 90_000, `app.js가 크다: ${js.length}`);
  // 열린 단원이 없으면 공부 화면의 코드와 글도 싣지 않는다
  assert.deepEqual(fs.readdirSync(out).filter((name) => name.endsWith('.js')), ['app.js']);
  assert.ok(!js.includes(STUDY.ko.today_done_p) && !fs.existsSync(path.join(out, 'units')));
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
test('단원을 열면 공부 화면은 따로 떼어 싣고, 문이 처음 받는 양은 그대로다', (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-level-open-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = build(path.join(dir, 'dist'), { fake: [fakeUnit('u13')] });
  const text = (name) => fs.readFileSync(path.join(out, name), 'utf8'), scripts = fs.readdirSync(out).filter((name) => name.endsWith('.js'));
  const study = scripts.find((name) => name.startsWith('study-')), shared = scripts.filter((name) => name.startsWith('chunk-')), app = text('app.js');
  assert.ok(study && app.includes(`import("./${study}")`), '오늘 화면에 처음 설 때 받는다');
  for (const name of shared) assert.ok(text('index.html').includes(`<link rel="modulepreload" href="./${name}">`), name);
  const first = [app, ...shared.map(text)].join('');
  assert.ok(first.length < 90_000, `문이 처음 받는 코드가 크다: ${first.length}`);
  assert.ok(text(study).length < 50_000, `공부 화면이 크다: ${text(study).length}`);
  assert.ok(!first.includes(STUDY.ko.today_done_p) && text(study).includes(STUDY.ko.today_done_p));
  const [, file] = /"\.\/(units\/u13\.json)\?v=[0-9a-f]{12}"/.exec(first);
  assert.equal(JSON.parse(text(file)).unit, 'u13');
});
