// 12-13 「응, 옮겨 지어」: 워크스페이스를 창 하나짜리 업무 클라이언트로 옮긴 1단계의 고정 규칙(설계 워크스페이스_클라이언트_설계_20261213.md 6절).
// 사무실 세 칸의 누르는 동작(처음 고름, J와 K, 오른쪽 클릭, 되돌리기, 글 지키기, 휴대폰 기록)은 실제 브라우저 확인 qa/verify-workspace-office-browser.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {pickTheme as messengerPick,readStoredTheme as messengerRead,installThemeSync} from '../../../../../tools/company-messenger/public/messenger-shell.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
const themeSource=read('./public/workspace-theme.js'),workspaceSource=read('./public/workspace.js'),homeSource=read('./public/marin-home.js'),appSource=read('./public/app.js');
const clientCss=read('./public/workspace-client.css').replace(/\/\*[\s\S]*?\*\//g,'');
const slice=(source,start,end)=>{const a=source.indexOf(start);assert.ok(a>=0,'start: '+start);const b=source.indexOf(end,a);assert.ok(b>a,'end: '+end);return source.slice(a,b+end.length);};

// ── 판: 워크스페이스(workspace-theme.js)와 메신저 틀(messenger-shell.js)이 같은 규칙을 쓴다(설계 4절) ──
function workspaceTheme(stored,{throws=false}={}){
  const attrs={},windowListeners={},storage={getItem(key){if(throws)throw new Error('blocked');return key==='synk.workspace.lobby-theme'?stored:null;},setItem(key,value){if(key==='synk.workspace.lobby-theme')stored=value;}};
  const document={documentElement:{getAttribute:name=>attrs[name]??null,setAttribute:(name,value)=>{attrs[name]=String(value);},style:{}},querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}};
  const window={localStorage:storage,addEventListener:(type,fn)=>{windowListeners[type]=fn;},dispatchEvent(){}};
  vm.runInContext(themeSource,vm.createContext({window,document}));
  return {theme:()=>attrs['data-lobby-theme'],api:window.SynkLobbyTheme,storage,windowListeners,setStored:value=>{stored=value;}};
}

test('the workspace and the messenger pick the same theme: night by default, paper for paper and an old yellow', () => {
  const cases=[[null,'night'],['','night'],['night','night'],['paper','paper'],['yellow','paper'],['sepia','night'],['<script>','night']];
  for(const [stored,expected] of cases){
    const ws=workspaceTheme(stored);
    assert.equal(ws.theme(),expected,'workspace '+String(stored));
    assert.equal(messengerRead({getItem:()=>stored}),expected,'messenger '+String(stored));
    assert.equal(messengerPick(stored),ws.api.pick(stored),'one rule for '+String(stored));
  }
  assert.equal(workspaceTheme('paper',{throws:true}).theme(),'night','a blocked storage opens on night in the workspace');
  assert.equal(messengerRead({getItem(){throw new Error('blocked');}}),'night','and in the messenger');
  assert.deepEqual([...workspaceTheme(null).api.themes],['night','paper'],'night is listed first');
});

test('clearing the key in another tab brings both the workspace and the messenger back to night', () => {
  const ws=workspaceTheme('paper');assert.equal(ws.theme(),'paper');
  ws.setStored(null);ws.windowListeners.storage({key:null});
  assert.equal(ws.theme(),'night','storage.clear() in another tab');
  const listeners={},dataset={};
  installThemeSync({location:{origin:'https://synk.test'},document:{documentElement:{dataset}},localStorage:{getItem:()=> 'paper'},addEventListener:(type,fn)=>{listeners[type]=fn;}});
  assert.equal(dataset.lobbyTheme,'paper');
  listeners.storage({key:'synk.workspace.lobby-theme',newValue:null});
  assert.equal(dataset.lobbyTheme,'night');
  listeners.message({origin:'https://synk.test',data:{type:'workspace:theme',theme:'yellow'}});
  assert.equal(dataset.lobbyTheme,'paper','a theme message uses the same rule');
});

// ── 층: 숨겨 둔 서랍은 열린 층이 아니다(12-13 확인에서 숨긴 「더보기」 서랍의 aria-modal 때문에 J, K, H, 오른쪽 클릭이 모두 막혔다) ──
test('the layer rule skips hidden and inert dialogs, so a closed tools drawer never blocks the office keys', () => {
  const fn=slice(workspaceSource,'function wsLayerOpen(){','\n}');
  assert.ok(fn.includes(`:is([role="dialog"],[role="alertdialog"],[aria-modal="true"]):not([hidden],[inert])`),'every dialog kind is checked for hidden and inert');
  assert.doesNotMatch(fn,/,\[aria-modal="true"\]['"]/,'no bare aria-modal that also matches the hidden drawer');
  for(const source of [homeSource,workspaceSource])assert.doesNotMatch(source,/querySelector\('[^']*\[aria-modal="true"\]'\)/,'no other bare aria-modal layer check');
});

// ── 연결 상태: 젤리 안내에서 workspace.js로 옮겼다. 넓은 화면은 상태줄 칸, 휴대폰은 아래 탭 위 띠 ──
function netFixture({tab='home',signedIn=true}={}){
  const windowListeners={},docListeners={},timers=[],calls=[],notes=[],body={children:[],append(node){node.isConnected=true;this.children.push(node);}};
  const cell={dataset:{wsNet:'online'},html:'',set outerHTML(html){this.html=html;this.dataset.wsNet=/data-ws-net="(\w+)"/.exec(html)[1];}};
  const navigator={onLine:true},state={user:signedIn?{id:'u1'}:null,tab};
  const document={body,activeElement:null,shell:{},
    querySelector(selector){if(selector==='.ws-statusbar .ws-st-net')return cell;if(selector==='.app-shell.synk-workspace')return this.shell;if(selector==='[data-ws-net="offline"]')return cell.dataset.wsNet==='offline'?cell:null;return null;},
    getElementById:id=>body.children.find(node=>node.id===id&&node.isConnected)||null,
    createElement:()=>({attrs:{},innerHTML:'',isConnected:false,setAttribute(name,value){this.attrs[name]=String(value);},remove(){this.isConnected=false;body.children.splice(body.children.indexOf(this),1);}}),
    addEventListener:(type,fn)=>{(docListeners[type]||=[]).push(fn);},removeEventListener:(type,fn)=>{docListeners[type]=(docListeners[type]||[]).filter(row=>row!==fn);}};
  const context=vm.createContext({document,navigator,state,Promise,queueMicrotask,
    window:{addEventListener:(type,fn)=>{windowListeners[type]=fn;}},
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},
    notify:text=>notes.push(text),loadState:opts=>{calls.push(['loadState',opts.quiet]);},workspaceTurnEnsure:opts=>{calls.push(['turn',opts.force]);},opsApprovalsLoad:opts=>{calls.push(['ops',opts.quiet]);}});
  vm.runInContext(slice(workspaceSource,'const wsNet=',"window.addEventListener('offline',()=>wsNetSync('offline'));}"),context);
  return {context,document,navigator,cell,body,timers,calls,notes,windowListeners,docListeners,band:()=>document.getElementById('ws-net-band'),run:code=>vm.runInContext(code,context)};
}

test('going offline shows the status cell and the phone band, and coming back reloads quietly and says so for 2.4 seconds', () => {
  const f=netFixture({tab:'ops-approvals'});
  f.navigator.onLine=false;f.windowListeners.offline();const seen=[f.cell.html];
  assert.equal(f.cell.dataset.wsNet,'offline');
  assert.match(f.cell.html,/^<button type="button" class="ws-st-net" data-ws-net="offline" data-action="ws-net-retry"/);
  assert.match(f.cell.html,/<span>연결 끊김<\/span><span class="ws-keyh">다시 확인<\/span>/);
  const band=f.band();assert.ok(band,'the phone band is on the page');
  assert.equal(band.attrs.role,'status');
  assert.match(band.innerHTML,/^<span>인터넷 연결이 끊겼습니다\. 연결이 돌아오면 화면을 새로 고칩니다\.<\/span><button type="button" data-action="ws-net-retry">다시 확인<\/button>$/);
  assert.equal(f.run("wsNetSync('check')"),'offline','still offline after a manual check');
  assert.deepEqual(f.notes,['아직 인터넷에 연결되지 않았습니다.']);
  assert.equal(f.calls.length,0,'nothing reloads while offline');
  f.navigator.onLine=true;f.windowListeners.online();
  assert.equal(f.cell.dataset.wsNet,'back');assert.match(f.cell.html,/<span>다시 연결됨<\/span>/);seen.push(f.cell.html);
  assert.equal(f.band(),null,'the band goes away');
  assert.deepEqual(f.calls,[['loadState',true],['turn',true],['ops',true]],'one quiet reload of the signed-in screen and the turn');
  const hide=f.timers.find(row=>row.ms===2400);assert.ok(hide);hide.fn();
  assert.equal(f.cell.dataset.wsNet,'online');
  for(const text of [...seen,f.cell.html,band.innerHTML])assert.doesNotMatch(text,/\sstyle=|·|—/);
});

test('coming back while typing waits until the focus leaves the field, and a signed-out entry never shows the band', async () => {
  const f=netFixture();
  f.navigator.onLine=false;f.windowListeners.offline();
  f.document.activeElement={tagName:'TEXTAREA'};
  f.navigator.onLine=true;f.windowListeners.online();
  assert.deepEqual(f.calls,[],'no reload under the cursor');
  assert.deepEqual(f.notes,['연결이 돌아왔습니다. 입력을 마치면 최신 상태로 새로 고칩니다.']);
  f.document.activeElement=null;f.docListeners.focusout[0]({relatedTarget:{tagName:'INPUT'}});await Promise.resolve();
  assert.deepEqual(f.calls,[],'moving to the next field is still typing');
  f.document.activeElement=null;f.docListeners.focusout[0]({relatedTarget:null});await Promise.resolve();
  assert.deepEqual(f.calls,[['loadState',true],['turn',true]]);
  assert.equal((f.docListeners.focusout||[]).length,0,'the one-time listener is gone');
  const out=netFixture({signedIn:false});out.document.shell=null;out.navigator.onLine=false;
  assert.equal(out.run("wsNetSync('offline')"),'offline');assert.equal(out.band(),null,'the sign-in entry has no band');
});

// ── 겉의 고정 규칙(workspace-client.css) ──
test('the client skin keeps the hard-won rules: status keys, phone band, resize handles, approval cover and no underlines', () => {
  assert.ok(clientCss.includes('.synk-workspace .ws-statusbar>.ws-st-keys{display:contents}'),'beats .ws-statusbar>:is(span,button) (0,2,1)');
  assert.match(clientCss,/@media \(min-width:761px\) and \(max-width:1023px\)\{\s*\.synk-workspace \.ws-statusbar>\.ws-st-keys\{display:none\}/);
  assert.match(clientCss,/\.ws-net-band\{position:fixed;[^}]*bottom:calc\(60px \+ env\(safe-area-inset-bottom,0px\)\)/,'the band sits on the 60px tab bar');
  assert.ok(clientCss.includes('@media (min-width:761px){.ws-net-band{display:none}}'));
  assert.ok(clientCss.includes('.synk-workspace .ws-rz{display:none}'));
  assert.match(clientCss,/@media \(min-width:761px\)\{\s*\.synk-workspace \.ws-rz\{position:absolute;z-index:4;top:0;bottom:0;right:-4px;display:block;width:8px;cursor:col-resize;touch-action:none\}/);
  assert.match(clientCss,/@media \(min-width:1280px\)\{\s*\.synk-workspace \.ws-rz\[data-rz="prop"\]\{display:block\}/,'the props handle only where the props column is');
  assert.ok(clientCss.includes('html.ws-rz-drag,html.ws-rz-drag *{cursor:col-resize!important;user-select:none!important}'));
  // 결재판 덮개는 quick-decisions.css의 검정 유리(html[data-lobby-theme="night"] .wj-stage .qd-root .qd-line, 0,4,1)보다 세다
  assert.ok(clientCss.includes('html[data-lobby-theme] .synk-workspace .ws-inbox-detail .wj-stage .qd-root :is(.qd-line,.qd-head,.qd-body),'));
  assert.match(clientCss,/\.synk-workspace \.ws-inbox-detail \.wj-stage \.qd-root \.qd-toggle\{display:none\}/,'no collapse inside the office');
  assert.match(homeSource,/if\(typeof qdState!=='undefined'&&qdState\.collapsed\)qdState\.collapsed=false;/,'and a collapsed board opens again');
  // 선택자를 못 찾으면 slice(-1)이 끝 한 글자만 보고 통과하니, 찾았는지부터 단언한다(카본 L1)
  const officeAt=clientCss.indexOf('.synk-workspace .ws-inbox{');
  assert.ok(officeAt>=0,'the office rules are found');
  const office=clientCss.slice(officeAt);
  assert.doesNotMatch(office,/text-decoration:underline/,'no underlines in the office (no-underline rule)');
  assert.doesNotMatch(clientCss,/border-radius:999px/,'no pill shapes in the client skin');
  // 1280 아래 속성은 제목 위 흐린 한 줄 띠, 내 소속 안내는 한 줄 글이고 회사 고르기는 사이드바와 서랍에만
  assert.ok(clientCss.includes('.synk-workspace .ws-props-inline .ws-pg h3{display:none}'));
  assert.ok(clientCss.includes('.synk-workspace .ws-o-notes .wa-company-switch{display:none}'));
  // 휴대폰 자세히 머리: 목록, 순번, 나중에, 다음 일이 한 줄
  assert.match(clientCss,/\.synk-workspace \.ws-inbox\[data-detail="open"\] \.ws-inbox-detail\{display:grid;grid-template-columns:auto minmax\(0,1fr\)/);
  assert.ok(clientCss.includes('.synk-workspace .ws-inbox-detail>.ws-dbar .ws-crumb>:not(.ws-pos){display:none}'));
});

// ── 다시 그리기: app.js의 home 갈래가 사무실의 보류, 결재판 옮기기, 초점 되돌리기를 차례대로 부른다 ──
test('the home repaint holds while pressing, keeps the live approval board and restores the focus in order', () => {
  const home=slice(appSource,"if(sameHome&&typeof wsOfficeHold==='function'&&wsOfficeHold())","restoreMarinNextView");
  const hold=home.indexOf('wsOfficeHold()'),capture=home.indexOf('wsOfficeCapture()'),paint=home.indexOf('app.innerHTML=marinHomeShell(content)'),keep=home.indexOf('wsOfficeKeepQd(officeSnap)'),restore=home.indexOf('wsOfficeRestore(officeSnap)');
  assert.ok(hold>=0&&hold<capture&&capture<paint&&paint<keep&&keep<restore,'hold, capture, paint, keep the board, restore the focus');
  assert.match(home,/workspaceRepaintLater\(app\)/,'a held repaint is tried again later');
  for(const name of ['wsOfficeHold','wsOfficeCapture','wsOfficeKeepQd','wsOfficeRestore','wsOfficeAfterRender','wsOfficeHtml','wsOfficePaint','wsDetailHistory'])
    assert.match(homeSource,new RegExp(`function ${name}\\(`),'marin-home.js has '+name);
  assert.match(workspaceSource,/function wsAfterRender\(\)\{wsSideSync\(\);wsClientClamp\(\);wsNetPaint\(\);if\(typeof wsOfficeAfterRender==='function'\)wsOfficeAfterRender\(\);workspaceStatusKeysPaint\(\);wsShellPaint\(\);\}/,'after the office, the status bar keys follow the picked item');
  assert.match(homeSource,/function marinHomePage\(\)\{[^}]*return wsOfficeHtml\(\);?\s*\}/,'the home page is the office');
});

// ── 휴대폰 자세히 기록: 칸은 많아야 하나, 「다음 일」은 그 칸을 바꿔 쓴다(설계 3.5) ──
test('the phone detail keeps at most one history entry and the next item replaces it', () => {
  const entries=[{state:null}],calls=[];let at=0;
  const history={get state(){return entries[at].state;},pushState(data){calls.push('push');entries.splice(++at,entries.length,{state:data});},replaceState(data){calls.push('replace');entries[at]={state:data};},back(){calls.push('back');at=Math.max(0,at-1);}};
  const context=vm.createContext({history,location:{href:'https://workspace.synk.test/?tab=home'}});
  vm.runInContext(slice(homeSource,'function wsDetailHistory(open,key=\'\'){','\n}'),context);
  const open=key=>vm.runInContext(`wsDetailHistory(true,${JSON.stringify(key)})`,context),close=()=>vm.runInContext('wsDetailHistory(false)',context);
  open('crm:c1');assert.equal(entries.length,2);assert.equal(history.state.wsDetail,'crm:c1');
  open('crm:c2');assert.equal(entries.length,2,'next item replaces the entry');assert.equal(history.state.wsDetail,'crm:c2');
  close();assert.equal(at,0,'closing takes the entry back');assert.equal(history.state,null);
  close();assert.deepEqual(calls,['push','replace','back'],'closing again on the list does nothing');
});

// ── 글의 명암비(12-13): 글 네 단과 붉은 글은 두 판의 모든 면(바탕, 틀, 올린 면, 뜬 면과 그 위의 머무름 · 고름)에서 4.5:1을 넘긴다.
// 시안의 흐린 글(.36, .4)은 3:1에 못 미쳐 읽히는 값까지 올렸다. 회색은 물러설 말에만 쓰지만 물러선 말도 읽혀야 한다(DESIGN 74행).
test('every text step reads at 4.5:1 or better on every client surface in both themes, and the filled button and the yellow count at 7:1', () => {
  const block=sel=>{const at=clientCss.indexOf(sel+'{');assert.ok(at>=0,sel);return clientCss.slice(at+sel.length+1,clientCss.indexOf('}',at));};
  const tokens=src=>Object.fromEntries([...src.matchAll(/--(cl-[a-z0-9-]+):([^;]+)(?:;|$)/g)].map(m=>[m[1],m[2].trim()]));
  const night=tokens(block('body:has(.synk-workspace),body:has(.teaching-only-shell)')),paper={...night,...tokens(block('html[data-lobby-theme="paper"] body:has(.synk-workspace),html[data-lobby-theme="paper"] body:has(.teaching-only-shell)'))};
  const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};
  const lum=([r,g,b])=>0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b);
  const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05);};
  const color=(value,under)=>{
    assert.ok(value,'the token is defined');
    let m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
    if(m){const hex=m[1].length===3?[...m[1]].map(c=>c+c).join(''):m[1];return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));}
    m=/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([.\d]+)\s*\)$/.exec(value);
    assert.ok(m,'a plain color: '+value);
    const rgb=[m[1],m[2],m[3]].map(Number),alpha=Number(m[4]);
    if(alpha>=1)return rgb;
    assert.ok(under,'a see-through color needs a surface under it: '+value);
    return rgb.map((v,i)=>v*alpha+under[i]*(1-alpha));
  };
  assert.notEqual(night['cl-bg'],paper['cl-bg'],'the paper block overrides the surfaces');
  for(const [name,t] of [['night',night],['paper',paper]]){
    const surfaces={};
    for(const s of ['bg','chrome','raise','float'])surfaces[s]=color(t['cl-'+s]);
    for(const s of ['bg','chrome','raise','float'])for(const layer of ['hover','sel'])surfaces[s+'+'+layer]=color(t['cl-'+layer],surfaces[s]);
    for(const step of ['ink','body','mute','faint','red'])for(const [where,under] of Object.entries(surfaces)){
      const r=ratio(color(t['cl-'+step],under),under);
      assert.ok(r>=4.5,`${name} ${step} on ${where}: ${r.toFixed(2)}`);
    }
    const btn=color(t['cl-btn']);assert.ok(ratio(color(t['cl-btnink'],btn),btn)>=7,name+': the filled button');
    for(let i=1;i<=6;i++){const av=color(t['cl-av'+i]);assert.ok(ratio(color(t['cl-avink'],av),av)>=4.5,name+': avatar '+i);}
  }
  // 아래 탭의 수 배지는 모두 같은 조용한 회색 판(제목줄 판 위 고른 바탕) 위 진한 글이다. 맹검 12-13에서 사무실만 노랗고 고객은 흰 까닭이 읽히지 않는다는
  // 지적을 받아 노랑을 탭에서 뺐다(노랑은 상태줄과 사이드바의 내 차례 네모, 나를 부른 멘션에만). 판 위 대비는 위 chrome+sel 짝이 잰다.
  // 알림 두 겉은 뜬 면 위 진한 글이다(위에서 잰 짝)
  assert.match(clientCss,/\.ws-tab :is\(\.ws-turn-count,\.ws-admin-count,\.messenger-unread,\.oa-drawer-badge\)\{[^}]*background:var\(--cl-sel\);color:var\(--cl-ink\)/,'every tab badge, the admin count included (Fable F2)');
  assert.doesNotMatch(clientCss,/\.ws-tab[^{}]*\.ws-turn-count\{[^}]*--cl-yel/,'no yellow on a tab count');
  assert.match(clientCss,/body:has\(\.synk-workspace\) #toast\{[^}]*background:var\(--cl-float\)[^}]*color:var\(--cl-ink\)/);
  assert.match(clientCss,/\.ws-toast\{[^}]*background:var\(--cl-float\)[^}]*color:var\(--cl-ink\)/);
  assert.match(clientCss,/\.ws-toast button\{[^}]*color:var\(--cl-ink\)/);
});

test('the overlay sidebar steps aside for a layer above it and closes when a titlebar button is pressed',()=>{
  // 카본 K1: 사이드바 위의 층(대화상자, 명령창, 메뉴, 도구 서랍)이 있으면 Ctrl \, Esc, Tab 모두 끼어들지 않는다. 사이드바 자신은 세지 않는다
  assert.match(workspaceSource,/function wsModalAboveSide\(\)\{[\s\S]*?:not\(\[hidden\],\[inert\],#ws-side\)/);
  assert.match(workspaceSource,/if\(wsClient\.overlay\)\{if\(wsModalAboveSide\(\)\)return;event\.preventDefault\(\);wsSideOverlay\(false\);return;\}/);
  assert.match(workspaceSource,/if\(event\.key==='Escape'\)\{if\(wsModalAboveSide\(\)\)return;/);
  assert.match(workspaceSource,/if\(event\.key!=='Tab'\|\|wsModalAboveSide\(\)\)return;/);
  assert.ok(workspaceSource.includes("event.target?.closest?.('#ws-side a[href],#ws-side button,.ws-titlebar button')"));
});

// ── 12-14 Fable 1단계 검수: 휴대폰 더보기 배지, 두 알림과 연결 띠의 쌓임, 메일 보내기 확인 창과 보낸 뒤 안내 ──
test('the phone more tab draws the admin count as a badge, and the undo toast, the app toast and the offline band stack without covering each other', () => {
  assert.ok(clientCss.includes('.synk-workspace .ws-tab :is(.ws-turn-count,.ws-admin-count,.messenger-unread,.oa-drawer-badge){position:absolute;'),'the admin count is one of the tab badges (Fable F2)');
  assert.ok(clientCss.includes('.synk-workspace .ws-tab :is(.ws-turn-count,.ws-admin-count,.messenger-unread,.oa-drawer-badge)[hidden]{display:none}'));
  const desk=clientCss.indexOf('body:has(.synk-workspace):has(.ws-toast:not([hidden])) #toast{bottom:84px}');
  assert.ok(desk>=0,'36px + the 40px undo toast + 8px (Fable F1)');
  const phoneAt=clientCss.indexOf('.synk-workspace .ws-side,.synk-workspace .ws-side-scrim{display:none}');
  assert.ok(phoneAt>desk,'the phone rules come after the wide one of the same weight');
  const phone=clientCss.slice(phoneAt);
  assert.ok(phone.includes('body:has(.synk-workspace):has(.ws-toast:not([hidden])) #toast{bottom:calc(120px + env(safe-area-inset-bottom,0px))}'),'72px + 40px + 8px on the phone');
  assert.ok(phone.includes('body:has(#ws-net-band) .ws-toast,body:has(.synk-workspace):has(#ws-net-band) #toast{bottom:calc(68px + var(--ws-net-h,52px) + env(safe-area-inset-bottom,0px))}'),'above the measured offline band (Fable F5)');
  assert.ok(phone.includes('body:has(.synk-workspace):has(#ws-net-band):has(.ws-toast:not([hidden])) #toast{bottom:calc(116px + var(--ws-net-h,52px) + env(safe-area-inset-bottom,0px))}'));
});

test('the phone offline band tells the toasts its measured height and takes it back when it goes away (Fable F5)', () => {
  const f=netFixture({tab:'home'}),props={};
  f.document.documentElement={style:{setProperty:(name,value)=>{props[name]=value;},removeProperty:name=>{delete props[name];}}};
  const make=f.document.createElement;f.document.createElement=()=>Object.assign(make(),{getBoundingClientRect:()=>({height:48.4})});
  f.navigator.onLine=false;f.windowListeners.offline();
  assert.ok(f.band(),'the band is up');
  assert.equal(props['--ws-net-h'],'49px','two wrapped lines are measured, not guessed');
  f.navigator.onLine=true;f.windowListeners.online();
  assert.equal(f.band(),null);
  assert.equal('--ws-net-h' in props,false,'the height goes away with the band');
});

test('the send confirm opens only for the item still in front with nothing above it, and a sent reply is forgotten with its own words (Fable F3, F4)', async () => {
  const opened=[],notes=[],field={dataset:{key:'crm:c1'},value:'고친 답장',focus(){}};
  const context=vm.createContext({
    state:{user:{id:'u1',role:'admin'},tab:'home'},
    workspaceInbox:{sel:'crm:c1',detail:true,replies:{'crm:c1':'고친 답장'},drafts:{'crm:c1':'메모'},sent:{}},
    wsO:{sending:'',sendFor:null,mq:{matches:false}},layer:false,
    document:{getElementById:id=>id==='ws-reply'?field:null},
    notify:text=>notes.push(text),api:async()=>({item:{id:'42',email:'client@example.com'}}),
    wsLayerOpen:()=>context.layer,wsDemo:()=>false,
    crmOpenInquirySendModal:(id,given)=>opened.push([String(id),given.body]),
    escape:text=>String(text),workspaceShellGlyph:()=>'',wsKeyGroup:()=>'',wsOfficeNextKey:()=>'crm:c2'});
  for(const [start,end] of [['function wsCrmInquiryId(','\n'],['function wsCrmCanSend(','\n}'],['async function wsCrmSend(','\n}'],['function wsOfficeReplySent(','\n}'],['function wsDetailGoneHtml(','\n}']])vm.runInContext(slice(homeSource,start,end),context);
  context.item={key:'crm:c1',title:'단체 강의 견적 문의',crm:{kind:'inquiry',id:'crm-inq:42'}};
  context.layer=true;await vm.runInContext('wsCrmSend(item)',context);
  assert.equal(opened.length,0,'a command palette or dialog opened while reading keeps the confirm closed');
  context.layer=false;context.wsO.mq.matches=true;context.workspaceInbox.detail=false;await vm.runInContext('wsCrmSend(item)',context);
  assert.equal(opened.length,0,'back on the phone list the confirm stays closed');
  context.wsO.mq.matches=false;context.workspaceInbox.detail=true;await vm.runInContext('wsCrmSend(item)',context);
  assert.deepEqual(opened,[['42','고친 답장']],'the same item in front with nothing above: the confirm opens with the typed reply');
  assert.deepEqual(JSON.parse(JSON.stringify(context.wsO.sendFor)),{key:'crm:c1',id:'42'});
  assert.equal(vm.runInContext("wsOfficeReplySent('7')",context),false,'another inquiry changes nothing');
  assert.equal(context.workspaceInbox.replies['crm:c1'],'고친 답장');
  assert.equal(vm.runInContext('wsOfficeReplySent(42)',context),true);
  assert.equal('crm:c1' in context.workspaceInbox.replies,false,'the typed reply is forgotten once it went out');
  assert.equal('crm:c1' in context.workspaceInbox.drafts,false);
  assert.equal(context.wsO.sendFor,null);
  const gone=vm.runInContext("wsDetailGoneHtml({groups:{}},'crm:c1',[])",context);
  assert.match(gone,/<h2 id="ws-detail-title" tabindex="-1">메일을 보냈습니다<\/h2><span>답장을 보낸 문의는 내 차례에서 빠집니다\.<\/span>/);
  assert.match(gone,/data-action="ws-queue-next"/,'and the next item is one press away');
  assert.match(vm.runInContext("wsDetailGoneHtml({groups:{}},'crm:c9',[])",context),/다른 곳에서 처리했거나 더는 내 차례가 아닙니다\./,'an item that left on its own keeps the old words');
  assert.deepEqual(notes,[]);
});
