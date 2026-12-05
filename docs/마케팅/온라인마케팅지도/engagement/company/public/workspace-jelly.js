'use strict';
// 워크스페이스 젤리 유리의 움직임(2026-12-05 유호님 「네, 옮겨 주세요」, 시안 docs/디자인/워크스페이스_젤리글래스_20261204의 앱.js).
// 그릴 글은 workspace.js(독, 아래 탭, 하위 메뉴)와 marin-home.js(사무실 카드 묶음, 방 선반)가 만들고, 이 파일은 자리와 움직임만 맡는다.
//  - 고른 메뉴 밑의 젤리 알약: 화면을 옮기면 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다(독은 세로, 아래 탭과 하위 메뉴는 가로).
//  - 사무실 카드 묶음: 맨 앞 카드를 넘기면 그 카드가 젤리처럼 한 번 눌렸다가 아래로 빠지고, 회사 색 구슬이 끝낸 카드 줄로 날아가 녹아 붙는다.
//    뒤 카드는 스프링으로 한 칸씩 앞에 선다. 큰 장수는 바뀐 자리만 옅게 미끄러져 바뀐다.
//  - 방 오브제: 방을 고르거나 그 방의 마지막 카드를 넘기면 제 일을 한 번 하고, 일을 마친 모습으로 남는다.
// 보안 정책(CSP)이 style 속성 글을 막으므로 el.style.setProperty와 data-* 만 쓴다. 움직임 줄이기를 켠 기기는 모두 끝 모습으로 바로 옮긴다.
// 전역 이름은 모두 wj로 시작한다(같은 쪽의 다른 스크립트와 겹치지 않게). marin-home.js는 typeof로 이 파일의 함수가 있을 때만 부른다.

const WJ_BACK=3; // 맨 앞 카드 뒤로 머리만 보이는 카드 수(marin-home.js의 WS_DECK_BACK과 같다)
const WJ_ROOMS=['lab','shift','pulse','path','lounge','desk'];
const WJ_DONE_MAX=40;
const WJ_DONE_WINDOW=120000; // 단추를 누른 뒤 2분 안에 순서에서 빠진 카드만 「끝낸 카드」로 센다
const WJ_PLAY_MS=2850; // 방 오브제가 제 일을 하는 길이(한 번만 도는 WebP)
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
const wjJust=new Set(); // 이번 그리기에서 막 끝낸 카드(넘기는 움직임과 방 오브제의 일을 한 번만 쓴다)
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

// ── 방 선반 ──
function wjRoomsPaint(model,parts,anim){
  const root=document.getElementById('ws-office');if(!root||typeof WS_ROOMS==='undefined')return;
  root.querySelector('.wj-shelf')?.classList.toggle('is-picked',Boolean(parts.room));
  const justRooms=new Set([...wjJust].map(wjDoneRoomOf).filter(Boolean));
  for(const btn of root.querySelectorAll('#ws-office-rooms .wj-room')){
    const room=WS_ROOMS.find(entry=>entry.id===btn.dataset.room);if(!room)continue;
    const enabled=typeof wsRoomEnabled==='function'?wsRoomEnabled(room):!btn.disabled;
    const n=enabled&&typeof wsRoomCount==='function'?wsRoomCount(model,room.id):0,selected=parts.room===room.id,was=btn._wjN;
    // 아직 받는 중이거나 못 받은 방은 장수를 비우고 쉬는 모습 그대로 둔다(0이라는 뜻이 아니다)
    const wait=enabled&&typeof wsRoomWait==='function'?wsRoomWait(model,room,enabled):'';
    btn._wjN=n;btn._wjWait=Boolean(wait);
    btn.disabled=!enabled;btn.setAttribute('aria-pressed',String(selected));btn.classList.toggle('is-sel',selected);
    if(typeof wsRoomLabel==='function'){const label=wsRoomLabel(room,enabled,n,wait);if(btn.getAttribute('aria-label')!==label)btn.setAttribute('aria-label',label);}
    const count=btn.querySelector('.wj-lb b'),text=n&&!wait?`${n}장`:'';
    if(count&&count.textContent!==text)count.textContent=text;
    if(!selected)btn._wjEnd=false;
    if(btn.dataset.play==='play'||btn._wjLoading)continue;
    if(anim&&enabled&&!wait&&was>0&&!n&&justRooms.has(room.id)){wjPlay(btn);continue;}
    btn.dataset.play=enabled&&!wait&&(!n||btn._wjEnd)?'end':'rest';
  }
}
const wjStays=btn=>btn.classList.contains('is-sel')||(!btn.disabled&&!btn._wjN&&!btn._wjWait);
const wjPlayCache=new Map();
function wjPlayBlob(room){
  const night=typeof wsNight==='function'&&wsNight(),url=`/ws-jelly/${room}-play${night?'-n':''}.webp`;
  if(!wjPlayCache.has(url)){
    const get=address=>typeof fetch==='function'?fetch(address,{credentials:'same-origin'}).then(res=>res.ok?res.blob():null).catch(()=>null):Promise.resolve(null);
    wjPlayCache.set(url,get(url).then(blob=>blob||(night?get(`/ws-jelly/${room}-play.webp`):null)));
  }
  return wjPlayCache.get(url);
}
// 한 번만 도는 WebP는 주소가 바뀌어야 첫 장부터 다시 돈다. 한 번 받은 그림에서 새 주소(blob:)를 만들어 다시 받지 않는다
function wjPlay(btn){
  const obj=btn.querySelector('.wj-obj');if(!obj)return;
  const token=btn._wjToken=(btn._wjToken||0)+1;
  clearTimeout(btn._wjEndT);
  if(wjReduced()){btn._wjLoading=false;btn._wjEnd=btn.classList.contains('is-sel');btn.dataset.play=wjStays(btn)?'end':'rest';return;}
  btn._wjLoading=true;
  wjPlayBlob(btn.dataset.room).then(blob=>{
    if(btn._wjToken!==token||!btn.isConnected)return;
    if(!blob||typeof URL==='undefined'||typeof URL.createObjectURL!=='function'){wjSquash(btn,token);return;}
    let img=obj.querySelector('img.wj-anim');
    if(!img){img=document.createElement('img');img.className='wj-anim';img.alt='';img.decoding='async';img.draggable=false;obj.appendChild(img);}
    const src=URL.createObjectURL(blob);
    img.onload=()=>{
      if(btn._wjToken!==token)return;
      btn._wjLoading=false;btn.dataset.play='play';
      btn._wjEndT=setTimeout(()=>{if(btn._wjToken!==token)return;btn._wjEnd=btn.classList.contains('is-sel');btn.dataset.play=wjStays(btn)?'end':'rest';},WJ_PLAY_MS);
    };
    img.onerror=()=>{if(btn._wjToken===token)wjSquash(btn,token);};
    if(img._wjSrc)URL.revokeObjectURL(img._wjSrc);
    img._wjSrc=src;img.src=src;
  });
}
function wjSquash(btn,token){
  btn._wjLoading=false;
  const obj=btn.querySelector('.wj-obj');
  if(wjCanAnimate(obj))obj.animate([{transform:'none'},{transform:'scale(1.06,.9)',offset:.25},{transform:'scale(.97,1.05)',offset:.55},{transform:'none'}],{duration:720,easing:'ease-out'});
  btn._wjEndT=setTimeout(()=>{if(btn._wjToken!==token)return;btn._wjEnd=btn.classList.contains('is-sel');btn.dataset.play=wjStays(btn)?'end':'rest';},300);
}
function wjPlayStop(btn){
  btn._wjToken=(btn._wjToken||0)+1;btn._wjLoading=false;btn._wjEnd=false;clearTimeout(btn._wjEndT);
  btn.dataset.play=!btn.disabled&&!btn._wjN&&!btn._wjWait?'end':'rest';
}
function wjNoteClose(){if(typeof workspaceInbox!=='undefined'){workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';}}
function wjRoomPick(btn){
  if(btn.disabled||typeof wsOffice==='undefined'||!WJ_ROOMS.includes(btn.dataset.room))return;
  const id=btn.dataset.room,next=wsOffice.room===id?'':id;
  wsOffice.room=next;wsOffice.pin='';wjNoteClose();
  for(const other of document.querySelectorAll('#ws-office-rooms .wj-room'))if(other!==btn&&(other.dataset.play==='play'||other._wjLoading||other._wjEnd))wjPlayStop(other);
  if(next){btn._wjEnd=false;btn.classList.add('is-sel');wjPlay(btn);}else wjPlayStop(btn);
  workspaceTurnPaint();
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
  // 밤 그림이 아직 없으면 낮 그림으로 둔다
  for(const img of root.querySelectorAll('.wj-room img'))img.addEventListener('error',()=>{const src=img.getAttribute('src')||'';if(/-n\.webp$/.test(src))img.setAttribute('src',src.replace(/-n\.webp$/,'.webp'));});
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
  const objects=[...document.querySelectorAll('#ws-office .wj-obj')].map(node=>{const rect=node.getBoundingClientRect();return rect.top+rect.height*.2;}).filter(Number.isFinite);
  const free=(objects.length?Math.min(...objects):innerHeight)-box.bottom;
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

// ── 바탕이 밤으로 바뀌거나 밤에서 돌아오면 그림자 색이 맞는 선반 그림으로 갈아 끼운다 ──
function wjOnTheme(){
  if(typeof wsRoomSrc!=='function')return;
  for(const btn of document.querySelectorAll('#ws-office-rooms .wj-room')){
    for(const img of btn.querySelectorAll('img.wj-rest,img.wj-end')){
      const src=wsRoomSrc(btn.dataset.room,img.classList.contains('wj-rest')?'rest':'end');
      if(img.getAttribute('src')!==src)img.setAttribute('src',src);
    }
  }
}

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
    for(const btn of document.querySelectorAll('#ws-office-rooms .wj-room'))if(btn.classList.contains('is-sel'))wjPlayStop(btn);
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
}

// ── 화면을 새로 그린 뒤(workspace.js의 syncWorkspaceToolsDrawer 끝에서 부른다) ──
function wjAfterRender(){
  if(!wjHas)return;
  wjSprings();wjBind();
  const shell=document.querySelector('.app-shell.synk-workspace');if(!shell)return;
  wjPillsSync(shell);
  wjFootSync(shell);
  wjDockReveal();wjDockEdge();
  const office=document.getElementById('ws-office');
  if(office&&!office._wj&&typeof workspaceTurnModel==='function'){
    let model=null;try{model=workspaceTurnModel();}catch{}
    if(model){wjTurnSeen(model);wjOfficePaint(model);}
  }else if(office)wjOfficeLayout();
}

if(wjHas){wjSprings();wjBind();}
