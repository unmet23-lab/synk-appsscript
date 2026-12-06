'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
const {fitPlacement,createWindowPlacement}=require('../src/window-placement.cjs');
const {createDesktopPreferences}=require('../src/desktop-preferences.cjs');
const {createPlatformTray}=require('../src/platform-tray.cjs');
const primary={workArea:{x:0,y:0,width:1920,height:1040}};
test('restores bounds on a negative-origin monitor, clamps a moved window, and recovers a removed monitor',()=>{
  const left={workArea:{x:-1280,y:0,width:1280,height:984}};
  assert.deepEqual(fitPlacement({x:-1200,y:20,width:1100,height:800,maximized:true},[left,primary],primary),{x:-1200,y:20,width:1100,height:800,minWidth:960,minHeight:680,maximized:true});
  const removed=fitPlacement({x:-1200,y:20,width:1100,height:800},[primary],primary);assert.ok(removed.x>=0&&removed.x+removed.width<=1920);
  const moved=fitPlacement({x:1600,y:900,width:1100,height:800},[primary],primary);assert.equal(moved.x,820);assert.equal(moved.y,240);
});
test('small work area and corrupt bounds cannot put the close control off-screen',()=>{
  const small={workArea:{x:40,y:20,width:800,height:560}},value=fitPlacement({x:NaN,y:4,width:0,height:5},[small],small);
  assert.deepEqual(value,{x:40,y:20,width:800,height:560,minWidth:800,minHeight:560,maximized:false});
});
test('window close saves normal bounds when maximized and next launch reads them',t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-placement-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const screen={getAllDisplays:()=>[primary],getPrimaryDisplay:()=>primary},placement=createWindowPlacement({directory,screen}),window=new EventEmitter();window.isDestroyed=()=>false;window.getNormalBounds=()=>({x:20,y:30,width:1000,height:800});window.isMaximized=()=>true;
  placement.attach(window);window.emit('close');window.emit('closed');
  assert.equal(window.listenerCount('move'),0);const restored=createWindowPlacement({directory,screen}).restore();assert.equal(restored.maximized,true);assert.equal(restored.x,20);assert.equal(restored.width,1000);
});
test('restoring a maximized session never shows a hidden-start window until explicit open',t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-placement-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const screen={getAllDisplays:()=>[primary],getPrimaryDisplay:()=>primary},placement=createWindowPlacement({directory,screen}),window=new EventEmitter();let maximizations=0;window.isDestroyed=()=>false;window.maximize=()=>maximizations++;
  const dispose=placement.attach(window,{maximized:true});assert.equal(maximizations,0);window.emit('show');assert.equal(maximizations,1);window.emit('show');assert.equal(maximizations,1);dispose();
});
function fixture(t,{enabled=true,platform='win32',packaged=true}={}){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-preferences-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const registrations=new Map(),busy=new Set(),startup=[],actions=[],changes=[],calls=[];let login=false;
  const app={setLoginItemSettings:value=>{startup.push(value);login=value.openAtLogin;},getLoginItemSettings:()=>({openAtLogin:login})};
  const globalShortcut={register:(key,fn)=>{if(busy.has(key)||registrations.has(key))return false;registrations.set(key,fn);return true;},unregister:key=>registrations.delete(key)};
  const window={isDestroyed:()=>false,isMinimized:()=>true,restore:()=>calls.push('restore'),show:()=>calls.push('show'),focus:()=>calls.push('focus'),webContents:{setZoomFactor:value=>calls.push(['zoom',value])}};
  const args={directory,app,globalShortcut,getWindow:()=>window,onAction:action=>actions.push(action),onChange:value=>changes.push(value),enabled,platform,packaged,executable:'C:\\SYNK\\SYNKPlatformPreview.exe',name:'im.synk.platform.preview'};
  const preferences=createDesktopPreferences(args);preferences.initialize();t.after(()=>preferences.dispose());return {directory,preferences,registrations,busy,startup,actions,changes,calls,args};
}
test('startup is opt-in, no OS writes or shortcuts on first launch, changed settings persist',t=>{
  const f=fixture(t);assert.deepEqual(f.startup,[]);assert.equal(f.registrations.size,0);
  assert.equal(f.preferences.update({launchAtLogin:true,startHidden:true,closeToTray:false,zoomFactor:1.2}).ok,true);
  assert.equal(f.startup.length,1);assert.equal(f.startup[0].path,'C:\\SYNK\\SYNKPlatformPreview.exe');assert.deepEqual(f.startup[0].args,['--synk-autostart']);assert.equal(f.startup[0].name,'im.synk.platform.preview');
  const reloaded=createDesktopPreferences(f.args);assert.equal(reloaded.snapshot().preferences.closeToTray,false);assert.equal(reloaded.snapshot().preferences.zoomFactor,1.2);assert.equal(f.changes.length,1);
});
test('hotkey collision preserves the old shortcut and never writes partial preferences',t=>{
  const f=fixture(t);assert.equal(f.preferences.update({globalShortcut:'Ctrl+Alt+S'}).ok,true);f.busy.add('Ctrl+Alt+K');
  assert.equal(f.preferences.update({globalShortcut:'Ctrl+Alt+K',zoomFactor:1.5}).code,'SHORTCUT_UNAVAILABLE');assert.equal(f.preferences.snapshot().preferences.zoomFactor,1);assert.equal(f.preferences.snapshot().preferences.globalShortcut,'Ctrl+Alt+S');assert.deepEqual([...f.registrations.keys()],['Ctrl+Alt+S']);
  f.registrations.get('Ctrl+Alt+S')();assert.deepEqual(f.actions,[{type:'command-menu'}]);assert.deepEqual(f.calls.slice(-3),['restore','show','focus']);
  f.preferences.update({globalShortcut:''});assert.equal(f.registrations.size,0);
});
test('failed disk write rolls back newly registered hotkey and startup OS value',t=>{
  const f=fixture(t);f.preferences.update({globalShortcut:'Ctrl+Alt+S'});fs.mkdirSync(path.join(f.directory,'desktop-preferences.json.tmp'));
  assert.equal(f.preferences.update({globalShortcut:'Ctrl+Alt+K',launchAtLogin:true}).code,'PREFERENCES_SAVE_FAILED');
  assert.deepEqual([...f.registrations.keys()],['Ctrl+Alt+S']);assert.equal(f.startup.at(-1).openAtLogin,false);assert.equal(f.preferences.snapshot().preferences.launchAtLogin,false);
});
test('a saved shortcut occupied by another app does not block unrelated preferences',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.directory,'desktop-preferences.json'),JSON.stringify({globalShortcut:'Ctrl+Alt+K'}));f.busy.add('Ctrl+Alt+K');
  const reloaded=createDesktopPreferences(f.args);reloaded.initialize();assert.equal(reloaded.snapshot().warning,'SHORTCUT_UNAVAILABLE');assert.equal(reloaded.update({zoomFactor:1.2,closeToTray:false}).ok,true);assert.equal(reloaded.snapshot().warning,'SHORTCUT_UNAVAILABLE');assert.equal(reloaded.snapshot().preferences.closeToTray,false);assert.equal(reloaded.update({globalShortcut:''}).ok,true);assert.equal(reloaded.snapshot().warning,undefined);reloaded.dispose();
});
test('invalid zoom, unmodified hotkey, arbitrary preference, and wrong types are rejected before effects',t=>{
  const f=fixture(t);for(const patch of [{zoomFactor:5},{zoomFactor:NaN},{globalShortcut:'S'},{globalShortcut:'Shift+S'},{closeToTray:'true'},{command:'cmd.exe'},null])assert.equal(f.preferences.update(patch).code,'INVALID_DESKTOP_PREFERENCES');assert.equal(f.startup.length,0);assert.equal(f.registrations.size,0);
});
test('the orb sound switch is a saved true or false, and the file names it only when sound is off so an older version still reads the file (2026-11-20)',t=>{
  const f=fixture(t),file=path.join(f.directory,'desktop-preferences.json');assert.equal(f.preferences.snapshot().preferences.uiSound,true);
  for(const patch of [{uiSound:'false'},{uiSound:0},{uiSound:null}])assert.equal(f.preferences.update(patch).code,'INVALID_DESKTOP_PREFERENCES');
  assert.equal(f.preferences.update({uiSound:false}).ok,true);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).uiSound,false);assert.equal(createDesktopPreferences(f.args).snapshot().preferences.uiSound,false);
  assert.equal(f.preferences.update({uiSound:true,zoomFactor:1.1}).ok,true);const saved=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(Object.hasOwn(saved,'uiSound'),false);assert.equal(saved.zoomFactor,1.1);
  const reloaded=createDesktopPreferences(f.args).snapshot().preferences;assert.equal(reloaded.uiSound,true);assert.equal(reloaded.zoomFactor,1.1);
});
test('the Solio screen theme saves day, night or system only into solio-theme.json, never into desktop-preferences.json (2026-12-06 · GPT 검수 GC5)',t=>{
  const f=fixture(t),file=path.join(f.directory,'desktop-preferences.json'),themeFile=path.join(f.directory,'solio-theme.json');
  assert.equal(Object.hasOwn(f.preferences.snapshot().preferences,'theme'),false,'no saved theme yet, so the snapshot carries none');
  for(const patch of [{theme:'dark'},{theme:'light'},{theme:''},{theme:1},{theme:null},{theme:true}])assert.equal(f.preferences.update(patch).code,'INVALID_DESKTOP_PREFERENCES');
  assert.equal(fs.existsSync(themeFile),false);
  for(const theme of ['night','system','day']){const r=f.preferences.update({theme});assert.equal(r.ok,true);assert.equal(r.preferences.theme,theme);assert.deepEqual(JSON.parse(fs.readFileSync(themeFile,'utf8')),{theme});assert.equal(createDesktopPreferences(f.args).snapshot().preferences.theme,theme);}
  assert.equal(fs.existsSync(file),false,'a theme-only change leaves desktop-preferences.json alone');
  assert.equal(f.preferences.update({theme:'night',uiSound:false,zoomFactor:1.1}).ok,true);
  const saved=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(Object.hasOwn(saved,'theme'),false);assert.equal(saved.uiSound,false);assert.equal(saved.zoomFactor,1.1);
  const reloaded=createDesktopPreferences(f.args).snapshot().preferences;assert.equal(reloaded.theme,'night');assert.equal(reloaded.zoomFactor,1.1);
  if(process.platform!=='win32')assert.equal(fs.statSync(themeFile).mode&0o777,0o600);
  fs.writeFileSync(themeFile,JSON.stringify({theme:'neon'}));assert.equal(Object.hasOwn(createDesktopPreferences(f.args).snapshot().preferences,'theme'),false,'an unknown saved theme is not sent to the screen');
});
test('after saving night, desktop-preferences.json still passes the older version schema, so a rollback keeps the shortcut, hidden start and zoom (GPT 검수 GC5)',t=>{
  const f=fixture(t),file=path.join(f.directory,'desktop-preferences.json');
  assert.equal(f.preferences.update({globalShortcut:'Ctrl+Alt+S',startHidden:true,zoomFactor:1.2}).ok,true);
  assert.equal(f.preferences.update({theme:'night'}).ok,true);assert.equal(f.preferences.update({theme:'night',closeToTray:false}).ok,true);
  const saved=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(Object.hasOwn(saved,'theme'),false);
  // 옛 판(theme 칸이 없던 때)의 검사를 그대로 옮겨 적는다
  const OLD={closeToTray:true,launchAtLogin:false,startHidden:false,globalShortcut:'',zoomFactor:1,uiSound:true};
  assert.ok(Object.keys(saved).every(key=>Object.hasOwn(OLD,key)),'every key is one the older version knows');
  assert.equal(saved.globalShortcut,'Ctrl+Alt+S');assert.equal(saved.startHidden,true);assert.equal(saved.zoomFactor,1.2);
  // 테마 파일을 못 적으면 아무것도 바뀌지 않는다. 나머지 칸 저장이 실패하면 테마도 앞 값으로 돌아간다
  fs.mkdirSync(path.join(f.directory,'desktop-preferences.json.tmp'));
  assert.equal(f.preferences.update({theme:'system',zoomFactor:1.4}).code,'PREFERENCES_SAVE_FAILED');
  assert.equal(f.preferences.snapshot().preferences.theme,'night');assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.directory,'solio-theme.json'),'utf8')),{theme:'night'});
});
test('an upgrade start without solio-theme.json sends no theme, so the screen keeps the dark choice already in localStorage (GPT 검수 GC4)',async t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.directory,'desktop-preferences.json'),JSON.stringify({zoomFactor:1.1,globalShortcut:'Ctrl+Alt+S'}));
  const snap=createDesktopPreferences(f.args).snapshot();assert.equal(snap.preferences.theme,undefined);assert.equal(snap.preferences.zoomFactor,1.1);
  // launcher.mjs의 syncThemePreference가 하는 일을 그대로 돌린다: 고른 값이 있을 때만 칠한다
  const {applyTheme,validTheme,readTheme}=await import('../renderer/solio-theme.mjs');
  const store=new Map([['synk-platform-theme','night']]),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  const doc={documentElement:{dataset:{theme:readTheme({doc:null,storage})}},defaultView:{},dispatchEvent(){}};
  const syncThemePreference=s=>{const theme=s?.preferences?.theme;if(validTheme(theme))applyTheme(theme,{doc,storage});};
  syncThemePreference(snap);assert.equal(doc.documentElement.dataset.theme,'night');assert.equal(store.get('synk-platform-theme'),'night');
  const launcher=fs.readFileSync(path.join(__dirname,'../renderer/launcher.mjs'),'utf8');
  assert.match(launcher,/const syncThemePreference=snapshot=>\{const theme=snapshot\?\.preferences\?\.theme;if\(validTheme\(theme\)\)applyTheme\(/,'launcher only paints a theme the app actually saved');
  // 이 판을 만드는 동안 desktop-preferences.json에 잠깐 적혔던 theme은 읽어 주고, 다음 저장 때 빠진다
  fs.writeFileSync(path.join(f.directory,'desktop-preferences.json'),JSON.stringify({theme:'night',zoomFactor:1.1}));
  const legacy=createDesktopPreferences(f.args);assert.equal(legacy.snapshot().preferences.theme,'night');assert.equal(legacy.update({zoomFactor:1.2}).ok,true);
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(path.join(f.directory,'desktop-preferences.json'),'utf8')),'theme'),false);
  assert.equal(createDesktopPreferences(f.args).snapshot().preferences.theme,'night','the old theme moved to solio-theme.json before the key was dropped');
});
test('smoke mode never loads or mutates native preferences and does not register an OS shortcut',t=>{
  const f=fixture(t,{enabled:false});assert.equal(f.preferences.update({launchAtLogin:true}).code,'DESKTOP_UNAVAILABLE');assert.equal(f.startup.length,0);assert.equal(f.preferences.snapshot().capabilities.globalShortcut,false);
});
test('a source run offers no startup setting and never writes Windows startup, while the hotkey and other settings still save',t=>{
  const f=fixture(t,{packaged:false});assert.deepEqual(f.preferences.snapshot().capabilities,{launchAtLogin:false,globalShortcut:true});
  for(const launchAtLogin of [true,false])assert.equal(f.preferences.update({launchAtLogin}).code,'DESKTOP_UNAVAILABLE');
  assert.equal(f.preferences.update({globalShortcut:'Ctrl+Alt+S',zoomFactor:1.2}).ok,true);assert.deepEqual([...f.registrations.keys()],['Ctrl+Alt+S']);assert.deepEqual(f.startup,[]);
});
test('dynamic tray entries use fixed catalog names and ordinary close responds immediately to its setting',()=>{
  const app=new EventEmitter(),window=new EventEmitter();window.webContents=new EventEmitter();window.isDestroyed=()=>false;window.isMinimized=()=>false;window.show=()=>{shows++;};window.focus=()=>{};let shows=0,created=0;let hides=0,hide=true,menu,actions=[];window.hide=()=>hides++;
  class Tray extends EventEmitter{isDestroyed(){return false;}setToolTip(){}setContextMenu(value){menu=value;}destroy(){}}
  let built=0;const tray=createPlatformTray({app,Tray,Menu:{buildFromTemplate:value=>{built++;return value;}},getWindow:()=>window,createWindow:()=>{created++;},shouldHide:()=>hide,onLaunchApp:id=>actions.push(id)});tray.attachWindow(window);
  // 본체가 거는 앱 줄은 목록의 이름만 받고, 누르면 그 앱의 실행을 본체에 넘긴다. Platform 창을 열지 않는다(PC 0.5.0 설계 1.3)
  assert.deepEqual(tray.setApps(['messenger','messenger']),{ok:true,changed:true});assert.equal(menu.filter(item=>item.label==='SYNK Workspace').length,1);menu.find(item=>item.label==='SYNK Workspace').click();assert.deepEqual(actions,['messenger']);assert.equal(shows,0,'the tray row does not show the Platform window');assert.equal(created,0,'nor create it');
  const before=built;assert.deepEqual(tray.setApps(['messenger']),{ok:true,changed:false});assert.equal(built,before,'the same apps do not rebuild the menu');
  assert.equal(tray.setApps(['../cmd']).code,'INVALID_TRAY_APPS');assert.equal(tray.setApps(Array(6).fill('world')).code,'INVALID_TRAY_APPS');assert.equal(tray.setApps([{id:'world'}]).code,'INVALID_TRAY_APPS');
  assert.deepEqual(tray.setApps([]),{ok:true,changed:true});assert.equal(menu.some(item=>item.label==='SYNK Workspace'),false);assert.deepEqual(menu.map(item=>item.label||item.type),['SYNK Platform 열기','separator','완전히 종료']);
  const event={preventDefault:()=>{}};window.emit('close',event);assert.equal(hides,1);hide=false;window.emit('close',event);assert.equal(hides,1);tray.dispose();
});
