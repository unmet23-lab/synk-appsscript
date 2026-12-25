'use strict';
/* 솔리오 표준의 카드 목록. 새 기능은 이 폴더에 파일 하나를 쓰고 여기에 한 줄을 더한다. 쓰는 법은 docs/솔리오_표준.md
   한 장을 읽다 틀리면 그 기능만 꺼진다. 한 줄을 빼면 그 기능이 꺼지고, 저장해 둔 자료는 그대로 남는다 */
const CARDS = Object.freeze({
  'bot-hours': () => require('./bot-hours.cjs'),
  'site-watch': () => require('./site-watch.cjs'),
});
/* io는 카드가 바깥에 하는 일의 묶음이다(../standard/host.cjs). failed(이름, 오류)는 읽지 못한 카드를 기록에 남긴다 */
module.exports = (io, failed = () => {}) => Object.entries(CARDS).flatMap(([id, load]) => { try { return [load()(io)]; } catch (error) { failed(id, error); return []; } });
module.exports.IDS = Object.freeze(Object.keys(CARDS));
