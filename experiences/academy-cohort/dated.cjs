'use strict';
// 시험에서만 쓴다. 지금은 1기 날짜를 비워 두었으므로 날짜가 정해진 뒤의 길은 바꾸기 전 일정을 넣어 확인한다.
const A=require('./core.js');
const now=structuredClone(A.cohort);
const before={dated:true,close:{'강사1기':'2026-12-27T18:00:00+09:00','사장님3회':'2026-12-30T18:00:00+09:00','사장님1회':'2026-12-30T18:00:00+09:00'}};
const blank={dated:false,close:{'강사1기':'','사장님3회':'','사장님1회':''}};
const set=v=>Object.assign(A.cohort,structuredClone(v));
module.exports={
  now,
  dated:()=>set(before),
  // 이 시험 하나만 날짜를 비운 상태로 돌린다.
  undated(t){set(blank);t.after(()=>set(before));},
  // 브라우저에서 여는 화면에는 업무 규칙이 실릴 때 같은 일정을 넣는다.
  page:p=>p.addInitScript(v=>{
    let rules;
    Object.defineProperty(globalThis,'Academy',{configurable:true,get:()=>rules,set(x){rules=x;Object.assign(x.cohort,v);}});
  },before),
};
