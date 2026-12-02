'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { makePdf, line } = require('./fixtures/bizplan-pdf.cjs');

function table(xs, ys, rows) {
  return { items:rows.flatMap((fields,r) => fields.flatMap((text,c) =>
    text ? [line(text,xs[c],(ys[r]+ys[r+1])/2-2)] : [])),
    drawing:ys.map(y => `15 ${y} m 585 ${y} l S`) };
}
const parse = (...tables) => pdfDocument(makePdf([tables.flatMap(t=>t.items)],{drawing:tables.flatMap(t=>t.drawing)}));
const tableRows = d => d.paragraphs.map(p=>[p.text,p.inTable]);

test('같은 폭의 네 열 표에 뒤따른 세 열 표는 각자 검증된 열 수를 사용한다', async () => {
  const a = [['구분','대상','수량','계획'],['사업','서점','30','접수'],['유통','매장','20','완료']];
  const b = [['항목','단위','금액'],['재료','모음','80'],['임대','연간','60']];
  for (const gap of [0,10,34]) {
    const d = await parse(table([24,160,300,440],[770,748,726,704],a),
      table([24,230,420],[704,682,660,638].map(y=>y-gap),b));
    assert.deepEqual(tableRows(d),[...a,...b].map(r=>[r.join('\t'),true]));
  }
});

test('행이 높아도 서로 다른 열 시작점과 너비를 가진 두 표의 선을 공유하지 않는다', async () => {
  const a = [['종류','운영'],['서점','도서']], b = [['올해 매장에서 진행하는 당일 예약과 대여 사업','실행'],['사업','접수']];
  const d = await parse(table([24,199],[770,710,650],a),table([24,399],[600,540,480],b));
  assert.deepEqual(tableRows(d),[...a,...b].map(r=>[r.join('\t'),true]));
});

test('반복된 어느 열에도 걸치지 않는 희소 값은 좌표를 보존해 확인을 요청한다', async () => {
  const a = [['구분','코드'],['서점','50'],[],['매장','30'],['식당','20']];
  const t=table([24,379],[770,745,720,695,670,645],a);
  t.items.push(line('대기',150,704));
  const d=await parse(t);
  assert.ok(d.warnings.some(w=>w.code==='PDF_LAYOUT_UNCERTAIN' && w.pages.includes(1)));
  const p=d.paragraphs.find(p=>p.text.includes('대기'));
  assert.deepEqual(p.pdfRow.cells,[{x:150,text:'대기'}]);
});

test('가운데 정렬 머리글 아래에 오른쪽 정렬 금액이 반복되면 행마다 모호 경고를 붙이지 않는다', async () => {
  const ys=[770,743,716,689,662], values=['50','100','2000'];
  const t = table([24,245],ys,[['계획','금액'],['서점',''],['매장',''],['식당','']]);
  values.forEach((v,i)=>t.items.push(line(v,348-v.length*11,(ys[i+1]+ys[i+2])/2-2)));
  const d=await parse(t);
  assert.deepEqual(tableRows(d),[['계획\t금액',true],['서점\t50',true],['매장\t100',true],['식당\t2000',true]]);
  assert.deepEqual(d.warnings,[]);
});

test('합계와 다음 표 머리글이 희소하고 첫 데이터에 빈 칸이 있어도 양쪽 열 구성을 복원한다', async () => {
  const a = [['사업','현물','현금','계'],['출판','30','50','80'],['합계','','','80']];
  const b = [['항목','단위',''],['수량','묶음','금액'],['홍보','','15'],['입점','회','20']];
  const d = await parse(table([24,155,285,450],[775,750,725,700],a),
    table([24,215,380],[700,675,650,625,600],b));
  assert.deepEqual(tableRows(d),[...a,...b].map(r=>[r.join('\t'),true]));
});

test('하나의 세 열 머리글에 맞는 현물 행과 현금 행은 중간 빈 칸을 유지한다', async () => {
  const rows = [['항목','현물','현금'],['서점','60',''],['매장','70',''],
    ['인건비','','50'],['교통비','','30']];
  const d = await parse(table([24,200,420],[775,750,725,700,675,650],rows));
  assert.deepEqual(tableRows(d),rows.map(r=>[r.join('\t'),true]));
});

test('서로 다른 열 구성의 표가 만나는 지점에 걸친 공통 첫 칸만 위치 확인 대상으로 남긴다', async () => {
  const a=[['종류','지역','계획','수량'],['교재','서울','확정','60']];
  const b=[['기간','업체','금액'],['연간','서점','50']];
  const middle=table([24],[725,700],[['검토']]);
  const d=await parse(table([24,155,285,450],[775,750,725],a),middle,
    table([24,215,380],[700,675,650],b));
  const rows=d.paragraphs;
  assert.deepEqual(rows.filter(p=>p.inTable).map(p=>p.text),[...a,...b].map(r=>r.join('\t')));
  assert.deepEqual(rows[2].pdfRow.cells,[{x:24,text:'검토'}]);
  assert.ok(d.warnings.some(w=>w.code==='PDF_LAYOUT_UNCERTAIN'));
});

test('너비가 다른 두 열 표의 경계에 놓인 오른쪽 금액은 되풀이된 열 위치로 구별한다', async () => {
  const a=[['구분','단가'],['서점','15'],['','45']];
  const b=[['','85'],['현장 담당자가 제안한 연간 운영과 도서 대여 서비스','총액'],['대여','30']];
  const d=await parse(table([24,150],[775,750,725,700],a),table([24,410],[700,675,650,625],b));
  assert.deepEqual(tableRows(d),[...a,...b].map(r=>[r.join('\t'),true]));
});

test('단독 상태값과 떨어진 금액 열이 한 번도 함께 채워지지 않으면 원래 위치를 보존하고 경고한다', async () => {
  const ys=[770,745,720,695,670];
  const t=table([24,170],ys,[['항목','상태'],['서점',''],['','대기'],['식당','']]);
  t.items.push(line('50',398,730.5),line('100',387,680.5));
  const d=await parse(t);
  assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  const cells=d.paragraphs.flatMap(p=>p.pdfRow?.cells||[]);
  for(const [x,text] of [[170,'대기'],[398,'50'],[387,'100']]) {
    assert.equal(cells.filter(c=>c.x===x && c.text===text).length,1);
  }
});

test('오른쪽 끝이 같은 회계 괄호 금액은 가운데 머리글과 같은 열로 읽는다', async () => {
  for (const amounts of [['50','(100)','270'],['(50)','100','(270)']]) {
    const ys=[775,750,725,700,675], names=['교재','','인건비'];
    const t=table([24,170],ys,[['항목','금액'],...names.map(n=>[n,''])]);
    amounts.forEach((v,i)=>t.items.push(line(v,420-v.length*11,(ys[i+1]+ys[i+2])/2-2)));
    const d=await parse(t);
    assert.deepEqual(d.paragraphs.map(p=>p.text),['항목\t금액',...names.map((n,i)=>n+'\t'+amounts[i])]);
    assert.deepEqual(d.warnings,[]);
  }
});

for (const reverse of [false,true]) {
  test('넓은 격자와 호환되는 두 열은 작은 간격에서 좌표를 남기고 큰 간격에서 독립시킨다 '+(reverse?'2·2·3열':'3·2·2열'), async () => {
    const parts=[
      {xs:[24,200,420],rows:[['항목','현물','현금'],['교재','30','50']]},
      {xs:[24,200],rows:[['사업','지역'],['서점','서울']]},
      {xs:[24,420],rows:[['구분','건수'],['교육','12']]},
    ];
    if(reverse) parts.reverse();
    const make=gap=>parts.map((p,i)=>{
      const top=775-i*(50+gap);
      return table(p.xs,[top,top-25,top-50],p.rows);
    });
    for(const gap of [0,12]){
      const tables=make(gap),d=await parse(...tables);
      assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
      for(const [i,p] of parts.entries())for(const [r,row] of p.rows.entries()){
        const original=tables[i].items.slice(r*p.xs.length,(r+1)*p.xs.length);
        const projected=[24,200,420].map(x=>row[p.xs.indexOf(x)]||'');
        const output=d.paragraphs[2*i+r];
        assert.equal(output.text,projected.join('\t'));
        if(p.xs.length<3)assert.deepEqual(output.pdfRow,{page:1,y:-original[0].y,cells:original.map(({x,text})=>({x,text}))});
      }
    }
    const separate=await parse(...make(60));
    assert.deepEqual(tableRows(separate),parts.flatMap(p=>p.rows.map(r=>[r.join('\t'),true])));
    assert.deepEqual(separate.warnings,[]);
  });
}

test('강조된 반복 머리글과 소계 행도 두 표와 한 표가 똑같은 바이트이면 모든 행을 확인할 수 있다', async () => {
  for (const label of [['구분','금액'],['소계','미정']]) {
    const xs=[24,200,420], upper=[['구분','분야','금액'],[],['교재','운영','50']];
    const lower=[[label[0],'',label[1]],['합계','','1,000']];
    const first=table(xs,[775,750,738,713],upper);
    const second=table([24,420],[701,676,651],lower.map(r=>[r[0],r[2]]));
    const together=table(xs,[775,750,738,713,701,676,651],[...upper,[],...lower]);
    for(const items of [second.items,together.items.slice(first.items.length)]) {
      for(const item of items.slice(0,2))item.size=14;
    }
    const bytes=t=>makePdf([t.items],{drawing:t.drawing});
    const one=bytes(together),two=bytes({items:[...first.items,...second.items],drawing:[...first.drawing,...second.drawing]});
    assert.deepEqual(one,two);
    const d=await pdfDocument(one);
    assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
    for(const [i,r] of lower.entries()){
      const output=d.paragraphs[2+i], original=second.items.slice(i*2,i*2+2);
      assert.equal(output.text,r.join('\t'));
      assert.deepEqual(output.pdfRow,{page:1,y:-original[0].y,cells:original.map(({x,text})=>({x,text}))});
    }
  }
});

test('12pt 빈 구분행과 두 표가 같은 PDF일 때 원래 마지막 열과 두 좌표를 확인 대상으로 남긴다', async () => {
  const upper=[['항목','현물','현금'],['교재','30','50']], lower=[['인건비','','12'],['부대비','','15']];
  const xs=[24,200,420], first=table(xs,[775,750,725],upper);
  const second=table([24,420],[713,688,663],lower.map(r=>[r[0],r[2]]));
  const combined=table(xs,[775,750,725,713,688,663],[...upper,[],...lower]);
  const bytes=t=>makePdf([t.items],{drawing:t.drawing});
  assert.deepEqual(bytes(combined),bytes({items:[...first.items,...second.items],drawing:[...first.drawing,...second.drawing]}));
  const d=await pdfDocument(bytes(combined));
  assert.deepEqual(tableRows(d),[...upper,...lower].map(r=>[r.join('\t'),true]));
  assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  for(const [i,r] of lower.entries()) assert.deepEqual(d.paragraphs[i+2].pdfRow,{
    page:1,y:-second.items[2*i].y,cells:[{x:24,text:r[0]},{x:420,text:r[2]}],
  });
});

test('같은 선을 공유한 좁은 표의 연도·날짜·단위 머리글도 숫자 여부에 관계없이 원래 위치를 보존한다', async () => {
  for(const titles of [['2025','2026'],['12월','2026. 12. 1.'],['건수(2025)','2026년 금액']]){
    const a=table([24,200,420],[775,750,725],[['구분','현물','현금'],['기초','30','50']]);
    const b=table([24,200],[725,700,675],[['대상',titles[0]],['매장','60']]);
    const c=table([24,420],[675,650,625],[['구분',titles[1]],['교재','40']]);
    const d=await parse(a,b,c);
    assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
    for(const [i,part] of [b,c].entries())for(let r=0;r<2;r++) {
      const original=part.items.slice(r*2,r*2+2).map(({x,text})=>({x,text}));
      assert.deepEqual(d.paragraphs[2+2*i+r].pdfRow.cells,original);
    }
  }
});

test('열 추론 작업량을 넘긴 괘선 표는 모든 기준선과 원래 칸 위치를 돌려준다', async () => {
  // The sparse table has just 828 text fields, but padding 320 rows to its
  // 190-column heading would materialize 60,800 cells.
  const cols=190, rows=320, ys=Array.from({length:rows+1},(_,i)=>775-i*2.3);
  const t={drawing:ys.map(y=>'10 '+y+' m 595 '+y+' l S'),items:[]};
  for(let r=0;r<rows;r++){
    for(const c of r===0?Array.from({length:cols},(_,i)=>i):[0,cols-1])
      t.items.push({...line('가',16+c*3.02,ys[r]-1.4),size:1});
  }
  const d=await parse(t);
  assert.deepEqual(d.warnings,[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}]);
  assert.equal(d.paragraphs.length,rows);
  assert.equal(d.paragraphs[0].pdfRow.cells.length,cols);
  assert.equal(d.paragraphs.at(-1).pdfRow.cells.length,2);
  assert.equal(d.paragraphs.at(-1).pdfRow.cells[0].x,16);
});
