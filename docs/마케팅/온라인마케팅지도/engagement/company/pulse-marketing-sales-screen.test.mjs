import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {marketingHeads,marketingLine} from './public/pulse-app/room-view.mjs';
import {MARKETING_KINDS} from './public/pulse-app/api.mjs';
import {marketingScreen,salesModel} from './public/pulse-app/marketing-view.mjs';
import en from './public/pulse-app/i18n/en.mjs';

// PULSE 고객 앱 「마케팅 성과」의 판매 결과 구역(2026-11-29). 설계: docs/디자인/PULSE결과화면_20261128/설계.md.
// 견본은 이 시험에서 지은 합성 자료다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
const at={from:'2026-10-31T15:00:00Z',to:'2026-11-27T14:59:59Z'};
const head={kind:'sales',runId:'2026-11',title:'11월 결과',measuredAt:at,summaryLine:'저희 영상 링크로 들어와서 산 분, 최소 37명'};
const report={kind:'sales',version:1,runId:'2026-11',title:'11월 결과',measuredAt:at,notes:[],store:{platform:'smartstore',name:'합성상점',path:'데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의',hours:24},film:{title:'합성 <b>영상</b>',postedAt:'2026-10-20'},
  total:{buyers:37,items:41,amount:1230000},
  channels:[{name:'인스타그램 프로필 링크',buyers:26,items:29,amount:870000},{name:'인스타그램 스토리 링크',buyers:9,items:10,amount:300000},{name:'유튜브 채널 링크',buyers:2,items:2,amount:60000}],
  brandSearch:{before:{from:'2026-09-23',to:'2026-10-19',buyers:12},after:{buyers:29}},checkedAt:'2026-11-28T00:30:00Z'};
const stateOf=(heads,reports)=>({status:'ready',heads:marketingHeads(heads),picks:Object.fromEntries(heads.map(item=>[item.kind,item.runId])),reports,open:new Set()});
const ready=()=>stateOf([head],{['sales\u0001'+'2026-11']:{status:'ready',report}});

// 줄 끝에서 갈라지지 않게 묶은 조각(12-24)은 걷어 내고 글만 견준다.
const whole=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replaceAll('\u00a0· ',' · ');

test('판매 결과: 화면과 목록이 새 종류를 알고, 고객 방의 한 줄은 판매 결과가 먼저다',()=>{
  assert.ok(MARKETING_KINDS.includes('sales'));
  const memo={kind:'memo',runId:'2026-11',title:'11월 한 장',measuredAt:at,summaryLine:'이번 달 한 장의 결론'};
  const heads=marketingHeads([memo,head]);
  assert.equal(heads.length,2);
  assert.equal(marketingLine(heads),'저희 영상 링크로 들어와서 산 분, 최소 37명');
  assert.equal(marketingLine(marketingHeads([memo])),'이번 달 한 장의 결론');
});

test('판매 결과: 큰 수 앞에 「최소」가 붙고, 받은 숫자를 더하거나 나누지 않고 그대로 보인다',()=>{
  const html=marketingScreen(ready());
  assert.match(html,/id="mk-sales"/);
  assert.match(html,/<span class="sx-mk-sales-least">최소<\/span><b class="sx-mk-big">37<\/b>/);
  // 화면 읽기에는 한 문장으로 읽힌다.
  assert.match(html,/저희 영상 링크로 들어와서 산 분은 최소 37명이에요\./);
  assert.match(html,/결제된 상품 41개 · 판매 금액 1,230,000원/);
  for(const [name,n] of [['인스타그램 프로필 링크',26],['인스타그램 스토리 링크',9],['유튜브 채널 링크',2]])assert.ok(html.includes(`<li><span>${name}</span><span class="sx-mk-sales-n">${n}명</span></li>`),name);
  assert.match(html,/가게 이름을 검색해서 산 분이 12명에서 29명이 됐어요\./);
  assert.match(html,/참고 · 저희 덕이라고 말하지 않는 숫자/);
  assert.match(whole(html),/왜 「최소」인가요/);
  assert.match(whole(html),/판매 통계의 「데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의」에서 같은 숫자를 보실 수 있어요\./);
  assert.match(html,/24시간 안에 결제한 분을 가게의 판매 통계가 세요\./);
  // 약속하는 낱말이 없다.
  for(const word of ['보장','ROAS','전환율','순위','%'])assert.equal(html.includes(word),false,word);
  // 받은 글은 평문으로만 들어간다.
  assert.equal(html.includes('<b>영상</b>'),false);
  assert.ok(whole(html).includes('합성 &lt;b&gt;영상&lt;/b&gt;'));
});

test('판매 결과: 판매 결과만 있으면 「이번 달 한 장」 자리를 그리지 않고, 참고 숫자가 없으면 그 칸도 없다',()=>{
  const html=marketingScreen(ready());
  assert.equal(html.includes('id="mk-memo"'),false);
  assert.equal((html.match(/data-room-title/g)||[]).length,1);
  const plain=stateOf([head],{['sales\u0001'+'2026-11']:{status:'ready',report:{...report,brandSearch:null}}});
  assert.equal(marketingScreen(plain).includes('sx-mk-sales-ref'),false);
  // 다른 리포트가 함께 있으면 판매 결과가 맨 앞이고 「이번 달 한 장」이 뒤에 온다.
  const memo={kind:'memo',runId:'2026-11',title:'11월 한 장',measuredAt:at,summaryLine:'결론'};
  const both=marketingScreen(stateOf([head,memo],{['sales\u0001'+'2026-11']:{status:'ready',report}}));
  assert.ok(both.indexOf('id="mk-sales"')<both.indexOf('id="mk-memo"'));
  assert.match(both,/data-mk-jump="sales"/);
});

test('판매 결과: 불러오는 중과 실패는 수 없이 상태만 보이고, 달이 둘이면 회차를 고른다',()=>{
  const waiting=marketingScreen(stateOf([head],{}));
  assert.match(waiting,/리포트를 불러오고 있어요\./);
  assert.equal(waiting.includes('sx-mk-big'),false);
  const failed=marketingScreen(stateOf([head],{['sales\u0001'+'2026-11']:{status:'error'}}));
  assert.match(failed,/data-mk-do="retry" data-kind="sales"/);
  const two=stateOf([head,{...head,runId:'2026-10',title:'10월 결과'}],{['sales\u0001'+'2026-11']:{status:'ready',report}});
  two.picks.sales='2026-11';
  assert.match(marketingScreen(two),/<select data-mk-run="sales">/);
});

test('판매 결과: 판매 결과가 앞에 서면 「이번 달 한 장」의 회차 고르기는 칸 머리가 아니라 그 자리 안에 있다',()=>{
  const memos=[{kind:'memo',runId:'2026-11',title:'11월 한 장',measuredAt:at,summaryLine:'결론'},{kind:'memo',runId:'2026-10',title:'10월 한 장',measuredAt:at,summaryLine:'앞 결론'}];
  const html=marketingScreen(stateOf([head,...memos],{['sales\u0001'+'2026-11']:{status:'ready',report}}));
  const top=html.slice(html.indexOf('id="mk-top"'),html.indexOf('id="mk-sales"')),memo=html.slice(html.indexOf('id="mk-memo"'));
  assert.equal(top.includes('data-mk-run="memo"'),false);
  assert.match(memo,/<div class="sx-mk-memo-pick">[\s\S]*data-mk-run="memo"/);
  // 판매 결과가 없으면 지금처럼 칸 머리에 있다.
  const plain=marketingScreen(stateOf(memos,{}));
  assert.match(plain.slice(0,plain.indexOf('id="mk-memo"')),/data-mk-run="memo"/);
});

test('판매 결과: 제목이 비어도 맨 앞에 가운뎃점이 붙지 않고 「판매 결과」로 선다',()=>{
  const html=marketingScreen(stateOf([{...head,title:''}],{['sales\u0001'+'2026-11']:{status:'ready',report:{...report,title:''}}}));
  assert.match(html,/<p class="sx-small sx-mk-sales-when">판매 결과 · /);
  const waiting=marketingScreen(stateOf([{...head,title:''}],{}));
  assert.match(waiting,/<p class="sx-small sx-mk-sales-when">판매 결과<\/p>/);
});

test('판매 결과: 꼴이 어긋난 값은 0과 빈 글자로 읽고, 겹친 자리 이름은 한 번만 남긴다',()=>{
  const m=salesModel({total:{buyers:-3,items:'4',amount:1.5},channels:[{name:'가',buyers:2,items:2,amount:10},{name:'가',buyers:9,items:9,amount:90},null,{name:'',buyers:1}],brandSearch:{before:{buyers:'x'},after:{}},checkedAt:'어제'});
  assert.deepEqual(m.total,{buyers:0,items:0,amount:0});
  assert.deepEqual(m.channels,[{name:'가',buyers:2,items:2,amount:10}]);
  assert.deepEqual(m.search,{before:0,after:0,from:'',to:''});
  assert.equal(m.checkedAt,'');
});

test('판매 결과: 화면의 글은 영어 사전에 모두 있고, 겉은 옛 CSS 한 곳에 있다',()=>{
  const source=read('marketing-view.mjs'),from=source.indexOf('// ── 판매 결과 ──'),to=source.indexOf('// ── 이번 달 한 장 ──');
  const part=source.slice(from,to),keys=[...part.matchAll(/\bt\('((?:[^'\\]|\\.)*)'(?:,[^)]*?,'([a-z]+)')?/g)].map(match=>match[2]?match[2]+'\u0004'+match[1]:match[1]);
  assert.ok(keys.length>=14);
  for(const key of keys)assert.ok(Object.hasOwn(en,key),key);
  assert.ok(Object.hasOwn(en,'판매 결과'));
  const css=read('film-legacy.css');
  for(const name of ['sx-mk-sales','sx-mk-sales-fig','sx-mk-sales-rows','sx-mk-sales-ref','sx-mk-sales-how'])assert.ok(css.includes('.'+name+'{'),name);
});

test('판매 결과: 제목 펼침이 읽는 글이 보이는 제목과 같고, 0명이면 산 분이 있다고 말하지 않는다',()=>{
  // 방 화면은 첫 [data-room-title]의 글(textContent)을 낱말로 쪼개 다시 그린다. 제목 안에 숨은 글이 있으면 두 글이 붙어 보인다(최종 검수 11-30).
  const html=marketingScreen(ready()),first=html.match(/<h1\b[^>]*data-room-title[^>]*>([\s\S]*?)<\/h1>/);
  assert.ok(first);
  assert.equal(first[1],'저희 영상 링크로 들어와서 산 분');
  assert.equal(html.includes('저희 영상 링크로 들어와서 산 분은 최소 37명이에요.'),true);
  assert.match(html,/실제는 이보다 많을 수 있어요\./);
  const none={...report,total:{buyers:0,items:0,amount:0},channels:[{name:'인스타그램 프로필 링크',buyers:0,items:0,amount:0}],brandSearch:null};
  const zero=marketingScreen(stateOf([head],{['sales\u0001'+'2026-11']:{status:'ready',report:none}}));
  assert.match(zero,/아직 이 주소로 결제한 분이 없어요\./);
  assert.equal(zero.includes('결제된 상품'),false);
  // 바로 가기로 뛰어 초점을 받은 판매 제목에도 초점 상자를 그리지 않는다.
  assert.match(read('film-legacy.css'),/:is\([^)]*\.sx-mk-sales-h[^)]*\)\[tabindex="-1"\]:focus-visible\{outline:none\}/);
});
