'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createOps,validate}=require('../src/solio-ops-host.cjs');
const {readTable,publish}=require('../src/solio-ops-files.cjs');
const {addMail,addStatements}=require('../src/solio-ops-sources.cjs');
const work=require('../src/solio-ops-work.cjs');
const mods=['pack','sales','shop','work'].map(n=>require('../src/solio-ops-'+n+'.cjs'));
const schema=Object.assign({},...mods.map(m=>m.schemas));
function fixture(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'ops-app-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let account='owner', generation=1, last, picked=home;
  const opts={userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:account},sessionGeneration:generation}),
    pick:async()=>picked&&{path:picked,online:true},open:async p=>{last=p;return '';},
    now:()=>new Date(2026,11,14,10),readApp:async()=>({plan:{ok:true,canon:{identity:{brandName:'연습관'},essence:{pricing:'촬영 20,000원'}}}}),
    checkSites:async urls=>urls.map(u=>({...u,mobile:true,status:'down'}))};
  let api=createOps(opts);
  const call=async(action,data,params={})=>{
    const r=action?await api.run({action,revision:data.revision,...params}):await api.snapshot();
    assert.ok(r.ok,JSON.stringify(r));return r.data;
  };
  return {home,call,opts,get api(){return api;},get last(){return last;},
    pick(v){picked=v;},switch(id){account=id;generation++;api.accountChanged();},restart(){api=createOps(opts);}};
}
function put(dir,file,content){
  const p=path.join(dir,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,content);
}
test('한 통합문서에서 주문을 가져오고 CSV와 중복되면 합산을 멈춘다',async t=>{
  const app=fixture(t),fresh=await app.call('setup',await app.call());
  assert.ok(fresh.source);
  const file=path.join(app.last,'사업자료.xlsx');
  assert.ok(fs.statSync(file).size>0);
  assert.deepEqual(fs.readdirSync(app.last).filter(x=>x.endsWith('.csv')),[]);
  const row=['1','인쇄소','포토카드','30','장','접수'];
  const {workbook}=require('../src/solio-ops-pack-excel.cjs');
  fs.writeFileSync(file,workbook([['주문',schema.주문.map(()=>20),[schema.주문,row]]]));
  const ready=await app.call();
  assert.ok(ready.cards.some(c=>c.kind==='work'&&c.canExport),JSON.stringify(ready));
  records(app.last,{주문:[row]});
  const problem=await app.call();
  assert.match(problem.notices.join(' '),/주문 자료가 엑셀과 CSV/);
  assert.ok(!problem.cards.some(c=>c.kind==='work'&&c.canExport));
});
test('큰 납품과 잘못된 카드 명세는 무관한 주문을 막지 않는다',async t=>{
  const app=fixture(t);await app.call('setup',await app.call());
  const dir=app.last;
  records(dir,{주문:[['1','인쇄소','엽서','2','장','접수']],납품:[['A1','연습','완료.mp4','완료.mp4','','','확인','','','']]});
  put(dir,'납품/A1/완료.mp4','');fs.truncateSync(path.join(dir,'납품/A1/완료.mp4'),129*1024*1024);
  put(dir,'카드/~$열어둠.xlsx','임시 잠금');
  const ready=await app.call();
  assert.match(ready.notices.join(' '),/128MB/);
  assert.doesNotMatch(ready.notices.join(' '),/열어둠/);
  put(dir,'카드/오류.csv','잘못된 열');
  const partial=await app.call();
  assert.match(partial.notices.join(' '),/카드 자료/);
  const order=partial.cards.find(c=>c.kind==='work');
  assert.ok(order.canExport);
  assert.ok(!partial.cards.some(c=>c.kind==='delivery'&&c.canExport));
  assert.match((await app.call('export',partial,{id:order.id})).message,/저장했습니다/);
  fs.renameSync(path.join(dir,'납품/A1/완료.mp4'),path.join(dir,'납품/A1/미등록.mp4'));
  assert.doesNotMatch((await app.call()).notices.join(' '),/128MB/);
});
test('저장 도중 분이 바뀌어도 일반 업무는 계속하고 시작한 예약은 중지한다',async t=>{
  const app=fixture(t);await app.call('setup',await app.call());
  records(app.last,{주문:[['1','인쇄소','엽서','2','장','접수']],
    취소자리:[['S1','2026-12-14','10:01','12:00','취소']],
    대기자:[['W1','S1','가게3','2026-12-14','10:01','12:00','1','예','대기','']]});
  const ready=await app.call();
  let calls=0;
  app.opts.now=()=>new Date(2026,11,14,10,calls++===0?0:1);
  app.restart();
  const response=await app.api.run({action:'choose',id:ready.cards.find(c=>c.kind==='wait').id,choice:'contact',revision:ready.revision});
  assert.equal(response.code,'STALE');
  calls=0;
  assert.match((await app.call('export',ready,{id:ready.cards.find(c=>c.kind==='work').id})).message,/저장했습니다/);
});
test('자정이 지나면 예전 연락문 저장을 막고 다시 읽은 CSV에서 빠진 조건만 묻는다',async t=>{
  const app=fixture(t);
  const december=new Date(2026,11,31,23,59), january=new Date(2027,0,1,0,0);
  let saving=false, reads=0;
  app.opts.now=()=>saving && reads++>0 ? january : december;
  app.restart();
  await app.call('setup',await app.call());
  const dir=app.last;
  const csv=['\uFEFF'+schema.문의.join(','),
    '1,가,2026-12-31,수신,1월 2일 00:00 예약하면 할인되나요?,,A',
    '2,나,2026-12-31,수신,"２０개 견적 부탁드립니다.\r\n> 1월 2일까지 5개",,B',
    ''].join('\r\n');
  put(dir,'문의.csv',csv);
  const before=await app.call();
  const leads=before.cards.filter(c=>c.kind==='lead'&&c.canExport);
  assert.equal(leads.length,2);
  const id=leads.find(c=>c.detail.startsWith('건번호 A\n')).id;
  const exportOld=()=>app.api.run({action:'export',id,revision:before.revision});
  // 첫 요청은 점검과 저장 직전 확인 사이에 자정을 넘긴다. 두 번째는 처음부터 다음 날이다.
  saving=true;
  assert.equal((await exportOld()).code,'STALE');
  assert.ok(reads>=2);
  assert.equal((await exportOld()).code,'STALE');
  assert.ok(!fs.readdirSync(dir).some(f=>f.startsWith('솔리오 결과')));
  let current=await app.call();
  assert.equal(current.asOf,'2027-01-01');
  for(const lead of leads){
    const reviewed=current.cards.find(c=>c.id===lead.id);
    current=await app.call('export',current,{id:lead.id});
    const saved=fs.readFileSync(path.join(app.last,'연락문.txt'),'utf8');
    assert.equal(saved,reviewed.draft);
    const body=saved.split('\n').slice(1).join(' ');
    assert.doesNotMatch(body,/확정|할인됩니다|가능합니다|\d원|\d%/);
    if(lead.id===id){
      assert.match(body,/예약.*할인.*확인/);
      assert.doesNotMatch(body,/날짜|시간|알려 주/);
    }else{
      assert.match(body,/일정.*알려/);
      assert.match(body,/견적/);
      assert.doesNotMatch(saved,/수량|5개|예약/);
    }
  }
  assert.equal(fs.readFileSync(path.join(dir,'문의.csv'),'utf8'),csv);
});
test('공개 주소는 점검할 때만 다시 확인하고 저장은 확인한 화면을 참조한다',async t=>{
  const app=fixture(t);
  let probes=0;
  app.opts.checkSites=async urls=>{probes++;return urls.map(u=>({...u,mobile:true,status:'ok'}));};
  app.restart();
  await app.call('setup',await app.call());
  records(app.last,{가게정보:[['네이버','문의링크','https://example.com/form','2026-12-13']]});
  const shown=await app.call();
  assert.equal(probes,1);
  await app.call('export',shown,{id:shown.cards.find(c=>c.kind==='shop').id});
  assert.equal(probes,1);
  await app.call();
  assert.equal(probes,2);
});
test('분리형 한글로 저장된 폴더, 표, 파일 이름도 읽어 납품한다',async t=>{
  const app=fixture(t); await app.call('setup',await app.call());
  const src=path.join(app.home,'맥');fs.mkdirSync(src);
  const row=['A1','가람','완료.txt','확정.txt','','','안내','','',''];
  put(src,'납품.csv'.normalize('NFD'),[schema.납품,row].map(x=>x.join(',')).join('\n'));
  put(src,'납품/A1/확정.txt'.normalize('NFD'),'완성 문서');
  app.pick(src);
  const connected=await app.call('connect',await app.call());
  const item=connected.cards.find(c=>c.kind==='delivery');
  const approved=await app.call('choose',connected,{id:item.id,choice:'approve'});
  assert.ok(approved.cards.some(c=>c.kind==='delivery'&&c.canExport),JSON.stringify(approved));
});
test('메일의 재연락 동의는 해당 내용에 한해 직접 확인하며 변경되면 다시 묻는다',async t=>{
  const app=fixture(t);await app.call('setup',await app.call());
  const dir=app.last;
  function email(id,hour,text){
    return 'From: Store <store@example.com>\r\nSubject: Booking\r\nDate: Thu, 10 Dec 2026 '+hour+':00:00 +0900\r\nMessage-ID: <'+id+'@example.com>\r\n\r\n'+text+'\r\n';
  }
  put(dir,'메일/수신/R1/문의.eml',email('r','09','Photo available?'));
  put(dir,'메일/발신/R1/답장.eml',email('s','10','Yes'));
  const before=await app.call(), item=before.cards.find(c=>c.kind==='lead');
  assert.ok(!item.canExport&&!item.draft);
  const ok=await app.call('choose',before,{id:item.id,choice:'consent'});
  assert.ok(ok.cards.find(c=>c.id===item.id).draft);
  const revoked=await app.call('choose',ok,{id:item.id,choice:'undoConsent'});
  assert.ok(!revoked.cards.find(c=>c.id===item.id).canExport);
  await app.call('choose',revoked,{id:item.id,choice:'consent'});
  put(dir,'메일/발신/R1/답장.eml',email('s','10','Corrected terms'));
  assert.equal((await app.call()).cards.find(c=>c.id===item.id).canExport,false);
});
test('연결 폴더를 사용할 수 없으면 기존 문의는 읽을 수 있어도 저장은 안내하지 않는다',async t=>{
  const app=fixture(t);
  app.opts.readApp=async()=>({estimate:{ok:true,data:{threads:[{id:'T1',status:'reply',subject:'촬영',replyDraft:'안녕하세요.'}]}}});
  app.restart();
  const setup=await app.call('setup',await app.call());
  assert.equal(setup.cards.find(c=>c.kind==='lead').canExport,true);
  fs.renameSync(app.last,app.last+' 이동');
  const missing=await app.call();
  assert.equal(missing.cards.find(c=>c.kind==='lead').canExport,false);
  assert.ok(missing.notices.length);
  assert.ok(!missing.suggestion.includes('lead'));
});
test('등록 주소 열 개를 초과하면 직전 결과를 보존하고 한도를 알린다',async t=>{
  const app=fixture(t);
  app.opts.readApp=async()=>({plan:{ok:true},sites:{items:Array.from({length:11},(_,i)=>({url:'https://example.com/shop'+i,result:{status:'ok'}}))}});
  app.restart();
  const d=await app.call('setup',await app.call());
  assert.match(d.notices.join(' '),/첫 10개/);
  assert.match(d.cards.find(c=>c.kind==='shop').detail,/shop10/);
});
function records(folder,sets){
  for(const [key,rows] of Object.entries(sets))
    put(folder,key+'.csv',[schema[key],...rows].map(row=>row.join(',')).join('\r\n'));
}
test('오늘에서 계정별 실제 여덟 종류 준비, 승인, 묶음 실행, 재시작 및 변경 감지',async t=>{
  const app=fixture(t);
  const empty=await app.call();
  assert.equal(empty.source,'');
  assert.ok(empty.notices.length);
  const started=await app.call('setup',empty),dir=app.last;
  assert.ok(started.source);assert.ok(fs.existsSync(path.join(dir,'먼저 읽어 주세요.txt')));
  records(dir,{
    문의:[['M1','가게1','2026-12-11','수신','주차 가능한가요?','예','L1'],['M2','가게2','2026-12-10','수신','주차장이 있나요?','예','L2']],
    견적:[['Q1','가게3','1','2026-12-05','확정','촬영','500000','KRW']],
    입금:[['T1','Q1','2026-12-10','입금','100000','KRW','']],
    가게정보:[['기준','주차','건물 지하 1시간 무료','2026-12-13'],['네이버','문의링크','https://example.com/form','2026-12-13']],
    취소자리:[['S1','2026-12-15','11:00','12:00','취소']],
    대기자:[['W1','S1','가게3','2026-12-15','11:00','12:00','1','예','대기','']],
    납품:[['J1','가게4','완성.txt','최종.txt','초기.txt','','열어 보세요.','','','']],
    카드거래:[['B1','2026-12-06','업체','900','KRW']],
    영수증:[['B1','2026-12-06','업체','900','KRW','진짜.txt']],
    주문:[['1','인쇄소','엽서','2','장','접수'],['2','인쇄소','엽서','5','장','접수']]
  });
  put(dir,'납품/J1/최종.txt','최종 문서');put(dir,'원본/J1/초기.txt','비공개 초기 작업');put(dir,'증빙/진짜.txt','합성 영수증');
  let data=await app.call();
  const find=k=>data.cards.find(c=>c.kind===k);
  for(const kind of ['lead','balance','shop','delivery','tax','wait','faq','work']){
    const card=find(kind);assert.ok(card,kind);assert.ok(card.canExport||card.choices.length,JSON.stringify(card));
    assert.ok(!card.outputs&&!card.make);assert.ok(card.choices.every(c=>!('key'in c)));
  }
  assert.match(find('work').detail,/7 장/);
  assert.match(find('lead').draft,/건물 지하 1시간 무료/);
  assert.ok(!JSON.stringify(data).includes('비공개 초기 작업'));
  const params={id:find('wait').id,choice:'contact'};
  const twice=await Promise.all([1,2].map(()=>app.api.run({action:'choose',revision:data.revision,...params})));
  assert.equal(twice.filter(r=>r.ok).length,1);
  assert.equal(twice.find(r=>!r.ok).code,'STALE');
  data=await app.call();
  data=await app.call('choose',data,{id:find('delivery').id,choice:'approve'});
  data=await app.call('saveRecipe',data,{name:'월말',kinds:['delivery','tax','work']});
  app.restart();data=await app.call();
  assert.equal(data.recipes.length,1);assert.equal(find('delivery').canExport,true);
  data=await app.call('runRecipe',data,{id:data.recipes[0].id});
  const paths=fs.readdirSync(app.last,{recursive:true});
  assert.deepEqual(fs.readdirSync(app.last).sort(),['1 납품','2 정산','3 업종별 업무']);
  assert.ok(paths.some(p=>p.endsWith('납품.zip')));assert.ok(paths.some(p=>p.endsWith('.xlsx')));
  assert.ok(paths.some(p=>p.endsWith('발주서 1.txt')));
  const id=find('delivery').id;
  put(dir,'납품/J1/최종.txt','검토 후 바뀐 파일');
  assert.equal((await app.api.run({action:'export',id,revision:data.revision})).code,'STALE');
  data=await app.call();assert.equal(find('delivery').canExport,false);
  data=await app.call('removeRecipe',data,{id:data.recipes[0].id});
  data=await app.call('month',data,{month:'2026-11'});assert.equal(data.month,'2026-11');
  app.switch('another');
  assert.equal((await app.call()).source,'');
  assert.equal((await app.api.run({action:'open',revision:data.revision})).code,'STALE');
  app.switch('owner');data=await app.call();
  data=await app.call('disconnect',data);assert.equal(data.source,'');assert.ok(fs.existsSync(dir));
});
test('취소와 회원 변경, 자료 형식 오류가 정상 처리로 표시되지 않는다',async t=>{
  const app=fixture(t);
  const initial=await app.call();app.pick(null);
  assert.equal((await app.api.run({action:'connect',revision:initial.revision})).code,'CANCELLED');
  app.pick(app.home);await app.call('setup',initial);
  put(app.last,'문의.csv','날짜,고객\n날짜없음,가게');
  const failed=await app.call();assert.match(failed.notices.join(' '),/문의/);
  assert.equal(failed.cards.length,0);
  app.opts.readApp=async()=>{app.switch('other');return {};};app.restart();
  assert.equal((await app.api.snapshot()).code,'AUTH_CHANGED');
});
test('압축 결과의 상위 경로와 원본 덮어쓰기, 위조한 업무 종류를 거절한다',async t=>{
  const app=fixture(t);
  await assert.rejects(publish(app.home,'시험',[{name:'../누출',bytes:'x'}],()=>{}));
  await assert.rejects(publish(app.home,'시험',[{name:'같음',bytes:'a'},{name:'같음',bytes:'b'}],()=>{}));
  assert.deepEqual(fs.readdirSync(app.home),[]);
  assert.throws(()=>validate({action:'saveRecipe',name:'업무',kinds:['shell'],revision:'a'.repeat(24)}));
  assert.throws(()=>validate({action:'choose',id:'../',choice:'apply',revision:'a'.repeat(24)}));
  assert.deepEqual(readTable(Buffer.from('\ufeff이름,내용\r\n"가게,지점","본문\n""문구"""\n'),['내용','이름'],'시험'),[{이름:'가게,지점',내용:'본문\n"문구"'}]);
  assert.throws(()=>readTable(Buffer.from('이름,이름\na,b'),['이름','내용'],'시험'));
});
test('이메일 내보내기와 실제 형식 카드 CSV를 중복 없이 읽는다',()=>{
  const bytes=Buffer.from('From: Store <store@example.com>\r\nSubject: Booking\r\nDate: Thu, 10 Dec 2026 09:00:00 +0900\r\nMessage-ID: <x@example.com>\r\n\r\nCan I book a photo?\r\n');
  const ctx={tables:{},files:['a','b'].map(n=>({name:'메일/수신/R1/'+n+'.eml',bytes})),state:{}};
  const notices=[];addMail(ctx,notices,[]);
  assert.equal(ctx.tables.문의.length,1);assert.equal(ctx.tables.문의[0].건번호,'R1');
  assert.equal(ctx.tables.문의[0].동의,'');
  const card=Buffer.from('거래일,가맹점명,종류,금액,통화,출처,상태\n2026-12-03,가게,청구,2300,KRW,카드명세,청구확정\n');
  ctx.files=['a','b'].map(n=>({name:'카드/'+n+'.csv',bytes:card}));
  addStatements(ctx,notices);assert.equal(ctx.tables.카드거래.length,1);
  assert.match(notices.join(' '),/중복/);
});
test('업종별 업무는 출석과 신청을 분리하고 단위와 중복을 확인한다',()=>{
  const reports=work.build({month:'2026-12',tables:{
    수업:[['신청','A'],['출석','B'],['취소','C']].map(([상태,이름])=>({일자:'2026-12-10',과정:'글쓰기',수강번호:이름,이름,상태,학습내용:'초고',다음과제:'퇴고'})),
    원가:[{메뉴:'국수',재료:'면',매입금액:'1500',매입수량:'500',사용수량:'125',단위:'g'}]
  }});
  assert.equal(reports[0].outputs.length,2);
  assert.match(reports[0].outputs[1].bytes,/퇴고/);
  assert.match(reports[1].detail,/375원/);
});
test('빈 시트와 CSV를 함께 써도 미입금 확인과 증빙 한쪽만 있는 월의 미확인 내역을 내보낸다', async t=>{
  const app=fixture(t);
  await app.call('setup',await app.call());
  const dir=app.last;
  const write=(k,row)=>put(dir,k+'.csv',schema[k].join(',')+'\n'+row.join(',')+'\n');
  write('견적',['Q1','예시','1','2026-12-01','확정','시안 제작','90000','KRW']);
  const item=['T1','2026-12-03','인쇄소','15400','KRW'];
  for(const side of ['카드거래','영수증']){
    if(side==='영수증'){
      fs.unlinkSync(path.join(dir,'카드거래.csv'));
      put(dir,'증빙/받음.txt','예시 영수증');
      write(side,[...item,'받음.txt']);
    }else write(side,item);
    const data=await app.call(), card=data.cards.find(c=>c.kind==='tax');
    assert.ok(data.cards.find(c=>c.kind==='balance').choices.some(c=>c.id==='noPayment'));
    assert.equal(card.canExport,true);
    assert.match(card.detail,/대응 기록 없음/);
    await app.call('export',data,{id:card.id});
    assert.deepEqual(fs.readdirSync(path.join(app.last,'세무사전달')),['2026-12-증빙대조.xlsx']);
  }
});

test('입금 시트가 없을 때와 비어 있을 때를 구분하고 미입금 확인 뒤 실제 입금을 다시 반영한다',async t=>{
  const app=fixture(t);
  await app.call('setup',await app.call());
  const file=path.join(app.last,'사업자료.xlsx');
  const {workbook}=require('../src/solio-ops-pack-excel.cjs');
  const write=rows=>{
    const sheets=[['견적',schema.견적.map(()=>20),[schema.견적,['Q1','예시','1','2026-12-01','확정','시안 제작','90000','KRW']]]];
    if(rows)sheets.push(['입금',schema.입금.map(()=>20),[schema.입금,...rows]]);
    fs.writeFileSync(file,workbook(sheets));
  };
  const balance=data=>data.cards.find(c=>c.kind==='balance');
  write();
  const missing=balance(await app.call());
  assert.equal(missing.canExport,false);
  assert.deepEqual(missing.choices,[]);
  write([]);
  const initial=await app.call(),card=balance(initial);
  assert.equal(card.canExport,false);
  assert.ok(card.choices.some(c=>c.id==='noPayment'));
  const confirmed=await app.call('choose',initial,{id:card.id,choice:'noPayment'});
  assert.match(balance(confirmed).draft,/남은 금액 90,000원/);
  app.restart();
  const afterRestart=await app.call();
  assert.match(balance(afterRestart).draft,/남은 금액 90,000원/);
  const exported=await app.call('export',afterRestart,{id:card.id});
  assert.match(fs.readFileSync(path.join(app.last,'잔금안내.txt'),'utf8'),/남은 금액 90,000원/);
  write([['P1','Q1','2026-12-14','입금','35000','KRW','']]);
  assert.equal((await app.api.run({action:'export',id:card.id,revision:exported.revision})).code,'STALE');
  const paid=balance(await app.call());
  assert.match(paid.draft,/남은 금액 55,000원/);
  assert.deepEqual(paid.choices,[]);
});

test('같은 실행에서는 같은 표만 한 번 풀고 수정된 행, 다른 표와 증빙 바이트를 다시 읽는다',async t=>{
  const {load,stamp}=require('../src/solio-ops-files.cjs');
  const app=fixture(t),dir=app.home;
  const {workbook}=require('../src/solio-ops-pack-excel.cjs');
  const make=n=>workbook([['주문',schema.주문.map(()=>20),[schema.주문,['1','인쇄소','엽서',n,'장','접수']]]]);
  put(dir,'사업자료.xlsx',make('2'));
  put(dir,'문의.csv',[schema.문의.join(','),'a,이름,2026-12-12,수신,문의,,A'].join('\n'));
  put(dir,'증빙/a.txt','abc');
  const identity=stamp(dir),parsed=new Map();
  const read=(digestOnly=false)=>load(dir,identity,schema,()=>{},{parsed,digestOnly});
  const first=await read(),original=parsed.get('사업자료.xlsx');
  assert.ok(original);
  first.tables.주문[0].수량='99';first.tables.문의.push({});
  const second=await read();
  assert.equal(second.tables.주문[0].수량,'2');
  assert.equal(second.tables.문의.length,1);
  assert.equal(parsed.get('사업자료.xlsx'),original);
  assert.deepEqual(await read(true),{digest:first.digest});
  put(dir,'증빙/a.txt','abd');
  assert.notEqual((await read(true)).digest,first.digest);
  put(dir,'사업자료.xlsx',make('3'));
  assert.equal((await read()).tables.주문[0].수량,'3');
  assert.notEqual(parsed.get('사업자료.xlsx'),original);
  put(dir,'문의.csv','알 수 없는 열\n');
  await assert.rejects(read(true),{code:'TABLE'});
  put(dir,'문의.csv',schema.문의.join(','));
  await read();
  put(dir,'사업자료.xlsx','손상된 문서');
  await assert.rejects(read(),{code:'TABLE',message:/사업자료/});
});
test('일괄 저장을 준비하는 사이 원본이 바뀌면 결과를 쓰지 않는다',async t=>{
  const app=fixture(t);
  let dir;
  app.opts.domains=[{schemas:{주문:schema.주문},build:ctx=>ctx.tables.주문?.length?[{
    kind:'work',id:'sample',title:'주문',make:async()=>{
      records(dir,{주문:[['1','인쇄소','엽서','3','장','접수']]});
      return [{name:'결과.txt',bytes:'엽서 2장'}];
    }
  }]:[]}];
  app.restart();
  await app.call('setup',await app.call());dir=app.last;
  records(dir,{주문:[['1','인쇄소','엽서','2','장','접수']]});
  const data=await app.call('saveRecipe',await app.call(),{name:'발주',kinds:['work']});
  const result=await app.api.run({action:'runRecipe',revision:data.revision,id:data.recipes[0].id});
  assert.equal(result.code,'STALE');
  assert.equal(fs.readdirSync(dir).some(name=>name.startsWith('솔리오 결과')),false);
});
test('사업 점검의 연결 창과 진행 및 오류 안내에서 같은 이름의 업무 폴더를 쓴다',()=>{
  for(const file of ['src/solio-ops-host.cjs','src/solio-ops-files.cjs','src/solio-ops-book.cjs','renderer/solio-ops-panel.mjs']){
    const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    assert.match(source,/업무 폴더/);
    assert.doesNotMatch(source,/자료 폴더|사업 폴더|양식 폴더/);
  }
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/새 업무 폴더를 만들 위치.+기존 업무 폴더 연결/);
});
