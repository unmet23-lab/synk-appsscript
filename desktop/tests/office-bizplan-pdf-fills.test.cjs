'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pdfDocument} = require('../src/office-bizplan-pdf.cjs');
const {line,makePdf} = require('./fixtures/bizplan-pdf.cjs');

const rows = [
  ['지역 특산 사과','지난 분기 성과','공급처와의 협의'],
  ['새 품종을 공급합니다.','매출이 늘었습니다.','계약을 맺었습니다.'],
  ['겨울 출하 계획','검사 결과','새 점포'],
  ['지역에서 출하합니다.','현장에서 확인했습니다.','상권에 입점합니다.'],
];
const page = rows.flatMap((row,r)=>row.map((text,c)=>line(text,20+c*195,750-r*20)));
const extract = drawing=>pdfDocument(makePdf([page],{drawing}));

test('배경색이 교대로 들어간 무선 표에서 독립 명사와 문장을 원래 행별로 읽는다',async()=>{
  // A single paint operation with two distinct stripes and a white row between.
  const result=await extract(['0.93 g 10 744 575 20 re 10 704 575 20 re f']);
  assert.deepEqual(result.paragraphs.map(p=>[p.text,p.inTable]),rows.map(row=>[row.join('\t'),true]));
  assert.deepEqual(result.warnings,[]);
});

test('세 가로선 표에서 색띠로 나뉜 금액 행은 앞 행의 금액 뒤에 붙지 않는다',async()=>{
  const data=[line('항목',20,750),line('금액',215,750),line('재료비',20,730),line('100',215,730),line('200',215,710)];
  const drawing=['0.92 g 10 704 410 20 re f'];
  const result=await pdfDocument(makePdf([data],{grid:{xs:[10,420],ys:[764,744,704],horizontalOnly:true},drawing}));
  assert.deepEqual(result.paragraphs.map(p=>[p.text,p.inTable]),[['항목\t금액',true],['재료비\t100',true],['\t200',true]]);
});

test('한 번 그린 큰 배너나 단 사이가 빈 채움 도형은 표의 경계가 되지 않는다',async()=>{
  const plain=await extract([]);
  for (const decoration of [
    ['0.9 g 10 744 575 20 re f'],
    ['0.9 g 10 744 180 20 re 205 744 180 20 re f','0.9 g 10 704 180 20 re 205 704 180 20 re f'],
    ['0.9 g 5 674 590 108 re f'],
  ]) {
    const result=await extract(decoration);
    assert.deepEqual(result.paragraphs,plain.paragraphs);
    assert.deepEqual(result.warnings,plain.warnings);
  }
});

test('배경과 같은 색을 다시 칠한 띠는 글의 원래 읽기 순서를 바꾸지 않는다',async()=>{
  const plain = await extract([]);
  const stripes = '10 744 575 20 re 10 704 575 20 re f';
  for (const underlay of [[`q 1 g ${stripes} Q`], [`q 0.92 g 0 0 600 800 re f ${stripes} Q`]]) {
    const result = await pdfDocument(makePdf([page],{underlay}));
    assert.deepEqual(result.paragraphs,plain.paragraphs);
    assert.deepEqual(result.warnings,plain.warnings);
  }
  const visible = await pdfDocument(makePdf([page],{underlay:[`q 0.92 g 0 0 600 800 re f 1 g ${stripes} Q`]}));
  assert.deepEqual(visible.paragraphs.map(p=>[p.text,p.inTable]),rows.map(row=>[row.join('\t'),true]));
});
