'use strict';
/* 솔리오 표준의 명세. 기능이 몇이든 등록부에는 이것 하나, 통로는 여섯이다. 기능을 더할 때는 ../cards/index.cjs에 한 줄을 더하고 여기는 고치지 않는다.
   켤 때와 다리를 만들 때 모두 읽히므로 맨 위에서 카드나 electron을 부르지 않는다. 저절로 도는 일(tick)은 통로가 아니라 본체(main.cjs의 stdRound)가 부른다 */
const MOST = 200, INPUT_MAX = 256 * 1024;

const name = v => typeof v === 'string' && v.length <= 40 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(v), word = v => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9-]{0,39}$/.test(v);
const mark = v => typeof v === 'string' && /^[0-9a-f]{20}$/.test(v), rev = v => Number.isSafeInteger(v) && v >= 0;
const many = (v, ok) => Array.isArray(v) && v.length > 0 && v.length <= MOST && v.every(ok);
/* 문마다 받는 꼴. 맞으면 그 칸만 새로 담고, 틀리면 null이다. 없는 이름인지는 한 길이 본다 */
const pick = (ok, value) => (ok ? value : null);
const validate = {
  look: i => pick(i?.id === '*' || name(i?.id) || many(i?.id, name), {id: i?.id}),
  turn: i => pick((i?.id === '*' || name(i?.id)) && (i.bot === undefined || name(i.bot)), {id: i?.id, bot: i?.bot}),
  press: i => pick(name(i?.id) && (mark(i.seen) || many(i.seen, mark)), {id: i?.id, seen: i?.seen}),
  undo: i => pick(name(i?.id) && (mark(i.seen) || rev(i.seen)), {id: i?.id, seen: i?.seen}),
  edit(i) {
    if (!name(i?.id) || !word(i.name) || !rev(i.seen)) return null;
    let input; try { input = JSON.stringify(i.input ?? null); } catch { return null; } // 글로 옮길 수 없는 것(함수, 서로 물린 자료)은 받지 않는다
    return typeof input === 'string' && input.length <= INPUT_MAX ? {id: i.id, name: i.name, input: JSON.parse(input), seen: i.seen} : null;
  },
  answer: i => pick(name(i?.id) && name(i.what) && (i.seen === undefined || mark(i.seen)), {id: i?.id, what: i?.what, seen: i?.seen}),
};

module.exports = Object.freeze({
  key: 'std', form: 'core', owner: 'solio', compartments: ['company'],
  needs: ['std-host'],
  service: ctx => require('../standard/host.cjs').create(ctx),
  preload: {name: 'solioStd'},
  ipc: {
    prefix: 'solio-std', validate,
    verbs: {
      look: (std, i) => std.look(i.id), turn: (std, i) => std.turn(i.id, {bot: i.bot}),
      press: (std, i) => std.press(i.id, {seen: i.seen}), undo: (std, i) => std.undo(i.id, {seen: i.seen}),
      edit: (std, i) => std.edit(i.id, i.name, i.input, {seen: i.seen}), answer: (std, i) => std.answer(i.id, i.what, {seen: i.seen}),
    },
  },
  events: ['changed'],
  lifecycle: {accountChanged: std => std.accountChanged(), wipeVolatile: std => std.wiped(), quit: std => std.quit()},
});
