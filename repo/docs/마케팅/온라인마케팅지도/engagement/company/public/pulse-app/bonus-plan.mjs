// 납품 보너스 꾸러미(12-18): 상품마다 담는 칸. 서버(pulse-bonus.mjs)와 손님 · 직원 화면이 같은 표를 읽는다.
// 같은 소재(승인한 시안의 장면, 이미 만든 모델과 제품 자료)로 만들어, 손님이 납품 파일을 받은 날 바로 올릴 거리를 함께 받게 한다.
// reel: 짧은 판 칸 — 'required'(채워야 올림) · 'optional'(비워도 올림) · ''(칸 없음). seconds: 짧은 판 길이(이름에만 쓴다, 0이면 길이를 정하지 않는다).
// 15초는 첫 3초를 바꾼 6초 한 편, 30초는 이미 받은 15초 편집본의 첫 3초를 바꾼 한 편이다.
// 60초는 짧은 편집본이 없어(납품 파일은 본편과 시리즈 편) 새로 줄이지 않고 본편(시리즈면 첫 편)의 첫 3초만 바꾼 한 편이다(main) — 같은 소재로 우리 부담이 적게.
// 기업은 협의한 구성이 저마다 달라 짧은 판을 넣을 때만 넣는다.
// replies: 댓글과 메시지로 자주 오는 물음과 바로 보낼 답변(12-25). 모든 상품이 열 개까지이고, 비워도 올린다(bonusMissing이 세지 않는다).
// feed: 사진 상품은 썸네일 대신 피드용 4:5로 잘라 둔 사진 세 장이다. 구성이 없는 옛 프로젝트에는 꾸러미가 없다.
const plan=(reel,seconds,{main=false,feed=false}={})=>Object.freeze({reel,seconds,main,thumbnails:3,captions:3,replies:10,feed});
export const BONUS_PLAN=Object.freeze({s15:plan('required',6),s30:plan('required',15),s60:plan('required',0,{main:true}),corp:plan('optional',0),photo:plan('',0,{feed:true})});
// captions: 안 수, caption: 한 안의 글자 수, hashtags: 해시태그 글자 수, replies: 답변 수, ask · answer: 물음과 답변 하나의 글자 수, files: 꾸러미 전용 파일 상한(채울 칸 넷과 다시 올리는 몫), graceMs: 칸에 붙지 않은 파일을 정리하기 전 기다림.
export const BONUS_LIMITS=Object.freeze({captions:3,caption:400,hashtags:200,replies:10,ask:120,answer:400,thumbnails:3,files:12,graceMs:3600000});
// 캡션을 손님 말투로 고쳐 보는 무료 1분 실습(끝맺음 카드의 실습 줄과 같은 주소 — 꾸러미가 올라간 방에서는 꾸러미 칸으로 옮긴다).
export const BONUS_PRACTICE_URL='https://synk.im/shift/ai-one-task/?role=shop&task=adCopy';
// 선물 종류(12-24 손끝과 선물 설계 4절): 차례가 곧 손님에게 놓는 차례다. loop 매장 화면용 반복 영상, making 제작 과정 영상, sheet 캐릭터 시트 두 장, profile 프로필 그림.
export const GIFT_KINDS=Object.freeze(['loop','making','sheet','profile']);
// files: 선물 전용 파일 상한, graceMs: 붙지 않은 파일을 정리하기 전 기다림, lateMs: 납품보다 이만큼 늦게 올린 것만 따로 알린다.
export const GIFT_LIMITS=Object.freeze({files:14,graceMs:3600000,lateMs:600000});
export const bonusPlanOf=pkg=>typeof pkg==='string'&&Object.hasOwn(BONUS_PLAN,pkg)?BONUS_PLAN[pkg]:null;
// 상품마다 넣는 선물: 영상 상품은 반복 영상과 제작 과정 영상, 인물을 맡긴 방은 시트와 프로필이 더해진다. 사진 상품에는 영상 선물이 없다. 구성이 없는 옛 프로젝트는 비어 있다.
export function giftPlanOf(pkg,{persona=false}={}){
  const planned=bonusPlanOf(pkg);if(!planned)return [];
  return [...(planned.feed?[]:['loop','making']),...(persona?['sheet','profile']:[])];
}
// 아직 채우지 않은 칸: 'reel' · 'thumbnails' · 'captions' · 'hashtags'(캡션 세 안과 함께 드리기로 한 칸이라 비우고 올리지 않는다).
// 짧은 판의 길이와 비율은 서버가 재지 않는다(올린 파일의 길이 · 크기를 기록하지 않는다) — 채우는 직원이 확인한다.
export function bonusMissing(planned,bonus){
  if(!planned)return [];
  const b=bonus&&typeof bonus==='object'?bonus:{},missing=[];
  if(planned.reel==='required'&&!(typeof b.reel==='string'&&b.reel))missing.push('reel');
  if(!Array.isArray(b.thumbnails)||b.thumbnails.filter(value=>typeof value==='string'&&value).length<planned.thumbnails)missing.push('thumbnails');
  if(!Array.isArray(b.captions)||b.captions.filter(value=>typeof value==='string'&&value.trim()).length<planned.captions)missing.push('captions');
  if(!(typeof b.hashtags==='string'&&b.hashtags.trim()))missing.push('hashtags');
  return missing;
}
