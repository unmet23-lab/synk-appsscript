'use strict';
// 워크스페이스 젤리 유리의 움직임(2026-12-05 유호님 「네, 옮겨 주세요」, 시안 docs/디자인/워크스페이스_젤리글래스_20261204의 앱.js).
// 그릴 글은 workspace.js(독, 아래 탭, 하위 메뉴)와 marin-home.js(사무실 카드 묶음, 방 선반)가 만들고, 이 파일은 자리와 움직임만 맡는다.
//  - 고른 메뉴 밑의 젤리 알약: 화면을 옮기면 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다(독은 세로, 아래 탭과 하위 메뉴는 가로).
//  - 사무실 카드 묶음: 맨 앞 카드를 넘기면 그 카드가 젤리처럼 한 번 눌렸다가 아래로 빠지고, 회사 색 구슬이 끝낸 카드 줄로 날아가 녹아 붙는다.
//    뒤 카드는 스프링으로 한 칸씩 앞에 선다. 큰 장수는 바뀐 자리만 옅게 미끄러져 바뀐다.
//  - 방 캡슐 바(12-06 안 C): 방을 고르거나 그 방의 카드를 막 끝내면 캡슐이 한 번 살짝 눌렸다 돌아온다. 3D 그림은 그리지 않는다.
// 보안 정책(CSP)이 style 속성 글을 막으므로 el.style.setProperty와 data-* 만 쓴다. 움직임 줄이기를 켠 기기는 모두 끝 모습으로 바로 옮긴다.
// 전역 이름은 모두 wj로 시작한다(같은 쪽의 다른 스크립트와 겹치지 않게). marin-home.js는 typeof로 이 파일의 함수가 있을 때만 부른다.

const WJ_BACK=3; // 맨 앞 카드 뒤로 머리만 보이는 카드 수(marin-home.js의 WS_DECK_BACK과 같다)
const WJ_ROOMS=['lab','shift','pulse','path','lounge','desk'];
const WJ_DONE_MAX=40;
const WJ_DONE_WINDOW=120000; // 단추를 누른 뒤 2분 안에 순서에서 빠진 카드만 「끝낸 카드」로 센다
const WJ_CHECK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const wjHas=typeof window!=='undefined'&&typeof document!=='undefined';
const wjEsc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const wjCss=value=>typeof CSS!=='undefined'&&typeof CSS.escape==='function'?CSS.escape(value):String(value).replace(/["\\]/g,'\\$&');
const wjMQ=query=>wjHas&&typeof matchMedia==='function'&&matchMedia(query).matches;
const wjReduced=()=>wjMQ('(prefers-reduced-motion: reduce)');
const wjPhone=()=>wjMQ('(max-width: 760px)');
const wjCanAnimate=node=>Boolean(node)&&typeof node.animate==='function'&&!wjReduced();

// ── 스프링: 감쇠 스프링을 CSS linear()로 바꾼다. 맑은 유리는 덜 출렁이고(soft), 누르는 젤리는 더 출렁인다(jelly) ──
function wjSpringCurve(k,c){
  const dt=1/240;let x=0,v=0;const pts=[];
  for(let i=0;i<240*3;i++){v+=(-k*(x-1)-c*v)*dt;x+=v*dt;pts.push(x);if(i>40&&Math.abs(x-1)<.002&&Math.abs(v)<.03)break;}
  const n=40,out=[];
  for(let i=0;i<=n;i++)out.push(+pts[Math.round(i/n*(pts.length-1))].toFixed(4));
  out[0]=0;out[n]=1;
  return {ease:`linear(${out.join(',')})`,ms:Math.round(pts.length*dt*1000)};
}
const wjSpring={soft:{ease:'cubic-bezier(.2,.8,.2,1)',ms:600},jelly:{ease:'cubic-bezier(.3,1.35,.4,1)',ms:700},made:false};
function wjSprings(){
  if(wjSpring.made||!wjHas||!document.documentElement)return;
  wjSpring.made=true;
  const soft=wjSpringCurve(220,24),jelly=wjSpringCurve(300,16);
  const linear=typeof CSS!=='undefined'&&typeof CSS.supports==='function'&&CSS.supports('transition-timing-function','linear(0, 1)');
  wjSpring.soft={ease:linear?soft.ease:'cubic-bezier(.2,.8,.2,1)',ms:soft.ms};
  wjSpring.jelly={ease:linear?jelly.ease:'cubic-bezier(.3,1.35,.4,1)',ms:jelly.ms};
  const style=document.documentElement.style;
  style.setProperty('--wj-soft',wjSpring.soft.ease);style.setProperty('--wj-soft-d',wjSpring.soft.ms+'ms');
  style.setProperty('--wj-jelly',wjSpring.jelly.ease);style.setProperty('--wj-jelly-d',wjSpring.jelly.ms+'ms');
}

// ── 젤리 알약: 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다. 늘어나는 동안 두께가 조금 준다 ──
// 화면을 옮기면 메뉴가 새로 그려지므로, 알약은 앞 알약이 서 있던 자리에서 출발해 새 자리로 간다.
const wjPills={};
class WjPill{
  constructor(el,axis){this.el=el;this.axis=axis;this.a=null;this.b=null;this.ta=0;this.tb=0;this.va=0;this.vb=0;this.ka=150;this.kb=430;this.raf=0;this.cross=[0,0];this.on=false;this.key='';}
  to(a,b,cross,instant){
    this.ta=a;this.tb=b;this.cross=cross;
    if(this.a===null||instant||wjReduced()||typeof requestAnimationFrame!=='function'){if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(this.raf);this.a=a;this.b=b;this.va=this.vb=0;this.draw();return;}
    const forward=(a+b)/2>(this.a+this.b)/2;
    this.ka=forward?150:430;this.kb=forward?430:150;
    cancelAnimationFrame(this.raf);
    let last=performance.now();
    const step=now=>{
      const dt=Math.min(1/30,Math.max(0,(now-last)/1000));last=now;
      for(let i=0;i<4;i++){
        const h=dt/4,ca=2*Math.sqrt(this.ka)*.8,cb=2*Math.sqrt(this.kb)*.8;
        this.va+=(-this.ka*(this.a-this.ta)-ca*this.va)*h;this.a+=this.va*h;
        this.vb+=(-this.kb*(this.b-this.tb)-cb*this.vb)*h;this.b+=this.vb*h;
      }
      this.draw();
      if(Math.abs(this.a-this.ta)<.3&&Math.abs(this.b-this.tb)<.3&&Math.abs(this.va)<3&&Math.abs(this.vb)<3){this.a=this.ta;this.b=this.tb;this.draw();return;}
      this.raf=requestAnimationFrame(step);
    };
    this.raf=requestAnimationFrame(step);
  }
  draw(){
    const len=Math.max(8,this.b-this.a),target=Math.max(1,this.tb-this.ta);
    const thin=Math.min(.16,Math.max(0,len-target)/target*.3),cs=this.cross[1]*(1-thin),co=this.cross[0]+(this.cross[1]-cs)/2;
    const [main,size,side,depth]=this.axis==='x'?['left','width','top','height']:['top','height','left','width'];
    const style=this.el.style;
    style.setProperty(main,this.a+'px');style.setProperty(size,len+'px');style.setProperty(side,co+'px');style.setProperty(depth,cs+'px');
  }
}
const wjTargetKey=node=>[node.dataset.tab,node.dataset.view,node.dataset.section,node.dataset.action,node.getAttribute('href'),node.id].join('|');
function wjPill(kind,el,axis,target){
  if(!el)return;
  let pill=wjPills[kind];
  if(!pill||pill.el!==el){
    const old=pill;
    pill=wjPills[kind]=new WjPill(el,axis);
    if(old){
      if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(old.raf);
      if(old.on&&old.a!==null&&old.axis===axis){pill.a=old.a;pill.b=old.b;pill.ta=old.ta;pill.tb=old.tb;pill.cross=old.cross;pill.on=true;pill.key=old.key;pill.draw();}
    }
  }
  const shown=Boolean(target&&target.offsetParent);
  el.dataset.on=shown?'1':'0';
  if(!shown){pill.on=false;return;}
  const key=wjTargetKey(target),move=pill.on&&Boolean(pill.key)&&pill.key!==key;
  pill.on=true;pill.key=key;
  const x=target.offsetLeft,y=target.offsetTop,w=target.offsetWidth,h=target.offsetHeight;
  if(axis==='x')pill.to(x,x+w,[y,h],!move);else pill.to(y,y+h,[x,w],!move);
}
function wjPillsSync(shell){
  const side=shell.querySelector('.ws-side');
  wjPill('side',side?.querySelector('.ws-side-pill'),'y',side?.querySelector('.ws-side-scroll .ws-side-link[aria-current="page"]'));
  const tabbar=shell.querySelector('.ws-tabbar');
  wjPill('tab',tabbar?.querySelector('.ws-tab-pill'),'x',tabbar?.querySelector(':scope>.ws-tab[aria-current="page"]'));
  const sub=shell.querySelector('.ws-subnav');
  wjPill(`sub:${sub?.getAttribute('aria-label')||''}`,sub?.querySelector('.ws-subnav-pill'),'x',sub?.querySelector('.ws-subnav-tab[aria-current="page"]'));
}

// ── 독 아래 「관리 · 더보기」 창: 회사 안내, 관리 묶음, 회사 범위, 바탕 고르기를 독 옆에 띄운다 ──
let wjFootOpen=false;
function wjFootSet(side,open,{focus=false,animate=false}={}){
  wjFootOpen=Boolean(open);
  if(!side)return;
  const more=side.querySelector('.ws-side-more');
  if(wjFootOpen)side.dataset.foot='open';else delete side.dataset.foot;
  more?.setAttribute('aria-expanded',String(wjFootOpen));
  // 눌러서 열 때만 단추 쪽 아래 모서리에서 젤리처럼 피어난다(화면이 새로 그려질 때는 그대로 둔다)
  const foot=side.querySelector('.ws-side-foot');
  if(wjFootOpen&&animate&&wjCanAnimate(foot)){wjSprings();foot.animate([{opacity:0,transform:'scale(.4)'},{opacity:1,offset:.35},{opacity:1,transform:'none'}],{duration:wjSpring.jelly.ms,easing:wjSpring.jelly.ease});}
  if(!wjFootOpen&&focus)more?.focus?.({preventScroll:true});
}
function wjFootSync(shell){
  const side=shell.querySelector('.ws-side'),more=side?.querySelector('.ws-side-more'),foot=side?.querySelector('.ws-side-foot');
  if(!side||!more||!foot)return;
  more.dataset.here=foot.querySelector('[aria-current="page"]')?'1':'0';
  // 회사 범위를 바꾸는 등 창 안에서 화면이 새로 그려져도 연 창은 그대로 둔다
  if(wjFootOpen&&side.dataset.foot!=='open')wjFootSet(side,true);
  else more.setAttribute('aria-expanded',String(side.dataset.foot==='open'));
}

// ── 오늘 끝낸 카드: 이 탭의 오늘 몫만 기억한다(브라우저 탭을 닫으면 사라진다). 키와 방만 둔다 ──
const wjDone={user:null,day:'',list:[]};
function wjDayKey(){try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}catch{return '';}}
function wjDoneLoad(){
  const user=typeof state!=='undefined'&&state?.user?String(state.user.id??''):'',day=wjDayKey();
  if(user===wjDone.user&&day===wjDone.day)return;
  wjDone.user=user;wjDone.day=day;wjDone.list=[];
  if(!user)return;
  try{
    const list=JSON.parse(globalThis.sessionStorage?.getItem(`ws-jelly-done:${user}:${day}`)||'[]');
    if(Array.isArray(list))wjDone.list=list.filter(entry=>entry&&typeof entry.key==='string'&&entry.key.length<=200&&WJ_ROOMS.includes(entry.room)).slice(-WJ_DONE_MAX).map(entry=>({key:entry.key,room:entry.room}));
  }catch{}
}
function wjDoneSave(){
  if(!wjDone.user)return;
  try{globalThis.sessionStorage?.setItem(`ws-jelly-done:${wjDone.user}:${wjDone.day}`,JSON.stringify(wjDone.list.slice(-WJ_DONE_MAX)));}catch{}
}
function wjDoneList(){wjDoneLoad();return wjDone.list.slice();}
function wjDoneAdd(key,room){
  wjDoneLoad();
  if(!WJ_ROOMS.includes(room)||wjDone.list.some(entry=>entry.key===key))return false;
  wjDone.list.push({key,room});wjDone.list=wjDone.list.slice(-WJ_DONE_MAX);wjDoneSave();
  return true;
}
function wjDoneRemove(key){
  wjDoneLoad();
  const next=wjDone.list.filter(entry=>entry.key!==key);
  if(next.length===wjDone.list.length)return false;
  wjDone.list=next;wjDoneSave();
  return true;
}
const wjDoneRoomOf=key=>wjDone.list.find(entry=>entry.key===key)?.room||'';

// ── 순서에서 빠진 카드 알아채기: 단추를 누른 카드가 2분 안에 순서에서 빠지면 끝낸 카드로 센다 ──
// 다시 나타난 카드(되돌리기)는 끝낸 카드에서 빼고 맨 앞으로 꺼낸다.
// 처리가 받아들여졌을 때만 센다. 공유하신 게시물은 고른 쪽의 기다리는 결정으로 돌아왔을 때만 세고,
// 고객 일과 대화 카드는 처리가 실패하면 marin-home.js가 wjActForget으로 누른 기록을 지운다(Fable F1).
const wjSeen={user:null,keys:new Map(),acted:new Map()};
const wjJust=new Set(); // 이번 그리기에서 막 끝낸 카드(넘기는 움직임과 방 캡슐의 눌림을 한 번만 쓴다)
const wjBeads=new Set(); // 날아가는 중인 구슬의 카드 키(끝낸 카드 줄에는 구슬이 닿은 뒤에 붙는다)
let wjLastTotal=0,wjWalletLate=false;
function wjOfficeShown(){
  return wjHas&&Boolean(document.getElementById('ws-office'))&&typeof state!=='undefined'&&state.tab==='home'&&!(typeof workspaceInbox!=='undefined'&&workspaceInbox.open);
}
// 누른 결정이 받아들여졌는지. 공유하신 게시물은 서버가 그 줄을 내가 고른 쪽(적용 중, 버림)의 기다리는 결정으로 돌려줬을 때만이다.
// 거절(409, 404)로 다시 받은 목록에서 그 줄이 빠지기만 한 때는 세지 않는다
function wjActTook(key,act,model){
  if(!key.startsWith('tip:'))return true;
  return Array.isArray(model.notes)&&model.notes.some(note=>note.key===key&&note.row?.pending?.to===act.to);
}
// 처리가 실패하면 marin-home.js가 부른다. 그 카드가 다시 받은 목록에서 빠져도 끝낸 카드로 세지 않는다
function wjActForget(key){wjSeen.acted.delete(String(key||''));}
function wjTurnSeen(model){
  if(!model||!Array.isArray(model.items))return;
  wjJust.clear();
  const user=typeof state!=='undefined'&&state?.user?String(state.user.id??''):'';
  if(user!==wjSeen.user){wjSeen.user=user;wjSeen.keys=new Map();wjSeen.acted=new Map();wjBeads.clear();}
  const now=Date.now(),current=new Map(model.items.map(item=>[item.key,item])),shown=wjOfficeShown();
  let finished=0;
  for(const [key,info] of wjSeen.keys){
    if(current.has(key))continue;
    const act=wjSeen.acted.get(key);
    wjSeen.acted.delete(key);
    if(!act||now-act.at>WJ_DONE_WINDOW||!wjActTook(key,act,model)||!wjDoneAdd(key,info.room))continue;
    wjJust.add(key);finished++;
    if(shown)wjBead(key,info.room,model.total);
    if(shown&&key.startsWith('tip:'))wjIsland(act.to==='버림'?'버리기로 정했어요':'적용하기로 정했어요',{undoRow:key.slice(4)});
  }
  const room=typeof wsOffice!=='undefined'?wsOffice.room:'';
  if(finished&&!model.items.some(item=>!room||item.room===room))wjWalletLate=true;
  for(const key of current.keys())if(wjDoneRemove(key)&&typeof wsOffice!=='undefined')wsOffice.pin=key;
  wjSeen.keys=new Map(model.items.map(item=>[item.key,{room:item.room}]));
  for(const [key,act] of wjSeen.acted)if(now-act.at>WJ_DONE_WINDOW)wjSeen.acted.delete(key);
}

// ── 사무실 그리기: marin-home.js의 wsOfficeParts가 준 조각을 지금 화면에 한 장씩 맞춘다 ──
function wjOfficePaint(model){
  if(!wjHas||typeof wsOfficeParts!=='function'||!model)return;
  const root=document.getElementById('ws-office');if(!root)return;
  wjSprings();wjBind();
  const fresh=!root._wj;root._wj=true;
  const anim=!fresh&&!wjReduced(),parts=wsOfficeParts(model);
  wjLastTotal=Number(model.total)||0;
  root.dataset.room=parts.room||'';
  wjDeckPaint(parts,anim,fresh);
  wjHelloPaint(parts.hello,anim,fresh);
  wjCountPaint(parts.count,anim);
  const all=root.querySelector('.wj-room-all');if(all)all.hidden=!parts.room;
  wjMeterPaint(wjLastTotal,false);
  wjSet('ws-office-rest',parts.rest,fresh);
  wjSet('ws-office-extra',parts.extra,fresh);
  wjRoomsPaint(model,parts,anim);
  if(fresh)wjOfficeBind(root);
  wjFit();
  wjShelfEdge(root.querySelector('.wj-shelf-in'));
  wjJust.clear();
}
// 새로 그리지 않은 자리의 글만 바꾼다(같은 글이면 손대지 않아 그 안의 초점이 그대로다)
function wjSet(id,html,fresh){
  const node=document.getElementById(id);if(!node)return;
  if(fresh&&node._wjHtml===undefined){node._wjHtml=html;return;}
  if(node._wjHtml===html)return;
  // 포인터가 눌려 있거나 입력 보호가 켜져 있는 동안은 사무실 보조 줄을 갈아 끼우지 않고 뗀 직후로 미룬다.
  if(id==='ws-office-rest'&&typeof wsOfficeRestProtected==='function'&&wsOfficeRestProtected(node)){
    if(typeof wsOfficeDeferRest==='function')wsOfficeDeferRest();
    return;
  }
  node.innerHTML=html;node._wjHtml=html;
}
function wjFrag(html){
  const box=document.createElement('template');box.innerHTML=html;
  return box.content.firstElementChild;
}
const wjSig=node=>[node.dataset?.action,node.dataset?.key,node.dataset?.workflow,node.dataset?.stage,node.dataset?.tipAction,node.dataset?.tipTo,node.dataset?.tipRow,node.dataset?.wj,node.id].join('|');
const wjEditing=(node,key)=>typeof workspaceInbox!=='undefined'&&workspaceInbox.noteFor===key&&Boolean(node.querySelector('textarea'));
function wjDeckPaint(parts,anim,fresh){
  const deck=document.getElementById('ws-office-lead');if(!deck)return;
  const active=document.activeElement,inDeck=Boolean(active&&active!==document.body&&deck.contains(active));
  const activeSig=inDeck?wjSig(active):'',activeKey=inDeck?active.closest('.wj-card')?.dataset.key||'':'';
  const cards=new Map(),blanks=[];
  for(const node of [...deck.children]){
    if(node.classList.contains('is-leaving'))continue;
    if(node.classList.contains('wj-card')&&node.dataset.key)cards.set(node.dataset.key,node);else blanks.push(node);
  }
  const want=new Set(parts.cards.map(card=>card.key)),before=new Map();
  if(anim)for(const [key,node] of cards)if(want.has(key))before.set(node,getComputedStyle(node).transform);
  // 넘긴 카드는 젤리처럼 눌렸다가 빠지고, 방을 골라 걸러진 카드는 옅게 사라진다
  for(const [key,node] of [...cards])if(!want.has(key)){cards.delete(key);wjLeave(node,anim?(wjJust.has(key)?'done':'fade'):'now');}
  // 빈 자리(확인 중, 못 불러옴, 유리 지갑, 비었어요)
  let blank=null;
  for(const node of blanks){
    if(parts.blank&&!blank&&(node._wjHtml===parts.blank||(fresh&&node._wjHtml===undefined))){blank=node;node._wjHtml=parts.blank;}
    else wjLeave(node,anim?'fade':'now');
  }
  if(parts.blank&&!blank){
    blank=wjFrag(parts.blank);
    if(blank){
      blank._wjHtml=parts.blank;
      if(anim&&blank.classList.contains('wj-wallet'))blank.dataset.up=wjWalletLate?'late':'soon';
      deck.appendChild(blank);
      if(anim&&!blank.classList.contains('wj-wallet')&&typeof blank.animate==='function')blank.animate([{opacity:0},{opacity:1}],{duration:320,delay:200,easing:'ease-out',fill:'backwards'});
    }
  }
  wjWalletLate=false;
  // 카드는 앞에서부터 차례로 둔다. 자리를 옮긴 카드는 옮기기 전 모습에서 새 자리로 미끄러진다
  const moved=new Set();let prev=null;
  parts.cards.forEach((card,at)=>{
    let node=cards.get(card.key);const born=!node;
    if(born){node=document.createElement('li');node.className='wj-card';node.dataset.key=card.key;}
    node.dataset.room=card.room;node.dataset.at=String(at);
    node.inert=at>WJ_BACK;
    if(at>WJ_BACK)node.setAttribute('aria-hidden','true');else node.removeAttribute('aria-hidden');
    if(fresh&&!born&&node._wjInner===undefined)node._wjInner=card.inner;
    else if(node._wjInner!==card.inner&&!wjEditing(node,card.key)){node.innerHTML=card.inner;node._wjInner=card.inner;}
    let next=prev?prev.nextElementSibling:deck.firstElementChild;
    while(next&&next.classList.contains('is-leaving'))next=next.nextElementSibling;
    if(next!==node){deck.insertBefore(node,next);if(!born)moved.add(node);}
    prev=node;
    if(born&&anim&&at<=WJ_BACK)wjEnter(node,at);
  });
  if(anim)for(const node of moved){
    const from=before.get(node),to=getComputedStyle(node).transform;
    if(from&&from!==to&&typeof node.animate==='function')node.animate([{transform:from},{transform:to}],{duration:wjSpring.soft.ms,easing:wjSpring.soft.ease});
  }
  deck.style.setProperty('--wj-pn',String(Math.min(Math.max(parts.cards.length-1,0),WJ_BACK)));
  deck.dataset.count=String(parts.cards.length);
  // 누른 단추가 다시 그려졌거나 넘긴 카드와 함께 빠지는 중이면(빠지는 카드는 inert라 초점이 몸으로 떨어진다),
  // 같은 카드의 같은 단추나 다음 맨 앞 카드로 옮긴다
  if(inDeck&&(!active.isConnected||Boolean(active.closest('.is-leaving')))){
    const own=activeKey?deck.querySelector(`.wj-card[data-key="${wjCss(activeKey)}"]:not(.is-leaving)`):null;
    const card=own||deck.querySelector('.wj-card[data-at="0"]:not(.is-leaving)');
    const same=card?[...card.querySelectorAll('button,a,textarea')].find(node=>wjSig(node)===activeSig&&!node.disabled):null;
    wjFocusIn(card,same);
  }
}
function wjFocusIn(card,prefer){
  const target=prefer||card?.querySelector('.wj-acts button:not(:disabled)')||card?.querySelector('.wj-link')||card?.querySelector('.wj-title')||document.getElementById('ws-office-hello');
  if(!target)return;
  if(!target.matches('button,a,textarea,select,input'))target.tabIndex=-1;
  target.focus?.({preventScroll:true});
}
function wjEnter(node,at){
  if(typeof node.animate!=='function')return;
  if(at===0)node.animate([{opacity:0,translate:'0 22px',scale:'.97'},{opacity:1,translate:'0 0',scale:'1'}],{duration:wjSpring.jelly.ms,easing:wjSpring.jelly.ease,fill:'backwards'});
  else node.animate([{opacity:0,translate:'0 -10px'},{opacity:1,translate:'0 0'}],{duration:420,delay:120,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'});
}
function wjLeave(node,mode){
  if(node.classList.contains('is-leaving'))return;
  node.classList.add('is-leaving');node.inert=true;node.setAttribute('aria-hidden','true');
  if(mode==='now'||typeof node.animate!=='function'){node.remove();return;}
  const run=mode==='done'
    ?node.animate([{translate:'0 0',scale:'1',opacity:1,filter:'blur(0)'},{translate:'0 4px',scale:'1.012 .972',opacity:1,filter:'blur(0)',offset:.26},{translate:'0 44px',scale:'.94',opacity:0,filter:'blur(9px)'}],{duration:460,easing:'cubic-bezier(.3,.7,.2,1)',fill:'forwards'})
    :node.animate([{opacity:1,filter:'blur(0)'},{opacity:0,filter:'blur(6px)'}],{duration:240,easing:'ease-in',fill:'forwards'});
  run.finished.then(()=>node.remove(),()=>node.remove());
}
// 머리 두 줄: 보이는 글이 바뀔 때만 옅게 바꾼다(읽기 도구용 장수만 바뀌면 그대로 바꾼다)
function wjVisibleText(html){const box=document.createElement('template');box.innerHTML=html||'';box.content.querySelectorAll('.sr-only').forEach(node=>node.remove());return box.content.textContent;}
function wjHelloPaint(html,anim,fresh){
  const head=document.getElementById('ws-office-hello');if(!head)return;
  if(fresh&&head._wjHtml===undefined){head._wjHtml=html;return;}
  if(head._wjHtml===html)return;
  const was=head._wjHtml;head._wjHtml=html;
  if(!anim||typeof head.animate!=='function'||wjVisibleText(was)===wjVisibleText(html)){head.innerHTML=html;return;}
  const token=head._wjToken=(head._wjToken||0)+1;
  head.animate([{opacity:1,filter:'blur(0)'},{opacity:0,filter:'blur(4px)'}],{duration:150,easing:'ease-in',fill:'forwards'}).finished.then(()=>{
    if(head._wjToken!==token)return;
    head.innerHTML=head._wjHtml;
    head.getAnimations?.().forEach(run=>run.cancel());
    head.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.2,.8,.2,1)'});
  },()=>{});
}
// 큰 장수: 바뀐 자리만 옅게 미끄러져 바뀐다. 줄면 위에서, 늘면 아래에서 온다. 「장」은 숫자 폭이 바뀐 만큼 따라 옮긴다
function wjCountPaint(n,anim){
  const box=document.getElementById('wj-count'),el=box?.querySelector('[data-wj-count]');if(!el)return;
  const text=String(n),was=el.dataset.wjCount;
  box.hidden=!n;
  if(was===text)return;
  el.dataset.wjCount=text;box.dataset.len=String(text.length);
  const digits=typeof wsCountDigits==='function'?wsCountDigits(n):wjEsc(text);
  if(!anim||!box.offsetParent||was==null||was.length!==text.length||was==='0'){el.innerHTML=digits;return;}
  const unit=box.querySelector('small'),x0=unit?unit.offsetLeft:0,dir=n>Number(was)?1:-1;
  [...text].forEach((ch,i)=>{
    const cell=el.children[i],old=cell?.lastElementChild;
    if(!cell||!old||old.textContent===ch)return;
    const next=document.createElement('span');next.textContent=ch;cell.appendChild(next);old.classList.add('off');
    old.animate([{transform:'none',opacity:1,filter:'blur(0)'},{transform:`translateY(${-dir*12}%)`,opacity:0,filter:'blur(5px)'}],{duration:200,easing:'ease-in',fill:'forwards'}).finished.then(()=>old.remove(),()=>old.remove());
    next.animate([{transform:`translateY(${dir*14}%)`,opacity:0,filter:'blur(5px)'},{transform:'none',opacity:1,filter:'blur(0)'}],{duration:460,delay:90,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'});
  });
  if(unit){const dx=x0-unit.offsetLeft;if(dx)unit.animate([{transform:`translateX(${dx}px)`},{transform:'none'}],{duration:wjSpring.soft.ms,easing:wjSpring.soft.ease});}
}
// 작은 수 하나를 굴려 바꾼다(끝낸 카드 수)
function wjRoll(el,text,anim){
  if(!el||el.dataset.v===text)return;
  const was=el.dataset.v??el.textContent;el.dataset.v=text;
  if(!anim||!wjCanAnimate(el)){el.textContent=text;return;}
  const up=Number(text)>Number(was);
  el.animate([{transform:'none',opacity:1},{transform:`translateY(${up?-40:40}%)`,opacity:0}],{duration:160,easing:'ease-in'}).finished.then(()=>{
    el.textContent=el.dataset.v;
    el.animate([{transform:`translateY(${up?50:-50}%)`,opacity:0},{transform:'none',opacity:1}],{duration:420,easing:wjSpring.jelly.ease});
  },()=>{el.textContent=el.dataset.v;});
}

// ── 끝낸 카드 줄: 끝낸 카드마다 회사 색 조각이 하나씩 붙는다. 구슬이 닿는 순간에만 녹아 붙는 모습을 쓴다 ──
function wjMeterPaint(total,land){
  const meter=document.getElementById('wj-meter'),goo=document.getElementById('wj-goo');if(!meter||!goo)return;
  const list=wjDoneList(),shown=list.filter(entry=>!wjBeads.has(entry.key)),all=list.length+total;
  wjRoll(meter.querySelector('[data-wj-done]'),String(shown.length),land);
  const of=meter.querySelector('[data-wj-of]');if(of&&of.textContent!==`/ ${all}`)of.textContent=`/ ${all}`;
  const have=new Map([...goo.children].map(node=>[node.dataset.key,node]));
  let born=false;
  for(const entry of shown){
    if(have.has(entry.key)){have.delete(entry.key);continue;}
    const node=document.createElement('i');node.dataset.key=entry.key;node.dataset.room=entry.room;goo.appendChild(node);born=true;
  }
  for(const node of have.values())node.remove();
  const melt=born&&land&&!wjReduced();
  if(melt){goo.classList.add('is-melt');clearTimeout(goo._wjT);goo._wjT=setTimeout(()=>{goo.classList.remove('is-melt');wjSegs(goo,wjDoneList().length+wjLastTotal,false);},1100);}
  // 다 넘긴 날은 줄이 마지막 구슬을 녹여 붙인 뒤 물러나고, 유리 지갑이 그 자리를 맡는다
  clearTimeout(meter._wjT);
  if(meter._wjRun){meter._wjRun.cancel();meter._wjRun=null;}
  if(!all){meter.hidden=true;return;}
  // 숨어 있던 줄은 먼저 드러낸 뒤 조각 폭을 잰다. 숨은 동안은 폭이 0이라 조각이 비어 보인다(카본 C1)
  const stay=total>0||wjBeads.size>0;
  if(stay)meter.hidden=false;
  wjSegs(goo,all,melt);
  if(stay||meter.hidden)return;
  if(!land||!wjCanAnimate(meter)){meter.hidden=true;return;}
  meter._wjT=setTimeout(()=>{
    const run=meter._wjRun=meter.animate([{opacity:1,height:meter.offsetHeight+'px'},{opacity:0,height:'0px'}],{duration:420,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
    run.finished.then(()=>{if(meter._wjRun!==run)return;meter._wjRun=null;meter.hidden=true;run.cancel();},()=>{});
  },1300);
}
// 쉬는 동안은 조각 사이에 2px 틈을 둬 몇 장 찼는지 셀 수 있게 한다. 새 조각은 12px로 태어나 제 폭으로 는다
function wjSegs(goo,all,grow){
  const width=goo.clientWidth,seg=all?width/all:0,melt=goo.classList.contains('is-melt'),nodes=[...goo.children];
  nodes.forEach((node,i)=>{
    if(grow&&!node._wjGrown){node.style.setProperty('left',(i*seg)+'px');node.style.setProperty('width','12px');void node.offsetWidth;}
    node._wjGrown=true;
    node.style.setProperty('left',(i*seg)+'px');
    node.style.setProperty('width',Math.max(0,melt?seg+5:seg-(i===all-1?0:2))+'px');
  });
}
// 맨 앞 카드의 먹 단추에서 회사 색 구슬이 끝낸 카드 줄의 제 칸으로 날아간다
function wjBead(key,room,total){
  const goo=document.getElementById('wj-goo'),card=document.querySelector(`#ws-office-lead .wj-card[data-key="${wjCss(key)}"]`);
  if(!goo||!card||!goo.offsetParent||!wjCanAnimate(document.body))return;
  const from=(card.querySelector('.wj-jb')||card).getBoundingClientRect(),to=goo.getBoundingClientRect();
  if(!from.width||!to.width)return;
  const list=wjDoneList(),all=Math.max(1,list.length+(Number(total)||0)),slot=Math.max(0,list.findIndex(entry=>entry.key===key));
  const x0=from.left+from.width/2-7,y0=from.top+from.height/2-7,x1=to.left+slot*(to.width/all),y1=to.top+to.height/2-7;
  const mx=(x0+x1)/2,my=Math.min(y0,y1)-Math.min(160,Math.abs(x1-x0)*.3);
  const bead=document.createElement('i');bead.className='wj-bead';bead.dataset.room=room;bead.setAttribute('aria-hidden','true');
  document.body.appendChild(bead);
  wjBeads.add(key);
  const frames=[];
  for(let s=0;s<=20;s++){
    const t=s/20,x=(1-t)**2*x0+2*(1-t)*t*mx+t*t*x1,y=(1-t)**2*y0+2*(1-t)*t*my+t*t*y1,squash=t>.9?1+(t-.9)*3:1,grow=1+Math.sin(t*Math.PI)*.28;
    frames.push({transform:`translate(${x}px,${y}px) scale(${grow*squash},${grow/squash})`});
  }
  const land=()=>{bead.remove();if(!wjBeads.delete(key))return;wjMeterPaint(wjLastTotal,true);};
  bead.animate(frames,{duration:700,easing:'cubic-bezier(.4,.1,.35,1)'}).finished.then(land,land);
}

// ── 방 바(12-06 안 C: 유리 캡슐 한 줄) ──
// 선택 · 꺼짐 · 장수 · 낭독 이름만 맞춘다. 3D 그림은 그리지 않고, 방의 일을 막 끝냈거나 방을 고르면 캡슐이 한 번 살짝 눌렸다 돌아온다
function wjRoomsPaint(model,parts,anim){
  const root=document.getElementById('ws-office');if(!root||typeof WS_ROOMS==='undefined')return;
  root.querySelector('.wj-shelf')?.classList.toggle('is-picked',Boolean(parts.room));
  const justRooms=new Set([...wjJust].map(wjDoneRoomOf).filter(Boolean));
  for(const btn of root.querySelectorAll('#ws-office-rooms .wj-room')){
    const room=WS_ROOMS.find(entry=>entry.id===btn.dataset.room);if(!room)continue;
    const enabled=typeof wsRoomEnabled==='function'?wsRoomEnabled(room):!btn.disabled;
    const n=enabled&&typeof wsRoomCount==='function'?wsRoomCount(model,room.id):0,selected=parts.room===room.id,was=btn._wjN;
    // 아직 받는 중이거나 못 받은 방은 장수를 비운다(0이라는 뜻이 아니다)
    const wait=enabled&&typeof wsRoomWait==='function'?wsRoomWait(model,room,enabled):'';
    btn._wjN=n;
    btn.disabled=!enabled;btn.setAttribute('aria-pressed',String(selected));btn.classList.toggle('is-sel',selected);
    if(typeof wsRoomLabel==='function'){const label=wsRoomLabel(room,enabled,n,wait);if(btn.getAttribute('aria-label')!==label)btn.setAttribute('aria-label',label);}
    const count=btn.querySelector('.wj-lb b'),text=n&&!wait?`${n}장`:'';
    if(count&&count.textContent!==text)count.textContent=text;
    if(anim&&enabled&&!wait&&was>n&&justRooms.has(room.id))wjRoomPulse(btn);
  }
}
// 캡슐의 미세 탄성. 움직임 줄이기를 고른 사람에게는 움직이지 않는다(wjCanAnimate)
function wjRoomPulse(btn){
  const lb=btn?.querySelector?.('.wj-lb');if(!wjCanAnimate(lb))return;
  lb.animate([{transform:'none'},{transform:'scale(.95)',offset:.3},{transform:'scale(1.02)',offset:.68},{transform:'none'}],{duration:420,easing:'cubic-bezier(.3,1.35,.4,1)'});
}
function wjNoteClose(){if(typeof workspaceInbox!=='undefined'){workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';}}
function wjRoomPick(btn){
  if(btn.disabled||typeof wsOffice==='undefined'||!WJ_ROOMS.includes(btn.dataset.room))return;
  const id=btn.dataset.room,next=wsOffice.room===id?'':id;
  wsOffice.room=next;wsOffice.pin='';wjNoteClose();
  workspaceTurnPaint();
  wjRoomPulse(btn);
}
// 휴대폰처럼 선반이 옆으로 밀릴 때는 더 있는 쪽 가장자리만 흐리게 한다
function wjShelfEdge(el){
  if(!el)return;
  const max=el.scrollWidth-el.clientWidth;
  el.dataset.edge=max<=2?'none':el.scrollLeft<4?'start':el.scrollLeft>max-4?'end':'mid';
}
function wjOfficeBind(root){
  const inner=root.querySelector('.wj-shelf-in');
  inner?.addEventListener('scroll',()=>wjShelfEdge(inner),{passive:true});
}
// 휴대폰에서 카드는 맨 앞 카드의 글과 단추 높이만큼만 선다(고정 높이에서는 단추만 아래로 밀려 가운데가 비었다)
function wjFit(){
  const deck=document.getElementById('ws-office-lead');if(!deck)return;
  const front=deck.querySelector('.wj-card[data-at="0"]:not(.is-leaving)');
  front?.querySelector('.wj-body')?.style.removeProperty('-webkit-line-clamp');
  if(!wjPhone()||!front){deck.style.removeProperty('--wj-card-h');if(front)wjBodyFit(front);return;}
  if(!deck.getClientRects().length)return;
  front.style.setProperty('height','auto');
  const height=front.offsetHeight;
  front.style.removeProperty('height');
  deck.style.setProperty('--wj-card-h',Math.max(240,Math.min(640,Math.ceil(height)))+'px');
}
// 넓은 화면의 카드 높이는 정해져 있어 단추가 두 줄이 되거나 창이 낮으면 본문이 줄 중간에서 잘릴 수 있다.
// 그때는 온전히 보이는 줄 수만큼만 보이고 끝에 말줄임표를 단다(Fable F5)
function wjBodyFit(card){
  const body=card.querySelector('.wj-body');if(!body||!body.getClientRects().length)return;
  const line=parseFloat(getComputedStyle(body).lineHeight)||0;
  if(!line||body.scrollHeight<=body.clientHeight+1)return;
  body.style.setProperty('-webkit-line-clamp',String(Math.max(1,Math.floor((body.clientHeight+1)/line))));
}
function wjOfficeLayout(){
  const goo=document.getElementById('wj-goo');
  if(goo)wjSegs(goo,wjDoneList().length+wjLastTotal,false);
  wjFit();
  wjShelfEdge(document.querySelector('#ws-office .wj-shelf-in'));
}
function wjFocusFront(){
  const card=document.querySelector('#ws-office-lead .wj-card[data-at="0"]:not(.is-leaving)');
  if(card)wjFocusIn(card,null);
}

// ── 알림 섬: 공유하신 게시물을 고르면 「정했어요」와 되돌리기를 맨 앞 카드 밑에 피운다 ──
let wjIslandT=0;
function wjIslandPlace(el){
  el.style.removeProperty('left');el.style.removeProperty('top');delete el.dataset.at;
  const deck=document.getElementById('ws-office-lead');
  if(!deck||wjPhone()||!wjOfficeShown())return;
  const box=deck.getBoundingClientRect();if(!box.width)return;
  // 카드 묶음과 방 캡슐 바 사이 가운데에 놓는다
  const shelf=document.querySelector('#ws-office .wj-shelf'),shelfTop=shelf?shelf.getBoundingClientRect().top:NaN;
  const free=(Number.isFinite(shelfTop)&&shelfTop>box.bottom?shelfTop:innerHeight)-box.bottom;
  const top=box.bottom+Math.max(-16,Math.min(22,(free-48)/2));
  if(top<8||top+56>innerHeight)return;
  el.style.setProperty('left',(box.left+box.width/2)+'px');el.style.setProperty('top',top+'px');el.dataset.at='deck';
}
function wjIsland(text,{undoRow=''}={}){
  if(!wjHas||!document.body)return;
  let el=document.getElementById('wj-island');
  if(!el){el=document.createElement('div');el.id='wj-island';el.className='wj-island';el.setAttribute('role','status');el.inert=true;document.body.appendChild(el);}
  el.innerHTML=`<span class="wj-island-ok" aria-hidden="true">${WJ_CHECK}</span><span class="wj-island-t">${wjEsc(text)}</span>${undoRow?`<button type="button" data-tip-action="undo" data-tip-row="${wjEsc(undoRow)}">되돌리기</button>`:''}`;
  wjIslandPlace(el);
  el.inert=false;el.classList.remove('is-on');void el.offsetWidth;el.classList.add('is-on');
  clearTimeout(wjIslandT);wjIslandT=setTimeout(wjIslandHide,undoRow?5200:3200);
}
function wjIslandHide(){
  const el=document.getElementById('wj-island');if(!el)return;
  if(el.contains(document.activeElement))document.getElementById('ws-office-hello')?.focus?.({preventScroll:true});
  el.classList.remove('is-on');el.inert=true;
}

// ── 바탕(종이 · 검정)이 바뀌면 글 너비가 같아도 그림자 · 캡슐 결이 달라지니 사무실 자리만 한 번 더 맞춘다 ──
function wjOnTheme(){if(typeof document!=='undefined'&&document.getElementById?.('ws-office'))wjOfficeLayout();}

// ── 누름 받기 ──
// 앞 단계(capture): 카드의 처리 단추를 누른 때를 적어 두고, 관리 창 밖을 누르면 창을 닫는다.
function wjOnCapture(event){
  const target=event.target;if(!target||typeof target.closest!=='function')return;
  if(wjFootOpen){
    const inFoot=target.closest('.ws-side-foot'),onMore=target.closest('.ws-side-more');
    if(!onMore&&(!inFoot||target.closest('.ws-side-link')))wjFootSet(document.querySelector('.synk-workspace .ws-side'),false);
  }
  const node=target.closest('[data-tip-action],[data-action]');if(!node||node.disabled)return;
  const now=Date.now();
  if(node.dataset.tipAction==='decide'&&node.dataset.tipRow){wjSeen.acted.set(`tip:${node.dataset.tipRow}`,{at:now,to:node.dataset.tipTo||''});return;}
  if(node.dataset.tipAction==='undo'){if(node.closest('#wj-island'))wjIslandHide();return;}
  const action=node.dataset.action,key=node.dataset.key;
  if(!key)return;
  if(action==='ws-client-act'&&!['start','reopen'].includes(node.dataset.workflow))wjSeen.acted.set(key,{at:now});
  else if(action==='ws-chat-stage'||action==='ws-chat-changes-confirm')wjSeen.acted.set(key,{at:now});
}
function wjOnClick(event){
  const node=event.target&&typeof event.target.closest==='function'?event.target.closest('[data-wj]'):null;if(!node)return;
  const kind=node.dataset.wj;
  if(kind==='foot'){event.preventDefault();const side=node.closest('.ws-side');wjFootSet(side,side?.dataset.foot!=='open',{animate:true});return;}
  if(kind==='dock-down'){const sc=node.closest('.ws-side')?.querySelector('.ws-side-scroll');sc?.scrollBy?.({top:Math.max(48,sc.clientHeight*.6),behavior:wjReduced()?'auto':'smooth'});return;}
  if(typeof wsOffice==='undefined'||typeof workspaceTurnPaint!=='function')return;
  if(kind==='room'){wjRoomPick(node);return;}
  if(kind==='room-all'){
    wsOffice.room='';wsOffice.pin='';wjNoteClose();workspaceTurnPaint();
    const head=document.getElementById('ws-office-hello');if(head){head.tabIndex=-1;head.focus({preventScroll:true});}
    return;
  }
  if(kind==='front'&&node.dataset.key){wsOffice.pin=node.dataset.key;wjNoteClose();workspaceTurnPaint();wjFocusFront();}
}
function wjOnKey(event){
  if(event.key!=='Escape'||!wjFootOpen)return;
  wjFootSet(document.querySelector('.synk-workspace .ws-side'),false,{focus:true});
}
// ── 독의 메뉴 줄이 독보다 길면 아래 가장자리에 화살표를 띄우고, 고른 칸은 가려지지 않게 둔다(Fable F3) ──
let wjDockKey=null,wjDockTop=0;
function wjDockEdge(){
  const side=document.querySelector('.synk-workspace .ws-side'),sc=side?.querySelector('.ws-side-scroll');
  if(!side||!sc)return;
  if(sc.clientHeight>0&&sc.scrollHeight-sc.clientHeight-sc.scrollTop>6)side.dataset.moreDown='1';else delete side.dataset.moreDown;
}
// 화면을 옮겼을 때만 고른 칸이 보일 만큼 내린다. 같은 화면을 다시 그리면 새 줄은 맨 위에서 시작하고 이 함수가 workspace.js의
// 자리 되돌리기보다 먼저 불리니, 사용자가 마지막으로 둔 자리(wjDockTop)로 되돌린다. 위쪽 메뉴를 누르려고 맨 위로 올려 둔 줄도
// 손 밑에서 움직이지 않는다(Fable F3, 다시 검수 FA1). 독이 숨은 좁은 창(760px 이하)에서는 고른 화면을 적지 않아, 창을 넓혀
// 독이 다시 보이면(창 크기 바뀜이나 다음 그리기) 그 사이 옮긴 화면을 옮긴 것으로 다뤄 고른 칸을 보인다(r3 FA1)
function wjDockReveal(){
  const sc=document.querySelector('.synk-workspace .ws-side .ws-side-scroll');if(!sc||!sc.clientHeight)return;
  const link=sc.querySelector('.ws-side-link[aria-current="page"]'),key=link?wjTargetKey(link):'';
  const moved=key!==wjDockKey;wjDockKey=key;
  if(!moved){if(sc.scrollTop!==wjDockTop)sc.scrollTop=wjDockTop;return;}
  if(link){
    const top=link.offsetTop,bottom=top+link.offsetHeight,edge=28;
    if(bottom>sc.scrollTop+sc.clientHeight-edge)sc.scrollTop=bottom-sc.clientHeight+edge;
    else if(top<sc.scrollTop)sc.scrollTop=Math.max(0,top-8);
  }
  wjDockTop=sc.scrollTop;
}
let wjBound=false,wjResizeRaf=0;
function wjBind(){
  if(wjBound||!wjHas)return;
  wjBound=true;
  document.addEventListener('click',wjOnCapture,true);
  document.addEventListener('click',wjOnClick);
  document.addEventListener('keydown',wjOnKey);
  document.addEventListener('scroll',event=>{const sc=event.target;if(!sc?.classList?.contains('ws-side-scroll'))return;if(sc.isConnected)wjDockTop=sc.scrollTop;wjDockEdge();},{capture:true,passive:true});
  window.addEventListener('resize',()=>{
    if(typeof requestAnimationFrame!=='function')return;
    cancelAnimationFrame(wjResizeRaf);
    wjResizeRaf=requestAnimationFrame(()=>{
      const shell=document.querySelector('.app-shell.synk-workspace');if(shell)wjPillsSync(shell);
      wjDockReveal();wjDockEdge();
      if(document.getElementById('ws-office'))wjOfficeLayout();
    });
  },{passive:true});
  if(typeof MutationObserver==='function'&&document.documentElement)new MutationObserver(wjOnTheme).observe(document.documentElement,{attributes:true,attributeFilter:['data-lobby-theme']});
  // 글꼴이 늦게 닿으면 줄 바꿈이 달라지니 카드 높이, 본문 줄 수, 독 화살표를 한 번 더 맞춘다
  const refit=()=>{wjDockEdge();if(document.getElementById('ws-office'))wjOfficeLayout();};
  document.fonts?.ready?.then?.(refit);
  document.fonts?.addEventListener?.('loadingdone',refit);
  wjWatchWaits();
}

// ── 몽글 · 솔리오 무언 연기(12-08 유호님 「기다리는 시간조차도 따분하지 않게」) ──
// 그림은 0ms 첫 프레임에 바로 그려지는 인라인 SVG이고, 색은 모두 SVG 그라데이션과 fill · stroke 속성에 둔다(검정 색 층이 CSS 색을 뒤집지 않게).
// 움직임은 style.css의 @keyframes(ws-*)가 맡는다. 조형 정본: docs/캐릭터/오리지널5종_화보_20261208/가이드.md
//  - 몽글: 산호 코랄 양모 펠트 종, 4물결 밑단과 크림 실땀, 까만 유리 구슬 눈 둘. 입 · 팔다리 · 눈웃음 없음.
//  - 솔리오: 무광 새틴 블랙 구, 왼쪽 위 창광 한 점, 아이보리 두 점 눈. 시선을 피할 때는 짧은 가로선.
// 같은 화면에 여러 장이 떠도 그라데이션 id가 겹치지 않게 부를 때마다 새 번호를 붙인다.
let wjMotionSeq=0;
const WJ_ACTORS=['solio','mongle','duo'];
const WJ_MOODS=['scan','curious','happy','calm','shy'];
// 몽글 본체(종)와 밑단 실땀. 바닥은 y=99, 가운데는 x=56
const WJ_MONGLE_BODY='M56 36C74 36 84 52 85 70C86 80 87 87 88 92Q80 99 72 93Q64 99 56 93Q48 99 40 93Q32 99 24 92C25 87 26 80 27 70C28 52 38 36 56 36Z';
const WJ_MONGLE_STITCH='M83 86.5Q78 92 72 88Q64 92.5 56 88Q48 92.5 40 88Q34 92 29 86.5';
function wjMongleSvg(id){
  return `<ellipse class="ws-m-shadow" cx="56" cy="99.5" rx="27" ry="3.6" fill="#5A4000" fill-opacity=".2"></ellipse>`
    +`<g class="ws-m-wrap"><path d="${WJ_MONGLE_BODY}" fill="url(#${id}mongle-g)"></path>`
    +`<path d="${WJ_MONGLE_BODY}" fill="url(#${id}mongle-hi)"></path>`
    +`<path d="${WJ_MONGLE_STITCH}" fill="none" stroke="#F0E8DA" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3.2 4.2"></path>`
    +`<g class="ws-m-eyes"><circle cx="48" cy="63" r="3.7" fill="#121212"></circle><circle cx="64" cy="63" r="3.7" fill="#121212"></circle>`
    +`<circle cx="46.8" cy="61.7" r="1.05" fill="#FFFFFF"></circle><circle cx="62.8" cy="61.7" r="1.05" fill="#FFFFFF"></circle></g></g>`;
}
// 솔리오: 가운데 (cx, cy), 반지름 r, 그림자 높이 floor
function wjSolioSvg(id,cx,cy,r,floor){
  const f=n=>+n.toFixed(2),k=r/23,ex=6.6*k,ey=cy+1.6*k,lw=f(3.4*k);
  return `<ellipse class="ws-s-shadow" cx="${cx}" cy="${floor}" rx="${f(r*.72)}" ry="${f(Math.max(2.2,3.2*k))}" fill="#2A1E00" fill-opacity=".16"></ellipse>`
    +`<g class="ws-s-wrap"><circle class="ws-s-rim-ring" cx="${cx}" cy="${cy}" r="${f(r+.7)}" fill="none" stroke="#FFF6E5" stroke-width="1" stroke-opacity="0"></circle>`
    +`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}solio-g)"></circle>`
    +`<ellipse cx="${f(cx-r*.38)}" cy="${f(cy-r*.46)}" rx="${f(r*.4)}" ry="${f(r*.24)}" transform="rotate(-32 ${f(cx-r*.38)} ${f(cy-r*.46)})" fill="url(#${id}solio-rim)"></ellipse>`
    +`<g class="ws-s-eyes"><g class="ws-s-blink"><circle cx="${f(cx-ex)}" cy="${f(ey)}" r="${f(4.6*k)}" fill="url(#${id}eye-glow)"></circle><circle cx="${f(cx+ex)}" cy="${f(ey)}" r="${f(4.6*k)}" fill="url(#${id}eye-glow)"></circle>`
    +`<ellipse cx="${f(cx-ex)}" cy="${f(ey)}" rx="${f(2.4*k)}" ry="${f(3.1*k)}" fill="#FFF6E5"></ellipse><ellipse cx="${f(cx+ex)}" cy="${f(ey)}" rx="${f(2.4*k)}" ry="${f(3.1*k)}" fill="#FFF6E5"></ellipse></g>`
    +`<path class="ws-s-lids" d="M${f(cx-ex-lw)} ${f(ey+.6*k)}h${f(lw*2)}M${f(cx+ex-lw)} ${f(ey+.6*k)}h${f(lw*2)}" fill="none" stroke="#FFF6E5" stroke-width="${f(2*k)}" stroke-linecap="round" opacity="0"></path></g></g>`;
}
function wjCharDefs(id){
  return `<defs><linearGradient id="${id}mongle-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F28973"></stop><stop offset=".55" stop-color="#E66E56"></stop><stop offset="1" stop-color="#C24E3A"></stop></linearGradient>`
    +`<radialGradient id="${id}mongle-hi" cx="38%" cy="30%" r="62%"><stop offset="0" stop-color="#FFE9DF" stop-opacity=".34"></stop><stop offset=".6" stop-color="#FFE9DF" stop-opacity="0"></stop><stop offset="1" stop-color="#7A2A1C" stop-opacity=".16"></stop></radialGradient>`
    +`<radialGradient id="${id}solio-g" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#48474D"></stop><stop offset=".55" stop-color="#1E1E22"></stop><stop offset="1" stop-color="#0E0E11"></stop></radialGradient>`
    +`<radialGradient id="${id}solio-rim" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFFAF2" stop-opacity=".22"></stop><stop offset="1" stop-color="#FFFAF2" stop-opacity="0"></stop></radialGradient>`
    +`<radialGradient id="${id}eye-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF6E5" stop-opacity=".38"></stop><stop offset="1" stop-color="#FFF6E5" stop-opacity="0"></stop></radialGradient></defs>`;
}
// 둘 사이 호를 따라 숨 쉬는 산호 · 크림 점 셋
const WJ_SPARKS='<g class="ws-duo-sparks"><circle cx="90" cy="54" r="1.9" fill="#F0806A"></circle><circle cx="97.5" cy="46" r="1.5" fill="#F0E8DA"></circle><circle cx="105" cy="40.5" r="1.7" fill="#F0806A"></circle></g>';
// actor: solio · mongle · duo, mood: scan · curious · happy · calm · shy. 돌려주는 글은 브라우저가 innerHTML로 다시 적어도 글자 그대로 같다(닫는 태그를 모두 적는다)
function wjCharSvg(actor,mood){
  const who=WJ_ACTORS.includes(actor)?actor:'solio',how=WJ_MOODS.includes(mood)?mood:'calm';
  const id=`ws-c${++wjMotionSeq}-`;
  let box='0 0 64 64',body='';
  if(who==='mongle'){box='18 26 76 80';body=wjMongleSvg(id);}
  else if(who==='duo'){box='0 0 180 108';body=wjMongleSvg(id)+WJ_SPARKS+wjSolioSvg(id,126,44,23,99.5);}
  else body=wjSolioSvg(id,32,27,20,58.5);
  return `<span class="ws-motion-stage" data-actor="${who}" data-mood="${how}" aria-hidden="true"><svg class="ws-char-svg" viewBox="${box}" aria-hidden="true" focusable="false">${wjCharDefs(id)}${body}</svg></span>`;
}

// ── 기다리는 자리 자동 승격: 이미 있는 대기 · 불러오기 · 연결 확인 글 앞에 몽글 · 솔리오를 끼운다(글과 role="status"는 그대로) ──
// size: stage(카드 · 섹션 가운데), inline(상태 줄 앞 작은 아이콘), boot(입구 · 연결 확인 카드 위 듀오)
const WJ_WAIT_TEXT=/(?:불러오고\s*있|불러오는\s*중|확인하고\s*있|확인하는\s*중|준비하고\s*있|준비\s*중|읽고\s*있|읽는\s*중)/;
const WJ_WAIT_SKIP=/못했|실패|오류|다시\s*(?:시도|불러|확인)/;
const wjIsWaitText=text=>{const s=String(text||'');return WJ_WAIT_TEXT.test(s)&&!WJ_WAIT_SKIP.test(s);};
const WJ_WAIT=[
  {sel:'.loading-panel',actor:'solio',mood:'scan',size:'stage',line:true},
  {sel:'.wr-loading,.mt-loading',actor:'mongle',mood:'curious',size:'stage'},
  {sel:'.hub-loading,.crm-empty[role="status"],.grants-feedback[role="status"],.community-feedback[role="status"],.directory-feedback[role="status"],.admin-status-box.is-loading,.next-status[role="status"]',actor:'solio',mood:'scan',size:'inline',text:true},
  {sel:'#app.boot-shell .initial-loading,.synk-id-mask-note',actor:'duo',mood:'calm',size:'boot'},
];
function wjEnhanceWaitStates(root){
  const host=root||(wjHas?document:null);
  if(!host||typeof host.querySelectorAll!=='function')return 0;
  let added=0;
  for(const rule of WJ_WAIT){
    for(const el of host.querySelectorAll(rule.sel)){
      const existing=el.querySelector?.('.ws-motion-stage')||null;
      if(rule.text&&!wjIsWaitText(el.textContent)){
        if(existing){existing.remove?.();if(el.dataset)delete el.dataset.wjMotion;}
        continue;
      }
      if(existing)continue;
      const art=wjCharSvg(rule.actor,rule.mood).replace('class="ws-motion-stage"',`class="ws-motion-stage" data-size="${rule.size}"`);
      const line=rule.line?el.querySelector?.(':scope>.loading-line'):null;
      if(line)line.insertAdjacentHTML('beforebegin',art);else el.insertAdjacentHTML('afterbegin',art);
      if(el.dataset)el.dataset.wjMotion='1';
      added++;
    }
  }
  return added;
}

// ── 로그인 사원증의 솔리오: 입력칸을 따라 보고, 비밀번호 칸에서는 두 눈을 짧은 가로선으로 감아 시선을 피한다 ──
const wjIsField=node=>Boolean(node)&&/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName||'')&&!/^(hidden|checkbox|radio|submit|button)$/i.test(node.type||'');
const wjIsSecret=node=>wjIsField(node)&&String(node.type||'').toLowerCase()==='password';
function wjAuthPose(card,pose){
  const solio=card?.querySelector?.('.ws-auth-solio');if(!solio)return '';
  const busy=Boolean(card.querySelector?.('button[type="submit"]:disabled'));
  const next=busy?'scan':pose;
  if(solio.dataset.pose!==next)solio.dataset.pose=next;
  return next;
}
function wjAuthSyncFocus(card){
  const a=card?.ownerDocument?.activeElement;
  return wjAuthPose(card,wjIsField(a)&&card.contains?.(a)?(wjIsSecret(a)?'shy':'look'):'idle');
}
function wjEnhanceAuth(root){
  const host=root||(wjHas?document:null);
  if(!host||typeof host.querySelectorAll!=='function')return 0;
  let added=0;
  for(const card of host.querySelectorAll('.auth-layout .auth-form-card')){
    const head=card.querySelector('.auth-card-head');
    if(head&&!card.querySelector('.ws-auth-solio')){
      head.insertAdjacentHTML('afterbegin',`<span class="ws-auth-solio" data-pose="idle" aria-hidden="true">${wjCharSvg('solio','calm')}</span>`);
      added++;
    }
    if(!card._wjAuth){
      card._wjAuth=true;
      card.addEventListener('focusin',event=>{const t=event.target;if(wjIsField(t))wjAuthPose(card,wjIsSecret(t)?'shy':'look');});
      card.addEventListener('focusout',event=>{const next=event.relatedTarget;if(wjIsField(next)&&card.contains?.(next))return;wjAuthPose(card,'idle');});
      card.addEventListener('submit',()=>{
        const solio=card.querySelector('.ws-auth-solio');if(solio)solio.dataset.pose='scan';
        // 인라인 검증 실패로 단추가 잠기지 않으면 다음 프레임에 현재 초점 자세로 되돌린다(Fable F4)
        const sync=()=>{if(!card.querySelector?.('button[type="submit"]:disabled'))wjAuthSyncFocus(card);};
        if(typeof requestAnimationFrame==='function')requestAnimationFrame(sync);else if(typeof setTimeout==='function')setTimeout(sync,0);
      });
      // 보내는 동안 단추가 잠기고 풀리는 것만 본다
      if(typeof MutationObserver==='function'){
        new MutationObserver(()=>{if(card.querySelector('.ws-auth-solio'))wjAuthSyncFocus(card);}).observe(card,{subtree:true,attributes:true,attributeFilter:['disabled']});
      }
    }
    wjAuthSyncFocus(card);
  }
  return added;
}

// ── 상단 초슬림 진행 띠: 화면 안에 기다리는 표시가 하나라도 보이면 켜고, 모두 사라지면 옅게 끈다(fetch는 건드리지 않고 DOM만 본다) ──
const WJ_BUSY='.loading-panel,.wr-loading,.hub-loading,.mt-loading,.admin-status-box.is-loading,[aria-busy="true"]';
const wjShown=node=>Boolean(node)&&(node.offsetParent!==null||(typeof node.getClientRects==='function'&&node.getClientRects().length>0));
let wjTopBarRaf=0,wjTopBarBusy=false;
function wjTopProgress(){
  if(!wjHas)return;
  const shell=document.querySelector('.app-shell.synk-workspace');if(!shell)return;
  let busy=false;
  for(const node of document.querySelectorAll(`#app ${WJ_BUSY.split(',').join(',#app ')},#overlay .loading-panel`))if(wjShown(node)){busy=true;break;}
  if(!busy)for(const node of document.querySelectorAll('#app .next-status[role="status"]'))if(wjShown(node)&&wjIsWaitText(node.textContent)){busy=true;break;}
  wjTopBarBusy=busy;
  if(wjTopBarRaf&&typeof cancelAnimationFrame==='function'){cancelAnimationFrame(wjTopBarRaf);wjTopBarRaf=0;}
  let bar=shell.querySelector(':scope>.wj-top-bar');
  if(!bar){if(!busy)return;bar=document.createElement('div');bar.className='wj-top-bar ws-top-progress';bar.setAttribute('aria-hidden','true');bar.dataset.on='0';shell.prepend(bar);}
  const on=busy?'1':'0';
  if(bar.dataset.on!==on){
    if(busy&&typeof requestAnimationFrame==='function'){wjTopBarRaf=requestAnimationFrame(()=>{wjTopBarRaf=0;if(wjTopBarBusy&&bar.isConnected!==false)bar.dataset.on='1';});}
    else bar.dataset.on=on;
  }
}

// ── 화면 전환: 다른 화면으로 옮겼을 때만 본문이 한 번 옅게 들어선다(같은 화면의 폴링 다시 그리기에서는 깜빡이지 않는다) ──
let wjViewKey=null;
function wjViewEnter(shell){
  const main=shell?.querySelector('.workspace-main');if(!main)return;
  const sub=shell.querySelector('.ws-subnav-tab[aria-current="page"]');
  const key=[shell.dataset.view||'',shell.dataset.homeSection||'',sub?wjTargetKey(sub):''].join('|');
  const moved=wjViewKey!==null&&key!==wjViewKey;wjViewKey=key;
  if(!moved||wjReduced())return;
  main.classList.remove('ws-view-enter');void main.offsetWidth;main.classList.add('ws-view-enter');
  main.addEventListener('animationend',()=>main.classList.remove('ws-view-enter'),{once:true});
}

// ── 지켜보기: #app · #overlay · body에 새로 그려진 기다리는 자리만 한 프레임에 한 번 모아 맞춘다 ──
// 이미 승격한 자리(data-wj-motion, .ws-motion-stage)는 건너뛰므로 끼워 넣기가 다시 지켜보기를 부르지 않는다.
let wjWaitRaf=0;
function wjWaitTick(){
  wjWaitRaf=0;
  wjEnhanceWaitStates(document);wjEnhanceAuth(document);wjTopProgress();
}
function wjOnMutate(records){
  // 열린 창 안을 새 창으로 갈아 끼울 때(불러오는 창 → 내용 창)는 등장 움직임을 다시 쓰지 않는다
  for(const record of records){
    if(record.target?.id!=='overlay'||!record.addedNodes.length||!record.removedNodes.length)continue;
    const had=[...record.removedNodes].some(node=>node.classList?.contains('modal-backdrop'));
    if(had)for(const node of record.addedNodes)if(node.classList?.contains('modal-backdrop'))node.dataset.wjSwap='1';
  }
  if(wjWaitRaf||typeof requestAnimationFrame!=='function')return;
  wjWaitRaf=requestAnimationFrame(wjWaitTick);
}
function wjWatchWaits(){
  if(!wjHas||typeof MutationObserver!=='function'||!document.body)return;
  new MutationObserver(wjOnMutate).observe(document.body,{childList:true,subtree:true});
  wjWaitTick();
}

// ── 화면을 새로 그린 뒤(workspace.js의 syncWorkspaceToolsDrawer 끝에서 부른다) ──
function wjAfterRender(){
  if(!wjHas)return;
  wjSprings();wjBind();
  const shell=document.querySelector('.app-shell.synk-workspace');if(!shell)return;
  wjPillsSync(shell);
  wjFootSync(shell);
  wjDockReveal();wjDockEdge();
  wjViewEnter(shell);wjEnhanceWaitStates(shell);wjTopProgress();
  const office=document.getElementById('ws-office');
  if(office&&!office._wj&&typeof workspaceTurnModel==='function'){
    let model=null;try{model=workspaceTurnModel();}catch{}
    if(model){wjTurnSeen(model);wjOfficePaint(model);}
  }else if(office)wjOfficeLayout();
}

if(wjHas){wjSprings();wjBind();}
