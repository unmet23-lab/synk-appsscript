'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {hwpxDocument: read, hwpxApply: patch, canReplace, canInsertAfter} = require('../src/office-bizplan-hwpx.cjs');
const {readZip} = require('../src/office-ooxml.cjs');
const {makeHwpx, makeParts, fromParts, section, para, manifest} = require('./fixtures/bizplan-hwpx.cjs');

const partName = 'Contents/section0.xml';
test('외부 연결 그림은 역참조 없이 본문과 함께 보존하고 누락된 내장 그림은 거절한다', () => {
  const parts = makeParts(section(para('첫 문장')));
  const name = 'Contents/content.hpf';
  const ref = '<opf:item id="img" href="https://example.invalid/illustration.png" media-type="image/png" isEmbeded="0"/>';
  parts[name] = parts[name].replace('</opf:manifest>',ref+'</opf:manifest>');
  const linked = read(fromParts(parts));
  const saved = patch(linked,[{para:0,from:0,to:1,text:'새'}]);
  assert.equal(read(saved).paragraphs[0].text,'새 문장');
  assert.equal(readZip(saved).text(name),parts[name]);
  parts[name] = parts[name].replace('isEmbeded="0"','isEmbeded="1"').replace('https://example.invalid/illustration.png','BinData/missing.png');
  assert.throws(()=>read(fromParts(parts)),{code:'HWPX_INVALID'});
});
const wrap = body => fromParts(makeParts(section(body)));
const texts = doc => doc.paragraphs.map(p => p.text);
const cell = (r, c, rs, cs, body) => '<hp:tc><hp:subList>' + body + '</hp:subList>' +
  '<hp:cellAddr rowAddr="' + r + '" colAddr="' + c + '"/><hp:cellSpan rowSpan="' + rs + '" colSpan="' + cs + '"/></hp:tc>';
const complex = '<hp:tbl rowCnt="3" colCnt="3" borderFillIDRef="4">' +
  '<hp:tr>' + cell(0,2,2,1,para('매출')) + cell(0,0,1,2,para('고객 구분')) + '</hp:tr>' +
  '<hp:tr>' + cell(1,0,2,1,para('서울')) + cell(1,1,1,1,para('중소기업')+para('학교')) + '</hp:tr>' +
  '<hp:tr>' + cell(2,1,1,2,para('합계')) + '</hp:tr></hp:tbl>';
const styleBody = '<hp:p paraPrIDRef="4" styleIDRef="7"><hp:run charPrIDRef="2"><hp:t>가나다</hp:t></hp:run>' +
  '<hp:run charPrIDRef="9"><hp:t>라마바사</hp:t></hp:run><hp:linesegarray><hp:lineseg textpos="0"/></hp:linesegarray></hp:p>';

test('한글·확장 한자·이모지와 빈 문단의 UTF-16 인덱스', () => {
  const d = read(makeHwpx(['가𠀀🤖끝', '']));
  assert.deepEqual(texts(d), ['가𠀀🤖끝','']);
  assert.equal(canReplace(d.paragraphs[0], 1, 2), false);
  assert.deepEqual(texts(read(patch(d, [{para:0,from:1,to:3,text:'책'}]))), ['가책🤖끝','']);
});
test('섹션은 파일 이름이 아닌 HPF spine 순서, 상대 href 지원', () => {
  const parts = makeParts(section(para('뒤')));
  parts['Contents/section10.xml'] = section(para('앞'));
  parts['Contents/content.hpf'] = manifest(['section10.xml','section0.xml']);
  assert.deepEqual(texts(read(fromParts(parts))), ['앞','뒤']);
});
test('현재 구역의 머리글, 앵커 문장, 각주와 미주, 바닥글 순서로 한 번씩 읽는다', () => {
  const ctrl = (name, text) => '<hp:ctrl><hp:'+name+'><hp:subList>'+para(text)+'</hp:subList></hp:'+name+'></hp:ctrl>';
  const d = read(wrap('<hp:p><hp:run>' + ctrl('footer','바닥글') + ctrl('header','머리글') +
    '<hp:t>시장</hp:t>' + ctrl('footNote','각주') + '<hp:t> 분석</hp:t>' + ctrl('endNote','미주') + '</hp:run></hp:p>'));
  assert.deepEqual(texts(d), ['머리글','시장 분석','각주','미주','바닥글']);
  assert.deepEqual(d.paragraphs.map(p=>p.role), ['header','body','footNote','endNote','footer']);
  assert.equal(canReplace(d.paragraphs[1],0,4), false);
  assert.deepEqual(texts(read(patch(d,[{para:2,from:0,to:2,text:'각주 수정'}]))), ['머리글','시장 분석','각주 수정','미주','바닥글']);
});
test('가로·세로 복합 병합 표의 원점, 정렬, 여러 문단과 표 앞뒤 본문을 유지한다', () => {
  const bytes = wrap('<hp:p><hp:run><hp:t>표 앞</hp:t>'+complex+'<hp:t>표 뒤</hp:t></hp:run></hp:p>');
  const d = read(bytes), expected = ['표 앞','고객 구분','매출','서울','중소기업','학교','합계','표 뒤'];
  assert.deepEqual(texts(d), expected);
  assert.deepEqual(d.tables[0].cells.map(c => [c.row,c.col,c.rowSpan,c.colSpan]), [[0,0,1,2],[0,2,2,1],[1,0,2,1],[1,1,1,1],[2,1,1,2]]);
  assert.equal(canInsertAfter(d.paragraphs[0]), false);
  assert.equal(canInsertAfter(d.paragraphs[1]), false);
  assert.equal(canInsertAfter(d.paragraphs.at(-1)), true);
  const out = patch(d,[{para:4,from:0,to:4,text:'소상공인'}]);
  assert.equal(readZip(out).text(partName), readZip(bytes).text(partName).replace('중소기업','소상공인'));
});
test('중첩 표는 안쪽 표의 좌표와 글을 별도로 추출한다', () => {
  const nested = '<hp:tbl rowCnt="1" colCnt="1"><hp:tr>' + cell(0,0,1,1,para('안쪽 값')) + '</hp:tr></hp:tbl>';
  const d = read(wrap('<hp:p><hp:run>' + complex.replace(para('학교'), '<hp:p><hp:run>'+nested+'</hp:run></hp:p>') + '</hp:run></hp:p>'));
  assert.equal(d.tables.length, 2);
  assert.equal(d.paragraphs.find(p => p.text==='안쪽 값').cell.table, 1);
});
test('한 문장을 여러 스타일에 걸쳐 고치고 영향을 받은 문단의 줄 위치만 다시 계산하게 한다', () => {
  const untouched = para('그대로') + '<hp:p><hp:linesegarray><hp:lineseg textpos="0"/></hp:linesegarray></hp:p>';
  const parts = makeParts(section(styleBody + untouched));
  parts['BinData/이미지.png'] = Buffer.from([0,1,2,200]);
  const before = fromParts(parts), d = read(before);
  const out = patch(d,[{para:0,from:1,to:6,text:'일이삼사'}, {after:0,text:'새 문단\n다음 줄'}]);
  const z = readZip(out), xml = z.text(partName);
  assert.deepEqual(texts(read(out)), ['가일이삼사사', '새 문단\n다음 줄', '그대로','']);
  assert.ok(xml.includes('<hp:run charPrIDRef="2"><hp:t>가일이</hp:t></hp:run><hp:run charPrIDRef="9"><hp:t>삼사사</hp:t></hp:run>'));
  assert.ok(xml.includes(untouched));
  assert.ok(xml.includes('paraPrIDRef="4" styleIDRef="7" pageBreak="0"'));
  for (const entry of z.entries.filter(e => e.name !== partName)) assert.deepEqual(entry.raw, readZip(before).entries.find(e=>e.name===entry.name).raw);
});
test('같은 텍스트 조각의 서로 다른 두 선택만 교체하고 중복 문장 위치도 지킨다', () => {
  const d = read(makeHwpx(['자료(원본)와 자료(원본)','자료(원본)와 자료(원본)']));
  const out = patch(d,[{para:1,from:0,to:2,text:'비용'},{para:1,from:8,to:10,text:'매출'}]);
  assert.deepEqual(texts(read(out)), ['자료(원본)와 자료(원본)','비용(원본)와 매출(원본)']);
});
test('주석·CDATA·엔티티와 혼합된 탭 및 줄바꿈을 유지한다', () => {
  const x = '<hp:p><hp:run><hp:t>A&amp;<!--숨김--><![CDATA[<값>]]><hp:tab/>B<hp:lineBreak/>C</hp:t></hp:run></hp:p>';
  const d = read(wrap(x));
  assert.deepEqual(texts(d), ['A&<값>\tB\nC']);
  assert.equal(canReplace(d.paragraphs[0],4,7), false);
  const out = patch(d,[{para:0,from:2,to:5,text:']]>글'}]);
  assert.equal(texts(read(out))[0], 'A&]]>글\tB\nC');
  assert.ok(readZip(out).text(partName).includes('<!--숨김--><![CDATA['));
});
test('XML 접두사가 바뀌어도 URI로 읽고, 동명 다른 어휘는 제외한다', () => {
  const x = section(para('읽음')).replaceAll('hp:', 'k:').replace('xmlns:hp=', 'xmlns:k=')
    .replace('</hs:sec>', '<p xmlns="urn:other"><t>가짜</t></p></hs:sec>');
  assert.deepEqual(texts(read(fromParts(makeParts(x)))), ['읽음']);
});
test('필드 값은 읽되 위치가 다시 계산되는 범위의 패치는 거절한다', () => {
  const d = read(wrap('<hp:p><hp:run><hp:ctrl><hp:fieldBegin/></hp:ctrl><hp:t>결과</hp:t><hp:ctrl><hp:fieldEnd/></hp:ctrl><hp:t>본문</hp:t></hp:run></hp:p>'));
  assert.equal(canReplace(d.paragraphs[0],0,2), false);
  assert.equal(canReplace(d.paragraphs[0],2,4), true);
});
test('UTF-16LE BOM이 있는 원본 인코딩과 선언을 보존한다', () => {
  const x = '<?xml version="1.0" encoding="UTF-16"?>'+section(para('인코딩'));
  const d = read(fromParts(makeParts(Buffer.from('\ufeff'+x,'utf16le'))));
  const out = patch(d,[{para:0,from:0,to:3,text:'한글'}]);
  assert.equal(readZip(out).read(partName).readUInt16LE(0),0xfeff);
  assert.deepEqual(texts(read(out)),['한글']);
});
test('UTF-16BE BOM이 있는 원본 인코딩도 다시 열 수 있다', () => {
  const x = section(para('동쪽'));
  const d = read(fromParts(makeParts(Buffer.from('\ufeff'+x,'utf16le').swap16())));
  assert.deepEqual(texts(read(patch(d,[{para:0,from:0,to:2,text:'서쪽'}]))),['서쪽']);
});
test('한글 switch 대체 표현은 한 번만 읽힌다', () => {
  const x = '<hp:p><hp:run><hp:switch><hp:case><hp:t>고급 표현</hp:t></hp:case><hp:default><hp:t>기본 표현</hp:t></hp:default></hp:switch></hp:run></hp:p>';
  const d = read(wrap(x));
  assert.deepEqual(texts(d), ['기본 표현']);
  assert.equal(canReplace(d.paragraphs[0],0,2), false);
});
test('문단에 걸친 변경 추적에서 삭제된 글은 숨기고 삽입 제안은 읽기 전용으로 둔다', () => {
  const run = s => '<hp:p><hp:run><hp:t>'+s+'</hp:t></hp:run></hp:p>';
  const d = read(wrap(run('처음<hp:deleteBegin/>지움')+run('옛글<hp:deleteEnd/>본문<hp:insertBegin/>추가')+run('제안<hp:insertEnd/>끝')));
  assert.deepEqual(texts(d), ['처음','본문추가','제안끝']);
  assert.equal(canReplace(d.paragraphs[1],2,4), false);
  assert.equal(canReplace(d.paragraphs[2],0,2), false);
  assert.equal(canInsertAfter(d.paragraphs[1]), false);
  assert.equal(canReplace(d.paragraphs[2],2,3), true);
});
test('서식을 검토 중인 글자 묶음과 문단은 수정하지 않는다', () => {
  const d = read(wrap('<hp:p paraTcId="3"><hp:run><hp:t>검토 중</hp:t></hp:run></hp:p>'+
    '<hp:p><hp:run charTcId="8"><hp:t>보호</hp:t></hp:run><hp:run><hp:t>본문</hp:t></hp:run></hp:p>'));
  assert.equal(canReplace(d.paragraphs[0],0,2),false);
  assert.equal(canReplace(d.paragraphs[1],0,2),false);
  assert.equal(canReplace(d.paragraphs[1],2,4),true);
});
test('기존 미리보기 참조를 유지하고 수정 전 텍스트와 스크린샷을 지운다', () => {
  const p = makeParts(section(para('옛 문구')));
  p['Preview/PrvText.txt']='옛 문구';
  p['Preview/PrvImage.png']=Buffer.from([1,2,3]);
  const bytes = fromParts(p), out = patch(read(bytes),[{para:0,from:0,to:4,text:'새로운 문구'}]);
  const z = readZip(out);
  assert.deepEqual(z.names(),readZip(bytes).names());
  assert.equal(z.text('Preview/PrvText.txt'),'새로운 문구');
  const image = z.read('Preview/PrvImage.png');
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1);
});
test('서명이 있는 패키지를 읽을 수 있고 수정 저장은 거절한다', () => {
  const p = makeParts(section(para('서명 문서')));
  p['META-INF/documentsignatures.xml'] = '<signatures/>';
  const d = read(fromParts(p));
  assert.deepEqual(texts(d), ['서명 문서']);
  assert.equal(canReplace(d.paragraphs[0],0,2), false);
  assert.throws(()=>patch(d,[{para:0,from:0,to:2,text:'수정'}]));
});

const example = () => makeParts(section(para('사업 목표')));
const malformedCases = [
  ['잘린 UTF-8', p => { p[partName]=Buffer.concat([Buffer.from('<doc>'),Buffer.from([0xc1]),Buffer.from('</doc>')]); }, 'HWPX_INVALID'],
  ['작성 선언과 인코딩 불일치', p => { p[partName]='<?xml version="1.0" encoding="EUC-KR"?>'+p[partName]; }, 'HWPX_INVALID'],
  ['DTD는 확장 없이 차단', p => { p[partName]='<!DOCTYPE doc>'+p[partName]; }, 'HWPX_UNSAFE'],
  ['머리글 정의 파일의 잘못 닫힌 태그', p => { p['Contents/header.xml']='<a></b>'; }, 'HWPX_INVALID'],
  ['선언되지 않은 XML 엔티티', p => { p[partName]=p[partName].replace('사업 목표','&unknown;'); }, 'HWPX_INVALID'],
  ['상위 경로가 붙은 항목명', p => { p['../placeholder']=''; }, 'HWPX_UNSAFE'],
  ['Windows 절대 경로 꼴의 항목명', p => { p['Z:/placeholder']=''; }, 'HWPX_UNSAFE'],
  ['대소문자만 다른 항목명', p => { p['contents/section0.xml']=p[partName]; }, 'HWPX_UNSAFE'],
  ['본문이 없는 spine', p => { p['Contents/content.hpf']=manifest(['Contents/absent.xml']); }, 'HWPX_INVALID'],
  ['OPF의 폴더 탈출 참조', p => { p['Contents/content.hpf']=manifest(['../section0.xml']); }, 'HWPX_UNSAFE'],
  ['ODF 암호화 표시', p => { p['META-INF/manifest.xml']='<m:manifest xmlns:m="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><m:encryption-data/></m:manifest>'; }, 'HWPX_ENCRYPTED'],
  ['잘못된 섹션 네임스페이스', p => { p[partName]='<section/>'; }, 'HWPX_INVALID'],
  ['안전 깊이 제한', p => { p[partName]=section('<hp:run>'.repeat(100)+'</hp:run>'.repeat(100)); }, 'HWPX_UNSAFE'],
  ['음수 병합 크기', p => { p[partName]=section('<hp:p><hp:run>'+complex.replace('rowSpan="2"','rowSpan="-2"')+'</hp:run></hp:p>'); }, 'HWPX_INVALID']
];
for (const [name, edit, code] of malformedCases) test(name, () => {
  const p = example(); edit(p);
  assert.throws(()=>read(fromParts(p)), {code});
});

test('암호화된 본문과 패키지 색인은 XML 손상보다 HWPX_ENCRYPTED를 먼저 반환한다', () => {
  const manifestPath = 'META-INF/manifest.xml';
  const ns = 'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0';
  const parts = makeParts(section(para('지원사업 신청서')));
  parts[manifestPath] = `<m:manifest xmlns:m="${ns}"><m:file-entry m:full-path="${partName}"/></m:manifest>`;
  assert.equal(read(fromParts(parts)).paragraphs[0].text,'지원사업 신청서');
  const opaque = Buffer.from([0x80,0x91,0xa2,0xb3]);
  for (const protectedPart of [partName,'Contents/content.hpf']) {
    const input = {...parts,[protectedPart]:opaque};
    assert.throws(()=>read(fromParts(input)),{code:'HWPX_INVALID'});
    input[manifestPath] = `<m:manifest xmlns:m="${ns}"><m:file-entry m:full-path="${protectedPart}"><m:encryption-data/></m:file-entry></m:manifest>`;
    assert.throws(()=>read(fromParts(input)),{code:'HWPX_ENCRYPTED'});
  }
});

test('큰 메모리를 할당하지 않고 압축 폭탄 크기 상한을 확인한다', () => {
  const b = makeHwpx(['작은 표본']);
  const dir = b.readUInt32LE(b.length-22+16);
  b.writeUInt32LE(24*1024*1024+1, dir+24);
  assert.throws(()=>read(b),{code:'HWPX_UNSAFE'});
});
test('정확히 20만 자는 읽고, 읽기와 수정본 재열기 모두 한 글자 초과를 구분한다', () => {
  const d = read(makeHwpx(['가'.repeat(199999),'끝']));
  assert.equal(d.paragraphs[0].text.length,199999);
  assert.throws(()=>patch(d,[{para:1,from:0,to:1,text:'끝남'}]),{code:'PLAN_TOO_LONG'});
  assert.throws(()=>read(makeHwpx(['가'.repeat(200000),'끝'])),{code:'PLAN_TOO_LONG'});
});
test('입력 바이트 제한은 큰 ZIP의 파싱 전에 적용한다', () => {
  assert.throws(()=>read(Buffer.alloc(10*1024*1024+1)),{code:'TOO_BIG'});
});
test('선언보다 실제 압축 결과가 길면 제한된 해제 단계에서 거절한다', () => {
  const b = makeHwpx(['짧은 표본']);
  let pos = b.readUInt32LE(b.length-22+16);
  pos += 46 + b.readUInt16LE(pos+28);
  const local = b.readUInt32LE(pos+42);
  b.writeUInt32LE(4,pos+24); b.writeUInt32LE(4,local+22);
  assert.throws(()=>read(b),{code:'HWPX_INVALID'});
});
test('서로 다른 로컬·중앙 헤더 이름과 CRC 오류를 각각 판별한다', () => {
  const a = makeHwpx(['안전']);
  a[30] ^= 1;
  assert.throws(()=>read(a),{code:'HWPX_INVALID'});
  const b = makeHwpx(['안전']);
  const dir = b.readUInt32LE(b.length-22+16);
  b.writeUInt32LE(0,14); b.writeUInt32LE(0,dir+16);
  assert.throws(()=>read(b),{code:'HWPX_INVALID'});
});
test('ZIP 암호 플래그가 있으면 형식과 다른 안내를 한다', () => {
  const b = makeHwpx(['암호 표식']);
  const dir = b.readUInt32LE(b.length-22+16);
  b.writeUInt16LE(1,dir+8);
  assert.throws(()=>read(b),{code:'HWPX_ENCRYPTED'});
});
