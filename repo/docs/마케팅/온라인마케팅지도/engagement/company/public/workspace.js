'use strict';

// A persistent same-origin module keeps conversations and drafts alive across tabs.
const workspaceModule={userId:null,host:null,frame:null,ready:false,loadTimer:null,loadGeneration:0,loadDelayed:false,loadRetries:0,loadStartedAt:null,share:null,open:null,summary:null,summaryPending:false,summaryCoalescedForce:false,summaryLastStartAt:0,summaryLastStartOrder:0,summaryAborts:[],summaryFailed:false,summaryAt:0,summaryOrder:0,readOrder:0,summaryGen:0,timer:null,unreadTimer:null,observer:null,slot:null,preload:false,messengerView:'list',voice:null,voiceTimer:null,voiceProbe:0};
const workspaceViewNames={overview:'마케팅 현황',analysis:'성과 분석',history:'전체 추이',content:'콘텐츠 기획'};
// 허용 화면 목록: 사무실, 고객, 메신저, 만들기, SNS, 사람, 수집함, 한국어 수업(보관), LIFE 유학 상담, ACADEMY AI 강의, ACADEMY 강사(12-18, 관리자만).
const workspacePrimaryTabs=[['home','오늘','sun'],['crm','고객','users'],['messenger','메신저','chat'],['workroom','작업실','edit'],['social','SNS','megaphone'],['members','사람·조직','users'],['research','수집함','inbox'],['path','LIFE 유학 상담','compass'],['lectures','ACADEMY AI 강의','presentation'],['trainers','ACADEMY 강사','user']];
const workspaceNavDisplayLabel=(id,label)=>({home:'사무실',crm:'고객',research:'수집함',workroom:'만들기',members:'사람',path:'LIFE 유학 정착 상담',lectures:'ACADEMY AI 강의',trainers:'ACADEMY 강사',admin:'관리자','ops-health':'운영 현황'})[id]||label;
// 「내 차례」 받은편지함(2026-11-24 시안 F): ?tab=home&section=inbox&room=… — 방은 이 다섯만 받는다(오프라인 학원의 lab 방은 2026-12-16에 걷어 냈다).
const WORKSPACE_ROOM_IDS=['shift','pulse','path','desk','lounge'];
// 12-13 클라이언트: open은 결재판이 「모달이 열렸다」로 읽는 값이라 늘 false다. 고른 일(sel), 휴대폰 자세히(detail), 목록 갈래(view), 수정 요청에 적던 글(drafts), 처음 고름 표시(firstPick).
const workspaceInbox={open:false,room:'',sel:'',detail:false,noteFor:'',chatConfirm:'',skipped:[],view:'turn',drafts:{},replies:{},replyFrom:{},sent:{},firstPick:true};
// 메뉴, 제목줄, 상태줄, 사무실의 선 그림(12-13, 12-14 여섯째 판). 24칸에 1.5px 획이고 끝과 꺾임은 각지게 둔다. 큰 틀은 오른쪽 위를 45도로 깎아 SYNK 블레이드 로고의 결을 잇는다
// (시안 셋째 판 맹검의 「흔한 선 아이콘」 지적을 받아 둥근 끝의 기성 아이콘 결을 버렸다).
// 그림은 SF Symbols의 계층 렌더링처럼 두 층이다. gb는 몸통(옅은 면과 획), gk는 몸통 안 세부(고른 칸에서는 그 자리 바탕색으로 뚫린다, --v5e-knock), gd는 몸통 밖 세부.
// 같은 그림을 여러 뜻에 돌려 쓰지 않는다: 고객은 명함, 사람은 한 사람, 홈페이지 문의는 창, 영상 일은 화면과 재생 삼각, 강의는 글 줄이 적힌 화면.
const WORKSPACE_SHELL_GLYPHS={
  office:'<path class="gb" d="M4 4.5h11.5L20 9v10.5H4z"/><path class="gk" d="M5 14h3.5l1.5 2.2h4l1.5-2.2H19"/>',
  inbox:'<path class="gb" d="M4 4.5h11.5L20 9v10.5H4z"/><path class="gk" d="M5 14h3.5l1.5 2.2h4l1.5-2.2H19"/>',
  chat:'<path class="gb" d="M4 5h11.5L20 9.5V16h-9.5L6 19.5V16H4z"/><path class="gk" d="M8 9.5h7M8 12.5h4.5"/>',
  sns:'<path class="gb" d="M4 9.5v5h3.5l7.5 4.5V5L7.5 9.5z"/><path class="gd g-wave" d="M18.5 9v6"/>',
  make:'<path class="gb" d="M5 19l.8-4.2L15.5 5 19 8.5l-9.7 9.7z"/><path class="gk" d="M13 7.5l3.5 3.5"/>',
  people:'<path class="gb" d="M3.5 5.5h17v13h-17z"/><path class="gk" d="M8.75 12.2a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8zM5.9 15.6c.5-1.3 1.6-2 2.85-2s2.35.7 2.85 2M14 10.2h3.6M14 13.6h3.6"/>',
  person:'<path class="gb" d="M5 19.5v-2.8L7.7 14h8.6l2.7 2.7v2.8z"/><path class="gb" d="M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/>',
  admin:'<path class="gb" d="M12 3.5l7 2.6v5.6c0 4.2-2.9 7.3-7 8.8-4.1-1.5-7-4.6-7-8.8V6.1z"/><path class="gk" d="M9 12l2.2 2.2L15.5 10"/>',
  collect:'<path class="gb" d="M4 13.5h4.5l1.5 2h4l1.5-2H20V20H4z"/><path class="gd g-drop" d="M12 3.5v8.5M8.5 8.5l3.5 3.5 3.5-3.5"/>',
  board:'<path d="M4 20h16"/><path d="M6.5 16.5V11M11 16.5V6.5M15.5 16.5V9M20 16.5v-3"/>',
  health:'<path d="M3.5 12.5h4l2.5-6 4 11 2.5-5h4"/>',
  search:'<path class="gb" d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z"/><path class="gd" d="M15.5 15.5L20 20"/>',
  // 아래 탭 「더보기」: 줄 셋 대신 iOS 탭 막대의 더보기와 같은 점 셋(네모 끝)
  more:'<path d="M4.5 11h3v3h-3zM10.5 11h3v3h-3zM16.5 11h3v3h-3z" fill="currentColor" stroke="none"/>',
  file:'<path d="M6 3.5h8.5l4 4v13H6z"/><path d="M9 11h6M9 14.5h6M9 18h3.5"/>',
  tip:'<path class="gb" d="M12 3.5l2.2 5.3 5.3 2.2-5.3 2.2-2.2 5.3-2.2-5.3L4.5 11l5.3-2.2z"/>',
  approvals:'<path class="gb" d="M5 3.5h10l4 4v13H5z"/><path class="gk" d="M8.5 13.2l2.5 2.5 4.5-5"/>',
  settings:'<path d="M5 7h7M16 7h3M5 12h2M11 12h8M5 17h9M18 17h1"/><path d="M14 5v4M9 10v4M16 15v4"/>',
  chev:'<path d="M9.5 6.5l5.5 5.5-5.5 5.5"/>',
  left:'<path d="M14.5 6l-6 6 6 6"/>',
  external:'<path d="M13.5 4.5h6v6M19.5 4.5l-8 8"/><path d="M17.5 14v5.5h-13v-13H10"/>',
  sidebar:'<path class="gb2" d="M3.5 5h6v14h-6z"/><path d="M3.5 5h13l4 4v10h-17z"/><path d="M9.5 5v14"/>',
  sun:'<path d="M12 15.8a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6z"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M6 18l1.4-1.4M16.6 7.4L18 6"/>',
  moon:'<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/>',
  clock:'<path class="gb" d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z"/><path class="gk g-hands" d="M12 7.5V12l3 2"/>',
  reply:'<path d="M9.5 7l-5 5 5 5"/><path d="M4.5 12h9.5a5.5 5.5 0 0 1 5.5 5.5v1"/>',
  next:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  open:'<path class="gb" d="M4.5 4.5h9l4 4v11h-13z"/><path class="gk" d="M8 12h7M12 9l3 3-3 3"/>',
  copy:'<path class="gd g-back" d="M15.5 8.5v-4h-11v11h4"/><path class="gb" d="M8.5 8.5h8l3 3v8h-11z"/>',
  undo:'<path d="M9 6.5L4.5 11 9 15.5"/><path d="M4.5 11h10a5 5 0 0 1 0 10H12"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  warn:'<path d="M12 4l8.5 15.5h-17z"/><path d="M12 10v4.5M12 17v.5"/>',
  calendar:'<path d="M4 5.5h12l4 4v10H4z"/><path d="M4 10h16M8.5 3.5v4M14.5 3.5v4"/>',
  student:'<path class="gb" d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path class="gd" d="M6.5 11.8v4.7l5.5 3 5.5-3v-4.7"/><path class="gd" d="M21.5 9.5v5"/>',
  flag:'<path class="gd" d="M5.5 20.5V3.5"/><path class="gb" d="M5.5 4.5h12.5l-3 4.25 3 4.25H5.5z"/>',
  stamp:'<path d="M9.5 3.5h5v4.5l-1 3h4.5l1.5 4.5h-15L6 11h4.5l-1-3z"/><path d="M5 19.5h14"/>',
  feedback:'<path class="gb" d="M20 5H8.5L4 9.5V16h9.5l4.5 3.5V16h2z"/><path class="gk" d="M8.5 10.5h7"/>',
  // 홈페이지에서 온 문의: 깎인 모서리 창과 머리 띠
  web:'<path class="gb" d="M3.5 5h13l4 4v10h-17z"/><path class="gk" d="M3.5 9.5h17"/>',
  // 오늘 마감: 달력 몸통과 맺음 표시
  wrap:'<path class="gb" d="M4 6h16v14H4z"/><path class="gd" d="M8 3.5V7M16 3.5V7"/><path class="gk" d="M8.5 14l2.5 2.5 4.5-5"/>',
  // 강의: 글 줄이 적힌 화면(네 갈래 별표 같은 AI 상투 그림을 쓰지 않는다)
  lecture:'<path class="gb" d="M3.5 4.5h17v11h-17z"/><path class="gk" d="M7.5 8.5h7M7.5 11.5h4.5"/><path class="gd" d="M12 15.5v4M8.5 19.5h7"/>',
  // 영상 일: 화면 판과 재생 삼각(고리 없이). 그림 첨부: 판과 산 선 하나(해 동그라미 없이)
  // 강사 명부: 글 줄이 적힌 작은 화면 앞에 선 한 사람(강의 화면과 한 사람 그림을 그대로 돌려 쓰지 않는다)
  trainer:'<path class="gb" d="M9.5 3.5h7.5l3.5 3.5v8H9.5z"/><path class="gk" d="M12.5 7.5h5M12.5 10.5h3"/><path class="gd" d="M6 13a2.2 2.2 0 1 0 0-4.4A2.2 2.2 0 0 0 6 13zM2.5 20.5v-2.3L4.7 16h2.6l2.2 2.2v2.3"/>',
  film:'<path class="gb" d="M3.5 5.5h17v13h-17z"/><path class="gk" d="M10.5 9.5v5l4-2.5z"/>',
  image:'<path class="gb" d="M3.5 5.5h17v13h-17z"/><path class="gk" d="M6.5 15.5l4-4.5 3 3 2-2 2.5 3"/>',
};
// 사이드바 맨 위 회사 범위 고르개의 위아래 표시
const WS_SCOPE_GLYPH='<svg class="ws-glyph v5e-ud" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8.5 9.5L12 6l3.5 3.5M8.5 14.5L12 18l3.5-3.5"/></svg>';
function workspaceShellGlyph(name){return `<svg class="ws-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${WORKSPACE_SHELL_GLYPHS[name]||WORKSPACE_SHELL_GLYPHS.office}</svg>`;}
// 사람 이름표: 한 글자(시안 셋째 판 맹검의 「두 글자 이름표」 지적, 작은 원에 두 글자를 넣지 않는다. 세 글자 한글 이름은 이름의 첫 글자), 색은 사람마다 정해진 차분한 여섯 가지 가운데 하나(id, 없으면 이름의 해시).
function workspaceAvatarTone(seed){const text=String(seed||'');let hash=0;for(const ch of text)hash=(hash*31+ch.codePointAt(0))>>>0;return text?`t${hash%6+1}`:'t1';}
// 회사나 가게 이름(org)은 세 글자여도 첫 글자다(핏앤코 → 핏). 로마자 이름은 머리글자 둘 그대로다
function workspaceAvatarText(name,{org=false}={}){
  const clean=String(name||'').trim();if(!clean)return '?';
  const words=clean.split(/\s+/),head=Array.from(words[0]);
  if(/^[가-힣]+$/.test(words[0]))return !org&&words.length===1&&head.length===3?head[1]:head[0];
  const parts=clean.split(/[\s\-_.]+/).filter(Boolean),initial=part=>Array.from(part)[0]||'';
  return ((parts.length>1?initial(parts[0])+initial(parts[1]):initial(parts[0]))||'?').toUpperCase();
}
function workspaceAvatar(name,{id='',extra='',org=false}={}){const text=workspaceAvatarText(name,{org});return `<span class="ws-av ${workspaceAvatarTone(id||name)}${Array.from(text).length>1?' is-2':''}${extra?' '+extra:''}" aria-hidden="true">${escape(text)}</span>`;}

// ── 창 틀(12-13 유호님 「응, 옮겨 지어」, 설계 3.1): 넓은 화면은 제목줄 40px, 사이드바 232px, 상태줄 24px의 창 하나이고 칸마다 따로 스크롤한다 ──
// 사이드바 접힘과 끌어서 바꾼 폭은 이 기기에만 기억한다(synk.workspace.client). 접힘과 겹쳐 뜸은 다시 그려지지 않는 <html>의 data 값으로 둔다.
const WS_CLIENT_KEY='synk.workspace.client';
const wsClient={side:'open',overlay:false,listW:0,propW:0,admin:'closed',loaded:false,shellQueued:false};
function wsClientWidth(){if(typeof window==='undefined')return 0;return Number(window.innerWidth)||Number(typeof document!=='undefined'?document.documentElement?.clientWidth:0)||0;}
function wsClientMode(){const width=wsClientWidth();return !width||width>=1024?'dock':width<=760?'phone':'overlay';}
function wsClientLoad(){
  if(wsClient.loaded)return;wsClient.loaded=true;
  try{
    const raw=JSON.parse(localStorage.getItem(WS_CLIENT_KEY)||'null');
    if(raw&&typeof raw==='object'){wsClient.side=raw.side==='collapsed'?'collapsed':'open';wsClient.admin=raw.admin==='open'?'open':'closed';for(const key of ['listW','propW']){const value=Number(raw[key]);wsClient[key]=Number.isFinite(value)&&value>0&&value<4000?Math.round(value):0;}}
  }catch{}
}
function wsClientSave(){try{localStorage.setItem(WS_CLIENT_KEY,JSON.stringify({side:wsClient.side,listW:wsClient.listW,propW:wsClient.propW,...(wsClient.admin==='open'?{admin:'open'}:{})}));}catch{}}
// 폭 가두기(설계 3.1): 저장값이든 기본값이든 이 함수 하나로 가둔다. 사이드바(펼쳤을 때), 목록, 속성(그 폭대에서 보일 때), 자세히 최소 폭의 합이
// 창 폭을 넘으면 속성부터, 그다음 목록을 최소값 쪽으로 줄인다. 저장하는 값은 사용자가 끈 값 그대로라 넓은 창에서 늘린 폭이 좁은 창을 망치지 않는다.
// 여섯째 판(12-14): 맥락 칸은 1360 이상에서 296px로 늘 보이고, 자세히는 대화 흐름이 읽히게 520px 이상을 지킨다
const WS_CLIENT_BANDS=[{min:1360,list:[340,280,440],prop:[296,264,340],detail:520},{min:1024,list:[340,280,420],prop:null,detail:400},{min:761,list:[320,280,360],prop:null,detail:360}];
function wsClientWidths(width=wsClientWidth()){
  wsClientLoad();
  const band=WS_CLIENT_BANDS.find(row=>width>=row.min);if(!band)return null;
  const fit=(value,[base,min,max])=>Math.min(max,Math.max(min,Math.round(value||base)));
  const side=width>=1024&&wsClient.side!=='collapsed'?232:0;
  let list=fit(wsClient.listW,band.list),prop=band.prop?fit(wsClient.propW,band.prop):0,over=side+list+prop+band.detail-width;
  if(over>0&&band.prop){const cut=Math.min(over,prop-band.prop[1]);prop-=cut;over-=cut;}
  if(over>0)list-=Math.min(over,list-band.list[1]);
  return {list,prop,band,side};
}
function wsClientClamp(){
  const style=typeof document!=='undefined'?document.documentElement?.style:null;if(!style?.setProperty)return;
  const widths=wsClientWidths();
  if(!widths){style.removeProperty('--ws-list-w');style.removeProperty('--ws-prop-w');return;}
  style.setProperty('--ws-list-w',`${widths.list}px`);
  if(widths.band.prop)style.setProperty('--ws-prop-w',`${widths.prop}px`);else style.removeProperty('--ws-prop-w');
  wsShellQueue();
}
function wsSideShown(){const mode=wsClientMode();return mode==='dock'?wsClient.side!=='collapsed':mode==='overlay'&&wsClient.overlay;}
// <html>의 접힘과 겹쳐 뜸 표시, 겹쳐 뜬 동안만 다는 대화상자 표시(결재판 qdModalOpen도 이것을 보고 물러난다), 제목줄 단추의 상태를 맞춘다.
function wsSideSync(){
  if(typeof document==='undefined')return;
  wsClientLoad();
  const dropped=wsClient.overlay&&wsClientMode()!=='overlay';if(dropped)wsClient.overlay=false;
  const root=document.documentElement;
  if(root?.dataset){
    if(wsClient.side==='collapsed')root.dataset.wsSide='collapsed';else delete root.dataset.wsSide;
    if(wsClient.overlay)root.dataset.wsSideOverlay='open';else delete root.dataset.wsSideOverlay;
  }
  const side=document.getElementById?.('ws-side');
  if(side){if(wsClient.overlay){side.setAttribute('role','dialog');side.setAttribute('aria-modal','true');}else{side.removeAttribute('role');side.removeAttribute('aria-modal');}}
  const shown=wsSideShown();
  for(const button of document.querySelectorAll?.('.ws-side-toggle')||[]){button.setAttribute('aria-expanded',String(shown));button.setAttribute('aria-label',shown?'메뉴 접기':'메뉴 펴기');}
  if(dropped&&typeof syncWorkspaceBackgroundInert==='function')syncWorkspaceBackgroundInert();
}
function wsSideOverlay(open,{focus=true}={}){
  const next=Boolean(open)&&wsClientMode()==='overlay';
  if(next===wsClient.overlay){wsSideSync();return;}
  wsClient.overlay=next;wsSideSync();syncWorkspaceBackgroundInert();
  if(!focus)return;
  if(next)requestAnimationFrame(()=>(document.querySelector('#ws-side .ws-side-link[aria-current="page"]')||document.querySelector('#ws-side .ws-side-link'))?.focus({preventScroll:true}));
  else document.querySelector('.ws-side-toggle')?.focus({preventScroll:true});
}
function wsSideToggle(){
  const mode=wsClientMode();if(mode==='phone')return;
  if(mode==='overlay'){wsSideOverlay(!wsClient.overlay);return;}
  wsClient.side=wsClient.side==='collapsed'?'open':'collapsed';wsClientSave();
  wsSideSync();wsClientClamp();syncWorkspaceModuleGeometry();
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(syncWorkspaceModuleGeometry);
}
// 층 규칙(설계 3.2): 「위에 무언가 열려 있다」는 판정 하나를 사무실 글쇠, Ctrl K, Esc 차례가 같이 쓴다.
function wsLayerOpen(){
  if(typeof document==='undefined')return false;
  if(wsClient.overlay||document.getElementById('overlay')?.children.length||workspaceToolsOpen())return true;
  if(document.querySelector('.ws-menu:not([hidden])'))return true;
  // 숨겨 둔 서랍(hidden, inert)은 세지 않는다
  return Boolean(document.querySelector('dialog[open],:is([role="dialog"],[role="alertdialog"],[aria-modal="true"]):not([hidden],[inert])'));
}
// 겹쳐 뜬 사이드바 위에 또 떠 있는 층(대화상자, 명령창, 메뉴, 도구 서랍). 사이드바 자신(role=dialog)은 세지 않는다(카본 K1)
function wsModalAboveSide(){
  if(typeof document==='undefined')return false;
  if(document.getElementById('overlay')?.children.length||workspaceToolsOpen())return true;
  if(document.querySelector('.ws-menu:not([hidden])'))return true;
  return Boolean(document.querySelector('dialog[open],:is([role="dialog"],[role="alertdialog"],[aria-modal="true"]):not([hidden],[inert],#ws-side)'));
}
// Ctrl \ 는 사이드바를 접고 편다(입력칸 안에서도 먹는다. 글자 뜻이 없는 조합이다). 한국어 자판의 ₩ 자리(IntlYen)도 받는다.
// 겹쳐 뜬 사이드바(761~1023)는 Esc와 바깥 누름으로 닫고, 열린 동안 Tab은 사이드바와 제목줄 단추 안에서만 돈다.
// 그 위에 다른 층이 떠 있으면 Ctrl \, Esc, Tab 모두 그 층에 맡긴다(초점을 대화상자 밖으로 끌어내지 않는다).
function wsSideKey(event){
  if(event.defaultPrevented||event.isComposing||event.keyCode===229)return;
  const slash=event.code==='Backslash'||event.code==='IntlYen'||event.key==='\\'||event.key==='₩';
  if(slash&&(event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey){
    if(typeof state==='undefined'||!document.querySelector('.app-shell.synk-workspace'))return;
    if(wsClient.overlay){if(wsModalAboveSide())return;event.preventDefault();wsSideOverlay(false);return;}
    if(wsLayerOpen()||wsClientMode()==='phone')return;
    event.preventDefault();wsSideToggle();return;
  }
  if(!wsClient.overlay)return;
  if(event.key==='Escape'){if(wsModalAboveSide())return;event.preventDefault();event.stopPropagation();wsSideOverlay(false);return;}
  if(event.key!=='Tab'||wsModalAboveSide())return;
  const side=document.getElementById('ws-side'),toggle=document.querySelector('.ws-side-toggle');
  const targets=[toggle,...(side?.querySelectorAll('a[href],button:not(:disabled),select:not(:disabled)')||[])].filter(node=>node&&node.getClientRects().length);
  if(!targets.length)return;
  const first=targets[0],last=targets.at(-1),active=document.activeElement;
  if(!targets.includes(active)){event.preventDefault();(event.shiftKey?last:first).focus();}
  else if(event.shiftKey&&active===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&active===last){event.preventDefault();first.focus();}
}
// 「관리」 묶음 접기: 대표만 가끔 쓰는 칸이라 접어 두고, 펼침은 이 기기에 기억한다(synk.workspace.client). 지금 보는 쪽이 그 안이면 늘 펼쳐 그린다
function wsSideFold(button){
  const open=button.getAttribute('aria-expanded')!=='true',list=document.getElementById(button.getAttribute('aria-controls')||'');
  if(!open&&list?.querySelector?.('[aria-current="page"]'))return;
  button.setAttribute('aria-expanded',String(open));if(list)list.hidden=!open;
  wsClient.admin=open?'open':'closed';wsClientSave();
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('keydown',wsSideKey,true);
  document.addEventListener('click',event=>{
    const target=event.target?.closest?.('[data-action="ws-side-toggle"],[data-action="ws-side-close"],[data-action="ws-net-retry"],[data-action="ws-side-fold"]');
    if(target){event.preventDefault();const action=target.dataset.action;if(action==='ws-side-fold')wsSideFold(target);else if(action==='ws-side-toggle')wsSideToggle();else if(action==='ws-side-close')wsSideOverlay(false);else wsNetSync('check');return;}
    // 겹쳐 뜬 사이드바에서 메뉴를 누르면 닫고 그 화면으로 간다(대화상자를 여는 「오리진 지시」도 사이드바 아래에 남지 않게).
    // 제목줄의 찾기와 명령, 계정 단추도 사이드바를 닫고 연다(카본 K1)
    if(wsClient.overlay&&event.target?.closest?.('#ws-side a[href],#ws-side button,.ws-titlebar button'))wsSideOverlay(false,{focus:false});
  });
}
// 화면을 바꿀 때 맨 위로: 넓은 화면은 #main이, 휴대폰은 창이 스크롤한다(설계 3.1). 둘 다 올려도 해가 없다.
function workspaceScrollTop(){
  if(typeof document!=='undefined'){const main=document.getElementById?.('main');if(main)main.scrollTop=0;}
  if(typeof window!=='undefined')window.scrollTo?.(0,0);
}

// ── 인터넷 연결(설계 3.1, 젤리 안내에서 옮김): 넓은 화면은 상태줄 칸, 휴대폰은 아래 탭 위 얇은 띠에 보인다. 돌아오면 화면을 조용히 새로 고치고,
// 글을 쓰는 중이면 초점이 입력칸을 완전히 떠난 뒤에 고친다(다시 그리기로 쓰던 글이 지워지지 않게) ──
const wsNet={back:false,timer:0,deferBound:false};
const wsNetOffline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
function wsIsEditable(node){return Boolean(node)&&((/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName||'')&&!node.readOnly)||Boolean(node.isContentEditable));}
function wsNetDeferClear(){if(!wsNet.deferBound)return;wsNet.deferBound=false;document.removeEventListener('focusout',wsNetOnFocusOut);}
function wsNetOnFocusOut(event){
  if(wsIsEditable(event?.relatedTarget))return;
  queueMicrotask(()=>{if(!wsNet.deferBound)return;if(wsNetOffline()){wsNetDeferClear();return;}if(wsIsEditable(document.activeElement))return;wsNetDeferClear();wsNetRefreshNow();});
}
function wsNetRefreshNow(){
  if(typeof state==='undefined'||!state?.user)return;
  const quiet=run=>{try{Promise.resolve(run()).catch(()=>{});}catch{}};
  if(typeof loadState==='function')quiet(()=>loadState({quiet:true}));
  if(typeof workspaceTurnEnsure==='function')quiet(()=>workspaceTurnEnsure({force:true}));
  if(typeof opsApprovalsLoad==='function'&&state.tab==='ops-approvals')quiet(()=>opsApprovalsLoad({quiet:true}));
  if(state.tab==='crm'&&typeof crmHubState!=='undefined'&&crmHubState){
    if(crmHubState.customersError&&typeof crmLoadCustomers==='function')quiet(()=>crmLoadCustomers({quiet:true}));
    if(crmHubState.detailError&&crmHubState.selectedKey&&typeof crmLoadCustomerDetail==='function')quiet(()=>crmLoadCustomerDetail(crmHubState.selectedKey,{quiet:true}));
    if(crmHubState.remindersError&&typeof crmLoadReminders==='function')quiet(()=>crmLoadReminders({quiet:true}));
  }
}
function wsNetRefresh(){
  if(typeof state==='undefined'||!state?.user)return 'skip';
  if(wsIsEditable(document.activeElement)){if(!wsNet.deferBound){wsNet.deferBound=true;document.addEventListener('focusout',wsNetOnFocusOut);}return 'deferred';}
  wsNetDeferClear();wsNetRefreshNow();return 'now';
}
function workspaceStatusNetHtml(){
  if(wsNetOffline())return `<button type="button" class="ws-st-net" data-ws-net="offline" data-action="ws-net-retry" title="연결을 다시 확인합니다"><i class="ws-st-live" aria-hidden="true"></i><span>연결 끊김</span><span class="ws-keyh">다시 확인</span></button>`;
  return `<span class="ws-st-net" data-ws-net="${wsNet.back?'back':'online'}"><i class="ws-st-live" aria-hidden="true"></i><span>${wsNet.back?'다시 연결됨':'연결됨'}</span></span>`;
}
// 휴대폰 연결 띠의 실제 높이를 --ws-net-h로 알려 두 알림이 띠 위로 올라서게 한다(글이 두 줄로 꺾여도 겹치지 않게, Fable F5)
function wsNetBandMeasure(band){
  const style=typeof document!=='undefined'?document.documentElement?.style:null;if(!style)return;
  const h=band&&typeof band.getBoundingClientRect==='function'?Math.ceil(band.getBoundingClientRect().height):0;
  if(h>0)style.setProperty('--ws-net-h',h+'px');else style.removeProperty('--ws-net-h');
}
function wsNetPaint(){
  if(typeof document==='undefined'||!document.body)return;
  const want=wsNetOffline()?'offline':wsNet.back?'back':'online',cell=document.querySelector('.ws-statusbar .ws-st-net');
  if(cell&&cell.dataset.wsNet!==want)cell.outerHTML=workspaceStatusNetHtml();
  const shell=document.querySelector('.app-shell.synk-workspace');let band=document.getElementById('ws-net-band');
  if(want==='offline'&&shell){
    if(!band){band=document.createElement('div');band.id='ws-net-band';band.className='ws-net-band';band.setAttribute('role','status');band.innerHTML='<span>인터넷 연결이 끊겼습니다. 연결이 돌아오면 화면을 새로 고칩니다.</span><button type="button" data-action="ws-net-retry">다시 확인</button>';document.body.append(band);}
    wsNetBandMeasure(band);
  }else if(band){band.remove();wsNetBandMeasure(null);}
}
function wsNetSync(mode='check'){
  if(typeof document==='undefined'||!document.body)return '';
  const off=mode==='offline'||(mode!=='online'&&wsNetOffline());
  if(off){wsNetDeferClear();wsNet.back=false;clearTimeout(wsNet.timer);wsNetPaint();if(mode==='check'&&typeof notify==='function')notify('아직 인터넷에 연결되지 않았습니다.');return 'offline';}
  const was=Boolean(document.querySelector('[data-ws-net="offline"]')||document.getElementById('ws-net-band'));
  const refreshed=wsNetRefresh();
  if(was){
    wsNet.back=true;clearTimeout(wsNet.timer);wsNet.timer=setTimeout(()=>{wsNet.back=false;wsNetPaint();},2400);
    if(refreshed==='deferred'&&typeof notify==='function')notify('연결이 돌아왔습니다. 입력을 마치면 최신 상태로 새로 고칩니다.');
  }
  wsNetPaint();return 'online';
}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){window.addEventListener('online',()=>wsNetSync('online'));window.addEventListener('resize',()=>{const band=document.getElementById?.('ws-net-band');if(band)wsNetBandMeasure(band);});window.addEventListener('offline',()=>wsNetSync('offline'));}

// ── 상태줄(설계 3.1): 연결, 내 차례, 늦은 일, 그 화면에서 먹는 단축키, 판 바꾸기 ──
// 내 차례는 wsTurnState의 세 상태를 그대로 따른다. 보이는 묶음이 모두 읽혔으면 「내 차례 N」(0 포함), 읽는 중이면 「확인 중」,
// 못 읽은 묶음이 하나라도 있으면 「N, 일부 못 읽음」이다. 어느 화면에서나 같은 글이고, 권한 밖 묶음은 모델이 처음부터 빼 둔다.
function workspaceStatusTurn(){
  const none={state:'loading',total:0,late:0};
  if(typeof state==='undefined'||!state.user||typeof workspaceTurnModel!=='function'||typeof wsTurnState!=='function')return none;
  try{
    const model=workspaceTurnModel(),{failed,loading}=wsTurnState(model);
    const late=typeof wsIsLate==='function'?model.items.filter(item=>wsIsLate(item,model.today)).length:0;
    return {state:failed.length?'partial':loading.length?'loading':'ready',total:model.total,late};
  }catch{return none;}
}
function workspaceStatusTurnHtml(info){
  const text=info.state==='loading'?'내 차례 확인 중':info.state==='partial'&&!info.total?'내 차례 못 읽음':`내 차례 <b>${info.total}</b>${info.state==='partial'?', 일부 못 읽음':''}`;
  return `<i class="ws-sq ${info.state==='partial'?'is-r':'is-y'}" aria-hidden="true"></i><span>${text}</span>`;
}
function workspaceStatusLateHtml(late){return `<i class="ws-sq is-r" aria-hidden="true"></i><span>늦은 일 <b>${late}</b></span>`;}
// 상태줄 글쇠 안내. 사무실에서는 고른 일의 자세히에 있는 단추 가운데 글쇠가 붙은 것(aria-keyshortcuts)만 그 단추 이름 그대로 보인다
// (맹검 12-13: 「R 답하기」, 「Ctrl Enter 처리」가 고른 일의 실제 단추와 맞지 않는다). 화면을 그린 뒤와 사무실을 다시 칠한 뒤 workspaceStatusKeysPaint가 고친다.
const WS_KEY_NAMES={Control:'Ctrl'};
function workspaceStatusKeyHtml(rows){return rows.map(([keys,label])=>`<span>${keys.map(name=>`<kbd class="ws-kbd">${escape(name)}</kbd>`).join('')}<span class="ws-keyh">${escape(label)}</span></span>`).join('');}
function workspaceOfficeKeyRows(){
  const rows=[[['J','K'],'이동']];
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return rows;
  const seen=new Set(['J','K']);
  for(const button of document.querySelectorAll('#ws-inbox-detail [aria-keyshortcuts]')){
    if(button.disabled)continue;
    const combo=String(button.getAttribute('aria-keyshortcuts')||'').trim().split(/\s+/)[0],label=String(button.dataset?.keyLabel||button.textContent||'').replace(/\s+/g,' ').trim();
    if(!combo||!label||seen.has(combo))continue;
    seen.add(combo);rows.push([combo.split('+').map(name=>WS_KEY_NAMES[name]||name),label]);
  }
  // 단추 안에 이미 보이는 글쇠 표(Ctrl Enter)는 상태줄에서 되풀이하지 않는다(다섯째 판 g). 작성기 옆 한 글자 표(R)는 단추에서 숨기므로(여섯째 판) 상태줄에 남긴다
  // 칩은 ::after(한 글쇠, 테두리 단추의 두 글쇠)나 ::before(흰 주 단추의 두 글쇠)로 그린다
  const chip=el=>{if(typeof getComputedStyle!=='function')return true;const on=pseudo=>{const style=getComputedStyle(el,pseudo);return style.display!=='none'&&style.content!=='none'&&style.content!=='normal';};return on('::after')||on('::before');};
  const shown=new Set([...(document.querySelectorAll('[data-kbd]')||[])].filter(el=>(el.getClientRects?.()||[]).length&&chip(el)).map(el=>String(el.dataset?.kbd||'').trim()));
  return rows.filter(([keys])=>!shown.has(keys.join(' ')));
}
function workspaceStatusKeyRows(){return [...(state.tab==='home'?workspaceOfficeKeyRows():[[['Ctrl','K'],'찾기와 명령']]),[['Ctrl','\\'],'메뉴']];}
function workspaceStatusKeys(){
  if(typeof state==='undefined'||state.tab==='messenger')return '';
  return `<span class="ws-st-keys" data-ws-status-keys aria-hidden="true">${workspaceStatusKeyHtml(workspaceStatusKeyRows())}</span>`;
}
function workspaceStatusKeysPaint(){
  if(typeof document==='undefined'||typeof document.querySelector!=='function'||typeof state==='undefined'||state.tab==='messenger')return;
  const node=document.querySelector('[data-ws-status-keys]');if(!node)return;
  const html=workspaceStatusKeyHtml(workspaceStatusKeyRows());
  if(node._wsHtml!==html){node.innerHTML=html;node._wsHtml=html;}
}
// 마감 창의 「지금 남은 내 차례」 글: 상태줄과 같은 세 상태라 읽는 중은 「확인 중」, 하나도 못 읽었으면 「못 읽음」이고 0건으로 덮지 않는다
function workspaceTurnCountText(info=workspaceStatusTurn()){
  if(info.state==='loading')return '확인 중';
  if(info.state==='partial'&&!info.total)return '못 읽음';
  return `${info.total}건${info.state==='partial'?', 일부 못 읽음':''}`;
}
// 사무실 자료가 올 때마다(marin-home.js workspaceTurnPaint) 상태줄 숫자와 마감 창의 내 차례 글만 그 자리에서 고친다.
function workspaceStatusPaint(){
  if(typeof document==='undefined'||typeof document.querySelector!=='function')return;
  const info=workspaceStatusTurn();
  if(typeof document.querySelectorAll==='function')for(const cell of document.querySelectorAll('[data-ws-wrap-turn]')){const text=workspaceTurnCountText(info);if(cell.textContent!==text)cell.textContent=text;}
  const button=document.querySelector('[data-ws-status-turn]');if(!button)return;
  if(button.dataset.state!==info.state||button.dataset.total!==String(info.total)){button.dataset.state=info.state;button.dataset.total=String(info.total);button.innerHTML=workspaceStatusTurnHtml(info);}
  const late=document.querySelector('[data-ws-status-late]');
  if(late){late.hidden=!info.late;if(late.dataset.total!==String(info.late)){late.dataset.total=String(info.late);late.innerHTML=workspaceStatusLateHtml(info.late);}}
}
function wsAfterRender(){wsSideSync();wsClientClamp();wsNetPaint();if(typeof wsOfficeAfterRender==='function')wsOfficeAfterRender();if(typeof trainersAfterRender==='function')trainersAfterRender();workspaceStatusKeysPaint();wsShellPaint();}
// 고른 칸 그림의 뚫린 세부(gk)는 그 자리의 실제 바탕색이다. 반투명 바탕을 겹쳐 계산해 CSSOM으로 넣는다(사이드바와 아래 탭은 --v5e-knock, 탭 막대는 --v5f-knock)
function wsSolidBg(el){
  const parse=text=>{const n=(String(text).match(/[\d.]+/g)||[]).map(Number);return {r:n[0]||0,g:n[1]||0,b:n[2]||0,a:n.length>3?n[3]:(n.length?1:0)};};
  const layers=[];
  for(let node=el;node&&node.nodeType===1;node=node.parentElement){const color=parse(getComputedStyle(node).backgroundColor);if(color.a>0){layers.push(color);if(color.a>=1)break;}}
  let out={r:10,g:10,b:10};
  for(let i=layers.length-1;i>=0;i--){const c=layers[i];out={r:c.r*c.a+out.r*(1-c.a),g:c.g*c.a+out.g*(1-c.a),b:c.b*c.a+out.b*(1-c.a)};}
  return `rgb(${Math.round(out.r)},${Math.round(out.g)},${Math.round(out.b)})`;
}
function wsKnockPaint(){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function'||typeof getComputedStyle!=='function')return;
  for(const el of document.querySelectorAll('.ws-side-link[aria-current="page"],.ws-tab[aria-current="page"]')){const color=wsSolidBg(el);if(el.style.getPropertyValue('--v5e-knock')!==color)el.style.setProperty('--v5e-knock',color);}
  const bar=document.querySelector('.ws-tabbar');
  if(bar&&getComputedStyle(bar).display!=='none'){const color=wsSolidBg(bar);if(bar.style.getPropertyValue('--v5f-knock')!==color)bar.style.setProperty('--v5f-knock',color);}
}
// 찾기 칸은 사무실 목록 칸 위에 맞춘다(목록 칸의 세로선과 같은 축). 다른 화면도 본문 칸 왼쪽에서 목록 칸 폭만큼의 같은 자리에 둬서
// 메뉴를 옮겨도 제목줄이 움직이지 않는다(일곱째 다듬기). 휴대폰이면 제자리로 돌아간다
function wsSearchAlign(){
  if(typeof document==='undefined'||typeof document.querySelector!=='function')return;
  const center=document.querySelector('.ws-titlebar .ws-tb-c');if(!center)return;
  let box=document.getElementById?.('ws-inbox-list')?.getBoundingClientRect?.();
  if(!box?.width){const main=document.getElementById?.('main')?.getBoundingClientRect?.(),list=Number(wsClientWidths()?.list)||340;if(main?.width)box={left:main.left,width:Math.min(main.width,list)};}
  if(!box||!box.width||wsClientWidth()<=760){if(center.classList.contains('v5e-al'))center.classList.remove('v5e-al');return;}
  // 메뉴를 접거나 창이 좁으면 목록 칸이 제목줄 가운데 칸보다 왼쪽에서 시작한다. 찾기 칸은 가운데 칸 안에서 8px 들어가 시작하고(메뉴 단추와 떨어지게) 오른쪽 끝만 목록 칸에 맞춘다
  const at=center.getBoundingClientRect(),from=Math.max(8,box.left-at.left+8),x=`${Math.round(from)}px`,w=`${Math.round(box.left+box.width-8-at.left-from)}px`;
  if(!center.classList.contains('v5e-al'))center.classList.add('v5e-al');
  if(center.style.getPropertyValue('--v5e-sx')!==x)center.style.setProperty('--v5e-sx',x);
  if(center.style.getPropertyValue('--v5e-sw')!==w)center.style.setProperty('--v5e-sw',w);
}
function wsShellPaint(){wsKnockPaint();wsSearchAlign();}
// 창 크기, 바탕 색, 폭 손잡이와 사이드바 접기가 바뀌면 다음 그림 틀에 한 번만 다시 잰다
function wsShellQueue(){
  if(wsClient.shellQueued||typeof requestAnimationFrame!=='function')return;
  wsClient.shellQueued=true;requestAnimationFrame(()=>{wsClient.shellQueued=false;wsShellPaint();});
}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){window.addEventListener('resize',wsShellQueue);window.addEventListener('synk:lobby-theme',wsShellQueue);}
// 회사 이름 옆 작은 네모(사업 색은 표시에만).
function workspaceCompanyMark(company){return company?`<i class="ws-co" data-co="${escape(company)}" aria-hidden="true"></i>`:'';}

function workspaceHasContextMenu(){if(typeof state==='undefined')return false;const view=workspacePrimaryView();return view==='workroom'||view==='social'&&(typeof waFeature!=='function'||waFeature('social'));}
function workspaceToolsOpen(){return typeof state!=='undefined'&&Boolean(state.workspaceToolsOpen);}
function workspaceBlocksBackground(){return workspaceToolsOpen()||wsClient.overlay;}
function workspaceFeltIcon(view){
  const glyph={home:'sun',workroom:'edit',tips:'inbox',marketing:'search',messenger:'chat',members:'users',admin:'users',settings:'settings',bell:'bell',user:'user',external:'external',lock:'lock'}[view]||'grid';
  return `<span class="ws-nav-glyph" aria-hidden="true">${icon(glyph)}</span>`;
}
function workspaceInlineSubnav(demoMode=false){
  if(demoMode){
    return `<nav class="ws-subnav" aria-label="데모 현황 보기"><div class="ws-subnav-tabs">${[['overview','이번 주 비교'],['history','전체 추이'],['analysis','상세 분석']].map(([id,label])=>{const active=state.tab===id;return `<button type="button" class="ws-subnav-tab ${active?'active':''}" data-action="report-view" data-view="${id}" aria-current="${active?'page':'false'}">${escape(label)}</button>`;}).join('')}</div></nav>`;
  }
  const view=workspacePrimaryView();
  if(view==='workroom'){
    const rows=[['desk','제작 데스크'],['trends','트렌드·레퍼런스'],['tools','제작 도구'],['clients','고객 관리'],['pages','내 관리 페이지'],['stories','내 글감']].filter(([id])=>waWorkroomViews().includes(id));
    if(rows.length<=1)return '';
    return `<nav class="ws-subnav" aria-label="작업실 세부 메뉴"><div class="ws-subnav-tabs">${rows.map(([id,label])=>{const active=typeof wr!=='undefined'&&wr.view===id;return `<button type="button" class="ws-subnav-tab ${active?'active':''}" data-action="workroom-view" data-tab="${id}" aria-current="${active?'page':'false'}">${escape(label)}</button>`;}).join('')}</div></nav>`;
  }
  if(view==='social'&&(typeof waFeature!=='function'||waFeature('social'))){
    const current=state.tab==='social'&&typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'';
    const turn=typeof snsSimple!=='undefined'&&snsSimple.data&&typeof ssMyTurn==='function'?ssMyTurn(snsSimple.data):0;
    return `<nav class="ws-subnav" aria-label="SNS 세부 메뉴"><div class="ws-subnav-tabs">${[['map','나라 지도'],['today','오늘'],['results','성과'],['accounts','계정']].map(([id,label])=>{const active=current===id;return `<button type="button" class="ws-subnav-tab ${active?'active':''}" data-action="social-view" data-view="${id}" aria-current="${active?'page':'false'}"><span>${escape(label)}</span>${id==='today'&&turn?`<b class="nav-count social-turn" aria-label="내 차례 ${turn}">${turn}</b>`:''}</button>`;}).join('')}</div></nav>`;
  }
  return '';
}
// 왼쪽 메뉴(넓은 화면, 12-13 클라이언트): 맨 위 회사 자리(로고와 회사 고르기), 가운데 메뉴 칸(따로 스크롤), 「회사」와 「관리」 묶음은 늘 펼쳐 둔다.
// 줄의 출처와 차례는 그대로다(주 메뉴의 has(id), 회사 줄, 체험 의견, workspaceUtilityTabs()의 관리 줄, 데모 분기). 휴대폰에서는 숨고 아래 탭과 「더보기」 시트가 같은 동작을 맡는다.
function workspaceCrmBadge(){
  const n=typeof crmNavBadgeCount==='function'?crmNavBadgeCount():0;
  return `<b class="ws-turn-count" data-crm-nav-count aria-hidden="true" ${n?'':'hidden'}>${n>99?'99+':n||''}</b><span class="sr-only" data-crm-nav-sr>${n?`, 긴급 ${n}건`:''}</span>`;
}
function workspaceTurnBadge(){
  const turn=typeof workspaceTurnTotal==='function'?workspaceTurnTotal():0;
  return `<b class="ws-turn-count" data-ws-turn-count aria-hidden="true" ${turn?'':'hidden'}>${turn>99?'99+':turn||''}</b><span class="sr-only" data-ws-turn-sr>${turn?`, 내 차례 ${turn}개`:''}</span>`;
}
function workspaceSideNav(demoMode=false){
  wsClientLoad();
  const view=workspacePrimaryView();
  const access=typeof waAccess==='function'?waAccess():null;
  const row=(label,glyph,action,attrs,{current=false,href='',extra='',sub='',mark=''}={})=>{const tag=href?'a':'button',open=href?`<a class="ws-side-link" href="${href}"`:'<button type="button" class="ws-side-link"';return `<li>${open} data-action="${action}" ${attrs} ${current?'aria-current="page"':''}><span class="ws-side-ic" aria-hidden="true">${mark||workspaceShellGlyph(glyph)}</span><span class="ws-side-label">${escape(label)}</span>${extra}</${tag}>${sub}</li>`;};
  const sub=rows=>rows.length?`<ul class="ws-side-sub">${rows.join('')}</ul>`:'';
  const subRow=(label,action,attrs,current,extra='')=>`<li><button type="button" class="ws-side-sublink" data-action="${action}" ${attrs} ${current?'aria-current="page"':''}><span>${escape(label)}</span>${extra}</button></li>`;
  const brand=`<a class="ws-side-brand" href="/?tab=home" data-action="tab" data-tab="home" aria-label="SYNK Workspace 사무실"><img class="brand-logo" src="/brand-logo.svg" alt="" width="88" height="22"></a>`;
  const nav=(label,org,body)=>`<nav class="ws-side" id="ws-side" aria-label="${label}"${wsClient.overlay?' role="dialog" aria-modal="true"':''}><div class="ws-side-org v5e-head">${org}</div><div class="ws-side-scroll" id="ws-side-scroll">${body}</div></nav><button type="button" class="ws-side-scrim" data-action="ws-side-close" tabindex="-1" aria-label="메뉴 닫기"></button>`;
  if(demoMode){
    const demoRows=[['overview','이번 주 비교','sns'],['history','전체 추이','board'],['analysis','상세 분석','health']].map(([id,label,glyph])=>row(label,glyph,'report-view',`data-view="${id}"`,{current:state.tab===id})).join('');
    const exits=[['home','사무실','office'],['messenger','메신저','chat'],['workroom','만들기','make']].map(([id,label,glyph])=>row(label,glyph,'tab',`data-tab="${id}"`)).join('');
    return nav('데모 메뉴',brand,`<p class="ws-side-head">데모 현황 보기</p><ul class="ws-side-list">${demoRows}</ul><p class="ws-side-head">실제 공간으로 나가기</p><ul class="ws-side-list">${exits}</ul>`);
  }
  // 「사무실」 줄의 내 차례 수는 어느 화면에서나 보인다. 오래된 자료만 다시 읽는다(60초).
  if(state.user&&typeof workspaceTurnEnsure==='function'&&typeof queueMicrotask==='function')queueMicrotask(()=>workspaceTurnEnsure());
  const tabs=workspaceAvailableTabs().map(([id])=>id),has=id=>tabs.includes(id);
  const companies=typeof waCatalog==='function'&&access?waCatalog().companies.filter(item=>access.companies.includes(item.id)):[];
  const scope=companies.length>1?`<label class="ws-side-scope"><span class="sr-only">보는 회사</span><select data-wa-company aria-label="화면에 표시할 회사 범위"><option value="all">겸임 업무 모두</option>${companies.map(item=>`<option value="${escape(item.id)}" ${wa.company===item.id?'selected':''}>${escape(item.name)}</option>`).join('')}</select>${WS_SCOPE_GLYPH}</label>`:'';
  const socialTurn=typeof snsSimple!=='undefined'&&snsSimple.data&&typeof ssMyTurn==='function'?ssMyTurn(snsSimple.data):0;
  const socialSection=state.tab==='social'&&typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'';
  const socialSub=view==='social'&&typeof waFeature==='function'&&waFeature('social')?sub([['map','나라 지도'],['today','오늘'],['results','성과'],['accounts','계정']].map(([id,label])=>subRow(label,'social-view',`data-view="${id}"`,socialSection===id,id==='today'&&socialTurn?`<b class="nav-count social-turn" aria-hidden="true">${socialTurn}</b><span class="sr-only">, 내 차례 ${socialTurn}개</span>`:''))):'';
  const wrViews=typeof waWorkroomViews==='function'?waWorkroomViews():[];
  const workroomSub=view==='workroom'?sub([['desk','제작 데스크'],['trends','트렌드 · 레퍼런스'],['tools','제작 도구'],['clients','고객 관리'],['pages','내 관리 페이지'],['stories','내 글감']].filter(([id])=>wrViews.includes(id)).map(([id,label])=>subRow(label,'workroom-view',`data-tab="${id}"`,typeof wr!=='undefined'&&wr.view===id))):'';
  // 「사무실」과 「내 차례」를 「사무실」 한 줄로 합쳤다(설계 3.1). 내 차례 배지는 이 줄에 달린다.
  const main=[
    row('사무실','office','tab','data-tab="home"',{href:'/?tab=home',current:view==='home',extra:workspaceTurnBadge()}),
    has('crm')?row('고객','people','tab','data-tab="crm"',{href:'/?tab=crm',current:view==='crm',extra:workspaceCrmBadge()}):'',
    has('messenger')?row('메신저','chat','tab','data-tab="messenger"',{href:'/?tab=messenger',current:view==='messenger',extra:'<b class="messenger-unread" hidden></b>'}):'',
    has('social')?row('SNS','sns','tab','data-tab="social"',{href:'/?tab=social',current:view==='social',sub:socialSub}):'',
    has('workroom')?row('만들기','make','tab','data-tab="workroom"',{href:'/?tab=workroom',current:view==='workroom',sub:workroomSub}):'',
    has('members')?row('사람','person','tab','data-tab="members"',{href:'/?tab=members',current:view==='members'}):'',
    has('research')?row('수집함','collect','tab','data-tab="research"',{href:'/?tab=research',current:view==='research'}):'',
  ].join('');
  // 회사 줄은 뜻을 가진 그림을 둔다(유학 정착은 깃발, 강의는 글 줄이 적힌 화면).
  const companyRows=[
    has('path')?row('LIFE 유학 정착 상담','flag','tab','data-tab="path"',{href:'/?tab=path',current:view==='path'}):'',
    has('lectures')?row('ACADEMY AI 강의','lecture','tab','data-tab="lectures"',{href:'/?tab=lectures',current:view==='lectures'}):'',
    has('trainers')?row('ACADEMY 강사','trainer','tab','data-tab="trainers"',{href:'/?tab=trainers',current:view==='trainers'}):'',
  ].join('');
  const feedback=typeof waFeature==='function'&&waFeature('feedback')?`<li><a class="ws-side-link" href="/trial-feedback/"><span class="ws-side-ic" aria-hidden="true">${workspaceShellGlyph('feedback')}</span><span class="ws-side-label">체험 의견</span></a></li>`:'';
  const utility=workspaceUtilityTabs().map(([id])=>id);
  const adminRows=[
    utility.includes('admin')?row('관리자','admin','tab','data-tab="admin"',{href:'/?tab=admin',current:view==='admin'}):'',
    utility.includes('ops-approvals')?row('운영 승인함','approvals','tab','data-tab="ops-approvals"',{href:'/?tab=ops-approvals',current:view==='ops-approvals',extra:typeof opsApprovalsBadge==='function'?opsApprovalsBadge():''}):'',
    utility.includes('origin-board')?row('오리진 지시','flag','origin-directive','aria-haspopup="dialog"'):'',
    utility.includes('origin-board')?row('오리진 현황판','board','tab','data-tab="origin-board"',{href:'/?tab=origin-board',current:view==='origin-board',extra:typeof originBoardBadge==='function'?originBoardBadge():''}):'',
    utility.includes('ops-health')?row('운영 현황','health','tab','data-tab="ops-health"',{href:'/?tab=ops-health',current:view==='ops-health',extra:typeof opsrBadgeSummary==='function'?opsrBadgeSummary():''}):'',
    utility.includes('settings')?row('설정','settings','tab','data-tab="settings"',{href:'/?tab=settings',current:view==='settings'}):'',
  ].join('');
  const companyGroup=companyRows||feedback?`<p class="ws-side-head">회사</p><ul class="ws-side-list">${companyRows}${feedback}</ul>`:'';
  // 「관리」는 접는 묶음이다(wsSideFold). 지금 보는 쪽이 그 안이면 펼쳐 그린다
  const adminOpen=wsClient.admin==='open'||adminRows.includes('aria-current="page"');
  const adminGroup=adminRows?`<button type="button" class="ws-side-head v5-fold" data-action="ws-side-fold" aria-expanded="${adminOpen}" aria-controls="ws-side-admin"><span>관리</span>${workspaceShellGlyph('chev')}</button><ul class="ws-side-list" id="ws-side-admin"${adminOpen?'':' hidden'}>${adminRows}</ul>`:'';
  return nav('워크스페이스 메뉴',`${brand}${scope}`,`<ul class="ws-side-list">${main}</ul>${companyGroup}${adminGroup}`);
}
// 휴대폰 아래 탭: 사무실(내 차례 배지), 고객, 메신저, SNS(볼 수 있을 때만), 더보기. 「더보기」는 도구 서랍(#ws-tools-drawer)을 아래 시트로 연다.
function workspaceTabBar(demoMode=false){
  const view=workspacePrimaryView(),open=workspaceToolsOpen();
  const tabs=demoMode?[]:workspaceAvailableTabs().map(([id])=>id);
  const tab=(label,glyph,id,current,badge='')=>`<a class="ws-tab" href="/?tab=${id}" data-action="tab" data-tab="${id}" ${current?'aria-current="page"':''}>${workspaceShellGlyph(glyph)}<span>${escape(label)}</span>${badge}</a>`;
  const items=demoMode?'':[
    tab('사무실','office','home',view==='home',workspaceTurnBadge()),
    tabs.includes('crm')?tab('고객','people','crm',view==='crm',workspaceCrmBadge()):'',
    tabs.includes('messenger')?tab('메신저','chat','messenger',view==='messenger','<b class="messenger-unread" hidden></b>'):'',
    tabs.includes('social')?tab('SNS','sns','social',view==='social'):'',
  ].join('');
  const elsewhere=!demoMode&&!['home','crm','messenger','social'].includes(view);
  const adminBadge=!demoMode&&typeof isAdmin==='function'&&isAdmin()?workspaceAdminBadgeMarkup():'';
  return `<nav class="ws-tabbar" aria-label="아래 메뉴">${items}<button type="button" class="ws-tab" id="ws-tools-toggle" data-action="workspace-tools-toggle" aria-haspopup="dialog" aria-controls="ws-tools-drawer" aria-expanded="${open}" ${elsewhere?'aria-current="page"':''}>${workspaceShellGlyph('more')}<span>더보기</span>${adminBadge}</button></nav>`;
}
// 바탕 색 고르기(종이 · 검정, 12-06. 노랑은 입구에만). 그리는 일과 기억은 <head>의 workspace-theme.js가 맡는다
function workspaceThemePick(where){return typeof window!=='undefined'&&window.SynkLobbyTheme?window.SynkLobbyTheme.html(where):'';}
function workspaceToolsDrawer(demoMode=false){
  const view=workspacePrimaryView(),open=workspaceToolsOpen();
  const name=state.user?.name||'',initial=Array.from((name||'나').trim())[0]||'나';
  const access=typeof waAccess==='function'?waAccess():null;
  const companies=!demoMode&&typeof waCatalog==='function'&&access?waCatalog().companies.filter(row=>access.companies.includes(row.id)):[];
  const membership=!demoMode&&typeof waMembershipText==='function'?waMembershipText(access):'가상 데이터 미리보기';
  const drawerButton=(label,glyph,action,attrs='',active=false,badge='')=>`<button type="button" class="ws-tools-link ${active?'active':''}" data-action="${action}" ${attrs} aria-current="${active?'page':'false'}"><span class="ws-tools-link-main">${icon(glyph)}<span>${escape(label)}</span></span>${badge||icon('right')}</button>`;
  const adminGroup=!demoMode&&isAdmin()?`<section class="ws-tools-group" data-tools-group="admin" aria-label="관리자"><div class="ws-tools-group-title">관리자</div>${drawerButton('관리자','users','tab','data-tab="admin"',view==='admin')}${typeof opsApprovalsPage==='function'?drawerButton('운영 승인함','check','tab','data-tab="ops-approvals"',view==='ops-approvals',typeof opsApprovalsBadge==='function'?opsApprovalsBadge():''):''}${typeof originBoardPage==='function'?`${drawerButton('오리진 지시','megaphone','origin-directive','aria-haspopup="dialog"')}${drawerButton('오리진 현황판','grid','tab','data-tab="origin-board"',view==='origin-board',typeof originBoardBadge==='function'?originBoardBadge():'')}`:''}${drawerButton('운영 현황','chart','tab','data-tab="ops-health"',view==='ops-health',typeof opsrBadgeSummary==='function'?opsrBadgeSummary():'')}</section>`:'';
  const scopeBox=companies.length>1?`<div class="ws-tools-scope"><label>회사 범위 보기<select data-wa-company><option value="all">겸임 업무 모두</option>${companies.map(row=>`<option value="${escape(row.id)}" ${wa.company===row.id?'selected':''}>${escape(row.name)}</option>`).join('')}</select></label></div>`:'';
  const primaryGroup=demoMode
    ?`<section class="ws-tools-group" data-tools-group="demo" aria-label="데모 보기"><div class="ws-tools-group-title">데모 현황 보기</div>${[['overview','이번 주 비교','chart'],['history','전체 추이','clock'],['analysis','상세 분석','grid']].map(([id,label,glyph])=>drawerButton(label,glyph,'report-view',`data-view="${id}"`,state.tab===id)).join('')}</section><section class="ws-tools-group" data-tools-group="primary" aria-label="실제 공간으로 이동"><div class="ws-tools-group-title">실제 공간으로 나가기</div>${[['home','내 업무','sun'],['messenger','메신저','chat'],['workroom','작업실','edit']].map(([id,label,glyph])=>drawerButton(label,glyph,'tab',`data-tab="${id}"`,false)).join('')}</section>`
    :`<section class="ws-tools-group" data-tools-group="primary" aria-label="주요 업무 공간"><div class="ws-tools-group-title">주요 업무 공간</div>${workspaceAvailableTabs().map(([id,label,glyph])=>{const badge=id==='messenger'?'<b class="messenger-unread" hidden></b>':id==='crm'?workspaceCrmBadge():'';return drawerButton(workspaceNavDisplayLabel(id,label),glyph,'tab',`data-tab="${id}"`,view===id,badge);}).join('')}${typeof waFeature==='function'&&waFeature('feedback')?`<a class="ws-tools-link" href="/trial-feedback/"><span class="ws-tools-link-main">${icon('chart')}<span>체험 의견</span></span>${icon('external')}</a>`:''}</section>`;
  const wrViews=!demoMode&&typeof waWorkroomViews==='function'?waWorkroomViews():[];
  const wrActive=view==='workroom'&&typeof wr!=='undefined'?wr.view:'';
  const socialActive=view==='social'&&typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'';
  const canWorkroom=sec=>typeof waFeature==='function'&&typeof waViewAllowed==='function'&&waFeature(sec==='pages'?'pages':'production')&&waViewAllowed('workroom',sec)&&wrViews.includes(sec);
  const canSocial=!demoMode&&typeof waFeature==='function'&&typeof waViewAllowed==='function'&&waFeature('social')&&waViewAllowed('social');
  const growthItems=demoMode?[]:[
    canWorkroom('trends')?drawerButton('수집','search','wa-open','data-tab="workroom" data-section="trends"',wrActive==='trends'):'',
    canWorkroom('desk')?drawerButton('제작','edit','wa-open','data-tab="workroom" data-section="desk"',wrActive==='desk'):'',
    canWorkroom('tools')?drawerButton('제작 도구','grid','wa-open','data-tab="workroom" data-section="tools"',wrActive==='tools'):'',
    canSocial?drawerButton('오늘','sun','wa-open','data-tab="social" data-section="today"',socialActive==='today'):'',
    canSocial?drawerButton('지도','globe','wa-open','data-tab="social" data-section="map"',socialActive==='map'):'',
    canWorkroom('pages')?drawerButton('내 관리 페이지','link','wa-open','data-tab="workroom" data-section="pages"',wrActive==='pages'):'',
  ].filter(Boolean);
  const growthGroup=growthItems.length?`<section class="ws-tools-group" data-tools-group="growth" aria-label="공용 성장 도구"><div class="ws-tools-group-title">공용 성장 도구</div>${growthItems.join('')}</section>`:'';
  const personalGroup=demoMode?'':`<section class="ws-tools-group" data-tools-group="personal" aria-label="개인 업무와 찾기"><div class="ws-tools-group-title">개인 업무와 찾기</div>${drawerButton('찾기','search','command')}${drawerButton('내 할 일','check','marin-workroom-panel','data-panel="tasks"')}${drawerButton('저장한 메시지','bookmark','marin-workroom-panel','data-panel="saved"')}${typeof openMarinProfile==='function'?drawerButton('내 업무 카드','user','marin-profile'):''}${isAdmin()?`${drawerButton('직원 초대','plus','invite')}${drawerButton('초대 관리','users','wa-invites')}`:''}</section>`;
  // 오프라인 한국어 교육 보관(12-12)으로 관리자가 아닌 직원은 이 묶음에 남는 단추가 없다. 단추가 없으면 제목만 남지 않게 묶음째 그리지 않는다.
  const utilityItems=demoMode?[]:workspaceUtilityTabs().filter(([id])=>!['admin','ops-approvals','origin-board','ops-health','tips','collected','workflow-board','rsi'].includes(id)).map(([id,label,glyph])=>drawerButton(label,glyph,'tab',`data-tab="${id}"`,view===id));
  const utilityGroup=utilityItems.length?`<section class="ws-tools-group" data-tools-group="utility" aria-label="회사와 관리"><div class="ws-tools-group-title">회사와 관리</div>${utilityItems.join('')}</section>`:'';
  const accountGroup=`<section class="ws-tools-group" data-tools-group="account" aria-label="계정과 기기"><div class="ws-tools-group-title">계정과 기기</div>${workspaceThemePick('drawer')}${demoMode?'':`${drawerButton('로그인 정보','lock','account-login-info')}${drawerButton('SYNK ID','user','synk-id-account')}${drawerButton('이 기기의 알림','bell','device-notifications-open')}${state.platformUrl?`<a class="ws-tools-link" href="${escape(state.platformUrl)}" rel="noreferrer" referrerpolicy="no-referrer"><span class="ws-tools-link-main">${icon('globe')}<span>SYNK 플랫폼</span></span>${icon('external')}</a>`:''}`}${drawerButton('로그아웃','logout','logout')}</section>`;
  return `<button type="button" class="ws-tools-scrim" id="ws-tools-scrim" data-action="workspace-tools-close" aria-label="더보기 닫기" ${open?'':'hidden inert aria-hidden="true"'}></button><aside class="ws-tools-drawer" id="ws-tools-drawer" role="dialog" aria-modal="true" aria-label="더보기" ${open?'':'hidden inert aria-hidden="true"'}><header class="ws-tools-head"><div class="ws-tools-user">${workspaceAvatar(name||'내 계정',{id:String(state.user?.id||'')})}<div><strong>${escape(name||'내 계정')}</strong><small>${escape(membership)}</small></div></div><button type="button" class="icon-button" data-action="workspace-tools-close" aria-label="더보기 닫기">${icon('close')}</button></header><div class="ws-tools-body">${adminGroup}${scopeBox}${primaryGroup}${growthGroup}${personalGroup}${utilityGroup}${accountGroup}</div></aside>`;
}
// 제목줄(설계 3.1): 왼쪽 사이드바 접기(Ctrl \), 가운데 찾기와 명령(Ctrl K), 오른쪽 계정 이름표(문서 전체에 하나). 데모에서는 찾기와 계정을 그리지 않는다.
// 제목줄, 상태줄, 메뉴, 알림에는 대화상자 표시를 붙이지 않는다(결재판 qdModalOpen이 그 둘을 모달로 읽는다).
function workspaceTitleBar(demoMode=false){
  const signed=Boolean(state.user)&&!demoMode,shown=wsSideShown(),name=state.user?.name||'';
  const toggle=`<button type="button" class="ws-ib ws-side-toggle" data-action="ws-side-toggle" aria-controls="ws-side" aria-expanded="${shown}" aria-keyshortcuts="Control+Backslash" aria-label="${shown?'메뉴 접기':'메뉴 펴기'}" title="메뉴 접고 펴기  Ctrl \\">${workspaceShellGlyph('sidebar')}</button>`;
  const command=signed?`<button type="button" class="ws-tb-cmd" data-action="command" aria-keyshortcuts="Control+K">${workspaceShellGlyph('search')}<span>찾기와 명령</span><kbd class="ws-kbd" aria-hidden="true">Ctrl</kbd><kbd class="ws-kbd" aria-hidden="true">K</kbd></button>`:'';
  const me=signed?`<button type="button" class="ws-tb-me" data-action="marin-account" aria-haspopup="dialog" aria-label="${escape(name||'내')} 계정 메뉴" title="${escape(name||'내 계정')}">${workspaceAvatar(name||'나',{id:state.user?.id||''})}</button>`:'';
  return `<header class="ws-titlebar"><div class="ws-tb-l">${toggle}</div><div class="ws-tb-c">${command}</div><div class="ws-tb-r">${me}</div></header>`;
}
function workspaceStatusBar(demoMode=false){
  const theme=workspaceThemePick('status');
  if(demoMode||!state.user)return `<footer class="ws-statusbar">${workspaceStatusNetHtml()}<span class="ws-sp"></span>${theme}</footer>`;
  const info=workspaceStatusTurn();
  return `<footer class="ws-statusbar">${workspaceStatusNetHtml()}<button type="button" class="ws-st-turn" data-action="ws-inbox" data-ws-status-turn data-state="${info.state}" data-total="${info.total}">${workspaceStatusTurnHtml(info)}</button><span class="ws-st-late" data-ws-status-late data-total="${info.late}" ${info.late?'':'hidden'}>${workspaceStatusLateHtml(info.late)}</span><span class="ws-sp"></span>${workspaceStatusKeys()}${theme}</footer>`;
}
function workspaceAppShell(content,{entering=false}={}){
  const share=isMarketingWorkspace()&&typeof isDemoMode==='function'&&!isDemoMode()&&typeof workspaceShareButton==='function'?workspaceShareButton():'';
  const demo=isMarketingWorkspace()&&typeof demoBanner==='function'?demoBanner():'',demoMode=typeof isDemoMode==='function'&&isDemoMode();
  const tools=demoMode?demo:(demo||share?`<div class="workspace-page-tools">${demo}${share}</div>`:'');
  const open=workspaceToolsOpen();
  // 접힘 표시를 그리기 전에 <html>에 붙여 첫 화면이 펼쳤다 접히며 흔들리지 않게 한다.
  wsSideSync();wsClientClamp();
  return `<div class="app-shell synk-workspace" data-tools-open="${open}" data-view="${state.tab}" data-home-section="office" data-messenger-view="${workspaceModule.messengerView==='room'?'room':'list'}" data-demo="${demoMode}" data-growth-home="${state.tab==='overview'&&state.marketingView!=='channels'}">${workspaceTitleBar(demoMode)}${workspaceSideNav(demoMode)}<div class="workspace-body">${workspaceInlineSubnav(demoMode)}<main class="workspace-main main" id="main" tabindex="-1" aria-busy="${Boolean(state.loading)}">${state.error?`<div class="page-error" role="alert">${escape(state.error)}</div>`:''}<div class="page-body ${entering?'is-entering':''}">${tools}${content}</div></main></div>${workspaceStatusBar(demoMode)}${workspaceTabBar(demoMode)}${workspaceToolsDrawer(demoMode)}</div>`;
}
function syncWorkspaceBackgroundInert(){
  if(typeof state==='undefined')return;
  const overlayOpen=Boolean(document.getElementById('overlay')?.children.length),blocked=workspaceBlocksBackground();
  const main=document.getElementById('main');if(main)main.inert=blocked||overlayOpen;
  if(workspaceModule.host){
    workspaceModule.host.inert=state.tab!=='messenger'||blocked||overlayOpen;
    if(workspaceModule.sidebarBlocked!==blocked){workspaceModule.sidebarBlocked=blocked;sendWorkspaceMessage({type:'workspace:visible',visible:state.tab==='messenger'&&!blocked});}
  }
  if(typeof syncTeachingGeometry==='function')syncTeachingGeometry();
}
function syncWorkspaceToolsDrawer(){
  if(typeof state==='undefined')return;
  const open=workspaceToolsOpen();
  const shell=document.querySelector('.app-shell'),drawer=document.getElementById('ws-tools-drawer'),scrim=document.getElementById('ws-tools-scrim'),toggle=document.getElementById('ws-tools-toggle');
  if(shell)shell.setAttribute('data-tools-open',String(open));
  if(drawer){
    if(!open&&drawer.contains(document.activeElement))toggle?.focus({preventScroll:true});
    drawer.hidden=!open;drawer.inert=!open;drawer.setAttribute('aria-hidden',String(!open));
  }
  if(scrim){scrim.hidden=!open;scrim.inert=!open;scrim.setAttribute('aria-hidden',String(!open));}
  if(toggle)toggle.setAttribute('aria-expanded',String(open));
  syncWorkspaceBackgroundInert();
  wsAfterRender();
  syncWorkspaceModuleGeometry();
  if(typeof wjAfterRender==='function')wjAfterRender();
}
function setWorkspaceToolsOpen(open,{restoreFocus=true}={}){
  if(typeof state==='undefined')return;
  const next=Boolean(open);
  state.workspaceToolsOpen=next;
  state.workspaceMobileMenuOpen=false;
  state.workspaceSidebarOpen=false;
  syncWorkspaceToolsDrawer();
  if(next){
    // 서랍을 열 때 워크플로우 계기판 표시가 10분보다 오래됐으면 조용히 다시 읽는다(계기판 탭을 열지 않았어도)
    if(typeof workflowBoardBadgeEnsure==='function')workflowBoardBadgeEnsure();
    if(typeof opsApprovalsBadgeEnsure==='function')opsApprovalsBadgeEnsure();
    if(workspaceAdminAllowed()&&workspaceModule.summary?.adminBadges&&Date.now()-workspaceAdminSummaryAt()>20000)void refreshWorkspaceSummary();
    const drawer=document.getElementById('ws-tools-drawer');
    requestAnimationFrame(()=>(drawer?.querySelector('select,button:not([data-action="workspace-tools-close"]),a[href]')||drawer?.querySelector('button'))?.focus({preventScroll:true}));
  }else if(restoreFocus){
    document.getElementById('ws-tools-toggle')?.focus({preventScroll:true});
  }
}
function syncWorkspaceSidebar(){syncWorkspaceToolsDrawer();}
function syncWorkspaceMobileMenu(){syncWorkspaceToolsDrawer();}
function setWorkspaceSidebar(open,{focus=true}={}){setWorkspaceToolsOpen(open,{restoreFocus:focus});}
function setWorkspaceMobileMenu(open,{restoreFocus=true}={}){setWorkspaceToolsOpen(open,{restoreFocus});}
document.addEventListener('keydown',event=>{
  if(typeof state==='undefined'||document.getElementById('overlay')?.children.length||!workspaceToolsOpen())return;
  if(event.key==='Escape'){event.preventDefault();setWorkspaceToolsOpen(false);return;}
  if(event.key==='Tab'){
    const drawer=document.getElementById('ws-tools-drawer');
    const targets=[...(drawer?.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled)')||[])].filter(element=>element.getClientRects().length);
    if(!targets.length)return;
    const first=targets[0],last=targets.at(-1),toggle=document.getElementById('ws-tools-toggle');
    if(document.activeElement===toggle){event.preventDefault();(event.shiftKey?last:first).focus();return;}
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
});
window.addEventListener('resize',syncWorkspaceToolsDrawer);
window.addEventListener('resize',()=>{if(wsClient.overlay&&wsClientMode()!=='overlay')wsSideSync();});
const workspaceMarketingTabs=[['mine','내 현황','grid'],['team','팀 현황','users'],['all','전체 현황','grid'],['content','콘텐츠 기획','bookmark'],['channels','채널·수집','link']];
function isMarketingWorkspace(){return ['overview','analysis','history','content'].includes(state.tab);}
function workspacePrimaryView(){return isMarketingWorkspace()?'social':state.tab;}
// 회사 안내(handbook)는 오프라인 학원 문서라 12-16에 걷어 냈다. 메뉴와 이동 허용이 같은 목록을 쓴다.
function workspaceUtilityTabs(){return workspaceUtilityTabsAll();}
function workspaceUtilityTabsAll(){return [...(isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode())?[['admin','관리자','users'],...(typeof opsApprovalsPage==='function'?[['ops-approvals','운영 승인함','check']]:[]),...(typeof originBoardPage==='function'?[['origin-board','오리진 현황판','grid']]:[]),['ops-health','운영 현황','chart']]:[]),...(isAdmin()?[['settings','설정','settings']]:[])];}
function marketingScope(){return state.scope==='mine'?'mine':state.scope==='team'||state.scope==='all'&&state.teamId?'team':state.scope==='all'?'all':'mine';}
function marketingScopeTitle(){return {mine:'내 현황',team:'팀 현황',all:'전체 현황'}[marketingScope()];}
function resetGrowthHistoryRange(){state.historyRange='all';state.historyStart='';state.historyEnd='';state.historyDate='';}
function invalidateMarketingReport(){resetGrowthHistoryRange();state.comparisonGroup='';state.comparisonExpanded=false;state.ownerId='';state.platform='';state.channel='';state.analysisView='daily';state.report=null;state.loading=false;state.reportRequest=(Number(state.reportRequest)||0)+1;}
function normalizeMarketingScope(){
  const before=`${state.scope}:${state.teamId||''}`,scope=marketingScope();state.scope=scope;
  if(scope!=='team')state.teamId='';
  else if(state.data){
    const teams=(state.data.teams||[]).filter(team=>team.active!==false&&(isAdmin()||team.id===state.user?.teamId));
    const own=teams.find(team=>team.id===state.user?.teamId);
    state.teamId=teams.find(team=>team.id===state.teamId)?.id||own?.id||(isAdmin()?teams[0]?.id:'')||'';
  }
  if(scope==='team'&&state.teamId)state.lastMarketingTeamId=state.teamId;
  if(before!==`${state.scope}:${state.teamId||''}`)invalidateMarketingReport();
  return scope;
}
// 10-24 간편판: 마케팅 현황(내·팀·전체)·성과 분석·전체 추이·채널·수집 화면은 SNS·마케팅 세 장으로 옮겼다 — 옛 주소·단추는 그 자리로 보낸다.
// 콘텐츠 기획은 메뉴에서만 뺐다. 작업실 카드·제작 상황판·공유 카드가 기획 하나를 바로 여는 길은 그대로 둔다.
const WORKSPACE_MARKETING_MOVED={marketing:'results',mine:'results',team:'results',all:'results',overview:'results',analysis:'results',history:'results',summary:'results',channels:'accounts',collection:'accounts'};
function selectWorkspaceView(view,section='',teamId=undefined,draftId=undefined){
  state.workspaceToolsOpen=false;state.workspaceMobileMenuOpen=false;state.workspaceSidebarOpen=false;if(typeof wsClient!=='undefined')wsClient.overlay=false;
  if(typeof waClearWorkTarget==='function')waClearWorkTarget();
  if(state.user&&!waNavigationAllowed(view,section)){state.tab='home';if(typeof wr!=='undefined'&&typeof waWorkroomViews==='function'&&!waWorkroomViews().includes(wr.view))wr.view=waWorkroomViews()[0]||'desk';return;}
  if(WORKSPACE_MARKETING_MOVED[view]&&!(typeof isDemoMode==='function'&&isDemoMode()))return selectWorkspaceView('social',section==='channels'?'accounts':WORKSPACE_MARKETING_MOVED[view]);
  if(isMarketingWorkspace()){
    state.lastMarketingTab=state.tab;
    if(['analysis','history'].includes(state.tab)||state.tab==='overview'&&state.marketingView!=='channels'){
      state.lastMarketingScope=marketingScope();
      if(marketingScope()==='team'&&state.teamId)state.lastMarketingTeamId=state.teamId;
    }
  }
  if(!view)view='home';
  if(view!=='messenger'){workspaceModule.open=null;}
  if(view==='home'){const entering=state.tab!=='home';state.tab='home';if(typeof workspaceInbox!=='undefined'){workspaceInbox.open=false;if(entering&&typeof wsOfficeEnter==='function')wsOfficeEnter();}state.reportRequest=(Number(state.reportRequest)||0)+1;state.loading=false;return;}
  if(view==='crm'){if(state.user&&!waViewAllowed('crm')){state.tab='home';return;}state.tab='crm';if(typeof crmSyncIdentity==='function')crmSyncIdentity();if(section&&typeof crmHubState!=='undefined'){const allowed=typeof crmAvailableSections==='function'?crmAvailableSections().map(s=>s.id):null;if(!allowed||allowed.includes(section))crmHubState.section=section;}state.reportRequest=(Number(state.reportRequest)||0)+1;state.loading=false;return;}
  if(view==='research'){if(state.user&&!waViewAllowed('research')){state.tab='home';return;}state.tab='research';if(typeof opsrSyncIdentity==='function')opsrSyncIdentity();if(section&&typeof opsResearchState!=='undefined'){const allowed=typeof opsrResearchSections==='function'?opsrResearchSections().map(s=>s.id):null;if(!allowed||allowed.includes(section))opsResearchState.researchSection=section;}state.reportRequest=(Number(state.reportRequest)||0)+1;state.loading=false;return;}
  if(view==='ops-health'){if(state.user&&!waViewAllowed('ops-health')){state.tab='home';return;}state.tab='ops-health';if(typeof opsrSyncIdentity==='function')opsrSyncIdentity();if(section&&typeof opsResearchState!=='undefined'){const allowed=typeof opsrAllowedOpsSections==='function'?opsrAllowedOpsSections():null;if(!allowed||allowed.includes(section))opsResearchState.opsSection=section;}state.reportRequest=(Number(state.reportRequest)||0)+1;state.loading=false;return;}
  if(view==='admin'){state.tab='admin';state.reportRequest=(Number(state.reportRequest)||0)+1;state.loading=false;return;}
  if(view==='social'){state.tab='social';if(typeof socialWorkspaceSetView==='function')socialWorkspaceSetView(section||(typeof SOCIAL_DEFAULT_VIEW==='string'?SOCIAL_DEFAULT_VIEW:'overview'));return;}
  if(view==='marketing'){
    if(['mine','team','all','overview','analysis','history','content','channels'].includes(section))return selectWorkspaceView(section,'',teamId);
    state.tab=['overview','analysis','history','content'].includes(state.lastMarketingTab)?state.lastMarketingTab:'overview';
    if(['analysis','history'].includes(state.tab)||state.tab==='overview'&&state.marketingView!=='channels'){
      state.scope=state.lastMarketingScope||marketingScope();state.teamId=state.scope==='team'?state.lastMarketingTeamId||'':'';normalizeMarketingScope();
    }
  }else if(['mine','team','all'].includes(view)){
    state.tab='overview';state.marketingView='summary';state.scope=view;
    state.teamId=view==='team'?(teamId===undefined?state.teamId||state.lastMarketingTeamId||'':teamId):'';
    normalizeMarketingScope();invalidateMarketingReport();
  }else if(view==='channels'||view==='collection'){
    state.tab='overview';state.marketingView='channels';state.scope='all';state.teamId='';invalidateMarketingReport();
    state.channelStatus=view==='collection'?'attention':'all';
  }else if(view==='studio'){
    state.tab='content';cp.view='examples';
  }else if(view==='overview'||view==='analysis'||view==='history'||view==='summary'){
    state.tab=['analysis','history'].includes(view)?view:'overview';state.marketingView=section==='channels'?'channels':'summary';
    if(section==='channels'){state.scope='all';state.teamId='';invalidateMarketingReport();}
    else if(['mine','team','all','summary'].includes(section)){
      const scope=section==='summary'?'all':section;
      state.scope=scope;state.teamId=scope==='team'?(teamId===undefined?state.teamId||state.lastMarketingTeamId||'':teamId):'';
      normalizeMarketingScope();invalidateMarketingReport();
    }else normalizeMarketingScope();
  }else if([...(typeof workspaceOpenableTabs==='function'?workspaceOpenableTabs():workspaceAvailableTabs()),...workspaceMarketingTabs.filter(([id])=>waViewAllowed(id)),...workspaceUtilityTabsAll()].some(row=>row[0]===view)||(view==='workroom'&&typeof waWorkroomViewAllowed==='function'&&waWorkroomViewAllowed(section))||(waViewAllowed(view)&&(view==='tips'||(view==='collected'&&typeof collectedPage==='function')||(view==='workflow-board'&&typeof workflowBoardPage==='function')||(view==='rsi'&&typeof rsiHealthPage==='function')))){
    state.tab=view;
    // ACADEMY 강사의 안쪽 탭(강사 명부 · 모집 공고). 칸 이름이 없으면 보던 탭을 그대로 둔다
    if(view==='trainers'&&typeof trainersSelectTab==='function')trainersSelectTab(section);
    if(view==='workroom'&&typeof wr!=='undefined'){
      const freshWorkroom=typeof wrIdentity==='function'&&Boolean(state.user)&&wr.userId!==state.user.id;
      if(typeof wrIdentity==='function'&&state.user)wrIdentity();
      const views=waWorkroomViews();
      const preferred=typeof waFeature==='function'&&typeof waViewAllowed==='function'&&waFeature('clients')&&waViewAllowed('workroom','clients')&&views.includes('clients')?'clients':views[0]||'desk';
      const target=section==='practice'?'desk':section;
      const viewOk=v=>typeof waWorkroomViewAllowed==='function'?waWorkroomViewAllowed(v):views.includes(v);
      if(['desk','trends','tools','pages','clients','stories'].includes(target)&&viewOk(target))wr.view=target;
      else if(freshWorkroom||!viewOk(wr.view))wr.view=preferred;
    }
    if(view==='content'&&['library','plan','examples'].includes(section))cp.view=section;
    if(view==='workflow-board'&&typeof ensureWorkflowBoard==='function')ensureWorkflowBoard();
    if(view==='ops-approvals'&&typeof ensureOpsApprovals==='function')ensureOpsApprovals();
    if(view==='origin-board'&&typeof ensureOriginBoard==='function')ensureOriginBoard();
    if(view==='content'&&draftId!==undefined){cp.detailRequest=(Number(cp.detailRequest)||0)+1;cp.draftId=String(draftId);cp.pendingDraftId=String(draftId);cp.activeDraft=null;cp.ideaId='';cp.view='plan';}
  }
}
// 「내 차례」 입구(12-13): 주소 ?tab=home과 ?tab=home&section=inbox, openWorkspaceInbox(), data-action="ws-inbox"가 모두 같은 사무실을 연다.
// workspaceInbox.open은 결재판이 「모달이 열렸다」로 읽는 값이라 켜지 않는다. 기록은 쌓지 않는다(휴대폰 자세히 칸은 wsDetailHistory 하나가 맡는다, 설계 3.5).
function openWorkspaceInbox(room='',{start=false,sel=''}={}){
  if(!state.user)return false;
  // 계정 맞춤(첫 자료 모형이 앞 사람의 고름을 비운다)을 먼저 끝내야 여기서 고른 방과 일이 첫 그리기에서 지워지지 않는다
  if(typeof wsTurnIdentity==='function')wsTurnIdentity();
  if(typeof waClearWorkTarget==='function')waClearWorkTarget();
  selectWorkspaceView('home');
  const target=WORKSPACE_ROOM_IDS.includes(room)?room:'';
  if(target&&typeof wsOfficePickRoom==='function')wsOfficePickRoom(target,{paint:false});
  // 방을 말하지 않은 입구(내 차례 단추, 고른 일 열기)는 모든 방의 내 차례를 보인다. 고른 일은 모든 방 안에 그대로 있으니 둔다
  else if(typeof wsOffice!=='undefined'){wsOffice.room='';workspaceInbox.view='turn';}
  if(sel&&typeof sel==='string'&&typeof wsOfficeSelect==='function')wsOfficeSelect(sel,{paint:false,open:Boolean(start)});
  state.error='';render();workspaceScrollTop();
  return true;
}
function closeWorkspaceInbox(){
  if(!state.user)return;
  selectWorkspaceView('home');state.error='';render();workspaceScrollTop();
}
// 주소와 기록 → 사무실 상태(첫 진입, 뒤로 가기, 새로 고침). 옛 주소의 section=inbox&room=은 방 고르기로 읽고,
// 휴대폰 자세히 칸은 history.state.wsDetail을 읽어 그 일을 다시 연다(새로 고친 뒤에도 보던 일로 돌아온다).
function workspaceInboxFromLocation(){
  if(typeof state==='undefined'||state.tab!=='home'||typeof location==='undefined'||!location)return;
  workspaceInbox.open=false;
  let q=null;try{q=new URLSearchParams(location.search||'');}catch{}
  const asked=q&&q.get('section')==='inbox'?q.get('room')||'':'';
  // 보관해 방 고르기에 없는 방(한국어 교육)은 옛 주소로 와도 고르지 않는다
  const room=asked&&(typeof wsOfficeRoomKnown==='function'?wsOfficeRoomKnown(asked):WORKSPACE_ROOM_IDS.includes(asked))?asked:'';
  const key=typeof history!=='undefined'&&history.state&&typeof history.state.wsDetail==='string'?history.state.wsDetail:'';
  // 첫 진입은 로그인 전에 주소를 읽는다. 로그인 뒤 첫 계정 맞춤이 앞 사람의 고름을 비우므로, 그때 다시 놓도록 맡겨 둔다
  if(!state.user){if(typeof wsOffice!=='undefined')wsOffice.pending={room,key};return;}
  if(typeof wsTurnIdentity==='function')wsTurnIdentity();
  if(room&&typeof wsOffice!=='undefined')wsOffice.room=room;
  if(key){workspaceInbox.sel=key;workspaceInbox.firstPick=false;workspaceInbox.detail=true;}else workspaceInbox.detail=false;
  workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';
}
function workspaceSection(){if(state.tab==='home')return '';if(state.tab==='crm'&&typeof crmHubState!=='undefined')return crmHubState.section||'customers';if(state.tab==='research'&&typeof opsResearchState!=='undefined')return opsResearchState.researchSection||(typeof opsrDefaultResearchSection==='function'?opsrDefaultResearchSection():(typeof isAdmin==='function'&&isAdmin()?'tips':'trends'));if(state.tab==='ops-health'&&typeof opsResearchState!=='undefined')return opsResearchState.opsSection||'overview';if(state.tab==='social')return typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'overview';if(state.tab==='trainers')return typeof trainers!=='undefined'&&trainers.tab==='postings'?'postings':'roster';return state.tab==='overview'&&state.marketingView==='channels'?'channels':['overview','analysis','history'].includes(state.tab)?marketingScope():state.tab==='content'?cp.view:state.tab==='workroom'&&typeof wr!=='undefined'?wr.view:'';}
function syncWorkspaceLocation(){
  if(!state.user)return;
  const url=new URL(location.href),hash=new URLSearchParams(url.hash.slice(1));
  if(['launch','invite','setup'].some(key=>hash.has(key)))return;
  url.searchParams.set('tab',state.tab);
  const section=workspaceSection();if(section)url.searchParams.set('section',section);else url.searchParams.delete('section');
  url.searchParams.delete('room');
  if(state.tab==='workroom'&&section==='tools'&&typeof makerTools!=='undefined')url.searchParams.set('tool',makerTools.view);else url.searchParams.delete('tool');
  if(url.searchParams.has('publicationAction')&&!(state.tab==='workroom'&&section==='tools'&&typeof makerTools!=='undefined'&&makerTools.view==='publication'))for(const key of ['publicationAction','inboxId','productionId','versionId','packageId','publicationFormat','entryId','checkpoint'])url.searchParams.delete(key);
  if(['overview','analysis','history'].includes(state.tab)&&section==='team'&&state.teamId)url.searchParams.set('teamId',state.teamId);else url.searchParams.delete('teamId');
  if(state.tab==='content'&&section==='plan'&&cp.draftId)url.searchParams.set('draftId',cp.draftId);else url.searchParams.delete('draftId');
  const activeWorkId=typeof wa!=='undefined'&&['lectures','path'].includes(state.tab)&&wa.workTarget&&!wa.workTarget.invalid&&wa.workTarget.userId===state.user.id&&wa.workTarget.tab===state.tab?wa.workTarget.workId:'';
  if(activeWorkId)url.searchParams.set('workId',activeWorkId);else url.searchParams.delete('workId');
  if(hash.has('view'))url.hash='';
  // 휴대폰 사무실의 자세히 칸 기록(wsDetail)은 주소를 고쳐도 남긴다(뒤로 가기로 목록에 돌아오게, 설계 3.5).
  const keep=state.tab==='home'&&history.state&&typeof history.state.wsDetail==='string'?history.state:null;
  if(url.href!==location.href)history.replaceState(keep,'',url.pathname+url.search+url.hash);
}
// Background repaints (collection polling, late data) keep the reader's place; clicks and navigation still start at the top.
// They wait while the reader is mid-action — composing Korean text, holding a pointer down, or with typed-in input the screen has not
// taken back yet — because swapping the DOM then drops the text, commits it with a change event or swallows the click.
const workspaceRepaint={background:false,key:'',composing:null,pressed:false,retry:null,root:null,edited:new WeakSet()};
function workspaceViewKey(){const section=workspaceSection(),tools=state.tab==='workroom'&&section==='tools'&&typeof makerTools!=='undefined';return JSON.stringify([state.tab,section,tools?makerTools.view:'',['overview','analysis','history'].includes(state.tab)&&section==='team'?state.teamId||'':'',state.tab==='content'&&section==='plan'&&typeof cp!=='undefined'?cp.draftId||'':'',tools&&makerTools.view==='publication'&&typeof pf!=='undefined'?pf.view:'',state.tab==='workroom'&&section==='clients'&&typeof clientDesk!=='undefined'?clientDesk.id||'':'',state.tab==='social'&&typeof socialWorkspaceState!=='undefined'?socialWorkspaceState.editId||'':'',state.tab==='home'&&typeof wsOffice!=='undefined'?wsOffice.room:'']);}
function renderBackground(){workspaceRepaint.background=true;try{render();}finally{workspaceRepaint.background=false;}}
function workspaceTextField(element){return element?.tagName==='TEXTAREA'||element?.tagName==='INPUT'&&['text','search','url','tel','password'].includes(element.type);}
function workspaceFieldSelector(element){return element.tagName.toLowerCase()+[...element.attributes].filter(({name})=>name==='id'||name==='name'||name.startsWith('data-')).map(({name,value})=>`[${name}="${CSS.escape(value)}"]`).join('');}
function workspaceFieldChanged(field){
  if(field.tagName==='SELECT'){const options=[...field.options];if(field.multiple)return options.some(option=>option.selected!==option.defaultSelected);const chosen=options.findIndex(option=>option.defaultSelected);return field.selectedIndex!==(chosen<0?(field.size>1?-1:0):chosen);}
  if(['checkbox','radio'].includes(field.type))return field.checked!==field.defaultChecked;
  return !['hidden','button','submit','reset','image'].includes(field.type)&&field.value!==field.defaultValue;
}
function workspaceRepaintBlocked(root){
  const composing=workspaceRepaint.composing,active=document.activeElement;
  return !!(composing?.isConnected&&root.contains(composing))||workspaceRepaint.pressed||!!(active?.isContentEditable&&root.contains(active)&&workspaceRepaint.edited.has(active))||[...root.querySelectorAll('input,textarea,select')].some(field=>workspaceRepaint.edited.has(field)&&workspaceFieldChanged(field));
}
// Same-named sections match by position only while their count is unchanged; a grown or shrunk list is left as rendered.
function workspaceDetails(root){const seen=new Map(),rows=[...root.querySelectorAll('details')].map(node=>{const name=workspaceFieldSelector(node)+'.'+node.className,index=seen.get(name)||0;seen.set(name,index+1);return [name,index,node];});return rows.map(([name,index,node])=>[`${name}#${index}/${seen.get(name)}`,node]);}
function workspaceRepaintLater(root){workspaceRepaint.root=root;if(workspaceRepaint.retry)return;workspaceRepaint.retry=setTimeout(()=>{workspaceRepaint.retry=null;if(workspaceRepaintBlocked(workspaceRepaint.root))workspaceRepaintLater(workspaceRepaint.root);else renderBackground();},2000);}
function workspaceRepaintCapture(root,entering){
  if(!workspaceRepaint.background||entering||workspaceViewKey()!==workspaceRepaint.key)return null;
  if(workspaceRepaintBlocked(root)){workspaceRepaintLater(root);return {deferred:true};}
  const main=document.getElementById('main'),active=document.activeElement,focused=active&&active!==main&&root.contains(active)?active:null,text=workspaceTextField(focused);
  const saved={main:main?main.scrollTop:null,scrolls:[...root.querySelectorAll('[id]')].filter(node=>node!==main&&(node.scrollTop>0||node.scrollLeft>0)).map(node=>[node.id,node.scrollTop,node.scrollLeft]),details:workspaceDetails(root).map(([name,node])=>[name,node.open])};
  if(focused){const selector=workspaceFieldSelector(focused);saved.focus={selector,index:[...root.querySelectorAll(selector)].indexOf(focused),start:text?focused.selectionStart:null,end:text?focused.selectionEnd:null,direction:text?focused.selectionDirection:null};}
  return saved;
}
function workspaceRepaintRestore(root,saved){
  if(!saved||saved.deferred)return;
  // Opened sections first: a collapsed table would shorten the page before the scroll position comes back.
  const open=new Map(saved.details);for(const [name,node] of workspaceDetails(root))if(open.has(name))node.open=open.get(name);
  const main=document.getElementById('main');if(main&&saved.main!==null)main.scrollTop=saved.main;
  for(const [id,top,left] of saved.scrolls){const node=document.getElementById(id);if(node&&node!==main&&root.contains(node)){node.scrollTop=top;node.scrollLeft=left;}}
  const focus=saved.focus,active=document.activeElement;if(!focus||focus.index<0||(active&&active!==main&&root.contains(active)))return;
  const target=[...root.querySelectorAll(focus.selector)][focus.index];if(!target||target.closest('[inert],[hidden]'))return;
  target.focus({preventScroll:true});
  if(Number.isInteger(focus.start)&&workspaceTextField(target))try{target.setSelectionRange(focus.start,focus.end,focus.direction||'none');}catch{}
}
// 가로로 밀리는 탭 줄(좁은 화면): 본문 위 하위 메뉴(.ws-subnav), 화면마다 맨 위의 줄, 화면 안쪽의 작은 줄. 다시 그려도 밀어 둔 자리를 지키고, 처음 그렸거나 고른 칸이 바뀌었을 때 그 칸이 줄 밖이면 보이는 만큼만 민다(움직임 없이).
// 화면 틀이 그리기 앞뒤로 부르고, 틀을 거치지 않고 제 칸만 다시 그리는 화면(오리진 판, 수집 자료, 관리자)은 스스로 부른다.
const WORKSPACE_TAB_ROWS='.crm-subtabs,.opsr-tabs,.hub-top-nav,.ob-lanes,.org-seg,.mm-switch';
const WORKSPACE_INNER_TAB_ROWS='.segmented,.hub-sub-switcher,.directory-scopes,.wr-phase,.admin-tabs,.wfb-track,.cd-filter,.wr-daily-regions,.mt-seg,.cps-tabs,.cp-tabs,.cp-example-nav,.cr-view-tabs,.cr-source-tabs,.crm-lang-pills,.crm-path-switch';
const WORKSPACE_SLIDING_ROWS=`.ws-subnav,${WORKSPACE_TAB_ROWS},${WORKSPACE_INNER_TAB_ROWS},.ss-perf-metrics`;
function workspaceTabRowRead(row){
  const tabs=[...row.querySelectorAll('button,a')];
  return {row,name:row.className,tabs,on:tabs.findIndex(tab=>tab.matches('[aria-pressed="true"],[aria-selected="true"],[aria-current="page"],.is-active,.is-on,.active'))};
}
function workspaceTabRows(root){return [...(root?.querySelectorAll?.(WORKSPACE_SLIDING_ROWS)||[])].filter(row=>row.clientWidth>0).map(workspaceTabRowRead);}
function workspaceTabRowReveal({row,tabs,on}){
  if(on<0||row.scrollWidth<=row.clientWidth)return;
  const edge=16,box=row.getBoundingClientRect(),tab=tabs[on].getBoundingClientRect();
  if(tab.left<box.left+edge)row.scrollLeft-=box.left+edge-tab.left;
  else if(tab.right>box.right-edge)row.scrollLeft+=tab.right-box.right+edge;
}
function workspaceTabRowsKeep(root){return workspaceTabRows(root).map(({row,name,on})=>({name,on,left:row.scrollLeft}));}
function workspaceTabRowsShow(root,before=[]){
  workspaceTabRows(root).forEach((now,index)=>{
    const was=before[index]?.name===now.name?before[index]:null;
    if(was)now.row.scrollLeft=was.left;
    if(was?.on!==now.on)workspaceTabRowReveal(now);
  });
}
function workspaceRepaintDone(){workspaceRepaint.key=workspaceViewKey();if(workspaceRepaint.retry){clearTimeout(workspaceRepaint.retry);workspaceRepaint.retry=null;}}
// 다시 그리지 않고 제자리에서 표시만 바꾸는 줄(사람의 부서, 고객 프로젝트의 자료 탭)은 반쯤 걸린 탭을 누르면 걸린 채로 남는다. 방금 고른 탭이면 그 줄만 한 번 더 본다
document.addEventListener('click',event=>{
  const tab=event.target.closest?.('button,a'),row=tab?.closest(WORKSPACE_SLIDING_ROWS);if(!row)return;
  requestAnimationFrame(()=>{const now=row.isConnected&&workspaceTabRowRead(row);if(now&&now.tabs[now.on]===tab)workspaceTabRowReveal(now);});
});
document.addEventListener('compositionstart',event=>{workspaceRepaint.composing=event.target;},true);
document.addEventListener('compositionend',()=>{workspaceRepaint.composing=null;},true);
for(const type of ['input','change'])document.addEventListener(type,event=>{if(event.target?.matches?.('input,textarea,select,[contenteditable]'))workspaceRepaint.edited.add(event.target);},true);
document.addEventListener('pointerdown',()=>{workspaceRepaint.pressed=true;},true);
for(const type of ['pointerup','pointercancel','dragend'])document.addEventListener(type,()=>{workspaceRepaint.pressed=false;},true);
window.addEventListener('blur',()=>{workspaceRepaint.pressed=false;});
function marketingNavigation(){
  const active=state.tab==='overview'&&state.marketingView==='channels'?'channels':['overview','analysis','history'].includes(state.tab)?marketingScope():state.tab;
  return `<nav class="workspace-sections" aria-label="마케팅 메뉴">${workspaceMarketingTabs.map(([id,label])=>`<button type="button" data-action="marketing-section" data-tab="${id}" ${typeof isDemoMode==='function'&&isDemoMode()&&['content','channels'].includes(id)?'disabled title="실제 데이터 화면에서 사용할 수 있어요" ':''}class="${active===id?'active':''}" aria-current="${active===id?'page':'false'}">${label}</button>`).join('')}</nav>`;
}
function workspaceHomeActions(){return '';}
function workspaceLoadingText(){return workspaceModule.loadDelayed?'메신저 연결이 늦어지고 있어요.':workspaceModule.loadRetries?'메신저 연결을 다시 시도하고 있어요.':'팀의 대화를 열고 있어요.';}
function messengerWorkspacePage(){return `<section id="messenger-module-slot" class="messenger-module-slot" aria-label="메신저" aria-busy="${!workspaceModule.ready}"><div class="messenger-module-loading"${workspaceModule.ready?' hidden aria-hidden="true"':''}><span class="loading-line"></span><p role="status">${workspaceLoadingText()}</p><button class="btn small" type="button" data-action="messenger-retry">다시 연결</button><a class="btn small" data-messenger-standalone href="/messenger/" target="_blank" rel="noopener"${workspaceModule.loadDelayed?'':' hidden'}>메신저만 열기</a></div></section>`;}
function stopWorkspaceModuleLoading(){clearTimeout(workspaceModule.loadTimer);workspaceModule.loadTimer=null;workspaceModule.loadGeneration++;}
function canRecoverWorkspaceModule(frame=workspaceModule.frame){return Boolean(state.user&&frame&&workspaceModule.frame===frame&&!workspaceModule.ready&&!workspaceModule.voice?.call&&!document.hidden&&globalThis.navigator?.onLine!==false);}
function workspaceModuleDocumentLoading(frame){
  try{const doc=frame?.contentDocument;return Boolean(doc&&['loading','interactive'].includes(doc.readyState)&&doc.location?.origin===location.origin&&doc.location?.pathname==='/messenger/');}catch{return false;}
}
function startWorkspaceModuleLoading({immediate=false}={}){
  stopWorkspaceModuleLoading();workspaceModule.loadDelayed=workspaceModule.loadRetries>=2;
  const frame=workspaceModule.frame;
  if(!canRecoverWorkspaceModule(frame))return;
  if(workspaceModule.loadStartedAt===null)workspaceModule.loadStartedAt=Date.now();
  const graceRemaining=workspaceModuleDocumentLoading(frame)?Math.max(0,60000-(Date.now()-workspaceModule.loadStartedAt)-1000):Infinity;
  const generation=workspaceModule.loadGeneration,current=()=>generation===workspaceModule.loadGeneration&&canRecoverWorkspaceModule(frame);
  workspaceModule.loadTimer=setTimeout(()=>{
    if(generation!==workspaceModule.loadGeneration)return;
    workspaceModule.loadTimer=null;
    if(!current())return;
    // Recover a lost one-shot ready message before navigating an initial frame.
    sendWorkspaceMessage({type:'workspace:ready-check'});
    workspaceModule.loadTimer=setTimeout(()=>{
      if(generation!==workspaceModule.loadGeneration)return;
      workspaceModule.loadTimer=null;
      if(!current())return;
      // A parsed document may still be downloading its module or styles.
      // Preserve that progress for one bounded minute instead of restarting it.
      if(workspaceModuleDocumentLoading(frame)&&Date.now()-workspaceModule.loadStartedAt<60000){startWorkspaceModuleLoading();workspaceModule.loadDelayed=true;syncWorkspaceLoading();return;}
      workspaceModule.loadRetries++;workspaceModule.loadStartedAt=Date.now();frame.src='/messenger/';startWorkspaceModuleLoading();
      syncWorkspaceLoading();
    },1000);
  // Two quick attempts, then one navigation per 30 seconds while visible.
  // Long outages must recover too, without reloading a ready or active frame.
  },immediate?0:Math.min(workspaceModule.loadRetries<2?12000:29000,graceRemaining));
}
function resumeWorkspaceModuleLoading(){if(typeof state==='undefined')return;if(canRecoverWorkspaceModule()){startWorkspaceModuleLoading({immediate:true});syncWorkspaceLoading();}}
function syncWorkspaceLoading(){
  // The persistent frame sits above this slot; keep a stalled document from
  // covering the loading feedback and reconnect button before its ready signal.
  if(workspaceModule.host)workspaceModule.host.style.visibility=workspaceModule.ready?'':'hidden';
  const slot=document.getElementById('messenger-module-slot');if(!slot)return;
  slot.setAttribute('aria-busy',String(!workspaceModule.ready));
  const loading=slot.querySelector('.messenger-module-loading');
  if(loading){
    loading.hidden=workspaceModule.ready;loading.setAttribute('aria-hidden',String(workspaceModule.ready));loading.inert=workspaceModule.ready;
    const status=loading.querySelector('[role="status"]');if(status)status.textContent=workspaceLoadingText();
    const standalone=loading.querySelector('[data-messenger-standalone]');if(standalone)standalone.hidden=!workspaceModule.loadDelayed;
  }
}
function workspaceShareButton(){return !isViewer()&&workspaceViewNames[state.tab]?'<button type="button" class="btn small workspace-share" data-action="share-workspace" aria-label="현재 화면을 대화 초안으로 공유">'+icon('chat')+'<span>대화로 공유</span></button>':'';}
function resetWorkspaceModule(){
  // Removing the frame ends its document: the messenger stops capture and the SDK on pagehide.
  clearInterval(workspaceModule.timer);clearTimeout(workspaceModule.unreadTimer);stopWorkspaceModuleLoading();clearInterval(workspaceModule.voiceTimer);workspaceModule.observer?.disconnect();workspaceModule.host?.remove();document.getElementById('workspace-call')?.remove();
  for(const item of workspaceModule.summaryAborts||[])try{item?.ctrl?.abort();}catch{}
  Object.assign(workspaceModule,{userId:null,host:null,frame:null,ready:false,loadTimer:null,loadDelayed:false,loadRetries:0,loadStartedAt:null,share:null,open:null,summary:null,summaryPending:false,summaryCoalescedForce:false,summaryLastStartAt:0,summaryLastStartOrder:0,summaryAborts:[],summaryFailed:false,summaryAt:0,summaryOrder:0,summaryGen:(workspaceModule.summaryGen||0)+1,timer:null,unreadTimer:null,observer:null,slot:null,preload:false,voice:null,voiceTimer:null,voiceProbe:workspaceModule.voiceProbe+1});
}
function mountWorkspaceModule(){
  if(!state.user)return resetWorkspaceModule();
  if(workspaceModule.userId&&workspaceModule.userId!==state.user.id)resetWorkspaceModule();
  workspaceModule.userId=state.user.id;
  const shown=state.tab==='messenger';
  if(shown){
    const url=new URL(location.href);
    const panel=url.searchParams.get('panel'),channelId=url.searchParams.get('channelId'),messageId=url.searchParams.get('messageId');
    const linkedTask=panel==='tasks'&&typeof safeMarinAction==='function'?safeMarinAction({type:'messenger',label:'업무 원문',panel,channelId,messageId}):null;
    if(panel==='notifications'||linkedTask&&channelId&&messageId){
      workspaceModule.open={type:'workspace:open',requestId:crypto.randomUUID(),panel,...(linkedTask?{channelId:linkedTask.channelId,messageId:linkedTask.messageId}:{})};
      for(const key of ['panel','channelId','messageId'])url.searchParams.delete(key);history.replaceState(null,'',url.pathname+url.search+url.hash);
      if(workspaceModule.ready)sendWorkspaceMessage(workspaceModule.open);
    }
  }
  // With calls enabled the frame is loaded in the background so invitations ring and a call survives every menu.
  if((shown||workspaceModule.preload)&&!workspaceModule.host){
    const host=document.createElement('section');host.id='workspace-messenger';host.className='workspace-messenger';host.setAttribute('aria-label','팀 메신저');
    const frame=document.createElement('iframe');frame.id='messenger-frame';frame.title='SYNK 팀 메신저';frame.allow='microphone; display-capture; autoplay; fullscreen';frame.src='/messenger/';frame.setAttribute('referrerpolicy','same-origin');
    host.append(frame);document.body.append(host);workspaceModule.host=host;workspaceModule.frame=frame;
    startWorkspaceModuleLoading();
    frame.addEventListener('load',()=>{if(workspaceModule.frame!==frame)return;syncWorkspaceModuleGeometry();sendWorkspaceMessage({type:'workspace:ready-check'});sendWorkspaceMessage({type:'workspace:visible',visible:state.tab==='messenger'&&!workspaceBlocksBackground()});sendWorkspaceMessage(workspaceThemeMessage());});
  }
  workspaceModule.slot=document.getElementById('messenger-module-slot');workspaceModule.observer?.disconnect();
  if(workspaceModule.slot&&typeof ResizeObserver==='function'){workspaceModule.observer=new ResizeObserver(syncWorkspaceModuleGeometry);workspaceModule.observer.observe(workspaceModule.slot);}
  if(workspaceModule.host){workspaceModule.host.hidden=!shown;workspaceModule.host.inert=!shown||workspaceBlocksBackground()||Boolean(document.getElementById('overlay')?.children.length);workspaceModule.host.setAttribute('aria-hidden',String(!shown));sendWorkspaceMessage({type:'workspace:visible',visible:shown&&!workspaceBlocksBackground()});}
  syncWorkspaceLoading();syncWorkspaceModuleGeometry();renderWorkspaceUnread();renderWorkspaceCall();requestAnimationFrame(syncWorkspaceModuleGeometry);
}
function syncWorkspaceModuleGeometry(){
  if(typeof state==='undefined')return;
  const {host,slot}=workspaceModule;if(!host||!slot||state.tab!=='messenger')return;
  const rect=slot.getBoundingClientRect();
  if(rect.width<1||rect.height<1){host.classList.add('is-geometry-pending');return;}
  host.classList.remove('is-geometry-pending');
  Object.assign(host.style,{left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
}
// 바탕 색(종이 · 검정)을 메신저 틀에도 알린다(12-06 유호님 「메신저도 검정」). 고를 때마다 바로 보낸다
function workspaceThemeMessage(){return {type:'workspace:theme',theme:(typeof document!=='undefined'&&document.documentElement?.dataset?.lobbyTheme)==='night'?'night':'paper'};}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('synk:lobby-theme',event=>{if(workspaceModule.frame)sendWorkspaceMessage({type:'workspace:theme',theme:event?.detail?.theme==='night'?'night':'paper'});});
function sendWorkspaceMessage(message){if(workspaceModule.frame?.contentWindow)workspaceModule.frame.contentWindow.postMessage(message,location.origin);}
function retryWorkspaceModule(){if(workspaceModule.voice?.call)return;if(workspaceModule.frame){workspaceModule.ready=false;workspaceModule.loadRetries=0;workspaceModule.loadStartedAt=Date.now();startWorkspaceModuleLoading();syncWorkspaceLoading();workspaceModule.frame.src='/messenger/';}else mountWorkspaceModule();}
function openWorkspaceDestination(value){
  const action=typeof safeMarinAction==='function'?safeMarinAction(value):null;if(!action||action.type!=='messenger'||!state.user)return false;
  workspaceModule.open={type:'workspace:open',requestId:crypto.randomUUID(),...(action.channelId?{channelId:action.channelId}:{}),...(action.userId?{userId:action.userId}:{}),...(action.messageId?{messageId:action.messageId}:{}),...(action.fileId?{fileId:action.fileId}:{}),...(action.panel?{panel:action.panel}:{})};
  selectWorkspaceView('messenger');state.error='';render();workspaceScrollTop();if(workspaceModule.ready)sendWorkspaceMessage(workspaceModule.open);return true;
}
function workspaceReadStamp(){return ++workspaceModule.readOrder;}
function workspaceParseDataVersion(raw){
  if(typeof raw!=='string'||!raw)return null;
  const parts=raw.split(':');
  if(parts.length===2){
    const [boot,s]=parts,seq=Number(s);
    return boot&&Number.isSafeInteger(seq)&&seq>=0?{boot,seq,resp:null}:null;
  }
  if(parts.length===3){
    const [boot,s,r]=parts,seq=Number(s),resp=Number(r);
    return boot&&Number.isSafeInteger(seq)&&seq>=0&&Number.isSafeInteger(resp)&&resp>=0?{boot,seq,resp}:null;
  }
  return null;
}
function workspaceDataVersionOf(value){
  if(!value||typeof value!=='object'||typeof apiResponseVersions==='undefined'||!apiResponseVersions)return null;
  return workspaceParseDataVersion(apiResponseVersions.get(value));
}
function workspaceAdminSummaryOrder(){return Number(workspaceModule.summaryOrder)||0;}
function workspaceDetailNewerThanSummary(detailData,detailOrder,detailAt){
  const dVer=workspaceDataVersionOf(detailData),sVer=workspaceDataVersionOf(workspaceModule.summary);
  if(dVer&&sVer&&dVer.boot===sVer.boot)return dVer.seq>=sVer.seq;
  if(sVer&&!dVer)return false;
  const sumOrder=workspaceAdminSummaryOrder();
  if(sumOrder>0&&detailOrder>0)return detailOrder>sumOrder;
  if(sumOrder>0&&!(detailOrder>0))return false;
  return (Number(detailAt)||0)>=(Number(workspaceModule.summaryAt)||0);
}
function workspaceAdminAllowed(){return Boolean(typeof state!=='undefined'&&state.user&&typeof isAdmin==='function'&&isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode()));}
function workspaceAdminSummaryActive(key=''){
  if(!workspaceAdminAllowed()||workspaceModule.summaryFailed)return false;
  if(!workspaceModule.summary)return true;
  const badges=workspaceModule.summary.adminBadges;
  if(!badges||typeof badges!=='object')return false;
  return key?Object.hasOwn(badges,key):Object.keys(badges).length>0;
}
function workspaceAdminBadge(key){return workspaceAdminAllowed()?(workspaceModule.summary?.adminBadges?.[key]||null):null;}
function workspaceAdminSummaryAt(){return Number(workspaceModule.summaryAt)||0;}
function workspaceAdminFallbackBadges(){
  if(!workspaceAdminAllowed())return;
  if(!workspaceAdminSummaryActive('opsApprovals')&&typeof opsApprovalsBadgeEnsure==='function')opsApprovalsBadgeEnsure();
  if(!workspaceAdminSummaryActive('workflowBoard')&&typeof workflowBoardBadgeEnsure==='function')workflowBoardBadgeEnsure();
  if(!workspaceAdminSummaryActive('rsiHealth')&&typeof rsiHealthBadgeEnsure==='function')rsiHealthBadgeEnsure();
  if(!workspaceAdminSummaryActive('collected')&&typeof collectedBadgeEnsure==='function')collectedBadgeEnsure();
  if(!workspaceAdminSummaryActive('tips')&&typeof tipSharesBadgeEnsure==='function')tipSharesBadgeEnsure();
}
function workspaceAdminCounts(){
  if(!workspaceAdminAllowed())return {opsApprovalsPending:0,tipsWaiting:0,collectedUndecided:0,workflowAttention:0,workflowStale:false,rsiUndecided:0,total:0,stale:false};
  const opsApprovalsPending=typeof opsApprovalsPendingCount==='function'?opsApprovalsPendingCount():Math.max(0,Number(workspaceAdminBadge('opsApprovals')?.pending)||0);
  const tipsWaiting=typeof tipSharesWaitingCount==='function'?tipSharesWaitingCount():Math.max(0,Number(workspaceAdminBadge('tips')?.waiting)||0);
  const collectedUndecidedCount=typeof collectedUndecided==='function'?collectedUndecided():Math.max(0,Number(workspaceAdminBadge('collected')?.undecided)||0);
  const workflowAttention=typeof workflowBoardAttentionCount==='function'?workflowBoardAttentionCount():Math.max(0,Number(workspaceAdminBadge('workflowBoard')?.attention)||0);
  const workflowStale=typeof workflowBoardStaleFlag==='function'?workflowBoardStaleFlag():Boolean(workspaceAdminBadge('workflowBoard')?.stale);
  const rsiUndecided=typeof rsiHealthUndecided==='function'?rsiHealthUndecided():Math.max(0,Number(workspaceAdminBadge('rsiHealth')?.undecided)||0);
  const total=opsApprovalsPending+tipsWaiting+collectedUndecidedCount+workflowAttention+rsiUndecided;
  return {opsApprovalsPending,tipsWaiting,collectedUndecided:collectedUndecidedCount,workflowAttention,workflowStale,rsiUndecided,total,stale:total===0&&workflowStale};
}
function workspaceAdminBadgeMarkup(){
  if(!workspaceAdminAllowed())return '';
  const {total,stale}=workspaceAdminCounts(),shown=total>0||stale;
  const text=total>99?'99+':total>0?String(total):stale?'!':'';
  const sr=total>0?`, 확인할 관리 항목 ${total}건`:stale?', 워크플로우 계기판 동기화 확인 필요':'';
  return `<b class="ws-admin-count${stale&&!total?' is-stale':''}" data-ws-admin-count aria-hidden="true"${shown?'':' hidden'}>${text}</b><span class="sr-only" data-ws-admin-sr>${sr}</span>`;
}
function renderWorkspaceAdminBadges({summaryOnly=false}={}){
  const allowed=workspaceAdminAllowed();
  const {total,stale}=allowed?workspaceAdminCounts():{total:0,stale:false};
  const shown=allowed&&(total>0||stale);
  const text=total>99?'99+':total>0?String(total):stale?'!':'';
  const sr=total>0?`, 확인할 관리 항목 ${total}건`:stale?', 워크플로우 계기판 동기화 확인 필요':'';
  document.querySelectorAll?.('[data-ws-admin-count]')?.forEach(badge=>{badge.hidden=!shown;badge.textContent=text;badge.classList?.toggle('is-stale',Boolean(stale&&!total));});
  document.querySelectorAll?.('[data-ws-admin-sr]')?.forEach(node=>{node.textContent=sr;});
  if(!summaryOnly){
    if(typeof opsApprovalsPaintBadges==='function')opsApprovalsPaintBadges({fromSummary:true});
    if(typeof workflowBoardPaintBadges==='function')workflowBoardPaintBadges({fromSummary:true});
    if(typeof rsiHealthPaintBadges==='function')rsiHealthPaintBadges({fromSummary:true});
    if(typeof collectedPaintBadges==='function')collectedPaintBadges({fromSummary:true});
    if(typeof tipSharesPaintBadges==='function')tipSharesPaintBadges({fromSummary:true});
  }
  if(typeof wsOfficeSyncAdminRow==='function')wsOfficeSyncAdminRow();
}
async function refreshWorkspaceSummary({force=false,coalesce=false}={}){
  if(!state.user)return;
  const startedAt=Date.now();
  // 짧은 15초 창 안의 중복 호출만 건너뛴다. 직전 요청이 응답 없이 멈춰도 20초 주기 폴링은 막히지 않는다.
  if(!force&&workspaceModule.summaryPending&&startedAt-workspaceModule.summaryLastStartAt<15000)return;
  // 메신저 미읽음 이벤트처럼 짧은 간격으로 반복되는 강제 갱신은 진행 중 요청과 병합해 동시 폭주를 막고 완료 직후 1회 재조회한다.
  if(coalesce&&workspaceModule.summaryPending&&startedAt-workspaceModule.summaryLastStartAt<15000){workspaceModule.summaryCoalescedForce=true;return;}
  workspaceModule.summaryCoalescedForce=false;
  const userId=state.user.id,gen=workspaceModule.summaryGen,order=workspaceReadStamp();
  // 35초 넘게 응답 없는 hang 요청만 취소한다: 1초 간격 강제 갱신이나 21초 정상 느린 응답은 끊지 않으면서 영구 누적은 막는다.
  const aborts=workspaceModule.summaryAborts||(workspaceModule.summaryAborts=[]);
  while(aborts.length&&startedAt-aborts[0].startedAt>=35000){try{aborts.shift()?.ctrl?.abort();}catch{}}
  const ctrl=typeof AbortController==='function'?new AbortController():null;
  const entry=ctrl?{ctrl,startedAt}:null;
  if(entry)aborts.push(entry);
  workspaceModule.summaryLastStartAt=startedAt;workspaceModule.summaryLastStartOrder=order;workspaceModule.summaryPending=true;
  try{
    const result=await api('/api/workspace-summary',undefined,'GET',ctrl?{signal:ctrl.signal}:{});
    if(state.user?.id!==userId||gen!==workspaceModule.summaryGen||ctrl?.signal?.aborted)return;
    const nextVer=workspaceDataVersionOf(result),prevVer=workspaceDataVersionOf(workspaceModule.summary);
    // 서버 단일 프로세스의 응답 순번(resp)이 있으면 메신저 별도 SQLite 변경까지 포함해 실제 서버 조회 순서로 비교한다.
    if(nextVer&&prevVer&&nextVer.boot===prevVer.boot){
      if(nextVer.resp!==null&&prevVer.resp!==null){if(nextVer.resp<prevVer.resp)return;}
      else if(nextVer.seq<prevVer.seq||(nextVer.seq===prevVer.seq&&order<workspaceModule.summaryOrder))return;
    }else if(order<workspaceModule.summaryOrder)return;
    workspaceModule.summary=result;workspaceModule.summaryAt=Math.max(workspaceModule.summaryAt||0,startedAt);workspaceModule.summaryOrder=Math.max(workspaceModule.summaryOrder||0,order);
    workspaceModule.summaryFailed=workspaceAdminAllowed()&&(!result?.adminBadges||typeof result.adminBadges!=='object'||!Object.keys(result.adminBadges).length);
    renderWorkspaceUnread();renderWorkspaceAdminBadges();workspaceAdminFallbackBadges();
  }catch(error){
    if(ctrl?.signal?.aborted||error?.name==='AbortError')return;
    if(state.user?.id===userId&&gen===workspaceModule.summaryGen&&!workspaceModule.summary){
      workspaceModule.summaryFailed=true;workspaceAdminFallbackBadges();
    }
    /* The normal auth handler handles expired company sessions. */
  }finally{
    if(entry){const i=aborts.indexOf(entry);if(i>=0)aborts.splice(i,1);}
    if(gen===workspaceModule.summaryGen&&workspaceModule.summaryLastStartOrder===order){
      workspaceModule.summaryPending=false;
      if(workspaceModule.summaryCoalescedForce&&state.user?.id===userId){
        workspaceModule.summaryCoalescedForce=false;
        void refreshWorkspaceSummary({force:true,coalesce:true});
      }
    }
  }
}
function renderWorkspaceUnread(){
  const value=Math.max(0,Number(workspaceModule.summary?.messenger?.unread)||0);
  document.querySelectorAll('.messenger-unread').forEach(badge=>{badge.hidden=!value;badge.textContent=value>99?'99+':String(value);badge.setAttribute('aria-label',`안 읽은 메시지 ${value}개`);});
}
function startWorkspaceSummary(){
  clearInterval(workspaceModule.timer);void refreshWorkspaceSummary();void probeWorkspaceVoice();
  workspaceModule.timer=setInterval(()=>{if(state.user&&!document.hidden)void refreshWorkspaceSummary();},20000);
}
// Calls are off by default. Only a workspace with calls enabled preloads the messenger frame.
async function probeWorkspaceVoice(){
  const userId=state.user?.id,probe=++workspaceModule.voiceProbe;if(!userId||workspaceModule.preload)return;
  try{
    const response=await fetch('/messenger/api/voice',{credentials:'same-origin',headers:{Accept:'application/json'}});if(!response.ok)return;
    const capabilities=await response.json();if(probe!==workspaceModule.voiceProbe||state.user?.id!==userId||capabilities?.enabled!==true)return;
    workspaceModule.preload=true;mountWorkspaceModule();
  }catch{/* The messenger tab still opens the frame on demand. */}
}
const workspaceCallGlyphs={mic:'<path d="M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3"/>',micOff:'<path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5 11a7 7 0 0 0 11.4 5.4M12 18v3M3 3l18 18"/>',leave:'<path d="M4.5 13.5c4.6-4.4 10.4-4.4 15 0l-2.1 2.4-3-1.3v-2.2a10 10 0 0 0-4.8 0v2.2l-3 1.3z"/>',open:'<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',screen:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M9.5 7.5l5 5M14.5 7.5l-5 5"/>',phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'};
function workspaceCallGlyph(name){return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${workspaceCallGlyphs[name]}</svg>`;}
function workspaceCallClock(ms){const total=Math.max(0,Math.floor(ms/1000)),h=Math.floor(total/3600),m=Math.floor(total%3600/60),sec=total%60;return h?`${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${m}:${String(sec).padStart(2,'0')}`;}
// Mini controls outside the messenger: the call itself stays in the persistent frame.
function renderWorkspaceCall(){
  const voice=workspaceModule.voice,call=voice?.call&&!voice.call.ended?voice.call:null,incoming=voice?.incoming&&Date.parse(voice.incoming.expiresAt)>Date.now()?voice.incoming:null;
  const show=Boolean(state.user&&workspaceModule.host&&state.tab!=='messenger'&&(call||incoming));
  let dock=document.getElementById('workspace-call');
  if(!show){if(dock)dock.hidden=true;clearInterval(workspaceModule.voiceTimer);workspaceModule.voiceTimer=null;return;}
  if(!dock){dock=document.createElement('section');dock.id='workspace-call';dock.className='workspace-call workspace-call-dock';dock.setAttribute('aria-label','통화 미니 조작');document.body.append(dock);dock.addEventListener('click',workspaceCallAction);}
  dock.classList.toggle('is-ringing',Boolean(incoming));
  const tone=!call?'':call.phase==='connected'?'live':['reconnecting','pausing','recoverable'].includes(call.phase)?'warn':'pending';
  const left=incoming?Math.max(0,Math.ceil((Date.parse(incoming.expiresAt)-Date.now())/1000)):0;
  const ring=incoming?`<div class="workspace-call-ring" role="alertdialog" aria-label="통화 초대"><span class="workspace-call-ring-icon">${workspaceCallGlyph('phone')}</span><div class="workspace-call-text"><strong>${escape(incoming.fromName)}님이 통화에 불렀어요</strong><span>${escape(incoming.channelName)} · <span data-workspace-call-left>${left}</span>초 남음</span></div><div class="workspace-call-actions"><button type="button" class="workspace-call-button" data-workspace-call="reject" data-invitation="${escape(incoming.id)}">거절</button><button type="button" class="workspace-call-button primary" data-workspace-call="accept" data-invitation="${escape(incoming.id)}" ${incoming.busy?'disabled title="지금 통화에서 먼저 나와 주세요"':''}>수락</button></div></div>`:'';
  const pill=call?`<div class="workspace-call-pill" data-tone="${tone}"><span class="workspace-call-chip">${escape(call.phase==='connected'?'통화 중':call.label||'통화')}</span><div class="workspace-call-text"><strong>${escape(call.channelName||'대화방')}</strong><span>${call.startedAt?`<time data-workspace-call-clock>${workspaceCallClock(Date.now()-call.startedAt)}</time> · `:''}${call.remoteSharing?`${escape(call.remoteSharing)}님 화면 공유 중`:call.audioBlocked?'소리가 막혀 있어요':`${Number(call.people)||1}명`}</span></div><div class="workspace-call-actions">${call.phase==='recoverable'?'':call.canSpeak?`<button type="button" class="workspace-call-icon${call.muted?' muted':''}" data-workspace-call="mute" aria-pressed="${call.muted}" aria-label="${call.muted?'마이크 켜기':'마이크 끄기'}" title="${call.muted?'마이크 켜기':'마이크 끄기'}">${workspaceCallGlyph(call.muted?'micOff':'mic')}</button>`:''}${call.sharing?`<button type="button" class="workspace-call-icon active" data-workspace-call="stop-share" aria-label="화면 공유 중지" title="화면 공유 중지">${workspaceCallGlyph('screen')}</button>`:''}<button type="button" class="workspace-call-icon" data-workspace-call="open" aria-label="통화 화면 열기" title="통화 화면 열기">${workspaceCallGlyph('open')}</button><button type="button" class="workspace-call-icon danger" data-workspace-call="leave" aria-label="통화에서 나가기" title="나가기">${workspaceCallGlyph('leave')}</button></div></div>`:'';
  const html=ring+pill;
  if(dock.dataset.html!==html.replace(/<span data-workspace-call-left>\d+<\/span>|<time data-workspace-call-clock>[^<]*<\/time>/g,'')){const focused=dock.contains(document.activeElement)?document.activeElement.dataset.workspaceCall:null;dock.innerHTML=html;dock.dataset.html=html.replace(/<span data-workspace-call-left>\d+<\/span>|<time data-workspace-call-clock>[^<]*<\/time>/g,'');if(focused)dock.querySelector(`[data-workspace-call="${focused}"]`)?.focus({preventScroll:true});}
  else{const counter=dock.querySelector('[data-workspace-call-left]');if(counter)counter.textContent=String(left);const time=dock.querySelector('[data-workspace-call-clock]');if(time&&call?.startedAt)time.textContent=workspaceCallClock(Date.now()-call.startedAt);}
  dock.hidden=false;
  if(!workspaceModule.voiceTimer)workspaceModule.voiceTimer=setInterval(renderWorkspaceCall,1000);
}
function workspaceCallAction(event){
  const button=event.target.closest('[data-workspace-call]');if(!button||!state.user)return;
  const action=button.dataset.workspaceCall,invitationId=button.dataset.invitation;
  if(['open','accept'].includes(action)){selectWorkspaceView('messenger');state.error='';render();}
  if(action==='accept'||action==='reject')button.disabled=true;
  sendWorkspaceMessage({type:'workspace:voice',action,...(invitationId?{invitationId}:{})});
}
function workspaceLinkDestination(value){
  if(typeof value!=='string'||value.length>1800)return null;
  let url;try{url=new URL(value,location.origin);}catch{return null;}
  if(url.origin!==location.origin||url.pathname!=='/'||url.username||url.password||url.search&&url.hash)return null;
  const params=new URLSearchParams(url.hash?url.hash.slice(1):url.search),view=params.get('view')||params.get('tab');
  if(!['overview','analysis','history','content','channels','marketing'].includes(view))return null;
  const keys=[...params.keys()];if(keys.some(key=>!['view','tab','section','teamId','draftId'].includes(key))||new Set(keys).size!==keys.length||params.has('view')&&params.has('tab'))return null;
  const section=params.get('section')||'',teamId=params.get('teamId')||'',draftId=params.get('draftId')||'';
  if(teamId&&!/^[a-zA-Z0-9_. -]{1,100}$/.test(teamId)||draftId&&!/^[a-zA-Z0-9_-]{1,100}$/.test(draftId))return null;
  if(view==='content'){if(section&&!['library','plan','examples'].includes(section)||teamId||draftId&&section!=='plan')return null;}
  else if(draftId||section&&!['mine','team','all','summary','channels'].includes(section)||teamId&&section!=='team')return null;
  return{view,section,teamId:teamId||undefined,draftId:draftId||undefined};
}
async function navigateWorkspaceLink(value){
  const destination=workspaceLinkDestination(value);if(!destination||!state.user)return false;
  selectWorkspaceView(destination.view,destination.section,destination.teamId,destination.draftId);
  state.reportRequest=(Number(state.reportRequest)||0)+1;state.report=null;state.error='';render();workspaceScrollTop();
  if(state.tab==='content')await loadContentWorkspace();else if(['overview','analysis','history'].includes(state.tab)&&state.marketingView!=='channels')await loadReport();
  return true;
}
function prepareWorkspaceShare(workspaceLink,target={}){
  if(isViewer()||!workspaceLinkDestination(workspaceLink?.url))return false;
  workspaceModule.share={type:'workspace:share',title:workspaceLink.title,url:new URL(workspaceLink.url,location.origin).href,workspaceLink,requestId:crypto.randomUUID(),...(target.channelId?{channelId:target.channelId}:{}),...(target.userId?{userId:target.userId}:{})};
  selectWorkspaceView('messenger');state.error='';render();workspaceScrollTop();
  if(workspaceModule.ready)sendWorkspaceMessage(workspaceModule.share);
  return true;
}
function shareWorkspaceView(){
  if(isViewer()||!workspaceViewNames[state.tab])return;
  // Share the permitted screen title/link only. Private drafts and assets never enter a message.
  const section=workspaceSection(),reportView=['overview','analysis','history'].includes(state.tab)&&section!=='channels';
  const title=reportView?marketingScopeTitle()+(state.tab==='analysis'?' · 상세 분석':state.tab==='history'?' · 전체 추이':''):workspaceViewNames[state.tab]+(section==='channels'?' · 채널과 수집':state.tab==='content'&&cp.view==='examples'?' · 좋은 콘텐츠':'');
  const url=new URL('/',location.origin);url.hash=new URLSearchParams({view:state.tab,...(section?{section}:{}),...(reportView&&section==='team'&&state.teamId?{teamId:state.teamId}:{})}).toString();
  prepareWorkspaceShare({title,url:url.pathname+url.hash,kind:reportView?'report':'screen'});
}
window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==workspaceModule.frame?.contentWindow||!event.data||typeof event.data!=='object')return;
  const type=event.data.type;
  // 메신저 작성칸에서 누른 Ctrl \ 는 메신저가 workspace:key로 넘긴다(같은 출처의 메신저 틀에서 온 것만 위에서 걸렀다).
  if(type==='workspace:key'){if(event.data.key==='side'){if(wsClient.overlay)wsSideOverlay(false);else if(!wsLayerOpen())wsSideToggle();}return;}
  if(type==='messenger:device-notifications'){if(state.user)void window.SynkDeviceNotifications?.open();return;}
  if(type==='messenger:admin-open'){
    if(state.user&&isAdmin()){
      selectWorkspaceView('admin');render();workspaceScrollTop();
      if(event.data.solioNotice&&typeof adminSolioOpenNotice==='function')adminSolioOpenNotice(event.data.solioNotice);
    }
    return;
  }
  if(type==='messenger:social-open'){if(state.user&&state.tab==='messenger'&&typeof openSocialWorkspace==='function')openSocialWorkspace('queue');return;}
  if(type==='messenger:clip-to-crm'){
    if(state.user&&typeof waViewAllowed==='function'&&!waViewAllowed('crm')){notify('고객 관리 권한이 있는 계정에서 이용할 수 있어요.');return;}
    if(state.user&&typeof crmOpenMessengerClipModal==='function')void crmOpenMessengerClipModal(event.data.message);
    return;
  }
  if(type==='messenger:automation-open'){
    if(state.user&&state.tab==='messenger'){if(typeof isAdmin==='function'&&isAdmin()){selectWorkspaceView('ops-health','automation');render();}else{if(typeof wrIdentity==='function')wrIdentity();makerTools.view='automation';selectWorkspaceView('workroom','tools');render();makerToolsEnsure();}}
    return;
  }
  if(type==='messenger:client-open'){
    if(state.user&&typeof openClientWorkflowLink==='function')void Promise.resolve(openClientWorkflowLink(event.data.url)).catch(error=>notify(error.message));
    return;
  }
  if(type==='messenger:publication-open'){
    try{const target=new URL(event.data.url,location.origin);if(state.user&&target.origin===location.origin&&target.pathname==='/'&&!target.hash&&!target.username&&!target.password&&target.searchParams.get('tab')==='social'&&['queue','compose'].includes(target.searchParams.get('section'))&&[...target.searchParams.keys()].every(key=>['tab','section'].includes(key)&&target.searchParams.getAll(key).length===1)){openSocialWorkspace(target.searchParams.get('section'));return;}}catch{}
    if(state.user&&typeof openPublicationWorkflowLink==='function')void Promise.resolve(openPublicationWorkflowLink(event.data.url)).catch(error=>notify(error.message));
    return;
  }
  if(type==='messenger:view'){workspaceModule.messengerView=event.data.view==='room'?'room':'list';document.querySelector('.app-shell')?.setAttribute('data-messenger-view',workspaceModule.messengerView);requestAnimationFrame(syncWorkspaceModuleGeometry);return;}
  if(type==='messenger:navigate'){void navigateWorkspaceLink(event.data.url).catch(error=>notify(error.message));return;}
  if(type==='messenger:voice'){const hadCall=Boolean(workspaceModule.voice?.call);workspaceModule.voice=event.data.voice&&typeof event.data.voice==='object'?event.data.voice:null;if(workspaceModule.voice?.call)stopWorkspaceModuleLoading();else if(hadCall)resumeWorkspaceModuleLoading();renderWorkspaceCall();return;}
  if(type==='messenger:ready'){stopWorkspaceModuleLoading();workspaceModule.loadDelayed=false;workspaceModule.ready=true;syncWorkspaceLoading();sendWorkspaceMessage(workspaceThemeMessage());sendWorkspaceMessage({type:'workspace:visible',visible:state.tab==='messenger'&&!workspaceBlocksBackground()});if(workspaceModule.share)sendWorkspaceMessage(workspaceModule.share);if(state.tab==='messenger'&&workspaceModule.open)sendWorkspaceMessage(workspaceModule.open);return;}
  if(type==='messenger:open-received'){if(event.data.requestId===workspaceModule.open?.requestId)workspaceModule.open=null;return;}
  if(type==='messenger:share-received'){if(event.data.requestId===workspaceModule.share?.requestId)workspaceModule.share=null;return;}
  if(type==='messenger:unread'){clearTimeout(workspaceModule.unreadTimer);workspaceModule.unreadTimer=setTimeout(()=>void refreshWorkspaceSummary({force:true,coalesce:true}),400);return;}
  if(type==='messenger:team'){state.tab='members';state.workspaceToolsOpen=false;render();return;}
  if(type==='messenger:auth-expired'){
    state.user=null;state.data=null;state.report=null;state.authMode='login';state.hypeRequest++;state.hype=null;state.workspaceToolsOpen=false;
    if(typeof resetContentWorkspace==='function')resetContentWorkspace();if(typeof resetStudioWorkspace==='function')resetStudioWorkspace();if(typeof resetAdminWorkspace==='function')resetAdminWorkspace();
    closeModal();renderAuth();notify('로그인이 만료됐어요. 회사 계정으로 다시 로그인해 주세요.');
  }
});
window.addEventListener('resize',syncWorkspaceModuleGeometry);
globalThis.navigator?.serviceWorker?.addEventListener('message',event=>{
  const stamp=companyAuthSnapshot();
  void (async()=>{
    if(!stamp.userId||!await window.SynkDeviceNotifications?.isTrustedWorkerMessage(event)||!companyAuthCurrent(stamp))return;
    const me=await api('/api/me');
    if(!companyAuthCurrent(stamp)||me.user?.id!==stamp.userId||me.csrfToken!==state.csrf)return;
    openWorkspaceDestination({type:'messenger',label:'알림',panel:'notifications'});
  })().catch(()=>{});
});
document.addEventListener('scroll',syncWorkspaceModuleGeometry,{passive:true,capture:true});
document.addEventListener('visibilitychange',()=>{if(typeof state==='undefined')return;if(document.hidden)stopWorkspaceModuleLoading();else{resumeWorkspaceModuleLoading();if(state.user)void refreshWorkspaceSummary();}});
window.addEventListener('online',resumeWorkspaceModuleLoading);
window.addEventListener('offline',stopWorkspaceModuleLoading);
window.addEventListener('pagehide',stopWorkspaceModuleLoading);
window.addEventListener('pageshow',event=>{if(event.persisted)resumeWorkspaceModuleLoading();});

const workspaceOverlayObserver=typeof MutationObserver==='function'?new MutationObserver(()=>{syncWorkspaceBackgroundInert();}):null;
if(workspaceOverlayObserver&&document.getElementById('overlay'))workspaceOverlayObserver.observe(document.getElementById('overlay'),{childList:true});
