// 서울행 — WORLD 새 학생 첫 실행(설계 experiences/seoul-arrival/설계.md). 15판 시안을 옮긴 화면이다.
// 앱의 전체 화면 틀(같은 출처 iframe) 안에서 돌고, 저장 · 1화 열기 · 나가기는 부모 창의 SYNKSeoulHost로만 한다.
// 움직임 · 소리 값은 시안에서 재서 정한 값이라 함부로 바꾸지 않는다.
import {THEATER,ARENA,LOOK_FACES as LOOK_FACES_DATA} from './data.mjs';
import {LANG,L,sub,setLang} from './strings.mjs';
import {hangulName,calledName} from './name-hangul.mjs';
import {createNameTrace,nameSyllables,signSvg} from './name-trace.mjs';
import {clubCall,clubWanted} from './club-call.mjs';
import {FANS,curtainSay,bestSay,faceCount} from './fans.mjs';
import {fanLine} from './fan-lines.mjs';
// 2화 이후 진도(팀, 부르는 말, 꿈 문, 오디션)는 진도 기록 모듈만 셈한다. 서울행은 그 답으로 부스, 꿈 바꾸기, 「내 길」 이름과 급을 그린다.
import {내길이름,꿈바꾸기,꿈바꾸기닫힘,꿈잠김글,부스고정,부스부르는말} from '../drama/s1/진도기록.mjs';
const HOST=(()=>{try{if(window.parent!==window&&window.parent.location.origin===location.origin)return window.parent.SYNKSeoulHost||null;}catch{}return null;})();
const A=name=>new URL(`./assets/img/${name}.webp`,import.meta.url).href;
// 첫 화면 필름(리벳)에서 넷이 다 보이는 장. 첫 화면과 같은 파일이다
const FILM_FOUR=new URL('../brand-opening/assets/world-title-rivet-still.webp',import.meta.url).href;
const IMG={note1:A('note1'),mirror:A('mirror'),desk_idol:A('desk-idol'),desk_actor:A('desk-actor'),note:A('note0'),mom:A('mom'),airport:A('airport'),immigration:A('immigration'),room:A('room'),roomLit:A('room-lit'),drama:A('drama'),bag_idol:A('bag-idol'),bag_actor:A('bag-actor'),plane:A('plane'),train:A('train'),gate:A('gate'),booth:A('booth'),idol:A('idol'),actor:A('actor'),idolGoal:A('debut-stage'),actorGoal:A('premiere'),theaterBase:A(THEATER.base),theaterSeats:A(THEATER.atlas),arenaBase:A(ARENA.base),arenaSeats:A(ARENA.atlas),tmoney:A('tmoney'),bus:A('bus')};
const AUD=Object.fromEntries(['amb_airport','amb_cabin','amb_campus','amb_canteen','amb_clock','amb_dawn','amb_hall','amb_room','amb_train','bgm_anthem','bgm_campus','bgm_journey','pix_impact_bass_1','pix_notification','pix_riser','pix_sparkle','pix_whoosh_cinematic','pix_whoosh_short','sfx_applause','sfx_crowd','sfx_imo','sfx_print','sfx_stamp','sfx_walk','sfx_zip'].map(name=>[name,new URL(`./assets/snd/${name}.mp3`,import.meta.url).href]));
/* 곡 안 박 시각(초) */
const ANTHEM_DROP=[3.05,48.16,102.51];
const $=s=>document.querySelector(s);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches||HOST?.reduced?.()===true;
// 기다림은 「읽는 시간」이라 동작 줄이기에서도 줄이지 않는다(줄이는 것은 움직임뿐 —
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* 그림 받기: 차례가 오기 전에 미리 받아 풀어 두고, 컷을 바꿀 때 아직이면 3초까지만 기다린다(그 뒤에는 글과 소리를 먼저 잇는다). */
const pics=new Map();
function pre(name){const src=IMG[name];if(!src)return Promise.resolve(null);if(!pics.has(src))pics.set(src,new Promise(res=>{const i=new Image();i.decoding='async';i.onload=()=>{const d=i.decode?i.decode().catch(()=>{}):Promise.resolve();d.then(()=>res(i));};i.onerror=()=>res(null);i.src=src;}));return pics.get(src);}
const warm=names=>names.forEach(n=>pre(n));
// 화면에 박힌 그림은 차례가 올 때 받는다(타이틀이 떠 있는 동안 받을 양을 줄인다)
const fillLazy=(attr='data-src')=>document.querySelectorAll(`img[${attr}]`).forEach(i=>{i.src=i.getAttribute(attr);i.removeAttribute(attr);});
const WARM={first:['room','roomLit','drama','mirror'],story:d=>['desk_'+d,'bag_'+d,'mom','airport','note','plane','immigration','train','tmoney','bus','gate','booth'],road:d=>[d+'Goal',d==='actor'?'theaterBase':'arenaBase',d==='actor'?'theaterSeats':'arenaSeats','note1']};
const ready=name=>Promise.race([pre(name),new Promise(r=>setTimeout(r,3000))]);
/* 양옆 흐린 판(넓은 화면): 지금 그림을 칸 밖에도 깐다 */
const ambientImg=document.getElementById('ambientImg');
function ambient(src){if(!ambientImg||!src)return;ambientImg.parentNode.classList.remove('dim');if(ambientImg.dataset.src===src)return;ambientImg.dataset.src=src;ambientImg.src=src;}
// 시작 화면부터 밤의 내 방까지는 양옆을 검게 비운다. 거울 장면(cut)이 양옆을 다시 켠다
const ambientOff=()=>ambientImg?.parentNode.classList.add('dim');
/* 저장: 부모 통로로 넘기고 기다리지 않는다(저장이 늦어도 이야기는 간다) */
function save(patch){if(state.replayOf)return;try{Promise.resolve(HOST?.save?.(patch)).catch(()=>{});}catch{}}


/* ══ 소리 ══ 곡 · 배경 소리는 오디오 요소 → 필터 → 버스, 짧은 소리는 미리 푼 버퍼, 단추 · 말소리는 WORLD 펠트 합성(world-sound.mjs와 같은 식) */
const SND=(()=>{
  let ctx=null,master,musicBus,ambBus,sfxBus,voBus,on=true;
  try{on=localStorage.getItem('synk.world.seoul.sound')!=='off';}catch{}
  const tracks={},bufs={},loops={},asked=new Set();
  // 짧은 소리는 풀어 둔다. 첫 장면에 쓰는 셋만 미리, 나머지는 시작한 뒤에(warmAll)
  function load(k){if(asked.has(k)||!ctx)return;asked.add(k);fetch(AUD[k]).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer();}).then(a=>ctx.decodeAudioData(a)).then(b=>{bufs[k]=b;}).catch(()=>{asked.delete(k);});}
  function warmAll(){ensure();for(const k of Object.keys(AUD))if(/^(sfx|pix|amb)_/.test(k))load(k);}
  // 페이지를 열 때 미리 만든다(멈춘 AudioContext로도 풀기는 된다) — 첫 장면의 방 소리가 버퍼를 기다리다 빠지지 않게
  function ensure(){
    if(ctx)return ctx;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;
    ctx=new AC({latencyHint:'interactive'});master=ctx.createGain();master.gain.value=on?1:0;master.connect(ctx.destination);
    musicBus=ctx.createGain();ambBus=ctx.createGain();sfxBus=ctx.createGain();musicBus.gain.value=.78;ambBus.gain.value=1;sfxBus.gain.value=.9;
    voBus=ctx.createGain();voBus.gain.value=1;
    [musicBus,ambBus,sfxBus,voBus].forEach(b=>b.connect(master));
    for(const k of ['amb_room','amb_clock','pix_whoosh_short'])load(k);
    track('bgm_anthem');
    return ctx;
  }
  // 첫 탭 안에서 곡 요소를 모두 한 번 깨운다(아이폰은 요소마다 제스처 안의 play가 한 번 필요했다)
  let woke=false;
  function unlock(){const c=ensure();if(c&&c.state!=='running')c.resume().catch(()=>{});try{navigator.audioSession&&(navigator.audioSession.type='playback');}catch{}
    if(woke)return;woke=true;for(const n of ['bgm_anthem','bgm_journey','bgm_campus']){const t=track(n);if(t&&t.el.paused){t.el.play().then(()=>{if(!t.want)t.el.pause();}).catch(()=>{});}}}
  function track(name){
    if(tracks[name])return tracks[name];const c=ctx;if(!c||!AUD[name])return null;
    const el=new Audio(AUD[name]);el.preload=name==='bgm_anthem'?'auto':'metadata';el.loop=/campus|journey/.test(name);
    const src=c.createMediaElementSource(el),hp=c.createBiquadFilter(),lp=c.createBiquadFilter(),g=c.createGain();
    hp.type='highpass';hp.frequency.value=20;lp.type='lowpass';lp.frequency.value=20000;g.gain.value=0;
    src.connect(hp);hp.connect(lp);lp.connect(g);g.connect(musicBus);
    return tracks[name]={el,hp,lp,g,want:false,timer:0};
  }
  const ramp=(p,v,dur)=>{const t=ctx.currentTime;p.cancelScheduledValues(t);p.setValueAtTime(p.value,t);p.linearRampToValueAtTime(v,t+Math.max(.02,dur));};
  // 배경 소리는 푼 버퍼를 고리로 — MP3 요소 loop는 바퀴마다 이음새가 남는다. 파일 앞뒤 0.1초는 고리의 끝 · 처음을 덧댄 것이라(qa/소리다듬기.py PAD) 건너 돈다
  const AMB_PAD=.1;
  function ambient(name,vol,fade){
    const c=ensure();if(!c)return;let L=loops[name];
    if(L&&L.pending){clearTimeout(L.pending);delete loops[name];L=null;}
    if(!L){if(!bufs[name]){loops[name]={pending:setTimeout(()=>{delete loops[name];ambient(name,vol,fade);},120)};return;}const s=c.createBufferSource(),g=c.createGain();s.buffer=bufs[name];s.loop=true;s.loopStart=AMB_PAD;s.loopEnd=s.buffer.duration-AMB_PAD;g.gain.value=0;s.connect(g);g.connect(ambBus);s.start(0,AMB_PAD);L=loops[name]={s,g};}
    clearTimeout(L.timer);ramp(L.g.gain,vol,fade);
  }
  function play(name,{at=null,vol=1,fade=.6,bus='music'}={}){
    if(bus==='amb'){ambient(name,vol,fade);return null;}
    const t=track(name);if(!t)return null;t.want=true;clearTimeout(t.timer);
    if(at!=null){try{t.el.currentTime=at;}catch{}}
    t.el.play().catch(()=>{});ramp(t.g.gain,vol,fade);return t.el;
  }
  function level(name,vol,dur=.8){const t=tracks[name];if(t&&ctx)ramp(t.g.gain,vol,dur);}
  function stop(name,dur=1){
    if(!ctx)return;const L=loops[name];
    if(L&&L.pending){clearTimeout(L.pending);delete loops[name];return;}
    if(L){ramp(L.g.gain,0,dur);clearTimeout(L.timer);L.timer=setTimeout(()=>{try{L.s.stop();}catch{}delete loops[name];},dur*1000+100);return;}
    const t=tracks[name];if(!t)return;t.want=false;ramp(t.g.gain,0,dur);clearTimeout(t.timer);t.timer=setTimeout(()=>{if(!t.want)t.el.pause();},dur*1000+100);
  }
  // from=true면 먹먹한 상태에서 시작해 열린다(앞 램프를 지우지 않고 값부터 놓는다 —
  function muffle(name,yes,dur=1.2,{from=null}={}){const t=tracks[name];if(!t||!ctx)return;const now=ctx.currentTime;
    for(const [p,v,v0] of [[t.lp.frequency,yes?950:20000,yes?20000:950],[t.hp.frequency,yes?420:20,yes?20:420]]){p.cancelScheduledValues(now);p.setValueAtTime(from?v0:p.value,now);p.exponentialRampToValueAtTime(v,now+dur);}}
  function sfx(name,vol=1,when=0){const c=ensure();if(!c||!bufs[name])return;const s=c.createBufferSource(),g=c.createGain();s.buffer=bufs[name];g.gain.value=vol;s.connect(g);g.connect(sfxBus);s.start(c.currentTime+when);}
  /* ── 목소리 줄(이름 쓰기 · 서하 응원, name-coach.mjs): 미리 풀어 두고 한 번에 한 줄만, 도는 동안 곡을 낮춘다. 아직 안 풀렸으면 그 줄은 건너뛴다(늦게 나오는 응원은 엇박) ── */
  const vo={};let voNow=null;
  function voWarm(url){const c=ensure();if(!c||vo[url])return;vo[url]=fetch(url).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer();}).then(a=>c.decodeAudioData(a)).then(b=>{vo[url]=b;return b;}).catch(()=>{delete vo[url];return null;});}
  function hush(){if(!voNow||!ctx)return;const {s,g}=voNow;voNow=null;try{g.gain.setTargetAtTime(0,ctx.currentTime,.03);s.stop(ctx.currentTime+.15);}catch{}ramp(musicBus.gain,.78,.5);}
  function speak(url,{vol=1}={}){const c=ensure();if(!on||!c||c.state!=='running')return null;const b=vo[url];if(!(b instanceof AudioBuffer)){voWarm(url);return null;}
    hush();const s=c.createBufferSource(),g=c.createGain();s.buffer=b;g.gain.value=vol;s.connect(g);g.connect(voBus);s.start();ramp(musicBus.gain,.4,.18);
    const me={s,g};voNow=me;s.onended=()=>{if(voNow===me){voNow=null;ramp(musicBus.gain,.78,.6);}};return b.duration;}
  function toggle(){on=!on;try{localStorage.setItem('synk.world.seoul.sound',on?'on':'off');}catch{}if(!on)hush();if(ctx)ramp(master.gain,on?1:0,.25);return on;}
  /* ── 펠트 합성(world-sound.mjs FELT · storyVoice와 같은 식) ── */
  let nb=null;function noise(){if(!nb){const n=Math.floor(ctx.sampleRate*.6);nb=ctx.createBuffer(1,n,ctx.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;}const s=ctx.createBufferSource();s.buffer=nb;return s;}
  const vary=a=>1+(Math.random()*2-1)*a;
  function env(g,t,pk,a,d){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(pk,.0002),t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);}
  function tone(dest,{type='sine',f,f2=0,glide=.04,t,peak,att=.004,dec=.08}){const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+glide);env(g,t,peak,att,dec);o.connect(g);g.connect(dest);o.start(t);o.stop(t+att+dec+.03);}
  function burst(dest,{t,peak,att=.001,dec=.03,filters=[]}){const s=noise(),g=ctx.createGain();let n=s;for(const [ty,f,q=.7,f2=0,du=0] of filters){const fl=ctx.createBiquadFilter();fl.type=ty;fl.frequency.setValueAtTime(f,t);if(f2)fl.frequency.exponentialRampToValueAtTime(f2,t+du);fl.Q.value=q;n.connect(fl);n=fl;}n.connect(g);g.connect(dest);env(g,t,peak,att,dec);s.start(t,Math.random()*.3);s.stop(t+att+dec+.03);}
  function marimba(d,t,f,v=1){tone(d,{f,t,peak:.1*v,att:.002,dec:.42});tone(d,{f:f*3.99,t,peak:.025*v,att:.001,dec:.06});burst(d,{t,peak:.18*v,att:.0008,dec:.007,filters:[['bandpass',2200,1]]});}
  function bell(d,t,f,v=1){tone(d,{f,t,peak:.05*v,att:.002,dec:.7});tone(d,{f:f*1.0023,t,peak:.03*v,att:.002,dec:.6});tone(d,{f:f*2,t,peak:.012*v,att:.001,dec:.18});}
  const FELT={
    tap(d,t){burst(d,{t,peak:.55*vary(.12),att:.0015,dec:.038,filters:[['bandpass',1150*vary(.08),.9],['lowpass',2800]]});tone(d,{f:175*vary(.05),f2:118,glide:.05,t,peak:.085,att:.002,dec:.06});},
    select(d,t){FELT.tap(d,t);marimba(d,t+.02,659.25*vary(.02),.55);},
    page(d,t){burst(d,{t,peak:.42,att:.05,dec:.16,filters:[['bandpass',620*vary(.06),.8,2600,.17],['highpass',300]]});burst(d,{t:t+.14,peak:.3,att:.002,dec:.05,filters:[['bandpass',900,.9],['lowpass',2200]]});tone(d,{f:132,f2:92,glide:.07,t:t+.14,peak:.08,att:.003,dec:.07});},
    open(d,t){burst(d,{t,peak:.5,att:.012,dec:.1,filters:[['lowpass',1000,.7,1800,.08]]});tone(d,{f:220,f2:330,glide:.09,t,peak:.05,att:.01,dec:.1});},
    ok(d,t){marimba(d,t,523.25);marimba(d,t+.09,783.99);},
    done(d,t){[1046.5,1318.5,1568,2093].forEach((f,i)=>bell(d,t+i*.085,f,i===3?1.1:1));},
    reward(d,t){[523.25,659.25,783.99].forEach((f,i)=>marimba(d,t+i*.1,f,.9));bell(d,t+.3,1568,1.2);},
    // 기내 방송 차임: 높은 음 → 낮은 음, 길게 울림
    chime(d,t){[[784,0],[622.25,.62]].forEach(([f,o])=>{tone(d,{f,t:t+o,peak:.09,att:.004,dec:1.6});tone(d,{f:f*2,t:t+o,peak:.02,att:.003,dec:.6});tone(d,{f:f*3.01,t:t+o,peak:.008,att:.002,dec:.25});});},
    // 셔터: 짧은 철컥 두 번
    shutter(d,t){burst(d,{t,peak:.6,att:.0006,dec:.012,filters:[['highpass',1800]]});burst(d,{t:t+.07,peak:.5,att:.0006,dec:.02,filters:[['bandpass',1400,1.2]]});tone(d,{f:180,f2:90,glide:.05,t:t+.07,peak:.06,att:.002,dec:.05});},
    // 심장 한 번: 낮은 두 박
    heart(d,t){[[0,1],[.18,.7]].forEach(([o,v])=>{tone(d,{f:62,f2:40,glide:.12,t:t+o,peak:.45*v,att:.006,dec:.22});burst(d,{t:t+o,peak:.12*v,att:.002,dec:.03,filters:[['lowpass',300]]});});},
    // 연필 사각 · 휴대폰 진동 두 번 · 도장 쾅
    pencil(d,t){burst(d,{t,peak:.22*vary(.25),att:.002,dec:.035,filters:[['highpass',2400,.7],['bandpass',4200*vary(.12),1.1]]});},
    beep(d,t){tone(d,{f:2093,t,peak:.11,att:.002,dec:.11});tone(d,{type:'square',f:2093,t,peak:.016,att:.002,dec:.08});burst(d,{t:t+.17,peak:.22,att:.003,dec:.05,filters:[['bandpass',900,.9],['lowpass',2400]]});tone(d,{f:140,f2:90,glide:.06,t:t+.17,peak:.06,att:.003,dec:.07});},
    buzz(d,t){[0,.24].forEach(o=>{const lo=ctx.createBiquadFilter();lo.type='lowpass';lo.frequency.value=380;lo.connect(d);tone(lo,{type:'sawtooth',f:150,t:t+o,peak:.3,att:.01,dec:.17});});},
    stamp(d,t){tone(d,{f:95,f2:48,glide:.09,t,peak:.7,att:.002,dec:.16});burst(d,{t,peak:.5,att:.001,dec:.05,filters:[['lowpass',1600]]});burst(d,{t:t+.012,peak:.25,att:.001,dec:.02,filters:[['bandpass',2600,1.2]]});},
    focus(d,t){[0,.085].forEach(o=>tone(d,{f:2100,t:t+o,peak:.05,att:.001,dec:.05}));},
    // 카드 프린터: 모터가 한 번 밀 때마다 낮은 웅 + 롤러 사각, 다 나오면 딸깍
    feed(d,t){const lo=ctx.createBiquadFilter();lo.type='lowpass';lo.frequency.value=650;lo.connect(d);tone(lo,{type:'sawtooth',f:88*vary(.03),f2:104,glide:.22,t,peak:.2,att:.025,dec:.22});burst(d,{t,peak:.14,att:.04,dec:.2,filters:[['bandpass',1700*vary(.1),.8],['highpass',900]]});},
    eject(d,t){burst(d,{t,peak:.5,att:.001,dec:.022,filters:[['bandpass',2600,1.4]]});tone(d,{f:240,f2:150,glide:.05,t,peak:.08,att:.002,dec:.06});burst(d,{t:t+.03,peak:.2,att:.03,dec:.16,filters:[['bandpass',900,.7,2400,.15]]});},
    // 이름 쓰기: 획을 하나 끝낼 때마다 한 음씩 올라가는 마림바(5음 음계) · 순서나 방향이 어긋나면 낮게 두 음(꾸중이 아니라 「어?」)
    step(d,t,k=0){const P=[523.25,587.33,659.25,783.99,880],n=Math.max(0,k|0);marimba(d,t,P[n%5]*(n>=5?2:1),.6);},
    nudge(d,t){marimba(d,t,392,.42);marimba(d,t+.12,329.63,.38);},
    tick(d,t){tone(d,{f:1480*vary(.02),t,peak:.04,att:.001,dec:.03});burst(d,{t,peak:.2,att:.0008,dec:.008,filters:[['bandpass',3000,1.2]]});}
  };
  const LEVEL={step:.42,nudge:.4,pencil:.35,buzz:.5,stamp:.85,tap:.25,select:.3,page:.21,open:.44,ok:.4,done:.39,reward:.45,chime:.5,shutter:.6,heart:.9,tick:.32,focus:.32,feed:.5,eject:.5};
  function felt(name,arg){const c=ensure();if(!c||c.state!=='running'||!FELT[name])return;const o=c.createGain();o.gain.value=LEVEL[name]||.3;o.connect(sfxBus);FELT[name](o,c.currentTime+.005,arg);}
  /* ── 말소리 ── 글자의 모음으로 높이, 문장 끝 부호로 억양. 서하는 밝은 사인, 지호는 낮은 삼각파. 해설은 키보드 딸깍 */
  const JUNG=[2,3,2,3,0,3,0,3,-1,2,3,-1,-1,-3,0,3,-3,-3,-2,-2,5];
  const VOICE={officer:{base:208,type:'triangle',from:.97,glide:.03,att:.004,dec:.075,peak:.042,lp:1500,jit:10},seoha:{base:440,type:'sine',from:1.08,glide:.025,att:.003,dec:.065,peak:.034,lp:2300,harm:.22,jit:30},jiho:{base:262,type:'triangle',from:.94,glide:.03,att:.004,dec:.07,peak:.042,lp:1600,jit:18}};
  function hangul(ch){const c=ch&&ch.codePointAt(0);if(!(c>=0xAC00&&c<=0xD7A3))return null;const i=c-0xAC00;return {jung:Math.floor((i%588)/28),jong:i%28};}
  function contour(chars){const n=chars.length,semi=new Array(n).fill(0),loud=new Array(n).fill(1);let s=0;
    for(let k=0;k<n;k++){const ch=chars[k];if(!'.!?…'.includes(ch)&&k!==n-1)continue;const sy=[];for(let j=s;j<=k;j++)if(hangul(chars[j]))sy.push(j);
      const tail=st=>sy.slice(-st.length).forEach((j,q,l)=>{semi[j]+=st[q+st.length-l.length];});
      if(ch==='?')tail([2,4,7]);else if(ch==='!'){for(const j of sy){semi[j]+=1;loud[j]=1.15;}tail([2]);}else if(ch==='.')tail([-1,-2,-3]);else if(ch==='…')tail([-1,-2]);s=k+1;}
    return {semi,loud};}
  // 해설 · 기내 방송은 소리 없이 글만 나타난다(감성 해설 위의 딸깍은 거슬린다 —. 말소리는 서하 · 지호만.
  function voice(who,text){const chars=Array.from(text),{semi,loud}=contour(chars);
    return k=>{if(!VOICE[who])return;const h=hangul(chars[k]);if(!h||!ctx||ctx.state!=='running')return;const t=ctx.currentTime+.004;
      const p=VOICE[who],sm=semi[k]+JUNG[h.jung]+(p.jit?(Math.random()*2-1)*p.jit/100:0),f=p.base*Math.pow(2,sm/12),closed=h.jong>0,dec=p.dec*(closed?.72:1),pk=p.peak*loud[k]*(closed?.9:1);
      const low=ctx.createBiquadFilter();low.type='lowpass';low.frequency.value=p.lp;low.connect(sfxBus);
      tone(low,{type:p.type,f:f*p.from,f2:p.from!==1?f:0,glide:p.glide,t,peak:pk,att:p.att,dec});
      if(p.harm)tone(low,{type:'sine',f:f*2*p.from,f2:p.from!==1?f*2:0,glide:p.glide,t,peak:pk*p.harm,att:p.att,dec:dec*.6});};}
  return {voWarm,speak,hush,ensure,unlock,warmAll,stopAll(d=.6){for(const k of Object.keys(loops))stop(k,d);for(const k of Object.keys(tracks))stop(k,d);},play,level,stop,muffle,sfx,felt,voice,toggle,get on(){return on;},get ctx(){return ctx;},tracks,loops};
})();
SND.ensure();
$('#sndBtn').onclick=e=>{e.stopPropagation();const on=SND.toggle(),label=on?'소리 끄기':'소리 켜기';$('#sndBtn').dataset.lAria=label;$('#sndBtn').setAttribute('aria-label',L(label));$('#sndWave').style.display=on?'':'none';$('#sndOff').style.display=on?'none':'';};
if(!SND.on){$('#sndWave').style.display='none';$('#sndOff').style.display='';}
// 다시 들어온 뒤의 첫 누름(로그인 복귀 등)에서도 소리를 깨운다
document.addEventListener('pointerdown',e=>{SND.unlock();if(e.target.closest('button,.opt')&&!e.target.closest('.spot'))SND.felt('tap');},{passive:true});

/* ══ 글자 한 자씩(WORLD 이야기 화면과 같은 규칙: 쉼표 +140ms · 마침표 +230ms · 말줄임 +320ms, 투명도만) ══ */
function typeInto(el,text,{cps=23,who=null,marks=[]}={}){
  return new Promise(res=>{
    el.innerHTML='';const chars=Array.from(text),spans=[];
    let html='';chars.forEach((ch,i)=>{html+=`<span class="c">${ch==='<'?'&lt;':ch}</span>`;});el.innerHTML=html;spans.push(...el.querySelectorAll('.c'));
    const blip=SND.voice(who||'narr',text),base=1000/cps;let k=0,timer=0,done=false;
    const finish=()=>{if(done)return;done=true;clearTimeout(timer);spans.forEach(s=>s.classList.add('on'));
      // 형광펜: 다 나타난 뒤 표시할 낱말을 감싼다
      if(marks.length){let h=el.textContent;for(const m of marks)h=h.replace(m,`<mark class="fresh">${m}</mark>`);el.innerHTML=h;requestAnimationFrame(()=>requestAnimationFrame(()=>el.querySelectorAll('mark').forEach(x=>x.classList.remove('fresh'))));}
      res();};
    el._finish=finish;
    if(reduce){finish();return;}
    const step=()=>{if(done)return;if(k>=spans.length){finish();return;}spans[k].classList.add('on');blip(k);const ch=chars[k];k++;
      const w=ch===' '?base*.55:ch===','?base+140:'.!?'.includes(ch)?base+230:ch==='…'?base+320:base;timer=setTimeout(step,w);};
    step();
  });
}

/* ══ 컷씬 ══ */
let RUN=0;const SKIP=new Error('skip');
const guard=r=>{if(r!==RUN)throw SKIP;};
let tapWait=null;
function waitTap(ms){return new Promise(res=>{let t=0;const go=()=>{clearTimeout(t);tapWait=null;res();};tapWait=go;if(ms!=null)t=setTimeout(go,ms);});}
$('#s-cut').addEventListener('click',e=>{if(e.target.closest('button'))return;const n=$('#narr'),p=$('#paText');
  if(n._finish&&!n._done){n._finish();return;}if(p._finish&&!p._done){p._finish();return;}if(tapWait)tapWait();});
let layer=0;
const CUT_POS={mirror:'50% 70%'};
function setCut(name,{kb='in',instant=false,hard=false}={}){
  const next=layer?$('#cutA'):$('#cutB'),prev=layer?$('#cutB'):$('#cutA');layer^=1;
  ambient(IMG[name]);const img=next.querySelector('img');img.src=IMG[name];img.getAnimations().forEach(a=>a.cancel());img.style.transform='';img.style.objectPosition=CUT_POS[name]||'';
  if(!reduce&&kb!=='still'){const K={in:['scale(1.0)','scale(1.07) translate(0,-1%)'],out:['scale(1.08)','scale(1.0)'],left:['scale(1.08) translate(1.5%,0)','scale(1.08) translate(-1.5%,0)'],up:['scale(1.06) translate(0,1.5%)','scale(1.06) translate(0,-1.5%)']}[kb];
    img.animate([{transform:K[0]},{transform:K[1]}],{duration:11000,easing:'ease-out',fill:'forwards'});}
  if(instant){next.style.transition='none';if(hard)prev.style.transition='none';next.classList.add('on');prev.classList.remove('on');void next.offsetWidth;next.style.transition='';prev.style.transition='';}
  else{next.classList.add('on');setTimeout(()=>prev.classList.remove('on'),900);}
  return img;
}
// 그림이 풀린 뒤에 컷을 바꾼다
async function cut(name,opt){await ready(name);return setCut(name,opt);}
async function veil(on,{white=false,ms=450}={}){const v=$('#veil');v.classList.toggle('white',white);v.style.transitionDuration=ms+'ms';v.classList.toggle('on',on);await sleep(ms);}
// 이야기 글은 한국어, 그 아래 작은 줄이 화면 언어(한국어 화면이면 없다)
function narrSub(text){const s=$('#narrSub'),v=sub(text);s.classList.remove('out');s.textContent=v;s.hidden=!v;}
async function narrate(r,text,{hold=null,marks=[]}={}){
  guard(r);const n=$('#narr');n.classList.remove('out');n._done=false;narrSub(text);
  await typeInto(n,text,{cps:15,marks});n._done=true;guard(r);
  $('#tapHint').classList.toggle('on',!state.seenHint);
  await waitTap(hold??(1300+text.length*42));guard(r);
  state.seenHint=true;$('#tapHint').classList.remove('on');
  n.classList.add('out');$('#narrSub').classList.add('out');await sleep(380);guard(r);
}
const state={dream:'idol',lights:0,best:{},scenes:[],replayOf:null,prologue:false,seenHint:false,name:null,nameEn:null,sign:null,from:null,call:null,look:null,dreamPicked:false,momSeen:false,momAnswer:null,issuedAt:null,held:null};
// held: 저장된 서울행 기록 한 벌(readArrival 꼴). 진도 기록 모듈에 그대로 넘긴다. 이번 판의 꿈과 장면은 state에 따로 있고, 저장하면 held도 맞춰 둔다.
const held=()=>state.held||{};
function show(id){if(id==='s-path')ambient(IMG[state.dream+'Goal']);else if(id==='s-gate')ambient(IMG.booth);document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('on',s.id===id));$('#skipBtn').hidden=!(id==='s-cut'&&!state.prologue);if($('#skipAsk').classList.contains('on'))$('#skipStay').click();}

/* ══ 휴대폰 속 필름 ══
 * 첫 화면에서 돌던 리벳의 첫 공개 필름이 누른 뒤에도 화면 가득 이어지고, 카메라가 물러나면 그 필름이 내 방 휴대폰 속이었음이 드러난다
 * (12-16 유호님 「우리 아이돌 뮤비 준비되어있는거로 … 전부 다 재구성」). 새로 만든 장면은 없다.
 * 앞 세 컷은 한 사람씩이고 남산타워가 보이는 다리에 넷이 서는 컷이 2.9초라, 2.65초에 물러나기 시작하는 카메라와 맞는다.
 * 주소는 첫 화면이 이미 받은 것을 그대로 쓴다(세로는 두 필름을 이은 한 편, 가로는 리벳 한 편. 둘 다 리벳이 맨 앞이다). 첫 화면 없이 시작했거나 그 주소가 안 열리면 리벳 한 편을 받는다.
 * 밑에 깐 사진이 필름의 첫 장이라 영상이 늦게 와도 사진이 움직이기 시작한 것처럼 이어진다. 움직임 줄이기, 데이터 절약, 영상이 안 열릴 때는 넷이 다 보이는 사진이 선다. */
const film=(()=>{
  const CDN='https://cdn.synk.im/site/v1/world-title/',st=$('#roomStage'),box=st.querySelector('.screen-in'),v=$('#roomFilm'),seek=$('#roomSeek'),net=navigator.connection,calm=reduce||net?.saveData===true;
  // 필름의 컷(1.04초, 2.04초, 2.92초)이 곡의 박(0.47초)에 앉게 아주 조금 빠르게 돌린다
  const RATE=1.04;
  // 방이 드러난 뒤 휴대폰이 되돌려 보는 대목: 남산타워가 보이는 다리에 넷이 서고 함께 달리는 두 컷, 곡의 네 박이다. 해설 「몇 번을 돌려 봤는지 몰라요」가 그대로 눈에 보인다
  const AGAIN=[2.93,4.87];
  // [필름 시각, 손과 이불에 닿는 빛]: 장마다 잰 필름의 밝기다. 컷이 바뀌면 방의 빛도 함께 바뀐다(리벳은 7.92초까지, 그 뒤는 이은 한 편의 녹틴)
  const RIVET_END=7.92,LIGHT=[[0,.83],[2.5,.76],[2.92,1],[4.21,.88],[5,.68],[5.6,.36],[6.17,.95],[6.67,.56],[7.12,.65],[7.92,.37],[9.25,.2],[10.6,.3],[11.6,.55]];
  let live=false,spare=false,next=0,replay=false;
  // 영상은 첫 화면과 같은 규칙으로 고른다: 크게 늘려야 하는 화면은 1080 판, 느린 망은 720 판. 이름에 확장자를 붙여 적지 않는 까닭도 첫 화면과 같다(공개판 빌드)
  const rivet=()=>CDN+($('#app').clientHeight*(devicePixelRatio||1)>1600&&!/(?:^|-)(?:2g|3g)$/.test(net?.effectiveType||'')?'88cadf1fe5370d3b/world-title-rivet-1080':'767c84171ff14645/world-title-rivet')+'.mp4';
  const fromTitle=()=>{try{return window.parent!==window&&window.parent.document.querySelector('.synk-opening [data-team="rivet"] video')?.currentSrc||'';}catch{return '';}};
  const four=()=>{const i=new Image();i.onload=()=>{$('#roomStill').src=FILM_FOUR;};i.src=FILM_FOUR;};
  const light=()=>{let n=LIGHT[0][1];for(const [at,lv] of LIGHT)if(v.currentTime>=at)n=lv;st.style.setProperty('--lit',n);seek.style.transform=`scaleX(${Math.min(1,v.currentTime/RIVET_END).toFixed(4)})`;};
  const each=!!v.requestVideoFrameCallback,ask=f=>each?v.requestVideoFrameCallback(f):requestAnimationFrame(f),drop=n=>each?v.cancelVideoFrameCallback(n):cancelAnimationFrame(n);
  const follow=()=>{if(!live)return;if(replay&&!v.seeking&&v.currentTime>=AGAIN[1])v.currentTime=AGAIN[0];light();drop(next);next=ask(follow);};
  const open=src=>{v.src=src;Promise.resolve(v.play()).catch(e=>{if(live&&e?.name==='NotAllowedError')fail();});};
  const release=()=>{live=false;box.classList.remove('rolling');v.pause();v.removeAttribute('src');v.load();};
  function fail(){release();four();}
  // 곡과 필름은 따로 열려 조금씩 어긋난다. 컷이 가장 가까운 박에 앉도록 0.6초 동안 빠르기를 바꿔 맞춘다(어긋남은 늘 반 박 안이다)
  function sync(el){
    if(!live||!el||el.paused||v.paused)return;
    const late=(el.currentTime-ANTHEM_DROP[0]+.04)*RATE-v.currentTime,beat=.47*RATE,off=late-Math.round(late/beat)*beat;if(Math.abs(off)<.03)return;
    v.playbackRate=RATE+off/.6;setTimeout(()=>{if(live)v.playbackRate=RATE;},600);
  }
  function start(el){
    st.classList.remove('gone');light();if(calm)return;
    live=true;spare=false;replay=false;v.loop=true;v.muted=true;v.defaultPlaybackRate=v.playbackRate=RATE;
    v.addEventListener('playing',()=>{if(!live)return;box.classList.add('rolling');follow();setTimeout(()=>sync(el),200);},{once:true});
    open(fromTitle()||rivet());
  }
  // 드라마 장면이 다 덮었거나 이야기를 건너뛰면 영상을 놓아준다
  function stop(){st.classList.add('gone');if(live)release();}
  // 카메라가 물러나기 시작하면 부른다. 그 대목의 끝에 닿을 때마다 앞으로 되돌린다
  const again=()=>{replay=true;};
  v.addEventListener('error',()=>{if(!live||!v.getAttribute('src'))return;if(spare){fail();return;}spare=true;box.classList.remove('rolling');open(rivet());v.addEventListener('playing',()=>{if(live){box.classList.add('rolling');follow();}},{once:true});});
  document.addEventListener('visibilitychange',()=>{if(live&&!document.hidden&&v.paused)Promise.resolve(v.play()).catch(()=>{});});
  if(calm){four();$('#titleImg').src=FILM_FOUR;}
  return {start,stop,again,get live(){return live;}};
})();
const roomOff=()=>{$('#roomStage').classList.remove('on','full');$('#s-cut').classList.remove('film');film.stop();};

/* 0 → 1: 누르면 곡이 터지면서 필름이 화면 가득 이어지고, 그 화면이 내 방 휴대폰 속이었음이 드러난다 */
async function begin(){
  const t=$('#s-title');if(t.classList.contains('go'))return;t.classList.add('go');
  SND.unlock();SND.warmAll();warm(WARM.first);const el=SND.play('bgm_anthem',{at:ANTHEM_DROP[0]-.04,vol:.95,fade:.05});
  const r=++RUN,st=$('#roomStage'),f=stageFit();
  st.classList.remove('drama','dark');st.classList.add('on','full');$('#s-cut').classList.add('film');$('#cutA').classList.remove('on');$('#cutB').classList.remove('on');
  st.style.transform=f.full;ambientOff();film.start(el);
  // 입구에서 필름으로는 전환 없이 바로 자른다 — 번쩍임도 번짐도 없이 곡의 첫 박에 첫 컷이 온다
  for(const id of ['s-title','s-cut'])$('#'+id).style.transition='none';
  show('s-cut');$('#skipBtn').hidden=true;void st.offsetWidth;
  for(const id of ['s-title','s-cut'])$('#'+id).style.transition='';
  if(!reduce)st.animate([{transform:f.full},{transform:f.zoom}],{duration:2650,easing:'cubic-bezier(.3,0,.2,1)',fill:'forwards'});
  await sleep(2650);if(r!==RUN)return;
  try{await prologue(r);}catch(e){if(e!==SKIP)throw e;}
}
$('#s-title').addEventListener('click',begin);
// 키보드 · 스위치 입력으로도 시작한다(안의 「정문부터」 단추는 제 일을 한다)
$('#s-title').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target===e.currentTarget){e.preventDefault();begin();}});
/* 방 판 자리: 그림(941×1672)을 화면에 덮어 깔고, 휴대폰 화면 사각형이 화면을 꼭 채우는 배율 · 이동을 잰다 */
const RS={l:.3337,t:.2919,w:.3358,h:.3732,ar:941/1672,snug:1.004,over:1.06};
function stageFit(){
  const app=$('#app').getBoundingClientRect(),vw=app.width,vh=app.height;let w,h;
  if(vw/vh>RS.ar){w=vw;h=vw/RS.ar;}else{h=vh;w=vh*RS.ar;}
  const st=$('#roomStage'),L=(vw-w)/2,T=(vh-h)/2;Object.assign(st.style,{width:w+'px',height:h+'px',left:L+'px',top:T+'px'});
  const ox=w*(RS.l+RS.w/2),oy=h*(RS.t+RS.h/2);st.style.transformOrigin=`${ox}px ${oy}px`;
  // 휴대폰 화면 사각형이 화면을 덮는 배율(fit). full은 꼭 맞게(세로 화면에서는 첫 화면 필름과 같은 크기), zoom은 조금 더 들어간 자리로 둥근 모서리까지 화면 밖이다
  const rw=w*RS.w,rh=h*RS.h,fit=Math.max(vh/rh,vw/rw),to=`translate(${vw/2-(L+ox)}px,${vh/2-(T+oy)}px)`;
  return {full:`${to} scale(${fit*RS.snug})`,zoom:`${to} scale(${fit*RS.over})`};
}
async function prologue(r){
  const st=$('#roomStage'),f=stageFit();
  st.style.transform=reduce?'none':f.zoom;st.classList.remove('full');$('#s-cut').classList.remove('film');film.again();
  // 카메라가 휴대폰에서 멀어지는 동안 곡도 휴대폰 스피커 소리로 바뀐다
  SND.muffle('bgm_anthem',true,2.2);SND.level('bgm_anthem',.55,2.2);SND.play('amb_room',{vol:.8,fade:2.4,bus:'amb'});
  if(!reduce){
    await st.animate([{transform:f.zoom},{transform:'translate(0,0) scale(1)'}],{duration:2300,easing:'cubic-bezier(.65,0,.2,1)',fill:'forwards'}).finished.catch(()=>{});
  }
  guard(r);$('#skipBtn').hidden=false;
  if(!reduce)st.animate([{transform:'translate(0,0) scale(1)'},{transform:'translate(0,0) scale(1.05)'}],{duration:14000,easing:'ease-out',fill:'forwards'});
  await sleep(500);
  await narrate(r,'몇 번을 돌려 봤는지 몰라요.');
  // 둘째 줄과 함께 휴대폰 화면이 뮤직비디오에서 드라마 한 장면(한강 · 우산)으로 — 배우 갈래의 씨앗
  st.classList.add('drama');setTimeout(()=>{if(st.classList.contains('drama'))film.stop();},1500);
  await narrate(r,'이 뮤직비디오도, 드라마 속 그 장면도.');
  await narrate(r,'언젠가 꼭, 저 도시에 가 보고 싶었어요.');
  // 휴대폰을 끄고 — 다들 잠든 밤, 거울 앞
  film.stop();st.classList.add('dark');SND.felt('tap');SND.stop('bgm_anthem',1.4);SND.play('amb_room',{vol:.55,fade:2,bus:'amb'});
  // 다들 잠든 방 — 벽시계 초침이 아주 작게 시작해 9초에 걸쳐 들어온다
  SND.play('amb_clock',{vol:.4,fade:9,bus:'amb'});
  await sleep(reduce?300:1100);guard(r);
  await veil(true,{ms:700});guard(r);
  roomOff();await cut('mirror',{kb:'still',instant:true});guard(r);
  await sleep(300);await veil(false,{ms:1100});guard(r);
  await mirrorPart(r);
  await journey(r);
}

/* ══ 꿈 고르기 ══ */
// story = 이야기 안에서 고를 때의 한 줄, line = 꿈을 바꿀 때(이야기 밖)의 설명
// line · scenes · 배우 goal과 goalSub는 그룹 합류 설계 3-8(docs/WORLD_그룹합류_설계_20261207.md). 꿈 장면 일곱은 두 꿈이 여섯을 같이 쓰고 마지막 무대 인사만 다르다.
// 아이돌 goal(데뷔 무대)은 꿈이 가 닿을 끝이라 그대로 두고, 시즌 1의 축제 무대는 그 꿈의 첫 무대다.
const DREAM={
  idol:{ko:'아이돌',title:'무대에 서는 꿈',chip:'아이돌의 꿈',goalEn:'목표',goal:'데뷔 무대',goalSub:'객석이 전부 내 불빛으로 차는 날',
    story:'언젠가 그 무대에 서는 날까지, 여기서부터 시작해요.',
    line:'한국 생활과 드라마 촬영은 그대로예요. 바꾼 꿈은 다음 꿈 장면부터 보여요. 5화 최종 심사에 아이돌로 붙으면 팀 방에 다섯 번째 멤버로 들어가 내 멤버 색을 고르고, 「내 길」에 그룹 활동 일정이 붙고, 축제 무대 뒤 객석 응원봉이 내 색으로 켜져요. 붙은 뒤로는 바꿀 수 없어요.',
    scenes:['신인 공개 오디션','2차 오디션','최종 심사','위원장 저녁 자리','일정이 바뀐 날','방송국 인터뷰','축제 첫 무대 인사'],
    desk:['오디션도, 연습실도, 무대 인사도','전부 한국어로 해야 했어요.'],bag:'연습화랑 이어폰은, 맨 위에.'},
  actor:{ko:'배우',title:'주연으로 서는 꿈',chip:'배우의 꿈',goalEn:'목표',goal:'첫 주연 드라마 상영',goalSub:'엔딩 크레딧 맨 위에 내 이름이 오르는 날',
    story:'언젠가 주연으로 서는 날까지, 여기서부터 시작해요.',
    line:'한국 생활과 드라마 촬영은 그대로예요. 바꾼 꿈은 다음 꿈 장면부터 보여요. 5화 최종 심사에 배우로 붙으면 출연진 방에 주연으로 들어가고, 「내 길」에 촬영 일정이 붙고, 1화 상영 무대 인사 뒤 엔딩 크레딧 맨 위에 내 이름이 올라요. 멤버 색은 고르지 않아요. 붙은 뒤로는 바꿀 수 없어요.',
    scenes:['신인 공개 오디션','2차 오디션','최종 심사','위원장 저녁 자리','일정이 바뀐 날','방송국 인터뷰','1화 상영 무대 인사'],
    desk:['오디션도, 대본 리딩도, 무대 인사도','전부 한국어로 해야 했어요.'],bag:'밑줄 친 대본은, 맨 위에.'}
};
function confetti(color){
  if(reduce)return;const c=$('#confetti'),x=c.getContext('2d');const d=devicePixelRatio;c.width=c.offsetWidth*d;c.height=c.offsetHeight*d;
  const P=Array.from({length:120},()=>({x:c.width/2,y:c.height*.42,vx:(Math.random()-.5)*14*d,vy:(-Math.random()*13-4)*d,s:(Math.random()*5+3)*d,r:Math.random()*6,vr:(Math.random()-.5)*.4,c:Math.random()<.5?color:Math.random()<.5?'#fff':'#E9EEF5'}));
  let n=0;(function f(){x.clearRect(0,0,c.width,c.height);for(const p of P){p.vy+=.32*d;p.vx*=.99;p.x+=p.vx;p.y+=p.vy;p.r+=p.vr;x.save();x.translate(p.x,p.y);x.rotate(p.r);x.fillStyle=p.c;x.globalAlpha=Math.max(0,1-n/150);x.fillRect(-p.s/2,-p.s/4,p.s,p.s/2);x.restore();}if(++n<150)requestAnimationFrame(f);else x.clearRect(0,0,c.width,c.height);})();
}
document.querySelectorAll('.dream').forEach(btn=>btn.addEventListener('click',()=>{
  const s=$('#s-dream');if(s.classList.contains('picked'))return;
  const k=btn.dataset.dream,D=DREAM[k];if(state.prologue&&state.prevDream==null)state.prevDream=state.dream;state.dream=k;document.body.dataset.dream=k;
  btn.classList.add('chosen');s.dataset.pick=k;s.classList.add('picked');
  const fl=$('#flash');fl.classList.remove('go');void fl.offsetWidth;fl.classList.add('go');
  confetti(getComputedStyle(document.body).getPropertyValue('--dream'));
  // 꿈을 고르는 순간 휴대폰 속 소리가 방을 채운다
  SND.felt('reward');SND.sfx('pix_sparkle',.6);
  if(!state.prologue){const r=RUN;SND.muffle('bgm_anthem',false,.5);SND.level('bgm_anthem',.9,.4);setTimeout(()=>{if(r===RUN)SND.level('bgm_anthem',.5,2.4);},2600);}
  $('#sheetEn').textContent=L(D.ko);$('#sheetTitle').textContent=L(D.title);
  // 이야기 안에서는 이야기 한 줄만, 꿈 바꾸기에서는 무엇이 바뀌는지와 꿈 장면
  $('#sheetLine').innerHTML=state.prologue?L(D.line).replace(/「[^」]+」\S*|«[^»]+»\S*/g,m=>`<span class="nw">${m}</span>`):L(D.story);
  $('#sheetChips').innerHTML=state.prologue?[...D.scenes.slice(0,3),D.goal].map(t=>`<span>${L(t)}</span>`).join(''):'';
  $('#goPath').textContent=state.prologue?L('이 꿈으로 바꾸기'):L('이 꿈을 안고 출발');
  setTimeout(()=>{$('#sheet').classList.add('on');SND.felt('open');},reduce?0:650);
}));
function unpick(){const s=$('#s-dream');$('#sheet').classList.remove('on');s.classList.remove('picked');document.querySelectorAll('.dream').forEach(b=>b.classList.remove('chosen'));}
$('#rePick').onclick=()=>{unpick();if(!state.prologue){SND.level('bgm_anthem',.55,.8);SND.muffle('bgm_anthem',true,.8);}};
let leaving=false;
$('#goPath').onclick=async()=>{
  if(leaving)return;leaving=true;setTimeout(()=>{leaving=false;},1500);
  if(state.prologue){
    // 5화 최종 심사 합격(door) 뒤에는 모듈이 꿈 바꾸기를 거절한다. 그때는 저장하지 않고 앞 꿈으로 돌린다(문은 내 길에서 이미 막혀 있다)
    const w=꿈바꾸기(held(),state.dream);
    if(!w.ok){state.dream=state.prevDream??state.dream;document.body.dataset.dream=state.dream;state.prevDream=null;$('#s-dream').classList.remove('change');unpick();roadBack();dreamLocked();return;}
    state.held={...held(),dream:state.dream};state.prevDream=null;save({dream:state.dream});warm(WARM.road(state.dream));$('#s-dream').classList.remove('change');roadBack();setTimeout(unpick,600);momMaybe();return;}
  const r=++RUN;try{await journey(r);}catch(e){if(e!==SKIP)throw e;}
};
$('#closeDream').onclick=e=>{e.stopPropagation();if(state.prevDream!=null){state.dream=state.prevDream;document.body.dataset.dream=state.dream;state.prevDream=null;}$('#s-dream').classList.remove('change');unpick();roadBack();momMaybe();};

/* ══ 거울 앞: 꿈이 생기는 순간(결정 11-03) ══
 * 「어떤 꿈이었나요?」라고 묻는 대신, 다들 잠든 밤 거울 앞 서랍장 위에 몰래 꺼내 보던 물건 둘 중 하나를 누른다:
 * 연습화와 이어폰 = 아이돌, 밑줄 친 대본 = 배우. 고른 물건은 가방 맨 위에 다시 나온다. 색종이 대신 그 물건에만 불빛이 남는다.
 * 고르기 칸 자리는 거울 그림(941×1672)에서 잰 비율이고, 컷 그림과 같은 cover · 위치(가로 50% · 세로 70%) 계산으로 화면에 놓는다. */
const MIRROR={"idol":{"x":0.277,"y":0.679,"w":0.38,"h":0.17},"actor":{"x":0.728,"y":0.697,"w":0.44,"h":0.16}};
const MIRROR_LINE={idol:'거울 앞이, 내 첫 연습실이었어요.',actor:'거울 앞이, 내 첫 촬영장이었어요.'};
function mirrorFit(){
  const s=$('#s-cut').getBoundingClientRect(),iw=941,ih=1672,k=Math.max(s.width/iw,s.height/ih),ox=(s.width-iw*k)/2,oy=(s.height-ih*k)*.7;
  for(const b of document.querySelectorAll('.mr-pick')){const m=MIRROR[b.dataset.dream];
    Object.assign(b.style,{left:ox+(m.x-m.w/2)*iw*k+'px',top:oy+(m.y-m.h/2)*ih*k+'px',width:m.w*iw*k+'px',height:m.h*ih*k+'px'});}
  const c=document.querySelector('.mr-pick.chosen');
  if(c){const m=MIRROR[c.dataset.dream],box=$('#mirror');box.style.setProperty('--mx',ox+m.x*iw*k+'px');box.style.setProperty('--my',oy+m.y*ih*k+'px');box.style.setProperty('--mr',Math.max(m.w*iw*k,m.h*ih*k)*.62+'px');}
}
// 시트가 올라오면 고른 물건이 시트에 가리지 않게 그림과 불빛을 함께 올린다(위로 넘치지는 않게)
function mirrorLift(on){
  const sc=$('#s-cut'),c=document.querySelector('.mr-pick.chosen');
  if(!on||!c){sc.classList.remove('mr-up');return;}
  // 올리기 전 좌표(mirrorFit이 넣은 top · height)로 잰다 — 화면에 보이는 자리는 이미 올라가 있어 다시 재면 번갈아 뒤집힌다
  const s=sc.getBoundingClientRect(),y0=parseFloat(c.style.top),y1=y0+parseFloat(c.style.height),top=s.height-$('#mrSheet').offsetHeight+40;
  const up=Math.min(Math.max(0,y1-top),Math.max(0,y0-12));
  sc.style.setProperty('--mrUp',up+'px');sc.classList.add('mr-up');
}
addEventListener('resize',()=>{if($('#mirror').classList.contains('on')){mirrorFit();if($('#s-cut').classList.contains('mr-up'))mirrorLift(true);}});
async function mirrorPart(r,{intro=true}={}){
  const box=$('#mirror'),hint=$('#mrHint'),sheet=$('#mrSheet'),picks=[...document.querySelectorAll('.mr-pick')];
  box.classList.remove('lit','done');picks.forEach(b=>b.classList.remove('chosen'));sheet.classList.remove('on');mirrorLift(false);
  if(intro){await sleep(500);guard(r);await narrate(r,'다들 잠든 밤이면,',{hold:1000});await narrate(r,'몰래 꺼내 보는 게 있었어요.',{hold:1000});}
  mirrorFit();hint.textContent=L(hint.dataset.l);box.classList.add('on');hint.classList.add('on');$('#skipBtn').hidden=true;
  for(;;){
    const k=await new Promise(res=>picks.forEach(b=>b.onclick=e=>{e.stopPropagation();res(b.dataset.dream);}));guard(r);
    // 5화 최종 심사에 붙은 기록으로 이야기를 다시 보면 붙은 문의 물건만 집을 수 있다(내 길의 꿈 바꾸기와 같은 잠금, 같은 안내)
    if(꿈바꾸기닫힘(held())&&k!==held().door){hint.textContent=L(꿈잠김글);continue;}
    picks.forEach(b=>b.onclick=null);
    const D=DREAM[k],b=picks.find(x=>x.dataset.dream===k);state.dream=k;document.body.dataset.dream=k;
    b.classList.add('chosen');mirrorFit();box.classList.add('lit');hint.classList.remove('on');SND.felt('heart');
    $('#mrEn').textContent=L(D.ko);$('#mrTitle').textContent=L(D.title);$('#mrLine').textContent=L(D.story);
    await sleep(reduce?0:700);guard(r);sheet.classList.add('on');box.classList.add('ask');mirrorLift(true);SND.felt('open');$('#mrGo').focus({preventScroll:true});
    const go=await new Promise(res=>{$('#mrGo').onclick=e=>{e.stopPropagation();res(true);};$('#mrBack').onclick=e=>{e.stopPropagation();res(false);};});guard(r);
    sheet.classList.remove('on');box.classList.remove('ask');mirrorLift(false);
    if(go){state.dreamPicked=true;save({stage:'dream',dream:state.dream});warm(WARM.story(state.dream));fillLazy();warmLooks();break;}
    box.classList.remove('lit');b.classList.remove('chosen');hint.classList.add('on');b.focus({preventScroll:true});
  }
  box.classList.add('done');SND.felt('select');
  await narrate(r,MIRROR_LINE[state.dream],{hold:1400});
  box.classList.remove('on','lit','done');
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#mrSheet').classList.contains('on')){e.preventDefault();$('#mrBack').click();}});

/* 13판 서울의 첫 아침(11-04 유호님 「활기찬 곡으로 바뀌는데 너무 빨리 지나가 아쉽다 — 5~10초라도 이 노래와 설렘을 느끼게」):
 * 「안녕, 서울.」 드롭 뒤 테마 곡의 마디에 맞춰 2마디째 서울역 개찰구 → 5마디째 학교 가는 버스 → 8마디째(마디 묶음 끝) 정문으로 끊어 간다.
 * 개찰구에서는 드라마에서 듣던 교통카드 「삑」, 버스 창밖 간판에서는 책상에서 처음 써 본 「가」를 알아본다.
 * 누를 자리(리더기 · 간판의 「가」)는 눌러도 되고, 안 누르면 그 마디에 저절로 — 박자는 곡의 재생 시각으로 맞추고, 곡이 멈춰 있으면 시계로 간다. */
const BAR=.47*4;
// r(RUN)이 바뀌면(건너뛰기) 기다림도 바로 끝낸다 — 그 마디까지 rAF가 돌지 않게
function atBar(el,t0,n,r){const target=ANTHEM_DROP[1]+n*BAR,wall=t0+n*BAR*1000;
  return new Promise(res=>{(function f(){const now=performance.now(),live=el&&!el.paused&&el.readyState>=3&&el.currentTime>ANTHEM_DROP[1]-3;
    if((r!=null&&r!==RUN)||(live?el.currentTime>=target-.03:now>=wall)||now>=wall+1500)return res();requestAnimationFrame(f);})();});}
function chip(title,when){const p=$('#place'),s=sub(title);p.innerHTML=`<b>${title}</b><span>${s?s+' · ':''}${L(when)}</span>`;p.classList.add('on');}
// 누를 자리: 그림(941×1672) 안의 비율 — 컷 그림과 같은 cover 계산으로 화면에 놓는다
const SPOTS={tmoney:{x:.340,y:.524,w:.37,h:.154,kind:'reader',label:'교통카드 찍기'},bus:{x:.4835,y:.4193,w:.15,h:.085,kind:'glyph',label:'간판의 ‘가’ 누르기'}};
function spotOn(name){
  const S=SPOTS[name],sp=$('#spot'),b=$('#s-cut').getBoundingClientRect(),k=Math.max(b.width/941,b.height/1672),dx=(b.width-941*k)/2,dy=(b.height-1672*k)/2;
  Object.assign(sp.style,{left:dx+S.x*941*k+'px',top:dy+S.y*1672*k+'px',width:S.w*941*k+'px',height:S.h*1672*k+'px'});
  sp.className='spot '+S.kind;sp.setAttribute('aria-label',L(S.label));sp.hidden=false;void sp.offsetWidth;sp.classList.add('on');
  return new Promise(res=>{sp.onclick=e=>{e.stopPropagation();sp.onclick=null;res(true);};});
}
function spotOff(){const sp=$('#spot');sp.onclick=null;sp.classList.remove('on','hit');setTimeout(()=>{if(!sp.classList.contains('on'))sp.hidden=true;},260);}
// 마디를 타는 속마음 한 줄 — 기다리지 않는다(앞 줄이 아직 나오는 중이면 끝까지 보여 주고 바꾼다)
function beatLine(text){const n=$('#narr');if(n._finish&&!n._done)n._finish();n.classList.remove('out');n._done=false;narrSub(text);return typeInto(n,text,{cps:18}).then(()=>{n._done=true;});}
async function seoulMorning(r,el,t0){
  const sp=$('#spot'),n=$('#narr');
  // 서울역 개찰구: 교통카드 「삑」 — 누르면 바로, 안 누르면 3마디 첫 박에(고리를 알아보고 누를 틈 1.9초 —
  SND.stop('amb_train',.6);setCut('tmoney',{kb:'still',instant:true,hard:true});chip('서울역','오전 8시 12분');
  let tap=spotOn('tmoney');
  await Promise.race([tap,atBar(el,t0,3,r)]);guard(r);
  sp.classList.add('hit');SND.felt('beep');
  await sleep(380);guard(r);beatLine('드라마에서만 듣던 그 소리.');
  await atBar(el,t0,5,r);guard(r);
  // 학교 가는 버스: 창밖 간판에서 아는 글자 — 책상에서 처음 써 본 「가」.
  // 「어? 저 글자, 나 아는데.」가 다 나온 뒤에 「가」 고리를 켠다(먼저 누르면 그 줄을 읽을 틈이 없었다 —
  spotOff();n.classList.add('out');$('#narrSub').classList.add('out');
  setCut('bus',{kb:'still',instant:true,hard:true});chip('학교 가는 버스','오전 8시 40분');
  await sleep(250);guard(r);await beatLine('어? 저 글자, 나 아는데.');guard(r);
  await sleep(350);guard(r);tap=spotOn('bus');
  await Promise.race([tap,atBar(el,t0,6.5,r)]);guard(r);
  sp.classList.add('hit');SND.felt('reward');
  await sleep(300);guard(r);beatLine('‘가’. 밤마다 쓰던 바로 그 글자.');
  await atBar(el,t0,8,r);guard(r);
  spotOff();n.classList.add('out');$('#narrSub').classList.add('out');$('#place').classList.remove('on');
}
/* 2: 유학 준비 · 한국어 → 합격 → 짐 → 기내 방송 → 한강의 「안녕」 → 정문 */
async function journey(r){
  const D=DREAM[state.dream];roomOff();
  SND.stop('bgm_anthem',1.6);SND.stop('amb_room',1.6);SND.stop('amb_clock',1.6);SND.sfx('pix_whoosh_cinematic',.4);
  await veil(true,{ms:700});guard(r);setTimeout(unpick,300);
  $('#narr').innerHTML='';$('#narrSub').hidden=true;await cut('desk_'+state.dream,{kb:'in',instant:true});guard(r);show('s-cut');
  SND.play('bgm_journey',{at:0,vol:.8,fade:1.2});SND.play('amb_dawn',{vol:.7,fade:2,bus:'amb'});
  await sleep(500);await veil(false,{ms:1100});guard(r);
  await narrate(r,D.desk[0]);
  await narrate(r,D.desk[1]);
  await narrate(r,'한국에서 오디션을 보려면, 먼저 한국에 가야 했어요.');
  await narrate(r,'그래서 유학을 준비했어요.');
  await narrate(r,'엄마한테는, 공부하러 간다고만 했어요.');
  await narrate(r,'한국어는 매일 밤, 한 줄씩.');
  await traceGa(r);
  await narrate(r,'가, 나, 다… 그렇게 밤마다.',{hold:1500});
  await sleep(400);guard(r);
  banner('mail');SND.sfx('pix_notification',.7);
  await sleep(1600);guard(r);
  await narrate(r,'그리고 봄을 앞둔 어느 새벽.',{hold:1700});
  await narrate(r,'합격이었어요.',{hold:2200});
  $('#banner').classList.remove('on');
  // 짐
  SND.stop('amb_dawn',1.5);await cut('bag_'+state.dream,{kb:'out'});guard(r);await sleep(900);guard(r);
  await narrate(r,'짐은 가방 하나.');
  await narrate(r,D.bag,{hold:1200});
  SND.sfx('sfx_zip',.8);await sleep(1500);guard(r);
  // 떠나기 전날 밤 — 엄마가 앞주머니에
  await cut('mom',{kb:'in'});guard(r);SND.play('amb_room',{vol:.45,fade:1.5,bus:'amb'});SND.level('bgm_journey',.6,2);await sleep(1000);guard(r);
  await narrate(r,'떠나기 전날 밤, 엄마가 가방 앞주머니에 뭔가를 넣었어요.');
  await narrate(r,'모른 척했어요.',{hold:1900});
  // 출국장 — 돌아보지 않았다, 그리고 메시지
  SND.stop('amb_room',1.2);await cut('airport',{kb:'out'});guard(r);SND.play('amb_airport',{vol:.75,fade:1.5,bus:'amb'});SND.level('bgm_journey',.75,2);await sleep(1000);guard(r);
  await narrate(r,'공항에서는 뒤돌아보지 않았어요. 돌아보면 못 갈 것 같아서.');
  SND.felt('buzz');await sleep(350);guard(r);banner('mom');await sleep(1700);guard(r);
  await narrate(r,'엄마 목소리였어요. “앞주머니 열어 봐.”',{hold:1800});
  $('#banner').classList.remove('on');
  await narrate(r,'쪽지 한 장.',{hold:900});
  await narrate(r,'엄마가 번역기를 보며 한 글자씩 따라 그린 한글이었어요.',{hold:1500});
  SND.felt('page');$('#note').classList.add('on');$('#tapHint').classList.add('on');narrSub('도착하면 전화해. 밥 잘 먹어. 사랑해.');$('#narr').innerHTML='';
  // 엄마의 쪽지는 가장 감정적인 장면이라 읽을 만큼 둔다(누르면 넘어감 —
  await waitTap(9000);guard(r);$('#tapHint').classList.remove('on');$('#note').classList.remove('on');$('#narrSub').hidden=true;await sleep(400);guard(r);
  SND.stop('amb_airport',1.2);
  // 하늘
  SND.sfx('pix_whoosh_cinematic',.45);await veil(true,{ms:600});guard(r);
  await cut('plane',{kb:'up',instant:true});guard(r);SND.play('amb_cabin',{vol:.85,fade:1.2,bus:'amb'});SND.level('bgm_journey',.6,1.5);
  await veil(false,{ms:900});guard(r);await sleep(700);guard(r);
  SND.felt('chime');await sleep(1300);guard(r);
  $('#pa').classList.add('on');const p=$('#paText');p._done=false;
  $('#paSub').textContent=sub('손님 여러분, 우리 비행기는 잠시 후 인천국제공항에 도착하겠습니다.');$('#paSub').hidden=!$('#paSub').textContent;
  await typeInto(p,'손님 여러분, 우리 비행기는 잠시 후 인천국제공항에 도착하겠습니다.',{cps:17,marks:['도착']});p._done=true;guard(r);
  await sleep(900);guard(r);
  await narrate(r,'엄마 쪽지에 있던 그 말, ‘도착’.',{hold:1800,marks:['도착']});
  await narrate(r,'자막 없이 처음 알아들은 한국어였어요.',{hold:2600});
  $('#pa').classList.remove('on');
  // 입국심사 — 처음으로 한국어로 말이 통한다
  await veil(true,{ms:600});guard(r);SND.stop('amb_cabin',.6);
  await cut('immigration',{kb:'in',instant:true});guard(r);SND.play('amb_hall',{vol:.7,fade:1,bus:'amb'});SND.level('bgm_journey',.4,1.5);
  await veil(false,{ms:900});guard(r);await sleep(500);guard(r);
  await immigration(r);
  $('#vn').className='vn';SND.level('bgm_journey',.85,2);
  await narrate(r,'처음으로, 한국어로 말이 통했어요.',{hold:2200});
  SND.stop('amb_hall',1.6);
  // 서울 — 휴대폰 속 그 강가가 창밖에. 상승음 정점(2.2초)이 하얀 번쩍임에 오게
  SND.sfx('pix_riser',.4);await sleep(1500);guard(r);
  await veil(true,{white:true,ms:700});guard(r);
  await cut('train',{kb:'left',instant:true});guard(r);SND.play('amb_train',{vol:.75,fade:.8,bus:'amb'});
  await veil(false,{white:true,ms:1300});guard(r);
  await narrate(r,'화면 속 그 강가가,',{hold:900});
  await narrate(r,'창밖에 있었어요.',{hold:600});
  // 드롭 2.1초 전부터 테마를 다시 틀어 「안녕, 서울.」을 드롭에 앉힌다(t0 = 드롭의 시계 시각 — 곡이 멈춰 있으면 마디를 이걸로 센다)
  SND.stop('bgm_journey',2.2);const pre=2.1,el=SND.play('bgm_anthem',{at:ANTHEM_DROP[1]-pre,vol:.9,fade:.8}),t0=performance.now()+pre*1000;SND.muffle('bgm_anthem',false,.05);
  // 「안녕,」은 0.2초, 「서울.」은 0.28초에 앉는다 — 0.3초 먼저 띄워 둘째 낱말 · 빛 · 베이스 한 방이 드롭에 함께 오게
  await sleep(pre*1000-360);guard(r);const bt=$('#bigTitle');bt.classList.remove('lit');bt.classList.add('on');
  if(reduce)bt.classList.add('lit');else setTimeout(()=>{if(bt.classList.contains('on'))bt.classList.add('lit');},300);
  await sleep(300);guard(r);SND.sfx('pix_impact_bass_1',.5);SND.sfx('sfx_crowd',.25);
  // 13판: 드롭 뒤 두 마디는 「안녕, 서울.」, 이어서 서울의 첫 아침(개찰구 · 버스)을 곡의 마디에 맞춰
  await atBar(el,t0,2,r);guard(r);bt.classList.remove('on','lit');
  await seoulMorning(r,el,t0);
  // 정문 — 곡은 그대로 이어지다 「그런데…」에서 뚝 끊긴다(설렘에서 현실로 한 박)
  await cut('gate',{kb:'in',instant:true,hard:true});guard(r);SND.sfx('sfx_walk',.6);chip('새솔대학교 정문','기숙사 들어가는 날 · 오전 9시');
  await sleep(1500);guard(r);
  await narrate(r,'오늘부터, 여기가 내 학교.',{hold:1600});
  $('#place').classList.remove('on');
  SND.stop('bgm_anthem',.3);SND.play('amb_campus',{vol:.6,fade:.8,bus:'amb'});
  await narrate(r,'그런데… 기숙사가 어느 쪽이지?',{hold:1300});
  SND.play('bgm_campus',{at:0,vol:.5,fade:2.5});SND.play('amb_campus',{vol:.8,fade:1.5,bus:'amb'});
  await gate(r);
}
/* 엄마의 쪽지: 한글을 막 배운 사람의 글씨처럼 글자마다 조금씩 기울고 크기 · 높이가 들쭉날쭉(새 글꼴 없이) */
(()=>{const p=$('#noteText');if(!p)return;let seed=7;const rnd=()=>{seed=(seed*9301+49297)%233280;return seed/233280;};
  p.innerHTML=p.textContent.split('\n').map(line=>Array.from(line).map(ch=>ch===' '?' ':`<i style="transform:translateY(${(rnd()*4-2).toFixed(1)}px) rotate(${(rnd()*8-4).toFixed(1)}deg);font-size:${(19+rnd()*3).toFixed(1)}px;margin-right:${(rnd()*2).toFixed(1)}px">${ch}</i>`).join('')).join('<br>');})();
/* 알림 카드 두 가지 */
function banner(kind){
  const B={mail:{icon:'<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>',cls:'',app:L('메일'),title:'새솔대학교 입학처',body:'[합격] 2027학년도 봄학기 국제학부 입학을 축하합니다.'},
    mom:{icon:'<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 4C7 4 3 7.2 3 11.2c0 2.3 1.3 4.3 3.4 5.6L5.6 20l3.9-2.1c.8.2 1.6.3 2.5.3 5 0 9-3.2 9-7S17 4 12 4z"/></svg>',cls:'msg',app:L('메시지'),title:L('엄마'),body:L('음성 메시지 · 0:06')}}[kind];
  const i=$('#bnIcon');i.className=B.cls;i.innerHTML=B.icon;$('#bnApp').textContent=B.app;$('#bnTitle').textContent=B.title;$('#bnBody').textContent=B.body;$('#bnSub').textContent=kind==='mail'&&sub(B.body)?sub(B.title)+' · '+sub(B.body):'';$('#bnSub').hidden=!$('#bnSub').textContent;
  $('#banner').classList.add('on');
}
/* 책상: 「가」 따라 쓰기 — ㄱ · ㅏ를 각각 얼마나 덮었는지와 글자 밖으로 얼마나 나갔는지로 본다.
 * 8판까지는 획 길이가 칸의 1.1배만 넘으면 끝나, ㄱ 한 획을 길게 그어도 다음 장면으로 넘어갔다(11-03 유호님 「다 쓰지도 않았는데 넘어가져」).
 * 이제 둘 다 덮고 펜(손가락 · 펜슬)을 뗀 뒤 0.7초 동안 새 획이 없을 때 끝난다. 안내 글자를 같은 캔버스 글꼴로 그려 표본과 자리가 꼭 맞는다.
 * 13판(11-04 유호님 「처음 본 사람은 그림 그리듯 할 텐데 — 쓰는 순서 · 방향을 깔끔하게」 · 「손이라는 말은 빼 줘 — 펜슬 쓰는 사람도 있다」):
 * 글자 표본에서 획마다 가운데 선을 찾아, 칸이 열리면 붉은 펜이 1 · 2 · 3 순서로 한 번 써 보이고, 그다음엔 지금 쓸 획만 점선 길 · 번호 · 움직이는 펜촉으로 짚는다.
 * 순서를 어겨도 막지 않는다 — 쓴 획은 쓴 것으로 치고 안내는 아직 안 쓴 가장 앞 획으로 옮긴다(엄격한 관문은 스트레스). 거꾸로 그은 획은 한 번 알려만 준다.
 * 펜으로 쓰는 동안(마지막 펜 닿음에서 2.5초 안)은 손바닥 · 손가락 닿음을 잉크로 치지 않는다 — 펜슬을 쥔 손이 칸에 닿아도 헛선이 안 생기고, 펜을 내려놓으면 손가락으로도 쓴다. */
const SO_TIP=['ㄱ — 오른쪽으로 긋고, 꺾어 내려요','ㅣ — 위에서 아래로','짧은 선 — 왼쪽에서 오른쪽으로'];
const SO_REV=['ㄱ은 왼쪽 위에서 시작해요','ㅣ는 위에서 아래로 써요','짧은 선은 왼쪽에서 오른쪽으로 써요'];
function traceGa(r){return new Promise(async res=>{
  const box=$('#trace'),pad=$('#tracePad'),cv=$('#traceInk'),x=cv.getContext('2d'),gc=$('#traceGuide'),hint=$('#traceHint'),so=$('#traceOrder'),HINT=L('번호 순서대로 ‘가’를 써 보세요');
  box.classList.remove('done');hint.textContent=HINT;
  const d=devicePixelRatio||1;let last=null,lastT=0,done=false,W=0,lw=10,timer=0,glyph=[],split=0,stubX=0,strokes=[],cur=null,pid=null,ptype='',penT=-1e9;
  let SP=[],soLen=[],soCur=0,soFoc=-1,soDone=[false,false,false],soRaf=0,demoRun=0,demoing=true,demoStarted=false,revT=0;const revShown=[false,false,false];
  const FONT=w=>`500 ${Math.round(w*.64)}px ${getComputedStyle(document.body).fontFamily}`;
  try{await document.fonts.load(FONT(300),'가');}catch{}
  function redraw(){x.setTransform(d,0,0,d,0,0);x.lineCap='round';x.lineJoin='round';x.lineWidth=lw;x.strokeStyle='#1d2333';x.clearRect(0,0,W,W);
    for(const s of strokes){x.beginPath();s.forEach(([u,v],i)=>i?x.lineTo(u*W,v*W):x.moveTo(u*W,v*W));if(s.length===1)x.lineTo(s[0][0]*W+.1,s[0][1]*W);x.stroke();}}
  function fit(){
    W=pad.offsetWidth;lw=Math.max(9,W*.05);   // 배치 크기로 잰다 — 칸이 커지며 나타나는 동안(scale .96)의 화면 크기로 재면 글자 표본과 그림이 어긋난다
    for(const c of [cv,gc]){c.width=Math.round(W*d);c.height=Math.round(W*d);}
    const g=gc.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,W,W);g.font=FONT(W);g.textAlign='center';g.textBaseline='alphabetic';g.fillStyle='#1d2333';
    const m=g.measureText('가');g.fillText('가',W/2,W/2+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
    // 표본: 글자 안의 점(3px 간격, 화면 px 좌표)
    const a=g.getImageData(0,0,gc.width,gc.height).data,st=Math.max(1,Math.round(3*d));glyph=[];
    for(let yy=0;yy<gc.height;yy+=st)for(let xx=0;xx<gc.width;xx+=st)if(a[(yy*gc.width+xx)*4+3]>140)glyph.push([xx/d,yy/d]);
    // ㄱ · ㅏ 가르기: 글자 가운데쯤에서 가장 넓은 빈 세로 띠
    const xs=glyph.map(p=>p[0]),x0=Math.min(...xs),x1=Math.max(...xs),n=Math.ceil(x1-x0)+1,cols=new Array(n).fill(0);for(const v of xs)cols[Math.round(v-x0)]++;
    let best=-1,bl=0;for(let i=Math.round(n*.35);i<Math.round(n*.85);i++){if(!cols[i]){let j=i;while(j<n&&!cols[j])j++;if(j-i>bl){bl=j-i;best=i+(j-i)/2;}i=j;}}
    split=x0+(best>0?best:n*.6);
    // ㅏ의 짧은 가로선: 오른쪽에서 가장 촘촘한 세로줄(ㅣ)보다 오른쪽 — 「기」(ㄱ+ㅣ)가 「가」로 통과하지 않게 따로 본다
    {const rc={};for(const [gx] of glyph)if(gx>=split){const k=Math.round(gx);rc[k]=(rc[k]||0)+1;}const vx=+Object.entries(rc).sort((a,b)=>b[1]-a[1])[0][0];stubX=vx+lw*.9;}
    SP=lines();soBuild();redraw();if(demoing&&demoStarted)soDemo();
  }
  // 획의 가운데 선(칸 px): 표본 점을 줄 · 칸으로 묶어 굵은 띠의 가운데를 잇는다 — 글꼴이 바뀌어도 글자 위에 꼭 맞는다
  function lines(){
    const L=glyph.filter(p=>p[0]<split),Rt=glyph.filter(p=>p[0]>=split);
    const bin=(a,key)=>{const m=new Map();for(const p of a){const k=Math.round(p[key]/3);let o=m.get(k);if(!o)m.set(k,o=[]);o.push(p[1-key]);}return m;};
    // ㄱ 가로: 위쪽 35% 안에서 점이 가장 많은 줄들(가장 많은 줄의 60% 이상)
    const lr=bin(L,1),lk=[...lr.keys()],k0=Math.min(...lk),k1=Math.max(...lk);
    const top=[...lr].filter(([k])=>k<=k0+(k1-k0)*.35),mx=Math.max(...top.map(([,v])=>v.length)),bar=top.filter(([,v])=>v.length>=mx*.6);
    const ty=bar.reduce((s,[k])=>s+k*3,0)/bar.length,barB=Math.max(...bar.map(([k])=>k)),bx0=Math.min(...bar.flatMap(([,v])=>v));
    // ㄱ 내림: 가로 아래 줄마다 띠의 가운데(두 줄씩 묶고 앞뒤를 고르게)
    const raw=[];for(let k=barB+1;k<=k1;k++){const v=[...(lr.get(k)||[]),...(lr.get(k+1)||[])];if(v.length)raw.push([(Math.min(...v)+Math.max(...v))/2,k*3+1.5]);}
    const desc=raw.map((p,i)=>{const q=raw.slice(Math.max(0,i-2),i+3);return [q.reduce((s,a)=>s+a[0],0)/q.length,p[1]];}).filter((_,i,a)=>i%2===0||i===a.length-1);
    const cx=desc.length?desc[0][0]:bx0+lw;
    const s1=[[bx0+lw*.45,ty],[cx,ty],...desc.slice(1)];const e1=s1[s1.length-1];e1[1]-=lw*.35;
    // ㅣ: 오른쪽에서 점이 가장 많은 칸들의 가운데
    const rc=bin(Rt,0),mc=Math.max(...[...rc.values()].map(v=>v.length)),vcol=[...rc].filter(([,v])=>v.length>=mc*.6);
    const vx=vcol.reduce((s,[k])=>s+k*3,0)/vcol.length,vy=vcol.flatMap(([,v])=>v),vy0=Math.min(...vy),vy1=Math.max(...vy);
    // 짧은 가로선: ㅣ 오른쪽에서 점이 가장 많은 줄들
    const sr=bin(Rt.filter(p=>p[0]>vx+lw*.75),1),ms=Math.max(...[...sr.values()].map(v=>v.length)),srow=[...sr].filter(([,v])=>v.length>=ms*.6);
    const sy=srow.reduce((s,[k])=>s+k*3,0)/srow.length,sx1=Math.max(...srow.flatMap(([,v])=>v));
    return [s1,[[vx,vy0+lw*.45],[vx,vy1-lw*.45]],[[vx+lw*.3,sy],[sx1-lw*.4,sy]]];
  }
  const NS='http://www.w3.org/2000/svg',dstr=pts=>pts.map(([a,b],i)=>(i?'L':'M')+a.toFixed(1)+' '+b.toFixed(1)).join('');
  function arrowD(pts){const [ex,ey]=pts[pts.length-1];let j=pts.length-2;while(j>0&&Math.hypot(ex-pts[j][0],ey-pts[j][1])<8)j--;const [px,py]=pts[Math.max(0,j)],t=Math.atan2(ey-py,ex-px),a=7;
    const tx=ex+Math.cos(t)*3,ty=ey+Math.sin(t)*3;return `M${(tx-a*Math.cos(t-.55)).toFixed(1)} ${(ty-a*Math.sin(t-.55)).toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}L${(tx-a*Math.cos(t+.55)).toFixed(1)} ${(ty-a*Math.sin(t+.55)).toFixed(1)}`;}
  // 번호: 획이 시작하는 곳 바로 바깥(ㄱ은 왼쪽, ㅣ는 위, 짧은 선은 오른쪽 위) — 획을 가리지 않게(짧은 선은 ㅣ에서 더 떼어 —
  const badgeAt=(i,[sx,sy])=>{const o=[[-15,0],[0,-16],[24,-22]][i],cl=v=>Math.min(W-11,Math.max(11,v));return [cl(sx+o[0]),cl(sy+o[1])];};
  function soBuild(){
    so.setAttribute('viewBox',`0 0 ${W} ${W}`);so.innerHTML='';
    SP.forEach(pts=>{const g=document.createElementNS(NS,'g');g.setAttribute('class','so-s');
      g.innerHTML=`<path class="so-route" d="${dstr(pts)}"/><path class="so-run" d="${dstr(pts)}" style="stroke-width:${(lw*.42).toFixed(1)}px"/><path class="so-arrow" d="${arrowD(pts)}"/>`;so.appendChild(g);});
    const nib=document.createElementNS(NS,'circle');nib.setAttribute('class','so-nib');nib.setAttribute('r','5.5');so.appendChild(nib);
    SP.forEach((pts,i)=>{const [bx,by]=badgeAt(i,pts[0]),o=document.createElementNS(NS,'g');o.setAttribute('transform',`translate(${bx.toFixed(1)} ${by.toFixed(1)})`);
      o.innerHTML=`<g class="so-badge"><circle r="9.5"/><text y=".6">${i+1}</text></g>`;so.appendChild(o);});
    soLen=[...so.querySelectorAll('.so-run')].map(p=>p.getTotalLength());
    if(!demoing)soShow(true);
  }
  // 지금 쓸 획: 점선 길 + 끝 화살 + 처음부터 끝까지 가는 펜촉(1.1초 쓰고 0.65초 쉼). 동작 줄이기면 펜촉 없이 길 · 화살만
  function soLoop(i){
    cancelAnimationFrame(soRaf);soFoc=i;const nib=so.querySelector('.so-nib');if(!nib)return;
    so.querySelectorAll('.so-run').forEach(p=>{p.style.opacity=0;});nib.style.opacity=0;
    if(reduce||done||demoing||i<0)return;
    const run=so.querySelectorAll('.so-run')[i],L=soLen[i],T=1100,P=650,t0=performance.now();run.style.strokeDasharray=`${L} ${L}`;
    (function f(t){if(done||demoing||soFoc!==i)return;const k=(t-t0)%(T+P),u=Math.min(1,k/T),e=u<.5?2*u*u:1-Math.pow(-2*u+2,2)/2,pt=run.getPointAtLength(e*L),fade=k>T?1-(k-T)/P:1;
      nib.setAttribute('cx',pt.x.toFixed(1));nib.setAttribute('cy',pt.y.toFixed(1));nib.style.opacity=fade;run.style.strokeDashoffset=(L*(1-e)).toFixed(1);run.style.opacity=(.75*fade).toFixed(3);
      soRaf=requestAnimationFrame(f);})(t0);
  }
  function soShow(quiet,focus){
    soCur=soDone.indexOf(false);const f=focus??soCur;
    so.querySelectorAll('.so-s').forEach((g,i)=>g.classList.toggle('cur',i===f));
    so.querySelectorAll('.so-badge').forEach((b,i)=>{b.classList.add('show');b.classList.toggle('cur',i===soCur);b.classList.toggle('done',soDone[i]);});
    if(!quiet&&soCur>=0)tip(soCur);
    soLoop(f);
  }
  const tip=(i,t)=>{hint.innerHTML=`<b class="so-n">${i+1}</b>${L(t||SO_TIP[i])}`;};
  // 처음 한 번(과 「획순 보기」): 붉은 펜이 1 · 2 · 3을 차례로 써 보인다. 쓰기 시작하면 바로 멈춘다
  async function soDemo(){
    const my=++demoRun;demoing=true;demoStarted=true;cancelAnimationFrame(soRaf);clearTimeout(revT);
    const runs=[...so.querySelectorAll('.so-run')],badges=[...so.querySelectorAll('.so-badge')],nib=so.querySelector('.so-nib');nib.style.opacity=0;
    so.querySelectorAll('.so-s').forEach(g=>g.classList.remove('cur'));badges.forEach(b=>b.classList.remove('show','cur','done'));
    runs.forEach((p,i)=>{p.getAnimations().forEach(a=>a.cancel());p.style.strokeDasharray=`${soLen[i]} ${soLen[i]}`;p.style.strokeDashoffset=soLen[i];p.style.opacity=.9;});
    hint.textContent=L('이 순서로 써요');
    await sleep(reduce?0:260);
    for(let i=0;i<3;i++){
      if(my!==demoRun)return;
      badges[i].classList.add('show','cur');
      if(reduce){runs[i].style.strokeDashoffset=0;continue;}
      const an=runs[i].animate([{strokeDashoffset:soLen[i]},{strokeDashoffset:0}],{duration:520,easing:'cubic-bezier(.45,0,.25,1)',fill:'forwards'});
      for(let k=0;k<5;k++)setTimeout(()=>{if(my===demoRun)SND.felt('pencil');},k*95);
      try{await an.finished;}catch{return;}
      if(my!==demoRun)return;badges[i].classList.remove('cur');await sleep(150);
    }
    await sleep(reduce?900:420);if(my!==demoRun)return;
    if(!reduce){const fades=runs.map(p=>p.animate([{opacity:.9},{opacity:0}],{duration:320,fill:'forwards'}));try{await Promise.all(fades.map(a=>a.finished));}catch{return;}}
    if(my!==demoRun)return;soStop(true);
  }
  function soStop(fromDemo){if(!demoing&&!fromDemo)return;demoRun++;demoing=false;so.querySelectorAll('.so-run').forEach(p=>{p.getAnimations().forEach(a=>a.cancel());p.style.opacity=0;});soShow(false);}
  fit();box.classList.add('on');setTimeout(()=>{if(!done&&!strokes.length)soDemo();},420);
  // 덮음: 글자 점마다 잉크가 lw*1.25 안에 있나(ㄱ을 곧게 꺾어 쓰거나 조금 작게 써도 덮이게) · 벗어남: 잉크 점이 글자에서 lw*1.6 밖인가
  function score(){
    const pts=[];for(const s of strokes)for(const [u,v] of s)pts.push([u*W,v*W]);
    if(!pts.length)return {all:0,L:0,R:0,S:0,V:0,in:1,inkL:0,inkR:0};
    const R2=(lw*1.25)**2,O2=(lw*1.6)**2;let cl=0,cr=0,cs=0,cvv=0,nl=0,nr=0,ns=0,nv=0,inn=0;
    for(const [gx,gy] of glyph){const left=gx<split,stub=gx>stubX,vert=!left&&!stub;if(left)nl++;else nr++;if(stub)ns++;if(vert)nv++;
      for(const [u,v] of pts){const dx=u-gx,dy=v-gy;if(dx*dx+dy*dy<=R2){if(left)cl++;else cr++;if(stub)cs++;if(vert)cvv++;break;}}}
    for(const [u,v] of pts)for(const [gx,gy] of glyph){const dx=u-gx,dy=v-gy;if(dx*dx+dy*dy<=O2){inn++;break;}}
    const inkR=pts.filter(q=>q[0]>=split).length/pts.length;
    return {all:(cl+cr)/(glyph.length||1),L:cl/(nl||1),R:cr/(nr||1),S:cs/(ns||1),V:cvv/(nv||1),in:inn/pts.length,inkL:1-inkR,inkR};
  }
  // 방금 그은 획이 어느 획을 따라갔고, 거꾸로였는지(시작점이 그 획의 끝 쪽)
  function which(s){
    const near=(p,pts)=>{let b=1e9;for(let i=1;i<pts.length;i++){const [ax,ay]=pts[i-1],[bx,by]=pts[i],dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((p[0]-ax)*dx+(p[1]-ay)*dy)/(dx*dx+dy*dy||1)));b=Math.min(b,Math.hypot(p[0]-ax-t*dx,p[1]-ay-t*dy));}return b;};
    const pts=s.map(([u,v])=>[u*W,v*W]);if(pts.length<4)return {k:-1};
    const fr=SP.map(P=>pts.filter(p=>near(p,P)<lw*1.6).length/pts.length),k=fr.indexOf(Math.max(...fr));if(fr[k]<.6)return {k:-1};
    const P=SP[k],a=pts[0],z=pts[pts.length-1],D=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
    return {k,rev:D(a,P[P.length-1])+D(z,P[0])<D(a,P[0])+D(z,P[P.length-1])};
  }
  const pos=e=>{const b=cv.getBoundingClientRect(),k=W/(b.width||W);return {x:(e.clientX-b.left)*k,y:(e.clientY-b.top)*k};};
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(revT);demoRun++;demoing=false;cancelAnimationFrame(soRaf);cleanup();if(ok){box.classList.add('done');hint.textContent=L('잘 썼어요!');SND.felt('ok');}setTimeout(()=>{box.classList.remove('on');setTimeout(()=>{strokes=[];x.clearRect(0,0,W,W);box.classList.remove('done');hint.textContent=HINT;so.innerHTML='';},500);res();},ok?1300:200);};
  // 한 번에 한 획만 — 펜이 닿은 뒤로는 손바닥 · 손가락은 잉크가 아니고, 손가락으로 긋던 중 펜이 닿으면 그 손가락 획을 지우고 펜으로 잇는다
  const down=e=>{
    if(e.pointerType==='pen')penT=performance.now();else if(e.pointerType==='touch'&&performance.now()-penT<2500)return;
    if(last){if(e.pointerType==='pen'&&ptype!=='pen'){strokes.pop();redraw();last=null;pid=null;}else return;}
    e.preventDefault();clearTimeout(timer);clearTimeout(revT);if(demoing)soStop();else if(soFoc!==soCur)soShow(true);
    pid=e.pointerId;ptype=e.pointerType;last=pos(e);cur=[[last.x/W,last.y/W]];strokes.push(cur);try{cv.setPointerCapture(e.pointerId);}catch{}
    x.beginPath();x.moveTo(last.x,last.y);x.lineTo(last.x+.1,last.y);x.stroke();};
  const move=e=>{if(!last||e.pointerId!==pid)return;if(ptype==='pen')penT=performance.now();if(e.pointerType==='mouse'&&!e.buttons){up();return;}const p=pos(e),dist=Math.hypot(p.x-last.x,p.y-last.y);if(dist<1.5)return;
    x.beginPath();x.moveTo(last.x,last.y);x.lineTo(p.x,p.y);x.stroke();
    for(let k=1,n=Math.ceil(dist/3);k<=n;k++)cur.push([(last.x+(p.x-last.x)*k/n)/W,(last.y+(p.y-last.y)*k/n)/W]);   // 3px마다 잉크 점
    last=p;const now=performance.now();if(now-lastT>45){SND.felt('pencil');lastT=now;}};
  // 안내: 다 쓰면 끝, 글자 밖이면 「흐린 글자 위로」, 거꾸로 그은 획은 한 번만 알려 주고, 그 밖에는 아직 안 쓴 가장 앞 획을 짚는다
  const up=e=>{if(!last||(e&&e.pointerId!=null&&e.pointerId!==pid))return;if(ptype==='pen')penT=performance.now();last=null;pid=null;const s=score(),w=which(strokes[strokes.length-1]||[]);traceGa.last=s;
    soDone=[soDone[0]||s.L>=.5,soDone[1]||s.V>=.55,soDone[2]||s.S>=.45];soShow(true);
    // 안쪽(글자 근처 잉크) .6: 바르게 쓴 글씨는 .86 위, 칸 전체 지그재그는 .5 안팎
    if(s.L>=.5&&s.R>=.55&&s.S>=.45&&s.all>=.58&&s.in>=.6){hint.textContent=L('좋아요, 다 썼어요!');timer=setTimeout(()=>finish(true),700);}
    else if(s.in<.6)hint.textContent=L('흐린 글자 위를 따라 써 보세요');
    else if(w.k>=0&&w.rev&&!revShown[w.k]){revShown[w.k]=true;soShow(true,w.k);tip(w.k,SO_REV[w.k]);clearTimeout(revT);const n0=strokes.length;revT=setTimeout(()=>{if(!done&&!last&&strokes.length===n0)soShow(false);},1800);}
    else if(soCur>=0)tip(soCur);
    else hint.textContent=L('흐린 글자를 따라 조금만 더 써 보세요');};
  const clear=e=>{e.stopPropagation();clearTimeout(timer);clearTimeout(revT);if(demoing)soStop(true);strokes=[];last=null;pid=null;x.clearRect(0,0,W,W);soDone=[false,false,false];revShown.fill(false);soShow();SND.felt('page');};
  const again=e=>{e.stopPropagation();soDemo();};
  const skip=e=>{e.stopPropagation();finish(false);};
  const cancel=e=>{if(e.pointerId===pid){last=null;pid=null;}};
  const cleanup=()=>{cv.removeEventListener('pointerdown',down);cv.removeEventListener('pointermove',move);removeEventListener('pointerup',up);cv.removeEventListener('pointercancel',cancel);removeEventListener('resize',fit);$('#traceSkip').removeEventListener('click',skip);$('#traceClear').removeEventListener('click',clear);$('#traceOrderBtn').removeEventListener('click',again);};
  cv.addEventListener('pointerdown',down);cv.addEventListener('pointermove',move);addEventListener('pointerup',up);cv.addEventListener('pointercancel',cancel);addEventListener('resize',fit);$('#traceSkip').addEventListener('click',skip);$('#traceClear').addEventListener('click',clear);$('#traceOrderBtn').addEventListener('click',again);
  traceGa.cancel=()=>finish(false);
  // 시험용: 획의 가운데 선(화면 px) — 시험 스크립트가 실제로 쓰듯 세 획을 긋는다 · 안내 상태
  traceGa.paths=()=>{const b=cv.getBoundingClientRect(),k=b.width/W;return SP.map(P=>P.map(([u,v])=>[b.left+u*k,b.top+v*k]));};
  traceGa.order=()=>({cur:soCur,focus:soFoc,done:soDone.slice(),demo:demoing,hint:hint.textContent});
});}
/* 입국심사: 여권 → 「한국에 왜 왔어요?」(틀리면 한 번 더) → 「어느 학교예요?」 → 도장 */
async function immigration(r){
  await say(r,'officer','안녕하세요. 여권 주시겠어요?');
  await pick(panel(`<button type="button" class="opt" data-n>${L('여권 건네기')}</button>`),'[data-n]',()=>{});guard(r);
  SND.felt('page');await sleep(500);guard(r);
  await say(r,'officer','한국에 무슨 일로 오셨어요?');
  let tries=0;
  for(;;){
    const opts=[['공부하러 왔어요.','study'],['여행하러 왔어요.','trip'],['일하러 왔어요.','work']];
    const v=await pick(panel(opts.map(([a,k])=>`<button type="button" class="opt" data-k="${k}">${a}${optSub(a)}</button>`).join('')),'[data-k]',b=>b.dataset.k);guard(r);
    await me(r,opts.find(o=>o[1]===v)[0]);
    if(v==='study')break;
    tries++;
    if(tries<2){await say(r,'officer','음… 학생 비자인데요?');continue;}
    await say(r,'officer','학생 비자네요. 공부하러 오신 거죠?');await me(r,'…네, 공부하러 왔어요.');break;
  }
  await say(r,'officer','학교는 어디예요?');
  await pick(panel(`<button type="button" class="opt" data-n>새솔대학교예요.${optSub('새솔대학교예요.')}</button>`),'[data-n]',()=>{});guard(r);
  await me(r,'새솔대학교예요.');
  await say(r,'officer','네, 됐습니다. 가셔도 돼요.');
  $('#vn').classList.remove('on');const st=$('#stamp');st.classList.remove('hit');st.classList.add('on');await sleep(450);guard(r);
  void st.offsetWidth;st.classList.add('hit');SND.felt('stamp');SND.sfx('sfx_stamp',.6);setTimeout(()=>SND.felt('ok'),260);
  await sleep(1700);guard(r);st.classList.remove('on','hit');await sleep(300);guard(r);
}
/* 두 번째 실행부터: 입구에서 이야기를 건너뛰고 정문으로 */
$('#titleSkip').onclick=async e=>{
  e.stopPropagation();const t=$('#s-title');if(t.classList.contains('go'))return;t.classList.add('go');
  SND.unlock();SND.warmAll();warm(WARM.story(state.dream));fillLazy();warmLooks();
  state.dreamPicked=true;document.body.dataset.dream=state.dream;
  const r=++RUN;SND.play('bgm_campus',{at:0,vol:.5,fade:1});SND.play('amb_campus',{vol:.8,fade:1,bus:'amb'});
  try{await gate(r);}catch(err){if(err!==SKIP)throw err;}
};
// 처음 보는 학생이 이야기 중에 건너뛰기를 누르면 한 번 묻는다(11-24 유호님 「skip 눌렀을때 … 확인문구를 한번 띄워줬으면」).
// 학생증을 받은 적 있는 학생과, 한 번 답한 뒤에는 묻지 않는다. 묻는 동안 이야기는 그대로 흐른다.
let skipAsked=false;
function askSkip(){return new Promise(res=>{const w=$('#skipAsk'),stay=$('#skipStay'),go=$('#skipGo');w.hidden=false;void w.offsetWidth;w.classList.add('on');
  const done=v=>{w.classList.remove('on');stay.onclick=go.onclick=w.onclick=null;document.removeEventListener('keydown',key,true);setTimeout(()=>{if(!w.classList.contains('on'))w.hidden=true;},450);const b=$('#skipBtn');if(!v&&!b.hidden)b.focus({preventScroll:true});res(v);};
  stay.onclick=e=>{e.stopPropagation();done(false);};go.onclick=e=>{e.stopPropagation();done(true);};
  w.onclick=e=>{e.stopPropagation();if(!e.target.closest('.sheet'))done(false);};
  // 키보드: Esc는 「계속 볼게요」, Tab은 두 단추 사이에서만 돈다(A2)
  function key(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done(false);}else if(e.key==='Tab'){e.preventDefault();(document.activeElement===stay?go:stay).focus({preventScroll:true});}}
  document.addEventListener('keydown',key,true);
  stay.focus({preventScroll:true});});}
$('#skipBtn').onclick=async e=>{
  e.stopPropagation();
  if(!skipAsked&&!state.issuedAt&&!state.replayOf){skipAsked=true;if(!await askSkip()||$('#skipBtn').hidden)return;}   // 묻는 동안 이야기가 다음 화면으로 넘어갔으면 건너뛰지 않는다(A1)
  const r=++RUN;
  ['amb_dawn','amb_cabin','amb_train','amb_airport','amb_hall','amb_clock'].forEach(n=>SND.stop(n,.4));
  ['banner','pa','place','bigTitle','trace','note','stamp','mrSheet','mrHint'].forEach(id=>$('#'+id).classList.remove('on'));spotOff();$('#mirror').classList.remove('on','lit','done','ask');$('#s-cut').classList.remove('mr-up');$('#vn').className='vn';closePanel();$('#narr').innerHTML='';$('#narrSub').hidden=true;$('#tapHint').classList.remove('on');
  if(!$('#s-dream').classList.contains('picked')&&$('#s-dream').classList.contains('on'))return;
  if(!state.dreamPicked){SND.stop('bgm_journey',.4);SND.stop('bgm_anthem',.6);SND.play('amb_room',{vol:.55,fade:.6,bus:'amb'});SND.play('amb_clock',{vol:.4,fade:4,bus:'amb'});await veil(true,{ms:200});if(r!==RUN)return;roomOff();await cut('mirror',{kb:'still',instant:true});if(r!==RUN)return;show('s-cut');
    try{await veil(false,{ms:400});guard(r);await mirrorPart(r,{intro:false});await journey(r);}catch(err){if(err!==SKIP)throw err;}return;}
  SND.stop('amb_room',.4);SND.stop('amb_clock',.4);roomOff();SND.stop('bgm_anthem',.4);SND.stop('bgm_journey',.4);SND.play('bgm_campus',{at:0,vol:.5,fade:1});SND.play('amb_campus',{vol:.8,fade:1,bus:'amb'});
  try{await gate(r);}catch(err){if(err!==SKIP)throw err;}
};
document.querySelectorAll('.dream').forEach(b=>b.addEventListener('click',()=>{state.dreamPicked=true;}));

/* ══ 정문: 국제학부 신입생 맞이 부스의 선배 둘이 이야기 안에서 이름 · 나라 · 부르는 말을 묻는다 ══
 * 동아리가 학생증을 만들지는 않으니, 명단 · 학생증을 다루는 「신입생 맞이 도우미」로 둔다. */
const WHO={officer:{n:'입국심사관',r:''},seoha:{n:'서하',r:'국제학부 2학년 · 신입생 도우미',ft:'translate(5%,2%) scale(1.07)'},jiho:{n:'지호',r:'국제학부 3학년 · 학생회',ft:'translate(-5%,3%) scale(1.07)'}};
const COUNTRY=['몽골','베트남','우즈베키스탄','중국','일본','미국'];
const HELLO={'몽골':'와, 몽골! 여기 봄은 몽골보다 따뜻하죠?','베트남':'베트남! 따뜻한 나라에서 왔네요. 여기 아침은 좀 춥죠?','우즈베키스탄':'우즈베키스탄! 멀리서 왔네요. 비행기 오래 탔죠?','중국':'와, 중국! 가까워서 금방 왔죠?','일본':'와, 일본! 한국은 처음이에요?','미국':'미국! 정말 멀리서 왔네요. 시차 괜찮아요?'};
const hasBatchim=w=>{const c=w.charCodeAt(w.length-1)-0xAC00;return c>=0&&c<11172&&c%28!==0;};
// 한글 이름으로 받는 것: 한글(띄어쓰기 허용) 10자까지, 「몰라요 · 없어요」 같은 대답 꼴만 이름으로 보지 않는다
const okHangulName=v=>/^[가-힣]+( [가-힣]+)*$/.test(v)&&v.replace(/ /g,'').length>=1&&v.length<=10&&!/(아요|어요|해요|네요|니다|는다|았다|었다|몰라요|모르겠|아니요)$/.test(v)&&!/^(네|예|응|아니)$/.test(v);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let vnWait=null;
$('#vn').addEventListener('click',()=>{const t=$('#vnText');if(t._finish&&!t._done){t._finish();return;}if(vnWait)vnWait();});
$('#app').addEventListener('click',e=>{if(!$('#vn').classList.contains('on')||e.target.closest('.vn,.panel,button,input,form,.hud,.trace'))return;const t=$('#vnText');if(t._finish&&!t._done){t._finish();return;}if(vnWait)vnWait();});
function plate(name,role,cls=''){$('#vn').className='vn on '+cls;$('#vnName').innerHTML=`<b>${esc(L(name))}</b>${role?`<span>${esc(L(role))}</span>`:''}`;}
// 단추 안 작은 번역(학생이 하는 말은 한국어 그대로 둔다)
const optSub=ko=>{const v=sub(ko);return v?`<small>${esc(v)}</small>`:'';};
function vnSub(text){const s=$('#vnSub'),v=text?sub(text):'';s.textContent=v;s.hidden=!v;}
/* 부스 그림 판: 그림 비율 그대로 화면을 덮는다(탁자 앞 안내문이 그림과 같이 움직이게) */
function gstageFit(){const app=$('#app').getBoundingClientRect(),vw=app.width,vh=app.height,ar=941/1672;let w,h;
  if(vw/vh>ar){w=vw;h=vw/ar;}else{h=vh;w=vh*ar;}Object.assign($('#gstage').style,{width:w+'px',height:h+'px',left:(vw-w)/2+'px',top:(vh-h)/2+'px'});}
addEventListener('resize',()=>{gstageFit();});
async function say(r,who,text){
  guard(r);const W=WHO[who],g=$('#s-gate');
  if(W.ft){g.style.setProperty('--ft',W.ft);g.classList.add('focus');}
  plate(W.n,W.r);const t=$('#vnText');t._done=false;vnSub(text);
  await typeInto(t,text,{cps:23,who});t._done=true;guard(r);
  $('#vn').classList.add('wait');
  await new Promise(res=>{vnWait=()=>{vnWait=null;res();};});guard(r);
  $('#vn').classList.remove('wait');SND.felt('page');
}
async function me(r,text){guard(r);$('#s-gate').classList.remove('focus');plate('나','','mine');const t=$('#vnText');t.textContent=text;t._done=true;vnSub(text);SND.felt('select');await sleep(1100);guard(r);}
// 고르기 판은 늘 대화창(이름표 포함) 바로 위에 뜨고, 그동안 그림을 올려 두 선배 얼굴이 판 위에 남게 한다
function panel(html){const p=$('#panel');p.innerHTML=html;const app=$('#app').getBoundingClientRect(),v=$('#vn').getBoundingClientRect();
  p.style.bottom=Math.max(150,app.bottom-v.top+40)+'px';document.querySelector('.screen.on')?.classList.add('ask');requestAnimationFrame(()=>p.classList.add('on'));return p;}
function closePanel(){const p=$('#panel');p.classList.remove('on');document.querySelectorAll('.screen.ask').forEach(x=>x.classList.remove('ask'));setTimeout(()=>{if(!p.classList.contains('on'))p.innerHTML='';},300);}
function pick(p,sel,map){return new Promise(res=>{p.querySelectorAll(sel).forEach(b=>b.onclick=e=>{e.stopPropagation();SND.felt('select');closePanel();res(map(b));});});}
function chooseCountry(){
  const main=COUNTRY.map(x=>({html:x+optSub(x),v:x})),extra=[{html:L('다른 나라'),v:'?'},{html:L('나중에 말할래요'),cls:'quiet',v:null}],all=[...main,...extra];
  const p=panel(`<div class="opts2">${main.map((x,i)=>`<button type="button" class="opt" data-i="${i}">${x.html}</button>`).join('')}</div>`+extra.map((x,j)=>`<button type="button" class="opt ${x.cls||''}" data-i="${main.length+j}">${x.html}</button>`).join(''));
  return pick(p,'[data-i]',b=>all[+b.dataset.i]);
}
function pad({title,label,ph,later=true}){return new Promise(res=>{
  const p=panel(`<div class="sheetpad"><span class="lab">${L('새솔대 국제학부 · 신입생 맞이')}</span><h3>${L(title)}</h3><label>${L(label)}</label><form><input autocomplete="off" maxlength="40" placeholder="${L(ph)}" aria-label="${L(label)}"><button class="ok" type="submit">${L('확인')}</button></form>${later?`<button type="button" class="later" data-later="1">${L(typeof later==='string'?later:'나중에 말할래요')}</button>`:''}</div>`);
  const done=v=>{SND.felt('select');closePanel();res(v);};
  p.querySelector('form').onsubmit=e=>{e.preventDefault();const v=p.querySelector('input').value.trim();if(v)done(v);};
  const l=p.querySelector('[data-later]');if(l)l.onclick=e=>{e.stopPropagation();done(null);};});}
/* ══ 부스 · 한글 이름 후보와 이름 손글씨(설계 이름손글씨.md) ══ */
const nameTrace=createNameTrace({$,L,SND,reduce,sleep});
// 후보 판: 지호가 명단에 소리 나는 대로 적어 준 이름 — 「좋아요」 · 「다르게 쓸래요」(한글 타자) · 「한글 이름은 나중에」
function offerName(ko){
  const p=panel(`<div class="sheetpad"><span class="lab">${L('새솔대 국제학부 · 신입생 맞이')}</span><h3>${L('신입생 명단')}</h3><label>${L('한글 이름')}</label><p class="ko-cand">${esc(ko)}</p><p class="ko-note">${L('소리 나는 대로 적었어요')}</p><div class="ko-row"><button type="button" class="ok" data-a="ok">${L('좋아요')}</button><button type="button" class="ko-other" data-a="other">${L('다르게 쓸래요')}</button></div><button type="button" class="later" data-a="later">${L('한글 이름은 나중에')}</button></div>`);
  return pick(p,'[data-a]',b=>b.dataset.a);
}
// 이름 손글씨: 쓰는 동안 말풍선을 내리고(390 폭에서 칸과 겹치지 않게), 다 쓰면 학생증 글씨로 남긴다. 넘어가면 서명 없이 지금 학생증 그대로
async function writeName(r,ko,knows,raw){
  const called=calledName(ko,raw),{word,syl}=nameSyllables(ko,called);
  if(!syl.length)return;
  await say(r,'seoha','학생증에 들어갈 이름, 한글로 직접 써 볼래요?');
  if(word!==ko)await say(r,'seoha',`이름이 길어서, 오늘은 ${word}만 써 봐요.`);
  await say(r,'seoha',knows?'여기 칸에 써 주면 돼요.':'제가 흐리게 써 둘게요. 위에 따라 써 봐요.');
  $('#ntDate').textContent=ymd(Date.now()).dots;
  $('#vn').classList.remove('on');$('#s-gate').classList.remove('focus');$('#s-gate').classList.add('writing');
  const res=await nameTrace.run(ko,{knows,called}).finally(()=>$('#s-gate').classList.remove('writing'));guard(r);
  if(res.sign){state.sign=res.sign;save({sign:res.sign});if(res.score==null||res.score>=92)await say(r,'seoha','글씨 예쁘다! 학생증에 이대로 넣을게요.');else await say(r,'seoha','좋아요! 학생증에 이대로 넣을게요.');}
  else await say(r,'seoha','괜찮아요. 쓰는 건 다음에 같이 해 봐요.');
}
async function gate(r){
  state.prologue=true;$('#skipBtn').hidden=true;traceGa.cancel?.();nameTrace.cancel();warm(WARM.road(state.dream));fillLazy();
  // 정문 그림 위에서 옆쪽 누군가가 부른다 → 고개를 돌리면 부스
  const g=$('#s-gate'),bg0=$('#gateBg'),gst=$('#gstage');
  g.classList.remove('focus','ask');$('#vn').className='vn';$('#vnText').textContent='';
  gstageFit();bg0.getAnimations().forEach(a=>a.cancel());bg0.style.opacity='1';gst.style.opacity='0';
  const cutImg=document.querySelector('#s-cut .cut-img.on img');bg0.style.transform=cutImg&&$('#s-cut').classList.contains('on')?getComputedStyle(cutImg).transform:'none';
  for(const id of ['s-cut','s-gate'])$('#'+id).style.transition='none';
  show('s-gate');void g.offsetWidth;for(const id of ['s-cut','s-gate'])$('#'+id).style.transition='';
  await sleep(200);guard(r);
  plate('누군가','','off');const t=$('#vnText');t._done=false;await typeInto(t,'저기요! 혹시 신입생이에요?',{cps:23,who:'seoha'});t._done=true;guard(r);
  await sleep(800);guard(r);
  SND.sfx('pix_whoosh_short',.7);$('#vn').classList.remove('on');
  if(!reduce){
    const t0=bg0.style.transform&&bg0.style.transform!=='none'?bg0.style.transform:'scale(1)';
    // 부스 판(gstage)은 화면보다 넓게 깔리므로 둘 다 화면 폭만큼 민다 — 제 폭만큼 밀면 두 장 사이에 틈이 벌어진다
    const whip={duration:560,easing:'cubic-bezier(.7,0,.25,1)'},W=$('#app').clientWidth;
    bg0.animate([{transform:t0},{transform:`translateX(${-W}px) ${t0}`}],{...whip,fill:'forwards'});
    gst.style.opacity='1';
    await gst.animate([{transform:`translateX(${W}px)`},{transform:'none'}],whip).finished.catch(()=>{});
  }else{bg0.style.opacity='0';gst.style.opacity='1';}
  guard(r);
  await say(r,'seoha','역시! 캐리어 보고 딱 알았어요.');
  await say(r,'seoha','반가워요! 저는 국제학부 2학년 서하예요. 오늘 신입생 도우미예요.');
  await say(r,'jiho','안녕하세요, 학생회 지호예요.');
  await say(r,'jiho','여기 신입생 명단에 이름 좀 적어 줄래요?');
  state.name=null;state.nameEn=null;state.sign=null;state.from=null;state.call=null;
  const raw=await pad({title:'신입생 명단',label:'이름 (영어나 내 나라 글자로)',ph:'예: Bolor'});guard(r);
  if(raw){
    await me(r,raw);
    // 한글 이름(설계 이름손글씨.md 3절): 한글로 적었으면 그대로(아는 학생), 아니면 후보(사전 · 규칙)를 보여 고르게, 후보가 없으면 지금처럼 묻는다
    const hn=hangulName(raw);let ko=null,knows=false;
    const askKo=async()=>{const v=await pad({title:'신입생 명단',label:'한글 이름',ph:'한글로 써 보기',later:'아직 모르겠어요'});guard(r);if(v&&okHangulName(v)){await me(r,v);return v;}return null;};
    if(hn?.via==='hangul'&&okHangulName(hn.ko)){ko=hn.ko;knows=true;}
    else if(hn&&okHangulName(hn.ko)){
      await say(r,'jiho',`${raw}… 한글로는 이렇게 쓰면 돼요.`);
      const a=await offerName(hn.ko);guard(r);
      if(a==='ok')ko=hn.ko;
      else if(a==='other'){const v=await askKo();if(v){ko=v;knows=true;}else ko=hn.ko;}   // 「아직 모르겠어요」면 후보로 돌아간다(설계 검토 F1-4)
    }else{await say(r,'jiho',`${raw}… 한글로는 어떻게 써요?`);const v=await askKo();if(v){ko=v;knows=true;}}
    state.name=ko||raw;state.nameEn=raw;save({name:state.name,nameEn:raw,sign:null});
    if(!ko){await say(r,'seoha',`${raw} 씨! 반가워요. 한글로 쓰는 건 다음에 같이 해 봐요.`);}
    else{
      await say(r,'seoha',`${ko} 씨! 반가워요.`);
      await writeName(r,ko,knows,raw);
      const b=hasBatchim(ko);
      const p=panel(`<div class="learn"><span class="mono">${L('이렇게 말해 봐요')}</span><b>제 이름은 ${esc(ko)}<em>${b?'이에요':'예요'}</em>.</b><p>${esc(L(b?'받침있음':'받침없음',{ch:ko.slice(-1)}))}<br>${L('소리 내어 말해 보세요.')}</p><button type="button" class="opt" data-n>${L('말해 봤어요')}</button></div>`);
      await pick(p,'[data-n]',()=>{SND.felt('ok');});guard(r);
      await me(r,`제 이름은 ${ko}${b?'이에요':'예요'}.`);
      await say(r,'jiho','오, 발음 좋은데요?');
    }
  }else{await me(r,'이름은 나중에 말해도 돼요?');await say(r,'seoha','그럼요! 나중에 알려 줘요.');}
  // 나라는 지호가 묻는다 — 서하 혼자 말을 거는 모양이 연애 게임처럼 읽히지 않게
  await say(r,'jiho',`${state.name?state.name+' 씨는':'그럼'} 어디서 왔어요?`);
  const c=await chooseCountry();guard(r);
  let from=c.v;
  if(from==='?'){from=await pad({title:'신입생 명단',label:'나라',ph:'나라 이름',later:true});guard(r);}
  if(from){state.from=from;save({from});await me(r,`${from}에서 왔어요.`);await say(r,'seoha',`${HELLO[from]||`${from}! 멀리서 왔네요.`} 나중에 ${from} 이야기 많이 들려줘요.`);}
  else{await me(r,'나중에 말해도 돼요?');await say(r,'jiho','네, 괜찮아요.');}
  await callPart(r);
  await say(r,'seoha','네! 저도 잘 부탁해요.');
  await lookPart(r);
}
// 부르는 말 부스(장면 차례는 그대로, 시험이 이 마디만 따로 돌리게 나눴다. __seoulQA.callPart)
async function callPart(r){
  await say(r,'seoha','앞으로 자주 볼 텐데, 저는 뭐라고 부를래요?');
  // 2화 지원서를 낸 학생은 그때 낸 말로 부른다(그룹 합류 설계 3-2). 고르기 없이 낸 말 하나만 보이고 저장하지 않는다.
  const fixed=부스고정(held());
  const p2=fixed?panel(`<div class="memo"><span class="mono">${L('한국어 메모')}</span><p>${L('부르는 말 고정',{call:fixed})}</p></div><div class="opts3 one"><button type="button" class="opt" data-k="${fixed}">${fixed}</button></div>`)
    :panel(`<div class="memo"><span class="mono">${L('한국어 메모')}</span><p>${L('부르는 말 메모')}</p></div><div class="opts3">`+['누나|남자가','언니|여자가','선배|누구나'].map(x=>{const [a,b]=x.split('|');return `<button type="button" class="opt" data-k="${a}">${a}<small>${L(b)}</small></button>`;}).join('')+'</div>');
  const k=await pick(p2,'[data-k]',b=>b.dataset.k);guard(r);
  state.call=k;
  // 새로 여는 판은 학생증이 나올 때 앞 기록을 비우고 쓰므로(seoul-entry reset), 같은 말이어도 늘 저장한다. 모듈은 지원서를 낸 기록만 거절한다.
  if(!fixed&&부스부르는말(held(),k).ok){save({call:k});state.held={...held(),call:k};}
  await me(r,`서하 ${k}! 잘 부탁해요.`);
}
async function lookPart(r){
  void askPhoto();   // 레일을 열기 전에 내 사진 칸을 알아 둔다(초대받은 학생만 켜진다)
  await say(r,'jiho','자, 학생증은 여기서 바로 뽑아 줄게요. 사진만 하나 찍으면 돼요.');
  await say(r,'seoha','학생증에 들어갈 사진이니까 제일 멋지게 찍어 봐요!');
  const lk=await pickLook();guard(r);state.look=lk;saveLook(lk);
  if(lk?.mine&&!PHOTO.url){
    // 내 사진이 아직 현상 중이면 찍는 시늉 없이 학생증을 먼저 뽑는다 — 사진 칸은 「사진 현상 중」이고, 사진이 나오면 학생이 한 장을 골라야 들어간다.
    // 찍을 때처럼 레일 · 단추는 걷고 인화지만 남긴 채 지호 선배가 말한다. 고르기 판은 revealCard가 닫는다.
    $('#look').classList.add('shoot');
    await say(r,'jiho','사진이 나오면 한 장 골라서 학생증에 넣으면 돼요.');
    $('#vn').classList.remove('on');
    await revealCard(r,null);
  }else if(lk){
    await shootLook(r);
    await say(r,'seoha','오, 잘 나왔다!');
    $('#vn').classList.remove('on');
    await revealCard(r,lookRects.vf());
  }else{
    await me(r,'사진은 나중에 찍어도 돼요?');
    await say(r,'jiho','네, 괜찮아요. 사진은 나중에 넣어도 돼요.');
    $('#vn').classList.remove('on');
    await revealCard(r,null);
  }
}

/* ══ 내 모습 고르기 ══
 * 얼굴 조각을 태블릿 카메라 화면에서 고르고 셔터로 정한다. 시작부터 골라 둔 얼굴은 없다(기본값이 곧 「이 앱의 주인공」으로 읽힌 시험 결과).
 * 순서만 앞서 말한 나라 · 부르는 말(누나 · 언니)에 맞춘다. 얼굴 재기는 얼굴재기.py.
 * 「내 사진으로」(설계 5절 「사진」 · 11-23 유호님 「여기에 내 얼굴로 등록하는것도 있어야지」): 제2의 나 사진 시범에 초대받은 로그인 학생에게만 레일 맨 앞 칸이 생긴다.
 * 동의 · 올리기 · 「이게 나?」 고르기 · 지우기는 부모의 제2의 나 판(HOST.openPhoto)이 그대로 맡고, 이 틀은 기준 사진을 학생증에 쓴다.
 * 기록에는 photo:'me' 표시만 남긴다. 사진 주소는 5분짜리 서명 주소라 쓸 때마다 부모에게 새로 받는다(HOST.photo). */
const ME={id:'me',mine:true,src:'',w:1152,h:1536,fx:.5,fy:.36,fw:.34};   // 기준 사진 지시문: 세로 3:4 · 가슴 위 · 얼굴 폭 약 1/3 · 살짝 비낌
let PHOTO={on:false},photoJob=null,photoAt=0,photoPoll=0,pickMe=null;
const photoBusy=()=>PHOTO.on&&(PHOTO.state==='developing'||PHOTO.state==='uploading');
const SAFE_URL=/^https:\/\/[^\s'"()<>\\]+$/;
function askPhoto(maxAge=60000){
  if(!HOST?.photo)return Promise.resolve(PHOTO);
  if(photoJob&&Date.now()-photoAt<maxAge)return photoJob;
  photoAt=Date.now();
  const job=photoJob=Promise.resolve().then(()=>HOST.photo()).then(v=>{if(job===photoJob)setPhoto(v);return PHOTO;},()=>PHOTO);
  return job;
}
// 부모 답: {on:false}(초대 안 됨 · 손님) · {on,state,url}(url = 학생이 고른 기준 사진) · null(답을 못 받음 — 보이던 사진을 그대로 두고 다시 묻기만 잇는다).
function setPhoto(v){
  if(v==null){schedulePhoto();return;}
  const url=v.on&&typeof v.url==='string'&&SAFE_URL.test(v.url)?v.url:null;
  const next=v.on?{on:true,state:String(v.state||'none'),url}:{on:false,state:null,url:null};
  // 주소가 바뀌어도(새 5분 서명 주소 · 다른 기준 사진) 다시 그린다 — 칸 · 머리가 만료된 주소로 남지 않게. 학생증은 새 그림이 풀린 뒤 바꾼다(putPhoto)
  const changed=next.on!==PHOTO.on||next.state!==PHOTO.state||next.url!==PHOTO.url;
  PHOTO=next;ME.src=url||'';
  if(url){const im=new Image();im.decoding='async';im.onload=()=>{if(im.naturalWidth&&ME.src===url){ME.w=im.naturalWidth;ME.h=im.naturalHeight;}};im.src=url;}
  if(changed){pickMe?.();if(state.look?.mine){if($('#s-card').classList.contains('on'))putPhoto();paintBadge();}}
  schedulePhoto();
}
// 현상 중이면 1분마다 다시 묻는다(학생증을 들고 있거나 고르는 중일 때만). 사진이 오면 학생증이 저절로 바뀐다.
// 답이 올 때 · 고르기 판을 열 때 · 내 사진을 고를 때 다시 건다 — 미리 받은 답이 고르기 판보다 먼저 와도 빠지지 않게.
function schedulePhoto(){
  clearTimeout(photoPoll);photoPoll=0;
  if(photoBusy()&&(state.look?.mine||pickMe))photoPoll=setTimeout(()=>{if(document.visibilityState==='visible')askPhoto(0);else schedulePhoto();},60000);
}
function saveLook(lk){save(lk?.mine?{look:null,photo:'me'}:{look:lk?lk.id:null,photo:null});schedulePhoto();}
// 레일 맨 앞 칸. 사진이 있으면 얼굴, 현상 중이면 인화지, 아직이면 사람 표시와 「내 사진으로」. 얼굴 원과 다른 알약 꼴이라 「만드는 칸」으로 읽힌다.
// 새 사진이 나와 고를 차례(choose)면 「사진 나왔어요」이고 누르면 제2의 나 판에서 고른다(앞서 고른 사진이 있으면 그 얼굴을 둔 채).
const ME_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="8.5" r="3.6" fill="currentColor"/><path d="M3.8 20c.6-3.9 3.5-6 7.2-6 1.4 0 2.6.3 3.7.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18.5 14.5v6M15.5 17.5h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function meTile(){
  if(!PHOTO.on)return '';
  const ready=!!PHOTO.url,dev=!ready&&photoBusy(),label=PHOTO.state==='choose'?'사진 나왔어요':ready?'내 사진':dev?'사진 현상 중':'내 사진으로';
  return `<button class="lk-me${dev?' dev':''}" type="button" data-me aria-pressed="false"><span class="lk-me-face">${ready?faceTile(ME,60,60,.62):dev?'':ME_ICON}</span><span class="lk-me-label">${esc(L(label))}</span></button>`;
}
const LOOK_FACES=LOOK_FACES_DATA;
const LOOKS=[
  {id:'mn_m',c:'몽골',g:'m',src:A('look-mn-m')},{id:'mn_f',c:'몽골',g:'f',src:A('look-mn-f')},
  {id:'vn_m',c:'베트남',g:'m',src:A('look-vn-m')},{id:'vn_f',c:'베트남',g:'f',src:A('look-vn-f')},
  {id:'uz_m',c:'우즈베키스탄',g:'m',src:A('look-uz-m')},{id:'uz_f',c:'우즈베키스탄',g:'f',src:A('look-uz-f')},
  {id:'us_m',c:'미국',g:'m',src:A('look-us-m')},{id:'us_f',c:'미국',g:'f',src:A('look-us-f')},
  {id:'cn_m',c:'중국',g:'m',src:A('look-cn-m')},{id:'cn_f',c:'중국',g:'f',src:A('look-cn-f')},
  {id:'jp_m',c:'일본',g:'m',src:A('look-jp-m')},{id:'jp_f',c:'일본',g:'f',src:A('look-jp-f')}
].map(x=>Object.assign(x,LOOK_FACES[x.id]));
const warmLooks=()=>LOOKS.forEach(l=>{const i=new Image();i.decoding='async';i.src=l.src;});
const lookById=id=>LOOKS.find(l=>l.id===id)||null;
const lookOf=a=>a?.photo==='me'?ME:a?.look?lookById(a.look):null;
function lookOrder(){
  const g=state.call==='누나'?'m':state.call==='언니'?'f':null;
  return LOOKS.map(x=>[x,(x.c===state.from?2:0)+(g&&x.g===g?1:0)+Math.random()*.5]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
}
// 사진을 칸에 덮을 때(cover)와 얼굴을 칸에 맞춰 자를 때의 그림 자리
const lookRects={
  cover(l,w,h){const s=Math.max(w/l.w,h/l.h),iw=l.w*s,ih=l.h*s;return {left:(w-iw)/2,top:(h-ih)*.3,width:iw,height:ih};},
  crop(l,w,h,share){const iw=Math.max(w*share/l.fw,w),ih=iw*l.h/l.w;
    const left=Math.min(0,Math.max(w-iw,w/2-l.fx*iw)),top=Math.min(0,Math.max(h-ih,h*.46-l.fy*ih));return {left,top,width:iw,height:ih};},
  vf(){const b=$('#lkVf').getBoundingClientRect(),a=$('#app').getBoundingClientRect();return {left:b.left-a.left,top:b.top-a.top,width:b.width,height:b.height};}
};
const px=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,v+'px']));
function faceTile(l,w,h,share){const r=lookRects.crop(l,w,h,share);return `<i style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background-image:url('${l.src}');background-size:100% 100%"></i>`;}
let lookFit=null;
addEventListener('resize',()=>{lookFit?.();});
const lkWhyClose=()=>{const w=$('#lkWhy');if(!w.classList.contains('on'))return;w.classList.remove('on');$('#lkQ').setAttribute('aria-expanded','false');setTimeout(()=>{if(!w.classList.contains('on'))w.hidden=true;},260);};
$('#lkQ').onclick=e=>{e.stopPropagation();const w=$('#lkWhy'),q=$('#lkQ');if(w.classList.contains('on')){lkWhyClose();return;}
  const a=$('#look').getBoundingClientRect(),b=$('#lkRail').getBoundingClientRect();w.style.bottom=Math.round(a.bottom-b.top+10)+'px';w.hidden=false;void w.offsetWidth;w.classList.add('on');q.setAttribute('aria-expanded','true');};
$('#look').addEventListener('pointerdown',e=>{if(!e.target.closest('#lkWhy,#lkQ'))lkWhyClose();});
function pickLook({change=false}={}){return new Promise(res=>{
  const box=$('#look'),vf=$('#lkVf'),rail=$('#lkRail'),shoot=$('#lkShoot'),hint=$('#lkHint'),af=$('#lkAf'),order=lookOrder();
  let cur=-1,opening=false;   // cur: 레일 번호, 또는 'me'(내 사진)
  warmLooks();
  $('#lkBlank').style.backgroundImage=`url(${IMG.gate})`;
  $('#lkLater').textContent=change?L('그대로 둘래요'):L('나중에 찍을래요');
  $('#vn').classList.remove('on');box.classList.remove('shoot');vf.classList.remove('has');vf.querySelectorAll('img,.lk-dev').forEach(x=>x.remove());af.classList.remove('go');shoot.disabled=true;hint.textContent=L('마음이 바뀌면 나중에 다시 고를 수 있어요');
  rail.innerHTML=meTile()+order.map((l,i)=>`<button class="lk-th" type="button" data-i="${i}" aria-label="${L('모습 번호',{n:i+1})}" aria-pressed="false">${faceTile(l,60,60,.62)}</button>`).join('');
  const press=sel=>rail.querySelectorAll('.lk-th,.lk-me').forEach(t=>t.setAttribute('aria-pressed',t===sel?'true':'false'));
  function place(l,im){const b=vf.getBoundingClientRect(),r=lookRects.cover(l,b.width,b.height);Object.assign(im.style,px(r));
    const side=l.fw*r.width*1.3;Object.assign(af.style,px({left:r.left+l.fx*r.width-side/2,top:r.top+l.fy*r.height-side*.56,width:side,height:side*1.16}));}
  const curLook=()=>cur==='me'?(PHOTO.url?ME:null):order[cur]||null;
  lookFit=()=>{const im=vf.querySelector('img:last-of-type'),l=curLook();if(l&&im)place(l,im);};
  function showFace(src,after){vf.querySelector('.lk-dev')?.remove();const old=[...vf.querySelectorAll('img')],im=new Image();im.alt='';im.src=src;vf.insertBefore(im,af);after(im);
    requestAnimationFrame(()=>requestAnimationFrame(()=>im.classList.add('in')));setTimeout(()=>old.forEach(x=>x.remove()),460);
    vf.classList.add('has');shoot.disabled=false;af.classList.remove('go');void af.offsetWidth;af.classList.add('go');}
  function go(i){
    if(i===cur)return;cur=i;const l=order[i];
    showFace(l.src,im=>place(l,im));hint.textContent=L('마음에 들면 셔터를 눌러요');setTimeout(()=>{if(cur===i)SND.felt('focus');},300);
    const t=rail.querySelector(`[data-i="${i}"]`);press(t);t.scrollIntoView({inline:'center',block:'nearest',behavior:reduce?'auto':'smooth'});
  }
  // 내 사진 칸: 사진이 있으면 그 얼굴을, 현상 중이면 인화지를 칸에 띄우고 셔터로 정한다. 아직이거나 새 사진을 고를 차례면 제2의 나 판을 연다.
  // 판은 학생이 칸을 누를 때만 연다 — 상태가 바뀌어 칸을 다시 그릴 때는 띄우기(showMine)만 한다.
  function clearMine(){if(cur!=='me')return;cur=-1;vf.querySelectorAll('img,.lk-dev').forEach(x=>x.remove());vf.classList.remove('has');af.classList.remove('go');shoot.disabled=true;press(null);hint.textContent=L('마음이 바뀌면 나중에 다시 고를 수 있어요');}
  function showMine(){
    const t=rail.querySelector('[data-me]');if(!t)return false;
    if(PHOTO.url){
      if(!(cur==='me'&&vf.querySelector('img'))){cur='me';
        showFace(ME.src,im=>{place(ME,im);im.addEventListener('load',()=>{if(cur==='me'&&im.isConnected)place(ME,im);},{once:true});});
        hint.textContent=L('마음에 들면 셔터를 눌러요');setTimeout(()=>{if(cur==='me')SND.felt('focus');},300);}
    }else if(photoBusy()){
      if(!(cur==='me'&&vf.querySelector('.lk-dev'))){cur='me';
        vf.querySelectorAll('img,.lk-dev').forEach(x=>x.remove());
        const d=document.createElement('div');d.className='lk-dev';d.innerHTML=`<i class="lk-dev-print" aria-hidden="true"></i><b>${esc(L('사진 현상 중'))}</b><span>${esc(L('사진이 나오면 한 장을 골라 학생증에 넣어요'))}</span>`;
        vf.insertBefore(d,af);vf.classList.add('has');af.classList.remove('go');shoot.disabled=false;hint.textContent=L('마음에 들면 셔터를 눌러요');}
    }else return false;
    press(t);t.scrollIntoView({inline:'center',block:'nearest',behavior:reduce?'auto':'smooth'});return true;
  }
  function goMe(){if(PHOTO.state==='choose'||!showMine())void openMine();}
  async function openMine(){
    if(opening||!HOST?.openPhoto)return;opening=true;SND.felt('tap');
    let v=null;try{v=await HOST.openPhoto();}catch{}
    opening=false;if(pickMe!==repaintMe)return;
    photoAt=Date.now();photoJob=Promise.resolve().then(()=>PHOTO);setPhoto(v);
    showMine();
  }
  // 사진 상태가 바뀌면(판을 닫고 돌아옴 · 현상이 끝남) 맨 앞 칸만 다시 그린다. 다른 칸의 번호와 스크롤은 그대로 둔다.
  function repaintMe(){
    const old=rail.querySelector('[data-me]'),html=meTile();
    if(!html){old?.remove();clearMine();return;}
    const box2=document.createElement('div');box2.innerHTML=html;const tile=box2.firstElementChild;
    if(old)old.replaceWith(tile);else{const sl=rail.scrollLeft;rail.prepend(tile);if(sl>0)rail.scrollLeft=sl+tile.offsetWidth+10;}
    if(cur==='me')press(tile);   // 새 칸에도 고른 표시를 바로 둔다(그림 바꾸기만 뒤로 미룬다)
    if(cur==='me'){
      // 같은 사진의 새 주소면 새 그림이 풀린 뒤 칸을 바꾼다(빈 칸이 번쩍이지 않게)
      const shown=vf.querySelector('img:last-of-type');
      if(PHOTO.url&&shown?.complete&&shown.naturalWidth>0&&shown.src!==ME.src){const im=new Image();im.src=ME.src;im.decode().then(()=>{if(pickMe===repaintMe&&cur==='me'&&PHOTO.url){cur=-1;showMine();}},()=>{});}
      else{cur=-1;if(!showMine()){cur='me';clearMine();}}
    }
  }
  pickMe=repaintMe;schedulePhoto();void askPhoto(240000);
  rail.onclick=e=>{if(e.target.closest('[data-me]')){goMe();return;}const t=e.target.closest('.lk-th');if(!t)return;go(+t.dataset.i);};
  // 칸 위에서 좌우로 넘기기
  let x0=null;
  vf.onpointerdown=e=>{if(e.target.closest('button'))return;x0=e.clientX;};
  vf.onpointerup=e=>{if(x0==null)return;const d=e.clientX-x0;x0=null;if(Math.abs(d)<36)return;SND.felt('tap');const n=typeof cur==='number'?cur:-1;go(n<0?0:(n+(d<0?1:-1)+order.length)%order.length);};
  vf.onpointercancel=()=>{x0=null;};
  const done=v=>{lkWhyClose();lookFit=null;pickMe=null;shoot.onclick=$('#lkLater').onclick=rail.onclick=vf.onpointerdown=vf.onpointerup=null;res(v);};
  shoot.onclick=()=>{if(opening)return;const l=cur==='me'?ME:typeof cur==='number'&&cur>=0?order[cur]:null;if(l)done(l);};
  $('#lkLater').onclick=()=>{box.classList.remove('on');done(null);};
  rail.scrollLeft=0;box.classList.add('on');SND.sfx('pix_whoosh_short',.4);
});}
async function shootLook(r){
  const box=$('#look'),t=$('#vnText');box.classList.add('shoot');
  plate(WHO.jiho.n,WHO.jiho.r);t._done=false;await typeInto(t,'자, 여기 보세요.',{cps:23,who:'jiho'});t._done=true;guard(r);
  await sleep(460);guard(r);
  t.textContent='';vnSub('하나, 둘, 셋!');for(const w of ['하나,',' 둘,',' 셋!']){t.append(w);SND.felt('tick');await sleep(620);guard(r);}
  SND.felt('shutter');const f=$('#lkFlash');f.classList.remove('go');void f.offsetWidth;f.classList.add('go');$('#lkAf').classList.remove('go');
  await sleep(760);guard(r);
}
/* ══ 학생증 발급: 인쇄(11-03 유호님 「A 인쇄로」) ══
 * 찍은 사진이 부스 프린터 윗틈으로 들어가고, 학생증이 두 번 끊겨 반쯤 나오면 내가 당겨 꺼낸다 → 내 쪽으로 들린다.
 * 움직임 값은 11-03 모션 조사에서 가져왔다: 옮겨 가는 움직임은 M3 Expressive 스프링(강성 · 감쇠비), 기울기는 손가락 자리 기준 최대 14도 ·
 * 놓으면 0.5초 안에 제자리, 저절로 도는 반짝임은 두지 않고 손에 쥔 뒤 손가락(안드로이드는 기울기 센서도)에 답할 때만 빛과 은박이 움직인다. */
const LIN=!!(window.CSS&&CSS.supports&&CSS.supports('animation-timing-function','linear(0, 1)'));
// 스프링(강성 k · 감쇠비 z)을 WAAPI · transition에 넣는 linear() 곡선과 길이로 바꾼다. at(v)는 처음 v에 닿는 시각(ms)
function spring(k,z,fallback='cubic-bezier(.3,1.25,.4,1)'){
  const c=2*z*Math.sqrt(k),dt=1/240;let x=0,v=0,t=0;const pts=[0],ts=[0];
  for(let i=1;i<2400;i++){v+=(-k*(x-1)-c*v)*dt;x+=v*dt;t=i*dt;if(i%4===0){pts.push(x);ts.push(t);}if(t>.12&&Math.abs(1-x)<.0015&&Math.abs(v)<.02)break;}
  pts.push(1);ts.push(t);
  return {duration:Math.round(t*1000),easing:LIN?`linear(${pts.map(p=>+p.toFixed(4)).join(', ')})`:fallback,at:val=>{const i=pts.findIndex(p=>p>=val);return Math.round((i<0?t:ts[i])*1000);}};
}
// 앱 전체의 옮겨 가는 움직임은 이 세 스프링만 쓴다(M3 fast · default · slow). 색 · 투명도는 튕기지 않는다
const SP={fast:spring(800,.6),def:spring(380,.8),slow:spring(200,.8)};
for(const [k,s] of Object.entries(SP))document.documentElement.style.setProperty('--sp-'+k,s.easing);

/* 카드의 빛 · 기울기. 한 프레임 그리기에 transform과 변수 몇 개만 바꾸고, 목표에 닿아 가만하면 그리기도 쉰다 */
const CardFX=(()=>{
  let raf=0,last=0,quiet=0,hold=null,hover=null,gyro=null,g0=null,pullFn=null,bound=false,live=false;
  const T={rx:0,ry:0,vx:0,vy:0,tx:0,ty:0};   // 기울기(도)
  const el={};
  const cl=(v,a)=>Math.max(-a,Math.min(a,v));
  function grab(){for(const k of ['cardRig','cardTilt','idcard','s-card'])el[k]=document.getElementById(k);}
  function paint(){
    const {rx,ry}=T,s=el.idcard.style,m=Math.min(1,(Math.abs(rx)+Math.abs(ry))/16);
    el.cardTilt.style.transform=`rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    s.setProperty('--gx',(50+ry*2.8).toFixed(1)+'%');s.setProperty('--gy',(50-rx*2.8).toFixed(1)+'%');s.setProperty('--go',(.08+m*.92).toFixed(3));s.setProperty('--hr',(ry*9-rx*6).toFixed(1));s.setProperty('--sh',(50+ry*4-rx*2).toFixed(1));s.setProperty('--ga',(Math.atan2(ry,rx)*180/Math.PI).toFixed(1));s.setProperty('--gs',Math.min(.24,m*.28).toFixed(3));
    el.cardRig.style.setProperty('--sx',(-ry*1.2).toFixed(1)+'px');el.cardRig.style.setProperty('--sy',(rx*.9).toFixed(1)+'px');
  }
  function step(t){
    const dt=Math.min(.033,Math.max(.001,(t-last)/1000));last=t;
    const src=live?(hold||hover):null;   // 손에 쥐기 전(당기는 중 · 틈에 걸린 동안)에는 기울이지 않는다
    if(src){const b=el.cardRig.getBoundingClientRect(),nx=cl((src.x-(b.left+b.width/2))/(b.width/2),1),ny=cl((src.y-(b.top+b.height/2))/(b.height/2),1);T.ty=nx*14;T.tx=-ny*14;}
    else if(gyro){T.ty=gyro.x;T.tx=gyro.y;}else{T.tx=0;T.ty=0;}
    T.vx+=(180*(T.tx-T.rx)-19*T.vx)*dt;T.vy+=(180*(T.ty-T.ry)-19*T.vy)*dt;T.rx+=T.vx*dt;T.ry+=T.vy*dt;
    paint();
    const still=!src&&Math.abs(T.tx-T.rx)+Math.abs(T.ty-T.ry)<.05&&Math.abs(T.vx)+Math.abs(T.vy)<.1;
    quiet=still?quiet+dt:0;
    if(quiet>.4){raf=0;return;}
    raf=requestAnimationFrame(step);
  }
  function wake(){if(reduce||raf)return;last=performance.now();quiet=0;raf=requestAnimationFrame(step);}
  function bind(){
    const s=el['s-card'];
    s.addEventListener('pointerdown',e=>{
      if(reduce||e.target.closest('button'))return;
      const onCard=!!e.target.closest('.card-rig');   // 기울어진 카드는 바깥 틀이 먼저 잡힐 때가 있어 카드 자리 전체로 본다
      if(pullFn?!onCard:!live)return;
      hold={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,id:e.pointerId,pull:!!pullFn};
      try{s.setPointerCapture(e.pointerId);}catch{}wake();
    });
    s.addEventListener('pointermove',e=>{
      if(hold&&e.pointerId===hold.id){hold.x=e.clientX;hold.y=e.clientY;if(hold.pull&&pullFn)pullFn.move(hold.y-hold.y0);return;}
      if(e.pointerType!=='mouse'||reduce||!live)return;
      const b=el.cardRig.getBoundingClientRect();
      if(e.clientX>b.left-24&&e.clientX<b.right+24&&e.clientY>b.top-24&&e.clientY<b.bottom+24){hover={x:e.clientX,y:e.clientY};wake();}else if(hover){hover=null;wake();}
    });
    const up=e=>{if(!hold||e.pointerId!==hold.id)return;const h=hold;hold=null;
      // 꾹 눌렀다 떼도 꺼낸다
      if(h.pull&&pullFn&&pullFn.end(e.clientY-h.y0,Math.hypot(e.clientX-h.x0,e.clientY-h.y0)<10))pullFn=null;
      wake();};
    s.addEventListener('pointerup',up);s.addEventListener('pointercancel',up);
    s.addEventListener('pointerleave',()=>{if(hover){hover=null;wake();}});
    // 카드 안의 단추(학생증의 「사진 나왔어요」)는 Enter · Space가 제 누름으로 가게 둔다
    el.cardRig.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;if(e.target!==el.cardRig&&e.target.closest?.('button'))return;e.preventDefault();if(pullFn&&pullFn.end(999,true))pullFn=null;});
    // 기울기 센서: 허락 창 없이 오는 기기(안드로이드)에서만 쓴다 — iOS의 권한 창을 첫 화면에 띄우지 않는다
    if(!reduce&&'DeviceOrientationEvent' in window&&typeof DeviceOrientationEvent.requestPermission!=='function')
      addEventListener('deviceorientation',e=>{if(e.beta==null||e.gamma==null||!live||!s.classList.contains('on'))return;if(!g0)g0={b:e.beta,g:e.gamma};
        const g={x:cl((e.gamma-g0.g)*.7,14),y:cl(-(e.beta-g0.b)*.7,14)};
        if(!gyro||Math.abs(g.x-gyro.x)+Math.abs(g.y-gyro.y)>.3){gyro=g;wake();}});
  }
  return {
    setup(){grab();if(!bound){bind();bound=true;}hold=hover=null;gyro=null;g0=null;pullFn=null;live=false;
      Object.assign(T,{rx:0,ry:0,vx:0,vy:0,tx:0,ty:0});el.cardTilt.style.transform='';paint();},
    kick(vx,vy){T.vx+=vx;T.vy+=vy;wake();},
    onPull(f){pullFn=f;},
    live(on){live=on;if(on)wake();},
    stop(){if(raf)cancelAnimationFrame(raf);raf=0;hold=hover=null;gyro=null;pullFn=null;live=false;}
  };
})();

/* ══ 학생증 ══ */
// 학생 기기 시각의 날짜: 학번(연도-월일)과 발급일 · 명부 날짜에 쓴다
const ymd=t=>{const x=new Date(t),p=n=>String(n).padStart(2,'0');return {y:x.getFullYear(),m:p(x.getMonth()+1),d:p(x.getDate()),dots:`${x.getFullYear()}. ${x.getMonth()+1}. ${x.getDate()}.`};};
function fillCard(){
  const D=DREAM[state.dream],ko=state.name||'신입생';
  // 사진 칸: 찍은 사진(나중에 찍기를 고르면 실루엣)
  $('#idPhoto').innerHTML='<svg viewBox="0 0 92 120" aria-hidden="true"><circle cx="46" cy="46" r="19" fill="rgba(255,255,255,.8)"/><path d="M10 120c3-24 18-38 36-38s33 14 36 38z" fill="rgba(255,255,255,.8)"/></svg>';
  $('#idName').innerHTML=`<span class="nm-ko">${esc(ko)}</span><small><span class="nm-en">${!state.name?'New student':state.nameEn&&state.nameEn!==ko?esc(state.nameEn):'&nbsp;'}</span></small>`;   // 빈 영어 줄도 한 줄 자리를 남겨 이름 글씨가 앉을 곳이 있게
  const day=ymd(state.issuedAt||Date.now());$('#idNo').textContent=`${day.y}-${day.m}${day.d}`;$('#idIssue').textContent=`발급 ${day.dots}`;
  $('#idDept').innerHTML='<span class="dp-t">국제학부 1학년'+(state.from?` · <b>${esc(state.from)}</b>`:'')+'</span>';   // 이름 글씨 자리(placeSign)가 학과 줄을 재므로 그보다 먼저 쓴다(다시 검수 FA1)
  // 부스에서 손으로 쓴 이름 글씨(있을 때만). 쓴 이름이 지금 이름과 다르면 그리지 않는다
  const sg=state.sign&&state.name&&(state.sign.w===state.name||state.name.split(' ').includes(state.sign.w))?signSvg(state.sign,{width:.075,tight:true}):'';
  $('#idSign').innerHTML=sg;$('#idSign').hidden=!sg;placeSign();
  $('#idDream').textContent='꿈 · '+D.ko;
  $('#cardLine').textContent=LANG==='ko'?`${state.name?state.name+' 씨의':'이제'} 한국 생활이 시작돼요. 이 길 끝에 ${D.goal}${hasBatchim(D.goal)?'이':'가'} 있어요.`:L('학생증 한 줄',{goal:L(D.goal)});
}
// 이름 글씨 자리: 인쇄된 한글 이름이 끝난 오른쪽(빈자리가 모자라면 영어 이름 줄 오른쪽). 배치 크기(offset)로 재서 카드가 흔들리는 중에도 같다.
// 둘 다 자리가 없으면(아주 긴 이름) 그리지 않는다 — 글씨는 기록에 남아 있다
function placeSign(tries=0){
  const sg=$('#idSign'),card=$('#idcard'),ko=$('#idName .nm-ko'),en=$('#idName .nm-en');
  if(sg.hidden||!ko)return;
  if(!card.offsetWidth||!ko.offsetWidth){if(tries<60)requestAnimationFrame(()=>placeSign(tries+1));return;}
  const W=card.offsetWidth,edge=W-16,box=(el,h)=>({left:el.offsetLeft+el.offsetWidth+10,top:el.offsetTop+(el.offsetHeight-h)/2,h});
  const hKo=Math.min(32,ko.offsetHeight*1.05),lines=Math.round(ko.offsetHeight/(parseFloat(getComputedStyle(ko).lineHeight)||ko.offsetHeight));
  // 자리 차례: ① 인쇄 이름 오른쪽(한 줄일 때) ② 영어 이름 오른쪽 ③ 학과 줄 오른쪽 ④ 빈 영어 줄 맨 왼쪽(작게).
  // 한글로 이름을 친 학생은 영어 이름 줄이 비어 있어(빈칸 하나로 자리만 남김) 긴 이름이어도 ③ · ④에 앉는다 — 숨기지 않는다(화면 검수 F4)
  const blank=en&&!en.textContent.trim(),dp=$('#idDept .dp-t');
  const seats=[()=>lines<=1?box(ko,hKo):null,()=>en&&en.offsetWidth&&!blank?{...box(en,15),top:box(en,15).top+1}:null,()=>dp&&dp.offsetWidth?box(dp,16):null,()=>blank&&en.offsetWidth?{left:en.offsetLeft,top:en.offsetTop+2,h:10}:null];
  let at=null;for(const seat of seats){const b=seat();if(b&&edge-b.left>=(b.h>=30?64:56)){at=b;break;}}
  if(!at){sg.style.visibility='hidden';return;}
  Object.assign(sg.style,{visibility:'',left:at.left+'px',right:'16px',top:at.top+'px',height:at.h+'px'});
}
addEventListener('resize',()=>{if($('#s-card').classList.contains('on'))placeSign();});
// 사진은 카드의 배치 크기로 자른다(움직이는 중의 화면 크기가 아니라)
// 내 사진은 고른 기준 사진이 생기기 전에는 「사진 현상 중」이고, 사진이 나오면 「사진 나왔어요 · 눌러서 고르기」 단추가 된다(누르면 제2의 나 판에서 한 장을 고른다).
// 지웠거나 시범 밖이면 빈 사진 칸이다.
function putPhoto(){
  if(!state.look)return;const p=$('#idPhoto'),l=state.look;
  if(l.mine&&!PHOTO.url){
    if(PHOTO.on&&PHOTO.state==='choose')p.innerHTML=`<button type="button" class="id-dev is-ready" data-pick-photo><span>${esc(L('사진 나왔어요'))}<small>${esc(L('눌러서 고르기'))}</small></span></button>`;
    else if(photoBusy())p.innerHTML=`<div class="id-dev"><span>${esc(L('사진 현상 중'))}</span></div>`;
    else p.replaceChildren();
    return;
  }
  const im=new Image();im.alt='';im.src=l.src;
  const fit=()=>Object.assign(im.style,px(lookRects.crop(l,p.clientWidth,p.clientHeight,.6)));
  // 내 사진을 새 주소로 다시 붙일 때는 새 그림이 풀린 뒤 바꾼다(그 사이 칸이 비어 깜빡이지 않게). 처음 붙일 때는 바로 넣고, 그림 크기를 알면 다시 맞춘다.
  const shown=l.mine?p.querySelector('img'):null;
  if(shown?.complete&&shown.naturalWidth>0)im.decode().then(()=>{if(state.look===l){fit();p.replaceChildren(im);}},()=>{});
  else{fit();p.replaceChildren(im);if(l.mine)im.addEventListener('load',()=>{if(im.isConnected&&state.look===l)fit();},{once:true});}
}
// 학생증의 「사진 나왔어요」 단추: 제2의 나 판을 서울행 틀 위에 열고, 고르고 돌아오면 바로 학생증 · 내 길 머리에 붙인다.
let cardPicking=false;
$('#idPhoto').addEventListener('click',async e=>{
  if(!e.target.closest('[data-pick-photo]')||cardPicking||!HOST?.openPhoto)return;
  cardPicking=true;SND.felt('tap');
  let v=null;try{v=await HOST.openPhoto();}catch{}
  cardPicking=false;photoAt=Date.now();photoJob=Promise.resolve().then(()=>PHOTO);setPhoto(v);
});
function cardEnd(){$('#cardHead').classList.add('on');setTimeout(()=>$('#cardFoot').classList.add('on'),reduce?0:240);}
/* 학생증 다시 보기 · 모습 다시 고르기: 내 길의 내 사진을 누르면 온다 */
function openCardView(){const rig=$('#cardRig');for(const x of [$('#cardSwing'),$('#printer')])x.getAnimations().forEach(a=>a.cancel());$('#cardSwing').style.transform='';$('#cardBox').classList.remove('feeding');$('#printer').classList.remove('busy','on');cardAskDone();if(!state.issuedAt){state.issuedAt=Date.now();save({issuedAt:state.issuedAt});}fillCard();CardFX.setup();rig.classList.add('down');show('s-card');putPhoto();$('#s-card').classList.add('view');$('#cardHead span').textContent=L('내 학생증');cardEnd();CardFX.live(true);SND.felt('open');
  // 내 사진은 주소가 5분이면 만료되므로 학생증을 열 때 새 주소로 다시 붙인다(현상이 끝났으면 사진이 이때 들어간다).
  if(state.look?.mine)void askPhoto(0);}
$('#reLook').onclick=async()=>{const lk=await pickLook({change:true});$('#look').classList.remove('on');if(!lk)return;state.look=lk;saveLook(lk);SND.felt('shutter');putPhoto();buildRoad();};
// 카드에 손을 대야 이어지는 순간: 안내 한 줄과 키보드 초점(Enter · 스페이스)
function cardAsk(text,label){const h=$('#cardHint'),rig=$('#cardRig');h.textContent=L(text);h.classList.add('on');rig.tabIndex=0;rig.setAttribute('role','button');rig.setAttribute('aria-label',L(label));}
function cardAskDone(){const rig=$('#cardRig');$('#cardHint').classList.remove('on');rig.removeAttribute('tabindex');rig.removeAttribute('role');rig.removeAttribute('aria-label');}

async function revealCard(r,from){
  // 학생증은 처음 받은 날을 발급일로 남긴다(11-23 유호님 「오늘 등록했다면 26년11월23일이고 내일등록하면 26년11월24일」)
  if(!state.issuedAt)state.issuedAt=Date.now();
  save({stage:'card',issuedAt:state.issuedAt});$('#cardHead span').textContent=L('학생증이 나왔어요');
  const rig=$('#cardRig'),box=$('#cardBox'),sw=$('#cardSwing'),pr=$('#printer');
  for(const id of ['cardHead','cardFoot'])$('#'+id).classList.remove('on');cardAskDone();
  rig.classList.remove('down');pr.classList.remove('busy','on');box.classList.remove('feeding');
  for(const x of [sw,pr])x.getAnimations().forEach(a=>a.cancel());
  sw.style.transform='';
  fillCard();CardFX.setup();
  if(reduce){$('#look').classList.remove('on');putPhoto();show('s-card');rig.classList.add('down');cardEnd();SND.felt('reward');return;}
  const H=rig.offsetHeight,slit=Math.round(-.14*H),hide=slit-H-4;
  rig.style.setProperty('--slit',slit+'px');box.classList.add('feeding');pr.classList.add('on');
  sw.animate([{transform:`translateY(${hide}px)`}],{fill:'forwards'});
  putPhoto();show('s-card');
  if(from&&state.look){flyToSlit(from,slit-39);await sleep(1000);}else{$('#look').classList.remove('on');await sleep(560);}
  guard(r);pr.classList.add('busy');
  let y=hide;
  const go=async(to,ms=300)=>{await sw.animate([{transform:`translateY(${y}px)`},{transform:`translateY(${to}px)`}],{duration:ms,easing:'cubic-bezier(.25,.75,.3,1)',fill:'forwards'}).finished;y=to;};
  for(const f of [.36,.72]){SND.felt('feed');await go(hide+(slit-hide)*f);guard(r);await sleep(150);guard(r);}
  // 반쯤 나오면 멈춘다: 내가 아래로 당기거나 눌러 꺼낸다(보고만 있는 연출로 끝나지 않게)
  pr.classList.remove('busy');cardAsk('카드를 아래로 당겨 꺼내세요','학생증 꺼내기');
  const base=y;
  await new Promise(res=>CardFX.onPull({
    move(dy){const v=Math.max(0,Math.min(slit-base,dy*.75));sw.getAnimations().forEach(a=>a.cancel());sw.style.transform=`translateY(${base+v}px)`;y=base+v;},
    end(dy,tap){if(tap||dy>26){res();return true;}
      const at=y;sw.getAnimations().forEach(a=>a.cancel());sw.style.transform='';y=base;sw.animate([{transform:`translateY(${at}px)`},{transform:`translateY(${base}px)`}],{...SP.def,fill:'forwards'});return false;}
  }));guard(r);
  cardAskDone();sw.getAnimations().forEach(a=>a.cancel());sw.style.transform='';
  SND.felt('page');await go(slit,170);guard(r);
  // 틈에서 빠지면 집어 들어 내 쪽으로 가져온다 · 프린터는 뒤로 물러난다
  box.classList.remove('feeding');SND.felt('eject');
  pr.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-18px) scale(.97)'}],{duration:480,delay:80,easing:'cubic-bezier(.4,0,.6,1)',fill:'forwards'});
  sw.animate([{transform:`translateY(${slit}px)`,easing:'cubic-bezier(.3,.6,.4,1)'},{transform:`translateY(${Math.round(slit*.35)}px) scale(1.06) rotate(-1.2deg)`,offset:.38,easing:SP.def.easing},{transform:'none'}],{duration:760,fill:'forwards'});
  setTimeout(()=>rig.classList.add('down'),260);
  await sleep(420);guard(r);
  CardFX.live(true);CardFX.kick(-40,110);SND.felt('reward');SND.sfx('pix_sparkle',.45);
  await sleep(150);guard(r);pr.classList.remove('on');cardEnd();   // 제목은 프린터가 다 물러난 뒤에
}
// 카메라 칸의 사진이 작아지며 프린터 윗틈 위에 섰다가 틈 안으로 미끄러져 들어간다(틈 높이에서 잘라 들어가 보이게)
function flyToSlit(from,yIn){
  const l=state.look,a=$('#app').getBoundingClientRect(),b=$('#cardRig').getBoundingClientRect(),sy=b.top-a.top+yIn,cx=b.left-a.left+b.width/2;
  const s=b.width*.36/from.width,w=from.width*s,h=from.height*s,tx=cx-w/2-from.left,ty=sy-h-from.top;
  $('#look').classList.remove('on');
  const fly=document.createElement('div');fly.className='lk-fly';Object.assign(fly.style,px(from),{transformOrigin:'0 0'});
  const pic=new Image();pic.alt='';pic.src=l.src;Object.assign(pic.style,px(l.view||lookRects.cover(l,from.width,from.height)));fly.append(pic);$('#app').append(fly);
  const anim=fly.animate([
    {transform:'translate(0,0) scale(1)',borderRadius:'22px',clipPath:'inset(0 0 0 0)',easing:'cubic-bezier(.4,0,.2,1)'},
    {transform:`translate(${tx}px,${ty}px) scale(${s})`,borderRadius:`${(10/s).toFixed(1)}px`,clipPath:'inset(0 0 0 0)',offset:.62,easing:'cubic-bezier(.55,0,.85,.55)'},
    {transform:`translate(${tx}px,${ty+h}px) scale(${s})`,borderRadius:`${(10/s).toFixed(1)}px`,clipPath:'inset(0 0 100% 0)'}
  ],{duration:900,fill:'forwards'});
  setTimeout(()=>SND.sfx('pix_whoosh_short',.35),420);
  const end=()=>fly.remove();anim.finished.then(end,end);
}

let rolling=false;
$('#toPath').onclick=()=>{if(rolling)return;const viewing=$('#s-card').classList.contains('view');CardFX.stop();if(state.replayOf){const a=state.replayOf;state.replayOf=null;loadState(a);}SND.sfx('pix_whoosh_short',.5);buildRoad();show('s-path');if(viewing){$('#s-card').classList.remove('view');const r=$('#road');r.scrollTop=roadRest(r);momMaybe();return;}rolling=true;setTimeout(()=>{rolling=false;},2700);rollRoad();};
// 5화 최종 심사에 붙은 뒤(door)에는 꿈 바꾸기가 닫힌다. 누르면 고르는 화면 대신 「시즌 2에서 다시 고를 수 있어요」를 보인다(그룹 합류 설계 3-8).
function dreamLocked(){const n=$('#dreamLock');if(!n)return;n.textContent=L(꿈잠김글);n.hidden=false;requestAnimationFrame(()=>n.classList.add('on'));}
$('#changeDream').onclick=()=>{if(꿈바꾸기닫힘(held())){dreamLocked();return;}fillLazy('data-dream-src');unpick();$('#s-dream').classList.add('change');show('s-dream');};
$('#meBadge').onclick=()=>openCardView();

/* ══ 내 길 ══ */
const ROAD=[
  {t:'1화 · 개강 첫날',b:'학생 식당에서 길 묻기',goal:'위치 묻기'},
  {t:'2화 · 동아리 박람회',b:'동갑 친구와 말 놓기',goal:'반말로 바꾸기'},
  {dream:0,goal:'자기소개 하기',exam:1},
  {t:'3화 · 첫 당번',b:'동아리 카페에서 주문 받기',goal:'부탁하기',town:true},
  {t:'4화 · 아픈 날',b:'시험 전날, 병원에 가기',goal:'아픈 곳 말하기'},
  {dream:1,goal:'일정 맞추기',exam:2},
  {dream:2,goal:'의견 말하기'},
  {t:'5화 · 봄 축제',b:'고향 음식 부스 열고, 입구에서 표 확인하기',goal:'내 나라 설명하기'},
  {t:'6화 · 여름 MT',b:'소나기, 자전거, 숙소 앞 평상',goal:'제안하고 거절하기'},
  {shoot:true,goal:'경험 말하고 되묻기',exam:3},
  {t:'7화 · 가을',b:'사유서를 처음 쓰기',goal:'사정 설명하기'},
  {dream:3,goal:'격식 자리에서 나를 소개하기'},
  {dream:4,goal:'일정 변경 보고하기'},
  {t:'8화 · 가을 축제',b:'국제처에서 내 입으로 말하기',goal:'격식 있게 설득하기'},
  {dream:5,goal:'질문에 답하기'},
  {dream:6,goal:'무대 인사 3분',exam:4}
];
/* 꿈 장면과 오디션의 작은 사진: 장면마다 다른 자리를 보인다([너비 %, 자리, 다른 사진이면 그 이름]). 마지막은 촬영하는 날이다.
 * 아이돌은 데뷔 무대 사진과 꿈 바꾸기 사진에서, 배우는 촬영장 사진에서 고른다. 잠겨서 어두워진 64픽셀에서도 무엇인지 보이는 자리만 쓰고, 동그란 칸은 점만 가득한 자리를 피한다 */
const DOT_CROP={
  idol:{from:'idolGoal',at:[[376,'82% 33%'],[200,'89% 99%'],[376,'76% 22%'],[235,'7% 53%','idol'],[495,'49% 71%','idol'],[905,'79% 36%'],[200,'86% 64%','idol'],[362,'81% 31%','idol']]},
  actor:{from:'actor',at:[[190,'50% 55%'],[280,'30% 42%'],[240,'72% 60%'],[320,'50% 30%'],[220,'20% 70%'],[300,'78% 38%'],[170,'50% 50%'],[260,'40% 40%']]}
};
const dotArt=r=>{const {from,at}=DOT_CROP[state.dream],[size,spot,pic=from]=at[r.shoot?7:r.dream];return `background-image:url(${IMG[pic]});background-size:${size}%;background-position:${spot}`;};
/* 내 길에는 급 이름과 급 잠금을 두지 않는다(승급 오디션 설계 머리 12-13 줄, 내 4급 장 만들 것 6). 오디션은 이야기 장면으로 남는다.
 * 「지금 여기」와 잠김은 배열 위치가 아니라 칸의 차례로 정한다: 첫 화 칸(1화)이 지금 칸이고, 그 뒤 칸은 오디션까지 모두 잠긴다.
 * 3번째 오디션은 6화 뒤 촬영하는 날이고 두 꿈이 같은 한 판이다(그룹 합류 설계 3-4). */
function roadMarks(road){
  const here=road.findIndex(r=>typeof r?.t==='string'&&r.t.startsWith('1화 '));
  return road.map((r,i)=>({now:i===here,lock:here<0||i>here}));
}
const SHOOT_TITLE='촬영하는 날';
// 「내 길」의 이름도 모듈이 정한다: 합격 전 내 길, 5화 합격 뒤 아이돌 문 그룹 활동 일정, 배우 문 촬영 일정, ⑦ 합격 뒤 내 일정(그룹 합류 설계 3-7).
const ROAD_NAMES={'내 길':['내 길','내 길 보기','내 길로'],'그룹 활동 일정':['그룹 활동 일정','그룹 활동 일정 보기','그룹 활동 일정으로'],'촬영 일정':['촬영 일정','촬영 일정 보기','촬영 일정으로'],'내 일정':['내 일정','내 일정 보기','내 일정으로']};
function roadNames(){let n='내 길';try{n=내길이름(held());}catch{}return ROAD_NAMES[n]||ROAD_NAMES['내 길'];}
function paintRoadName(){
  const [name,see,back]=roadNames().map(k=>L(k));
  $('#s-path')?.setAttribute('aria-label',name);
  if($('#toPath'))$('#toPath').textContent=see;
  for(const id of ['#backPath','#momBye'])if($(id))$(id).textContent=back;
  $('#fansBack')?.setAttribute('aria-label',back);
  const lock=$('#dreamLock');if(lock&&!lock.hidden)lock.textContent=L(꿈잠김글);   // 잠김 안내가 떠 있을 때 화면 언어를 바꿔도 따라간다
}
const LOCK_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
function examCard(r,D,locked){
  const title=r.shoot?L(SHOOT_TITLE):L(D.scenes[r.dream]);
  const soon=r.exam===1&&r.soon!=='';   // 2화가 아직 없어 첫 오디션도 곧 열린다 — 잠긴 채로 보인다. 2화를 열면 paintEp2가 글을 갈아 준다(빈 글이면 줄을 뺀다)
  return `<div class="exam${locked?' locked':''}"><div class="ex-card"><span class="ph" style="${dotArt(r)}"></span><span class="ex-txt"><small>${L('오디션')}</small><b>${title}</b><em>${L(r.goal)}</em>${soon?`<span class="town">${L(r.soon||'곧 열려요')}</span>`:''}</span></div></div>`;
}
// 내 길 머리의 내 사진. 내 사진이 아직 없으면(현상 중 · 지움) 이름 첫 글자로 둔다.
function paintBadge(){
  const b=$('#meBadge'),face=state.look&&(!state.look.mine||PHOTO.url)?state.look:null;
  b.classList.toggle('face',!!face);
  b.innerHTML=face?faceTile(face,44,44,.66):state.name&&/[가-힣]/.test(state.name[0])?`<span style="font-size:19px;font-weight:680;color:#fff">${esc(state.name[0])}</span>`:`<svg viewBox="0 0 24 24"><use href="#${state.dream==='actor'?'seat':'stick'}"/></svg>`;
}
// 길의 한 칸. side는 글이 놓이는 쪽(짝수면 오른쪽), tail은 칸 글 끝에 붙는 줄이다.
function roadNode(r,D,{now,lock},side,tail='',extra=''){
  const cls=['node',side%2?'l':'r'];
  if(r.dream!=null)cls.push('dn');if(now)cls.push('now');if(lock)cls.push('locked');if(extra)cls.push(extra);
  const title=r.dream!=null?L('꿈 장면'):L(r.t),body=r.dream!=null?L(D.scenes[r.dream]):L(r.b);
  const dot=r.dream!=null?`<span class="dot" style="${dotArt(r)}"></span>`:`<span class="dot">${now?L('지금'):L('{n}화',{n:(r.t.match(/^(\d+)화/)||[])[1]})}</span>`;
  return `<div class="${cls.join(' ')}"><span class="txt"><small>${now?`<span class="nw here">${L('지금 여기')}</span>`:''}<span class="nw">${title}</span></small><b>${body}</b><span class="tags"><em>${L(r.goal)}</em>${tail}</span></span>${dot}</div>`;
}
const townLine=ko=>`<span class="town">${L(ko)}</span>`,doneTag=ko=>`<span class="done-tag">${L(ko)}</span>`;
// 싱크타운을 처음 듣는 학생도 무엇이 열리는지 알게 이름 밑에 한 줄 풀어 준다(12-17 맹검 390이 「싱크타운이 열려요」를 이해 못 함으로 짚었다)
const townOpen=()=>`${townLine('싱크타운이 열려요')}<span class="town-sub">${L('걸으며 말하는 마을')}</span>`;
// 맨 아래 단추 묶음. 2화를 열 수 있는 학생의 큰 단추는 2화이고, 학교로 가기와 1화 다시 하기는 그 아래 작은 단추다(장 261215-LIFE-seoul-drama-ep2-play).
// 3화를 시작하거나 이어 할 수 있으면 지금 할 화인 3화가 큰 단추다(장 261217-LIFE-seoul-drama-ep3-play). 2화를 다시 하던 판은 2화 칸의 단추로 잇는다.
// 4화부터도 같다: 시작하거나 이어 할 수 있는 가장 뒤의 화가 큰 단추다(장 261219-LIFE-seoul-drama-ep4-5-play). later는 LATER 차례의 칸 값들이다.
function roadStart(cell=null,cell3=null,later=[]){
  const home=()=>L(HOST?.school?.()?'학교로 가기':HOST?.front?.()?'오늘 마무리하기':'우리 동네로'),again=`<button class="back-btn" id="startEp" type="button">${L('1화 다시 하기')}</button>`;
  for(const [c,id,ep,go,scene] of [...LATER.map((e,k)=>[later[k],`startEp${e.n}`,`${e.n}화`,`${e.n}화 시작`,c=>laterScene(e,c)]).reverse(),[cell3,'startEp3','3화','3화 시작',ep3Scene]])if(c?.state==='start'||c?.state==='continue'){
    const at=c.state==='continue'?scene(c):'';
    return `<button class="go-btn" id="${id}" type="button">${L(at?'이어 하기':go)}</button>${at?`<p>${L(ep)} · ${L(at)}</p>`:''}<button class="back-btn" id="goHome" type="button">${home()}</button>${again}`;
  }
  if(cell?.state==='start'||cell?.state==='continue'){
    const at=cell.state==='continue'?ep2Scene(cell):'';
    return `<button class="go-btn" id="startEp2" type="button">${L(at?'이어 하기':'2화 시작')}</button>${at?`<p>${L('2화')} · ${L(at)}</p>`:''}<button class="back-btn" id="goHome" type="button">${home()}</button>${again}`;
  }
  return episodeDone()||ep2Opens(cell)?`<button class="go-btn" id="goHome" type="button">${home()}</button>${again}`:`<button class="go-btn" id="startEp" type="button">${L('1화 시작')}</button><p>${L('한 장면 5분 남짓 · 상대가 먼저 말을 걸어요')}</p>${HOST?.front?.()&&clubWanted()?'':`<button class="back-btn" id="goHome" type="button">${L(HOST?.front?.()?'오늘은 여기까지':'우리 동네 먼저 둘러보기')}</button>`}`;
}
let startShown='';
function buildRoad(){
  const D=DREAM[state.dream];
  paintRoadName();const lockNote=$('#dreamLock');if(lockNote){lockNote.hidden=true;lockNote.classList.remove('on');}
  $('#lightNum').textContent=litCount();$('#lightIcon').setAttribute('href',state.dream==='actor'?'#seat':'#stick');paintFans();
  $('#dreamChip').textContent=L(D.chip);$('#whoName').textContent=state.name||L('유학생');
  paintBadge();
  // 내 사진 주소는 5분이면 만료된다 — 4분 넘게 지났으면(1화를 하고 돌아옴 등) 새 주소를 받아 머리를 다시 그린다
  if(state.look?.mine&&HOST?.photo&&Date.now()-photoAt>240000)void askPhoto(0);
  let side=0;const rows=[],marks=roadMarks(ROAD);
  ROAD.forEach((r,i)=>{
    const {now,lock}=marks[i];
    if(r.exam){rows.push(examCard(r,D,lock));return;}
    const soon=r.t&&r.t.startsWith('2화');
    rows.push(roadNode(r,D,{now,lock},side++,`${soon?townLine('곧 열려요'):''}${r.town?townOpen():''}${now&&episodeDone()?doneTag('1화 끝'):''}`));
  });
  $('#road').innerHTML=`<div class="goal"><img src="${IMG[state.dream+'Goal']}" alt=""><div class="goal-copy"><i>${L(D.goalEn)}</i><b>${L(D.goal)}</b><span>${L(D.goalSub)}</span><span class="lock">${LOCK_SVG}${L('8화를 마치면 열려요')}</span>${keep4Line()}</div></div>`
    +`<div class="steps">${rows.reverse().join('')}</div>`
    +`<div class="start">${startShown=roadStart()}</div>`;
  const k4=$('#keep4Line');if(k4)k4.onclick=openKeep4;
  $('#startEp').onclick=playScene;const goHome=$('#goHome');if(goHome)goHome.onclick=leave;else clubCall({lang:LANG,felt:k=>SND.felt(k),calm:()=>reduce,leave});   // 동아리장 알림(club-call.mjs, 11-24)
  $('#road').classList.toggle('calm',!!state.ringShown);state.ringShown=true;
  paintEp2();
}
/* ══ 내 길의 2화 칸(장 261215-LIFE-seoul-drama-ep2-play 「누가 언제 2화를 여나」) ══
 * 열림 표의 답은 부모 창의 HOST.ep2.cell() 하나만 쓰고 틀은 따로 셈하지 않는다(synk-world-app/season1-host.mjs). 값은 {state, scene, reason}이다.
 * 스위치가 닫혀 있거나 통로가 없으면 null이고, 그때 내 길과 객석은 위에서 그린 1화까지의 모양 그대로다. */
const EP2='s1e02',EP2_LOADING=Object.freeze({state:'wait',scene:null,reason:'불러오는중'});
const EP2_SCENES=['밥 먹었어요?','동아리 박람회','1차 오디션','잘못 보낸 톡','한 번 더'];
// ep2Shown: 지금 그려 둔 값, ep2Busy: 학생이 「다시 불러오기」를 눌러 기다리는 중
let ep2Shown=null,ep2Busy=false;
const ep2Cell=()=>{try{return HOST?.ep2?.cell?.()||null;}catch{return null;}};
const ep2Now=()=>ep2Busy?{...EP2_LOADING,busy:true}:ep2Cell();
const ep2Opens=c=>['start','continue','done'].includes(c?.state);
// 기다리는 동안 그린 단추와, 기다림이 끝났는데 기록이 아직 불러오는 중인 줄은 값이 같아도 다르게 그렸으므로 busy까지 견준다
const ep2Same=(a,b)=>a?.state===b?.state&&a?.scene===b?.scene&&a?.reason===b?.reason&&!!a?.busy===!!b?.busy;
const ep2Scene=c=>EP2_SCENES[c.scene-1]||EP2_SCENES[0];
// 칸 아래의 줄(note)과 단추(go). 단추가 없는 값은 누를 것이 없는 때다.
function ep2Words(c){
  if(c.state==='start')return {go:'2화 시작'};
  if(c.state==='continue')return {go:'이어 하기',at:ep2Scene(c)};
  if(c.state==='done')return {done:'2화 끝',go:'다시 하기'};
  if(c.state==='saved')return {go:'저장된 내 길에서 이어 보기'};
  if(c.state==='login')return {go:'로그인하면 2화가 이어져요'};
  if(c.state==='locked')return {note:'1화를 마치면 열려요'};
  if(c.reason==='고를것있음')return {go:'이어 갈 기록을 골라 주세요'};
  if(c.reason==='읽지못함')return {note:'내 진도를 불러오지 못했어요',go:'다시 불러오기'};
  return ep2Busy?{go:'내 진도를 불러오고 있어요'}:{note:'내 진도를 불러오고 있어요'};
}
/* ══ 내 길의 3화 칸(장 261217-LIFE-seoul-drama-ep3-play 「누가 언제 3화를 여나」) ══
 * 답은 부모 창의 HOST.ep3.cell() 하나만 쓴다. 3화 스위치가 닫혀 있거나 3화를 모르는 옛 다리면 null이고, 그때 3화 칸은 2화 때 모양(곧 열려요, 싱크타운이 열려요) 그대로다.
 * 기록은 하나라 「다시 불러오기」를 기다리는 동안(ep2Busy)은 두 칸이 함께 기다린다. 저장하지 않는 판, 고를 것, 읽지 못함은 2화 칸과 같은 글과 단추다. */
const EP3='s1e03';
const EP3_SCENES=['첫 당번','사장님 나오셨습니다','냉장고 포스트잇','빈 연습실','한 번 더'];
let ep3Shown=null;
const ep3Cell=()=>{try{return HOST?.ep3?.cell?.()||null;}catch{return null;}};
const ep3Now=()=>{const c=ep3Cell();return c&&ep2Busy?{...EP2_LOADING,busy:true}:c;};
const ep3Scene=c=>EP3_SCENES[c.scene-1]||EP3_SCENES[0];
// 손님의 3화 칸은 지금처럼 「곧 열려요」이고(2화부터 로그인이 필요하다), 2화를 마치지 않은 계정은 「2화를 마치면 열려요」다. 둘 다 누를 것이 없다.
function ep3Words(c){
  if(c.state==='locked')return {note:c.reason==='손님'?'곧 열려요':'2화를 마치면 열려요'};
  if(c.state==='start')return {go:'3화 시작'};
  if(c.state==='continue')return {go:'이어 하기',at:ep3Scene(c)};
  if(c.state==='done')return {done:'3화 끝',go:'다시 하기'};
  return ep2Words(c);
}
/* ══ 내 길의 4화부터의 칸(장 261219-LIFE-seoul-drama-ep4-5-play, 장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」) ══
 * 3화 칸과 같다. 답은 HOST.ep4.cell(), HOST.ep5.cell() …이고, 그 화의 스위치가 닫혔거나 그 화를 모르는 옛 다리면 null이라 그 칸은 지금 모양 그대로다.
 * 앞 화를 마치지 않은 계정의 4화 칸은 「3화를 마치면 열려요」다. 5화부터의 칸은 앞 화가 열렸을 때만 「{앞 화}를 마치면 열려요」이고, 그 전에는 손님처럼 「곧 열려요」다.
 * 화를 더 열 때는 이 표에 한 줄을 더하고 strings.mjs에 그 화의 글을 넣는다. 장면 이름은 그 화 강의 자료의 장면 이름과 같은 글이다(seoul-ep45-road.test.mjs가 대조한다). */
const EP4='s1e04',EP5='s1e05',EP6='s1e06',EP7='s1e07',EP8='s1e08';
const EP4_SCENES=['열','병원','2차 오디션','밤 연습실과 3시 14분','만두와 명단','한 번 더'];
const EP5_SCENES=['노래방','최종 심사','두 「연기」','고향 음식 부스','공연장 입구','국제처 전화','그날 밤의 방','한 번 더'];
const EP6_SCENES=['첫 연습','답장은 「ㅇㅇ」','바다, 그리고 카페 문','그날 밤의 방','촬영 전','옥상, 첫 빈 줄','옥상, 진짜 이유','한 번 더'];
const EP7_SCENES=['아침 전화와 저녁 자리','바뀐 일정','한 번만 더','세 번 빠지면','연습실 문 앞, 그리고 사유서','바보야','문 닫은 식당','한 번 더'];
const EP8_SCENES=['국제처','철거 유예','발표','출연자 입구와 인터뷰','한 번에','맨 앞 가운데 자리','무대 인사, 통역 없이','같이 먹자','한 번 더'];
// title과 what은 장면 카드의 제목과 밑글(처음이면 길 칸의 글)이다
const LATER=[
  {ep:EP4,n:4,scenes:EP4_SCENES,title:'아픈 날',what:'시험 전날, 병원에 가기'},
  {ep:EP5,n:5,scenes:EP5_SCENES,title:'봄 축제',what:'고향 음식 부스 열고, 입구에서 표 확인하기'},
  {ep:EP6,n:6,scenes:EP6_SCENES,title:'여름 MT',what:'소나기, 자전거, 숙소 앞 평상'},
  {ep:EP7,n:7,scenes:EP7_SCENES,title:'가을',what:'사유서를 처음 쓰기'},
  {ep:EP8,n:8,scenes:EP8_SCENES,title:'가을 축제',what:'국제처에서 내 입으로 말하기'},
];
let laterShown=LATER.map(()=>null);   // 지금 그려 둔 값(표의 차례)
const laterOf=ep=>LATER.find(e=>e.ep===ep)??null;
const laterCell=e=>{try{return HOST?.[`ep${e.n}`]?.cell?.()||null;}catch{return null;}};
const laterNow=e=>{const c=laterCell(e);return c&&ep2Busy?{...EP2_LOADING,busy:true}:c;};
const laterScene=(e,c)=>e.scenes[c.scene-1]||e.scenes[0];
// before: 앞 화의 칸 값(4화는 보지 않는다)
function laterWords(e,c,before=null){
  if(c.state==='locked')return {note:c.reason!=='손님'&&(e.n===4||ep2Opens(before))?`${e.n-1}화를 마치면 열려요`:'곧 열려요'};
  if(c.state==='start')return {go:`${e.n}화 시작`};
  if(c.state==='continue')return {go:'이어 하기',at:laterScene(e,c)};
  if(c.state==='done')return {done:`${e.n}화 끝`,go:'다시 하기'};
  return ep2Words(c);
}
// 칸 끝의 줄(끝 표시, 알림 줄, 칸의 단추). 단추는 「내 길」 말이 줄 끝에서 갈라지지 않게 묶는다.
function stepTail(w,id){
  return `${w.done?doneTag(w.done):''}${w.note?townLine(w.note):''}${w.go?`<button class="ep2-go" id="${id}" type="button"${ep2Busy?' aria-disabled="true"':''}>${L(w.go).replace(/내 길\S*/,'<span class="nw">$&</span>')}${w.at?`<small>${L(w.at)}</small>`:''}</button>`:''}`;
}
// 그려 둔 길 위에 2화부터의 화 때문에 달라지는 칸만 갈아 끼운다: 1화, 2화, 첫 오디션, 3화, 4화부터의 칸과 맨 아래 단추 묶음.
function paintEp2(){
  const cell=ep2Now(),steps=$('#road .steps');ep2Shown=cell;if(!cell||!steps)return;
  const cell3=ep3Now();ep3Shown=cell3;
  const later=laterShown=LATER.map(laterNow),says=LATER.map((e,k)=>later[k]&&laterWords(e,later[k],later[k-1])),spotOf=n=>ROAD.findIndex(r=>r.t?.startsWith(`${n}화 `));
  const top=later.reduce((last,c,k)=>ep2Opens(c)?k:last,-1),exam2=ROAD.findIndex(r=>r.exam===2),final=ROAD.findIndex(r=>r.dream===2),shoot=ROAD.findIndex(r=>r.shoot),dinner=ROAD.findIndex(r=>r.dream===3),moved=ROAD.findIndex(r=>r.dream===4),interview=ROAD.findIndex(r=>r.dream===5),greeting=ROAD.findIndex(r=>r.dream===6);   // top: 열린 가장 뒤의 화(표의 자리, 없으면 -1)
  const openFrom=n=>LATER.some((e,k)=>e.n>=n&&ep2Opens(later[k])),been=(n,scene)=>{const k=LATER.findIndex(e=>e.n===n),c=later[k];return !!state.best[LATER[k].ep]||c?.state==='done'||c?.again===true||(c?.state==='continue'&&c.scene>scene);};
  const D=DREAM[state.dream],open=ep2Opens(cell),open3=ep2Opens(cell3),marks=roadMarks(ROAD),say=ep2Words(cell),say3=cell3&&ep3Words(cell3),spots=[...steps.children].reverse();
  const first=ROAD.findIndex(r=>r.t?.startsWith('1화 ')),two=ROAD.findIndex(r=>r.t?.startsWith('2화 ')),three=ROAD.findIndex(r=>r.t?.startsWith('3화 ')),exam=ROAD.findIndex(r=>r.exam===1);
  if(open){marks[first]={now:false,lock:false};marks[two]={now:true,lock:false};}else if(say.go)marks[two]={now:false,lock:false};
  // 3화를 시작하거나 이어 하거나 마쳤으면 지금 칸은 3화다. 2화 칸은 「2화 끝」과 「다시 하기」를 그대로 둔다
  if(open3){marks[first]={now:false,lock:false};marks[two]={now:false,lock:false};marks[three]={now:true,lock:false};}else if(say3?.go)marks[three]={now:false,lock:false};
  // 4화부터도 같다. 지금 칸은 시작하거나 이어 하거나 마친 가장 뒤의 화 하나이고, 그 아래 칸은 잠기지 않는다
  if(top>=0)for(const i of [first,two,three])marks[i]={now:false,lock:false};
  LATER.forEach((e,k)=>{if(k<=top)marks[spotOf(e.n)]={now:k===top,lock:false};else if(says[k]?.go)marks[spotOf(e.n)]={now:false,lock:false};});
  const side=i=>ROAD.slice(0,i).filter(r=>!r.exam).length,put=(i,html)=>{spots[i].outerHTML=html;};
  put(first,roadNode(ROAD[first],D,marks[first],side(first),open||episodeDone()?doneTag('1화 끝'):''));
  put(two,roadNode(ROAD[two],D,marks[two],side(two),stepTail(say,'ep2Go'),'ep2'));
  // 첫 오디션은 2화의 셋째 장면이다. 이번 판에서 거기를 지났거나 3화가 열렸으면 만나자는 말을 거둔다.
  const met=cell.state==='done'||(cell.state==='continue'&&cell.scene>3)||open3||top>=0;
  put(exam,examCard({...ROAD[exam],soon:met?'':'2화에서 만나요'},D,!met));
  // 3화가 열리면 3화 칸의 「싱크타운이 열려요」를 내리고 화의 상태만 보인다. 3화를 마쳤으면 4화 칸이 「곧 열려요」다
  put(three,roadNode(ROAD[three],D,marks[three],side(three),say3?stepTail(say3,'ep3Go'):townLine('곧 열려요')+(ROAD[three].town?townOpen():''),say3?'ep3':''));
  // 다시 그릴 때 지난 답의 「곧 열려요」가 남지 않게 4화부터의 칸도 늘 갈아 끼운다(앞 화를 마치지 않았으면 처음 그린 모양과 같다)
  // 그 화의 다리가 있으면 그 칸은 화의 상태를 보인다. 앞 화를 마쳤는데 그 화의 다리가 없으면 「곧 열려요」다(표의 다음 화 칸도 같다)
  LATER.forEach((e,k)=>{const i=spotOf(e.n),before=k?later[k-1]:cell3;put(i,roadNode(ROAD[i],D,marks[i],side(i),says[k]?stepTail(says[k],`ep${e.n}Go`):before?.state==='done'?townLine('곧 열려요'):'',says[k]?`ep${e.n}`:''));});
  {const i=spotOf(LATER.at(-1).n+1);if(i>=0)put(i,roadNode(ROAD[i],D,marks[i],side(i),later.at(-1)?.state==='done'?townLine('곧 열려요'):''));}
  // 2차 오디션은 4화의 셋째 장면이다. 이번 판에서 거기를 지났거나 5화가 열렸으면 그 칸도 잠기지 않는다. 최종 심사 칸은 5화가 열리면 지금 칸 아래라 잠기지 않는다
  // 촬영하는 날은 6화의 뒤 부분(다섯째 장면부터)이다. 거기에 들어섰거나 7화가 열렸으면 잠기지 않는다
  put(exam2,examCard(ROAD[exam2],D,!(been(4,3)||openFrom(5))));
  put(final,roadNode(ROAD[final],D,{now:false,lock:!openFrom(5)},side(final)));
  put(shoot,examCard(ROAD[shoot],D,!(been(6,4)||openFrom(7))));
  // 7화의 꿈 장면 둘은 첫째 장면(저녁 자리)과 둘째 장면(바뀐 일정)이다. 그 장면을 지났거나 8화가 열렸으면 잠기지 않는다
  put(dinner,roadNode(ROAD[dinner],D,{now:false,lock:!(been(7,1)||openFrom(8))},side(dinner)));
  put(moved,roadNode(ROAD[moved],D,{now:false,lock:!(been(7,2)||openFrom(8))},side(moved)));
  // 8화의 꿈 장면 둘은 넷째 장면(인터뷰)과 일곱째 장면(무대 인사)이다
  put(interview,roadNode(ROAD[interview],D,{now:false,lock:!been(8,4)},side(interview)));
  put(greeting,examCard(ROAD[greeting],D,!been(8,7)));
  const go=$('#ep2Go');if(go){go.onclick=()=>void ep2Press();$('#road .ep2 .dot').onclick=()=>go.click();}
  const go3=$('#ep3Go');if(go3){go3.onclick=()=>void ep2Press(EP3);$('#road .ep3 .dot').onclick=()=>go3.click();}
  for(const e of LATER){const goN=$(`#ep${e.n}Go`);if(goN){goN.onclick=()=>void ep2Press(e.ep);$(`#road .ep${e.n} .dot`).onclick=()=>goN.click();}}
  // 맨 아래 묶음은 글이 달라질 때만 바꾼다(동아리장 알림이 1화 단추에 걸려 있다 — club-call.mjs)
  const html=roadStart(cell,cell3,later);if(html===startShown)return;
  $('#road .start').innerHTML=startShown=html;
  const go2=$('#startEp2'),start3=$('#startEp3'),home=$('#goHome');if(go2)go2.onclick=()=>void ep2Press();if(start3)start3.onclick=()=>void ep2Press(EP3);
  for(const e of LATER){const start=$(`#startEp${e.n}`);if(start)start.onclick=()=>void ep2Press(e.ep);}if(home)home.onclick=leave;$('#startEp').onclick=playScene;
}
// 부모 창이 「기록의 상태가 바뀌었다」고 알렸다(__seoulFrame.refresh): 값이 달라졌을 때만 2화 칸을 다시 그리고, 보던 자리와 자판 초점은 그대로 둔다.
function ep2Refresh(){
  const road=$('#road');if(!road.querySelector('.steps')||ep2Same(ep2Shown,ep2Now())&&ep2Same(ep3Shown,ep3Now())&&LATER.every((e,k)=>ep2Same(laterShown[k],laterNow(e))))return;
  const held=road.contains(document.activeElement)?document.activeElement.id:'',top=road.scrollTop,rest=road.scrollHeight-top,still=!roadLeft;
  // 굴러 내려가는 중이면 멈출 자리만 새 칸 높이로 다시 고른다(굴림이 그 자리로 간다). 멈춘 자리 그대로면 다시 고른 자리로 옮기고,
  // 움직였으면 2화 칸이 보이거나 그 아래를 볼 때는 바닥에서, 그보다 위를 볼 때는 위에서 잰 자리를 지킨다
  const low=(road.querySelector('.ep2')?.getBoundingClientRect().top??0)<road.getBoundingClientRect().bottom;
  paintEp2();if(roadRolling)roadRest(road);else road.scrollTop=still?roadRest(road):low?road.scrollHeight-rest:top;
  // 사라진 단추의 초점은 같은 화의 남은 단추로 먼저 넘긴다
  const n=(/^(?:ep|startEp)(\d)/.exec(held)||[])[1]||'2',near=[`#ep${n}Go`,`#startEp${n}`,...[2,3,...LATER.map(e=>e.n)].flatMap(k=>[`#ep${k}Go`,`#startEp${k}`])];
  if(held&&!road.contains(document.activeElement))['#'+held,...near,'#goHome','#startEp'].map(id=>$(id)).find(Boolean)?.focus({preventScroll:true});
}
// 누르는 순간 칸 값을 다시 묻는다. 그사이 기록이 달라졌으면 움직이지 않고 지금 답을 보인다(여는 세 값끼리는 그대로 연다). ep가 3화나 그 뒤면 그 화 칸의 일이다.
async function ep2Press(ep=EP2){
  if(ep2Busy||playing||leaving2)return;
  const e=laterOf(ep),[bridge,read,shown,play]=e?[HOST?.[`ep${e.n}`],()=>laterCell(e),laterShown[LATER.indexOf(e)],cell=>playLater(ep,cell)]:ep===EP3?[HOST?.ep3,ep3Cell,ep3Shown,playEp3]:[HOST?.ep2,ep2Cell,ep2Shown,playEp2];
  const cell=read(),kind=c=>ep2Opens(c)?'open':`${c?.state}/${c?.reason}`;
  if(!cell||kind(cell)!==kind(shown)){ep2Refresh();return;}
  if(cell.reason==='불러오는중'){ep2Refresh();return;}   // 기록을 불러오는 중에는 누를 것이 없다(남은 단추를 눌러도 다시 불러오지 않는다)
  if(ep2Opens(cell))return play(cell);
  // 저장된 내 길: 부모 창이 이 틀을 닫고 저장된 기록으로 새 틀을 연다. 「학교로 가기」와 달리 서울행을 마친 것으로 적지 않는다.
  if(cell.state==='saved'){let gone=false;try{gone=bridge.saved()===true;}catch{}if(gone){leaving2=true;SND.stopAll(.5);}return;}
  if(cell.state==='login'){try{bridge.login();}catch{}return;}
  if(cell.reason==='고를것있음'){let shown=false;try{shown=bridge.choose()===true;}catch{}if(shown)return;}
  // 읽지 못했거나, 다른 창에서 이미 골라 고를 것이 없다: 다시 불러온 뒤 그 답을 보인다
  ep2Busy=true;ep2Refresh();
  try{await bridge.recheck();}catch{}
  ep2Busy=false;ep2Refresh();
}
function leave(){if(leaving2)return;leaving2=true;SND.stopAll(.5);save({stage:'left'});HOST?.leave?.();}
// 목표 칸 아래 「내 4급」 줄(내 4급 장 만들 것 6, 체계 설계 5-5). 셸 다리가 keep4를 줄 때만 보인다 — 다리가 없는 창이나 학교를 열 수 없는 계정이면 숨는다.
// 「학교로 가기」(leave)와 달리 서울행을 마친 것으로 적지 않는다(stage:'left'를 쓰지 않는다). 학교를 여는 일은 다리가 한다.
function keep4Line(){return typeof HOST?.keep4==='function'?`<button class="keep4-line" id="keep4Line" type="button"><span>${L('내 4급')}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`:'';}
function openKeep4(){if(leaving2)return;const open=HOST?.keep4;if(typeof open!=='function')return;leaving2=true;let ok=false;try{ok=open()!==false;}catch{}if(ok)SND.stopAll(.5);else leaving2=false;}
let leaving2=false;
// 길이 멈출 자리. 맨 아래가 기본이고, 위 가장자리 흐림(style.css .road의 16px)에 글 줄이나 칸이 걸려 반쯤 보이면
// 조금 올리거나(맨 아래 글이 바닥에서 12px 안쪽에 남는 만큼까지), 길과 시작 칸 사이를 96px까지 벌려 길만 조금 올려서
// (시작 단추는 바닥 자리에 그대로 둔다) 아무것도 걸리지 않는 가장 가까운 자리에 둔다. 3화가 열려 칸이 높아지면 그런 자리가 없는 화면이 있다.
// 그때는 아래 네 칸의 사이(26px)를 22px, 18px로 좁혀 맨 위 칸이 다 보이는지 보고, 그래도 없으면 맨 위 칸이 통째로 숨도록 180px까지 벌린다. 끝내 없으면 첫 셈에서 걸린 몫이 가장 적은 자리다.
let restAt=NaN,restSize='',roadLeft=true;   // 멈출 자리, 그 자리를 고른 때의 길 크기, 학생이 그 자리를 떠났나(아직 멈춘 적이 없을 때도 떠난 것으로 본다)
const roadSize=r=>`${r.scrollHeight}/${r.clientHeight}`;
function roadRest(r){restAt=restSpot(r);restSize=roadSize(r);roadLeft=false;return restAt;}
const REST=[['',96],['22px',96],['18px',96],['',180]];   // [아래 네 칸의 사이(비우면 26px 그대로), 시작 칸을 벌릴 한도]
function restSpot(r){
  // 로그인, 기록 고르기, 다시 불러오기, 저장된 내 길은 그 칸의 단추로만 할 수 있다(맨 아래 묶음에 없다). 그때는 칸을 숨기는 마지막 셈을 하지 않는다
  const own=[ep2Shown,ep3Shown,...laterShown].some(c=>['login','saved','wait'].includes(c?.state));
  let spot;for(const how of own?REST.slice(0,-1):REST){spot=restTry(r,...how);if(!spot[1])return spot[0];}
  return restTry(r,...REST[0])[0];
}
function restTry(r,gap,room){
  const foot=r.querySelector('.start');if(foot)foot.style.paddingTop='';   // 바깥 여백은 위 칸의 여백과 겹쳐 사라지니 안쪽 여백으로 벌린다
  r.style.setProperty('--snug',gap);   // 비우면 지워진다(style.css의 26px)
  const max=Math.max(0,r.scrollHeight-r.clientHeight);if(!max)return [0,0];
  const FADE=16,o=r.getBoundingClientRect().top-r.scrollTop;
  // [위, 아래, 시작 칸 안인가]. 시작 칸을 벌리면(at>max) 그 안의 단추도 벌린 만큼 함께 내려간다
  const box=[...r.querySelectorAll('.goal,.txt>:not(.tags),.tags>*,.dot,.ex-card,.start>*')].map(e=>{const b=e.getBoundingClientRect();return b.height?[b.top-o,b.bottom-o,e.parentElement===foot]:null;}).filter(Boolean);
  if(!box.length)return [max,0];
  const least=Math.max(0,Math.max(...box.map(b=>b[1]))+12-r.clientHeight);
  // 걸린 몫: 칸마다 숨기려면 내려야 할 만큼과 다 보이려면 올려야 할 만큼 가운데 작은 쪽. 맨 위 4px에 남은 글자 밑동도 점선처럼 비치니 끝까지 숨은 것만 숨은 것으로 본다
  const cut=at=>{const c=box.reduce((s,[a0,b0,inFoot])=>{const d=inFoot?Math.max(0,at-max):0,a=a0+d,b=b0+d;return s+(a<at+FADE&&b>at?Math.min(b-at,at+FADE-a):0);},0);return c<=2?0:c;};
  // 후보는 칸마다 숨는 자리와 다 보이는 자리, 그리고 움직일 수 있는 범위의 두 끝이다(칸의 자리가 범위 밖이면 끝이 가장 덜 걸린다)
  const hi=foot?max+room:max;   // 첫 한도 96px: 3화 칸의 싱크타운 풀이 줄만큼 더 벌려야 360x796에서 걸리지 않는 자리가 나온다(12-17)
  const [at,left]=[max,least,hi,...box.flatMap(([a,b])=>[Math.floor(a-FADE),Math.ceil(b)])].filter(t=>t>=least&&t<=hi)
    .map(t=>[t,cut(t)]).sort((x,y)=>x[1]-y[1]||Math.abs(x[0]-max)-Math.abs(y[0]-max))[0]||[max,0];
  if(at>max)foot.style.paddingTop=`${at-max}px`;
  return [at,left];
}
// 꿈 바꾸기에서 돌아오면 길을 새로 그린다. 벌려 둔 시작 칸도 새로 그려져 길이 짧아지니 멈출 자리는 늘 다시 고르고,
// 멈춘 자리에 있었으면 그 자리로, 움직였으면 보던 자리로 돌아간다.
function roadBack(){const r=$('#road'),top=r.scrollTop,left=roadLeft;buildRoad();show('s-path');roadRest(r);r.scrollTop=left?top:restAt;roadLeft=left;}
// 멈춘 뒤에 창 크기나 방향이 바뀌거나 글꼴이 늦게 들어와 줄 높이가 달라지면 멈출 자리를 다시 고른다. 학생이 움직인 뒤에는 그대로 둔다.
// 길 크기가 멈출 자리를 고른 때와 다르면 판정하지 않는다. 길이 짧아지면 자리가 저절로 당겨지고, 길어진 뒤에는 옛 자리 곁을 지나는 것만으로 멈춘 것이 되기 때문이다.
function roadAgain(){const r=$('#road');if(roadRolling)roadRest(r);else if(!roadLeft)r.scrollTop=roadRest(r);}
$('#road').addEventListener('scroll',()=>{const r=$('#road');if(roadSize(r)===restSize)roadLeft=Math.abs(r.scrollTop-restAt)>=2;},{passive:true});
if(typeof ResizeObserver==='function')new ResizeObserver(roadAgain).observe($('#road'));
document.fonts?.addEventListener?.('loadingdone',roadAgain);
// 굴러 내려가는 중에 2화 칸이 다시 그려지면(ep2Refresh) 멈출 자리(restAt)가 바뀌니, 굴림은 장마다 그때의 멈출 자리로 간다.
// 굴림을 다시 시작하면 앞 굴림은 그 자리에서 멈춘다.
let roadRoll=0,roadRolling=false;
function rollRoad(){
  const r=$('#road'),run=++roadRoll;r.scrollTop=0;if(reduce){roadRolling=false;r.scrollTop=roadRest(r);return;}
  roadRolling=true;
  setTimeout(()=>{if(run!==roadRoll)return;roadRest(r);const t0=performance.now(),dur=2100;
    (function f(t){if(run!==roadRoll)return;const k=Math.min(1,(t-t0)/dur),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;r.scrollTop=restAt*e;
      if(k<1)requestAnimationFrame(f);else{roadRolling=false;SND.felt('select');}})(t0);},400);
}

/* ══ 장면 → 객석 ══
 * 실제 1화는 시범판 틀 하나(식당 장면 → 테이크 2 → 새 상황 → 오늘 기록)다. 시범판을 끊을 수 없으니 카드 → 틀 → 회 끝 객석 한 번으로 잇고,
 * 객석은 세 박자로 켠다(장면에서 말한 줄 · 테이크 2 · 새 상황). 불빛은 실제로 말한 줄만 센다. 설계 6절. */
let playing=false;
const EP='s1e01';
// 장면 기록은 {id,at}로 쓰지만, 학교 다리(world-school-entry.mjs sceneId)처럼 문자열 id도 1화 끝으로 센다 — 학교의 엄마 쪽지 단추와 판정이 어긋나지 않게.
const episodeDone=()=>state.scenes.some(s=>(typeof s==='string'?s:s?.id)===EP+'.wrap');
const SCENE_TEXT='학생 식당에서 선배에게<br>도서관 가는 길을 물어요';
// 장면 카드의 머리 글 셋. data-l도 함께 바꿔 화면 언어를 바꿔도 같은 화로 남는다.
function sceneHead(no,ep,title){const s=$('#s-scene');s.querySelector('.ep').textContent=no;for(const [q,ko] of [['.lab',ep],['b',title]]){const el=s.querySelector(q);el.dataset.l=ko;el.textContent=L(ko);}}
function playScene(){
  if(playing)return;playing=true;cineLoad();
  Promise.resolve(HOST?.prepareEpisode?.()??{status:'ok'}).then(async got=>{
    if(got?.status!=='ok'){playing=false;return;}   // 로그인 판이 떠 있다. 돌아오면 내 길에서 다시 누른다
    SND.stop('bgm_campus',1.2);SND.stop('amb_campus',1.2);
    /* 첫 판만 카드 밑으로 식당 소리와 이모의 빠른 말 한 줄이 지나간다 — 자막도 해설도 없다(시즌 1 이야기 지도 규칙 2). 소리는 움직임이 아니라 동작 줄이기에서도 같은 시간을 준다. */
    const imo=!state.scenes.length,sc=$('#s-scene');
    sceneHead('01','1화','개강 첫날');$('#sceneWhat').innerHTML=L(SCENE_TEXT);sc.style.setProperty('--fill',imo?'4.6s':'1.9s');SND.sfx('pix_impact_bass_1',.45);show('s-scene');
    if(imo){SND.play('amb_canteen',{vol:.95,fade:.5,bus:'amb'});setTimeout(()=>SND.sfx('sfx_imo',.7),900);setTimeout(()=>SND.stop('amb_canteen',.7),4400);}
    await sleep(imo?5000:(reduce?600:2300));
    SND.stopAll(.3);
    let out=null;try{out=await HOST.openEpisode({onScene:s=>noteScene(s)});}catch{out=null;}
    playing=false;
    if(out?.status==='wrap')crowdScene(out.lines||{});else backToRoad();
  },()=>{playing=false;});
}
// 2화(로그인한 계정만): 장면과 저장은 재생기와 부모 창이 맡고, 여기서는 장면 카드를 보인 뒤 열고 끝나면 객석을 잇는다. 장면 이름을 이 기록(scenes)에 더하지 않는다.
async function playEp2(cell){
  if(playing)return;playing=true;cineLoad();
  SND.stop('bgm_campus',1.2);SND.stop('amb_campus',1.2);
  // 둘째 장면의 이름은 이 화의 제목과 같아서, 그때는 「이어 하기」만 둔다
  sceneHead('02','2화','동아리 박람회');$('#sceneWhat').textContent=L(cell.state!=='continue'?'동갑 친구와 말 놓기':cell.scene===2?'이어 하기':ep2Scene(cell));
  $('#s-scene').style.setProperty('--fill','1.9s');SND.sfx('pix_impact_bass_1',.45);show('s-scene');
  await sleep(reduce?600:2300);
  SND.stopAll(.3);
  let out=null;try{out=await HOST.openEpisode({ep:EP2});}catch{out=null;}
  playing=false;
  if(out?.status==='wrap')crowdScene(out.lines||{},EP2);else backToRoad();
}
// 3화(장 261217-LIFE-seoul-drama-ep3-play): 2화와 같다. 첫 장면의 이름이 이 화의 제목과 같아서, 그때는 「이어 하기」만 둔다.
async function playEp3(cell){
  if(playing)return;playing=true;cineLoad();
  SND.stop('bgm_campus',1.2);SND.stop('amb_campus',1.2);
  sceneHead('03','3화','첫 당번');$('#sceneWhat').textContent=L(cell.state!=='continue'?'동아리 카페에서 주문 받기':cell.scene===1?'이어 하기':ep3Scene(cell));
  $('#s-scene').style.setProperty('--fill','1.9s');SND.sfx('pix_impact_bass_1',.45);show('s-scene');
  await sleep(reduce?600:2300);
  SND.stopAll(.3);
  let out=null;try{out=await HOST.openEpisode({ep:EP3});}catch{out=null;}
  playing=false;
  if(out?.status==='wrap')crowdScene(out.lines||{},EP3);else backToRoad();
}
// 4화부터(장 261219-LIFE-seoul-drama-ep4-5-play): 3화와 같다. 장면 카드의 밑글은 처음이면 길 칸의 글, 이어 하면 멈춘 장면 이름이다.
async function playLater(ep,cell){
  if(playing)return;playing=true;cineLoad();
  const e=laterOf(ep);
  SND.stop('bgm_campus',1.2);SND.stop('amb_campus',1.2);
  sceneHead(`0${e.n}`,`${e.n}화`,e.title);$('#sceneWhat').textContent=L(cell.state!=='continue'?e.what:laterScene(e,cell));
  $('#s-scene').style.setProperty('--fill','1.9s');SND.sfx('pix_impact_bass_1',.45);show('s-scene');
  await sleep(reduce?600:2300);
  SND.stopAll(.3);
  let out=null;try{out=await HOST.openEpisode({ep});}catch{out=null;}
  playing=false;
  // 8화는 화 안에 내 객석과 보상이 있다. 1화의 객석을 다시 부르지 않고 말한 줄만 내 팬에 더한 뒤 내 길로 돌아간다
  if(out?.status!=='wrap')return backToRoad();
  if(ep!==EP8)return void crowdScene(out.lines||{},ep);
  // 8화를 마치면 내 길의 이름이 「내 일정」이 된다(진도 기록 내길이름). 틀을 열 때 실은 앞 기록(held)에는 8화 마침이 없어, 이 판 안에서만 맞춰 둔다(저장하지 않는다. 계정의 마침은 재생기와 부모 창이 적는다)
  const h=held();state.held={...h,epDone:{...(h.epDone&&typeof h.epDone==='object'?h.epDone:{}),[EP8]:h.epDone?.[EP8]??Date.now()}};
  seatFans(out.lines||{},ep);backToRoad();
}
// 장면 기록은 1화 장면 id(s1e01.로 시작)만 받는다 — 2화~8화와 승급 오디션은 진도 기록(drama/s1/진도기록.mjs)에 적고, 여기에 줄을 더해 1화 마침을 밀어내지 않는다(그룹 합류 설계 4절).
function noteScene(s){if(typeof s?.id!=='string'||!s.id.startsWith(EP+'.')||state.scenes.some(x=>x.id===s.id&&s.id!==EP+'.wrap'))return;state.scenes=[...state.scenes,{id:s.id,at:Date.now(),...(s.lines!=null?{lines:s.lines}:{})}].slice(-200);save({scenes:state.scenes});}
function backToRoad(){SND.play('bgm_campus',{vol:.45,fade:1.5});SND.play('amb_campus',{vol:.6,fade:1.5,bus:'amb'});buildRoad();show('s-path');const r=$('#road');r.scrollTop=roadRest(r);momMaybe();}
let crowdRun=0;
// 이번 회까지 켜진 자리: 사람은 말한 줄 수만큼, 친구는 테이크 2 · 새 상황을 한 판에 한 마리(지어내지 않는다).
// 2화는 1화 사람들 다음 자리부터 이어 앉는다. 친구는 셋뿐이라 2화의 한 번 더가 셋째 친구이고, 마지막 두 줄은 사람 한 자리다.
// 3화는 남은 친구 자리가 없어 말한 줄, 한 번 더, 처음 보는 말이 모두 사람 자리다(장 261217-LIFE-seoul-drama-ep3-play). 4화부터도 3화 다음 자리부터 같은 꼴로 앉는다.
const NO_FANS=Object.freeze({n:0,t2:false,tr:false});
const litPeople=all=>(all[EP]||NO_FANS).n+(all[EP2]||NO_FANS).n+(all[EP2]?.tr?1:0)+[EP3,...LATER.map(e=>e.ep)].reduce((sum,ep)=>{const c=all[ep]||NO_FANS;return sum+c.n+(c.t2?1:0)+(c.tr?1:0);},0);
const litSeats=(H,all)=>{const a=all[EP]||NO_FANS,b=all[EP2]||NO_FANS,F=H.data.friendSeats;return [...H.data.people.slice(0,litPeople(all)),...(a.t2?[F[0]]:[]),...(a.tr?[F[1]]:[]),...(b.t2?[F[2]]:[])];};
const litCount=(all=state.best)=>Object.values(all).reduce((s,b)=>s+b.n+(b.t2?1:0)+(b.tr?1:0),0);
// 객석과 내 팬 화면의 다음 무대. 2화를 학생에게 열기 전에는 지금 글 그대로고, 2화를 마치면 길의 차례로 그다음 오디션이다.
function nextStage(){
  const cell=ep2Cell();if(!cell)return {scene:0,when:L('2화 다음')};
  // 3화가 열린 학생은 첫 오디션을 이미 지났다(2화를 다시 하는 중이거나 2화 객석을 보지 못하고 닫았어도 길과 같은 말을 한다)
  if(!state.best[EP2]&&cell.state!=='done'&&!ep2Opens(ep3Cell()))return {scene:0,when:L('2화에서')};
  // 4화의 2차 오디션(셋째 장면)을 지났거나 5화가 열렸으면 최종 심사, 5화의 최종 심사(둘째 장면)를 지났으면 촬영하는 날이다(장 261219-LIFE-seoul-drama-ep4-5-play).
  // 6화의 촬영하는 날(일곱째 장면까지)을 지났거나 7화가 열렸으면 7화의 저녁 자리, 그 자리를 지났으면 바뀐 일정, 그것도 지났으면 8화의 인터뷰, 무대 인사다(장 261220-LIFE-seoul-drama-ep6-8-play). 무대 인사까지 지나면 다음 무대가 없어 null이다.
  // 이 기기에서 그 화의 객석을 봤으면 지난 것이다. 촬영하는 날은 꿈 장면 표에 없어 7로 부른다(dotArt와 같다)
  const past=(ep,scene)=>{const c=laterCell(laterOf(ep));return !!state.best[ep]||c?.state==='done'||c?.again===true||(c?.state==='continue'&&c.scene>scene);};
  const dream=n=>ROAD.findIndex(r=>r.dream===n);
  if(past(EP8,7))return null;
  const at=past(EP8,4)?dream(6):past(EP7,2)?dream(5):past(EP7,1)?dream(4):past(EP6,7)||ep2Opens(laterCell(laterOf(EP7)))?dream(3):past(EP5,2)||ep2Opens(laterCell(laterOf(EP6)))?ROAD.findIndex(r=>r.shoot):past(EP4,3)||ep2Opens(laterCell(laterOf(EP5)))?ROAD.findIndex(r=>r.dream===2):ROAD.findIndex(r=>r.dream===1),before=ROAD.slice(0,at).filter(r=>r.t).pop();
  return {scene:ROAD[at].shoot?7:ROAD[at].dream,when:L('{n}화 다음',{n:before.t.match(/^(\d+)화/)[1]})};
}
const stageName=stage=>stage.scene===7?SHOOT_TITLE:DREAM[state.dream].scenes[stage.scene];
// 그 화에서 말한 줄을 내 팬에 더해 적는다(줄지 않는다)
function seatFans({n=0,t2=false,tr=false}={},ep=EP){
  const was=state.best[ep]||NO_FANS,next={n:Math.max(was.n,Math.max(0,Math.min(HALLS[state.dream].data.people.length,n))),t2:was.t2||!!t2,tr:was.tr||!!tr};
  state.best={...state.best,[ep]:next};state.lights=litCount();save({best:state.best,lights:state.lights});return next;
}
async function crowdScene({n=0,t2=false,tr=false}={},ep=EP){
  const D=DREAM[state.dream],run=++crowdRun,H=HALLS[state.dream],second=ep===EP2,third=ep===EP3||!!laterOf(ep),later=second||third,before=state.best,prev=before[ep]||null,first=!prev&&!later;
  const was=prev||NO_FANS,next=seatFans({n,t2,tr},ep);
  const stage=nextStage();$('#s-crowd .next').hidden=!stage;if(stage){$('#nextWhat').textContent=L('{x}까지',{x:L(stageName(stage))});$('#nextLeft').textContent=stage.when;}
  $('#goalLine').textContent=L('목표까지 늘어나요',{goal:L(D.goal)});
  $('#crowdWhy').textContent=state.dream==='actor'?L('말한 줄마다 내 팬이 한 사람씩 자리에 앉아요.'):L('말한 줄마다 내 팬의 불빛이 하나씩 켜져요.');
  const plus=$('#plus'),count=$('#crowdCount'),foot=$('#crowdFoot'),lab=$('#crowdLab');
  plus.classList.remove('on');plus.textContent='';foot.classList.remove('on');ccReset();show('s-crowd');
  SND.play('bgm_anthem',{at:ANTHEM_DROP[0]-1.2,vol:.4,fade:1.2});SND.muffle('bgm_anthem',false,3,{from:true});
  ambient(IMG[state.dream==='actor'?'theaterBase':'arenaBase']);
  const P=H.data.people,F=H.data.friendSeats,come=P.slice(litPeople(before),litPeople(state.best)),end=laterOf(ep)?`${laterOf(ep).n}화 끝`:{[EP2]:'2화 끝',[EP3]:'3화 끝'}[ep]||'1화 끝';
  // 첫 판은 세 박자(장면에서 말한 줄 → 테이크 2 → 처음 보는 말). 다시 할 때는 늘어난 만큼 한 번에 — 못 건너뛰는 반복 연출을 만들지 않는다. 2화와 3화는 한 번에 앉는다.
  const beats=(first
    ?[{lab:'1화 · 식당 장면 끝',seats:come},{lab:'1화 · 한 번 더',seats:next.t2?[F[0]]:[]},{lab:'1화 · 처음 보는 말',seats:next.tr?[F[1]]:[]}]
    :[{lab:end,seats:[...come,...(!third&&next.t2&&!was.t2?[F[second?2:0]]:[]),...(!later&&next.tr&&!was.tr?[F[1]]:[])]}]).filter(b=>b.seats.length);
  const total=litCount();
  if(!beats.length){
    lab.textContent=L(end);count.textContent=total?L('팬 {n}명',{n:total}):L('오늘은 들어 본 날이에요');
    drawCinema(litSeats(H,state.best),[]);foot.classList.add('on');return;
  }
  let shown=litSeats(H,before),said=litCount(before),opening=true;
  for(const b of beats){
    if(run!==crowdRun)return;
    said+=b.seats.length;lab.textContent=L(b.lab);plus.textContent='+'+b.seats.length;void plus.offsetWidth;count.textContent=L('팬 {n}명',{n:said});
    // 열 자리까지는 한 사람씩 0.65초, 그보다 많으면 모두 6.5초 안에 앉게 간격을 줄인다
    const gap=Math.min(650,Math.round(6500/b.seats.length));
    plus.classList.remove('on');drawCinema(shown,b.seats,!opening,gap);opening=false;shown=[...shown,...b.seats];
    const hasFriend=b.seats.some(s=>F.includes(s));
    await sleep(reduce?300:900+b.seats.length*gap+(hasFriend?1500:500));
  }
  if(run!==crowdRun)return;
  foot.classList.add('on');
  if(later)return;   // 커튼콜의 문장은 1화의 것이다(fans.mjs). 2화부터는 자리만 앉는다
  // 커튼콜(팬설계.md 12-1 · 12-2): 이번 판 값으로, 문장이 있는 팬만 말한다
  const says=curtainSay({was:prev,run:{n:Math.min(H.data.people.length,Math.max(0,n)),t2:!!t2,tr:!!tr},next}).filter(x=>fanLine('ko',x.why));
  if(says.length)curtain(says,run);
}
$('#s-crowd').addEventListener('click',e=>{if(e.target.closest('button'))return;if(CC.on){ccNext();return;}$('#crowdFoot').classList.add('on');});
function drawCrowd(before,gain,keep,gap=650){
  if(!keep)crowdStop();
  // 그린 객석 뒤의 바닥. 배우는 시사회 사진을 깐다. 아이돌은 파일을 쓰지 않고 빈 공연장의 옅은 빛만 CSS로 둔다(객석 그림을 못 받은 판이라 같은 파일에 또 기대면 함께 빈다)
  const floor=$('#crowdStage');if(state.dream==='idol')floor.removeAttribute('src');else floor.src=IMG.actorGoal;
  const c=$('#crowd'),x=c.getContext('2d'),d=devicePixelRatio;c.width=c.offsetWidth*d;c.height=c.offsetHeight*d;
  const W=c.width,H=c.height,col=getComputedStyle(document.body).getPropertyValue('--dream').trim();
  const seats=[],rows=10;
  for(let r=0;r<rows;r++){const k=r/(rows-1),y=H*(.56+.4*Math.pow(k,1.3)),sz=(6+k*30)*d,n=Math.round(W/(sz*1.15));
    for(let i=0;i<n;i++)seats.push({x:(i+.5+(r%2?.45:0))*W/n+(Math.random()-.5)*sz*.7,y:y+(Math.random()-.5)*sz*.5,s:sz,row:r,lit:0,tgt:0,ph:Math.random()*6.28});}
  const pri=r=>r<=5?5-r:20+r,order=seats.slice().sort((a,b)=>(pri(a.row)-pri(b.row))||Math.abs(a.x-W/2)-Math.abs(b.x-W/2));
  before=Math.min(before,Math.max(0,seats.length-gain));
  order.slice(0,before).forEach(s=>s.lit=s.tgt=1);
  const fresh=order.slice(before,before+gain);
  function frame(t){
    x.clearRect(0,0,W,H);
    const fl=x.createLinearGradient(0,H*.5,0,H);fl.addColorStop(0,'rgba(0,0,0,0)');fl.addColorStop(.25,hexA(col,.10));fl.addColorStop(1,hexA(col,.04));x.fillStyle=fl;x.fillRect(0,H*.5,W,H*.5);
    for(const s of seats){
      s.lit+=(s.tgt-s.lit)*.1;
      const hx=s.x+s.s*.32+(s.lit>.5&&!reduce?Math.sin(t/520+s.ph)*s.s*.18:0),hy=s.y-s.s*1.5;
      if(s.lit>.03){
        x.strokeStyle=`rgba(220,226,240,${.5*s.lit})`;x.lineWidth=Math.max(1,s.s*.09);x.beginPath();x.moveTo(s.x+s.s*.32,s.y+s.s*.2);x.lineTo(hx,hy+s.s*.35);x.stroke();
        const R=s.s*2.6,gl=x.createRadialGradient(hx,hy,0,hx,hy,R);
        gl.addColorStop(0,`rgba(255,255,255,${s.lit})`);gl.addColorStop(.16,hexA(col,.9*s.lit));gl.addColorStop(.5,hexA(col,.2*s.lit));gl.addColorStop(1,hexA(col,0));
        x.fillStyle=gl;x.beginPath();x.arc(hx,hy,R,0,7);x.fill();
        x.fillStyle=`rgba(255,255,255,${s.lit})`;x.beginPath();x.ellipse(hx,hy,s.s*.24,s.s*.34,0,0,7);x.fill();
      }
      const px=s.x,py=s.y;
      x.fillStyle='#010207';x.beginPath();x.arc(px,py+s.s*.2,s.s*.5,0,7);x.fill();
      x.beginPath();x.ellipse(px,py+s.s*1.15,s.s*1.0,s.s*.62,0,0,7);x.fill();
      x.strokeStyle=hexA(col,s.row>=rows-2?.16:0);x.lineWidth=Math.max(1,s.s*.06);
      x.beginPath();x.arc(px,py+s.s*.2,s.s*.5,Math.PI*1.15,Math.PI*1.85);x.stroke();
      x.beginPath();x.ellipse(px,py+s.s*1.15,s.s*1.0,s.s*.62,0,Math.PI*1.1,Math.PI*1.3);x.stroke();
      x.beginPath();x.ellipse(px,py+s.s*1.15,s.s*1.0,s.s*.62,0,Math.PI*1.7,Math.PI*1.9);x.stroke();
    }
    window.__crowd=requestAnimationFrame(frame);
  }
  cancelAnimationFrame(window.__crowd);window.__crowd=requestAnimationFrame(frame);
  fresh.forEach((s,i)=>crowdLater(()=>{s.tgt=1;$('#plus').classList.add('on');SND.felt('ok');if(i===0)SND.sfx('sfx_crowd',.3);},reduce?0:900+i*gap));
}
/* 객석 보상 공통: 늦게 오는 타이머를 모아 두었다가 화면을 떠날 때 함께 끊는다 — 안 그러면 숨은 화면에서 박수 · 진동이 난다 */
let crowdTimers=[];
function crowdLater(fn,ms){crowdTimers.push(setTimeout(fn,ms));}
function crowdStop(){crowdTimers.forEach(clearTimeout);crowdTimers=[];cancelAnimationFrame(window.__crowd);}
// 돌리거나 크기가 바뀌면 캔버스를 다시 잰다(새로 켜지는 움직임 없이 지금 수만큼)
addEventListener('resize',()=>{const fans=$('#s-fans').classList.contains('on');if(!fans&&!$('#s-crowd').classList.contains('on'))return;clearTimeout(window.__crowdRs);
  window.__crowdRs=setTimeout(()=>{if(fans){fansSpot(fansAt);return;}if(document.body.classList.contains('no-cine'))drawCrowd(state.lights,0,true);if(CC.on&&CC.i>=0)ccSpot(CC.says[CC.i].fan);},150);});

/* 1화 끝 보상: 실사 객석(12판 배우 상영관 · 14판 아이돌 콘서트 — 11-03 유호님 「관객석이 너무 AI 같다 — 디자인 사이트 참고해서 제대로」, 11-04 「아이돌도 바꿔 줘」).
 * 배우: 무대에서 본 시사회 상영관(스크린 빛만 닿는 객석 — Sugimoto 「Theaters」, 화면 쪽에서 본 관객 — Eyerman의 LIFE 사진). 말한 줄마다 빈 좌석에 한 사람씩 앉는다.
 * 아이돌: 무대에서 본 어두운 콘서트장. 말한 줄마다 팬 한 사람의 응원봉이 켜지고 그 불빛에 얼굴이 드러난다.
 * 꺼진 판 위에, 같은 자리를 채워 다시 구운 그림에서 오려 둔 조각을 차례대로 제자리에 그린다(앞줄 가운데부터, 앞사람이 뒷사람을 가리면 앞사람 먼저).
 * 다 차면 먼 줄까지 함께 찬다.
 * 세 친구(노야 · 몽글 · 유주, 11-04 유호님 「사람 사이에 껴서」. 퇴역한 둘의 자리는 12-17에 노야와 유주가 이었다): 첫 보상은 사람만, 두 번째 · 세 번째 보상에 한 마리씩 사람 크기로 끼고, 처음 앉을 때 속마음 한 줄 — 나중 화에서 되부를 씨앗이다.
 * 캔버스는 그림 해상도 그대로 두고 CSS object-fit으로 맞춘다 — 돌리거나 크기가 바뀌어도 다시 그릴 필요가 없다. */
// 사람 자리와 친구 자리를 나눈다. 객석에 앉는 차례는 crowdScene이 정한다(친구는 박자에 묶는다 — 결정 11-04).
function seatOrder(S){const items=S.seats.concat([S.rest]),friendSeats=S.friends.map(i=>items[i]);return {...S,people:items.filter(x=>!friendSeats.includes(x)),friendSeats};}
const HALLS={
  actor:{data:seatOrder(THEATER),base:'theaterBase',seats:'theaterSeats',sit:true,sfx:['sfx_applause',.4]},
  idol:{data:seatOrder(ARENA),base:'arenaBase',seats:'arenaSeats',sit:false,sfx:['sfx_crowd',.3]}
};
const FRIEND_LINES=['…잠깐, 쟤 누구지?','…또 있네?','…쟤들, 내 팬인가?'];
/* 맨 앞 가운데는 채우지 않는다(자리 자료에 없다). 8화에 내가 엄마의 휴대폰 자리로 고르고, 8화 뒤 「엄마는 밥 먹었어?」 다음에 켜진다. 그때까지 아무도 말로 안 꺼낸다(시즌 1 이야기 지도 규칙 6) */
const cinePics={};
// 그림이 안 풀리면 null로 끝난다(거부를 남기지 않는다) — 다음 장면에서 다시 풀어 본다
function cineLoad(k=state.dream){
  const H=HALLS[k];
  if(!cinePics[k])cinePics[k]=Promise.all([IMG[H.base],IMG[H.seats]].map(src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src;})))
    .catch(()=>{cinePics[k]=null;return null;});
  return cinePics[k];
}
function drawCinema(seated,freshSeats,keep,gap=650){
  if(!keep)crowdStop();$('#crowdStage').removeAttribute('src');document.body.classList.remove('no-cine');
  const H=HALLS[state.dream],S=H.data,cv=$('#cinema'),x=cv.getContext('2d'),aside=$('#crowdAside'),gain=freshSeats.length;
  if(cv.width!==S.w||cv.height!==S.h){cv.width=S.w;cv.height=S.h;}
  const sat=seated.map(s=>({s,t0:-1e9})),fresh=freshSeats;
  // 이번 보상에 처음 앉는 친구가 있으면 발판과 함께 속마음 한 줄
  const fr=S.friendSeats.some(s=>fresh.includes(s))?Math.min(S.friendSeats.filter(s=>seated.includes(s)&&!fresh.includes(s)).length,FRIEND_LINES.length-1):-1;aside.textContent=fr>=0?FRIEND_LINES[fr]:'';$('#crowdAsideSub').textContent=fr>=0?sub(FRIEND_LINES[fr]):'';aside.hidden=fr<0;
  // 화면에 들어올 때마다 천천히 다가가는 움직임을 처음부터(동작 줄이기면 CSS가 끈다)
  if(!keep){cv.style.animation='none';void cv.offsetWidth;cv.style.animation='';}
  let pics=null;
  // 앉는 사람은 1.1초에 걸쳐 나타나며 몸높이의 4%만큼 내려앉고, 응원봉은 켜지는 순간 잠깐 더 밝다.
  // 먼 줄부터 가까운 줄로 그린다(조각의 아래 끝 기준) — 다른 판에서 온 친구도 앞사람이 덮게
  function paint(t){
    const [base,at]=pics;x.globalAlpha=1;x.drawImage(base,0,0);let moving=false;
    for(const p of sat.slice().sort((a,b)=>a.s[1]+a.s[3]-b.s[1]-b.s[3])){
      const k=reduce?1:Math.min(1,Math.max(0,(t-p.t0)/1100)),e=1-Math.pow(1-k,3);if(k<1)moving=true;
      const [X,Y,w,h,ax,ay]=p.s;x.globalAlpha=e;x.drawImage(at,ax,ay,w,h,X,H.sit?Y-(1-e)*h*.04:Y,w,h);
      if(!H.sit&&k<.45){x.globalCompositeOperation='lighter';x.globalAlpha=(.45-k)*1.6;x.drawImage(at,ax,ay,w,h,X,Y,w,h);x.globalCompositeOperation='source-over';}
    }
    x.globalAlpha=1;
    // 비워 둔 자리에만 옅은 빛(그린 티가 안 나게 넓고 약하게)
    if(S.hole){const [hx,hy,hr]=S.hole,g=x.createRadialGradient(hx,hy,0,hx,hy,hr);g.addColorStop(0,'rgba(255,240,214,.16)');g.addColorStop(.5,'rgba(255,240,214,.05)');g.addColorStop(1,'rgba(255,240,214,0)');x.globalCompositeOperation='screen';x.fillStyle=g;x.fillRect(hx-hr,hy-hr,hr*2,hr*2);x.globalCompositeOperation='source-over';}
    return moving;
  }
  function frame(t){if(pics&&paint(t))window.__crowd=requestAnimationFrame(frame);}
  function kick(){cancelAnimationFrame(window.__crowd);window.__crowd=requestAnimationFrame(frame);}
  const dream=state.dream;
  cineLoad(dream).then(v=>{
    if(!$('#s-crowd').classList.contains('on')||state.dream!==dream)return;
    // 그림을 끝내 못 풀면 그린 응원봉 객석으로 대신한다(검은 화면에 「+2」만 남지 않게)
    if(!v){crowdStop();aside.hidden=true;$('#crowdAsideSub').textContent='';document.body.classList.add('no-cine');drawCrowd(seated.length,gain,false,gap);return;}
    // 그림이 늦게 풀려 이미 앉았어야 할 사람은 지금부터 앉힌다(늦은 만큼 연출이 사라지지 않게 —
    const now=performance.now();sat.forEach(p=>{if(p.t0>0&&p.t0<now)p.t0=now;});
    pics=v;kick();
  });
  for(let i=0;i<gain;i++)crowdLater(()=>{if(fresh[i]){sat.push({s:fresh[i],t0:performance.now()});kick();}$('#plus').classList.add('on');SND.felt('ok');if(i===0)SND.sfx(H.sfx[0],H.sfx[1]);},reduce?0:900+i*gap);
}
function hexA(h,a){const n=parseInt(h.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;}
$('#backPath').onclick=()=>{crowdRun++;crowdStop();ccReset();SND.stop('bgm_anthem',1);SND.play('bgm_campus',{vol:.45,fade:1.5});SND.play('amb_campus',{vol:.6,fade:1.5,bus:'amb'});SND.felt('page');buildRoad();show('s-path');const r=$('#road');r.scrollTop=roadRest(r);momMaybe();};
/* ══ 내 팬(팬설계.md 12절, 밤 7판) ══
 * 말하는 팬은 켜진 사람 자리에서만(fans.mjs), 문장은 Vellum이 지은 생성 파일(fan-lines.mjs)에서. 대사는 한국어 그대로 두고, 화면 언어가 한국어가
 * 아니면 아래 작은 줄에 그 언어의 같은 문장을 둔다(결정 10-19 「한 자리에는 한 언어」). 새 타이머는 모두 crowdLater로 걸고 crowdRun으로 멈춘다. */
// 객석 그림이 object-fit: cover로 놓인 상자에서 얼굴 네모의 가운데와 크기(상자의 offsetParent 기준 px)
function coverPoint(el,S,[fx,fy,fs],posY){const W=el.clientWidth,H=el.clientHeight,k=Math.max(W/S.w,H/S.h),dx=(W-S.w*k)/2,dy=(H-S.h*k)*posY;return {x:el.offsetLeft+dx+(fx+fs/2)*k,y:el.offsetTop+dy+(fy+fs/2)*k,r:fs*k};}
// 팬 얼굴: 바탕 그림 위에 그 사람의 자리 조각만 얹어 얼굴 네모를 자른다(테 없는 모서리 둥근 네모 — 설계 7절)
function paintFace(cv,dream,i,px){
  const H=HALLS[dream],f=FANS[dream][i],seat=H.data.people[i];if(!f||!seat)return;
  const d=Math.min(3,devicePixelRatio||1);cv.width=cv.height=Math.round(px*d);
  cineLoad(dream).then(v=>{if(!v)return;const [base,at]=v,[fx,fy,fs]=f.face,[X,Y,w,h,ax,ay]=seat,x=cv.getContext('2d'),k=cv.width/fs;
    x.clearRect(0,0,cv.width,cv.height);x.drawImage(base,fx,fy,fs,fs,0,0,cv.width,cv.height);
    const ix=Math.max(fx,X),iy=Math.max(fy,Y),ix2=Math.min(fx+fs,X+w),iy2=Math.min(fy+fs,Y+h);
    if(ix2>ix&&iy2>iy)x.drawImage(at,ax+ix-X,ay+iy-Y,ix2-ix,iy2-iy,(ix-fx)*k,(iy-fy)*k,(ix2-ix)*k,(iy2-iy)*k);
  });
}
// 내 길 머리의 「내 팬」: 켜진 사람 자리의 얼굴(최대 셋)과 팬 수. 얼굴이 없으면 지금 아이콘과 숫자만
function paintFans(){
  const box=$('#fanFaces'),k=faceCount({n:litPeople(state.best)}),dream=state.dream;
  box.replaceChildren(...Array.from({length:k},(_,i)=>{const c=document.createElement('canvas');c.className='ff';paintFace(c,dream,i,24);return c;}));
  box.hidden=!k;$('#fansBtn').setAttribute('aria-label',L('내 팬 {n}명 보기',{n:litCount()}));
}
// 팬 한마디 한 줄: 이름 · 역할, 한국어 대사(낱말마다 흐림에서 또렷하게 — 글은 한 번에 넣어 한 번만 읽힌다), 화면 언어의 뜻
function sayLine(who,say,mean,s,dream,quiet){
  const f=FANS[dream][s.fan],ko=fanLine('ko',s.why)||'';
  who.innerHTML=`<b>${esc(f.name)}</b> · ${esc(L(f.role))}`;
  say.innerHTML=ko.split(' ').map(w=>`<span class="w">${esc(w)}</span>`).join(' ');
  const m=LANG==='ko'?'':fanLine(LANG,s.why)||'';mean.textContent=m;mean.hidden=!m;
  if(!reduce&&!quiet)[...say.children].forEach((w,i)=>w.animate([{opacity:0,filter:'blur(8px)',transform:'translateY(8px)'},{opacity:1,filter:'blur(0)',transform:'none'}],{duration:420,delay:80+i*70,easing:'cubic-bezier(.23,1,.32,1)',fill:'both'}));
}
// 커튼콜: 표지(2초) → 팬 한 명씩. 누르면 다음 팬, 마지막 뒤에는 처음부터. 저절로 넘김은 5.2초, 동작 줄이기에서는 누를 때만
const CC={on:false,says:[],i:-1,run:0,tick:0};
function ccReset(){CC.on=false;CC.says=[];CC.i=-1;$('#cc').hidden=true;$('#ccCard').classList.remove('on');$('#ccDim').classList.remove('on');$('#s-crowd').classList.remove('cc-on','cc-zoom');$('#ccHint').hidden=true;}
function curtain(says,run){
  Object.assign(CC,{on:true,says,i:-1,run});
  $('#ccProg').innerHTML=says.map(()=>'<i><b></b></i>').join('');
  $('#ccWho').innerHTML='';$('#ccSay').innerHTML='';$('#ccMean').hidden=true;
  ccCopy();$('#cc').hidden=false;$('#s-crowd').classList.add('cc-on');$('#ccCard').classList.add('on');
  $('#ccHint').textContent=L('화면을 누르면 다음 팬');$('#ccHint').hidden=false;
  // 표지가 다 덮은 뒤(0.6초 페이드) 배우 판의 틀을 팬 쪽으로 바꾼다 — 바뀌는 순간이 보이지 않게
  crowdLater(()=>{if(run===crowdRun&&CC.on)$('#s-crowd').classList.add('cc-zoom');},reduce?0:650);
  crowdLater(()=>{if(run===crowdRun&&CC.on&&CC.i<0)ccGo(0);},2000);
}
function ccCopy(){
  $('#ccCardT').textContent=L('팬 {n}명이 봤어요',{n:litCount()});
  $('#ccCardS').textContent=CC.says.length>1?L('그중 {k}명이 한마디씩 남겼어요',{k:CC.says.length}):L('그중 한 명이 한마디 남겼어요');
}
function ccSpot(i){
  const dim=$('#ccDim'),cv=$('#cinema');
  if(document.body.classList.contains('no-cine')||!cv.clientWidth){dim.classList.remove('on');return;}
  const p=coverPoint(cv,HALLS[state.dream].data,FANS[state.dream][i].face,1);
  dim.style.setProperty('--sx',p.x+'px');dim.style.setProperty('--sy',p.y+'px');dim.style.setProperty('--sr',Math.max(60,p.r)+'px');dim.classList.add('on');
}
function ccGo(i,quiet){
  if(!CC.on||CC.run!==crowdRun||!CC.says[i])return;
  CC.i=i;CC.tick++;$('#ccCard').classList.remove('on');$('#s-crowd').classList.add('cc-zoom');
  const s=CC.says[i],last=i===CC.says.length-1;
  ccSpot(s.fan);sayLine($('#ccWho'),$('#ccSay'),$('#ccMean'),s,state.dream,quiet);
  [...$('#ccProg').children].forEach((el,k)=>{const b=el.firstChild;b.getAnimations().forEach(a=>a.cancel());b.style.transform=k<i||(k===i&&(reduce||last))?'scaleX(1)':'scaleX(0)';
    if(k===i&&!reduce&&!last)b.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:5200,easing:'linear',fill:'forwards'});});
  const hint=$('#ccHint'),solo=CC.says.length<2;hint.textContent=L(last?'화면을 누르면 처음부터':'화면을 누르면 다음 팬');
  // 팬이 한 명이면 안내 단추가 사라진다. 자판 초점이 그 단추에 있었으면 「내 길로」로 넘긴다
  if(solo&&document.activeElement===hint)$('#backPath').focus({preventScroll:true});hint.hidden=solo;
  if(!quiet)SND.sfx('pix_notification',.15);
  const run=CC.run,tick=CC.tick;if(!reduce&&!last)crowdLater(()=>{if(run===crowdRun&&CC.on&&CC.tick===tick)ccGo(i+1);},5200);
}
// 내 팬 화면: best 값으로. 켜진 사람 자리를 객석 그림에 그리고, 고른 팬에 빛을 둔다
let fanPick=0,fansAt=null;
function paintHall(cv,seated){
  const S=HALLS[state.dream].data,dream=state.dream;if(cv.width!==S.w||cv.height!==S.h){cv.width=S.w;cv.height=S.h;}
  return cineLoad(dream).then(v=>{if(!v||state.dream!==dream)return false;const [base,at]=v,x=cv.getContext('2d');x.drawImage(base,0,0);
    for(const p of seated.slice().sort((a,b)=>a[1]+a[3]-b[1]-b[3])){const [X,Y,w,h,ax,ay]=p;x.drawImage(at,ax,ay,w,h,X,Y,w,h);}return true;});
}
function fansSpot(i){
  const dim=$('#fansDim'),cv=$('#fansHall');if(i==null||!cv.clientWidth){dim.classList.remove('on');return;}
  const posY=parseFloat(getComputedStyle(cv).getPropertyValue('--py'))||.62;
  const p=coverPoint(cv,HALLS[state.dream].data,FANS[state.dream][i].face,posY);
  dim.style.setProperty('--sx',p.x+'px');dim.style.setProperty('--sy',p.y+'px');dim.style.setProperty('--sr',Math.max(60,p.r)+'px');dim.classList.add('on');
}
function renderFans(quiet=true){
  // 팬의 말은 한 화의 기록으로 짓는다(fans.mjs). 1화에서 말한 줄이 없으면 2화, 그다음 3화부터의 기록으로 말한다
  const dream=state.dream,b=[EP,EP2,EP3,...LATER.map(e=>e.ep)].map(ep=>state.best[ep]).find(x=>x?.n>0)||NO_FANS,lit=litCount(),says=bestSay(b).filter(x=>fanLine('ko',x.why)),stage=nextStage();
  {const r=$('#fansReplay'),k=episodeDone()?'1화 다시 하기':'1화 시작';r.dataset.l=k;r.textContent=L(k);}
  $('#fansT').textContent=L('팬 {n}명',{n:lit});$('.fans-goal').hidden=!stage;if(stage)$('#goalT').textContent=L('{x}까지',{x:L(stageName(stage))});   // 8화 무대 인사까지 지나면 다음 무대가 없다
  // 2화를 열었으면 「2화가 열리면」을 맞는 글로 바꾼다. 첫 오디션을 지난 뒤의 무대에는 팬 수를 정해 두지 않았으니 막대를 걷는다
  // 3화가 열렸으면 「3화가 열리면」 대신 3화에서 더 온다고 하고, 3화를 마쳤으면 4화를 기다린다(장 261217-LIFE-seoul-drama-ep3-play).
  // 이 기기에서 3화 객석을 본 적이 있으면(3화를 마친 것이다) 다시 하는 중이거나 기록을 불러오는 중이어도 4화를 기다린다
  // 4화부터도 같은 꼴이다: 마치지 않은 가장 앞 화가 열렸으면 그 화에서 더 오고, 아니면 그 화가 열리기를 기다린다. 표의 끝 화까지 마쳤으면 그다음 화를 기다린다
  if(stage&&ep2Cell()){const note=$('.fans-goal .gnote'),next=[[EP3,ep3Cell,'3화에서 더 와요.','3화가 열리면 더 와요.'],...LATER.map(e=>[e.ep,()=>laterCell(e),`${e.n}화에서 더 와요.`,`${e.n}화가 열리면 더 와요.`])].find(([ep,read])=>!state.best[ep]&&read()?.state!=='done');
    const ko=!stage.scene?'2화에서 더 와요.':!next?`${LATER.at(-1).n+1}화가 열리면 더 와요.`:next[1]()&&next[1]().state!=='locked'?next[2]:next[3];note.dataset.l=ko;note.textContent=L(ko);$('.fans-goal').classList.toggle('next',stage.scene>0);}
  $('#goalN').textContent=Math.min(10,lit);
  $('#goalBar').innerHTML=Array.from({length:10},(_,k)=>`<i class="${k<lit?'on':''}"></i>`).join('');
  $('#fansPick').hidden=!says.length;$('#fansLine').hidden=!says.length;$('#fansNone').hidden=!!says.length;
  if(fanPick>=says.length)fanPick=0;
  $('#fansPick').innerHTML=says.map((x,i)=>`<button type="button" class="pk" data-i="${i}" aria-pressed="${i===fanPick}">${esc(FANS[dream][x.fan].name)}</button>`).join('');
  $('#fansPick').querySelectorAll('.pk').forEach(btn=>{btn.onclick=()=>{const kb=document.activeElement===btn;fanPick=+btn.dataset.i;renderFans(false);SND.felt('tap');if(kb)$('#fansPick').querySelector(`.pk[data-i="${fanPick}"]`)?.focus({preventScroll:true});};});
  if(says.length)sayLine($('#fWho'),$('#fSay'),$('#fMean'),says[fanPick],dream,quiet);
  fansAt=says.length?says[fanPick].fan:null;
  paintHall($('#fansHall'),litSeats(HALLS[dream],state.best)).then(()=>fansSpot(fansAt));
}
function openFans(){crowdRun++;crowdStop();ccReset();fanPick=0;renderFans();show('s-fans');$('#fansScroll').scrollTop=0;SND.felt('page');$('#fansBack').focus({preventScroll:true});}
function closeFans(){show('s-path');SND.felt('page');$('#fansBtn').focus({preventScroll:true});momMaybe();}
$('#fansBtn').onclick=openFans;
// 커튼콜 안내 줄은 단추다 — 키보드로도 다음 팬(화면 누름과 같다)
$('#ccHint').onclick=()=>{if(CC.on)ccNext();};
// 다음 팬(마지막 뒤에는 처음부터). 말하는 팬이 한 명이면 그 팬이 나온 뒤에는 넘기지 않는다
function ccNext(){if(CC.i>=0&&CC.says.length<2)return;ccGo(CC.i<0?0:(CC.i+1)%CC.says.length);}
$('#fansBack').onclick=closeFans;
$('#fansReplay').onclick=()=>{show('s-path');playScene();};
// 화면 언어가 바뀌면 커튼콜 자막과 내 팬 화면을 지금 언어로 다시 그린다(설계 검토 11번)
function relang(){
  if(CC.on){ccCopy();if(CC.i>=0){const s=CC.says[CC.i];sayLine($('#ccWho'),$('#ccSay'),$('#ccMean'),s,state.dream,true);}$('#ccHint').textContent=L(CC.i===CC.says.length-1?'화면을 누르면 처음부터':'화면을 누르면 다음 팬');}
  if($('#s-fans').classList.contains('on'))renderFans();
  if($('#fansBtn'))$('#fansBtn').setAttribute('aria-label',L('내 팬 {n}명 보기',{n:litCount()}));
}

/* 1화 끝 쪽지(시즌 1 이야기 지도 1절 · 5절): 엄마가 손글씨를 찍어 보낸다. 고쳐 줘도 되고 「맞아」 해도 되고 안 해도 이야기는 간다. 어느 쪽에도 정답 표시 · 칭찬을 달지 않고, 엄마 글에 펜을 대지 않는다(고친 글자는 다음 쪽지에서 맞게 온다).
 * 쪽지 아래 작은 번역은 실제 앱의 화면 언어 몫(결정 11-03) — 이 시안은 화면이 한국어라 뺐다. */
function momMaybe(){if(episodeDone()&&!state.momSeen)setTimeout(momNote,reduce?200:800);}
const MOM_FIX='있어. ㅅ 두 개!',MOM_OK='맞아.';
function momOptionSubs(){for(const [id,ko] of [['#momFixSub',MOM_FIX],['#momOkSub',MOM_OK]]){const v=sub(ko),el=$(id);el.textContent=v;el.hidden=!v;}}
// force: 학교에서 「엄마 쪽지가 왔어요」를 눌러 온 학생 — 「나중에」로 미뤄 momSeen이어도 쪽지를 다시 연다.
async function momNote({force=false}={}){
  if((!force&&state.momSeen)||!$('#s-path').classList.contains('on'))return;
  state.momSeen=true;const r=++RUN,box=$('#mom'),ph=$('#momPhoto');
  momOptionSubs();ph.src=IMG.note1;$('#momList').innerHTML='';$('#momSub').textContent=sub('공부 잘 돼? 친구 잇어? 엄마도 한국말 해 볼래. 맞아?');$('#momSub').hidden=!$('#momSub').textContent;for(const id of ['#momActs','#momLater','#momBye'])$(id).hidden=true;
  box.hidden=false;$('#s-path').inert=true;void box.offsetWidth;box.classList.add('on');$('#momCard').focus({preventScroll:true});
  SND.sfx('pix_notification',.7);SND.level('bgm_campus',.2,.6);
  try{
    await sleep(reduce?0:1500);guard(r);
    $('#momActs').hidden=false;$('#momLater').hidden=false;
  }catch(e){if(e!==SKIP)throw e;}
}
async function momAnswer(fix){
  if($('#momActs').hidden)return;
  const r=++RUN;state.momAnswer=fix?'fix':'ok';save({momAnswer:state.momAnswer,momAt:Date.now()});$('#momActs').hidden=true;$('#momLater').hidden=true;$('#momCard').focus({preventScroll:true});
  const b=document.createElement('div'),said=fix?MOM_FIX:MOM_OK,meaning=sub(said);b.className='mom-b';b.textContent=said;if(meaning){const s=document.createElement('small');s.textContent=meaning;b.append(s);}$('#momList').append(b);SND.felt('tap');
  try{
    await sleep(reduce?0:800);guard(r);
    const k=document.createElement('span');k.className='mom-read';k.dataset.l='읽음';k.textContent=L('읽음');$('#momList').append(k);
    await sleep(reduce?0:700);guard(r);
    $('#momBye').hidden=false;$('#momBye').focus({preventScroll:true});
  }catch(e){if(e!==SKIP)throw e;}
}
function momClose(){++RUN;const box=$('#mom');box.classList.remove('on');$('#s-path').inert=false;SND.level('bgm_campus',.45,.8);SND.felt('page');setTimeout(()=>{box.hidden=true;($('#startEp2')||$('#startEp'))?.focus({preventScroll:true});},reduce?0:360);}
$('#momFix').onclick=()=>momAnswer(true);
$('#momOk').onclick=()=>momAnswer(false);
$('#momLater').onclick=()=>{state.momAnswer='later';save({momAnswer:'later',momAt:Date.now()});momClose();};
$('#momBye').onclick=momClose;

/* ══ 시작: 부모가 정한 자리에서 연다 ══ */
function applyStatic(){
  document.documentElement.lang=LANG;
  document.querySelectorAll('[data-l]').forEach(el=>{el.textContent=L(el.dataset.l||el.textContent.trim());});
  document.querySelectorAll('[data-l-aria]').forEach(el=>{el.setAttribute('aria-label',L(el.dataset.lAria));});
  document.querySelectorAll('[data-l-html]').forEach(el=>{el.innerHTML=L(el.dataset.lHtml);});
  momOptionSubs();
  $('#bigSub').textContent=sub('안녕, 서울.');$('#bigSub').hidden=!$('#bigSub').textContent;
  paintRoadName();
}
function loadState(a){
  if(!a)return;
  state.held=a;
  Object.assign(state,{dream:a.dream||state.dream,name:a.name??null,nameEn:a.nameEn??null,sign:a.sign??null,from:a.from??null,call:a.call??null,look:lookOf(a),lights:a.lights||0,best:a.best||{},scenes:a.scenes||[],momSeen:!!a.momAt,momAnswer:a.momAnswer||null,issuedAt:a.issuedAt||null,dreamPicked:!!a.dream});
  document.body.dataset.dream=state.dream;
  if(state.look?.mine)void askPhoto(0);   // 내 사진 학생은 바로 새 주소를 받아 내 길 머리 · 학생증에 붙인다
}
if(location.hash!=='#road')warm(WARM.first);
const insets=()=>{const s=HOST?.insets?.();if(!s)return;for(const [k,v] of Object.entries(s))document.documentElement.style.setProperty('--'+k,v+'px');};
// 앱 밖에서 바로 연 판: 화면들을 지우지 않고 가린다 — 크기 바뀜 처리기(거울 · 정문 · 객석)가 지운 요소를 찾다 오류를 내지 않게(11-06 배포 점검)
function outside(){const app=document.getElementById('app'),box=document.createElement('div');box.className='outside';box.innerHTML=`<p>${L('SYNK LEVEL에서 열어 주세요')}</p><a class="go-btn" href="../?seoul=1" target="_top">${L('SYNK LEVEL 열기')}</a>`;for(const el of [...app.children])el.style.display='none';app.append(box);}
applyStatic();
SND.ensure();
window.__seoulFrame=Object.freeze({
  // 타이틀을 누른 바로 그 순간(동기). 곡과 번쩍임을 부모의 누름 안에서 시작한다
  begin(){begin();},
  setLang(code){setLang(code);applyStatic();relang();},
  unlock(){SND.unlock();},
  // 1화 끝 띠를 누른 순간에도 소리를 깨운다
  wake(){SND.unlock();},
  // 생활 기록의 상태가 바뀌었다: 내 길의 2화 칸만 다시 묻고 그린다
  refresh(){ep2Refresh();},
  start({at='title',handoff=false,arrival=null,held:kept=null,replay=false,part=null}={}){
    // 새로 여는 판(arrival 없음)은 앞 기록의 진도만 held로 받는다. 지원서를 냈으면 부스가, 5화에 붙었으면 꿈 바꾸기가 그 기록대로 잠긴다.
    if(!arrival&&kept)state.held=kept;
    loadState(arrival);insets();if(replay)state.replayOf=arrival;paintRoadName();
    if(at==='road'){state.prologue=true;warm(WARM.road(state.dream));buildRoad();$('#s-title').classList.remove('on');show('s-path');const r=$('#road');r.scrollTop=roadRest(r);ambient(IMG[state.dream+'Goal']);if(SND.ctx?.state==='running'){SND.play('bgm_campus',{vol:.45,fade:1.5});SND.play('amb_campus',{vol:.6,fade:1.5,bus:'amb'});}else{const go=()=>{document.removeEventListener('pointerdown',go);if($('#s-path').classList.contains('on')){SND.play('bgm_campus',{vol:.45,fade:1.5});SND.play('amb_campus',{vol:.6,fade:1.5,bus:'amb'});}};document.addEventListener('pointerdown',go);}if(part==='mom'&&episodeDone())setTimeout(()=>momNote({force:true}),reduce?50:250);else momMaybe();return;}
    warm(WARM.first);ambientOff();
    document.body.classList.toggle('handoff',handoff);
    $('#titleSkip').hidden=!state.dreamPicked;
  },
});
window.__seoulQA={state,show,get SND(){return SND;},traceGa,nameTrace,buildRoad,crowdScene,momNote,
  // 내 사진 시험(qa/내사진.mjs): 사진 상태를 바로 다시 묻고, 정문의 얼굴 고르기 마디만 따로 돌린다
  photo:()=>askPhoto(0).then(()=>({...PHOTO})),
  // 부르는 말 부스만 따로 돌린다(진도 잠금 시험): 고른 말을 돌려준다
  callPart:()=>{const r=++RUN;show('s-gate');$('#vn').classList.add('on');return callPart(r).then(()=>state.call,e=>{if(e!==SKIP)throw e;return null;});},photoWaiting:()=>!!photoPoll,lookPart:()=>{const r=++RUN;show('s-gate');$('#vn').classList.add('on');return lookPart(r).then(()=>true,e=>{if(e!==SKIP)throw e;return false;});}};
if(!HOST){
  if(['127.0.0.1','localhost'].includes(location.hostname)&&new URLSearchParams(location.search).has('qa')){window.__seoulFrame.start({at:new URLSearchParams(location.search).get('qa')==='road'?'road':'title'});}
  else outside();
}else{HOST.ready?.(window.__seoulFrame);}
