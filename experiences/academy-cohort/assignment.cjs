'use strict';
// 의뢰 검토 전용. 날짜와 금액은 가상 사례이며 정산 전표나 계약을 만들지 않는다.
const fs=require('node:fs');
const path=require('node:path');
const {topics}=require('./core.js');
const date=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function check(person,job){
  if(!person?.recognized)return '인정 전';
  if(person.suspended!==false)return '명칭과 배정 중단';
  if(!topics.includes(job.topic)||person.topic!==job.topic)return '과목 불일치';
  if(!date(job.day)||!date(person.from)||!date(person.until)||job.day<person.from)return '인정 기간 확인';
  const t=new Date(person.from);const n=t.getUTCDate();
  t.setUTCDate(1);t.setUTCMonth(t.getUTCMonth()+6);
  const last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();
  t.setUTCDate(Math.min(n,last));
  if(person.until>t.toISOString().slice(0,10))return '6개월 초과';
  if(job.day>=person.until)return '인정 만료';
  if(person.available!==true || person.recent!==true)return '일정 또는 최근 실행 기록 미확인';
  return '';
}
function model(j){
  const amounts=[j.fee,j.design,j.operations,j.followup,j.travel,j.minutes,j.admin];
  if(!amounts.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000)||!j.minutes||!j.fee||
    !['본인','SHIFT','신규'].includes(j.material)||!['개인','회사'].includes(j.payee))throw Error('금액, 시간 또는 교안 구분을 확인하세요.');
  const issue=check(j.main,j);
  const reserve=j.main?.id===j.backup?.id?'동일인':check(j.backup,j);
  const ratio=j.payee==='개인'||j.material==='신규'?null:j.material==='본인'?75:70;
  const share=ratio===null?null:j.fee*ratio/100;
  const company=share===null?null:j.fee-share;
  const low=share!==null && 60*share<150000*j.minutes;
  const reasons=[issue,reserve?'대체자 '+reserve:'',j.day<'2028-01-01'?'배정 검토 시기 전':'',
    j.agreed!==true?'고객과 세부 조건 미합의':'',low?'시간당 강사 몫 15만 원 미만, 견적 재협의':'',
    j.material==='신규'?'설계비 별도 협의':'',j.payee==='개인'?'기관 직접 지급':'',
    share!==null&&!Number.isInteger(share)?'원 미만 처리 협의':''].filter(Boolean);
  return {share,company,low,ratio,reasons,hour:share===null?null:Math.floor(share*60/j.minutes),
          adminOver:j.admin>120,review:reasons.length?'보류':'모의 검토 가능'};
}
const person={id:'T01',recognized:true,suspended:false,topic:'지원사업',from:'2028-01-01',until:'2028-07-01',available:true,recent:true};
const standard={day:'2028-03-14',main:person,backup:{...person,id:'T02'},agreed:true,topic:'지원사업',minutes:240,fee:1000000,material:'본인',payee:'회사',operations:80000,followup:30000,travel:0,design:0,admin:110};
const samples=[standard,{...standard,material:'SHIFT'},{...standard,payee:'개인',main:{...person,recognized:false}},
 {...standard,material:'신규',design:350000,main:{...person,topic:'견적서'},admin:155},
 {...standard,material:'SHIFT',minutes:180,fee:540000,day:'2028-07-01'}];
function table(){
 const header='의뢰번호,일자,과목,주강사,인정시작,만료일제외,대체자,대체인정시작,대체만료일제외,교안,수령인,강의분,강의료원,별도설계비,운영비,후속지원비,교통비,강사비율%,강사몫,회사잔여원가차감전,강사시간당,운영분,2시간초과,판정,사유,정산기준일,준비분,연락분,자료분,후속분,정산분,실제합계분,재시연사유,명칭중단사유';
 const data=samples.map((j,i)=>{
   const x=model(j);
   return ['연습0'+(i+1),j.day,j.topic,j.main.id,j.main.from,j.main.until,j.backup.id,j.backup.from,j.backup.until,j.material,j.payee,j.minutes,j.fee,j.design,j.operations,j.followup,j.travel,x.ratio,x.share,x.company,x.hour,j.admin,x.adminOver?'초과':'이내',x.review,x.reasons.join(' / ').replaceAll(',',' '),'미합의',...Array(8).fill('')].join(',');
 });
 return {header,data};
}
if(require.main===module){
 const dir=process.argv[2];fs.mkdirSync(dir,{recursive:true});const {header,data}=table();
 const save=(name,lines)=>fs.writeFileSync(path.join(dir,name+'.csv'),'\uFEFF'+[header,...lines].join('\r\n')+'\r\n',{flag:'wx'});
 save('가상 의뢰 대조표',data);save('실제 첫 다섯 건 기록용',samples.map((_,i)=>'실제0'+(i+1)+','.repeat(header.split(',').length-1)));
}
module.exports={model,samples,table};
