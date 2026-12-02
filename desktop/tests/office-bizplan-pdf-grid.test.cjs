'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { line, makePdf } = require('./fixtures/bizplan-pdf.cjs');

const rows = [
  ['고객', '과제', '실행 방법'],
  ['서점', '재고 파악', '바로 확인'],
  ['식당', '예약 접수', '빈자리 표시'],
  ['상점', '주문 처리', '손님 호출'],
];
const starts = [35,205,375];
const content = rows.flatMap((row,r) => row.map((text,c) => line(text,starts[c],730-r*32)));
const expectRows = doc => assert.deepEqual(doc.paragraphs.map(p => [p.text,p.inTable]),rows.map(r => [r.join('\t'),true]));

test('단 사이의 가는 눈금은 두 단 본문의 순서를 바꾸지 않는다', async () => {
  const items = [], ticks = [];
  for (const [x,word] of [[24,'매장'],[310,'공급']]) {
    for (let r=0;r<160;r++) items.push({...line(word+' 계획을 검토한다.',x,755-4*r),size:2});
  }
  for (let r=0;r<200;r++) for (let c=0;c<8;c++) {
    const x=150+8*c, y=764-r*3.5;
    ticks.push(`${x} ${y} m ${x+3} ${y} l S`);
  }
  const plain = await pdfDocument(makePdf([items]));
  const withTicks = await pdfDocument(makePdf([items],{drawing:ticks}));
  assert.deepEqual(withTicks,plain);
  assert.equal(withTicks.paragraphs.filter(p => p.text.startsWith('매장')).length,160);
  assert.deepEqual(withTicks.warnings,[]);
});

test('선이 없는 손익표에서 괄호 금액과 유니코드 음수 비율을 원래 행 좌표로 확인할 수 있다', async () => {
  const records = [['영업 이익','−20 %'],['기타 비용','(100)'],['최종 합계','−120']];
  const items = records.flatMap(([label,value],r) => [line(label,35,720-18*r),line(value,325,720-18*r)]);
  const doc = await pdfDocument(makePdf([items]));
  assert.deepEqual(doc.paragraphs.map(p => [p.text,p.inTable,p.pdfRow]),records.map(([label,value],r) => [
    label+'\t'+value,true,{page:1,y:-(720-18*r),cells:[{x:35,text:label},{x:325,text:value}]},
  ]));
  assert.deepEqual(doc.warnings,[]);
});

test('한 쪽 200행의 표에서 따로 그린 셀 테두리를 따라 맨 끝까지 빈 열을 유지한다', async () => {
  const xs = [12,150,290,430,580], drawing = [], items = [];
  for (let r=0;r<=200;r++) {
    const y = 770-r*3.6;
    for (let c=1;c<xs.length;c++) drawing.push(`${xs[c-1]} ${y} m ${xs[c]} ${y} l S`);
    if (r===200) break;
    for (const x of xs) drawing.push(`${x} ${y} m ${x} ${y-3.6} l S`);
    items.push({...line('예산'+r,20,y-2.5),size:2},{...line('검토',450,y-2.5),size:2});
  }
  const doc = await pdfDocument(makePdf([items],{drawing}));
  assert.deepEqual(doc.paragraphs.map(p => [p.text,p.inTable]),
    Array.from({length:200},(_,r) => ['예산'+r+'\t\t\t검토',true]));
  assert.deepEqual(doc.warnings,[]);
});

test('표 위아래와 머리행만 가로선을 그은 PDF도 세 개의 데이터 행을 보존한다', async () => {
  const pdf = makePdf([content],{grid:{xs:[20,190,360,540],ys:[753,718,612],horizontalOnly:true}});
  expectRows(await pdfDocument(pdf));
});

test('셀마다 따로 그려 맞닿는 사각형 테두리는 표 행과 열의 경계가 된다', async () => {
  const drawing = rows.flatMap((_,r) => starts.map(x => `${x-15} ${716-r*32} 170 32 re S`));
  const doc = await pdfDocument(makePdf([content],{drawing}));
  expectRows(doc);
  assert.deepEqual(doc.warnings,[]);
});

test('머리글 아래 한 데이터 행의 설명만 두 줄이면 같은 셀에 이어 쓴다', async () => {
  const page = [line('항목',35,730),line('설명',205,730),line('서점',35,702),
    line('재고를 먼저',205,702),line('확인합니다.',205,688)];
  const pdf = makePdf([page],{grid:{xs:[20,190,420],ys:[750,718,675]}});
  const doc = await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p => p.text),['항목\t설명','서점\t재고를 먼저 확인합니다.']);
});

test('세 번째 열의 경계만 짧은 선분으로 그려도 이웃 열과 합치지 않는다', async () => {
  const xs = [10,205,400,590], ys = [760,737,715,692,673];
  const grid = {xs,ys,horizontalOnly:true};
  const drawing = [10,205,590].map(x => `${x} 673 m ${x} 760 l S`);
  for (let i=1;i<ys.length;i++) drawing.push(`400 ${ys[i]} m 400 ${ys[i-1]} l S`);
  const page = rows.flatMap((row,r) => row.map((text,c) => line(text,xs[c]+7,ys[r]-13)));
  expectRows(await pdfDocument(makePdf([page],{grid,drawing})));
});

test('표 바깥의 가까운 캡션과 주석은 셀에서 분리한다', async () => {
  const xs = [10,205,400,590], ys = [760,737,715,692,673];
  const caption = '표에 앞선 설명', note = '표 아래 주석';
  const page = [line(caption,15,770),...rows.flatMap((row,r) => row.map((text,c) => line(text,xs[c]+7,ys[r]-13))),line(note,15,661)];
  const doc = await pdfDocument(makePdf([page],{grid:{xs,ys}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),[[caption,false],...rows.map(r=>[r.join('\t'),true]),[note,false]]);
});

test('완전 격자 안에서 항목을 비우고 두 설명이 줄바꿈되면 셀별로 이어진다', async () => {
  const page = [line('항목',35,730),line('설명',205,730),line('비고',375,730),
    line('서점',35,702),line('입고된 책을 먼저',205,702),line('담당자에게 결과를',375,702),
    line('확인합니다.',205,688),line('안내합니다.',375,688)];
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[20,190,360,540],ys:[750,718,675]}}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t설명\t비고','서점\t입고된 책을 먼저 확인합니다.\t담당자에게 결과를 안내합니다.']);
  assert.deepEqual(doc.warnings,[]);
});

test('합계선이 있는 표와 줄무늬 표에서도 수치가 별도 관측이면 각 금액의 행을 남긴다', async () => {
  const page = [line('항목',30,745),line('금액',240,745),line('재료비',30,715),line('100',240,715),
    line('인건비',30,697),line('200',240,697),line('300',240,679),line('합계',30,648),line('600',240,648)];
  const grid = {xs:[10,220,550],ys:[765,731,664,630],horizontalOnly:true};
  for (const drawing of [[],['0.85 g 10 669 540 19 re f 0 g']]) {
    const doc = await pdfDocument(makePdf([page],{grid,drawing}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t금액','재료비\t100','인건비\t200','\t300','합계\t600']);
  }
});

test('가로선만 있는 표의 긴 마지막 비고는 앞의 빈 두 칸을 보존한다', async () => {
  const page = [line('항목',35,748),line('단위',205,748),line('비고',375,748),
    line('예산',35,718),line('천원',205,718),line('없음',375,718),line('비고가 이전 셀보다 길다',375,690)];
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[20,190,360,590],ys:[765,735,710,670],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),[
    ['항목\t단위\t비고',true],['예산\t천원\t없음',true],['\t\t비고가 이전 셀보다 길다',true]]);
});

test('쪽 머리글 선이나 위쪽 표가 있어도 가운데 캡션을 아래쪽 표에 넣지 않는다', async () => {
  const second = [line('둘째 표',205,680),line('예산',35,657),line('기간',205,657),line('금액',375,657),
    line('물류',35,631),line('매달',205,631),line('닷새',375,631)];
  const grid = {xs:[20,190,360,540],ys:[670,647,618]};
  const first = [line('지역',35,760),line('구분',205,760),line('시장',375,760),
    line('서울',35,730),line('서점',205,730),line('매장',375,730)];
  const upper = [20,190,360,540].map(x=>`${x} 710 m ${x} 777 l S`)
    .concat([777,746,710].map(y=>`20 ${y} m 540 ${y} l S`));
  for (const hasFirst of [false,true]) {
    const doc = await pdfDocument(makePdf([[...(hasFirst?first:[]),...second]],{grid,drawing:hasFirst?upper:['20 780 m 540 780 l S']}));
    assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),[
      ...(hasFirst?[['지역\t구분\t시장',true],['서울\t서점\t매장',true]]:[]),
      ['둘째 표',false],['예산\t기간\t금액',true],['물류\t매달\t닷새',true]]);
  }
});

test('한 괘선 사이에 제목도 값도 없는 서술 줄이 겹치면 원래 행과 위치를 보존한다', async () => {
  const page = [line('문제',35,730),line('접근',205,730),line('결과',375,730),
    line('지역 매장',35,703),line('예약 업무',205,703),line('운영 부담',375,703),
    line('작은 매장',35,690),line('도착 안내',205,690),line('현장 의견',375,690)];
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[20,190,360,540],ys:[750,718,675]}}));
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['문제\t접근\t결과','지역 매장\t예약 업무\t운영 부담','작은 매장\t도착 안내\t현장 의견']);
  assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.pdfRow.page,p.pdfRow.y,p.pdfRow.cells.map(c=>c.x)]),
    [[1,-703,[35,205,375]],[1,-690,[35,205,375]]]);
});

test('구간 중간에 끝나는 내부 경계는 비고의 원래 위치를 남기고 확인을 요청한다', async () => {
  const page = [line('항목',35,748),line('단위',205,748),line('비고',375,748),
    line('예산',35,720),line('천원',205,720),line('현장 의견',375,698)];
  const grid = {xs:[20,190,360,540],ys:[765,735,681],horizontalOnly:true};
  const drawing = [20,190,540].map(x=>`${x} 681 m ${x} 765 l S`).concat('360 712 m 360 765 l S');
  const doc = await pdfDocument(makePdf([page],{grid,drawing}));
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.at(-1).pdfRow,{page:1,y:-698,cells:[{x:375,text:'현장 의견'}]});
});
