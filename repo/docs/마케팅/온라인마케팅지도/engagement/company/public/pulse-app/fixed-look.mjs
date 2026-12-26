// PULSE 고친 곳 보기(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md).
// 고친 영상이 오면 처음부터 다시 보며 찾지 않는다. 말씀하신 곳으로 바로 가서 고치기 전과 뒤를 같은 자리에서 보이고, 누르고 있는 동안만 앞 시안이 비친다.
// 앞 시안은 이 자리에 들어올 때만 받는다. 두 영상을 같은 시각에 함께 틀어 손을 대는 순간 바로 바뀐다.
import {esc,prose,cutAt} from './api.mjs';
import {t} from './i18n.mjs';
import {buzz,clamp} from './touch.mjs';
import {reduced} from './motion.mjs';
import {cutStrip,mountStrip} from './cut-strip.mjs';
import {pinOf,readNote,spotOf} from './point-note.mjs';
import {previewApprovalState,underlyingStatus} from './production-context.mjs';

// 이번 시안이 고친 것: 앞 시안에 보낸 마지막 의견 묶음. 들어갔는지는 영상 화면의 「반영했어요」와 같은 판정으로 안다(담당자가 아직 확인하는 중이면 아니다).
// 이번 시안에 벌써 의견을 보냈거나, 앞 시안이 영상 파일이 아니거나, 따로 협의하기로 한 것(방향 변경)만 있으면 null.
export function fixedOf(p){
  const list=(p?.versions||[]).filter(version=>version?.kind==='preview'),now=list.at(-1),rounds=p?.studio?.feedbackRounds?.rounds||[],film=version=>!!version?.media?.url&&(version.media.mimeType||'').startsWith('video/');
  if(!film(now)||rounds.some(round=>round.versionId===now.id))return null;
  const approval=previewApprovalState(p);if(underlyingStatus(approval)==='team_review'||approval.checking===true)return null;
  const round=rounds.findLast(item=>list.some(version=>version.id===item.versionId)),prev=list.find(version=>version.id===round?.versionId);if(!film(prev))return null;
  const items=(round.items||[]).filter(item=>item.classification?.classification!=='direction_change').map(item=>({id:item.id,text:String(item.text||''),seconds:Number.isFinite(item.seconds)?item.seconds:null,said:item.classification?.scopeNote||''}));
  return items.length?{version:now.id,prev:{id:prev.id,src:prev.media.url,label:prev.label||''},items:items.sort((a,b)=>(a.seconds??1e9)-(b.seconds??1e9))}:null;
}
const short=(text,size)=>{const line=String(text||'').replace(/\s+/g,' ').trim();return line.length>size?`${cutAt(line,size-1).trimEnd()}…`:line;};

// 소리에 관한 말씀인가. 그렇다면 순간을 짚으셨어도 그림이 아니라 소리로 견준다: 소리와 함께 틀고, 누르는 동안 앞 시안의 소리를 들려드린다.
const HEARD=/소리|음악|노래|음향|음성|음량|음질|효과음|배경음|잡음|소음|내레이션|나레이션|더빙|성우|시끄|안 ?들리|안 ?들려|잘 ?들리|잘 ?들려|볼륨[을이]? ?(?:너무 |조금 |좀 |더 )?(?:크|커|작|줄|낮|높|올|내)|(?:^|[^가-힣])(?:멘트|대사(?!관|량|증))|bgm|music|song|voice|narrat|audio|volume|sound(?!s? (?:good|great|fine|nice|perfect))/i; // i18n-skip
export const heardIn=text=>HEARD.test(String(text||''));

// fixed: fixedOf가 준 것. onMore(seconds)는 더 고칠 곳 짚기로, onWhole()은 처음부터 보기로 넘긴다.
export function fixedLook(show,{fixed,cells=[],onMore=()=>{},onWhole=()=>{}}={}){
  const film=show?.film;if(!show?.isFilm||!film||!fixed?.items?.length)return false;
  const {items}=fixed,doc=show.box.ownerDocument,still=reduced(),many=items.length>1;
  let lost=false; // 앞 시안을 받지 못했다(견주지 못하니 고친 뒤만 보인다)
  // 무엇을 바꿨는지와, 어떻게 견주는지 한 줄. 칸마다의 글을 한자리에 겹쳐 두고 지금 것만 보인다: 가장 긴 글만큼 자리가 비어 있어, 칸을 옮겨도 영상이 크기를 바꾸지 않고 글에 덮이지도 않는다.
  const how=item=>lost?'':item&&heardIn(item.text)?t('화면을 누르고 있으면 고치기 전 소리가 들려요.'):t('화면을 누르고 있으면 고치기 전 모습이 보여요.');
  const words=on=>[...items,null].map((item,i)=>`<p${i===on?' class="is-on"':''}>${prose([item?.said?t('바꾼 것: {what}',{what:item.said}):'',how(item)].filter(Boolean).join('\n'))}</p>`).join('');
  const room=show.room('fixed',`<header class="sx-mark-head"><h2>${esc(t('말씀하신 곳을 고쳤어요'))}</h2><div class="sx-fixed-say" data-fixed-say>${words(0)}</div><button type="button" class="sx-show-sound" data-fixed-sound hidden>${esc(t('소리 켜기'))}</button></header>
    <div class="sx-show-seat" data-show-seat></div>
    <div class="sx-mark-foot">${cutStrip({cells:cells.length?cells:[{id:'film',sec:1}],film:true,label:t('영상 시간')})}<div class="sx-fixed-chips" data-fixed-chips>${items.map((item,i)=>`<button type="button" data-fixed="${i}" aria-pressed="false">${esc(short(readNote(item.text).rest,18))}</button>`).join('')}</div><div class="sx-show-answers"><button type="button" class="sx-go" data-fixed-more><span>${esc(t('더 고칠 곳이 있어요'))}</span></button><button type="button" class="sx-go is-solid" data-fixed-whole><span>${esc(t('처음부터 보기'))}</span></button></div></div>`,{label:t('누르고 있으면 고치기 전 모습이 보여요'),leave,wake});
  const say=room.el.querySelector('[data-fixed-say]'),sound=room.el.querySelector('[data-fixed-sound]'),chips=[...room.el.querySelectorAll('[data-fixed]')],stripEl=room.el.querySelector('[data-cutline]');
  const old=doc.createElement('video'),badge=doc.createElement('b');old.className='sx-was';old.muted=true;old.playsInline=true;old.preload='auto';old.disableRemotePlayback=true;old.src=fixed.prev.src;badge.className='sx-was-mark';room.over.append(old,badge);free();
  const stops=[],listen=(node,type,run,options)=>{node?.addEventListener(type,run,options);stops.push(()=>node?.removeEventListener(type,run,options));};
  // now: 지금 보는 곳 {item,from,to}. before: 고치기 전부터 보이는 첫머리. laps: 고친 뒤를 되풀이한 수. touched: 손을 대면 저절로 넘어가지 않는다.
  let now=null,index=-1,before=false,held=false,laps=0,touched=false,gone=false,frame=0,pin=null;
  // aim: 가려는 자리. asked: 가 달라고 한 때, met: 두 영상을 그 자리에 세운 때, began: 닿아서 보이기 시작한 때(0이면 아직 가는 중이라 점도 표시도 세우지 않는다).
  // seen: 앞 시안이 한 번이라도 그려졌다. loud: 누르기 전에 고친 뒤의 소리가 켜져 있었다.
  let aim=0,asked=0,met=0,began=0,seen=false,slid=false,moved=0,lead=.12,loud=false;
  const long=()=>film.duration||0,secs=cells.map(cell=>cell.sec>0?cell.sec:1),total=secs.reduce((sum,sec)=>sum+sec,0),whole=()=>now?.item?.seconds===null,aloud=()=>whole()||!!now?.item&&heardIn(now.item.text),there=node=>node.readyState>=2&&!node.seeking;
  const line=mountStrip(stripEl,{seek:(part,on)=>{touched=true;const at=part*long();if(on){film.pause();old.pause();film.currentTime=at;old.currentTime=twin(at);return;}look({item:null,at,...around(at)});}});
  // 두 시안의 길이가 다르면(장면을 늘리거나 줄인 때) 같은 비율의 자리를 견준다. 짚으신 순간(seconds)은 앞 시안의 초라, 고친 영상에서는 here로 옮겨 찾는다.
  const even=()=>Number.isFinite(old.duration)&&old.duration>0&&long()&&Math.abs(old.duration-long())>.6?old.duration/long():1,twin=at=>at*even(),here=seconds=>seconds/even();
  const placeOf=item=>item.seconds===null?{from:0,to:long()}:(heardIn(item.text)?listenAt:around)(clamp(here(item.seconds),0,Math.max(0,long()-.1)));
  // 소리는 컷을 넘어 이어지고 짧게 끊으면 견주기 어렵다: 그 순간의 조금 앞부터 6초 남짓을 들려드린다.
  const listenAt=at=>{const from=clamp(at-1.3,0,Math.max(0,long()-2));return {from,to:clamp(at+5,from+.6,long())};};
  // 되풀이할 곳: 컷을 알면 그 컷 안(앞뒤 컷이 스치지 않게 조금 안쪽), 모르면 그 순간의 앞뒤. 길어도 4초.
  function around(at){
    const end=long();let from=at-1.3,to=at+2;
    if(cells.length>1){let start=0;for(const sec of secs){const next=start+sec/total*end;if(at<next||next>=end-.01){from=start+.08;to=next-.08;break;}start=next;}if(to-from>4){from=clamp(at-1.6,from,to-4);to=from+4;}}
    from=clamp(from,0,Math.max(0,end-.6));return {from,to:clamp(to,from+.6,end)};
  }
  const cutAt=at=>{let start=0;for(const [i,sec]of secs.entries()){start+=sec/total*long();if(at<start)return i;}return secs.length-1;};
  function paint(){
    const was=seen&&(held||before);room.over.dataset.was=was?'on':'';badge.textContent=was?t('고치기 전'):t('고친 뒤');
    pin?.classList.toggle('is-off',!before&&laps>0);
  }
  const turn=()=>now?.item?index:items.length;
  function tell(){[...say.querySelectorAll('p')].forEach((line,i)=>{line.classList.toggle('is-on',i===turn());more(line);});}
  const more=line=>line.toggleAttribute('data-more',line.scrollTop+line.clientHeight<line.scrollHeight-3); // 자리보다 긴 글이면 아래 끝을 옅게 해 더 있다고 알린다
  // 소리를 켜는 단추가 서거나 걷히면 머리글의 높이가 달라진다. 영상이 물러날 자리를 다시 잰다.
  function offer(on){if(sound.hidden===!on)return;sound.hidden=!on;room.seat?.(still?0:240);}
  function look(next,{auto=false}={}){
    now=next;laps=0;held=false;slid=false;old.muted=true;const item=next.item;
    chips.forEach((chip,i)=>chip.setAttribute('aria-pressed',String(!!item&&i===index)));if(item)chips[index].scrollIntoView?.({block:'nearest',inline:'center',behavior:still?'auto':'smooth'});
    tell();
    pin?.remove();pin=null;const spot=item?spotOf(item.id)||(place=>place>=0?{x:(place%3*2+1)/6,y:(Math.floor(place/3)*2+1)/6}:null)(readNote(item.text).place):null;
    if(spot){pin=pinOf(doc,{...spot,label:short(readNote(item.text).rest,26)});room.over.append(pin);if(spot.y<.36)pin.classList.add('is-low');}
    // 위쪽 구석의 「고치기 전」 표시와 점이 만나지 않게: 이름표는 점 아래에 걸고, 점이 왼쪽 위면 표시가 오른쪽으로 비켜선다.
    badge.dataset.side=spot&&spot.x<.42&&spot.y<.3?'right':'';
    const lit=cells.length>1&&!aloud()?cutAt((next.from+next.to)/2):-1;[...stripEl.querySelectorAll('[data-cut-cell]')].forEach((cell,i)=>cell.classList.toggle('is-dim',lit>=0&&i!==lit));
    // 소리나 전체를 고친 것만 소리와 함께 튼다. 그림을 견주느라 짧은 자리를 되풀이하는 동안에는 소리를 끈다.
    before=!aloud()&&!still&&!lost;asked=performance.now();began=0;room.over.dataset.wait='';film.loop=false;film.muted=!aloud();offer(false);if(!auto)buzz('tick');
    aim=still&&!aloud()?clamp(item?here(item.seconds):next.at??next.from,next.from,next.to):next.from;meet(); // 움직임을 줄인 화면은 되풀이하지 않고 바로 그 순간에 선다
    if(aloud())film.play().catch(error=>{if(gone||error?.name==='AbortError')return;film.muted=true;offer(aloud());film.play().catch(()=>{});});
    paint();
  }
  const go=(i,options)=>{index=clamp(i,0,items.length-1);const item=items[index];look({item,...placeOf(item)},options);};
  const play=node=>{if(node.paused)node.play().catch(()=>{});};
  // 두 영상을 그 자리에 세운다. 앞 시안은 틀어야 받기 시작하는 휴대폰이 있어, 아직 그려진 적이 없으면 틀어 둔다.
  function meet(){
    met=performance.now();film.pause();film.currentTime=aim;if(aloud()||lost){old.pause();return;}
    if(seen)old.pause();else play(old);old.currentTime=twin(aim);
  }
  // 닿았는가. 둘 다 그 자리에 서면 함께 튼다. 앞 시안이 아직 오는 중이면 그동안 고친 뒤 모습을 되풀이하고, 6초가 넘으면 고친 뒤부터 보인다.
  function land(){
    if(!there(film))return;const time=performance.now(),slow=before&&!there(old);
    if(slow&&time-asked<6000){if(time-met>(seen?2500:450)){play(film);if(film.currentTime>=now.to-.04||film.ended)film.currentTime=now.from;}return;}
    if(slow)before=false;
    if(before&&Math.abs(film.currentTime-aim)>.25){aim=now.from;meet();return;} // 기다리는 동안 흘러간 만큼 되돌아와 함께 시작한다
    began=time;delete room.over.dataset.wait;paint();
    if(still&&!aloud()){pose();return;}
    play(film);if(!aloud()&&!lost)play(old);
  }
  function tick(){
    if(gone)return;frame=requestAnimationFrame(tick);if(!now||!long())return;
    if(line.held){slid=true;room.over.dataset.wait='';return;} // 띠를 문지르는 동안에는 손이 정한 자리에 선다
    if(slid){const at=film.currentTime;look({item:null,at,...around(at)});return;}
    line.at(film.currentTime/long());if(!began){land();return;}if(still)return;
    const end=film.currentTime>=now.to-.04||film.ended;
    // 고치기 전을 2.1초(짧은 자리는 끝까지) 보이고 나서 같은 자리를 고친 뒤로 다시 튼다.
    if(before&&(end||performance.now()-began>2100)){before=false;back();paint();}
    else if(end){laps++;paint();if(!touched&&many&&index<items.length-1&&laps>=(aloud()?1:2)){go(index+1,{auto:true});return;}back();}
    follow();
  }
  const pose=()=>{old.pause();if(seen)old.currentTime=twin(film.currentTime);}; // 움직임을 줄인 화면: 두 영상이 같은 순간에 멈춰 선다
  function back(){film.currentTime=now.from;play(film);if(lost||aloud()&&!held)return;old.currentTime=twin(now.from);play(old);}
  // 두 영상을 같은 순간에 맞춘다. 조금 어긋나면 빠르기로 따라잡고, 많이 어긋나면 옮기는 데 걸린 만큼 앞을 겨눠 한 번 옮긴다(느린 휴대폰에서 옮기기가 꼬리를 물지 않게).
  function follow(){
    if(aloud()||lost||film.paused||!there(film)||!there(old))return;
    const off=old.currentTime-twin(film.currentTime),pace=Math.abs(off)<.05?1:Math.abs(off)<.6?off>0?.8:1.25:0;
    if(pace){const rate=clamp(pace*even(),.25,4);if(Math.abs(old.playbackRate-rate)>.01)old.playbackRate=rate;return;}
    const time=performance.now();if(time-moved<900)return;moved=time;old.playbackRate=clamp(even(),.25,4);old.currentTime=twin(film.currentTime+lead);
    old.addEventListener('seeked',()=>{lead=clamp((performance.now()-time)/1000,.03,.7);},{once:true});
  }
  function hold(on){if(held===on||lost)return;held=on;touched=true;before=false;buzz('tick');if(aloud())hear(on);else if(on&&!seen)play(old);paint();}
  // 소리나 영상 전체를 고친 곳은 누르는 동안 앞 시안이 제 소리와 함께 그 자리에서 이어지고, 고친 뒤의 소리는 잠깐 꺼진다. 앞 시안의 소리가 막히면 모습만이라도 보인다.
  function hear(on){
    if(!on){old.muted=true;old.pause();film.muted=!loud;return;}
    loud=!film.muted;film.muted=true;old.muted=!loud;old.playbackRate=1;old.currentTime=twin(film.currentTime);
    old.play().catch(error=>{if(gone||!held||error?.name==='AbortError')return;old.muted=true;play(old);});
  }
  // 아이폰은 누르는 손짓 안에서 한 번 튼 영상만 그 뒤로 소리를 낼 수 있다. 단추를 누르실 때마다 앞 시안도 한 번 불러 둔다(곧바로 멈춰 들리지 않는다).
  function free(){const was=old.paused;old.play().catch(()=>{});if(was)old.pause();}

  listen(room.tap,'pointerdown',event=>{if(event.button!==0||event.isPrimary===false)return;try{room.tap.setPointerCapture(event.pointerId);}catch{}hold(true);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(room.tap,type,()=>hold(false));listen(room.tap,'click',free);
  listen(room.tap,'contextmenu',event=>event.preventDefault()); // 길게 누르는 자리라 휴대폰의 길게 누르기 메뉴를 세우지 않는다
  listen(room.tap,'keydown',event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();if(!event.repeat)hold(true);}});listen(room.tap,'keyup',event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();hold(false);}});listen(room.tap,'blur',()=>hold(false));
  listen(say,'scroll',event=>{if(event.target!==say)more(event.target);},true);
  // 앞 시안이 처음 그려지면 견줄 수 있다. 길이를 알게 되면 짝이 되는 자리로 다시 옮긴다. 받지 못하면 견주는 말을 걷는다.
  listen(old,'loadedmetadata',()=>{if(even()!==1){ticks();if(now?.item&&!whole()){const on=held;look({item:now.item,...placeOf(now.item)},{auto:true});if(on)hold(true);return;}}old.currentTime=twin(began?film.currentTime:aim);});listen(old,'loadeddata',()=>{seen=true;if(still&&began)pose();paint();});
  listen(old,'error',()=>{if(held)hold(false);lost=true;seen=held=before=false;say.innerHTML=words(turn());tell();room.seat?.(still?0:240);paint();});
  listen(room.el,'click',event=>{
    const hit=event.target.closest('button');if(!hit)return;free();
    if(hit.dataset.fixed){touched=true;go(Number(hit.dataset.fixed));return;}
    if(hit===sound){film.muted=false;offer(false);buzz('tick');return;}
    if(hit.matches('[data-fixed-more]')){buzz('tick');onMore(now&&!whole()?now.item?here(now.item.seconds):film.currentTime:null);return;}
    if(hit.matches('[data-fixed-whole]'))onWhole();
  });
  // 다른 앱에 갔다 오면 두 영상이 멈춰 있다. 보던 곳을 처음부터 다시 보여 드린다. 움직임을 줄인 화면은 멈춰 선 그림이라 그림만 되살린다(premiere.mjs).
  function wake(){if(!now||still&&!aloud())return false;if(!line.held)look(now,{auto:true});return true;}
  function leave(){gone=true;cancelAnimationFrame(frame);stops.forEach(stop=>stop());film.pause();film.muted=false;old.pause();old.removeAttribute('src');old.load();}
  const start=()=>{if(gone)return;ticks();go(0,{auto:true});frame=requestAnimationFrame(tick);};
  // 띠 위의 노란 점: 말씀하신 순간들. 휴대폰을 눕히거나 창이 바뀌면 띠의 폭을 따라 다시 선다.
  function ticks(){
    for(const last of stripEl.querySelectorAll('.sx-cutline-tick'))last.remove();
    const cellEls=[...stripEl.querySelectorAll('[data-cut-cell]')];
    for(const item of items){if(item.seconds===null)continue;const at=here(item.seconds),i=cells.length?cutAt(at):0,cell=cellEls[i];if(!cell)continue;const first=secs.slice(0,i).reduce((sum,sec)=>sum+sec,0)/(total||1)*long(),wide=cells.length?secs[i]/total*long():long(),dot=doc.createElement('i');dot.className='sx-cutline-tick';dot.setAttribute('aria-hidden','true');dot.style.left=`${Math.round(cell.offsetLeft+cell.offsetWidth*clamp((at-first)/(wide||1),0,1))}px`;stripEl.append(dot);}
  }
  listen(globalThis,'resize',()=>{if(long())ticks();tell();});
  if(long())start();else listen(film,'loadedmetadata',start,{once:true});
  return true;
}
