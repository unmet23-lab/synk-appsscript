'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// 원문, 모델 자유문, 개인 비서 파일을 읽지 않는다. 전날 회사 보고의 검증된 숫자만 아침 보고 두 형식에서 공유한다.
function morning(day, dir=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅','뮤즈')) {
  const date=new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
  const file=path.join(dir,date+'.요약.json');
  if(!fs.existsSync(file))return '전날 홍보 보고서 미수신';
  try{
    const v=JSON.parse(fs.readFileSync(file,'utf8'));
    const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
    if(v.date!==date||!['received','newItems','research','held','reviews','positive','stopped','sources'].every(k=>valid(v[k]))||
      v.received>4||v.positive+v.stopped>v.reviews||!['뮤즈','PC'].includes(v.owner))throw Error();
    const focus=v.top&&/^[a-z0-9_-]{1,62}$/i.test(v.top.id)&&valid(v.top.comments)
      ?' / '+v.top.id+' 7일 댓글 '+v.top.comments:'';
    return '그록 '+v.received+'/4, 당일 출처 확인 '+v.newItems+'건(조사 전용 '+v.research+'), 기획 보류 '+v.held+', 48시간 재평가 '+v.reviews+'건(추가 검토 '+v.positive+', 중단 '+v.stopped+')'+
      ' / '+(v.owner==='뮤즈'?'뮤즈':'뮤즈 대신 PC')+' '+(valid(v.pending)?'답장 대기 '+v.pending+'건':'승인함 미확인')+
      focus+(v.sources?' / 해외 조사 보충 '+v.sources+'종':'')+(v.incomplete===true?' / 일부 미확인':'');
  }catch{return '전날 홍보 집계 확인 필요';}
}
function snapshot(date,context,fallback,incomplete){
  const {data,ranked,followup}=context;
  const list=data.재평가||[];
  const top=(data.계정별성과||[]).filter(x=>x.기간[0]?.댓글집계수===x.기간[0]?.게시물&&x.기간[0]?.댓글>0)
    .sort((a,b)=>b.기간[0].댓글-a.기간[0].댓글)[0];
  return {date,owner:fallback?'PC':'뮤즈',received:data.오늘웹봇수??0,held:ranked.filter(x=>x.plan).length,
    newItems:ranked.filter(x=>x.day===date).length,research:ranked.filter(x=>x.day===date&&x.row.상태==='조사 전용').length,
    pending:followup?.문의답장승인대기??null,reviews:list.length,positive:list.filter(x=>['추가 조사','후속 검토'].includes(x.판정)).length,
    stopped:list.filter(x=>x.판정==='중단').length,sources:Object.values(data.해외조사).filter(x=>x.보충).length,
    top:top?{id:top.계정,comments:top.기간[0].댓글}:null,incomplete};
}
module.exports={morning,snapshot};
