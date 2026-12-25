// 포스터의 짜임 시험: node --test experiences/synk-level/press/setting.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { packUnit } from '../tools/pack-units.mjs';
import { GAP, SHAPE, setLine, wordsOf } from './setting.mjs';

const units = ['u13', 'u14'].map((u) => packUnit(u).data), asked = units.flatMap((u) => [...(u.recall ?? []), ...(u.fill ?? []), ...u.days.flatMap((d) => d.drill ?? [])]).filter((q) => typeof q.ko === 'string' && q.ko.includes('[['));
const held = (q) => q.ko.replace(/\[\[\s*(.*?)\s*\]\]/, (_, x) => `[[${x || (Array.isArray(q.options) ? q.options[q.answer] : q.accept[0])}]]`), plain = (ko) => ko.replace(/\[\[|\]\]/g, '');
/** 글자 너비의 어림: 한글 .88, 숫자와 영어 .56, 문장 부호 .3. 굵으면 조금 넓다 */
const wide = (text, hot) => [...text].reduce((s, c) => s + (/[가-힣]/.test(c) ? .88 : /[\w]/.test(c) ? .56 : .3), 0) * (hot ? 1.06 : 1) - .03 * Math.max(0, [...text].length - 1);
const lines = [...new Set(asked.map(held))].filter((ko) => [...plain(ko).replace(/\s/g, '')].length <= 24), BOXES = [[346, 392], [316, 250], [346, 430], [560, 300]];

test('말이 하나도 빠지지 않고 차례대로 놓이며, 찍은 말만 굵다', () => {
  assert.ok(lines.length > 100, `문장 ${lines.length}`);
  for (const ko of lines) for (const [W, H] of BOXES) {
    const { rows } = setLine(ko, W, H, wide), said = rows.map((r) => r.bits.reduce((s, b) => s + (b.gap ? ' ' : '') + b.text, '')).join(' '), hot = rows.flatMap((r) => r.bits.filter((b) => b.hot).map((b) => b.text)).join(' ');
    assert.equal(said, plain(ko).replace(/\.$/, '')); assert.equal(hot, /\[\[\s*(.*?)\s*\]\]/.exec(ko)[1].replace(/\.$/, ''));
  }
});
test('줄은 너비와 높이를 넘지 않고 서로 겹치지 않는다', () => {
  for (const ko of lines) for (const [W, H] of BOXES) {
    const { rows, tall } = setLine(ko, W, H, wide), where = `${ko} ${W}x${H}`; assert.ok(tall <= H + 1, `${where} 높이 ${tall}`); let floor = -.5;
    for (const r of rows) {
      const last = r.bits.at(-1); assert.ok(r.width <= W + .5 && Math.abs(last.x + wide(last.text, last.hot) * r.px - r.width) < .5, `${where} 너비 ${r.width}`); assert.ok(Math.abs(r.tall - r.px * SHAPE) < .01, `${where} 줄의 높이`);
      assert.ok(r.y >= floor, `${where} 줄이 겹친다`); floor = r.y + r.tall; for (let i = 1; i < r.bits.length; i += 1) { const a = r.bits[i - 1], b = r.bits[i], gap = b.x - a.x - wide(a.text, a.hot) * r.px; assert.ok(Math.abs(gap - (b.gap ? GAP * r.px : 0)) < .5, `${where} 낱말 사이 ${gap}`); }
    }
    assert.ok(floor <= H + .5, `${where} 바닥 ${floor}`);
  }
});
test('찍은 말은 한 줄에 함께 서고, 벽에 거는 크기에서는 알아볼 만큼 크다', () => {
  for (const ko of lines) { const { rows } = setLine(ko, 346, 392, wide), lit = rows.filter((r) => r.bits.some((b) => b.hot)); assert.equal(lit.length, 1, `${ko} 찍은 말이 나뉜다`); assert.ok(lit[0].px >= 24, `${ko} 찍은 말이 작다 ${lit[0].px}`); assert.ok(Math.min(...rows.map((r) => r.px)) >= 17, `${ko} 가장 작은 줄 ${Math.min(...rows.map((r) => r.px))}`); }
});
test('걸어 두고 싶은 문장은 모두 있는 물음이고 한 문장이다', () => {
  const STARS = JSON.parse(fs.readFileSync(new URL('./stars.json', import.meta.url), 'utf8')), all = new Map(asked.map((q) => [q.id, held(q)]));
  for (const unit of ['u13', 'u14']) for (const id of STARS[unit]) { const at = [...all.keys()].filter((x) => x === `${unit}-${id}` || x.startsWith(`${unit}-${id}-`)); assert.ok(at.length, `${unit}-${id}는 없는 물음이다`); }
  assert.equal(wordsOf('아기가 깨지 [[않도록]] 조용히 걸어 주세요.').length, 6);
});
