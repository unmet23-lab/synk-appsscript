// 첫 실행 서울행의 학생 칸(experiences/seoul-arrival/설계.md 5절). 생활 기록의 선택 칸 arrival과 손님 사본이 같은 꼴을 쓴다.
// 화면 언어 칸처럼 모르는 값은 그 칸만 없는 것으로 읽는다(기록 전체를 거절하지 않는다). 다른 창에서 온 객체도 읽게 프로토타입을 묻지 않는다.
const STAGES=new Set(['prologue','dream','card','left']),DREAMS=new Set(['idol','actor']),CALLS=new Set(['누나','언니','선배']),MOM=new Set(['fix','ok','later']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const time=value=>Number.isSafeInteger(value)&&value>=0;
const text=value=>typeof value==='string'&&value.trim()?value.trim().slice(0,40):null;
// 부스에서 손으로 쓴 이름 글씨(experiences/seoul-arrival/이름손글씨.md 6절): {w 쓴 한글 이름, s 획 점 줄글}. 점 좌표만 남는다(시각 · 필압 · 속도 없음).
// 줄글 꼴이 틀리거나, 음절 수가 w와 다르거나, w가 학생증 이름(또는 그 안의 한 낱말)이 아니면 그 칸만 없는 것으로 읽는다.
const SIGN_TEXT=/^[A-Za-z0-9_\-]*(?:,[A-Za-z0-9_\-]*)*(?:\|[A-Za-z0-9_\-]*(?:,[A-Za-z0-9_\-]*)*)*$/;
function readSign(value,name){
 if(!object(value)||typeof value.w!=='string'||typeof value.s!=='string'||!name)return null;
 const w=value.w.trim(),s=value.s;
 if(!/^[가-힣]+( [가-힣]+)*$/.test(w)||w.length>10||!s||s.length>3000||!SIGN_TEXT.test(s))return null;
 if(w!==name&&!name.split(' ').includes(w))return null;
 const syl=s.split('|');if(syl.length!==w.replace(/ /g,'').length)return null;
 for(const one of syl){const st=one.split(',');if(!one||st.length>40||st.some(x=>!x||x.length%2||x.length>400))return null;}
 return {w,s};
}
// WORLD 시즌 1 진도 칸(그룹 합류 설계 docs/WORLD_그룹합류_설계_20261207.md 4절). 쓰고 읽는 곳은 진도 기록 모듈(experiences/drama/s1/진도기록.mjs)
// 하나뿐이고, 그 모듈은 읽을 때 칸과 줄을 다시 검사하며 쓸 때 읽기가 걸러 낸 망가진 줄과 모르는 키도 지우지 않는다(GA4).
// 그래서 여기서는 칸의 겉꼴(글자, 시각, 표, 목록)만 보고 속은 받은 그대로 깊은 사본으로 지킨다. 겉꼴이 틀린 칸만 없는 것으로 읽는다.
// 이 칸을 버리면 서울행이나 학교 화면이 무엇이든 한 번 저장할 때 2화 이후 기록이 통째로 사라진다. 칸 이름은 모듈의 진도칸읽기와 같다(시험이 대조한다).
// 모듈을 불러 읽지 않는 까닭: 생활 단독 묶음과 WORLD 맨 위 파일이 드라마 모듈을 싣지 않게 하고, 모듈이 일부러 남기는 줄을 여기서 걸러 내지 않으려는 것이다.
const PROGRESS_TEXT=['team','addr','auditionDoor','door','memberColor','ownLine'],PROGRESS_TIME=['preShoot','roomInvite'],PROGRESS_MAP=['epOpen','epDone','roomScenes'],PROGRESS_LIST=['room','auditions','보낼사건'];
export const PROGRESS_FIELDS=Object.freeze([...PROGRESS_TEXT,...PROGRESS_MAP,...PROGRESS_TIME,...PROGRESS_LIST]);
const rawCopy=value=>{try{return JSON.parse(JSON.stringify(value));}catch{return null;}};
// 생활 기록 맨 위의 시즌 1 칸(season1-store.mjs)도 진도 칸을 같은 눈으로 읽는다.
export function readProgress(value){
 const out={};
 for(const k of PROGRESS_TEXT)out[k]=typeof value[k]==='string'&&value[k].length<=40?value[k]:null;
 for(const k of PROGRESS_MAP){const v=object(value[k])?rawCopy(value[k]):null;out[k]=object(v)?v:{};}
 for(const k of PROGRESS_TIME)out[k]=time(value[k])?value[k]:null;
 for(const k of PROGRESS_LIST){const v=Array.isArray(value[k])?rawCopy(value[k]):null;out[k]=Array.isArray(v)?v:[];}
 return out;
}
// photo 'me': 학생증에 「내 사진」(제2의 나 사진 시범)을 쓴다는 표시만 남긴다. 사진 · 주소는 넣지 않고 그때그때 서버에 묻는다(seoul-entry photo). 그동안 look은 비운다.
export function readArrival(value){
 if(!object(value)||value.version!==1)return null;
 const scenes=Array.isArray(value.scenes)?value.scenes.filter(s=>object(s)&&typeof s.id==='string'&&/^[a-z0-9._-]{1,40}$/i.test(s.id)&&time(s.at)).slice(-200).map(s=>({id:s.id,at:s.at,...(Number.isSafeInteger(s.lines)&&s.lines>=0&&s.lines<=200?{lines:s.lines}:{})})):[];
 const best={};if(object(value.best))for(const [id,b] of Object.entries(value.best).slice(0,100))if(/^[a-z0-9]{1,12}$/.test(id)&&object(b)&&Number.isSafeInteger(b.n)&&b.n>=0&&b.n<=200)best[id]={n:b.n,t2:b.t2===true,tr:b.tr===true};
 return {version:1,stage:STAGES.has(value.stage)?value.stage:'prologue',dream:DREAMS.has(value.dream)?value.dream:null,name:text(value.name),nameEn:text(value.nameEn),sign:readSign(value.sign,text(value.name)),from:text(value.from),call:CALLS.has(value.call)?value.call:null,
  look:typeof value.look==='string'&&/^[a-z]{2}_[mf]$/.test(value.look)?value.look:null,photo:value.photo==='me'?'me':null,lights:Number.isSafeInteger(value.lights)&&value.lights>=0&&value.lights<=100000?value.lights:0,best,scenes,momAnswer:MOM.has(value.momAnswer)?value.momAnswer:null,momAt:time(value.momAt)?value.momAt:null,issuedAt:time(value.issuedAt)?value.issuedAt:null,updatedAt:time(value.updatedAt)?value.updatedAt:null,...readProgress(value)};
}
