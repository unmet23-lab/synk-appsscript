// WORLD의 익명 핵심 행동 보내기(그룹 합류 설계 5절 「계측」, 보내는 자리 규칙은 docs/오리진/설계_반응고리.md).
// 2화 지원서를 처음 낼 때 world_apply_submit을 한 번 보낸다. 처음인지는 진도 기록 모듈의 지원서내기가 돌려주는 처음이 정하고 여기서 세지 않는다.
// 세는 것은 부모 창이다: 2화 창에서 낸 지원서는 season1-host.mjs가 저장 결과를 받은 뒤 app-shell.mjs가 넘긴 sendWorldAction으로 한 번 보내고, 창 안의 지원서 조각(experiences/drama/s1/화면조각/지원서.mjs)은 세지 않는다. 적기의 결과를 바로 받는 자리는 sendFirstApply를 쓴다(지금 부르는 화면은 없다).
// 쪽, 행동 이름과 판 이름만 나간다. 학생 이름, 팀, 부르는 말, 계정은 싣지 않는다. 받는 곳, 세는 조건(synk.im의 사람 방문), 쪽 이름은 공개 방문 셈 자산이 정한다.
// 아래 셋은 tools/사이트방문/의 핵심행동목록.json, 행동송신.mjs와 같아야 한다(tests/world-core-action.test.mjs가 대조한다).
export const WORLD_PAGE='/world/';
// 내 4급(내 4급 장 「재는 값」): 새 주기 저장 world_keep4_date, 앞 성적이 유효할 때 생긴 새 주기 world_keep4_renew, 「4급 따기」 world_keep4_get4, 「이 회차로 준비하기」 world_keep4_plan. 날짜 값은 싣지 않는다.
// 나의 서울 드라마 3화(장 261217-LIFE-seoul-drama-ep3-play 「재는 값」): 3화를 처음 마쳐 저장했을 때 world_ep3_done을 한 번 보낸다. 다시 마친 것과 저장되지 않은 마침은 세지 않고,
// 세는 것은 지원서처럼 season1-host.mjs가 저장 결과를 받은 뒤다.
// 앱 안 실전 모의(장 261217-LIFE-level-in-app-full-mock 「재는 값」): 한 회를 끝낸 기기가 적은 결과가 계정에 처음 확인되어 지울 때 world_keep4_full_mock을 회마다 한 번,
// 그 회의 시계가 처음 돌 때 world_keep4_full_mock_start를 보낸다. 다시 매긴 점수, 결과 보기에서 매긴 점수, 다른 기기는 세지 않는다(world-full-mock.mjs).
// SYNK LEVEL 4화와 5화(장 261219-LIFE-seoul-drama-ep4-5-play 「재는 값」): 3화와 같은 규칙으로 처음 마쳐 저장했을 때 world_ep4_done, world_ep5_done을 한 번씩 보낸다. 6화(장 261220-LIFE-seoul-drama-ep6-8-play)는 world_ep6_done, 7화는 world_ep7_done, 8화는 world_ep8_done이다.
export const WORLD_ACTIONS=Object.freeze(['world_apply_submit','world_keep4_date','world_keep4_renew','world_keep4_get4','world_keep4_plan','world_ep3_done','world_keep4_full_mock','world_keep4_full_mock_start','world_ep4_done','world_ep5_done','world_ep6_done','world_ep7_done','world_ep8_done']);
export const VISIT_ASSET='/assets/v10/visit-count.js?v=37cff7e301e4';

/** 행동 하나를 보낸다. 보냈으면 true. 세지 않는 자리(다른 쪽, 개발 서버, 로봇)이거나 실패하면 false이고, 화면은 멈추지 않는다. */
export async function sendWorldAction(action,{load=()=>import(VISIT_ASSET),fetch:post=globalThis.fetch,win=globalThis.window,doc=globalThis.document,href=globalThis.location?.href}={}){
 if(!WORLD_ACTIONS.includes(action))return false;
 try{
  if(doc?.prerendering)return false;
  const {FORM,counting,pageOf}=await load();
  if(pageOf(href)!==WORLD_PAGE||!counting(win,doc))return false;
  await post(FORM.action,{method:'POST',mode:'no-cors',keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',
   body:new URLSearchParams({[FORM.record]:JSON.stringify({판:'action-v1',쪽:WORLD_PAGE,행동:action})})});
  return true;
 }catch{return false;}
}
/** 적기(저장소, 지원서내기, 고름)의 결과를 받아, 저장까지 된 첫 제출일 때만 보낸다. 다시 낸 것(처음:false)과 거절은 보내지 않는다. */
export function sendFirstApply(result,send=sendWorldAction){
 if(result?.ok!==true||result.처음!==true)return false;
 void Promise.resolve(send('world_apply_submit')).catch(()=>{});
 return true;
}
