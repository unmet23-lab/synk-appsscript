// 미리 서울 새 한글 주의 조립 · 진도 (2026-12-15)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assemble, built, keysOf, split, join } from '../experiences/mongle-app/lib/compose.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';
import { fileOf } from '../experiences/mongle-app/sound.mjs';
import { ACCOUNT_INVITE_DAYS } from '../experiences/mongle-app/lib/progress.mjs';

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

test('누른 낱자가 두벌식 자판처럼 글자로 지어진다', () => {
  const seen = [];
  const keys = [];
  for (const k of keysOf('몽골')) { keys.push(k); seen.push(assemble(keys)); }
  assert.deepEqual(seen, ['ㅁ', '모', '몽', '몽ㄱ', '몽고', '몽골']);
  assert.equal(assemble([...'ㄱㅏㄴㅏ']), '가나');
  assert.equal(assemble([...'ㅇㅗㅏ']), '와');
  assert.equal(assemble([...'ㅎㅘㅈㅏㅇㅅㅣㄹ']), '화장실');
  assert.equal(assemble([...'ㅇㅣㄹㄱ']), '읽');
  assert.equal(assemble([...'ㅇㅣㄹㄱㅓ']), '일거');
  assert.equal(assemble([...'ㄸㅓㄱㅂㅗㄲㅇㅣ']), '떡볶이');
  assert.equal(assemble([...'ㅏㅁ']), 'ㅏㅁ');
});

test('낱말을 낱자 몇 개까지 지은 모습에서 뒤 글자의 첫소리가 앞 글자에 붙지 않는다', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => built('가나', n)), ['', 'ㄱ', '가', '가ㄴ', '가나', '가나']);
  assert.deepEqual([3, 4, 5, 6].map((n) => built('몽골', n)), ['몽', '몽ㄱ', '몽고', '몽골']);
  for (const w of ['몽골', '강남', '서울', '떡볶이', '와이파이', '한국어']) {
    assert.equal(built(w, keysOf(w).length), w);
    assert.equal([...w].map((c) => join(...split(c))).join(''), w);
  }
});

test('소리가 없는 글쇠를 눌러도 소리 찾기가 멈추지 않는다', () => {
  // 첫소리 ㅇ은 홀로 낼 소리가 없다. 「와이파이」의 ㅇ을 누를 때 여기서 멎던 적이 있다
  for (const key of [undefined, null, '', 'ㅇ', '⇧', '안 돼요']) assert.equal(fileOf(key), null, String(key));
  assert.equal(fileOf('나'), 'yvs.mp3');
  assert.match(fileOf('jinhee:어서 오세요.'), /^s\/jinhee\/[0-9a-z]{14}\.mp3$/);
  assert.equal(fileOf('nobody:어서 오세요.'), null);
});

test('지은 Day는 앞 Day를 마치는 대로 같은 날에도 열린다', () => {
  let s = C.fresh();
  const now = at(2027, 1, 4);
  assert.equal(C.currentDay(s, 7), 1);
  s = C.reach(s, 1, 4, now);
  assert.equal(C.stepOf(s, 1), 4);
  s = C.finish(s, 1, now);
  assert.equal(C.currentDay(s, 7), 2);
  s = C.finish(s, 2, now + 60000);
  assert.equal(C.currentDay(s, 7), 3);
  assert.equal(C.currentDay(s, 2), null);
  assert.deepEqual(s.dates, ['2027-01-04']);
});

test('일주일에 이틀까지 쉬어도 이어지고, 끊겨도 0만 남지 않는다', () => {
  let s = C.fresh();
  for (const d of [4, 5, 7, 8, 10]) s = C.touch(s, at(2027, 1, d));
  const r = C.rhythm(s, at(2027, 1, 10, 20));
  assert.equal(r.run, 5);
  assert.deepEqual(r.week, [true, true, false, true, true, false, true]);
  // 오늘 아직 하지 않았어도 이어진다
  assert.equal(C.rhythm(s, at(2027, 1, 11)).run, 5);
  assert.equal(C.rhythm(s, at(2027, 1, 11)).today, false);
  // 셋을 내리 쉬면 새로 시작하지만 공부한 날 모두는 남는다
  const gone = C.rhythm(s, at(2027, 1, 20));
  assert.equal(gone.run, 0);
  assert.equal(gone.total, 5);
});

test('새벽 4시 전은 어제로 친다', () => {
  assert.equal(C.dateOf(at(2027, 1, 5, 3)), '2027-01-04');
  assert.equal(C.dateOf(at(2027, 1, 5, 4)), '2027-01-05');
});

test('저장한 것을 그대로 읽고, 깨진 저장은 새로 시작한다', () => {
  const st = mem();
  let s = C.setPref(C.fresh(), 'language', 'mn');
  s = C.setName(C.finish(s, 1, at(2027, 1, 4)), '볼드', 'Болд');
  s = C.addAlley(s, { lit: 12, day: 1 }, at(2027, 1, 4)).state;
  C.save(st, s);
  assert.deepEqual(C.load(st), s);
  st.setItem(C.STORAGE_KEY, '{oops');
  assert.deepEqual(C.load(st), C.fresh());
  assert.throws(() => C.setPref(s, 'language', 'ko'), RangeError);
});

test('골목 읽기는 바로 앞 내 기록과만 견준다', () => {
  let s = C.fresh();
  let r = C.addAlley(s, { lit: 9, day: 1 }, at(2027, 1, 4));
  assert.equal(r.prev, null);
  r = C.addAlley(r.state, { lit: 14, day: 2 }, at(2027, 1, 5));
  assert.equal(r.prev, 9);
});

test('매일 알림 파일은 내일 그 시각부터 날마다 울린다', () => {
  const f = C.reminderFile({ minute: 21 * 60 + 5, title: 'Miri Seoul, Day 2', now: at(2027, 1, 4) });
  assert.match(f, /DTSTART:20270105T210500\r\n/);
  assert.match(f, /RRULE:FREQ=DAILY/);
  assert.match(f, /SUMMARY:Miri Seoul\\, Day 2/);
  assert.ok(f.split('\r\n').every((l) => !l.includes('\n')));
});

test('연습 기록 비우기는 엔진이 비웠다고 답할 때만 진도와 설정을 비우고 화면 언어는 남긴다', async () => {
  const before = C.markShown(C.setPref(C.setPref(C.fresh(), 'language', 'mn'), 'tutor', 'yuzu'), 'inapp');
  const used = C.markEngine({ ...before, days: { 1: { done: true } }, dates: ['2026-12-15'], name: { ko: '사라' } });
  // 엔진이 선 적이 있는 기기에서 지금 엔진이 없거나, 못 비웠다고 답하거나, 던지면 아무것도 바꾸지 않는다
  for (const [why, coach] of [['엔진 없음', null], ['ok 아님', { reset: async () => ({ ok: false, path: 'guest', step: 'store', code: 'STORAGE_ERROR' }) }], ['답 없음', { reset: async () => undefined }], ['던짐', { reset: async () => { throw new Error('막힘'); } }]]) {
    const r = await C.wipe(used, coach, 'mn');
    assert.equal(r.ok, false, why);
    assert.equal(r.state, used, why);
  }
  // 비웠다고 답하면 진도, 이름 카드, 보인 안내, 튜터 고름이 모두 처음으로 돌아가고 화면 언어만 남는다
  let calls = 0;
  const r = await C.wipe(used, { reset: async () => { calls += 1; return { ok: true, path: 'guest', gen: 2, legacy: 'none' }; } }, 'mn');
  assert.equal(calls, 1);
  assert.equal(r.ok, true);
  assert.deepEqual(r.state, C.markEngine(C.setPref(C.fresh(), 'language', 'mn')));
  // 화면 언어를 고른 적이 없으면 언어도 고르지 않은 채로 둔다
  const blank = await C.wipe(C.fresh(), { reset: async () => ({ ok: true }) }, null);
  assert.deepEqual(blank.state, C.markEngine(C.fresh()));
});

test('엔진이 한 번도 서지 않은 기기는 엔진 없이도 진도와 설정만 비우고, 엔진이 선 기기는 연결된 채 다시 열라고 알린다', async () => {
  assert.equal(C.fresh().engine, false);
  const never = { ...C.setPref(C.fresh(), 'language', 'en'), days: { 1: { done: true } }, dates: ['2026-12-15'] };
  const r = await C.wipe(never, null);
  assert.deepEqual([r.ok, r.why], [true, 'never-engine']);
  assert.deepEqual(r.state, C.setPref(C.fresh(), 'language', 'en'));
  const stood = C.markEngine(never);
  assert.equal(C.markEngine(stood), stood);
  assert.deepEqual([(await C.wipe(stood, null)).ok, (await C.wipe(stood, null)).why], [false, 'no-engine']);
  // 저장해 다시 읽어도 엔진이 선 적이 있다는 표시가 남는다
  const box = new Map(); const st = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  C.save(st, stood);
  assert.equal(C.load(st).engine, true);
  C.save(st, never);
  assert.equal(C.load(st).engine, false);
  // 화면은 엔진이 서면 표시를 적고, 엔진이 선 적이 있는데 못 비웠을 때만 다시 열라는 말을 쓴다
  const week = fs.readFileSync(new URL('../experiences/mongle-app/week.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // 윈도우 작업 사본은 줄끝이 CRLF로 풀린다
  assert.match(week, /function linkCoach\(c\) \{\n  coach = c;\n  if \(c && !state\.engine\) \{ state = C\.markEngine\(state\); save\(\); \}/);
  assert.match(week, /toast\(r\.why === 'no-engine' \? t\(\)\.wipeOffline : t\(\)\.wipeFail\)/);
  // 이 안내는 길어 한 줄 알림에서 잘리지 않게 줄을 바꾸고, 글 길이만큼 더 오래 보인다
  const css = fs.readFileSync(new URL('../experiences/mongle-app/week.css', import.meta.url), 'utf8');
  const toastCss = css.match(/^\.toast\{[^}]*\}/m)?.[0] ?? '';
  assert.doesNotMatch(toastCss, /nowrap/);
  assert.match(toastCss, /width:max-content;max-width:calc\(100% - 48px\)/);
  assert.match(week, /setTimeout\(\(\) => d\.remove\(\), Math\.min\(6000, Math\.max\(2200, msg\.length \* 60\)\)\)/);
});

test('계정 권유는 Day 1, 7, 21을 처음 닫을 때 한 번씩이고 그 사이에는 없다(옛 판과 같은 날)', () => {
  assert.deepEqual([...C.INVITE_DAYS], [...ACCOUNT_INVITE_DAYS]);
  let s = C.fresh();
  const due = [];
  for (let day = 1; day <= 21; day += 1) if (C.inviteDue(s, day)) due.push(day);
  assert.deepEqual(due, [1, 7, 21]);
  s = C.markShown(s, 'invite:7');
  assert.equal(C.inviteDue(s, 7), false, '이미 권한 날');
  assert.equal(C.inviteDue(s, 21), true);
  // 옮겨 온 기록에 표시가 있으면 다시 권하지 않는다
  assert.equal(C.inviteDue(C.load({ getItem: () => JSON.stringify({ ...C.fresh(), shown: ['invite:1'] }) }), 1), false);
});
