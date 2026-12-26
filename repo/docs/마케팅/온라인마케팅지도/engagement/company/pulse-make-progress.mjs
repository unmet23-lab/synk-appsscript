// 제작 세부 단계 기록(request.make)을 고치는 셈(12-24). 사람이 누르는 make_step, 제작의 시작(판 승인 · 결제 확인), 첫 컷 보여 드리기가 모두 여기를 지난다.
import {makeStepsOf,makeStepOf} from './pulse-room-facts.mjs';

const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const photoOf=request=>request?.answers?.package==='photo';
const readable=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
// 제작 단계 자국(make)에서 아는 칸만 남긴다: 단계 step, 본 때 at(since가 견주는 값이라 글이면 그대로), 자국 trail(아는 칸 · 제자리 아님 · 읽히는 때),
// 되돌린 때 back(아는 칸 · 읽히는 때). 저장(make_step)과 보기(requestView)가 같이 쓴다(구현 검수 1218h GC1).
export function cleanMake(request){
  const make=object(request?.make)?request.make:null;if(!make)return null;
  const known=new Set(makeStepsOf(photoOf(request)).map(item=>item.id));
  const trail=(Array.isArray(make.trail)?make.trail:[]).filter(item=>object(item)&&known.has(item.step)&&known.has(item.from)&&item.from!==item.step&&readable(item.at)).map(item=>({step:item.step,from:item.from,at:item.at}));
  const back=Object.fromEntries(Object.entries(object(make.back)?make.back:{}).filter(([id,when])=>known.has(id)&&readable(when)));
  return {...(typeof make.step==='string'?{step:make.step}:{}),...(typeof make.at==='string'?{at:make.at}:{}),trail,...(Object.keys(back).length?{back}:{})};
}
// 바꾼 때는 앞 기록보다 늘 뒤다 — 같은 밀리초에 두 번 바뀌어도 since가 앞뒤를 가르고, 알림 취소(pulse-live)도 때로 가른다(구현 검수 2회차 카본 C2).
function madeAtOf(request,now){
  const prevMs=Date.parse(typeof request?.make?.at==='string'?request.make.at:''),nowMs=Date.parse(now);
  return Number.isFinite(prevMs)&&!(nowMs>prevMs)?new Date(prevMs+1).toISOString():now;
}
// 세부 단계를 stepId로 옮긴 의뢰서를 돌려준다. 부르는 쪽이 아는 칸인지 · 지금 칸이 아닌지를 먼저 본다.
export function moveMake(request,stepId,now){
  const steps=makeStepsOf(photoOf(request)),at=steps.findIndex(item=>item.id===stepId),current=makeStepOf(request),kept=cleanMake(request),trail=kept?.trail||[],madeAt=madeAtOf(request,now);
  // back: 칸마다 마지막으로 그 칸보다 앞 칸으로 돌아간 때. 그 칸의 알림이 이보다 앞이면 취소된 알림이다(pulse-live). 칸 수만큼만 남는다(구현 검수 3회차 GA2).
  const back={...(kept?.back||{})};
  if(at<current.index)for(const step of steps.slice(at+1))back[step.id]=madeAt;
  return {...request,make:{step:stepId,at:madeAt,trail:[...trail,{step:stepId,from:current.id,at:madeAt}].slice(-40),...(Object.keys(back).length?{back}:{})}};
}
// 제작을 새로 시작한 의뢰서: 첫 칸 · 빈 자국. 앞 회차 기록이 있었으면 첫 칸 뒤 모든 칸의 back을 지금으로 적어 앞 회차의 단계 알림이 알림함에서 빠지게 한다.
export function restartMake(request,now){
  const steps=makeStepsOf(photoOf(request)),madeAt=madeAtOf(request,now),back=object(request?.make)?Object.fromEntries(steps.slice(1).map(step=>[step.id,madeAt])):{};
  return {...request,make:{step:steps[0].id,at:madeAt,trail:[],...(Object.keys(back).length?{back}:{})}};
}
// 이번 회차에 사람이 그 칸에서 되돌렸는가. 새로 시작하며 적은 back은 자국이 비어 있어 되돌림이 아니다.
export const steppedBackFrom=(request,stepId)=>{const make=cleanMake(request);return !!make?.back?.[stepId]&&make.trail.length>0;};
