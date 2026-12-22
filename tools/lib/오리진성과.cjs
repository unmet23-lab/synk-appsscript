'use strict';
const { 부서들 } = require('./부서정의.cjs');
const 판밖 = require('./오리진판밖.cjs');

const 기준 = Object.freeze({ 관찰일수: 14, 최소방문: 20, 폐기최소방문: 60, 확장전환율: 0.2, 수정하한전환율: 0.05, 최소핵심행동: 5, 결측한도: 0.3, 폐기주소일수: 7 });
const 하루 = 86400000;
const 한국날 = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const 빈값 = () => ({ 검수: 0, 첫통과: 0, 수정통과: 0, 수정횟수: 0, 미통과: 0, 제외: 0 });

// 카드 수와 검수 횟수는 다르다. 재검수는 별개 결과로 세고 생략, 미확인, 대체 통과는 분모에서 뺀다.
// 판 밖에서 닫은 장을 다시 열어 고친 회차의 판정도 구현 회차의 검수가 아니라 뺀다(오리진판.js 숫자와 같은 규칙).
function 검수집계(장들, 지금ms) {
  const 끝 = 한국날(지금ms), 시작 = 한국날(지금ms - (기준.관찰일수 - 1) * 하루);
  const 전체 = 빈값(), 업무별 = {};
  for (const 장 of 장들) {
    const 부서 = 부서들.includes(장.머리?.부서) ? 장.머리.부서 : 'ALL';
    for (const [i, e] of (장.기록 || []).entries()) {
      if (e.이전 !== '검수중' || !Number.isFinite(e.ms) || e.ms > 지금ms || e.날 < 시작 || e.날 > 끝) continue;
      if (판밖.판밖회차줄인가(장, i - 1)) continue;
      const 값 = e.덧말?.검수;
      const 횟수 = /^고쳐서 통과\(([1-9]\d*)회\)$/.exec(값)?.[1];
      for (const x of [전체, 업무별[부서] ??= 빈값()]) {
        if (e.상태 === '설계중' && 값 === '통과 못 함') x.미통과++;
        else if (e.상태 === '반영됨' && 값 === '첫 검수 통과') x.첫통과++;
        else if (e.상태 === '반영됨' && Number.isSafeInteger(Number(횟수))) {
          x.수정통과++;
          x.수정횟수 += Number(횟수);
        } else { x.제외++; continue; }
        x.검수++;
      }
    }
  }
  return { 시작, 끝, 전체, 업무별 };
}

module.exports = { 기준, 검수집계 };
