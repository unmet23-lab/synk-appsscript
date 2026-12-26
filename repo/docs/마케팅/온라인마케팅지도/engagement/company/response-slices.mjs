import {performance} from 'node:perf_hooks';
import {setImmediate as yieldToRequests} from 'node:timers/promises';

// 회사 앱은 한 프로세스라, 답글함처럼 줄이 많은 응답을 한 번에 지으면 그동안 다른 화면이 모두 기다린다(2026-12-22 최대 9.7초).
// 줄이 많은 목록은 generator로 짓고 몇 줄마다 yield한다. 한 번에 써야 하는 곳은 finishSteps로 끝까지 돌리고,
// 큰 응답은 finishInSlices로 SLICE_MS씩 끊어 돌리며 사이사이 다른 요청에 차례를 준다. 만드는 내용은 둘이 같다.
// 받을 사람이 이미 떠났으면(abandoned) 남은 일을 버리고 null을 준다.
export const SLICE_MS=15;
export const YIELD_ROWS=32;
export function finishSteps(steps){let next;do next=steps.next();while(!next.done);return next.value;}
export async function finishInSlices(steps,{enter=run=>run(),sliceMs=SLICE_MS,pause=yieldToRequests,abandoned=()=>false}={}){
  for(;;){
    if(abandoned())return null;
    const next=enter(()=>{const until=performance.now()+sliceMs;let step;do step=steps.next();while(!step.done&&performance.now()<until);return step;});
    if(next.done)return next.value;
    await pause();
  }
}

// JSON.stringify와 같은 글자를 조각으로 만든다. 줄이 많은 배열은 한 줄씩, 묶음 객체는 칸마다 들어가고 나머지는 통째로 바꾼다.
// DB에서 읽은 값과 날짜를 위한 것이라, 칸 이름에 따라 다르게 답하는 toJSON만은 다루지 않는다.
const plain=value=>value!==null&&typeof value==='object'&&typeof value.toJSON!=='function'&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
const list=value=>Array.isArray(value)&&typeof value.toJSON!=='function';
export function* jsonSteps(value,chunks=[],depth=2){
  let text='';
  const flush=()=>{if(text){chunks.push(Buffer.from(text));text='';}};
  function* write(item,level){
    if(list(item)){
      text+='[';
      for(let i=0;i<item.length;i++){text+=(i?',':'')+(JSON.stringify(item[i])??'null');if(text.length>=65536){flush();yield;}else if(i%YIELD_ROWS===YIELD_ROWS-1)yield;}
      text+=']';return;
    }
    if(level>0&&plain(item)){
      let first=true;text+='{';
      for(const key of Object.keys(item)){
        const child=item[key],nested=list(child)||plain(child),whole=nested?null:JSON.stringify(child);
        if(whole===undefined)continue;
        text+=(first?'':',')+JSON.stringify(key)+':'+(whole??'');first=false;if(nested)yield* write(child,level-1);yield;
      }
      text+='}';return;
    }
    text+=JSON.stringify(item)??'null';
  }
  yield* write(value,depth);flush();return Buffer.concat(chunks);
}
