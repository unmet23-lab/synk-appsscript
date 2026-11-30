'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readInputs } = require('../tools/lib/카드자료읽기');

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'card-input-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

const header = '거래일,가맹점명,종류,금액,통화';
const python = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR42mNgAAAAAgAB5Sfe/AAAAABJRU5ErkJggg==', 'base64');
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP7//2Q==', 'base64');

function onePagePdf() {
  let text = '%PDF-1.4\n';
  let xref = 'xref\n0 4\n0000000000 65535 f \n';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>'];
  objects.forEach((object, i) => {
    xref += String(text.length).padStart(10, '0') + ' 00000 n \n';
    text += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  return text + xref + 'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n' + text.length + '\n%%EOF\n';
}

test('원본 종류별로 읽고 같은 파일 사본과 확인할 자료를 집계한다', t => {
  const root = folder(t);
  const statement = fs.mkdirSync(path.join(root, '명세'), { recursive: true });
  const receipt = fs.mkdirSync(path.join(root, '영수증'), { recursive: true });
  const data = header + ',상태,출처\r\n2026-02-04,"가상, 서비스",청구,"15,500",KRW,청구확정,카드명세\r\n';
  fs.writeFileSync(path.join(statement, 'original.csv'), '\uFEFF' + data);
  fs.copyFileSync(path.join(statement, 'original.csv'), path.join(statement, 'copy.csv'));
  fs.writeFileSync(path.join(receipt, 'notice.csv'), header + ',서비스,연결근거\n2026-02-05,가상,환불,3200,KRW,구독,집행자료 보완');
  fs.copyFileSync(path.join(receipt, 'notice.csv'), path.join(statement, 'misfiled.csv'));
  fs.writeFileSync(path.join(root, 'summary.csv'), data);
  fs.writeFileSync(path.join(root, 'evidence.png'), png);
  fs.writeFileSync(path.join(receipt, 'torn.csv'), data + '2026-02-04,"닫히지 않음');
  const inputs = readInputs(root);
  assert.equal(inputs.statements.length, 1);
  const { file, sheet, scope, ...transaction } = inputs.statements[0];
  assert.deepEqual(transaction, {
    date: '2026-02-04', merchant: '가상, 서비스', amount: 15500, kind: 'charge', currency: 'KRW',
  });
  assert.match(file, /^[a-f0-9]{64}$/);
  assert.equal(sheet, 'csv');
  assert.equal(scope, null);
  assert.equal(inputs.receipts.length, 1);
  assert.equal(inputs.receipts[0].service, '구독');
  assert.equal(inputs.receipts[0].candidateOnly, true);
  assert.equal(inputs.receipts[0].kind, 'refund');
  assert.deepEqual(inputs.coverage.files, {
    statement: 1, receipt: 1, duplicate: 1, manual: 1, unsupported: 1, failed: 2,
  });
  assert.equal(readInputs(statement).statements.length, 1);
});

test('미정 상태와 잘못된 날짜·금액·통화·길이를 확정행에 넣지 않는다', t => {
  const root = folder(t);
  const statement = fs.mkdirSync(path.join(root, '카드명세'), { recursive: true });
  fs.writeFileSync(path.join(statement, 'rows.csv'), [
    header + ',출처,상태,원거래일,주문번호,거래ID',
    '2026-02-04,가상,환불,3.550,USD,카드명세,환불확정,2026-02-01,R,X',
    '2026-02-04,가상,환불,3.55,USD,카드명세,대기,,,',
    '2026-02-04,가상,승인취소,1200,KRW,카드명세,청구확정,,,',
    '2026-02-04,가상,환불,1200,KRW,카드명세,,,,',
    '2026-02-30,가상,청구,10,KRW,카드명세,청구확정,,,',
    '2026-02-04,가상,청구,10.01,KRW,카드명세,청구확정,,,',
    '2026-02-04,가상,청구,10.01,CLP,카드명세,청구확정,,,',
    '2026-02-04,가상,청구,10,KRW,카드명세,청구확정,2026-02-06,,',
    '2026-02-04,가상,청구,-10,KRW,카드명세,청구확정,,,',
    '2026-02-04,가상,청구,10,KRW,카드명세,청구확정',
    '2026-02-04,가상,환불,10,KRW,영수증,환불확정,,,',
  ].join('\n'));
  const inputs = readInputs(statement);
  assert.equal(inputs.statements.length, 1);
  const { file, sheet, scope, ...transaction } = inputs.statements[0];
  assert.deepEqual(transaction, {
    date: '2026-02-04', merchant: '가상', amount: 3.55, kind: 'refund', currency: 'USD',
    originalDate: '2026-02-01', reference: 'R', id: 'X',
  });
  assert.deepEqual(inputs.coverage.rows, { invalid: 7, pending: 3, summary: 0 });
});

test('외부 폴더 링크는 자료 출처로 따라가지 않는다', t => {
  const root = folder(t);
  const other = folder(t);
  fs.writeFileSync(path.join(other, 'linked.csv'), header + '\n2026-02-04,가상,환불,300,KRW');
  fs.symlinkSync(other, path.join(root, '명세'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(readInputs(root).coverage.directoryIssues, 1);
  assert.equal(readInputs(path.join(root, '명세')).coverage.directoryIssues, 1);
});

test('월별 하위 자료를 읽고 누락 폴더와 여러 폴더의 같은 파일을 구분한다', t => {
  const root = folder(t);
  const backup = folder(t);
  const monthly = path.join(root, '명세', '2026-02');
  const other = path.join(backup, '카드명세');
  fs.mkdirSync(monthly, { recursive: true });
  fs.mkdirSync(other);
  const data = header + ',출처,상태\n2026-02-04,가상,청구,300,KRW,카드명세,청구확정';
  fs.writeFileSync(path.join(monthly, 'charge.csv'), data);
  fs.writeFileSync(path.join(other, 'backup.csv'), data);
  const nestedReceipt = path.join(root, '영수증', '2026-02', '명세');
  fs.mkdirSync(nestedReceipt, { recursive: true });
  fs.writeFileSync(path.join(nestedReceipt, 'wrong.csv'), data);
  fs.writeFileSync(path.join(nestedReceipt, 'receipt.csv'), header + '\n2026-02-04,가상,청구,300,KRW');
  const result = readInputs([root, path.join(backup, '없음'), backup, monthly]);
  assert.equal(result.statements.length, 1);
  assert.equal(result.receipts.length, 1);
  assert.equal(result.coverage.files.duplicate, 1);
  assert.equal(result.coverage.directoryIssues, 1);
  assert.equal(result.coverage.rows.invalid, 1);
  assert.equal(readInputs(nestedReceipt).statements.length, 0);
});

test('미등록 통화는 보류하고 ISO 기금 단위의 네 자리까지 보존한다', t => {
  const root = folder(t);
  const receipt = path.join(root, '영수증');
  fs.mkdirSync(receipt);
  fs.writeFileSync(path.join(receipt, 'currency.csv'), [
    header, '2026-02-04,가상,청구,10.01,KWR', '2026-02-04,가상,청구,10.1234,CLF',
    '2026-02-04,가상,청구,10.12345,CLF',
  ].join('\n'));
  const result = readInputs(receipt);
  assert.deepEqual(result.receipts.map(row => [row.amount, row.currency]), [[10.1234, 'CLF']]);
  assert.equal(result.coverage.rows.invalid, 2);
});

test('알려진 출처의 미판독 명세와 받는 중인 표를 계수한다', t => {
  const root = folder(t);
  for (const [name, files] of [
    ['명세', ['settled.pdf', 'proof.jpg', 'older.xls', 'rows.csv.crdownload', '~$older.xlsx', 'desktop.ini']],
    ['영수증', ['docs.png', 'older.pdf', 'older.xls', 'rows.csv.tmp', 'rows.part', '사용법.txt']],
    ['구독화면', ['docs.png', 'copy.part']],
  ]) {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    for (const file of files) {
      const sample = { '.pdf': onePagePdf(), '.png': png, '.jpg': jpeg, '.xls': Buffer.from('test table') };
      fs.writeFileSync(path.join(dir, file), sample[path.extname(file)] || '');
    }
  }
  const result = readInputs(root);
  assert.equal(result.coverage.pendingFiles, 4);
  assert.equal(result.coverage.manualStatementFiles, 3);
  assert.equal(result.coverage.unsupportedReceiptTables, 1);
  assert.equal(result.coverage.files.manual, 5);
  assert.equal(result.coverage.files.unsupported, 9);
  const abandoned = readInputs(root, { now: Date.now() + 16 * 60000 }).coverage;
  assert.equal(abandoned.pendingFiles, 0);
  assert.equal(abandoned.manualStatementFiles, 3);
  assert.equal(abandoned.attachmentIssues.interrupted, 4);
  for (const file of ['명세/rows.csv.crdownload', '명세/~$older.xlsx', '영수증/rows.csv.tmp', '영수증/rows.part']) {
    fs.unlinkSync(path.join(root, file));
  }
  const finished = readInputs(root);
  assert.equal(finished.coverage.pendingFiles, 0);
  assert.equal(finished.coverage.manualStatementFiles, 3);
});

test('미완 PDF와 중단된 임시 파일은 10분 후 제외하고 새 거래를 판독한다', t => {
  const root = folder(t);
  const receipt = path.join(root, '영수증');
  const statement = path.join(root, '명세');
  fs.mkdirSync(receipt);
  fs.mkdirSync(statement);
  const pdfPath = path.join(receipt, 'paper.pdf');
  fs.writeFileSync(pdfPath, '%PDF-1.4');
  fs.writeFileSync(path.join(receipt, 'leftover.crdownload'), 'partial');
  fs.writeFileSync(path.join(statement, 'new.csv'), header + ',출처,상태\n2026-01-02,가상,청구,200,KRW,카드명세,청구확정');
  const now = Date.now();
  const fresh = readInputs(root, { now: now + 60000 });
  assert.equal(fresh.coverage.pendingFiles, 2);
  assert.equal(fresh.coverage.files.manual, 0);
  const later = readInputs(root, { now: now + 11 * 60000 });
  assert.equal(later.coverage.pendingFiles, 0);
  assert.equal(later.coverage.suspectAttachments, 2);
  assert.equal(later.coverage.attachmentIssues.incomplete, 1);
  assert.equal(later.coverage.attachmentIssues.interrupted, 1);
  assert.equal(later.statements[0].amount, 200);
  assert.equal(readInputs(root, { now: now - 60000 }).coverage.pendingFiles, 0);
  fs.writeFileSync(pdfPath, onePagePdf());
  fs.unlinkSync(path.join(receipt, 'leftover.crdownload'));
  for (let i = 0; i < 3; i++) {
    const result = readInputs(root);
    assert.equal(result.coverage.pendingFiles, 0);
    assert.equal(result.coverage.files.manual, 1);
    assert.equal(result.statements[0].amount, 200);
  }
  fs.appendFileSync(pdfPath, '4 0 obj\n<< /Type /Annot\n\x00');
  assert.equal(readInputs(root).coverage.pendingFiles, 1);
  fs.writeFileSync(pdfPath, onePagePdf() + '\x00\t\n\f\r \x00');
  assert.equal(readInputs(root).coverage.files.manual, 1);
  fs.appendFileSync(pdfPath, Buffer.from([0x0b]));
  assert.equal(readInputs(root).coverage.pendingFiles, 1);
});

test('다른 명세 CSV의 원본 관계는 열 순서와 행값만으로 확정하지 않는다', t => {
  const root = folder(t);
  const statement = path.join(root, '명세');
  fs.mkdirSync(statement);
  fs.writeFileSync(path.join(statement, 'original.csv'),
    header + ',출처,상태,file,sheet,scope,거래ID\n2026-02-04,가상,환불,11,KRW,카드명세,환불확정,FAKE,FAKE,FAKE,shinhan-42\n');
  fs.writeFileSync(path.join(statement, 'reexport.csv'),
    '\uFEFF종류,가맹점명,거래일,금액,통화,출처,상태,file,sheet,scope,거래ID\r\n환불,가상,2026-02-04,11,KRW,카드명세,환불확정,FAKE,FAKE,FAKE,shinhan-42\r\n');
  fs.writeFileSync(path.join(statement, 'unknown.csv'),
    header + ',출처,상태\n2026-02-05,가상,청구,12,KRW,카드명세,청구확정\n');
  fs.writeFileSync(path.join(statement, 'unknown-b.csv'),
    '종류,가맹점명,거래일,금액,통화,출처,상태\n청구,가상,2026-02-05,12,KRW,카드명세,청구확정\n');
  const result = readInputs(root);
  assert.equal(result.coverage.files.duplicate, 0);
  const [row] = result.statements;
  assert.equal(result.statements.length, 4);
  const unknown = result.statements.filter(r => r.id === undefined);
  assert.equal(unknown.length, 2);
  assert.notEqual(unknown[0].file, unknown[1].file);
  assert.notEqual(result.statements[0].file, result.statements[1].file);
  assert.equal(row.id, 'shinhan-42');
  assert.equal(row.scope, null);
  assert.equal(row.sheet, 'csv');
  assert.match(row.file, /^[a-f0-9]{64}$/);
});

test('스캔 도중 생긴 임시 표도 실제 관측 시각에 맞춰 보류하고 오프라인 표에는 사유를 남긴다', t => {
  const root = folder(t);
  const receipt = path.join(root, '영수증');
  fs.mkdirSync(receipt);
  fs.writeFileSync(path.join(receipt, 'rows.csv.crdownload'), 'partial');
  const script = [
    'import os, pathlib, runpy, sys, time, types',
    'from unittest.mock import patch',
    'reader = runpy.run_path(sys.argv[1])["read_inputs"]',
    'root = pathlib.Path(sys.argv[2]); export = root/"영수증"/"rows.csv.crdownload"',
    'newest = time.time(); clock = [newest - 60]; walk = os.walk',
    'def later(*args, **kwargs):',
    '    clock[0] = newest + 5',
    '    yield from walk(*args, **kwargs)',
    'with patch("os.walk", later), patch("time.time", lambda:clock[0]):',
    '    assert reader([root])["coverage"]["pendingFiles"] == 1',
    'export = export.rename(export.with_suffix("")); original = pathlib.Path.lstat',
    'def offline(p):',
    '    if p == export: return types.SimpleNamespace(st_file_attributes=0x1000)',
    '    return original(p)',
    'with patch.object(pathlib.Path, "lstat", offline), patch.object(pathlib.Path, "read_bytes", side_effect=AssertionError("download")):',
    '    c = reader([root])["coverage"]',
    '    assert c["files"]["failed"] == 1 and c["attachmentIssues"]["offline"] == 1',
  ].join('\n');
  const out = spawnSync(python, ['-B', '-X', 'utf8', '-c', script,
    path.join(__dirname, '../tools/lib/카드자료읽기.py'), root], { encoding: 'utf8', windowsHide: true });
  assert.equal(out.status, 0, out.stderr);
});

test('최근의 열기 실패와 오래된 잠긴 파일을 구분하고 실제 변화는 나이와 무관하게 기다린다', t => {
  const root = folder(t);
  const receipt = path.join(root, '영수증');
  fs.mkdirSync(receipt);
  fs.writeFileSync(path.join(receipt, 'paper.pdf'), onePagePdf());
  const script = [
    'import runpy, sys, time, types',
    'from pathlib import Path',
    'from unittest.mock import patch',
    'reader = runpy.run_path(sys.argv[1])["read_inputs"]',
    'root = Path(sys.argv[2]); now = time.time()',
    'with patch.object(Path, "open", side_effect=PermissionError()):',
    '    fresh = reader([root], now + 60)["coverage"]; old = reader([root], now + 3600)["coverage"]',
    '    assert fresh["pendingFiles"] == 1 and fresh["attachmentIssues"]["locked"] == 1',
    '    assert old["pendingFiles"] == 0 and old["suspectAttachments"] == 1',
    'fake_stat = types.SimpleNamespace(st_ino=0, st_size=1, st_mtime_ns=1)',
    'with patch("os.fstat", return_value=fake_stat):',
    '    changed = reader([root], now + 3600)["coverage"]',
    '    assert changed["pendingFiles"] == 1 and changed["attachmentIssues"]["changed"] == 1',
  ].join('\n');
  const out = spawnSync(python, ['-B', '-X', 'utf8', '-c', script,
    path.join(__dirname, '../tools/lib/카드자료읽기.py'), root], { encoding: 'utf8', windowsHide: true });
  assert.equal(out.status, 0, out.stderr);
});

test('신한 거래의 결제확정·취소매입·승인취소를 구분하고 원화 청구액을 쓴다', t => {
  const root = folder(t);
  const statement = fs.mkdirSync(path.join(root, '신한이용내역'), { recursive: true });
  const source = path.join(statement, 'synthetic.xlsx');
  const created = spawnSync(python, ['-B', '-X', 'utf8', '-c', [
    'import sys',
    'try: from openpyxl import Workbook',
    'except ImportError: sys.exit(78)',
    'w=Workbook(); s=w.active',
    's.append(["테스트 명세"])',
    's.append(["거래일","이용카드","가맹점명","승인번호","금액","매입구분","거래통화","최초결제일자","해외이용금액","취소상태"])',
    's.append(["2026.02.02 03:12","테스트","가상","TEST",22112,"결제확정","USD",None,15.5,None])',
    's.append(["2026.02.06 03:12","테스트","가상","TEST",-1250,"취소매입","USD","2026.02.02",1,"취소"])',
    's.append(["2026.02.07 03:12","테스트","가상","PENDING",-3000,"승인취소",None,None,None,"취소"])',
    's.append(["2026.02.08 03:12","테스트","가상","CONFLICT",1000,"취소매입",None,None,None,"취소"])',
    's.append(["2026.02.09 03:12","테스트","가상","FORMULA","=2+2","결제확정",None,None,None,None])',
    's.append([None,None,"총 5건",None,22112])',
    'w.create_sheet("표지").append(["거래 외 안내"])',
    'w.save(sys.argv[1])',
    'from datetime import datetime',
    'copy=Workbook(); c=copy.active',
    'c.append([cell.value for cell in s[2]])',
    'values=[cell.value for cell in s[4]]; values[0]=datetime(2026, 2, 6, 3, 12); c.append(values)',
    'copy.save(sys.argv[1].replace(".xlsx", "-copy.xlsx"))',
    'c["E2"] = -1800; copy.save(sys.argv[1].replace(".xlsx", "-conflict.xlsx"))',
  ].join('\n'), source], { encoding: 'utf8', windowsHide: true });
  if (created.status === 78) return t.skip('신한 XLSX 시험에 필요한 openpyxl이 없습니다.');
  assert.equal(created.status, 0, created.stderr);
  fs.writeFileSync(path.join(statement, 'damaged.xlsx'), '손상');
  const { statements, coverage } = readInputs(statement);
  const charges = statements.filter(row => row.kind === 'charge');
  const refunds = statements.filter(row => row.kind === 'refund');
  assert.deepEqual([charges[0], refunds.find(r => r.amount === 1250)].map(r => [r.date, r.amount, r.currency, r.kind, r.originalDate]), [
    ['2026-02-02', 22112, 'KRW', 'charge', undefined],
    ['2026-02-06', 1250, 'KRW', 'refund', '2026-02-02'],
  ]);
  assert.equal(charges.length, 1);
  assert.equal(refunds.length, 3);
  assert.equal(new Set(refunds.map(r => r.id)).size, 1);
  assert.notEqual(refunds[0].file, refunds[1].file);
  assert.match(refunds[0].scope, /^[a-f0-9]{64}$/);
  assert.equal(refunds[0].scope, refunds[1].scope);
  assert.notEqual(charges[0].id, refunds[0].id);
  assert.deepEqual(coverage.rows, { invalid: 1, pending: 2, summary: 1 });
  assert.equal(coverage.sheetIssues, 0);
  assert.equal(coverage.manualStatementFiles, 1);
  assert.equal(coverage.files.failed, 1);
});
