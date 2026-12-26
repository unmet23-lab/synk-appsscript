import {esc,prose,cutAt} from './api.mjs';
import {t,k,locale} from './i18n.mjs';
import {localeMenu,offeredLocales,LOCALE_EVENT} from './locale-menu.mjs';
import {ACTIVE_ROSTER_MODELS,IDOL_TEAMS,SOLO_MODEL_IDS,isOriginalCharacter} from './casting-catalog.mjs';
import {KINDS,PACKAGES,GROUPS,groupOf,guessGroup,isDigitalProduct,MODEL_LINES,MODEL_PICKS,ACTIONS,priceText,dueDay,startUrlOf,isMail,DRAFT_FILES_GONE} from './request-data.mjs';
import {seatText,rememberSent} from './request-flow.mjs';
import {canPick,dropFromSheet,featsOf,fillFromSheet,followSheet,goodsOf,isWholeShop,nameKey,ownLine,pickedPrice,readOnSheet,sheetMark,shopKind,shopScene,wholeAd} from './sheet-in.mjs';
import {countLines,sheetText,sureSheet} from './shop-sheet.mjs';
import {backSteps} from './back-steps.mjs';
import {inSight,keysRise,writeIn} from './touch.mjs';
import {putText} from './motion.mjs';

// PULSE 새 의뢰서(12-14, 설계 docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md). 퀀텀점프 시안 B 룩북을 옮겼다.
// 주소 하나를 먼저 읽어(POST /pulse/api/request/read) 제품 · 모델 · 장면 · 한마디 · 길이 · 소리 · 끝 화면 일곱 칸을 채운 초안을 보이고,
// 손님은 틀린 칸만 바꾼다. 우리 가게 한 장을 들고 온 손님(12-25)은 주소 대신 이번에 광고할 것 하나만 고르고(shopHTML), 같은 읽기 길로 초안을 받는다. 보낼 때는 성함 · 연락받을 곳 · 동의 둘만 묻고 기존 접수 길(/pulse/api/request/submit)로 보낸다.
// 화면의 선택은 모두 서버 답 칸에 바로 적힌다(models · scene · oneThing · package · music · endCard · endLine · facts · action) — 담당자 확인 때
// carryToStrategy가 제작 설계의 필수 세 칸을 채울 수 있게. 앱의 CSP(style-src 'self')는 style 속성을 막으니 그림 자리는 반으로, 색과 진행 막대는 CSSOM으로 준다.

const CSS_ID='pulse-request-draft-css';
// 처음 열 때 한 번만 붙이고, 다 읽은 뒤에 그린다(맨 화면이 잠깐 맨 글자로 보이지 않게). 못 읽어도 3초 뒤에는 연다.
export function loadDraftCss(){
  if(typeof document==='undefined')return Promise.resolve();
  const have=document.getElementById(CSS_ID);if(have)return have.dataset.ready?Promise.resolve():new Promise(resolve=>{have.addEventListener('load',resolve,{once:true});have.addEventListener('error',resolve,{once:true});setTimeout(resolve,3000);});
  return new Promise(resolve=>{const link=document.createElement('link');link.id=CSS_ID;link.rel='stylesheet';link.href='./request-draft.css';const done=()=>{link.dataset.ready='1';resolve();};link.onload=link.onerror=done;setTimeout(resolve,3000);document.head.append(link);});
}
// 새 의뢰서로 열 초안인가(설계 검수 CA8). 맞춤 인물 · 내 모델 · 맞춤 전속 · 보내는 중인 초안과, 옛 단계로 쓰던 초안은 지금 의뢰서(request-flow.mjs)로 연다.
// 초안이 없거나 비었거나, 새 의뢰서가 쓰던 것(step 'draft' 또는 읽기 결과가 있음)이면 새 의뢰서다. 60초 진단에서 넘어온 새 초안도 새 의뢰서가 받는다.
// NAMING: 이름 적기에서 적으시던 초안의 단계 이름(12-26). 옛 의뢰서의 단계 이름과 겹치지 않는다.
const NAMING='naming';
export function fitsDraft(backend){
  if(!backend||backend.personaPick||backend.customExclusive||backend.sending)return false;
  const a=backend.answers||{};
  if(['custom','persona'].includes(a.modelChoice))return false;
  if(backend.pageRead||['draft',NAMING].includes(backend.step))return true;
  if(backend.fitApplied)return true;
  return !(backend.step||a.name); // 사진만 있는 초안은 이름 적기에서 사진부터 올리신 것이다. 옛 단계는 저장할 때마다 단계 이름을 남긴다
}

const ASSET='./assets/request/';
const ROOM=id=>`${ASSET}draft-scene-${id}.webp`;
// 장면 넷 · 소리 셋 · 끝 화면 셋(서버 pulse-requests.mjs SCENES · MUSIC · ENDS와 같은 ID). 소리 두 곡은 회사 음악 창고 곡에서 자른 20초다.
const SCENES=Object.freeze([
  {id:'gallery',name:k('콘크리트 갤러리'),sub:k('아침 빛, 차갑고 조용하게')},
  {id:'linen',name:k('창가의 하얀 침구'),sub:k('겨울 아침, 포근하게')},
  {id:'table',name:k('밝은 나무 식탁'),sub:k('오전 햇살, 맑고 따뜻하게')}, // 12-26 나머지 셋은 향수를 예시로 잡은 방이라, 먹는 것과 동네 가게가 놓일 자리를 더했다
  {id:'bar',name:k('밤의 바'),sub:k('낮은 불빛, 깊게')},
]);
const SOUNDS=Object.freeze([
  {id:'warm',name:k('따뜻한 연주'),sub:k('포근하게 아래에 깔리는 피아노 연주입니다.'),src:`${ASSET}draft-music-warm.mp3`},
  {id:'night',name:k('낮은 신스'),sub:k('밤공기처럼 아래에 깔리는 소리입니다.'),src:`${ASSET}draft-music-night.mp3`},
  {id:'quiet',name:k('음악 없이'),sub:k('음악 없이 제품 소리와 숨소리만 남깁니다.'),src:''},
]);
const END_KINDS=Object.freeze([
  {id:'product',name:k('로고와 제품'),sub:k('마지막 2.5초 동안 제품과 로고가 화면에 나옵니다.')},
  {id:'line',name:k('로고와 행사 문구'),sub:k('제품과 로고에 행사나 안내 문구 한 줄을 함께 넣습니다.')},
  {id:'logo',name:k('검은 바탕에 로고만'),sub:k('제품 없이 로고 한 줄로 조용히 끝냅니다.')},
]);
// 가게 자체를 알리는 광고에서 달라지는 말(카본, 2026-12-25). 「제품」이라고 적힌 것만 바꾼다.
const SHOP_WORDS=Object.freeze({
  product:{name:k('로고와 가게'),sub:k('마지막 2.5초 동안 가게 사진과 로고가 나옵니다.')},
  line:{sub:k('가게 사진과 로고에 행사나 안내 문구 한 줄을 함께 넣습니다.')},
  logo:{sub:k('사진 없이 로고 한 줄로 조용히 끝냅니다.')},
  quiet:{sub:k('음악 없이 가게 소리와 숨소리만 남깁니다.')},
});
// 모델마다 장면 사진을 찍은 곳(출연진 명세의 장면 이름을 짧게).
const PLACES=Object.freeze({
  F12:k('볕 드는 하얀 벽 앞'),F13:k('서울 옥상'),F14:k('하얀 돌 테라스'),
  M11:k('어두운 콘크리트 홀'),M12:k('빛이 비껴드는 벽 앞'),M13:k('콘크리트 작업실'),M14:k('콘크리트 스튜디오'),
  F08:k('볕 좋은 야외 카페'),M07:k('루프탑 카페'),M08:k('햇살 드는 갤러리'),
  IP01:k('펠트 스튜디오'),IP02:k('매트 블랙 스튜디오'),IP03:k('벨벳 스튜디오'),IP04:k('니트 스튜디오'),IP05:k('하늘색 스튜디오'),IP06:k('퍼 스튜디오'),
});
// 길이 칸의 말(값 · 기간 · 수정 횟수는 PACKAGES 하나에서 읽는다).
const PKG_TEXT=Object.freeze({
  s15:{sc:k('15초 한 편'),ms:k('15초 한 편'),note:k('릴스와 쇼츠에 맞는 길이입니다. 처음이시면 이 길이를 권합니다.'),gets:[k('15초 영상 한 편, 자막 있는 판과 없는 판'),k('확정한 글 콘티와 장면 이미지')],sec:15},
  s30:{sc:k('30초와 15초, 6초 편집본'),ms:k('30초와 편집본'),note:k('한 번 만들어 채널마다 나눠 씁니다.'),gets:[k('30초, 15초, 6초 영상 파일'),k('확정한 글 콘티와 장면 이미지')],sec:30},
  s60:{sc:k('60초 브랜드 필름이나 30초 시리즈 세 편'),ms:k('60초 필름'),note:k('유튜브와 홈페이지에 오래 걸어 둘 영상입니다.'),gets:[k('60초 한 편이나 같은 모델 30초 시리즈 세 편'),k('확정한 글 콘티와 장면 이미지')],sec:60},
  corp:{sc:k('기업 홍보영상'),ms:k('기업 홍보영상'),note:k('30초에서 60초 영상과 편집본, 기획서까지 함께 만듭니다.'),gets:[k('협의한 구성의 영상 파일과 기획서'),k('확정한 글 콘티와 장면 이미지')],sec:30},
  photo:{sc:k('모델 사진 다섯 장'),ms:k('사진 다섯 장'),note:k('영상 전에 먼저 써 보시는 분이 많습니다.'),gets:[k('모델이 제품을 든 사진 다섯 장, 긴 변 2048px')],sec:0},
});
const PARTS=Object.freeze(['product','model','scene','line','len','sound','end']);
// 칸 이름은 문맥 'part'로 따로 옮긴다(같은 낱말의 다른 자리 번역, 예: 한마디 Note와 겹치지 않게).
const partLabel=id=>({product:t('제품',null,'part'),model:t('모델',null,'part'),scene:t('장면',null,'part'),line:t('한마디',null,'part'),len:t('길이',null,'part'),sound:t('소리',null,'part'),end:t('끝 화면',null,'part')})[id]||'';
const ACTION_OF=Object.freeze({product:'buy',app:'install',place:'visit',brand:'remember'});
const ACTION_WHY=Object.freeze({buy:k('보고 나서 사러 가도록 끝냅니다.'),install:k('보고 나서 설치하도록 끝냅니다.'),visit:k('보고 나서 찾아오도록 끝냅니다.'),ask:k('보고 나서 문의하도록 끝냅니다.'),remember:k('이름을 기억하도록 끝냅니다.')});
// 「제품 · 앱 · 매장 · 회사」 갈래 짐작을 종류 하나로(이름 길에서 서버 읽기가 막혔을 때만).
const KIND_OF_GROUP=Object.freeze({product:'living',app:'app',place:'place',brand:'brand'});
// 오늘 보내면 받는 날은 방향과 글 콘티를 주고받는 일주일을 더한 어림이라 「쯤」으로만 말한다(지금 의뢰서 PAY_LEAD와 같다).
const PAY_LEAD=7;
const BASE=[4,4,4,3];
const READ_LIMIT_MS=35000,CAPTURE_LIMIT_MS=60000; // 캡처는 올리는 시간이 더 든다
// 12-16 스마트스토어 · 쿠팡처럼 바깥 읽기를 늘 막는 쇼핑몰은 읽기를 기다리지 않고 바로 캡처 올리기로 잇는다(전에는 최대 35초를 기다린 뒤에야 캡처 입구가 나왔다).
const CAPTURE_FIRST=/(^|\.)(smartstore\.naver\.com|brand\.naver\.com|coupang\.com)$/i;
const CAPTURE_HOW=k('화면을 캡처해 올려 주시면 캡처 속 제품 이름과 가격, 특징을 읽어 초안을 만듭니다. 휴대폰 캡처도 됩니다.'),CAPTURE_PASTE=k('컴퓨터에서는 캡처한 뒤 Ctrl V로 바로 붙여 넣으셔도 됩니다.');
// 12-17 캡처 먼저 화면(197판 최종 검수 F2): 머리 글과 큰 제목이 같은 일(캡처 올리기)을 말하고 초점도 캡처 올리기에 둔다. 이름 칸은 캡처가 없을 때의 길로 아래에 남는다.
const CAPTURE_FIRST_HEAD=[k('캡처 한 장만'),k('올려 주시면 됩니다.')],CAPTURE_FIRST_NOTE=k('이 쇼핑몰은 주소만으로 내용을 불러올 수 없어 캡처 한 장으로 같은 초안을 만듭니다. 캡처가 없으면 아래에 제품 이름과 한 줄만 적어도 됩니다.');
export const captureFirst=url=>{try{return CAPTURE_FIRST.test(new URL(url).hostname);}catch{return false;}};
// 읽지 못한 주소를 이름 적기에 함께 세우는 꼴(view.failed). 늘 막는 쇼핑몰이면 캡처부터 권한다.
const failedAt=url=>captureFirst(url)?{url,reason:'capture-first',first:true}:{url,reason:'error'};
// 가게 한 장에서 고르는 자리에서는 캡처보다 목록이 빠르니 까닭만 적는다.
const shopFailed=(url,reason='http_403')=>({url,reason:captureFirst(url)?'http_403':reason});
// 한글 글자판인 채로 친 주소(ㅏㅑㅡ@…)는 메일이 아니다. 그대로 받으면 답을 드릴 길이 없다.
const PHONE=/^[0-9+\-(). ]{7,30}$/;
const COLOR=/^#[0-9a-f]{6}$/i;
// 조사: 한국어 화면에서만 쓰는 값이다(영어 문장은 이 자리표를 쓰지 않는다). 끝의 문장부호는 건너뛰고, 숫자는 읽는 소리로 받침을 본다.
const J=Object.freeze({ro:['으로','로'],eun:['은','는'],i:['이','가'],eul:['을','를']}); // i18n-skip
function josa(word,[withF,without]){
  const s=String(word??'').replace(/[\s.,!?'"…」』)\]]+$/,'');const ch=s.slice(-1),code=ch.charCodeAt(0)-0xAC00;
  let final=0,rieul=false;
  if(code>=0&&code<11172){final=code%28;rieul=final===8;}
  else if(/\d/.test(ch)){final='013678'.includes(ch)?1:0;rieul='178'.includes(ch);}
  // 영문은 끝 글자를 읽는 소리로 본다. m, n, ng, ck와 모음 바로 뒤의 b, c, k, p, t는 받침(com 컴, net 넷), l은 ㄹ 받침(gmail),
  // 그 밖(r, s, d, 자음 뒤 t처럼 test 테스트)은 받침 없음. 예) naver.com으로, gmail로, pulse.test로(카본 B7)
  else if(/[a-z]/i.test(ch)){const w=s.toLowerCase();rieul=w.endsWith('l');final=rieul||/(?:[mn]|ng|ck|[aeiou][bckpt])$/.test(w)?1:0;}
  if(withF===J.ro[0])return final&&!rieul?withF:without;
  return final?withF:without;
}
const clip=(value,n)=>cutAt(String(value??'').trim(),n);
const FEAT_MAX=60,FACTS_MAX=300; // 특징 한 줄의 길이와, 모두 합쳐 서버가 받는 길이(pulse-requests.mjs facts)
const fmt=s=>`${Math.floor(s/60)}:${String(Math.round(s%60)).padStart(2,'0')}`;
const fmtF=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const split=line=>{const i=line.indexOf(',');return i<0?[line,'']:[line.slice(0,i+1),line.slice(i+1).trim()];};
const model=id=>ACTIVE_ROSTER_MODELS.find(item=>item.id===id)||null;
const sceneOf=id=>{const m=model(id);if(!m)return '';return isOriginalCharacter(id)?m.image:`${ASSET}model-scene-${id.toLowerCase()}.webp`;};
const posOf=id=>isOriginalCharacter(id)?'pi':'pm';
const mName=id=>t(model(id)?.name||'',null,'model');
const teamLabel=id=>{const team=IDOL_TEAMS.find(item=>item.members.includes(id));if(team)return t('아이돌 {team}',{team:team.name});if(SOLO_MODEL_IDS.includes(id))return t('솔로 모델');if(isOriginalCharacter(id))return t('캐릭터');return '';};
const sceneById=id=>SCENES.find(item=>item.id===id)||SCENES[0];
const soundById=id=>SOUNDS.find(item=>item.id===id)||SOUNDS[0];
const endById=id=>END_KINDS.find(item=>item.id===id)||END_KINDS[0];
const pkgById=id=>PACKAGES.find(item=>item.id===id)||PACKAGES[0];
const ptext=id=>PKG_TEXT[id]||PKG_TEXT.s15;
const dueLine=pkg=>{const day=pkg?.days?dueDay(pkg,new Date(Date.now()+PAY_LEAD*86400000)):'';return day?t('{date}쯤 받음',{date:day}):t('기간은 협의');};
// 받는 날이 어떻게 나온 날인지(12-25): 「결제하신 날부터 10일」 옆에 17일 뒤 날짜만 서면 헷갈린다.
const dueWhy=pkg=>!pkg?.days?'':pkg.photo?t('첫 장으로 방향을 맞추는 데 일주일쯤, 결제하신 뒤 만드는 데 {days}일을 잡은 날입니다.',{days:pkg.days}):t('방향과 글 콘티를 정하는 데 일주일쯤, 결제하신 뒤 만드는 데 {days}일을 잡은 날입니다.',{days:pkg.days});
const opening=text=>text.charAt(0).toUpperCase()+text.slice(1); // 쉼표 뒤에 붙던 영어 글이 줄 머리에 설 때
const pair=(a,b)=>t('{a}, {b}',{a,b});
const contactKind=value=>isMail(value)?'email':PHONE.test(value)&&/\d{7}/.test(value.replace(/\D/g,''))?'phone':'';
// 명함이나 문자에서 붙여 넣은 번호와 메일에는 보이지 않는 빈칸, 긴 붙임표, 끝에 붙은 쉼표가 섞인다. 눈에는 맞는 번호라 다시 적으라고 하지 않고 여기서 고른다.
const tidyContact=value=>String(value??'').replace(/[\u200b-\u200f\u2060\ufeff]/g,'').replace(/[\u2010-\u2015\u2212\uff0d]/g,'-').replace(/\s+/g,' ').trim().replace(/[\s,;.]+$/,'');
// 가게 한 장에서 이번에 광고할 것을 고르는 자리: 파는 것 여섯까지('0'~'5'), 가게 전체('all'), 직접 적기('own'). 고를 이름이 하나도 없는 한 장이면 null이다.
// 이미 정한 이름이 있으면 그것이 골라져 있고, 없으면 첫 상품부터다. back은 만든 초안에서 다시 고르러 온 것이다.
const shopPick=(shop,name='')=>{
  const key=nameKey(name),at=key?shop.goods.findIndex(item=>nameKey(item.t)===key):shop.goods.length?0:-1;
  if(at>=0)return {pick:String(at),own:''};
  return shop.name&&(!key||key===nameKey(shop.name))?{pick:'all',own:''}:{pick:'own',own:clip(name,120)};
};
function shopOf(sheet,name){if(!sheet||!canPick(sheet))return null;const shop={sheet,goods:goodsOf(sheet),name:clip(sureSheet(sheet).name,120),back:false};return Object.assign(shop,shopPick(shop,name));}
const pickedName=shop=>shop.pick==='all'?shop.name:shop.pick==='own'?clip(shop.own,120):shop.goods[+shop.pick]?.t||'';

export function mountDraftFlow(root,{backend,onRoom,onExit}){
  const a=backend.answers;
  if(!a.slots||typeof a.slots!=='object')a.slots={};
  let read=backend.pageRead||null;
  const lineFromAnswer=()=>{const list=(read?.lines||[]).map(item=>item?.t);return list.includes(a.oneThing)?'':a.oneThing||'';};
  const named=backend.step===NAMING?{name:a.name||'',note:a.facts||''}:null;
  // 들고 온 우리 가게 한 장(12-25): 빈칸만 채우고 의뢰와 함께 보낼 한 장으로 둔다. 앞서 실어 둔 한 장이 있으면 그 글 그대로인 칸만 새 한 장을 따른다.
  // beforeSheet: 한 장을 넣기 앞의 답. 이름 적기에서 저장할 때 쓴다(keeping). 한 장은 「초안 만들기」를 누르실 때 처음 서버로 간다. sheetLine: 한 장에서 옮겨 적은 한 줄 소개.
  const sheetIn=backend.sheetIn||null,beforeSheet=sheetIn?{sheet:a.sheet,company:a.company,audience:a.audience,avoidNote:a.avoidNote}:null,sheetLine=sheetIn?clip(sheetIn.line,300):'';
  const sheetWas=countLines(a.sheet)?a.sheet:null,sheetFilled=!!sheetIn&&fillFromSheet(a,sheetIn,sheetWas);
  if(sheetIn)a.sheet=sheetIn;
  // 고쳐 온 한 장이면 앞 한 장의 글이 그대로 남은 자리도 새 한 장을 따른다. 이 초안이 지금 한 장으로 읽은 것이 아니면(stale) 같은 것을 다시 골라도 새 글로 읽는다.
  const renewed=!!sheetIn&&!!sheetWas&&JSON.stringify(sheetWas)!==JSON.stringify(sheetIn);
  if(renewed)followSheet(a,sheetIn,sheetWas);
  read=readOnSheet(read,a,a.sheet);
  const stale=()=>read?.mark!==sheetMark(a.sheet);
  const view={
    phase:read?.name||backend.step==='draft'?'draft':read&&!read.ok&&read.url||backend.step===NAMING||Object.values(a.slots).some(slot=>slot?.files?.length)?'name':'ask', // 초안까지 가셨으면 이름을 지운 채 나가셨어도 초안이다. 이름은 제품 칸에서 마저 적으신다(12-26 검수)
    open:null,pick:null,sheet:false,sent:null,miss:false,playing:true,sending:false,sendError:'',contactBad:false,
    save:'',url:'',askError:'',reUrl:null,recap:'',from:null,contact:a.email||a.phone||'',nameMiss:false,
    failed:read&&!read.ok&&read.url&&!read.name?{url:read.url,reason:read.reason||'error'}:named&&a.pageUrl?failedAt(a.pageUrl):null,
    reading:null,capture:null,uploads:{},lineCustom:'',nameDraft:named||{name:a.name||'',note:backend.fitApplied?a.oneThing||'':''},
    // paper는 함께 보낼 한 장(끄고 켜도 이 창에는 남는다), shop은 그 한 장에서 광고할 것을 고르는 자리다.
    paper:countLines(a.sheet)?a.sheet:null,paperOpen:false,shop:null,
    // 열기 전에 이미 정해진 길이(이어 쓰는 초안, 60초 진단에서 고른 구성)는 손님이 고른 것으로 친다.
    lenPicked:!!a.package,
  };
  view.shop=shopOf(view.paper,a.name);
  const naming=!!named&&view.phase!=='draft';if(naming)a.name=a.facts=''; // 이름 적기에서 담아 둔 이름과 설명(keeping)은 그 칸으로 돌려놓는다. 답은 초안을 만들 때 채운다
  // 초안이 아직 없으면 묻는 화면 대신 고르는 자리부터 연다. 고를 이름이 없는 한 장이면 이름 적기부터이고, 한 줄 소개는 채워 둔다.
  if(sheetIn&&!(view.phase==='draft'&&a.name)){
    if(view.shop){view.phase='shop';view.failed=naming&&view.failed?.url?shopFailed(view.failed.url,view.failed.reason):null;}
    else if(['ask','name'].includes(view.phase)){view.phase='name';view.nameDraft.note||=sheetLine;}
  }
  view.lineCustom=lineFromAnswer();
  // 첫 화면 출연진에서 얼굴을 누르고 들어왔으면(12-15) 그 모델로 시작한다. 읽기가 고른 추천은 이 칸을 덮지 않는다(applyRead는 빈 칸과 앞 추천만 바꾼다).
  const castIn=model(backend.castPick)?backend.castPick:'';
  if(castIn&&view.phase!=='draft'){a.models=[castIn];a.modelChoice='';}
  const castNow=()=>castIn&&a.models?.[0]===castIn?castIn:'';
  const undo=[];
  let T=0,curCut=-1,raf=0,last=0,toastTimer=0,readTimer=0,saveTimer=0,saving=null,saveAgain=false,jotted=backend.step===NAMING,closed=false,warned=false,told=false,lastPhase='',lastPick=null,trail=null; // trail: 뒤로 가기에 넣어 둔 기록(back-steps.mjs)

  root.innerHTML=`<div class="pq B"><div class="pq-view" data-view></div><div data-layer></div><audio data-snd preload="none" hidden></audio><p class="sr" role="status" aria-live="polite" data-say></p></div>`;
  const host=root.querySelector('.pq'),$=selector=>host.querySelector(selector),$$=selector=>[...host.querySelectorAll(selector)];
  const viewEl=$('[data-view]'),layer=$('[data-layer]'),snd=$('[data-snd]');
  // 읽어 주기 칸은 data-say다. data-live는 재생 무대(frame)의 표시라 같은 이름을 쓰면 무대가 글로 덮인다.
  const say=text=>{const live=$('[data-say]');if(live)live.textContent=text;};

  // ── 읽은 것과 답에서 그리는 값 ──
  const files=slot=>(a.slots[slot]?.files||[]);
  const photos=()=>files('front').map(file=>file.preview).filter(Boolean);
  const photo=()=>photos()[0]||'';
  const logo=()=>files('logo').map(file=>file.preview).find(Boolean)||'';
  // 받았지만 이 화면에 띄울 수 없는 파일(이 기기가 못 여는 HEIC, 로고 원본 SVG). 그림 대신 파일 이름으로 보이고, 받은 것과 뺄 수 있는 것을 함께 말한다(12-23).
  const unseen=slot=>files(slot).filter(file=>!file.preview&&file.fileName);
  const unseenNote=()=>t('잘 받았습니다. 화면에만 안 보일 뿐 제작에 그대로 씁니다.');
  const unseenHTML=(slot,label)=>{const list=unseen(slot);return list.length?`<span class="pfs">${list.map(file=>`<span class="pf"><span class="pf-n">${esc(file.fileName)}</span>${label?`<button type="button" data-rm="${esc(file.id)}" aria-label="${esc(`${file.fileName} ${label}`)}">${esc(t('빼기'))}</button>`:''}</span>`).join('')}<small>${esc(unseenNote())}</small></span>`:'';};
  // 한마디 후보는 셋이고, 가게 한 장의 한 줄 소개가 넷째로 선다(own — 손님이 쓴 그대로다).
  const lines=()=>(read?.lines||[]).filter(item=>item&&typeof item.t==='string'&&item.t.trim()).slice(0,4);
  const feats=()=>String(a.facts||'').split(/\n+/).map(item=>item.trim()).filter(Boolean); // 넷이 넘게 적어 주셨어도 모두다. 넷만 보이던 때는 하나를 고치면 안 보이던 것이 지워졌다(12-26 검수)
  // 제품 칸에 적는 동안의 글은 띄어쓰기와 빈칸까지 그대로 들고 있는다. 다듬는 것은 저장하는 답뿐이라, 사이에 사진이 다 올라와 다시 그려도 칸이 당겨지거나 띄어쓰기가 빠지지 않는다(12-25 검수). 답이 딴 데서 바뀌었으면 그 답을 보인다.
  const typed=(key,now)=>view.typed?.[key]?.kept===now?view.typed[key].text:null,hold=(key,text,kept)=>{view.typed={...view.typed,[key]:{text,kept}};};
  // 적어 둔 가게 이름이 있으면 그 이름을 쓴다. 상세페이지에서 읽은 브랜드만 그보다 앞선다.
  const brand=()=>clip(read?.ok&&read.brand?read.brand:a.company||read?.brand,60);
  const shortName=()=>clip(read?.short&&a.name===read.name?read.short:a.name,40)||t('이름 없는 제품');
  const subName=()=>{const name=shortName(),b=brand();return b&&name.toLowerCase().startsWith(b.toLowerCase())?name.slice(b.length).trim()||name:name;};
  const color=()=>COLOR.test(read?.color||'')?read.color:'';
  const group=()=>groupOf(a.kind)||GROUPS[0];
  const pkgList=()=>group().packages.map(id=>PACKAGES.find(item=>item.id===id)).filter(Boolean);
  // 읽기가 고른 추천. 길이는 지금 종류의 갈래 기본이다(손님이 종류를 고치면 따라간다).
  function rec(){
    const r=read?.rec||{},kind=KINDS.some(item=>item.id===r.kind)?r.kind:a.kind,picks=MODEL_PICKS[kind]||MODEL_PICKS.beauty;
    return {model:model(r.model)?r.model:picks[0],scene:SCENES.some(item=>item.id===r.scene)?r.scene:'gallery',line:lines().length?0:'custom',len:group().package,
      sound:SOUNDS.some(item=>item.id===r.music)?r.music:'warm',end:END_KINDS.some(item=>item.id===r.end)?r.end:r.endLine?'line':'product'};
  }
  const value={
    model:()=>model(a.models?.[0])?a.models[0]:rec().model,
    scene:()=>SCENES.some(item=>item.id===a.scene)?a.scene:rec().scene,
    line:()=>{const i=lines().findIndex(item=>item.t===a.oneThing);return i>=0?i:'custom';},
    len:()=>pkgList().some(item=>item.id===a.package)?a.package:rec().len,
    sound:()=>SOUNDS.some(item=>item.id===a.music)?a.music:rec().sound,
    end:()=>END_KINDS.some(item=>item.id===a.endCard)?a.endCard:a.endCard==='info'?'line':rec().end,
  };
  // 무대 자막에는 실제 문장만 쓰고, 비었을 때의 안내(직접 쓰실 문장)는 목록과 고르기 판에만 보인다(카본 B2).
  const lineRaw=v=>{v=v??value.line();return v==='custom'?view.lineCustom.trim():lines()[v]?.t||'';};
  const lineText=v=>lineRaw(v)||t('직접 쓰실 문장');
  // 끝 화면 문구는 고르기 판이 열려 있는 동안에만 적는 중인 글을 미리 보이고, 정하기 전에는 답에 쓰지 않는다(카본 B2).
  const endLine=()=>clip(view.open==='end'&&view.endDraft!=null?view.endDraft:a.endLine,40);
  const changed=id=>id!=='product'&&String(value[id]())!==String(rec()[id]);
  // 사진 구성에는 소리와 끝 화면이 없다. 칸 목록, 넷째 컷, 보내기 약속이 모두 이것을 따른다(최종 검수 P1).
  const isPhoto=()=>!ptext(value.len()).sec;
  const parts=()=>isPhoto()?PARTS.filter(id=>id!=='sound'&&id!=='end'):PARTS;
  const cutPart=i=>(isPhoto()?['model','model','scene','model']:['model','model','scene','end'])[i];
  // 초안에 들어가며 답을 화면과 같게 맞춘다(보이는 것 = 보내는 것).
  function settle(){
    const R=rec(),g=group();let moved=false;const set=(key,next)=>{if(a[key]!==next){a[key]=next;moved=true;}};
    if(!model(a.models?.[0])){a.models=[R.model];a.modelChoice='';moved=true;}
    if(!SCENES.some(item=>item.id===a.scene))set('scene',R.scene);
    if(!SOUNDS.some(item=>item.id===a.music))set('music',R.sound);
    if(!a.endCard)set('endCard',R.end);
    if(!g.packages.includes(a.package))set('package',g.package);
    if(!a.channels?.length){a.channels=[g.channel];moved=true;}
    if(!a.action)set('action',ACTION_OF[g.id]);
    set('finish','custom');
    if(!a.oneThing&&lines().length)set('oneThing',lines()[0].t);
    return moved;
  }
  // 길이는 고른 갈래에 없으면 그 갈래의 기본으로 바꾼다. 손님이 고르지 않은 앞 갈래의 기본이 남아 있으면 새 기본을 따르되, 말없이 값이 오르지 않게 더 싼 쪽으로만 간다.
  function followLength(before,g){
    if(!g.packages.includes(a.package)||!view.lenPicked&&a.package===before.package&&pkgById(g.package).price<pkgById(a.package).price)a.package=g.package;
  }
  // 읽기 답을 칸에 채운다(설계 검수 CA6): 비었거나 앞 읽기의 추천 그대로인 칸만 바꾸고, 손님이 고른 칸은 덮지 않는다.
  function recFrom(r){
    const x=r?.rec||{},kind=KINDS.some(item=>item.id===x.kind)?x.kind:'',picks=MODEL_PICKS[kind]||MODEL_PICKS.beauty;
    return {name:clip(r?.name,120),kind,facts:clip(r?.said,300)||(r?.feats||[]).map(item=>clip(item,60)).filter(Boolean).slice(0,4).join('\n'),oneThing:clip(r?.lines?.[0]?.t,300),
      model:model(x.model)?x.model:picks[0],scene:SCENES.some(item=>item.id===x.scene)?x.scene:'',music:SOUNDS.some(item=>item.id===x.music)?x.music:'',
      end:END_KINDS.some(item=>item.id===x.end)?x.end:'',endLine:clip(x.endLine,40),action:ACTIONS.some(item=>item.id===x.action)?x.action:''};
  }
  function applyRead(next,prev){
    const now=recFrom(next),was=prev?recFrom(prev):{};
    if(prev&&!prev.ok){was.name='';if(prev.said||prev.description&&prev.from!=='sheet')was.facts='';} // 이름으로 시작한 초안의 이름과 설명은 추천이 아니라 손님이 적으신 것이다. 나중에 주소나 캡처를 더해 읽어도 덮지 않는다(12-26 검수)
    // 새로 읽은 쪽에 없는 것(특징, 한마디, 끝 문구)은 앞 읽기가 채운 그대로일 때 비운다. 두면 주소를 바로잡으신 뒤에도 앞 제품의 특징이 새 제품의 것으로 접수된다(12-26 검수).
    const take=(key,v)=>{if(v?!a[key]||a[key]===was[key]:['facts','oneThing','endLine'].includes(key)&&was[key]&&a[key]===was[key])a[key]=v;};
    const before=group();
    take('name',now.name);take('kind',now.kind);take('facts',now.facts);take('oneThing',now.oneThing);take('scene',now.scene);take('music',now.music);take('endLine',now.endLine);
    if(now.end&&(!a.endCard||a.endCard===was.end))a.endCard=now.end;
    const first=a.models?.[0]||'';if(!first||first===was.model&&!castNow()||!model(first)){a.models=[now.model];a.modelChoice='';}
    const g=group();
    if(!a.action||a.action===was.action||g.id!==before.id&&a.action===ACTION_OF[before.id])a.action=now.action||ACTION_OF[g.id];
    followLength(before,g);
    if(!a.channels?.length||g.id!==before.id&&a.channels.length===1&&a.channels[0]===before.channel)a.channels=[g.channel];
    a.finish='custom';
  }
  // 서버의 파일 목록으로 칸을 맞춘다. 목록이 만들어진 뒤에 다 올라온 손님 사진은 아직 그 목록에 없으니 그대로 둔다(12-26 검수: 올리는 중에 초안을 만드시면 방금 올린 사진이 화면에서 사라졌다).
  // listed: 서버의 목록에서 한 번이라도 본 파일. 본 적이 있는데 이번에 없으면 다른 창에서 빼신 것이다. dropped: 이 창에서 빼신 파일. 빼시기 전에 만들어진 목록이 늦게 와도 되살리지 않는다. 차례는 서버와 같이 손님 것이 먼저, 쪽 사진이 뒤다.
  const listed=new Set(Object.values(a.slots).flatMap(slot=>(slot?.files||[]).map(file=>file.id))),dropped=new Set();
  function syncFiles(list){
    const all=(list||[]).filter(file=>!dropped.has(file.id)),ids=new Set(all.map(file=>file.id)),slots={},late=[];
    for(const [key,slot]of Object.entries(a.slots||{})){slots[key]={...slot,files:[]};for(const file of slot.files||[])if(file.id&&file.source!=='page'&&!ids.has(file.id)&&!listed.has(file.id))late.push({...file,slot:key});}
    const at=all.findIndex(file=>file.source==='page');all.splice(at<0?all.length:at,0,...late);
    for(const file of all){const slot=slots[file.slot]||(slots[file.slot]={files:[]});slot.files.push(file);}
    for(const id of ids)listed.add(id);
    a.slots=slots;
  }

  // ── 네 컷 ──
  function cuts(o={}){
    const mid=o.model??value.model(),ip=isOriginalCharacter(mid),src=sceneOf(mid),pos=posOf(mid),sc=o.scene??value.scene(),pt=ptext(o.len??value.len());
    const [l1,l2]=split(lineRaw(o.line)),scale=(pt.sec||15)/15,still=!pt.sec,name=mName(mid),place=t(PLACES[mid]||''),shop=shopAd(),who={name,i:josa(name,J.i),place},where={scene:t(sceneById(sc).name)};
    const what=[
      !ip?t('{name}{i} {place}에서 천천히 고개를 듭니다.',who):shop?t('{name}{i} {place}에서 손님을 반갑게 맞습니다.',who):t('{name}{i} {place}에서 제품을 두 손으로 안아 듭니다.',who),
      !ip?t('같은 자리에서 얼굴 가까이 다가가 눈빛을 담습니다.'):shop?t('가까이 다가가 표정이 바뀌는 순간을 담습니다.'):t('제품 가까이, 표정이 바뀌는 순간을 담습니다.'),
      shop?t('{scene} 분위기로 가게가 보입니다.',where):t('{scene}에 제품만 보입니다.',where),
      !still?t(worded(endById(o.end??value.end())).sub):shop?t('{name}{i} 정면을 봅니다.',who):t('{name}{i} 제품을 들고 정면을 봅니다.',who)];
    let at=0;
    return [{src,pos,text:l1,what:what[0]},{src,pos,zoom:true,text:'',what:what[1]},{room:sc,text:l2,what:what[2]},still?{src,pos,hold:true,text:'',what:what[3]}:{end:o.end??value.end(),text:'',what:what[3]}]
      .map((cut,i)=>{const out={...cut,i,at,tc:still?t('사진 {n}',{n:i+1}):fmt(at)};at+=BASE[i]*scale;return out;});
  }
  const startOf=i=>BASE.slice(0,i).reduce((sum,n)=>sum+n,0);
  function endLayer(id,on=''){
    const lg=logo(),ph=photo(),name=brand()||shortName();
    // 로고도 브랜드도 없으면 큰 글이 이미 제품 이름이고, 브랜드와 제품 이름이 같으면 같은 말을 두 줄로 쓰지 않는다(이름으로 시작한 초안, 카본 B6).
    const sub=subName(),mark=lg?`<img class="lg" src="${esc(lg)}" alt="${esc(name)}">`:`<p class="lw">${esc(name)}</p>`,pn=lg||brand()&&sub.toLowerCase()!==brand().toLowerCase()?`<p class="pn">${esc(sub)}</p>`:'';
    if(id==='logo')return `<div class="ly end plain${on}" data-i="3">${mark}${pn}</div>`;
    const ev=id==='line'&&endLine()?`<p class="ev">${esc(endLine())}</p>`:'';
    return `<div class="ly end${ph?'':' solo'}${on}" data-i="3">${mark}${pn}${ph?`<span class="mat"><img src="${esc(ph)}" alt=""></span>`:''}${ev}</div>`;
  }
  function layerOf(cut,only){
    const on=only===cut.i?' on':'';
    if(cut.end)return endLayer(cut.end,on);
    if(cut.hold){const ph=photo();return `<div class="ly hold${on}" data-i="${cut.i}"><img class="${cut.pos}" src="${esc(cut.src)}" alt="">${ph?`<span class="inset"><img src="${esc(ph)}" alt=""></span>`:''}</div>`;}
    const b=brand(),tx=cut.text?`<p class="tx">${b?`<span class="br">${esc(b)}</span>`:''}${esc(cut.text)}</p>`:'',has=cut.text?' has-tx':'';
    if(cut.room){const ph=photo();return `<div class="ly${has}${on}" data-i="${cut.i}" data-scene="${cut.room}"><img src="${ROOM(cut.room)}" alt="">${ph?`<span class="inset"><img src="${esc(ph)}" alt=""></span>`:''}${tx}</div>`;}
    return `<div class="ly${has}${on}" data-i="${cut.i}"><img class="${cut.pos}${cut.zoom?' zm':''}" src="${esc(cut.src)}" alt="">${tx}</div>`;
  }
  function frame(o={}){
    const list=cuts(o),only=o.cut,shown=only==null?list:[list[only]];
    return `<div class="frame"${only==null?' data-live':''}${o.chg?` data-chg="${esc(t('바꾸기'))}"`:''}>${shown.map(cut=>layerOf(cut,only)).join('')}${o.stamp?`<span class="stamp">${esc(o.stamp)}</span>`:''}</div>`;
  }
  function playCtl(){
    const pt=ptext(value.len());
    return `<div class="ctl"><button class="pb${view.playing?' on':''}" data-play aria-label="${esc(view.playing?t('멈추기'):t('재생'))}"><i></i></button><span class="ptrack" aria-hidden="true"><i></i></span><span class="ptime num">${esc(pt.sec?`0:00 / ${fmt(pt.sec)}`:t('사진 {n}',{n:1}))}</span><button class="jump" data-jump>${esc(t('고칠 곳 고르기'))}</button></div>`;
  }

  // ── 일곱 칸의 값과 까닭 ──
  // 가게 전체 광고: 광고할 것의 이름이 한 장의 가게 이름이나 의뢰서에 고쳐 적은 가게 이름과 같다. 이때는 이름 칸을 하나만 두고, 제품이라는 말 대신 가게로 적는다.
  const wholeShop=()=>wholeAd(a,view.paper);
  const shopAd=()=>a.kind==='place'||wholeShop(),worded=item=>shopAd()?{...item,...SHOP_WORDS[item.id]}:item;
  const headOf=id=>id==='product'&&wholeShop()?t('가게',null,'part'):partLabel(id);
  const pickNow=()=>shopPick(view.shop,wholeShop()&&view.shop.name?view.shop.name:a.name);
  const readWhy=()=>read?.ok?t('상세페이지에서 사진 {photos}장과 특징 {feats}개를 읽었습니다.',{photos:photos().length,feats:feats().length})
    :read?.from==='sheet'?wholeShop()?t('적어 두신 우리 가게 한 장으로 짰습니다.'):t('적어 두신 우리 가게 한 장과 고르신 상품으로 짰습니다.'):t('적어 주신 이름과 소개로 짰습니다.');
  function modelFit(id){
    const r=read?.rec||{};if(id===r.model&&r.modelWhy)return r.modelWhy;
    const line=MODEL_LINES[id]?.line;return [line?t(line):'',t('{place}에서 찍은 장면입니다.',{place:t(PLACES[id]||'')})].filter(Boolean).join('. ');
  }
  const sceneWhy=id=>{const r=read?.rec||{};return id===r.scene&&r.sceneWhy?r.sceneWhy:t(sceneById(id).sub);};
  const actionWhy=()=>ACTION_WHY[a.action]?t(ACTION_WHY[a.action]):'';
  function part(id){
    switch(id){
      case 'product':return {val:a.name||t('이름을 적어 주세요'),why:readWhy()};
      case 'model':{const v=value.model();return {val:pair(mName(v),teamLabel(v)),why:modelFit(v)};}
      case 'scene':{const v=value.scene();return {val:t(sceneById(v).name),why:sceneWhy(v)};}
      case 'line':{const v=value.line();return {val:lineText(v),why:v==='custom'?t('직접 쓰신 문장을 한 글자도 바꾸지 않고 넣습니다.'):lineFrom(v)};}
      case 'len':{const pt=ptext(value.len());return {val:t(pt.sc),why:t(pt.note)};}
      case 'sound':{const s=worded(soundById(value.sound()));return {val:t(s.name),why:t(s.sub)};}
      case 'end':{const e=worded(endById(value.end()));return {val:t(e.name),why:[t(e.sub),actionWhy()].filter(Boolean).join(' ')};}
    }
    return {val:'',why:''};
  }
  const labelOf=(id,v)=>id==='model'?mName(v):id==='scene'?t(sceneById(v).name):id==='line'?lineText(v):id==='len'?t(ptext(v).sc):id==='sound'?t(soundById(v).name):id==='end'?t(worded(endById(v)).name):String(v);
  function rowsHTML(cls='rows',wait=false){
    if(wait)return `<ol class="${cls} wait">${parts().map((id,i)=>{const set=id==='model'&&castNow()?mName(castNow()):id==='product'&&view.shop?view.phase==='shop'?pickedName(view.shop):view.reading?.name||'':'';return `<li class="row"><span class="no">0${i+1}</span><span class="tx"><span class="lb">${esc(partLabel(id))}</span><span class="val${set?' is-set':''}">${esc(set||t('초안을 만들면 채웁니다'))}</span></span><span class="rt"></span></li>`;}).join('')}</ol>`;
    return `<ol class="${cls}" role="none">${parts().map((id,i)=>{const p=part(id),label=headOf(id);return `<li class="row${view.open===id?' is-open':''}" data-open="${id}" tabindex="0" role="button"><span class="no">0${i+1}</span><span class="tx"><span class="lb">${esc(label)}${changed(id)?`<em>${esc(t('바꿈'))}</em>`:''}</span><span class="val">${esc(p.val)}</span><span class="why">${esc(p.why)}</span></span><span class="rt"><span class="go">${esc(id==='product'?t('보기'):t('바꾸기'))}</span></span></li>`;}).join('')}</ol>`;
  }
  function missing(){const out=[];if(!clip(a.contactName,80))out.push('name');if(!view.contact.trim())out.push('contact');if(!a.rights)out.push('rights');if(!a.consent)out.push('consent');return out;}
  const MISS_LABEL={name:k('성함'),contact:k('연락받을 곳'),rights:k('권리 확인'),consent:k('내용 사용 동의')};
  function sumHTML(){const p=pkgById(value.len()),pt=ptext(p.id);return `<div class="sum"><b>${esc(priceText(p))}</b><span class="sd">${esc(dueLine(p))}</span><span class="ss">${esc(p.days?t('{what}, 수정 {count}번',{what:t(pt.sc),count:p.revisions}):t(pt.sc))}</span><span class="sm">${esc(t(pt.ms))}</span></div>`;}
  const sendBtn=()=>`<button class="send" data-send>${esc(t('보내기'))}</button>`;
  const NEXT=()=>`<p class="need">${esc(t('보내기를 누르면 연락받을 곳만 여쭙니다'))}</p>`;
  const saveText=()=>view.phase!=='draft'?'':view.save==='saving'||view.save==='pending'?t('저장하는 중'):view.save==='error'?t('저장하지 못했습니다. 잠시 뒤 다시 저장합니다'):t('방금 저장됨');
  function rail(wait=false){
    // 캡처 먼저 화면(12-17)은 이름 적기 화면과 같은 단계지만 본문이 캡처를 말하므로 옆 띠도 캡처를 말한다.
    const capFirst=view.phase==='name'&&!!view.failed?.first,byCapture=capFirst||view.phase==='capture'||view.reading?.mode==='capture',byName=!capFirst&&(view.phase==='name'||view.reading?.mode==='name'),byShop=view.phase==='shop'||!!view.shop&&view.reading?.mode==='name';
    const pt=ptext(value.len()),title=view.phase==='draft'?pt.sec?t('{sec}초 광고 초안',{sec:pt.sec}):t('모델 사진 초안'):t('광고 초안');
    const hint=backend.seat?`<p class="hint seat">${esc(seatText(backend.seat))}</p>`:`<p class="hint">${esc(wait?byCapture?t('캡처를 읽고 칸을 모두 채운 초안을 보여 드립니다.'):byShop?t('하나를 고르면 빈칸 없이 채운 초안을 보여 줍니다.'):byName?t('이름과 한 줄을 적으시면 같은 초안을 만듭니다.'):t('주소를 넣으면 칸을 모두 채운 초안을 보여 드립니다.'):t('고칠 곳만 누르세요. 나머지는 이대로 만듭니다.'))}</p>`;
    return `<aside class="rail"><div class="rail-top"><a class="brand" href="./" data-exit aria-label="${esc(t('SYNK PULSE 처음으로'))}"><img src="${ASSET}logo-ink.webp" alt="SYNK PULSE" width="107" height="15"></a>${localeMenu()}</div><div class="proj"><b><span class="pd">${esc(title)}</span><span class="pm">${esc(view.phase==='draft'?shortName():title)}</span></b><span class="${view.save==='error'?'err':''}" data-saved>${esc(saveText())}</span></div>${hint}${rowsHTML('rows',wait)}${wait?'':`<div class="rail-b">${sumHTML()}${sendBtn()}${NEXT()}</div>`}</aside>`;
  }
  // 주소 없이 이름과 한 줄로 시작하셨으면 상세페이지를 본 적이 없다(아래 eyebrow와 같은 갈림).
  const lineFrom=v=>{const line=lines()[v];return line?.own?t('직접 적은 말투를 살리려 고치지 않았습니다.'):line?.why||(read?.ok?t('상세페이지 문장에서 골랐습니다.'):read?.from==='sheet'?readWhy():t('적어 주신 글에서 골랐습니다.'));};
  function eyebrow(){const pt=ptext(value.len()),what=pt.sec?t('{sec}초 광고',{sec:pt.sec}):t('모델 사진');return read?.ok?t('상세페이지를 읽고 짠 {what} 초안',{what}):t('적어 주신 내용으로 짠 {what} 초안',{what});}
  function bigLine(){
    const lg=logo(),b=brand();
    if(lg)return `<img class="blg" src="${esc(lg)}" alt="${esc(b||shortName())}"><span class="pnm">${esc(subName())}</span>`;
    if(b){const sub=subName();return `<span class="l2">${esc(b)}</span>${sub.toLowerCase()!==b.toLowerCase()?`<span class="pnm">${esc(sub)}</span>`:''}`;}
    return `<span class="l2">${esc(shortName())}</span>`;
  }
  function noteText(){
    const f=feats()[0],v=value.model(),r=read?.rec||{},name=mName(v);
    const lead=f?read?.ok?t('상세페이지에서 읽은 「{feat}」에 맞춰 골랐습니다.',{feat:f}):t('적어 주신 「{feat}」에 맞춰 골랐습니다.',{feat:f}):'';
    const why=v===r.model&&r.modelWhy?r.modelWhy:t('{name}{eun} {place}에서 찍은 장면으로 시작합니다.',{name,eun:josa(name,J.eun),place:t(PLACES[v]||'')});
    return [lead,why].filter(Boolean).join(' ');
  }
  function upBtn(slot,label,{multiple=slot==='front'}={}){
    const busy=view.uploads[slot]>0;
    return `<label class="up${busy?' busy':''}"><span>${esc(busy?t('올리는 중'):label)}</span><input type="file" accept="image/*" data-up="${slot}"${multiple?' multiple':''}${busy?' disabled':''} aria-label="${esc(label)}"></label>`;
  }
  function readSection(){
    const ph=photos().slice(0,3),f=feats(),lg=logo(),c=color(),own=ph.length||unseen('front').length,whole=!!a.company&&!read?.ok&&wholeShop();
    const rows=[read?.url?[t('주소'),esc(read.url)]:null,whole?null:[t('이름'),esc(a.name)],a.company&&!read?.ok?[t('가게 이름'),esc(a.company)]:null,read?.price?[t('값'),esc(read.price)]:null,unseen('front').length?[t('사진'),unseenHTML('front')]:null,lg?[t('로고'),`<img class="lgt" src="${esc(lg)}" alt="">`]:unseen('logo').length?[t('로고'),unseenHTML('logo')]:null,c?[t('색'),`<span class="sw"><i data-color="${c}"></i></span>`]:null,...f.map((item,i)=>[i?'':t('특징'),esc(item)])].filter(Boolean);
    return `<section class="sec"><div class="sec-h"><p class="no">${esc(read?.ok?t('읽어 온 것'):headOf('product'))}</p><div><h2>${esc(read?.ok?t('상세페이지에서 가져온 것'):t('적어 주신 것'))}</h2><p>${esc(own?t('사진과 로고는 광고에 그대로 쓰고, 색은 자막과 끝 화면에 씁니다.'):t('사진을 올리시면 광고에 그대로 씁니다.'))}</p></div></div><div class="readout"><div></div><div class="shots">${ph.map(src=>`<img src="${esc(src)}" alt="">`).join('')}${ph.length?'':upBtn('front',t('사진 올리기'))}<ul class="spec">${rows.map(([key,val])=>`<li><b>${esc(key)}</b><span>${val}</span></li>`).join('')}</ul></div></div></section>`;
  }
  function lookB(){
    const list=cuts();
    const fig=cut=>`<figure data-cut="${cut.i}">${frame({cut:cut.i})}<button class="chg" data-open="${cutPart(cut.i)}">${esc(t('바꾸기'))}</button><figcaption><span class="tc">${esc(cut.tc)}</span><span class="wd">${esc(cut.what)}</span></figcaption></figure>`;
    const body=view.open?chooser():`<section class="spread"><div class="lead"><figure data-opencur title="${esc(t('누르면 지금 보이는 장면을 바꿉니다'))}">${frame({stamp:t('초안'),chg:true})}<figcaption class="cutdesc"><span class="tc">${esc(list[0].tc)}</span><span class="wd">${esc(list[0].what)}</span></figcaption></figure>${playCtl()}</div><div class="right"><p class="eyebrow">${esc(eyebrow())}</p><h1 class="big-line">${bigLine()}</h1><p class="note">${prose(noteText())}</p><div class="look">${[1,2,3].map(i=>fig(list[i])).join('')}</div></div></section>${rowsHTML('m-rows')}${readSection()}`;
    return `${rail()}<main class="canvas" data-keep="canvas">${body}</main><footer class="bb rail-m">${sumHTML()}${sendBtn()}</footer>`;
  }

  // ── 고르기 칸: 큰 무대와 작은 줄 ──
  function candidates(id){
    switch(id){
      case 'model':return ACTIVE_ROSTER_MODELS.map(m=>({v:m.id,n:mName(m.id),s:t(PLACES[m.id]||''),img:sceneOf(m.id),pos:posOf(m.id),grp:teamLabel(m.id)}));
      case 'scene':return SCENES.map(s=>({v:s.id,n:t(s.name),s:t(s.sub),img:ROOM(s.id),pos:'',grp:''}));
      case 'line':return [...lines().map((item,i)=>({v:i,n:item.t,s:item.own?lineFrom(i):item.why||'',grp:''})),{v:'custom',n:t('직접 쓰기'),s:t('쓰시는 대로 화면에 바로 보입니다.'),grp:''}];
      case 'len':return pkgList().map(p=>({v:p.id,n:t(ptext(p.id).sc),s:p.days?t('{price}, 결제하신 날부터 {days}일, 수정 {count}번',{price:priceText(p),days:p.days,count:p.revisions}):t('{price}, 기간과 수정은 협의',{price:priceText(p)}),grp:''}));
      case 'sound':return SOUNDS.map(worded).map(s=>({v:s.id,n:t(s.name),s:t(s.sub),grp:''}));
      case 'end':return END_KINDS.map(worded).map(e=>({v:e.id,n:t(e.name),s:t(e.sub),grp:''}));
    }
    return [];
  }
  const kindOf=id=>['model','scene','product'].includes(id)?'photo':['line','end'].includes(id)?'frame':'type';
  function tags(id,v,nowLabel){const out=[];if(String(v)===String(rec()[id]))out.push(t('추천'));if(String(v)===String(value[id]()))out.push(nowLabel);return out.map(item=>`<span>${esc(item)}</span>`).join('');}
  function stageFor(id,v){
    if(id==='model')return `<img class="ch-big ${posOf(v)}" src="${esc(sceneOf(v))}" alt=""><div class="ch-info"><p class="k">${esc(teamLabel(v))}</p><h3>${esc(mName(v))}</h3><p class="fit">${esc(modelFit(v))}</p><p class="tags">${tags(id,v,t('지금 고른 모델'))}</p></div>`;
    if(id==='scene')return `<div class="ch-fr">${frame({scene:v,cut:2})}</div><div class="ch-info"><p class="k">${esc(partLabel('scene'))}</p><h3 class="sm">${esc(t(sceneById(v).name))}</h3><p class="fit">${esc(sceneWhy(v))}</p><p class="tags">${tags(id,v,t('지금 고른 장면'))}</p></div>`;
    if(id==='line')return `<div class="ch-fr">${frame({line:v,cut:0})}</div><div class="ch-info"><p class="k">${esc(partLabel('line'))}</p><h3 class="sm">${esc(lineText(v))}</h3><p class="fit">${esc(v==='custom'?t('직접 쓰신 문장을 한 글자도 바꾸지 않고 넣습니다.'):lineFrom(v))}</p><p class="tags">${tags(id,v,t('지금 고른 문장'))}</p></div>`;
    if(id==='end'){const e=worded(endById(v));return `<div class="ch-fr">${frame({end:v,cut:3})}</div><div class="ch-info"><p class="k">${esc(partLabel('end'))}</p><h3 class="sm">${esc(t(e.name))}</h3><p class="fit">${esc([t(e.sub),actionWhy()].filter(Boolean).join(' '))}</p><p class="tags">${tags(id,v,t('지금 고른 끝 화면'))}</p></div>`;}
    if(id==='len'){const p=pkgById(v),pt=ptext(p.id);return `<div class="ch-len"><p class="k num">${esc(t(p.label))}</p><p class="p">${esc(priceText(p)).replace('KRW ','KRW\u00a0')}</p><div class="ch-info"><h3 class="sm">${esc(t(pt.sc))}</h3><p class="fit">${esc(p.days?t('{note} 결제하신 날부터 {days}일 안에 받으실 수 있고, 수정은 {count}번까지 됩니다.',{note:t(pt.note),days:p.days,count:p.revisions}):t('{note} 기간과 수정 횟수는 구성에 맞춰 함께 정합니다.',{note:t(pt.note)}))}</p>${dueWhy(p)?`<p class="fit"><b>${esc(opening(dueLine(p)))}</b><br>${esc(dueWhy(p))}</p>`:''}</div><ul>${pt.gets.map(item=>`<li>${esc(t(item))}</li>`).join('')}</ul></div>`;}
    if(id==='sound'){const s=worded(soundById(v));return `<div class="ch-sound"><div class="ch-info"><p class="k">${esc(partLabel('sound'))}</p><h3 class="sm">${esc(t(s.name))}</h3><p class="fit">${esc(s.src?t('{sub} SYNK가 가진 곡에서 골랐습니다.',{sub:t(s.sub)}):t(s.sub))}</p></div>${s.src?`<button class="playbtn" data-listen="${esc(s.src)}"><i></i><span>${esc(t('20초 들어 보기'))}</span></button><div class="prog"><i></i></div>`:''}</div>`;}
    return '';
  }
  function productPanel(){
    const ph=files('front').filter(file=>file.preview),lgFile=files('logo').find(file=>file.preview),lgOwn=!!files('logo').length,f=typed('feats',a.facts)||feats(),c=color(),url=view.reUrl??a.pageUrl??'';
    const stage=ph[0]?`<img class="ch-big" src="${esc(ph[0].preview)}" alt="">`:`<div class="ch-empty">${unseen('front').length?unseenHTML('front'):`<p>${esc(read?.ok?t('읽어 온 사진이 없습니다. 제품 사진을 올리시면 광고에 그대로 씁니다.'):t('사진을 올리시면 광고에 그대로 씁니다.'))}</p>`}${upBtn('front',t('사진 올리기'))}</div>`;
    const mine=!!view.shop||!!a.company,both=mine&&!(read?.ok&&read.brand),whole=both&&!read?.ok&&wholeShop();
    const nameIn=whole?`<input data-pf="shopname" value="${esc(typed('name',a.name)??a.name)}" maxlength="100" aria-label="${esc(t('가게 이름'))}">`:`<input data-pf="name" value="${esc(typed('name',a.name)??a.name)}" maxlength="120" aria-label="${esc(t('제품 이름'))}">`;
    const rows=[
      `<li><b>${esc(whole?t('가게 이름'):t('이름'))}</b>${view.shop&&countLines(a.sheet)&&!read?.ok?`<span class="feats">${nameIn}<button type="button" class="lk" data-reshop>${esc(t('광고할 것 다시 고르기'))}</button></span>`:nameIn}</li>`,
      both&&!whole?`<li><b>${esc(t('가게 이름'))}</b><input data-pf="company" value="${esc(typed('company',a.company)??(a.company||''))}" maxlength="100" aria-label="${esc(t('가게 이름'))}"></li>`:'',
      `<li><b>${esc(t('종류'))}</b><select data-pf="kind" aria-label="${esc(t('제품 종류'))}">${a.kind?'':`<option value="" selected>${esc(t('골라 주세요'))}</option>`}${KINDS.map(item=>`<option value="${item.id}"${a.kind===item.id?' selected':''}>${esc(t(item.label))}</option>`).join('')}</select></li>`,
      read?.price?`<li><b>${esc(t('값'))}</b><span>${esc(read.price)}</span></li>`:'',
      `<li><b>${esc(t('특징'))}</b><span class="feats">${Array.from({length:Math.max(4,f.length)},(_,i)=>`<input data-pf="feat" data-i="${i}" value="${esc(f[i]||'')}" maxlength="${Math.max(FEAT_MAX,(f[i]||'').length)}" placeholder="${esc(i?'':t('예) 6시간 넘게 은은하게 남습니다'))}" aria-label="${esc(t('특징 {n}',{n:i+1}))}">`).join('')}</span></li>`,
      `<li><b>${esc(t('사진'))}</b><span class="ths">${ph.map(file=>`<span class="ph"><img src="${esc(file.preview)}" alt=""><button type="button" data-rm="${esc(file.id)}" aria-label="${esc(t('이 사진 빼기'))}">${esc(t('빼기'))}</button></span>`).join('')}${unseenHTML('front',t('빼기'))}${upBtn('front',t('사진 올리기'))}</span></li>`,
      `<li><b>${esc(t('로고'))}</b><span class="ths">${lgFile?`<span class="ph"><img class="lgimg" src="${esc(lgFile.preview)}" alt=""><button type="button" data-rm="${esc(lgFile.id)}" aria-label="${esc(t('로고 빼기'))}">${esc(t('빼기'))}</button></span>`:''}${unseenHTML('logo',t('빼기'))}${upBtn('logo',lgOwn?t('로고 바꾸기'):t('로고 올리기'),{multiple:false})}</span></li>`,
      c?`<li><b>${esc(t('색'))}</b><span class="sw"><i data-color="${c}"></i></span></li>`:'',
      `<li><b>${esc(t('주소'))}</b><span class="url"><input data-pf="url" value="${esc(url)}" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://" maxlength="1000" aria-label="${esc(t('상세페이지 주소'))}"><button type="button" data-reread>${esc(read?.url?t('다시 읽기'):t('읽어 오기'))}</button></span></li>`,
      view.recap?`<li><b>${esc(t('상세페이지 캡처'))}</b><span class="recap" data-recap><span>${esc(`${t('이 페이지는 바깥에서 읽는 것을 막아 두었습니다.')} ${t(CAPTURE_HOW)}`)}<span class="cap-pc"> ${esc(t(CAPTURE_PASTE))}</span></span>${captureBtn(t('캡처 올리기'),'up')}</span></li>`:'',
    ].join('');
    const heading=read?.ok?t('읽어 온 것'):t('적어 주신 것');
    return `<div class="ch" role="dialog" aria-label="${esc(heading)}"><div class="ch-top"><button data-close>${esc(t('초안으로 돌아가기'))}</button><span>Esc</span></div><div class="ch-stage" data-kind="photo">${stage}<div class="ch-info"><p class="k">${esc(headOf('product'))}</p><h3 class="sm" data-pname>${esc(a.name||t('이름을 적어 주세요'))}</h3><p class="fit">${esc(read?.ok?t('상세페이지에서 읽은 그대로입니다. 틀린 곳은 목록에서 바로 고치시면 됩니다.'):t('적어 주신 그대로입니다. 틀린 곳은 목록에서 바로 고치시면 됩니다.'))}</p></div></div><div class="ch-list"><div class="ch-h"><h3>${esc(heading)}</h3><button data-close>${esc(t('닫기'))}</button></div><ul class="read-list pe">${rows}</ul></div><div class="ch-act"><button class="apply" data-close>${esc(t('맞습니다'))}</button><small>Esc</small></div></div>`;
  }
  function chooser(){
    const id=view.open,label=partLabel(id);
    if(id==='product')return productPanel();
    const v=view.pick??value[id](),list=candidates(id),groups=[...new Set(list.map(item=>item.grp))];
    const item=c=>{const on=String(c.v)===String(v),isRec=String(c.v)===String(rec()[id]),isNow=String(c.v)===String(value[id]());return `<button class="it${on?' on':''}${c.img?'':' noth'}" data-pick="${c.v}" role="option" aria-selected="${on}">${c.img?`<img class="ti${c.pos?' '+c.pos:''}" src="${esc(c.img)}" alt="" loading="lazy">`:''}<span><span class="n" data-n="${esc(c.n)}"><span>${esc(c.n)}</span></span><span class="s">${esc(c.s)}</span></span><span class="tg">${esc([isRec?t('추천'):'',isNow?t('지금',null,'pick'):''].filter(Boolean).join(', '))}</span></button>`;};
    const custom=id==='line'?`<div class="ch-custom"><input id="pq-lc" value="${esc(view.lineCustom)}" maxlength="40" placeholder="${esc(t('예) 가까이 올수록 따뜻한 향'))}" aria-label="${esc(t('한마디 직접 쓰기'))}"></div>`
      :id==='end'?`<div class="ch-custom"><input id="pq-el" value="${esc(view.endDraft??a.endLine??'')}" maxlength="40" placeholder="${esc(t('행사 문구, 예) 12월 24일까지 각인 무료'))}" aria-label="${esc(t('행사 문구 적기'))}"></div>`:'';
    const pickName=id==='model'?mName(v):'';
    return `<div class="ch${['photo','frame'].includes(kindOf(id))?' pin':''}" role="dialog" aria-label="${esc(t('{label} 고르기',{label}))}"><div class="ch-top"><button data-close>${esc(t('초안으로 돌아가기'))}</button><span>${esc(t('Esc로 닫고, 위아래 화살표로 옮깁니다'))}</span></div>
      <div class="ch-stage" data-kind="${kindOf(id)}">${stageFor(id,v)}</div>
      <div class="ch-list"><div class="ch-h"><h3>${esc(label)}</h3><button data-close>${esc(t('닫기'))}</button></div><div class="ch-opts" role="listbox" aria-label="${esc(t('{label} 후보',{label}))}">${groups.map(g=>`<div class="grp" role="group"${g?` aria-label="${esc(g)}"`:''}>${g?`<p aria-hidden="true">${esc(g)}</p>`:''}${list.filter(c=>c.grp===g).map(item).join('')}</div>`).join('')}</div>${custom}</div>
      <div class="ch-act"><button class="apply" data-apply>${esc(id==='model'?t('{name}{ro} 정하기',{name:pickName,ro:josa(pickName,J.ro)}):t('이것으로 정하기'))}</button><small>Enter</small></div></div>`;
  }

  // ── 보내기 전에 · 보냈습니다 ──
  // 들고 온 가게 한 장은 의뢰와 함께 간다. 무엇이 가는지 글 전체를 펼쳐 볼 수 있고, 빼면 담당자는 이 의뢰서만 받는다.
  function paperHTML(){
    const on=countLines(a.sheet)>0;
    return `<label class="ck"><input type="checkbox" id="pq-paper"${held()?' disabled':''}${on?' checked':''}><span>${esc(t('한 장 함께 보내기'))}<small>${esc(on?t('값과 운영 조건을 다시 여쭙지 않도록 한 장 전체를 담당자에게 함께 보냅니다.'):t('가게 한 장은 빼고 이번 의뢰서만 보냅니다.'))}</small></span></label>${on?`<button type="button" class="lk" data-paper aria-expanded="${view.paperOpen}">${esc(view.paperOpen?t('다시 접기'):t('글 전체 보기'))}</button>${view.paperOpen?`<pre tabindex="0" aria-label="${esc(t('한 장 함께 보내기'))}">${esc(sheetText(view.paper).trim())}</pre>`:''}`:''}`;
  }
  // 창을 통째로 다시 그리면 굴리던 자리가 맨 위로 돌아가니 이 묶음만 바꿔 그린다.
  function paintPaper(focus){const box=$('[data-papers]');if(box)box.innerHTML=paperHTML();$(focus)?.focus({preventScroll:true});}
  function togglePaper(on){
    if(!view.paper)return;view.paperOpen=false;
    if(on){a.sheet=view.paper;fillFromSheet(a,view.paper,null,['avoidNote']);}else{a.sheet={};dropFromSheet(a,view.paper);}
    saveSoon();paintPaper('#pq-paper');
  }
  function contactHTML(){
    // 보내는 몇 초 동안은 잠근다(12-25 검수): 이미 나간 연락처와 다른 번호를 화면이 「보내 드린다」고 말하지 않게. 보냈는지 알 수 없을 때도 보낸 그대로 잠가 두고 다시 보내기만 연다.
    const ms=view.miss?missing():[],lock=held()?' disabled':'';
    return `<label class="fld"><span>${esc(t('누가 보나요? (선택)'))}</span><input id="pq-audience"${lock} maxlength="300" value="${esc(a.audience||'')}" placeholder="${esc(t('예) 운동 끝나고 목마른 20대'))}"></label>
      <label class="fld${ms.includes('name')?' miss':''}"><span>${esc(t('성함'))}</span><input id="pq-nm"${lock} value="${esc(a.contactName||'')}" placeholder="${esc(t('예: 김하늘'))}" autocomplete="name" maxlength="80"></label>
      <label class="fld${ms.includes('contact')||view.contactBad?' miss':''}"><span>${esc(t('연락받을 곳'))}</span><input id="pq-ct"${lock} value="${esc(view.contact)}" placeholder="${esc(t('휴대폰 번호나 이메일'))}" autocomplete="email" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="254">${view.contactBad?`<em class="bad">${esc(t('메일 주소나 휴대폰 번호를 적어 주세요'))}</em>`:''}</label>
      ${view.paper?`<div class="sh-paper" data-papers>${paperHTML()}</div>`:''}
      <label class="ck${ms.includes('rights')?' miss':''}"><input type="checkbox" id="pq-rt"${lock}${a.rights?' checked':''}><span>${esc(t('보내는 사진, 로고, 문구를 광고에 쓸 권리가 있습니다.'))}<small>${esc(isPhoto()?t('사진 속 사람은 모두 AI로 만듭니다. 실존 인물을 닮게 만드는 요청은 받지 않습니다.'):t('영상 속 사람과 목소리는 모두 AI로 만듭니다. 실존 인물을 닮게 만드는 요청은 받지 않습니다.'))}</small></span></label>
      <label class="ck${ms.includes('consent')?' miss':''}"><input type="checkbox" id="pq-ok"${lock}${a.consent?' checked':''}><span>${esc(t('이 내용과 연락처를 의뢰 확인과 제작에 쓰는 데 동의합니다.'))}<small>${esc(t('제작으로 이어지지 않으면 90일 뒤 지웁니다.'))}</small></span></label>`;
  }
  function sheetHTML(){
    const p=pkgById(value.len()),pt=ptext(p.id),c0=cuts()[0],what=pt.sec?t('{sec}초 광고',{sec:pt.sec}):t('모델 사진');
    return `<div class="sheet"><section class="sh-in" data-keep="sheet" role="dialog" aria-modal="true" aria-label="${esc(t('보내기 전에'))}"><header class="sh-h"><h2 tabindex="-1" data-sheet-title>${esc(t('보내기 전에'))}</h2><button class="sh-x" data-unsheet>${esc(t('닫기'))}</button></header><div class="sh-sum"><span class="ci"><img class="${c0.pos}" src="${esc(c0.src)}" alt=""></span><div><b>${esc(pair(shortName(),what))}</b><span>${esc(pair(priceText(p),dueLine(p)))}</span><span>${esc(p.days?t('{what}, 수정 {count}번',{what:t(pt.sc),count:p.revisions}):t(pt.sc))}</span></div></div>${dueWhy(p)?`<p class="sh-due">${esc(dueWhy(p))}</p>`:''}<p class="sh-p">${esc(pt.sec?t('담당자가 이 초안을 보고 방향 두 안과 확정 금액을 연락받을 곳으로 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.'):t('담당자가 이 초안을 보고 첫 장과 확정 금액을 연락받을 곳으로 보내 드립니다. 첫 장으로 방향을 맞춘 뒤 나머지 사진을 만들고, 결제하시기 전에는 비용이 생기지 않습니다.'))}</p><div class="sh-f">${contactHTML()}</div>${view.sendError?`<p class="sh-err" role="alert">${esc(view.sendError)}</p>`:''}<button class="sh-send" data-submit${view.sending||view.waiting?' disabled':''}>${esc(view.waiting&&uploading()?t('올리는 중'):view.waiting||view.sending?t('보내는 중'):view.unsure||view.sendError?t('다시 보내기'):t('이대로 보내기'))}</button></section></div>`;
  }
  // 번호만 적고 보낸 손님(12-25): 저절로 가는 알림이 없고 다른 기기에서 방을 다시 열 길도 없다. 여기서 메일을 한 번 더 여쭙고, 적지 않아도 그대로 이어진다.
  function sentMailHTML(){
    const r=view.sent||{};
    if(r.mailTo)return `<p class="sent-mail is-done" role="status" tabindex="-1" data-sentmail-done>${esc(r.mailReceipt?t('잠시 뒤 {mail} 주소로 접수 확인 메일을 보내 드립니다.',{mail:r.mailTo}):t('확인하실 것이 도착하면 {mail} 주소로 알려 드립니다.',{mail:r.mailTo}))}</p>`;
    if(r.mailAsk!==true||!backend.leaveMail)return '';
    return `<form class="sent-mail" data-sentmail novalidate><h3>${esc(t('메일 주소를 남겨 두시겠습니까?'))}</h3><p>${esc(t('확인하실 것이 도착할 때마다 메일로 알려 드리고, 어느 기기에서든 그 주소로 이 방을 다시 열 수 있습니다. 적지 않으시면 남기신 휴대폰 번호로 담당자가 연락드립니다.'))}</p><div class="sent-mail-row"><label class="fld${view.mailBad?' miss':''}"><span>${esc(t('메일 주소'))}</span><input id="pq-mail" type="email" inputmode="email" autocomplete="email" maxlength="254" value="${esc(view.mailText||'')}"${view.mailBad?' aria-invalid="true" aria-describedby="pq-mail-bad"':''}></label><button type="submit"${view.mailing?' disabled':''}>${esc(view.mailing?t('저장하는 중'):t('메일 알림 받기'))}</button></div>${view.mailBad?`<em class="bad" id="pq-mail-bad" role="alert">${esc(view.mailBad)}</em>`:''}</form>`;
  }
  // 이 의뢰서는 「합니다」체로 말한다. 서버가 준 까닭은 그대로 쓰고, 연결이 끊긴 때의 글만 이 화면의 말투로 바꾼다.
  const whyOf=(error,fallback)=>error?.offline?t('연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'):error?.message||fallback;
  async function leaveMail(){
    if(view.mailing)return;const email=($('#pq-mail')?.value||'').trim();view.mailText=email;
    if(!isMail(email)){view.mailBad=t('메일 주소를 다시 확인해 주세요.');render();$('#pq-mail')?.focus();return;}
    const took=receipt=>{view.sent={...view.sent,mailAsk:false,mailTo:email,mailReceipt:receipt};a.email=email;};
    view.mailing=true;view.mailBad='';render();
    try{const done=await backend.leaveMail(email);if(closed)return;took(done?.receipt===true);}
    catch(error){
      // 답만 끊겼으면 방은 이미 그 주소를 받아 두었다. 다시 누르면 「이미 이 주소로 …」가 잘못처럼 떴다(12-25). 방이 쥐고 있으면 받은 것으로 본다.
      // 서버가 돌려보낸 것(그사이 함께 보는 분이 다른 주소를 적은 409)은 저장되지 않은 것이다. 가린 주소가 같다고 받은 것으로 보지 않는다(12-26 검수).
      const kept=(!error?.status||error.status>=500||error.code==='SYNK_PULSE_MAIL_SAME')&&await backend.mailKept?.(email);if(closed)return;
      if(kept)took(false);else view.mailBad=whyOf(error,t('저장하지 못했습니다. 다시 시도해 주세요.'));
    }
    view.mailing=false;render();if(view.sent.mailTo)$('[data-sentmail-done]')?.focus({preventScroll:true});else writeIn($('#pq-mail'));
  }
  // 메일 칸에 적어만 두고 「메일 알림 받기」는 누르지 않으신 주소도 담고 나서 방으로 간다. 그냥 가면 적으신 주소가 말없이 버려졌다(12-26 검수). 주소가 틀렸거나 저장하지 못했으면 그 자리에서 알리고, 한 번 더 누르시면 그대로 간다.
  async function toRoom(){
    const email=($('#pq-mail')?.value||'').trim();if(view.mailing)return;
    if(email&&email!==view.mailTried){view.mailTried=email;await leaveMail();if(closed||!view.sent.mailTo)return;}
    onRoom?.(view.sent,a);
  }
  function sentHTML(){
    const r=view.sent||{},p=pkgById(value.len()),pt=ptext(p.id),contact=view.sent?.mailTo?a.phone||a.email:a.email||a.phone||'',shown=/^[\d\s+()-]+$/.test(contact)?contact.replace(/-/g,'-\u2060'):contact; // 전화번호가 줄 끝의 붙임표에서 갈라지지 않게 묶는다
    return `<div class="sent" role="dialog" aria-label="${esc(t('보냈습니다'))}"><div class="sent-in"><p class="k">${esc(t('접수 번호 {number}',{number:r.number||''}))}</p><h2>${esc(t('보냈습니다.'))}</h2><p>${esc(pt.sec?(contact?t('담당자가 이 초안을 보고 방향 두 안과 확정 금액, 받으실 날을 {contact}{ro} 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.',{contact:shown,ro:josa(contact,J.ro)}):t('담당자가 이 초안을 보고 방향 두 안과 확정 금액, 받으실 날을 남겨 주신 연락처로 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.')):(contact?t('담당자가 이 초안을 보고 첫 장과 확정 금액, 받으실 날을 {contact}{ro} 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.',{contact:shown,ro:josa(contact,J.ro)}):t('담당자가 이 초안을 보고 첫 장과 확정 금액, 받으실 날을 남겨 주신 연락처로 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.')))}</p>${sentMailHTML()}<button data-room>${esc(t('내 광고 방으로',null,'sent'))}</button></div><div class="sent-r"><ul>${parts().map(id=>`<li><b>${esc(headOf(id))}</b><span>${esc(part(id).val)}</span></li>`).join('')}</ul><p class="tot"><span>${esc(pair(t(pt.sc),dueLine(p)))}</span><b>${esc(priceText(p))}</b></p></div></div>`;
  }

  // ── 주소 칸 · 읽는 중 · 이름 적기 ──
  const castLine=()=>{const id=castNow();if(!id)return '';const name=mName(id);return `<p class="ask-cast"><img class="${posOf(id)}" src="${esc(model(id).image)}" alt=""><span><b>${esc(t('모델은 {name}{ro} 시작합니다.',{name,ro:josa(name,J.ro)}))}</b><small>${esc(t('초안에서 언제든 바꾸실 수 있습니다.'))}</small></span></p>`;};
  const hostOf=url=>{try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}};
  function askHTML(){
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask"><p class="eyebrow">${esc(t('광고 의뢰'))}</p><h1 class="big-line"><span class="l1">${esc(t('상세페이지 주소를 주시면'))}</span><span class="l2">${esc(t('광고 초안부터 보여 드립니다.'))}</span></h1><p class="note">${esc(t('제품 이름과 사진, 특징을 읽어 모델과 장면, 한마디까지 채운 초안을 만듭니다. 틀린 곳만 고치시면 됩니다.'))}</p>${castLine()}<form class="ask-f" data-ask novalidate><label class="fld"><span>${esc(t('상세페이지, 스마트스토어, 홈페이지, 인스타그램 주소'))}</span><input id="pq-url" type="url" inputmode="url" autocomplete="url" placeholder="https://" maxlength="1000" value="${esc(view.url||a.pageUrl||'')}"></label>${view.askError?`<p class="ask-err" role="alert">${prose(view.askError)}</p>`:''}<div class="ask-act"><button class="go" type="submit">${esc(t('초안 만들기'))}</button><button class="lk" type="button" data-noaddr>${esc(t('주소가 없어요'))}</button></div></form></section></main>`;
  }
  // 우리 가게 한 장으로 시작(12-25): 가게 이름, 소개, 값은 이미 있으니 이번에 광고할 것 하나만 고른다. 줄은 실제 라디오라 화살표와 화면 읽기가 그대로 듣는다.
  // 만든 초안에서 다시 고르러 왔으면(back) 초안으로 돌아갈 수 있고, 다른 것을 골라 읽기가 끝나기 전에는 초안을 건드리지 않는다.
  function shopHTML(){
    const s=view.shop,f=view.failed,own=s.pick==='own',row=(v,name,side,say)=>`<label class="sp-r${s.pick===v?' on':''}"><input type="radio" name="pq-shop" value="${v}"${s.pick===v?' checked':''}><span class="n" data-n="${esc(name)}"><span>${esc(name)}</span></span><span class="tg${say?' say':''}">${esc(side)}</span></label>`;
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask shop"><p class="eyebrow">${esc(failHead(f)||t('가게 한 장으로 시작합니다'))}</p><h1 class="big-line"><span class="l1">${esc(t('이번에 광고할 것만'))}</span><span class="l2">${esc(t('골라 주시면 됩니다.'))}</span></h1><p class="note">${esc(t('광고할 것을 고르면 모델과 장면, 한마디를 채운 초안이 바로 나옵니다. 사진을 올리면 광고에 그대로 씁니다.'))}</p>${castLine()}${failWhy(f)?`<p class="ask-why">${esc(failWhy(f))}</p>${captureRow()}`:''}<form class="ask-f" data-shop novalidate><div class="sp" role="radiogroup" aria-label="${esc(t('이번에 광고할 것'))}">${s.goods.map((item,i)=>row(String(i),item.t,item.price)).join('')}${s.name?row('all',t('가게 전체 광고'),t('상품 대신 가게 자체를 알립니다.'),true):''}${row('own',t('직접 적기'),'')}</div><label class="fld sp-own${view.nameMiss?' miss':''}" data-own${own?'':' hidden'}><span>${esc(t('제품 이름'))}</span><input id="pq-own" value="${esc(s.own)}" maxlength="120" placeholder="${esc(t('졸업식 프리지아 꽃다발'))}" autocomplete="off"></label><div class="nm-ph">${files('front').filter(file=>file.preview).map(file=>`<span class="ph"><img src="${esc(file.preview)}" alt=""><button type="button" data-rm="${esc(file.id)}" aria-label="${esc(t('이 사진 빼기'))}">${esc(t('빼기'))}</button></span>`).join('')}${unseenHTML('front',t('빼기'))}${upBtn('front',files('front').length?t('사진 더 올리기'):t('사진 올리기'))}<small>${esc(t('있으면 올려 주세요. 없어도 됩니다.'))}</small></div>${view.askError?`<p class="ask-err" role="alert">${prose(view.askError)}</p>`:''}<div class="ask-act"><button class="go" type="submit">${esc(t('초안 만들기'))}</button>${s.back?`<button class="lk" type="button" data-shopback>${esc(t('초안으로 돌아가기'))}</button>`:`<button class="lk" type="button" data-toask>${esc(f?.url?t('다른 주소 넣기'):t('주소 넣기'))}</button>`}</div></form></section></main>`;
  }
  // 고를 때마다 화면을 다시 그리지 않는다. 고른 줄의 굵기, 직접 적는 칸, 왼쪽 목록의 제품 줄만 바꾼다. typing: 마우스나 손가락으로 「직접 적기」를 눌렀으면 바로 적게 한다.
  function pickShop(v,typing=false){
    const own=v==='own',field=$('[data-own]');view.shop.pick=v;view.nameMiss=false;view.askError='';$('.ask-err')?.remove();
    $$('.sp-r').forEach(el=>el.classList.toggle('on',el.querySelector('input')?.value===v));
    if(field){field.hidden=!own;field.classList.remove('miss');}
    paintPicked();if(own&&typing)$('#pq-own')?.focus();
  }
  function paintPicked(){const el=$('.rail .row .val'),name=pickedName(view.shop);if(el){el.textContent=name||t('초안을 만들면 채웁니다');el.classList.toggle('is-set',!!name);}}
  // 이름을 정하는 자리: 가게 한 장이 있으면 고르는 화면, 없으면 이름 적기다.
  const manual=()=>view.shop?'shop':'name',manualFocus=()=>{if(view.shop)$('.sp-r.on input')?.focus();else toNameField();};
  // 이름 적기나 고르는 자리의 「직접 적기」에 손님이 적으신 이름. 목록에서 고르신 것은 적으신 것이 아니다.
  const nameTyped=()=>clip(view.shop?view.shop.pick==='own'?view.shop.own:'':view.nameDraft.name,120);
  function openShop(){Object.assign(view.shop,pickNow(),{back:true});view.open=null;view.recap='';view.failed=null;view.askError='';view.nameMiss=false;view.phase='shop';stopListen();render();manualFocus();}
  function shopBack(){Object.assign(view.shop,pickNow(),{back:false});view.askError='';view.nameMiss=false;view.phase='draft';render();backTo('product');}
  const READ_STEPS={url:[k('페이지 열기'),k('사진과 이름 읽기'),k('모델과 한마디 고르기')],name:[k('적어 주신 내용 정리'),k('제품 종류 파악하기'),k('모델과 한마디 고르기')],capture:[k('캡처 받기'),k('캡처에서 제품 이름과 가격 읽기'),k('모델과 한마디 고르기')]};
  const readStep=()=>{const sec=view.reading?(Date.now()-view.reading.started)/1000:0;return sec<3?0:sec<9?1:2;};
  function readingHTML(){
    const r=view.reading||{},steps=READ_STEPS[r.mode]||READ_STEPS.url,step=readStep(),head=r.mode==='name'?clip(r.name,40):r.mode==='capture'?t('상세페이지 캡처'):hostOf(r.url);
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask"><p class="eyebrow">${esc(t('읽는 중'))}</p><h1 class="big-line"><span class="l1">${esc(head)}</span><span class="l2">${esc(r.mode==='name'?t('초안을 짜고 있습니다.'):t('읽고 있습니다.'))}</span></h1><ol class="rd">${steps.map((label,i)=>`<li class="${i<step?'done':i===step?'on':''}" data-rd="${i}"><span class="no">0${i+1}</span><span>${esc(t(label))}</span><span class="st">${esc(i<step?t('끝'):i===step?t('하는 중'):'')}</span></li>`).join('')}</ol><div class="rd-bar"><i data-rdbar></i></div><div class="rd-act"><button class="lk" type="button" data-stopread>${esc(r.shop?t('그만두고 다시 고르기'):r.mode==='name'?t('그만두고 다시 적기'):t('그만 읽고 직접 적기'))}</button></div></section></main>`;
  }
  function reasonText(reason,inDraft=false){
    const code=String(reason||'');
    if(code==='stopped')return t('읽기를 멈췄습니다.');
    // 만들던 초안에서 다시 읽다 막히면 초안이 그대로 남으니 「이름으로 먼저 시작」은 붙이지 않는다(최종 검수 FA4).
    if(code==='busy')return inDraft?t('잠시 많은 요청이 몰렸습니다.'):t('잠시 많은 요청이 몰렸습니다. 이름으로 먼저 시작해 주세요.');
    if(code==='timeout')return t('페이지가 열리는 데 너무 오래 걸렸습니다.');
    if(code==='unreachable')return inDraft?t('연결이 잠시 불안정해 읽지 못했습니다.'):t('연결이 잠시 불안정해 읽지 못했습니다. 잠시 뒤 다시 해 보시거나 이름으로 먼저 시작해 주세요.');
    // 스마트스토어처럼 자동 읽기를 바로 막는 곳(401 · 403 · 429)은 같은 말로 알리고 이름으로 잇는다.
    if(/^http_(40[13]|429)$/.test(code))return t('이 페이지는 바깥에서 읽는 것을 막아 두었습니다.');
    if(code==='http_404')return t('그 주소에서 페이지를 찾지 못했습니다.');
    if(code==='capture-first')return t(CAPTURE_FIRST_NOTE);
    if(code==='capture')return t('캡처에서 제품 이름을 찾지 못했습니다.');
    if(code==='capture-late')return t('캡처를 읽는 데 너무 오래 걸렸습니다.');
    if(['network','dns','private','redirects'].includes(code))return t('주소에 닿지 못했습니다. 주소를 한 번 더 확인해 주세요.');
    return t('이 페이지에서는 읽을 내용을 찾지 못했습니다.');
  }
  // 읽기가 막히거나 멈췄을 때 이름 적기 위에 적는 두 마디다. 화면 읽기로도 같은 말을 읽어 준다(startRead).
  const failHead=f=>f?.first?t('캡처로 시작합니다'):f?.capture?t('캡처는 읽지 못했습니다'):f?.url?t('이 주소는 읽지 못했습니다'):'';
  // 바깥 읽기를 늘 막는 쇼핑몰(captureFirst): 주소는 의뢰서에 남기고 캡처 올리기와 이름 적기 화면으로 바로 간다.
  // 가게 한 장이 있으면 캡처를 찍기보다 목록에서 고르는 편이 빠르다. 고르는 자리로 돌아가 까닭을 적고, 캡처 올리기는 그 아래에 남긴다.
  function toCaptureFirst(url){
    view.askError='';view.phase=manual();view.failed=view.shop?shopFailed(url):failedAt(url);render();
    say(`${failHead(view.failed)}. ${view.shop?failWhy(view.failed):t(CAPTURE_FIRST_NOTE)}`);if(view.shop)manualFocus();else $('.cap [data-capture]')?.focus();saveSoon();
  }
  const failWhy=f=>f?.capture?f.say||reasonText(f.reason):f?.url?t('{url}: {why}',{url:hostOf(f.url)||f.url,why:reasonText(f.reason)}):'';
  function nameHTML(){
    const f=view.failed,ph=photos(),first=!!f?.first;
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask"><p class="eyebrow">${esc(failHead(f)||t('주소 없이 시작합니다'))}</p><h1 class="big-line"><span class="l1">${esc(first?t(CAPTURE_FIRST_HEAD[0]):t('제품 이름과 한 줄만'))}</span><span class="l2">${esc(first?t(CAPTURE_FIRST_HEAD[1]):t('적어 주시면 됩니다.'))}</span></h1><p class="note">${esc(first?t(CAPTURE_FIRST_NOTE):t('적어 주신 내용으로 모델과 장면, 한마디를 골라 같은 초안을 만듭니다. 사진이 있으면 함께 올려 주세요. 광고에 그대로 씁니다.'))}</p>${castLine()}${!first&&failWhy(f)?`<p class="ask-why">${esc(failWhy(f))}</p>`:''}${captureRow()}<form class="ask-f" data-name novalidate><label class="fld${view.nameMiss?' miss':''}"><span>${esc(t('제품 이름'))}</span><input id="pq-pn" value="${esc(view.nameDraft.name)}" maxlength="120" placeholder="${esc(t('예) 데일리 선크림 50ml'))}" autocomplete="off"></label><label class="fld"><span>${esc(t('어떤 제품인지 한 줄'))}</span><textarea id="pq-pnote" rows="2" maxlength="300" placeholder="${esc(t('예) 끈적임 없이 가볍게 발리는 무기자차 선크림입니다.'))}">${esc(view.nameDraft.note)}</textarea></label><div class="nm-ph">${ph.map(src=>`<img src="${esc(src)}" alt="">`).join('')}${unseenHTML('front')}${upBtn('front',files('front').length?t('사진 더 올리기'):t('사진 올리기'))}<small>${esc(t('있으면 올려 주세요. 없어도 됩니다.'))}</small></div>${view.askError?`<p class="ask-err" role="alert">${prose(view.askError)}</p>`:''}<div class="ask-act"><button class="go" type="submit">${esc(t('초안 만들기'))}</button><button class="lk" type="button" data-toask>${esc(f?.url?t('다른 주소 넣기'):t('주소 넣기'))}</button></div></form></section></main>`;
  }

  // 상세페이지 캡처로 읽기(12-15): 스마트스토어나 쿠팡처럼 바깥 읽기를 막는 쪽도 손님 화면의 캡처 한 장이면 같은 초안을 짓는다.
  const captureBtn=(label,cls)=>`<label class="${cls}"><span>${esc(label)}</span><input type="file" accept="image/*" data-capture aria-label="${esc(label)}"></label>`;
  function captureRow(){
    return `<div class="cap"><p class="cap-t"><b>${esc(t('상세페이지 캡처로 읽기'))}</b><span>${esc(t(CAPTURE_HOW))}</span><span class="cap-pc">${esc(t(CAPTURE_PASTE))}</span></p>${captureBtn(t('캡처 올리기'),'up')}</div>`;
  }
  // 고른 캡처는 바로 보내지 않고 먼저 보인다. 성함이나 배송지가 찍힌 줄은 눌러서 가리고, 여기 보이는 그대로의 그림만 보낸다.
  function captureHTML(){
    const c=view.capture;
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask shot${c.wide?' wide':''}"><div class="shot-h"><p class="eyebrow">${esc(t('상세페이지 캡처'))}</p><h1 class="big-line" tabindex="-1" data-caphead><span class="l1">${esc(t('이 캡처로'))}</span><span class="l2">${esc(t('초안을 만듭니다.'))}</span></h1><p class="note"><span>${esc(t('성함이나 배송지가 찍혔으면 그 줄을 눌러 가려 주세요. 가린 부분은 보내지 않습니다.')).replace('. ','.</span> <span>')}</span></p>${c.cut?`<p class="ask-why">${esc(t('길게 찍은 캡처는 여기 보이는 데까지만 읽습니다.'))}</p>`:''}</div><div class="shot-v" data-keep="shot" tabindex="0" role="group" aria-label="${esc(t('고르신 캡처. 위아래 화살표로 줄을 고르고 스페이스로 가립니다.'))}"><div class="shot-p"><canvas data-capview></canvas><i class="shot-at" data-capat hidden></i></div></div><div class="ask-act"><button class="go" type="button" data-capgo>${esc(t('이 캡처로 읽기'))}</button>${captureBtn(t('다른 캡처 고르기'),'lk')}<button class="lk" type="button" data-capback>${esc(t('직접 적기'))}</button></div></section></main>`;
  }

  // ── 그리기와 재생 ──
  // 목차에서 굴리던 자리. 세로로 든 태블릿은 칸을 고르는 동안 목차를 접으니(높이 0), 보일 때 잰 값만 담아 두었다가 닫으면 되돌린다.
  const RAILS=['.rail','.rail .rows'],railTop=[0,0];
  // 목차에서 가려진 칸을 보이는 데까지만 들인다. 칸을 열고 닫을 때만 부른다 — 다시 그릴 때마다 부르면 손님이 굴려 둔 목차를 빼앗는다.
  const railRow=id=>{const row=$(`.rail [data-open="${id}"]`);row?.scrollIntoView?.({block:'nearest'});return row;};
  // 칸 줄과 「보내기」는 넓은 화면의 옆 목록과 휴대폰의 아래쪽에 하나씩 있다. 닫으면 지금 보이는 것으로 초점이 돌아온다. 숨은 단추는 초점을 받지 못해, 휴대폰의 화면 읽기가 쪽 맨 위로 튀었다(12-26).
  const seen=(...picks)=>picks.map(pick=>$(pick)).find(el=>el?.offsetParent)||$(picks[0]);
  // 휴대폰은 초안 한 장을 통째로 굴린다. 칸을 열면 굴린 자리가 사라지므로, 닫을 때 누르신 줄이 손가락 아래 그 높이에 다시 오게 한다. 칸마다 맨 위로 튀면 다음 칸까지 화면 하나 반을 다시 내려가야 한다(12-26).
  const rowTop=id=>{const row=$(`.m-rows [data-open="${id}"]`);return row?.offsetParent?row.getBoundingClientRect().top:null;};
  const backTo=id=>{
    railRow(id);const from=view.from;view.from=null;
    if(from){host.scrollTop=from.top;const now=from.id===id&&from.row!==null?rowTop(id):null;if(now!==null)host.scrollTop+=now-from.row;}
    seen(`.rail [data-open="${id}"]`,`.m-rows [data-open="${id}"]`)?.focus({preventScroll:true});
  };
  // 적는 사이 사진 올리기가 끝나 다시 그려도, 적던 칸에 초점과 커서가 그대로 있다(12-25 검수).
  function typingAt(el){
    const where=el?.id?`#${el.id}`:el?.dataset?.pf?`[data-pf="${el.dataset.pf}"]`:'';if(!where||!/^(?:INPUT|TEXTAREA)$/.test(el.tagName||''))return null;
    const nth=$$(where).indexOf(el);if(nth<0)return null;
    let from=null,to=null;try{from=el.selectionStart;to=el.selectionEnd;}catch{}
    return {where,nth,from,to};
  }
  function typeAgain({where,nth,from,to}){
    const el=$$(where)[nth];if(!el||el.disabled)return;
    // 메일 칸은 커서 자리를 알려 주지 않는다. 값을 다시 넣으면 커서가 글 끝에 선다.
    if(from===null&&!['checkbox','radio','file'].includes(el.type)){const text=el.value;el.value='';el.value=text;}
    el.focus({preventScroll:true});
    if(from!==null)try{el.setSelectionRange(from,to);}catch{}
  }
  function render(){
    const keep={};$$('[data-keep]').forEach(el=>{keep[el.dataset.keep]=el.scrollTop;});
    RAILS.forEach((sel,i)=>{const el=$(sel);if(el?.clientHeight)railTop[i]=el.scrollTop;});
    // 이미 떠 있던 보내기 창은 다시 그려도 미끄러져 들어오지 않게 한다(빈칸 표시 · 보내는 중마다 창이 깜빡이지 않게).
    const listTop=$('.ch-list')?.scrollTop,rootTop=host.scrollTop,same=lastPhase===view.phase,sheetUp=!!$('.sheet'),shotFocus=document.activeElement?.dataset?.keep==='shot';
    const typing=same?typingAt(document.activeElement):null;
    const html=view.phase==='ask'?askHTML():view.phase==='reading'?readingHTML():view.phase==='name'?nameHTML():view.phase==='shop'?shopHTML():view.phase==='capture'?captureHTML():lookB()+(view.sent?sentHTML():view.sheet?sheetHTML():'');
    viewEl.innerHTML=html;lastPhase=view.phase;
    // 화면이 바뀌면 앞 화면에서 열던 캡처(shotTurn)와 읽어 주던 안내는 버린다.
    if(!same){shotTurn++;say('');}
    const top=view.sent?'sent':view.phase==='draft'&&view.sheet?'sheet':''; // 접수증이나 보내기 창이 덮고 있는 동안 그 뒤의 초안에는 초점이 가지 않는다
    if(top)[...viewEl.children].forEach(el=>{if(!el.classList.contains(top)){el.inert=true;el.setAttribute('aria-hidden','true');}});
    if(sheetUp)$('.sheet')?.classList.add('still');
    // 캡처는 그림을 먼저 그려야 높이가 서서 스크롤을 되돌릴 수 있다. 사진 올리기가 끝나 다시 그려도 보던 자리와 초점이 남는다(12-15 설계 검토).
    if(view.phase==='capture')paintCapture();
    if(same){$$('[data-keep]').forEach(el=>{if(keep[el.dataset.keep])el.scrollTop=keep[el.dataset.keep];});if(listTop!=null&&$('.ch-list'))$('.ch-list').scrollTop=listTop;host.scrollTop=rootTop;}
    else host.scrollTop=0;
    // 목차도 굴리던 자리를 지킨다 — 낮은 창에서 아래 칸을 누르면 목차가 맨 위로 튀어 고른 칸이 사라졌다(12-20).
    if(same)RAILS.forEach((sel,i)=>{const el=$(sel);if(el&&railTop[i])el.scrollTop=railTop[i];});else railTop.fill(0);
    if(same&&shotFocus&&view.phase==='capture')$('[data-keep="shot"]')?.focus({preventScroll:true});
    if(typing)typeAgain(typing);
    paintColors();
    curCut=-1;if(view.phase==='draft')sync(true);
    if(view.phase==='reading')paintReading();
    trail?.soon();
  }
  function paintColors(){$$('[data-color]').forEach(el=>{if(COLOR.test(el.dataset.color))el.style.background=el.dataset.color;});}
  function sync(force){
    const list=cuts(),total=BASE.reduce((sum,n)=>sum+n,0);let i=0,acc=0;
    if(T>=total)T=0;
    for(;i<4;i++){if(T<acc+BASE[i])break;acc+=BASE[i];}
    if(i>3)i=3;
    if(i!==curCut||force){
      curCut=i;
      $$('.frame[data-live] .ly').forEach(el=>el.classList.toggle('on',+el.dataset.i===i));
      $$('.look figure').forEach(el=>el.classList.toggle('on',+el.dataset.cut===i));
      $$('.cutdesc').forEach(el=>{el.querySelector('.tc').textContent=list[i].tc;el.querySelector('.wd').textContent=list[i].what;});
    }
    const pt=ptext(value.len());
    const clock=pt.sec?`${fmtF(T*pt.sec/15)} / ${fmt(pt.sec)}`:list[i].tc;$$('.ptime').forEach(el=>putText(el,clock));
    $$('.ptrack i').forEach(el=>{el.style.width=(Math.min(1,T/total)*100)+'%';});
  }
  function tick(now){
    raf=requestAnimationFrame(tick);
    const dt=Math.min(.1,(now-(last||now))/1000);last=now;
    if(view.phase==='draft'&&view.playing&&!view.open&&!view.sent&&!document.hidden){T+=dt;sync(false);}
  }
  const playUI=()=>$$('[data-play]').forEach(el=>{el.classList.toggle('on',view.playing);el.setAttribute('aria-label',view.playing?t('멈추기'):t('재생'));});
  function paintReading(){
    const step=readStep(),sec=view.reading?(Date.now()-view.reading.started)/1000:0;
    $$('[data-rd]').forEach(el=>{const i=+el.dataset.rd;el.classList.toggle('done',i<step);el.classList.toggle('on',i===step);putText(el.querySelector('.st'),i<step?t('끝'):i===step?t('하는 중'):'');});
    const bar=$('[data-rdbar]');if(bar)bar.style.width=Math.min(96,sec/25*100)+'%';
  }

  // ── 저장(설계 검수 CA6): 고를 때마다 0.8초 뒤, 한 번에 하나씩. 닫기와 보내기 전에는 걸린 저장을 바로 보내고 끝을 기다린다 ──
  function paintSave(){const el=$('[data-saved]');if(!el)return;el.textContent=saveText();el.classList.toggle('err',view.save==='error');}
  // 지금 담아 둘 값과 단계. 초안을 만들기 전에는 이름 적기에 적으시던 글과 주소를 담아, 나가시거나 쪽이 새로 고쳐져도 그 화면이 적으신 그대로 선다(12-26 검수: 올린 사진만 남고 글은 사라졌다). 적거나 올리신 것이 없으면 담지 않는다.
  function keeping(){
    if(view.phase==='draft'||view.recap||view.reading?.fromDraft||view.shop?.back){const url=urlNow();return [url==null||url===a.pageUrl?a:{...a,pageUrl:url},'draft'];}
    if(view.shop)return null; // 들고 오신 가게 한 장은 「초안 만들기」를 누르실 때 처음 서버로 간다(sheet-in.mjs)
    const name=nameTyped(),note=clip(view.nameDraft.note,300),facts=beforeSheet&&note===sheetLine?'':note;
    return jotted||name||facts||Object.values(a.slots).some(slot=>slot?.files?.length)?[{...a,...beforeSheet,name,facts,pageUrl:view.failed?.url||''},NAMING]:null; // jotted: 담아 둔 것이 있으면 다 지우신 것도 담는다
  }
  function saveSoon(){if(!['draft','name'].includes(view.phase)||view.sent||closed||!keeping())return;warned=false;view.save='pending';paintSave();clearTimeout(saveTimer);saveTimer=setTimeout(writeNow,800);}
  function writeNow(){
    clearTimeout(saveTimer);saveTimer=0;
    if(view.sent)return Promise.resolve(true);
    if(saving){saveAgain=true;return saving;}
    // 담을 것이 없으면 여기서 끝낸다. 아래로 가면 기다릴 것이 없어 saving을 비우는 줄이 먼저 돌고, 끝난 약속이 saving에 남아 그 창의 저장이 모두 멈췄다(12-27 검수).
    const now=keeping();if(!now){view.save='';paintSave();return Promise.resolve(true);}
    saving=(async()=>{
      let ok=true;view.save='saving';paintSave();
      try{await backend.save(...now);jotted||=now[1]===NAMING;view.save='saved';if(told){told=false;if(!closed)toast(t('방금 저장됨'));}/* 못 했다고 알렸으면 다시 된 것도 알린다(12-27 검수) */}
      catch(error){if(sentBefore(error))saveAgain=false;else{ok=false;view.save='error';if(!closed&&!told&&$('[data-saved]')?.offsetParent===null){told=true;toast(t('저장하지 못했습니다. 잠시 뒤 다시 저장합니다'));}/* 휴대폰에는 저장 표시 자리가 없다. 처음 한 번 알림으로 말한다(12-26 검수) */if(!closed)saveTimer=setTimeout(writeNow,8000);}}
      saving=null;paintSave();
      if(saveAgain){saveAgain=false;return writeNow();}
      return ok;
    })();
    return saving;
  }
  const flush=async()=>saveTimer||saving?writeNow().catch(()=>false):true;
  // 같은 초안을 다른 창에서 먼저 보내셨으면(request-backend.mjs) 여기서 더 고치셔도 닿지 않는다. 저장이나 읽기에서 알게 된 그때 접수증을 보여 드린다(12-26 검수).
  function sentBefore(error){
    if(!error?.sent)return false;
    // 이 창에서 보내고 답만 못 받으셨던 것(unsure)이면 다른 창 이야기를 하지 않고 접수증만 세운다.
    if(!closed&&!view.sent&&!view.sending){const mine=view.unsure;view.reading=null;view.phase='draft';view.open=null;view.first=null;done(error.sent);if(!mine)toast(t('다른 창에서 이미 보내신 의뢰서입니다.'));}
    return true;
  }
  // 초안이 기한으로 사라졌을 때(401): 글은 새 초안에 그대로 담고, 함께 지워진 파일만 칸에서 뺀다.
  backend.onExpired=()=>{
    let gone=0;for(const slot of Object.values(a.slots)){const list=slot.files||[],kept=list.filter(file=>!file.id);gone+=list.length-kept.length;slot.files=kept;}
    if(gone){render();toast(t(DRAFT_FILES_GONE));}
    return gone;
  };

  // ── 읽기 ──
  async function startRead(url,{name='',note='',captures=null,same=false}={}){
    // again: 만든 초안에서 광고할 것을 다시 골랐다(same: 같은 것을 고쳐 온 한 장으로 다시 읽는다). sheet: 함께 보내기로 한 가게 한 장. 캡처는 그림만 보고 읽으니 싣지 않는다.
    const again=view.phase==='shop'&&view.shop.back,sheet=!captures&&countLines(a.sheet)?a.sheet:null;
    const mode=captures?'capture':name?'name':'url',ctrl=new AbortController(),fromDraft=view.phase==='draft'||!!view.recap||again;view.recap='';
    view.reading={mode,url,name,shop:!!view.shop&&(again||!fromDraft),started:Date.now(),ctrl,stopped:false,fromDraft};view.phase='reading';view.askError='';view.open=null;render();
    say(mode==='name'?t('초안을 짜고 있습니다.'):mode==='capture'?t('캡처를 읽고 있습니다.'):t('주소를 읽고 있습니다.'));
    clearInterval(readTimer);readTimer=setInterval(paintReading,400);
    const timer=setTimeout(()=>ctrl.abort(),captures?CAPTURE_LIMIT_MS:READ_LIMIT_MS);
    let got=null,error=null;
    try{got=await backend.read({...(captures?{captures}:{}),...(url?{url}:{}),...(name?{name,note}:{}),...(sheet?{sheet}:{}),locale:locale()},{signal:ctrl.signal,capture:!!captures});}catch(err){error=err;}
    clearTimeout(timer);clearInterval(readTimer);
    if(closed||view.reading?.ctrl!==ctrl)return;
    if(sentBefore(error))return;
    const stopped=view.reading.stopped;view.reading=null;
    const reason=stopped?'stopped':got?.read?.reason||(error?.name==='AbortError'?'timeout':error?.status===429?'busy':error&&(!error.status||error.status>=500)?'unreachable':'error');
    // 캡처를 못 읽은 까닭: 붐빔 · 시간 넘김 · 연결 말고는 모두 「캡처에서 이름을 못 찾음」으로 알리고, 서버가 그림을 돌려보냈으면 서버가 준 말을 그대로 적는다(shotSay).
    // 연 뒤에 접수를 쉬거나 자리가 찼으면(운영 조각 3, 6-B) 못 읽었다고 하지 않고 서버의 말을 그 자리에서 보인다. 다 쓰신 뒤 보내실 때에야 알게 되던 일이다(12-26 검수).
    if(!fromDraft&&/^SYNK_PULSE_INTAKE_/.test(error?.code||'')){view.phase=mode==='url'&&!view.shop?'ask':manual();view.askError=error.message;render();say(error.message);return;}
    const shotReason=reason==='timeout'?'capture-late':['busy','unreachable'].includes(reason)?reason:'capture',shotSay=[400,409,413].includes(error?.status)?error.message:'';
    // 다시 고르다 멈췄으면 고르던 자리로 돌아간다. 초안은 아직 그대로다.
    if(again&&stopped){view.phase='shop';render();manualFocus();return;}
    // 만들던 초안에서 다시 읽다 막히면 초안으로 돌아가 까닭만 알린다(서버도 앞서 읽은 것을 지우지 않는다).
    if(fromDraft&&!(got&&(got.read?.ok||mode==='name'&&got.read))){if(view.shop)Object.assign(view.shop,pickNow(),{back:false});view.phase='draft';render();toast(stopped?t('읽기를 멈췄습니다.'):t('{why} 초안은 그대로입니다.',{why:mode==='capture'?shotSay||reasonText(shotReason,true):reasonText(reason,true)}));if(!got)void matchPage();return;}
    // 이름과 주소는 읽기가 끝난 뒤에 답에 적는다. 미리 적으면 멈추거나 버린 읽기의 이름과 주소가 다음에 읽은 것에 섞인다.
    const land=(next,list)=>{if(mode!=='url'&&!fromDraft){a.pageUrl=url||'';if(name)a.name=clip(name,120);}finishRead(next,list,again&&!same);};
    // 이름 적기로 잇는다. 왜 못 읽었는지는 화면에 남기고, 화면 읽기로도 한 번 읽어 준다.
    // 화면 읽기는 새로 막힌 까닭만 읽어 준다. 이름 읽기를 멈춰 돌아올 때(failed 없음) 앞서 막힌 주소를 다시 읽어 주면 방금 멈춘 일과 섞인다(12-15 끝판 검수).
     const toName=failed=>{if(failed)view.failed=failed;view.phase=manual();render();if(failed&&failHead(failed))say(`${failHead(failed)}. ${failWhy(failed)}`);manualFocus();saveSoon();}; // 적으신 이름이 있으면 바뀐 주소도 함께 담는다(12-27 검수)
    if(stopped){toName(mode!=='name'&&{url:url||'',reason,capture:!!captures});return;}
    // 적어 주신 설명은 「무가당」처럼 짧아도 특징 칸에 그대로 모두 담는다(said, 12-26 검수). 화면이 「적어 주신 그대로입니다」라고 말하는 칸인데, 추천이 짧게 줄이거나 셋까지만 골라 「알레르기가 있으면 피해 주세요」 같은 문장이 말없이 빠졌다. 문장이 끝나는 점에서만 나눈다. 1.5L, Dr.Moon, pack.v2.png, 12. 25.의 점은 그대로 둔다.
    // 가게 한 장이 있으면 고르는 까닭을 그 뒤에 잇는다. 설명이 없으면 추천이나 한 장의 특징이 선다.
    const why=sheet?featsOf(sheet):[],wrote=String(note||'').replace(/([^\d\s])\.(?=\s|$)/g,'$1\n').split('\n').map(item=>item.trim()).filter(Boolean),said=wrote.length?joined(wrote,why):[];
    if(got&&(got.read?.ok||mode==='name'&&got.read)){if(mode==='capture'&&!fromDraft)keepWritten(got.read);land(mode==='name'?{...got.read,said:said.join('\n')}:got.read,got.files);return;}
    if(mode==='url'){toName({url,reason});return;}
    // 캡처를 못 읽었으면 이름 적기로 잇고, 까닭은 그 자리에 적는다.
    if(mode==='capture'){toName({url:url||'',reason:shotReason,say:shotSay,capture:true});return;}
    // 이름 길에서 서버 읽기가 막혔으면(429 · 5xx · 시간 넘김) 이 화면이 정해진 추천으로 초안을 짠다. 담당자는 적어 주신 글을 그대로 본다.
    // 가게 한 장이 있으면 가게 이름, 값, 고르는 까닭, 한 줄 소개를 거기서 옮긴다.
    const own=sheet?ownLine(sheet):'',known=sureSheet(sheet);
    const guess=sheet&&isWholeShop(name,sheet)?shopKind(sheet):isDigitalProduct([name,note,url].join(' '))?'digital':KIND_OF_GROUP[guessGroup([name,note,known.type,known.goods].filter(Boolean).join(' '))]||'living';
    // 이 추천은 서버에 남지 않는다.
    const local={at:new Date().toISOString(),url:url||'',ok:false,...(sheet?{from:'sheet',mark:sheetMark(sheet)}:{}),name:clip(name,120),short:'',brand:clip(known.name,60),price:sheet?pickedPrice(name,sheet):'',description:clip(note||known.line,400),feats:wrote.length?said:why,said:said.join('\n'),lines:[...(own?[{t:own,why:'',own:true}]:[]),{t:clip(name,40),why:''}],color:'',rec:{kind:guess,model:(MODEL_PICKS[guess]||MODEL_PICKS.beauty)[0],modelWhy:'',scene:sheet?shopScene(sheet):'',sceneWhy:'',music:'',musicWhy:'',end:'product',endLine:'',action:ACTION_OF[groupOf(guess)?.id||'product']},ai:false};
    land(local,null);
    toast(t('지금은 자동으로 고르지 못해 기본 추천으로 짰습니다. 칸마다 바꾸실 수 있습니다.'));
  }
  // 멈추신 순간 서버가 이미 읽기를 마쳤으면 앞 사진은 지워지고 새 사진이 들어와 있다. 화면도 그 내용으로 맞추고 알린다. 모르는 채 보내시면 보이던 사진이 빠진 채 접수된다(12-26 검수).
  async function matchPage(fresh=null){
    const now=fresh||await backend.pageMoved?.().catch(()=>null);if(!now||closed||view.sent||view.sending||view.phase!=='draft')return; // 보내시는 사이에 온 답은 버린다. 보내기가 바로 앞에서 스스로 한 번 더 본다
    view.sheet=false;backend.tookPage?.(now);
    if(now.read){a.pageUrl=now.read.url||'';finishRead(now.read,now.files);}else{render();saveSoon();} // 주소도 읽은 주소로 옮긴다. 둘이 다르면 서버가 사진을 버린다(request-backend.mjs samePage)
    toast(t('사진과 특징이 새로 읽은 내용으로 바뀌었습니다. 보내기 전에 살펴봐 주세요.'));
  }
  // 적어 주신 줄 뒤에 다른 줄을 겹치지 않게, 특징 칸의 300자 안에서 잇는다.
  const joined=(lines,more)=>{const out=[...lines];for(const one of more)if(one&&!out.includes(one)&&[...out,one].join('\n').length<=300)out.push(one);return out;};
  // 이름과 설명을 적어 두고 같은 화면에서 캡처로 읽으셨으면, 적으신 것을 앞에 두고 캡처에서 읽은 특징은 그 뒤에 잇는다(12-26: 적으신 글이 말없이 사라졌다).
  function keepWritten(next){
    const name=nameTyped(),lines=noteFor(name).split('\n').filter(Boolean);if(name)a.name=name;
    if(lines.length)a.facts=joined(lines,recFrom(next).facts.split('\n')).join('\n');
  }
  // 이름 적기에 적으신 설명은 거기 적으신 제품의 것이다. 가게 한 장의 목록에서 다른 상품을 고르셨으면 싣지 않는다(12-27 검수: 고른 과일의 특징이 앞서 적다 만 떡의 재료로 시작했다). 이름 없이 설명만 적으셨으면 싣는다.
  const noteFor=name=>!view.shop||view.shop.pick==='own'||!view.nameDraft.name||nameKey(name)===nameKey(view.nameDraft.name)?clip(view.nameDraft.note,300):'';
  function finishRead(next,list,again=false){
    if(list)syncFiles(list);
    const prev=read;read=next;
    if(next.url||again)a.pageUrl=next.url||'';
    // 광고할 것을 다시 골랐으면 앞 상품의 이름, 종류, 특징, 한마디를 비우고 새로 고른 것으로 채운다. 모델, 장면, 소리, 길이는 손님이 고른 대로 둔다.
    if(again){const now=recFrom(next);a.name=now.name;a.facts=a.oneThing='';if(prev&&a.endLine===recFrom(prev).endLine)a.endLine='';if(now.kind)moveKind(now.kind);}
    applyRead(next,prev);settle();
    // 손님이 고쳐 적은 가게 이름이 한 장의 이름보다 먼저다.
    if(next.from==='sheet'&&a.company&&wholeShop())a.name=a.company;
    if(view.shop)Object.assign(view.shop,pickNow(),{back:false});
    view.lineCustom=lineFromAnswer();view.failed=null;view.phase='draft';view.open=null;view.reUrl=null;undo.length=0;T=0;view.playing=true;
    render();say(t('초안을 만들었습니다. 고칠 칸만 누르세요.'));
    writeNow();
    $('[data-open="product"]')?.focus({preventScroll:true});
  }
  function submitAsk(){
    const raw=($('#pq-url')?.value||'').trim(),url=startUrlOf(raw);
    if(!raw){view.askError=t('주소를 적어 주세요. 주소가 없으시면 아래 「주소가 없어요」를 누르세요.');render();$('#pq-url')?.focus();return;}
    if(!url){view.askError=t('주소를 확인해 주세요. 예) https://example.com/products/12');render();$('#pq-url')?.focus();return;}
    view.url=raw;if(captureFirst(url)){toCaptureFirst(url);return;}startRead(url);
  }
  // 이름 칸으로 데려간다. 화면 자판이 뜨는 기기에서는 이름표부터 위로 올린다. 작은 아이폰에서는 이 칸이 화면 아래쪽이라 자판에 걸렸다(가상 아이폰, 12-26).
  function toNameField(){const el=$('#pq-pn');if(keysRise(el))writeIn(el,{show:el.closest('.fld'),block:'start'});else el?.focus();}
  function submitName(){
    const name=clip($('#pq-pn')?.value,120),note=clip($('#pq-pnote')?.value,300);
    view.nameDraft={name,note};
    if(!name){view.nameMiss=true;view.askError=t('제품 이름을 적어 주세요.');render();toNameField();return;}
    view.nameMiss=false;view.askError='';
    startRead(view.failed?.url||'',{name,note});
  }
  // 고른 이름과 가게 한 장으로 읽는다. 다시 고르러 와서(back) 같은 것을 골랐으면 고쳐 둔 초안으로 그냥 돌아간다. 지금 한 장으로 읽은 초안이 아니면 같은 것도 새로 읽되, 손님이 고친 칸은 남긴다.
  function submitShop(){
    const s=view.shop;if(s.pick==='own')s.own=clip($('#pq-own')?.value??s.own,120);
    const name=pickedName(s);
    if(!name){view.nameMiss=true;view.askError=t('제품 이름을 적어 주세요.');render();$('#pq-own')?.focus();return;}
    view.nameMiss=false;view.askError='';
    if(s.back){const same=s.pick==='all'?wholeShop():nameKey(name)===nameKey(a.name);if(same&&!stale())shopBack();else startRead(same?a.pageUrl||'':'',{name,same});return;}
    startRead(view.failed?.url||'',{name,note:noteFor(name)});
  }

  // 캡처는 화면에서 폭 1280px, 장마다 높이 2560px 안의 JPEG로 줄인다. 길게 이어 찍은 캡처는 위에서부터 석 장까지 잘라 보낸다(이름과 값은 위쪽에 있다).
  const CAPTURE={width:1280,height:2560,tiles:3,bytes:1.5*1024*1024};
  const base64Of=blob=>new Promise((done,failed)=>{const reader=new FileReader();reader.onload=()=>done(String(reader.result).split(',')[1]||'');reader.onerror=()=>failed(reader.error);reader.readAsDataURL(blob);});
  const captureBad=()=>toast(t('이 그림은 열지 못했습니다. PNG나 JPG 캡처로 올려 주세요.'));
  function dropCapture(){view.capture?.bitmap.close?.();view.capture=null;}
  // 캡처를 여는 일과 보낼 그림을 만드는 일은 늦게 끝날 수 있다. 그사이 손님이 다른 일을 했으면 나중에 한 일이 이긴다:
  // 다른 캡처를 고르거나, 읽기를 누르거나, 화면이 바뀌면(render) 번호가 넘어가고 앞 번호의 일은 버린다.
  let shotTurn=0;
  async function pickCapture(file){
    if(!file||view.phase==='reading')return;
    const turn=++shotTurn;if(view.capture)view.capture.sending=false;
    let bitmap=null;try{bitmap=await createImageBitmap(file);}catch{/* 아래에서 알린다 */}
    // 초안의 제품 칸에서 고르고 그림이 열리기 전에 그 칸을 닫았으면(recap이 걷힘) 초안을 덮지 않는다.
    if(closed||turn!==shotTurn||view.phase==='draft'&&!view.recap){bitmap?.close?.();return;}
    if(!bitmap){captureBad();return;}
    const W=bitmap.width,H=bitmap.height;
    // 제품 이름 한 줄만 오려 찍은 캡처도 받는다. 글을 읽을 수 없을 만큼 작은 것만 까닭을 알려 돌려보낸다.
    if(W<200||H<40){bitmap.close?.();toast(t('캡처가 너무 작습니다. 제품 이름이 보이게 조금 더 넓게 찍어 올려 주세요.'));return;}
    // 앞에 고른 캡처를 돌려보낸 알림이 새 캡처의 보내는 단추를 덮지 않게 걷는다.
    dropCapture();hush();
    if(view.recap)view.recap=startUrlOf(view.reUrl)||view.recap; // 안내가 선 뒤에 주소를 또 고치셨으면 이 캡처는 지금 칸의 주소 것이다(12-27 검수)
    const scale=Math.min(1,CAPTURE.width/W),tile=Math.floor(CAPTURE.height/scale),parts=[];
    for(let y=0;y<H&&parts.length<CAPTURE.tiles;y+=tile){const h=Math.min(tile,H-y);if(parts.length&&h<W*.25)break;parts.push({y,h});}
    const shown=parts.at(-1).y+parts.at(-1).h;
    view.capture={bitmap,scale,parts,shown,cut:shown<H,wide:W>shown||W>=1500,hide:[],sending:false};
    // 초점은 보내는 단추가 아니라 제목에 둔다. 파일 창에서 누르고 있던 Enter가 그림을 보기도 전에 보내지 않게.
    // 초안의 제품 칸에서 골랐으면(recap) 그 칸은 접어 두고, 돌아올 때 다시 편다(leaveCapture).
    view.open=null;view.askError='';view.phase='capture';render();$('[data-caphead]')?.focus({preventScroll:true});
  }
  // 캡처의 y부터 h만큼을 캔버스에 옮기고 가린 줄을 검게 덮는다. 보여 주는 그림도 보내는 그림도 이 함수가 그린다.
  // 가린 줄은 보여 준 그림의 점에 맞춰 적어 두고(bandAt) 여기서는 바깥쪽으로 반올림한다. 화면에서 검은 자리는 배율이 다른 보내는 그림에서도 빠짐없이 검다.
  function drawCapture(canvas,{y,h},scale){
    const {bitmap,hide}=view.capture,W=bitmap.width;
    canvas.width=Math.max(1,Math.round(W*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const g=canvas.getContext('2d'),k=canvas.height/h;g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(bitmap,0,y,W,h,0,0,canvas.width,canvas.height);
    g.fillStyle='#0a0a0a';for(const band of hide){const top=Math.floor((band.y-y)*k+1e-6);g.fillRect(0,top,canvas.width,Math.ceil((band.y+band.h-y)*k-1e-6)-top);}
  }
  function paintCapture(){const canvas=$('[data-capview]'),c=view.capture;if(canvas&&c){drawCapture(canvas,{y:0,h:c.shown},Math.min(1,(c.wide?1600:800)/c.bitmap.width));paintLine();}}
  // 자판으로 고른 줄의 테두리. 캔버스가 아니라 그 위의 칸(data-capat)이라 보내는 그림에는 들지 않는다. 자리를 그림 높이의 몫으로 적어 창 크기가 바뀌어도 그 줄에 남는다.
  function paintLine(){const c=view.capture,mark=$('[data-capat]');if(!c?.line||!mark)return;mark.hidden=false;mark.style.top=`${c.line.y/c.shown*100}%`;mark.style.height=`${c.line.h/c.shown*100}%`;}
  // 가리는 줄의 높이는 화면에 보이는 글 한 줄쯤이다(손가락 28px, 마우스와 자판 22px, 줄여 보이는 넓은 캡처는 14px). ratio는 화면 1px이 원본 몇 px인지다.
  const lineOf=canvas=>{const box=canvas.getBoundingClientRect(),ratio=view.capture.shown/box.height;return {box,ratio,h:(matchMedia('(pointer:coarse)').matches?28:view.capture.wide&&ratio>1.2?14:22)*ratio};};
  // 가리는 누름은 더하기만 한다. 되돌리는 것은 이미 검은 곳을 눌렀을 때뿐이고, 그때도 한 번에 한 줄이다. 겹친 줄을 가리다 앞서 가린 이름이 드러나지 않게.
  const bandAt=(canvas,y,h)=>{const k=canvas.height/view.capture.shown,top=Math.floor(y*k),bottom=Math.ceil((y+h)*k);return {y:top/k,h:(bottom-top)/k};};
  // 손가락과 마우스: 누른 점이 검으면 그 점을 덮은 줄을 되돌리고, 아니면 그 점을 가운데에 둔 줄을 가린다.
  function hideLine(canvas,clientY){
    const c=view.capture;if(!c||c.sending)return;
    const {box,ratio,h}=lineOf(canvas),y=(clientY-box.top)*ratio,at=c.hide.findIndex(band=>y>=band.y&&y<band.y+band.h);
    if(at<0)c.hide.push(bandAt(canvas,y-h/2,h));else c.hide.splice(at,1);
    paintCapture();
  }
  // 자판: 고른 줄이 통째로 검을 때만 되돌리고, 조금이라도 보이면 마저 가린다.
  function hideRow(canvas,{y,h}){
    const hide=view.capture.hide,band=bandAt(canvas,y,h),middle=y+h/2,near=1e-6;
    let dark=y;for(const item of [...hide].sort((a,b)=>a.y-b.y))if(item.y<=dark+near)dark=Math.max(dark,item.y+item.h);
    if(dark<y+h-near)hide.push(band);
    else{const same=hide.findIndex(item=>item.y===band.y&&item.h===band.h);hide.splice(same>=0?same:hide.findIndex(item=>middle>=item.y-near&&middle<item.y+item.h+near),1);}
    paintCapture();
  }
  // 자판: 캡처에 초점을 두고 위아래 화살표로 줄을 고르고 스페이스나 Enter로 가린다(다시 누르면 되돌린다).
  // 줄은 빈틈도 겹침도 없이 이어지고, 맨 아래 줄은 남은 높이를 다 가진다. 스페이스를 누르고 있는 동안 되풀이되는 글쇠(held)는 한 번으로 친다.
  function lineKey(key,held){
    const c=view.capture,canvas=$('[data-capview]'),step={ArrowDown:1,ArrowUp:-1}[key];
    if(!canvas||!c||c.sending||!step&&(!c.line||![' ','Enter'].includes(key)))return false;
    if(step){
      const {h}=lineOf(canvas),was=c.line,next=was&&was.y+was.h,y=!was?0:step<0?Math.max(0,was.y-h):next<c.shown-1?next:was.y;
      c.line={y,h:c.shown-y<h*1.5?c.shown-y:h};paintLine();$('[data-capat]')?.scrollIntoView({block:'nearest'});
    }else if(!held)hideRow(canvas,c.line);
    return true;
  }
  function leaveCapture(){
    dropCapture();
    if(view.recap){view.phase='draft';view.open='product';render();$('[data-recap] input')?.focus();return;}
    view.phase=manual();render();manualFocus();
  }
  async function sendCapture(){
    const c=view.capture;if(!c||c.sending)return;
    // 만드는 사이에 닫았거나, 다른 캡처를 골랐거나, 이름 적기로 돌아갔으면 보내지 않는다(번호가 넘어간다).
    const turn=++shotTurn,mine=()=>!closed&&turn===shotTurn,captures=[];c.sending=true;
    try{
      for(const part of c.parts){
        const canvas=document.createElement('canvas');drawCapture(canvas,part,c.scale);
        let blob=null;for(const quality of [.86,.74,.6]){blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',quality));if(!mine())return;if(blob&&blob.size<=CAPTURE.bytes)break;}
        const data=blob&&blob.size<=CAPTURE.bytes?await base64Of(blob):'';if(!mine())return;
        if(!data)throw new Error('capture');
        captures.push({type:'image/jpeg',data});
      }
    }catch{/* 그림을 만들지 못했다(메모리 부족 같은 것). 보던 캡처는 그대로 두고 다시 누를 수 있게 한다 */if(mine()){c.sending=false;captureBad();}return;}
    // 의뢰서의 주소는 읽기가 된 뒤에 보낸 주소와 맞춘다(startRead의 land, finishRead). 막힌 주소를 버리고(「주소가 없어요」) 캡처로 읽으면 버린 주소가 접수되지 않고, 초안에서 막히면 초안이 그대로다(12-15 설계 검토).
    dropCapture();startRead(view.recap||view.failed?.url||'',{captures});
  }

  // ── 파일 ──
  // jobs: 지금 올리거나 빼는 일. 보내기와 나가기는 이것이 끝나기를 기다린다. 기다리지 않으면 아직 올라가지 않은 사진이 말없이 빠지거나, 빼기로 하신 사진이 함께 접수됐다(12-26, 12-27 검수).
  // missed: 끝내 올리지 못한 칸('up')과 빼지 못한 파일('rm'). 다시 해서 되면 지운다. 남은 채 보내시면 한 번은 멈춰 알린다(sendAfterUploads).
  const jobs=new Set(),missed=new Map(),uploading=()=>Object.values(view.uploads).some(n=>n>0);
  const track=job=>{jobs.add(job);void job.finally(()=>jobs.delete(job));};
  const uploadFiles=(slot,list)=>track(putFiles(slot,list)),removeFile=id=>track(takeOut(id));
  // 못 올린 것이 있으면 참을 돌려준다. 몇 장까지인지는 서버가 정하고, 넘치면 서버가 그렇게 말한다.
  async function putFiles(slot,list){
    const picked=[...(list||[])].slice(0,slot==='logo'?1:undefined);if(!picked.length)return false;
    view.uploads[slot]=(view.uploads[slot]||0)+picked.length;render();
    let sent=0,lost=false;
    for(const file of picked){
      try{
        const got=await backend.upload(slot,file);if(closed)return false;
        const box=a.slots[slot]||(a.slots[slot]={files:[]}),before=(box.files||[]).filter(item=>item.id!==got.id); // 그사이 서버 목록으로 이미 들어왔을 수 있다
        if(slot==='logo'){box.files=[got];render();for(const old of before)if(old.id)await dropLogo(old.id);}
        else box.files=[...before,got];
        sent++;
      }catch(error){if(sentBefore(error))return false;lost=true;toast(whyOf(error,t('올리지 못했습니다. 다시 시도해 주세요.')));}
      finally{view.uploads[slot]--;}
    }
    if(lost)missed.set(slot,'up');else missed.delete(slot);
    if(!closed){render();if(view.phase==='name')saveSoon();if(sent)say(t('올렸습니다.'));}
    return lost;
  }
  // 바꾸신 로고의 앞 파일을 서버에서 지운다. 신호가 잠깐 끊겨 지우지 못하면 세 번 더 해 본다. 남겨 두면 로고 둘이 함께 접수된다(12-26 검수).
  async function dropLogo(id){
    for(let n=1;n<5&&!closed;n++)try{await backend.remove(id);dropped.add(id);return;}catch(error){if(error?.sent)return;if(n<4)await new Promise(next=>setTimeout(next,n*700));}
  }
  // 빼지 못했으면 참을 돌려준다.
  async function takeOut(id){
    const from=Object.keys(a.slots).find(key=>(a.slots[key].files||[]).some(file=>file.id===id));
    try{await backend.remove(id);}catch(error){if(sentBefore(error))return false;missed.set(id,'rm');toast(whyOf(error,t('빼지 못했습니다. 다시 시도해 주세요.')));return true;}
    missed.delete(id);if(closed)return false;
    dropped.add(id);for(const slot of Object.values(a.slots))slot.files=(slot.files||[]).filter(file=>file.id!==id);
    render();$(`[data-up="${from}"]`)?.focus({preventScroll:true});toast(t('뺐습니다'));
    return false;
  }

  // ── 고치기, 되돌리기, 알림 ──
  function write(id,v){
    if(id==='model'){a.models=[v];a.modelChoice='';a.hair='';a.outfit='';}
    else if(id==='scene')a.scene=v;
    else if(id==='line')a.oneThing=clip(v==='custom'?view.lineCustom:lines()[v]?.t,300);
    else if(id==='len'){a.package=v;view.lenPicked=true;}
    else if(id==='sound')a.music=v;
    else if(id==='end'){a.endCard=v;if(v==='line'&&view.endDraft!=null)a.endLine=clip(view.endDraft,40);}
  }
  // 되돌리기는 바꾼 칸이 건드리는 답을 통째로 담아 둔다. 같은 「직접 쓰기」 안에서 문장만 바꿔도 알림과 되돌리기가 선다(카본 B2).
  const SNAP=['models','modelChoice','hair','outfit','scene','oneThing','package','music','endCard','endLine'];
  const snapshot=()=>Object.fromEntries(SNAP.map(key=>[key,structuredClone(a[key])]));
  function setPart(id,v,{silent=false}={}){
    if(v==null||!value[id])return;
    if(id==='line'&&v!=='custom')v=+v;
    const before=snapshot(),picked=view.lenPicked;write(id,v);
    if(JSON.stringify(snapshot())===JSON.stringify(before))return;
    undo.push({id,before,picked});
    if(!silent){const name=partLabel(id),val=labelOf(id,v);toast(t('{part}{eul} {value}{ro} 바꿨습니다',{part:name,eul:josa(name,J.eul),value:val,ro:josa(val,J.ro)}),true);}
    T=startOf({model:0,line:0,scene:2,end:3}[id]??0)+.01;
    saveSoon();
  }
  function doUndo(){if(view.sending)return;const u=undo.pop();if(!u){toast(t('되돌릴 것이 없습니다'));return;}Object.assign(a,u.before);view.lenPicked=u.picked;view.lineCustom=lineFromAnswer();saveSoon();render();toast(t('되돌렸습니다'));}
  function toast(msg,withUndo){
    warned=false;let el=layer.querySelector('.toast');if(!el){el=document.createElement('div');el.className='toast';el.setAttribute('role','status');layer.append(el);}
    el.innerHTML=`<span>${esc(msg)}</span>${withUndo?`<button data-undo>${esc(t('되돌리기'))}<kbd>Ctrl Z</kbd></button>`:''}`;
    el.classList.add('on');inSight(el);clearTimeout(toastTimer);toastTimer=setTimeout(hush,5200);
  }
  // 걷은 알림은 눈에만 안 보이고 그 자리에 남는다. 안의 「되돌리기」가 Tab에 걸려, 보내기 창에서 누른 Enter가 뒤의 초안을 바꿨다(12-26 검수).
  function hush(){warned=false;const el=layer.querySelector('.toast');if(!el)return;el.classList.remove('on');for(const button of el.querySelectorAll('button'))button.inert=true;}
  // 「직접 쓰기」에 적으신 글은 「정하기」를 누르지 않고 보내기나 다른 칸, 나가기로 넘어가셔도 그대로 정한다. 무대에는 쓴 문장이 보이는데 접수는 앞 문장으로 갔다(12-26 검수). 닫기와 Esc는 지금처럼 그만두는 것이다.
  function keepTyped(){
    takeUrl();
    if(view.open==='line'&&view.pick==='custom'&&view.lineCustom.trim())setPart('line','custom');
    else if(view.open==='end'&&view.pick==='line'&&view.endDraft?.trim())setPart('end','line');
  }
  // 제품 칸에 적고 계신 주소(다른 때는 null). 답의 주소는 그 칸을 떠나실 때 옮기고(takeUrl), 그 앞에 쪽이 닫혀도 남게 저장에는 적으시는 대로 싣는다(keeping). 꼴이 틀린 주소면 앞 주소 그대로다.
  // 쪽을 읽어 만든 초안이면 다시 읽을 때만 바꾼다. 주소만 바꾸면 서버가 그 쪽의 사진을 버린다.
  const urlNow=()=>view.phase!=='draft'||view.open!=='product'||view.reUrl==null||read?.ok||Object.values(a.slots).some(slot=>slot?.files?.some(file=>file.source==='page'))?null:view.reUrl.trim()?startUrlOf(view.reUrl)||a.pageUrl||'':'';
  function takeUrl(){const url=urlNow();if(url!=null&&url!==(a.pageUrl||'')){a.pageUrl=url;saveSoon();}}
  // 주소를 고치셨는데 「다시 읽기」나 「읽어 오기」는 누르지 않으신 주소. 어느 길로든 그 칸을 떠나실 때(「맞습니다」, 「초안으로 돌아가기」, 휴대폰 뒤로, 다른 칸, 보내기) 그 주소로 다시 읽는다. 같은 칸의 이름과 특징도 적는 대로 담긴다. 그냥 두면 고치신 주소가 말없이 버려지고 앞 주소로 접수된다(12-26 검수). 캡처가 있어야 하는 쇼핑몰은 안내를 한 번 세우고, 그래도 넘어가시면 앞 주소 그대로다(쪽을 읽지 않은 초안은 적으신 주소가 남는다, takeUrl). 이름이나 한 장으로 만든 초안도 같다(12-27 검수).
  function fixedUrl(){const url=view.phase==='draft'&&view.open==='product'&&view.reUrl!=null?startUrlOf(view.reUrl):'';return url&&url!==startUrlOf(a.pageUrl)&&url!==view.recap?url:'';}
  function readAgain(raw){
    const url=startUrlOf(raw);if(!url){toast(t('주소를 확인해 주세요. 예) https://example.com/products/12'));$('[data-pf="url"]')?.focus();return;}
    // 늘 막는 쇼핑몰(captureFirst)은 초안에서도 읽기를 기다리지 않는다. 초안은 그대로 두고 주소 줄 바로 아래에 캡처 입구를 세운다.
    if(captureFirst(url)){view.reUrl=raw;view.recap=url;render();say(`${t('이 페이지는 바깥에서 읽는 것을 막아 두었습니다.')} ${t(CAPTURE_HOW)}`);$('[data-recap] input')?.focus();return;}
    takeUrl();view.open=null;startRead(url);
  }
  function openPart(id){
    if(view.phase!=='draft'||!parts().includes(id))return;
    if(id!==view.open){if(fixedUrl())return readAgain(view.reUrl);keepTyped();}
    // 앞 칸을 바꿨다는 알림이 새로 연 칸의 후보와 글 칸을 덮지 않게 걷는다(바꾼 값은 그 칸을 다시 열어 고치거나 Ctrl Z로 되돌린다).
    hush();
    if(!view.open)view.from={id,top:host.scrollTop,row:rowTop(id)};
    stopListen();view.sheet=false;view.open=id;view.pick=id==='product'?null:value[id]();view.reUrl=null;view.typed=null;view.recap='';view.lineCustom=lineFromAnswer();view.endDraft=id==='end'?clip(a.endLine,40):null;render();railRow(id);
    const on=$('.ch .it.on')||$$('.ch [data-close]').find(el=>el.offsetParent)||$('.ch [data-close]');on?.focus({preventScroll:false});on?.scrollIntoView?.({block:'nearest'});
  }
  function closePart(){if(fixedUrl())return readAgain(view.reUrl);takeUrl();const id=view.open;view.open=null;view.pick=null;view.recap='';view.lineCustom=lineFromAnswer();view.endDraft=null;stopListen();render();backTo(id);}
  function applyPick(){
    const id=view.open;if(!id||id==='product'){closePart();return;}
    let v=view.pick;if(id==='line'&&v!=='custom')v=+v;
    if(id==='line'&&v==='custom'&&!view.lineCustom.trim()){toast(t('넣을 문장을 적어 주세요'));$('#pq-lc')?.focus();return;}
    setPart(id,v);view.open=null;view.pick=null;view.lineCustom=lineFromAnswer();view.endDraft=null;stopListen();render();backTo(id);
  }
  function previewPick(v){
    if(view.open==='sound')stopListen();
    view.pick=view.open==='line'&&v!=='custom'?+v:v;
    const stage=$('.ch-stage');if(stage)stage.innerHTML=stageFor(view.open,view.pick);
    $$('.ch .it').forEach(el=>{const on=el.dataset.pick===String(v);el.classList.toggle('on',on);el.setAttribute('aria-selected',on);});
    const apply=$('.ch [data-apply]');if(apply&&view.open==='model'){const name=mName(view.pick);apply.textContent=t('{name}{ro} 정하기',{name,ro:josa(name,J.ro)});}
    if(view.open==='line'&&v==='custom')$('#pq-lc')?.focus();
  }
  // 갈래가 바뀌면 그 갈래의 기본이던 칸만 따라 바꾼다.
  function moveKind(next){
    const before=group();a.kind=next;const g=group();if(g.id===before.id)return;
    followLength(before,g);
    if(a.channels?.length===1&&a.channels[0]===before.channel)a.channels=[g.channel];
    if(!a.action||a.action===ACTION_OF[before.id])a.action=ACTION_OF[g.id];
  }
  function setKind(next){if(!KINDS.some(item=>item.id===next)||a.kind===next)return;moveKind(next);saveSoon();render();}
  const firstEmpty=()=>{const m=missing();return m[0]==='name'?'#pq-nm':m[0]==='contact'?'#pq-ct':m[0]==='rights'?'#pq-rt':m[0]==='consent'?'#pq-ok':'.sh-send';};
  // 화면 자판이 뜨는 기기에서는 빈칸 대신 제목이 초점을 받는다(12-26). 창이 열리자마자 자판이 아래 절반을 덮으면, 무엇을 보내는지 읽기도 전에 적을 칸과 보내기 단추가 사라진다.
  // 다 채운 뒤에도 제목이다. 보내기 단추에 초점을 두면 창을 연 Enter가 이어져, 무엇을 보내는지 보시기 전에 나간다.
  function openSheet(){if(fixedUrl())return readAgain(view.reUrl);keepTyped();if(view.open){view.open=null;view.pick=null;view.recap='';stopListen();}hush();view.sheet=true;view.miss=view.waiting=false;view.contactBad=false;if(!view.unsure)view.sendError='';render();
    const blank=missing().length&&!keysRise($('#pq-nm'))?$(firstEmpty()):null;
    if(blank)writeIn(blank,{show:blank.closest?.('.fld,.ck')||blank,block:'nearest'});else $('[data-sheet-title]')?.focus({preventScroll:true}); // 낮은 창에서는 첫 빈칸이 창 아래에 있을 수 있다(12-26 검수)
  }
  function closeSheet(){if(view.sending)return;view.sheet=view.waiting=false;view.miss=false;render();seen('.rail .send','.rail-m .send')?.focus({preventScroll:true});}
  function refreshNeed(){
    if(!view.miss)return;const ms=missing();
    $('#pq-nm')?.closest('.fld')?.classList.toggle('miss',ms.includes('name'));
    $('#pq-ct')?.closest('.fld')?.classList.toggle('miss',ms.includes('contact')||view.contactBad);
    $('#pq-rt')?.closest('.ck')?.classList.toggle('miss',ms.includes('rights'));
    $('#pq-ok')?.closest('.ck')?.classList.toggle('miss',ms.includes('consent'));
  }
  // 연락받을 곳도 성함처럼 적는 대로 담는다(12-25: 새로 고치면 이 칸만 비었다). 글자가 섞였으면 메일 칸, 아니면 번호 칸이고, 꼴이 맞는지는 보낼 때 본다.
  function keepContact(value){const v=value.trim().replace(/\s+/g,' '),mail=/[^\d\s+().-]/.test(v);a.email=mail?v.slice(0,254):'';a.phone=mail?'':v.slice(0,30);}
  // 보냈는데 답도, 받았는지 묻는 답도 돌아오지 않은 때(view.unsure). 서버가 이미 받았으면 그 뒤에 고친 것은 닿지 않으니, 받았다고 하면 처음 보낸 값(first)으로 되돌려 말한다.
  const held=()=>view.sending||view.unsure===true;
  const SENT_KEYS=[...SNAP,'name','kind','facts','audience','contactName','email','phone','company','avoidNote','sheet'];
  async function trySend(){
    if(view.sending||view.waiting)return;
    const contact=tidyContact(view.contact),kind=contactKind(contact),ms=missing();
    view.contactBad=!!contact&&!kind;
    if(ms.length||view.contactBad){
      view.miss=true;view.sendError='';render();const el=$(firstEmpty()==='.sh-send'?'#pq-ct':firstEmpty());writeIn(el,{show:el,smooth:true});
      toast(ms.length?t('{list}만 채우면 보낼 수 있습니다',{list:ms.map(item=>t(MISS_LABEL[item])).join(', ')}):t('메일 주소나 휴대폰 번호를 적어 주세요'));return;
    }
    a.contactName=clip(a.contactName,80);
    view.contact=contact;keepContact(contact);
    if(offeredLocales().length>1&&!a.contactLocale)a.contactLocale=locale();
    settle();
    if(jobs.size||missed.size)return sendAfterUploads();
    view.first||={answers:Object.fromEntries(SENT_KEYS.map(key=>[key,structuredClone(a[key])])),contact};
    view.sending=true;view.sendError='';render();
    clearTimeout(saveTimer);saveTimer=0;if(saving)await saving.catch(()=>{});
    try{done(await backend.submit(a));}
    catch(error){
      if(error?.fresh&&!closed){view.sending=view.unsure=false;view.first=null;await matchPage(error.fresh);return;} // 보내지 않았다. 바뀐 사진부터 보여 드린다
      // 응답이 끊긴 실패는 서버가 이미 받았는지 먼저 본다(지금 의뢰서 GB2와 같다). 받았으면 같은 보내기를 한 번 더 해 접수증을 받는다.
      const state=error?.unsure?'':(!error?.status||error.status===409||error.status>=500)&&backend.sentState?await backend.sentState():'draft'; // unsure: 다른 창에서 보내셨는지 확인하지 못했다. 저장하면 새 초안이 생겨 다음 보내기에 또 접수된다. 5xx: 서버는 받았는데 앞의 중계가 끊었을 수 있다
      if(state==='sent')try{done(await backend.submit(a));return;}catch{}
      if(closed)return;
      view.unsure=state!=='draft';if(!view.unsure)view.first=null;
      view.sending=false;view.sendError=whyOf(error,t('보내지 못했습니다. 다시 시도해 주세요.'));render();
      toSubmit();
      if(!view.unsure)saveSoon(); // 보내느라 거둔 저장을 다시 건다. 이대로 닫으셔도 방금 고친 연락처가 남는다
    }
  }
  // 못 보낸 까닭은 단추 바로 위에 선다. 낮은 화면에서도 까닭과 단추가 함께 보이게 끝까지 내리고, 자판으로 보낸 분은 그 단추에서 바로 다시 보낸다.
  function toSubmit(){const sheet=$('.sh-in');if(sheet)sheet.scrollTop=sheet.scrollHeight;$('[data-submit]')?.focus({preventScroll:true});}
  // 사진이 올라가거나 빠지는 중에 누르셨으면 끝난 뒤에 이어서 보낸다. 그사이 창을 닫으시면 그만두고, 못 올리거나 못 뺀 것이 있으면(앞서 실패한 것도, 12-27 검수) 보내지 않고 그것부터 알린다. 한 번 더 누르시면 지금 있는 것으로 보낸다.
  async function sendAfterUploads(){
    view.waiting=true;view.sendError='';render();
    await Promise.all(jobs);const on=view.waiting&&view.sheet;
    if(closed||view.sent||!on)return;
    view.waiting=false;if(!missed.size)return trySend();
    view.sendError=[...missed.values()].includes('up')?t('올리지 못한 파일이 있습니다. 한 번 더 누르면 그 파일 없이 보냅니다.'):t('빼지 못한 파일이 있습니다. 한 번 더 누르면 그 파일까지 함께 보냅니다.');
    missed.clear();render();toSubmit();
  }
  function done(receipt){
    if(closed)return;
    const got=receipt?.answers; // 다른 창에서 보내신 의뢰서(request-backend.mjs)
    if(got){Object.assign(a,got);view.contact=a.email||a.phone||'';view.lineCustom=lineFromAnswer();}
    else if(receipt?.duplicate&&view.first){Object.assign(a,view.first.answers);view.contact=view.first.contact;}
    view.first=null;view.unsure=false;view.sent=receipt||{};view.sending=false;view.sheet=false;view.playing=false;view.save='saved';stopListen();
    clearTimeout(toastTimer);layer.querySelector('.toast')?.remove();
    rememberSent(a.name,receipt?.at);render();say(t('보냈습니다.'));$('[data-room]')?.focus({preventScroll:true});
  }
  // 받았는지 모르는 채 나가실 때(view.unsure): 벌써 받았으면 접수증을 보여 드리고, 아직이면 고치신 것을 저장한다.
  async function settleSent(){
    if(await backend.sentState?.()==='sent')try{done(await backend.submit(a));return true;}catch{return false;}
    try{await backend.save(a,'draft');return true;}catch(error){return sentBefore(error);}
  }
  // 마지막에 고치신 것을 저장하지 못했으면 한 번은 붙잡는다(12-26 검수). 연결이 끊긴 채 나가시면 방금 고치신 것이 말없이 사라졌다. 알림이 떠 있는 동안 한 번 더 누르시면 그대로 나간다.
  // warned: 그 알림이 지금 떠 있나. 알림이 걷히거나(toast, hush) 그 뒤에 또 고치시면(saveSoon) 거짓이 되어 다시 붙잡는다.
  async function leave(){
    if(view.sent)return toRoom();
    view.reading?.ctrl?.abort();
    if(warned){onExit?.();return;}
    if(view.sending){toast(t('보내는 중'));warned=true;return;} // 답을 기다렸다가 접수증을 보신다. 그냥 닫으면 받은 의뢰를 쓰던 것으로 알고 또 보내시게 된다(12-26 검수)
    keepTyped();
    let slow=0,cut=0;const kept=await Promise.race([Promise.all([view.unsure?settleSent():flush(),...jobs]).then(([ok,...lost])=>ok&&!lost.some(Boolean)),new Promise(next=>{slow=setTimeout(()=>{if(!closed)toast(t('저장하는 중'));},600);cut=setTimeout(next,6000,false);})]);
    clearTimeout(slow);clearTimeout(cut);if(closed||view.sent)return;
    if(kept){onExit?.();return;}
    toast(t('마지막에 고친 내용을 저장하지 못했습니다. 한 번 더 누르면 저장하지 않고 나갑니다.'));warned=true;
  }

  // ── 소리: 창고 곡 20초 ──
  let sndRaf=0;
  function stopListen(){snd.pause();$$('[data-listen]').forEach(el=>el.classList.remove('on'));cancelAnimationFrame(sndRaf);}
  function listen(src,btn){
    if(!snd.paused&&snd.dataset.src===src){stopListen();return;}
    stopListen();snd.src=src;snd.dataset.src=src;snd.currentTime=0;snd.play().catch(error=>{if(snd.dataset.src!==src||error?.name==='AbortError')return;stopListen();toast(t('이 브라우저에서는 소리를 틀 수 없습니다'));});btn?.classList.add('on');
    const loop=()=>{const bar=$('.ch-sound .prog i');if(bar&&snd.duration)bar.style.width=(snd.currentTime/snd.duration*100)+'%';if(!snd.paused)sndRaf=requestAnimationFrame(loop);};loop();
  }
  snd.addEventListener('ended',stopListen);

  // ── 손과 키 ──
  // 라디오는 화살표로 옮겨 다닐 때도 바뀐다. 마우스나 손가락으로 누른 것만 따로 안다(「직접 적기」를 누르면 바로 적게).
  let touched=0;host.addEventListener('pointerdown',event=>{touched=event.timeStamp;});
  function closeCtx(){layer.querySelector('.ctx')?.remove();}
  function openCtx(x,y,id){
    closeCtx();const menu=document.createElement('div');menu.className='ctx';menu.setAttribute('role','menu');
    menu.innerHTML=`<button data-open="${id}" role="menuitem">${esc(id==='product'?(read?.ok?t('읽어 온 것 보기'):t('적어 주신 것 보기')):t('바꾸기'))}<span>${parts().indexOf(id)+1}</span></button>${changed(id)?`<button data-reset="${id}" role="menuitem">${esc(t('추천으로 되돌리기'))}<span></span></button>`:''}<button data-why="${id}" role="menuitem">${esc(t('왜 이렇게 골랐나요'))}<span></span></button>`;
    layer.append(menu);const w=menu.offsetWidth,h=menu.offsetHeight;menu.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';menu.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';menu.querySelector('button').focus();
  }
  function closeHelp(){layer.querySelector('.help')?.remove();trail?.soon();}
  function openHelp(){
    if(layer.querySelector('.help'))return;const box=document.createElement('div');box.className='help';
    const rows=[[`1 ~ ${parts().length}`,t('그 칸 바꾸기')],[t('위, 아래'),t('후보 옮기기')],['Enter',t('정하기')],['Esc',t('닫기')],['Space',t('초안 멈추기와 재생')],['Ctrl Z',t('방금 바꾼 것 되돌리기')],[t('오른쪽 클릭'),t('칸마다 되돌리기와 까닭 보기')]];
    box.innerHTML=`<div class="help-in" role="dialog" aria-label="${esc(t('단축키'))}"><h2>${esc(t('단축키'))}</h2><dl>${rows.map(([key,val])=>`<dt>${esc(key)}</dt><dd>${esc(val)}</dd>`).join('')}</dl><button data-closehelp>${esc(t('닫기'))}</button></div>`;
    layer.append(box);box.querySelector('button').focus();trail?.soon();
  }
  host.addEventListener('click',event=>{
    const el=event.target.closest('[data-undo],[data-listen],[data-pick],[data-apply],[data-close],[data-open],[data-cut],[data-play],[data-send],[data-submit],[data-unsheet],[data-jump],[data-opencur],[data-reset],[data-why],[data-closehelp],[data-room],[data-exit],[data-noaddr],[data-toask],[data-stopread],[data-reread],[data-rm],[data-capview],[data-capgo],[data-capback],[data-reshop],[data-shopback],[data-paper]');
    closeCtx();
    if(!el){if(event.target.classList?.contains('help'))closeHelp();if(event.target.classList?.contains('sheet'))closeSheet();return;}
    const d=el.dataset;
    if(d.exit!==undefined){event.preventDefault();leave();return;}
    if(d.closehelp!==undefined)return closeHelp();
    if(d.listen!==undefined){event.stopPropagation();listen(d.listen,el);return;}
    if(d.undo!==undefined)return doUndo();
    if(d.room!==undefined){void toRoom();return;}
    if(d.noaddr!==undefined){view.failed=null;view.askError='';view.phase=manual();render();manualFocus();saveSoon();return;}
    if(d.reshop!==undefined)return openShop();
    if(d.shopback!==undefined)return shopBack();
    if(d.paper!==undefined){view.paperOpen=!view.paperOpen;paintPaper('[data-paper]');return;}
    if(d.toask!==undefined){view.failed=null;view.askError='';view.nameMiss=false;view.phase='ask';render();$('#pq-url')?.focus();return;}
    if(d.stopread!==undefined){if(view.reading){view.reading.stopped=true;view.reading.ctrl.abort();}return;}
    if(d.reread!==undefined)return readAgain(String(view.reUrl??a.pageUrl??'').trim());
    if(d.rm!==undefined)return removeFile(d.rm);
    if(d.capview!==undefined)return hideLine(el,event.clientY);
    if(d.capgo!==undefined)return sendCapture();
    if(d.capback!==undefined)return leaveCapture();
    if(d.opencur!==undefined)return openPart(cutPart(Math.max(0,curCut)));
    if(d.jump!==undefined){$('.m-rows')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
    if(d.pick!==undefined){lastPick={el,at:event.timeStamp};return previewPick(d.pick);}
    if(d.apply!==undefined)return applyPick();
    if(d.close!==undefined)return closePart();
    if(d.reset!==undefined){setPart(d.reset,rec()[d.reset]);if(d.reset==='len')view.lenPicked=false;render();return;}
    if(d.why!==undefined){toast(part(d.why).why);return;}
    if(d.open!==undefined)return openPart(d.open);
    if(d.cut!==undefined){T=startOf(+d.cut)+.01;view.playing=false;sync(true);playUI();if(el.tagName==='FIGURE'&&matchMedia('(max-width:760px),(max-width:1179px) and (orientation:portrait)').matches)$('.lead')?.scrollIntoView({behavior:'smooth',block:'center'});return;}
    if(d.play!==undefined){view.playing=!view.playing;playUI();return;}
    if(d.send!==undefined)return openSheet();
    if(d.submit!==undefined)return trySend();
    if(d.unsheet!==undefined)return closeSheet();
  });
  // 같은 후보를 마우스로 두 번 누르면 바로 정한다. 손가락으로 두 곳을 잇달아 누른 것은 정하지 않는다.
  // 신호가 약해 못 받은 그림은 깨진 표시 대신 바탕만 둔다. 세 번까지 혼자 다시 받고, 끊겼던 연결이 돌아오면 그때 또 받는다(12-26).
  const getAgain=img=>{if(!closed&&img.isConnected)img.src=img.src;};
  const onPicture=event=>{const img=event.target;if(img?.localName!=='img')return;const lost=event.type==='error';img.classList.toggle('lost',lost);if(lost&&(img.tries=(img.tries||0)+1)<4)setTimeout(getAgain,img.tries*3000,img);};
  const onBackOnline=()=>{for(const img of $$('img.lost')){img.tries=0;getAgain(img);}};
  host.addEventListener('error',onPicture,true);host.addEventListener('load',onPicture,true);addEventListener('online',onBackOnline);
  host.addEventListener('dblclick',event=>{const el=event.target.closest('.ch [data-pick]');if(!view.open||!el||matchMedia('(pointer:coarse)').matches)return;if(lastPick&&lastPick.el===el)applyPick();});
  host.addEventListener('submit',event=>{event.preventDefault();if(event.target.matches('[data-ask]'))submitAsk();else if(event.target.matches('[data-name]'))submitName();else if(event.target.matches('[data-shop]'))submitShop();else if(event.target.matches('[data-sentmail]'))void leaveMail();});
  host.addEventListener('input',event=>{
    const el=event.target,id=el.id,pf=el.dataset?.pf;
    if(held()&&['pq-audience','pq-nm','pq-ct'].includes(id))return;
    if(id==='pq-mail'){view.mailText=el.value;return;}
    if(id==='pq-url'){view.url=el.value;if(view.askError){view.askError='';$('.ask-err')?.remove();}}
    else if(id==='pq-pn'){view.nameDraft.name=el.value;saveSoon();if(view.nameMiss&&el.value.trim()){view.nameMiss=false;el.closest('.fld')?.classList.remove('miss');}}
    else if(id==='pq-pnote'){view.nameDraft.note=el.value;saveSoon();}
    else if(id==='pq-own'){view.shop.own=el.value;if(view.nameMiss&&el.value.trim()){view.nameMiss=false;view.askError='';el.closest('.fld')?.classList.remove('miss');$('.ask-err')?.remove();}paintPicked();}
    else if(id==='pq-audience'){a.audience=el.value;saveSoon();}
    else if(id==='pq-nm'){a.contactName=el.value;refreshNeed();saveSoon();}
    else if(id==='pq-ct'){view.contact=el.value;keepContact(el.value);saveSoon();if(view.contactBad&&contactKind(tidyContact(el.value))){view.contactBad=false;el.parentElement.querySelector('.bad')?.remove();}refreshNeed();}
    else if(id==='pq-lc'){
      view.lineCustom=el.value;
      if(view.open==='line'){view.pick='custom';const stage=$('.ch-stage');if(stage)stage.innerHTML=stageFor('line','custom');$$('.ch .it').forEach(item=>{const on=item.dataset.pick==='custom';item.classList.toggle('on',on);item.setAttribute('aria-selected',on);});}
    }
    else if(id==='pq-el'){
      view.endDraft=clip(el.value,40);
      if(view.open==='end'){view.pick='line';const stage=$('.ch-stage');if(stage)stage.innerHTML=stageFor('end','line');$$('.ch .it').forEach(item=>{const on=item.dataset.pick==='line';item.classList.toggle('on',on);item.setAttribute('aria-selected',on);});}
    }
    else if(pf==='name'){a.name=clip(el.value,120);hold('name',el.value,a.name);const h=$('[data-pname]');if(h)h.textContent=a.name||t('이름을 적어 주세요');saveSoon();}
    else if(pf==='company'){a.company=clip(el.value,100);hold('company',el.value,a.company);saveSoon();}
    else if(pf==='shopname'){a.name=a.company=clip(el.value,100);hold('name',el.value,a.name);const h=$('[data-pname]');if(h)h.textContent=a.name||t('이름을 적어 주세요');saveSoon();}
    else if(pf==='feat'){
      const boxes=$$('[data-pf="feat"]'),facts=()=>boxes.map(item=>clip(item.value,Math.max(FEAT_MAX,item.maxLength||0))).filter(Boolean).join('\n'),over=facts().length-FACTS_MAX;
      if(over>0){const typed=el.value.trimEnd();el.value=cutAt(typed,Math.max(0,typed.length-over));} // 서버는 300자까지 받는다. 넘으면 저장이 통째로 막히니 지금 적는 줄의 끝을 줄인다
      a.facts=facts();hold('feats',boxes.map(item=>item.value),a.facts);saveSoon();
    }
    // 쪽을 읽어 만든 초안이 아니면 적으신 주소를 저장에 바로 싣는다(urlNow). 「읽어 오기」를 누르지 않거나 읽히지 않는 쪽이면 주소가 말없이 사라졌다(12-26 검수).
    else if(pf==='url'){view.reUrl=el.value;if(urlNow()!=null)saveSoon();}
  });
  host.addEventListener('change',event=>{
    const el=event.target;
    if(held()&&['pq-rt','pq-ok','pq-paper'].includes(el.id))return;
    if(el.name==='pq-shop')pickShop(el.value,event.timeStamp-touched<1000);
    else if(el.id==='pq-paper')togglePaper(el.checked);
    else if(el.id==='pq-rt'){a.rights=el.checked;refreshNeed();saveSoon();}
    else if(el.id==='pq-ok'){a.consent=el.checked;refreshNeed();saveSoon();}
    else if(el.dataset?.pf==='kind')setKind(el.value);
    else if(el.dataset?.up){const slot=el.dataset.up;uploadFiles(slot,el.files);el.value='';}
    else if(el.dataset?.capture!==undefined&&el.type==='file'){const file=el.files?.[0];el.value='';pickCapture(file);}
  });
  host.addEventListener('contextmenu',event=>{const el=event.target.closest('.row[data-open]');if(!el)return;event.preventDefault();openCtx(event.clientX,event.clientY,el.dataset.open);});
  // 컴퓨터에서는 캡처한 그림을 바로 붙여 넣는다. 글이 함께 든 붙여 넣기(엑셀 칸 같은 것)는 글 칸의 일이라 건드리지 않는다.
  function onPaste(event){
    if(closed||!['ask','name','capture'].includes(view.phase)&&!(view.phase==='shop'&&!view.shop.back)&&!(view.phase==='draft'&&view.open==='product'&&view.recap))return;
    const data=event.clipboardData,file=[...(data?.files||[])].find(item=>item.type.startsWith('image/'));
    if(!file||[...data.types].includes('text/plain'))return;
    event.preventDefault();pickCapture(file);
  }
  document.addEventListener('paste',onPaste);
  function onKey(event){
    if(closed)return;
    const active=document.activeElement,typing=/^(INPUT|TEXTAREA|SELECT)$/.test(active?.tagName)&&active.type!=='checkbox';
    if(event.key==='Escape'){
      if(layer.querySelector('.help')){closeHelp();return;}
      if(layer.querySelector('.ctx')){closeCtx();return;}
      if(view.sheet){closeSheet();return;}
      if(view.open){closePart();return;}
      if(view.phase==='capture'){leaveCapture();return;}
      if(view.phase==='shop'&&view.shop.back){shopBack();return;}
      if(typing)active.blur();return;
    }
    if(view.phase==='capture'&&active?.dataset?.keep==='shot'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&lineKey(event.key,event.repeat)){event.preventDefault();return;}
    if(view.phase!=='draft'||view.sent)return;
    if(view.sheet){if(event.key==='Enter'&&typing&&!event.isComposing){event.preventDefault();trySend();}return;}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&!typing){event.preventDefault();doUndo();return;}
    if(view.open&&view.open!=='product'){
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        if(typing)return;event.preventDefault();const items=$$('.ch .it');if(!items.length)return;let i=items.findIndex(item=>item.classList.contains('on'));
        i=Math.max(0,Math.min(items.length-1,i+(event.key==='ArrowDown'?1:-1)));previewPick(items[i].dataset.pick);items[i].focus();items[i].scrollIntoView?.({block:'nearest'});return;
      }
      // Enter는 후보와 직접 쓰는 칸에서만 정한다. 닫기, 들어 보기, 되돌리기 같은 다른 단추는 제 일을 한다(카본 B1).
      if(event.key==='Enter'&&!event.isComposing){
        const it=active?.closest?.('.ch .it');
        if(it||!active||active===document.body||active.matches?.('#pq-lc,#pq-el')){event.preventDefault();if(it&&String(view.pick)!==it.dataset.pick)previewPick(it.dataset.pick);applyPick();return;}
      }
    }
    if(event.key==='Enter'&&!event.isComposing&&active?.matches?.('[data-pf="url"]')){event.preventDefault();readAgain(String(view.reUrl??a.pageUrl??'').trim());return;} // 주소를 적고 Enter를 누르시면 「다시 읽기」와 같다
    if(typing)return;
    if(event.key==='?'){event.preventDefault();openHelp();return;}
    if(/^[1-9]$/.test(event.key)&&+event.key<=parts().length&&!event.ctrlKey&&!event.altKey&&!event.metaKey){event.preventDefault();openPart(parts()[+event.key-1]);return;}
    if((event.key==='Enter'||event.key===' ')&&active?.classList?.contains('row')&&active.dataset.open){event.preventDefault();openPart(active.dataset.open);return;}
    if(event.key===' '&&!view.open&&!active?.closest?.('button,a,label')){event.preventDefault();view.playing=!view.playing;playUI();return;}
  }
  document.addEventListener('keydown',onKey);
  const onHide=()=>{if(document.hidden&&saveTimer)void writeNow();};document.addEventListener('visibilitychange',onHide); // 다른 앱으로 넘어가면 휴대폰이 이 쪽을 비우기도 한다. 걸어 둔 저장을 그 앞에 마친다
  // 휴대폰 뒤로 가기: 열린 도움말과 고르기와 확인 창을 먼저 닫고, 적던 화면에서는 앞 물음으로 간다. 다 닫혀 있으면 저장을 마친 뒤 첫 화면으로 간다.
  // 겹의 수: 주소를 묻는 화면과 초안이 바닥(0)이고, 이름 적기가 한 겹, 캡처 보기가 두 겹이다. 읽는 중은 멈추면 이름 적기로 가므로 두 겹, 만들던 초안에서 다시 읽는 중이면 초안으로 돌아가므로 한 겹이다. 기록을 넣고 빼는 일은 back-steps.mjs가 한다.
  // 가게 한 장으로 왔으면 고르는 화면이 바닥이라 주소 칸과 캡처 보기와 읽는 중이 한 겹이다. 초안에서 다시 고르러 왔으면(back) 고르는 화면이 초안 위의 한 겹이고, 거기서 읽는 중은 두 겹이다.
  const helpOn=()=>!!layer.querySelector?.('.help');
  const layers=()=>{const shop=view.shop,again=shop?.back?1:0;return {shop:again,ask:shop?1:0,name:shop?2:1,reading:shop?1+again:view.reading?.fromDraft?1:2,capture:shop&&!view.recap?1:2}[view.phase]??(view.sheet||view.open?1:0);};
  trail=backSteps({
    depth:()=>view.sent?0:layers()+(helpOn()?1:0),
    close(){
      if(helpOn())return closeHelp();
      if(view.phase==='reading'){if(view.reading){view.reading.stopped=true;view.reading.ctrl.abort();}return;}
      if(view.phase==='capture')return leaveCapture();
      if(view.phase==='name'){view.failed=null;view.askError='';view.nameMiss=false;view.phase='ask';render();return;}
      if(view.phase==='shop')return shopBack();
      if(view.phase==='ask'){view.askError='';view.phase='shop';render();return;}
      if(view.sheet)return closeSheet(); // 보내는 동안에는 닫히지 않는다
      if(view.open)closePart();
    },
    leave});
  const onLocale=()=>{if(!closed)render();};
  addEventListener(LOCALE_EVENT,onLocale);

  // 읽기는 서버에서 끝났는데 답을 저장하기 전에 창이 닫혔거나 연결이 끊긴 초안이다. 사진만 있고 이름과 주소가 비니, 읽은 내용으로 빈칸을 채워 연다(12-26 검수).
  const unfilled=view.phase==='draft'&&!!read?.name&&backend.step!=='draft'&&!a.name;if(unfilled){a.pageUrl||=read.url||'';applyRead(read,null);}
  if(view.phase==='draft'&&(settle()||unfilled))saveSoon();
  render();
  // 쓰던 초안이 있으면 모델 칸만 바꾸고, 알림에 되돌리기를 함께 세운다.
  if(view.phase==='draft'&&castIn&&value.model()!==castIn){setPart('model',castIn);render();}
  // 12-16 첫 화면의 주소 칸으로 들어왔으면 묻는 화면을 건너 바로 그 주소를 읽고, 「주소가 없어요」로 들어왔으면 이름 적기부터 연다. 쓰던 초안이 있으면(묻는 화면이 아니면) 그대로 둔다.
  if(['ask','shop'].includes(view.phase)){const first=startUrlOf(backend.startUrl||'');if(first){view.url=String(backend.startUrl).trim();if(captureFirst(first))toCaptureFirst(first);else startRead(first);}else if(backend.startNoUrl&&view.phase==='ask'){view.phase='name';render();toNameField();}}
  // 쓰던 초안에 한 장을 들고 왔으면 빈칸만 채운 것을(고쳐 온 한 장이면 바뀐 내용을 넣은 것을) 알리고, 함께 보낼 한 장까지 저장해 둔다. 읽지 못한 한 장은 그 말만 하고 평소 의뢰서로 잇는다.
  if(sheetIn&&view.phase==='draft'){if(renewed)toast(t('바뀐 한 장 내용을 넣었습니다. 직접 고치신 글은 그대로 두었습니다.'));else if(sheetFilled)toast(t('쓰시던 글은 그대로 두고 빈칸만 한 장 내용으로 채웠습니다.'));if(sheetFilled||JSON.stringify(sheetWas)!==JSON.stringify(sheetIn))saveSoon();}
  if(backend.sheetBad)toast(t('우리 가게 한 장을 읽지 못했지만, 의뢰서는 여기서 바로 적을 수 있습니다.'));
  raf=requestAnimationFrame(tick);
  return {answers:a,
    unmount(){
      closed=true;cancelAnimationFrame(raf);cancelAnimationFrame(sndRaf);clearInterval(readTimer);clearTimeout(toastTimer);
      view.reading?.ctrl?.abort();snd.pause();dropCapture();
      document.removeEventListener('keydown',onKey);document.removeEventListener('visibilitychange',onHide);document.removeEventListener('paste',onPaste);trail.stop();removeEventListener(LOCALE_EVENT,onLocale);removeEventListener('online',onBackOnline);
      if(saveTimer){clearTimeout(saveTimer);saveTimer=0;const now=keeping();if(now)backend.save(...now).catch(()=>{});}
    }};
}
