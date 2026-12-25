'use strict';
/* 솔리오 표준의 화면 다리. synkDesktop.solioStd.bind(authKey)가 이 묶음을 준다. 답은 늘 얼굴이거나 {ok: false, code}다 */
module.exports = ({invoke, subscribe}) => ({
  look: id => invoke('look', {id}),
  turn: (id, bot) => invoke('turn', {id, bot}),
  press: (id, seen) => invoke('press', {id, seen}),
  undo: (id, seen) => invoke('undo', {id, seen}),
  edit: (id, name, input, seen) => invoke('edit', {id, name, input, seen}),
  answer: (id, what, seen) => invoke('answer', {id, what, seen}),
  onChanged: callback => subscribe('changed', callback),
});
