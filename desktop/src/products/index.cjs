'use strict';
// 솔리오 PC에 붙는 제품 명세 목록(솔리오 통합 합류 설계 5-3절). 제품마다 한 줄이다: require('./<key>.manifest.cjs').
module.exports = Object.freeze([
  require('./std.manifest.cjs'), // 솔리오 표준. 봇의 기능은 모두 이 하나로 들어온다
]);
