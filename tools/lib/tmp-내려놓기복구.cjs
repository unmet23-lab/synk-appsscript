'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

function 기록경로(장부, 목적날) {
  const 절대 = path.resolve(목적날);
  const 키 = createHash('sha256').update(process.platform === 'win32' ? 절대.toLowerCase() : 절대).digest('hex');
  return path.join(path.dirname(path.resolve(장부)), '내려놓기복구', 키 + '.json');
}

function 보류(이유) {
  throw new Error('내려놓기 복구 보류 — ' + 이유);
}

function 번호(st) {
  if (!st.ino) 보류('파일 번호가 없는 볼륨');
  return String(st.dev) + '/' + String(st.ino);
}

function 폴더번호(p) {
  const st = fs.lstatSync(p, { bigint: true, throwIfNoEntry: false });
  if (!st) return null;
  if (!st.isDirectory() || st.isSymbolicLink()) 보류('실제 폴더를 확인할 수 없음: ' + p);
  return 번호(st);
}

function 묶음경로(원래날, 목적날, 원래이름, 실제이름) {
  function 조각들(이름) {
    if (typeof 이름 !== 'string') 보류('묶음 이름 형식');
    const 조각 = 이름.split(path.sep);
    if (조각.length > 2 || 조각.some((s) => !s || /[. ]$|[/\\:*?"<>|\x00-\x1f]/.test(s)
      || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))) 보류('묶음 경로 형식');
    return 조각;
  }
  const 원 = 조각들(원래이름), 끝 = 조각들(실제이름);
  const 이름 = 원.at(-1), 끝이름 = 끝.at(-1);
  if (원.length !== 끝.length || (원.length === 2 && 원[0] !== 끝[0])
    || (이름 !== 끝이름 && !(끝이름.startsWith(이름) && /^__(?:[2-9]|[1-9]\d+)$/.test(끝이름.slice(이름.length))))) {
    보류('원래 묶음과 끝 이름이 맞지 않음');
  }
  return {
    원래: path.join(원래날, 원래이름),
    중간: path.join(목적날, 원[0] + '.옮기는중', ...원.slice(1)),
    최종: path.join(목적날, 실제이름),
  };
}

function 묶음번호(p) {
  return 폴더번호(path.dirname(p)) === null ? null : 폴더번호(p);
}

// 설정에서 지정한 대기 뿌리는 정션일 수 있다. 날짜 자체가 없을 때도 원래 볼륨을 보고 있는지 구분한다.
function 대기번호(원래날) {
  const st = fs.statSync(path.dirname(원래날), { bigint: true, throwIfNoEntry: false });
  return st?.isDirectory() ? 번호(st) : null;
}

// 이 날짜의 준비/정산/rename은 같은 예약 잠금 안에서 직렬로 실행한다.
function 준비(장부, 원래날, 목적날, 원래이름, 실제이름, 옮기던경로) {
  const 경로 = 묶음경로(원래날, 목적날, 원래이름, 실제이름);
  if (path.resolve(옮기던경로) !== path.resolve(경로.중간)) 보류('준비 중인 묶음의 경로가 다름');
  const 원래날번호 = 폴더번호(원래날);
  if (원래날번호 === null) return false;
  const 원래번호 = 묶음번호(경로.원래);
  if (원래번호 === null) return false;
  const 목적날번호 = 폴더번호(목적날);
  if (목적날번호 === null || 목적날번호 === 원래날번호) 보류('가까운·먼 날짜 폴더를 구분할 수 없음');
  const 목적번호 = 묶음번호(경로.중간);
  if (!목적번호 || 묶음번호(경로.최종) !== null) 보류('중간 폴더를 확인하지 못했거나 끝 이름이 이미 있음');
  const 파일 = 기록경로(장부, 목적날), 보관 = path.dirname(파일);
  fs.mkdirSync(보관, { recursive: true, mode: 0o700 });
  if (!폴더번호(보관)) 보류('기록 디렉터리를 확인할 수 없음');
  if (fs.lstatSync(파일, { throwIfNoEntry: false })) 보류('먼저 마칠 복구 기록이 있음');
  const 원래대기번호 = 대기번호(원래날);
  if (!원래대기번호) 보류('원래 대기 뿌리를 확인할 수 없음');
  const 기록 = { 버전: 2, 원래이름, 실제이름, 원래대기번호, 원래날번호, 목적날번호, 원래번호, 목적번호 };
  const 임시 = 파일 + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(임시, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, JSON.stringify(기록) + '\n'); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(임시, 파일);
  } finally {
    try { fs.unlinkSync(임시); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return true;
}

function 기록판(st) {
  if (!st?.isFile() || st.isSymbolicLink() || st.size > 16384n) 보류('복구 기록이 일반 파일이 아니거나 너무 큼');
  return [번호(st), st.size, st.mtimeNs, st.ctimeNs].join('/');
}

function 복구상태(장부, 원래날, 목적날) {
  const 파일 = 기록경로(장부, 목적날), 보관 = path.dirname(파일);
  const 보관번호 = 폴더번호(보관);
  if (!보관번호) return null;
  const st = fs.lstatSync(파일, { bigint: true, throwIfNoEntry: false });
  if (!st) return null;
  const 판 = 기록판(st);
  const fd = fs.openSync(파일, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  let 기록;
  try {
    if (판 !== 기록판(fs.fstatSync(fd, { bigint: true }))) 보류('읽기 전에 복구 기록이 바뀜');
    기록 = JSON.parse(fs.readFileSync(fd, 'utf8'));
  } finally { fs.closeSync(fd); }
  function 기록확인() {
    if (폴더번호(보관) !== 보관번호 || 판 !== 기록판(fs.lstatSync(파일, { bigint: true }))) 보류('복구 중 기록이 바뀜');
  }
  if (기록?.버전 !== 2 || [기록.원래대기번호, 기록.원래날번호, 기록.목적날번호, 기록.원래번호, 기록.목적번호].some((id) => typeof id !== 'string' || !/^\d+\/[1-9]\d*$/.test(id))
    || 기록.목적날번호 === 기록.원래날번호) 보류('날짜 폴더 또는 기록의 번호가 다름');
  const 경로 = 묶음경로(원래날, 목적날, 기록.원래이름, 기록.실제이름);
  function 상태() {
    기록확인();
    if (폴더번호(목적날) !== 기록.목적날번호 || 대기번호(원래날) !== 기록.원래대기번호) 보류('대기 뿌리 또는 목적 날짜 폴더가 바뀜');
    const 중간 = 묶음번호(경로.중간), 최종 = 묶음번호(경로.최종);
    const 원래날번호 = 폴더번호(원래날);
    if (원래날번호 !== null && 원래날번호 !== 기록.원래날번호) 보류('같은 날짜에 다른 원본 폴더가 있음');
    const 원래 = 원래날번호 === null ? null : 묶음번호(경로.원래);
    if (원래 !== null && 원래 !== 기록.원래번호) 보류('원래 자리에 다른 폴더가 있음');
    if (원래날번호 !== null && 중간 === 기록.목적번호 && 최종 === null) return '이름 변경 전';
    if (중간 === null && 최종 === 기록.목적번호) return 원래 === null ? '정산 완료' : '정산 대기';
    보류('준비한 묶음과 현재 중간·최종 폴더 번호가 맞지 않음');
  }
  function 원본확인() {
    if (상태() !== '정산 대기') 보류('정산할 원래 폴더가 달라짐');
    return 기록.원래번호;
  }
  return { 파일, 기록, 상태, 원본확인, 기록확인 };
}

// 같은 날 두 드라이브에 이름이 모두 남아 있으면 C:의 정산 중인 껍데기는 되돌릴 자료가 아니다.
function 정산할원본(장부, 원래날, 목적날, 이름) {
  const 복구 = 복구상태(장부, 원래날, 목적날);
  return 복구?.기록.원래이름 === 이름 && 복구.상태() === '정산 대기';
}

function 이어하기(장부, 원래날, 목적날, 정산, 실제이름필터, 작업전확인) {
  const 복구 = 복구상태(장부, 원래날, 목적날);
  if (!복구) return false;
  const { 파일, 기록, 상태, 원본확인, 기록확인 } = 복구;
  if (실제이름필터 !== undefined && 실제이름필터 !== 기록.실제이름) return false;
  const 처음 = 상태();
  if (작업전확인 && !작업전확인()) 보류('작업 직전 보호 상태가 바뀜');
  if (처음 === '정산 대기') {
    원본확인();
    const 결과 = 정산(기록.원래이름, 기록.실제이름, 원본확인);
    if (결과?.뿌리지움 !== true || 상태() !== '정산 완료') 보류('원래 폴더의 연결 정리가 끝나지 않음');
  } else if (상태() !== 처음) 보류('작업 확인 중 복구할 폴더가 바뀜');
  기록확인();
  fs.unlinkSync(파일);
  return 처음 === '정산 대기';
}

module.exports = { 기록경로, 준비, 이어하기, 정산할원본 };
