'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parse,modify,enrich,view,schemas}=require('../src/solio-daily-setup.cjs');
const {createBook,readBook}=require('../src/solio-ops-book.cjs');
const {readZip,writeZip}=require('../src/office-ooxml.cjs');
const {catalog}=require('../src/solio-studio-orders.cjs');
test('사업자료.xlsx의 가격표와 예약현황을 승인 전 후보로 불러온다',()=>{
  const zip=readZip(createBook(schemas));
  const extra=new Map();
  for(const [i,values] of [['쿠키','2500'],['A01','쿠키','2026-12-24','15:00','2','5000']].entries()){
    const name='xl/worksheets/sheet'+(i+2)+'.xml';
    const cells=values.map((s,k)=>'<c r="'+String.fromCharCode(65+k)+'2" t="inlineStr"><is><t>'+s+'</t></is></c>').join('');
    extra.set(name,zip.text(name).replace('</sheetData>','<row r="2">'+cells+'</row></sheetData>'));
  }
  const tables=readBook(writeZip(zip,extra),schemas);
  const ctx={canon:{},tables},data={daily:{}};
  const candidate=view(ctx,data).candidates;
  assert.equal(candidate.prices[0].price,2500);
  assert.equal(candidate.bookings[0].count,2);
  assert.deepEqual(data.daily,{});
});
test('가격표 OCR, 탭으로 나뉜 엑셀 표와 잘못된 행 확인',()=>{
  const prices=parse('prices','딸기 케이크 1호 42,000원\n쿠키\t2500\n초코 -8원\n휴무일: 월요일');
  assert.deepEqual(prices.rows,[{item:'딸기 케이크 1호',price:42000},{item:'쿠키',price:2500}]);
  assert.deepEqual(prices.errors,[3,4]);
  assert.equal(parse('prices','가격\t메뉴\t설명\n3,000\t단팥빵\t예시').rows[0].price,3000);
  for(const s of ['품목, 단가\n케이크, 35,000원','케이크, 35,000원','케이크,"35,000"']){
    assert.deepEqual(parse('prices',s).rows,[{item:'케이크',price:35000}]);
  }
  assert.equal(parse('bookings','예약번호,품목,날짜,시각,수량,금액\nB1,케이크,2026-12-24,13:30,1,35,000원').rows[0].amount,35000);
  assert.deepEqual(parse('prices','케이크,35,00원').errors,[1]);
  assert.deepEqual(parse('prices','\n웨딩 패키지 1,500,000\n\n쿠키 2,500').errors,[2,4]);
  assert.deepEqual(parse('prices','품목,단가\n웨딩 패키지 1,500,000').rows,[{item:'웨딩 패키지 1',price:500000}]);
  assert.deepEqual(parse('prices','웨딩 패키지\t1,500,000').rows,[{item:'웨딩 패키지',price:1500000}]);
  for(const [item,price,raw] of [['딸기 케이크 1',42000,'42000'],['쿠키 2',1000,'1,000'],['케이크 1',42000,'42,000']]){
    assert.deepEqual(parse('prices',item+','+raw).rows,[{item,price}]);
  }
  assert.deepEqual(parse('prices','1:1 레슨 1,500,000\n1:1 코칭 2,500').errors,[1,2]);
  assert.equal(parse('bookings','A\t염색\t2026-02-29\t10:00\t1\t0').errors.length,1);
  assert.equal(parse('bookings','2026122401,케이크,2026-12-24,13:30,1,35000').rows[0].id,'2026122401');
  assert.equal(parse('stock','크림\t123.5\tg').rows[0].현재고,'123.5');
});
test('금액 열 오류나 모호한 구분자를 뒤로 옮겨 다른 금액으로 해석하지 않는다',()=>{
  const bad=['케이크,35,50원','웨딩 패키지,1,50,000','딸기 케이크,2,84000','케이크: 35,50원','케이크: 42,5000원',
    '케이크: 1,50,000원','케이크,대: 35,000','아메리카노 4,500원','케이크,35000,메모','1:1 레슨: 50,000','커피,35 , 000'];
  assert.deepEqual(parse('prices',bad.join('\n')),{rows:[],errors:bad.map((_,i)=>i+1)});
  assert.deepEqual(parse('prices','케이크 35,000 원\n아메리카노: 4,500원\n쿠키 2: 500').rows,
    [{item:'케이크',price:35000},{item:'아메리카노',price:4500},{item:'쿠키 2',price:500}]);
});
test('승인한 단가와 예약만 사용하고 중복, 기존 원본 덮어쓰기와 금액 누락을 구분한다',()=>{
  const ctx={canon:{pricing:'케이크 40000원'},tables:{가격표:[{품목:'커피',단가:'3000'}]},state:{}},data={daily:{},orders:[]};
  const v={op:'apply',industry:'공방',prices:view(ctx,data).candidates.prices,stock:[],
    bookings:parse('bookings','B1\t커피\t2026-12-24\t16:00\t2\t').rows};
  assert.throws(()=>modify(ctx,data,v));v.approved=true;
  assert.throws(()=>modify({...ctx,state:{order_1:{ref:'b1'}}},data,v),/예약번호/);
  assert.throws(()=>modify(ctx,data,{...v,prices:[{item:'케 이 크',price:200}]}));
  modify(ctx,data,v);enrich(ctx,data);enrich(ctx,data);
  assert.equal(catalog(ctx).length,2);assert.equal(ctx.dailyBookings.length,1);
  assert.equal(ctx.dailyBookings[0].amount,null);
  assert.equal(ctx.dailyBase.pricing,'케이크 40000원');
  assert.equal(schemas.가격표.length,2);
});

test('사업계획서에 같은 값으로 적힌 품목은 말없이 그쪽 하나만 두고, 값이 다르면 막고 알린다',()=>{
  const ctx={canon:{pricing:'케이크 40000원'},tables:{},state:{}},data={daily:{},orders:[]};
  const v={op:'apply',industry:'공방',prices:[{item:'케 이 크',price:40000},{item:'쿠키',price:2500}],stock:[],bookings:[],approved:true};
  modify(ctx,data,v);
  assert.deepEqual(data.daily.setup.prices.map(p=>[p.item,p.price]),[['쿠키',2500]]);
  enrich(ctx,data);
  assert.equal(catalog(ctx).length,2);
  assert.ok(!view(ctx,data).notices.some(n=>/중복/.test(n)));
  assert.throws(()=>modify(ctx,data,{...v,prices:[{item:'케이크',price:35000}]}),/사업계획서/);
  // 첫 견적에서 채워 둔 품목을 같은 값으로 다시 적으면 하나로 받고, 값이 다르면 막는다
  const twice=price=>modify(ctx,data,{...v,prices:[{item:'쿠키',price:2500},{item:'쿠 키',price}]});
  twice(2500);
  assert.deepEqual(data.daily.setup.prices.map(p=>[p.item,p.price]),[['쿠키',2500]]);
  assert.throws(()=>twice(3000),/중복/);
  // 한도는 같은 품목을 하나로 합친 뒤의 수로 본다
  const many=n=>Array.from({length:n},(_,i)=>({item:'품목 '+i,price:1000+i})),put=prices=>modify({canon:{},tables:{},state:{}},{daily:{},orders:[]},{...v,prices});
  assert.doesNotThrow(()=>put([...many(80),{item:'품목 3',price:1003}]));
  assert.throws(()=>put(many(81)),/80개/);
  // 앱에서 먼저 적은 단가와 나중에 적은 사업계획서의 값이 같으면 알릴 것이 없고, 다르면 알린다
  const later=pricing=>view({canon:{pricing},tables:{},state:{}},data).notices.some(n=>/중복/.test(n));
  assert.deepEqual([later('쿠키 2500원'),later('쿠키 3000원')],[false,true]);
});

test('등록한 단가는 적은 이름과 값 그대로 쓰고, 가격 칸에서 읽던 값도 지우지 않는다',()=>{
  // 이름과 값이 이미 나뉘어 있다. 글로 이어 다시 읽으면 「게임 코인 1만」 9,000원이 「게임 코인」 19,000원이 된다
  const rows=[['마카롱 1개',2500],['스티커 장당',500],['게임 코인 1만',9000],['1. 기본 세트',30000]].map(([item,price])=>({item,price}));
  const ctx={canon:{products:'가족사진',pricing:'25만 원'},tables:{},state:{}},data={daily:{},orders:[]};
  modify(ctx,data,{op:'apply',industry:'공방',prices:rows,stock:[],bookings:[],approved:true});
  assert.deepEqual(data.daily.setup.prices,rows);
  // 「25만 원」은 가격 칸이 한 줄뿐일 때만 그 가게 상품의 값이다. 등록한 단가는 그 줄 수에 들지 않는다
  for(let i=0;i<2;i++){enrich(ctx,data);assert.deepEqual(catalog(ctx),[{item:'가족사진',price:250000},...rows]);}
  const tables={가격표:rows.map(r=>({품목:r.item,단가:String(r.price)}))};
  assert.deepEqual(view({canon:{},tables,state:{}},{daily:{}}).notices,[]);
});
