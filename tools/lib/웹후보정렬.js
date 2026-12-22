'use strict';

// 웹 도구는 업무 배정이나 대기열에 접근하지 않고 전달받은 순서만 적용한다.
function 후보정렬(후보, 우선) {
  if (!/^[a-z]+$/.test(우선 || '') || new Set(우선).size !== 우선.length ||
      !후보.every(x => 우선.includes(x.키))) return 후보;
  return [...후보].sort((a,b) => 우선.indexOf(a.키) - 우선.indexOf(b.키));
}

module.exports = { 후보정렬 };
