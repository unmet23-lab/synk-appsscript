// PULSE 손끝 한 곳(2026-12-24, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 6절).
// 누르는 모든 것이 같은 물리를 따른다: 닿는 순간 들어가고, 놓으면 한 번 넘었다 돌아오고, 끌면 손을 그대로 따라오고, 놓는 속도를 이어받아 멈춘다.
// 얼마나 들어가고 얼마나 무른지는 film.css의 --press · --spring이 정한다(모듈은 계산과 움직임만). 단추마다 따로 붙이지 않고 문서 한 곳에서 듣는다.
// CSP(style-src 'self') 안에서 돌도록 CSSOM과 Web Animations만 쓴다. 자리 잡는 데 쓰는 transform은 건드리지 않고 scale 속성만 움직인다.
import {reduced} from './motion.mjs';

// 창이 열리면 브라우저가 첫 단추에 초점을 준다. 아이폰은 거기에 테두리까지 그려, 고르지 않은 「다시 살펴보기」가 이미 골라진 것처럼 보였다(가상 아이폰에서 본 것, 12-26).
// 첫 자리가 단추면 제목부터 받게 한다. 화면을 읽어 주는 기능도 제목부터 읽는다. 적는 칸이 첫 자리인 창은 그대로 바로 쓰시게 둔다.
export function titleFirst(dialog){
  if(dialog.querySelector('[autofocus]'))return false;
  const first=dialog.querySelector('input:not([type="hidden"]),textarea,select,button,a[href],summary'),title=dialog.querySelector('#dialog-title');
  if(!title||!first?.matches('button,a,summary'))return false;
  title.setAttribute('tabindex','-1');title.setAttribute('autofocus','');return true;
}

// 글 칸으로 데려가 바로 쓰시게 한다. show를 주면 그 마디부터 보이게 옮긴다.
// 화면 자판이 뜨는 기기에서는 「화면은 그대로」(preventScroll)를 주지 않는다. 주면 아이폰이 자판을 올리고도 칸을 자판 밑에 그대로 둔다(가상 아이폰에서 「내 광고 방」의 메일 칸과 「코드 받기」가 통째로 덮였다, 12-26).
// 기기는 자판이 뜰 때 칸의 자리를 한 번 재므로, 그때는 show도 미끄러뜨리지 않고 바로 옮긴다. 체크 칸처럼 자판이 뜨지 않는 칸은 어느 기기에서나 보던 자리를 지킨다.
// 그런데 아이폰은 방금 옮긴 만큼을 모른 채 옛 자리로 재기도 한다. 글 콘티의 빈 칸이 보이는 줄 알고 자판 뒤에 두었다(가상 아이폰 iOS 27, 12-26). 문서째 넘어가는 화면에서는 자판이 올라와도 남는 위쪽 절반 안에 칸을 먼저 세운다.
export const keysRise=field=>!!field?.matches?.('textarea,input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button])')&&!!globalThis.matchMedia?.('(pointer:coarse)').matches;
export function writeIn(field,{show=null,block='center',smooth=false}={}){
  const rise=keysRise(field);
  show?.scrollIntoView?.({block,behavior:rise?'instant':smooth&&!reduced()?'smooth':'auto'});
  if(rise&&show&&!ownBox(field)){const page=document.scrollingElement,over=field.getBoundingClientRect().bottom-page.clientHeight*.45;if(over>0)page.scrollBy({top:over,behavior:'instant'});}
  if(rise)field.focus();else field?.focus({preventScroll:true});
}

// 따로 넘어가는 통(의뢰서, 보내기 창, 의견을 모아 보내는 판)의 아래 끝에 걸친 글 칸은 글자판이 올라오면 글자 아래가 잘린 채 남았다. 아이폰은 화면을 끝까지 밀어도 통 안은 넘기지 않고,
// 앱 안 브라우저(웹뷰)는 창 자체가 줄어 통의 끝이 칸 위로 올라온다(가상 아이폰 SE와 가상 안드로이드, 12-26). 글 칸에 들어설 때와 창 크기가 바뀔 때, 통의 아래 끝에서 조금 떨어질 만큼만 올린다.
// 칸과 통을 서로 견주어 재므로 화면이 밀린 아이폰에서도 맞다. 통보다 큰 칸은 머리가 가려지지 않는 데까지만 올리고, 문서째 넘어가는 화면은 브라우저가 스스로 올리니 두고 본다.
const LIFT=24;
// 칸을 담고 따로 넘어가는 가장 가까운 통. 문서째 넘어가는 화면이면 없다.
const ownBox=field=>{let box=field.parentElement;while(box&&!(box.scrollHeight>box.clientHeight+1&&/auto|scroll/.test(getComputedStyle(box).overflowY)))box=box.parentElement;return box===document.scrollingElement?null:box;};
export function liftField(field=document.activeElement){
  const box=keysRise(field)&&ownBox(field);if(!box)return;
  const own=field.getBoundingClientRect(),all=box.getBoundingClientRect(),by=Math.min(own.bottom+LIFT-all.bottom,own.top-all.top);
  if(by>0)box.scrollTop+=by;
}

// 아이폰은 자판 때문에 밀어 둔 화면을 되돌린 뒤에도 아래에 붙은 단추 줄을 밀렸던 만큼 위에 그려 둔다. 줄이 떠 있고 그 아래로 본문이 비치며, 손가락으로 넘겨야 제자리로 온다(가상 아이폰 iOS 18, 26, 27, 12-26).
// 자판이 내려가면 문서를 1px 넘겼다 되돌려 다시 그리게 한다. 그사이 스스로 넘기셨거나 화면이 바뀌었으면 이미 풀렸으니 손대지 않는다. 화면이 밀린 적이 없으면 아무 일도 하지 않는다.
export function settleAfterKeys(view=globalThis.visualViewport,wait=350){
  let slid=false,timer=0;
  const look=()=>{
    const page=document.scrollingElement;if(!page)return;
    if(page.clientHeight-view.height*view.scale>120){clearTimeout(timer);slid||=view.offsetTop>1;return;}
    if(!slid)return;slid=false;clearTimeout(timer);const at=page.scrollTop;
    timer=setTimeout(()=>{if(Math.abs(page.scrollTop-at)>1)return;const go=top=>page.scrollTo({top,behavior:'instant'});go(at+(at+page.clientHeight<page.scrollHeight-1?1:-1));requestAnimationFrame(()=>go(at));},wait);
  };
  for(const name of ['resize','scroll'])view?.addEventListener?.(name,look);
}

// 화면 끝에 붙어 잠깐 뜨는 알림을 지금 보이는 곳에 세운다. 글자판을 올린 휴대폰은 화면을 밀어 적는 칸을 보여 주는데, 맨 위의 알림은 그만큼 밀려 나가고 맨 아래의 알림은 글자판에 덮인다.
// 보이는 곳의 위아래 끝을 알림에 적어 두면 모양이 그만큼 비켜 선다(--seen-top · --seen-low). 손가락으로 키워 볼 때는 따라다니지 않는다. 화면이 밀린 아이폰은 innerHeight도 줄어 있어 문서의 창 높이로 잰다.
const afloat=new Set();
const stand=box=>{const view=globalThis.visualViewport,tall=document.documentElement?.clientHeight||innerHeight,px=value=>(view.scale>1.02?0:Math.max(0,Math.round(value)))+'px';box.style.setProperty('--seen-top',px(view.offsetTop));box.style.setProperty('--seen-low',px(tall-view.offsetTop-view.height));};
const follow=()=>{for(const box of afloat)if(box.isConnected)stand(box);else afloat.delete(box);};
let following=false;
export function inSight(box){
  const view=globalThis.visualViewport;if(!view||!box)return;
  if(!following){following=true;for(const name of ['resize','scroll'])view.addEventListener(name,follow);}
  afloat.add(box);stand(box);
}

// 재질: 단단함(stiffness)과 잦아듦(damping). 하늘 방은 말랑하게 한 번 넘었다 돌아오고, 흰 룩북은 넘지 않고 바로 선다.
export const FEEL=Object.freeze({
  press:{stiffness:3600,damping:120},  // 들어갈 때: 닿자마자(약 60ms)
  soft:{stiffness:380,damping:17},     // 하늘 방을 놓을 때: 한 번만 넘었다 돌아온다
  firm:{stiffness:900,damping:60},     // 흰 룩북을 놓을 때: 넘지 않는다
  sheet:{stiffness:300,damping:34},    // 시트 · 넘기기: 던진 속도를 이어받아 미끄러져 선다
  heavy:{stiffness:64,damping:14.4},   // 문처럼 무거운 것: 천천히 끝까지
});

// 감쇠 스프링의 정확한 해. 지금 자리와 속도에서 시작하므로 움직이는 도중에 잡아도 끊기지 않는다.
export function spring({from=0,to=1,velocity=0,stiffness=380,damping=26,rest=.0005}={}){
  const w=Math.sqrt(stiffness),z=Math.min(1,damping/(2*w)),x=from-to,v=velocity;
  let at,life;
  if(z<1){
    const d=w*Math.sqrt(1-z*z),b=(v+z*w*x)/d,size=Math.hypot(x,b);
    at=t=>{const e=Math.exp(-z*w*t),c=Math.cos(d*t),s=Math.sin(d*t),y=x*c+b*s;return {x:to+e*y,v:e*(d*(b*c-x*s)-z*w*y)};};
    life=size>rest?Math.log(size/rest)/(z*w):0;
  }else{
    const b=v+w*x;
    at=t=>{const e=Math.exp(-w*t),y=x+b*t;return {x:to+e*y,v:e*(b-w*y)};};
    life=0;for(let t=0;t<4;t+=1/60){const now=at(t);if(Math.abs(now.x-to)>rest||Math.abs(now.v)>rest*w)life=t+1/60;}
  }
  return {at,duration:Math.min(3,Math.max(0,life))};
}

// 끝을 넘겨 끌 때의 저항: 멀리 끌수록 덜 따라온다. 부호를 지킨다.
export const rubber=(distance,power=.7)=>Math.sign(distance)*Math.pow(Math.abs(distance),power);
// 놓은 속도로 어디까지 미끄러질지(px, px/s). 화면 스크롤과 같은 잦아듦이다.
export const project=(velocity,rate=.994)=>velocity/1000*rate/(1-rate);
export const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));

// 손의 속도(px/s): 마지막 0.1초만 본다. 멈췄다 놓으면 0이다.
export function pace(span=100){
  let list=[];
  return {
    add(value,at){list.push({value,at});while(list.length>2&&at-list[0].at>span)list.shift();},
    velocity(at){const last=list.at(-1),first=list.find(item=>last&&last.at-item.at<=span);if(!last||!first||last===first||at-last.at>60)return 0;return (last.value-first.value)/Math.max(1,last.at-first.at)*1000;},
    clear(){list=[];},
  };
}

// 한 요소의 한 값(배율, 자리, 각도 …)을 맡는다. hold는 손을 그대로 따라가고, to는 지금 자리와 속도에서 스프링으로 간다.
// paint(값)은 스타일 묶음을 돌려준다. rest를 주면 그 값에 섰을 때 붙였던 스타일을 지워 다음 그리기에 남기지 않는다.
export function mover(el,paint,{value=0,feel=FEEL.soft,rest,settle=.0005}={}){
  let x=value,run=null;
  const keys=Object.keys(paint(value));
  const wear=now=>{const look=paint(now);for(const key of keys)el.style[key]=look[key];};
  const bare=()=>{for(const key of keys)el.style[key]='';};
  const now=()=>{if(!run)return {x,v:0};const time=Number(run.animation.currentTime);return run.motion.at((Number.isFinite(time)?time:0)/1000);};
  const drop=()=>{const last=now();if(run){const {animation}=run;run=null;animation.cancel();}return last;};
  return {
    get value(){return now().x;},
    get moving(){return !!run;},
    hold(next){drop();x=next;wear(x);},
    to(next,{velocity,feel:how=feel,settle:near=settle}={}){
      const last=drop();x=next;
      if(next===rest)bare();else wear(next);
      if(!el.animate||reduced()||!el.isConnected)return Promise.resolve(true);
      const motion=spring({from:last.x,to:next,velocity:velocity??last.v,rest:near,...how});
      if(motion.duration<=0)return Promise.resolve(true);
      const count=Math.max(2,Math.ceil(motion.duration*60)),frames=Array.from({length:count+1},(_,index)=>paint(index===count?next:motion.at(motion.duration*index/count).x));
      const animation=el.animate(frames,{duration:motion.duration*1000,easing:'linear'}),mine=run={animation,motion};
      return animation.finished.then(()=>{if(run===mine)run=null;return true;},()=>false);
    },
    stop:()=>drop().x,
  };
}

// 손을 놓은 속도를 스프링에 넘길 때의 한도. 남은 거리(gap)가 받아 줄 만큼만 넘겨, 세게 튕겨도 설 자리를 지나치지 않는다(지나치면 그 너머의 그림이나 빈 문이 스쳐 보인다).
export const carry=(velocity,gap,feel=FEEL.sheet)=>{const most=Math.abs(gap)*Math.sqrt(feel.stiffness)*.9;return clamp(velocity,-most,most);};

// 진동: 안드로이드에서만 울린다(아이폰 웹에는 없다). 정하기, 보내기, 문이 풀리는 순간처럼 되돌아보지 않아도 「됐다」를 알릴 때만 쓴다.
const BUZZ=Object.freeze({tick:8,set:14,done:[10,45,16]});
export function buzz(kind='tick'){try{globalThis.navigator?.vibrate?.(BUZZ[kind]??BUZZ.tick);}catch{}}

const PRESS='button,[role="button"],[role="tab"],[role="radio"],summary,a[href],label[data-touch],[data-touch]';
const off=el=>el.disabled||el.getAttribute('aria-disabled')==='true';
const read=(style,name,fallback)=>{const value=Number.parseFloat(style.getPropertyValue(name));return Number.isFinite(value)?value:fallback;};
// 크기와 상관없이 한쪽이 depth(px)만큼 들어간다. 작은 단추가 찌그러지지 않게, 큰 판이 안 눌린 듯 보이지 않게 끝을 둔다.
export const sunk=(width,depth)=>width>0&&depth>0?clamp(1-2*depth/width,.9,.994):1;
// 누른 것이 다시 그려졌을 때 같은 단추를 찾는 이름표.
const sign=el=>el.tagName+[...el.attributes].filter(item=>/^(data-|id$|name$|type$|value$|href$|for$)/.test(item.name)&&item.name!=='data-down').map(item=>` ${item.name}=${item.value}`).sort().join('');
const LINGER=90; // 톡 두드려도 들어간 것이 보이는 시간(ms)

export function bindTouch(doc=document){
  if(doc.documentElement.dataset.touchBound!==undefined)return;doc.documentElement.dataset.touchBound='';
  const movers=new WeakMap();let held=null;
  const moverOf=el=>{let one=movers.get(el);if(!one){one=mover(el,scale=>({scale:String(scale)}),{value:1,rest:1});movers.set(el,one);}return one;};
  const sink=one=>{
    if(one.down||!one.el.isConnected)return;one.down=true;one.at=performance.now();one.el.setAttribute('data-down','');
    if(one.scale<1)void moverOf(one.el).to(one.scale,{feel:FEEL.press});
  };
  const lift=one=>{
    if(!one.down)return;one.down=false;one.el.removeAttribute('data-down');
    if(one.scale<1)void moverOf(one.el).to(1,{feel:one.feel});
  };
  const start=(el,point,wait)=>{
    const style=getComputedStyle(el),scale=sunk(el.offsetWidth||el.getBoundingClientRect().width,read(style,'--press',0)),[stiffness,damping]=style.getPropertyValue('--spring').trim().split(/\s+/).map(Number);
    held={el,scale,point,name:sign(el),down:false,at:0,feel:stiffness>0&&damping>0?{stiffness,damping}:FEEL.soft,timer:0};
    const one=held;if(wait>0)one.timer=setTimeout(()=>{one.timer=0;sink(one);},wait);else sink(one);
  };
  // 놓기: 톡 두드린 짧은 누름도 들어간 모습을 보인 뒤 돌아온다. 그사이 화면이 다시 그려졌으면 같은 단추에서 이어 돌아온다.
  const finish=(tapped=true)=>{
    const one=held;if(!one)return;held=null;
    if(one.timer){clearTimeout(one.timer);one.timer=0;if(!tapped)return;sink(one);}
    if(!one.down)return;
    if(!tapped)one.feel=FEEL.firm; // 화면을 넘기다 스친 손가락은 튀지 않고 조용히 돌아온다(받아들였다는 뜻이 아니다)
    const left=tapped?Math.max(0,LINGER-(performance.now()-one.at)):0;
    setTimeout(()=>{
      if(!one.el.isConnected){
        const next=[...doc.querySelectorAll(one.el.tagName)].find(el=>!off(el)&&sign(el)===one.name);
        if(next&&one.scale<1){const heir=moverOf(next);heir.hold(one.scale);void heir.to(1,{feel:one.feel});}
      }
      lift(one);
    },left);
  };
  doc.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.isPrimary===false)return;if(held)finish(false);
    const el=event.target?.closest?.(PRESS);if(!el||off(el))return;
    // 줄이나 카드처럼 화면을 넘기다 스치는 것은 잠깐 기다렸다 들어간다(--press-wait). 단추는 닿는 순간이다.
    start(el,{id:event.pointerId,x:event.clientX,y:event.clientY},event.pointerType==='touch'?read(getComputedStyle(el),'--press-wait',0):0);
  },{passive:true});
  doc.addEventListener('pointermove',event=>{
    const one=held;if(!one||one.point?.id!==event.pointerId)return;
    if(one.timer){if(Math.hypot(event.clientX-one.point.x,event.clientY-one.point.y)>8)finish(false);return;}
    // 손이 단추를 벗어나면 떠오르고, 돌아오면 다시 들어간다. 벗어난 채 놓으면 눌리지 않는다는 것이 미리 보인다.
    const box=one.el.getBoundingClientRect(),near=event.clientX>=box.left-14&&event.clientX<=box.right+14&&event.clientY>=box.top-14&&event.clientY<=box.bottom+14;
    if(near&&!one.down)sink(one);else if(!near&&one.down)lift(one);
  },{passive:true});
  doc.addEventListener('pointerup',event=>{if(held?.point?.id===event.pointerId)finish(true);},{passive:true});
  doc.addEventListener('pointercancel',event=>{if(held?.point?.id===event.pointerId)finish(false);},{passive:true});
  doc.addEventListener('keydown',event=>{
    if(event.repeat||held||!['Enter',' '].includes(event.key)||event.ctrlKey||event.metaKey||event.altKey)return;
    const el=event.target?.closest?.(PRESS);if(!el||el!==event.target||off(el)||event.key===' '&&el.matches('a'))return;start(el,null,0);
  });
  doc.addEventListener('keyup',()=>{if(held&&!held.point)finish(true);});
  doc.addEventListener('visibilitychange',()=>finish(false));
  doc.defaultView?.visualViewport?.addEventListener?.('resize',()=>doc.documentElement.toggleAttribute('data-zoomed',!!zoomed())); // 키운 동안에는 문과 상영도 한 손가락으로 옮겨 본다(film.css)
  globalThis.addEventListener?.('blur',()=>finish(false));
  // 아이폰 사파리는 손가락 듣개가 하나도 없으면 눌린 모습(:active)을 칠하지 않는다.
  doc.addEventListener('touchstart',()=>{},{passive:true});
}

// 두 손가락으로 화면을 키워 둔 동안. 그동안 한 손가락은 키운 화면을 옮기는 데 쓰이므로, 문과 상영의 밀기와 넘기기는 쉰다.
export const zoomed=()=>globalThis.visualViewport?.scale>1.02;

// 끌기 하나. 처음 몇 px은 방향을 보고(엄지로 화면을 넘기는 것과 가른다), 맡기로 한 뒤에만 손을 붙잡는다.
// axis 'x' · 'y', move(지나온 거리, 속도), end(지나온 거리, 속도, 취소됐나). 돌려주는 함수를 부르면 듣기를 끝낸다.
export function drag(el,{axis='y',slop=6,allow=()=>true,start=()=>{},move=()=>{},end=()=>{}}){
  const speed=pace();let one=null;
  const along=event=>axis==='x'?event.clientX:event.clientY,across=event=>axis==='x'?event.clientY:event.clientX;
  const down=event=>{
    if(one?.on||event.button!==0||event.isPrimary===false||!allow(event))return;
    one={id:event.pointerId,from:along(event),side:across(event),on:false,base:0};speed.clear();speed.add(along(event),event.timeStamp);
  };
  const go=event=>{
    if(one?.id!==event.pointerId)return;const way=along(event)-one.from,side=across(event)-one.side;
    if(!one.on){
      if(event.pointerType==='mouse'&&event.buttons===0){one=null;return;} // 붙잡기 전에 밖에서 뗀 마우스: 뗀 소식이 여기로 오지 않는다
      if(Math.abs(side)>slop&&Math.abs(side)>Math.abs(way)){one=null;return;}
      if(Math.abs(way)<slop)return;
      // 시작한 자리가 slop만큼 튀지 않게, 맡은 순간의 자리를 0으로 삼는다.
      one.on=true;one.base=way;try{el.setPointerCapture(event.pointerId);}catch{}start(event);
    }
    speed.add(along(event),event.timeStamp);move(way-one.base,speed.velocity(event.timeStamp),event);
  };
  const done=cancelled=>event=>{
    if(one?.id!==event.pointerId)return;const last=one;one=null;if(!last.on)return;
    // 끌고 난 뒤 손을 뗀 자리가 단추여도 눌린 것으로 치지 않는다.
    const swallow=click=>{click.preventDefault();click.stopPropagation();};el.addEventListener('click',swallow,{capture:true,once:true});setTimeout(()=>el.removeEventListener('click',swallow,{capture:true}),60);
    end(along(event)-last.from-last.base,cancelled?0:speed.velocity(event.timeStamp),cancelled);
  };
  const up=done(false),cancel=done(true);
  el.addEventListener('pointerdown',down);el.addEventListener('pointermove',go);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',cancel);
  return ()=>{el.removeEventListener('pointerdown',down);el.removeEventListener('pointermove',go);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',cancel);};
}

// 손으로 내려 닫기: 손잡이(grip)를 끌면 판이 따라오고, 넉넉히 내리거나(give) 빠르게 튕기면 닫힌다. 위로는 버틴다.
// veil은 뒤를 덮은 막이라 내려간 만큼 함께 옅어진다(shade가 그 모습). close는 닫는 일(상태 바꾸기)이고, 판이 화면 밖으로 나간 뒤에 부른다.
export function pullDown(panel,grip,{close,veil=null,shade=ratio=>({opacity:String(clamp(1-ratio,0,1))}),allow=()=>true,far=()=>panel.offsetHeight,give=.25}){
  const place=mover(panel,value=>({translate:`0 ${value}px`}),{value:0,rest:0,feel:FEEL.sheet,settle:.4}),dim=veil&&mover(veil,shade,{value:0,rest:0,feel:FEEL.sheet});let base=0,size=1;
  // 닫은 판은 닫힌 자리의 스타일로 돌아간다. 그 순간 옛 움직임(transition)이 다시 켜져 판이 한 번 더 내려가 보이지 않게, 자리를 먼저 굳힌다.
  const free=()=>{void panel.offsetHeight;panel.removeAttribute('data-pulling');};
  return drag(grip,{axis:'y',allow,
    start:()=>{size=Math.max(1,far());base=place.stop();dim?.stop();panel.setAttribute('data-pulling','');},
    move:way=>{const next=base+way;place.hold(next<0?rubber(next):next);dim?.hold(Math.max(0,next)/size);},
    end:async(way,velocity,cancelled)=>{
      const now=Math.max(0,base+way);
      if(cancelled||!(velocity>560&&now>14||now>size*give&&velocity>-80)){void dim?.to(0,{velocity:velocity/size});if(await place.to(0,{velocity}))free();return;}
      const speed=Math.max(velocity,600);void dim?.to(1,{velocity:speed/size});
      if(!await place.to(size+24,{velocity:speed,settle:24}))return;
      close();place.hold(0);void place.to(0);dim?.hold(0);void dim?.to(0);free();
    }});
}

// 앱은 이 파일을 부르기만 한다(app.mjs의 import 한 줄). 화면이 없는 곳(시험, 서버)에서는 아무것도 붙이지 않는다.
if(typeof document!=='undefined'){bindTouch(document);document.addEventListener?.('focusin',event=>liftField(event.target));globalThis.addEventListener?.('resize',()=>liftField());settleAfterKeys();}
