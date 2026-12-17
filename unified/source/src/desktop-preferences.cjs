'use strict';
const fs=require('node:fs'),path=require('node:path');
// uiSound: 검정 구 지도의 효과음(설정 방 「화면」 줄, 2026-11-20)
// theme: 솔리오 화면 테마. day = 라이트(시안 A 스튜디오 화이트), night = 다크(시안 B 새틴 블랙), system = 이 PC의 밝은·어두운 화면 설정을 따름(2026-12-06)
// 테마는 desktop-preferences.json에 적지 않고 같은 폴더의 solio-theme.json에만 둔다. 그 칸을 모르는 옛 판으로 돌아가도
// desktop-preferences.json 전체(단축키, 숨은 시작, 배율)를 버리지 않게 하려는 것이다(GPT 검수 GC5).
// solio-theme.json이 없으면 snapshot에 theme을 싣지 않아, 화면이 이 PC에 남은 고른 값(localStorage)을 덮어쓰지 않는다(GPT 검수 GC4)
const THEMES=Object.freeze(['day','night','system']);
const THEME_FILE='solio-theme.json';
const DEFAULTS=Object.freeze({closeToTray:true,launchAtLogin:false,startHidden:false,globalShortcut:'',zoomFactor:1,uiSound:true});
function validShortcut(value){return typeof value==='string'&&value.length<=80&&(value===''||/^(?:(?:CommandOrControl|Control|Ctrl|Alt|Shift|Super|Command)\+){1,3}(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space)$/.test(value)&&/(?:CommandOrControl|Control|Ctrl|Alt|Super|Command)\+/.test(value));}
function validatePatch(patch){
  if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
  return Object.keys(patch).every(key=>(Object.hasOwn(DEFAULTS,key)||key==='theme')&&(['closeToTray','launchAtLogin','startHidden','uiSound'].includes(key)?typeof patch[key]==='boolean':key==='globalShortcut'?validShortcut(patch[key]):key==='theme'?THEMES.includes(patch[key]):typeof patch[key]==='number'&&Number.isFinite(patch[key])&&patch[key]>=0.8&&patch[key]<=1.5));
}
// 로그인 때 숨은 채 시작할지만 읽는다. 시작 관문은 이 설정 모듈을 만들기 전에 돌므로 파일을 바로 읽는다(1-가 구현 설계 2절)
function readStartHidden(directory){try{const text=fs.readFileSync(path.join(directory,'desktop-preferences.json'),'utf8');if(text.length>=4096)return false;const parsed=JSON.parse(text);return validatePatch(parsed)&&parsed.startHidden===true;}catch{return false;}}
function createDesktopPreferences({directory,app,globalShortcut,getWindow,onAction=()=>{},onChange=()=>{},onShow=null,platform=process.platform,enabled=true,packaged=false,executable=process.execPath,name='SYNKPlatform'}){
  // Only a packaged build reads or writes Windows startup. A source run
  // (--synk-dev) would start a checkout's electron.exe at login, and before its
  // own '.source' appId (catalog.cjs) it overwrote the installed app's Run value.
  const file=path.join(directory,'desktop-preferences.json'),supported=enabled&&platform==='win32',startupSupported=supported&&packaged;
  const startup={path:executable,args:['--synk-autostart'],name};
  const themeFile=path.join(directory,THEME_FILE);
  let values={...DEFAULTS},theme=null,legacyTheme=false,registered='',shortcutError=null;
  // 이 판을 만드는 동안 잠깐 desktop-preferences.json에 적혔던 theme은 읽어 들이되 values에는 두지 않는다. 다음 저장에서 그 칸은 빠진다
  if(enabled)try{const text=fs.readFileSync(file,'utf8');if(text.length<4096){const parsed=JSON.parse(text);if(validatePatch(parsed)){const {theme:legacy,...rest}=parsed;values={...values,...rest};if(THEMES.includes(legacy)){theme=legacy;legacyTheme=true;}}}}catch{}
  if(enabled)try{const text=fs.readFileSync(themeFile,'utf8');if(text.length<256){const parsed=JSON.parse(text);if(parsed&&THEMES.includes(parsed.theme)){theme=parsed.theme;legacyTheme=false;}}}catch{}
  function writeTheme(value){fs.mkdirSync(directory,{recursive:true});if(value===null){fs.rmSync(themeFile,{force:true});return;}fs.writeFileSync(themeFile+'.tmp',JSON.stringify({theme:value}),{mode:0o600});fs.renameSync(themeFile+'.tmp',themeFile);}
  function showSearch(){if(onShow){onShow({type:'command-menu'});return;}const window=getWindow();if(!window||window.isDestroyed())return;if(window.isMinimized())window.restore();window.show();window.focus();onAction({type:'command-menu'});}
  function loginState(strict=false){
    try{
      if(!startupSupported||typeof app.getLoginItemSettings!=='function')return {registered:values.launchAtLogin,enabled:values.launchAtLogin};
      const result=app.getLoginItemSettings(startup);
      // openAtLogin matches our complete command, but ignores StartupApproved.
      // launchItems.args omits switches in Electron, so use openAtLogin for
      // argument matching and the same named user entry for its enabled state.
      if(Array.isArray(result.launchItems)){
        const samePath=(a,b)=>typeof a==='string'&&path.win32.normalize(a).toLowerCase()===path.win32.normalize(b).toLowerCase();
        const item=result.launchItems.find(item=>item.name===startup.name&&item.scope==='user'&&samePath(item.path,startup.path));
        const registered=result.openAtLogin===true&&!!item;
        return {registered,enabled:registered&&item.enabled===true};
      }
      return {registered:result.openAtLogin===true,enabled:result.openAtLogin===true&&result.executableWillLaunchAtLogin!==false};
    }catch(error){if(strict)throw error;return {registered:values.launchAtLogin,enabled:values.launchAtLogin};}
  }
  function snapshot(){return {ok:true,preferences:{...values,launchAtLogin:loginState().enabled,...(theme?{theme}:{})},capabilities:{launchAtLogin:startupSupported,globalShortcut:supported},...(shortcutError?{warning:shortcutError}:{})};}
  function initialize(){if(supported&&values.globalShortcut)try{if(globalShortcut.register(values.globalShortcut,showSearch))registered=values.globalShortcut;else shortcutError='SHORTCUT_UNAVAILABLE';}catch{shortcutError='SHORTCUT_UNAVAILABLE';}}
  function update(patch){
    if(!enabled)return {ok:false,code:'DESKTOP_UNAVAILABLE'};
    if(!validatePatch(patch))return {ok:false,code:'INVALID_DESKTOP_PREFERENCES'};
    if(!startupSupported&&Object.hasOwn(patch,'launchAtLogin')||!supported&&Object.hasOwn(patch,'globalShortcut'))return {ok:false,code:'DESKTOP_UNAVAILABLE'};
    // 테마는 solio-theme.json에 먼저 적는다. 나머지 칸 저장이 실패하면 테마 파일을 앞 값으로 되돌린다
    const themeRequested=Object.hasOwn(patch,'theme'),previousTheme=theme,{theme:nextTheme,...rest}=patch;
    if(themeRequested&&(nextTheme!==theme||legacyTheme)){try{writeTheme(nextTheme);legacyTheme=false;}catch{return {ok:false,code:'PREFERENCES_SAVE_FAILED'};}}
    const undoTheme=()=>{if(themeRequested&&nextTheme!==previousTheme)try{writeTheme(previousTheme);}catch{}};
    if(!Object.keys(rest).length){theme=themeRequested?nextTheme:theme;const result=snapshot();onChange(result);return result;}
    let previousStartup;try{previousStartup=loginState(Object.hasOwn(patch,'launchAtLogin'));}catch{undoTheme();return {ok:false,code:'STARTUP_UNAVAILABLE'};}
    const previous={...values,launchAtLogin:previousStartup.enabled},next={...previous,...rest},shortcutRequested=Object.hasOwn(patch,'globalShortcut');let newlyRegistered=false,startupApplied=false;
    if(shortcutRequested&&next.globalShortcut!==registered&&next.globalShortcut){try{newlyRegistered=globalShortcut.register(next.globalShortcut,showSearch);}catch{}if(!newlyRegistered){undoTheme();return {ok:false,code:'SHORTCUT_UNAVAILABLE'};}}
    try{
      if(Object.hasOwn(patch,'launchAtLogin')&&next.launchAtLogin!==previous.launchAtLogin){
        startupApplied=true;
        try{app.setLoginItemSettings({...startup,openAtLogin:next.launchAtLogin,enabled:next.launchAtLogin});const actual=loginState(true);if(actual.enabled!==next.launchAtLogin||actual.registered!==next.launchAtLogin)throw Error('Startup setting was not applied');}
        catch{throw Object.assign(Error('Startup setting was not applied'),{code:'STARTUP_UNAVAILABLE'});}
      }
      // 효과음을 켠 채면 그 칸을 적지 않는다. 그 칸을 모르는 옛 판으로 돌아가도 파일 전체를 버리지 않는다. 테마는 이 파일에 적지 않는다
      const {uiSound,...kept}=next;
      const saved={...kept,...(uiSound===false?{uiSound}:{})};
      // 옛 칸에서 읽은 테마는 그 칸이 지워지기 전에 solio-theme.json으로 옮긴다
      if(legacyTheme&&theme){writeTheme(theme);legacyTheme=false;}
      fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(saved),{mode:0o600});fs.renameSync(file+'.tmp',file);
    }catch(error){undoTheme();if(newlyRegistered)globalShortcut.unregister(next.globalShortcut);if(startupApplied)try{app.setLoginItemSettings({...startup,openAtLogin:previousStartup.registered,enabled:previousStartup.enabled});}catch{}return {ok:false,code:error.code==='STARTUP_UNAVAILABLE'?error.code:'PREFERENCES_SAVE_FAILED'};}
    if(shortcutRequested){if(registered&&registered!==next.globalShortcut)globalShortcut.unregister(registered);registered=next.globalShortcut;shortcutError=null;}values=next;if(themeRequested)theme=nextTheme;
    const window=getWindow();if(window&&!window.isDestroyed())window.webContents.setZoomFactor(values.zoomFactor);
    const result=snapshot();onChange(result);return result;
  }
  function applyWindow(window){window.webContents.setZoomFactor(values.zoomFactor);}
  function dispose(){if(registered)globalShortcut.unregister(registered);registered='';}
  return {initialize,snapshot,update,applyWindow,dispose};
}
module.exports={DEFAULTS,THEMES,THEME_FILE,validShortcut,validatePatch,createDesktopPreferences,readStartHidden};
