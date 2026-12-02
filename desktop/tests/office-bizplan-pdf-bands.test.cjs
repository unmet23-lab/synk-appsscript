'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { line, makePdf } = require('./fixtures/bizplan-pdf.cjs');

const xs = [15,190,370,585];
const cells = (texts,y) => texts.flatMap((s,i) => s ? [line(s,xs[i]+9,y)] : []);
const extract = (items,ys) => pdfDocument(makePdf([items],{grid:{xs,ys,horizontalOnly:true}}));
const check = (doc,expected) => assert.deepEqual(doc.paragraphs.map(p=>[p.text,p.inTable]),expected);

test('가로선 표의 열 기준은 첫 칸이 연속으로 비어도 마지막 행까지 이어진다', async () => {
  const values = [['구분','내용','금액'],['인건비','연구원','100'],['','보조원','50'],['','인턴','30']];
  const result = await extract(values.flatMap((r,i)=>cells(r,750-i*24)),[765,740,716,692,668]);
  check(result,values.map(v=>[v.join('\t'),true]));
});

test('가로선 사이가 한 행 비어도 다음 행의 빈 첫 칸을 보존한다', async () => {
  const result = await extract([...cells(['구분','대상','상태'],746),...cells(['','산지 조합','계약 완료'],696)], [760,730,708,670]);
  check(result,[['구분\t대상\t상태',true],['\t산지 조합\t계약 완료',true]]);
});

test('가운데 행에 첫 코드 하나만 남은 표는 빈 둘째 칸과 셋째 칸까지 보존한다', async () => {
  const values = [['코드','항목','비고'],['A-101','서점','업무'],['A-102','',''],['A-103','상점','비용']];
  const result = await extract(values.flatMap((r,i)=>cells(r,750-i*24)),[765,740,716,692,668]);
  check(result,values.map(v=>[v.join('\t'),true]));
});

test('머리글 선과 바닥글 선 사이에 놓은 두 단 본문은 하나의 표로 확정하지 않는다', async () => {
  const left = ['지역 서점은 주문 자료를 받고','재고 정보를 다시 읽고','당일 배송을 결정합니다.'];
  const right = ['동네 식당은 방문 인원을 받고','예약 문의를 다시 읽고','대기 시간을 계산합니다.'];
  const body = [line('운영 현황',24,758),...left.map((s,i)=>line(s,24,710-i*20)),...right.map((s,i)=>line(s,280,710-i*20))];
  const result = await extract(body,[777,741,635]);
  assert.ok(result.paragraphs.every(p=>!p.inTable));
  const text = result.paragraphs.map(p=>p.text).join(' ');
  for (const s of [...left,...right]) assert.ok(text.includes(s));
});

test('같은 폭의 두 표 사이 넓은 공백에 있는 출처는 같은 열 x에 있어도 표 바깥에 둔다', async () => {
  const top = [['분야','계획','방법'],['개발','설계','제작']];
  const bottom = [['과제','기한','예산'],['홍보','연말','이백']];
  const data = [...cells(top[0],752),...cells(top[1],725),line('자료 출처: 운영팀',xs[2]+9,670),
    ...cells(bottom[0],620),...cells(bottom[1],593)];
  const result = await extract(data,[770,740,705,635,609,580]);
  check(result,[...top.map(v=>[v.join('\t'),true]),['자료 출처: 운영팀',false],...bottom.map(v=>[v.join('\t'),true])]);
  assert.deepEqual(result.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(result.paragraphs[2].pdfRow,{page:1,y:-670,cells:[{x:xs[2]+9,text:'자료 출처: 운영팀'}]});
});

test('나중에 칸이 모두 채워지면 앞쪽의 연속된 희소 행에도 같은 열을 복원한다', async () => {
  const rows=[['접수','','시작'],['상담','','완료'],['선정','조합','진행'],['제작','연합','보류']];
  const d=await extract(rows.flatMap((r,i)=>cells(r,750-i*24)),[765,740,716,692,668]);
  check(d,rows.map(r=>[r.join('\t'),true]));
});

test('표 양끝에 한 칸짜리 행이 있어도 안쪽의 열 위치를 빌려 빈 값을 보존한다', async () => {
  const rows=[['','','보류'],['예산','개발','100'],['상담','조사','200'],['검토','인쇄','300'],['','','450']];
  const d=await extract(rows.flatMap((r,i)=>cells(r,750-i*24)),[765,740,716,692,668,644]);
  check(d,rows.map(r=>[r.join('\t'),true]));
});

test('금액은 글자 수에 따라 시작점이 달라도 같은 오른쪽 끝을 공유하는 열이다', async () => {
  const amounts=['50','100','2000','3000','4000'];
  const items=amounts.flatMap((v,i)=>[...(i===2?[]:cells(['예산','조사',''],750-i*24)),line(v,550-v.length*11,750-i*24)]);
  const d=await extract(items,[765,740,716,692,668,644]);
  check(d,amounts.map((v,i)=>[(i===2?'\t\t':'예산\t조사\t')+v,true]));
});

test('두 칸이 서로 다른 자리에 번갈아 나타나 온전한 열 수를 알 수 없으면 좌표를 보존한다', async () => {
  const row1 = [line('가',24,750),line('완료',379,750)];
  const row2 = [line('나',199,724),line('계획',379,724)];
  const d = await extract([...row1,...row2],[765,738,712]);
  assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.deepEqual(d.paragraphs.map(p=>p.pdfRow.cells),[row1,row2].map(row=>row.map(({x,text})=>({x,text}))));
});

test('끝선이 5포인트 안쪽이어도 실제 칸을 모두 덮으면 표의 끝 행을 유지한다', async () => {
  const rows=[['분야','금액','요건'],['개발','10','검토'],['판매','20','진행'],['','','50']];
  const drawing=[765,740,716,692].map(y=>`15 ${y} m 585 ${y} l S`).concat('20 668 m 580 668 l S');
  const d=await pdfDocument(makePdf([rows.flatMap((r,i)=>cells(r,750-i*24))],{drawing}));
  check(d,rows.map(r=>[r.join('\t'),true]));
});

test('일정하게 높은 표의 가운데 희소 행은 큰 공백이 아니다', async () => {
  const rows=[['업종','현황','금액'],['서점','주문','10'],['','','30'],['상점','판매','20'],['식당','접수','50']];
  const d=await extract(rows.flatMap((r,i)=>cells(r,745-i*60)),[770,710,650,590,530,470]);
  check(d,rows.map(r=>[r.join('\t'),true]));
});

test('표 끝과 별도 쪽 선 사이의 단독 표식은 확인 없이 셀로 확정하지 않는다', async () => {
  const rows=[['구분','대상','코드'],['개발','지역','A'],['보급','상점','B']];
  for (const label of ['별첨','별첨1','붙임2','주1)']) {
    const d=await extract([...rows.flatMap((r,i)=>cells(r,767-i*20)),line(label,24,700)],[780,758,738,716,680]);
    const last=d.paragraphs.at(-1);
    assert.deepEqual(last.pdfRow.cells,[{x:24,text:label}]);
    assert.equal(last.inTable,false);
    assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  }
});

test('두 단 본문 다음에 같은 열 시작점의 실제 표가 있어도 서로의 읽기 순서를 섞지 않는다', async () => {
  const left=['지역 서점은 주문 자료를 받고','재고 정보를 다시 읽고','당일 배송을 결정합니다.'];
  const right=['동네 식당은 방문 인원을 받고','예약 문의를 다시 읽고','대기 시간을 계산합니다.'];
  const page=[line('운영 현황',24,758),...left.map((s,i)=>line(s,24,710-i*20)),...right.map((s,i)=>line(s,280,710-i*20)),
    line('지역',24,621),line('계획',280,621),line('서점',24,595),line('개발',280,595)];
  const d=await extract(page,[777,741,635,609,580]);
  assert.deepEqual(d.paragraphs.filter(p=>p.inTable).map(p=>p.text),['지역\t계획','서점\t개발']);
  const body=d.paragraphs.filter(p=>!p.inTable).map(p=>p.text).join(' ');
  for(const s of [...left,...right]) assert.ok(body.includes(s));
});
