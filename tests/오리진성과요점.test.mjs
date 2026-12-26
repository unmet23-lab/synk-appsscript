import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { 보고하기 } from '../tools/오리진성과보고.mjs';

test('승인한 집계가 없는 동안 요점은 빈 줄 없이 이름 카드의 걸음으로 시작하고, 덜 모인 날과 재지 않은 칸은 말하지 않는다', () => {
  const root = mkdtempSync(join(tmpdir(), '성과-')), now = Date.parse('2026-12-28T04:00:00+09:00');
  const 하루 = (날, 방문, 카드, 견적, 보냄) => ({ 날, 방문, 행동별: { name_hangul_card_save: 카드, name_hangul_gift_quote: 견적, name_hangul_gift_sent: 보냄 } });
  const 보고 = (날마다, 받은때 = '2026-12-27T21:15:00.000Z', 상태 = '됨') => 보고하기({ 날: '2026-12-28', 결과: [], 방문수신: '됨', 행동수신: '됨',
    진단자료: { 요약: { 행동: { 상태, 받은때, 화면별: [{ 쪽: '/korean/name/', 날마다 }] } } } }, now, undefined, root);
  const v = 보고([하루('2026-12-26', 90, 30, 9, 0), 하루('2026-12-27', 100, 40, 12, 3), 하루('2026-12-28', 5, 1, 0, 0)]);
  assert.equal(v.요점[0], '이름 카드  2026-12-27 방문 100회, 카드를 띄움 40회, 견적 칸을 엶 12회, 견적을 보냄 3회. 가장 많이 멈춘 자리는 「견적 칸을 엶」 다음이다(12회 가운데 3회만 견적을 보냄)');
  assert.match(v.요점[1], /^오늘 먼저 할 일/);assert.equal(v.요점.length, 2);
  assert.doesNotMatch(v.요점.join('\n'), /미확인|자료 없음|후기 없음/);assert.equal(v.집계상태, '승인 집계 없음', '상태 값은 그대로 남는다');
  // 견적 보내기는 12-27부터 온전히 쟀다. 앞 걸음이 열 번이 안 되면 멈춘 자리를 말하지 않는다
  assert.doesNotMatch(보고([하루('2026-12-26', 90, 30, 9, 0)]).요점[0], /견적을 보냄/);
  assert.equal(보고([하루('2026-12-27', 6, 2, 0, 0)]).요점[0], '이름 카드  2026-12-27 방문 6회, 카드를 띄움 2회, 견적 칸을 엶 0회, 견적을 보냄 0회');
  // 집계를 못 받았으면 숫자를 지어내지 않는다
  assert.match(보고([하루('2026-12-27', 100, 40, 12, 3)], undefined, '실패').요점[0], /^오늘 먼저 할 일/);
});
