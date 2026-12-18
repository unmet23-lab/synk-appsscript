'use strict';
const reasons=['구독 만료','장부 미확인','한도 소진','연결 점검 실패','첫 사용 한도 미확인','한도 미확인','날짜 변경','응답 형식 오류','시간 초과','응답 실패','대상 변경','원인 미기록','재시도 미완료'];
function cause(diagnosis,failures){
  if(failures.includes('뮤즈 검토 형식'))return '응답 형식 오류';
  if(failures.includes('뮤즈 시간 초과'))return '시간 초과';
  if(failures.includes('뮤즈'))return '응답 실패';
  return reasons.includes(diagnosis?.code)?diagnosis.code:'한도 미확인';
}
function next(previous,day,mode,reason){
  const owner=reason?'PC':'뮤즈';
  const first=previous?.first||{mode,owner,reason};
  const prior=previous?.fallback||reason;
  const repaired=!reason&&previous?.latest?.owner==='PC'?mode:previous?.repaired;
  return {day,first,latest:{mode,owner,reason},fallback:prior,repaired,autoTried:!!previous?.autoTried,attempt:reason?previous?.attempt:undefined};
}
function describe(v){
  if(!reasons.includes(v?.fallback))return '';
  const label=v.first?.owner==='PC'?'최초 PC 대체':'중간 PC 대체';
  const result=['자동','수동','예약'].includes(v.repaired)?', '+v.repaired+' 복구 완료'+
    (v.latest?.owner==='PC'&&reasons.includes(v.latest.reason)?', 이후 PC 대체 ('+v.latest.reason+')':''):'';
  const attempt=v.latest?.owner==='PC'&&reasons.includes(v.attempt)?', 자동 복구 보류 ('+v.attempt+')':'';
  return label+' ('+v.fallback+')'+result+attempt;
}
module.exports={cause,next,describe};
