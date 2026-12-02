'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pdfDocument} = require('../src/office-bizplan-pdf.cjs');
const {makePdf,line} = require('./fixtures/bizplan-pdf.cjs');

const backdrop = ['q 600 0 0 800 0 0 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q'];
const scannedPage = (stamp,y=704) => makePdf([[line(stamp,30,y),line('1',290,22)]],{underlay:backdrop});
const receipt = '접수번호 2026-000123 ';
const scanWithIssuers = labels => makePdf(labels.map(([s,x,y],i)=>[line(s,x,y),line(String(i+1),290,22)]),{underlay:backdrop});

test('상호에 괄호나 조사처럼 보이는 음절이 있는 반복 머리말을 원문과 위치로 확인한다',async()=>{
  for (const [issuer,y] of [['시냅스(SYNK)',766],['시냅스 에이아이',704],['더함 디자인',704]]) {
    const text=receipt+'주식회사 '+issuer;
    await assert.rejects(pdfDocument(scanWithIssuers([[text,30,y],[text,30,y]])),{code:'PDF_SCANNED'});
  }
  for (const issuer of ['시냅스(SYNK)','시냅스 에이아이']) {
    const text=receipt+'주식회사 '+issuer;
    const doc=await pdfDocument(scannedPage(text,766));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[text,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

test('같은 P에서 상호 뒤의 업무 상태·금액·미분류 낱말은 한 번만 나오면 보존한다',async()=>{
  for (const [tail,gap,y] of [['시제품 검증 완료',4,704],['1,200원',4,704],
    ['랩스',22,766],['코리아 랩스',22,704],['시제품을 현장에 배치',4,704],['시제품을 현장에 배치',22,760],
    ['베타 서비스 출시',22,760]]) {
    const prefix=receipt+'(주)시냅스', x=30+11*prefix.length+gap;
    const runs=[line(prefix,30,y),line(tail,x,y)];
    const pdf=makePdf([[{mark:0,runs},line('1',290,22,1)]],{tagged:true,underlay:backdrop});
    const doc=await pdfDocument(pdf);
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[prefix+' '+tail,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

test('빈 스캔 부록이 있어도 한 번만 나타난 여러 낱말 원문을 보존한다',async()=>{
  for (const [issuer,y,count] of [['시냅스 랩스',704,2],['더함 디자인 연구소',766,1],['시냅스 정부 과제에 선정',760,1]]) {
    const stamp=receipt+'주식회사 '+issuer;
    const pages=Array.from({length:count},(_,i)=>i ? [] : [line(stamp,30,y),line('1',290,22)]);
    const doc=await pdfDocument(makePdf(pages,{underlay:backdrop}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[stamp,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:pages.map((_,i)=>i+1)}]);
  }
});

test('공식 번호 옆 독립 문단의 업무명은 반복 머리글인지 살피고 실제 진행 상황과 금액은 읽는다',async()=>{
  for (const [caption,readable] of [['창업성장기술개발사업',false],['시제품검증완료',true],['시제품의 납품을 마쳤습니다.',true],['1,200원',true]]) {
    const stamp=receipt+'(주)시냅스';
    const pages=[1,2].map(n=>[line(stamp,30,766),line(caption,370,766),line(String(n),290,22)]);
    // An untagged page can also put the two fields far apart on one baseline.
    const pdf=makePdf(pages,{underlay:backdrop});
    if (!readable) await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
    else {
      const doc=await pdfDocument(pdf);
      assert.deepEqual(doc.paragraphs.map(p=>p.text).join(' ').split(/\s+/u),pages.flatMap(p=>p.map(c=>c.text)).join(' ').split(/\s+/u));
      assert.ok(doc.warnings.some(w=>w.code==='PDF_PARTIAL_TEXT' && w.pages.join(',')==='1,2'));
    }
  }
});

test('공식 번호 뒤의 한 낱말 상호는 내부 마침표·가운뎃점 때문에 문장으로 보지 않는다',async()=>{
  for (const [name,y] of [['에스.에이치',704],['에스·에이치',704]]) {
    const stamp=receipt+'주식회사 '+name;
    await assert.rejects(pdfDocument(scannedPage(stamp,y)),{code:'PDF_SCANNED'});
  }
});

test('상호와 가깝거나 먼 독립 P, 태그가 없어도 멀리 놓인 설명은 별도 본문이다',async()=>{
  const stamp=receipt+'(주)시냅스';
  const right=30+stamp.length*11;
  for (const [x,tagged,y] of [[right+2,true,766],[410,true,766],[410,false,766],[right+2,true,704]]) {
    const page=[line(stamp,30,y,tagged?0:null),line('시제품검증완료',x,y,tagged?1:null),line('1',290,22,tagged?2:null)];
    const doc=await pdfDocument(makePdf([page],{tagged,underlay:backdrop}));
    assert.deepEqual(doc.paragraphs.map(p=>p.text).join(' ').split(/\s+/u),[stamp,'시제품검증완료','1'].join(' ').split(/\s+/u));
    const warnings=[{code:'PDF_PARTIAL_TEXT',pages:[1]}];
    if (!tagged) warnings.push({code:'PDF_LAYOUT_UNCERTAIN',pages:[1]});
    assert.deepEqual(doc.warnings,warnings);
  }
});

test('중앙 표제가 있는 스캔의 여러 낱말 법인명은 한 번이면 보존하고 여백에 반복되면 구별한다',async()=>{
  const name='(주)시냅스 랩스';
  const cover=[line(name,30,766),line('사업계획서',245,410),line('1',290,22)];
  const single=await pdfDocument(makePdf([cover],{underlay:backdrop}));
  assert.deepEqual(single.paragraphs.map(p=>p.text),cover.map(item=>item.text));
  assert.deepEqual(single.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  const secondCover=[...cover.slice(0,2),line('2',290,22)];
  await assert.rejects(pdfDocument(makePdf([cover,secondCover],{underlay:backdrop})),{code:'PDF_SCANNED'});
  const doc=await pdfDocument(scannedPage(name,766));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[name,'1']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('공식번호 종류와 관계없이 한 번만 찍힌 다단어 필드는 원문과 경고를 돌려준다',async()=>{
  for (const text of ['문서번호 2026-000123 주식회사 시냅스 코리아','발급번호 A-19 (주)Synk Labs',
    receipt+'주식회사 한국 기술 연구소',receipt+'주식회사 시냅스 코리아 랩스',receipt+'(주)시냅스 정부 과제에 선정',
    receipt+'(주)시냅스 시제품을 현장에 배치']) {
    const doc=await pdfDocument(scannedPage(text));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[text,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

test('여러 쪽 문서의 긴 상호는 동일한 번호와 위치의 반복으로 확인한다',async()=>{
  for (const text of ['관리번호 A-128 주식회사 시냅스 코리아 연구소','문서번호 A-128 (주)Synk Product Research Labs',
    '발급번호 A-128 (주)synk digital R&D']) {
    for (const y of [704,766]) {
      await assert.rejects(pdfDocument(scanWithIssuers([[text,30,y],[text,30,y]])),{code:'PDF_SCANNED'});
    }
  }
});

test('문자 수가 80을 넘는 법인명 인쇄도 문서에서 실제로 반복되는지 확인한다',async()=>{
  const text='발급번호 A-128 (주) Regional Technology Manufacturing Development International Innovation Research Laboratory';
  assert.ok((text.match(/[\p{L}\p{N}]/gu) || []).length>80);
  const pages=[1,2].map(n=>[{...line(text,30,704),size:4},line(String(n),290,22)]);
  await assert.rejects(pdfDocument(makePdf(pages,{underlay:backdrop})),{code:'PDF_SCANNED'});
});

test('서로 다른 발급번호나 다른 위치의 긴 상호는 같은 반복 도장이 아니다',async()=>{
  const text='발급번호 A-128 주식회사 시냅스 코리아 연구소';
  for (const rows of [[[text,30,704],[text.replace('128','129'),30,704]],[[text,30,704],[text,210,704]]]) {
    const doc=await pdfDocument(scanWithIssuers(rows));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[rows[0][0],'1',rows[1][0],'2']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,2]}]);
  }
});

test('법인명과 함께 적힌 완결 문장은 가장자리 같은 위치에 반복돼도 그대로 읽는다',async()=>{
  const text='문서번호 A-128 주식회사 시냅스 - 3월에 시제품 검증을 마쳤다.';
  for (const y of [704,766]) {
    const doc=await pdfDocument(scanWithIssuers([[text,30,y],[text,30,y]]));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[text,'1',text,'2']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,2]}]);
  }
});

test('접수번호·법인 표기 다음에 단일 상호나 영문 이니셜만 찍힌 전면 스캔을 구분한다',async()=>{
  const stamps=['주식회사 시냅스','(주)S.N.K'];
  const codes=[];
  for (const issuer of stamps) codes.push(await pdfDocument(scannedPage(receipt+issuer)).then(()=>null,e=>e.code));
  assert.deepEqual(codes,stamps.map(()=>'PDF_SCANNED'));
});

test('중복되는 두 번호의 도장 그룹과 서술 어미로 오인하기 쉬운 한 낱말 상호는 스캔으로 남는다',async()=>{
  const a=receipt+'주식회사 시냅스 랩스', b='발급번호 B-456 주식회사 시냅스 랩스';
  const soda=receipt+'주식회사 사이다';
  for (const [entries,y] of [[[a,b,a,b],704],[[soda,soda],766],[[soda,soda],704]]) {
    await assert.rejects(pdfDocument(scanWithIssuers(entries.map(t=>[t,30,y]))),{code:'PDF_SCANNED'});
  }
});

test('쪽마다 번호가 다른 독립 도장과 같은 부서명이 반복되면 부서명만의 위치·원문을 확인한다',async()=>{
  const page=(n,dept,q)=>[line('접수번호 2026-00012'+n+' (주)시냅스',30,766,0),line(dept,350,766,1),line(String(q),290,23,2)];
  for(const [second,readable] of [['기술연구소',false],['기술운영실',true],['1,200원',true]]) {
    const pages=[page(1,'기술연구소',1),page(2,second,2)];
    const pdf=makePdf(pages,{underlay:backdrop,tagged:true});
    if(!readable) await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
    else {
      const doc=await pdfDocument(pdf);
      assert.deepEqual(doc.paragraphs.map(p=>p.text),pages.flatMap(p=>p.map(c=>c.text)));
      assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1,2]}]);
    }
  }
});

test('상호 뒤 설명·서술·날짜를 읽고 접수번호 없는 이름은 원문으로 남긴다',async()=>{
  for (const stamp of [
    receipt+'(주)시냅스 - 3월에 시제품 검증을 마쳤다.',
    receipt+'주식회사 시냅스 코리아: 납품 완료',
    receipt+'(주)Synk Labs. 두 곳에 납품했다.',
    receipt+'주식회사 시냅스.확정했다',
    receipt+'주식회사 에스·에이치. 제품을 출시했습니다.',
    receipt+'(주)시냅스는 확정했다',
    receipt+'주식회사 시냅스 코리아에서',
    receipt+'(주)시냅스 12월',
    receipt+'주식회사 시냅스 검증 중',
    receipt+'(주)Synk reviewing',
    '주식회사 시냅스 코리아',
    '주식회사 한국 기술 연구소',
  ]) {
    const doc=await pdfDocument(scannedPage(stamp));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[stamp,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

test('본문 중앙에서 한 번만 나온 회사명과 구분하기 어려운 짧은 명사구를 보존한다',async()=>{
  for (const name of ['주식회사 시냅스 검토','(주)Synk Review']) {
    const text=receipt+name;
    const doc=await pdfDocument(scannedPage(text,420));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[text,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

const stampOnly = receipt+'(주)시냅스';
const bodyPage = [line('시제품의 납품 일정을 확정했고 올해 하반기에 두 곳에 공급합니다.',40,420)];

test('스캔 띠에서 도장 옆 쪽번호·날짜는 한 번 나온 문구로 세지 않는다',async()=>{
  for (const beside of [n=>String(n),n=>`- ${n} -`,n=>`2026. 12. 0${n}`]) {
    const pages=[1,2].map(n=>[line(stampOnly,30,704),line(beside(n),440,704)]);
    await assert.rejects(pdfDocument(makePdf(pages,{underlay:backdrop})),{code:'PDF_SCANNED'});
  }
  // A later readable page still opens the document with the scan noted.
  const pages=[[line(stampOnly,30,704),line('1',440,704)],bodyPage];
  const doc=await pdfDocument(makePdf(pages,{underlay:i=>i ? [] : backdrop}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[stampOnly+'\t1',bodyPage[0].text]);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('표지 띠에 도장과 사업계획서 표제만 있고 나머지가 스캔이면 스캔으로 안내한다',async()=>{
  const rest=[[line('2',290,22)],[line('3',290,22)]];
  for (const [cover,tagged] of [
    [[line(stampOnly,30,704),line('사업계획서',450,704)],false],
    [[line('접수번호 2026-000123',30,704),line('(주)시냅스',260,704),line('사업계획서',450,704)],false],
    [[line(stampOnly,30,704,0),line('사업계획서',450,704,1)],true],
    [[{mark:0,runs:[line(stampOnly,30,704),line('사업계획서',450,704)]}],true],
  ]) {
    // Marked-content IDs restart on every page of the fixture.
    const pages=[cover,...rest.map(p=>tagged ? p.map(c=>({...c,mark:0})) : p)];
    await assert.rejects(pdfDocument(makePdf(pages,{underlay:backdrop,tagged})),{code:'PDF_SCANNED'});
  }
});

test('도장 옆 12자 넘는 사업계획서 표제는 두 쪽에 반복되면 스캔으로, 한 쪽뿐이면 원문과 경고로 돌려준다',async()=>{
  const title='2026년 예비창업패키지 사업계획서';
  const words=pages=>pages.flat().flatMap(c=>c.runs || [c]).map(c=>c.text).join(' ').split(/\s+/u);
  for (const [page,tagged] of [
    [n=>[line(stampOnly,30,704),line(title,320,704),line(String(n),290,22)],false],
    [n=>[line(stampOnly,30,704,0),line(title,320,704,1),line(String(n),290,22,2)],true],
    [n=>[{mark:0,runs:[line(stampOnly,30,704),line(title,320,704)]},line(String(n),290,22,1)],true],
  ]) {
    await assert.rejects(pdfDocument(makePdf([page(1),page(2)],{underlay:backdrop,tagged})),{code:'PDF_SCANNED'});
    const rest=[2,3].map(n=>[line(String(n),290,22,tagged ? 0 : null)]);
    for (const pages of [[page(1)],[page(1),...rest]]) {
      const doc=await pdfDocument(makePdf(pages,{underlay:backdrop,tagged}));
      assert.deepEqual(doc.paragraphs.map(p=>p.text).join(' ').split(/\s+/u),words(pages));
      // Two untagged runs far apart on one baseline also note an uncertain order.
      assert.deepEqual(doc.warnings.find(w=>w.code==='PDF_PARTIAL_TEXT'),{code:'PDF_PARTIAL_TEXT',pages:pages.map((_,i)=>i+1)});
    }
  }
});

test('태그 PDF의 같은 P에 도장과 쪽번호가 함께 있어도 상호 꼬리로 보지 않는다',async()=>{
  const after=30+11*stampOnly.length+4;
  for (const [x,folio] of [[after,n=>String(n)],[500,n=>String(n)],[after,n=>`- ${n} -`]]) {
    for (const count of [1,2]) {
      const pages=Array.from({length:count},(_,i)=>[{mark:0,runs:[line(stampOnly,30,704),line(folio(i+1),x,704)]}]);
      await assert.rejects(pdfDocument(makePdf(pages,{tagged:true,underlay:backdrop})),{code:'PDF_SCANNED'});
    }
  }
  // A longer issuer repeats with a page-advancing folio. Printed once, it
  // remains an unclassified phrase and is returned with the page warning.
  const issuer=receipt+'주식회사 시냅스 랩스', tail=30+11*issuer.length+4;
  const page=n=>[{mark:0,runs:[line(issuer,30,704),line(String(n),tail,704)]}];
  await assert.rejects(pdfDocument(makePdf([page(1),page(2)],{tagged:true,underlay:backdrop})),{code:'PDF_SCANNED'});
  const doc=await pdfDocument(makePdf([page(1)],{tagged:true,underlay:backdrop}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[issuer+' 1']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('도장 줄 끝의 띄어 쓴 날짜는 쪽번호로 떼지 않고 같은 날짜가 반복되면 머리글로 본다',async()=>{
  const dated=stampOnly+' 2026. 12. 01';
  for (const y of [704,766]) {
    for (const tagged of [false,true]) {
      const mark=m=>tagged ? m : null;
      const pages=[1,2].map(n=>[line(dated,30,y,mark(0)),line(String(n),290,22,mark(1))]);
      await assert.rejects(pdfDocument(makePdf(pages,{underlay:backdrop,tagged})),{code:'PDF_SCANNED'});
    }
    // Printed once, the dated line is still an unclassified phrase.
    const doc=await pdfDocument(scannedPage(dated,y));
    assert.deepEqual(doc.paragraphs.map(p=>p.text),[dated,'1']);
    assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
  }
});

test('단위 없는 긴 숫자열이 있는 상호 줄도 제한 시간 안에 읽는다',async()=>{
  const text=receipt+'(주)가 '+'1'.repeat(150000);
  const started=Date.now();
  // Keep the whole run on the sheet; PDF.js omits glyphs past its edge.
  const doc=await pdfDocument(makePdf([[{...line(text,30,420),size:0.0035}]]));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[text]);
  assert.ok(Date.now()-started<5000);
});
