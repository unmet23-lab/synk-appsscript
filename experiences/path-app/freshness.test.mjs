// 「공식 안내와 하루 두 번 대조해요」 줄의 경계 시험(2026-11-28, 카본 B4 뒤 문구를 「이 목록」으로 좁힘).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkedRange, freshText } from './freshness.mjs';

// 한국 시각으로 그날 정오
const kst = (date, hour = 12) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+09:00`);

test('확인일이 없으면 줄을 내지 않는다', () => {
  assert.equal(freshText([], kst('2026-11-28')), null);
  assert.equal(freshText([{ checkedAt: '11월 27일' }, {}], kst('2026-11-28')), null);
  assert.equal(checkedRange(null), null);
});

test('가장 이른 확인일이 오늘이나 어제면 「하루 두 번」과 그 날을 말한다', () => {
  const same = freshText([{ checkedAt: '2026-11-27' }, { checkedAt: '2026-11-27' }], kst('2026-11-28', 23));
  assert.equal(same.fresh, true);
  assert.equal(same.ko, '공식 안내와 하루 두 번 대조해요. 이 목록의 자료는 모두 11월 27일에 다시 확인했어요.');
  assert.match(same.en, /^We check these against the official sources twice a day\. Everything in this list was rechecked on /);
  const range = freshText([{ checkedAt: '2026-11-28' }, { checkedAt: '2026-11-27' }], kst('2026-11-28'));
  assert.match(range.ko, /11월 27일 이후에 다시 확인했어요\.$/);
  assert.match(range.en, /rechecked on or after /);
});

test('한국 날짜로 센다 — 자정 직후에도 어제 확인은 새것이다', () => {
  assert.equal(freshText([{ checkedAt: '2026-11-27' }], kst('2026-11-28', 0)).fresh, true);
  assert.equal(freshText([{ checkedAt: '2026-11-27' }], new Date('2026-11-28T14:59:00Z')).fresh, true, '11-28 23:59 KST');
  assert.equal(freshText([{ checkedAt: '2026-11-27' }], new Date('2026-11-28T15:00:00Z')).fresh, false, '11-29 00:00 KST');
});

test('이틀 넘게 지나면 「하루 두 번」을 말하지 않고 가장 오래된 확인일만 말한다', () => {
  const old = freshText([{ checkedAt: '2026-11-28' }, { checkedAt: '2026-11-20' }], kst('2026-11-28'));
  assert.equal(old.fresh, false);
  assert.equal(old.ko, '이 목록에서 가장 오래전에 확인한 자료는 11월 20일에 확인했어요.');
  assert.match(old.en, /^The oldest check in this list is from /);
  assert.doesNotMatch(old.ko + old.en, /하루 두 번|twice a day|이 화면|this screen/);
});
