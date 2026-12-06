import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, TASKS } from './data.mjs';
import {
  tasksFor, examplesFor, fillPrompt, parseMinutes, compare, formatMinutes, minutesSince,
  emptyState, setDraft, addRun, lastRunOf, totals, streak, makeStore,
} from './core.mjs';

test('직업별 모든 일이 빈칸과 예시를 갖고 복사하는 글에 입력을 반영한다', () => {
  const 나온일 = new Set();
  for (const 직업 of ROLES) {
    const 일들 = tasksFor(직업.id);
    assert.ok(일들.length);
    assert.deepEqual(일들.map(일 => 일.id), 직업.tasks);
    for (const 일 of 일들) {
      나온일.add(일.id);
      const 예시 = examplesFor(일.id, 직업.id);
      const 빈글 = fillPrompt(일.id);
      assert.deepEqual(new Set(빈글.missing), new Set(일.fields.map(칸 => 칸.key)));
      const 결과 = fillPrompt(일.id, 예시);
      assert.deepEqual(결과.missing, []);
      assert.ok(결과.text.includes('[확인 필요]'), 일.title);
      assert.ok(일.check?.trim(), 일.title);
      assert.ok(일.tried?.trim(), 일.title + ' 예시 요청에 받은 답');
      assert.equal(결과.parts.map(조각 => 조각.text).join(''), 결과.text);
      for (const 칸 of 일.fields) assert.ok(결과.text.includes(예시[칸.key]));
    }
  }
  assert.deepEqual(나온일, new Set(Object.keys(TASKS)));
  assert.deepEqual(tasksFor('없는 직업'), []);
});

test('빈 값이 있는 칸만 알려 주고 요청문 안에 입력한 줄바꿈을 담는다', () => {
  const 입력 = { topic: '  \t', reader: '내 팀', memo: '하나\r\n둘' };
  const 결과 = fillPrompt('report', 입력);
  assert.deepEqual(결과.missing, ['topic']);
  assert.deepEqual(결과.parts.filter(p => p.empty).map(p => p.field), ['topic']);
  assert.ok(결과.text.includes('하나\n둘'));
  assert.ok(fillPrompt('report', { ...입력, topic: '<보기>' }).text.includes('<보기>'));
});

test('1~600분의 직접 입력과 절약·동일·증가 세 결과를 구분한다', () => {
  for (const [입력, 기대] of [['1분', 1], [' 600 ', 600], ['', null], ['0', null],
    ['601', null], ['-3', null], ['1.5', null], ['1:30', null]]) {
    assert.equal(parseMinutes(입력), 기대);
  }
  assert.deepEqual(compare(40, 15), { kind: 'saved', diff: 25, pct: 63 });
  assert.deepEqual(compare(40, 40), { kind: 'same', diff: 0, pct: 0 });
  assert.deepEqual(compare(40, 50), { kind: 'more', diff: 10, pct: 25 });
  assert.equal(formatMinutes(80), '1시간 20분');
  assert.equal(minutesSince(10000, 70000), 1);
  assert.equal(minutesSince(10000, 69999), null);
  assert.equal(minutesSince(10000, 10000 + 601 * 60000), null);
});

test('완료하면 초안 대신 시간과 다시 쓸 칸만 남고 날짜별 연속 기록과 누적 시간을 읽는다', () => {
  const 값 = { topic: '오늘 할 일', memo: '오늘만 쓰는 글', reader: '내 팀' };
  const 초안 = setDraft(emptyState(), { role: 'office', task: 'report', values: 값, copiedAt: 40000 });
  const 기록 = { date: '2026-12-02', role: 'office', task: 'report', before: 40, after: 15, values: 값 };
  assert.deepEqual(addRun(초안, { ...기록, after: 0 }), 초안);
  const 첫날 = addRun(초안, 기록);
  assert.equal(첫날.draft, undefined);
  assert.deepEqual(첫날.kept.report, { reader: '내 팀' });
  assert.ok(!JSON.stringify(첫날).includes('오늘만 쓰는 글'));
  const 다음날 = addRun(첫날, { ...기록, date: '2026-12-03', before: 20, after: 30 });
  assert.deepEqual(totals(다음날), { count: 2, net: 15, days: 2 });
  assert.equal(lastRunOf(다음날, 'report').date, '2026-12-03');
  assert.equal(streak(다음날, '2026-12-04'), 2);
  assert.equal(streak(다음날, '2026-12-05'), 0);
});

test('저장소 접근과 쓰기 거부 뒤에도 현재 창에서 초안과 완료 기록을 유지한다', () => {
  const 거부 = () => { throw Error('저장소 거부'); };
  const 자료 = setDraft(emptyState(), { role: 'office', task: 'report', values: { reader: '내 팀' } });
  const 쓰기거부 = { getItem: () => null, setItem: (키) => { if (!키.endsWith('.probe')) 거부(); }, removeItem() {} };
  for (const 저장소 of [makeStore(거부), makeStore(쓰기거부)]) {
    assert.equal(저장소.save(자료), false);
    assert.equal(저장소.ok, false);
    assert.deepEqual(저장소.load(), 자료);
    const 완료 = addRun(저장소.load(), { date: '2026-12-02', role: 'office', task: 'report', before: 10, after: 4 });
    저장소.save(완료);
    assert.deepEqual(totals(저장소.load()), { count: 1, net: 6, days: 1 });
    저장소.clear();
    assert.deepEqual(저장소.load(), emptyState());
  }
});

test('여덟 가지 일의 요청문이 모두 적지 않은 사실과 숫자 · 이름 · 날짜 · 약속을 지어내지 말고 [확인 필요]로 두라고 말한다', () => {
  const 일들 = Object.keys(TASKS);
  assert.equal(일들.length, 8);
  for (const id of 일들) {
    const 줄 = TASKS[id].template.split('\n').find(문장 => 문장.includes('[확인 필요]'));
    assert.ok(줄, id + ' 요청문에 [확인 필요] 줄이 없습니다.');
    assert.doesNotMatch(TASKS[id].template, /(필요하면|필요\s*시|필요할 때|필요한 경우|가능하면|되도록|가급적)[^\n]*\[확인 필요\]/,
      id + ' 요청문이 [확인 필요] 표시를 선택에 맡깁니다.');
    assert.match(줄, /(적지 않은|없는) (사실|내용|항목 값)/, id + ' 요청문이 숫자나 이름이 아닌 일반 사실을 막지 않습니다.');
    assert.doesNotMatch(줄, /(메모에|가게 사실에|아래 내용에) 없는/, id + ' 요청문이 다른 입력칸을 근거 범위에서 뺍니다.');
    assert.match(줄, /지어내지 말고/, id + ' 요청문에 지어내지 말라는 금지가 없습니다.');
    const 완성 = fillPrompt(id, examplesFor(id, TASKS[id].triedRole)).text;
    for (const 낱말 of ['숫자', '이름', '날짜', '약속', '[확인 필요]']) {
      assert.ok(줄.includes(낱말), `${id} 요청문의 [확인 필요] 줄에 「${낱말}」이 없습니다.`);
      assert.ok(TASKS[id].template.includes(낱말), `${id} 틀에 「${낱말}」이 없습니다.`);
      assert.ok(완성.includes(낱말), `${id} 완성 요청문에 「${낱말}」이 없습니다.`);
    }
  }
});

test('맞춤 강의 주소: 안전한 from만 출처에 잇고, 이상한 값은 버리고 기본 출처를 쓴다', async () => {
  const { lectureLink } = await import('./core.mjs');
  const 기본 = 'https://synk.im/shift/lectures/?from=ai-one-task#find';
  assert.equal(lectureLink(''), 기본);
  assert.equal(lectureLink(), 기본);
  assert.equal(lectureLink('?utm_source=x'), 기본);
  assert.equal(lectureLink('?from=threads'), 'https://synk.im/shift/lectures/?from=ai-one-task__threads#find');
  assert.equal(lectureLink('?a=1&from=ig_reels-12'), 'https://synk.im/shift/lectures/?from=ai-one-task__ig_reels-12#find');
  for (const 나쁨 of ['?from=javascript:alert(1)', '?from=a%20b', '?from=%3Cscript%3E', '?from=https://evil.example', '?from=', '?from=' + 'a'.repeat(41), '?from=한글', '?from=a%22onmouseover']) {
    assert.equal(lectureLink(나쁨), 기본, 나쁨);
  }
  const 긴 = lectureLink('?from=' + 'b'.repeat(40));
  const 출처 = new URL(긴).searchParams.get('from');
  assert.ok(출처.length <= 60);
  assert.match(출처, /^ai-one-task__b+$/);
  assert.equal(new URL(긴).hash, '#find');
  assert.equal(lectureLink(null), 기본);
});
