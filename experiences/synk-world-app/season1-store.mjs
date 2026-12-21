// 나의 서울 드라마 시즌 1 저장 칸(장 261215-LIFE-seoul-drama-ep2-play 「1화를 마친 사실」과 「자료 약속」).
// 자리는 생활 기록 맨 위의 season1이다. 서울행 칸(arrival)은 열려 있던 옛 판이 다시 쓸 때 모르는 칸을 지우지만, 맨 위의 모르는 칸은 옛 판도 지킨다.
// 꼴: {version:1, ep1DoneAt, 진도 칸(PROGRESS_FIELDS), run, runsOver, runsDropped, firstAudition}. 모르는 칸은 버리지 않는다.
//   ep1DoneAt      1화를 처음 마친 때. 한 번 적히면 바꾸지 않는다.
//   run            하던 판의 자리 {ep, day(장면 번호), dream, again, at(그 판을 시작한 때)}. 하던 판이 없으면 null.
//   runsOver       끝낸 판들의 시작 때. 늦게 시작한 판이 앞이고 마흔 개까지 둔다. 자리가 비었다는 것만으로는 끝낸 판인지 다른 기기의 묵은 기록이 덮어 지운 판인지 가릴 수 없어 따로 적는다.
//   runsDropped    갈린 기록에서 「이 기기」를 고를 때 계정 쪽에서 놓은 하던 판들의 시작 때(runsOver와 같은 꼴). 그 판을 든 다른 기기도 이 기록을 받으면 놓는다.
//                  끝낸 판과 따로 두어 2화 마침 판정(서버 기록의 runsOver에 이번 판이 있나)에 섞지 않는다. 「이 기기」를 고르는 쓰기에만 실으므로 쓰기가 늘지 않는다.
//   firstAudition  어느 꿈의 1차 오디션을 언제 처음 마쳤나 {dream, at}.
// 드라마 모듈(experiences/drama)은 부르지 않는다. 생활 기록(life-progress.mjs)이 이 파일을 부르는데, 그 파일은 생활 단독 묶음에도 들어간다.
import {PROGRESS_FIELDS,readArrival,readProgress} from './seoul-record.mjs';

// 학생에게 연 화. 's1e02'가 들어 있을 때만 내 길의 2화 칸과 단추, 로그인 안내, 객석 글이 새 모양이 된다. 켜는 것은 재검수와 말하기 서버가 끝난 뒤의 공개 한 번이다.
// 12-16에 2화를 열었다: 1화 앞 판과 2화 대사를 함께 받는 말하기 서버(운영 v54)가 먼저 올라갔고, 진도 기록의 회차 번호는 무작위 발급으로 바꿔 재검수(진도기록-회차뽑기-1215)를 닫았다.
// 's1e03'이 들어 있으면 내 길의 3화 칸과 단추가 열린다(장 261217-LIFE-seoul-drama-ep3-play 「스위치」). 3화 대사는 라이브 대사 은행에 이미 있어 말하기 서버를 다시 올리지 않는다.
// 's1e04'와 's1e05'도 같다(장 261219-LIFE-seoul-drama-ep4-5-play 「스위치」). 두 화의 학생 줄도 라이브 은행(판 c0cdd61845f94721)에 이미 있다.
// 's1e06'부터는 한 화가 끝날 때마다 하나씩 넣는다(장 261220-LIFE-seoul-drama-ep6-8-play). 대본을 고쳐 대사 판이 바뀌었으므로(3130cee0919bc503)
// 앞 판과 새 판을 함께 받는 말하기 서버를 운영에 먼저 올린 뒤에 연다.
export const 열린화=Object.freeze(['s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08']);
export const GUEST_SEASON1_KEY='synk.world.season1.v1:guest';
const EP1_WRAP='s1e01.wrap',DREAMS=new Set(['idol','actor']),OVER_MAX=40;
// seoul-entry.mjs의 GUEST_ARRIVAL_KEY와 같은 글자다(시험이 대조한다). 이 칸이 생기기 전에 1화를 마친 손님은 그 사본에만 1화 마침이 있다.
const GUEST_ARRIVAL_KEY='synk.world.arrival.v1:guest';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const time=value=>Number.isSafeInteger(value)&&value>=0;
const copy=value=>JSON.parse(JSON.stringify(value));
const blank=value=>value==null||(typeof value==='object'&&!Object.keys(value).length);

/** 2화를 여나. 열린 화에 있으면 어디서나 열고, 없으면 이 PC 주소에서만 ep2=1로 열어 볼 수 있다(다른 주소에서는 그 글을 보지 않는다). 열린은 시험이 닫힌 때를 볼 때만 준다. */
export function ep2Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e02'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep2')==='1';
}
/** 3화를 여나. 2화와 같은 규칙이고, 열린 화에 없으면 이 PC 주소에서만 ep3=1로 미리 본다(장 261217-LIFE-seoul-drama-ep3-play 「스위치」). */
export function ep3Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e03'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep3')==='1';
}
/** 4화와 5화를 여나. 3화와 같은 규칙이고, 열린 화에 없으면 이 PC 주소에서만 ep4=1, ep5=1로 미리 본다(장 261219-LIFE-seoul-drama-ep4-5-play 「스위치」).
 *  앞 화를 마쳐야 여는 일은 스위치가 아니라 칸(season1-host cell)이 진도 기록으로 가린다. */
export function ep4Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e04'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep4')==='1';
}
export function ep5Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e05'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep5')==='1';
}
/** 6화를 여나. 5화와 같은 규칙이고, 열린 화에 없으면 이 PC 주소에서만 ep6=1로 미리 본다(장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」). */
export function ep6Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e06'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep6')==='1';
}
/** 7화를 여나. 6화와 같은 규칙이고(ep7=1), 6화 마침만 있으면 열린다. 급 잠금은 없다. */
export function ep7Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e07'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep7')==='1';
}
/** 8화를 여나. 7화와 같은 규칙이고(ep8=1), 7화 마침만 있으면 열린다. */
export function ep8Open({search='',hostname='',열린=열린화}={}){
 if(열린.includes('s1e08'))return true;
 return ['127.0.0.1','localhost'].includes(hostname)&&new URLSearchParams(search).get('ep8')==='1';
}

// 깨진 자리는 하던 판이 없는 것으로 읽는다(2화를 처음부터 열고, 낸 지원서는 그대로다).
const readRun=value=>object(value)&&typeof value.ep==='string'&&/^s1e0[2-8]$/.test(value.ep)&&Number.isSafeInteger(value.day)&&value.day>=1&&value.day<=20&&DREAMS.has(value.dream)&&time(value.at)?{...value,again:value.again===true}:null;
const readFirst=value=>object(value)&&DREAMS.has(value.dream)&&time(value.at)?{...value}:null;
/** 끝낸 판들의 시작 때를 겹침 없이, 늦게 시작한 판부터 마흔 개 추린다. 받은 차례로 자르면 합친 차례에 따라 방금 끝낸 판이 빠질 수 있다. */
export const readOver=value=>[...new Set((Array.isArray(value)?value:[]).filter(time))].sort((a,b)=>b-a).slice(0,OVER_MAX);

/** 꼴을 맞춘 사본. 없거나 깨진 값은 빈 칸으로 읽고 모르는 칸은 남긴다. */
export function readSeason1(value){
 const raw=object(value)?copy(value):{};
 return {...raw,version:Number.isSafeInteger(raw.version)&&raw.version>1?raw.version:1,ep1DoneAt:time(raw.ep1DoneAt)?raw.ep1DoneAt:null,...readProgress(raw),run:readRun(raw.run),runsOver:readOver(raw.runsOver),runsDropped:readOver(raw.runsDropped),firstAudition:readFirst(raw.firstAudition)};
}

/** 서울행 기록에 적힌 1화 마침 가운데 가장 앞의 때. 없으면 null. */
export function ep1WrapAt(arrival){
 const times=(Array.isArray(arrival?.scenes)?arrival.scenes:[]).filter(scene=>scene?.id===EP1_WRAP&&time(scene.at)).map(scene=>scene.at);
 return times.length?Math.min(...times):null;
}

/**
 * 읽는 값 한 벌: 서울행 칸에 시즌 1의 진도 칸과 1화 마침을 얹는다. arrival이 null이면 null이다. season1은 저장된 그대로 준다(꼴을 맞춘 값을 주면 빈 목록까지 적힌 것으로 읽는다).
 * 진도 칸은 시즌 1의 값이 이긴다. 시즌 1에 없는 칸만 서울행 칸에 남아 있던 값을 그대로 둔다. 목록은 비어 있어도 적힌 것이다(보낸 사건을 비운 뒤 옛 사건이 되살아나지 않게).
 * 지원서의 팀과 부르는 말은 한 벌이라 섞지 않는다.
 */
export function mergeArrival(arrival,season1){
 if(!object(arrival))return null;
 const season=readSeason1(season1),out={...arrival},scenes=Array.isArray(arrival.scenes)?arrival.scenes:[];
 for(const field of PROGRESS_FIELDS)if(!blank(season[field])||Array.isArray(object(season1)?season1[field]:null))out[field]=season[field];
 if(season.team||season.addr){out.team=season.team;out.addr=season.addr;}
 if(season.ep1DoneAt!==null&&!scenes.some(scene=>scene?.id===EP1_WRAP))out.scenes=[...scenes,{id:EP1_WRAP,at:season.ep1DoneAt}];
 return out;
}

// 문마다 받는 칸. 자기 목록에 없는 칸이 오면 던진다.
const SEOUL_FIELDS=new Set(['call','dream']),MODULE_FIELDS=new Set([...PROGRESS_FIELDS,...SEOUL_FIELDS]);
const readStarts=value=>Array.isArray(value)&&value.every(time)?readOver(value):null;
const SEAT_READERS=new Map([['run',readRun],['runsOver',readStarts],['runsDropped',readStarts],['firstAudition',readFirst],['ep1DoneAt',value=>time(value)?value:null]]);
function onlyKnown(patch,fields){
 if(!object(patch))throw new TypeError('시즌 1 저장소에는 칸을 담은 객체를 넘겨야 해요.');
 for(const field of Object.keys(patch))if(!fields.has(field))throw new TypeError(`시즌 1 저장소의 이 문이 받지 않는 칸이에요: ${field}`);
}

/**
 * 부모 창의 저장소. 쓰는 문이 둘이고 판 번호는 둘 다 생활 기록의 revision이다. 받은 번호가 지금과 다르면 아무것도 쓰지 않고 false다.
 *   읽기, 쓰기, 판   진도 기록 모듈(experiences/drama/s1/진도기록.mjs)의 적기가 부른다. 진도 칸은 시즌 1로, call과 dream은 서울행 칸으로 나눠 한 번에 저장한다.
 *   자리적기          부모 창이 부른다. run은 바꾸거나 null로 비우고, runsOver와 runsDropped는 있는 것에 더하며, firstAudition과 ep1DoneAt은 비어 있을 때만 적는다. 여럿을 한 번에 적을 수 있다.
 * 불러오는 중, 갈림, 받지 않은 기록, 읽지 못함, 계정 바뀜, 기기 저장 실패는 생활 기록이 던지는 그대로 올라온다(그때 기록은 바뀌지 않는다).
 * progress는 생활 기록이거나 그것을 내는 함수다. 기록은 다시 세울 때마다 바뀌므로 부모 창은 함수로 주고, 여기서도 붙잡아 두지 않는다.
 */
export function createSeason1Store({progress}={}){
 const record=()=>{
  const value=typeof progress==='function'?progress():progress;
  if(!value)throw Object.assign(Error('진도를 불러오고 있어요.'),{code:'LIFE_PROGRESS_LOADING'});
  return value;
 };
 return Object.freeze({
  판:()=>record().revision(),
  // 서울행 기록이 없는 계정에도 1화 마침과 진도는 있을 수 있다. 그때는 빈 서울행 칸에 얹는다.
  읽기(){const now=record();return now.arrival()??mergeArrival(readArrival({version:1}),now.season1());},
  쓰기(patch,{판}={}){
   onlyKnown(patch,MODULE_FIELDS);
   const now=record();if(판!==now.revision())return false;
   const season1={},arrival={};
   for(const [field,value] of Object.entries(patch))(SEOUL_FIELDS.has(field)?arrival:season1)[field]=value;
   if(Object.keys(patch).length)now.setSeason1({season1,arrival});
   return true;
  },
  자리적기(칸,판){
   onlyKnown(칸,SEAT_READERS);
   const now=record();if(판!==now.revision())return false;
   const saved=now.season1(),season1={};
   for(const [field,value] of Object.entries(칸)){
    const clears=field==='run'&&value===null,next=clears?null:SEAT_READERS.get(field)(value);
    if(next===null&&!clears)throw new TypeError(`시즌 1 저장소에 적을 수 없는 값이에요: ${field}`);
    if(field==='runsOver'||field==='runsDropped'){const merged=readOver([...next,...saved[field]]);if(JSON.stringify(merged)!==JSON.stringify(saved[field]))season1[field]=merged;}   // 마흔 개 밖으로 밀려 바뀌는 것이 없으면 적지 않는다
    else if(field==='run'?JSON.stringify(next)!==JSON.stringify(saved.run):saved[field]===null)season1[field]=next;
   }
   if(Object.keys(season1).length)now.setSeason1({season1});
   return true;
  },
 });
}

/**
 * 손님의 1화 마침. 새 학생증이 앞 학생증을 대신해도 남게 이 기기의 다른 열쇠에 둔다. 사생활 창처럼 저장하지 못하면 이 창이 떠 있는 동안만 기억한다.
 *   done()          1화를 마쳤나
 *   mark(at?)       처음 마친 때를 적는다. 이미 적혀 있으면 그대로 둔다. 이 기기에 남았으면 참
 *   clear()         지운다(계정으로 옮긴 뒤와 저장하지 않겠다고 한 뒤)
 *   merge(arrival)  손님의 서울행 사본에 1화 마침을 얹은 값(계정의 arrival()과 같은 규칙)
 */
export function createGuestSeason1({storage,now=Date.now}={}){
 let kept=null;
 const read=key=>{try{return JSON.parse(storage?.getItem(key)||'null');}catch{return null;}};
 const savedAt=()=>{const saved=read(GUEST_SEASON1_KEY);return object(saved)&&time(saved.ep1DoneAt)?saved.ep1DoneAt:null;};
 const doneAt=()=>savedAt()??kept??ep1WrapAt(readArrival(read(GUEST_ARRIVAL_KEY)));
 return Object.freeze({
  done:()=>doneAt()!==null,
  mark(at=now()){
   if(savedAt()!==null)return true;
   kept=doneAt()??(time(at)?at:now());
   try{storage.setItem(GUEST_SEASON1_KEY,JSON.stringify({version:1,ep1DoneAt:kept}));return true;}catch{return false;}
  },
  clear(){kept=null;try{storage.removeItem(GUEST_SEASON1_KEY);return true;}catch{return false;}},
  merge:arrival=>mergeArrival(arrival??null,{version:1,ep1DoneAt:doneAt()}),
 });
}
