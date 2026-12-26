// 의뢰서의 뒤로 가기(12-25): 휴대폰의 뒤로 가기를 누르면 맨 위에 열린 것부터 한 겹씩 닫히고, 다 닫혀 있으면 의뢰서를 나간다. 앱을 떠나지는 않는다.
// 열린 겹 수만큼 주소가 같은 기록({requestFlow:몇째})을 미리 넣어 두고, 화면에서 닫으면 그만큼 뺀다(방의 syncBack과 같은 길).
// 전에는 기록을 한 칸만 두고 뒤로를 받을 때마다 다시 채웠다. 아이폰은 손이 닿은 지 10초가 지나 넣은 기록을 손님이 넣지 않은 것으로 끝까지 표시해 두고,
// 다음 뒤로 한 번에 그 기록과 앱까지 함께 건너뛴다. 한참 적다가 뒤로를 두 번 누르면 쓰던 의뢰서와 앱을 함께 떠났다.
// 그래서 손이 닿은 때에만 넣고, 손이 닿은 지 오래됐으면(읽기가 저절로 끝난 때, 사진첩에서 돌아온 때) 넣지 않았다가 다음에 누르실 때 넣는다.
// 나가기가 바로 끝나지 않는 때도 있다(접수증을 닫고 방을 받아 오는 동안, 적던 것을 저장하는 동안, 보내는 중). 그사이 화면이 그대로라 한 번 더 누르면 앱을 떠났다(12-26 검수).
// 그래서 겹의 수보다 SPARE만큼 늘 더 넣어 둔다. 남은 것은 의뢰서가 닫힌 뒤 앱이 뺀다(app.mjs syncBack).
const FRESH=8000,SPARE=2,heard=new WeakSet(),open=new Set();
let handAt=0;
const hand=event=>{if(event?.isTrusted===false)return;handAt=Date.now();for(const one of open)one.soon();}; // 앱이 스스로 누른 것(click())은 손이 닿은 것이 아니다
// 의뢰서를 연 그 누름도 알아야 해서, 의뢰서가 서기 전(이 파일을 읽을 때)부터 듣는다.
function listen(doc=globalThis.document){
  if(typeof doc?.addEventListener!=='function'||heard.has(doc))return;heard.add(doc);
  for(const name of ['pointerup','click','keydown'])doc.addEventListener(name,hand,true);
}
listen();

// depth(): 의뢰서 바닥 위에 열린 겹 수. close(): 맨 위 한 겹을 닫는다. leave(): 의뢰서를 나간다(아직 나가는 중이면 다시 불릴 수 있다).
// soon()은 겹이 바뀔 수 있는 곳(다시 그릴 때, 판을 여닫을 때)에서 부른다. 같은 차례에 여러 번 불러도 한 번만 맞춘다.
export function backSteps({depth,close,leave}){
  listen();
  const have=()=>Number(globalThis.history?.state?.requestFlow)||0;
  let at=have(),pulling=false,timer=0,off=false;
  function sync(){
    timer=0;if(off||pulling)return;const want=1+depth()+SPARE;at=have();
    try{
      if(want>at){if(Date.now()-handAt>FRESH)return;while(at<want)history.pushState({requestFlow:++at},'');}
      else if(want<at){history.go(want-at);pulling=true;}
    }catch{}
  }
  const soon=()=>{if(!timer&&!off)timer=setTimeout(sync,0);};
  // 뒤로 간 칸 수만큼 닫는다. 화면에서 닫아 우리가 뺀 것과 앞으로 가기는 손님의 뒤로 가기가 아니다(앞으로 가기는 제자리로 돌려 둔다).
  const onPop=()=>{
    const from=at;at=have();if(pulling){pulling=false;soon();return;}
    for(let n=from-at;n>0&&!off;n-=1){if(depth()>0)close();else{leave();break;}}
    soon();
  };
  const one={soon,stop(){off=true;clearTimeout(timer);open.delete(one);globalThis.removeEventListener?.('popstate',onPop);}};
  open.add(one);globalThis.addEventListener?.('popstate',onPop);sync();
  return one;
}
