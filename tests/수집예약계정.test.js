'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {missing, 받기계정} = require('../tools/수집서버/대화복구.cjs');

test('대화 복구는 같은 분야의 오전과 오후 예약, 합친 취업과 뉴스에 각각 소유 계정을 적용한다', () => {
  const 예외 = 'info-gemini-visa · 01:00';
  const slots = {info: 7, content: 4, byLabel: {[예외]: 0}};
  const items = ['03','15'].flatMap(h => missing({path뿌리:'.',수요뿌리:'.'},
    Date.parse('2026-12-19T'+h+':30:00+09:00'),()=>false,{})).filter(x=>x.section==='info');
  assert.equal(new Set(items.map(x=>x.label)).size,6);
  assert.equal(items.filter(x=>받기계정(slots,x)===0).length,1);
  for(const x of items) {
    assert.equal(받기계정(slots,x),x.label===예외?0:7);
    assert.equal(받기계정({info:1},x),1);
  }
  assert.equal(받기계정({info:7,byLabel:{[예외]:'0'}},{label:예외,section:'info'}),null);
  assert.equal(받기계정(slots,{label:'x',section:'content'}),4);
  assert.equal(받기계정(slots,{label:'x',section:'lecturer'}),null);
});
