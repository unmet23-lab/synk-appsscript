// 초대 손님 상세페이지 읽기의 화면 쪽(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 3절 · 4절).
// 읽은 결과로 답을 채우는 규칙(손님이 쓴 값은 덮지 않는다)과 첫 장 · 마무리 장 그림을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {stepView}=await import('./public/pulse-app/request-flow.mjs');
const {STEPS,PAGE_STEP,ACTION_DEFAULT,applyPageRead,regroupAction,actionDefaultOf,emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
const backend=readFileSync(new URL('./public/pulse-app/request-backend.mjs',import.meta.url),'utf8');

const read=(over={})=>({at:'2026-12-18T00:00:00.000Z',url:'https://shop.example.com/p/wood',ok:true,name:'합성 우드 향수',short:'니치 향수',brand:'합성',price:'',description:'',
  feats:['우드 향','6시간 지속'],lines:[{t:'가까이 올수록 따뜻한 향',why:''},{t:'하루 끝까지 남는 잔향',why:''}],color:'',rec:{kind:'beauty',action:'buy'},images:[],logo:'',ai:false,...over});
const fresh=(over={})=>({...emptyAnswers(),...over});

test('빈 칸만 채운다: 이름 · 특징 · 한마디 · 종류 · 행동, 그리고 비어 있는 올릴 곳과 구성은 갈래 추천으로',()=>{
  const a=fresh();
  assert.equal(applyPageRead(a,read(),null),'product');
  assert.equal(a.name,'합성 우드 향수');assert.equal(a.facts,'우드 향\n6시간 지속');assert.equal(a.oneThing,'가까이 올수록 따뜻한 향');
  assert.equal(a.kind,'beauty');assert.equal(a.action,'buy');assert.deepEqual(a.channels,['shorts']);assert.equal(a.package,'s15');
});

test('손님이 쓴 값은 덮지 않고, 앞 읽기가 넣은 값 그대로인 칸만 다시 읽기로 바꾼다',()=>{
  const a=fresh();applyPageRead(a,read(),null);
  a.name='내가 고친 이름';
  applyPageRead(a,read({name:'둘째 이름',feats:['시더우드'],lines:[{t:'새 한마디'}]}),read());
  assert.equal(a.name,'내가 고친 이름');assert.equal(a.facts,'시더우드');assert.equal(a.oneThing,'새 한마디');
  const mine=fresh({oneThing:'손님 한마디',facts:'손님 사실'});applyPageRead(mine,read(),null);
  assert.equal(mine.oneThing,'손님 한마디');assert.equal(mine.facts,'손님 사실');
});

test('손님이 고른 구성은 종류가 바뀌어도 지우지 않고, 결제로 잠긴 구성은 채우지도 않는다(설계 검토 CA2)',()=>{
  const a=fresh();applyPageRead(a,read({rec:{kind:'food',action:'buy'}}),null);
  a.package='photo';
  applyPageRead(a,read({rec:{kind:'place',action:'visit'}}),read({rec:{kind:'food',action:'buy'}}));
  assert.equal(a.kind,'place');assert.equal(a.package,'photo','where 장이 갈래 밖 구성도 그대로 보여 준다');
  const locked=fresh();applyPageRead(locked,read(),null,{locked:true});assert.equal(locked.package,'');
});

test('마무리 장이 켜 둔 갈래 기본 행동은 손님 답이 아니다: 읽은 추천이 바꾸고, 갈래가 바뀌면 비운다(설계 검토 CA1 · A2)',()=>{
  assert.deepEqual(ACTION_DEFAULT,{product:'buy',place:'visit',app:'install',brand:'remember'});
  // 마무리 장을 먼저 본 뒤 첫 장으로 돌아와 읽기: 켜 둔 기본값(사러 가기)을 읽은 추천이 바꾼다.
  const a=fresh({kind:'food',action:actionDefaultOf('food')});
  applyPageRead(a,read({rec:{kind:'food',action:'visit'}}),null);assert.equal(a.action,'visit');
  // 손님이 고른 다른 행동은 둔다.
  const chose=fresh({kind:'food',action:'ask'});applyPageRead(chose,read({rec:{kind:'food',action:'buy'}}),null);assert.equal(chose.action,'ask');
  // 무엇을 장에서 갈래를 바꾸면, 앞 갈래 기본값 그대로인 행동만 비운다(마무리 장에서 새 갈래 기본값이 다시 켜진다).
  const moved=fresh({kind:'food',action:'buy'});moved.kind='app';regroupAction(moved,'food');assert.equal(moved.action,'');
  const kept=fresh({kind:'food',action:'ask'});kept.kind='app';regroupAction(kept,'food');assert.equal(kept.action,'ask');
  const same=fresh({kind:'food',action:'buy'});same.kind='beauty';regroupAction(same,'food');assert.equal(same.action,'buy','같은 갈래 안에서는 그대로');
  // 읽기가 종류를 바꾸고 새 추천 행동이 없으면, 앞 갈래 기본값은 비운다.
  const read2=fresh();applyPageRead(read2,read({rec:{kind:'food',action:''}}),null);read2.action=actionDefaultOf('food');
  applyPageRead(read2,read({rec:{kind:'app',action:''}}),read({rec:{kind:'food',action:''}}));assert.equal(read2.kind,'app');assert.equal(read2.action,'');
  // 무엇을 장의 두 자리가 갈래를 바꿀 때 regroupAction을 부른다.
  // 제품 갈래만 고르고 업종을 고르지 않았을 때(업종 빈 글)도 앞 갈래 기본 행동을 알아본다(구현 검수 A3).
  const bare=fresh({kind:'',action:'buy'});bare.kind='app';regroupAction(bare,'product');assert.equal(bare.action,'');
  const stay=fresh({kind:'',action:'buy'});stay.kind='food';regroupAction(stay,'product');assert.equal(stay.action,'buy','업종을 고르는 것은 같은 갈래');
  const again=fresh({kind:'',action:'buy'});regroupAction(again,'product','product');assert.equal(again.action,'buy','같은 갈래를 다시 눌러도 그대로');
  // 읽은 결과에 종류가 없고 행동 추천만 있어도, 업종 없는 제품 갈래의 기본값은 추천으로 바뀐다(카본 2회차 A2).
  const noKind=fresh({kind:'',action:'buy'});applyPageRead(noKind,read({rec:{kind:'',action:'ask'}}),null,{group:'product'});assert.equal(noKind.kind,'');assert.equal(noKind.action,'ask');
  const readApp=fresh({action:'buy'});applyPageRead(readApp,read({rec:{kind:'app',action:'install'}}),null,{group:'product'});
  assert.equal(readApp.kind,'app');assert.equal(readApp.action,'install','제품 갈래 기본값은 앱 읽기의 추천으로 바뀐다');
});

test('첫 장은 서버가 읽기를 알고 의뢰서가 아직 없거나 쓰는 중일 때만 선다(설계 검토 CA3 · A1)',()=>{
  assert.match(backend,/canRead\(\)\{const live=project\(\)\?\.studio\?\.request;return features\(\)\?\.requestRead===true&&\(!live\|\|live\.status==='writing'\);\}/);
  assert.match(flow,/steps=\[\.\.\.\(backend\.canRead\?\.\(\)\?\[PAGE_STEP\]:\[\]\),\.\.\.STEPS\]/);
  assert.equal(STEPS.some(step=>step.id==='page'),false,'공개 새 의뢰서와 옛 방 의뢰서 단계는 그대로');
});

test('첫 장: 주소 칸, 읽는 중 세 단계와 멈추기, 읽어 온 것은 갈래의 어느 사진 칸이든 쪽 사진만 보인다',()=>{
  const view=(a,ctx)=>stepView('page',fresh(a),PAGE_STEP,0,8,ctx);
  const ask=view({},{read:{phase:'ask'}});assert.ok(ask.includes('data-bind="pageUrl"'));assert.ok(ask.includes('상세페이지 주소가 있으면 먼저 넣어 주세요'));
  const busy=view({},{read:{phase:'reading',url:'https://shop.example.com/p/wood',at:1}});
  assert.ok(busy.includes('data-read-steps'));assert.ok(busy.includes('data-do="readstop"'));assert.equal((busy.match(/<li class="is-done"/g)||[]).length,1);
  const shot={id:'a',source:'page',preview:'blob:a'},mine={id:'b',preview:'blob:b'},logo={id:'c',source:'page',preview:'blob:c'};
  const done=view({kind:'place',name:'합성 카페',slots:{space:{files:[shot,mine]},logo:{files:[logo]}}},{read:{phase:'done',result:read({rec:{kind:'place'}})}});
  assert.ok(done.includes('src="blob:a"'));assert.ok(done.includes('src="blob:c"'));assert.equal(done.includes('blob:b'),false,'손님이 올린 사진은 읽어 온 것에 넣지 않는다');
  assert.ok(done.indexOf('blob:a')<done.indexOf('blob:c'),'사진 먼저, 로고 나중');assert.ok(done.includes('data-do="readagain"'));
  const failed=view({pageUrl:'https://shop.example.com/p/none'},{read:{phase:'failed',reason:'blocked'}});assert.ok(failed.includes('data-read-fail'));
});

// 구현 검수(pulse-page-read-impl-1218) CA1 · CA2 · CA3 · CA4: 첫 장의 상태를 글자 대조가 아니라 mountRequestFlow를 최소 DOM 대역으로 실제로 돌려 잰다(외부 패키지 없음).
function node(extra={}){
  const listeners=new Map(),attrs=new Map(),classes=new Set();
  const self={dataset:{},style:{setProperty(){},removeProperty(){}},hidden:false,open:false,disabled:false,innerHTML:'',textContent:'',value:'',offsetHeight:0,clientHeight:0,scrollTop:0,children:[],
    classList:{add:(...a)=>a.forEach(c=>classes.add(c)),remove:(...a)=>a.forEach(c=>classes.delete(c)),toggle:(c,on)=>on===undefined?(classes.has(c)?classes.delete(c):classes.add(c)):on?classes.add(c):classes.delete(c),contains:c=>classes.has(c)},
    setAttribute(k,v){attrs.set(k,String(v));},getAttribute(k){return attrs.has(k)?attrs.get(k):null;},removeAttribute(k){attrs.delete(k);},hasAttribute(k){return attrs.has(k);},toggleAttribute(){},
    addEventListener(type,fn){(listeners.get(type)||listeners.set(type,[]).get(type)).push(fn);},removeEventListener(type,fn){const list=listeners.get(type);if(list&&list.includes(fn))list.splice(list.indexOf(fn),1);},
    dispatchEvent(event){if(!('target' in event))event.target=self;for(const fn of [...(listeners.get(event.type)||[])])fn(event);return true;},
    querySelector(){return null;},querySelectorAll(){return [];},closest(){return null;},matches(){return false;},focus(){},select(){},scrollIntoView(){},insertAdjacentHTML(){},remove(){},append(){},
    ...extra};
  return self;
}
const settled=async()=>{for(let i=0;i<12;i++)await new Promise(done=>setImmediate(done));};
async function withFlow(run){
  const keys=['document','addEventListener','removeEventListener','matchMedia','history','Image'],prev=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),flows=[];
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.matchMedia=()=>({matches:false});globalThis.history={state:{},pushState(){}};
  globalThis.Image=class{decode(){return Promise.resolve();}};
  globalThis.document={documentElement:node(),readyState:'complete',hidden:false,activeElement:null,querySelector:()=>null,createElement:()=>{const key=node(),value=node();return node({querySelector:q=>q==='.v'?value:q==='.k'?key:null});}};
  const {mountRequestFlow}=await import('./public/pulse-app/request-flow.mjs');
  const mount=(answers,backend={})=>{
    const named={},form=node({querySelector:q=>q==='[data-title]'?node():null}),mon=node(),lines=node({querySelectorAll:()=>[]});
    const fixed={'[data-ask]':form,'[data-mon]':mon,'[data-lines]':lines};
    const host=node({querySelector:q=>q==='[data-portrait-film]'?null:fixed[q]||(named[q]??=node()),querySelectorAll:()=>[]});
    const root=node({querySelector:q=>q==='.sx-q'?host:null});
    const saves=[];
    const flow=mountRequestFlow(root,{backend:{answers,save(value){saves.push(structuredClone(value));return Promise.resolve();},canRead:()=>true,pageRead:null,...backend}});flows.push(flow);
    const click=(what,data={})=>host.dispatchEvent({type:'click',target:{closest:q=>q==='[data-do]'?{dataset:{do:what,...data}}:null}});
    const type=(bind,value)=>host.dispatchEvent({type:'input',target:{dataset:{bind},value,type:'text'}});
    return {flow,host,named,form,click,type,saves,step:()=>host.dataset.step,label:()=>named['[data-next-label]']?.textContent,error:()=>named['[data-error]']?.textContent||''};
  };
  try{await run(mount);}finally{for(const flow of flows)flow.unmount();for(const key of keys){if(prev[key]===undefined)delete globalThis[key];else globalThis[key]=prev[key];}}
}
// 서버 길을 흉내 낸 읽기: 멈추면(signal) AbortError로 끊긴다. hold가 참이면 손으로 풀 때까지 기다린다.
function reader(){
  const calls=[],gates=[];
  const read=(input,{signal}={})=>{calls.push(input.url);return new Promise((done,fail)=>{gates.push(done);signal?.addEventListener('abort',()=>{const error=new Error('aborted');error.name='AbortError';fail(error);});});};
  return {calls,gates,read};
}
const shot=(id,slot='front')=>({id,slot,fileName:'page-1.png',mimeType:'image/png',byteSize:10,inline:true,source:'page',preview:'blob:'+id});

test('멈추면 넣은 주소는 해 본 주소로 남아, 주 단추가 같은 주소를 다시 읽지 않고 다음 장으로 간다(구현 검수 CA1)',async()=>{
  await withFlow(async mount=>{
    const r=reader(),answers=emptyAnswers(),m=mount(answers,{read:r.read});
    assert.equal(m.step(),'page');assert.equal(m.label(),'주소 없이 직접 쓸게요');
    m.type('pageUrl','shop.example.com/p/wood');
    m.click('next');assert.equal(r.calls.length,1);assert.equal(m.label(),'읽는 중이에요');
    m.click('readstop');await settled();
    assert.equal(answers.pageUrl,'https://shop.example.com/p/wood');assert.equal(m.label(),'다음');
    m.click('next');await settled();
    assert.equal(r.calls.length,1,'같은 주소를 다시 읽지 않는다');assert.equal(m.step(),'what');
  });
});

test('멈춘 뒤에 답이 이미 와 있으면 그 읽기를 받는다: 서버가 적은 사진과 이름이 화면 칸에도 선다(구현 검수 CA2)',async()=>{
  await withFlow(async mount=>{
    const answers=emptyAnswers(),photo=shot('11111111-1111-4111-8111-111111111111');
    const m=mount(answers,{read:async()=>({read:read(),files:[photo],dropped:[]})});
    m.type('pageUrl','https://shop.example.com/p/wood');
    m.click('next');m.click('readstop');await settled();
    assert.equal(answers.name,'합성 우드 향수');assert.deepEqual(answers.slots.front.files.map(file=>file.id),[photo.id]);
    assert.equal(m.label(),'다음');assert.equal(m.step(),'page');
  });
});

test('앞서 읽은 것이 있으면 새 주소를 못 읽어도 앞 주소와 답이 그대로다. 409는 같은 주소를 되풀이해 읽지 않는다(설계 검토 CA5 · 구현 검수 CA1)',async()=>{
  await withFlow(async mount=>{
    const first=read(),answers=emptyAnswers(),m=mount(answers,{pageRead:first,read:async()=>({read:{...read(),ok:false,reason:'http_403',url:'https://shop.example.com/p/other'},files:[],dropped:[]})});
    assert.equal(answers.name,'합성 우드 향수','다시 열 때 세 칸이 모두 비었으면 앞 읽기로 채운다(설계 검토 CA8)');
    assert.equal(m.label(),'다음');m.click('readagain');assert.equal(m.label(),'다음','다른 주소로 다시 읽기를 눌러도 주소를 고치기 전에는 다음 장으로 간다');
    m.type('pageUrl','https://shop.example.com/p/other');assert.equal(m.label(),'읽어서 채우기');
    m.click('next');await settled();
    assert.equal(answers.pageUrl,first.url,'넣은 주소가 앞 주소로 돌아간다');assert.equal(answers.name,'합성 우드 향수');
    assert.equal(m.error(),'새 주소는 읽지 못해서 앞서 읽은 내용을 그대로 뒀어요.');assert.equal(m.label(),'다음');
  });
  // 읽은 뒤 자료 장에서 주소만 새로 고치고 다시 읽기를 누르면, 읽은 적 없는 그 주소는 주 단추가 읽는다(카본 2회차 A3).
  await withFlow(async mount=>{
    const answers=emptyAnswers(),m=mount(answers,{pageRead:read(),read:async()=>({read:read(),files:[],dropped:[]})});
    m.type('pageUrl','https://shop.example.com/p/from-files');m.click('readagain');assert.equal(m.label(),'읽어서 채우기');
  });
  await withFlow(async mount=>{
    let calls=0;const answers=emptyAnswers(),m=mount(answers,{read:async()=>{calls+=1;const error=new Error('이미 보낸 의뢰서예요.');error.status=409;throw error;}});
    m.type('pageUrl','https://shop.example.com/p/wood');
    m.click('next');await settled();
    assert.equal(m.error(),'이미 보낸 의뢰서예요.');assert.equal(m.label(),'다음');
    m.click('next');await settled();assert.equal(calls,1);assert.equal(m.step(),'what');
  });
  await withFlow(async mount=>{
    const answers=emptyAnswers();answers.name='손님 이름';
    mount(answers,{pageRead:read()});assert.equal(answers.name,'손님 이름','손님이 쓴 칸이 하나라도 있으면 다시 채우지 않는다');assert.equal(answers.facts,'');
  });
});

test('바깥 읽기를 늘 막는 쇼핑몰은 읽지 않고 바로 직접 적기로 잇는다',async()=>{
  await withFlow(async mount=>{
    const r=reader(),answers=emptyAnswers(),m=mount(answers,{read:r.read});
    m.type('pageUrl','https://smartstore.naver.com/shop/products/12');
    m.click('next');await settled();
    assert.equal(r.calls.length,0);assert.equal(m.label(),'다음');
    m.click('next');await settled();assert.equal(m.step(),'what');
  });
});

test('읽는 동안에는 장을 옮기지 않고 주 단추가 잠기며, 끝나면 첫 장이 읽어 온 것으로 선다(구현 검수 CA3)',async()=>{
  await withFlow(async mount=>{
    const r=reader(),answers=emptyAnswers(),m=mount(answers,{read:r.read});
    m.type('pageUrl','https://shop.example.com/p/wood');
    m.click('next');const button=m.named['[data-do="next"]'];
    assert.equal(button.disabled,true);
    m.flow.goto('files');m.click('goto',{id:'files'});m.click('back');await settled();
    assert.equal(m.step(),'page','읽는 중에는 다른 장으로 가지 않는다');assert.equal(r.calls.length,1);
    r.gates[0]({read:read(),files:[shot('22222222-2222-4222-8222-222222222222')],dropped:[]});await settled();
    assert.equal(button.disabled,false);assert.equal(answers.name,'합성 우드 향수');assert.equal(m.label(),'다음');
    m.click('next');await settled();assert.equal(m.step(),'what');
  });
});

test('마무리 장의 갈래 기본 행동: 들어올 때 켜고 함께 저장하며, 손님이 이 갈래에서 비운 행동은 다시 그려도 되살리지 않는다(구현 검수 A1, 2회차 CA1)',async()=>{
  const later=()=>new Promise(done=>setTimeout(done,650));
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers,{step:'what'});
    await later();assert.equal(m.saves.length,0,'열기만 해서는 저장하지 않는다');
    m.click('goto',{id:'more'});await settled();
    assert.equal(m.step(),'more');assert.equal(answers.action,'buy');
    await later();assert.equal(m.saves.at(-1)?.action,'buy','들어올 때 켠 기본값은 장을 옮기며 저장한다');
    m.click('action',{id:'buy'});assert.equal(answers.action,'');
    m.click('clearfit');m.click('clearfit');m.click('goto',{id:'what'});await settled();m.click('goto',{id:'more'});await settled();
    assert.equal(m.step(),'more');assert.equal(answers.action,'','다시 그리거나 장을 다녀와도 비운 그대로');
    // 갈래를 바꾸면 비움 표시도 지운다: 새 갈래의 기본값이 켜진다.
    m.click('goto',{id:'what'});await settled();m.click('group',{id:'app'});m.click('goto',{id:'more'});await settled();
    assert.equal(answers.kind,'app');assert.equal(answers.action,'install');
    // 비웠던 제품 갈래로 돌아와도, 갈래가 바뀌며 표시를 지웠으니 기본값이 다시 켜진다.
    m.click('goto',{id:'what'});await settled();m.click('group',{id:'product'});m.click('kind',{id:'food'});m.click('goto',{id:'more'});await settled();
    assert.equal(answers.action,'buy');
  });
  // 갈래를 바꿨다가 돌아오면(앞 기본값은 regroupAction이 비웠다) 손님이 비운 적이 없으니 다시 켠다.
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers,{step:'what'});
    m.click('goto',{id:'more'});await settled();assert.equal(answers.action,'buy');
    m.click('goto',{id:'what'});await settled();m.click('group',{id:'app'});assert.equal(answers.action,'');
    m.click('group',{id:'product'});m.click('kind',{id:'food'});m.click('goto',{id:'more'});await settled();
    assert.equal(answers.action,'buy');
  });
  // 읽기가 채운 행동을 손님이 비워도 되살리지 않는다.
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',action:'buy',package:'s15',channels:['shorts']},m=mount(answers,{step:'more'});
    m.click('action',{id:'buy'});m.click('clearfit');m.click('goto',{id:'what'});await settled();m.click('goto',{id:'more'});await settled();
    assert.equal(answers.action,'');
  });
  // 마무리 장에서 저장된 의뢰서의 빈 행동은 손님이 비운 것이다: 다시 열어도 켜지 않고, 손님 조작 없이 저장하지 않는다(2회차 CA5).
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers,{step:'more'});
    assert.equal(m.step(),'more');assert.equal(answers.action,'');
    await later();assert.equal(m.saves.length,0);
  });
  // 바깥에서 마무리 장으로 옮기면(방 안 고치기의 goto) 기본값은 켜지만 저장은 손님 조작을 기다린다(2회차 CA5).
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers,{step:'what'});
    m.flow.goto('more');assert.equal(m.step(),'more');assert.equal(answers.action,'buy');
    await later();assert.equal(m.saves.length,0);
  });
});

test('멈춘 요청이 거절돼도 서버가 이미 적은 새 읽기가 있으면 다시 읽어 받고, 없으면 앞 상태로 돌아간다(구현 검수 2회차 CA3)',async()=>{
  await withFlow(async mount=>{
    const r=reader(),photo=shot('33333333-3333-4333-8333-333333333333'),answers=emptyAnswers();
    let asked=0;const m=mount(answers,{read:r.read,readState:async()=>{asked+=1;return {read:read(),files:[photo]};}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');m.click('readstop');await settled();
    assert.equal(asked,1);assert.equal(answers.name,'합성 우드 향수');assert.deepEqual(answers.slots.front.files.map(file=>file.id),[photo.id]);
    assert.equal(m.label(),'다음');
  });
  await withFlow(async mount=>{
    const r=reader(),first=read(),old=shot('44444444-4444-4444-8444-444444444444'),answers=emptyAnswers();
    answers.slots={front:{files:[old]}};
    const m=mount(answers,{pageRead:first,read:r.read,readState:async()=>({read:{...first},files:[old]})});
    m.click('readagain');m.type('pageUrl','https://shop.example.com/p/other');m.click('next');assert.equal(r.calls.length,1);m.click('readstop');await settled();
    assert.equal(answers.pageUrl,first.url,'새 읽기가 없으면 앞 주소로 돌아간다');assert.deepEqual(answers.slots.front.files.map(file=>file.id),[old.id]);
  });
});

test('제품 갈래만 고르고 업종을 고르기 전에 켜진 「사러 가기」는 앱 갈래로 바꾸면 비운다(구현 검수 A3)',async()=>{
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'',action:'buy',package:'s15',channels:['shorts']},m=mount(answers,{step:'what',fitGroup:'product'});
    assert.equal(m.step(),'what');
    m.click('group',{id:'app'});
    assert.equal(answers.kind,'app');assert.equal(answers.action,'');
  });
});

test('읽어 온 한마디 칩을 누르면 옆 미리 보기 문구도 바뀐다(구현 검수 A4)',async()=>{
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'beauty',package:'s15',channels:['shorts']},m=mount(answers,{step:'more',pageRead:read()});
    const shown=[];m.named['[data-copy]']=node({append:line=>shown.push(line.textContent)});
    m.click('coreline',{id:'1'});
    assert.equal(answers.oneThing,'하루 끝까지 남는 잔향');assert.deepEqual(shown,['하루 끝까지 남는 잔향']);
  });
});

test('마무리 장 맨 위의 세 칸: 읽은 한마디 칩, 행동 단추, 추천대로와 직접 고를 때 모두',()=>{
  const more=STEPS.find(step=>step.id==='more');
  const html=stepView('more',fresh({kind:'beauty',package:'s15',action:'buy',oneThing:'가까이 올수록 따뜻한 향'}),more,5,8,{readLines:['가까이 올수록 따뜻한 향','하루 끝까지 남는 잔향']});
  assert.ok(html.includes('data-bind="oneThing"'));assert.ok(html.includes('data-bind="facts"'));assert.ok(html.includes('data-do="action"'));
  assert.equal((html.match(/data-do="coreline"/g)||[]).length,2);
  assert.equal(html.includes('data-bind="screenText"'),false,'추천대로 화면에는 꼭 들어갈 말 칸이 없다');
  const custom=stepView('more',fresh({kind:'beauty',package:'s15',finish:'custom',action:'buy'}),more,5,8,{});
  assert.ok(custom.includes('data-bind="oneThing"')&&custom.includes('data-bind="facts"'));
  assert.ok(custom.includes('data-bind="screenText"')&&custom.indexOf('data-bind="oneThing"')<custom.indexOf('data-bind="screenText"'),'직접 고를 때 세 칸이 꼭 들어갈 말보다 위다(구현 검수 CA4)');
  // 미리 채운 느낌 비우기 단추는 느낌(win)이 있을 때만(설계 검토 A6).
  assert.equal(html.includes('data-do="clearfit"'),false);
  assert.ok(stepView('more',fresh({kind:'beauty',package:'s15',win:'story',oneThing:'x'}),more,5,8,{}).includes('data-do="clearfit"'));
});

test('확인 장은 채워진 핵심 세 칸을 보낸다: 읽기가 미리 채운 값도 손님이 보내기 전에 본다',()=>{
  const review=STEPS.find(step=>step.id==='review');
  const html=stepView('review',fresh({name:'합성 탄산수',kind:'food',package:'s15',channels:['shorts'],oneThing:'달지 않아서 매일 마셔요',facts:'설탕 0g',action:'buy',contactName:'김합성',email:'buyer@pulse-synthetic.test'}),review,7,8,{});
  for(const key of ['남길 것','믿게 할 사실','보고 나서'])assert.ok(html.includes(key),key);
  assert.ok(html.indexOf('남길 것')<html.indexOf('믿게 할 사실')&&html.indexOf('믿게 할 사실')<html.indexOf('보고 나서'));
  const bare=stepView('review',fresh({name:'합성 탄산수',kind:'food',package:'s15',channels:['shorts']}),review,7,8,{});
  assert.equal(bare.includes('믿게 할 사실'),false);
});
