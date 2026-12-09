// PULSE 「인플루언서 광고」 창의 채널 명단(조각 ①, 2026-11-21). 설계 docs/디자인/PULSE고객경험_20261120/인플루언서_의뢰창_설계.md 9절.
// 이 시험의 사람 · 채널은 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {createPulsePeople,PEOPLE_SEED,PULSE_PEOPLE_KIND,castingImage,CASTING_IMAGES} from './pulse-people.mjs';
import {createPulsePeopleRoutes} from './pulse-people-routes.mjs';
import {readPulseFeatures,PULSE_FEATURE_DEFAULTS,createPulseFeatures} from './pulse-features.mjs';
import {PEOPLE_MEDIA_KIND,PEOPLE_MEDIA_LIMITS} from './pulse-people-media.mjs';

const memoryStore=(users={u1:{id:'u1',active:true,role:'admin'},u2:{id:'u2',active:true,role:'member'}})=>{const map=new Map();return {map,get:(kind,id)=>kind==='users'?users[id]??null:map.get(kind+'/'+id)??null,put:(kind,id,value)=>map.set(kind+'/'+id,value)};};
const realChannel=(extra={})=>({id:'',name:'합성 카페 채널',platform:'instagram',handle:'@synthetic.cafe',url:'https://www.instagram.com/synthetic.cafe/',topics:['food'],audience:'합성 시청자',followers:12000,avgViews:3400,prices:{post:300000,review:null},image:'',samples:[],virtual:false,example:false,active:true,...extra});
function service({people=true,users}={}){
  const store=memoryStore(users),flags={people};
  return {store,flags,svc:createPulsePeople({store,clientProjects:{session:token=>{if(token!=='ok')throw Object.assign(new Error('세션'),{status:401});return {row:{id:'p1'}};}},features:{read:()=>({people:flags.people})},clock:()=>'2026-11-21T12:00:00.000Z',randomId:()=>'abc12345'})};
}
const refuses=(fn,pattern,status=400)=>assert.throws(fn,error=>error.status===status&&pattern.test(error.message),String(pattern));

test('처음 명단은 캐스팅북 가상 인물 여섯이고 예시라 손님에게 보이지 않는다(스위치를 켜도)',()=>{
  assert.deepEqual(PEOPLE_SEED.map(item=>item.name),['카린','레아','루이','보니','윤슬','노아']);
  // 12-09 옛 스톡모델 12명을 지웠다: 처음 명단과 고를 수 있는 캐스팅북 그림에 그 12명은 없다.
  const LEGACY=['M01','M02','M04','M05','M06','F01','F02','F03','F04','F05','F06','F07'];
  assert.deepEqual(CASTING_IMAGES.filter(item=>LEGACY.includes(item.model)),[]);assert.equal(CASTING_IMAGES.length,17);
  assert.equal(PEOPLE_SEED.some(seed=>[seed.image,...seed.samples].some(src=>/\/(?:f0[1-7]|m0[12456])[-.]/.test(src))),false);
  for(const item of PEOPLE_SEED){
    assert.equal(item.example,true);assert.equal(item.virtual,true);assert.equal(item.followers,null);assert.deepEqual(item.prices,{post:null,review:null});
    assert.ok(castingImage(item.image),item.image);assert.ok(item.samples.length&&item.samples.every(castingImage));
  }
  assert.equal(CASTING_IMAGES.some(item=>item.model==='M03'&&PEOPLE_SEED.some(seed=>seed.image===item.images[0])),false,'창업자 기반 모델은 넣지 않는다');
  const {svc,flags}=service();
  assert.equal(svc.visible(),false,'예시 칸뿐이면 창이 없다');
  refuses(()=>svc.customerList('ok'),/고객 요청을 찾을 수 없습니다/,404);
  const view=svc.adminView({id:'u1'});assert.equal(view.version,0);assert.equal(view.seed,true);assert.equal(view.entries.length,6);assert.equal(view.enabled,true);assert.equal(view.visible,false);
  flags.people=false;assert.equal(svc.adminView({id:'u1'}).enabled,false);
});

test('관리자만 읽고 쓴다',()=>{
  const {svc}=service();
  refuses(()=>svc.adminView({id:'u2'}),/관리자만/,403);refuses(()=>svc.adminView({id:'nobody'}),/로그인/,401);
  refuses(()=>svc.save({id:'u2'},{version:0,entries:[]}),/관리자만/,403);
});

test('저장: 실제 채널은 주소가 있어야 하고 캐스팅북 얼굴을 쓸 수 없다. 모르는 칸 · 꼴이 틀린 값은 400, 판 번호가 다르면 409',()=>{
  const {svc,store}=service(),admin={id:'u1'};
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({url:''})]}),/채널 주소\(https\)가 있어야/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({image:PEOPLE_SEED[0].image})]}),/캐스팅북 그림을 쓸 수 없어요/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({samples:[PEOPLE_SEED[0].samples[0]]})]}),/캐스팅북 그림을 쓸 수 없어요/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({url:'http://www.instagram.com/x'})]}),/채널 주소를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({url:'https://user:pw@example.com/'})]}),/채널 주소를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({virtual:true,image:'https://example.com/a.png'})]}),/대표 그림을 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({secret:1})]}),/꼴을 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({topics:[]})]}),/주제를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({topics:['food','food']})]}),/주제를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({topics:['food','beauty','daily','home']})]}),/주제를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({platform:'facebook'})]}),/플랫폼을 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({prices:{post:-1}})]}),/게시 값을 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({followers:1.5})]}),/팔로워 수를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({name:'  '})]}),/이름을 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({name:'줄\n바꿈'})]}),/이름을 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({id:'BAD'})]}),/id를 확인/);
  refuses(()=>svc.save(admin,{version:0,entries:[realChannel({id:'ch_same1'}),realChannel({id:'ch_same1'})]}),/같은 id/);
  refuses(()=>svc.save(admin,{version:0,entries:Array.from({length:61},()=>realChannel())}),/60개까지/);
  refuses(()=>svc.save(admin,{version:0,entries:[],extra:1}),/저장할 명단을 확인/);
  refuses(()=>svc.save(admin,{version:3,entries:[]}),/다른 화면에서 명단이 바뀌었어요/,409);
  // 예시 칸 다섯 + 실제 채널 하나를 저장한다. 새 칸의 id는 서버가 만든다.
  const saved=svc.save(admin,{version:0,entries:[...PEOPLE_SEED.slice(0,5).map(item=>structuredClone(item)),realChannel()]});
  assert.equal(saved.version,1);assert.equal(saved.seed,false);assert.equal(saved.entries[5].id,'ch_abc12345');
  assert.equal(store.map.get(PULSE_PEOPLE_KIND+'/main').updatedBy,'u1');
  refuses(()=>svc.save(admin,{version:0,entries:[]}),/다른 화면에서/,409);
  assert.equal(svc.visible(),true);
  const list=svc.customerList('ok');
  assert.deepEqual(list.entries.map(item=>item.name),['합성 카페 채널'],'손님에게는 켜짐이고 예시가 아닌 칸만');
  assert.deepEqual(Object.keys(list.entries[0]).sort(),['audience','avgViews','followers','handle','id','image','name','platform','prices','samples','topics','url','virtual'],'예시 · 켜짐 · 고친 사람은 싣지 않는다');
  refuses(()=>svc.customerList('ok','?x=1'),/주소를 확인/);refuses(()=>svc.customerList('bad'),/세션/,401);
  // 그 칸을 끄면 다시 창이 없다.
  svc.save(admin,{version:1,entries:svc.adminView(admin).entries.map(item=>({...item,active:item.example?item.active:false}))});
  assert.equal(svc.visible(),false);
});

test('한글 주소는 저장할 꼴(인코딩)로 길이를 재고, 저장한 뒤 다시 읽어도 명단이 깨지지 않는다(카본 A1 · GPT GA1)',()=>{
  const {svc}=service(),admin={id:'u1'};
  const korean='https://blog.example.com/category/집에서-즐기는-계절별-디저트와-홈카페-음료-레시피/간단한-아침식사와-주말-브런치';
  const saved=svc.save(admin,{version:0,entries:[realChannel({url:korean})]});
  assert.ok(saved.entries[0].url.length>300,String(saved.entries[0].url.length));assert.equal(saved.broken,false);
  assert.equal(svc.visible(),true);assert.equal(svc.adminView(admin).entries[0].url,saved.entries[0].url);assert.equal(svc.customerList('ok').entries.length,1);
  refuses(()=>svc.save(admin,{version:1,entries:[realChannel({url:'https://example.com/'+'가'.repeat(120)})]}),/채널 주소를 확인/);
  assert.equal(svc.adminView(admin).version,1,'거절한 저장은 남기지 않는다');
});

test('깨진 명단 문서는 손님에게 빈 명단(창 없음)이고 그 위에 덮어쓰지 않는다',()=>{
  const {svc,store}=service();
  store.put(PULSE_PEOPLE_KIND,'main',{version:2,entries:[{name:'꼴이 틀림'}]});
  assert.equal(svc.visible(),false);const view=svc.adminView({id:'u1'});assert.equal(view.broken,true);assert.deepEqual(view.entries,[]);
  refuses(()=>svc.save({id:'u1'},{version:2,entries:[]}),/읽지 못해 저장을 멈췄어요/,409);
});

test('캐스팅북에서 빠진 그림은 그 칸의 그림만 비우고 명단은 살린다(Fable F5)',()=>{
  const {svc,store}=service();
  const kept={...structuredClone(PEOPLE_SEED[0]),image:'./assets/casting/gone-v1.webp',samples:[PEOPLE_SEED[0].samples[0],'./assets/casting/gone-v2.webp']};
  store.put(PULSE_PEOPLE_KIND,'main',{version:4,entries:[kept]});
  const view=svc.adminView({id:'u1'});assert.equal(view.broken,false);assert.equal(view.entries[0].image,'');assert.deepEqual(view.entries[0].samples,[PEOPLE_SEED[0].samples[0]]);
  assert.equal(svc.save({id:'u1'},{version:4,entries:view.entries}).version,5,'고쳐 저장할 수 있다');
  // 캐스팅북 그림 꼴이 아닌 값(객체 · 다른 주소)은 고쳐 읽지 않는다 — 깨진 문서로 보고 덮어쓰지 않는다(GPT 다시 검수 GA1).
  // 개수 · 겹침은 빠진 그림을 비우기 전의 원래 배열로 잰다(GPT 다시 검수 GA1 — 둘째 회차).
  const keepOne=PEOPLE_SEED[0].samples[0];
  for(const bad of [{samples:[keepOne,{src:keepOne}]},{samples:['https://example.com/a.webp']},{image:{src:PEOPLE_SEED[0].image}},{image:'https://example.com/a.webp'},
    {samples:[keepOne,'./assets/casting/gone-1.webp','./assets/casting/gone-2.webp','./assets/casting/gone-3.webp']},{samples:[keepOne,'./assets/casting/gone-1.webp','./assets/casting/gone-1.webp']}]){
    store.put(PULSE_PEOPLE_KIND,'main',{version:6,entries:[{...structuredClone(PEOPLE_SEED[0]),...bad}]});
    assert.equal(svc.adminView({id:'u1'}).broken,true,JSON.stringify(bad));refuses(()=>svc.save({id:'u1'},{version:6,entries:[]}),/읽지 못해 저장을 멈췄어요/,409);
  }
});

test('스위치 people은 기본 끔이고 공개 · 프로젝트 보기에는 싣지 않는다',()=>{
  assert.equal(PULSE_FEATURE_DEFAULTS.people,false);
  assert.equal(readPulseFeatures({people:true}).people,true);assert.equal(readPulseFeatures({people:'yes'}).people,false);
  // 켠 뒤에도 공개 의뢰서와 프로젝트 보기에는 없다 — 손님 방의 people은 server.mjs가 고를 칸까지 보고 정한다(GPT GA3).
  const store=memoryStore(),features=createPulseFeatures({store,clock:()=>'2026-11-21T12:00:00.000Z'});
  assert.equal(features.configure({id:'u1'},{people:true}).people,true);assert.equal(features.read().people,true);
  assert.equal('people' in features.publicView(),false);assert.equal('people' in features.projectView({contactLocale:'ko'}),false);assert.equal('people' in features.projectView(null),false);
  refuses(()=>features.configure({id:'u2'},{people:false}),/관리자만/,403);
});

async function server(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-people-app-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const person=(name,email,role,csrf)=>{const row=app.store.createUser({name,email,role,teamId:'team-a'});return {row,id:row.id,csrf,token:app.store.mint('session',row.id,{csrfToken:csrf},120)};};
  const admin=person('관리자','admin@people-synthetic.test','admin','csrf-admin'),member=person('담당자','member@people-synthetic.test','member','csrf-member');
  const parse=async response=>{const text=await response.text();let data=null;try{data=JSON.parse(text);}catch{}return {status:response.status,data,text};};
  const staff=(who,path,{body,method=body===undefined?'GET':'POST',origin=app.origin,csrf=who?.csrf,headers={}}={})=>fetch(base+path,{method,headers:{...(who?{Cookie:'synk_company_session='+who.token}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(origin?{Origin:origin}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}).then(parse);
  function customer(){
    const jar=new Map();
    return async function call(path,{body}={}){
      const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
      for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}
      return parse(response);
    };
  }
  const project=app.clientProjects.save(admin.row,{title:'합성 프로젝트',customerName:'합성 고객',ownerId:member.id,dueDate:'2026-12-01'}).project;
  async function open(){const row=app.store.get('clientProjects',project.id),invite=app.clientProjects.invite(admin.row,project.id,{revision:row.revision}).invite,call=customer(),opened=await call('/pulse/api/open',{body:{invite}});assert.equal(opened.status,200,opened.text);return {call,opened};}
  const audits=action=>app.store.all('audit').filter(row=>row.action===action);
  return {app,admin,member,staff,customer,open,audits};
}

test('관리자 경로: 로그인 · 권한 · 출처 · CSRF · 시범 · 질의 · 방법을 보고, 저장하면 감사 기록이 남는다',async t=>{
  const f=await server(t);
  assert.equal((await f.staff(null,'/api/pulse-people')).status,401);
  assert.equal((await f.staff(f.member,'/api/pulse-people')).status,403);
  const view=await f.staff(f.admin,'/api/pulse-people');assert.equal(view.status,200,view.text);assert.equal(view.data.entries.length,6);assert.equal(view.data.version,0);
  assert.ok(view.data.casting.length===17&&view.data.topics.includes('food'));
  assert.equal((await f.staff(f.admin,'/api/pulse-people?x=1')).status,400);
  assert.equal((await f.staff(f.admin,'/api/pulse-people',{headers:{'X-Synk-Demo':'1'}})).status,403);
  const body={version:0,entries:[...view.data.entries,realChannel()]};
  assert.equal((await f.staff(f.admin,'/api/pulse-people/roster',{body,origin:'https://evil.example'})).status,403);
  assert.equal((await f.staff(f.admin,'/api/pulse-people/roster',{body,csrf:'wrong'})).status,403);
  assert.equal((await f.staff(f.admin,'/api/pulse-people/roster',{body,csrf:null})).status,403);
  assert.equal((await f.staff(f.member,'/api/pulse-people/roster',{body})).status,403);
  assert.equal((await f.staff(f.admin,'/api/pulse-people/roster',{method:'GET'})).status,405);
  assert.equal((await f.staff(f.admin,'/api/pulse-people',{body:{}})).status,405);
  const saved=await f.staff(f.admin,'/api/pulse-people/roster',{body});assert.equal(saved.status,200,saved.text);assert.equal(saved.data.version,1);
  assert.equal((await f.staff(f.admin,'/api/pulse-people/roster',{body})).status,409,'같은 판 번호로 두 번 저장하면 409');
  const audit=f.audits('pulse-people-roster-saved');assert.equal(audit.length,1);
  // 스위치가 꺼진 채 고를 칸을 저장했으면 고를 칸은 1, 손님에게는 아직 안 보인다(GPT GA2).
  assert.equal(audit[0].selectable,1);assert.equal(audit[0].visible,false);
  assert.equal((await f.staff(f.admin,'/api/pulse-people/other')).status,404);
});

test('손님: 스위치가 꺼졌거나 고를 채널이 없으면 features.people이 거짓이고 /pulse/api/people은 404. 켜고 실제 채널이 있으면 그 칸만 보인다',async t=>{
  const f=await server(t);
  const g=await f.open();
  assert.equal(g.opened.data.features.people,false);
  assert.equal((await g.call('/pulse/api/people')).status,404);
  assert.equal((await f.staff(f.admin,'/api/settings/pulse-features',{body:{people:true}})).status,200);
  assert.equal(f.audits('pulse-features-settings').at(-1).people,true,'스위치 감사 기록에 people 값');
  assert.equal((await g.call('/pulse/api/project')).data.features.people,false,'예시 칸뿐이면 여전히 거짓');
  assert.equal((await g.call('/pulse/api/people')).status,404);
  const view=await f.staff(f.admin,'/api/pulse-people');
  assert.equal((await f.staff(f.admin,'/api/pulse-people/roster',{body:{version:0,entries:[...view.data.entries,realChannel()]}})).status,200);
  assert.equal((await g.call('/pulse/api/project')).data.features.people,true);
  const list=await g.call('/pulse/api/people');assert.equal(list.status,200,list.text);assert.deepEqual(list.data.entries.map(item=>item.name),['합성 카페 채널']);
  assert.equal(list.text.includes('updatedBy')||list.text.includes('"example"'),false);
  assert.equal((await g.call('/pulse/api/people?x=1')).status,400);
  assert.equal((await f.customer()('/pulse/api/people')).status,401,'손님 세션이 없으면 401');
  assert.equal((await f.staff(f.admin,'/api/settings/pulse-features',{body:{people:false}})).status,200);
  assert.equal((await g.call('/pulse/api/project')).data.features.people,false);assert.equal((await g.call('/pulse/api/people')).status,404);
});

test('경로 모듈: 다른 주소는 넘기고, 멈추는 중이면 503, 몸통을 읽는 사이 세션이 바뀌면 저장하지 않는다',async()=>{
  let sessionNow={user:{id:'u1'},hash:'h1',body:{csrfToken:'c1'}},saved=0;
  const routes=createPulsePeopleRoutes({service:{adminView:()=>({}),save:()=>{saved++;return {version:1,entries:[]};}},body:async()=>{sessionNow={user:{id:'u1'},hash:'h2',body:{csrfToken:'c1'}};return {};},send:()=>{},session:()=>sessionNow,origin:'http://o',audit:()=>{}});
  assert.equal(await routes({method:'GET',headers:{}},{}, {url:new URL('http://o/api/other')}),false);
  await assert.rejects(routes({method:'POST',headers:{origin:'http://o','x-csrf-token':'c1'}},{}, {url:new URL('http://o/api/pulse-people/roster')}),error=>error.status===401);
  assert.equal(saved,0);
  const stopped=createPulsePeopleRoutes({service:{},body:async()=>({}),send:()=>{},session:()=>sessionNow,origin:'http://o',audit:()=>{},isStopped:()=>true});
  await assert.rejects(stopped({method:'GET',headers:{}},{}, {url:new URL('http://o/api/pulse-people')}),error=>error.status===503);
});

test('그림 정리: 되돌린 거래는 흐른 시간을 잃지 않는다 — 올리기가 막혀 거래가 되돌려져도 다음 정리가 그 시간을 센다(그림 둘째 판 다시 검수 GA1)',async t=>{
  const f=await server(t);
  const id='32345678-1234-4123-8123-123456789abc',disk=id+'.png';
  f.app.store.put(PEOPLE_MEDIA_KIND,id,{id,diskName:disk,mimeType:'image/png',byteSize:1,at:'2026-11-20T01:00:00.000Z',by:f.admin.id});
  let steadyNow=5000;
  const people=createPulsePeople({store:f.app.store,clientProjects:f.app.clientProjects,features:{read:()=>({people:false})},clock:()=>'2026-11-23T03:00:00.000Z',steady:()=>steadyNow,mediaWrites:false});
  assert.deepEqual(people.sweep(),[]);assert.equal(f.app.store.get(PEOPLE_MEDIA_KIND,id).gone,true,'명단이 가리키지 않고 한 시간이 지난 그림은 지우는 중으로 표시한다');
  steadyNow+=PEOPLE_MEDIA_LIMITS.goneMs-3600000;
  refuses(()=>people.addMedia(f.admin.row,{id:'42345678-1234-4123-8123-123456789abc',diskName:'42345678-1234-4123-8123-123456789abc.png',mimeType:'image/png',byteSize:1}),/아직 열리지 않았어요/,404);
  assert.equal(f.app.store.get(PEOPLE_MEDIA_KIND,id).agedMs,0,'되돌린 거래가 쌓은 나이는 남지 않는다');
  steadyNow+=2*3600000;assert.deepEqual(people.sweep(),[disk],'되돌린 거래 동안의 23시간도 세어 모두 25시간 — 하루를 넘었다');
});

test('그림 정리: 거래가 없는 저장소에서는 막힌 올리기가 쌓은 나이가 남으므로, 같은 시간을 다음 정리에서 다시 더하지 않는다(그림 둘째 판 다시 검수 GA1의 다음 회차 GA1)',()=>{
  const map=new Map(),users={u1:{id:'u1',active:true,role:'admin'}};
  const store={get:(kind,id)=>kind==='users'?users[id]??null:map.get(kind+'/'+id)??null,put:(kind,id,value)=>map.set(kind+'/'+id,value),remove:(kind,id)=>map.delete(kind+'/'+id),all:kind=>[...map].filter(([key])=>key.startsWith(kind+'/')).map(([,value])=>value)};
  const id='52345678-1234-4123-8123-123456789abc',disk=id+'.png',hour=3600000;
  store.put(PEOPLE_MEDIA_KIND,id,{id,diskName:disk,mimeType:'image/png',byteSize:1,at:'2026-11-20T01:00:00.000Z',by:'u1'});
  let steadyNow=5000;
  const people=createPulsePeople({store,clientProjects:{session:()=>({row:{id:'p1'}})},features:{read:()=>({people:false})},clock:()=>'2026-11-23T03:00:00.000Z',steady:()=>steadyNow,mediaWrites:false});
  assert.deepEqual(people.sweep(),[]);assert.equal(store.get(PEOPLE_MEDIA_KIND,id).gone,true);
  steadyNow+=13*hour;
  refuses(()=>people.addMedia(users.u1,{id:'62345678-1234-4123-8123-123456789abc',diskName:'62345678-1234-4123-8123-123456789abc.png',mimeType:'image/png',byteSize:1}),/아직 열리지 않았어요/,404);
  assert.equal(store.get(PEOPLE_MEDIA_KIND,id).agedMs,13*hour,'거래가 없으니 막힌 올리기 앞의 정리가 쌓은 13시간이 남는다');
  steadyNow+=hour;assert.deepEqual(people.sweep(),[],'한 시간 뒤 모두 14시간 — 13시간을 다시 더하지 않는다');
  assert.equal(store.get(PEOPLE_MEDIA_KIND,id).agedMs,14*hour);
});

// 시험 픽스처: 12-09 전에 처음 명단으로 저장되던 옛 시드 예시 행(F02 하린) 원래 값 그대로.
const RETIRED_F02=()=>({id:'ch_seedf02',name:'하린',platform:'instagram',handle:'',url:'',topics:['food','daily'],audience:'카페 · 디저트를 즐기는 20대',followers:null,avgViews:null,prices:{post:null,review:null},
  image:'./assets/casting/f02.webp',samples:['./assets/casting/photos/f02-context.webp','./assets/casting/photos/f02-look-1.webp','./assets/casting/photos/f02-look-2.webp'],virtual:true,example:true,active:true});
// 12-10 옛 스톡모델 삭제 후속(GB5): 이미 저장된 명단에 남은 지운 모델의 시드 예시 행(ch_seedf02 — 지금 시드에 없고 그림도 카탈로그에서 사라짐)은
// 읽을 때 걸러 내고, 관리자가 넣은 실제 채널 · 지금 시드 예시 · 같은 꼴이어도 예시가 아니거나 가상이 아니거나 그림이 남은 칸은 건드리지 않는다.
test('저장된 명단의 지운 모델 시드 예시 행만 걸러 내고 실제 채널과 지금 시드는 그대로 둔다',()=>{
  const {svc,store}=service();
  const legacy=RETIRED_F02();
  const real=realChannel({id:'ch_real0001'}),custom={...structuredClone(PEOPLE_SEED[0]),id:'ch_custom01',name:'직접 넣은 예시'};
  const notExample={...realChannel({id:'ch_seedf03',name:'예시 아닌 칸'})};
  store.put(PULSE_PEOPLE_KIND,'main',{version:7,entries:[legacy,structuredClone(PEOPLE_SEED[1]),real,custom,notExample]});
  const view=svc.adminView({id:'u1'});
  assert.equal(view.broken,false);assert.equal(view.version,7);
  assert.deepEqual(view.entries.map(item=>item.id),[PEOPLE_SEED[1].id,'ch_real0001','ch_custom01','ch_seedf03']);
  assert.deepEqual(view.entries.find(item=>item.id==='ch_real0001'),{...real,topics:['food']},'the real channel is kept as it was');
});

// 12-10 3차 보완(GC2): 관리자가 ch_seedf02 예시 행에 직접 올린 장면 사진(media:)을 붙여 둔 칸은 옛 시드로 보지 않는다 —
// 숨기지 않고, 그림 정리(sweep)도 그 사진을 지우는 중으로 표시하지 않는다. 고치지 않은 ch_seedf02는 여전히 숨긴다.
test('직접 올린 장면 사진이 붙은 ch_seedf02는 숨기지 않고 그림 정리에서도 지키며, 고치지 않은 옛 시드 행만 숨긴다',()=>{
  const map=new Map(),users={u1:{id:'u1',active:true,role:'admin'}};
  const store={get:(kind,id)=>kind==='users'?users[id]??null:map.get(kind+'/'+id)??null,put:(kind,id,value)=>map.set(kind+'/'+id,value),remove:(kind,id)=>map.delete(kind+'/'+id),all:kind=>[...map].filter(([key])=>key.startsWith(kind+'/')).map(([,value])=>value)};
  const id='72345678-1234-4123-8123-123456789abc';
  store.put(PEOPLE_MEDIA_KIND,id,{id,diskName:id+'.png',mimeType:'image/png',byteSize:1,at:'2026-11-20T01:00:00.000Z',by:'u1'});
  const base={...RETIRED_F02(),image:''};
  const edited={...base,id:'ch_seedf02',samples:['media:'+id]};
  const people=createPulsePeople({store,clientProjects:{session:()=>({row:{id:'p1'}})},features:{read:()=>({people:false})},clock:()=>'2026-11-23T03:00:00.000Z',steady:()=>5000,mediaWrites:false});
  store.put(PULSE_PEOPLE_KIND,'main',{version:3,entries:[edited,structuredClone(PEOPLE_SEED[1])]});
  assert.deepEqual(people.adminView({id:'u1'}).entries.map(item=>item.id),['ch_seedf02',PEOPLE_SEED[1].id],'직접 올린 장면 사진이 붙은 칸은 관리자 칸이라 숨기지 않는다');
  assert.deepEqual(people.sweep(),[]);
  assert.notEqual(store.get(PEOPLE_MEDIA_KIND,id).gone,true,'저장된 명단이 가리키는 올린 사진은 지우는 중으로 표시하지 않는다');
  // 채널 값을 채운 칸도 관리자 칸이다.
  store.put(PULSE_PEOPLE_KIND,'main',{version:4,entries:[{...base,id:'ch_seedf02',samples:[],handle:'@synthetic.harin'},structuredClone(PEOPLE_SEED[1])]});
  assert.deepEqual(people.adminView({id:'u1'}).entries.map(item=>item.id),['ch_seedf02',PEOPLE_SEED[1].id]);
  // 사진만 비워 저장한 옛 시드 행도 관리자가 고친 행이라 보존한다.
  store.put(PULSE_PEOPLE_KIND,'main',{version:5,entries:[{...base,id:'ch_seedf02',samples:[]},structuredClone(PEOPLE_SEED[1])]});
  assert.deepEqual(people.adminView({id:'u1'}).entries.map(item=>item.id),['ch_seedf02',PEOPLE_SEED[1].id]);
  // 원래 사진 경로까지 그대로인 옛 시드 행은 숨긴다.
  store.put(PULSE_PEOPLE_KIND,'main',{version:6,entries:[RETIRED_F02(),structuredClone(PEOPLE_SEED[1])]});
  assert.deepEqual(people.adminView({id:'u1'}).entries.map(item=>item.id),[PEOPLE_SEED[1].id]);
});

// 12-10 4차 보완(GA1): 옛 시드는 원래 값 그대로일 때만(SHA-256 다이제스트 일치) 숨긴다. 같은 id라도 이름이나 대상 고객층 · 주제 · 켜짐 하나만 고쳤으면 관리자 칸이라 보인다.
test('고치지 않은 옛 시드 행만 숨기고, 같은 id에서 이름 · 대상 고객층 · 주제 · 켜짐 하나라도 고친 행은 그대로 둔다',()=>{
  const {svc,store}=service();
  const ids=entries=>{store.put(PULSE_PEOPLE_KIND,'main',{version:2,entries:[...entries,structuredClone(PEOPLE_SEED[1])]});return svc.adminView({id:'u1'}).entries.map(item=>item.id);};
  assert.deepEqual(ids([RETIRED_F02()]),[PEOPLE_SEED[1].id],'원래 값 그대로인 옛 시드는 숨긴다');
  assert.deepEqual(ids([{...RETIRED_F02(),image:'',samples:[]}]),[RETIRED_F02().id,PEOPLE_SEED[1].id],'대표 사진과 장면 사진만 비워 저장한 옛 시드도 관리자가 고친 행이라 보존한다');
  for(const change of [{name:'하린 채널'},{audience:'관리자가 고친 대상 고객층'},{topics:['food']},{active:false},{platform:'youtube'},{samples:['./assets/casting/photos/f02-context.webp']}]){
    const view=ids([{...RETIRED_F02(),...change}]);
    assert.deepEqual(view,['ch_seedf02',PEOPLE_SEED[1].id],JSON.stringify(change));
  }
  const kept=(store.put(PULSE_PEOPLE_KIND,'main',{version:3,entries:[{...RETIRED_F02(),audience:'관리자가 고친 대상 고객층'}]}),svc.adminView({id:'u1'}).entries[0]);
  assert.equal(kept.audience,'관리자가 고친 대상 고객층');assert.equal(kept.name,'하린');
});
