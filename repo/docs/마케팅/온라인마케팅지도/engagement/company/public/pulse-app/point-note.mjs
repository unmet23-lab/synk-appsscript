// PULSE 고칠 곳 짚기(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md).
// 상영 안에서 화면을 누르면 그 자리에 점이 서고, 무엇을 어떻게 바꿀지 낱말로 고른다. 글로 풀어 쓰지 못해도 「몇 초의 어디, 무엇을 어떻게」가 그대로 전해진다.
// 서버는 글과 초만 받는다. 누른 자리는 아홉 칸의 말로 적고(화면 오른쪽 아래, 제품: 더 밝게), 정확한 자리는 이 기기만 기억해 점을 제자리에 다시 세운다.
// 하나를 남길 때마다 바로 담는다(영상은 서버의 초안, 장면 이미지는 이 기기의 쓰던 글). 보내기 전에 창을 닫아도 잃지 않는다.
import {esc,prose,clock,cutAt} from './api.mjs';
import {t,k} from './i18n.mjs';
import {buzz,clamp} from './touch.mjs';
import {cutStrip,mountStrip} from './cut-strip.mjs';
import {roundTerms,countedRounds,roundSent} from './feedback-rounds-view.mjs';

const PLACES=[k('화면 왼쪽 위'),k('화면 가운데 위'),k('화면 오른쪽 위'),k('화면 왼쪽 가운데'),k('화면 한가운데'),k('화면 오른쪽 가운데'),k('화면 왼쪽 아래'),k('화면 가운데 아래'),k('화면 오른쪽 아래')];
// 같은 자리의 영어 이름(i18n/en.mjs와 같다). 한 방을 두 언어로 함께 보는 때가 있어, 어느 말로 남겼든 점이 제자리에 선다(12-25 검수).
const PLACES_EN=['Top left','Top center','Top right','Middle left','Center','Middle right','Bottom left','Bottom center','Bottom right'];
// 낱말은 자주 받는 부탁이다. write는 고른 뒤에 글을 받고, move는 옮길 곳을 한 번 더 누르게 한다.
const PARTS={
  product:{name:k('제품'),ask:k('제품을 어떻게 바꿀까요?'),how:[k('더 밝게'),k('더 크게'),k('더 선명하게'),k('가운데로')]},
  model:{name:k('모델'),ask:k('모델을 어떻게 바꿀까요?'),how:[k('표정을 더 밝게'),k('얼굴을 더 환하게'),k('정면을 보게'),k('제품이 잘 보이게')]},
  text:{name:k('글자'),ask:k('글자를 어떻게 바꿀까요?'),how:[k('더 크게'),k('더 잘 보이게')],write:k('문구 바꾸기'),move:k('자리 옮기기')},
  back:{name:k('배경'),ask:k('배경을 어떻게 바꿀까요?'),how:[k('더 밝게'),k('더 흐리게'),k('더 깔끔하게'),k('더 따뜻하게')]},
  sound:{name:k('소리'),ask:k('소리를 어떻게 바꿀까요?'),how:[k('음악을 더 작게'),k('음악을 더 잔잔하게'),k('목소리를 더 크게'),k('목소리를 더 천천히')]},
};
export const placeOf=(x,y)=>clamp(Math.floor(y*3),0,2)*3+clamp(Math.floor(x*3),0,2);
const middleOf=place=>({x:(place%3*2+1)/6,y:(Math.floor(place/3)*2+1)/6});
export function noteText({place=-1,part='',how=''}){
  const where=place>=0?t(PLACES[place]):'',what=PARTS[part]?t(PARTS[part].name):'';
  return where&&what?t('{place}, {part}: {how}',{place:where,part:what,how}):where||what?t('{part}: {how}',{part:where||what,how}):how;
}
// 적어 둔 글에서 자리를 다시 읽는다(다른 기기에서 열었거나 이 기기가 자리를 잊은 때). 손으로 쓴 글이라 자리가 없으면 -1.
export function readNote(text){
  const line=String(text||'');
  for(const [place,name]of PLACES.entries())for(const word of new Set([t(name),name,PLACES_EN[place]]))if(line.startsWith(`${word}, `)||line.startsWith(`${word}: `))return {place,rest:line.slice(word.length+2)};
  return {place:-1,rest:line};
}
// 이 기기가 기억하는 정확한 자리. 못 쓰는 브라우저면 이번 화면에서만 기억한다.
const SPOTS='synk-pulse-spots-v1',held=new Map();
const readSpots=()=>{try{const kept=JSON.parse(globalThis.localStorage?.getItem(SPOTS)||'[]');return Array.isArray(kept)?kept.filter(row=>Array.isArray(row)&&row.length===3):[];}catch{return [];}};
export const spotOf=id=>held.get(id)||(row=>row?{x:row[1],y:row[2]}:null)(readSpots().find(([key])=>key===id));
export function keepSpot(id,{x,y}){
  if(!id||!(x>=0))return;const spot={x:Math.round(x*1000)/1000,y:Math.round(y*1000)/1000};held.set(id,spot);if(String(id).startsWith('example:'))return; // 둘러보기 예시는 기기에 적지 않는다
  try{globalThis.localStorage?.setItem(SPOTS,JSON.stringify([...readSpots().filter(([key])=>key!==id),[id,spot.x,spot.y]].slice(-80)));}catch{}
}
// 점 하나와 그 위의 이름표. 고친 곳 보기(fixed-look.mjs)도 같은 점을 쓴다.
export function pinOf(doc,{x,y,label='',state=''}){
  const pin=doc.createElement('div'),dot=doc.createElement('i'),tag=doc.createElement('b');pin.className='sx-mark-pin';pin.append(dot,tag);placePin(pin,{x,y,label,state});return pin;
}
export function placePin(pin,{x,y,label='',state=''}){
  pin.style.left=`${(x*100).toFixed(2)}%`;pin.style.top=`${(y*100).toFixed(2)}%`;
  // 이름표는 점 위에 서고, 위쪽 끝에서는 아래로, 양옆 끝에서는 안쪽으로 비켜선다.
  pin.classList.toggle('is-low',y<.16);pin.dataset.side=x<.3?'left':x>.7?'right':'';if(state)pin.dataset.state=state;else delete pin.dataset.state;
  const tag=pin.querySelector('b');if(tag.textContent!==label)tag.textContent=label;tag.hidden=!label;
}
const brief=(text,size=26)=>{const line=String(text||'').replace(/\s+/g,' ').trim();return line.length>size?`${cutAt(line,size-1).trimEnd()}…`:line;};

// ── 짚기 한 방 ── 영상이면 띠를 문질러 순간을 고르고, 장면 이미지면 칸을 눌러 장면을 고른다.
// notes: 이미 적어 둔 것 [{id,text,seconds,cell}]. save(note)는 하나를 담고 그 id를, drop(note)는 하나를 뺀다. 둘 다 실패하면 던진다. send()는 보내기 물음으로 넘긴다.
// lost: 지난번에 저장하지 못한 채 닫은 것(붉게 선다). onLost(notes): 이번에 저장하지 못한 채 닫은 것.
// shut(): 남길 곳이 닫혔는지(함께 보는 분이 먼저 확정했거나 새 시안이 왔다). 다시 남겨도 되지 않으니 「다시 남길까요」라고 묻지 않고, 담지 못한 것을 onShut(notes)에 넘긴다.
// list(): 담긴 것 모두. 같은 방을 함께 보는 분이 남긴 것도 다음 저장 때 여기 선다. sendLabel(count): 보내기 단추의 글(없으면 「고칠 곳 N개 보내기」).
export function pointRoom(show,{cells=[],notes:kept=[],parts=['product','model','text','back'],max=20,at=null,lead='',list=()=>[],shelf=shelfOf('',new Map()),onLost=()=>{},shut=()=>false,onShut=()=>{},sendLabel=null,save=async()=>'',drop=async()=>{},send=()=>{}}={}){
  const isFilm=show.isFilm,doc=show.box.ownerDocument,film=show.film,strip=cutStrip(isFilm?{cells:cells.length?cells:[{id:'film',sec:1}],film:true,label:t('영상 시간')}:{cells,pick:show.id});
  const room=show.room('mark',`<header class="sx-mark-head"><h2 data-mark-ask aria-live="polite"></h2>${lead?`<p>${esc(lead)}</p>`:''}</header>
    <div class="sx-show-seat" data-show-seat></div>
    <div class="sx-mark-foot">${strip}<div class="sx-mark-chips" data-mark-chips></div><button type="button" class="sx-go is-solid" data-mark-send><span></span></button></div>`,{label:t('고칠 곳 누르기'),arrows:isFilm,back:retreat,steps:()=>step==='idle'?0:(step==='write'||step==='move'?2:1)+(step!=='part'&&step!=='open'&&pick.x>=0?1:0),leave});
  const one=name=>room.el.querySelector(`[data-mark-${name}]`),ask=one('ask'),chips=one('chips'),sendButton=one('send'),stripEl=room.el.querySelector('[data-cutline]');
  const stops=[],listen=(node,type,run,options)=>{node?.addEventListener(type,run,options);stops.push(()=>node?.removeEventListener(type,run,options));};
  const stand=note=>{const read=readNote(note.text),spot=spotOf(note.id)||(read.place>=0?middleOf(read.place):{x:-1,y:-1});return {...note,...spot,state:''};};
  let notes=kept.map(stand);
  let step='idle',pick=null,open=null,last=null,told='',queue=Promise.resolve(),gone=false,drawn='',want=null;const pins=new Map();

  // ── 지금 보는 장면 ──
  const long=()=>film?.duration||0,now=()=>want??film?.currentTime??0,secs=cells.length?cells.map(cell=>cell.sec>0?cell.sec:1):[1],total=secs.reduce((sum,sec)=>sum+sec,0);
  const cutAt=seconds=>{let rest=clamp(seconds/Math.max(.1,long()),0,1)*total,i=0;while(i<secs.length-1&&rest>=secs[i]){rest-=secs[i];i++;}return i;};
  const here=note=>isFilm?note.seconds!==null&&note.seconds!==undefined&&(cells.length>1?cutAt(note.seconds)===cutAt(now()):Math.abs(note.seconds-now())<1.6):note.cell===show.id;
  const line=mountStrip(stripEl,isFilm?{seek:(part,on)=>{keepTyped();cancel();goTo(part*long());if(!on)draw();}}:{pick:id=>{keepTyped();cancel();show.pick(id);room.seat(0);draw();}});
  // 문지르는 동안 앞의 되감기가 끝나기 전에 또 부르면 화면이 밀린다. 마지막으로 바란 자리만 남겨 두었다가 이어서 간다.
  function goTo(seconds){if(!film)return;const next=clamp(seconds,0,Math.max(0,long()-.04));line.at(next/Math.max(.1,long()));if(film.seeking){want=next;return;}want=null;film.currentTime=next;}

  // ── 그리기 ── 물음 한 줄, 낱말, 점, 띠 위의 노란 점, 보내기 단추.
  const words=()=>{
    if(told)return told;
    if(step==='part')return t('여기는 무엇인가요?');
    if(step==='how'||step==='write')return pick.write?t('어떤 문구로 바꿀까요?'):t(PARTS[pick.part].ask);
    if(step==='move')return t('어디로 옮길까요?\n옮길 곳을 눌러 주세요');
    if(step==='open')return open.state==='lost'?t('저장하지 못했어요.\n다시 남길까요?'):brief(readNote(open.text).rest,40);
    if(notes.length>=max)return t('한 번에 {count}개까지\n모을 수 있어요',{count:max});
    return notes.length?t('더 고칠 곳이 있으면\n이어서 눌러 주세요'):isFilm?t('장면을 고르고\n고칠 곳을 눌러 주세요'):t('고치고 싶은 곳을\n눌러 주세요');
  };
  const chip=(attrs,text)=>`<button type="button" ${attrs}>${esc(text)}</button>`,backChip=()=>`<button type="button" class="is-back" data-mark-do="back" aria-label="${esc(t('다시 고르기'))}"></button>`;
  const partList=()=>[...parts,...(isFilm&&step==='idle'?['sound']:[])];
  function chipsNow(){
    if(step==='idle'||step==='part')return notes.length>=max?'':partList().map(id=>chip(`data-mark-part="${id}"`,t(PARTS[id].name))).join('');
    if(step==='how'){const part=PARTS[pick.part];return backChip()+part.how.map((how,i)=>chip(`data-mark-how="${i}"`,t(how))).join('')+(part.write?chip('data-mark-do="copy"',t(part.write)):'')+(part.move?chip('data-mark-do="move"',t(part.move)):'')+chip('data-mark-do="write"',t('직접 적기'));}
    if(step==='write')return `<form data-mark-form>${backChip()}<input name="note" type="text" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="${esc(pick.write?t('바꿀 문구'):t('예) 병을 조금 왼쪽으로'))}" aria-label="${esc(words())}"><button type="submit">${esc(t('남기기'))}</button></form>`;
    if(step==='move')return backChip()+chip('data-mark-do="anywhere"',t('자리는 맡길게요'));
    if(step==='open')return (open.state==='lost'?chip('data-mark-do="again"',t('다시 남기기')):'')+chip('data-mark-do="drop"',t('빼기'))+chip('data-mark-do="shut"',t('그대로 둘게요'));
    return '';
  }
  function draw({focus=false}={}){
    if(gone)return;
    const text=words();if(ask.textContent!==text)ask.textContent=text;
    const sign=[step,pick?.part||'',pick?.write||'',open?.id||'',open?.state||'',notes.length>=max].join('|');
    if(sign!==drawn){drawn=sign;chips.innerHTML=chipsNow();chips.dataset.step=step;room.el.dispatchEvent(new Event('sx-step')); // 누름 없이 선 물음(저장 실패)과 끌어서 찍은 점도 뒤로 가기 한 걸음이다(app.mjs backSoon)
      if(step==='write'||focus)chips.querySelector('input,button:not(.is-back)')?.focus({preventScroll:true});}
    // 점: 지금 장면의 것만 선다. 이름표는 방금 남긴 것과 누른 것에만 붙인다(여럿이 서면 그림을 가린다).
    const shown=new Set();
    for(const note of notes)if(note.x>=0&&here(note)){shown.add(note);const look={x:note.x,y:note.y,state:note.state,label:note===open||note===last&&step==='idle'?brief(readNote(note.text).rest):''};let pin=pins.get(note);if(!pin){pin=pinOf(doc,look);pins.set(note,pin);room.over.append(pin);}else placePin(pin,look);}
    if(pick?.x>=0){shown.add(pick);const look={x:pick.x,y:pick.y,label:pick.part?t(PARTS[pick.part].name):''};let pin=pins.get(pick);if(!pin){pin=pinOf(doc,look);pins.set(pick,pin);room.over.append(pin);}else placePin(pin,look);}
    for(const [note,pin]of pins)if(!shown.has(note)){pin.remove();pins.delete(note);}
    ticks();
    const count=notes.length,label=count?sendLabel?.(count)||t('고칠 곳 {count}개 보내기',{count}):t('고칠 곳 보내기'),word=sendButton.querySelector('span');if(word.textContent!==label)word.textContent=label;if(sendButton.dataset.busy===undefined)sendButton.disabled=!count;
  }
  function ticks(){
    for(const old of stripEl.querySelectorAll('.sx-cutline-tick'))old.remove();
    const cellEls=[...stripEl.querySelectorAll('[data-cut-cell]')],seen=new Set();
    for(const note of notes){
      if(isFilm&&!Number.isFinite(note.seconds))continue;
      const index=isFilm?cells.length?cutAt(note.seconds):0:cells.findIndex(cell=>cell.id===note.cell),cell=cellEls[index];if(!cell)continue;
      const before=secs.slice(0,index).reduce((sum,sec)=>sum+sec,0),part=isFilm?clamp((note.seconds/Math.max(.1,long())*(total||1)-before)/(secs[index]||1),0,1):.5,x=Math.round(cell.offsetLeft+cell.offsetWidth*part);if(seen.has(x))continue;seen.add(x);
      const tick=doc.createElement('i');tick.className='sx-cutline-tick';tick.setAttribute('aria-hidden','true');tick.style.left=`${x}px`;stripEl.append(tick);
    }
  }

  // ── 담기 ── 하나씩 차례로 보낸다(서버는 판 번호가 맞을 때만 받는다). 실패한 점은 붉게 남고, 누르면 다시 남길 수 있다.
  // 뺀 것(out)은 빼는 요청이 닿기 전에 다른 저장이 끝나도 목록에서 되살아나지 않는다. 담는 도중에 뺀 것은 담긴 뒤에 뺀다.
  // dropped: 저장하지 못했다고 보여 드린 채로 뺀 것. 사실은 닿아 있었으면(답만 끊긴 때) 목록에 나타나는 대로 마저 뺀다.
  const out=new Set(),dropped=[],twin=other=>item=>!item.id&&item.text===other.text&&(item.seconds??null)===(other.seconds??null);
  // 지금 적고 계신 말과, 그것을 고칠 곳 하나로 세운 꼴. 「남기기」를 누른 때와 남길 곳이 닫혀 넘기는 때가 같다.
  const typing=()=>{const words=step==='write'?(chips.querySelector('[name="note"]')?.value||'').replace(/\s+/g,' ').trim():'';return words&&pick.write?t('문구 바꾸기 「{words}」',{words}):words;};
  const noteOf=how=>({id:'',text:noteText({place:pick.place,part:pick.part,how}),seconds:pick.part==='sound'?null:pick.seconds,cell:pick.cell,x:pick.x,y:pick.y});
  function keep(note){
    note.state='saving';const run=queue.then(()=>notes.includes(note)?save(note):'');queue=run.catch(()=>{});
    run.then(id=>{
      if(id)note.id=id;note.state='';shelf.take(note);if(!notes.includes(note)){if(note.id)discard(note);return;}
      keepSpot(note.id,note);
      const all=list(),ids=new Set(all.map(item=>item.id));if(all.length)notes=notes.filter(item=>item.state||!item.id||ids.has(item.id));
      const known=new Set(notes.map(item=>item.id));for(const other of all){
        if(known.has(other.id)||out.has(other.id))continue;
        const mine=notes.find(twin(other)),ghost=mine?-1:dropped.findIndex(twin(other));
        if(mine){if(mine.state==='lost'){mine.id=other.id;mine.state='';keepSpot(mine.id,mine);if(open===mine)cancel();}}
        else if(ghost>=0){dropped.splice(ghost,1);discard(stand(other));}
        else notes=[...notes,stand(other)];
      }
    },()=>{if(!notes.includes(note)){if(!note.id)dropped.push(note);return;}note.state='lost';if(shut()){const how=typing(),rows=[...notes.filter(item=>item.state),...(how?[noteOf(how)]:[])];/* 그사이 적고 계시던 다음 말까지 함께 넘긴다 */notes=notes.filter(item=>!item.state);cancel();shelf.take(...rows);onShut(rows);return;}shelf.put(note);if(gone){onLost();return;}if(step==='idle'){told='';open=note;step='open';}}).then(()=>draw());
  }
  function discard(note){
    out.add(note.id);const run=queue.then(()=>drop(note));queue=run.catch(()=>{});
    run.catch(()=>{out.delete(note.id);if(!notes.includes(note))notes=[...notes,note];told=t('빼지 못했어요.\n다시 눌러 주세요.');draw();});
  }
  function add(how){
    const note=noteOf(how);
    // 점은 그 자리에 그대로 서 있고 이름표만 바뀐다.
    const pin=pins.get(pick);if(pin){pins.delete(pick);pins.set(note,pin);}
    notes=[...notes,note];last=note;pick=null;step='idle';told='';buzz('set');keep(note);draw();
  }
  // 적던 글이 있으면 먼저 남긴다. 「남기기」 대신 보내기나 그림, 띠, 닫기를 누르셔도 쓰신 글이 말없이 사라지지 않는다.
  function keepTyped(){const how=typing();if(!how)return false;add(how);return true;}
  function remove(note){notes=notes.filter(item=>item!==note);if(last===note)last=null;open=null;step='idle';buzz('tick');draw();shelf.take(note);if(note.state==='lost'&&!note.id)dropped.push(note);if(note.id&&note.state!=='saving')discard(note);}
  function cancel(){told='';pick=null;open=null;if(step!=='idle')step='idle';}
  function retreat(){if(step==='idle')return false;if(step==='write'||step==='move'){step='how';pick.write=false;}else if(step==='how'&&pick.x>=0){step='part';pick.part='';}else cancel();draw({focus:true});return true;}

  // ── 손 ── 닿는 순간 점이 서고, 누른 채 움직이면 점이 따라온다. 떼면 묻는다.
  let hand=null;
  const inside=({x,y})=>x>-.05&&x<1.05&&y>-.03&&y<1.03,snap=({x,y})=>({x:clamp(x,.015,.985),y:clamp(y,.01,.99)});
  const nearest=({x,y})=>{const box=room.over.getBoundingClientRect();let best=null,gap=24;for(const note of notes)if(note.x>=0&&here(note)){const far=Math.hypot((note.x-x)*box.width,(note.y-y)*box.height);if(far<gap){gap=far;best=note;}}return best;};
  listen(room.tap,'pointerdown',event=>{
    if(event.button!==0||event.isPrimary===false||hand)return;const at=room.where(event);if(!inside(at))return;
    try{room.tap.setPointerCapture(event.pointerId);}catch{}
    keepTyped();
    if(step==='move'){hand={id:event.pointerId,move:true};Object.assign(pick,{to:snap(at)});buzz('tick');return;}
    const old=nearest(at);if(old){hand={id:event.pointerId,old};return;}
    if(notes.length>=max){told='';draw();return;}
    told='';open=null;last=null;pick={...snap(at),part:'',place:-1,seconds:isFilm?Math.round(now()*10)/10:null,cell:isFilm?'':show.id};step='part';hand={id:event.pointerId};buzz('tick');draw();
  });
  listen(room.tap,'pointermove',event=>{if(hand?.id!==event.pointerId)return;const at=snap(room.where(event));if(hand.move)pick.to=at;else if(!hand.old&&pick){Object.assign(pick,at);draw();}});
  const drop_=event=>{
    if(hand?.id!==event.pointerId)return;const last_=hand;hand=null;
    if(last_.move){if(event.type==='pointerup')add(t('{place}로 옮기기',{place:t(PLACES[placeOf(pick.to.x,pick.to.y)])}));return;}
    if(last_.old){if(event.type==='pointerup'){open=last_.old;pick=null;step='open';told='';buzz('tick');draw();}return;}
    if(!pick)return;if(event.type==='pointercancel'){cancel();draw();return;}pick.place=placeOf(pick.x,pick.y);draw();
  };
  listen(room.tap,'pointerup',drop_);listen(room.tap,'pointercancel',drop_);
  // 글쇠로 화면을 누르면(자리를 짚을 수 없다) 낱말 고르기로 간다.
  listen(room.tap,'click',event=>{if(event.detail===0)chips.querySelector('button')?.focus({preventScroll:true});});
  listen(chips,'click',event=>{
    const hit=event.target.closest('button');if(!hit||hit.type==='submit')return;const keys=event.detail===0,what=hit.dataset.markDo;
    if(hit.dataset.markPart){const part=hit.dataset.markPart;told='';last=null;pick=pick||{x:-1,y:-1,place:-1,seconds:isFilm?Math.round(now()*10)/10:null,cell:isFilm?'':show.id};pick.part=part;step='how';buzz('tick');draw({focus:keys});return;}
    if(hit.dataset.markHow){add(t(PARTS[pick.part].how[Number(hit.dataset.markHow)]));if(keys)sendButton.focus({preventScroll:true});return;}
    if(what==='back'){retreat();return;}
    if(what==='write'||what==='copy'){pick.write=what==='copy';step='write';buzz('tick');draw();return;}
    if(what==='move'){if(pick.x<0){add(t(PARTS.text.move));return;}step='move';buzz('tick');draw({focus:keys});return;}
    if(what==='anywhere'){add(t(PARTS.text.move));return;}
    if(what==='drop'){remove(open);return;}
    if(what==='again'){const note=open;open=null;step='idle';last=note;keep(note);draw();return;}
    if(what==='shut'){cancel();draw();}
  });
  listen(chips,'submit',event=>{
    event.preventDefault();if(keepTyped())sendButton.focus({preventScroll:true});else event.target.elements.note.focus();
  });
  listen(sendButton,'click',async()=>{
    keepTyped();if(!notes.length)return;sendButton.dataset.busy='';sendButton.disabled=true;await queue.catch(()=>{});delete sendButton.dataset.busy;if(gone)return;
    const lost=notes.find(note=>note.state==='lost');if(lost){open=lost;step='open';pick=null;if(isFilm&&Number.isFinite(lost.seconds))goTo(lost.seconds);draw();return;}
    draw();buzz('tick');send();
  });
  function leave(){keepTyped();gone=true;stops.forEach(stop=>stop());if(shelf.rows().length)onLost();}
  // 저장하지 못해 선반에 남은 것을 붉게 세운다. 앞 화면을 닫고 곧바로 다시 여셨으면 그 저장이 이제야 끝나거나 실패하기도 한다: 그때마다 이 목록도 맞춘다.
  const stock=()=>{
    const rows=shelf.rows();
    for(const note of notes.filter(item=>item.state==='lost'&&!rows.some(row=>same(row,item)))){const there=list().find(item=>same(item,note)&&!notes.some(mine=>mine.id===item.id));if(there){note.id=there.id;note.state='';keepSpot(note.id,note);if(open===note)cancel();}else{notes=notes.filter(item=>item!==note);if(open===note)cancel();}}
    for(const row of rows)if(!notes.some(item=>same(item,row)))notes=[...notes,{...row,state:'lost'}];
  };
  stock();stops.push(shelf.watch(()=>{stock();draw();}));
  if(isFilm){
    listen(film,'seeked',()=>{if(want!==null){const next=want;want=null;film.currentTime=next;return;}line.at(film.currentTime/Math.max(.1,long()));draw();});
    const begin=()=>{const first=notes.find(note=>Number.isFinite(note.seconds));goTo(at??first?.seconds??long()*secs[0]/total*.45);draw();};
    if(long())begin();else listen(film,'loadedmetadata',begin,{once:true});
  }
  draw();
  return {get notes(){return notes;},draw};
}

// ── 보내기 물음 ── 영상 위에 모은 것을 한 줄씩 다시 보이고, 여기서 빼거나 더 고를 수 있다.
// rows [{id,when,text}], terms는 이번 의견이 횟수에 드는지 한 문장, name은 보내는 분 이름(null이면 묻지 않는다). said는 방금 한 일이 안 됐을 때의 한마디.
export function sendPanel(show,{rows,terms='',name=null,said='',onName=()=>{},onOut,onMore,onSend}){
  show.panel(`<h2>${esc(t('고칠 곳 {count}개를 보낼까요?',{count:rows.length}))}</h2>${said?`<p class="sx-mark-said" role="alert">${prose(said)}</p>`:''}<ul class="sx-mark-list">${rows.map(row=>`<li>${row.when?`<span class="sx-no">${esc(row.when)}</span>`:''}<p>${prose(row.text)}</p><button type="button" data-mark-out="${esc(row.id)}" aria-label="${esc(t('빼기'))}"></button></li>`).join('')}</ul>${name===null?'':`<label class="sx-mark-name"><span>${esc(t('보내는 분 이름'))}</span><input type="text" maxlength="100" autocomplete="name" value="${esc(name)}"></label>`}${terms?`<p class="sx-mark-terms">${prose(terms)}</p>`:''}<div class="sx-show-answers"><button type="button" class="sx-go" data-mark-more><span>${esc(t('더 고를게요'))}</span></button><button type="button" class="sx-go is-solid" data-mark-go data-mutate><span>${esc(t('보내기'))}</span></button></div>`,box=>{
    const input=box.querySelector('.sx-mark-name input');box.classList.add('is-list'); // 그림 위에 글줄이 서는 물음이라 뒤를 더 어둡게 둔다
    // 목록이 길어 다 보이지 않으면 아래 끝이 흐려져 더 있다는 것이 보인다.
    const list=box.querySelector('.sx-mark-list'),more=()=>list.toggleAttribute('data-more',list.scrollHeight-list.scrollTop-list.clientHeight>6);list.addEventListener('scroll',more,{passive:true});requestAnimationFrame(more);
    box.querySelector('[data-mark-more]').addEventListener('click',onMore);input?.addEventListener('input',()=>onName(input.value));
    box.querySelectorAll('[data-mark-out]').forEach(button=>button.addEventListener('click',()=>{button.disabled=true;button.closest('li').classList.add('is-out');void onOut(button.dataset.markOut);}));
    const go=()=>{const who=input?.value.trim()||'';if(input&&!who){input.focus();input.setAttribute('aria-invalid','true');return;}void onSend(who);};
    box.querySelector('[data-mark-go]').addEventListener('click',go);input?.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();go();}});
  },{back:onMore});
}

// 보내기 전에 다시 읽는 차례: 영상 시간 순, 같은 순간이면 남긴 순서, 순간이 없는 것(전체)은 맨 끝.
export const inOrder=items=>[...items].sort((a,b)=>(a.seconds??Infinity)-(b.seconds??Infinity)||0);
// 영상 의견이 담기는 곳: 이 시안의 서버 초안. 하나씩 보태고 하나씩 뺀다.
export function filmStore(ctx,version){
  const {s}=ctx,data=()=>s.project?.studio?.feedbackRounds,draft=()=>(data()?.drafts||[]).find(item=>item.current)||null,items=()=>draft()?.items||[];
  // 담기와 빼기는 한 줄로 서서 하나씩 간다. 서버는 판 번호가 맞을 때만 받으므로, 잇달아 누른 것이 함께 떠나면 서로 부딪힌다.
  let line=Promise.resolve();const inLine=run=>{const job=line.then(run);line=job.catch(()=>{});return job;};
  // 같은 방을 함께 보는 분의 저장과 겹치면(409) 새 내용을 받은 채로 한 번 더 보낸다. 하나를 보태는 일이라 앞의 것을 덮지 않는다.
  // landed: 답이 끊겼어도 새로 받아 보니 이미 된 일인지 보는 법(app.mjs sure). 된 일이면 다시 보내지 않는다.
  const sure=ctx.sure||(run=>run());
  const call=async(action,values,landed)=>{
    for(let again=0;;again++){
      const stamp=ctx.projectStamp();
      try{const result=await sure(()=>ctx.studioAction(action,values()),landed);if(!ctx.current(stamp))throw Error('moved');ctx.accept(result||{});ctx.touched?.();return;}
      catch(error){if(again||error?.status!==409||!ctx.current(stamp)||!data()?.canDraft||data().latestVersionId!==version)throw error;}
    }
  };
  return {
    draft,items,settled:()=>line,
    save:note=>inLine(async()=>{
      let before;const fresh=()=>items().filter(item=>!before.has(item.id)),mine=()=>fresh().findLast(item=>item.text===note.text&&(item.seconds??null)===(note.seconds??null));
      await call('save_feedback_draft',()=>{before=new Set(items().map(item=>item.id));return {draftId:draft()?.id||'',versionId:version,itemId:note.id||'',text:note.text,seconds:note.seconds};},()=>!!mine());
      return note.id||(mine()||fresh().at(-1))?.id||'';
    }),
    drop:note=>inLine(async()=>{if(items().some(item=>item.id===note.id))await call('remove_feedback_draft_item',()=>({draftId:draft()?.id||'',itemId:note.id}),()=>!items().some(item=>item.id===note.id));}),
  };
}
// 저장하지 못한 고칠 곳을 올려 두는 선반(시안 → 목록). 앱이 열려 있는 동안 기억했다가 그 시안을 다시 열면 그 자리에 붉게 세운다.
// 화면마다 통째로 적지 않고 하나씩 올리고 내린다(12-26 검수): 먼저 닫은 화면의 저장이 늦게 실패해도, 그사이 다시 연 화면이 닫히며 지우지 않는다.
const unsaved=new Map(),watching=new Set();
const same=(a,b)=>a.text===b.text&&(a.seconds??null)===(b.seconds??null);
export function shelfOf(version,kept=unsaved){
  const rows=()=>kept.get(version)||[],write=next=>{if(next.length)kept.set(version,next);else kept.delete(version);for(const tell of [...watching])tell(version);};
  return {rows,put:note=>{if(!rows().some(row=>same(row,note)))write([...rows(),{...note}]);},take:(...done)=>{const left=rows().filter(row=>!done.some(note=>same(row,note)));if(left.length!==rows().length)write(left);},watch:run=>{const tell=at=>{if(at===version)run();};watching.add(tell);return ()=>watching.delete(tell);}};
}
// 답을 듣지 못했지만 서버에는 담겼고, 함께 보는 분이 그것까지 벌써 보내셨는가(12-26 검수). 보낸 것을 또 보내시게 하지 않는다.
export const wentOut=(project,version,row)=>(project?.studio?.feedbackRounds?.rounds||[]).some(round=>round.versionId===version&&(round.items||[]).some(item=>same(item,row)));
// 남길 곳이 닫힌 말을 「나눈 말」로 옮길 때의 글. 새 시안이 온 뒤에는(late) 어느 시안을 보고 하신 말씀인지도 적는다.
export const leftText=(project,version,rows,late)=>[late&&project?.versions?.find(item=>item.id===version)?.label,...inOrder(rows).map(row=>Number.isFinite(row.seconds)?`${clock(row.seconds)} ${row.text}`:row.text)].filter(Boolean).join('\n');
// 그 가운데 새 시안이 오거나 확정이 끝나 다시 열어도 남길 수 없게 된 것을 꺼내 준다(12-25 검수). 꺼낸 것은 잊고, 다른 방의 것은 그대로 둔다.
export function strayNotes(project,kept=unsaved){
  const rounds=project?.studio?.feedbackRounds,found=[];let late=false;
  for(const [version,rows] of kept){
    if(!rounds||!project.versions?.some(item=>item.id===version)||rounds.canDraft&&rounds.latestVersionId===version)continue;
    const old=rounds.latestVersionId!==version,left=rows.filter(row=>!wentOut(project,version,row));kept.delete(version);if(!left.length)continue;
    late=late||old;found.push(leftText(project,version,left,old));
  }
  return found.length?{text:found.join('\n'),late}:null;
}
// ── 영상 확인에 잇기 ── ctx는 app.mjs가 준다: {s,studioAction,accept,mutate,current,projectStamp,touched}. 보낼 수 없는 때(지난 시안, 승인 뒤)면 false.
// to가 'send'면 모아 둔 것을 보내는 물음부터 연다.
export function pointFilm(show,ctx,{at=null,to=''}={}){
  const {s}=ctx,data=()=>s.project?.studio?.feedbackRounds,version=data()?.latestVersionId;
  if(!show?.isFilm||!data()?.canDraft||show.spec.version!==version)return false;
  const store=filmStore(ctx,version),choice=s.project.studio.request?.answers?.modelChoice,parts=['product',...(choice==='none'?[]:['model']),'text','back'];
  // 빼는 중인 것(leaving)은 서버의 답을 기다리지 않고 목록에서 뺀다. turn: 물음과 방이 바뀐 수. 빼는 사이 「더 고를게요」로 넘어가셨으면 보내기 물음으로 도로 데려오지 않는다.
  const leaving=new Set(),items=()=>store.items().filter(item=>!leaving.has(item.id));let typed=null,turn=0;
  // 저장하는 사이 다른 초대 링크로 옮겨 가셨으면(home) 그 글은 앞 방의 것이다: 지금 방의 「나눈 말」에 넣지 않고 앞 방의 선반에 둔다(12-26 검수).
  const home=s.project?.id,shelf=shelfOf(version),stay=()=>s.project?.id===home;
  const start=from=>(shelf.take(...shelf.rows().filter(row=>wentOut(s.project,version,row)||items().some(item=>same(item,row)))),++turn)&&pointRoom(show,{cells:show.spec.cells||[],notes:items(),list:items,parts,max:data().maxItems||20,at:from>.2?from:null,shelf,onLost:()=>{setTimeout(()=>{if(stay()&&!show.box.isConnected)ctx.say?.(t('저장하지 못한 고칠 곳이 있어요. 다시 열어 남겨 주세요.'));},0);},save:store.save,drop:store.drop,send:()=>ask(),
    shut:()=>stay()&&(!data()?.canDraft||data().latestVersionId!==version),onShut:rows=>{const late=data()?.latestVersionId!==version,left=rows.filter(row=>!wentOut(s.project,version,row));if(left.length)ctx.left?.(leftText(s.project,version,left,late),{late});}});
  function ask(said=''){
    const rows=items(),shown=new Set(rows.map(item=>item.id)),asked=++turn;let told='';if(!rows.length){start(null);return;}
    const {sender,total}=roundTerms(s.project),spent=!!total&&countedRounds(data().rounds)>=total;
    // 이번 의견이 몇 차인지와 남은 약속. 영상 화면의 보내기 판과 같은 문장이다.
    const terms=`${t('이번에 보내면 {n}차 의견이에요.',{n:data().nextNumber})}${total?` ${spent?`${t('약속한 수정 {total}회를 다 썼어요. 이번 의견은 담당자와 범위를 정한 뒤 반영해요.',{total,count:total})} ${t('합의와 다르게 만든 부분은 횟수와 상관없이 바로잡아요.')}`:t('약속한 수정은 모두 {total}회예요. 저희가 잘못 만든 것을 고치는 일은 횟수로 세지 않아요.',{total,count:total})}`:''}`;
    sendPanel(show,{rows:inOrder(rows).map(item=>({id:item.id,when:item.seconds===null?t('전체',null,'whole'):clock(item.seconds),text:item.text})),terms,name:sender===null?null:typed??sender,said,onName:value=>{typed=value;},
      // 여럿을 잇달아 빼면 마지막 것까지 빠진 뒤에 목록을 한 번만 다시 세운다. 빼는 중에 보내기를 누르면 다 빠진 뒤에 보내고, 못 뺀 것이 있으면 보내지 않고 알린다.
      onOut:async id=>{leaving.add(id);let failed='';try{await store.drop({id});}catch{failed=told=t('빼지 못했어요.\n다시 눌러 주세요.');}leaving.delete(id);if(!show.box.isConnected)return;if(turn!==asked){if(failed)ctx.say?.(failed);}else if(!leaving.size)ask(told);},onMore:()=>start(null),
      onSend:async who=>{
        await store.settled();const mine=store.draft();if(told)return;if(!mine?.items?.length){show.close();return;} // 함께 보는 분이 벌써 보냈다: 방에 지금 모습이 있다
        if(await ctx.mutate(()=>ctx.studioAction('submit_feedback_round',{draftId:mine.id,versionId:version,representativeName:who,confirmed:true}),{message:t('고칠 곳을 보냈어요. 고쳐서 다시 보내 드릴게요.'),landed:()=>roundSent(s.project,shown),
          // 보내는 사이 새 시안이 왔다: 모은 글은 앞 시안의 것이라 그대로 두고, 새 시안을 먼저 보시게 한다.
          stuck:()=>data()?.latestVersionId!==version&&ctx.tell?.(t('쓰던 의견은 이전 시안에 붙어 있어요. 최신 시안을 먼저 열어 주세요. 글은 그대로 있어요.'),{id:'newest',label:t('최신 시안 보기')})})){buzz('done');show.close();return;}
        // 막힌 까닭이 그사이 달라진 목록이면(함께 보는 분이 보태거나 뺐다) 달라진 것을 보이고 다시 여쭌다. 못 본 것까지 보내지 않는다.
        const now=store.items();if(show.box.isConnected&&(now.length!==shown.size||now.some(item=>!shown.has(item.id)))){if(!now.length)show.close();else ask(t('그사이 고칠 곳이 바뀌었어요. 다시 확인하고 보내 주세요.'));}
      }});
  }
  if(to==='send')ask();else start(at);return true;
}

// ── 장면 이미지에 잇기 ── 짚은 것은 지금 확인 화면(production-ui.mjs mountDraft)의 쓰던 글에 컷마다 한 줄씩 적힌다. 그 화면에서 열어도 그대로 있고, 보내는 길도 같다.
// ctx: {model, state() 쓰던 글, keep(state) 담기, send() 보내기, rest 컷 말고도 볼 것이 있는 판이면 그 화면으로 넘기는 함수(없으면 null)}
const linesOf=item=>item?.react==='fix'?String(item.note||'').split('\n').map(line=>line.trim()).filter(Boolean):[];
// 서버는 의견 하나에 1,000자까지 받는다. 한 컷에 여럿을 짚어 그보다 길어지면 줄이 끊기지 않게 나눠 보낸다. 한 줄이 그보다 길면 낱말 사이에서 끊는다.
export function noteParts(note,max=1000){
  const parts=[];
  for(let line of String(note||'').trim().split('\n')){
    while(line.length>max){const gap=line.lastIndexOf(' ',max),at=gap>max/2?gap:max-(/[\ud800-\udbff]/.test(line[max-1])?1:0);parts.push(line.slice(0,at));line=line.slice(at).trimStart();}
    const last=parts.length-1;if(last>=0&&parts[last].length+1+line.length<=max)parts[last]+=`\n${line}`;else parts.push(line);
  }
  return parts;
}
export const stillNotes=(model,state)=>(model?.cuts||[]).flatMap((cut,i)=>linesOf(state?.[i]).map(text=>({id:`${model.round}:${cut.id}:${text}`,text,seconds:null,cell:`cut:${cut.id}`})));
export function stillStore({model,state,keep}){
  const edit=(cell,change)=>keep(model.cuts.map((cut,i)=>{const now={react:'',note:'',...(state()?.[i]||{})};if(`cut:${cut.id}`!==cell)return now;const lines=change(linesOf(now));return {react:lines.length?'fix':'',note:lines.join('\n')};}));
  return {
    notes:()=>stillNotes(model,state()),
    async save(note){edit(note.cell,lines=>[...lines,note.text]);return `${model.round}:${note.cell.slice(4)}:${note.text}`;},
    async drop(note){edit(note.cell,lines=>{const at=lines.indexOf(note.text);return lines.filter((line,i)=>i!==at);});},
  };
}
export function pointStills(show,ctx,{to=''}={}){
  const {model}=ctx,ids=new Set((model?.cuts||[]).map(cut=>`cut:${cut.id}`)),pieces=show?.spec?.pieces||[];
  if(show?.isFilm||!model||model.approved||model.feedbackAt||!pieces.length||!pieces.every(piece=>ids.has(piece.id)))return false;
  const store=stillStore(ctx),start=()=>pointRoom(show,{cells:pieces.map(piece=>({id:piece.id,src:piece.still||'',sec:piece.sec||0})),notes:store.notes(),parts:['product',...(model.model||model.persona?['model']:[]),'text','back'],max:60,save:store.save,drop:store.drop,sendLabel:ctx.rest?()=>t('나머지도 보고 보내기'):null,send:ctx.rest||ask});
  function ask(){
    const notes=store.notes();if(!notes.length){start();return;}
    sendPanel(show,{rows:notes.map(note=>({id:note.id,when:pieces.length>1?t('컷 {n}',{n:pieces.findIndex(piece=>piece.id===note.cell)+1}):'',text:note.text})),terms:model.photo?'':t('여기서 고치는 건 수정 횟수로 세지 않아요.'),
      onOut:async id=>{await store.drop(notes.find(note=>note.id===id));ask();},onMore:start,onSend:async()=>{if(await ctx.send()){buzz('done');show.close();}}});
  }
  if(to==='send'&&!ctx.rest)ask();else start();return true;
}
