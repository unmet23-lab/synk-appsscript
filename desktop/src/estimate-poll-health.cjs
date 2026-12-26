'use strict';
// 끝까지 읽은 메일함인가. 글을 읽지 못한 메일이 한 통이라도 있으면 phase는 늘 partial이라, 멈춘 까닭(problem)이 있는지로 가른다
const whole=b=>b?.phase==='complete'||b?.phase==='partial'&&b.settled===true&&!b.problem;
// A paint or a snapshot is not a new polling attempt. A retry is not a recovery.
function monitor(){
  let attempt=0,failed=-1,failures=0,last=0,prior=new Map();
  const timestamp=b=>Number.isSafeInteger(b.completedAt)&&b.completedAt>0?b.completedAt:0;
  const seed=boxes=>{
    prior=new Map(boxes.map(b=>[b.id,timestamp(b)]));
    if(boxes.length)last=Math.min(...prior.values());
  };
  function success(boxes){
    if(!boxes.length||boxes.some(b=>!whole(b)||!timestamp(b)))return false;
    if(failures&&(!prior.size||boxes.some(b=>!prior.has(b.id)||timestamp(b)<=prior.get(b.id))))return false;
    const recovered=!!failures;
    failed=-1;failures=0;seed(boxes);
    return recovered;
  }
  // 이번 확인의 첫 실패인가를 돌려준다
  function fail(){
    if(failed===attempt)return false;
    failed=attempt;failures++;
    return true;
  }
  return {seed,success,fail,begin:()=>{attempt++;},info:()=>({failures,last})};
}
module.exports={monitor,whole};
