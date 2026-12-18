// PC에서 수집 서버로 넘긴 apply, data만 사용한다. 답검사와 가리기를 거쳐 기존 수신함에 넣는다(시험은 앞에 뿌리 · 지금을 더 두어 임시 뿌리와
// 정한 때로 돌린다).
// 받은 회차의 기록은 회차마다 파일 하나다: state/recovered/<일>@<날짜>T<시>-<분>.json(PC가 보내는 이름과 같다)에 받은 때와 결과(ok · empty)만
// 둔다. 고쳐 쓰는 공용 파일이 없어 서버 잠금도 없다(12-18 수집 서버 검수 b 설계 검토, 대안 B). 회차마다 차례는 이렇다.
//  ① 회차 기록 파일을 읽는다. 없음은 ENOENT뿐이고 그 밖의 읽기 오류는 아무것도 쓰지 않고 멈춘다. 기록이 있으면 이미 받음(duplicate)이다.
//     꼴이 틀린 파일은 읽은 그 파일일 때만 옆 이름(<이름>.깨짐-<때>)으로 비키고 받지 않은 회차로 친다. 비킨 파일이 읽은 그 파일이 아니면
//     (stat과 rename 사이에 다른 받기가 깨진 파일을 비키고 새 기록을 붙였으면) 제 이름으로 되돌리고 다시 읽는다. 거듭 바뀌면 비키지 않고 멈춘다.
//  ② 수신함의 같은 회차 원문(문서 줄이 쓴 것과 앞서 받은 복구 원문)과 내보내기 파일을 본다. 받은 원문(같은 일 · 같은 회차의 원문 꼴이고
//     결과 ok면 카드가 있고 empty면 카드가 없음, 수집 서버 c 검수 GC6)이나 내보내기 파일이
//     있으면 이미 받음이고 기록만 붙인다(원문을 쓴 뒤 기록 전에 멈춘 회차). 문서 읽기가 실패해 남긴 원문(failed)은 받은 것이 아니다(GB6).
//     원문 읽기가 ENOENT 말고 실패하면 아무것도 쓰지 않고 멈춘다(둘째 회차 GA3).
//  ③ 원문을 붙인다. ④ 기록을 붙인다. 붙이기는 바탕.mjs 없을때붙이기(점 임시 파일에 끝까지 쓰고 fsync → 하드 링크 → 임시 파일 지움)라
//     보이는 순간 온전하고 같은 이름을 덮지 않는다. 최종 이름을 바로 열어 쓰지 않고, 링크가 안 되면 바꿔 끼우기나 복사로 돌아가지 않고 멈춘다.
//     원문 EEXIST는 그사이 다른 받기가 같은 회차를 붙인 것이라 이미 받음이고 기록을 이어 붙인다. 결과는 있는 원문의 것이고, 그사이 선별이
//     가져갔으면 이 답의 것이다. 있는 원문이 받은 꼴이 아니면 멈춘다. 기록 EEXIST는 다른 받기가 먼저 붙인 것이라 정상이다.
//     기록을 원문보다 먼저 붙이지 않는다.
// 받기를 끝낸 뒤 이름의 회차 날짜가 7일 지난 기록을 지운다(정확한 이름 꼴만, 파일마다 실패는 삼킨다). 사흘 지난 회차는 받지 않으므로(stale)
// 지운 기록의 회차가 다시 받아지지 않고, 소식 문서가 펼치는 창(70시간)도 7일 안이다(바탕.mjs 대화받기기한일 · 받은회차보관일, 시험이 묶는다).
// 같은 회차의 원문이 한 번 더 들어가는 드문 경우(원문 뒤 기록 전에 멈췄고 선별이 원문을 가져간 뒤 다시 보냄)는 관측 때가 회차 시각이라
// 같은 카드에 같은 때로 합쳐진다(선별.mjs 관측때, 설계 7절 대화 받기 잣대의 한계 2).
// 수집 소식 문서(lib/상태.mjs)는 펼친 회차마다 그 이름의 기록 파일만 읽는다. 답에는 개수와 함께 회차 열쇠마다의 결과(results)를 담는다.
// apply가 거짓이면 아무것도 쓰지 않고(비키기 · 지우기 포함) 받을 결과만 센다.
// 올리는 차례: 수집 서버 설치가 먼저다. PC는 제 사본의 이 글을 보내고 이 글은 서버의 ./lib/바탕.mjs를 부른다(설계 6절).
import fs from 'node:fs';import path from 'node:path';
import { 답검사 } from './lib/카드검사.mjs';
import { 모두가리기 } from './lib/가리기.mjs';
import { 서울날, 서울때, 서울에서, 회차표, 받은기록, 없을때붙이기, 대화받기기한일, 받은회차보관일, 받은회차폴더, 받은회차이름 } from './lib/바탕.mjs';
const jobs=JSON.parse(fs.readFileSync('./목록.json','utf8')).jobs;
const now=typeof 지금==='number'?지금:Date.now(),root=typeof 뿌리==='string'?뿌리:'/srv/synk-collect';
const counts={accepted:0,empty:0,duplicate:0,invalid:0,stale:0,cards:0},results={};
const recDir=받은회차폴더(root);
// PC가 보내는 이름이자 회차 기록 파일의 이름 꼴(7일 지우기도 이 꼴만 지운다)
const 이름꼴=/^(content-gemini-(?:0600|1200|1700)|info-gemini-(?:univ|visa|jobs|news)|lecturer-gemini)@(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})\.json$/;
const 때표=()=>new Date(now).toISOString().replace(/[:.]/g,'-');
const 같은파일=(a,b)=>a.ino===b.ino&&a.dev===b.dev;
/**
 * ① 회차 기록 파일 → { at, status } | null. 없음은 ENOENT뿐이고 그 밖의 읽기 오류는 던진다. 꼴이 틀리면(apply일 때) 옆 이름으로 비키고 null.
 * 비키기 전에 이름이 아직 읽은 그 파일인지 본다 — 그사이 다른 받기가 비키고 새 기록을 붙였으면 다시 읽는다(남는 틈은 stat과 rename 사이뿐이고,
 * 그때 비킨 남의 기록은 이 받기가 ④에서 같은 회차의 기록을 다시 붙인다).
 */
function 기록읽기(file){
 for(let 번=0;;번++){
  let fd;
  try{fd=fs.openSync(file,'r')}catch(e){if(e.code==='ENOENT')return null;throw e}
  let 본,글;
  try{본=fs.fstatSync(fd);글=fs.readFileSync(fd,'utf8')}finally{fs.closeSync(fd)}
  let r=null;try{r=받은기록(JSON.parse(글))}catch{}
  if(r||!apply)return r;
  // 다른 받기와 엇갈려 거듭 바뀌면 남의 파일을 옮기지 않고 아무것도 쓰지 않고 멈춘다(수집 서버 c 검수 GC4). 회차는 다음 받기가 다시 본다.
  if(번>=3)throw Error('회차 기록 파일이 읽는 사이 거듭 바뀐다(비키지 않고 멈춘다): '+path.basename(file));
  let 지금본;try{지금본=fs.statSync(file)}catch(e){if(e.code==='ENOENT')return null;throw e}
  if(!같은파일(본,지금본))continue;
  const 옆=file+'.깨짐-'+때표()+'-'+process.pid+'-'+번;
  try{fs.renameSync(file,옆)}catch(e){if(e.code==='ENOENT')continue;throw e}
  // stat과 rename 사이에 다른 받기가 깨진 파일을 비키고 새 기록을 붙였으면 비킨 것은 그 새 기록이다. 제 이름으로 되돌리고(그사이 또 다른
  // 기록이 붙었으면 그 기록을 두고) 다시 읽는다 — 이미 받은 회차를 받지 않은 회차로 치지 않게(수집 서버 c 검수 GC4).
  let 비킨본;try{비킨본=fs.statSync(옆)}catch(e){if(e.code==='ENOENT')continue;throw e}
  if(!같은파일(본,비킨본)){try{fs.linkSync(옆,file)}catch(e){if(e.code!=='EEXIST')throw e}fs.rmSync(옆,{force:true});continue}
  return null;
 }
}
/** 받은 꼴의 수신함 원문인가: 같은 일 · 같은 회차의 원문이고, 결과가 ok면 카드(글 묶음 객체)가 있고 empty면 카드가 없다(줄과 이 받기가 쓰는 꼴, GC6).
 *  카드 자리에 null이나 글자만 있는 원문(cards:[null])은 받은 것이 아니다(12-18 수집 서버 d 검수 GPT C). */
const 받은꼴=(j,id,slot)=>Boolean(j&&j.schema==='synk-collect-raw/v1'&&j.job===id&&j.slot===slot&&Array.isArray(j.cards)&&j.cards.every(c=>c!==null&&typeof c==='object'&&!Array.isArray(c))&&(j.status==='ok'?j.cards.length>0:j.status==='empty'&&j.cards.length===0));
/**
 * ② 수신함의 같은 회차 원문 가운데 받은 것(결과 ok · empty)의 결과 → 'ok' | 'empty' | null. 실패 원문과 깨진(JSON이 아닌) 원문은 받은 것이 아니다.
 * 그사이 선별이 가져간 원문(ENOENT)은 건너뛰고, 그 밖의 읽기 오류(권한 따위)는 던져 아무것도 쓰지 않고 멈춘다(둘째 회차 GA3). 점 임시 파일은 앞 글자가 달라 보지 않는다.
 */
function 받은원문(src,앞,id,slot){
 let 이름들;
 try{이름들=fs.readdirSync(src).filter(f=>f.startsWith(앞))}catch(e){if(e.code==='ENOENT')return null;throw e}
 let 답=null;
 for(const f of 이름들){
  let 글;try{글=fs.readFileSync(path.join(src,f),'utf8')}catch(e){if(e.code==='ENOENT')continue;throw e}
  let j;try{j=JSON.parse(글)}catch{continue}
  if(!받은꼴(j,id,slot))continue;
  if(j.status==='ok')return'ok';
  답='empty';
 }
 return 답;
}
/** 내보내기 파일이 있나(받은 원문만 내보낸다). 없음은 ENOENT뿐이고 그 밖의 오류는 던진다. */
function 내보냄(file){try{fs.statSync(file);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
/**
 * ③에서 원문 EEXIST일 때 있는 원문의 결과 → 'ok' | 'empty' | null(그사이 선별이 가져감). 복구 원문 이름은 이 받기만 쓰고 늘 ok · empty라,
 * 받은 꼴이 아니거나 ENOENT 말고 읽기가 실패하면 던진다 — 받지 않은 회차를 받았다고 적지 않게.
 */
function 있는원문결과(file,id,slot){
 let 글;try{글=fs.readFileSync(file,'utf8')}catch(e){if(e.code==='ENOENT')return null;throw e}
 let j=null;try{j=JSON.parse(글)}catch{}
 if(받은꼴(j,id,slot))return j.status;
 throw Error('같은 이름의 복구 원문이 받은 꼴이 아니다(선별이 치울 때까지 받지 않는다): '+path.basename(file));
}
let 폴더있음=false;
/** ④ 기록을 붙인다(EEXIST는 다른 받기가 먼저 붙인 것이라 정상). 폴더는 운영 서버에서는 서버준비.sh의 선언이 만들고, 없을 때만(시험 뿌리) 만든다. */
function 기록붙이기(file,at,status){
 if(!폴더있음){try{fs.mkdirSync(recDir,{mode:0o750})}catch(e){if(e.code!=='EEXIST')throw e}폴더있음=true}
 없을때붙이기(file,{at,status},{표:'recovered',mode:0o640});
}
for(const [file,payload] of data){
 const m=이름꼴.exec(file);
 if(!m){counts.invalid++;continue}
 const [,id,date,h,min]=m,key=id+'@'+date+'T'+h+':'+min,job=jobs.find(j=>j.id===id&&j.lane==='docs'&&j.who==='gemini'&&!j.runner),ts=서울에서(date,h+':'+min);
 const 결과=(s)=>{counts[s]++;results[key]=s};
 if(!job||!job.schedule.times.includes(h+':'+min)||서울날(ts)!==date||서울때(ts)!==h+':'+min){결과('invalid');continue}
 if(ts>now||date<서울날(now-대화받기기한일*86400000)){결과('stale');continue}
 const r=답검사(payload,job.section);
 if(!r.됨||(!r.cards.length&&r.버린수)){결과('invalid');continue}
 const status=r.cards.length?'ok':'empty',받은때=new Date(now).toISOString();
 const recFile=path.join(recDir,받은회차이름(id,date,h+':'+min));
 // ① 회차 기록
 if(기록읽기(recFile)){결과('duplicate');continue}
 // ② 수신함의 받은 원문과 내보내기 파일. 원문이 이미 선별로 넘어가 내보내기 파일만 남았으면 ok로 친다(빈 회차였어도 — 기록이 끊긴 드문 회차의 표시만 다르다).
 const src=path.join(root,'inbox/docs'),name=id+'-'+회차표(ts)+'-recovery.json';
 const 원문결과=받은원문(src,id+'-'+회차표(ts)+'-',id,new Date(ts).toISOString())||(내보냄(path.join(root,'exports',job.section,date,'서버_'+job.id+'-'+h+min+'.md'))?'ok':null);
 if(원문결과){if(apply)기록붙이기(recFile,받은때,원문결과);결과('duplicate');continue}
 // ③ 원문
 const {값,수}=모두가리기({text:(r.report||'')+(r.unavailable.length?'\n\n열지 못한 곳:\n'+r.unavailable.join('\n'):''),cards:r.cards});
 const body={schema:'synk-collect-raw/v1',job:id,section:job.section,who:'gemini',model:'gemini-app-task',slot:new Date(ts).toISOString(),startedAt:null,finishedAt:new Date().toISOString(),promptSha:null,status,code:null,text:값.text,cards:값.cards,redacted:수,usage:{source:'scheduled-chat-recovery',block:key}};
 if(apply){
  if(!없을때붙이기(path.join(src,name),body,{표:'docs'})){기록붙이기(recFile,받은때,있는원문결과(path.join(src,name),id,body.slot)||status);결과('duplicate');continue}
  // ④ 기록
  기록붙이기(recFile,받은때,status);
 }
 결과('accepted');counts.cards+=r.cards.length;if(!r.cards.length)counts.empty++;
}
// 7일 지난 기록 지우기: 받기를 끝낸 뒤, 정확한 이름 꼴만, 이름의 회차 날짜로. 지우지 못해도(남의 파일) 받은 결과와 끝 코드는 그대로다.
if(apply){
 let 이름들=[];try{이름들=fs.readdirSync(recDir)}catch{}
 const 끝날=서울날(now-받은회차보관일*86400000);
 for(const f of 이름들){const m=이름꼴.exec(f);if(m&&m[2]<끝날)try{fs.rmSync(path.join(recDir,f))}catch{}}
}
console.log(JSON.stringify({...counts,results}))
