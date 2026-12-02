'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pdfDocument} = require('../src/office-bizplan-pdf.cjs');
const {line,makePdf} = require('./fixtures/bizplan-pdf.cjs');

const image = height => 'q 600 0 0 '+height+' 0 0 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q';
const fullScan = {underlay:[image(800)]};
const title = line('사업계획서',40,765);
const warnings = [{code:'PDF_PARTIAL_TEXT',pages:[1,2]}];

const registered='접수번호 2026-000123 (주)시냅스', issued='발급번호 2026-000456';
const onePageWarning=[{code:'PDF_PARTIAL_TEXT',pages:[1]}];

for (const y of [704,760]) {
  test('같은 P의 접수번호와 발급번호 두 필드를 각각 판별한다 (y='+y+')',async()=>{
    for (const [first,second] of [[registered,issued],[issued,registered]]) {
      const page=[{mark:0,runs:[line(first,25,y),line(second,345,y)]},line('1',290,25,1)];
      await assert.rejects(pdfDocument(makePdf([page],{...fullScan,tagged:true})),{code:'PDF_SCANNED'});
    }
  });
}

test('동일 P의 두 공식번호 앞뒤에 쓴 설명과 분명하지 않은 상호 꼬리는 원문에 남긴다',async()=>{
  for (const field of ['시제품의 납품을 확인했습니다.','코리아 연구실']) {
    for (const texts of [[field,registered,issued],[registered,issued,field]]) {
      const page=[{mark:0,runs:texts.map((s,i)=>({...line(s,[20,218,420][i],704),size:7}))},line('1',290,25,1)];
      const doc=await pdfDocument(makePdf([page],{...fullScan,tagged:true}));
      assert.equal(doc.paragraphs[0].text,texts.join(' '));
      assert.deepEqual(doc.warnings,onePageWarning);
    }
  }
});

test('한 인쇄 셀에 연이어 적힌 완전한 공식번호만 스캔으로 판별한다',async()=>{
  const both=registered+' '+issued;
  const pdf=makePdf([[line(both,25,704,0)]],{...fullScan,tagged:true});
  await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
  const note=both+'로 현장 실증 일정을 확인했습니다.';
  const doc=await pdfDocument(makePdf([[{...line(note,25,704,0),size:8}]],{...fullScan,tagged:true}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[note]);
  assert.deepEqual(doc.warnings,onePageWarning);
});

test('전체 이미지에 인쇄된 중앙 표제와 두 개의 별도 P에 놓인 접수번호·법인명을 발행처로 판별한다',async()=>{
  for (const paint of [[],['q 1 g 550 0 50 36 re f Q']]) {
    const page=[line('접수번호 2026-000123',25,760,0),line('(주)시냅스',340,760,1),line('사업계획서',230,410,2)];
    await assert.rejects(pdfDocument(makePdf([page],{tagged:true,underlay:[image(800),...paint]})),{code:'PDF_SCANNED'});
  }
});

test('접수번호와 가까워도 별도 P에 인쇄된 실제 설명은 중앙 표제와 함께 남긴다',async()=>{
  const caption='(주)시냅스의 납품을 확인했습니다.';
  const page=[line('접수번호 2026-000123',25,760,0),line(caption,345,760,1),line('사업계획서',230,410,2)];
  const doc=await pdfDocument(makePdf([page],{...fullScan,tagged:true}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
  assert.deepEqual(doc.warnings,onePageWarning);
});

test('중앙 표제가 없는 사진의 독립된 법인명은 접수번호 옆에 있어도 원문과 경고로 남긴다',async()=>{
  const page=[line('접수번호 2026-000123',25,760,0),line('(주)시냅스 랩스',340,760,1)];
  const doc=await pdfDocument(makePdf([page],{...fullScan,tagged:true}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
  assert.deepEqual(doc.warnings,onePageWarning);
});

test('중앙 표제와 접수번호 옆에 한 번 나온 여러 낱말은 상호와 진행 문구 양쪽으로 읽히면 보존한다',async()=>{
  for (const caption of ['(주)시냅스 베타 서비스 출시','(주)시냅스 정부 과제에 선정','(주)시냅스 시제품을 현장에 배치','(주)시냅스 랩스']) {
    const page=[line('접수번호 2026-000123',25,760,0),line(caption,300,760,1),line('사업계획서',230,410,2)];
    const doc=await pdfDocument(makePdf([page],{...fullScan,tagged:true}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
    assert.deepEqual(doc.warnings,onePageWarning);
  }
});

for (const [position,y] of [['머리말',760],['본문',400]]) {
  test(position+'에 놓인 서로 다른 접수번호 옆 독립 문단의 선정 결과를 두 쪽 모두 보존한다',async()=>{
    const pages=['접수번호 2026-000123','접수번호 2026-000456'].map(id=>[
      line(id,25,y,0),line('선정이다',340,y,1),
    ]);
    const doc=await pdfDocument(makePdf(pages,{...fullScan,tagged:true}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),pages.flatMap(page=>page.map(item=>item.text)));
    assert.deepEqual(doc.warnings,warnings);
  });
}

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

test('중앙 표제와 발행처 밖 모서리를 흰색으로 가려도 스캔 표지를 판별한다',async()=>{
  const page=[line('(주)시냅스',40,765),line('사업계획서',245,410)];
  const corner={underlay:[image(800),'q 1 g 555 12 20 20 re f Q']};
  await assert.rejects(pdfDocument(makePdf([page],corner)),{code:'PDF_SCANNED'});
  const clearHeader={underlay:[image(800),'q 1 g 0 715 600 85 re f Q']};
  const doc=await pdfDocument(makePdf([page],clearHeader));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(p=>p.text));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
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
