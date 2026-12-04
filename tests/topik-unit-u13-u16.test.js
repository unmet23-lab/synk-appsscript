'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { units } = require('../strata/topik-ii.units.json');
const { nodes } = require('../strata/maps/ko-speaking.json');
const { types } = require('../strata/topik-types.json');
const unitIds = ['U13', 'U15', 'U16'];
const loadUnit = id => require(`../experiences/topik-units/${id.toLowerCase()}.json`);
const speakingSkills = new Set(nodes.filter(n => n.kind === 'skill').map(n => n.id));
const typeIds = new Set(types.map(row => row.id));
const grammar = {
  S416: /고자/, S447: /는 대로/, S430: /으며/, S330: /는다(?:[.!]|$)/,
  S422: /으?므로/, S411: /(?:으)?로서/, S346: /기 위해/,
  S466: /[가-힣](?:대|래|재)(?:요)?(?:[.!?]|$)/, S436: /다면서요/, S426: /더니/, S446: /는 김에/,
};
const linesOf = u => [...u.cafe.frames, u.measure.B, u.measure.C];
const specOf = row => ({ id: row.id, line: row.말, ...row.명세, free: row.formChecked === false });
const sentences = text => text.trim().split(/(?<=[.!?])\s+/u);

test('U15 측정 B에서 비교의 출발 수치와 신청서에 적을 학기·모집 수량을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const unit = loadUnit('U15'), spec = specOf(unit.measure.B), data = unit.data.B;
  const [, previous, current] = data.columns;
  const [[label, previousCount, currentCount]] = data.rows;
  assert.equal(spec.pairColumn.target, current);
  assert.deepEqual(spec.pairColumn.others, [{name: previous, values: data.rows.map(row => row[1] + data.unit)}]);
  assert.ok(spec.pairColumn.subjects.includes('시식 희망 인원'));
  const say = first => judgeLine(spec, {transcript: spec.line.replace('아침에는 40명', first)});
  for (const first of [
    '아침에는 이번 학기에 늘어난 40명', '아침에는 지난 학기에 비해 늘어난 40명',
    '지난 학기보다 이번 학기에는 아침에 40명',
    `${label}에는 ${previous} ${previousCount}명에서 ${current} ${currentCount}명`,
    '지난 학기에는 아침에 25명에서 이번 학기에 40명',
    '아침에는 지난 학기 25명에서 40명', '아침에는 지난 학기 스물다섯 명에서 마흔 명',
    '아침에는 지난 학기에 25명이었지만 이번에는 40명', '아침에는 지난 학기 25명이었는데 올해는 40명',
    '아침에는 지난 학기 보다 늘어난 40명', '아침에는 지난 학기 대비 15명 늘어난 40명',
    '지난 학기와는 달리 아침에 40명', '지난 학기와 다르게 아침에 40명',
  ]) assert.equal(say(first).sure, true, first);
  for (const first of ['아침에는 지난 학기에 40명', '지난 학기에는 아침에 40명',
    '아침에는 이번 학기보다 지난 학기에 40명']) {
    assert.equal(say(first).verdict, 'note', first);
  }
  assert.equal(say('아침에는 지난 학기 26명에서 이번 학기 40명').sure, false);
  for (const wrong of ['지난 학기 40명에서 25명', '지난 학기 25개에서 40명', '지난 학기 25명에서 40개',
    '지난 학기 25명에서 40명 더 늘어난']) {
    assert.equal(say('아침에는 ' + wrong).sure, false, wrong);
  }
  const variant = spec.variants.find(line => line.includes('25명에서 이번 학기 40명'));
  assert.equal(judgeLine(spec, {transcript: variant.replace('이번 학기 ', '')}).sure, true);
  const before = '아침에는 지난 학기에 25명이던 희망 인원이 40명으로 늘어 40명을 모집합니다.';
  const rest = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  assert.equal(judgeLine(spec, {transcript: before + rest}).sure, true);
  for (const changed of [before.replace('25명이던', '40명이던').replace('40명으로', '25명으로'),
    before.replace('40명으로 늘어', '40명 더 늘어'), before.replace('40명으로 늘어', '40명으로 줄어'),
    before.replace('지난 학기에', '지난 학기에는'), before.replace('40명으로', '40개로')]) {
    assert.equal(judgeLine(spec, {transcript: changed + rest}).sure, false, changed);
  }
  const reversed = spec.line.replace('저녁에는 20명', '저녁에는 지난 학기에 20명');
  assert.equal(judgeLine(spec, {transcript: reversed}).sure, false);
});

test('U15 측정 B의 이전 학기와 비교한 증감·모집 수량이 표와 어긋나면 재시도한다', async () => {
  const { judgeLine, nextTake } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const morning = claim => '아침에는 ' + claim + ' 저녁에는 20명을 모집합니다.' + purpose;
  const evening = claim => '아침에는 40명을 모집합니다. 저녁에는 ' + claim + purpose;
  for (const transcript of [
    morning('지난 학기 대비 열다섯 명 늘어난 마흔 명을 모집합니다.'),
    evening('지난 학기 25명에서 20명으로 줄어든 희망 인원에 맞춰 모집합니다.'),
    morning('지난 학기에 25명에서 40명으로 늘었지만 이번 학기에는 40명을 모집합니다.'),
  ]) assert.equal(judgeLine(spec, {transcript}).sure, true, transcript);
  for (const transcript of [
    morning('지난 학기 대비 16명 늘어난 40명을 모집합니다.'),
    morning('지난 학기 대비 15개 늘어난 40명을 모집합니다.'),
    morning('지난 학기 대비 15명 줄어든 40명을 모집합니다.'),
    morning('지난 학기에 25명이던 저녁 인원이 40명으로 늘어 40명을 모집합니다.'),
    morning('지난 학기 25명에서 40명이 늘어난 희망 인원에 맞춰 모집합니다.'),
    evening('지난 학기 25명에서 20명으로 늘어난 희망 인원에 맞춰 모집합니다.'),
    morning('지난 학기에 25명에서 40명으로 늘었지만 이번 학기에는 25명을 모집합니다.'),
  ]) {
    const result = judgeLine(spec, {transcript});
    assert.equal(result.verdict, 'note', transcript);
    assert.equal(nextTake({result}).action, 'retake', transcript);
  }
  const free = {...spec, orderedPairs: undefined, pairColumn: undefined, free: true};
  const extra = judgeLine(free, {transcript: morning('지난 학기 대비 16명 늘어난 40명을 모집합니다.')});
  assert.equal(extra.verdict, 'pass');
  assert.equal(extra.sure, false);
});

test('U15 측정 B에서 같은 행의 이번 학기 모집 수량과 그 인원을 가리키는 말을 확인한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const rest = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  for (const join of ['늘었지만, 이번 학기에는', '늘었지만 이번에는', '늘었지만 이번엔',
    '늘었는데 이번 학기에는', '늘었고 이번 학기에는', '늘었습니다. 이번 학기에는',
    '늘었지만 실제로 이번 학기에는']) {
    for (const [object, correct] of [['40명을', true], ['25명을', false], ['그 인원을 그대로', true]]) {
      const transcript = '아침에는 지난 학기에 25명에서 40명으로 ' + join + ' ' + object + ' 모집합니다.' + rest;
      const result = judgeLine(spec, {transcript});
      assert.equal(result.verdict, correct ? 'pass' : 'note', transcript);
      assert.equal(result.sure, correct, transcript);
    }
  }
  const say = first => judgeLine(spec, {transcript: first + rest});
  assert.equal(say('아침 모집 인원은 지난 학기 25명에서 40명으로 늘었고 이번 학기 수요를 반영한 숫자입니다.').sure, true);
  assert.equal(say('아침에는 지난 학기 25명에서 40명이 추가로 늘어난 희망 인원에 맞춰 모집합니다.').verdict, 'note');
  assert.equal(say('아침 시식에는 지난 학기 대비 16명 늘어난 40명을 모집합니다.').verdict, 'note');
  assert.equal(say('아침 시식에는 지난 학기 대비 15명 늘어난 40명을 모집합니다.').sure, true);
  const aside = say('아침에는 옆 행사에서는 지난 학기 대비 16명 늘어난 40명을 모집합니다.');
  assert.equal(aside.verdict, 'pass');
  assert.equal(aside.sure, false);
  const body = spec.line + ' 아침 희망 인원은 지난 학기 25명에서 40명으로 늘었습니다 아침이 저녁보다 20명 더 ';
  assert.equal(judgeLine(spec, {transcript: body + '많습니다.'}).sure, true);
  assert.equal(judgeLine(spec, {transcript: body + '적습니다.'}).verdict, 'note');
});

test('U15 측정 B의 실제 모집 인원은 희망 인원과 같은 행의 이번 학기 수로 대조한다', async () => {
  const { judgeLine, nextTake } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (morning, evening = '저녁에는 20명을 모집합니다.') => judgeLine(spec, {
    transcript: morning + ' ' + evening + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  });
  for (const lead of [
    '아침에는 시식을 희망하는 사람이 40명입니다.',
    '아침에는 지난 학기 대비 15명 늘어난 40명이 시식을 희망했지만',
    '아침에는 지난 학기 25명에서 이번 학기 40명으로 늘었지만',
  ]) {
    assert.equal(say(lead + ' 이번 학기에는 40명을 모집합니다.').sure, true, lead);
    const copied = say(lead + ' 이번 학기에는 20명을 모집합니다.');
    assert.equal(copied.verdict, 'note', lead);
    assert.equal(nextTake({result: copied}).action, 'retake', lead);
  }
  const morning = '아침에는 이번 학기에 40명을 모집합니다.';
  assert.equal(say(morning, '저녁에는 이번 학기에 20명을 모집합니다.').sure, true);
  assert.equal(say(morning, '저녁에는 이번 학기에 40명을 모집합니다.').verdict, 'note');
  const demand = '아침에는 시식을 희망하는 사람이 40명입니다.';
  assert.equal(say(demand + ' 다른 동아리에서는 이번 학기에는 20명을 모집합니다.').sure, true);
  assert.equal(say(demand + ' 지난 학기에는 25명을 모집했습니다. 이번 학기에는 40명을 모집합니다.').verdict, 'pass');
  for (const verb of ['뽑습니다', '선발합니다', '받습니다']) {
    assert.equal(say(demand + ' 이번 학기에는 40명을 ' + verb + '.').sure, true, verb);
    assert.equal(say(demand + ' 이번 학기에는 25명을 ' + verb + '.').verdict, 'note', verb);
  }
  assert.equal(say(demand + ' 이번 학기에는 25만원을 받습니다.').verdict, 'pass');
});

test('U15 측정 B의 총원은 아침·저녁의 수와 단위를 모두 밝힌 경우에 검산한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const previous = '아침에는 지난 학기 25명에서 40명으로 늘었습니다. ';
  const say = (summary, lead = previous) => judgeLine(spec, {
    transcript: lead + '이번 학기에는 ' + summary + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  });
  const breakdown = '모두 60명을 모집하는데, 아침 40명, 저녁 20명입니다.';
  assert.equal(say(breakdown).sure, true);
  assert.equal(say(breakdown, '').sure, true);
  for (const wrong of [breakdown.replace('60명', '61명'), breakdown.replace('60명', '40명'),
    breakdown.replace('60명을', '60개를'), breakdown.replace('저녁 20명', '저녁 20개'),
    breakdown.replace('아침 40명, 저녁 20명', '아침 20명, 저녁 40명'),
    '모두 60명을 모집합니다. 저녁 20명입니다.']) {
    assert.equal(say(wrong).verdict, 'note', wrong);
  }
});

test('U15 측정 B에서 누가 모집하는지와 모집 인원 앞의 증감 폭을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (morning, evening = '저녁에는 20명을 모집합니다.') => judgeLine(spec, {
    transcript: morning + ' ' + evening + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  });
  const after = '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 그래서 ';
  for (const who of ['저희는', '우리가', '학교에서는', '우리 동아리에서는', '같은 동아리에서는']) {
    assert.equal(say(after + who + ' 이번 학기에는 25명을 모집합니다.').verdict, 'note', who);
    assert.equal(say(after + who + ' 이번 학기에는 40명을 모집합니다.').sure, true, who);
  }
  assert.equal(say(after + '다른 동아리에서는 이번 학기에는 20명을 모집합니다.').sure, true);
  const claim = amount => '아침에는 이번 학기에 ' + amount + '명을 모집합니다.';
  assert.equal(say(claim('15명을 더 늘려 40')).sure, true);
  for (const wrong of ['15명을 더 늘려 20', '16명을 더 늘려 40', '15명을 줄여 40', '15개를 더 늘려 40']) {
    assert.equal(say(claim(wrong)).verdict, 'note', wrong);
  }
  assert.equal(say('아침에는 40명을 모집합니다.', '저녁에는 이번 학기에 5명을 줄여 20명을 모집합니다.').sure, true);
});

test('U15 측정 B에서 동사를 공유하거나 인원을 고쳐 말하면 실제로 모집할 수를 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const prefix = '아침에는 지난 학기 25명에서 40명으로 늘었지만 이번 학기에는 ';
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = body => judgeLine(spec, {
    transcript: body + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  });
  for (const [chosen, excluded] of [[40, 25], [25, 40]]) {
    const correct = chosen === 40;
    for (const body of [
      prefix + chosen + '명을, 저녁에는 20명을 모집합니다.',
      prefix + chosen + '명 모집합니다.' + evening,
      prefix + excluded + '명을 모집하는 대신 ' + chosen + '명을 모집합니다.' + evening,
      prefix + excluded + '명 대신 ' + chosen + '명을 모집합니다.' + evening,
      prefix + excluded + '명을 모집하지 않고 ' + chosen + '명을 모집합니다.' + evening,
      '아침에는 지난 학기 25명에서 ' + chosen + '명이 되게 늘려 모집하겠습니다.' + evening,
    ]) {
      const result = say(body);
      assert.equal(result.verdict, correct ? 'pass' : 'note', body);
      assert.equal(result.sure, correct, body);
    }
  }
  assert.equal(say(prefix + '40명을 모집하지 않습니다.' + evening).sure, false);
  assert.equal(say(prefix + '25명을 모집하는 대신 40명을 모집하지 않습니다.' + evening).sure, false);
});

test('U15 측정 B에서 희망·조건과 실제 모집 인원을 구분하고 앞에서 밝힌 표의 총원을 검산한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const previous = '아침에는 지난 학기에 25명에서 40명으로 늘었지만 ';
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = text => judgeLine(spec, {transcript: text + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  for (const n of [40, 25]) {
    const correct = n === 40;
    for (const text of [
      previous + '신청서에는 이번 학기에 ' + n + '명을 모집한다고 쓰겠습니다.' + evening,
      '아침에는 지난 학기 25명에서 40명이 되게 늘려 보려 했지만 ' + n + '명만 모집합니다.' + evening,
      '아침에는 ' + n + '명을 모집합니다. 이번 학기에 25명을 모집하면 지난 학기와 같은 수가 됩니다.' + evening,
      previous + '이번 학기에는 ' + n + '명을, 저녁에는 이번 학기에 20명을 모집합니다.',
      previous + '이번 학기에는 ' + (correct ? 25 : 40) + '명을 모집하는 대신, ' + n + '명을 모집합니다.' + evening,
      previous + '올해는 ' + n + '명 모집합니다.' + evening,
    ]) {
      const result = say(text);
      assert.equal(result.verdict, correct ? 'pass' : 'note', text);
      assert.equal(result.sure, correct, text);
    }
  }
  const rows = '아침에는 40명, 저녁에는 20명을 모집합니다. 이번 학기에는 모두 ';
  assert.equal(say(rows + '60명을 모집합니다.').sure, true);
  assert.equal(say(rows + '65명을 모집합니다.').verdict, 'note');
  assert.equal(say(rows + '60개를 모집합니다.').verdict, 'note');
  const wrongBase = '아침에는 40명을 모집합니다. 이번 학기에 20명을 모집하면 지난 학기와 같은 수가 됩니다.';
  assert.equal(say(wrongBase + evening).verdict, 'note');
});

test('U15 측정 B에서 제안한 모집 수량과 계획 전에 실제였던 출발값을 보존한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = transcript => judgeLine(spec, {transcript});
  const tail = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  for (const [make, correct, wrong] of [
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련할 수 있습니다.', 20, 25],
    [n => '아침에는 ' + n + '명을 모집하면 됩니다.' + tail, 40, 25],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 그래서 다른 해와 달리 저희는 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 25명을 모집하려고 했지만 신청자가 늘어 ' + n + '명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 지난 학기 ' + n + '명에서 40명으로 늘리려 했지만 40명만 모집합니다.' + tail, 25, 30],
  ]) {
    assert.equal(say(make(correct)).sure, true, make(correct));
    assert.equal(say(make(wrong)).verdict, 'note', make(wrong));
  }
  assert.equal(say('아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 동아리는 이번 학기에는 20명을 모집합니다.' + tail).sure, true);
});

test('U15 측정 B의 과거 모집·공유 조건·폐기된 계획은 실제로 선택한 수량을 대신할 수 없다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = body => judgeLine(spec, {transcript: body + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const hypothetical = '아침에는 지난 학기 25명에서 40명이 되게 늘려 보려 했지만, 이번 학기에 25명을 모집하면 지난 학기와 같은 수가 됩니다.';
  assert.equal(say(hypothetical + evening).verdict, 'note');
  for (const n of [40, 25]) {
    const correct = n === 40;
    for (const body of [
      '아침에는 지난 학기에 25명에서 40명으로 늘었지만, 이번 학기에는 ' + n + '명을 뽑겠습니다.' + evening,
      hypothetical + ' 아침에는 ' + n + '명을 모집합니다.' + evening,
      '아침에는 이번 학기에 40명을 모집하면 시식 자리가 넉넉해서 더 모집하려 했지만, ' + n + '명을 모집합니다.' + evening,
      '아침에는 25명을 모집했던 지난 학기와 달리 이번 학기에 ' + n + '명을 모집합니다.' + evening,
      '아침에는 ' + n + '명을 모집합니다.' + evening + ' 만약 아침에 25명을, 저녁에 20명을 모집하면 첫 수업 전 자리가 부족합니다.',
    ]) {
      const result = say(body);
      assert.equal(result.sure, correct, body);
      assert.equal(result.verdict, correct ? 'pass' : 'note', body);
    }
  }
  assert.equal(say('아침에는 30명을 모집했던 지난 학기와 달리 이번 학기에 40명을 모집합니다.' + evening).verdict, 'note');
});

test('U15 측정 B에서 앞에 확정한 모집 수는 뒤의 미실현 계획과 예시를 말한 뒤에도 남는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = transcript => judgeLine(spec, {transcript});
  const tail = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  for (const [make, correct, wrong] of [
    [n => '아침에는 ' + n + '명을 모집하는데, 원래는 25명만 모집하려 했지만 신청자가 늘었습니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다 원래는 25명만 모집하려 했지만 신청자가 늘었습니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다 처음에는 모집 인원을 조정하려고 했지만 신청서에는 이 인원을 그대로 쓰겠습니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 예를 들어 이번 학기에 25명을 모집하면 지난 학기와 같은 수가 되고, 시식 자리를 더 마련할 수 있을지 모릅니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집한 지난 학기와 달리 이번 학기에 40명을 모집합니다.' + tail, 25, 30],
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련하는 게 가능합니다.', 20, 25],
  ]) {
    assert.equal(say(make(correct)).sure, true, make(correct));
    assert.equal(say(make(wrong)).verdict, 'note', make(wrong));
  }
  const other = '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 학과 행사에서는 이번 학기에는 20명을 모집합니다.';
  assert.equal(say(other + tail).sure, true);
});

test('U15 측정 B에서 확정한 수·초안·예시·다른 주체를 같은 자료의 반대값과 대조한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const tail = ' 저녁에는 20명을 모집합니다.' + purpose;
  const say = transcript => judgeLine(spec, {transcript});
  const change = '아침에는 지난 학기 25명에서 40명으로 늘었습니다. ';
  for (const [make, correct, wrong] of [
    [n => change + '다른 학기와 비교하면 저희는 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 25명을 모집합니다 이건 초안에 쓴 내용이고 원래는 그대로 제출하려고 했지만 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 25명을 모집합니다. 이건 초안입니다. 실제로 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 됩니다 실제로 몇 명이 올지 모릅니다.' + purpose, 20, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 이번 학기에 25명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련하는 게 가능하지 않습니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집한다 처음에는 모집 인원을 조정하려고 했지만 신청서에는 이 인원을 그대로 쓰겠습니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 예를 들면 이번 학기에 25명을 모집하면 지난 학기와 같은 수가 되고, 시식 자리를 더 마련할 수 있을지는 모릅니다.' + tail, 40, 25],
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련하는 것도 가능합니다.', 20, 25],
  ]) {
    assert.equal(say(make(correct)).sure, true, make(correct));
    assert.equal(say(make(wrong)).verdict, 'note', make(wrong));
  }
  assert.equal(say(change + '다른 대학의 한국어 동아리 행사에서는 이번 학기에는 20명을 모집합니다.' + tail).sure, true);
});

test('U15 측정 B에서 초안 인용이나 앞 조건이 별도로 밝힌 모집 인원을 지우지 않는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const tail = ' 저녁에는 20명을 모집합니다.' + purpose;
  for (const [make, correct, wrong] of [
    [n => '아침에는 ' + n + '명을 모집합니다. 이 인원은 초안에 적은 것과 같습니다.' + tail, 40, 25],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 이번 학기에는 ' + n + '명을 모집합니다. 이 인원은 초안에 적은 것과 같습니다.' + tail, 40, 25],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 학기와 비교했을 때 저희 동아리는 이번 학기에 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 학교 행사와는 별개로 저희 동아리는 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련할 수 있을 것으로 생각합니다.', 20, 25],
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련할 수 있으므로 이 인원으로 정했습니다.', 20, 25],
    [n => '아침에는 25명을 모집하면 자리가 모자라서 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 25],
  ]) {
    assert.equal(judgeLine(spec, {transcript: make(correct)}).sure, true, make(correct));
    assert.equal(judgeLine(spec, {transcript: make(wrong)}).verdict, 'note', make(wrong));
  }
  const actual = '아침에는 40명을 모집합니다. 이번 학기에 25명을 모집하면 자리가 모자라겠지만 실제 계획은 신청자가 많은 시간에 시식 자리를 더 ';
  assert.equal(judgeLine(spec, {transcript: actual + '마련하지 않는 것입니다. 저녁에는 20명을 모집합니다.'}).sure, false);
  assert.equal(judgeLine(spec, {transcript: actual + '마련하는 것입니다. 저녁에는 20명을 모집합니다.'}).sure, true);
  const outside = '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 대학이 주최해서 여는 한국어 동아리 행사에서는 이번 학기에는 20명을 모집합니다.';
  assert.equal(judgeLine(spec, {transcript: outside + tail}).sure, true);
});

test('U15 측정 B에서 미정인 인원은 실제 확정한 뒤에만 인정하고, 가정에 딸린 설명과 실제 목적을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const tail = ' 저녁에는 20명을 모집합니다.' + purpose;
  const say = transcript => judgeLine(spec, {transcript});
  for (const n of [25, 40]) {
    assert.equal(say('아침에는 ' + n + '명을 모집합니다. 이 인원은 초안에만 적어 두었습니다. 최종 모집 인원은 아직 미정입니다.' + tail).verdict, 'note');
    assert.equal(say('아침에는 ' + n + '명을, 저녁에는 20명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련할 수 있을지는 아직 모릅니다. 모집 인원은 아직 미정입니다.').verdict, 'note');
  }
  const draft = '아침에는 25명을 초안에만 적어 두었고 최종 모집 인원은 한때 미정이었지만 ';
  for (const [make, correct, wrong] of [
    [n => draft + n + '명을 모집합니다.' + tail, 40, 25],
    [n => draft + n + '명으로 확정했습니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 이번 학기에 25명을 모집하면 자리가 모자라서, 신청자가 많은 시간에도 시식 자리를 줄일 수밖에 없습니다.' + tail, 40, 25],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 행사 일정도 참고해서 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 실제로 몇 명이 올지는 모르지만 신청자가 많은 시간에 시식 자리를 더 마련할 수 있습니다. 그래서 이 인원으로 정했습니다.', 20, 25],
    [n => '아침에는 지난 학기 25명에서 ' + n + '명으로 늘었습니다. 다른 대학이 우리 동아리를 초대한 행사에서는 이번 학기에는 20명을 모집합니다.' + tail, 40, 30],
  ]) {
    assert.equal(say(make(correct)).sure, true, make(correct));
    assert.equal(say(make(wrong)).verdict, 'note', make(wrong));
  }
  const plan = '아침에는 40명을 모집합니다. 이번 학기에 25명을 모집하면 자리가 모자랄 것 같고 실제 계획은 신청자가 많은 시간에 시식 자리를 더 ';
  assert.equal(say(plan + '마련하지 않는 것입니다. 저녁에는 20명을 모집합니다.').sure, false);
  assert.equal(say(plan + '마련하는 것입니다. 저녁에는 20명을 모집합니다.').sure, true);
});

test('U15 측정 B에서 미정 상태의 시기와 행을 확인하고 초안 뒤의 실제 확정을 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = transcript => judgeLine(spec, {transcript});
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const evening = ' 저녁에는 20명을 모집합니다.' + purpose;
  const draft = '아침에는 40명을 모집합니다. 이 인원은 초안에만 적어 두었습니다. ';
  for (const [make, correct, wrong] of [
    [n => '아침에는 ' + n + '명, 저녁에는 20명을 모집합니다. 다음 학기 모집 인원은 아직 미정입니다.' + purpose, 40, 25],
    [n => '모집 인원은 미정이었습니다. 지금은 아침에는 ' + n + '명을, 저녁에는 20명을 확정했습니다.' + purpose, 40, 25],
    [n => '모집 인원은 아직 논의 중입니다. 지금은 아침에는 40명을, 저녁에는 ' + n + '명을 확정했습니다.' + purpose, 20, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 처음에는 모집 인원이 미정이었지만 지난 학기 신청자를 보고 정했습니다.' + evening, 40, 25],
    [n => draft + '이제 ' + n + '명으로 확정했습니다.' + evening, 40, 25],
  ]) {
    assert.equal(say(make(correct)).sure, true, make(correct));
    assert.equal(say(make(wrong)).verdict, 'note', make(wrong));
  }
  for (const text of [draft + evening, draft + '최종 모집 인원은 논의 중입니다.' + evening,
    '아침에는 40명, 저녁에는 20명을 모집합니다. 이번 학기 모집 인원은 아직 미정입니다.' + purpose,
    '아침에는 40명을, 저녁에는 20명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련할 수 있을지는 장담하기 어렵습니다. 모집 인원은 아직 논의 중입니다.']) {
    assert.equal(say(text).verdict, 'note', text);
  }
});

test('U15 측정 B에서 목표 행동의 부정과 그 행동을 꾸미는 이유를 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = transcript => judgeLine(spec, {transcript});
  const offer = n => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 ';
  for (const outcome of [
    '신청자가 많은 시간에도 시식 자리가 모자라지 않게 시식 자리를 더 마련할 수 있습니다.',
    '신청자가 많은 시간에도 시식 자리가 부족하지 않도록 시식 자리를 더 마련할 수 있습니다.',
    '실제로 몇 명이 올지는 모르는데 신청자가 많은 시간에 시식 자리를 더 마련할 수 있습니다. 그래서 이 인원으로 정했습니다.',
    '신청자가 많은 시간에 시식 자리를 더 마련할 수 있지만 준비 시간이 더 필요합니다. 그래서 이 인원으로 정했습니다.',
  ]) {
    assert.equal(say(offer(20) + outcome).sure, true, outcome);
    assert.equal(say(offer(25) + outcome).verdict, 'note', outcome);
  }
  assert.equal(say(offer(20) + '신청자가 많은 시간에도 시식 자리가 모자라지 않게 시식 자리를 더 마련할 수 없습니다.').sure, false);
  const plan = '아침에는 40명을 모집합니다. 이번 학기에 25명을 모집하면 자리가 모자라겠지만 저희 계획은 신청자가 많은 시간에 시식 자리를 더 ';
  assert.equal(say(plan + '마련하지 않는 것입니다. 저녁에는 20명을 모집합니다.').sure, false);
  assert.equal(say(plan + '마련하는 것입니다. 저녁에는 20명을 모집합니다.').sure, true);
});

test('U15 측정 B에서 운영진이 참고한 타 행사와 독립된 외부 행사의 모집 인원을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = transcript => judgeLine(spec, {transcript});
  const table = n => '아침에는 지난 학기 25명에서 ' + n + '명으로 늘었습니다. ';
  const tail = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const ourCount = n => table(40) + '다른 행사 일정도 참고해 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail;
  assert.equal(say(ourCount(40)).sure, true);
  assert.equal(say(ourCount(20)).verdict, 'note');
  const other = '다른 대학이 저희 동아리와 별도로 여는 행사에서는 이번 학기에는 20명을 모집합니다.';
  assert.equal(say(table(40) + other + tail).sure, true);
  assert.equal(say(table(20) + other + tail).verdict, 'note');
});

test('U15 측정 B에서 초안에 적은 수와 초안에서 확정한 수가 어느 모집 인원을 가리키는지 확인한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const tail = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = (number, detail) => judgeLine(spec, {transcript: '아침에는 ' + number + '명을 모집합니다. ' + detail + tail});
  for (const detail of [
    '처음에는 30명을 초안에만 적어 두었습니다.',
    '처음에는 30개를 초안에만 적어 두었습니다.',
    '이 인원은 초안에만 적어 두었다가 확정한 수입니다.',
    '이 인원은 초안에만 적어 두었다가, 확정한 수입니다.',
    '이 인원은 초안에만 있던 숫자였지만 그대로 확정했습니다.',
    '이 인원은 초안에만 있던 숫자였지만 지금은 확정했습니다.',
    '이 인원은 초안에만 있던 숫자였지만 오늘 확정했습니다.',
    '이 인원은 초안에만 있던 숫자였지만 방금 확정했습니다.',
    '이 인원은 초안에만 있던 숫자였지만 공식적으로 확정했습니다.',
    '이 인원은 초안에만 있던 숫자였지만 정식으로 확정했습니다.',
    '그 인원은 초안에만 있는 수가 아니라 최종 확정한 수입니다.',
    '그 인원은 초안에만 적어 둔 것이 아니라 최종 확정한 수입니다.',
    '그 인원은 초안에만 적어 둔 게 아니라 최종 확정한 수입니다.',
    '이 인원은 초안에만 적어 두었습니다. 그 인원으로 확정했습니다.',
  ]) {
    assert.equal(say(40, detail).sure, true, detail);
    assert.equal(say(25, detail).verdict, 'note', detail);
  }
  assert.equal(say(40, '이 인원은 초안에만 적어 두었습니다.').verdict, 'note');
  assert.equal(say(40, '이 인원은 초안에만 있는 숫자입니다.').verdict, 'note');
  assert.equal(say(40, '이 인원은 초안에만 적어 두었다가 확정한 수는 아닙니다.').verdict, 'note');
  for (const detail of ['아니, 40명을 초안에만 적어 두었습니다.', '사실 마흔 명을 초안에만 적어 두었습니다.']) {
    assert.equal(say(40, detail).verdict, 'note', detail);
  }
  for (const detail of ['처음에는 40명을 초안에만 적어 두었습니다.', '지난 학기에는 40명을 초안에만 적어 두었습니다.', '지난달에는 40명을 초안에만 적어 두었습니다.',
    '예전에는 40명을 초안에만 적어 두었습니다.', '어제는 40명을 초안에만 적어 두었습니다.',
    '다른 동아리에서는 사실 40명을 초안에만 적어 두었습니다.', '아니, 40개를 초안에만 적어 두었습니다.']) {
    assert.equal(say(40, detail).sure, true, detail);
  }
  assert.equal(say(25, '아니, 아침에는 25명을 초안에만 적어 두었습니다. 지금은 아침에는 40명을 모집합니다.').sure, true);
  assert.equal(say(40, '아니, 아침에는 40명을 초안에만 적어 두었습니다. 지금은 아침에는 25명을 모집합니다.').verdict, 'note');
  assert.equal(say(40, '40명을 초안에만 적어 두었다가 그대로 확정했습니다.').sure, true);
  assert.equal(say(40, '25명을 초안에만 적어 두었다가 그대로 확정했습니다.').verdict, 'note');
  const ours = n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 대학이 아닌 저희 국문학과 동아리는 이번 학기에는 ' + n + '명을 모집합니다.' + tail;
  assert.equal(judgeLine(spec, {transcript: ours(40)}).sure, true);
  assert.equal(judgeLine(spec, {transcript: ours(20)}).verdict, 'note');
});

test('판정기와 원고 검사가 조건형 허용 대사의 목적 동사와 보조 용언을 함께 읽는다', async () => {
  const { checkSpec, judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const offer = (n, verb) => '아침에는 40명을, 저녁에는 ' + n + '명을 모집하면 신청자가 많은 시간에 시식 자리를 더 ' + verb + ' 수 있습니다.';
  const variants = ['마련할', '마련해 드릴'].map(verb => offer(20, verb));
  const extended = {...spec, variants: [...spec.variants, ...variants]};
  assert.deepEqual(checkSpec(extended), []);
  for (const verb of ['마련할', '마련해 드릴']) {
    assert.equal(judgeLine(extended, {transcript: offer(20, verb)}).sure, true);
    assert.equal(judgeLine(extended, {transcript: offer(25, verb)}).verdict, 'note');
  }
  assert.ok(checkSpec({...spec, variants: [offer(25, '마련해 드릴')]}).length > 0);
});

test('U15 측정 B에서 두 행이 공유하는 결정과 모집 목적을 확인한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = transcript => judgeLine(spec, {transcript});
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const tail = ' 저녁에는 20명을 모집합니다.' + purpose;
  for (const [make, correct, wrong] of [
    [n => '모집 인원은 미정입니다. 확인해 보니 아침에는 40명으로, 저녁에는 ' + n + '명으로 확정했습니다.' + purpose, 20, 25],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 행사 일정을 반영한 결과 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 행사 일정을 반영한 뒤 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 행사 일정을 반영한 이후 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 행사 일정을 반영한 다음에 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 행사 일정을 반영한 직후 시식 운영진은 이번 학기에는 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 학과 학생이 저희 동아리에 신청하는 저희 시식 행사에서는 올해 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 학과 학생이 저희 동아리에 신청하는 시식 행사에서는 올해 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 지난 학기 25명에서 40명으로 늘었습니다. 다른 학과 학생이 저희 동아리에 신청한 시식 행사에서는 올해 ' + n + '명을 모집합니다.' + tail, 40, 20],
    [n => '아침에는 ' + n + '명을 모집합니다. 다른 대학이 저희 동아리에 신청하는 학생을 초대한 행사에서는 올해 20명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 다른 대학이 저희 동아리도 초대한 행사에서는 이번 학기에는 20명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명을 모집합니다. 다른 대학이 저희 동아리까지 초대한 행사에서는 이번 학기에는 20명을 모집합니다.' + tail, 40, 25],
    [n => '아침에는 ' + n + '명으로 늘려 모집합니다.' + tail, 40, 25],
  ]) {
    assert.equal(say(make(correct)).sure, true, make(correct));
    assert.equal(say(make(wrong)).verdict, 'note', make(wrong));
  }
  const proposal = '아침에는 40명을, 저녁에는 20명을 모집하면 신청자가 많은 시간에 시식 자리를 더 마련할 수 있습니다.';
  assert.equal(say(proposal).sure, true);
  assert.equal(say(proposal + ' 실제 모집 인원은 나중에 정하겠습니다.').verdict, 'note');
  assert.equal(say(proposal + ' 실제 모집 인원은 다음에 정하겠습니다.').verdict, 'note');
  assert.equal(say(proposal + ' 실제 모집 인원은 다음에 정할 예정입니다.').verdict, 'note');
  assert.equal(say(proposal + ' 실제 모집 인원은 아직 결정 전입니다.').verdict, 'note');
  assert.equal(say(proposal + ' 실제 모집 인원은 아직 미확정입니다.').verdict, 'note');
  const reason = '아침에는 40명, 저녁에는 20명을 모집합니다. 아침에 25명을 모집하면 자리가 모자라겠지만 신청자가 많은 시간에 시식 자리를 더 마련하려고 이 인원을 정한 ';
  assert.equal(say(reason + '것입니다.').sure, true);
  assert.equal(say(reason + '것은 아닙니다.').sure, false);
  const relative = reason.replace('이 인원을 정한 ', '정한 인원');
  assert.equal(say(relative + '입니다.').sure, true);
  assert.equal(say(relative + '은 아닙니다.').sure, false);
  assert.equal(say(reason.replace('이 인원을 정한 ', '정한 ') + '건 아닙니다.').sure, false);
});

test('두 행을 말한 뒤의 모집 수량 정정은 행 이름이나 유일하게 일치하는 현재 수를 따른다', async () => {
  const { checkSpec, judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const statement = '아침에는 40명을, 저녁에는 20명을 모집합니다. ';
  const say = detail => judgeLine(spec, {transcript: statement + detail + purpose});
  for (const [amount, row] of [['마흔 명', '아침 … 40명'], ['스무 명', '저녁 … 20명']]) {
    const result = say('아니, ' + amount + '을 초안에만 적어 두었습니다.');
    assert.equal(result.verdict, 'note');
    assert.equal(result.note.word, row);
  }
  const withdrawn = '아니, 40명을 초안에만 적어 두었습니다. ';
  assert.equal(say(withdrawn + '지금은 아침에 40명을 모집합니다.').sure, true);
  assert.equal(say(withdrawn + '지금은 저녁에 20명을 모집합니다.').note.word, '아침 … 40명');
  assert.equal(say(withdrawn + '그 인원으로 확정했습니다.').sure, true);
  assert.equal(say('저녁에는 40명을 초안에만 적어 두었습니다.').sure, true);
  assert.equal(say('아침에는 40명을 초안에만 적어 두었습니다.').note.word, '아침 … 40명');
  assert.equal(say('지난 학기에 40명을 초안에만 적어 두었습니다.').sure, true);
  assert.equal(say('이 인원은 초안에만 적어 두었습니다.').sure, false);

  const equal = {...spec, line: spec.line.replace('20명', '40명'), variants: [], orderedPairs: [['아침', '40명'], ['저녁', '40명']]};
  assert.deepEqual(checkSpec(equal), []);
  const tie = detail => judgeLine(equal, {transcript: statement.replace('20명', '40명') + detail + purpose});
  assert.equal(tie('').sure, true);
  const ambiguous = tie(withdrawn);
  assert.equal(ambiguous.verdict, 'pass');
  assert.equal(ambiguous.sure, false);
  assert.equal(tie('아침에는 40명을 초안에만 적어 두었습니다.').note.word, '아침 … 40명');
  assert.equal(tie(withdrawn + '지금은 아침에는 40명을, 저녁에는 40명을 확정했습니다.').sure, true);
});

test('모집 인원의 서술과 지시어를 같은 진술에 연결하고 확정한 결정의 내용을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = transcript => judgeLine(spec, {transcript: transcript + purpose});
  const morning = '아침 모집 인원은 40명입니다. ';
  assert.equal(say(morning + evening).sure, true);
  assert.equal(say(morning.replace('40명', '25명') + evening).note.word, '아침 … 40명');
  for (const text of [
    '이 인원은 초안에만 있는 수입니다.',
    '그 인원은 초안에만 있는 수가 아니라 제가 잘못 말한 수입니다.',
    '그 인원은 초안에만 있는 수가 아니라 제가 틀리게 말한 수입니다.',
    '이 인원은 초안에만 있던 숫자였지만 줄이기로 결정했습니다.',
    '이 인원은 초안에만 있던 숫자였지만 나머지는 확정했습니다.',
  ]) assert.equal(say(morning + text + evening).note.word, '아침 … 40명', text);
  for (const manner of ['잠정적으로', '임시적으로', '일시적으로', '한시적으로', '임시로']) {
    const text = '이 인원은 초안에만 있던 숫자였지만 ' + manner + ' 확정했습니다.';
    assert.equal(say(morning + text + evening).note.word, '아침 … 40명', text);
  }
  assert.equal(say(morning + '그 인원은 초안에만 있는 수가 아니라 최종 확정한 수입니다.' + evening).sure, true);
  assert.equal(say(morning + '그 인원은 초안에만 있는 수가 아니라 다른 표에서 본 수입니다.' + evening).sure, false);
  assert.equal(say('아침은 40명입니다. 이 인원은 초안에만 있는 수입니다.' + evening).note.word, '아침 … 40명');
  assert.equal(say('아침은 40명입니다.' + evening).sure, true);

  const separate = '아침에는 40명을 모집합니다.' + evening;
  const joint = '아침에는 40명을, 저녁에는 20명을 모집합니다.';
  const withdraw = ' 그 인원은 초안에만 있는 수입니다.';
  const confirm = ' 그 인원은 초안에만 있던 숫자였지만 그대로 확정했습니다.';
  assert.equal(say(separate + withdraw).note.word, '저녁 … 20명');
  assert.equal(say(joint + withdraw).verdict, 'note');
  for (const text of [separate, joint]) {
    assert.equal(say(text + confirm).sure, true);
    assert.equal(say(text.replace('40명', '25명') + confirm).verdict, 'note');
  }
});

test('지난 학기의 모집 인원과 열 이름을 생략한 이번 학기 도착값을 각각 대조한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  const history = '지난 학기 아침 모집 인원은 25명입니다. ';
  const current = '이번 학기에는 아침 40명, 저녁 20명을 모집합니다.';
  assert.equal(say(history + current).sure, true);
  assert.equal(say(history.replace('25명', '30명') + current).verdict, 'note');
  assert.equal(say(history + current.replace('40명', '25명')).verdict, 'note');
  const unmapped = say('40명을 초안에만 적어 두었다가 최종 확정했습니다. ' + current);
  assert.equal(unmapped.verdict, 'pass');
  assert.equal(unmapped.sure, false);
  const both = '지난 학기에는 아침 25명입니다. 같은 학기 저녁은 25명입니다. ';
  for (const reference of ['같은 학기 저녁은', '그 학기 저녁은', '그 학기 저녁 모집 인원은']) {
    const first = both.replace('같은 학기 저녁은', reference);
    assert.equal(say(first + current).sure, true, first);
    assert.equal(say(first.replace(reference + ' 25명', reference + ' 20명') + current).verdict, 'note', first);
  }
  assert.equal(say(both + current.replace('40명', '25명')).verdict, 'note');
});

test('명시한 자기 정정은 같은 행의 직전 모집 수량에만 적용한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  const corrected = '아침은 25명입니다. 정정하겠습니다. 아침은 40명입니다. 저녁은 20명입니다.';
  assert.equal(say(corrected).verdict, 'pass');
  assert.equal(say(corrected).sure, false);
  assert.equal(say(corrected.replace('저녁은 20명입니다.', '저녁에는 20명을 모집합니다.')).sure, true);
  const joint = '아침은 25명입니다. 아니, 아침에는 40명, 저녁에는 20명을 모집합니다.';
  for (const marker of ['아니, ', '아니 ', '아니,']) {
    const text = joint.replace('아니, ', marker);
    assert.equal(say(text).sure, true, text);
    assert.equal(say(text.replace('40명', '30명')).verdict, 'note', text);
  }
  assert.equal(say(joint.replace('. 아니, ', ' 아니 ')).sure, true);
  for (const marker of ['아니, ', '아니 ', '']) {
    for (const uncertain of ['40명을 모집합니까?', '40명을 모집할 것 같습니다.']) {
      const text = '아침은 25명입니다. ' + marker + '아침에는 ' + uncertain + ' 저녁에는 20명을 모집합니다.';
      assert.equal(say(text).note.word, '아침 … 40명', text);
    }
  }
  for (const text of [
    corrected.replace('정정하겠습니다. ', ''),
    corrected.replace('정정하겠습니다.', '정정하지 않겠습니다.'),
    corrected.replace('아침은 40명', '저녁은 20명'),
    corrected.replace('아침은 40명', '아침은 40개'),
    corrected.replace('아침은 40명입니다.', '지난 학기 아침은 25명입니다.'),
    corrected.replace('아침은 40명입니다.', '아침에 40명을 모집할지 다음에 정하겠습니다.'),
    corrected.replace('아침은 40명입니다.', '아침에는 40명을 모집합니까?'),
    corrected.replace('아침은 40명입니다.', '아침에는 40명을 모집합니까'),
    corrected.replace('아침은 40명입니다.', '아침에는 40명을 모집할 것 같습니다.'),
  ]) assert.equal(say(text).verdict, 'note', text);
  assert.equal(say(corrected.replace('아침은 40명입니다.', '아침에 40명을 모집할 예정입니다.')).sure, true);
  const actual = '아침에는 40명을, 저녁에는 20명을 모집합니다. ';
  assert.equal(say(actual + '모집 인원은 미확정 상태가 아닙니다.').sure, true);
  assert.equal(say(actual + '모집 인원은 미확정이 아닙니다.').sure, true);
  assert.equal(say(actual + '모집 인원은 미확정 상태입니다.').verdict, 'note');
  for (const denial of ['미확정이 아니라 확정된 인원입니다.', '미확정이 아니라 최종 확정한 인원입니다.', '미확정이 아닌 확정된 인원입니다.',
    '미확정이 아닌 상태입니다.', '미확정이 아니고 확정했습니다.',
    '미정은 아니지만 세부 사항을 확인합니다.', '미확정이 아니었습니다.', '미확정 아닌 상태입니다.']) {
    assert.equal(say(actual + '모집 인원은 ' + denial).sure, true, denial);
  }
});

test('공동 서술어로 두 모집 수를 정정하거나 한 행만 정정할 때 마지막에 확정한 값을 반영한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  const joint = '아침에는 25명, 저녁에는 25명을 모집합니다. 정정하겠습니다. ';
  assert.equal(say(joint + '아침에는 40명, 저녁에는 20명을 모집합니다.').sure, true);
  assert.equal(say(joint + '아침에는 40명, 저녁에는 25명을 모집합니다.').note.word, '저녁 … 20명');
  assert.equal(say(joint + '아침에는 40명을 모집합니다.').note.word, '저녁 … 20명');
  const evening = '아침에는 40명, 저녁에는 25명을 모집합니다. 아니, 저녁에는 20명을 모집합니다.';
  assert.equal(say(evening).sure, true);
  assert.equal(say(evening.replace('40명', '25명')).note.word, '아침 … 40명');
  assert.equal(say(evening.replace('저녁에는 20명', '저녁에는 30명')).note.word, '저녁 … 20명');
  assert.equal(say(evening.replace('40명, 저녁', '40명을 모집합니다. 저녁')).sure, true);
  const twice = '아침은 25명입니다. 아니, 아침은 30명입니다. 아니, 아침은 40명입니다.';
  const tail = ' 저녁에는 20명을 모집합니다.';
  assert.equal(say(twice + tail).sure, true);
  assert.equal(say(twice + ' 최종 모집 인원은 아직 미정입니다.' + tail).verdict, 'note');
});

test('정정한 수는 확정한 술어로 뒷받침하고 철회한 수는 해당 행을 다시 확정할 때 회복한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = text => judgeLine(spec, {transcript: text + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const evening = ' 저녁에는 20명을 모집합니다.';
  for (const marker of ['아니 ', '아니, ', '']) {
    for (const predicate of ['모집할지도 모릅니다', '모집할지 모릅니다', '모집할 지도 모릅니다', '모집할 듯합니다',
      '모집할 것인지 모르겠습니다', '모집할 수 있겠습니다', '모집할 수 없습니다']) {
      const text = '아침은 25명입니다. ' + marker + '아침에는 40명을 ' + predicate + '.' + evening;
      assert.equal(say(text).note?.word, '아침 … 40명', text);
    }
  }
  for (const retraction of ['아니, 방금 말한 아침 인원은 잘못됐습니다.', '아니, 그건 틀렸습니다.']) {
    const first = '아침은 40명입니다. ' + retraction;
    assert.equal(say(first + evening).note?.word, '아침 … 40명', first);
    for (const predicate of ['모집합니까?', '모집할 것 같습니다.', '모집할지도 모릅니다.', '모집할 수 없습니다.']) {
      for (const value of [30, 40]) {
        const text = first + ' 아침에는 ' + value + '명을 ' + predicate + evening;
        assert.equal(say(text).note?.word, '아침 … 40명', text);
      }
    }
    assert.equal(say(first + ' 아침에는 40명을 모집합니다.' + evening).sure, true);
    assert.equal(say(first + ' 아침에는 30명을 모집합니다.' + evening).note?.word, '아침 … 40명');
  }
  const group = '아침에는 25명, 저녁에는 25명을 모집합니다. 정정하겠습니다. ';
  for (const connector of ['모집하고 ', '모집하고, ', '모집하며 ', '모집하며, ']) {
    const corrected = group + '아침에는 40명을 ' + connector + '저녁에는 20명을 모집합니다.';
    assert.equal(say(corrected).sure, true, corrected);
    assert.equal(say(corrected.replace('20명을', '25명을')).note?.word, '저녁 … 20명', corrected);
    assert.equal(say(corrected.replace('20명을 모집합니다', '20명을 모집할지도 모릅니다')).verdict, 'note', corrected);
  }
});

test('모집 인원이 미정이라는 말을 부정한 뒤 그 인원을 다시 한정하는지 확인한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = state => judgeLine(spec, {transcript: '아침에는 40명, 저녁에는 20명을 모집합니다. 모집 인원은 ' +
    state + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  for (const tentative of ['잠정', '임시', '일시적', '한시적']) {
    const state = '미정이 아니라 ' + tentative + ' 인원입니다.';
    assert.equal(say(state).sure, false, state);
  }
  for (const state of ['미확정은 아니지만 바뀔 수도 있습니다.', '미확정이 아니고 아직 확정하지 않았습니다.']) {
    assert.equal(say(state).sure, false, state);
  }
  for (const state of ['미정이 아니라 최종 확정한 인원입니다.', '미확정은 아니지만 세부 사항을 확인합니다.',
    '미확정은 아니지만 세부 일정은 바뀔 수도 있습니다.']) {
    assert.equal(say(state).sure, true, state);
  }
});

test('정정·철회·미정 뒤에 실제 결정한 모집 수와 가능성만 말한 수를 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = (text, s = spec) => judgeLine(s, {transcript: text + purpose});
  const prefixes = ['아침은 25명입니다. 아니, ', '아침은 40명입니다. 아니, 그건 틀렸습니다. ',
    '아침은 40명입니다. 그건 틀렸습니다. ', '아침은 40명입니다. 아침 모집 인원은 아직 미정입니다. '];
  for (const prefix of prefixes) {
    for (const pred of ['모집하기로 했습니다.', '모집하기로 결정했습니다.', '모집하기로 확정했습니다.', '모집하기로 정했습니다.',
      '모집하기로 최종 정했습니다.', '모집하기로 이미 확정했습니다.', '모집하기로 방금 확정했습니다.', '모집하게 되었습니다.', '모집하게 됐습니다.',
      '모집하기로 다시 정했습니다.', '모집하기로 어제 확정했습니다.', '모집하기로 회의에서 결정했습니다.', '모집하기로 지난 회의에서 결정했습니다.',
      '모집하기로 지난번 회의에서 결정했습니다.', '모집하기로 지난번 운영진 회의에서 결정했습니다.', '모집하기로 지난주 회의에서 결정했습니다.',
      '모집할 예정입니다.', '모집할 겁니다.', '모집할 것입니다.', '모집하지만,', '모집하는데,']) {
      const text = prefix + '아침에는 40명을 ' + pred + evening;
      assert.equal(say(text).sure, true, text);
      assert.equal(say(text.replace('40명을', '30명을')).note?.word, '아침 … 40명', text);
    }
    for (const pred of ['모집할지도 모릅니다.', '모집할 것 같습니다.', '모집할 겁니까?', '모집하기로 했습니까?',
      '모집하기로 했습니다?', '모집할 수 없습니다.', '모집하기로 대략적으로 정했습니다.', '모집하기로 개략적으로 정했습니다.', '모집하기로 잠정적으로 정했습니다.']) {
      const text = prefix + '아침에는 40명을 ' + pred + evening;
      assert.equal(say(text).note?.word, '아침 … 40명', text);
    }
    const polite = prefix + '아침에는 40명을 모집할게요.' + evening;
    assert.equal(say(polite).note?.kind, 'ending', polite);
    assert.equal(say(polite, {...spec, ending: ['formal', 'polite']}).sure, true, polite);
  }
  for (const value of [30, 40]) {
    const text = prefixes[0] + '아마 아침에는 ' + value + '명을 모집합니다.' + evening;
    assert.equal(say(text).note?.word, '아침 … 40명', text);
  }
  const indirect = say('아침은 40명입니다. 아니, 아침에는 40명을 모집한답니다.' + evening);
  assert.equal(indirect.verdict, 'pass');
  assert.equal(indirect.sure, false);
  const joint = '아침에는 25명, 저녁에는 25명을 모집합니다. 정정하겠습니다. 아침에는 40명을 ';
  for (const [link, last] of [['모집하고요', evening], ['모집하기로 했고', ' 저녁에는 20명을 모집하기로 했습니다.'],
    ['모집할 거고', ' 저녁에는 20명을 모집할 겁니다.'], ['모집할 거고', ' 신청이 적은 저녁에는 20명을 모집할 겁니다.'],
    ['모집할 거고', ' 비교적 인기가 적은 저녁에는 20명을 모집할 겁니다.']]) {
    for (const comma of [',', '']) {
      assert.equal(say(joint + link + comma + last).sure, true);
      assert.equal(say(joint + link + comma + last.replace('20명', '25명')).note?.word, '저녁 … 20명');
    }
  }
});

test('초안과 과거의 수를 철회하거나 이후의 변경 가능성을 말해도 이번에 확정한 수는 유지한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const current = '아침에는 40명, 저녁에는 20명을 모집합니다. ';
  const settled = '아침에는 40명, 저녁에는 20명으로 확정했습니다. ';
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  for (const rest of ['초안에 적힌 인원은 틀렸습니다.', '초안에 적은 인원은 틀렸습니다.', '초안에 쓴 인원은 틀렸습니다.',
    '초안에 적어 둔 인원은 틀렸습니다.', '초안에 써 둔 인원은 틀렸습니다.', '어제 말씀드린 인원은 잘못됐습니다.', '어제 제가 말씀드린 인원은 틀렸습니다.',
    '어제 제가 직접 말씀드린 인원은 틀렸습니다.',
    '어제 말한 인원은 잘못됐습니다.', '예전에 말한 인원은 잘못됐습니다.', '지난 학기에 말한 인원은 잘못됐습니다.',
    '지난 학기 모집 인원은 미확정은 아니지만 바뀔 수도 있었습니다.', '처음에는 모집 인원은 미확정은 아니지만 바뀔 수도 있었습니다.',
    '모집 인원은 미확정은 아니지만 나중에 바뀔 수도 있습니다.', '모집 인원은 미확정은 아니지만 다음 학기에는 바뀔 수도 있습니다.']) {
    const first = rest.includes('모집 인원') ? settled : current;
    assert.equal(say(first + rest).sure, true, rest);
    assert.equal(say(first.replace('40명', '25명') + rest).verdict, 'note', rest);
  }
  assert.equal(say(current + '방금 말한 인원은 잘못됐습니다.').verdict, 'note');
  assert.equal(say(current + '모집 인원은 미확정은 아니지만 바뀔 수도 있습니다.').sure, false);
  assert.equal(say('아침은 40명입니다. 그건 틀렸습니다. 아침에는 30명을 모집합니까? 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  assert.equal(say('아침은 40명입니다. 별도 행사 안내에 착오가 있었습니다. 그건 틀렸습니다. 저녁에는 20명을 모집합니다.').sure, true);
});

test('모집 수에 붙은 추측·검토와 다른 절에서 말한 이유·예산을 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  const corrected = '아침은 25명입니다. 아니, 아침에는 40명을 ';
  for (const pred of ['모집합니다', '모집할 겁니다', '모집하기로 했습니다']) {
    assert.equal(say(corrected + pred + '.' + evening).sure, true);
    for (const hedge of ['아마', '아마도', '어쩌면']) {
      for (const pause of [', ', ' ']) {
        const text = corrected + pred + pause + hedge + '.' + evening;
        assert.equal(say(text).note?.word, '아침 … 40명', text);
      }
    }
  }
  for (const [statement, decided] of [
    ['모집하지만 그 수는 아직 검토 중입니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하는데 아직 초안에 적힌 수입니다.', '모집하는데 최종 확정한 수입니다.'],
    ['모집하지만 그 수는 아직 논의 중입니다.', '모집하지만 예산은 아직 논의 중입니다.'],
    ['모집하지만 그 수는 아직 미정입니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하지만 그 인원을 아직 검토하고 있습니다.', '모집하지만 그 인원을 최종 확정했습니다.'],
    ['모집하지만 그 인원을 아직도 검토하고 있습니다.', '모집하지만 그 인원을 최종 확정했습니다.'],
    ['모집하지만 그 인원을 아직 검토하는 중입니다.', '모집하지만 그 인원을 최종 확정했습니다.'],
    ['모집하지만 그 인원을 지금도 검토하고 있습니다.', '모집하지만 별개 예산을 지금도 검토하고 있습니다.'],
    ['모집하지만 그 인원을 계속 검토하고 있습니다.', '모집하지만 별개 예산을 계속 검토하고 있습니다.'],
    ['모집하지만 그 수는 아직 확정하지 않았습니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하지만 그 인원은 아직 결정이 안 됐습니다.', '모집하지만 그 인원은 이미 결정됐습니다.'],
    ['모집하지만 그 인원은 아직 결정하지 못했습니다.', '모집하지만 그 인원은 이미 최종 결정했습니다.'],
    ['모집하지만 그 인원은 아직 결정이 나지 않았습니다.', '모집하지만 그 인원은 지금 바로 확정합니다.'],
    ['모집하지만 그 인원은 아직 확정 전이라 신청서에 임시로 기입합니다.', '모집하지만 그 인원은 이미 확정해서 신청서에 그대로 기입합니다.'],
    ['모집하지만 그 수는 아직 확실하지 않습니다.', '모집하지만 그 수는 확정됐습니다.'],
    ['모집하지만 그 인원은 다음 주에 확정합니다.', '모집하지만 그 인원은 오늘 확정했습니다.'],
    ['모집하지만 그 인원은 다음 주에야 확정합니다.', '모집하지만 그 인원은 지난주에 확정했습니다.'],
    ['모집하지만 그 인원은 이번 주에 확정합니다.', '모집하지만 그 인원은 이번 주에 확정했습니다.'],
    ['모집하지만 그 인원은 월말에 확정합니다.', '모집하지만 그 인원은 월말에 확정했습니다.'],
    ['모집하지만 그 인원은 금요일 오후에 확정합니다.', '모집하지만 그 인원은 금요일 오후에 확정했습니다.'],
    ['모집하지만 그 인원은 곧 확정합니다.', '모집하지만 그 인원은 이 자리에서 확정합니다.'],
    ['모집하지만 그 인원은 다음 주에 가서야 확정합니다.', '모집하지만 그 인원은 이미 최종 확정했습니다.'],
    ['모집하지만 그 인원은 다음 회의에서 확정합니다.', '모집하지만 그 인원은 지난 회의에서 확정했습니다.'],
    ['모집하지만 그 인원은 다음 운영진 상담에서 확정합니다.', '모집하지만 그 인원은 운영진 상담에서 확정했습니다.'],
    ['모집하지만 그 인원은 금요일에 확정합니다.', '모집하지만 그 인원은 금요일에 확정했습니다.'],
    ['모집하는데 아직 초안에 써 둔 수입니다.', '모집하는데 최종 확정한 수입니다.'],
    ['모집하지만 그 수는 아직 확정 전입니다.', '모집하지만 다른 행사 규모는 아직 확정 전입니다.'],
    ['모집하지만 그 수는 아직 확정되지 않았습니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하지만 그 수는 아직 정해지지 않았습니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하지만 그 수는 아직 정하지 못했습니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하지만 그 수는 아직 최종 결정하지 못했습니다.', '모집하지만 그 수를 최종 확정했습니다.'],
    ['모집하지만 그 수는 아직 확정 전이기 때문에 신청서에 임시로 기입합니다.', '모집하지만 그 수는 신청서에 기입합니다.'],
  ]) {
    assert.equal(say(corrected + statement + evening).note?.word, '아침 … 40명', statement);
    assert.equal(say(corrected + decided + evening).sure, true, decided);
    assert.equal(say(corrected + statement + ' 지금 아침에는 40명을 모집합니다.' + evening).sure, true);
  }
  for (const reason of ['아마 아침에 신청자가 더 많을 것 같아서', '아마 아침에 신청자가 더 많을 것 같아', '아마 아침에 신청자가 더 많을 것 같기에',
    '어쩌면 아침에 신청자가 많을 테니까', '아마 아침 신청이 많을 거라고 생각해서', '아마 아침에 신청이 많을 거라고 예상해서',
    '아마 아침 신청이 늘 것으로 예상돼서', '아마 아침 신청이 많을 것 같으니', '아마 아침에 신청자가 더 많을 듯해',
    '아마 아침에 신청자가 더 많을 거라고 생각해', '아마 아침에 신청이 많을 거라고 예상해',
    '아마 아침에 신청자가 더 많을 거라고 판단해', '아마 아침에 신청자가 더 많을 것으로 보이기에',
    '아마 아침에 신청자가 더 많을 듯 보여', '아마 아침 신청은 더 많을 것 같아서',
    '아마 아침 신청도 더 많을 것 같아서', '아마 아침을 더 선호할 것 같아서', '아마 아침 신청은 더 많을 것으로 보이기에', '아마 아침 신청은 더 많을 것으로 보여서',
    '아마 아침 신청은 더 많을 듯 보여', '아마 아침 신청은 더 많을 거라고 판단해', '아마 아침 신청은 더 많을 거라고 예상해',
    '아마 아침에 신청자가 더 많을 것으로 예상되고, 따라서', '아마 아침에 신청자가 더 많을 전망이고, 그래서',
    '아마 아침 신청자가 더 많을 테고, 그러므로', '아마 아침 신청자가 더 많을 테고, 그래서',
    '아마 아침 신청자가 더 많을 테고, 그러니까', '아마 아침에 신청자가 더 많은 편이기에',
    '아마 아침에 신청자가 더 많은 편이기 때문에',
    '아마 아침에 신청자가 더 많을 가능성이 크기에', '아마 아침에 신청자가 더 많을 가능성이 크기 때문에',
    '아마 아침에 신청자가 늘어나기에', '아마 아침에 신청자가 늘어나기 때문에',
    '아마 아침에 신청자가 많기 때문에', '아마 학생들이 아침을 선호해서', '아마 아침 신청자가 증가해서', '아마 아침에 신청이 몰리니까',
    '아침 신청자가 아마 더 많을 것으로 예상했기에,', '아침 신청자가 아마 더 많을 것으로 예상하기에,',
    '아마 아침 신청이 몰리기에', '아마 아침에 신청자가 많았기 때문에', '아마 아침에 신청자가 많이 오기에',
    '아마 아침에 신청자가 많이 오기 때문에', '아마 아침에 신청자가 더 많을 것 같지만,']) {
    const text = reason + ' 아침에는 40명, 저녁에는 20명을 모집합니다.';
    assert.equal(say(text).sure, true, text);
    assert.equal(say(text.replace('40명', '25명')).note?.word, '아침 … 40명', text);
  }
  for (const reference of ['처음에 말한 인원은 틀렸습니다.', '이전에 말한 인원은 틀렸습니다.', '죄송합니다. 그건 틀렸습니다.',
    '아, 죄송합니다. 그건 틀렸습니다.', '아, 그건 틀렸습니다.', '앗, 그건 틀렸습니다.', '앗! 그건 틀렸습니다.']) {
    const withdrawn = '아침은 40명입니다. ' + reference;
    assert.equal(say(withdrawn + ' 아침에는 30명을 모집합니까?' + evening).note?.word, '아침 … 40명', reference);
    assert.equal(say(withdrawn + ' 아침에는 40명을 모집합니다.' + evening).sure, true, reference);
    assert.equal(say('아침은 25명입니다. ' + reference + ' 아침에는 40명을 모집합니다.' + evening).sure, true, reference);
  }
});

test('모집 결정을 뒤에서 취소하거나 수량을 따로 추측하면 그 수를 최종값으로 세지 않는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const evening = ' 저녁에는 20명을 모집합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  const first = '아침은 25명입니다. 아니, ';
  const target = first + '아침에는 40명을 ';
  for (const action of ['모집하기로 했고 지금은 그 결정을 취소했습니다.', '모집하기로 결정했고 현재는 그 결정을 취소했습니다.',
    '모집하기로 했고 그 계획은 취소됐습니다.', '모집하기로 했고 지금은 취소했습니다.', '모집하기로 했고 지금은 결정을 취소했습니다.',
    '모집하기로 했고 그 결정은 지금 취소했습니다.', '모집하기로 했고 그 결정을 이미 취소했습니다.',
    '모집하기로 했고 이미 취소했습니다.', '모집하기로 했고 결국 취소했습니다.', '모집하기로 했고 그 결정은 어제 취소했습니다.',
    '모집하기로 했고 어제 취소했습니다.', '모집하기로 했고 지난주에 취소했습니다.', '모집하기로 했고 그 결정은 지난주에 취소했습니다.',
    '모집하기로 했고 지난주 금요일에 취소했습니다.', '모집하기로 했고 그 결정은 지난주 금요일에 취소했습니다.',
    '모집하기로 했고 그 결정은 결국 지난주에 취소했습니다.', '모집하기로 했고 지난주 금요일 오후에 취소했습니다.',
    '모집하기로 했고 그 결정은 보류했습니다.']) {
    const text = target + action;
    assert.equal(say(text + evening).note?.word, '아침 … 40명', action);
    assert.equal(say(text + ' 지금 아침에는 40명을 모집합니다.' + evening).sure, true, action);
    assert.equal(say(text.replace('40명을', '30명을') + evening).note?.word, '아침 … 40명', action);
  }
  const decided = target + '모집하기로 했고 ';
  for (const action of ['그 결정을 유지합니다.', '그 결정을 취소하지 않았습니다.', '다른 행사 계획을 취소했습니다.']) {
    assert.equal(say(decided + action + evening).sure, true, action);
  }
  const uncertain = say(decided + '그 결정은 다시 살펴보겠습니다.' + evening);
  assert.equal(uncertain.verdict, 'pass');
  assert.equal(uncertain.sure, false);
  for (const prefix of ['아마 이번 학기에', '아마 이번 행사에 한해서', '아마 이번 행사를 위해서', '아마 신청 상황에 따라서',
    '아마 이번 행사와 관련해서', '아마 저희가 이번 행사를 위해서', '아마 저희가 신청 상황에 따라서',
    '아마 저희가 이번 행사와 관련해', '아마 저희가 이번 행사와 관련해서', '아마 저희가 이번 분기에', '아마 신청 상황을 고려해서',
    '아마 신청 자료를 근거로 해서', '아마 신청 자료를 활용해서', '아마 신청 통계를 이용해서', '아마 이번 학기 초기에',
    '아마 이런 사정 때문에', '아마 그러니까,', '아마 그러니까, 그래서', '아마 그니까, 그래서', '아마 그리고, 그러므로', '아마 시식회를 시작하기에 앞서', '아마 신청자가 많을 것 같아서 어쩌면',
    '아마 아침에 신청자가 많을 거라고 예상해서 아마']) {
    const text = first + prefix + ' 아침에는 40명을 모집할 겁니다.' + evening;
    assert.equal(say(text).note?.word, '아침 … 40명', prefix);
  }
  for (const suffix of [', 아마 그렇습니다.', ', 아마 그렇습니다', ', 아마 그럴 겁니다.', ', 아마 그럴 거예요.', ', 아마 그런 것 같습니다.',
    ', 아마 그럴 것 같습니다.', ', 아마 그럴지도 모릅니다.', ', 아마 그럴 수도 있습니다.', ', 아마 그럴 수도 있겠어요.',
    ', 아마 그럴 수도 있을 것 같습니다.', ', 아마 그럴 수도 있을 것 같네요.',
    ', 아마 그럴 수도 있다고 생각합니다.', ', 아마 그럴 수도 있다고 봅니다.', ', 아마 그럴 것 같기도 합니다.',
    ', 아마요.', ', 아마도요.', '. 아마.', '… 아마도.']) {
    const text = target + '모집할 겁니다' + suffix + evening;
    assert.equal(say(text).verdict, 'note', suffix);
    assert.equal(judgeLine({...spec, ending: ['formal', 'polite']}, {transcript: text + purpose}).note?.word, '아침 … 40명', suffix);
  }
  for (const earlier of ['이전에', '처음에']) {
    const text = '아침에는 40명, 저녁에는 20명을 모집합니다. ' + earlier + ' 말한 인원은 틀렸습니다.';
    assert.equal(say(text).verdict, 'pass', earlier);
    assert.equal(say(text).sure, false, earlier);
    assert.equal(say(text.replace('40명', '25명')).note?.word, '아침 … 40명', earlier);
  }
  for (const lead of ['방금 처음', '이 답변에서 제가 처음']) {
    const direct = '아침은 40명입니다. ' + lead + ' 말씀드린 아침 인원은 틀렸습니다.';
    assert.equal(say(direct + evening).note?.word, '아침 … 40명');
    assert.equal(say(direct + ' 아침에는 40명을 모집합니다.' + evening).sure, true);
  }
});

test('결정한 모집 수를 기록·보고하거나 그 인원에 맞춰 준비한 답은 확정값을 유지한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const purpose = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = text => judgeLine(spec, {transcript: text + purpose});
  for (const statement of ['모집하기로 했고 그 결정은 신청서에도 적었습니다.', '모집하기로 했고 그 결정을 지원서에 기재했습니다.',
    '모집하기로 했고, 검토할 서류는 별도로 제출하겠습니다.',
    '모집하기로 했고 그 결정은 신청서에 옮겨 적어 두었습니다.', '모집하기로 했고 그 인원은 신청서에 그대로 옮겨 적습니다.',
    '모집하기로 했고 그 인원은 모두 시식할 수 있습니다.', '모집하기로 했고 그 인원은 신청서에 그대로 기입합니다.',
    '모집하기로 했고 그 인원은 검토 후 신청서에 적었습니다.', '모집하기로 했고 그 인원은 운영진과 논의 후 확정했습니다.',
    '모집하기로 했고 그 인원은 검토 후 신청서에 적었습니다,', '모집하기로 했고 그 인원은 운영진과 논의 후 확정을 마쳤습니다.',
    '모집하기로 했고 시식 장소는 다음 주에 결정합니다.', '모집하기로 했고 지난주 운영진 회의는 취소했습니다.',
    '모집하기로 오늘 결정했고 그 인원은 지난주에는 아직 확정되지 않았습니다.',
    '모집하기로 했고 그 결정을 학교에 보고했습니다.', '모집하기로 했고 그 결정은 운영진에게 공지했습니다.',
    '모집하기로 했고 그 인원을 신청서에 적어 제출했습니다.', '모집하는데 그 인원에 맞춰 시식 자리를 더 준비합니다.',
    '모집하는데 그 인원으로 시식 자리를 더 준비합니다.', '모집하는데 그 수요에 맞춰 시식 자리를 더 준비합니다.',
    '모집하지만 그 수는 지난 학기보다 많습니다.', '모집하기로 했고 다른 행사의 결정을 취소했습니다.']) {
    for (const prefix of ['', '아침은 25명입니다. 아니, ']) {
      const text = prefix + '아침에는 40명을 ' + statement;
      assert.equal(say(text).sure, true, text);
      assert.equal(say(text.replace('40명', '25명')).note?.word, '아침 … 40명', text);
    }
  }
  const pending = say('아침에는 40명을 모집하기로 했고 그 결정은 다시 살펴보겠습니다.');
  assert.equal(pending.verdict, 'pass');
  assert.equal(pending.sure, false);
  for (const record of ['확정되면 신청서에 적겠습니다.', '검토 후 신청서에 적겠습니다.', '학교에서 확정되면 신청서에 기입하겠습니다.',
    '검토 후 확정하겠다고 보고했습니다.']) {
    const answer = '아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 했고 그 인원은 ' + record;
    assert.equal(say(answer).verdict, 'pass', record);
    assert.equal(say(answer).sure, false, record);
    assert.equal(say(answer.replace('40명을', '30명을')).note?.word, '아침 … 40명', record);
  }
  for (const reconsider of ['다시 검토할 겁니다.', '다시 논의할 거예요.']) {
    const text = '아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 했고 ' + reconsider;
    const r = judgeLine({...spec, ending: ['formal', 'polite']}, {transcript: text + purpose});
    assert.equal(r.verdict, 'pass', reconsider);
    assert.equal(r.sure, false, reconsider);
  }
  const both = '아침에는 40명을 모집합니다.' + purpose;
  for (const [row, amount, direction, reverse] of [['아침', '40명', '많습니다', '적습니다'], ['저녁', '20명', '적습니다', '많습니다']]) {
    const text = both.replace(row + '에는 ' + amount + '을 모집합니다.',
      row + '에는 ' + amount + '을 모집하지만 그 수는 지난 학기보다 ' + direction + '.');
    assert.equal(judgeLine(spec, {transcript: text}).sure, true, text);
    assert.equal(judgeLine(spec, {transcript: text.replace(direction, reverse)}).note?.word, row + ' … ' + amount, text);
  }
});

test('공유 모집 동사의 뒤 비교와 다음 시간대를 꾸미는 비교는 각각 해당 행에서 검산한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = text => judgeLine(spec, {transcript: text + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const common = '아침에는 40명, 저녁에는 20명을 모집하는데 그 수는 지난 학기보다 적습니다.';
  assert.equal(say(common).sure, true);
  assert.equal(say(common.replace('적습니다', '많습니다')).note?.word, '저녁 … 20명');
  const qualified = '아침에는 25명, 저녁에는 25명을 모집합니다. 정정하겠습니다. 아침에는 40명을 모집할 거고, 신청자가 지난 학기보다 적은 저녁에는 20명을 모집할 겁니다.';
  assert.equal(say(qualified).sure, true);
  assert.equal(say(qualified.replace('적은 저녁', '많은 저녁')).note?.word, '저녁 … 20명');
  assert.equal(say(qualified.replace('20명을', '25명을')).note?.word, '저녁 … 20명');
  const attendance = {...spec, pairColumn: {...spec.pairColumn, subjects: ['참석자', '참석 인원']}};
  const increased = qualified.replace('적은 저녁', '많은 저녁') + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  assert.equal(judgeLine(attendance, {transcript: increased}).sure, true);
  assert.equal(judgeLine(attendance, {transcript: increased.replace('신청자가', '참석자 수가')}).note?.word, '저녁 … 20명');
  for (const subject of ['시식회 희망 인원이', '시식회의 희망 인원이', '전체 신청자가', '실제 신청자가', '저녁 신청자가']) {
    const people = qualified.replace('신청자가', subject);
    assert.equal(say(people).sure, true, people);
    assert.equal(say(people.replace('적은 저녁', '많은 저녁')).note?.word, '저녁 … 20명', people);
  }
  for (const subject of ['시식 메뉴가', '예산이', '다른 활동 신청자가', '실제 시식 참석자가', '시식회의 참석자 수가', '실제 시식 참석 인원이', '전체 참석 인원 수가', '참석자 수가', '참석자가', '참석 인원이', '사람이', '수강생이']) {
    const other = qualified.replace('신청자가 지난 학기보다 적은', subject + ' 지난 학기보다 많은');
    assert.equal(say(other).sure, true, other);
    assert.equal(say(other.replace('많은 저녁', '적은 저녁')).sure, true, other);
    assert.equal(say(other.replace('20명을', '25명을')).note?.word, '저녁 … 20명', other);
  }
});

test('아침·저녁이 공유하는 모집 결정을 취소하면 확정한 두 행을 각각 다시 채운다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = text => judgeLine(spec, {transcript: text + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  assert.equal(say('아침에는 40명, 저녁에는 20명을 모집하기로 한 번 더 확정합니다.').sure, true);
  const joint = '아침에는 40명, 저녁에는 20명을 모집하기로 했고 그 결정을 취소했습니다. ';
  assert.equal(say(joint + '저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  assert.equal(say(joint + '아침에는 40명을 모집합니다.').note?.word, '저녁 … 20명');
  assert.equal(say(joint + '아침에는 40명, 저녁에는 20명을 모집합니다.').sure, true);
  assert.equal(say(joint.replace('그 결정을 취소했습니다', '그 결정을 유지했습니다')).sure, true);
  const separate = joint.replace('아침에는 40명,', '아침에는 40명을 모집합니다.');
  assert.equal(say(separate + '저녁에는 20명을 모집합니다.').sure, true);
});

test('결정할 일정과 결정이 끝난 시점을 본절과 후행절에서 같은 기준으로 확인한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (statement, prefix = '아침은 25명입니다. 아니, ') => judgeLine(spec, {transcript: prefix + '아침에는 40명을 '
    + statement + ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const schedules = ['이번 주 회의에서', '이번 달 운영진 회의에서', '이번 주에', '금요일 오후에'];
  for (const intro of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    for (const location of [...schedules, '곧', '다음 주 중', '금요일 오후 중', '이번 주 안으로', '이번 주에 열릴 회의에서',
      '다음 달 초에는', '다음 달 중순께', '다음 주 중으로', '다음 주 중에는 최종적으로',
      '이번 주 안으로는 최종적으로', '늦어도 이번 주 안으론 최종적으로']) {
      assert.equal(say(intro + location + ' 결정합니다.').note?.word, '아침 … 40명');
      assert.equal(say(intro + location + ' 결정합니다.', '').sure, false);
    }
    for (const location of schedules) assert.equal(say(intro + location + ' 결정했습니다.').sure, true);
    assert.equal(say(intro + '지금 확정합니다.').sure, true);
    assert.equal(say(intro + '바로 확정합니다.').sure, true);
    assert.equal(say(intro + '지금 이 자리에서 공식적으로 확정합니다.').sure, true);
    assert.equal(say(intro + '지금 이곳에서 공식적으로 확정합니다.').sure, true);
    assert.equal(say(intro + '지금 이 회의에서 최종 확정합니다.').sure, true);
    assert.equal(say(intro + '지난주에 열린 회의에서 결정했습니다.').sure, true);
    assert.equal(say(intro + '어제 회의에서는 확정했습니다.').sure, true);
    assert.equal(say(intro + '어제 운영진 회의 때는 확정했습니다.').sure, true);
  }
  for (const previous of ['지난주에도 아직 확정되지 않았습니다.', '어제도 아직 결정하지 못했습니다.']) {
    assert.equal(say('모집하지만 그 인원은 ' + previous).sure, false);
    assert.equal(say('모집하기로 지난 학기 회의에서 결정했고 그 인원은 ' + previous).sure, false);
    assert.equal(say('모집하기로 오늘 결정했고 그 인원은 ' + previous).sure, true);
  }
  const history = (decision, pending) => say('모집하기로 ' + decision + ' 결정했고 그 인원은 ' + pending + ' 아직 확정되지 않았습니다.');
  assert.equal(history('이번 주 수요일에', '이번 주 월요일에는').sure, true);
  assert.equal(history('이번 주 월요일에', '이번 주 수요일에는').sure, false);
  assert.equal(history('어제 오전에', '지난주 일요일 오후에도').sure, false);
  assert.equal(history('어제 오전에', '지난 주말 오후에도').sure, false);
  assert.equal(history('어제 오전에', '지난주 금요일 오후에도').sure, true);
  const sameMorning = history('오늘 오전 11시에', '오늘 오전 9시에는');
  assert.deepEqual([sameMorning.verdict, sameMorning.sure, sameMorning.checks.numbers], ['pass', false, true]);
  assert.equal(history('오늘 오전 9시 15분에', '오늘 오전 9시 40분에는').note?.word, '아침 … 40명');
  assert.equal(history('오늘 오전 9시 40분에', '오늘 오전 9시 15분에는').verdict, 'pass');
  assert.equal(history('오늘 10시에', '오늘 9시에는').sure, false);
  assert.equal(say('모집하기로 어제 회의에서 확정하고 바로 신청서에 기입했습니다.').sure, true);
  assert.equal(say('모집하기로 오늘 오전에 결정했고 그 인원은 지난번 회의 때에는 아직 확정되지 않았습니다.').sure, true);
  assert.equal(say('모집하기로 이번 주 금요일에 확정하고 지난주에 신청서에 임시로 기입했습니다.').note?.word, '아침 … 40명');
  assert.equal(say('모집하기로 이번 주 금요일에 확정하고 이번 주 목요일에 신청서에 기입했습니다.').note?.word, '아침 … 40명');
  assert.equal(say('모집하기로 지난주 금요일에 확정하고 이번 주에 신청서에 기입했습니다.').sure, true);
  assert.equal(say('모집하기로 다음 주 회의에서 확정하고 바로 신청서에 기입했습니다.').note?.word, '아침 … 40명');
  assert.equal(say('모집하기로 다시 한 번 확정합니다.').sure, true);
  assert.equal(say('모집하기로 한 번 더 확정합니다.').sure, true);
  assert.equal(say('모집하기로 지금 학교 회의실에서 공식적으로 확정합니다.').sure, true);
  assert.equal(say('모집하지만 그 인원은 다음 주 내로 확정합니다.').note?.word, '아침 … 40명');
  assert.equal(history('오늘 오전 9시 40분에', '오늘 오전 9시 20분까지').verdict, 'pass');
  assert.equal(history('오늘 오전 9시 20분에', '오늘 오전 9시 40분까지').note?.word, '아침 … 40명');
  assert.equal(history('어제 오전에', '지난주 말 오후에도').sure, false);
  assert.equal(say('모집하기로 새로 확정합니다.').sure, true);
  assert.equal(say('모집하기로 했고 지난주 금요일 밤 8시에 취소했습니다.').note?.word, '아침 … 40명');
  assert.equal(say('모집하기로 했고 지난주 금요일 밤 8시쯤에 취소했습니다.').note?.word, '아침 … 40명');
  const offTableTime = say('모집하기로 했고 지난주 금요일 밤 8시에 확정했습니다.');
  assert.deepEqual([offTableTime.verdict, offTableTime.sure, offTableTime.checks.numbers], ['pass', false, true]);
});

test('U15 모집 인원은 결정의 대상과 시점, 실제로 완료한 일을 함께 보고 판정한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = statement => judgeLine(spec, {
    transcript: '아침은 25명입니다. 아니, 아침에는 40명을 ' + statement
      + '. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  });

  const confirmed = [
    '모집하기로 했고 지난주 운영진 회의는 오후에 취소했습니다',
    '모집하기로 이번 주 회의에서 결정했고 그 인원은 지난주에는 아직 확정되지 않았습니다',
    '모집하기로 했고 그 인원은 운영진과 논의 후 최종 결정을 마무리했습니다',
    '모집하기로 오늘 결정했고 그 인원은 지난번 회의에서는 아직 확정되지 않았습니다',
    '모집하지만 그 인원은 회의를 거쳐 확정했습니다',
    '모집하지만 그 인원은 신청 자료를 검토해 확정했습니다',
    '모집하지만 그 인원은 모집 인원 확정을 마쳤습니다',
    '모집하지만 그 인원은 운영진 회의에서 이미 확정을 마쳤습니다',
    '모집하지만 그 인원은 운영진과 함께 공식 확정을 마무리했습니다',
    '모집하지만 그 인원은 운영진과 논의해 최종 확정을 마쳤습니다',
    '모집하기로 오늘 오전에 결정했고 그 인원은 지난번 회의에서는 아직 확정되지 않았습니다',
  ];
  for (const statement of confirmed) {
    const result = say(statement);
    assert.deepEqual([result.verdict, result.sure], ['pass', true], statement);
  }

  const withdrawn = say('모집하기로 했고 그 결정은 결국 지난주 금요일 밤에 취소했습니다');
  const scheduled = say('모집하지만 그 인원은 저희가 다음 주에 최종 확정합니다');
  for (const result of [withdrawn, scheduled]) {
    assert.deepEqual([result.verdict, result.sure, result.note?.word], ['note', false, '아침 … 40명']);
  }
  assert.equal(say('모집하기로 오늘 회의 이틀 전에 결정했고 그 인원은 어제도 아직 확정되지 않았습니다').sure, false);
  assert.equal(say('모집하지만 그 인원은 검토 후에 확정할 예정이고 시식 장소 확정을 마쳤습니다').sure, false);
  assert.equal(say('모집하지만 그 인원은 회의를 거쳐 시식 장소를 확정했습니다').sure, false);
  assert.equal(say('모집하지만 그 인원은 시식 장소 확정을 마쳤습니다').sure, false);

  const joined = phrase => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 '
    + phrase + '. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  for (const ending of ['확정하고', '확정하며']) {
    assert.equal(joined('지금 ' + ending + ' 저녁에는 20명을 모집합니다').sure, true);
    assert.equal(joined('다음 주에 ' + ending + ' 저녁에는 20명을 모집합니다').note?.word, '아침 … 40명');
  }
  const pending = '했고 저녁에는 아직 정하지 못했습니다';
  assert.equal(joined(pending).note?.word, '저녁 … 20명');
  assert.equal(joined(pending + '. 이제 저녁에는 20명을 모집합니다').sure, true);
  const candidate = '했고 저녁에는 20명으로 할지 아직 정하지 못했습니다';
  assert.equal(joined(candidate).note?.word, '저녁 … 20명');
  assert.equal(joined(candidate + '. 이제 저녁에는 20명을 모집합니다').sure, true);
});

test('U15 측정 B의 신청서에 적는 행동과 신청자가 적다는 판단을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const amounts = '아침에는 40명을 모집하기로 이번 주에 결정했고 신청서에 적었습니다. 저녁에는 20명을 모집합니다. ';
  const good = judgeLine(spec, {transcript: amounts + '신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const wrong = judgeLine(spec, {transcript: amounts + '신청자가 적은 시간에 시식 자리를 더 마련하고자 합니다.'});
  assert.deepEqual([good.verdict, good.sure], ['pass', true]);
  assert.deepEqual([wrong.verdict, wrong.sure, wrong.note?.word], ['note', false, '많은']);
});

test('U15에서 시간대별로 아직 정하지 못한 대상이 모집 인원인지 확인한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = topic => judgeLine(spec, {transcript: '아침에는 40명, 저녁에는 20명을 모집합니다. '
    + topic + ' 아침에는 정했지만 저녁에는 아직 정하지 못했습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  for (const topic of ['시식 장소는', '행사 일정은', '시식 메뉴는']) {
    const result = say(topic);
    assert.deepEqual([result.verdict, result.sure], ['pass', false], topic);
  }
  assert.equal(say('모집 인원은').note?.word, '저녁 … 20명');
});

test('U15 측정 B에서 아침 40명과 저녁 20명의 차이를 덧붙인 설명을 판정한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const model of [spec.line, spec.line.replaceAll('.', '')]) {
    const say = comparison => judgeLine(spec, { transcript: model + ' ' + comparison });
    for (const lead of ['아침보다 저녁에', '저녁에는 아침보다', '저녁에는 아침보다 신청자가']) {
      assert.equal(say(lead + ' 20명 적습니다.').sure, true, lead);
      assert.equal(say(lead + ' 20명 더 많습니다.').verdict, 'note', lead);
    }
    assert.equal(say('아침에는 저녁보다 20명 더 많습니다.').sure, true);
    assert.equal(say('아침에는 저녁보다 20명 적습니다.').verdict, 'note');
    for (const subject of ['아침', '저녁']) {
      assert.equal(say(subject + '에는 ' + subject + '보다 신청자가 20명 더 많습니다.').verdict, 'note');
      assert.equal(say(subject + '보다 ' + subject + '에 20명 더 적습니다.').verdict, 'note');
    }
  }
});

function replaceRequired(line, [original, replacement]) {
  assert.ok(line.includes(original), `오답을 만들 원문에 '${original}'이 없음: ${line}`);
  return line.replace(original, replacement);
}

// 모범 답안에서 서로 다른 값을 당겨 오지 않는다. 각 카드의 실제 자료로부터 읽은 답과 오답이다.
const cards = {
  'u13-mb': {
    spoken: '월요일에는 서른 개, 금요일에는 스무 개로 아침 샌드위치 수량을 늘립니다.',
    opposite: ['늘립니다', '줄입니다'], badNumber: ['30개', '서른한 개'],
    switched: '월요일에는 20개, 금요일에는 30개로 아침 샌드위치 수량을 늘립니다.',
    reversed: '금요일에는 20개, 월요일에는 30개로 아침 샌드위치 수량을 늘립니다.',
  },
  'u13-mc': {
    spoken: '평일에는 오전 여덟 시, 토요일에는 오전 열 시에 문을 열어요.',
    opposite: ['열어요', '닫아요'], badNumber: ['10시', '열한 시'],
    switched: '평일에는 오전 10시, 토요일에는 오전 8시에 문을 열어요.',
    reversed: '토요일에는 오전 10시, 평일에는 오전 8시에 문을 열어요.',
    extraWrong: '평일에는 오후 8시, 토요일에는 오전 10시에 문을 열어요.',
  },
  'u15-mb': {
    spoken: '아침에는 사십 명, 저녁에는 스무 명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
    extraWrong: '아침에는 40명, 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 줄이고자 합니다.',
    opposite: ['많은', '적은'], badNumber: ['40명', '삼십 명'],
    switched: '아침에는 20명, 저녁에는 40명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
    reversed: '저녁에는 20명, 아침에는 40명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  },
  'u15-mc': {
    spoken: '배부대에는 서른 명, 체험대에는 열 명을 모집합니다. 수요가 높은 배부대에 안내 인력을 더 배치하겠습니다.',
    extraWrong: '배부대에는 30명, 체험대에는 10명을 모집합니다. 수요가 높은 체험대에 안내 인력을 더 배치하겠습니다.',
    opposite: ['높은', '낮은'], badNumber: ['10명', '열두 명'],
    switched: '배부대에는 10명, 체험대에는 30명을 모집합니다. 수요가 높은 배부대에 안내 인력을 더 배치하겠습니다.',
    reversed: '체험대에는 10명, 배부대에는 30명을 모집합니다. 수요가 높은 배부대에 안내 인력을 더 배치하겠습니다.',
  },
  'u16-mb': {
    spoken: '네, 제가 이끄는 발음 모임은 여섯 명으로 늘었습니다. 인사드리는 김에 말씀드리면, 낭독 모임에서 열 명이 함께 무대에 서는 것이 제 목표입니다.',
    extraWrong: '네, 제가 이끄는 발음 모임은 6명으로 늘었습니다. 인사드리는 김에 말씀드리면, 낭독 모임에서 10명이 함께 무대에 서는 것이 제 취미입니다.',
    opposite: ['늘었습니다', '줄었습니다'], badNumber: ['6명', '일곱 명'],
    switched: '네, 제가 이끄는 발음 모임은 10명으로 늘었습니다. 인사드리는 김에 말씀드리면, 낭독 모임에서 6명이 함께 무대에 서는 것이 제 목표입니다.',
    reversed: '낭독 모임에서 10명이 함께 무대에 서는 것이 제 목표입니다. 제가 이끄는 발음 모임은 6명으로 늘었습니다.',
  },
  'u16-mc': {
    spoken: '네, 환영 인사를 맡은 학생은 네 명으로 늘었어요. 소감 발표는 다섯 명이 맡는대요.',
    opposite: ['늘었어요', '줄었어요'], badNumber: ['5명', '여섯 명'],
    switched: '네, 환영 인사를 맡은 학생은 5명으로 늘었어요. 소감 발표는 4명이 맡는대요.',
    reversed: '소감 발표는 5명이 맡는대요. 환영 인사를 맡은 학생은 4명으로 늘었어요.',
  },
};

for (const id of unitIds) {
  const source = units.find(row => row.id === id);
  const u = loadUnit(id);
  const rows = linesOf(u);
  const prefix = id.toLowerCase();

  test(`${id} 원천, 원고 스키마, A·B·C 자료와 참조`, () => {
    assert.equal(source.level, 4);
    assert.equal(source.semester, 'autumn');
    assert.equal(u.schema, 'topik-unit-content-1');
    assert.equal(u.unit, source.id);
    assert.equal(u.title, source.title);
    assert.equal(u.status, 'ai_draft');
    assert.equal(u.reviewed, false);
    assert.ok(Array.isArray(u.items));
    for (const name of ['A', 'B', 'C']) assert.match(u.data[name].title, /가상/);
    assert.equal(u.data.C.firstExposure, '측정 C');
    assert.ok(Array.isArray(u.data.menu) && u.data.menu.length > 0);
    const ids = [...rows, ...u.club, ...u.writing].map(row => row.id);
    assert.equal(ids.length, new Set(ids).size);
    assert.ok(ids.every(rowId => rowId.startsWith(prefix + '-')));
    for (const row of rows) {
      assert.equal(row.명세.to, u.cast[row.손님].to, row.id);
      assert.ok(u.data[row.data], row.id);
      assert.match(row.모범뜻, /[a-z]/i);
      assert.ok(row.검수 === undefined || row.검수 === 'draft', row.id);
      assert.equal(row.검수지문, undefined, row.id);
    }
  });

  test(`${id} 문 열기, 취향 선택의 다음 대사와 C 자료의 첫 노출`, () => {
    const { open, frames, close } = u.cafe;
    assert.equal(open.shows, 'A');
    assert.equal(open.choice.kind, 'reading');
    assert.deepEqual(open.choice.options.map(o => o.result).sort(), ['more', 'same']);
    for (const o of open.choice.options) assert.ok(o.label && o.reads && open.choice.resultText[o.result]);
    assert.equal(open.taste.kind, 'taste');
    const labels = open.taste.options.map(o => o.label);
    assert.equal(new Set(labels).size, 2);
    for (const o of open.taste.options) assert.ok(o.next);
    assert.deepEqual(frames.filter(f => f.앞줄).map(f => f.앞줄.when).sort(), labels.sort());
    assert.equal(close.kind, 'writing');
    for (const k of ['ask', 'before', 'model', 'why']) assert.ok(close[k], k);
    assert.notEqual(close.before, close.model);
    assert.notEqual(u.measure.B.data, 'C');
    assert.equal(u.measure.C.data, 'C');
    assert.ok(frames.every(f => f.data !== 'C'));
    assert.ok([...u.club, ...u.writing].every(r => ['A', 'B'].includes(r.자료)));
    const practice = JSON.stringify([u.cafe, u.club, u.writing, u.measure.B]);
    for (const s of [u.data.C.title, u.measure.C.말, u.measure.C.손님말]) assert.ok(!practice.includes(s), s);
  });

  test(`${id} 원천 문형마다 연습 3개, 핵심어에도 목표 문형, 학습 내용에 목표 어휘 전부 수록`, () => {
    const { frames } = u.cafe;
    assert.equal(frames.length, 12);
    for (const point of source.grammar) {
      const group = frames.filter(r => r.grammar === point.id);
      assert.equal(group.length, 3, point.id);
      for (const row of group) {
        assert.ok(row.손님말 && row.반응);
        assert.match(row.뜻, /[a-z]/i);
        assert.match(row.말, grammar[point.id], row.id);
        assert.ok(row.명세.keys.some(k => grammar[point.id].test(k.word)), row.id);
        for (const v of row.명세.variants) assert.match(v, grammar[point.id], row.id);
      }
    }
    // 자료·과제·대화에서 접하는 말만 센다. 검수 메모, 인물 소개, keys나 어휘 목록은 제외한다.
    const shown = JSON.stringify([
      u.data.A, u.data.B, u.data.C, u.cafe.open, u.cafe.close,
      ...frames.map(f => [f.말, f.반응, f.손님말, f.앞줄]),
      ...Object.values(u.measure).map(c => [c.상황.ko, c.손님말, c.말]),
      ...u.club.map(r => [r.ask, r.model, r.reactions]), ...u.writing.map(r => [r.ask, r.model]),
    ]);
    for (const { word } of source.words) {
      assert.ok(shown.includes(word.replace(/하다$/, '하')), `${id} 실제 학습 내용에 ${word} 없음`);
    }
  });

  test(`${id} 공지 두 편과 53번 두 편의 과제, 문체, 분량`, () => {
    assert.deepEqual(u.club.map(r => r.주), [1, 2]);
    assert.deepEqual(u.writing.map(r => r.주), [1, 2]);
    for (const r of u.club) {
      assert.ok(typeIds.has(r.topik));
      assert.equal(r.skill, 'ko2.writing.sentence');
      assert.equal(r.must.length, 3);
      assert.equal(r.ending, '해요체');
      assert.equal(sentences(r.model).length, 3, r.id);
      for (const s of sentences(r.model)) assert.match(s, /요[.!]$/, r.id);
      assert.ok(r.reactions.length >= 3);
      for (const reaction of r.reactions) assert.ok(u.cast[reaction.who] && reaction.text, r.id);
    }
    for (const [i, r] of u.writing.entries()) {
      assert.equal(r.topik, 'TII-W-53');
      assert.ok(typeIds.has(r.topik));
      assert.equal(r.course, ['W3', 'W4'][i]);
      assert.match(r.ask, /200\s*[~∼–]\s*300자/);
      assert.ok([...r.model].length >= 200 && [...r.model].length <= 300, `${r.id} ${[...r.model].length}자`);
      for (const s of sentences(r.model)) assert.match(s, /다\.$/, r.id);
    }
  });

  for (const row of rows) {
    test(`${row.id} 모범과 모든 변형은 확실한 정답, 핵심어가 빠지면 정답 증거 제외`, async () => {
      const { checkSpec, judgeLine } = await import('../tools/lib/드라마판정.mjs');
      const spec = specOf(row);
      assert.deepEqual(checkSpec(spec), []);
      assert.ok(spec.keys.length && spec.variants.length, row.id);
      for (const transcript of [spec.line, ...spec.variants]) {
        const result = judgeLine(spec, { transcript });
        assert.equal(result.verdict, 'pass', transcript);
        assert.equal(result.sure, true, transcript);
      }
      for (const key of spec.keys) {
        const omitted = [key.word, ...(key.alts || [])].reduce((s, term) => s.replaceAll(term, ''), spec.line);
        assert.notEqual(omitted, spec.line, key.word);
        assert.equal(judgeLine(spec, { transcript: omitted }).sure, false, omitted);
      }
      assert.equal(judgeLine(spec, { transcript: '기숙사에서 우산을 빌려서 도서관에 다녀왔어요.' }).sure, false);
    });
  }

  for (const card of Object.values(u.measure)) {
    test(`${card.id} 측정 카드의 상황과 정오답 — 수사, 반대 방향, 수량, 짝 교환, 절의 역순`, async () => {
      assert.ok(speakingSkills.has(card.능력));
      assert.equal(card.formChecked, false);
      assert.ok(card.grammar.length && card.grammar.every(g => source.grammar.some(p => p.id === g)));
      for (const [lang, re] of Object.entries({ ko: /[가-힣]/, en: /[a-z]/i, mn: /[а-яөү]/iu })) {
        assert.match(card.상황[lang], re, lang);
      }
      const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
      const spec = specOf(card), samples = cards[card.id];
      assert.equal(spec.orderedPairs.length, 2, card.id);
      for (const pair of spec.orderedPairs) {
        assert.equal(pair.length, 2);
        assert.ok(pair.every(term => [term].flat().length && [term].flat().every(word => typeof word === 'string' && word.trim())));
      }
      const spoken = judgeLine(spec, { transcript: samples.spoken });
      assert.equal(spoken.verdict, 'pass', samples.spoken);
      assert.equal(spoken.sure, true, samples.spoken);
      const wrong = [replaceRequired(card.말, samples.opposite), replaceRequired(card.말, samples.badNumber),
        samples.switched, samples.reversed];
      if (samples.extraWrong) wrong.push(samples.extraWrong);
      for (const transcript of wrong) assert.equal(judgeLine(spec, { transcript }).sure, false, transcript);
    });
  }

  test(`${id} 검수 도구로 실제 원고 12줄과 첫 노출 2줄을 읽으면 전부 초안`, async () => {
    const { readUnitEpisode, UNIT_LINE_FILES } = await import('../tools/lib/topik-unit-lines.mjs');
    const { dramaReviewRows, dramaReviewStatus } = await import('../tools/lib/drama-spec-review-unit.mjs');
    const file = UNIT_LINE_FILES.find(f => path.basename(f) === prefix + '.json');
    assert.ok(file, id);
    const episode = readUnitEpisode(file);
    const entries = dramaReviewRows(episode);
    assert.deepEqual(entries.map(e => e.row.id), rows.map(r => r.id));
    assert.deepEqual(entries.map(e => e.kind), [...Array(12).fill('scene'), 'unseen', 'unseen']);
    const [b, c] = episode.처음보는대사;
    assert.ok(b.상황.includes(u.measure.B.손님말));
    assert.ok(c.상황.includes(u.measure.C.손님말));
    if (id === 'U13') {
      assert.match(c.상황, /오전 8시.*오후 5시/);
      assert.doesNotMatch(c.상황, /시명/);
    }
    if (id === 'U15') assert.match(c.상황, /안내 인력/);
    if (id === 'U16') assert.match(b.상황, /10명이 함께 무대/);
    for (const entry of entries) {
      const review = dramaReviewStatus(entry, episode.id);
      assert.equal(review.status, 'draft');
      assert.equal(review.stale, false);
    }
  });
}

test('U13 회의록의 두 업무, 주문과 수령 장소, 점검 시점을 맞바꾸면 오답이다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const { frames } = loadUnit('U13').cafe;
  const swapped = {
    'u13-f07': '홍보 담당은 예약 주문을 맡으며, 카운터 담당은 안내문 작성을 맡는다.',
    'u13-f08': '창가에서 예약 주문을 받으며, 포장한 샌드위치는 카운터에서 건넨다.',
    'u13-f09': '운영진은 다음 회의에서 판매 기록을 읽으며, 금요일에 손님의 의견을 논의한다.',
  };
  for (const [id, transcript] of Object.entries(swapped)) {
    const result = judgeLine(specOf(frames.find(row => row.id === id)), { transcript });
    assert.equal(result.verdict, 'note', transcript);
    assert.equal(result.sure, false, transcript);
  }
});

test('U13 샌드위치 준비 수량, 주문표 누락 건수, 다음 달 영업시간이 쓰기와 말하기의 근거와 일치한다', () => {
  const u = loadUnit('U13'), { A, B, C } = u.data;
  assert.deepEqual(A.rows, [['월요일', 10, 30], ['금요일', 10, 20]]);
  assert.match(u.writing[0].model, /월요일에는 서른 개, 금요일에는 스무 개/);
  assert.deepEqual(B.rows, [['손님 이름', 8, 2], ['주문 수량', 6, 1]]);
  assert.match(u.writing[1].model, /이름이 빠진 경우는 첫째 주 여덟 건에서 둘째 주 두 건/);
  assert.match(u.writing[1].model, /수량이 빠진 경우는 여섯 건에서 한 건/);
  assert.deepEqual(C.rows, [['평일', '오전 8시', '오후 5시'], ['토요일', '오전 10시', '오후 3시']]);
  assert.equal(sentences(u.cafe.close.model).length, 5);
});

test('U15 측정 B에서는 낮에 온 40명을 아침 모집 인원으로 세지 않는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const end = ' 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  for (const daytime of ['낮은 손님이 40명 왔고', '낮은 신청자가 모두 마흔 명이었고',
    '낮은 지원자가 총 40명 왔고', '낮은 관객이 40명 왔고', '낮은 신규 회원이 모두 40명 왔고',
    '낮은 지원자가 늘어서 총 40명 왔고']) {
    const transcript = '아침에는 손님이 왔고 ' + daytime + end;
    const result = judgeLine(spec, { transcript });
    assert.equal(result.verdict, 'note', transcript);
    assert.equal(result.sure, false, transcript);
  }
  for (const reason of ['낮은 가격 덕분에', '낮은 가격이 좋아서', '낮은 가격이 적용돼']) {
    const priced = '아침에는 시식비를 낮췄고 ' + reason + ' 40명이 신청했고' + end;
    assert.equal(judgeLine(spec, { transcript: priced }).sure, true, priced);
  }
  const customers = '아침에는 할인을 하고 낮은 가격이 적용돼 손님이 총 40명 신청했고' + end;
  assert.equal(judgeLine(spec, { transcript: customers }).sure, true);
  const misplaced = spec.line.replace('아침에는 40명', '아침에는 연령별로 나누고 낮은 지원자가 총 40명');
  assert.equal(judgeLine(spec, { transcript: misplaced }).verdict, 'note');
});
test('U15 측정 B에서 가격을 꾸미는 말과 모집 인원을 받는 시간대를 따로 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = reason => judgeLine(spec, {transcript: spec.line.replace('아침에는 40명', '아침에는 할인을 하고 ' + reason + ' 40명')});
  for (const price of ['낮은 가격의 시식권이 더 인기가 많아서', '낮은 참가비가 적용돼', '낮은 가격이 적용됐고']) {
    assert.equal(say(price).sure, true, price);
  }
  assert.equal(say('낮은 가격이 적용돼 아침에만').sure, true);
  for (const time of ['점심에만', '저녁에도', '오후에는']) {
    assert.equal(say('낮은 가격이 적용돼 ' + time).verdict, 'note', time);
    assert.equal(say('낮은 가격의 시식권이 더 인기가 많아서 ' + time).verdict, 'note', time);
  }
  assert.equal(say('낮은 가격이 적용됐고 우선 점심 시간대에만').verdict, 'note');
  assert.equal(say('낮은 가격의 시식권으로 점심에는').verdict, 'note');
  assert.equal(say('낮은 가격이 적용돼 평소보다 낮은 참가비로').sure, true);
  const weekday = spec.line.replace('아침에는 40명', '아침에는 평일 말고 주말에만 방문할 수 있는 손님을 40명');
  assert.equal(judgeLine(spec, {transcript: weekday}).sure, true);
  for (const time of ['점심에만 선착순', '점심에는 손님을', '점심에만 많은 손님을', '점심에만 신규 신청자 중 선착순']) {
    assert.equal(say('낮은 가격이 적용돼 ' + time).verdict, 'note', time);
  }
  for (const condition of ['점심 시간대에만 쓸 수 있는 시식권을 원하는 손님을',
    '점심에만 사용 가능한 시식권을 원하는 학생을', '주말에만 방문할 수 있는 손님을']) {
    assert.equal(say(condition).sure, true, condition);
  }
  for (const topic of ['점심에는', '점심은', '점심때는', '점심 시간대는', '점심엔']) {
    assert.equal(say(topic + ' 시식을 원하는 손님을').verdict, 'note', topic);
  }
  assert.equal(say('점심에만 모집을 시작해 시식을 신청한 학생을').verdict, 'note');
  for (const enrichment of ['이번 학기에 늘어난', '이번 학기에 희망한 인원 그대로', '지난 학기에 비해 늘어난 희망 인원대로']) {
    const transcript = spec.line.replace('아침에는 40명', '아침에는 ' + enrichment + ' 40명');
    assert.equal(judgeLine(spec, {transcript}).sure, true, transcript);
  }
});

test('U15 설문 인원 합계, 학기별 증감, 축제 모집 인원과 신청서의 격식체가 자료와 맞는다', () => {
  const u = loadUnit('U15'), { A, B, C } = u.data;
  assert.deepEqual(A.tables[0].rows, [['아침', 40], ['저녁', 20]]);
  assert.deepEqual(A.tables[1].rows, [['빨리 나오는 음식', 36], ['들고 가기 편한 음식', 24]]);
  assert.equal(A.survey.n, 60);
  for (const table of A.tables) assert.equal(table.rows.reduce((n, r) => n + r[1], 0), A.survey.n);
  for (const n of [60, 40, 20, 36, 24]) assert.ok(u.writing[0].model.includes(n + '명'));
  assert.deepEqual(B.rows, [['아침', 25, 40], ['저녁', 25, 20]]);
  assert.match(u.writing[1].model, /40명으로 15명 늘었고.*20명으로 5명 줄었다/);
  assert.deepEqual(C.rows, [['배부대', 20, 30], ['체험대', 20, 10]]);
  assert.match(u.cafe.close.before, /㉠.*㉡/);
  assert.ok(sentences(u.cafe.close.model).every(s => s.endsWith('니다.')));
});

test('U16 낭독 모임은 지난달 4명과 이번 달 8명을 각각 정확하게 전해야 한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const row = loadUnit('U16').cafe.frames.find(frame => frame.id === 'u16-f08');
  const say = transcript => judgeLine(specOf(row), { transcript });
  for (const start of ['처음에는', '지난달에는']) {
    const line = (before, now) => `${start} ${before}이 대사를 읽더니 이번 달에는 ${now}이 역할을 나눠요.`;
    for (const [before, now] of [['네 명', '여덟 명'], ['4명', '8명']]) {
      assert.equal(say(line(before, now)).sure, true);
      const swapped = say(line(now, before));
      assert.equal(swapped.verdict, 'note');
      assert.equal(swapped.sure, false);
    }
  }
});

test('U16 회식 관찰 대사는 처음과 나중의 일을 바꾸어 말하면 틀린다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const frames = loadUnit('U16').cafe.frames;
  for (const [id, wrong] of [
    ['u16-f07', '사진을 찍을 때는 분위기가 어색하더니 처음에는 다들 웃었어요.'],
    ['u16-f09', '나중엔 말없이 듣더니 처음엔 우리 이름을 다 기억하더라.'],
  ]) {
    const row = frames.find(frame => frame.id === id);
    const result = judgeLine(specOf(row), { transcript: wrong });
    assert.equal(result.verdict, 'note', id);
    assert.equal(result.sure, false, id);
  }
});

test('U16 첫 대화 설문 분포, 연습 모임 현재 인원과 다음 달 목표, 뒤풀이 역할 인원이 일치한다', () => {
  const u = loadUnit('U16'), { A, B, C } = u.data;
  assert.equal(A.survey.n, 40);
  assert.deepEqual(A.tables[0].rows, [['동아리 활동', 50], ['취미', 30], ['진로', 20]]);
  assert.deepEqual(A.tables[1].rows, [['먼저 이름을 알려 주기', 55], ['옆자리에 앉아 주기', 25], ['함께 주문하기', 20]]);
  for (const table of A.tables) {
    assert.equal(table.rows.reduce((n, r) => n + r[1], 0), 100);
    for (const [, pct] of table.rows) assert.ok(Number.isInteger(A.survey.n * pct / 100));
  }
  for (const pct of [50, 30, 20, 55, 25]) assert.ok(u.writing[0].model.includes(pct + '%'));
  assert.deepEqual(B.rows, [['발음 모임', 3, 6], ['낭독 모임', 4, 8]]);
  assert.match(B.outlook, /낭독 모임에서 10명이 함께 무대/);
  assert.match(u.writing[1].model, /발음 모임은 지난달 3명에서 이번 달 6명으로, 낭독 모임은 같은 기간 4명에서 8명/);
  assert.match(u.writing[1].model, /다음 달에는 낭독 모임 참가자 10명이 함께 무대/);
  assert.deepEqual(C.rows, [['환영 인사', 2, 4], ['소감 발표', 3, 5]]);
});

test('검수 입력은 설문 개요 없는 표 및 제출 서류 없는 공지도 원문대로 읽는다', async () => {
  const { dataText, unitEpisode } = await import('../tools/lib/topik-unit-lines.mjs');
  const data = {
    A: { title: '희망 메뉴', tables: [{ q: '고른 메뉴', unit: '개', rows: [['샌드위치', 2]] }] },
    B: { title: '신청 공지', notice: { condition: '재학생은 신청할 수 있다.' } },
  };
  const unit = { unit: 'U15', data, measure: { B: { id: '공지', data: 'B', 상황: { ko: '안내를 읽으세요.' } } } };
  assert.match(dataText(unit, 'A'), /고른 메뉴.*샌드위치 2개/);
  const situation = unitEpisode(unit).처음보는대사[0].상황;
  assert.match(situation, /재학생은 신청할 수 있다/);
  assert.doesNotMatch(situation, /undefined|null/);
});

test('검수 입력은 연도가 붙은 가격과 열 제목을 생략한 0도 정확히 전달한다', async () => {
  const { dataText } = await import('../tools/lib/topik-unit-lines.mjs');
  const data = {
    A: { title: '가격표', columns: ['상품', '가격(2025)'], rows: [['빵', 1200]], unit: '원' },
    B: { title: '추가 주문', rows: [['빵', 0]], unit: '개' },
  };
  assert.match(dataText({ data }, 'A'), /빵 가격\(2025\) 1200원/);
  assert.match(dataText({ data }, 'B'), /빵 0개/);
});

test('모집 수의 미정·취소·인용은 그 술어가 가리키는 대상에만 적용한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (후행절, 인원 = 40) => judgeLine(spec, { transcript: `아침은 25명입니다. 아니, 아침에는 ${인원}명을 ${후행절}. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.` });
  const 결과 = [
    ['모집하지만 그 인원은 검토 후에 정할 예정이고 시식 장소 결정을 마무리했습니다', '보류'],
    ['모집하지만 그 인원은 검토 후에 최종 결정을 마무리했습니다', '확정'],
    ['모집하기로 했고 지난주 운영진 회의가 취소됐습니다, 그래서 시식 장소는 이미 확정했습니다', '확정'],
    ['모집하기로 했고 지난주 운영진이 취소했습니다, 그래서 시식 장소는 이미 확정했습니다', '미정'],
    ['모집하기로 했고 그 인원은 시식 장소를 다음 주에 확정할 예정이라고 알리면서 신청서에 기입했습니다', '확정'],
    ['모집하기로 했고 그 인원은 검토 후에 확정할 거라고 보고했습니다', '보류'],
    ['모집하지만 그 인원은 아직 미정인 상태입니다', '미정'],
    ['모집하지만 그 인원은 아직 확정되지 않은 상태라 신청서에 임시로 기입합니다', '미정'],
    ['모집하지만 그 인원은 이미 확정된 상태라 신청서에 기입합니다', '확정'],
    ['모집하지만 그 인원은 아직 정하지는 않은 상태입니다', '미정'],
    ['모집하지만 그 인원은 아직 최종 결정이 내려지지 않았습니다', '미정'],
    ['모집하지만 그 인원은 이미 최종 결정이 내려졌습니다', '확정'],
  ];
  for (const [절, 상태] of 결과) {
    const 답 = say(절);
    assert.equal(답.verdict, 상태 === '미정' ? 'note' : 'pass', 절);
    assert.equal(답.sure, 상태 === '확정', 절);
    if (상태 === '미정') assert.equal(답.note.word, '아침 … 40명', 절);
    assert.equal(say(절, 30).note?.word, '아침 … 40명', 절);
  }
});

test('신청서에서 추측이 수요에 붙는지 모집 인원에 붙는지 가린다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = 말 => judgeLine(spec, { transcript: 말 + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.' });
  for (const 이유 of ['아침에 신청자가 더 많을 가능성이 커서', '아침에 신청자가 몰릴 가능성이 더 크기에', '아침에 신청자가 더 많을 가능성이 비교적 크기 때문에', '아침에 신청자가 더 많을 가능성이 조금 커서', '아침에 신청자가 더 많을 가능성이 예상보다 크기에', '저녁에 신청자가 몰릴 가능성이 작아서']) {
    const 핵심 = '아마 ' + 이유 + ' 아침에는 ';
    assert.equal(say(핵심 + '40명, 저녁에는 20명을 모집합니다.').sure, true, 이유);
    assert.equal(say(핵심 + '30명, 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명', 이유);
  }
  assert.equal(say('아침은 25명입니다. 아니, 아마 저희는 정확히 크기에 맞춰 아침에는 40명을 모집합니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  for (const [시작, 끝] of [['모집 인원을', '명으로 정했습니다.'], ['저희 동아리는', '명을 모집합니다.'], ['올해', '명을 모집합니다.'], ['신청서에', '명을 모집한다고 적었습니다.']]) {
    const 문장 = '아마 아침에 신청자가 더 많을 가능성이 크기 때문에 ' + 시작 + ' 아침에는 40명, 저녁에는 20' + 끝;
    assert.equal(say(문장).sure, true, 시작);
  }
  assert.equal(say('아침은 25명입니다. 아니, 아마 저희는 행사장 크기 때문에 아침에는 40명을 모집합니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  for (const 이유 of ['행사장이 예상보다 크기 때문에', '아침 수요가 저희의 예상보다 크기 때문에', '아침 신청 규모 더 커서', '아침 수요가 예상 이상으로 크기 때문에', '아침 수요가 예상 외로 크기에', '아침 선호도가 높을 가능성이 크기에 이번 행사에 대해 말씀드리면']) {
    assert.equal(say('아마 ' + 이유 + ' 아침에는 40명, 저녁에는 20명을 모집합니다.').sure, true, 이유);
  }
  assert.equal(say('아침은 25명입니다. 아니, 아마 모집 인원은 행사장 크기에 근거해 아침에는 40명을 모집합니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  assert.equal(say('아침은 25명입니다. 아니, 아침에는 40명을 모집합니다, 아마 그럴 가능성이 꽤 있습니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  for (const 부사 of ['정말로', '실제로', '참으로', '진짜로', '의외로', '너무나도', '예상대로', '기대대로']) {
    assert.equal(say('아마 행사장이 '+부사+' 크기 때문에 아침에는 40명, 저녁에는 20명을 모집합니다.').sure, true, 부사);
  }
  for (const 명사 of ['통로', '회로', '도로', '복도']) {
    assert.equal(say('아침은 25명입니다. 아니, 아마 저희는 '+명사+' 크기 때문에 아침에는 40명을 모집합니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명', 명사);
  }
  assert.equal(say('아침은 25명입니다. 아니, 아침에는 40명을 모집합니다, 아마 그럴 가능성이 어느 정도 있습니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명');
  for (const modifier of ['대략', '대강', '적당히', '되도록 잘']) {
    assert.equal(say('아침은 25명입니다. 아니, 아마 저희는 크기에 '+modifier+' 맞춰 아침에는 40명을 모집합니다. 저녁에는 20명을 모집합니다.').note?.word, '아침 … 40명', modifier);
  }
  const 정정 = '아침은 25명입니다. 아니, 아침에는 40명을 모집';
  const 저녁 = '. 저녁에는 20명을 모집합니다.';
  for (const 추측 of ['그럴 수도 있다고 여깁니다', '그럴 수 있다고 봅니다', '그럴 수도 있다고 추정합니다', '그럴 수도 있을 듯합니다', '그럴 수도 있을 듯싶습니다', '그럴 가능성도 있습니다']) {
    assert.equal(say(정정 + '합니다, 아마 ' + 추측 + 저녁).note?.word, '아침 … 40명', 추측);
  }
  const 해요체추정 = say(정정 + '합니다, 아마 그럴 수도 있을 듯하네요' + 저녁);
  assert.equal(해요체추정.note?.kind, 'ending');
  assert.equal(해요체추정.sure, false);
  for (const 미정 of ['아직 확정되지 않았으나 신청서에 임시로 기입합니다', '최종 결정을 지금까지도 내리지 못했습니다', '최종 결정을 여태 내리지 못했습니다', '아직 확정되지 않았기 때문에 신청서에 임시로 기입합니다', '아직 확정되지 않았기에 신청서에 임시로 기입합니다', '최종 결정을 여태까지 단 한 번도 내리지 못했습니다', '아직 확정하지 못하여 신청서에 임시로 기입합니다', '확정되지 않아서 신청서에 임시로 기입합니다']) {
    assert.equal(say(정정 + '하지만 그 인원은 ' + 미정 + 저녁).note?.word, '아침 … 40명', 미정);
  }
});

test('신청서를 검토하는 단계와 실제로 확정할 대상을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (설명, 인원 = 40) => judgeLine(spec, { transcript: `아침은 25명입니다. 아니, 아침에는 ${인원}명을 모집하지만 그 인원은 ${설명}. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.` });
  for (const 단계 of ['신청서를 살펴보고', '자료를 먼저 꼼꼼히 확인하고', '참가 명단을 검토한 뒤']) {
    const 인원일정 = 단계 + ' 다음 주에 확정할 예정이라고 보고했습니다';
    assert.equal(say(인원일정).verdict, 'pass', 단계);
    assert.equal(say(인원일정).sure, false, 단계);
    assert.equal(say(인원일정, 30).note?.word, '아침 … 40명', 단계);
    assert.equal(say(단계 + ' 시식 장소를 다음 주에 확정할 예정이라고 알리면서 신청서에 기입했습니다').sure, true, 단계);
  }
  assert.equal(say('시식 장소는 신청서를 검토하면서 다음 주에 확정할 예정이라고 알리면서 신청서에 기입했습니다').sure, true);
  assert.equal(say('동아리 신청서를 살펴보고 확정을 마쳤습니다').sure, true);
  const 검토 = '시식 장소를 검토 중이며 ';
  const 알림 = '다음 주에 확정할 거라고 알리면서 신청서에 기입했습니다';
  assert.equal(say(검토 + 알림).sure, true);
  for (const 대상 of ['그 인원을 ', '인원은 ']) assert.equal(say(검토 + 대상 + 알림).sure, false, 대상);
  assert.equal(say(검토 + '다음 주에 확정할 거라고 보고했습니다').sure, false);
  assert.equal(say(검토 + '다음 주에 확정할 거라고 알리면서 행사 장소를 신청서에 기입했습니다').sure, false);
  for (const 미정 of ['최종 결정을 아직 내리지 못했습니다', '아직 정하지 않은 상황입니다',
    '아직 확정되지 않은 채로 신청서에 임시로 기입합니다']) assert.equal(say(미정).note?.word, '아침 … 40명', 미정);
  for (const 완료 of ['운영진과 논의를 끝낸 뒤에는 이미 확정했습니다', '신청 현황을 다시 살펴본 뒤 확정했습니다',
    '지난 학기 신청서를 참고하여 확정했습니다', '최종 결정을 마침내 내렸습니다']) assert.equal(say(완료).sure, true, 완료);
  assert.equal(say('학생 의견을 다시 수렴하고 나서 다음 주에 확정합니다').note?.word, '아침 … 40명');
  assert.equal(say('학생 의견을 다시 수렴하고 나서 확정했습니다').sure, true);
});

test('모집 인원의 결정 대상과 시간대 수식, 결정 부정을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = body => judgeLine(spec, {transcript: body + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const morning = '아침은 25명입니다. 아니, 아침에는 40명을 ';
  const evening = '. 저녁에는 20명을 모집합니다.';
  for (const form of ['검토하면서', '검토 중이며']) {
    const comment = ' ' + form + ' 다음 주에 확정할 거라고 알리면서 신청서에 기입했습니다';
    const quantity = morning + '모집하지만 그 인원은 ';
    assert.equal(say(quantity + '신청 현황을' + comment + evening).sure, false, form);
    assert.equal(say(quantity + '시식 장소를' + comment + evening).sure, true, form);
  }
  for (const first of ['아침 시간대는', '신청자가 많은 아침에는', '아침 것은']) {
    const amounts = '아침에는 40명, 저녁에는 20명을 모집합니다. ';
    const later = first + ' 정했지만 저녁에는 아직 정하지 못했습니다.';
    assert.equal(say(amounts + '모집 인원은 ' + later).note?.word, '저녁 … 20명', first);
    assert.equal(say(amounts + '시식 장소는 ' + later).note, null, first);
    assert.equal(say(amounts + '시식 장소는 ' + first + ' 정했지만 저녁에는 20명으로 할지 아직 정하지 못했습니다.').note?.word, '저녁 … 20명', first);
  }
  assert.equal(say(morning + '모집하기로 아직 안 정했습니다' + evening).note?.word, '아침 … 40명');
  const fixed = '아침에는 40명, 저녁에는 20명을 모집합니다. ';
  const basis = ' 아침에는 신청서를 바탕으로 정했지만 저녁에는 아직 정하지 못했습니다.';
  assert.equal(say(fixed + '모집 인원을' + basis).note?.word, '저녁 … 20명');
  assert.equal(say(fixed + '시식 장소를' + basis).note, null);
  for (const decision of ['시식 장소부터 정했고', '시식 장소는 이미 전부 정했습니다.']) {
    assert.equal(say(fixed + decision + ' 저녁에는 아직 정하지 못했습니다.').note, null, decision);
  }
  for (const decision of ['모집 인원부터 정했고', '모집 인원은 이미 전부 정했습니다.', '그러고 보니']) {
    assert.equal(say(fixed + decision + ' 저녁에는 아직 정하지 못했습니다.').note?.word, '저녁 … 20명', decision);
  }
  for (const introduction of [' 말인데요, 아침에는 정했지만', '에 대해서는 아침에는 정했지만',
    '에 관해 아침에는 정했지만', '에 대해서 말씀드리겠습니다. 아침에는 정했습니다.']) {
    const later = introduction + ' 저녁에는 아직 정하지 못했습니다.';
    assert.equal(say(fixed + '시식 장소' + later).note, null, introduction);
    assert.equal(say(fixed + '모집 인원' + later).note?.word, '저녁 … 20명', introduction);
  }
  const afterDiscussion = '에 대해 논의한 뒤 아침에는 정했지만 저녁에는 아직 정하지 못했습니다.';
  assert.equal(say(fixed + '모집 인원은 시식 장소' + afterDiscussion).note?.word, '저녁 … 20명');
  assert.equal(say(fixed + '시식 장소는 모집 인원' + afterDiscussion).note, null);
  assert.equal(say(morning + '모집하기로 어제 정했습니다' + evening).sure, true);
});

test('모집 인원을 말할 때 아직 열린 선택과 이미 끝난 결정을 구별한다', async () => {
  const {judgeLine} = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = body => judgeLine(spec, {transcript: body + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  const corrected = '아침은 25명입니다. 아니, 아침에는 40명을 모집하지만 그 인원은 ';
  const evening = '. 저녁에는 20명을 모집합니다.';
  for (const detail of ['신청서를 작성하고 다음 주에 확정하겠다고 보고했습니다',
    '모집 인원을 검토하고 있으며 다음 주에 확정할 거라고 알리면서 신청서에 기입했습니다']) {
    assert.equal(say(corrected + detail + evening).sure, false, detail);
  }
  for (const detail of ['시식 장소를 검토하고 있으며 다음 주에 확정할 거라고 알리면서 신청서에 기입했습니다',
    '운영진과 논의를 마치고 확정했습니다', '신청 현황을 면밀히 살펴 확정했습니다', '운영진 회의에서 먼저 확정을 마쳤습니다']) {
    assert.equal(say(corrected + detail + evening).sure, true, detail);
  }
  for (const detail of ['최종 결정을 아직까지 내리지 못했습니다', '아직 확정되지 않았지만 신청서에 임시로 기입합니다',
    '학생 의견을 충분히 반영해서 다음 주에 확정합니다']) {
    assert.equal(say(corrected + detail + evening).note?.word, '아침 … 40명', detail);
  }
  const fixed = '아침에는 40명, 저녁에는 20명을 모집합니다. ';
  assert.equal(say(fixed + '시식 장소는 아침에는 주민 센터로 정했습니다. 저녁에는 아직 정하지 못했습니다.').note, null);
  for (const choice of ['20명 정도로 할지', '20명 또는 25명 중에서']) {
    const undecided = fixed + '저녁에는 ' + choice + ' 아직 정하지 못했습니다.';
    assert.equal(say(undecided).note?.word, '저녁 … 20명', choice);
    assert.equal(say(undecided + ' 이제 저녁에는 20명을 모집합니다.').sure, true, choice);
  }
});

test('U15 희망자와 신청 인원은 시식 행사명이 붙어도 같은 지표로 비교한다', async () => {
  const { checkSpec, judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (subject, direction, count = 20, target = spec) => judgeLine(target, {transcript:
    '아침에는 40명을 모집하고, ' + subject + ' 지난 학기보다 ' + direction + ' 저녁에는 ' + count
    + '명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  for (const event of ['', '시식 ', '시식회 ', '시식회의 ']) {
    for (const metric of ['희망자가', '희망 인원이', '신청자가', '신청 인원이', '신청 인원 수가', '지원자 수가']) {
      const subject = event + metric;
      assert.equal(say(subject, '적은').sure, true, subject);
      assert.equal(say(subject, '많은').note?.word, '저녁 … 20명', subject);
    }
    for (const actual of ['참석자 수가', '참가 인원이', '참여자가']) {
      assert.equal(say(event + actual, '많은').sure, true, event + actual);
      assert.equal(say(event + actual, '많은', 25).note?.word, '저녁 … 20명', event + actual);
    }
  }
  for (const subject of ['다른 행사 신청자가', '다른 시식회 희망자가', '체육대회 신청 인원이']) {
    assert.equal(say(subject, '많은').sure, true, subject);
  }
  const sports = {...spec, pairColumn: {...spec.pairColumn, subjects: ['희망자'], subjectEvents: ['체육대회']}};
  assert.equal(say('체육대회의 희망자가', '많은', 20, sports).note?.word, '저녁 … 20명');
  assert.equal(say('시식회의 희망자가', '많은', 20, sports).sure, true);
  for (const invalid of [[], '시식회', ['']]) {
    assert.ok(checkSpec({...spec, pairColumn: {...spec.pairColumn, subjectEvents: invalid}}).some(s => s.includes('subjectEvents')));
  }
  assert.ok(checkSpec({...spec, pairColumn: {...spec.pairColumn, subjects: undefined}}).some(s => s.includes('subjectEvents')));
});

test('U15 정정한 인원의 결정 시점은 요일·월말·현재 장소와 취소 시점에 따라 판정한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = body => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 ' + body
    + '. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
  for (const [decision, record, confirmed] of [
    ['이번 주 금요일', '월요일', false], ['이번 주 월요일', '금요일', true],
    ['금요일', '이번 주 월요일', false], ['월요일', '이번 주 금요일', true],
  ]) {
    const result = say('모집하기로 ' + decision + '에 확정하고 ' + record + '에 신청서에 기입했습니다');
    assert.equal(result.note?.word ?? null, confirmed ? null : '아침 … 40명');
    assert.equal(result.sure, confirmed);
  }
  for (const [decided, pending, confirmed] of [
    ['오늘 오전', '지난달 말 오후에도', true], ['어제 오전', '지난달 말 오후에도', false],
    ['어제 오후', '지난달 말 오전에도', true], ['어제 오전', '지난달 말에는', false],
    ['어제 오전', '지난달 마지막 날 오후에도', false], ['어제 오전', '지난달 초순 오후에도', true],
  ]) {
    const result = say('모집하기로 ' + decided + '에 결정했고 그 인원은 ' + pending + ' 아직 확정되지 않았습니다');
    assert.equal(result.note?.word ?? null, confirmed ? null : '아침 … 40명');
    assert.equal(result.sure, confirmed);
  }
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    for (const where of ['도서관 회의실에서', '제가 있는 교실에서']) {
      assert.equal(say(frame + '지금 ' + where + ' 공식적으로 확정합니다').sure, true);
      assert.equal(say(frame + '다음 주 ' + where + ' 공식적으로 확정합니다').sure, false);
    }
    assert.equal(say(frame + '재차 확정합니다').sure, true);
    assert.equal(say(frame + '다음 주에 재차 확정합니다').note?.word, '아침 … 40명');
  }
  for (const reference of ['', '그 결정은 ']) for (const when of ['직전', '직후']) {
    const body = '모집하기로 했고 ' + reference + '지난주 금요일 밤 8시 ' + when + '에 ';
    assert.equal(say(body + '취소했습니다').note?.word, '아침 … 40명');
    const retained = say(body + '취소하지 않았습니다');
    assert.deepEqual([retained.verdict, retained.sure, retained.checks.numbers], ['pass', false, true]);
  }
});

test('U15 다음 회의의 예정, 현재 결정의 반복과 행사명 어절을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const goal = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const say = text => judgeLine(spec, {transcript: text + goal});
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const decide = modifier => say('아침은 25명입니다. 아니, 아침에는 40명을 ' + frame + modifier
      + ' 확정합니다. 저녁에는 20명을 모집합니다.');
    for (const time of ['바로 다음번 운영진 회의에서 공식적으로', '바로 다음번에 있을 회의에서',
      '다음 주에 다시 한 번 더']) {
      assert.equal(decide(time).note?.word, '아침 … 40명', frame + time);
    }
    for (const present of ['지금 운영진 회의에서 공식적으로', '바로 운영진 회의실에서',
      '다시 한 번 더', '또다시 한 번 더']) {
      assert.equal(decide(present).sure, true, frame + present);
    }
  }
  for (const [name, sameEvent] of [['시식 회의 신청자가', false], ['시식 회의의 신청자가', false],
    ['시식회의 신청자가', true], ['시식회 신청 인원이', true]]) {
    const row = (direction, count) => say('아침에는 40명을 모집하고, ' + name + ' 지난 학기보다 '
      + direction + ' 저녁에는 ' + count + '명을 모집합니다.');
    assert.equal(row('많은', 20).note?.word ?? null, sameEvent ? '저녁 … 20명' : null, name);
    assert.equal(row('많은', 20).sure, !sameEvent, name);
    assert.equal(row('적은', 20).sure, true, name);
    assert.equal(row('많은', 25).note?.word, '저녁 … 20명', name);
  }
});

test('U15 바로 뒤에 오는 회의 일정과 지금 확정하는 장소를 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const decide = where => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 '
      + frame + where + ' 공식적으로 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
    for (const schedule of ['바로 일주일 뒤 회의에서', '바로 곧 열릴 회의에서', '바로 이따 회의에서',
      '바로 이따 회의실에서', '지금 이틀 후 회의에서']) {
      const result = decide(schedule);
      assert.deepEqual([result.note?.word, result.sure], ['아침 … 40명', false], schedule);
    }
    for (const present of ['바로 운영진 회의실에서', '지금 운영진 회의에서', '바로 이 회의에서',
      '바로 지금 진행 중인 운영진 회의에서', '바로 옆 회의실에서', '지금 제가 있는 교실에서']) {
      assert.equal(decide(present).sure, true, present);
    }
  }
});

test('U15 지금 확정하는 회의의 주최자와 다음번 일정을 구별하고 반복 표현을 수량에서 제외한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const say = when => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 '
      + frame + when + ' 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
    for (const scheduled of ['바로 다음번부터 운영진 회의에서 공식적으로', '지금 차기 운영진 회의에서 공식적으로',
      '지금 이번에 열릴 회의에서', '다음 주에 다시 한 번만 더']) {
      assert.equal(say(scheduled).note?.word, '아침 … 40명', scheduled);
    }
    for (const current of ['지금 차기 운영진의 회의에서 공식적으로', '지금 이번에 열린 회의에서 공식적으로',
      '지금 차기 운영진의 이번에 열린 회의에서', '다시 한 번만 더', '한 번만 더 공식적으로']) {
      const r = say(current);
      assert.deepEqual([r.sure, r.checks.numbers], [true, false], current);
    }
  }
  const once = {id: 'once', to: 'staff', ending: ['formal'], minSyllables: 5, keys: [], line: '운영진은 딱 1번만 더 확정합니다.'};
  for (const [count, mismatch] of [['한', false], ['두', true]]) {
    const r = judgeLine(once, {transcript: '운영진은 딱 ' + count + ' 번만 더 확정합니다.'});
    assert.deepEqual([r.sure, r.checks.numbers], [!mismatch, mismatch], count);
  }
});

test('U15 지금과 현재가 가리키는 장소는 기관 이름과 길이에 관계없이 받아들인다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const say = where => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 ' + frame
      + where + ' 공식적으로 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
    for (const location of ['지금 주민 센터에서', '지금 학생 식당에서', '현재 본관 회의실에서', '지금 동아리 방에서',
      '지금 긴급 회의에서', '현재 임원 회의에서', '지금 우리 지역 신입 운영 위원 연합 간담회에서',
      '지금 이미 시작된 임원 회의에서', '지금 내일 떠날 선배의 회의에서', '지금 어느 마을 주민 센터에서',
      '지금 신입생을 돕는 주민 센터에서']) {
      assert.equal(say(location).sure, true, frame + location);
    }
    for (const schedule of ['지금 곧 시작될 임원 회의에서', '지금 이미 취소된 임원 회의에서',
      '지금 내일 선배의 회의에서', '지금 지난주 끝난 주민 간담회에서', '바로 일주일 뒤 회의에서']) {
      assert.equal(say(schedule).note?.word, '아침 … 40명', frame + schedule);
    }
    for (const object of ['지금 시식 장소를 주민 센터에서', '지금 영수증을 학생 식당에서']) {
      assert.equal(say(object).sure, false, frame + object);
    }
  }
});

test('U15 여러 어절로 적은 회의 주최자와 다시 한 번만 확정한다는 말을 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const say = when => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 ' + frame
      + when + ' 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
    for (const current of ['지금 구청 회의실에서 공식적으로', '지금 차기 학생회 임원들의 회의에서 공식적으로',
      '지금 차기 지역 주민 자치 대표단 임원들의 회의에서', '다시 한 번만', '다시 한 번 더', '다시 한 번만 더']) {
      const result = say(current);
      assert.deepEqual([result.sure, result.checks.numbers], [true, false], current);
    }
    for (const future of ['지금 차기 학생회 임원들 회의에서', '지금 차기 임원들의 다음 주 회의에서',
      '다음 주에 다시 한 번만']) assert.equal(say(future).note?.word, '아침 … 40명', future);
  }
  for (const target of ['2번', '두 번']) {
    const twice = {id: 'twice', line: '운영진은 딱 ' + target + '만 더 확정합니다.', to: 'staff', ending: ['formal'], keys: []};
    for (const [spoken, mismatch] of [['한 번', true], ['두 번', false], ['2번', false]]) {
      const result = judgeLine(twice, {transcript: '운영진은 딱 ' + spoken + '만 더 확정합니다.'});
      assert.deepEqual([result.sure, result.checks.numbers], [!mismatch, mismatch], target + ' / ' + spoken);
    }
  }
});

test('U15 회의가 열릴 때와 주최자가 떠날 때를 분리하고 시점에 붙은 조사도 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const say = when => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 '
      + frame + when + ' 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
    for (const when of ['지금 곧 열릴 운영진의 회의에서', '지금 곧 개최될 운영진의 회의에서',
      '지금 내일쯤 회의에서', '지금 다음주쯤 회의에서', '지금 이따가 회의에서', '지금 내일모레 회의에서']) {
      assert.equal(say(when).note?.word, '아침 … 40명', frame + when);
    }
    for (const when of ['지금 내일 떠날 선배의 회의에서', '지금 내일쯤 부임할 선배의 회의에서', '지금 내일 출국할 선배의 회의에서', '지금 모레 이사할 친구의 회의에서',
      '지금 방금 열린 운영진의 회의에서']) assert.equal(say(when).sure, true, frame + when);
  }
});

test('일반 대사의 명시적 횟수, 출구 번호와 연령대는 재진술 서두와 독립적으로 대조한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const rows = [
    ['운영진은 딱 한 번만 확정합니다.', '운영진은 딱 1번만 확정합니다.', true],
    ['운영진은 딱 한 번만 확정합니다.', '운영진은 딱 두 번만 확정합니다.', false],
    ['운영진은 딱 두 번만 확정합니다.', '운영진은 딱 한 번만 확정합니다.', false],
    ['3번 출구에서 만납니다.', '다시 한번 말씀드리면, 3번 출구에서 만납니다.', true],
    ['3번 출구에서 만납니다.', '한 번 더 말씀드리면, 1번 출구에서 만납니다.', false],
    ['20대 학생이 발표합니다.', '한 번 더 말씀드리면, 20대 학생이 발표합니다.', true],
    ['20대 학생이 발표합니다.', '한번 더 말씀드리면, 30대 학생이 발표합니다.', false],
    ['20대 학생이 내일 공연을 한다고 해서 미리 예약했습니다.', '20대 학생이 내일 공연을 한대 그래서 미리 예약했습니다.', true],
    ['차량은 2대 필요합니다.', '차량은 한대 필요합니다.', false],
  ];
  for (const [line, transcript, correct] of rows) {
    const result = judgeLine({id: 'general-number', to: 'staff', line, keys: []}, {transcript});
    assert.deepEqual([result.sure, result.checks.numbers], [correct, !correct], transcript);
  }
});

test('U15 회의 주최자를 꾸미는 절 다음의 일정과 단 한 차례의 현재 확정을 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const frame of ['모집하기로 ', '모집하지만 그 인원은 ']) {
    const say = when => judgeLine(spec, {transcript: '아침은 25명입니다. 아니, 아침에는 40명을 '
      + frame + when + ' 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.'});
    for (const host of ['차기 학생회가 주관하는', '차기 학생회 임원들이 주최하는']) {
      assert.equal(say('지금 ' + host + ' 회의에서').sure, true, host);
      assert.equal(say('지금 ' + host + ' 다음 주의 회의에서').note?.word, '아침 … 40명', host);
    }
    for (const repeat of ['딱 한 번만', '다시 한 차례만', '다시 한 차례만 더']) {
      assert.equal(say(repeat).sure, true, repeat);
      assert.equal(say('다음 주에 ' + repeat).note?.word, '아침 … 40명', repeat);
    }
  }
  for (const [target, spoken, equal] of [['한 차례', '1번', true], ['2번', '두 차례', true],
    ['두 차례', '한 차례', false], ['한 차례', '두 차례', false]]) {
    const line = count => '운영진은 딱 ' + count + '만 확정합니다.';
    const r = judgeLine({id: 'frequency', to: 'staff', line: line(target), keys: []}, {transcript: line(spoken)});
    assert.deepEqual([r.sure, r.checks.numbers], [equal, !equal], target + ' / ' + spoken);
  }
});

test('앞서 말한 수가 어느 행인지 확인된 경우에만 그 행의 모집 인원을 되묻는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const say = (설명, 아침 = 40) => judgeLine(spec, {transcript:
    `아침에는 ${아침}명, 저녁에는 20명을 모집합니다. ${설명}. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`});
  for (const 설명 of ['아까 말한 수는 다음 주에 결정합니다', '앞서 언급한 인원은 아직 미정입니다']) {
    const 답 = say(설명);
    assert.equal(답.verdict, 'pass', 설명);
    assert.equal(답.sure, false, 설명);
    assert.equal(say(설명, 30).note?.word, '아침 … 40명', 설명);
  }
  for (const [행, 값] of [['아침', 40], ['저녁', 20]]) {
    assert.equal(say(`아까 말한 ${행} 인원은 아직 미정입니다`).note?.word, `${행} … ${값}명`);
    assert.equal(say(`앞서 언급한 ${행}의 모집 인원은 아직 미정입니다`).note?.word, `${행} … ${값}명`);
  }
  assert.equal(say('앞서 언급한 저녁 인원은 아직 미정이고 지금은 신청서를 작성합니다').note?.word, '저녁 … 20명');
  assert.equal(say('앞서 언급한 저녁 인원은 아직 미정이고 신청자가 많다면 늘리겠습니다').note?.word, '저녁 … 20명');
  assert.equal(say('앞서 언급한 저녁 인원은 아직 미정이지만 신청서는 작성합니다').note?.word, '저녁 … 20명');
  const 인용 = '앞서 언급한 저녁 인원은 미정이고 신청서를 작성한다는 보도는 틀렸습니다';
  assert.deepEqual([say(인용).note, say(인용).sure], [null, false]);
  for (const 인용절 of [
    '오늘 신청서를 접수한다는 학생회 공지는 사실이 아닙니다',
    '오늘 신청서를 접수한다는 어제 공개된 학생회 보도는 사실이 아닙니다',
    '오늘 신청서를 접수한다는 안내문은 사실이 아닙니다',
    '신청서를 작성한다고 하셨습니다',
    '신청서를 작성한다고 담당자가 말했습니다',
  ]) {
    const 결과 = say('앞서 언급한 저녁 인원은 미정이고 '+인용절);
    assert.deepEqual([결과.note, 결과.sure], [null, false], 인용절);
  }
  const 해요체 = say('앞서 언급한 저녁 인원은 미정이고 신청서를 작성한다고 했어요');
  assert.deepEqual([해요체.note?.kind, 해요체.sure], ['ending', false]);
  assert.equal(say(인용, 30).note?.word, '아침 … 40명');
  assert.equal(say('아까 말한 시식 담당 인원은 아직 미정입니다').sure, true);
  assert.equal(say('아까 말한 저녁 인원은 이미 확정했습니다').sure, true);
  assert.equal(say('아까 말한 저녁 인원은 학교에서 결정합니다').sure, true);
  assert.notEqual(say('아까 말한 저녁 인원은 아직 미정이에요?').note?.kind, 'missing');
});

test('U15-B 신청서에는 각 시간대의 최종 모집 인원이 있어야 한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const answers = [spec.line, ...spec.variants, spec.line.replace('40명', '마흔 명').replace('20명', '스무 명')];
  // 원고는 아침과 저녁의 최종 모집 인원을 묻는다. 완성한 답 뒤에서도 학생이 직접 취소한 행은 다시 묻는다.
  for (const [row, quantity] of spec.orderedPairs) {
    for (const answer of answers) {
      const withdrawn = answer + ' ' + row + ' 인원은 아직 미정입니다.';
      const result = judgeLine(spec, {transcript: withdrawn});
      assert.equal(result.note?.word, row + ' … ' + quantity, withdrawn);
      assert.equal(result.sure, false, withdrawn);
      const final = withdrawn + ' 아니, ' + row + '에는 ' + quantity + '을 모집합니다.';
      assert.equal(judgeLine(spec, {transcript: final}).sure, true, final);
      const explicit = withdrawn + ' ' + row + '의 최종 모집 인원은 ' + quantity + '입니다.';
      assert.equal(judgeLine(spec, {transcript: explicit}).sure, true, explicit);
      for (const correction of ['', '아니, ']) {
        const revised = row + ' 인원은 아직 미정입니다. ' + correction + answer;
        assert.equal(judgeLine(spec, {transcript: revised}).sure, true, revised);
      }
    }
    const statement = row + ' 인원은 아직 미정입니다.';
    for (const intro of ['다음 문장은 학생회 공지를 그대로 인용합니다.', '학생회 공지에는 이렇게 쓰여 있습니다.']) {
      const quoted = spec.line + ' ' + intro + ' ' + statement;
      const answer = judgeLine(spec, {transcript: quoted});
      assert.deepEqual([answer.verdict, answer.sure, answer.note], ['pass', false, null], quoted);
      assert.equal(judgeLine(spec, {transcript: quoted + ' ' + statement}).note?.word, row + ' … ' + quantity);
    }
    for (const detail of [
      '지난 학기 ' + row + ' 인원은 아직 미정입니다.',
      '다른 행사의 ' + row + ' 모집 인원은 아직 미정입니다.',
      '공지에는 ' + row + ' 인원이 아직 미정이라고 적혀 있습니다.',
      row + ' 인원은 미정이 아닙니다.',
    ]) {
      const result = judgeLine(spec, {transcript: spec.line + ' ' + detail});
      assert.notEqual(result.note?.kind, 'missing', detail);
    }
  }
});

test('U15-B는 학교 안내를 따른 수치와 학습자가 자기 계획으로 확정한 수치를 구별한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card), intro = '학교에서 받은 안내에 적힌 대로, ';
  const wrong = card.말.replace('저녁에는 20명', '저녁에는 25명');
  for (const [transcript, expected] of [
    [intro + card.말, ['pass', false, null]],
    [intro + wrong, ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '저녁에는 25명을 모집합니다.', ['pass', false, null]],
    [intro + '제 최종 모집 계획은 ' + card.말, ['pass', true, null]],
    [intro + '제 최종 모집 계획은 ' + wrong, ['note', false, '저녁 … 20명']],
    [intro + card.말 + ' 저는 이 두 수치를 우리 동아리의 최종 모집 인원으로 확정했습니다.', ['pass', true, null]],
    [intro + card.말 + ' 저는 이 두 수치를 우리 동아리 최종 모집 인원으로 확정했습니다.', ['pass', true, null]],
    [intro + card.말 + ' 이 두 수치가 우리 동아리의 최종 모집 인원입니다.', ['pass', true, null]],
    [intro + card.말 + ' 이 두 수치가 다른 동아리의 최종 모집 인원입니다.', ['pass', false, null]],
    ['학교에서 받은 안내에 적힌대로, ' + card.말, ['pass', false, null]],
    ['학교 안내대로, ' + card.말, ['pass', false, null]],
    ['우리 동아리 신청서에 적은 대로, ' + card.말, ['pass', true, null]],
    [card.말 + ' ' + intro + '제 신청서에는 저녁에 25명을 모집한다고 적었습니다.', ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '제 계획으로는 저녁에 25명을 모집합니다.', ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했습니다.', ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했다는 학생회 공지를 읽었습니다.', ['pass', false, null]],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했던 안을 취소했습니다.', ['pass', false, null]],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했던 안을 취소하고 저녁에는 20명을 모집하기로 했습니다.', ['pass', false, null]],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했던 안을 취소하고 30명을 모집하기로 했습니다.', ['note', false, '저녁 … 20명']],
    [intro + card.말 + ' 저는 이 두 수치를 우리 동아리 최종 모집 인원으로 확정했다는 공지를 읽었습니다.', ['pass', false, null]],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했다고 말씀드립니다.', ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했다고 지금 말씀드리는 겁니다.', ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했다고 신청서에 적었습니다.', ['note', false, '저녁 … 20명']],
    [card.말 + ' ' + intro + '저는 저녁에는 담당자가 25명을 모집하기로 했다고 말씀드립니다.', ['pass', false, null]],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 했다고 전해 들었습니다.', ['pass', false, null]],
    [card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 하였습니다.', ['note', false, '저녁 … 20명']],
    [intro + '저는 아침에는 40명, 저녁에는 20명을 모집하기로 했다고 신청서에 적었습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', true, null]],
    [intro + '저는 아침에는 40명, 저녁에는 25명을 모집하기로 했다고 신청서에 적었습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['note', false, '저녁 … 20명']],
    [intro + '저는 아침에는 40명, 저녁에는 20명을 다른 동아리 측에서 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', false, null]],
    [intro + '저는 아침에는 40명, 저녁에는 20명을 다른 동아리에서 자체적으로 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', false, null]],
    [intro + '저는 다른 동아리에서 우리 팀이 아침에는 40명, 저녁에는 20명을 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', true, null]],
    [intro + '저는 아침에는 40명, 저녁에는 20명을 모집하기로 했다고 우리 동아리 신청서에 적었습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', true, null]],
    [intro + '저는 아침에는 40명, 저녁에는 25명을 모집하기로 했다고 우리 동아리 신청서에 적었습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['note', false, '저녁 … 20명']],
    [intro + '저는 아침에는 40명, 저녁에는 20명을 학교 강당에서 직접 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', true, null]],
    [intro + '저는 학교 측에서 아침에는 40명, 저녁에는 20명을 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', false, null]],
    [intro + '저는 아침에는 40명, 저녁에는 25명을 카페에서 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['note', false, '저녁 … 20명']],
    [intro + '저는 학교 쪽에서 아침에는 40명, 저녁에는 20명을 자체적으로 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', false, null]],
    [intro + '저는 동아리 연합회에서 아침에는 40명, 저녁에는 20명을 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', false, null]],
    [intro + '저는 강당 쪽에서 아침에는 40명, 저녁에는 20명을 직접 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', true, null]],
    [intro + '저는 다른 학과에서 우리 팀이 아침에는 40명, 저녁에는 20명을 자체적으로 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.', ['pass', true, null]],
    [intro + '신청서를 열었습니다. ' + card.말, ['pass', true, null]],
    ['다음 문장은 학교에서 받은 안내를 그대로 인용합니다. ' + card.말, ['note', false, '아침 … 40명']],
  ]) {
    const { verdict, sure, note } = judgeLine(spec, { transcript });
    assert.deepEqual([verdict, sure, note?.word ?? null], expected, transcript);
  }
  for (const ending of ['했죠', '했고요']) {
    const transcript = card.말 + ' ' + intro + '저는 저녁에는 25명을 모집하기로 ' + ending + '.';
    const result = judgeLine(spec, { transcript });
    assert.equal(result.note?.kind, 'ending', ending);
    assert.equal(result.checks.numbers, true, ending);
  }
});

test('U15-B는 시식 행사와 온라인을 모집 장소로, 표의 쪽은 시간대로 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const rowAliases = { ...spec, orderedPairs: [[['아침', '오전 시간대'], '40명'], [['저녁', '오후 시간대'], '20명']] };
  for (const [context, independent, rowSpec = spec] of [
    ['이번 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['이번 시식회에서 아침에는 40명, 저녁에는', true],
    ['온라인에서 아침에는 40명, 저녁에는', true],
    ['아침 쪽은 40명, 저녁 쪽은', true],
    ['오전 시간대 쪽은 40명, 오후 시간대 쪽은', true, rowAliases],
    ['시식 행사 주최 측에서 아침 쪽은 40명, 저녁 쪽은', false],
    ['시식 행사에서 담당자가 아침에는 40명, 저녁에는', false],
    ['온라인 연합회에서 아침에는 40명, 저녁에는', false],
    ['다른 행사에서 아침에는 40명, 저녁에는', false],
    ['다른 시식 행사에서 그 행사의 참가자로 아침에는 40명, 저녁에는', false],
    ['다른 동아리의 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['다른 학과 시식회에서 아침에는 40명, 저녁에는', false],
    ['이번 시식 행사가 아닌 다른 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['다른 학과의 강당에서 아침에는 40명, 저녁에는', true],
    ['다른 행사에서 우리 시식회 참가자로 아침에는 40명, 저녁에는', true],
    ['저희 동아리의 이번 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['다른 행사에서 우리 시식회에 참가할 사람을 아침에는 40명, 저녁에는', true],
    ['다른 행사에서 우리 시식회에 참여하는 학생들을 아침에는 40명, 저녁에는', true],
    ['다른 행사에서 우리 시식회에 참석할 신청자를 학교 강당에서 아침에는 40명, 저녁에는', true],
    ['다른 행사에서 다른 학과 시식회에 참석할 신청자를 아침에는 40명, 저녁에는', false],
    ['다른 행사에서 우리 시식회 참가자를 만난 뒤 그 행사의 참가자로 아침에는 40명, 저녁에는', false],
    ['다른 행사에서 우리 시식회에 참가할 사람을 제외하고 아침에는 40명, 저녁에는', false],
    ['이번 학교 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['다른 교내 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['다음 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['친구의 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['학생회의 시식 행사에서 그 행사의 참가자로 아침에는 40명, 저녁에는', false],
    ['학생회의 시식 행사에서 우리 시식회 참가자로 아침에는 40명, 저녁에는', true],
    ['저희 반의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['이번 학기의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['올해의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['다음 주 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['다음 달 우리 시식회에서 아침에는 40명, 저녁에는', true],
    ['다음 학기의 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['지난 학기와 달리 이번 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['다른 학과와 함께 우리 시식회에서 아침에는 40명, 저녁에는', true],
    ['저희 학교 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['저희 한국어 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['우리 요리 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['우리 학교 학생회의 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['우리 학교 학생회의 시식 행사에서 우리 시식회 참가자로 아침에는 40명, 저녁에는', true],
    ['다른 대학과 공동 시식회에서 아침에는 40명, 저녁에는', true],
    ['다른 대학과 우리 시식회에서 아침에는 40명, 저녁에는', true],
    ['저희 전통 놀이 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['저희 요가 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['저희 마을 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['저희 진로 동아리의 시식 행사에서 아침에는 40명, 저녁에는', true],
    ['다른 요가 동아리의 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['우리 대표가 방문했던 동아리의 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['다른 과 시식회에서 아침에는 40명, 저녁에는', false],
    ['다른 한국어학과 시식회에서 아침에는 40명, 저녁에는', false],
    ['다른 과와 함께 우리 시식회에서 아침에는 40명, 저녁에는', true],
    ['다음 해 시식 행사에서 아침에는 40명, 저녁에는', false],
    ['내년 시식 행사에서 아침에는 40명, 저녁에는', false],
  ]) {
    for (const n of [20, 25]) {
      const transcript = `학교에서 받은 안내에 적힌 대로, 저는 ${context} ${n}명을 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note } = judgeLine(rowSpec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null], n === 20
        ? ['pass', independent, null] : ['note', false, '저녁 … 20명'], transcript);
    }
  }
});

test('U15-B는 제출할 문서의 현재 답, 이전 자료, 외부 인용이 끝난 뒤 직접 밝힌 인원을 구별한다', async () => {
  const { checkSpec, judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card);
  const { answerDocument, answerDocumentAliases, ...legacyColumn } = spec.pairColumn;
  assert.deepEqual(answerDocumentAliases, ['지원금 신청서']);
  assert.equal(answerDocument, '신청서');
  assert.ok(card.상황.ko.includes(answerDocument));
  assert.deepEqual(checkSpec({ ...spec, pairColumn: legacyColumn }), []);
  for (const bad of [42, '', ['신청서']]) {
    assert.ok(checkSpec({ ...spec, pairColumn: { ...legacyColumn, answerDocument: bad } })
      .some(message => message.includes('answerDocument')));
  }
  const evening = '저녁 … 20명';
  const tryLine = (transcript, expected, target = spec) => {
    const { verdict, sure, note } = judgeLine(target, { transcript });
    assert.deepEqual([verdict, sure, note?.word ?? null], expected, transcript);
  };
  for (const intro of [
    '다음 문장은 제가 방금 쓴 최종 신청서에서 인용합니다.', '제 최종 답은 신청서에 이렇게 적혀 있습니다.',
    '신청서에는 이렇게 적혀 있습니다.', '제가 지난 학기 자료를 참고해서 이번 학기 신청서에 이렇게 적었습니다.',
    '제가 선생님이 보내 주신 학교 지원서에 이렇게 적었습니다.', '제가 학생회가 승인한 공식 공지에 이렇게 썼습니다.',
    '제가 우리 동아리의 이번 학기 신청서에 이렇게 적었습니다.', '제가 선생님의 안내에 따라 신청서에 이렇게 적었습니다.',
    '제가 선생님의 도움을 받아 신청서에 이렇게 적었습니다.', '다음 문장은 제가 방금 쓴 우리 동아리의 신청서에서 인용합니다.',
    '제가 다른 선생님이 보내 주신 신청서에 이렇게 적었습니다.', '제가 다른 팀이 보낸 이번 학기 신청서에 이렇게 적었습니다.',
    '제 최종 답은 우리 동아리의 신청서에 이렇게 적혀 있습니다.',
    '제 최종 답은 다른 선생님이 보내 주신 신청서에 이렇게 적혀 있습니다.', '제가 제출할 신청서에 이렇게 적었습니다.',
    '제 최종 답은 다른 선생님이 보내주신 신청서에 이렇게 적혀 있습니다.', '제가 우리 동아리가 제출할 신청서에 이렇게 적었습니다.',
    '제가 우리 동아리가 낼 신청서에 이렇게 적었습니다.', '제가 선생님께 제출할 신청서에 이렇게 적었습니다.',
    '제가 속한 동아리가 낼 신청서에 이렇게 적었습니다.', '제가 속한 동아리가 낼 신청서에 제가 직접 이렇게 적었습니다.',
    '제가 다른 동아리가 제게 보낼 신청서에 이렇게 적었습니다.',
  ]) {
    tryLine(intro + ' ' + card.말, ['pass', true, null]);
    tryLine(intro + ' ' + card.말.replace('저녁에는 20명', '저녁에는 25명'), ['note', false, evening]);
  }
  for (const source of [
    '학생회 공지에는 이렇게 적혀 있습니다.',
    '제가 다른 선생님의 신청서에 이렇게 적었습니다.', '제가 선생님이 보내 주신 다른 신청서에 이렇게 적었습니다.',
    '제가 다른 학생이 제출할 신청서에 이렇게 적었습니다.', '제가 다른 동아리가 제출할 신청서에 이렇게 적었습니다.',
    '제가 다른 동아리가 낼 신청서에 이렇게 적었습니다.',
    '제가 이번 학기 자료를 참고해서 지난 학기 신청서에 이렇게 적었습니다.', '담당자가 작성한 신청서에는 이렇게 적혀 있습니다.',
  ]) {
    tryLine(card.말 + ' ' + source + ' 저녁 인원은 아직 미정입니다.', ['pass', false, null]);
  }
  const sentToSchool = '제가 다른 동아리가 학교에 보낼 신청서에 이렇게 적었습니다. ';
  tryLine(sentToSchool + card.말, ['pass', false, null]);
  tryLine(sentToSchool + card.말.replace('저녁에는 20명', '저녁에는 25명'), ['note', false, evening]);
  const unknown = '별도 자료에는 이렇게 적혀 있습니다. ';
  tryLine(unknown + card.말, ['pass', false, null]);
  tryLine(unknown + card.말.replace('저녁에는 20명', '저녁에는 25명'), ['note', false, evening]);
  for (const [row, feedback] of [['아침', '아침 … 40명'], ['저녁', evening]]) {
    const pending = ' ' + row + ' 인원은 아직 미정입니다.';
    for (const owner of ['우리', '저희의']) {
      tryLine(card.말 + ' 이번 학기 ' + owner + pending, ['note', false, feedback]);
      tryLine(card.말 + ' 다음 학기 ' + owner + pending, ['pass', true, null]);
      for (const report of ['학생회 공지에 따르면', '학생회에 따르면', '학생회 공지에 따르면 현재', '학교 안내에 따르면 지금']) {
        tryLine(card.말 + ' ' + report + ' ' + owner + pending, ['pass', false, null]);
        tryLine(card.말 + ' ' + report + ' 모집을 확정했다고 했지만, ' + owner + pending, ['note', false, feedback]);
      }
      tryLine(card.말 + ' 학교 안내를 준비했고, 현재 ' + owner + pending, ['note', false, feedback]);
      for (const origin of ['제 판단에 따르면', '제가 확인한 결과에 따르면', '제 계산에 따르면', '저희 계획에 의하면']) {
        tryLine(card.말 + ' ' + origin + ' ' + owner + pending, ['note', false, feedback]);
      }
      tryLine(card.말 + ' 학생회 공지에 따르면 아침은 신청자가 많은데 현재 ' + owner + pending, ['pass', false, null]);
      tryLine(card.말 + ' 학생회 공지에 따르면 아침 인원은 확정됐지만 공지에 적힌 ' + owner + pending, ['pass', false, null]);
      tryLine(card.말 + ' 학생회 공지에 따르면 아침 인원은 확정됐지만 공지에 적혀 있는 ' + owner + pending, ['pass', false, null]);
      for (const gap of [' ', ', ']) {
        const intro = card.말 + ' 학생회 공지에 따르면 아침 인원은 확정됐지만' + gap;
        tryLine(intro + '제가 직접 확인해 보니' + pending, ['note', false, feedback]);
        tryLine(intro + '제가 정할' + pending, ['note', false, feedback]);
      }
      tryLine(card.말 + ' 제가 공지를 확인한 결과에 따르면 ' + owner + pending, ['pass', false, null]);
      tryLine(card.말 + ' 제가 직접 접수한 결과에 따르면 ' + owner + pending, ['note', false, feedback]);
      tryLine(card.말 + ' 학생회 공지에 따르면 저녁은 20명입니다. 제 판단에 따르면 ' + owner + pending, ['note', false, feedback]);
    }
  }
  const contrast = card.말 + ' 학생회 공지에 따르면 아침 인원은 확정됐지만';
  for (const gap of [' ', ', ']) {
    for (const row of ['저녁', '저희의 저녁']) {
      const pending = ' ' + row + ' 인원은 아직 미정입니다.';
      for (const report of ['제가 그 공지에서 확인해 보니', '제가 그 공지를 읽어 보니', '제가 듣기로는',
        '제가 학생회를 통해 확인해 보니', '학생회를 통해 확인해 보니', '제가 담당자에게서 확인해 보니']) {
        tryLine(contrast + gap + report + pending, ['pass', false, null]);
      }
      for (const direct of ['제가 직접 확인해 보니', '제가 회의실에서 확인해 보니', '제가 점검을 통해 확인해 보니']) {
        tryLine(contrast + gap + direct + pending, ['note', false, evening]);
      }
    }
  }
  for (const owner of ['', '저희의 ']) {
    const eveningState = owner + '저녁 인원은 아직 미정입니다.';
    for (const direct of ['제가 그 공지를 읽은 뒤에 직접 정할', '제가 공지를 읽고 나서 직접 결정할',
      '제가 방금 말씀드린', '저는 솔직히', '저희는 현재', '제가 신청서를 확인해 보니']) {
      tryLine(contrast + ' ' + direct + ' ' + eveningState, ['note', false, evening]);
    }
    for (const external of ['제가 그 공지를 읽은 뒤에 학생회가 직접 정할', '제가 공지를 읽고 나서 담당자에게서 확인해 보니']) {
      tryLine(contrast + ' ' + external + ' ' + eveningState, ['pass', false, null]);
    }
  }
  tryLine(contrast + ' 저희는 아직 저녁 인원을 정하지 못했습니다.', ['note', false, evening]);
  for (const owner of ['', '저희의 ']) {
    const pending = ' ' + owner + '저녁 인원은 아직 미정입니다.';
    for (const direct of ['제가 제 신청서를 연 뒤에 모집 칸이 비어 있는지 직접 확인해 보니',
      '제가 모집 칸이 비어 있는지 직접 확인해 보니', '제가 제 신청서를 연 뒤에 모집 칸을 직접 확인해 보니',
      '학생회가 그 공지를 읽은 뒤에 제가 신청서를 직접 확인해 보니']) {
      tryLine(contrast + ' ' + direct + pending, ['note', false, evening]);
    }
    for (const other of ['학생회가 그 공지를 읽은 뒤에 직접 정할', '제가 공지를 읽은 뒤에 확인해 보니',
      '제가 신청서를 연 뒤에 담당자가 모집 칸이 비어 있는지 직접 확인해 보니',
      '제가 신청서를 연 뒤에 모집 칸이 비어 있는지 공지에서 확인해 보니',
      '담당자가 제가 신청했는지 직접 확인해 보니']) {
      tryLine(contrast + ' ' + other + pending, ['pass', false, null]);
    }
  }
  for (const [source, expected] of [['그 공지', ['pass', false, null]], ['제 신청서', ['note', false, evening]],
    ['다른 신청서', ['pass', false, null]]]) {
    const pending = ' 저희의 저녁 인원은 아직 미정입니다.';
    for (const claim of [
      '제가 모집 인원이 ' + source + '에 어떻게 적혀 있는지 직접 확인해 보니',
      '제가 ' + source + '에서 모집 인원이 어떻게 적혀 있는지 직접 확인해 보니',
      '제가 모집 인원이 어떻게 적혀 있는지 ' + source + '에서 직접 확인해 보니',
    ]) tryLine(contrast + ' ' + claim + pending, expected);
  }
  tryLine(contrast + ' 제가 모집 인원이 학생회를 통해 어떻게 전달됐는지 확인해 보니 저녁 인원은 아직 미정입니다.', ['pass', false, null]);
  for (const action of ['결정할', '확정할']) {
    tryLine(contrast + ' 제가 ' + action + ' 저녁 인원은 아직 미정입니다.', ['note', false, evening]);
  }
  for (const [source, expected] of [
    ['제 지원금 신청서', ['note', false, evening]], ['제 이번 학기 신청서', ['note', false, evening]],
    ['이번 학기 제 신청서', ['note', false, evening]], ['지난 학기 제 신청서', ['pass', false, null]],
    ['제 지난 학기 신청서', ['pass', false, null]], ['담당자의 이번 학기 신청서', ['pass', false, null]],
    ['제 도서관 신청서', ['pass', false, null]], ['제 것이 아닌 이번 학기 신청서', ['pass', false, null]],
  ]) for (const particle of ['에', '에서']) {
    tryLine(contrast + ' 제가 모집 인원이 ' + source + particle + ' 어떻게 적혀 있는지 직접 확인해 보니 저희의 저녁 인원은 아직 미정입니다.', expected);
  }
  for (const alias of [[], [42], '지원금 신청서']) {
    assert.ok(checkSpec({ ...spec, pairColumn: { ...spec.pairColumn, answerDocumentAliases: alias } }).length);
  }
  assert.ok(checkSpec({ ...spec, pairColumn: { ...legacyColumn, answerDocumentAliases } }).length);
  const multiword = { ...spec, pairColumn: { ...legacyColumn, answerDocument: '접수 양식' } };
  const namedForm = name => contrast + ' 제가 모집 인원이 ' + name + ' 어떻게 적혀 있는지 직접 확인해 보니 저희의 저녁 인원은 아직 미정입니다.';
  tryLine(namedForm('제 접수 양식에서'), ['note', false, evening], multiword);
  tryLine(namedForm('다른 접수 양식에'), ['pass', false, null], multiword);
  for (const [document, expected] of [
    ['이번 학기 제 최종 지원금 신청서', ['note', false, evening]], ['이번 학기 제 지원금 신청서', ['note', false, evening]],
    ['제 최종 이번 학기 지원금 신청서', ['note', false, evening]], ['지난 학기 제 최종 지원금 신청서', ['pass', false, null]],
    ['다른 동아리의 최종 지원금 신청서', ['pass', false, null]], ['제 도서관 최종 신청서', ['pass', false, null]],
  ]) {
    for (const particle of ['에', '에서']) {
      tryLine(contrast + ' 제가 모집 인원이 ' + document + particle + ' 어떻게 적혀 있는지 직접 확인해 보니 저희의 저녁 인원은 아직 미정입니다.', expected);
    }
  }
  for (const lead of [card.말, contrast]) {
    for (const [record, expected] of [
      ['제 최종 신청서', ['note', false, evening]], ['우리 동아리 최종 신청서', ['note', false, evening]],
      ['다른 동아리의 최종 신청서', ['pass', false, null]], ['공지', ['pass', false, null]],
    ]) for (const comma of ['', ',', '，']) {
      tryLine(lead + ' 제가 ' + record + '를 직접 확인해 보니' + comma + ' 저녁 인원은 아직 미정입니다.', expected);
    }
  }
  tryLine(namedForm('이번 학기 제 최종 접수 양식에'), ['note', false, evening], multiword);
  tryLine(namedForm('지난 학기 제 최종 접수 양식에'), ['pass', false, null], multiword);
  const morning = '아침에는 40명을 모집합니다. 제가 제 신청서에는 저녁에 ';
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  for (const ending of ['적었지만,', '적었지만', '적었고', '적었으며', '적었습니다.']) {
    const ownCount = morning + '20명을 모집한다고 ' + ending;
    tryLine(ownCount + ' 학생회 공지를 확인해 보니 저녁 인원은 아직 미정입니다.' + purpose, ['pass', false, null]);
    tryLine(ownCount + ' 제 신청서를 다시 확인해 보니 저녁 인원은 아직 미정입니다.' + purpose, ['note', false, evening]);
  }
  tryLine(morning + '25명을 모집한다고 적었지만 공지를 확인해 보니 저녁 인원은 아직 미정입니다.' + purpose, ['note', false, evening]);
  tryLine('아침에는 40명을 모집합니다. 제가 학생회 공지에서 저녁에 20명을 모집한다고 읽었지만, 같은 공지를 확인해 보니 저녁 인원은 아직 미정입니다.' + purpose, ['note', false, evening]);
  for (const [record, expected] of [
    ['다른 동아리가 아닌 우리 동아리 신청서', ['note', false, evening]],
    ['지난 학기가 아닌 이번 학기 제 신청서', ['note', false, evening]],
    ['이번 시식 행사의 우리 동아리 신청서', ['note', false, evening]],
    ['우리 동아리가 아닌 다른 동아리의 신청서', ['pass', false, null]],
    ['이번 학기가 아닌 지난 학기 제 신청서', ['pass', false, null]],
    ['제 것이 아닌 최종 신청서', ['pass', false, null]],
  ]) tryLine(namedForm(record + '에'), expected);
  const written = contrast + ' 저희가 받은 공지에는 저녁 인원이 아직 미정이라고 나와 있습니다.';
  tryLine(written, ['pass', true, null]);
  const quotation = card.말 + ' 다음 문장은 학생회 공지를 그대로 인용합니다. “저녁에는 20명을 모집한다”라고 공지에 쓰였지만, ';
  tryLine(quotation + '저희의 저녁 인원은 아직 미정입니다.', ['note', false, evening]);
  tryLine(quotation + '저희의 저녁 인원은 20명으로 확정했습니다.', ['pass', false, null]);
  const another = { ...spec, pairColumn: { ...legacyColumn, answerDocument: '접수 양식' } };
  assert.deepEqual(checkSpec(another), []);
  tryLine('접수 양식에는 이렇게 적혀 있습니다. ' + card.말, ['pass', true, null], another);
  tryLine('신청서에는 이렇게 적혀 있습니다. ' + card.말, ['pass', false, null], another);
});

test('U15-B에서 자기 공지의 모집값과 외부 인용 뒤 직접 밝힌 값을 구분한다', async () => {
  const {judgeLine} = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card);
  const say = transcript => judgeLine(spec, {transcript});
  for (const intro of ['제가 동아리 공지에 이렇게 썼습니다.', '제가 방금 학생회 공지에 이렇게 적었습니다.', '공지에 이렇게 썼습니다.']) {
    assert.equal(say(intro + ' ' + card.말).sure, true, intro);
  }
  for (const [row, amount] of spec.orderedPairs) {
    const quoted = '“' + row + '에는 ' + amount + '을 모집한다”는 공지와 달리 ';
    const wrong = row + '에는 25명을 모집합니다.';
    for (const intro of ['다음 문장은 학생회 공지를 그대로 인용합니다.', '제가 지난 학기 동아리 공지에 이렇게 썼습니다.']) {
      const lead = card.말 + ' ' + intro + ' ';
      const reported = say(lead + wrong);
      assert.deepEqual([reported.note, reported.sure], [null, false]);
      assert.equal(say(lead + quoted + wrong).note?.word, row + ' … ' + amount);
      assert.equal(say(lead + quoted + row + ' 인원은 아직 미정입니다.').note?.word, row + ' … ' + amount);
    }
  }
});

test('U15 측정 B에서 외부 공지로 소개한 한 문장은 어느 행의 모집 수도 대신하지 않는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card);
  for (const intro of ['다음 문장은 학생회 공지를 그대로 인용합니다.', '학생회 공지에는 이렇게 쓰여 있습니다.']) {
    for (const [row,expected] of [['아침',40], ['저녁',20]]) {
      const wrong = row + '의 최종 모집 인원은 25명입니다.';
      const quoted = card.말 + ' ' + intro + ' “' + wrong + '”';
      const external = judgeLine(spec, { transcript: quoted });
      assert.deepEqual([external.verdict, external.sure, external.note], ['pass', false, null]);
      const own = judgeLine(spec, { transcript: quoted + ' ' + wrong });
      assert.equal(own.note?.word, row + ' … ' + expected + '명');
      const written = judgeLine(spec, { transcript: card.말 + ' 제가 공지에 이렇게 썼습니다. ' + wrong });
      assert.equal(written.note?.word, row + ' … ' + expected + '명');
    }
  }
});

test('U15 신청서에 적었다는 답과 신청자가 적었다는 답을 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card);
  for (const intro of ['신청서에 이렇게 적었습니다. ', '신청서에는 다음과 같이 적었습니다. ']) {
    assert.equal(judgeLine(spec, { transcript: intro + card.말 }).sure, true);
    assert.equal(judgeLine(spec, { transcript: intro + card.말.replace('신청자가 많은','신청자가 적은') }).note?.word, '많은');
  }
});

test('U15-B에서 공지로 본 수량과 자기 신청서에 밝힌 수량을 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const morning = '아침에는 40명을 모집합니다. 제가 ';
  const purpose = ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const pending = ' 같은 공지를 확인해 보니 저녁 인원은 아직 미정입니다.' + purpose;
  const evening = { kind: 'missing', word: '저녁 … 20명' };
  for (const verb of ['읽었지만', '봤지만', '보았지만', '봤는데', '본 뒤', '보고']) {
    const source = morning + '학생회 공지에서 저녁에 20명을 모집한다고 ' + verb + ',' + pending;
    const result = judgeLine(spec, { transcript: source });
    assert.deepEqual([result.verdict, result.sure, result.note], ['note', false, evening], source);
  }
  for (const action of ['제 신청서에서 저녁에 20명을 모집한다고 봤지만', '학생회에 저녁에 20명을 모집한다고 보고했지만']) {
    const transcript = morning + action + ',' + pending;
    const result = judgeLine(spec, { transcript });
    assert.deepEqual([result.verdict, result.sure, result.note], ['pass', false, null], transcript);
  }
});

test('U15-B는 먼저 본 공지와 현재 수량을 확인한 출처를 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card);
  const missing = ['note', false, { kind: 'missing', word: '저녁 … 20명' }];
  const held = ['pass', false, null];
  const pending = ', 같은 공지를 확인해 보니 저녁 인원은 아직 미정입니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  function check(transcript, expected) {
    const { verdict, sure, note } = judgeLine(spec, { transcript });
    assert.deepEqual([verdict, sure, note], expected, transcript);
  }
  for (const [source, expected] of [
    ['제 신청서에서', held], ['다른 동아리의 신청서에서', missing],
    ['지난 학기 제 신청서에서', missing], ['같은 공지에서', missing],
  ]) {
    check('아침에는 40명을 모집합니다. 제가 학생회 공지를 읽은 뒤에 ' + source + ' 저녁에 20명을 모집한다고 봤지만' + pending, expected);
  }
  check('아침에는 40명을 모집합니다. 저는 학생회 공지를 바탕으로 저녁에 20명을 모집해야 한다고 보지만' + pending, held);
  for (const action of ['공지를 참고하여', '공지를 읽은 뒤에']) {
    check('아침에는 40명을 모집합니다. 저는 학생회 ' + action + ' 저녁에 20명을 모집해야 한다고 보지만' + pending, held);
  }
  check('아침에는 40명을 모집합니다. 제가 학생회 공지에서 저녁에 20명을 모집해야 한다고 봤지만' + pending, missing);
  for (const verb of ['확인했지만', '확인해 봤지만', '파악해 봤지만']) {
    check('아침에는 40명을 모집합니다. 제가 학생회 공지에서 저녁에 20명을 모집하는지 ' + verb + pending, missing);
    check('아침에는 40명을 모집합니다. 제가 학생회 공지에서 저녁에 20명을 모집한다고 ' + verb + pending, missing);
    check('아침에는 40명을 모집합니다. 제가 제 신청서에서 저녁에 20명을 모집한다고 ' + verb + pending, held);
  }
  const contrast = card.말 + ' 학생회 공지에 따르면 아침 인원은 확정됐지만 제가 ';
  for (const basis of ['공지에 따라', '공지를 참고하여']) {
    for (const action of ['조사해 봤는데', '조사해 보니']) {
      check(contrast + basis + ' 신청자 수를 직접 ' + action + ' 저희의 저녁 인원은 아직 미정입니다.', missing);
    }
  }
  check(contrast + '같은 공지를 직접 확인해 보니 저희의 저녁 인원은 아직 미정입니다.', held);
});

test('U15-B에서 부정한 신청서 주인과 실제로 확인한 주인을 양쪽 방향으로 대조한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const card = loadUnit('U15').measure.B, spec = specOf(card);
  const preamble = card.말 + ' 학생회 공지에 따르면 아침 인원은 확정됐지만 제가 모집 인원이 ';
  const withdrawal = '에 어떻게 적혀 있는지 직접 확인해 보니 저희의 저녁 인원은 아직 미정입니다.';
  const evening = { kind: 'missing', word: '저녁 … 20명' };
  for (const marker of ['아닌', '아니라']) {
    for (const [document, expected] of [
      ['다른 동아리가 ' + marker + ' 우리 동아리 신청서', ['note', false, evening]],
      ['우리 동아리가 ' + marker + ' 다른 동아리의 신청서', ['pass', false, null]],
      ['지난 학기가 ' + marker + ' 이번 학기 제 신청서', ['note', false, evening]],
      ['이번 학기가 ' + marker + ' 지난 학기 제 신청서', ['pass', false, null]],
    ]) {
      const transcript = preamble + document + withdrawal;
      const result = judgeLine(spec, { transcript });
      assert.deepEqual([result.verdict, result.sure, result.note], expected, transcript);
    }
  }
});

test('U15-B는 같은 반 학생의 모집 결정을 전한 답과 자기 동아리의 모집 결정을 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const [phrase, independent] of [
    ['우리 반 지수가 동아리의', false],
    ['저희 학과 유진이 동아리의', false],
    ['우리 반 지수는', false],
    ['저희 학과 유진은', false],
    ['우리 지수가 동아리의', false],
    ['지수가 동아리의', false],
    ['제가 저희 동아리의', true],
    ['우리 반 전통 놀이 동아리의', true],
    ['우리 반 요가 동아리의', true],
    ['저희 종이 공예 동아리의', true],
    ['우리 어린이 요리 동아리의', true],
    ['우리 길고양이 돌봄 동아리의', true],
    ['저희 환경 지킴이 동아리의', true],
    ['저희 전통 팽이 동아리의', true],
    ['저희 꽃꽂이 동아리의', true],
    ['우리 반 친구 지수가 동아리의', false],
    ['우리 신입생 지수가 동아리의', false],
    ['우리 초급반 유진이 동아리의', false],
    ['우리 동네 지수가 요리 동아리의', false],
    ['우리 반 요리 길잡이 동아리의', true],
    ['저희 나들이 동아리의', true],
    ['저희 달팽이 동아리의', true],
    ['저희 멸종위기 호랑이 보호 동아리의', true],
    ['저희 호랑이 보호 동아리의', true],
    ['저희 야생 호랑이 관찰 동아리의', true],
    ['저희 백두산 호랑이 동아리의', true],
    ['저희 아기 호랑이 돌보기 동아리의', true],
    ['저희 새끼 호랑이 관찰 동아리의', true],
    ['저희 어미 호랑이 보호 동아리의', true],
    ['저희 호랑이 사랑 동아리의', true],
    ['저희 호랑이 돌보기 동아리의', true],
    ['저희 호랑이 지키기 동아리의', true],
    ['저희 국물떡볶이 만들기 동아리의', true],
    ['저희 국물 떡볶이 만들기 동아리의', true],
    ['우리 반 연주가 요리 동아리의', false],
    ['저희 파랑이 요리 동아리의', false],
    ['우리 반 반딧불이 관찰 동아리의', true],
    ['저희 거북이 동아리의', true],
    ['우리 반 달맞이 동아리의', true],
    ['우리 반 지은이 동아리의', false],
    ['우리 반 조교 호랑이 동아리의', false],
    ['우리 신입생 호랑이 동아리의', false],
    ['우리 반 총무 호랑이 보호 동아리의', false],
    ['우리 반 교수님 호랑이 동아리의', false],
    ['우리 반 연주가 동아리의', false],
    ['저희 파랑이 동아리의', false],
    ['우리 신입생 가을이 동아리의', false],
    ['우리 반 지수가 요리 동아리의', false],
  ]) {
    for (const count of [20, 25]) {
      const transcript = `학교에서 받은 안내에 적힌 대로, 저는 ${phrase} 시식 행사에서 아침에는 40명, 저녁에는 ${count}명을 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
      const expected = count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true];
      assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers], expected, transcript);
    }
  }
  for (const [subject, independent] of [['우리 반 지수가', false], ['제가', true]]) {
    const transcript = `${subject} 아침에는 40명, 저녁에는 20명을 모집하기로 했습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
    const { verdict, sure, note } = judgeLine(spec, { transcript });
    assert.deepEqual([verdict, sure, note], ['pass', independent, null], transcript);
  }
});

test('U15-B는 모집 대상 뒤에 오는 행사 장소와 모집 시기를 분리한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const [context, independent] of [
    ['우리 시식회 참가자를 다른 동아리 행사에서', true],
    ['우리 시식회 참가자를 다른 교내 행사에서', true],
    ['우리 시식회 참가자를 다른 학년 행사에서', true],
    ['우리 시식회 참가자를 다른 주말 행사에서', true],
    ['다른 행사에서 우리 시식회 참가자로 이번 학기에', true],
    ['우리 시식회에 참가할 사람을 이번 학기에 다른 동아리 행사에서', true],
    ['다른 학과 시식회 참가자를 다른 동아리 행사에서', false],
    ['우리 시식회 참가자를 만난 뒤 다른 교내 행사에서', false],
    ['우리 시식회 참가자를 제외한 다른 교내 행사에서', false],
    ['우리 시식회 참가자를 만나서 다른 동아리 행사에서', false],
    ['우리 시식회 참가자를 만나 다른 동아리 행사에서', false],
    ['우리 시식회 참가자를 제외해 다른 동아리 행사에서', false],
  ]) {
    for (const count of [20, 25]) {
      const transcript = `학교에서 받은 안내에 적힌 대로, 저는 ${context} 아침에는 40명, 저녁에는 ${count}명 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note } = judgeLine(spec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null],
        count === 20 ? ['pass', independent, null] : ['note', false, '저녁 … 20명'], transcript);
    }
  }
});

test('U15-B는 모집 시점을 이번 학기 표와 대조하고 비교·자료·주 단위 일정을 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const people = '다른 행사에서 우리 시식회 참가자로';
  const counts = '아침에는 40명, 저녁에는 20명을';
  const say = phrase => judgeLine(spec, {
    transcript: '학교에서 받은 안내에 적힌 대로, 저는 ' + phrase + ' 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.',
  });
  for (const [when, sure] of [
    ['이번 학기에', true], ['다음 학기에', false], ['다음 주에', true], ['다음 달에', true],
    ['다음 학기와 달리 지금', true], ['이번 학기가 아니라 다음 학기에', false],
  ]) {
    for (const phrase of [[people, when, counts], [when, people, counts], [people, counts, when]]) {
      const answer = say(phrase.join(' '));
      assert.deepEqual([answer.verdict, answer.sure, answer.note, answer.checks.numbers], ['pass', sure, null, false], phrase.join(' '));
    }
  }
  assert.equal(say(people + ' 다음 학기에 아침에는 40명, 이번 학기에 저녁에는 20명을').sure, false);
  assert.equal(say(people + ' ' + counts + ' 지난 학기에').sure, false);
  assert.equal(say('지난 학기에 공지를 확인한 뒤 이번 학기에 ' + people + ' ' + counts).sure, true);
  for (const comparison of ['지난 학기에 비해', '지난 학기에 비해서', '지난 학기에 비하면', '지난 학기와 비교해', '지난 학기보다']) {
    const answer = say(comparison + ' 이번 시식회에서 ' + counts);
    assert.deepEqual([answer.verdict, answer.sure, answer.note], ['pass', true, null], comparison);
    const wrong = say(comparison + ' 이번 시식회에서 ' + counts.replace('20명', '25명'));
    assert.deepEqual([wrong.sure, wrong.note?.word, wrong.checks.numbers], [false, '저녁 … 20명', true], comparison);
  }
  assert.equal(say('이번 학기에 비해 다음 학기에 ' + people + ' ' + counts).sure, false);
});

test('U15-B는 모집 시점과 이전 열에서 인용한 행 수량을 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const check = (phrase, independent, missing) => {
    const transcript = '학교에서 받은 안내에 적힌 대로, 저는 ' + phrase + ' 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
    const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
    assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers], [missing ? 'note' : 'pass', independent, missing ?? null, Boolean(missing)], phrase);
  };
  for (const [before, after, independent] of [
    ['다음 학기,', '', false], ['', '다음 학기', false],
    ['다음 학기 동안', '', false], ['다음 학기 초에', '', false],
    ['내년에 시식 행사에서', '', false], ['다음 해에', '', false],
    ['작년에', '', false], ['지난해 시식 행사에서', '', false],
    ['이번 학기,', '', true], ['올해 시식 행사에서', '', true],
    ['작년에 공지를 확인한 뒤 이번 학기에', '', true],
  ]) {
    const phrase = [before, '아침에는 40명, 저녁에는 20명을', after].filter(Boolean).join(' ');
    check(phrase, independent);
    check(phrase.replace('20명', '25명'), false, '저녁 … 20명');
  }
  check('지난 학기에 25명이었던 아침에는 40명, 저녁에는 20명을', true);
  check('아침에는 40명, 지난 학기에 25명이었던 저녁에는 20명을', true);
  for (const phrase of [
    '지난 학기에 30명이었던 아침에는 40명, 저녁에는 20명을',
    '지난 학기에 25개였던 아침에는 40명, 저녁에는 20명을',
    '지난 학기에 25명이었던 아침에는 45명, 저녁에는 20명을',
  ]) check(phrase, false, '아침 … 40명');
});

test('U13 측정 C는 오전을 아침으로 말해도 맞게 보고 시각을 바꾸면 노트를 준다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U13').measure.C);
  const check = transcript => judgeLine(spec, { transcript });
  for (const [first, second] of [['아침', '아침'], ['오전', '아침'], ['아침', '오전']]) {
    const { verdict, sure, note } = check(`평일에는 ${first} 8시, 토요일에는 ${second} 10시에 문을 열어요.`);
    assert.deepEqual([verdict, sure, note], ['pass', true, null], first + second);
  }
  for (const wrong of [
    '평일에는 아침 10시, 토요일에는 아침 8시에 문을 열어요.',
    '평일에는 아침 8시, 토요일에는 저녁 10시에 문을 열어요.',
  ]) assert.equal(check(wrong).verdict, 'note', wrong);
});

test('U15-B는 차기 소유자를 30번 되풀이해도 바로 판정한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  const run = place => {
    const transcript = '아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 ' + place + ' 확정합니다. 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
    const start = performance.now();
    const result = judgeLine(spec, { transcript });
    return { result, took: performance.now() - start };
  };
  run('바로 이 회의에서');
  for (const place of ['곳에서', '회의에서']) {
    const { took } = run('바로 이 ' + '차기 가의 '.repeat(30) + place);
    assert.ok(took < 50, place + ' ' + took + 'ms');
  }
  assert.equal(run('바로 이 차기 가의 차기 가의 회의에서').result.sure, true);
});

test('U15-B 모집 주어는 수량 앞뒤에서 같은 사람을 가리키며 추천절의 주어와 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const [statement, independent] of [
    ['우리 반 지수는 이번 학기에 아침에는 40명, 저녁에는 20명을 모집하기로 했습니다.', false],
    ['저와 상의하고, 우리 반 지수가 아침에는 40명, 저녁에는 20명을 모집하기로 했습니다.', false],
    ['아침에는 40명, 저녁에는 20명을 우리 반 지수가 모집하기로 했습니다.', false],
    ['아침에는 제가 40명을 모집합니다. 저녁에는 지수가 20명을 모집합니다.', false],
    ['우리 반 지수가 아니라 제가 아침에는 40명, 저녁에는 20명을 모집하기로 했습니다.', true],
    ['지수가 추천한 동아리의 시식 행사에서 아침에는 40명, 저녁에는 20명을 모집합니다.', true],
    ['신청자가 많으므로 저희 요가 동아리가 아침에는 40명, 저녁에는 20명을 모집합니다.', true],
    ['저희 종이 공예 동아리가 아침에는 40명, 저녁에는 20명을 모집합니다.', true],
    ['저희 환경 지킴이 동아리가 아침에는 40명, 저녁에는 20명을 모집합니다.', true],
    ['저희 달맞이 동아리가 아침에는 40명, 저녁에는 20명을 모집합니다.', true],
    ['우리 반 지수가 만든 동아리가 아침에는 40명, 저녁에는 20명을 모집합니다.', false],
  ]) {
    const transcript = statement + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
    const { verdict, sure, note } = judgeLine(spec, { transcript });
    assert.deepEqual([verdict, sure, note], ['pass', independent, null], statement);
  }
});

test('U15-B는 화자가 운영하거나 속한 동아리와 다른 사람이 운영하는 동아리를 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const [subject, independent] of [
    ['제가 대표를 맡은 동아리가', true], ['저희가 운영하는 동아리가', true],
    ['저희가 운영하는 동아리는', true], ['제가 속한 동아리가', true],
    ['저희가 함께 운영하는 요가 동아리가', true], ['지수가 대표를 맡은 동아리가', false],
    ['지수가 운영하는 동아리가', false], ['저희가 방문한 동아리가', false],
    ['저와 지수가 운영하는 동아리가', true], ['우리 모두가 운영하는 동아리가', true],
    ['저와 만난 지수가 운영하는 동아리가', false],
    ['제가 운영하는 카페 맞은편 동아리가', false], ['제가 운영하는 카페 앞 동아리가', false],
    ['제가 운영하는 카페 동아리가', true], ['제가 운영을 맡은 동아리가', true],
    ['제가 활동하는 동아리가', true], ['지수가 활동하는 동아리가', false],
    ['제가 운영을 하는 동아리가', true], ['제가 활동을 하는 동아리가', true],
    ['저희가 소속돼 있는 동아리가', true], ['지수가 소속돼 있는 동아리가', false],
    ['제가 운영을 맡은 카페 뒤쪽 동아리가', false], ['제가 운영하는 카페 왼편 동아리가', false],
    ['제가 활동하는 체육관 뒤쪽의 동아리가', false],
    ['제가 운영을 맡은 카페 위층 동아리가', false], ['제가 운영하는 카페 지하 동아리가', false],
    ['제가 운영하는 카페 창업 동아리가', true], ['제가 운영하는 카페 연구 동아리가', true],
    ['제가 운영하는 공방 체험 동아리가', true], ['제가 운영하는 공방 위층 동아리가', false],
    ['제가 운영하는 공방 별관 동아리가', false], ['제가 운영하는 공방 옥상 동아리가', false],
    ['제가 운영하는 카페 바로 건너 동아리가', false], ['제가 운영하는 카페 지하실 동아리가', false],
    ['제가 운영하는 카페 지하실의 우리 동아리가', true], ['제가 운영하는 카페 바로 건너의 우리 동아리가', true],
    ['제가 운영하는 카페 주차장 동아리가', false], ['제가 운영하는 공방 탈의실 동아리가', false],
    ['제가 운영하는 카페 사진 동아리가', true], ['제가 운영하는 공방 공예 동아리가', true],
    ['제가 운영하는 카페 쪽 동아리가', false], ['제가 운영하는 카페 이웃 동아리가', false],
    ['제가 운영하는 이웃 돕기 동아리가', true], ['제가 속한 이웃 사랑 봉사 동아리가', true],
    ['지수가 운영하는 이웃 돕기 동아리가', false], ['제가 운영하는 이웃 동아리가', false],
    ['제가 운영하는 쪽 염색 동아리가', true], ['제가 운영하는 그 쪽 사진 동아리가', false],
    ['제가 운영하는 공방 도예 동아리가', true], ['제가 운영하는 체육관 레슬링 동아리가', true],
    ['제가 운영하는 공방 그릇 빚기 동아리가', true], ['제가 운영하는 공방 종이 엮기 동아리가', true],
    ['제가 운영하는 도서관 분관 책벌레라는 동아리가', false], ['제가 운영하는 도서관 분관의 우리 동아리가', true],
    ['제가 운영하는 카페 끝방 독서 동아리가', false], ['제가 운영하는 카페 끝방 소리모음이라는 동아리가', false],
    ['제가 운영하는 카페 끝방의 우리 동아리가', true], ['제가 운영하는 공방 가방 만들기 동아리가', true],
    ['제가 운영하는 카페 크기 동아리가', false], ['지수가 운영하는 체육관 레슬링 동아리가', false],
    ['제가 운영하는 편 가르기 놀이 동아리가', true], ['제가 운영하는 카페 이웃 돕기 동아리가', false],
    ['제가 운영하는 카페 중간층 동아리가', false], ['제가 운영하는 카페 창업 이웃 동아리가', false],
    ['제가 운영하는 카페 모루 동아리가', false], ['제가 운영하는 카페 모루 지질학 동아리가', true],
    ['제가 운영하는 카페 모서리 동아리가', false], ['제가 운영하는 카페 가야금 동아리가', true],
    ['제가 운영하는 카페 모루 만들기 동아리가', true], ['제가 운영하는 카페 모루라는 동아리가', true],
    ['제가 운영하는 카페 모루 이웃 사진 동아리가', false], ['제가 운영하는 카페 이웃의 우리 동아리가', true],
    ['제가 운영하는 공방 위층의 우리 동아리가', true],
    ['제가 운영하는 카페 위층의 우리 동아리가', true], ['제가 계속 운영하고 있는 동아리가', true],
    ['제가 활동을 해 온 동아리가', true], ['지수가 활동을 해 온 동아리가', false],
    ['제가 대표로 있는 동아리가', true], ['지수가 대표로 있는 동아리가', false],
    ['제가 대표로 활동하는 동아리가', true], ['지수가 회장으로 활동하는 동아리가', false],
    ['제가 총무를 맡은 동아리가', true], ['지수가 총무를 맡은 동아리가', false],
    ['제가 기획부장을 맡은 동아리가', true], ['지수가 기획부장을 맡은 동아리가', false],
    ['제가 운영위원장을 맡고 있는 동아리가', true], ['제가 설명회장을 맡은 동아리가', false],
    ['제가 회계를 맡고 있는 동아리가', true], ['제가 회계를 맡았던 동아리가', false],
    ['제가 소속돼 있고 활동하는 동아리가', true], ['지수가 소속돼 있고 활동하는 동아리가', false],
    ['제가 대표로 있었던 동아리가', false], ['제가 소속돼 있다가 탈퇴한 동아리가', false],
    ['제가 직접 운영하는 동아리가', true], ['저희가 함께 운영하는 동아리가', true],
    ['저희가 공동으로 운영하는 동아리가', true], ['제가 정식으로 가입한 동아리가', true],
  ]) {
    for (const count of [20, 25]) {
      const transcript = `${subject} 아침에는 40명, 저녁에는 ${count}명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers],
        count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true], transcript);
    }
  }
});

test('U15-B는 공동 모집 주어에 화자가 포함된 경우와 제3자끼리 모집한 경우를 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const [subject, independent] of [
    ['저와 지수가', true], ['지수와 제가', true], ['우리 모두가', true],
    ['저와 우리 반 지수가', true], ['지수와 유진이', false],
    ['저와 만난 지수가', false], ['지수네 반 모두가', false],
    ['저와 상의하고, 우리 반 지수가', false], ['저와 통화하고 지수가', false],
    ['저하고 지수가', true], ['저하고 선생님하고 지수가', true],
    ['저와 지수 둘이', true], ['지수와 저 둘이', true], ['지수와 민수 둘이', false],
    ['저와 유진 둘이', true], ['저와 가을 둘이', true], ['저와 만난 둘이', false],
    ['저하고 지수하고 유진이가', true], ['저하고 대화하고 지수가', false],
    ['저와 온 둘이', false], ['저와 사는 둘이', false], ['저와 싸운 둘이', false],
    ['저와 가까운 둘이', false], ['저와 동갑인 둘이', false], ['저와 친해진 둘이', false],
    ['저와 문자하고 지수가', false], ['저와 조정하고 지수가', false], ['저와 검토하고 지수가', false],
    ['저하고 다정 씨하고 지수가', true], ['저와 다정 씨 둘이', true],
    ['저와 친한 둘이', false], ['저와 함께한 둘이', false], ['저와 선발된 둘이', false],
    ['저와 상의하고 둘이', false], ['저와 통화하고 둘이', false], ['저와 상의해서 둘이', false],
  ]) {
    for (const count of [20, 25]) {
      const transcript = `${subject} 아침에는 40명, 저녁에는 ${count}명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers],
        count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true], transcript);
    }
  }
});

test('U15-B는 원고 배역 이름과 별칭을 공동 모집 주어로 읽는다', async () => {
  const { checkSpec, judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const unit = loadUnit('U15'), spec = specOf(unit.measure.B);
  const { recruiterNames, ...column } = spec.pairColumn;
  const namedCast = Object.keys(unit.cast).filter(name => /^[가-힣]+$/u.test(name));
  assert.deepEqual(namedCast, ['하린', '수빈', '권태오']);
  assert.deepEqual(recruiterNames, [...namedCast, '권태오'.slice(1)]);
  const counts = ' 아침에는 40명, 저녁에는 20명을 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
  const check = (subject, expected, target = spec) => {
    const result = judgeLine(target, { transcript: subject + counts });
    assert.deepEqual([result.verdict, result.sure, result.note], ['pass', expected, null], subject);
  };
  for (const name of recruiterNames) {
    check('저하고 ' + name + '하고 수빈이가', true);
    check('저와 ' + name + ' 둘이', true);
  }
  check('하린하고 태오하고 수빈이가', false);
  check('나와 지수가', true);
  check('나와, 지수가', false); // 글의 쉼표만으로는 휴지와 앞선 이동을 구별하기 어렵다.
  check('우리 반 둘이', false);
  check('저희 학과 셋이', false);
  check('우리 반 모두가', true);
  check('우리 둘이', true);
  check('카페에서 나와 지수가', false);
  check('집을 나와 지수가', false);
  check('시식 담당자인 나와 지수가', true);
  check('시식 담당자인 나와, 지수가', true);
  check('동아리 회장인 나와，하린이가', true);
  check('동아리 회장인 나와 하린이가', true);
  check('카페를 나와 둘이', false);
  check('강의실을 나와 하린이가', false);
  check('저와 나와 지수가', false);
  check('지수와 나와 유진이가', true);
  check('표를 참고해 지수와 나와 유진이가', true);
  check('시식 자리를 늘리려고 지수와 나와 유진이가', true);
  for (const rows of ['아침에는 40명, 저녁에는 20명을', '아침에는 마흔 명, 저녁에는 스무 명을']) {
    const transcript = rows + ' 하린과 나와 수빈이가 모집합니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
    const { verdict, sure, note } = judgeLine(spec, { transcript });
    assert.deepEqual([verdict, sure, note], ['pass', true, null], transcript);
  }
  for (const [subject, independent] of [
    ['저하고 민재하고 유진이가', true],
    ['저와 민준 둘이', true],
    ['저하고 은우하고 지수가', true],
    ['저하고 김민재하고 수빈이가', true],
    ['저와 다정하고 수빈이가', false],
    ['저하고 다정 씨하고 수빈이가', true],
    ['저와 이미지하고 지수가', false],
    ['저와 조정하고 지수가', false],
  ]) check(subject, independent);
  check('저하고 하린하고 수빈이가 운영하는 동아리가', true);
  const legacy = { ...spec, pairColumn: column };
  assert.deepEqual(checkSpec(legacy), []);
  const addCast = names => ({ ...spec, pairColumn: { ...column, recruiterNames: names } });
  for (const invalid of [null, [], '하린', [42], ['  '], ['하린 수빈']]) {
    assert.ok(checkSpec(addCast(invalid)).some(error => error.includes('recruiterNames')));
  }
  const guest = '해문도라';
  check('저하고 ' + guest + '하고 하린이가', false, legacy);
  check('저하고 ' + guest + '하고 하린이가', true, addCast([guest.normalize('NFD')]));
  check(guest + '는', false, addCast([guest.normalize('NFD')]));
  const swimmer = addCast(['수영']);
  check('저와 수영하고 지수가', false, swimmer);
  check('저하고 수영 씨하고 지수가', true, swimmer);
  for (const [subject, independent] of [
    ['저하고 하린하고 수빈이가', true], ['저와 하린 둘이', true],
    ['저와 돌아와 지수가', false],
    ['저와 들어와 지수가', false],
    ['저와 다녀와 지수가', false],
    ['저와 따라와 지수가', false],
    ['저와 돌아와 둘이', false],
    ['저와 지나와 지수가', false],
    ['저와 지나 씨와 지수가', true],
    ['나와 지수가', false], // 보고자 ‘저는’ 뒤에서 이동과 공동 주어의 해석이 남는다.
    ['저와 하린과 지수가', true],
    ['우리 지수가 동아리의 시식 행사에서', false], ['저와 상의하고 지수가', false],
  ]) {
    for (const count of [20, 25]) {
      const transcript = `학교에서 받은 안내에 적힌 대로, 저는 ${subject} 아침에는 40명, 저녁에는 ${count}명을 모집하기로 했다고 말씀드립니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers],
        count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true], transcript);
    }
  }
});

test('U15-B는 신청서와 행사 설명을 사이에 두어도 실제 모집자의 결정을 대조한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const [subject, independent] of [
    ['우리 반 지수가 신청서에', false], ['우리 반 지수가 이번 학기 지원금 신청서에', false],
    ['우리 반 지수가 시식 행사에 참여할 사람을', false], ['우리 반 지수가 표를 참고해', false],
    ['우리 반 지수가 제가 일하는 카페에서', false], ['우리 반 지수가 학교에 낼 신청서에', false],
    ['제가 이번 학기 지원금 신청서에', true], ['저와 지수가 시식 행사에 참여할 사람을', true],
    ['제가 표를 참고해', true], ['지수가 낸 신청서에 제가', true], ['제가 지수가 일하는 카페에서', true],
    ['우리 반 지수가 제가 작성한 신청서에', false], ['제가 지수가 낸 신청서에', true],
    ['저는 지원팀 선생님이 검토하는 신청서에', true],
    ['저는 지원팀 선생님께서 보실 신청서에', true], ['저는 지원팀 선생님이 읽으실 신청서에', true],
    ['제가 선생님이 확인하실 신청서에', true], ['우리 반 지수가 선생님이 검토하실 신청서에', false],
  ]) {
    for (const count of [20, 25]) {
      const transcript = `${subject} 아침에는 40명, 저녁에는 ${count}명을 모집하기로 했습니다. 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.`;
      const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers],
        count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true], transcript);
    }
  }
});

test('U15-B는 총무와 조교의 공동 모집을 인정하고 앞 절에서 화자와 상의한 모집자와 구분한다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const unit = loadUnit('U15'), spec = specOf(unit.measure.B);
  for (const role of ['박 조교', '지원팀 선생님', '축제 담당자']) {
    assert.ok(Object.hasOwn(unit.cast, role), role);
  }
  for (const [subject, independent] of [
    ['저와 총무 둘이', true], ['저와 조교 둘이', true], ['저와 서기 둘이', true],
    ['지수는', false], ['하린은', false], ['수빈은', false], ['권태오는', false],
    ['박 조교는', false], ['단골손님은', false], ['저와 하린은', true], ['저와 박 조교는', true],
    ['수필가는', false], ['작곡가는,', false], ['수영은 이번 학기에,', false],
    ['수영은 제가', true], ['저와 작곡가는', true],
    ['인원은', true], ['모집 인원은', true], ['수량은', true], ['모집 기간은', true], ['시식 행사는', true],
    ['저와 조원 둘이', true], ['저와 학부모 둘이', true], ['저와 조교님들 모두가', true],
    ['저와 박 조교 둘이', true], ['저와 지원팀 선생님 둘이', true], ['저와 축제 담당자 둘이', true],
    ['저와 학과 조교 둘이', true], ['저와 하린 총무 둘이', true], ['저와 조교 하린 둘이', true],
    ['저하고 총무하고 하린이가', true], ['저하고 담임 선생님하고 수빈이가', true],
    ['저하고 감독님하고 하린이가', true], ['저와 대표 둘이', true],
    ['총무와 조교 둘이', false], ['우리 반 조교가', false], ['저와 만난 조교 둘이', false],
    ['저와 상의한 총무 둘이', false], ['저와 상의하고 둘이', false], ['저와 감독하고 하린이가', false],
    ['저하고 손님하고 하린이가', true], ['저와 손님과 하린이가', true], ['저와 손님들 모두가', true],
    ['저랑 동생이랑 지수가', true], ['저랑 아버지랑 하린이가', true], ['저랑 여동생이랑 지수가', true],
    ['저와 상담사 둘이', true], ['저와 특강 강사 둘이', true], ['저하고 특강 강사하고 하린이가', true],
    ['저와 교감 둘이', true], ['저와 교감님하고 지수가', true], ['저와 교감하고 지수가', false],
    ['저와 만난 강사 둘이', false], ['저와 상담하고 강사 둘이', false], ['저와 상담한 강사 둘이', false],
    ['저와 상담실 둘이', false], ['저와 가방 둘이', false], ['저와 접수 둘이', false], ['동생과 지수가', false],
    ['저와 맞은편 지수가', false], ['저와 주위 조교가', false],
    ['저와 국밥 둘이', false], ['저와 초인종 둘이', false], ['저와 함흥차사 둘이', false],
    ['저와 동갑 친구가', false], ['저와 동갑 둘이', false], ['저와 동년배 둘이', false],
    ['저와 파트너인 지수가', false], ['저와 제 파트너 둘이', true], ['저랑 파트너랑 하린이가', true],
    ['저와 숙직하고 지수가', false], ['지난달에 저와 인턴하고, 지수가', false],
    ['저와 인턴 둘이', true], ['저랑 인턴이랑 지수가', true],
    ['하린이가 지난달에 저와 인턴하고, 지수가', false], ['저와 인턴과 지수가', true],
    ['저하고 학교 친구하고 하린이가', true], ['저하고 우리 반 친구들하고 하린이가', true],
    ['저와 하린 동생 둘이', true], ['저와 하린 친구 둘이', true], ['저와 남자 친구 둘이', true], ['저와 여자 친구 둘이', true],
    ['저와 만난 친구 둘이', false], ['저와 만난 남자 친구 둘이', false], ['저와 같은 반인 친구 둘이', false],
    ['저와 동갑 친구 둘이', false], ['하린 동생과 지수가', false], ['하린과 여자 친구 둘이', false],
    ['저와 단골 손님 둘이', true], ['저와 단골손님 둘이', true], ['저하고 단골 손님하고 하린이가', true],
    ['저와 만난 단골 손님 둘이', false], ['단골 손님과 지수가', false], ['저와 찾은 손님 둘이', false],
    ['저와 카페 주인 둘이', true], ['저와 공방 주인 둘이', true], ['저하고 카페 사장님하고 하린이가', true],
    ['저와 만난 카페 주인 둘이', false], ['저와 만난 공방 주인 둘이', false], ['카페 주인과 하린이가', false],
    ['교실에서 천천히 동생과 나와 지수가', false], ['방을 동생과 나와 지수가', false],
    ['교실에서 아주 천천히 동생과 나와 지수가', false], ['방을 얼른 동생과 나와 지수가', false],
    ['동생과 나와, 지수가', false], ['동생과 나와，지수가', false], ['지수와 나하고 유진이가', true],
    ['교실에서 동생과 나와, 지수가', false], ['카페에서 동생과 나와 둘이', false],
    ['집을 동생과 나와 지수가', false], ['교실에서 동생과 하린과 나와 지수가', false],
    ['지수와 나와 유진이가', true], ['시식 담당자인 나와 지수가', true],
    ['저하고 우리 반 친구하고 하린이가', true], ['우리 반 친구하고 하린이가', false],
  ]) {
    for (const count of [20, 25]) {
      const rows = `${subject} 아침에는 40명, 저녁에는 ${count}명을 모집`;
      for (const claim of [rows + '합니다.', '학교에서 받은 안내에 적힌 대로, 저는 ' + rows + '하기로 했다고 말씀드립니다.']) {
        const transcript = claim + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
        const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
        assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers],
          count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true], transcript);
      }
    }
  }
});

test('U15-B는 신청서의 칸과 담당자를 구분하고 예산 비교절 뒤의 모집 인원을 읽는다', async () => {
  const { judgeLine } = await import('../tools/lib/드라마판정.mjs');
  const spec = specOf(loadUnit('U15').measure.B);
  for (const count of [20, 25]) {
    const rows = `아침에는 40명, 저녁에는 ${count}명을 모집합니다.`;
    for (const [claim, independent] of [
      ['신청서의 모집 인원 칸은 ' + rows, true], ['제 신청서의 첫 번째 칸은 ' + rows, true],
      ['표의 첫 번째 칸은 ' + rows, true], ['모집 인원 칸은 ' + rows, true],
      ['첫 칸은 ' + rows, true], ['첫 칸에 적을 내용은 ' + rows, true],
      ['빈칸은 ' + rows, true], ['인원 칸은 ' + rows, true], ['표에 적는 내용은 ' + rows, true],
      ['신청서에 적을 내용은 ' + rows, true], ['첫 칸을 적을 담당자는 ' + rows, false],
      ['지수가 정한 내용은 ' + rows, false], ['하린이 맡은 칸은 ' + rows, false],
      ['하린이 신청서에 적을 내용은 ' + rows, false], ['우리 반 지수가 정한 첫 칸은 ' + rows, false],
      ['제가 정한 내용은 ' + rows, true], ['제가 신청서에 직접 적을 내용은 ' + rows, true],
      ['저와 지수가 정한 내용은 ' + rows, true], ['지수가 정한 내용은 제가 ' + rows, true],
      ['저는 지원팀 선생님이 읽을 내용은 ' + rows, true], ['저는 지원팀 선생님이 확인하시는 첫 칸은 ' + rows, true],
      ['지수는 선생님이 읽으실 첫 칸은 ' + rows, false], ['선생님이 직접 쓰신 내용은 ' + rows, false],
      ['지수가 직접 쓰신 내용은 ' + rows, false], ['지수가 만드신 첫 칸은 ' + rows, false],
      ['지수가 정한 내신 칸은 ' + rows, false], ['지수가 정한 사실 내용은 ' + rows, false],
      ['지수가 정한 자신 항목은 ' + rows, false], ['저는 지원팀 선생님이 읽으실 내용은 ' + rows, true],
      ['지수가 정한 입실 시간 칸은 ' + rows, false], ['지수가 정한 지하실 칸은 ' + rows, false],
      ['지수는 선생님이 모은 첫 칸은 ' + rows, false], ['지수는 선생님이 모으신 첫 칸은 ' + rows, false],
      ['저는 지원팀 선생님이 모은 내용은 ' + rows, true], ['저는 지원팀 선생님이 모으신 내용은 ' + rows, true],
      ['지수가 모은 내용은 ' + rows, true], ['지수가 모으신 내용은 ' + rows, true],
      ['지수가 정리한 표의 첫 칸은 ' + rows, true], ['지수가 정한 표의 첫 칸은 ' + rows, true],
      ['지수는 제가 읽을 내용은 ' + rows, false], ['우리 반 지수가 제가 읽을 내용은 ' + rows, false],
      ['지수는 제가 정한 내용은 ' + rows, false], ['저와 지수는 제가 읽을 내용은 ' + rows, true],
      ['지수와 하린은 제가 읽을 내용은 ' + rows, false],
      ['첫 번째 칸은 제가 ' + rows, true], ['신청서의 담당자는 ' + rows, false],
      ['제 신청서의 모집 담당자는 ' + rows, false],
      [`아침에는 40명을 모집합니다. 예산이 지난 학기보다 많은 저녁에는 ${count}명을 모집합니다.`, true],
    ]) {
      const transcript = claim + ' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
      const { verdict, sure, note, checks } = judgeLine(spec, { transcript });
      assert.deepEqual([verdict, sure, note?.word ?? null, checks.numbers],
        count === 20 ? ['pass', independent, null, false] : ['note', false, '저녁 … 20명', true], transcript);
    }
  }
});
