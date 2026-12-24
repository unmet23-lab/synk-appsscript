'use strict';
/* 견본: 봇이 일하는 때 */
module.exports = {
  saved: {bots: {guard: {on: true, time: '22:30', lv: 1}}},
  edits: [
    ['set', {bot: 'guard', on: false, time: '07:00', lv: 0}, m => m.bots.guard.on === false && m.bots.guard.time === '07:00' && m.bots.guard.lv === 0],
    ['set', {bot: 'mkt', on: true, time: '23:00', lv: 2}, m => m.bots.mkt.lv === 2 && m.bots.guard.time === '22:30'],
  ],
  badEdits: [['set', {bot: 'nobody', on: true, time: '23:00', lv: 1}], ['set', {bot: 'guard', on: true, time: '25:00', lv: 1}], ['set', {bot: 'guard', on: 1, time: '23:00', lv: 1}], ['set', {bot: 'guard', on: true, time: '23:00', lv: 3}], ['set', undefined], ['set', null], ['set', {bot: 'guard', on: true, time: ['23:00'], lv: 1}]],
};
