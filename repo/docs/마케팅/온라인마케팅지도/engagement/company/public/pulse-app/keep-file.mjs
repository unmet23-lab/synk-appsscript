// PULSE 기기에 담기(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 7절).
// 완성본과 선물을 한 번 눌러 휴대폰 사진첩이나 컴퓨터에 둔다. 받는 동안 단추가 차오르고, 다 받은 뒤에만 다음으로 넘어간다.
// 아이폰과 아이패드는 공유 창의 「비디오 저장」이 사진첩으로 가는 길이라 파일을 먼저 받아 공유 창에 넘긴다. 그 밖의 기기는 다 받은 파일을 그대로 내려 준다.
// SYNK PC 앱의 PULSE 창은 서버가 준 파일 주소만 받으므로, 그 주소를 눌러 창이 띄우는 저장 창에 맡긴다.
// 그만두었거나 실패한 것을 저장했다고 하지 않는다: 돌려주는 말은 kept(다 받아 넘김) · sent(브라우저에 맡김, 끝은 모름) · again(한 번 더 눌러야 창이 열림) · stopped(그만둠) · failed(못 받음).
import {saveUrl} from './api.mjs';
import {t} from './i18n.mjs';

const nav=()=>globalThis.navigator||{};
export const appleTouch=()=>/iP(?:hone|ad|od)/.test(nav().userAgent||'')||nav().platform==='MacIntel'&&nav().maxTouchPoints>1;
export const handheld=()=>appleTouch()||/Android/i.test(nav().userAgent||'');
// 카카오톡 같은 앱 안 브라우저(app.mjs의 s.embedded와 같은 식).
export const embedded=()=>/(?:KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(|DaumApps|;\s*wv\))/i.test(nav().userAgent||'');
// SYNK PC 앱의 PULSE 창(desktop/src/pulse-app.cjs). 받아 둔 바이트를 내려 주는 주소(blob:)와 꼬리가 붙은 주소는 말없이 막힌다.
const pcWindow=()=>/\bElectron\//.test(nav().userAgent||'');
const canShare=files=>{try{return appleTouch()&&typeof nav().share==='function'&&!!nav().canShare?.({files});}catch{return false;}};
const blank=file=>new File([''],file.name||'file',{type:file.type||'video/mp4'});
// 저장이 막힐 수 있는 화면: 앱 안 브라우저인데 받은 파일을 공유 창으로 넘길 수도 없다. 방은 여기서 저장부터 권하지 않고, 기기의 브라우저로 나가는 단추를 먼저 준다(film-views.mjs keepAction).
export const walled=()=>embedded()&&!canShare([blank({})]);
// 앱 안 화면에서 이 주소를 기기의 브라우저로 여는 길. 카카오톡과 라인은 제 길이 있고, 안드로이드의 다른 앱은 크롬을, 아이폰의 다른 앱은 사파리를 부른다. 막아 둔 앱에서는 아무 일도 일어나지 않으니 부른 쪽이 기다려 보고 링크를 준다.
export function outside(url){
  const ua=nav().userAgent||'',at=new URL(url);
  if(/KAKAOTALK/i.test(ua))return 'kakaotalk://web/openExternal?url='+encodeURIComponent(at.href);
  if(/Line\//i.test(ua)){at.searchParams.set('openExternalBrowser','1');return at.href;}
  if(/Android/i.test(ua))return `intent://${at.href.slice(at.protocol.length+2)}#Intent;scheme=${at.protocol.slice(0,-1)};package=com.android.chrome;end`;
  return 'x-safari-'+at.href;
}
// 받아 둔 파일(주소 → File). 공유 창을 닫았다가 다시 눌러도 또 받지 않는다. 지금 저장하는 묶음은 장수와 상관없이 모두 쥐고, 넘치면 먼저 받은 것부터 버린다(메모리).
const held=new Map(),HELD=6;
const keepHeld=(url,file,most)=>{held.delete(url);held.set(url,file);while(held.size>most)held.delete(held.keys().next().value);};

// 아무 말 없이 멎은 내려받기(지하, 엘리베이터)는 새 조각이 이만큼 안 오면 끊는다: 단추가 「받는 중 40%」에 멈춰 서 있지 않고 다시 누를 수 있게 된다.
const IDLE=30000;
async function pull(file,onPart,most=HELD){
  // 같은 그림이 두 선물에 함께 들 수 있다. 다시 받지 않되 이름은 지금 저장하는 선물의 것이다(12-26 검수).
  if(held.has(file.url)){let kept=held.get(file.url);if(file.name&&file.name!==kept.name)kept=new File([kept],file.name,{type:file.type||kept.type});keepHeld(file.url,kept,most);return kept;}
  const stop=new AbortController();let timer=0;const alive=()=>{clearTimeout(timer);timer=setTimeout(()=>stop.abort(),IDLE);};alive();
  try{
    const answer=await fetch(file.url,{credentials:'same-origin',signal:stop.signal});if(!answer.ok)throw new Error('http '+answer.status);
    const total=Number(answer.headers.get('content-length'))||0,parts=[];let got=0;
    if(answer.body?.getReader){const reader=answer.body.getReader();for(;;){alive();const {done,value}=await reader.read();if(done)break;parts.push(value);got+=value.byteLength;onPart(total?Math.min(1,got/total):0,got);}if(total&&got<total)throw new Error('short');}
    else{clearTimeout(timer);parts.push(await answer.blob());onPart(1,0);} // 조각을 셀 수 없는 브라우저에서는 멎었는지도 알 수 없다
    const kept=new File(parts,file.name||'file',{type:file.type||answer.headers.get('content-type')||''});keepHeld(file.url,kept,most);return kept;
  }finally{clearTimeout(timer);}
}
const press=(href,name)=>{const link=document.createElement('a');link.href=href;link.download=name||'';link.rel='noopener';link.hidden=true;document.body.append(link);link.click();setTimeout(()=>link.remove(),1000);};
const wait=ms=>new Promise(next=>setTimeout(next,ms));

// files: [{url,name,type}]. onPart(0~1)은 모두 합친 만큼이다(크기를 모르면 파일 수로 어림한다).
export async function keepFiles(files,{embedded:inApp=false,onPart=()=>{}}={}){
  const list=files.filter(file=>file?.url);if(!list.length)return 'failed';
  const share=canShare(list.map(blank)),bare=pcWindow();
  // 앱 안 브라우저(카카오톡 등)는 받아 둔 파일을 내려 주지 못한다. 첨부로 받는 주소를 그대로 연다.
  if(bare||inApp&&!share){for(const [i,file] of list.entries()){if(i)await wait(500);press(saveUrl(file.url,!bare),file.name);}return 'sent';}
  const ready=[],most=Math.max(HELD,list.length);
  try{for(const [i,file] of list.entries())ready.push(await pull(file,part=>onPart((i+part)/list.length),most));}catch{return 'failed';}
  onPart(1);
  if(share){
    try{await nav().share({files:ready});return 'kept';}
    catch(error){return error?.name==='AbortError'?'stopped':error?.name==='NotAllowedError'?'again':'failed';}
  }
  for(const [i,file] of ready.entries()){if(i)await wait(400);const href=URL.createObjectURL(file);press(href,file.name);setTimeout(()=>URL.revokeObjectURL(href),60000);}
  return 'kept';
}

// ── 단추 하나 ── 받는 동안 방을 다시 그려도(소식이 오면 통째로 다시 그린다) 같은 단추가 차오르던 자리에서 이어진다.
let running=null; // {key, part, button, said}
// 단추의 제 이름(keepWord). 받는 동안과 한마디를 하는 동안에는 글이 바뀌니 따로 쥐어 두고, 끝나면 이 이름으로 돌아온다.
const wordOf=button=>button.querySelector('span'),nameOf=button=>button.keepWord??=wordOf(button)?.textContent||'';
const calmDown=button=>{if(!button)return;const word=wordOf(button);delete button.dataset.keeping;button.removeAttribute('aria-busy');if(word)word.textContent=nameOf(button);};
const look=()=>{
  const {button,part,said}=running;if(!button?.isConnected)return;
  const word=wordOf(button);nameOf(button);button.dataset.keeping=said?'said':'on';button.setAttribute('aria-busy',said?'false':'true');button.style.setProperty('--part',`${(part*100).toFixed(1)}%`);
  if(word)word.textContent=said||t('받는 중 {percent}%',{percent:Math.round(part*100)});
};
// 받는 일이 아닌 한마디(글을 복사했을 때): 잠깐 말하고 제 이름으로 돌아온다.
export function tellKeep(button,said){
  const word=wordOf(button);if(!word||running&&!running.said)return;running=null;nameOf(button);button.dataset.keeping='said';word.textContent=said;clearTimeout(tellKeep.timer);
  tellKeep.timer=setTimeout(()=>calmDown(button),1700);
}
// 문 안의 것을 넘기면 단추도 곧바로 새것을 가리킨다. 한마디를 하던 중이면 그 말을 거두고, 앞의 것을 받는 중이면 차오르던 것이 끝난 뒤에 새 이름이 선다.
export function aimKeep(button,key,word){
  button.dataset.gateKeep=key;button.keepWord=word;const mine=running?.button===button;if(mine&&!running.said)return;
  if(mine)running=null;clearTimeout(tellKeep.timer);calmDown(button);
}
// 받는 중이면 문 안에 다른 것이 걸려 있어도 방의 저장 단추에서 이어 차오른다(그동안은 다른 것을 저장할 수 없으니 까닭이 보여야 한다). 한마디는 그 말의 주인에게만 잇는다.
export function resumeKeep(root){
  const buttons=running?[...root.querySelectorAll('[data-gate-keep]')]:[],button=buttons.find(item=>item.dataset.gateKeep===running.key)||(running?.said?null:buttons[0]);
  if(button){running.button=button;look();}
}
export async function keepWith(button,files,{key,embedded:inApp=false}={}){
  if(running&&!running.said)return '';
  clearTimeout(tellKeep.timer);const mine=running={key,part:0,button,said:''};look();
  const result=await keepFiles(files,{embedded:inApp,onPart:part=>{if(running===mine){mine.part=part;look();}}});
  const back=()=>{if(running!==mine)return;running=null;calmDown(mine.button);};
  if(result==='stopped'){back();return result;}
  mine.part=result==='kept'||result==='sent'?1:0;mine.said=result==='kept'?t('저장했어요'):result==='sent'?t('내려받기를 시작했어요'):result==='again'?t('한 번 더 누르면 저장 창이 열려요'):t('받다가 끊겼어요. 다시 눌러 주세요');look();
  if(result==='kept'||result==='sent')setTimeout(back,2600);
  return result;
}
