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
  assert.deepEqual(parse('prices','\n웨딩 패키지 1,500,000\n\n쿠키 2,500'),{rows:[{item:'웨딩 패키지',price:1500000},{item:'쿠키',price:2500}],errors:[]});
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
    '케이크: 1,50,000원','케이크,대: 35,000','케이크,35000,메모','1:1 레슨: 50,000','커피,35 , 000'];
  assert.deepEqual(parse('prices',bad.join('\n')),{rows:[],errors:bad.map((_,i)=>i+1)});
  assert.deepEqual(parse('prices','케이크 35,000 원\n아메리카노: 4,500원\n쿠키 2: 500').rows,
    [{item:'케이크',price:35000},{item:'아메리카노',price:4500},{item:'쿠키 2',price:500}]);
});
test('줄 끝에 온전한 금액이 서 있으면 천 단위 쉼표를 구분자로 보지 않는다',()=>{
  const reads=[['쿠키 2,500원','쿠키',2500],['쿠키 2,500','쿠키',2500],['프리미엄 B 1,500,000원','프리미엄 B',1500000],['쿠키2,500원','쿠키',2500],['케이크(1호)43,500원','케이크(1호)',43500],
    ['쿠키 ₩2,500','쿠키',2500],['쿠키₩2,500원','쿠키',2500],['쿠키 \\2,500','쿠키',2500],['쿠키\t₩2,500','쿠키',2500],['쿠키 - 2,500원','쿠키',2500],['쿠키 … 3,000원','쿠키',3000],
    ['전단지 4,000장 단면 110,000원','전단지 4,000장 단면',110000],['전단지 4,000장: 110,000원','전단지 4,000장',110000],['10,000원권 9,500원','10,000원권',9500],
    ['가족사진(보정, 액자 포함) 250,000원','가족사진(보정, 액자 포함)',250000],['명함 1000 9,500원','명함 1000',9500],['명함 1000 양면, 9,500원','명함 1000 양면',9500],['달력 2027 4,500원','달력 2027',4500]];
  for(const [line,item,price] of reads)assert.deepEqual(parse('prices',line),{rows:[{item,price}],errors:[]},line);
  // 이름이 없거나, 이름에 다른 값과 범위가 섞이거나, 빼는 값이면 읽지 않는다. 읽으면 엉뚱한 상품에 엉뚱한 값이 선다
  for(const line of ['2,500원','₩2,500','2027.01.05 1,500','A4,500원','쿠키 -2,500원','쿠키 ~ 2,500원','쿠키 2000 ~ 3,000원','쿠키 2000 - 2,500원','쿠키 500 - 1,500원','1인 35000 → 29,500원',
    '정가 35000원 판매가 30,000원','기본 3만원 추가 5,500원','커피 3,000, 라떼 4,500원','커피 3,000 라떼 4,500원','커피 3000 라떼 4000','커피 3.000 라떼 4,500원','HOT 4.0 ICE 4,500원','아메리카노 3.0 3,500','HOT 4.0 ICE 5,000원','커피 3000won 라떼 4,500원','남 커트 이만원 여 커트 25,500원','커트 만오천원 펌 85,000원','아메리카노 4,50원','커트 18,5원','구독자 12,500','누적 판매 1,234','커피 3000원 라떼 3,000원','커피 3000 조각 6,500원','커피 3,000부터 라떼 4,500원','커피 3000원부터 라떼 4,500원',
    '튤립 3,000 장미 4,500원','케이크 35,000 조각 6,500원','쿠키(2,000, 대) 2,500원'])assert.deepEqual(parse('prices',line),{rows:[],errors:[1]},line);
  // 쉼표로만 갈리는 줄이 섞인 글의 「쿠키 2,500」은 쿠키 2가 500원일 수도 있다. 한 이름에 다른 값이 거듭 서는 「세트 1,500」과 「세트 2,600」도 그렇다
  assert.deepEqual(parse('prices','마들렌,2500\n쿠키 2,500\n케이크 35,000'),{rows:[{item:'마들렌',price:2500},{item:'케이크',price:35000}],errors:[2]});
  assert.deepEqual(parse('prices','세트 1,500\n세트 2,600\n쿠키 3,500'),{rows:[{item:'쿠키',price:3500}],errors:[1,2]});
  assert.deepEqual(parse('prices','세트1,500\n세트2,600').errors,[1,2]);
  assert.deepEqual(parse('prices','라떼 4,500\n라떼 5,000\n라떼 5,500'),{rows:[{item:'라떼',price:5000}],errors:[1,3]});
  assert.deepEqual(parse('prices','쿠키, 2,500원\n마들렌 3,500원').rows,[{item:'쿠키',price:2500},{item:'마들렌',price:3500}]);
  // 값만 떨어져 나온 줄은 쉼표로 가른 글이라는 증거가 아니다. 쉼표로 가른 줄이 있으면 「초6,250,000원」도 읽는다
  assert.deepEqual(parse('prices','쿠키 2,500원\n3,500원'),{rows:[{item:'쿠키',price:2500}],errors:[2]});
  assert.deepEqual(parse('prices','영어 회화,250,000원\n초6,250,000원'),{rows:[{item:'영어 회화',price:250000},{item:'초6',price:250000}],errors:[]});
});
test('만에서 끊긴 값, 한 줄에 선 두 값, 시각과 조회 수를 상품 하나의 값으로 읽지 않는다',()=>{
  for(const line of ['여성 커트 2만5,000원','클리닉 3만 5,500원','케이크 3만 5,000원','2만5,000원','1 만8,000원','초6,250,000원','룸1,150,000','명함 200,110,000원',
    '가족사진 25만 액자 35,500원','평일 8만 주말 125,500원','정가 4만8천 판매가 43,500원','샷 추가 500 / 사이즈업 1,500','흑백 100 컬러 1,500','카네이션 900 비누꽃 2,500','커트(남 15000) 여 18,500',
    '1시간 50000 2시간 95,500','남자 커트 15000/여자 커트 18,500','아메리카노 3000 / 3,500','케이크 48000 43,500','커피 2950 라떼 3,950','커트 15000 → 35,000원','정액권 3만 5,000원','쿠키 3천 500원',
    '정가 35,000원','판매가 29,500원','리뷰 1,234','찜 2,345','아메리카노 3, 500원','아메리카노 3 ,500원','주말(토, 일) 10:30','라스트오더 20:30'])
    assert.deepEqual(parse('prices',line),{rows:[],errors:[1]},line);
});
test('이름에 든 수량, 규격, 액면과 「원」으로 시작하는 말은 다른 값으로 보지 않는다',()=>{
  const reads=[['1대1 원데이 클래스 80,000원','1대1 원데이 클래스',80000],['초3 원어민 회화 125,500원','초3 원어민 회화',125500],['10원빵 3,000원','10원빵',3000],['2원 생중계 350,000원','2원 생중계',350000],
    ['명함 1000 양면 25,000원','명함 1000 양면',25000],['명함 1000 양면 9000','명함 1000 양면',9000],['명함 200 - 15,000원','명함 200',15000],['퍼즐 1000 피스 25,500원','퍼즐 1000 피스',25500],['디퓨저 1000 ml 15,500원','디퓨저 1000 ml',15500],
    ['테이블 1200 x 800 185,500원','테이블 1200 x 800',185500],['4*6 500원','4*6',500],['4*6,500원','4*6',500],['2027 달력 3,500원','2027 달력',3500],['바지 30 블랙 35,500원','바지 30 블랙',35500],['처음처럼 16.5 5,000원','처음처럼 16.5',5000],['필름 6.1 인치 아이폰 15,000원','필름 6.1 인치 아이폰',15000],['이원 생중계 120,500원','이원 생중계',120500],['100% 생과일주스 4,500원','100% 생과일주스',4500],['티셔츠 100~200장 8,500원','티셔츠 100~200장',8500],['가족사진 25만 액자, 35,500원','가족사진 25만 액자',35500],['5*7 2,000원','5*7',2000],['8*10 5,500원','8*10',5500],['콜라 500 2,000원','콜라 500',2000],['콜라 500 2,500원','콜라 500',2500],['보조배터리 10000 35,000원','보조배터리 10000',35000],
    ['답례떡 20개(개당 1500원) 30,000원','답례떡 20개(개당 1500원)',30000],['3만원 꽃다발 30,000원','3만원 꽃다발',30000],['꽃다발 3만원 30,000원','꽃다발 3만원',30000],['3만원대 선물 32,000원','3만원대 선물',32000],
    ['정액권 30만원 270,000원','정액권 30만원',270000],['30만원 회원권 285,500원','30만원 회원권',285500],['조회수 1만 150,000원','조회수 1만',150000],['상태 A- 35,000원','상태 A-',35000],['커트 → 15,000원','커트',15000]];
  for(const [line,item,price] of reads)assert.deepEqual(parse('prices',line),{rows:[{item,price}],errors:[]},line);
});
test('안내대로 이름 뒤에 쌍점을 찍으면 이름에 쉼표가 있어도 읽고, 쉼표에서도 갈리는 이름은 되묻는다',()=>{
  for(const item of ['명함 1,000 장','파마(기장추가 10,000원)','현수막 5,000 x 900','포인트 10,000점','커트, 드라이','세트 1, 2','커피 3000 조각']){
    assert.deepEqual(parse('prices',item+' 27,500원'),{rows:[],errors:[1]},item);
    assert.deepEqual(parse('prices',item+': 27,500원'),{rows:[{item,price:27500}],errors:[]},item);
  }
  assert.deepEqual(parse('prices','가족사진(보정,액자 포함): 300,500원').rows,[{item:'가족사진(보정,액자 포함)',price:300500}]);
  for(const line of ['커피 3,000, 라떼: 4,500원','커피 3000, 라떼: 4,500원','커피 3,000원, 라떼: 4,500원','케이크,대: 35,000']){
    assert.deepEqual(parse('prices',line),{rows:[],errors:[1]},line);
  }
});

test('만과 천으로 적은 값도 읽는다',()=>{
  const reads=[['베이직 70만원','베이직',700000],['프리미엄 A 100만원','프리미엄 A',1000000],['디지털형(돌 A형) 30만 원','디지털형(돌 A형)',300000],['커트 1만8천원','커트',18000],['커트 1만 8천원','커트',18000],['커트 2.5만원','커트',25000],
    ['쿠키 3천원','쿠키',3000],['주방 공사 1,200만원','주방 공사',12000000],['주방 공사 1200만 원','주방 공사',12000000],['전단지 4,000장 11만원','전단지 4,000장',110000],['명함 1000 양면 2만원','명함 1000 양면',20000],['전단지 1만 5만원','전단지 1만',50000],
    ['증명사진 - 2만원','증명사진',20000],['세트 2 3만원','세트 2',30000],['10P 앨범 추가 5만원','10P 앨범 추가',50000],['상담 30분 5만원','상담 30분',50000],['정액권 30만 27만원','정액권 30만',270000],['정액권 30만원 27만원','정액권 30만원',270000],
    ['커트, 2만원','커트',20000],['커트,2만5천','커트',25000],['커트\t2만','커트',20000],['주방 공사, 1,200만원','주방 공사',12000000],['1. 돌스냅 25만원','돌스냅',250000]];
  for(const [line,item,price] of reads)assert.deepEqual(parse('prices',line),{rows:[{item,price}],errors:[]},line);
  // 안내대로 쌍점을 찍으면 「원」이 없어도 값이다
  for(const said of ['2만원','2만 원','2만','20000','2 만원'])assert.deepEqual(parse('prices','커트, 드라이: '+said),{rows:[{item:'커트, 드라이',price:20000}],errors:[]},said);
  assert.deepEqual(parse('prices','베이직 70만원\n화보앨범 80만원\n쿠키 2,500원').rows.map(x=>x.price),[700000,800000,2500]);
  assert.equal(parse('bookings','R01,케이크,2026-12-24,13:30,1,4만2천원').rows[0].amount,42000);
});
test('값이 둘이거나 끊기거나 조건이 붙은 만원 줄은 읽지 않는다',()=>{
  for(const line of ['전단지 1만','커트 2만','70만원','베이직 70만원부터','베이직 70만원~','베이직 30~50만원','베이직 30 ~ 50만원','베이직 30만원 ~ 50만원','베이직 30만원~50만원','베이직 45만원 → 30만원','디지털형 30만 원 → 이벤트 참여 시 20만 원','앨범 추가 +20만원',
    '평일 3만원 주말 4만원','기본 3만원 추가 5천원','커트 1만 염색 8만원','커트 1만 염색 8천원','커트 2천 펌 3만원','대인 2만원, 1만5천원','커트 2만, 펌 8만원','커트 만 5천원','커트 이만 5천원','커트 만 5,000원','가족사진 20 - 30만원','가족사진 20에서 30만원','가족사진 20부터 30만원','가족사진 20만원에서 30만원','가족사진 20만원에서 300,000원','가족사진 10,15만원','가족사진 10, 15만원','도배 5십만 5천원','도배 천 200만원','도배 이백 50만원','벽걸이 최저 8만원','벽걸이 최저 80,000원','이사 약 30만원','세트 2 만원','커트 3만원 5만원','조회수 1만 5천원','정가 4만원',
    '출장비 부천, 시흥, 안산 3만원','쌍둥이 10만원 / 셋째 10만원 추가','프리미엄 B 150만원 (2인 촬영)','커트 0만원','커트 2만원 할인','지인을 소개하면 2만원 할인','전단지 1만 2만원'])
    assert.deepEqual(parse('prices',line),{rows:[],errors:[1]},line);
  // 쉼표로 가른 글의 「주방 공사 1,200만원」은 주방 공사 1이 200만원일 수도 있다. 「1,200만원」은 쉼표로 가른 증거가 아니다
  assert.deepEqual(parse('prices','도배,2500000\n주방 공사 1,200만원'),{rows:[{item:'도배',price:2500000}],errors:[2]});
  assert.deepEqual(parse('prices','주방 공사 1,200만원\n도배 2,500,000원').rows,[{item:'주방 공사',price:12000000},{item:'도배',price:2500000}]);
});
test('숫자가 빠진 줄 하나가 옆의 온전한 줄까지 막거나 틀리게 하지 않는다',()=>{
  assert.deepEqual(parse('prices','아메리카노 4,50원\n라떼 4,500원\n쿠키2,500원'),{rows:[{item:'라떼',price:4500},{item:'쿠키',price:2500}],errors:[1]});
  assert.deepEqual(parse('prices','봉투,50\n쿠키,2500').rows,[{item:'봉투',price:50},{item:'쿠키',price:2500}]);
});

test('글머리표와 번호는 이름에 넣지 않는다',()=>{
  for(const lead of ['- ','-','• ','* ','· ','1. ','12) ','(3) ','① ','⑩','✔ ','▶ ','★','🍰 ','✔️ ','- 1. ','※ ']){
    assert.deepEqual(parse('prices',lead+'커트 18,500원'),{rows:[{item:'커트',price:18500}],errors:[]},lead);
    assert.deepEqual(parse('prices',lead+'5호 케이크: 35,000원'),{rows:[{item:'5호 케이크',price:35000}],errors:[]},lead);
  }
  // 수와 기호에 뜻이 있는 이름과, 이름 없이 값만 있는 줄
  for(const [line,item] of [['2.5 리터 콜라 3,000원','2.5 리터 콜라'],['10원빵 3,000원','10원빵'],['4*6 500원','4*6'],['[신상] 라떼 4,500원','[신상] 라떼'],['(소) 족발 28,000원','(소) 족발'],['~30장 5,000원','~30장'],['1 커트 18,000원','1 커트'],['쿠키 ①2,500원','쿠키 1']]){
    assert.equal(parse('prices',line).rows[0]?.item,item,line);
  }
  for(const line of ['- 5,000원','-5,000원','1. 5,000원','+ 토퍼 추가 5,000원'])assert.deepEqual(parse('prices',line),{rows:[],errors:[1]},line);
  assert.deepEqual(parse('prices','라떼 - 4,500\n라떼 5,500'),{rows:[],errors:[1,2]});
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
