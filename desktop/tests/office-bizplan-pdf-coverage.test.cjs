'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { line, makePdf } = require('./fixtures/bizplan-pdf.cjs');

const text = '시제품 검증을 마쳤습니다.';
const raster = (width, x = 0) => `q ${width} 0 0 800 ${x} 0 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q`;
const cover = 'q 1 g 0 0 600 800 re f Q';
const halves = [raster(300), raster(300, 300)];
const splitCover = ['q 1 g 0 0 291 800 re f Q','q 1 g 291 0 309 800 re f Q'];
const drawText = (value,x,y) => 'BT /F 11 Tf 1 0 0 1 '+x+' '+y+' Tm <'+
  Buffer.from(value,'utf16le').swap16().toString('hex')+'> Tj ET';

// Register a graphics state or a real, initially hidden layer with a PDF incremental update.
function withOverlayResource(pdf, state) {
  const source = pdf.toString('latin1');
  const [, id, page] = /([0-9]+) 0 obj\n(<< \/Type \/Page\b[^\n]+)\nendobj/.exec(source);
  const [, previous] = /startxref\n(\d+)\n%%EOF\n$/.exec(source);
  const [, size] = /trailer\n<< \/Size (\d+)/.exec(source);
  const layer = state === 'hidden layer';
  const resources = layer ? `/Properties << /Overlay ${size} 0 R >>` : `/ExtGState << /Overlay << ${state} >> >>`;
  const revised = [];
  if (layer) {
    const [,catalog] = /1 0 obj\n(<< \/Type \/Catalog\b[^\n]+)\nendobj/.exec(source);
    const properties = `/OCProperties << /OCGs [${size} 0 R] /D << /OFF [${size} 0 R] /Order [${size} 0 R] >> >>`;
    revised.push([1,catalog.replace('/Type /Catalog','/Type /Catalog '+properties)]);
  }
  revised.push([id,page.replace('/Resources <<','/Resources << '+resources)]);
  if (layer) revised.push([size,'<< /Type /OCG /Name (Hidden overlay) >>']);
  const parts = [pdf], entries = [];
  let offset = pdf.length;
  for (const [number,body] of revised) {
    entries.push(`${number} 1\n${String(offset).padStart(10,'0')} 00000 n \n`);
    const object = Buffer.from(`${number} 0 obj\n${body}\nendobj\n`,'latin1');
    parts.push(object);
    offset += object.length;
  }
  parts.push(Buffer.from(`xref\n${entries.join('')}trailer\n<< /Root 1 0 R /Size ${Number(size)+Number(layer)} /Prev ${previous} >>\nstartxref\n${offset}\n%%EOF\n`));
  return Buffer.concat(parts);
}

const cases = [
  ['두 이미지를 흰 사각형으로 덮으면 텍스트만 읽는다', [...halves, cover], false],
  ['큰 이미지 한 장을 덮으면 텍스트만 읽는다', [raster(600), cover], false],
  ['화면을 나누어 칠한 두 사각형이 이전 그림 두 장 전체를 가린다', [...halves,...splitCover], false],
  ['흰 사각형 여러 개로 쪽의 5%만 그림이 남으면 실제 글에 스캔 경고를 붙이지 않는다',
    [...halves,'q 1 g 0 0 300 800 re f Q','q 1 g 300 0 270 800 re f Q'],false],
  ['떨어져 있는 그림 두 장만 각각 가려도 중간의 빈 여백을 그림으로 세지 않는다',
    [raster(180),raster(180,420),'q 1 g 0 0 180 800 re f Q','q 1 g 420 0 180 800 re f Q'], false],
  ['Artifact로 표시한 흰 사각형도 그림 전체를 덮는다', [...halves, '/Artifact BMC '+cover+' EMC'], false],
  ['MCID를 할당한 Figure의 흰 사각형도 그림 전체를 덮는다', [...halves, '/Figure << /MCID 0 >> BDC '+cover+' EMC'], false],
  ['꺼진 선택 레이어에 중첩된 Artifact의 흰 사각형은 그림을 지우지 않는다',
    [...halves, '/OC /Overlay BDC /Artifact BMC '+cover+' EMC EMC'], true, 'hidden layer'],
  ['선택 레이어를 닫은 뒤 구조 태그 안에 그린 사각형은 그림을 덮는다',
    [...halves, '/Artifact BMC /OC /Overlay BDC 0 0 m 10 10 l S EMC '+cover+' EMC'], false, 'hidden layer'],
  ['그림의 영역만 정확히 덮은 흰 사각형도 인정한다', [raster(360, 100), 'q 1 g 100 0 360 800 re f Q'], false],
  ['흰 배경 뒤에 새로 그린 사진은 보존한다', [raster(600), cover, raster(480)], true],
  ['일부 이미지만 덮은 경우 경고를 보존한다', [...halves, 'q 1 g 0 0 100 800 re f Q'], true],
  ['빈 사각 윤곽은 이미지를 가리지 않는다', [...halves, 'q 1 G 0 0 600 800 re S Q'], true],
  ['삼각 클립 안에서 칠한 사각형은 이미지를 완전히 가리지 않는다',
    [...halves, 'q 0 0 m 600 0 l 0 800 l h W n 1 g 0 0 600 800 re f Q'], true],
  ['반투명 흰 사각형은 이미지를 가리지 않는다', [...halves, 'q /Overlay gs 1 g 0 0 600 800 re f Q'], true, '/ca 0.35'],
  ['Multiply 합성으로 칠한 흰 사각형은 이미지를 가리지 않는다',
    [...halves, 'q /Overlay gs 1 g 0 0 600 800 re f Q'], true, '/BM /Multiply'],
];
for (const [name, underlay, shouldWarn, state] of cases) {
  test(name, async () => {
    let pdf = makePdf([[line(text, 40, 410)]], {underlay});
    if (state) pdf = withOverlayResource(pdf, state);
    const document = await pdfDocument(pdf);
    assert.deepEqual(document.paragraphs.map(p => p.text), [text]);
    assert.deepEqual(document.warnings || [], shouldWarn ? [{code:'PDF_PARTIAL_TEXT', pages:[1]}] : []);
  });
}

for (const [label,drawing] of [['한 번', [cover]], ['두 번으로 나누어', splitCover]]) {
  test('그림과 OCR 제목을 먼저 그린 뒤 지면을 '+label+' 덮으면 스캔으로 안내한다',async()=>{
    const pdf=makePdf([[line('사업계획서',180,420)]],{underlay:halves,drawing});
    await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
  });
}

test('흰 도형을 그린 뒤 인쇄한 실제 표제는 보존한다',async()=>{
  const doc=await pdfDocument(makePdf([[line('사업계획서',180,420)]],{underlay:[...halves,...splitCover]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['사업계획서']);
  assert.deepEqual(doc.warnings,[]);
});

test('먼저 그린 설명이 흰 사각형 밖에 있으면 그림만 가린다',async()=>{
  const pdf=makePdf([[line(text,35,420)]],
    {underlay:[raster(300,300)],drawing:['q 1 g 300 0 300 800 re f Q']});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[text]);
  assert.deepEqual(doc.warnings,[]);
});

test('왼쪽 제목과 오른쪽 쪽번호를 차례로 쓰고 각각 덮은 페이지는 스캔으로 안내한다',async()=>{
  const drawing=[splitCover[0],drawText('쪽 7',420,45),splitCover[1]];
  const pdf=makePdf([[line('사업계획서',40,420)]],{underlay:halves,drawing});
  await assert.rejects(pdfDocument(pdf),{code:'PDF_SCANNED'});
});

const pdfString=value=>'<'+Buffer.from(value,'utf16le').swap16().toString('hex')+'>';
const titleParts=[pdfString('사업'),pdfString('계획서')];
const folioText=pdfString('쪽 7');
const positionVariants=[
  ['Word식 Td와 TJ','40 420 Td ['+titleParts.join(' -10 ')+'] TJ','420 45 Td ['+folioText+'] TJ'],
  ['TD와 T*','40 430 TD 10 TL T* '+titleParts[0]+' Tj '+titleParts[1]+' Tj','420 55 TD 10 TL T* '+folioText+' Tj'],
  ['작은따옴표와 큰따옴표','40 430 Td 10 TL '+pdfString('사업계획서')+" '",
    '420 55 Td 10 TL 0 0 '+folioText+' "'],
  ['한 Tm 다음의 여러 Tj','1 0 0 1 40 420 Tm '+titleParts.join(' Tj ')+' Tj',
    '1 0 0 1 420 45 Tm '+pdfString('쪽')+' Tj '+pdfString(' 7')+' Tj'],
];
const textObject=ops=>'BT /F 11 Tf '+ops+' ET';
for (const [name,titleOp,folioOp] of positionVariants) {
  test(name+'로 쓰고 번갈아 덮은 제목과 쪽번호는 보이는 본문에서 제외한다',async()=>{
    const drawing=[textObject(titleOp),splitCover[0],textObject(folioOp),splitCover[1]];
    await assert.rejects(pdfDocument(makePdf([[]],{underlay:halves,drawing})),{code:'PDF_SCANNED'});
    drawing.push(textObject('50 420 Td ['+titleParts.join(' 0 ')+'] TJ'));
    const visible=await pdfDocument(makePdf([[]],{underlay:halves,drawing}));
    assert.deepEqual(visible.paragraphs.map(p=>p.text),['사업계획서']);
    assert.deepEqual(visible.warnings,[]);
  });
}

test('Td로 그린 스캔 표제와 멀리 있는 쪽번호 사이의 작은 가림은 제목을 본문으로 승격하지 않는다',async()=>{
  const drawing=[textObject('40 420 Td ['+titleParts.join(' 0 ')+'] TJ'),
    textObject('420 45 Td '+folioText+' Tj'),'q 1 g 330 200 18 20 re f Q'];
  await assert.rejects(pdfDocument(makePdf([[]],{underlay:halves,drawing})),{code:'PDF_SCANNED'});
});

test('한 추출 단어의 두 글자가 가림 앞뒤로 나뉘면 나중에 그린 글을 숨기지 않는다',async()=>{
  const drawing=[textObject('40 420 Td '+pdfString('전')+' Tj'),cover,
    textObject('51 420 Td '+pdfString('략')+' Tj')];
  const doc=await pdfDocument(makePdf([[]],{underlay:halves,drawing}));
  assert.equal(doc.paragraphs.map(p=>p.text).join(''),'전략');
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('왼쪽 흰 칠 이후 새로 쓴 실제 문장과 오른쪽 흰 칠 바깥의 문장을 함께 보존한다',async()=>{
  const first='지역 사업 일정을 확인했습니다.',second='협약 내용을 함께 점검했습니다.';
  const drawing=[splitCover[0],drawText(first,40,450),drawText('쪽 7',420,45),splitCover[1],drawText(second,320,410)];
  const pdf=makePdf([[line('사업계획서',40,420)]],{underlay:halves,drawing});
  const doc=await pdfDocument(pdf);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[first,second]);
  assert.deepEqual(doc.warnings,[]);
});

test('가림 뒤 새로 그린 두 셀의 문단과 열 좌표는 보이는 줄에서 다시 얻는다',async()=>{
  const drawing=[splitCover[0],drawText('쪽 7',420,45),splitCover[1],drawText('확인',40,410),drawText('완료',340,410)];
  const doc=await pdfDocument(makePdf([[line('사업계획서',40,420)]],{underlay:halves,drawing}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['확인\t완료']);
  assert.deepEqual(doc.paragraphs[0].pdfRow,{page:1,y:-410,cells:[{x:40,text:'확인'},{x:340,text:'완료'}]});
  assert.deepEqual(doc.warnings,[]);
});

test('하나로 추출된 글의 일부만 가린 경우 원문과 확인 경고를 남긴다',async()=>{
  const pieces='BT /F 11 Tf 1 0 0 1 280 410 Tm <C804> Tj <B7B5> Tj ET';
  const doc=await pdfDocument(makePdf([[]],{underlay:[raster(180)],drawing:[
    pieces,'q 1 g 0 0 291 800 re f Q',
  ]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),['전략']);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});

test('그림과 글만 정확히 덮인 쪽은 다른 쪽의 본문에 가려진 글을 섞지 않는다',async()=>{
  const box='q 1 g 25 20 550 750 re f Q';
  const image='q 550 0 0 750 25 20 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q';
  const after='검토를 마친 실제 설명입니다.';
  const doc=await pdfDocument(makePdf([[line('사업계획서',180,420)],[line(after,40,785)]],
    {underlay:i=>i===0?[image]:[],drawing:[box]}));
  assert.deepEqual(doc.paragraphs.map(p=>p.text),[after]);
  assert.deepEqual(doc.warnings,[{code:'PDF_PARTIAL_TEXT',pages:[1]}]);
});
