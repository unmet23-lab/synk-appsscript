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
