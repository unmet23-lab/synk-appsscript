// 드라마 말하기 · 대사 칸 명세 AI 2중 검수의 단위와 지문(2026-10-31, 결정 10-31 ③ — 결정 10-21 TOPIK 문항 2중 검수 규칙을 대사 칸 명세로 넓힘).
// 검수 도구(tools/topik-review.mjs --드라마)와 talk 사본 빌더(tools/build-world-speaking-talk.mjs)가 같은 단위 · 지문을 쓴다.
// · 단위는 그 줄이 학습 근거가 되는 내용이다: 줄 id · 종류(장면 대사/처음 보는 대사) · 능력 · 대사 · 뜻 · 문법 · 어휘 · 상황(처음 보는 대사) ·
//   바로 앞 사람 말(장면 대사) · 칸 명세 · 판정 판(DRAMA_JUDGE_VERSION). 판정 규칙이 바뀌면 같은 명세도 다르게 판정하므로 판도 지문에 넣는다
//   (찻집 틀이 판정 계약 TEA_JUDGE를 지문에 넣는 것과 같다).
// · 대본 줄에 검수:'passed'와 검수지문:'<이 지문>'이 함께 있고 지문이 지금 단위와 같을 때만 passed다 — 고치면 통과가 풀린다.
// · 연기 지문 · 칸 그림 · 소리 파일은 넣지 않는다(학생이 할 말 · 판정과 상관없다).
import {createHash} from 'node:crypto';
import {DRAMA_JUDGE_VERSION} from './드라마판정.mjs';

// 검수 기준 판(experiences/drama/review/rubric-spec-<판>.md). r1 · r2는 drama-judge-3, r3는 drama-judge-4, r4는 drama-judge-5 묶음의 기준이고, r5는 drama-judge-6, r6는 drama-judge-7(숫자가 어긋나면 확실한 통과로 세지 않음 · 단원 글 원고 줄도 검수), r7은 drama-judge-8(꼴만으로 확실한 반말에도 끝맺음 노트), r8이 지금 기준이다(drama-judge-8 그대로 — 2~8화 대본의 듣는 사람과 줄 갈래를 더함, 12-05)
// (drama-judge-5 — 허용 표현 끝말의 「요」를 뺀 꼴도 반말 확신 · 앱의 바깥 틀은 이야기 속 유학생 주인공과 이야기 밖 코치 목소리, 결정 10-31).
export const DRAMA_SPEC_RUBRIC='drama-spec-r8';
export const DRAMA_SPEC_RUBRICS=Object.freeze({'drama-spec-r1':'rubric-spec-r1.md','drama-spec-r2':'rubric-spec-r2.md','drama-spec-r3':'rubric-spec-r3.md','drama-spec-r4':'rubric-spec-r4.md','drama-spec-r5':'rubric-spec-r5.md','drama-spec-r6':'rubric-spec-r6.md','drama-spec-r7':'rubric-spec-r7.md','drama-spec-r8':'rubric-spec-r8.md'});
const stable=value=>Array.isArray(value)?'['+value.map(stable).join(',')+']'
 :value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stable(value[key])).join(',')+'}':JSON.stringify(value??null);

/** 대본에서 검수할 줄 — 학생 줄(scene, 바로 앞 사람 말과 그 촬영일)과 처음 보는 대사(unseen). 차례는 talk 대사 은행과 같다.
 *  callTime: 리더가 편하게 부르라고 하기 전('첫답')인지 뒤('뒤')인지. 5화보다 앞은 첫답, 5화는 그 줄을 지나면 뒤, 5화 다음은 모두 뒤다. */
export function dramaReviewRows(episode){
 const out=[];
 let callTime=String(episode?.id??'')>FIRST_CALL_EPISODE?'뒤':'첫답';
 for(const day of episode?.촬영일||[]){
  let before=null;
  for(const row of day.줄||[]){if(row.누가==='학생')out.push({row,kind:'scene',day,before,callTime});if(easyCallLine(row))callTime='뒤';before=row;}
 }
 for(const row of episode?.처음보는대사||[])out.push({row,kind:'unseen',day:null,before:null});
 return out;
}
// 배우 문의 리더 줄이 부르는 말 원칙 표의 어느 줄인지는 대본의 자리가 정한다(설계 3-5 — 리더가 편하게 부르라고 하기 전이면 첫 답, 그 뒤면 뒤).
// 그 말은 5화 방 첫 대화에서 리더가 하는 배우 문 줄이다. 판정기가 표와 잘 맞는 원칙을 골라 주면 때가 틀린 표도 통과한다(검수 1209-2 GA6).
const FIRST_CALL_EPISODE='s1e05',EASY_CALL=/편하게 불러/;
const easyCallLine=row=>(row?.쓴사람??row?.누가)==='리더'&&[row.말,row.꿈판?.배우?.말].some(line=>typeof line==='string'&&EASY_CALL.test(line));
/** 판정 명세 — 대본 그대로 {id, line, ...명세}. 처음 보는 대사는 free(학습자가 스스로 만드는 말 — 빠진 말 노트를 주지 않는다, drama-judge-4).
 *  상대가 리더인 부르는 말 표 줄에는 대본의 자리에서 낸 부르는때('첫답' | '뒤')를 더한다(원문 명세에 없는 값이라 검수 지문에 들지 않고, 칸 펼치기가 뺀다).
 *  talk 대사 은행(빌더)과 검수 도구가 이 함수 하나로 만든다. */
export const dramaSpecOf=({row,kind,callTime=null})=>({id:row.id,line:row.말,...row.명세,...(kind==='unseen'?{free:true}:{}),
 ...(row.명세?.부르는말!=null&&row.명세.상대==='리더'&&callTime?{부르는때:callTime}:{})});
/** 학생 줄의 꿈판(아이돌 문과 배우 문의 모범 대사가 다른 줄, 12-10)에서 바뀌는 말 · 뜻 · 어휘. 명세는 두 문이 같다. 없으면 null. */
export function dramaDoorLines(row){
 const out=Object.fromEntries(Object.entries(row?.꿈판||{}).filter(([,v])=>typeof v?.말==='string').map(([door,v])=>[door,{말:v.말,뜻:v.뜻??null,어휘:v.어휘||[]}]));
 return Object.keys(out).length?out:null;
}
/** 검수 단위(지문을 재는 내용). 꿈판은 있을 때만 넣어 다른 줄의 지문을 바꾸지 않는다. */
export function dramaSpecUnit({row,kind,before=null},episodeId){
 const doors=dramaDoorLines(row);
 return {...(doors?{꿈판:doors}:{}),episode:episodeId,id:row.id,kind,능력:row.능력??null,말:row.말,뜻:row.뜻??null,문법:row.문법||[],어휘:row.어휘||[],
  상황:row.상황??null,앞말:before?{누가:before.누가,말:before.말}:null,명세:row.명세??null,judge:DRAMA_JUDGE_VERSION};
}
export const dramaSpecHash=unit=>createHash('sha256').update(stable(unit)).digest('hex').slice(0,16);
/** 줄의 검수 상태 — 검수:'passed'이고 검수지문이 지금 단위 지문과 같을 때만 passed. */
export function dramaReviewStatus(entry,episodeId){
 const hash=dramaSpecHash(dramaSpecUnit(entry,episodeId));
 return {status:entry.row.검수==='passed'&&entry.row.검수지문===hash?'passed':'draft',hash,stale:entry.row.검수==='passed'&&entry.row.검수지문!==hash};
}
