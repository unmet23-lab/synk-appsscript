// 워크스페이스 바탕 색 고르기(2026-11-27 유호님 「색깔 변경기능도 넣어줄수있어? 계속 노란색을 보고있으면 눈이 아프니까」).
// 12-06 유호님 확정: 노랑은 입구(로그인 · 부트)에만 남고, 워크스페이스 안은 두 판이다. 12-13 「응, 옮겨 지어」로 클라이언트 시안의 기본인 검정이 기본 판이 되고
// 밝은 판은 순백이다(저장 값 이름 paper는 그대로). 예전 기기의 'yellow'는 그 사람이 고른 밝은 쪽을 지켜 흰 판으로, 값이 없거나 모르는 값이거나 읽기가 실패하면 검정이다.
// 메신저 틀(tools/company-messenger/public/messenger-shell.js)의 pickTheme이 같은 규칙을 쓴다.
// 고른 값은 이 기기의 브라우저에만 남는다(localStorage, 읽고 쓰기 실패는 조용히 기본으로).
// <head>에서 먼저 읽혀 첫 화면이 그려지기 전에 <html data-lobby-theme>를 붙인다. 고르는 단추는 workspace.js가 SynkLobbyTheme.html()로 그린다.
(function(){
  'use strict';
  var KEY='synk.workspace.lobby-theme';
  var THEMES=[['night','검정'],['paper','흰색']];
  var known=function(v){for(var i=0;i<THEMES.length;i++)if(THEMES[i][0]===v)return true;return false;};
  function pick(v){return v==='paper'||v==='yellow'?'paper':'night';}
  function read(){try{return pick(window.localStorage.getItem(KEY));}catch(e){return 'night';}}
  // 바뀐 테마는 같은 창의 다른 부품(메신저 틀 등)에도 알린다. 시험 환경처럼 이벤트가 없으면 조용히 넘어간다
  function announce(picked){
    if(typeof window==='undefined'||typeof window.dispatchEvent!=='function'||typeof CustomEvent!=='function')return;
    try{window.dispatchEvent(new CustomEvent('synk:lobby-theme',{detail:{theme:picked}}));}catch(e){}
  }
  // 주소창 · 상태 표시줄 색(theme-color)과 기본 바탕(color-scheme)을 지금 보이는 바탕에 맞춘다.
  // 입구(부트 · 로그인)는 노랑, 워크스페이스 안은 검정(#0a0a0a) · 흰색(#fff)이다. querySelector가 없는 최소 환경에서는 조용히 넘어간다
  var current='night';
  function syncMeta(){
    if(typeof document==='undefined'||!document||typeof document.querySelector!=='function')return;
    var inside=Boolean(document.querySelector('.synk-workspace'));
    var color='#FED027',scheme='light';
    if(inside){if(current==='night'){color='#0a0a0a';scheme='dark';}else{color='#ffffff';scheme='light';}}
    var theme=document.querySelector('meta[name="theme-color"]');
    if(theme&&theme.getAttribute('content')!==color)theme.setAttribute('content',color);
    var cs=document.querySelector('meta[name="color-scheme"]');
    if(cs&&cs.getAttribute('content')!==scheme)cs.setAttribute('content',scheme);
    var style=document.documentElement&&document.documentElement.style;
    if(style&&style.colorScheme!==scheme)style.colorScheme=scheme;
  }
  function apply(v){var root=document.documentElement,picked=pick(v);if(root.getAttribute('data-lobby-theme')!==picked)root.setAttribute('data-lobby-theme',picked);announce(picked);syncMeta();}
  current=read();apply(current);
  if(typeof document.addEventListener==='function')document.addEventListener('DOMContentLoaded',function(){syncMeta();});
  function toggleLabel(){return current==='night'?'밝게 보기':'어둡게 보기';}
  // 상태줄 단추의 해와 달(workspace.js 선 그림과 같은 24칸 1.5px 각진 획). 이 파일은 <head>에서 먼저 읽혀 workspace.js의 그림 표를 쓸 수 없어 두 개만 따로 둔다
  var GLYPH={sun:'<path d="M12 15.8a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6z"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M6 18l1.4-1.4M16.6 7.4L18 6"/>',moon:'<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/>'};
  function toggleBody(){var night=current==='night';return '<svg class="ws-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+GLYPH[night?'sun':'moon']+'</svg><span>'+(night?'밝게':'어둡게')+'</span>';}
  function sync(){
    var toggles=document.querySelectorAll('[data-lobby-theme-toggle]');
    for(var t=0;t<toggles.length;t++){toggles[t].innerHTML=toggleBody();toggles[t].setAttribute('aria-label',toggleLabel());}
    var picks=document.querySelectorAll('[data-lobby-theme-pick]');
    for(var i=0;i<picks.length;i++){var on=picks[i].getAttribute('data-lobby-theme-pick')===current;picks[i].setAttribute('aria-checked',on?'true':'false');picks[i].tabIndex=on?0:-1;}
  }
  function set(v,focus){
    if(!known(v))return;current=v;apply(v);
    try{window.localStorage.setItem(KEY,v);}catch(e){}
    sync();
    if(focus){var el=focus.closest&&focus.closest('[role="radiogroup"]');var next=el&&el.querySelector('[data-lobby-theme-pick="'+v+'"]');if(next)next.focus();}
  }
  // 고르는 자리 하나: 라디오 단추 둘(동그란 색 견본). 이름은 낭독기와 툴팁으로 읽힌다
  function html(where){
    var items='';
    for(var i=0;i<THEMES.length;i++){var id=THEMES[i][0],label=THEMES[i][1],on=id===current;
      items+='<button type="button" class="ws-theme-pick" role="radio" data-lobby-theme-pick="'+id+'" aria-checked="'+(on?'true':'false')+'" tabindex="'+(on?'0':'-1')+'" aria-label="'+label+'" title="'+label+'"><i aria-hidden="true"></i></button>';}
    // 상태줄(넓은 화면)은 단추 하나로 다른 판으로 바꾼다. 글은 지금 판이 아니라 누르면 될 쪽이다(시안의 「밝게」 · 「어둡게」)
    if(where==='status')return '<button type="button" class="ws-st-btn ws-theme-toggle" data-lobby-theme-toggle aria-label="'+toggleLabel()+'">'+toggleBody()+'</button>';
    var at=where==='drawer'?'drawer':'side';
    return '<div class="ws-theme" data-theme-where="'+at+'"><span class="ws-theme-k" id="ws-theme-k-'+at+'">'+(at==='drawer'?'바탕 색':'바탕')+'</span><div class="ws-theme-picks" role="radiogroup" aria-labelledby="ws-theme-k-'+at+'">'+items+'</div></div>';
  }
  document.addEventListener('click',function(event){var b=event.target&&event.target.closest?event.target.closest('[data-lobby-theme-pick]'):null;if(b)set(b.getAttribute('data-lobby-theme-pick'));var t=event.target&&event.target.closest?event.target.closest('[data-lobby-theme-toggle]'):null;if(t)set(current==='night'?'paper':'night');});
  // 라디오 묶음 안에서는 화살표로 옮기며 바로 고른다
  document.addEventListener('keydown',function(event){
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return; // 뒤로 · 앞으로 가기 같은 브라우저 단축키는 그대로 둔다(카본 A3)
    var b=event.target&&event.target.closest?event.target.closest('[data-lobby-theme-pick]'):null;if(!b)return;
    var dir=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;if(!dir)return;
    event.preventDefault();
    var at=0;for(var i=0;i<THEMES.length;i++)if(THEMES[i][0]===b.getAttribute('data-lobby-theme-pick'))at=i;
    set(THEMES[(at+dir+THEMES.length)%THEMES.length][0],b);
  });
  // 다른 탭에서 바꾸거나 지우면(새 값 null, 저장소 전체 비움은 key도 null) 이 탭도 같은 규칙으로 따라간다
  window.addEventListener('storage',function(event){if(event.key===KEY||event.key===null){current=read();apply(current);sync();}});
  window.SynkLobbyTheme={get:function(){return current;},set:set,html:html,sync:sync,syncMeta:syncMeta,pick:pick,themes:THEMES.map(function(t){return t[0];})};
})();
