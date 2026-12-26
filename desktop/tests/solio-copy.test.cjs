'use strict';
/* 「복사」 단추의 허락(2026-12-26). 화면의 복사는 모두 navigator.clipboard.writeText이고, Electron은 그때마다 본체의 두 문지기에 묻는다.
   본체가 알림과 마이크만 알던 동안에는 답장 복사부터 견적 주소까지 모든 복사가 거절됐다.
   main.cjs의 두 문지기를 그대로 잘라 돌려, 앱의 첫 화면이 글을 쓰는 것만 열리고 읽기와 다른 화면은 닫혀 있는지 본다 */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const security=require('../src/security.cjs');

const PAGE='synk-desktop://platform/index.html';
/* 본체가 창을 세울 때 도는 줄들: 허락을 가르는 함수들과 두 문지기 */
function gates({clientId='platform',entry=PAGE,closed=false,window:own}={}){
  const src=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8'),from=src.indexOf('const worldNotification=(contents'),last=src.indexOf('ownSession.setPermissionCheckHandler(',from),end=src.indexOf('\n',last);
  assert.ok(from>0&&last>from&&end>last,'main.cjs에서 두 문지기를 찾았다');
  const main={getURL:()=>PAGE},window=own===null?null:{isDestroyed:()=>closed,webContents:main},on={};
  const names={...security,nativeNotifications:false,window,runtime:{clientId},entry,moonService:null,ownSession:{setPermissionRequestHandler:f=>{on.request=f;},setPermissionCheckHandler:f=>{on.check=f;}}};
  new Function(...Object.keys(names),src.slice(from,end))(...Object.values(names));
  return (permission,{contents=main,url=PAGE,isMainFrame=true}={})=>{let asked=null;on.request(contents,permission,x=>{asked=x;},{requestingUrl:url,isMainFrame});return [asked,on.check(contents,permission,'synk-desktop://platform',{requestingUrl:url,isMainFrame})];};
}

test('복사: 앱의 첫 화면이 글을 쓰는 것은 두 문지기가 모두 연다',()=>{
  const ask=gates();
  assert.deepEqual(ask('clipboard-sanitized-write'),[true,true]);
});
test('복사: 클립보드를 읽는 것과 다른 창, 안쪽 틀, 바깥 주소, 다른 제품은 그대로 닫혀 있다',()=>{
  const ask=gates(),write='clipboard-sanitized-write';
  for(const [why,...a] of [['읽기','clipboard-read'],['다른 창',write,{contents:{getURL:()=>PAGE}}],['안쪽 틀',write,{isMainFrame:false}],['바깥 주소',write,{url:'https://example.com/'}],['위치','geolocation'],['알림','notifications'],['마이크','media'],['모르는 것','clipboard-write']])
    assert.deepEqual(ask(...a),[false,false],why);
  assert.deepEqual(gates({closed:true})(write),[false,false],'닫힌 창');
  assert.deepEqual(gates({window:null})(write),[false,false],'창이 없을 때');
  assert.deepEqual(gates({clientId:'world'})(write),[false,false],'다른 제품');
  assert.equal(security.copyAllowed(),false);
});
/* 견적 비서 창은 제 창과 제 세션을 쓴다. 초안과 발주 문구의 복사 단추가 거기에도 있다 */
test('복사: 견적 비서 창도 제 첫 화면이 글을 쓰는 것만 연다',async t=>{
  const {createEstimateWindow}=require('../src/estimate-window.cjs'),ignore=()=>{},on={},dir=fs.mkdtempSync(path.join(os.tmpdir(),'solio-copy-'));let made=null;
  class BrowserWindow extends EventEmitter{
    constructor(){super();made=this;this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:ignore,getURL:()=>this.at});}
    async loadURL(url){this.at=url;}show(){}isDestroyed(){return this.gone===true;}destroy(){this.gone=true;this.emit('closed');}
  }
  const app=createEstimateWindow({BrowserWindow,ipcMain:{handle:ignore},session:{fromPartition:()=>({setPermissionRequestHandler:f=>{on.request=f;},setPermissionCheckHandler:f=>{on.check=f;},webRequest:{onBeforeRequest:ignore}})},
    userData:dir,getParent:ignore,getBinding:()=>({owner:'fixture-owner',generation:1}),serviceFactory:()=>({opened:ignore,close:async()=>{}})});
  t.after(()=>{app.close();fs.rmSync(dir,{recursive:true,force:true});});
  assert.equal((await app.open()).ok,true);
  const own=made.webContents,home=made.at,write='clipboard-sanitized-write';
  const ask=(permission,{contents=own,url=home,isMainFrame=true}={})=>{let asked=null;on.request(contents,permission,x=>{asked=x;},{requestingUrl:url,isMainFrame});return [asked,on.check(contents,permission,'file:///',{requestingUrl:url,isMainFrame})];};
  assert.deepEqual(ask(write),[true,true]);
  for(const [why,...a] of [['읽기','clipboard-read'],['다른 창',write,{contents:{getURL:()=>home}}],['안쪽 틀',write,{isMainFrame:false}],['바깥 주소',write,{url:'https://example.com/'}],['위치','geolocation'],['마이크','media']]) assert.deepEqual(ask(...a),[false,false],why);
  made.destroy();
  assert.deepEqual(ask(write),[false,false],'닫힌 창');
});
