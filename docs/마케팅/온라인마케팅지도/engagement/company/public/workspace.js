'use strict';

// A persistent same-origin module keeps conversations and drafts alive across tabs.
const workspaceModule={userId:null,host:null,frame:null,ready:false,loadTimer:null,loadGeneration:0,loadDelayed:false,loadRetries:0,loadStartedAt:null,share:null,open:null,summary:null,summaryPending:false,summaryCoalescedForce:false,summaryLastStartAt:0,summaryLastStartOrder:0,summaryAborts:[],summaryFailed:false,summaryAt:0,summaryOrder:0,readOrder:0,summaryGen:0,timer:null,unreadTimer:null,observer:null,slot:null,preload:false,messengerView:'list',voice:null,voiceTimer:null,voiceProbe:0};
const workspaceViewNames={overview:'마케팅 현황',analysis:'성과 분석',history:'전체 추이',content:'콘텐츠 기획'};
// 허용 화면 목록: 사무실, 고객, 메신저, 만들기, SNS, 사람, 수집함, 아카데미 수업, SHIFT 강의.
const workspacePrimaryTabs=[['home','오늘','sun'],['crm','고객','users'],['messenger','메신저','chat'],['workroom','작업실','edit'],['social','SNS','megaphone'],['members','사람·조직','users'],['research','수집함','inbox'],['teaching','아카데미 수업','book'],['path','라이프 상담','compass'],['students','학생 관리','users'],['lectures','SHIFT 강의','presentation']];
const workspaceNavDisplayLabel=(id,label)=>({home:'사무실',crm:'고객',research:'수집함',workroom:'만들기',members:'사람',teaching:'아카데미 한국어 수업',path:'라이프 유학 정착 상담',students:'학생 관리',lectures:'SHIFT AI 강의',admin:'관리자','ops-health':'운영 현황'})[id]||label;
// 「내 차례」 받은편지함(2026-11-24 시안 F): ?tab=home&section=inbox&room=… — 방은 이 여섯만 받는다.
const WORKSPACE_ROOM_IDS=['lab','shift','pulse','path','desk','lounge'];
const workspaceInbox={open:false,room:'',sel:'',detail:false,fromOffice:false,noteFor:'',chatConfirm:'',skipped:[]};
// 왼쪽 메뉴 · 아래 탭의 1.5px 선 그림(시안 F와 같은 획).
const WORKSPACE_SHELL_GLYPHS={
  office:'<path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6"/>',
  inbox:'<path d="M3.5 13.5h4.2l1.6 2.6h5.4l1.6-2.6h4.2"/><path d="M6 5h12l2.5 8.5v5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-5z"/>',
  chat:'<path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-8L6.5 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z"/>',
  sns:'<path d="M4 10v4a1 1 0 0 0 1 1h2.5l6 4V5l-6 4H5a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
  make:'<path d="M15 4.5l4.5 4.5L9 19.5H4.5V15z"/><path d="M12.5 7l4.5 4.5"/>',
  people:'<path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/><path d="M3 19.5c.6-3 3-4.8 6-4.8s5.4 1.8 6 4.8"/><path d="M16 5a3 3 0 0 1 0 6M18 14.8c1.6.6 2.7 2.2 3 4.7"/>',
  admin:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><path d="M15 5v4M9 15v4"/>',
  collect:'<path d="M12 4v9M8 9.5l4 4 4-4"/><path d="M4 14.5v4A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-4"/>',
  board:'<path d="M4 20h16"/><path d="M6.5 16v-5M11 16V7M15.5 16v-7M20 16v-3"/>',
  health:'<path d="M3.5 12.5h4l2.5-6 4 11 2.5-5h4"/>',
  search:'<path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z"/><path d="M15.5 15.5L20 20"/>',
  more:'<path d="M5 7h14M5 12h14M5 17h14"/>',
  file:'<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/>',
  tip:'<path d="M12 3.5l2.2 5.3 5.3 2.2-5.3 2.2L12 18.5l-2.2-5.3L4.5 11l5.3-2.2z"/>',
  approvals:'<path d="M5 4.5h14v15H5z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  settings:'<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2.1-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2.1 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2.1 1.2L10 21h4l.5-2.6a7 7 0 0 0 2.1-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
  chev:'<path d="M9 6l6 6-6 6"/>',
  left:'<path d="M15 5l-7 7 7 7"/>',
  external:'<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
function workspaceShellGlyph(name){return `<svg class="ws-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${WORKSPACE_SHELL_GLYPHS[name]||WORKSPACE_SHELL_GLYPHS.office}</svg>`;}
// 독 · 아래 탭 · 관리 창의 두 겹 유리 아이콘(12-05 젤리 유리 시안 그대로). 먹 조각(b) 위에 유리 조각(f)이 겹치고, 겹친 자리는 먹이 유리 너머로 흐려져 비친다. d는 유리 위 먹 무늬다.
// 메뉴 이름(office · inbox …)을 시안의 아이콘 이름으로 옮긴다. 선 아이콘 한 벌은 어느 앱에나 있는 모습이라 우리 것으로 다시 그렸다(12-04 카본 · GPT).
const WORKSPACE_GLASS_LINE='fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const WORKSPACE_GLASS_HEART='<path d="M16.6 22.3c-.3 0-.5-.1-.7-.2-2.7-1.7-5-3.9-5-6.5a3.3 3.3 0 0 1 5.7-2.3 3.3 3.3 0 0 1 5.7 2.3c0 2.6-2.3 4.8-5 6.5-.2.1-.4.2-.7.2z"/>';
const WORKSPACE_GLASS_GLYPHS={
  home:{b:'<path d="M2.3 11c0-.9.4-1.7 1-2.3l5.9-5.3a3.2 3.2 0 0 1 4.3 0l5.9 5.3c.6.6 1 1.4 1 2.3v5.5a3.2 3.2 0 0 1-3.2 3.2H5.5a3.2 3.2 0 0 1-3.2-3.2z"/>',f:'<rect x="11.2" y="11.4" width="10.6" height="10.6" rx="3.4"/>'},
  card:{b:'<rect x="6" y="3" width="15.6" height="11.6" rx="3.2"/>',f:'<rect x="2.4" y="8.4" width="16.2" height="12.4" rx="3.4"/>',d:`<path d="M6.2 13h5.4" ${WORKSPACE_GLASS_LINE} stroke-width="1.9"/>`},
  chat:{b:'<path d="M12.2 2.6h5.6a3.9 3.9 0 0 1 3.9 3.9v3.6a3.9 3.9 0 0 1-2.4 3.6v2.2c0 .6-.7.9-1.1.5L15.6 14h-3.4a3.9 3.9 0 0 1-3.9-3.9V6.5a3.9 3.9 0 0 1 3.9-3.9z"/>',f:'<path d="M6.4 8h6.8a4.1 4.1 0 0 1 4.1 4.1v2.8a4.1 4.1 0 0 1-4.1 4.1h-2.9l-3 2.6c-.5.4-1.2.1-1.2-.5V19a4.1 4.1 0 0 1-3.8-4.1v-2.8A4.1 4.1 0 0 1 6.4 8z"/>'},
  sns:{b:`<path d="M9.9 3.6 7.7 18.4M17 3.6l-2.2 14.8M4 8.3h16M3 13.9h16" ${WORKSPACE_GLASS_LINE} stroke-width="2.6"/>`,f:WORKSPACE_GLASS_HEART},
  make:{b:'<rect x="2.8" y="9" width="18.4" height="12.2" rx="3.2"/>',f:'<rect x="2.6" y="4.7" width="18.6" height="6.2" rx="2.6" transform="rotate(-11 4 10)"/>',d:`<path d="m8.3 4.9 2 3.9M13.7 3.9l2 3.9" ${WORKSPACE_GLASS_LINE} stroke-width="1.9"/>`},
  people:{b:'<circle cx="15.8" cy="6.9" r="3.7"/><path d="M9.4 18.3c0-4.2 2.8-6.6 6.4-6.6s6.4 2.4 6.4 6.6c0 .7-.5 1.2-1.2 1.2H10.6c-.7 0-1.2-.5-1.2-1.2z"/>',f:'<circle cx="8.7" cy="9.1" r="3.9"/><path d="M1.8 20.6c0-4.4 3-6.8 6.9-6.8s6.9 2.4 6.9 6.8c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z"/>'},
  company:{b:'<rect x="9.6" y="2.4" width="11.6" height="18.8" rx="3"/>',f:'<rect x="2.8" y="9.2" width="11" height="12.6" rx="3"/>',d:`<path d="M6.5 13.3h3.6M6.5 17.2h3.6" ${WORKSPACE_GLASS_LINE} stroke-width="1.9"/>`},
  admin:{b:`<path d="M3.4 7.7h17.2M3.4 16.3h17.2" ${WORKSPACE_GLASS_LINE} stroke-width="2.6"/>`,f:'<circle cx="15.7" cy="7.7" r="4.1"/><circle cx="8.3" cy="16.3" r="4.1"/>'},
  find:{b:`<path d="m15.4 15.4 4.8 4.8" ${WORKSPACE_GLASS_LINE} stroke-width="3.2"/><circle cx="10.6" cy="10.6" r="6.9" fill="none" stroke="currentColor" stroke-width="2.5"/>`,f:'<circle cx="10.6" cy="10.6" r="5.7"/>'},
  shield:{b:'<path d="M9.6 2.7a2.6 2.6 0 0 1 1.8 0l5.4 2a2.6 2.6 0 0 1 1.7 2.4v4.1c0 4.3-2.7 7.4-6.9 9.2-.7.3-1.5.3-2.2 0-4.2-1.8-6.9-4.9-6.9-9.2V7.1a2.6 2.6 0 0 1 1.7-2.4z"/>',f:'<circle cx="16.6" cy="16.6" r="5.4"/>',d:`<path d="m14.3 16.7 1.7 1.7 2.9-3.2" ${WORKSPACE_GLASS_LINE} stroke-width="1.9"/>`},
  heart:{b:'<rect x="2.6" y="2.8" width="15.2" height="15.2" rx="4"/>',f:WORKSPACE_GLASS_HEART},
  doc:{b:'<rect x="3" y="2.4" width="14" height="18.4" rx="3.4"/>',f:'<path d="M12.4 9.2h6.8c1 0 1.8.8 1.8 1.8v10.3c0 .8-.9 1.2-1.5.7l-3.7-3-3.7 3c-.6.5-1.5.1-1.5-.7V11c0-1 .8-1.8 1.8-1.8z"/>'},
  flow:{b:`<circle cx="6.6" cy="6.2" r="4"/><path d="M6.6 8v4.8a4 4 0 0 0 4 4H16" ${WORKSPACE_GLASS_LINE} stroke-width="2.6"/>`,f:'<circle cx="16.8" cy="16.6" r="5"/>'},
  pulse:{b:`<path d="M2.6 12.4h3.6l3-7 4.8 13.2 2.6-6.2h4.8" ${WORKSPACE_GLASS_LINE} stroke-width="2.7"/>`,f:'<circle cx="18" cy="12.4" r="4.2"/>'},
  // 운영 승인함(12-07): 결재판(먹) 위에 승인 도장(유리)과 체크. 「내 차례」의 카드와 다른 모양이다.
  approve:{b:'<rect x="3" y="3.6" width="14.6" height="17.4" rx="3.2"/>',f:'<circle cx="16.4" cy="15.8" r="5.6"/>',d:`<path d="m14 15.9 1.7 1.7 3-3.3" ${WORKSPACE_GLASS_LINE} stroke-width="1.9"/>`},
  gear:{b:'<rect x="2" y="6.8" width="19" height="10.4" rx="5.2"/>',f:'<circle cx="16" cy="12" r="6.4"/>'},
  // 방(회사) 여섯의 두 겹 유리 표식(12-06 유호님 확정 안 C: 3D 젤리 장난감을 걷어 내고 독 아이콘과 같은 먹 + 유리 결로 통일)
  room_lab:{b:'<rect x="3.2" y="3.2" width="12.6" height="15.2" rx="3.4"/>',f:'<path d="M10.4 8.2h7.6a3.4 3.4 0 0 1 3.4 3.4v3.4a3.4 3.4 0 0 1-3.4 3.4h-2.4l-2.6 2.2c-.5.4-1.2.1-1.2-.5v-1.7h-1.4A3.4 3.4 0 0 1 7 15v-3.4a3.4 3.4 0 0 1 3.4-3.4z"/>',d:`<path d="M12 13.4h4.8" ${WORKSPACE_GLASS_LINE} stroke-width="1.9"/>`},
  room_shift:{b:'<rect x="2.6" y="4.2" width="14.2" height="11.2" rx="3"/>',f:'<rect x="7.8" y="8.6" width="13.6" height="11.2" rx="3.2"/>',d:`<path d="M12.2 14.2h4.8m-2.1-2.3 2.3 2.3-2.3 2.3" ${WORKSPACE_GLASS_LINE} stroke-width="1.85"/>`},
  room_pulse:{b:'<rect x="2.6" y="4.8" width="18.8" height="14.4" rx="3.8"/>',f:'<circle cx="13.6" cy="12" r="5.6"/>',d:'<circle cx="7.4" cy="9" r="1.15"/>'},
  room_path:{b:'<path d="M4.2 20V11a7.8 7.8 0 0 1 15.6 0v9a1.4 1.4 0 0 1-1.4 1.4H5.6A1.4 1.4 0 0 1 4.2 20z"/>',f:'<circle cx="15.8" cy="14.6" r="5.6"/>',d:`<path d="M13.7 14.6h4.2m-1.8-2 2 2-2 2" ${WORKSPACE_GLASS_LINE} stroke-width="1.8"/>`},
  room_lounge:{b:'<circle cx="9.6" cy="14.4" r="6.3"/>',f:'<rect x="10.4" y="3.6" width="11" height="8.4" rx="4.2"/>',d:''},
  room_desk:{b:'<rect x="3" y="3.2" width="13.8" height="13.8" rx="3.6"/>',f:'<rect x="8.2" y="8.2" width="12.8" height="12.8" rx="3.6"/>',d:`<path d="M14.6 11.8v5.6M11.8 14.6h5.6" ${WORKSPACE_GLASS_LINE} stroke-width="1.85"/>`},
};
const WORKSPACE_GLASS_FOR={office:'home',inbox:'card',chat:'chat',sns:'sns',make:'make',people:'people',admin:'shield',approvals:'approve',tip:'heart',collect:'doc',board:'flow',health:'pulse',settings:'gear',file:'company',search:'find',more:'admin',external:'doc'};
let workspaceGlassSeq=0;
function workspaceGlassGlyph(name){
  const g=WORKSPACE_GLASS_GLYPHS[WORKSPACE_GLASS_FOR[name]||name]||WORKSPACE_GLASS_GLYPHS.home,n=++workspaceGlassSeq;
  return `<svg class="ws-glyph ws-gi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><defs><mask id="wgm${n}" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><rect x="-2" y="-2" width="28" height="28" fill="#fff"/><g fill="#000">${g.f}</g></mask><clipPath id="wgc${n}">${g.f}</clipPath></defs><g class="ws-gi-ink" fill="currentColor" mask="url(#wgm${n})">${g.b}</g><g class="ws-gi-f">${g.f}</g><g clip-path="url(#wgc${n})"><g class="ws-gi-b">${g.b}</g><g class="ws-gi-h">${g.f}</g></g>${g.d?`<g fill="currentColor">${g.d}</g>`:''}</svg>`;
}
// 회사 줄의 방 표식: 두 겹 유리 아이콘과 오른쪽 위 방 색 점(12-06 안 C. 3D 젤리 그림은 그리지 않는다. 서버의 /ws-jelly/ 그림 주소는 예전 링크를 위해 남아 있다)
function workspaceRoomIcon(room){return `<span class="ws-room-ic" data-room="${escape(room)}" aria-hidden="true">${workspaceGlassGlyph('room_'+room)}<i class="ws-room-dot"></i></span>`;}
// 회사 이름 옆 작은 네모(사업 색은 표시에만).
function workspaceCompanyMark(company){return company?`<i class="ws-co" data-co="${escape(company)}" aria-hidden="true"></i>`:'';}

function workspaceHasContextMenu(){if(typeof state==='undefined')return false;const view=workspacePrimaryView();return view==='workroom'||view==='social'&&(typeof waFeature!=='function'||waFeature('social'));}
function workspaceToolsOpen(){return typeof state!=='undefined'&&Boolean(state.workspaceToolsOpen);}
function workspaceBlocksBackground(){return workspaceToolsOpen();}
function workspaceFeltIcon(view){
  const glyph={home:'sun',workroom:'edit',teaching:'book',handbook:'book',tips:'inbox',marketing:'search',messenger:'chat',members:'users',admin:'users',settings:'settings',bell:'bell',user:'user',external:'external',lock:'lock'}[view]||'grid';
  return `<span class="ws-nav-glyph" aria-hidden="true">${icon(glyph)}</span>`;
}
function workspaceInlineSubnav(demoMode=false){
  if(demoMode){
    return `<nav class="ws-subnav" aria-label="데모 현황 보기"><div class="ws-subnav-tabs"><span class="ws-subnav-pill" aria-hidden="true"></span>${[['overview','이번 주 비교'],['history','전체 추이'],['analysis','상세 분석']].map(([id,label])=>{const active=state.tab===id;return `<button type="button" class="ws-subnav-tab ${active?'active':''}" data-action="report-view" data-view="${id}" aria-current="${active?'page':'false'}">${escape(label)}</button>`;}).join('')}</div></nav>`;
  }
  const view=workspacePrimaryView();
  if(view==='workroom'){
    const rows=[['desk','제작 데스크'],['trends','트렌드·레퍼런스'],['tools','제작 도구'],['clients','고객 관리'],['pages','내 관리 페이지']].filter(([id])=>waWorkroomViews().includes(id));
    if(rows.length<=1)return '';
    return `<nav class="ws-subnav" aria-label="작업실 세부 메뉴"><div class="ws-subnav-tabs"><span class="ws-subnav-pill" aria-hidden="true"></span>${rows.map(([id,label])=>{const active=typeof wr!=='undefined'&&wr.view===id;return `<button type="button" class="ws-subnav-tab ${active?'active':''}" data-action="workroom-view" data-tab="${id}" aria-current="${active?'page':'false'}">${escape(label)}</button>`;}).join('')}</div></nav>`;
  }
  if(view==='social'&&(typeof waFeature!=='function'||waFeature('social'))){
    const current=state.tab==='social'&&typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'';
    const turn=typeof snsSimple!=='undefined'&&snsSimple.data&&typeof ssMyTurn==='function'?ssMyTurn(snsSimple.data):0;
    return `<nav class="ws-subnav" aria-label="SNS 세부 메뉴"><div class="ws-subnav-tabs"><span class="ws-subnav-pill" aria-hidden="true"></span>${[['map','나라 지도'],['today','오늘'],['results','성과'],['accounts','계정']].map(([id,label])=>{const active=current===id;return `<button type="button" class="ws-subnav-tab ${active?'active':''}" data-action="social-view" data-view="${id}" aria-current="${active?'page':'false'}"><span>${escape(label)}</span>${id==='today'&&turn?`<b class="nav-count social-turn" aria-label="내 차례 ${turn}">${turn}</b>`:''}</button>`;}).join('')}</div></nav>`;
  }
  return '';
}
// 왼쪽 메뉴(넓은 화면): 위 로고 · 회사 범위(겸임만) · 찾기, 본문 사무실 · 내 차례 · 메신저 · SNS · 만들기 · 사람, 「회사」 묶음, 아래 회사 안내 · 「관리」 묶음 · 계정.
// 보이는 탭 집합은 workspaceAvailableTabs() ∪ workspaceUtilityTabs() 그대로다. 휴대폰에서는 숨고 아래 탭 · 「더보기」 시트가 같은 동작을 맡는다.
function workspaceCrmBadge(){
  const n=typeof crmNavBadgeCount==='function'?crmNavBadgeCount():0;
  return `<b class="ws-turn-count" data-crm-nav-count aria-hidden="true" ${n?'':'hidden'}>${n>99?'99+':n||''}</b><span class="sr-only" data-crm-nav-sr>${n?`, 긴급 ${n}건`:''}</span>`;
}
function workspaceSideNav(demoMode=false){
  const view=workspacePrimaryView(),inbox=view==='home'&&workspaceInbox.open;
  const name=state.user?.name||'',initial=Array.from((name||'나').trim())[0]||'나';
  const access=typeof waAccess==='function'?waAccess():null;
  const membership=!demoMode&&typeof waMembershipText==='function'?waMembershipText(access):'가상 데이터 미리보기';
  // short는 독(넓은 화면의 좁은 유리 막대)에 보이는 짧은 이름이다. 읽기 도구는 늘 긴 이름(ws-side-label)을 읽는다
  const row=(label,glyph,action,attrs,{current=false,href='',extra='',sub='',mark='',short=''}={})=>{const tag=href?'a':'button',open=href?`<a class="ws-side-link" href="${href}"`:'<button type="button" class="ws-side-link"';return `<li>${open} data-action="${action}" ${attrs} ${current?'aria-current="page"':''}><span class="ws-side-ic">${mark||workspaceGlassGlyph(glyph)}</span>${short?`<span class="ws-side-short" aria-hidden="true">${escape(short)}</span>`:''}<span class="ws-side-label">${escape(label)}</span>${extra}</${tag}>${sub}</li>`;};
  const sub=rows=>rows.length?`<ul class="ws-side-sub">${rows.join('')}</ul>`:'';
  const subRow=(label,action,attrs,current,extra='')=>`<li><button type="button" class="ws-side-sublink" data-action="${action}" ${attrs} ${current?'aria-current="page"':''}><span>${escape(label)}</span>${extra}</button></li>`;
  const brand=`<a class="ws-side-brand" href="/?tab=home" data-action="tab" data-tab="home" aria-label="SYNK Workspace 사무실"><img class="brand-logo" src="/brand-logo.svg" alt="" width="88" height="22"><span>Workspace</span></a>`;
  if(demoMode){
    const demoRows=[['overview','이번 주 비교','sns'],['history','전체 추이','file'],['analysis','상세 분석','admin']].map(([id,label,glyph])=>row(label,glyph,'report-view',`data-view="${id}"`,{current:state.tab===id})).join('');
    const exits=[['home','사무실','office'],['messenger','메신저','chat'],['workroom','만들기','make'],['handbook','회사 안내','file']].filter(([id])=>!(typeof waEntryArchived==='function'&&waEntryArchived(id))).map(([id,label,glyph])=>row(label,glyph,'tab',`data-tab="${id}"`)).join('');
    return `<nav class="ws-side" aria-label="데모 메뉴">${brand}<div class="ws-side-scroll"><p class="ws-side-head">데모 현황 보기</p><ul class="ws-side-list">${demoRows}</ul><p class="ws-side-head">실제 공간으로 나가기</p><ul class="ws-side-list">${exits}</ul></div></nav>`;
  }
  // 메뉴 「내 차례」 수는 어느 화면에서나 보인다 — 오래된 자료만 다시 읽는다(60초).
  if(state.user&&typeof workspaceTurnEnsure==='function'&&typeof queueMicrotask==='function')queueMicrotask(()=>workspaceTurnEnsure());
  const tabs=workspaceAvailableTabs().map(([id])=>id),has=id=>tabs.includes(id);
  const companies=typeof waCatalog==='function'&&access?waCatalog().companies.filter(item=>access.companies.includes(item.id)):[];
  const scope=companies.length>1?`<label class="ws-side-scope"><span>보는 회사</span><select data-wa-company aria-label="화면에 표시할 회사 범위"><option value="all">겸임 업무 모두</option>${companies.map(item=>`<option value="${escape(item.id)}" ${wa.company===item.id?'selected':''}>${escape(item.name)}</option>`).join('')}</select></label>`:'';
  const find=`<button type="button" class="ws-side-find" data-action="command" aria-keyshortcuts="Control+K" title="찾기  Ctrl K">${workspaceGlassGlyph('search')}<span>찾기</span><kbd aria-hidden="true">Ctrl K</kbd></button>`;
  const turn=typeof workspaceTurnTotal==='function'?workspaceTurnTotal():0;
  const turnBadge=`<b class="ws-turn-count" data-ws-turn-count aria-hidden="true" ${turn?'':'hidden'}>${turn>99?'99+':turn||''}</b><span class="sr-only" data-ws-turn-sr>${turn?`, ${turn}개`:''}</span>`;
  const socialTurn=typeof snsSimple!=='undefined'&&snsSimple.data&&typeof ssMyTurn==='function'?ssMyTurn(snsSimple.data):0;
  const socialSection=view==='social'&&typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'';
  const socialSub=view==='social'&&typeof waFeature==='function'&&waFeature('social')?sub([['map','나라 지도'],['today','오늘'],['results','성과'],['accounts','계정']].map(([id,label])=>subRow(label,'social-view',`data-view="${id}"`,socialSection===id,id==='today'&&socialTurn?`<b class="nav-count social-turn" aria-hidden="true">${socialTurn}</b><span class="sr-only">, 내 차례 ${socialTurn}개</span>`:''))):'';
  const wrViews=typeof waWorkroomViews==='function'?waWorkroomViews():[];
  const workroomSub=view==='workroom'?sub([['desk','제작 데스크'],['trends','트렌드 · 레퍼런스'],['tools','제작 도구'],['clients','고객 관리'],['pages','내 관리 페이지'],['stories','내 글감']].filter(([id])=>wrViews.includes(id)).map(([id,label])=>subRow(label,'workroom-view',`data-tab="${id}"`,typeof wr!=='undefined'&&wr.view===id))):'';
  const crmBadge=workspaceCrmBadge();
  const main=[
    row('사무실','office','tab','data-tab="home"',{href:'/?tab=home',current:view==='home'&&!inbox}),
    row('내 차례','inbox','ws-inbox','data-room=""',{href:'/?tab=home&section=inbox',current:inbox,extra:turnBadge}),
    has('crm')?row('고객','people','tab','data-tab="crm"',{href:'/?tab=crm',current:view==='crm',extra:crmBadge}):'',
    has('messenger')?row('메신저','chat','tab','data-tab="messenger"',{href:'/?tab=messenger',current:view==='messenger',extra:'<b class="messenger-unread" hidden></b>'}):'',
    has('social')?row('SNS','sns','tab','data-tab="social"',{href:'/?tab=social',current:view==='social',sub:socialSub}):'',
    has('workroom')?row('만들기','make','tab','data-tab="workroom"',{href:'/?tab=workroom',current:view==='workroom',sub:workroomSub}):'',
    has('members')?row('사람','people','tab','data-tab="members"',{href:'/?tab=members',current:view==='members'}):'',
    has('research')?row('수집함','collect','tab','data-tab="research"',{href:'/?tab=research',current:view==='research'}):'',
  ].join('');
  const companyRows=[
    has('teaching')?row('아카데미 한국어 수업','','tab','data-tab="teaching"',{href:'/?tab=teaching',current:view==='teaching',mark:workspaceRoomIcon('lab'),short:'아카데미'}):'',
    has('students')?row('학생 관리','people','tab','data-tab="students"',{href:'/?tab=students',current:view==='students',short:'학생'}):'',
    has('path')?row('라이프 유학 정착 상담','','tab','data-tab="path"',{href:'/?tab=path',current:view==='path',mark:workspaceRoomIcon('path'),short:'라이프'}):'',
    has('lectures')?row('SHIFT AI 강의','','tab','data-tab="lectures"',{href:'/?tab=lectures',current:view==='lectures',mark:workspaceRoomIcon('shift'),short:'SHIFT'}):'',
  ].join('');
  const feedback=typeof waFeature==='function'&&waFeature('feedback')?`<li><a class="ws-side-link" href="/trial-feedback/"><span class="ws-side-ic">${workspaceGlassGlyph('external')}</span><span class="ws-side-short" aria-hidden="true">의견</span><span class="ws-side-label">체험 의견</span></a></li>`:'';
  const utility=workspaceUtilityTabs().map(([id])=>id);
  const adminRows=[
    utility.includes('admin')?row('관리자','admin','tab','data-tab="admin"',{href:'/?tab=admin',current:view==='admin'}):'',
    utility.includes('ops-approvals')?row('운영 승인함','approvals','tab','data-tab="ops-approvals"',{href:'/?tab=ops-approvals',current:view==='ops-approvals',extra:typeof opsApprovalsBadge==='function'?opsApprovalsBadge():''}):'',
    utility.includes('origin-board')?row('오리진 지시','chat','origin-directive','aria-haspopup="dialog"'):'',
    utility.includes('origin-board')?row('오리진 현황판','board','tab','data-tab="origin-board"',{href:'/?tab=origin-board',current:view==='origin-board',extra:typeof originBoardBadge==='function'?originBoardBadge():''}):'',
    utility.includes('ops-health')?row('운영 현황','health','tab','data-tab="ops-health"',{href:'/?tab=ops-health',current:view==='ops-health',extra:typeof opsrBadgeSummary==='function'?opsrBadgeSummary():''}):'',
    utility.includes('settings')?row('설정','settings','tab','data-tab="settings"',{href:'/?tab=settings',current:view==='settings'}):'',
  ].join('');
  const handbook=utility.includes('handbook')?row('회사 안내','file','tab','data-tab="handbook"',{href:'/?tab=handbook',current:view==='handbook'}):'';
  const me=`<button type="button" class="ws-side-me" data-action="marin-account" aria-haspopup="dialog" aria-label="${escape(name||'내')} 계정 메뉴"><span class="ws-side-clip" aria-hidden="true"></span><span class="owner-avatar" aria-hidden="true">${escape(initial)}</span><span class="ws-side-me-copy"><b>${escape(name||'내 계정')}</b><small>${escape(membership)}</small></span></button>`;
  // 넓은 화면의 독: 사원증 · 찾기 · 메뉴 · 회사 줄, 맨 아래 「관리」(관리자가 아니면 「더보기」) 단추가 회사 안내 · 관리 묶음 · 회사 범위 · 바탕 고르기를 떠오르는 창으로 연다(workspace-jelly.js).
  // 고른 줄 밑에는 젤리 알약(ws-side-pill)이 깔리고, 화면을 옮기면 앞쪽 끝이 먼저 닿는다.
  const more=`<button type="button" class="ws-side-more" data-wj="foot" aria-expanded="false" aria-controls="ws-side-foot">${workspaceGlassGlyph('more')}<span>${adminRows?'관리':'더보기'}</span>${adminRows?workspaceAdminBadgeMarkup():''}</button>`;
  return `<nav class="ws-side" aria-label="워크스페이스 메뉴">${brand}${me}${find}<div class="ws-side-scroll" id="ws-side-scroll"><span class="ws-side-pill" aria-hidden="true"></span><ul class="ws-side-list">${main}</ul>${companyRows||feedback?`<p class="ws-side-head">회사</p><ul class="ws-side-list">${companyRows}${feedback}</ul>`:''}</div><div class="ws-side-down" aria-hidden="true"><span data-wj="dock-down"><svg viewBox="0 0 24 24" focusable="false"><path d="m6 9.5 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>${more}<div class="ws-side-foot" id="ws-side-foot"><ul class="ws-side-list">${handbook}</ul>${adminRows?`<p class="ws-side-head">관리</p><ul class="ws-side-list">${adminRows}</ul>`:''}${scope}${workspaceThemePick('side')}</div></nav>`;
}
// 휴대폰 아래 탭 다섯: 사무실 · 내 차례 · 메신저 · SNS(볼 수 있을 때만) · 더보기. 「더보기」는 지금 도구 서랍(#ws-tools-drawer)을 아래 시트로 연다.
function workspaceTabBar(demoMode=false){
  const view=workspacePrimaryView(),inbox=view==='home'&&workspaceInbox.open,open=workspaceToolsOpen();
  const tabs=demoMode?[]:workspaceAvailableTabs().map(([id])=>id);
  const tab=(label,glyph,action,attrs,href,current,badge='')=>`<a class="ws-tab" href="${href}" data-action="${action}" ${attrs} ${current?'aria-current="page"':''}>${workspaceGlassGlyph(glyph)}<span>${escape(label)}</span>${badge}</a>`;
  const turn=typeof workspaceTurnTotal==='function'?workspaceTurnTotal():0;
  const turnBadge=`<b class="ws-turn-count" data-ws-turn-count aria-hidden="true" ${turn?'':'hidden'}>${turn>99?'99+':turn||''}</b><span class="sr-only" data-ws-turn-sr>${turn?`, ${turn}개`:''}</span>`;
  const crmBadge=workspaceCrmBadge();
  const items=demoMode?'':[
    tab('사무실','office','tab','data-tab="home"','/?tab=home',view==='home'&&!inbox),
    tab('내 차례','inbox','ws-inbox','data-room=""','/?tab=home&section=inbox',inbox,turnBadge),
    tabs.includes('crm')?tab('고객','people','tab','data-tab="crm"','/?tab=crm',view==='crm',crmBadge):'',
    tabs.includes('messenger')?tab('메신저','chat','tab','data-tab="messenger"','/?tab=messenger',view==='messenger','<b class="messenger-unread" hidden></b>'):'',
  ].join('');
  const elsewhere=!demoMode&&!['home','crm','messenger'].includes(view);
  const adminBadge=!demoMode&&typeof isAdmin==='function'&&isAdmin()?workspaceAdminBadgeMarkup():'';
  return `<nav class="ws-tabbar" aria-label="아래 메뉴"><span class="ws-tab-pill" aria-hidden="true"></span>${items}<button type="button" class="ws-tab" id="ws-tools-toggle" data-action="workspace-tools-toggle" aria-haspopup="dialog" aria-controls="ws-tools-drawer" aria-expanded="${open}" ${elsewhere?'aria-current="page"':''}>${workspaceGlassGlyph('more')}<span>더보기</span>${adminBadge}</button></nav>`;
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
    ?`<section class="ws-tools-group" data-tools-group="demo" aria-label="데모 보기"><div class="ws-tools-group-title">데모 현황 보기</div>${[['overview','이번 주 비교','chart'],['history','전체 추이','clock'],['analysis','상세 분석','grid']].map(([id,label,glyph])=>drawerButton(label,glyph,'report-view',`data-view="${id}"`,state.tab===id)).join('')}</section><section class="ws-tools-group" data-tools-group="primary" aria-label="실제 공간으로 이동"><div class="ws-tools-group-title">실제 공간으로 나가기</div>${[['home','내 업무','sun'],['messenger','메신저','chat'],['workroom','작업실','edit'],['handbook','회사 안내','book']].filter(([id])=>!(typeof waEntryArchived==='function'&&waEntryArchived(id))).map(([id,label,glyph])=>drawerButton(label,glyph,'tab',`data-tab="${id}"`,false)).join('')}</section>`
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
  return `<button type="button" class="ws-tools-scrim" id="ws-tools-scrim" data-action="workspace-tools-close" aria-label="더보기 닫기" ${open?'':'hidden inert aria-hidden="true"'}></button><aside class="ws-tools-drawer" id="ws-tools-drawer" role="dialog" aria-modal="true" aria-label="더보기" ${open?'':'hidden inert aria-hidden="true"'}><header class="ws-tools-head"><div class="ws-tools-user"><span class="owner-avatar" aria-hidden="true">${escape(initial)}</span><div><strong>${escape(name||'내 계정')}</strong><small>${escape(membership)}</small></div></div><button type="button" class="icon-button" data-action="workspace-tools-close" aria-label="더보기 닫기">${icon('close')}</button></header><div class="ws-tools-body">${adminGroup}${scopeBox}${primaryGroup}${growthGroup}${personalGroup}${utilityGroup}${accountGroup}</div></aside>`;
}
function workspaceAppShell(content,{entering=false}={}){
  const share=isMarketingWorkspace()&&typeof isDemoMode==='function'&&!isDemoMode()&&typeof workspaceShareButton==='function'?workspaceShareButton():'';
  const demo=isMarketingWorkspace()&&typeof demoBanner==='function'?demoBanner():'',demoMode=typeof isDemoMode==='function'&&isDemoMode();
  const tools=demoMode?demo:(demo||share?`<div class="workspace-page-tools">${demo}${share}</div>`:'');
  const open=workspaceToolsOpen();
  return `<div class="app-shell synk-workspace" data-tools-open="${open}" data-view="${state.tab}" data-home-section="${state.tab==='home'&&typeof workspaceInbox!=='undefined'&&workspaceInbox.open?'inbox':'office'}" data-messenger-view="${workspaceModule.messengerView==='room'?'room':'list'}" data-demo="${demoMode}" data-growth-home="${state.tab==='overview'&&state.marketingView!=='channels'}">${workspaceSideNav(demoMode)}<div class="workspace-body">${workspaceInlineSubnav(demoMode)}<main class="workspace-main main" id="main" tabindex="-1" aria-busy="${Boolean(state.loading)}">${state.error?`<div class="page-error" role="alert">${escape(state.error)}</div>`:''}<div class="page-body ${entering?'is-entering':''}">${tools}${content}</div></main></div>${workspaceTabBar(demoMode)}${workspaceToolsDrawer(demoMode)}</div>`;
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
const workspaceMarketingTabs=[['mine','내 현황','grid'],['team','팀 현황','users'],['all','전체 현황','grid'],['content','콘텐츠 기획','bookmark'],['channels','채널·수집','link']];
function isMarketingWorkspace(){return ['overview','analysis','history','content'].includes(state.tab);}
function workspacePrimaryView(){return isMarketingWorkspace()?'social':state.tab;}
// 보관한 탭(workspace-access.js의 WA_ARCHIVED_ENTRIES)은 메뉴에서만 뺀다. 이동 허용과 제목 찾기는 workspaceUtilityTabsAll()을 쓴다.
function workspaceUtilityTabs(){return workspaceUtilityTabsAll().filter(([id])=>!(typeof waEntryArchived==='function'&&waEntryArchived(id)));}
function workspaceUtilityTabsAll(){return [['handbook','회사 안내','book'],...(isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode())?[['admin','관리자','users'],...(typeof opsApprovalsPage==='function'?[['ops-approvals','운영 승인함','check']]:[]),...(typeof originBoardPage==='function'?[['origin-board','오리진 현황판','grid']]:[]),['ops-health','운영 현황','chart']]:[]),...(isAdmin()?[['settings','설정','settings']]:[])];}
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
  state.workspaceToolsOpen=false;state.workspaceMobileMenuOpen=false;state.workspaceSidebarOpen=false;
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
  if(view==='home'){state.tab='home';if(typeof workspaceInbox!=='undefined'){workspaceInbox.open=section==='inbox';if(!workspaceInbox.open){workspaceInbox.room='';workspaceInbox.detail=false;workspaceInbox.noteFor='';}}state.reportRequest=(Number(state.reportRequest)||0)+1;state.loading=false;return;}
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
// 받은편지함에 들어갈 때만 주소를 새로 쌓는다(pushState) — 뒤로 가기가 사무실로 돌아간다. 방은 허용 목록만 받는다.
function openWorkspaceInbox(room='',{start=false,sel=''}={}){
  if(!state.user)return false;
  const target=WORKSPACE_ROOM_IDS.includes(room)?room:'',fromOffice=state.tab==='home'&&!workspaceInbox.open;
  const entering=!(state.tab==='home'&&workspaceInbox.open);
  if(typeof waClearWorkTarget==='function')waClearWorkTarget();
  selectWorkspaceView('home','inbox');
  if(entering)workspaceInbox.fromOffice=fromOffice;
  workspaceInbox.room=target;workspaceInbox.sel=typeof sel==='string'?sel:'';workspaceInbox.detail=Boolean(start);workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';
  const href=`/?tab=home&section=inbox${target?`&room=${target}`:''}`;
  if(entering&&typeof history!=='undefined'&&typeof history.pushState==='function'&&typeof location!=='undefined'&&location.pathname+location.search!==href)history.pushState(null,'',href);
  state.error='';render();if(typeof window!=='undefined')window.scrollTo?.(0,0);
  return true;
}
function closeWorkspaceInbox(){
  if(!state.user)return;
  // 사무실에서 들어왔으면 뒤로 가기와 같게(주소 기록이 한 칸 줄어든다), 아니면 사무실을 연다.
  if(workspaceInbox.fromOffice&&typeof history!=='undefined'&&typeof history.back==='function'){workspaceInbox.fromOffice=false;history.back();return;}
  selectWorkspaceView('home');state.error='';render();if(typeof window!=='undefined')window.scrollTo?.(0,0);
}
// 주소 → 받은편지함 상태(첫 진입 · 뒤로 가기). section=inbox일 때만 room을 읽는다.
function workspaceInboxFromLocation(){
  if(typeof state==='undefined'||state.tab!=='home'||typeof location==='undefined'||!location)return;
  let q;try{q=new URLSearchParams(location.search||'');}catch{return;}
  const open=q.get('section')==='inbox',room=q.get('room')||'';
  workspaceInbox.open=open;workspaceInbox.room=open&&WORKSPACE_ROOM_IDS.includes(room)?room:'';
  if(!open){workspaceInbox.detail=false;workspaceInbox.fromOffice=false;workspaceInbox.noteFor='';}
}
function workspaceSection(){if(state.tab==='home')return typeof workspaceInbox!=='undefined'&&workspaceInbox.open?'inbox':'';if(state.tab==='crm'&&typeof crmHubState!=='undefined')return crmHubState.section||'customers';if(state.tab==='research'&&typeof opsResearchState!=='undefined')return opsResearchState.researchSection||(typeof opsrDefaultResearchSection==='function'?opsrDefaultResearchSection():(typeof isAdmin==='function'&&isAdmin()?'tips':'trends'));if(state.tab==='ops-health'&&typeof opsResearchState!=='undefined')return opsResearchState.opsSection||'overview';if(state.tab==='social')return typeof socialWorkspaceSection==='function'?socialWorkspaceSection():'overview';return state.tab==='overview'&&state.marketingView==='channels'?'channels':['overview','analysis','history'].includes(state.tab)?marketingScope():state.tab==='content'?cp.view:state.tab==='workroom'&&typeof wr!=='undefined'?wr.view:'';}
function syncWorkspaceLocation(){
  if(!state.user)return;
  const url=new URL(location.href),hash=new URLSearchParams(url.hash.slice(1));
  if(['launch','invite','setup'].some(key=>hash.has(key)))return;
  url.searchParams.set('tab',state.tab);
  const section=workspaceSection();if(section)url.searchParams.set('section',section);else url.searchParams.delete('section');
  if(state.tab==='home'&&typeof workspaceInbox!=='undefined'&&workspaceInbox.open&&WORKSPACE_ROOM_IDS.includes(workspaceInbox.room))url.searchParams.set('room',workspaceInbox.room);else url.searchParams.delete('room');
  if(state.tab==='workroom'&&section==='tools'&&typeof makerTools!=='undefined')url.searchParams.set('tool',makerTools.view);else url.searchParams.delete('tool');
  if(url.searchParams.has('publicationAction')&&!(state.tab==='workroom'&&section==='tools'&&typeof makerTools!=='undefined'&&makerTools.view==='publication'))for(const key of ['publicationAction','inboxId','productionId','versionId','packageId','publicationFormat','entryId','checkpoint'])url.searchParams.delete(key);
  if(['overview','analysis','history'].includes(state.tab)&&section==='team'&&state.teamId)url.searchParams.set('teamId',state.teamId);else url.searchParams.delete('teamId');
  if(state.tab==='content'&&section==='plan'&&cp.draftId)url.searchParams.set('draftId',cp.draftId);else url.searchParams.delete('draftId');
  const activeWorkId=typeof wa!=='undefined'&&['lectures','path'].includes(state.tab)&&wa.workTarget&&!wa.workTarget.invalid&&wa.workTarget.userId===state.user.id&&wa.workTarget.tab===state.tab?wa.workTarget.workId:'';
  if(activeWorkId)url.searchParams.set('workId',activeWorkId);else url.searchParams.delete('workId');
  if(hash.has('view'))url.hash='';
  if(url.href!==location.href)history.replaceState(null,'',url.pathname+url.search+url.hash);
}
// Background repaints (collection polling, late data) keep the reader's place; clicks and navigation still start at the top.
// They wait while the reader is mid-action — composing Korean text, holding a pointer down, or with typed-in input the screen has not
// taken back yet — because swapping the DOM then drops the text, commits it with a change event or swallows the click.
const workspaceRepaint={background:false,key:'',composing:null,pressed:false,retry:null,root:null,edited:new WeakSet()};
function workspaceViewKey(){const section=workspaceSection(),tools=state.tab==='workroom'&&section==='tools'&&typeof makerTools!=='undefined';return JSON.stringify([state.tab,section,tools?makerTools.view:'',['overview','analysis','history'].includes(state.tab)&&section==='team'?state.teamId||'':'',state.tab==='content'&&section==='plan'&&typeof cp!=='undefined'?cp.draftId||'':'',tools&&makerTools.view==='publication'&&typeof pf!=='undefined'?pf.view:'',state.tab==='workroom'&&section==='clients'&&typeof clientDesk!=='undefined'?clientDesk.id||'':'',state.tab==='social'&&typeof socialWorkspaceState!=='undefined'?socialWorkspaceState.editId||'':'',state.tab==='home'&&typeof workspaceInbox!=='undefined'?workspaceInbox.room:'']);}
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
function workspaceRepaintDone(){workspaceRepaint.key=workspaceViewKey();if(workspaceRepaint.retry){clearTimeout(workspaceRepaint.retry);workspaceRepaint.retry=null;}}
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
  selectWorkspaceView('messenger');state.error='';render();window.scrollTo(0,0);if(workspaceModule.ready)sendWorkspaceMessage(workspaceModule.open);return true;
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
  state.reportRequest=(Number(state.reportRequest)||0)+1;state.report=null;state.error='';render();window.scrollTo(0,0);
  if(state.tab==='content')await loadContentWorkspace();else if(['overview','analysis','history'].includes(state.tab)&&state.marketingView!=='channels')await loadReport();
  return true;
}
function prepareWorkspaceShare(workspaceLink,target={}){
  if(isViewer()||!workspaceLinkDestination(workspaceLink?.url))return false;
  workspaceModule.share={type:'workspace:share',title:workspaceLink.title,url:new URL(workspaceLink.url,location.origin).href,workspaceLink,requestId:crypto.randomUUID(),...(target.channelId?{channelId:target.channelId}:{}),...(target.userId?{userId:target.userId}:{})};
  selectWorkspaceView('messenger');state.error='';render();window.scrollTo(0,0);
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
  if(type==='messenger:device-notifications'){if(state.user)void window.SynkDeviceNotifications?.open();return;}
  if(type==='messenger:admin-open'){if(state.user&&isAdmin()){selectWorkspaceView('admin');render();window.scrollTo(0,0);}return;}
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
window.addEventListener('scroll',syncWorkspaceModuleGeometry,{passive:true});
document.addEventListener('visibilitychange',()=>{if(typeof state==='undefined')return;if(document.hidden)stopWorkspaceModuleLoading();else{resumeWorkspaceModuleLoading();if(state.user)void refreshWorkspaceSummary();}});
window.addEventListener('online',resumeWorkspaceModuleLoading);
window.addEventListener('offline',stopWorkspaceModuleLoading);
window.addEventListener('pagehide',stopWorkspaceModuleLoading);
window.addEventListener('pageshow',event=>{if(event.persisted)resumeWorkspaceModuleLoading();});

const workspaceOverlayObserver=typeof MutationObserver==='function'?new MutationObserver(()=>{syncWorkspaceBackgroundInert();}):null;
if(workspaceOverlayObserver&&document.getElementById('overlay'))workspaceOverlayObserver.observe(document.getElementById('overlay'),{childList:true});
