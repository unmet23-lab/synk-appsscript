import {esc,prose} from './api.mjs';
import {t,k,locale} from './i18n.mjs';
import {localeMenu,offeredLocales,LOCALE_EVENT} from './locale-menu.mjs';
import {ACTIVE_ROSTER_MODELS,IDOL_TEAMS,SOLO_MODEL_IDS,isOriginalCharacter} from './casting-catalog.mjs';
import {KINDS,PACKAGES,GROUPS,groupOf,guessGroup,isDigitalProduct,MODEL_LINES,MODEL_PICKS,ACTIONS,price,dueDay,startUrlOf,DRAFT_FILES_GONE} from './request-data.mjs';
import {seatText,rememberSent} from './request-flow.mjs';

// PULSE 새 의뢰서(12-14, 설계 docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md). 퀀텀점프 시안 B 룩북을 옮겼다.
// 주소 하나를 먼저 읽어(POST /pulse/api/request/read) 제품 · 모델 · 장면 · 한마디 · 길이 · 소리 · 끝 화면 일곱 칸을 채운 초안을 보이고,
// 손님은 틀린 칸만 바꾼다. 보낼 때는 성함 · 연락받을 곳 · 동의 둘만 묻고 기존 접수 길(/pulse/api/request/submit)로 보낸다.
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
export function fitsDraft(backend){
  if(!backend||backend.personaPick||backend.customExclusive||backend.sending)return false;
  const a=backend.answers||{};
  if(['custom','persona'].includes(a.modelChoice))return false;
  if(backend.pageRead||backend.step==='draft')return true;
  if(backend.fitApplied)return true;
  const used=!!(backend.step||a.name||Object.values(a.slots||{}).some(slot=>slot?.files?.length));
  return !used;
}

const ASSET='./assets/request/';
const ROOM=id=>`${ASSET}draft-scene-${id}.webp`;
// 장면 셋 · 소리 셋 · 끝 화면 셋(서버 pulse-requests.mjs SCENES · MUSIC · ENDS와 같은 ID). 소리 두 곡은 회사 음악 창고 곡에서 자른 20초다.
const SCENES=Object.freeze([
  {id:'gallery',name:k('콘크리트 갤러리'),sub:k('아침 빛, 차갑고 조용하게')},
  {id:'linen',name:k('창가의 하얀 침구'),sub:k('겨울 아침, 포근하게')},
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
  s60:{sc:k('60초 브랜드 필름이나 시리즈 세 편'),ms:k('60초 필름'),note:k('유튜브와 홈페이지에 오래 걸어 둘 영상입니다.'),gets:[k('60초 한 편이나 같은 모델 시리즈 세 편'),k('확정한 글 콘티와 장면 이미지')],sec:60},
  corp:{sc:k('기업 캠페인'),ms:k('기업 캠페인'),note:k('30초에서 60초 영상과 편집본, 기획서까지 함께 만듭니다.'),gets:[k('협의한 구성의 영상 파일과 기획서'),k('확정한 글 콘티와 장면 이미지')],sec:30},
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
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/,PHONE=/^[0-9+\-(). ]{7,30}$/;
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
const clip=(value,n)=>String(value??'').trim().slice(0,n);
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
const pair=(a,b)=>t('{a}, {b}',{a,b});
const contactKind=value=>EMAIL.test(value)?'email':PHONE.test(value)&&/\d{7}/.test(value.replace(/\D/g,''))?'phone':'';

export function mountDraftFlow(root,{backend,onRoom,onExit}){
  const a=backend.answers;
  if(!a.slots||typeof a.slots!=='object')a.slots={};
  let read=backend.pageRead||null;
  const lineFromAnswer=()=>{const list=(read?.lines||[]).map(item=>item?.t);return list.includes(a.oneThing)?'':a.oneThing||'';};
  const view={
    phase:read?.name||(backend.step==='draft'&&a.name)?'draft':read&&!read.ok&&read.url?'name':'ask',
    open:null,pick:null,sheet:false,sent:null,miss:false,playing:true,sending:false,sendError:'',contactBad:false,
    save:'',url:'',askError:'',reUrl:null,recap:'',contact:a.email||a.phone||'',nameMiss:false,
    failed:read&&!read.ok&&read.url&&!read.name?{url:read.url,reason:read.reason||'error'}:null,
    reading:null,capture:null,uploads:{},lineCustom:'',nameDraft:{name:a.name||'',note:backend.fitApplied?a.oneThing||'':''},
  };
  view.lineCustom=lineFromAnswer();
  // 첫 화면 출연진에서 얼굴을 누르고 들어왔으면(12-15) 그 모델로 시작한다. 읽기가 고른 추천은 이 칸을 덮지 않는다(applyRead는 빈 칸과 앞 추천만 바꾼다).
  const castIn=model(backend.castPick)?backend.castPick:'';
  if(castIn&&view.phase!=='draft'){a.models=[castIn];a.modelChoice='';}
  const castNow=()=>castIn&&a.models?.[0]===castIn?castIn:'';
  const undo=[];
  let T=0,curCut=-1,raf=0,last=0,toastTimer=0,readTimer=0,saveTimer=0,saving=null,saveAgain=false,closed=false,lastPhase='',lastPick=null;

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
  const lines=()=>(read?.lines||[]).filter(item=>item&&typeof item.t==='string'&&item.t.trim()).slice(0,3);
  const feats=()=>String(a.facts||'').split(/\n+/).map(item=>item.trim()).filter(Boolean).slice(0,4);
  const brand=()=>clip(read?.brand,60);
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
  // 읽기 답을 칸에 채운다(설계 검수 CA6): 비었거나 앞 읽기의 추천 그대로인 칸만 바꾸고, 손님이 고른 칸은 덮지 않는다.
  function recFrom(r){
    const x=r?.rec||{},kind=KINDS.some(item=>item.id===x.kind)?x.kind:'',picks=MODEL_PICKS[kind]||MODEL_PICKS.beauty;
    return {name:clip(r?.name,120),kind,facts:(r?.feats||[]).map(item=>clip(item,60)).filter(Boolean).slice(0,4).join('\n'),oneThing:clip(r?.lines?.[0]?.t,300),
      model:model(x.model)?x.model:picks[0],scene:SCENES.some(item=>item.id===x.scene)?x.scene:'',music:SOUNDS.some(item=>item.id===x.music)?x.music:'',
      end:END_KINDS.some(item=>item.id===x.end)?x.end:'',endLine:clip(x.endLine,40),action:ACTIONS.some(item=>item.id===x.action)?x.action:''};
  }
  function applyRead(next,prev){
    const now=recFrom(next),was=prev?recFrom(prev):{},take=(key,v)=>{if(!v)return;if(!a[key]||a[key]===was[key])a[key]=v;};
    const before=group().id;
    take('name',now.name);take('kind',now.kind);take('facts',now.facts);take('oneThing',now.oneThing);take('scene',now.scene);take('music',now.music);take('endLine',now.endLine);
    if(now.end&&(!a.endCard||a.endCard===was.end))a.endCard=now.end;
    const first=a.models?.[0]||'';if(!first||first===was.model&&!castNow()||!model(first)){a.models=[now.model];a.modelChoice='';}
    const g=group();
    if(!a.action||a.action===was.action||g.id!==before&&a.action===ACTION_OF[before])a.action=now.action||ACTION_OF[g.id];
    if(!g.packages.includes(a.package))a.package=g.package;
    if(!a.channels?.length||g.id!==before&&a.channels.length===1&&a.channels[0]===(GROUPS.find(item=>item.id===before)?.channel))a.channels=[g.channel];
    a.finish='custom';
  }
  function syncFiles(list){
    const slots={};for(const [key,slot]of Object.entries(a.slots||{}))slots[key]={...slot,files:[]};
    for(const file of list||[]){const slot=slots[file.slot]||(slots[file.slot]={files:[]});slot.files.push(file);}
    a.slots=slots;
  }

  // ── 네 컷 ──
  function cuts(o={}){
    const mid=o.model??value.model(),ip=isOriginalCharacter(mid),src=sceneOf(mid),pos=posOf(mid),sc=o.scene??value.scene(),pt=ptext(o.len??value.len());
    const [l1,l2]=split(lineRaw(o.line)),scale=(pt.sec||15)/15,still=!pt.sec,name=mName(mid),place=t(PLACES[mid]||'');
    const what=[
      ip?t('{name}{i} {place}에서 제품을 두 손으로 안아 듭니다.',{name,i:josa(name,J.i),place}):t('{name}{i} {place}에서 천천히 고개를 듭니다.',{name,i:josa(name,J.i),place}),
      ip?t('제품 가까이, 표정이 바뀌는 순간을 담습니다.'):t('같은 자리에서 얼굴 가까이 다가가 눈빛을 담습니다.'),
      t('{scene}에 제품만 보입니다.',{scene:t(sceneById(sc).name)}),
      still?t('{name}{i} 제품을 들고 정면을 봅니다.',{name,i:josa(name,J.i)}):t(endById(o.end??value.end()).sub)];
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
  const readWhy=()=>read?.ok?t('상세페이지에서 사진 {photos}장과 특징 {feats}개를 읽었습니다.',{photos:photos().length,feats:feats().length}):t('적어 주신 이름과 소개로 짰습니다.');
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
      case 'line':{const v=value.line();return {val:lineText(v),why:v==='custom'?t('직접 쓰신 문장을 한 글자도 바꾸지 않고 넣습니다.'):lines()[v]?.why||t('상세페이지 문장에서 골랐습니다.')};}
      case 'len':{const pt=ptext(value.len());return {val:t(pt.sc),why:t(pt.note)};}
      case 'sound':{const s=soundById(value.sound());return {val:t(s.name),why:t(s.sub)};}
      case 'end':{const e=endById(value.end());return {val:t(e.name),why:[t(e.sub),actionWhy()].filter(Boolean).join(' ')};}
    }
    return {val:'',why:''};
  }
  const labelOf=(id,v)=>id==='model'?mName(v):id==='scene'?t(sceneById(v).name):id==='line'?lineText(v):id==='len'?t(ptext(v).sc):id==='sound'?t(soundById(v).name):id==='end'?t(endById(v).name):String(v);
  function rowsHTML(cls='rows',wait=false){
    if(wait)return `<ol class="${cls} wait">${parts().map((id,i)=>{const set=id==='model'&&castNow()?mName(castNow()):'';return `<li class="row"><span class="no">0${i+1}</span><span class="tx"><span class="lb">${esc(partLabel(id))}</span><span class="val${set?' is-set':''}">${esc(set||t('초안을 만들면 채웁니다'))}</span></span><span class="rt"></span></li>`;}).join('')}</ol>`;
    return `<ol class="${cls}" role="none">${parts().map((id,i)=>{const p=part(id),label=partLabel(id);return `<li class="row${view.open===id?' is-open':''}" data-open="${id}" tabindex="0" role="button"><span class="no">0${i+1}</span><span class="tx"><span class="lb">${esc(label)}${changed(id)?`<em>${esc(t('바꿈'))}</em>`:''}</span><span class="val">${esc(p.val)}</span><span class="why">${esc(p.why)}</span></span><span class="rt"><span class="go">${esc(id==='product'?t('보기'):t('바꾸기'))}</span></span></li>`;}).join('')}</ol>`;
  }
  function missing(){const out=[];if(!clip(a.contactName,80))out.push('name');if(!view.contact.trim())out.push('contact');if(!a.rights)out.push('rights');if(!a.consent)out.push('consent');return out;}
  const MISS_LABEL={name:k('성함'),contact:k('연락받을 곳'),rights:k('권리 확인'),consent:k('내용 사용 동의')};
  function sumHTML(){const p=pkgById(value.len()),pt=ptext(p.id);return `<div class="sum"><b>${esc(price(p.price))}</b><span class="sd">${esc(dueLine(p))}</span><span class="ss">${esc(p.days?t('{what}, 수정 {count}번',{what:t(pt.sc),count:p.revisions}):t(pt.sc))}</span><span class="sm">${esc(t(pt.ms))}</span></div>`;}
  const sendBtn=()=>`<button class="send" data-send>${esc(t('보내기'))}</button>`;
  const NEXT=()=>`<p class="need">${esc(t('보내기를 누르면 연락받을 곳만 여쭙니다'))}</p>`;
  const saveText=()=>view.phase!=='draft'?'':view.save==='saving'||view.save==='pending'?t('저장하는 중'):view.save==='error'?t('저장하지 못했습니다. 잠시 뒤 다시 저장합니다'):t('방금 저장됨');
  function rail(wait=false){
    // 캡처 먼저 화면(12-17)은 이름 적기 화면과 같은 단계지만 본문이 캡처를 말하므로 옆 띠도 캡처를 말한다.
    const capFirst=view.phase==='name'&&!!view.failed?.first,byCapture=capFirst||view.phase==='capture'||view.reading?.mode==='capture',byName=!capFirst&&(view.phase==='name'||view.reading?.mode==='name');
    const pt=ptext(value.len()),title=view.phase==='draft'?pt.sec?t('{sec}초 광고 초안',{sec:pt.sec}):t('모델 사진 초안'):t('광고 초안');
    const hint=backend.seat?`<p class="hint seat">${esc(seatText(backend.seat))}</p>`:`<p class="hint">${esc(wait?byCapture?t('캡처를 읽고 칸을 모두 채운 초안을 보여 드립니다.'):byName?t('이름과 한 줄을 적으시면 같은 초안을 만듭니다.'):t('주소를 넣으면 칸을 모두 채운 초안을 보여 드립니다.'):t('고칠 곳만 누르세요. 나머지는 이대로 만듭니다.'))}</p>`;
    return `<aside class="rail"><div class="rail-top"><a class="brand" href="./" data-exit aria-label="${esc(t('SYNK PULSE 처음으로'))}"><img src="${ASSET}logo-ink.webp" alt="SYNK PULSE" width="107" height="15"></a>${localeMenu()}</div><div class="proj"><b><span class="pd">${esc(title)}</span><span class="pm">${esc(view.phase==='draft'?shortName():title)}</span></b><span class="${view.save==='error'?'err':''}" data-saved>${esc(saveText())}</span></div>${hint}${rowsHTML('rows',wait)}${wait?'':`<div class="rail-b">${sumHTML()}${sendBtn()}${NEXT()}</div>`}</aside>`;
  }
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
    const ph=photos().slice(0,3),f=feats(),lg=logo(),c=color(),own=ph.length||unseen('front').length;
    const rows=[read?.url?[t('주소'),esc(read.url)]:null,[t('이름'),esc(a.name)],read?.price?[t('값'),esc(read.price)]:null,unseen('front').length?[t('사진'),unseenHTML('front')]:null,lg?[t('로고'),`<img class="lgt" src="${esc(lg)}" alt="">`]:unseen('logo').length?[t('로고'),unseenHTML('logo')]:null,c?[t('색'),`<span class="sw"><i data-color="${c}"></i></span>`]:null,...f.map((item,i)=>[i?'':t('특징'),esc(item)])].filter(Boolean);
    return `<section class="sec"><div class="sec-h"><p class="no">${esc(read?.ok?t('읽어 온 것'):partLabel('product'))}</p><div><h2>${esc(read?.ok?t('상세페이지에서 가져온 것'):t('적어 주신 것'))}</h2><p>${esc(own?t('사진과 로고는 광고에 그대로 쓰고, 색은 자막과 끝 화면에 씁니다.'):t('사진을 올리시면 광고에 그대로 씁니다.'))}</p></div></div><div class="readout"><div></div><div class="shots">${ph.map(src=>`<img src="${esc(src)}" alt="">`).join('')}${ph.length?'':upBtn('front',t('사진 올리기'))}<ul class="spec">${rows.map(([key,val])=>`<li><b>${esc(key)}</b><span>${val}</span></li>`).join('')}</ul></div></div></section>`;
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
      case 'line':return [...lines().map((item,i)=>({v:i,n:item.t,s:item.why||'',grp:''})),{v:'custom',n:t('직접 쓰기'),s:t('쓰시는 대로 화면에 바로 보입니다.'),grp:''}];
      case 'len':return pkgList().map(p=>({v:p.id,n:t(ptext(p.id).sc),s:p.days?t('{price}, 결제하신 날부터 {days}일, 수정 {count}번',{price:price(p.price),days:p.days,count:p.revisions}):t('{price}, 기간과 수정은 협의',{price:price(p.price)}),grp:''}));
      case 'sound':return SOUNDS.map(s=>({v:s.id,n:t(s.name),s:t(s.sub),grp:''}));
      case 'end':return END_KINDS.map(e=>({v:e.id,n:t(e.name),s:t(e.sub),grp:''}));
    }
    return [];
  }
  const kindOf=id=>['model','scene','product'].includes(id)?'photo':['line','end'].includes(id)?'frame':'type';
  function tags(id,v,nowLabel){const out=[];if(String(v)===String(rec()[id]))out.push(t('추천'));if(String(v)===String(value[id]()))out.push(nowLabel);return out.map(item=>`<span>${esc(item)}</span>`).join('');}
  function stageFor(id,v){
    if(id==='model')return `<img class="ch-big ${posOf(v)}" src="${esc(sceneOf(v))}" alt=""><div class="ch-info"><p class="k">${esc(teamLabel(v))}</p><h3>${esc(mName(v))}</h3><p class="fit">${esc(modelFit(v))}</p><p class="tags">${tags(id,v,t('지금 고른 모델'))}</p></div>`;
    if(id==='scene')return `<div class="ch-fr">${frame({scene:v,cut:2})}</div><div class="ch-info"><p class="k">${esc(partLabel('scene'))}</p><h3 class="sm">${esc(t(sceneById(v).name))}</h3><p class="fit">${esc(sceneWhy(v))}</p><p class="tags">${tags(id,v,t('지금 고른 장면'))}</p></div>`;
    if(id==='line')return `<div class="ch-fr">${frame({line:v,cut:0})}</div><div class="ch-info"><p class="k">${esc(partLabel('line'))}</p><h3 class="sm">${esc(lineText(v))}</h3><p class="fit">${esc(v==='custom'?t('직접 쓰신 문장을 한 글자도 바꾸지 않고 넣습니다.'):lines()[v]?.why||t('상세페이지 문장에서 골랐습니다.'))}</p><p class="tags">${tags(id,v,t('지금 고른 문장'))}</p></div>`;
    if(id==='end'){const e=endById(v);return `<div class="ch-fr">${frame({end:v,cut:3})}</div><div class="ch-info"><p class="k">${esc(partLabel('end'))}</p><h3 class="sm">${esc(t(e.name))}</h3><p class="fit">${esc([t(e.sub),actionWhy()].filter(Boolean).join(' '))}</p><p class="tags">${tags(id,v,t('지금 고른 끝 화면'))}</p></div>`;}
    if(id==='len'){const p=pkgById(v),pt=ptext(p.id);return `<div class="ch-len"><p class="k num">${esc(pt.sec?t('{sec}초',{sec:pt.sec}):t('사진'))}</p><p class="p">${esc(price(p.price))}</p><div class="ch-info"><h3 class="sm">${esc(t(pt.sc))}</h3><p class="fit">${esc(p.days?t('{note} 결제하신 날부터 {days}일 안에 받으실 수 있고, 수정은 {count}번까지 됩니다.',{note:t(pt.note),days:p.days,count:p.revisions}):t('{note} 기간과 수정 횟수는 구성에 맞춰 함께 정합니다.',{note:t(pt.note)}))}</p></div><ul>${pt.gets.map(item=>`<li>${esc(t(item))}</li>`).join('')}</ul></div>`;}
    if(id==='sound'){const s=soundById(v);return `<div class="ch-sound"><div class="ch-info"><p class="k">${esc(partLabel('sound'))}</p><h3 class="sm">${esc(t(s.name))}</h3><p class="fit">${esc(s.src?t('{sub} SYNK가 가진 곡에서 골랐습니다.',{sub:t(s.sub)}):t(s.sub))}</p></div>${s.src?`<button class="playbtn" data-listen="${esc(s.src)}"><i></i><span>${esc(t('20초 들어 보기'))}</span></button><div class="prog"><i></i></div>`:''}</div>`;}
    return '';
  }
  function productPanel(){
    const ph=files('front').filter(file=>file.preview),lgFile=files('logo').find(file=>file.preview),lgOwn=!!files('logo').length,f=feats(),c=color(),url=view.reUrl??a.pageUrl??'';
    const stage=ph[0]?`<img class="ch-big" src="${esc(ph[0].preview)}" alt="">`:`<div class="ch-empty">${unseen('front').length?unseenHTML('front'):`<p>${esc(read?.ok?t('읽어 온 사진이 없습니다. 제품 사진을 올리시면 광고에 그대로 씁니다.'):t('사진을 올리시면 광고에 그대로 씁니다.'))}</p>`}${upBtn('front',t('사진 올리기'))}</div>`;
    const rows=[
      `<li><b>${esc(t('이름'))}</b><input data-pf="name" value="${esc(a.name)}" maxlength="120" aria-label="${esc(t('제품 이름'))}"></li>`,
      `<li><b>${esc(t('종류'))}</b><select data-pf="kind" aria-label="${esc(t('제품 종류'))}">${a.kind?'':`<option value="" selected>${esc(t('골라 주세요'))}</option>`}${KINDS.map(item=>`<option value="${item.id}"${a.kind===item.id?' selected':''}>${esc(t(item.label))}</option>`).join('')}</select></li>`,
      read?.price?`<li><b>${esc(t('값'))}</b><span>${esc(read.price)}</span></li>`:'',
      `<li><b>${esc(t('특징'))}</b><span class="feats">${[0,1,2,3].map(i=>`<input data-pf="feat" data-i="${i}" value="${esc(f[i]||'')}" maxlength="60" placeholder="${esc(i?'':t('예) 6시간 넘게 은은하게 남습니다'))}" aria-label="${esc(t('특징 {n}',{n:i+1}))}">`).join('')}</span></li>`,
      `<li><b>${esc(t('사진'))}</b><span class="ths">${ph.map(file=>`<span class="ph"><img src="${esc(file.preview)}" alt=""><button type="button" data-rm="${esc(file.id)}" aria-label="${esc(t('이 사진 빼기'))}">${esc(t('빼기'))}</button></span>`).join('')}${unseenHTML('front',t('빼기'))}${upBtn('front',t('사진 올리기'))}</span></li>`,
      `<li><b>${esc(t('로고'))}</b><span class="ths">${lgFile?`<span class="ph"><img class="lgimg" src="${esc(lgFile.preview)}" alt=""><button type="button" data-rm="${esc(lgFile.id)}" aria-label="${esc(t('로고 빼기'))}">${esc(t('빼기'))}</button></span>`:''}${unseenHTML('logo',t('빼기'))}${upBtn('logo',lgOwn?t('로고 바꾸기'):t('로고 올리기'),{multiple:false})}</span></li>`,
      c?`<li><b>${esc(t('색'))}</b><span class="sw"><i data-color="${c}"></i></span></li>`:'',
      `<li><b>${esc(t('주소'))}</b><span class="url"><input data-pf="url" value="${esc(url)}" inputmode="url" placeholder="https://" maxlength="1000" aria-label="${esc(t('상세페이지 주소'))}"><button type="button" data-reread>${esc(read?.url?t('다시 읽기'):t('읽어 오기'))}</button></span></li>`,
      view.recap?`<li><b>${esc(t('상세페이지 캡처'))}</b><span class="recap" data-recap><span>${esc(`${t('이 페이지는 바깥에서 읽는 것을 막아 두었습니다.')} ${t(CAPTURE_HOW)}`)}<span class="cap-pc"> ${esc(t(CAPTURE_PASTE))}</span></span>${captureBtn(t('캡처 올리기'),'up')}</span></li>`:'',
    ].join('');
    const heading=read?.ok?t('읽어 온 것'):t('적어 주신 것');
    return `<div class="ch" role="dialog" aria-label="${esc(heading)}"><div class="ch-top"><button data-close>${esc(t('초안으로 돌아가기'))}</button><span>Esc</span></div><div class="ch-stage" data-kind="photo">${stage}<div class="ch-info"><p class="k">${esc(partLabel('product'))}</p><h3 class="sm" data-pname>${esc(a.name||t('이름을 적어 주세요'))}</h3><p class="fit">${esc(read?.ok?t('상세페이지에서 읽은 그대로입니다. 틀린 곳은 목록에서 바로 고치시면 됩니다.'):t('적어 주신 그대로입니다. 틀린 곳은 목록에서 바로 고치시면 됩니다.'))}</p></div></div><div class="ch-list"><div class="ch-h"><h3>${esc(heading)}</h3><button data-close>${esc(t('닫기'))}</button></div><ul class="read-list pe">${rows}</ul></div><div class="ch-act"><button class="apply" data-close>${esc(t('맞습니다'))}</button><small>Esc</small></div></div>`;
  }
  function chooser(){
    const id=view.open,label=partLabel(id);
    if(id==='product')return productPanel();
    const v=view.pick??value[id](),list=candidates(id),groups=[...new Set(list.map(item=>item.grp))];
    const item=c=>{const on=String(c.v)===String(v),isRec=String(c.v)===String(rec()[id]),isNow=String(c.v)===String(value[id]());return `<button class="it${on?' on':''}${c.img?'':' noth'}" data-pick="${c.v}" role="option" aria-selected="${on}">${c.img?`<img class="ti${c.pos?' '+c.pos:''}" src="${esc(c.img)}" alt="" loading="lazy">`:''}<span><span class="n" data-n="${esc(c.n)}"><span>${esc(c.n)}</span></span><span class="s">${esc(c.s)}</span></span><span class="tg">${esc([isRec?t('추천'):'',isNow?t('지금'):''].filter(Boolean).join(', '))}</span></button>`;};
    const custom=id==='line'?`<div class="ch-custom"><input id="pq-lc" value="${esc(view.lineCustom)}" maxlength="40" placeholder="${esc(t('예) 가까이 올수록 따뜻한 향'))}" aria-label="${esc(t('한마디 직접 쓰기'))}"></div>`
      :id==='end'?`<div class="ch-custom"><input id="pq-el" value="${esc(view.endDraft??a.endLine??'')}" maxlength="40" placeholder="${esc(t('행사 문구, 예) 12월 24일까지 각인 무료'))}" aria-label="${esc(t('행사 문구 적기'))}"></div>`:'';
    const pickName=id==='model'?mName(v):'';
    return `<div class="ch${['photo','frame'].includes(kindOf(id))?' pin':''}" role="dialog" aria-label="${esc(t('{label} 고르기',{label}))}"><div class="ch-top"><button data-close>${esc(t('초안으로 돌아가기'))}</button><span>${esc(t('Esc로 닫고, 위아래 화살표로 옮깁니다'))}</span></div>
      <div class="ch-stage" data-kind="${kindOf(id)}">${stageFor(id,v)}</div>
      <div class="ch-list"><div class="ch-h"><h3>${esc(label)}</h3><button data-close>${esc(t('닫기'))}</button></div><div class="ch-opts" role="listbox" aria-label="${esc(t('{label} 후보',{label}))}">${groups.map(g=>`<div class="grp" role="group"${g?` aria-label="${esc(g)}"`:''}>${g?`<p aria-hidden="true">${esc(g)}</p>`:''}${list.filter(c=>c.grp===g).map(item).join('')}</div>`).join('')}</div>${custom}</div>
      <div class="ch-act"><button class="apply" data-apply>${esc(id==='model'?t('{name}{ro} 정하기',{name:pickName,ro:josa(pickName,J.ro)}):t('이것으로 정하기'))}</button><small>Enter</small></div></div>`;
  }

  // ── 보내기 전에 · 보냈습니다 ──
  function contactHTML(){
    const ms=view.miss?missing():[];
    return `<label class="fld"><span>${prose(t('누가 보나요? (선택)'))}</span><input id="pq-audience" maxlength="300" value="${esc(a.audience||'')}" placeholder="${esc(t('예) 운동 끝나고 목마른 20대, 출근 전 시간이 없는 직장인'))}"></label>
      <label class="fld${ms.includes('name')?' miss':''}"><span>${esc(t('성함'))}</span><input id="pq-nm" value="${esc(a.contactName||'')}" placeholder="${esc(t('예: 김하늘'))}" autocomplete="name" maxlength="80"></label>
      <label class="fld${ms.includes('contact')||view.contactBad?' miss':''}"><span>${esc(t('연락받을 곳'))}</span><input id="pq-ct" value="${esc(view.contact)}" placeholder="${esc(t('휴대폰 번호나 이메일'))}" autocomplete="email" maxlength="254">${view.contactBad?`<em class="bad">${esc(t('메일 주소나 휴대폰 번호를 적어 주세요'))}</em>`:''}</label>
      <label class="ck${ms.includes('rights')?' miss':''}"><input type="checkbox" id="pq-rt"${a.rights?' checked':''}><span>${esc(t('보내는 사진, 로고, 문구를 광고에 쓸 권리가 있습니다.'))}<small>${esc(isPhoto()?t('사진 속 사람은 모두 AI로 만듭니다. 실존 인물을 닮게 만드는 요청은 받지 않습니다.'):t('영상 속 사람과 목소리는 모두 AI로 만듭니다. 실존 인물을 닮게 만드는 요청은 받지 않습니다.'))}</small></span></label>
      <label class="ck${ms.includes('consent')?' miss':''}"><input type="checkbox" id="pq-ok"${a.consent?' checked':''}><span>${esc(t('이 내용과 연락처를 의뢰 확인과 제작에 쓰는 데 동의합니다.'))}<small>${esc(t('제작으로 이어지지 않으면 90일 뒤 지웁니다.'))}</small></span></label>`;
  }
  function sheetHTML(){
    const p=pkgById(value.len()),pt=ptext(p.id),c0=cuts()[0],what=pt.sec?t('{sec}초 광고',{sec:pt.sec}):t('모델 사진');
    return `<div class="sheet"><section class="sh-in" role="dialog" aria-modal="true" aria-label="${esc(t('보내기 전에'))}"><header class="sh-h"><h2>${esc(t('보내기 전에'))}</h2><button class="sh-x" data-unsheet>${esc(t('닫기'))}</button></header><div class="sh-sum"><span class="ci"><img class="${c0.pos}" src="${esc(c0.src)}" alt=""></span><div><b>${esc(pair(shortName(),what))}</b><span>${esc(pair(price(p.price),dueLine(p)))}</span><span>${esc(p.days?t('{what}, 수정 {count}번',{what:t(pt.sc),count:p.revisions}):t(pt.sc))}</span></div></div><p class="sh-p">${esc(pt.sec?t('담당자가 이 초안을 보고 방향 두 안과 확정 금액을 연락받을 곳으로 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.'):t('담당자가 이 초안을 보고 첫 장과 확정 금액을 연락받을 곳으로 보내 드립니다. 첫 장으로 방향을 맞춘 뒤 나머지 사진을 만들고, 결제하시기 전에는 비용이 생기지 않습니다.'))}</p><div class="sh-f">${contactHTML()}</div>${view.sendError?`<p class="sh-err" role="alert">${esc(view.sendError)}</p>`:''}<button class="sh-send" data-submit${view.sending?' disabled':''}>${esc(view.sending?t('보내는 중'):t('이대로 보내기'))}</button></section></div>`;
  }
  function sentHTML(){
    const r=view.sent||{},p=pkgById(value.len()),pt=ptext(p.id),contact=a.email||a.phone||'';
    return `<div class="sent" role="dialog" aria-label="${esc(t('보냈습니다'))}"><div class="sent-in"><p class="k">${esc(t('접수 번호 {number}',{number:r.number||''}))}</p><h2>${esc(t('보냈습니다.'))}</h2><p>${esc(pt.sec?(contact?t('담당자가 이 초안을 보고 방향 두 안과 확정 금액, 받으실 날을 {contact}{ro} 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.',{contact,ro:josa(contact,J.ro)}):t('담당자가 이 초안을 보고 방향 두 안과 확정 금액, 받으실 날을 남겨 주신 연락처로 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.')):(contact?t('담당자가 이 초안을 보고 첫 장과 확정 금액, 받으실 날을 {contact}{ro} 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.',{contact,ro:josa(contact,J.ro)}):t('담당자가 이 초안을 보고 첫 장과 확정 금액, 받으실 날을 남겨 주신 연락처로 보내 드립니다. 결제하시기 전에는 비용이 생기지 않습니다.')))}</p><button data-room>${esc(t('내 광고 방으로',null,'sent'))}</button></div><div class="sent-r"><ul>${parts().map(id=>`<li><b>${esc(partLabel(id))}</b><span>${esc(part(id).val)}</span></li>`).join('')}</ul><p class="tot"><span>${esc(pair(t(pt.sc),dueLine(p)))}</span><b>${esc(price(p.price))}</b></p></div></div>`;
  }

  // ── 주소 칸 · 읽는 중 · 이름 적기 ──
  const castLine=()=>{const id=castNow();if(!id)return '';const name=mName(id);return `<p class="ask-cast"><img class="${posOf(id)}" src="${esc(model(id).image)}" alt=""><span><b>${esc(t('모델은 {name}{ro} 시작합니다.',{name,ro:josa(name,J.ro)}))}</b><small>${esc(t('초안에서 언제든 바꾸실 수 있습니다.'))}</small></span></p>`;};
  const hostOf=url=>{try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}};
  function askHTML(){
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask"><p class="eyebrow">${esc(t('광고 의뢰'))}</p><h1 class="big-line"><span class="l1">${esc(t('상세페이지 주소를 주시면'))}</span><span class="l2">${esc(t('광고 초안부터 보여 드립니다.'))}</span></h1><p class="note">${esc(t('제품 이름과 사진, 특징을 읽어 모델과 장면, 한마디까지 채운 초안을 만듭니다. 틀린 곳만 고치시면 됩니다.'))}</p>${castLine()}<form class="ask-f" data-ask novalidate><label class="fld"><span>${esc(t('상세페이지, 스마트스토어, 홈페이지, 인스타그램 주소'))}</span><input id="pq-url" type="url" inputmode="url" autocomplete="url" placeholder="https://" maxlength="1000" value="${esc(view.url||a.pageUrl||'')}"></label>${view.askError?`<p class="ask-err" role="alert">${prose(view.askError)}</p>`:''}<div class="ask-act"><button class="go" type="submit">${esc(t('초안 만들기'))}</button><button class="lk" type="button" data-noaddr>${esc(t('주소가 없어요'))}</button></div></form></section></main>`;
  }
  const READ_STEPS={url:[k('페이지 열기'),k('사진과 이름 읽기'),k('모델과 한마디 고르기')],name:[k('적어 주신 내용 정리'),k('제품 종류 파악하기'),k('모델과 한마디 고르기')],capture:[k('캡처 받기'),k('캡처에서 제품 이름과 가격 읽기'),k('모델과 한마디 고르기')]};
  const readStep=()=>{const sec=view.reading?(Date.now()-view.reading.started)/1000:0;return sec<3?0:sec<9?1:2;};
  function readingHTML(){
    const r=view.reading||{},steps=READ_STEPS[r.mode]||READ_STEPS.url,step=readStep(),head=r.mode==='name'?clip(r.name,40):r.mode==='capture'?t('상세페이지 캡처'):hostOf(r.url);
    return `${rail(true)}<main class="canvas" data-keep="canvas"><section class="ask"><p class="eyebrow">${esc(t('읽는 중'))}</p><h1 class="big-line"><span class="l1">${esc(head)}</span><span class="l2">${esc(r.mode==='name'?t('초안을 짜고 있습니다.'):t('읽고 있습니다.'))}</span></h1><ol class="rd">${steps.map((label,i)=>`<li class="${i<step?'done':i===step?'on':''}" data-rd="${i}"><span class="no">0${i+1}</span><span>${esc(t(label))}</span><span class="st">${esc(i<step?t('끝'):i===step?t('하는 중'):'')}</span></li>`).join('')}</ol><div class="rd-bar"><i data-rdbar></i></div><div class="rd-act"><button class="lk" type="button" data-stopread>${esc(r.mode==='name'?t('그만두고 다시 적기'):t('그만 읽고 직접 적기'))}</button></div></section></main>`;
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
  function toCaptureFirst(url){a.pageUrl=url;view.failed={url,reason:'capture-first',first:true};view.askError='';view.phase='name';render();say(`${failHead(view.failed)}. ${t(CAPTURE_FIRST_NOTE)}`);$('.cap [data-capture]')?.focus();}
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
  function render(){
    const keep={};$$('[data-keep]').forEach(el=>{keep[el.dataset.keep]=el.scrollTop;});
    RAILS.forEach((sel,i)=>{const el=$(sel);if(el?.clientHeight)railTop[i]=el.scrollTop;});
    // 이미 떠 있던 보내기 창은 다시 그려도 미끄러져 들어오지 않게 한다(빈칸 표시 · 보내는 중마다 창이 깜빡이지 않게).
    const listTop=$('.ch-list')?.scrollTop,rootTop=host.scrollTop,same=lastPhase===view.phase,sheetUp=!!$('.sheet'),shotFocus=document.activeElement?.dataset?.keep==='shot';
    const html=view.phase==='ask'?askHTML():view.phase==='reading'?readingHTML():view.phase==='name'?nameHTML():view.phase==='capture'?captureHTML():lookB()+(view.sent?sentHTML():view.sheet?sheetHTML():'');
    viewEl.innerHTML=html;lastPhase=view.phase;
    // 화면이 바뀌면 앞 화면에서 열던 캡처(shotTurn)와 읽어 주던 안내는 버린다.
    if(!same){shotTurn++;say('');}
    if(view.sent)[...viewEl.children].forEach(el=>{if(!el.classList.contains('sent')){el.inert=true;el.setAttribute('aria-hidden','true');}});
    if(sheetUp)$('.sheet')?.classList.add('still');
    // 캡처는 그림을 먼저 그려야 높이가 서서 스크롤을 되돌릴 수 있다. 사진 올리기가 끝나 다시 그려도 보던 자리와 초점이 남는다(12-15 설계 검토).
    if(view.phase==='capture')paintCapture();
    if(same){$$('[data-keep]').forEach(el=>{if(keep[el.dataset.keep])el.scrollTop=keep[el.dataset.keep];});if(listTop!=null&&$('.ch-list'))$('.ch-list').scrollTop=listTop;host.scrollTop=rootTop;}
    else host.scrollTop=0;
    // 목차도 굴리던 자리를 지킨다 — 낮은 창에서 아래 칸을 누르면 목차가 맨 위로 튀어 고른 칸이 사라졌다(12-20).
    if(same)RAILS.forEach((sel,i)=>{const el=$(sel);if(el&&railTop[i])el.scrollTop=railTop[i];});else railTop.fill(0);
    if(same&&shotFocus&&view.phase==='capture')$('[data-keep="shot"]')?.focus({preventScroll:true});
    paintColors();
    curCut=-1;if(view.phase==='draft')sync(true);
    if(view.phase==='reading')paintReading();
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
    $$('.ptime').forEach(el=>{el.textContent=pt.sec?`${fmtF(T*pt.sec/15)} / ${fmt(pt.sec)}`:list[i].tc;});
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
    $$('[data-rd]').forEach(el=>{const i=+el.dataset.rd;el.classList.toggle('done',i<step);el.classList.toggle('on',i===step);el.querySelector('.st').textContent=i<step?t('끝'):i===step?t('하는 중'):'';});
    const bar=$('[data-rdbar]');if(bar)bar.style.width=Math.min(96,sec/25*100)+'%';
  }

  // ── 저장(설계 검수 CA6): 고를 때마다 0.8초 뒤, 한 번에 하나씩. 닫기와 보내기 전에는 걸린 저장을 바로 보내고 끝을 기다린다 ──
  function paintSave(){const el=$('[data-saved]');if(!el)return;el.textContent=saveText();el.classList.toggle('err',view.save==='error');}
  function saveSoon(){if(view.phase!=='draft'||view.sent||closed)return;view.save='pending';paintSave();clearTimeout(saveTimer);saveTimer=setTimeout(writeNow,800);}
  function writeNow(){
    clearTimeout(saveTimer);saveTimer=0;
    if(view.sent)return Promise.resolve(true);
    if(saving){saveAgain=true;return saving;}
    saving=(async()=>{
      let ok=true;view.save='saving';paintSave();
      try{await backend.save(a,'draft');view.save='saved';}
      catch{ok=false;view.save='error';if(!closed)saveTimer=setTimeout(writeNow,8000);}
      saving=null;paintSave();
      if(saveAgain){saveAgain=false;return writeNow();}
      return ok;
    })();
    return saving;
  }
  const flush=async()=>{if(saveTimer||saving)await writeNow().catch(()=>false);};
  // 초안이 기한으로 사라졌을 때(401): 글은 새 초안에 그대로 담고, 함께 지워진 파일만 칸에서 뺀다.
  backend.onExpired=()=>{
    let gone=0;for(const slot of Object.values(a.slots)){const list=slot.files||[],kept=list.filter(file=>!file.id);gone+=list.length-kept.length;slot.files=kept;}
    if(gone){render();toast(t(DRAFT_FILES_GONE));}
    return gone;
  };

  // ── 읽기 ──
  async function startRead(url,{name='',note='',captures=null}={}){
    const mode=captures?'capture':name?'name':'url',ctrl=new AbortController(),fromDraft=(view.phase==='draft'||!!view.recap)&&!!a.name;view.recap='';
    view.reading={mode,url,name,started:Date.now(),ctrl,stopped:false};view.phase='reading';view.askError='';view.open=null;render();
    say(mode==='name'?t('초안을 짜고 있습니다.'):mode==='capture'?t('캡처를 읽고 있습니다.'):t('주소를 읽고 있습니다.'));
    clearInterval(readTimer);readTimer=setInterval(paintReading,400);
    const timer=setTimeout(()=>ctrl.abort(),captures?CAPTURE_LIMIT_MS:READ_LIMIT_MS);
    let got=null,error=null;
    try{got=await backend.read({...(captures?{captures}:{}),...(url?{url}:{}),...(name?{name,note}:{}),locale:locale()},{signal:ctrl.signal,capture:!!captures});}catch(err){error=err;}
    clearTimeout(timer);clearInterval(readTimer);
    if(closed||view.reading?.ctrl!==ctrl)return;
    const stopped=view.reading.stopped;view.reading=null;
    const reason=stopped?'stopped':got?.read?.reason||(error?.name==='AbortError'?'timeout':error?.status===429?'busy':error&&(!error.status||error.status>=500)?'unreachable':'error');
    // 캡처를 못 읽은 까닭: 붐빔 · 시간 넘김 · 연결 말고는 모두 「캡처에서 이름을 못 찾음」으로 알리고, 서버가 그림을 돌려보냈으면 서버가 준 말을 그대로 적는다(shotSay).
    const shotReason=reason==='timeout'?'capture-late':['busy','unreachable'].includes(reason)?reason:'capture',shotSay=[400,409,413].includes(error?.status)?error.message:'';
    // 만들던 초안에서 다시 읽다 막히면 초안으로 돌아가 까닭만 알린다(서버도 앞서 읽은 것을 지우지 않는다).
    if(fromDraft&&!(got&&(got.read?.ok||mode==='name'&&got.read))){view.phase='draft';render();toast(stopped?t('읽기를 멈췄습니다.'):t('{why} 초안은 그대로입니다.',{why:mode==='capture'?shotSay||reasonText(shotReason,true):reasonText(reason,true)}));return;}
    // 이름 적기로 잇는다. 왜 못 읽었는지는 화면에 남기고, 화면 읽기로도 한 번 읽어 준다.
    // 화면 읽기는 새로 막힌 까닭만 읽어 준다. 이름 읽기를 멈춰 돌아올 때(failed 없음) 앞서 막힌 주소를 다시 읽어 주면 방금 멈춘 일과 섞인다(12-15 끝판 검수).
     const toName=failed=>{if(failed)view.failed=failed;view.phase='name';render();if(failed&&failHead(failed))say(`${failHead(failed)}. ${failWhy(failed)}`);$('#pq-pn')?.focus();};
    if(stopped){toName(mode!=='name'&&{url:url||'',reason,capture:!!captures});return;}
    if(got&&(got.read?.ok||mode==='name'&&got.read)){finishRead(got.read,got.files);return;}
    if(mode==='url'){a.pageUrl=url;toName({url,reason});return;}
    // 캡처를 못 읽었으면 이름 적기로 잇고, 까닭은 그 자리에 적는다.
    if(mode==='capture'){toName({url:url||'',reason:shotReason,say:shotSay,capture:true});return;}
    // 이름 길에서 서버 읽기가 막혔으면(429 · 5xx · 시간 넘김) 이 화면이 정해진 추천으로 초안을 짠다. 담당자는 적어 주신 글을 그대로 본다.
    const guess=isDigitalProduct([name,note,url].join(' '))?'digital':KIND_OF_GROUP[guessGroup(`${name} ${note}`)]||'living';
    const local={at:new Date().toISOString(),url:url||'',ok:false,name:clip(name,120),short:'',brand:'',price:'',description:clip(note,400),feats:String(note||'').split(/[.\n]+/).map(item=>clip(item,60)).filter(item=>item.length>=4).slice(0,3),lines:[{t:clip(name,40),why:''}],color:'',rec:{kind:guess,model:(MODEL_PICKS[guess]||MODEL_PICKS.beauty)[0],modelWhy:'',scene:'',sceneWhy:'',music:'',musicWhy:'',end:'product',endLine:'',action:ACTION_OF[groupOf(guess)?.id||'product']},ai:false};
    finishRead(local,null);
    toast(t('지금은 자동으로 고르지 못해 기본 추천으로 짰습니다. 칸마다 바꾸실 수 있습니다.'));
  }
  function finishRead(next,list){
    if(list)syncFiles(list);
    const prev=read;read=next;
    if(next.url)a.pageUrl=next.url;
    applyRead(next,prev);settle();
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
  function submitName(){
    const name=clip($('#pq-pn')?.value,120),note=clip($('#pq-pnote')?.value,300);
    view.nameDraft={name,note};
    if(!name){view.nameMiss=true;view.askError=t('제품 이름을 적어 주세요.');render();$('#pq-pn')?.focus();return;}
    view.nameMiss=false;view.askError='';
    a.name=name;
    const url=view.failed?.url||'';a.pageUrl=url;
    startRead(url,{name,note});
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
    dropCapture();layer.querySelector('.toast')?.classList.remove('on');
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
    view.phase='name';render();$('#pq-pn')?.focus();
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
    // 의뢰서의 주소를 보내는 주소와 맞춘다. 막힌 주소를 버리고(「주소가 없어요」) 캡처로 읽으면 버린 주소가 접수되지 않게(12-15 설계 검토).
    // 초안에서 다시 읽는 캡처는 읽기가 된 뒤에만 주소를 바꾼다(finishRead). 막히면 초안이 그대로여야 한다.
    dropCapture();const url=view.recap||view.failed?.url||'';if(!view.recap)a.pageUrl=url;startRead(url,{captures});
  }

  // ── 파일 ──
  async function uploadFiles(slot,list){
    const picked=[...(list||[])].slice(0,slot==='logo'?1:6);if(!picked.length)return;
    view.uploads[slot]=(view.uploads[slot]||0)+picked.length;render();
    let sent=0;
    for(const file of picked){
      try{
        const got=await backend.upload(slot,file);if(closed)return;
        const box=a.slots[slot]||(a.slots[slot]={files:[]});
        if(slot==='logo'){for(const old of (box.files||[]).filter(item=>item.id&&item.id!==got.id))backend.remove(old.id).catch(()=>{});box.files=[got];}
        else box.files=[...(box.files||[]),got];
        sent++;
      }catch(error){toast(error?.message||t('올리지 못했습니다. 다시 시도해 주세요.'));}
      finally{view.uploads[slot]--;}
    }
    if(!closed){render();if(sent)say(t('올렸습니다.'));}
  }
  async function removeFile(id){
    try{await backend.remove(id);}catch(error){toast(error?.message||t('빼지 못했습니다. 다시 시도해 주세요.'));return;}
    for(const slot of Object.values(a.slots))slot.files=(slot.files||[]).filter(file=>file.id!==id);
    render();toast(t('뺐습니다'));
  }

  // ── 고치기, 되돌리기, 알림 ──
  function write(id,v){
    if(id==='model'){a.models=[v];a.modelChoice='';a.hair='';a.outfit='';}
    else if(id==='scene')a.scene=v;
    else if(id==='line')a.oneThing=clip(v==='custom'?view.lineCustom:lines()[v]?.t,300);
    else if(id==='len')a.package=v;
    else if(id==='sound')a.music=v;
    else if(id==='end'){a.endCard=v;if(v==='line'&&view.endDraft!=null)a.endLine=clip(view.endDraft,40);}
  }
  // 되돌리기는 바꾼 칸이 건드리는 답을 통째로 담아 둔다. 같은 「직접 쓰기」 안에서 문장만 바꿔도 알림과 되돌리기가 선다(카본 B2).
  const SNAP=['models','modelChoice','hair','outfit','scene','oneThing','package','music','endCard','endLine'];
  const snapshot=()=>Object.fromEntries(SNAP.map(key=>[key,structuredClone(a[key])]));
  function setPart(id,v,{silent=false}={}){
    if(v==null||!value[id])return;
    if(id==='line'&&v!=='custom')v=+v;
    const before=snapshot();write(id,v);
    if(JSON.stringify(snapshot())===JSON.stringify(before))return;
    undo.push({id,before});
    if(!silent){const name=partLabel(id),val=labelOf(id,v);toast(t('{part}{eul} {value}{ro} 바꿨습니다',{part:name,eul:josa(name,J.eul),value:val,ro:josa(val,J.ro)}),true);}
    T=startOf({model:0,line:0,scene:2,end:3}[id]??0)+.01;
    saveSoon();
  }
  function doUndo(){const u=undo.pop();if(!u){toast(t('되돌릴 것이 없습니다'));return;}Object.assign(a,u.before);view.lineCustom=lineFromAnswer();saveSoon();render();toast(t('되돌렸습니다'));}
  function toast(msg,withUndo){
    let el=layer.querySelector('.toast');if(!el){el=document.createElement('div');el.className='toast';el.setAttribute('role','status');layer.append(el);}
    el.innerHTML=`<span>${esc(msg)}</span>${withUndo?`<button data-undo>${esc(t('되돌리기'))}<kbd>Ctrl Z</kbd></button>`:''}`;
    el.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('on'),5200);
  }
  function openPart(id){
    if(view.phase!=='draft'||!parts().includes(id))return;
    // 앞 칸을 바꿨다는 알림이 새로 연 칸의 후보와 글 칸을 덮지 않게 걷는다(바꾼 값은 그 칸을 다시 열어 고치거나 Ctrl Z로 되돌린다).
    layer.querySelector('.toast')?.classList.remove('on');
    stopListen();view.sheet=false;view.open=id;view.pick=id==='product'?null:value[id]();view.reUrl=null;view.recap='';view.lineCustom=lineFromAnswer();view.endDraft=id==='end'?clip(a.endLine,40):null;render();railRow(id);
    const on=$('.ch .it.on')||$('.ch [data-close]');on?.focus({preventScroll:false});on?.scrollIntoView?.({block:'nearest'});
  }
  function closePart(){const id=view.open;view.open=null;view.pick=null;view.recap='';view.lineCustom=lineFromAnswer();view.endDraft=null;stopListen();render();railRow(id)?.focus({preventScroll:true});}
  function applyPick(){
    const id=view.open;if(!id||id==='product'){closePart();return;}
    let v=view.pick;if(id==='line'&&v!=='custom')v=+v;
    if(id==='line'&&v==='custom'&&!view.lineCustom.trim()){toast(t('넣을 문장을 적어 주세요'));$('#pq-lc')?.focus();return;}
    setPart(id,v);view.open=null;view.pick=null;view.lineCustom=lineFromAnswer();view.endDraft=null;stopListen();render();railRow(id)?.focus({preventScroll:true});
  }
  function previewPick(v){
    if(view.open==='sound')stopListen();
    view.pick=view.open==='line'&&v!=='custom'?+v:v;
    const stage=$('.ch-stage');if(stage)stage.innerHTML=stageFor(view.open,view.pick);
    $$('.ch .it').forEach(el=>{const on=el.dataset.pick===String(v);el.classList.toggle('on',on);el.setAttribute('aria-selected',on);});
    const apply=$('.ch [data-apply]');if(apply&&view.open==='model'){const name=mName(view.pick);apply.textContent=t('{name}{ro} 정하기',{name,ro:josa(name,J.ro)});}
    if(view.open==='line'&&v==='custom')$('#pq-lc')?.focus();
  }
  function setKind(next){
    if(!KINDS.some(item=>item.id===next)||a.kind===next)return;
    const before=group();a.kind=next;const g=group();
    if(g.id!==before.id){
      if(!g.packages.includes(a.package))a.package=g.package;
      if(a.channels?.length===1&&a.channels[0]===before.channel)a.channels=[g.channel];
      if(!a.action||a.action===ACTION_OF[before.id])a.action=ACTION_OF[g.id];
    }
    saveSoon();render();
  }
  const firstEmpty=()=>{const m=missing();return m[0]==='name'?'#pq-nm':m[0]==='contact'?'#pq-ct':m[0]==='rights'?'#pq-rt':m[0]==='consent'?'#pq-ok':'.sh-send';};
  function openSheet(){if(view.open){view.open=null;view.pick=null;view.recap='';stopListen();}view.sheet=true;view.miss=false;view.contactBad=false;view.sendError='';render();$(firstEmpty())?.focus({preventScroll:true});}
  function closeSheet(){if(view.sending)return;view.sheet=false;view.miss=false;render();$('.rail .send')?.focus({preventScroll:true});}
  function refreshNeed(){
    if(!view.miss)return;const ms=missing();
    $('#pq-nm')?.closest('.fld')?.classList.toggle('miss',ms.includes('name'));
    $('#pq-ct')?.closest('.fld')?.classList.toggle('miss',ms.includes('contact')||view.contactBad);
    $('#pq-rt')?.closest('.ck')?.classList.toggle('miss',ms.includes('rights'));
    $('#pq-ok')?.closest('.ck')?.classList.toggle('miss',ms.includes('consent'));
  }
  async function trySend(){
    if(view.sending)return;
    const contact=view.contact.trim(),kind=contactKind(contact),ms=missing();
    view.contactBad=!!contact&&!kind;
    if(ms.length||view.contactBad){
      view.miss=true;view.sendError='';render();const el=$(firstEmpty()==='.sh-send'?'#pq-ct':firstEmpty());el?.scrollIntoView?.({block:'center',behavior:'smooth'});el?.focus({preventScroll:true});
      toast(ms.length?t('{list}만 채우면 보낼 수 있습니다',{list:ms.map(item=>t(MISS_LABEL[item])).join(', ')}):t('메일 주소나 휴대폰 번호를 적어 주세요'));return;
    }
    a.contactName=clip(a.contactName,80);
    if(kind==='email'){a.email=contact;a.phone='';}else{a.phone=contact;a.email='';}
    if(offeredLocales().length>1&&!a.contactLocale)a.contactLocale=locale();
    settle();
    view.sending=true;view.sendError='';render();
    clearTimeout(saveTimer);saveTimer=0;if(saving)await saving.catch(()=>{});
    try{done(await backend.submit(a));}
    catch(error){
      // 응답이 끊긴 실패는 서버가 이미 받았는지 먼저 본다(지금 의뢰서 GB2와 같다). 받았으면 같은 보내기를 한 번 더 해 접수증을 받는다.
      const state=(!error?.status||error.status===409)&&backend.sentState?await backend.sentState():'draft';
      if(state==='sent')try{done(await backend.submit(a));return;}catch{}
      if(closed)return;
      view.sending=false;view.sendError=error?.message||t('보내지 못했습니다. 다시 시도해 주세요.');render();
    }
  }
  function done(receipt){
    if(closed)return;
    view.sent=receipt||{};view.sending=false;view.sheet=false;view.playing=false;view.save='saved';stopListen();
    clearTimeout(toastTimer);layer.querySelector('.toast')?.remove();
    rememberSent(a.name,receipt?.at);render();say(t('보냈습니다.'));$('[data-room]')?.focus({preventScroll:true});
  }
  async function leave(){
    if(view.sent){onRoom?.(view.sent,a);return;}
    view.reading?.ctrl?.abort();
    await flush();onExit?.();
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
  function closeCtx(){layer.querySelector('.ctx')?.remove();}
  function openCtx(x,y,id){
    closeCtx();const menu=document.createElement('div');menu.className='ctx';menu.setAttribute('role','menu');
    menu.innerHTML=`<button data-open="${id}" role="menuitem">${esc(id==='product'?(read?.ok?t('읽어 온 것 보기'):t('적어 주신 것 보기')):t('바꾸기'))}<span>${parts().indexOf(id)+1}</span></button>${changed(id)?`<button data-reset="${id}" role="menuitem">${esc(t('추천으로 되돌리기'))}<span></span></button>`:''}<button data-why="${id}" role="menuitem">${esc(t('왜 이렇게 골랐나요'))}<span></span></button>`;
    layer.append(menu);const w=menu.offsetWidth,h=menu.offsetHeight;menu.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';menu.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';menu.querySelector('button').focus();
  }
  function closeHelp(){layer.querySelector('.help')?.remove();}
  function openHelp(){
    if(layer.querySelector('.help'))return;const box=document.createElement('div');box.className='help';
    const rows=[[`1 ~ ${parts().length}`,t('그 칸 바꾸기')],[t('위, 아래'),t('후보 옮기기')],['Enter',t('정하기')],['Esc',t('닫기')],['Space',t('초안 멈추기와 재생')],['Ctrl Z',t('방금 바꾼 것 되돌리기')],[t('오른쪽 클릭'),t('칸마다 되돌리기와 까닭 보기')]];
    box.innerHTML=`<div class="help-in" role="dialog" aria-label="${esc(t('단축키'))}"><h2>${esc(t('단축키'))}</h2><dl>${rows.map(([key,val])=>`<dt>${esc(key)}</dt><dd>${esc(val)}</dd>`).join('')}</dl><button data-closehelp>${esc(t('닫기'))}</button></div>`;
    layer.append(box);box.querySelector('button').focus();
  }
  host.addEventListener('click',event=>{
    const el=event.target.closest('[data-undo],[data-listen],[data-pick],[data-apply],[data-close],[data-open],[data-cut],[data-play],[data-send],[data-submit],[data-unsheet],[data-jump],[data-opencur],[data-reset],[data-why],[data-closehelp],[data-room],[data-exit],[data-noaddr],[data-toask],[data-stopread],[data-reread],[data-rm],[data-capview],[data-capgo],[data-capback]');
    closeCtx();
    if(!el){if(event.target.classList?.contains('help'))closeHelp();if(event.target.classList?.contains('sheet'))closeSheet();return;}
    const d=el.dataset;
    if(d.exit!==undefined){event.preventDefault();leave();return;}
    if(d.closehelp!==undefined)return closeHelp();
    if(d.listen!==undefined){event.stopPropagation();listen(d.listen,el);return;}
    if(d.undo!==undefined)return doUndo();
    if(d.room!==undefined){onRoom?.(view.sent,a);return;}
    if(d.noaddr!==undefined){view.failed=null;view.askError='';view.phase='name';render();$('#pq-pn')?.focus();return;}
    if(d.toask!==undefined){view.failed=null;view.askError='';view.nameMiss=false;view.phase='ask';render();$('#pq-url')?.focus();return;}
    if(d.stopread!==undefined){if(view.reading){view.reading.stopped=true;view.reading.ctrl.abort();}return;}
    if(d.reread!==undefined){const raw=String(view.reUrl??a.pageUrl??'').trim(),url=startUrlOf(raw);if(!url){toast(t('주소를 확인해 주세요. 예) https://example.com/products/12'));$('[data-pf="url"]')?.focus();return;}
      // 늘 막는 쇼핑몰(captureFirst)은 초안에서도 읽기를 기다리지 않는다. 초안은 그대로 두고 주소 줄 바로 아래에 캡처 입구를 세운다.
      if(captureFirst(url)){view.reUrl=raw;view.recap=url;render();say(`${t('이 페이지는 바깥에서 읽는 것을 막아 두었습니다.')} ${t(CAPTURE_HOW)}`);$('[data-recap] input')?.focus();return;}
      view.open=null;startRead(url);return;}
    if(d.rm!==undefined)return removeFile(d.rm);
    if(d.capview!==undefined)return hideLine(el,event.clientY);
    if(d.capgo!==undefined)return sendCapture();
    if(d.capback!==undefined)return leaveCapture();
    if(d.opencur!==undefined)return openPart(cutPart(Math.max(0,curCut)));
    if(d.jump!==undefined){$('.m-rows')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
    if(d.pick!==undefined){lastPick={el,at:event.timeStamp};return previewPick(d.pick);}
    if(d.apply!==undefined)return applyPick();
    if(d.close!==undefined)return closePart();
    if(d.reset!==undefined){setPart(d.reset,rec()[d.reset]);render();return;}
    if(d.why!==undefined){toast(part(d.why).why);return;}
    if(d.open!==undefined)return openPart(d.open);
    if(d.cut!==undefined){T=startOf(+d.cut)+.01;view.playing=false;sync(true);playUI();if(el.tagName==='FIGURE'&&matchMedia('(max-width:760px),(max-width:1179px) and (orientation:portrait)').matches)$('.lead')?.scrollIntoView({behavior:'smooth',block:'center'});return;}
    if(d.play!==undefined){view.playing=!view.playing;playUI();return;}
    if(d.send!==undefined)return openSheet();
    if(d.submit!==undefined)return trySend();
    if(d.unsheet!==undefined)return closeSheet();
  });
  // 같은 후보를 마우스로 두 번 누르면 바로 정한다. 손가락으로 두 곳을 잇달아 누른 것은 정하지 않는다.
  host.addEventListener('dblclick',event=>{const el=event.target.closest('.ch [data-pick]');if(!view.open||!el||matchMedia('(pointer:coarse)').matches)return;if(lastPick&&lastPick.el===el)applyPick();});
  host.addEventListener('submit',event=>{event.preventDefault();if(event.target.matches('[data-ask]'))submitAsk();else if(event.target.matches('[data-name]'))submitName();});
  host.addEventListener('input',event=>{
    const el=event.target,id=el.id,pf=el.dataset?.pf;
    if(id==='pq-url'){view.url=el.value;if(view.askError){view.askError='';$('.ask-err')?.remove();}}
    else if(id==='pq-pn'){view.nameDraft.name=el.value;if(view.nameMiss&&el.value.trim()){view.nameMiss=false;el.closest('.fld')?.classList.remove('miss');}}
    else if(id==='pq-pnote')view.nameDraft.note=el.value;
    else if(id==='pq-audience'){a.audience=el.value;saveSoon();}
    else if(id==='pq-nm'){a.contactName=el.value;refreshNeed();saveSoon();}
    else if(id==='pq-ct'){view.contact=el.value;if(view.contactBad&&contactKind(el.value.trim())){view.contactBad=false;el.parentElement.querySelector('.bad')?.remove();}refreshNeed();}
    else if(id==='pq-lc'){
      view.lineCustom=el.value;
      if(view.open==='line'){view.pick='custom';const stage=$('.ch-stage');if(stage)stage.innerHTML=stageFor('line','custom');$$('.ch .it').forEach(item=>{const on=item.dataset.pick==='custom';item.classList.toggle('on',on);item.setAttribute('aria-selected',on);});}
    }
    else if(id==='pq-el'){
      view.endDraft=clip(el.value,40);
      if(view.open==='end'){view.pick='line';const stage=$('.ch-stage');if(stage)stage.innerHTML=stageFor('end','line');$$('.ch .it').forEach(item=>{const on=item.dataset.pick==='line';item.classList.toggle('on',on);item.setAttribute('aria-selected',on);});}
    }
    else if(pf==='name'){a.name=clip(el.value,120);const h=$('[data-pname]');if(h)h.textContent=a.name||t('이름을 적어 주세요');saveSoon();}
    else if(pf==='feat'){const list=$$('[data-pf="feat"]').map(item=>clip(item.value,60)).filter(Boolean);a.facts=list.join('\n');saveSoon();}
    else if(pf==='url')view.reUrl=el.value;
  });
  host.addEventListener('change',event=>{
    const el=event.target;
    if(el.id==='pq-rt'){a.rights=el.checked;refreshNeed();saveSoon();}
    else if(el.id==='pq-ok'){a.consent=el.checked;refreshNeed();saveSoon();}
    else if(el.dataset?.pf==='kind')setKind(el.value);
    else if(el.dataset?.up){const slot=el.dataset.up;uploadFiles(slot,el.files);el.value='';}
    else if(el.dataset?.capture!==undefined&&el.type==='file'){const file=el.files?.[0];el.value='';pickCapture(file);}
  });
  host.addEventListener('contextmenu',event=>{const el=event.target.closest('.row[data-open]');if(!el)return;event.preventDefault();openCtx(event.clientX,event.clientY,el.dataset.open);});
  // 컴퓨터에서는 캡처한 그림을 바로 붙여 넣는다. 글이 함께 든 붙여 넣기(엑셀 칸 같은 것)는 글 칸의 일이라 건드리지 않는다.
  function onPaste(event){
    if(closed||!['ask','name','capture'].includes(view.phase)&&!(view.phase==='draft'&&view.open==='product'&&view.recap))return;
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
    if(typing)return;
    if(event.key==='?'){event.preventDefault();openHelp();return;}
    if(/^[1-9]$/.test(event.key)&&+event.key<=parts().length&&!event.ctrlKey&&!event.altKey&&!event.metaKey){event.preventDefault();openPart(parts()[+event.key-1]);return;}
    if((event.key==='Enter'||event.key===' ')&&active?.classList?.contains('row')&&active.dataset.open){event.preventDefault();openPart(active.dataset.open);return;}
    if(event.key===' '&&!view.open&&!active?.closest?.('button,a,label')){event.preventDefault();view.playing=!view.playing;playUI();return;}
  }
  document.addEventListener('keydown',onKey);
  // 휴대폰 뒤로 가기: 열린 고르기 · 확인 창을 먼저 닫고, 그다음에는 저장을 마친 뒤 첫 화면으로 간다.
  const trap=()=>{try{if(!history.state?.requestFlow)history.pushState({requestFlow:true},'');}catch{}};
  const onPop=()=>{
    if(view.sent){onRoom?.(view.sent,a);return;}
    if(view.phase==='reading'&&view.reading){view.reading.stopped=true;view.reading.ctrl.abort();trap();return;}
    if(view.phase==='capture'){leaveCapture();trap();return;}
    if(view.phase==='name'){view.failed=null;view.askError='';view.nameMiss=false;view.phase='ask';render();trap();return;}
    if(layer.querySelector('.help')){closeHelp();trap();return;}
    if(view.sheet){if(!view.sending)closeSheet();trap();return;}
    if(view.open){closePart();trap();return;}
    leave();
  };
  trap();addEventListener('popstate',onPop);
  const onLocale=()=>{if(!closed)render();};
  addEventListener(LOCALE_EVENT,onLocale);

  if(view.phase==='draft'&&settle())saveSoon();
  render();
  // 쓰던 초안이 있으면 모델 칸만 바꾸고, 알림에 되돌리기를 함께 세운다.
  if(view.phase==='draft'&&castIn&&value.model()!==castIn){setPart('model',castIn);render();}
  // 12-16 첫 화면의 주소 칸으로 들어왔으면 묻는 화면을 건너 바로 그 주소를 읽고, 「주소가 없어요」로 들어왔으면 이름 적기부터 연다. 쓰던 초안이 있으면(묻는 화면이 아니면) 그대로 둔다.
  if(view.phase==='ask'){const first=startUrlOf(backend.startUrl||'');if(first){view.url=String(backend.startUrl).trim();if(captureFirst(first))toCaptureFirst(first);else startRead(first);}else if(backend.startNoUrl){view.phase='name';render();$('#pq-pn')?.focus();}}
  raf=requestAnimationFrame(tick);
  return {answers:a,
    unmount(){
      closed=true;cancelAnimationFrame(raf);cancelAnimationFrame(sndRaf);clearInterval(readTimer);clearTimeout(toastTimer);
      view.reading?.ctrl?.abort();snd.pause();dropCapture();
      document.removeEventListener('keydown',onKey);document.removeEventListener('paste',onPaste);removeEventListener('popstate',onPop);removeEventListener(LOCALE_EVENT,onLocale);
      if(saveTimer){clearTimeout(saveTimer);saveTimer=0;backend.save(a,'draft').catch(()=>{});}
    }};
}
