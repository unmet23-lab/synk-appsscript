'use strict';
// 수업과 성장 원본은 읽기 전용이다. 선발, 결제나 수료 판정을 하지 않는다.
const Studio=((A,G)=>{
 const check=(v,s='입력 범위를 확인하세요.')=>{if(!v)throw Error(s)};
 const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
 const fmt=n=>(n===0?0:n).toLocaleString('ko-KR',{maximumFractionDigits:2}),won=n=>fmt(n)+'원';
 const change=(n,u)=>n===0?'변화 없음':(Math.abs(n)<0.01?'0.01'+u+' 미만':fmt(Math.abs(n))+u)+(n>0?' 감소':' 증가');
 const times=['minutes0','minutes1','prep','teach','follow'];
 function numbers(x,names){
   check(object(x)&&Object.keys(x).length===names.split(' ').length&&names.split(' ').every(k=>Object.hasOwn(x,k)),'입력 항목을 확인하세요.');
   const v={};
   for(const [k,s] of Object.entries(x)){
     if(k==='mode'){check(['plan','actual'].includes(s),'예상과 실제 중 하나를 선택하세요.');v.mode=s;continue;}
     const re=times.includes(k)?/^\d{1,6}(?:\.\d{1,2})?$/:/^\d{1,11}$/;
     check(typeof s==='string'&&re.test(s),'빈칸과 단위를 확인하세요. 시간은 소수점 둘째 자리까지, 건수와 금액은 정수로 적습니다.');
     v[k]=Number(s);
   }
   return v;
 }
 function impact(x){
   const v=numbers(x,'topic days minutes0 minutes1 cost0 cost1 n0 n1 err0 err1 uses startCost');
   check(v.topic<Math.min(A.topics.length,10)&&String(v.topic)===x.topic&&v.days>=1&&v.days<=3650,'업무와 관찰 일수를 확인하세요.');
   check(v.n0>0&&v.n1>0&&v.n0<=1e6&&v.n1<=1e6&&v.err0<=v.n0&&v.err1<=v.n1,
     '오류율은 전후 각각 한 건 이상 관찰한 뒤 계산합니다. 오류가 난 건수는 확인한 건수를 넘을 수 없습니다.');
   check(v.uses<=v.n1,'실제 사용한 건수는 수업 뒤 확인한 건수를 넘을 수 없습니다.');
   const min=Math.round(v.minutes0*100)-Math.round(v.minutes1*100);
   const cost=(v.cost0-v.cost1)*v.uses,net=cost-v.startCost;
   check(Number.isSafeInteger(cost)&&Number.isSafeInteger(net),'금액과 건수를 확인하세요.');
   const rate=(n,d)=>fmt(n)+'건 / '+fmt(d)+'건 ('+fmt(n*100/d)+'%)';
   return ['같은 업무를 다시 해 본 결과',A.topics[v.topic]+'   관찰 '+v.days+'일   실제 적용 '+fmt(v.uses)+'건','',
     '한 건 소요 시간   '+fmt(v.minutes0)+'분 → '+fmt(v.minutes1)+'분',
     '한 건 직접비   '+won(v.cost0)+' → '+won(v.cost1),
     '오류가 난 건   '+rate(v.err0,v.n0)+' → '+rate(v.err1,v.n1),
     '오류율   '+change((v.err0/v.n0-v.err1/v.n1)*100,'%포인트'),'',
     '실제 적용 건수로 추산한 시간   '+change(min*v.uses/100,'분'),
     '직접비 변화   '+change(cost,'원')+'   도입비   '+won(v.startCost),'도입비 포함 비용   '+change(net,'원'),
     '한 건의 차이를 적용한 추정치입니다. 시간은 돈으로 환산하지 않았습니다. 매출이나 교육의 인과 효과를 확정할 수 없습니다.'].join('\n');
 }
 function budget(x){
   const actual=x?.mode==='actual';
   const v=numbers(x,'cohort mode paid unit refund prep teach follow hourly ad tools other'+(actual?' received':''));
   check(v.cohort>0&&v.cohort<=999&&v.paid<=4&&v.unit>0,'기수, 정원 4명과 1인 수강료를 확인하세요.');
   check(v.cohort!==1||v.unit===1320000,'1기의 기준 수강료는 1인 132만 원입니다. 할인이나 일부 수납은 실수납액에 반영하세요.');
   const fees=v.paid*v.unit,income=actual?v.received:fees;
   check((!actual||((v.paid===0)===(income===0)&&income<=fees))&&v.refund<=income,'납부 인원과 수납 총액, 환급액을 확인하세요.');
   const h=[v.prep,v.teach,v.follow].reduce((s,n)=>s+Math.round(n*100),0);
   check(h<=1e6&&Number.isSafeInteger(h*v.hourly),'준비, 강의, 운영 시간과 단가를 다시 확인하세요.');
   const labor=Math.round(h*v.hourly/100);
   const cash=v.ad+v.tools+v.other,net=income-v.refund-cash;
   const base=Math.ceil((cash+labor+v.refund)/v.unit);
   return [v.cohort+'기   '+(actual?'실제 수납 기준':'계획에 따른 예상치'),(actual?'납부':'가정한 등록')+' '+v.paid+'명   기준 수강료 '+won(v.unit),
     (actual?'환급 전 수납':'예상 수강료 합계')+'   '+won(income)+'   환급 '+won(v.refund),'환급 후 금액   '+won(income-v.refund),'',
     '홍보 '+won(v.ad)+'   도구 '+won(v.tools)+'   기타 '+won(v.other),
     '지급비 합계   '+won(cash),'현금 기준 잔액   '+won(net),'',
     '준비 '+fmt(v.prep)+'시간   강의 '+fmt(v.teach)+'시간   운영 '+fmt(v.follow)+'시간',
     '담당자 시간 '+fmt(h/100)+'시간 × '+won(v.hourly)+'   환산 비용 '+won(labor),
     '담당자 시간 비용을 뺀 잔액   '+won(net-labor),
     '기준 수강료 전액 납부 시 비용과 환급을 충당하는 인원   '+fmt(base)+'명'+(base>4?' (정원 초과)':''),
     '할인과 추가 비용이 없다고 가정한 인원입니다. 인건비와 담당자 시간은 중복해 넣지 마세요. 세금과 미수금은 별도입니다.'].join('\n');
 }
 function tasks(w){
   const steps=[];
   if(w.attendance==='결석')steps.push('빠진 수업의 시범을 다시 보고 10분 보강에서 같은 과제를 끝까지 진행하세요.');
   if(w.task!=='제출')steps.push('과제를 한 장으로 고쳐 첫 요청과 고친 요청의 결과를 대조하고 다시 제출하세요.');
   if(w.explain===null)steps.push('설명 장면을 3분간 시연하고 관찰자가 질문과 기다린 시간을 기록하게 하세요.');
   else if(w.explain<80)steps.push('설명 연습 5분. 정답을 말하던 문장 두 개를 질문으로 바꾸고 학생이 근거를 직접 찾는지 확인하세요.');
   if(w.incident===null)steps.push('돌발 상황을 하나 정해 동료가 복구 순서를 관찰하도록 하세요.');
   else if(w.incident<80)steps.push('복구 연습 5분. 인터넷이 끊겼다고 가정하고 대체 자료로 설명한 뒤 학생이 원래 단계로 돌아오는지 확인하세요.');
   if(w.result==='도움 필요')steps.push('같은 과목을 다시 가르쳐 보세요. 첫 동작 뒤 10초 기다리고 손을 대지 않은 채 학생이 끝내는지 기록하세요.');
   if(w.result==='미관찰')steps.push('동료 앞에서 한 과정을 끝내고 혼자 지도했는지 관찰을 요청하세요.');
   return steps.length?steps:['다른 업종의 예시로 바꿔 5분간 가르친 뒤 학생이 핵심 근거를 자기 말로 설명하는지 확인하세요.'];
 }
 function portfolio(rows,book,id,revisions=[],demo=0){
   check(G.teachers(rows).includes(id)&&!G.flags(book,rows).length,'두 파일과 현재 확정 강사, 수업 연결을 다시 확인하세요.');
   const weeks=book.weeks.filter(w=>w.id===id).sort((a,b)=>a.week-b.week);
   check(weeks.length,'이 후보의 주차 기록이 없습니다.');
   const done=n=>weeks.some(w=>w.week===n&&w.attendance!=='결석');
   check(Array.isArray(revisions)&&new Set(revisions).size===revisions.length&&revisions.every(done),'교안 수정은 기록이 있고 출석한 주차에서만 고르세요.');
   check(demo===0||done(demo),'시연은 출석 기록이 있는 주차에서 고르세요.');
   const topic=w=>w.week+'주차 '+A.topics[w.topic];
   const selected=weeks.find(w=>w.week===demo);
   const scores=w=>'설명 '+(w.explain===null?'미측정':w.explain+'점')+'   돌발 대응 '+(w.incident===null?'미측정':w.incident+'점');
   const compare=weeks.filter(w=>(w.week===1||w.week===12)&&w.attendance!=='결석');
   const changes=compare.length===2?compare.map(w=>w.week+'주차 '+scores(w)).join('\n'):'첫 주와 마지막 주에 모두 출석한 기록이 없어 전후 비교는 보류합니다.';
   const lesson=selected?topic(selected)+'   '+scores(selected)+'   '+selected.result:'선택 전';
   return ['강사 실습 포트폴리오   내부 검토용','수료, 자격이나 유급 배정을 증명하지 않습니다. 원본 공개 전 별도 확인이 필요합니다.','',
     '대표 시연   '+lesson,'교안 수정 근거를 확인한 주   '+(revisions.length?[...revisions].sort((a,b)=>a-b).map(n=>topic(weeks.find(w=>w.week===n))).join(', '):'미확인'),
     changes,'',G.summary(book,rows,id),'','주차별 다음 연습','80점은 연습을 제안하는 기준입니다. 공식 평가와 별개입니다.',
     ...weeks.flatMap(w=>['',topic(w)+'   '+w.attendance+'   '+w.task+'   '+scores(w),...tasks(w).map(s=>'• '+s)])].join('\n');
 }
 const validate=(k,v)=>{check(k==='budget'||k==='impact');return (k==='budget'?budget:impact)(v)};
 function save(k,v){validate(k,v);return JSON.stringify({version:1,kind:k,values:v},null,2);}
 function restore(k,text){
   check(typeof text==='string'&&text.length<=5000);
   let data;
   try{data=JSON.parse(text);}catch{throw Error('입력 파일을 확인하세요.');}
   check(object(data)&&Object.keys(data).length===3&&['kind','values','version'].every(key=>Object.hasOwn(data,key))&&data.version===1&&data.kind===k,'다른 종류의 파일입니다.');
   validate(k,data.values);return data.values;
 }
 return {impact,budget,portfolio,save,restore};
})(typeof module!=='undefined'&&module.exports?require('./core.js'):globalThis.Academy,typeof module!=='undefined'&&module.exports?require('./growth.js'):globalThis.Growth);
if(typeof module!=='undefined'&&module.exports)module.exports=Studio;
else globalThis.Studio=Studio;
