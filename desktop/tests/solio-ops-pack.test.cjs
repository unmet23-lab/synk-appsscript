'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {schemas, guide, build} = require('../src/solio-ops-pack.cjs');
const {newZip, readZip, crc32} = require('../src/office-ooxml.cjs');
const {Readable} = require('node:stream');
const {createDeflate} = require('node:zlib');
const {buildDocx} = require('../src/office-bizplan-docx.cjs');
const {workbook} = require('../src/solio-ops-pack-excel.cjs');
const {readBankWorkbook} = require('../src/card-statement-xlsx.cjs');
const {koreanPlan} = require('./fixtures/bizplan-pdf.cjs');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const file = (name,bytes) => ({name,bytes:Buffer.from(bytes)});
const ctx = (tables,files=[]) => ({today:'2026-12-14',month:'2026-12',state:{},tables,files});
const delivery = (extra={}) => ({건번호:'A-01',고객:'가상 상점',약속파일:'안내.md',최종파일:'3판.md',원본파일:'',
  참조파일:'',사용안내:'',정산안내:'',공유주소:'',공유확인:'',...extra});
const source = (name,bytes) => file('납품/A-01/' + name,bytes);
const get = async (data,kind='delivery') => (await build(data)).find(r=>r.kind===kind);
const approve = async data => {
  const card = await get(data);
  assert.equal(card.make, undefined);
  assert.equal(card.draft, undefined);
  const choice = card.choices.find(c=>c.id==='approve');
  data.state[choice.key] = choice.value;
  return get(data);
};

test('양식, 미연결, 빈 표를 구별하고 빈 결과를 만들지 않는다', async()=>{
  assert.deepEqual(Object.keys(schemas),['납품','카드거래','영수증']);
  for (const name of Object.keys(schemas)) assert.ok(guide[name]);
  for (const card of await build(ctx({}))) {
    assert.ok(card.blocked);
    assert.match(card.title + card.detail,/연결/);
    assert.match(card.detail,/사업자료\.xlsx/);
    assert.equal(card.make,undefined);
  }
  for (const card of await build(ctx({납품:[],카드거래:[],영수증:[]}))) assert.ok(card.blocked);
});

test('두 고객의 동명 자료, 명시한 원본과 미등록 파일을 분리하고 ZIP을 다시 연다', async()=>{
  const rows = [
    delivery({원본파일:'내부.txt',참조파일:'그림/표지.png',사용안내:'안내부터 읽어 주세요.',정산안내:'정산일은 15일입니다.'}),
    delivery({약속파일:'그림/표지.png',최종파일:'표지.png',원본파일:'내부.txt'}),
    delivery({건번호:'B-01',고객:'별도 업체'}),
  ];
  const files = [source('3판.md','[표지](그림/표지.png)'),source('표지.png',png),source('미확정.md','다른 고객 초안'),
    file('원본/A-01/내부.txt','사내 메모'),file('납품/B-01/3판.md','타사 계약'),file('원본/B-01/비밀.txt','타사 자료')];
  const data = ctx({납품:rows},files);
  const approved = await approve(data);
  assert.equal((await build(data)).filter(c=>c.kind==='delivery' && c.make).length,1);
  const outputs = await approved.make();
  const bytes = outputs.find(o=>o.name.startsWith('고객전달/') && o.name.endsWith('.zip')).bytes;
  const zip = readZip(bytes);
  assert.deepEqual(zip.names(),['안내.md','그림/표지.png']);
  let central = bytes.readUInt32LE(bytes.length-6);
  for (const name of zip.names()) {
    assert.equal(bytes.readUInt32LE(central),0x02014b50);
    const local = bytes.readUInt32LE(central+42), len = bytes.readUInt16LE(central+28);
    assert.ok(bytes.readUInt16LE(central+8) & 0x0800);
    assert.ok(bytes.readUInt16LE(local+6) & 0x0800);
    assert.equal(bytes.toString('utf8',central+46,central+46+len),name);
    central += 46 + len + bytes.readUInt16LE(central+30) + bytes.readUInt16LE(central+32);
  }
  assert.deepEqual(zip.read('안내.md'),files[0].bytes);
  assert.deepEqual(zip.read('그림/표지.png'),png);
  const backup = readZip(outputs.find(o=>o.name.startsWith('개인보관/')).bytes);
  assert.deepEqual(backup.names(),['원본/내부.txt']);
  assert.equal(backup.text('원본/내부.txt'),'사내 메모');
  assert.match(outputs.find(o=>o.name.endsWith('사용안내.txt')).bytes,/안내부터/);
  assert.match(outputs.find(o=>o.name.endsWith('전달메일.txt')).bytes,/A-01-납품.zip/);
  assert.match(outputs.find(o=>o.name.endsWith('정산안내.txt')).bytes,/15일/);
  assert.ok(!approved.draft.includes('내부.txt'));
  assert.ok(!approved.draft.includes('타사'));
  assert.equal(approved.choices[0].value,null);
});

test('이름과 바이트 길이가 같은 파일 교체, 원본 변경 및 고객 수정은 재확인한다', async()=>{
  const row = delivery({원본파일:'원본.txt'});
  const data = ctx({납품:[row]},[source('3판.md','head'), file('원본/A-01/원본.txt','memo')]);
  const approved = await approve(data);
  data.files[0].bytes.write('edit');
  assert.equal((await get(data)).make,undefined);
  await assert.rejects(approved.make());
  data.files[0].bytes.write('head');
  data.files[1].bytes.write('edit');
  assert.equal((await get(data)).make,undefined);
  data.files[1].bytes.write('memo');
  row.고객 = '다른 고객';
  assert.equal((await get(data)).make,undefined);
});

test('직접 확인한 공유주소만 고객 문안에 쓴다', async()=>{
  const url = 'https://example.org/deliver/01';
  const row = delivery({공유주소:url});
  const data = ctx({납품:[row]},[source('3판.md','정상')]);
  assert.doesNotMatch((await get(data)).detail,/example\.org/);
  row.공유확인 = '예';
  const outputs = await (await approve(data)).make();
  assert.ok(outputs.find(o=>o.name.endsWith('전달메일.txt')).bytes.includes(url));
  row.공유주소 = 'http://example.org/';
  assert.ok((await get(data)).blocked);
});

test('누락, 중복, 고객 혼합, 경로 오류, 참조 누락에 승인을 주지 않는다', async()=>{
  const first = source('3판.md','정상');
  for (const [rows,files,pattern] of [
    [[delivery()],[],/찾지/],
    [[delivery({원본파일:'부재.txt'})],[first],/원본/],
    [[delivery()],[source('3판.md','')],/비어/],
    [[delivery()],[first,source('3판.MD','대소문자')],/겹치/],
    [[delivery(),delivery({고객:'다른 고객'})],[first],/고객/],
    [[delivery(),delivery({약속파일:'안내.MD'})],[first],/중복/],
    [[delivery(),delivery({약속파일:'다른.md',최종파일:'다른.md'})],[first,source('다른.md','정상')],/내용이 중복/],
    [[delivery({최종파일:'../B/자료.md'})],[first],/경로/],
    [[delivery({약속파일:'CON.md'})],[first],/경로/],
    [[delivery({약속파일:'자료\\새.md'})],[first],/경로/],
    [[delivery({약속파일:'파일.png'})],[first],/확장자/],
    [[delivery({참조파일:'사진.png'})],[first,source('사진.png',png)],/참조/],
    [[delivery()],[source('3판.md','[자세히](%ED%8F%AC%EC%8A%A4%ED%84%B0.pdf)')],/포스터.pdf/],
  ]) {
    const card = await get(ctx({납품:rows}, files));
    assert.ok(card.blocked);
    assert.match(card.detail,pattern);
    assert.ok(!card.choices && !card.make);
  }
});

test('부서명과 설명용 경로는 파일로 오인하지 않고 문구 의심은 확인 후 납품할 수 있다',async()=>{
  const body = '참조: 마케팅팀\n첨부: 견적서 1부.\n예시 href="/pricing"';
  const good = ctx({납품:[delivery()]},[source('3판.md',body)]);
  assert.ok((await approve(good)).make);
  for (const phrase of ['TBD','감사함니다.','{{고객}}님','[이름]','참조: 가격표.pdf']) {
    const data = ctx({납품:[delivery()]},[source('3판.md',body + '\n' + phrase)]);
    const review = await get(data);
    assert.ok(!review.blocked && !review.make && !review.draft);
    const choice = review.choices[0];
    assert.equal(choice.id,'review');
    data.state[choice.key] = choice.value;
    const approved = await approve(data);
    const outputs = await approved.make();
    assert.equal(readZip(outputs[0].bytes).text('안내.md'),body + '\n' + phrase);
    data.files[0] = source('3판.md','{{새 문구}}');
    assert.equal((await get(data)).choices[0].id,'review');
  }
});

test('PNG, PDF와 문서에서 잘린 파일 및 내부 그림 참조 누락을 막는다', async()=>{
  const docx = buildDocx([{name:'납품 안내',body:['최종 문서입니다.']}]).buf;
  const invalid = Buffer.from(png);
  invalid[45] ^= 1;
  for (const [format,bytes] of [['png',png],['pdf',koreanPlan()],['docx',docx]]) {
    const dest = '확인.' + format;
    const data = ctx({납품:[delivery({약속파일:dest,최종파일:dest})]},[source(dest,bytes)]);
    const outputs = await (await approve(data)).make();
    assert.deepEqual(readZip(outputs[0].bytes).read(dest),bytes);
    data.files[0].bytes = bytes.subarray(0,bytes.length-12);
    assert.ok((await get(data)).blocked);
  }
  const valid = readZip(docx);
  const dangling = newZip(valid.names().map(name=>[name,name==='word/_rels/document.xml.rels'
    ? '<Relationships><Relationship Target="media/lost.png"/></Relationships>' : valid.read(name)]));
  for (const [name,bytes] of [['표지.png',invalid],['표지.jpg',png],['문서.docx',dangling],['압축.zip',docx],['자료.mp4',Buffer.from('invalid movie')]]) {
    const data = ctx({납품:[delivery({약속파일:name,최종파일:name})]},[source(name,bytes)]);
    assert.ok((await get(data)).blocked,name);
  }
});

test('Word와 Excel 내부 북마크와 전화 링크를 허용하고 사라진 미디어와 로컬 링크는 계속 차단한다',async()=>{
  const docs = [
    ['자료.docx',buildDocx([{name:'안내',body:['이용 방법']}]).buf,'word/_rels/document.xml.rels'],
    ['자료.xlsx',workbook([['내역',[20],[['연락처'],['담당자']]]]),'xl/worksheets/_rels/sheet1.xml.rels'],
  ];
  for (const [name,bytes,part] of docs) {
    const existing=readZip(bytes);
    const prepare = async (target,external,type='hyperlink')=>{
      const rels = existing.has(part) ? existing.text(part) :
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
      const link = '<Relationship Id="rIdTest" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' +
        type + '" Target="' + target + '"' + (external?' TargetMode="External"':'') + '/>';
      const parts = existing.names().filter(k=>k!==part).map(k=>[k,existing.read(k)]);
      const changed = newZip([...parts,[part,rels.replace('</Relationships>',link+'</Relationships>')]]);
      return get(ctx({납품:[delivery({약속파일:name,최종파일:name})]},[source(name,changed)]));
    };
    for (const [target,external] of [['tel:+821000000000',true],['#내역!A1',false],['#Bookmark',true]]) {
      assert.equal((await prepare(target,external)).choices[0].id,'approve');
    }
    assert.ok((await prepare('file:///private.txt',true)).blocked);
    assert.ok((await prepare('#없는그림',false,'image')).blocked);
  }
});

const charge = (거래번호,extra={}) => ({거래번호,날짜:'2026-12-04',가맹점:'가상 상점',금액:'12500',통화:'KRW',...extra});
const tax = (카드거래,영수증,files) => get(ctx({카드거래,영수증},files),'tax');
const receipt = (r,파일,extra={}) => ({...r,파일,...extra});
const proof = (name,bytes=name) => file('증빙/' + name,bytes);

test('월별 Excel과 증빙 ZIP을 다시 열어 원화, 환불, 외화, 이름과 숫자, 통화별 합계를 확인한다', async()=>{
  const rows = [charge('00012',{가맹점:'=2+3 & <샘플>'}),charge('R1',{금액:'-2,500'}),
    charge('X',{금액:'0.10',통화:'USD'}),charge('Y',{금액:'0.20',통화:'USD'}),charge('다른달',{날짜:'2026-11-30'})];
  const receipts = rows.map((r,i)=>receipt(r,i + '.txt'));
  receipts[0].거래번호 = '';
  receipts[1].금액 = '-2500';
  const files = [...receipts.map(r=>proof(r.파일)),proof('미등록.txt')];
  const card = await tax(rows,receipts,files);
  assert.match(card.detail,/목록에 없는 증빙 파일 1개/);
  const [book,archive] = await card.make();
  const zip = readZip(archive.bytes);
  assert.deepEqual(zip.names(),['KRW/0.txt','KRW/1.txt','USD/2.txt','USD/3.txt']);
  for (const name of zip.names()) assert.equal(zip.text(name),name.slice(4));
  const xlsx = readZip(book.bytes);
  for (const name of xlsx.names()) assert.doesNotMatch(xlsx.text(name),/<f[ >]/);
  const [summary,krw,foreign,open,duplicates] = readBankWorkbook(book.bytes);
  assert.deepEqual(summary.slice(1,3).map(row=>row.slice(1,4)),[['KRW','2','10000'],['USD','2','0.3']]);
  assert.deepEqual(krw[1].slice(0,6),['00012','2026-12-04','=2+3 & <샘플>','KRW','12500','KRW/0.txt']);
  assert.equal(krw[2][4],'-2500');
  assert.equal(foreign[2][4],'0.2');
  assert.deepEqual([open.length,duplicates.length],[1,1]);
  assert.doesNotMatch(JSON.stringify([summary,krw,foreign,open,duplicates]),/다른달|미등록/);
});

test('번호가 없는 영수증은 정확히 한 쌍만 대조하고 다른 거래번호 또는 불일치는 배제한다', async()=>{
  const a = charge('A'), b = charge('B');
  const files = [proof('1.txt'),proof('2.txt')];
  const byFields = receipt(a,'1.txt',{거래번호:''});
  assert.equal((await (await tax([a],[byFields],files)).make()).length,2);
  assert.equal((await (await tax([a,b],[receipt(a,'1.txt'),receipt(b,'2.txt')],files)).make()).length,2);
  for (const [cards,receipts] of [
    [[a,b],[byFields]], [[a,charge('')],[byFields]], [[a],[byFields,receipt(a,'2.txt',{거래번호:''})]],
    [[a],[receipt(b,'1.txt')]], [[a],[receipt(a,'1.txt',{금액:'99'}),byFields]],
    [[a],[receipt(a,'1.txt',{통화:'USD'})]], [[a],[receipt(a,'1.txt',{가맹점:'다른 상점'})]],
    [[a],[receipt(a,'1.txt',{날짜:'2026-11-30'})]],
  ]) {
    const outputs = await (await tax(cards,receipts,files)).make();
    assert.equal(outputs.length,1);
    const [,krw,foreign] = readBankWorkbook(outputs[0].bytes);
    assert.equal(krw.length+foreign.length,2);
  }
});

test('거래번호의 영문 대소문자와 전각 차이는 통일하고 금액이 어긋나면 번호 없는 영수증으로 대신하지 않는다',async()=>{
  const card = charge('Ｔ１０１');
  const linked = receipt(card,'번호.txt',{거래번호:'t101'});
  const other = receipt(card,'기타.txt',{거래번호:''});
  const files = [proof('번호.txt'),proof('기타.txt')];
  const ok = await tax([card],[linked],files);
  const [excel,zip] = await ok.make();
  assert.deepEqual(readZip(zip.bytes).names(),['KRW/번호.txt']);
  assert.equal(readBankWorkbook(excel.bytes)[1][1][0],'Ｔ１０１');
  const [mixed,confirmed] = await (await tax([card],[other,linked],files)).make();
  assert.deepEqual(readZip(confirmed.bytes).names(),['KRW/번호.txt']);
  assert.equal(readBankWorkbook(mixed.bytes)[4].length,2);
  const [,both] = await (await tax([card,charge('T102')],[linked,other],files)).make();
  assert.deepEqual(readZip(both.bytes).names().sort(),['KRW/기타.txt','KRW/번호.txt']);
  const mismatch = await tax([card],[{...linked,금액:'9500'},other],files);
  const result = await mismatch.make();
  assert.equal(result.length,1);
  const [,,,pending] = readBankWorkbook(result[0].bytes);
  assert.equal(pending.length,4);
  assert.match(pending[1].at(-1),/같은 거래번호/);
  const duplicate = await tax([card,charge('t101')],[linked],files);
  assert.equal((await duplicate.make()).length,1);
  assert.match(duplicate.detail,/거래번호 중복/);
});

test('거래번호 재사용, 다른 이름의 같은 증빙과 중복 경로는 미확인과 별도로 둔다', async()=>{
  const a = charge('A'), b = charge('B',{금액:'30'});
  for (const [cards,receipts] of [
    [[a,a],[receipt(a,'1.txt')]],
    [[a],[receipt(a,'1.txt'),receipt(a,'2.txt')]],
    [[a,b],[receipt(a,'1.txt'),receipt(b,'2.txt')]],
    [[a,b],[receipt(a,'1.txt'),receipt(b,'1.txt')]],
    [[a],[receipt(a,'1.txt'),receipt(b,'2.txt',{날짜:'2026-11-30'})]],
  ]) {
    const card = await tax([...cards,charge('분실',{금액:'3000'})],receipts,[proof('1.txt','복사'),proof('2.txt','복사')]);
    const outputs = await card.make();
    assert.equal(outputs.length,1);
    const [,,,open,duplicate] = readBankWorkbook(outputs[0].bytes);
    assert.equal(open.length,2);
    assert.equal(open[1][2],'분실');
    assert.ok(duplicate.length>=3);
  }
});

test('잘못된 날짜와 금액, 손상된 증빙, 누락과 폴더 이탈은 증빙 ZIP에 넣지 않는다', async()=>{
  const rows = [charge('A',{금액:'1.3'}),charge('B',{통화:'ZZZ'}),charge('C',{날짜:'2026-12-32'}),
    charge('D',{금액:'9007199254740993'}),charge('E',{금액:'0'}),charge('F',{금액:'2e3'}),
    charge('G',{금액:'80'}),charge('H',{금액:'90'}),charge('I',{금액:'99'}),charge('J',{금액:'110'})];
  const receipts = rows.map((r,i)=>receipt(r,['a.txt','b.txt','c.txt','d.txt','e.txt','f.txt','손상.png','../원본/A.txt','없음.txt','정상.png'][i]));
  const card = await tax(rows,receipts,[proof('손상.png','bad'),proof('정상.png',png),file('원본/A.txt','비공개')]);
  assert.match(card.detail,/날짜 오류 2행.*카드거래 4행, 영수증 4행/);
  const outputs = await card.make();
  assert.deepEqual(readZip(outputs[1].bytes).names(),['KRW/정상.png']);
  const [,, ,open] = readBankWorkbook(outputs[0].bytes);
  assert.match(JSON.stringify(open),/금액 또는 통화/);
  assert.match(JSON.stringify(open),/파일 경로/);
  assert.match(JSON.stringify(open),/손상/);
});

test('촬영 정보와 모션 포토가 붙은 JPEG 원본을 납품과 세무사 ZIP에 그대로 보존한다',async()=>{
  const image = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP7//2Q==','base64');
  const name='거래.jpg', card=charge('J1');
  for (const extra of ['', '\0\0\0', 'MotionPhoto_Data\0\0\0 ftypmp42\0\0Image_UTC_Data\0SEFT']) {
    const bytes = Buffer.concat([image,Buffer.from(extra)]);
    const data = ctx({납품:[delivery({약속파일:name,최종파일:name})]},[source(name,bytes)]);
    const order = await approve(data);
    assert.deepEqual(readZip((await order.make())[0].bytes).read(name),bytes);
    const checked = await tax([card],[receipt(card,name)],[proof(name,bytes)]);
    assert.deepEqual(readZip((await checked.make())[1].bytes).read('KRW/'+name),bytes);
  }
  const cut = image.subarray(0,-2);
  const thumbnail = Buffer.concat([cut.subarray(0,2),Buffer.from([255,225,0,4,255,217]),cut.subarray(2)]);
  for (const bytes of [cut,thumbnail]) {
    const blocked = await tax([card],[receipt(card,name)],[proof(name,bytes)]);
    assert.equal((await blocked.make()).length,1);
  }
});

test('128MiB를 넘게 풀리는 정상 RGBA 포스터는 통과하고 실제 행 길이가 다르면 거부한다',async()=>{
  const chunk = (tag,payload)=>{
    const data = Buffer.alloc(12+payload.length);
    data.writeUInt32BE(payload.length);
    data.write(tag,4);
    payload.copy(data,8);
    data.writeUInt32BE(crc32(data.subarray(4,-4)),data.length-4);
    return data;
  };
  const block = Buffer.alloc((8192*4+1)*64), compressed=[];
  const stream = Readable.from(Array(64).fill(block)).pipe(createDeflate({level:1}));
  for await (const piece of stream) compressed.push(piece);
  const idat = chunk('IDAT',Buffer.concat(compressed)), header=Buffer.alloc(13);
  header.writeUInt32BE(8192);
  header[8]=8;header[9]=6;
  for (const height of [4096,20]) {
    header.writeUInt32BE(height,4);
    const bytes = Buffer.concat([png.subarray(0,8),chunk('IHDR',header),idat,chunk('IEND',Buffer.alloc(0))]);
    const name='포스터.png';
    const result = await get(ctx({납품:[delivery({약속파일:name,최종파일:name})]},[source(name,bytes)]));
    assert.equal(!!result.blocked,height!==4096);
  }
});

function linearizedPdf() {
  // 고정 폭으로 길이와 주소를 채워 첫 페이지 표가 뒤의 주 표를 가리키게 한다.
  function write(offset={}) {
    const n = value=>String(value || 0).padStart(10,'0');
    let text='%PDF-1.5\n', pos={};
    const add = (id,body)=>{pos[id]=text.length;text+=body + '\n';};
    add(1,'1 0 obj\n<< /Linearized 1 /L ' + n(offset.end) + ' /H [' + n(offset[3]) + ' ' +
      n(offset[4]-offset[3]) + '] /O 4 /E ' + n(offset[5]) + ' /N 1 /T ' + n(offset.main+9) + ' >>\nendobj');
    add('first','xref\n1 5\n' + [1,2,3,4,5].map(i=>n(offset[i]) + ' 00000 n \n').join('') +
      'trailer\n<< /Size 6 /Root 2 0 R /Prev ' + n(offset.main) + ' >>\nstartxref\n0\n%%EOF');
    add(2,'2 0 obj\n<< /Type /Catalog /Pages 5 0 R >>\nendobj');
    add(3,'3 0 obj\n<< /Length 60 /S 36 >>\nstream\n' + '\0'.repeat(60) + '\nendstream\nendobj');
    add(4,'4 0 obj\n<< /Type /Page /Parent 5 0 R /MediaBox [0 0 100 100] /Resources <<>> >>\nendobj');
    add(5,'5 0 obj\n<< /Type /Pages /Count 1 /Kids [4 0 R] >>\nendobj');
    add('main','xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 6 >>\nstartxref\n' + pos.first + '\n%%EOF');
    pos.end=text.length;
    return {text,pos};
  }
  return Buffer.from(write(write().pos).text);
}

test('선형화와 증분 저장 PDF는 startxref가 가리키는 표의 trailer만 확인한다',async()=>{
  const fast=linearizedPdf(), original=koreanPlan();
  const prev = /startxref\s+(\d+)/.exec(original.toString('latin1'))[1];
  const append = Buffer.from('xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 9 /Prev ' + prev +
    ' >>\nstartxref\n' + original.length + '\n%%EOF\n\0\0');
  const increment = Buffer.concat([original,append]);
  const name='문서.pdf';
  for (const bytes of [fast,increment]) {
    const data=ctx({납품:[delivery({약속파일:name,최종파일:name})]},[source(name,bytes)]);
    const final = await approve(data);
    assert.deepEqual(readZip((await final.make())[0].bytes).read(name),bytes);
  }
  const broken = Buffer.from(increment.toString('latin1').replace('/Prev ','/Gone '),'latin1');
  assert.ok((await get(ctx({납품:[delivery({약속파일:name,최종파일:name})]},[source(name,broken)]))).blocked);
});
