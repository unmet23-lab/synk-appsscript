// 개발 서버가 2화 재생에 필요한 파일을 모두 내주고, 강의 원천과 시험은 내주지 않는지(장 261215-LIFE-seoul-drama-ep2-play).
// 서버의 HTTP 함수를 원문 그대로 떼어 실제 폴더 위에서 돌린다(town-static-modules.test.mjs와 같은 방법). 계정과 DB는 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url)),drama=path.resolve(root,'../drama');
const source=fs.readFileSync(path.join(root,'server.mjs'),'utf8'),start=source.indexOf('const server=http.createServer('),end=source.indexOf('\nserver.listen(',start);
const mime=vm.runInNewContext(`(${/const mime=(\{[\s\S]*?\});/.exec(source)[1]})`);

async function serve(t){
 const context={http,fs,path,URL,port:0,publicConfig:{basePath:'/'},home:path.resolve(root,'../synk-world-home'),root,town:path.resolve(root,'../synk-town'),brandOpening:path.resolve(root,'../brand-opening'),atlasOut:null,allowedGames:new Set(),mime,json:(res,status,value)=>{res.writeHead(status);res.end(JSON.stringify(value));}};
 const server=vm.runInNewContext(source.slice(start,end)+'\nserver',context);await new Promise(done=>server.listen(0,'127.0.0.1',done));context.port=server.address().port;t.after(()=>new Promise(done=>server.close(done)));
 return address=>new Promise((resolve,reject)=>{http.get({hostname:'127.0.0.1',port:context.port,path:encodeURI(address)},res=>{const chunks=[];res.on('data',part=>chunks.push(part));res.on('end',()=>resolve({status:res.statusCode,type:res.headers['content-type'],body:Buffer.concat(chunks).toString('utf8')}));}).on('error',reject);});
}

// 재생 사본(drama/pilot/media, 저장소 밖)과 조각의 그림은 이 사본에 없을 수 있다. 없는 파일은 서버가 500으로, 목록에 없는 주소는 403이나 404로 답하므로 그때는 주소가 목록에 있는지만 본다.
const absent=address=>{const media=/^\/drama\/(media\/.+)$/.exec(address);return !!media&&!fs.existsSync(path.join(drama,'pilot',media[1]));};

test('재생기 문서에서 시작해 부르는 모듈, 모양, 글꼴, 강의의 소리와 사진, 지원서 조각의 얼굴과 틀까지 모두 받는다',async t=>{
 const ask=await serve(t),seen=new Set(),waiting=['/drama/','/season1-host.mjs','/season1-store.mjs'],missing=[],pictures=[];
 const call=(from,value)=>{const address=decodeURI(new URL(value,'http://world'+encodeURI(from)).pathname);if(!seen.has(address)){seen.add(address);waiting.push(address);}};
 while(waiting.length){
  const address=waiting.pop(),reply=await ask(address);if(reply.status!==200){if(reply.status!==500||!absent(address))missing.push(`${reply.status} ${address}`);continue;}
  if(address==='/drama/'){assert.match(reply.body,/<html lang="ko" data-drama="world">/);for(const [,value] of reply.body.matchAll(/(?:href|src)="(?!data:|https?:|#)([^"]+)"/g))call(address,value);}
  if(address.endsWith('.css'))for(const [,value] of reply.body.matchAll(/url\(\s*['"]?(?!data:|https?:|#|%23)([^'")]+)/g))call(address,value);
  if(/lesson.*\.json$/.test(address))for(const [,value] of reply.body.matchAll(/"(media\/[^"]+)"/g))call(address,value);
  if(!address.endsWith('.mjs'))continue;
  const code=reply.body.replace(/^\s*(?:\/\/|\/?\*).*$/gm,'');
  for(const [,value] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g))if(value!=='./today/screen.mjs')call(address,value);   // 「오늘」 시범은 WORLD가 열지 않는다
  for(const [,value] of code.matchAll(/\bfetch\(\s*'([^']+\.json)'/g))call('/drama/',value);   // fetch의 주소는 문서에서 잰다
  for(const [,value] of code.matchAll(/\bnew URL\(\s*['"`](\.{1,2}\/[^'"`]+)['"`]\s*,\s*import\.meta\.url/g)){
   if(!value.includes('${')){call(address,value);continue;}
   const folder=value.slice(0,value.lastIndexOf('/')+1),place=path.join(drama,'s1/화면조각',folder);pictures.push(folder);const names=fs.existsSync(place)?fs.readdirSync(place):[];assert.ok(names.length>0,`${folder}에 그림이 없다`);for(const name of names)call(address,folder+name);   // 누구의 얼굴인지는 실행 중에 정해진다
  }
 }
 assert.deepEqual(missing,[]);
 for(const address of ['/drama/story/screen.mjs','/drama/story/story.css','/drama/world-lesson-s1e02.json','/drama/world-lesson-s1e03.json','/drama/world-lesson.json','/s1/화면조각/지원서.mjs','/s1/화면조각/공통.mjs','/s1/화면조각/조각.css','/s1/진도기록.mjs','/synk-world-app/drama-lines.mjs'])assert.ok(seen.has(address),address);
 assert.deepEqual(pictures.sort(),['./객석/','./얼굴/','./틀/']);assert.ok([...seen].filter(address=>address.startsWith('/drama/media/ep02-')).length>20);
 for(const address of ['/s1/화면조각/얼굴/F12.webp','/s1/화면조각/틀/rivet.webp','/s1/화면조각/객석/객석.webp','/s1/화면조각/객석/빛.webp','/s1/화면조각/객석/심.webp'])assert.ok([200,500].includes((await ask(address)).status),address);
});
test('대본, 강의 원천, 녹음 목록, 가짜 통로, 시험, 문서와 폴더 밖은 내주지 않는다',async t=>{
 const ask=await serve(t);
 for(const name of ['content.mjs','_src/content-ep02.mjs','content-ep02-mn.mjs','story/recordings-ep02.mjs','_src/content-ep03.mjs','content-ep03-mn.mjs','story/recordings-ep03.mjs','story/fake-host.mjs','story/qa/stage.mjs','story/qa/shots.mjs','story/flow.test.mjs','README.md','media-list.json']){assert.ok(fs.existsSync(path.join(drama,'pilot',name)),name);assert.notEqual((await ask('/drama/'+name)).status,200,name);}
 for(const name of ['ep02.mjs','ep03.mjs','화면조각/본보기기록.mjs','화면조각/시험쪽.html','소리/ep02-imo.json']){assert.ok(fs.existsSync(path.join(drama,'s1',name)),name);for(const base of ['/s1/','/drama/s1/'])assert.notEqual((await ask(base+name)).status,200,base+name);}
 for(const address of ['/s1/화면조각/..%5c..%5cep02.mjs','/drama/story/..%2f..%2fs1/ep02.mjs'])assert.notEqual((await ask(address)).status,200,address);
});
