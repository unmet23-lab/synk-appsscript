import test from 'node:test';
import assert from 'node:assert/strict';
import runner from '../tools/수집/돌리기.js';
import source from '../tools/수집/오리진원천수집.js';
import status from '../tools/수집/상태.js';

const list = runner.목록읽기();
const weekly = [
  ['ACADEMY', '월', '00:50'], ['SHIFT', ['화', '금'], '01:00'],
  ['MARKETING', ['수', '토'], '01:00'], ['LIFE', '목', '00:50'],
  ['ARTIST', '일', '00:50'], ['CONTENTS', '일', '02:30'],
];

test('수동 수집과 EXPERIENCE의 기존 진입점 및 주기를 유지한다', () => {
  const manual = list.find(x => x.id === '오리진원천');
  assert.equal(manual.돌리는곳.종류, '손으로');
  assert.match(manual.돌리는곳.이름, /오리진원천수집\.js <부서>/);
  assert.equal(manual.명령, undefined);
  assert.equal(runner.때인가(manual, [], Date.now()).돌림, false);
  const experience = list.find(x => x.id === '오리진원천-EXPERIENCE');
  assert.deepEqual(experience.주기, { 매주: ['월', '목'], 시각: '02:30' });
  assert.equal(experience.시간분, 135);
});

for (const [dept, days, time] of weekly) {
  test(`${dept}의 예약과 출력, 지난 회차 기록이 같은 부서를 가리킨다`, () => {
    const id = '오리진원천-' + dept;
    const matches = list.filter(x => x.id === id);
    assert.equal(matches.length, 1);
    const [task] = matches;
    assert.deepEqual(task.돌리는곳, { 종류: '수집 예약' });
    assert.deepEqual(task.주기, { 매주: days, 시각: time });
    assert.deepEqual(task.명령, ['tools/수집/오리진원천수집.js', dept, '--시간분', '85']);
    const options = source.인자(task.명령.slice(1));
    assert.equal(options.부서, dept);
    assert.equal(options.시간분, 85);
    assert.equal(task.시간분, 90);
    assert.ok(task.시간분 >= options.시간분 + 5);
    assert.equal(task.결과, list.find(x => x.id === '오리진원천-EXPERIENCE').결과.replace('EXPERIENCE', dept));
    assert.ok(task.읽는곳.includes('origin-plan(04:20)') && task.읽는곳.includes(`docs/오리진/수집함/${dept}.jsonl`));
    assert.deepEqual(task.마지막, { 수집기록: id });

    for (const [index, day] of [...'일월화수목금토'].entries()) {
      const start = `2026-12-${13 + index}T${time}:00+09:00`;
      const ms = Date.parse(start);
      assert.equal(runner.때인가(task, [], ms - 1).돌림, false);
      const due = runner.때인가(task, [], ms);
      assert.equal(due.돌림, days.includes(day), day);
      if (!due.돌림) continue;
      const record = [{ id, 회차: due.회차.열쇠, 시작: start, 결과: '받음', 요약: { 한줄: dept } }];
      assert.equal(runner.때인가(task, record, ms + 1800000).돌림, false);
      assert.ok(status.상태([task], record, ms)[0].마지막.endsWith(dept));
    }
  });
}

test('일주일 동안 새 여섯 부서는 실행 여유 5분을 포함해 서로 겹치지 않고 기획 전에 끝난다', () => {
  const tasks = list.filter(x => x.id.startsWith('오리진원천-'));
  for (let date = 13; date <= 19; date++) {
    const ms = Date.parse(`2026-12-${date}T04:20:00+09:00`);
    const today = tasks.filter(x => runner.때인가(x, [], ms).돌림)
      .sort((a, b) => a.주기.시각.localeCompare(b.주기.시각));
    const day = runner.요일(`2026-12-${date}`);
    assert.equal(today[0].주기.시각, '일월목'.includes(day) ? '00:50' : '01:00');
    for (const [i, task] of today.entries()) {
      if (task.id === '오리진원천-EXPERIENCE') continue;
      const end = runner.오늘회차(task, ms).때ms + (task.시간분 + 5) * 60000;
      assert.ok(end < ms);
      if (today[i + 1]) assert.ok(end <= runner.오늘회차(today[i + 1], ms).때ms);
    }
  }
});
