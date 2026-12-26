'use strict';
// 워크스페이스의 작은 움직임과 기다림 표시(12-05 젤리 유리에서 시작, 12-13 클라이언트 틀로 옮기며 줄임).
// 12-13 유호님 「응, 옮겨 지어」로 독, 젤리 알약, 관리 떠오르는 창, 사무실 카드 묶음과 끝낸 카드 줄, 방 캡슐, 알림 섬을 걷어 냈다.
// 사이드바와 연결 상태는 workspace.js, 사무실 세 칸과 되돌리기 알림은 marin-home.js가 맡는다. 이 파일에 남은 것은 다음과 같다.
//  - 몽글과 솔리오 그림(wjCharSvg)과 기다리는 자리 자동 승격, 로그인 사원증의 솔리오
//  - 위 얇은 진행 띠, 다른 화면으로 옮겼을 때의 옅은 들어섬, 처리 중인 단추의 숨 쉬는 점, 작은 축하(wjSparkBurst)
// 보안 정책(CSP)이 style 속성 글을 막으므로 el.style.setProperty와 data-* 만 쓴다. 움직임 줄이기를 켠 기기는 모두 끝 모습으로 바로 옮긴다.
// 전역 이름은 모두 wj로 시작한다(같은 쪽의 다른 스크립트와 겹치지 않게).

const wjHas=typeof window!=='undefined'&&typeof document!=='undefined';
const wjMQ=query=>wjHas&&typeof matchMedia==='function'&&matchMedia(query).matches;
const wjReduced=()=>wjMQ('(prefers-reduced-motion: reduce)');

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

// 화면과 메뉴 줄을 가리는 열쇠(다른 화면으로 옮겼는지 알아볼 때 쓴다)
const wjTargetKey=node=>[node.dataset.tab,node.dataset.view,node.dataset.section,node.dataset.action,node.getAttribute('href'),node.id].join('|');

// ── 몽글 · 솔리오 무언 연기(12-08 유호님 「기다리는 시간조차도 따분하지 않게」) ──
// 그림은 0ms 첫 프레임에 바로 그려지는 인라인 SVG이고, 색은 모두 SVG 그라데이션과 fill · stroke 속성에 둔다(검정 색 층이 CSS 색을 뒤집지 않게).
// 움직임은 style.css의 @keyframes(ws-*)가 맡는다. 조형 정본: docs/캐릭터/오리지널5종_화보_20261208/가이드.md
//  - 몽글: 산호 코랄 양모 펠트 종, 4물결 밑단과 크림 실땀, 까만 유리 구슬 눈 둘. 입 · 팔다리 · 눈웃음 없음.
//  - 솔리오: 무광 새틴 블랙 구, 왼쪽 위 창광 한 점, 아이보리 11도트 LED 눈 둘(1-3-3-3-1 마름모). 시선을 피할 때는 가로 4도트 LED 줄.
// 같은 화면에 여러 장이 떠도 그라데이션 id가 겹치지 않게 부를 때마다 새 번호를 붙인다.
let wjMotionSeq=0;
const WJ_ACTORS=['solio','mongle','duo'];
const WJ_MOODS=['scan','curious','happy','calm','shy'];
// 몽글 본체(종)와 밑단 실땀. 바닥은 y=99, 가운데는 x=56
const WJ_MONGLE_BODY='M56 36C74 36 84 52 85 70C86 80 87 87 88 92Q80 99 72 93Q64 99 56 93Q48 99 40 93Q32 99 24 92C25 87 26 80 27 70C28 52 38 36 56 36Z';
const WJ_MONGLE_STITCH='M83 86.5Q78 92 72 88Q64 92.5 56 88Q48 92.5 40 88Q34 92 29 86.5';
function wjMongleSvg(id){
  return `<ellipse class="ws-m-shadow" cx="56" cy="99.5" rx="27" ry="3.6" fill="#5A4000" fill-opacity=".2"></ellipse>`
    +`<g class="ws-m-wrap"><path d="${WJ_MONGLE_BODY}" fill="url(#${id}mongle-g)"></path>`
    +`<path d="${WJ_MONGLE_BODY}" fill="url(#${id}mongle-hi)"></path>`
    +`<path d="${WJ_MONGLE_STITCH}" fill="none" stroke="#F0E8DA" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3.2 4.2"></path>`
    +`<g class="ws-m-eyes"><circle cx="48" cy="63" r="3.7" fill="#121212"></circle><circle cx="64" cy="63" r="3.7" fill="#121212"></circle>`
    +`<circle cx="46.8" cy="61.7" r="1.05" fill="#FFFFFF"></circle><circle cx="62.8" cy="61.7" r="1.05" fill="#FFFFFF"></circle></g></g>`;
}
// 솔리오: 가운데 (cx, cy), 반지름 r, 그림자 높이 floor. 축척 k = r / 23
// 2026-12-08 정본(docs/캐릭터/오리지널5종_화보_20261208/가이드.md): 눈은 양쪽 모두 11도트 LED 매트릭스(1-3-3-3-1 마름모),
// 시선을 피하거나 비밀번호 칸에서 눈을 감을 때는 양쪽 모두 가로 4도트 LED 줄(표정 시트 4번째)로 바뀐다.
// 배율 1 모니터에서도 도트가 뭉치거나 어두워지지 않도록 도트 지름(64px 솔리오 약 1.25px)과 간격, 눈 후광을 조금 키웠다.
const WJ_SOLIO_EYE=[[0,-2],[-1,-1],[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1],[1,1],[0,2]];
const WJ_SOLIO_LID=[-1.5,-.5,.5,1.5];
function wjSolioSvg(id,cx,cy,r,floor){
  const f=n=>+n.toFixed(2),k=r/23,ex=7.4*k,ey=cy+1.6*k,sx=2.05*k,sy=1.85*k,dr=f(.72*k),eyes=[cx-ex,cx+ex];
  const glow=eyes.map(ecx=>`<circle cx="${f(ecx)}" cy="${f(ey)}" r="${f(5.5*k)}" fill="url(#${id}eye-glow)"></circle>`).join('');
  const dots=eyes.map(ecx=>WJ_SOLIO_EYE.map(([col,row])=>`<circle cx="${f(ecx+col*sx)}" cy="${f(ey+row*sy)}" r="${dr}" fill="#FFF6E5"></circle>`).join('')).join('');
  const lids=eyes.map(ecx=>WJ_SOLIO_LID.map(step=>`<circle cx="${f(ecx+step*1.62*k)}" cy="${f(ey+.6*k)}" r="${dr}" fill="#FFF6E5"></circle>`).join('')).join('');
  return `<ellipse class="ws-s-shadow" cx="${cx}" cy="${floor}" rx="${f(r*.72)}" ry="${f(Math.max(2.2,3.2*k))}" fill="#2A1E00" fill-opacity=".16"></ellipse>`
    +`<g class="ws-s-wrap"><circle class="ws-s-rim-ring" cx="${cx}" cy="${cy}" r="${f(r+.7)}" fill="none" stroke="#FFF6E5" stroke-width="1" stroke-opacity="0"></circle>`
    +`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}solio-g)"></circle>`
    +`<ellipse cx="${f(cx-r*.38)}" cy="${f(cy-r*.46)}" rx="${f(r*.4)}" ry="${f(r*.24)}" transform="rotate(-32 ${f(cx-r*.38)} ${f(cy-r*.46)})" fill="url(#${id}solio-rim)"></ellipse>`
    +`<g class="ws-s-eyes"><g class="ws-s-blink">${glow}${dots}</g><g class="ws-s-lids" opacity="0">${lids}</g></g></g>`;
}
function wjCharDefs(id){
  return `<defs><linearGradient id="${id}mongle-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F28973"></stop><stop offset=".55" stop-color="#E66E56"></stop><stop offset="1" stop-color="#C24E3A"></stop></linearGradient>`
    +`<radialGradient id="${id}mongle-hi" cx="38%" cy="30%" r="62%"><stop offset="0" stop-color="#FFE9DF" stop-opacity=".34"></stop><stop offset=".6" stop-color="#FFE9DF" stop-opacity="0"></stop><stop offset="1" stop-color="#7A2A1C" stop-opacity=".16"></stop></radialGradient>`
    +`<radialGradient id="${id}solio-g" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#48474D"></stop><stop offset=".55" stop-color="#1E1E22"></stop><stop offset="1" stop-color="#0E0E11"></stop></radialGradient>`
    +`<radialGradient id="${id}solio-rim" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFFAF2" stop-opacity=".22"></stop><stop offset="1" stop-color="#FFFAF2" stop-opacity="0"></stop></radialGradient>`
    +`<radialGradient id="${id}eye-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF6E5" stop-opacity=".46"></stop><stop offset="1" stop-color="#FFF6E5" stop-opacity="0"></stop></radialGradient></defs>`;
}
// 둘 사이 호를 따라 숨 쉬는 산호 · 크림 점 셋
const WJ_SPARKS='<g class="ws-duo-sparks"><circle cx="90" cy="54" r="1.9" fill="#F0806A"></circle><circle cx="97.5" cy="46" r="1.5" fill="#F0E8DA"></circle><circle cx="105" cy="40.5" r="1.7" fill="#F0806A"></circle></g>';
// actor: solio · mongle · duo, mood: scan · curious · happy · calm · shy. 돌려주는 글은 브라우저가 innerHTML로 다시 적어도 글자 그대로 같다(닫는 태그를 모두 적는다)
function wjCharSvg(actor,mood){
  const who=WJ_ACTORS.includes(actor)?actor:'solio',how=WJ_MOODS.includes(mood)?mood:'calm';
  const id=`ws-c${++wjMotionSeq}-`;
  let box='0 0 64 64',body='';
  if(who==='mongle'){box='18 26 76 80';body=wjMongleSvg(id);}
  else if(who==='duo'){box='0 0 180 108';body=wjMongleSvg(id)+WJ_SPARKS+wjSolioSvg(id,126,44,23,99.5);}
  else body=wjSolioSvg(id,32,27,20,58.5);
  return `<span class="ws-motion-stage" data-actor="${who}" data-mood="${how}" aria-hidden="true"><svg class="ws-char-svg" viewBox="${box}" aria-hidden="true" focusable="false">${wjCharDefs(id)}${body}</svg></span>`;
}

// ── 기다리는 자리 자동 승격: 이미 있는 대기 · 불러오기 · 연결 확인 글 앞에 몽글 · 솔리오를 끼운다(글과 role="status"는 그대로) ──
// size: stage(카드 · 섹션 가운데), inline(상태 줄 앞 작은 아이콘), boot(입구 · 연결 확인 카드 위 듀오)
const WJ_WAIT_TEXT=/(?:불러오고\s*있|불러오는\s*중|확인하고\s*있|확인하는\s*중|준비하고\s*있|준비\s*중|읽고\s*있|읽는\s*중|찾고\s*있|조회하고\s*있|조회\s*중)/;
const WJ_WAIT_SKIP=/못했|실패|오류|다시\s*(?:시도|불러|확인)/;
const wjIsWaitText=text=>{const s=String(text||'');return WJ_WAIT_TEXT.test(s)&&!WJ_WAIT_SKIP.test(s);};
// 한 요소가 여러 규칙에 맞으면 위에서 처음 맞은 규칙 하나만 쓴다(구체적인 규칙을 위에 둔다).
// 빈 화면 · 다 끝냄 · 오류도 같은 무대를 쓴다: 다 끝냄(clear)은 듀오 반가움, 비었거나 못 불러옴은 몽글 갸웃.
const WJ_WAIT=[
  {key:'panel',sel:'.loading-panel',actor:'solio',mood:'scan',size:'stage',line:true},
  {key:'messenger-slot',sel:'.messenger-module-loading:not([hidden])',actor:'duo',mood:'calm',size:'stage',line:true},
  {key:'team-load',sel:'.team-comparison-loading',actor:'solio',mood:'scan',size:'stage'},
  {key:'room',sel:'.wr-loading,.mt-loading',actor:'mongle',mood:'curious',size:'stage'},
  {key:'qd-load',sel:'.qd-line.is-loading',actor:'solio',mood:'scan',size:'inline'},
  {key:'qd-done',sel:'.qd-line.is-done',actor:'duo',mood:'happy',size:'inline'},
  {key:'p5-busy-compact',sel:'.qd-empty[aria-busy="true"]',actor:'solio',mood:'scan',size:'compact'},
  {key:'p5-busy',sel:'.ob-empty[aria-busy="true"],.oc-empty[aria-busy="true"]',actor:'solio',mood:'scan',size:'stage'},
  {key:'wait',sel:'.hub-loading,.crm-empty[role="status"],.grants-feedback[role="status"],.community-feedback[role="status"],.directory-feedback[role="status"],.admin-status-box.is-loading,.next-status[role="status"],.wscmd-empty[role="status"],.oa-loading[role="status"]',actor:'solio',mood:'scan',size:'inline',text:true},
  {key:'wait-inline',sel:'.cd-loading,.work-loading,.device-notifications-loading',actor:'solio',mood:'scan',size:'inline',text:true},
  {key:'boot',sel:'#app.boot-shell .initial-loading,.synk-id-mask-note',actor:'duo',mood:'calm',size:'boot'},
  {key:'clear',sel:'[data-ws-state="clear"]',actor:'duo',mood:'happy',size:'stage'},
  {key:'find-empty',sel:'.wscmd-empty[data-ws-state="empty"]',actor:'mongle',mood:'curious',size:'compact'},
  {key:'line-error',sel:'.wscmd-empty[data-ws-state="error"],.hub-alert.is-error,.admin-status-box.is-error,.qd-line.is-error,.qd-inline-error,.ob-inline-error,.oc-inline-error',actor:'mongle',mood:'curious',size:'inline'},
  {key:'error',sel:'.crm-empty[data-ws-state="error"],.error-panel,.ob-empty.is-error,.oc-empty.is-error',actor:'mongle',mood:'curious',size:'stage'},
  {key:'p5-empty-compact',sel:'.qd-empty',actor:'mongle',mood:'curious',size:'compact'},
  {key:'p5-empty-inline',sel:'.oc-history-empty',actor:'mongle',mood:'curious',size:'inline'},
  {key:'empty',sel:'[data-ws-state="empty"],.hub-empty,.ob-empty,.oc-empty',actor:'mongle',mood:'curious',size:'stage'},
];
// 그 요소에 바로 딸린 무대만 본다. 안쪽 자식 상태 칸의 무대는 그 자식 몫이라 부모가 걷거나 건너뛰지 않는다(FA1)
function wjDirectStage(el){
  if(!el)return null;
  if(typeof el.querySelector==='function'){
    try{return el.querySelector(':scope>.ws-motion-stage');}catch{}
  }
  for(const child of el.children||[])if(child?.classList?.contains?.('ws-motion-stage'))return child;
  return null;
}
function wjStageOff(el,stage){
  stage?.remove?.();
  if(el.dataset){delete el.dataset.wjMotion;delete el.dataset.wjRule;}
}
function wjEnhanceWaitStates(root){
  const host=root||(wjHas?document:null);
  if(!host||typeof host.querySelectorAll!=='function')return 0;
  let added=0;
  const claimed=new Set(),idle=new Set();
  for(const rule of WJ_WAIT){
    for(const el of host.querySelectorAll(rule.sel)){
      if(claimed.has(el))continue;
      // 기다림 글이 아닌 상태 줄은 이 규칙에 맞지 않는 것으로 보고 아래 규칙(빈 화면 · 오류)에 넘긴다
      if(rule.text&&!wjIsWaitText(el.textContent)){idle.add(el);continue;}
      claimed.add(el);
      const existing=wjDirectStage(el),was=el.dataset?.wjRule;
      if(existing&&(!was||was===rule.key))continue;
      if(existing)wjStageOff(el,existing);
      const art=wjCharSvg(rule.actor,rule.mood).replace('class="ws-motion-stage"',`class="ws-motion-stage" data-size="${rule.size}"`);
      const line=rule.line?el.querySelector?.(':scope>.loading-line'):null;
      if(line)line.insertAdjacentHTML('beforebegin',art);else el.insertAdjacentHTML('afterbegin',art);
      if(el.dataset){el.dataset.wjMotion='1';el.dataset.wjRule=rule.key;}
      added++;
    }
  }
  // 기다림이 끝나 오류 · 안내 글로 바뀌거나 상태 클래스 · 속성이 빠진 요소도 무대를 걷는다(카본 A1)
  for(const el of host.querySelectorAll('[data-wj-motion]'))idle.add(el);
  for(const el of idle){
    if(claimed.has(el))continue;
    const existing=wjDirectStage(el);
    if(existing)wjStageOff(el,existing);
  }
  return added;
}

// ── 로그인 사원증의 솔리오: 입력칸을 따라 보고, 비밀번호 칸에서는 두 눈을 가로 4도트 LED 줄로 감아 시선을 피한다 ──
const wjIsField=node=>Boolean(node)&&/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName||'')&&!/^(hidden|checkbox|radio|submit|button)$/i.test(node.type||'');
const wjIsSecret=node=>wjIsField(node)&&String(node.type||'').toLowerCase()==='password';
function wjAuthPose(card,pose){
  const solio=card?.querySelector?.('.ws-auth-solio');if(!solio)return '';
  const busy=Boolean(card.querySelector?.('button[type="submit"]:disabled'));
  const next=busy?'scan':pose;
  if(solio.dataset.pose!==next)solio.dataset.pose=next;
  return next;
}
function wjAuthSyncFocus(card){
  const a=card?.ownerDocument?.activeElement;
  return wjAuthPose(card,wjIsField(a)&&card.contains?.(a)?(wjIsSecret(a)?'shy':'look'):'idle');
}
function wjEnhanceAuth(root){
  const host=root||(wjHas?document:null);
  if(!host||typeof host.querySelectorAll!=='function')return 0;
  let added=0;
  for(const card of host.querySelectorAll('.auth-layout .auth-form-card')){
    const head=card.querySelector('.auth-card-head');
    if(head&&!card.querySelector('.ws-auth-solio')){
      head.insertAdjacentHTML('afterbegin',`<span class="ws-auth-solio" data-pose="idle" aria-hidden="true">${wjCharSvg('solio','calm')}</span>`);
      added++;
    }
    if(!card._wjAuth){
      card._wjAuth=true;
      card.addEventListener('focusin',event=>{const t=event.target;if(wjIsField(t))wjAuthPose(card,wjIsSecret(t)?'shy':'look');});
      card.addEventListener('focusout',event=>{const next=event.relatedTarget;if(wjIsField(next)&&card.contains?.(next))return;wjAuthPose(card,'idle');});
      card.addEventListener('submit',()=>{
        const solio=card.querySelector('.ws-auth-solio');if(solio)solio.dataset.pose='scan';
        // 인라인 검증 실패로 단추가 잠기지 않으면 다음 프레임에 현재 초점 자세로 되돌린다(Fable F4)
        const sync=()=>{if(!card.querySelector?.('button[type="submit"]:disabled'))wjAuthSyncFocus(card);};
        if(typeof requestAnimationFrame==='function')requestAnimationFrame(sync);else if(typeof setTimeout==='function')setTimeout(sync,0);
      });
      // 보내는 동안 단추가 잠기고 풀리는 것만 본다
      if(typeof MutationObserver==='function'){
        new MutationObserver(()=>{if(card.querySelector('.ws-auth-solio'))wjAuthSyncFocus(card);}).observe(card,{subtree:true,attributes:true,attributeFilter:['disabled']});
      }
    }
    wjAuthSyncFocus(card);
  }
  return added;
}

// ── 상단 초슬림 진행 띠: 화면 안에 기다리는 표시가 하나라도 보이면 켜고, 모두 사라지면 옅게 끈다(fetch는 건드리지 않고 DOM만 본다) ──
const WJ_BUSY='.loading-panel,.wr-loading,.hub-loading,.mt-loading,.admin-status-box.is-loading,.oa-loading[role="status"],[aria-busy="true"],.messenger-module-loading:not([hidden]),.cd-loading,.work-loading,.device-notifications-loading,.team-comparison-loading';
const wjShown=node=>Boolean(node)&&(node.offsetParent!==null||(typeof node.getClientRects==='function'&&node.getClientRects().length>0));
let wjTopBarRaf=0,wjTopBarBusy=false;
function wjTopProgress(){
  if(!wjHas)return;
  const shell=document.querySelector('.app-shell.synk-workspace');if(!shell)return;
  let busy=false;
  for(const node of document.querySelectorAll(`#app ${WJ_BUSY.split(',').join(',#app ')},#overlay .loading-panel,#overlay .work-loading`))if(wjShown(node)){busy=true;break;}
  if(!busy)for(const node of document.querySelectorAll('#app .next-status[role="status"]'))if(wjShown(node)&&wjIsWaitText(node.textContent)){busy=true;break;}
  wjTopBarBusy=busy;
  if(wjTopBarRaf&&typeof cancelAnimationFrame==='function'){cancelAnimationFrame(wjTopBarRaf);wjTopBarRaf=0;}
  let bar=shell.querySelector(':scope>.wj-top-bar');
  if(!bar){if(!busy)return;bar=document.createElement('div');bar.className='wj-top-bar ws-top-progress';bar.setAttribute('aria-hidden','true');bar.dataset.on='0';shell.prepend(bar);}
  const on=busy?'1':'0';
  if(bar.dataset.on!==on){
    if(busy&&typeof requestAnimationFrame==='function'){wjTopBarRaf=requestAnimationFrame(()=>{wjTopBarRaf=0;if(wjTopBarBusy&&bar.isConnected!==false)bar.dataset.on='1';});}
    else bar.dataset.on=on;
  }
}

// ── 화면 전환: 다른 화면으로 옮겼을 때만 본문이 한 번 옅게 들어선다(같은 화면의 폴링 다시 그리기에서는 깜빡이지 않는다) ──
let wjViewKey=null;
function wjViewEnter(shell){
  const main=shell?.querySelector('.workspace-main');if(!main)return;
  const sub=shell.querySelector('.ws-subnav-tab[aria-current="page"]');
  const key=[shell.dataset.view||'',shell.dataset.homeSection||'',sub?wjTargetKey(sub):''].join('|');
  const moved=wjViewKey!==null&&key!==wjViewKey;wjViewKey=key;
  if(!moved||wjReduced())return;
  main.classList.remove('ws-view-enter');void main.offsetWidth;main.classList.add('ws-view-enter');
  main.addEventListener('animationend',()=>main.classList.remove('ws-view-enter'),{once:true});
}

// ── 지켜보기: #app · #overlay · body에 새로 그려진 기다리는 자리만 한 프레임에 한 번 모아 맞춘다 ──
// 이미 승격한 자리(data-wj-motion, .ws-motion-stage)는 건너뛰므로 끼워 넣기가 다시 지켜보기를 부르지 않는다.
let wjWaitRaf=0;
function wjWaitTick(){
  wjWaitRaf=0;
  wjEnhanceWaitStates(document);wjEnhanceAuth(document);wjTopProgress();wjBusySync();if(typeof wsNetPaint==='function')wsNetPaint();
  if(typeof window!=='undefined')window.SynkLobbyTheme?.syncMeta?.();
}
function wjOnMutate(records){
  // 열린 창 안을 새 창으로 갈아 끼울 때(불러오는 창 → 내용 창)는 등장 움직임을 다시 쓰지 않는다
  for(const record of records){
    if(record.target?.id!=='overlay'||!record.addedNodes.length||!record.removedNodes.length)continue;
    const had=[...record.removedNodes].some(node=>node.classList?.contains('modal-backdrop'));
    if(had)for(const node of record.addedNodes)if(node.classList?.contains('modal-backdrop'))node.dataset.wjSwap='1';
  }
  if(wjWaitRaf||typeof requestAnimationFrame!=='function')return;
  wjWaitRaf=requestAnimationFrame(wjWaitTick);
}
function wjWatchWaits(){
  if(!wjHas||typeof MutationObserver!=='function'||!document.body)return;
  new MutationObserver(wjOnMutate).observe(document.body,{childList:true,subtree:true});
  wjWaitTick();
}

// ── 처리 중인 단추: 누른 단추가 다음 프레임에도 잠겨 있으면 글 옆에 숨 쉬는 점을 붙이고(data-wj-busy), 풀리면 뗀다 ──
// 화면 코드가 aria-busy를 직접 다는 단추(운영 승인함)는 CSS가 같은 점을 붙인다. fetch는 건드리지 않고 disabled만 본다.
const WJ_BTN='.btn,.wj-act,.oa-choice,.crm-assist-btn,.ws-btn,.qd-btn,.ob-btn,.oc-btn';
const WJ_BUSY_WAIT=450; // 누른 뒤 이 시간 안에 잠기지 않은 단추는 처리 중으로 보지 않는다
const WJ_BUSY_MAX=10000; // 빈 입력 잠금 · 끝 페이지 도달처럼 계속 잠겨 있는 단추에 점이 영원히 남지 않게 상한을 둔다(카본 A2)
const wjBusyBtns=new Map();
let wjBusyMO=null;
function wjBusyWatch(btn){
  if(!btn||!btn.dataset)return;
  if(btn.hasAttribute?.('data-page')||btn.closest?.('nav,[role="navigation"],.pagination'))return;
  wjBusyBtns.set(btn,Date.now());
  if(!wjBusyMO&&typeof MutationObserver==='function')wjBusyMO=new MutationObserver(wjBusySync);
  try{wjBusyMO?.observe(btn,{attributes:true,attributeFilter:['disabled']});}catch{}
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(wjBusySync);else if(typeof setTimeout==='function')setTimeout(wjBusySync,0);
  if(typeof setTimeout==='function')setTimeout(wjBusySync,WJ_BUSY_WAIT+20);
}
function wjBusySync(){
  const now=Date.now();
  for(const [btn,at] of wjBusyBtns){
    const gone=btn.isConnected===false,expired=now-at>WJ_BUSY_MAX,locked=!gone&&!expired&&Boolean(btn.disabled);
    if(locked){
      if(btn.dataset.wjBusy!=='1'){
        btn.dataset.wjBusy='1';
        if(typeof setTimeout==='function')setTimeout(wjBusySync,WJ_BUSY_MAX+20);
      }
      continue;
    }
    // 연결이 끊기거나, 잠겼다가 풀렸거나, 상한이 지났거나, 기다려도 잠기지 않은 단추는 놓는다
    if(gone||expired||btn.dataset.wjBusy==='1'||now-at>WJ_BUSY_WAIT){delete btn.dataset.wjBusy;wjBusyBtns.delete(btn);}
  }
  if(!wjBusyBtns.size&&wjBusyMO){wjBusyMO.disconnect();wjBusyMO=null;}
}
function wjOnSubmit(event){
  const btn=event.submitter||event.target?.querySelector?.('button[type="submit"],button:not([type])');
  if(btn&&typeof btn.matches==='function'&&btn.matches(WJ_BTN)&&!btn.disabled)wjBusyWatch(btn);
}

// ── 작은 축하: 일을 끝낸 자리에서 산호 · 버터골드 · 아이보리 점 여섯이 바깥으로 한 번 퍼지고 사라진다 ──
// 움직임 줄이기를 켰거나 자리를 잴 수 없으면 아무것도 하지 않는다. 색은 workspace-jelly.css, 움직임은 style.css(ws-spark-pop)가 맡는다
const WJ_SPARK_TONES=['coral','gold','ivory'];
function wjSparkBurst(anchor){
  if(!wjHas||!document.body||wjReduced()||typeof anchor?.getBoundingClientRect!=='function')return null;
  const rect=anchor.getBoundingClientRect();
  if(!rect||!rect.width||!rect.height)return null;
  const box=document.createElement('div');
  box.className='wj-spark-burst';box.setAttribute('aria-hidden','true');
  box.style.setProperty('left',`${Math.round(rect.left+rect.width/2)}px`);
  box.style.setProperty('top',`${Math.round(rect.top+rect.height/2)}px`);
  for(let i=0;i<6;i++){
    const angle=-Math.PI/2+i*Math.PI/3+(i%2?.2:-.14),reach=18+((i*7)%17);
    const dot=document.createElement('i');
    dot.dataset.tone=WJ_SPARK_TONES[i%3];
    dot.style.setProperty('--wj-sx',`${(Math.cos(angle)*reach).toFixed(1)}px`);
    dot.style.setProperty('--wj-sy',`${(Math.sin(angle)*reach).toFixed(1)}px`);
    box.appendChild(dot);
  }
  document.body.appendChild(box);
  setTimeout(()=>box.remove(),600);
  return box;
}
if(typeof window!=='undefined')window.wjSparkBurst=wjSparkBurst;

// ── 누름 받기: 처리 단추를 누른 때를 적어 두고, 다음 프레임에도 잠겨 있으면 숨 쉬는 점을 붙인다 ──
function wjOnCapture(event){
  const target=event.target;if(!target||typeof target.closest!=='function')return;
  const pressed=target.closest(WJ_BTN);if(pressed&&!pressed.disabled)wjBusyWatch(pressed);
}
let wjBound=false;
function wjBind(){
  if(wjBound||!wjHas)return;
  wjBound=true;
  document.addEventListener('click',wjOnCapture,true);
  document.addEventListener('submit',wjOnSubmit,true);
  wjWatchWaits();
}

// ── 화면을 새로 그린 뒤(workspace.js의 syncWorkspaceToolsDrawer 끝에서 부른다) ──
function wjAfterRender(){
  if(!wjHas)return;
  wjSprings();wjBind();
  window.SynkLobbyTheme?.syncMeta?.();
  const shell=document.querySelector('.app-shell.synk-workspace');if(!shell)return;
  wjViewEnter(shell);wjEnhanceWaitStates(shell);wjTopProgress();
}

if(wjHas){wjSprings();wjBind();}
