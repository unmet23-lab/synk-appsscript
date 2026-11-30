const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 자료모으기, 보고서 } = require('../tools/lib/돈장부카드보고');

function 임시홈(t) {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'local-card-report-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  return 임시;
}

test('돈장부 CLI가 비공개 명세와 영수증의 차액을 보고서에만 저장한다', t => {
  const 홈 = 임시홈(t);
  const 폴더 = path.join(홈, 'Documents', 'SYNK-보관함', '돈장부');
  for (const 이름 of ['명세', '영수증']) fs.mkdirSync(path.join(폴더, 이름), { recursive: true });
  const 머리 = '거래일,가맹점명,종류,금액,통화,거래ID,서비스,출처,상태\n';
  fs.writeFileSync(path.join(폴더, '영수증', '입력.csv'), 머리 + '2026-02-02,가상상점,청구,700,KRW,receipt-a,가상 서비스,영수증,결제완료\n');
  fs.writeFileSync(path.join(폴더, '명세', '입력.csv'), '거래일,가맹점명,종류,금액,통화,거래ID,출처,상태\n2026-02-02,가상상점,청구,750,KRW,card-a,카드명세,청구확정\n');
  const 시험앱 = path.join(홈, 'fixture');
  const 시험도구 = path.join(시험앱, 'tools');
  fs.mkdirSync(path.join(시험도구, 'lib'), { recursive: true });
  for (const 파일 of ['돈장부.js', 'lib/돈장부카드보고.js', 'lib/카드거래대조.js', 'lib/카드자료읽기.js', 'lib/카드자료읽기.py', 'lib/backup-primitives.cjs']) {
    fs.copyFileSync(path.join(__dirname, '../tools', 파일), path.join(시험도구, 파일));
  }
  const 공용엔진 = path.join(시험앱, 'desktop', 'src');
  fs.mkdirSync(공용엔진, { recursive: true });
  for (const 파일 of ['card-currency.cjs', 'card-reconcile.cjs']) {
    fs.copyFileSync(path.join(__dirname, '../desktop/src', 파일), path.join(공용엔진, 파일));
  }
  const 장부폴더 = path.join(시험앱, 'docs', '_ops');
  fs.mkdirSync(장부폴더, { recursive: true });
  fs.writeFileSync(path.join(장부폴더, '돈장부.json'), JSON.stringify({ '걸린 것': [] }));
  const 실행 = () => spawnSync(process.execPath, [path.join(시험도구, '돈장부.js'), '--카드대조', '--저장'], {
    encoding: 'utf8', env: { ...process.env, USERPROFILE: 홈, HOME: 홈 }, windowsHide: true,
  });
  const 동작 = 실행();
  assert.equal(동작.status, 0, 동작.stderr);
  assert.doesNotMatch(동작.stdout, /가상 서비스|750원|700원/);
  const 내용 = fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8');
  assert.match(내용, /가상 서비스[\s\S]*카드 청구 750원 +\| +차이 50원/);
  const 손상 = path.join(폴더, '명세', '일부만복사됨.csv');
  fs.writeFileSync(손상, '아직 헤더만 복사 중');
  assert.notEqual(실행().status, 0);
  assert.match(fs.readFileSync(path.join(폴더, '카드 대조 상태.txt'), 'utf8'), /파일 오류 1개/);
  assert.equal(fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8'), 내용);
  fs.unlinkSync(손상);
  const 영수증PDF = path.join(폴더, '영수증', '영수증.pdf');
  fs.writeFileSync(영수증PDF, '%PDF-1.4');
  assert.notEqual(실행().status, 0);
  assert.equal(fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8'), 내용);
  const 페이지 = ['%PDF-1.4', '1 0 obj', '<< /Type /Catalog /Pages 2 0 R >>', 'endobj',
    '2 0 obj', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'endobj', '3 0 obj',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>', 'endobj',
    'xref', '0 4', '0000000000 65535 f ', '0000000009 00000 n ', '0000000058 00000 n ', '0000000115 00000 n ',
    'trailer', '<< /Size 4 /Root 1 0 R >>', 'startxref', '203', '%%EOF', ''];
  fs.writeFileSync(영수증PDF, 페이지.join('\n'), 'ascii');
  assert.equal(실행().status, 0);
  assert.match(fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8'), /별도 판독 형식 1개/);
  const 정상결과 = fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8');
  // 증분 저장 형식의 PDF에는 이전 판의 정상 끝 표지가 남아 있다.
  fs.appendFileSync(영수증PDF, '4 0 obj\n<< /Length 35 >>\nstream\n', 'ascii');
  assert.notEqual(실행().status, 0);
  assert.match(fs.readFileSync(path.join(폴더, '카드 대조 상태.txt'), 'utf8'), /완결 미확인 1개/);
  assert.equal(fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8'), 정상결과);
  fs.writeFileSync(영수증PDF, 페이지.join('\n'), 'ascii');
  fs.writeFileSync(path.join(장부폴더, '돈장부.json'), '{"무엇":PRIVATE42}');
  const 장부오류 = 실행();
  assert.notEqual(장부오류.status, 0);
  assert.doesNotMatch(장부오류.stderr + 장부오류.stdout, /PRIVATE42/);
  assert.match(장부오류.stderr, /장부/);
  fs.writeFileSync(path.join(폴더, '카드대조.lock'), JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  const 겹침 = 실행();
  assert.notEqual(겹침.status, 0);
  assert.match(겹침.stderr, /저장 잠금/);
  assert.equal(fs.readFileSync(path.join(폴더, '카드 대조 결과.txt'), 'utf8'), 정상결과);
});

test('거래처를 보완한 영수증은 단독이어도 후보로 표시하며 통화의 네 번째 소수 자리까지 보인다', t => {
  const 자료 = 자료모으기(임시홈(t));
  const 행 = { date: '2026-02-01', merchant: '가상', kind: 'charge', amount: 1, currency: 'CLF' };
  자료.receipts = [{ ...행, service: '가상 구독', candidateOnly: true }];
  자료.statements = [{ ...행, amount: 1.0001 }];
  const 내용 = 보고서({ '걸린 것': [] }, 자료, false);
  assert.match(내용, /거래일·가맹점을 보완한 영수증 후보 1 CLF/);
  assert.match(내용, /후보와의 차이 0\.0001 CLF/);
});

test('업체 통보만 있는 합성 주문은 명세 범위 밖의 환불 금액을 비워 둔다', t => {
  const 장부 = { '걸린 것': [{
    무엇: '가상 구독', 카드대조: { merchants: ['가상상점'], date: '2026-02-06', amount: 125, currency: 'KRW', refundExpected: 125 },
  }] };
  const 내용 = 보고서(장부, 자료모으기(임시홈(t)), false);
  assert.match(내용, /환불 미확인.*125원.*명세에서 연결한 환불액 미확인/);
});

test('추가 입력 폴더는 비공개 보관함 안에서만 읽는다', t => {
  const 창고 = 임시홈(t);
  const 폴더 = path.join(창고, '돈장부');
  fs.mkdirSync(폴더);
  fs.writeFileSync(path.join(폴더, '자료폴더.json'), JSON.stringify({ 추가폴더: ['../public'] }));
  assert.throws(() => 자료모으기(창고), /비공개/);
});

test('미판독 카드 명세가 있어도 주문 참조로 특정한 환불은 유지하고 날짜만 같은 환불은 후보로 남긴다', t => {
  const 자료 = 자료모으기(임시홈(t));
  const 원거래 = { date: '2026-02-04', merchant: '가상', currency: 'KRW', amount: 100, reference: 'order-x' };
  const 장부 = { '걸린 것': [{ 무엇: '가상 주문', 카드대조: { ...원거래, merchants: ['가상'], refundExpected: 100 } }] };
  자료.statements = [{ ...원거래, kind: 'charge' }, { ...원거래, date: '2026-02-05', kind: 'refund' }];
  자료.coverage.manualStatementFiles = 1;
  assert.match(보고서(장부, 자료, false), /환불 반영/);
  자료.statements[1].originalDate = 자료.statements[0].date;
  delete 자료.statements[1].reference;
  const 내용 = 보고서(장부, 자료, false);
  assert.match(내용, /별도 판독할 카드 명세 1개/);
  assert.match(내용, /환불 확인 필요/);
  assert.match(내용, /환불 후보 100원/);
  assert.doesNotMatch(내용, /환불 반영/);
  자료.statements.pop();
  assert.match(보고서(장부, 자료, false), /환불 미확인[\s\S]*별도 판독할 카드 명세에서 이 주문의 환불/);
});

test('주문을 찾지 못한 환불 영수증도 거래일과 가맹점을 보완한 사실을 표시한다', t => {
  const 자료 = 자료모으기(임시홈(t));
  자료.receipts = [{ date: '2026-02-05', kind: 'refund', merchant: '가상상점', amount: 100, currency: 'KRW', candidateOnly: true }];
  const 내용 = 보고서({ '걸린 것': [] }, 자료, false);
  assert.match(내용, /주문을 특정할 수 없는 거래[\s\S]*영수증 후보  가상상점  환불  100원/);
});
