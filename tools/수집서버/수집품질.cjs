'use strict';
// 파일을 받았는지와 검색 근거가 있는지를 따로 센다. 원본과 수신 장부는 바꾸지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const { jobs } = require('./목록.json');
const { 쉬는회차 } = require('./lib/목록.mjs');
const 서울날 = ms => new Date(ms + 32400000).toISOString().slice(0,10);
const 미검색 = /\[검색 미완료\]|검색(?:\s*(?:기능|도구|을|를|이|가|은|는|실제로|직접|수행|진행|실행|시도|할 수|할))*(?:\s*)(?:하지 않|되지 않|못했|하지 못|사용할 수 없|미수행|없었|없음)|원문.{0,20}(?:검증하지 못|직접 열지 못|확인할 수 없)|실제.{0,16}검색 없이|did not search|unable to (?:search|browse)/i;

function 판정(text) {
  const 상태 = /^- 결과: (ok|empty), 카드 (\d+)장/m.exec(text);
  const 보고 = text.split(/^## 보고\s*$/m)[1]?.split(/^## 카드\s*$/m)[0] || '';
  const 근거 = 보고.split(/^열지 못한 곳:/m)[0].trim();
  const 수 = Number(상태?.[2]);
  if (!상태 || !근거 || (수 > 0) !== (상태[1] === 'ok')) return '형식 확인';
  if (미검색.test(근거)) return '검색 미완료';
  if (!수) return /https?:\/\/[^\s/]+\.[^\s/]+/i.test(근거) && /검색어|검색한|검색함|검색했/.test(근거)
    ? '검색 기록 있음, 후보 없음' : '검색 근거 부족';
  const 카드 = text.split(/^## 카드\s*$/m)[1]?.split(/^### \d+\. /m).slice(1) || [];
  if (카드.length !== 수 || 카드.some(c => !/^- 공식 원문: https?:\/\/[^\s/]+\.[^\s/]+/m.test(c))) return '카드 출처 확인';
  return '원문 대조 대상';
}

function 점검(c, now = Date.now()) {
  const rows = [];
  for (const job of jobs.filter(x => x.who === 'gemini' && ['content','info'].includes(x.section))) {
    const dir = job.section === 'content' ? c.수요뿌리 : c.path뿌리;
    if (쉬는회차(job, now)) rows.push({회차: job.id, 상태: '쉬는 조사('+job.pausedFrom.slice(0,10)+'부터). 없는 것이 정상이니 대신 찾지 않는다. '+job.pauseReason});
    for (const date of [서울날(now-86400000), 서울날(now)]) for (const time of job.schedule.times) {
      const slot = Date.parse(date+'T'+time+':00+09:00'), age = now - slot;
      if (age < 0 || age >= 86400000 || 쉬는회차(job, slot)) continue;
      const file = path.join(dir,date,'서버_'+job.id+'-'+time.replace(':','')+'.md');
      let 상태;
      try {
        const text = fs.readFileSync(file,'utf8');
        상태 = text.split(/\r?\n/,1)[0] === '# 서버 수집 '+job.id+' '+date+' '+time ? 판정(text) : '회차 불일치';
      } catch (e) {
        상태 = e.code !== 'ENOENT' ? '읽기 실패' : age < 90*60000 ? '수신 대기' : '미수신';
      }
      rows.push({회차: job.id+'@'+date+'T'+time, 상태});
    }
  }
  return rows;
}
module.exports = {판정,점검};
if (require.main === module) {
  const {공용작업본} = require('../lib/공용작업본.js');
  const root = path.join(공용작업본(path.resolve(__dirname,'../..')),'.tmp');
  console.log(JSON.stringify(점검({
    수요뿌리:process.env.SYNK_SCAN_ROOT || path.join(root,'수요스캔'),
    path뿌리:process.env.SYNK_PATH_REFRESH_ROOT || path.join(root,'path자료'),
  }),null,2));
}
