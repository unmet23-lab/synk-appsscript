// PULSE 상영(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 6 · 7절).
// 문 안으로 걸어 들어가 내 광고를 화면 가득 본다. 처음 온 영상은 문을 여는 손짓이 곧 상영의 시작이고(소리와 함께 처음부터), 끝나면 그 자리에서 답한다.
// 이미 열린 문을 누르면 같은 길로 들어가 걸린 것(영상, 컷, 장면 이미지)을 크게 본다. 아래로 끌거나 닫으면 들판으로 되돌아 나온다.
// 그림은 방의 장면(door-stage.mjs)을 그대로 쓴다: 같은 영상이 다시 받아지거나 깜빡이지 않는다. 조작은 투명한 dialog가 맨 위 층에서 받는다(초점 가두기, Esc, 뒤 화면 잠금).
import {esc} from './api.mjs';
import {t} from './i18n.mjs';
import {putText,reduced} from './motion.mjs';
import {buzz,clamp,drag,rubber,zoomed} from './touch.mjs';
import {cutStrip,mountStrip} from './cut-strip.mjs';
import {doorHand,markStrip,nextInCell,stripOf} from './room-door.mjs';
import {revive} from './door-stage.mjs';

const clock=value=>`${Math.floor(value/60)}:${String(Math.floor(value%60)).padStart(2,'0')}`;
let open=null;
export const premiereOpen=()=>!!open;
export const premiereShow=()=>open;
export const closePremiere=()=>open?.close();
// 상영 위에서 보내다 막힌 까닭. 방의 알림 줄은 몇 초 뒤 사라지니 밀던 자리 바로 위에 그대로 세워 둔다. 밀던 손잡이는 제자리로 돌아와 다시 할 수 있고, 영상 화면(장면 이미지는 확인 화면)으로 건너가 볼 수도 있다.
// way: 까닭 옆에 설 단추 {id,label}. 새 시안이 와 있거나 새 소식이 끼어들었으면 부른 쪽이 그것을 볼 곳을 준다.
export function tellPremiere(text,way=null){
  if(!open||!text)return false;
  // 확정하는 자리는 둘이다: 끝난 자리의 물음(ask)과 올라간 모습의 방(post-look.mjs).
  const hall=open.box.querySelector('[data-show-room]'),inside=open.roomName?hall?.querySelector('[data-decide]'):null;if(open.roomName&&!inside)open.panel('');
  const ask=open.box.querySelector('[data-show-ask]');if(!open.roomName&&open.isFilm&&ask?.hidden)open.rest(); // 보내는 사이 다시 보고 계셨으면 멈추고 말한다
  const slide=inside||ask?.querySelector('[data-decide]'),host=inside?.parentNode||ask;if(!host)return false;
  let why=host.querySelector('[data-show-why]');
  if(!why){why=host.ownerDocument.createElement('p');why.className='sx-show-why';why.dataset.showWhy='';why.setAttribute('role','alert');why.tabIndex=-1;if(slide)slide.before(why);else host.prepend(why);}
  why.innerHTML=`<span>${esc(text)}</span><button type="button" class="sx-show-again" data-show-answer="${esc(way?.id||'screen')}">${esc(way?.label||(open.isFilm?t('영상 화면으로 가기'):t('컷마다 글과 함께 보기')))}</button>`;
  if(inside)open.refit();else ask.hidden=false;why.focus({preventScroll:true});return true;
}

// handle은 room-door.mjs mountDoor가 돌려준 것. first면 닫힌 문을 여는 첫 상영이다.
// answers: 상영이 끝난 뒤의 답 [{id,label,solid}]. 누르면 onAnswer(id,show)를 부른다(부른 쪽이 닫거나, 같은 자리에 다음 물음을 세운다 — show.panel).
// aside: 멈춘 화면과 넘겨 보는 화면의 띠 위에 서는 단추 하나 {id,label}. 누르면 answers와 같이 onAnswer(id,show)를 부른다.
// begin(show): 안에 다 들어간 뒤 처음부터 트는 대신 할 일(고친 곳부터 보기 등). 참을 돌려주면 맡은 것이다. direct면 들어가는 동안 곧바로 그 자리로 간다.
// extras(): 끝난 자리의 「다시 보기」 옆에 서는 작은 단추 [{id,label}].
export function premiere(handle,{first=false,answers=[],title='',aside=null,begin=null,direct=false,extras=()=>[],onAnswer=()=>{},onClosed=()=>{}}={}){
  if(open||!handle?.stage)return null;
  const {spec,stage,glide=null}=handle,doc=stage.root.ownerDocument,still=reduced(),back=doc.activeElement,items=spec.pieces||[]; // glide: 방향 견주기(way-wipe.mjs). 넘기는 대신 같은 자리에서 겹쳐 민다
  const pieceOf=id=>items.find(item=>item.id===id)||null,isFilm=spec.kind==='film',here=()=>glide?.pick||stage.id; // here: 지금 고른 조각. 방향이 아직 미끄러지는 동안에는 장면(stage.id)이 앞 방향에 머물러 있다
  const box=doc.createElement('dialog');box.className='sx-show';box.setAttribute('closedby','none');box.dataset.state='enter';box.setAttribute('aria-label',title||(isFilm?t('영상 크게 보기'):t('크게 보기')));
  const strip=isFilm?cutStrip({cells:spec.cells?.length?spec.cells:[{id:'film',sec:1,name:t('처음으로')}],film:true,label:t('영상 시간')}):items.length>1?cutStrip(stripOf(items,here())):'';
  const point=aside?`<button type="button" class="sx-show-aside" data-show-answer="${esc(aside.id)}">${esc(aside.label)}</button>`:'';
  box.innerHTML=`<i class="sx-show-edge" aria-hidden="true"></i><i class="sx-show-edge is-low" aria-hidden="true"></i><div class="sx-show-over" data-show-over aria-hidden="true"></div>
    <button type="button" class="sx-show-tap" data-show-tap aria-label="${esc(isFilm?t('멈춤'):t('크게 보기'))}"><i aria-hidden="true"></i></button>
    <button type="button" class="sx-show-close" data-show-close aria-label="${esc(t('닫기'))}"></button>
    <div class="sx-show-foot" data-show-foot>${isFilm?`<p class="sx-show-time">${point}<button type="button" class="sx-show-sound" data-show-sound hidden>${esc(t('소리 켜기'))}</button><span class="sx-no" data-show-now>0:00</span></p>`:`<p class="sx-show-say"><span data-show-say aria-live="polite"></span><button type="button" class="sx-show-sound" data-show-list hidden></button><button type="button" class="sx-show-sound" data-show-sound hidden>${esc(t('소리 켜기'))}</button></p>`}${strip}${isFilm?'':point}</div>
    <div class="sx-show-room" data-show-room hidden></div>
    <div class="sx-show-ask" data-show-ask hidden></div>`;
  stage.root.after(box);
  // 알림 줄(#notice)은 이 창 아래에 깔려 보이지 않는다. 상영하는 동안만 창 안으로 데려왔다가 닫을 때 제자리에 돌려놓는다.
  const told=doc.querySelector('#notice'),home=told?.parentNode,after=told?.nextSibling||null;if(told)box.append(told);
  const one=name=>box.querySelector(`[data-show-${name}]`),tap=one('tap'),ask=one('ask'),now=one('now'),say=one('say'),sound=one('sound'),list=one('list'),over=one('over'),hall=one('room');
  const stops=[],timers=[],later=(run,ms)=>timers.push(setTimeout(run,ms));
  let keyed=false; // 마지막 손이 자판이었나: 초점 테두리는 자판으로 다니는 분께만 보인다
  let film=null,line=null,closing=false,state='enter',frame=0,room=null,waking=0,late=0;const loud=new Set(); // 소리를 켠 영상: 나갈 때 모두 다시 재운다
  const set=value=>{state=value;box.dataset.state=value;if(isFilm||film)tap.setAttribute('aria-label',value==='play'||value==='wait'||!isFilm&&value==='look'?t('멈춤'):t('재생'));else tap.setAttribute('aria-label',t('크게 보기'));};
  const rests=()=>film?.paused?'pause':'look'; // 컷과 선물: 움직임을 줄였거나 저절로 트는 것을 막은 기기에서는 영상이 멈춘 채 선다. 그때는 누르면 움직인다는 표시를 세운다

  // ── 영상 ──
  const tick=()=>{frame=0;if(!film||!isFilm)return;const long=film.duration||0,at=film.currentTime;if(long){line?.at(at/long);if(state!=='wait'&&!film.error)putText(now,`${clock(at)} / ${clock(long)}`);}if(state==='play')frame=requestAnimationFrame(tick);};
  const roll=()=>{if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);};
  const listen=(node,type,run)=>{node.addEventListener(type,run);stops.push(()=>node.removeEventListener(type,run));};
  // 누른 뒤에도 첫 그림이 오지 않거나 보다가 끊기면 받는 중이라고 적고, 닫기와 아래 줄을 세워 둔다. 그림이 흐르기 시작하면 저절로 물러난다.
  const bare=on=>{if(on&&!film?.played?.length)box.dataset.bare='';else delete box.dataset.bare;}; // 아직 한 장면도 못 보신 영상에서는 고칠 장면을 묻지 않는다
  const slow=()=>{clearTimeout(late);late=setTimeout(()=>{if(closing||room||!film||film.paused||film.error||film.readyState>2||!ask.hidden)return;set('wait');bare(true);if(now)now.textContent=t('영상을 불러오고 있어요');},700);};
  stops.push(()=>clearTimeout(late));
  function run(){
    if(!film||closing)return;
    if(film.error){const at=film.currentTime;film.load();if(at>.2){film.currentTime=at;film.addEventListener('loadedmetadata',()=>{if(film.currentTime<at-.5)film.currentTime=at;},{once:true});}} // 한 번 못 받은 영상은 다시 청하고, 보던 자리에서 잇는다
    slow();
    Promise.resolve(film.play()).then(()=>{if(closing)return;set('play');roll();},error=>{
      if(closing||error?.name==='AbortError')return;
      // 소리 있는 재생을 막는 브라우저: 소리 없이라도 틀고, 소리를 켜는 단추를 세운다.
      if(!film.muted&&!film.error&&error?.name!=='NotSupportedError'){film.muted=true;if(sound)sound.hidden=false;run();return;}
      clearTimeout(late);set('pause');roll();
    });
  }
  const rest=()=>{clearTimeout(late);film?.pause();set('pause');roll();};
  // 영상 파일을 받지 못하면 짚을 것도 견줄 것도 없다. 방을 거두고 까닭과 갈 곳을 세운다.
  const dead=()=>{if(closing||!room||!film?.error)return;panel('');tellPremiere(t('영상이 열리지 않았어요. 잠시 뒤에 다시 열어 주세요.'));};
  function take(){
    film=stage.film;if(!film)return;
    if(!isFilm){adopt();return;}
    stage.root.dataset.told='';stage.hold(true);film.loop=false;film.muted=false;loud.add(film); // told: 영상이 못 오면 아래 줄이 말하니 문 안의 글은 물러난다
    listen(film,'ended',()=>{if(closing||room||waking)return;set('end');roll();finish();});
    // 기기 쪽 멈춤(이어폰 단추, 전화)과 되감기도 화면이 따라간다.
    listen(film,'pause',()=>{if((state==='play'||state==='wait')&&!film.ended&&!closing)rest();});
    listen(film,'waiting',()=>{if(state==='play')slow();});listen(film,'playing',()=>{bare(false);if(state==='wait'){set('play');roll();}});listen(film,'loadeddata',()=>{bare(false);line?.refill?.();});
    listen(film,'seeked',roll);listen(film,'loadedmetadata',roll);
    listen(film,'error',()=>{if(closing)return;clearTimeout(late);bare(true);if(now)now.textContent=t('영상이 열리지 않았어요. 잠시 뒤에 다시 열어 주세요.');if(room)dead();else set('pause');});
  }
  // 컷과 선물을 넘겨 볼 때: 소리가 있는 것(완성본, 짧은 판, 과정 영상)은 소리와 함께 처음부터, 나머지는 소리 없이 돈다. 앞 것의 소리는 바로 끈다.
  function adopt(){
    for(const last of loud)if(last!==stage.film)last.muted=true;
    film=stage.film;if(sound)sound.hidden=true; // 앞 것의 「소리 켜기」는 앞 것과 함께 물러난다
    const mine=film,mark=()=>{if(!closing&&film===mine&&(state==='look'||state==='pause'))set(rests());};
    if(film&&pieceOf(stage.id)?.sound){
      film.muted=false;loud.add(film);try{film.currentTime=0;}catch{}
      Promise.resolve(film.play()).catch(error=>{if(error?.name==='AbortError'||closing)return;mine.muted=true;mine.play().catch(()=>{});if(sound)sound.hidden=false;});
    }
    mark();if(film)later(mark,600); // 기기가 틀기를 막았는지는 조금 뒤에야 안다
  }
  // 다른 앱에 갔다 온 뒤: 방이 돌리던 것은 방이 다시 틀고(wake), 멈춰 있던 것은 그림만 되살린다. 소리와 함께 보던 영상은 그 자리에 멈춘 채 기다린다.
  function wake(){
    if(closing||doc.hidden||room?.wake?.())return;const was=room?.name;
    if(!isFilm&&state==='pause'&&film&&!film.paused)set('look'); // 문이 다시 튼 컷
    for(const node of new Set([film,...over.querySelectorAll('video')])){waking++;void revive(node,{busy:()=>state==='play'||room?.name!==was,gone:()=>closing}).then(()=>{waking--;});}
  }
  listen(doc,'visibilitychange',()=>{if(!doc.hidden)later(wake,60);});
  const replay=()=>{ask.hidden=true;backTo=null;leave({ms:420});film.loop=false;film.currentTime=0;buzz('tick');run();};
  // 끝난 자리의 물음. 답이 없으면(열린 문에서 다시 본 때) 다시 보기와 닫기만.
  function finish(){
    panel(`<h2>${esc(title||t('다 보셨어요'))}</h2><div class="sx-show-answers">${answers.map(item=>`<button type="button" class="sx-go${item.solid?' is-solid':''}" data-show-answer="${esc(item.id)}"><span>${esc(item.label)}</span></button>`).join('')||`<button type="button" class="sx-go is-solid" data-show-close><span>${esc(t('닫기'))}</span></button>`}</div><p class="sx-show-small"><button type="button" class="sx-show-again" data-show-again>${esc(t('다시 보기'))}</button>${extras().map(item=>`<button type="button" class="sx-show-again" data-show-answer="${esc(item.id)}">${esc(item.label)}</button>`).join('')}</p>`);
  }
  // 상영 위에 물음 하나를 세운다. mount(ask)는 안에 든 것을 붙이는 함수(밀어서 정하기 등). back은 방에서 곧바로 온 물음의 뒤로 가기가 돌아갈 길이다.
  let backTo=null;
  function panel(html,mount,{back=null}={}){
    backTo=room||backTo?back:null;leave({ms:420});set(state==='play'?'pause':'end');film?.pause();ask.className='sx-show-ask';ask.innerHTML=html;ask.hidden=false;
    const head=ask.querySelector('h2');if(head){head.tabIndex=-1;head.focus({preventScroll:true});}mount?.(ask);
  }

  // ── 상영 안의 방 ── 고칠 곳 짚기(point-note.mjs), 고친 곳 보기(fixed-look.mjs), 올라간 모습(post-look.mjs).
  // 영상은 [data-show-seat] 칸으로 물러나고 그 위아래(넓은 화면은 옆)에 글과 단추가 선다. 영상 위에 얹는 것은 over에 둔다: 영상과 늘 같은 자리, 같은 크기다.
  // leave는 방을 떠날 때 할 일, wake는 다른 앱에 갔다 왔을 때 할 일(다시 틀었으면 참), back은 Esc를 먼저 받는 함수(받았으면 참), arrows는 화살표로 영상을 앞뒤로 옮겨도 되는지. 화면을 누르고 끄는 것은 방이 tap에서 직접 듣는다.
  function seat(ms=0){
    const into=room?.el.querySelector('[data-show-seat]')?.getBoundingClientRect(),base=stage.root.getBoundingClientRect(),snug=into?.width>60&&into.height>60;
    const rect=stage.fill({ms:still?0:ms,...(snug?{into:{left:into.left-base.left,top:into.top-base.top,width:into.width,height:into.height}}:{})}),host=box.getBoundingClientRect();
    Object.assign(over.style,{left:`${(rect.left+base.left-host.left).toFixed(1)}px`,top:`${(rect.top+base.top-host.top).toFixed(1)}px`,width:`${rect.width.toFixed(1)}px`,height:`${rect.height.toFixed(1)}px`});
    return rect;
  }
  function enterRoom(name,html,{label='',ms=620,...rest}={}){
    leave();ask.hidden=true;ask.innerHTML='';backTo=null;if(state==='play')film?.pause();
    hall.innerHTML=html;hall.hidden=false;const mine=room={name,el:hall,...rest};set('room');box.dataset.room=name;if(label)tap.setAttribute('aria-label',label);
    seat(ms);setTimeout(()=>{if(room===mine)over.classList.add('is-on');},still?0:ms*.8);
    const head=hall.querySelector('h2');if(head){head.tabIndex=-1;head.focus({preventScroll:true});}if(isFilm&&film?.error)later(dead,0);
    return {el:hall,over,tap,seat,get on(){return room===mine;},where:event=>{const r=over.getBoundingClientRect();return {x:(event.clientX-r.left)/Math.max(1,r.width),y:(event.clientY-r.top)/Math.max(1,r.height)};}};
  }
  function leave({ms=-1}={}){
    if(!room)return;const last=room;room=null;last.leave?.();delete box.dataset.room;hall.hidden=true;hall.innerHTML='';over.innerHTML='';over.classList.remove('is-on');
    if(ms>=0&&!closing){set(isFilm?'pause':rests());whole(ms);}
  }

  // 휴대폰 글자판이 올라오면 남은 화면 안에 방이 통째로 들어온다: 영상은 작아지고, 물음과 적는 칸은 가려지지 않는다.
  // 글자판은 화면 아래를 덮거나(사파리, 크롬) 화면 자체를 줄인다(카카오톡 같은 앱 안 브라우저). 줄이는 쪽은 적기 전의 높이(tall)와 견줘 안다.
  const view=globalThis.visualViewport;let typed=false,tall=globalThis.innerHeight,broad=globalThis.innerWidth;
  function typing(){
    if(closing||!view)return;const writing=box.contains(doc.activeElement)&&doc.activeElement.matches('input,textarea');
    if(!writing||broad!==globalThis.innerWidth){tall=globalThis.innerHeight;broad=globalThis.innerWidth;}
    const cover=Math.max(tall,globalThis.innerHeight)-view.height*view.scale,on=writing&&cover>120&&view.scale<1.05;
    if(!on&&!typed)return;typed=on;hall.toggleAttribute('data-typing',on);
    // 눕힌 휴대폰의 보내기 물음은 화면 전체를 쓰니 방처럼 남은 화면에 맞춘다. 세운 휴대폰에서는 아래에 붙은 채 글자판 위로 올라간다.
    const flat=ask.classList.contains('is-list')&&!!globalThis.matchMedia?.('(min-width:521px) and (max-height:560px) and (min-aspect-ratio:10001/10000)').matches,fit=on?{top:`${view.offsetTop}px`,bottom:'auto',height:`${view.height}px`}:{top:'',bottom:'',height:''};
    Object.assign(hall.style,fit);ask.toggleAttribute('data-typing',on);if(flat||!on)Object.assign(ask.style,fit);
    ask.style.translate=on&&!flat&&globalThis.innerWidth<821?`0 ${Math.round(view.offsetTop+view.height-globalThis.innerHeight)}px`:'';
    if(room)seat(240);
  }
  if(view){view.addEventListener('resize',typing);view.addEventListener('scroll',typing);stops.push(()=>{view.removeEventListener('resize',typing);view.removeEventListener('scroll',typing);});}
  // 앱 안 브라우저는 창이 줄었다는 소식이 이 소식보다 먼저 오거나 이 소식이 늦을 때가 있다: 적는 칸을 누른 뒤에 한 번씩 더 잰다(창의 소식은 아래 turned가 함께 듣는다).
  if(view)listen(box,'focusin',event=>{if(event.target.matches?.('input,textarea'))for(const ms of [280,800])later(typing,ms);});

  // ── 넘기기(컷과 그림) ──
  const follow=id=>{const item=pieceOf(id);handle.choose?.(id);markStrip(line,items,id);if(say)say.textContent=item?.say||'';if(item?.words||item?.rows)box.dataset.paper='';else delete box.dataset.paper;if(list){list.hidden=!item?.rows;if(item?.rows)list.textContent=item.keep;}};
  function pick(id){if(!pieceOf(id))return;stage.show(id);if(state!=='enter')adopt();follow(id);}
  const beside=way=>items[items.findIndex(item=>item.id===here())+way]||null;
  // 영상이 화면에 가득 차는 자리로 간다. 물음이 영상 옆에 설지 아래에 설지도 그 자리에서 나온다: 가로 영상은 옆에 남는 자리가 없다. 화면을 돌리거나 창을 바꾸면 함께 다시 잰다.
  let until=0; // 들어가는 움직임이 끝나는 때. 그 사이에 화면을 돌리거나 영상의 크기를 알게 되면 남은 시간만큼에 새 자리로 간다
  // 이름과 설명이 가장자리까지 든 한 장(캐릭터 시트)은 아래 글과 띠가 덮지 않는 칸에 통째로 선다. 좁은 화면에서는 닫기 단추 아래부터다.
  const clear=()=>{const foot=one('foot'),high=stage.root.getBoundingClientRect().top,width=stage.root.clientWidth,top=width<600?one('close').getBoundingClientRect().bottom-high+8:20;return {left:0,top,width,height:Math.max(120,foot.getBoundingClientRect().top+(parseFloat(getComputedStyle(foot).paddingTop)||0)-high-12-top)};};
  function whole(ms=0){const rect=stage.fill({ms:still?0:Math.max(0,ms),...(pieceOf(here())?.page?{into:clear()}:{})});box.style.setProperty('--film-w',`${Math.round(Math.min(rect.width,stage.root.clientWidth))}px`);box.style.setProperty('--film-bottom',`${Math.round(Math.max(0,stage.root.clientHeight-rect.top-rect.height))}px`);box.classList.toggle('is-broad',(stage.root.clientWidth-rect.width)/2<400);}
  const refit=()=>{if(closing)return;if(state==='enter'){if(until)whole(until-performance.now());}else if(room)seat(260);else whole(260);}; // 방 안에서는 영상이 물러나 있는 칸에 맞춘다
  const step=way=>{const next=beside(way);if(!next)return false;if(glide){glide.to(next.id);return true;}buzz('tick');pick(next.id);refit();return true;};

  // ── 들어가고 나오기 ──
  // 검은 막이 덮는 동안은 휴대폰의 상태 줄과 주소 줄까지 어두워진다. 아이폰 사파리 26부터는 화면 끝에 새로 선 것(sx-show-edge)의 바탕색을, 그 앞과 안드로이드 크롬은 theme-color를 따라 물든다.
  const bar=doc.querySelector('meta[name="theme-color"]'),sky=bar?.content;
  const dim=on=>{doc.documentElement.classList.toggle('show-dark',on);if(bar)bar.content=on?'#000000':sky;};
  function enter(){
    stage.lift(true);
    if(first)stage.open(()=>{},{stiffness:34,damping:9.5});
    let begun=false;
    later(()=>{stage.veil('black');const ms=first?1750:900;until=performance.now()+ms;whole(ms);if(direct)begun=!!begin?.(show);},still?0:first?280:30);later(()=>dim(true),still?0:first?760:420);
    later(()=>{if(begun||!direct&&begin?.(show))return;if(isFilm){if(film)run();else set('pause');}else set(rests());box.dataset.fresh='';later(()=>{delete box.dataset.fresh;},2600);},still?120:first?1700:760);
  }
  function close({quiet=false}={}){
    if(closing)return;closing=true;dim(false);stage.sized=null;delete stage.root.dataset.told;leave();glide?.rest();if(glide)glide.watch=null;timers.forEach(clearTimeout);stops.forEach(stop=>stop());if(frame)cancelAnimationFrame(frame);
    if(film)film.pause();for(const last of loud){last.muted=true;last.loop=true;}
    if(told&&home)home.insertBefore(told,after?.parentNode===home?after:null);
    if(box.open)box.close();box.remove();doc.documentElement.classList.remove('has-show');open=null;
    // seen: 영상이 조금이라도 나왔는가(한 장면도 못 보고 닫으셨으면 본 것으로 치지 않는다).
    const played=film?.played,seen=!isFilm||!played||played.length>0&&played.end(played.length-1)>.2;
    // 부른 쪽이 먼저 방을 다시 그린다(방금 본 영상은 이제 열린 문에 걸리고 다음 할 일이 선다). 그 새 자리로 물러난다.
    onClosed({first,quiet,seen});
    stage.veil('');stage.settle();
    const seat=doc.querySelector('[data-gate]'),ms=still?0:860;
    const out=()=>{if(open)return;stage.lift(false);if(film&&isFilm){try{film.currentTime=0;}catch{}}stage.hold(false);if(doc.querySelector('[data-gate]'))doorHand()?.place(0);else stage.sleep();};
    if(seat){stage.stand(seat.getBoundingClientRect(),{ms,drift:spec.drift});setTimeout(out,ms+30);}else out();
    if(!quiet)(back?.isConnected?back:doc.querySelector('[data-gate-look],[data-gate-hand]'))?.focus?.({preventScroll:true,focusVisible:keyed});
  }

  // ── 손 ──
  // Esc와 휴대폰의 뒤로 가기(app.mjs backLayers)는 같은 길로 나온다. 방에서 고르던 것이 있으면 그것부터 한 걸음씩 되돌린다.
  const retire=()=>{if(room?.back?.())return;const step=backTo;backTo=null;if(step)step();else close();};box.sxShut=retire;box.sxSteps=()=>room?room.steps?.()||0:backTo?1:0;
  // 브라우저에 맡기면 그사이 아무것도 누르지 않고 잇달아 물러날 때 둘째부터 창을 스스로 닫아 버린다. 그래서 닫기를 우리가 맡고(closedby), 그걸 모르는 브라우저에서 닫혀 버리면 뒷정리를 해 방으로 돌아간다(검은 화면이 남지 않게).
  // 고른 단추가 사라지면 초점이 창 밖(body)에 있으므로 Esc는 문서에서 듣는다. 위에 다른 창(제작 시작 물음)이 떠 있으면 그 창의 것이다.
  if('closedBy' in box)listen(doc,'keydown',event=>{if(event.key!=='Escape'||event.isComposing||event.defaultPrevented||doc.querySelector('dialog[open]:not(.sx-show)'))return;event.preventDefault();keyed=true;retire();});
  box.addEventListener('cancel',event=>{event.preventDefault();retire();});
  box.addEventListener('close',()=>{if(!closing)close();});
  box.addEventListener('click',event=>{
    const hit=event.target.closest('button');if(!hit)return;
    if(hit.matches('[data-show-close]')){close();return;}
    if(hit.matches('[data-show-again]')){replay();return;}
    if(hit.matches('[data-show-sound]')){if(film)film.muted=false;hit.hidden=true;buzz('tick');return;}
    // 물음 목록이 걸렸을 때: 종이를 누르거나 단추를 누르면 답이 있는 목록 창으로 간다(부른 쪽이 연다).
    if(hit===list||hit===tap&&pieceOf(stage.id)?.rows){onAnswer('list',show);return;}
    const answer=hit.dataset.showAnswer;if(answer){onAnswer(answer,show);return;}
    if(hit.matches('.sx-decide-tap')){const why=box.querySelector('[data-show-why]');if(why){why.remove();if(room)seat(200);}} // 다시 보내는 동안 앞 까닭을 걷는다
    if(hit===tap&&(room||state==='enter'))return; // 방이 직접 듣는다. 들어가는 동안의 누름은 문을 두 번 누른 것이다
    if(hit===tap&&!isFilm&&stage.again()){buzz('tick');line?.refill?.();return;} // 못 받은 그림을 다시 받는다
    if(hit===tap&&!isFilm&&film){buzz('tick');if(film.paused){set('look');film.play().catch(()=>{});}else{film.pause();set('pause');}return;}
    if(hit===tap&&isFilm&&film){if(state==='play'||state==='wait')rest();else if(state==='pause'){buzz('tick');ask.hidden=true;run();}else if(state==='end'&&ask.hidden)replay();}
  });
  box.addEventListener('pointerdown',()=>{keyed=false;},true);
  box.addEventListener('keydown',event=>{
    keyed=true;if(event.target===box&&(event.key===' '||event.key==='Enter')){event.preventDefault();tap.click();return;}
    const way=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;if(!way||event.defaultPrevented||event.target.closest('input,textarea')||room&&!room.arrows)return;event.preventDefault(); // 띠가 칸을 넘겼으면 이미 막아 두었다(cut-strip.mjs)
    if(isFilm&&film){film.currentTime=clamp(film.currentTime+way,0,(film.duration||1)-.05);roll();}else step(way);
  });
  // 아래로 끌면 들판이 비치며 물러나고, 놓으면 나온다. 옆으로는 컷을 넘긴다.
  // 두 손가락으로 키운 동안에는 쉰다: 한 손가락은 키운 화면을 옮기는 데 쓴다(브라우저가 맡는다).
  const free=()=>!closing&&!room&&state!=='enter'&&!zoomed();
  stops.push(drag(tap,{axis:'y',allow:free,move:way=>stage.pull(Math.max(0,way)),end:(way,velocity,cancelled)=>{if(!cancelled&&(way>stage.root.clientHeight*.16||velocity>620&&way>18))close();else stage.pull(0,{ms:still?0:260});}}));
  if(!isFilm&&glide&&items.length>1)stops.push(glide.grip(tap,{allow:free}));
  else if(!isFilm&&items.length>1){
    let from=0;const at=way=>{const x=from+way,next=beside(x<0?1:-1);return {x:next?x:rubber(x),next};};
    stops.push(drag(tap,{axis:'x',allow:free,start:()=>{from=stage.grab();},move:way=>{const {x,next}=at(way);stage.slide(x,next?.id||'');},
      end:(way,velocity,cancelled)=>{const {x,next}=at(way),go=!cancelled&&!!next&&(Math.abs(x)>stage.root.clientWidth*.22||Math.abs(velocity)>420&&Math.sign(velocity)===Math.sign(x));if(go){buzz('tick');for(const last of loud)last.muted=true;follow(next.id);}void stage.land(go,velocity).then(done=>{if(closing)return;if(done)adopt();refit();});}}));
  }
  const turned=()=>{if(closing)return;if(state==='enter'){refit();return;}typing();if(room)seat();else whole();};globalThis.addEventListener?.('resize',turned);stops.push(()=>globalThis.removeEventListener?.('resize',turned));

  const stripEl=box.querySelector('[data-cutline]');
  if(stripEl)line=mountStrip(stripEl,isFilm?{seek:(part,on)=>{if(!film?.duration)return;ask.hidden=true;if(state==='play'||state==='wait')rest();else if(state==='end')set('pause');film.currentTime=part*film.duration;if(!film.error)putText(now,`${clock(film.currentTime)} / ${clock(film.duration)}`);if(!on)roll();}}:{pick:id=>{if(glide){glide.to(id);return;}pick(id);refit();},again:()=>{const id=nextInCell(items,here());if(id){buzz('tick');pick(id);refit();}}});
  if(glide)glide.watch=id=>{line?.mark(id);if(say)say.textContent=pieceOf(id)?.say||'';};
  stage.sized=refit;
  take();
  // 소리는 손짓 안에서만 풀린다(아이폰). 문을 연 이 순간에 한 번 불러 두고, 안에 다 들어간 뒤에 처음부터 튼다.
  if(film&&isFilm){Promise.resolve(film.play()).catch(()=>{});film.pause();try{film.currentTime=0;}catch{}}
  if(!isFilm)pick(here());
  doc.documentElement.classList.add('has-show');box.tabIndex=-1;box.autofocus=true;box.showModal();box.focus({preventScroll:true});
  const show={box,close,panel,replay,rest,finish,room:enterRoom,leave,refit,pick,isFilm,spec,get id(){return here();},get state(){return state;},get film(){return film;},get roomName(){return room?.name||'';}};
  open=show;enter();return show;
}
