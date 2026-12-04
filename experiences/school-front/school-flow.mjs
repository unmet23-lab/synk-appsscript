// 학교 화면의 흐름 판단 — 화면(DOM) 없이 시험할 수 있는 작은 규칙만 모은다.

/** 계정 세대: 주인이 바뀌면 bump(). token()이 준 함수는 그 뒤로 false라서, 앞사람의 예약된 일이 다음 사람 화면에서 돌지 않는다. */
export function createEpoch(){
 let n=0;
 return {bump(){n++;},token(){const mine=n;return ()=>mine===n;}};
}
/** 예약 하나(소인 → 문): 새로 시작하거나 cancel()하면 앞의 것은 더는 살아 있지 않다. */
export function createSlot(){
 let cur=null;
 return {start(){const mine=cur={};return ()=>cur===mine;},cancel(){const had=cur!==null;cur=null;return had;},busy:()=>cur!==null};
}
/** 들어오는 움직임 한 판: 예약(after)과 움직임(play)을 모아 두었다가 cancel()로 한꺼번에 거둔다. start()가 준 함수는 이 판이 살아 있을 때만 true다. */
export function createTimeline({timer=setTimeout,clear=clearTimeout}={}){
 let cur=null;
 const drop=()=>{const had=cur;cur=null;if(!had)return false;for(const id of had.timers)clear(id);for(const anim of had.anims)anim.cancel();return true;};
 return {
  start(){drop();const mine=cur={timers:new Set(),anims:new Set()};return ()=>cur===mine;},
  after(ms,fn){const mine=cur;if(!mine)return;const id=timer(()=>{mine.timers.delete(id);if(cur===mine)fn();},ms);mine.timers.add(id);},
  play(anim){if(cur)cur.anims.add(anim);else anim.cancel();return anim;},
  /** 끝까지 다 돌았다 — 남은 움직임은 그대로 두고 판만 닫는다. */
  end(){cur=null;},
  cancel:drop};
}
/** 서하를 부르는 이름: 부르는 말이 비면 「서하」만. */
export const callLabel=call=>({ko:call?`서하 ${call}`:'서하',en:'Seoha',mn:'Соха'});
/** host가 화면의 일을 못 했나(빈 대답 · false · 오류 · 여는 곳 없음). */
export const failed=r=>r===false||r==null||!!(r.error||r.unavailable||r.ok===false);
// 활동을 마치고 돌아왔을 때 새 기록으로 다시 그릴 종이. 풀던 문제(topik4 · mock)와 적던 날짜(keep4)는 그대로 둔다.
const FRESH=new Set(['position','review','week','goal','id','settings','reminder']);
export const redrawOnReturn=id=>FRESH.has(id);
/** 다시 보기 한 장을 넘긴다. 떠올린 장은 빠지고, 앞에서 건너뛴 장이 남아 있으면 처음으로 돌아간다. */
export function reviewStep(due,i,kind){
 if(kind==='got'){const left=due.filter((_,k)=>k!==i);return {due:left,i:left.length?i%left.length:0,close:false};}
 return {due,i:i+1,close:i+1>=due.length};
}
/** 사람 벽에 쓰는 줄: 말 걸기를 꺼도 만난 사람은 그대로 보이고, 대사 자리에는 장소 소개를 둔다. */
export const wallLine=(peopleEnabled,personLine,place)=>peopleEnabled?personLine:place;
/** 문장마다 나눈다(뒤보기 정규식을 못 읽는 옛 사파리에서도 된다). */
export const splitSentences=s=>String(s??'').replace(/([.?!]) /g,'$1\n').split('\n');

/**
 * 배경음. 단추는 설정이 아니라 실제로 나는 소리를 따른다 — 자동재생이 막히면 꺼진 모양으로 있다가 첫 손짓에 시작한다.
 * make() → Audio 꼴({paused, play(), pause()}), hidden() → 탭이 가려졌나, onChange() → 단추 다시 그리기.
 */
export function createSound({make,hidden=()=>false,onChange=()=>{}}){
 let want=false,audio=null;
 const audible=()=>want&&!!audio&&!audio.paused;
 const play=()=>{
  if(!want||hidden())return Promise.resolve(false);
  audio||=make();
  if(!audio.paused)return Promise.resolve(true);
  let p;try{p=Promise.resolve(audio.play());}catch(error){p=Promise.reject(error);}
  return p.then(()=>{if(!want||hidden())audio.pause();}).catch(()=>{}).then(()=>{onChange();return audible();});
 };
 return {audible,
  set(on){want=on===true;if(!want)audio?.pause();const done=play();onChange();return done;},
  gesture(){return want&&!audible()?play():Promise.resolve(audible());},
  visibility(){if(hidden()){audio?.pause();onChange();return Promise.resolve(false);}return play();}};
}
