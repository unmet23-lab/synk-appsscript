// 초대 손님 상세페이지 읽기의 화면 쪽(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 3절 · 4절).
// 읽은 결과로 답을 채우는 규칙(손님이 쓴 값은 덮지 않는다)과 첫 장 · 마무리 장 그림을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {stepView,pageIntent}=await import('./public/pulse-app/request-flow.mjs');
const data=await import('./public/pulse-app/request-data.mjs');
const {STEPS,PAGE_STEP,ACTION_DEFAULT,applyPageRead,effectiveAction,emptyAnswers}=data;
const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
const backend=readFileSync(new URL('./public/pulse-app/request-backend.mjs',import.meta.url),'utf8');

const read=(over={})=>({at:'2026-12-18T00:00:00.000Z',url:'https://shop.example.com/p/wood',ok:true,name:'합성 우드 향수',short:'니치 향수',brand:'합성',price:'',description:'',
  feats:['우드 향','6시간 지속'],lines:[{t:'가까이 올수록 따뜻한 향',why:''},{t:'하루 끝까지 남는 잔향',why:''}],color:'',rec:{kind:'beauty',action:'buy'},images:[],logo:'',ai:false,...over});
const fresh=(over={})=>({...emptyAnswers(),...over});

test('A1 파일 목록 없이 없음만 표시한 칸에도 페이지 사진을 한 번씩 옮긴다',()=>{
  const page={id:'page',source:'page',slot:'space'},mine={id:'mine',slot:'space'};
  const a=fresh({kind:'beauty',slots:{front:{none:true},space:{files:[page,mine]},screens:{files:[{...page,slot:'screens'}]}}});
  data.alignPagePhotos(a);
  assert.deepEqual(a.slots.front,{none:false,files:[{...page,slot:'front'}]});
  assert.deepEqual(a.slots.space.files,[mine]);
  assert.deepEqual(a.slots.screens.files,[]);
});

test('손님이 직접 누른 행동은 읽기 추천과 우연히 같았어도 다음 읽기가 비우지 않는다(아스트라 1218h GA2)',async()=>{
  const readA=read({rec:{kind:'food',action:'ask'}}),readB=read({rec:{kind:'food',action:'buy'}});
  const picked=fresh({kind:'food',action:'ask',actionPicked:true});applyPageRead(picked,readA,null);applyPageRead(picked,readB,readA);
  assert.equal(picked.action,'ask');
  const filled=fresh({kind:'food'});applyPageRead(filled,readA,null);assert.equal(filled.action,'ask');applyPageRead(filled,readB,readA);
  assert.equal(filled.action,'','읽기가 채운 행동은 다음 읽기를 따른다');
  await withFlow(async mount=>{
    const answers=fresh({name:'바삭칩',kind:'food',package:'s15',channels:['shorts'],finish:'rec'});const m=mount(answers,{step:'more',canRead:()=>false});
    m.click('action',{id:'ask'});assert.equal(answers.action,'ask');assert.equal(answers.actionPicked,true,'누른 것을 답에 남긴다');
  });
  const {normalizeRequestAnswers}=await import('./pulse-requests.mjs');
  assert.equal(normalizeRequestAnswers({...data.answersForServer(fresh({action:'ask',actionPicked:true}))}).actionPicked,true,'서버도 받아 다시 열어도 같다');
  assert.equal(Object.hasOwn(data.answersForServer(fresh()),'actionPicked'),false,'누르지 않았으면 보내지 않는다');
});

test('잘못 읽은 앞 제품의 특징과 한마디는 다음 읽기에 그 값이 없어도 남지 않는다. 손님이 고친 칸은 그대로다(아스트라 1218 GA5)',()=>{
  const wrong=read({name:'다른 제품',feats:['6시간 지속'],lines:[{t:'앞 제품의 한마디'}]}),right=read({name:'맞는 제품',feats:[],lines:[]}),later=read({name:'맞는 제품',feats:['시더우드'],lines:[{t:'새 한마디'}]});
  const a=fresh();applyPageRead(a,wrong,null);assert.equal(a.facts,'6시간 지속');
  applyPageRead(a,right,wrong);assert.equal(a.name,'맞는 제품');assert.equal(a.facts,'','특징이 없는 새 쪽이면 앞 제품의 특징을 비운다');assert.equal(a.oneThing,'');
  applyPageRead(a,later,right);assert.equal(a.facts,'시더우드','다음 읽기가 다시 채운다');assert.equal(a.oneThing,'새 한마디');
  const mine=fresh();applyPageRead(mine,wrong,null);mine.facts='손님이 적은 특징';applyPageRead(mine,right,wrong);assert.equal(mine.facts,'손님이 적은 특징','손님이 고친 칸은 그대로 둔다');
  // 손님이 먼저 쓴 값이 첫 읽기와 우연히 같아도 읽기가 채운 값이 아니다. 다음 읽기에 그 값이 없어도 지우지 않는다(12-19 검수 GA4).
  const typed=fresh({name:'다른 제품',facts:'6시간 지속',oneThing:'앞 제품의 한마디'});applyPageRead(typed,wrong,null);assert.deepEqual(typed.readFilled,[],'손님 값과 같은 읽기는 표시하지 않는다');
  applyPageRead(typed,read({name:'',feats:[],lines:[]}),wrong);
  assert.deepEqual([typed.name,typed.facts,typed.oneThing],['다른 제품','6시간 지속','앞 제품의 한마디'],'손님이 먼저 쓴 값은 다음 읽기가 비우지 않는다');
  const filled=fresh();applyPageRead(filled,wrong,null);assert.deepEqual(filled.readFilled,['name','facts','oneThing'],'읽기가 채운 칸만 표시한다');
});

test('종류를 바꿔도 직접 올린 다른 종류의 사진은 자료 장에 보이고 지울 수 있다(아스트라 1218 GA8)',async()=>{
  const {slotsShown,slotsFor}=data;
  const placed=fresh({kind:'place',slots:{front:{files:[{id:'p1',fileName:'page-1.png',preview:'blob:p1'}]}}});
  assert.equal(slotsFor('place').some(slot=>slot.id==='front'),false,'매장 칸에는 정면 칸이 없다');
  const shown=slotsShown(placed);assert.ok(shown.some(slot=>slot.id==='front'&&slot.need===false),'남은 정면 칸을 꼭 낼 칸이 아닌 채로 그린다');
  assert.deepEqual(slotsShown(fresh({kind:'place'})).map(slot=>slot.id),slotsFor('place').map(slot=>slot.id),'남은 파일이 없으면 지금 종류의 칸 그대로');
  const html=stepView('files',placed,STEPS.find(step=>step.id==='files'),0,STEPS.length,{});
  assert.match(html,/data-do="removefile" data-slot-id="front"/,'그 사진을 지울 수 있다');
  await withFlow(async mount=>{
    const removed=[],answers=fresh({name:'합성 카페',kind:'place',package:'s15',channels:['shorts'],slots:{front:{files:[{id:'p1',fileName:'page-1.png',mimeType:'image/png',byteSize:10,preview:'blob:p1'}]}}});
    const m=mount(answers,{step:'files',canRead:()=>false,remove:id=>{removed.push(id);return Promise.resolve();}});slotsDom(m);
    const key=m.form.innerHTML.match(/data-do="removefile" data-slot-id="front" data-at="0" data-key="([^"]+)"/)?.[1];assert.ok(key,'자료 장에 그 사진의 지우기 단추');
    m.form.innerHTML='<!--적던 자리-->'+m.form.innerHTML;m.click('removefile',{slotId:'front',at:'0',key});await settled();
    assert.ok(m.form.innerHTML.startsWith('<!--적던 자리-->'),'장 전체를 다시 그리지 않아 스크롤과 다른 칸이 그대로다(12-19 설계 검토)');
    assert.deepEqual(removed,['p1'],'다른 종류의 칸에 남은 사진도 지운다');
    assert.doesNotMatch(m.form.innerHTML,/data-slot-id="front"/,'마지막 사진을 지우면 다른 종류의 칸은 장에서 빠진다(12-19 검수 GA5)');
    assert.deepEqual(answers.slots.front?.files||[],[]);
  });
  // 글을 적는 중 늦게 받은 읽기가 다른 종류 칸의 마지막 사진을 먼저 비우면 화면에는 옛 줄만 남는다. 그 옛 단추를 눌러도 칸이 빠지고, 이미 없는 사진을 다시 지우거나 올리지 않는다(12-19 검수 1219b GA1).
  for(const what of ['removefile','retryfile'])await withFlow(async mount=>{
    const removed=[],answers=fresh({name:'합성 카페',kind:'place',package:'s15',channels:['shorts'],slots:{front:{files:[{id:'p1',fileName:'page-1.png',mimeType:'image/png',byteSize:10,preview:'blob:p1'}]}}});
    const m=mount(answers,{step:'files',canRead:()=>false,remove:id=>{removed.push(id);return Promise.resolve();}});slotsDom(m);
    const key=m.form.innerHTML.match(/data-do="removefile" data-slot-id="front" data-at="0" data-key="([^"]+)"/)?.[1];assert.ok(key);
    answers.slots.front.files=[];assert.match(m.form.innerHTML,/data-slot-id="front"/,'화면에는 옛 줄이 남아 있다');
    m.click(what,{slotId:'front',at:'0',key});await settled();
    assert.doesNotMatch(m.form.innerHTML,/data-slot-id="front"|data-slot="front"/,what+': 옛 단추를 눌러도 없는 칸은 장에서 빠진다');assert.deepEqual(removed,[],'없는 사진을 서버에서 지우지 않는다');
  });
});

test('빈 칸만 채운다: 이름 · 특징 · 한마디 · 종류 · 행동, 그리고 비어 있는 올릴 곳과 구성은 갈래 추천으로',()=>{
  const a=fresh();
  assert.equal(applyPageRead(a,read(),null),'product');
  assert.equal(a.name,'합성 우드 향수');assert.equal(a.facts,'우드 향\n6시간 지속');assert.equal(a.oneThing,'가까이 올수록 따뜻한 향');
  assert.equal(a.kind,'beauty');assert.deepEqual(a.channels,['shorts']);assert.equal(a.package,'s15');
  // 읽은 행동이 그 갈래 기본값과 같으면 「기본값을 따름」(빈 글)으로 받는다(3회차 CA1).
  assert.equal(a.action,'');assert.equal(effectiveAction(a),'buy');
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

test('보고 나서 할 일은 답에 손님이 누르거나 읽기가 채운 값만 둔다: 비어 있으면 갈래 기본값으로 푼다(설계 검토 1절 나)',()=>{
  assert.deepEqual(ACTION_DEFAULT,{product:'buy',place:'visit',app:'install',brand:'remember'});
  // 비어 있으면 업종의 갈래, 업종이 없으면 화면이 고른 갈래의 기본값이다. 손님 값은 그대로다.
  assert.equal(effectiveAction(fresh({kind:'food'})),'buy');assert.equal(effectiveAction(fresh({kind:'app'}),'product'),'install','업종이 화면 갈래보다 먼저다');
  assert.equal(effectiveAction(fresh({kind:''}),'product'),'buy');assert.equal(effectiveAction(fresh({kind:''}),''),'buy','종류도 갈래도 없으면 제품 기본값(빈 행동으로 보내지 않는다, 아스트라 1218h GA6)');
  assert.equal(effectiveAction(fresh({kind:'food',action:'ask'})),'ask');
  // 읽기는 빈 행동을 추천으로 채우고, 손님이 누른 값은 기본값과 같아도 덮지 않는다(설계 검토 2절 P2).
  const blank=fresh({kind:'food'});applyPageRead(blank,read({rec:{kind:'food',action:'visit'}}),null);assert.equal(blank.action,'visit');
  const chose=fresh({kind:'food',action:'buy'});applyPageRead(chose,read({rec:{kind:'food',action:'ask'}}),null);assert.equal(chose.action,'buy','손님이 알고 둔 기본값도 손님 값이다');
  // 앞 읽기가 넣은 값 그대로면 새 읽기를 따르고, 새 추천이 없으면 비워 새 갈래 기본값을 따른다.
  const again=fresh();applyPageRead(again,read({rec:{kind:'food',action:'ask'}}),null);assert.equal(again.action,'ask');
  applyPageRead(again,read({rec:{kind:'app',action:''}}),read({rec:{kind:'food',action:'ask'}}));
  assert.equal(again.kind,'app');assert.equal(again.action,'');assert.equal(effectiveAction(again),'install');
  // 갈래가 그대로여도 새 읽기가 기본값을 추천하면 앞 읽기가 넣은 추천을 비워 기본값을 따른다(4회차 CA3).
  const same=fresh();applyPageRead(same,read({rec:{kind:'food',action:'ask'}}),null);applyPageRead(same,read({rec:{kind:'food',action:'buy'}}),read({rec:{kind:'food',action:'ask'}}));
  assert.equal(same.action,'');assert.equal(effectiveAction(same),'buy');
  // 종류 없이 행동 추천만 있는 읽기도 빈 행동을 채운다(카본 2회차 A2).
  const noKind=fresh({kind:''});applyPageRead(noKind,read({rec:{kind:'',action:'ask'}}),null);assert.equal(noKind.kind,'');assert.equal(noKind.action,'ask');
  // 읽기가 갈래 기본값을 추천했으면 답에 쓰지 않는다. 종류를 모르는 읽기에 서버가 두는 제품 기본값도 같다(3회차 CA1).
  for(const rec of [{kind:'food',action:'buy'},{kind:'app',action:'install'},{kind:'place',action:'visit'},{kind:'brand',action:'remember'},{kind:'',action:'buy'}]){
    const b=fresh();applyPageRead(b,read({rec}),null);assert.equal(b.action,'',JSON.stringify(rec));
  }
  const odd=fresh();applyPageRead(odd,read({rec:{kind:'app',action:'buy'}}),null);assert.equal(odd.action,'buy','갈래 기본값과 다른 추천은 채운다');
  // 갈래 기본값을 답에 쓰던 옛 도구는 없다.
  assert.equal(data.regroupAction,undefined);assert.equal(data.actionDefaultOf,undefined);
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
// 사진 칸 묶음(data-slots · data-slots-more)의 대역: form.innerHTML 글에서 그 자리만 바꾼다. 다른 칸의 글은 건드리지 않는다.
function slotsDom(m){
  const base=m.form.querySelector,focused=[],cut=(from,to,html)=>{m.form.innerHTML=m.form.innerHTML.slice(0,from)+html+m.form.innerHTML.slice(to);};
  const mainAt=()=>{const html=m.form.innerHTML,from=html.indexOf('<div class="sx-slots" data-slots>');if(from<0)return null;let depth=0;for(const hit of html.slice(from).matchAll(/<div\b|<\/div>/g)){depth+=hit[0]==='</div>'?-1:1;if(!depth)return [from,from+hit.index+6];}return null;};
  const moreAt=()=>{const html=m.form.innerHTML,from=html.indexOf('<details class="sx-slots-more"');return from<0?null:[from,html.indexOf('</details>',from)+10];};
  const inMain=at=>!!at&&at.inSlots===true;
  m.form.querySelector=q=>{
    if(q==='[data-slots]')return mainAt()?Object.defineProperty(node({contains:inMain,querySelectorAll:()=>[]}),'outerHTML',{set(html){cut(...mainAt(),html);}}):null;
    if(q==='[data-slots-more]')return moreAt()?node({contains:()=>false,querySelectorAll:()=>[],remove(){cut(...moreAt(),'');}}):null;
    const at=q.match(/^\[data-(file|status)="([^"]+)"\]$/);if(at)return m.form.innerHTML.includes(`data-${at[1]}="${at[2]}"`)?node({dataset:{[at[1]]:at[2]},focus(){focused.push(q);}}):null;
    return q==='[data-title]'?node({focus(){focused.push(q);}}):base(q);
  };
  return {focused};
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
    const click=(what,data={},text)=>host.dispatchEvent({type:'click',target:{closest:q=>q==='[data-do]'?{dataset:{do:what,...data},...(text===undefined?{}:{textContent:text})}:null}});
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

// 마무리 장의 보고 나서 칩 가운데 켜진 것들(aria-pressed가 참인 칩의 id).
const litAction=m=>[...m.form.innerHTML.matchAll(/aria-pressed="true" data-do="action" data-id="(\w+)"/g)].map(hit=>hit[1]);
const later=()=>new Promise(done=>setTimeout(done,650));
// 보내기까지 갈 수 있는 답(이름, 연락처, 동의). 보내기는 400으로 돌려보내 접수증 없이 보낸 값만 본다.
const ready=over=>({...emptyAnswers(),name:'합성 탄산수',package:'s15',channels:['shorts'],contactName:'김합성',email:'buyer@pulse-synthetic.test',consent:true,rights:true,...over});
const sink=sent=>async values=>{sent.push(structuredClone(values));const error=new Error('잠시 뒤 다시');error.status=400;throw error;};

test('마무리 장의 보고 나서 할 일: 기본값은 켜져 보이지만 답에 쓰지 않고, 손님이 누른 값만 저장한다(설계 검토 1절 나)',async()=>{
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers,{step:'what'});
    m.click('goto',{id:'more'});await settled();
    assert.equal(m.step(),'more');assert.deepEqual(litAction(m),['buy'],'갈래 기본값이 켜져 보인다');assert.equal(answers.action,'','답에는 쓰지 않는다');
    await later();assert.equal(m.saves.at(-1)?.action,'','장을 옮기며 저장해도 빈 행동 그대로다');
    // 누른 칩이 손님 값이 되고, 다시 눌러도 꺼지지 않는다.
    m.click('action',{id:'ask'});assert.equal(answers.action,'ask');m.click('action',{id:'ask'});assert.equal(answers.action,'ask');
    await later();assert.equal(m.saves.at(-1)?.action,'ask');
    // 갈래를 바꿔도 손님이 고른 값은 그대로다.
    m.click('goto',{id:'what'});await settled();m.click('group',{id:'app'});m.click('goto',{id:'more'});await settled();
    assert.equal(answers.action,'ask');assert.deepEqual(litAction(m),['ask']);
  });
  // 고르지 않았으면 갈래를 바꿀 때 기본값도 저절로 새 갈래를 따른다. 제품 갈래에서 업종을 고르기 전에도 갈래로 푼다(구현 검수 A3).
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'',package:'s15',channels:['shorts']},m=mount(answers,{step:'what',fitGroup:'product'});
    m.click('goto',{id:'more'});await settled();assert.deepEqual(litAction(m),['buy']);
    m.click('goto',{id:'what'});await settled();m.click('group',{id:'app'});m.click('goto',{id:'more'});await settled();
    assert.equal(answers.kind,'app');assert.deepEqual(litAction(m),['install']);assert.equal(answers.action,'');
  });
  // 손님이 누른 값은 뒤에 읽은 추천이 덮지 않는다(설계 검토 2절 P2).
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers,{step:'more',read:async()=>({read:read({rec:{kind:'food',action:'ask'}}),files:[],dropped:[]})});
    m.click('action',{id:'buy'});m.click('goto',{id:'page'});await settled();
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(answers.name,'합성 우드 향수');assert.equal(answers.action,'buy');
  });
});

test('닫았다 다시 열어도 손님이 고르지 않은 행동이 답으로 굳지 않고, 확인 장에 보인 행동과 보낸 행동이 같다(설계 검토 2절 P1 · 3절)',async()=>{
  // 쓰는 중인 방을 다시 열면 첫 장부터 열린다: 마무리 장까지 가도 빈 행동을 기본값으로 바꿔 저장하지 않는다.
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']},m=mount(answers);
    m.click('goto',{id:'more'});await settled();await later();
    assert.deepEqual(litAction(m),['buy']);assert.ok(m.saves.length>0&&m.saves.every(save=>save.action===''),'저장된 행동은 늘 빈 글이다');
  });
  // 보낼 때는 확인 장이 보인 그 값(갈래 기본값)을 보낸다. 답 칸은 그대로 비어 있다.
  await withFlow(async mount=>{
    const sent=[],answers=ready({kind:'food'}),m=mount(answers,{step:'review',submit:sink(sent)});
    assert.equal(m.step(),'review');assert.ok(m.form.innerHTML.includes('보고 나서')&&m.form.innerHTML.includes('사러 가요'),'확인 장에 기본값이 보인다');
    m.click('next');await settled();
    assert.equal(sent.length,1);assert.equal(sent[0].action,'buy');assert.equal(answers.action,'');
  });
  // 손님이 고른 값이면 그 값을 보낸다.
  await withFlow(async mount=>{
    const sent=[],m=mount(ready({kind:'food',action:'ask'}),{step:'review',submit:sink(sent)});
    assert.ok(m.form.innerHTML.includes('문의해요'));m.click('next');await settled();assert.equal(sent[0].action,'ask');
  });
  // 이미 보낸 의뢰서를 고칠 때(firstSend가 거짓)는 풀지 않는다: 12-18 전에 빈 채 보낸 행동은 담당자가 정한다.
  await withFlow(async mount=>{
    const sent=[],m=mount(ready({kind:'food'}),{step:'review',firstSend:false,submit:sink(sent)});
    assert.equal(m.form.innerHTML.includes('보고 나서'),false);m.click('next');await settled();assert.equal(sent[0].action,'');
    m.flow.goto('more');assert.deepEqual(litAction(m),[]);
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

test('첫 장 주 단추가 할 일은 한 함수가 정해 말과 일이 같은 판단을 본다(설계 검토 1절 가)',()=>{
  const u='https://shop.example.com/p/wood';
  assert.equal(pageIntent({phase:'reading',url:u},u),'reading');
  assert.equal(pageIntent({phase:'ask',url:''},''),'empty');assert.equal(pageIntent(undefined,' '),'empty');
  assert.equal(pageIntent({phase:'ask',url:''},u),'read');assert.equal(pageIntent({phase:'ask',url:u},' '+u),'next','해 본 주소는 다시 읽지 않는다');
  assert.equal(pageIntent({phase:'failed',url:u},u),'next');assert.equal(pageIntent({phase:'failed',url:u},u+'?b'),'read');
  assert.equal(pageIntent({phase:'done',url:u},''),'next');assert.equal(pageIntent({phase:'done',url:u},u+'?b'),'next','읽어 온 뒤에는 「다른 주소로 다시 읽기」를 눌러야 읽는다');
});

test('잠시 못 읽은 주소는 「다시 읽기」로 같은 주소를 한 번 더 읽고, 주 단추는 그대로 다음 장으로 간다(설계 검토 2절)',async()=>{
  await withFlow(async mount=>{
    let calls=0;const answers=emptyAnswers(),m=mount(answers,{read:async()=>{calls+=1;if(calls===1){const error=new Error('지금 몰려 있어요');error.status=429;throw error;}return {read:read(),files:[],dropped:[]};}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(m.label(),'다음');assert.ok(m.form.innerHTML.includes('data-do="readretry"'));
    m.click('readretry');await settled();
    assert.equal(calls,2);assert.equal(answers.name,'합성 우드 향수');assert.equal(m.label(),'다음');
  });
  // 막힌 쇼핑몰이나 찾지 못한 페이지는 다시 읽어도 같으니 두지 않는다.
  for(const reason of ['blocked','http_404','empty'])assert.equal(stepView('page',fresh(),PAGE_STEP,0,8,{read:{phase:'failed',reason}}).includes('readretry'),false,reason);
  // 「다른 주소로 다시 읽기」를 눌렀다가 읽은 주소 그대로 넘어가면, 돌아왔을 때 읽어 온 것이 선다.
  await withFlow(async mount=>{
    const answers=emptyAnswers(),m=mount(answers,{pageRead:read()});
    m.click('readagain');m.click('next');await settled();assert.equal(m.step(),'what');
    m.click('back');await settled();assert.ok(m.form.innerHTML.includes('data-do="readagain"'),'읽어 온 것');
  });
});

test('응답 없이 끝난 읽기(연결 끊김)도 서버를 다시 읽어 더 새 읽기를 받고, 저장 응답 뒤에도 서버에 선 새 읽기에 맞춘다(설계 검토 1절 가)',async()=>{
  await withFlow(async mount=>{
    const photo=shot('55555555-5555-4555-8555-555555555555'),answers=emptyAnswers();let asked=0;
    const m=mount(answers,{read:async()=>{throw new Error('연결하지 못했어요');},readState:async()=>{asked+=1;return {read:read({at:'2026-12-18T00:00:05.000Z'}),files:[photo]};}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(asked,1);assert.equal(answers.name,'합성 우드 향수');assert.deepEqual(answers.slots.front.files.map(file=>file.id),[photo.id]);
  });
  // 서버가 상태 코드로 거절했으면(적지 않은 것이 확실) 다시 읽지 않는다.
  await withFlow(async mount=>{
    let asked=0;const m=mount(emptyAnswers(),{read:async()=>{const error=new Error('지금 몰려 있어요');error.status=429;throw error;},readState:async()=>{asked+=1;return null;}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();assert.equal(asked,0);
  });
  // 저장 응답 뒤: 서버만 새 읽기를 적었으면(응답을 잃은 읽기) 칸 사진과 읽어 온 것을 서버에 맞춘다. 답은 읽는 중에 다시 맞출 때와 같은 규칙: 손님이 쓴 칸은 두고 빈 칸은 채운다(3회차 CA4).
  await withFlow(async mount=>{
    const old=shot('66666666-6666-4666-8666-666666666666'),neo=shot('77777777-7777-4777-8777-777777777777'),answers=emptyAnswers();
    answers.slots={front:{files:[old]}};answers.name='손님 이름';answers.pageUrl='https://shop.example.com/p/wood';
    let live={read:read(),files:[old]};const m=mount(answers,{pageRead:read(),readNow:()=>live});
    live={read:read({at:'2026-12-18T00:00:09.000Z',url:'https://shop.example.com/p/new',name:'새 이름'}),files:[neo]};
    m.type('facts','손님 사실');await later();await settled();
    assert.deepEqual(answers.slots.front.files.map(file=>file.id),[neo.id],'서버가 뗀 앞 사진은 칸에서도 빠진다');
    assert.equal(answers.name,'손님 이름');assert.equal(answers.facts,'손님 사실');assert.equal(answers.oneThing,'가까이 올수록 따뜻한 향','빈 칸은 새 읽기로 채운다');assert.equal(answers.pageUrl,'https://shop.example.com/p/new');
    // 늦게 온 옛 저장 응답은 새 읽기를 되돌리지 않는다.
    live={read:read(),files:[old]};m.type('facts','손님 사실 둘');await later();await settled();
    assert.deepEqual(answers.slots.front.files.map(file=>file.id),[neo.id]);assert.equal(answers.pageUrl,'https://shop.example.com/p/new');
  });
});

test('읽어 온 한마디 칩을 누르면 옆 미리 보기 문구도 바뀐다(구현 검수 A4)',async()=>{
  await withFlow(async mount=>{
    const answers={...emptyAnswers(),kind:'beauty',package:'s15',channels:['shorts']},m=mount(answers,{step:'more',pageRead:read()});
    const shown=[];m.named['[data-copy]']=node({append:line=>shown.push(line.textContent)});
    m.click('coreline',{id:'1'},'하루 끝까지 남는 잔향');
    assert.equal(answers.oneThing,'하루 끝까지 남는 잔향');assert.deepEqual(shown,['하루 끝까지 남는 잔향']);
    // 늦게 받은 읽기로 읽기 결과가 바뀌어도 화면에 남은 칩을 누르면 그 칩의 글이 저장된다(아스트라 1218h GA3).
    m.click('coreline',{id:'0'},'옛 제품의 한마디');assert.equal(answers.oneThing,'옛 제품의 한마디');
  });
});

test('사진 줄의 단추는 그 파일의 표로 찾는다: 옛 줄의 단추가 다른 사진을 지우지 않는다(아스트라 1218h GA1)',async()=>{
  await withFlow(async mount=>{
    const removed=[],mine={id:'u1',fileName:'mine.jpg',mimeType:'image/jpeg',byteSize:10,preview:'blob:u1'};
    const answers={...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15',channels:['shorts'],slots:{front:{files:[mine]}}};
    const m=mount(answers,{step:'files',canRead:()=>false,remove:id=>{removed.push(id);return Promise.resolve();}});
    m.click('removefile',{slotId:'front',at:'0',key:'옛-줄의-표'});await settled();
    assert.deepEqual(removed,[],'표가 맞지 않는 옛 단추는 같은 순번의 다른 사진을 지우지 않는다');assert.equal(answers.slots.front.files.length,1);
  });
});

test('쓰는 중에 결제 구성이 바뀌거나 취소되면 그 장을 맞춘다(아스트라 초대코드 GA3 · GA5)',async()=>{
  await withFlow(async mount=>{
    let paid='';const answers={...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15',channels:['shorts'],finish:'custom',endCard:'logo'};
    const m=mount(answers,{step:'more',canRead:()=>false,paidNow:()=>paid,prepaidNow:()=>!!paid,paidLive:()=>!!paid,save(){paid='photo';return Promise.resolve();}});
    assert.match(m.form.innerHTML,/data-do="end"/);
    m.type('screenText','두 번 톡');await new Promise(done=>setTimeout(done,700));await settled();
    assert.equal(answers.package,'photo');assert.doesNotMatch(m.form.innerHTML,/data-do="end"/,'사진으로 결제되면 직접 고르기 장의 끝 화면 칩이 사라진다');
  });
  await withFlow(async mount=>{
    let live=true;const answers={...emptyAnswers(),name:'바삭칩',kind:'food',package:'s30',channels:['shorts']};
    const m=mount(answers,{step:'where',canRead:()=>false,paid:true,paidPackage:'s30',paidNow:()=>live?'s30':'',prepaidNow:()=>false,paidLive:()=>live,save(){live=false;return Promise.resolve();}});
    assert.equal((m.form.innerHTML.match(/data-do="package"/g)||[]).length,1,'결제한 구성 하나만');
    m.type('size','30초');await new Promise(done=>setTimeout(done,700));await settled();
    assert.ok((m.form.innerHTML.match(/data-do="package"/g)||[]).length>1,'담당자가 결제를 취소하면 구성을 다시 고를 수 있다');
  });
});

test('적는 중에 결제가 바뀌어도 장을 다시 그리고 적던 칸과 커서를 돌려준다. 보내는 사이 결제가 취소되면 접수증도 결제 전 값으로 그린다(12-19 검수 GA2 · GA3)',async()=>{
  await withFlow(async mount=>{
    let paid='';const answers={...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15',channels:['shorts'],finish:'custom',endCard:'logo'};
    const m=mount(answers,{step:'more',canRead:()=>false,paidNow:()=>paid,prepaidNow:()=>!!paid,paidLive:()=>!!paid,save(){paid='photo';return Promise.resolve();}});
    assert.match(m.form.innerHTML,/data-do="end"/);
    const at=[],box=node({tagName:'TEXTAREA',dataset:{bind:'screenText'},value:'두 번 톡',selectionStart:2,selectionEnd:2,focus(){at.push('focus');},setSelectionRange(from,to){at.push([from,to]);}});
    m.form.contains=()=>true;m.form.querySelector=q=>q==='[data-bind="screenText"]'?box:q==='[data-title]'?node():null;globalThis.document.activeElement=box;
    m.type('screenText','두 번 톡');await new Promise(done=>setTimeout(done,700));await settled();
    assert.equal(answers.package,'photo');assert.doesNotMatch(m.form.innerHTML,/data-do="end"/,'적는 중이어도 사진 결제면 끝 화면 칩이 사라진다');
    assert.deepEqual(at,['focus',[2,2]],'적던 칸에 초점과 커서를 돌려준다');assert.equal(answers.screenText,'두 번 톡');
    globalThis.document.activeElement=null;
  });
  await withFlow(async mount=>{
    let live=true;const made=[],make=globalThis.document.createElement;globalThis.document.createElement=(...args)=>{const item=make(...args),inner=item.querySelector;item.querySelector=q=>q==='.sx-rc-paper'?node():inner(q);made.push(item);return item;};
    const m=mount(ready({kind:'food'}),{step:'review',canRead:()=>false,paid:true,paidPackage:'s15',paidNow:()=>live?'s15':'',prepaidNow:()=>false,paidLive:()=>live,submit:async()=>{live=false;return {number:'P-1219-AAAA',at:'2026-12-19T01:00:00.000Z'};}});
    m.click('next');await settled();
    const receipt=made.find(item=>item.className==='sx-rc');assert.ok(receipt,'접수증을 그렸다');
    assert.match(receipt.innerHTML,/만원부터/,'보내는 사이 결제가 취소되면 길이 줄이 결제 전 시작가로 보인다');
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

// 3회차 구현 검수(pulse-page-read-impl-1218c) 반영.
test('읽기가 갈래 기본값을 추천했으면 손님이 갈래를 바꿀 때 행동도 새 갈래 기본값을 따르고, 손님이 누른 값은 다음 읽기가 덮지 않는다(3회차 CA1 · CA3)',async()=>{
  await withFlow(async mount=>{
    const answers=emptyAnswers(),m=mount(answers,{read:async()=>({read:read({rec:{kind:'beauty',action:'buy'}}),files:[],dropped:[]})});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(answers.kind,'beauty');assert.equal(answers.action,'');
    m.click('goto',{id:'what'});await settled();m.click('group',{id:'app'});m.click('goto',{id:'more'});await settled();
    assert.equal(answers.kind,'app');assert.deepEqual(litAction(m),['install'],'앱 광고에 사러 가기가 남지 않는다');assert.equal(answers.action,'');
  });
  await withFlow(async mount=>{
    const recs=[{kind:'food',action:'buy'},{kind:'food',action:'ask'}];let n=0;
    const answers={...emptyAnswers(),kind:'food',package:'s15',channels:['shorts']};
    const m=mount(answers,{step:'more',read:async input=>({read:read({at:`2026-12-18T00:00:0${n+1}.000Z`,url:input.url,rec:recs[n++]}),files:[],dropped:[]})});
    m.click('action',{id:'buy'});m.click('goto',{id:'page'});await settled();
    m.type('pageUrl','https://shop.example.com/p/a');m.click('next');await settled();assert.equal(answers.action,'buy');
    m.click('readagain');m.type('pageUrl','https://shop.example.com/p/b');m.click('next');await settled();
    assert.equal(n,2);assert.equal(answers.action,'buy','앞 읽기의 기본 추천과 같아도 손님이 누른 값이다');
  });
});

test('「다시 읽기」는 손님이 칸의 주소를 고쳤으면 고친 주소를 읽고, 칸을 비웠으면 못 읽은 주소를 다시 읽는다(3회차 CA2)',async()=>{
  await withFlow(async mount=>{
    const urls=[],answers=emptyAnswers();
    const m=mount(answers,{read:async input=>{urls.push(input.url);if(urls.length===1){const error=new Error('지금 몰려 있어요');error.status=429;throw error;}return {read:read({url:input.url}),files:[],dropped:[]};}});
    m.type('pageUrl','https://shop.example.com/p/a');m.click('next');await settled();assert.ok(m.form.innerHTML.includes('data-do="readretry"'));
    m.type('pageUrl','https://shop.example.com/p/b');m.click('readretry');await settled();
    assert.deepEqual(urls,['https://shop.example.com/p/a','https://shop.example.com/p/b']);assert.equal(answers.pageUrl,'https://shop.example.com/p/b');assert.equal(answers.name,'합성 우드 향수');
  });
  await withFlow(async mount=>{
    const urls=[],m=mount(emptyAnswers(),{read:async input=>{urls.push(input.url);const error=new Error('지금 몰려 있어요');error.status=429;throw error;}});
    m.type('pageUrl','https://shop.example.com/p/a');m.click('next');await settled();
    m.type('pageUrl','javascript:alert(1)');m.click('readretry');await settled();assert.equal(urls.length,1,'주소 꼴이 아니면 읽지 않는다');assert.match(m.error(),/주소를 확인해 주세요/);
    m.type('pageUrl','');m.click('readretry');await settled();assert.deepEqual(urls,['https://shop.example.com/p/a','https://shop.example.com/p/a']);
  });
});

test('저장 뒤 늦게 받은 읽기도 앞 읽기가 넣은 값을 새 읽기로 바꿔, 다음 읽기가 견줄 앞 읽기와 답을 채운 읽기가 같다(3회차 CA4)',async()=>{
  await withFlow(async mount=>{
    const A=read({url:'https://shop.example.com/p/a',name:'A 이름',feats:['A 사실'],lines:[{t:'A 한마디'}]});
    const B=read({at:'2026-12-18T00:00:05.000Z',url:'https://shop.example.com/p/b',name:'B 이름',feats:['B 사실'],lines:[{t:'B 한마디'}]});
    const C=read({at:'2026-12-18T00:00:09.000Z',url:'https://shop.example.com/p/c',name:'C 이름',feats:['C 사실'],lines:[{t:'C 한마디'}]});
    const answers=emptyAnswers();let live={read:A,files:[]};
    const m=mount(answers,{pageRead:A,readNow:()=>live,read:async()=>({read:C,files:[],dropped:[]})});
    assert.equal(answers.name,'A 이름');
    live={read:B,files:[]};m.type('audience','20대 직장인');await later();await settled();
    assert.equal(answers.name,'B 이름');assert.equal(answers.facts,'B 사실');assert.equal(answers.oneThing,'B 한마디');assert.equal(answers.pageUrl,B.url);
    m.click('readagain');m.type('pageUrl',C.url);m.click('next');await settled();
    assert.equal(answers.name,'C 이름');assert.equal(answers.facts,'C 사실');assert.equal(answers.oneThing,'C 한마디');
  });
});

test('첫 장에 다른 주소를 적는 중에 늦은 읽기를 받으면 칸을 다시 그리지 않아 적던 자리를 지킨다(3회차 CA5)',async()=>{
  await withFlow(async mount=>{
    const neo=shot('88888888-8888-4888-8888-888888888888'),A=read({url:'https://shop.example.com/p/a'}),answers=emptyAnswers();let live={read:A,files:[]};
    const m=mount(answers,{pageRead:A,readNow:()=>live});
    m.click('readagain');await settled();
    live={read:read({at:'2026-12-18T00:00:05.000Z',url:'https://shop.example.com/p/b'}),files:[neo]};
    m.type('pageUrl','https://shop.example.com/p/c');m.form.innerHTML='적는 중';await later();await settled();
    assert.equal(m.form.innerHTML,'적는 중','다시 그리지 않는다');
    assert.deepEqual(answers.slots.front.files.map(file=>file.id),[neo.id],'칸 사진은 서버에 맞춘다');assert.equal(answers.pageUrl,'https://shop.example.com/p/c');assert.equal(m.label(),'읽어서 채우기');
  });
});

test('자료 장에서 글을 적거나 사진을 막 올린 뒤 늦게 받은 읽기는 사진 칸 묶음만 제자리에서 맞춘다(12-19 설계 검토)',async()=>{
  const photo=shot('12121212-1212-4212-8212-121212121212'),late=()=>read({at:'2026-12-18T00:00:05.000Z',url:'https://shop.example.com/p/wood',name:'합성 우드 향수',rec:null});
  const open=mount=>{const answers=fresh({name:'합성 향수',kind:'living',package:'s15',channels:['shorts']});let live={read:null,files:[]};const m=mount(answers,{step:'files',canRead:()=>false,readNow:()=>live}),dom=slotsDom(m);m.form.contains=()=>true;return {answers,m,dom,arrive(){live={read:late(),files:[photo]};}};};
  const front=html=>html.slice(html.indexOf('data-slot="front"'),html.indexOf('</article>',html.indexOf('data-slot="front"')));
  // ① 이름 칸을 적는 중: 읽어 온 사진이 바로 보이고, 이름 칸과 초점은 그대로다. 주소가 생겨 「꼭」이 「있으면」으로, 「지금 없어요」가 빠진다.
  await withFlow(async mount=>{
    const {m,dom,arrive}=open(mount),box={tagName:'INPUT',type:'text',value:'합성 향수',dataset:{bind:'name'}};
    assert.doesNotMatch(front(m.form.innerHTML),/page-1\.png/);assert.match(front(m.form.innerHTML),/data-do="none"/);
    globalThis.document.activeElement=box;m.form.innerHTML='<!--적던 자리-->'+m.form.innerHTML;arrive();m.type('name','합성 향수');await later();await settled();
    assert.ok(m.form.innerHTML.startsWith('<!--적던 자리-->'),'장은 다시 그리지 않는다');
    assert.match(front(m.form.innerHTML),/page-1\.png/,'읽어 온 사진이 칸에 선다');assert.doesNotMatch(front(m.form.innerHTML),/data-do="none"/,'주소가 채워져 꼭 낼 칸이 아니다');
    assert.deepEqual(dom.focused,[],'적던 칸의 초점을 옮기지 않는다');
  });
  // ② 사진을 막 올려 초점이 파일 고르기 칸에 있을 때: 글을 적는 중으로 잡혀도 사진이 바로 보이고 초점은 같은 칸으로 돌아온다.
  await withFlow(async mount=>{
    const {m,dom,arrive}=open(mount),pick={tagName:'INPUT',type:'file',inSlots:true,dataset:{file:'side'},closest:q=>q==='[data-slot]'?{dataset:{slot:'side'}}:null};
    globalThis.document.activeElement=pick;m.form.innerHTML='<!--적던 자리-->'+m.form.innerHTML;arrive();m.type('audience','20대');await later();await settled();
    assert.ok(m.form.innerHTML.startsWith('<!--적던 자리-->'));assert.match(front(m.form.innerHTML),/page-1\.png/);assert.deepEqual(dom.focused,['[data-file="side"]']);
  });
  // ③ 묶음 안의 한 줄 적기를 적는 중: 조합 중인 글자를 지키려 묶음을 그대로 둔다(장을 옮기면 맞는다).
  await withFlow(async mount=>{
    const {answers,m,dom,arrive}=open(mount),note={tagName:'INPUT',type:'text',value:'아침에',inSlots:true,dataset:{bind:'useNote'},closest:()=>({dataset:{slot:'use'}})};
    globalThis.document.activeElement=note;arrive();m.type('useNote','아침에');await later();await settled();
    assert.doesNotMatch(front(m.form.innerHTML),/page-1\.png/);assert.deepEqual(answers.slots.front.files.map(file=>file.id),[photo.id],'답은 이미 맞다');assert.deepEqual(dom.focused,[]);
  });
});

test('화면이 넘긴 주소와 서버가 적은 주소의 꼴이 달라도 「다른 주소로 다시 읽기」 뒤 그대로 넘어가면 읽어 온 것으로 돌아온다(3회차 CA7)',async()=>{
  await withFlow(async mount=>{
    const answers=emptyAnswers(),m=mount(answers,{read:async()=>({read:read({url:'https://shop.example.com/p/wood/'}),files:[],dropped:[]})});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();assert.equal(answers.pageUrl,'https://shop.example.com/p/wood/','서버가 적은 주소로 맞춘다(카본 A4)');
    m.click('readagain');assert.equal(m.label(),'다음','손대지 않은 주소는 같은 쪽을 또 읽지 않는다');m.click('next');await settled();assert.equal(m.step(),'what');
    m.click('back');await settled();assert.ok(m.form.innerHTML.includes('data-do="readagain"'),'주소 칸 대신 읽어 온 것이 선다');
  });
});

test('다른 장에 있을 때 늦게 받은 읽기는 그 장을 다시 그려 화면과 답이 같고, 글을 적는 중이면 다시 그리지 않는다(3회차 카본 A1)',async()=>{
  await withFlow(async mount=>{
    const neo=shot('99999999-9999-4999-8999-999999999999'),answers=emptyAnswers();let live={read:null,files:[]};
    const m=mount(answers,{readNow:()=>live,read:async()=>{throw new Error('연결하지 못했어요');},readState:async()=>null});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();m.click('next');await settled();assert.equal(m.step(),'what');
    live={read:read({at:'2026-12-18T00:00:05.000Z',rec:{kind:'food',action:'buy'}}),files:[neo]};
    // 글 칸에 초점이 없을 때(칩을 고른 뒤처럼): 저장 응답에 바로 다시 그린다.
    globalThis.document.activeElement=null;m.form.innerHTML='옛 화면';m.type('audience','20대 직장인');await later();await settled();
    assert.notEqual(m.form.innerHTML,'옛 화면','다른 장도 다시 그린다');assert.equal(answers.kind,'food');assert.equal(answers.name,'합성 우드 향수');
    assert.deepEqual(answers.slots.front.files.map(file=>file.id),[neo.id]);
  });
  await withFlow(async mount=>{
    const answers=emptyAnswers();let live={read:null,files:[]};
    const m=mount(answers,{readNow:()=>live,read:async()=>{throw new Error('연결하지 못했어요');},readState:async()=>null});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();m.click('next');await settled();
    live={read:read({at:'2026-12-18T00:00:05.000Z'}),files:[]};
    // 글을 적는 중이면 장을 갈아 끼우지 않는다. 휴대폰 한글 자판은 조합 신호를 내지 않고, 응답 뒤 초점 옮기기는 자판을 내린다(7회차 CA1 · CA4).
    const writing=node({tagName:'INPUT',type:'text',dataset:{bind:'audience'},value:'20대'}),nameBox=node({tagName:'INPUT',type:'text',dataset:{bind:'name'},value:''});
    let focused=0;writing.focus=()=>{focused++;};nameBox.focus=()=>{focused++;};
    m.form.contains=()=>true;m.form.querySelector=q=>q==='[data-bind="audience"]'?writing:q==='[data-bind="name"]'?nameBox:q==='[data-title]'?node():null;
    m.form.querySelectorAll=q=>q==='[data-bind]'?[writing,nameBox]:[];globalThis.document.activeElement=writing;
    m.form.innerHTML='적는 중';m.type('audience','20대');await later();await settled();
    assert.equal(m.form.innerHTML,'적는 중','적는 중에는 갈아 끼우지 않는다');assert.equal(focused,0,'초점을 옮기지 않는다');
    assert.equal(answers.name,'합성 우드 향수','답은 맞춘다');assert.equal(nameBox.value,'합성 우드 향수','같은 장의 다른 칸은 답으로 맞춘다');assert.equal(writing.value,'20대');
  });
  await withFlow(async mount=>{
    const answers=emptyAnswers();let live={read:null,files:[]};
    const m=mount(answers,{readNow:()=>live,read:async()=>{throw new Error('연결하지 못했어요');},readState:async()=>null});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();m.click('next');await settled();
    live={read:read({at:'2026-12-18T00:00:05.000Z'}),files:[]};
    // 글을 적는 중에는 장을 갈아 끼우지 않고 다른 칸과 칩만 그 자리에서 답에 맞춘다(4회차 CA1 · 카본 A1, 5회차 CA1 · CA2).
    // 적는 칸(빈 이름 칸)은 화면에 보이는 값을 답으로 둔다. 손님이 보지 못한 읽은 이름이 저장되지 않는다(6회차 CA1).
    const nameBox=node({tagName:'INPUT',type:'text',dataset:{bind:'name'},value:''}),other=node({tagName:'INPUT',type:'text',dataset:{bind:'audience'},value:''});
    const kinds=['beauty','food'].map(id=>node({dataset:{do:'kind',id}})),acts=['buy','ask'].map(id=>node({dataset:{do:'action',id}}));
    const lines=read().lines.map(line=>line.t),cores=lines.map(text=>node({dataset:{do:'coreline'},textContent:text}));
    m.form.contains=()=>true;m.form.querySelectorAll=q=>q==='[data-bind]'?[nameBox,other]:q==='[data-do="kind"]'?kinds:q==='[data-do="action"]'?acts:q==='[data-do="coreline"]'?cores:[];globalThis.document.activeElement=nameBox;
    kinds[1].classList.add('is-on');acts[1].classList.add('is-on');
    const copied=[];m.named['[data-copy]']=node({append:line=>copied.push(line.textContent)});
    m.form.innerHTML='적는 중';m.type('audience','20대');await later();await settled();
    assert.equal(m.form.innerHTML,'적는 중','적는 중에는 갈아 끼우지 않는다');assert.equal(answers.name,'','적는 칸은 보이는 값');assert.equal(nameBox.value,'');
    assert.equal(other.value,'20대','같은 장의 다른 칸은 답으로 맞춘다');
    assert.deepEqual(kinds.map(item=>item.getAttribute('aria-pressed')),['true','false']);assert.deepEqual(acts.map(item=>item.getAttribute('aria-pressed')),['true','false'],'행동 칩은 보이는 기본값');
    assert.deepEqual(cores.map(item=>item.getAttribute('aria-pressed')),lines.map(line=>line===answers.oneThing?'true':'false'));
    // 미리 보기 글도 새 한마디로 맞춘다(7회차 카본 A3).
    assert.ok(answers.oneThing);assert.deepEqual(copied,[answers.oneThing]);
    // 켜짐 차림(is-on)도 같이 옮긴다. 앞서 켜 둔 음식 칩은 꺼진다(6회차 카본 A2).
    assert.deepEqual([...kinds,...acts,...cores].map(item=>item.classList.contains('is-on')),[...kinds,...acts,...cores].map(item=>item.getAttribute('aria-pressed')==='true'));
    // 장을 옮기면 그 장은 맞는 답으로 그려진다.
    globalThis.document.activeElement=null;m.click('back');await settled();assert.notEqual(m.form.innerHTML,'적는 중');
  });
});

test('끊긴 읽기 뒤 서버를 다시 읽는 동안 멈추면 그 요청도 끊고 바로 돌아온다(3회차 카본 A3)',async()=>{
  await withFlow(async mount=>{
    const seen=[],answers=emptyAnswers();
    const m=mount(answers,{read:async()=>{throw new Error('연결하지 못했어요');},readState:({signal}={})=>{seen.push(signal);return new Promise((_,reject)=>signal?.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'}))));}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(seen.length,1);assert.equal(seen[0]?.aborted,false);
    m.click('readstop');await settled();
    assert.equal(seen[0].aborted,true,'다시 맞추는 요청도 끊는다');assert.equal(m.label(),'다음');assert.equal(answers.pageUrl,'https://shop.example.com/p/wood');
  });
});

// 4회차 구현 검수(pulse-page-read-impl-1218d) CA2: 다시 맞추는 요청이 8초 한도와 닫기에도 끊기는지 잰다.
test('끊긴 읽기 뒤 서버를 다시 읽는 요청은 8초 한도가 지나거나 의뢰서를 닫아도 끊긴다(4회차 CA2)',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  await withFlow(async mount=>{
    const seen=[],answers=emptyAnswers();
    const m=mount(answers,{read:async()=>{throw new Error('연결하지 못했어요');},readState:({signal}={})=>{seen.push(signal);return new Promise((_,reject)=>signal?.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'}))));}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(seen.length,1);assert.equal(seen[0].aborted,false);
    t.mock.timers.tick(7999);await settled();assert.equal(seen[0].aborted,false,'한도 전에는 기다린다');
    t.mock.timers.tick(1);await settled();
    assert.equal(seen[0].aborted,true,'한도가 지나면 그 요청도 끊는다');assert.equal(m.label(),'다음');assert.ok(m.form.innerHTML.includes('data-read-fail'));
  });
  await withFlow(async mount=>{
    const seen=[];
    const m=mount(emptyAnswers(),{read:async()=>{throw new Error('연결하지 못했어요');},readState:({signal}={})=>{seen.push(signal);return new Promise(()=>{});}});
    m.type('pageUrl','https://shop.example.com/p/wood');m.click('next');await settled();
    assert.equal(seen.length,1);m.flow.unmount();assert.equal(seen[0].aborted,true,'닫으면 그 요청도 끊는다');
  });
});

// 6회차 CA2: 적는 중에 칩을 맞추는 선택자와 켜짐 표시가 실제로 그리는 칩 마크업과 같다.
test('제자리 맞추기가 고르는 칩 선택자와 켜짐 표시는 그리는 칩과 같다(6회차 CA2)',async()=>{
  const {readFile}=await import('node:fs/promises');
  const src=await readFile(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
  assert.match(src,/const chip=\(label,on,attr\)=>`<button type="button" class="sx-chip \$\{on\?'is-on':''\}" aria-pressed="\$\{on\?'true':'false'\}" \$\{attr\}>/);
  for(const call of ['chip(t(KINDS.find(item=>item.id===id).label),a.kind===id,`data-do="kind" data-id="${id}"`','chip(t(item.label),(ctx.action??a.action)===item.id,`data-do="action" data-id="${item.id}"`','chip(line,a.oneThing===line,`data-do="coreline" data-id="${i}"`'])assert.ok(src.includes(call),call);
  for(const sel of [`mark('[data-do="kind"]',item=>item.dataset.id===a.kind)`,`mark('[data-do="action"]',item=>item.dataset.id===shownAction())`,`mark('[data-do="coreline"]',item=>item.textContent===a.oneThing)`])assert.ok(src.includes(sel),sel);
});
