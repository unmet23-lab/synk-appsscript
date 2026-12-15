'use strict';
// A paint or a snapshot is not a new polling attempt. A retry is not a recovery.
function monitor(){
  let attempt=0,failed=-1,failures=0,last=0,prior=new Map();
  const timestamp=b=>Number.isSafeInteger(b.completedAt)&&b.completedAt>0?b.completedAt:0;
  const seed=boxes=>{
    prior=new Map(boxes.map(b=>[b.id,timestamp(b)]));
    if(boxes.length)last=Math.min(...prior.values());
  };
  function success(boxes){
    if(!boxes.length||boxes.some(b=>b.phase!=='complete'||!timestamp(b)))return false;
    if(failures&&(!prior.size||boxes.some(b=>!prior.has(b.id)||timestamp(b)<=prior.get(b.id))))return false;
    const recovered=!!failures;
    failed=-1;failures=0;seed(boxes);
    return recovered;
  }
  function fail(){
    if(failed===attempt)return;
    failed=attempt;failures++;
  }
  return {seed,success,fail,begin:()=>{attempt++;},info:()=>({failures,last})};
}
module.exports={monitor};
