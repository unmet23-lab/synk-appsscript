'use strict';

// 12월 18일 편성 담당자가 보는 읽기 전용 표. 게시 권한이나 예약을 만들지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const { rowOf } = require('./게시장부.js');
const start = Date.parse('2026-12-18T14:00:00+09:00');
const end = Date.parse('2027-01-01T14:00:00+09:00');
const groups = {
  주력: ['synkbrief', 'yuhobuilds', 'lab', 'pulse'],
  시험: ['lab-us', 'lab-br'],
  선별: ['lab-jp', 'lab-tw'],
  공식발매: ['lab-au', 'lab-ca'],
  데모: ['yuhokorean', 'politics'],
  휴식: ['lab-np','lab-nz','lab-uz','lab-mx','lab-vn','lab-in','lab-my','lab-mm','lab-id','lab-py','lab-th','lab-ph','lab-kg','lab-lk'],
};
const groupOf = Object.fromEntries(Object.entries(groups).flatMap(([g, names]) => names.map(n => [n + '-youtube', g])));
const trials = {
  'lab-us-youtube': [19,22,25,28].map(day => '2026-12-' + day + 'T21:00:00-05:00'),
  'lab-br-youtube': [19,22,24,26,28,30].map(day => '2026-12-' + day + 'T13:00:00-03:00'),
};
const kst = t => new Date(t + 9 * 3600000).toISOString().slice(0,16).replace('T',' ');
function plan(now, rows = []) {
  if (!Number.isFinite(now)) throw new Error('시각을 확인하세요.');
  const phase = now < start ? '시작 전' : now >= end ? '시험 종료' : '시험 중';
  const slots = [];
  for (const [account, dates] of Object.entries(trials)) {
    for (const local of dates) {
      const t = Date.parse(local);
      const hits = rows.filter(r => r.account === account && r.time === t);
      let action = '대기';
      if (phase !== '시험 중') action = phase;
      else if (t <= now) action = '마감';
      else if (hits.length > 1) action = '중복 확인';
      else if (hits.length) action = hits[0].state === '원고' ? '기존 편 확인' : '신규 제외';
      else if (t - now <= 5 * 86400000) action = '제작 후보';
      slots.push({account, local, 한국: kst(t), action, 기존: hits.map(h => [h.folder,h.state])});
    }
  }
  const other = rows.filter(r => trials[r.account] && r.time >= start && !trials[r.account].some(s => Date.parse(s) === r.time));
  return {한국: kst(now), phase, slots, 시험표밖: other};
}
function inspect(dir) {
  const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/, ''));
  const accounts = read(path.join(dir,'sns-계정.json')).accounts;
  for (const [key, group] of Object.entries(groupOf)) {
    const a = accounts[key];
    if (a?.platform !== 'youtube' || Boolean(a.dailyBlocked) !== (group === '휴식') ||
        (group !== '주력' && a.dailyLine)) throw new Error('유튜브 계정 원장 확인 필요 ' + key);
  }
  const rows = [];
  for (const folder of fs.readdirSync(dir)) {
    const post = path.join(dir,folder,'게시'), ready = path.join(post,'준비.json'), result = path.join(post,'게시결과.json');
    if (!fs.existsSync(ready)) continue;
    const draft = read(ready);
    for (const p of draft.판 || []) {
      if (!trials[p.계정]) continue;
      const time = Date.parse(p.시각);
      if (!Number.isFinite(time)) throw new Error('공개 시각 확인 필요 ' + folder);
      if (time < start) continue;
      const row = fs.existsSync(result) ? rowOf(read(result).판,p.계정) : null;
      const excluded = p.돌림 || p.자동등록중지 || draft.자동등록중지;
      rows.push({folder, account:p.계정, time, state:row?.상태 || (excluded ? '제외' : '원고')});
    }
  }
  return rows;
}
if (require.main === module) {
  const info = plan(Date.now(),inspect(path.join(__dirname,'../docs/마케팅')));
  info.전환편성 = require('./SNS전환/편성.cjs').forNetwork('youtube');
  console.log(JSON.stringify(info,null,2));
}
module.exports = { groupOf, start, end, trials, plan, inspect };
