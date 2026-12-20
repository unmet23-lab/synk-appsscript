// 의뢰서 자료 단계(2026-12-05): 스마트스토어 · 홈페이지 · 인스타그램 주소를 적으면 거기서 볼 수 있는 사진 칸은 「꼭」에서 「있으면」으로 바로 바뀐다.
// 로고 · 앱 화면처럼 원본 파일을 그대로 얹는 칸은 주소가 있어도 「꼭」이다. 주소를 지우면 원래대로(이전에 누른 「지금 없어요」도 함께) 돌아온다.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {stepView,mountRequestFlow}=await import('./public/pulse-app/request-flow.mjs');
const {hasPage,needOf,slotsFor,STEPS,emptyAnswers,briefRows}=await import('./public/pulse-app/request-data.mjs');
const {default:en}=await import('./public/pulse-app/i18n/en.mjs');

const URL_OK='https://smartstore.naver.com/a';
const slotOf=(kind,id)=>slotsFor(kind).find(slot=>slot.id===id);
const filesStep=STEPS.find(step=>step.id==='files');
const render=answers=>stepView('files',answers,filesStep,0,STEPS.length,{});
// 한 칸의 HTML(<article data-slot="id"> … </article>)만 잘라 본다.
const slotHtml=(html,id)=>{const at=html.indexOf(`data-slot="${id}"`);assert.ok(at>0,id);return html.slice(html.lastIndexOf('<article',at),html.indexOf('</article>',at)+10);};
const needWord=html=>/<h3>[^<]*<span class="sx-gap"> <\/span><span class="sx-small">([^<]+)<\/span><\/h3>/.exec(html)?.[1];

test('hasPage: 열 수 있는 주소만 「주소 있음」이다',()=>{
  for(const value of [URL_OK,'instagram.com/brand','https://example.com/shop?item=1'])assert.equal(hasPage({pageUrl:value}),true,value);
  for(const value of ['','   ','예시.제품 검색하면 나와요','없어요','javascript:alert(1)',undefined])assert.equal(hasPage({pageUrl:value}),false,String(value));
  assert.equal(hasPage(undefined),false);assert.equal(hasPage(null),false);
});

test('hasPage: 한글 도메인은 열 수 있고, 빈 이름 · IP · 한 글자 끝 · 계정 붙은 주소는 막는다(GA1)',()=>{
  for(const value of ['한글.kr/상품','예시.한국/소개','https://한글.kr/상품','smartstore.naver.com/abc','example.com:8080/a'])assert.equal(hasPage({pageUrl:value}),true,value);
  for(const value of ['https://www.','www.','https://a.','//example.com/a','https://127.0.0.1','https://example.c','user@example.com','ftp://a.com/x'])assert.equal(hasPage({pageUrl:value}),false,value);
});

test('hasPage: 호스트 이름 규칙과 주소 경계를 지킨다(r2 GA1~GA4)',()=>{
  for(const value of ['https://shop.example.com./product','한글.kr./상품','한글.kr/상품','예시.한국/소개','smartstore.naver.com/abc','example.com:8080/a'])assert.equal(hasPage({pageUrl:value}),true,value);
  for(const value of ['/product.html','@dalbit.shop','https://@dalbit.shop','https:///product.html','shop,.com/item','shop_name.com/item','https://www.','www.','https://a.','https://shop.example.com../product','//example.com/a','example.com:/a','https://127.0.0.1','user@example.com','javascript:alert(1)','없어요','https://a\\b.com/x'])assert.equal(hasPage({pageUrl:value}),false,value);
});

test('needOf: 주소가 있으면 사진 칸만 선택이 되고 로고 · 앱 화면은 여전히 꼭이다',()=>{
  const none={pageUrl:''},page={pageUrl:URL_OK};
  for(const [kind,id] of [['food','front'],['food','side'],['fashion','detail'],['place','space']]){
    const slot=slotOf(kind,id);assert.equal(slot.kind,'photo',id);
    assert.equal(needOf(none,slot),true,`${kind}/${id} 주소 없음`);
    assert.equal(needOf(page,slot),false,`${kind}/${id} 주소 있음`);
  }
  // 대표 메뉴 사진은 처음부터 「있으면」 칸이라 주소와 상관없이 꼭이 아니다.
  const menu=slotOf('place','menu');assert.equal(menu.kind,'photo');assert.equal(needOf(none,menu),false);assert.equal(needOf(page,menu),false);
  for(const kind of ['food','fashion','place','app','brand'])assert.equal(needOf(page,slotOf(kind,'logo')),true,`${kind}/logo`);
  assert.equal(needOf(page,slotOf('app','screens')),true,'앱 화면');
  assert.equal(needOf(page,slotOf('food','use')),false,'원래 선택인 칸은 그대로 선택');
  assert.equal(needOf(page,undefined),false);
});

test('요약표: 주소가 있으면 「아직 없음」에 사진 칸이 빠지고 원본이 필요한 칸만 남는다',()=>{
  const row=answers=>briefRows({...emptyAnswers(),...answers}).find(item=>item.key==='받은 자료');
  assert.match(row({kind:'food',pageUrl:URL_OK}).value,/아직 없음: 로고 파일$/);
  assert.match(row({kind:'food'}).value,/아직 없음: 제품 정면 사진, 옆면 · 뒷면 사진, 로고 파일$/);
  assert.match(row({kind:'food',pageUrl:'없어요'}).value,/아직 없음: 제품 정면 사진/,'열 수 없는 글은 주소로 치지 않는다');
});

test('요약표: 열 수 없는 글은 받은 자료에 「제품 페이지」로 적지 않는다(GA2)',()=>{
  const value=briefRows({...emptyAnswers(),kind:'food',pageUrl:'없어요'}).find(item=>item.key==='받은 자료').value;
  assert.ok(!value.includes('제품 페이지'),value);
  assert.match(value,/아직 없음: 제품 정면 사진/);
  const ok=briefRows({...emptyAnswers(),kind:'food',pageUrl:URL_OK}).find(item=>item.key==='받은 자료').value;
  assert.ok(ok.includes('제품 페이지'),ok);
});

test('자료 단계 화면: 주소 칸이 사진 칸보다 먼저 하나만 있고, 이유가 함께 보인다',()=>{
  const html=render({...emptyAnswers(),kind:'food'});
  assert.equal((html.match(/data-bind="pageUrl"/g)||[]).length,1);
  const url=html.indexOf('data-bind="pageUrl"'),slots=html.indexOf('<div class="sx-slots">');
  assert.ok(url>0&&slots>0&&url<slots,'주소 칸이 .sx-slots 위');
  assert.ok(html.includes('<span class="sx-small">스마트스토어나 홈페이지, 인스타그램 주소</span>'));
  assert.ok(html.includes('<small class="sx-small">여기서 볼 수 있는 사진과 설명은 다시 보내지 않으셔도 돼요.</small>'));
  assert.ok(!html.includes('제품 · 서비스 페이지 주소'));
});

test('자료 단계 화면: 주소에 따라 사진 칸의 꼭 · 있으면과 「지금 없어요」가 바뀐다',()=>{
  const blank=render({...emptyAnswers(),kind:'food',slots:{front:{files:[],none:true}}});
  const front=slotHtml(blank,'front');
  assert.equal(needWord(front),'꼭');assert.ok(front.includes('data-do="none"'));assert.ok(front.includes('나중에 보내 주세요'));
  const paged=render({...emptyAnswers(),kind:'food',pageUrl:URL_OK,slots:{front:{files:[],none:true}}});
  const front2=slotHtml(paged,'front');
  assert.equal(needWord(front2),'있으면');assert.ok(!front2.includes('data-do="none"'));assert.ok(!front2.includes('나중에 보내 주세요'));assert.ok(!front2.includes('is-none'));
  assert.equal(needWord(slotHtml(paged,'side')),'있으면');
  assert.equal(needWord(slotHtml(paged,'logo')),'꼭');assert.ok(slotHtml(paged,'logo').includes('data-do="none"'));
});

// mountRequestFlow를 실제로 돌리는 최소 DOM 대역(외부 패키지 없음). 칸 다시 그리기는 data-slot별 HTML로 기록한다.
function makeNode(extra={}){
  const listeners=new Map(),classes=new Set();
  const node={
    dataset:{},style:{setProperty(){},removeProperty(){}},hidden:false,innerHTML:'',textContent:'',value:'',children:[],scrollTop:0,
    classList:{add:(...c)=>c.forEach(x=>classes.add(x)),remove:(...c)=>c.forEach(x=>classes.delete(x)),toggle:(c,on)=>on===undefined?(classes.has(c)?classes.delete(c):classes.add(c)):on?classes.add(c):classes.delete(c),contains:c=>classes.has(c)},
    setAttribute(){},getAttribute(){return null;},removeAttribute(){},hasAttribute(){return false;},toggleAttribute(){},
    addEventListener(type,fn){(listeners.get(type)||listeners.set(type,[]).get(type)).push(fn);},
    removeEventListener(){},
    dispatchEvent(e){for(const fn of [...(listeners.get(e.type)||[])])fn(e);return true;},
    querySelector(){return null;},querySelectorAll(){return [];},closest(){return null;},matches(){return false;},contains(){return false;},focus(){},insertAdjacentHTML(){},append(){},prepend(){},remove(){},replaceChildren(){},animate(){},getAnimations(){return [];},
    ...extra,
  };
  return node;
}

test('mountRequestFlow 실제 실행: 주소를 적고 지우면 사진 칸과 아래 단추가 제자리에서 바뀐다',()=>{
  const prev={document:globalThis.document,add:globalThis.addEventListener,rem:globalThis.removeEventListener,match:globalThis.matchMedia,hist:globalThis.history};
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};
  globalThis.matchMedia=()=>({matches:false});
  globalThis.history={state:{},pushState(){},replaceState(){}};
  const drawn={};
  const createElement=()=>{let html='';const parts={},box=makeNode({querySelector:sel=>parts[sel]||(parts[sel]=makeNode())});Object.defineProperty(box,'innerHTML',{get:()=>html,set:v=>{html=v;box.firstElementChild=makeNode({html:v});}});return box;};
  globalThis.document={documentElement:makeNode(),readyState:'complete',querySelector:()=>null,createElement,activeElement:null};
  let flow;
  try{
    const pageUrlInput=makeNode({dataset:{bind:'pageUrl'},type:'url'});
    const form=makeNode({querySelector:s=>{
      if(s==='[data-title]')return makeNode({getAttribute:()=>'자료'});
      if(s==='[data-bind="pageUrl"]')return form.innerHTML.includes('data-bind="pageUrl"')?pageUrlInput:null;
      const id=/^\[data-slot="([^"]+)"\]$/.exec(s)?.[1];
      if(id&&form.innerHTML.includes(`data-slot="${id}"`))return makeNode({replaceWith:next=>{drawn[id]=next.html;}});
      return null;
    },contains:node=>node===pageUrlInput});
    let formHtml='',formDraws=0;
    Object.defineProperty(form,'innerHTML',{get:()=>formHtml,set:v=>{formHtml=v;formDraws++;}});
    const nextLabel=makeNode();
    const map={'[data-ask]':form,'[data-next-label]':nextLabel};
    const host=makeNode({querySelector:s=>map[s]||(map[s]=makeNode())});
    const root=makeNode({querySelector:s=>s==='.sx-q'?host:null});
    const answers={...emptyAnswers(),kind:'food',slots:{front:{files:[],none:true},logo:{files:[],none:true}}};
    flow=mountRequestFlow(root,{backend:{answers,step:'files',save(){return Promise.resolve();}}});
    assert.ok(form.innerHTML.includes('data-bind="pageUrl"'),'자료 단계가 그려졌다');
    assert.equal(nextLabel.textContent,'나중에 보낼게요','옆면 사진이 아직 꼭이다');
    const type=value=>{host.dispatchEvent({type:'input',target:{dataset:{bind:'pageUrl'},value}});};

    type('smartstore');// 아직 열 수 있는 주소가 아니면 다시 그리지 않는다
    assert.deepEqual(Object.keys(drawn),[]);
    type(URL_OK);
    assert.equal(answers.pageUrl,URL_OK);
    assert.deepEqual(Object.keys(drawn).sort(),['front','side'],'사진 칸만 다시 그린다(로고는 그대로)');
    assert.equal(needWord(drawn.front),'있으면');assert.ok(!drawn.front.includes('data-do="none"'));assert.ok(!drawn.front.includes('나중에 보내 주세요'));
    assert.equal(needWord(drawn.side),'있으면');
    assert.equal(nextLabel.textContent,'다음','남은 꼭 칸(로고)은 「지금 없어요」라 다음으로');

    for(const key of Object.keys(drawn))delete drawn[key];
    type(`${URL_OK}/b`);// 주소가 있는 채로 고치면 다시 그리지 않는다
    assert.deepEqual(Object.keys(drawn),[]);

    type('');
    assert.deepEqual(Object.keys(drawn).sort(),['front','side']);
    assert.equal(needWord(drawn.front),'꼭');
    assert.ok(drawn.front.includes('aria-pressed="true"'),'전에 누른 「지금 없어요」가 돌아온다');
    assert.ok(drawn.front.includes('나중에 보내 주세요'));
    assert.equal(needWord(drawn.side),'꼭');
    assert.equal(nextLabel.textContent,'나중에 보낼게요');

    // GA3: 손님이 입력 칸에 초점을 둔 채 주소를 적으면 폼 전체를 다시 그리지 않고, 입력 칸 객체와 초점이 그대로다.
    for(const key of Object.keys(drawn))delete drawn[key];
    const drawsBefore=formDraws,htmlBefore=form.innerHTML;
    assert.ok(drawsBefore>=1,'자료 단계를 그릴 때 form을 한 번은 그렸다');
    assert.equal(form.querySelector('[data-bind="pageUrl"]'),pageUrlInput,'실제 입력 칸이 form 안에 있다');
    globalThis.document.activeElement=pageUrlInput;
    pageUrlInput.value='https://smartstore.naver.com/dalbit';
    host.dispatchEvent({type:'input',target:pageUrlInput});
    assert.equal(answers.pageUrl,'https://smartstore.naver.com/dalbit');
    assert.equal(formDraws,drawsBefore,'form 전체를 다시 그리지 않는다');
    assert.equal(form.innerHTML,htmlBefore);
    assert.equal(form.querySelector('[data-bind="pageUrl"]'),pageUrlInput,'입력 칸 객체가 바뀌지 않는다');
    assert.equal(globalThis.document.activeElement,pageUrlInput,'초점이 입력 칸에 남는다');
    assert.deepEqual(Object.keys(drawn).sort(),['front','side'],'사진 칸만 제자리에서 바뀐다');
    assert.equal(needWord(drawn.front),'있으면');
  }finally{
    flow?.unmount();
    globalThis.document=prev.document;globalThis.addEventListener=prev.add;globalThis.removeEventListener=prev.rem;globalThis.matchMedia=prev.match;globalThis.history=prev.hist;
  }
});

test('영어 사전에 새 문구 두 줄이 있다',()=>{
  assert.equal(en['스마트스토어나 홈페이지, 인스타그램 주소'],'Store page, website or Instagram link');
  assert.equal(en['여기서 볼 수 있는 사진과 설명은 다시 보내지 않으셔도 돼요.'],'No need to resend photos or details we can see on that page.');
  assert.equal(en['제품 · 서비스 페이지 주소'],undefined);
});
