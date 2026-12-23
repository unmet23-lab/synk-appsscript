'use strict';

// 완료가 확인된 웹 전송만 집계한다. 재시도와 읽기, 실패는 성공 표본에 섞지 않는다.
const 하루 = 86400000;
const 초 = ms => Math.round(ms / 100) / 10;
const 기준초 = 100;

// 번호표는 초 단위의 배정 가능 시각이다. 미래 표와 마지막 갱신 시각은 대기에 넣지 않는다.
function 대기지연(문자열, 지금) {
  let 최장초 = 0, 지연건수 = 0;
  for (const 행 of 문자열.split(/\r?\n/)) {
    const 번호 = Number(/^\s*\d+\. (\d+)_/.exec(행)?.[1]);
    if (!Number.isSafeInteger(번호) || 번호 <= 0) continue;
    const 초수 = Math.floor(지금 / 1000) - 번호;
    최장초 = Math.max(최장초, 초수);
    if (초수 >= 기준초) 지연건수++;
  }
  return { 기준초, 지연건수, 최장초 };
}
function 요약(행) {
  const 대기 = 행.map(x => x.배정 - x.접수).sort((a,b) => a-b);
  const 평균 = f => 행.length ? 초(행.reduce((합,x) => 합 + f(x), 0) / 행.length) : null;
  return { 건수: 행.length, 평균배정초: 평균(x => x.배정-x.접수),
    최장배정초: 대기.length ? 초(대기.at(-1)) : null,
    지연건수: 대기.filter(ms => ms >= 기준초 * 1000).length,
    상위95배정초: 행.length ? 초(대기[Math.ceil(행.length * .95)-1]) : null,
    평균등록전초: 평균(x => x.등록-x.접수), 평균회수초: 평균(x => x.끝-x.접수) };
}

// 계정별 겹친 구간을 한 번만 센다. 경계가 맞닿으면 먼저 끝난 것으로 처리한다.
function 동시성(행, 키, 지금) {
  const 점 = 행.flatMap(x => [[Math.max(지금-하루,x.시작),x.키,1],[x.끝,x.키,-1]])
    .sort((a,b) => a[0]-b[0] || a[2]-b[2]);
  const 사용 = new Map(), 합 = Object.fromEntries(키.map(k => [k,0]));
  let 전 = 지금-하루, 최대 = 0, 전체 = 0;
  for (const [때,k,증감] of 점) {
    if (때 > 전) {
      최대 = Math.max(최대, 사용.size);
      if (사용.size === 키.length) 전체 += 때-전;
      for (const id of 사용.keys()) 합[id] += 때-전;
    }
    const 수 = (사용.get(k) || 0) + 증감;
    if (수) 사용.set(k,수); else 사용.delete(k);
    전 = 때;
  }
  return { 최대동시계정: 최대, 전체동시초: 초(전체),
    계정별: Object.fromEntries(키.map(k => [k, { 실행초: 초(합[k]), 하루비율: Math.round(합[k]/하루*10000)/100 }])) };
}

function 성능집계(기록, 키, 지금) {
  const 고유 = new Map();
  for (const { x, k, 시각 } of 기록) {
    if (x.할일 !== '보내기' || x.결과 !== '받음' || !키.includes(k)) continue;
    const 끝 = x.회수시각 ?? 시각;
    if (!Number.isFinite(끝) || 끝 <= 지금-하루 || 끝 > 지금 || !Number.isFinite(x.전송시도) ||
        x.전송시도 <= 0 || x.전송시도 >= 끝) continue;
    if (!고유.has(x.태스크)) 고유.set(x.태스크, { 키:k, 시작:x.전송시도, 끝,
      배정:x.배정시각, 등록:x.대기시작, 접수:x.접수시각, 부하:x.접수부하, 방식:x.접수방식 });
  }
  const 전송 = [...고유.values()];
  const 행 = 전송.filter(x => [x.접수,x.등록,x.배정].every(Number.isFinite)
    && 0 < x.접수 && x.접수 <= x.등록 && x.등록 <= x.배정 && x.배정 <= x.시작);
  const 분류 = (필드,값) => Object.fromEntries(값.map(v => [v, 요약(행.filter(x => x[필드] === v))]));
  return { ...요약(행), 전송표본: 전송.length, ...동시성(전송,키,지금),
    혼잡별: 분류('부하',['여유','일부사용','만석','대기중','미상']), 방식별: 분류('방식',['단건','독립','동시']) };
}
module.exports = { 성능집계, 대기지연 };
