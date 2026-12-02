'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {deflateRawSync}=require('node:zlib');
const {crc32}=require('../src/office-ooxml.cjs');
const {hwpDocument}=require('../src/office-bizplan-hwp.cjs');
const {makeHwp,record,paragraph,control,tableSection}=require('./fixtures/bizplan-hwp.cjs');

const texts=buf=>hwpDocument(buf).paragraphs.map(p=>p.text);
const section=raw=>[['Section0',raw]];

test('HWP: 압축과 미니 스트림의 본문, 한국어 및 보조 평면 글자',()=>{
  assert.deepEqual(texts(makeHwp({paragraphs:['목표 🏢','지역 소상공인']})),['목표 🏢','지역 소상공인']);
});
test('HWP: 압축 안 한 본문과 빈 문단',()=>{
  assert.deepEqual(texts(makeHwp({paragraphs:['서론','','결론'],compressed:false})),['서론','','결론']);
});
test('HWP: 4KiB 섹터를 쓰는 OLE2 v4',()=>{
  assert.deepEqual(texts(makeHwp({sectorSize:4096,paragraphs:['신규 고객']})),['신규 고객']);
});
test('HWP: 옛 OLE2 v3에서 초기화하지 않은 스트림 길이 상위 DWORD',()=>{
  const f=makeHwp(),dir=(f.readUInt32LE(48)+1)*512;
  f.writeUInt32LE(0x12345678,dir+128+124);
  assert.deepEqual(texts(f),['한국어 사업계획서']);
});
test('HWP: 일반 FAT에 놓이는 긴 Section과 확장 레코드 길이',()=>{
  const body='검증 대상 한글 문장. '.repeat(410);
  assert.deepEqual(texts(makeHwp({paragraphs:[body],compressed:false})),[body]);
});
test('HWP: FAT가 109개를 넘어가는 일반 크기 파일의 외부 DIFAT',()=>{
  const append=[{type:2,parent:0,name:'PrvImage',data:Buffer.alloc(7*1024*1024)}];
  const f=makeHwp({append});
  assert.ok(f.readUInt32LE(44)>109);
  assert.equal(f.readUInt32LE(72),1);
  assert.deepEqual(texts(f),['한국어 사업계획서']);
});
test('HWP: 섹션이 디렉터리에서 역순이어도 0에서 10까지 번호순',()=>{
  const sections=Array.from({length:11},(_,i)=>['Section'+i,paragraph(String(i))]).reverse();
  assert.deepEqual(texts(makeHwp({sections})),Array.from({length:11},(_,i)=>String(i)));
});
test('HWP: 표가 있는 자리에 병합 셀을 한 번만 읽고 앞뒤 본문을 구분한다',()=>{
  const rows=hwpDocument(makeHwp({sections:section(tableSection())})).paragraphs;
  assert.deepEqual(rows.map(p=>[p.text,p.inTable]),[['비용 ',false],['항목',true],['단가',true],['총 30원',true],[' 확인',false]]);
});
test('HWP: 줄바꿈, 탭, 하이픈, 두 종류의 공백은 본문에 남는다',()=>{
  const run=Buffer.concat([Buffer.from('가','utf16le'),control(9,'abcd'),Buffer.from('나\n다\u0018라\u001e마\u001f바\r','utf16le')]);
  assert.deepEqual(texts(makeHwp({sections:section(paragraph(run))})),['가\t나\n다-라 마 바']);
});
function withTrailer(data){
  const trailer=Buffer.alloc(8);
  trailer.writeUInt32LE(crc32(data));
  trailer.writeUInt32LE(data.length,4);
  return Buffer.concat([deflateRawSync(data),trailer]);
}
test('HWP: 한컴이 붙이는 CRC32 및 원래 길이 꼬리',()=>{
  assert.deepEqual(texts(makeHwp({paragraphs:['서식'],encodeSection:withTrailer})),['서식']);
});
test('HWP: 미리보기와 스크립트가 있어도 BodyText만 반환한다',()=>{
  const append=[{type:2,parent:0,name:'PrvText',data:Buffer.from('별도 미리보기','utf16le')},
    {type:1,parent:0,name:'Scripts'},{type:2,parent:6,name:'DefaultJScript',data:Buffer.from('unused')}];
  assert.deepEqual(texts(makeHwp({append})),['한국어 사업계획서']);
});
test('HWP: 숨은 설명과 메모 안의 문단은 제외하고 보이는 본문을 잇는다',()=>{
  const run=Buffer.concat([Buffer.from('사업','utf16le'),control(15,'tmct'),Buffer.from('계획','utf16le')]);
  const raw=Buffer.concat([paragraph(run),record(71,1,Buffer.from('tmct')),paragraph('숨은 설명',2),
    record(93,0,Buffer.alloc(4)),paragraph('작성자 메모',1)]);
  assert.deepEqual(texts(makeHwp({sections:section(raw)})),['사업계획']);
});
test('HWP: 본문 글자 수의 경계',()=>{
  const f=makeHwp({paragraphs:['가나다라']});
  assert.equal(hwpDocument(f,{maxChars:4}).paragraphs[0].text,'가나다라');
  assert.throws(()=>hwpDocument(f,{maxChars:3}),{code:'PLAN_TOO_LONG'});
});

for(const [name,make,code] of [
  ['암호 플래그',()=>makeHwp({flags:2}),'HWP_ENCRYPTED'],
  ['인증서 암호',()=>makeHwp({flags:256}),'HWP_ENCRYPTED'],
  ['DRM',()=>makeHwp({flags:16}),'HWP_ENCRYPTED'],
  ['배포용 플래그',()=>makeHwp({flags:4}),'HWP_DISTRIBUTION'],
  ['ViewText 보관소',()=>makeHwp({bodyName:'ViewText'}),'HWP_DISTRIBUTION'],
  ['바이너리 형식 불일치',()=>Buffer.from('사업계획서'),'HWP_INVALID'],
  ['다른 OLE2 문서',()=>makeHwp({streamName:'NotHwp'}),'HWP_INVALID'],
  ['해석할 수 없는 HWP 판',()=>makeHwp({version:0x06000000}),'HWP_INVALID'],
  ['본문 저장소 누락',()=>makeHwp({bodyName:'Other'}),'HWP_INVALID'],
  ['섹션 번호 누락',()=>makeHwp({sections:[['Section1',paragraph('한 구역')]]}),'HWP_INVALID'],
  ['깨진 압축',()=>makeHwp({encodeSection:()=>Buffer.from([0])}),'HWP_INVALID'],
  ['압축 해제 뒤 CRC 불일치',()=>makeHwp({encodeSection:d=>{const b=withTrailer(d);b[b.length-8]^=1;return b;}}),'HWP_INVALID'],
  ['잘린 데이터 레코드',()=>makeHwp({sections:section(paragraph('한 줄').subarray(0,-1))}),'HWP_INVALID'],
  ['홀수 바이트 UTF-16',()=>makeHwp({sections:section(paragraph(Buffer.from([0x31])))}),'HWP_ENCODING'],
  ['짝 없는 UTF-16 대리 문자',()=>makeHwp({sections:section(paragraph(Buffer.from([0,0xd8])))}),'HWP_ENCODING'],
  ['끝이 잘린 탭',()=>makeHwp({sections:section(paragraph(Buffer.from([9,0])))}),'HWP_INVALID'],
  ['부모 없는 문단 텍스트',()=>makeHwp({sections:section(record(67,0,Buffer.from('가','utf16le')))}),'HWP_INVALID'],
  ['유효 범위 밖의 FAT 인덱스',()=>{const b=makeHwp();b.writeUInt32LE(1234,76);return b;},'HWP_INVALID'],
  ['같은 디렉터리 항목을 다시 가리킴',()=>{
    const b=makeHwp(),dir=(b.readUInt32LE(48)+1)*512,child=b.readUInt32LE(dir+76);
    b.writeUInt32LE(child,dir+child*128+68);
    return b;
  },'HWP_INVALID'],
  ['할당된 디렉터리 섹터의 중복 참조',()=>{
    const b=makeHwp(),dirId=b.readUInt32LE(48),fat=(b.readUInt32LE(76)+1)*512;
    b.writeUInt32LE(dirId,fat+dirId*4);
    return b;
  },'HWP_INVALID'],
  ['길이 필드가 잘린 확장 레코드',()=>{
    const h=Buffer.alloc(6);
    h.writeUInt32LE(0xfff00042);
    return makeHwp({sections:section(h)});
  },'HWP_INVALID'],
  ['파일 섹터가 중간에 끝남',()=>makeHwp().subarray(0,-1),'HWP_INVALID'],
]){
  test('HWP: '+name,()=>assert.throws(()=>hwpDocument(make()),{code}));
}
