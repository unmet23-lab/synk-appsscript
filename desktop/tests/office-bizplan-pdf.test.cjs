'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { line, makePdf, koreanPlan, ambiguousPlan } = require('./fixtures/bizplan-pdf.cjs');

const linesOf = async pdf => (await pdfDocument(pdf)).paragraphs.map(p => p.text);
const rejects = (pdf, code, options) => assert.rejects(pdfDocument(pdf, options), { code });

test('PDF에서 ToUnicode가 없는 한국어 CID 글꼴을 앱의 Adobe Korea1 표로 읽는다', async () => {
  assert.deepEqual(await linesOf(koreanPlan()), ['사업계획서', '지역 서점의 주문을 한곳에서 받습니다.']);
});

test('KSCms-UHC-H의 다중 바이트 한글을 로컬 표로 복원한다', async () => {
  // CP949, not Unicode; the stream contains no copy of the expected Korean string.
  const pdf = makePdf([[{ ...line('', 40, 500), bytes: 'bb e7 be f7 b0 e8 c8 b9 bc ad'.replaceAll(' ', '') }]], { encoding: 'KSCms-UHC-H' });
  assert.deepEqual(await linesOf(pdf), ['사업계획서']);
});

test('압축하지 않은 콘텐츠 스트림과 90도 돌린 쪽도 읽는다', async () => {
  assert.deepEqual(await linesOf(makePdf([[line('회전한 계획서')]], { compress: false, rotation: 90 })), ['회전한 계획서']);
});

test('저장 차례가 뒤섞인 이름과 금액을 행과 열 차례로 읽는다', async () => {
  const p = await pdfDocument(makePdf([[
    line('십만원', 340, 675), line('항목', 40, 700), line('재료비', 40, 675), line('금액', 340, 700),
  ]]));
  assert.deepEqual(p.paragraphs.map(x => [x.text,x.inTable]), [['항목\t금액',true],['재료비\t십만원',true]]);
});

test('태그가 없는 두 단의 본문은 왼쪽 단을 마친 뒤 오른쪽 단을 읽는다', async () => {
  const ordered = ['왼쪽 단에서 첫번째 문장을 읽습니다', '왼쪽 단에서 두번째 문장을 읽습니다',
    '오른쪽 단의 첫번째 문장을 읽습니다', '오른쪽 단의 두번째 문장을 읽습니다'];
  const pdf = makePdf([[line(ordered[3], 330, 680),line(ordered[0], 30, 700),line(ordered[2], 330, 700),line(ordered[1], 30, 680)]]);
  assert.deepEqual(await linesOf(pdf), ordered);
});

test('작성자가 붙인 태그가 있으면 구조 트리의 문단 순서를 따른다', async () => {
  const pdf = makePdf([[line('나중에 읽을 문장', 60, 700, 1), line('먼저 읽을 문장', 60, 610, 0)]], { tagged: true });
  assert.deepEqual(await linesOf(pdf), ['먼저 읽을 문장','나중에 읽을 문장']);
});

test('세 단으로 나뉜 한국어 문장을 단마다 위에서 아래로 읽는다', async () => {
  const ordered = ['첫째 단의 시작 문장입니다', '첫째 단의 마지막 문장입니다',
    '둘째 단의 시작 문장입니다', '둘째 단의 마지막 문장입니다',
    '셋째 단의 시작 문장입니다', '셋째 단의 마지막 문장입니다'];
  const pdf = makePdf([ordered.map((text, i) => line(text, 15 + Math.floor(i/2)*195, 750-(i%2)*20))]);
  assert.deepEqual(await linesOf(pdf), ordered);
});

test('표와 단의 차례를 구별할 수 없는 쪽은 원래 행과 글자 위치를 함께 보존한다', async () => {
  const rows = [
    ['분야', '고객 요구', '실행 방안'],
    ['지역 서점의 온라인 주문', '원하는 책의 재고를 확인하기', '가까운 서점을 안내하는 서비스'],
    ['동네 식당의 단체 예약', '원하는 시간에 예약을 확정하기', '예약 가능한 곳을 알려주는 화면'],
  ];
  const result = await pdfDocument(ambiguousPlan());
  assert.deepEqual(result.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(result.paragraphs.map(p => [p.text,p.inTable]), rows.map(row => [row.join('\t'),false]));
  for (const [r,p] of result.paragraphs.entries()) {
    assert.deepEqual(p.pdfRow,{page:1,y:-(750-20*r),cells:rows[r].map((text,c) => ({text,x:15+195*c+(r%2)*2}))});
  }
  // The same glyphs can be read as a comparison table or from top to bottom
  // within a column. A consumer can recover both without reparsing the PDF.
  const cells = result.paragraphs.flatMap(p => p.pdfRow.cells.map(c => ({...c, y:p.pdfRow.y})));
  const byColumn = rows[0].flatMap((_,i) => cells.filter(c => c.x >= 15+195*i && c.x < 15+195*(i+1))
    .sort((a,b) => a.y-b.y).map(c => c.text));
  assert.deepEqual(byColumn,rows[0].flatMap((_,i) => rows.map(row=>row[i])));
});

test('짧은 소제목 세 개 아래에서 문장이 다음 줄로 이어지는 문서는 단마다 읽는다', async () => {
  const rows = [
    ['현황','시장','계획'],
    ['지역 서점은 가까운 독자에게','예약 손님은 원하는 도서를','시범 매장은 주문 자료로'],
    ['새 책을 소개합니다.','손쉽게 찾습니다.','재고를 확인합니다.'],
  ];
  const page = rows.flatMap((cells,r) => cells.map((text,c) => ({...line(text,15+195*c,750-20*r),size:r?11:14})));
  const result = await pdfDocument(makePdf([page]));
  assert.deepEqual(result.warnings,[]);
  assert.deepEqual(result.paragraphs.map(p=>p.text),rows[0].flatMap((_,c) => rows.map(row=>row[c])));
  // The same glyphs, sizes and coordinates, now with explicit table rules.
  const ruled = await pdfDocument(makePdf([page],{grid:{xs:[10,205,400,590],ys:[767,743,723,700]}}));
  assert.deepEqual(ruled.warnings,[]);
  assert.deepEqual(ruled.paragraphs.map(p=>[p.text,p.inTable]),rows.map(row=>[row.join('\t'),true]));
});

test('긴 머리글과 가로 행 구분선이 있는 표는 빈 칸과 칸 안의 둘째 줄을 보존한다', async () => {
  const rows = [
    ['해결할 고객의 문제와 요구','고객이 선택하는 경쟁 수단','지역에서 실행할 해결책'],
    ['주문 시 대기 시간을 줄이기','매장에 전화로 주문하기','근처 서점을 안내하기'],
    ['', '담당자와 통화하기', ''],
    ['원하는 상품을 찾는 시간','','함께 구매하기'],
  ];
  const y = [750,724,710,680];
  const page = rows.flatMap((cells,r) => cells.flatMap((text,c) => text ? [line(text,15+c*195,y[r])] : []));
  for (const horizontalOnly of [false,true]) {
    const grid = {xs:[10,205,400,590],ys:[769,738,697,665],horizontalOnly};
    const result = await pdfDocument(makePdf([page],{grid}));
    const expected = [rows[0].join('\t'),'주문 시 대기 시간을 줄이기\t매장에 전화로 주문하기 담당자와 통화하기\t근처 서점을 안내하기',rows[3].join('\t')];
    assert.deepEqual(result.paragraphs.map(p=>[p.text,p.inTable]),expected.map(t=>[t,true]));
    assert.deepEqual(result.warnings,horizontalOnly ? [{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}] : []);
    assert.deepEqual(result.paragraphs[1].pdfRows,[
      {page:1,y:-724,cells:rows[1].map((text,c)=>({text,x:15+c*195}))},
      {page:1,y:-710,cells:[{text:'담당자와 통화하기',x:210}]},
    ]);
  }
});

test('일부 텍스트에만 태그가 있는 PDF에서도 태그 밖의 글을 보존한다', async () => {
  const pdf = makePdf([[line('본문에 있는 글', 60, 700, 0),line('태그 밖에 있는 글', 60, 610)]], { tagged: true });
  assert.deepEqual(await linesOf(pdf), ['본문에 있는 글','태그 밖에 있는 글']);
});

test('머리글 세 칸과 금액 하나만 채운 괘선 표의 빈 칸을 보존한다', async () => {
  const page = [line('항목',20,750),line('금액',215,750),line('사유',410,750),line('30만원',215,725)];
  const pdf = await pdfDocument(makePdf([page],{grid:{xs:[10,205,400,590],ys:[767,740,710]}}));
  assert.deepEqual(pdf.paragraphs.map(p=>[p.inTable,p.text]),[[true,'항목\t금액\t사유'],[true,'\t30만원\t']]);
  assert.deepEqual(pdf.warnings,[]);
});

test('떨어진 두 단의 가는 채움 띠는 하나의 가로 표 테두리로 합치지 않는다', async () => {
  const columns = [['지역 서점의 주문을 받습니다.', '재고를 확인합니다.'], ['온라인으로 매장을 찾습니다.', '방문을 예약합니다.']];
  const page = columns.flatMap((sentences,c) => sentences.map((s,r) => line(s,30+c*300,740-r*25)));
  const drawing = [760,728,702].map(y => `25 ${y} 250 1 re 325 ${y} 250 1 re f`);
  const pdf = await pdfDocument(makePdf([page],{drawing}));
  assert.deepEqual(pdf.paragraphs.map(p=>[p.inTable,p.text]),columns.flat().map(s=>[false,s]));
  const continuous = [760,728,702].map(y => `25 ${y} 550 1 re f`);
  const table = await pdfDocument(makePdf([page],{drawing:continuous}));
  assert.deepEqual(table.paragraphs.map(p=>[p.inTable,p.text]),
    columns[0].map((s,r)=>[true,s+'\t'+columns[1][r]]));
});

test('작성일과 담당자만 나란히 있는 한 줄은 읽기 순서 경고 없이 전달한다', async () => {
  const pdf = await pdfDocument(makePdf([[line('작성일 12월',30,720),line('작성자 김담당',320,720)]]));
  assert.equal(pdf.paragraphs[0].text,'작성일 12월\t작성자 김담당');
  assert.deepEqual(pdf.paragraphs[0].pdfRow,{page:1,y:-720,cells:[{x:30,text:'작성일 12월'},{x:320,text:'작성자 김담당'}]});
  assert.deepEqual(pdf.warnings,[]);
});

test('텍스트 문서의 빈 중간 쪽은 허용하며 다음 쪽을 읽는다', async () => {
  assert.deepEqual(await linesOf(makePdf([[line('첫 쪽 계획서')],[],[line('마지막 쪽 계획서')]])), ['첫 쪽 계획서','마지막 쪽 계획서']);
});

test('이미지만 있는 문서와 페이지 번호만 남은 스캔을 감지한다', async () => {
  await rejects(makePdf([[]], { scan: true }), 'PDF_SCANNED');
  await rejects(makePdf([[line('12', 250, 30)]], { scan: true }), 'PDF_SCANNED');
});

const raster = (w,h,x=30,y=30) => 'q '+w+' 0 0 '+h+' '+x+' '+y+' cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q';

const bodyTitle = line('공정 자동화 실증 결과',40,770);
const shortResult = line('시제품 검증을 마쳤다',60,420);
const twoPhotos = [raster(600,400,0,0),raster(600,400,0,400)];

const a4Scan = {pageWidth:595,pageHeight:842,underlay:[raster(595,842,0,0)]};
const scanReceipt = '접수번호 2026-000123 (주)시냅스';

test('접수번호와 회사명에 이어진 실제 검증 설명은 여백에서도 읽는다',async()=>{
  const caption = scanReceipt+' - 3월에 시제품 검증을 마쳤다.';
  const doc = await pdfDocument(makePdf([[line(caption,40,45)]],{underlay:[raster(480,600)]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[caption]);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('상단 여백보다 조금 아래 찍은 접수 도장만 있는 전면 스캔은 거절한다',async()=>{
  await rejects(makePdf([[line(scanReceipt,40,704)]],{underlay:[raster(600,800,0,0)]}),'PDF_SCANNED');
});

test('긴 표제 외에는 수치만 있고 불규칙하게 잘린 그림이 있으면 부분 추출을 알린다',async()=>{
  const title='2026년도 창업기업 사업계획서';
  const underlay=['q 0 0 m 600 0 l 600 235 l 580 240 l 0 240 l h W n',raster(600,800,0,0),'Q'];
  const doc=await pdfDocument(makePdf([[line(title,40,776),line('800',440,410)]],{underlay}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[title,'800']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('본문 영역에 인쇄한 긴 사업계획서 표제가 한 개 수치의 부분 추출 경고를 숨기지 않는다',async()=>{
  const title='2026초기창업패키지사업계획서';
  const underlay=['q 0 0 m 600 0 l 600 235 l 580 240 l 0 240 l h W n',raster(600,800,0,0),'Q'];
  const doc=await pdfDocument(makePdf([[line(title,40,600),line('800',440,410)]],{underlay}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[title,'800']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('같은 여백 줄에 표제와 발행 도장만 있는 스캔은 두 태그 문단을 본문으로 세지 않는다',async()=>{
  const title=line('사업계획서',35,760,0), stamp=line('발행일: 2026.12.03 10:30',320,760,1);
  const options={tagged:true,underlay:[raster(600,800,0,0)]};
  await rejects(makePdf([[title,stamp]],options),'PDF_SCANNED');
  const sentence=line('시제품을 추가로 납품합니다.',320,760,1);
  const doc=await pdfDocument(makePdf([[title,sentence]],options));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[title.text,sentence.text]);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});
const scanSlogan = '아이디어에서 일상으로';
const a4Page = (header, number, body = []) => [line(header,40,810),...body,line(String(number),295,26)];

test('반복 여백과 중앙 표제만 있는 표지와 다음 스캔은 문서 전체를 스캔으로 안내한다',async()=>{
  const pages=[a4Page('(주)시냅스',1,[line('사업계획서',250,420)]),a4Page('(주)시냅스',2)];
  await rejects(makePdf(pages,a4Scan),'PDF_SCANNED');
  const withBody=[...pages,[line('시제품의 납품 일정을 확정했습니다.',40,420)]];
  const doc=await pdfDocument(makePdf(withBody,{...a4Scan,underlay:i=>i<2?a4Scan.underlay:[]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),withBody.flatMap(page=>page.map(item=>item.text)));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,2]}]);
});

test('반복 여백과 합쳐 쓴 회사명·쪽번호에서 발췌 전의 쪽순서 3/10과 4/10을 알아본다',async()=>{
  for (const entries of [
    ['(주)시냅스 3/10','(주)시냅스 4/10'],
    ['실증 보고 Page 3/10','실증 보고 Page 4/10'],
    ['실증 보고 3/10쪽','실증 보고 4/10쪽'],
  ]) {
    const pdf=makePdf(entries.map(s=>[line(s,40,811)]),a4Scan);
    await rejects(pdf,'PDF_SCANNED');
  }
});

test('반복 여백과 비슷한 위치의 금액, 식별자, 실적 분수와 불연속 번호는 원문으로 읽는다',async()=>{
  for (const entries of [
    ['(주)시냅스 3,000원','(주)시냅스 4,000원'],
    ['(주)시냅스 A-3/10','(주)시냅스 A-4/10'],
    ['시제품 검증 실적 3/10','시제품 검증 실적 4/10'],
    ['(주)시냅스 3/10','(주)시냅스 5/10'],
    ['(주)시냅스 3/10','(주)시냅스 4/11'],
  ]) {
    const pages=entries.map(s=>[line(s,40,811)]);
    const doc=await pdfDocument(makePdf(pages,a4Scan));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),entries);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,2]}]);
  }
  const body=['(주)시냅스 3/10','(주)시냅스 4/10'];
  const doc=await pdfDocument(makePdf(body.map(s=>[line(s,40,410)]),a4Scan));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),body);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,2]}]);
});

test('스캔 여백 문구 판정에서 접수번호와 회사명 외에 쪽번호만 있는 전면 스캔을 거절한다',async()=>{
  await rejects(makePdf([a4Page(scanReceipt,1)],a4Scan),'PDF_SCANNED');
});

test('스캔 여백 문구 판정에서 접수번호를 사용하는 방법을 설명하는 본문은 보존한다',async()=>{
  const page=a4Page(scanReceipt,1,[line('접수번호 2026-000123으로 주문 내역을 조회합니다.',40,420)]);
  const doc=await pdfDocument(makePdf([page],a4Scan));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('스캔 여백 문구 판정에서 같은 윗줄과 쪽번호만 반복되는 세 쪽을 스캔으로 안내한다',async()=>{
  const pages=[1,2,3].map(n=>a4Page(scanSlogan,n));
  await rejects(makePdf(pages,a4Scan),'PDF_SCANNED');
});

test('스캔 여백 문구 판정에서 한 번만 관측된 미분류 문구는 쪽 경고와 원문을 보존한다',async()=>{
  const page=a4Page(scanSlogan,1);
  const doc=await pdfDocument(makePdf([page],a4Scan));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[scanSlogan,'1']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('스캔 여백 문구 판정에서 같은 윗줄이 있는 일반 본문을 읽고 스캔 세 쪽만 알린다',async()=>{
  const pages=[1,2,3,4].map(n=>a4Page(scanSlogan,n,n===2?[line('지역 매장의 배송 시간을 비교했습니다.',40,410)]:[]));
  const pdf=makePdf(pages,{...a4Scan,underlay:i=>i===1?[]:a4Scan.underlay});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),pages.flatMap(page=>page.map(item=>item.text)));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,3,4]}]);
});

const titleAndResult=[line('사업계획서',50,420),line('시제품의 내구성 검증을 마쳤습니다.',40,45)];
for (const [name,pages,underlay,warnings] of [
  ['60% 사진 위 제목과 하단 설명 뒤에 스캔 부록이 있는 경우',[titleAndResult,[]],
    i=>i===0?[raster(480,600)]:[raster(600,800,0,0)],[1,2]],
  ['사진 위 흰 상자 안의 제목과 하단 설명이 있는 경우',[titleAndResult],
    [...twoPhotos,'q 1 g 35 400 410 54 re f Q'],[1]],
]) {
  test('스캔의 문서 근거를 확인할 때 '+name+'에 설명을 보존한다',async()=>{
    const doc=await pdfDocument(makePdf(pages,{underlay}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),titleAndResult.map(item=>item.text));
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:warnings}]);
  });
}

test('스캔의 문서 근거를 확인할 때 삼각형으로 잘린 이미지 밖의 본문 수치 800을 보존한다',async()=>{
  const page=[line('800',440,410)];
  const underlay=['q 0 0 m 600 0 l 0 800 l h W n',raster(600,800,0,0),'Q'];
  const doc=await pdfDocument(makePdf([page],{underlay}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['800']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('스캔의 문서 근거를 확인할 때 발행일과 함께 적힌 금액 5000을 표의 세 번째 열에 보존한다',async()=>{
  const rows=[['항목','기준일','금액'],['발행일','2026.12.03','5000']];
  const page=rows.flatMap((row,r)=>row.map((s,c)=>line(s,40+c*190,765-r*75)));
  const grid={xs:[30,220,410,585],ys:[786,737,660]};
  const pdf=makePdf([page],{grid,underlay:[raster(600,400,0,0)]});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('스캔의 문서 근거를 확인할 때 제목 아래 TD에 남은 쪽 7을 표 데이터로 세지 않는다',async()=>{
  const page=[line('사업계획서',40,765,0),line('쪽 7',285,96,1)];
  const options={tagged:true,tableRows:[[0],[1]]};
  const control=await pdfDocument(makePdf([page],options));
  assert.deepEqual(control.paragraphs.map(p=>[p.text,p.inTable]),[['사업계획서',true],['쪽 7',true]]);
  await rejects(makePdf([page],{...options,underlay:[raster(600,800,0,0)]}),'PDF_SCANNED');
});

test('스캔의 문서 근거를 확인할 때 시각까지 있는 발행 도장도 제목·쪽번호와 구분한다',async()=>{
  const page=[line('사업계획서',40,766),line('발행일: 2026.12.03 10:30',40,420),line('1',285,24)];
  await rejects(makePdf([page],{underlay:[raster(600,800,0,0)]}),'PDF_SCANNED');
});

for (const [name,cells] of [
  ['사업명과 단계',['사업명','단계','협력 활동','계획']],
  ['접수번호와 발행일',['접수번호','발행일','20260073','2026. 12. 3.']],
]) {
  test('스캔의 문서 근거를 확인할 때 '+name+' 머리글 표와 별도 문단의 쪽·- 7 -을 합치지 않는다',async()=>{
    const page=cells.map((s,i)=>line(s,40+i%2*240,776-Math.floor(i/2)*27,i))
      .concat(line('쪽',45,200,4),line('- 7 -',290,200,5));
    const options={tagged:true,tableRows:[[0,1],[2,3]]};
    const control=await pdfDocument(makePdf([page],options));
    assert.deepEqual(control.paragraphs.map(p=>[p.text,p.inTable]),page.map((item,i)=>[item.text,i<4]));
    await rejects(makePdf([page],{...options,underlay:[raster(600,800,0,0)]}),'PDF_SCANNED');
  });
}

test('스캔의 문서 근거를 확인할 때 괄호가 있는 모집 제목과 쪽번호만 있는 다각형 스캔을 거절한다',async()=>{
  const page=[line('2026년도 초기창업패키지(일반형) 창업기업 사업계획서',40,770),line('1',285,24)];
  const underlay=['q 25 45 m 560 45 l 580 64 l 580 730 l 548 755 l 25 755 l h W n',raster(600,800,0,0),'Q'];
  await rejects(makePdf([page],{underlay}),'PDF_SCANNED');
});

for (const page of [
  [line('3.5',80,410)], [line('30000000',80,410)], [line('1,200',80,410)],
  [line('답변: 사업계획서',80,410)],
  [line('시제품 검증을 마쳤습니다.',40,766),line('1쪽',285,24)],
]) {
  test('그림이 큰 쪽의 텍스트 판정에서 '+page[0].text+' 원문을 보존한다',async()=>{
    const doc=await pdfDocument(makePdf([page],{underlay:[raster(600,800,0,0)]}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  });
}

test('그림이 큰 쪽의 텍스트 판정에서 발행일만 적힌 TD를 스캔 본문으로 세지 않는다',async()=>{
  const page=[line('문서 정보',40,770,0),line('발행일 2026.12.03',50,410,1)];
  const table={tagged:true,tableRows:[[0],[1]]};
  const control=await pdfDocument(makePdf([page],table));
  assert.deepEqual(control.paragraphs.map(p=>[p.text,p.inTable]),page.map(item=>[item.text,true]));
  await rejects(makePdf([page],{...table,underlay:[raster(600,800,0,0)]}),'PDF_SCANNED');
});

for (const [name,page,options] of [
  ['73.5% 사진에 겹친 짧은 본문', [bodyTitle,shortResult], {underlay:[raster(600,588,0,106)]}],
  ['사진 사이 폭 20pt의 빈 띠를 가로지르는 본문', [bodyTitle,{...line('시제품검증을마쳤어요',250,420),size:12}],
    {pageWidth:640,underlay:[raster(280,720,0,40),raster(340,720,300,40)]}],
  ['사진 위 흰 상자에 인쇄한 본문', [shortResult], {underlay:[...twoPhotos,'q 1 g 35 394 450 55 re f Q']}],
]) {
  test('PDF 본문 영역에서 '+name+'을 읽고 해당 쪽의 그림을 안내한다',async()=>{
    const doc=await pdfDocument(makePdf([page],options));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),page.map(item=>item.text));
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  });
}

test('PDF 본문 영역에서 기준선이 서로 다른 두 TD의 목표와 실적 7을 각각 읽는다',async()=>{
  const page=[{...bodyTitle,mark:0},line('목표',40,745,1),line('실적',280,745,2),
    line('7',40,500,3),line('7',280,450,4)];
  const options={tagged:true,tableRows:[[1,2],[3,4]]};
  for (const [underlay,warnings] of [[[],[]],[twoPhotos,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]]]) {
    const doc=await pdfDocument(makePdf([page],{...options,underlay}));
    assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),
      page.map((item,i)=>[item.text,i>0]));
    assert.deepEqual(doc.warnings,warnings);
  }
});

for (const [name,cells] of [
  ['글자만 적힌', ['사업명','단계','협력 활동','계획']],
  ['접수번호와 발행일이 적힌', ['접수번호','발행일','20260073','2026. 12. 3.']],
]) {
  test('PDF 본문 영역의 쪽 표기 두 조각을 상단에 '+name+' 태그 표의 값으로 포함하지 않는다',async()=>{
    const page=cells.map((text,i)=>line(text,40+i%2*240,776-Math.floor(i/2)*27,i))
      .concat(line('쪽',45,200,4),line('7',290,200,5));
    const options={tagged:true,tableRows:[[0,1],[2,3]]};
    const control=await pdfDocument(makePdf([page],options));
    assert.deepEqual(control.paragraphs.map(p=>[p.text,p.inTable]),page.map((item,i)=>[item.text,i<4]));
    assert.deepEqual(control.warnings,[]);
    await rejects(makePdf([page],{...options,underlay:twoPhotos}),'PDF_SCANNED');
  });
}

test('PDF 본문 영역이 넓은 다각형으로 잘린 스캔에 머리글과 쪽번호만 있으면 스캔 오류를 준다',async()=>{
  const underlay=['q 25 45 m 560 45 l 580 64 l 580 730 l 548 755 l 25 755 l h W n',
    raster(600,800,0,0),'Q'];
  const page=[line('2026년도 지역혁신 창업기업 사업화 지원사업 참여기업 모집 신청서 및 사업계획서',35,773),line('1쪽',285,24)];
  await rejects(makePdf([page],{underlay}),'PDF_SCANNED');
});
const scanHeading = '지역문화사업추진사업계획';

test('잘라낸 그림의 원래 크기 때문에 보이는 본문이 스캔으로 거부되지 않는다',async()=>{
  for (const [clip,expected] of [
    ['10 10 12 12 re W n',[]],
    ['0 0 m 600 0 l 0 800 l h W* n',[{code:'PDF_PARTIAL_TEXT',pages:[1]}]],
  ]) {
    const drawing=['q '+clip,raster(600,800,0,0),'Q'];
    const doc=await pdfDocument(makePdf([[line('사업계획서',40,530)]],{underlay:drawing}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),['사업계획서']);
    assert.deepEqual(doc.warnings,expected);
  }
});

test('표시 영역 밖의 큰 이미지가 있어도 보이는 짧은 제목을 경고 없이 읽는다',async()=>{
  const title='분기 매출';
  const doc=await pdfDocument(makePdf([[line(title,40,640)]],{underlay:[raster(540,736,610,10)]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[title]);
  assert.deepEqual(doc.warnings,[]);
});

test('같은 자리에 겹친 제품 사진은 한 번만 점유하므로 열두 글자 본문을 정상적으로 읽는다',async()=>{
  const body='지역 서점에서 책을 배달한다';
  assert.equal(body.replaceAll(' ','').length,12);
  // Two 360 × 500 photos occupy the same 37.5% of the 600 × 800 page.
  // The text sits outside that visible image region.
  const doc=await pdfDocument(makePdf([[line(body,40,650)]],{underlay:[raster(360,500),raster(360,500)]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[body]);
  assert.deepEqual(doc.warnings,[]);
});

test('전면 스캔의 상단에 긴 모집 제목과 하단에 페이지 번호만 있으면 스캔으로 안내한다',async()=>{
  const title='2026년도 지역혁신 창업기업 사업화 지원사업 참여기업 신규 모집 신청서 및 사업계획서';
  const pdf=makePdf([[line(title,35,760),line('1쪽',285,30)]],{underlay:[raster(540,736)]});
  await rejects(pdf,'PDF_SCANNED');
});

test('스캔 여백이 달라도 머리글과 쪽번호만 있는 경우를 같은 배치의 실제 본문과 구분한다',async()=>{
  const title='2026년도 지역혁신 창업기업 사업화 지원사업 참여기업 신규 모집 신청서 및 사업계획서';
  const body='지역 매장 여섯 곳의 주문을 묶어 배송 비용을 줄입니다.';
  const codes=[];
  // The same 600 × 800 page has 73.5% and 62.5% image coverage.
  for (const [x,y] of [[48,50],[60,87.5]]) {
    const options={underlay:[raster(600-2*x,800-2*y,x,y)]};
    const header=line(title,35,766), footer=line('1',288,24);
    const withBody=await pdfDocument(makePdf([[header,line(body,48,420),footer]],options));
    assert.deepEqual(withBody.paragraphs.map(p=>p.text),[title,body,'1']);
    const scan=makePdf([[header,footer]],options);
    codes.push(await pdfDocument(scan).then(()=>null,error=>error.code));
  }
  assert.deepEqual(codes,['PDF_SCANNED','PDF_SCANNED']);
});

test('전면 스캔을 두 조각 또는 네 조각으로 저장해도 제목 길이에 관계없이 스캔으로 읽는다',async()=>{
  const titles=['사업계획서','2026년도 지역혁신 창업기업 사업화 지원사업 참여기업 신규 모집 신청서 및 사업계획서'];
  const tiles=[
    [raster(600,400,0,0),raster(600,400,0,400)],
    [raster(300,400,0,0),raster(300,400,300,0),raster(300,400,0,400),raster(300,400,300,400)],
  ];
  const codes=[];
  for (const underlay of tiles) for (const title of titles) {
    const pdf=makePdf([[line(title,35,760),line('1',285,24)]],{underlay});
    codes.push(await pdfDocument(pdf).then(()=>null,error=>error.code));
  }
  assert.deepEqual(codes,Array(4).fill('PDF_SCANNED'));
});

test('아래쪽 80%를 채운 사진 밖에 있는 상단 제목과 짧은 본문을 보존한다',async()=>{
  const title='공정 자동화 실증 결과', body='시제품 검증을 마쳤다';
  // 6% and 15% from the top, both above the image edge at y=640.
  const pdf=makePdf([[line(title,40,752),line(body,40,680)]],{underlay:[raster(600,640,0,0)]});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[title,body]);
  assert.ok(doc.warnings.every(w=>w.code==='PDF_PARTIAL_TEXT' && w.pages.length===1 && w.pages[0]===1));
});

test('상단 머리글 표의 접수번호·발행일과 본문 구간의 쪽번호는 스캔 본문에 포함하지 않는다',async()=>{
  const rows=[['접수번호','발행일'],['20260073','2026. 12. 3.']];
  const page=rows.flatMap((cells,r)=>cells.map((s,c)=>line(s,45+260*c,773-r*22))).concat(line('7',290,100));
  const pdf=makePdf([page],{grid:{xs:[30,290,555],ys:[788,764,736]},underlay:[raster(600,800,0,0)]});
  await rejects(pdf,'PDF_SCANNED');
});

test('60% 제품 사진과 한 줄 본문 뒤의 스캔 부록은 읽은 본문과 부록 쪽 번호를 돌려준다',async()=>{
  const body='공정 자동화로 생산량을 30% 늘리고 불량률을 5%로 낮춘다';
  const pdf=makePdf([[line(body,40,665)],[]],{underlay:[raster(480,600)]});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[body]);
  const partial=doc.warnings.filter(w=>w.code==='PDF_PARTIAL_TEXT');
  assert.equal(partial.length,1);
  assert.ok(partial[0].pages.includes(2));
  assert.ok(partial[0].pages.every(page=>page===1 || page===2));
});

test('60% 사진과 함께 있는 협약 표의 날짜와 신청액을 다른 칸의 값으로 읽는다',async()=>{
  const rows=[['사업 협약 종료 예정일','정부지원금 신청액(원)'],['2027.11.30','30000000']];
  const page=rows.flatMap((cells,r)=>cells.map((s,c)=>line(s,40+c*280,680-24*r)));
  const pdf=makePdf([page],{underlay:[raster(480,600)],grid:{xs:[30,310,570],ys:[695,666,641]}});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(cells=>[cells.join('\t'),true]));
  assert.ok(doc.warnings.every(w=>['PDF_PARTIAL_TEXT','PDF_LAYOUT_UNCERTAIN'].includes(w.code) &&
    w.pages.length===1 && w.pages[0]===1));
});

test('지면 대부분을 차지하는 이미지 위의 제목·쪽번호는 제목의 위쪽 여백과 무관하게 스캔으로 안내한다', async () => {
  assert.equal(scanHeading.length,12);
  for(const top of [76,88,360]) {
    const pdf=makePdf([[line(scanHeading,40,800-top),line('1쪽',286,31)]],{underlay:[raster(540,736)]});
    await rejects(pdf,'PDF_SCANNED');
  }
});

test('스캔 표지와 읽을 수 있는 본문을 함께 올리면 표지 제목을 살리고 해당 쪽만 안내한다', async () => {
  const page=[line(scanHeading,40,712),line('1쪽',286,31)];
  const body='지역 서점에서 주문을 모아 공동 배송합니다.';
  const doc=await pdfDocument(makePdf([page,[line(body,40,510)]],{scan:0}));
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[scanHeading,'1쪽',body]);
});

test('이미지 지면에 읽을 수 있는 본문 여러 줄이 있으면 보존하고 작은 로고는 쪽 경고를 만들지 않는다', async () => {
  const body=[line('지역 서점의 주문을 받습니다.',40,620),line('매주 모아 배송합니다.',40,590)];
  for (const [w,h,expected] of [[540,736,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]],[60,35,[]]]) {
    const d=await pdfDocument(makePdf([body],{underlay:[raster(w,h)]}));
    assert.deepEqual(d.warnings,expected);
    assert.deepEqual(d.paragraphs.map(p=>p.text),body.map(p=>p.text));
  }
});

test('그림이 큰 쪽의 긴 한 줄 본문은 읽은 글과 위치 확인 안내를 유지한다', async () => {
  const sentence='지역 서점의 공동 주문을 모아 배송비를 절감하고 매월 고객 설문 결과를 다음 달 배송 일정에 반영하겠습니다.';
  assert.ok(sentence.match(/\p{L}/gu).length>=40);
  for(const y of [712,520]) {
    const body={...line(sentence,15,y),size:8};
    const date=y===520?[line('2026. 12. 3.',40,755)]:[];
    const d=await pdfDocument(makePdf([[...date,body,line('1 / 1',285,30)]],{underlay:[raster(540,736)]}));
    assert.deepEqual(d.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
    assert.deepEqual(d.paragraphs.map(p=>p.text),[...date.map(p=>p.text),sentence,'1 / 1']);
  }
});

test('짧은 제목 아래의 작성일과 쪽 번호만으로 스캔에 본문이 있다고 판정하지 않는다', async () => {
  for(const date of ['2026. 12. 3.','작성일: 2026년 12월 3일']) {
    const page=[line(scanHeading,40,712),line(date,40,679),line('1 / 1',280,30)];
    await rejects(makePdf([page],{underlay:[raster(540,736)]}),'PDF_SCANNED');
  }
});

test('벡터 윤곽선과 쪽 번호만 있는 문서는 심사할 본문이 없다',async()=>{
  for(const footer of ['1','- 1 -','1쪽','Page 1 of 2']){
    await rejects(makePdf([[line(footer,250,30)]],{outlines:true}),'PDF_SCANNED');
  }
});

test('텍스트 본문 뒤의 스캔 부록은 첨부된 머리말과 읽지 못한 쪽 번호를 함께 돌려준다', async () => {
  const p = await pdfDocument(makePdf([[line('시범 매장은 지역 서점이며 온라인 주문을 받습니다.', 40, 520)], [line('모집 신청 안내 사업계획서', 40, 760)]], { scan: 1 }));
  assert.deepEqual(p.warnings, [{ code: 'PDF_PARTIAL_TEXT', pages: [2] }]);
  assert.deepEqual(p.paragraphs.map(p => p.text), ['시범 매장은 지역 서점이며 온라인 주문을 받습니다.', '모집 신청 안내 사업계획서']);
});

test('그림 표지와 연속된 두 장의 스캔이 있어도 정상 본문을 읽고 쪽 번호를 건넨다', async () => {
  const p = await pdfDocument(makePdf([[], [line('온라인 서점 네 곳에서 시범 주문을 받는 계획입니다.', 40, 420)], [], [line('4', 40, 40)]], { scan: [0,2,3] }));
  assert.deepEqual(p.warnings, [{ code: 'PDF_PARTIAL_TEXT', pages: [1,3,4] }]);
  assert.deepEqual(p.paragraphs.map(p => p.text), ['온라인 서점 네 곳에서 시범 주문을 받는 계획입니다.', '4']);
});

test('한 줄짜리 표제와 스캔 본문만 있는 문서는 읽을 수 있는 본문이 부족하다고 알린다', async () => {
  await rejects(makePdf([[line('계획서')], [], []], { scan: [1,2] }), 'PDF_SCANNED');
});

for (const [file, name] of [['open','열기 암호'], ['owner','빈 열기 암호와 소유자 암호']]) {
  test(name + '가 설정된 AES-256 PDF는 별도 오류를 준다', async () => {
    await rejects(fs.readFileSync(path.join(__dirname,'fixtures','bizplan-pdf-'+file+'.pdf')), 'PDF_ENCRYPTED');
  });
}

test('깨진 ToUnicode 매핑과 손상된 PDF 컨테이너를 구분한다', async () => {
  await rejects(makePdf([[line('가가가가')]], { badEncoding: true }), 'PDF_ENCODING');
  await rejects(makePdf([[line('가가가가')]], { badEncoding: 'private' }), 'PDF_ENCODING');
  await rejects(Buffer.from('%PDF-1.7\n1 0 obj << /Title (문서)'), 'PDF_INVALID');
  await rejects(Buffer.from('PDF 형식이 아닙니다'), 'PDF_INVALID');
});

test('문서 바이트 상한과 문자 상한의 경계에서 각각 기존 실패 코드를 돌려준다', async () => {
  const pdf = makePdf([[line('사업계획서')]]);
  // Keep the xref and the header valid at the byte boundary.
  const padded = Buffer.alloc(10 * 1024 * 1024, 0x20);
  pdf.copy(padded);
  assert.deepEqual(await linesOf(padded), ['사업계획서']);
  await rejects(Buffer.alloc(padded.length+1), 'TOO_BIG');
  assert.deepEqual((await pdfDocument(pdf, { maxChars: 5 })).paragraphs.map(p => p.text), ['사업계획서']);
  await rejects(pdf, 'PLAN_TOO_LONG', { maxChars: 4 });
});
