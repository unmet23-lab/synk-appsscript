'use strict';

const { spawnSync } = require('node:child_process');

// 화면이나 업무 원문을 조회하지 않는다. 진짜 배정은 공용 차례에서만 한다.
function 후보조회(경로, 키) {
  const r = spawnSync('python', ['-B', '-X', 'utf8', require.resolve('./태스크차례.py'),
    경로, '--snapshot', 키], { windowsHide: true, timeout: 3000, encoding: 'utf8', maxBuffer: 16384 });
  if (r.status !== 0) return null;
  try {
    const { order, waiting, free } = JSON.parse(r.stdout);
    const 등록 = 키.split(',');
    if (!Array.isArray(order) || order.length !== 등록.length || new Set(order).size !== order.length ||
        !order.every(k => 등록.includes(k)) || !Number.isSafeInteger(waiting) || waiting < 0 ||
        !Number.isSafeInteger(free) || free < 0 || free > 등록.length) return null;
    return { 우선: order.join(''), 부하: waiting ? '대기중' : !free ? '만석' : free < 등록.length ? '일부사용' : '여유' };
  } catch { return null; }
}

// 같은 요청 안에서만 순번을 정한다. 수치가 없는 업무는 요청 분량으로만 대략 구분한다.
function 예상(글) {
  const 분량 = [...글.matchAll(/(\d{2,5})\s*자(?:\s|이내|이상|내외|로|$)/g)].at(-1);
  if (분량) return Number(분량[1]) >= 800 ? 100 : Number(분량[1]) <= 250 ? 35 : 60;
  if (/장문|상세 분석|업종별|각각.{0,16}(작성|써 줘)|심층/.test(글)) return 100;
  if (/한 줄|단답|숫자만|짧게/.test(글)) return 35;
  return 60;
}

function 배정순번(목록, 예상초) {
  if (예상초 !== undefined && (!Array.isArray(예상초) || 예상초.length !== 목록.length ||
      !Array.from(예상초).every(x => Number.isFinite(x) && x > 0))) throw Error('모든 업무의 예상초를 양수로 적어 주세요.');
  const 초 = 예상초 ?? 목록.map(예상);
  const 순번 = [];
  목록.map((_, i) => i).sort((a, b) => 초[b] - 초[a]).forEach((i, j) => { 순번[i] = j + 1; });
  return 순번;
}

function 후보정렬(후보, 우선) {
  if (!/^[a-z]+$/.test(우선 || '') || new Set(우선).size !== 우선.length ||
      !후보.every(x => 우선.includes(x.키))) return 후보;
  return [...후보].sort((a,b) => 우선.indexOf(a.키) - 우선.indexOf(b.키));
}

module.exports = { 후보조회, 배정순번, 후보정렬 };
