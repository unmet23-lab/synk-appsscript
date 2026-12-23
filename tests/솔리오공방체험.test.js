'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const dir = path.join(__dirname, '../experiences/synk-home-v2/public/shift/solio');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const program = read('workshop.mjs');
const one = (node, key) => node.get(key).textContent;

// DOM을 소스의 ID에서 만든다.
function create() {
  class Node {
    constructor() {
      this.listeners = {};
      this.textContent = '';
    }
    addEventListener(name, f) {
      const previous = this.listeners[name];
      this.listeners[name] = previous ? e => { previous(e); f(e); } : f;
    }
    closest(selector) {
      return selector==='.cw-finish-actions' && this===nodes.get('trial-finish') ? finishWrap : null;
    }
    matches(selector) { return selector===':disabled' && Boolean(this.disabled); }
    hasAttribute(name) { return this[name]!==undefined; }
    focus() { this.focused = true; }
    dispatchEvent(e) { (this.fired ||= []).push(e.type); return true; }
    setAttribute(name, v) { this[name] = v; }
    removeAttribute(name) { delete this[name]; }
  }
  class Input extends Node {}
  class Select extends Node {
    get selectedIndex() { return this.options.findIndex(o => o.value === this.value); }
  }
  class Anchor extends Node {}
  class Button extends Node {}
  const nodes = new Map();
  for (const m of html.matchAll(/<([a-z0-9-]+)\s+[^>]*?\bid="([^"]+)"[^>]*>/gi)) {
    const [,tag,id] = m;
    const Kind = {input:Input,select:Select,a:Anchor,button:Button}[tag] || Node;
    const node = new Kind();
    node.value = m[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
    node.type = m[0].match(/\btype="([^"]*)"/)?.[1] || 'text';
    node.checked = /\bchecked\b/.test(m[0]);
    node.hidden = /\shidden\b/.test(m[0]);
    if (tag==='select') {
      node.options = [...html.slice(m.index, html.indexOf('</select>', m.index)).matchAll(/<option value="([^"]*)"( selected)?>([^<]*)</g)].map(o => ({value:o[1], text:o[3], selected:Boolean(o[2])}));
      node.value = (node.options.find(o => o.selected) || node.options[0]).value;
    }
    nodes.set(id,node);
  }
  const finishWrap = new Node();
  assert.match(html, /<div class="cw-finish-actions">\s*<button id="trial-finish"/);
  vm.runInNewContext(program, {
    HTMLElement:Node,
    HTMLInputElement:Input, HTMLSelectElement:Select, HTMLAnchorElement:Anchor, HTMLButtonElement:Button,
    window:new Node(), Event:class { constructor(type) { this.type = type; } },
    document:{getElementById:id=>nodes.get(id),querySelectorAll:()=>[]}
  }, {timeout:3000});
  const emit = (id,event='click',opts={})=>nodes.get(id).listeners[event](opts);
  function set(id,value) {
    const n=nodes.get(id);
    if (n.type==='checkbox') n.checked=value;
    else n.value=String(value);
    emit(id,'change');
  }
  return {nodes,set,emit,text:id=>one(nodes,id)};
}

test('설치판과 기존 공고 체험을 유지하고 공방 파일 해시가 맞는다',()=>{
  for(const file of ['daily.js','workshop.css','workshop.mjs']){
    const version=crypto.createHash('sha256').update(read(file)).digest('hex').slice(0,12);
    assert(html.includes('/shift/solio/'+file+'?v='+version));
  }
  for(const id of ['solio-cake','solio-ledger','solio-trial','solio-fit','solio-inquiry','solio-workshop','solio-practice','platform','solio-consult']){
    assert.equal(html.split('id="'+id+'"').length,2,id);
  }
  assert(!/\b(?:fetch|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|innerHTML|postMessage)\b/.test(program));
});

test('수량, 토퍼, 초과 입금, 픽업일 마감, 원가 손실과 잘못된 입력을 구분한다',()=>{
  const {nodes,text,set,emit}=create();
  assert.equal(nodes.get('solio-trial').hidden,false);
  assert.deepEqual(['quote','delta','balance','left','margin','closing'].map(x=>text('trial-'+x)),['43,000원','+1,000원','23,000원','10,000원','23.3%','0원']);
  set('trial-done',true);
  assert.equal(text('trial-closing'),'43,000원');
  set('trial-topper',false);
  assert.equal(text('trial-closing'),'42,000원');
  set('trial-paid',46000);
  assert.equal(text('trial-balance'),'4,000원');
  assert.match(text('trial-balance-label'),/초과|돌려|환급/);
  set('trial-cost',47000);
  assert.equal(text('trial-left'),'-5,000원');
  assert.equal(text('trial-margin'),'-11.9%');
  set('trial-units',5);
  assert.equal(text('trial-quote'),'210,000원');
  set('trial-topper',true);
  assert.equal(text('trial-quote'),'215,000원');
  for(const v of ['','-2','1e0','0.1','+2','0','1,0','6']){
    set('trial-units',v);
    assert.equal(nodes.get('trial-results').hidden,true);
    assert.equal(text('trial-quote'),'');
  }
  emit('trial-reset');
  assert.equal(text('trial-quote'),'43,000원');
  assert.equal(text('trial-closing'),'0원');
});

test('첫 화면은 무료 체험을 먼저 안내하고, 내 상품 견적과 도구, 내려받기를 지나 맞춤 설정 상담에 닿는다',()=>{
  // 2026-12-23에 한 화면에 하나씩 보이는 짜임으로 바꾸고, 따로 있던 「솔리오 직접 설정」 안내를 맞춤 설정 상담 하나로 합쳤다
  const at=x=>html.indexOf(x);
  const top=html.slice(at('id="top"'),at('id="features"'));
  assert.match(top,/href="#solio-trial">무료 웹 체험/);
  assert.match(top,/href="#platform">PC 앱 내려받기/);
  assert.doesNotMatch(top,/맞춤 설정|49만 원/);
  const order=['id="features"','id="solio-trial"','id="my-shop"','id="solio-cake"','id="solio-practice"','id="platform"','id="solio-consult"','id="faq"'].map(at);
  assert(order.every((n,i)=>n>0&&(!i||n>order[i-1])),'칸의 차례 '+order);
  const paid=html.slice(at('id="solio-consult"'),at('id="faq"'));
  assert.match(paid,/Windows PC 1대/);
  assert.match(paid,/49만 원/);
  assert.match(html.slice(at('id="trial-thread"'),at('id="my-shop"')),/href="#solio-inquiry"/);
  assert.doesNotMatch(html,/솔리오 직접 설정|판매 준비/);
});

test('가상 주문을 마치면 고른 업무만 상담 칸에 적히고, 주문 숫자와 손님이 직접 적은 글은 건드리지 않는다',()=>{
  const {nodes,text,set,emit}=create();
  const click=id=>emit(id,'click',{button:0,isTrusted:true,preventDefault(){}});
  const done=nodes.get('trial-complete'),memo=nodes.get('ask-memo'),topic=nodes.get('trial-topic');
  set('trial-paid','-1');
  click('trial-finish');
  assert.equal(done.hidden,true);
  set('trial-paid','27186');
  assert.equal(done.hidden,true);
  click('trial-finish');
  assert.equal(done.hidden,false);
  assert.equal(nodes.get('trial-finish').closest('.cw-finish-actions').hidden,true);
  assert.equal(text('trial-closing'),'43,000원');
  assert.equal(text('trial-balance'),'15,814원');
  assert.equal(memo.value,'','고르기만 해서는 적히지 않는다');
  assert.match(html, /<a(?=[^>]* id="trial-use")(?=[^>]* href="#solio-inquiry")[^>]*>/);
  topic.value='askB';
  click('trial-use');
  assert.equal(memo.value,'견적 계산과 수금 확인');
  assert.deepEqual(memo.fired,['input'],'상담 칸이 바뀐 줄 알아야 글자 크기를 맞춘다');
  topic.value='askC';
  click('trial-use');
  assert.equal(memo.value,topic.options[2].text,'앞서 골라 적힌 업무는 새로 고른 업무로 바뀐다');
  assert.doesNotMatch(memo.value,/27,?186|15,?814|딸기|12월 23일|생일 축하해|ask[A-D]/);
  memo.value='단체 주문이 많아요';
  topic.value='askA';
  click('trial-use');
  assert.equal(memo.value,'단체 주문이 많아요');
  set('trial-topper',false);
  assert.equal(done.hidden,true);
  assert.equal(nodes.get('trial-finish').closest('.cw-finish-actions').hidden,false);
});
