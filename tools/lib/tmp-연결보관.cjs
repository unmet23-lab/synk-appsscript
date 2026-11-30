'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const 보관꼴 = /^\.synk-link-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const 번호꼴 = /^\d+\/[1-9]\d*$/;
const 조회 = (p) => fs.lstatSync(p, { bigint: true, throwIfNoEntry: false });
const 번호 = (st) => st?.ino ? String(st.dev) + '/' + String(st.ino) : null;
const 키 = (p) => process.platform === 'win32' ? p.toLowerCase() : p;

function 보류(이유) { throw Error('잔여 연결 보관을 보류했다(' + 이유 + ')'); }

function 조각들(상대) {
  if (typeof 상대 !== 'string') 보류('상대 경로 없음');
  const 조각 = 상대.split(path.sep);
  if (조각.some((s) => !s || /[. ]$|[/\\:*?"<>|\x00-\x1f]/.test(s)
    || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))) 보류('잘못된 상대 경로');
  return 조각;
}

// 읽기/기록은 같은 예약 잠금에서 호출한다. 기록은 해당 '자리' 한 행을 교체하고 디스크 반영까지 마친다.
function 열기(원래폴더, 실제이름, 읽기, 기록, 원본확인) {
  조각들(실제이름);
  const 뿌리 = path.resolve(원래폴더), 머리 = 실제이름 + path.sep;
  const 뿌리상태 = 조회(뿌리), 원본번호 = 번호(뿌리상태);
  if (!뿌리상태?.isDirectory() || !원본번호) 보류('원본이 실제 폴더가 아님');

  function 부모번호(상대) {
    const 기대 = 원본확인?.();
    if (기대 === false || (typeof 기대 === 'string' && 기대 !== 원본번호)) 보류('확정한 원본 번호가 다름');
    let p = 뿌리, st = 조회(p);
    if (!st?.isDirectory() || 번호(st) !== 원본번호) 보류('원본 폴더가 바뀜');
    for (const 조각 of 조각들(상대).slice(0, -1)) {
      p = path.join(p, 조각);
      st = 조회(p);
      if (!st) return null;
      if (!st.isDirectory() || st.isSymbolicLink() || !번호(st)) 보류('부모가 실제 폴더가 아님');
    }
    return 번호(st);
  }
  function 행검사(행) {
    if (typeof 행.자리 !== 'string' || !키(행.자리).startsWith(키(머리))) 보류('묶음 밖 연결 기록');
    const 상대 = 행.자리.slice(머리.length);
    조각들(상대);
    if (!보관꼴.test(행.보관이름) || 키(path.basename(상대)) === 키(행.보관이름)
      || !번호꼴.test(행.부모번호) || !번호꼴.test(행.링크번호) || 행.원본번호 !== 원본번호
      || typeof 행.가리킨 !== 'string' || !행.가리킨 || !['예정', '끊음'].includes(행.단계)) 보류('연결 기록을 확인할 수 없음');
    return 상대;
  }
  function 연결확인(p, st, 행) {
    if (!st?.isSymbolicLink() || 번호(st) !== 행.링크번호 || fs.readlinkSync(p) !== 행.가리킨) 보류('링크의 번호나 대상이 바뀜');
    if (부모번호(행.자리.slice(머리.length)) !== 행.부모번호 || 번호(조회(p)) !== 행.링크번호) 보류('마지막 확인에서 링크 또는 부모가 바뀜');
  }
  function 작업자리(행) {
    const 상대 = 행검사(행), 원 = path.join(뿌리, 상대), 보관 = path.join(path.dirname(원), 행.보관이름);
    const 현재부모 = 부모번호(상대);
    if (현재부모 === null && 행.단계 === '끊음') return { 원, 보관, 원상태: null, 보관상태: null };
    if (현재부모 !== 행.부모번호) 보류('부모 폴더가 바뀌거나 사라짐');
    return { 원, 보관, 원상태: 조회(원), 보관상태: 조회(보관) };
  }
  function 반영(행) {
    if (기록(행) === false) 보류('연결 기록 저장 실패');
    const 같은자리 = 읽기().filter((r) => r?.자리 === 행.자리);
    if (같은자리.length !== 1 || Object.keys(행).some((k) => 같은자리[0][k] !== 행[k])) 보류('저장한 연결 기록을 대조하지 못함');
  }
  function 분리(행, 링크확인) {
    let { 원, 보관, 원상태, 보관상태 } = 작업자리(행);
    const 완료행추가 = 행.단계 === '예정';
    if (행.단계 === '예정') {
      if (원상태 && !보관상태) {
        링크확인?.();
        ({ 원상태, 보관상태 } = 작업자리(행));
        if (보관상태) 보류('보관 이름을 다른 항목이 사용 중');
        연결확인(원, 원상태, 행);
        if (조회(보관)) 보류('보관 이름을 다른 항목이 사용 중');
        fs.renameSync(원, 보관);
        ({ 원상태, 보관상태 } = 작업자리(행));
      }
      if (원상태 || !보관상태) 보류('원래 이름에서 분리한 연결의 증거가 없음');
      연결확인(보관, 보관상태, 행);
      행 = { ...행, 단계: '끊음' };
      반영(행);
      ({ 원상태, 보관상태 } = 작업자리(행));
    }
    if (원상태) 보류('원래 자리에 다른 항목이 생김');
    if (!보관상태) return 완료행추가;
    연결확인(보관, 보관상태, 행);
    fs.unlinkSync(보관);
    return true;
  }

  function 준비(연결, 링크번호) {
    const 상대 = 연결.자리;
    const 부모 = 부모번호(상대), p = path.join(뿌리, 상대);
    const 행 = { 묶음: 실제이름, 자리: path.join(실제이름, 상대), 가리킨: 연결.가리킨, 링크번호, 원본번호, 부모번호: 부모,
      보관이름: '.synk-link-' + randomUUID(), 단계: '예정' };
    const { 원상태, 보관상태 } = 작업자리(행);
    연결확인(p, 원상태, 행);
    if (보관상태 || 읽기().some((r) => typeof r?.자리 === 'string' && 키(r.자리) === 키(행.자리))) 보류('이미 사용하는 연결 이름 또는 복원 기록');
    반영(행);
    return { 분리(원래경로, 링크확인) {
      if (키(path.resolve(원래경로)) !== 키(p)) 보류('준비한 링크와 다른 경로');
      return 분리(행, 링크확인);
    } };
  }
  function 이어하기() {
    const 복구 = [], 이름들 = new Set();
    const 행들 = 읽기().filter((행) => typeof 행?.묶음 === 'string' && 키(행.묶음) === 키(실제이름));
    for (const 행 of 행들) {
      const 상대 = 행검사(행);
      const 보관 = path.join(path.dirname(상대), 행.보관이름);
      for (const p of [상대, 보관].map(키)) {
        if (이름들.has(p)) 보류('둘 이상의 기록이 같은 이름을 사용함');
        이름들.add(p);
      }
    }
    for (const 행 of 행들) if (분리(행)) 복구.push({ 자리: 행.자리.slice(머리.length), 가리킨: 행.가리킨 });
    return 복구;
  }
  return { 이어하기, 준비 };
}

module.exports = { 열기 };
