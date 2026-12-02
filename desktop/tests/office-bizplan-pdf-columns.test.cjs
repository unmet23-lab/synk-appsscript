'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { line, makePdf } = require('./fixtures/bizplan-pdf.cjs');

function plan(rows, headerSize = 11, columns = []) {
  const lines = rows.flatMap((cells, r) => cells.map((text, c) => ({
    ...line(text, columns[c] ?? 12 + c * (580 / cells.length), 745 - 20 * r),
    size: r === 0 ? headerSize : 11,
  })));
  return makePdf([lines]);
}

async function assertColumns(rows) {
  const doc = await pdfDocument(plan(rows));
  assert.deepEqual(doc.warnings, []);
  const expected = rows[0].flatMap((_, c) => rows.map(r => r[c]));
  assert.deepEqual(doc.paragraphs.map(p => p.text), expected);
}

function assertProvisionalRows(doc, pieces) {
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  const baselines = new Set(pieces.map(o=>-o.y));
  const rows = doc.paragraphs.flatMap(p=>p.pdfRows || [p.pdfRow].filter(Boolean))
    .filter(r=>baselines.has(r.y));
  const cells = rows.flatMap(r=>r.cells.map(c=>[r.page,r.y,c.x,c.text]));
  const compare = (a,b) => a[1]-b[1] || a[2]-b[2];
  assert.deepEqual(cells.sort(compare),pieces.map(o=>[1,-o.y,o.x,o.text]).sort(compare));
  return rows;
}

test('제목 없이 두 줄로 이어진 두 단을 왼쪽 문장부터 읽는다', async () => {
  await assertColumns([
    ['지역 서점은 신청한 독자에게', '독서 모임은 방문한 참가자에게'],
    ['새 책을 소개합니다.', '진행 일정을 안내합니다.'],
  ]);
});

test('본문과 서체가 같은 세 소제목 아래에서 줄이 바뀌어도 단별로 읽는다', async () => {
  await assertColumns([
    ['현황', '시장', '계획'],
    ['지역 서점은 가까운 독자에게', '예약 손님은 원하는 도서를', '시범 매장은 주문 자료로'],
    ['새 책을 소개합니다.', '손쉽게 찾습니다.', '재고를 확인합니다.'],
  ]);
});

test('두 단의 문장이 서로 다른 줄에서 끝날 때도 단 안의 순서를 유지한다', async () => {
  await assertColumns([
    ['첫 매장에 방문한 고객에게', '조사에 참여한 서점에서는'],
    ['결과를 전합니다.', '서비스 개선을 위해'],
    ['다른 매장의 새로운 사례도 함께', '의견을 보냅니다.'],
    ['안내합니다.', '추가 예산은 다음 분기에'],
  ]);
});

test('무선 표의 큰 머리글 아래에서 모든 긴 셀이 독립된 문장이면 원 행과 위치를 보존한다', async () => {
  const rows = [
    ['Customer segment', 'Barrier', 'Response'],
    ['지역 주민을 모집합니다.', '이용 시간이 부족합니다.', '예약을 받습니다.'],
    ['독서 모임을 찾습니다.', '거리가 멉니다.', '배달을 시작합니다.'],
  ];
  const doc = await pdfDocument(plan(rows, 14, [12, 265, 435]));
  assert.deepEqual(doc.warnings, [{ code: 'PDF_LAYOUT_UNCERTAIN', pages: [1] }]);
  assert.deepEqual(doc.paragraphs.map(p => p.text), rows.map(r => r.join('\t')));
  for (const [i, p] of doc.paragraphs.entries()) {
    assert.deepEqual(p.pdfRow.cells.map(c => c.text), rows[i]);
  }
});

function validateAlternatives(doc, rows) {
  assert.deepEqual(doc.paragraphs.map(p => p.text), rows[0].flatMap((_, c) => rows.map(r => r[c])));
  const original = new Map();
  for (const p of doc.paragraphs) {
    assert.ok(p.pdfRow);
    assert.equal(p.pdfRow.page, 1);
    const { y, cells } = p.pdfRow;
    if (!original.has(y)) original.set(y, []);
    original.get(y).push(...cells);
  }
  const physicalRows = [...original.entries()].sort(([a], [b]) => a - b)
    .map(([, cells]) => cells.sort((a,b) => a.x - b.x).map(c => c.text));
  assert.deepEqual(physicalRows, rows);
}

test('단어 중간에서 양쪽 단이 줄바꿈되면 추정한 단 순서와 원 행 좌표를 함께 돌려준다', async () => {
  const rows = [
    ['협력 지원', '예약 문의'],
    ['지역 사업에 참여한 협력업', '예약 문의가 오면 실무 담'],
    ['체에 자료를 보냅니다.', '당자가 바로 답합니다.'],
  ];
  const doc = await pdfDocument(plan(rows, 14));
  assert.deepEqual(doc.warnings, [{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  validateAlternatives(doc, rows);
});

test('세 단의 조사 없는 긴 줄에서도 각 단을 읽고 원래 줄 위치를 보존한다', async () => {
  const rows = [
    ['지역', '시장', '계획'],
    ['현장 담당자가 서류를 직접', '우리 매장은 실적을 꾸준히', '사업팀은 자료를 빠르게'],
    ['확인합니다.', '쌓아갑니다.', '정리합니다.'],
  ];
  const doc = await pdfDocument(plan(rows));
  assert.deepEqual(doc.warnings, [{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  validateAlternatives(doc, rows);
});

test('명사형으로 마친 두 단도 표준 마침표에 의존하지 않고 읽는다', async () => {
  const rows = [['안내 문서를 읽고', '처리 절차를 읽고'], ['확인함', '처리 순서를 정했음']];
  const doc = await pdfDocument(plan(rows));
  validateAlternatives(doc, rows);
  assert.deepEqual(doc.warnings, [{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
});

test('작성자가 열별로 그린 명사 셀은 같은 행의 짝과 순서 경고를 유지한다', async () => {
  const rows = [['시장', '담당'], ['학교 연계', '지역 운영팀'], ['산지 유통', '조달 담당자']];
  const objects = rows[0].flatMap((_, c) => rows.map((r, i) => line(r[c], 30 + c*270, 740-i*18)));
  const doc = await pdfDocument(makePdf([objects]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text), rows.map(r=>r.join('\t')));
  assert.deepEqual(doc.paragraphs.map(p=>p.pdfRow.cells.map(c=>c.text)), rows);
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
});

test('독립 명사인 사과와 성과와 협의를 줄바꿈의 근거로 삼지 않는다', async () => {
  const rows = [
    ['지역 특산 사과', '지난 분기 성과', '공급처와의 협의'],
    ['직접 발송합니다.', '자료를 정리합니다.', '문서를 보냅니다.'],
  ];
  const doc = await pdfDocument(plan(rows));
  assert.deepEqual(doc.warnings, [{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.map(p => p.pdfRow.cells.map(c => c.text)), rows);
});

test('추정한 양쪽 단에 각각 표가 있어도 표 밖의 문장은 원 행 좌표와 경고를 유지한다', async () => {
  const prose = [
    ['지역 사업에 참여한 협력업', '예약 문의가 오면 실무 담'],
    ['체에 자료를 보냅니다.', '당자가 바로 답합니다.'],
  ];
  const rows = prose.flatMap((r, i) => r.map((text, c) => line(text, 25 + c*300, 756-i*20)));
  rows.push(...['항목','단위','분야','상태'].map((s,c) => line(s,25+c*150,716)),
    ...['예산','한 줄에','서점','접수'].map((s,c) => line(s,25+c*150,696)),
    line('이은 말',175,683),line('표 안 둘째 줄',475,683));
  const drawing = [15,315].flatMap(x => [
    ...[x,x+150,x+270].map(col => `${col} 676 m ${col} 727 l S`),
    ...[676,707,727].map(y => `${x} ${y} m ${x+270} ${y} l S`),
  ]);
  const doc = await pdfDocument(makePdf([rows], {drawing}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[
    prose[0][0],prose[1][0],'항목\t단위','예산\t한 줄에','\t이은 말',
    prose[0][1],prose[1][1],'분야\t상태','서점\t접수','\t표 안 둘째 줄',
  ]);
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  for (const [c,r] of [[0,0],[0,1],[1,0],[1,1]]) {
    assert.deepEqual(doc.paragraphs[c*5+r].pdfRow,{
      page:1,y:-(756-r*20),cells:[{x:25+c*300,text:prose[r][c]}],
    });
  }
  const paper = doc.paragraphs.flatMap(p => p.pdfRow.cells.map(cell => [cell.x,p.pdfRow.y,cell.text]));
  const compare = (a,b) => a[1]-b[1] || a[0]-b[0];
  assert.deepEqual(paper.sort(compare),rows.map(i=>[i.x,-i.y,i.text]).sort(compare));
});

test('한 문장이 왼쪽 단에서 오른쪽 단까지 이어져도 아래쪽 표에 넣지 않는다', async () => {
  const left = ['우리 회사는 지역 농가와 협력하여', '신선한 농산물을 당일 배송하는'];
  const right = ['서비스를 운영하고 있으며 올해', '수도권 전역으로 확대합니다.'];
  await assertSeparateTable(left,right);
});

test('두 단의 마지막 줄 높이와 문장 끝이 다를 때도 아래 표의 행을 분리한다', async () => {
  const left = ['지역 매장은 매일 주문을 받고','당일 배송합니다.'];
  const right = ['협력 농가는 신선한 작물을','방문하는 매장에 보내고','판매 현황을 확인합니다.'];
  await assertSeparateTable(left,right);
});

test('좌우 본문의 줄 높이가 엇갈려 한 줄에도 두 조각이 없어도 아래 표와 구분한다',async () => {
  await assertSeparateTable(['지역 농가의 소식을 매주','주변 매장에 전합니다.'],
    ['신규 가입한 가게에는','신청서를 받아 둡니다.'],9);
});

async function assertSeparateTable(left,right, rightOffset = 0) {
  const body = Array.from({length:Math.max(left.length,right.length)},(_,r) => [left[r],right[r]]
    .flatMap((s,c) => s ? [line(s,24+256*c,710-r*20-c*rightOffset)] : [])).flat();
  const table = [['지역','계획'],['서점','개발']].flatMap((cells,r) => cells.map((s,c) => line(s,24+256*c,620-r*27)));
  const pdf = makePdf([[line('사업 개요',24,758),...body,...table]],
    {grid:{xs:[15,585],ys:[777,741,635,609,580],horizontalOnly:true}});
  const doc = await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.filter(p => p.inTable).map(p=>p.text),['지역\t계획','서점\t개발']);
  const ps = doc.paragraphs.filter(p=>!p.inTable && p.text!=='사업 개요');
  if (ps.map(p=>p.text).join('|') === [...left,...right].join('|')) return;
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  const compare = (a,b) => a[1]-b[1] || a[0]-b[0];
  const actual = ps.flatMap(p=>p.pdfRow.cells.map(c=>[c.x,p.pdfRow.y,c.text])).sort(compare);
  assert.deepEqual(actual,body.map(i=>[i.x,-i.y,i.text]).sort(compare));
}

test('머리행 아래의 두 열과 세 데이터 행이 모두 완결문인 표는 행별로 읽는다', async () => {
  const rows = [['수행 방법','확인 방법'],['현장 조사를 한다.','결과를 기록한다.'],
    ['지역 수요를 살핀다.','수치를 비교한다.'],['담당자에게 묻는다.','계획을 확정한다.']];
  const ys = [745,711,685,659];
  const page = rows.flatMap((r,i)=>r.map((s,c)=>line(s,24+c*256,ys[i])));
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[760,730,640],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
});

test('본문의 줄 간격과 다음 표의 간격이 같아 경계가 불분명하면 원 행을 돌려준다', async () => {
  const body = [['참여 매장의 주문 방식','지역 센터의 현장 의견'],['개별 신청 건을 검토','참가 업체를 모집']];
  const table = [['지역','계획'],['서점','개발']];
  const page = [...body,...table].flatMap((r,i)=>r.map((s,c)=>line(s,24+256*c,[710,690,669,645][i])));
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[735,680,657,632],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.filter(p=>p.inTable).map(p=>p.text),table.map(r=>r.join('\t')));
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  const physical = doc.paragraphs.filter(p=>!p.inTable).map(p=>p.pdfRow);
  assert.deepEqual(physical,body.map((r,i)=>({page:1,y:-710+20*i,cells:r.map((text,c)=>({x:24+256*c,text}))})));
});

test('가로 괘선만 있는 표의 설명이 연달아 두세 줄로 접혀도 같은 행에 남긴다', async () => {
  const rows = [
    ['과제','사업 진행 방법'],['자료 조사','현황 파악'],
    ['매장 확대 사업','지역 서점과 협력하여 매장을','두 곳 더 연다'],
    ['온라인 판매 사업','자체 판매 누리집을 만들어','전국에 배송한다'],
    ['현장 지원 사업','참여 업체의 의견을 모아','검토한 뒤','결과를 보낸다'],
    ['다음 일정','계획 수립'],['최종 점검','사업 마감'],
  ];
  const rules = [790], page = [];
  for (const [label, first, ...more] of rows) {
    const y = rules.at(-1)-15;
    page.push(line(label,24,y),line(first,280,y),...more.map((s,i)=>line(s,280,y-(i+1)*14)));
    rules.push(y-12-14*more.length);
  }
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:rules,horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(([label,...text])=>[[label,text.join(' ')].join('\t'),true]));
});

test('머리글 없이 시작하는 표도 같은 열의 백분율이 반복되면 행별로 유지한다', async () => {
  const rows = [['지역 서점','20 %'],['학교 매점','30 %'],['기타 매장','40 %'],['합계 금액','90 %']];
  const page = rows.flatMap((r,i)=>r.map((s,c)=>line(s,24+256*c,[755,735,713,676][i])));
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[770,725,690,655],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
});

for (const kind of ['머리행 구분선 없음','두 줄 머리글','머리글 가운데 정렬','아래 표의 셋째 칸 없음']) {
  test('위 두 단과 아래 표를 구분한다 ('+kind+')', async () => {
    const parts = [
      line('우리 회사는 지역 농가와 협력하여',24,750),line('서비스를 운영하고 있으며 올해',280,750),
      line('신선한 농산물을 당일 배송하는',24,728),line('수도권 전역으로 확대합니다.',280,728),
    ];
    const table = [line('항목',kind==='머리글 가운데 정렬'?52:24,688),line('수량',280,688)];
    if(kind==='두 줄 머리글') table.push(line('기준',280,676));
    if(kind==='아래 표의 셋째 칸 없음') table.push(line('상태',520,688));
    table.push(line('서점',24,649),line('30',280,649));
    if(kind==='아래 표의 셋째 칸 없음') table.push(line('매장',24,624),line('40',280,624),line('완료',520,624));
    const rules = kind==='머리행 구분선 없음' ? [770,705,635] :
      kind==='아래 표의 셋째 칸 없음' ? [770,705,665,635,610] : [770,705,665,635];
    const doc = await pdfDocument(makePdf([[...parts,...table]],{grid:{xs:[15,585],ys:rules,horizontalOnly:true}}));
    const warning = doc.warnings.some(w=>w.code==='PDF_LAYOUT_UNCERTAIN' && w.pages.includes(1));
    const physical = doc.paragraphs.flatMap(p=>p.pdfRows||[p.pdfRow].filter(Boolean));
    for(const o of parts){
      assert.ok(!doc.paragraphs.some(p=>p.inTable && p.text.includes(o.text)));
      assert.ok(doc.paragraphs.some(p=>p.text===o.text) ||
        (warning && physical.some(r=>r.y===-o.y && r.cells.some(c=>c.x===o.x && c.text===o.text))));
    }
    if(kind==='머리행 구분선 없음'){
      assert.ok(warning);
      for(const o of table) assert.ok(physical.some(r=>r.y===-o.y && r.cells.some(c=>c.x===o.x && c.text===o.text)));
    } else {
      for(const o of table) assert.ok(doc.paragraphs.some(p=>p.inTable && p.text.includes(o.text)) ||
        (warning && physical.some(r=>r.y===-o.y && r.cells.some(c=>c.x===o.x && c.text===o.text))));
    }
  });
}

test('소제목과 본문의 단 시작점이 아래 표와 같아도 본문을 표 행으로 확정하지 않는다', async () => {
  const titles = [['사업의','추진할'],['배경','계획']];
  const body = [['지역 서점은 고객의 주문을','학교 매점은 하루 판매량을'],
    ['매일 취합해 확인합니다.','기록해 협력처에 보냅니다.']];
  const tab = [['대상','일정'],['서점','연말']];
  const page = [...titles,...body,...tab].flatMap((r,i)=>r.map((s,c)=>line(s,24+256*c,[768,754,725,703,660,636][i])));
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[782,743,680,648,622],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.filter(p=>p.inTable).map(p=>p.text),tab.map(r=>r.join('\t')));
  const sources = doc.paragraphs.flatMap(p=>p.pdfRows||[p.pdfRow].filter(Boolean));
  for (const [i,r] of body.entries()) for (const [c,text] of r.entries()) {
    assert.ok(sources.some(p=>p.y===-[725,703][i] && p.cells.some(o=>o.x===24+c*256 && o.text===text)));
  }
});

for (const withTitle of [false,true]) {
  test('닫힌 첫 행의 설명만 줄바꿈된 표를 보존한다 ('+(withTitle?'가운데 정렬 머리글':'머리글 없음')+')', async () => {
    const headings = withTitle ? [line('항목',141,755),line('내용',414,755)] : [];
    const page = [...headings,line('매장 확대 사업',24,724),line('지역 서점과 협력하여 매장을',280,724),
      line('두 곳 더 연다',280,710),line('온라인 판매',24,687),line('지역 방문 상담',280,687)];
    const last = withTitle ? ['공동 사업','제안서 정리'] : ['', '90'];
    page.push(...last.flatMap((s,c)=>s?[line(s,24+256*c,660)]:[]));
    const ys = withTitle ? [770,740,699,674,646] : [740,699,674,646];
    const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys,horizontalOnly:true}}));
    assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),[...(withTitle?['항목\t내용']:[]),
      '매장 확대 사업\t지역 서점과 협력하여 매장을 두 곳 더 연다','온라인 판매\t지역 방문 상담',last.join('\t')].map(s=>[s,true]));
  });
}

test('음수 백분율도 행마다 다른 관측치로 인식한다', async () => {
  const r = [['지역 서점','−20 %'],['학교 매점','−30 %'],['기타 매장','40 %'],['합계 금액','90 %']];
  const page = r.flatMap((cells,i)=>cells.map((s,c)=>line(s,24+256*c,[755,735,713,676][i])));
  const doc = await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[770,725,690,655],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),r.map(cells=>[cells.join('\t'),true]));
  assertProvisionalRows(doc,page.slice(0,4));
});

for (const values of [['2026. 12. 2.','2026. 12. 9.','2026. 12. 16.','2026. 12. 23.'],['1.','2.','3.','4.']]) {
  test('서로 다른 행에 있는 점 날짜와 연번을 독립된 셀 값으로 읽는다 ('+values[0]+')',async()=>{
    const records=[['지역 서점','방문 점검'],['학교 매점','현장 확인'],['문화 센터','운영 기획'],['주민 단체','협력 방안']].map((r,i)=>[...r,values[i]]);
    const ys=[755,741,713,676];
    const page=records.flatMap((r,i)=>r.map((s,c)=>line(s,[24,220,410][c],ys[i])));
    const doc=await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[770,725,690,655],horizontalOnly:true}}));
    assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),records.map(r=>[r.join('\t'),true]));
    assertProvisionalRows(doc,page.slice(0,6));
  });
}

test('이름 칸이 빈 다음 날짜는 앞 날짜 줄의 감긴 꼬리가 아니다',async()=>{
  const values=[['지역 서점','2026. 12. 2.'],['','2026. 12. 9.'],['학교 매점','2026. 12. 16.'],['문화 센터','2026. 12. 23.']];
  const objects=values.flatMap((r,i)=>r.flatMap((text,c)=>text?[line(text,24+256*c,[755,741,713,676][i])]:[]));
  const doc=await pdfDocument(makePdf([objects],{grid:{xs:[15,585],ys:[770,725,690,655],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),values.map(r=>[r.join('\t'),true]));
});

for(const [labelPosition,indent] of [['가운데',0],['아래',0],['위',30]]) {
  test('가로 괘선 표의 '+labelPosition+' 라벨과 들여쓴 설명을 같은 셀에 복원한다',async()=>{
    const pieces=['지역 서점과 협력하여 매장을','두 곳 더 열고 판매를','크게 늘린다'];
    const labelY={위:726,가운데:712,아래:698}[labelPosition];
    const page=[line('사업명',24,755),line('내용',280,755),line('매장 확대 사업',24,labelY),
      ...pieces.map((s,i)=>line(s,280+(i?indent:0),726-14*i)),
      line('운영 계획',24,674),line('예산 확인',280,674),line('시장 조사',24,645),line('자료 정리',280,645)];
    const doc=await pdfDocument(makePdf([page],{grid:{xs:[15,585],ys:[770,740,685,657,630],horizontalOnly:true}}));
    assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),['사업명\t내용',
      '매장 확대 사업\t'+pieces.join(' '),'운영 계획\t예산 확인','시장 조사\t자료 정리'].map(s=>[s,true]));
  });
}

test('상단 행의 짧은 꼬리 줄이 아래 독립 표의 설명과 같은 위치에 있어도 임의로 표에 넣지 않는다',async()=>{
  const prose=[line('지역 농가의 수요를 확인하고',24,755),line('매장에 전달한 주문을 확인한 뒤',280,755),line('결과를 보냅니다.',280,741)];
  const data=[line('지역',24,704),line('과제',280,704),line('서점',24,676),line('재고 조사',280,676)];
  const doc=await pdfDocument(makePdf([[...prose,...data]],{grid:{xs:[15,585],ys:[770,724,691,660],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.filter(p=>p.inTable).map(p=>p.text),['지역\t과제','서점\t재고 조사']);
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  const cells=doc.paragraphs.filter(p=>!p.inTable).flatMap(p=>p.pdfRow.cells.map(c=>[c.x,p.pdfRow.y,c.text]));
  assert.deepEqual(cells,prose.map(o=>[o.x,-o.y,o.text]));
});

test('가로선 사이의 본문 아래에 독립적인 세로 괘선이 있으면 아래 희소 표의 셀을 지킨다',async()=>{
  const prose=[line('지역의 고객을 모아',24,766),line('매장 방문을 원하는',280,766),
    line('수요를 조사합니다.',24,744),line('분들을 찾습니다.',280,744)];
  const data=[line('예산',24,708),line('운영 자료를 모아',280,708),line('결과를 밝힙니다.',280,694),line('합계',24,668)];
  const drawing=[15,266,585].map(x=>`${x} 650 m ${x} 725 l S`);
  const doc=await pdfDocument(makePdf([[...prose,...data]],{grid:{xs:[15,585],ys:[780,725,680,650],horizontalOnly:true},drawing}));
  assert.deepEqual(doc.paragraphs.filter(p=>p.inTable).map(p=>p.text),['예산\t운영 자료를 모아 결과를 밝힙니다.','합계\t']);
});

test('날짜 열이 독립 일정인지 왼쪽 설명의 날짜인지 구분할 수 없으면 두 해석의 바탕을 보존한다',async()=>{
  const text = ['지역의 협력 매장을 찾아','운영 계획을 함께 세웁니다.'];
  const dates = ['2026. 1. 2.','2026. 6. 30.'];
  const top = text.flatMap((s,i)=>[line(s,24,751-i*16),line(dates[i],280,751-i*16)]);
  const rest = [line('부문',24,705),line('과제',280,705),line('서점',24,679),line('모집',280,679)];
  const doc=await pdfDocument(makePdf([[...top,...rest]],{grid:{xs:[15,585],ys:[770,725,692,660],horizontalOnly:true}}));
  const original=assertProvisionalRows(doc,top).sort((a,b)=>a.y-b.y);
  // These are both lossless readings of the same PDF. Dates do not establish
  // whether the author meant a two-row table or a paragraph next to a schedule.
  const paired=text.map((s,i)=>[s,dates[i]]);
  assert.deepEqual(doc.paragraphs.slice(0,2).map(p=>p.text),paired.map(r=>r.join('\t')));
  assert.deepEqual(original.map(r=>r.cells[0].text).join(' '),text.join(' '));
  assert.deepEqual(original.map(r=>r.cells[1].text),dates);
});

test('들여쓴 두 과제를 한 셀로 잠정 연결해도 각각 적힌 원래 과제와 위치가 남는다',async()=>{
  const label='거래처 조사', steps=['주요 거래처 공급 조건 정리','업체 선정'];
  const title=[line('분야',24,752),line('추진 계획',280,752)];
  const group=[line(label,24,724),line(steps[0],280,724),line(steps[1],310,710)];
  const tail=[line('다음 순서',24,682),line('비용 점검',280,682)];
  const doc=await pdfDocument(makePdf([[...title,...group,...tail]],{grid:{xs:[15,585],ys:[770,738,698,667],horizontalOnly:true}}));
  const merged=doc.paragraphs.find(p=>p.text===[label,steps.join(' ')].join('\t'));
  assert.ok(merged?.inTable);
  const original=assertProvisionalRows(doc,group);
  assert.deepEqual(merged.pdfRows,original);
  assert.deepEqual(original.map(r=>r.cells.at(-1).text),steps);
});
