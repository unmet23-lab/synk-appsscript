'use strict';
// 기기 안에서만 처리한다. 원문, 이웃 벡터, 시험 이름과 게시물 번호를 장부에 남기지 않는다.
const 효율=require('./판단효율.js');
const 운영=require('./판단운영.js');
function 켜짐(env=process.env,자리=운영.운영자리()){
  return 자리==='pc' && ![env.SYNK_DECISION_MODEL,env.SYNK_AGENT_LOOP_V1,env.SYNK_DECISION_PROVIDER].includes('off');
}
function 기록(업무,대상,수,키,ms=0){
  if(!대상||!켜짐())return;
  효율.기록({...효율.새회차(업무,대상,수),분류제안:수,연결확인:수,보류:대상-수,판단ms:ms,완료:true},키);
}
const 붙임=x=>String(x??'').normalize('NFC').toLowerCase().replace(/\s+/gu,'');
function 벡터(x){
  const s=붙임(x),v=new Set();
  for(let i=1;i<s.length;i++)v.add(s.slice(i-1,i+1));
  return v;
}
function 유사도(a,b){
  if(!a.size||!b.size)return 0;
  let n=0;
  for(const x of a)if(b.has(x))n++;
  return n/Math.sqrt(a.size*b.size);
}
const 예시=[
  ['가격문의','가격·가성비','가격이 얼마인가요|가격은 얼마예요|얼마예요|얼마에요|가격 알려주세요|가격 궁금해요|가격이 어떻게 되나요|얼마인가요|가격은요|가격 문의합니다'],
  ['구매의향','구매 의도·후기','사고 싶어요|구매하고 싶어요|구매 원합니다|주문하고 싶어요|사고 싶다|살래요|저도 사고 싶어요|바로 구매할게요'],
  ['단순관심','칭찬·감탄','너무 예쁘다|너무 예뻐요|너무 이쁘다|최고예요|정말 멋있어요|너무 멋있다|진짜 예쁘다|너무 귀엽다|대박|너무 좋아요'],
  ['정보요청','제품 정보 요청','제품명 알려주세요|링크 주세요|링크 부탁드려요|품번 알려주세요|제품 정보 궁금해요|정보 좀 주세요|구매처 알려주세요'],
  ['콘텐츠요청',null,'다음 편도 만들어 주세요|다음 편 기다릴게요|2탄 부탁드려요|2탄 만들어주세요|사용법 영상 부탁드려요|자막 넣어주세요|다음 편도 보고 싶어요'],
  ['불만',null,'너무 불편해요|환불해주세요|작동이 안 돼요|실망입니다|소리가 안 들려요|광고가 너무 많아요|설명이 너무 어려워요|광고 너무 많아요'],
].flatMap(([종류,주제,글])=>글.split('|').map(x=>({종류,주제,글:붙임(x)})));
function 반응(글){
  const s=붙임(글);
  if(!s||s.length>32)return null;
  const 본문=s.replace(/[.!?~]+$/u,'');
  const 후보=예시.find(x=>x.글===본문);
  if(후보){
    if(s.includes('?')&&!['가격문의','정보요청'].includes(후보.종류))return null;
    return {종류:후보.종류,주제:후보.주제};
  }
  return null;
}
function 댓글분류({항목,크기,낱말,대조}){
  const 시작=Date.now(),후보=new Map(),확정=new Map(),비교=new Map();
  if(!항목.length||new Set(항목.map(h=>h.키)).size!==항목.length)return null;
  for(const h of 항목){
    const t=반응(h.글)?.주제;
    if(t&&JSON.stringify(낱말(h.글))===JSON.stringify([t]))후보.set(h.키,[t]);
  }
  if(!후보.size)return null;
  const 검사=대조??(효율.검증필요('댓글')||효율.대조차례(항목.map(h=>h.키).join('/')));
  const m=효율.새회차('댓글',항목.length,후보.size,검사);
  // 대조를 위해 새 호출을 만들지 않는다. 한 묶음도 줄지 않으면 기존 답과 전부 비교한다.
  const 적용=!검사&&후보.size>=(항목.length-1)%크기+1;
  for(const [k,t] of 후보)(적용?확정:비교).set(k,t);
  m.자동=확정.size;m.보류=항목.length-m.자동;
  m.판단ms=Date.now()-시작;
  return {확정,비교,m};
}
// 수요 보강은 보고용이다. 한 문장 전체를 설명하는 한 행만 허용한다.
// 각 행에서만 허용한 앞말, 요청과 종결 부호를 사용한다. 중간이나 뒷부분을 떼어 해석하지 않는다.
const 문장표=[
  ['구매의향','구매 의도·후기',/^(?:이거|이제품|저도|저는|그거저도|저도이거|바로)?(?:사고싶(?:어|어요|다)|구매하고싶(?:어요|습니다)|구매할게요|사야겠(?:다|어요|네요)|주문하고싶(?:어요|습니다)|주문할게요|사야지|살래요)[.!~]*$/u],
  ['가격문의','가격·가성비',/^(?:이거|이건|이제품|그제품|이상품|이거는|이제품은)?(?:얼마(?:인가요|인가|에요|예요|죠|입니까)|가격(?:이|은|을)?(?:좀)?(?:알려주(?:세요|실수있나요)|궁금(?:해요|합니다)|어떻게되나요|문의(?:드려요|합니다)|요\?|\?)|몇원(?:인가요|이에요|이죠))[.?!~]*$/u],
  ['정보요청','제품 정보 요청',/^(?:이거|이건|이제품|이상품|새상품|상품|제품|구매|저도|저도제품|여기|혹시)?(?:(?:구매처|링크|품번|정보|제품명|브랜드)(?:를|가|이|도|좀|는|은)?(?:좀)?(?:알려주(?:세요|실수있나요)|부탁(?:드려요|드립니다|해요)|주세요|궁금(?:해요|합니다)|요\?|\?)|어디서(?:사나요|사요|살수있나요|구매하나요|구입하나요))[.?!~]*$/u],
  ['단순관심','칭찬·감탄',/^(?:너무|넘|정말|진짜|와|와진짜|아주|완전)?(?:최고(?:다|예요|에요|입니다)?|예쁘(?:다|네요)|예뻐(?:요)?|이쁘(?:다|네요)|멋있(?:다|어요|네요)|귀여워(?:요)?|귀엽다|대박(?:이다|이네요)?)[.!~]*$/u],
  ['콘텐츠요청',null,/^(?:비교|사용법|다음|다음번|저도|혹시|이제품)?(?:영상|편|콘텐츠|주제|컨텐츠|소개|리뷰|자막|비교|설명|2탄)(?:도|을|를|좀|한번|더|다시|추가)?(?:만들어주세요|올려주세요|부탁(?:드려요|드립니다|해요)|해주세요|해주실수있나요|해주시면좋겠어요|보고싶어요)[.!?~]*$/u],
  ['불만',null,/^(?:이거|이건|이제품|이상품|너무|정말|진짜|저는|저도)?(?:실망(?:했어요|했습니다|입니다|이에요)|불편(?:해요|합니다|하네요)|최악(?:이에요|입니다)|환불(?:요청합니다|해주세요|부탁드립니다))[.!~]*$/u],
];
function 반응보강(글,주제){
  if(!Array.isArray(주제)||!주제.length)return null;
  const s=붙임(글);
  if(!s||s.length>32)return null;
  const 후보=문장표.filter(([,,re])=>re.test(s));
  if(후보.length!==1)return null;
  const [종류,필요주제]=후보[0];
  if(필요주제&&!주제.includes(필요주제))return null;
  if(종류==='단순관심'&&주제.length!==1)return null;
  return {종류};
}
function 수요(항목,나눔={}){
  const 누락=나눔.낱말로?.댓글;
  const 실패=new Set(Array.isArray(누락)?누락:[]);
  const 수={},원문별={},중복=new Map();let 반복=0,분류=0;
  for(const c of 항목){
    const 글=붙임(c?.글);
    if(!글)continue;
    const r=반응(글)??((누락==null||Array.isArray(누락))&&!실패.has(c.키)&&반응보강(글,나눔.댓글?.[c.키]));
    if(r)원문별[r.종류]=(원문별[r.종류]||0)+1;
    if(중복.has(글)){
      반복++;
      if(중복.get(글)!==r?.종류)중복.set(글,null);
    }else 중복.set(글,r?.종류);
  }
  for(const 종류 of 중복.values()){
    if(종류){수[종류]=(수[종류]||0)+1;분류++;}
  }
  return {원댓글:항목.length,반복,고유문구:중복.size,분류,보류:중복.size-분류,후보:수,반복포함:원문별};
}
function 수요보고(항목,저장,키,나눔){
  if(!켜짐())return;
  try{
    const 시작=Date.now(),v=수요(항목,나눔),ms=Date.now()-시작;
    저장(v);
    기록('수요분류',v.고유문구,v.분류,키,ms);
  }catch{console.warn('댓글 수요 집계를 저장하지 못했습니다.');}
}
function 보충(줄들){
  const 수=new Map();
  for(const r of 줄들){
    const t=r.채점?.노트;
    if(!['끝맺음','길이','빠진말'].includes(t)||r.채점출처||r.채점?.확신!=='높음'||r.코치노트!==t||r.맞댐!=='일치'||
       (Object.hasOwn(r,'카본노트')&&(r.카본노트!==t||r.두채점같음!==true))||!r.id)continue;
    if(!수.has(t))수.set(t,new Set());
    수.get(t).add(r.id);
  }
  const 설명={끝맺음:'상대와 상황에 맞는 문장 끝을 비교해 보세요.',길이:'같은 뜻을 짧고 길게 말하는 예시를 들어 보세요.',빠진말:'말하기 전에 꼭 들어갈 낱말을 먼저 짚어 주세요.'};
  return [...수].filter(([,v])=>v.size>=2).map(([종류,v])=>({종류,건수:v.size,제안:설명[종류]}));
}
function 반복시험(전,현재,식별){
  const 목록=[];
  for(const w of 현재.워크플로){
    const o=전?.워크플로?.[w.워크플로];
    if(o?.상태!=='빨강'||w.상태!=='빨강'||!o.최신run||!w.최신?.run||o.최신run===w.최신.run||
       !w.자세히?.시험?.length||!o.알린실패?.length||
       (w.첫빨강확실&&Date.parse(w.첫빨강?.시각)>Date.parse(o.최신시각))||!(Date.parse(w.최신.시각)>Date.parse(o.최신시각)))continue;
    const ids=[...new Set(식별(w))];
    if(!ids.length)continue;
    const 반복=ids.filter(k=>o.알린실패.includes(k)).length;
    목록.push({run:w.최신.run,반복,처음보는시험:ids.length-반복});
  }
  return 목록;
}
function 업무추천(목표,장들,id){
  const 글=붙임(목표).slice(0,240);
  if(글.length<6)return null;
  const v=벡터(글);
  const 이웃=장들.filter(x=>x.id!==id&&x.제목&&x.머리).map(x=>({x,점수:유사도(v,벡터(x.제목))}))
    .filter(a=>a.점수>=.28).sort((a,b)=>b.점수-a.점수).slice(0,3);
  if(!이웃.length)return null;
  const {x,점수}=이웃[0];
  const 소속=[...new Set(이웃.map(a=>a.x.머리.부서))];
  const 맞음=점수>=.45&&소속.length===1&&typeof 소속[0]==='string'&&소속[0].trim().length>0;
  const 차례=이웃.map(a=>Number(a.x.머리.차례)).filter(n=>Number.isSafeInteger(n)&&n>0);
  return {대조할작업:x.id,상태:x.머리.상태,중복검토:점수>=.8,담당후보:맞음?소속[0]:null,
    참고차례:맞음&&차례.length>=2&&차례.length===이웃.length&&new Set(차례).size===1?차례[0]:null};
}
module.exports={켜짐,기록,반응,댓글분류,수요,수요보고,보충,반복시험,업무추천};
