'use strict';
/* 카드: 봇이 일하는 때. 화면에는 서지 않고, 봇마다 켬과 시각과 강도를 적어 둔다. 앱의 시계가 이것을 보고 돈다.
   그 봇의 줄이 아직 없으면 쉬는 중으로 본다. 화면이 처음 뜰 때 쓰시던 값을 넘겨 적으면 그때부터 돈다 */
const {BOTS, OWN} = require('../standard/solio-card.cjs');
const {why} = require('../standard/solio-why.cjs');

const HM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const row = r => typeof r?.on === 'boolean' && typeof r.time === 'string' && HM.test(r.time) && [0, 1, 2].includes(r.lv);

module.exports = () => ({
  id: 'bot-hours', name: '봇이 일하는 때', bot: 'guard', place: 'hidden', goes: 'none',
  edits: {
    set(d, input) {
      const {bot, on, time, lv} = input ?? {};
      if (!BOTS.includes(bot) || !row({on, time, lv})) throw why('BAD_VALUE', {what: '봇이 일하는 때'});
      return {...d, bots: {...d.bots, [bot]: {on, time, lv}}};
    },
  },
  keeps: {v: 1, empty: () => ({bots: {}}), good: d => (d.bots && typeof d.bots === 'object' && !Array.isArray(d.bots) ? {data: {...d, bots: Object.fromEntries(Object.entries(d.bots).filter(([b, r]) => BOTS.includes(b) && row(r)))}} : null)},
  stops: ['BAD_VALUE'], undo: {no: '같은 자리에서 다시 고르시면 됩니다.'},
});
/* 표준이 묻는 두 가지. 강도는 하 1, 중 2, 상 3이고 쉬는 중은 0이다. seen은 이 카드를 peek한 것 */
module.exports.levelOf = (seen, bot) => { const r = seen?.data.bots[bot]; return r?.on ? r.lv + 1 : 0; };
module.exports.clockOf = (seen, bot) => seen?.data.bots[bot]?.time ?? OWN;
