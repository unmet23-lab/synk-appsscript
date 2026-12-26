// PULSE 방향 견주기(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 6 · 7절).
// 문 안의 그림을 옆으로 밀면 다음 방향이 같은 자리에서 겹쳐 들어온다. 나란히 놓인 작은 그림 둘 대신, 큰 그림 하나를 손으로 넘기며 견준다.
// 고르는 것은 셋이 함께 움직인다: 문 안의 그림, 아래 단추의 흰 판, 주 단추의 이름. 어느 것을 만져도 나머지가 따라온다.
// 그림은 방의 장면(door-stage.mjs)에 걸린 조각을 그대로 쓴다. 견주는 동안에만 겹쳐 두고, 손을 놓아 자리를 잡으면 붙였던 스타일을 모두 지운다.
import {esc,wideOf} from './api.mjs';
import {t} from './i18n.mjs';
import {reduced} from './motion.mjs';
import {FEEL,buzz,carry,clamp,drag,project,spring,zoomed} from './touch.mjs';
import {BROAD,HOLE,sizeOf} from './door-stage.mjs';
import {doorSeen,markSeen} from './room-door.mjs';

const U=480,KEY='way:';
const FLICK=400;                                 // 이보다 빠르게(px/s) 튕기면 절반을 넘기지 않아도 넘어간다
const LAND={stiffness:150,damping:21};            // 손을 놓았을 때: 한 번에 가서 선다
const LEAN={stiffness:130,damping:20};            // 단추로 옮길 때
const PEEK={stiffness:70,damping:13},BACK={stiffness:110,damping:17}; // 처음 한 번, 옆에 다른 방향이 있다는 것을 살짝 보여 준다

// 문 자리 한 장(room-door.mjs doorSeat가 그린다). 조각의 id는 고른 뒤의 방과 같아서, 정하고 나도 그림이 끊기지 않는다.
export function wayDoor(p,options,focus){
  return {kind:'way',project:p.projectId||'',state:'direction',drift:2,cells:[],keepKey:'',pieces:options.map(o=>({id:KEY+o.id,still:o.src,say:o.sentence,name:o.name})),pick:KEY+focus,shut:'',token:'',go:'',version:'',hand:t('그림 크게 보기')};
}
// 아래 단추: 흰 판이 손을 따라 미끄러진다. 판에 걸친 글자는 판 위의 색으로 보이게 한 벌을 더 겹쳐 둔다(꾸밈이라 읽히지 않는다).
// 「추천」은 이름과 폭을 나누지 않게 그 이름표의 위 모서리에 걸친다. 이름이 한 줄에 다 들어가지 않으면(셋이면 다섯 자쯤, 둘이면 아홉 자) 두 줄로 세운다.
export function wayTabs(options,focus,label=''){
  const rec=o=>o.recommended?`<span class="sr">${esc(t('추천'))}</span>`:'',size=options.some(o=>wideOf(o.name)>(options.length>2?5.5:9))?' data-long':'';
  return `<div class="sx-way-tabs" role="group" aria-label="${esc(label||t('방향 고르기'))}" data-dp-opts data-way-tabs data-count="${options.length}"${size}>${options.map(o=>`<button type="button" data-dp-pick="${esc(o.id)}" aria-pressed="${o.id===focus?'true':'false'}"><span>${esc(o.name)}</span>${rec(o)}<span class="sr">${esc(o.sentence)}</span></button>`).join('')}<div class="sx-way-ink" aria-hidden="true">${options.map(o=>`<b><span>${esc(o.name)}</span></b>`).join('')}</div>${options.map((o,i)=>o.recommended?`<em class="sx-way-rec" data-at="${i}" aria-hidden="true">${esc(t('추천'))}</em>`:'').join('')}</div>`;
}

// 한 값(0은 첫 방향, 1은 둘째 방향)을 손과 스프링이 번갈아 맡는다. 움직이는 도중에 잡아도 그 자리와 속도에서 이어진다.
export function glider(paint,{frame=globalThis.requestAnimationFrame?.bind(globalThis),drop=globalThis.cancelAnimationFrame?.bind(globalThis)}={}){
  let x=0,v=0,goal=0,run=0,began=0,motion=null,ended=null;
  const stop=()=>{if(run)drop?.(run);run=0;motion=null;};
  const land=()=>{x=goal;v=0;stop();paint(x);const done=ended;ended=null;done?.();};
  const step=now=>{if(!began)began=now;const at=(now-began)/1000;if(at>=motion.duration){land();return;}({x,v}=motion.at(at));paint(x);run=frame(step);};
  return {
    get value(){return x;},get goal(){return goal;},get moving(){return !!run;},
    hold(next){stop();ended=null;x=goal=next;v=0;paint(x);},
    to(next,{velocity=v,feel=FEEL.sheet,end=null}={}){
      stop();goal=next;ended=end;if(reduced()||!frame){land();return;}
      motion=spring({from:x,to:next,velocity,rest:.0006,...feel});began=0;run=frame(step);
    },
    stop,
  };
}
// 한 번 쥐어서 갈 수 있는 자리: 쥔 곳의 바로 옆까지. 쥐고 있는 동안에도 같은 끝을 지켜, 보이던 방향이 손을 놓을 때 되돌아가지 않는다.
export const within=(at,from,last)=>clamp(at,Math.max(0,Math.ceil(from)-1),Math.min(last,Math.floor(from)+1));
// 손을 놓았을 때 설 자리: 튕겼으면 그쪽, 아니면 놓은 속도로 미끄러져 닿을 자리에서 가까운 쪽. 한 번에 한 칸만 간다.
// 자리(at, from)와 폭(wide, px)은 한 칸을 1로 본다. velocity는 자리가 커지는 쪽을 +로 본 손의 속도(px/s)다.
export function landing(at,from,velocity,wide,last){
  return within(Math.abs(velocity)>FLICK?(velocity>0?Math.ceil(at-.02):Math.floor(at+.02)):Math.round(at+project(velocity)/Math.max(1,wide)),from,last);
}

// 문 자리에 붙인다(film-views.mjs mountRoom이 문을 붙인 바로 뒤에 부른다). 고른 방향이 바뀌면 host에 「sx-way」 소식(detail.id)을 보낸다.
// 돌려주는 손잡이는 handle.glide에도 걸린다: to(id)는 그 방향으로 옮기고, grip(el)은 크게 보기의 손을 받는다.
export function mountWay(host,handle,{animate=true}={}){
  const {stage,spec}=handle,ids=spec.pieces.map(item=>item.id),last=ids.length-1,hand=handle.seat.querySelector('[data-gate-hand]'),tabs=host.querySelector('[data-way-tabs]');
  if(last<1||!hand)return null;
  const hole=stage.root.querySelector('.sx-gate-hole'),edge=stage.root.ownerDocument.createElement('i');edge.className='sx-way-edge';edge.hidden=true;hole.append(edge);
  const doc=stage.root.ownerDocument,timers=[],later=(run,ms)=>timers.push(setTimeout(run,ms)),quiet=()=>{while(timers.length)clearTimeout(timers.pop());};
  let now=Math.max(0,ids.indexOf(spec.pick)),dressed=false,base=0,watch=null;
  if(stage.id!==ids[now]){handle.choose(ids[now]);stage.show(ids[now]);} // 화면이 고른 방향이 기준이다

  // 지금 보이는 칸(문 안의 단위). 문 안에서는 문이 칸이고, 크게 보기에서는 가장 넓은 그림이 칸이다.
  function view(){
    if(!stage.lifted)return {left:0,top:0,width:HOLE.width,height:HOLE.height};
    const sizes=ids.map(id=>sizeOf(stage.piece(id)?.ratio)),width=Math.max(...sizes.map(size=>size.width)),height=Math.max(...sizes.map(size=>size.height));
    return {left:(HOLE.width-width)/2,top:(HOLE.height-height)/2,width,height};
  }
  const scale=()=>Math.max(.05,(stage.aim?.u||U)/U);
  // 겹쳐 두기: 첫 방향이 맨 아래에 있고, 다음 방향들이 오른쪽에서 차례로 덮는다. 경계에는 흰 선 하나가 선다.
  function dress(at){
    const box=view(),part=at-Math.floor(at),line=box.left+box.width*(1-part);dressed=true;
    ids.forEach((id,i)=>{
      const el=stage.piece(id)?.el;if(!el)return;const cover=i?clamp(at-(i-1),0,1):1;
      el.style.transition='none';el.style.opacity='1';el.style.zIndex=String(i);
      el.style.clipPath=cover>=1?'none':`inset(-2000px -2000px -2000px ${(box.left+box.width*(1-cover)).toFixed(1)}px)`;
    });
    edge.hidden=!(part>.004&&part<.996);
    if(!edge.hidden){const thick=2.5/scale();edge.style.width=`${thick.toFixed(2)}px`;edge.style.top=`${box.top.toFixed(1)}px`;edge.style.height=`${box.height.toFixed(1)}px`;edge.style.transform=`translateX(${(line-thick/2).toFixed(2)}px)`;}
  }
  // 자리를 잡으면 장면의 제 규칙(고른 조각 하나만 보인다)으로 돌아간다. 지우는 순간 다른 그림이 비치지 않게, 바뀜을 끄고 한 번 그린 뒤 되돌린다.
  function bare(){
    if(!dressed)return;dressed=false;edge.hidden=true;const all=ids.map(id=>stage.piece(id)?.el).filter(Boolean);
    for(const el of all){el.style.transition='none';el.style.opacity='';el.style.zIndex='';el.style.clipPath='';}
    void stage.root.offsetWidth;for(const el of all)el.style.transition='';
  }
  function settle(){handle.choose(ids[now]);stage.show(ids[now]);bare();if(stage.lifted&&stage.root.dataset.veil)stage.fill({ms:reduced()?0:220});}
  // 문의 크기를 자리에 적어 둔다: 크게 보기 표시와 모델 알약이 문을 따라 서고, 옆에 설 자리가 있으면 알약은 그림을 가리지 않게 문 옆에 선다.
  const place=()=>{const u=stage.lifted?0:stage.aim?.u||0;if(!u)return;handle.seat.style.setProperty('--door',`${u.toFixed(1)}px`);handle.seat.parentElement.style.setProperty('--door',`${u.toFixed(1)}px`);handle.seat.toggleAttribute('data-beside',(handle.seat.clientWidth-u*BROAD)/2>=66);};
  let sized=null;place();if(typeof ResizeObserver==='function'){sized=new ResizeObserver(place);sized.observe(hand);}
  const ink=at=>tabs?.style.setProperty('--at',at.toFixed(4));
  const glide=glider(value=>{const at=clamp(value,0,last);dress(at);ink(at);});
  ink(now);glide.hold(now);bare();

  // 고른 방향이 바뀌는 순간: 단추와 문장과 주 단추의 이름이 함께 바뀌고, 휴대폰은 한 번 톡 울린다.
  const mark=index=>{const id=ids[index].slice(KEY.length);host.querySelectorAll('[data-way-line]').forEach(line=>line.classList.toggle('is-on',line.dataset.wayLine===id));watch?.(ids[index]);};
  const tell=(detail)=>host.dispatchEvent(new CustomEvent('sx-way',{detail}));
  function flip(index){if(index===now)return;now=index;buzz('tick');mark(now);tell({id:ids[now].slice(KEY.length),felt:true});}
  const felt=()=>{quiet();if(!doorSeen(spec.project).way)markSeen(spec.project,{way:1});tell({felt:true});};

  const holds=(el,{allow=()=>true}={})=>drag(el,{axis:'x',slop:5,allow:event=>!zoomed()&&allow(event),
    start:()=>{felt();glide.stop();base=glide.value;el.dataset.held='';},
    move:way=>{const at=within(base-way/(view().width*scale()),base,last);glide.hold(at);flip(Math.round(at));},
    end:(way,velocity,cancelled)=>{
      delete el.dataset.held;const wide=view().width*scale(),speed=cancelled?0:-velocity,next=landing(glide.value,base,speed,wide,last);
      flip(next);glide.to(next,{velocity:carry(speed/wide,next-glide.value,LAND),feel:LAND,end:settle});
    }});
  const stop=holds(handle.seat); // 문 옆 하늘에서 시작한 손도 받는다
  const steps=event=>{const way=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;if(!way)return;event.preventDefault();felt();const next=clamp(now+way,0,last);if(next!==now){flip(next);glide.to(next,{feel:LEAN,end:settle});}};
  hand.addEventListener('keydown',steps);
  // 아래 이름표에서도 화살표로 옆 방향에 간다. 초점은 고른 이름표를 따라간다.
  const names=event=>{steps(event);if(event.defaultPrevented)tabs.querySelectorAll('[data-dp-pick]')[now]?.focus({preventScroll:true});};
  tabs?.addEventListener('keydown',names);

  // 처음 한 번: 문이 다 선 뒤에 옆 방향이 3분의 1쯤 비쳤다가 돌아온다. 한 번이라도 만졌거나 움직임을 줄인 기기에서는 하지 않는다.
  if(animate&&!reduced()&&!doorSeen(spec.project).way){
    const ready=()=>ids.every(id=>{const img=stage.piece(id)?.el.querySelector('img');return !img||img.complete&&img.naturalWidth>0;});
    const peek=left=>{if(doc.hidden||!ready()){if(left)later(()=>peek(left-1),400);return;}const way=now<last?1:-1;glide.to(now+way*.36,{feel:PEEK});later(()=>glide.to(now,{feel:BACK,end:settle}),650);};
    later(()=>peek(8),1600);
  }
  const api={
    // 다른 자리(단추, 방향 판, 크게 보기의 띠와 화살표)에서 고른 방향으로 옮긴다. 방에도 알려, 보이는 그림과 보낼 답이 늘 같은 방향이다.
    to(id){const index=ids.indexOf(id.startsWith(KEY)?id:KEY+id);if(index<0||index===now&&!glide.moving)return;quiet();now=index;mark(now);tell({id:ids[now].slice(KEY.length),felt:true});glide.to(index,{feel:LEAN,end:settle});},
    get pick(){return ids[now];},
    grip:holds,
    // 나가는 순간(크게 보기를 닫을 때): 움직이던 것을 고른 자리에 바로 세운다.
    rest(){quiet();if(!glide.moving&&!dressed)return;glide.hold(now);handle.choose(ids[now]);stage.show(ids[now]);bare();},
    set watch(run){watch=run;},
    get at(){return glide.value;},
  };
  handle.glide=api;
  handle.stops.push(()=>{quiet();sized?.disconnect();glide.stop();stop();hand.removeEventListener('keydown',steps);tabs?.removeEventListener('keydown',names);bare();edge.remove();if(handle.glide===api)delete handle.glide;});
  return api;
}
