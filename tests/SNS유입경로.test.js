'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {source,observers}=require('../tools/SNS전환/관측.cjs');
const {tags,ads,files,build,relist,notice,decorate}=require('../tools/SNS전환/공개본.cjs');
const pair=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:2048});
const form={action:'https://example.test/',record:'row',publicKey:pair.publicKey.export({format:'jwk'})};
function setup(){
 const data=new Map(),rows=[];
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const win={sessionStorage:storage,localStorage:storage,location:{href:'https://synk.im/?from=p-lab-youtube'},document:{},navigator:{},crypto:webcrypto,
   fetch:async(_,o)=>{assert.equal(o.credentials,'omit');rows.push(JSON.parse(o.body.get('row')))}};
 const get=(mode='read',at)=>source(win,tags,mode,at);
 get('land');
 return {win,get,rows,o:observers(win,get,form)};
}
test('52계정 양쪽 경로와 두 약칭. 만료, 직접 덮어쓰기와 시험 제외',()=>{
 const {get,win}=setup();
 assert.equal(new Set(tags).size,106);
 for(const tag of tags){win.location.href='https://synk.im/?from='+tag;assert.equal(get('land',1),tag)}
 assert.equal(get('read',86400001),'');
 for(const from of ['qa','self','launch-check','unrecognized','x'.repeat(55)]){
   win.location.href='https://synk.im/?from=lab-youtube';get('land');
   win.location.href='https://synk.im/?from='+from;assert.equal(get('land'),'');
 }
 for(const [field,value] of [['webdriver',true],['globalPrivacyControl',true],['userAgent','Googlebot']]){
   const q=setup();q.win.navigator[field]=value;assert.equal(q.get(),'');
 }
 win.location.href='https://example.test/?from=lab-youtube';assert.equal(get('land'),'');
});
test('인증한 같은 신규 계정만, 이메일 본문이나 사용자 정보 전송 없음',async()=>{
 const {o,rows}=setup(),now=Date.now(),iso=new Date(now).toISOString();
 let user={id:'user-private',created_at:iso,identities:[{provider:'email'}]};
 const done={...user,email_confirmed_at:iso};
 o.email({data:{user}},now);
 await o.verified(user);await o.verified({...done,id:'other'});assert.equal(rows.length,0);
 await o.verified(done);await o.verified(done);assert.equal(rows.length,1);
 assert.deepEqual(Object.keys(rows[0]),['판','경로','종류','증거']);assert(!JSON.stringify(rows).includes('private'));
 const p=setup();p.o.email({data:{user}},now+400000);await p.o.verified(done);assert.equal(p.rows.length,0);
 for(const drift of [-10000,10000]){
   const q=setup(),u={...user,created_at:new Date(now+drift).toISOString()};
   q.o.email({data:{user:u}},now);await q.o.verified({...u,email_confirmed_at:iso});assert.equal(q.rows.length,1);
 }
});
test('기존 로그인과 재시도, 저장 제한, 주문 접수만 구분',async()=>{
 const {o,win,rows}=setup(),good={ok:true,account:{status:'active'},registration:{version:'google-registration-1'}};
 await o.google({ok:true});assert.equal(rows.length,0);await o.google(good);await o.google(good);
 const r={orderId:'SYNK-261219-ABCDEF',createdAt:new Date().toISOString(),email:'not-sent'};
 await o.order(r);await o.order(r);
 assert.deepEqual(rows.map(x=>x.종류),['signup','order']);
 const result=require('node:crypto').privateDecrypt({key:pair.privateKey,oaepHash:'sha256'},Buffer.from(rows[1].증거,'base64'));
 assert.match(result.toString(),/^[a-f0-9]{64}\|p-lab-youtube$/);
 assert(!JSON.stringify(rows).includes('ABCDEF'));assert(!JSON.stringify(rows).includes('not-sent'));
 win.sessionStorage=null;await o.google(good);await o.order(r);assert.equal(rows.length,2);
});
const mock=Object.fromEntries(files.map((f,i)=>[f,[
 "export function counting(win, doc = {}){return true}; const FORM={action: 'https://docs.google.com/forms/d/e/ABC/formResponse', record: 'entry.1246660192'}",
 'function rememberEmail(result,startedAt){remembering=0}async function confirmedUser(user){if(running)return}async function googleCompleted(result){try{}catch{}}',
 'async function checkout(){const order = (json && json.order) || {}; const made = parseOrderResponse(await deps.client.createOrder(body));}',
 'const a={from: fromKey(location.search),}', 'const a={from: fromKey(win.location.search),}', 'const a={from: fromKey(location.search),}',"hid('entry.1372278933', sum)"
 ][i]]));
mock[notice]='<p id="site-visits"></p><p id="site-visits-en"></p>';
test('공개 자산과 안내의 삽입점 검증. 중복 변경 거부와 결과 문법 확인',()=>{
 const built=build(mock,form.publicKey);
 for(const name of files)require('node:child_process').execFileSync(process.execPath,['--input-type=module','--check'],{input:built[name]});
 assert.throws(()=>build(built,form.publicKey),/이미 적용/);
 assert.throws(()=>build({...mock,[files[1]]:''},form.publicKey),/확인 필요/);
 assert.throws(()=>build({...mock,[files[0]]:''},form.publicKey),/집계 대상/);
});
// 지은 방문 기록을 가짜 창에서 그대로 돌려, 그 쪽의 문의 링크에 무엇이 적히는지 본다. tab은 같은 탭의 저장소다.
function formNote(js,href,tab){
 const a={href:'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/viewform'};
 const storage={getItem:k=>tab.get(k),setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)};
 const document={querySelectorAll:()=>[a],addEventListener(){}};
 new Function('window','document',js.replace('export ',''))({document,navigator:{},location:{href},sessionStorage:storage,localStorage:storage},document);
 return new URL(a.href).searchParams.get('entry.1372278933');
}
test('집행 키트의 광고 주소로 들어오면 같은 탭의 문의 양식에 광고 이름이 남는다',()=>{
 const kit=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/마케팅/출시집행키트_20261223/README.md'),'utf8');
 const links=[...kit.matchAll(/`(https:\/\/synk\.im\/[^`]*[?&]from=([a-z0-9-]+)[^`]*)`/g)],js=build(mock,form.publicKey)[files[0]];
 assert.equal(links.length,8);
 for(const [,href,ad] of links){
  const tab=new Map();
  assert.equal(formNote(js,href,tab),'[SYNK SNS '+ad+']\n');
  assert.equal(formNote(js,'https://synk.im/',tab),'[SYNK SNS '+ad+']\n','다음에 연 쪽에서도 남는다');
 }
 assert.deepEqual(links.map(x=>x[2]).sort(),[...ads].sort());
 assert(!ads.some(ad=>tags.includes(ad)),'계정 이름과 따로 둔다');
 assert.equal(formNote(js,'https://synk.im/studio/?from=ig-ad-unknown',new Map()),null);
});
test('이미 올라간 판은 이름 목록만 새로 적고 다른 글자는 그대로 둔다',()=>{
 const built=build(mock,form.publicKey),list=JSON.stringify([...tags,...ads]);
 for(const f of files)for(const eol of ['\n','\r\n']){
  const now=built[f].replace(/\r?\n/g,eol),old=now.replace(list,JSON.stringify(tags));
  assert(old!==now&&relist(f,old)===now,f);assert(relist(f,now)===now,f);
 }
 assert.throws(()=>relist(files[0],mock[files[0]]),/확인 필요/);
 assert.throws(()=>relist(files[0],built[files[0]].replace('"lab-youtube"','"someone-new"')),/빠지는 이름/);
});
test('공식 문의 양식의 기존 문구만 보존하고 다른 양식은 건드리지 않는다',()=>{
 const a={href:'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/viewform?entry.1372278933=hello'},b={href:'https://other.test/'};
 const doc={querySelectorAll:()=>[a,b],addEventListener(){}};
 decorate({document:doc},'lab-youtube');decorate({document:doc},'lab-youtube');
 assert.equal(new URL(a.href).searchParams.get('entry.1372278933'),'hello\n[SYNK SNS lab-youtube]\n');assert.equal(b.href,'https://other.test/');
});
