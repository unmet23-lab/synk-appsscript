'use strict';
/* 저녁달(2026-12-25): 하루 기록과 답장, 새벽 네 시의 하루, 계정 바뀜, 마이크 허락, 받아쓰기, 자료 지우기. 이름은 모두 지어낸 것이다 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMoon,wavOf}=require('../src/solio-moon.cjs');
const {owned}=require('../src/solio-agenda-store.cjs');
const {moonMicAllowed}=require('../src/security.cjs');
const zone='Asia/Seoul',at=(d,t)=>Date.parse(`${d}T${t}:00+09:00`),ID='11111111-1111-4111-8111-111111111111';
const safeStorage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(Buffer.from(v).map(b=>b^90)),decryptString:v=>Buffer.from(v.map(b=>b^90)).toString()};
function seat(t,{stt=null}={}){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'synk-moon-'));t.after(()=>fs.rmSync(userData,{recursive:true,force:true}));
  let time=at('2026-12-22','19:30'),who='alice';
  const moon=createMoon({userData,safeStorage,zone,stt,now:()=>time,getAuthState:()=>who?{signedIn:true,account:{synk_user_id:who},sessionGeneration:1}:{signedIn:false}});
  const run=(action,v={})=>moon.invoke({action,compartment:'company',...v});
  return {moon,run,userData,to:(d,h)=>{time=at(d,h);},as:id=>{who=id;moon.accountChanged();}};
}
const letter={id:ID,who:'다온상점',note:'단가는 깎아 달라 하고',asked:null,moved:true,guess:false};
test('저녁에 한 말과 답장이 남고, 다음 날 아침에 한 번만 나온다',async t=>{
  const f=seat(t);
  assert.deepEqual((await f.run('open')).days,[]);
  const w=await f.run('write',{day:'2026-12-22',say:'오늘 힘들었다.',letters:[letter]});
  assert.equal(w.ok,true);assert.deepEqual(w.days,[['2026-12-22','오늘 힘들었다.']]);assert.deepEqual(w.letters,[],'그날 저녁에는 아직 답장이 나오지 않는다');
  assert.deepEqual((await f.run('open')).tonight,[{...letter,done:false}],'같은 저녁에 다시 열면 앞서 맡긴 답장을 이어 쥔다');
  f.to('2026-12-23','03:50');assert.equal((await f.run('open')).today,'2026-12-22','새벽 네 시까지는 그날이다');
  f.to('2026-12-23','08:00');
  const m=await f.run('open');assert.equal(m.today,'2026-12-23');assert.deepEqual(m.letters,[{...letter,day:'2026-12-22',n:0}]);
  assert.deepEqual((await f.run('answered',{day:'2026-12-22',n:0})).letters,[]);assert.deepEqual((await f.run('open')).letters,[]);
  assert.equal((await f.run('answered',{day:'2026-12-22',n:4})).code,'STALE');
});
test('나흘이 지난 답장은 다시 꺼내지 않는다',async t=>{
  const f=seat(t);await f.run('write',{day:'2026-12-22',say:'말',letters:[letter]});
  f.to('2026-12-25','08:00');assert.equal((await f.run('open')).letters.length,1);
  f.to('2026-12-26','08:00');assert.equal((await f.run('open')).letters.length,0);
});
test('지난 날은 고쳐 쓰지 못하고, 틀린 값은 받지 않는다',async t=>{
  const f=seat(t);
  assert.equal((await f.run('write',{day:'2026-12-21',say:'어제'})).code,'STALE');
  for(const v of [{day:'2026-12-22',say:7},{day:'2026-12-22',say:'말',letters:'x'},{day:'2026-12-22',say:'말',letters:[{...letter,id:'../x'}]},{day:'2026-12-22',say:'말',letters:[{...letter,asked:9999}]},{day:'2026-12-22',say:'말',letters:Array(21).fill(letter)}])assert.equal((await f.run('write',v)).code,'VALUE');
  assert.equal((await f.run('write',{day:'2026-12-22',say:'가'.repeat(12001)})).code,'LONG','긴 글은 비밀번호와 다른 까닭으로 물린다');
  assert.equal((await f.run('constructor')).code,'VALUE');assert.equal((await f.moon.invoke(null)).code,'VALUE');
  assert.deepEqual((await f.run('open')).days,[]);
  await f.run('write',{day:'2026-12-22',say:'말'});assert.deepEqual((await f.run('write',{day:'2026-12-22',say:''})).days,[],'빈 글은 그날을 비운다');
});
test('기록은 암호화되어 회원마다 따로 있고, 로그아웃하면 열리지 않는다',async t=>{
  const f=seat(t);await f.run('write',{day:'2026-12-22',say:'앨리스의 하루'});
  const all=fs.readdirSync(f.userData,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>fs.readFileSync(path.join(e.parentPath,e.name)).toString('utf8')).join('');
  assert.ok(all.length);assert.ok(!all.includes('앨리스의 하루'));
  f.as('bob');assert.deepEqual((await f.run('open')).days,[]);
  f.as('');assert.equal((await f.run('open')).code,'AUTH_CHANGED');
  f.as('alice');assert.equal((await f.run('open')).days.length,1);
});
test('저녁달의 파일은 치프 자료를 지울 때 함께 지우는 파일에 든다',async t=>{
  const f=seat(t);await f.run('write',{day:'2026-12-22',say:'말'});
  const files=fs.readdirSync(f.userData,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>e.name);
  assert.equal(files.length,1);assert.ok(owned(files[0]),files[0]);
});
test('마이크는 달을 건드린 직후 잠깐, 앱의 첫 화면이 소리만 청할 때 열린다',async t=>{
  const f=seat(t,{stt:{ready:async()=>true,dictate:async()=>'말'}});
  assert.equal(f.moon.armed(),false);await f.run('arm');assert.equal(f.moon.armed(),true);
  f.to('2026-12-22','19:31');assert.equal(f.moon.armed(),false,'시간이 지나면 닫힌다');
  await f.run('arm');f.as('bob');assert.equal(f.moon.armed(),false,'계정이 바뀌면 닫힌다');
  const ok={clientId:'platform',permission:'media',url:'synk-desktop://platform/index.html',isMainFrame:true,media:['audio'],armed:true};
  assert.equal(moonMicAllowed(ok),true);
  for(const v of [{armed:false},{media:['audio','video']},{media:['video']},{media:[]},{isMainFrame:false},{url:'https://example.com/'},{clientId:'pulse'},{permission:'geolocation'}])assert.equal(moonMicAllowed({...ok,...v}),false,JSON.stringify(v));
  assert.equal(moonMicAllowed(),false);
});
test('받아쓰기 파일이 없는 PC에서는 귀를 열지 않는다',async t=>{
  const f=seat(t);assert.equal((await f.run('open')).mic,false);assert.equal((await f.run('arm')).code,'VOICE_SETUP');assert.equal((await f.run('hear',{pcm:new ArrayBuffer(64000)})).code,'VOICE_SETUP');
});
test('들은 소리를 받아 적고, 처음에는 준비한 만큼을 알려 준다',async t=>{
  let go,wav;const gate=new Promise(r=>{go=r;});
  const f=seat(t,{stt:{ready:async({onGet})=>{onGet(42);await gate;return true;},dictate:async b=>{wav=b;return ' 오늘은\n 잘 됐다 ';}}});
  const pcm=new Int16Array(16000).fill(9).buffer,p=f.run('hear',{pcm});await new Promise(setImmediate);
  assert.deepEqual(await f.run('ear'),{ok:true,state:'getting',percent:42});assert.equal((await f.run('hear',{pcm})).code,'VOICE_BUSY');
  go();assert.deepEqual(await p,{ok:true,text:'오늘은 잘 됐다'});assert.equal(wav.length,44+32000);assert.equal(wav.toString('latin1',0,4),'RIFF');assert.equal(wav.readUInt32LE(24),16000);assert.equal(wav.readUInt32LE(40),32000);
  assert.equal((await f.run('ear')).state,'idle');assert.equal((await f.run('hear',{pcm:new ArrayBuffer(900)})).code,'VOICE_EMPTY');assert.equal((await f.run('hear',{pcm:'x'})).code,'VALUE');
});
test('듣는 중에 그만두거나 계정이 바뀌면 받아 적은 글을 내놓지 않는다',async t=>{
  for(const cut of [f=>f.run('hush'),f=>f.as('bob')]){
    let go;const gate=new Promise(r=>{go=r;}),f=seat(t,{stt:{ready:async()=>true,dictate:async()=>{await gate;return '비밀 이야기';}}});
    const p=f.run('hear',{pcm:new ArrayBuffer(64000)});await new Promise(setImmediate);await cut(f);go();assert.equal((await p).code,'VOICE_CANCELLED');
  }
});
test('받아쓰기가 안 될 때의 까닭을 가려 준다',async t=>{
  for(const [why,code] of [['offline','VOICE_OFFLINE'],['space','VOICE_SPACE'],['corrupt','VOICE_SETUP']]){const f=seat(t,{stt:{ready:async()=>({ok:false,why}),dictate:async()=>''}});assert.equal((await f.run('hear',{pcm:new ArrayBuffer(64000)})).code,code);}
  const quiet=seat(t,{stt:{ready:async()=>true,dictate:async()=>' ... '}});assert.equal((await quiet.run('hear',{pcm:new ArrayBuffer(64000)})).code,'VOICE_EMPTY');
  const broken=seat(t,{stt:{ready:async()=>true,dictate:async()=>{throw Object.assign(Error('x'),{code:'STT_FAILED'});}}});assert.equal((await broken.run('hear',{pcm:new ArrayBuffer(64000)})).code,'VOICE_SETUP');
  assert.equal(wavOf(Buffer.alloc(2)).length,46);
});
test('화면과 본체 사이의 다리도 하루의 긴 말을 본체와 같은 길이까지 넘긴다',async t=>{
  const f=seat(t);let bridge;const ipcRenderer={on(){},send(){},removeListener(){},invoke:async(ch,v)=>ch==='synk:solio-chief-moon'?f.moon.invoke(v):null};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../src/preload.cjs'),'utf8'),{process:{argv:[]},require:()=>({ipcRenderer,webUtils:{},contextBridge:{exposeInMainWorld(k,v){if(k==='synkDesktop')bridge=v.solioMoon;}}})});
  const code=async n=>{const r=await bridge.write({day:'2026-12-22',say:'말'.repeat(n),letters:[]});return r.ok?'저장':r.code;};
  assert.equal(await code(4001),'저장');assert.equal(await code(12000),'저장');assert.equal(await code(12001),'LONG');
});
