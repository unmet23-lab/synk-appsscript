'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pdfDocument} = require('../src/office-bizplan-pdf.cjs');
const {makePdf,line} = require('./fixtures/bizplan-pdf.cjs');

const image = height => 'q 600 0 0 '+height+' 0 0 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q';
const half = [image(400)], full = [image(800)];
const checkedScan = pdf => assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
const partial = [{code:'PDF_PARTIAL_TEXT',pages:[1]}];

test('수식어가 붙은 단위 열과 수량 열은 별도 문단의 발행일 옆에서도 표 값으로 읽는다',async()=>{
  for (const label of ['분량 단위','제작단위(쪽)','측정값']) {
    const page=[line(label,40,760,0),line('납품 수량',220,760,1),
      line('쪽',40,640,2),line('7',220,640,3),line('발행일: 2026.12.03',380,640,4)];
    const doc=await pdfDocument(makePdf([page],{tagged:true,tableRows:[[0,1],[2,3]],underlay:full}));
    assert.deepEqual(doc.paragraphs.filter(p=>p.inTable).map(p=>p.text),[label,'납품 수량','쪽','7']);
    assert.deepEqual(doc.warnings,partial);
  }
});

test('태그 표의 수량 30과 단위 쪽은 두 개의 TD 값으로 남는다',async()=>{
  for (const x of [300,69]) {
    const page=[line('수량',40,776,0),line('단위',x,776,1),line('30',40,710,2),line('쪽',x,710,3)];
    const doc=await pdfDocument(makePdf([page],{tagged:true,tableRows:[[0,1],[2,3]],underlay:half}));
    assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),page.map(item=>[item.text,true]));
    assert.deepEqual(doc.warnings,partial);
  }
});

test('괘선 표에 담긴 날짜와 같은 행의 금액 500을 상단 12%에서도 보존한다',async()=>{
  const rows=[['항목','기준일','금액'],['발행일','2026.12.03','500']];
  const page=rows.flatMap((row,r)=>row.map((s,c)=>line(s,40+c*190,768-r*64)));
  const grid={xs:[30,220,410,585],ys:[785,745,680]};
  const doc=await pdfDocument(makePdf([page],{grid,underlay:half}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
  assert.deepEqual(doc.warnings,partial);
});

test('같은 기준선의 표 밖 쪽과 한 TD 안의 7은 하나의 쪽 표기로 판별한다',async()=>{
  const page=[line('사업계획서',40,768,0),line('쪽',145,96,1),line('7',285,96,2)];
  await checkedScan(makePdf([page],{tagged:true,tableRows:[[0],[2]],underlay:full}));
});

test('발행일의 날짜와 시각이 다른 텍스트 조각인 도장을 본문으로 세지 않는다',async()=>{
  const page=[line('사업계획서',40,766),line('발행일: 2026.12.03',40,420),line('10:30',310,420),line('1',290,23)];
  await checkedScan(makePdf([page],{underlay:full}));
});

test('발행일이 한 칸에 날짜와 함께 있어도 옆 금액 500은 독립한 값이다',async()=>{
  const rows=[['발행 기준','신청액'],['발행일: 2026.12.03','500']];
  const page=rows.flatMap((row,r)=>row.map((s,c)=>line(s,40+c*280,768-r*64)));
  const doc=await pdfDocument(makePdf([page],{grid:{xs:[30,310,580],ys:[785,745,680]},underlay:half}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
  assert.deepEqual(doc.warnings,partial);
});

for (const [stamp,headers] of [
  ['2026.12.03',['사업명','단계','협력 활동','계획']],
  ['Page 14 of 22',['접수번호','발행일','20260073','2026. 12. 3.']],
]) {
  test('여백의 태그 표는 본문 구간의 쪽번호와 '+stamp+'를 표 값으로 만들지 않는다',async()=>{
    const page=headers.map((s,i)=>line(s,40+i%2*240,776-Math.floor(i/2)*27,i))
      .concat(line('쪽',40,200,4),line('- 7 -',150,200,5),line(stamp,350,200,6));
    await checkedScan(makePdf([page],{tagged:true,tableRows:[[0,1],[2,3]],underlay:full}));
  });
}

test('같은 줄의 쪽번호를 빼고도 태그의 실제 신청액이 있으면 값을 읽는다',async()=>{
  const page=[line('사업계획서',40,768,0),line('신청액',400,768,1),line('쪽',35,400,2),
    line('7',120,400,3),line('500',400,400,4)];
  const doc=await pdfDocument(makePdf([page],{tagged:true,tableRows:[[1],[4]],underlay:full}));
  assert.ok(doc.paragraphs.some(p=>p.inTable && p.text==='500'));
  assert.deepEqual(doc.warnings,partial);
});

test('날짜와 발행 시각이 각각 TH에 대응하는 두 TD이면 두 필드를 모두 읽는다',async()=>{
  const page=[line('날짜',40,764,0),line('발행 시각',310,764,1),
    line('발행일: 2026.12.03',40,710,2),line('10:30',310,710,3)];
  const doc=await pdfDocument(makePdf([page],{tagged:true,tableRows:[[0,1],[2,3]],underlay:half}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),page.map(c=>[c.text,true]));
  assert.deepEqual(doc.warnings,partial);
});

for (const [name, tags, tail, y] of [
  ['쪽과 숫자가 인접한 두 TD이고 옆에 날짜가 있는 경우', [1,2], '발행일: 2026.12.03', 96],
  ['쪽은 표 밖이고 숫자만 TD이며 옆에 날짜가 있는 경우', [2], '발행일: 2026.12.03', 96],
  ['머리글 표와 떨어진 쪽·숫자·날짜가 한 줄에 있는 경우', [], '2026.12.03', 400],
  ['머리글 표와 떨어진 쪽·숫자·다른 쪽 표기가 한 줄에 있는 경우', [], 'Page 14 of 22', 400],
]) {
  test(name+'는 쪽번호를 사업계획서 본문으로 세지 않는다',async()=>{
    const page=[line('사업계획서',40,768,0),line('쪽',145,y,1),line('7',tags.length===2?160:260,y,2),
      line(tail,390,y,3)];
    const tableRows=tags.length ? [[0],tags] : [[0]];
    await checkedScan(makePdf([page],{tagged:true,tableRows,underlay:full}));
  });
}
