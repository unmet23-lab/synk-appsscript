// 손님이 고른 사진을 올리기 전에 어느 화면에나 뜨는 PNG나 JPG로 맞추는 일(12-23 · public/pulse-app/photo-ready.mjs)과, 그 사진을 보내는 두 길(request-backend.mjs).
// 쇼핑몰에서 저장한 WebP나 휴대폰의 HEIC는 서버가 받기는 해도 화면에 띄우지 않아, 올린 사진이 아무 말 없이 보이지 않았다. 못 여는 사진을 이름으로 알리는 화면은 pulse-request-client.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {photoReady} from './public/pulse-app/photo-ready.mjs';
import {publicBackend,projectBackend} from './public/pulse-app/request-backend.mjs';

const PNG=[137,80,78,71,13,10,26,10,0,0,0,13],JPG=[255,216,255,224,0,16,74,70];
const webp=({moving=false,plain=false}={})=>{const head=Buffer.alloc(40);head.write('RIFF',0,'latin1');head.write(plain?'WEBPVP8 ':'WEBPVP8X',8,'latin1');head[20]=moving?0b10010:0b10000;return head;};
const gif=loop=>Buffer.from('GIF89a\x10\x00\x10\x00'+(loop?'!\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00':'!\xf9\x04'),'latin1');
const heic=Buffer.from('\x00\x00\x00\x18ftypheic\x00\x00\x00\x00','latin1');
const file=(name,type,head)=>new File([Uint8Array.from(head)],name,{type,lastModified:1700000000000});
const bytesOf=async value=>[...new Uint8Array(await value.arrayBuffer())];
// 브라우저의 그림 열기와 캔버스를 흉내 낸다. opens:false는 이 기기가 못 여는 그림, stuck은 끝나지 않는 그림, alpha는 비치는 정도다.
async function browser({width=900,height=1200,alpha=255,opens=true,stuck=false,encodes=true}={},run){
  const before={Image:globalThis.Image,document:globalThis.document,make:URL.createObjectURL,drop:URL.revokeObjectURL},made=[],open=new Set();
  URL.createObjectURL=()=>{const url='blob:test/'+(open.size+made.length);open.add(url);return url;};URL.revokeObjectURL=url=>open.delete(url);
  globalThis.Image=class{naturalWidth=width;naturalHeight=height;set src(_url){if(!stuck)setImmediate(()=>opens?this.onload():this.onerror());}};
  globalThis.document={createElement(){const canvas={width:0,height:0,getContext:()=>({drawImage(){},getImageData:(_x,_y,w,h)=>({data:Uint8ClampedArray.from({length:w*h*4},(_value,at)=>at%4===3?alpha:0)})}),
    toBlob(done,type,quality){made.push({width:canvas.width,height:canvas.height,type,quality});done(encodes?new Blob(['다시 구운 '+type],{type}):null);}};return canvas;}};
  try{return await run({made,open});}
  finally{for(const key of ['Image','document'])if(before[key]===undefined)delete globalThis[key];else globalThis[key]=before[key];URL.createObjectURL=before.make;URL.revokeObjectURL=before.drop;}
}

test('이미 알맞은 PNG와 JPG는 고른 파일 그대로 보내고, 이름이나 형식만 어긋난 사진은 다시 굽지 않고 맞춘다',async()=>{
  await browser({},async({made})=>{
    for(const good of [file('a.png','image/png',PNG),file('a.jpg','image/jpeg',JPG),file('A.JPEG','image/jpeg',JPG)])assert.equal(await photoReady(good),good,good.name);
    // 윈도에서 저장한 .jfif, 형식을 비워 주는 기기, 이름은 png인데 속이 JPG인 사진: 서버가 이름과 형식이 다르면 막는다.
    for(const [name,type,head,wantName,wantType] of [['사진.jfif','image/jpeg',JPG,'사진.jpg','image/jpeg'],['photo','',JPG,'photo.jpg','image/jpeg'],['shot.png','image/png',JPG,'shot.jpg','image/jpeg'],['shot.jpg','image/jpeg',PNG,'shot.png','image/png']]){
      const picked=file(name,type,head),ready=await photoReady(picked);
      assert.deepEqual([ready.name,ready.type,ready.lastModified],[wantName,wantType,picked.lastModified],name);assert.deepEqual(await bytesOf(ready),head,name+'의 속은 한 바이트도 바꾸지 않는다');
    }
    assert.equal(made.length,0,'다시 구운 것이 없다');
  });
});

test('WebP, AVIF, 멈춘 GIF, 이 기기가 여는 HEIC는 JPG로 바꾸고, 바탕이 비치는 로고는 PNG로 둔다',async()=>{
  await browser({},async({made,open})=>{
    for(const [name,type,head] of [['cream.webp','image/webp',webp({plain:true})],['cream.avif','image/avif',[0,0,0,32]],['cream.gif','image/gif',gif(false)],['IMG_0012.HEIC','image/heic',heic],['IMG_0013.heic','',heic],['shop.jpg','image/jpeg',webp()]]){
      const ready=await photoReady(file(name,type,head));
      assert.deepEqual([ready.name,ready.type],[name.replace(/\.[^.]+$/,'.jpg'),'image/jpeg'],name);assert.equal(await ready.text(),'다시 구운 image/jpeg');
    }
    assert.deepEqual(made[0],{width:900,height:1200,type:'image/jpeg',quality:.95},'크기는 그대로');assert.equal(open.size,0,'잠깐 연 주소를 모두 닫는다');
  });
  await browser({alpha:0},async()=>{const ready=await photoReady(file('logo.webp','image/webp',webp()));assert.deepEqual([ready.name,ready.type],['logo.png','image/png'],'JPG로 바꾸면 바탕이 검게 선다');});
});

test('아주 큰 사진은 비율을 지켜 1,600만 점 안으로 줄인다(아이폰의 캔버스 한도)',async()=>{
  await browser({width:8000,height:6000},async({made})=>{
    await photoReady(file('big.webp','image/webp',webp({plain:true})));
    const [{width,height}]=made;assert.ok(width*height<=16_000_000&&width*height>15_900_000,`${width}×${height}`);assert.ok(Math.abs(width/height-8000/6000)<.001);
  });
});

test('움직이는 그림, 이 기기가 못 여는 사진, 오래 걸리는 사진, 그림이 아닌 파일은 고른 그대로 보낸다',async()=>{
  const same=async(options,picked,wait)=>browser(options,async({open})=>{assert.equal(await photoReady(picked,wait),picked,picked.name);assert.equal(open.size,0);});
  await same({},file('move.gif','image/gif',gif(true)));
  await same({},file('move.webp','image/webp',webp({moving:true})));
  await same({opens:false},file('IMG_0014.heic','image/heic',heic));
  await same({stuck:true},file('slow.webp','image/webp',webp()),{wait:5});
  await same({encodes:false},file('cream.webp','image/webp',webp()));
  await same({width:0},file('empty.webp','image/webp',webp()));
  for(const [name,type,head] of [['logo.svg','image/svg+xml',[60,115,118,103]],['logo.ai','application/postscript',[37,33]],['guide.pdf','application/pdf',[37,80,68,70]],['clip.mp4','video/mp4',[0,0,0,24]],['voice.m4a','audio/mp4',[0,0,0,24]]])await same({},file(name,type,head));
  assert.equal(await photoReady(null),null);const empty=new File([],'empty.jpg',{type:'image/jpeg'});assert.equal(await photoReady(empty),empty);
});

// 보내는 두 길: 접수 전 의뢰서(publicBackend)와 접수한 뒤의 방(projectBackend).
async function sending(run){
  const before={xhr:globalThis.XMLHttpRequest,fetch:globalThis.fetch},sent=[];
  globalThis.XMLHttpRequest=class{upload={};headers={};open(_method,path){this.path=path;}setRequestHeader(name,value){this.headers[name]=value;}
    send(body){const name=decodeURIComponent(this.headers['X-File-Name']);sent.push({path:this.path,name,type:this.headers['Content-Type'],slot:this.headers['X-Request-Slot'],body});this.status=201;this.response={file:{id:'f1',slot:'front',fileName:name,mimeType:body.type,byteSize:body.size,inline:/^image\/(?:png|jpeg)$/.test(body.type)}};setImmediate(()=>this.onload());}};
  globalThis.fetch=async()=>new Response(JSON.stringify({draft:{id:'d1',status:'draft',csrf:'c',answers:{},files:[]}}),{headers:{'Content-Type':'application/json'}});
  try{await run(sent);}finally{for(const [key,name] of [['xhr','XMLHttpRequest'],['fetch','fetch']])if(before[key]===undefined)delete globalThis[name];else globalThis[name]=before[key];}
}
test('두 길 모두 맞춘 사진을 보내고, 고른 이름과 크기를 함께 돌려준다 — 못 여는 사진은 받되 미리 보기 주소가 없다',async()=>{
  await sending(async sent=>{
    const roads=[['/pulse/api/request/media',await publicBackend()],['/pulse/api/studio/request-file',projectBackend({project:()=>({id:'p1',revision:1,studio:{request:{answers:{},files:[]}}}),csrf:()=>'c',accept(){}})]];
    for(const [path,backend] of roads){
      const picked=file('크림.webp','image/webp',webp());
      const got=await browser({},()=>backend.upload('front',picked));
      assert.deepEqual([sent.at(-1).path,sent.at(-1).name,sent.at(-1).type,sent.at(-1).slot],[path,'크림.jpg','image/jpeg','front']);
      assert.deepEqual(got.picked,{name:'크림.webp',size:picked.size});assert.match(got.preview,/\/media\/f1$/,'화면에 뜬다');
      const dark=file('IMG_1.heic','image/heic',heic),kept=await browser({opens:false},()=>backend.upload('front',dark));
      assert.deepEqual([sent.at(-1).name,sent.at(-1).type],['IMG_1.heic','image/heic'],'못 여는 사진도 버리지 않고 보낸다');assert.equal(sent.at(-1).body,dark);assert.equal(kept.preview,'');assert.equal(kept.fileName,'IMG_1.heic');
    }
  });
});

test('방에서 담당자가 부탁한 파일도 같은 맞춤을 거치고, 새 모듈은 셸과 정적 파일 표에 있다',()=>{
  const read=name=>readFileSync(new URL(name,import.meta.url),'utf8'),app=read('./public/pulse-app/app.mjs');
  assert.match(app,/const requestFileUpload=async\(picked,slot\)=>\{const base=options\(\),file=await photoReady\(picked\);return request\('\/pulse\/api\/studio\/request-file',\{\.\.\.base,file,/,'보낼 방(판 번호와 열쇠)은 누른 순간의 것이다');
  // 옛 의뢰서의 「이미 넣은 파일이에요」는 바꾼 뒤의 이름과 크기로도, 고른 것으로도 견준다.
  assert.match(read('./public/pulse-app/request-flow.mjs'),/item\.fileName===file\.name&&item\.byteSize===file\.size\|\|item\.picked\?\.name===file\.name&&item\.picked\.size===file\.size/);
  assert.match(read('./public/pulse-app/sw.js'),/FILES\.push\(BASE\+'photo-ready\.mjs'\);/);assert.match(read('./server.mjs'),/'staff-admin-view\.mjs','photo-ready\.mjs','share-view\.mjs',/);
});
