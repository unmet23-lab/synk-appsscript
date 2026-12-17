import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// 관리자 화면 「이용 권한」 · 「최근 부여」 · 관리자 올리기의 화면 단위 시험(관리자 직접부여 설계 5 · 6 · 8절).
// 오프라인 학원의 「반」 칸(반 만들기, 학생과 선생님 넣고 빼기)은 2026-12-16에 걷어 냈다(WORKSPACE.md#offline-korean-removed-20261216).
// 응답 칸 이름은 중앙 synk-account(SYNK-talk lib/synk-account-admin-grants.js 31a8e8f5)와 같다.
const synkUserId='22222222-2222-4222-8222-222222222222';
const person={id:synkUserId,name:'합성 회원',loginId:'member@example.test',createdAt:'2026-10-01T00:00:00.000Z',status:'active'};
const choices=[{product:'platform',capability:'library.messenger',label:'서재에서 메신저 열기',expiry:'optional',maxMonths:null},{product:'world',capability:'practice.plus',label:'SYNK LEVEL 베타 (연습 더하기)',expiry:'required',maxMonths:6}];
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const refused=(code,status,extra={})=>Object.assign(new Error(code),{status,code,...extra});
const entRow=(capability,extra={})=>({product:'platform',capability,source:'workspace-admin',validFrom:null,validUntil:null,revokedAt:null,active:true,editable:true,...extra});
const writeOk=(body,change)=>({ok:true,op:body.op,requestId:body.requestId,outcome:'applied',synkUserId,change,
  entitlement:{product:body.product,capability:body.capability,validUntil:body.validUntil??null,revokedAt:body.op==='entitlement.revoke'?'2026-12-16T00:00:00.000Z':null,active:body.op!=='entitlement.revoke'}});
// 쓰기 뒤 화면은 최근 부여와 이용 권한 목록을 다시 읽는다. 시험의 가짜 서버는 그 읽기에 빈 목록을 준다.
const reads=body=>body?.op==='audit.list'?{ok:true,op:'audit.list',days:7,rows:[]}:body?.op==='entitlements.list'?{ok:true,op:'entitlements.list',synkUserId,rows:[],choices}:null;
const pick=(s,{load=false}={})=>{s.run(`adminGrants.person=${JSON.stringify(person)};memberDirectory.mode='entitlements'`);return load?s.run('grantsLoadEnts()'):null;};

function screen({synkUserId:account='11111111-1111-4111-8111-111111111111',api}={}){
  const listeners=new Map(),modals=[],notices=[],calls=[],storage=new Map(),assigned=[],fetches=[];
  const state={user:{id:'owner',role:'admin',name:'회사 주인'},synkUserId:account,tab:'admin',data:{permissions:{manageAdmins:true},teams:[{id:'team-a',name:'합성 팀',active:true}],members:[]}};
  class FormData{constructor(form){this.map=new Map(Object.entries(form?.values||{}));}get(key){return this.map.has(key)?this.map.get(key):null;}[Symbol.iterator](){return this.map[Symbol.iterator]();}}
  const context=vm.createContext({state,console,Intl,URL,URLSearchParams,AbortController,Date,Math,JSON,Promise,setTimeout,clearTimeout,queueMicrotask,crypto:globalThis.crypto,FormData,
    document:{addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);},querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,activeElement:null,body:{}},
    CSS:{escape:String},escape:escapeHtml,icon:()=>'',number:value=>String(value),roleLabel:role=>({admin:'관리자',member:'실무자'})[role]||role,
    isAdmin:()=>state.user?.role==='admin',isDemoMode:()=>false,companyAuthSnapshot:()=>({userId:state.user?.id}),companyAuthCurrent:stamp=>stamp?.userId===state.user?.id,
    modal:(title,subtitle,body)=>modals.push({title,subtitle,body}),closeModal:()=>modals.push({closed:true}),notify:message=>notices.push(message),
    api:async(path,body,method)=>{calls.push({path,body,method});return api?api(path,body,calls.length):{};},
    loadState:async()=>{},sessionStorage:{getItem:key=>storage.has(key)?storage.get(key):null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)},
    location:{assign:url=>assigned.push(url)},fetch:async(path,init)=>{fetches.push({path,body:init?.body?JSON.parse(init.body):null});return {ok:true,json:async()=>path==='/api/synk-id/status'?{reauthNeeded:false}:{authorizationUrl:'https://identity.example.test/auth/v1/oauth/authorize?state=x'}};}});
  context.globalThis=context;
  vm.runInContext(readFileSync(new URL('./public/admin-workspace.js',import.meta.url),'utf8'),context);
  vm.runInContext(readFileSync(new URL('./public/admin-grants.js',import.meta.url),'utf8'),context);
  const run=code=>vm.runInContext(code,context);
  const fire=(name,event)=>{for(const fn of listeners.get(name)||[])fn(event);};
  const click=(dataset,extra={})=>fire('click',{target:{closest:selector=>selector==='[data-grants-action]'?{dataset,disabled:false,...extra}:null}});
  const submitConfirm=values=>run(`grantsSubmit({values:${JSON.stringify(values||{})}})`);
  return {state,context,run,modals,notices,calls,storage,assigned,fetches,click,submitConfirm,last:()=>modals.filter(row=>!row.closed).at(-1)};
}

test('the entitlement scope appears only for an administrator signed in with SYNK ID, and the class scope is gone',()=>{
  const signedIn=screen(),scopes=signedIn.run('directoryScopeMarkup()');
  assert.match(scopes,/data-directory-scope="entitlements"[^>]*>이용 권한</);
  assert.doesNotMatch(scopes,/data-directory-scope="classes"|>반</,'the offline academy class scope was removed on 2026-12-16');
  const company=screen({synkUserId:null});
  assert.doesNotMatch(company.run('directoryScopeMarkup()'),/data-directory-scope="entitlements"/);
  assert.equal(company.run('adminGrantsAuditMarkup()'),'');
  assert.match(company.run("adminGrantsPanelMarkup('entitlements')"),/SYNK ID로 로그인했을 때만/);
  const source=readFileSync(new URL('./public/admin-grants.js',import.meta.url),'utf8');
  for(const name of ['classes.list','class.create','class.setActive','class.people','learner.add','learner.remove','teacher.add','teacher.remove','grantsLoadClasses','grantsLoadPeople'])assert.ok(!source.includes(name),name);
});

test('the recent grants list shows operations, outcomes and refusals from the central audit',async()=>{
  const row=(op,outcome,code=null)=>({id:'1',at:'2026-11-21T01:00:00.000Z',op,outcome,code,actorSynkUserId:null,targetSynkUserId:synkUserId,entitlementRef:'platform.library.messenger'});
  const s=screen({api:()=>({ok:true,op:'audit.list',days:7,rows:[row('entitlement.grant','applied'),row('entitlement.revoke','duplicate'),row('entitlement.grant','rejected','DAILY_LIMIT')]})});
  await s.run('adminGrantsLoadAudit()');
  const html=s.run('adminGrantsAuditMarkup()');
  assert.deepEqual({...s.calls[0].body},{op:'audit.list',days:7});
  assert.match(html,/최근 부여/);assert.match(html,/이용 권한 주기/);assert.match(html,/이용 권한 거두기/);
  assert.match(html,/했어요/);assert.match(html,/이미 되어 있었어요/);assert.match(html,/거절됐어요/);
  assert.match(html,/사람 22222222/);assert.match(html,/library\.messenger/);
  assert.doesNotMatch(html,/반 |학생|선생님/);
});

test('confirmation dialogs carry the wording before every hard-to-undo write',async()=>{
  const s=screen({api:(path,body)=>reads(body)||{}});
  await pick(s,{load:true});
  s.click({grantsAction:'ent-grant'});
  let dialog=s.last();
  assert.equal(dialog.title,'이용 권한 주기');
  assert.match(dialog.body,/서재 메뉴 권한은 그 앱을 여는 문만 열어 줘요\. 앱 안의 자료를 보는 권한은 따로예요\./);
  for(const text of ['합성 회원','member@example.test','SYNK ID',synkUserId])assert.ok(dialog.body.includes(text),text);
  s.click({grantsAction:'ent-revoke',product:'platform',capability:'library.messenger'});
  dialog=s.last();
  assert.equal(dialog.title,'이용 권한 거두기');
  assert.match(dialog.body,/이 권한으로 열던 메뉴나 기능이 바로 닫혀요\./);assert.match(dialog.body,/서재에서 메신저 열기/);
});

test('an old teacher app menu row written here can still be revoked by name, but it is never offered as a new grant',async()=>{
  const revokeOnly=[{product:'platform',capability:'library.teacher',label:'서재에서 교사 앱 열기'}];
  const s=screen({api:(path,body)=>body.op==='entitlements.list'?{ok:true,op:'entitlements.list',synkUserId,rows:[entRow('library.teacher')],choices,viewOnly:[],revokeOnly}:reads(body)||writeOk(body,'revoked')});
  await pick(s,{load:true});
  const list=s.run('grantsEntsListMarkup()');
  assert.match(list,/서재에서 교사 앱 열기/);assert.match(list,/data-grants-action="ent-revoke"[^>]*data-capability="library\.teacher"/);
  s.click({grantsAction:'ent-grant'});
  assert.doesNotMatch(s.last().body,/교사 앱/,'the grant dialog offers only the server choices');
  s.click({grantsAction:'ent-revoke',product:'platform',capability:'library.teacher'});
  assert.match(s.last().body,/서재에서 교사 앱 열기/);
  await s.submitConfirm();
  const revoke=s.calls.find(row=>row.body?.op==='entitlement.revoke');
  assert.deepEqual({...revoke.body,requestId:null},{op:'entitlement.revoke',synkUserId,product:'platform',capability:'library.teacher',requestId:null,confirm:true});
  assert.equal(s.notices.at(-1),'이용 권한을 거뒀어요.');
});

test('promotion needs the typed name, shows the company-only warning and is shown only to the owner',()=>{
  const s=screen();
  s.state.data.members=[{id:'member-1',name:'올릴 직원',email:'member@example.test',role:'member',active:true},{id:'admin-2',name:'다른 관리자',email:'a2@example.test',role:'admin',active:true}];
  const member=s.state.data.members[0],other=s.state.data.members[1];
  assert.match(s.run(`adminGrantsRoleButtons(${JSON.stringify(member)},{adminRole:{synkLinked:true,owner:false}})`),/관리자로 올리기/);
  assert.equal(s.run(`adminGrantsRoleButtons(${JSON.stringify(member)},{adminRole:{synkLinked:false,owner:false}})`),'','a password-only account is never offered');
  assert.match(s.run(`adminGrantsRoleButtons(${JSON.stringify(other)},{adminRole:{synkLinked:true,owner:false}})`),/관리자에서 내리기/);
  assert.equal(s.run(`adminGrantsRoleButtons(${JSON.stringify(other)},{adminRole:{synkLinked:true,owner:true}})`),'','the owner is never demoted');
  assert.equal(s.run(`adminGrantsRoleButtons({id:'owner',role:'admin',active:true},{adminRole:{synkLinked:true,owner:true}})`),'');
  s.run("state.data.permissions.manageAdmins=false");
  assert.equal(s.run(`adminGrantsRoleButtons(${JSON.stringify(member)},{adminRole:{synkLinked:true,owner:false}})`),'');
  s.run("state.data.permissions.manageAdmins=true");
  s.click({grantsAction:'admin-promote',id:'member-1'});
  const body=s.last().body;
  assert.match(body,/회사 자료 전부를 열 수 있어요\. 이용 권한은 따라가지 않아요\./);
  assert.match(body,/확인하려면 직원 이름을 그대로 적어 주세요: 올릴 직원/);
  assert.match(body,/data-grants-submit disabled/);
});

test('a re-login request shows the SYNK ID button, resends keep one requestId and the dialog returns after re-login',async()=>{
  let mode='reauth';
  const s=screen({api:(path,body)=>{const read=reads(body);if(read)return read;if(mode==='reauth')throw refused('REAUTH_REQUIRED',409,{message:'15분 안에 다시 로그인해 주세요.'});return writeOk(body,'revoked');}});
  pick(s);
  s.click({grantsAction:'ent-revoke',product:'platform',capability:'library.messenger'});
  await s.submitConfirm();
  assert.match(s.last().body,/data-grants-action="reauth"[^>]*>SYNK ID로 다시 로그인</);
  assert.match(s.last().body,/SYNK ID 로그인 화면에서 한 번 더 로그인해 확인해요\./);
  assert.match(s.last().body,/data-grants-submit disabled/);
  const first=s.calls.find(row=>row.body?.op==='entitlement.revoke'),requestId=first.body.requestId;assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.deepEqual({...first.body,requestId:null},{op:'entitlement.revoke',synkUserId,product:'platform',capability:'library.messenger',requestId:null,confirm:true});
  // 다시 확인: 같은 SYNK ID로 브라우저 로그인을 시작하고 확인 창을 저장한다. reauth:true로 시작해 포털이 실제 로그인을 다시 받게 한다.
  await s.run("grantsReauth(null)");
  assert.deepEqual({...s.fetches.find(row=>row.path==='/api/synk-id/start').body},{action:'login',expectedAccountId:s.state.synkUserId,returnTo:'admin',reauth:true});
  assert.equal(s.assigned[0],'https://identity.example.test/auth/v1/oauth/authorize?state=x');
  const saved=JSON.parse(s.storage.get('synk.admin.grants.pending'));assert.equal(saved.pending.requestId,requestId);assert.equal(saved.person.id,synkUserId);
  // 돌아온 뒤 새 화면에서 같은 확인 창과 같은 requestId로 다시 보낸다.
  const back=screen({api:(path,body)=>{const read=reads(body);if(read)return read;if(mode==='busy')throw refused('GRANTS_UNAVAILABLE',503,{message:'잠시 뒤 다시 해 주세요.'});return writeOk(body,'revoked');}});
  back.storage.set('synk.admin.grants.pending',s.storage.get('synk.admin.grants.pending'));
  back.run("memberDirectory.mode='entitlements'");
  assert.equal(back.run('adminGrantsRestore()'),true);
  assert.equal(back.last().title,'이용 권한 거두기');assert.match(back.last().body,/이 권한으로 열던 메뉴나 기능이 바로 닫혀요/);
  // 쓰기가 중앙에 닿았는지 모르는 503은 「결과를 확인하지 못했어요」로 알리고, 「다시 확인」이 같은 요청 번호로 결과를 묻는다.
  mode='busy';await back.submitConfirm();
  assert.match(back.last().body,/결과를 확인하지 못했어요\. 이미 반영됐을 수도 있어요\. 「다시 확인」을 누르면 같은 요청으로 결과를 확인해요\./);
  assert.match(back.last().body,/data-grants-submit >다시 확인</);
  mode='ok';await back.submitConfirm();
  const writes=back.calls.filter(row=>row.body?.op==='entitlement.revoke');
  assert.equal(writes.length,2);assert.ok(writes.every(row=>row.body.requestId===requestId),'every resend uses the request number made when the dialog first opened');
  assert.ok(back.modals.at(-1).closed);assert.equal(back.notices.at(-1),'이용 권한을 거뒀어요.');
});

test('a saved dialog from the removed class panel is not brought back after re-login',()=>{
  const s=screen();
  s.storage.set('synk.admin.grants.pending',JSON.stringify({version:2,userId:'owner',synkUserId:s.state.synkUserId,savedAt:Date.now(),mode:'classes',person:null,
    pending:{kind:'grants',op:'learner.add',title:'학생 넣기',payload:{classId:'44444444-4444-4444-8444-444444444444',synkUserId},requestId:'55555555-5555-4555-8555-555555555555'}}));
  s.run("memberDirectory.mode='workspace'");
  assert.equal(s.run('adminGrantsRestore()'),false);
  assert.equal(s.modals.length,0);assert.equal(s.storage.has('synk.admin.grants.pending'),false,'the stale dialog is dropped, not kept for later');
});

// 12-16 핵심 검수 GA2: 교사 앱 권한을 줄 권한 목록에서 걷기 전에 저장해 둔 「권한 주기」 확인 창은 되살리지 않는다.
test('a grant dialog saved before the teacher app menu left the choices is not brought back after re-login (2026-12-16)',()=>{
  const s=screen();
  s.storage.set('synk.admin.grants.pending',JSON.stringify({version:1,userId:'owner',synkUserId:s.state.synkUserId,savedAt:Date.now(),mode:'entitlements',person,
    pending:{kind:'grants',op:'entitlement.grant',fields:'ent-grant',title:'이용 권한 주기',choices:[{product:'platform',capability:'library.teacher',label:'서재에서 교사 앱 열기',expiry:'optional',maxMonths:null}],values:{choice:'0'},requestId:'66666666-6666-4666-8666-666666666666'}}));
  s.run("memberDirectory.mode='entitlements'");
  assert.equal(s.run('adminGrantsRestore()'),false);
  assert.equal(s.modals.length,0);assert.equal(s.storage.has('synk.admin.grants.pending'),false,'the stale dialog is dropped, not kept for later');
  assert.ok(!s.run('adminGrants.pending'));
});

test('the done notice follows the central change and a duplicate says nothing changed',async()=>{
  for(const [op,change,outcome,expected] of [['entitlement.grant','granted','applied','이용 권한을 줬어요.'],['entitlement.revoke','revoked','applied','이용 권한을 거뒀어요.'],['entitlement.revoke','none','duplicate','이미 되어 있었어요. 바뀐 것은 없어요.']]){
    const s=screen({api:(path,body)=>reads(body)||{...writeOk(body,change),outcome}});
    await pick(s,{load:true});
    if(op==='entitlement.grant'){s.click({grantsAction:'ent-grant'});await s.submitConfirm({choice:'0',validUntil:''});}
    else{s.click({grantsAction:'ent-revoke',product:'platform',capability:'library.messenger'});await s.submitConfirm();}
    assert.equal(s.notices.at(-1),expected,`${op} ${change}`);
  }
});

test('a central refusal hides every grant button and says why',async()=>{
  const s=screen({api:()=>{throw refused('GRANTS_FORBIDDEN',403);}});
  await pick(s,{load:true});
  const panel=s.run("adminGrantsPanelMarkup('entitlements')");
  assert.match(panel,/이 SYNK ID에는 이용 권한을 관리할 권한이 없어요\./);
  assert.doesNotMatch(panel,/data-grants-action=/);
  assert.equal(s.run("adminGrantsDirectoryButton({id:'x'})"),'');
  assert.doesNotMatch(s.run('adminGrantsAuditMarkup()'),/data-grants-action=/);
});

test('entitlements list other sources read-only and grants pick from the server choices with expiry rules',async()=>{
  const choices=[{product:'platform',capability:'library.messenger',label:'서재에서 메신저 열기',expiry:'optional',maxMonths:null},{product:'world',capability:'practice.plus',label:'WORLD 연습 더하기',expiry:'required',maxMonths:6}];
  const viewOnly=[{product:'world',capability:'town.access.trial',label:'마을 체험 입장',reason:'마을 체험은 학습 확인 때 자동으로 주어져 여기서 주거나 거둘 수 없어요.'}];
  const s=screen({api:(path,body)=>body.op==='entitlements.list'?{ok:true,op:'entitlements.list',synkUserId,rows:[{product:'world',capability:'practice.plus',source:'billing',validFrom:null,validUntil:null,revokedAt:null,active:true,editable:false},{product:'platform',capability:'library.messenger',source:'workspace-admin',validFrom:null,validUntil:null,revokedAt:null,active:true,editable:true},{product:'world',capability:'town.access.trial',source:'workspace-admin',validFrom:null,validUntil:null,revokedAt:null,active:true,editable:true}],choices,viewOnly}:{ok:true,op:body.op,requestId:body.requestId,outcome:'applied',synkUserId,entitlement:{product:body.product,capability:body.capability,validUntil:body.validUntil??null,revokedAt:null,active:true},change:'granted'}});
  s.run(`adminGrants.person=${JSON.stringify(person)};memberDirectory.mode='entitlements'`);
  await s.run('grantsLoadEnts()');
  const list=s.run('grantsEntsListMarkup()');
  assert.equal((list.match(/data-grants-action="ent-revoke"/g)||[]).length,1,'only rows written by this tool can be revoked');
  // 마을 체험 줄은 이 도구가 준 옛 줄이어도 거두기를 내지 않고 까닭을 적는다(중앙 1e7685f7).
  assert.doesNotMatch(list,/data-capability="town\.access\.trial"/);assert.match(list,/마을 체험 입장/);
  assert.match(list,/마을 체험은 학습 확인 때 자동으로 주어져 여기서 주거나 거둘 수 없어요\./);
  assert.match(list,/결제/);assert.match(list,/관리자 화면/);assert.match(list,/쓰는 중/);
  s.click({grantsAction:'ent-grant'});
  await s.submitConfirm({choice:'1',validUntil:''});
  assert.match(s.last().body,/SYNK LEVEL 베타\(연습 더하기\)는 기한을 꼭 정해야 해요/);
  await s.submitConfirm({choice:'0',validUntil:`${new Date().getUTCFullYear()+1}-02-30`});
  assert.match(s.last().body,/기한을 달력에 있는 날짜로 골라 주세요/);
  await s.submitConfirm({choice:'0',validUntil:'2020-01-01'});
  assert.match(s.last().body,/기한은 오늘이나 그 뒤로 골라 주세요/);
  const far=new Date(Date.now()+300*86400000).toISOString().slice(0,10);
  await s.submitConfirm({choice:'1',validUntil:far});
  assert.match(s.last().body,/6개월 안에서 골라 주세요/);
  await s.submitConfirm({choice:'0',validUntil:far});
  const grant=s.calls.find(row=>row.body?.op==='entitlement.grant');
  assert.deepEqual({...grant.body,requestId:null},{op:'entitlement.grant',synkUserId,product:'platform',capability:'library.messenger',validUntil:`${far}T14:59:59.000Z`,requestId:null,confirm:true},'a library expiry may lie beyond six months');
  assert.equal(s.notices.at(-1),'이용 권한을 줬어요.');
});

test('an entitlement grant dialog survives the SYNK ID re-login even before the choices load again',async()=>{
  const choices=[{product:'platform',capability:'library.messenger',label:'서재에서 메신저 열기',expiry:'optional',maxMonths:null},{product:'world',capability:'practice.plus',label:'WORLD 연습 더하기',expiry:'required',maxMonths:6}];
  const until=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  const s=screen({api:(path,body)=>{if(body.op==='entitlements.list')return {ok:true,op:'entitlements.list',synkUserId,rows:[],choices};throw refused('REAUTH_REQUIRED',409,{message:'15분 안에 다시 로그인해 주세요.'});}});
  s.run(`adminGrants.person=${JSON.stringify(person)};memberDirectory.mode='entitlements'`);
  await s.run('grantsLoadEnts()');
  s.click({grantsAction:'ent-grant'});
  await s.submitConfirm({choice:'1',validUntil:until});
  assert.match(s.last().body,/SYNK ID로 다시 로그인/);
  const requestId=s.run('adminGrants.pending.requestId');
  await s.run('grantsReauth(null)');
  // 돌아온 새 화면: 이용 권한 목록은 아직 오는 중이다.
  let release=null;
  const back=screen({api:(path,body)=>body.op==='entitlements.list'?new Promise(resolve=>{release=()=>resolve({ok:true,op:'entitlements.list',synkUserId,rows:[],choices});}):{ok:true,op:body.op,requestId:body.requestId,outcome:'applied',synkUserId,entitlement:{product:body.product,capability:body.capability,validUntil:body.validUntil,revokedAt:null,active:true},change:'granted'}});
  back.storage.set('synk.admin.grants.pending',s.storage.get('synk.admin.grants.pending'));
  back.run("memberDirectory.mode='entitlements'");
  assert.equal(back.run('adminGrantsRestore()'),true);
  assert.equal(back.last()?.title,'이용 권한 주기','the dialog comes back before the list finishes loading');
  assert.match(back.last().body,/<option value="1" selected>WORLD 연습 더하기<\/option>/);
  assert.equal(back.run('adminGrants.pending.requestId'),requestId);
  release?.();
  await back.submitConfirm({choice:'1',validUntil:until});
  const grant=back.calls.find(row=>row.body?.op==='entitlement.grant');
  assert.equal(grant.body.requestId,requestId);assert.equal(grant.body.product,'world');assert.equal(grant.body.capability,'practice.plus');
  assert.equal(back.notices.at(-1),'이용 권한을 줬어요.');
});

test('a write the server could not hand back after a session check asks to check again with the same request number',async()=>{
  let mode='unconfirmed';
  const s=screen({api:(path,body)=>{const read=reads(body);if(read)return read;if(mode==='unconfirmed')throw refused('GRANTS_UNCONFIRMED',503,{message:'반영됐는지 확인하지 못했어요.'});return {...writeOk(body,'granted'),replayed:true};}});
  await pick(s,{load:true});
  s.click({grantsAction:'ent-grant'});await s.submitConfirm({choice:'0',validUntil:''});
  assert.match(s.last().body,/결과를 확인하지 못했어요\. 이미 반영됐을 수도 있어요\./);assert.match(s.last().body,/data-grants-submit >다시 확인</);
  assert.equal(s.run('adminGrants.forbidden'),false,'nothing is hidden');
  mode='ok';await s.submitConfirm({choice:'0',validUntil:''});
  const writes=s.calls.filter(row=>row.body?.op==='entitlement.grant');assert.equal(writes.length,2);assert.equal(writes[1].body.requestId,writes[0].body.requestId);
  assert.equal(s.notices.at(-1),'이용 권한을 줬어요.');
});
