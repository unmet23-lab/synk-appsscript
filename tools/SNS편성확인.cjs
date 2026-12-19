'use strict';

// 읽기 전용. 후보는 예약이나 게시 승인이 아니다. 공개 직전에도 작업실과 직접 예약을 대조한다.
const fs = require('node:fs');
const path = require('node:path');
const { rowOf } = require('./게시장부.js');
const yt = require('./유튜브편성확인.cjs');
const groups = {
  주력: ['lab-instagram','lab-tiktok','lab-facebook'],
  시험: ['lab-uz-instagram','lab-mm-tiktok'],
  선별: ['lab-jp-instagram','yuhobuilds-instagram'],
  발매: ['pulse-instagram','pulse-tiktok','pulse-facebook'],
  복구: ['lab-vn-instagram'],
  재활용: ['synkbrief-instagram','synkbrief-tiktok'],
  휴식: ['lab-vn-tiktok','lab-id-tiktok','lab-th-tiktok','lab-mx-tiktok','lab-kz-tiktok','lab-kh-tiktok',
    'lab-np-facebook','lab-kh-facebook','lab-lk-facebook'],
  시연: ['yuhokorean-instagram','yuhokorean-tiktok','yuhokorean-facebook','politics-facebook']
};
const groupOf = Object.fromEntries(Object.entries(groups).flatMap(([g, keys]) => keys.map(k => [k,g])));
const trials = {
  'lab-uz-instagram': [19,26].map(day => '2026-12-' + day + 'T13:00:00+05:00'),
  'lab-mm-tiktok': [21,28].map(day => '2026-12-' + day + 'T21:00:00+06:30')
};
const start = Date.parse('2026-12-18T14:00:00+09:00'), end = Date.parse('2027-01-01T14:00:00+09:00');
function accountLink(key, address, accounts) {
  const row = accounts[key];
  if (!Object.hasOwn(accounts,key) || row.visitTag !== key || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(key)
      || !key.endsWith('-'+row.platform) || !(Object.hasOwn(groupOf,key) || Object.hasOwn(yt.groupOf,key))) {
    throw Error('계정 원장을 확인하세요. ' + key);
  }
  const url = new URL(address);
  if (url.origin !== 'https://synk.im' || url.username || url.password || url.searchParams.has('synk_ref')
      || url.searchParams.has('nocount') || ['qa','self','launch-check'].includes(url.searchParams.get('from'))) {
    throw Error('공식 공개 주소만 사용하세요.');
  }
  url.searchParams.set('from',key);
  return url.href;
}
function plan(now, rows) {
  if (!Number.isFinite(now)) throw Error('시각 확인 필요');
  const slots = [];
  for (const [account, dates] of Object.entries(trials)) for (const local of dates) {
    const t = Date.parse(local);
    const hits = rows.filter(r => r.account === account && r.time === t);
    const action = now >= end ? '시험 종료' : now < start ? '시작 전' : t <= now ? '마감'
      : hits.length > 1 ? '중복 확인' : hits.length ? (hits[0].state === '원고' ? '기존 편 확인' : '신규 제외')
      : t - now <= 5 * 86400000 ? '제작 후보' : '대기';
    slots.push({account, local, 한국: new Date(t+9*3600000).toISOString().slice(0,16), action, 기존: hits});
  }
  const active = rows.filter(r=>!['보류','지움','취소됨','제외'].includes(r.state));
  const check = active.filter(r => ['휴식','시연'].includes(groupOf[r.account]) ||
    (trials[r.account] && (!trials[r.account].some(s=>Date.parse(s)===r.time) || (now>=end && r.state!=='게시됨'))) ||
    (r.account==='lab-vn-instagram' && (r.folder!=='LAB_손글씨이름_바오_vi_20261212' || r.time!==Date.parse('2026-12-19T06:00:00Z'))));
  return { slots, 확인필요: check, 선별대조: active.filter(r=>['선별','발매','재활용','복구'].includes(groupOf[r.account])) };
}
function inspect(dir) {
  const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const accounts = read(path.join(dir,'sns-계정.json')).accounts;
  for (const key of [...Object.keys(groupOf),...Object.keys(yt.groupOf)]) {
    accountLink(key,'https://synk.im/',accounts);
    if (groupOf[key] && (Boolean(accounts[key].dailyLine)!==(groupOf[key]==='주력') ||
        Boolean(accounts[key].dailyBlocked)!==(groupOf[key]==='휴식'))) throw Error('계정 정기 편성 확인 필요 '+key);
  }
  const rows = [];
  for (const folder of fs.readdirSync(dir)) {
    const post=path.join(dir,folder,'게시'), draft=path.join(post,'준비.json'), result=path.join(post,'게시결과.json');
    if (!fs.existsSync(draft)) continue;
    const b=read(draft);
    for (const p of b.판 || []) {
      const time=Date.parse(p.시각);
      if (!Object.hasOwn(groupOf,p.계정) || !Number.isFinite(time) || time<start) continue;
      const rec=fs.existsSync(result) ? rowOf(read(result).판,p.계정) : null;
      rows.push({folder, account:p.계정, time, state:rec?.상태 || (b.자동등록중지 || p.자동등록중지 ? '제외' : '원고')});
    }
  }
  return rows;
}
if (require.main===module) {
  const dir=path.join(__dirname,'../docs/마케팅');
  const [key,address]=process.argv.slice(2);
  if (key) console.log(accountLink(key,address,require(path.join(dir,'sns-계정.json')).accounts));
  else console.log(JSON.stringify({...plan(Date.now(),inspect(dir)),전환편성:require('./SNS전환/편성.cjs').forNetwork('social')},null,2));
}
module.exports={groups,groupOf,trials,start,end,plan,inspect,accountLink};
