import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayHost} from './account-host.mjs';
import {emptyPlayState,validatePlayRecords,validatePlayChanges} from './play-data.mjs';
import {buyItem,awardMiniGame} from '../korean-racing/garage-core.js';
import {emptyProgress,meet} from '../hangul-stage/core.mjs';
const key='synk.word-magic.progress.v1';
const clone=x=>structuredClone(x);
function storage(){const map=new Map();return {map,get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};}
function server(){const accounts=new Map();let loseAck=false,delay=null;return {accounts,lose(){loseAck=true;},delay(fn){delay=fn;},client(owner){const row=()=>{if(!accounts.has(owner))accounts.set(owner,{revision:0,state:emptyPlayState(),receipts:new Map()});return accounts.get(owner);};const envelope=()=>({ok:true,scope:'synk-play',accountId:owner,revision:row().revision,state:clone(row().state)});return {load:async()=>{if(delay)await delay();return envelope();},mutate:async body=>{
  const r=row();if(r.receipts.has(body.id))return {...envelope(),result:clone(r.receipts.get(body.id)),duplicate:true};let result;
  if(body.action==='wallet'){const method={buyItem,awardMiniGame}[body.method];result=method(r.state.wallet,...body.args);r.state.wallet=result.state;}
  if(body.action==='progress'){for(const c of body.changes)if((r.state.records[c.key]??null)!==c.previous)throw Object.assign(Error('conflict'),{code:'REVISION_CONFLICT'});for(const c of body.changes){if(c.value===null)delete r.state.records[c.key];else r.state.records[c.key]=c.value;}}
  if(body.action==='import'){if(r.revision!==0)throw Object.assign(Error('already'),{code:'IMPORT_CONFLICT'});r.state={...clone(body.state),imported:true};}
  r.revision++;r.receipts.set(body.id,clone(result));if(loseAck){loseAck=false;throw Error('network acknowledgement lost');}return {...envelope(),result};
}};}};}
const make=(remote,owner='a',local=storage(),extra={})=>createWorldPlayHost({accountId:owner,client:remote.client(owner),guard(){},storage:local,...extra});

test('a fresh device restores progress, wallet purchases and equipment from the account',async()=>{
  const remote=server(),a=make(remote),b=make(remote);await a.ready();
  a.storage().setItem(key,JSON.stringify({version:1,completed:['first']}));await a.flush();
  await a.wallet('awardMiniGame',[{game:'word-magic',total:3,correct:3,completed:true,roundId:'first'}]);
  assert.equal((await a.wallet('buyItem',['magic-toys-picnic'])).ok,true);await b.ready();
  assert.equal(b.storage().getItem(key),a.storage().getItem(key));assert.deepEqual(b.snapshot().state.wallet,a.snapshot().state.wallet);assert.equal(b.snapshot().state.wallet.coins,5);
  a.stop();b.stop();
});
test('lost acknowledgement replays one id without paying or spending twice',async()=>{
  const remote=server(),local=storage(),a=make(remote,'a',local);await a.ready();remote.lose();
  await assert.rejects(a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'once'}]));assert.equal(a.status().pending,1);
  a.stop();const restored=make(remote,'a',local);await restored.ready();assert.equal(restored.snapshot().state.wallet.coins,25);assert.equal(restored.status().pending,0);restored.stop();
});
test('two devices conflicting on the same progress preserve both until explicit choice',async()=>{
  const remote=server(),a=make(remote),b=make(remote);await Promise.all([a.ready(),b.ready()]);
  a.storage().setItem(key,'{"last":1}');await a.flush();b.storage().setItem(key,'{"last":2}');await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});
  assert.equal(b.storage().getItem(key),'{"last":2}');assert.equal(remote.accounts.get('a').state.records[key],'{"last":1}');
  await b.resolve('local');await a.retry();assert.equal(a.storage().getItem(key),'{"last":2}');a.stop();b.stop();
});
test('two devices saving the same value leave nothing to choose: the late draft has arrived, and drafts made after it still send',async t=>{
  const remote=server(),local=storage(),a=make(remote),b=make(remote,'a',local);t.after(()=>{a.stop();b.stop();});await Promise.all([a.ready(),b.ready()]);
  const saved=()=>remote.accounts.get('a').state.records[key],backups=()=>[...local.map.keys()].filter(k=>k.includes(':recovery:')).length,game=b.storage();assert.equal(game.getItem(key),null);
  a.storage().setItem(key,'{"last":1}');await a.flush();game.setItem(key,'{"last":1}');await b.flush();
  assert.equal(b.status().phase,'synced');assert.equal(b.status().pending,0);assert.deepEqual(b.conflicts(),[]);assert.equal(b.choosing(),false);assert.equal(backups(),0);assert.equal(remote.accounts.get('a').revision,1,'the account is not written again');
  // The open game goes on from that value, and a draft waiting behind an arrived one is sent as usual
  game.setItem(key,'{"last":2}');await b.flush();assert.equal(saved(),'{"last":2}');
  await a.retry();const other=a.storage();other.getItem(key);other.setItem(key,'{"last":3}');await a.flush();game.setItem(key,'{"last":3}');game.setItem(key,'{"last":4}');await b.flush();
  assert.equal(saved(),'{"last":4}');assert.equal(b.status().phase,'synced');
  // The same removal on both devices is one removal
  await a.retry();other.getItem(key);other.removeItem(key);await a.flush();game.removeItem(key);await b.flush();assert.equal(saved(),undefined);assert.equal(b.status().phase,'synced');
});
test('a refused draft is dropped only after the account value was read and is the same to the letter',async t=>{
  const remote=server(),local=storage(),base=remote.client('a'),a=make(remote);let down=false,loads=0;
  const client={...base,load:async()=>{loads++;if(down)throw Object.assign(Error('offline'),{code:'NETWORK'});return base.load();}},b=make(remote,'a',local,{client});t.after(()=>{a.stop();b.stop();});await a.ready();await b.ready();
  const drafts=()=>[...local.map].filter(([k])=>k.includes(':pending:')).map(([,value])=>JSON.parse(value).body.changes[0].value);
  // The account value could not be read after the refusal: the draft stays, as with any refused draft
  a.storage().setItem(key,'{"last":1}');await a.flush();b.storage().setItem(key,'{"last":1}');down=true;await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});
  assert.equal(b.status().phase,'conflict');assert.deepEqual(drafts(),['{"last":1}']);
  // A device left with such a draft opens synced without a choice
  down=false;b.stop();const again=make(remote,'a',local,{client});t.after(()=>again.stop());assert.equal((await again.ready()).phase,'synced');assert.deepEqual(drafts(),[]);
  // The same content in other letters is a real conflict: the draft stays until the person chooses, and this host keeps the record and revision it had
  await a.retry();const other=a.storage(),game=again.storage();other.getItem(key);game.getItem(key);other.setItem(key,'{"last":2,"by":"a"}');await a.flush();game.setItem(key,'{"by":"a","last":2}');loads=0;const {revision}=again.status();
  await assert.rejects(again.flush(),{code:'REVISION_CONFLICT'});assert.equal(loads,1);assert.equal(again.status().phase,'conflict');assert.equal(again.status().revision,revision);assert.deepEqual(drafts(),['{"by":"a","last":2}']);
  await again.resolve('local');assert.equal(remote.accounts.get('a').state.records[key],'{"by":"a","last":2}');
});
test('reading the account after a refusal never drops a draft for another account, an ended login or an unreadable answer',async t=>{
  const fail=code=>{throw Object.assign(Error(code),{code});};
  const cases=[
    ['another account answers',{code:'PLAY_ACCOUNT_MISMATCH',phase:'stopped'},at=>at.remote.client('b').load()],
    ['the login ends while the read is cut off',{code:'ACCOUNT_CHANGED',phase:'stopped'},async at=>{at.ended=true;fail('NETWORK');}],
    // The host has already seen the same value when the login ends, one step before the draft would go
    ['the login ends right after the same value arrived',{code:'PLAY_SESSION_ENDED',phase:'stopped'},at=>{let send;const held=new Promise(resolve=>{send=resolve;});void at.read().then(value=>{held.then(()=>at.host.stop());send(value);});return held;}],
    ['the same value comes in an unreadable state',{code:'REVISION_CONFLICT',phase:'conflict'},async at=>{const value=await at.read();return {...value,state:{...value.state,wallet:null}};}]
  ];
  for(const [name,{code,phase},load] of cases)await t.test(name,async()=>{
    const remote=server(),local=storage(),base=remote.client('a'),a=make(remote),at={remote,ended:false,bend:null,read:()=>base.load()};
    at.host=make(remote,'a',local,{guard(){if(at.ended)fail('ACCOUNT_CHANGED');},client:{...base,load:()=>at.bend?at.bend(at):base.load()}});await a.ready();await at.host.ready();
    a.storage().setItem(key,'{"last":1}');await a.flush();at.host.storage().setItem(key,'{"last":1}');at.bend=load;
    await assert.rejects(at.host.flush(),{code});assert.equal(at.host.status().phase,phase);
    assert.deepEqual([...local.map].filter(([k])=>k.includes(':pending:')).map(([,value])=>JSON.parse(value).body.changes[0].value),['{"last":1}']);a.stop();at.host.stop();
  });
});
test('favorite removal survives a fresh device and unrelated records survive CAS',async()=>{
  const remote=server(),a=make(remote),fav='SYNK_SHIP_STARBOOK_V1:kept:'+'a'.repeat(32);await a.ready();a.storage().setItem(fav,'{"record":true}');a.storage().setItem(key,'{"last":1}');await a.flush();
  const b=make(remote);await b.ready();b.storage().removeItem(fav);await b.flush();const c=make(remote);await c.ready();assert.equal(c.storage().getItem(fav),null);assert.equal(c.storage().getItem(key),'{"last":1}');[a,b,c].forEach(x=>x.stop());
});
test('logout invalidates old references and pending records never enter a different account',async()=>{
  const remote=server(),local=storage(),a=make(remote,'a',local);await a.ready();const ref=a.storage();ref.setItem(key,'{"last":1}');a.stop();assert.throws(()=>ref.setItem(key,'{}'));
  const b=make(remote,'b',local);await b.ready();assert.equal(b.storage().getItem(key),null);assert.equal(b.status().pending,0);b.stop();
  const a2=make(remote,'a',local);await a2.ready();assert.equal(a2.storage().getItem(key),'{"last":1}');a2.stop();
});
test('guest data is never imported without the explicit import command',async()=>{
  const remote=server(),local=storage();local.setItem(key,'{"last":3}');const a=make(remote,'a',local);await a.ready();assert.equal(a.storage().getItem(key),null);assert.equal(a.status().canImport,true);
  await a.importLegacy();assert.equal(a.storage().getItem(key),'{"last":3}');assert.equal(local.getItem(key),'{"last":3}');assert.equal(a.status().canImport,false);await assert.rejects(a.importLegacy());a.stop();
});
test('late responses after logout cannot restore an ended account',async()=>{
  const remote=server();let release;remote.delay(()=>new Promise(r=>{release=r;}));const a=make(remote);const promise=a.ready();a.stop();release();await assert.rejects(promise);assert.equal(a.status().phase,'stopped');
});
test('the save contract excludes credentials, unknown keys and oversized values',()=>{
  assert.throws(()=>validatePlayRecords({'synk.oauth.session.world':'{}'}));assert.throws(()=>validatePlayRecords({[key]:'{"access_token":"secret"}'}));assert.throws(()=>validatePlayRecords({[key]:JSON.stringify('a'.repeat(600000))}));assert.throws(()=>validatePlayChanges([{key,previous:null,value:null},{key,previous:null,value:'{}'}]));
});
test('a choice folds what only the other side holds into the chosen value in one write; a throw applies nothing and an open game keeps the chosen value as its base',async t=>{
 const remote=server(),local=storage(),a=make(remote),b=make(remote,'a',local);t.after(()=>{a.stop();b.stop();});await a.ready();await b.ready();
 const stale=b.storage(),saved=()=>remote.accounts.get('a').state.records[key],backups=()=>[...local.map.keys()].filter(k=>k.includes(':recovery:')).length;stale.getItem(key);
 a.storage().setItem(key,'{"a":1}');await a.flush();stale.setItem(key,'{"b":1}');await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});
 // A throw applies nothing: the draft, the conflict and the account stay, and no backup is written
 await assert.rejects(b.resolve('local',{combine(){throw Error('fold failed');}}),/fold failed/);
 assert.equal(b.status().phase,'conflict');assert.equal(b.status().pending,1);assert.equal(backups(),0);assert.equal(saved(),'{"a":1}');
 const calls=[];let stored=0;
 await b.resolve('local',{combine(k,chosen,other){calls.push([k,chosen,other]);return JSON.stringify({...JSON.parse(chosen),...JSON.parse(other)});},stored(){stored++;assert.equal(saved(),'{"a":1}','stored runs once the folded value is in the outbox, before it is sent');}});
 assert.deepEqual(calls,[[key,'{"b":1}','{"a":1}']]);assert.equal(stored,1);assert.equal(backups(),1);assert.equal(saved(),'{"b":1,"a":1}');
 // The open game saw the replaced draft. Its base is the value chosen, not the folded one, so a write that never read the folded value meets the CAS
 stale.setItem(key,'{"b":2}');await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});assert.equal(saved(),'{"b":1,"a":1}');
 // A game that reads again writes on top of the folded value
 await b.resolve('remote');const fresh=b.storage();assert.equal(fresh.getItem(key),'{"b":1,"a":1}');fresh.setItem(key,'{"b":3,"a":1}');await b.flush();assert.equal(saved(),'{"b":3,"a":1}');
});
test('a choice that replaces a drama life draft must fold; a plain choice is refused and applies nothing, other records choose as before',async t=>{
 const life='synk.life-korean.progress.v1',remote=server(),local=storage(),a=make(remote),b=make(remote,'a',local);t.after(()=>{a.stop();b.stop();});await a.ready();await b.ready();
 const stale=b.storage();stale.getItem(life);stale.getItem(key);
 a.storage().setItem(life,'{"a":1}');a.storage().setItem(key,'{"a":1}');await a.flush();stale.setItem(life,'{"b":1}');stale.setItem(key,'{"b":1}');await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});
 await assert.rejects(b.resolve('local'),{code:'PLAY_CHOICE_IN_WORLD'});
 assert.equal(b.status().phase,'conflict');assert.equal(b.status().pending,2,'both drafts stay');assert.equal([...local.map.keys()].filter(k=>k.includes(':recovery:')).length,0);
 assert.equal(remote.accounts.get('a').state.records[life],'{"a":1}');
 await b.resolve('local',{combine:(k,chosen)=>chosen});assert.equal(remote.accounts.get('a').state.records[life],'{"b":1}');assert.equal(remote.accounts.get('a').state.records[key],'{"b":1}');
 // Other records keep the plain choice
 const fresh=b.storage();fresh.getItem(key);a.storage().getItem(key);await a.retry();a.storage().setItem(key,'{"a":2}');await a.flush();fresh.setItem(key,'{"b":2}');await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});
 await b.resolve('remote');assert.equal(remote.accounts.get('a').state.records[key],'{"a":2}');
});
test('an open game cannot silently overwrite remote progress after a foreground refresh',async()=>{
 const remote=server(),a=make(remote),b=make(remote);await a.ready();await b.ready();const openGame=b.storage();assert.equal(openGame.getItem(key),null);
 a.storage().setItem(key,'{"last":4}');await a.flush();await b.retry();
 openGame.setItem(key,'{"last":1}');await assert.rejects(b.flush(),{code:'REVISION_CONFLICT'});assert.equal(remote.accounts.get('a').state.records[key],'{"last":4}');a.stop();b.stop();
});
test('outbox storage failure cannot claim account save or dispatch a purchase',async()=>{
 const remote=server(),local=storage(),a=make(remote,'a',local);await a.ready();local.setItem=()=>{throw Error('quota');};
 assert.throws(()=>a.storage().setItem(key,'{}'));assert.equal(a.status().code,'PLAY_STORAGE_UNAVAILABLE');await assert.rejects(a.wallet('buyItem',['magic-toys-picnic']));assert.equal(remote.accounts.get('a').revision,0);a.stop();
});

test('an import racing another device cannot replace account data or block future saves',async()=>{
 const remote=server(),local=storage();local.setItem(key,'{"last":2}');const a=make(remote,'a',local),b=make(remote);await a.ready();await b.ready();
 b.storage().setItem(key,'{"last":5}');await b.flush();await assert.rejects(a.importLegacy(),{code:'IMPORT_CONFLICT'});assert.equal(a.status().phase,'conflict');
 await assert.rejects(a.resolve('local'),{code:'IMPORT_CONFLICT'});await a.resolve('remote');assert.equal(a.status().pending,0);assert.equal(a.storage().getItem(key),'{"last":5}');assert.equal(local.getItem(key),'{"last":2}');
 a.storage().setItem(key,'{"last":6}');await a.flush();assert.equal(remote.accounts.get('a').state.records[key],'{"last":6}');assert.ok([...local.map.keys()].some(k=>k.includes(':recovery:')));a.stop();b.stop();
});

for(const code of ['NETWORK','SESSION_REVOKED','AUTH_SESSION_MISSING'])test(`a failed latest-state read reports ${code} and does not remain saved`,async t=>{
 const remote=server(),base=remote.client('a');let failing=false;
 const a=make(remote,'a',storage(),{client:{...base,load:async()=>{if(failing)throw Object.assign(Error(code),{code});return base.load();}}});t.after(()=>a.stop());
 await a.ready();const ref=a.storage();failing=true;await assert.rejects(a.retry(),{code});
 assert.equal(a.status().phase,code==='NETWORK'?'offline':'stopped');assert.equal(a.status().code,code);
 if(code!=='NETWORK'){assert.throws(()=>ref.getItem(key),{code:'PLAY_SESSION_ENDED'});assert.throws(()=>ref.setItem(key,'{}'),{code:'PLAY_SESSION_ENDED'});assert.equal(a.status().pending,0);}
 else{failing=false;await a.retry();assert.equal(a.status().phase,'synced');}
});

test('session revocation during conflict resolution closes the old storage reference',async t=>{
 const remote=server(),base=remote.client('a');let revoked=false;
 const a=make(remote,'a',storage(),{client:{...base,load:async()=>{if(revoked)throw Object.assign(Error('revoked'),{code:'SESSION_REVOKED'});return base.load();}}}),b=make(remote);t.after(()=>{a.stop();b.stop();});
 await a.ready();await b.ready();const ref=a.storage();b.storage().setItem(key,'{"last":2}');await b.flush();ref.setItem(key,'{"last":1}');await assert.rejects(a.flush(),{code:'REVISION_CONFLICT'});
 revoked=true;await assert.rejects(a.resolve('remote'),{code:'SESSION_REVOKED'});assert.equal(a.status().phase,'stopped');assert.equal(a.status().code,'SESSION_REVOKED');assert.throws(()=>ref.setItem(key,'{}'),{code:'PLAY_SESSION_ENDED'});
 assert.equal(remote.accounts.get('a').state.records[key],'{"last":2}');
});

test('a confirmed wallet result does not need another network request',async t=>{
 const remote=server(),base=remote.client('a');let calls=0;
 const a=make(remote,'a',storage(),{client:{...base,mutate:async body=>{if(++calls>1)throw Object.assign(Error('offline'),{code:'NETWORK'});return base.mutate(body);}}});t.after(()=>a.stop());await a.ready();
 const result=await a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'confirmed'}]);
 assert.equal(result.saved,true);assert.equal(result.state.coins,25);assert.equal(calls,1);assert.equal(a.status().phase,'synced');assert.equal(a.status().pending,0);
});

test('a later queued failure preserves the confirmed wallet result and the pending error',async t=>{
 const remote=server(),base=remote.client('a');let release,started;
 const sent=new Promise(resolve=>{started=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 const a=make(remote,'a',storage(),{client:{...base,mutate:async body=>{if(body.action==='progress')throw Object.assign(Error('offline'),{code:'NETWORK'});started();await gate;return base.mutate(body);}}});t.after(()=>a.stop());await a.ready();
 const result=a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'before-offline'}]);await sent;a.storage().setItem(key,'{"last":1}');release();
 assert.equal((await result).saved,true);assert.equal(a.snapshot().state.wallet.coins,25);assert.equal(a.status().phase,'offline');assert.equal(a.status().code,'NETWORK');assert.equal(a.status().pending,1);
});

test('concurrent wallet calls each receive their own confirmed result without extra requests',async t=>{
 const remote=server(),base=remote.client('a');let calls=0,release,started;
 const sent=new Promise(resolve=>{started=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 const a=make(remote,'a',storage(),{client:{...base,mutate:async body=>{if(++calls===1){started();await gate;}return base.mutate(body);}}});t.after(()=>a.stop());await a.ready();
 const award=a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'concurrent'}]);await sent;const purchase=a.wallet('buyItem',['magic-toys-picnic']);release();
 const results=await Promise.all([award,purchase]);assert.ok(results.every(result=>result.saved));assert.equal(results[1].ok,true);assert.equal(calls,2);assert.equal(a.snapshot().state.wallet.coins,5);assert.equal(a.status().pending,0);
});

for(const revoked of [false,true])test(`a receipt completed by another tab ${revoked?'reports revocation':'is retrieved with the same id'}`,async t=>{
 const remote=server(),base=remote.client('a'),local=storage(),ids=[];
 const client={...base,mutate:async body=>{ids.push(body.id);if(revoked&&ids.length>1)throw Object.assign(Error('revoked'),{code:'SESSION_REVOKED'});return base.mutate(body);}};
 const other=make(remote,'a',local,{client}),a=make(remote,'a',local,{client,locks:{request:async(name,task)=>{await other.flush();return task();}}});t.after(()=>{a.stop();other.stop();});await other.ready();await a.ready();
 const result=a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'other-tab'}]);
 if(revoked){await assert.rejects(result,{code:'SESSION_REVOKED'});assert.equal(a.status().phase,'stopped');}
 else{assert.equal((await result).state.coins,25);assert.equal(a.status().phase,'synced');}
 assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);assert.equal(remote.accounts.get('a').state.wallet.coins,25);
});

test('a definitively rejected wallet is preserved and cannot block later account progress',async t=>{
 const remote=server(),base=remote.client('a'),local=storage();let rejectedBody;
 const client={...base,mutate:async body=>{if(body.method==='invalid-review'){rejectedBody=clone(body);throw Object.assign(Error('invalid review'),{code:'INVALID_PLAY_COMMAND',status:400});}return base.mutate(body);}};
 const a=make(remote,'a',local,{client});t.after(()=>a.stop());await a.ready();
 await assert.rejects(a.wallet('invalid-review',[{id:'review',wordIds:['old-word']}]),{code:'INVALID_PLAY_COMMAND'});
 assert.equal(a.status().phase,'synced');assert.equal(a.status().pending,0);assert.equal(a.status().rejected,1);
 const archive=JSON.parse([...local.map].find(([key])=>key.includes(':rejected:'))[1]);assert.deepEqual(archive.entry.body,rejectedBody);assert.equal(archive.accountId,'a');
 a.storage().setItem(key,'{"last":2}');await a.retry();assert.equal(remote.accounts.get('a').state.records[key],'{"last":2}');
 assert.equal((await a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'after-rejection'}])).saved,true);
 assert.equal(a.snapshot().state.wallet.coins,25);assert.equal(a.status().rejected,1);
});

test('a restored rejected request is archived before the next command and stays account scoped',async t=>{
 const remote=server(),base=remote.client('a'),local=storage(),id='11111111-1111-4111-8111-111111111111',later='22222222-2222-4222-8222-222222222222';let calls=0;
 const body={id,action:'wallet',method:'awardRace',args:[{id:'review',wordIds:['old-word']},[],{automatic:false,roundId:'old'}]};
 local.setItem('synk.play.account.v1:a:pending:'+id,JSON.stringify({accountId:'a',at:1,body}));
 local.setItem('synk.play.account.v1:a:pending:'+later,JSON.stringify({accountId:'a',at:2,body:{id:later,action:'progress',changes:[{key,previous:null,value:'{"last":3}'}]}}));
 const a=make(remote,'a',local,{client:{...base,mutate:async value=>{calls++;if(value.id===id)throw Object.assign(Error('invalid'),{code:'INVALID_PLAY_COMMAND'});return base.mutate(value);}}});t.after(()=>a.stop());
 await a.ready();await a.retry();assert.equal(calls,2);assert.equal(a.status().pending,0);assert.equal(a.status().rejected,1);assert.equal(a.storage().getItem(key),'{"last":3}');
 const b=make(remote,'b',local);t.after(()=>b.stop());await b.ready();assert.equal(b.status().rejected,0);assert.equal(b.storage().getItem(key),null);
 const reopened=make(remote,'a',local);t.after(()=>reopened.stop());await reopened.ready();assert.equal(reopened.status().rejected,1);
});

test('another tab can preserve a rejected wallet without a second send or a false save',async t=>{
 const remote=server(),base=remote.client('a'),local=storage();let sends=0;
 const client={...base,mutate:async()=>{sends++;throw Object.assign(Error('invalid'),{code:'INVALID_PLAY_COMMAND'});}};
 const other=make(remote,'a',local,{client}),a=make(remote,'a',local,{client,locks:{request:async(name,task)=>{await other.flush();return task();}}});t.after(()=>{a.stop();other.stop();});await other.ready();await a.ready();
 await assert.rejects(a.wallet('invalid',[]),{code:'INVALID_PLAY_COMMAND'});assert.equal(sends,1);assert.equal(a.status().phase,'synced');assert.equal(a.status().pending,0);assert.equal(a.status().rejected,1);
});

test('failure to preserve a rejected command leaves its original outbox entry intact',async t=>{
 const remote=server(),base=remote.client('a'),local=storage(),write=local.setItem;
 local.setItem=(key,value)=>{if(key.includes(':rejected:'))throw Error('quota');write(key,value);};
 const a=make(remote,'a',local,{client:{...base,mutate:async()=>{throw Object.assign(Error('invalid'),{code:'INVALID_PLAY_COMMAND'});}}});t.after(()=>a.stop());await a.ready();
 await assert.rejects(a.wallet('invalid',[]),{code:'PLAY_STORAGE_UNAVAILABLE'});assert.equal(a.status().phase,'offline');assert.equal(a.status().pending,1);assert.equal(a.status().rejected,0);
});

for(const code of ['SERVICE_UNAVAILABLE','COMMAND_CAPACITY','REVISION_CONFLICT'])test(`${code} is not discarded as command rejection`,async t=>{
 const remote=server(),base=remote.client('a'),local=storage();const a=make(remote,'a',local,{client:{...base,mutate:async()=>{throw Object.assign(Error(code),{code});}}});t.after(()=>a.stop());await a.ready();
 await assert.rejects(a.wallet('anything',[]),{code});assert.equal(a.status().pending,1);assert.equal(a.status().rejected,0);assert.equal(a.status().phase,code==='REVISION_CONFLICT'?'conflict':'offline');
});

test('invalid acknowledgement after a commit preserves the same command for receipt retry',async t=>{
 const remote=server(),base=remote.client('a'),local=storage();let malformed=true;
 const a=make(remote,'a',local,{client:{...base,mutate:async body=>{const response=await base.mutate(body);return malformed?{...response,state:{wallet:response.state.wallet,records:{unknown:'{}'},imported:false}}:response;}}});t.after(()=>a.stop());await a.ready();
 await assert.rejects(a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'malformed-ack'}]),{code:'INVALID_PLAY_STATE'});
 assert.equal(a.status().pending,1);assert.equal(a.status().rejected,0);malformed=false;await a.retry();assert.equal(a.snapshot().state.wallet.coins,25);assert.equal(a.status().pending,0);
});

// An older synk-play does not know a record key the client already writes (10-20: v17 and
// synk.hangul-stage.v1). Its 400 INVALID_PLAY_STATE must not hold back the commands behind it.
const hangulKey='synk.hangul-stage.v1',hangulValue=JSON.stringify(meet(emptyProgress(),['v-a','v-o'],'2026-10-20T00:00:00Z'));
const olderServer=(remote,owner,sends=[])=>{const base=remote.client(owner);return {...base,mutate:async body=>{sends.push(body.id);if(body.action==='progress'&&body.changes.some(change=>change.key===hangulKey))throw Object.assign(Error('INVALID_PLAY_STATE'),{code:'INVALID_PLAY_STATE',status:400});return base.mutate(body);}};};

test('a record key the server refuses is archived and later progress and wallet commands still reach the account',async t=>{
 const remote=server(),local=storage(),sends=[],a=make(remote,'a',local,{client:olderServer(remote,'a',sends)});t.after(()=>a.stop());await a.ready();
 const game=a.storage();game.setItem(hangulKey,hangulValue);game.setItem(key,'{"last":1}');await a.flush();
 assert.equal(remote.accounts.get('a').state.records[key],'{"last":1}');assert.equal(remote.accounts.get('a').state.records[hangulKey],undefined);
 assert.equal(a.status().phase,'synced');assert.equal(a.status().pending,0);assert.equal(a.status().rejected,1);assert.match(a.status().message,/기록 1개는 저장하지 못해 이 기기에 남겨 뒀어요/);
 const archive=JSON.parse([...local.map].find(([name])=>name.startsWith('synk.play.account.v1:a:rejected:'))[1]);
 assert.equal(archive.code,'INVALID_PLAY_STATE');assert.deepEqual(archive.entry.body.changes,[{key:hangulKey,previous:null,value:hangulValue}]);
 assert.equal((await a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'after-unknown-key'}])).saved,true);
 assert.equal(remote.accounts.get('a').state.wallet.coins,25);assert.equal(sends.length,3);
 // The archived command is never sent again by a later flush or a reopened host.
 await a.retry();const reopened=make(remote,'a',local,{client:olderServer(remote,'a',sends)});t.after(()=>reopened.stop());await reopened.ready();await reopened.flush();
 assert.equal(sends.length,3);assert.equal(reopened.status().rejected,1);assert.equal(reopened.status().pending,0);
});

test('a wallet the server refuses as INVALID_PLAY_STATE is reported as kept on this device',async t=>{
 const remote=server(),base=remote.client('a');const a=make(remote,'a',storage(),{client:{...base,mutate:async body=>{if(body.method==='buyItem')throw Object.assign(Error('INVALID_PLAY_STATE'),{code:'INVALID_PLAY_STATE',status:400});return base.mutate(body);}}});t.after(()=>a.stop());await a.ready();
 await assert.rejects(a.wallet('buyItem',['magic-toys-picnic']),{code:'INVALID_PLAY_STATE',rejected:true,message:/이 기기에 남겨 뒀고/});
 assert.equal(a.status().phase,'synced');assert.equal(a.status().pending,0);assert.equal(a.status().rejected,1);
 assert.equal((await a.wallet('awardMiniGame',[{game:'word-magic',total:1,correct:1,completed:true,roundId:'after-refused-wallet'}])).saved,true);
});

for(const [label,failure] of [['5xx',{code:'SERVICE_UNAVAILABLE',status:503}],['429',{code:'SERVICE_UNAVAILABLE',status:429}],['a lost connection',{code:'NETWORK'}],['INVALID_PLAY_STATE without the server 400',{code:'INVALID_PLAY_STATE'}],['INVALID_PLAY_STATE with a 5xx',{code:'INVALID_PLAY_STATE',status:502}]])test(`${label} keeps the first record queued in order`,async t=>{
 const remote=server(),base=remote.client('a'),sends=[];let failing=true;
 const a=make(remote,'a',storage(),{client:{...base,mutate:async body=>{sends.push(body.id);if(failing)throw Object.assign(Error(failure.code),failure);return base.mutate(body);}}});t.after(()=>a.stop());await a.ready();
 const game=a.storage();game.setItem(key,'{"last":1}');game.setItem(key,'{"last":2}');
 await assert.rejects(a.flush(),{code:failure.code});
 assert.equal(sends.length,1);assert.equal(a.status().pending,2);assert.equal(a.status().rejected,0);assert.equal(a.status().phase,'offline');
 failing=false;await a.retry();assert.equal(remote.accounts.get('a').state.records[key],'{"last":2}');assert.equal(a.status().pending,0);assert.equal(a.status().rejected,0);
});

test('refused records stay with their account when another account signs in on the same device',async t=>{
 const remote=server(),local=storage(),aSends=[],bSends=[];
 const a=make(remote,'a',local,{client:olderServer(remote,'a',aSends)});await a.ready();a.storage().setItem(hangulKey,hangulValue);a.storage().setItem(key,'{"last":1}');await a.flush();a.stop();
 const b=make(remote,'b',local,{client:olderServer(remote,'b',bSends)});t.after(()=>b.stop());await b.ready();
 assert.equal(b.status().rejected,0);assert.equal(b.status().pending,0);assert.equal(b.storage().getItem(key),null);assert.equal(b.storage().getItem(hangulKey),null);
 b.storage().setItem(hangulKey,hangulValue);b.storage().setItem(key,'{"last":7}');await b.flush();
 assert.equal(b.status().rejected,1);assert.equal(remote.accounts.get('b').state.records[key],'{"last":7}');assert.equal(remote.accounts.get('a').state.records[key],'{"last":1}');
 assert.equal(bSends.length,2);assert.ok(!bSends.some(id=>aSends.includes(id)));
 const a2=make(remote,'a',local,{client:olderServer(remote,'a',aSends)});t.after(()=>a2.stop());await a2.ready();assert.equal(a2.status().rejected,1);assert.equal(a2.storage().getItem(key),'{"last":1}');
 const archived=[...local.map.keys()].filter(name=>name.includes(':rejected:'));assert.equal(archived.length,2);assert.ok(archived.some(name=>name.startsWith('synk.play.account.v1:a:'))&&archived.some(name=>name.startsWith('synk.play.account.v1:b:')));
});

test('each game read observes drafts added by another same-origin host',async t=>{
 const remote=server(),local=storage(),a=make(remote,'a',local);t.after(()=>a.stop());await a.ready();
 const add=(id,at,previous,value)=>local.setItem('synk.play.account.v1:a:pending:'+id,JSON.stringify({accountId:'a',at,body:{id,action:'progress',changes:[{key,previous,value}]}}));
 add('first',1,null,'{"last":1}');const ref=a.storage();assert.equal(ref.getItem(key),'{"last":1}');
 add('second',2,'{"last":1}','{"last":2}');assert.equal(ref.getItem(key),'{"last":2}');
 ref.setItem(key,'{"last":3}');await a.flush();
 assert.equal(remote.accounts.get('a').state.records[key],'{"last":3}');assert.equal(a.status().pending,0);
});

test('flush sees drafts added during status notification and an awaited send',async t=>{
 const remote=server(),local=storage(),base=remote.client('a');let announced=false,release,started;
 const sent=new Promise(resolve=>{started=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 const add=(id,at,previous,value)=>local.setItem('synk.play.account.v1:a:pending:'+id,JSON.stringify({accountId:'a',at,body:{id,action:'progress',changes:[{key,previous,value}]}}));
 const a=make(remote,'a',local,{onStatus(value){if(value.phase==='saving'&&!announced){announced=true;add('second',2,'{"last":1}','{"last":2}');}},client:{...base,mutate:async body=>{if(body.id==='first'){started();await gate;}return base.mutate(body);}}});t.after(()=>a.stop());await a.ready();
 add('first',1,null,'{"last":1}');const flushed=a.flush();await sent;
 add('third',3,'{"last":2}','{"last":3}');release();await flushed;
 assert.equal(remote.accounts.get('a').state.records[key],'{"last":3}');assert.equal(a.status().pending,0);assert.equal(a.status().phase,'synced');
});
test('status passes the record keys of the latest success response and null for an older server or a malformed list (4-7 GF1)',async t=>{
  let keys,brokenState=false,stale=0;const row={revision:0,state:emptyPlayState()};
  const reply=()=>({ok:true,scope:'synk-play',accountId:'a',revision:row.revision-stale,state:brokenState?{wallet:null}:clone(row.state),...(keys===undefined?{}:{recordKeys:keys})});
  const client={async load(){return reply();},async mutate(body){for(const c of body.changes)row.state.records[c.key]=c.value;row.revision++;return reply();}};
  const host=createWorldPlayHost({accountId:'a',client,guard(){},storage:storage()});t.after(()=>host.stop());
  assert.equal(host.status().recordKeys,null,'nothing read yet');
  await host.ready();assert.equal(host.status().recordKeys,null,'an older server sends no list');
  keys=['synk.hangul-stage.v1',key];await host.retry();
  assert.deepEqual(host.status().recordKeys,['synk.hangul-stage.v1',key]);assert.ok(Object.isFrozen(host.status().recordKeys));
  keys.push('later');assert.deepEqual(host.status().recordKeys,['synk.hangul-stage.v1',key],'a copy, not the response array');
  keys=[key];host.storage().setItem(key,JSON.stringify({version:1,completed:['x']}));await host.flush();
  assert.deepEqual(host.status().recordKeys,[key],'a write acknowledgement carries the list too');
  // e-GA1: a late read of an older revision (its state is not validated) cannot change the list either.
  keys=undefined;stale=1;brokenState=true;await host.retry();stale=0;brokenState=false;
  assert.deepEqual(host.status().recordKeys,[key],'a late older response does not change the list');
  // GA1: a response the host refuses (its state fails validation) leaves the accepted list in place.
  keys=undefined;brokenState=true;await assert.rejects(host.retry());brokenState=false;
  assert.deepEqual(host.status().recordKeys,[key],'a refused response does not change the list');
  // GA2: a list that was there and is then absent (an older server again) is null, not the old list.
  await host.retry();assert.equal(host.status().recordKeys,null,'the list is gone again');
  for(const bad of ['synk.hangul-stage.v1',['synk.hangul-stage.v1',7],[''],{0:key,length:1},null]){keys=bad;await host.retry();assert.equal(host.status().recordKeys,null,JSON.stringify(bad));}
});
test('the first ready reads the account once and takes what a waiting draft sends back; a later retry reads again (12-05)',async()=>{
  const remote=server(),local=storage();let loads=0;
  const counted=()=>{const client=remote.client('a');return {load:async()=>{loads++;return client.load();},mutate:client.mutate};};
  const a=createWorldPlayHost({accountId:'a',client:counted(),guard(){},storage:local});
  await a.ready();assert.equal(loads,1,'the first ready reads once');
  await a.ready();assert.equal(loads,1,'a loaded host does not read again on ready');
  // Another device changes the account: coming back (retry) still reads, as before.
  const b=make(remote);await b.ready();b.storage().setItem(key,JSON.stringify({version:1,completed:['other']}));await b.flush();
  await a.retry();assert.equal(loads,2,'retry after the first read reads again');assert.equal(a.storage().getItem(key),b.storage().getItem(key));
  // A draft left waiting on this device is sent by the next host's first ready, whose one read plus the
  // server's acknowledgement leave it on the newest account state.
  const mine=JSON.stringify({version:1,completed:['other','mine']});a.storage().setItem(key,mine);a.stop();
  loads=0;const again=createWorldPlayHost({accountId:'a',client:counted(),guard(){},storage:local});
  assert.equal((await again.ready()).phase,'synced');assert.equal(loads,1,'one read even with a draft waiting');
  assert.equal(again.status().pending,0);assert.equal(again.snapshot().revision,remote.accounts.get('a').revision);assert.equal(again.storage().getItem(key),mine);
  assert.equal(remote.accounts.get('a').state.records[key],mine);
  again.stop();b.stop();
});
