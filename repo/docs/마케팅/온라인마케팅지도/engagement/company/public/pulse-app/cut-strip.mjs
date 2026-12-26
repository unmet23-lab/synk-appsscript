// PULSE 컷 띠(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 7절).
// 광고 한 편을 길이대로 이어 놓은 한 줄이다. 칸의 폭이 그 컷의 초이고, 톡 누르거나 손가락으로 훑으면 문 안의 그림이 그 컷으로 바뀐다.
// 두 쓰임: 컷마다 파일이 따로인 때(만드는 중, 장면 이미지)는 칸을 고르고, 완성된 한 편일 때는 띠를 문지르는 대로 영상 시간이 손가락을 따라온다.
// 선물처럼 서로 다른 것이 나란할 때는 칸 아래에 이름이 붙는다(named).
import {esc} from './api.mjs';
import {t} from './i18n.mjs';
import {buzz,clamp} from './touch.mjs';

const tenth=value=>String(Math.round(Number(value)*10)/10);
// 칸의 읽는 이름: 몇 번째이고 몇 초이고 지금 어떤지. 눈으로 보는 색과 움직임을 말로 한 번 더 한다.
const nameOf=(cell,i)=>{
  if(cell.name)return cell.name;
  const vars={n:i+1,sec:tenth(cell.sec)},base=cell.sec>0?t('{n}번째 컷, {sec}초',vars):t('{n}번째 장',vars);
  const state={shown:()=>t('움직이는 컷이 나왔어요'),making:()=>t('지금 만들고 있어요'),wait:()=>t('곧 움직일 그림이에요')}[cell.state]?.()||'';
  return state?`${base}, ${state}`:base;
};
// under: 영상의 첫 장면이 오기 전에 칸을 채우는 멈춘 그림. 영상이 오면 그 위를 덮는다.
const picture=src=>`<img src="${esc(src)}" alt="" decoding="async" draggable="false">`;
const face=(cell,i)=>cell.src?picture(cell.src):cell.clip?`${cell.under?picture(cell.under):''}<video src="${esc(cell.clip)}${cell.clip.includes('#')?'':'#t=0.1'}" muted playsinline preload="metadata" tabindex="-1"></video>`:cell.words?`<span class="sx-cutline-paper" aria-hidden="true">${esc(cell.words)}</span>`:`<span class="sx-no" aria-hidden="true">${i+1}</span>`;
export function cutStrip({cells,pick='',film=false,named=false,label=''}){
  return `<div class="sx-cutline${film?' is-film':''}${named?' is-named':''}" data-cutline role="group" aria-label="${esc(label||t('컷 목록'))}">${cells.map((cell,i)=>`<button type="button" class="sx-cutline-cell${cell.state?` is-${esc(cell.state)}`:''}" data-cut-cell="${esc(cell.id)}" data-sec="${esc(String(cell.sec>0?cell.sec:1))}" aria-pressed="${cell.id===pick?'true':'false'}" aria-label="${esc(nameOf(cell,i))}">${face(cell,i)}<i aria-hidden="true"></i>${named?`<em aria-hidden="true">${esc(cell.short||cell.name||'')}</em>`:''}</button>`).join('')}${film?'<span class="sx-cutline-head" data-cut-head aria-hidden="true"></span>':''}</div>`;
}
// 붙이기. pick(id)은 칸을 고를 때, again(id)은 이미 고른 칸을 또 눌렀을 때, seek(0~1, 문지르는 중인가)는 한 편을 문지를 때 부른다.
// 돌려주는 손잡이: mark(id)는 고른 칸을 바꾸고, call(id,글)은 칸의 이름을 바꾸고, at(0~1)은 지금 자리의 흰 줄을 옮긴다.
export function mountStrip(el,{pick=()=>{},again=()=>{},seek=null}={}){
  const cells=[...el.querySelectorAll('[data-cut-cell]')],head=el.querySelector('[data-cut-head]'),secs=cells.map(cell=>Number(cell.dataset.sec)||1),total=secs.reduce((sum,sec)=>sum+sec,0);
  // 폭은 초를 따르되, 아주 짧은 컷도 손가락이 닿게 끝을 둔다(CSS의 min-width).
  cells.forEach((cell,i)=>{cell.style.flexGrow=String(secs[i]);});el.style.setProperty('--cells',String(cells.length));
  // 받지 못한 그림이나 영상 자리에는 깨진 표시 대신 차례 숫자를 둔다(영상 밑의 멈춘 그림이 있으면 그 그림이 남는다).
  const blank=img=>{const cell=img.closest?.('[data-cut-cell]');if(!cell)return;(cell.gone??=[]).push(img);img.remove();if(cell.querySelector('img,video,.sx-cutline-paper,.sx-no'))return;const no=el.ownerDocument.createElement('span');no.className='sx-no';no.setAttribute('aria-hidden','true');no.textContent=String(cells.indexOf(cell)+1);cell.prepend(no);};
  el.addEventListener('error',event=>{if(['img','video'].includes(event.target?.localName))blank(event.target);},true);
  // 통신이 돌아오면 받지 못했던 칸도 다시 받는다. 멈춘 그림이 아래, 움직이는 것이 그 위다.
  const refill=()=>{for(const cell of cells){const gone=cell.gone;if(!gone?.length)continue;cell.gone=null;cell.querySelector('.sx-no')?.remove();for(const node of gone){const under=node.localName==='video'&&cell.querySelector('img');if(under)under.after(node);else cell.prepend(node);node.hidden=false;node.src=node.src;}}};
  // 칸이 좁아 이름끼리 닿으면 고른 칸의 이름만 둔다: 나머지는 그림이 말하고, 읽어 주는 이름은 그대로다.
  const names=cells.map(cell=>cell.querySelector?.('em')).filter(Boolean);
  const snug=()=>{if(names.length<2||!el.isConnected||!el.getClientRects().length)return;delete el.dataset.tight;const boxes=names.map(name=>name.getBoundingClientRect());if(boxes.some((box,i)=>i&&box.left<boxes[i-1].right+5))el.dataset.tight='';};
  if(names.length>1){snug();void el.ownerDocument?.fonts?.ready?.then(snug);if(typeof ResizeObserver==='function')new ResizeObserver(snug).observe(el);}
  let now=cells.findIndex(cell=>cell.getAttribute('aria-pressed')==='true'),held=null;
  const mark=index=>{if(index<0||!cells[index])return false;const moved=index!==now;now=index;cells.forEach((cell,i)=>cell.setAttribute('aria-pressed',i===index?'true':'false'));return moved;};
  // 손가락이 어느 칸 위에 있는지, 한 편 가운데 어디인지. 띠 밖으로 나가면 끝 칸에 머문다.
  const under=x=>{let last=0;for(const [i,cell]of cells.entries())if(x>=cell.getBoundingClientRect().left)last=i;return last;};
  const along=x=>{const i=under(x),box=cells[i].getBoundingClientRect(),part=clamp((x-box.left)/Math.max(1,box.width),0,1);return (secs.slice(0,i).reduce((sum,sec)=>sum+sec,0)+secs[i]*part)/total;};
  const choose=(index,{quiet=false,press=false}={})=>{if(!mark(index)){if(press&&cells[index])again(cells[index].dataset.cutCell);return;}if(!quiet)buzz('tick');pick(cells[index].dataset.cutCell);};
  const follow=(event,on)=>{const index=under(event.clientX);if(seek){const moved=mark(index);if(moved&&on)buzz('tick');seek(Math.min(.998,along(event.clientX)),on);}else choose(index);};
  el.addEventListener('pointerdown',event=>{if(event.button!==0||event.isPrimary===false)return;held={id:event.pointerId,x:event.clientX,y:event.clientY,on:!!seek};if(seek){try{el.setPointerCapture(event.pointerId);}catch{}el.dataset.held='';follow(event,true);}});
  el.addEventListener('pointermove',event=>{
    if(held?.id!==event.pointerId)return;
    if(!held.on&&event.pointerType==='mouse'&&event.buttons===0){held=null;return;} // 띠 밖에서 뗀 마우스
    // 고르는 띠는 옆으로 훑기 시작한 뒤에만 손을 붙잡는다(위아래로 화면을 넘기는 손가락과 가른다).
    if(!held.on){const dx=Math.abs(event.clientX-held.x),dy=Math.abs(event.clientY-held.y);if(dx<6||dx<dy)return;held.on=true;held.slid=true;el.dataset.held='';try{el.setPointerCapture(event.pointerId);}catch{}}
    follow(event,true);
  });
  const drop=event=>{
    if(held?.id!==event.pointerId)return;const one=held;held=null;delete el.dataset.held;if(seek&&event.type==='pointerup')seek(Math.min(.998,along(event.clientX)),false);
    // 훑고 난 뒤 손을 뗀 칸은 누른 것으로 치지 않는다(이미 골랐다).
    if(one.slid){const swallow=click=>{click.stopPropagation();click.preventDefault();};el.addEventListener('click',swallow,{capture:true,once:true});setTimeout(()=>el.removeEventListener('click',swallow,{capture:true}),60);}
  };
  el.addEventListener('pointerup',drop);el.addEventListener('pointercancel',drop);
  el.addEventListener('click',event=>{const cell=event.target.closest('[data-cut-cell]');if(!cell)return;const index=cells.indexOf(cell);if(seek){if(event.detail===0){mark(index);seek(secs.slice(0,index).reduce((sum,sec)=>sum+sec,0)/total+.001,false);}return;}choose(index,{press:true});});
  // 화살표로도 칸을 넘긴다. 초점은 고른 칸을 따라간다. 시간 띠에서 그쪽으로 넘길 칸이 더 없으면(컷이 하나인 영상, 첫 컷과 마지막 컷) 상영이 받아 1초씩 옮긴다(premiere.mjs).
  el.addEventListener('keydown',event=>{
    const way=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;if(!way||seek&&!cells[(now<0?0:now)+way])return;event.preventDefault();
    const index=clamp((now<0?0:now)+way,0,cells.length-1);cells[index].focus({preventScroll:true});if(seek){mark(index);seek(secs.slice(0,index).reduce((sum,sec)=>sum+sec,0)/total+.001,false);}else choose(index,{quiet:true});
  });
  return {
    mark:id=>mark(cells.findIndex(cell=>cell.dataset.cutCell===id)),
    call(id,text){const name=cells.find(cell=>cell.dataset.cutCell===id)?.querySelector('em');if(name&&name.textContent!==text){name.textContent=text;snug();}},
    // 영상이 흐르는 동안: 흰 줄은 칸의 폭을 따라 움직이고(폭은 min-width 때문에 초와 조금 다르다), 지나는 칸이 고른 칸이 된다.
    at(part){
      let rest=clamp(part,0,1)*total,i=0;while(i<secs.length-1&&rest>secs[i]){rest-=secs[i];i++;}
      mark(i);if(head){const cell=cells[i];head.style.transform=`translateX(${(cell.offsetLeft+cell.offsetWidth*clamp(rest/secs[i],0,1)).toFixed(1)}px)`;}
    },
    get held(){return !!held;},total,refill,
  };
}
