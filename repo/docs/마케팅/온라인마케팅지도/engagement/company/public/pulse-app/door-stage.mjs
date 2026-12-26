// PULSE 방의 문 무대(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 6 · 7절).
// 들판에 선 흰 문 안에서 손님의 광고가 자란다. 의뢰를 보낸 날부터 선물을 여는 날까지 같은 문 하나다.
// 장면은 main 밖에 한 번만 짓는다: 방을 통째로 다시 그려도 걸린 그림, 재생 자리, 문이 열린 만큼이 끊기지 않고, 다음 차례로 넘어가면 카메라가 이어서 움직인다.
// 방은 자리만 그린다. 장면은 그 자리를 재서 문을 세우고, 누르고 미는 것은 자리에 놓인 진짜 단추가 받는다(장면은 손을 받지 않고 읽히지도 않는다).
// CSP(style-src 'self') 안이라 움직임은 CSSOM으로만 준다. 움직이는 것은 transform과 opacity, 문틈 빛과 상영의 clip-path뿐이다.
import {reduced} from './motion.mjs';
import {t} from './i18n.mjs';
import {FEEL,carry,clamp,mover} from './touch.mjs';
import {focusIn} from './picture-focus.mjs';

// 그림을 지은 크기. 바닥 가운데가 원점이고 한 단위(U)가 480px이다. 값은 그림(assets/door)을 구운 블렌더 장면에서 잰 것이라 그림과 함께만 바꾼다.
const U=480;
export const HOLE=Object.freeze({left:-211.8,top:-756.2,width:423.6,height:752.4}); // 문 안: 광고가 걸리는 자리(9:16)
const LEAF=432,EYE=1500;          // 문짝의 폭과 보는 거리(문틈 빛을 셈할 때 같은 값을 쓴다)
export const TALL=1.689,BROAD=1.078; // 문틀까지의 높이와 폭(한 단위의 배수)
const TURF=3.9;                   // 풀판의 폭(한 단위의 배수)
const GLIDE='cubic-bezier(.5,.02,.12,1)';
const picture=name=>`./assets/door/${name}.webp`;
// 어느 방에서나 서는 무대 그림. app.mjs가 방으로 가는 길에 미리 받는다
export const stageFiles=()=>[wideNow()?'sky-wide':'sky-tall','frame','grass-back','grass-front','grass-near','leaf'].map(picture);

// 무대의 그림은 다 풀린 뒤에 방과 함께 선다(sync). 따로 풀면 문틀과 풀밭이 없거나 닫힌 문이 빈 문으로 보이는 장이 한 번 낀다
const SCENE=`<div class="sx-gate-sky"></div>
<div class="sx-gate-cam"><img class="sx-gate-turf is-back" src="${picture('grass-back')}" alt="" decoding="sync" draggable="false"><img class="sx-gate-frame" src="${picture('frame')}" alt="" decoding="sync" fetchpriority="high" draggable="false"></div>
<div class="sx-gate-veil"></div>
<div class="sx-gate-cam is-near"><div class="sx-gate-hole"><div class="sx-gate-hang"></div><i class="sx-gate-rim"></i><i class="sx-gate-lit"></i></div>
<div class="sx-gate-leaf" hidden><img alt="" decoding="sync" draggable="false"><i></i></div>
<img class="sx-gate-turf is-front" src="${picture('grass-front')}" alt="" decoding="sync" draggable="false">
<i class="sx-gate-spill"><i></i></i><i class="sx-gate-bloom"><i></i></i>
<img class="sx-gate-turf is-close" src="${picture('grass-near')}" alt="" decoding="sync" draggable="false"></div>
<div class="sx-gate-shade"></div>`;

// 문짝의 경첩: 무게가 있고, 닫히며 문틀에 부딪히면 한 번 튕긴다(0 아래로는 가지 않는다). 도중에 잡아도 그 자리와 속도에서 이어진다.
export function hinge(paint,settled=()=>{},frame=globalThis.requestAnimationFrame?.bind(globalThis),drop=globalThis.cancelAnimationFrame?.bind(globalThis)){
  let x=0,v=0,goal=0,stiff=120,damp=15,run=0,last=0;
  const step=now=>{
    const passed=last?Math.min(.12,(now-last)/1000):.016,count=Math.max(1,Math.ceil(passed/.004)),part=passed/count;last=now;
    for(let i=0;i<count;i++){v+=(-stiff*(x-goal)-damp*v)*part;x+=v*part;if(x<0){x=-x*.3;v=Math.abs(v)*.32;}}
    if(Math.abs(x-goal)<.06&&Math.abs(v)<.3){x=goal;v=0;run=0;paint(x);settled(goal);return;}
    paint(x);run=frame(step);
  };
  return {
    get angle(){return x;},get goal(){return goal;},get moving(){return !!run;},
    set(value){if(run)drop(run);run=0;x=goal=value;v=0;paint(x);},
    to(value,{stiffness=stiff,damping=damp}={}){
      goal=value;stiff=stiffness;damp=damping;
      if(reduced()||!frame){if(run)drop?.(run);run=0;x=goal;v=0;paint(x);settled(goal);return;}
      if(!run){last=0;run=frame(step);}
    },
    kick(speed){v+=speed;this.to(goal);},
  };
}
// 문이 a도 열렸을 때 문틈의 자리와 빛: 문짝의 앞날이 화면에서 얼마나 들어왔는지로 셈한다. 시험이 이 값을 본다.
export function crack(a){
  const r=a*Math.PI/180,x=LEAF*Math.cos(r)*EYE/(EYE+LEAF*Math.sin(r)),gap=Math.max(0,LEAF-4-x);
  return {x,gap,glow:Math.min(1,gap/9)*Math.max(0,1-gap/190)};
}

let live=null;
// 장면은 문서에 하나다. 예시 방(#request-root)처럼 덮개 안에서 열리면 그 덮개로 옮겨 앉는다.
export function doorStage(seat){
  const doc=seat?.ownerDocument||globalThis.document,home=seat?.closest?.('#request-root')||doc?.body;
  if(!home)return null;
  if(live&&live.root.ownerDocument!==doc)live=null;
  if(!live)live=build(doc);
  if(live.root.parentNode!==home){home.append(live.root);live.fresh=true;}
  return live;
}
// 이미 지은 장면(없으면 null). 문 자리가 없는 화면이 장면을 치울 때 쓴다.
export const standingStage=()=>live;

// 아이폰은 다른 앱에 갔다 오면 멈춰 둔 영상의 그림을 버려 그 자리가 빈다. 자리를 옮기는 것으로는 돌아오지 않고 한 장이라도 틀어야 돌아온다.
// 소리 없이 첫 그림까지만 틀었다가 있던 자리에 다시 세운다. busy: 그사이 재생을 누르셨거나 다른 방으로 넘어가 이 영상을 쓰는 중이면 멈추지 않는다. gone: 벌써 닫혔으면 아무것도 만지지 않는다.
export function revive(video,{busy=()=>false,gone=()=>false}={}){
  if(!video?.paused||video.readyState<2)return Promise.resolve(false);
  const ended=video.ended,at=ended?Math.max(0,video.duration-.06):video.currentTime,muted=video.muted; // 끝까지 간 영상은 끝 바로 앞에 세운다(맨 끝에 대면 끝났다는 알림이 또 온다)
  video.muted=true;if(ended)video.currentTime=at;
  return new Promise(done=>{
    let over=false;const settle=()=>{if(over)return;over=true;if(!gone()){if(!busy()){video.pause();video.currentTime=at;}video.muted=muted;}done(true);};
    Promise.resolve(video.play()).then(()=>{video.requestVideoFrameCallback?.(settle);setTimeout(settle,260);},settle);
  });
}

function build(doc){
  const root=doc.createElement('div');root.className='sx-gate';root.setAttribute('aria-hidden','true');root.dataset.glow='off';root.hidden=true;root.innerHTML=SCENE;
  const one=name=>root.querySelector(`.sx-gate-${name}`),sky=one('sky'),veil=one('veil'),hole=one('hole'),hang=one('hang'),leaf=one('leaf'),shadow=leaf.querySelector('i'),beam=one('spill').firstElementChild,bloom=one('bloom').firstElementChild,shade=one('shade');
  const cams=[...root.querySelectorAll('.sx-gate-cam')],turfs=[...root.querySelectorAll('.sx-gate-turf')];
  const pieces=new Map();let now='',aim=null,wide=false,arrived=null,full=null,refit=null;
  // 문틀과 풀밭과 닫힌 문짝은 함께 선다(12-25 검수: 느린 휴대폰에서 풀밭과 문짝이 먼저 뜨고 문틀이 나중에 붙었다). 다 올 때까지 문만 감추고 하늘과 글과 단추는 그대로 둔다.
  // 6초가 지나거나 크게 보시면 온 것만으로 세운다. 받지 못한 그림도 온 것으로 친다. 한 번 선 뒤에는 다시 감추지 않는다.
  const parts=[one('frame'),...turfs,leaf.querySelector('img')],since=performance.now();let stood=false,late=0;
  const rise=()=>{if(stood)return;stood=true;clearTimeout(late);delete root.dataset.coming;if(performance.now()-since<150)return;root.classList.add('is-come');setTimeout(()=>root.classList.remove('is-come'),700);};
  const ready=()=>{if(!stood&&parts.every(img=>img.complete))rise();};
  root.dataset.coming='';late=setTimeout(rise,6000);for(const img of parts){img.addEventListener('load',ready);img.addEventListener('error',ready);}
  queueMicrotask(ready); // 이미 받아 둔 그림이면 이 차례 안에 선다. 닫힌 방이면 문짝도 그 안에 걸린다

  const door=hinge(a=>{
    const {x,gap,glow}=crack(a);
    leaf.style.transform=`perspective(${EYE}px) rotateY(${a.toFixed(2)}deg)`;shadow.style.opacity=(.42*Math.min(1,a/90)).toFixed(3);
    beam.style.clipPath=`polygon(${(x+200).toFixed(1)}px 0,628px 0,808px 100%,${(x+200+(x-120)*.5).toFixed(1)}px 100%)`;
    bloom.style.transform=`translateX(${((x+LEAF-4)/2).toFixed(1)}px) scaleX(${(1+gap/34).toFixed(3)})`;bloom.style.opacity=glow.toFixed(3);
    if(a>=89&&arrived)leaf.hidden=true; // 옆으로 선 문짝은 문틀 뒤로 사라진다
  },goal=>{if(goal>80&&arrived){const done=arrived;arrived=null;leaf.hidden=true;pieces.get(now)?.sweep();done();}});

  // ── 카메라 ── x는 문 가운데, y는 바닥 선, u는 한 단위의 화면 크기. 장면 층의 왼쪽 위가 0이다.
  function aimAt(next,{ms=0,drift=0}={}){
    aim={...next,drift};const {x,y,u}=next,W=root.clientWidth,H=root.clientHeight,move=ms>0&&!reduced()?`transform ${Math.round(ms)}ms ${GLIDE}`:'none';
    for(const cam of cams){cam.style.transition=move;cam.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(u/U).toFixed(4)})`;}
    // 풀판은 늘 문에 뿌리를 두고, 화면 양 끝을 다 덮을 만큼만 넓힌다. 바닥이 깊게 보이는 화면에서는 가까운 풀이 올라와 글자 밑을 고르게 받친다.
    const spread=Math.max(1,2*Math.max(x,W-x)*1.04/(TURF*u)),deep=(H-y)*U/u>333*spread?-267*spread:0;
    for(const turf of turfs){turf.style.transition=ms>0?`${move},opacity .55s`:'';turf.style.transform=`translateY(${turf.classList.contains('is-close')?deep.toFixed(1):0}px) scale(${spread.toFixed(3)})`;}
    // 하늘은 바닥 선에 붙는다. 차례가 나아갈 때마다 구름이 몇 px씩 흘러 같은 날의 다른 시간으로 느껴진다.
    const ratio=wide?1.2572:.5839,high=Math.max(H*1.06,(W*1.03+60)/ratio),broad=high*ratio;
    sky.style.width=`${broad.toFixed(1)}px`;sky.style.height=`${high.toFixed(1)}px`;sky.style.transition=move;
    sky.style.transform=`translate(${((W-broad)/2+16-drift*5).toFixed(1)}px,${(y+5-high).toFixed(1)}px) scale(${(1+Math.max(0,u-160)*.0004).toFixed(4)})`;
    shade.style.transition=move;shade.style.transform=`translateY(${(y+4).toFixed(1)}px) scaleY(${(Math.max(1,H-y)/Math.max(1,H)).toFixed(4)})`;
  }
  // 자리(화면의 칸)에 문을 세운다: 바닥은 칸의 아래, 크기는 칸에 드는 만큼.
  function stand(box,options){
    delete root.dataset.full;const base=root.getBoundingClientRect(),u=Math.max(40,Math.min(box.height/TALL,box.width/BROAD));
    aimAt({x:box.left-base.left+box.width/2,y:box.bottom-base.top,u},options);
  }
  // 상영: 걸린 영상이 제 비율로 화면에 가득 차게 다가간다. 문 안에서 잘려 있던 가로와 정사각 영상도 여기서는 다 보인다.
  // into를 주면 화면 대신 그 칸에 맞춘다(상영 안의 방: 고칠 곳 짚기, 고친 곳 보기, 올라간 모습).
  function fill({ms=0,into=null}={}){
    // 손님이 보내신 작은 사진은 실제 화소의 1.47배까지만 키운다(그보다 크면 뭉개진 그림이 저희 작업처럼 보인다). 반보다 작아지지는 않는다.
    root.dataset.full='';const {left,top,width:W,height:H}=into||{left:0,top:0,width:root.clientWidth,height:root.clientHeight},{width,height}=sizeOf(pieces.get(now)?.ratio,pieces.get(now)?.page),fit=Math.min(W/width,H/height),px=pieces.get(now)?.px,s=px?Math.min(fit,Math.max(fit*.5,px*1.47/(globalThis.devicePixelRatio||1)/width)):fit;
    aimAt({x:left+W/2,y:top+H/2-(HOLE.top+HOLE.height/2)*s,u:s*U},{ms,drift:aim?.drift||0});full={...aim};for(const spec of pieces.values())spec.centre();
    hole.style.clipPath=`inset(${((HOLE.height-height)/2-1).toFixed(1)}px ${((HOLE.width-width)/2-1).toFixed(1)}px)`;
    return {left:left+(W-width*s)/2,top:top+(H-height*s)/2,width:width*s,height:height*s};
  }

  // 상영 중 아래로 끄는 손: 화면이 손을 따라 작아지며 물러나고 뒤로 들판이 비친다. 0이면 다시 가득 찬다.
  function pull(way,{ms=0}={}){
    if(!full)return;const H=Math.max(1,root.clientHeight),part=clamp(way/H,0,1);
    aimAt({x:full.x,y:full.y+way*.62,u:full.u*(1-part*.42)},{ms,drift:full.drift});veil.style.transition=ms?`opacity ${ms}ms`:'none';veil.style.opacity=part?String(Math.max(0,1-part*1.7)):'';
  }

  // ── 문 안에 거는 것 ── 조각 하나는 멈춘 그림(still)과 움직이는 것(clip), 접수한 날의 초안 글(lines)이나 흰 종이에 쓴 글(words)로 이루어진다. 같은 id와 같은 주소면 그대로 둔다.
  const signOf=item=>[item.still||'',item.set||'',item.clip||'',item.back||'',item.tag||'',item.words||'',item.tags||'',...(item.lines||[]),...(item.rows||[])].join('\n');
  function piece(item){
    const el=doc.createElement('div'),spec={el,sign:signOf(item),clip:item.clip||'',ratio:0,page:!!item.page,video:null,lost:false},size=ratio=>sizeOf(ratio,spec.page);el.className=`sx-gate-piece${item.back?' is-draft':''}${item.page?' is-page':''}`;
    // 문보다 넓은 그림은 눈 갈 곳이 문 안에 들게 옆으로 비켜 건다(움직이는 컷은 장면마다 자리가 달라 가운데 그대로다). 크게 볼 때는 그림 전체가 제자리로 돌아온다.
    const lookAt=img=>{const {width}=size(spec.ratio),spare=(width-HOLE.width)/2;el.style.removeProperty('--look');if(spare>=8)el.style.setProperty('--look',`${clamp((.5-focusIn(img,HOLE.width/width))*width,-spare,spare).toFixed(1)}px`);};
    // trim: 영상 안에 박힌 위아래 검은 띠의 몫(높이의 0.06이면 위아래 6%씩). 띠는 문틀 밖으로 밀려나고, 크게 볼 때도 그림만 남는다.
    const bars=item.trim>0&&item.trim<.25?item.trim:0;
    // sweep: 문보다 훨씬 넓은 매장용 가로 영상은 가운데만 보이면 본편과 똑같다. 왼쪽 끝에서 기다렸다가 걸리면 오른쪽 끝까지 한 번 천천히 지나가 넓은 화면이라는 것을 보여 준다. 크게 볼 때는 그림 전체가 제자리로 온다.
    const shift=(x,glide='')=>{Object.assign(spec.video.style,{transition:`opacity .28s${glide&&`,translate ${glide}`}`,translate:`${x.toFixed(1)}px 0`});},spread=()=>{const far=item.sweep&&spec.ratio&&!full&&!reduced()?(size(spec.ratio).width-HOLE.width)/2:0;return far<HOLE.width*.2?0:far;};
    spec.wait=()=>{if(!item.sweep||!spec.video)return;spec.swept=false;shift(spread());};
    spec.sweep=()=>{const far=spread();if(spec.swept||!far||!leaf.hidden||!el.classList.contains('is-running'))return;spec.swept=true;shift(far);void spec.video.offsetWidth;shift(-far,'4.8s cubic-bezier(.45,.04,.3,1)');};
    spec.centre=()=>{if(item.sweep&&spec.video?.style.translate)shift(0,'.86s cubic-bezier(.5,.02,.12,1)');};
    // 움직이는 것이 걸린 자리는 영상의 비율이 임자다. 멈춘 그림의 비율은 영상의 크기를 알기 전까지만 대신한다: 확인하신 그림이 세로이고 영상이 가로여도, 어느 쪽이 먼저 오든 영상이 통째로 보인다.
    const sized=(media,w,h)=>{if(!(w>0&&h>0))return;const moving=media===spec.video,cut=moving?bars:0,own=w/(h*(1-2*cut)),was=spec.ratio;if(moving)spec.exact=true;if(moving||!spec.exact)spec.ratio=own;if(full&&Math.abs(spec.ratio-was)>.01&&pieces.get(now)===spec)queueMicrotask(()=>refit?refit():fill({ms:260}));/* 크게 보는 중에 크기를 알게 되거나 달라지면 그 비율로 다시 맞춘다 */if(item.back||!cut&&!item.page&&Math.abs(own-HOLE.width/HOLE.height)<.012)return;const {width,height}=size(own),tall=height/(1-2*cut);Object.assign(media.style,{width:`${width.toFixed(1)}px`,height:`${tall.toFixed(1)}px`,left:`${((HOLE.width-width)/2).toFixed(1)}px`,top:`${((HOLE.height-tall)/2).toFixed(1)}px`});};
    // 문 안의 그림은 다 온 뒤에 스며든다(12-25: 위에서부터 조금씩 그려지다가 옆으로 한 번 튀었다). 이미 받아 둔 그림은 곧바로 선다
    const wait=img=>{img.classList.remove('is-come');img.classList.toggle('is-coming',!img.complete);},come=img=>{if(!img.classList.contains('is-coming'))return;img.classList.remove('is-coming');img.classList.add('is-come');};
    if(item.back){el.dataset.scene=/draft-scene-(\w+)\./.exec(item.back)?.[1]||'';const back=doc.createElement('img');back.className='sx-gate-back';back.alt='';back.decoding='async';back.onload=back.onerror=()=>come(back);back.src=item.back;wait(back);el.append(back);}
    // 문 안의 짧은 글: 무엇이 걸렸는지(tag)와 접수한 날의 초안 문구(lines).
    const note=from=>{el.querySelector('.sx-gate-note')?.remove();if(!from.tag&&!from.lines?.length)return;const box=doc.createElement('div');box.className='sx-gate-note';if(from.tag){const tag=doc.createElement('b');tag.textContent=from.tag;box.append(tag);}if(from.lines?.length){const say=doc.createElement('p');for(const line of from.lines){const row=doc.createElement('span');row.textContent=line;say.append(row);}box.append(say);}el.append(box);};
    // 걸 것이 하나도 오지 않았다: 빈 문 대신 그렇다고 적는다. 문을 누르거나, 통신이 돌아오거나, 다시 걸릴 때 처음 것부터 또 받는다(again).
    const none={still:!item.still,clip:!item.clip};
    const lose=()=>{
      if(!none.still||!none.clip||item.back||item.words||item.rows?.length||spec.lost)return;spec.lost=true;
      const box=doc.createElement('div'),say=doc.createElement('b'),retry=doc.createElement('span');box.className='sx-gate-lost';say.textContent=item.still?t('이미지를 불러오지 못했어요'):t('영상이 열리지 않았어요. 잠시 뒤에 다시 열어 주세요.');retry.textContent=t('다시 불러오기');box.append(say,retry);el.append(box);
    };
    const found=()=>{if(!spec.lost)return;spec.lost=false;el.querySelector('.sx-gate-lost')?.remove();}; // 뒤늦게라도 하나가 오면 그 말은 물러난다
    let hangStill=()=>{};
    spec.again=()=>{if(!spec.lost)return false;spec.lost=false;el.querySelector('.sx-gate-lost')?.remove();none.still=!item.still;none.clip=!item.clip;hangStill();start(spec);return true;};
    if(item.still){
      // 그림을 받지 못하면 다음 차례의 그림(spare)을 그 이름표와 함께 건다. 남은 것이 없을 때만 그렇다고 적는다.
      const img=doc.createElement('img');let spare=[];img.className='sx-gate-still';img.alt='';img.decoding='async';img.draggable=false;
      const put=from=>{spec.px=0;img.onload=()=>{come(img);none.still=false;found();if(item.poster)return;if(from.small)spec.px=img.naturalWidth;sized(img,img.naturalWidth,img.naturalHeight);if(!item.back&&!item.clip)lookAt(img);};if(from.set){img.sizes='(min-width:821px) 60vh, 60vw';img.srcset=from.set;}else img.removeAttribute('srcset');img.src=from.still;wait(img);};
      img.onerror=()=>{const next=spare.shift();if(!next){img.hidden=true;none.still=true;if(!item.lines?.length)note({});/* 걸린 그림이 없는데 이름표만 남지 않게 */if(pieces.get(now)===spec)start(spec);lose();return;}note(next);put(next);};
      hangStill=()=>{spare=[...(item.spare||[])];img.hidden=false;note(item);put(item);};
      hangStill();el.append(img);
    }
    if(item.clip){
      const video=doc.createElement('video');video.className='sx-gate-clip';video.muted=true;video.loop=true;video.playsInline=true;video.setAttribute('playsinline','');video.setAttribute('muted','');video.disablePictureInPicture=true;video.preload='none';
      video.addEventListener('loadedmetadata',()=>{sized(video,video.videoWidth,video.videoHeight);if(!spec.swept)spec.wait();});video.addEventListener('loadeddata',()=>{none.clip=false;found();spec.face();});
      // 앞에 세워 둔 그림(poster)은 이 영상의 장면이 아니다. 움직임을 줄였거나 저절로 트는 것을 막은 기기에서 멈춘 채 크게 보시면 세로 그림이 가로 자리에 작게 서므로, 영상의 첫 장면으로 바꾼다.
      spec.face=()=>{if(item.poster&&video.paused&&video.readyState>1&&video.currentTime<.1&&!el.classList.contains('is-running'))video.currentTime=.1;};
      // 승인한 그림이 첫 프레임인 컷은 그림이 그대로 움직이기 시작한다: 첫 프레임이 그려진 뒤에야 그림 위로 올린다.
      const seen=()=>{el.classList.add('is-running');if(pieces.get(now)===spec)spec.sweep();};video.addEventListener('playing',()=>{if(typeof video.requestVideoFrameCallback==='function')video.requestVideoFrameCallback(seen);else seen();});video.addEventListener('seeked',seen);
      video.addEventListener('error',()=>{el.classList.remove('is-running');el.classList.add('is-broken');none.clip=true;lose();});
      spec.video=video;el.append(video);
    }
    // 글자 크기는 길이를 따른다. 줄바꿈과 해시태그까지 합쳐 열아홉 줄쯤을 넘으면 크게 볼 때 아래 띠에 덮이니 한 단계 더 줄인다.
    if(item.words){const sheet=doc.createElement('div'),say=doc.createElement('p'),lines=item.words.split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/18)),Math.ceil((item.tags||'').length/26));sheet.className='sx-gate-paper';sheet.dataset.long=lines>19?'4':String([60,120,220].filter(size=>item.words.length>size).length);say.textContent=item.words;sheet.append(say);if(item.tags){const tags=doc.createElement('span');for(const tag of item.tags.split(/\s+/)){const word=doc.createElement('i');word.textContent=tag;tags.append(word,' ');}sheet.append(tags);}el.append(sheet);}
    // 물음 목록: 같은 흰 종이에 한 줄씩. 답은 누르면 열리는 목록 창에 있다.
    if(item.rows?.length){const sheet=doc.createElement('ol');sheet.className='sx-gate-paper is-list';for(const row of item.rows){const line=doc.createElement('li'),text=doc.createElement('span');text.textContent=row;line.append(text);sheet.append(line);}el.append(sheet);}
    note(item);
    return spec;
  }
  // 한 번 받지 못한 영상은 다시 걸거나 틀 때 새로 청한다(그대로 두면 앱을 새로 켤 때까지 나오지 않는다).
  const load=spec=>{const {video,clip}=spec;if(video&&!video.getAttribute('src')){video.preload='auto';video.src=clip;}else if(video?.error){spec.el.classList.remove('is-broken');video.load();}return video;};
  const start=spec=>{
    const video=spec?.video;if(!video||spec.held||doc.hidden)return;
    // 움직임을 줄인 기기에서는 틀지 않는다. 멈춘 그림이 따로 없으면 첫 장면만 세워 둔다.
    if(reduced()&&video.muted){const still=spec.el.querySelector('.sx-gate-still');if((!still||still.hidden)&&(!video.getAttribute('src')||video.error)){load(spec);video.addEventListener('loadeddata',()=>{video.currentTime=.1;},{once:true});}return;}
    load(spec);video.play().catch(()=>spec.face());
  };
  const pause=spec=>{if(spec?.video&&!spec.video.paused)spec.video.pause();};
  function put(items,id){
    const wanted=new Map(items.map(item=>[item.id,item]));
    for(const [key,spec] of pieces)if(!wanted.has(key)||spec.sign!==signOf(wanted.get(key))){pause(spec);pieces.delete(key);spec.el.classList.remove('is-on');spec.el.classList.add('is-leaving');setTimeout(()=>spec.el.remove(),reduced()?0:620);}
    for(const item of items){const kept=pieces.get(item.id);if(kept){kept.again();continue;}const spec=piece(item);spec.id=item.id;pieces.set(item.id,spec);hang.append(spec.el);}
    show(pieces.has(id)?id:items[0]?.id||'');
  }
  function show(id){
    if(coming?.id===id)return;if(coming||beside)halt(); // 띠를 눌러 바꾸면 밀리던 것은 그만둔다
    const same=now===id&&pieces.get(id)?.el.classList.contains('is-on');now=id;
    for(const [key,spec] of pieces){const on=key===id;spec.el.classList.toggle('is-on',on);if(!on){pause(spec);if(spec.swept)setTimeout(()=>{if(now!==spec.id)spec.wait();},reduced()?0:620);}}
    pieces.get(id)?.again();pieces.get(id)?.sweep();
    if(!same||pieces.get(id)?.video?.paused)start(pieces.get(id));
  }

  // ── 손으로 넘기기 ── 걸린 것이 손가락을 따라 밀리고, 옆의 것이 문틀 안으로 따라 들어온다. 놓으면 남은 만큼 스스로 간다. 가는 도중에 다시 잡아도 그 자리에서 잇는다.
  const glide=mover(hang,x=>({transform:`translateX(${x.toFixed(2)}px)`}),{value:0,rest:0,feel:FEEL.sheet,settle:.3}),scaled=()=>Math.max(1,aim?.u||U)/U;
  let beside=null,coming=null; // beside {spec,id,far} 옆에 와 있는 것, coming 넘어가기로 한 것
  const calm=()=>{if(!beside)return;beside.spec.el.classList.remove('is-beside');beside.spec.el.style.transform='';if(beside.id!==now)pause(beside.spec);beside=null;};
  // 넘어온 것을 제자리로 삼는다: 보이는 것은 그대로 두고 셈만 바꾼다(흐려지는 움직임 없이).
  function seatIn(rest=0){
    const id=coming.id,last=beside?.spec;coming=beside=null;hang.classList.add('is-still');show(id);
    if(last){last.el.classList.remove('is-beside');last.el.style.transform='';}
    glide.hold(rest);void hang.offsetWidth;hang.classList.remove('is-still');
  }
  function grab(){let x=glide.stop();if(coming){x-=coming.end;seatIn(x);}else glide.hold(x);return x*scaled();}
  const halt=()=>{glide.stop();coming=null;calm();glide.hold(0);void glide.to(0);};
  function slide(way,id=''){
    const spec=id&&id!==now?pieces.get(id):null,x=way/scaled();
    if((beside?.spec||null)!==(spec||null)||beside&&Math.sign(beside.far)===Math.sign(way)){calm();if(spec){const far=((full?Math.max(HOLE.width,root.clientWidth/scaled()):HOLE.width)+12)*(way<0?1:-1);beside={spec,id,far};spec.el.classList.add('is-beside');spec.el.style.transform=`translateX(${far.toFixed(1)}px)`;start(spec);}}
    if(full){hole.style.transition='none';hole.style.clipPath='inset(-4000px)';}
    glide.hold(x);
  }
  // 놓기. go면 옆의 것이 들어와 서고(고른 것은 이 순간 바뀐다), 아니면 제자리로 돌아온다.
  async function land(go,velocity=0){
    const next=beside,v=velocity/scaled();
    if(go&&next)coming={id:next.id,end:-next.far};
    const mine=coming,end=mine?mine.end:0,arrivedNow=await glide.to(end,{velocity:carry(v,end-glide.value)});if(!arrivedNow)return false;
    if(mine){if(coming===mine)seatIn(0);}else if(beside===next)calm();
    glide.to(0);if(full){hole.style.transition='';}
    return !!mine;
  }

  doc.addEventListener('visibilitychange',()=>{if(root.hidden)return;const spec=pieces.get(now);if(doc.hidden){pause(spec);return;}spec?.again();start(spec);if(spec&&!spec.held)void revive(spec.video);}); // 상영 중인 것(held)은 premiere.mjs가 맡는다
  // 통신이 돌아오면 못 받은 것부터 다시 건다.
  globalThis.addEventListener?.('online',()=>{for(const spec of pieces.values())spec.again();if(!root.hidden)start(pieces.get(now));});
  const api={
    root,fresh:true,door,
    // 걸린 것이 오지 않아 그렇다고 적어 둔 문이면 다시 받는다(다시 받기 시작했으면 참).
    again:()=>!!pieces.get(now)?.again(),
    get id(){return coming?.id||now;},get aim(){return aim;},get shown(){return !root.hidden;},get lifted(){return root.classList.contains('is-lifted');},
    get film(){const spec=pieces.get(now);return spec?.video?load(spec):null;},
    stand,fill,pull,put,show,grab,slide,land,
    // 걸린 조각 하나(방향 견주기 way-wipe.mjs가 두 그림을 겹쳐 민다).
    piece:id=>pieces.get(id)||null,
    // 크게 보는 중에 그림의 크기를 알게 되면 누가 다시 맞추는가. 상영(premiere.mjs)은 영상이 물러나 있는 칸에 맞춘다.
    set sized(run){refit=run;},
    // 끌던 손을 놓은 자리에서 이어서 물러난다(막의 옅기도 그 자리에서).
    settle(){full=null;const at=veil.style.opacity;veil.style.transition='';if(at){void veil.offsetWidth;veil.style.opacity='';}},
    // 재생을 손에 맡긴다: 쥐고 있는 동안은 저절로 다시 틀지 않는다(띠를 문지르거나 상영에서 멈춘 동안).
    hold(on){const spec=pieces.get(now);if(!spec)return;spec.held=on;if(on)pause(spec);else start(spec);},
    wide(on){if(wide!==on){wide=on;root.classList.toggle('is-wide',on);}},
    wake(){doc.documentElement.classList.add('has-gate');if(!root.hidden)return;root.hidden=false;start(pieces.get(now));},
    sleep(){doc.documentElement.classList.remove('has-gate');if(root.hidden)return;root.hidden=true;for(const spec of pieces.values())pause(spec);},
    // 문을 닫아 둔다. swing이면 열려 있던 문이 흔들리며 닫히고 문틀에 한 번 부딪힌다. glow는 안에 무엇이 와 있다는 빛이다.
    shut({swing=false,glow=true}={}){
      arrived=null;const img=leaf.querySelector('img');if(!img.getAttribute('src'))img.src=picture('leaf');leaf.hidden=false;root.dataset.glow=glow?'on':'off';root.classList.toggle('is-swing',swing);
      if(swing&&!reduced()){door.set(96);door.to(0,{stiffness:62,damping:10});}else door.set(0);
    },
    // 문을 연다. 문짝이 옆으로 다 서면 부른다. 빛은 문이 열리며 하늘빛에 섞여 사라진다.
    open(done=()=>{},{stiffness=30,damping=9}={}){root.dataset.glow='gone';if(leaf.hidden){done();return;}arrived=done;door.to(97,{stiffness,damping});},
    // 문짝 없이 열려 있는 문.
    bare(){arrived=null;root.dataset.glow='off';leaf.hidden=true;door.set(0);},
    get shutNow(){return !leaf.hidden;},get opening(){return !!arrived;},
    // 막: 상영은 검정, 의뢰서에서 막 넘어온 순간은 흰색.
    veil(color=''){if(color)veil.dataset.color=color;root.dataset.veil=color?'on':'';if(!color)hole.style.clipPath='';},
    // 상영할 때만 화면 맨 위로 올라온다. 보이는 자리는 그대로 둔 채 층만 바꾸고, 다가가는 것은 fill이 한다.
    lift(on){
      if(on===api.lifted)return;if(on)rise();const before=root.getBoundingClientRect();root.classList.toggle('is-lifted',on);const after=root.getBoundingClientRect();
      if(aim)aimAt({x:aim.x+before.left-after.left,y:aim.y+before.top-after.top,u:aim.u},{drift:aim.drift});
      void root.offsetWidth;
    },
  };
  return api;
}
// 문 안에 거는 크기: 세로 9:16은 꼭 맞고, 다른 비율은 문을 가득 채우도록 넘치게 건다(문 안에서는 가운데가 보인다).
// page는 글과 그림이 가장자리까지 든 한 장(캐릭터 시트)이다. 옆이 잘리면 이름의 첫 글자가 빠지니 문과 비율이 조금만 달라도 통째로 들게 건다.
export function sizeOf(ratio,page=false){const own=HOLE.width/HOLE.height;return !(ratio>0)||!page&&Math.abs(ratio-own)<.012?{width:HOLE.width,height:HOLE.height}:ratio>own!==page?{width:HOLE.height*ratio,height:HOLE.height}:{width:HOLE.width,height:HOLE.width/ratio};}
// 화면 안의 칸이 문보다 넓은지: 넓은 화면은 문이 오른쪽에 서고 하늘도 넓은 한 장을 쓴다.
export const wideNow=()=>typeof matchMedia==='function'&&matchMedia('(min-width:821px) and (min-aspect-ratio:10001/10000)').matches;
// 손이 민 만큼 문이 열린다: 처음 12px은 걸쇠가 버티고(3분의 1만 따라온다), 풀리면 문 폭만큼 밀 때 활짝 열린다.
export function pushed(way,width){const far=Math.abs(way),latch=12;return far<=latch?4+far/latch*8:clamp(12+(far-latch)/Math.max(1,width)*105,12,86);}
