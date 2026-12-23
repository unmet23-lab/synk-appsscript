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

// DOM을 소스의 ID에서 만들고, 메일 앱과 클립보드는 시험용 기록으로만 대체한다.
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
    scrollIntoView() {}
    setAttribute(name, v) { this[name] = v; }
    removeAttribute(name) { delete this[name]; }
  }
  class Input extends Node {}
  class Select extends Node {}
  class Anchor extends Node {}
  class Button extends Node {}
  const nodes = new Map(), opened = [], copied = [];
  for (const m of html.matchAll(/<([a-z0-9-]+)\s+[^>]*?\bid="([^"]+)"[^>]*>/gi)) {
    const [,tag,id] = m;
    const Kind = {input:Input,select:Select,a:Anchor,button:Button}[tag] || Node;
    const node = new Kind();
    node.value = m[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
    node.type = m[0].match(/\btype="([^"]*)"/)?.[1] || 'text';
    node.checked = /\bchecked\b/.test(m[0]);
    node.hidden = /\shidden\b/.test(m[0]);
    nodes.set(id,node);
  }
  const finishWrap = new Node();
  assert.match(html, /<div class="cw-finish-actions">\s*<button id="trial-finish"/);
  vm.runInNewContext(program, {
    HTMLElement:Node,
    HTMLInputElement:Input, HTMLSelectElement:Select, HTMLAnchorElement:Anchor, HTMLButtonElement:Button,
    window:new Node(),
    document:{getElementById:id=>nodes.get(id),querySelectorAll:()=>[]},
    navigator:{clipboard:{async writeText(v){copied.push(v);}}},
    location:{assign:url=>opened.push(url)}
  }, {timeout:3000});
  const emit = (id,event='click',opts={})=>nodes.get(id).listeners[event](opts);
  function set(id,value) {
    const n=nodes.get(id);
    if (n.type==='checkbox') n.checked=value;
    else n.value=String(value);
    emit(id,'change');
  }
  return {nodes,opened,copied,set,emit,text:id=>one(nodes,id)};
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

test('시간가치로 추산한 회수는 올림하고 절감이 없거나 값이 비면 기존 금액을 지운다',()=>{
  const {nodes,text,set,emit}=create();
  assert.equal(nodes.get('fit-results').hidden,false);
  assert.equal(text('fit-money'),'120,000원');
  set('fit-count',24);set('fit-before',25);set('fit-after',10);set('fit-hourly','20,000');
  assert.equal(text('fit-minutes'),'360분');
  assert.equal(text('fit-money'),'120,000원');
  assert.equal(text('fit-payback'),'5개월');
  set('fit-hourly',0);
  assert.equal(text('fit-payback'),'—');
  set('fit-hourly',20000);set('fit-after',25);
  assert.equal(text('fit-payback'),'—');
  assert.equal(text('fit-minutes'),'0분');
  set('fit-after',40);
  assert.equal(text('fit-payback'),'—');
  assert.match(text('fit-minutes-label'),/추가|늘|더/);
  set('fit-after',0);set('fit-before',1);set('fit-count',1);set('fit-hourly',1);
  assert.equal(text('fit-money'),'1원 미만');
  assert.equal(text('fit-payback'),'29,400,000개월');
  set('fit-hourly','');
  assert.equal(text('fit-payback'),'');
  assert.equal(nodes.get('fit-results').hidden,true);
  set('fit-hourly',1000001);
  assert.equal(nodes.get('fit-hourly')['aria-invalid'],'true');
  emit('fit-reset');
  assert.equal(nodes.get('fit-hourly').value,'');
});

test('공방 상담에 입력 숫자나 임의 주제가 섞이지 않고 사용자가 여는 메일에만 초안을 넣는다',async()=>{
  const {nodes,opened,copied,text,set,emit}=create();
  const fallback=html.match(/<a id="ws-mail"[^>]*href="([^"]+)"/)[1].replaceAll('&amp;','&');
  assert.equal(new URL(fallback).searchParams.get('body').replace(/\r\n/g,'\n'),text('ws-draft'));
  set('trial-cost',918634);
  set('ws-problem','askB');set('ws-pc','pcYes');
  const draft=text('ws-draft');
  assert.match(draft,/견적/);
  assert.match(draft,/Windows/);
  assert(!draft.includes('918634'));
  assert.deepEqual(opened,[]);
  assert.deepEqual(copied,[]);
  emit('ws-copy');await Promise.resolve();
  assert.deepEqual(copied,[draft]);
  emit('ws-mail','click',{button:0,isTrusted:false});
  assert.deepEqual(opened,[]);
  emit('ws-mail','click',{button:0,isTrusted:true,preventDefault(){}});
  assert.equal(opened.length,1);
  const target=new URL(opened[0]);
  assert.equal(target.protocol,'mailto:');
  assert.equal(target.pathname,'hello@synk.im');
  assert.equal(target.searchParams.get('body').replace(/\r\n/g,'\n'),draft);
  for (const key of ['ctrlKey','metaKey','shiftKey','altKey']) {
    emit('ws-mail','click',{button:0,isTrusted:true,[key]:true,preventDefault(){}});
  }
  emit('ws-mail','auxclick',{button:1,isTrusted:true,preventDefault(){}});
  emit('ws-mail','auxclick',{button:2,isTrusted:true});
  emit('ws-mail','auxclick',{button:1,isTrusted:false});
  emit('ws-mail','click',{button:0,isTrusted:true,defaultPrevented:true});
  assert.equal(opened.length,6);
  assert(opened.every(url=>url===opened[0]));
  set('ws-problem','__proto__');set('ws-pc','injected');
  assert(!/__proto__|injected/.test(text('ws-draft')));
  assert.equal(nodes.get('ws-pc').value,'pcUnknown');
});

test('첫 화면은 무료 체험을 먼저 안내하고 유료 맞춤 설정은 상담 칸 첫 줄에, 별도 직접 설정은 준비 중으로 남긴다',()=>{
  // 2026-12-23에 한 화면에 하나씩 보이는 짜임으로 바꿨다: 첫 화면, 앱 화면, 무료 체험, 도구, 내려받기, 상담
  const at=x=>html.indexOf(x);
  const top=html.slice(at('id="top"'),at('id="features"'));
  assert.match(top,/href="#solio-trial">무료 웹 체험/);
  assert.match(top,/href="#platform">PC 앱 내려받기/);
  assert.doesNotMatch(top,/솔리오 직접 설정|판매 준비/);
  const order=['id="features"','id="solio-trial"','id="solio-quote"','id="own-quote"','id="solio-cake"','id="platform"','id="solio-consult"'].map(at);
  assert(order.every((n,i)=>n>0&&(!i||n>order[i-1])),'칸의 차례 '+order);
  const paid=html.slice(at('id="solio-workshop"'),at('id="solio-inquiry"'));
  assert(at('id="solio-workshop"')>at('id="solio-consult"'));
  assert.match(paid,/Windows PC 1대/);
  assert.match(paid,/1회 제안가 49만 원/);
  assert.match(html.slice(at('id="trial-thread"'),at('id="own-quote"')),/href="#solio-inquiry"/);
  const intro=html.slice(at('id="solio-practice"'),at('class="sp-compare"'));
  assert.match(intro,/솔리오 직접 설정/);
  assert.match(intro,/판매 준비/);
  assert.match(intro,/결제할 수 없습니다/);
});

test('가상 주문 마감과 업무 선택을 분리하고 직접 초안을 열어도 숫자와 손님 원문이 섞이지 않는다',async()=>{
  const {nodes,opened,copied,text,set,emit}=create();
  const click=id=>emit(id,'click',{button:0,isTrusted:true,preventDefault(){}});
  const done=nodes.get('trial-complete');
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
  const start=text('ws-draft');
  nodes.get('trial-topic').value='askB';
  assert.equal(text('ws-draft'),start);
  assert.match(html, /<button(?=[^>]* id="trial-use")(?=[^>]* type="button")[^>]*>/);
  emit('trial-use','click',{button:0,isTrusted:true,ctrlKey:true,preventDefault(){}});
  const draft=text('ws-draft');
  assert.match(draft,/가상 주문/);
  assert.equal(nodes.get('ws-draft').focused,true);
  assert.match(draft,/견적 계산과 수금 확인/);
  assert.doesNotMatch(draft,/27,?186|15,?814|딸기|12월 23일|생일 축하해|askB/);
  assert.deepEqual(opened,[]);
  assert.deepEqual(copied,[]);
  click('ws-copy');
  await Promise.resolve();
  assert.deepEqual(copied,[draft]);
  click('ws-unlink');
  assert.doesNotMatch(text('ws-draft'),/가상 주문/);
  nodes.get('trial-topic').value='__proto__';
  click('trial-use');
  assert.doesNotMatch(text('ws-draft'),/__proto__|object Object/);
  nodes.get('trial-topic').value='askB';
  click('trial-use');
  assert.match(text('ws-draft'),/가상 주문/);
  set('trial-topper',false);
  assert.equal(done.hidden,true);
  assert.equal(nodes.get('trial-finish').closest('.cw-finish-actions').hidden,false);
  assert.doesNotMatch(text('ws-draft'),/가상 주문/);
  assert.deepEqual(opened,[]);
});
