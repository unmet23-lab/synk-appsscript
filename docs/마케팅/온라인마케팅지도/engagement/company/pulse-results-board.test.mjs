// 담당자 「결과」 받은편지함(11-30, 시안 바 「회차 받은편지함」)의 서버 쪽: 영상마다 그 달의 차례, 달 고르기, 보낸 날 칸, 경로 관문.
// 설계는 docs/디자인/PULSE결과화면_20261128/설계.md 6절이다. 견본은 모두 이 파일에서 지은 합성 자료다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPulseMarketing,PULSE_SALES_LINKS,PULSE_SALES_INDEX} from './pulse-marketing.mjs';
import {createPulseMarketingRoutes} from './pulse-marketing-routes.mjs';

const clone=value=>structuredClone(value);
const NOW='2026-11-30T01:00:00.000Z';
const place=(name,medium)=>({name,medium});
const film=(source,extra={})=>({title:'영상 '+source,source,postedAt:null,places:[place('프로필 링크','profile'),place('스토리 링크','story')],...extra});
// 판매 결과 한 건: 잰 기간은 그 달 1일부터 끝날까지(한국 날짜), 확인한 때는 다음 날 아침이다.
function report(month,item){
  const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
  const from=new Date(Date.UTC(y,m-1,1)-9*36e5).toISOString().replace('.000',''),to=new Date(Date.UTC(y,m-1,last,23,59,59)-9*36e5).toISOString().replace('.000','');
  return {kind:'sales',version:1,runId:`${month}-${item.source}`,title:`${m}월 결과`,measuredAt:{from,to},notes:[],
    store:{platform:'smartstore',name:'합성상점',path:'데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의',hours:24},film:{title:item.title,source:item.source,postedAt:item.postedAt},
    total:{buyers:3,items:3,amount:30000},channels:[{name:'프로필 링크',buyers:2,items:2,amount:20000},{name:'스토리 링크',buyers:1,items:1,amount:10000}],brandSearch:null,checkedAt:new Date(Date.parse(to)+9*36e5).toISOString().replace('.000','')};
}
function world(now=NOW){
  const docs=new Map(),key=(kind,id)=>kind+'\u0000'+id;
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn(),all:kind=>[...docs].filter(([k])=>k.startsWith(kind+'\u0000')).map(([,body])=>clone(body))};
  const rows=[
    {id:'p1',title:'가 프로젝트',customerName:'가 상점',stage:'active',ownerId:'u1',versions:[{kind:'final',media:{id:'m-old',mimeType:'video/mp4'}},{kind:'preview',media:{id:'m-pre',mimeType:'video/mp4'}},{kind:'final',media:{id:'m-new',mimeType:'video/mp4'}}]},
    {id:'p2',title:'나 프로젝트',customerName:'나 상점',stage:'active',ownerId:'u9',versions:[]},
    {id:'p3',title:'다 프로젝트',customerName:'다 상점',stage:'archived',ownerId:'u1',versions:[]},
    {id:'p4',title:'라 프로젝트',customerName:'라 상점',stage:'active',ownerId:'u1',versions:[]},
    {id:'p5',title:'마 프로젝트',customerName:'마 상점',stage:'active',ownerId:'u5',versions:[]}
  ];
  // u1은 p1 · p3 · p4의 담당자이고 p2는 같은 팀이라 보기만 한다. p5는 다른 팀이라 u1이 읽지 못한다(읽을 수 있는 목록은 직원마다 다르다).
  const readers={u1:['p1','p2','p3','p4'],u5:['p5']};
  const clientProjects={
    readableSources:who=>rows.filter(row=>(readers[who?.id]||[]).includes(row.id)).map(clone),
    project:(user,id,write=false)=>{const row=rows.find(item=>item.id===id);if(!row)throw Object.assign(new Error('없음'),{status:404});if(write&&row.ownerId!==user.id)throw Object.assign(new Error('담당 아님'),{status:403});return clone(row);},
    session:()=>{throw new Error('고객 길은 쓰지 않는다');}
  };
  const service=createPulseMarketing({store,clientProjects,features:{read:()=>({marketing:true})},clock:()=>now});
  return {store,service,rows};
}
const user={id:'u1'};
// p1: 10월에 올린 영상(10월 결과 없음 · 11월 결과 있음), 아직 보내지 않은 영상, 보냈지만 손님이 아직 올리지 않은 영상, 11월에 올린 영상.
function seed(){
  const w=world(),{store,service}=w;
  const posted=film('posted-oct',{postedAt:'2026-10-20'}),fresh=film('not-sent'),sent=film('sent-only',{sentOn:'2026-11-28'}),nov=film('posted-nov',{postedAt:'2026-11-05',sentOn:'2026-11-02'});
  service.saveLinks(user,'p1',{base:null,store:{name:'가 상점',url:'https://shop.example.test/ga'},films:[posted,fresh,sent,nov]});
  service.save(user,'p1',{report:report('2026-11',posted)});
  // p2: 보기만 하는 프로젝트의 지난달 결과. p3: 보관한 프로젝트. p4: 묶음이 깨진 프로젝트.
  store.put(PULSE_SALES_LINKS,'p2',{projectId:'p2',store:{name:'나 상점',url:'https://shop.example.test/na'},films:[film('na-film',{postedAt:'2026-09-15'})],revision:1,updatedAt:NOW,updatedBy:'u9'});
  store.put(PULSE_SALES_LINKS,'p3',{projectId:'p3',store:{name:'다 상점',url:'https://shop.example.test/da'},films:[film('da-film',{postedAt:'2026-09-01'})],revision:1,updatedAt:NOW,updatedBy:'u1'});
  store.put(PULSE_SALES_LINKS,'p4',{projectId:'p4',store:{name:'라 상점'},films:[]});
  store.put(PULSE_SALES_LINKS,'p5',{projectId:'p5',store:{name:'마 상점',url:'https://shop.example.test/ma'},films:[film('ma-film',{postedAt:'2026-10-01'})],revision:1,updatedAt:NOW,updatedBy:'u5'});
  return w;
}
const brief=board=>board.items.map(item=>`${item.projectId}:${item.source}:${item.status}`);

test('받은편지함: 달을 주지 않으면 할 일이 남은 가장 이른 달을 고르고, 달마다 할 일과 전체 수를 준다. 보기만 하는 프로젝트는 할 일로 세지 않는다',()=>{
  const {service}=seed(),board=service.staffBoard(user);
  assert.equal(board.today,'2026-11-30');assert.equal(board.current,'2026-11');
  assert.deepEqual(board.months.map(m=>m.month),['2026-07','2026-08','2026-09','2026-10','2026-11']);
  // 9월: 나 프로젝트(9월에 올림, 보기만 함)의 숫자 차례는 전체에만 센다. 10월: 가 프로젝트의 10월 영상이 할 일이다. 11월: 보내지 않은 영상 하나가 할 일이다.
  assert.deepEqual(board.months.map(m=>[m.todo,m.total]),[[0,0],[0,0],[0,1],[1,2],[1,5]]);
  assert.equal(board.month,'2026-10');
  assert.deepEqual(brief(board),['p1:posted-oct:numbers','p2:na-film:numbers']);
  // 고칠 수 있는 할 일이 하나도 없으면 이번 달을 고른다.
  const quiet=world();quiet.store.put(PULSE_SALES_LINKS,'p2',{projectId:'p2',store:{name:'나 상점',url:'https://shop.example.test/na'},films:[film('na-film',{postedAt:'2026-09-15'})],revision:1,updatedAt:NOW,updatedBy:'u9'});
  assert.equal(quiet.service.staffBoard(user).month,'2026-11');
  assert.deepEqual(board.broken,[{projectId:'p4',title:'라 프로젝트',reason:'unreadable'}],'묶음이 깨진 프로젝트는 따로 알린다');
  // 읽을 수 있는 목록은 부른 직원의 것이다. u1은 p5(다른 팀)를 보지 못하고, u5는 p5만 본다(GPT 검수 11-30 GA4).
  assert.equal(Object.keys(service.staffBoard(user,'2026-10').projects).includes('p5'),false);
  assert.deepEqual(service.staffBoard({id:'u5'},'2026-10').items.map(item=>item.projectId),['p5']);
  assert.equal(Object.keys(board.projects).includes('p3'),false,'보관한 프로젝트는 뺀다');
});

test('받은편지함: 이번 달은 보내지 않은 영상이 「주소 보낼 차례」, 보냈거나 올린 영상은 「기다리는 중」, 결과가 있으면 「올림」이다',()=>{
  const {service}=seed(),board=service.staffBoard(user,'2026-11');
  // 차례 순서: 숫자 · 주소 · 기다림 · 올림. 같은 차례는 프로젝트 이름과 묶음 안 순서다.
  assert.deepEqual(brief(board),['p1:not-sent:links','p1:sent-only:waiting','p1:posted-nov:waiting','p2:na-film:waiting','p1:posted-oct:sent']);
  const sent=board.items.at(-1);
  assert.equal(sent.report.runId,'2026-11-posted-oct');assert.equal(sent.uploadedAt,NOW);assert.equal(sent.bound,true);
  assert.equal(board.items[0].report,null);assert.equal(board.items[0].bound,false);
  // 프로젝트마다 손님 이름 · 고칠 수 있는지 · 전용 주소 묶음(판 번호 포함) · 마지막 최종본 영상 주소를 한 번 준다.
  assert.deepEqual(Object.keys(board.projects).sort(),['p1','p2']);
  const p1=board.projects.p1;
  assert.deepEqual([p1.title,p1.customer,p1.canEdit,p1.filmSrc,p1.links.revision],['가 프로젝트','가 상점',true,'/api/client-media/m-new',1]);
  assert.equal(p1.links.films[2].sentOn,'2026-11-28');
  assert.deepEqual([board.projects.p2.canEdit,board.projects.p2.filmSrc],[false,'']);
});

test('받은편지함: 지난 달은 영상을 올린 달부터 「숫자 옮길 차례」이고, 올린 날이 없거나 그 뒤에 올린 영상은 그 달에 없다',()=>{
  const {service}=seed();
  assert.deepEqual(brief(service.staffBoard(user,'2026-10')),['p1:posted-oct:numbers','p2:na-film:numbers']);
  assert.deepEqual(brief(service.staffBoard(user,'2026-08')),[]);
  // 10월 결과를 올리면 그 달은 「올림」이 되고, 할 일이 남은 가장 이른 달은 9월 그대로다.
  const w=seed();w.service.save(user,'p1',{report:report('2026-10',film('posted-oct',{postedAt:'2026-10-20'}))});
  assert.deepEqual(brief(w.service.staffBoard(user,'2026-10')),['p2:na-film:numbers','p1:posted-oct:sent']);
});

test('받은편지함: 달은 이번 달과 그 앞 넉 달만 받는다. 판매 색인이 깨진 프로젝트는 차례를 세지 않고 알린다',()=>{
  const {store,service}=seed();
  for(const month of ['2026-06','2026-12','2026-13','11'])assert.throws(()=>service.staffBoard(user,month),error=>error.status===400&&error.message==='달을 확인해 주세요.',month);
  store.put(PULSE_SALES_INDEX,'p1',{projectId:'p1',heads:'깨짐'});
  const board=service.staffBoard(user,'2026-11');
  assert.deepEqual(board.broken.map(item=>item.projectId).sort(),['p1','p4']);
  assert.deepEqual(brief(board),['p2:na-film:waiting']);
});

test('보낸 날: 전용 주소 묶음에 있어도 없어도 되고, 저장하면 그대로 남고, 날짜 꼴이 아니거나 오늘(한국 날짜) 뒤면 받지 않는다',()=>{
  const {service}=world(),base={store:{name:'가 상점',url:'https://shop.example.test/ga'}};
  const saved=service.saveLinks(user,'p1',{base:null,...base,films:[film('a',{sentOn:'2026-11-30'}),film('b',{sentOn:null}),film('c')]});
  assert.deepEqual(saved.links.films.map(item=>item.sentOn??'없음'),['2026-11-30','없음','없음'],'null은 칸 없이 둔다');
  assert.equal(service.staffList(user,'p1').links.films[0].sentOn,'2026-11-30');
  for(const [value,why] of [['2026-12-01','내일'],['2026-11-31','없는 날'],['11월 30일','꼴']])
    assert.throws(()=>service.saveLinks(user,'p1',{base:1,...base,films:[film('a',{sentOn:value})]}),error=>error.status===400&&error.field==='films[0].sentOn'&&error.message==='전용 주소의 films[0].sentOn 칸을 확인해 주세요.',why);
  assert.equal(service.staffList(user,'p1').links.revision,1,'막힌 저장은 묶음을 바꾸지 않는다');
});

test('받은편지함 경로: 로그인한 직원의 GET만, 질의는 month 하나만 받는다. 시범 요청 · 몸통 · 다른 방법은 막는다',async()=>{
  const seen=[],sent=[],user={id:'u1'};
  const service={staffBoard:(who,month)=>{seen.push([who.id,month]);return {month:month||'2026-11'};}};
  const make=(auth={hash:'h1',user,body:{csrfToken:'c1'}})=>createPulseMarketingRoutes({service,body:async()=>({}),send:(res,status,data)=>sent.push({status,data}),session:()=>auth,origin:'https://company.test',audit:()=>seen.push('audit')});
  const req=(method='GET',headers={})=>({method,headers}),at=path=>({url:new URL('https://company.test'+path)});
  assert.equal(await make()(req(),{},at('/api/pulse/results')),true);
  assert.equal(await make()(req(),{},at('/api/pulse/results?month=2026-10')),true);
  assert.deepEqual(seen,[['u1',null],['u1','2026-10']]);
  assert.deepEqual(sent.map(item=>item.status),[200,200]);
  const no=async(path,status,{request=req(),routes=make(),why=path}={})=>{await assert.rejects(routes(request,{},at(path)),error=>error.status===status,why);};
  await no('/api/pulse/results?month=2026-1',400);
  await no('/api/pulse/results?month=2026-10&month=2026-11',400);
  await no('/api/pulse/results?month=2026-10&x=1',400);
  await no('/api/pulse/results?x=1',400);
  await no('/api/pulse/results',401,{routes:make(null),why:'로그인 전'});
  await no('/api/pulse/results',405,{request:req('POST')});
  await no('/api/pulse/results',403,{request:req('GET',{'x-synk-demo':'1'})});
  await no('/api/pulse/results',400,{request:req('GET',{'content-length':'4'}),why:'몸통'});
  assert.equal(seen.length,2,'막힌 요청은 서비스에 닿지 않는다');
  assert.equal(await make()(req(),{},at('/api/pulse/ledger')),false,'다른 주소는 넘긴다');
});

test('받은편지함: 이름표에 다른 영상의 결과가 있으면 그 영상은 세지 않고 알리고, 영상 칸이 깨진 결과는 올림으로 세지 않는다(GPT 검수 11-30 GA1 · GA2)',()=>{
  const {store,service}=seed();
  // 옛 판에서 같은 이름표로 다른 영상(이름이 다름)의 10월 결과가 올라간 자료.
  const other=film('posted-oct',{title:'다른 영상',postedAt:'2026-10-20'});
  const doc=store.get(PULSE_SALES_INDEX,'p1'),oct=report('2026-10',other);
  store.put('pulseMarketingReports','p1:sales:2026-10-posted-oct',{projectId:'p1',kind:'sales',runId:oct.runId,report:oct,uploadedAt:NOW,uploadedBy:'u1'});
  store.put(PULSE_SALES_INDEX,'p1',{...doc,heads:[{...doc.heads[0],runId:oct.runId,title:'10월 결과',measuredAt:oct.measuredAt},...doc.heads]});
  const board=service.staffBoard(user,'2026-11');
  assert.deepEqual(board.broken.filter(item=>item.reason==='clash'),[{projectId:'p1',title:'가 프로젝트',reason:'clash',source:'posted-oct'}]);
  assert.equal(board.items.some(item=>item.source==='posted-oct'),false,'다른 영상의 숫자를 이 영상의 「올림」으로 보이지 않는다');
  // 영상 칸이 깨진 11월 결과(올린 날 칸이 없거나 없는 날): 쓰는 길처럼 세지 않아 그 달은 다시 올릴 차례로 남는다.
  for(const change of [r=>{delete r.film.postedAt;},r=>{r.film.postedAt='2026-02-30';}]){
    const w=seed(),key='p1:sales:2026-11-posted-oct',body=w.store.get('pulseMarketingReports',key);change(body.report);w.store.put('pulseMarketingReports',key,body);
    const nov=w.service.staffBoard(user,'2026-11').items.find(item=>item.source==='posted-oct');
    assert.deepEqual([nov.status,nov.report,nov.bound],['waiting',null,false]);
    // 쓰는 길도 같은 판단이다: 고친 결과를 다시 올리면 받는다.
    assert.equal(w.service.save(user,'p1',{report:report('2026-11',film('posted-oct',{postedAt:'2026-10-20'}))}).replaced,true);
  }
});

test('보낸 날: 저장된 값이 오늘보다 늦어도(다른 시계로 적힌 자료) 그대로 다시 저장할 수 있고, 새로 적거나 바꾼 늦은 날만 막는다(GPT 검수 11-30 GA3)',()=>{
  const {store,service}=world(),base={store:{name:'가 상점',url:'https://shop.example.test/ga'}};
  store.put(PULSE_SALES_LINKS,'p1',{projectId:'p1',...base,films:[film('a',{sentOn:'2026-12-01'})],revision:1,updatedAt:NOW,updatedBy:'u1'});
  const listed=service.staffList(user,'p1').links;
  assert.equal(service.saveLinks(user,'p1',{base:1,store:listed.store,films:listed.films}).links.films[0].sentOn,'2026-12-01');
  assert.throws(()=>service.saveLinks(user,'p1',{base:2,...base,films:[film('a',{sentOn:'2026-12-02'})]}),error=>error.status===400&&error.field==='films[0].sentOn');
  assert.throws(()=>service.saveLinks(user,'p1',{base:2,...base,films:[film('a',{sentOn:'2026-12-01'}),film('b',{sentOn:'2026-12-01'})]}),error=>error.status===400&&error.field==='films[1].sentOn');
});

test('받은편지함: 오늘과 이번 달은 한국 날짜로 센다 — UTC로 11월 30일 16시는 한국 12월 1일이다(GPT 검수 11-30 GA5)',()=>{
  const {service}=world('2026-11-30T16:00:00.000Z'),base={store:{name:'가 상점',url:'https://shop.example.test/ga'}};
  const board=service.staffBoard(user);
  assert.deepEqual([board.today,board.current,board.months.at(-1).month,board.months[0].month],['2026-12-01','2026-12','2026-12','2026-08']);
  // 한국 날짜로 오늘인 12월 1일은 보낸 날로 받고, 12월 2일은 막는다.
  assert.equal(service.saveLinks(user,'p1',{base:null,...base,films:[film('a',{sentOn:'2026-12-01'})]}).links.films[0].sentOn,'2026-12-01');
  assert.throws(()=>service.saveLinks(user,'p1',{base:1,...base,films:[film('a',{sentOn:'2026-12-02'})]}),error=>error.status===400);
  // UTC로 11월 30일 14시 59분은 한국 11월 30일 23시 59분이다.
  assert.equal(world('2026-11-30T14:59:00.000Z').service.staffBoard(user).current,'2026-11');
});

test('받은편지함: 지난 달 결과가 달 중간까지만 잰 것이면 다시 「숫자 옮길 차례」이고 그 결과를 함께 준다. 이번 달은 중간 결과도 「올림」이다(카본 검수 11-30 A1)',()=>{
  const {service}=seed(),item=film('posted-oct',{postedAt:'2026-10-20'});
  // 10월 결과를 10월 20일까지만 재어 올렸다.
  const partial=report('2026-10',item);partial.measuredAt.to='2026-10-20T14:59:59Z';partial.checkedAt='2026-10-21T00:30:00Z';
  service.save(user,'p1',{report:partial});
  const oct=service.staffBoard(user,'2026-10').items.find(entry=>entry.source==='posted-oct');
  assert.deepEqual([oct.status,oct.report.runId,oct.bound],['numbers','2026-10-posted-oct',true]);
  assert.equal(service.staffBoard(user,'2026-10').months.find(m=>m.month==='2026-10').todo,1);
  // 끝날까지 다시 올리면 「올림」이다.
  service.save(user,'p1',{report:report('2026-10',item)});
  assert.equal(service.staffBoard(user,'2026-10').items.find(entry=>entry.source==='posted-oct').status,'sent');
  // 이번 달(11월)은 어제까지만 잴 수 있으니 달 중간 결과도 「올림」이다.
  const w=seed(),mid=report('2026-11',item);mid.measuredAt.to='2026-11-14T14:59:59Z';mid.checkedAt='2026-11-15T00:30:00Z';
  w.service.save(user,'p1',{report:mid});
  assert.equal(w.service.staffBoard(user,'2026-11').items.find(entry=>entry.source==='posted-oct').status,'sent');
});

test('전용 주소 묶음: 같은 가게를 쓰는 다른 프로젝트가 쓰는 이름표를 새로 달면 409이고, 알림에 그 프로젝트 이름을 넣지 않는다. 이미 있던 이름표 · 다른 가게는 막지 않는다(설계 검토 후속 11-30)',()=>{
  const {store,service}=world(),other={id:'u9'};
  service.saveLinks(user,'p1',{base:null,store:{name:'가 상점',url:'https://shop.example.test/ga'},films:[film('shared-film',{postedAt:'2026-11-01'})]});
  // 같은 가게(호스트와 첫 경로 마디가 같다 — 상품 주소도 같은 가게)에 같은 이름표: 막는다.
  assert.throws(()=>service.saveLinks(other,'p2',{base:null,store:{name:'나 상점',url:'https://SHOP.example.test/ga/products/7'},films:[film('shared-film')]}),
    error=>error.status===409&&error.field==='films'&&error.message.includes('「shared-film」 이름표는 같은 가게를 쓰는 다른 프로젝트에서 쓰고 있어요')&&!error.message.includes('가 프로젝트'));
  // 다른 가게면 같은 이름표도 받는다.
  assert.equal(service.saveLinks(other,'p2',{base:null,store:{name:'나 상점',url:'https://shop.example.test/na'},films:[film('shared-film')]}).links.revision,1);
  // 전에 겹쳐 저장된 자료: 이미 이 묶음에 있던 이름표는 견주지 않아 그대로 다시 저장된다. 새로 다는 이름표만 막는다.
  store.put(PULSE_SALES_LINKS,'p2',{projectId:'p2',store:{name:'나 상점',url:'https://shop.example.test/ga'},films:[film('shared-film')],revision:2,updatedAt:NOW,updatedBy:'u9'});
  assert.equal(service.saveLinks(other,'p2',{base:2,store:{name:'나 상점',url:'https://shop.example.test/ga'},films:[film('shared-film'),film('na-own')]}).links.revision,3);
  service.saveLinks(user,'p1',{base:1,store:{name:'가 상점',url:'https://shop.example.test/ga'},films:[film('shared-film',{postedAt:'2026-11-01'}),film('ga-second')]});
  assert.throws(()=>service.saveLinks(other,'p2',{base:3,store:{name:'나 상점',url:'https://shop.example.test/ga'},films:[film('shared-film'),film('na-own'),film('ga-second')]}),error=>error.status===409);
});

test('전용 주소 묶음: 가게를 바꾸면 있던 이름표도 새 가게의 다른 프로젝트와 견준다. 같은 가게인지는 표준 규칙으로 맞춘 주소로 본다(GPT 검수 11-30 GA1 · GA2 · 다시 GA1 ~ GA4)',()=>{
  const {service}=world(),other={id:'u9'},save=(base,url)=>service.saveLinks(other,'p2',{base,store:{name:'나 상점',url},films:[film('shared-film')]});
  const taken=error=>error.status===409&&error.field==='films'&&!error.code;
  service.saveLinks(user,'p1',{base:null,store:{name:'가 상점',url:'https://shop.example.test/ga'},films:[film('shared-film',{postedAt:'2026-11-01'})]});
  // 다른 가게(/na)에서 같은 이름표로 저장한 뒤 주소만 /ga로 바꾸면, 있던 이름표라도 새 가게에서는 겹치니 막는다.
  assert.equal(save(null,'https://shop.example.test/na').links.revision,1);
  assert.throws(()=>save(1,'https://shop.example.test/ga'),taken);
  // 표준 규칙으로 같은 주소: 퍼센트로 적은 예약되지 않은 글자(%67 = g), 호스트 대문자.
  for(const url of ['https://shop.example.test/%67a/products/7','https://SHOP.example.test/%67a'])assert.throws(()=>save(1,url),taken,url);
  // 다른 가게로 본다: 다른 호스트(m. · www.)와 대소문자가 다른 경로. 정상 저장을 막지 않는다.
  assert.equal(save(1,'https://m.shop.example.test/ga').links.revision,2);
  assert.equal(save(2,'https://www.shop.example.test/ga').links.revision,3);
  assert.equal(save(3,'https://shop.example.test/GA').links.revision,4);
  // /GA에 있던 이름표도 주소를 /ga로 바꾸면 새 가게라 다시 견준다.
  assert.throws(()=>save(4,'https://shop.example.test/ga'),taken);
  // 풀 수 없는 표기(%E9)가 섞여도 나머지 표기는 맞춘다: /ga%E9와 /%67a%e9는 같은 가게다.
  const two=world();two.service.saveLinks(user,'p1',{base:null,store:{name:'가 상점',url:'https://shop.example.test/ga%E9'},films:[film('x-film')]});
  assert.throws(()=>two.service.saveLinks(other,'p2',{base:null,store:{name:'나 상점',url:'https://shop.example.test/%67a%e9/products/7'},films:[film('x-film')]}),taken);
  // 예약 글자의 퍼센트 표기(%2B)와 그 글자(+)는 다른 가게다.
  const three=world();three.service.saveLinks(user,'p1',{base:null,store:{name:'가 상점',url:'https://shop.example.test/brand+outlet'},films:[film('y-film')]});
  assert.equal(three.service.saveLinks(other,'p2',{base:null,store:{name:'나 상점',url:'https://shop.example.test/brand%2Boutlet'},films:[film('y-film')]}).links.revision,1);
});
