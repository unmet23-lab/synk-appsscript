// PULSE 밀어서 정하기(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 6절).
// 되돌리기 어려운 한 번(시안 최종 승인)에만 쓴다. 스치듯 눌러서는 정해지지 않고, 끝까지 밀어야 걸린다.
// 진짜 단추 위에 얹은 손짓이다: 끝까지 밀면 바로 아래 「눌러서 정할게요」를 대신 누른다. 보내는 일, 다시 묻기, 실패는 그 단추의 길 하나로만 간다.
import {esc} from './api.mjs';
import {t} from './i18n.mjs';
import {FEEL,buzz,clamp,drag,mover,rubber} from './touch.mjs';

// note: 물음의 글이 따로 없는 자리(올라간 모습)에서 손잡이 바로 위에 서는 한 줄. 확정하면 무엇이 정해지는지 밀기 전에 읽힌다.
export function decideSlide({label,tap,note='',attrs=''}){
  return `<div class="sx-decide" data-decide>${note?`<p class="sx-decide-note">${esc(note)}</p>`:''}<div class="sx-decide-track" data-decide-track aria-hidden="true"><i class="sx-decide-fill" data-decide-fill></i><b data-decide-word>${esc(label)}</b><span class="sx-decide-knob" data-decide-knob></span></div><button type="button" class="sx-decide-tap" ${attrs}>${esc(tap)}</button></div>`;
}
// 상영이 끝난 자리에서 「이대로 좋아요」를 누르면 서는 물음. 앱(app.mjs)과 둘러보기 예시(demo-film.mjs)가 같은 글을 쓰고, 무엇이 눌리는지(attrs)만 다르다.
export const approveAsk=attrs=>`<h2>${esc(t('이대로 완성할까요?'))}</h2><p>${esc(t('확정하면 이 영상 그대로 완성본을 만들어 보내니, 고칠 곳이 있으면 먼저 알려 주세요.'))}</p>${decideSlide({label:t('밀어서 확정하기'),tap:t('눌러서 확정할게요'),attrs})}<button type="button" class="sx-show-again" data-show-again>${esc(t('다시 보고 정할게요'))}</button>`;
export function mountDecide(root,{wait=140}={}){
  const el=root?.querySelector?.('[data-decide]');if(!el||el.dataset.bound!==undefined)return null;el.dataset.bound='';
  const one=name=>el.querySelector(`[data-decide-${name}]`),track=one('track'),knob=one('knob'),fill=one('fill'),word=one('word'),button=el.querySelector('.sx-decide-tap');
  const feel={feel:FEEL.sheet,settle:.3},slide=x=>({translate:`${x.toFixed(2)}px 0`});
  const hand=mover(knob,slide,{value:0,rest:0,...feel}),trail=mover(fill,slide,{value:0,rest:0,...feel}),said=mover(word,x=>({opacity:String(clamp(1-x,0,1).toFixed(3))}),{value:0,rest:0,feel:FEEL.sheet});
  const room=()=>Math.max(1,track.clientWidth-knob.offsetWidth-2*knob.offsetLeft);
  const hold=x=>{hand.hold(x);trail.hold(x);said.hold(clamp(x/room()*1.6,0,1));};
  const go=(x,velocity=0)=>{trail.to(x,{velocity});said.to(clamp(x/room()*1.6,0,1));return hand.to(x,{velocity});};
  let base=0,at=0,near=false,done=false;
  const back=()=>{done=false;at=0;delete el.dataset.done;void go(0);};
  async function lock(velocity){
    done=true;at=room();el.dataset.done='';buzz('done');void go(at,velocity);button.click();
    // 보내는 동안 단추는 잠겨 있다(data-mutate). 다시 풀렸는데 아직 이 자리에 있으면 보내지 못한 것이라, 손잡이가 제자리로 돌아온다.
    for(let i=0;i<600;i++){await new Promise(next=>setTimeout(next,wait));if(!el.isConnected)return;if(!button.disabled){back();return;}}
  }
  const stop=drag(track,{axis:'x',slop:3,allow:()=>!done&&!button.disabled,
    start:()=>{base=hand.stop();near=false;buzz('tick');el.dataset.held='';},
    move:way=>{const far=room(),x=base+way;at=x<0?rubber(x,.6):x>far?far+rubber(x-far,.5):x;hold(at);const now=at>=far*.86;if(now!==near){near=now;if(now)buzz('tick');}},
    end:(way,velocity,cancelled)=>{delete el.dataset.held;const far=room();if(!cancelled&&at>=far*.86)void lock(Math.max(0,velocity));else{at=0;void go(0,velocity);}}});
  return {el,stop,back};
}
