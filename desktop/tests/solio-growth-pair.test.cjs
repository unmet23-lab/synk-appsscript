'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {create}=require('../src/solio-daily-pair.cjs');
test('QR 하나에 기기 한 대, PC 승인 뒤 한 번만 검토, 상태 변경과 만료 시 폐기',async t=>{
 const address='192.168.4.8',host=address+':1234';
 let handler,clock=Date.now(),guarded=true;
 t.mock.method(Date,'now',()=>clock);
 t.mock.method(require('node:os'),'networkInterfaces',()=>({wifi:[{family:'IPv4',address}]}));
 t.mock.method(require('node:http'),'createServer',(_opts,fn)=>{
  handler=fn;
  return Object.assign(new EventEmitter(),{listen(port,ip,ok){assert.equal(ip,address);ok();},
   setTimeout(){},close(){},closeAllConnections(){},unref(){},address(){return {port:1234};}});
 });
 const qr=require.resolve('../src/solio-daily-qr.cjs'),real=require(qr);
 assert.ok(real('http://'+host+'/#abc').length>20);
 require.cache[qr].exports=url=>new URL(url).hash.slice(1);
 const pair=create();
 t.after(()=>{pair.stop();require.cache[qr].exports=real;});
 const start=()=>pair.start({order:{id:'order-1',version:1,item:'케이크',amount:6000,count:1,expires:clock+360000},
  approved:true,address,revision:'v1',guard(){if(!guarded)throw Error('changed');}});
 async function post(url,key,values={},origin='http://'+host){
  const body=Buffer.from(JSON.stringify(values)),res={writeHead(code){this.code=code;},end(s){this.data=s&&JSON.parse(s);}};
  await handler({method:'POST',url,headers:{host,origin,'x-pair':key,'content-type':'application/json','content-length':body.length},
    socket:{remoteAddress:'192.168.4.2'},async *[Symbol.asyncIterator](){yield body;}},res);
  return res;
 }
 const {ref,grid}=await start();
 assert.equal((await post('/join',grid,{},'http://other')).code,403);
 const {key,pin}=(await post('/join',grid)).data;
 assert.equal((await post('/join',grid)).code,403);
 assert.deepEqual((await post('/open',key)).data,{});
 const choice={decision:'revise',amount:4200,image:''};
 assert.equal((await post('/answer',key,choice)).code,403);
 assert.throws(()=>pair.command({op:'approve',ref,pin},'v2'));
 pair.command({op:'approve',ref,pin},'v1');
 assert.match((await post('/open',key)).data.html,/케이크/);
 assert.equal((await post('/answer',key,choice)).code,200);
 assert.equal((await post('/answer',key,choice)).code,403);
 const {reply}=pair.command({op:'poll',ref},'v1');
 assert.equal(reply.amount,4200);
 assert.equal(pair.command({op:'poll',ref,ack:true},'v1').reply,undefined);
 assert.throws(()=>pair.match({...reply,ref,decision:'approve'},'v1'));
 assert.equal(pair.match({...reply,ref},'v1').nonce,reply.nonce);
 guarded=false;
 assert.throws(()=>pair.match({...reply,ref},'v1'));
 guarded=true;
 const next=await start();
 assert.throws(()=>pair.match({...reply,ref},'v1'));
 await post('/join',next.grid);
 assert.throws(()=>pair.command({op:'approve',ref:next.ref,pin:'000000'},'v1'));
 assert.throws(()=>pair.command({op:'poll',ref:next.ref},'v1'));
 const last=await start();clock+=300001;
 assert.equal((await post('/join',last.grid)).code,403);
});
