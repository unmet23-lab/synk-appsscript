'use strict';
// Company-side pilot only. No product-side credentials, browser automation, posting or mail.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {build,schemas}=require('../../desktop/src/solio-marketing.cjs');
const {새로읽기}=require('../사이트방문/솔리오.js');
const canon={
  brandName:'SYNK SHIFT',industry:'소프트웨어',products:'솔리오 PC',targetCustomers:'이메일로 케이크 주문을 받는 공방',
  customerPain:'주문 메일에서 빠진 조건을 다시 확인하는 일',conversionGoal:'무료 가상 주문 체험 시작',channels:'네이버 블로그',
  differentiators:'이미 받은 주문 메일에서 빠진 시간과 크기를 찾아 첫 답장 초안을 확인하는 장면'
};
const observed=[
  ['수요','공방 홈페이지','기업 행사 케이크 주문','요청서를 이메일로 받는 사례. 도입 의사는 미확인','https://www.cakemob.kr/estimate'],
  ['경쟁','베이크오더','케이크 주문 관리','웹에서 주문 옵션을 선택하는 맞춤 양식','https://www.bakeorder.com/'],
  ['경쟁','하이케이크','케이크 주문 관리','주문서 접수와 일정 관리 및 매장 노출','https://biz.hicake.co.kr/about.html']
].map(([구분,채널,주제,방식,주소])=>({확인일:'2026-12-19',구분,채널,주제,방식,반응:'',주소}));
const tables={마케팅근거:observed,홍보소재:[{상품:'솔리오 PC',질문:'딸기 케이크 주문 메일에서 빠진 두 가지는?',설명:'픽업 시간과 크기만 다시 묻는 답장 초안을 확인하세요.',행동:'가상 주문으로 무료 체험하기',주소:'https://synk.im/shift/solio/',사진:''}]};
function report(snapshot){
  const page=snapshot.pages.find(p=>p.label==='솔리오 한국어');
  if(!page||!snapshot.asOf)throw Error('솔리오 방문 자료를 확인하세요.');
  const today=snapshot.asOf.slice(0,10);
  const lines=['# 공방 주문 메일 첫 답장 실험','',snapshot.asOf+' 한국 시각에 읽은 한국어 솔리오 페이지 기록입니다. 홍보 글은 초안이며 게시하지 않았습니다.','',
    '| 날짜 | 방문 | 체험 시작 또는 조작 | 체험 마감 | 상담 화면 이용 | 연락 경로 클릭 |','|---|---:|---:|---:|---:|---:|'];
  const days=[];
  for(const r of page.days){
    const cells=[r.visits,...['cake_try','cake_finish','cake_consult','cake_contact'].map(k=>r.counts?.[k])];
    const complete=cells.every(v=>Number.isSafeInteger(v)&&v>=0);
    const comparable=r.date>'2026-12-16'&&r.date<today&&!r.first&&!r.limited&&complete;
    if(comparable)days.push(cells);
    lines.push('| '+[r.date+(comparable?'':' (참고)'),...cells.map(x=>x??'미측정')].join(' | ')+' |');
  }
  const sum=i=>days.reduce((s,d)=>s+d[i],0);
  lines.push('',days.length?'비교 가능한 온전한 '+days.length+'일 동안 방문 '+sum(0)+'회, 체험 시작 또는 조작 '+sum(1)+'회, 체험 마감 '+sum(2)+'회입니다.':'비교할 수 있는 온전한 날짜가 없습니다.',
    '당일, 공개 초기, 측정 누락과 한도 초과일은 비교에서 뺐습니다. 내부 확인이 섞일 수 있습니다. 서로 다른 행동을 나누어 전환율로 계산하지 않습니다.',
    '실제 문의 접수와 입금은 이 통계로 확인할 수 없습니다. 게시 전 기록이므로 홍보 성과로 세지 않습니다.','',
    '## 첫 실험','',
    '주문 메일 한 통을 예시로 보여 주고 픽업 시간과 크기만 묻는 답장을 무료로 연습할 수 있게 안내합니다. 게시할 때까지 실험 기간은 시작하지 않습니다.',
    '게시 후 첫 일주일은 방문과 체험을 따로 확인합니다. 방문이 없으면 노출 경로를 확인하고, 방문만 있으면 체험 링크 앞의 예시를 바꿔 봅니다. 체험이 생기면 실제 공방 문의 접수 여부를 대조합니다.',
    '가설을 비교하려면 같은 채널에서 대상이 겹치지 않는 두 안의 결과가 필요합니다. 현재 승자를 고르지 않습니다.');
  return lines.join('\n')+'\n';
}
function run(snapshot,parent){
  const dir=fs.mkdtempSync(path.join(parent,'공방첫답장-'));
  const cards=build({today:snapshot.asOf.slice(0,10),canon,tables,sites:[],files:[],state:{}});
  const plan=cards.find(c=>c.id==='order-promo-plan');
  const draft=cards.find(c=>c.id==='order-promo-copy');
  if(!draft||draft.blocked||!plan)throw Error('홍보 자료를 확인하세요.');
  const write=(name,data)=>fs.writeFileSync(path.join(dir,name),data,{flag:'wx',encoding:'utf8'});
  write('첫 실험.md',report(snapshot));
  write('홍보 문구 확인.txt',draft.detail);
  for(const f of plan.outputs)write(f.name,f.bytes);
  const csv=x=>'"'+x.replaceAll('"','""')+'"';
  for(const [name,rows] of Object.entries(tables)){
    const cols=schemas[name];
    write(name+'.csv','\uFEFF'+[cols,...rows.map(r=>cols.map(k=>r[k]))].map(line=>line.map(csv).join(',')).join('\r\n'));
  }
  return dir;
}
if(require.main===module){
  const parent=path.join(os.homedir(),'Documents','SYNK-보관함','솔리오마케팅');
  새로읽기().then(snapshot=>{fs.mkdirSync(parent,{recursive:true});console.log(run(snapshot,parent));})
    .catch(()=>{console.error('공개 측정 범위와 방문 통계, 저장 폴더를 확인하세요.');process.exitCode=1;});
}
module.exports={report,run,canon,tables};
