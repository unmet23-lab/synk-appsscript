'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { readInputs, currencyDigits } = require('./카드자료읽기');
const { reconcile } = require('./카드거래대조');
const { acquireLock, replaceFile } = require('./backup-primitives.cjs');

const 보관함 = path.join(os.homedir(), 'Documents', 'SYNK-보관함');
const 보고서명 = '카드 대조 결과.txt';

function 안쪽(부모, 자식) {
  const 차이 = path.relative(부모, 자식);
  return !path.isAbsolute(차이) && 차이 !== '..' && !차이.startsWith('..' + path.sep);
}

// 실제 명세 위치는 PC의 비공개 설정에서만 가져온다. 연결 폴더로 보관함을 벗어나지 않는다.
function 자료경로(창고, 상대경로) {
  if (typeof 상대경로 !== 'string' || !상대경로.trim() || path.isAbsolute(상대경로)
      || /(^|[\\/])\.\.([\\/]|$)|[:\x00]/.test(상대경로)) throw new Error('비공개 자료 폴더 설정을 확인해 주세요.');
  const 대상 = path.resolve(창고, 상대경로);
  if (대상 === 창고 || !안쪽(창고, 대상)) throw new Error('보관함 안의 자료 폴더를 지정해 주세요.');
  if (/^[/\\]{2}/.test(대상)) throw new Error('로컬 디스크의 자료 폴더를 지정해 주세요.');
  for (let p = 대상; ; p = path.dirname(p)) {
    const 정보 = fs.lstatSync(p, { throwIfNoEntry: false });
    if (정보?.isSymbolicLink()) throw new Error('비공개 자료 경로에 연결 파일이나 연결 폴더가 있습니다.');
    if (p === path.dirname(p)) break;
  }
  return 대상;
}

function 자료모으기(창고) {
  const 설정파일 = 자료경로(창고, path.join('돈장부', '자료폴더.json'));
  let 추가 = [];
  if (fs.existsSync(설정파일)) {
    try { 추가 = JSON.parse(fs.readFileSync(설정파일, 'utf8').replace(/^\uFEFF/, '')).추가폴더; }
    catch { throw new Error('돈장부의 자료폴더.json을 읽을 수 없습니다.'); }
    if (!Array.isArray(추가)) throw new Error('자료폴더.json의 추가폴더 목록을 확인해 주세요.');
  }
  const 기본 = ['돈장부/명세', '돈장부/영수증'].map(p => 자료경로(창고, p)).filter(p => fs.existsSync(p));
  const 후보 = [...기본, ...추가.map(p => 자료경로(창고, p))];
  const 뿌리 = [];
  for (const p of 후보.sort((a, b) => a.length - b.length)) {
    if (!뿌리.some(기존 => 안쪽(기존, p))) 뿌리.push(p);
  }
  return readInputs(뿌리);
}

function 금액(값, 통화) {
  if (값 == null) return '미확인';
  return 통화 === 'KRW' ? 값.toLocaleString('ko-KR') + '원' : 값.toLocaleString('ko-KR', { maximumFractionDigits: currencyDigits(통화) }) + ' ' + 통화;
}

function 기간(행) {
  const 날짜 = 행.map(r => r.date).sort();
  return 날짜.length ? (날짜[0] === 날짜.at(-1) ? 날짜[0] : 날짜[0] + ' ~ ' + 날짜.at(-1)) : '확인된 날짜 없음';
}

function 첨부사유(coverage) {
  const 원인 = { incomplete: '완결 미확인', locked: '파일 잠김', interrupted: '임시 다운로드', offline: '로컬에 원본 없음', changed: '읽는 중 변경' };
  const 개수 = coverage.attachmentIssues || {};
  return Object.keys(원인).filter(k => 개수[k] > 0).map(k => 원인[k] + ' ' + 개수[k] + '개').join(', ');
}

function 항목표시(x) {
  const 값 = n => 금액(n, x.currency);
  const 줄 = [x.date + '  ' + x.label.replace(/[\r\n\t\x00-\x1f]/g, ' ')];
  const 기준 = x.source === 'ledger' ? '장부' : (x.candidateOnly ? '거래일·가맹점을 보완한 영수증 후보' : '영수증');
  줄.push('  ' + 기준 + ' ' + 값(x.expectedAmount) + '  |  카드 청구 ' + 값(x.chargeAmount)
    + (x.chargeDifference == null ? '' : '  |  차이 ' + 값(x.chargeDifference)));
  if (x.source === 'ledger' && x.receiptAmount != null) 줄.push('  영수증 ' + 값(x.receiptAmount) + '  |  카드와 영수증 차이 ' + 값(x.receiptDifference));
  if (x.candidateReceiptAmount != null && x.source === 'ledger') 줄.push('  집행 자료로 보완한 영수증 후보 ' + 값(x.candidateReceiptAmount));
  if (x.candidateChargeAmount != null) {
    const 차이 = x.candidateChargeDifference;
    줄.push('  카드 후보 ' + 값(x.candidateChargeAmount) + '  |  후보와의 차이 ' + 값(차이) + ' (주문 연결 필요)');
  }
  if (x.refundStatus !== '대상 아님') {
    줄.push('  환불 ' + x.refundStatus + '  |  업체 통보·장부 기준 ' + 값(x.refundExpected) + '  |  명세에서 연결한 환불액 ' + 값(x.refundAmount));
    if (x.candidateRefundAmount != null) 줄.push('  판독한 명세의 전체 환불 후보 ' + 값(x.candidateRefundAmount) + ' (참조로 확인한 금액 포함)');
  }
  if (x.issues.length) 줄.push('  ' + x.issues.join(' / '));
  return 줄.join('\n');
}

function 보고서(장부, 자료, 자세히) {
  const 원장 = 장부['걸린 것'];
  const 기대 = 원장.filter(x => x.카드대조).map(x => ({ ...x.카드대조, label: x.무엇 }));
  const 결과 = reconcile(기대, 자료.statements, 자료.receipts);
  if (자료.coverage.manualStatementFiles) {
    for (const 대상 of 결과.items) {
      if (대상.refundStatus === '대상 아님') continue;
      const 확정액 = 대상.referencedRefundAmount;
      if (대상.refundStatus === '반영' && 확정액 != null && 확정액 === 대상.refundExpected && 확정액 === 대상.refundAmount) continue;
      if (대상.refundAmount != null) {
        if (대상.refundAmount !== 확정액) 대상.candidateRefundAmount = 대상.refundAmount;
        대상.refundAmount = 확정액;
        대상.refundStatus = '확인 필요';
      }
      대상.issues.push('별도 판독할 카드 명세에서 이 주문의 환불을 확인해 주세요');
    }
  }
  const 확인할것 = 결과.items.filter(x => x.issues.length || x.chargeAmount == null || x.chargeDifference
    || x.receiptDifference || !['대상 아님', '반영'].includes(x.refundStatus));
  const 미연결 = 결과.unmatchedEntries.filter(x => 자세히 || x.kind === 'refund' || x.uncertain || x.source === 'receipt');
  const { files, rows, sheetIssues, directoryIssues } = 자료.coverage;
  const 줄 = [
    '구독 청구와 환불 대조',
    '명세에서 읽은 확정 거래 ' + 자료.statements.length + '행 (' + 기간(자료.statements) + '). 영수증 ' + 자료.receipts.length + '행 (' + 기간(자료.receipts) + ').',
    '날짜와 금액이 있는 장부 주문 ' + 기대.length + '건. 정가·추정치 등 나머지 장부 항목 ' + (원장.length - 기대.length) + '건은 자동 대조 대상에서 제외했습니다.',
    '명세 파일 ' + files.statement + '개, 영수증 표 ' + files.receipt + '개. 사진·PDF 등 별도 판독 형식 ' + files.manual + '개(영수증 표의 근거 포함), 미지원 ' + files.unsupported + '개, 중복 파일 ' + files.duplicate + '개.',
    ...(자료.coverage.manualStatementFiles ? ['별도 판독할 카드 명세 ' + 자료.coverage.manualStatementFiles + '개. 미확인 주문은 이 명세에서도 확인해 주세요.'] : []),
    ...(자료.coverage.unsupportedReceiptTables ? ['CSV로 옮겨야 할 업체 영수증 표 ' + 자료.coverage.unsupportedReceiptTables + '개. 대조 대상에서 제외했습니다.'] : []),
    ...(자료.coverage.suspectAttachments ? ['판독에서 제외한 첨부 ' + 자료.coverage.suspectAttachments + '개. ' + 첨부사유(자료.coverage) + '. 원본을 다시 확인해 주세요.'] : []),
    '보류 행 ' + rows.pending + '건, 해석할 수 없는 행 ' + rows.invalid + '건. 파일 읽기 실패 ' + files.failed + '개, 시트 확인 필요 ' + sheetIssues + '개, 폴더 확인 필요 ' + directoryIssues + '개.',
    '확정 연결이 없는 명세 ' + 결과.unmatchedStatements + '행(후보 포함), 연결이 없는 영수증 ' + 결과.unmatchedReceipts + '행.',
    '사본으로 제외한 명세 ' + 결과.duplicateStatements + '행·영수증 ' + 결과.duplicateReceipts + '행. 중복 여부를 확인할 명세 ' + 결과.suspectedDuplicateStatements + '행·영수증 ' + 결과.suspectedDuplicateReceipts + '행.',
    '대조 대상 ' + 결과.items.length + '건 중 카드 청구액을 특정한 주문 ' + 결과.items.filter(x => x.chargeAmount != null).length + '건, 추가 확인할 카드 후보 ' + 결과.items.filter(x => x.candidateChargeAmount != null).length + '건.',
    ...(!자세히 ? 결과.items.filter(x => x.refundStatus === '반영' && !확인할것.includes(x))
      .map(x => '환불 반영  ' + x.label.replace(/[\r\n\t\x00-\x1f]/g, ' ') + '  ' + 금액(x.refundAmount, x.currency)) : []),
    '',
    자세히 ? '대조 결과 전체' : '확인할 항목 ' + 확인할것.length + '건',
    ...(자세히 ? 결과.items : 확인할것).map(항목표시),
  ];
  if (미연결.length) {
    줄.push('', '주문을 특정할 수 없는 거래');
    for (const x of 미연결) {
      const 출처 = x.source === 'statement' ? '카드 명세' : (x.candidateOnly ? '거래일·가맹점을 보완한 영수증 후보' : '영수증');
      줄.push([x.date, 출처, x.merchant.replace(/[\r\n\t\x00-\x1f]/g, ' '), x.kind === 'refund' ? '환불' : '청구',
        금액(x.amount, x.currency), x.uncertain ? '중복 여부 확인' : ''].filter(Boolean).join('  '));
    }
  }
  return 줄.join('\n') + '\n';
}

function 비공개저장(이름, 내용) {
  const 목표 = 자료경로(보관함, path.join('돈장부', 이름));
  const 임시 = path.join(path.dirname(목표), '.' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(임시, 내용, { flag: 'wx', mode: 0o600 });
    replaceFile(임시, 목표);
  } finally { fs.rmSync(임시, { force: true }); }
}

function 카드대조실행(장부읽기, { 자세히 = false, 저장 = false } = {}) {
  let 안내 = '비공개 원본 폴더와 돈장부의 자료폴더.json 설정을 확인해 주세요.';
  const 시각 = '확인 시각 ' + new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) + ' (한국 시간)\n';
  let 실패범위 = '';
  let 잠금해제;
  try {
    if (저장) {
      for (const 이름 of ['명세', '영수증']) fs.mkdirSync(자료경로(보관함, path.join('돈장부', 이름)), { recursive: true, mode: 0o700 });
      잠금해제 = acquireLock(자료경로(보관함, '돈장부/카드대조.lock'));
      if (!잠금해제) {
        안내 = '저장 잠금이 사용 중입니다. 실행 중인 카드 대조 작업과 카드대조.lock을 확인해 주세요.';
        throw new Error();
      }
    }
    const 자료 = 자료모으기(보관함);
    const { files, rows, sheetIssues, directoryIssues } = 자료.coverage;
    if (files.failed || rows.invalid || sheetIssues || directoryIssues || 자료.coverage.pendingFiles) {
      안내 = '읽지 못한 자료가 있어 이번 대조를 보류했습니다.';
      실패범위 = '파일 오류 ' + files.failed + '개, 행 오류 ' + rows.invalid + '건, 시트 오류 ' + sheetIssues + '개, 폴더 오류 ' + directoryIssues
        + '개, 입력이나 판독이 끝나지 않은 파일 ' + (자료.coverage.pendingFiles || 0) + '개.\n';
      const 사유 = 첨부사유(자료.coverage);
      if (사유) 실패범위 += 사유 + '\n';
      if (자료.coverage.attachmentIssues?.offline) 실패범위 += '온라인 전용 명세나 영수증을 PC에 내려받은 뒤 다시 확인해 주세요.\n';
      if (!저장) process.stderr.write(실패범위);
      throw new Error();
    }
    안내 = '장부 주문과 입력 행의 날짜·통화·금액 형식을 확인해 주세요.';
    const 결과 = 보고서(장부읽기(), 자료, 자세히);
    if (!저장) return process.stdout.write(결과);
    안내 = '비공개 돈장부 폴더의 쓰기 권한과 보고서를 점유한 프로그램을 확인해 주세요.';
    비공개저장(보고서명, 시각 + 결과);
    비공개저장('카드 대조 상태.txt', 시각 + '이번 실행에서 대조 보고서를 갱신했습니다.\n');
    // 숨김실행.py가 보존하는 실행 로그에는 비공개 대조 결과를 쓰지 않는다.
    console.log('비공개 카드 대조 보고서를 갱신했습니다.');
  } catch (error) {
    if (error.code === 'CARD_PYTHON_MISSING') 안내 = '카드 자료를 읽을 Python 3을 찾지 못했습니다.';
    if (잠금해제) {
      try {
        const 결과정보 = fs.statSync(자료경로(보관함, path.join('돈장부', 보고서명)), { throwIfNoEntry: false });
        const 이전 = 결과정보 ? 결과정보.mtime.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) + ' (한국 시간)' : '없음';
        const 다음 = 실패범위 ? '복사 중인 자료는 다음 실행에서 다시 확인합니다. 파일·행 오류가 남으면 입력 형식을 확인해 주세요.\n' : '';
        비공개저장('카드 대조 상태.txt', 시각 + 안내 + '\n' + 실패범위 + 다음 + '마지막 정상 결과 파일 저장 시각 ' + 이전 + '\n');
      }
      catch { /* 보관함 자체에 쓸 수 없으면 정제한 사유와 실패 코드만 반환한다. */ }
    }
    throw new Error('카드 대조를 완료하지 못했습니다. ' + 안내);
  } finally { 잠금해제?.(); }
}

module.exports = { 카드대조실행, 자료모으기, 보고서 };
