// 권리와 안전 안내(2026-12-04): 첫 고객이 맡기기 전에 가장 많이 걱정하는 다섯 가지(상업적 이용 · 모델 초상권과 중복 · 표시와 심의 · 연락과 수정 · 환불 · 잘 맞는 브랜드)를
// 첫 화면 1쪽 다이얼로그와 의뢰서 확인 단계의 접이식 안내로 보여 주고, 의뢰서 2단계에는 사진으로 먼저 시작하는 한 줄을 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {entryView,mountEntry}=await import('./public/pulse-app/film-home.mjs');
const {stepView,mountRequestFlow}=await import('./public/pulse-app/request-flow.mjs');
const {TRUST_GUIDE,trustGuideFor,STEPS,emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const {loadLocale,setLocale}=await import('./public/pulse-app/i18n.mjs');
const {default:en}=await import('./public/pulse-app/i18n/en.mjs');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const doorOf=html=>{const at=html.indexOf('<section class="sx-p is-door"');return html.slice(at,html.indexOf('</section>',at));};
const dialogOf=html=>{const at=html.indexOf('<dialog class="sx-trust-dialog"');assert.ok(at>0,'다이얼로그');return html.slice(at,html.indexOf('</dialog>',at)+9);};
const stepOf=id=>STEPS.find(step=>step.id===id)||{id,part:''};
const render=(id,answers,ctx={})=>stepView(id,answers,stepOf(id),0,STEPS.length,ctx);
const BANNED=/Claude|Fable|Seedance|Higgsfield|Gemini|GPT|Kling|Sora|Veo|Omni|Suno|아르곤|Argon|페이블|시댄스|힉스필드|실제 촬영|실사 촬영|실사|납기|부가세|세금계산서|같은 얼굴|결제 전|무제한|최고|최초|유일|1위|모루|MORU|드립백|유리결|YURIGYEOL|서리꽃 앰플|霜花|솔서리|CLIENT ROOM|함께 완성해요|연기를 가르칩니다/;
const textOf=html=>html.replace(/<[^>]+>/g,' ');

// mountEntry · mountRequestFlow의 실제 리스너 연결을 시험하는 최소 DOM 대역(외부 패키지 없음).
function makeNode(extra={}){
  const listeners=new Map(),attrs=new Map(),classes=new Set();
  const node={
    dataset:{},style:{setProperty(){},removeProperty(){}},hidden:false,open:false,innerHTML:'',textContent:'',value:'',offsetHeight:0,clientHeight:0,scrollTop:0,children:[],
    classList:{add:(...a)=>a.forEach(c=>classes.add(c)),remove:(...a)=>a.forEach(c=>classes.delete(c)),toggle:(c,on)=>on===undefined?(classes.has(c)?classes.delete(c):classes.add(c)):on?classes.add(c):classes.delete(c),contains:c=>classes.has(c)},
    setAttribute(k,v){attrs.set(k,String(v));if(k==='open')node.open=true;},
    getAttribute(k){return attrs.has(k)?attrs.get(k):null;},
    removeAttribute(k){attrs.delete(k);if(k==='open')node.open=false;},
    hasAttribute(k){return attrs.has(k);},
    addEventListener(type,fn){(listeners.get(type)||listeners.set(type,[]).get(type)).push(fn);},
    removeEventListener(type,fn){const list=listeners.get(type);if(!list)return;const at=list.indexOf(fn);if(at>=0)list.splice(at,1);},
    dispatchEvent(event){const e=event&&typeof event==='object'?event:{type:String(event)};if(!('target' in e))e.target=node;for(const fn of [...(listeners.get(e.type)||[])])fn(e);return true;},
    querySelector(){return null;},querySelectorAll(){return [];},closest(){return null;},matches(){return false;},focus(){node.focused=(node.focused||0)+1;},scrollIntoView(arg){node.scrolled=arg;},
    ...extra,
  };
  return node;
}

// 부호가 든 낱말을 묶는 조각과 이음 점 앞의 붙임 빈칸(api.mjs prose)은 빼고 글만 본다.
const whole=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replaceAll('\u00a0· ',' · ');
test('안내는 다섯 가지이고 질문과 답에 금지어가 없다',()=>{
  assert.deepEqual(TRUST_GUIDE.map(item=>item.id),['commercial','model-rights','compliance','process-refund','fit']);
  assert.ok(Object.isFrozen(TRUST_GUIDE));
  for(const item of TRUST_GUIDE){assert.ok(item.q&&item.a,item.id);assert.doesNotMatch(`${item.q} ${item.a}`,BANNED,item.id);}
  const refund=TRUST_GUIDE.find(item=>item.id==='process-refund').a;
  assert.ok(refund.includes('첫 장을 승인하기 전에 그만두시면 결제하셨더라도 전액 돌려드려요'));
});

test('첫 화면: 1쪽에 안내 단추 하나, 화면 끝에 다섯 가지를 담은 네이티브 다이얼로그(real 스위치 반영)',()=>{
  const html=entryView({}),door=doorOf(html),dialog=dialogOf(html);
  assert.equal((door.match(/data-trust-open/g)||[]).length,1);
  assert.ok(door.includes('</ul>\n        <button type="button" class="sx-door-link sx-small sx-trust-open" data-trust-open aria-haspopup="dialog">권리와 안전 안내 보기</button>'),'체크 목록 바로 아래');
  assert.ok(dialog.startsWith('<dialog class="sx-trust-dialog" data-trust-dialog aria-labelledby="trust-dialog-title"><div class="sx-trust-sheet">'));
  assert.ok(dialog.includes('<h2 class="sx-trust-title" id="trust-dialog-title">권리와 안전 안내</h2><button type="button" class="sx-small sx-trust-close" data-trust-close>닫기</button>'));
  assert.ok(html.indexOf('<dialog class="sx-trust-dialog"')>html.indexOf('<nav class="sx-nums"'),'.sx-home 끝');
  assert.equal((dialog.match(/<div class="sx-trust-item" data-trust-id="/g)||[]).length,5);
  for(const item of TRUST_GUIDE){assert.ok(whole(dialog).includes(`data-trust-id="${item.id}"><dt>${item.q}</dt><dd>${item.a}</dd>`),item.id);}
  const realHtml=entryView({real:true}),realDialog=dialogOf(realHtml);
  assert.ok(realDialog.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'));
  assert.ok(!realDialog.includes('실존 인물을 닮게 만드는 요청은 받지 않아요'));
  assert.ok(realHtml.includes('data-entry-foot>앱을 설치하지 않아도 휴대폰과 컴퓨터에서 열려요. 영상 속 사람과 목소리는 모두 AI로 만들어요. 실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요.</p>'));
  assert.doesNotMatch(realHtml,/실존 인물을 닮게 만드는 요청은 받지 않아요/);
  assert.doesNotMatch(html,/만원/);
  assert.doesNotMatch(textOf(door)+textOf(dialog),BANNED);
  assert.doesNotMatch(door+dialog,/\sstyle=/);
});

test('mountEntry 실제 실행: 열기 · 닫기 · 바깥 누름 · 초점 복귀 · setTrustReal · unmount 정리가 동작한다',()=>{
  const prevDoc=globalThis.document,prevAdd=globalThis.addEventListener,prevRem=globalThis.removeEventListener,prevMatch=globalThis.matchMedia,prevCaf=globalThis.cancelAnimationFrame,prevRaf=globalThis.requestAnimationFrame;
  const winListeners=new Map();
  globalThis.addEventListener=(type,fn)=>(winListeners.get(type)||winListeners.set(type,[]).get(type)).push(fn);
  globalThis.removeEventListener=(type,fn)=>{const l=winListeners.get(type);if(l){const i=l.indexOf(fn);if(i>=0)l.splice(i,1);}};
  globalThis.matchMedia=()=>({matches:false});
  globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
  const docEl=makeNode();
  globalThis.document={documentElement:docEl,readyState:'complete',querySelector:()=>null,createElement:()=>makeNode(),activeElement:null};
  try{
    const trustClose=makeNode({closest:s=>s==='[data-trust-close]'?trustClose:null});
    const trustList=makeNode();
    let modals=0,closes=0;
    const trustDialog=makeNode({
      showModal(){modals++;this.open=true;this.setAttribute('open','');},
      close(){closes++;this.open=false;this.removeAttribute('open');this.dispatchEvent({type:'close',target:this});},
      querySelector(s){if(s==='[data-trust-close]')return trustClose;if(s==='[data-trust-list]')return trustList;return null;},
    });
    const trustOpen=makeNode(),entryFoot=makeNode();
    const reelVideo=makeNode({muted:false,playsInline:false,pause(){},load(){},play(){return Promise.resolve();}});
    const modelBtns=[];
    const addModel=el=>{el.remove=()=>{const i=modelBtns.indexOf(el);if(i>=0)modelBtns.splice(i,1);};modelBtns.push(el);};
    const topOpen=makeNode({after:addModel}),linkForm=makeNode({after:addModel}),linkButton=makeNode(),veil=makeNode(),bar=makeNode(),reel=makeNode(),sec0=makeNode();
    const bySel={'[data-reel]':reelVideo,'[data-trust-dialog]':trustDialog,'[data-trust-open]':trustOpen,'[data-entry-foot]':entryFoot,'[data-veil]':veil,'.sx-nums-bar':bar,'.sx-reel':reel,'form[data-form="invite"]':linkForm,'[data-door-link]':linkButton,'.sx-top-nav [data-entry="open"]':topOpen};
    const host=makeNode({
      querySelector:s=>s==='[data-entry="models"]'?(modelBtns[0]||null):(bySel[s]||null),
      querySelectorAll:s=>s==='.sx-p'?[sec0]:s==='[data-entry="models"]'?[...modelBtns]:[],
    });
    const root=makeNode({querySelector:s=>s==='.sx-home'?host:null});
    let trustRefreshes=0;
    const handle=mountEntry(root,{animate:false,onTrustOpen:()=>{trustRefreshes++;}});
    // 1) 열기 단추 클릭 -> showModal 호출 + onTrustOpen 갱신 + 닫기 단추로 초점 이동
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(modals,1);assert.equal(trustRefreshes,1);assert.equal(trustDialog.open,true);assert.equal(trustClose.focused,1);
    // 2) 닫기 단추 클릭 -> close 호출 + close 이벤트로 연 단추에 초점 복귀
    trustDialog.dispatchEvent({type:'click',target:trustClose});
    assert.equal(closes,1);assert.equal(trustDialog.open,false);assert.equal(trustOpen.focused,1);
    // 3) 다시 열어 바깥(dialog 자체) 클릭 -> 닫히고 초점 복귀
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(modals,2);
    trustDialog.dispatchEvent({type:'click',target:trustDialog});
    assert.equal(closes,2);assert.equal(trustDialog.open,false);assert.equal(trustOpen.focused,2);
    // 4) setTrustReal(true/false) -> 다이얼로그와 하단 한 줄을 함께 갱신
    handle.setTrustReal(true);
    assert.ok(trustList.innerHTML.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'));
    assert.ok(entryFoot.textContent.includes('실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요.'));
    handle.setTrustReal(false);
    assert.ok(trustList.innerHTML.includes('실존 인물을 닮게 만드는 요청은 받지 않아요'));
    assert.ok(entryFoot.textContent.includes('실존 인물을 닮게 만드는 요청은 받지 않아요.'));
    // 4-b) showModels / hideModels 대칭(r4 GA1): 0 -> 2 -> 0
    assert.equal(modelBtns.length,0);
    handle.showModels();assert.equal(modelBtns.length,2);
    handle.showModels();assert.equal(modelBtns.length,2,'중복 추가 안 함');
    handle.hideModels();assert.equal(modelBtns.length,0,'스위치 꺼짐 시 상단·모바일 단추 모두 제거');
    // 5) 열린 채 pause()(의뢰서 덮개 진입) -> 다이얼로그를 닫고 뒤 단추로 초점을 뺏지 않으며, paused 중 열기를 막는다
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(trustDialog.open,true);
    handle.pause();
    assert.equal(trustDialog.open,false);assert.equal(trustOpen.focused,2,'pause 뒤 초점 미복귀');
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(trustDialog.open,false,'pause 중 열기 차단');
    handle.resume();
    assert.equal(trustRefreshes,4,'resume 시 최신 스위치 다시 확인');
    // 6) 열린 채 unmount -> 다이얼로그 닫고, 떠난 화면 단추로 초점을 되돌리지 않으며, 리스너를 뗀다
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(trustDialog.open,true);
    handle.unmount();
    assert.equal(trustDialog.open,false);assert.equal(trustOpen.focused,2,'unmount 뒤 초점 미복귀');
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(modals,4,'unmount 뒤 클릭 무시');
    const appSrc=read('app.mjs');
    assert.match(appSrc,/let trustSeq=0;\r?\nfunction trustEntry\(fresh=false\)\{[^\n]*publicFeatures\(\{fresh\}\)\.then\(features=>\{if\(seq!==trustSeq\|\|handle!==entryHandle\)return;[^\n]*features\?\.personaRequest===true&&features\?\.personaReal===true[^\n]*showModels[^\n]*hideModels/);
    assert.match(appSrc,/if\(publicFeaturesLast\?\.personaRequest===true&&publicFeaturesLast\?\.personaReal===true\)entryHandle\.setTrustReal\(true\)/);
    assert.match(appSrc,/function publicFeatures\(\{fresh=false\}=\{\}\)\{[^\n]*publicFeaturesSeq[^\n]*publicFeaturesRead=null/);
    assert.match(appSrc,/onTrustOpen:\(\)=>trustEntry\(true\)/);
  }finally{
    globalThis.document=prevDoc;globalThis.addEventListener=prevAdd;globalThis.removeEventListener=prevRem;globalThis.matchMedia=prevMatch;globalThis.cancelAnimationFrame=prevCaf;globalThis.requestAnimationFrame=prevRaf;
  }
});

test('mountEntry 비동기 onTrustOpen: 최신 응답이 반영된 뒤 열리고, 대기 중 pause 되면 열리지 않는다',async()=>{
  const prevDoc=globalThis.document,prevAdd=globalThis.addEventListener,prevRem=globalThis.removeEventListener,prevMatch=globalThis.matchMedia,prevCaf=globalThis.cancelAnimationFrame,prevRaf=globalThis.requestAnimationFrame;
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.matchMedia=()=>({matches:false});globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
  globalThis.document={documentElement:makeNode(),readyState:'complete',querySelector:()=>null,createElement:()=>makeNode(),activeElement:null};
  try{
    const trustClose=makeNode(),trustList=makeNode(),trustOpen=makeNode(),entryFoot=makeNode();
    let modals=0,resolveWait=null;
    const trustDialog=makeNode({
      showModal(){modals++;this.open=true;this.setAttribute('open','');},
      close(){this.open=false;this.removeAttribute('open');this.dispatchEvent({type:'close',target:this});},
      querySelector(s){if(s==='[data-trust-close]')return trustClose;if(s==='[data-trust-list]')return trustList;return null;},
    });
    const reelVideo=makeNode({muted:false,playsInline:false,pause(){},load(){},play(){return Promise.resolve();}});
    const bySel={'[data-reel]':reelVideo,'[data-trust-dialog]':trustDialog,'[data-trust-open]':trustOpen,'[data-entry-foot]':entryFoot,'[data-veil]':makeNode(),'.sx-nums-bar':makeNode(),'.sx-reel':makeNode(),'form[data-form="invite"]':makeNode(),'[data-door-link]':makeNode()};
    const host=makeNode({querySelector:s=>bySel[s]||null,querySelectorAll:s=>s==='.sx-p'?[makeNode()]:[]});
    const root=makeNode({querySelector:s=>s==='.sx-home'?host:null});
    const handle=mountEntry(root,{animate:false,onTrustOpen:()=>new Promise(r=>{resolveWait=r;})});
    // 1) 클릭 직후 아직 응답 전이라 열리지 않고 aria-busy='true'가 걸린다 -> 응답에서 setTrustReal(false) 후 열리고 aria-busy 해제
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(modals,0);assert.equal(trustDialog.open,false);assert.equal(trustOpen.getAttribute('aria-busy'),'true');
    // 대기 중 중복 클릭은 무시된다
    const firstResolve=resolveWait;
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(resolveWait,firstResolve,'대기 중 중복 요청 차단');
    handle.setTrustReal(false);resolveWait();await Promise.resolve();await Promise.resolve();
    assert.equal(modals,1);assert.equal(trustDialog.open,true);assert.equal(trustOpen.getAttribute('aria-busy'),null);assert.ok(trustList.innerHTML.includes('실존 인물을 닮게 만드는 요청은 받지 않아요'));
    trustDialog.close();
    // 2) 대기 중 pause() 되면 뒤늦게 응답이 와도 열리지 않고 aria-busy도 풀린다
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(trustOpen.getAttribute('aria-busy'),'true');
    handle.pause();assert.equal(trustOpen.getAttribute('aria-busy'),null);
    resolveWait();await Promise.resolve();await Promise.resolve();
    assert.equal(modals,1);assert.equal(trustDialog.open,false);
    handle.resume();
    // 3) 대기 중 다른 조작(openInvite / goDoor)을 누르면 뒤늦게 응답이 와도 모달이 뜨지 않는다
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(trustOpen.getAttribute('aria-busy'),'true');
    handle.openInvite();assert.equal(trustOpen.getAttribute('aria-busy'),null);
    resolveWait();await Promise.resolve();await Promise.resolve();
    assert.equal(modals,1);assert.equal(trustDialog.open,false);
    // 4) 응답이 450ms를 넘겨도 안전 기본값(false)으로 먼저 열리고, 뒤늦게 응답이 오면 제자리에서 갱신되며, Esc로 닫은 뒤 늦은 응답이 와도 다시 열리지 않는다(r3 GA1)
    handle.setTrustReal(true);
    assert.ok(trustList.innerHTML.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'));
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    assert.equal(modals,1);assert.equal(trustOpen.getAttribute('aria-busy'),'true');
    await new Promise(r=>setTimeout(r,520));
    assert.equal(modals,2,'450ms 상한 뒤 자동 열림');assert.equal(trustDialog.open,true);assert.equal(trustOpen.getAttribute('aria-busy'),null);
    assert.ok(trustList.innerHTML.includes('실존 인물을 닮게 만드는 요청은 받지 않아요'),'타임아웃 시 안전 기본값(false) 적용');
    handle.setTrustReal(true);resolveWait();await Promise.resolve();await Promise.resolve();
    assert.equal(modals,2,'이미 열린 다이얼로그 중복 showModal 안 함');
    assert.ok(trustList.innerHTML.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'),'늦은 응답이 열린 본문 제자리 갱신');
    trustDialog.close();
    // 5) 450ms 상한으로 먼저 열린 뒤 Esc(네이티브 close)로 닫으면, 늦게 온 응답이 다이얼로그를 다시 열지 않는다
    trustOpen.dispatchEvent({type:'click',target:trustOpen});
    await new Promise(r=>setTimeout(r,520));
    assert.equal(modals,3);assert.equal(trustDialog.open,true);
    trustDialog.close();assert.equal(trustDialog.open,false);
    resolveWait();await Promise.resolve();await Promise.resolve();
    assert.equal(modals,3,'닫힌 뒤 늦은 응답에 재열림 차단');assert.equal(trustDialog.open,false);
    handle.unmount();
  }finally{
    globalThis.document=prevDoc;globalThis.addEventListener=prevAdd;globalThis.removeEventListener=prevRem;globalThis.matchMedia=prevMatch;globalThis.cancelAnimationFrame=prevCaf;globalThis.requestAnimationFrame=prevRaf;
  }
});

test('app.mjs publicFeatures · trustEntry · modelsEntry 실제 실행: 순번 역전 방어 · 늦은 실패 캐시 보호 · 재마운트 공유 갱신',async()=>{
  const appSrc=read('app.mjs');
  const fnSlice=(start,end)=>{const a=appSrc.indexOf(start),b=appSrc.indexOf(end,a);assert.ok(a>=0&&b>a,start);return appSrc.slice(a,b);};
  const snippet=[
    fnSlice('function modelsEntry(){','// 쓰던 의뢰서가'),
    fnSlice('let publicFeaturesRead=null,publicFeaturesSeq=0','// 지금 화면의 허락 언어로'),
    '({publicFeatures,trustEntry,modelsEntry,getCache:()=>publicFeaturesRead,getLast:()=>publicFeaturesLast});',
  ].join('\n');
  const calls=[];
  const pending=()=>new Promise((resolve,reject)=>{calls.push({resolve,reject});});
  const trustCalls=[],modelsCalls=[];
  const ctx={s:{mode:'customer'},demo:null,filmDemo:false,entryHandle:{setTrustReal:v=>trustCalls.push(v),showModels:()=>modelsCalls.push('show'),hideModels:()=>modelsCalls.push('hide')},networkRequest:()=>pending()};
  const api=vm.runInNewContext(snippet,ctx);
  // 1) 초기 요청 #1이 느리게 진행 중일 때 fresh 요청 #2가 먼저 끝나고, 나중에 #1이 실패해도 새 캐시와 화면을 덮어쓰지 못한다
  const p1=api.trustEntry(false);
  const p2=api.trustEntry(true);
  assert.equal(calls.length,2);
  calls[1].resolve({features:{personaRequest:true,personaReal:false,myModels:true}});
  await p2;
  assert.deepEqual(trustCalls,[false],'최신 응답 #2 반영');
  calls[0].reject(new Error('late timeout'));
  await p1;
  assert.deepEqual(trustCalls,[false],'늦게 실패한 #1 무시');
  assert.ok(api.getCache()!==null,'늦은 #1 실패가 새 캐시를 지우지 않음');
  // 2) 역전 테스트: 느린 #3(real=true)보다 빠른 #4(real=false)가 먼저 끝나면 #3의 뒤늦은 real=true는 버려진다
  const p3=api.trustEntry(true);
  const p4=api.trustEntry(true);
  assert.equal(calls.length,4);
  calls[3].resolve({features:{personaRequest:true,personaReal:false}});
  await p4;
  calls[2].resolve({features:{personaRequest:true,personaReal:true}});
  await p3;
  assert.deepEqual(trustCalls,[false,false],'늦게 도착한 real=true 폐기');
  // 3) 재마운트 순서(trustEntry(true) -> modelsEntry()): 네트워크 호출 1번을 둘이 공유해 새 값을 함께 받고, 일시 실패 뒤 trustEntry 재시도로 myModels도 복구된다(r3 GA3)
  const p5=api.trustEntry(true);
  api.modelsEntry();
  assert.equal(calls.length,5,'단일 fresh 요청 공유');
  calls[4].resolve({features:{personaRequest:true,personaReal:true,myModels:true}});
  await p5;await Promise.resolve();
  assert.deepEqual(trustCalls,[false,false,true]);
  assert.ok(modelsCalls.length>=1);
  assert.equal(api.getLast()?.personaReal,true);
  // 4) fresh 실패 시 안전 기본값(false)으로 내리고 캐시와 마지막 확인값을 비워 다음 요청이 다시 묻는다
  const p6=api.trustEntry(true);
  calls[5].reject(new Error('500'));
  await p6;
  assert.deepEqual(trustCalls,[false,false,true,false],'실패 시 안전 기본값(false)');
  assert.equal(api.getCache(),null,'실패 시 캐시 비움');
  assert.equal(api.getLast(),null,'실패 시 마지막 확인값 비움');
  // 5) 실패 뒤 다시 성공하면 trustEntry가 myModels 입구도 함께 복구하고, 꺼짐 응답이 오면 hideModels로 대칭 제거한다(r4 GA1)
  const p7=api.trustEntry(true);
  calls[6].resolve({features:{personaRequest:true,personaReal:false,myModels:true}});
  await p7;
  assert.equal(modelsCalls.at(-1),'show','재시도 성공 시 내 모델 입구 복구');
  const p8=api.trustEntry(true);
  calls[7].resolve({features:{personaRequest:true,personaReal:false,myModels:false}});
  await p8;
  assert.equal(modelsCalls.at(-1),'hide','스위치 꺼짐 응답 시 내 모델 입구 제거');
  // 6) r5 GA1: 초기 modelsEntry()의 느린 켜짐 응답이 뒤늦은 켜짐->꺼짐 응답 뒤에 도착해도 버튼을 다시 붙이지 않는다(2->0->0)
  const calls2=[],modelsCalls2=[];
  const api2=vm.runInNewContext(snippet,{s:{mode:'customer'},demo:null,filmDemo:false,entryHandle:{setTrustReal(){},showModels:()=>modelsCalls2.push('show'),hideModels:()=>modelsCalls2.push('hide')},networkRequest:()=>new Promise((resolve,reject)=>{calls2.push({resolve,reject});})});
  api2.modelsEntry();
  const q1=api2.trustEntry(true);
  calls2[1].resolve({features:{myModels:true}});
  await q1;
  const q2=api2.trustEntry(true);
  calls2[2].resolve({features:{myModels:false}});
  await q2;
  assert.deepEqual(modelsCalls2,['show','hide']);
  calls2[0].resolve({features:{myModels:true}});
  await Promise.resolve();await Promise.resolve();await Promise.resolve();
  assert.deepEqual(modelsCalls2,['show','hide'],'초기 modelsEntry 느린 켜짐 응답이 꺼짐 뒤에 버튼을 되살리지 않음');
});

test('mountRequestFlow 실제 실행: [data-trust-box] 펼치면 스크롤하고 접으면 스크롤하지 않는다',()=>{
  const prevDoc=globalThis.document,prevAdd=globalThis.addEventListener,prevRem=globalThis.removeEventListener,prevMatch=globalThis.matchMedia,prevHist=globalThis.history;
  const winListeners=new Map();
  globalThis.addEventListener=(type,fn)=>(winListeners.get(type)||winListeners.set(type,[]).get(type)).push(fn);
  globalThis.removeEventListener=(type,fn)=>{const l=winListeners.get(type);if(l){const i=l.indexOf(fn);if(i>=0)l.splice(i,1);}};
  globalThis.matchMedia=()=>({matches:false});
  globalThis.history={state:{},pushState(){}};
  globalThis.document={documentElement:makeNode(),readyState:'complete',querySelector:()=>null,createElement:()=>makeNode(),activeElement:null};
  try{
    const form=makeNode({querySelector:s=>s==='[data-title]'?makeNode({getAttribute:()=>'확인'}):null});
    const mon=makeNode(),lines=makeNode(),stage=makeNode(),screen=makeNode(),ask=makeNode(),live=makeNode(),bar=makeNode(),back=makeNode(),next=makeNode(),nextLabel=makeNode(),err=makeNode(),slateCount=makeNode(),saved=makeNode(),slate=makeNode();
    const map={'[data-ask]':form,'[data-mon]':mon,'[data-lines]':lines,'.sx-q-stage':stage,'.sx-q-screen':screen,'.sx-q-ask':ask,'[data-live]':live,'[data-progress]':bar,'[data-do="back"]':back,'[data-do="next"]':next,'[data-next-label]':nextLabel,'[data-error]':err,'[data-slate-count]':slateCount,'[data-saved]':saved,'[data-slate]':slate};
    const host=makeNode({querySelector:s=>map[s]||makeNode(),querySelectorAll:()=>[]});
    const root=makeNode({querySelector:s=>s==='.sx-q'?host:null});
    const flow=mountRequestFlow(root,{backend:{answers:emptyAnswers(),step:'review',save(){return Promise.resolve();}}});
    const box=makeNode({matches:s=>s==='[data-trust-box]',open:true});
    form.dispatchEvent({type:'toggle',target:box});
    assert.deepEqual(box.scrolled,{block:'start',behavior:'smooth'});
    box.scrolled=null;box.open=false;
    form.dispatchEvent({type:'toggle',target:box});
    assert.equal(box.scrolled,null);
    flow.unmount();
  }finally{
    globalThis.document=prevDoc;globalThis.addEventListener=prevAdd;globalThis.removeEventListener=prevRem;globalThis.matchMedia=prevMatch;globalThis.history=prevHist;
  }
});

test('의뢰서 확인 단계: 약관 바로 아래 접이식 안내가 실제 인물 스위치에 맞춰 다섯 가지를 보여 준다',()=>{
  for(const [pkg,real] of [['s15',false],['photo',false],['s15',true]]){
    const html=render('review',{...emptyAnswers(),kind:'food',package:pkg},{flags:{real}});
    assert.match(html,/<p class="sx-small sx-q-terms" data-in>(?:[^<]|<span class="sx-nw">|<\/span>)*<\/p><details class="sx-trust-box" data-trust-box data-in><summary class="sx-small">권리와 안전 안내 보기<\/summary><dl class="sx-trust-list">/,`${pkg}/${real}`);
    // 3판(12-05): 확인 화면에 날짜 달력 접이(<details class="sx-q-cal">)가 먼저 서서, 닫는 꼬리는 안내 상자가 시작된 뒤에서 찾는다.
    const from=html.indexOf('<details class="sx-trust-box"'),box=html.slice(from,html.indexOf('</details>',from)+10);
    assert.equal((box.match(/data-trust-id=/g)||[]).length,5);
    for(const item of trustGuideFor({real}))assert.ok(whole(box).includes(`<dt>${item.q}</dt><dd>${item.a}</dd>`),item.id);
    assert.equal(box.includes('실존 인물을 닮게 만드는 요청은 받지 않아요'),!real);
    assert.equal(box.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'),real);
    assert.doesNotMatch(box,/\sstyle=/);
  }
});

test('의뢰서 2단계: 사진 상품이 있는 업종에만 사진으로 먼저 시작하는 한 줄이 보인다',()=>{
  const line='<p class="sx-small sx-q-starter" data-in>영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.</p>';
  const food=render('where',{...emptyAnswers(),kind:'food'});
  assert.ok(food.includes(line),'food');
  assert.ok(food.indexOf(line)>food.indexOf('sx-q-why'),'추천 까닭 바로 아래');
  assert.match(food,/<p class="sx-small sx-q-why" data-in>[^<]*<\/p><p class="sx-small sx-q-starter"/);
  const brand=render('where',{...emptyAnswers(),kind:'brand'});
  assert.ok(brand.includes('sx-q-why'));
  assert.ok(!brand.includes('sx-q-starter'),'brand');
  assert.doesNotMatch(textOf(food),BANNED);
});

test('film.css의 새 .sx-trust 구간은 14px을 쓰지 않고 구형 브라우저 폴백과 스크롤 여백을 둔다',()=>{
  const css=read('film.css'),at=css.indexOf('/* 권리와 안전 안내(12-04)');
  assert.ok(at>0);
  const part=css.slice(at);
  assert.match(part,/\.sx-trust-dialog:not\(\[open\]\)\{display:none\}/);
  // inset은 Safari 14.1부터라 네 변을 따로 적는다(-r2 P2 ②). 82dvh 바로 앞에는 82vh 폴백(-r2 P2 ①)
  assert.match(part,/\.sx-trust-dialog\[open\]\{display:block;position:fixed;top:0;right:0;bottom:0;left:0;z-index:90\}/);
  assert.match(part,/\.sx-trust-dialog\{[^}]*max-height:82vh;max-height:82dvh[;}]/);
  assert.match(part,/\.sx-trust-sheet\{[^}]*max-height:82vh;max-height:82dvh[;}]/);
  assert.match(part,/\.sx-trust-dialog\[data-fallback\]\[open\]\{height:-webkit-fit-content;height:fit-content\}/);
  assert.match(part,/\.sx-trust-veil\{position:fixed;top:0;right:0;bottom:0;left:0;z-index:89;background:rgba\(6,19,38,\.5\)\}/);
  assert.match(part,/html\.sx-trust-lock,html\.sx-trust-lock body\{overflow:hidden\}/);
  assert.match(part,/\.sx-trust-box\{flex:none;scroll-margin-top:84px;/);assert.match(part,/\.sx-q-starter\{flex:none;/);
  assert.doesNotMatch(part,/14px/);
  for(const size of part.match(/font-size:[^;}]+/g))assert.match(size,/font-size:(13|15|17)px/,size);
  assert.match(part,/prefers-reduced-motion:reduce/);
});

test('영어 사전으로 바꾸면 다섯 가지 질문과 답, 단추 · 제목 · 첫 시작 안내가 모두 영어다',async()=>{
  const keys=['권리와 안전 안내 보기','권리와 안전 안내','맡기기 전에 가장 많이 물어보시는 다섯 가지를 먼저 적어 두었어요.','영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.',...trustGuideFor({real:false}).flatMap(item=>[item.q,item.a]),...trustGuideFor({real:true}).flatMap(item=>[item.q,item.a])];
  for(const key of keys){assert.ok(en[key],key);assert.doesNotMatch(en[key],/[가-힣]|scene image/,key);assert.doesNotMatch(en[key],BANNED,key);}
  assert.ok(en[TRUST_GUIDE.find(item=>item.id==='process-refund').a].includes('10:00 to 19:00 KST'));
  assert.equal(await loadLocale('en'),true);
  try{
    await setLocale('en');
    const dialog=dialogOf(entryView({})),box=render('review',{...emptyAnswers(),kind:'food',package:'s15'}),boxReal=render('review',{...emptyAnswers(),kind:'food',package:'s15'},{flags:{real:true}}),where=render('where',{...emptyAnswers(),kind:'food'});
    for(const item of trustGuideFor({real:false})){
      assert.ok(dialog.includes(`<dt>${en[item.q]}</dt><dd>${en[item.a]}</dd>`),item.id);
      assert.ok(box.includes(`<dt>${en[item.q]}</dt><dd>${en[item.a]}</dd>`),item.id);
    }
    for(const item of trustGuideFor({real:true}))assert.ok(boxReal.includes(`<dt>${en[item.q]}</dt><dd>${en[item.a]}</dd>`),item.id);
    assert.doesNotMatch(textOf(dialog),/[가-힣]/);
    assert.ok(box.includes('<summary class="sx-small">Rights and safety, explained</summary>'));
    assert.ok(where.includes(en['영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.']));
  }finally{await setLocale('ko');}
});

// ── 교차 검수 pulse-trust-guide -r2 P2 세 건(12-05 보강) ──
test('-r2 P2 ①: film.css의 모든 dvh 선언 앞에 vh 폴백이 있고, 사용자 정의 속성의 dvh는 @supports (height:1dvh) 안에서만 쓴다',()=>{
  const lines=read('film.css').split('\n'),bad=[];
  lines.forEach((line,i)=>{
    const gated=/@supports \(height:1dvh\)/.test(line);
    // 한 줄에 중첩(@media{...})이나 여러 규칙이 있어도 모든 선언 블록({ ... })을 각각 검사한다
    for(const blk of line.matchAll(/\{([^{}]*)\}/g)){
      const decls=blk[1].split(';');
      decls.forEach((d,j)=>{
        if(!/\bdvh\b|\ddvh\b/.test(d))return;
        const m=/^\s*([-\w]+)\s*:/.exec(d);if(!m)return;const prop=m[1];
        if(prop.startsWith('--')){if(!gated)bad.push(`${i+1} ${prop}: @supports 밖`);return;}
        if(gated)return;
        const prev=decls.slice(0,j).reverse().find(x=>new RegExp(`^\\s*${prop.replace(/-/g,'\\-')}\\s*:`).test(x));
        if(!prev||/dvh/.test(prev)||!/(^|[^a-zA-Z])vh\b|\dvh\b/.test(prev))bad.push(`${i+1} ${prop}: 바로 앞 vh 폴백 없음`);
      });
    }
  });
  assert.deepEqual(bad,[]);
  // 사용자 정의 속성은 바탕 값이 vh다(같은 규칙 안 두 번 선언은 폴백이 되지 않는다)
  const css=read('film.css');
  assert.match(css,/\.sx-dp\{--frame:min\(37vw,calc\(100vh\*9\/16\)/);assert.match(css,/\.sx-door-film\{grid-area:2\/1\/3\/2;--pH:clamp\(160px,calc\(100vh - 540px\),360px\);align-self/);
});

// showModal · close가 없는 <dialog>(구형 Safari)를 흉내 내는 대역: 부모 사슬과 형제, 문서 듣개, 초점을 따라간다.
function fallbackStage(){
  const docListeners=new Map();
  const doc={readyState:'complete',querySelector:()=>null,activeElement:null,
    addEventListener(type,fn,cap){(docListeners.get(type)||docListeners.set(type,[]).get(type)).push({fn,cap});},
    removeEventListener(type,fn,cap){const l=docListeners.get(type)||[];const at=l.findIndex(x=>x.fn===fn&&x.cap===cap);if(at>=0)l.splice(at,1);},
    fire(type,event){for(const {fn} of [...(docListeners.get(type)||[])])fn(event);},
    count:type=>(docListeners.get(type)||[]).length};
  const focusable=extra=>{const n=makeNode(extra);n.focus=()=>{n.focused=(n.focused||0)+1;doc.activeElement=n;};return n;};
  const created=[];
  doc.documentElement=makeNode();doc.body=makeNode();
  doc.createElement=()=>{const n=makeNode();n.remove=()=>{n.removed=true;};created.push(n);return n;};
  const trustClose=focusable({closest:sel=>sel==='[data-trust-close]'?trustClose:null}),trustList=makeNode(),sheet=makeNode(),trustOpen=focusable(),entryFoot=makeNode();
  const appHeader=makeNode(),main=makeNode({parentElement:doc.body}),stage=makeNode(),reelEl=makeNode(),nav=makeNode();
  stage.setAttribute('aria-hidden','true');
  doc.body.children=[appHeader,main];
  const inserted=[];
  const host=makeNode({parentElement:main});main.children=[host];
  const trustDialog=makeNode({
    parentElement:host,parentNode:{insertBefore:(n,ref)=>inserted.push([n,ref])},
    contains:n=>[trustClose,trustList,sheet].includes(n),
    querySelector(sel){if(sel==='[data-trust-close]')return trustClose;if(sel==='[data-trust-list]')return trustList;if(sel==='.sx-trust-sheet')return sheet;return null;},
    querySelectorAll:sel=>/button/.test(sel)?[trustClose]:[],
  });
  delete trustDialog.open;   // 알 수 없는 요소: open 속성(property)이 없다
  host.children=[stage,reelEl,nav,trustDialog];
  const reelVideo=makeNode({muted:false,playsInline:false,pause(){},load(){},play(){return Promise.resolve();}});
  const bySel={'[data-reel]':reelVideo,'[data-trust-dialog]':trustDialog,'[data-trust-open]':trustOpen,'[data-entry-foot]':entryFoot,'[data-veil]':makeNode(),'.sx-nums-bar':makeNode(),'.sx-reel':makeNode(),'form[data-form="invite"]':makeNode(),'[data-door-link]':makeNode()};
  host.querySelector=sel=>bySel[sel]||null;host.querySelectorAll=sel=>sel==='.sx-p'?[makeNode()]:[];
  const root=makeNode({querySelector:sel=>sel==='.sx-home'?host:null});
  return {doc,docListeners,created,inserted,trustClose,trustList,sheet,trustOpen,entryFoot,appHeader,main,stage,reelEl,nav,host,trustDialog,root};
}
async function withStage(fn){
  const prev={document:globalThis.document,add:globalThis.addEventListener,rem:globalThis.removeEventListener,match:globalThis.matchMedia,caf:globalThis.cancelAnimationFrame,raf:globalThis.requestAnimationFrame};
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.matchMedia=()=>({matches:false});globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
  const st=fallbackStage();globalThis.document=st.doc;
  try{await fn(st);}finally{globalThis.document=prev.document;globalThis.addEventListener=prev.add;globalThis.removeEventListener=prev.rem;globalThis.matchMedia=prev.match;globalThis.cancelAnimationFrame=prev.caf;globalThis.requestAnimationFrame=prev.raf;}
}

test('-r2 P2 ②: showModal이 없는 브라우저에서도 열고 닫히며, 뒤 판 · 뒤 화면 막기 · 초점 가두기 · Esc 닫기 · 초점 복귀가 동작하고 모두 되돌린다',()=>withStage(st=>{
  const {doc,trustDialog,trustOpen,trustClose,appHeader,main,stage,reelEl,nav,host,inserted,created}=st;
  const handle=mountEntry(st.root,{animate:false});
  const ev=(key,extra={})=>({key,shiftKey:false,prevented:0,preventDefault(){this.prevented++;},stopPropagation(){},...extra});
  const open=()=>{trustOpen.dispatchEvent({type:'click',target:trustOpen});};
  // 1) 열기: open 속성 · 대체 표시 · 모달 표시, 뒤 판이 다이얼로그 바로 앞에, 닫기 단추로 초점
  open();
  assert.equal(trustDialog.hasAttribute('open'),true);assert.equal(trustDialog.hasAttribute('data-fallback'),true);
  assert.equal(trustDialog.getAttribute('role'),'dialog');assert.equal(trustDialog.getAttribute('aria-modal'),'true');
  assert.equal(inserted.length,1);const veil=inserted[0][0];assert.equal(inserted[0][1],trustDialog);
  assert.equal(veil.className,'sx-trust-veil');assert.equal(veil.getAttribute('aria-hidden'),'true');
  assert.equal(doc.activeElement,trustClose);
  assert.ok(doc.documentElement.classList.contains('sx-trust-lock'),'뒤 화면 스크롤 잠금');
  // 뒤 화면: 다이얼로그 형제와 조상의 형제는 inert + aria-hidden, 다이얼로그 · 조상 · 뒤 판은 그대로
  for(const n of [stage,reelEl,nav,appHeader]){assert.equal(n.hasAttribute('inert'),true);assert.equal(n.getAttribute('aria-hidden'),'true');}
  for(const n of [trustDialog,host,main,veil])assert.equal(n.hasAttribute('inert'),false);
  assert.equal(doc.count('keydown'),1);assert.equal(doc.count('focusin'),1);
  // 2) 초점 가두기: 밖으로 나간 초점은 닫기 단추로, Tab · Shift+Tab은 창 안에서 돈다
  doc.activeElement=trustOpen;doc.fire('focusin',{target:trustOpen});assert.equal(doc.activeElement,trustClose);
  const tab=ev('Tab');doc.fire('keydown',tab);assert.equal(tab.prevented,1);assert.equal(doc.activeElement,trustClose);
  const back=ev('Tab',{shiftKey:true});doc.fire('keydown',back);assert.equal(back.prevented,1);assert.equal(doc.activeElement,trustClose);
  const other=ev('a');doc.fire('keydown',other);assert.equal(other.prevented,0,'다른 글쇠는 건드리지 않는다');
  // 3) Esc로 닫으면 막았던 것을 되돌리고 연 단추로 초점이 돌아간다(원래 aria-hidden="true"였던 무대는 그대로 true)
  const focusedBefore=trustOpen.focused||0;
  const esc=ev('Escape');doc.fire('keydown',esc);assert.equal(esc.prevented,1);
  assert.equal(trustDialog.hasAttribute('open'),false);assert.equal(trustDialog.hasAttribute('data-fallback'),false);assert.equal(trustDialog.hasAttribute('aria-modal'),false);
  assert.equal(veil.removed,true);assert.equal(doc.count('keydown'),0);assert.equal(doc.count('focusin'),0);
  for(const n of [reelEl,nav,appHeader]){assert.equal(n.hasAttribute('inert'),false);assert.equal(n.getAttribute('aria-hidden'),null);}
  assert.equal(stage.hasAttribute('inert'),false);assert.equal(stage.getAttribute('aria-hidden'),'true','원래 숨긴 무대는 숨긴 채');
  assert.ok(!doc.documentElement.classList.contains('sx-trust-lock'));
  assert.equal(trustOpen.focused,focusedBefore+1,'연 단추로 초점 복귀');
  // 4) 다시 열고 뒤 판을 누르면 닫힌다
  open();assert.equal(trustDialog.hasAttribute('open'),true);const veil2=inserted[1][0];
  veil2.dispatchEvent({type:'click',target:veil2,preventDefault(){}});
  assert.equal(trustDialog.hasAttribute('open'),false);assert.equal(veil2.removed,true);
  // 5) 닫기 단추로도 닫힌다
  open();trustDialog.dispatchEvent({type:'click',target:trustClose});assert.equal(trustDialog.hasAttribute('open'),false);
  // 5-b) 휴대폰의 뒤로 가기(app.mjs backLayers)가 부르는 닫기도 같은 길이라 막았던 것을 되돌린다.
  open();trustDialog.sxShut();assert.equal(trustDialog.hasAttribute('open'),false);assert.equal(doc.count('keydown'),0);assert.equal(reelEl.hasAttribute('inert'),false);
  // 6) 열린 채 pause · unmount: 되돌리고 듣개를 남기지 않는다
  open();handle.pause();assert.equal(trustDialog.hasAttribute('open'),false);assert.equal(doc.count('keydown'),0);assert.equal(reelEl.hasAttribute('inert'),false);
  handle.resume();open();assert.equal(trustDialog.hasAttribute('open'),true);
  handle.unmount();assert.equal(trustDialog.hasAttribute('open'),false);assert.equal(doc.count('keydown'),0);assert.equal(doc.count('focusin'),0);
  for(const n of [stage,reelEl,nav,appHeader])assert.equal(n.hasAttribute('inert'),false);
  assert.equal(created.filter(n=>n.className==='sx-trust-veil').every(n=>n.removed),true,'뒤 판은 모두 걷혔다');
}));

test('첫 화면의 「내 광고 방」 칸: 손님이 눌러 연 칸에만 뒤로 가기 표시를 달고, 메일 링크가 연 칸에는 달지 않는다',()=>withStage(st=>{
  const {host}=st,handle=mountEntry(st.root,{animate:false}),button=makeNode({dataset:{entry:'open'},closest:sel=>sel==='[data-entry]'?button:null});
  const press=()=>host.dispatchEvent({type:'click',target:button});
  press();assert.equal(host.dataset.doorOn,'room');assert.equal(host.dataset.doorWent,'1');
  handle.openInvite();assert.equal(host.dataset.doorOn,'room');assert.equal('doorWent' in host.dataset,false);
  press();assert.equal(host.dataset.doorWent,'1');handle.unmount();
}));

test('-r2 P2 ③: 열린 채 real 스위치가 바뀌면 목록과 맨 아래 한 줄이 함께 바뀌고, 같은 값은 다시 쓰지 않으며 읽던 자리를 지킨다',()=>withStage(async st=>{
  const {trustDialog,trustOpen,trustList,entryFoot,sheet}=st;
  let refreshes=0;
  const handle=mountEntry(st.root,{animate:false,onTrustOpen:()=>{refreshes++;}});
  const both=real=>{
    const listReal=trustList.innerHTML.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'),listOff=trustList.innerHTML.includes('실존 인물을 닮게 만드는 요청은 받지 않아요');
    const footReal=entryFoot.textContent.includes('실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요.'),footOff=entryFoot.textContent.includes('실존 인물을 닮게 만드는 요청은 받지 않아요.');
    assert.deepEqual([listReal,listOff,footReal,footOff],real?[true,false,true,false]:[false,true,false,true],`목록과 맨 아래 한 줄이 같은 기준(${real})`);
    for(const n of [trustList,entryFoot,trustDialog])assert.equal(n.getAttribute('data-trust-real'),String(real));
  };
  handle.setTrustReal(false);both(false);
  trustOpen.dispatchEvent({type:'click',target:trustOpen});assert.equal(trustDialog.hasAttribute('open'),true);assert.equal(refreshes,1);
  // 열린 채 켜짐: innerHTML을 갈아 끼울 때 브라우저처럼 scrollTop이 0으로 초기화돼도 읽던 자리를 되돌린다
  let _html=trustList.innerHTML;
  Object.defineProperty(trustList,'innerHTML',{get(){return _html;},set(v){_html=v;sheet.scrollTop=0;},configurable:true});
  sheet.scrollTop=240;
  handle.setTrustReal(true);both(true);assert.equal(trustDialog.hasAttribute('open'),true);assert.equal(sheet.scrollTop,240);
  // 같은 값이 다시 오면(늦은 응답 · resume 재확인) 다시 쓰지 않는다
  trustList.innerHTML+='<!--keep-->';entryFoot.textContent+='·';
  handle.setTrustReal(true);assert.ok(trustList.innerHTML.endsWith('<!--keep-->'),'목록을 다시 쓰지 않음');assert.ok(entryFoot.textContent.endsWith('·'),'한 줄을 다시 쓰지 않음');
  // 바깥에서 한쪽 표시만 어긋나 있으면(예: 앱이 첫 화면 글만 다시 그림) 같은 값이어도 둘 다 다시 맞춘다
  entryFoot.removeAttribute('data-trust-real');handle.setTrustReal(true);both(true);
  // 열린 채 꺼짐: 다시 함께
  handle.setTrustReal(false);both(false);assert.equal(trustDialog.hasAttribute('open'),true);
  handle.unmount();
}));
