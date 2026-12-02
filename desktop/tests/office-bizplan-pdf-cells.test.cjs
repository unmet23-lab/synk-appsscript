'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {pdfDocument}=require('../src/office-bizplan-pdf.cjs');
const {isMeasuredValue}=require('../src/office-bizplan-pdf-values.cjs');
const {line,makePdf}=require('./fixtures/bizplan-pdf.cjs');

const xs=[10,200,385,590];
const make=(body,ys=[770,738,670])=>makePdf([[
  line('항목',25,750),line('내용',218,750),line('비고',403,750),...body,
]],{grid:{xs,ys}});

test('세로 테두리가 확정한 셀 안에서 가로로 떨어진 글 조각은 동일한 칸에 남는다',async()=>{
  const doc=await pdfDocument(make([
    line('성',25,714),line('명',80,714),line('년',402,714),line('월',460,714),line('일',510,714),
  ]));
  assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),[['항목\t내용\t비고',true],['성 명\t\t년 월 일',true]]);
  assert.deepEqual(doc.warnings,[]);
});

test('셀 가운데에 놓인 항목과 비고는 이웃 셀의 세 줄 본문과 같은 행으로 읽는다',async()=>{
  const doc=await pdfDocument(make([
    line('온라인으로 받은',218,722),
    line('접수',25,708),line('신청을 검토하고',218,708),line('예정',403,708),
    line('결과를 알립니다.',218,694),
  ]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t내용\t비고','접수\t온라인으로 받은 신청을 검토하고 결과를 알립니다.\t예정']);
  assert.deepEqual(doc.warnings,[]);
});

test('중앙 라벨 아래 금액 두 개가 있으면 별도 관측값의 원래 줄과 좌표를 보존한다',async()=>{
  const doc=await pdfDocument(make([
    line('100',218,722),
    line('접수',25,708),line('합계',403,708),
    line('200',218,694),
  ]));
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[
    ['\t100\t',-722],['접수\t\t합계',-708],['\t200\t',-694],
  ]);
});

test('완전히 구획된 금액 칸에서 천 단위 쉼표 다음 줄의 세 자리 숫자를 이어 쓴다',async()=>{
  const doc=await pdfDocument(make([line('예산',25,720),line('12,345,',218,720),line('678원',218,706)]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t내용\t비고','예산\t12,345,678원\t']);
  assert.deepEqual(doc.warnings,[]);
});

test('합계선 위에 나오는 괄호 표기 음수는 앞 행의 두 금액과 각각 나뉜다',async()=>{
  const page=[line('항목',25,750),line('원가',218,750),line('예산',403,750),
    line('재료비',25,720),line('100',218,720),line('300',403,720),
    line('(200)',218,706),line('(400)',403,706),line('합계',25,677),line('(100)',218,677),line('(100)',403,677)];
  const doc=await pdfDocument(makePdf([page],{grid:{xs,ys:[770,738,693,658],horizontalOnly:true}}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t원가\t예산','재료비\t100\t300','\t(200)\t(400)','합계\t(100)\t(100)']);
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.slice(1,3).map(p=>[p.pdfRow.y,p.pdfRow.cells.map(c=>[c.x,c.text])]),[
    [-720,[[25,'재료비'],[218,'100'],[403,'300']]],[-706,[[218,'(200)'],[403,'(400)']]],
  ]);
});

test('가운데 라벨 양옆에서 반복된 코드와 지역의 짝은 원래 행과 위치로 확인할 수 있다',async()=>{
  const doc=await pdfDocument(make([line('A-101',218,722),line('서울',403,722),line('협력사',25,708),
    line('A-102',218,694),line('부산',403,694)]));
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y,p.pdfRow.cells.map(c=>c.x)]),[
    ['\tA-101\t서울',-722,[218,403]],['협력사\t\t',-708,[25]],['\tA-102\t부산',-694,[218,403]],
  ]);
});

test('완전 격자에서 첫 열 제목의 둘째 줄도 같은 셀에 이어 쓴다',async()=>{
  const doc=await pdfDocument(make([line('사업 추진',25,720),line('내용',218,720),line('일정',25,706)]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t내용\t비고','사업 추진 일정\t내용\t']);
  assert.deepEqual(doc.warnings,[]);
  assert.deepEqual(doc.paragraphs[0].pdfRow,{page:1,y:-750,cells:[{x:25,text:'항목'},{x:218,text:'내용'},{x:403,text:'비고'}]});
  assert.deepEqual(doc.paragraphs[1].pdfRows,[
    {page:1,y:-720,cells:[{x:25,text:'사업 추진'},{x:218,text:'내용'}]},
    {page:1,y:-706,cells:[{x:25,text:'일정'}]},
  ]);
  assert.equal(doc.paragraphs[1].pdfRow,undefined);
});

test('공문 날짜와 끝에 점을 붙인 항목 번호가 반복되면 각각의 행을 유지한다',async()=>{
  for (const [first,second] of [['2026. 3. 1.','2026. 4. 1.'],['1.','2.']]) {
    const page=[line('업무',25,750),line('기준',218,750),line('상태',403,750),
      line('설계',25,720),line(first,218,720),line('착수',403,720),line(second,218,706),line('완료',403,706)];
    const doc=await pdfDocument(makePdf([page],{grid:{xs,ys:[770,738,680],horizontalOnly:true}}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),['업무\t기준\t상태','설계\t'+first+'\t착수','\t'+second+'\t완료']);
    assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.pdfRow.y,p.pdfRow.cells.map(c=>[c.x,c.text])]),[
      [-720,[[25,'설계'],[218,first],[403,'착수']]],[-706,[[218,second],[403,'완료']]],
    ]);
  }
});

test('첫 칸 제목의 둘째 줄 옆에 아래 정렬한 다른 칸의 값이 있어도 같은 격자 행이다',async()=>{
  const doc=await pdfDocument(make([line('사업 추진',25,720),line('일정',25,706),line('내용',218,706)]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t내용\t비고','사업 추진 일정\t내용\t']);
  assert.deepEqual(doc.paragraphs[1].pdfRows,[
    {page:1,y:-720,cells:[{x:25,text:'사업 추진'}]},
    {page:1,y:-706,cells:[{x:25,text:'일정'},{x:218,text:'내용'}]},
  ]);
  assert.deepEqual(doc.warnings,[]);
});

test('마지막 열이 세 줄일 때 서로 다른 높이에 놓인 앞의 두 칸 값도 원래 행 안에 둔다',async()=>{
  const doc=await pdfDocument(make([line('계획',25,722),line('신청 내용을',403,722),
    line('현장에서',403,708),line('접수',218,694),line('확인합니다.',403,694)]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t내용\t비고','계획\t접수\t신청 내용을 현장에서 확인합니다.']);
  assert.deepEqual(doc.paragraphs[1].pdfRows.map(r=>[r.y,r.cells.map(c=>c.text)]),[
    [-722,['계획','신청 내용을']],[-708,['현장에서']],[-694,['접수','확인합니다.']],
  ]);
  assert.deepEqual(doc.warnings,[]);
});

test('완전 격자라도 같은 칸에서 독립된 코드나 날짜가 반복되면 두 기준선을 확인할 수 있다',async()=>{
  for (const [first,second] of [['A-101','A-102'],['2026-03-01','2026-04-01']]) {
    const doc=await pdfDocument(make([line('협력사',25,720),line(first,218,720),line(second,218,706)]));
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[
      ['협력사\t'+first+'\t',-720],['\t'+second+'\t',-706],
    ]);
    assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  }
});

test('품목 코드와 단일 단어 목록은 라벨과의 원래 위치를 유지한다',async()=>{
  for (const [first,second] of [
    ['SKU001','SKU002'],['품목 0001호','품목 0025호'],['B12a/04','B15a/12'],['서울','부산'],
  ]) {
    const doc=await pdfDocument(make([line(first,218,720),line('품목',25,706),line(second,218,706)]));
    assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[
      ['\t'+first+'\t',-720],['품목\t'+second+'\t',-706],
    ]);
  }
});

test('품목 이름이나 숫자가 들어간 문장을 실제로 줄바꾼 셀은 이어 읽는다',async()=>{
  const doc=await pdfDocument(make([line('SKU001 원가는',218,720),line('원가',25,706),line('삼천 원입니다.',218,706)]));
  assert.deepEqual(doc.warnings,[]);
  assert.equal(doc.paragraphs[1].text,'원가\tSKU001 원가는 삼천 원입니다.\t');
  assert.equal(doc.paragraphs[1].pdfRows.length,2);
});

test('한글로 적은 두 금액은 줄바꿈한 품명과 구별해 개별 관측값으로 읽는다',async()=>{
  const doc=await pdfDocument(make([line('예산',25,720),line('이십만 원',218,720),line('삼백만 원',218,706)]));
  assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[
    ['예산\t이십만 원\t',-720],['\t삼백만 원\t',-706],
  ]);
});

test('좁은 설명 칸에 접힌 두 낱말과 머리글 단위는 한 셀로 복원한다',async()=>{
  for (const [first,next,width] of [['공개','조건',37],['외주','용역비',47],['금액','(천원)',120]]) {
    const page=[line('구분',24,748),line('설명',204,748),line('범위',24,717),line(first,204,717),line(next,204,703)];
    const doc=await pdfDocument(makePdf([page],{grid:{xs:[20,200,200+width],ys:[765,735,685]}}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),['구분\t설명','범위\t'+first+' '+next]);
    assert.deepEqual(doc.paragraphs[1].pdfRows.map(r=>r.y),[-717,-703]);
    assert.deepEqual(doc.warnings,[]);
  }
});

test('단위 글자와 겹치는 보통 명사는 앞의 설명과 이어진다',async()=>{
  for (const term of ['조건','공개','사원','사건','공원','조명','사명']) {
    const doc=await pdfDocument(make([line('범위',25,720),line('검토할 항목은',218,720),line(term,218,706)]));
    assert.equal(doc.paragraphs[1].text,'범위\t검토할 항목은 '+term+'\t');
    assert.deepEqual(doc.warnings,[]);
  }
});

test('띄어쓰기와 구분 기호가 다른 두 날짜의 원래 줄을 보존한다',async()=>{
  for (const [first,next] of [['2026년 12월 2일','2026년 12월3일'],['2026. 12. 2.','2026-12-03']]) {
    const doc=await pdfDocument(make([line(first,218,720),line('제출',25,706),line(next,218,706)]));
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[
      ['\t'+first+'\t',-720],['제출\t'+next+'\t',-706],
    ]);
    assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  }
});

test('원화·괄호 음수·혼합 표기 수치는 날짜, 연번, 보통 명사와 구별한다',()=>{
  for (const text of ['25 %','₩ 1, 200','(1,200)','(₩ 1,200)','2.5억 원','1억 2천만 원',
    '십만원','삼백만 원','오 억 칠천만 원','일 원']) assert.equal(isMeasuredValue(text),true,text);
  for (const text of ['.','.,','1.','12,345,','1.3.2','조건','공개','사원','조명','공조명',
    '이사원','2026년 12월 2일','2026. 12. 2.','SKU002']) assert.equal(isMeasuredValue(text),false,text);
});

test('괘선 없는 목록의 일정, 전화번호와 표시용 기호는 라벨 옆의 한 칸으로 남는다',async()=>{
  const rows=[['항목','표기'],['신청일','2026. 3. 15.'],['발표일','2026.12.02'],
    ['납기','2026-12-02'],['전화','02-123-4567'],['계좌','123-45-67890'],['보류','-'],['집행','1,000 (10%)']];
  const result=await pdfDocument(makePdf([rows.flatMap(([k,v],i)=>[line(k,30,750-i*18),line(v,280,750-i*18)])]));
  assert.deepEqual(result.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
  assert.deepEqual(result.warnings,[]);
  for (const [i,p] of result.paragraphs.entries())
    assert.deepEqual(p.pdfRow,{page:1,y:-(750-i*18),cells:[{x:30,text:rows[i][0]},{x:280,text:rows[i][1]}]});
});

test('머리글에만 단위를 적은 무괘선 표의 한글 수사는 행마다 정렬한다',async()=>{
  const rows=[['항목','금액(원)'],['재료비','삼십만'],['인건비','오십만'],['설치비','백만']];
  const result=await pdfDocument(makePdf([rows.flatMap(([k,v],i)=>[line(k,30,750-i*18),line(v,280,750-i*18)])]));
  assert.deepEqual(result.paragraphs.map(p=>[p.text,p.inTable]),rows.map(r=>[r.join('\t'),true]));
  assert.deepEqual(result.warnings,[]);
  assert.deepEqual(result.paragraphs.map(p=>p.pdfRow.y),[-750,-732,-714,-696]);
});

test('두 단어 너비를 모두 담을 수 있는 셀의 가운데·오른쪽 정렬은 원래 줄을 보존한다',async()=>{
  for (const x of [138,172]) {
    const data=[line('기준',24,748),line('설명',104,748),line('범위',24,717),line('외주용역',x,717),line('시장조사',x,703)];
    const result=await pdfDocument(makePdf([data],{grid:{xs:[20,100,220],ys:[765,735,685]}}));
    assert.deepEqual(result.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[
      ['범위\t외주용역',-717],['\t시장조사',-703],
    ]);
    assert.deepEqual(result.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  }
});

test('괄호가 반복된 열거 항목을 셀의 단위 표기로 이어 읽지 않는다',async()=>{
  for (const width of [45,185]) {
    const page=[line('구분',24,748),line('설명',204,748),line('조건',24,720),line('(가)',204,720),line('(나)',204,706)];
    const result=await pdfDocument(makePdf([page],{grid:{xs:[20,200,200+width],ys:[765,735,685]}}));
    assert.deepEqual(result.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[['조건\t(가)',-720],['\t(나)',-706]]);
    assert.deepEqual(result.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  }
});

test('괄호로 적은 음수에 이어지는 명시적인 단위는 같은 셀에 붙인다',async()=>{
  for (const note of ['(단위:천원)','(단위: 원)','(단위：천원)']) {
    const doc=await pdfDocument(make([line('예산',25,720),line('(1,000)',218,720),line(note,218,706)]));
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>p.text),['예산\t(1,000) '+note+'\t']);
    assert.deepEqual(doc.paragraphs[1].pdfRows.map(r=>r.y),[-720,-706]);
    assert.deepEqual(doc.warnings,[]);
  }
});

test('첫 글자 위치가 같고 끝 위치가 다른 두 줄은 그 시작점부터 오른쪽 선까지 폭을 쓴다',async()=>{
  for (const [width,start,first,next] of [[120,116,'초기시장진입','지원사업'],[60,105.4,'시장조사','비']]) {
    const page=[line('구분',24,748),line('설명',104,748),line('범위',24,717),line(first,start,717),line(next,start,703)];
    const doc=await pdfDocument(makePdf([page],{grid:{xs:[20,100,100+width],ys:[765,735,685]}}));
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>p.text),['범위\t'+first+' '+next]);
    assert.deepEqual(doc.paragraphs[1].pdfRows.map(r=>r.y),[-717,-703]);
    assert.deepEqual(doc.warnings,[]);
  }
});

test('관찰되지 않은 오른쪽 여백까지 빼야 두 단어가 넘친다면 원래 줄과 확인 경고를 둔다',async()=>{
  const page=[line('구분',24,748),line('설명',104,748),line('범위',24,717),line('시장조사',101.5,717),line('비',101.5,703)];
  const doc=await pdfDocument(makePdf([page],{grid:{xs:[20,100,160],ys:[765,735,685]}}));
  assert.deepEqual(doc.paragraphs.slice(1).map(p=>[p.text,p.pdfRow.y]),[['범위\t시장조사',-717],['\t비',-703]]);
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
});

test('같은 셀에 적힌 규격과 단위는 각각의 속성과 물리 줄을 확인할 수 있다',async()=>{
  const page=[line('항목',20,750),line('상세',105,750),line('구매정보',20,720),
    line('(규격: A4)',108,720),line('(단위: 권)',108,706),line('다음 항목',20,670),line('인쇄',108,670)];
  const doc=await pdfDocument(makePdf([page],{grid:{xs:[10,100,220],ys:[770,734,685,657]}}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t상세','구매정보\t(규격: A4)','\t(단위: 권)','다음 항목\t인쇄']);
  assert.deepEqual(doc.paragraphs.slice(1,3).map(p=>p.pdfRow),[
    {page:1,y:-720,cells:[{x:20,text:'구매정보'},{x:108,text:'(규격: A4)'}]},
    {page:1,y:-706,cells:[{x:108,text:'(단위: 권)'}]},
  ]);
  assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
});

for (const [available,start] of [[112,108],[110,110]]) {
  test('글 폭 110pt인 두 어절의 가용 폭이 '+available+'pt이면 공백 폭을 추정해 합치지 않는다',async()=>{
    // The fixture font gives each Korean glyph an 11pt advance. The two
    // separate PDF text objects contain no drawn space between these words.
    const page=[line('항목',20,750),line('상세',105,750),line('협력 과제',20,720),
      line('초기시장진입',start,720),line('지원사업',start,706)];
    const doc=await pdfDocument(makePdf([page],{grid:{xs:[10,100,220],ys:[770,734,685]}}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),['항목\t상세','협력 과제\t초기시장진입','\t지원사업']);
    assert.deepEqual(doc.paragraphs.slice(1).map(p=>p.pdfRow),[
      {page:1,y:-720,cells:[{x:20,text:'협력 과제'},{x:start,text:'초기시장진입'}]},
      {page:1,y:-706,cells:[{x:start,text:'지원사업'}]},
    ]);
    assert.deepEqual(doc.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  });
}

for (const [scenario,title,join] of [
  ['기준일을 괄호에 쓴 제목','매출 현황(기준: 2025년)',true],
  ['시각을 괄호에 쓴 제목','매출 집계(오전 10:30)',true],
  ['괄호 안에 부제를 쓴 제목','매출 현황(부제: 전망)',true],
  ['연도와 시각이 있는 제목','2025년 10:30 집계',true],
  ['초까지 표시한 집계 시각','오전 10:30:15 집계',true],
  ['집계 시각 뒤에 속성값이 있는 경우','오전 10:30 집계: 완료',false],
  ['콜론 없는 제목','연도별 매출 현황',true],
  ['괄호로 표시한 금액','(1,000)',true],
  ['최상위 속성','규격: A4',false],
  ['전체를 괄호로 감싼 속성','(규격: A4)',false],
  ['속성 이름에 숫자가 포함된 경우','제2규격: A4',false],
  ['최상위 부제 속성','부제: 매출 전망',false],
  ['괄호를 포함한 규격 속성명','용지 규격(제출용): A4',false],
  ['영문 직책을 괄호에 쓴 속성명','담당자(PM): 홍길동',false],
  ['가운뎃점이 있는 속성명','업태·종목: 제조업',false],
  ['빗금이 있는 속성명','규격/사양: A4',false],
  ['마침표를 포함한 번호 속성명','No.: 3',false],
  ['번호 바로 뒤에 천 단위 수량이 있는 속성','품목 2:30,000개',false],
  ['번호 바로 뒤에 소수 수량이 있는 속성','품목 2:30.25개',false],
  ['번호 바로 뒤에 단위가 붙은 속성','품목 2:30개',false],
  ['수량과 단위 사이에 공백이 있는 속성','품목 2:30 개',false],
  ['두 겹의 괄호로 감싼 속성','((규격: A4))',false],
  ['속성값만 중첩 괄호에 든 경우','첨부 서류: [(별첨 1)]',false],
  ['여러 겹 괄호에 든 숫자 속성값','지원 한도: ({[30]})',false],
  ['두 속성이 연달아 놓인 괄호','(규격: A4)(담당: 운영팀)',false],
  ['별도 괄호 주석이 둘 있는 제목','매출(시범: 1차)(기준: 전년)',true],
  ['전체와 부제를 각각 괄호로 감싼 제목','(매출 현황(기준: 2025년))',true],
]) {
  test(scenario+' 뒤의 단위 주석과 다음 행의 위치를 보존한다',async()=>{
    const note='(단위: 천원)';
    const page=[line('자료',20,750),line(title,130,750),line(note,130,736),line('올해',20,702),line('500',130,702)];
    const doc=await pdfDocument(makePdf([page],{grid:{xs:[10,120,590],ys:[765,723,686]}}));
    const first={page:1,y:-750,cells:[{x:20,text:'자료'},{x:130,text:title}]};
    const second={page:1,y:-736,cells:[{x:130,text:note}]};
    const next={page:1,y:-702,cells:[{x:20,text:'올해'},{x:130,text:'500'}]};
    assert.deepEqual(doc.paragraphs.map(p=>p.text),join?['자료\t'+title+' '+note,'올해\t500']:['자료\t'+title,'\t'+note,'올해\t500']);
    assert.ok(doc.paragraphs.every(p=>p.inTable));
    assert.deepEqual(doc.warnings,join?[]:[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
    if (join) {
      assert.deepEqual(doc.paragraphs[0].pdfRows,[first,second]);
      assert.deepEqual(doc.paragraphs[1].pdfRow,next);
    } else {
      assert.deepEqual(doc.paragraphs.map(p=>p.pdfRow),[first,second,next]);
    }
  });
}
