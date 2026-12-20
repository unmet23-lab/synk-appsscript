import assert from 'node:assert/strict';
export function compare(label,oldFn,newFn,project=x=>x) {
  const times=[[],[]];
  const once=i=>{
    process.env.SYNK_CORTEX_NATIVE=process.env.SYNK_DESKTOP_NATIVE=i?'require':'off';
    const t=performance.now();
    const value=(i?newFn:oldFn)();
    times[i].push(performance.now()-t);
    return value;
  };
  assert.deepEqual(project(once(0)),project(once(1)),label);
  for(let i=0;i<5;i++){once(i%2);once(1-i%2);}
  const [before,after]=times.map(a=>a.slice(1).sort((a,b)=>a-b)[2]);
  console.log(JSON.stringify({label,before,after,speedup:before/after,cold:times.map(a=>a[0]),runs:times.map(a=>a.slice(1))}));
}
