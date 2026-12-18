// 짧은 초대코드와 크몽 주문 직통 입구(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대코드_크몽직통_설계_20261218.md)를 실제 회사 서버 길로.
// 코드는 링크와 같은 권한 · 같은 수명으로만 방을 열고, 크몽 주문 방은 프로젝트와 크몽 선결제가 한 트랜잭션에 적힌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createCompanyApp} from './server.mjs';
import {applyRequestAction,emptyRequestAnswers} from './pulse-requests.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {normalizeInviteCode,formatInviteCode,INVITE_CODE_ALPHABET} from './public/pulse-app/entry-code.mjs';

const CODE=/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
const ANSWERS={name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 병에 기포가 두 번 터진다',action:'buy',screenText:'두 번 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-invite-code-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const boss=app.store.createUser({name:'대표',email:'boss@pulse-synthetic.test',role:'admin'});
  const token=app.store.mint('session',boss.id,{csrfToken:'boss-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const parse=async response=>{const text=await response.text();let data=null;try{data=JSON.parse(text);}catch{}return {status:response.status,data,text,cookie:(response.headers.getSetCookie?.()||[]).map(line=>line.split(';')[0]).filter(pair=>!pair.endsWith('='))};};
  const staff=(path,{body}={})=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'boss-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)}).then(parse);
  // 손님 쪽은 부를 때마다 쿠키 통을 따로 쓴다(open이 준 쿠키로 방을 읽고 쓴다).
  const customer=()=>{const jar=new Map();return async(path,{body,csrf=''}={})=>{const result=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)}).then(parse);for(const pair of result.cookie){const at=pair.indexOf('=');jar.set(pair.slice(0,at),pair.slice(at+1));}return result;};};
  const open=async invite=>{const call=customer(),result=await call('/pulse/api/open',{body:{invite}});return {...result,call};};
  const create=async(extra={})=>{const result=await staff('/api/client-projects',{body:{title:'합성 PULSE 프로젝트',customerName:'합성 고객',summary:'',...extra}});return result;};
  const invite=async id=>{const row=(await staff('/api/client-projects/'+id+'/studio')).data.project;const issued=await staff('/api/client-projects/'+id+'/invite',{body:{revision:row.revision}});assert.equal(issued.status,200,issued.text);return issued.data;};
  const inspect=tokenValue=>fetch(base+'/api/invite/inspect',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:tokenValue})}).then(parse);
  return {app,base,directory,staff,customer,open,create,invite,inspect};
}

test('초대코드 규칙: 크로퍼드 base32 열두 자리, 대소문자 · 띄어쓰기 · 하이픈 무시, O는 0 · I와 L은 1, 그 밖은 코드가 아니다',()=>{
  assert.equal(INVITE_CODE_ALPHABET.length,32);
  assert.doesNotMatch(INVITE_CODE_ALPHABET,/[ILOU]/);
  assert.equal(formatInviteCode('k7m3-q9x2-ht4p'),'K7M3-Q9X2-HT4P');
  assert.equal(formatInviteCode(' K7M3 Q9X2 HT4P '),'K7M3-Q9X2-HT4P');
  assert.equal(normalizeInviteCode('O1IL-2345-6789'),'0111-2345-6789'.replace(/-/g,''));
  for(const bad of ['K7M3-Q9X2-HT4U','K7M3Q9X2HT4','K7M3Q9X2HT4PP','K7M3_Q9X2_HT4P','',null,undefined,42,'A'.repeat(43)])assert.equal(normalizeInviteCode(bad),'',String(bad));
});

test('직원이 초대를 만들면 코드가 함께 나오고, 손님은 친 그대로의 꼴과 상관없이 그 코드로 방을 연다 · 해시는 어디에도 내려가지 않는다',async t=>{
  const f=await fixture(t),created=await f.create();assert.equal(created.status,201,created.text);
  const id=created.data.project.id,issued=await f.invite(id);
  assert.match(issued.code,CODE,'응답의 코드는 4자리씩 묶인 열두 자리');
  assert.match(issued.invite,/^[A-Za-z0-9_-]{43}$/,'링크 토큰은 그대로');
  assert.doesNotMatch(JSON.stringify(issued),/inviteCode(Hash|Revision)/,'만들기 응답에 해시 없음');
  for(const path of ['/api/client-projects','/api/client-projects/'+id+'/studio']){const seen=await f.staff(path);assert.equal(seen.status,200,path+' '+seen.text);assert.ok(seen.text.includes(id),path+' 그 프로젝트가 든 응답을 본다(구현 검수 CA4)');assert.ok(!seen.text.includes(issued.code.replace(/-/g,''))&&!seen.text.includes(issued.code),path+' 직원 보기에 코드 원문 없음(아스트라 GB3)');assert.doesNotMatch(seen.text,/inviteCode(Hash|Revision)|inviteHash/,path+' 직원 보기에 해시 없음');}
  const stored=f.app.store.get('clientProjects',id);
  assert.match(stored.inviteCodeHash,/^[a-f0-9]{64}$/);
  assert.notEqual(stored.inviteCodeHash,createHash('sha256').update(issued.code.replace(/-/g,'')).digest('hex'),'코드는 sha256 한 번으로 두지 않는다(설계 검토 CA2)');
  assert.equal(stored.inviteCodeRevision,stored.inviteRevision);
  // 2차 구현 검수 CB2: 코드 원문은 어디에도 적히지 않는다 — 저장된 줄과 서버 자료 폴더의 모든 파일(SQLite 본문 · 로그)을 바이트로 훑는다.
  const plainCode=issued.code.replace(/-/g,'');assert.ok(!JSON.stringify(stored).includes(plainCode)&&!JSON.stringify(stored).includes(issued.code),'저장된 줄에 코드 원문 없음');
  const walk=async dir=>(await Promise.all((await readdir(dir,{withFileTypes:true})).map(entry=>entry.isDirectory()?walk(join(dir,entry.name)):[join(dir,entry.name)]))).flat();
  for(const file of await walk(f.directory)){const bytes=await readFile(file);for(const needle of [plainCode,issued.code])assert.equal(bytes.indexOf(Buffer.from(needle)),-1,file+'에 코드 원문');}
  const plain=issued.code.replace(/-/g,''),fuzzy=plain.toLowerCase().replace(/0/g,'o').replace(/1/g,'l');
  for(const typed of [issued.code,plain,plain.toLowerCase(),` ${plain.slice(0,4)} ${plain.slice(4,8)} ${plain.slice(8)} `,fuzzy]){
    const opened=await f.open(typed);assert.equal(opened.status,200,typed+' '+opened.text);assert.equal(opened.data.project.id,id);
    assert.doesNotMatch(opened.text,/inviteCode|inviteHash/,'손님 보기에 해시 없음');
    const room=await opened.call('/pulse/api/project');assert.equal(room.status,200,'코드로 연 세션으로 방을 읽는다');assert.doesNotMatch(room.text,/inviteCode|inviteHash/,'손님 방 보기에 해시 없음');for(const needle of [plain,issued.code,plain.toLowerCase()]){assert.ok(!room.text.includes(needle),'손님 방 보기에 코드 원문 없음(하이픈 표기 포함, 12-19 검수 GA8)');assert.ok(!opened.text.includes(needle),'처음 열기 응답에도 코드 원문 없음');}
  }
  const flip=plain.slice(0,11)+INVITE_CODE_ALPHABET[(INVITE_CODE_ALPHABET.indexOf(plain[11])+1)%32];
  assert.equal((await f.open(flip)).status,401,'한 글자 다른 코드');
  assert.equal((await f.open(plain.slice(0,11)+'U')).status,401,'U가 든 코드');
  const looked=await f.inspect(plain.toLowerCase());assert.equal(looked.status,200,looked.text);assert.equal(looked.data.kind,'customer');assert.equal(looked.data.destination,'/pulse-app/');
  assert.equal((await f.inspect(flip)).status,403,'틀린 코드는 공통 조회도 거절');
});

// 구현 검수 CA4: 열두 자리(60비트) 코드의 첫 방어선은 주소별 시도 제한이다. 코드 길도 링크 길과 같은 제한에 걸린다(실패만 센다).
test('틀린 코드를 거듭 넣으면 손님 열기와 공통 조회가 주소별로 막힌다',async t=>{
  const f=await fixture(t),id=(await f.create()).data.project.id,issued=await f.invite(id);
  // 만든 값이 우연히 맞는 코드와 같으면 마지막 자리를 한 칸 옮긴다(아스트라 GB4 — 발급이 무작위라 드물게 같은 값이 나왔다).
  const wrong=index=>{const plain=issued.code.replace(/-/g,''),made=plain.slice(0,8)+[...'0123'].map((_,i)=>INVITE_CODE_ALPHABET[(index*7+i*3+5)%32]).join('');return made===plain?made.slice(0,11)+INVITE_CODE_ALPHABET[(INVITE_CODE_ALPHABET.indexOf(made[11])+1)%32]:made;};
  let blocked=null;for(let i=0;i<40&&!blocked;i++){const tried=await f.open(wrong(i));if(tried.status===429)blocked=i;else assert.equal(tried.status,401,tried.text);}
  assert.ok(blocked!==null&&blocked>=5,'손님 열기: 틀린 코드가 쌓이면 429');
  assert.equal((await f.open(issued.code)).status,429,'막힌 동안은 맞는 코드도 받지 않는다');
  let looked=null;for(let i=0;i<40&&looked===null;i++){const tried=await f.inspect(wrong(i).toLowerCase());if(tried.status===429)looked=i;else assert.equal(tried.status,403,tried.text);}
  assert.ok(looked!==null&&looked>=5,'공통 조회: 틀린 코드가 쌓이면 429');
});

test('링크를 새로 만들거나 닫거나 기한이 지나거나 보관하면 앞 코드로는 열리지 않는다',async t=>{
  const f=await fixture(t),id=(await f.create()).data.project.id;
  const first=await f.invite(id),second=await f.invite(id);
  assert.notEqual(first.code,second.code);
  assert.equal((await f.open(first.code)).status,401,'새 초대 뒤 앞 코드');
  assert.equal((await f.open(first.invite)).status,401,'새 초대 뒤 앞 링크');
  assert.equal((await f.open(second.code)).status,200,'새 코드');
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  assert.equal((await f.staff('/api/client-projects/'+id+'/revoke',{body:{revision:row.revision}})).status,200);
  assert.equal((await f.open(second.code)).status,401,'접근을 끊은 뒤 코드');
  assert.equal((await f.inspect(second.code)).status,403,'접근을 끊은 뒤 공통 조회');
  const third=await f.invite(id),stored=f.app.store.get('clientProjects',id);
  f.app.store.put('clientProjects',id,{...stored,inviteExpiresAt:'2000-01-01T00:00:00Z'});
  assert.equal((await f.open(third.code)).status,401,'기한 지난 코드');
  // 기한을 읽지 못하는 초대(빈 칸 · 깨진 날짜)도 끝난 것으로 본다: 링크 · 코드 · 공통 조회 모두 닫힌다(12-19 검수 GA1).
  for(const broken of [null,'','not-a-date']){
    f.app.store.put('clientProjects',id,{...stored,inviteExpiresAt:broken});
    assert.equal((await f.open(third.code)).status,401,'기한을 읽지 못하는 코드 '+JSON.stringify(broken));
    assert.equal((await f.open(third.invite)).status,401,'기한을 읽지 못하는 링크 '+JSON.stringify(broken));
    assert.equal((await f.inspect(third.code)).status,403,'공통 조회도 닫힌다 '+JSON.stringify(broken));
  }
  f.app.store.put('clientProjects',id,stored);
  assert.equal((await f.open(third.code)).status,200,'기한을 되돌리면 다시 열린다');
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const archived=await f.staff('/api/client-projects/'+id,{body:{title:row.title,customerName:row.customerName,summary:'',revision:row.revision,stage:'archived'}});assert.equal(archived.status,200,archived.text);
  assert.equal((await f.open(third.code)).status,401,'보관한 뒤 코드');
});

test('공개 의뢰서의 접수증 링크를 다시 만들면 직원이 만든 코드도 함께 끝난다(설계 검토 CA5)',async t=>{
  const f=await fixture(t),call=f.customer();
  const draft=(await call('/pulse/api/request/start',{body:{}})).data.draft;
  const sent=await call('/pulse/api/request/submit',{body:{answers:ANSWERS},csrf:draft.csrf});assert.equal(sent.status,201,sent.text);
  const issued=await f.invite(sent.data.projectId);
  assert.equal((await f.open(issued.code)).status,200);
  const again=await call('/pulse/api/request/submit',{body:{answers:ANSWERS},csrf:draft.csrf});assert.equal(again.status,201,again.text);assert.equal(again.data.duplicate,true);
  assert.equal((await f.open(issued.code)).status,401,'접수증 링크를 다시 만든 뒤 앞 코드');
});

test('크몽 주문으로 만들면 프로젝트와 크몽 선결제가 한 번에 적히고, 막히면 프로젝트도 남지 않는다',async t=>{
  const f=await fixture(t),count=()=>f.app.store.all('clientProjects').length;
  const made=await f.create({kmong:{orderNo:'KM-20261218-0001',package:'s30',paidOn:'2026-12-17'}});assert.equal(made.status,201,made.text);
  const request=made.data.project.studio.request;
  assert.equal(request.status,'writing');assert.equal(request.answers.package,'s30','산 구성으로 잠근다');
  assert.equal(request.payment.status,'confirmed');assert.equal(request.payment.prepaid,true);assert.equal(request.payment.channel,'kmong');assert.equal(request.payment.kmongOrderNo,'KM-20261218-0001');assert.equal(request.payment.paidOn,'2026-12-17');
  assert.equal(request.payment.dueDate,undefined,'받으실 날은 의뢰서를 확인할 때 센다(GC4)');
  assert.equal(count(),1);
  const dup=await f.create({kmong:{orderNo:'km-20261218-0001',package:'s15'}});assert.equal(dup.status,409,dup.text);
  assert.equal(count(),1,'겹치는 주문 번호면 프로젝트도 만들지 않는다');
  for(const kmong of [{orderNo:'KM-20261218-0002'},{orderNo:'',package:'s15'},{orderNo:'KM-20261218-0003',package:'s90'},{orderNo:'KM-20261218-0004',package:'s15',extra:1}]){
    const bad=await f.create({kmong});assert.equal(bad.status,400,JSON.stringify(kmong)+' '+bad.text);
  }
  assert.equal(count(),1,'칸이 틀리면 프로젝트도 만들지 않는다');
});

test('크몽 주문 방: 손님은 코드로 들어와 결제 차례 없이 의뢰서를 쓰고, 앞 구성을 실어 저장해도 산 구성으로 맞춰지고 보내기는 돌려보내며 결제가 남는다',async t=>{
  const f=await fixture(t),id=(await f.create({kmong:{orderNo:'KM-20261218-0101',package:'s30'}})).data.project.id;
  const issued=await f.invite(id),opened=await f.open(issued.code);assert.equal(opened.status,200);
  const call=opened.call,room=async()=>(await call('/pulse/api/project')).data;
  let state=await room();
  assert.equal(state.project.studio.request.status,'writing');
  assert.equal(state.project.studio.request.payment.prepaid,true,'손님 보기에 크몽 선결제');
  const act=async body=>{state=await room();return call('/pulse/api/studio',{body:{revision:state.project.revision,...body},csrf:state.csrf});};
  const saved=await act({action:'request_save',answers:{...ANSWERS,package:'s15'}});assert.equal(saved.status,200,saved.text);
  let stored=f.app.store.get('clientProjects',id).studio.request;
  assert.equal(stored.answers.package,'s30','쓰는 중에 실어 온 앞 구성은 산 구성으로 맞춘다(설계 검토 CA6)');
  assert.equal(stored.payment.status,'confirmed','저장해도 결제가 남는다');
  // 보내기는 바꿔치지 않는다: 앞 구성으로 보내면 409로 돌려보내고 쓰는 중 그대로 둔다. 화면이 산 구성으로 맞춘 뒤 다시 보내면 받는다(구현 검수 B1).
  const bounced=await act({action:'request_submit',answers:{...ANSWERS,package:'s15'}});assert.equal(bounced.status,409,bounced.text);assert.match(bounced.data.error,/결제하신 구성으로 맞췄어요/);
  assert.equal(f.app.store.get('clientProjects',id).studio.request.status,'writing','돌려보낸 보내기는 접수되지 않는다');
  const submitted=await act({action:'request_submit',answers:{...ANSWERS,package:'s30'}});assert.equal(submitted.status,200,submitted.text);
  stored=f.app.store.get('clientProjects',id).studio.request;
  assert.equal(stored.status,'submitted');assert.match(stored.number,/^P-\d{4}-[0-9A-F]{4}$/);assert.equal(stored.answers.package,'s30');assert.equal(stored.payment.status,'confirmed');
  const later=await act({action:'request_save',answers:{...ANSWERS,package:'s15'}});assert.equal(later.status,409,'보낸 뒤에는 다른 구성을 지금처럼 막는다');
  const row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const confirmed=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'request_confirm'}});assert.equal(confirmed.status,200,confirmed.text);
  assert.match(f.app.store.get('clientProjects',id).studio.request.payment.dueDate,/^\d{4}-\d{2}-\d{2}$/,'의뢰서를 확인할 때 받으실 날을 센다');
});

test('쓰는 중 크몽 선결제: 틀이 없으면 새 의뢰 흐름에만 만들고, 잘못 적으면 취소한 뒤 다른 구성으로 다시 적는다',()=>{
  const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-18T01:00:00.000Z'};
  const act=(studio,input,{staff=true,row={stage:'received',messages:[],versions:[]}}={})=>applyRequestAction({studio,row,input,staff,stamp,hasKmongOrderNo:()=>false});
  const prepaid={action:'payment_confirm',prepaid:true,channel:'kmong',kmongOrderNo:'KM-20261218-0201',package:'s15'};
  const fresh=emptyPulseStudio();act(fresh,prepaid);
  assert.equal(fresh.request.status,'writing');assert.equal(fresh.request.payment.prepaid,true);assert.equal(fresh.request.answers.package,'s15');
  const used={...emptyPulseStudio(),scenes:[{id:'s1'}]};
  assert.throws(()=>act(used,prepaid),{status:409},'이미 작업이 오간 옛 흐름에는 틀을 만들지 않는다');assert.equal(used.request,undefined);
  assert.throws(()=>act(emptyPulseStudio(),prepaid,{staff:false}),{status:403},'손님은 결제를 적지 못한다');
  assert.throws(()=>act(emptyPulseStudio(),{...prepaid,package:undefined}),{status:400},'구성이 없으면 막는다');
  act(fresh,{action:'payment_cancel',note:'구성을 잘못 골랐어요'});
  assert.equal(fresh.request.payment.status,'cancelled');
  act(fresh,{...prepaid,package:'s60'});
  assert.equal(fresh.request.payment.status,'confirmed');assert.equal(fresh.request.answers.package,'s60','취소한 뒤 다른 구성으로 다시 적는다(설계 검토 CA7)');
  const writing={...emptyPulseStudio(),request:{schemaVersion:1,number:'',status:'writing',answers:{...emptyRequestAnswers(),package:'s30'},files:[],asks:[],notes:[],rounds:[]}};
  act(writing,prepaid);assert.equal(writing.request.answers.package,'s15','쓰는 중 의뢰서에도 산 구성으로 잠근다');
});
