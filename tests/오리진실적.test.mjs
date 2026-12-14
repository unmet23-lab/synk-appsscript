import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ledger from '../desktop/src/revenue-ledger.cjs';
import { 접수집계, 매출집계, 지출집계, 채널집계, 한국날 } from '../tools/lib/실적판정.mjs';
import { 요약, 실적읽기, 증빙읽기, 매출읽기 } from '../tools/오리진실적.mjs';

const now=Date.parse('2027-01-16T01:20:00+09:00'), day=86400000;
const inquiry=(id,x={})=>({id,createdAt:now-40*day,classification:{category:'release'},
  message:'private-content',email:'private@example.test',...x});
const invoice=(id,거래일,금액,extra={})=>({id,row:JSON.stringify({거래일,발급자:'Google Play',종류:'청구',금액,통화:'KRW',
  주문번호:'SOP.0000-0000-0000-00000'+(id==='A'?'':'..0'),서비스:'private-plan',...extra})});
const old=invoice('A','2026-12-01','140'),next=invoice('B','2027-01-01','100');
const prefs={lastCheck:new Date(now-5000).toISOString(),scan:{errors:[]},leadDays:3};
const sale=(id,x={})=>({id,body:JSON.stringify({id,ref:'secret-order',type:'매출',currency:'KRW',dept:'PRODUCTS',amount:'90',
  date:'2027-01-03',due:'2027-01-18',...x})});

test('한국 자정, 시험과 별도 요청 제외, 사전예약을 구매로 바꾸지 않는다',()=>{
  assert.equal(한국날(Date.parse('2026-12-31T15:00Z')),'2027-01-01');
  const r=접수집계([inquiry('x',{classification:{category:'test'}}),inquiry('y',{classification:{category:'privacy'}}),
    inquiry('app',{classification:{category:'solio-app'}}),inquiry('z',{createdAt:now-61*day}),
    inquiry('a',{registration:{waitlistOnly:true}}),inquiry('b',{salesPurpose:{pending:true},salesOutcome:{contract:'2027-01-01'}})],
    new Map([['b',{at:now-40*day+60000}],['x',{at:now}]]),now);
  assert.deepEqual([r.접수,r.사전예약,r.용도미확인,r.발송,r.발송시간중앙분,r.계약],[2,1,1,1,1,null]);
  assert.doesNotMatch(JSON.stringify(r),/private/);
});
test('확인한 상품 문의만 기한 비교. 미응답과 기한 전인 건은 분리',()=>{
  const item=(id,delta,outcome)=>inquiry(id,{createdAt:now-delta*day,salesPurpose:{decision:'product',eligible:true},salesOutcome:outcome});
  const r=접수집계([item('a',40,{consultation:한국날(now-33*day),contract:한국날(now-10*day)}),
    item('b',32,{consultation:false,contract:false,checkedOn:한국날(now-day)}),
    item('c',3,{consultation:한국날(now),contract:null}),item('d',45,{contract:false,checkedOn:한국날(now-43*day)})],new Map(),now);
  assert.deepEqual([r.상품문의,r.상담,r.계약,r.상담관찰,r.계약관찰,r.기한내상담,r.기한내계약,r.계약미확인],[4,2,1,2,2,1,1,1]);
  assert.throws(()=>접수집계([item('x',10,{contract:'2030-01-01'})],new Map(),now));
  const held=접수집계([item('t',40,{consultation:false,checkedOn:한국날(now-33*day)}),
    item('u',40,{contract:false,checkedOn:한국날(now-10*day)})],new Map(),now);
  assert.deepEqual([held.상담관찰,held.계약관찰],[0,0]);
});
test('문의 중복과 손상된 시각은 보류하고 허위 발송은 세지 않는다',()=>{
  assert.equal(접수집계([inquiry('a'),inquiry('b',{createdAt:now+1}),inquiry('c',{createdAt:now-61*day,classification:null})],new Map(),now).접수,1);
  assert.throws(()=>접수집계([inquiry('a'),inquiry('a')],new Map(),now));
  assert.throws(()=>접수집계([inquiry('a',{createdAt:'?'})],new Map(),now));
  assert.equal(접수집계([inquiry('a')],new Map([['a',{at:now+1}]]),now).발송,0);
});
test('원화와 달러를 정수로 따로 집계하고 연속된 같은 구독만 비교한다',()=>{
  const r=지출집계([old,next,invoice('C','2027-01-03','0.13',{통화:'USD',발급자:'test'}),
    invoice('D','2027-01-03','0.14',{통화:'USD',발급자:'test'})],now);
  assert.deepEqual(r.갱신,[{통화:'KRW',대조:1,감소:'40',증가:'0'}]);
  assert.equal(r.통화별.find(x=>x.통화==='USD').청구,'0.27');
  assert.doesNotMatch(JSON.stringify(r),/SOP|private/);
});
test('상품 변경, 환불, 누락된 회차, 날짜 간격 오류는 구독비 절감으로 쓰지 않는다',()=>{
  for(const x of [{서비스:'다른 상품'},{종류:'환불'},{주문번호:'SOP.0000-0000-0000-00000..2'},{거래일:'2027-01-10'}]){
    assert.deepEqual(지출집계([old,invoice('B','2027-01-01','100',x)],now).갱신,[]);
  }
  assert.deepEqual(지출집계([old,next,invoice('D','2027-01-03','100',{종류:'환불'})],now).갱신,[]);
  for(const bad of [next,invoice('Z','2027-02-30','1'),invoice('Z','2027-01-12','1.001'),invoice('Z','2027-01-12','10',{통화:'abc'})]){
    assert.throws(()=>지출집계([next,bad],now));
  }
});
test('유효 거래만 읽고 미등록, 금액 불일치, 오래된 점검을 구분한다',()=>{
  assert.equal(매출집계([],prefs,now).등록,0);
  const rows=[sale('1'),sale('2',{type:'입금',due:'',fee:'3'}),sale('3',{type:'환불',due:'',amount:'10'})];
  const r=매출집계(rows,prefs,now);
  assert.equal(r.합계[0].순입금,'77');assert.equal(r.합계[0].매출,'80');
  assert.equal(r.부서별[0].부서,'PRODUCTS');
  const due=매출집계([sale('1')],prefs,now);
  assert.equal(due.기한임박,1);assert.equal(due.합계[0].미수,'90');
  const late=매출집계([sale('1',{due:'2027-01-14'})],prefs,now);
  assert.equal(late.연체,1);assert.equal(late.합계[0].미수,'90');
  assert.equal(매출집계([sale('2',{type:'입금',due:''})],prefs,now).미연결입금,1);
  assert.doesNotMatch(JSON.stringify(r),/secret/);
  assert.deepEqual(매출집계(rows,{...prefs,scan:{errors:['private-file']}},now).합계,[]);
  assert.throws(()=>매출집계(rows,{...prefs,lastCheck:'2025-01-10'},now));
});
test('전일 비교 표본과 전체를 구분하고 미래 날짜와 잘못된 분모를 받지 않는다',()=>{
  const sample=x=>채널집계({overview:{postCount:12,metrics:{views:{day:{count:3,eligible:12,baseDate:'2027-01-15',endDate:'2027-01-16',delta:-9,...x}}}}},now);
  assert.equal(sample({}).조회변화,-9);
  assert.equal(sample({count:0}).비교,null);
  assert.throws(()=>sample({count:13}));
  assert.throws(()=>sample({baseDate:'2027-01-16',endDate:'2027-01-17'}));
});

function privateFolder(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-outcomes-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const add=(p,content,age=5000)=>{
    const f=path.join(dir,p); fs.mkdirSync(path.dirname(f),{recursive:true});
    fs.writeFileSync(f,typeof content==='string'?content:JSON.stringify(content));
    const time=new Date(now-age); fs.utimesSync(f,time,time);
  };
  const db=(p,fn)=>{
    const f=path.join(dir,p);fs.mkdirSync(path.dirname(f),{recursive:true});
    const c=new DatabaseSync(f); try{fn(c);}finally{c.close();}
  };
  return {dir,add,db};
}

test('읽기 전용 장부에서 취소된 매출과 비공개 메모를 제외한다',t=>{
  const {dir}=privateFolder(t);
  const run=(action,x={})=>ledger.runLedger(path.join(dir,'매출'),action,x,new Date(now),['PRODUCTS']);
  run('add',{entry:JSON.parse(sale('a').body)});
  run('void',{id:'a'});
  run('add',{entry:JSON.parse(sale('b').body)});
  run('scan');
  assert.equal(매출읽기(dir,now).등록,1);
});
test('부분 조회, 이전 회차의 카드 대조, 오래된 자료와 행 불일치를 탐지한다',t=>{
  const {dir,add,db}=privateFolder(t);
  db('근거/영수증등록.sqlite',c=>{
    c.exec('CREATE TABLE receipt(id,row)');c.prepare('INSERT INTO receipt VALUES(?,?)').run(next.id,next.row);
  });
  const status='발급처 자동 입력표 1건\n발급처 증빙으로 확인한 결제 1건, 환불 0건\n다시 확인할 원문 또는 거래 2건\n로컬 파일 판독 3개 (PDF 3개). 다시 읽을 파일 0개.\n';
  const card='이번 실행에서 대조 보고서를 갱신했습니다.\r\n';
  add('근거/수집도구/계정.json',{accounts:[{slot:1,account:'private@example.test'}]});
  add('근거/메일색인/마지막완료.json',{1:new Date(now-5000).toISOString()});
  add('근거/메일색인/조회결과.json',[{slot:1,complete:true}]);
  add('영수증 처리 현황.txt',status);add('카드 대조 상태.txt',card);
  const stamp=new Date(now-6000);
  fs.utimesSync(path.join(dir,'근거','영수증등록.sqlite'),stamp,stamp);
  add('영수증/자동입력.csv','a',4000);
  assert.equal(증빙읽기(dir,now).정상,false);
  add('영수증/자동입력.csv','a');
  assert.equal(증빙읽기(dir,now).정상,true);
  assert.doesNotMatch(JSON.stringify(증빙읽기(dir,now)),/private/);
  add('카드 대조 상태.txt',card,6000);
  assert.equal(증빙읽기(dir,now).정상,false);
  add('카드 대조 상태.txt',card);
  add('근거/메일색인/조회결과.json',[{slot:1,complete:false}]);
  assert.equal(증빙읽기(dir,now).받은수,0);
  add('영수증 처리 현황.txt',status.replace('입력표 1건','입력표 0건'));
  assert.throws(()=>증빙읽기(dir,now));
  add('영수증 처리 현황.txt',status);
  add('근거/메일색인/조회결과.json',[{slot:1,complete:true}]);
  assert.equal(증빙읽기(dir,now).정상,true);
  assert.throws(()=>증빙읽기(dir,now+7200001));
  add('카드 대조 상태.txt',card,-4*3600000);
  assert.throws(()=>증빙읽기(dir,now+5*3600000));
  assert.throws(()=>증빙읽기(dir,now+day));
});
test('재시도 중 바뀐 점검 시각을 회복하되 한국 자정 이후의 다른 날 결과를 섞지 않는다',async()=>{
  let at=now,n=0;
  const r=await 실적읽기({시계:()=>at,재시도ms:0,접수:()=>{if(!n++){at+=1000;throw Error();}return {접수:0};},
    매출:()=>매출집계([],{...prefs,lastCheck:new Date(now+500).toISOString()},at),
    증빙:()=>({정상:true,지출:지출집계([],at)}),성과:()=>({}),채널:()=>{at+=day;return {비교:1};}});
  assert.deepEqual(r.복구,['접수']);assert.equal(r.매출.등록,0);
  assert.deepEqual(r.실패,['채널']);assert.equal(r.채널,undefined);
});
test('실패한 출처만 한 번 복구하고 오류 원문은 내보내지 않는다',async()=>{
  let tries=0,blocked=0;
  const r=await 실적읽기({now,재시도ms:0,접수:()=>{if(!tries++)throw Error('private');return 접수집계([],new Map(),now);},
    매출:()=>매출집계([],prefs,now),채널:()=>{blocked++;throw Object.assign(Error('private'),{status:403});},
    증빙:()=>{throw Error('private');},성과:()=>({요점:[],행동:[]})});
  assert.deepEqual(r.복구,['접수']);assert.deepEqual(r.실패,['증빙','채널']);assert.equal(blocked,1);
  assert.doesNotMatch(요약(r)+JSON.stringify(r),/private/);assert.match(요약(r),/순입금 미확인/);
});
