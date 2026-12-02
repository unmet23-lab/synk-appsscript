'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pdfDocument} = require('../src/office-bizplan-pdf.cjs');
const {line,makePdf} = require('./fixtures/bizplan-pdf.cjs');

const image = height => 'q 600 0 0 '+height+' 0 0 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q';
const fullScan = {underlay:[image(800)]};
const title = line('사업계획서',40,765);
const warnings = [{code:'PDF_PARTIAL_TEXT',pages:[1,2]}];

test('73% A4 스캔에서 원 검수의 모집 제목과 쪽번호만 있으면 거절한다',async()=>{
  const heading='2026년도 지역혁신 창업기업 사업화 지원사업 참여기업 신규 모집 신청서 및 사업계획서';
  assert.equal(heading.match(/\p{Script=Hangul}/gu).length,34);
  const scanned='q 495 0 0 742 50 50 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q';
  const pdf=makePdf([[line(heading,35,805),line('1',295,30)]],{pageWidth:595,pageHeight:842,underlay:[scanned]});
  await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
});

test('전면 스캔에 중앙의 사업계획서 표제와 여백의 법인명·쪽번호만 있으면 거절한다',async()=>{
  const heading=line('사업계획서',245,410);
  const footer=line('1',290,25);
  for (const issuer of ['(주)시냅스','주식회사 시냅스','(주)시냅스 1/1','(주)시냅스 (쪽 1)']) {
    const pdf=makePdf([[line(issuer,40,765),heading,footer]],fullScan);
    await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
  }
  const photoCover=[line('(주)시냅스',40,765),heading,footer];
  const doc=await pdfDocument(makePdf([photoCover],{underlay:[image(480)]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),photoCover.map(item=>item.text));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('전면 스캔에서 단독 법인명 또는 표제와 함께 있는 별도 설명을 보존한다',async()=>{
  const footer=line('1',290,25), heading=line('사업계획서',245,410);
  for (const page of [
    [line('(주)시냅스',40,765),footer],
    [line('(주)시냅스 - 3월에 검증을 마쳤습니다.',40,765),heading,footer],
    [line('시제품 검증 현황',40,765),heading,footer],
    [line('(주)시냅스',40,765),heading,line('납품을 시작했습니다.',35,55),footer],
  ]) {
    const doc=await pdfDocument(makePdf([page],fullScan));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

for (const [label,first,y] of [['아래 16%에 놓인 쪽번호',1,128],['1201쪽부터 시작하는 발췌본의 꼬리말',1201,40]]) {
  test(label+'의 연속된 인쇄 번호만 남은 스캔을 판별한다',async()=>{
    const pages=[first,first+1].map(n=>[title,line(String(n),290,y)]);
    await assert.rejects(pdfDocument(makePdf(pages,fullScan)),{code:'PDF_SCANNED'});
  });
}

test('본문 중앙의 순차적인 숫자는 두 쪽의 같은 위치에 있어도 읽는다',async()=>{
  const pages=[1,2].map(n=>[title,line(String(n),290,395)]);
  const doc=await pdfDocument(makePdf(pages,fullScan));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['사업계획서','1','사업계획서','2']);
  assert.deepEqual(doc.warnings,warnings);
});

test('여백 가까이 숫자가 있어도 인쇄 쪽순서대로 늘지 않으면 값을 보존한다',async()=>{
  const pages=[700,920].map(n=>[title,line(String(n),290,128)]);
  const doc=await pdfDocument(makePdf(pages,fullScan));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['사업계획서','700','사업계획서','920']);
  assert.deepEqual(doc.warnings,warnings);
});

for(const [label,positions] of [['위아래',[[40,765],[40,35]]],['좌우',[[35,760],[260,760]]]]) {
  test('사진 설명이 같은 글이어도 '+label+' 위치가 달라지면 두 설명을 모두 보존한다',async()=>{
    const caption='시제품의 내구성 검증을 마쳤습니다.';
    const pages=positions.map(([x,y])=>[line(caption,x,y)]);
    const doc=await pdfDocument(makePdf(pages,{underlay:[image(320)]}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[caption,caption]);
    assert.deepEqual(doc.warnings,warnings);
  });
}

test('머리말에 괄호로 붙인 인쇄 쪽번호가 원래 쪽 순서대로 바뀌는 스캔을 감지한다',async()=>{
  const pages=[1,2].map(n=>[line('솔리오 검토 자료 (쪽 '+n+')',40,768)]);
  await assert.rejects(pdfDocument(makePdf(pages,fullScan)),{code:'PDF_SCANNED'});
});

test('머리말과 비슷해도 괄호 안의 서로 다른 업무 번호와 설명은 보존한다',async()=>{
  const texts=['솔리오 검토 자료 (과제 1)','솔리오 검토 자료 (과제 2)'];
  const doc=await pdfDocument(makePdf(texts.map(s=>[line(s,40,768)]),fullScan));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),texts);
  assert.deepEqual(doc.warnings,warnings);
});
