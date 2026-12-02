'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {pdfDocument} = require('../src/office-bizplan-pdf.cjs');
const {makePdf,line} = require('./fixtures/bizplan-pdf.cjs');

const backdrop = ['q 600 0 0 800 0 0 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q'];
const scannedPage = (stamp,y=704) => makePdf([[line(stamp,30,y),line('1',290,22)]],{underlay:backdrop});
const receipt = '접수번호 2026-000123 ';
const scanWithIssuers = labels => makePdf(labels.map(([s,x,y],i)=>[line(s,x,y),line(String(i+1),290,22)]),{underlay:backdrop});

test('공식 번호와 법인표식 뒤의 한 인쇄 문단은 내부 마침표·가운뎃점이나 낱말 수로 끊지 않는다',async()=>{
  for (const [name,y] of [['에스.에이치',704],['에스·에이치',704],['한국 기술 연구소',766],
    ['시냅스 코리아 랩스',704],['한국 기술 연구소',704]]) {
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

test('알려진 중앙 표제가 따로 있는 전면 스캔의 여러 어절 법인명은 발행처로 읽는다',async()=>{
  const name='(주)시냅스 랩스';
  const cover=[line(name,30,766),line('사업계획서',245,410),line('1',290,22)];
  await assert.rejects(pdfDocument(makePdf([cover],{underlay:backdrop})),{code:'PDF_SCANNED'});
  const doc=await pdfDocument(scannedPage(name,766));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[name,'1']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('문서·발급 번호도 접수번호와 같은 위치와 상호 형식이면 도장으로 읽는다',async()=>{
  for (const text of ['문서번호 2026-000123 주식회사 시냅스 코리아','발급번호 A-19 (주)Synk Labs']) {
    await assert.rejects(pdfDocument(scannedPage(text)),{code:'PDF_SCANNED'});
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

test('접수번호·법인 표기 다음에 띄어 쓴 상호만 찍힌 전면 스캔을 구분한다',async()=>{
  const stamps=['주식회사 시냅스 코리아','(주)Synk Labs','(주)S.N.K'];
  const codes=[];
  for (const issuer of stamps) codes.push(await pdfDocument(scannedPage(receipt+issuer)).then(()=>null,e=>e.code));
  assert.deepEqual(codes,stamps.map(()=>'PDF_SCANNED'));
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
