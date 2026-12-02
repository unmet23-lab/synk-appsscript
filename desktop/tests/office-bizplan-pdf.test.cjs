'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pdfDocument } = require('../src/office-bizplan-pdf.cjs');
const { line, makePdf, koreanPlan } = require('./fixtures/bizplan-pdf.cjs');

const linesOf = async pdf => (await pdfDocument(pdf)).paragraphs.map(p => p.text);
const rejects = (pdf, code, options) => assert.rejects(pdfDocument(pdf, options), { code });

test('PDF에서 ToUnicode가 없는 한국어 CID 글꼴을 앱의 Adobe Korea1 표로 읽는다', async () => {
  assert.deepEqual(await linesOf(koreanPlan()), ['사업계획서', '지역 서점의 주문을 한곳에서 받습니다.']);
});

test('KSCms-UHC-H의 다중 바이트 한글을 로컬 표로 복원한다', async () => {
  // CP949, not Unicode; the stream contains no copy of the expected Korean string.
  const pdf = makePdf([[{ ...line('', 40, 500), bytes: 'bb e7 be f7 b0 e8 c8 b9 bc ad'.replaceAll(' ', '') }]], { encoding: 'KSCms-UHC-H' });
  assert.deepEqual(await linesOf(pdf), ['사업계획서']);
});

test('압축하지 않은 콘텐츠 스트림과 90도 돌린 쪽도 읽는다', async () => {
  assert.deepEqual(await linesOf(makePdf([[line('회전한 계획서')]], { compress: false, rotation: 90 })), ['회전한 계획서']);
});

test('저장 차례가 뒤섞인 이름과 금액을 행과 열 차례로 읽는다', async () => {
  const p = await pdfDocument(makePdf([[
    line('십만원', 340, 675), line('항목', 40, 700), line('재료비', 40, 675), line('금액', 340, 700),
  ]]));
  assert.deepEqual(p.paragraphs.map(x => [x.text,x.inTable]), [['항목\t금액',true],['재료비\t십만원',true]]);
});

test('태그가 없는 두 단의 본문은 왼쪽 단을 마친 뒤 오른쪽 단을 읽는다', async () => {
  const ordered = ['왼쪽 단에서 첫번째 문장을 읽습니다', '왼쪽 단에서 두번째 문장을 읽습니다',
    '오른쪽 단의 첫번째 문장을 읽습니다', '오른쪽 단의 두번째 문장을 읽습니다'];
  const pdf = makePdf([[line(ordered[3], 330, 680),line(ordered[0], 30, 700),line(ordered[2], 330, 700),line(ordered[1], 30, 680)]]);
  assert.deepEqual(await linesOf(pdf), ordered);
});

test('작성자가 붙인 태그가 있으면 구조 트리의 문단 순서를 따른다', async () => {
  const pdf = makePdf([[line('나중에 읽을 문장', 60, 700, 1), line('먼저 읽을 문장', 60, 610, 0)]], { tagged: true });
  assert.deepEqual(await linesOf(pdf), ['먼저 읽을 문장','나중에 읽을 문장']);
});

test('일부 텍스트에만 태그가 있는 PDF에서도 태그 밖의 글을 보존한다', async () => {
  const pdf = makePdf([[line('본문에 있는 글', 60, 700, 0),line('태그 밖에 있는 글', 60, 610)]], { tagged: true });
  assert.deepEqual(await linesOf(pdf), ['본문에 있는 글','태그 밖에 있는 글']);
});

test('텍스트 문서의 빈 중간 쪽은 허용하며 다음 쪽을 읽는다', async () => {
  assert.deepEqual(await linesOf(makePdf([[line('첫 쪽 계획서')],[],[line('마지막 쪽 계획서')]])), ['첫 쪽 계획서','마지막 쪽 계획서']);
});

test('이미지만 있는 문서와 페이지 번호만 남은 스캔을 감지한다', async () => {
  await rejects(makePdf([[]], { scan: true }), 'PDF_SCANNED');
  await rejects(makePdf([[line('12', 250, 30)]], { scan: true }), 'PDF_SCANNED');
});

test('정상 텍스트 뒤에 머리말만 있는 스캔이 있으면 부분 추출을 반환하지 않는다', async () => {
  await rejects(makePdf([[line('첫 쪽 전체를 읽을 수 있습니다.', 40, 520)], [line('모집 신청 안내 사업계획서', 40, 760)]], { scan: 1 }), 'PDF_SCANNED');
});

for (const [file, name] of [['open','열기 암호'], ['owner','빈 열기 암호와 소유자 암호']]) {
  test(name + '가 설정된 AES-256 PDF는 별도 오류를 준다', async () => {
    await rejects(fs.readFileSync(path.join(__dirname,'fixtures','bizplan-pdf-'+file+'.pdf')), 'PDF_ENCRYPTED');
  });
}

test('깨진 ToUnicode 매핑과 손상된 PDF 컨테이너를 구분한다', async () => {
  await rejects(makePdf([[line('가가가가')]], { badEncoding: true }), 'PDF_ENCODING');
  await rejects(Buffer.from('%PDF-1.7\n1 0 obj << /Title (문서)'), 'PDF_INVALID');
  await rejects(Buffer.from('PDF 형식이 아닙니다'), 'PDF_INVALID');
});

test('문서 바이트 상한과 문자 상한의 경계에서 각각 기존 실패 코드를 돌려준다', async () => {
  const pdf = makePdf([[line('사업계획서')]]);
  // Keep the xref and the header valid at the byte boundary.
  const padded = Buffer.alloc(10 * 1024 * 1024, 0x20);
  pdf.copy(padded);
  assert.deepEqual(await linesOf(padded), ['사업계획서']);
  await rejects(Buffer.alloc(padded.length+1), 'TOO_BIG');
  assert.deepEqual((await pdfDocument(pdf, { maxChars: 5 })).paragraphs.map(p => p.text), ['사업계획서']);
  await rejects(pdf, 'PLAN_TOO_LONG', { maxChars: 4 });
});
