// 미리 서울 — 여러 날이 함께 쓰는 수업 화면 틀 (2026-12-10)
//
// 승인된 첫 시안(docs/디자인/몽글앱_첫시안_20261204/원고.html)의 틀을 그대로 옮기고 두 가지만 이었다.
//   - 답이 있는 자리(간판 읽기 · 듣고 고르기 · 조각 고르기)는 ask()로 엔진에 문항을 보이고 답을 넘긴다.
//   - 손가락 안내는 새 틀이 처음 나온 때 한 번만 보인다(guide). 글자마다 되풀이하지 않는다.
// 틀마다 { html, mount(r) }를 낸다. 좌표는 모두 너비 390을 기준으로 적고, 화면 크기에 맞추는 일은 app.mjs가 한다.
import { DPR, glyph, ink, stemRight, felted, inkPoint, glyphs, handEl, chunks, dent, pieceName, wordOf, pressKey } from './glyphs.mjs';
import { EQ, SIGN } from './street.mjs';

export const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const box=o=>`left:${o.l}%;top:${o.t}%;width:${o.w}%;height:${o.h}%`;
export const SPK='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9.5h3.6L12.5 5.6v12.8L7.6 14.5H4z" fill="currentColor"/><path d="M15.6 9.2c.9.8 1.4 1.8 1.4 2.8s-.5 2-1.4 2.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
export const XI='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

// ctx: { el, t, img, play, later, rm, guide, next, ask, hear, top, local, toast }
//   t() 지금 화면 언어의 글, img(이름) 그림 주소, play(열쇠) 소리, rm() 움직임 줄이기, guide(틀) 손가락을 보일 차례인지,
//   next() 다음 화면, ask({kind,text}) 엔진 문항, hear(문항,열쇠) 소리를 내고 났는지 적기, top(화면) 닫기와 진행 막대, sound(열쇠) 조각 아래에 적는 소리
export function createFrames(ctx){
  const{el,t,img,play,later,rm,guide,next,ask,hear,top,local,toast,sound}=ctx;
  const noHint=()=>el.querySelectorAll('.hint').forEach(n=>n.remove());
  const lessonTop=r=>r.querySelector('.lesson').offsetTop;

  /* 처음 만나는 틀에서 한 번만 보이는 손가락 */
  const hint=(pts,dur=1500)=>{if(rm())return;const h=document.createElement('div');h.className='hint';h.appendChild(handEl());el.appendChild(h);
    const kf=pts.map((p,i)=>({left:p[0]+'px',top:p[1]+'px',opacity:i===0||i===pts.length-1?0:1,offset:i===0?0:i===pts.length-1?1:Math.min(.9,.12+i*(.76/(pts.length-1)))}));
    h.animate(kf,{duration:dur,easing:'ease-in-out'}).onfinish=()=>h.remove()};

  const eqRow=(ch,did,cap)=>{const q=EQ[ch],n=q.length,w2=q[n-1][0].length>1;return`<div class="c-eq${q[n-1][0].length>2?' five':n>3||w2?' four':''}${cap?' cap':''}">${q.map(([c,s,on],i)=>(i?`<i>${i===n-1?'=':'+'}</i>`:'')+`<button class="cj${on||(did&&i===n-1)?' did':''}${c.length>2?' w3':c.length>1?' w2':''}" data-snd="${s}" data-g="${c}" aria-label="${c}">${cap?`<small>${esc(sound(s))}</small>`:''}</button>`).join('')}</div>`};
  const eqDraw=r=>r.querySelectorAll('.cj').forEach(b=>{const four=b.parentNode.classList.contains('four'),five=b.parentNode.classList.contains('five'),on=b.classList.contains('did'),z=five?54:four?66:80,c=glyph(b.dataset.g,five?38:four?48:58,on?'#2a1f19':'#AE322A',b.classList.contains('w3')?118:b.classList.contains('w2')?Math.round(z*1.7):z,z);felted(c,on?.5:.62);b.prepend(c);b.onclick=()=>play(b.dataset.snd)});
  const spk=(label,key)=>`<button class="pillbtn" data-snd="${key}">${SPK}<span>${esc(label)}</span></button>`;

  function meet(at,o){return{bar:'k',hi:'k',html:`<div class="scr">${top(at)}<div class="lesson"><div class="lbl">${esc(t().newLetter)}</div><p class="say">${esc(o.say)}</p>
      <div class="duo"><div class="glyphbox" id="gG" style="width:168px;height:256px;cursor:pointer;margin:0"></div><img class="ob" src="${img(o.img)}" alt="" style="height:${o.h}px">${spk(o.lab||o.ch,o.snd)}${spk(o.word,o.wsnd)}</div>
      <p class="body bal" style="margin-top:34px">${esc(o.body)}</p></div>
      <div class="act"><button class="cta k" data-next>${esc(t().next)}</button></div></div>`,
      mount(r){const bx=r.querySelector('#gG'),Z=300,chs=o.under?chunks(o.ch,178,'#AE322A',Z):null;
        // 잉크 크기를 물건과 비슷하게 맞추고 잉크 가운데를 칸 가운데에 놓는다
        let px=196;if(!o.under){const b=ink(glyph(o.ch,px,'#000',Z)).box;px*=Math.min(148/(b[2]-b[0]),176/(b[3]-b[1]))}
        const all=ink(glyph(o.ch,o.under?178:px,'#000',Z)).box,put=c=>{c.style.left=(84-(all[0]+all[2])/2)+'px';c.style.top=(128-(all[1]+all[3])/2)+'px';bx.appendChild(c)};
        if(o.under){const n=chs.length-1;chunks(o.ch,178,'#CBC8C1',Z).forEach((p,i)=>{if(i<n)put(p.c)});put(felted(chs[n].c))}
        else put(felted(glyph(o.ch,px,'#AE322A',Z)));
        play(o.snd);bx.onclick=()=>play(o.snd)}}}

  // 서 있던 ㅏ를 누르면 그 자리 바닥에 누워 ㅗ가 된다(셋째 날)
  function meetO(){return{bar:'k',hi:'k',html:`<div class="scr">${top('meetO')}<div class="lesson"><div class="lbl">${esc(t().newLetter)}</div><p class="say" id="os">${esc(t().oAsk)}</p>
      <div class="glyphbox" id="gO" role="button" tabindex="0" aria-label="ㅏ" style="width:280px;height:280px;margin-top:22px;cursor:pointer"></div>
      <div id="ob" style="visibility:hidden"><div class="center" style="gap:14px">${spk('ㅏ','a')}${spk('ㅗ','o')}</div><p class="body bal" style="margin-top:24px">${esc(t().oBody)}</p></div></div>
      <div class="act"><button class="cta k" data-next disabled>${esc(t().next)}</button></div></div>`,
      mount(r){const q=id=>r.querySelector(id),bx=q('#gO'),Z=280,PX=220,A=felted(glyph('ㅏ',PX,'#2a1f19',Z),.5),O=felted(glyph('ㅗ',PX,'#AE322A',Z)),a=ink(glyph('ㅏ',PX,'#000',Z)).box,o=ink(glyph('ㅗ',PX,'#000',Z)).box,c=Z/2;
        // ㅗ의 긴 획을 ㅏ가 서 있던 바닥에 맞추고, 눕힌 ㅏ의 긴 획이 바로 그 자리에 오게 자리와 길이를 맞춘다
        const gy=a[3]-o[3],k=(o[2]-o[0])/(a[3]-a[1]),rx=((a[1]+a[3])/2-c)*k,ry=(c-a[0])*k,dx=(o[0]+o[2])/2-c-rx,dy=a[3]-c-ry,lay=`translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) rotate(-90deg) scale(${k.toFixed(3)})`;
        O.style.top=gy+'px';O.style.opacity=0;bx.append(A,O);q('#os').style.minHeight=q('#os').offsetHeight+'px';let done=false;
        const show=()=>{A.style.opacity=0;O.style.opacity=1;bx.setAttribute('aria-label','ㅗ');play('o');q('#os').textContent=t().oSay;q('#ob').style.visibility='';q('[data-next]').disabled=false};
        bx.onclick=()=>{if(done){play('o');return}done=true;noHint();if(rm()){show();return}
          A.animate([{transform:'none'},{transform:lay}],{duration:480,easing:'cubic-bezier(.45,0,.3,1)',fill:'forwards'});
          later(()=>{if(!A.isConnected)return;O.style.transition=A.style.transition='opacity .18s';show()},470)};
        pressKey(bx,()=>bx.onclick());
        if(guide('tap')){const x=24+bx.offsetLeft+(a[0]+a[2])/2,y=lessonTop(r)+bx.offsetTop+(a[1]+a[3])/2;later(()=>{if(bx.isConnected&&!done)hint([[x+44,y+90],[x+44,y+90],[x,y],[x,y]],1500)},900)}}}}

  // 방과 빵의 다른 점을 휴지로 보여 준다(둘째 날)
  function puff(){const P=SIGN.puff;return{bar:'k',hi:'k',html:`<div class="scr">${top('puff')}<div class="lesson"><div class="lbl">${esc(t().puffLbl)}</div><p class="say">${esc(t().puffSay)}</p>
      <div class="puffpic"><img class="base" src="${img('puff')}" alt=""><img id="ts" class="ts" src="${img('tissue')}" alt="" style="${box(P.tissue)}"><img src="${img('pinjaw')}" alt="" style="${box(P.jaw)}"></div>
      <div class="row2" style="margin-top:20px"><button class="ans two" data-w="bang" data-c="방" aria-label="방, ${esc(t().room)}"><span>${esc(t().room)}</span></button><button class="ans two" data-w="bbang" data-c="빵" aria-label="빵, ${esc(t().bread)}"><span>${esc(t().bread)}</span></button></div><p class="fb" id="fb"></p></div>
      <div class="act"><button class="cta k" data-next disabled>${esc(t().next)}</button></div></div>`,
      mount(r){const ts=r.querySelector('#ts'),seen={};r.querySelectorAll('.ans').forEach(b=>b.prepend(felted(glyph(b.dataset.c,76,'#AE322A',160))));r.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{const w=b.dataset.w;seen[w]=1;play(w);b.classList.remove('on');void b.offsetWidth;b.classList.add('on');
        ts.getAnimations().forEach(a=>a.cancel());
        if(w==='bang'&&!rm())ts.animate([0,-15,5,-8,3,-3,0].map(a=>({transform:`rotate(${a}deg)`})),{duration:1500,delay:70,easing:'ease-in-out'});
        if(seen.bang&&seen.bbang){const fb=r.querySelector('#fb');if(!fb.textContent){later(()=>{fb.innerHTML=`${esc(t().puffDone)}<br><span class="tip">${esc(t().puffTip)}</span>`;r.querySelector('[data-next]').disabled=false},rm()?0:700)}}})}}}

  function stage(){const s=SIGN;
    return`<div class="stage"><img class="base" src="${img('day1')}" alt=""><img class="ov" id="bA" src="${img('dimA')}" alt="" style="${box(s.dimA)}"><img class="ov" id="bB" src="${img('dimB')}" alt="" style="${box(s.dimB)}"><img class="ov lt" id="lt" src="${img('litA')}" alt="" style="${box(s.litA)}">
    <img class="ov glow" id="gl" src="${img('glowA')}" alt="" style="${box(s.glowA)}"><button class="hit" data-hit="ga" aria-label="가" style="${box(s.ga)}"></button><button class="hit" data-hit="bang" aria-label="방" style="${box(s.bang)}"></button></div>`}
  function bindSign(r,reveal){
    let open=false,going=false;
    const A=r.querySelector('#bA'),G=r.querySelector('#gl'),calm=()=>[A,G].forEach(e=>e.getAnimations().forEach(a=>a.cancel()));
    r.querySelectorAll('[data-hit]').forEach(h=>h.onclick=()=>{
      if(h.dataset.hit!=='ga'){toast(t().notYet);return}
      if(open){play('ga');return}
      // 첫 장면에서는 반짝이는 가를 누르면 그 소리를 듣고 수업이 열린다
      if(reveal||going)return;going=true;noHint();calm();
      A.style.opacity=0;G.style.opacity=.66;play('ga');later(next,rm()?0:650)});
    // 반짝이는 가: 처음부터 거의 켜 두어 어느 순간에 봐도 방보다 뚜렷하게 밝고, 그 위로 세 번 더 밝아진다
    // (4판 맹검: 가와 방이 거의 같은 밝기라 「반짝이는 글자」가 안 보였다 → 이은 판에서도 어둑해 더 올렸다, 12-04)
    A.style.opacity=.18;G.style.opacity=.5;if(!rm()){const o={duration:1500,delay:800,iterations:3,easing:'ease-in-out'};A.animate([{opacity:.18},{opacity:0},{opacity:.18}],o);G.animate([{opacity:.5},{opacity:.86},{opacity:.5}],o)}
    // 처음 한 번은 손가락이 그 가를 눌러 보인다
    if(!reveal){if(guide('sign')){const hb=r.querySelector('[data-hit=ga]').getBoundingClientRect(),pr=el.getBoundingClientRect(),k=pr.width/390;
        const x=(hb.left-pr.left)/k+hb.width/k*.42,y=(hb.top-pr.top)/k+hb.height/k*.58;later(()=>{if(!going)hint([[x+44,y+96],[x+44,y+96],[x,y],[x,y]],1500)},1500)}
      return}
    // 빛은 획 둘레에만 얇게(4판 맹검: 금빛이 두껍게 번져 획의 섬유 가장자리를 흐렸다, 12-04)
    readSign(r,{text:'가',why:t().why,ps:[['ga','가'],['na','나']],ok:'ga',say:t().sgSay,right(){open=true;calm();A.style.opacity=0;G.style.opacity=.55;light(r);play('ga');later(()=>play('achieve'),650)}})}
  const light=r=>{const e=r.querySelector('#lt');e.style.opacity=1;if(!rm())e.animate([{transform:'scale(1)'},{transform:'scale(1.07)'},{transform:'scale(1)'}],{duration:420,easing:'ease-out'})};

  /* 간판 하나를 통째로 읽는 장면(둘째 날부터): 아직 못 읽는 조각은 꺼 두고, 맞히면 차례로 켜지며 낱말이 된다 */
  function signDay(pic,o){const s=SIGN[pic];return{bar:'k',hi:'k',html:`<div class="scr scene"><div class="stage s2"${o.x!=null?` style="left:${o.x}px"`:''}><img class="base" src="${img(pic)}" alt="">${o.off.map(k=>`<img class="ov" data-off src="${img(k)}" alt="" style="${box(s[k])}">`).join('')}<img class="ov lt" id="lt" src="${img(o.on)}" alt="" style="${box(s[o.on])}">
      <img class="ov glow" id="gl" src="${img(o.glow)}" alt="" style="${box(s[o.glow])}"><button class="hit" aria-label="${o.word}" style="${box(s.word)}"></button></div>${top(null,true)}
      ${readSheet(t().sgAsk[1],o.body)}</div>`,
      mount(r){const n=rm()?0:1,off=[...r.querySelectorAll('[data-off]')],gap=off.length>2?300:450;let open=false;r.querySelector('.hit').onclick=()=>{if(open)play(o.snd)};
        readSign(r,{text:o.word,why:t().why,ps:o.ps,ok:o.snd,say:o.say,right(){open=true;off.forEach((e,i)=>later(()=>{e.style.opacity=0},gap*i*n));
          later(()=>{r.querySelector('#gl').style.opacity=.4;light(r);play(o.snd);later(()=>play('achieve'),650)},gap*off.length*n)}})}}}

  /* 스스로 읽기: 소리 둘을 들어 보고 보이는 글자의 소리를 고른다. 간판 · 아침 길 · 숙제 · 밤 정리가 함께 쓴다.
     두 소리 칸은 하루 짜임 시안(12-08)의 네모난 두 칸이다. o: { lbl, tail(단추 아래), mid(단추 위), how(하는 법을 보일지) } */
  const readSheet=(ask,body,o={})=>`<div class="sheet rs">${o.lbl?`<div class="lbl">${o.lbl}</div>`:''}<p class="say" id="ss">${esc(ask)}</p>${o.how===false?'':`<p class="how" id="how">${esc(t().how)}</p>`}
      <div class="ears" id="ears"></div><p class="body" id="sb" hidden>${esc(body)}</p>${o.mid||''}<button class="cta k" data-next disabled>${esc(t().earOk)}</button>${o.tail||''}</div>`;
  function readSign(r,o){const q=id=>r.querySelector(id),ks=Math.random()<.5?o.ps:[...o.ps].reverse(),ears=q('#ears'),nx=q('[data-next]'),sh=q('.sheet'),how=q('#how'),first=q('#ss').textContent;let sel=null,ok=false;
    const q1=ask({kind:'read',text:o.text}),nameOf=k=>o.ps.find(p=>p[0]===k)[1];
    ears.innerHTML=ks.map((k,i)=>`<button class="ear" data-k="${k[0]}" aria-pressed="false">${SPK}<span>${esc(t().ear(i+1))}</span></button>`).join('');sh.style.minHeight=sh.offsetHeight+'px';
    const bs=[...ears.querySelectorAll('.ear')],mark=b=>bs.forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',x===b)});
    // 고른 소리의 번호를 답 단추에 적는다(「This one」이 어느 소리인지 몰랐다, 다섯째 날 따라가기)
    bs.forEach(b=>b.onclick=()=>{if(ok)return;sel=b.dataset.k;mark(b);hear(q1,sel);q('#ss').textContent=first;nx.textContent=t().earIs(bs.indexOf(b)+1);nx.disabled=false});
    nx.onclick=()=>{if(nx.disabled)return;if(ok){next();return}
      q1.answer({correct:sel===o.ok,selected:nameOf(sel),right:nameOf(o.ok)});
      // 틀리면 남은 하나를 누르기 전에, 틀린 소리에 있고 보이는 글자에는 없는 것을 짚어 준다(남은 쪽만 누르면 스스로 읽은 기분이 덜했다, 다섯째 날 따라가기)
      if(sel!==o.ok){const w=nameOf(sel);q('#ss').textContent=(o.why||{})[w]||t().earNo(w);sel=null;mark(null);nx.textContent=t().earOk;nx.disabled=true;return}
      ok=true;nx.disabled=true;ears.classList.add('off');if(how)how.classList.add('off');o.right();
      later(()=>{q('#ss').textContent=o.say;ears.hidden=true;if(how)how.hidden=true;q('#sb').hidden=false;nx.textContent=o.last||t().next;nx.disabled=false},rm()?0:900)}}

  /* 글자 만들기: 가게 장면 안의 빈 판에 자모를 맞춰 붙인다. 첫날은 가방 가게의 천 가방, 둘째 날은 빵집의 글자판.
     (흰 바탕의 회색 빈칸은 기성 퀴즈 판처럼 보였다. 이은 판 미학 맹검, 12-04)
     놓을 자리와 조각은 완성된 글자에서 그대로 오린 같은 모양이다(3판 맹검: 따로 선 곧은 ㄱ과 가 속의 기운 ㄱ이 어긋나 보였다, 12-04) */
  function make(at,o){const W=358,H=477,X=SIGN.play[o.pic],cut=Math.round((1-X.table/100)*H-30);return{bar:'k',hi:'k',html:`<div class="scr">${top(at)}<div class="lesson"><div class="lbl" id="bl">${esc(t().build)}</div><p class="say" id="bs"></p>${o.body?`<p class="body bal" id="nb" style="margin-top:6px">${esc(o.body)}</p>`:''}
      <div class="play" id="play" style="--cut:${cut}px"><img class="bg" src="${img(o.pic)}" alt="">${o.bloom?X.bloom.map((b,i)=>`<img class="bl${b.c?' '+b.c:b.k?' st':''}" src="${img(b.k||'bloom'+(i+1))}" alt="" style="${box(b)}">`).join(''):''}${o.obj?`<img class="ob" id="lap" src="${img(o.obj)}" alt="" style="width:106px;left:210px;top:${(X.table/100*H+19).toFixed(0)}px">`:''}</div>
      <div class="res" id="res"></div></div>
      <div class="act"><button class="cta k" data-next disabled>${esc(t().next)}</button></div></div>`,
      mount(r){const q=id=>r.querySelector(id),pl=q('#play'),bs=q('#bs'),res=q('#res'),Z=240,px=174,pad=12,cx=(X.panel.l+X.panel.w/2)/100*W,cy=(X.panel.t+X.panel.h/2)/100*H,ty=(X.table/100*H+H)/2;
        // 문장이 바뀌어도 그림 자리가 움직이지 않게 가장 긴 문장의 높이를 잡아 둔다
        let mh=0;o.steps.forEach(s=>[s.say,s.done].forEach(x=>{bs.textContent=x;mh=Math.max(mh,bs.offsetHeight)}));bs.style.minHeight=mh+'px';
        const ls=q('.lesson'),ox=ls.offsetLeft+pl.offsetLeft,oy=ls.offsetTop+pl.offsetTop;let old=null,thing=null;
        const run=n=>{const s=o.steps[n],Zs=s.Z||Z,chs=c=>chunks(s.ch,s.px||px,c,Zs),P=chs('#AE322A'),K=chs('#2a1f19'),lo=chs('#9e6738'),hi=chs('#c8945e');
          const B=[0,1].map(i=>Math.min(...P.map(p=>p.box[i]))).concat([2,3].map(i=>Math.max(...P.map(p=>p.box[i])))),L=Math.round(cx-(B[0]+B[2])/2),U=Math.round(cy-(B[1]+B[3])/2);
          const blk=document.createElement('div');blk.className='blk';Object.assign(blk.style,{left:L+'px',top:U+'px',width:Zs+'px',height:Zs+'px'});pl.appendChild(blk);
          const boxes=P.map(p=>[p.box[0]+L,p.box[1]+U,p.box[2]+L,p.box[3]+U]),mine=[blk],cv=[];bs.textContent=s.say;q('#bl').textContent=[...s.ch].length>1?t().buildWord:t().build;
          // 둘째 글자를 만드는 동안 첫 글자의 풀이 줄이 남아 있으면 같은 화면을 다시 보는 것 같았다(일곱째 날 따라가기, 시험관 셋). 만드는 동안은 거두고 다 만들면 새 풀이를 낸다
          if(n)res.classList.remove('on');
          if(thing){const g=thing;thing=null;g.style.opacity=0;later(()=>g.remove(),280)}
          // 놓여 있던 조각은 새 글자의 제자리로 옮겨 앉는다(ㅂ 곁에 하나가 더 설 자리가 나면서 스스로 날씬해진다)
          P.forEach((p,i)=>{if(s.move.includes(i))return;const c=felted(s.known.includes(i)?K[i].c:p.c);cv[i]=c;blk.appendChild(c);
            if(!old||rm())return;
            // 옛 글자에 없던 조각(우유의 둘째 ㅇ)은 제자리 위에서 살며시 내려앉는다
            if(s.from[i]==null){c.animate([{transform:'translateY(-16px)',opacity:0},{transform:'none',opacity:1}],{duration:380,delay:280,easing:'cubic-bezier(.3,1.2,.5,1)',fill:'backwards'});return}
            const a=old.boxes[s.from[i]],kx=(a[2]-a[0])/(p.box[2]-p.box[0]),ky=(a[3]-a[1])/(p.box[3]-p.box[1]);c.style.transformOrigin='0 0';
            c.animate([{transform:`translate(${a[0]-L-kx*p.box[0]}px,${a[1]-U-ky*p.box[1]}px) scale(${kx},${ky})`},{transform:'translate(0,0) scale(1,1)'}],{duration:460,easing:'cubic-bezier(.3,1,.4,1)'})});
          // 새 글자에 없는 옛 조각은 자리에서 옅어지며 사라진다(공의 ㅇ)
          if(old){const keep=Object.values(s.from);old.cv.forEach((c,i)=>{if(keep.includes(i)||rm())return;const g=document.createElement('div');g.className='blk';g.style.left=old.blk.style.left;g.style.top=old.blk.style.top;g.appendChild(c);pl.appendChild(g);g.animate([{opacity:1},{opacity:0}],{duration:300,fill:'forwards'}).onfinish=()=>g.remove()});old.mine.forEach(e=>e.remove())}
          // 이미 아는 조각들로 된 글자(버)는 한 덩이로 붙여 한 번에 옮긴다(아는 ㅂ과 ㅓ를 하나씩 다시 끼우니 쉽고 지루했다, 여덟째 날 따라가기 둘)
          const G=s.groups||(s.one?[s.move]:s.move.map(i=>[i])),gb=G.map(g=>[0,1].map(j=>Math.min(...g.map(i=>P[i].box[j]))).concat([2,3].map(j=>Math.max(...g.map(i=>P[i].box[j]))))),wd=gb.map(b=>b[2]-b[0]),gap=40,end=!o.steps[n+1];let x=(o.obj?124:W/2)-(wd.reduce((a,b)=>a+b,0)+gap*(wd.length-1))/2,left=G.length;
          const fin=()=>{if(!rm())mine.forEach(e=>e.animate([{transform:'scale(1)'},{transform:'scale(1.035)'},{transform:'scale(1)'}],{duration:260}));
            play(s.snd);bs.textContent=s.done;const lap=q('#lap');if(lap)lap.style.opacity=0;
            const tell=()=>{res.innerHTML=eqRow(s.eq||s.ch,true,true)+(s.note?`<p class="body">${esc(s.note)}</p>`:'');eqDraw(res);res.classList.add('on')};
            if(n&&!rm()){res.classList.remove('on');later(tell,240)}else tell();
            // 만든 낱말의 물건이 빈 탁자에 놓인다(공)
            if(s.thing){thing=document.createElement('img');thing.className='ob';thing.alt='';thing.src=img(s.thing);thing.style.cssText=`width:100px;left:${(W-100)/2}px;top:${(ty-54).toFixed(0)}px`;pl.appendChild(thing);
              if(!rm())thing.animate([{transform:'translateY(-30px)',opacity:0},{transform:'translateY(0)',opacity:1,offset:.55},{transform:'scale(1.05,.95)',offset:.72},{transform:'none'}],{duration:460,easing:'ease-out'})}
            if(end){pl.classList.add('fin');pl.querySelectorAll('.bl').forEach((e,i)=>later(()=>e.classList.add('on'),rm()?0:350+i*320));q('[data-next]').disabled=false}
            else later(()=>{if(pl.isConnected){old={boxes,mine,cv,blk};run(n+1)}},s.wait||2900)};
          G.forEach((g,k)=>{const[x0,y0,x1,y1]=gb[k],w=x1-x0+pad*2,h=y1-y0+pad*2,sl=g.map(i=>{const d=dent(lo[i].c,hi[i].c);d.className='slot';blk.insertBefore(d,blk.querySelector('canvas:not(.slot)'));return d}),Js=g.map(i=>felted(s.known.includes(i)?K[i].c:P[i].c)),J=Js[0],pc=document.createElement('div');
            pc.className='pc';Object.assign(pc.style,{width:w+'px',height:h+'px'});Js.forEach(c=>{c.style.left=(pad-x0)+'px';c.style.top=(pad-y0)+'px';pc.appendChild(c)});pl.appendChild(pc);mine.push(pc);
            const home=[x-pad,Math.min(ty-h/2,H-16-(h-pad))],tgt=[L+x0-pad,U+y0-pad],ip=inkPoint(J),tip=[ip[0]-x0+pad,ip[1]-y0+pad];x+=wd[k]+gap;pc.style.transformOrigin=`${cx-tgt[0]}px ${cy-tgt[1]}px`;
            const put=(p,anim)=>{pc.classList.toggle('go',!!anim&&!rm());pc.style.left=p[0]+'px';pc.style.top=p[1]+'px'};put(home,false);if(n&&!rm())pc.animate([{opacity:0},{opacity:1}],{duration:260,delay:260,fill:'backwards'});
            let on=false,drag=null;
            const lock=()=>{if(on)return;on=true;noHint();put(tgt,true);pc.classList.add('in');left--;if(left)[].concat(s.ms[k]).forEach((m,j)=>later(()=>{if(left)play(m)},j*620));
              later(()=>{sl.forEach(d=>d.style.opacity=0);if(!left&&pl.isConnected)fin()},rm()?0:290)};
            pc.onpointerdown=e=>{if(on)return;pc.setPointerCapture(e.pointerId);const[a,b]=local(e);drag={x:a,y:b,l:parseFloat(pc.style.left),t:parseFloat(pc.style.top),moved:false};pc.classList.remove('go');pc.style.cursor='grabbing'};
            pc.onpointermove=e=>{if(!drag)return;const[a,b]=local(e),dx=a-drag.x,dy=b-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;pc.style.left=(drag.l+dx)+'px';pc.style.top=(drag.t+dy)+'px'};
            pc.setAttribute('role','button');pc.tabIndex=0;pc.setAttribute('aria-label',pieceName(s.ch,g,P.length));pressKey(pc,()=>{if(on)return;const next=pl.querySelectorAll('.pc:not(.in)');lock();pc.removeAttribute('tabindex');[...next].find(e=>e!==pc)?.focus()});
            pc.onpointerup=()=>{if(!drag)return;const near=Math.hypot(parseFloat(pc.style.left)-tgt[0],parseFloat(pc.style.top)-tgt[1])<80,moved=drag.moved;drag=null;pc.style.cursor='';if(near||!moved)lock();else put(home,true)};
            // 손가락은 조각의 획 위를 짚고 자리까지 끌어 보인다(글자마다 처음 한 번)
            if(!k&&guide('build')){const a=[ox+home[0]+tip[0],oy+home[1]+tip[1]],b=[ox+tgt[0]+tip[0],oy+tgt[1]+tip[1]];later(()=>{if(pc.isConnected&&!on&&!drag)hint([a,a,b,b],1700)},n?900:450)}})};
        run(0);if(o.hear)play(o.hear)}}}

  function traceMount(r){
    const box=r.querySelector('#tr'),S=300;box.tabIndex=0;box.setAttribute('role','button');box.setAttribute('aria-label',t().trSay);
    const pale=glyph('가',214,'#E6E6E3',S),mine=document.createElement('canvas');mine.width=mine.height=S*DPR;mine.style.width=mine.style.height=S+'px';
    box.prepend(mine);box.prepend(pale);
    const g=mine.getContext('2d');g.scale(DPR,DPR);g.lineCap='round';g.lineJoin='round';g.lineWidth=24;g.strokeStyle='#AE322A';
    const gd=pale.getContext('2d').getImageData(0,0,S*DPR,S*DPR).data;const idx=[];for(let i=0;i<gd.length;i+=4*3)if(gd[i+3]>60)idx.push(i);
    let last=null,done=false;
    const pos=e=>{const r2=box.getBoundingClientRect(),s=r2.width/S;return[(e.clientX-r2.left)/s,(e.clientY-r2.top)/s]};
    const cover=()=>{const md=g.getImageData(0,0,S*DPR,S*DPR).data;let n=0;for(const i of idx)if(md[i+3]>60)n++;return n/idx.length};
    box.onpointerdown=e=>{if(done||e.target.dataset.clear!==undefined)return;box.setPointerCapture(e.pointerId);last=pos(e);g.beginPath();g.arc(last[0],last[1],12,0,7);g.fillStyle='#AE322A';g.fill()};
    box.onpointermove=e=>{if(!last||done)return;const p=pos(e);g.beginPath();g.moveTo(last[0],last[1]);g.lineTo(p[0],p[1]);g.stroke();last=p};
    box.onpointerup=()=>{if(!last)return;last=null;if(!done&&cover()>.5)finish()};
    // 손가락이나 마우스를 쓰지 못하면 누르는 것으로 마친다
    const finish=()=>{done=true;const f=felted(glyph('가',214,'#AE322A',S));const gg=pale.getContext('2d');gg.setTransform(1,0,0,1,0,0);gg.clearRect(0,0,S*DPR,S*DPR);gg.drawImage(f,0,0);
      g.clearRect(0,0,S,S);play('ga');const fb=r.querySelector('#fb');fb.textContent=t().trDone;r.querySelector('[data-next]').disabled=false};
    pressKey(box,()=>{if(!done)finish()});
    r.querySelector('[data-clear]').onclick=e=>{e.stopPropagation();if(done)return;g.clearRect(0,0,S,S)};
    if(guide('trace')){const b=chunks('가',214,'#000',S)[0].box;const ox=45,oy=r.querySelector('#tr').offsetTop+lessonTop(r);
      const p=[[b[0]+8,b[1]+14],[b[0]+8,b[1]+14],[b[2]-10,b[1]+14],[b[0]+(b[2]-b[0])*.25,b[3]-10],[b[0]+(b[2]-b[0])*.25,b[3]-10]].map(q=>[q[0]+ox,q[1]+oy]);later(()=>hint(p,1900),450)}
  }

  // 듣고 고르기: 두 글자 가운데 들린 것을 n번 고른다
  function quiz(at,label,pair,n,o={}){return{bar:'k',hi:'k',html:`<div class="scr">${top(at)}<div class="lesson"><div class="lbl" style="justify-content:space-between"><span>${esc(label)}</span><span class="mono" id="rd">${n>1?'1/'+n:''}</span></div>
      <p class="say">${esc(o.say||t().liSay)}</p><div class="center" style="margin-top:92px"><button class="pillbtn" id="pl" style="height:56px;border-radius:28px;padding:0 24px 0 18px;font-size:16px">${SPK}<span>${esc(t().again)}</span></button></div>
      <div class="row2" style="margin-top:44px">${pair.map(p=>`<button class="ans" data-a="${p[0]}" data-c="${p[1]}" aria-label="${p[1]}"></button>`).join('')}</div><p class="fb" id="fb"></p></div>
      <div class="act"><button class="cta k" data-next disabled>${esc(t().next)}</button></div></div>`,
      mount(r){const ch=Object.fromEntries(pair),ks=pair.map(p=>p[0]);if(Math.random()<.5)ks.reverse();const order=ks.slice(0,n);let i=0,busy=false,q1=null;const fb=r.querySelector('#fb');
        r.querySelectorAll('.ans').forEach(b=>b.appendChild(n>1&&!o.dark?felted(glyph(b.dataset.c,92,'#AE322A',160)):felted(glyph(b.dataset.c,92,'#2a1f19',160),.5)));
        const put=()=>{q1=ask({kind:'hear',text:ch[order[i]]});fb.textContent='';fb.className='fb';if(n>1)r.querySelector('#rd').textContent=`${i+1}/${n}`;r.querySelectorAll('.ans').forEach(b=>b.className='ans');later(()=>{if(r.isConnected)hear(q1,order[i])},250)};
        r.querySelector('#pl').onclick=()=>hear(q1,order[Math.min(i,n-1)]);
        r.querySelectorAll('.ans').forEach(b=>b.onclick=()=>{if(busy||i>=n)return;const a=b.dataset.a;q1.answer({correct:a===order[i],selected:ch[a],right:ch[order[i]]});
          if(a===order[i]){b.className='ans ok';fb.className='fb';fb.textContent=o.right?o.right[a]:t().right(ch[a]);play('earn');busy=true;
            later(()=>{busy=false;i++;if(i<n)put();else r.querySelector('[data-next]').disabled=false},i+1<n?o.wait||900:900)}
          else{b.className='ans';void b.offsetWidth;b.className='ans no';fb.className='fb no';fb.textContent=t().wrong(ch[a]);play(a)}});
        put()}}}

  // 몽글 도와주기: 잘못 온 물건을 메모의 글자 하나로 바로잡는다
  function help(at,o){return{bar:'k',hi:'k',html:`<div class="scr">${top(at)}<div class="lesson"><div class="lbl">${esc(o.lbl||t().teach)}</div><p class="say" id="tsay">${esc(o.say)}</p>
      <div class="scenepic"${o.hi?` style="height:${o.hi}px"`:''}><img src="${img(o.img[0])}" alt="" id="mp"><img src="${img(o.img[1])}" alt="" id="mh" style="opacity:0"></div>
      <div class="noterow"><div class="lbl">${esc(o.wrote||t().wrote)}</div><div class="note${o.msg?' msg':''}${o.slip?' slip':''}"><div class="glyphbox" id="gw" role="img" style="width:${o.note(0).length*54+4}px;height:66px"></div><span class="gloss" id="gloss">${esc(o.gl[0])}</span></div></div>
      <div id="fixq"><div class="qrow"><p class="say q">${esc(o.fix)}</p><button class="qspk" data-snd="${o.snd}" aria-label="${esc(o.want)}">${SPK}</button></div>
      <div class="row2 pieces${o.ps.length>2?' three':''}">${o.ps.map(p=>`<button class="piece" data-p="${p[0]}" data-c="${p[1]}"${p[2]?` data-to="${p[2]}"`:''}${p[3]!=null?` data-at="${p[3]}"`:''} aria-label="${p[1]}"></button>`).join('')}</div></div><p class="fb" id="fb"></p></div>
      <div class="act"><button class="cta k" data-next disabled>${esc(t().next)}</button></div></div>`,
      mount(r){
        // 메모는 바꿀 글자만 코랄. 옆의 작은 뜻도 함께 바뀐다
        // 메모 칸은 실제 글자 폭으로 잡아 옆의 뜻이 낱말에 붙어 읽히게 한다(라마와 llama가 멀리 떨어져 보였다, 다섯째 날 미학 맹검). 문자 말풍선(셋째 날)은 테두리 여백 때문에 그대로
        const adv=(()=>{const g=document.createElement('canvas').getContext('2d');g.font='760 52px "SUIT Variable"';return g.measureText('가').width})();
        const bx=r.querySelector('#gw'),wOf=p=>o.msg?p.length*54+4:Math.ceil(p.length*adv)+6,need=[].concat(o.ok),got=new Set(),note=()=>{const p=o.note(got.size,got),w=wOf(p),c=glyphs(p,52,w,66);c.dataset.w=w;bx.setAttribute('aria-label',wordOf(p));return c};let c=note();bx.style.width=c.dataset.w+'px';bx.appendChild(c);const fb=r.querySelector('#fb'),gl=r.querySelector('#gloss'),q1=ask({kind:'build',text:o.word}),right=o.ps.find(p=>p[0]===need[need.length-1])[1],ps=r.querySelectorAll('.piece'),Z=ps.length>2?104:116;
        // 고를 조각은 글자 만들기의 조각과 같은 펠트 자모
        ps.forEach(b=>b.appendChild(felted(glyph(b.dataset.c,Z*.74,'#AE322A',Z))));
        // 고른 조각이 메모의 글자까지 날아가 붙는다(메모와 조각이 따로 노는 것 같았다, 셋째 날 미학 맹검, 12-05). 바뀌는 글자는 o.at번째(없으면 첫 글자)
        // 글자 칸은 실제 글자 폭으로 잡고, 조각마다 음절 속 제자리(o.ps의 셋째 값: 글자 가운데에서 옮길 px, 면의 ㅕ는 오른쪽 위, ㄴ은 아래)에 내려앉는다
        const fly=b=>{if(rm())return;const s=b.querySelector('canvas'),E=el.getBoundingClientRect(),k=E.width/390,f=s.getBoundingClientRect(),g=bx.getBoundingClientRect(),c=document.createElement('canvas');c.width=s.width;c.height=s.height;c.getContext('2d').drawImage(s,0,0);
          Object.assign(c.style,{position:'absolute',zIndex:20,pointerEvents:'none',left:(f.left-E.left)/k+'px',top:(f.top-E.top)/k+'px',width:Z+'px',height:Z+'px'});el.appendChild(c);
          const to=(b.dataset.to||'0,0').split(',').map(Number),x=(g.left-f.left)/k+adv*((b.dataset.at!=null?+b.dataset.at:o.at||0)+.5)+to[0]-Z/2,y=(g.top-f.top)/k+33+to[1]-Z/2;
          c.animate([{transform:'none',opacity:1},{transform:`translate(${x}px,${y}px) scale(.46)`,opacity:.95,offset:.82},{transform:`translate(${x}px,${y}px) scale(.42)`,opacity:0}],{duration:430,easing:'cubic-bezier(.4,0,.25,1)'}).onfinish=()=>c.remove()};
        ps.forEach(b=>b.onclick=()=>{if(got.size===need.length||got.has(b.dataset.p))return;
          if(need.includes(b.dataset.p)){got.add(b.dataset.p);if(got.size===need.length)q1.answer({correct:true,selected:b.dataset.c,right:b.dataset.c});ps.forEach(x=>x.classList.remove('no'));b.classList.add('ok');fly(b);fb.className='fb';fb.textContent='';gl.style.opacity=0;
            const all=got.size===need.length,now=note();if(all)ps.forEach(x=>{if(!need.includes(x.dataset.p))x.classList.add('off')});
            later(()=>{if(!bx.isConnected)return;const was=c;c=now;now.style.opacity=0;now.style.transition='opacity .25s';bx.style.width=now.dataset.w+'px';bx.appendChild(now);requestAnimationFrame(()=>{now.style.opacity=1;was.style.transition='opacity .25s';was.style.opacity=0});
              // 조각이 더 있어야 하는 날: 메모는 바로 바뀌지만 아직 낱말이 아니라 뜻은 비워 둔다
              if(!all){r.querySelector('.qrow .q').textContent=t().oneMore;return}
              later(()=>{gl.textContent=o.gl[1];gl.style.opacity=1},300);
              r.querySelector('#mh').style.opacity=1;r.querySelector('#mp').style.opacity=0;play(o.snd);later(()=>play('mii'),700);r.querySelector('#tsay').textContent=o.right;
              // 다 고친 뒤에는 윗줄의 「고치기」도 끝난 말로 바꾼다(정답 뒤에도 Fix the order slip이 남아 끝난 일을 다시 시켰다, 다섯째 날 미학 맹검)
              r.querySelector('.lesson>.lbl').textContent=t().fixedLbl;
              // 답을 고른 뒤에는 물음을 거두고, 옆 단추가 바뀐 낱말을 들려주는 줄로 바꾼다(4판 맹검: 정답 뒤에도 굵은 물음이 남아 다시 골라야 할 것 같았다, 12-04)
              const q=r.querySelector('.qrow .q');q.textContent=t().fixDone;q.classList.add('done');
              r.querySelector('[data-next]').disabled=false},rm()?0:330)}
          else{q1.answer({correct:false,selected:b.dataset.c,right});b.classList.remove('no');void b.offsetWidth;b.classList.add('no');fb.className='fb no';fb.textContent=typeof o.wrong==='function'?o.wrong(b.dataset.p):o.wrong;play('miyu')}})}}}

  return{eqRow,eqDraw,spk,hint,noHint,meet,meetO,puff,stage,bindSign,light,signDay,readSheet,readSign,make,traceMount,quiz,help};
}
