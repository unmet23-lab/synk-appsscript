// ACADEMY 강사 명부(2026-12-18) 서버 시험. 설계 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 3절과 8절.
// 이 시험의 강사, 연락처, 기관은 모두 합성이다. 실제 강사 정보는 회사 서버에만 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {request} from 'node:http';
import {Store} from './store.mjs';
import {createCompanyApp} from './server.mjs';
import {createShiftTrainers,normalizeTrainer,TRAINER_KIND,TRAINER_CREATE_KIND,TRAINER_EDIT_FIELDS,TRAINER_LIMITS} from './shift-trainers.mjs';

const synthetic=(over={})=>({name:'합성 강사 가',stage:'active',kind:'freelance',cohort:'1기',phone:'010-0000-0001',email:'ga@trainers-synthetic.test',homeRegion:'서울 마포구',
  regions:['seoul','online'],subjects:[{key:'docs',level:'can'},{key:'ai-basics',level:'certified',certifiedAt:'2026-12-01',expiresAt:'2027-06-01'}],audiences:['office','public'],
  feeWish:150000,feeNote:'교통비 별도',availability:'평일 오후',career:'합성 경력 한 줄',credentials:'합성 자격',links:[{label:'포트폴리오',url:'https://example.test/ga'}],
  history:[{date:'2026-11-20',org:'합성 구청',subject:'AI 문서',hours:3,learners:20,note:''}],evaluations:[{date:'2026-11-21',kind:'demo',score:8.5,note:'목소리가 또렷함'}],
  nextAction:{date:'2026-12-20',text:'1월 일정 묻기'},consent:'agreed',consentAt:'2026-12-01',note:'',...over});
// 저장되는 꼴(서버 칸 포함)로 정확히 bytes 바이트가 되는 합성 강사. 강의 이력으로 채운 뒤 메모를 a로 채워 맞춘다(시험 시계의 때와 id는 길이가 같다).
function sizedTrainer(adminId,bytes){
  const at='2026-12-18T00:00:00.000Z',size=trainer=>Buffer.byteLength(JSON.stringify({id:'tr_'+'0'.repeat(16),revision:1,...normalizeTrainer(trainer),archived:false,createdAt:at,updatedAt:at,createdBy:adminId,updatedBy:adminId}));
  const row=i=>({date:'2026-11-20',org:`합성 기관 ${i}`,subject:'AI 문서',hours:2,learners:10,note:'가'.repeat(300)});
  let n=1;while(size(synthetic({note:'',history:Array.from({length:n+1},(_,i)=>row(i))}))<=bytes-3000)n++;
  const base=synthetic({note:'',history:Array.from({length:n+1},(_,i)=>row(i))}),pad=bytes-size(base);
  assert.ok(pad>=0&&pad<3000,'메모 한도(3,000자) 안에서 맞춘다');
  const out={...base,note:'a'.repeat(pad)};
  assert.equal(size(out),bytes);
  return out;
}
const refuses=(fn,{status=400,code,message}={})=>assert.throws(fn,error=>error.status===status&&(!code||error.code===code)&&(!message||message.test(error.message)),`${status} ${code||''} ${message||''}`);

async function serviceFixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-shift-trainers-'));
  const store=new Store(directory);
  t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  let tick=0;const clock=()=>new Date(Date.UTC(2026,11,18,0,0,tick++)).toISOString();
  const admin=store.createUser({name:'합성 관리자',email:'admin@trainers-synthetic.test',role:'admin'});
  const member=store.createUser({name:'합성 직원',email:'member@trainers-synthetic.test',role:'member'});
  return {store,svc:createShiftTrainers({store,clock}),admin,member};
}

test('관리자만 읽고 쓴다: 직원은 403, 꺼진 계정과 없는 사람은 401',async t=>{
  const {store,svc,admin,member}=await serviceFixture(t);
  refuses(()=>svc.list(member),{status:403,code:'SYNK_TRAINERS_ADMIN'});
  refuses(()=>svc.create(member,{requestId:randomUUID(),trainer:synthetic()}),{status:403,code:'SYNK_TRAINERS_ADMIN'});
  refuses(()=>svc.list({id:'nobody'}),{status:401,code:'SYNK_TRAINERS_LOGIN'});
  refuses(()=>svc.list(null),{status:401});
  // 고치기 · 보관 · 되살리기 · 아주 지우기도 같은 관문이다.
  const row=svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}).item;
  for(const [who,status,code] of [[member,403,'SYNK_TRAINERS_ADMIN'],[null,401,'SYNK_TRAINERS_LOGIN'],[{id:'nobody'},401,'SYNK_TRAINERS_LOGIN']]){
    refuses(()=>svc.update(who,row.id,{revision:1,trainer:row}),{status,code});
    refuses(()=>svc.archive(who,row.id,{revision:1}),{status,code});
    refuses(()=>svc.restore(who,row.id,{revision:1}),{status,code});
    refuses(()=>svc.remove(who,row.id,1),{status,code});
  }
  assert.equal(store.get(TRAINER_KIND,row.id).revision,1,'막힌 요청은 아무것도 바꾸지 않았다');
  const keep=store.get('users',admin.id);
  // 역할을 거두면 세션이 들고 있던 관리자 객체(admin)로도 바로 403이다(저장소에서 역할까지 다시 읽는다).
  store.put('users',admin.id,{...keep,role:'member'});
  refuses(()=>svc.list(admin),{status:403,code:'SYNK_TRAINERS_ADMIN'});
  refuses(()=>svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}),{status:403,code:'SYNK_TRAINERS_ADMIN'});
  refuses(()=>svc.archive(admin,row.id,{revision:1}),{status:403,code:'SYNK_TRAINERS_ADMIN'});
  store.put('users',admin.id,{...keep,active:false});
  refuses(()=>svc.list(admin),{status:401,code:'SYNK_TRAINERS_LOGIN'});
});

test('새 강사: 같은 요청은 한 번만 만들고, 본문이 다르면 409. 본문의 서버 칸은 읽지 않아 늘 보관하지 않은 판 1로 시작한다',async t=>{
  const {svc,admin}=await serviceFixture(t);
  const requestId=randomUUID();
  const first=svc.create(admin,{requestId,trainer:{...synthetic(),id:'tr_aaaaaaaaaaaaaaaa',revision:99,archived:true,createdAt:'2020-01-01T00:00:00.000Z',createdBy:'someone',updatedBy:'someone',updatedAt:'x'}});
  assert.equal(first.created,true);assert.match(first.item.id,/^tr_[a-z0-9]{16}$/);assert.notEqual(first.item.id,'tr_aaaaaaaaaaaaaaaa');
  assert.equal(first.item.revision,1);assert.equal(first.item.archived,false);assert.equal(first.item.createdBy,admin.id);assert.notEqual(first.item.createdAt,'2020-01-01T00:00:00.000Z');
  // 과목은 정해진 차례로 맞춘다(ai-basics가 docs 앞)
  assert.deepEqual(first.item.subjects.map(s=>s.key),['ai-basics','docs']);
  const again=svc.create(admin,{requestId,trainer:synthetic()});
  assert.equal(again.created,false);assert.equal(again.item.id,first.item.id);
  refuses(()=>svc.create(admin,{requestId,trainer:synthetic({name:'다른 이름'})}),{status:409,code:'SYNK_TRAINERS_REQUEST_REUSED'});
  refuses(()=>svc.create(admin,{requestId:'not-a-uuid',trainer:synthetic()}),{status:400});
  refuses(()=>svc.create(admin,{requestId:randomUUID(),trainer:synthetic(),extra:1}),{status:400});
  refuses(()=>svc.create(admin,{requestId:randomUUID(),trainer:{...synthetic(),secret:'x'}}),{status:400,message:/꼴을 확인/});
  // 새 강사는 이름만 있어도 된다. 빠진 칸은 기본값(후보, 외부 강사, 동의 모름)
  const minimal=svc.create(admin,{requestId:randomUUID(),trainer:{name:'합성 강사 나'}}).item;
  assert.equal(minimal.stage,'candidate');assert.equal(minimal.kind,'freelance');assert.equal(minimal.consent,'unknown');assert.equal(minimal.nextAction,null);assert.equal(minimal.feeWish,null);
  const listed=svc.list(admin);
  assert.deepEqual(listed.items.map(item=>item.name),['합성 강사 가','합성 강사 나']);
  assert.equal(listed.archivedCount,0);assert.equal(listed.total,2);assert.equal(listed.limit,300);
  assert.deepEqual(listed.options.regions.at(-1),'online');assert.equal(listed.options.regions.length,18);
});

test('목록 차례는 단계 차례, 같은 단계는 이름 차례다. 만든 차례나 단계 이름의 글자 차례가 아니다',async t=>{
  const {svc,admin}=await serviceFixture(t);
  // 만든 차례(가 마 나 다 라), 이름 차례(가 나 다 라 마), 단계 영문 차례(candidate lead resting training)가 모두 단계 차례와 어긋나게 고른다.
  for(const [name,stage] of [['합성 강사 가','resting'],['합성 강사 마','training'],['합성 강사 나','training'],['합성 강사 다','lead'],['합성 강사 라','candidate']])
    svc.create(admin,{requestId:randomUUID(),trainer:synthetic({name,stage})});
  assert.deepEqual(svc.list(admin).items.map(item=>item.name),['합성 강사 다','합성 강사 나','합성 강사 마','합성 강사 라','합성 강사 가']);
});

test('고치기: 편집 칸이 모두 있어야 하고(서버 칸은 있어도 된다), 판이 다르면 409와 최신 판',async t=>{
  const {store,svc,admin}=await serviceFixture(t);
  const item=svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}).item;
  for(const field of TRAINER_EDIT_FIELDS){const {[field]:_drop,...missing}=item;refuses(()=>svc.update(admin,item.id,{revision:1,trainer:missing}),{status:400,message:/전체를 보내야/});}
  // 비울 수 없는 칸에 null을 보내 이력 · 동의 철회 같은 운영 기록을 덮지 못한다(희망 강사료 · 다음 할 일만 null을 받는다).
  for(const field of TRAINER_EDIT_FIELDS.filter(key=>!['feeWish','nextAction'].includes(key)))refuses(()=>svc.update(admin,item.id,{revision:1,trainer:{...item,[field]:null}}),{status:400,message:/꼴을 확인/});
  assert.deepEqual(store.get(TRAINER_KIND,item.id),item,'막힌 고치기는 저장된 문서(판, 이력, 동의, 평가)를 그대로 둔다');
  // 본문의 서버 칸(id, 판, 보관, 만든 때와 사람, 고친 때와 사람)은 다른 값을 보내도 읽지 않는다.
  const forged='2020-01-01T00:00:00.000Z';
  const updated=svc.update(admin,item.id,{revision:1,trainer:{...item,stage:'lead',archived:true,revision:50,id:'tr_bbbbbbbbbbbbbbbb',createdAt:forged,createdBy:'someone',updatedAt:forged,updatedBy:'someone'}}).item;
  assert.equal(updated.revision,2);assert.equal(updated.stage,'lead');assert.equal(updated.archived,false,'본문의 보관 칸은 읽지 않는다');
  assert.equal(updated.id,item.id);assert.equal(updated.createdAt,item.createdAt);assert.equal(updated.createdBy,admin.id);assert.equal(updated.updatedBy,admin.id);
  assert.notEqual(updated.updatedAt,item.updatedAt);assert.notEqual(updated.updatedAt,forged);
  assert.equal(store.get(TRAINER_KIND,'tr_bbbbbbbbbbbbbbbb'),null);assert.deepEqual(store.get(TRAINER_KIND,item.id),updated);
  assert.throws(()=>svc.update(admin,item.id,{revision:1,trainer:{...item,stage:'resting'}}),error=>error.status===409&&error.code==='SYNK_TRAINERS_CONFLICT'&&error.current.revision===2&&error.current.stage==='lead');
  refuses(()=>svc.update(admin,item.id,{revision:0,trainer:item}),{status:400});
  refuses(()=>svc.update(admin,item.id,{revision:2,trainer:item,extra:true}),{status:400});
  refuses(()=>svc.update(admin,'tr_zzzzzzzzzzzzzzzz',{revision:1,trainer:item}),{status:404,code:'SYNK_TRAINERS_NOT_FOUND'});
  refuses(()=>svc.update(admin,'../x',{revision:1,trainer:item}),{status:404});
  assert.deepEqual(store.get(TRAINER_KIND,item.id),updated,'409 · 400 · 404도 저장된 문서를 그대로 둔다');
  for(const field of TRAINER_EDIT_FIELDS)assert.ok(Object.hasOwn(updated,field),field);
  assert.deepEqual([updated.feeWish,updated.history,updated.consent,updated.evaluations],[item.feeWish,item.history,item.consent,item.evaluations],'고친 칸 밖은 보낸 그대로다');
  const cleared=svc.update(admin,item.id,{revision:2,trainer:{...updated,feeWish:null,nextAction:null}}).item;
  assert.deepEqual([cleared.revision,cleared.feeWish,cleared.nextAction],[3,null,null]);
});

test('보관과 되살리기: 판이 다르면 409, 이미 그 상태면 판을 올리지 않는다. 목록은 보관한 강사를 따로 센다',async t=>{
  const {svc,admin}=await serviceFixture(t);
  const item=svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}).item;
  refuses(()=>svc.archive(admin,item.id,{revision:5}),{status:409,code:'SYNK_TRAINERS_CONFLICT'});
  refuses(()=>svc.archive(admin,item.id,{revision:1,note:'x'}),{status:400});
  const archived=svc.archive(admin,item.id,{revision:1}).item;
  assert.equal(archived.archived,true);assert.equal(archived.revision,2);
  const twice=svc.archive(admin,item.id,{revision:2});
  assert.deepEqual([twice.item.revision,twice.changed],[2,false],'두 번 눌러도 판이 헛돌지 않고 바뀌지 않았다고 알린다');
  assert.equal(svc.list(admin).items.length,0);assert.equal(svc.list(admin).archivedCount,1);
  assert.deepEqual(svc.list(admin,{archived:true}).items.map(row=>row.id),[item.id]);
  assert.throws(()=>svc.restore(admin,item.id,{revision:1}),error=>error.status===409&&error.code==='SYNK_TRAINERS_CONFLICT'&&error.current.revision===2);
  const restored=svc.restore(admin,item.id,{revision:2}).item;
  assert.equal(restored.archived,false);assert.equal(restored.revision,3);
  const again=svc.restore(admin,item.id,{revision:3});
  assert.deepEqual([again.item.revision,again.item.archived,again.changed],[3,false,false],'이미 활동 중이면 되살리기도 판을 올리지 않는다');
  refuses(()=>svc.restore(admin,item.id,{revision:3,note:'x'}),{status:400});
  refuses(()=>svc.restore(admin,item.id,{}),{status:400});
  for(const action of ['archive','restore'])refuses(()=>svc[action](admin,'tr_zzzzzzzzzzzzzzzz',{revision:1}),{status:404,code:'SYNK_TRAINERS_NOT_FOUND'});
});

test('아주 지우기: 보관한 강사만, 보던 판일 때만. 같은 요청이 다시 와도 되살아나지 않고(410) 요청 기록에 개인 정보가 남지 않는다',async t=>{
  const {store,svc,admin}=await serviceFixture(t);
  const requestId=randomUUID(),item=svc.create(admin,{requestId,trainer:synthetic()}).item;
  const other=svc.create(admin,{requestId:randomUUID(),trainer:synthetic({name:'합성 강사 다',phone:'010-0000-0003'})}).item;
  refuses(()=>svc.remove(admin,item.id,1),{status:409,code:'SYNK_TRAINERS_NOT_ARCHIVED'});
  svc.archive(admin,item.id,{revision:1});
  refuses(()=>svc.remove(admin,item.id,1),{status:409,code:'SYNK_TRAINERS_CONFLICT'});
  // 다른 창이 되살린 뒤 옛 판(보관했던 판 2)으로 지우면 보관 여부보다 판을 먼저 보아 최신 판과 함께 409다.
  svc.restore(admin,item.id,{revision:2});
  assert.throws(()=>svc.remove(admin,item.id,2),error=>error.status===409&&error.code==='SYNK_TRAINERS_CONFLICT'&&error.current.revision===3&&error.current.archived===false);
  svc.archive(admin,item.id,{revision:3});
  assert.deepEqual(svc.remove(admin,item.id,4),{removed:item.id});
  assert.equal(store.get(TRAINER_KIND,item.id),null);
  assert.equal(store.get(TRAINER_KIND,other.id)?.name,'합성 강사 다','다른 강사는 그대로다');
  const records=store.all(TRAINER_CREATE_KIND),gone=records.filter(row=>row.deleted),live=records.filter(row=>!row.deleted);
  assert.equal(gone.length,1);assert.deepEqual(Object.keys(gone[0]).sort(),['deleted','deletedAt','key']);
  assert.deepEqual(live.map(row=>row.itemId),[other.id],'다른 강사의 만들기 요청 기록은 남는다');
  assert.equal(JSON.stringify(records).includes('합성 강사'),false);assert.equal(JSON.stringify(records).includes('010-0000-000'),false);
  refuses(()=>svc.create(admin,{requestId,trainer:synthetic()}),{status:410,code:'SYNK_TRAINERS_GONE'});
  refuses(()=>svc.remove(admin,item.id,2),{status:404});
});

test('칸 검사: 지역, 과목, 인정 날짜, 링크, 길이, 동의, 연락처, 숨은 문자',()=>{
  const bad=(over,message)=>refuses(()=>normalizeTrainer(synthetic(over)),{status:400,message});
  bad({regions:['seoul','mars']},/출강 지역/);
  bad({regions:['seoul','seoul']},/출강 지역/);
  bad({audiences:['alien']},/가르쳐 본 대상/);
  bad({subjects:[{key:'cooking',level:'can'}]},/강의 과목/);
  bad({subjects:[{key:'docs',level:'can'},{key:'docs',level:'assignable'}]},/같은 과목/);
  bad({subjects:[{key:'docs',level:'master'}]},/과목 단계/);
  bad({subjects:[{key:'docs',level:'certified'}]},/인정 받은 날과 끝나는 날/);
  bad({subjects:[{key:'docs',level:'certified',certifiedAt:'2026-12-01',expiresAt:'2026-11-01'}]},/앞서요/);
  bad({subjects:[{key:'docs',level:'certified',certifiedAt:'2026-02-30',expiresAt:'2026-12-01'}]},/날짜를 확인/);
  bad({subjects:[{key:'docs',level:'can',extra:1}]},/강의 과목/);
  bad({links:[{label:'x',url:'javascript:alert(1)'}]},/링크 주소/);
  bad({links:[{label:'x',url:'https://user:pw@example.test/'}]},/링크 주소/);
  bad({links:Array.from({length:7},(_,i)=>({label:'x',url:`https://example.test/${i}`}))},/링크은\(는\) 6개까지/);
  bad({name:'가'.repeat(41)},/이름은\(는\) 40자/);
  bad({name:'  '},/이름을\(를\) 적어/);
  bad({name:'이름\n둘째 줄'},/쓸 수 없는 글자/);
  bad({note:'메모‮뒤집기'},/쓸 수 없는 글자/);
  bad({consent:'maybe'},/동의 상태/);
  bad({stage:'boss'},/단계를 확인/);
  bad({phone:'전화 없음'},/전화번호는/);
  bad({email:'not-an-email'},/메일 주소/);
  bad({feeWish:-1},/희망 강사료/);
  bad({feeWish:1.5},/희망 강사료/);
  bad({feeWish:'150000'},/희망 강사료/);
  bad({history:[{date:'2026-11-20',org:'',subject:'',hours:1}]},/강의한 곳이나 주제/);
  bad({evaluations:[{date:'2026-11-21',kind:'gossip',score:1}]},/평가 갈래/);
  bad({evaluations:[{date:'2026-11-21',kind:'demo',score:11}]},/점수/);
  bad({nextAction:{date:'2026-12-20',text:'x',owner:'me'}},/다음 할 일/);
  // 받는 것: 여러 줄 메모, 아무 단계 과목에 적은 날짜, 빈 다음 할 일은 null, 숫자 빈칸은 null
  const ok=normalizeTrainer(synthetic({note:'첫 줄\r\n둘째 줄',subjects:[{key:'video',level:'can',certifiedAt:'2026-01-01',expiresAt:''}],nextAction:{date:'',text:''},feeWish:null,history:[{date:'',org:'합성 학교',subject:'',hours:'',learners:null,note:''}]}));
  assert.equal(ok.note,'첫 줄\n둘째 줄');assert.equal(ok.subjects[0].certifiedAt,'2026-01-01');assert.equal(ok.nextAction,null);assert.equal(ok.feeWish,null);assert.equal(ok.history[0].hours,null);
  bad({evaluations:[{date:'',kind:'class',score:7.25,note:''}]},/소수 한 자리/);
  bad({history:[{date:'',org:'합성 학교',subject:'',hours:1.25,learners:null,note:''}]},/소수 한 자리/);
  assert.equal(normalizeTrainer(synthetic({evaluations:[{date:'',kind:'class',score:9.5,note:''}]})).evaluations[0].score,9.5,'소수 한 자리는 그대로 받는다');
  bad({note:'첫째\t둘째'},/쓸 수 없는 글자/);
  bad({career:'경력\t탭'},/쓸 수 없는 글자/);
});

test('한 사람 문서는 64KB까지, 명부는 보관한 사람까지 300명. 되살리기는 수가 그대로라 막히지 않는다',async t=>{
  const {store,svc,admin}=await serviceFixture(t);
  // 저장되는 꼴(서버 칸 포함) 그대로 바이트를 재어, 정확히 65,536바이트는 받고 65,537바이트는 막는다. 막히는 문서는 글자 수로는 한도 밑이다.
  const exact=sizedTrainer(admin.id,TRAINER_LIMITS.docBytes);
  assert.equal(svc.create(admin,{requestId:randomUUID(),trainer:exact}).created,true);
  const over={...exact,note:exact.note+'a'};
  assert.ok(JSON.stringify(over).length<TRAINER_LIMITS.docBytes,'글자 수로 재면 한도 안이다');
  refuses(()=>svc.create(admin,{requestId:randomUUID(),trainer:over}),{status:400,code:'SYNK_TRAINERS_TOO_BIG'});
  // 고치기도 같은 한도다. 이력이 쌓여 커지는 쪽이 고치기라, 정확히 65,536바이트로 고치면 받고 한 바이트 넘으면 막아 아무것도 바꾸지 않는다.
  const small=svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}).item;
  assert.equal(svc.update(admin,small.id,{revision:1,trainer:exact}).item.revision,2);
  assert.equal(Buffer.byteLength(JSON.stringify(store.get(TRAINER_KIND,small.id))),TRAINER_LIMITS.docBytes);
  refuses(()=>svc.update(admin,small.id,{revision:2,trainer:over}),{status:400,code:'SYNK_TRAINERS_TOO_BIG'});
  assert.deepEqual([store.get(TRAINER_KIND,small.id).revision,store.get(TRAINER_KIND,small.id).note],[2,exact.note],'막힌 고치기는 아무것도 바꾸지 않는다');
  for(const row of store.all(TRAINER_KIND))store.remove(TRAINER_KIND,row.id);
  const keptRequest=randomUUID(),kept=svc.create(admin,{requestId:keptRequest,trainer:synthetic()}).item;
  svc.archive(admin,kept.id,{revision:1});
  // 나머지 299명은 저장소에 바로 채운다(같은 꼴)
  for(let i=0;i<TRAINER_LIMITS.trainers-1;i++){const id='tr_'+String(i).padStart(16,'0');store.put(TRAINER_KIND,id,{...kept,id,name:`합성 강사 ${i}`,archived:false,revision:1});}
  assert.equal(store.count(TRAINER_KIND),300);
  refuses(()=>svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}),{status:400,code:'SYNK_TRAINERS_LIMIT'});
  // 응답을 못 받아 같은 요청을 다시 보내면 가득 찬 뒤에도 만든 강사를 돌려준다(요청 기록을 한도보다 먼저 본다).
  const retry=svc.create(admin,{requestId:keptRequest,trainer:synthetic()});
  assert.deepEqual([retry.created,retry.item.id],[false,kept.id]);
  assert.equal(svc.restore(admin,kept.id,{revision:2}).item.archived,false,'되살리기는 한도에 걸리지 않는다');
  svc.archive(admin,kept.id,{revision:3});svc.remove(admin,kept.id,4);
  assert.equal(svc.create(admin,{requestId:randomUUID(),trainer:synthetic()}).created,true,'아주 지우면 자리가 빈다');
});

test('보관과 되살리기도 64KB를 넘기지 않는다: 판이 두 자리로 늘며 커지는 되살리기는 막고 아무것도 바꾸지 않는다',async t=>{
  const {store,svc,admin}=await serviceFixture(t);
  const id='tr_'+'s'.repeat(16),at='2026-12-18T00:00:00.000Z';
  const trainer=sizedTrainer(admin.id,TRAINER_LIMITS.docBytes);
  store.put(TRAINER_KIND,id,{id,revision:8,...normalizeTrainer(trainer),archived:false,createdAt:at,updatedAt:at,createdBy:admin.id,updatedBy:admin.id});
  assert.equal(Buffer.byteLength(JSON.stringify(store.get(TRAINER_KIND,id))),TRAINER_LIMITS.docBytes);
  const archived=svc.archive(admin,id,{revision:8}).item;
  assert.equal(Buffer.byteLength(JSON.stringify(archived)),TRAINER_LIMITS.docBytes-1,'판 9, true로 한 바이트 줄었다');
  refuses(()=>svc.restore(admin,id,{revision:9}),{status:400,code:'SYNK_TRAINERS_TOO_BIG'});
  assert.deepEqual([store.get(TRAINER_KIND,id).revision,store.get(TRAINER_KIND,id).archived],[9,true]);
});

async function serverFixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-shift-trainers-app-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const person=(name,email,role,csrf)=>{const row=app.store.createUser({name,email,role,teamId:'team-a'});return {row,id:row.id,csrf,token:app.store.mint('session',row.id,{csrfToken:csrf},120)};};
  const admin=person('합성 관리자','admin@trainers-synthetic.test','admin','csrf-admin'),member=person('합성 직원','member@trainers-synthetic.test','member','csrf-member');
  // 브라우저처럼 읽기는 Origin과 CSRF 토큰 없이 보낸다(읽기가 둘을 요구하면 막혀 드러난다). 쓰기의 기본 Origin은 회사 주소로 설정한 origin이다.
  // 회사 서버는 설정한 주소(운영에서는 https 회사 주소)와 견주고, 시험 서버가 실제로 묶인 포트는 브라우저가 보는 주소가 아니다.
  const call=async(who,path,{body,raw,method=body===undefined&&raw===undefined?'GET':'POST',origin,csrf,headers={}}={})=>{
    const write=!['GET','HEAD'].includes(method);
    if(origin===undefined)origin=write?app.origin:'';
    if(csrf===undefined)csrf=write?who?.csrf:'';
    const response=await fetch(base+path,{method,headers:{...(who?{Cookie:'synk_company_session='+who.token}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(origin?{Origin:origin}:{}),...(body!==undefined||raw!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw!==undefined?raw:body===undefined?undefined:JSON.stringify(body)});
    const text=await response.text();let data=null;try{data=JSON.parse(text);}catch{}
    return {status:response.status,data,cache:response.headers.get('cache-control')};
  };
  return {app,base,admin,member,call};
}

test('경로: 관리자 세션만, 체험 요청은 읽기도 403, 모르는 조회값과 방법은 막고 모든 응답은 no-store',async t=>{
  const {member,admin,call}=await serverFixture(t);
  const none=await call(null,'/api/shift-trainers');assert.equal(none.status,401);assert.equal(none.cache,'no-store');
  const staff=await call(member,'/api/shift-trainers');assert.equal(staff.status,403);assert.equal(staff.data.code,'SYNK_TRAINERS_ADMIN');assert.equal(staff.cache,'no-store');
  const ok=await call(admin,'/api/shift-trainers');assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.deepEqual(ok.data.items,[]);
  const demo=await call(admin,'/api/shift-trainers',{headers:{'x-synk-demo':'1'}});assert.equal(demo.status,403);assert.equal(demo.data.code,'SYNK_TRAINERS_DEMO');assert.equal(demo.cache,'no-store');
  assert.equal((await call(admin,'/api/shift-trainers?demo=1')).status,403);
  assert.equal((await call(admin,'/api/shift-trainers?x=1')).status,400);
  assert.equal((await call(admin,'/api/shift-trainers?archived=2')).status,400);
  assert.equal((await call(admin,'/api/shift-trainers?archived=1&archived=1')).status,400);
  assert.equal((await call(admin,'/api/shift-trainers?archived=1')).status,200);
  assert.equal((await call(admin,'/api/shift-trainers/tr_bad')).status,404);
  assert.equal((await call(admin,'/api/shift-trainers',{method:'PATCH',body:{}})).status,405);
  assert.equal((await call(admin,'/api/shift-trainers/tr_aaaaaaaaaaaaaaaa/archive',{method:'GET'})).status,405);
  // 쓰기는 같은 출처와 그 세션의 CSRF 토큰
  const body={requestId:randomUUID(),trainer:synthetic()};
  const noCsrf=await call(admin,'/api/shift-trainers',{body,csrf:''});assert.equal(noCsrf.status,403);assert.equal(noCsrf.data.code,'SYNK_TRAINERS_ORIGIN');
  assert.equal((await call(admin,'/api/shift-trainers',{body,origin:'https://evil.example'})).status,403);
  for(const origin of ['','null']){const blocked=await call(admin,'/api/shift-trainers',{body,origin});assert.equal(blocked.status,403,`Origin ${origin||'없음'}`);assert.equal(blocked.data.code,'SYNK_TRAINERS_ORIGIN');}
  assert.equal((await call(admin,'/api/shift-trainers',{body,csrf:'csrf-member'})).status,403);
  assert.equal((await call(member,'/api/shift-trainers',{body})).status,403);
  assert.equal((await call(admin,'/api/shift-trainers',{body:{...body,trainer:{...body.trainer,name:''}}})).status,400);
  // 체험 길은 어디로 와도 강사 자료를 내주지 않는다: 값 없는 ?demo, /api/demo 아래 주소, 체험 표시를 단 쓰기
  const bare=await call(admin,'/api/shift-trainers?demo');assert.equal(bare.status,403);assert.equal(bare.data.code,'SYNK_TRAINERS_DEMO');
  const demoPath=await call(admin,'/api/demo/shift-trainers');assert.equal(demoPath.status,404);assert.equal(Object.hasOwn(demoPath.data||{},'items'),false);
  const someone='/api/shift-trainers/tr_aaaaaaaaaaaaaaaa';
  for(const [path,options] of [['/api/shift-trainers',{body,headers:{'x-synk-demo':'1'}}],['/api/shift-trainers?demo=1',{body}],['/api/shift-trainers?demo',{body}],['/api/demo/shift-trainers',{body}],
    [someone,{method:'PUT',body:{revision:1,trainer:body.trainer},headers:{'x-synk-demo':'1'}}],[someone+'/archive?demo',{body:{revision:1}}],[someone+'/restore?demo=1',{body:{revision:1}}],[someone+'?revision=1&demo',{method:'DELETE'}]])
    assert.equal((await call(admin,path,options)).status,403,`${options.method||'POST'} ${path}`);
  assert.equal((await call(admin,'/api/shift-trainers')).data.total,0,'막힌 쓰기는 아무것도 만들지 않았다');
});

test('경로: 만들기, 고치기 409, 보관, 아주 지우기, 감사 기록. 409는 최신 판을 current와 details.current에 함께 싣는다',async t=>{
  const {app,admin,member,call}=await serverFixture(t);
  const requestId=randomUUID();
  const created=await call(admin,'/api/shift-trainers',{body:{requestId,trainer:synthetic()}});
  assert.equal(created.status,201);assert.equal(created.data.created,true);assert.equal(created.cache,'no-store');
  const item=created.data.item;
  const repeat=await call(admin,'/api/shift-trainers',{body:{requestId,trainer:synthetic()}});
  assert.equal(repeat.status,200);assert.equal(repeat.data.created,false);assert.equal(repeat.data.item.id,item.id);
  const path='/api/shift-trainers/'+item.id;
  const changed=await call(admin,path,{method:'PUT',body:{revision:1,trainer:{...item,stage:'lead'}}});
  assert.equal(changed.status,200);assert.equal(changed.data.item.revision,2);
  // 고치기 · 보관 · 되살리기 · 아주 지우기(몸통 없는 요청)도 관리자 세션, 같은 출처, 그 세션의 토큰을 요구한다.
  for(const [method,suffix,extra] of [['PUT','',{body:{revision:2,trainer:changed.data.item}}],['POST','/archive',{body:{revision:2}}],['POST','/restore',{body:{revision:2}}],['DELETE','?revision=2',{}]]){
    const target=path+suffix,name=method+' '+(suffix||'/');
    const noToken=await call(admin,target,{method,...extra,csrf:''});assert.equal(noToken.status,403,name+' 토큰 없음');assert.equal(noToken.data.code,'SYNK_TRAINERS_ORIGIN');
    assert.equal((await call(admin,target,{method,...extra,origin:''})).status,403,name+' Origin 없음');
    assert.equal((await call(admin,target,{method,...extra,csrf:'csrf-member'})).status,403,name+' 남의 토큰');
    const staff=await call(member,target,{method,...extra});assert.equal(staff.status,403,name+' 직원');assert.equal(staff.data.code,'SYNK_TRAINERS_ADMIN');
    assert.equal((await call(null,target,{method,...extra})).status,401,name+' 로그인 없음');
  }
  assert.equal((await call(admin,'/api/shift-trainers')).data.items[0].revision,2,'막힌 요청은 아무것도 바꾸지 않았다');
  const stale=await call(admin,path,{method:'PUT',body:{revision:1,trainer:{...item,stage:'resting'}}});
  assert.equal(stale.status,409);assert.equal(stale.data.code,'SYNK_TRAINERS_CONFLICT');assert.equal(stale.data.current.revision,2);assert.equal(stale.data.details.current.stage,'lead');assert.equal(stale.cache,'no-store');
  assert.equal((await call(admin,path,{method:'PUT',body:{revision:2,trainer:{name:'일부만'}}})).status,400,'PUT은 편집 칸 전체');
  assert.equal((await call(admin,path+'?x=1',{method:'PUT',body:{revision:2,trainer:changed.data.item}})).status,400);
  // 보관하지 않은 강사는 지우지 못한다
  const early=await call(admin,path+'?revision=2',{method:'DELETE'});assert.equal(early.status,409);assert.equal(early.data.code,'SYNK_TRAINERS_NOT_ARCHIVED');
  const archiveStale=await call(admin,path+'/archive',{body:{revision:1}});assert.equal(archiveStale.status,409);assert.equal(archiveStale.data.details.current.revision,2);
  const archived=await call(admin,path+'/archive',{body:{revision:2}});assert.equal(archived.status,200);assert.equal(archived.data.item.archived,true);
  const again=await call(admin,path+'/archive',{body:{revision:3}});assert.equal(again.status,200);assert.equal(again.data.item.revision,3,'이미 보관했으면 그대로(감사 기록도 남기지 않는다)');
  const restoreStale=await call(admin,path+'/restore',{body:{revision:2}});assert.equal(restoreStale.status,409);assert.equal(restoreStale.data.details.current.revision,3);
  assert.equal((await call(admin,'/api/shift-trainers')).data.archivedCount,1);
  const restored=await call(admin,path+'/restore',{body:{revision:3}});assert.equal(restored.status,200);assert.equal(restored.data.item.archived,false);
  const restoredAgain=await call(admin,path+'/restore',{body:{revision:4}});assert.equal(restoredAgain.status,200);assert.equal(restoredAgain.data.item.revision,4,'이미 활동 중이면 그대로(감사 기록도 남기지 않는다)');
  assert.equal((await call(admin,path+'/restore',{body:{revision:4,note:'x'}})).status,400);
  assert.equal((await call(admin,'/api/shift-trainers/tr_zzzzzzzzzzzzzzzz/restore',{body:{revision:1}})).status,404);
  await call(admin,path+'/archive',{body:{revision:4}});
  assert.equal((await call(admin,path,{method:'DELETE'})).status,400,'판이 없으면 400');
  assert.equal((await call(admin,path+'?revision=5&x=1',{method:'DELETE'})).status,400);
  assert.equal((await call(admin,path+'?revision=5',{method:'DELETE',raw:'{}'})).status,400,'지우기는 몸통이 없어야 한다');
  assert.equal((await call(admin,path+'?revision=4',{method:'DELETE'})).status,409);
  const removed=await call(admin,path+'?revision=5',{method:'DELETE'});assert.equal(removed.status,200);assert.deepEqual(removed.data,{removed:item.id});
  const gone=await call(admin,'/api/shift-trainers',{body:{requestId,trainer:synthetic()}});assert.equal(gone.status,410);assert.equal(gone.data.code,'SYNK_TRAINERS_GONE');
  // 감사 기록은 누가 무엇을 했는지와 강사 id뿐, 이름과 연락처는 남기지 않는다
  const audit=app.store.all('audit').filter(row=>String(row.action).startsWith('shift-trainer-'));
  assert.deepEqual(audit.map(row=>row.action),['shift-trainer-created','shift-trainer-updated','shift-trainer-archived','shift-trainer-restored','shift-trainer-archived','shift-trainer-deleted']);
  assert.ok(audit.every(row=>row.subject===item.id&&row.userId===admin.id));
  // 감사 기록은 자세히를 줄에 펼쳐 담는다(server.mjs audit). 줄의 칸 전부가 누가, 무엇을, 어느 강사에, 단계나 판, 때뿐이고, 판은 바뀐 차례 그대로다.
  assert.ok(audit.every(row=>Object.keys(row).every(key=>['id','userId','action','subject','stage','revision','at'].includes(key))),'감사 기록에 다른 칸이 없다');
  assert.deepEqual(audit.map(row=>[row.stage??null,row.revision??null]),[['active',null],[null,2],[null,3],[null,4],[null,5],[null,null]]);
  for(const secret of ['합성 강사 가','010-0000-0001','ga@trainers-synthetic.test','150000','교통비','서울 마포구','합성 구청','목소리가 또렷함'])assert.equal(JSON.stringify(audit).includes(secret),false,secret);
});

test('경로: 몸통을 받는 사이 역할을 거두거나 세션을 끊으면 쓰지 않는다',async t=>{
  const {app,base,admin}=await serverFixture(t);
  // 몸통 절반을 보내 두고, 서버가 첫 관문을 지났다는 신호를 받은 뒤에 사이 일을 하고 나머지를 보낸다(시간을 재지 않는다).
  // 신호: 이 요청에서 강사 명부 관문(trainerReader)이 저장소에서 처음 사람을 읽는 때. 서버는 그 확인부터 출처 확인, 몸통 읽기 시작까지
  // 기다림 없이 한 번에 가므로, 그 동기 구간이 끝난 바로 뒤(마이크로태스크)에 사이 일을 한다. 그때 서버는 관리자 확인을 이미 지나 몸통을 기다린다.
  const get=app.store.get;let armed=null;
  app.store.get=function(kind,id,...rest){
    const row=get.call(this,kind,id,...rest);
    if(armed&&kind==='users'&&id===admin.id&&new Error().stack.includes('trainerReader')){const go=armed;armed=null;queueMicrotask(go);}
    return row;
  };
  t.after(()=>{app.store.get=get;});
  const halfway=(path,body,between)=>new Promise((resolve,reject)=>{
    const text=JSON.stringify(body),half=Math.floor(text.length/2);
    const req=request(base+path,{method:'POST',headers:{Cookie:'synk_company_session='+admin.token,'X-CSRF-Token':admin.csrf,Origin:app.origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(text)}},res=>{
      let data='';res.setEncoding('utf8');res.on('data',chunk=>data+=chunk);res.on('end',()=>{let json=null;try{json=JSON.parse(data);}catch{}resolve({status:res.statusCode,data:json});});
    });
    req.on('error',reject);
    const late=setTimeout(()=>{armed=null;req.destroy();reject(new Error('서버가 첫 관문을 지난 신호가 오지 않았다'));},10000);
    armed=()=>{clearTimeout(late);try{between();}catch(error){reject(error);return;}req.end(text.slice(half));};
    req.write(text.slice(0,half));
  });
  const keep=app.store.get('users',admin.id);
  const demoted=await halfway('/api/shift-trainers',{requestId:randomUUID(),trainer:synthetic()},()=>app.store.put('users',admin.id,{...keep,role:'member'}));
  assert.equal(demoted.status,403);assert.equal(demoted.data.code,'SYNK_TRAINERS_ADMIN');
  app.store.put('users',admin.id,keep);
  const ended=await halfway('/api/shift-trainers',{requestId:randomUUID(),trainer:synthetic()},()=>app.store.revokeUser(admin.id));
  assert.equal(ended.status,401);assert.equal(ended.data.code,'SYNK_TRAINERS_LOGIN');
  assert.equal(app.store.count(TRAINER_KIND),0,'둘 다 아무것도 만들지 않았다');
  assert.equal(app.store.all(TRAINER_CREATE_KIND).length,0);
});

test('회사 서버가 화면 파일 둘을 내보내고, 첫 쪽의 스크립트 묶음에 강사 화면이 들어간다',async t=>{
  const {base}=await serverFixture(t);
  const js=await fetch(base+'/shift-trainers.js');assert.equal(js.status,200);assert.match(js.headers.get('content-type'),/javascript/);
  const source=await js.text();assert.match(source,/^'use strict';/,'다른 화면 파일처럼 엄격 모드라 한 묶음에 실린다');
  const css=await fetch(base+'/shift-trainers.css');assert.equal(css.status,200);assert.match(css.headers.get('content-type'),/text\/css/);
  const page=await (await fetch(base+'/')).text();
  const link=page.match(/src="\/ws-bundle\.js\?v=([A-Za-z0-9_-]{43})"/);assert.ok(link,'스크립트 묶음이 그대로 실린다');
  const bundle=await (await fetch(base+'/ws-bundle.js?v='+link[1])).text();
  assert.ok(bundle.includes('/* /shift-trainers.js */'));
  const at=name=>{const i=bundle.indexOf(`/* /${name} */`);assert.ok(i>=0,`${name}이 묶음에 있다`);return i;};
  assert.ok(at('collected.js')<at('shift-trainers.js')&&at('shift-trainers.js')<at('app.js'),'수집 화면 뒤, app.js 앞');
  const styles=page.match(/href="\/ws-bundle\.css\?v=([A-Za-z0-9_-]{43})"/);assert.ok(styles);
  assert.ok((await (await fetch(base+'/ws-bundle.css?v='+styles[1])).text()).includes('/* /shift-trainers.css */'));
});
